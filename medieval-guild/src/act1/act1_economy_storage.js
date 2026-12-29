import { createSaveEnvelope, DEFAULT_PREFIX, SAVE_FORMAT, verifyEnvelope } from './save_and_respawn.js';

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
    if (record?.version !== 1 || !Array.isArray(record.entries) || record.entries.length < 1 ||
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

  function writeVerified(storage, key, value) {
    if (!current(storage)) throw Error('economy reload required');
    try {
      if (value === null) storage.removeItem(key);
      else storage.setItem(key, value);
    } catch (error) {
      // A write can take effect before its caller receives an acknowledgement.
      if (storage.getItem(key) !== value) throw error;
    }
    if (storage.getItem(key) !== value) throw Error('storage readback mismatch');
    if (expected?.has(key)) expected.set(key, value);
  }

  function recoverJournal(storage, journal = readJournal(storage)) {
    if (!current(storage)) throw Error('economy reload required');
    if (!journal) return;
    // Refuse to overwrite a value written independently since preparation.
    for (const { key, before, after } of journal.entries) {
      const current = storage.getItem(key);
      if (current !== before && current !== after) throw Error('economy recovery conflict');
    }
    for (const { key, before } of journal.entries) {
      if (storage.getItem(key) !== before) writeVerified(storage, key, before);
    }
    writeVerified(storage, ECONOMY_JOURNAL_KEY, null);
  }

  function recover() {
    if (staged || reloadRequired || !canWrite()) return false;
    try { recoverJournal(getStorage()); return true; } catch { return false; }
  }

  function getItem(key) {
    const storage = getStorage();
    if (!managedKeys.has(key)) return storage.getItem(key);
    if (staged?.has(key)) return staged.get(key).after;
    const entry = readJournal(storage)?.entries.find(candidate => candidate.key === key);
    return entry ? entry.before : storage.getItem(key);
  }

  function setValue(key, value) {
    const storage = getStorage();
    if (staged) {
      if (!managedKeys.has(key)) throw Error('key outside economy transaction');
      const entry = staged.get(key);
      if (entry) entry.after = value;
      else staged.set(key, { key, before: storage.getItem(key), after: value });
      return;
    }
    if (managedKeys.has(key)) {
      if (reloadRequired || !canWrite()) throw Error('economy reload required');
      recoverJournal(storage);
      if (expected?.size) return writeVerified(storage, key, value);
    }
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
  }

  function transact(requiredKeys, stageWrites) {
    if (staged || reloadRequired || !canWrite()) return { ok: false, reason: 'recovery_required' };
    let storage;
    try { storage = getStorage(); recoverJournal(storage); }
    catch { return { ok: false, reason: 'recovery_required' }; }

    staged = new Map();
    let journalRaw = null;
    let key = ECONOMY_JOURNAL_KEY;
    let finalizing = false;
    let writesStarted = false;
    try {
      const result = stageWrites();
      if (result?.ok !== true) return result || { ok: false, reason: 'stage_failed' };
      if (requiredKeys.some(required => !staged.has(required))) return { ok: false, reason: 'missing_write' };
      if (!current(storage)) return { ok: false, reason: 'recovery_required' };
      const entries = [...staged.values()].filter(entry => entry.before !== entry.after);
      if (!entries.length) return { ok: true };
      if (readJournal(storage) || entries.some(entry => storage.getItem(entry.key) !== entry.before)) {
        return { ok: false, reason: 'storage_changed' };
      }
      journalRaw = JSON.stringify({ version: 1, entries });
      writeVerified(storage, key, journalRaw);
      writesStarted = true;
      for (const entry of entries) {
        key = entry.key;
        if (storage.getItem(key) !== entry.before) throw Error('storage changed before write');
        writeVerified(storage, key, entry.after);
      }
      key = ECONOMY_JOURNAL_KEY;
      if (storage.getItem(key) !== journalRaw || entries.some(entry => storage.getItem(entry.key) !== entry.after)) {
        throw Error('storage changed before commit');
      }
      finalizing = true;
      writeVerified(storage, key, null);
      return { ok: true };
    } catch {
      if (journalRaw !== null) {
        try {
          const journal = readJournal(storage);
          if (!journal && finalizing) return { ok: true }; // commit marker removal took effect
          if (journal?.raw === journalRaw) {
            try { recoverJournal(storage, journal); }
            catch { return { ok: false, reason: 'recovery_required', key }; }
          } else if (writesStarted) {
            reloadRequired = true;
            return { ok: false, reason: 'recovery_required', key };
          }
        } catch {
          // Without a readback, this page cannot know which snapshot to keep.
          reloadRequired = true;
          return { ok: false, reason: 'recovery_required', key };
        }
      }
      return { ok: false, reason: 'write_failed', key };
    } finally {
      staged = null;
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
    () => warn('다른 탭에서 저장 기록이 변경되었습니다. 최신 여정을 다시 불러오세요.'));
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
