import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  VERSION, RARITIES, JOBS, EQUIPMENT_SLOTS, AFFIXES, WEAPON_TYPE_JOBS, WEAPON_TYPE_DEFS,
  getRarity, normalizeSeed, rollAffixes, canEquip, aggregateAffixStats, validateAffixes, affixPoolFor, affixValueRange,
} from '../modules/item_affix_generator_v1.js';

const staff = { id: 'staff_1', slot: 'weapon', weaponType: 'staff', rarity: 'rare', level: 20, classes: ['mage'], stats: { intelligence: 15 } };

test('희귀도 4단/결정론/전 슬롯×직업 롤', () => {
  assert.equal(VERSION, 1);
  assert.deepEqual(RARITIES.map((r) => [r.id, r.affixCount]), [['common', 0], ['fine', 1], ['rare', 2], ['legendary', 3]]);
  assert.equal(getRarity('constructor'), null);
  const req = { seed: 12345, rarity: 'legendary', slot: 'armor', level: 35, job: 'warrior' };
  assert.deepEqual(rollAffixes(req), rollAffixes({ ...req }));
  assert.equal(normalizeSeed('dark-salt').seed, normalizeSeed('dark-salt').seed);
  let count = 0;
  for (const slot of EQUIPMENT_SLOTS) for (const job of JOBS) for (const rarity of RARITIES) {
    const r = rollAffixes({ seed: 777, rarity: rarity.id, slot, level: 50, job });
    assert.equal(r.ok, true, `${slot}/${job}/${rarity.id}`);
    count += 1;
    assert.equal(new Set(r.affixes.map((a) => a.id)).size, r.affixes.length);
    const agg = aggregateAffixStats(r.affixes, { level: 50, rarity: rarity.id, slot, job });
    assert.equal(agg.ok, true);
    assert.deepEqual(agg.stats, r.stats);
  }
  assert.equal(count, 192); // 12슬롯×4직업×4희귀도
});

test('DOT 반례: constructor TypeError 없이 거부, shield→weapon 차단', () => {
  assert.equal(canEquip({ ...staff, weaponType: 'constructor' }, 'mage', 50).reason, 'UNKNOWN_WEAPON_TYPE');
  assert.equal(canEquip({ ...staff, weaponType: '__proto__' }, 'mage', 50).reason, 'UNKNOWN_WEAPON_TYPE');
  assert.equal(canEquip({ ...staff, weaponType: 'toString' }, 'mage', 50).reason, 'UNKNOWN_WEAPON_TYPE');
  const shield = { id: 'shield_1', slot: 'offhand', weaponType: 'shield', rarity: 'rare', level: 10, classes: ['warrior'], stats: { defense: 10 } };
  assert.equal(canEquip(shield, 'warrior', 50).ok, true);
  assert.equal(canEquip({ ...shield, slot: 'weapon' }, 'warrior', 50).reason, 'WEAPON_TYPE_SLOT_MISMATCH');
  assert.equal(WEAPON_TYPE_DEFS.shield.slot, 'offhand');
  assert.equal(Object.keys(WEAPON_TYPE_JOBS).length, 11);
});

test('canEquip: 정본 item+job+level 필수, staff는 equipped와 동일 판정', () => {
  assert.equal(canEquip(staff, 'mage', 50).ok, true);
  assert.equal(canEquip(staff, 'warrior', 50).reason, 'CLASS_RESTRICTED');
  assert.equal(canEquip(staff, 'mage').reason, 'LEVEL_REQUIRED');
  assert.equal(canEquip(staff, 'mage', 19).reason, 'LEVEL_TOO_LOW');
  assert.equal(canEquip({ slot: 'weapon', weaponType: 'staff' }, 'mage', 50).reason, 'INVALID_ITEM_ID');
  assert.equal(canEquip({ ...staff, rarity: undefined }, 'mage', 50).reason, 'INVALID_RARITY');
  assert.equal(canEquip({ ...staff, weaponType: undefined }, 'mage', 50).reason, 'WEAPON_TYPE_REQUIRED');
  assert.equal(canEquip({ ...staff, stats: { attack: 10000 } }, 'mage', 50).reason, 'STAT_OUT_OF_RANGE');
  assert.equal(canEquip({ id: 'ring_1', slot: 'ring', rarity: 'fine', level: 5, stats: {} }, 'rogue', 50).ok, true);
});

test('DOT 반례: sharp attack=10000 집계 차단, 문맥 필수, 중복 차단', () => {
  const sharp = { id: 'sharp', nameKo: '예리한', stat: 'attack', value: 10000 };
  assert.equal(aggregateAffixStats([sharp]).reason, 'AFFIX_CONTEXT_REQUIRED');
  const r = aggregateAffixStats([sharp], { level: 50, rarity: 'legendary', slot: 'weapon', job: 'warrior' });
  assert.equal(r.reason, 'INVALID_AFFIX_VALUE');
  assert.ok(r.details.max < 100);
  const range = affixValueRange('sharp', 50, 'legendary');
  assert.equal(aggregateAffixStats([{ ...sharp, value: range.max }], { level: 50, rarity: 'legendary', slot: 'weapon' }).ok, true);
  assert.equal(aggregateAffixStats([{ ...sharp, value: range.min - 1 }], { level: 50, rarity: 'legendary', slot: 'weapon' }).reason, 'INVALID_AFFIX_VALUE');
  const okSharp = { ...sharp, value: range.max };
  assert.equal(validateAffixes([okSharp, okSharp], { level: 50, rarity: 'legendary', slot: 'weapon' }).reason, 'DUPLICATE_AFFIX');
  assert.equal(validateAffixes([{ ...okSharp, value: 33 }], { level: 50, rarity: 'common', slot: 'weapon' }).reason, 'AFFIX_COUNT_EXCEEDS_RARITY');
  assert.equal(validateAffixes([{ id: 'constructor', nameKo: 'x', stat: 'attack', value: 1 }], { level: 50, rarity: 'rare', slot: 'weapon' }).reason, 'UNKNOWN_AFFIX');
  assert.equal(validateAffixes([{ id: 'wise', nameKo: '지혜로운', stat: 'intelligence', value: 30 }], { level: 50, rarity: 'legendary', slot: 'weapon', job: 'warrior' }).reason, 'AFFIX_JOB_MISMATCH');
});

test('거부/풀/불변성/순수성', () => {
  const base = { seed: 1, rarity: 'rare', slot: 'weapon', level: 10 };
  assert.equal(rollAffixes({ ...base, slot: 'lantern' }).reason, 'LANTERN_NOT_EQUIPMENT');
  assert.equal(rollAffixes({ ...base, rarity: 'constructor' }).reason, 'INVALID_RARITY');
  assert.equal(rollAffixes({ ...base, level: 51 }).reason, 'INVALID_LEVEL');
  assert.equal(affixPoolFor('armor', 'mage').ok, true);
  assert.equal(affixPoolFor('constructor').reason, 'UNKNOWN_SLOT');
  const req = { seed: 9, rarity: 'rare', slot: 'boots', level: 15, job: 'ranger' };
  const r = rollAffixes(req);
  assert.equal(Object.isFrozen(req), false);
  assert.ok(Object.isFrozen(r.affixes));
  const src = readFileSync(new URL('../modules/item_affix_generator_v1.js', import.meta.url), 'utf8');
  assert.ok(!/Math\.random|Date\.|new Date|document\.|window\.|localStorage|fetch\(/.test(src));
  assert.ok(AFFIXES.length === 10);
});
