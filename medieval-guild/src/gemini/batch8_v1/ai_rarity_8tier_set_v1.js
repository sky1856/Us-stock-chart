/**
 * ai_rarity_8tier_set_v1.js — v1.2.0
 * Dark Salt Batch 8 — 8-tier rarity canon, glass-glow UI tokens, Arden Guardian 2/4/6 set engine,
 * and non-visual accessory slot guards (ring1/ring2/amulet/belt).
 *
 * v1.1.0 (DOT P1): a self-claimed `setId` no longer lights set bonuses.
 *   - Set pieces must exist in CANONICAL_SET_PIECE_REGISTRY (itemId -> slot/rarity/setId/setPieceId).
 *   - Every equipped item must match a caller-supplied owned-instance snapshot
 *     (uid + itemId + slot + rarityId + setId + setPieceId). No snapshot, no bonuses.
 *   - Rarity id aligned to the main game: `epic` (was `heroic`; `heroic` is a lookup-only alias).
 *     The 8 colours are unchanged.
 *   - Equip slots aligned to the main game 12 equipment + 2 potion contract:
 *     helm/cape/armor/pants/gloves/boots/weapon/offhand/belt/amulet/ring1/ring2
 *     (+ potion_hp/potion_mp, which are NOT equipment slots for this engine).
 *     Legacy ids (head/chest/hands/mainhand/shoulders/cloak) are rejected, not aliased.
 *   - Unknown slots, accessor properties and Proxy traps fail closed (never throw, never skip).
 *
 * v1.2.0 (DOT 8090573428): no logic change. ownedInstances remains a
 * caller-supplied snapshot calculation, so verified:false is correct and
 * stays. Before any wiring, the canonical set definition must be aligned
 * with the #823 / Batch 10 4/4 set canon and the slot/model mapping;
 * this module's 2/4/6 Arden registry is NOT yet that canon.
 *
 * Host integration is NOT connected: the owned-instance snapshot is caller-supplied and
 * therefore unverified. Results always carry `verified:false` / `hostVerified:false`
 * until the host item registry / ownership ledger is wired in and re-verified.
 *
 * Pure ES module: 0 imports, 0 external deps, 0 external URLs, 0 Math.random.
 */

export const MODULE_VERSION = '1.2.0';
export const SPEC_ID = 'dark_salt_rarity_8tier_set_v1';

export const HOST_INTEGRATION = Object.freeze({
  status: 'unverified',
  verified: false,
  applied: false,
  hostVerified: false,
  reason: 'HOST_ITEM_REGISTRY_NOT_CONNECTED',
  pendingAlignment: 'batch10_4of4_set_canon_and_slot_model_mapping',
});

const FORBIDDEN_KEYS = Object.freeze(new Set(['__proto__', 'constructor', 'prototype']));
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

const freezeDeep = (value) => {
  if (value === null || typeof value !== 'object') return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) freezeDeep(value[key]);
  return value;
};

/**
 * Snapshot a plain object through own-property descriptors only.
 * Accessors, symbol keys, hidden keys, non-plain prototypes and throwing
 * Proxy traps are all rejected; getters are never invoked.
 */
const snapshotPlainObject = (value) => {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return { ok: false, reason: 'NOT_PLAIN_OBJECT' };
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return { ok: false, reason: 'NOT_PLAIN_OBJECT' };
    }
    const keys = Reflect.ownKeys(value);
    const entries = new Map();
    for (const key of keys) {
      if (typeof key !== 'string') return { ok: false, reason: 'SYMBOL_KEY_NOT_ALLOWED' };
      if (FORBIDDEN_KEYS.has(key)) return { ok: false, reason: 'FORBIDDEN_KEY', key };
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc) return { ok: false, reason: 'INCONSISTENT_DESCRIPTOR', key };
      if ('get' in desc || 'set' in desc) return { ok: false, reason: 'ACCESSOR_NOT_ALLOWED', key };
      if (!desc.enumerable) return { ok: false, reason: 'HIDDEN_KEY_NOT_ALLOWED', key };
      entries.set(key, desc.value);
    }
    return { ok: true, entries };
  } catch {
    return { ok: false, reason: 'PROXY_OR_ACCESS_TRAP' };
  }
};

