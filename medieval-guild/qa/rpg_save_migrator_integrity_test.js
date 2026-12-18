// save_migrator_integrity.js 단위 테스트 (MUSE, BB2) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_save_migrator_integrity_test.js
import assert from 'node:assert/strict';
import {
  SAVE_VERSION_CURRENT, SUPPORTED_SAVE_VERSIONS,
  detectSaveVersion, emptySave, migrateSave, validateSaveIntegrity,
} from '../src/rpg/save_migrator_integrity.js';

let pass = 0; let fail = 0;
function check(name, fn) {
  try { fn(); pass += 1; } catch (e) { fail += 1; console.log(`FAIL: ${name}\n  ${e.message}`); }
}
const codes = (r) => r.report.repairs.map((x) => x.code);
const deepFreeze = (v) => {
  if (v && typeof v === 'object') { Object.values(v).forEach(deepFreeze); Object.freeze(v); }
  return v;
};
// 모든 성공 케이스는 후보 검증 통과 + 재마이그레이션 멱등을 함께 단언한다.
function migrateOk(input) {
  const r = migrateSave(input);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.save.version, SAVE_VERSION_CURRENT);
  assert.deepEqual(validateSaveIntegrity(r.save), { ok: true, errors: [] });
  const again = migrateSave(r.save);
  assert.equal(again.ok, true);
  assert.deepEqual(again.save, r.save, 'idempotent re-migration');
  return r;
}

check('supported versions 1-6, current 6', () => {
  assert.deepEqual([...SUPPORTED_SAVE_VERSIONS], [1, 2, 3, 4, 5, 6]);
  assert.equal(SAVE_VERSION_CURRENT, 6);
  assert.equal(detectSaveVersion({ version: 3 }), 3);
  assert.equal(detectSaveVersion({ schemaVersion: 5 }), 5);
  assert.equal(detectSaveVersion({}), null);
  assert.equal(detectSaveVersion(null), null);
  assert.deepEqual(validateSaveIntegrity(emptySave()), { ok: true, errors: [] });
});

// ---- 버전별 마이그레이션 ----
check('v1 flat -> v6, items become inventory', () => {
  const r = migrateOk({
    version: 1, gold: 500, level: 3, name: '상인',
    items: [{ id: 'salt_pouch', qty: 2 }, { id: 'rusty_sword' }],
  });
  assert.equal(r.report.fromVersion, 1);
  assert.equal(r.save.meta.migratedFrom, 1);
  assert.equal(r.save.currencies.gold, 500);
  assert.equal(r.save.player.level, 3);
  assert.equal(r.save.player.name, '상인');
  assert.equal(r.save.items.length, 2);
  assert.deepEqual(r.save.inventory, r.save.items.map((i) => i.uid));
  assert.equal(r.save.items[0].itemId, 'salt_pouch');
  assert.equal(r.save.items[0].qty, 2);
  assert.equal(r.save.items[1].qty, 1);
  assert.ok(codes(r).includes('version_upgraded'));
});

check('v2 embedded inventory/equipped objects', () => {
  const r = migrateOk({
    version: 2, gold: 120,
    player: { name: '길드장', level: 5, xp: 40, hp: 80, maxHp: 100 },
    inventory: [{ uid: 'a', id: 'potion', qty: 3 }],
    equipped: { weapon: { uid: 'w', id: 'iron_sword' }, armor: null },
  });
  assert.deepEqual(r.save.inventory, ['a']);
  assert.deepEqual(r.save.equipped, { weapon: 'w' });
  assert.equal(r.save.items.length, 2);
});

check('v3 warehouse embedded objects', () => {
  const r = migrateOk({
    version: 3, player: { level: 2 },
    inventory: [{ uid: 'a', id: 'potion' }],
    warehouse: [{ uid: 'b', id: 'salt_block', qty: 10 }],
    equipped: {},
  });
  assert.deepEqual(r.save.warehouse, ['b']);
  assert.deepEqual(r.save.inventory, ['a']);
});

