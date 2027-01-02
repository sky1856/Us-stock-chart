// ai_glb_lod_policy_v1.js
// Pure ES module (0 external dependencies, no unseeded RNG)
// Per-scene .glb triangle budgets & LOD selection policy — v1.4.0
//
// v1.4.0 (DOT 8114745497 declared-evidence boundary fix):
// - NONE_STAT_ONLY availability is exclusive: a stat-only slot whose
//   declared availableLodLevels is anything other than exactly
//   ['NONE_STAT_ONLY'] (e.g. mixed with LOD0_ORIGINAL, visual-only, or [])
//   carries 3D-availability evidence contradicting stat-only and HOLDs
//   (STAT_ONLY_EVIDENCE_CONFLICT / STAT_ONLY_AVAILABILITY_NOT_EXCLUSIVE)
//   instead of confirming STAT_ONLY_WITHIN_BUDGET. Symmetrically, a visual
//   asset declaring NONE_STAT_ONLY in availableLodLevels (alone or mixed
//   with visual LODs) is an evidence contradiction HOLD.
// - The receipt-bound evidence tuple now also binds shared-resource meta:
//   assetCategory, declared availableLodLevels (as a set), and per-instance
//   textureBytes/memoryBytes. Rows sharing one receipt/asset/generation/
//   index but declaring differing meta (e.g. texture/memory bytes 1 vs
//   99,999,999, or declared vs omitted) HOLD every sharer; only identical
//   meta may share a receipt. No byte counts are estimated or inferred:
//   declared values are compared as-is, and real render-host proof remains
//   separate (verified/applied=false).
//
// v1.3.0 (DOT 8107496500 declared-evidence boundary fix):
// - A loadReceiptId is bound to one evidence tuple: selected asset id +
//   version, measured LOD, measured index count, and loadRuntimeGeneration.
//   Reusing one receipt across rows with any differing tuple field holds
//   every row sharing it (HOLD_EVIDENCE_CONTRADICTION); identical tuples
//   may share a receipt (shared resource). Missing runtime generation is
//   incomplete evidence, never confirmed.
// - Stat-only accessory slots carrying actual visual-load evidence
//   (loaded status, selected LOD asset/version, load receipt, nonzero
//   texture/memory bytes) contradict NONE_STAT_ONLY and HOLD instead of
//   confirming STAT_ONLY. Declared-evidence checks only; real render-host
//   proof remains verified/applied=false.
//
// v1.2.0 (DOT 8092379964 LOD boundary fix):
// - Numeric measured sums are preserved separately from policy/asset/load
//   evidence. A measured number alone never confirms the selected LOD,
//   its asset existence, or that it loaded.
// - Confirmation binds, per visual asset: explicit measuredLodLevel equal
//   to policy, availableLodLevels containing it, measuredIndexCount,
//   selectedLodAssetId + selectedLodAssetVersion, and loadStatus 'loaded'
//   + loadReceiptId (assetId already required with measured data).
//   Missing evidence is HOLD (evidence incomplete); contradictory evidence
//   (e.g. availableLodLevels excludes the claimed/policy LOD, or a load
//   receipt without 'loaded') is HOLD with effectiveLodLevel null.
// - Aggregate verdicts prioritize any row hold over measured-within /
//   partial / estimate verdicts; measured totals stay reported as numbers.
// - Empty scene (0 items) is EMPTY_SCENE_NO_ASSETS, distinct from an
//   accessory-only STAT_ONLY_WITHIN_BUDGET scene.
// - Note for future #842: real 3-stage LOD material groups / distance
//   ordering are not checked here; this module only binds declared
//   evidence, it does not inspect GLB material groups.
//
// v1.1.0 (DOT HOLD fix):
// - Profile triangles are ESTIMATES, never measurements. Example that forced
//   this: 12 armor at the LOD0 profile estimate is 216,000 tris and looked
//   "within budget", while the actual 12 armor GLBs measured 403,148 tris.
//   Without measured input, withinBudget is null (unconfirmed) and only
//   estimatedWithinBudget / estimateOnly are reported.
// - Measured input (per instance): measuredTris and/or measuredIndexCount,
//   plus assetId (required with measured data), measuredLodLevel,
//   availableLodLevels, instanceCount, textureBytesPerInstance,
//   memoryBytesPerInstance and loadStatus are kept distinct from estimates.
//   When every visual asset is measured and none failed/pending loading,
//   the budget verdict is decided from measured totals only.
// - LOD1/LOD2 assets are not known to exist. Selecting one without a
//   declared availableLodLevels entry or measured data for that LOD is
//   lodAssetStatus 'unsupported_hold', effectiveLodLevel null, hold true,
//   with the LOD0 fallback estimate shown separately. It is never reported
//   as a usable lightweight asset.
// - LD-01: budget overrun is a SOFT flag. evaluateSceneBudget returns
//   ok:true with withinBudget:false (measured overrun); callers MUST check
//   withinBudget / budgetVerdict. ok:false means invalid input only.
// - LD-02: accessory slots (ring1/ring2/amulet/belt, 0 tris,
//   NONE_STAT_ONLY) validate every supplied sibling field (category,
//   distance, count, measured, ...) BEFORE the stat-only short-circuit.
//   Absent category/distance stays allowed for accessories; supplied
//   invalid values are rejected, never silently ignored.
// - Distance: act2 non-armor <12m LOD1, 12m..30m LOD1, >=30m LOD2;
//   act2 armor always LOD2; act1 always LOD0. Missing distance for a
//   visual asset is rejected (no silent 0 default).
// - Categories outside the profile table map explicitly to 'prop'
//   (rune/helm/gloves/boots/cloak, categoryMapped:true); anything else is
//   rejected UNKNOWN_ASSET_CATEGORY. No silent fallback.
// - assets array is snapshotted through own data descriptors only: index
//   getters are never invoked, holes / accessor entries / custom iterator
//   / extra own properties / Proxy traps that throw all fail closed.

export const MODULE_ID = 'ai_glb_lod_policy_v1';
export const MODULE_VERSION = '1.4.0';
export const MAX_SAFE_TRIS = 50000000;
export const MAX_ASSET_ENTRIES = 100000;
export const MAX_INSTANCE_COUNT = 10000;
export const MAX_TOTAL_INSTANCES = 1000000;
export const MAX_DISTANCE_METERS = 10000;

