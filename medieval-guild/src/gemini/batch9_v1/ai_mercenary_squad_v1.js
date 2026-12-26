// ai_mercenary_squad_v1.js  (v1.1.0, DOT HOLD 8090861929 fix)
// Pure ES module: 0 dependencies, 0 external URLs, no unseeded RNG, no wall clock.
//
// Policies (v1.1.0):
// - Hire cap: at most MAX_HIRED_MERCENARIES (3) mercenaries may be HIRED in
//   total, not merely deployed. A 4th hire is rejected before any gold moves.
// - Face cover: every mercenary is faceCovered:true canonically. A hire
//   request or a stored entry carrying faceCovered:false (or a non-boolean,
//   or a missing flag in stored state) is REJECTED, never silently rewritten.
// - Upkeep cap: upkeepCyclesPaid may never exceed MAX_UPKEEP_CYCLES. A charge
//   at the cap is rejected before success, so a returned state can never be
//   one that the next compute/validate call rejects as INVALID_CYCLE_COUNT.
// - Empty squad upkeep (MC-04): charging with nobody deployed is rejected
//   (EMPTY_SQUAD_NO_UPKEEP) and does NOT consume the txId; the same txId may
//   be reused once someone is deployed. No 0-gold cycle is ever recorded.
// - consumedTxIds (MC-01): duplicate entries in stored state are corruption
//   and are rejected, as are holes, accessor elements, extra own properties
//   and custom iterators on any state array. Arrays are snapshotted through
//   own data descriptors only, so element getters run 0 times.
// - Host CAS boundary: this pure module only computes a CANDIDATE next state.
//   meta.verified/applied are always false. The host ledger must re-check
//   ownership, tx uniqueness and the CAS expectations (gold / cycle count /
//   consumed-tx count) and apply the gold deduction atomically; a candidate
//   returned here is not a settled charge or hire.
// - Charge binding: the object form of chargeUpkeepCycle binds txId to
//   cycleId (must equal upkeepCyclesPaid + 1), an optional issuedAt/expiresAt
//   window (ordering validated here, freshness is the host's job), ownerId
//   (required and matched when the state carries one) and optional CAS
//   expectations. The legacy string form derives cycleId and is refused when
//   the state has an ownerId, because it cannot prove ownership.
// - Fail-closed inputs: Proxy traps, getters, unknown fields, version
//   mismatch and out-of-range values return { ok:false, reason } instead of
//   throwing or falling back to silent defaults. createMercenarySquadState
//   only defaults gold when the field is absent; a present-but-invalid value
//   is rejected with { ok:false, reason, state:null }.

export const MODULE_ID = 'ai_mercenary_squad_v1';
export const MODULE_VERSION = '1.1.0';
export const MAX_SQUAD_SIZE = 3;
export const MAX_HIRED_MERCENARIES = 3;
export const MAX_SAFE_GOLD = 999999999;
export const MAX_UPKEEP_CYCLES = 999999999;
export const MAX_CONSUMED_TX_IDS = 100000;
export const FACE_COVERED_REQUIRED = true;
export const EMPTY_SQUAD_UPKEEP_POLICY = 'REJECT_WITHOUT_TX_CONSUMPTION';

export const MODULE_META = Object.freeze({
  moduleId: MODULE_ID,
  version: MODULE_VERSION,
  verified: false,
  applied: false,
  candidateOnly: true,
  hostCasRequired: true,
  hostLedgerRequired: true,
});

export const MERCENARY_ASSET_SLUGS = Object.freeze({
  shield_warrior: 'merc-shield-warrior',
  longbow_archer: 'merc-longbow-archer',
  fire_mage: 'merc-flame-mage',
  healing_priest: 'merc-healer-priest',
});

export const MERCENARY_ASSET_FILES = Object.freeze({
  shield_warrior: 'merc-shield-warrior.glb',
  longbow_archer: 'merc-longbow-archer.glb',
  fire_mage: 'merc-flame-mage.glb',
  healing_priest: 'merc-healer-priest.glb',
});

