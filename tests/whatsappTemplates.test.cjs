const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../lib/messages/whatsappTemplates.ts"), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const exported = {};
new Function("exports", "require", compiled)(exported, require);
const item = { name: "Amina", shift_date: "2026-11-30", pickup_time: "06:10", pickup_location: "Station Berri", destination: "Site A", driver: "Cristian", language: "English" };
const text = (parts) => parts.map((p) => p.text).join("");

test("English message is filled with the passenger's trip", () => {
  const out = text(exported.renderCandidateMessage(item));
  assert.match(out, /^Hello Amina,/);
  assert.match(out, /Pickup Time: 06:10\nPickup Location: Station Berri\nDestination: Site A\nDriver: Cristian/);
  assert.doesNotMatch(out, /\{\{/);
});
test("French uses the French template", () => {
  assert.match(text(exported.renderCandidateMessage({ ...item, language: "Français" })), /^Bonjour Amina,[\s\S]*Chauffeur : Cristian/);
});
test("missing value is flagged, unknown language gives no preview", () => {
  const parts = exported.renderCandidateMessage({ ...item, driver: null });
  assert.ok(parts.some((p) => p.missing));
  assert.equal(exported.renderCandidateMessage({ ...item, language: "Deutsch" }), null);
});
