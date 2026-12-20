import assert from 'node:assert/strict';
import { GEAR, GRADES, GRADE_COUNTS, SLOTS, CLASSES, validateGear, validateCatalog, getGear, listGear, planDropTable, planDrop, planDropClaim } from '../src/rpg/act1_gear_drop_v48.js';
let n = 0; const t = (name, fn) => { fn(); n++; };
t('catalog ok 30 grade counts', () => {
  const v = validateCatalog(); assert.equal(v.ok, true, JSON.stringify(v));
  assert.equal(GEAR.length, 30);
  for (const g of GRADES) assert.equal(GEAR.filter(x => x.grade === g).length, GRADE_COUNTS[g], g);
});
t('unique ids/names, slot/class coverage', () => {
  assert.equal(new Set(GEAR.map(g => g.id)).size, 30);
  assert.equal(new Set(GEAR.map(g => g.nameKo)).size, 30);
  assert.equal(new Set(GEAR.map(g => g.slot)).size, SLOTS.length);
  for (const c of CLASSES) assert.ok(GEAR.some(g => g.classes.includes(c)), c);
});
t('all entries valid, legendary boss-only', () => GEAR.forEach(g => {
  assert.equal(validateGear(g).ok, true, g.id);
  if (g.grade === 'legendary') assert.equal(g.drop.sourceId, 'blood_lord', g.id);
}));
t('get/list + prototype/unregistered', () => {
  assert.equal(getGear('gear_dark_salt_crown').grade, 'legendary');
  assert.equal(getGear('constructor'), null); assert.equal(getGear('__proto__'), null); assert.equal(getGear(123), null);
  assert.equal(listGear({ grade: 'legendary' }).length, 4);
  assert.equal(listGear({ slot: 'weapon' }).length, 14);
  assert.equal(listGear({ classId: 'mage' }).length, GEAR.filter(g => g.classes.includes('mage')).length);
  assert.equal(listGear({ grade: 'mythic' }), null);
  assert.equal(listGear({ classId: 'archer' }), null);
  assert.equal(listGear({ classId: 'paladin' }), null);
  assert.equal(listGear({ zoneId: 'constructor' }), null);
  assert.equal(listGear({ fly: true }), null);
});
t('gear counterexamples', () => {
  const base = GEAR[0];
  assert.equal(validateGear({ ...base, grade: 'mythic' }).ok, false);
  assert.equal(validateGear({ ...base, slot: 'hat' }).ok, false);
  assert.equal(validateGear({ ...base, classes: ['archer'] }).ok, false);
  assert.equal(validateGear({ ...base, classes: ['warrior', 'warrior'] }).ok, false);
  assert.equal(validateGear({ ...base, classes: [] }).ok, false);
  assert.equal(validateGear({ ...base, nameKo: 123 }).ok, false);
  assert.equal(validateGear({ ...base, nameKo: 'Rusty Sword' }).ok, false);
  assert.equal(validateGear({ ...base, descKo: 'english only' }).ok, false);
  assert.equal(validateGear({ ...base, levelReq: 21 }).ok, false);
  assert.equal(validateGear({ ...base, levelReq: 1e250 }).ok, false);
  assert.equal(validateGear({ ...base, stats: { attack: 13 } }).ok, false); // common cap 12
  assert.equal(validateGear({ ...base, stats: { attack: 12, hp: 9 } }).ok, false); // total cap 20
  assert.equal(validateGear({ ...base, stats: { luck: 5 } }).ok, false);
  assert.equal(validateGear({ ...base, stats: { attack: Number.MAX_VALUE } }).ok, false);
  assert.equal(validateGear({ ...base, stats: {} }).ok, false);
  assert.equal(validateGear({ ...base, drop: { ...base.drop, sourceType: 'quest' } }).ok, false);
  assert.equal(validateGear({ ...base, drop: { ...base.drop, sourceId: 'constructor' } }).ok, false);
  assert.equal(validateGear({ ...base, drop: { ...base.drop, sourceId: 'blood_lord' } }).ok, false); // 유형-출처 불일치
  assert.equal(validateGear({ ...base, drop: { ...base.drop, zoneId: 'harbor' } }).ok, false);
  assert.equal(validateGear({ ...base, drop: { ...base.drop, weight: 0 } }).ok, false);
  assert.equal(validateGear({ ...base, drop: { ...base.drop, weight: 1001 } }).ok, false);
  assert.equal(validateGear({ ...base, drop: { ...base.drop, chancePct: 41 } }).ok, false);
  const leg = GEAR.find(g => g.grade === 'legendary');
  assert.equal(validateGear({ ...leg, drop: { ...leg.drop, sourceType: 'chest', sourceId: 'altar_offering' } }).ok, false);
  assert.equal(validateGear({ ...leg, drop: { ...leg.drop, chancePct: 2 } }).ok, false);
  assert.equal(validateGear({ ...base, extra: 1 }).ok, false);
});
t('catalog counterexamples', () => {
  assert.equal(validateCatalog(GEAR.slice(0, 29)).ok, false);
  assert.equal(validateCatalog([...GEAR.slice(0, 29), GEAR[0]]).ok, false);
  const gradeSwap = GEAR.map(g => g.id === 'gear_rusty_sword' ? { ...g, grade: 'uncommon' } : g);
  assert.equal(validateCatalog(gradeSwap).ok, false);
  const sparse = GEAR.slice(); delete sparse[3];
  assert.equal(validateCatalog(sparse).ok, false);
  assert.equal(validateCatalog('nope').ok, false);
});
t('throwing getter never runs (enumerable + non-enumerable)', () => {
  let calls = 0;
  const evil = { ...GEAR[0] };
  Object.defineProperty(evil, 'nameKo', { enumerable: true, get() { calls++; throw new Error('boom'); } });
  assert.equal(validateGear(evil).ok, false); assert.equal(calls, 0);
  const evil2 = { ...GEAR[0] };
  Object.defineProperty(evil2, 'hidden', { enumerable: false, get() { calls++; throw new Error('boom'); } });
  assert.equal(validateGear(evil2).ok, false); assert.equal(calls, 0);
  const evil3 = { sourceType: 'boss', sourceId: 'blood_lord', zoneId: 'abyss_altar', rng: () => 0.5 };
  Object.defineProperty(evil3, 'playerLevel', { enumerable: true, get() { calls++; throw new Error('boom'); } });
  assert.equal(planDrop(evil3).ok, false); assert.equal(calls, 0);
});
const BOSS = { sourceType: 'boss', sourceId: 'blood_lord', zoneId: 'abyss_altar', playerLevel: 20 };
t('drop table normalization', () => {
  const table = planDropTable(BOSS);
  assert.equal(table.ok, true); assert.equal(table.noDropPct, 0);
  assert.equal(table.entries.length, 4);
  const sum = table.entries.reduce((a, e) => a + e.pct, 0);
  assert.ok(Math.abs(sum - 100) < 0.1, String(sum));
  const normal = planDropTable({ sourceType: 'normal', sourceId: 'wasteland_raider', zoneId: 'blood_wasteland', playerLevel: 20 });
  assert.equal(normal.ok, true); assert.ok(normal.noDropPct > 50);
  assert.equal(planDropTable({ ...BOSS, sourceId: 'constructor' }).ok, false);
  assert.equal(planDropTable({ ...BOSS, playerLevel: 0 }).ok, false);
  assert.equal(planDropTable({ ...BOSS, playerLevel: 1e250 }).ok, false);
});
t('planDrop deterministic + level gate', () => {
  assert.equal(planDrop({ ...BOSS, rng: () => 0 }).gearId, 'gear_azgorath_fang_blade');
  assert.equal(planDrop({ ...BOSS, rng: { next: () => 0.999 } }).gearId, 'gear_dark_salt_crown');
  const low = planDrop({ ...BOSS, playerLevel: 18, rng: () => 0.999 });
  assert.equal(low.ok, true); assert.notEqual(low.gearId, 'gear_dark_salt_crown');
  const none = planDrop({ ...BOSS, playerLevel: 10, rng: () => 0.5 });
  assert.equal(none.ok, false); // 대체 지급 없음
  const noDrop = planDrop({ sourceType: 'normal', sourceId: 'wasteland_raider', zoneId: 'blood_wasteland', playerLevel: 20, rng: () => 0 });
  assert.deepEqual([noDrop.ok, noDrop.dropped, noDrop.gearId], [true, false, null]);
});
t('invalid rng pays nothing', () => {
  for (const bad of [() => 1, () => -0.1, () => NaN, () => Infinity, () => '0.5', () => { throw new Error('x'); }]) {
    const r = planDrop({ ...BOSS, rng: bad });
    assert.equal(r.ok, false); assert.equal(r.gearId, undefined);
  }
  assert.equal(planDrop({ ...BOSS, rng: 0.5 }).ok, false);
  assert.equal(planDrop({ ...BOSS }).ok, false);
  let calls = 0;
  const evilRng = {};
  Object.defineProperty(evilRng, 'next', { enumerable: true, get() { calls++; return () => 0.5; } });
  assert.equal(planDrop({ ...BOSS, rng: evilRng }).ok, false); assert.equal(calls, 0);
});
t('claim idempotency: duplicate receipt, rng not called', () => {
  let calls = 0;
  const rng = () => { calls++; return 0; };
  const first = planDropClaim({ ...BOSS, receiptId: 'drop-1', claimedReceiptIds: [], rng });
  assert.equal(first.ok, true); assert.equal(first.duplicate, false);
  assert.equal(first.gearId, 'gear_azgorath_fang_blade'); assert.equal(calls, 1);
  assert.deepEqual([...first.saveAtomically], ['receiptId', 'gearId']);
  const dup = planDropClaim({ ...BOSS, receiptId: 'drop-1', claimedReceiptIds: ['drop-1'], rng });
  assert.deepEqual([dup.ok, dup.duplicate, dup.dropped, dup.gearId], [true, true, false, null]);
  assert.equal(calls, 1); // 중복 시 rng 미호출
  assert.equal(planDropClaim({ ...BOSS, receiptId: '', claimedReceiptIds: [], rng }).ok, false);
  assert.equal(planDropClaim({ ...BOSS, receiptId: 'x', claimedReceiptIds: ['a', 'a'], rng }).ok, false);
  assert.equal(planDropClaim({ ...BOSS, receiptId: 'x', claimedReceiptIds: [123], rng }).ok, false);
  const sparse = []; sparse.length = 2;
  assert.equal(planDropClaim({ ...BOSS, receiptId: 'x', claimedReceiptIds: sparse, rng }).ok, false);
  assert.equal(calls, 1);
});
console.log(`BBB6 act1_gear_drop_v48 QA: ${n} pass, 0 fail`);