export const MERCENARY_ROSTER = Object.freeze({
  shield_warrior: Object.freeze({
    id: 'shield_warrior',
    label: '방패 전사',
    role: 'tank',
    hireCost: 120,
    upkeepPerCycle: 18,
    baseHp: 220,
    baseAtk: 24,
    baseDef: 32,
    faceCovered: true,
    assetSlug: MERCENARY_ASSET_SLUGS.shield_warrior,
    assetFile: MERCENARY_ASSET_FILES.shield_warrior,
  }),
  longbow_archer: Object.freeze({
    id: 'longbow_archer',
    label: '장궁 궁수',
    role: 'ranged_dps',
    hireCost: 140,
    upkeepPerCycle: 20,
    baseHp: 130,
    baseAtk: 38,
    baseDef: 14,
    faceCovered: true,
    assetSlug: MERCENARY_ASSET_SLUGS.longbow_archer,
    assetFile: MERCENARY_ASSET_FILES.longbow_archer,
  }),
  fire_mage: Object.freeze({
    id: 'fire_mage',
    label: '화염 마법사',
    role: 'magic_dps',
    hireCost: 180,
    upkeepPerCycle: 26,
    baseHp: 110,
    baseAtk: 46,
    baseDef: 10,
    faceCovered: true,
    assetSlug: MERCENARY_ASSET_SLUGS.fire_mage,
    assetFile: MERCENARY_ASSET_FILES.fire_mage,
  }),
  healing_priest: Object.freeze({
    id: 'healing_priest',
    label: '치유 사제',
    role: 'healer',
    hireCost: 160,
    upkeepPerCycle: 22,
    baseHp: 140,
    baseAtk: 16,
    baseDef: 18,
    faceCovered: true,
    assetSlug: MERCENARY_ASSET_SLUGS.healing_priest,
    assetFile: MERCENARY_ASSET_FILES.healing_priest,
  }),
});

export const SYNERGY_RULES = Object.freeze([
  Object.freeze({
    id: 'frontline_bastion',
    label: '전선 보루',
    requires: Object.freeze(['shield_warrior', 'healing_priest']),
    bonus: Object.freeze({ defPct: 15, hpRegenPct: 10 }),
  }),
  Object.freeze({
    id: 'elemental_volley',
    label: '원소 일제사격',
    requires: Object.freeze(['longbow_archer', 'fire_mage']),
    bonus: Object.freeze({ atkPct: 18, critPct: 8 }),
  }),
  Object.freeze({
    id: 'balanced_trio',
    label: '균형 삼각편대',
    requiresRoles: Object.freeze(['tank', 'healer']),
    minCount: 3,
    bonus: Object.freeze({ atkPct: 10, defPct: 10, upkeepDiscountPct: 10 }),
  }),
]);

const MAX_TIME_MS = 253402300799999; // 9999-12-31T23:59:59.999Z, ordering bound only
const STATE_FIELDS = ['version', 'gold', 'hired', 'deployedIds', 'consumedTxIds', 'upkeepCyclesPaid', 'ownerId', 'meta'];
const STATE_REQUIRED = ['version', 'gold', 'hired', 'deployedIds', 'consumedTxIds', 'upkeepCyclesPaid'];
const ENTRY_FIELDS = ['id', 'typeId', 'faceCovered'];
const CREATE_FIELDS = ['gold', 'ownerId'];
const HIRE_FIELDS = ['id', 'typeId', 'txId', 'faceCovered', 'ownerId'];
const CHARGE_FIELDS = [
  'txId', 'cycleId', 'issuedAt', 'expiresAt', 'ownerId',
  'expectedGold', 'expectedUpkeepCyclesPaid', 'expectedConsumedTxCount',
];
const META_FIELDS = ['moduleId', 'version', 'verified', 'applied', 'candidateOnly', 'hostCasRequired', 'hostLedgerRequired'];

function meta() {
  return { ...MODULE_META };
}

