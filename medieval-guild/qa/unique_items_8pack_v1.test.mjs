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
  SHARED_SCHEMA, mapRarityTo749, mapRarityFrom749,
  convertStatsTo749, convertStatsFrom749,
  validateAcquisitionUids, toSharedItemInstance, validateSharedItemInstance,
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

test('shared schema: #751 six tiers vs #749 four tiers, no coercion', () => {
  assert.ok(Object.isFrozen(SHARED_SCHEMA));
  assert.deepEqual(
    ['common', 'advanced', 'rare', 'legendary'].map((r) => mapRarityTo749(r).rarity749),
    ['common', 'fine', 'rare', 'legendary']);
  // Counterexample: unique/heirloom must not collapse into legendary.
  for (const rarityId of ['unique', 'heirloom']) {
    const mapped = mapRarityTo749(rarityId);
    assert.equal(mapped.ok, true);
    assert.equal(mapped.rarity749, null);
    assert.equal(mapped.requiresHostExtension, true);
  }
  assert.equal(mapRarityTo749('heirloom').isHeirloom, true);
  assert.equal(mapRarityTo749('unique').isHeirloom, false);
  assert.equal(mapRarityFrom749('fine').rarityId, 'advanced');
  for (const bad of ['magic', 'epic', 'unique', 'constructor', null]) {
    assert.equal(mapRarityFrom749(bad).ok, false, String(bad));
  }
  assert.equal(mapRarityTo749('fine').ok, false, '#749 name is not canonical here');
});

test('shared schema: stat units convert exactly or fail closed', () => {
  const ring = getUniqueItem('ash_fang_ring');
  const converted = convertStatsTo749(ring.baseStats);
  assert.deepEqual(converted.stats, {
    attack: 4, defense: 0, hp: 20, mp: 0, critBp: 800, speed: 0,
  });
  assert.deepEqual(convertStatsFrom749(converted.stats).baseStats, ring.baseStats);
  const boots = convertStatsTo749(getUniqueItem('wind_tearing_boots').baseStats);
  assert.equal(boots.stats.speed, 12, '1 speed point = 1 moveSpeedPct, no rescaling');
  // Counterexamples: lossy critBp, #749-only stat, float, missing key.
  assert.equal(convertStatsFrom749({ ...converted.stats, critBp: 850 }).error.code,
    'LOSSY_CONVERSION');
  assert.equal(convertStatsFrom749({ ...converted.stats, strength: 3 }).ok, false);
  assert.equal(convertStatsTo749({ ...ring.baseStats, attack: 1.5 }).ok, false);
  assert.equal(convertStatsTo749({ attack: 1 }).ok, false);
  assert.equal(convertStatsFrom749({ ...converted.stats, critBp: -100 }).ok, false);
});

test('shared schema: slots and acquisition UID contract', () => {
  assert.deepEqual(SHARED_SCHEMA.slotTo749.ring, ['ring1', 'ring2']);
  assert.deepEqual(SHARED_SCHEMA.slots749Only,
    ['armor', 'gloves', 'offhand', 'potion_hp', 'potion_mp']);
  const ring = make('ash_fang_ring').instance;
  // Ring needs an explicit ring1/ring2 choice; wrong slot fails closed.
  assert.equal(toSharedItemInstance(ring).error.code, 'SLOT_AMBIGUOUS');
  assert.equal(toSharedItemInstance(ring, 'amulet').error.code, 'SLOT_MISMATCH');
  const shared = toSharedItemInstance(ring, 'ring2');
  assert.equal(shared.ok, true);
  assert.equal(shared.item.id, ring.instanceId, 'acquisition UID becomes shared item id');
  assert.equal(shared.item.catalogId, 'ash_fang_ring');
  assert.equal(shared.item.slot, 'ring');
  assert.equal(shared.item.equippedSlot, 'ring2');
  assert.equal(shared.item.rarity, 'unique');
  assert.equal(shared.item.rarity749, null);
  assert.equal(shared.item.requiresHostExtension, true);
  assert.equal(validateSharedItemInstance(shared.item).ok, true);
  // Counterexamples: rarity coerced to legendary, tampered stats, extra key.
  assert.equal(validateSharedItemInstance(
    { ...shared.item, rarity: 'legendary', rarity749: 'legendary' }).error.code,
  'RARITY_COERCION');
  assert.equal(validateSharedItemInstance(
    { ...shared.item, stats: { ...shared.item.stats, critBp: 900 } }).error.code,
  'STAT_MISMATCH');
  assert.equal(validateSharedItemInstance({ ...shared.item, extra: 1 }).ok, false);
  // UID counterexamples: reuse, catalog-id collision, malformed.
  assert.equal(validateAcquisitionUids(['uid_1', 'uid_2']).ok, true);
  assert.equal(validateAcquisitionUids(['uid_1', 'uid_1']).error.code, 'DUPLICATE_UID');
  assert.equal(validateAcquisitionUids(['ash_fang_ring']).error.code, 'INVALID_UID');
  assert.equal(validateAcquisitionUids(['Bad UID!']).ok, false);
  assert.equal(toSharedItemInstance(
    make('ash_fang_ring', { instanceId: 'ash_fang_ring' }).instance, 'ring1').error.code,
  'INVALID_UID');
  // Non-ring slot resolves without an explicit equippedSlot.
  const belt = toSharedItemInstance(make('giant_ore_belt').instance);
  assert.equal(belt.item.equippedSlot, 'belt');
  assert.equal(validateSharedItemInstance(belt.item).ok, true);
});
