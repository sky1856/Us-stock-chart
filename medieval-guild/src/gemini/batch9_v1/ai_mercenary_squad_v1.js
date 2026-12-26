// ai_mercenary_squad_v1.js
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// 4 mercenary archetypes: hire/dismiss/deploy (max 3), gold upkeep, roles, party synergy, faceCovered:true default

export const MODULE_ID = 'ai_mercenary_squad_v1';
export const MODULE_VERSION = '1.0.0';
export const MAX_SQUAD_SIZE = 3;
export const MAX_SAFE_GOLD = 999999999;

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

function isSafeInt(v, min = 0, max = MAX_SAFE_GOLD) {
  return typeof v === 'number' && Number.isFinite(v) && Number.isSafeInteger(v) && v >= min && v <= max;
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

function getArchetype(typeId) {
  if (typeof typeId !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(MERCENARY_ROSTER, typeId)
    ? MERCENARY_ROSTER[typeId]
    : null;
}

function validateState(state) {
  if (!isPlainObject(state)) return { ok: false, reason: 'INVALID_STATE_OBJECT' };
  const goldR = readOwnData(state, 'gold');
  const hiredR = readOwnData(state, 'hired');
  const deployedR = readOwnData(state, 'deployedIds');
  const txR = readOwnData(state, 'consumedTxIds');
  const cycleR = readOwnData(state, 'upkeepCyclesPaid');

  if (!goldR.ok || !hiredR.ok || !deployedR.ok || !txR.ok || !cycleR.ok) {
    return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
  }
  if (!isSafeInt(goldR.value, 0, MAX_SAFE_GOLD)) {
    return { ok: false, reason: 'INVALID_GOLD' };
  }
  if (!Array.isArray(hiredR.value) || !Array.isArray(deployedR.value) || !Array.isArray(txR.value)) {
    return { ok: false, reason: 'INVALID_LIST_FIELD' };
  }
  if (!isSafeInt(cycleR.value, 0, MAX_SAFE_GOLD)) {
    return { ok: false, reason: 'INVALID_CYCLE_COUNT' };
  }

  const hired = [];
  const seenIds = new Set();
  for (const entry of hiredR.value) {
    if (!isPlainObject(entry)) return { ok: false, reason: 'INVALID_MERC_ENTRY' };
    const idR = readOwnData(entry, 'id');
    const typeR = readOwnData(entry, 'typeId');
    const faceR = readOwnData(entry, 'faceCovered');
    if (!idR.ok || !typeR.ok || !faceR.ok) return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    if (!isSafeString(idR.value) || !getArchetype(typeR.value)) {
      return { ok: false, reason: 'CORRUPTED_MERC_ENTRY' };
    }
    if (seenIds.has(idR.value)) return { ok: false, reason: 'DUPLICATE_MERC_ID' };
    seenIds.add(idR.value);
    hired.push({
      id: idR.value,
      typeId: typeR.value,
      faceCovered: typeof faceR.value === 'boolean' ? faceR.value : true,
    });
  }

  const deployedIds = [];
  const depSet = new Set();
  for (const did of deployedR.value) {
    if (!isSafeString(did) || !seenIds.has(did) || depSet.has(did)) {
      return { ok: false, reason: 'CORRUPTED_DEPLOYED_LIST' };
    }
    depSet.add(did);
    deployedIds.push(did);
  }
  if (deployedIds.length > MAX_SQUAD_SIZE) {
    return { ok: false, reason: 'SQUAD_OVER_CAPACITY' };
  }

  const consumedTxIds = [];
  for (const tid of txR.value) {
    if (!isSafeString(tid)) return { ok: false, reason: 'CORRUPTED_TX_LIST' };
    consumedTxIds.push(tid);
  }

  return {
    ok: true,
    state: {
      version: MODULE_VERSION,
      gold: goldR.value,
      hired,
      deployedIds,
      consumedTxIds,
      upkeepCyclesPaid: cycleR.value,
    },
  };
}

export function createMercenarySquadState(options = {}) {
  const goldR = isPlainObject(options) ? readOwnData(options, 'gold') : { ok: false };
  const gold = goldR.ok && isSafeInt(goldR.value, 0, MAX_SAFE_GOLD) ? goldR.value : 500;
  return deepFreeze({
    version: MODULE_VERSION,
    gold,
    hired: [],
    deployedIds: [],
    consumedTxIds: [],
    upkeepCyclesPaid: 0,
  });
}

export function evaluatePartySynergies(state) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, synergies: [] });
  const deployedTypes = [];
  const deployedRoles = new Set();
  for (const did of v.state.deployedIds) {
    const m = v.state.hired.find((h) => h.id === did);
    if (m) {
      deployedTypes.push(m.typeId);
      const spec = getArchetype(m.typeId);
      if (spec) deployedRoles.add(spec.role);
    }
  }
  const typeSet = new Set(deployedTypes);
  const active = [];
  for (const rule of SYNERGY_RULES) {
    if (rule.requires) {
      if (rule.requires.every((req) => typeSet.has(req))) {
        active.push(rule);
      }
    } else if (rule.requiresRoles) {
      if (
        deployedTypes.length >= (rule.minCount || 0) &&
        rule.requiresRoles.every((role) => deployedRoles.has(role))
      ) {
        active.push(rule);
      }
    }
  }
  return deepFreeze({
    ok: true,
    deployedCount: deployedTypes.length,
    synergies: active,
  });
}

