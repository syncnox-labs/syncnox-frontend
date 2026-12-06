const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function load(file, imports, globals = {}) {
  const code = ts.transpileModule(fs.readFileSync(`${__dirname}/../${file}`, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const exports = {};
  new Function("exports", "require", ...Object.keys(globals), code)(exports,
    name => name in imports ? imports[name] : require(name), ...Object.values(globals));
  return exports;
}

function store(get = async () => ({ data: [] })) {
  return load("store/driverPresence.store.ts", { "@/config/apiClient.config": { get } }).useDriverPresenceStore;
}

test("presence snapshot exposes online, offline and mobile not set up independently of team active status", async () => {
  const calls = [];
  const state = store(async url => { calls.push(url); return { data: [
    { driver_id: 174, status: "online" }, { driver_id: 175, status: "offline" }, { driver_id: 176, status: "not_setup" },
  ] }; });
  state.getState().setTenant("1");
  await state.getState().refresh();
  assert.deepEqual(calls, ["/driver/presence"]);
  assert.deepEqual(state.getState().statuses, { 174: "online", 175: "offline", 176: "not_setup" });
});

test("live connection events override an older in-flight snapshot, including a newly configured driver", async () => {
  let complete;
  const state = store(() => new Promise(resolve => { complete = resolve; }));
  state.getState().setTenant("1");
  const pending = state.getState().refresh();
  state.getState().update(1, { driver_id: 174, status: "online" });
  state.getState().update(1, { driver_id: 175, status: "not_setup" });
  complete({ data: [{ driver_id: 174, status: "offline" }] });
  await pending;
  assert.deepEqual(state.getState().statuses, { 174: "online", 175: "not_setup" });
});

test("changing tenants rejects stale responses and events from the previous tenant", async () => {
  let complete;
  const state = store(() => new Promise(resolve => { complete = resolve; }));
  state.getState().setTenant("1");
  const pending = state.getState().refresh();
  state.getState().setTenant("2");
  state.getState().update(1, { driver_id: 174, status: "online" });
  complete({ data: [{ driver_id: 174, status: "online" }] });
  await pending;
  assert.deepEqual(state.getState().statuses, {});
});

test("losing live status or failing a refresh clears green dots without calling those drivers offline", async () => {
  const state = store(async () => { throw new Error("Offline"); });
  state.getState().setTenant("1");
  for (const [driver_id, status] of [[174, "online"], [175, "offline"], [176, "not_setup"]]) {
    state.getState().update(1, { driver_id, status });
  }
  await state.getState().refresh();
  assert.deepEqual(state.getState().statuses, { 174: "unknown", 175: "unknown", 176: "not_setup" });
});

test("presence refreshes on entry, visibility and a missed renewal without a periodic REST timer", async t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"] });
  const listeners = new Map();
  const document = { visibilityState: "visible",
    addEventListener: (event, listener) => listeners.set(event, listener),
    removeEventListener: event => listeners.delete(event) };
  let snapshots = 0, leaseOnline = true;
  const state = store(async () => {
    snapshots++;
    return { data: [leaseOnline ? { driver_id: 174, status: "online", valid_for_ms: 35000 }
      : { driver_id: 174, status: "offline" }] };
  });
  let cleanup;
  const { useDriverPresence } = load("hooks/useDriverPresence.ts", {
    react: { useEffect: effect => { cleanup = effect(); } },
    "@/store/driverPresence.store": { useDriverPresenceStore: state },
  }, { document });
  useDriverPresence(1);
  await Promise.resolve();
  assert.equal(snapshots, 1);
  for (let i = 0; i < 6; i++) {
    t.mock.timers.tick(10000);
    state.getState().update(1, { driver_id: 174, status: "online", valid_for_ms: 35000 });
  }
  assert.equal(snapshots, 1, "Healthy WebSocket renewals need no REST requests");
  document.visibilityState = "hidden";
  listeners.get("visibilitychange")();
  assert.equal(snapshots, 1);
  document.visibilityState = "visible";
  listeners.get("visibilitychange")();
  await Promise.resolve();
  assert.equal(snapshots, 2);

  leaseOnline = false;
  t.mock.timers.tick(35000);
  await Promise.resolve();
  assert.equal(snapshots, 3, "One snapshot checks a driver whose lease expired");
  assert.equal(state.getState().statuses[174], "offline");
  t.mock.timers.tick(60000);
  assert.equal(snapshots, 3);
  cleanup();
  assert.equal(listeners.size, 0);
});

test("presence indicator renders the requested colors with accessible status labels", () => {
  for (const [status, color, label] of [["online", "bg-green-500", "Online"], ["offline", "bg-red-500", "Offline"],
    ["not_setup", "bg-gray-400", "Mobile not set up"], ["unknown", "bg-transparent", "Connection status unavailable"]]) {
    const Indicator = load("components/DriverPresenceIndicator.tsx", {
      "@/store/driverPresence.store": { useDriverPresenceStore: selector => selector({ statuses: { 174: status } }) },
    }).default;
    const html = renderToStaticMarkup(React.createElement(Indicator, { driverId: 174 }));
    assert.ok(html.includes(color));
    assert.ok(html.includes(`aria-label="${label}`));
    assert.ok(html.includes(`title="${label}`));
    assert.match(html, /rounded-full/);
  }
});

test("Team cards use connection presence instead of the administrative Active badge", () => {
  const Card = load("app/team/_components/TeamMemberCard.tsx", {
    antd: { Checkbox: () => null },
    "@/components/DriverPresenceIndicator": ({ driverId }) => React.createElement("span", { "data-presence-driver": driverId }),
  }).default;
  const html = renderToStaticMarkup(React.createElement(Card, {
    team: { id: 174, name: "Driver", role_type: "driver", status: "active" },
    isSelected: false, onClick() {},
  }));
  assert.match(html, /data-presence-driver="174"/);
  assert.doesNotMatch(html, /title="active"/);
});

test("a new driver without mobile setup shows the setup status before live presence arrives", () => {
  const Indicator = load("components/DriverPresenceIndicator.tsx", {
    "@/store/driverPresence.store": { useDriverPresenceStore: selector => selector({ statuses: {} }) },
  }).default;
  assert.match(renderToStaticMarkup(React.createElement(Indicator, { driverId: 174, mobileNotSetUp: true })),
    /data-driver-presence="not_setup"/);
});

test("dispatch renewals, broker recovery and socket reconnects keep presence current", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const updates = [], refreshes = [], unavailable = [];
  let socket;
  class WebSocket { constructor(url) { this.url = url; socket = this; } close() {} }
  const { useDispatchSocket } = load("hooks/useDispatchSocket.ts", {
    react: { useRef: initial => ({ current: initial }), useEffect: effect => effect() },
    "next-auth/react": { useSession: () => ({ data: { user: { tenant_id: 1 }, access_token: "test" } }) },
    "@/config/apiClient.config": { getApiAccessToken: async () => "renewed" },
    "@/store/jobs.store": { useJobsStore: selector => selector({}) },
    "@/store/routes.store": { useRouteStore: selector => selector({}) },
    "@/store/optimization.store": { useOptimizationStore: { getState: () => ({}) } },
    "@/store/driverPresence.store": { useDriverPresenceStore: { getState: () => ({
      refresh: async (trackLeases = true) => { refreshes.push(trackLeases); }, update: (...args) => updates.push(args),
      markUnavailable: () => unavailable.push(true),
    }) } },
  }, { WebSocket, document: { visibilityState: "visible" } });
  useDispatchSocket();
  socket.onopen();
  socket.onmessage({ data: JSON.stringify({ event: "driver_presence", tenant_id: 1, driver_id: 174,
    status: "online", valid_for_ms: 35000 }) });
  assert.equal(refreshes.length, 1);
  assert.equal(updates[0][0], 1);
  assert.equal(updates[0][1].valid_for_ms, 35000);
  socket.onmessage({ data: JSON.stringify({ event: "driver_presence_resync" }) });
  assert.equal(refreshes.length, 2);
  socket.onclose();
  assert.equal(unavailable.length, 1);
  t.mock.timers.tick(1000);
  await Promise.resolve();
  assert.equal(new URL(socket.url).searchParams.get("token"), "renewed");
  socket.onopen();
  assert.equal(refreshes.length, 3);
  socket.onclose();
  for (const delay of [1000, 2000, 4000, 8000, 16000]) {
    t.mock.timers.tick(delay);
    await Promise.resolve();
    socket.onclose();
  }
  assert.deepEqual(refreshes, [true, true, true, false]);
  assert.equal(unavailable.length, 2, "Failed handshakes preserve the fallback snapshot");
});
