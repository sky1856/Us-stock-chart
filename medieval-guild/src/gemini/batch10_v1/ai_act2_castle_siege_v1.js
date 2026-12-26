// ai_act2_castle_siege_v1.js
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// Stronghold-style castle siege & defense rules:
// - Auto gate close on enemy approach (open -> portcullis_down -> drawbridge_up)
// - Barracks count (1 barrack = 24 troops) auto wall deployment
// - Night beacon lighting & fire-arrow buff

export const MODULE_ID = 'ai_act2_castle_siege_v1';
export const MODULE_VERSION = '1.0.0';
export const TROOPS_PER_BARRACK = 24;
export const MAX_BARRACKS = 20;
export const MAX_SAFE_INT = 999999999;

export const GATE_STAGES = Object.freeze(['open', 'portcullis_down', 'drawbridge_up']);
export const GATE_CLOSE_THRESHOLD_M = 80;
export const DRAWBRIDGE_THRESHOLD_M = 35;

export const FIRE_ARROW_BUFF = Object.freeze({
  id: 'fire_arrow_night_buff',
  label: '불화살 야간 버프',
  damageMult: 1.35,
  burnDps: 8,
  rangeBonusM: 6,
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

function isSafeInt(v, min = 0, max = MAX_SAFE_INT) {
  return typeof v === 'number' && Number.isFinite(v) && Number.isSafeInteger(v) && v >= min && v <= max;
}

function isFiniteNonNeg(v, max = 100000) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
}

function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Object.isFrozen(obj)) return obj;
  for (const key of Object.keys(obj)) {
    deepFreeze(obj[key]);
  }
  return Object.freeze(obj);
}

function validateState(state) {
  if (!isPlainObject(state)) return { ok: false, reason: 'INVALID_STATE_OBJECT' };
  const gateR = readOwnData(state, 'gateStage');
  const barrackR = readOwnData(state, 'barracksCount');
  const deployedR = readOwnData(state, 'wallTroopsDeployed');
  const beaconR = readOwnData(state, 'beaconsLit');
  const nightR = readOwnData(state, 'isNight');
  const fireR = readOwnData(state, 'fireArrowsActive');
  const distR = readOwnData(state, 'nearestEnemyDistM');

  if (!gateR.ok || !barrackR.ok || !deployedR.ok || !beaconR.ok || !nightR.ok || !fireR.ok || !distR.ok) {
    return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
  }
  if (!GATE_STAGES.includes(gateR.value)) return { ok: false, reason: 'INVALID_GATE_STAGE' };
  if (!isSafeInt(barrackR.value, 0, MAX_BARRACKS)) return { ok: false, reason: 'INVALID_BARRACKS_COUNT' };
  if (!isSafeInt(deployedR.value, 0, MAX_BARRACKS * TROOPS_PER_BARRACK)) {
    return { ok: false, reason: 'INVALID_DEPLOYED_TROOPS' };
  }
  if (typeof beaconR.value !== 'boolean' || typeof nightR.value !== 'boolean' || typeof fireR.value !== 'boolean') {
    return { ok: false, reason: 'INVALID_BOOLEAN_FLAG' };
  }
  if (distR.value !== null && !isFiniteNonNeg(distR.value)) {
    return { ok: false, reason: 'INVALID_ENEMY_DISTANCE' };
  }

  return {
    ok: true,
    state: {
      version: MODULE_VERSION,
      gateStage: gateR.value,
      barracksCount: barrackR.value,
      wallTroopsDeployed: deployedR.value,
      beaconsLit: beaconR.value,
      isNight: nightR.value,
      fireArrowsActive: fireR.value,
      nearestEnemyDistM: distR.value,
    },
  };
}