function isPlainObject(v) {
  try {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
    const proto = Object.getPrototypeOf(v);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

// Snapshot a plain object's own enumerable data fields without ever invoking
// a getter. Unknown/symbol keys, accessors, hidden fields and Proxy trap
// exceptions all fail closed.
function readObjectFields(obj, allowedFields, requiredFields) {
  try {
    if (!isPlainObject(obj)) return { ok: false, reason: 'INVALID_OBJECT' };
    const keys = Reflect.ownKeys(obj);
    const fields = {};
    const present = new Set();
    for (const key of keys) {
      if (typeof key !== 'string' || !allowedFields.includes(key)) {
        return { ok: false, reason: 'UNKNOWN_FIELD' };
      }
      const desc = Object.getOwnPropertyDescriptor(obj, key);
      if (!desc) return { ok: false, reason: 'INVALID_OBJECT' };
      if ('get' in desc || 'set' in desc) return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
      if (!desc.enumerable) return { ok: false, reason: 'NON_ENUMERABLE_FIELD' };
      fields[key] = desc.value;
      present.add(key);
    }
    for (const req of requiredFields) {
      if (!present.has(req)) return { ok: false, reason: 'MISSING_FIELD', field: req };
    }
    return { ok: true, fields, present };
  } catch {
    return { ok: false, reason: 'INVALID_OBJECT' };
  }
}

// Snapshot an array through own data descriptors only: length and every index
// must be plain data, holes/accessors/extra own properties/custom iterators
// are rejected, and no element getter or iterator is ever executed.
function snapshotArray(arr, maxLength) {
  try {
    if (!Array.isArray(arr)) return { ok: false, reason: 'INVALID_LIST_FIELD' };
    if (Object.getPrototypeOf(arr) !== Array.prototype) {
      return { ok: false, reason: 'CUSTOM_ITERATOR_FORBIDDEN' };
    }
    const keys = Reflect.ownKeys(arr);
    for (const key of keys) {
      if (key === 'length') continue;
      if (typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key)) {
        return { ok: false, reason: key === Symbol.iterator ? 'CUSTOM_ITERATOR_FORBIDDEN' : 'UNKNOWN_ARRAY_PROPERTY' };
      }
    }
    const lenDesc = Object.getOwnPropertyDescriptor(arr, 'length');
    if (!lenDesc || 'get' in lenDesc || 'set' in lenDesc) {
      return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    }
    const length = lenDesc.value;
    if (!Number.isSafeInteger(length) || length < 0) return { ok: false, reason: 'INVALID_LIST_FIELD' };
    if (length > maxLength) return { ok: false, reason: 'LIST_OVER_CAPACITY' };
    if (keys.length !== length + 1) {
      // A missing index key means a hole (extra keys were rejected above,
      // but an out-of-range index key also lands here).
      for (let i = 0; i < length; i += 1) {
        if (!Object.getOwnPropertyDescriptor(arr, String(i))) {
          return { ok: false, reason: 'ARRAY_HOLE_FORBIDDEN' };
        }
      }
      return { ok: false, reason: 'UNKNOWN_ARRAY_PROPERTY' };
    }
    const values = new Array(length);
    for (let i = 0; i < length; i += 1) {
      const desc = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!desc) return { ok: false, reason: 'ARRAY_HOLE_FORBIDDEN' };
      if ('get' in desc || 'set' in desc) return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
      if (!desc.enumerable) return { ok: false, reason: 'NON_ENUMERABLE_FIELD' };
      values[i] = desc.value;
    }
    return { ok: true, values };
  } catch {
    return { ok: false, reason: 'INVALID_LIST_FIELD' };
  }
}

function isSafeInt(v, min, max) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
}

function isSafeString(v, maxLen = 64) {
  return (
    typeof v === 'string' &&
    v.length > 0 &&
    v.length <= maxLen &&
    v.trim() === v &&
    // eslint-disable-next-line no-control-regex
    !/[\u0000-\u001f\u007f]/.test(v)
  );
}

function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Object.isFrozen(obj)) return obj;
  for (const key of Object.keys(obj)) deepFreeze(obj[key]);
  return Object.freeze(obj);
}