export const MODULE_META = Object.freeze({
  moduleId: MODULE_ID,
  version: MODULE_VERSION,
  verified: false,
  applied: false,
  estimateOnlyByDefault: true,
  measuredInputRequiredForBudgetConfirmation: true,
  evidenceBindingRequiredForConfirmation: true,
});

export const ZERO_TRI_ACCESSORY_SLOTS = Object.freeze(['ring1', 'ring2', 'amulet', 'belt']);

export const BUDGET_POLICY = Object.freeze({
  overBudget: 'soft_flag',
  okRemainsTrueOnOverBudget: true,
  callerMustCheck: 'withinBudget',
  unconfirmedWithinBudget: null,
  estimateOnlyWithinBudget: null,
});

export const EVIDENCE_POLICY = Object.freeze({
  numericSumSeparateFromEvidence: true,
  confirmationRequires: Object.freeze([
    'assetId',
    'measuredIndexCount',
    'measuredLodLevelEqualsPolicy',
    'availableLodLevelsIncludesPolicy',
    'selectedLodAssetId',
    'selectedLodAssetVersion',
    'loadStatusLoaded',
    'loadReceiptId',
    'loadRuntimeGeneration',
    'receiptBoundToSingleEvidenceTuple',
    'receiptBoundToSharedResourceMeta',
    'statOnlyAvailabilityExclusiveNone',
  ]),
  missingEvidence: 'hold_evidence_incomplete',
  contradictoryEvidence: 'hold_effective_lod_null',
  aggregateHoldPriority: true,
  emptySceneVerdict: 'EMPTY_SCENE_NO_ASSETS',
  accessoryOnlyVerdict: 'STAT_ONLY_WITHIN_BUDGET',
});

export const DISTANCE_POLICY = Object.freeze({
  act1_small: 'always LOD0_ORIGINAL regardless of distance',
  act2_siege_armor: 'always LOD2_LIGHTWEIGHT regardless of distance',
  act2_siege_other: 'distance <12m LOD1_MEDIUM, 12m<=distance<30m LOD1_MEDIUM, distance>=30m LOD2_LIGHTWEIGHT',
  missingDistanceVisualAsset: 'rejected INVALID_DISTANCE (no silent default)',
});

export const SCENE_BUDGETS = Object.freeze({
  act1_small: Object.freeze({
    sceneId: 'act1_small',
    label: '1막 소규모 씬',
    textureTier: '2k_original',
    defaultLod: 'LOD0_ORIGINAL',
    maxTotalTris: 250000,
    armorLodMode: 'original_2k',
    maxTextureSize: 2048,
  }),
  act2_siege: Object.freeze({
    sceneId: 'act2_siege',
    label: '2막 공성전 대규모 씬',
    textureTier: '1k_compressed',
    defaultLod: 'LOD2_LIGHTWEIGHT',
    maxTotalTris: 120000,
    armorLodMode: 'lightweight_lod',
    maxTextureSize: 1024,
  }),
});

// ESTIMATED profile triangles per instance. These are planning estimates,
// not measurements of any real GLB (see header). Basis is exported so no
// caller can mistake them for measured index counts.
export const ASSET_LOD_PROFILE_BASIS = 'estimated_unmeasured';
export const ASSET_LOD_PROFILES = Object.freeze({
  armor: Object.freeze({
    LOD0_ORIGINAL: 18000,
    LOD1_MEDIUM: 9000,
    LOD2_LIGHTWEIGHT: 4200,
  }),
  weapon: Object.freeze({
    LOD0_ORIGINAL: 6500,
    LOD1_MEDIUM: 3200,
    LOD2_LIGHTWEIGHT: 1800,
  }),
  shield: Object.freeze({
    LOD0_ORIGINAL: 4800,
    LOD1_MEDIUM: 2400,
    LOD2_LIGHTWEIGHT: 1200,
  }),
  prop: Object.freeze({
    LOD0_ORIGINAL: 3000,
    LOD1_MEDIUM: 1500,
    LOD2_LIGHTWEIGHT: 700,
  }),
});
export const ESTIMATED_ASSET_LOD_PROFILES = ASSET_LOD_PROFILES;

// Explicit category -> profile mapping. rune/helm/gloves/boots/cloak have
// no dedicated profile; they use the prop estimate and are flagged
// categoryMapped:true. Unlisted categories are rejected, not mapped.
export const CATEGORY_PROFILE_MAP = Object.freeze({
  armor: 'armor',
  weapon: 'weapon',
  shield: 'shield',
  prop: 'prop',
  rune: 'prop',
  helm: 'prop',
  gloves: 'prop',
  boots: 'prop',
  cloak: 'prop',
});

export const KNOWN_LOD_LEVELS = Object.freeze([
  'LOD0_ORIGINAL',
  'LOD1_MEDIUM',
  'LOD2_LIGHTWEIGHT',
  'NONE_STAT_ONLY',
]);

export const LOAD_STATUSES = Object.freeze([
  'loaded',
  'failed',
  'pending',
  'not_loaded',
  'unknown',
]);

const REQUEST_FIELDS = Object.freeze([
  'sceneId', 'slotId', 'assetCategory', 'distanceMeters',
  'assetId', 'id', 'instanceCount',
  'measuredTris', 'measuredIndexCount', 'measuredLodLevel',
  'availableLodLevels', 'loadStatus',
  'selectedLodAssetId', 'selectedLodAssetVersion', 'loadReceiptId', 'loadRuntimeGeneration',
  'textureBytesPerInstance', 'textureBytes',
  'memoryBytesPerInstance', 'memoryBytes',
]);
const ASSET_ENTRY_FIELDS = Object.freeze(REQUEST_FIELDS.filter((f) => f !== 'sceneId'));

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function isSafeInt(v, min = 0, max = MAX_SAFE_TRIS) {
  return typeof v === 'number' && Number.isFinite(v) && Number.isSafeInteger(v) && v >= min && v <= max;
}

function isSafeString(v, maxLen = 128) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen;
}

