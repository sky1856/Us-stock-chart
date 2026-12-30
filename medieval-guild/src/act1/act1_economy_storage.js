import { createSaveEnvelope, createSaveSystem, DEFAULT_PREFIX, SAVE_FORMAT, verifyEnvelope } from './save_and_respawn.js';

const character = DEFAULT_PREFIX + '.auto.' + SAVE_FORMAT;
export const ECONOMY_KEYS = Object.freeze({
  character,
  backup: character + '.bak',
  stash: 'darksalt_shared_stash_v1',
  job: 'darksalt_act1.job_change_v1',
  shop: 'darksalt_act1.inn_rumors_v1',
});
export const ECONOMY_JOURNAL_KEY = 'darksalt_act1.economy_undo_v1';
const managedKeys = new Set(Object.values(ECONOMY_KEYS));

// Every factory instance in this module targets the same synchronous save
// namespace. Separate adapters may wrap the very same underlying storage.
// Web Locks cover documents; this guard also covers reentrant callbacks.
let writing = false;
function exclusive(action) {
  if (writing) throw Error('economy writer busy');
  writing = true;
  try { return action(); }
  finally { writing = false; }
}

// Identical trades need distinct markers, even after a reload. Keep v1 undo
// entries readable by earlier clients and accept old records without an id.
function prepare(entries) {
  // A replacement must not grow the marker when storage is near quota.
  const words = globalThis.crypto.getRandomValues(new Uint32Array(4));
  const attempt = Array.from(words, word => word.toString(16).padStart(8, '0')).join('');
  return { entries, raw: JSON.stringify({ version: 1, attempt, entries }) };
}

