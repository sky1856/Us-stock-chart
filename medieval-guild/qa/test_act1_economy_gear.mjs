import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createAct1SaveSystem, ECONOMY_KEYS as keys, ECONOMY_JOURNAL_KEY, resetAct1Journey,
} from '../src/act1/act1_economy_storage.js';
import * as ledger from '../src/gemini/batch12_v1/shared_stash_ledger_v1.mjs';

const data = new Map();
let deny;
globalThis.window = {
  localStorage: {
    getItem: key => data.get(key) ?? null,
    setItem(key, value) {
      if (key === deny) throw Error('write refused');
      data.set(key, value);
    },
    removeItem: key => data.delete(key),
  },
};
await import('../src/act1/act1_save_boot.js');
const job = (await import('../src/act1/act1_job_change.js')).default;
const stash = (await import('../src/act1/act1_shared_stash.js')).default;
const axe = { id: 'u_battleaxe', kind: 'gear', slot: 'weapon', name: '전투 도끼', stats: { atk: 12 } };
const tunic = { id: 'cloth_top', kind: 'gear', slot: 'armor', name: '천 상의', stats: { def: 2 } };
const rare = { ...axe, uid: 'axe-A', rarity: 'rare', stats: { atk: 27 }, opt: [{ n: '힘', d: '+5' }] };
const epic = { ...axe, itemUid: 'axe-B', name: '각인 도끼', rarity: 'epic', stats: { atk: 42 }, opt: [{ n: '힘', d: '+8' }] };
const slots = ['weapon', 'armor'];
const empty = () => ({ weapon: null, armor: null });

function start() {
  const save = createAct1SaveSystem();
  const S = { classId: 'warrior', level: 3, gold: 100, hp: 30, mp: 4, maxHp: 30, maxMp: 4,
    mats: {}, potions: {}, backpack: [], equipped: empty(), quest: [], subQuest: [], unlocked: {} };
  window.A1 = { S, mode: 'indoor', updateHud() {}, toast() {} };
  const sb = window.Act1SaveBoot.create({
    S, A1: window.A1, EQUIP_SLOT_IDS: slots, GEAR_ITEMS: { cloth_top: tunic },
    CATALOG_BY_ID: { u_battleaxe: axe }, cloneCatalog: () => structuredClone(axe),
    CFG: { MAX_LEVEL: 10 }, WPS: { discovered: {}, portals: {} }, CHIEF_STATE: {}, CHIEF_MEET: {},
    WORLD: { INDOOR: {} }, player: { x: 0, z: 0, yaw: 0 }, INDOOR_STATE: {}, dogKit: () => null,
    wired: () => ({ save }), makeEmptyEquipped: empty, recalcStats() {}, refreshHeirloomItem() {},
    attachWeapon() {}, syncHeroEquipment() {}, toast() {}, icoSvg: () => '',
  });
  return { S, sb, save, A1: window.A1 };
}

function begin() {
  data.clear();
  const game = start();
  stash.qaResetAll();
  return game;
}

function reopen() {
  const game = start();
  stash.reload();
  assert.equal(game.sb.initSave(), true);
  return game;
}

test('two copies of the same catalog entry retain different attributes and identities', () => {
  const { S, save, A1 } = begin();
  S.equipped.weapon = structuredClone(rare);
  S.backpack = [structuredClone(epic)];
  assert.ok(A1.saveNow().ok);
  const payload = save.resume().payload;
  assert.equal(payload.equipped.weapon, axe.id);
  assert.deepEqual(payload.backpack, [axe.id]);
  const restored = reopen().S;
  assert.equal(restored.equipped.weapon.uid, 'axe-A');
  assert.equal(restored.equipped.weapon.stats.atk, 27);
  assert.equal(restored.backpack[0].itemUid, 'axe-B');
  assert.equal(restored.backpack[0].name, epic.name);
  assert.equal(restored.backpack[0].stats.atk, 42);
  assert.deepEqual(restored.backpack[0].opt, epic.opt);
  assert.equal(stash.listCarried('gear')[0].uid, 'axe-B');
});

