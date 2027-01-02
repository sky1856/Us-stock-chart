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
// - Stats/effect issuance is gated: an arbitrary caller-built instance
//   object never receives stats or a unique effect from
//   toSharedItemInstance. The host must present acquisition proof
//   (acquisition UID + itemId + ownerId + characterLevel, sourced from
//   its own acquisition ledger) matching the instance; without it the
//   result is UNVERIFIED_INSTANCE with no stats/effect fields, and the
//   separate toUnverifiedItemReference path exposes neither stats,
//   effect, owner, nor UID. This module cannot cryptographically verify
//   proof origin: the host must only pass proof it looked up in its own
//   ledger, never caller-supplied values echoed back.
// - summarizeUniqueLoadout is catalog-only/preview: it sums catalog
//   numbers for display and returns previewOnly/catalogOnly true,
//   verified/applied false. Its totals/effects must never be applied
//   to combat. Actual combat totals come only from
//   summarizeVerifiedUniqueLoadout, where every instance passes the
//   host acquisition proof gate below.
// - Instance/proof/shared-item inputs are read through descriptor
//   snapshots: accessor properties (getters) are rejected without being
//   invoked, so a throwing itemId getter fails closed instead of
//   throwing out of the module.
// - The #749 compatibility table below is a mapping contract only. It
//   is NOT a substitute for extending the actual equipped state: until
//   the host extends #749 equipped_state_11plus2_v1 (unique/heirloom
//   rarity, uniqueEffect, owner binding), no unique can really be
//   equipped through that path and a strict #749 validator rejects the
//   shared item by design.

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

// Descriptor snapshot: copies exact own data-descriptor values without
// invoking any getter. Accessor properties, missing/extra/hidden/symbol
// keys, non-plain objects, and throwing proxies all yield null
// (fail-closed) instead of throwing or executing caller code.
function snapshotDataObject(value, keys) {
  try {
    if (!isPlainObject(value)) return null;
    if (Object.getOwnPropertySymbols(value).length !== 0) return null;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const actual = Object.keys(descriptors);
    if (actual.length !== keys.length) return null;
    const fields = {};
    for (const key of keys) {
      const descriptor = descriptors[key];
      if (!descriptor || !descriptor.enumerable
        || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
        return null;
      }
      fields[key] = descriptor.value;
    }
    return fields;
  } catch {
    return null;
  }
}