/** Snapshot a dense array through descriptors only (no getters, no holes, no extra keys). */
const snapshotArray = (value, maxLength) => {
  try {
    if (!Array.isArray(value)) return { ok: false, reason: 'NOT_ARRAY' };
    const lengthDesc = Object.getOwnPropertyDescriptor(value, 'length');
    if (!lengthDesc || 'get' in lengthDesc || 'set' in lengthDesc
      || !Number.isSafeInteger(lengthDesc.value) || lengthDesc.value < 0
      || lengthDesc.value > maxLength) {
      return { ok: false, reason: 'INVALID_ARRAY_LENGTH' };
    }
    const length = lengthDesc.value;
    const items = new Array(length);
    const seen = new Set();
    for (const key of Reflect.ownKeys(value)) {
      if (key === 'length') continue;
      if (typeof key !== 'string' || !/^(0|[1-9][0-9]*)$/.test(key)) {
        return { ok: false, reason: 'ARRAY_EXTRA_KEY_NOT_ALLOWED' };
      }
      const index = Number(key);
      if (index >= length) return { ok: false, reason: 'ARRAY_INDEX_OUT_OF_RANGE' };
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc) return { ok: false, reason: 'INCONSISTENT_DESCRIPTOR' };
      if ('get' in desc || 'set' in desc) return { ok: false, reason: 'ACCESSOR_NOT_ALLOWED' };
      if (!desc.enumerable) return { ok: false, reason: 'HIDDEN_KEY_NOT_ALLOWED' };
      items[index] = desc.value;
      seen.add(index);
    }
    if (seen.size !== length) return { ok: false, reason: 'SPARSE_ARRAY_NOT_ALLOWED' };
    return { ok: true, items };
  } catch {
    return { ok: false, reason: 'PROXY_OR_ACCESS_TRAP' };
  }
};

const isValidId = (value) => typeof value === 'string' && ID_PATTERN.test(value);

/** 8-tier rarity canon. Colours unchanged from v1.0.0; 4th id is main-game `epic`. */
export const RARITY_TIERS = freezeDeep([
  {
    id: 'common', order: 0, labelKo: '일반', hex: '#6B6B6B',
    glassToken: { bgRgba: 'rgba(107, 107, 107, 0.14)', borderRgba: 'rgba(107, 107, 107, 0.42)', glowRgba: 'rgba(107, 107, 107, 0.18)', blurPx: 8 },
  },
  {
    id: 'uncommon', order: 1, labelKo: '고급', variantKo: '웜브론즈', hex: '#C29B61',
    glassToken: { bgRgba: 'rgba(194, 155, 97, 0.16)', borderRgba: 'rgba(194, 155, 97, 0.50)', glowRgba: 'rgba(194, 155, 97, 0.24)', blurPx: 10 },
  },
  {
    id: 'rare', order: 2, labelKo: '희귀', hex: '#3B82F6',
    glassToken: { bgRgba: 'rgba(59, 130, 246, 0.16)', borderRgba: 'rgba(59, 130, 246, 0.54)', glowRgba: 'rgba(59, 130, 246, 0.28)', blurPx: 12 },
  },
  {
    id: 'epic', order: 3, labelKo: '영웅', hex: '#A855F7',
    glassToken: { bgRgba: 'rgba(168, 85, 247, 0.17)', borderRgba: 'rgba(168, 85, 247, 0.58)', glowRgba: 'rgba(168, 85, 247, 0.30)', blurPx: 12 },
  },
  {
    id: 'set', order: 4, labelKo: '세트', variantKo: '에메랄드', hex: '#10D97E',
    glassToken: { bgRgba: 'rgba(16, 217, 126, 0.17)', borderRgba: 'rgba(16, 217, 126, 0.62)', glowRgba: 'rgba(16, 217, 126, 0.34)', blurPx: 14 },
  },
  {
    id: 'legendary', order: 5, labelKo: '전설', variantKo: '브라이트골드', hex: '#F5C542',
    glassToken: { bgRgba: 'rgba(245, 197, 66, 0.18)', borderRgba: 'rgba(245, 197, 66, 0.68)', glowRgba: 'rgba(245, 197, 66, 0.36)', blurPx: 14 },
  },
  {
    id: 'unique', order: 6, labelKo: '유니크', variantKo: '앰버오렌지', hex: '#FF6D1A',
    glassToken: { bgRgba: 'rgba(255, 109, 26, 0.18)', borderRgba: 'rgba(255, 109, 26, 0.72)', glowRgba: 'rgba(255, 109, 26, 0.40)', blurPx: 16 },
  },
  {
    id: 'mythic', order: 7, labelKo: '신화', variantKo: '크림슨레드', hex: '#E53935',
    glassToken: { bgRgba: 'rgba(229, 57, 53, 0.20)', borderRgba: 'rgba(229, 57, 53, 0.78)', glowRgba: 'rgba(229, 57, 53, 0.46)', blurPx: 18 },
  },
]);

