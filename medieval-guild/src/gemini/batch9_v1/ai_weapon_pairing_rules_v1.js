// ai_weapon_pairing_rules_v1.js
// Pure ES module (0 external dependencies, no unseeded RNG)
// Weapon pairing rules + accessory 3D-visual-off contract.
//
// Trust boundary: this module is not connected to the host game or to an
// ownership/inventory ledger. Every caller-supplied item is therefore a
// self-claimed item with verified=false and ownershipVerified=false, even
// when the caller claims otherwise. Returned-item receipts only tell the
// caller which previously equipped item objects must be put back by the
// host; they do not prove ownership and do not mutate a host inventory.

export const MODULE_ID = 'ai_weapon_pairing_rules_v1';
export const MODULE_VERSION = '1.1.0';

export const MODULE_META = Object.freeze({
  moduleId: MODULE_ID,
  version: MODULE_VERSION,
  verified: false,
  applied: false,
  hostConnected: false,
  hostIntegration: 'unconnected',
  ownershipVerified: false,
  ownershipLedger: 'unconnected',
});

export const OWNERSHIP_BOUNDARY = Object.freeze({
  verified: false,
  ownershipVerified: false,
  ledgerConnected: false,
  boundary: 'self_claimed_item_unverified',
});

export const CANONICAL_CLASSES = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
export const NON_CANONICAL_CLASSES = Object.freeze(['assassin']);

export const ACCESSORY_SLOTS = Object.freeze(['ring1', 'ring2', 'amulet', 'belt']);
export const WEAPON_SLOTS = Object.freeze(['weapon', 'offhand']);
export const ALL_MANAGED_SLOTS = Object.freeze([
  'weapon',
  'offhand',
  'ring1',
  'ring2',
  'amulet',
  'belt',
]);

// Canonical host layout: 12 equipment slots + 2 consumable slots.
// This module manages only weapon/offhand and the four accessories.
// Every other canonical slot is explicitly unmanaged here and any attempt
// to equip/unequip through this module fails closed.
export const CANONICAL_EQUIPMENT_SLOTS = Object.freeze([
  'helm',
  'cloak',
  'armor',
  'pants',
  'gloves',
  'boots',
  'weapon',
  'offhand',
  'belt',
  'amulet',
  'ring1',
  'ring2',
]);
export const CANONICAL_CONSUMABLE_SLOTS = Object.freeze(['potion_hp', 'potion_mp']);
export const CANONICAL_SLOT_IDS = Object.freeze([
  ...CANONICAL_EQUIPMENT_SLOTS,
  ...CANONICAL_CONSUMABLE_SLOTS,
]);
export const CANONICAL_ALL_SLOTS = CANONICAL_SLOT_IDS;

function slotMapEntry(slot, kind, managedByModule, accessory, visualPolicy) {
  return Object.freeze({
    slot,
    kind,
    canonical: true,
    managedByModule,
    accessory,
    visualPolicy,
  });
}

export const CANONICAL_SLOT_MAP = Object.freeze({
  helm: slotMapEntry('helm', 'equipment', false, false, 'outside_module_fail_closed'),
  cloak: slotMapEntry('cloak', 'equipment', false, false, 'outside_module_fail_closed'),
  armor: slotMapEntry('armor', 'equipment', false, false, 'outside_module_fail_closed'),
  pants: slotMapEntry('pants', 'equipment', false, false, 'outside_module_fail_closed'),
  gloves: slotMapEntry('gloves', 'equipment', false, false, 'outside_module_fail_closed'),
  boots: slotMapEntry('boots', 'equipment', false, false, 'outside_module_fail_closed'),
  weapon: slotMapEntry('weapon', 'equipment', true, false, 'weapon_pairing'),
  offhand: slotMapEntry('offhand', 'equipment', true, false, 'weapon_pairing'),
  belt: slotMapEntry('belt', 'equipment', true, true, 'stat_only_no_3d'),
  amulet: slotMapEntry('amulet', 'equipment', true, true, 'stat_only_no_3d'),
  ring1: slotMapEntry('ring1', 'equipment', true, true, 'stat_only_no_3d'),
  ring2: slotMapEntry('ring2', 'equipment', true, true, 'stat_only_no_3d'),
  potion_hp: slotMapEntry('potion_hp', 'consumable', false, false, 'outside_module_fail_closed'),
  potion_mp: slotMapEntry('potion_mp', 'consumable', false, false, 'outside_module_fail_closed'),
});
export const SLOT_MANAGEMENT_MAP = CANONICAL_SLOT_MAP;

export const ACCESSORY_CATEGORY_BY_SLOT = Object.freeze({
  ring1: 'ring',
  ring2: 'ring',
  amulet: 'amulet',
  belt: 'belt',
});

// Dual wield is rogue-only in the canonical class set. There is no
// canonical assassin class.
export const DUAL_WIELD_ALLOWED_CLASSES = Object.freeze(['rogue']);

