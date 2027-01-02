export const MODULE_ID = 'ai_heirloom_5tier_balance_v1';
// v1.2.0: revoked Proxy 등 외부 입력 예외를 try 경계에서 fail-closed
// { ok:false }로 변환 (Array.isArray 자체가 던지는 경우 포함). 유품
// Lv1/12/24/36/45, 기존 공격 보너스(0/8/22/46/84)와 밸런스 제안 분리
// 규칙은 v1.1.0 그대로 유지.
export const VERSION = '1.2.0';

export const ALLOWED_CLASS_IDS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);

// Canonical (already-applied) bonuses. These are the only values that may be
// reported as appliedBonus.
export const EXISTING_APPLIED_BONUSES = Object.freeze([0, 8, 22, 46, 84]);

// Balance proposal only. It must never be added to EXISTING_APPLIED_BONUSES.
export const BALANCE_PROPOSAL_ATTACK_BONUSES = Object.freeze([18, 64, 145, 235, 340]);

function material(id, name, qty) {
  return Object.freeze({ id, name, qty, quantity: qty });
}

function balanceProposal(attackBonus, critBonusPct) {
  return Object.freeze({
    attackBonus,
    critBonusPct,
    verified: false,
    applied: false,
  });
}

export const HEIRLOOM_TIERS = Object.freeze([
  Object.freeze({
    tier: 1,
    reqLevel: 1,
    requiredLevel: 1,
    forgeCostGold: 0,
    costGold: 0,
    materials: Object.freeze([]),
    existingBonus: 0,
    appliedBonus: 0,
    balanceProposal: balanceProposal(18, 2),
    auraActive: false,
    bossPurifyReady: false,
    powerGrade: 'mid_high',
  }),
  Object.freeze({
    tier: 2,
    reqLevel: 12,
    requiredLevel: 12,
    forgeCostGold: 150,
    costGold: 150,
    materials: Object.freeze([
      material('iron_fragment', '철조각', 8),
      material('leather', '가죽', 4),
    ]),
    existingBonus: 8,
    appliedBonus: 8,
    balanceProposal: balanceProposal(64, 6),
    auraActive: false,
    bossPurifyReady: false,
    powerGrade: 'mid_high',
  }),
  Object.freeze({
    tier: 3,
    reqLevel: 24,
    requiredLevel: 24,
    forgeCostGold: 600,
    costGold: 600,
    materials: Object.freeze([
      material('steel_ingot', '강철주괴', 10),
      material('blue_gem', '푸른보석', 3),
    ]),
    existingBonus: 22,
    appliedBonus: 22,
    balanceProposal: balanceProposal(145, 11),
    auraActive: false,
    bossPurifyReady: false,
    powerGrade: 'mid_high',
  }),
  Object.freeze({
    tier: 4,
    reqLevel: 36,
    requiredLevel: 36,
    forgeCostGold: 2000,
    costGold: 2000,
    materials: Object.freeze([
      material('holy_light_ore', '성광석', 8),
      material('officer_token', '장교토큰', 2),
    ]),
    existingBonus: 46,
    appliedBonus: 46,
    balanceProposal: balanceProposal(235, 16),
    auraActive: true,
    bossPurifyReady: false,
    powerGrade: 'mid_high',
  }),
  Object.freeze({
    tier: 5,
    reqLevel: 45,
    requiredLevel: 45,
    forgeCostGold: 5000,
    costGold: 5000,
    materials: Object.freeze([
      material('immortal_ember', '불멸의잔불', 1),
      material('relic_fragment', '유물조각', 3),
    ]),
    existingBonus: 84,
    appliedBonus: 84,
    balanceProposal: balanceProposal(340, 22),
    auraActive: true,
    bossPurifyReady: true,
    powerGrade: 'mythic_purify',
  }),
]);