test('legacy starter items are independent copies and upgrade without a catalog mutation', () => {
  const { sb, S, A1 } = begin();
  const legacy = { v: 1, classId: 'warrior', equipped: { armor: 'cloth_top' }, backpack: ['cloth_top', 'cloth_top'] };
  assert.ok(sb.applySavePayload(legacy));
  S.backpack[0].stats.def = 5;
  assert.equal(S.equipped.armor.stats.def, 2);
  assert.equal(S.backpack[1].stats.def, 2);
  assert.equal(tunic.stats.def, 2);
  const selection = stash.listCarried('gear').map(v => v.key);
  assert.notEqual(selection[0], selection[1]);
  assert.ok(A1.saveNow().ok);
  const restored = reopen().S;
  assert.deepEqual(stash.listCarried('gear').map(v => v.key), selection);
  assert.equal(restored.backpack[0].stats.def, 5);
  assert.equal(new Set([restored.equipped.armor.uid, ...restored.backpack.map(it => it.uid)]).size, 3);
});

test('selected UID survives reorder, deposit, reopening, withdrawal and a second save', () => {
  const { S, A1 } = begin();
  S.backpack = [structuredClone(rare), Object.freeze(structuredClone(axe))];
  const selected = stash.listCarried('gear')[1];
  S.backpack.reverse();
  assert.ok(A1.saveNow().ok);
  const r = stash.depositBatch([selected.key, selected.key]);
  assert.deepEqual([r.moved, r.duplicates], [1, 1]);
  const row = stash.state().host.items[0];
  assert.equal(row.snapshot.uid, selected.uid);
  assert.equal(stash.depositBatch([selected.key]).moved, 0);
  assert.equal(reopen().S.backpack[0].uid, 'axe-A');
  assert.equal(stash.withdrawGear(row.uid).ok, true);
  assert.equal(stash.withdrawGear(row.uid).ok, false);
  const game = reopen();
  assert.deepEqual(game.S.backpack.map(it => it.uid), ['axe-A', selected.uid]);
  assert.equal(stash.listCarried('gear')[1].key, selected.key);
  assert.equal(stash.state().host.items.length, 0);
});

test('duplicate live UIDs cannot select a different copy or consume a stash slot', () => {
  const { S } = begin();
  S.backpack = [structuredClone(rare), structuredClone(rare)];
  const before = new Map(data);
  assert.equal(stash.depositGear('axe-A').ok, false);
  assert.equal(stash.depositGear(0).ok, false);
  assert.equal(S.backpack.length, 2);
  assert.deepEqual(data, before);
});

test('storage failure restores both original objects and their selection keys', () => {
  const { S, A1 } = begin();
  S.backpack = [structuredClone(axe), structuredClone(epic)];
  const first = S.backpack[0];
  const selection = stash.listCarried('gear').map(v => v.uid);
  assert.ok(A1.saveNow().ok);
  const before = new Map(data);
  try {
    deny = keys.stash;
    assert.equal(stash.depositGear(selection[0]).ok, false);
  } finally { deny = null; }
  assert.equal(data.has(ECONOMY_JOURNAL_KEY), false);
  assert.deepEqual(data, before);
  assert.equal(S.backpack[0], first);
  assert.deepEqual(stash.listCarried('gear').map(v => v.uid), selection);
  assert.deepEqual(reopen().S.backpack.map(it => it.uid), selection);
});

test('a stashed item colliding with a live equipped UID cannot be withdrawn', () => {
  const { S } = begin();
  S.backpack = [structuredClone(rare)];
  const row = stash.depositGear('axe-A');
  assert.ok(row.ok);
  S.equipped.weapon = structuredClone(rare);
  const before = new Map(data);
  assert.equal(stash.withdrawGear(row.uid).error, 'GEAR_UID_CONFLICT');
  assert.equal(stash.state().host.items.length, 1);
  assert.equal(S.backpack.length, 0);
  assert.deepEqual(data, before);
});

test('a legacy stash row without an item UID gains one on successful withdrawal', () => {
  const { S } = begin();
  S.backpack = [structuredClone(axe)];
  const row = stash.depositGear(0);
  assert.ok(row.ok);
  const stashData = JSON.parse(data.get(keys.stash));
  delete stashData.host.items[0].snapshot.uid;
  data.set(keys.stash, JSON.stringify(stashData));
  stash.reload();
  assert.ok(stash.withdrawGear(row.uid).ok);
  const id = stash.listCarried('gear')[0].uid;
  assert.ok(id && id !== row.uid);
  assert.equal(reopen().S.backpack[0].uid, id);
});

