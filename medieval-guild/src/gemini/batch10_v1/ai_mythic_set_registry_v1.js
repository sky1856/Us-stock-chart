// ai_mythic_set_registry_v1.js
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// Arden Guardian (4/4) & Dragonscale Mythic (4/4) set codex + unique option dedup calculator
// Aligned with canonical 8-tier rarity IDs including 'epic' (#A855F7)
//
// Security notes (#839):
// - instanceUid is only a caller-supplied label. It is never ownership proof.
//   Until a separate ownership check exists, every result is verified=false and
//   computed bonuses/unique options are provisional only (verified* lists empty).
// - The equipped list is read exclusively from own-property descriptors
//   (snapshot). Index/length/iterator getters are never executed; holes,
//   extra own keys, custom iterators, non-Array prototypes and throwing
//   descriptor traps (e.g. hostile Proxies) fail closed.
// - Equipment uses the 12+2 slot layout (12 main slots + ring1/ring2).
// - '기사단 맹세' (knight_oath) is a distinct set and is NOT registered here;
//   it is never counted as 아르덴 수호자 (arden_guardian).

export const MODULE_ID = 'ai_mythic_set_registry_v1';
export const MODULE_VERSION = '1.1.0';

export const RARITY_8TIER_IDS = Object.freeze([
  'common',
  'uncommon',
  'rare',
  'epic',
  'set',
  'legendary',
  'unique',
  'mythic',
]);

export const RARITY_COLORS = Object.freeze({
  common: '#6B6B6B',
  uncommon: '#C29B61',
  rare: '#3B82F6',
  epic: '#A855F7',
  set: '#10D97E',
  legendary: '#F5C542',
  unique: '#FF6D1A',
  mythic: '#E53935',
});

// Set-piece armor slots for the two registered 4-piece sets (unchanged, compat).
export const VALID_ARMOR_SLOTS = Object.freeze(['helm', 'armor', 'gloves', 'boots']);

// All armor-type slots in the 12+2 layout (pants included).
export const ARMOR_SLOTS = Object.freeze(['helm', 'armor', 'pants', 'gloves', 'boots']);

// 12+2 layout: 12 equipment slots (ring1/ring2 included) + 2 potion slots.
export const EQUIPMENT_MAIN_SLOTS = Object.freeze([
  'weapon',
  'offhand',
  'helm',
  'armor',
  'pants',
  'gloves',
  'boots',
  'belt',
  'cloak',
  'amulet',
]);
export const EQUIPMENT_RING_SLOTS = Object.freeze(['ring1', 'ring2']);
export const EQUIPMENT_POTION_SLOTS = Object.freeze(['potion1', 'potion2']);
export const VALID_EQUIPMENT_SLOTS = Object.freeze([
  ...EQUIPMENT_MAIN_SLOTS,
  ...EQUIPMENT_RING_SLOTS,
]);
export const MAX_EQUIPPED_ITEMS = VALID_EQUIPMENT_SLOTS.length; // 12

// Distinct set, intentionally not part of this registry (see header).
export const KNIGHT_OATH_SET_ID = 'knight_oath';

export const SET_CODEX = Object.freeze({
  arden_guardian: Object.freeze({
    setId: 'arden_guardian',
    label: '아르덴 수호자 세트',
    rarityId: 'set',
    totalPieces: 4,
    isKnightOathSet: false,
    distinctFrom: Object.freeze([KNIGHT_OATH_SET_ID]),
    pieces: Object.freeze({
      arden_helm: Object.freeze({ pieceId: 'arden_helm', setId: 'arden_guardian', slot: 'helm', rarityId: 'set' }),
      arden_armor: Object.freeze({ pieceId: 'arden_armor', setId: 'arden_guardian', slot: 'armor', rarityId: 'set' }),
      arden_gloves: Object.freeze({ pieceId: 'arden_gloves', setId: 'arden_guardian', slot: 'gloves', rarityId: 'set' }),
      arden_boots: Object.freeze({ pieceId: 'arden_boots', setId: 'arden_guardian', slot: 'boots', rarityId: 'set' }),
    }),
    bonuses: Object.freeze([
      Object.freeze({ pieces: 2, optionId: 'arden_2pc_bastion', stats: Object.freeze({ def: 24, maxHpPct: 6 }) }),
      Object.freeze({ pieces: 4, optionId: 'arden_4pc_aegis', stats: Object.freeze({ def: 48, blockPct: 12 }) }),
    ]),
  }),
  dragonscale_mythic: Object.freeze({
    setId: 'dragonscale_mythic',
    label: '용비늘 신화 세트',
    rarityId: 'mythic',
    totalPieces: 4,
    isKnightOathSet: false,
    distinctFrom: Object.freeze([KNIGHT_OATH_SET_ID]),
    pieces: Object.freeze({
      dragon_helm: Object.freeze({ pieceId: 'dragon_helm', setId: 'dragonscale_mythic', slot: 'helm', rarityId: 'mythic' }),
      dragon_armor: Object.freeze({ pieceId: 'dragon_armor', setId: 'dragonscale_mythic', slot: 'armor', rarityId: 'mythic' }),
      dragon_gloves: Object.freeze({ pieceId: 'dragon_gloves', setId: 'dragonscale_mythic', slot: 'gloves', rarityId: 'mythic' }),
      dragon_boots: Object.freeze({ pieceId: 'dragon_boots', setId: 'dragonscale_mythic', slot: 'boots', rarityId: 'mythic' }),
    }),
    bonuses: Object.freeze([
      Object.freeze({ pieces: 2, optionId: 'dragon_2pc_scales', stats: Object.freeze({ fireResistPct: 25, atkPct: 10 }) }),
      Object.freeze({ pieces: 4, optionId: 'dragon_4pc_sovereign', stats: Object.freeze({ atkPct: 22, critDmgPct: 30 }) }),
    ]),
  }),
});

