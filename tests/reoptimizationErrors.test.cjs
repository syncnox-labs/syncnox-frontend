const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

const source = fs.readFileSync(`${__dirname}/../app/route/_components/OptimizationView.tsx`, "utf8");
const tree = ts.createSourceFile("view.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const utility = fs.readFileSync(`${__dirname}/../app/route/_components/manualRouting.utils.ts`, "utf8");
const utilityTree = ts.createSourceFile("util.ts", utility, ts.ScriptTarget.Latest, true);
const errorDeclaration = utilityTree.statements.find(node => node.name?.getText(utilityTree) === "manualRoutingError");
const errorCode = ts.transpileModule(errorDeclaration.getText(utilityTree), {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText;
const manualRoutingError = new Function("exports", errorCode + "; return exports.manualRoutingError;")({});
const declarations = new Map();
(function visit(node) {
  if (ts.isVariableDeclaration(node) && ["handleReOptimize", "runReOptimize", "handleSaveAndReOptimize"].includes(node.name.getText(tree))) {
    declarations.set(node.name.getText(tree), node.parent.parent.getText(tree));
  }
  ts.forEachChild(node, visit);
})(tree);

test("edited times start off only for pending additions on the selected trip", () => {
  const jobAddition = fs.readFileSync(`${__dirname}/../app/route/_components/jobAddition.utils.ts`, "utf8");
  const helpers = {};
  new Function("exports", ts.transpileModule(jobAddition, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  }).outputText)(helpers);
  const { getAddedJobIds } = helpers;
  const compiled = ts.transpileModule(declarations.get("handleReOptimize"), {
    compilerOptions: { target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const createHandler = new Function(
    "useCallback", "setReoptimizeTarget", "route", "pendingDeletedJobIds", "getAddedJobIds",
    compiled + "; return handleReOptimize;",
  );
  const route = { result: { added_job_ids: [6], routes: [
    { stops: [{ job_id: 1, is_new: true, needs_optimization: true }] },
    { stops: [{ job_id: 2, is_new: true, needs_optimization: false }] },
    { stops: [{ job_id: 3, time_edited: true, needs_optimization: true }] },
    { stops: [{ job_id: 4, is_new: true }] },
    { stops: [{ job_id: 5, is_new: true, needs_optimization: true }] },
    { stops: [{ job_id: 6, needs_optimization: true }] },
  ] } };
  const targets = [];
  const open = createHandler(fn => fn, target => targets.push(target), route, new Set([5]), getAddedJobIds);
  [0, 1, 2, 3, 4, 5].forEach(open);
  assert.deepEqual(targets.map(target => target.keepEditedTimes), [false, true, true, false, true, false]);
});

// The trip dialog collects the stop-order and ETA choices.
for (const name of ["runReOptimize", "handleSaveAndReOptimize"]) {
  function setup({ error, enqueueError, status = "completed", currentId = 47 }) {
    let confirmation;
    const updates = [], notices = [], requests = [];
    const context = {
      useCallback: fn => fn,
      route: { id: 47, result: { routes: [{ team_member_name: "Driver" }] } },
      pendingDeletedJobIds: new Set(), applyStagedRemovals: async () => {},
      reorderRouteStops: async () => ({ success: true }),
      reOptimizeRoute: async (...args) => { requests.push(args); if (enqueueError) throw enqueueError; return { success: true }; },
      setPendingDeletedJobIds: () => {},
      waitUntilComplete: async () => { throw error; },
      manualRoutingError,
      fetchOptimization: async () => {},
      setOptimizationResult: (...args) => updates.push(args),
      useOptimizationStore: { getState: () => ({ currentOptimization: { id: currentId, status } }) },
      Modal: { confirm: options => { confirmation = options; } },
      React: require("react"), Checkbox: () => null,
      message: Object.fromEntries(["loading", "success", "error"].map(kind => [kind, value => notices.push([kind, value])])),
    };
    assert.ok(declarations.has(name));
    const compiled = ts.transpileModule(declarations.get(name), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
    const fn = new Function(...Object.keys(context), compiled + `; return ${name};`)(...Object.values(context));
    return { updates, notices, requests, run: async (keepOrder = false, keepEditedTimes = true) => {
      if (name === "runReOptimize") await fn(0, keepOrder, keepEditedTimes);
      else await fn(0, [1]);
      if (confirmation) {
        if (keepOrder) require("react").Children.toArray(confirmation.content.props.children)[1].props.onChange({ target: { checked: true } });
        await confirmation.onOk();
      }
    } };
  }

  test(`${name} preserves the worker's detailed conflict in the banner and toast`, async () => {
    const detail = "Job #12548: Conflicts with job #12692: both drop-offs must be 05:10–05:20, but travel between them needs at least 40m 23s. Use another driver or change a job time. Assignments kept.";
    const ctx = setup({ error: new Error(detail) });
    await ctx.run();
    assert.deepEqual(ctx.updates.at(-1), ["completed", undefined, detail]);
    assert.equal(ctx.notices.find(([kind]) => kind === "error")[1].content, detail);
  });

  test(`${name} displays API error details when enqueueing fails`, async () => {
    for (const enqueueError of [{ detail: "Optimization is already running" }, { response: { data: { detail: "Optimization is already running" } } }]) {
      const ctx = setup({ enqueueError, status: "processing" });
      await ctx.run();
      assert.deepEqual(ctx.updates.at(-1), ["failed", undefined, "Optimization is already running"]);
    }
  });

  test(`${name} displays a structured routing failure as readable text`, async () => {
    const detail = { category: "routing_provider_unavailable", message: "Road travel could not be checked. Retry shortly." };
    const ctx = setup({ enqueueError: { response: { status: 409, data: { detail } } }, status: "processing" });
    await ctx.run();
    assert.deepEqual(ctx.updates.at(-1), ["completed", undefined, detail.message]);
    assert.equal(ctx.notices.find(([kind]) => kind === "error")[1].content, detail.message);
  });

  test(`${name} does not put an old route's error on a newly opened route`, async () => {
    const ctx = setup({ error: new Error("Old route conflict"), currentId: 48 });
    await ctx.run();
    assert.equal(ctx.updates.filter(([status]) => status !== "processing").length, 0);
  });

  if (name === "runReOptimize") test("keep stop order is sent to the route optimizer", async () => {
    const ctx = setup({ error: new Error("stop") });
    await ctx.run(true);
    assert.deepEqual(ctx.requests[0], [47, 0, true, true]);
  });
  if (name === "runReOptimize") test("clearing the edited times option is independent of keeping stop order", async () => {
    const ctx = setup({ error: new Error("stop") });
    await ctx.run(true, false);
    assert.deepEqual(ctx.requests[0], [47, 0, true, false]);
  });
}
