import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  act1Storage, createAct1EconomyStorage, ECONOMY_JOURNAL_KEY, ECONOMY_KEYS as K, resetAct1Journey,
} from '../src/act1/act1_economy_storage.js';
import { createSaveSystem } from '../src/act1/save_and_respawn.js';

const journal = ECONOMY_JOURNAL_KEY;
const names = [K.character, K.backup, K.job, K.stash, K.shop];
const initial = Object.fromEntries(names.map((key, index) => [key, 'before-' + index]));
const next = Object.fromEntries(names.map((key, index) => [key, 'after-' + index]));
let checks = 0;
function eq(actual, expected, label) { assert.deepEqual(actual, expected, label); checks += 1; }

function makeStorage(values = {}, fault = () => {}) {
  const map = new Map(Object.entries(values));
  const raw = {
    getItem: key => map.get(key) ?? null,
    setItem(key, value) {
      fault('before', key, value);
      map.set(key, value);
      fault('after', key, value);
    },
    removeItem(key) {
      fault('before', key, null);
      map.delete(key);
      fault('after', key, null);
    },
  };
  return { raw, map };
}
function trade(store) {
  return store.transact(names, () => {
    for (const key of names) store.setItem(key, next[key]);
    return { ok: true };
  });
}

if (process.argv[2] === '--interrupt') {
  const [file, stopKey, terminal] = process.argv.slice(3);
  function read() { return JSON.parse(readFileSync(file, 'utf8')); }
  function write(key, value) {
    const data = read();
    if (value === null) delete data[key];
    else data[key] = value;
    writeFileSync(file + '.tmp', JSON.stringify(data));
    renameSync(file + '.tmp', file);
    if (key === stopKey && (value === null) === (terminal === 'commit')) process.exit(77);
  }
  const raw = {
    getItem: key => read()[key] ?? null,
    setItem: write,
    removeItem: key => write(key, null),
  };
  trade(createAct1EconomyStorage(() => raw));
  throw Error('interruption was not triggered');
}

// Terminate the writer at every durable write boundary and recover on a new instance.
const temp = mkdtempSync(join(tmpdir(), 'act1-economy-'));
const cases = [journal, ...names, journal];
try {
  for (const [index, stopKey] of cases.entries()) {
    const committed = index === cases.length - 1;
    const file = join(temp, 'storage.json');
    writeFileSync(file, JSON.stringify(initial));
    const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--interrupt', file, stopKey,
      committed ? 'commit' : 'prepare'], { encoding: 'utf8' });
    eq(child.status, 77, child.stderr || stopKey);
    const { raw, map } = makeStorage(JSON.parse(readFileSync(file, 'utf8')));
    const reopened = createAct1EconomyStorage(() => raw);
    const expected = committed ? next : initial;
    eq(Object.fromEntries(names.map(key => [key, reopened.getItem(key)])), expected, 'first read after interruption');
    eq(reopened.recover(), true, 'recover interrupted writes');
    eq(Object.fromEntries(map), expected, 'all keys agree after recovery');
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}

for (const key of [journal, ...names]) {
  const { raw, map } = makeStorage(initial, (when, target, value) => {
    if (when === 'before' && target === key && value !== null && value !== initial[key]) throw Error('write refused');
  });
  const store = createAct1EconomyStorage(() => raw);
  eq(trade(store).ok, false, 'reject failed write: ' + key);
  eq(Object.fromEntries(map), initial, 'restore original bytes: ' + key);
}

for (const key of [journal, ...names]) {
  const { raw, map } = makeStorage(initial, (when, target) => {
    if (when === 'after' && target === key) throw Error('acknowledgement lost');
  });
  const store = createAct1EconomyStorage(() => raw);
  eq(trade(store).ok, true, 'readback disambiguates: ' + key);
  eq(Object.fromEntries(map), next, 'commit exactly once: ' + key);
}

{
  let refused = true;
  const { raw, map } = makeStorage(initial, (when, key, value) => {
    if (refused && when === 'before' && key === journal && value === null) throw Error('marker removal refused');
  });
  const store = createAct1EconomyStorage(() => raw);
  eq(trade(store).reason, 'recovery_required', 'never confirm a transaction with its undo marker still present');
  eq(Object.fromEntries(names.map(key => [key, store.getItem(key)])), initial, 'old state remains visible');
  refused = false;
  eq(store.recover(), true, 'retry clearing the undo marker');
  eq(Object.fromEntries(map), initial, 'future restart cannot repeat the transaction');
}