const RARITY_BY_ID = Object.freeze(Object.fromEntries(RARITY_TIERS.map((t) => [t.id, t])));
/** Lookup-only legacy alias. Item/owned records must carry the canonical id (`epic`). */
export const RARITY_ID_ALIASES = Object.freeze({ heroic: 'epic' });

/** Main-game slot contract: 12 equipment + 2 potion. */
export const VALID_EQUIP_SLOTS = Object.freeze([
  'helm', 'cape', 'armor', 'pants', 'gloves', 'boots',
  'weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2',
]);
export const POTION_SLOTS = Object.freeze(['potion_hp', 'potion_mp']);
export const ALL_SLOTS = Object.freeze([...VALID_EQUIP_SLOTS, ...POTION_SLOTS]);
export const SHARED_EQUIP_SPEC = freezeDeep({
  equipmentSlots: [...VALID_EQUIP_SLOTS],
  potionSlots: [...POTION_SLOTS],
  equipmentCount: 12,
  potionCount: 2,
  hostVerified: false,
});
/** Migration reference only — these ids are rejected by evaluateEquippedSets. */
export const LEGACY_SLOT_ALIASES = Object.freeze({
  head: 'helm', chest: 'armor', hands: 'gloves',
  mainhand: 'weapon', shoulders: 'cape', cloak: 'cape',
});

/** Accessory slots carry explicit no-3D-attachment flags (ring×2, amulet×1, belt×1). */
export const ACCESSORY_SLOT_POLICY = freezeDeep({
  ring1: { slotId: 'ring1', kind: 'ring', attach3dVisual: false, labelKo: '반지 1' },
  ring2: { slotId: 'ring2', kind: 'ring', attach3dVisual: false, labelKo: '반지 2' },
  amulet: { slotId: 'amulet', kind: 'amulet', attach3dVisual: false, labelKo: '목걸이' },
  belt: { slotId: 'belt', kind: 'belt', attach3dVisual: false, labelKo: '허리띠' },
});

export const ARDEN_GUARDIAN_SET = freezeDeep({
  setId: 'arden_guardian',
  nameKo: '아르덴 수호자 세트',
  rarityId: 'set',
  eligibleSlots: ['helm', 'armor', 'pants', 'gloves', 'boots', 'cape'],
  maxPieces: 6,
  tiers: [
    {
      threshold: 2, id: 'arden_2pc', labelKo: '2세트: 철벽의 숨결',
      bonuses: { defBonus: 24, maxHpPct: 0.06 },
    },
    {
      threshold: 4, id: 'arden_4pc', labelKo: '4세트: 수호자의 반사',
      bonuses: { defBonus: 42, blockChancePct: 0.12, staminaRegenPct: 0.10 },
    },
    {
      threshold: 6, id: 'arden_6pc', labelKo: '6세트: 아르덴의 불굴',
      bonuses: { atkBonus: 35, defBonus: 70, maxHpPct: 0.15, ccResistPct: 0.25 },
    },
  ],
});

const SET_REGISTRY = Object.freeze({
  [ARDEN_GUARDIAN_SET.setId]: ARDEN_GUARDIAN_SET,
});