function getArchetype(typeId) {
  if (typeof typeId !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(MERCENARY_ROSTER, typeId)
    ? MERCENARY_ROSTER[typeId]
    : null;
}

function validateMetaField(value) {
  if (value === undefined) return true;
  const r = readObjectFields(value, META_FIELDS, []);
  if (!r.ok) return false;
  const f = r.fields;
  if (f.verified !== undefined && f.verified !== false) return false;
  if (f.applied !== undefined && f.applied !== false) return false;
  if (f.version !== undefined && f.version !== MODULE_VERSION) return false;
  if (f.moduleId !== undefined && f.moduleId !== MODULE_ID) return false;
  return true;
}

function validateState(state) {
  const r = readObjectFields(state, STATE_FIELDS, STATE_REQUIRED);
  if (!r.ok) {
    return {
      ok: false,
      reason: r.reason === 'INVALID_OBJECT' ? 'INVALID_STATE_OBJECT' : r.reason,
    };
  }
  const f = r.fields;
  if (f.version !== MODULE_VERSION) return { ok: false, reason: 'VERSION_MISMATCH' };
  if (!validateMetaField(f.meta)) return { ok: false, reason: 'META_CLAIM_FORBIDDEN' };
  if (!isSafeInt(f.gold, 0, MAX_SAFE_GOLD)) return { ok: false, reason: 'INVALID_GOLD' };
  if (!isSafeInt(f.upkeepCyclesPaid, 0, MAX_UPKEEP_CYCLES)) {
    return { ok: false, reason: 'INVALID_CYCLE_COUNT' };
  }
  let ownerId = null;
  if (r.present.has('ownerId') && f.ownerId !== null) {
    if (!isSafeString(f.ownerId)) return { ok: false, reason: 'INVALID_OWNER_ID' };
    ownerId = f.ownerId;
  }

  const hiredSnap = snapshotArray(f.hired, MAX_HIRED_MERCENARIES);
  if (!hiredSnap.ok) {
    return {
      ok: false,
      reason: hiredSnap.reason === 'LIST_OVER_CAPACITY' ? 'HIRED_OVER_CAPACITY' : hiredSnap.reason,
    };
  }
  const hired = [];
  const seenIds = new Set();
  for (const entry of hiredSnap.values) {
    const er = readObjectFields(entry, ENTRY_FIELDS, ENTRY_FIELDS);
    if (!er.ok) {
      return {
        ok: false,
        reason: er.reason === 'INVALID_OBJECT' ? 'INVALID_MERC_ENTRY' : er.reason,
      };
    }
    const ef = er.fields;
    if (!isSafeString(ef.id) || !getArchetype(ef.typeId)) {
      return { ok: false, reason: 'CORRUPTED_MERC_ENTRY' };
    }
    if (ef.faceCovered !== true) return { ok: false, reason: 'FACE_COVER_REQUIRED' };
    if (seenIds.has(ef.id)) return { ok: false, reason: 'DUPLICATE_MERC_ID' };
    seenIds.add(ef.id);
    hired.push({ id: ef.id, typeId: ef.typeId, faceCovered: true });
  }

  const deployedSnap = snapshotArray(f.deployedIds, MAX_SQUAD_SIZE);
  if (!deployedSnap.ok) {
    return {
      ok: false,
      reason: deployedSnap.reason === 'LIST_OVER_CAPACITY' ? 'SQUAD_OVER_CAPACITY' : deployedSnap.reason,
    };
  }
  const deployedIds = [];
  const depSet = new Set();
  for (const did of deployedSnap.values) {
    if (!isSafeString(did) || !seenIds.has(did) || depSet.has(did)) {
      return { ok: false, reason: 'CORRUPTED_DEPLOYED_LIST' };
    }
    depSet.add(did);
    deployedIds.push(did);
  }

  const txSnap = snapshotArray(f.consumedTxIds, MAX_CONSUMED_TX_IDS);
  if (!txSnap.ok) {
    return {
      ok: false,
      reason: txSnap.reason === 'LIST_OVER_CAPACITY' ? 'TX_LEDGER_OVER_CAPACITY' : txSnap.reason,
    };
  }
  const consumedTxIds = [];
  const txSet = new Set();
  for (const tid of txSnap.values) {
    if (!isSafeString(tid)) return { ok: false, reason: 'CORRUPTED_TX_LIST' };
    if (txSet.has(tid)) return { ok: false, reason: 'DUPLICATE_CONSUMED_TX_ID' };
    txSet.add(tid);
    consumedTxIds.push(tid);
  }

  return {
    ok: true,
    state: {
      version: MODULE_VERSION,
      gold: f.gold,
      hired,
      deployedIds,
      consumedTxIds,
      upkeepCyclesPaid: f.upkeepCyclesPaid,
      ownerId,
      meta: meta(),
    },
  };
}

function failWithState(reason, state, extra = {}) {
  return deepFreeze({ ok: false, reason, state, ...extra, meta: meta() });
}

function ownerBindingError(state, present, ownerId) {
  if (state.ownerId !== null) {
    if (!present || !isSafeString(ownerId)) return 'OWNER_BINDING_REQUIRED';
    if (ownerId !== state.ownerId) return 'OWNER_MISMATCH';
    return null;
  }
  if (present && ownerId !== null && ownerId !== undefined) return 'OWNER_MISMATCH';
  return null;
}

function createMercenarySquadStateImpl(options) {
  const r = readObjectFields(options, CREATE_FIELDS, []);
  if (!r.ok) return failWithState(r.reason === 'INVALID_OBJECT' ? 'INVALID_OPTIONS_OBJECT' : r.reason, null);
  let gold = 500; // documented default, only when the field is absent
  if (r.present.has('gold')) {
    if (!isSafeInt(r.fields.gold, 0, MAX_SAFE_GOLD)) return failWithState('INVALID_GOLD', null);
    gold = r.fields.gold;
  }
  let ownerId = null;
  if (r.present.has('ownerId') && r.fields.ownerId !== null) {
    if (!isSafeString(r.fields.ownerId)) return failWithState('INVALID_OWNER_ID', null);
    ownerId = r.fields.ownerId;
  }
  return deepFreeze({
    version: MODULE_VERSION,
    gold,
    hired: [],
    deployedIds: [],
    consumedTxIds: [],
    upkeepCyclesPaid: 0,
    ownerId,
    meta: meta(),
  });
}

export function createMercenarySquadState(options = {}) {
  try {
    return createMercenarySquadStateImpl(options);
  } catch {
    return failWithState('INVALID_OPTIONS_OBJECT', null);
  }
}

function evaluatePartySynergiesImpl(state) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, synergies: [], meta: meta() });
  const deployedTypes = [];
  const deployedRoles = new Set();
  for (const did of v.state.deployedIds) {
    const m = v.state.hired.find((h) => h.id === did);
    if (m) {
      deployedTypes.push(m.typeId);
      deployedRoles.add(getArchetype(m.typeId).role);
    }
  }
  const typeSet = new Set(deployedTypes);
  const active = [];
  for (const rule of SYNERGY_RULES) {
    if (rule.requires) {
      if (rule.requires.every((req) => typeSet.has(req))) active.push(rule);
    } else if (
      deployedTypes.length >= rule.minCount &&
      rule.requiresRoles.every((role) => deployedRoles.has(role))
    ) {
      active.push(rule);
    }
  }
  return deepFreeze({
    ok: true,
    deployedCount: deployedTypes.length,
    synergies: active,
    meta: meta(),
  });
}