test('a damaged main envelope restores the same UID and options from the trade backup', () => {
  const { S } = begin();
  S.backpack = [structuredClone(rare), structuredClone(epic)];
  assert.ok(stash.depositGear('axe-A').ok);
  data.set(keys.character, 'corrupt');
  const reloaded = reopen();
  assert.equal(reloaded.S.backpack.length, 1);
  assert.equal(reloaded.S.backpack[0].uid, 'axe-B');
  assert.deepEqual(reloaded.S.backpack[0].opt, epic.opt);
  assert.equal(stash.state().host.items[0].snapshot.uid, 'axe-A');
  assert.equal(data.get(keys.character), data.get(keys.backup));
});

test('live inventory, returned payload and restored gear do not share mutable fields', () => {
  const { S, sb } = begin();
  S.backpack = [structuredClone(epic)];
  const p = sb.saveSnapshot();
  S.backpack[0].stats.atk = 0;
  assert.equal(p.gearInstances.backpack[0].stats.atk, 42);
  assert.equal(sb.applySavePayload(p), true);
  p.gearInstances.backpack[0].opt[0].d = 'modified';
  assert.equal(S.backpack[0].opt[0].d, '+8');
  assert.equal(S.backpack[0].stats.atk, 42);
});

for (const [fault, edit] of [
  ['duplicate UID', p => { p.gearInstances.backpack[0].uid = 'axe-A'; }],
  ['wrong slot', p => { p.gearInstances.equipped.weapon.slot = 'armor'; }],
  ['unexpected slot', p => { p.gearInstances.equipped.extra = null; }],
  ['inventory length mismatch', p => { p.backpack.pop(); }],
  ['inconsistent catalog ID', p => { p.backpack[0] = 'cloth_top'; }],
  ['invalid stats', p => { p.gearInstances.equipped.weapon.stats.atk = null; }],
  ['unknown version', p => { p.gearInstances.v = 99; }],
]) {
  test('reject ' + fault + ' before touching gold or gear', () => {
    const { S, sb } = begin();
    S.equipped.weapon = structuredClone(rare);
    S.backpack = [structuredClone(axe)];
    const p = sb.saveSnapshot();
    const before = structuredClone(S);
    p.gold = 0;
    edit(p);
    assert.equal(sb.applySavePayload(p), false);
    assert.deepEqual(S, before);
  });
}

function filledStash() {
  const game = begin();
  game.S.backpack = [structuredClone(rare), structuredClone(epic)];
  game.S.mats.rustIron = 10;
  assert.ok(stash.depositGear(0).ok);
  assert.ok(stash.depositMaterial('rustIron', 4).ok);
  return { ...game, raw: data.get(keys.stash) };
}

function edited(raw, change) {
  const o = JSON.parse(raw);
  change(o);
  return JSON.stringify(o);
}