/**
 * Canonical set-piece registry: the ONLY itemIds that may count toward a set.
 * Any other itemId claiming a setId/setPieceId (or rarity `set`) is rejected.
 * Pending host item-registry alignment — unverified (see HOST_INTEGRATION).
 */
export const CANONICAL_SET_PIECE_REGISTRY = freezeDeep({
  arden_guardian_helm: {
    itemId: 'arden_guardian_helm', setPieceId: 'arden_guardian_helm_piece',
    setId: 'arden_guardian', slot: 'helm', rarityId: 'set', nameKo: '아르덴 수호자 투구',
  },
  arden_guardian_armor: {
    itemId: 'arden_guardian_armor', setPieceId: 'arden_guardian_armor_piece',
    setId: 'arden_guardian', slot: 'armor', rarityId: 'set', nameKo: '아르덴 수호자 갑옷',
  },
  arden_guardian_pants: {
    itemId: 'arden_guardian_pants', setPieceId: 'arden_guardian_pants_piece',
    setId: 'arden_guardian', slot: 'pants', rarityId: 'set', nameKo: '아르덴 수호자 바지',
  },
  arden_guardian_gloves: {
    itemId: 'arden_guardian_gloves', setPieceId: 'arden_guardian_gloves_piece',
    setId: 'arden_guardian', slot: 'gloves', rarityId: 'set', nameKo: '아르덴 수호자 장갑',
  },
  arden_guardian_boots: {
    itemId: 'arden_guardian_boots', setPieceId: 'arden_guardian_boots_piece',
    setId: 'arden_guardian', slot: 'boots', rarityId: 'set', nameKo: '아르덴 수호자 신발',
  },
  arden_guardian_cape: {
    itemId: 'arden_guardian_cape', setPieceId: 'arden_guardian_cape_piece',
    setId: 'arden_guardian', slot: 'cape', rarityId: 'set', nameKo: '아르덴 수호자 망토',
  },
});

const ZERO_BONUSES = Object.freeze({
  atkBonus: 0, defBonus: 0, maxHpPct: 0,
  blockChancePct: 0, staminaRegenPct: 0, ccResistPct: 0,
});

const fail = (reason, extra = {}) => freezeDeep({
  ok: false,
  reason,
  verified: false,
  hostVerified: false,
  specId: SPEC_ID,
  moduleVersion: MODULE_VERSION,
  activeSets: [],
  activeTierIds: [],
  newlyLit: [],
  newlyDeactivated: [],
  bonuses: { ...ZERO_BONUSES },
  accessoryFlags: [],
  ...extra,
});

export function getRarityTier(rarityId) {
  if (typeof rarityId !== 'string' || FORBIDDEN_KEYS.has(rarityId)) {
    return { ok: false, reason: 'INVALID_RARITY_ID' };
  }
  const aliasOf = Object.prototype.hasOwnProperty.call(RARITY_ID_ALIASES, rarityId)
    ? RARITY_ID_ALIASES[rarityId] : null;
  const canonicalId = aliasOf || rarityId;
  const tier = Object.prototype.hasOwnProperty.call(RARITY_BY_ID, canonicalId)
    ? RARITY_BY_ID[canonicalId] : null;
  if (!tier) return { ok: false, reason: 'UNKNOWN_RARITY_ID' };
  return { ok: true, tier, canonicalId, aliasUsed: aliasOf ? rarityId : null };
}

export function getGlassToken(rarityId) {
  const res = getRarityTier(rarityId);
  if (!res.ok) return res;
  return {
    ok: true, rarityId: res.tier.id, canonicalId: res.canonicalId,
    aliasUsed: res.aliasUsed, hex: res.tier.hex, glassToken: res.tier.glassToken,
  };
}

export function isAccessory3dAttached(slotId) {
  if (typeof slotId !== 'string' || FORBIDDEN_KEYS.has(slotId)) {
    return { ok: false, reason: 'INVALID_SLOT_ID', attach3dVisual: false };
  }
  if (Object.prototype.hasOwnProperty.call(ACCESSORY_SLOT_POLICY, slotId)) {
    return { ok: true, slotId, isAccessory: true, attach3dVisual: false };
  }
  if (POTION_SLOTS.includes(slotId)) {
    return { ok: true, slotId, isAccessory: false, isPotionSlot: true, attach3dVisual: false };
  }
  if (VALID_EQUIP_SLOTS.includes(slotId)) {
    return { ok: true, slotId, isAccessory: false, attach3dVisual: true };
  }
  return { ok: false, reason: 'UNKNOWN_SLOT', slotId, attach3dVisual: false };
}