export const WEAPON_CATEGORIES = Object.freeze({
  one_hand_sword: Object.freeze({
    id: 'one_hand_sword',
    label: '한손검',
    handedness: '1h',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: false,
    offhandAllowed: false,
  }),
  single_dagger: Object.freeze({
    id: 'single_dagger',
    label: '단독 단검',
    handedness: '1h',
    weaponKind: 'dagger',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: false,
    // A single dagger is a main-hand weapon only. An offhand dagger would
    // be dual wielding and must use the dual_daggers category instead.
    offhandAllowed: false,
    heirloomClass: 'rogue',
    canonicalItemId: 'wpn-dagger',
  }),
  shield: Object.freeze({
    id: 'shield',
    label: '방패',
    handedness: 'offhand',
    allowedSlots: Object.freeze(['offhand']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: false,
    offhandAllowed: true,
  }),
  two_hand_greatsword: Object.freeze({
    id: 'two_hand_greatsword',
    label: '대검',
    handedness: '2h',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: true,
    offhandAllowed: false,
  }),
  two_hand_axe: Object.freeze({
    id: 'two_hand_axe',
    label: '양손 도끼',
    handedness: '2h',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: true,
    offhandAllowed: false,
  }),
  two_hand_hammer: Object.freeze({
    id: 'two_hand_hammer',
    label: '양손 망치',
    handedness: '2h',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: true,
    offhandAllowed: false,
  }),
  two_hand_spear: Object.freeze({
    id: 'two_hand_spear',
    label: '장창',
    handedness: '2h',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: true,
    offhandAllowed: false,
  }),
  two_hand_bow: Object.freeze({
    id: 'two_hand_bow',
    label: '활',
    handedness: '2h',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: true,
    offhandAllowed: false,
  }),
  two_hand_crossbow: Object.freeze({
    id: 'two_hand_crossbow',
    label: '석궁',
    handedness: '2h',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: true,
    offhandAllowed: false,
  }),
  two_hand_staff: Object.freeze({
    id: 'two_hand_staff',
    label: '대지팡이',
    handedness: '2h',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: true,
    offhandAllowed: false,
  }),
  dual_swords: Object.freeze({
    id: 'dual_swords',
    label: '쌍검',
    handedness: 'dual',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'crossed',
    meshMode: 'single-clone',
    locksOffhand: true,
    occupiesBothHands: true,
    offhandAllowed: false,
    allowedClasses: DUAL_WIELD_ALLOWED_CLASSES,
  }),
  dual_daggers: Object.freeze({
    id: 'dual_daggers',
    label: '쌍단검',
    handedness: 'dual',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'crossed',
    meshMode: 'single-clone',
    locksOffhand: true,
    occupiesBothHands: true,
    offhandAllowed: false,
    allowedClasses: DUAL_WIELD_ALLOWED_CLASSES,
  }),
  wand: Object.freeze({
    id: 'wand',
    label: '완드',
    handedness: 'wand',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: false,
    offhandAllowed: false,
    pairsWithOffhand: 'spellbook',
  }),
  spellbook: Object.freeze({
    id: 'spellbook',
    label: '마법서',
    handedness: 'spellbook',
    allowedSlots: Object.freeze(['offhand']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: false,
    offhandAllowed: true,
    offhandOnly: true,
    pairsWithMainhand: 'wand',
    // The one canonical exception is mapped below: the host item
    // e_grimoire is classified by the host as a main-hand weapon.
    canonicalMainhandExceptionItemId: 'e_grimoire',
  }),
});

export const WEAPON_CATEGORY_ALIASES = Object.freeze({
  dagger: 'single_dagger',
});

// Adapter table for host items whose canonical classification differs from
// the generic category rule, plus the rogue heirloom dagger. This is an
// equipment-classification mapping only; it does not verify ownership.
export const CANONICAL_ITEM_ADAPTERS = Object.freeze({
  e_grimoire: Object.freeze({
    itemId: 'e_grimoire',
    canonicalSlot: 'weapon',
    moduleSlot: 'weapon',
    moduleCategory: 'spellbook',
    role: 'mainhand_grimoire',
    genericSpellbookSlot: 'offhand',
    requiresWand: false,
    offhandOnly: false,
  }),
  'wpn-dagger': Object.freeze({
    itemId: 'wpn-dagger',
    canonicalSlot: 'weapon',
    moduleSlot: 'weapon',
    moduleCategory: 'single_dagger',
    role: 'mainhand_single_dagger',
    heirloomClass: 'rogue',
    offhandAllowed: false,
  }),
});
export const CANONICAL_GAME_ITEM_MAP = CANONICAL_ITEM_ADAPTERS;

const ACCESSORY_SET = new Set(ACCESSORY_SLOTS);
const MANAGED_SLOT_SET = new Set(ALL_MANAGED_SLOTS);
const CANONICAL_SLOT_SET = new Set(CANONICAL_SLOT_IDS);
const CANONICAL_CLASS_SET = new Set(CANONICAL_CLASSES);
const TWO_HAND_SET = new Set([
  'two_hand_greatsword',
  'two_hand_axe',
  'two_hand_hammer',
  'two_hand_spear',
  'two_hand_bow',
  'two_hand_crossbow',
  'two_hand_staff',
]);
const DUAL_SET = new Set(['dual_swords', 'dual_daggers']);

function deepFreeze(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Object.isFrozen(value)) return value;
  for (const key of Object.keys(value)) deepFreeze(value[key]);
  return Object.freeze(value);
}

function isSafeString(value, maxLen = 128) {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= maxLen &&
    !/[\s\u0000-\u001f\u007f]/.test(value)
  );
}