// Leave the existing save keys in place. The presence of the undo record means
// the whole transaction is still uncommitted, including after a page reload.
export function createAct1EconomyStorage(
  getStorage = () => globalThis.window?.localStorage ?? globalThis.localStorage,
  page = null,
  canWrite = () => true,
  expected = null,
  onConflict = () => {},
) {
  let staged = null;
  let reloadRequired = false;

  function conflict() {
    if (reloadRequired) return;
    reloadRequired = true;
    onConflict();
  }

  // Without Web Locks compare all participants, including keys this write
  // does not touch. A read must never rebase a stale in-memory character.
  function current(storage) {
    if (reloadRequired) return false;
    if (expected?.size) {
      for (const [key, value] of expected) {
        if (storage.getItem(key) !== value) {
          conflict();
          return false;
        }
      }
    }
    return true;
  }

  // Another document changed the account. Its saved state and our live
  // inventory can no longer be combined safely, even after journal recovery.
  // Also listen for older clients that do not participate in Web Locks.
  page?.addEventListener?.('storage', event => {
    if (event.key !== null && event.key !== ECONOMY_JOURNAL_KEY && !managedKeys.has(event.key)) return;
    try {
      if (event.storageArea !== getStorage()) return;
    } catch {
      // Storage access was revoked. Require a new session before writing.
    }
    conflict();
  });

  function readJournal(storage) {
    const raw = storage.getItem(ECONOMY_JOURNAL_KEY);
    if (raw === null) return null;
    const record = JSON.parse(raw);
    if (record?.version !== 1 ||
        (record.attempt !== undefined && (typeof record.attempt !== 'string' || !record.attempt)) ||
        !Array.isArray(record.entries) || record.entries.length < 1 ||
        record.entries.length > managedKeys.size) throw Error('invalid economy journal');
    const seen = new Set();
    for (const entry of record.entries) {
      if (!entry || !managedKeys.has(entry.key) || seen.has(entry.key) ||
          (entry.before !== null && typeof entry.before !== 'string') ||
          (entry.after !== null && typeof entry.after !== 'string')) throw Error('invalid economy journal entry');
      seen.add(entry.key);
    }
    return { raw, entries: record.entries };
  }

  function checkOwner(storage, raw) {
    if (reloadRequired || !canWrite() || storage.getItem(ECONOMY_JOURNAL_KEY) !== raw) {
      conflict();
      throw Error('economy journal ownership lost');
    }
  }

  function writeVerified(storage, key, value, owner) {
    if (!current(storage)) throw Error('economy reload required');
    checkOwner(storage, owner);
    try {
      if (value === null) storage.removeItem(key);
      else storage.setItem(key, value);
    } catch (error) {
      // A write can take effect before its caller receives an acknowledgement.
      if (storage.getItem(key) !== value) throw error;
    }
    if (storage.getItem(key) !== value) throw Error('storage readback mismatch');
    checkOwner(storage, key === ECONOMY_JOURNAL_KEY ? value : owner);
    if (expected?.has(key)) expected.set(key, value);
  }

  function verifySnapshot(storage, journal, side, owner) {
    checkOwner(storage, owner);
    for (const entry of journal.entries) {
      if (storage.getItem(entry.key) !== entry[side]) throw Error('economy snapshot mismatch');
    }
    checkOwner(storage, owner);
  }

  function finish(storage, journal, side) {
    // Verify the entire snapshot on BOTH sides of removing the undo marker.
    verifySnapshot(storage, journal, side, journal.raw);
    writeVerified(storage, ECONOMY_JOURNAL_KEY, null, journal.raw);
    verifySnapshot(storage, journal, side, null);
  }

  function recoverJournal(storage, ownJournal = null) {
    if (!current(storage)) throw Error('economy reload required');
    let journal = ownJournal || readJournal(storage);
    if (!journal) return;
    for (const { key, before, after } of journal.entries) {
      const value = storage.getItem(key);
      if (value !== before && value !== after) throw Error('economy recovery conflict');
    }
    if (!ownJournal) {
      // A fresh recovery takes ownership BEFORE undoing any participant.
      // A suspended writer must not resume with its old marker.
      const claim = prepare(journal.entries);
      writeVerified(storage, ECONOMY_JOURNAL_KEY, claim.raw, journal.raw);
      journal = claim;
    }
    for (const { key, before, after } of journal.entries) {
      const value = storage.getItem(key);
      if (value === before) continue;
      if (value !== after) throw Error('economy recovery conflict');
      writeVerified(storage, key, before, journal.raw);
    }
    try { finish(storage, journal, 'before'); }
    catch (error) {
      // An intact marker is retryable. A missing or replaced one requires
      // fresh state unless all original bytes are independently confirmed.
      try {
        const marker = storage.getItem(ECONOMY_JOURNAL_KEY);
        if (marker === null) {
          verifySnapshot(storage, journal, 'before', null);
          return;
        }
        if (marker !== journal.raw) conflict();
      } catch { conflict(); }
      throw error;
    }
  }

  function recover() {
    if (writing || reloadRequired || !canWrite()) return false;
    try { exclusive(() => recoverJournal(getStorage())); return true; } catch { return false; }
  }

  function getItem(key) {
    if (!managedKeys.has(key)) return getStorage().getItem(key);
    if (staged?.has(key)) return staged.get(key).after;
    try {
      const storage = getStorage();
      const entry = readJournal(storage)?.entries.find(candidate => candidate.key === key);
      return entry ? entry.before : storage.getItem(key);
    } catch (error) {
      // A failed read must not initialize a blank inventory that can later
      // overwrite the inaccessible character, stash or shop.
      conflict();
      throw error;
    }
  }

  function setValue(key, value) {
    if (key === ECONOMY_JOURNAL_KEY) throw Error('reserved economy journal');
    if (staged) {
      if (!managedKeys.has(key)) throw Error('key outside economy transaction');
      const entry = staged.get(key);
      if (entry) entry.after = value;
      else staged.set(key, { key, before: getStorage().getItem(key), after: value });
      return;
    }
    if (!managedKeys.has(key)) {
      if (value === null) getStorage().removeItem(key);
      else getStorage().setItem(key, value);
      return;
    }
    if (reloadRequired || !canWrite()) throw Error('economy reload required');
    exclusive(() => {
      const storage = getStorage();
      recoverJournal(storage);
      writeVerified(storage, key, value, null);
    });
  }

  function transact(requiredKeys, stageWrites) {
    if (writing || reloadRequired || !canWrite()) return { ok: false, reason: 'recovery_required' };
    return exclusive(() => runTransaction(requiredKeys, stageWrites));
  }

  function runTransaction(requiredKeys, stageWrites) {
    let storage;
    try { storage = getStorage(); recoverJournal(storage); }
    catch { return { ok: false, reason: 'recovery_required' }; }

    let journal = null;
    let key = ECONOMY_JOURNAL_KEY;
    let finalizing = false;
    let writesStarted = false;
    try {
      const pending = new Map();
      staged = pending;
      let result;
      try { result = stageWrites(); }
      finally { staged = null; }
      if (result?.ok !== true) return result || { ok: false, reason: 'stage_failed' };
      if (requiredKeys.some(required => !pending.has(required))) return { ok: false, reason: 'missing_write' };
      if (!current(storage)) return { ok: false, reason: 'recovery_required' };
      const participants = [...pending.values()];
      if (readJournal(storage) || participants.some(entry => storage.getItem(entry.key) !== entry.before)) {
        return { ok: false, reason: 'storage_changed' };
      }
      const entries = participants.filter(entry => entry.before !== entry.after);
      if (!entries.length) return { ok: true };
      journal = prepare(entries);
      writeVerified(storage, key, journal.raw, null);
      writesStarted = true;
      for (const entry of entries) {
        key = entry.key;
        if (storage.getItem(key) !== entry.before) throw Error('storage changed before write');
        writeVerified(storage, key, entry.after, journal.raw);
      }
      key = ECONOMY_JOURNAL_KEY;
      finalizing = true;
      finish(storage, journal, 'after');
      return { ok: true };
    } catch {
      if (journal) {
        try {
          const marker = storage.getItem(ECONOMY_JOURNAL_KEY);
          if (marker === null && finalizing) {
            verifySnapshot(storage, journal, 'after', null);
            return { ok: true };
          }
          if (marker === journal.raw) {
            try { recoverJournal(storage, journal); }
            catch { return { ok: false, reason: 'recovery_required', key }; }
          } else if (writesStarted || marker !== null) {
            conflict();
            return { ok: false, reason: 'recovery_required', key };
          }
        } catch {
          // Without a readback, this page cannot know which snapshot to keep.
          conflict();
          return { ok: false, reason: 'recovery_required', key };
        }
      }
      return { ok: false, reason: reloadRequired ? 'recovery_required' : 'write_failed', key };
    }
  }

  return Object.freeze({
    getItem, setItem(key, value) { setValue(key, String(value)); },
    removeItem(key) { setValue(key, null); }, recover, transact,
  });
}

