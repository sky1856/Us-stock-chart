// unique_items_8pack_v1 — six-tier rarity, legendary aura elements, and
// the eight named unique items. Pure logic only.
//
// Contract:
// - Deterministic: same inputs, deep-equal outputs. No randomness, no
//   clock reads, no browser globals, no I/O, no imports.
// - Fail-closed: unknown rarity/element/item ids (including prototype
//   keys such as "constructor"), malformed definitions, duplicate
//   uniques, and slot conflicts return { ok:false, error:{code,message} }.
// - Six rarity tiers, in order: 일반(common) · 고급(advanced) ·
//   희귀(rare) · 전설(legendary) · 유니크(unique) · 유품(heirloom).
// - Legendary is the only tier that carries an elemental aura, and it
//   must carry exactly one of the four: 화염(flame) · 냉기(frost) ·
//   번개(lightning) · 신성(holy). Every other tier must have no aura:
//   unique/heirloom items express their identity through a named unique
//   effect instead, so an aura tag on them is a definition error.
// - The eight uniques are fixed catalog entries (one per owner loadout,
//   owner-bound instances). This module validates rarity/aura/effect
//   definitions and unique loadouts; the host equip/bag system remains
//   authoritative for actually equipping, trading, or destroying items.

export const VERSION = 1;

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasExactKeys(value, keys) {
  const actual = Object.keys(value);
  if (actual.length !== keys.length) return false;
  return keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}