// Snapshot an array strictly through own data descriptors. Holes, accessor
// elements, extra properties, symbol properties (including a custom
// iterator), and a non-Array prototype are all rejected. Element values
// are read from descriptors only; iterators and getters are never invoked.
function snapshotArrayInput(value) {
  try {
    if (!Array.isArray(value)) return { ok: false, reason: 'NOT_AN_ARRAY', values: null };
    if (Object.getPrototypeOf(value) !== Array.prototype) {
      return { ok: false, reason: 'ARRAY_PROTOTYPE_FORBIDDEN', values: null };
    }
    const keys = Reflect.ownKeys(value);
    for (const key of keys) {
      if (typeof key === 'symbol') {
        return { ok: false, reason: 'CUSTOM_ITERATOR_OR_SYMBOL_FORBIDDEN', values: null };
      }
    }
    const lengthDesc = Object.getOwnPropertyDescriptor(value, 'length');
    if (!lengthDesc || 'get' in lengthDesc || 'set' in lengthDesc) {
      return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', values: null };
    }
    const length = lengthDesc.value;
    if (!Number.isSafeInteger(length) || length < 0 || length > 10000) {
      return { ok: false, reason: 'INVALID_ARRAY_LENGTH', values: null };
    }
    const allowedKeys = new Set(['length']);
    for (let i = 0; i < length; i += 1) allowedKeys.add(String(i));
    for (const key of keys) {
      if (!allowedKeys.has(key)) {
        return { ok: false, reason: 'ARRAY_EXTRA_PROPERTY_FORBIDDEN', field: key, values: null };
      }
    }
    const values = [];
    for (let i = 0; i < length; i += 1) {
      const desc = Object.getOwnPropertyDescriptor(value, String(i));
      if (!desc) return { ok: false, reason: 'ARRAY_HOLE_FORBIDDEN', field: String(i), values: null };
      if ('get' in desc || 'set' in desc) {
        return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', field: String(i), values: null };
      }
      if (!desc.enumerable) {
        return { ok: false, reason: 'NON_ENUMERABLE_PROPERTY_FORBIDDEN', field: String(i), values: null };
      }
      values.push(desc.value);
    }
    return { ok: true, values };
  } catch {
    return { ok: false, reason: 'HOSTILE_INPUT_REJECTED', values: null };
  }
}

// Snapshot a plain object strictly through own enumerable data descriptors.
// Proxy traps that throw (including getPrototypeOf), revoked proxies,
// accessors, symbol keys, class instances, and arrays all fail closed
// without propagating an exception and without invoking getters.
function snapshotPlainObject(value, allowedKeys, requiredKeys) {
  try {
    if (Array.isArray(value)) {
      const arr = snapshotArrayInput(value);
      return {
        ok: false,
        reason: arr.ok ? 'ARRAY_INPUT_FORBIDDEN' : arr.reason,
        field: arr.field,
        values: null,
      };
    }
    if (value === null || typeof value !== 'object') {
      return { ok: false, reason: 'INVALID_OBJECT', values: null };
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return { ok: false, reason: 'INVALID_OBJECT_PROTOTYPE', values: null };
    }
    const allowed = new Set(allowedKeys);
    const keys = Reflect.ownKeys(value);
    const values = Object.create(null);
    for (const key of keys) {
      if (typeof key === 'symbol') {
        return { ok: false, reason: 'SYMBOL_PROPERTY_FORBIDDEN', values: null };
      }
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc) return { ok: false, reason: 'HOSTILE_INPUT_REJECTED', field: key, values: null };
      if ('get' in desc || 'set' in desc) {
        return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', field: key, values: null };
      }
      if (!desc.enumerable) {
        return { ok: false, reason: 'NON_ENUMERABLE_PROPERTY_FORBIDDEN', field: key, values: null };
      }
      if (!allowed.has(key)) {
        return { ok: false, reason: 'UNKNOWN_FIELD', field: key, values: null };
      }
      values[key] = desc.value;
    }
    for (const key of requiredKeys) {
      if (!Object.prototype.hasOwnProperty.call(values, key)) {
        return { ok: false, reason: 'MISSING_FIELD', field: key, values: null };
      }
    }
    return { ok: true, values };
  } catch {
    return { ok: false, reason: 'HOSTILE_INPUT_REJECTED', values: null };
  }
}

// Validate that a field which must be a scalar is not a hostile/array
// value. Arrays are snapshotted through descriptors before rejection so
// holes, custom iterators, and element getters are detected safely.
function scalarFieldProblem(value) {
  try {
    if (Array.isArray(value)) {
      const arr = snapshotArrayInput(value);
      return arr.ok ? 'ARRAY_INPUT_FORBIDDEN' : arr.reason;
    }
    if (value !== null && typeof value === 'object') {
      const snap = snapshotPlainObject(value, [], []);
      return snap.ok ? 'INVALID_FIELD_TYPE' : snap.reason;
    }
    return null;
  } catch {
    return 'HOSTILE_INPUT_REJECTED';
  }
}

function makeReceipt(returnedItems) {
  return {
    returnedItems,
    returnedCount: returnedItems.length,
    destination: 'caller_inventory',
    verified: false,
    ownershipVerified: false,
  };
}

function failure(reason, state = null, extra = {}) {
  const returnedItems = [];
  return deepFreeze({
    ok: false,
    reason,
    state,
    returnedItems,
    receipt: makeReceipt(returnedItems),
    verified: false,
    ownershipVerified: false,
    meta: MODULE_META,
    ...extra,
  });
}

function cloneCanonicalItem(item) {
  if (!item) return null;
  return {
    id: item.id,
    uid: item.uid,
    category: item.category,
    slot: item.slot,
    verified: false,
  };
}

function deriveOffhandLock(weaponItem) {
  if (weaponItem && TWO_HAND_SET.has(weaponItem.category)) {
    return { offhandLocked: true, offhandLockReason: 'TWO_HAND_WEAPON_EQUIPPED' };
  }
  if (weaponItem && DUAL_SET.has(weaponItem.category)) {
    return { offhandLocked: true, offhandLockReason: 'DUAL_WIELD_OCCUPIES_BOTH_HANDS' };
  }
  return { offhandLocked: false, offhandLockReason: null };
}