function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Object.isFrozen(obj)) return obj;
  for (const key of Object.keys(obj)) deepFreeze(obj[key]);
  return Object.freeze(obj);
}

function fail(reason, extra) {
  return deepFreeze({ ok: false, reason, moduleVersion: MODULE_VERSION, meta: MODULE_META, ...(extra || {}) });
}

// Snapshot own data properties without invoking getters. Accessor
// properties, symbol keys, unknown fields and throwing Proxy traps all
// fail closed. Returns { ok, fields: Map-like object, present: Set }.
function readFields(obj, allowedFields) {
  let plain = false;
  try {
    plain = isPlainObject(obj);
  } catch {
    return { ok: false, reason: 'INVALID_REQUEST_OBJECT' };
  }
  if (!plain) return { ok: false, reason: 'INVALID_REQUEST_OBJECT' };
  try {
    const symbols = Object.getOwnPropertySymbols(obj);
    if (symbols.length > 0) return { ok: false, reason: 'UNKNOWN_FIELD' };
    const names = Object.getOwnPropertyNames(obj);
    const fields = Object.create(null);
    const present = new Set();
    for (const name of names) {
      const desc = Object.getOwnPropertyDescriptor(obj, name);
      if (!desc) return { ok: false, reason: 'INVALID_REQUEST_OBJECT' };
      if ('get' in desc || 'set' in desc) {
        return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', field: name };
      }
      if (!allowedFields.includes(name)) {
        return { ok: false, reason: 'UNKNOWN_FIELD', field: name };
      }
      fields[name] = desc.value;
      present.add(name);
    }
    return { ok: true, fields, present };
  } catch {
    return { ok: false, reason: 'INVALID_REQUEST_OBJECT' };
  }
}

// Snapshot an array through own data descriptors only. Index getters are
// never invoked; holes, accessor entries, custom iterators, extra own
// properties, non-Array.prototype prototypes and throwing Proxy traps
// fail closed.
function snapshotArray(arr, maxLength) {
  try {
    if (!Array.isArray(arr)) return { ok: false, reason: 'INVALID_ASSET_LIST' };
    if (Object.getPrototypeOf(arr) !== Array.prototype) {
      return { ok: false, reason: 'INVALID_ASSET_LIST' };
    }
    if (Object.getOwnPropertySymbols(arr).length > 0) {
      return { ok: false, reason: 'CUSTOM_ITERATOR_FORBIDDEN' };
    }
    const lengthDesc = Object.getOwnPropertyDescriptor(arr, 'length');
    if (!lengthDesc || 'get' in lengthDesc || 'set' in lengthDesc) {
      return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', field: 'length' };
    }
    const length = lengthDesc.value;
    if (!isSafeInt(length, 0, maxLength)) {
      return { ok: false, reason: 'INVALID_ASSET_COUNT' };
    }
    for (const name of Object.getOwnPropertyNames(arr)) {
      if (name === 'length') continue;
      if (!/^(0|[1-9][0-9]*)$/.test(name) || Number(name) >= length) {
        return { ok: false, reason: 'INVALID_ASSET_LIST', field: name };
      }
    }
    const values = new Array(length);
    for (let i = 0; i < length; i += 1) {
      const desc = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!desc) return { ok: false, reason: 'ASSET_LIST_HOLE', index: i };
      if ('get' in desc || 'set' in desc) {
        return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', index: i };
      }
      values[i] = desc.value;
    }
    return { ok: true, values };
  } catch {
    return { ok: false, reason: 'INVALID_ASSET_LIST' };
  }
}

export function getSceneBudget(sceneId) {
  if (!isSafeString(sceneId, 64)) return null;
  return Object.prototype.hasOwnProperty.call(SCENE_BUDGETS, sceneId)
    ? SCENE_BUDGETS[sceneId]
    : null;
}