for (const [condition, fault] of [
  ['truncated JSON', s => s.slice(0, -1)],
  ['empty string', () => ''],
  ['JSON null', () => 'null'],
  ['another account', s => edited(s, o => { o.accountId = 'acct_other'; })],
  ['unsupported format', s => edited(s, o => { o.v++; })],
  ['ledger digest mismatch', s => edited(s, o => { o.canon.digest = '0'.repeat(32); })],
  ['invalid revision', s => edited(s, o => { o.canon.revision = 0.5; })],
  ['wrong capacity', s => edited(s, o => { o.maxSlots = 24; })],
  ['missing items', s => edited(s, o => { delete o.host.items; })],
  ['one invalid row', s => edited(s, o => { o.host.items.push(null); })],
  ['unknown item type', s => edited(s, o => { o.host.items[0].kind = 'future'; })],
  ['invalid material', s => edited(s, o => { o.host.items[1].key = 'unknown'; })],
  ['overfull stack', s => edited(s, o => { o.host.items[1].qty = 100; })],
  ['fractional stack', s => edited(s, o => { o.host.items[1].qty = 1.5; })],
  ['duplicate row UID', s => edited(s, o => { o.host.items[1].uid = o.host.items[0].uid; })],
  ['inconsistent gear ID', s => edited(s, o => { o.host.items[0].snapshot.id = 'cloth_top'; })],
  ['damaged gear stats', s => edited(s, o => { o.host.items[0].snapshot.stats.atk = null; })],
  ['duplicate gear UID', s => edited(s, o => { o.host.items.push({ ...o.host.items[0], uid: 'other' }); })],
  ['bad counter', s => edited(s, o => { o.host.seq = -1; })],
]) {
  test('preserve original bytes and block every transfer on ' + condition, () => {
    const { S, A1, raw } = filledStash();
    const messages = [];
    A1.toast = msg => messages.push(msg);
    const book = job.qaGrantBook(job.catalog()[0].skillId);
    assert.ok(book.ok);
    const character = structuredClone(S);
    const inventory = structuredClone(job.getState());
    data.set(keys.stash, fault(raw));
    const before = new Map(data);
    const status = stash.reload();
    assert.deepEqual(data, before);
    assert.equal(status.readOnly, true);
    assert.equal(status.saved, false);
    assert.ok(status.loadError);
    assert.equal(status.slots.used, null);
    assert.equal(stash.open(), false);
    assert.match(messages.at(-1), /창고/);
    assert.equal(stash.uiState().open, false);
    assert.equal(stash.state().readOnly, true);
    assert.equal(stash.ledger(), null);
    for (const r of [
      stash.depositGear(0), stash.withdrawGear('st_g1'),
      stash.depositMaterial('rustIron', 1), stash.withdrawMaterial('st_m2', 1),
      stash.depositBook(book.uid), stash.withdrawCanonical('unknown'),
      stash.depositBatch(['g:axe-B', 'b:' + book.uid]), stash.withdrawBatch(['st_g1', 'st_m2']),
    ]) {
      assert.equal(r.ok, false);
      assert.equal(r.error, 'STASH_PROTECTED');
      if ('moved' in r) assert.equal(r.moved, 0);
    }
    assert.deepEqual(S, character);
    assert.deepEqual(job.getState(), inventory);
    assert.deepEqual(data, before);
    data.set(keys.stash, raw);
    assert.equal(stash.reload().readOnly, false);
    assert.ok(stash.withdrawGear('st_g1').ok);
    assert.equal(S.backpack[1].uid, 'axe-A');
    assert.equal(stash.slots().used, 1);
  });
}

test('a damaged stash survives starting a new journey', () => {
  const { raw } = filledStash();
  data.set(keys.stash, raw.slice(0, -3));
  stash.reload();
  assert.ok(resetAct1Journey().ok);
  assert.equal(data.has(keys.character), false);
  assert.equal(data.get(keys.stash), raw.slice(0, -3));
});

test('a stale live stash cannot overwrite a later replacement before or during a transfer', () => {
  for (const during of [false, true]) {
    const { S, A1, raw } = filledStash();
    const oldCharacter = data.get(keys.character);
    const swap = () => data.set(keys.stash, raw.slice(0, -1));
    if (during) {
      const snapshot = A1.economySnapshot;
      A1.economySnapshot = () => { swap(); return snapshot(); };
    } else swap();
    assert.equal(stash.depositGear(0).ok, false);
    assert.equal(data.get(keys.stash), raw.slice(0, -1));
    assert.equal(data.get(keys.character), oldCharacter);
    assert.equal(S.backpack[0].itemUid, 'axe-B');
    assert.equal(stash.info().readOnly, true);
    assert.equal(data.has(ECONOMY_JOURNAL_KEY), false);
  }
});

test('a stale host sequence cannot reuse a live slot or strand both items', () => {
  const { raw } = filledStash();
  data.set(keys.stash, edited(raw, o => { o.host.seq = 0; }));
  stash.reload();
  const result = stash.depositGear(0);
  assert.ok(result.ok);
  assert.notEqual(result.uid, 'st_g1');
  assert.equal(stash.reload().slots.used, 3);
  assert.ok(stash.withdrawGear(result.uid).ok);
  assert.equal(reopen().S.backpack[0].uid, 'axe-B');
});

// Reproduce the old 4 transactions / 2 items case with the real ledger.
// A migration must not issue fresh deposit IDs or drop the withdrawal.
function legacyStash(count = 2) {
  const { raw, S } = filledStash();
  const accountId = stash.ACCOUNT_ID;
  const characterIds = [...stash.CHARACTER_IDS];
  const itemId = job.catalog()[0].itemId;
  let state = ledger.createSharedStashState({ accountId, characterIds, maxSlots: 24 }).state;
  const binding = () => ({ accountId, characterId: characterIds[state.revision % 4],
    expectedRevision: state.revision, txId: 'stx_' + (state.revision + 1).toString(36) });
  function deposit(itemUid) {
    const r = ledger.depositToSharedStash(state, { ...binding(), item: { itemUid, itemId, qty: 1 } });
    assert.ok(r.ok, r.error);
    state = r.state;
  }
  deposit('removed');
  state = ledger.withdrawFromSharedStash(state, { ...binding(), itemUid: 'removed' }).state;
  for (let i = 0; i < count; i++) deposit('book_' + i);
  const old = edited(raw, o => {
    o.maxSlots = 24;
    o.canon = { revision: state.revision, digest: state.stateDigest, json: ledger.serializeSharedStash(state).json };
    o.txSeq = state.revision;
    delete o.host.items[0].snapshot.uid;
  });
  data.set(keys.stash, old);
  return { old, state, S };
}