function buildState(classId, slots) {
  const lock = deriveOffhandLock(slots.weapon);
  return {
    ok: true,
    version: MODULE_VERSION,
    classId,
    slots,
    offhandLocked: lock.offhandLocked,
    offhandLockReason: lock.offhandLockReason,
    verified: false,
    applied: false,
    meta: MODULE_META,
  };
}

function emptySlots() {
  return {
    weapon: null,
    offhand: null,
    ring1: null,
    ring2: null,
    amulet: null,
    belt: null,
  };
}

function normalizeCategory(category) {
  if (typeof category !== 'string') return null;
  if (Object.prototype.hasOwnProperty.call(WEAPON_CATEGORIES, category)) return category;
  if (Object.prototype.hasOwnProperty.call(WEAPON_CATEGORY_ALIASES, category)) {
    return WEAPON_CATEGORY_ALIASES[category];
  }
  return null;
}

function validateMeta(metaValue) {
  const snap = snapshotPlainObject(
    metaValue,
    [
      'moduleId',
      'version',
      'verified',
      'applied',
      'hostConnected',
      'hostIntegration',
      'ownershipVerified',
      'ownershipLedger',
    ],
    [
      'moduleId',
      'version',
      'verified',
      'applied',
      'hostConnected',
      'hostIntegration',
      'ownershipVerified',
      'ownershipLedger',
    ],
  );
  if (!snap.ok) return snap;
  for (const key of Object.keys(MODULE_META)) {
    if (snap.values[key] !== MODULE_META[key]) {
      return { ok: false, reason: 'META_MISMATCH', field: key };
    }
  }
  return { ok: true };
}