export function evaluatePartySynergies(state) {
  try {
    return evaluatePartySynergiesImpl(state);
  } catch {
    return deepFreeze({ ok: false, reason: 'INVALID_STATE_OBJECT', synergies: [], meta: meta() });
  }
}

function computeCycleUpkeepImpl(state) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, totalUpkeep: 0, meta: meta() });
  let raw = 0;
  for (const did of v.state.deployedIds) {
    const m = v.state.hired.find((h) => h.id === did);
    if (m) raw += getArchetype(m.typeId).upkeepPerCycle;
  }
  const syn = evaluatePartySynergiesImpl(v.state);
  let discountPct = 0;
  for (const s of syn.synergies) {
    if (typeof s.bonus.upkeepDiscountPct === 'number') {
      discountPct = Math.max(discountPct, s.bonus.upkeepDiscountPct);
    }
  }
  const totalUpkeep = Math.max(0, Math.floor((raw * (100 - discountPct)) / 100));
  const atCap = v.state.upkeepCyclesPaid >= MAX_UPKEEP_CYCLES;
  const emptySquad = v.state.deployedIds.length === 0;
  return deepFreeze({
    ok: true,
    rawUpkeep: raw,
    discountPct,
    totalUpkeep,
    deployedCount: v.state.deployedIds.length,
    emptySquad,
    nextCycleId: atCap ? null : v.state.upkeepCyclesPaid + 1,
    chargeable: !atCap && !emptySquad,
    meta: meta(),
  });
}

