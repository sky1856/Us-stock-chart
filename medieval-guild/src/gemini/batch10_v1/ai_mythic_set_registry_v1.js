// ai_mythic_set_registry_v1.js
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// Arden Guardian (4/4) & Dragonscale Mythic (4/4) set codex + unique option dedup calculator
// Aligned with canonical 8-tier rarity IDs including 'epic' (#A855F7)

export const MODULE_ID = 'ai_mythic_set_registry_v1';
export const MODULE_VERSION = '1.0.0';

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

export const VALID_ARMOR_SLOTS = Object.freeze(['helm', 'armor', 'gloves', 'boots']);

export const SET_CODEX = Object.freeze({
  arden_guardian: Object.freeze({
    setId: 'arden_guardian',
    label: '아르덴 수호자 세트',
    rarityId: 'set',
    totalPieces: 4,
    pieces: Object.freeze({
      arden_helm: Object.freeze({ slot: 'helm', rarityId: 'set' }),
      arden_armor: Object.freeze({ slot: 'armor', rarityId: 'set' }),
      arden_gloves: Object.freeze({ slot: 'gloves', rarityId: 'set' }),
      arden_boots: Object.freeze({ slot: 'boots', rarityId: 'set' }),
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
    pieces: Object.freeze({
      dragon_helm: Object.freeze({ slot: 'helm', rarityId: 'mythic' }),
      dragon_armor: Object.freeze({ slot: 'armor', rarityId: 'mythic' }),
      dragon_gloves: Object.freeze({ slot: 'gloves', rarityId: 'mythic' }),
      dragon_boots: Object.freeze({ slot: 'boots', rarityId: 'mythic' }),
    }),
    bonuses: Object.freeze([
      Object.freeze({ pieces: 2, optionId: 'dragon_2pc_scales', stats: Object.freeze({ fireResistPct: 25, atkPct: 10 }) }),
      Object.freeze({ pieces: 4, optionId: 'dragon_4pc_sovereign', stats: Object.freeze({ atkPct: 22, critDmgPct: 30 }) }),
    ]),
  }),
});

export const UNIQUE_OPTIONS = Object.freeze({
  ember_surge: Object.freeze({ id: 'ember_surge', label: '불씨 폭주', fireDmgPct: 15 }),
  iron_resolve: Object.freeze({ id: 'iron_resolve', label: '강철 의지', damageReducePct: 8 }),
  swift_step: Object.freeze({ id: 'swift_step', label: '신속의 발걸음', moveSpeedPct: 10 }),
});

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function readOwnData(obj, key) {
  if (!isPlainObject(obj)) return { ok: false, exists: false, value: undefined };
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (!desc) return { ok: true, exists: false, value: undefined };
  if ('get' in desc || 'set' in desc) return { ok: false, exists: true, value: undefined };
  return { ok: true, exists: true, value: desc.value };
}

function isSafeString(v, maxLen = 64) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen;
}

function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Object.isFrozen(obj)) return obj;
  for (const key of Object.keys(obj)) {
    deepFreeze(obj[key]);
  }
  return Object.freeze(obj);
}

export function getCanonicalRarity(rarityId) {
  if (!isSafeString(rarityId) || !RARITY_8TIER_IDS.includes(rarityId)) return null;
  return deepFreeze({ id: rarityId, colorHex: RARITY_COLORS[rarityId] });
}