// Re-derive every rule from canonical data. Stored derived values
// (offhandLocked / offhandLockReason), version, class, slot/category
// placement, pairing harmony, and item identity uniqueness are all
// checked; nothing derived is trusted from the supplied state.
function validateState(state) {
  const snap = snapshotPlainObject(
    state,
    ['ok', 'version', 'classId', 'slots', 'offhandLocked', 'offhandLockReason', 'verified', 'applied', 'meta'],
    ['ok', 'version', 'classId', 'slots', 'offhandLocked', 'offhandLockReason', 'verified', 'applied', 'meta'],
  );
  if (!snap.ok) return { ok: false, reason: snap.reason, field: snap.field };
  const v = snap.values;

  if (v.ok !== true) return { ok: false, reason: 'INVALID_STATE_OK_FLAG' };
  if (v.version !== MODULE_VERSION) return { ok: false, reason: 'VERSION_MISMATCH' };
  if (v.verified !== false || v.applied !== false) {
    return { ok: false, reason: 'FORGED_VERIFICATION_CLAIM' };
  }
  const classProblem = scalarFieldProblem(v.classId);
  if (classProblem) return { ok: false, reason: classProblem, field: 'classId' };
  if (v.classId === 'assassin') return { ok: false, reason: 'NON_CANONICAL_CLASS', field: 'classId' };
  if (!CANONICAL_CLASS_SET.has(v.classId)) return { ok: false, reason: 'INVALID_CLASS_ID', field: 'classId' };

  const metaCheck = validateMeta(v.meta);
  if (!metaCheck.ok) return { ok: false, reason: metaCheck.reason, field: metaCheck.field };

  const slotsSnap = snapshotPlainObject(v.slots, ALL_MANAGED_SLOTS, ALL_MANAGED_SLOTS);
  if (!slotsSnap.ok) {
    if (slotsSnap.reason === 'UNKNOWN_FIELD' && CANONICAL_SLOT_SET.has(slotsSnap.field)) {
      return { ok: false, reason: 'UNMANAGED_CANONICAL_SLOT', field: slotsSnap.field };
    }
    return { ok: false, reason: slotsSnap.reason, field: slotsSnap.field };
  }

  const cleanSlots = emptySlots();
  for (const slot of ALL_MANAGED_SLOTS) {
    const raw = slotsSnap.values[slot];
    if (raw === null) continue;
    const itemSnap = snapshotPlainObject(
      raw,
      ['id', 'uid', 'category', 'slot', 'verified'],
      ['id', 'uid', 'category', 'slot', 'verified'],
    );
    if (!itemSnap.ok) return { ok: false, reason: itemSnap.reason, field: itemSnap.field };
    const item = itemSnap.values;
    for (const field of ['id', 'category', 'slot']) {
      const problem = scalarFieldProblem(item[field]);
      if (problem) return { ok: false, reason: problem, field };
      if (!isSafeString(item[field])) return { ok: false, reason: 'INVALID_ITEM_FIELDS', field };
    }
    if (item.uid !== null) {
      const problem = scalarFieldProblem(item.uid);
      if (problem) return { ok: false, reason: problem, field: 'uid' };
      if (!isSafeString(item.uid)) return { ok: false, reason: 'INVALID_ITEM_FIELDS', field: 'uid' };
    }
    if (item.verified !== false) return { ok: false, reason: 'FORGED_VERIFICATION_CLAIM', field: 'verified' };
    if (item.slot !== slot) return { ok: false, reason: 'SLOT_FIELD_MISMATCH', field: slot };
    if (Object.prototype.hasOwnProperty.call(WEAPON_CATEGORY_ALIASES, item.category)) {
      return { ok: false, reason: 'NON_CANONICAL_CATEGORY_ALIAS', field: slot };
    }
    cleanSlots[slot] = {
      id: item.id,
      uid: item.uid,
      category: item.category,
      slot: item.slot,
      verified: false,
    };
  }

  // Single identity ledger across every managed slot: the same item id or
  // the same UID may occupy at most one slot (ring1/ring2 included).
  const seenIds = new Map();
  const seenUids = new Map();
  for (const slot of ALL_MANAGED_SLOTS) {
    const item = cleanSlots[slot];
    if (!item) continue;
    if (seenIds.has(item.id)) {
      return { ok: false, reason: 'DUPLICATE_ITEM_IDENTITY', field: slot, duplicateSlot: seenIds.get(item.id) };
    }
    seenIds.set(item.id, slot);
    if (item.uid !== null) {
      if (seenUids.has(item.uid)) {
        return { ok: false, reason: 'DUPLICATE_ITEM_IDENTITY', field: slot, duplicateSlot: seenUids.get(item.uid) };
      }
      seenUids.set(item.uid, slot);
    }
  }

  // Canonical host-item classification mapping.
  for (const slot of ALL_MANAGED_SLOTS) {
    const item = cleanSlots[slot];
    if (!item) continue;
    const mapping = Object.prototype.hasOwnProperty.call(CANONICAL_ITEM_ADAPTERS, item.id)
      ? CANONICAL_ITEM_ADAPTERS[item.id]
      : null;
    if (mapping && (item.slot !== mapping.moduleSlot || item.category !== mapping.moduleCategory)) {
      return { ok: false, reason: 'CANONICAL_ITEM_MAPPING_MISMATCH', field: slot };
    }
  }

  // Slot/category placement, re-derived from the category table.
  const weapon = cleanSlots.weapon;
  const offhand = cleanSlots.offhand;
  if (weapon) {
    const isGrimoire = weapon.id === 'e_grimoire' && weapon.category === 'spellbook';
    if (weapon.category === 'shield') return { ok: false, reason: 'INVALID_SLOT_FOR_CATEGORY', field: 'weapon' };
    if (weapon.category === 'spellbook' && !isGrimoire) {
      return { ok: false, reason: 'SPELLBOOK_OFFHAND_ONLY', field: 'weapon' };
    }
    if (!isGrimoire) {
      const spec = Object.prototype.hasOwnProperty.call(WEAPON_CATEGORIES, weapon.category)
        ? WEAPON_CATEGORIES[weapon.category]
        : null;
      if (!spec) return { ok: false, reason: 'UNKNOWN_WEAPON_CATEGORY', field: 'weapon' };
      if (!spec.allowedSlots.includes('weapon')) {
        return { ok: false, reason: 'INVALID_SLOT_FOR_CATEGORY', field: 'weapon' };
      }
    }
  }
  if (offhand) {
    if (offhand.category === 'one_hand_sword') {
      return { ok: false, reason: 'DUAL_ONE_HAND_SWORD_FORBIDDEN', field: 'offhand' };
    }
    if (offhand.category === 'single_dagger') {
      return { ok: false, reason: 'SINGLE_DAGGER_OFFHAND_FORBIDDEN', field: 'offhand' };
    }
    if (offhand.category !== 'shield' && offhand.category !== 'spellbook') {
      const spec = Object.prototype.hasOwnProperty.call(WEAPON_CATEGORIES, offhand.category)
        ? WEAPON_CATEGORIES[offhand.category]
        : null;
      if (!spec) return { ok: false, reason: 'UNKNOWN_WEAPON_CATEGORY', field: 'offhand' };
      return { ok: false, reason: 'INVALID_SLOT_FOR_CATEGORY', field: 'offhand' };
    }
  }
  for (const slot of ACCESSORY_SLOTS) {
    const item = cleanSlots[slot];
    if (item && item.category !== ACCESSORY_CATEGORY_BY_SLOT[slot]) {
      return { ok: false, reason: 'ACCESSORY_CATEGORY_MISMATCH', field: slot };
    }
  }

  // Class restriction, re-derived: dual wield is rogue-only.
  if (weapon && DUAL_SET.has(weapon.category) && v.classId !== 'rogue') {
    return { ok: false, reason: 'DUAL_WIELD_CLASS_RESTRICTED', field: 'weapon' };
  }

  // Pairing harmony, re-derived from the equipped combination.
  const lock = deriveOffhandLock(weapon);
  if (lock.offhandLocked && offhand) {
    return { ok: false, reason: 'OFFHAND_MUST_BE_EMPTY_WHEN_LOCKED', field: 'offhand' };
  }
  if (offhand && offhand.category === 'spellbook') {
    if (!weapon || weapon.category !== 'wand') {
      return { ok: false, reason: 'SPELLBOOK_REQUIRES_WAND', field: 'offhand' };
    }
  }
  if (offhand && offhand.category === 'shield' && weapon && weapon.category === 'wand') {
    return { ok: false, reason: 'WAND_PAIRS_WITH_SPELLBOOK', field: 'offhand' };
  }

  // Derived lock fields are never trusted from storage.
  if (v.offhandLocked !== lock.offhandLocked || v.offhandLockReason !== lock.offhandLockReason) {
    return {
      ok: false,
      reason: 'DERIVED_STATE_MISMATCH',
      field: 'offhandLocked',
      expectedOffhandLocked: lock.offhandLocked,
      expectedOffhandLockReason: lock.offhandLockReason,
    };
  }

  return { ok: true, state: buildState(v.classId, cleanSlots) };
}

