(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.DuoCore = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const MAX_TIME = 8640000000000000;
  const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
  const KINDS = ['strength', 'sprint', 'recovery'];
  const INPUT_FIELDS = ['reps', 'load', 'rir', 'quality', 'time', 'valid', 'invalidReason'];
  const EXERCISE_FIELDS = ['id', 'name', 'kind', 'equipment', 'sets', 'repsMin', 'repsMax', 'rest', 'unit', 'cue', 'setup'];
  const PROTOCOL_FIELDS = ['id', 'name', 'distance', 'distanceUnit', 'start', 'finish', 'method', 'device', 'surface', 'footwear', 'conditions', 'runIn', 'summary'];
  const LOG_FIELDS = ['id', 'key', 'exerciseId', 'set', 'status', 'reps', 'load', 'rir', 'quality', 'time', 'valid', 'invalidReason', 'at'];
  const SESSION_FIELDS = ['id', 'templateId', 'title', 'kind', 'status', 'date', 'startedAt', 'endedAt', 'planVersion', 'minutes', 'reason', 'warmup', 'warmupDone', 'hold', 'restUntil', 'draft', 'exercises', 'protocol', 'logs', 'notes', 'edits'];

  function requireValue(condition, message) {
    if (!condition) throw new Error(message);
  }

  function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  // Inspect descriptors before reading values. Imports cannot smuggle getters,
  // class instances, sparse arrays, cycles, or pollution keys into application state.
  function safeTree(value) {
    const seen = new WeakSet();
    const stack = [{ value, depth: 0 }];
    let nodes = 0;
    let textLength = 0;
    while (stack.length) {
      const item = stack.pop();
      const current = item.value;
      requireValue(++nodes <= 350000, 'Data is too large.');
      requireValue(item.depth <= 32, 'Data is too deeply nested.');
      if (current === null || typeof current === 'boolean') continue;
      if (typeof current === 'string') {
        textLength += current.length;
        requireValue(current.length <= 10000 && textLength <= 4000000, 'Text is too large.');
        continue;
      }
      if (typeof current === 'number') {
        requireValue(Number.isFinite(current), 'Numbers must be finite.');
        continue;
      }
      requireValue(typeof current === 'object', 'Data must contain only JSON values.');
      requireValue(!seen.has(current), 'Cyclic or shared object references are not allowed.');
      seen.add(current);
      const array = Array.isArray(current);
      const proto = Object.getPrototypeOf(current);
      requireValue(array ? proto === Array.prototype : proto === Object.prototype || proto === null, 'Only plain objects and arrays are allowed.');
      requireValue(Object.getOwnPropertySymbols(current).length === 0, 'Symbol fields are not allowed.');
      const descriptors = Object.getOwnPropertyDescriptors(current);
      const keys = Object.keys(descriptors);
      if (array) {
        requireValue(current.length <= 10000, 'Array is too large.');
        requireValue(keys.length === current.length + 1, 'Sparse arrays and extra array fields are not allowed.');
      } else {
        requireValue(keys.length <= 64, 'Object has too many fields.');
      }
      for (const key of keys) {
        requireValue(key.length <= 128 && !BAD_KEYS.has(key), 'Unsafe object field.');
        if (array && key === 'length') continue;
        if (array) requireValue(/^(0|[1-9]\d*)$/.test(key) && Number(key) < current.length, 'Invalid array field.');
        const descriptor = descriptors[key];
        requireValue(Object.prototype.hasOwnProperty.call(descriptor, 'value') && descriptor.enumerable, 'Accessors and hidden fields are not allowed.');
        stack.push({ value: descriptor.value, depth: item.depth + 1 });
      }
    }
  }

  function copy(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function object(value, fields, name, optional) {
    requireValue(isObject(value), `${name} must be an object.`);
    const allowed = new Set(fields);
    for (const key of Object.keys(value)) requireValue(allowed.has(key), `Unknown ${name} field: ${key}.`);
    if (!optional) {
      for (const key of fields) requireValue(Object.prototype.hasOwnProperty.call(value, key), `Missing ${name}.${key}.`);
    }
  }

  function text(value, name, max, empty) {
    requireValue(typeof value === 'string' && value.length <= max && (empty || value.trim().length > 0), `${name} must be ${empty ? 'a' : 'a nonempty'} string of at most ${max} characters.`);
  }

  function number(value, name, min, max, integer) {
    requireValue(typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max && (!integer || Number.isSafeInteger(value)), `${name} must be ${integer ? 'an integer' : 'a number'} between ${min} and ${max}.`);
  }

  function choice(value, values, name) {
    requireValue(values.includes(value), `Invalid ${name}.`);
  }

  function boolean(value, name) {
    requireValue(typeof value === 'boolean', `${name} must be true or false.`);
  }

  function id(value, name) {
    text(value, name, 128, false);
    requireValue(/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value) && !BAD_KEYS.has(value), `${name} contains unsafe characters.`);
  }

  function list(value, name, min, max) {
    requireValue(Array.isArray(value) && value.length >= min && value.length <= max, `${name} must contain between ${min} and ${max} items.`);
  }

  function timestamp(value, name) {
    number(value, name, 0, MAX_TIME, true);
  }

  function date(value, name) {
    text(value, name, 10, false);
    requireValue(/^\d{4}-\d{2}-\d{2}$/.test(value), `${name} must be YYYY-MM-DD.`);
    const parsed = new Date(`${value}T12:00:00.000Z`);
    requireValue(Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value, `${name} is not a calendar date.`);
  }

  function unique(values, name) {
    requireValue(new Set(values).size === values.length, `Duplicate ${name}.`);
  }

  function equal(left, right) {
    if (left === right) return true;
    if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') return false;
    if (Array.isArray(left) !== Array.isArray(right)) return false;
    const keys = Object.keys(left);
    return keys.length === Object.keys(right).length && keys.every(key => Object.prototype.hasOwnProperty.call(right, key) && equal(left[key], right[key]));
  }

  function uid() {
    const crypto = typeof globalThis === 'object' && globalThis.crypto;
    if (crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    if (crypto && typeof crypto.getRandomValues === 'function') {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      return 'id-' + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    }
    // Old file:// browsers may not expose Web Crypto. IDs are identifiers, not secrets.
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + '-' + Math.random().toString(36).slice(2);
  }

  function localDate(now = Date.now()) {
    timestamp(now, 'now');
    const current = new Date(now);
    const year = current.getFullYear();
    requireValue(year >= 0 && year <= 9999, 'Date is outside the supported calendar range.');
    return String(year).padStart(4, '0') + '-' + String(current.getMonth() + 1).padStart(2, '0') + '-' + String(current.getDate()).padStart(2, '0');
  }

  function exercise(idValue, name, equipment, cue, setup) {
    return { id: idValue, name, kind: 'strength', equipment, sets: 2, repsMin: 6, repsMax: 10, rest: 120, unit: 'lb', cue, setup };
  }

  function starterTemplates() {
    const warmup = 'App starting point — editable. Take 5–8 minutes for easy movement, then comfortable uncounted rehearsal sets. Choose your own manageable load; stop for pain or a change in technique.';
    return [
      {
        id: 'strength-a', title: 'Strength A', kind: 'strength', minutes: 35, warmup,
        exercises: [
          exercise('squat', 'Goblet squat', 'dumbbell · goblet squat', 'Move smoothly through a comfortable range.', 'Use a stable stance and a load you can control. Leave repetitions in reserve.'),
          exercise('press', 'Dumbbell bench press', 'dumbbells · flat bench', 'Keep the movement controlled; stop before grinding.', 'Use a stable bench and a manageable pair of dumbbells. Ask for setup help if unfamiliar.'),
          exercise('row', 'Supported dumbbell row', 'dumbbell · supported row', 'Keep the torso supported and pull without twisting.', 'Support one hand on a stable bench. Reps are per side; record the load of one dumbbell.')
        ]
      },
      {
        id: 'strength-b', title: 'Strength B', kind: 'strength', minutes: 35, warmup,
        exercises: [
          exercise('hinge', 'Dumbbell Romanian deadlift', 'dumbbells · Romanian deadlift', 'Hinge at the hips within a comfortable range.', 'Practice the hinge first. Record the combined dumbbell load; use a load you can control.'),
          exercise('split-squat', 'Supported split squat', 'dumbbell · supported split squat', 'Use support for balance and move smoothly.', 'Hold stable support. Reps are per side; record any added load, or explicitly enter 0.'),
          exercise('pulldown', 'Lat pulldown', 'cable · lat pulldown', 'Pull smoothly without swinging.', 'Adjust the seat and pad. Record the machine load; different machines are different variants.')
        ]
      },
      {
        id: 'speed', title: 'Speed practice', kind: 'sprint', minutes: 25,
        warmup: 'App starting point — editable. Take 8–10 minutes for easy movement and progressive, comfortable build-ups. Confirm a clear route and your saved measurement protocol before timing.',
        exercises: [{ id: 'timed-run', name: 'Timed run', kind: 'sprint', equipment: 'running · saved protocol', sets: 3, repsMin: 1, repsMax: 1, rest: 180, unit: 's', cue: 'Repeat the same setup. Stop if pain or technique changes.', setup: 'Use the distance, start, finish and timing method in your saved protocol. Rest fully between attempts; do not force a maximal effort.' }]
      },
      {
        id: 'recovery', title: 'Easy recovery', kind: 'recovery', minutes: 20,
        warmup: 'App starting point — editable. Start gently for 2–3 minutes and check that movement is comfortable.',
        exercises: [{ id: 'easy-walk', name: 'Easy walk', kind: 'recovery', equipment: 'walking · level route', sets: 2, repsMin: 5, repsMax: 8, rest: 30, unit: 'min', cue: 'Keep a comfortable conversational pace.', setup: 'Choose a level, familiar route. Log elapsed minutes; stop if symptoms appear.' }]
      }
    ];
  }

  const HOME_VARIANTS = {
    squat: ['Chair squat', 'bodyweight · chair squat', 'Stand and sit with control through a comfortable range.', 'Use a stable chair. Record 0 for no added load.'],
    press: ['Wall push-up', 'bodyweight · wall push-up', 'Move as one unit and keep the effort comfortable.', 'Use a solid wall and a comfortable stance. Record 0 for no added load.'],
    row: ['Prone W raise', 'bodyweight · prone W raise', 'Lift gently without shrugging or arching.', 'Lie on a comfortable surface, elbows in a W. Record 0 for no added load.'],
    hinge: ['Glute bridge', 'bodyweight · glute bridge', 'Lift smoothly without arching the lower back.', 'Lie on a comfortable surface with feet supported. Record 0 for no added load.'],
    'split-squat': ['Supported split squat', 'bodyweight · supported split squat', 'Use support for balance and a comfortable range.', 'Use a stable support. Reps are per side; record 0 for no added load.'],
    pulldown: ['Standing wall slide', 'bodyweight · wall slide', 'Slide only as far as comfortable without forcing the range.', 'Stand by a solid wall. Record 0 for no added load.']
  };

  function initialState() {
    return {
      schema: 1, id: uid(), revision: 0, profile: null, templates: starterTemplates(),
      schedule: ['rest', 'strength-a', 'rest', 'speed', 'rest', 'strength-b', 'recovery'],
      protocols: [], sessions: [], workloads: [], active: null
    };
  }

  function validateExercise(value, name) {
    object(value, EXERCISE_FIELDS, name);
    id(value.id, `${name}.id`);
    text(value.name, `${name}.name`, 160, false);
    choice(value.kind, KINDS, `${name}.kind`);
    text(value.equipment, `${name}.equipment`, 240, false);
    number(value.sets, `${name}.sets`, 1, 20, true);
    number(value.repsMin, `${name}.repsMin`, 1, 1000, true);
    number(value.repsMax, `${name}.repsMax`, value.repsMin, 1000, true);
    number(value.rest, `${name}.rest`, 0, 3600, true);
    choice(value.unit, value.kind === 'strength' ? ['lb', 'kg'] : value.kind === 'sprint' ? ['s'] : ['s', 'min'], `${name}.unit`);
    text(value.cue, `${name}.cue`, 2000, true);
    text(value.setup, `${name}.setup`, 2000, true);
  }

  function validateExercises(exercises, kind, name) {
    list(exercises, name, 1, 30);
    exercises.forEach((value, index) => {
      validateExercise(value, `${name}[${index}]`);
      requireValue(value.kind === kind, `${name} must match the session or template kind.`);
    });
    unique(exercises.map(value => value.id), 'exercise IDs');
    requireValue(exercises.reduce((sum, value) => sum + value.sets, 0) <= 200, 'Prescription has too many sets.');
  }

  function validateProtocol(value, name) {
    object(value, PROTOCOL_FIELDS, name);
    id(value.id, `${name}.id`);
    text(value.name, `${name}.name`, 160, false);
    number(value.distance, `${name}.distance`, 0.01, 100000, false);
    choice(value.distanceUnit, ['m', 'yd'], `${name}.distanceUnit`);
    for (const key of ['start', 'finish', 'method', 'device', 'surface', 'footwear', 'conditions']) text(value[key], `${name}.${key}`, 500, false);
    if (typeof value.runIn === 'number') number(value.runIn, `${name}.runIn`, 0, 100000, false);
    else text(value.runIn, `${name}.runIn`, 500, false);
    choice(value.summary, ['best', 'median'], `${name}.summary`);
  }

  function steps(session) {
    const result = [];
    for (const current of session.exercises) {
      for (let set = 1; set <= current.sets; set++) {
        result.push({ exercise: current, set, key: `${current.id}:${set}`, index: result.length });
      }
    }
    return result;
  }

  function strongerHold(current, quality) {
    if (current === 'pain' || quality === 'pain') return 'pain';
    if (current === 'technique' || quality === 'technique') return 'technique';
    return null;
  }

  function validateLog(log, current, name) {
    object(log, LOG_FIELDS, name);
    id(log.id, `${name}.id`);
    requireValue(log.exerciseId === current.id, `${name} has an unknown exercise.`);
    number(log.set, `${name}.set`, 1, current.sets, true);
    requireValue(log.key === `${current.id}:${log.set}`, `${name} has an invalid set key.`);
    choice(log.status, ['done', 'skipped'], `${name}.status`);
    choice(log.quality, ['good', 'technique', 'pain'], `${name}.quality`);
    timestamp(log.at, `${name}.at`);
    text(log.invalidReason, `${name}.invalidReason`, 1000, true);
    for (const key of ['reps', 'load', 'rir', 'time']) {
      if (log[key] !== null) number(log[key], `${name}.${key}`, key === 'time' ? 0.001 : 0, key === 'rir' ? 10 : key === 'load' ? 10000 : key === 'reps' ? 1000 : 86400, key === 'reps' || key === 'rir');
    }
    if (log.status === 'skipped') {
      requireValue(['reps', 'load', 'rir', 'time', 'valid'].every(key => log[key] === null) && log.quality === 'good', 'Skipped sets cannot contain completed work.');
      text(log.invalidReason, 'Skip reason', 1000, false);
      return;
    }
    if (current.kind === 'strength') {
      requireValue(log.reps !== null, 'Enter the repetitions performed.');
      requireValue(log.reps > 0 || log.quality !== 'good', 'A good completed set requires at least one repetition.');
      requireValue(log.load !== null, 'Enter a load explicitly; 0 is allowed.');
      requireValue(log.time === null && log.valid === null && log.invalidReason === '', 'Strength sets cannot contain sprint fields.');
    } else if (current.kind === 'sprint') {
      boolean(log.valid, 'Sprint validity');
      requireValue(log.reps === null && log.load === null && log.rir === null, 'Sprint attempts cannot contain strength fields.');
      if (log.valid) {
        requireValue(log.time !== null, 'A valid sprint requires a time.');
        requireValue(log.invalidReason === '', 'Valid attempts cannot have an invalid reason.');
      } else {
        text(log.invalidReason, 'Invalid attempt reason', 1000, false);
      }
    } else {
      requireValue(log.time !== null || log.reps !== null, 'Enter the recovery duration in time (or reps).');
      requireValue(log.time !== null || log.reps > 0 || log.quality !== 'good', 'A good recovery entry requires a positive duration.');
      requireValue(log.load === null || log.load === 0, 'Recovery must not prescribe an added load.');
      requireValue(log.rir === null && log.valid === null && log.invalidReason === '', 'Recovery sets cannot contain effort or sprint validity fields.');
    }
  }

  function validateSession(value, name) {
    object(value, SESSION_FIELDS, name);
    id(value.id, `${name}.id`);
    id(value.templateId, `${name}.templateId`);
    text(value.title, `${name}.title`, 160, false);
    choice(value.kind, KINDS, `${name}.kind`);
    choice(value.status, ['active', 'completed', 'partial'], `${name}.status`);
    date(value.date, `${name}.date`);
    timestamp(value.startedAt, `${name}.startedAt`);
    number(value.planVersion, `${name}.planVersion`, 0, Number.MAX_SAFE_INTEGER, true);
    number(value.minutes, `${name}.minutes`, 1, 1440, true);
    text(value.reason, `${name}.reason`, 4000, true);
    text(value.warmup, `${name}.warmup`, 4000, false);
    boolean(value.warmupDone, `${name}.warmupDone`);
    choice(value.hold, [null, 'pain', 'technique'], `${name}.hold`);
    timestamp(value.restUntil, `${name}.restUntil`);
    requireValue(value.restUntil === 0 || value.restUntil >= value.startedAt, 'Rest deadline precedes the session.');
    requireValue(isObject(value.draft) && Object.keys(value.draft).length <= 32, 'Draft must be an object with at most 32 fields.');
    text(value.notes, `${name}.notes`, 4000, true);
    if (value.status === 'active') requireValue(value.endedAt === null, 'An active session cannot have an end time.');
    else {
      timestamp(value.endedAt, `${name}.endedAt`);
      requireValue(value.endedAt >= value.startedAt && value.restUntil === 0, 'Finished sessions require a valid end time and no running rest timer.');
    }
    validateExercises(value.exercises, value.kind, `${name}.exercises`);
    if (value.kind === 'sprint') validateProtocol(value.protocol, `${name}.protocol`);
    else requireValue(value.protocol === null, 'Only sprint sessions may contain a protocol.');
    const prescription = steps(value);
    list(value.logs, `${name}.logs`, 0, prescription.length);
    unique(value.logs.map(log => log && log.id), 'log IDs');
    unique(value.logs.map(log => log && log.key), 'set keys');
    let requiredHold = null;
    let previousTime = value.startedAt;
    value.logs.forEach((log, index) => {
      const expected = prescription[index];
      requireValue(isObject(log) && log.key === expected.key, 'Logs must follow the saved prescription without gaps.');
      validateLog(log, expected.exercise, `${name}.logs[${index}]`);
      requireValue(log.at >= previousTime && (value.endedAt === null || log.at <= value.endedAt), 'Log timestamps are inconsistent.');
      previousTime = log.at;
      requiredHold = strongerHold(requiredHold, log.quality);
    });
    list(value.edits, `${name}.edits`, 0, 2000);
    const audit = new Map();
    let editTime = value.startedAt;
    value.edits.forEach((edit, index) => {
      object(edit, ['at', 'before', 'after'], `${name}.edits[${index}]`);
      timestamp(edit.at, 'Correction time');
      requireValue(edit.at >= editTime, 'Corrections must be in chronological order.');
      editTime = edit.at;
      requireValue(isObject(edit.before) && isObject(edit.after), 'Corrections require before and after logs.');
      const current = value.exercises.find(item => item.id === edit.before.exerciseId);
      requireValue(!!current, 'Correction has an unknown exercise.');
      validateLog(edit.before, current, 'Correction before');
      validateLog(edit.after, current, 'Correction after');
      for (const key of ['id', 'key', 'exerciseId', 'set', 'status', 'at']) requireValue(edit.before[key] === edit.after[key], `Correction cannot change ${key}.`);
      requireValue(edit.at >= edit.before.at && edit.before.at >= value.startedAt, 'Correction precedes the observation.');
      requireValue(value.endedAt === null || edit.before.at <= value.endedAt, 'Corrected observation follows the session end.');
      requireValue(!equal(edit.before, edit.after), 'Correction must change a value.');
      if (audit.has(edit.before.id)) requireValue(equal(audit.get(edit.before.id), edit.before), 'Correction audit chain is inconsistent.');
      audit.set(edit.before.id, edit.after);
      requiredHold = strongerHold(strongerHold(requiredHold, edit.before.quality), edit.after.quality);
    });
    for (const log of value.logs) {
      if (audit.has(log.id)) requireValue(equal(audit.get(log.id), log), 'Current log does not match its correction audit.');
    }
    requireValue(strongerHold(value.hold, requiredHold) === value.hold, 'Pain and technique observations require a persistent hold.');
    if (value.status === 'completed') requireValue(isComplete(value), 'Completed session is inconsistent with its prescription, warmup, or hold.');
    return true;
  }

  function isComplete(session) {
    return session.warmupDone && session.hold === null && session.logs.length === steps(session).length && session.logs.every(log => log.status === 'done' && log.quality === 'good');
  }

  function validateState(value) {
    safeTree(value);
    object(value, ['schema', 'id', 'revision', 'profile', 'templates', 'schedule', 'protocols', 'sessions', 'workloads', 'active'], 'state');
    requireValue(value.schema === 1, 'Unsupported state schema.');
    id(value.id, 'state.id');
    number(value.revision, 'state.revision', 0, Number.MAX_SAFE_INTEGER, true);
    if (value.profile !== null) {
      object(value.profile, ['name', 'sport', 'goal', 'equipment', 'experience', 'unit', 'minutes'], 'profile');
      text(value.profile.name, 'profile.name', 160, true);
      text(value.profile.sport, 'profile.sport', 160, true);
      choice(value.profile.goal, ['strength', 'speed', 'consistent'], 'profile.goal');
      choice(value.profile.equipment, ['gym', 'home'], 'profile.equipment');
      choice(value.profile.experience, ['new', 'experienced'], 'profile.experience');
      choice(value.profile.unit, ['lb', 'kg'], 'profile.unit');
      number(value.profile.minutes, 'profile.minutes', 1, 1440, true);
    }
    list(value.templates, 'templates', 0, 50);
    value.templates.forEach((template, index) => {
      object(template, ['id', 'title', 'kind', 'minutes', 'warmup', 'exercises'], `templates[${index}]`);
      id(template.id, 'Template ID');
      requireValue(template.id !== 'rest' && template.id !== 'team', 'Template ID is reserved for the schedule.');
      text(template.title, 'Template title', 160, false);
      choice(template.kind, KINDS, 'Template kind');
      number(template.minutes, 'Template minutes', 1, 1440, true);
      text(template.warmup, 'Template warmup', 4000, false);
      validateExercises(template.exercises, template.kind, 'Template exercises');
    });
    unique(value.templates.map(template => template.id), 'template IDs');
    list(value.schedule, 'schedule', 7, 7);
    const templateIDs = new Set(value.templates.map(template => template.id));
    value.schedule.forEach(entry => requireValue(typeof entry === 'string' && (entry === 'rest' || entry === 'team' || templateIDs.has(entry)), 'Schedule refers to an unknown template.'));
    list(value.protocols, 'protocols', 0, 500);
    value.protocols.forEach((protocol, index) => validateProtocol(protocol, `protocols[${index}]`));
    unique(value.protocols.map(protocol => protocol.id), 'protocol IDs');
    list(value.sessions, 'sessions', 0, 5000);
    const allSessions = value.active === null ? value.sessions : value.sessions.concat([value.active]);
    const logIDs = new Set();
    const protocolMap = new Map(value.protocols.map(protocol => [protocol.id, protocol]));
    allSessions.forEach((session, index) => {
      validateSession(session, `sessions[${index}]`);
      if (index < value.sessions.length) requireValue(session.status !== 'active', 'Inactive sessions cannot have active status.');
      else requireValue(session.status === 'active', 'The active slot must contain an active session.');
      if (session.protocol) requireValue(protocolMap.has(session.protocol.id) && equal(protocolMap.get(session.protocol.id), session.protocol), 'Used protocols are immutable; create a new protocol for changed conditions or methods.');
      const sessionLogIDs = new Set(session.logs.map(log => log.id));
      for (const edit of session.edits) sessionLogIDs.add(edit.before.id);
      for (const logID of sessionLogIDs) {
        requireValue(!logIDs.has(logID), 'Duplicate log IDs across sessions.');
        logIDs.add(logID);
      }
    });
    unique(allSessions.map(session => session.id), 'session IDs (including active)');
    list(value.workloads, 'workloads', 0, 10000);
    value.workloads.forEach((workload, index) => {
      object(workload, ['id', 'date', 'title', 'minutes', 'intensity', 'notes'], `workloads[${index}]`);
      id(workload.id, 'Workload ID');
      date(workload.date, 'Workload date');
      text(workload.title, 'Workload title', 160, false);
      number(workload.minutes, 'Workload minutes', 1, 1440, true);
      choice(workload.intensity, ['easy', 'moderate', 'hard'], 'Workload intensity');
      text(workload.notes, 'Workload notes', 4000, true);
    });
    unique(value.workloads.map(workload => workload.id), 'workload IDs');
    return true;
  }

  function checkedSession(session) {
    safeTree(session);
    validateSession(session, 'session');
  }

  function checkNow(session, now) {
    timestamp(now, 'now');
    const latestLog = session.logs.length ? session.logs[session.logs.length - 1].at : session.startedAt;
    const latestEdit = session.edits.length ? session.edits[session.edits.length - 1].at : session.startedAt;
    requireValue(now >= Math.max(session.startedAt, latestLog, latestEdit, session.endedAt || 0), 'Time precedes the latest saved session activity.');
  }

  function buildSession(state, templateId, options = {}, now = Date.now()) {
    validateState(state);
    requireValue(state.profile !== null, 'Save your profile before starting a session.');
    safeTree(options);
    object(options, ['minutes', 'energy', 'pain', 'hardToday', 'protocolId'], 'Session options', true);
    timestamp(now, 'now');
    requireValue(state.active === null, 'Finish the active session before starting another.');
    const template = state.templates.find(item => item.id === templateId);
    requireValue(!!template, 'Unknown training template.');
    choice(options.energy, ['normal', 'low'], 'energy');
    boolean(options.pain, 'Symptom check');
    boolean(options.hardToday, 'Hard-activity check');
    requireValue(!options.pain, 'Pain or symptoms reported: physical work is on hold.');
    requireValue(!options.hardToday || template.kind === 'recovery', 'Hard activity today: choose recovery instead of strength or sprint work.');
    const minutes = options.minutes === undefined ? (state.profile ? state.profile.minutes : template.minutes) : options.minutes;
    number(minutes, 'Available minutes', 1, 1440, true);
    const warmupMinutes = template.kind === 'sprint' ? 8 : template.kind === 'recovery' ? 3 : 5;
    requireValue(minutes >= warmupMinutes + 2, 'Time budget is too short for the warmup and a work set. Choose another time or recovery.');
    let protocol = null;
    if (template.kind === 'sprint') {
      const found = state.protocols.find(item => item.id === options.protocolId);
      requireValue(!!found, 'Choose an explicit saved sprint protocol before starting.');
      protocol = copy(found);
    }
    let exercises = copy(template.exercises);
    const reasons = ['Editable app starting point; not an individualized optimized program.'];
    const original = starterTemplates().find(item => item.id === template.id);
    let homeAdapted = false;
    if (state.profile) {
      exercises = exercises.map(current => {
        const starter = original && original.exercises.find(item => item.id === current.id);
        // A renamed/re-equipped exercise is a deliberate custom variant. Preserve it.
        if (starter && current.name === starter.name && current.equipment === starter.equipment) {
          if (state.profile.equipment === 'home' && HOME_VARIANTS[current.id]) {
            const variant = HOME_VARIANTS[current.id];
            current.name = variant[0]; current.equipment = variant[1]; current.cue = variant[2]; current.setup = variant[3];
            homeAdapted = true;
          }
          if (current.kind === 'strength') current.unit = state.profile.unit;
        }
        return current;
      });
    }
    if (homeAdapted) reasons.push('Home bodyweight variants selected from the profile; edited doses retained.');
    const originalCount = exercises.reduce((sum, current) => sum + current.sets, 0);
    if (options.energy === 'low') {
      exercises.forEach(current => { current.sets = Math.max(1, current.sets - 1); });
      reasons.push('Low energy: one fewer set per exercise, with a minimum of one.');
    }
    if (minutes < template.minutes) {
      const ratio = Math.min(1, (minutes - warmupMinutes) / Math.max(1, template.minutes - warmupMinutes));
      const target = Math.max(1, Math.floor(originalCount * ratio));
      const available = exercises.reduce((sum, current) => sum + current.sets, 0);
      if (target < available) {
        const allocations = exercises.map(() => 0);
        let allocated = 0;
        while (allocated < target) {
          for (let index = 0; index < exercises.length && allocated < target; index++) {
            if (allocations[index] < exercises[index].sets) { allocations[index]++; allocated++; }
          }
        }
        exercises = exercises.map((current, index) => ({ ...current, sets: allocations[index] })).filter(current => current.sets > 0);
      }
      reasons.push(`Short-time rule: ${minutes} of ${template.minutes} planned minutes; preserve the warmup and rest intervals, reduce work sets.`);
    }
    const actualCount = exercises.reduce((sum, current) => sum + current.sets, 0);
    if (actualCount !== originalCount) reasons.push(`${actualCount} of ${originalCount} work sets retained in this saved prescription. No make-up volume.`);
    const session = {
      id: uid(), templateId: template.id, title: template.title, kind: template.kind, status: 'active',
      date: localDate(now), startedAt: now, endedAt: null, planVersion: state.revision,
      minutes, reason: reasons.join(' '), warmup: template.warmup, warmupDone: false,
      hold: null, restUntil: 0, draft: {}, exercises, protocol, logs: [], notes: '', edits: []
    };
    validateSession(session, 'session');
    return session;
  }

  function nextStep(session) {
    checkedSession(session);
    if (session.status !== 'active') return null;
    const prescription = steps(session);
    const next = prescription[session.logs.length];
    return next ? copy({ ...next, total: prescription.length }) : null;
  }

  function recordSet(session, input, now = Date.now()) {
    checkedSession(session);
    safeTree(input);
    object(input, INPUT_FIELDS, 'Set input', true);
    checkNow(session, now);
    requireValue(session.status === 'active', 'Only an active session can record work.');
    requireValue(session.hold === null, `Session is on ${session.hold} hold. Finish it partial and review before further work.`);
    requireValue(session.warmupDone, 'Complete and confirm the warmup before recording work.');
    requireValue(now >= session.restUntil, 'Rest is still running; reassess when the deadline has passed.');
    const next = steps(session)[session.logs.length];
    requireValue(!!next, 'All prescribed sets have already been recorded.');
    const log = {
      id: uid(), key: next.key, exerciseId: next.exercise.id, set: next.set, status: 'done',
      reps: input.reps === undefined ? null : input.reps,
      load: input.load === undefined ? null : input.load,
      rir: input.rir === undefined ? null : input.rir,
      quality: input.quality,
      time: input.time === undefined ? null : input.time,
      valid: input.valid === undefined ? null : input.valid,
      invalidReason: input.invalidReason === undefined ? '' : input.invalidReason, at: now
    };
    validateLog(log, next.exercise, 'Set');
    const result = copy(session);
    result.logs.push(log);
    result.hold = strongerHold(result.hold, log.quality);
    result.draft = {};
    result.restUntil = result.logs.length < steps(result).length ? now + next.exercise.rest * 1000 : 0;
    timestamp(result.restUntil, 'Rest deadline');
    validateSession(result, 'session');
    return result;
  }

  function skipSet(session, reason, now = Date.now()) {
    checkedSession(session);
    checkNow(session, now);
    requireValue(session.status === 'active', 'Only an active session can skip work.');
    text(reason, 'Skip reason', 1000, false);
    const next = steps(session)[session.logs.length];
    requireValue(!!next, 'All prescribed sets have already been recorded.');
    const result = copy(session);
    result.logs.push({ id: uid(), key: next.key, exerciseId: next.exercise.id, set: next.set, status: 'skipped', reps: null, load: null, rir: null, quality: 'good', time: null, valid: null, invalidReason: reason, at: now });
    result.draft = {};
    // Skipping is not physical work and is allowed during a hold/rest. It must not
    // shorten the rest deadline before any subsequent work.
    validateSession(result, 'session');
    return result;
  }

  function undoLast(session) {
    checkedSession(session);
    requireValue(session.status === 'active', 'Only an active session can undo its last entry. Use a correction for saved history.');
    requireValue(session.logs.length > 0, 'There is no entry to undo.');
    const result = copy(session);
    const removed = result.logs.pop();
    result.hold = strongerHold(result.hold, removed.quality);
    result.restUntil = 0;
    result.draft = {};
    validateSession(result, 'session');
    return result;
  }

  function finishSession(session, notes = '', now = Date.now()) {
    checkedSession(session);
    checkNow(session, now);
    requireValue(session.status === 'active', 'This session is already finished.');
    text(notes, 'Session notes', 4000, true);
    const result = copy(session);
    result.status = isComplete(result) ? 'completed' : 'partial';
    result.endedAt = now;
    result.restUntil = 0;
    result.notes = notes;
    result.draft = {};
    validateSession(result, 'session');
    return result;
  }

  function correctLog(session, logId, patch, now = Date.now()) {
    checkedSession(session);
    safeTree(patch);
    object(patch, INPUT_FIELDS, 'Correction', true);
    checkNow(session, now);
    const index = session.logs.findIndex(log => log.id === logId);
    requireValue(index !== -1, 'Unknown log to correct.');
    requireValue(Object.keys(patch).length > 0, 'Correction must change a value.');
    const before = session.logs[index];
    const after = { ...copy(before), ...copy(patch) };
    requireValue(!equal(before, after), 'Correction must change a value.');
    const current = session.exercises.find(item => item.id === before.exerciseId);
    validateLog(after, current, 'Corrected log');
    const result = copy(session);
    result.logs[index] = after;
    result.edits.push({ at: now, before: copy(before), after: copy(after) });
    result.hold = strongerHold(strongerHold(result.hold, before.quality), after.quality);
    if (result.status === 'completed' && !isComplete(result)) result.status = 'partial';
    validateSession(result, 'session');
    return result;
  }

  function chronological(left, right) {
    return (left.endedAt || left.startedAt) - (right.endedAt || right.startedAt) || left.startedAt - right.startedAt || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
  }

  function matches(left, right) {
    return ['id', 'name', 'kind', 'equipment', 'unit', 'sets', 'repsMin', 'repsMax'].every(key => left[key] === right[key]);
  }

  function recommendation(state, current) {
    validateState(state);
    safeTree(current);
    validateExercise(current, 'exercise');
    const activeHold = state.active && state.active.hold;
    const holdDetail = activeHold ? `The active session is on a ${activeHold} hold. Finish it partial and review before further work.` : '';
    if (current.kind !== 'strength') return activeHold
      ? { label: 'Pause and review', detail: holdDetail, load: null, sourceId: null }
      : { label: 'Follow the saved prescription', detail: 'Use the saved setup and record what happened. No working load is estimated.', load: null, sourceId: null };
    const candidates = state.sessions.filter(session => session.exercises.some(item => matches(item, current))).sort(chronological);
    const latest = candidates[candidates.length - 1];
    const completed = candidates.filter(session => session.status === 'completed');
    const source = completed[completed.length - 1];
    if (!source) {
      if (activeHold) return { label: 'Pause and review', detail: `${holdDetail} No fully completed matching load history is saved.`, load: null, sourceId: null };
      return {
        label: latest && latest.hold ? 'Pause and review' : 'Choose a manageable starting load',
        detail: latest && latest.hold ? 'The latest matching session has a pain or technique hold. There is no eligible completed load history.' : 'No fully completed matching prescription is saved. Enter your own load, including 0 when appropriate; unknown effort stays unknown.',
        load: null, sourceId: null
      };
    }
    const logs = source.logs.filter(log => log.exerciseId === current.id);
    const load = logs[logs.length - 1].load;
    const history = `Last logged load from the matching completed prescription: ${load} ${current.unit}. This is history, not a prescribed current load.`;
    if (activeHold) return { label: 'Pause and review', detail: `${holdDetail} ${history}`, load, sourceId: source.id };
    if (latest !== source) return { label: latest.hold ? 'Pause and review' : 'Review the partial session', detail: `${history} A newer matching session was partial; it cannot earn progression.`, load, sourceId: source.id };
    if (logs.some(log => log.rir === null)) return { label: 'Record effort before reviewing load', detail: `${history} At least one RIR value is unknown, so load-review eligibility is unknown.`, load, sourceId: source.id };
    const ready = logs.length === current.sets && logs.every(log => log.status === 'done' && log.quality === 'good' && log.reps >= current.repsMax && log.rir >= 2 && log.load === load);
    return ready
      ? { label: 'Ready to review load', detail: `${history} Every prescribed set reached the upper rep target with at least 2 RIR and good quality. Review before deciding; no increase is automatic.`, load, sourceId: source.id }
      : { label: 'Review before repeating', detail: `${history} Keep the editable rep target and review the recorded reps, effort and any varying loads. No automatic increase.`, load, sourceId: source.id };
  }

  function sprintSeries(state, protocolId) {
    validateState(state);
    const protocol = state.protocols.find(item => item.id === protocolId);
    if (!protocol) return [];
    const series = [];
    for (const session of state.sessions.slice().sort(chronological)) {
      if (session.status !== 'completed' || session.kind !== 'sprint' || session.protocol.id !== protocolId) continue;
      const times = session.logs.filter(log => log.status === 'done' && log.valid && log.quality === 'good').map(log => log.time).sort((left, right) => left - right);
      if (!times.length) continue;
      const middle = Math.floor(times.length / 2);
      const value = protocol.summary === 'best' ? times[0] : times.length % 2 ? times[middle] : (times[middle - 1] + times[middle]) / 2;
      series.push({ sessionId: session.id, date: session.date, value, attempts: session.logs.length, invalid: session.logs.filter(log => log.valid === false).length });
    }
    return series;
  }

  function strengthSeries(state, exerciseId) {
    validateState(state);
    const series = [];
    for (const session of state.sessions.slice().sort(chronological)) {
      if (session.status !== 'completed' || session.kind !== 'strength') continue;
      const current = session.exercises.find(item => item.id === exerciseId);
      if (!current) continue;
      const logs = session.logs.filter(log => log.exerciseId === exerciseId && log.status === 'done' && log.quality === 'good');
      // One actual observation per session: heaviest recorded set, then most reps.
      // Keep its paired reps; never combine a load from one set with another's reps.
      const observation = logs.reduce((best, log) => !best || log.load > best.load || (log.load === best.load && log.reps > best.reps) ? log : best, null);
      if (observation) series.push({ sessionId: session.id, date: session.date, load: observation.load, reps: observation.reps, unit: current.unit, equipment: current.equipment, name: current.name, sets: current.sets, repsMin: current.repsMin, repsMax: current.repsMax });
    }
    return series;
  }

  return Object.freeze({ uid, localDate, initialState, buildSession, nextStep, recordSet, skipSet, undoLast, finishSession, correctLog, recommendation, sprintSeries, strengthSeries, validateState });
});