// Array.isArray throws on a revoked Proxy; never call it unguarded on
// external input.
function safeIsArray(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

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

function fail(reason, extra = {}) {
  return deepFreeze({
    ok: false,
    eligible: false,
    canUpgrade: false,
    moduleId: MODULE_ID,
    version: VERSION,
    reason,
    ...extra,
  });
}

function readClassId(input) {
  const rClassId = readOwnValue(input, 'classId');
  if (!rClassId.ok) return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
  if (!rClassId.exists || rClassId.value === undefined || rClassId.value === null) {
    return { ok: true, classId: null };
  }
  if (!ALLOWED_CLASS_IDS.includes(rClassId.value)) {
    return { ok: false, reason: 'INVALID_CLASS_ID' };
  }
  return { ok: true, classId: rClassId.value };
}

function getHeirloomTierSpecImpl(input) {
  if (!input || typeof input !== 'object' || safeIsArray(input)) {
    return fail('INVALID_INPUT');
  }
  const rTier = readOwnValue(input, 'tier');
  const rLevel = readOwnValue(input, 'heroLevel');
  if (!rTier.ok || !rLevel.ok) {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
  const classResult = readClassId(input);
  if (!classResult.ok) return fail(classResult.reason);

  if (!Number.isInteger(rTier.value) || rTier.value < 1 || rTier.value > HEIRLOOM_TIERS.length) {
    return fail('INVALID_TIER');
  }
  const spec = HEIRLOOM_TIERS[rTier.value - 1];

  // DOT counterexample fix: an omitted heroLevel is unknown, not "exactly the
  // required level". It therefore never satisfies the level requirement.
  const hasHeroLevel = rLevel.exists && rLevel.value !== undefined && rLevel.value !== null;
  if (hasHeroLevel && (!Number.isInteger(rLevel.value) || rLevel.value < 1)) {
    return fail('INVALID_HERO_LEVEL');
  }
  const heroLevel = hasHeroLevel ? rLevel.value : null;

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    classId: classResult.classId,
    heroLevel,
    failureRatePct: 0,
    destroyRatePct: 0,
    levelRequirementMet: heroLevel !== null && heroLevel >= spec.reqLevel,
    appliedBonus: spec.appliedBonus,
    existingBonus: spec.existingBonus,
    balanceProposal: spec.balanceProposal,
    spec,
  });
}

function readFirstOwnValue(input, keys) {
  for (let i = 0; i < keys.length; i += 1) {
    const result = readOwnValue(input, keys[i]);
    if (!result.ok) return result;
    if (result.exists && result.value !== undefined) return result;
  }
  return { ok: true, exists: false, value: undefined };
}

function readHostReceipt(input) {
  const rReceipt = readOwnValue(input, 'hostReceipt');
  if (!rReceipt.ok) return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
  if (!rReceipt.exists || rReceipt.value === undefined || rReceipt.value === null) {
    return { ok: false, reason: 'HOST_RECEIPT_REQUIRED' };
  }
  const receipt = rReceipt.value;
  if (typeof receipt !== 'object' || safeIsArray(receipt)) {
    return { ok: false, reason: 'INVALID_HOST_RECEIPT' };
  }
  const rId = readOwnValue(receipt, 'id');
  const rKind = readOwnValue(receipt, 'kind');
  if (!rId.ok || !rKind.ok) return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
  const validId =
    (typeof rId.value === 'string' && rId.value.trim().length > 0) ||
    (typeof rId.value === 'number' && Number.isFinite(rId.value));
  if (!validId || rKind.value !== 'heirloom_upgrade') {
    return { ok: false, reason: 'INVALID_HOST_RECEIPT' };
  }
  return { ok: true, hostReceipt: { id: rId.value, kind: rKind.value } };
}

