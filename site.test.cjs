/* Real logic tests for the synthetic-only DUO demo. No app code is changed.
 * Run: & D:\tools\node\node-v26.13.1-win-x64\node.exe site.test.cjs
 */
const assert = require("node:assert/strict");
const path = require("node:path");

const store = {};
globalThis.localStorage = {
  getItem(k) { return Object.hasOwn(store, k) ? store[k] : null; },
  setItem(k, v) { store[k] = String(v); },
};
globalThis.window = {};
globalThis.document = { getElementById() { return null; }, createElement() { return {}; } };

require(path.join(__dirname, "app.js"));
const D = globalThis.window.DUO_DEMO;
let checks = 0;
function check(name, fn) { fn(); checks++; console.log("PASS " + name); }
function reset() { D.setState(D.blankState()); }
function protocol(overrides) { return Object.assign({}, D.getState().protocol, overrides || {}); }

check("hold blocks logging", () => {
  reset(); D.setHold("pain");
  assert.equal(D.logSet("complete").ok, false);
  assert.equal(D.getState().sets.length, 0);
});

check("load review is hold with citation while active", () => {
  const r = D.reviewLoad();
  assert.equal(r.decision, "hold");
  assert.ok(r.citation[0].sourceEventId.startsWith("observation-"));
});

check("timer-only and blank role cannot clear", () => {
  assert.ok(D.clearHold(0, "timer").startsWith("Not cleared"));
  assert.ok(D.clearHold(0, "").startsWith("Not cleared"));
  assert.equal(D.activeHolds().length, 1);
});

check("qualified adult clears and logging resumes", () => {
  assert.ok(D.clearHold(0, "qualified_adult").startsWith("Hold cleared"));
  assert.equal(D.activeHolds().length, 0);
  assert.equal(D.logSet("complete").ok, true);
});

check("partial and abandoned sets stay out of progression", () => {
  reset(); D.logSet("partial"); D.logSet("abandoned");
  assert.equal(D.reviewLoad().decision, "unknown");
  assert.equal(D.getState().sets.filter((s) => s.completionStatus === "complete").length, 0);
});

check("one comparable day gives repeat with matchedFields", () => {
  reset(); D.logSet("complete");
  const r = D.reviewLoad();
  assert.equal(r.decision, "repeat");
  for (const k of ["exerciseId", "protocolId", "unit", "conditions"]) {
    assert.ok(r.matchedFields.includes(k), "missing matched field " + k);
  }
});

check("two comparable days give consideration without mutation", () => {
  const first = D.getState().sets[0];
  D.setState(Object.assign({}, D.getState(), { sets: D.getState().sets.concat([
    Object.assign({}, first, { id: "set-2", date: "2026-11-28" })
  ]) }));
  const r = D.reviewLoad();
  assert.equal(r.decision, "consider-small-increase");
  assert.equal(r.citation.length, 2);
  assert.equal(D.getState().sets[0].load, 40);
});

check("not recorded comparability field gives unknown with missingFields", () => {
  reset();
  D.setState(Object.assign({}, D.getState(), { protocol: protocol({ timingMethod: "not recorded" }) }));
  D.logSet("complete");
  const r = D.reviewLoad();
  assert.equal(r.decision, "unknown");
  assert.ok(r.missingFields.includes("timingMethod"));
});

check("protocol mismatch gives incompatible with mismatchedFields", () => {
  reset(); D.logSet("complete");
  D.setState(Object.assign({}, D.getState(), { protocol: protocol({ unit: "kg" }) }));
  const r = D.reviewLoad();
  assert.equal(r.decision, "incompatible");
  assert.ok(r.mismatchedFields.includes("unit"));
});

check("expired rest deadline does not clear hold or change decision", () => {
  reset(); D.setHold("technique");
  const p = D.getState().protocol; p.restDeadline = new Date(Date.now() - 60000).toISOString();
  assert.equal(D.activeHolds().length, 1);
  assert.equal(D.reviewLoad().decision, "hold");
});

check("reference rows carry required context and stay descriptive", () => {
  const ref = D.REFERENCE[0];
  for (const k of ["test", "year", "cohort", "provenance", "measurement", "context"]) {
    assert.ok(Object.hasOwn(ref, k), "missing " + k);
  }
  assert.equal(ref.displayRole, "descriptive_context_only");
  assert.equal(ref.context.age, "not recorded");
  assert.equal(ref.context.timing, "not recorded");
  assert.ok(!Object.hasOwn(ref, "target") && !Object.hasOwn(ref, "prediction"));
});

check("state round-trips through JSON without losing holds", () => {
  reset(); D.logSet("partial"); D.setHold("pain");
  const json = JSON.stringify(D.getState());
  D.setState(JSON.parse(json));
  assert.equal(D.activeHolds().length, 1);
  assert.equal(D.getState().sets[0].completionStatus, "partial");
});

check("no prediction or recruiting fields in state", () => {
  const s = JSON.stringify(D.getState());
  assert.ok(!/d1Probability|d1Ranking|projectedRound|draftScore|probability|scholarship|eligibility/i.test(s));
});

console.log("\n" + checks + " checks passed; no app source modified by tests");