const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const { NextRequest } = require("next/server");

const origin = "https://syncnox.test";

function load(file, imports = {}, globals = {}) {
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const exports = {};
  new Function("exports", "require", ...Object.keys(globals), code)(exports,
    name => imports[name] ?? require(name), ...Object.values(globals));
  return exports;
}

function browserCookies() {
  const jar = new Map();
  return {
    request(action, body) {
      const headers = { cookie: Array.from(jar, ([key, value]) => `${key}=${value}`).join("; ") };
      if (body) Object.assign(headers, { "content-type": "application/x-www-form-urlencoded", "X-Auth-Return-Redirect": "1" });
      return new NextRequest(`${origin}/api/auth/${action}`, {
        headers, method: body ? "POST" : "GET", body: body && new URLSearchParams(body),
      });
    },
    async accept(response) {
      for (const header of response.headers.getSetCookie()) {
        const [pair] = header.split(";", 1);
        const index = pair.indexOf("=");
        const name = pair.slice(0, index);
        const value = pair.slice(index + 1);
        if (value) jar.set(name, value);
        else jar.delete(name);
      }
      return response;
    },
  };
}

async function fixture() {
  const { Auth } = await import("@auth/core");
  const { default: Credentials } = await import("@auth/core/providers/credentials");
  const cookies = load("lib/authSessionCookies.ts", {}, { process: { env: { AUTH_URL: origin } } });
  const auth = load("auth.ts", {
    "next-auth": config => ({ handlers: { GET: request => Auth(request, config), POST: request => Auth(request, config) } }),
    "next-auth/providers/credentials": Credentials,
    "@/lib/authSessionCookies": cookies,
  }, {
    process: { env: { NEXTAUTH_SECRET: "fixture-only-secret-for-session-cookie-tests", NEXT_PUBLIC_SERVER_URL: origin } },
    fetch: async (url, request) => {
      const { email, password } = JSON.parse(request.body);
      if (url.endsWith("/refresh")) return Response.json({ access_token: "renewed", expires_in: 1 });
      if (password !== "fixture-password") return Response.json({}, { status: 401 });
      return Response.json({ user: { id: email, email, tenant_id: 1 }, access_token: `${email}-access`,
        refresh_token: `${email}-refresh`, expires_in: email === "a" ? 1 : 3600 });
    },
  });
  const route = load("app/api/auth/[...nextauth]/route.ts", { "@/auth": auth, "@/lib/authSessionCookies": cookies });
  const browser = browserCookies();
  const csrf = async () => (await (await browser.accept(await route.GET(browser.request("csrf")))).json()).csrfToken;
  return {
    browser, route,
    session: async () => (await browser.accept(await route.GET(browser.request("session")))).json(),
    async login(email, password = "fixture-password", legacy = false) {
      const request = browser.request("callback/credentials", { csrfToken: await csrf(), email, password, callbackUrl: "/dashboard" });
      const response = legacy ? await auth.authForRequest(request).handlers.POST(request) : await route.POST(request);
      return browser.accept(response);
    },
    async logoutRequest(sessionVersion, invalidCsrf = false) {
      return browser.request("signout", { csrfToken: invalidCsrf ? "invalid" : await csrf(), sessionVersion, callbackUrl: "/sign-in" });
    },
  };
}

test("late session reads and stale sign-outs cannot replace a newer login", async () => {
  const { browser, route, session, login, logoutRequest } = await fixture();
  const loginResponse = await login("a");
  assert.ok(loginResponse.headers.getSetCookie().some(header => header.startsWith("__Host-syncnox.active-session=")
    && header.includes("Path=/") && header.includes("HttpOnly") && header.includes("Secure")));
  const first = await session();
  const oldRead = await route.GET(browser.request("session"));
  const oldLogout = await route.POST(await logoutRequest(first.session_version));
  assert.match(first.session_version, /^[a-f0-9]{32}$/);
  assert.ok(oldRead.headers.getSetCookie().some(header => header.startsWith(`__Host-syncnox.session-token-${first.session_version}=`)));
  for (const response of [oldRead, oldLogout]) {
    assert.ok(response.headers.getSetCookie().every(header => !header.startsWith("__Host-syncnox.active-session=")));
  }

  await login("b");
  const second = await session();
  assert.notEqual(first.session_version, second.session_version);
  await browser.accept(oldRead);
  await browser.accept(oldLogout);
  assert.equal((await session()).user.id, "b");
  assert.equal((await route.POST(await logoutRequest(first.session_version))).status, 409);
  assert.equal((await session()).session_version, second.session_version);
});

test("legacy sessions keep working and late reads cannot undo a confirmed logout", async () => {
  const { browser, route, session, login, logoutRequest } = await fixture();
  await login("a", "fixture-password", true);
  assert.equal((await session()).session_version, "legacy");
  const pendingLegacyRead = await route.GET(browser.request("session"));
  await browser.accept(await route.POST(await logoutRequest("legacy")));
  await browser.accept(pendingLegacyRead);
  assert.equal(await session(), null);

  await login("b");
  const { session_version: version } = await session();
  const pendingRead = await route.GET(browser.request("session"));
  await browser.accept(await route.POST(await logoutRequest(version)));
  await browser.accept(pendingRead);
  assert.equal(await session(), null);
});

test("invalid credentials or CSRF leave the active session intact", async () => {
  const { browser, route, session, login, logoutRequest } = await fixture();
  await login("b");
  const { session_version: version } = await session();
  await login("a", "wrong-password");
  assert.equal((await session()).session_version, version);
  await browser.accept(await route.POST(await logoutRequest(version, true)));
  assert.equal((await session()).session_version, version);
});