check('v4 registry + uid references, reference order preserved', () => {
  const r = migrateOk({
    version: 4, player: { level: 7, xp: 10 },
    items: [
      { uid: 'x', id: 'gem' }, { uid: 'y', id: 'herb' }, { uid: 'z', id: 'sword' },
    ],
    inventory: ['y', 'x'], warehouse: [], equipped: { weapon: 'z' },
  });
  assert.deepEqual(r.save.inventory, ['y', 'x']);
  assert.deepEqual(r.save.equipped, { weapon: 'z' });
});

check('v5 currencies + unknownOwnership preserved', () => {
  const r = migrateOk({
    version: 5, player: { level: 9 },
    currencies: { gold: 900, salt: 30, gems: 2 },
    items: [{ uid: 'a', itemId: 'potion', qty: 1 }],
    inventory: ['a'], warehouse: [], equipped: {},
    unknownOwnership: [{ uid: 'u', itemId: 'mystery_box', qty: 1, recoveryReason: 'unlocated' }],
  });
  assert.deepEqual(r.save.currencies, { gold: 900, salt: 30, gems: 2 });
  assert.equal(r.save.unknownOwnership.length, 1);
  assert.equal(r.save.unknownOwnership[0].uid, 'u');
});

check('v6 canonical passes through unchanged (deep equal)', () => {
  const v6 = migrateOk({
    version: 6, schemaVersion: 6,
    player: { name: '상인', level: 4, xp: 5, hp: 50, maxHp: 60 },
    currencies: { gold: 10, salt: 1, gems: 0 },
    items: [{ uid: 'a', itemId: 'potion', qty: 2 }],
    inventory: ['a'], warehouse: [], equipped: {},
    unknownOwnership: [], meta: { migratedFrom: 6 },
  }).save;
  assert.deepEqual(migrateSave(v6).save, v6);
  assert.deepEqual(migrateSave(v6).report.repairs, []);
});

check('missing/broken version assumed v1 legacy', () => {
  const r = migrateOk({ gold: 7, items: [{ id: 'potion' }] });
  assert.equal(r.report.fromVersion, 1);
  assert.ok(codes(r).includes('version_missing_assumed_v1'));
  const r2 = migrateOk({ version: NaN, gold: 7, items: [] });
  assert.equal(r2.save.currencies.gold, 7);
});

check('future version refused, original untouched', () => {
  const input = deepFreeze({ version: 7, gold: 999, items: [{ uid: 'a', id: 'x' }] });
  const r = migrateSave(input);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'unsupported_future_version');
  assert.equal(r.save, null);
  assert.equal(input.gold, 999);
});

check('non-object input refused', () => {
  for (const bad of [null, undefined, 42, 'save', [1, 2]]) {
    assert.equal(migrateSave(bad).ok, false);
  }
});

// ---- 숫자 복구: NaN / Infinity / 음수 / 문자열 ----
check('NaN/Infinity/negative numerics recovered', () => {
  const r = migrateOk({
    version: 4,
    player: { level: NaN, xp: -50, hp: Infinity, maxHp: 80 },
    currencies: { gold: -100, salt: NaN, gems: '12' },
    items: [{ uid: 'a', id: 'potion', qty: NaN }],
    inventory: ['a'], warehouse: [], equipped: {},
  });
  assert.equal(r.save.player.level, 1);
  assert.equal(r.save.player.xp, 0);
  assert.equal(r.save.player.hp, 80); // Infinity -> 0 -> ... hp 0 이거나 maxHp 복구 중 하나여야 함
  assert.deepEqual(r.save.currencies, { gold: 0, salt: 0, gems: 12 });
  assert.equal(r.save.items[0].qty, 1);
});

