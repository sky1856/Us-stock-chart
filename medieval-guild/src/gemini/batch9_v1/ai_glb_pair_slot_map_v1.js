// ai_glb_pair_slot_map_v1.js
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// Bag icon (1 image) <-> 3D left/right hand & foot split mapping table

export const MODULE_ID = 'ai_glb_pair_slot_map_v1';
export const MODULE_VERSION = '1.0.0';

export const VALID_SPLIT_MODES = Object.freeze(['x-cut', 'single-clone', 'none']);

export const PAIR_SLOT_MAPPINGS = Object.freeze({
  gloves: Object.freeze({
    category: 'gloves',
    label: '장갑',
    bagIconCount: 1,
    iconMode: 'pair',
    splitMode: 'x-cut',
    mirrorRightToLeft: true,
    targets: Object.freeze([
      Object.freeze({ side: 'right', bone: 'hand_r', meshPart: 'glove_r', axisCut: 'x>=0' }),
      Object.freeze({ side: 'left', bone: 'hand_l', meshPart: 'glove_l', axisCut: 'x<0' }),
    ]),
  }),
  boots: Object.freeze({
    category: 'boots',
    label: '부츠',
    bagIconCount: 1,
    iconMode: 'pair',
    splitMode: 'x-cut',
    mirrorRightToLeft: true,
    targets: Object.freeze([
      Object.freeze({ side: 'right', bone: 'foot_r', meshPart: 'boot_r', axisCut: 'x>=0' }),
      Object.freeze({ side: 'left', bone: 'foot_l', meshPart: 'boot_l', axisCut: 'x<0' }),
    ]),
  }),
  dual_swords: Object.freeze({
    category: 'dual_swords',
    label: '쌍검',
    bagIconCount: 1,
    iconMode: 'crossed',
    splitMode: 'single-clone',
    mirrorRightToLeft: false,
    targets: Object.freeze([
      Object.freeze({ side: 'right', bone: 'weapon_r', meshPart: 'sword_main', cloneFromSource: false }),
      Object.freeze({ side: 'left', bone: 'weapon_l', meshPart: 'sword_clone', cloneFromSource: true }),
    ]),
  }),
  dual_daggers: Object.freeze({
    category: 'dual_daggers',
    label: '쌍단검',
    bagIconCount: 1,
    iconMode: 'crossed',
    splitMode: 'single-clone',
    mirrorRightToLeft: false,
    targets: Object.freeze([
      Object.freeze({ side: 'right', bone: 'weapon_r', meshPart: 'dagger_main', cloneFromSource: false }),
      Object.freeze({ side: 'left', bone: 'weapon_l', meshPart: 'dagger_clone', cloneFromSource: true }),
    ]),
  }),
  helm: Object.freeze({
    category: 'helm',
    label: '투구',
    bagIconCount: 1,
    iconMode: 'single',
    splitMode: 'none',
    mirrorRightToLeft: false,
    targets: Object.freeze([
      Object.freeze({ side: 'center', bone: 'head', meshPart: 'helm_main' }),
    ]),
  }),
  armor: Object.freeze({
    category: 'armor',
    label: '갑옷',
    bagIconCount: 1,
    iconMode: 'single',
    splitMode: 'none',
    mirrorRightToLeft: false,
    targets: Object.freeze([
      Object.freeze({ side: 'center', bone: 'spine_torso', meshPart: 'armor_main' }),
    ]),
  }),
  weapon: Object.freeze({
    category: 'weapon',
    label: '주무기',
    bagIconCount: 1,
    iconMode: 'single',
    splitMode: 'none',
    mirrorRightToLeft: false,
    targets: Object.freeze([
      Object.freeze({ side: 'right', bone: 'weapon_r', meshPart: 'weapon_main' }),
    ]),
  }),
  shield: Object.freeze({
    category: 'shield',
    label: '방패',
    bagIconCount: 1,
    iconMode: 'single',
    splitMode: 'none',
    mirrorRightToLeft: false,
    targets: Object.freeze([
      Object.freeze({ side: 'left', bone: 'offhand_l', meshPart: 'shield_main' }),
    ]),
  }),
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

export function getPairSlotMapping(category) {
  if (!isSafeString(category)) return null;
  return Object.prototype.hasOwnProperty.call(PAIR_SLOT_MAPPINGS, category)
    ? PAIR_SLOT_MAPPINGS[category]
    : null;
}

export function resolveGlbAttachments(request) {
  if (!isPlainObject(request)) {
    return deepFreeze({ ok: false, reason: 'INVALID_REQUEST_OBJECT', attachments: [] });
  }
  const catR = readOwnData(request, 'category');
  const meshR = readOwnData(request, 'sourceMeshId');
  const customModeR = readOwnData(request, 'overrideSplitMode');
  if (!catR.ok || !meshR.ok || !customModeR.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', attachments: [] });
  }
  if (!isSafeString(catR.value) || !isSafeString(meshR.value, 128)) {
    return deepFreeze({ ok: false, reason: 'INVALID_REQUEST_FIELDS', attachments: [] });
  }
  const spec = getPairSlotMapping(catR.value);
  if (!spec) {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_CATEGORY', attachments: [] });
  }
  if (customModeR.exists && customModeR.value !== undefined) {
    if (typeof customModeR.value !== 'string' || !VALID_SPLIT_MODES.includes(customModeR.value)) {
      return deepFreeze({ ok: false, reason: 'INVALID_SPLIT_MODE', attachments: [] });
    }
    if (customModeR.value !== spec.splitMode) {
      return deepFreeze({ ok: false, reason: 'SPLIT_MODE_MISMATCH', attachments: [] });
    }
  }
  const attachments = spec.targets.map((t) => ({
    sourceMeshId: meshR.value,
    side: t.side,
    bone: t.bone,
    meshPart: t.meshPart,
    splitMode: spec.splitMode,
    cloneFromSource: Boolean(t.cloneFromSource),
    axisCut: t.axisCut || null,
  }));

  return deepFreeze({
    ok: true,
    category: spec.category,
    bagIconCount: spec.bagIconCount,
    iconMode: spec.iconMode,
    splitMode: spec.splitMode,
    attachments,
  });
}

export function listAllPairCategories() {
  return deepFreeze(Object.keys(PAIR_SLOT_MAPPINGS));
}