// Descriptor snapshot of an array: copies element values from own data
// descriptors only. Element/length accessors, holes, extra/symbol keys,
// and throwing proxies yield null without invoking any getter.
function snapshotDataArray(value, expectedLength) {
  try {
    if (!Array.isArray(value)) return null;
    if (Object.getOwnPropertySymbols(value).length !== 0) return null;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const lengthDesc = descriptors.length;
    if (!lengthDesc || !Object.prototype.hasOwnProperty.call(lengthDesc, 'value')
      || lengthDesc.value !== expectedLength) return null;
    if (Object.keys(descriptors).length !== expectedLength + 1) return null;
    const out = [];
    for (let i = 0; i < expectedLength; i += 1) {
      const d = descriptors[String(i)];
      if (!d || !d.enumerable || !Object.prototype.hasOwnProperty.call(d, 'value')) return null;
      out.push(d.value);
    }
    return out;
  } catch { return null; }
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

export function createUniqueInstance(rawOptions) {
  const options = snapshotDataObject(rawOptions,
    ['itemId', 'instanceId', 'ownerId', 'characterLevel']);
  if (!options) {
    return fail('INVALID_OPTIONS',
      'options must have exactly itemId, instanceId, ownerId, characterLevel '
      + 'as plain data properties (accessors are rejected, never invoked)');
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

const INSTANCE_KEYS = deepFreeze([
  'instanceId', 'itemId', 'rarityId', 'slot', 'ownerId',
]);

// Returns { instance, item } from a descriptor snapshot, or
// { problem }. Callers must use the snapshot, never the raw object,
// so no getter on the caller's object is ever invoked.
function snapshotInstance(rawInstance) {
  const instance = snapshotDataObject(rawInstance, [...INSTANCE_KEYS]);
  if (!instance) {
    return { problem: 'instance has missing, unknown, or accessor fields' };
  }
  const item = getUniqueItem(instance.itemId);
  if (!item) return { problem: `unknown unique item: ${String(instance.itemId)}` };
  if (instance.rarityId !== 'unique') return { problem: 'instance rarity must be unique' };
  if (instance.slot !== item.slot) {
    return { problem: 'instance slot does not match the catalog' };
  }
  if (typeof instance.instanceId !== 'string'
    || !INSTANCE_ID_PATTERN.test(instance.instanceId)) {
    return { problem: 'invalid instanceId' };
  }
  if (typeof instance.ownerId !== 'string' || !OWNER_ID_PATTERN.test(instance.ownerId)) {
    return { problem: 'invalid ownerId' };
  }
  return { instance, item };
}


export function validateUniqueLoadout(instances) {
  if (!Array.isArray(instances) || instances.length > UNIQUE_ITEMS.length) {
    return fail('INVALID_LOADOUT', 'loadout must be an array of at most 8 instances');
  }
  const seenItems = new Set();
  const seenInstances = new Set();
  const slotCounts = new Map();
  let ownerId = null;
  for (const rawInstance of instances) {
    const { instance, problem } = snapshotInstance(rawInstance);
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

// CATALOG-ONLY PREVIEW. Deterministic catalog summary: summed catalog
// base stats plus catalog unique effects, sorted by itemId. This takes
// no host proof, so an arbitrary caller-built instance can appear here;
// the result is explicitly previewOnly/catalogOnly and NOT verified or
// applied. Never feed these totals/effects into combat calculation —
// use summarizeVerifiedUniqueLoadout for that.
export function summarizeUniqueLoadout(instances) {
  const check = validateUniqueLoadout(instances);
  if (!check.ok) return check;
  const totals = stats(0, 0, 0, 0, 0, 0);
  const effects = [];
  const snapshots = instances.map((raw) => snapshotInstance(raw).instance);
  const sorted = snapshots.sort((a, b) => (a.itemId < b.itemId ? -1 : 1));
  for (const instance of sorted) {
    const item = getUniqueItem(instance.itemId);
    for (const key of STAT_KEYS) totals[key] += item.baseStats[key];
    effects.push({
      itemId: item.id, effectId: item.uniqueEffect.id, trigger: item.uniqueEffect.trigger,
    });
  }
  return succeed({
    ownerId: check.ownerId, count: check.count, totals, effects,
    previewOnly: true, catalogOnly: true, verified: false, applied: false,
    usage: 'catalog-preview-only; do not apply to combat',
  });
}

// Verified loadout summary for actual combat calculation. hostProofs is
// an array parallel to instances; EVERY instance must pass the host
// acquisition proof gate (hostProofProblem) or the whole summary fails
// closed with UNVERIFIED_INSTANCE and issues no totals/effects.
export function summarizeVerifiedUniqueLoadout(instances, hostProofs) {
  const check = validateUniqueLoadout(instances);
  if (!check.ok) return check;
  const proofs = snapshotDataArray(hostProofs, instances.length);
  if (!proofs) {
    return fail('UNVERIFIED_INSTANCE',
      'one host acquisition proof per instance is required (data array, no accessors)');
  }
  const totals = stats(0, 0, 0, 0, 0, 0);
  const effects = [];
  const pairs = instances.map((raw, i) => {
    const { instance, item } = snapshotInstance(raw);
    return { instance, item, proof: proofs[i] };
  }).sort((a, b) => (a.instance.itemId < b.instance.itemId ? -1 : 1));
  for (const { instance, item, proof } of pairs) {
    const uidProblem = acquisitionUidProblem(instance.instanceId);
    if (uidProblem) return fail('INVALID_UID', uidProblem);
    const proofProblem = hostProofProblem(proof, instance, item);
    if (proofProblem) return fail('UNVERIFIED_INSTANCE', proofProblem);
    for (const key of STAT_KEYS) totals[key] += item.baseStats[key];
    effects.push({
      itemId: item.id, effectId: item.uniqueEffect.id, trigger: item.uniqueEffect.trigger,
    });
  }
  return succeed({
    ownerId: check.ownerId, count: check.count, totals, effects,
    previewOnly: false, catalogOnly: false, verified: true, applied: false,
    usage: 'host-proof-verified totals; host applies to combat',
  });
}

// ---------------------------------------------------------------------------
// Shared schema reconciliation with the #749 four-tier modules
// (item_affix_generator_v1 / equipped_state_11plus2_v1 /
// craft_forge_recipes_v1). This module (#751) is canonical for rarity:
// six tiers common/advanced/rare/legendary/unique/heirloom. #749 knows
// only common/fine/rare/legendary, so:
// - advanced <-> fine is the one renamed tier (same tier 2, affixSlots 1).
// - unique/heirloom have NO #749 equivalent. They must never be coerced
//   down to legendary (that would invent an aura and drop the unique
//   effect); the host must extend the #749 rarity set, or keep uniques
//   outside the affix/forge path. Heirloom additionally maps to the
//   isHeirloom flag #749 equipped_state already carries.
// Stat units: attack/defense/hp/mp are flat integers in both schemas.
// critChancePct (integer percent, here) <-> critBp (basis points, #749):
// 1 percent = 100bp, exact both ways; a critBp not divisible by 100 is
// rejected instead of rounded. moveSpeedPct (integer percent, here)
// <-> speed (flat points, #749): 1 speed point = 1 percent point by
// contract, no rescaling; unique boots at 12 therefore stay stronger
// than a #749 swift affix (1..3) until the host rebalances explicitly.
// #749-only stats (strength/dexterity/intelligence/vitality) are not
// silently dropped: reverse conversion rejects them.
// Slots: weapon/helm/cloak/belt/boots/amulet are identical. The item
// slot 'ring' here stays 'ring' in the shared item (as #749 accepts)
// and equips into exactly one of ring1/ring2. armor/gloves/offhand and
// potion_hp/potion_mp are #749-only; no unique uses them.
// Acquisition UID: instanceId here is the per-acquisition UID and maps
// to the shared item 'id' field #749 uses (same id pattern). It is
// host-generated at acquisition, persisted with the save, never reused
// (even after dismantle/sell), and distinct from the catalog itemId;
// a UID equal to any catalog id is rejected so the two namespaces can
// never be confused. Uniqueness is enforced across a loadout here and
// must be enforced across the whole inventory by the host.
// ---------------------------------------------------------------------------

export const HOST_ACQUISITION_SOURCE = 'host_acquisition_ledger';

export const SHARED_SCHEMA = deepFreeze({
  version: 1,
  canonicalRaritySource: 'unique_items_8pack_v1 (#751, six tiers)',
  // Mapping contract only: this table does not extend the real equipped
  // state. Equipping a unique still requires the host to extend #749
  // equipped_state_11plus2_v1 (unique/heirloom rarity, uniqueEffect,
  // owner binding); until then a strict #749 validator rejects shared
  // unique items and no actual equip path exists through #749.
  compatibilityTableOnly: true,
  equippedExtensionImplemented: false,
  equippedExtensionNote:
    'compatibility table only, not a substitute for extending the actual '
    + 'equipped state (#749 equipped_state_11plus2_v1 must gain '
    + 'unique/heirloom rarity, uniqueEffect and owner binding before any '
    + 'unique can be equipped)',
  hostProof: {
    requiredForStatsAndEffect: true,
    fields: ['acquisitionUid', 'itemId', 'ownerId', 'characterLevel', 'source'],
    source: HOST_ACQUISITION_SOURCE,
    rule: 'host presents proof looked up from its own acquisition ledger; '
      + 'UID/itemId/ownerId must match the instance and characterLevel '
      + 'must meet requiredLevel, otherwise no stats/effect are issued',
    unverifiedPath: 'toUnverifiedItemReference (no stats, effect, owner, or UID)',
  },
  rarityTo749: {
    common: 'common', advanced: 'fine', rare: 'rare',
    legendary: 'legendary', unique: null, heirloom: null,
  },
  rarityFrom749: {
    common: 'common', fine: 'advanced', rare: 'rare', legendary: 'legendary',
  },
  tiersRequiringHostExtension: ['unique', 'heirloom'],
  heirloomFlagField: 'isHeirloom',
  equipmentSlots749: [
    'helm', 'cloak', 'armor', 'gloves', 'boots',
    'weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2',
  ],
  slotTo749: {
    weapon: ['weapon'], helm: ['helm'], cloak: ['cloak'], belt: ['belt'],
    boots: ['boots'], amulet: ['amulet'], ring: ['ring1', 'ring2'],
  },
  slots749Only: ['armor', 'gloves', 'offhand', 'potion_hp', 'potion_mp'],
  statUnits: {
    attack: 'flat', defense: 'flat', hp: 'flat', mp: 'flat',
    critChancePct: 'percent -> critBp = critChancePct * 100',
    moveSpeedPct: 'percent -> speed = moveSpeedPct (1 point = 1 percent)',
  },
  critBpPerCritPct: 100,
  stats749Only: ['strength', 'dexterity', 'intelligence', 'vitality'],
  acquisitionUid: {
    field: 'instanceId',
    sharedItemIdField: 'id',
    catalogIdField: 'itemId',
    pattern: '^[a-z0-9][a-z0-9_-]{0,63}$',
    generatedBy: 'host at acquisition',
    reuse: 'forbidden, even after dismantle or sell',
  },
});

export function mapRarityTo749(rarityId) {
  if (!getRarity(rarityId)) {
    return fail('UNKNOWN_RARITY', `unknown rarity: ${String(rarityId)}`);
  }
  const rarity749 = SHARED_SCHEMA.rarityTo749[rarityId];
  return succeed({
    rarityId,
    rarity749,
    requiresHostExtension: rarity749 === null,
    isHeirloom: rarityId === 'heirloom',
  });
}

export function mapRarityFrom749(rarity749) {
  if (typeof rarity749 !== 'string'
    || !Object.prototype.hasOwnProperty.call(SHARED_SCHEMA.rarityFrom749, rarity749)) {
    return fail('UNKNOWN_RARITY', `unknown #749 rarity: ${String(rarity749)}`);
  }
  return succeed({ rarity749, rarityId: SHARED_SCHEMA.rarityFrom749[rarity749] });
}

const SHARED_STAT_KEYS_749 = deepFreeze([
  'attack', 'defense', 'hp', 'mp', 'critBp', 'speed',
]);

export function convertStatsTo749(rawBaseStats) {
  const baseStats = snapshotDataObject(rawBaseStats, [...STAT_KEYS]);
  if (!baseStats) {
    return fail('INVALID_STATS',
      `baseStats must have exactly ${STAT_KEYS.join(', ')} as plain data properties`);
  }
  for (const key of STAT_KEYS) {
    if (!isIntIn(baseStats[key], 0, 9999)) {
      return fail('INVALID_STATS', `base stat out of range: ${key}`);
    }
  }
  return succeed({
    stats: deepFreeze({
      attack: baseStats.attack,
      defense: baseStats.defense,
      hp: baseStats.hp,
      mp: baseStats.mp,
      critBp: baseStats.critChancePct * SHARED_SCHEMA.critBpPerCritPct,
      speed: baseStats.moveSpeedPct,
    }),
  });
}

export function convertStatsFrom749(rawStats749) {
  const stats749 = snapshotDataObject(rawStats749, [...SHARED_STAT_KEYS_749]);
  if (!stats749) {
    return fail('INVALID_STATS',
      `shared stats must have exactly ${SHARED_STAT_KEYS_749.join(', ')} `
      + 'as plain data properties (#749-only stats are rejected, never dropped)');
  }
  for (const key of SHARED_STAT_KEYS_749) {
    if (!isIntIn(stats749[key], 0, 999900)) {
      return fail('INVALID_STATS', `shared stat out of range: ${key}`);
    }
  }
  if (stats749.critBp % SHARED_SCHEMA.critBpPerCritPct !== 0) {
    return fail('LOSSY_CONVERSION',
      'critBp must be a multiple of 100 to convert to critChancePct without rounding');
  }
  const baseStats = {
    attack: stats749.attack,
    defense: stats749.defense,
    hp: stats749.hp,
    mp: stats749.mp,
    critChancePct: stats749.critBp / SHARED_SCHEMA.critBpPerCritPct,
    moveSpeedPct: stats749.speed,
  };
  for (const key of STAT_KEYS) {
    if (!isIntIn(baseStats[key], 0, 9999)) {
      return fail('INVALID_STATS', `converted stat out of range: ${key}`);
    }
  }
  return succeed({ baseStats: deepFreeze(baseStats) });
}

function acquisitionUidProblem(uid) {
  if (typeof uid !== 'string' || !INSTANCE_ID_PATTERN.test(uid)) {
    return 'acquisition UID must match ^[a-z0-9][a-z0-9_-]{0,63}$';
  }
  if (UNIQUE_BY_ID.has(uid)) {
    return 'acquisition UID must not equal a catalog itemId';
  }
  return null;
}

// Validates a set of acquisition UIDs (e.g. every instance in a bag):
// well-formed, outside the catalog namespace, and never repeated.
export function validateAcquisitionUids(uids) {
  if (!Array.isArray(uids)) return fail('INVALID_UIDS', 'uids must be an array');
  const seen = new Set();
  for (const uid of uids) {
    const problem = acquisitionUidProblem(uid);
    if (problem) return fail('INVALID_UID', problem);
    if (seen.has(uid)) return fail('DUPLICATE_UID', `acquisition UID reused: ${uid}`);
    seen.add(uid);
  }
  return succeed({ count: uids.length });
}

// Host acquisition proof gate. An arbitrary caller-built instance must
// never receive stats/effect: the host has to present proof from its
// own acquisition ledger — acquisitionUid, itemId, ownerId and
// characterLevel all matching the instance/catalog, source pinned to
// the ledger. Anything missing or mismatched is UNVERIFIED_INSTANCE
// and issues nothing. (Proof origin itself is the host's boundary:
// this pure module checks consistency, not cryptographic provenance.)
const HOST_PROOF_KEYS = deepFreeze([
  'acquisitionUid', 'itemId', 'ownerId', 'characterLevel', 'source',
]);

function hostProofProblem(rawProof, instance, item) {
  const proof = snapshotDataObject(rawProof, [...HOST_PROOF_KEYS]);
  if (!proof) {
    return 'host acquisition proof is required '
      + '(acquisitionUid, itemId, ownerId, characterLevel, source)';
  }
  if (proof.source !== HOST_ACQUISITION_SOURCE) {
    return `proof source must be ${HOST_ACQUISITION_SOURCE}`;
  }
  if (proof.acquisitionUid !== instance.instanceId) {
    return 'proof acquisitionUid does not match the instance UID';
  }
  if (proof.itemId !== instance.itemId) {
    return 'proof itemId does not match the instance itemId';
  }
  if (proof.ownerId !== instance.ownerId) {
    return 'proof ownerId does not match the instance ownerId';
  }
  if (!isIntIn(proof.characterLevel, 1, 50)) {
    return 'proof characterLevel must be an integer 1..50';
  }
  if (proof.characterLevel < item.requiredLevel) {
    return `proof characterLevel below requiredLevel ${item.requiredLevel}`;
  }
  return null;
}

// Unverified path, kept separate from issuance: catalog identity only.
// No stats, no unique effect, no owner, no acquisition UID — an
// unverified instance asserts no ownership and grants nothing.
export function toUnverifiedItemReference(rawInstance) {
  const { instance, item, problem } = snapshotInstance(rawInstance);
  if (problem) return fail('INVALID_INSTANCE', problem);
  return succeed({
    reference: deepFreeze({
      verified: false,
      catalogId: item.id,
      slot: item.slot,
      rarity: 'unique',
      requiresHostProof: true,
      requiresHostExtension: true,
    }),
  });
}

// Converts one host-verified unique instance to the shared item shape,
// issuing stats + uniqueEffectId only when hostProof passes the gate
// above. equippedSlot is required for ring (ring1 or ring2) and must
// match the item slot for every other slot when given. rarity stays
// 'unique' with rarity749 null + requiresHostExtension true: a strict
// #749 validator will reject it until the host extends its rarity set
// and equipped state, by design — this compatibility conversion is not
// an equip path by itself.
export function toSharedItemInstance(rawInstance, equippedSlot, hostProof) {
  const { instance, item, problem } = snapshotInstance(rawInstance);
  if (problem) return fail('INVALID_INSTANCE', problem);
  const uidProblem = acquisitionUidProblem(instance.instanceId);
  if (uidProblem) return fail('INVALID_UID', uidProblem);
  const proofProblem = hostProofProblem(hostProof, instance, item);
  if (proofProblem) return fail('UNVERIFIED_INSTANCE', proofProblem);
  const allowed = SHARED_SCHEMA.slotTo749[instance.slot];
  let resolvedSlot = equippedSlot;
  if (resolvedSlot === undefined || resolvedSlot === null) {
    if (allowed.length !== 1) {
      return fail('SLOT_AMBIGUOUS',
        `slot ${instance.slot} equips into one of ${allowed.join('/')}; pass equippedSlot`);
    }
    resolvedSlot = allowed[0];
  }
  if (!allowed.includes(resolvedSlot)) {
    return fail('SLOT_MISMATCH',
      `slot ${instance.slot} cannot equip into ${String(resolvedSlot)}`);
  }
  const converted = convertStatsTo749(item.baseStats);
  if (!converted.ok) return converted;
  return succeed({
    item: deepFreeze({
      id: instance.instanceId,
      catalogId: item.id,
      slot: item.slot,
      equippedSlot: resolvedSlot,
      rarity: 'unique',
      rarity749: null,
      requiresHostExtension: true,
      isHeirloom: false,
      level: item.requiredLevel,
      ownerId: instance.ownerId,
      stats: converted.stats,
      uniqueEffectId: item.uniqueEffect.id,
    }),
  });
}

export function validateSharedItemInstance(rawItem) {
  const item = snapshotDataObject(rawItem, [
    'id', 'catalogId', 'slot', 'equippedSlot', 'rarity', 'rarity749',
    'requiresHostExtension', 'isHeirloom', 'level', 'ownerId', 'stats',
    'uniqueEffectId',
  ]);
  if (!item) {
    return fail('INVALID_SHARED_ITEM',
      'shared item has missing, unknown, or accessor fields');
  }
  const sharedStats = snapshotDataObject(item.stats, [...SHARED_STAT_KEYS_749]);
  if (!sharedStats) {
    return fail('INVALID_STATS',
      'shared stats must be plain data properties (accessors are rejected)');
  }
  const uidProblem = acquisitionUidProblem(item.id);
  if (uidProblem) return fail('INVALID_UID', uidProblem);
  const catalog = getUniqueItem(item.catalogId);
  if (!catalog) return fail('UNKNOWN_ITEM', `unknown unique item: ${String(item.catalogId)}`);
  if (item.slot !== catalog.slot) return fail('SLOT_MISMATCH', 'slot does not match catalog');
  if (!SHARED_SCHEMA.slotTo749[item.slot].includes(item.equippedSlot)) {
    return fail('SLOT_MISMATCH', `slot ${item.slot} cannot equip into ${String(item.equippedSlot)}`);
  }
  if (item.rarity !== 'unique' || item.rarity749 !== null
    || item.requiresHostExtension !== true || item.isHeirloom !== false) {
    return fail('RARITY_COERCION',
      'unique items keep rarity unique with rarity749 null; never coerce to legendary');
  }
  if (item.level !== catalog.requiredLevel) {
    return fail('INVALID_SHARED_ITEM', 'level does not match catalog requiredLevel');
  }
  if (typeof item.ownerId !== 'string' || !OWNER_ID_PATTERN.test(item.ownerId)) {
    return fail('INVALID_SHARED_ITEM', 'invalid ownerId');
  }
  if (item.uniqueEffectId !== catalog.uniqueEffect.id) {
    return fail('INVALID_SHARED_ITEM', 'uniqueEffectId does not match catalog');
  }
  const converted = convertStatsTo749(catalog.baseStats);
  const roundTrip = convertStatsFrom749(sharedStats);
  if (!roundTrip.ok) return roundTrip;
  for (const key of SHARED_STAT_KEYS_749) {
    if (sharedStats[key] !== converted.stats[key]) {
      return fail('STAT_MISMATCH', `shared stat ${key} does not match catalog conversion`);
    }
  }
  return succeed({ id: item.id, catalogId: item.catalogId });
}