function isIntIn(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function fail(code, message) {
  return deepFreeze({ ok: false, error: { code, message } });
}

function succeed(fields) {
  return deepFreeze({ ok: true, ...fields });
}

// ---------------------------------------------------------------------------
// Six rarity tiers
// affixSlots: rolled-affix budget the host generator may use per tier.
// aura: 'required' (legendary only), 'forbidden' (every other tier).
// uniqueEffect: 'required' (unique/heirloom), 'forbidden' (the rest).
// ---------------------------------------------------------------------------

export const RARITIES = deepFreeze([
  { id: 'common', name: '일반', tier: 1, affixSlots: 0, aura: 'forbidden', uniqueEffect: 'forbidden' },
  { id: 'advanced', name: '고급', tier: 2, affixSlots: 1, aura: 'forbidden', uniqueEffect: 'forbidden' },
  { id: 'rare', name: '희귀', tier: 3, affixSlots: 2, aura: 'forbidden', uniqueEffect: 'forbidden' },
  { id: 'legendary', name: '전설', tier: 4, affixSlots: 3, aura: 'required', uniqueEffect: 'forbidden' },
  { id: 'unique', name: '유니크', tier: 5, affixSlots: 0, aura: 'forbidden', uniqueEffect: 'required' },
  { id: 'heirloom', name: '유품', tier: 6, affixSlots: 0, aura: 'forbidden', uniqueEffect: 'required' },
]);

const RARITY_BY_ID = new Map(RARITIES.map((rarity) => [rarity.id, rarity]));

export function listRarities() {
  return RARITIES;
}

export function getRarity(rarityId) {
  if (typeof rarityId !== 'string') return null;
  return RARITY_BY_ID.get(rarityId) ?? null;
}

// ---------------------------------------------------------------------------
// Legendary aura elements (전설 4속성 오라 태그)
// auraTag is the stable tag the renderer/host keys glow and particles on.
// procPct/procPower are the deterministic on-hit aura budget per element.
// ---------------------------------------------------------------------------

export const AURA_ELEMENTS = deepFreeze([
  {
    id: 'flame', name: '화염', auraTag: 'aura_flame', colorHex: '#ff7a33',
    procPct: 20, procPower: 12, resistPct: 15,
  },
  {
    id: 'frost', name: '냉기', auraTag: 'aura_frost', colorHex: '#7fd4ff',
    procPct: 20, procPower: 8, resistPct: 15,
  },
  {
    id: 'lightning', name: '번개', auraTag: 'aura_lightning', colorHex: '#ffe45e',
    procPct: 15, procPower: 16, resistPct: 15,
  },
  {
    id: 'holy', name: '신성', auraTag: 'aura_holy', colorHex: '#fff3c4',
    procPct: 15, procPower: 10, resistPct: 20,
  },
]);

const AURA_BY_ID = new Map(AURA_ELEMENTS.map((element) => [element.id, element]));

export function listAuraElements() {
  return AURA_ELEMENTS;
}

export function getAuraElement(elementId) {
  if (typeof elementId !== 'string') return null;
  return AURA_BY_ID.get(elementId) ?? null;
}

// Validates one rarity/aura pairing. Legendary requires exactly one of
// the four elements; every other tier forbids an aura entirely.
export function validateRarityAura(rarityId, auraElementId) {
  const rarity = getRarity(rarityId);
  if (!rarity) return fail('UNKNOWN_RARITY', `unknown rarity: ${String(rarityId)}`);
  if (rarity.aura === 'required') {
    const element = getAuraElement(auraElementId);
    if (!element) {
      return fail('AURA_REQUIRED',
        'legendary items must carry exactly one aura element (flame/frost/lightning/holy)');
    }
    return succeed({ rarityId, auraElementId, auraTag: element.auraTag });
  }
  if (auraElementId !== null && auraElementId !== undefined) {
    return fail('AURA_FORBIDDEN', `${rarityId} items cannot carry an elemental aura`);
  }
  return succeed({ rarityId, auraElementId: null, auraTag: null });
}

export function auraTagFor(rarityId, auraElementId) {
  const check = validateRarityAura(rarityId, auraElementId);
  if (!check.ok) return check;
  return succeed({ auraTag: check.auraTag });
}

// ---------------------------------------------------------------------------
// The eight unique items (유니크 8종)
// baseStats keys are a fixed set; uniqueEffect.params are integers so the
// host can apply them without floating-point drift.
// ---------------------------------------------------------------------------

export const STAT_KEYS = deepFreeze([
  'attack', 'defense', 'hp', 'mp', 'critChancePct', 'moveSpeedPct',
]);

export const SLOTS = deepFreeze([
  'weapon', 'helm', 'cloak', 'belt', 'boots', 'ring', 'amulet',
]);

// How many items of one slot a loadout may hold at once.
export const SLOT_LIMITS = deepFreeze({
  weapon: 1, helm: 1, cloak: 1, belt: 1, boots: 1, ring: 2, amulet: 1,
});

export const EFFECT_TRIGGERS = deepFreeze([
  'passive', 'on_crit', 'on_hit', 'on_cast', 'on_dash',
  'on_hit_taken', 'party_aura', 'on_fatal_blow',
]);

function stats(attack, defense, hp, mp, critChancePct, moveSpeedPct) {
  return { attack, defense, hp, mp, critChancePct, moveSpeedPct };
}

export const UNIQUE_ITEMS = deepFreeze([
  {
    id: 'ash_fang_ring', name: '잿빛 송곳니 반지', slot: 'ring',
    weaponType: null, requiredLevel: 14,
    baseStats: stats(4, 0, 20, 0, 8, 0),
    uniqueEffect: {
      id: 'ash_bleed', name: '잿빛 출혈', trigger: 'on_crit',
      description: '치명타 시 출혈 중첩을 쌓아 지속 피해를 입힌다.',
      params: { bleedStacksPerCrit: 1, maxBleedStacks: 5, bleedDamagePerStack: 6, bleedDurationSec: 6 },
    },
  },
  {
    id: 'giant_ore_belt', name: '거인의 광석 허리띠', slot: 'belt',
    weaponType: null, requiredLevel: 16,
    baseStats: stats(0, 10, 90, 0, 0, 0),
    uniqueEffect: {
      id: 'giant_stance', name: '거인의 자세', trigger: 'passive',
      description: '소지 무게 한도와 넉백 저항이 크게 오른다.',
      params: { carryBonusKg: 40, knockbackResistPct: 60 },
    },
  },
  {
    id: 'swamp_black_knight_cloak', name: '늪의 흑기사 망토', slot: 'cloak',
    weaponType: null, requiredLevel: 18,
    baseStats: stats(0, 8, 50, 20, 0, 3),
    uniqueEffect: {
      id: 'swamp_ward', name: '늪의 가호', trigger: 'on_hit_taken',
      description: '독 저항이 오르고, 체력이 낮을수록 받는 피해가 줄어든다.',
      params: { poisonResistPct: 50, lowHpThresholdPct: 35, lowHpDamageReductionPct: 20 },
    },
  },
  {
    id: 'ash_commander_helm', name: '잿빛 사령관의 투구', slot: 'helm',
    weaponType: null, requiredLevel: 20,
    baseStats: stats(3, 12, 60, 10, 2, 0),
    uniqueEffect: {
      id: 'ash_command', name: '잿빛 지휘', trigger: 'party_aura',
      description: '동료 전체의 공격력과 방어력이 오른다.',
      params: { companionAttackPct: 8, companionDefensePct: 8, auraRadiusM: 12 },
    },
  },
  {
    id: 'dawn_hearth_greatsword', name: '여명의 화덕 대검', slot: 'weapon',
    weaponType: 'greatsword', requiredLevel: 22,
    baseStats: stats(46, 2, 40, 0, 5, 0),
    uniqueEffect: {
      id: 'hearth_ignite', name: '화덕 점화', trigger: 'on_hit',
      description: '타격 시 확률로 적을 점화하고, 점화 중인 적에게 추가 피해를 입힌다.',
      params: { igniteChancePct: 25, igniteDamagePerSec: 14, igniteDurationSec: 4, bonusVsIgnitedPct: 15 },
    },
  },
  {
    id: 'frostmoon_star_staff', name: '서리달 별지팡이', slot: 'weapon',
    weaponType: 'staff', requiredLevel: 22,
    baseStats: stats(38, 0, 20, 80, 6, 0),
    uniqueEffect: {
      id: 'frostmoon_chill', name: '서리달 냉기', trigger: 'on_cast',
      description: '주문 적중 시 적을 둔화시키고 마나를 회복한다.',
      params: { slowPct: 30, slowDurationSec: 3, mpRestoreOnCast: 4 },
    },
  },
  {
    id: 'wind_tearing_boots', name: '바람 찢는 장화', slot: 'boots',
    weaponType: null, requiredLevel: 15,
    baseStats: stats(0, 6, 30, 0, 2, 12),
    uniqueEffect: {
      id: 'wind_dash', name: '바람 대시', trigger: 'on_dash',
      description: '대시 재사용 대기시간이 줄고 대시 직후 이동 속도가 오른다.',
      params: { dashCooldownReductionPct: 35, postDashMoveSpeedPct: 20, postDashDurationSec: 2 },
    },
  },
  {
    id: 'undying_sacred_heart_amulet', name: '꺼지지 않는 성심 목걸이', slot: 'amulet',
    weaponType: null, requiredLevel: 24,
    baseStats: stats(2, 4, 70, 40, 0, 0),
    uniqueEffect: {
      id: 'undying_flame', name: '꺼지지 않는 불꽃', trigger: 'on_fatal_blow',
      description: '치명적인 피해를 받으면 휴식당 한 번 체력을 남기고 버티며 등불 반경이 넓어진다.',
      params: { surviveHpPct: 25, usesPerRest: 1, lanternRadiusBonusM: 6 },
    },
  },
]);

const UNIQUE_BY_ID = new Map(UNIQUE_ITEMS.map((item) => [item.id, item]));

export function listUniqueItems() {
  return UNIQUE_ITEMS;
}

export function getUniqueItem(itemId) {
  if (typeof itemId !== 'string') return null;
  return UNIQUE_BY_ID.get(itemId) ?? null;
}

// ---------------------------------------------------------------------------
// Item definition validation (any rarity)
// definition: { id, name, slot, rarityId, auraElementId, requiredLevel,
//               baseStats, uniqueEffect } — exact keys, fail-closed.
// uniqueEffect is an effect object or null, per the tier rule above.
// ---------------------------------------------------------------------------

const ID_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;
const INSTANCE_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const OWNER_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

function effectProblem(effect) {
  if (!isPlainObject(effect)
    || !hasExactKeys(effect, ['id', 'name', 'trigger', 'description', 'params'])) {
    return 'uniqueEffect must have exactly id, name, trigger, description, params';
  }
  if (typeof effect.id !== 'string' || !ID_PATTERN.test(effect.id)) return 'invalid effect id';
  if (typeof effect.name !== 'string' || effect.name.trim().length < 1) return 'invalid effect name';
  if (!EFFECT_TRIGGERS.includes(effect.trigger)) return 'unknown effect trigger';
  if (typeof effect.description !== 'string' || effect.description.trim().length < 1) {
    return 'invalid effect description';
  }
  if (!isPlainObject(effect.params) || Object.keys(effect.params).length < 1) {
    return 'effect params must be a non-empty plain object';
  }
  for (const [key, value] of Object.entries(effect.params)) {
    if (!/^[a-z][a-zA-Z0-9]{0,47}$/.test(key)) return `invalid effect param name: ${key}`;
    if (!isIntIn(value, 0, 999999)) return `effect param must be a non-negative integer: ${key}`;
  }
  return null;
}

export function validateItemDefinition(definition) {
  if (!isPlainObject(definition) || !hasExactKeys(definition, [
    'id', 'name', 'slot', 'rarityId', 'auraElementId', 'requiredLevel',
    'baseStats', 'uniqueEffect',
  ])) {
    return fail('INVALID_DEFINITION',
      'definition must have exactly id, name, slot, rarityId, auraElementId, '
      + 'requiredLevel, baseStats, uniqueEffect');
  }
  if (typeof definition.id !== 'string' || !ID_PATTERN.test(definition.id)) {
    return fail('INVALID_DEFINITION', 'invalid item id');
  }
  if (typeof definition.name !== 'string' || definition.name.trim().length < 1
    || definition.name.trim().length > 40) {
    return fail('INVALID_DEFINITION', 'invalid item name');
  }
  if (!SLOTS.includes(definition.slot)) {
    return fail('INVALID_DEFINITION', `unknown slot: ${String(definition.slot)}`);
  }
  const rarity = getRarity(definition.rarityId);
  if (!rarity) return fail('UNKNOWN_RARITY', `unknown rarity: ${String(definition.rarityId)}`);
  const aura = validateRarityAura(definition.rarityId, definition.auraElementId);
  if (!aura.ok) return aura;
  if (!isIntIn(definition.requiredLevel, 1, 50)) {
    return fail('INVALID_DEFINITION', 'requiredLevel must be an integer 1..50');
  }
  if (!isPlainObject(definition.baseStats) || !hasExactKeys(definition.baseStats, [...STAT_KEYS])) {
    return fail('INVALID_DEFINITION', `baseStats must have exactly ${STAT_KEYS.join(', ')}`);
  }
  for (const key of STAT_KEYS) {
    if (!isIntIn(definition.baseStats[key], 0, 9999)) {
      return fail('INVALID_DEFINITION', `base stat out of range: ${key}`);
    }
  }
  if (rarity.uniqueEffect === 'required') {
    const problem = effectProblem(definition.uniqueEffect);
    if (problem) return fail('INVALID_DEFINITION', problem);
  } else if (definition.uniqueEffect !== null) {
    return fail('INVALID_DEFINITION',
      `${definition.rarityId} items cannot carry a unique effect`);
  }
  return succeed({
    itemId: definition.id, rarityId: definition.rarityId, auraTag: aura.auraTag,
  });
}

// ---------------------------------------------------------------------------
// Unique instances and loadouts
// An instance is owner-bound at creation. A loadout holds each unique at
// most once, respects slot limits, and belongs to a single owner.
// ---------------------------------------------------------------------------

export function createUniqueInstance(options) {
  if (!isPlainObject(options)
    || !hasExactKeys(options, ['itemId', 'instanceId', 'ownerId', 'characterLevel'])) {
    return fail('INVALID_OPTIONS',
      'options must have exactly itemId, instanceId, ownerId, characterLevel');
  }
  const item = getUniqueItem(options.itemId);
  if (!item) return fail('UNKNOWN_ITEM', `unknown unique item: ${String(options.itemId)}`);
  if (typeof options.instanceId !== 'string'
    || !INSTANCE_ID_PATTERN.test(options.instanceId)) {
    return fail('INVALID_OPTIONS', 'invalid instanceId');
  }
  if (typeof options.ownerId !== 'string' || !OWNER_ID_PATTERN.test(options.ownerId)) {
    return fail('INVALID_OPTIONS', 'invalid ownerId');
  }
  if (!isIntIn(options.characterLevel, 1, 50)) {
    return fail('INVALID_OPTIONS', 'characterLevel must be an integer 1..50');
  }
  if (options.characterLevel < item.requiredLevel) {
    return fail('LEVEL_TOO_LOW',
      `${item.name} requires level ${item.requiredLevel}`);
  }
  return succeed({
    instance: deepFreeze({
      instanceId: options.instanceId,
      itemId: item.id,
      rarityId: 'unique',
      slot: item.slot,
      ownerId: options.ownerId,
    }),
  });
}

function instanceProblem(instance) {
  if (!isPlainObject(instance) || !hasExactKeys(instance, [
    'instanceId', 'itemId', 'rarityId', 'slot', 'ownerId',
  ])) return 'instance has missing or unknown fields';
  const item = getUniqueItem(instance.itemId);
  if (!item) return `unknown unique item: ${String(instance.itemId)}`;
  if (instance.rarityId !== 'unique') return 'instance rarity must be unique';
  if (instance.slot !== item.slot) return 'instance slot does not match the catalog';
  if (typeof instance.instanceId !== 'string'
    || !INSTANCE_ID_PATTERN.test(instance.instanceId)) return 'invalid instanceId';
  if (typeof instance.ownerId !== 'string' || !OWNER_ID_PATTERN.test(instance.ownerId)) {
    return 'invalid ownerId';
  }
  return null;
}

export function validateUniqueLoadout(instances) {
  if (!Array.isArray(instances) || instances.length > UNIQUE_ITEMS.length) {
    return fail('INVALID_LOADOUT', 'loadout must be an array of at most 8 instances');
  }
  const seenItems = new Set();
  const seenInstances = new Set();
  const slotCounts = new Map();
  let ownerId = null;
  for (const instance of instances) {
    const problem = instanceProblem(instance);
    if (problem) return fail('INVALID_LOADOUT', problem);
    if (ownerId === null) ownerId = instance.ownerId;
    if (instance.ownerId !== ownerId) {
      return fail('OWNER_MISMATCH', 'a loadout belongs to a single owner');
    }
    if (seenItems.has(instance.itemId)) {
      return fail('DUPLICATE_UNIQUE', `unique item held twice: ${instance.itemId}`);
    }
    if (seenInstances.has(instance.instanceId)) {
      return fail('DUPLICATE_INSTANCE', `instance held twice: ${instance.instanceId}`);
    }
    seenItems.add(instance.itemId);
    seenInstances.add(instance.instanceId);
    const count = (slotCounts.get(instance.slot) ?? 0) + 1;
    if (count > SLOT_LIMITS[instance.slot]) {
      return fail('SLOT_CONFLICT', `slot ${instance.slot} holds at most ${SLOT_LIMITS[instance.slot]}`);
    }
    slotCounts.set(instance.slot, count);
  }
  return succeed({ ownerId, count: instances.length });
}

// Deterministic summary: summed base stats plus the active unique
// effects, sorted by itemId so input order never changes the output.
export function summarizeUniqueLoadout(instances) {
  const check = validateUniqueLoadout(instances);
  if (!check.ok) return check;
  const totals = stats(0, 0, 0, 0, 0, 0);
  const effects = [];
  const sorted = [...instances].sort((a, b) => (a.itemId < b.itemId ? -1 : 1));
  for (const instance of sorted) {
    const item = getUniqueItem(instance.itemId);
    for (const key of STAT_KEYS) totals[key] += item.baseStats[key];
    effects.push({
      itemId: item.id, effectId: item.uniqueEffect.id, trigger: item.uniqueEffect.trigger,
    });
  }
  return succeed({
    ownerId: check.ownerId, count: check.count, totals, effects,
  });
}
