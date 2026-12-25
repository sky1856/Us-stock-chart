import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  VERSION, RARITIES, AURA_ELEMENTS, UNIQUE_ITEMS, STAT_KEYS, SLOTS,
  listRarities, getRarity, listAuraElements, getAuraElement,
  validateRarityAura, auraTagFor, listUniqueItems, getUniqueItem,
  validateItemDefinition, createUniqueInstance,
  validateUniqueLoadout, summarizeUniqueLoadout,
} from '../modules/unique_items_8pack_v1.js';

const OWNER = 'hero_1';
const make = (itemId, over = {}) => createUniqueInstance({
  itemId, instanceId: `${itemId}_inst`, ownerId: OWNER, characterLevel: 50, ...over,
});

test('six rarity tiers in order, frozen, prototype-safe lookup', () => {
  assert.equal(VERSION, 1);
  assert.deepEqual(RARITIES.map((r) => [r.id, r.name, r.tier]), [
    ['common', '일반', 1], ['advanced', '고급', 2], ['rare', '희귀', 3],
    ['legendary', '전설', 4], ['unique', '유니크', 5], ['heirloom', '유품', 6],
  ]);
  assert.equal(listRarities(), RARITIES);
  assert.ok(Object.isFrozen(RARITIES) && RARITIES.every((r) => Object.isFrozen(r)));
  assert.equal(getRarity('legendary').aura, 'required');
  assert.equal(getRarity('unique').uniqueEffect, 'required');
  assert.equal(getRarity('heirloom').uniqueEffect, 'required');
  for (const bad of ['constructor', '__proto__', 'mythic', '', null, 4]) {
    assert.equal(getRarity(bad), null, String(bad));
  }
});

test('legendary aura: exactly one of flame/frost/lightning/holy', () => {
  assert.deepEqual(AURA_ELEMENTS.map((e) => [e.id, e.name, e.auraTag]), [
    ['flame', '화염', 'aura_flame'], ['frost', '냉기', 'aura_frost'],
    ['lightning', '번개', 'aura_lightning'], ['holy', '신성', 'aura_holy'],
  ]);
  assert.equal(listAuraElements(), AURA_ELEMENTS);
  assert.ok(Object.isFrozen(AURA_ELEMENTS));
  for (const element of AURA_ELEMENTS) {
    const result = validateRarityAura('legendary', element.id);
    assert.equal(result.ok, true);
    assert.equal(result.auraTag, element.auraTag);
    assert.equal(auraTagFor('legendary', element.id).auraTag, element.auraTag);
  }
  // Legendary without (or with a bogus) element fails closed.
  for (const bad of [null, undefined, 'shadow', 'constructor', 1]) {
    assert.equal(validateRarityAura('legendary', bad).error.code, 'AURA_REQUIRED', String(bad));
  }
  // Every other tier forbids an aura, unique/heirloom included.
  for (const rarityId of ['common', 'advanced', 'rare', 'unique', 'heirloom']) {
    assert.equal(validateRarityAura(rarityId, null).ok, true);
    assert.equal(validateRarityAura(rarityId, 'flame').error.code, 'AURA_FORBIDDEN');
  }
  assert.equal(validateRarityAura('mythic', null).error.code, 'UNKNOWN_RARITY');
  assert.equal(getAuraElement('constructor'), null);
});

test('eight named uniques with distinct effects and valid definitions', () => {
  assert.deepEqual(UNIQUE_ITEMS.map((item) => item.name), [
    '잿빛 송곳니 반지', '거인의 광석 허리띠', '늪의 흑기사 망토',
    '잿빛 사령관의 투구', '여명의 화덕 대검', '서리달 별지팡이',
    '바람 찢는 장화', '꺼지지 않는 성심 목걸이',
  ]);
  assert.equal(listUniqueItems(), UNIQUE_ITEMS);
  assert.ok(Object.isFrozen(UNIQUE_ITEMS));
  assert.equal(new Set(UNIQUE_ITEMS.map((i) => i.id)).size, 8);
  assert.equal(new Set(UNIQUE_ITEMS.map((i) => i.uniqueEffect.id)).size, 8);
  for (const item of UNIQUE_ITEMS) {
    assert.ok(SLOTS.includes(item.slot), item.id);
    assert.deepEqual(Object.keys(item.baseStats).sort(), [...STAT_KEYS].sort());
    const definition = {
      id: item.id, name: item.name, slot: item.slot, rarityId: 'unique',
      auraElementId: null, requiredLevel: item.requiredLevel,
      baseStats: item.baseStats, uniqueEffect: item.uniqueEffect,
    };
    assert.equal(validateItemDefinition(definition).ok, true, item.id);
    assert.equal(getUniqueItem(item.id), item);
  }
  assert.equal(getUniqueItem('constructor'), null);
  assert.equal(getUniqueItem('dragon_sword'), null);
});