export function computeCycleUpkeep(state) {
  try {
    return computeCycleUpkeepImpl(state);
  } catch {
    return deepFreeze({ ok: false, reason: 'INVALID_STATE_OBJECT', totalUpkeep: 0, meta: meta() });
  }
}

function hireMercenaryImpl(state, request) {
  const v = validateState(state);
  if (!v.ok) return failWithState(v.reason, null);
  const r = readObjectFields(request, HIRE_FIELDS, ['id', 'typeId', 'txId']);
  if (!r.ok) {
    return failWithState(r.reason === 'INVALID_OBJECT' ? 'INVALID_REQUEST_OBJECT' : r.reason, v.state);
  }
  const f = r.fields;
  if (!isSafeString(f.id) || !isSafeString(f.txId)) {
    return failWithState('INVALID_REQUEST_FIELDS', v.state);
  }
  if (r.present.has('faceCovered') && f.faceCovered !== true) {
    return failWithState('FACE_COVER_REQUIRED', v.state);
  }
  const spec = getArchetype(f.typeId);
  if (!spec) return failWithState('UNKNOWN_MERCENARY_TYPE', v.state);
  const ownerErr = ownerBindingError(v.state, r.present.has('ownerId'), f.ownerId);
  if (ownerErr) return failWithState(ownerErr, v.state);

  const next = v.state;
  if (next.consumedTxIds.includes(f.txId)) return failWithState('DUPLICATE_TX_ID', next);
  if (next.consumedTxIds.length >= MAX_CONSUMED_TX_IDS) {
    return failWithState('TX_LEDGER_FULL', next);
  }
  if (next.hired.some((h) => h.id === f.id)) return failWithState('MERCENARY_ID_EXISTS', next);
  if (next.hired.length >= MAX_HIRED_MERCENARIES) {
    return failWithState('HIRED_CAPACITY_FULL', next, { maxHired: MAX_HIRED_MERCENARIES });
  }
  if (next.gold < spec.hireCost) return failWithState('INSUFFICIENT_GOLD', next);

  const cas = {
    expectedGold: next.gold,
    expectedHiredCount: next.hired.length,
    expectedConsumedTxCount: next.consumedTxIds.length,
    txId: f.txId,
    ownerId: next.ownerId,
  };
  next.gold -= spec.hireCost;
  next.hired.push({ id: f.id, typeId: spec.id, faceCovered: true });
  next.consumedTxIds.push(f.txId);
  return deepFreeze({
    ok: true,
    hiredId: f.id,
    typeId: spec.id,
    costPaid: spec.hireCost,
    faceCovered: true,
    assetSlug: spec.assetSlug,
    assetFile: spec.assetFile,
    cas,
    state: next,
    meta: meta(),
  });
}

export function hireMercenary(state, request) {
  try {
    return hireMercenaryImpl(state, request);
  } catch {
    return failWithState('INVALID_REQUEST_OBJECT', null);
  }
}