export function createWeaponPairingState(options) {
  try {
    if (options === undefined) return failure('MISSING_OPTIONS');
    const snap = snapshotPlainObject(options, ['classId'], ['classId']);
    if (!snap.ok) return failure(snap.reason, null, snap.field ? { field: snap.field } : {});
    const classId = snap.values.classId;
    const problem = scalarFieldProblem(classId);
    if (problem) return failure(problem, null, { field: 'classId' });
    if (classId === 'assassin') {
      return failure('NON_CANONICAL_CLASS', null, {
        field: 'classId',
        canonicalClasses: CANONICAL_CLASSES,
      });
    }
    if (!CANONICAL_CLASS_SET.has(classId)) {
      return failure('INVALID_CLASS_ID', null, {
        field: 'classId',
        canonicalClasses: CANONICAL_CLASSES,
      });
    }
    return deepFreeze(buildState(classId, emptySlots()));
  } catch {
    return failure('HOSTILE_INPUT_REJECTED');
  }
}

export function isAccessorySlot(slotId) {
  try {
    return typeof slotId === 'string' && ACCESSORY_SET.has(slotId);
  } catch {
    return false;
  }
}

export function isAccessory3dAttached(slotId) {
  try {
    // Fail-closed: non-accessory and unknown slots return null. The four
    // accessory slots are stat/bag only and never attach a 3D visual.
    if (!isAccessorySlot(slotId)) return null;
    return false;
  } catch {
    return null;
  }
}

export function getWeaponCategorySpec(categoryId) {
  try {
    const normalized = normalizeCategory(categoryId);
    return normalized ? WEAPON_CATEGORIES[normalized] : null;
  } catch {
    return null;
  }
}

// Adapt a canonical host item (id + canonical slot, no category field on
// the host) into this module's item shape using the explicit mapping
// table. Unknown host items and slot/category conflicts fail closed.
export function adaptCanonicalGameItem(itemInput) {
  try {
    const snap = snapshotPlainObject(
      itemInput,
      ['id', 'uid', 'category', 'slot', 'verified', 'ownershipVerified'],
      ['id'],
    );
    if (!snap.ok) return failure(snap.reason, null, snap.field ? { field: snap.field } : {});
    const v = snap.values;
    const idProblem = scalarFieldProblem(v.id);
    if (idProblem) return failure(idProblem, null, { field: 'id' });
    if (!isSafeString(v.id)) return failure('INVALID_ITEM_FIELDS', null, { field: 'id' });
    const mapping = Object.prototype.hasOwnProperty.call(CANONICAL_ITEM_ADAPTERS, v.id)
      ? CANONICAL_ITEM_ADAPTERS[v.id]
      : null;
    if (!mapping) return failure('UNKNOWN_CANONICAL_ITEM', null, { field: 'id' });

    let uid = null;
    if (Object.prototype.hasOwnProperty.call(v, 'uid') && v.uid !== null && v.uid !== undefined) {
      const problem = scalarFieldProblem(v.uid);
      if (problem) return failure(problem, null, { field: 'uid' });
      if (!isSafeString(v.uid)) return failure('INVALID_ITEM_FIELDS', null, { field: 'uid' });
      uid = v.uid;
    }
    if (Object.prototype.hasOwnProperty.call(v, 'slot')) {
      const problem = scalarFieldProblem(v.slot);
      if (problem) return failure(problem, null, { field: 'slot' });
      if (v.slot !== mapping.canonicalSlot) {
        return failure('CANONICAL_SLOT_MISMATCH', null, {
          field: 'slot',
          expectedSlot: mapping.canonicalSlot,
        });
      }
    }
    if (Object.prototype.hasOwnProperty.call(v, 'category')) {
      const problem = scalarFieldProblem(v.category);
      if (problem) return failure(problem, null, { field: 'category' });
      if (normalizeCategory(v.category) !== mapping.moduleCategory) {
        return failure('CANONICAL_CATEGORY_MISMATCH', null, {
          field: 'category',
          expectedCategory: mapping.moduleCategory,
        });
      }
    }
    for (const field of ['verified', 'ownershipVerified']) {
      if (Object.prototype.hasOwnProperty.call(v, field) && typeof v[field] !== 'boolean') {
        return failure('INVALID_ITEM_FIELDS', null, { field });
      }
    }

    const item = {
      id: v.id,
      uid,
      category: mapping.moduleCategory,
      slot: mapping.moduleSlot,
      verified: false,
    };
    return deepFreeze({
      ok: true,
      item,
      mapping,
      returnedItems: [],
      receipt: makeReceipt([]),
      verified: false,
      ownershipVerified: false,
      meta: MODULE_META,
    });
  } catch {
    return failure('HOSTILE_INPUT_REJECTED');
  }
}

export function getPairingStatus(state) {
  try {
    const v = validateState(state);
    if (!v.ok) return failure(v.reason, null, v.field ? { field: v.field } : {});
    const { slots, offhandLocked, offhandLockReason } = v.state;
    const w = slots.weapon;
    const o = slots.offhand;
    let pairingType = 'empty';
    let iconMode = 'none';
    let meshMode = 'none';

    if (w) {
      const spec = WEAPON_CATEGORIES[w.category];
      iconMode = spec.iconMode;
      meshMode = spec.meshMode;
      if (TWO_HAND_SET.has(w.category)) {
        pairingType = 'two_hand_locked';
      } else if (DUAL_SET.has(w.category)) {
        pairingType = 'dual_wield';
      } else if (w.category === 'wand') {
        pairingType = o && o.category === 'spellbook' ? 'wand_spellbook_set' : 'wand_only';
      } else if (w.id === 'e_grimoire' && w.category === 'spellbook') {
        pairingType = o && o.category === 'shield' ? 'grimoire_and_shield' : 'grimoire_mainhand';
      } else if (w.category === 'one_hand_sword') {
        pairingType = o && o.category === 'shield' ? 'sword_and_shield' : 'one_hand_sword_only';
      } else if (w.category === 'single_dagger') {
        pairingType = o && o.category === 'shield' ? 'dagger_and_shield' : 'single_dagger_only';
      }
    } else if (o) {
      pairingType = 'offhand_only';
      iconMode = 'single';
      meshMode = 'single';
    }

    return deepFreeze({
      ok: true,
      classId: v.state.classId,
      pairingType,
      iconMode,
      meshMode,
      weaponCategory: w ? w.category : null,
      offhandCategory: o ? o.category : null,
      offhandLocked,
      offhandLockReason,
      accessory3dVisual: false,
      verified: false,
      ownershipVerified: false,
      meta: MODULE_META,
    });
  } catch {
    return failure('HOSTILE_INPUT_REJECTED');
  }
}

