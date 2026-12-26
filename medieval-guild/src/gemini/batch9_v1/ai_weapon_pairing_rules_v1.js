// ai_weapon_pairing_rules_v1.js
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// 4 major weapon pairing rules + accessory 3D-visual-off contract

export const MODULE_ID = 'ai_weapon_pairing_rules_v1';
export const MODULE_VERSION = '1.0.0';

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

export const DUAL_WIELD_ALLOWED_CLASSES = Object.freeze(['rogue', 'assassin']);

export const WEAPON_CATEGORIES = Object.freeze({
  one_hand_sword: Object.freeze({
    id: 'one_hand_sword',
    label: '한손검',
    handedness: '1h',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: false,
    requiresOffhandNone: false,
  }),
  shield: Object.freeze({
    id: 'shield',
    label: '방패',
    handedness: 'offhand',
    allowedSlots: Object.freeze(['offhand']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: false,
    requiresOffhandNone: false,
  }),
  two_hand_greatsword: Object.freeze({
    id: 'two_hand_greatsword',
    label: '대검',
    handedness: '2h',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: true,
    requiresOffhandNone: false,
  }),
  two_hand_axe: Object.freeze({
    id: 'two_hand_axe',
    label: '양손 도끼',
    handedness: '2h',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: true,
    requiresOffhandNone: false,
  }),
  two_hand_hammer: Object.freeze({
    id: 'two_hand_hammer',
    label: '양손 망치',
    handedness: '2h',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: true,
    requiresOffhandNone: false,
  }),
  two_hand_spear: Object.freeze({
    id: 'two_hand_spear',
    label: '장창',
    handedness: '2h',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: true,
    requiresOffhandNone: false,
  }),
  two_hand_bow: Object.freeze({
    id: 'two_hand_bow',
    label: '활',
    handedness: '2h',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: true,
    requiresOffhandNone: false,
  }),
  two_hand_crossbow: Object.freeze({
    id: 'two_hand_crossbow',
    label: '석궁',
    handedness: '2h',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: true,
    requiresOffhandNone: false,
  }),
  two_hand_staff: Object.freeze({
    id: 'two_hand_staff',
    label: '대지팡이',
    handedness: '2h',
    allowedSlots: Object.freeze(['weapon']),
    iconMode: 'single',
    meshMode: 'single',
    locksOffhand: true,
    requiresOffhandNone: false,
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
    pairsWithMainhand: 'wand',
  }),
});

const ACCESSORY_SET = new Set(ACCESSORY_SLOTS);
const TWO_HAND_SET = new Set([
  'two_hand_greatsword',
  'two_hand_axe',
  'two_hand_hammer',
  'two_hand_spear',
  'two_hand_bow',
  'two_hand_crossbow',
  'two_hand_staff',
]);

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

function cloneItem(item) {
  if (!isPlainObject(item)) return null;
  const idR = readOwnData(item, 'id');
  const catR = readOwnData(item, 'category');
  const slotR = readOwnData(item, 'slot');
  if (!idR.ok || !catR.ok || !slotR.ok) return null;
  if (!isSafeString(idR.value) || !isSafeString(catR.value)) return null;
  return {
    id: idR.value,
    category: catR.value,
    slot: slotR.exists && isSafeString(slotR.value) ? slotR.value : null,
  };
}

export function createWeaponPairingState(options = {}) {
  const classR = isPlainObject(options) ? readOwnData(options, 'classId') : { ok: false };
  const classId = classR.ok && isSafeString(classR.value) ? classR.value : 'warrior';
  return deepFreeze({
    version: MODULE_VERSION,
    classId,
    slots: {
      weapon: null,
      offhand: null,
      ring1: null,
      ring2: null,
      amulet: null,
      belt: null,
    },
    offhandLocked: false,
    offhandLockReason: null,
  });
}

function validateState(state) {
  if (!isPlainObject(state)) return { ok: false, reason: 'INVALID_STATE_OBJECT' };
  const classR = readOwnData(state, 'classId');
  const slotsR = readOwnData(state, 'slots');
  const lockR = readOwnData(state, 'offhandLocked');
  const lockReasonR = readOwnData(state, 'offhandLockReason');
  if (!classR.ok || !slotsR.ok || !lockR.ok || !lockReasonR.ok) {
    return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
  }
  if (!isSafeString(classR.value) || !isPlainObject(slotsR.value)) {
    return { ok: false, reason: 'INVALID_STATE_FIELDS' };
  }
  if (typeof lockR.value !== 'boolean') {
    return { ok: false, reason: 'INVALID_LOCK_FLAG' };
  }
  const cleanSlots = {};
  for (const s of ALL_MANAGED_SLOTS) {
    const r = readOwnData(slotsR.value, s);
    if (!r.ok) return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    if (r.value === null || r.value === undefined) {
      cleanSlots[s] = null;
    } else {
      const ci = cloneItem(r.value);
      if (!ci) return { ok: false, reason: 'CORRUPTED_SLOT_ITEM' };
      cleanSlots[s] = ci;
    }
  }
  return {
    ok: true,
    state: {
      version: MODULE_VERSION,
      classId: classR.value,
      slots: cleanSlots,
      offhandLocked: lockR.value,
      offhandLockReason: lockReasonR.exists && typeof lockReasonR.value === 'string'
        ? lockReasonR.value
        : null,
    },
  };
}

export function isAccessorySlot(slotId) {
  if (typeof slotId !== 'string' || slotId.length === 0) return false;
  return ACCESSORY_SET.has(slotId);
}

export function isAccessory3dAttached(slotId) {
  // Fail-closed: unknown or empty slots are never attached as 3D visuals
  if (!isAccessorySlot(slotId)) return null;
  return false;
}

export function getWeaponCategorySpec(categoryId) {
  if (typeof categoryId !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(WEAPON_CATEGORIES, categoryId)
    ? WEAPON_CATEGORIES[categoryId]
    : null;
}

export function getPairingStatus(state) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason });
  const { slots, offhandLocked, offhandLockReason } = v.state;
  const w = slots.weapon;
  const o = slots.offhand;
  let pairingType = 'empty';
  let iconMode = 'none';
  let meshMode = 'none';

  if (w) {
    const spec = getWeaponCategorySpec(w.category);
    if (spec) {
      iconMode = spec.iconMode;
      meshMode = spec.meshMode;
      if (TWO_HAND_SET.has(w.category)) {
        pairingType = 'two_hand_locked';
      } else if (w.category === 'dual_swords' || w.category === 'dual_daggers') {
        pairingType = 'dual_wield';
      } else if (w.category === 'wand') {
        pairingType = o && o.category === 'spellbook' ? 'wand_spellbook_set' : 'wand_only';
      } else if (w.category === 'one_hand_sword') {
        pairingType = o && o.category === 'shield' ? 'sword_and_shield' : 'one_hand_sword_only';
      }
    }
  } else if (o) {
    pairingType = 'offhand_only';
    iconMode = 'single';
    meshMode = 'single';
  }

  return deepFreeze({
    ok: true,
    pairingType,
    iconMode,
    meshMode,
    offhandLocked,
    offhandLockReason,
    accessory3dVisual: false,
  });
}

