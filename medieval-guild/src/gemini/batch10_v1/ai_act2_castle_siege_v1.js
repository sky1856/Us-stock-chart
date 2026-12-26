// ai_act2_castle_siege_v1.js
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// Stronghold-style castle siege & defense rules:
// - Auto gate close on enemy approach (open -> portcullis_down -> drawbridge_up)
// - Barracks aligned with the main-game standard: 1..4 barracks (default 2),
//   tier capacities 24 / 40 / 60 troops per barrack (tier 1 = 24).
// - Night beacon lighting & fire-arrow buff
//
// Contract notes (DOT #839 follow-up):
// - stepSiegeDefense is atomic: every event field is preflight-validated
//   before anything is applied. On any failure the returned state is the
//   unchanged pre-step snapshot (never a partially-applied mix), and the
//   caller's input object is never mutated.
// - Enemy observation snapshot: state carries BOTH nearestEnemyDistM and
//   enemyCount (null = never observed / unknown). Omitting a field in an
//   event keeps the previous observation for that field; it is never
//   silently reset. Explicit clearing rules: nearestEnemyDistM:null with
//   enemyCount omitted clears the snapshot to {dist:null, count:0};
//   enemyCount:0 with distance omitted clears it to {dist:null, count:0}.
//   When both are given explicitly they are stored as given (count 0 keeps
//   the gate open regardless of distance). A distance with no count ever
//   observed keeps enemyCount:null (unknown) and still closes the gate.
// - Gate output is a rule-stage candidate only. Animation targets and
//   physical-passage candidacy are reported separately, both with
//   verified:false / applied:false: this module does not drive the real
//   gate animation and does not decide actual physical passability.
// - Proxy traps and accessor (getter/setter) properties fail closed:
//   every export returns { ok:false, reason, ... } instead of throwing.
// - createCastleSiegeState never silently defaults an invalid option:
//   a present-but-invalid option (or unknown key, getter, Proxy) returns
//   { ok:false, reason, state:null }. Only omitted options use defaults.
// - Saved-state version is checked: state.version must equal MODULE_VERSION.

export const MODULE_ID = 'ai_act2_castle_siege_v1';
export const MODULE_VERSION = '1.1.0';
export const TROOPS_PER_BARRACK = 24;
export const MIN_BARRACKS = 1;
export const MAX_BARRACKS = 4;
export const DEFAULT_BARRACKS = 2;
export const DEFAULT_BARRACK_TIER = 1;
export const MAX_BARRACK_TIER = 3;
export const MAX_SAFE_INT = 999999999;

// Main-game barracks standard (CASTLE_STANDARD.barracks): 1..4 buildings,
// default 2, per-barrack capacity by tier 24 / 40 / 60.
export const BARRACK_TIER_TROOPS = Object.freeze([24, 40, 60]);
export const BARRACKS_STANDARD = Object.freeze({
  min: MIN_BARRACKS,
  max: MAX_BARRACKS,
  defaultCount: DEFAULT_BARRACKS,
  defaultTier: DEFAULT_BARRACK_TIER,
  tierTroops: BARRACK_TIER_TROOPS,
});

export const GATE_STAGES = Object.freeze(['open', 'portcullis_down', 'drawbridge_up']);
export const GATE_CLOSE_THRESHOLD_M = 80;
export const DRAWBRIDGE_THRESHOLD_M = 35;

// The gate stage computed here is a candidate for wiring, not a verified
// real-gate state. Animation and physical passage are separate concerns:
// a host must map animation targets onto its gate rig and must decide
// passability from its own collision/physics state.
export const GATE_CONNECTION_META = Object.freeze({
  kind: 'rule_stage_candidate',
  animation: Object.freeze({ verified: false, applied: false }),
  physicalPassage: Object.freeze({ verified: false, applied: false }),
  verified: false,
  applied: false,
});