test('expand 24 to 48 without replaying deposits, losing receipts or reusing IDs', () => {
  const { old, state } = legacyStash();
  stash.reload();
  const after = stash.state().canon;
  assert.equal(after.maxSlots, 48);
  assert.equal(after.revision, 4);
  assert.deepEqual(after.consumedTxIds, state.consumedTxIds);
  assert.deepEqual(after.items, state.items);
  assert.notEqual(after.stateDigest, state.stateDigest);
  assert.deepEqual(stash.state().host, JSON.parse(old).host);
  const migrated = data.get(keys.stash);
  stash.reload();
  assert.equal(data.get(keys.stash), migrated);
  const op = stash.withdrawCanonical('book_1');
  assert.ok(op.ok, op.error);
  assert.equal(op.txId, 'stx_5');
  assert.equal(stash.reload().ledger.revision, 5);
  assert.deepEqual(stash.ledger().consumedTxIds, [...state.consumedTxIds, 'stx_5']);
});

test('legacy full book ledger plus host rows supports a 25th book after expansion', () => {
  const { state } = legacyStash(24);
  stash.reload();
  assert.deepEqual(stash.ledger().items, state.items);
  const book = job.qaGrantBook(job.catalog()[0].skillId);
  assert.ok(stash.depositBook(book.uid).ok);
  assert.equal(stash.reload().slots.canon, 25);
  assert.equal(stash.slots().used, 27);
});

test('reject a bad host before persisting a legacy ledger expansion', () => {
  const { old } = legacyStash();
  const bad = edited(old, o => { o.host.items[1].qty = 0; });
  data.set(keys.stash, bad);
  stash.reload();
  assert.equal(data.get(keys.stash), bad);
  assert.equal(stash.info().readOnly, true);
});

test('canonical books and host rows share capacity and transfer keys', () => {
  for (const overlap of ['uid', 'capacity']) {
    const { old } = legacyStash();
    const bad = edited(old, o => {
      if (overlap === 'uid') o.host.items[0].uid = 'book_1';
      else for (let i = 0; i < 45; i++) o.host.items.push({ ...o.host.items[1], uid: 'stack_' + i });
    });
    data.set(keys.stash, bad);
    stash.reload();
    assert.equal(data.get(keys.stash), bad);
    assert.equal(stash.info().readOnly, true);
  }
});

test('refused migration leaves original storage intact until a verified retry', () => {
  const { old, state } = legacyStash();
  try {
    deny = keys.stash;
    const info = stash.reload();
    assert.equal(info.saved, false);
    assert.ok(info.readOnly);
    assert.equal(data.get(keys.stash), old);
    assert.equal(data.has(ECONOMY_JOURNAL_KEY), false);
  } finally { deny = null; }
  assert.ok(stash.reload().saved);
  assert.equal(stash.ledger().maxSlots, 48);
  assert.deepEqual(stash.ledger().consumedTxIds, state.consumedTxIds);
});

test('expansion checks the original account, roster, digest, revision and capacity', () => {
  const { old, state } = legacyStash();
  const raw = JSON.parse(old);
  const expected = { expectedAccountId: state.accountId, expectedCharacterIds: [...state.characterIds],
    expectedRevision: state.revision, expectedStateDigest: state.stateDigest, expectedMaxSlots: 24 };
  const expand = ledger.restoreSharedStash24To48;
  for (const wrong of [
    { expectedAccountId: 'another' }, { expectedCharacterIds: ['char_warrior'] },
    { expectedStateDigest: '0'.repeat(32) }, { expectedRevision: 3 }, { expectedMaxSlots: 48 },
  ]) assert.equal(expand(raw.canon.json, { ...expected, ...wrong }).ok, false);
  assert.equal(expand(raw.canon.json, { expectedAccountId: state.accountId, expectedRevision: 4 }).ok, false);
  const migrated = expand(raw.canon.json, expected);
  assert.ok(migrated.ok && !migrated.applied && !migrated.verified && migrated.requiresHostCas);
  assert.equal(migrated.previousStateDigest, state.stateDigest);
  const next = ledger.serializeSharedStash(migrated.state);
  const after = { ...expected, expectedStateDigest: next.stateDigest, expectedMaxSlots: 48 };
  assert.ok(ledger.restoreSharedStash(next.json, after).ok);
  assert.equal(expand(next.json, after).ok, false);
  const replay = ledger.withdrawFromSharedStash(migrated.state, {
    accountId: state.accountId, characterId: state.characterIds[0],
    expectedRevision: 4, itemUid: 'book_1', txId: state.consumedTxIds[1],
  });
  assert.equal(replay.error, 'DUPLICATE_TX_ID');
  assert.equal(data.get(keys.stash), old);
});