export function equipItem(state, itemInput) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, state: null });
  if (!isPlainObject(itemInput)) {
    return deepFreeze({ ok: false, reason: 'INVALID_ITEM_OBJECT', state: v.state });
  }
  const idR = readOwnData(itemInput, 'id');
  const catR = readOwnData(itemInput, 'category');
  const slotR = readOwnData(itemInput, 'slot');
  if (!idR.ok || !catR.ok || !slotR.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', state: v.state });
  }
  if (!isSafeString(idR.value) || !isSafeString(catR.value) || !isSafeString(slotR.value)) {
    return deepFreeze({ ok: false, reason: 'INVALID_ITEM_FIELDS', state: v.state });
  }

  const item = { id: idR.value, category: catR.value, slot: slotR.value };
  const next = v.state;

  // Accessory slots: bag & stat only, never 3D visual
  if (isAccessorySlot(item.slot)) {
    const expectedCategoryMap = {
      ring1: 'ring',
      ring2: 'ring',
      amulet: 'amulet',
      belt: 'belt',
    };
    if (item.category !== expectedCategoryMap[item.slot]) {
      return deepFreeze({ ok: false, reason: 'ACCESSORY_CATEGORY_MISMATCH', state: next });
    }
    next.slots[item.slot] = item;
    return deepFreeze({
      ok: true,
      slot: item.slot,
      attach3dVisual: false,
      statOnly: true,
      state: next,
    });
  }

  if (item.slot !== 'weapon' && item.slot !== 'offhand') {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_SLOT', state: next });
  }

  const spec = getWeaponCategorySpec(item.category);
  if (!spec) {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_WEAPON_CATEGORY', state: next });
  }

  // Rule 1: One-hand sword CANNOT be equipped in offhand (no dual 1H swords)
  if (item.category === 'one_hand_sword' && item.slot === 'offhand') {
    return deepFreeze({ ok: false, reason: 'DUAL_ONE_HAND_SWORD_FORBIDDEN', state: next });
  }

  // Check slot compatibility
  if (!spec.allowedSlots.includes(item.slot)) {
    return deepFreeze({ ok: false, reason: 'INVALID_SLOT_FOR_CATEGORY', state: next });
  }

  // Rule 3: Dual swords / dual daggers restricted to rogue/assassin
  if (spec.handedness === 'dual') {
    if (!DUAL_WIELD_ALLOWED_CLASSES.includes(next.classId)) {
      return deepFreeze({ ok: false, reason: 'DUAL_WIELD_CLASS_RESTRICTED', state: next });
    }
    next.slots.weapon = item;
    next.slots.offhand = null;
    next.offhandLocked = true;
    next.offhandLockReason = 'DUAL_WIELD_OCCUPIES_BOTH_HANDS';
    return deepFreeze({
      ok: true,
      slot: 'weapon',
      iconMode: spec.iconMode,
      meshMode: spec.meshMode,
      occupiesBothHands: true,
      offhandLocked: true,
      state: next,
    });
  }

  // Rule 2: Two-hand weapons automatically lock & clear offhand
  if (spec.handedness === '2h') {
    next.slots.weapon = item;
    next.slots.offhand = null;
    next.offhandLocked = true;
    next.offhandLockReason = 'TWO_HAND_WEAPON_EQUIPPED';
    return deepFreeze({
      ok: true,
      slot: 'weapon',
      iconMode: spec.iconMode,
      meshMode: spec.meshMode,
      offhandLocked: true,
      state: next,
    });
  }

  // Offhand equipping rules
  if (item.slot === 'offhand') {
    if (next.offhandLocked) {
      return deepFreeze({ ok: false, reason: 'OFFHAND_LOCKED', state: next });
    }
    const main = next.slots.weapon;
    if (item.category === 'spellbook') {
      if (main && main.category !== 'wand') {
        return deepFreeze({ ok: false, reason: 'SPELLBOOK_REQUIRES_WAND', state: next });
      }
    } else if (item.category === 'shield') {
      if (main && main.category === 'wand') {
        return deepFreeze({ ok: false, reason: 'WAND_PAIRS_WITH_SPELLBOOK', state: next });
      }
    }
    next.slots.offhand = item;
    return deepFreeze({
      ok: true,
      slot: 'offhand',
      iconMode: spec.iconMode,
      meshMode: spec.meshMode,
      offhandLocked: false,
      state: next,
    });
  }

  // Mainhand 1h sword or wand
  next.slots.weapon = item;
  next.offhandLocked = false;
  next.offhandLockReason = null;

  // Enforce pairing harmony if existing offhand conflicts
  if (next.slots.offhand) {
    if (item.category === 'one_hand_sword' && next.slots.offhand.category === 'spellbook') {
      next.slots.offhand = null;
    } else if (item.category === 'wand' && next.slots.offhand.category === 'shield') {
      next.slots.offhand = null;
    }
  }

  return deepFreeze({
    ok: true,
    slot: 'weapon',
    iconMode: spec.iconMode,
    meshMode: spec.meshMode,
    offhandLocked: false,
    state: next,
  });
}

export function unequipSlot(state, slotId) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, state: null });
  if (typeof slotId !== 'string' || !ALL_MANAGED_SLOTS.includes(slotId)) {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_SLOT', state: v.state });
  }
  const next = v.state;
  next.slots[slotId] = null;
  if (slotId === 'weapon') {
    next.offhandLocked = false;
    next.offhandLockReason = null;
  }
  return deepFreeze({ ok: true, slot: slotId, state: next });
}