check('hp above maxHp clamped, level 0 clamped, float floored', () => {
  const r = migrateOk({
    version: 6, player: { level: 0, xp: 3.9, hp: 999, maxHp: 100 },
    currencies: { gold: 10.9, salt: 0, gems: 0 },
    items: [], inventory: [], warehouse: [], equipped: {}, unknownOwnership: [],
  });
  assert.equal(r.save.player.level, 1);
  assert.equal(r.save.player.xp, 3);
  assert.equal(r.save.player.hp, 100);
  assert.equal(r.save.currencies.gold, 10);
  assert.ok(codes(r).includes('hp_clamped_to_max'));
});

check('negative item stat bonus preserved (not clamped)', () => {
  const r = migrateOk({
    version: 2, player: { level: 1 },
    inventory: [{ uid: 'c', id: 'cursed_ring', atkBonus: -5 }],
    equipped: {},
  });
  assert.equal(r.save.items[0].atkBonus, -5);
});

// ---- 중복 UID / uid 생성 ----
check('duplicate embedded uid renamed, both items kept in place', () => {
  const r = migrateOk({
    version: 3, player: { level: 1 },
    inventory: [{ uid: 'dup', id: 'potion' }],
    warehouse: [{ uid: 'dup', id: 'elixir' }],
    equipped: {},
  });
  assert.equal(r.save.items.length, 2);
  assert.deepEqual(r.save.inventory, ['dup']);
  assert.deepEqual(r.save.warehouse, ['dup#2']);
  assert.ok(codes(r).includes('duplicate_uid_renamed'));
});

check('duplicate registry uid: references point at first, second quarantined', () => {
  const r = migrateOk({
    version: 4, player: { level: 1 },
    items: [{ uid: 'd', id: 'potion' }, { uid: 'd', id: 'elixir' }],
    inventory: ['d'], warehouse: [], equipped: {},
  });
  assert.deepEqual(r.save.inventory, ['d']);
  assert.equal(r.save.items.length, 1);
  assert.equal(r.save.unknownOwnership.length, 1);
  assert.equal(r.save.unknownOwnership[0].uid, 'd#2');
  assert.equal(r.save.unknownOwnership[0].itemId, 'elixir');
});

check('missing uid generated deterministically, no collision with existing', () => {
  const input = {
    version: 2, player: { level: 1 },
    inventory: [{ id: 'potion' }, { uid: 'item-1', id: 'herb' }, { id: 'gem' }],
    equipped: {},
  };
  const a = migrateOk(input).save;
  const b = migrateSave(input).save;
  assert.deepEqual(a, b);
  const uids = a.items.map((i) => i.uid);
  assert.equal(new Set(uids).size, 3);
  assert.ok(uids.includes('item-1'));
});

// ---- 깨진 참조 / 장착·창고 대조 ----
check('broken references removed, real items kept', () => {
  const r = migrateOk({
    version: 4, player: { level: 1 },
    items: [{ uid: 'a', id: 'potion' }],
    inventory: ['a', 'ghost'], warehouse: ['phantom'],
    equipped: { weapon: 'missing_sword' },
  });
  assert.deepEqual(r.save.inventory, ['a']);
  assert.deepEqual(r.save.warehouse, []);
  assert.deepEqual(r.save.equipped, {});
  assert.equal(codes(r).filter((c) => c === 'broken_reference_removed').length, 3);
});

check('same uid in equipped+inventory+warehouse: equipped wins', () => {
  const r = migrateOk({
    version: 4, player: { level: 1 },
    items: [{ uid: 's', id: 'sword' }],
    inventory: ['s'], warehouse: ['s'], equipped: { weapon: 's' },
  });
  assert.deepEqual(r.save.equipped, { weapon: 's' });
  assert.deepEqual(r.save.inventory, []);
  assert.deepEqual(r.save.warehouse, []);
  assert.ok(codes(r).includes('duplicate_location_resolved'));
});