// A unique option may only activate on an eligible item:
// a codex-verified set piece, or a non-set legendary/unique/mythic item,
// and only in a slot the option is bound to. Anything else (e.g. a common
// item self-declaring uniqueOptionId, or the option in a wrong slot) is
// blocked explicitly instead of silently activating or being dropped.
export const UNIQUE_OPTION_ELIGIBLE_RARITIES = Object.freeze([
  'set',
  'legendary',
  'unique',
  'mythic',
]);

export const UNIQUE_OPTIONS = Object.freeze({
  ember_surge: Object.freeze({
    id: 'ember_surge',
    label: '불씨 폭주',
    fireDmgPct: 15,
    allowedSlots: Object.freeze(['weapon', 'offhand', 'helm', 'armor', 'gloves', 'amulet', 'ring1', 'ring2']),
  }),
  iron_resolve: Object.freeze({
    id: 'iron_resolve',
    label: '강철 의지',
    damageReducePct: 8,
    allowedSlots: Object.freeze(['helm', 'armor', 'pants', 'gloves', 'boots', 'offhand', 'belt', 'cloak', 'amulet']),
  }),
  swift_step: Object.freeze({
    id: 'swift_step',
    label: '신속의 발걸음',
    moveSpeedPct: 10,
    allowedSlots: Object.freeze(['boots', 'pants', 'gloves', 'cloak', 'belt', 'ring1', 'ring2']),
  }),
});

const INSTANCE_UID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const RESERVED_UIDS = new Set(['__proto__', 'constructor', 'prototype']);
const KNIGHT_OATH_ALIASES = new Set([KNIGHT_OATH_SET_ID, 'knights_oath', '기사단_맹세', '기사단맹세']);

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  try {
    const proto = Object.getPrototypeOf(v);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

// Read one own data property via its descriptor only; accessors fail closed
// and are never invoked.
function readOwnData(obj, key) {
  if (!isPlainObject(obj)) return { ok: false, exists: false, value: undefined };
  let desc;
  try {
    desc = Object.getOwnPropertyDescriptor(obj, key);
  } catch {
    return { ok: false, exists: false, value: undefined };
  }
  if (!desc) return { ok: true, exists: false, value: undefined };
  if ('get' in desc || 'set' in desc) return { ok: false, exists: true, value: undefined };
  return { ok: true, exists: true, value: desc.value };
}

function isSafeString(v, maxLen = 64) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen;
}

function isValidInstanceUid(v) {
  return isSafeString(v) && INSTANCE_UID_PATTERN.test(v) && !RESERVED_UIDS.has(v);
}

function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Object.isFrozen(obj)) return obj;
  for (const key of Object.keys(obj)) {
    deepFreeze(obj[key]);
  }
  return Object.freeze(obj);
}

function failure(reason) {
  return deepFreeze({
    ok: false,
    reason,
    verified: false,
    ownershipVerified: false,
    verificationStatus: 'UNVERIFIED_OWNERSHIP',
  });
}

