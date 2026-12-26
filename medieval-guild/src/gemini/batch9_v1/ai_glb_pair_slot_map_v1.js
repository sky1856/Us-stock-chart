// ai_glb_pair_slot_map_v1.js
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// Bag icon (1 image) <-> 3D left/right hand & foot split mapping table
//
// Canonical axis (main glb_toolkit, Draft #834): left = +X, right = -X
// (DEF-hand.L sits at +X). Therefore an x-cut assigns:
//   left:  x >= 0   (the boundary plane x = 0 belongs to the LEFT side)
//   right: x <  0
// Boundary vertices must go to the left result only; the host/toolkit
// must not duplicate them into the right result.
//
// This module is a pure mapping CANDIDATE only. It does not split any
// mesh. Actual split verification is the host / glb_toolkit's job:
// left/right socket assignment, material assignment (shared vs cloned),
// and original/clone lifetime (original retained until both results
// exist, then disposed exactly once; clones disposed with their owner).
// Until the host performs and records that verification, verified=false
// and applied=false everywhere in this module.

export const MODULE_ID = 'ai_glb_pair_slot_map_v1';
export const MODULE_VERSION = '1.1.0';

export const MODULE_META = Object.freeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  verified: false,
  applied: false,
  scope: 'pure-mapping-candidate-only',
  wiringStatus: 'unwired-candidate',
});

export const VALID_SPLIT_MODES = Object.freeze(['x-cut', 'single-clone', 'none']);

// Axis-cut contract. boundarySide is explicit: x = 0 belongs to 'left'.
export const AXIS_CUT_CONTRACT = Object.freeze({
  convention: 'left=+X,right=-X',
  source: 'main glb_toolkit (#834): DEF-hand.L at +X',
  left: 'x>=0',
  right: 'x<0',
  boundary: 0,
  boundarySide: 'left',
  verified: false,
});

// What the host / glb_toolkit must verify before any split result may be
// treated as verified. This module only names the candidate mapping.
export const SPLIT_VERIFICATION_CONTRACT = Object.freeze({
  scope: 'pure-mapping-candidate-only',
  verifier: 'host/glb_toolkit',
  verified: false,
  applied: false,
  requiredChecks: Object.freeze([
    'left-right-socket-assignment',
    'material-assignment-shared-or-cloned',
    'original-clone-lifetime-and-single-dispose',
    'boundary-x0-assigned-to-left-only',
    'empty-side-result',
    'mirror-normals-and-winding',
  ]),
  socketPolicy: 'host-must-verify-each-result-attaches-to-its-canonical-bone-socket',
  materialPolicy: 'host-must-verify-material-shared-or-cloned-per-result',
  cloneLifetimePolicy:
    'host-must-verify-original-retained-until-all-results-created-then-disposed-once',
});

// Legacy (pre-canonical) bone names. These appear ONLY as alias keys here
// and as legacyBoneAlias metadata; targets always carry canonical names.
export const LEGACY_BONE_ALIASES = Object.freeze({
  hand_r: 'DEF-hand.R',
  hand_l: 'DEF-hand.L',
  foot_r: 'DEF-foot.R',
  foot_l: 'DEF-foot.L',
  weapon_r: 'DEF-hand.R',
  weapon_l: 'DEF-hand.L',
  offhand_l: 'DEF-forearm.L',
  head: 'DEF-head',
  spine_torso: 'DEF-spine',
});

// Canonical bone names confirmed against the main rig. Helm/armor bones
// below are reasonable rig-style candidates, explicitly unverified.
export const CANONICAL_BONES = Object.freeze({
  weapon: 'DEF-hand.R',
  shield: 'DEF-forearm.L',
  handLeft: 'DEF-hand.L',
  handRight: 'DEF-hand.R',
  footLeft: 'DEF-foot.L',
  footRight: 'DEF-foot.R',
});