export function createCastleSiegeState(options = {}) {
  let barracksCount = 1;
  let isNight = false;
  if (isPlainObject(options)) {
    const bR = readOwnData(options, 'barracksCount');
    if (bR.ok && isSafeInt(bR.value, 0, MAX_BARRACKS)) barracksCount = bR.value;
    const nR = readOwnData(options, 'isNight');
    if (nR.ok && typeof nR.value === 'boolean') isNight = nR.value;
  }
  return deepFreeze({
    version: MODULE_VERSION,
    gateStage: 'open',
    barracksCount,
    wallTroopsDeployed: 0,
    beaconsLit: isNight,
    isNight,
    fireArrowsActive: false,
    nearestEnemyDistM: null,
  });
}

export function computeWallCapacity(barracksCount) {
  if (!isSafeInt(barracksCount, 0, MAX_BARRACKS)) {
    return deepFreeze({ ok: false, reason: 'INVALID_BARRACKS_COUNT', totalTroops: 0 });
  }
  return deepFreeze({
    ok: true,
    barracksCount,
    troopsPerBarrack: TROOPS_PER_BARRACK,
    totalTroops: barracksCount * TROOPS_PER_BARRACK,
  });
}

export function stepSiegeDefense(state, event) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, state: null });
  if (!isPlainObject(event)) {
    return deepFreeze({ ok: false, reason: 'INVALID_EVENT_OBJECT', state: v.state });
  }

  const distR = readOwnData(event, 'nearestEnemyDistM');
  const nightR = readOwnData(event, 'isNight');
  const barrackR = readOwnData(event, 'barracksCount');
  const threatR = readOwnData(event, 'enemyCount');

  if (!distR.ok || !nightR.ok || !barrackR.ok || !threatR.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', state: v.state });
  }

  const next = v.state;
  if (nightR.exists) {
    if (typeof nightR.value !== 'boolean') {
      return deepFreeze({ ok: false, reason: 'INVALID_NIGHT_FLAG', state: next });
    }
    next.isNight = nightR.value;
  }
  if (barrackR.exists) {
    if (!isSafeInt(barrackR.value, 0, MAX_BARRACKS)) {
      return deepFreeze({ ok: false, reason: 'INVALID_BARRACKS_COUNT', state: next });
    }
    next.barracksCount = barrackR.value;
  }

  let enemyDist = next.nearestEnemyDistM;
  if (distR.exists) {
    if (distR.value !== null && !isFiniteNonNeg(distR.value)) {
      return deepFreeze({ ok: false, reason: 'INVALID_ENEMY_DISTANCE', state: next });
    }
    enemyDist = distR.value;
  }
  let enemyCount = 0;
  if (threatR.exists) {
    if (!isSafeInt(threatR.value, 0, MAX_SAFE_INT)) {
      return deepFreeze({ ok: false, reason: 'INVALID_ENEMY_COUNT', state: next });
    }
    enemyCount = threatR.value;
  }

  next.nearestEnemyDistM = enemyDist;

  // Auto gate progression on approach
  if (enemyDist !== null && enemyDist <= DRAWBRIDGE_THRESHOLD_M && (enemyCount > 0 || !threatR.exists)) {
    next.gateStage = 'drawbridge_up';
  } else if (enemyDist !== null && enemyDist <= GATE_CLOSE_THRESHOLD_M && (enemyCount > 0 || !threatR.exists)) {
    next.gateStage = 'portcullis_down';
  } else {
    next.gateStage = 'open';
  }

  // Auto wall deployment based on barracks count (1 barrack = 24 troops)
  const cap = next.barracksCount * TROOPS_PER_BARRACK;
  next.wallTroopsDeployed = next.gateStage === 'open' ? Math.floor(cap * 0.25) : cap;

  // Night beacon & fire arrows buff
  next.beaconsLit = next.isNight;
  next.fireArrowsActive = next.isNight && next.beaconsLit && next.wallTroopsDeployed > 0;

  return deepFreeze({
    ok: true,
    gateStage: next.gateStage,
    wallTroopsDeployed: next.wallTroopsDeployed,
    beaconsLit: next.beaconsLit,
    fireArrowsActive: next.fireArrowsActive,
    activeBuff: next.fireArrowsActive ? FIRE_ARROW_BUFF : null,
    state: next,
  });
}