check('same uid in inventory+warehouse: inventory wins; dup ref in list deduped', () => {
  const r = migrateOk({
    version: 4, player: { level: 1 },
    items: [{ uid: 's', id: 'salt' }],
    inventory: ['s', 's'], warehouse: ['s'], equipped: {},
  });
  assert.deepEqual(r.save.inventory, ['s']);
  assert.deepEqual(r.save.warehouse, []);
});

check('embedded equipped + warehouse ref to same uid: stays equipped', () => {
  const r = migrateOk({
    version: 4, player: { level: 1 },
    items: [],
    inventory: [], warehouse: ['w'],
    equipped: { weapon: { uid: 'w', id: 'sword' } },
  });
  assert.deepEqual(r.save.equipped, { weapon: 'w' });
  assert.deepEqual(r.save.warehouse, []);
});

check('slot conflict: second equipped item moves to inventory, not lost', () => {
  const r = migrateOk({
    version: 2, player: { level: 1 },
    inventory: [],
    equipped: [
      { slot: 'weapon', uid: 'w1', id: 'sword' },
      { slot: 'weapon', uid: 'w2', id: 'axe' },
    ],
  });
  assert.deepEqual(r.save.equipped, { weapon: 'w1' });
  assert.deepEqual(r.save.inventory, ['w2']);
  assert.ok(codes(r).includes('slot_conflict_moved_to_inventory'));
});

check('equipped without slot moves to inventory', () => {
  const r = migrateOk({
    version: 4, player: { level: 1 },
    items: [{ uid: 'a', id: 'amulet' }],
    inventory: [], warehouse: [], equipped: [{ uid: 'a' }],
  });
  assert.deepEqual(r.save.inventory, ['a']);
  assert.deepEqual(r.save.equipped, {});
});

// ---- 소유불명 별도 보관 ----
check('unreferenced registry item quarantined, not deleted', () => {
  const r = migrateOk({
    version: 4, player: { level: 1 },
    items: [{ uid: 'a', id: 'potion' }, { uid: 'lost', id: 'relic', qty: 1 }],
    inventory: ['a'], warehouse: [], equipped: {},
  });
  assert.deepEqual(r.save.items.map((i) => i.uid), ['a']);
  assert.equal(r.save.unknownOwnership.length, 1);
  assert.equal(r.save.unknownOwnership[0].itemId, 'relic');
  assert.equal(r.save.unknownOwnership[0].recoveryReason, 'unlocated');
});

check('missing itemId / qty<=0 / foreign owner quarantined with reason', () => {
  const r = migrateOk({
    version: 3, player: { level: 1 },
    inventory: [
      { uid: 'noid', qty: 2 },
      { uid: 'zero', id: 'potion', qty: 0 },
      { uid: 'neg', id: 'potion', qty: -3 },
      { uid: 'npc', id: 'key', owner: 'npc_merchant' },
      { uid: 'ok', id: 'herb' },
    ],
    warehouse: [], equipped: {},
  });
  assert.deepEqual(r.save.inventory, ['ok']);
  const reasons = Object.fromEntries(r.save.unknownOwnership.map((i) => [i.uid, i.recoveryReason]));
  assert.deepEqual(reasons, {
    noid: 'missing_item_id', zero: 'invalid_qty', neg: 'invalid_qty', npc: 'foreign_owner',
  });
  assert.equal(r.save.unknownOwnership.length, 4);
});

check('unknown item referenced by warehouse is promoted back', () => {
  const r = migrateOk({
    version: 5, player: { level: 1 },
    items: [], inventory: [], warehouse: ['u'], equipped: {},
    unknownOwnership: [{ uid: 'u', itemId: 'relic', qty: 1, recoveryReason: 'unlocated' }],
  });
  assert.deepEqual(r.save.warehouse, ['u']);
  assert.deepEqual(r.save.unknownOwnership, []);
  assert.equal(r.save.items[0].recoveryReason, undefined);
  assert.ok(codes(r).includes('unknown_ownership_promoted'));
});

