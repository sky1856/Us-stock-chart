export const MODULE_ID = 'ai_heirloom_5tier_balance_v1';
export const VERSION = '1.0.0';

export const HEIRLOOM_TIERS = Object.freeze([
  Object.freeze({ tier: 1, reqLevel: 1, attackBonus: 18, critBonusPct: 2, forgeCostGold: 0, auraActive: false, bossPurifyReady: false, powerGrade: 'mid_high' }),
  Object.freeze({ tier: 2, reqLevel: 12, attackBonus: 64, critBonusPct: 6, forgeCostGold: 150, auraActive: false, bossPurifyReady: false, powerGrade: 'mid_high' }),
  Object.freeze({ tier: 3, reqLevel: 24, attackBonus: 145, critBonusPct: 11, forgeCostGold: 600, auraActive: false, bossPurifyReady: false, powerGrade: 'mid_high' }),
  Object.freeze({ tier: 4, reqLevel: 35, attackBonus: 235, critBonusPct: 16, forgeCostGold: 2000, auraActive: true, bossPurifyReady: false, powerGrade: 'mid_high' }),
  Object.freeze({ tier: 5, reqLevel: 45, attackBonus: 340, critBonusPct: 22, forgeCostGold: 5000, auraActive: true, bossPurifyReady: true, powerGrade: 'mythic_purify' }),
]);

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

export function getHeirloomTierSpec(input) {
  if (!input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rTier = readOwnValue(input, 'tier');
  const rLevel = readOwnValue(input, 'heroLevel');
  if (!rTier.ok || !rLevel.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  if (!Number.isInteger(rTier.value) || rTier.value < 1 || rTier.value > HEIRLOOM_TIERS.length) {
    return deepFreeze({ ok: false, reason: 'INVALID_TIER' });
  }
  const spec = HEIRLOOM_TIERS[rTier.value - 1];
  const heroLevel = rLevel.exists ? rLevel.value : spec.reqLevel;
  if (!Number.isInteger(heroLevel) || heroLevel < 1) {
    return deepFreeze({ ok: false, reason: 'INVALID_HERO_LEVEL' });
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    failureRatePct: 0,
    destroyRatePct: 0,
    levelRequirementMet: heroLevel >= spec.reqLevel,
    spec,
  });
}