// Validate every supplied field, then resolve. Shared by
// selectLodForAsset and evaluateSceneBudget so accessory validation
// (LD-02) cannot be bypassed through either entry point.
function resolveAsset(scene, fields, present) {
  const has = (k) => present.has(k);

  // --- identity ---
  let assetId = null;
  if (has('assetId') && has('id') && fields.assetId !== fields.id) {
    return fail('ASSET_ID_MISMATCH');
  }
  if (has('assetId') || has('id')) {
    const v = has('assetId') ? fields.assetId : fields.id;
    if (!isSafeString(v)) return fail('INVALID_ASSET_ID');
    assetId = v;
  }

  // --- slot / category (validated even for accessory slots: LD-02) ---
  let slotId = null;
  if (has('slotId')) {
    if (!isSafeString(fields.slotId, 64)) return fail('INVALID_SLOT_ID');
    slotId = fields.slotId;
  }
  const isAccessorySlot = slotId !== null && ZERO_TRI_ACCESSORY_SLOTS.includes(slotId);

  let requestedCategory = null;
  let profileCategory = null;
  if (has('assetCategory')) {
    if (!isSafeString(fields.assetCategory, 64)
      || !Object.prototype.hasOwnProperty.call(CATEGORY_PROFILE_MAP, fields.assetCategory)) {
      return fail('UNKNOWN_ASSET_CATEGORY');
    }
    requestedCategory = fields.assetCategory;
    profileCategory = CATEGORY_PROFILE_MAP[requestedCategory];
  } else if (!isAccessorySlot) {
    return fail('UNKNOWN_ASSET_CATEGORY');
  }

  // --- distance (validated if supplied; required for visual assets) ---
  let distanceMeters = null;
  if (has('distanceMeters')) {
    const d = fields.distanceMeters;
    if (typeof d !== 'number' || !Number.isFinite(d) || d < 0 || d > MAX_DISTANCE_METERS) {
      return fail('INVALID_DISTANCE');
    }
    distanceMeters = d;
  } else if (!isAccessorySlot) {
    return fail('INVALID_DISTANCE');
  }

  // --- instance count (explicit; absent means one, and says so) ---
  let instanceCount = 1;
  const instanceCountProvided = has('instanceCount');
  if (instanceCountProvided) {
    if (!isSafeInt(fields.instanceCount, 1, MAX_INSTANCE_COUNT)) {
      return fail('INVALID_INSTANCE_COUNT');
    }
    instanceCount = fields.instanceCount;
  }

  // --- measured data (per instance), distinct from estimates ---
  const hasMeasuredTris = has('measuredTris');
  const hasMeasuredIndex = has('measuredIndexCount');
  const hasMeasured = hasMeasuredTris || hasMeasuredIndex;
  let measuredTrisPerInstance = null;
  let measuredIndexCountPerInstance = null;
  let actualIndexCountBasis = null;
  if (hasMeasuredTris) {
    if (!isSafeInt(fields.measuredTris, 0, MAX_SAFE_TRIS)) return fail('INVALID_MEASURED_TRIS');
    measuredTrisPerInstance = fields.measuredTris;
  }
  if (hasMeasuredIndex) {
    if (!isSafeInt(fields.measuredIndexCount, 0, MAX_SAFE_TRIS * 3)
      || fields.measuredIndexCount % 3 !== 0) {
      return fail('INVALID_MEASURED_INDEX_COUNT');
    }
    measuredIndexCountPerInstance = fields.measuredIndexCount;
    actualIndexCountBasis = 'measured_index_count';
    const trisFromIndex = fields.measuredIndexCount / 3;
    if (hasMeasuredTris && trisFromIndex !== measuredTrisPerInstance) {
      return fail('MEASURED_TRIS_INDEX_MISMATCH');
    }
    measuredTrisPerInstance = trisFromIndex;
  } else if (hasMeasuredTris) {
    measuredIndexCountPerInstance = measuredTrisPerInstance * 3;
    actualIndexCountBasis = 'derived_from_measured_tris';
  }
  if (hasMeasured && assetId === null) return fail('MEASURED_REQUIRES_ASSET_ID');
  if (hasMeasured && !isAccessorySlot && measuredTrisPerInstance === 0) {
    return fail('MEASURED_TRIS_ZERO_FOR_VISUAL_ASSET');
  }
  if (hasMeasured && isAccessorySlot && measuredTrisPerInstance !== 0) {
    return fail('ACCESSORY_MEASURED_TRIS_NONZERO');
  }

  let measuredLodLevel = null;
  if (has('measuredLodLevel')) {
    if (!KNOWN_LOD_LEVELS.includes(fields.measuredLodLevel)) {
      return fail('INVALID_MEASURED_LOD_LEVEL');
    }
    if (!hasMeasured) return fail('MEASURED_LOD_WITHOUT_MEASURED_TRIS');
    measuredLodLevel = fields.measuredLodLevel;
  }

  // --- declared LOD asset availability ---
  let availableLodLevels = null;
  if (has('availableLodLevels')) {
    const snap = snapshotArray(fields.availableLodLevels, KNOWN_LOD_LEVELS.length);
    if (!snap.ok) return fail(snap.reason === 'INVALID_ASSET_LIST' ? 'INVALID_AVAILABLE_LOD_LEVELS' : snap.reason);
    const seen = new Set();
    for (const v of snap.values) {
      if (!KNOWN_LOD_LEVELS.includes(v) || seen.has(v)) {
        return fail('INVALID_AVAILABLE_LOD_LEVELS');
      }
      seen.add(v);
    }
    availableLodLevels = snap.values;
  }

  // --- load status / memory / texture (actuals, null when unknown) ---
  let loadStatus = 'unknown';
  const loadStatusProvided = has('loadStatus');
  if (loadStatusProvided) {
    if (!LOAD_STATUSES.includes(fields.loadStatus)) return fail('INVALID_LOAD_STATUS');
    loadStatus = fields.loadStatus;
  }
  const stringField = (name, reason) => {
    if (!has(name)) return { ok: true, value: null };
    if (!isSafeString(fields[name])) return { ok: false, reason };
    return { ok: true, value: fields[name] };
  };
  const lodAssetIdR = stringField('selectedLodAssetId', 'INVALID_SELECTED_LOD_ASSET_ID');
  if (!lodAssetIdR.ok) return fail(lodAssetIdR.reason);
  const lodAssetVersionR = stringField('selectedLodAssetVersion', 'INVALID_SELECTED_LOD_ASSET_VERSION');
  if (!lodAssetVersionR.ok) return fail(lodAssetVersionR.reason);
  const loadReceiptR = stringField('loadReceiptId', 'INVALID_LOAD_RECEIPT_ID');
  if (!loadReceiptR.ok) return fail(loadReceiptR.reason);
  const selectedLodAssetId = lodAssetIdR.value;
  const selectedLodAssetVersion = lodAssetVersionR.value;
  const loadReceiptId = loadReceiptR.value;
  const runtimeGenR = stringField('loadRuntimeGeneration', 'INVALID_LOAD_RUNTIME_GENERATION');
  if (!runtimeGenR.ok) return fail(runtimeGenR.reason);
  const loadRuntimeGeneration = runtimeGenR.value;
  const byteField = (canonical, alias) => {
    if (has(canonical) && has(alias) && fields[canonical] !== fields[alias]) {
      return { ok: false, reason: 'BYTE_FIELD_MISMATCH' };
    }
    if (!has(canonical) && !has(alias)) return { ok: true, value: null };
    const v = has(canonical) ? fields[canonical] : fields[alias];
    if (!isSafeInt(v, 0, 1099511627776)) return { ok: false, reason: 'INVALID_BYTE_COUNT' };
    return { ok: true, value: v };
  };
  const textureR = byteField('textureBytesPerInstance', 'textureBytes');
  if (!textureR.ok) return fail(textureR.reason);
  const memoryR = byteField('memoryBytesPerInstance', 'memoryBytes');
  if (!memoryR.ok) return fail(memoryR.reason);
  const textureBytesPerInstance = textureR.value;
  const memoryBytesPerInstance = memoryR.value;
  const textureBytes = textureBytesPerInstance === null ? null : textureBytesPerInstance * instanceCount;
  const memoryBytes = memoryBytesPerInstance === null ? null : memoryBytesPerInstance * instanceCount;
  if ((textureBytes !== null && !Number.isSafeInteger(textureBytes))
    || (memoryBytes !== null && !Number.isSafeInteger(memoryBytes))) {
    return fail('BYTE_TOTAL_OVERFLOW');
  }

  const base = {
    ok: true,
    moduleVersion: MODULE_VERSION,
    meta: MODULE_META,
    sceneId: scene.sceneId,
    assetId,
    slotId,
    assetCategory: requestedCategory,
    requestedCategory,
    profileCategory,
    categoryMapped: requestedCategory !== null && profileCategory !== requestedCategory,
    categoryMapping: requestedCategory === null
      ? null
      : (profileCategory === requestedCategory ? 'direct' : 'prop_fallback_explicit'),
    distanceMeters,
    instanceCount,
    instanceCountProvided,
    loadStatus,
    loadStatusProvided,
    textureBytesPerInstance,
    textureBytes,
    memoryBytesPerInstance,
    memoryBytes,
    availableLodLevels,
    availabilityKnown: availableLodLevels !== null,
    selectedLodAssetId,
    selectedLodAssetVersion,
    loadReceiptId,
    loadRuntimeGeneration,
    measuredIndexCountProvided: hasMeasuredIndex,
  };

  // --- accessory short-circuit, only after all validation above ---
  if (isAccessorySlot) {
    const accHoldReasons = [];
    if (measuredLodLevel !== null && measuredLodLevel !== 'NONE_STAT_ONLY') {
      accHoldReasons.push('MEASURED_LOD_DIFFERS_FROM_POLICY');
    }
    if (availableLodLevels !== null && availableLodLevels.length > 0
      && !availableLodLevels.includes('NONE_STAT_ONLY')) {
      accHoldReasons.push('AVAILABLE_LOD_CONTRADICTS_MEASURED');
    }
    // NONE_STAT_ONLY availability is exclusive: any declared availability
    // other than exactly ['NONE_STAT_ONLY'] (mixed with a visual LOD,
    // visual-only, or empty) is 3D-availability evidence contradicting a
    // stat-only slot, never a STAT_ONLY confirmation.
    const accAvailabilityNotExclusive = availableLodLevels !== null
      && !(availableLodLevels.length === 1 && availableLodLevels[0] === 'NONE_STAT_ONLY');
    if (accAvailabilityNotExclusive) {
      accHoldReasons.push('STAT_ONLY_AVAILABILITY_NOT_EXCLUSIVE');
    }
    const accDeclaresVisualLod = availableLodLevels !== null
      && availableLodLevels.some((l) => l !== 'NONE_STAT_ONLY');
    if (loadReceiptId !== null && loadStatus !== 'loaded') {
      accHoldReasons.push('LOAD_RECEIPT_CONTRADICTS_STATUS');
    }
    if (accDeclaresVisualLod || loadStatus === 'loaded' || selectedLodAssetId !== null
      || selectedLodAssetVersion !== null || loadReceiptId !== null
      || loadRuntimeGeneration !== null
      || (textureBytesPerInstance !== null && textureBytesPerInstance > 0)
      || (memoryBytesPerInstance !== null && memoryBytesPerInstance > 0)) {
      accHoldReasons.push('STAT_ONLY_EVIDENCE_CONFLICT');
    }
    if (loadStatus === 'failed') accHoldReasons.push('LOAD_FAILED');
    if (loadStatus === 'pending' || loadStatus === 'not_loaded') accHoldReasons.push('LOAD_PENDING');
    const accHold = accHoldReasons.length > 0;
    return deepFreeze({
      ...base,
      lodLevel: 'NONE_STAT_ONLY',
      plannedLodLevel: 'NONE_STAT_ONLY',
      effectiveLodLevel: 'NONE_STAT_ONLY',
      lodAssetStatus: accHold ? 'stat_only_hold' : 'stat_only',
      evidenceStatus: accHold ? 'contradiction' : 'stat_only',
      evidenceComplete: !accHold,
      confirmed: !accHold,
      lodPolicyMet: !accHold,
      triangles: 0,
      trianglesPerInstance: 0,
      trianglesBasis: 'stat_only_zero',
      estimated: false,
      estimateOnly: false,
      estimatedTrianglesPerInstance: 0,
      estimatedTriangles: 0,
      measuredTrianglesPerInstance: hasMeasured ? 0 : null,
      measuredTriangles: hasMeasured ? 0 : null,
      measuredLodLevel,
      actualIndexCountPerInstance: hasMeasured ? 0 : null,
      actualIndexCount: hasMeasured ? 0 : null,
      actualIndexCountBasis,
      textureTier: 'none',
      maxTextureSize: 0,
      attach3dVisual: false,
      statOnly: true,
      hold: accHold,
      holdReasons: accHoldReasons,
      usableForRender: false,
    });
  }

  // --- policy LOD selection (12m/30m, armor, act1 rules unchanged) ---
  let lodLevel;
  if (scene.sceneId === 'act1_small') {
    lodLevel = 'LOD0_ORIGINAL';
  } else if (requestedCategory === 'armor' || profileCategory === 'armor') {
    lodLevel = 'LOD2_LIGHTWEIGHT';
  } else if (distanceMeters >= 30) {
    lodLevel = 'LOD2_LIGHTWEIGHT';
  } else {
    // Both <12m and 12m..30m resolve to LOD1 in act2 (no LOD0 in siege).
    lodLevel = 'LOD1_MEDIUM';
  }

  const profile = ASSET_LOD_PROFILES[profileCategory];
  const estimatedTrianglesPerInstance = profile[lodLevel];
  const estimatedTriangles = estimatedTrianglesPerInstance * instanceCount;
  const measuredTriangles = hasMeasured ? measuredTrisPerInstance * instanceCount : null;
  if (!isSafeInt(estimatedTriangles, 0, MAX_SAFE_TRIS)
    || (measuredTriangles !== null && !isSafeInt(measuredTriangles, 0, MAX_SAFE_TRIS))) {
    return fail('TRI_BUDGET_OVERFLOW');
  }

  // --- does the selected LOD asset actually exist, and is it loaded? ---
  // Numeric measured values above are preserved regardless; they are not
  // evidence of LOD identity, asset existence, or load state by themselves.
  const declaredAvailable = availableLodLevels !== null && availableLodLevels.includes(lodLevel);
  // Excluding the policy LOD contradicts only an implied policy claim
  // (measured number with no explicit measuredLodLevel, or a selected-asset
  // claim). An explicit measured LOD is checked against availability below
  // and against policy as a mismatch, not as an availability contradiction.
  const availabilityContradicts = availableLodLevels !== null && !declaredAvailable
    && ((hasMeasured && measuredLodLevel === null)
      || (!hasMeasured && selectedLodAssetId !== null));
  const measuredAvailabilityContradicts = hasMeasured && measuredLodLevel !== null
    && availableLodLevels !== null && !availableLodLevels.includes(measuredLodLevel);
  const receiptContradicts = (loadReceiptId !== null && loadStatus !== 'loaded')
    || (loadRuntimeGeneration !== null && loadReceiptId === null);
  // NONE_STAT_ONLY is exclusive to stat-only slots: a visual asset
  // declaring it (alone or mixed with visual LODs) contradicts itself.
  const statOnlyAvailabilityDeclared = availableLodLevels !== null
    && availableLodLevels.includes('NONE_STAT_ONLY');
  const contradiction = availabilityContradicts || measuredAvailabilityContradicts
    || receiptContradicts || statOnlyAvailabilityDeclared;

  const missingEvidence = [];
  if (hasMeasured) {
    if (measuredLodLevel === null) missingEvidence.push('MEASURED_LOD_LEVEL_MISSING');
    if (!hasMeasuredIndex) missingEvidence.push('MEASURED_INDEX_COUNT_MISSING');
    if (availableLodLevels === null) missingEvidence.push('AVAILABLE_LOD_LEVELS_MISSING');
    if (selectedLodAssetId === null) missingEvidence.push('SELECTED_LOD_ASSET_ID_MISSING');
    if (selectedLodAssetVersion === null) missingEvidence.push('SELECTED_LOD_ASSET_VERSION_MISSING');
    if (loadStatus !== 'loaded') missingEvidence.push('LOAD_NOT_CONFIRMED_LOADED');
    if (loadReceiptId === null) missingEvidence.push('LOAD_RECEIPT_MISSING');
    if (loadRuntimeGeneration === null) missingEvidence.push('LOAD_RUNTIME_GENERATION_MISSING');
  }
  const evidenceComplete = hasMeasured && !contradiction
    && measuredLodLevel === lodLevel && missingEvidence.length === 0;

  let lodAssetStatus;
  let effectiveLodLevel;
  let evidenceStatus;
  const holdReasons = [];
  if (contradiction) {
    lodAssetStatus = 'evidence_contradiction_hold';
    effectiveLodLevel = null;
    evidenceStatus = 'contradiction';
    if (measuredAvailabilityContradicts) holdReasons.push('AVAILABLE_LOD_CONTRADICTS_MEASURED');
    else if (availabilityContradicts) holdReasons.push('AVAILABLE_LOD_EXCLUDES_SELECTED');
    if (statOnlyAvailabilityDeclared) holdReasons.push('AVAILABLE_LOD_INCLUDES_STAT_ONLY');
    if (receiptContradicts) holdReasons.push('LOAD_RECEIPT_CONTRADICTS_STATUS');
  } else if (hasMeasured && measuredLodLevel !== null && measuredLodLevel !== lodLevel) {
    lodAssetStatus = 'measured_different_lod';
    effectiveLodLevel = measuredLodLevel;
    evidenceStatus = 'policy_mismatch';
    holdReasons.push('MEASURED_LOD_DIFFERS_FROM_POLICY');
  } else if (evidenceComplete) {
    lodAssetStatus = 'measured';
    effectiveLodLevel = lodLevel;
    evidenceStatus = 'complete';
  } else if (hasMeasured) {
    lodAssetStatus = 'measured_evidence_incomplete_hold';
    effectiveLodLevel = measuredLodLevel === lodLevel ? lodLevel : null;
    evidenceStatus = 'incomplete';
    holdReasons.push('LOD_EVIDENCE_INCOMPLETE');
  } else if (lodLevel === 'LOD0_ORIGINAL') {
    lodAssetStatus = 'original_unmeasured';
    effectiveLodLevel = lodLevel;
    evidenceStatus = 'unmeasured';
  } else if (declaredAvailable) {
    lodAssetStatus = 'declared_available_unmeasured';
    effectiveLodLevel = lodLevel;
    evidenceStatus = 'unmeasured';
  } else {
    lodAssetStatus = 'unsupported_hold';
    effectiveLodLevel = null;
    evidenceStatus = 'unsupported';
    holdReasons.push('LOD_ASSET_UNSUPPORTED');
  }
  if (loadStatus === 'failed') holdReasons.push('LOAD_FAILED');
  if (loadStatus === 'pending' || loadStatus === 'not_loaded') holdReasons.push('LOAD_PENDING');
  const hold = holdReasons.length > 0;
  const unsupported = lodAssetStatus === 'unsupported_hold';
  const confirmed = evidenceComplete && !hold;

  return deepFreeze({
    ...base,
    lodLevel,
    plannedLodLevel: lodLevel,
    effectiveLodLevel,
    lodAssetStatus,
    evidenceStatus,
    evidenceComplete,
    confirmed,
    missingEvidence,
    lodPolicyMet: effectiveLodLevel === lodLevel && !contradiction,
    // triangles = measured total when measured, otherwise the ESTIMATE.
    // trianglesBasis / estimated / estimateOnly always say which.
    triangles: hasMeasured ? measuredTriangles : estimatedTriangles,
    trianglesPerInstance: hasMeasured ? measuredTrisPerInstance : estimatedTrianglesPerInstance,
    trianglesBasis: hasMeasured ? 'measured' : 'estimated',
    estimated: !hasMeasured,
    estimateOnly: !hasMeasured,
    estimatedTrianglesPerInstance,
    estimatedTriangles,
    estimatedIndexCountPerInstance: estimatedTrianglesPerInstance * 3,
    measuredTrianglesPerInstance: hasMeasured ? measuredTrisPerInstance : null,
    measuredTriangles,
    measuredLodLevel: hasMeasured ? measuredLodLevel : null,
    measuredLodLevelProvided: measuredLodLevel !== null,
    actualIndexCountPerInstance: hasMeasured ? measuredIndexCountPerInstance : null,
    actualIndexCount: hasMeasured ? measuredIndexCountPerInstance * instanceCount : null,
    actualIndexCountBasis,
    fallbackLodLevel: unsupported ? 'LOD0_ORIGINAL' : null,
    fallbackEstimatedTrianglesPerInstance: unsupported ? profile.LOD0_ORIGINAL : null,
    fallbackEstimatedTriangles: unsupported ? profile.LOD0_ORIGINAL * instanceCount : null,
    textureTier: scene.textureTier,
    textureTierBasis: 'policy_cap_not_measured',
    maxTextureSize: scene.maxTextureSize,
    attach3dVisual: true,
    statOnly: false,
    hold,
    holdReasons,
    usableForRender: !hold,
  });
}