function target(fields) {
  return Object.freeze(fields);
}

export const PAIR_SLOT_MAPPINGS = Object.freeze({
  gloves: Object.freeze({
    category: 'gloves',
    label: '장갑',
    bagIconCount: 1,
    iconMode: 'pair',
    splitMode: 'x-cut',
    mirrorRightToLeft: true,
    // Glove 3D attachment is not implemented in the main game yet.
    attach3dVisual: false,
    attach3dStatus: 'main-unimplemented-unwired',
    wiringStatus: 'unwired-candidate',
    // Reference asset name only; existence in main is not verified here.
    referenceAssetName: 'eq-gauntlets',
    referenceAssetNameStatus: 'reference-only-unverified',
    splitVerification: SPLIT_VERIFICATION_CONTRACT,
    targets: Object.freeze([
      target({
        side: 'right', bone: 'DEF-hand.R', legacyBoneAlias: 'hand_r',
        boneStatus: 'canonical', meshPart: 'glove_r', axisCut: 'x<0',
        cloneFromSource: false,
      }),
      target({
        side: 'left', bone: 'DEF-hand.L', legacyBoneAlias: 'hand_l',
        boneStatus: 'canonical', meshPart: 'glove_l', axisCut: 'x>=0',
        cloneFromSource: false,
      }),
    ]),
  }),
  boots: Object.freeze({
    category: 'boots',
    label: '부츠',
    bagIconCount: 1,
    iconMode: 'pair',
    splitMode: 'x-cut',
    mirrorRightToLeft: true,
    attach3dVisual: false,
    attach3dStatus: 'host-verification-required-unwired',
    wiringStatus: 'unwired-candidate',
    referenceAssetName: 'eq-cloth-boots',
    referenceAssetNameStatus: 'reference-only-unverified',
    splitVerification: SPLIT_VERIFICATION_CONTRACT,
    targets: Object.freeze([
      target({
        side: 'right', bone: 'DEF-foot.R', legacyBoneAlias: 'foot_r',
        boneStatus: 'canonical', meshPart: 'boot_r', axisCut: 'x<0',
        cloneFromSource: false,
      }),
      target({
        side: 'left', bone: 'DEF-foot.L', legacyBoneAlias: 'foot_l',
        boneStatus: 'canonical', meshPart: 'boot_l', axisCut: 'x>=0',
        cloneFromSource: false,
      }),
    ]),
  }),
  dual_swords: Object.freeze({
    category: 'dual_swords',
    label: '쌍검',
    bagIconCount: 1,
    iconMode: 'crossed',
    splitMode: 'single-clone',
    mirrorRightToLeft: false,
    attach3dVisual: false,
    attach3dStatus: 'host-verification-required-unwired',
    wiringStatus: 'unwired-candidate',
    referenceAssetName: null,
    referenceAssetNameStatus: 'unmapped-reference',
    splitVerification: SPLIT_VERIFICATION_CONTRACT,
    targets: Object.freeze([
      target({
        side: 'right', bone: 'DEF-hand.R', legacyBoneAlias: 'weapon_r',
        boneStatus: 'canonical', meshPart: 'sword_main', axisCut: null,
        cloneFromSource: false,
      }),
      target({
        side: 'left', bone: 'DEF-hand.L', legacyBoneAlias: 'weapon_l',
        boneStatus: 'canonical', meshPart: 'sword_clone', axisCut: null,
        cloneFromSource: true,
      }),
    ]),
  }),
  dual_daggers: Object.freeze({
    category: 'dual_daggers',
    label: '쌍단검',
    bagIconCount: 1,
    iconMode: 'crossed',
    splitMode: 'single-clone',
    mirrorRightToLeft: false,
    attach3dVisual: false,
    attach3dStatus: 'host-verification-required-unwired',
    wiringStatus: 'unwired-candidate',
    referenceAssetName: null,
    referenceAssetNameStatus: 'unmapped-reference',
    splitVerification: SPLIT_VERIFICATION_CONTRACT,
    targets: Object.freeze([
      target({
        side: 'right', bone: 'DEF-hand.R', legacyBoneAlias: 'weapon_r',
        boneStatus: 'canonical', meshPart: 'dagger_main', axisCut: null,
        cloneFromSource: false,
      }),
      target({
        side: 'left', bone: 'DEF-hand.L', legacyBoneAlias: 'weapon_l',
        boneStatus: 'canonical', meshPart: 'dagger_clone', axisCut: null,
        cloneFromSource: true,
      }),
    ]),
  }),
  helm: Object.freeze({
    category: 'helm',
    label: '투구',
    bagIconCount: 1,
    iconMode: 'single',
    splitMode: 'none',
    mirrorRightToLeft: false,
    attach3dVisual: false,
    attach3dStatus: 'host-verification-required-unwired',
    wiringStatus: 'unwired-candidate',
    referenceAssetName: null,
    referenceAssetNameStatus: 'unmapped-reference',
    splitVerification: SPLIT_VERIFICATION_CONTRACT,
    targets: Object.freeze([
      target({
        // Rig-style candidate name; not confirmed against the main rig.
        side: 'center', bone: 'DEF-head', legacyBoneAlias: 'head',
        boneStatus: 'candidate-unverified', meshPart: 'helm_main',
        axisCut: null, cloneFromSource: false,
      }),
    ]),
  }),
  armor: Object.freeze({
    category: 'armor',
    label: '갑옷',
    bagIconCount: 1,
    iconMode: 'single',
    splitMode: 'none',
    mirrorRightToLeft: false,
    attach3dVisual: false,
    attach3dStatus: 'host-verification-required-unwired',
    wiringStatus: 'unwired-candidate',
    referenceAssetName: null,
    referenceAssetNameStatus: 'unmapped-reference',
    splitVerification: SPLIT_VERIFICATION_CONTRACT,
    targets: Object.freeze([
      target({
        // Rig-style candidate name; not confirmed against the main rig.
        side: 'center', bone: 'DEF-spine', legacyBoneAlias: 'spine_torso',
        boneStatus: 'candidate-unverified', meshPart: 'armor_main',
        axisCut: null, cloneFromSource: false,
      }),
    ]),
  }),
  weapon: Object.freeze({
    category: 'weapon',
    label: '주무기',
    bagIconCount: 1,
    iconMode: 'single',
    splitMode: 'none',
    mirrorRightToLeft: false,
    attach3dVisual: false,
    attach3dStatus: 'host-verification-required-unwired',
    wiringStatus: 'unwired-candidate',
    referenceAssetName: null,
    referenceAssetNameStatus: 'unmapped-reference',
    splitVerification: SPLIT_VERIFICATION_CONTRACT,
    targets: Object.freeze([
      target({
        side: 'right', bone: 'DEF-hand.R', legacyBoneAlias: 'weapon_r',
        boneStatus: 'canonical', meshPart: 'weapon_main', axisCut: null,
        cloneFromSource: false,
      }),
    ]),
  }),
  shield: Object.freeze({
    category: 'shield',
    label: '방패',
    bagIconCount: 1,
    iconMode: 'single',
    splitMode: 'none',
    mirrorRightToLeft: false,
    attach3dVisual: false,
    attach3dStatus: 'host-verification-required-unwired',
    wiringStatus: 'unwired-candidate',
    referenceAssetName: null,
    referenceAssetNameStatus: 'unmapped-reference',
    splitVerification: SPLIT_VERIFICATION_CONTRACT,
    targets: Object.freeze([
      target({
        side: 'left', bone: 'DEF-forearm.L', legacyBoneAlias: 'offhand_l',
        boneStatus: 'canonical', meshPart: 'shield_main', axisCut: null,
        cloneFromSource: false,
      }),
    ]),
  }),
});