// Returns a Map keyed by both the English material id and its Korean name.
// Any accessor/Proxy trap, or a malformed quantity, fails closed.
function readOwnedMaterials(value) {
  const owned = new Map();
  if (value === undefined || value === null) return { ok: true, owned };
  if (typeof value !== 'object') return { ok: false, reason: 'INVALID_MATERIALS' };

  if (safeIsArray(value)) {
    let length;
    const rLength = readOwnValue(value, 'length');
    if (!rLength.ok || !Number.isInteger(rLength.value) || rLength.value < 0) {
      return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    }
    length = rLength.value;
    for (let i = 0; i < length; i += 1) {
      const rEntry = readOwnValue(value, String(i));
      if (!rEntry.ok) return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
      const entry = rEntry.value;
      if (!entry || typeof entry !== 'object' || safeIsArray(entry)) {
        return { ok: false, reason: 'INVALID_MATERIALS' };
      }
      const rId = readFirstOwnValue(entry, ['id', 'name']);
      const rQty = readFirstOwnValue(entry, ['qty', 'quantity', 'count']);
      if (!rId.ok || !rQty.ok) return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
      if (
        typeof rId.value !== 'string' ||
        rId.value.length === 0 ||
        !Number.isInteger(rQty.value) ||
        rQty.value < 0
      ) {
        return { ok: false, reason: 'INVALID_MATERIALS' };
      }
      owned.set(rId.value, (owned.get(rId.value) || 0) + rQty.value);
    }
    return { ok: true, owned };
  }

  // Object-map form: { iron_fragment: 8, '가죽': 4 }. Only the canonical
  // material keys are read, each through its own property descriptor.
  for (let i = 0; i < HEIRLOOM_TIERS.length; i += 1) {
    const required = HEIRLOOM_TIERS[i].materials;
    for (let j = 0; j < required.length; j += 1) {
      const keys = [required[j].id, required[j].name];
      for (let k = 0; k < keys.length; k += 1) {
        const result = readOwnValue(value, keys[k]);
        if (!result.ok) return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
        if (!result.exists || result.value === undefined) continue;
        if (!Number.isInteger(result.value) || result.value < 0) {
          return { ok: false, reason: 'INVALID_MATERIALS' };
        }
        owned.set(keys[k], result.value);
      }
    }
  }
  return { ok: true, owned };
}

