const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(file, imports, window) {
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  const exports = {};
  new Function("exports", "require", "window", code)(exports, name => imports[name] ?? {}, window);
  return exports;
}

test("a session change in a second tab invalidates the first tab without sharing credentials", () => {
  const listeners = new Map();
  const firstTab = {
    addEventListener: (type, listener) => listeners.set(type, listener),
    removeEventListener: (type, listener) => {
      assert.equal(listeners.get(type), listener);
      listeners.delete(type);
    },
  };
  const secondTab = { localStorage: { setItem: (key, newValue) => {
    assert.match(newValue, /^\d+-[a-z0-9]*$/);
    listeners.get("storage")?.({ key, newValue });
  } } };
  const receiver = load("lib/sessionChange.ts", {}, firstTab);
  const sender = load("lib/sessionChange.ts", {}, secondTab);
  const changes = [];
  const cleanup = receiver.listenForSessionChange(source => changes.push(source));
  listeners.get("storage")({ key: "user-storage", newValue: "preferences" });
  listeners.get("pageshow")({ persisted: false });
  assert.deepEqual(changes, []);
  sender.notifySessionChange();
  listeners.get("pageshow")({ persisted: true });
  assert.deepEqual(changes, ["tab", "history"]);
  cleanup();
  sender.notifySessionChange();
  assert.equal(listeners.size, 0);
  assert.deepEqual(changes, ["tab", "history"]);
});

test("session change notifications can use BroadcastChannel when storage is blocked", () => {
  const channels = new Set();
  class BroadcastChannel {
    constructor() { channels.add(this); }
    postMessage(data) {
      for (const channel of channels) if (channel !== this) channel.onmessage?.({ data });
    }
    close() { channels.delete(this); }
  }
  const tab = { BroadcastChannel, localStorage: { setItem() { throw new Error("Storage blocked"); } },
    addEventListener() {}, removeEventListener() {} };
  const helper = load("lib/sessionChange.ts", {}, tab);
  const received = [];
  const cleanup = helper.listenForSessionChange(source => received.push(source));
  helper.notifySessionChange();
  cleanup();
  assert.deepEqual(received, ["tab"]);
  assert.equal(channels.size, 0);
});

test("the layout hides the old account and resets the document when the session identity changes", () => {
  const navigations = [];
  let invalidations = 0;
  const tab = { location: { replace: url => navigations.push(url) } };
  const helper = load("lib/sessionChange.ts", {}, tab);
  let account = { user: { id: "first", tenant_id: 1 } };
  const state = [];
  let cursor = 0;
  const { default: Layout } = load("components/Layout/AppLayout.tsx", {
    react: { useState: initial => [state[cursor++] ?? initial], useLayoutEffect: effect => effect() },
    "react/jsx-runtime": { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    "next/navigation": { usePathname: () => "/dashboard" },
    "next-auth/react": { useSession: () => ({ data: account, status: account ? "authenticated" : "unauthenticated" }) },
    "@/config/apiClient.config": { invalidateApiSession: () => invalidations++ },
    "@/lib/sessionChange": { ...helper, listenForSessionChange: () => () => {} },
  }, tab);
  state[0] = helper.sessionIdentity(account);
  const render = () => {
    cursor = 0;
    const boundary = Layout({ children: "old data" });
    return boundary.type(boundary.props);
  };
  assert.equal(render().type.name, "AppLayoutContent");
  account = { ...account, access_token: "rotated" };
  assert.equal(render().type.name, "AppLayoutContent");
  account = { user: { id: "second", tenant_id: 1 } };
  assert.equal(render().type.name, "OpeningSyncnox");
  account = null;
  assert.equal(render().type.name, "OpeningSyncnox");
  assert.deepEqual(navigations, ["/dashboard", "/sign-in"]);
  assert.equal(invalidations, 2);
});