test('empty storage is distinct from invalid content and accepts its first transaction', () => {
  const { S } = begin();
  data.delete(keys.stash);
  const info = stash.reload();
  assert.equal(info.readOnly, false);
  assert.equal(info.slots.used, 0);
  assert.equal(info.saved, true);
  S.mats.herb = 3;
  assert.ok(stash.depositMaterial('herb', 2).ok);
  assert.equal(reopen().S.mats.herb, 1);
  assert.equal(stash.state().host.items[0].qty, 2);
});

function almostFull(stacks = 0) {
  const game = begin();
  game.S.mats.rustIron = 200;
  game.S.mats.roughLeather = 99 * stacks;
  assert.equal(stash.depositMaterial('rustIron', 98).qty, 98);
  if (stacks) assert.equal(stash.depositMaterial('roughLeather', 99 * stacks).qty, 99 * stacks);
  return game;
}

test('one material selection spans stacks and counts actual units in both directions', () => {
  const { S, A1 } = almostFull();
  const messages = [];
  A1.toast = text => messages.push(text);
  const r = stash.depositBatch(['m:rustIron', 'm:rustIron']);
  assert.equal(S.mats.rustIron, 0);
  assert.deepEqual([r.moved, r.movedQty, r.duplicates, r.partial], [1, 102, 1, false]);
  assert.match(messages.at(-1), /102개/);
  const rows = stash.state().host.items;
  assert.deepEqual(rows.map(row => row.qty), [99, 99, 2]);
  assert.equal(new Set(rows.map(row => row.uid)).size, 3);
  assert.equal(reopen().S.mats.rustIron, 0);
  const out = stash.withdrawBatch([...rows.map(row => row.uid), rows[0].uid]);
  assert.deepEqual([out.moved, out.movedQty, out.duplicates], [3, 200, 1]);
  assert.equal(reopen().S.mats.rustIron, 200);
  assert.equal(stash.slots().used, 0);
});

test('full stash still fills existing stacks and reports exactly what remains', () => {
  const { S, A1 } = almostFull(47);
  const messages = [];
  A1.toast = text => messages.push(text);
  assert.equal(stash.slots().free, 0);
  const r = stash.depositBatch(['m:rustIron']);
  assert.deepEqual([r.ok, r.moved, r.movedQty, r.partial, r.remainingQty], [true, 1, 1, true, 101]);
  assert.match(messages.at(-1), /1개.*101개/);
  assert.equal(S.mats.rustIron, 101);
  assert.equal(stash.state().host.items[0].qty, 99);
  const before = new Map(data);
  assert.equal(stash.depositBatch(['m:rustIron']).error, 'STASH_FULL');
  assert.deepEqual(data, before);
  assert.equal(reopen().S.mats.rustIron, 101);
  assert.equal(stash.slots().used, 48);
});

test('mixed selections count partial stacks and still merge after a full-grid rejection', () => {
  const { S } = almostFull(46);
  S.mats.herb = 5;
  const r = stash.depositBatch(['m:rustIron', 'm:herb']);
  assert.deepEqual([r.moved, r.movedQty, r.failed, r.partial], [1, 100, 1, true]);
  assert.deepEqual([r.requestedQty, r.remainingQty], [107, 7]);
  assert.deepEqual([S.mats.rustIron, S.mats.herb], [2, 5]);
  assert.equal(stash.slots().free, 0);
  const restored = reopen();
  restored.S.backpack = [structuredClone(rare)];
  const newStack = stash.state().host.items.find(h => h.key === 'roughLeather');
  assert.ok(stash.withdrawMaterial(newStack.uid, 1).ok);
  const mixed = stash.depositBatch(['g:axe-A', 'm:roughLeather']);
  assert.deepEqual([mixed.movedQty, mixed.failed, mixed.partial], [1, 1, true]);
  assert.equal(restored.S.mats.roughLeather, 0);
  assert.equal(restored.S.backpack[0].uid, 'axe-A');
});

