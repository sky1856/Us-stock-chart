/**
 * ai_rarity_8tier_set_v1.js
 * Dark Salt Batch 8 — 8-tier rarity canon, glass-glow UI tokens, Arden Guardian 2/4/6 set engine,
 * and non-visual accessory slot guards (ring1/ring2/amulet/belt).
 *
 * Pure ES module: 0 imports, 0 external deps, 0 external URLs, 0 Math.random.
 */

export const MODULE_VERSION = '1.0.0';
export const SPEC_ID = 'dark_salt_rarity_8tier_set_v1';

const FORBIDDEN_KEYS = Object.freeze(new Set(['__proto__', 'constructor', 'prototype']));

const isPlainObject = (value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const safeOwn = (obj, key) => {
  if (!isPlainObject(obj) || typeof key !== 'string' || FORBIDDEN_KEYS.has(key)) return undefined;
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (!desc || 'get' in desc || 'set' in desc) return undefined;
  return desc.value;
};

const freezeDeep = (value) => {
  if (value === null || typeof value !== 'object') return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) {
    freezeDeep(value[key]);
  }
  return value;
};

/** 8-tier rarity canon matching PR #1 #8089352688. */
export const RARITY_TIERS = freezeDeep([
  {
    id: 'common',
    order: 0,
    labelKo: '일반',
    hex: '#6B6B6B',
    glassToken: { bgRgba: 'rgba(107, 107, 107, 0.14)', borderRgba: 'rgba(107, 107, 107, 0.42)', glowRgba: 'rgba(107, 107, 107, 0.18)', blurPx: 8 },
  },
  {
    id: 'uncommon',
    order: 1,
    labelKo: '고급',
    variantKo: '웜브론즈',
    hex: '#C29B61',
    glassToken: { bgRgba: 'rgba(194, 155, 97, 0.16)', borderRgba: 'rgba(194, 155, 97, 0.50)', glowRgba: 'rgba(194, 155, 97, 0.24)', blurPx: 10 },
  },
  {
    id: 'rare',
    order: 2,
    labelKo: '희귀',
    hex: '#3B82F6',
    glassToken: { bgRgba: 'rgba(59, 130, 246, 0.16)', borderRgba: 'rgba(59, 130, 246, 0.54)', glowRgba: 'rgba(59, 130, 246, 0.28)', blurPx: 12 },
  },
  {
    id: 'heroic',
    order: 3,
    labelKo: '영웅',
    hex: '#A855F7',
    glassToken: { bgRgba: 'rgba(168, 85, 247, 0.17)', borderRgba: 'rgba(168, 85, 247, 0.58)', glowRgba: 'rgba(168, 85, 247, 0.30)', blurPx: 12 },
  },
  {
    id: 'set',
    order: 4,
    labelKo: '세트',
    variantKo: '에메랄드',
    hex: '#10D97E',
    glassToken: { bgRgba: 'rgba(16, 217, 126, 0.17)', borderRgba: 'rgba(16, 217, 126, 0.62)', glowRgba: 'rgba(16, 217, 126, 0.34)', blurPx: 14 },
  },
  {
    id: 'legendary',
    order: 5,
    labelKo: '전설',
    variantKo: '브라이트골드',
    hex: '#F5C542',
    glassToken: { bgRgba: 'rgba(245, 197, 66, 0.18)', borderRgba: 'rgba(245, 197, 66, 0.68)', glowRgba: 'rgba(245, 197, 66, 0.36)', blurPx: 14 },
  },
  {
    id: 'unique',
    order: 6,
    labelKo: '유니크',
    variantKo: '앰버오렌지',
    hex: '#FF6D1A',
    glassToken: { bgRgba: 'rgba(255, 109, 26, 0.18)', borderRgba: 'rgba(255, 109, 26, 0.72)', glowRgba: 'rgba(255, 109, 26, 0.40)', blurPx: 16 },
  },
  {
    id: 'mythic',
    order: 7,
    labelKo: '신화',
    variantKo: '크림슨레드',
    hex: '#E53935',
    glassToken: { bgRgba: 'rgba(229, 57, 53, 0.20)', borderRgba: 'rgba(229, 57, 53, 0.78)', glowRgba: 'rgba(229, 57, 53, 0.46)', blurPx: 18 },
  },
]);