export function evaluateEquippedSetsAndUniques(equippedItems) {
  if (!Array.isArray(equippedItems)) {
    return deepFreeze({ ok: false, reason: 'INVALID_EQUIPPED_LIST' });
  }

  const seenInstanceUids = new Set();
  const seenSlots = new Set();
  const setCounts = { arden_guardian: 0, dragonscale_mythic: 0 };
  const activeUniqueOptionIds = [];
  const blockedDuplicateOptions = [];
  const seenUniqueOptions = new Set();

  for (const item of equippedItems) {
    if (!isPlainObject(item)) {
      return deepFreeze({ ok: false, reason: 'INVALID_ITEM_ENTRY' });
    }
    const uidR = readOwnData(item, 'instanceUid');
    const slotR = readOwnData(item, 'slot');
    const rarityR = readOwnData(item, 'rarityId');
    const setIdR = readOwnData(item, 'setId');
    const pieceIdR = readOwnData(item, 'pieceId');
    const uniqueOptR = readOwnData(item, 'uniqueOptionId');

    if (!uidR.ok || !slotR.ok || !rarityR.ok || !setIdR.ok || !pieceIdR.ok || !uniqueOptR.ok) {
      return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' });
    }
    if (!isSafeString(uidR.value) || !isSafeString(slotR.value) || !isSafeString(rarityR.value)) {
      return deepFreeze({ ok: false, reason: 'INVALID_ITEM_FIELDS' });
    }
    if (!RARITY_8TIER_IDS.includes(rarityR.value)) {
      return deepFreeze({ ok: false, reason: 'UNKNOWN_RARITY_ID' });
    }
    if (seenInstanceUids.has(uidR.value)) {
      return deepFreeze({ ok: false, reason: 'DUPLICATE_INSTANCE_UID' });
    }
    seenInstanceUids.add(uidR.value);

    // Strictly verify set membership against codex (prevents common item self-declaring setId)
    if (setIdR.exists && setIdR.value !== null && setIdR.value !== undefined) {
      if (!isSafeString(setIdR.value) || !Object.prototype.hasOwnProperty.call(SET_CODEX, setIdR.value)) {
        return deepFreeze({ ok: false, reason: 'UNKNOWN_SET_ID' });
      }
      const codex = SET_CODEX[setIdR.value];
      if (!pieceIdR.exists || !isSafeString(pieceIdR.value) || !Object.prototype.hasOwnProperty.call(codex.pieces, pieceIdR.value)) {
        return deepFreeze({ ok: false, reason: 'INVALID_SET_PIECE' });
      }
      const pieceSpec = codex.pieces[pieceIdR.value];
      if (rarityR.value !== pieceSpec.rarityId) {
        return deepFreeze({ ok: false, reason: 'SET_RARITY_MISMATCH' });
      }
      if (slotR.value !== pieceSpec.slot) {
        return deepFreeze({ ok: false, reason: 'SET_SLOT_MISMATCH' });
      }
      if (seenSlots.has(slotR.value)) {
        return deepFreeze({ ok: false, reason: 'DUPLICATE_ARMOR_SLOT' });
      }
      seenSlots.add(slotR.value);
      setCounts[setIdR.value] += 1;
    }

    // Deduplicate unique options (only 1 instance of each uniqueOptionId may trigger)
    if (uniqueOptR.exists && uniqueOptR.value !== null && uniqueOptR.value !== undefined) {
      if (!isSafeString(uniqueOptR.value) || !Object.prototype.hasOwnProperty.call(UNIQUE_OPTIONS, uniqueOptR.value)) {
        return deepFreeze({ ok: false, reason: 'UNKNOWN_UNIQUE_OPTION' });
      }
      if (seenUniqueOptions.has(uniqueOptR.value)) {
        blockedDuplicateOptions.push(uniqueOptR.value);
      } else {
        seenUniqueOptions.add(uniqueOptR.value);
        activeUniqueOptionIds.push(uniqueOptR.value);
      }
    }
  }

  const activeSetBonuses = [];
  for (const [setId, count] of Object.entries(setCounts)) {
    const codex = SET_CODEX[setId];
    for (const bonus of codex.bonuses) {
      if (count >= bonus.pieces) {
        activeSetBonuses.push({
          setId,
          piecesRequired: bonus.pieces,
          optionId: bonus.optionId,
          stats: bonus.stats,
        });
      }
    }
  }

  return deepFreeze({
    ok: true,
    setCounts,
    activeSetBonuses,
    activeUniqueOptionIds,
    blockedDuplicateOptions,
  });
}
