(function (root) {
  'use strict';

  // One state record is the transaction boundary. There is deliberately no
  // in-memory source of truth and no fallback that can silently lose records.
  const DATABASE_VERSION = 1;
  const OBJECT_STORE = 'state';
  const STATE_KEY = 'current';
  const DEFAULT_DATABASE = 'duo-personal-v1';
  const MAX_BACKUP_BYTES = 32 * 1024 * 1024;
  const verifiedInspections = new WeakMap();

  function fail(code, message, cause) {
    const error = new Error(message);
    error.name = 'DuoStoreError';
    error.code = code;
    if (cause) error.cause = cause;
    return error;
  }

  function core() {
    if (!root.DuoCore || typeof root.DuoCore.validateState !== 'function' ||
        typeof root.DuoCore.initialState !== 'function') {
      throw fail('CORE_UNAVAILABLE', 'Load DuoCore before using the record store.');
    }
    return root.DuoCore;
  }

  function copy(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function checkedCopy(value, label) {
    const api = core();
    try {
      if (api.validateState(value) !== true) {
        throw new Error('validateState must return true for a valid state.');
      }
      return copy(value);
    } catch (error) {
      throw fail('INVALID_STATE', (label || 'State') + ' is invalid: ' + error.message, error);
    }
  }

  // Record identity is independent of object-property order. Array order and
  // every value (including drafts, invalid attempts, and edit audits) matter.
  // Backup digests, in contrast, use ordinary JSON.stringify as contracted.
  function comparable(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(comparable).join(',') + ']';
    return '{' + Object.keys(value).sort().map(function (key) {
      return JSON.stringify(key) + ':' + comparable(value[key]);
    }).join(',') + '}';
  }

  function equal(left, right) {
    return comparable(left) === comparable(right);
  }

  function transactionFor(database, mode) {
    if (mode === 'readwrite') {
      try {
        // Ask supporting browsers to flush writes before reporting completion.
        return database.transaction(OBJECT_STORE, mode, { durability: 'strict' });
      } catch (error) {
        if (error.name !== 'TypeError') throw error;
        // Older IndexedDB implementations do not accept transaction options.
      }
    }
    return database.transaction(OBJECT_STORE, mode);
  }

  function createStore(name) {
    if (name === undefined) name = DEFAULT_DATABASE;
    if (typeof name !== 'string' || !name.trim()) {
      throw fail('INVALID_DATABASE_NAME', 'A nonempty database name is required.');
    }

    let connection = null;
    let opening = null;
    let generation = 0;

    function connect() {
      if (connection) return Promise.resolve(connection);
      if (opening) return opening.promise;

      const token = { promise: null, cancel: null, cancelled: false };
      const startedGeneration = generation;
      opening = token;
      token.promise = new Promise(function (resolve, reject) {
        let settled = false;
        let upgradeError = null;
        let request;

        function rejectOpen(error) {
          token.cancelled = true;
          if (opening === token) opening = null;
          if (!settled) {
            settled = true;
            reject(error);
          }
        }
        token.cancel = rejectOpen;

        try {
          if (!root.indexedDB) {
            throw fail('STORAGE_UNAVAILABLE', 'IndexedDB is unavailable. Enable browser storage to save records.');
          }
          request = root.indexedDB.open(name, DATABASE_VERSION);
        } catch (error) {
          rejectOpen(error);
          return;
        }

        request.onupgradeneeded = function (event) {
          const transaction = request.transaction;
          try {
            if (token.cancelled || generation !== startedGeneration) {
              transaction.abort();
              return;
            }
            if (event.oldVersion !== 0) {
              throw fail('UNSUPPORTED_DATABASE', 'This database needs an explicit migration before it can be opened.');
            }
            const initial = checkedCopy(core().initialState(), 'Initial state');
            // Creation and the first state write commit together. An existing
            // database with a missing/corrupt record is never reset to defaults.
            request.result.createObjectStore(OBJECT_STORE).put(initial, STATE_KEY);
          } catch (error) {
            upgradeError = error;
            transaction.abort();
          }
        };
        request.onerror = function () {
          rejectOpen(upgradeError || request.error || fail('STORAGE_ERROR', 'Could not open the record store.'));
        };
        request.onblocked = function () {
          rejectOpen(fail('OPEN_BLOCKED', 'The record store is blocked by another tab. Close that tab and try again.'));
        };
        request.onsuccess = function () {
          const database = request.result;
          if (token.cancelled || generation !== startedGeneration) {
            database.close();
            rejectOpen(fail('STORE_CLOSED', 'The record store was closed while opening.'));
            return;
          }
          if (!database.objectStoreNames.contains(OBJECT_STORE)) {
            database.close();
            rejectOpen(fail('MISSING_STATE', 'The existing database has no state store. Its contents have not been replaced.'));
            return;
          }
          database.onversionchange = function () {
            database.close();
            if (connection === database) connection = null;
          };
          database.onclose = function () {
            if (connection === database) connection = null;
          };
          connection = database;
          if (opening === token) opening = null;
          settled = true;
          resolve(database);
        };
      });
      return token.promise;
    }

    async function transact(mode, expectedRevision, mutator) {
      const database = await connect();
      return new Promise(function (resolve, reject) {
        let transaction;
        let result;
        let failure = null;
        try {
          transaction = transactionFor(database, mode);
        } catch (error) {
          reject(error);
          return;
        }

        function abort(error) {
          failure = error;
          try {
            transaction.abort();
          } catch (abortError) {
            reject(error);
          }
        }

        transaction.oncomplete = function () { resolve(result); };
        transaction.onabort = function () {
          reject(failure || transaction.error || fail('TRANSACTION_ABORTED', 'The record transaction was aborted; changes were not saved.'));
        };
        transaction.onerror = function (event) {
          if (!failure) failure = event.target.error || transaction.error;
          // Do not preventDefault: request errors must abort the whole write.
        };

        let records;
        let request;
        try {
          records = transaction.objectStore(OBJECT_STORE);
          request = records.get(STATE_KEY);
        } catch (error) {
          abort(error);
          return;
        }
        request.onsuccess = function () {
          try {
            if (request.result === undefined) {
              throw fail('MISSING_STATE', 'The saved state is missing. The database has not been reset.');
            }
            const saved = checkedCopy(request.result, 'Saved state');
            if (mode === 'readonly') {
              result = saved;
              return;
            }
            if (saved.revision !== expectedRevision) {
              const error = fail('REVISION_CONFLICT', 'These records changed in another tab or operation. Reload the latest records and try again.');
              error.expectedRevision = expectedRevision;
              error.actualRevision = saved.revision;
              throw error;
            }
            if (saved.revision === Number.MAX_SAFE_INTEGER) {
              throw fail('REVISION_EXHAUSTED', 'The record revision cannot be incremented safely.');
            }

            const draft = copy(saved);
            const returned = mutator(draft);
            if (returned && typeof returned.then === 'function') {
              // A rejected async callback should not also cause an unhandled
              // rejection after the transaction has already been rejected.
              Promise.resolve(returned).catch(function () {});
              throw fail('ASYNC_MUTATOR', 'Store.update requires a synchronous mutator. Finish asynchronous work before updating records.');
            }
            const next = checkedCopy(returned === undefined ? draft : returned, 'Updated state');
            next.revision = saved.revision + 1;
            core().validateState(next);
            records.put(next, STATE_KEY);
            result = next;
          } catch (error) {
            abort(error);
          }
        };
      });
    }

    function read() {
      return transact('readonly');
    }

    async function update(expectedRevision, mutator) {
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
        throw fail('INVALID_REVISION', 'An explicit nonnegative integer revision is required to save records.');
      }
      if (typeof mutator !== 'function') {
        throw fail('INVALID_MUTATOR', 'Store.update requires a synchronous mutator function.');
      }
      return transact('readwrite', expectedRevision, mutator);
    }

    function close() {
      generation += 1;
      if (connection) {
        connection.close();
        connection = null;
      }
      if (opening) opening.cancel(fail('STORE_CLOSED', 'The record store was closed while opening.'));
    }

    // open/read/update may reopen a closed instance. close does not cancel an
    // already-running transaction; that transaction still commits or rejects.
    return { open: read, read: read, update: update, close: close };
  }

  function encodedText(text) {
    if (typeof root.TextEncoder !== 'function') {
      throw fail('INTEGRITY_UNAVAILABLE', 'SHA-256 backup verification requires a secure browser context. Open the app on localhost or HTTPS.');
    }
    return new root.TextEncoder().encode(text);
  }

  function checkBackupSize(text) {
    // Bound parsing itself, not just the parsed state. The cheap length check
    // avoids encoding an enormous string; UTF-8 counting includes multibyte
    // text and all envelope metadata in the same file-size limit.
    if (text.length > MAX_BACKUP_BYTES || encodedText(text).byteLength > MAX_BACKUP_BYTES) {
      throw fail('BACKUP_TOO_LARGE', 'Backup exceeds the 32 MiB maximum for export and import.');
    }
  }

  async function sha256(text) {
    if (!root.crypto || !root.crypto.subtle) {
      throw fail('INTEGRITY_UNAVAILABLE', 'SHA-256 backup verification requires a secure browser context. Open the app on localhost or HTTPS.');
    }
    const digest = await root.crypto.subtle.digest('SHA-256', encodedText(text));
    return Array.from(new Uint8Array(digest), function (byte) {
      return byte.toString(16).padStart(2, '0');
    }).join('');
  }

  async function exportBackup(state) {
    const snapshot = checkedCopy(state, 'Export state');
    const exportedAt = Date.now();
    const digest = await sha256(JSON.stringify(snapshot));
    const text = JSON.stringify({ format: 'duo-personal', version: 1, exportedAt: exportedAt, digest: digest, state: snapshot });
    checkBackupSize(text);
    return text;
  }

  function emptyUnconfigured(state) {
    if (state.profile !== null || state.active !== null || state.sessions.length ||
        state.workloads.length || state.protocols.length) return false;
    const initial = checkedCopy(core().initialState(), 'Initial state');
    // A profile-less store can still contain deliberate template/schedule edits.
    return equal(state.templates, initial.templates) && equal(state.schedule, initial.schedule);
  }

  function modeFor(current, incoming) {
    if (emptyUnconfigured(current)) return 'restore';
    if (current.id !== incoming.id) {
      throw fail('IDENTITY_CONFLICT', 'This backup belongs to a different record identity. Restore it only into an empty, unconfigured store.');
    }
    return 'merge';
  }

  function mergePlan(current, incoming, mode) {
    if (mode === 'restore') {
      const restored = copy(incoming);
      restored.revision = current.revision;
      return { state: restored, addedSessions: incoming.sessions.length, addedWorkloads: incoming.workloads.length, conflicts: [] };
    }

    const next = copy(current);
    const conflicts = [];
    let addedSessions = 0;
    let addedWorkloads = 0;
    const finished = new Map(current.sessions.map(function (session) { return [session.id, session]; }));

    function mergeRecords(key, label) {
      const existing = new Map(current[key].map(function (record) { return [record.id, record]; }));
      incoming[key].forEach(function (record) {
        const previous = existing.get(record.id);
        if (key === 'sessions' && current.active && current.active.id === record.id) {
          conflicts.push('Session "' + record.id + '" is active here but finished in the backup.');
        } else if (previous) {
          if (!equal(previous, record)) conflicts.push(label + ' "' + record.id + '" has different data in the backup.');
        } else {
          next[key].push(copy(record));
          if (key === 'sessions') addedSessions += 1;
          if (key === 'workloads') addedWorkloads += 1;
        }
      });
    }

    mergeRecords('protocols', 'Protocol');
    mergeRecords('sessions', 'Session');
    mergeRecords('workloads', 'Workload');

    if (incoming.active) {
      if (finished.has(incoming.active.id)) {
        conflicts.push('Session "' + incoming.active.id + '" is finished here but active in the backup.');
      } else if (current.active) {
        if (current.active.id !== incoming.active.id) {
          conflicts.push('Active session "' + current.active.id + '" conflicts with backup active session "' + incoming.active.id + '".');
        } else if (!equal(current.active, incoming.active)) {
          conflicts.push('Active session "' + incoming.active.id + '" has different data in the backup.');
        }
      } else {
        next.active = copy(incoming.active);
      }
    }

    if (!conflicts.length) {
      try {
        core().validateState(next);
      } catch (error) {
        // Individually valid states can have incompatible cross-references.
        conflicts.push('The combined records are incompatible: ' + error.message);
      }
    }
    return { state: next, addedSessions: addedSessions, addedWorkloads: addedWorkloads, conflicts: conflicts };
  }

  function previewSignature(inspection) {
    return comparable({
      incoming: inspection.incoming,
      addedSessions: inspection.addedSessions,
      addedWorkloads: inspection.addedWorkloads,
      conflicts: inspection.conflicts,
      mode: inspection.mode
    });
  }

  async function inspectBackup(text, current) {
    if (typeof text !== 'string') throw fail('INVALID_BACKUP', 'Choose a JSON backup file to inspect.');
    checkBackupSize(text);
    // Capture current before awaiting the digest; applying also checks this
    // exact baseline, not just its revision, against the transaction's state.
    const baseline = checkedCopy(current, 'Current state');
    let envelope;
    try {
      envelope = JSON.parse(text);
    } catch (error) {
      throw fail('INVALID_BACKUP', 'The backup is not valid JSON.', error);
    }
    const keys = ['format', 'version', 'exportedAt', 'digest', 'state'];
    if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope) ||
        Object.keys(envelope).length !== keys.length ||
        !keys.every(function (key) { return Object.prototype.hasOwnProperty.call(envelope, key); })) {
      throw fail('INVALID_BACKUP', 'The backup envelope is incomplete or contains unsupported fields.');
    }
    if (envelope.format !== 'duo-personal' || envelope.version !== 1) {
      throw fail('UNSUPPORTED_BACKUP', 'This is not a supported DUO Personal version 1 backup.');
    }
    if (!Number.isSafeInteger(envelope.exportedAt) || envelope.exportedAt < 0 ||
        typeof envelope.digest !== 'string' || !/^[0-9a-f]{64}$/i.test(envelope.digest)) {
      throw fail('INVALID_BACKUP', 'The backup timestamp or SHA-256 digest is invalid.');
    }
    const incoming = checkedCopy(envelope.state, 'Backup state');
    const digest = await sha256(JSON.stringify(incoming));
    if (digest !== envelope.digest.toLowerCase()) {
      throw fail('INTEGRITY_MISMATCH', 'Backup integrity check failed. The records were changed or the file is damaged.');
    }
    const mode = modeFor(baseline, incoming);
    const plan = mergePlan(baseline, incoming, mode);
    const inspection = {
      incoming: copy(incoming),
      addedSessions: plan.addedSessions,
      addedWorkloads: plan.addedWorkloads,
      conflicts: plan.conflicts.slice(),
      mode: mode
    };
    // Keep verification evidence private so editing a preview cannot bypass the
    // digest or remove a conflict. A preview must be inspected again after reload.
    verifiedInspections.set(inspection, {
      incoming: incoming,
      baseline: comparable(baseline),
      signature: previewSignature(inspection),
      mode: mode
    });
    return inspection;
  }

  function applyBackup(current, inspection) {
    const verified = verifiedInspections.get(inspection);
    if (!verified) throw fail('INVALID_INSPECTION', 'Inspect and verify the backup before importing it.');
    let unchanged = false;
    try {
      unchanged = previewSignature(inspection) === verified.signature;
    } catch (error) {
      // Malformed/cyclic replacement preview data is not a verified backup.
    }
    if (!unchanged) throw fail('INVALID_INSPECTION', 'The backup preview changed. Inspect the original backup again.');
    const baseline = checkedCopy(current, 'Current state');
    if (comparable(baseline) !== verified.baseline) {
      throw fail('STALE_PREVIEW', 'Records changed after this backup preview. Preview the backup again before importing.');
    }
    const plan = mergePlan(baseline, verified.incoming, verified.mode);
    if (plan.conflicts.length) {
      const error = fail('BACKUP_CONFLICT', 'Import blocked: ' + plan.conflicts.join(' '));
      error.conflicts = plan.conflicts.slice();
      throw error;
    }
    // This pure operation preserves current.revision. Store.update owns the one
    // revision increment and the atomic commit of the resulting state.
    return checkedCopy(plan.state, 'Imported state');
  }

  root.DuoStore = {
    MAX_BACKUP_BYTES: MAX_BACKUP_BYTES,
    createStore: createStore,
    exportBackup: exportBackup,
    inspectBackup: inspectBackup,
    applyBackup: applyBackup
  };
})(window);