export const FIRE_ARROW_BUFF = Object.freeze({
  id: 'fire_arrow_night_buff',
  label: '불화살 야간 버프',
  damageMult: 1.35,
  burnDps: 8,
  rangeBonusM: 6,
});

const STATE_KEYS = Object.freeze([
  'version', 'gateStage', 'barracksCount', 'barracksTier',
  'wallTroopsDeployed', 'beaconsLit', 'isNight', 'fireArrowsActive',
  'nearestEnemyDistM', 'enemyCount',
]);
const EVENT_KEYS = Object.freeze([
  'nearestEnemyDistM', 'enemyCount', 'isNight', 'barracksCount', 'barracksTier',
]);
const OPTION_KEYS = Object.freeze(['barracksCount', 'barracksTier', 'isNight']);
const MAX_WALL_TROOPS = MAX_BARRACKS * BARRACK_TIER_TROOPS[MAX_BARRACK_TIER - 1];

function isPlainObject(v) {
  try {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
    const proto = Object.getPrototypeOf(v);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

// Reads an own data property without invoking getters. Any Proxy trap or
// accessor fails closed as { ok:false } instead of throwing.
function readOwnData(obj, key) {
  try {
    if (!isPlainObject(obj)) return { ok: false, exists: false, value: undefined };
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    if (!desc) return { ok: true, exists: false, value: undefined };
    if ('get' in desc || 'set' in desc) return { ok: false, exists: true, value: undefined };
    return { ok: true, exists: true, value: desc.value };
  } catch {
    return { ok: false, exists: false, value: undefined };
  }
}

// Own enumerable keys, or null when enumeration itself fails (Proxy trap).
function ownKeys(obj) {
  try {
    return Object.keys(obj);
  } catch {
    return null;
  }
}

function isSafeInt(v, min = 0, max = MAX_SAFE_INT) {
  return typeof v === 'number' && Number.isFinite(v) && Number.isSafeInteger(v) && v >= min && v <= max;
}

function isFiniteNonNeg(v, max = 100000) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
}

function isValidBarracksCount(v) {
  return isSafeInt(v, MIN_BARRACKS, MAX_BARRACKS);
}

function isValidBarrackTier(v) {
  return isSafeInt(v, 1, MAX_BARRACK_TIER);
}

function troopsPerBarrack(tier) {
  return BARRACK_TIER_TROOPS[tier - 1];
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
  try {
    if (!isPlainObject(state)) return { ok: false, reason: 'INVALID_STATE_OBJECT' };
    const keys = ownKeys(state);
    if (keys === null) return { ok: false, reason: 'PROXY_OR_ACCESSOR_FORBIDDEN' };
    for (const key of keys) {
      if (!STATE_KEYS.includes(key)) return { ok: false, reason: 'UNKNOWN_STATE_FIELD' };
    }
    const r = {};
    for (const key of STATE_KEYS) {
      r[key] = readOwnData(state, key);
      if (!r[key].ok) return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
      if (!r[key].exists) return { ok: false, reason: 'MISSING_STATE_FIELD' };
    }
    if (r.version.value !== MODULE_VERSION) return { ok: false, reason: 'VERSION_MISMATCH' };
    if (!GATE_STAGES.includes(r.gateStage.value)) return { ok: false, reason: 'INVALID_GATE_STAGE' };
    if (!isValidBarracksCount(r.barracksCount.value)) return { ok: false, reason: 'INVALID_BARRACKS_COUNT' };
    if (!isValidBarrackTier(r.barracksTier.value)) return { ok: false, reason: 'INVALID_BARRACK_TIER' };
    if (!isSafeInt(r.wallTroopsDeployed.value, 0, MAX_WALL_TROOPS)) {
      return { ok: false, reason: 'INVALID_DEPLOYED_TROOPS' };
    }
    if (typeof r.beaconsLit.value !== 'boolean'
      || typeof r.isNight.value !== 'boolean'
      || typeof r.fireArrowsActive.value !== 'boolean') {
      return { ok: false, reason: 'INVALID_BOOLEAN_FLAG' };
    }
    if (r.nearestEnemyDistM.value !== null && !isFiniteNonNeg(r.nearestEnemyDistM.value)) {
      return { ok: false, reason: 'INVALID_ENEMY_DISTANCE' };
    }
    if (r.enemyCount.value !== null && !isSafeInt(r.enemyCount.value, 0, MAX_SAFE_INT)) {
      return { ok: false, reason: 'INVALID_ENEMY_COUNT' };
    }
    return {
      ok: true,
      state: {
        version: MODULE_VERSION,
        gateStage: r.gateStage.value,
        barracksCount: r.barracksCount.value,
        barracksTier: r.barracksTier.value,
        wallTroopsDeployed: r.wallTroopsDeployed.value,
        beaconsLit: r.beaconsLit.value,
        isNight: r.isNight.value,
        fireArrowsActive: r.fireArrowsActive.value,
        nearestEnemyDistM: r.nearestEnemyDistM.value,
        enemyCount: r.enemyCount.value,
      },
    };
  } catch {
    return { ok: false, reason: 'PROXY_OR_ACCESSOR_FORBIDDEN' };
  }
}

function gateConnectionFor(stage) {
  // Animation target and physical-passage candidacy stay separate, and
  // neither is verified or applied by this module.
  return deepFreeze({
    kind: 'rule_stage_candidate',
    stage,
    animation: {
      targetStage: stage,
      portcullisTarget: stage === 'open' ? 'raised' : 'lowered',
      drawbridgeTarget: stage === 'drawbridge_up' ? 'raised' : 'lowered',
      verified: false,
      applied: false,
    },
    physicalPassage: {
      candidatePassable: stage === 'open',
      decidedBy: 'host_physics_state',
      verified: false,
      applied: false,
    },
    verified: false,
    applied: false,
  });
}

export function createCastleSiegeState(options = {}) {
  try {
    if (!isPlainObject(options)) {
      return deepFreeze({ ok: false, reason: 'INVALID_OPTIONS_OBJECT', state: null });
    }
    const keys = ownKeys(options);
    if (keys === null) {
      return deepFreeze({ ok: false, reason: 'PROXY_OR_ACCESSOR_FORBIDDEN', state: null });
    }
    for (const key of keys) {
      if (!OPTION_KEYS.includes(key)) {
        return deepFreeze({ ok: false, reason: 'UNKNOWN_OPTION_FIELD', state: null });
      }
    }
    // Preflight every present option; invalid values are explicit errors,
    // never a silent fall-back to the default.
    const bR = readOwnData(options, 'barracksCount');
    const tR = readOwnData(options, 'barracksTier');
    const nR = readOwnData(options, 'isNight');
    if (!bR.ok || !tR.ok || !nR.ok) {
      return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', state: null });
    }
    if (bR.exists && !isValidBarracksCount(bR.value)) {
      return deepFreeze({ ok: false, reason: 'INVALID_BARRACKS_COUNT', state: null });
    }
    if (tR.exists && !isValidBarrackTier(tR.value)) {
      return deepFreeze({ ok: false, reason: 'INVALID_BARRACK_TIER', state: null });
    }
    if (nR.exists && typeof nR.value !== 'boolean') {
      return deepFreeze({ ok: false, reason: 'INVALID_NIGHT_FLAG', state: null });
    }
    const barracksCount = bR.exists ? bR.value : DEFAULT_BARRACKS;
    const barracksTier = tR.exists ? tR.value : DEFAULT_BARRACK_TIER;
    const isNight = nR.exists ? nR.value : false;
    return deepFreeze({
      version: MODULE_VERSION,
      gateStage: 'open',
      barracksCount,
      barracksTier,
      wallTroopsDeployed: 0,
      beaconsLit: isNight,
      isNight,
      fireArrowsActive: false,
      nearestEnemyDistM: null,
      enemyCount: null,
    });
  } catch {
    return deepFreeze({ ok: false, reason: 'PROXY_OR_ACCESSOR_FORBIDDEN', state: null });
  }
}

export function computeWallCapacity(barracksCount, barracksTier = DEFAULT_BARRACK_TIER) {
  try {
    // Object form { barracksCount, barracksTier } is also accepted; both
    // fields are preflight-validated the same way.
    let count = barracksCount;
    let tier = barracksTier;
    if (barracksCount !== null && typeof barracksCount === 'object') {
      if (!isPlainObject(barracksCount)) {
        return deepFreeze({ ok: false, reason: 'INVALID_BARRACKS_COUNT', totalTroops: 0 });
      }
      const keys = ownKeys(barracksCount);
      if (keys === null) {
        return deepFreeze({ ok: false, reason: 'PROXY_OR_ACCESSOR_FORBIDDEN', totalTroops: 0 });
      }
      for (const key of keys) {
        if (key !== 'barracksCount' && key !== 'barracksTier') {
          return deepFreeze({ ok: false, reason: 'UNKNOWN_OPTION_FIELD', totalTroops: 0 });
        }
      }
      const cR = readOwnData(barracksCount, 'barracksCount');
      const tR = readOwnData(barracksCount, 'barracksTier');
      if (!cR.ok || !tR.ok) {
        return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', totalTroops: 0 });
      }
      count = cR.exists ? cR.value : undefined;
      tier = tR.exists ? tR.value : DEFAULT_BARRACK_TIER;
    }
    if (!isValidBarracksCount(count)) {
      return deepFreeze({ ok: false, reason: 'INVALID_BARRACKS_COUNT', totalTroops: 0 });
    }
    if (!isValidBarrackTier(tier)) {
      return deepFreeze({ ok: false, reason: 'INVALID_BARRACK_TIER', totalTroops: 0 });
    }
    const per = troopsPerBarrack(tier);
    return deepFreeze({
      ok: true,
      barracksCount: count,
      barracksTier: tier,
      troopsPerBarrack: per,
      totalTroops: count * per,
    });
  } catch {
    return deepFreeze({ ok: false, reason: 'PROXY_OR_ACCESSOR_FORBIDDEN', totalTroops: 0 });
  }
}

export function stepSiegeDefense(state, event) {
  // Unchanged snapshot returned on every event-side failure below.
  let unchanged = null;
  try {
    const v = validateState(state);
    if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, state: null });
    unchanged = deepFreeze({ ...v.state });

    if (!isPlainObject(event)) {
      return deepFreeze({ ok: false, reason: 'INVALID_EVENT_OBJECT', state: unchanged });
    }
    const keys = ownKeys(event);
    if (keys === null) {
      return deepFreeze({ ok: false, reason: 'PROXY_OR_ACCESSOR_FORBIDDEN', state: unchanged });
    }
    for (const key of keys) {
      if (!EVENT_KEYS.includes(key)) {
        return deepFreeze({ ok: false, reason: 'UNKNOWN_EVENT_FIELD', state: unchanged });
      }
    }

    // ---- Preflight: read and validate ALL fields before applying any. ----
    const distR = readOwnData(event, 'nearestEnemyDistM');
    const threatR = readOwnData(event, 'enemyCount');
    const nightR = readOwnData(event, 'isNight');
    const barrackR = readOwnData(event, 'barracksCount');
    const tierR = readOwnData(event, 'barracksTier');
    if (!distR.ok || !threatR.ok || !nightR.ok || !barrackR.ok || !tierR.ok) {
      return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', state: unchanged });
    }
    if (nightR.exists && typeof nightR.value !== 'boolean') {
      return deepFreeze({ ok: false, reason: 'INVALID_NIGHT_FLAG', state: unchanged });
    }
    if (barrackR.exists && !isValidBarracksCount(barrackR.value)) {
      return deepFreeze({ ok: false, reason: 'INVALID_BARRACKS_COUNT', state: unchanged });
    }
    if (tierR.exists && !isValidBarrackTier(tierR.value)) {
      return deepFreeze({ ok: false, reason: 'INVALID_BARRACK_TIER', state: unchanged });
    }
    if (distR.exists && distR.value !== null && !isFiniteNonNeg(distR.value)) {
      return deepFreeze({ ok: false, reason: 'INVALID_ENEMY_DISTANCE', state: unchanged });
    }
    if (threatR.exists && !isSafeInt(threatR.value, 0, MAX_SAFE_INT)) {
      return deepFreeze({ ok: false, reason: 'INVALID_ENEMY_COUNT', state: unchanged });
    }

    // ---- Resolve the enemy-observation snapshot (see header rules). ----
    let enemyDist = v.state.nearestEnemyDistM;
    let enemyCount = v.state.enemyCount;
    let observationSource = 'previous';
    if (distR.exists && threatR.exists) {
      enemyDist = distR.value;
      enemyCount = threatR.value;
      observationSource = 'event';
    } else if (distR.exists) {
      if (distR.value === null) {
        enemyDist = null;
        enemyCount = 0;
        observationSource = 'event_cleared';
      } else {
        enemyDist = distR.value;
        observationSource = enemyCount === null ? 'event_distance_only' : 'mixed';
      }
    } else if (threatR.exists) {
      if (threatR.value === 0) {
        enemyDist = null;
        enemyCount = 0;
        observationSource = 'event_cleared';
      } else {
        enemyCount = threatR.value;
        observationSource = enemyDist === null ? 'event_count_only' : 'mixed';
      }
    }

    // ---- Single apply: build the whole next state at once. ----
    const isNight = nightR.exists ? nightR.value : v.state.isNight;
    const barracksCount = barrackR.exists ? barrackR.value : v.state.barracksCount;
    const barracksTier = tierR.exists ? tierR.value : v.state.barracksTier;

    // Auto gate progression on approach. Unknown count (null) with a known
    // distance still counts as a threat; an explicit 0 never closes.
    const threatPresent = enemyDist !== null && enemyCount !== 0;
    let gateStage = 'open';
    if (threatPresent && enemyDist <= DRAWBRIDGE_THRESHOLD_M) {
      gateStage = 'drawbridge_up';
    } else if (threatPresent && enemyDist <= GATE_CLOSE_THRESHOLD_M) {
      gateStage = 'portcullis_down';
    }

    const cap = barracksCount * troopsPerBarrack(barracksTier);
    const wallTroopsDeployed = gateStage === 'open' ? Math.floor(cap * 0.25) : cap;
    const beaconsLit = isNight;
    const fireArrowsActive = isNight && beaconsLit && wallTroopsDeployed > 0;

    const next = {
      version: MODULE_VERSION,
      gateStage,
      barracksCount,
      barracksTier,
      wallTroopsDeployed,
      beaconsLit,
      isNight,
      fireArrowsActive,
      nearestEnemyDistM: enemyDist,
      enemyCount,
    };

    return deepFreeze({
      ok: true,
      gateStage,
      gateConnection: gateConnectionFor(gateStage),
      wallTroopsDeployed,
      wallCapacity: cap,
      barracksCount,
      barracksTier,
      beaconsLit,
      fireArrowsActive,
      activeBuff: fireArrowsActive ? FIRE_ARROW_BUFF : null,
      nearestEnemyDistM: enemyDist,
      enemyCount,
      observation: {
        source: observationSource,
        distanceKnown: enemyDist !== null,
        enemyCountKnown: enemyCount !== null,
      },
      state: next,
    });
  } catch {
    // Fail closed: a throwing Proxy/getter anywhere above must surface as
    // { ok:false }, never as a propagated exception. The input state was
    // only read through descriptors, so it is unmodified; echo the
    // unchanged snapshot when one was read, else state:null.
    return deepFreeze({ ok: false, reason: 'PROXY_OR_ACCESSOR_FORBIDDEN', state: unchanged });
  }
}