const RARITY_BY_ID = Object.freeze(Object.fromEntries(RARITY_TIERS.map((t) => [t.id, t])));

/** Accessory slots carry explicit no-3D-attachment flags (ring×2, amulet×1, belt×1). */
export const ACCESSORY_SLOT_POLICY = freezeDeep({
  ring1: { slotId: 'ring1', kind: 'ring', attach3dVisual: false, labelKo: '반지 1' },
  ring2: { slotId: 'ring2', kind: 'ring', attach3dVisual: false, labelKo: '반지 2' },
  amulet: { slotId: 'amulet', kind: 'amulet', attach3dVisual: false, labelKo: '목걸이' },
  belt: { slotId: 'belt', kind: 'belt', attach3dVisual: false, labelKo: '허리띠' },
});

export const VALID_EQUIP_SLOTS = Object.freeze([
  'head',
  'chest',
  'pants',
  'hands',
  'boots',
  'mainhand',
  'offhand',
  'shoulders',
  'ring1',
  'ring2',
  'amulet',
  'belt',
]);

export const ARDEN_GUARDIAN_SET = freezeDeep({
  setId: 'arden_guardian',
  nameKo: '아르덴 수호자 세트',
  rarityId: 'set',
  eligibleSlots: ['head', 'chest', 'pants', 'hands', 'boots', 'shoulders'],
  maxPieces: 6,
  tiers: [
    {
      threshold: 2,
      id: 'arden_2pc',
      labelKo: '2세트: 철벽의 숨결',
      bonuses: { defBonus: 24, maxHpPct: 0.06 },
    },
    {
      threshold: 4,
      id: 'arden_4pc',
      labelKo: '4세트: 수호자의 반사',
      bonuses: { defBonus: 42, blockChancePct: 0.12, staminaRegenPct: 0.10 },
    },
    {
      threshold: 6,
      id: 'arden_6pc',
      labelKo: '6세트: 아르덴의 불굴',
      bonuses: { atkBonus: 35, defBonus: 70, maxHpPct: 0.15, ccResistPct: 0.25 },
    },
  ],
});

const SET_REGISTRY = Object.freeze({
  [ARDEN_GUARDIAN_SET.setId]: ARDEN_GUARDIAN_SET,
});

export function getRarityTier(rarityId) {
  if (typeof rarityId !== 'string' || FORBIDDEN_KEYS.has(rarityId)) {
    return { ok: false, reason: 'INVALID_RARITY_ID' };
  }
  const tier = Object.prototype.hasOwnProperty.call(RARITY_BY_ID, rarityId) ? RARITY_BY_ID[rarityId] : null;
  if (!tier) return { ok: false, reason: 'UNKNOWN_RARITY_ID' };
  return { ok: true, tier };
}

export function getGlassToken(rarityId) {
  const res = getRarityTier(rarityId);
  if (!res.ok) return res;
  return { ok: true, rarityId: res.tier.id, hex: res.tier.hex, glassToken: res.tier.glassToken };
}

export function isAccessory3dAttached(slotId) {
  if (typeof slotId !== 'string' || FORBIDDEN_KEYS.has(slotId)) {
    return { ok: false, reason: 'INVALID_SLOT_ID' };
  }
  if (!Object.prototype.hasOwnProperty.call(ACCESSORY_SLOT_POLICY, slotId)) {
    return { ok: true, slotId, isAccessory: false, attach3dVisual: true };
  }
  return { ok: true, slotId, isAccessory: true, attach3dVisual: false };
}

/**
 * Evaluates active 2/4/6 set bonuses from an equipped map `{ slotId: item }`.
 * Rejects duplicate UIDs, unknown slots, wrong accessory bindings, or accessor traps.
 */