const REQUEST_KEYS = Object.freeze([
  'category',
  'sourceMeshId',
  'overrideSplitMode',
  'expectedModuleVersion',
  'requestedSides',
]);
const VALID_SIDES = Object.freeze(['left', 'right', 'center']);

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

// Reads one own enumerable data property without invoking any getter.
// Returns ok=false for accessor properties; throws only if a Proxy trap
// throws, which callers convert to a fail-closed result.
function readOwnData(obj, key) {
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (!desc) return { ok: true, exists: false, value: undefined };
  if ('get' in desc || 'set' in desc) return { ok: false, exists: true, value: undefined };
  if (desc.enumerable !== true) return { ok: false, exists: true, value: undefined };
  return { ok: true, exists: true, value: desc.value };
}

function isSafeString(v, maxLen) {
  return (
    typeof v === 'string' &&
    v.length > 0 &&
    v.length <= maxLen &&
    v.trim() === v &&
    // No control characters.
    !/[\u0000-\u001f\u007f]/.test(v)
  );
}

// Snapshots an array strictly through own data descriptors: holes,
// accessor elements, extra own properties (including a custom iterator),
// subclass/custom prototypes and non-string elements are all rejected.
// The input's iterator is never used.
function snapshotStringArray(value, maxLen) {
  if (!Array.isArray(value)) return { ok: false, values: null };
  if (Object.getPrototypeOf(value) !== Array.prototype) {
    return { ok: false, values: null };
  }
  const lenDesc = Object.getOwnPropertyDescriptor(value, 'length');
  if (!lenDesc || 'get' in lenDesc || 'set' in lenDesc) {
    return { ok: false, values: null };
  }
  const len = lenDesc.value;
  if (!Number.isInteger(len) || len < 0 || len > maxLen) {
    return { ok: false, values: null };
  }
  for (const key of Reflect.ownKeys(value)) {
    if (key === 'length') continue;
    if (typeof key !== 'string') return { ok: false, values: null };
    const idx = Number(key);
    if (!Number.isInteger(idx) || idx < 0 || idx >= len || String(idx) !== key) {
      return { ok: false, values: null };
    }
  }
  const values = [];
  for (let i = 0; i < len; i += 1) {
    const desc = Object.getOwnPropertyDescriptor(value, String(i));
    if (!desc) return { ok: false, values: null }; // hole
    if ('get' in desc || 'set' in desc || desc.enumerable !== true) {
      return { ok: false, values: null };
    }
    if (!isSafeString(desc.value, 16)) return { ok: false, values: null };
    values.push(desc.value);
  }
  return { ok: true, values };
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
    version: MODULE_VERSION,
    verified: false,
    applied: false,
    mirrorRightToLeft: null,
    attach3dVisual: false,
    wiringStatus: 'unwired-candidate',
    attachments: [],
  });
}