export function computeCycleUpkeep(state) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, totalUpkeep: 0 });
  let raw = 0;
  for (const did of v.state.deployedIds) {
    const m = v.state.hired.find((h) => h.id === did);
    if (m) {
      const spec = getArchetype(m.typeId);
      if (spec) raw += spec.upkeepPerCycle;
    }
  }
  const syn = evaluatePartySynergies(v.state);
  let discountPct = 0;
  for (const s of syn.synergies) {
    if (s.bonus && typeof s.bonus.upkeepDiscountPct === 'number') {
      discountPct = Math.max(discountPct, s.bonus.upkeepDiscountPct);
    }
  }
  const totalUpkeep = Math.max(0, Math.floor((raw * (100 - discountPct)) / 100));
  return deepFreeze({ ok: true, rawUpkeep: raw, discountPct, totalUpkeep });
}

export function hireMercenary(state, request) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, state: null });
  if (!isPlainObject(request)) {
    return deepFreeze({ ok: false, reason: 'INVALID_REQUEST_OBJECT', state: v.state });
  }
  const idR = readOwnData(request, 'id');
  const typeR = readOwnData(request, 'typeId');
  const txR = readOwnData(request, 'txId');
  const faceR = readOwnData(request, 'faceCovered');
  if (!idR.ok || !typeR.ok || !txR.ok || !faceR.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', state: v.state });
  }
  if (!isSafeString(idR.value) || !isSafeString(txR.value)) {
    return deepFreeze({ ok: false, reason: 'INVALID_REQUEST_FIELDS', state: v.state });
  }
  const spec = getArchetype(typeR.value);
  if (!spec) {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_MERCENARY_TYPE', state: v.state });
  }
  const next = v.state;
  if (next.consumedTxIds.includes(txR.value)) {
    return deepFreeze({ ok: false, reason: 'DUPLICATE_TX_ID', state: next });
  }
  if (next.hired.some((h) => h.id === idR.value)) {
    return deepFreeze({ ok: false, reason: 'MERCENARY_ID_EXISTS', state: next });
  }
  if (next.gold < spec.hireCost) {
    return deepFreeze({ ok: false, reason: 'INSUFFICIENT_GOLD', state: next });
  }
  next.gold -= spec.hireCost;
  next.hired.push({
    id: idR.value,
    typeId: spec.id,
    faceCovered: faceR.exists && typeof faceR.value === 'boolean' ? faceR.value : true,
  });
  next.consumedTxIds.push(txR.value);
  return deepFreeze({
    ok: true,
    hiredId: idR.value,
    costPaid: spec.hireCost,
    faceCovered: next.hired[next.hired.length - 1].faceCovered,
    state: next,
  });
}

export function deployMercenary(state, mercId) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, state: null });
  if (!isSafeString(mercId)) {
    return deepFreeze({ ok: false, reason: 'INVALID_MERC_ID', state: v.state });
  }
  const next = v.state;
  if (!next.hired.some((h) => h.id === mercId)) {
    return deepFreeze({ ok: false, reason: 'MERCENARY_NOT_HIRED', state: next });
  }
  if (next.deployedIds.includes(mercId)) {
    return deepFreeze({ ok: false, reason: 'ALREADY_DEPLOYED', state: next });
  }
  if (next.deployedIds.length >= MAX_SQUAD_SIZE) {
    return deepFreeze({ ok: false, reason: 'SQUAD_CAPACITY_FULL', state: next });
  }
  next.deployedIds.push(mercId);
  return deepFreeze({ ok: true, deployedIds: [...next.deployedIds], state: next });
}

export function dismissMercenary(state, mercId) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, state: null });
  if (!isSafeString(mercId)) {
    return deepFreeze({ ok: false, reason: 'INVALID_MERC_ID', state: v.state });
  }
  const next = v.state;
  const idx = next.hired.findIndex((h) => h.id === mercId);
  if (idx === -1) {
    return deepFreeze({ ok: false, reason: 'MERCENARY_NOT_HIRED', state: next });
  }
  next.hired.splice(idx, 1);
  next.deployedIds = next.deployedIds.filter((id) => id !== mercId);
  return deepFreeze({ ok: true, dismissedId: mercId, state: next });
}

export function chargeUpkeepCycle(state, txId) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, state: null });
  if (!isSafeString(txId)) {
    return deepFreeze({ ok: false, reason: 'INVALID_TX_ID', state: v.state });
  }
  const next = v.state;
  if (next.consumedTxIds.includes(txId)) {
    return deepFreeze({ ok: false, reason: 'DUPLICATE_TX_ID', state: next });
  }
  const calc = computeCycleUpkeep(next);
  if (next.gold < calc.totalUpkeep) {
    return deepFreeze({ ok: false, reason: 'INSUFFICIENT_GOLD_FOR_UPKEEP', required: calc.totalUpkeep, state: next });
  }
  next.gold -= calc.totalUpkeep;
  next.upkeepCyclesPaid += 1;
  next.consumedTxIds.push(txId);
  return deepFreeze({
    ok: true,
    chargedGold: calc.totalUpkeep,
    discountPct: calc.discountPct,
    state: next,
  });
}