{
  let hidden = false;
  const { raw, map } = makeStorage(initial, (when, key, value) => {
    if (when === 'after' && key === journal && value === null) hidden = true;
  });
  const ambiguous = {
    ...raw, getItem(key) {
      if (hidden && key === journal) throw Error('readback unavailable');
      return raw.getItem(key);
    },
  };
  const store = createAct1EconomyStorage(() => ambiguous);
  eq(trade(store).reason, 'recovery_required', 'unconfirmed commit is not shown as successful');
  hidden = false;
  assert.throws(() => store.setItem(K.character, initial[K.character]), /reload required/);
  checks += 1;
  const reopened = createAct1EconomyStorage(() => raw);
  eq(reopened.recover(), true, 'a fresh session can read the durable outcome');
  eq(Object.fromEntries(map), next, 'an ambiguous response cannot undo a confirmed durable commit');
}

{
  const { raw, map } = makeStorage(initial);
  const store = createAct1EconomyStorage(() => raw);
  eq(store.transact([K.character, K.stash], () => {
    store.setItem(K.character, next[K.character]);
    return { ok: true };
  }).reason, 'missing_write', 'cannot finalize a missing participant');
  eq(Object.fromEntries(map), initial, 'staging did not touch storage');
  eq(store.transact([K.character], () => {
    store.setItem('unrelated', 'not-part-of-the-trade');
    return { ok: true };
  }).ok, false, 'unstaged keys are outside the transaction');
  eq(raw.getItem('unrelated'), null, 'a failed transaction cannot side-write to other keys');
  raw.setItem(journal, JSON.stringify({ version: 1, entries: [{ key: K.stash, before: initial[K.stash], after: next[K.stash] }] }));
  raw.setItem(K.stash, 'later independent value');
  eq(store.recover(), false, 'recovery must recognize an independent edit');
  eq(raw.getItem(K.stash), 'later independent value', 'refuse to overwrite unrelated data');
}