function deployMercenaryImpl(state, mercId) {
  const v = validateState(state);
  if (!v.ok) return failWithState(v.reason, null);
  if (!isSafeString(mercId)) return failWithState('INVALID_MERC_ID', v.state);
  const next = v.state;
  if (!next.hired.some((h) => h.id === mercId)) return failWithState('MERCENARY_NOT_HIRED', next);
  if (next.deployedIds.includes(mercId)) return failWithState('ALREADY_DEPLOYED', next);
  if (next.deployedIds.length >= MAX_SQUAD_SIZE) return failWithState('SQUAD_CAPACITY_FULL', next);
  next.deployedIds.push(mercId);
  return deepFreeze({ ok: true, deployedIds: [...next.deployedIds], state: next, meta: meta() });
}

export function deployMercenary(state, mercId) {
  try {
    return deployMercenaryImpl(state, mercId);
  } catch {
    return failWithState('INVALID_MERC_ID', null);
  }
}

function dismissMercenaryImpl(state, mercId) {
  const v = validateState(state);
  if (!v.ok) return failWithState(v.reason, null);
  if (!isSafeString(mercId)) return failWithState('INVALID_MERC_ID', v.state);
  const next = v.state;
  const idx = next.hired.findIndex((h) => h.id === mercId);
  if (idx === -1) return failWithState('MERCENARY_NOT_HIRED', next);
  next.hired.splice(idx, 1);
  next.deployedIds = next.deployedIds.filter((id) => id !== mercId);
  return deepFreeze({ ok: true, dismissedId: mercId, state: next, meta: meta() });
}

export function dismissMercenary(state, mercId) {
  try {
    return dismissMercenaryImpl(state, mercId);
  } catch {
    return failWithState('INVALID_MERC_ID', null);
  }
}