check('location hint recovers unreferenced registry item', () => {
  const r = migrateOk({
    version: 4, player: { level: 1 },
    items: [{ uid: 'a', id: 'salt', location: 'warehouse' }],
    inventory: [], warehouse: [], equipped: {},
  });
  assert.deepEqual(r.save.warehouse, ['a']);
  assert.equal(r.save.items[0].location, undefined);
});

// ---- 원본 불변 / 후보 검증 ----
check('original immutable: deep-frozen input, no shared references', () => {
  const input = deepFreeze({
    version: 3, gold: -5,
    player: { level: 2, xp: 1 },
    inventory: [{ uid: 'a', id: 'potion', qty: 1, affixes: [{ key: 'atk', value: 3 }] }],
    warehouse: [{ uid: 'a', id: 'dup' }],
    equipped: {},
    quests: { main: { step: 2 } },
  });
  const snapshot = JSON.stringify(input);
  const r = migrateOk(input);
  assert.equal(JSON.stringify(input), snapshot);
  r.save.items[0].affixes[0].value = 999;
  r.save.quests.main.step = 99;
  assert.equal(input.inventory[0].affixes[0].value, 3);
  assert.equal(input.quests.main.step, 2);
});

check('extra top-level fields preserved (quests/flags/progress)', () => {
  const r = migrateOk({
    version: 5, player: { level: 3 }, currencies: { gold: 1, salt: 0, gems: 0 },
    items: [], inventory: [], warehouse: [], equipped: {},
    quests: { main: 2 }, flags: { act1_done: true }, day: 12,
  });
  assert.deepEqual(r.save.quests, { main: 2 });
  assert.deepEqual(r.save.flags, { act1_done: true });
  assert.equal(r.save.day, 12);
});

check('validateSaveIntegrity catches hand-broken candidates', () => {
  const base = emptySave();
  const broken = (mutate) => {
    const s = JSON.parse(JSON.stringify(base));
    mutate(s);
    return validateSaveIntegrity(s);
  };
  assert.equal(broken((s) => { s.inventory = ['ghost']; }).ok, false);
  assert.equal(broken((s) => {
    s.items = [{ uid: 'a', itemId: 'x', qty: 1 }, { uid: 'a', itemId: 'y', qty: 1 }];
    s.inventory = ['a'];
  }).errors.some((e) => e.code === 'duplicate_uid'), true);
  assert.equal(broken((s) => {
    s.items = [{ uid: 'a', itemId: 'x', qty: 1 }];
    s.inventory = ['a']; s.warehouse = ['a'];
  }).errors.some((e) => e.code === 'duplicate_location'), true);
  assert.equal(broken((s) => {
    s.items = [{ uid: 'a', itemId: 'x', qty: 1 }];
  }).errors.some((e) => e.code === 'unlocated_owned_item'), true);
  assert.equal(broken((s) => { s.currencies.gold = -1; }).ok, false);
  assert.equal(broken((s) => { s.player.level = NaN; }).ok, false);
  assert.equal(broken((s) => {
    s.unknownOwnership = [{ uid: 'u', itemId: 'x', qty: 1 }];
    s.inventory = ['u'];
  }).errors.some((e) => e.code === 'unknown_item_referenced'), true);
  assert.equal(validateSaveIntegrity(null).ok, false);
  assert.equal(validateSaveIntegrity({ version: 5 }).ok, false);
});

// ---- 적대적 입력 ----
check('__proto__ pollution dropped', () => {
  const input = JSON.parse('{"version":1,"gold":5,"items":[],"__proto__":{"polluted":true},'
    + '"player":{"level":1,"__proto__":{"polluted":true}}}');
  const r = migrateOk(input);
  assert.equal({}.polluted, undefined);
  assert.equal(r.save.polluted, undefined);
  assert.ok(codes(r).includes('dangerous_key_dropped'));
});