const ITEM_KEYS = new Set([
  'uid', 'itemId', 'slot', 'rarityId', 'setId', 'setPieceId', 'accessoryKind',
]);
const OWNED_KEYS = new Set(['uid', 'itemId', 'slot', 'rarityId', 'setId', 'setPieceId']);
const OPTION_KEYS = new Set(['previousActiveTierIds', 'ownedInstances']);

/**
 * Validate one item/owned record snapshot against the canonical contract.
 * Returns a normalized record or a fail() result. `slotId` is the equipped
 * map key for equipped items, null for owned-snapshot entries.
 */
const validateItemRecord = (raw, slotId, allowedKeys) => {
  const snap = snapshotPlainObject(raw);
  if (!snap.ok) return { error: fail(snap.reason === 'NOT_PLAIN_OBJECT' ? 'INVALID_ITEM_ENTRY' : snap.reason, { slotId }) };
  for (const key of snap.entries.keys()) {
    if (!allowedKeys.has(key)) return { error: fail('UNKNOWN_ITEM_FIELD', { slotId, field: key }) };
  }
  const get = (key) => (snap.entries.has(key) ? snap.entries.get(key) : undefined);
  const uid = get('uid');
  const itemId = get('itemId');
  const recordSlot = get('slot');
  const rarityId = get('rarityId');
  const setId = get('setId') ?? null;
  const setPieceId = get('setPieceId') ?? null;
  const accessoryKind = get('accessoryKind') ?? null;

  if (!isValidId(uid)) return { error: fail('MISSING_ITEM_UID', { slotId }) };
  if (!isValidId(itemId)) return { error: fail('MISSING_ITEM_ID', { slotId }) };
  if (slotId !== null && recordSlot !== undefined && recordSlot !== slotId) {
    return { error: fail('ITEM_SLOT_MISMATCH', { slotId, received: typeof recordSlot === 'string' ? recordSlot : null }) };
  }
  const effectiveSlot = slotId !== null ? slotId : recordSlot;
  if (typeof effectiveSlot !== 'string' || !VALID_EQUIP_SLOTS.includes(effectiveSlot)) {
    return { error: fail(POTION_SLOTS.includes(effectiveSlot) ? 'POTION_SLOT_NOT_EQUIPMENT' : 'UNKNOWN_SLOT', { slotId: effectiveSlot ?? slotId }) };
  }
  if (typeof rarityId !== 'string' || FORBIDDEN_KEYS.has(rarityId)) {
    return { error: fail('INVALID_RARITY_ID', { slotId: effectiveSlot }) };
  }
  if (!Object.prototype.hasOwnProperty.call(RARITY_BY_ID, rarityId)) {
    // Includes the lookup-only alias `heroic`: records must use canonical `epic`.
    return { error: fail('UNKNOWN_RARITY_ID', { slotId: effectiveSlot, rarityId }) };
  }
  if ((setId === null) !== (setPieceId === null)) {
    return { error: fail('SET_CLAIM_INCOMPLETE', { slotId: effectiveSlot }) };
  }
  if (setId !== null && (!isValidId(setId) || !isValidId(setPieceId))) {
    return { error: fail('INVALID_SET_ID', { slotId: effectiveSlot }) };
  }

  const canonical = Object.prototype.hasOwnProperty.call(CANONICAL_SET_PIECE_REGISTRY, itemId)
    ? CANONICAL_SET_PIECE_REGISTRY[itemId] : null;

  if (canonical) {
    // A canonical set piece cannot be disguised as common/non-set, nor moved.
    if (rarityId !== canonical.rarityId) {
      return { error: fail('SET_PIECE_RARITY_MISMATCH', { slotId: effectiveSlot, itemId, expected: canonical.rarityId, received: rarityId }) };
    }
    if (setId !== canonical.setId || setPieceId !== canonical.setPieceId) {
      return { error: fail('SET_PIECE_CLAIM_MISMATCH', { slotId: effectiveSlot, itemId }) };
    }
    if (effectiveSlot !== canonical.slot) {
      return { error: fail('SET_PIECE_SLOT_MISMATCH', { slotId: effectiveSlot, itemId, expected: canonical.slot }) };
    }
  } else if (setId !== null) {
    // Arbitrary / self-claimed set piece: not in the canonical registry.
    if (!Object.prototype.hasOwnProperty.call(SET_REGISTRY, setId)) {
      return { error: fail('UNKNOWN_SET_ID', { slotId: effectiveSlot, setId }) };
    }
    return { error: fail('ARBITRARY_SET_PIECE_BLOCKED', { slotId: effectiveSlot, itemId, setId, setPieceId }) };
  } else if (rarityId === 'set') {
    return { error: fail('SET_RARITY_WITHOUT_CANONICAL_PIECE', { slotId: effectiveSlot, itemId }) };
  }

  if (Object.prototype.hasOwnProperty.call(ACCESSORY_SLOT_POLICY, effectiveSlot)) {
    const policy = ACCESSORY_SLOT_POLICY[effectiveSlot];
    if (accessoryKind !== null && accessoryKind !== policy.kind) {
      return { error: fail('ACCESSORY_SLOT_MISMATCH', { slotId: effectiveSlot, expected: policy.kind, received: typeof accessoryKind === 'string' ? accessoryKind : null }) };
    }
  } else if (accessoryKind !== null) {
    return { error: fail('ACCESSORY_KIND_ON_NON_ACCESSORY_SLOT', { slotId: effectiveSlot }) };
  }

  return {
    record: {
      uid, itemId, slot: effectiveSlot, rarityId, setId, setPieceId,
      accessoryKind, isCanonicalSetPiece: canonical !== null,
    },
  };
};