function equipSuccess(nextState, slot, returnedItems, extra = {}) {
  return deepFreeze({
    ok: true,
    slot,
    state: nextState,
    returnedItems,
    receipt: makeReceipt(returnedItems),
    verified: false,
    ownershipVerified: false,
    meta: MODULE_META,
    ...extra,
  });
}

export function equipItem(state, itemInput) {
  try {
    const v = validateState(state);
    if (!v.ok) return failure(v.reason, null, v.field ? { field: v.field } : {});
    const current = v.state;

    const snap = snapshotPlainObject(
      itemInput,
      ['id', 'uid', 'category', 'slot', 'verified', 'ownershipVerified'],
      ['id', 'category', 'slot'],
    );
    if (!snap.ok) return failure(snap.reason, deepFreeze(current), snap.field ? { field: snap.field } : {});
    const raw = snap.values;

    for (const field of ['id', 'category', 'slot']) {
      const problem = scalarFieldProblem(raw[field]);
      if (problem) return failure(problem, deepFreeze(current), { field });
      if (!isSafeString(raw[field])) return failure('INVALID_ITEM_FIELDS', deepFreeze(current), { field });
    }
    let uid = null;
    if (Object.prototype.hasOwnProperty.call(raw, 'uid') && raw.uid !== null && raw.uid !== undefined) {
      const problem = scalarFieldProblem(raw.uid);
      if (problem) return failure(problem, deepFreeze(current), { field: 'uid' });
      if (!isSafeString(raw.uid)) return failure('INVALID_ITEM_FIELDS', deepFreeze(current), { field: 'uid' });
      uid = raw.uid;
    }
    for (const field of ['verified', 'ownershipVerified']) {
      if (Object.prototype.hasOwnProperty.call(raw, field) && typeof raw[field] !== 'boolean') {
        return failure('INVALID_ITEM_FIELDS', deepFreeze(current), { field });
      }
    }
    // Caller claims of verified/ownershipVerified are never trusted; the
    // stored item is always verified=false (see OWNERSHIP_BOUNDARY).

    const slot = raw.slot;
    if (!MANAGED_SLOT_SET.has(slot)) {
      if (CANONICAL_SLOT_SET.has(slot)) {
        return failure('UNMANAGED_CANONICAL_SLOT', deepFreeze(current), { field: 'slot', slot });
      }
      return failure('UNKNOWN_SLOT', deepFreeze(current), { field: 'slot', slot });
    }

    // Single identity ledger: an already-equipped id/UID cannot be moved
    // or duplicated into another slot (including ring1 -> ring2) or
    // re-equipped into its own slot. It must be unequipped first, which
    // produces a returned-item receipt.
    for (const occupiedSlot of ALL_MANAGED_SLOTS) {
      const existing = current.slots[occupiedSlot];
      if (!existing) continue;
      if (existing.id === raw.id) {
        return failure('DUPLICATE_ITEM_IDENTITY', deepFreeze(current), {
          duplicateSlot: occupiedSlot,
          duplicateIdentityType: 'id',
        });
      }
      if (uid !== null && existing.uid !== null && existing.uid === uid) {
        return failure('DUPLICATE_ITEM_IDENTITY', deepFreeze(current), {
          duplicateSlot: occupiedSlot,
          duplicateIdentityType: 'uid',
        });
      }
    }

    const category = normalizeCategory(raw.category);
    const item = { id: raw.id, uid, category: category || raw.category, slot, verified: false };
    const nextSlots = { ...current.slots };
    const returnedItems = [];
    const displace = (occupiedSlot) => {
      const previous = nextSlots[occupiedSlot];
      if (previous) returnedItems.push(cloneCanonicalItem(previous));
      nextSlots[occupiedSlot] = null;
    };

    // Accessory slots: bag & stat only, never a 3D visual.
    if (ACCESSORY_SET.has(slot)) {
      if (raw.category !== ACCESSORY_CATEGORY_BY_SLOT[slot]) {
        return failure('ACCESSORY_CATEGORY_MISMATCH', deepFreeze(current), { field: 'category' });
      }
      item.category = raw.category;
      displace(slot);
      nextSlots[slot] = item;
      const nextState = buildState(current.classId, nextSlots);
      return equipSuccess(deepFreeze(nextState), slot, returnedItems, {
        equippedItem: cloneCanonicalItem(item),
        attach3dVisual: false,
        statOnly: true,
        offhandLocked: nextState.offhandLocked,
      });
    }

    if (!category) {
      return failure('UNKNOWN_WEAPON_CATEGORY', deepFreeze(current), { field: 'category' });
    }
    const spec = WEAPON_CATEGORIES[category];

    // Canonical host-item classification: e_grimoire is a main-hand
    // weapon; wpn-dagger is the rogue heirloom single dagger.
    const mapping = Object.prototype.hasOwnProperty.call(CANONICAL_ITEM_ADAPTERS, raw.id)
      ? CANONICAL_ITEM_ADAPTERS[raw.id]
      : null;
    if (mapping) {
      if (slot !== mapping.moduleSlot) {
        return failure('CANONICAL_SLOT_MISMATCH', deepFreeze(current), {
          field: 'slot',
          expectedSlot: mapping.moduleSlot,
        });
      }
      if (category !== mapping.moduleCategory) {
        return failure('CANONICAL_CATEGORY_MISMATCH', deepFreeze(current), {
          field: 'category',
          expectedCategory: mapping.moduleCategory,
        });
      }
    }

    if (category === 'one_hand_sword' && slot === 'offhand') {
      return failure('DUAL_ONE_HAND_SWORD_FORBIDDEN', deepFreeze(current));
    }
    if (category === 'single_dagger' && slot === 'offhand') {
      return failure('SINGLE_DAGGER_OFFHAND_FORBIDDEN', deepFreeze(current));
    }
    const isGrimoireMainhand = raw.id === 'e_grimoire' && category === 'spellbook' && slot === 'weapon';
    if (category === 'spellbook' && slot === 'weapon' && !isGrimoireMainhand) {
      return failure('SPELLBOOK_OFFHAND_ONLY', deepFreeze(current));
    }
    if (!isGrimoireMainhand && !spec.allowedSlots.includes(slot)) {
      return failure('INVALID_SLOT_FOR_CATEGORY', deepFreeze(current));
    }

    if (DUAL_SET.has(category) && current.classId !== 'rogue') {
      return failure('DUAL_WIELD_CLASS_RESTRICTED', deepFreeze(current));
    }

    if (slot === 'offhand') {
      const lock = deriveOffhandLock(current.slots.weapon);
      if (lock.offhandLocked) return failure('OFFHAND_LOCKED', deepFreeze(current));
      const main = current.slots.weapon;
      if (category === 'spellbook') {
        // A spellbook needs a wand in the main hand; an empty main hand
        // is not enough.
        if (!main || main.category !== 'wand') {
          return failure('SPELLBOOK_REQUIRES_WAND', deepFreeze(current));
        }
      } else if (category === 'shield') {
        if (main && main.category === 'wand') {
          return failure('WAND_PAIRS_WITH_SPELLBOOK', deepFreeze(current));
        }
      }
      displace('offhand');
      nextSlots.offhand = item;
      const nextState = buildState(current.classId, nextSlots);
      return equipSuccess(deepFreeze(nextState), 'offhand', returnedItems, {
        equippedItem: cloneCanonicalItem(item),
        iconMode: spec.iconMode,
        meshMode: spec.meshMode,
        offhandLocked: false,
      });
    }

    // Main-hand equip. A two-hand or dual weapon locks and clears the
    // offhand; a pairing conflict (wand vs shield, non-wand vs
    // spellbook) also clears it. Every cleared/replaced item is named
    // in the returned-item receipt.
    displace('weapon');
    if (TWO_HAND_SET.has(category) || DUAL_SET.has(category)) {
      displace('offhand');
    } else if (nextSlots.offhand) {
      if (category === 'wand' && nextSlots.offhand.category === 'shield') {
        displace('offhand');
      } else if (category !== 'wand' && nextSlots.offhand.category === 'spellbook') {
        displace('offhand');
      }
    }
    nextSlots.weapon = item;
    const nextState = buildState(current.classId, nextSlots);
    const extra = {
      equippedItem: cloneCanonicalItem(item),
      iconMode: spec.iconMode,
      meshMode: spec.meshMode,
      offhandLocked: nextState.offhandLocked,
    };
    if (DUAL_SET.has(category)) extra.occupiesBothHands = true;
    return equipSuccess(deepFreeze(nextState), 'weapon', returnedItems, extra);
  } catch {
    return failure('HOSTILE_INPUT_REJECTED');
  }
}