function chargeUpkeepCycleImpl(state, txIdOrRequest) {
  const v = validateState(state);
  if (!v.ok) return failWithState(v.reason, null);
  const next = v.state;

  let txId;
  let cycleId = null;
  let issuedAt = null;
  let expiresAt = null;
  let ownerPresent = false;
  let ownerId;
  let casExpect = null;

  if (typeof txIdOrRequest === 'string') {
    txId = txIdOrRequest;
    if (!isSafeString(txId)) return failWithState('INVALID_TX_ID', next);
  } else {
    const r = readObjectFields(txIdOrRequest, CHARGE_FIELDS, ['txId', 'cycleId']);
    if (!r.ok) {
      return failWithState(r.reason === 'INVALID_OBJECT' ? 'INVALID_TX_ID' : r.reason, next);
    }
    const f = r.fields;
    txId = f.txId;
    if (!isSafeString(txId)) return failWithState('INVALID_TX_ID', next);
    if (!isSafeInt(f.cycleId, 1, MAX_UPKEEP_CYCLES)) {
      return failWithState('INVALID_CYCLE_ID', next);
    }
    cycleId = f.cycleId;
    const hasIssued = r.present.has('issuedAt');
    const hasExpires = r.present.has('expiresAt');
    if (hasIssued !== hasExpires) return failWithState('INVALID_TIME_WINDOW', next);
    if (hasIssued) {
      if (!isSafeInt(f.issuedAt, 0, MAX_TIME_MS) || !isSafeInt(f.expiresAt, 0, MAX_TIME_MS)) {
        return failWithState('INVALID_TIME_WINDOW', next);
      }
      if (f.expiresAt < f.issuedAt) return failWithState('INVALID_TIME_WINDOW', next);
      issuedAt = f.issuedAt;
      expiresAt = f.expiresAt;
    }
    ownerPresent = r.present.has('ownerId');
    ownerId = f.ownerId;
    casExpect = {};
    if (r.present.has('expectedGold')) {
      if (!isSafeInt(f.expectedGold, 0, MAX_SAFE_GOLD)) return failWithState('INVALID_CAS_EXPECTATION', next);
      casExpect.expectedGold = f.expectedGold;
    }
    if (r.present.has('expectedUpkeepCyclesPaid')) {
      if (!isSafeInt(f.expectedUpkeepCyclesPaid, 0, MAX_UPKEEP_CYCLES)) {
        return failWithState('INVALID_CAS_EXPECTATION', next);
      }
      casExpect.expectedUpkeepCyclesPaid = f.expectedUpkeepCyclesPaid;
    }
    if (r.present.has('expectedConsumedTxCount')) {
      if (!isSafeInt(f.expectedConsumedTxCount, 0, MAX_CONSUMED_TX_IDS)) {
        return failWithState('INVALID_CAS_EXPECTATION', next);
      }
      casExpect.expectedConsumedTxCount = f.expectedConsumedTxCount;
    }
  }

  if (next.consumedTxIds.includes(txId)) return failWithState('DUPLICATE_TX_ID', next);
  if (next.consumedTxIds.length >= MAX_CONSUMED_TX_IDS) return failWithState('TX_LEDGER_FULL', next);
  // Safe-cap check BEFORE any success: the candidate cycle count must stay
  // inside the validated range, and the txId is not consumed on rejection.
  if (next.upkeepCyclesPaid >= MAX_UPKEEP_CYCLES) {
    return failWithState('UPKEEP_CYCLE_CAP_REACHED', next, { maxUpkeepCycles: MAX_UPKEEP_CYCLES });
  }
  // MC-04: no deployed mercenary, no charge, no tx consumption.
  if (next.deployedIds.length === 0) {
    return failWithState('EMPTY_SQUAD_NO_UPKEEP', next, { chargedGold: 0, txConsumed: false });
  }
  const boundCycleId = next.upkeepCyclesPaid + 1;
  if (cycleId !== null && cycleId !== boundCycleId) {
    return failWithState('CYCLE_ID_MISMATCH', next, { expectedCycleId: boundCycleId });
  }
  const ownerErr = ownerBindingError(next, ownerPresent, ownerId);
  if (ownerErr) return failWithState(ownerErr, next);
  if (casExpect) {
    if (
      (casExpect.expectedGold !== undefined && casExpect.expectedGold !== next.gold) ||
      (casExpect.expectedUpkeepCyclesPaid !== undefined &&
        casExpect.expectedUpkeepCyclesPaid !== next.upkeepCyclesPaid) ||
      (casExpect.expectedConsumedTxCount !== undefined &&
        casExpect.expectedConsumedTxCount !== next.consumedTxIds.length)
    ) {
      return failWithState('STALE_STATE_CAS_MISMATCH', next);
    }
  }

  const calc = computeCycleUpkeepImpl(next);
  if (!calc.ok) return failWithState(calc.reason, next);
  if (next.gold < calc.totalUpkeep) {
    return failWithState('INSUFFICIENT_GOLD_FOR_UPKEEP', next, { required: calc.totalUpkeep });
  }

  const cas = {
    expectedGold: next.gold,
    expectedUpkeepCyclesPaid: next.upkeepCyclesPaid,
    expectedConsumedTxCount: next.consumedTxIds.length,
    nextGold: next.gold - calc.totalUpkeep,
    nextUpkeepCyclesPaid: boundCycleId,
    txId,
    cycleId: boundCycleId,
    issuedAt,
    expiresAt,
    ownerId: next.ownerId,
  };
  next.gold -= calc.totalUpkeep;
  next.upkeepCyclesPaid = boundCycleId;
  next.consumedTxIds.push(txId);
  return deepFreeze({
    ok: true,
    chargedGold: calc.totalUpkeep,
    discountPct: calc.discountPct,
    cycleId: boundCycleId,
    txId,
    txConsumed: true,
    timeBound: issuedAt !== null,
    ownerBound: next.ownerId !== null,
    cas,
    state: next,
    meta: meta(),
  });
}

export function chargeUpkeepCycle(state, txIdOrRequest) {
  try {
    return chargeUpkeepCycleImpl(state, txIdOrRequest);
  } catch {
    return failWithState('INVALID_TX_ID', null);
  }
}