// Snapshot an equipped-items array from own-property descriptors only.
// Never reads arr[i], arr.length, or arr[Symbol.iterator] through property
// access, so index/length/iterator getters cannot run. Fail-closed on:
// non-array, non-Array.prototype prototype (subclass/custom iterator),
// holes, accessor indices, extra own keys (incl. own Symbol.iterator),
// non-canonical length, oversize lists, and throwing descriptor traps.
function snapshotEquippedItems(equippedItems) {
  let descriptors;
  let ownKeys;
  try {
    if (!Array.isArray(equippedItems)) return { ok: false, reason: 'INVALID_EQUIPPED_LIST' };
    if (Object.getPrototypeOf(equippedItems) !== Array.prototype) {
      return { ok: false, reason: 'INVALID_EQUIPPED_LIST' };
    }
    descriptors = Object.getOwnPropertyDescriptors(equippedItems);
    ownKeys = Reflect.ownKeys(descriptors);
  } catch {
    return { ok: false, reason: 'INVALID_EQUIPPED_LIST' };
  }

  const lengthDesc = descriptors.length;
  if (
    !lengthDesc ||
    'get' in lengthDesc ||
    'set' in lengthDesc ||
    !Number.isInteger(lengthDesc.value) ||
    lengthDesc.value < 0 ||
    lengthDesc.value > MAX_EQUIPPED_ITEMS
  ) {
    return { ok: false, reason: 'INVALID_EQUIPPED_LIST' };
  }
  const length = lengthDesc.value;

  // Only 'length' + canonical indices 0..length-1 may exist as own keys.
  for (const key of ownKeys) {
    if (key === 'length') continue;
    if (
      typeof key !== 'string' ||
      !/^(0|[1-9][0-9]*)$/.test(key) ||
      Number(key) >= length
    ) {
      return { ok: false, reason: 'INVALID_EQUIPPED_LIST' };
    }
  }
  const items = [];
  for (let i = 0; i < length; i += 1) {
    const desc = descriptors[String(i)];
    if (!desc) return { ok: false, reason: 'EQUIPPED_LIST_HOLE' };
    if ('get' in desc || 'set' in desc) {
      return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    }
    if (desc.enumerable !== true) return { ok: false, reason: 'INVALID_EQUIPPED_LIST' };
    items.push(desc.value);
  }
  return { ok: true, items };
}

export function getCanonicalRarity(rarityId) {
  if (!isSafeString(rarityId) || !RARITY_8TIER_IDS.includes(rarityId)) return null;
  return deepFreeze({ id: rarityId, colorHex: RARITY_COLORS[rarityId] });
}

