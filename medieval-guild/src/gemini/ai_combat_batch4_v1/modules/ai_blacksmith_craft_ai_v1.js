export const MODULE_ID = 'ai_blacksmith_craft_ai_v1';
export const VERSION = '1.0.0';

export const HEIRLOOM_FORGE_COSTS = Object.freeze([0, 150, 600, 2000, 5000]);
export const MAX_HEIRLOOM_TIER = 4; // 0..4 (5 stages)

const SALVAGE_TABLE = Object.create(null);
SALVAGE_TABLE.common = Object.freeze({ shards: 1, silver: 5 });
SALVAGE_TABLE.uncommon = Object.freeze({ shards: 3, silver: 15 });
SALVAGE_TABLE.rare = Object.freeze({ shards: 6, silver: 40 });
SALVAGE_TABLE.epic = Object.freeze({ shards: 12, silver: 100 });
SALVAGE_TABLE.legendary = Object.freeze({ shards: 25, silver: 250 });

function readOwnValue(obj, key) {
  if (obj === null || typeof obj !== 'object') return { ok: false, reason: 'INVALID_OBJECT' };
  let desc;
  try {
    desc = Object.getOwnPropertyDescriptor(obj, key);
  } catch {
    return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  }
  if (!desc) return { ok: true, exists: false, value: undefined };
  if (typeof desc.get === 'function' || typeof desc.set === 'function') {
    return { ok: false, reason: 'ACCESSOR_FORBIDDEN' };
  }
  return { ok: true, exists: true, value: desc.value };
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

export function evaluateSalvage(input) {
  if (!input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rRarity = readOwnValue(input, 'rarity');
  const rProtected = readOwnValue(input, 'isHeirloom');
  if (!rRarity.ok || !rProtected.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  if (rProtected.value === true) {
    return deepFreeze({ ok: false, reason: 'HEIRLOOM_CANNOT_BE_SALVAGED' });
  }
  if (typeof rRarity.value !== 'string' || !Object.prototype.hasOwnProperty.call(SALVAGE_TABLE, rRarity.value)) {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_RARITY' });
  }
  const yieldData = SALVAGE_TABLE[rRarity.value];
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    blacksmithId: 'blacksmith_bran',
    rarity: rRarity.value,
    shardsReturned: yieldData.shards,
    silverReturned: yieldData.silver,
  });
}

export function evaluateHeirloomForge(input) {
  if (!input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rTier = readOwnValue(input, 'currentTier');
  const rGold = readOwnValue(input, 'gold');
  if (!rTier.ok || !rGold.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  if (!Number.isInteger(rTier.value) || rTier.value < 0 || rTier.value >= MAX_HEIRLOOM_TIER) {
    return deepFreeze({ ok: false, reason: rTier.value === MAX_HEIRLOOM_TIER ? 'ALREADY_MAX_TIER' : 'INVALID_TIER' });
  }
  if (!Number.isInteger(rGold.value) || rGold.value < 0) {
    return deepFreeze({ ok: false, reason: 'INVALID_GOLD' });
  }
  const nextTier = rTier.value + 1;
  const cost = HEIRLOOM_FORGE_COSTS[nextTier];
  if (rGold.value < cost) {
    return deepFreeze({ ok: false, reason: 'INSUFFICIENT_GOLD', requiredGold: cost, currentGold: rGold.value });
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    blacksmithId: 'blacksmith_bran',
    guaranteed: true,
    previousTier: rTier.value,
    nextTier,
    costGold: cost,
    remainingGold: rGold.value - cost,
  });
}
