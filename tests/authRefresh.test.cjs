const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function loadApiClient(mocks = {}, window, fetch = global.fetch) {
  const source = fs.readFileSync(path.join(__dirname, "..", "config", "apiClient.config.ts"), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;

  const exports = {};
  const requireMock = (name) => {
    if (name in mocks) return mocks[name];
    if (name === "@/lib/sessionChange") return { notifySessionChange() {} };
    if (name === "next-auth/react") {
      return {
        getSession: async () => ({
          access_token: "mock-access-token",
          refresh_token: "mock-refresh-token",
        }),
        getCsrfToken: async () => "csrf",
      };
    }
    return require(name);
  };

  new Function("exports", "require", "window", "fetch", compiled)(exports, requireMock, window, fetch);
  return exports;
}

test("apiClient attaches Authorization Bearer token from session", async () => {
  const { default: client } = loadApiClient();
  // Test request interceptor
  const interceptor = client.interceptors.request.handlers[0];
  const config = await interceptor.fulfilled({ headers: {} });
  assert.equal(config.headers.Authorization, "Bearer mock-access-token");
});

test("apiClient does not attach Authorization to /auth/refresh", async () => {
  const { default: client } = loadApiClient();
  const interceptor = client.interceptors.request.handlers[0];
  const config = await interceptor.fulfilled({ url: "/auth/refresh", headers: {} });
  assert.equal(config.headers.Authorization, undefined);
});

test("apiClient preserves Authorization on retried request", async () => {
  const { default: client } = loadApiClient();
  const interceptor = client.interceptors.request.handlers[0];
  const config = await interceptor.fulfilled({
    url: "/routes",
    headers: { Authorization: "Bearer new-refreshed-token" },
    _retry: true,
  });
  assert.equal(config.headers.Authorization, "Bearer new-refreshed-token");
});

function session(accessToken, expiresAt = Date.now() + 3600000, userId = "1") {
  return { user: { id: userId, tenant_id: 1 }, access_token: accessToken, refresh_token: "refresh", expires_at: expiresAt };
}

test("parallel requests share one silent session lookup and reuse the result", async () => {
  const lookups = [];
  let resolveSession;
  const { default: client } = loadApiClient({ "next-auth/react": {
    getSession: options => { lookups.push(options); return new Promise(resolve => { resolveSession = resolve; }); },
  } });
  const send = () => client.interceptors.request.handlers[0].fulfilled({ headers: {} });
  const first = send(), second = send();
  assert.deepEqual(lookups, [{ broadcast: false }]);
  resolveSession(session("cached"));
  const results = await Promise.all([first, second, send()]);
  assert.deepEqual(results.map(config => config.headers.Authorization), Array(3).fill("Bearer cached"));
  assert.equal(lookups.length, 1);
});

test("provider sign-out and account changes immediately replace the cached session", async () => {
  const { default: client, syncApiSession } = loadApiClient({ "next-auth/react": {
    getSession: () => assert.fail("A resolved provider session needs no lookup"),
  } });
  const send = () => client.interceptors.request.handlers[0].fulfilled({ headers: {} });
  syncApiSession(session("first"));
  assert.equal((await send()).headers.Authorization, "Bearer first");
  syncApiSession(null);
  assert.equal((await send()).headers.Authorization, undefined);
  syncApiSession(session("new-account", undefined, "2"));
  assert.equal((await send()).headers.Authorization, "Bearer new-account");
});

test("sign-out signals other tabs after the server finishes and clears the local API token", async () => {
  const events = [];
  let finishSignOut;
  const { signOutEverywhere, syncApiSession, getApiAccessToken } = loadApiClient({
    "@/lib/sessionChange": { notifySessionChange: () => events.push("notify") },
  }, { location: { origin: "https://syncnox.test", replace: url => events.push(url) } }, (url, request) => {
    assert.equal(url, "/api/auth/signout");
    assert.equal(request.body.get("sessionVersion"), "account-slot");
    assert.equal(request.body.get("csrfToken"), "csrf");
    return new Promise(resolve => { finishSignOut = resolve; });
  });
  syncApiSession({ ...session("current"), session_version: "account-slot" });
  const pending = signOutEverywhere();
  assert.deepEqual(events, []);
  await Promise.resolve();
  finishSignOut(Response.json({ url: "https://syncnox.test/sign-in" }));
  await pending;
  assert.equal(await getApiAccessToken(), null);
  assert.deepEqual(events, ["notify", "/sign-in"]);
});

test("a rejected sign-out leaves the current account active and does not notify other tabs", async () => {
  const { signOutEverywhere, syncApiSession, getApiAccessToken } = loadApiClient({
    "@/lib/sessionChange": { notifySessionChange: () => assert.fail("Unexpected notification") },
  }, { location: { origin: "https://syncnox.test", replace: () => assert.fail("Unexpected navigation") } },
    async () => Response.json({ url: "https://syncnox.test/api/auth/error" }));
  syncApiSession(session("current"));
  await assert.rejects(signOutEverywhere(), /did not confirm/);
  assert.equal(await getApiAccessToken(), "current");
});

test("a stale sign-out reloads the tab without signing out the current account", async () => {
  const destinations = [];
  const { signOutEverywhere, syncApiSession, getApiAccessToken } = loadApiClient({
    "@/lib/sessionChange": { notifySessionChange: () => assert.fail("The shared session was not cleared") },
  }, { location: { replace: url => destinations.push(url) } }, async () => new Response(null, { status: 409 }));
  syncApiSession({ ...session("old"), session_version: "old-slot" });
  await signOutEverywhere();
  assert.deepEqual(destinations, ["/sign-in"]);
  assert.equal(await getApiAccessToken(true), null);
});

test("a tab switching accounts discards late responses and cannot reacquire a session during navigation", async () => {
  const { default: client, syncApiSession, invalidateApiSession, getApiAccessToken } = loadApiClient({
    "next-auth/react": { getSession: () => assert.fail("The old tab must not read the new account") },
  });
  syncApiSession(session("old-account"));
  let finishResponse;
  let markSent;
  const sent = new Promise(resolve => { markSent = resolve; });
  client.defaults.adapter = config => new Promise(resolve => {
    finishResponse = () => resolve({ config, status: 200, data: "old account data" });
    markSent();
  });
  const request = client.get("/routes");
  await sent;
  invalidateApiSession();
  syncApiSession(session("new-account", undefined, "2"));
  assert.equal(await getApiAccessToken(true), null);
  await assert.rejects(client.get("/routes"), /changed before the request was sent/);
  finishResponse();
  await assert.rejects(request, /changed before the response arrived/);
});

test("an expired session is renewed on demand for API calls and socket reconnects", async () => {
  let lookups = 0;
  const { getApiAccessToken, syncApiSession } = loadApiClient({ "next-auth/react": {
    getSession: async () => { lookups++; return session("renewed"); },
  } });
  syncApiSession(session("expired", Date.now() - 1));
  assert.deepEqual(await Promise.all([getApiAccessToken(), getApiAccessToken()]), ["renewed", "renewed"]);
  assert.equal(await getApiAccessToken(), "renewed");
  assert.equal(lookups, 1);
});

test("concurrent 401s refresh once and retry with the renewed token", async () => {
  let refreshes = 0;
  const realAxios = require("axios");
  const { default: client, syncApiSession } = loadApiClient({ axios: {
    create: realAxios.create,
    post: async (_url, body) => {
      refreshes++;
      assert.deepEqual(body, { refresh_token: "refresh" });
      return { data: { access_token: "fresh", refresh_token: "rotated", expires_in: 3600 } };
    },
  }, "next-auth/react": { getSession: () => assert.fail("Use the cached session") } });
  syncApiSession(session("current"));
  const seen = [];
  client.defaults.adapter = async config => {
    const token = config.headers.Authorization;
    seen.push(token);
    if (token === "Bearer current") throw { config, response: { status: 401 } };
    assert.equal(config._retry, true);
    return { data: "ok", config, status: 200 };
  };
  assert.deepEqual((await Promise.all([client.get("/routes"), client.get("/driver/presence")])).map(result => result.data), ["ok", "ok"]);
  assert.equal(refreshes, 1);
  assert.deepEqual(seen.sort(), ["Bearer current", "Bearer current", "Bearer fresh", "Bearer fresh"]);
});