function evaluateHeirloomUpgradeImpl(input) {
  if (!input || typeof input !== 'object' || safeIsArray(input)) {
    return fail('INVALID_INPUT');
  }

  const rCurrentTier = readOwnValue(input, 'currentTier');
  const rTargetTier = readOwnValue(input, 'targetTier');
  const rLevel = readOwnValue(input, 'heroLevel');
  if (!rCurrentTier.ok || !rTargetTier.ok || !rLevel.ok) {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }

  const classResult = readClassId(input);
  if (!classResult.ok) return fail(classResult.reason);

  if (
    !Number.isInteger(rCurrentTier.value) ||
    rCurrentTier.value < 1 ||
    rCurrentTier.value > HEIRLOOM_TIERS.length
  ) {
    return fail('INVALID_CURRENT_TIER');
  }
  const currentTier = rCurrentTier.value;
  if (currentTier >= HEIRLOOM_TIERS.length) {
    return fail('MAX_TIER', { currentTier, targetTier: null });
  }

  // Only the immediately-next tier is ever allowed: no skipping, no
  // same-tier re-forge, no downgrade.
  const targetTier = currentTier + 1;
  const hasTargetTier =
    rTargetTier.exists && rTargetTier.value !== undefined && rTargetTier.value !== null;
  if (hasTargetTier && rTargetTier.value !== targetTier) {
    return fail('TIER_SKIP_FORBIDDEN', { currentTier, targetTier: rTargetTier.value });
  }

  const receiptResult = readHostReceipt(input);
  if (!receiptResult.ok) return fail(receiptResult.reason, { currentTier, targetTier });

  const currentSpec = HEIRLOOM_TIERS[currentTier - 1];
  const targetSpec = HEIRLOOM_TIERS[targetTier - 1];
  const base = {
    currentTier,
    targetTier,
    fromTier: currentTier,
    toTier: targetTier,
    classId: classResult.classId,
    requiredLevel: targetSpec.reqLevel,
    forgeCostGold: targetSpec.forgeCostGold,
    costGold: targetSpec.forgeCostGold,
    requiredMaterials: targetSpec.materials,
    hostReceipt: receiptResult.hostReceipt,
    failureRatePct: 0,
    destroyRatePct: 0,
    // appliedBonus is the existing canonical bonus only. The proposal is
    // reported separately and is never added on top of it.
    previousAppliedBonus: currentSpec.appliedBonus,
    appliedBonus: targetSpec.appliedBonus,
    existingBonus: targetSpec.existingBonus,
    appliedBonusDelta: targetSpec.appliedBonus - currentSpec.appliedBonus,
    balanceProposal: targetSpec.balanceProposal,
  };

  const hasHeroLevel = rLevel.exists && rLevel.value !== undefined && rLevel.value !== null;
  if (!hasHeroLevel) {
    return fail('LEVEL_REQUIREMENT_NOT_MET', { ...base, heroLevel: null, levelRequirementMet: false });
  }
  if (!Number.isInteger(rLevel.value) || rLevel.value < 1) {
    return fail('INVALID_HERO_LEVEL', { ...base, heroLevel: null, levelRequirementMet: false });
  }
  const heroLevel = rLevel.value;
  if (heroLevel < targetSpec.reqLevel) {
    return fail('LEVEL_REQUIREMENT_NOT_MET', { ...base, heroLevel, levelRequirementMet: false });
  }

  const rGold = readFirstOwnValue(input, ['gold', 'goldBalance', 'ownedGold']);
  if (!rGold.ok) return fail('ACCESSOR_OR_PROXY_FORBIDDEN', { ...base, heroLevel, levelRequirementMet: true });
  if (!rGold.exists || !Number.isInteger(rGold.value) || rGold.value < 0) {
    return fail('INVALID_GOLD', { ...base, heroLevel, levelRequirementMet: true });
  }
  if (rGold.value < targetSpec.forgeCostGold) {
    return fail('INSUFFICIENT_GOLD', {
      ...base,
      heroLevel,
      levelRequirementMet: true,
      ownedGold: rGold.value,
      goldDeficit: targetSpec.forgeCostGold - rGold.value,
    });
  }

  const rMaterials = readFirstOwnValue(input, ['materials', 'ownedMaterials', 'inventory']);
  if (!rMaterials.ok) {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN', { ...base, heroLevel, levelRequirementMet: true });
  }
  const materialsResult = readOwnedMaterials(rMaterials.exists ? rMaterials.value : undefined);
  if (!materialsResult.ok) {
    return fail(materialsResult.reason, { ...base, heroLevel, levelRequirementMet: true });
  }
  const materialDeficits = [];
  for (let i = 0; i < targetSpec.materials.length; i += 1) {
    const required = targetSpec.materials[i];
    const ownedQty = Math.max(
      materialsResult.owned.get(required.id) || 0,
      materialsResult.owned.get(required.name) || 0,
    );
    if (ownedQty < required.qty) {
      materialDeficits.push({
        id: required.id,
        name: required.name,
        requiredQty: required.qty,
        ownedQty,
        deficitQty: required.qty - ownedQty,
      });
    }
  }
  if (materialDeficits.length > 0) {
    return fail('INSUFFICIENT_MATERIALS', {
      ...base,
      heroLevel,
      levelRequirementMet: true,
      ownedGold: rGold.value,
      materialDeficits,
    });
  }

  return deepFreeze({
    ok: true,
    eligible: true,
    canUpgrade: true,
    moduleId: MODULE_ID,
    version: VERSION,
    ...base,
    heroLevel,
    levelRequirementMet: true,
    ownedGold: rGold.value,
    materialDeficits: [],
    spec: targetSpec,
  });
}

// Try boundary: hostile input (revoked Proxy, throwing traps, hostile
// values echoed into failure extras) fails closed instead of propagating
// an exception to the host.
export function getHeirloomTierSpec(input) {
  try {
    return getHeirloomTierSpecImpl(input);
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}

export function evaluateHeirloomUpgrade(input) {
  try {
    return evaluateHeirloomUpgradeImpl(input);
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}