export function unequipSlot(state, slotId) {
  try {
    const v = validateState(state);
    if (!v.ok) return failure(v.reason, null, v.field ? { field: v.field } : {});
    const current = v.state;

    const slotProblem = scalarFieldProblem(slotId);
    if (slotProblem) return failure(slotProblem, deepFreeze(current), { field: 'slot' });
    if (typeof slotId !== 'string' || !MANAGED_SLOT_SET.has(slotId)) {
      if (typeof slotId === 'string' && CANONICAL_SLOT_SET.has(slotId)) {
        return failure('UNMANAGED_CANONICAL_SLOT', deepFreeze(current), { slot: slotId });
      }
      return failure('UNKNOWN_SLOT', deepFreeze(current));
    }

    const nextSlots = { ...current.slots };
    const returnedItems = [];
    const autoClearedSlots = [];
    const removed = nextSlots[slotId];
    if (removed) returnedItems.push(cloneCanonicalItem(removed));
    nextSlots[slotId] = null;

    // Removing the wand must not leave an orphaned spellbook behind;
    // the spellbook is auto-cleared and named in the receipt.
    if (slotId === 'weapon' && nextSlots.offhand && nextSlots.offhand.category === 'spellbook') {
      returnedItems.push(cloneCanonicalItem(nextSlots.offhand));
      nextSlots.offhand = null;
      autoClearedSlots.push('offhand');
    }

    const nextState = buildState(current.classId, nextSlots);
    return deepFreeze({
      ok: true,
      slot: slotId,
      state: nextState,
      removedItem: removed ? cloneCanonicalItem(removed) : null,
      autoClearedSlots,
      returnedItems,
      receipt: makeReceipt(returnedItems),
      verified: false,
      ownershipVerified: false,
      meta: MODULE_META,
    });
  } catch {
    return failure('HOSTILE_INPUT_REJECTED');
  }
}