export function selectLodForAsset(request) {
  const read = readFields(request, REQUEST_FIELDS);
  if (!read.ok) {
    return fail(read.reason === 'INVALID_REQUEST_OBJECT' ? 'INVALID_REQUEST_OBJECT' : read.reason,
      read.field ? { field: read.field } : undefined);
  }
  if (!read.present.has('sceneId')) return fail('UNKNOWN_SCENE_ID');
  const scene = getSceneBudget(read.fields.sceneId);
  if (!scene) return fail('UNKNOWN_SCENE_ID');
  return resolveAsset(scene, read.fields, read.present);
}

export function evaluateSceneBudget(sceneId, assets) {
  const scene = getSceneBudget(sceneId);
  if (!scene) return fail('UNKNOWN_SCENE_ID');
  const snap = snapshotArray(assets, MAX_ASSET_ENTRIES);
  if (!snap.ok) {
    return fail(snap.reason, {
      ...(snap.field ? { field: snap.field } : {}),
      ...(snap.index !== undefined ? { index: snap.index } : {}),
    });
  }

  const resolved = [];
  let estimatedTotalTris = 0;
  let measuredTotalTris = 0;
  let totalInstances = 0;
  let visualCount = 0;
  let measuredCount = 0;
  let accessoryCount = 0;
  let loadFailedCount = 0;
  let loadPendingCount = 0;
  let unsupportedLodCount = 0;
  let holdCount = 0;
  let confirmedCount = 0;
  let evidenceIncompleteCount = 0;
  let evidenceContradictionCount = 0;
  let policyMismatchCount = 0;
  let totalTextureBytes = null;
  let totalMemoryBytes = null;
  let textureCoverageCount = 0;
  let memoryCoverageCount = 0;

  for (let i = 0; i < snap.values.length; i += 1) {
    const read = readFields(snap.values[i], ASSET_ENTRY_FIELDS);
    if (!read.ok) {
      return fail(read.reason === 'INVALID_REQUEST_OBJECT' ? 'INVALID_ASSET_ENTRY' : read.reason,
        { index: i, ...(read.field ? { field: read.field } : {}) });
    }
    const pick = resolveAsset(scene, read.fields, read.present);
    if (!pick.ok) return fail(pick.reason, { index: i });
    if (!isSafeInt(estimatedTotalTris + pick.estimatedTriangles, 0, MAX_SAFE_TRIS)
      || (pick.measuredTriangles !== null
        && !isSafeInt(measuredTotalTris + pick.measuredTriangles, 0, MAX_SAFE_TRIS))) {
      return fail('TRI_BUDGET_OVERFLOW', { index: i });
    }
    totalInstances += pick.instanceCount;
    if (totalInstances > MAX_TOTAL_INSTANCES) {
      return fail('INSTANCE_COUNT_OVERFLOW', { index: i });
    }
    estimatedTotalTris += pick.estimatedTriangles;
    if (pick.measuredTriangles !== null) measuredTotalTris += pick.measuredTriangles;
    if (pick.statOnly) {
      accessoryCount += 1;
    } else {
      visualCount += 1;
      if (pick.measuredTriangles !== null) measuredCount += 1;
    }
    if (pick.loadStatus === 'failed') loadFailedCount += 1;
    if (pick.loadStatus === 'pending' || pick.loadStatus === 'not_loaded') loadPendingCount += 1;
    if (pick.lodAssetStatus === 'unsupported_hold') unsupportedLodCount += 1;
    if (pick.hold) holdCount += 1;
    if (pick.confirmed && !pick.statOnly) confirmedCount += 1;
    if (pick.evidenceStatus === 'incomplete') evidenceIncompleteCount += 1;
    if (pick.evidenceStatus === 'contradiction') evidenceContradictionCount += 1;
    if (pick.evidenceStatus === 'policy_mismatch') policyMismatchCount += 1;
    if (pick.textureBytes !== null) {
      totalTextureBytes = (totalTextureBytes || 0) + pick.textureBytes;
      textureCoverageCount += 1;
      if (!Number.isSafeInteger(totalTextureBytes)) return fail('BYTE_TOTAL_OVERFLOW', { index: i });
    }
    if (pick.memoryBytes !== null) {
      totalMemoryBytes = (totalMemoryBytes || 0) + pick.memoryBytes;
      memoryCoverageCount += 1;
      if (!Number.isSafeInteger(totalMemoryBytes)) return fail('BYTE_TOTAL_OVERFLOW', { index: i });
    }
    resolved.push(pick);
  }

  // Cross-row receipt binding: one receipt = one evidence tuple, including
  // shared-resource meta (category, declared availability set, per-instance
  // texture/memory bytes). Identical tuples may share (shared resource);
  // any differing field — declared vs omitted included — holds all rows
  // sharing that receipt. Measured numbers are preserved; no byte count is
  // estimated or inferred from another row.
  {
    const byReceipt = new Map();
    resolved.forEach((row, idx) => {
      if (row.loadReceiptId === null) return;
      const tuple = JSON.stringify([
        row.selectedLodAssetId, row.selectedLodAssetVersion,
        row.measuredLodLevel, row.actualIndexCountPerInstance,
        row.loadRuntimeGeneration, row.loadStatus,
        row.assetCategory,
        row.availableLodLevels === null ? null : [...row.availableLodLevels].sort(),
        row.textureBytesPerInstance, row.memoryBytesPerInstance,
      ]);
      if (!byReceipt.has(row.loadReceiptId)) byReceipt.set(row.loadReceiptId, { tuples: new Set(), idxs: [] });
      const g = byReceipt.get(row.loadReceiptId);
      g.tuples.add(tuple); g.idxs.push(idx);
    });
    for (const g of byReceipt.values()) {
      if (g.tuples.size <= 1) continue;
      for (const idx of g.idxs) {
        const row = resolved[idx];
        if (row.holdReasons.includes('LOAD_RECEIPT_TUPLE_CONFLICT')) continue;
        resolved[idx] = deepFreeze({
          ...row,
          confirmed: false,
          evidenceComplete: false,
          evidenceStatus: 'contradiction',
          lodAssetStatus: row.statOnly ? 'stat_only_hold' : 'evidence_contradiction_hold',
          effectiveLodLevel: row.statOnly ? row.effectiveLodLevel : null,
          lodPolicyMet: false,
          hold: true,
          holdReasons: [...row.holdReasons, 'LOAD_RECEIPT_TUPLE_CONFLICT'],
          usableForRender: false,
        });
      }
    }
    holdCount = resolved.filter((r) => r.hold).length;
    confirmedCount = resolved.filter((r) => r.confirmed && !r.statOnly).length;
    evidenceContradictionCount = resolved.filter((r) => r.evidenceStatus === 'contradiction').length;
    evidenceIncompleteCount = resolved.filter((r) => r.evidenceStatus === 'incomplete').length;
    policyMismatchCount = resolved.filter((r) => r.evidenceStatus === 'policy_mismatch').length;
  }

  const unmeasuredVisualCount = visualCount - measuredCount;
  const estimateOnly = visualCount > 0 && measuredCount === 0;
  const partialMeasured = measuredCount > 0 && unmeasuredVisualCount > 0;
  const isEmptyScene = resolved.length === 0;
  const isAccessoryOnlyScene = visualCount === 0 && accessoryCount > 0;
  const numericMeasuredWithinBudget = visualCount > 0 && unmeasuredVisualCount === 0
    ? measuredTotalTris <= scene.maxTotalTris
    : null;
  const confirmed = holdCount === 0 && loadFailedCount === 0 && loadPendingCount === 0
    && (isAccessoryOnlyScene
      || (visualCount > 0 && confirmedCount === visualCount));
  const measuredWithinBudget = confirmed
    ? (isAccessoryOnlyScene ? true : numericMeasuredWithinBudget)
    : null;
  const estimatedWithinBudget = estimatedTotalTris <= scene.maxTotalTris;

  let budgetVerdict;
  if (isEmptyScene) budgetVerdict = 'EMPTY_SCENE_NO_ASSETS';
  else if (loadFailedCount > 0) budgetVerdict = 'HOLD_LOAD_FAILURE';
  else if (loadPendingCount > 0) budgetVerdict = 'HOLD_LOAD_PENDING';
  else if (evidenceContradictionCount > 0) budgetVerdict = 'HOLD_EVIDENCE_CONTRADICTION';
  else if (policyMismatchCount > 0) budgetVerdict = 'HOLD_MEASURED_LOD_DIFFERS_FROM_POLICY';
  else if (evidenceIncompleteCount > 0) budgetVerdict = 'HOLD_LOD_EVIDENCE_INCOMPLETE';
  else if (unsupportedLodCount > 0 && measuredCount === 0) budgetVerdict = 'HOLD_UNSUPPORTED_LOD_ESTIMATE_ONLY';
  else if (holdCount > 0) budgetVerdict = 'HOLD_UNCONFIRMED';
  else if (isAccessoryOnlyScene) budgetVerdict = 'STAT_ONLY_WITHIN_BUDGET';
  else if (confirmed) budgetVerdict = measuredWithinBudget ? 'MEASURED_WITHIN_BUDGET' : 'MEASURED_OVER_BUDGET';
  else if (partialMeasured) budgetVerdict = 'PARTIAL_MEASURED_UNCONFIRMED';
  else budgetVerdict = 'ESTIMATE_ONLY_UNCONFIRMED';

  // LD-01 soft flag: ok stays true even on a measured overrun; the caller
  // must check withinBudget (null = unconfirmed, never read as a pass).
  return deepFreeze({
    ok: true,
    moduleVersion: MODULE_VERSION,
    meta: MODULE_META,
    sceneId: scene.sceneId,
    // Compat field: measured total when confirmed, otherwise the estimate.
    // totalTrisBasis always states which; never treat estimate as actual.
    totalTris: confirmed && visualCount > 0 ? measuredTotalTris : estimatedTotalTris,
    totalTrisBasis: isEmptyScene ? 'empty_no_assets'
      : (confirmed && visualCount > 0 ? 'measured'
        : (isAccessoryOnlyScene ? 'stat_only_zero'
          : (partialMeasured ? 'partial_estimated' : 'estimated'))),
    estimatedTotalTris,
    measuredTotalTris: measuredCount > 0 || visualCount === 0 ? measuredTotalTris : null,
    measuredSubtotalTris: measuredTotalTris,
    budgetMaxTris: scene.maxTotalTris,
    withinBudget: measuredWithinBudget,
    withinBudgetConfirmed: confirmed,
    numericMeasuredWithinBudget,
    sceneEvidenceClass: isEmptyScene ? 'empty' : (isAccessoryOnlyScene ? 'accessory_only' : 'visual'),
    estimatedWithinBudget,
    overBudget: confirmed ? !measuredWithinBudget : null,
    estimatedOverBudget: !estimatedWithinBudget,
    estimateOnly,
    partialMeasured,
    budgetVerdict,
    budgetPolicy: BUDGET_POLICY,
    hold: holdCount > 0 || !confirmed,
    assetCount: resolved.length,
    visualAssetCount: visualCount,
    accessoryCount,
    measuredAssetCount: measuredCount,
    unmeasuredVisualCount,
    unsupportedLodCount,
    confirmedAssetCount: confirmedCount,
    evidenceIncompleteCount,
    evidenceContradictionCount,
    policyMismatchCount,
    loadFailedCount,
    loadPendingCount,
    holdCount,
    totalInstances,
    totalTextureBytes,
    textureCoverageCount,
    totalMemoryBytes,
    memoryCoverageCount,
    resolved,
  });
}