/**
 * Evaluates active 2/4/6 set bonuses from an equipped map `{ slotId: item }`.
 *
 * item: { uid, itemId, rarityId, slot?, setId?, setPieceId?, accessoryKind? }
 * options.ownedInstances: host ownership snapshot
 *   [{ uid, itemId, slot, rarityId, setId?, setPieceId? }] — required whenever
 *   anything is equipped; every equipped uid must match its owned record
 *   field-for-field. The snapshot is caller-supplied, so the result stays
 *   `verified:false` until the host ledger is connected.
 * options.previousActiveTierIds: known tier ids only, for newlyLit/deactivated.
 *
 * Any validation failure returns ok:false with zeroed bonuses (fail-closed).
 */
export function evaluateEquippedSets(equippedInput, options = {}) {
  const equippedSnap = snapshotPlainObject(equippedInput);
  if (!equippedSnap.ok) {
    return fail(equippedSnap.reason === 'NOT_PLAIN_OBJECT' ? 'INVALID_EQUIPPED_MAP' : equippedSnap.reason);
  }
  const optionsSnap = snapshotPlainObject(options);
  if (!optionsSnap.ok) return fail('INVALID_OPTIONS');
  for (const key of optionsSnap.entries.keys()) {
    if (!OPTION_KEYS.has(key)) return fail('UNKNOWN_OPTION', { field: key });
  }

  const knownTierIds = new Set(
    Object.values(SET_REGISTRY).flatMap((def) => def.tiers.map((t) => t.id)),
  );
  let prevActive = new Set();
  if (optionsSnap.entries.has('previousActiveTierIds')) {
    const prevSnap = snapshotArray(optionsSnap.entries.get('previousActiveTierIds'), 64);
    if (!prevSnap.ok) return fail('INVALID_PREVIOUS_ACTIVE_TIER_IDS');
    for (const id of prevSnap.items) {
      if (typeof id !== 'string' || !knownTierIds.has(id)) {
        return fail('UNKNOWN_PREVIOUS_TIER_ID', { tierId: typeof id === 'string' ? id : null });
      }
      if (prevActive.has(id)) return fail('DUPLICATE_PREVIOUS_TIER_ID', { tierId: id });
      prevActive.add(id);
    }
  }

  // Owned-instance snapshot: validate every entry, reject duplicate uids and
  // duplicate canonical set pieces before trusting any of it for matching.
  let ownedByUid = null;
  if (optionsSnap.entries.has('ownedInstances')) {
    const ownedSnap = snapshotArray(optionsSnap.entries.get('ownedInstances'), 4096);
    if (!ownedSnap.ok) return fail('INVALID_OWNED_INSTANCES');
    ownedByUid = new Map();
    const ownedPieceIds = new Set();
    for (const rawOwned of ownedSnap.items) {
      const { record, error } = validateItemRecord(rawOwned, null, OWNED_KEYS);
      if (error) return error;
      if (ownedByUid.has(record.uid)) {
        return fail('DUPLICATE_OWNED_UID', { uid: record.uid });
      }
      if (record.isCanonicalSetPiece) {
        if (ownedPieceIds.has(record.setPieceId)) {
          return fail('DUPLICATE_SET_PIECE', { setPieceId: record.setPieceId });
        }
        ownedPieceIds.add(record.setPieceId);
      }
      ownedByUid.set(record.uid, record);
    }
  }

  const seenUids = new Set();
  const seenPieceIds = new Set();
  const pieceCounts = Object.create(null);
  const accessoryFlags = [];
  let equippedCount = 0;

  for (const [slotId, item] of equippedSnap.entries) {
    if (POTION_SLOTS.includes(slotId)) return fail('POTION_SLOT_NOT_EQUIPMENT', { slotId });
    if (!VALID_EQUIP_SLOTS.includes(slotId)) return fail('UNKNOWN_SLOT', { slotId });
    if (item === null || item === undefined) continue;
    equippedCount += 1;

    const { record, error } = validateItemRecord(item, slotId, ITEM_KEYS);
    if (error) return error;

    if (seenUids.has(record.uid)) {
      return fail('DUPLICATE_ITEM_UID', { slotId, uid: record.uid });
    }
    seenUids.add(record.uid);
    if (record.isCanonicalSetPiece) {
      if (seenPieceIds.has(record.setPieceId)) {
        return fail('DUPLICATE_SET_PIECE', { slotId, setPieceId: record.setPieceId });
      }
      seenPieceIds.add(record.setPieceId);
    }

    if (ownedByUid === null) {
      return fail('OWNED_INSTANCE_REGISTRY_REQUIRED', { slotId, uid: record.uid });
    }
    const owned = ownedByUid.get(record.uid);
    if (!owned) return fail('OWNED_INSTANCE_NOT_FOUND', { slotId, uid: record.uid });
    if (owned.itemId !== record.itemId || owned.slot !== record.slot
      || owned.rarityId !== record.rarityId || owned.setId !== record.setId
      || owned.setPieceId !== record.setPieceId) {
      return fail('OWNED_INSTANCE_MISMATCH', { slotId, uid: record.uid });
    }

    if (Object.prototype.hasOwnProperty.call(ACCESSORY_SLOT_POLICY, slotId)) {
      const policy = ACCESSORY_SLOT_POLICY[slotId];
      accessoryFlags.push({ slotId, kind: policy.kind, attach3dVisual: false, uid: record.uid });
    }
    if (record.isCanonicalSetPiece) {
      pieceCounts[record.setId] = (pieceCounts[record.setId] || 0) + 1;
    }
  }

  const activeSets = [];
  const activeTierIds = [];
  const totals = { ...ZERO_BONUSES };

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
  return freezeDeep({
    ok: true,
    verified: false,
    applied: false,
    hostVerified: false,
    ownershipSource: ownedByUid === null ? 'none' : 'caller_supplied_snapshot_unverified',
    specId: SPEC_ID,
    moduleVersion: MODULE_VERSION,
    equippedCount,
    activeSets,
    activeTierIds,
    newlyLit: activeTierIds.filter((id) => !prevActive.has(id)),
    newlyDeactivated: [...prevActive].filter((id) => !activeSet.has(id)),
    bonuses: totals,
    accessoryFlags,
  });
}