export function evaluateEquippedSetsAndUniques(equippedItems) {
  const snapshot = snapshotEquippedItems(equippedItems);
  if (!snapshot.ok) return failure(snapshot.reason);

  const seenInstanceUids = new Set();
  const seenSlots = new Set();
  const seenPieceIds = new Set();
  const setCounts = { arden_guardian: 0, dragonscale_mythic: 0 };
  const activeUniqueOptionIds = [];
  const blockedDuplicateOptions = [];
  const blockedUniqueOptions = [];
  const ignoredSelfDeclaredVerifications = [];
  const equippedSlots = [];
  const seenUniqueOptions = new Set();

  for (const item of snapshot.items) {
    if (!isPlainObject(item)) return failure('INVALID_ITEM_ENTRY');

    const uidR = readOwnData(item, 'instanceUid');
    const slotR = readOwnData(item, 'slot');
    const rarityR = readOwnData(item, 'rarityId');
    const setIdR = readOwnData(item, 'setId');
    const pieceIdR = readOwnData(item, 'pieceId');
    const uniqueOptR = readOwnData(item, 'uniqueOptionId');
    const verifiedR = readOwnData(item, 'verified');
    const ownershipR = readOwnData(item, 'ownershipVerified');

    if (
      !uidR.ok || !slotR.ok || !rarityR.ok || !setIdR.ok || !pieceIdR.ok ||
      !uniqueOptR.ok || !verifiedR.ok || !ownershipR.ok
    ) {
      return failure('ACCESSOR_PROPERTY_FORBIDDEN');
    }
    // Forged/malformed instanceUid never activates anything.
    if (!isValidInstanceUid(uidR.value) || !isSafeString(slotR.value) || !isSafeString(rarityR.value)) {
      return failure('INVALID_ITEM_FIELDS');
    }
    if (!RARITY_8TIER_IDS.includes(rarityR.value)) return failure('UNKNOWN_RARITY_ID');
    // 12+2 slot layout: unknown slots (incl. legacy/invented ones) fail closed.
    if (!VALID_EQUIPMENT_SLOTS.includes(slotR.value)) return failure('UNKNOWN_EQUIPMENT_SLOT');
    if (seenInstanceUids.has(uidR.value)) return failure('DUPLICATE_INSTANCE_UID');
    seenInstanceUids.add(uidR.value);
    // One item per slot across the whole loadout, set or not
    // (ring1/ring2 are distinct slots; amulet is not a ring).
    if (seenSlots.has(slotR.value)) return failure('DUPLICATE_EQUIPMENT_SLOT');
    seenSlots.add(slotR.value);
    equippedSlots.push(slotR.value);

    // Self-declared verification is untrusted: ignore it, stay verified=false.
    if (verifiedR.value === true || ownershipR.value === true) {
      ignoredSelfDeclaredVerifications.push(uidR.value);
    }

    const hasSetId = setIdR.exists && setIdR.value !== null && setIdR.value !== undefined;
    const hasPieceId = pieceIdR.exists && pieceIdR.value !== null && pieceIdR.value !== undefined;
    let isCodexSetPiece = false;

    // A 'set'-rarity item without setId/pieceId must not be silently
    // excluded from set counting; surface it explicitly.
    if (rarityR.value === 'set' && !hasSetId) return failure('MISSING_SET_ID_FOR_SET_RARITY');
    if (hasPieceId && !hasSetId) return failure('ORPHAN_PIECE_ID');

    // Strictly verify set membership against codex (prevents a common item
    // self-declaring setId, and a forged uid borrowing a real piece slot).
    if (hasSetId) {
      if (isSafeString(setIdR.value) && KNIGHT_OATH_ALIASES.has(setIdR.value)) {
        return failure('KNIGHT_OATH_SET_DISTINCT_NOT_REGISTERED');
      }
      if (!isSafeString(setIdR.value) || !Object.prototype.hasOwnProperty.call(SET_CODEX, setIdR.value)) {
        return failure('UNKNOWN_SET_ID');
      }
      const codex = SET_CODEX[setIdR.value];
      if (!hasPieceId || !isSafeString(pieceIdR.value) || !Object.prototype.hasOwnProperty.call(codex.pieces, pieceIdR.value)) {
        return failure('INVALID_SET_PIECE');
      }
      const pieceSpec = codex.pieces[pieceIdR.value];
      if (rarityR.value !== pieceSpec.rarityId) return failure('SET_RARITY_MISMATCH');
      if (slotR.value !== pieceSpec.slot) return failure('SET_SLOT_MISMATCH');
      if (seenPieceIds.has(pieceIdR.value)) return failure('DUPLICATE_SET_PIECE');
      seenPieceIds.add(pieceIdR.value);
      setCounts[setIdR.value] += 1;
      isCodexSetPiece = true;
    }

    // Unique options: dedup, plus eligibility + slot binding so a forged
    // uid / wrong slot / ineligible non-set item cannot activate one.
    if (uniqueOptR.exists && uniqueOptR.value !== null && uniqueOptR.value !== undefined) {
      if (!isSafeString(uniqueOptR.value) || !Object.prototype.hasOwnProperty.call(UNIQUE_OPTIONS, uniqueOptR.value)) {
        return failure('UNKNOWN_UNIQUE_OPTION');
      }
      const option = UNIQUE_OPTIONS[uniqueOptR.value];
      if (!isCodexSetPiece && !UNIQUE_OPTION_ELIGIBLE_RARITIES.includes(rarityR.value)) {
        return failure('UNIQUE_OPTION_NOT_ELIGIBLE');
      }
      if (!option.allowedSlots.includes(slotR.value)) {
        return failure('UNIQUE_OPTION_SLOT_MISMATCH');
      }
      if (seenUniqueOptions.has(uniqueOptR.value)) {
        blockedDuplicateOptions.push(uniqueOptR.value);
        blockedUniqueOptions.push({
          uniqueOptionId: uniqueOptR.value,
          instanceUid: uidR.value,
          slot: slotR.value,
          reason: 'DUPLICATE_UNIQUE_OPTION',
        });
      } else {
        seenUniqueOptions.add(uniqueOptR.value);
        activeUniqueOptionIds.push(uniqueOptR.value);
      }
    }
  }

  const activeSetBonuses = [];
  const setCompletion = {};
  for (const setId of Object.keys(setCounts)) {
    const codex = SET_CODEX[setId];
    const count = setCounts[setId];
    setCompletion[setId] = {
      setId,
      count,
      totalPieces: codex.totalPieces,
      complete: count >= codex.totalPieces,
      verified: false,
    };
    for (const bonus of codex.bonuses) {
      if (count >= bonus.pieces) {
        activeSetBonuses.push({
          setId,
          piecesRequired: bonus.pieces,
          optionId: bonus.optionId,
          stats: bonus.stats,
          verified: false,
        });
      }
    }
  }

  // Computed from caller-supplied items only; ownership is not verified, so
  // active* fields are provisional and verified* lists stay empty.
  return deepFreeze({
    ok: true,
    verified: false,
    ownershipVerified: false,
    verificationStatus: 'UNVERIFIED_OWNERSHIP',
    provisional: true,
    setCounts,
    setCompletion,
    activeSetBonuses,
    provisionalSetBonuses: activeSetBonuses,
    verifiedSetBonuses: [],
    activeUniqueOptionIds,
    provisionalUniqueOptionIds: activeUniqueOptionIds,
    verifiedUniqueOptionIds: [],
    blockedDuplicateOptions,
    blockedUniqueOptions,
    ignoredSelfDeclaredVerifications,
    equippedSlots,
    equippedSlotCount: equippedSlots.length,
  });
}