check('cyclic input broken safely, original intact', () => {
  const input = { version: 5, player: { level: 1 }, items: [], inventory: [], warehouse: [], equipped: {} };
  input.self = input;
  input.quests = { loop: null };
  input.quests.loop = input.quests;
  const r = migrateOk(input);
  assert.equal(r.save.self, null);
  assert.equal(input.self, input);
  assert.ok(codes(r).includes('cycle_broken'));
});

check('aliases bag/storage/gear and map containers', () => {
  const r = migrateOk({
    version: 4, player: { level: 1 },
    items: [{ uid: 'a', id: 'potion' }, { uid: 'b', id: 'salt' }, { uid: 'w', id: 'sword' }],
    bag: { a: 1 }, storage: ['b'], gear: { weapon: 'w' },
  });
  assert.deepEqual(r.save.inventory, ['a']);
  assert.deepEqual(r.save.warehouse, ['b']);
  assert.deepEqual(r.save.equipped, { weapon: 'w' });
  assert.equal(r.save.bag, undefined);
});

check('conflicting gold sources: currencies wins, conflict logged', () => {
  const r = migrateOk({
    version: 5, gold: 111, player: { level: 1, gold: 222 },
    currencies: { gold: 333, salt: 0, gems: 0 },
    items: [], inventory: [], warehouse: [], equipped: {},
  });
  assert.equal(r.save.currencies.gold, 333);
  assert.ok(codes(r).includes('conflicting_value_discarded'));
});

check('garbage entries quarantined, valid neighbours survive', () => {
  const r = migrateOk({
    version: 2, player: { level: 1 },
    inventory: [true, { uid: 'ok', id: 'herb' }, null, 'ghost_ref'],
    equipped: {},
  });
  assert.deepEqual(r.save.inventory, ['ok']);
  assert.equal(r.save.unknownOwnership.length, 1);
  assert.equal(r.save.unknownOwnership[0].recoveryReason, 'invalid_item_entry');
});

check('deterministic: same broken input twice -> identical save and report', () => {
  const input = {
    version: 3, gold: NaN, player: { level: -2 },
    inventory: [{ id: 'potion' }, { uid: 'd', id: 'a' }],
    warehouse: [{ uid: 'd', id: 'b' }, 'ghost'],
    equipped: { weapon: { id: 'sword' } },
  };
  const a = migrateSave(input);
  const b = migrateSave(input);
  assert.deepEqual(a.save, b.save);
  assert.deepEqual(a.report, b.report);
});

check('full messy save: counts reconcile, nothing lost', () => {
  const r = migrateOk({
    version: 4, player: { level: 10, xp: -1, hp: 30, maxHp: 120 },
    currencies: { gold: 1000, salt: 5, gems: 0 },
    items: [
      { uid: 'w', id: 'sword' }, { uid: 'p', id: 'potion', qty: 3 },
      { uid: 's', id: 'salt', qty: 20 }, { uid: 'lost', id: 'relic' },
    ],
    inventory: ['p', 'ghost'], warehouse: ['s', 'w'], equipped: { weapon: 'w' },
  });
  assert.equal(r.report.counts.items, 3);
  assert.equal(r.report.counts.unknownOwnership, 1);
  assert.equal(r.report.counts.equipped, 1);
  const allUids = [...r.save.items, ...r.save.unknownOwnership].map((i) => i.uid).sort();
  assert.deepEqual(allUids, ['lost', 'p', 's', 'w']);
});

check('numeric uid reference resolves to numeric-uid item', () => {
  const r = migrateOk({
    version: 4, player: { level: 1 },
    items: [{ uid: 42, id: 'potion' }],
    inventory: [42], warehouse: [], equipped: {},
  });
  assert.deepEqual(r.save.inventory, ['42']);
  assert.equal(r.save.items[0].uid, '42');
});

console.log(`rpg_save_migrator_integrity_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