export function evaluateEquippedSets(equippedInput, options = {}) {
  if (!isPlainObject(equippedInput)) {
    return { ok: false, reason: 'INVALID_EQUIPPED_MAP' };
  }
  const prevActiveRaw = isPlainObject(options) ? safeOwn(options, 'previousActiveTierIds') : undefined;
  const prevActive = Array.isArray(prevActiveRaw) ? new Set(prevActiveRaw.filter((s) => typeof s === 'string')) : new Set();

  const seenUids = new Set();
  const pieceCounts = Object.create(null);
  const accessoryFlags = [];
  const validSlotSet = new Set(VALID_EQUIP_SLOTS);

  for (const slotId of Object.keys(equippedInput)) {
    if (FORBIDDEN_KEYS.has(slotId) || !validSlotSet.has(slotId)) {
      return { ok: false, reason: 'UNKNOWN_SLOT', slotId };
    }
    const item = safeOwn(equippedInput, slotId);
    if (item === null || item === undefined) continue;
    if (!isPlainObject(item)) {
      return { ok: false, reason: 'INVALID_ITEM_ENTRY', slotId };
    }

    const uid = safeOwn(item, 'uid');
    if (typeof uid !== 'string' || uid.trim() === '') {
      return { ok: false, reason: 'MISSING_ITEM_UID', slotId };
    }
    if (seenUids.has(uid)) {
      return { ok: false, reason: 'DUPLICATE_ITEM_UID', slotId, uid };
    }
    seenUids.add(uid);

    const rarityId = safeOwn(item, 'rarityId');
    if (rarityId !== undefined) {
      const tierRes = getRarityTier(rarityId);
      if (!tierRes.ok) return { ok: false, reason: tierRes.reason, slotId };
    }

    if (Object.prototype.hasOwnProperty.call(ACCESSORY_SLOT_POLICY, slotId)) {
      const policy = ACCESSORY_SLOT_POLICY[slotId];
      const itemKind = safeOwn(item, 'accessoryKind');
      if (itemKind !== undefined && itemKind !== policy.kind) {
        return { ok: false, reason: 'ACCESSORY_SLOT_MISMATCH', slotId, expected: policy.kind, received: itemKind };
      }
      accessoryFlags.push({ slotId, kind: policy.kind, attach3dVisual: false, uid });
    }

    const setId = safeOwn(item, 'setId');
    if (setId !== undefined && setId !== null) {
      if (typeof setId !== 'string' || FORBIDDEN_KEYS.has(setId)) {
        return { ok: false, reason: 'INVALID_SET_ID', slotId };
      }
      const setDef = Object.prototype.hasOwnProperty.call(SET_REGISTRY, setId) ? SET_REGISTRY[setId] : null;
      if (!setDef) return { ok: false, reason: 'UNKNOWN_SET_ID', slotId, setId };
      if (!setDef.eligibleSlots.includes(slotId)) {
        return { ok: false, reason: 'SET_SLOT_NOT_ELIGIBLE', slotId, setId };
      }
      pieceCounts[setId] = (pieceCounts[setId] || 0) + 1;
    }
  }

  const activeSets = [];
  const activeTierIds = [];
  const totals = { atkBonus: 0, defBonus: 0, maxHpPct: 0, blockChancePct: 0, staminaRegenPct: 0, ccResistPct: 0 };

  for (const setId of Object.keys(SET_REGISTRY)) {
    const def = SET_REGISTRY[setId];
    const count = pieceCounts[setId] || 0;
    const activeTiers = def.tiers.filter((t) => count >= t.threshold);
    for (const tier of activeTiers) {
      activeTierIds.push(tier.id);
      for (const [k, v] of Object.entries(tier.bonuses)) {
        totals[k] = Number(((totals[k] || 0) + v).toFixed(6));
      }
    }
    activeSets.push({
      setId: def.setId,
      nameKo: def.nameKo,
      equippedCount: count,
      maxPieces: def.maxPieces,
      activeThresholds: activeTiers.map((t) => t.threshold),
      activeTierIds: activeTiers.map((t) => t.id),
      activeLabelsKo: activeTiers.map((t) => t.labelKo),
    });
  }

  const activeSet = new Set(activeTierIds);
  const newlyLit = activeTierIds.filter((id) => !prevActive.has(id));
  const newlyDeactivated = [...prevActive].filter((id) => !activeSet.has(id));

  return freezeDeep({
    ok: true,
    verified: false,
    specId: SPEC_ID,
    moduleVersion: MODULE_VERSION,
    activeSets,
    activeTierIds,
    newlyLit,
    newlyDeactivated,
    bonuses: totals,
    accessoryFlags,
  });
}