// Acquire before any importing module can recover a journal or load live state.
// Never queue an already-loaded tab behind a writer with newer inventory.
async function openSession(page) {
  let writable = false;
  const expected = new Map();
  const store = createAct1EconomyStorage(() => page.localStorage, page, () => writable, expected,
    () => warn('저장 기록이 바뀌었거나 확인할 수 없습니다. 최신 여정을 다시 불러오세요.'));
  let release;
  let closed = false;
  function warn(message) {
    const doc = page.document;
    if (!doc?.body || doc.getElementById('act1-save-blocked')) return;
    const dialog = doc.createElement('dialog');
    dialog.id = 'act1-save-blocked';
    dialog.textContent = message;
    const retry = doc.createElement('button');
    retry.textContent = '다시 불러오기';
    retry.onclick = () => page.location.reload();
    dialog.append(' ', retry);
    doc.body.append(dialog);
    dialog.addEventListener('cancel', event => event.preventDefault());
    if (dialog.showModal) dialog.showModal();
    else dialog.open = true;
  }
  page.addEventListener('pagehide', () => {
    closed = true;
    writable = false;
    release?.();
  }, { once: true });
  page.addEventListener('pageshow', event => {
    if (closed && event.persisted) warn('저장 기록을 다시 불러와야 합니다.');
  });
  try {
    const locks = page.navigator.locks;
    // Optimistic checks close the notification delay, but localStorage
    // cannot atomically compare and write across processes.
    if (!locks) {
      for (const key of [...managedKeys, ECONOMY_JOURNAL_KEY]) {
        expected.set(key, page.localStorage.getItem(key));
      }
      writable = true;
      return store;
    }
    const granted = await new Promise((ready, reject) => {
      locks.request(ECONOMY_JOURNAL_KEY, { mode: 'exclusive', ifAvailable: true }, lock => {
        if (!lock || closed) return ready(false);
        return new Promise(done => {
          release = done;
          ready(true);
        });
      }).catch(reject);
    });
    writable = granted && !closed;
    if (!writable && !closed) warn('다른 탭에서 여정을 진행 중입니다. 해당 탭을 닫고 다시 불러오세요.');
  } catch {
    writable = false;
    warn('저장 권한을 확인하지 못했습니다. 브라우저 설정을 확인하세요.');
  }
  return store;
}

const page = globalThis.window;
export const act1Storage = page?.navigator && page.addEventListener
  ? await openSession(page)
  : createAct1EconomyStorage(undefined, page);

// Both title and gameplay must see the same persistent save. A session-only
// fallback cannot authorize a permanent purchase or a page transition.
export function createAct1SaveSystem(storage = act1Storage) {
  storage.recover();
  return createSaveSystem({ slot: 'auto', storage, memoryFallback: false });
}

export function saveAct1Economy(snapshot, auxiliaryKeys, saveAuxiliary) {
  if (typeof snapshot !== 'function') return { ok: false, reason: 'no_character_save' };
  return act1Storage.transact([ECONOMY_KEYS.character, ECONOMY_KEYS.backup, ...auxiliaryKeys], () => {
    try {
      const body = JSON.stringify(createSaveEnvelope(snapshot(), { slot: 'auto', savedAt: Date.now(), reason: 'economy' }));
      if (!verifyEnvelope(JSON.parse(body)).ok) return { ok: false, reason: 'invalid_character_save' };
      // A backup from before the trade would restore only one side of it.
      act1Storage.setItem(ECONOMY_KEYS.character, body);
      act1Storage.setItem(ECONOMY_KEYS.backup, body);
    } catch {
      return { ok: false, reason: 'character_save_failed', key: ECONOMY_KEYS.character };
    }
    return saveAuxiliary();
  });
}

export function resetAct1Journey() {
  const keys = [ECONOMY_KEYS.character, ECONOMY_KEYS.backup, ECONOMY_KEYS.job, ECONOMY_KEYS.shop];
  return act1Storage.transact(keys, () => {
    for (const key of keys) act1Storage.removeItem(key);
    return { ok: true };
  });
}
