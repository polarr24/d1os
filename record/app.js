"use strict";
(function () {

  var STORAGE_KEY = "duo2030-synthetic-demo-v1";
  var COMPARE_FIELDS = ["exerciseId", "protocolId", "protocolVersion", "unit", "loadType",
    "repRange", "restPrescription", "sessionType", "timingMethod", "device", "surface",
    "footwear", "conditions"];

  var REFERENCE = [{
    id: "ref-synthetic-1", syntheticFixture: true,
    test: { name: "40-yard dash", protocolId: "SYN-40" }, year: 2026,
    cohort: { label: "SYN cohort", filter: "synthetic", sampleSize: 10 },
    provenance: { kind: "synthetic fixture", sourceFile: "none", rowKey: "r1", retrievedAt: "2026-11-29" },
    measurement: { name: "40-yard dash", value: 5.10, unit: "s" },
    context: { age: "not recorded", timing: "not recorded", surface: "not recorded", footwear: "not recorded" },
    displayRole: "descriptive_context_only"
  }];

  function defaultProtocol() {
    return { exerciseId: "SYN-lift", protocolId: "SYN-STR-1", protocolVersion: "v1",
      unit: "lb", loadType: "working", repRange: "5", restPrescription: 120,
      sessionType: "lower", timingMethod: "electronic", device: "SYN-gate",
      surface: "indoor track", footwear: "synthetic-shoe", conditions: "dry",
      restDeadline: null };
  }

  function blankState() {
    return { version: 1, athleteId: "SYN-A", protocol: defaultProtocol(),
      holds: [], sets: [], sessions: [] };
  }

  function storage() {
    try { return typeof localStorage !== "undefined" ? localStorage : null; }
    catch (e) { return null; }
  }

  function load() {
    var s = storage();
    if (!s) return blankState();
    try {
      var raw = s.getItem(STORAGE_KEY);
      if (!raw) return blankState();
      var parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.holds) || !Array.isArray(parsed.sets)) return blankState();
      return parsed;
    } catch (e) { return blankState(); }
  }

  function save() {
    var s = storage();
    if (s) { try { s.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {} }
  }

  var state = load();

  function $(id) { return document.getElementById(id); }
  function now() { return new Date().toISOString(); }
  function activeHolds() { return state.holds.filter(function (h) { return h.status === "active"; }); }

  function setHold(kind) {
    var h = { id: "hold-" + (state.holds.length + 1) + "-" + kind, kind: kind,
      status: "active", reason: "synthetic " + kind + " observation", setAt: now(),
      setBy: { actor: "SYN-observer", role: "reported" }, clearedAt: null, clearedBy: null,
      sourceEventId: "observation-" + (state.holds.length + 1) };
    state.holds.push(h); save(); renderHolds();
    return h;
  }

  function clearHold(index, role) {
    var h = state.holds[index];
    if (!h || h.status !== "active") return "No active hold at that index.";
    if (role !== "qualified_adult") return "Not cleared: role must be qualified_adult. Time passage is not clearance.";
    h.status = "cleared"; h.clearedAt = now(); h.clearedBy = { actor: "SYN-adult", role: role };
    save(); renderHolds();
    return "Hold cleared with qualified_adult attestation.";
  }

  function logSet(completionStatus) {
    if (activeHolds().length) return { ok: false, reason: "hold active" };
    var p = state.protocol;
    var set = { id: "set-" + (state.sets.length + 1), sessionId: "session-SYN-1",
      date: now().slice(0, 10), ts: now(), completionStatus: completionStatus,
      completedReps: completionStatus === "complete" ? 5 : completionStatus === "partial" ? 2 : 0,
      plannedReps: 5, techniqueStatus: completionStatus === "complete" ? "ok" : "unknown",
      load: 40, exerciseId: p.exerciseId, protocolId: p.protocolId,
      protocolVersion: p.protocolVersion, unit: p.unit, loadType: p.loadType,
      repRange: p.repRange, restPrescription: p.restPrescription, sessionType: p.sessionType,
      timingMethod: p.timingMethod, device: p.device, surface: p.surface,
      footwear: p.footwear, conditions: p.conditions, measurementError: "unknown" };
    state.sets.push(set); save(); renderSets();
    return { ok: true, id: set.id };
  }

  function missing(v) { return v === null || v === undefined || v === "" || v === "not recorded"; }

  function comparability(a, b) {
    var matched = [], missingFields = [], mismatchedFields = [];
    COMPARE_FIELDS.forEach(function (k) {
      if (missing(a[k]) || missing(b[k])) missingFields.push(k);
      else if (String(a[k]) !== String(b[k])) mismatchedFields.push(k);
      else matched.push(k);
    });
    return { matchedFields: matched, missingFields: missingFields, mismatchedFields: mismatchedFields };
  }

  function reviewLoad() {
    var holds = activeHolds();
    if (holds.length) return { decision: "hold", reasonCode: "active_hold",
      citation: holds.map(function (h) { return { sourceEventId: h.sourceEventId, date: h.setAt }; }),
      matchedFields: ["athleteId"], missingFields: [], mismatchedFields: [] };

    var eligible = state.sets.filter(function (s) {
      return s.completionStatus === "complete" && s.techniqueStatus === "ok";
    });
    if (!eligible.length) return { decision: "unknown", reasonCode: "no_completed_comparable_work",
      citation: [], matchedFields: [], missingFields: ["complete set with steady technique"], mismatchedFields: [] };

    var referenceSet = eligible[eligible.length - 1];
    var comp = comparability(referenceSet, state.protocol);
    var citation = eligible.map(function (s) { return { sourceEventId: s.id, date: s.date }; });
    if (comp.mismatchedFields.length) return { decision: "incompatible", reasonCode: "protocol_mismatch",
      citation: citation, matchedFields: comp.matchedFields, missingFields: comp.missingFields,
      mismatchedFields: comp.mismatchedFields };
    if (comp.missingFields.length) return { decision: "unknown", reasonCode: "missing_comparability",
      citation: citation, matchedFields: comp.matchedFields, missingFields: comp.missingFields,
      mismatchedFields: comp.mismatchedFields };

    var days = Array.from(new Set(eligible.map(function (s) { return s.date; })));
    if (days.length < 2) return { decision: "repeat", reasonCode: "one_comparable_day",
      citation: citation, matchedFields: comp.matchedFields, missingFields: ["second comparable day"],
      mismatchedFields: [] };
    return { decision: "consider-small-increase", reasonCode: "two_comparable_days",
      citation: citation, matchedFields: comp.matchedFields, missingFields: [], mismatchedFields: [],
      note: "Advisory only. No stored load was changed." };
  }

  function renderHolds() {
    var list = $("holdList"); if (!list) return; list.innerHTML = "";
    state.holds.forEach(function (h, i) {
      var li = document.createElement("li");
      li.textContent = "[" + i + "] " + h.kind + " — " + h.status +
        (h.status === "cleared" ? " by " + h.clearedBy.role : " — blocks logging and progression");
      list.appendChild(li);
    });
    if (!state.holds.length) list.innerHTML = "<li>No holds recorded.</li>";
  }

  function renderSets() {
    var list = $("setList"); if (!list) return; list.innerHTML = "";
    state.sets.forEach(function (s) {
      var tr = document.createElement("tr");
      var cells = [s.id, s.completionStatus, s.completedReps + "/" + s.plannedReps,
        s.completionStatus === "complete" ? "comparable" : "context only"];
      cells.forEach(function (value) {
        var td = document.createElement("td"); td.textContent = value; tr.appendChild(td);
      });
      list.appendChild(tr);
    });
    if (!state.sets.length) list.innerHTML = "<tr><td colspan=\"4\">No sets logged.</td></tr>";
    var seal = $("seal");
    if (seal) seal.textContent = "SYNTHETIC · " + state.sets.length + " SETS";
  }

  function renderReference() {
    var list = $("refList"); if (!list) return; list.innerHTML = "";
    REFERENCE.forEach(function (r) {
      var tr = document.createElement("tr");
      var cells = [r.test.name, String(r.year), r.cohort.label + " (n=" + r.cohort.sampleSize + ")",
        r.measurement.value + " " + r.measurement.unit,
        "age " + r.context.age + " / timing " + r.context.timing +
        " / surface " + r.context.surface + " / footwear " + r.context.footwear];
      cells.forEach(function (value) {
        var td = document.createElement("td"); td.textContent = value; tr.appendChild(td);
      });
      list.appendChild(tr);
    });
  }

  function readProtocol() {
    return { exerciseId: $("pExercise").value, protocolId: $("pProtocolId").value,
      protocolVersion: $("pVersion").value, unit: $("pUnit").value,
      loadType: $("pLoadType").value, repRange: $("pRepRange").value,
      restPrescription: Number($("pRest").value), sessionType: $("pSessionType").value,
      timingMethod: $("pTiming").value, device: $("pDevice").value, surface: $("pSurface").value,
      footwear: $("pFootwear").value, conditions: $("pConditions").value, restDeadline: null };
  }

  function bind() {
    if (!$("painHold")) return;
    $("painHold").onclick = function () { setHold("pain"); $("holdMessage").textContent = "Pain hold set."; };
    $("techHold").onclick = function () { setHold("technique"); $("holdMessage").textContent = "Technique hold set."; };
    $("expireTimer").onclick = function () {
      state.protocol.restDeadline = new Date(Date.now() - 1000).toISOString(); save();
      $("holdMessage").textContent = "Rest deadline expired. Reassessment is available; holds are unchanged.";
    };
    $("clearHold").onclick = function () {
      $("holdMessage").textContent = clearHold(Number($("holdIndex").value), $("clearRole").value.trim());
    };
    $("saveProtocol").onclick = function () {
      state.protocol = readProtocol(); save();
      $("protocolMessage").textContent = "Protocol saved. New sets snapshot these fields.";
    };
    ["logComplete", "logPartial", "logAbandoned"].forEach(function (id, idx) {
      $(id).onclick = function () {
        var status = ["complete", "partial", "abandoned"][idx];
        var r = logSet(status);
        $("workMessage").textContent = r.ok ? status + " set logged." : "Blocked: " + r.reason;
      };
    });
    $("runReview").onclick = function () {
      var r = reviewLoad();
      $("reviewOut").textContent = "decision: " + r.decision + "\n" +
        "reasonCode: " + r.reasonCode + "\n" +
        "citation: " + JSON.stringify(r.citation) + "\n" +
        "matchedFields: " + JSON.stringify(r.matchedFields) + "\n" +
        "missingFields: " + JSON.stringify(r.missingFields) + "\n" +
        "mismatchedFields: " + JSON.stringify(r.mismatchedFields) + (r.note ? "\n" + r.note : "");
    };
    $("exportData").onclick = function () {
      var text = JSON.stringify(state, null, 2);
      $("importBox").value = text;
      $("dataMessage").textContent = "State serialized below. Copy it before clearing browser storage.";
      try {
        var blob = new Blob([text], { type: "application/json" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a"); a.href = url; a.download = "duo-synthetic-state.json";
        if (a.click) a.click(); URL.revokeObjectURL(url);
      } catch (e) {}
    };
    $("importData").onclick = function () {
      try {
        var parsed = JSON.parse($("importBox").value);
        if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.holds) || !Array.isArray(parsed.sets))
          throw new Error("unexpected shape");
        state = parsed; save(); renderHolds(); renderSets();
        $("dataMessage").textContent = "Synthetic state imported.";
      } catch (e) { $("dataMessage").textContent = "Import rejected: " + e.message; }
    };
    $("resetData").onclick = function () {
      state = blankState(); save(); renderHolds(); renderSets();
      $("dataMessage").textContent = "Synthetic state reset.";
    };
  }

  renderHolds(); renderSets(); renderReference(); bind();

  window.DUO_DEMO = {
    REFERENCE: REFERENCE, blankState: blankState, comparability: comparability,
    activeHolds: activeHolds, setHold: setHold, clearHold: clearHold,
    logSet: logSet, reviewLoad: reviewLoad,
    getState: function () { return state; },
    setState: function (s) { state = s; save(); return state; }
  };
})();