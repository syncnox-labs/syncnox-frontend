const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function loadApiClient(mocks = {}) {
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
    if (name === "next-auth/react") {
      return {
        getSession: async () => ({
          access_token: "mock-access-token",
          refresh_token: "mock-refresh-token",
        }),
        signOut: async () => {},
      };
    }
    return require(name);
  };

  new Function("exports", "require", compiled)(exports, requireMock);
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