export function getPairSlotMapping(category) {
  try {
    if (!isSafeString(category, 64)) return null;
    return Object.prototype.hasOwnProperty.call(PAIR_SLOT_MAPPINGS, category)
      ? PAIR_SLOT_MAPPINGS[category]
      : null;
  } catch {
    return null;
  }
}

// request: {
//   category: string (required, known category),
//   sourceMeshId: string (required, 1..128 chars, no padding/controls),
//   overrideSplitMode?: must equal the mapping's splitMode if present
//     (present-but-undefined/null is rejected; no silent default),
//   expectedModuleVersion?: must equal MODULE_VERSION if present,
//   requestedSides?: array snapshot that must list exactly the mapping's
//     target sides, in target order, with no duplicates.
// }
// Unknown keys are rejected. Any Proxy trap exception, getter, hole or
// custom iterator fails closed as { ok: false } without propagating.
export function resolveGlbAttachments(request) {
  try {
    if (!isPlainObject(request)) return failure('INVALID_REQUEST_OBJECT');

    for (const key of Reflect.ownKeys(request)) {
      if (typeof key !== 'string' || !REQUEST_KEYS.includes(key)) {
        return failure('UNKNOWN_REQUEST_FIELD');
      }
    }

    const catR = readOwnData(request, 'category');
    const meshR = readOwnData(request, 'sourceMeshId');
    const customModeR = readOwnData(request, 'overrideSplitMode');
    const versionR = readOwnData(request, 'expectedModuleVersion');
    const sidesR = readOwnData(request, 'requestedSides');
    if (!catR.ok || !meshR.ok || !customModeR.ok || !versionR.ok || !sidesR.ok) {
      return failure('ACCESSOR_PROPERTY_FORBIDDEN');
    }
    if (!catR.exists || !meshR.exists) return failure('MISSING_REQUEST_FIELDS');
    if (!isSafeString(catR.value, 64) || !isSafeString(meshR.value, 128)) {
      return failure('INVALID_REQUEST_FIELDS');
    }
    const spec = getPairSlotMapping(catR.value);
    if (!spec) return failure('UNKNOWN_CATEGORY');

    if (versionR.exists && versionR.value !== MODULE_VERSION) {
      return failure('VERSION_MISMATCH');
    }
    if (customModeR.exists) {
      if (
        typeof customModeR.value !== 'string' ||
        !VALID_SPLIT_MODES.includes(customModeR.value)
      ) {
        return failure('INVALID_SPLIT_MODE');
      }
      if (customModeR.value !== spec.splitMode) {
        return failure('SPLIT_MODE_MISMATCH');
      }
    }
    if (sidesR.exists) {
      const snap = snapshotStringArray(sidesR.value, 3);
      if (!snap.ok) return failure('INVALID_REQUESTED_SIDES');
      const expected = spec.targets.map((t) => t.side);
      const seen = new Set();
      for (const side of snap.values) {
        if (!VALID_SIDES.includes(side) || seen.has(side)) {
          return failure('INVALID_REQUESTED_SIDES');
        }
        seen.add(side);
      }
      if (
        snap.values.length !== expected.length ||
        snap.values.some((side, i) => side !== expected[i])
      ) {
        return failure('REQUESTED_SIDES_MISMATCH');
      }
    }

    const attachments = spec.targets.map((t) => ({
      sourceMeshId: meshR.value,
      side: t.side,
      bone: t.bone,
      socketBone: t.bone,
      legacyBoneAlias: t.legacyBoneAlias,
      boneStatus: t.boneStatus,
      meshPart: t.meshPart,
      splitMode: spec.splitMode,
      cloneFromSource: t.cloneFromSource,
      axisCut: t.axisCut,
      mirrorRightToLeft: spec.mirrorRightToLeft,
      attach3dVisual: spec.attach3dVisual,
      verified: false,
    }));

    return deepFreeze({
      ok: true,
      version: MODULE_VERSION,
      verified: false,
      applied: false,
      category: spec.category,
      bagIconCount: spec.bagIconCount,
      iconMode: spec.iconMode,
      splitMode: spec.splitMode,
      mirrorRightToLeft: spec.mirrorRightToLeft,
      attach3dVisual: spec.attach3dVisual,
      attach3dStatus: spec.attach3dStatus,
      wiringStatus: spec.wiringStatus,
      referenceAssetName: spec.referenceAssetName,
      referenceAssetNameStatus: spec.referenceAssetNameStatus,
      axisCutContract: AXIS_CUT_CONTRACT,
      splitVerification: SPLIT_VERIFICATION_CONTRACT,
      attachments,
    });
  } catch {
    // Proxy traps / revoked proxies must never propagate to the caller.
    return failure('INVALID_REQUEST_OBJECT');
  }
}

export function listAllPairCategories() {
  return deepFreeze(Object.keys(PAIR_SLOT_MAPPINGS));
}