// Use the actual main-branch stash, job, shop and save-system modules with injected storage faults.
const hook = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'three') {
      return { url: new URL('../vendor/three/three.module.min.js', import.meta.url).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
const gear = { id: 'u_battleaxe', name: '시험 도끼', uid: 'test-axe', slot: 'weapon' };
const S = { classId: 'warrior', level: 5, gold: 500, quest: [], mats: { rustIron: 5 },
  potions: { hp: 1, mp: 0 }, backpack: [gear], equipped: {} };
const snapshot = () => ({ v: 1, classId: S.classId, gold: S.gold, mats: { ...S.mats },
  potions: { ...S.potions }, backpack: S.backpack.map(item => item.id) });
let refuse = null;
let refuseRollback = false;
let beforeMain = null;
const { raw } = makeStorage({}, (when, key, value) => {
  if (when === 'before' && (key === refuse || (refuseRollback && key === K.character && value === beforeMain))) {
    throw Error('injected write failure');
  }
});
globalThis.window = {
  localStorage: raw, location: { search: '?mode=new' },
  A1: { S, economySnapshot: snapshot, toast() {}, updateHud() {}, recalcStats() {} },
};
const save = createSaveSystem({ slot: 'auto', storage: act1Storage });
const job = (await import('../src/act1/act1_job_change.js')).default;
const stash = (await import('../src/act1/act1_shared_stash.js')).default;
const shop = (await import('../src/act1/act1_inn_rumors.js')).default;
hook.deregister();
const persisted = () => save.load().payload;
const storedStash = () => JSON.parse(act1Storage.getItem(K.stash)).host.items;

save.save(snapshot());
stash.info();
beforeMain = raw.getItem(K.character);
refuse = K.stash;
refuseRollback = true;
eq(stash.depositGear(gear.uid).error, 'RECOVERY_REQUIRED', 'deposit must not report success');
eq(S.backpack.length, 1, 'restore carried item in memory');
eq([persisted().backpack.length, storedStash().length], [1, 0], 'read both original records even while repair is blocked');
eq(save.save(snapshot()).ok, false, 'prevent an autosave from passing incomplete recovery');
eq(!!raw.getItem(journal), true, 'preserve recovery evidence on refusal');
refuse = null;
refuseRollback = false;
eq(act1Storage.recover(), true, 'repair can resume when storage becomes writable');
eq(raw.getItem(K.character), beforeMain, 'recover original character bytes');

const deposited = stash.depositGear(gear.uid);
eq(deposited.ok, true, 'deposit after storage recovery');
eq([persisted().backpack.length, storedStash().length], [0, 1], 'deposit once across both keys');
eq(raw.getItem(K.backup), raw.getItem(K.character), 'backup contains the same completed exchange');
beforeMain = raw.getItem(K.character);
refuse = K.stash;
refuseRollback = true;
eq(stash.withdrawGear(deposited.uid).error, 'RECOVERY_REQUIRED', 'withdraw must not report success');
eq([persisted().backpack.length, storedStash().length], [0, 1], 'no duplicate on interrupted withdrawal');
refuse = null;
refuseRollback = false;
eq(act1Storage.recover(), true, 'restore interrupted withdrawal');
eq(stash.withdrawGear(deposited.uid).ok, true, 'withdraw once after recovery');
eq([persisted().backpack.length, storedStash().length], [1, 0], 'withdraw completes across both keys');

eq(stash.depositMaterial('rustIron', 2).ok, true, 'material transfer uses the same transaction');
eq([persisted().mats.rustIron, storedStash()[0].qty], [3, 2], 'material quantities conserved');
const bookId = Object.keys((await import('../src/gemini/batch12_v1/skill_catalog_65_v1.mjs')).SKILL_ITEM_BY_ITEM_ID)[0];
job.getState().books.push({ uid: 'test-book', itemId: bookId });
eq(job.persistState(), true, 'seed skill book');
refuse = K.job;
eq(stash.depositBook('test-book').ok, false, 'reject a failed job ledger write');
eq(job.getState().books.map(book => book.uid), ['test-book'], 'book restored in memory');
eq(JSON.parse(raw.getItem(K.job)).books.map(book => book.uid), ['test-book'], 'book restored on disk');
refuse = null;
eq(stash.depositBook('test-book').ok, true, 'commit skill book and job ledger');
eq(stash.withdrawCanonical('test-book').ok, true, 'bring the exact book back');

const NativeDate = globalThis.Date;
let now = NativeDate.now();
globalThis.Date = class TestDate extends NativeDate { static now() { return now; } };
try {
  beforeMain = raw.getItem(K.character);
  refuse = K.shop;
  refuseRollback = true;
  eq(shop.buyOffer('potion_hp').reason, 'recovery-required', 'shop does not report a partial purchase');
  eq([S.gold, S.potions.hp, persisted().gold, persisted().potions.hp], [500, 1, 500, 1], 'gold and goods agree through recovery');
  eq(shop.state().shop.bought, 0, 'shop inventory counter is restored');
  refuse = null;
  refuseRollback = false;
  eq(act1Storage.recover(), true, 'undo partial shop purchase');
  now += 500;
  eq(shop.buyOffer('potion_hp').ok, true, 'purchase after recovery');
  eq([persisted().gold, persisted().potions.hp, JSON.parse(raw.getItem(K.shop)).shop.bought],
    [478, 2, 1], 'currency, potion and shop counter commit together');
  raw.setItem(K.character, 'damaged main envelope');
  const restored = save.load();
  eq([restored.recovered, restored.payload.gold, restored.payload.potions.hp], [true, 478, 2],
    'character backup restores the same completed purchase');
} finally {
  globalThis.Date = NativeDate;
}
const reloadedJob = (await import('../src/act1/act1_job_change.js?economy-reload')).default;
eq(reloadedJob.getState().books.map(book => book.uid), ['test-book'], 'saved job state survives reload with mode=new');
const stashBeforeReset = raw.getItem(K.stash);
eq(resetAct1Journey().ok, true, 'explicit new journey resets character state');
eq([K.character, K.backup, K.job, K.shop].map(key => raw.getItem(key)), [null, null, null, null], 'reset removes all personal records');
eq(raw.getItem(K.stash), stashBeforeReset, 'account stash survives explicit reset');
console.log('Act1 economy recovery QA ' + checks + ' PASS');
