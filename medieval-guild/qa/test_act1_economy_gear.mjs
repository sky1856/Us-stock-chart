import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createAct1SaveSystem, ECONOMY_KEYS as keys, ECONOMY_JOURNAL_KEY,
} from '../src/act1/act1_economy_storage.js';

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
await import('../src/act1/act1_job_change.js');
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