test('multi-stack write failure restores all stack sizes and does not spend a slot ID', () => {
  const { S } = almostFull();
  const before = new Map(data);
  const snapshot = stash.state();
  try {
    deny = keys.stash;
    const r = stash.depositBatch(['m:rustIron']);
    assert.equal(r.ok, false);
    assert.equal(r.movedQty, 0);
    assert.equal(S.mats.rustIron, 102);
    assert.deepEqual(data, before);
    assert.deepEqual(stash.state(), snapshot);
  } finally { deny = null; }
  const retry = stash.depositMaterial('rustIron', 102);
  assert.equal(retry.qty, 102);
  assert.deepEqual(stash.state().host.items.map(i => i.uid), ['st_m1', 'st_m2', 'st_m3']);
  assert.equal(reopen().S.mats.rustIron, 0);
});

test('invalid quantities cannot silently move one unit', () => {
  const { S } = almostFull();
  const before = new Map(data);
  for (const qty of [0, -2, 0.5, NaN, Infinity]) {
    assert.equal(stash.depositMaterial('rustIron', qty).ok, false);
    assert.equal(stash.withdrawMaterial('st_m1', qty).ok, false);
  }
  assert.equal(S.mats.rustIron, 102);
  assert.deepEqual(data, before);
});

test('a second journey cannot merge its scroll into the same stored UID or overwrite a live one', () => {
  begin();
  const uid = 'uid_s1';
  const fresh = () => ({ uid, qty: 1, ledgerRevision: 0, receipts: [], consumed: false });
  job.getState().scrolls[uid] = fresh();
  assert.ok(stash.depositBook(uid).ok);
  job.getState().scrolls[uid] = fresh();
  const before = new Map(data);
  assert.equal(stash.depositBook(uid).ok, false);
  assert.equal(stash.withdrawCanonical(uid).ok, false);
  assert.equal(stash.ledger().items[0].qty, 1);
  assert.equal(job.getState().scrolls[uid].qty, 1);
  assert.deepEqual(data, before);
  delete job.getState().scrolls[uid];
  assert.ok(stash.withdrawCanonical(uid).ok);
  assert.equal(stash.slots().used, 0);
});

test('a legacy scroll stack splits into individual scrolls without loss or replay', () => {
  const { raw } = filledStash();
  const accountId = stash.ACCOUNT_ID;
  const old = ledger.createSharedStashState({ accountId, characterIds: [...stash.CHARACTER_IDS], maxSlots: 48 }).state;
  const item = { itemUid: 'scroll_stack', itemId: 'promotion_change_scroll', qty: 2 };
  const { state } = ledger.depositToSharedStash(old, { accountId, characterId: 'char_warrior',
    txId: 'old_stack', expectedRevision: 0, item });
  data.set(keys.stash, edited(raw, o => {
    o.canon = { revision: 1, digest: state.stateDigest, json: ledger.serializeSharedStash(state).json };
  }));
  stash.reload();
  const before = new Map(data);
  try {
    deny = keys.job;
    assert.equal(stash.withdrawCanonical(item.itemUid).ok, false);
    assert.deepEqual(data, before);
    assert.equal(stash.ledger().items[0].qty, 2);
  } finally { deny = null; }
  const first = stash.withdrawBatch([item.itemUid, item.itemUid]);
  assert.deepEqual([first.movedQty, first.remainingQty, first.partial], [1, 1, true]);
  assert.equal(stash.reload().slots.canon, 1);
  assert.equal(stash.ledger().items[0].qty, 1);
  job.reload();
  assert.equal(job.getState().scrolls.scroll_stx_1.qty, 1);
  const second = stash.withdrawCanonical(item.itemUid);
  assert.equal(second.uid, item.itemUid);
  assert.equal(stash.withdrawCanonical(item.itemUid).ok, false);
  job.reload();
  assert.equal(job.getState().scrolls[item.itemUid].qty, 1);
  assert.equal(job.getState().scrolls.scroll_stx_1.qty, 1);
  assert.equal(stash.reload().slots.canon, 0);
});