test('validateItemDefinition enforces tier rules fail-closed', () => {
  const base = {
    id: 'test_blade', name: '시험 검', slot: 'weapon', rarityId: 'rare',
    auraElementId: null, requiredLevel: 10,
    baseStats: { attack: 10, defense: 0, hp: 0, mp: 0, critChancePct: 0, moveSpeedPct: 0 },
    uniqueEffect: null,
  };
  assert.equal(validateItemDefinition(base).ok, true);
  assert.equal(validateItemDefinition({ ...base, rarityId: 'legendary' }).error.code, 'AURA_REQUIRED');
  assert.equal(
    validateItemDefinition({ ...base, rarityId: 'legendary', auraElementId: 'holy' }).auraTag,
    'aura_holy');
  assert.equal(validateItemDefinition({ ...base, auraElementId: 'flame' }).error.code, 'AURA_FORBIDDEN');
  assert.equal(validateItemDefinition({ ...base, rarityId: 'unique' }).ok, false,
    'unique without an effect is invalid');
  assert.equal(validateItemDefinition({ ...base, rarityId: 'heirloom' }).ok, false);
  const effect = UNIQUE_ITEMS[0].uniqueEffect;
  assert.equal(validateItemDefinition({ ...base, uniqueEffect: effect }).ok, false,
    'rare cannot carry a unique effect');
  for (const bad of [
    null, {}, { ...base, extra: 1 }, { ...base, slot: 'shield' },
    { ...base, requiredLevel: 51 }, { ...base, requiredLevel: 0 },
    { ...base, baseStats: { ...base.baseStats, attack: -1 } },
    { ...base, baseStats: { attack: 1 } },
    { ...base, rarityId: 'constructor' },
  ]) {
    assert.equal(validateItemDefinition(bad).ok, false, JSON.stringify(bad));
  }
});

test('createUniqueInstance: owner-bound, level-gated, fail-closed', () => {
  const created = make('ash_fang_ring');
  assert.equal(created.ok, true);
  assert.deepEqual(created.instance, {
    instanceId: 'ash_fang_ring_inst', itemId: 'ash_fang_ring',
    rarityId: 'unique', slot: 'ring', ownerId: OWNER,
  });
  assert.ok(Object.isFrozen(created.instance));
  assert.equal(make('undying_sacred_heart_amulet', { characterLevel: 23 }).error.code, 'LEVEL_TOO_LOW');
  assert.equal(make('undying_sacred_heart_amulet', { characterLevel: 24 }).ok, true);
  for (const bad of [
    { itemId: 'nope', instanceId: 'x1', ownerId: OWNER, characterLevel: 50 },
    { itemId: 'constructor', instanceId: 'x1', ownerId: OWNER, characterLevel: 50 },
    { itemId: 'ash_fang_ring', instanceId: 'Bad Id!', ownerId: OWNER, characterLevel: 50 },
    { itemId: 'ash_fang_ring', instanceId: 'x1', ownerId: 'Bad Owner!', characterLevel: 50 },
    { itemId: 'ash_fang_ring', instanceId: 'x1', ownerId: OWNER, characterLevel: 51 },
    { itemId: 'ash_fang_ring', instanceId: 'x1', ownerId: OWNER },
    null,
  ]) {
    assert.equal(createUniqueInstance(bad).ok, false, JSON.stringify(bad));
  }
});

test('loadout: one of each unique, slot limits, single owner', () => {
  const seven = UNIQUE_ITEMS
    .filter((item) => item.id !== 'frostmoon_star_staff')
    .map((item) => make(item.id).instance);
  assert.equal(validateUniqueLoadout(seven).ok, true);
  assert.equal(validateUniqueLoadout([]).count, 0);

  // Both weapons at once conflict on the single weapon slot.
  const bothWeapons = [
    make('dawn_hearth_greatsword').instance,
    make('frostmoon_star_staff').instance,
  ];
  assert.equal(validateUniqueLoadout(bothWeapons).error.code, 'SLOT_CONFLICT');

  const ring = make('ash_fang_ring').instance;
  assert.equal(
    validateUniqueLoadout([ring, { ...ring, instanceId: 'ring_copy' }]).error.code,
    'DUPLICATE_UNIQUE');
  assert.equal(
    validateUniqueLoadout([ring, { ...make('giant_ore_belt').instance, instanceId: ring.instanceId }])
      .error.code, 'DUPLICATE_INSTANCE');
  assert.equal(
    validateUniqueLoadout([ring, make('giant_ore_belt', { ownerId: 'other_hero' }).instance])
      .error.code, 'OWNER_MISMATCH');
  for (const bad of [
    null, 'x', [{ ...ring, slot: 'helm' }], [{ ...ring, rarityId: 'legendary' }],
    [{ ...ring, itemId: 'constructor' }], [{ ...ring, extra: 1 }],
  ]) {
    assert.equal(validateUniqueLoadout(bad).ok, false, JSON.stringify(bad));
  }
});

test('summarize: deterministic totals and effects regardless of order', () => {
  const loadout = ['ash_fang_ring', 'giant_ore_belt', 'wind_tearing_boots']
    .map((id) => make(id).instance);
  const summary = summarizeUniqueLoadout(loadout);
  assert.equal(summary.ok, true);
  assert.equal(summary.count, 3);
  assert.deepEqual(summary.totals, {
    attack: 4, defense: 16, hp: 140, mp: 0, critChancePct: 10, moveSpeedPct: 12,
  });
  assert.deepEqual(summary.effects.map((e) => e.effectId),
    ['ash_bleed', 'giant_stance', 'wind_dash']);
  assert.deepEqual(summarizeUniqueLoadout([...loadout].reverse()), summary);
  assert.equal(summarizeUniqueLoadout([loadout[0], loadout[0]]).ok, false);
});

test('purity: no randomness/clock/browser/IO tokens, no imports', () => {
  const source = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '..', 'modules', 'unique_items_8pack_v1.js'),
    'utf8');
  for (const pattern of [
    /Math\s*\.\s*random/, /\bDate\b/, /\bdocument\b/, /\bwindow\b/,
    /\blocalStorage\b/, /\bfetch\s*\(/, /\bsetTimeout\b/, /\beval\s*\(/,
    /^\s*import\s/m, /\brequire\s*\(/, /\bprocess\b/,
  ]) {
    assert.equal(pattern.test(source), false, `matches forbidden ${pattern}`);
  }
});
