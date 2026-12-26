// ai_endgame_boss_phases_v1.js
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// Act 2 ~ Final boss phase FSM: HP 75% / 50% / 25% transitions, non-regressing, pattern cooldowns, enrage, guaranteed drops

export const MODULE_ID = 'ai_endgame_boss_phases_v1';
export const MODULE_VERSION = '1.0.0';
export const MAX_SAFE_INT = 999999999;

export const PHASE_THRESHOLDS = Object.freeze([
  Object.freeze({ phase: 1, minHpPct: 75, maxHpPct: 100, label: '서막' }),
  Object.freeze({ phase: 2, minHpPct: 50, maxHpPct: 75, label: '격화' }),
  Object.freeze({ phase: 3, minHpPct: 25, maxHpPct: 50, label: '붕괴' }),
  Object.freeze({ phase: 4, minHpPct: 0, maxHpPct: 25, label: '광폭화' }),
]);

export const BOSS_PATTERNS = Object.freeze({
  cleave: Object.freeze({ id: 'cleave', minPhase: 1, cooldownMs: 4000 }),
  meteor_rain: Object.freeze({ id: 'meteor_rain', minPhase: 2, cooldownMs: 9000 }),
  shadow_nova: Object.freeze({ id: 'shadow_nova', minPhase: 3, cooldownMs: 12000 }),
  cataclysm_enrage: Object.freeze({ id: 'cataclysm_enrage', minPhase: 4, cooldownMs: 15000 }),
});

export const GUARANTEED_REWARD_TABLE = Object.freeze({
  act2_warlord: Object.freeze([
    Object.freeze({ itemId: 'arden_guardian_piece', qty: 1, guaranteed: true }),
    Object.freeze({ itemId: 'warlord_ember', qty: 1, guaranteed: true }),
  ]),
  final_monarch: Object.freeze([
    Object.freeze({ itemId: 'dragonscale_mythic_piece', qty: 1, guaranteed: true }),
    Object.freeze({ itemId: 'goddess_heart_shard', qty: 1, guaranteed: true }),
  ]),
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

function computePhaseFromHpPct(hpPct) {
  if (hpPct <= 25) return 4;
  if (hpPct <= 50) return 3;
  if (hpPct <= 75) return 2;
  return 1;
}

function validateState(state) {
  if (!isPlainObject(state)) return { ok: false, reason: 'INVALID_STATE_OBJECT' };
  const idR = readOwnData(state, 'bossId');
  const maxHpR = readOwnData(state, 'maxHp');
  const hpR = readOwnData(state, 'currentHp');
  const phaseR = readOwnData(state, 'phase');
  const enrageR = readOwnData(state, 'enraged');
  const defR = readOwnData(state, 'defeated');
  const cdR = readOwnData(state, 'patternReadyAtMs');
  const nowR = readOwnData(state, 'lastTimeMs');

  if (!idR.ok || !maxHpR.ok || !hpR.ok || !phaseR.ok || !enrageR.ok || !defR.ok || !cdR.ok || !nowR.ok) {
    return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
  }
  if (!isSafeString(idR.value) || !Object.prototype.hasOwnProperty.call(GUARANTEED_REWARD_TABLE, idR.value)) {
    return { ok: false, reason: 'UNKNOWN_BOSS_ID' };
  }
  if (!isSafeInt(maxHpR.value, 1, MAX_SAFE_INT) || !isSafeInt(hpR.value, 0, maxHpR.value)) {
    return { ok: false, reason: 'INVALID_HP_VALUE' };
  }
  if (!isSafeInt(phaseR.value, 1, 4)) return { ok: false, reason: 'INVALID_PHASE' };
  if (typeof enrageR.value !== 'boolean' || typeof defR.value !== 'boolean') {
    return { ok: false, reason: 'INVALID_BOOLEAN_FLAG' };
  }
  if (!isSafeInt(nowR.value, 0, Number.MAX_SAFE_INTEGER)) {
    return { ok: false, reason: 'INVALID_TIMESTAMP' };
  }
  if (!isPlainObject(cdR.value)) return { ok: false, reason: 'INVALID_COOLDOWN_MAP' };

  const cleanCd = {};
  for (const pid of Object.keys(BOSS_PATTERNS)) {
    const r = readOwnData(cdR.value, pid);
    if (!r.ok) return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    if (r.exists && !isSafeInt(r.value, 0, Number.MAX_SAFE_INTEGER)) {
      return { ok: false, reason: 'INVALID_COOLDOWN_VALUE' };
    }
    cleanCd[pid] = r.exists ? r.value : 0;
  }

  return {
    ok: true,
    state: {
      version: MODULE_VERSION,
      bossId: idR.value,
      maxHp: maxHpR.value,
      currentHp: hpR.value,
      phase: phaseR.value,
      enraged: enrageR.value,
      defeated: defR.value,
      patternReadyAtMs: cleanCd,
      lastTimeMs: nowR.value,
    },
  };
}

export function createBossPhaseState(options = {}) {
  const bossR = isPlainObject(options) ? readOwnData(options, 'bossId') : { ok: false };
  const maxHpR = isPlainObject(options) ? readOwnData(options, 'maxHp') : { ok: false };
  const bossId = bossR.ok && Object.prototype.hasOwnProperty.call(GUARANTEED_REWARD_TABLE, bossR.value)
    ? bossR.value
    : 'act2_warlord';
  const maxHp = maxHpR.ok && isSafeInt(maxHpR.value, 1, MAX_SAFE_INT) ? maxHpR.value : 10000;
  return deepFreeze({
    version: MODULE_VERSION,
    bossId,
    maxHp,
    currentHp: maxHp,
    phase: 1,
    enraged: false,
    defeated: false,
    patternReadyAtMs: {
      cleave: 0,
      meteor_rain: 0,
      shadow_nova: 0,
      cataclysm_enrage: 0,
    },
    lastTimeMs: 0,
  });
}

export function updateBossHp(state, event) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, state: null });
  if (!isPlainObject(event)) {
    return deepFreeze({ ok: false, reason: 'INVALID_EVENT_OBJECT', state: v.state });
  }
  const hpR = readOwnData(event, 'newHp');
  const timeR = readOwnData(event, 'timeMs');
  if (!hpR.ok || !timeR.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', state: v.state });
  }
  if (!isSafeInt(hpR.value, 0, v.state.maxHp)) {
    return deepFreeze({ ok: false, reason: 'INVALID_HP_VALUE', state: v.state });
  }
  if (timeR.exists && (!isSafeInt(timeR.value, v.state.lastTimeMs, Number.MAX_SAFE_INTEGER))) {
    return deepFreeze({ ok: false, reason: 'NON_MONOTONIC_TIME', state: v.state });
  }

  const next = v.state;
  if (timeR.exists) next.lastTimeMs = timeR.value;
  next.currentHp = hpR.value;

  const hpPct = (next.currentHp / next.maxHp) * 100;
  const candidatePhase = computePhaseFromHpPct(hpPct);
  const phaseChanged = candidatePhase > next.phase;

  // Monotonic non-regression: even if boss heals, phase never drops back
  if (candidatePhase > next.phase) {
    next.phase = candidatePhase;
  }
  if (next.phase >= 4) {
    next.enraged = true;
  }

  let guaranteedDrops = [];
  if (next.currentHp === 0 && !next.defeated) {
    next.defeated = true;
    guaranteedDrops = GUARANTEED_REWARD_TABLE[next.bossId];
  }

  return deepFreeze({
    ok: true,
    hpPct,
    phase: next.phase,
    phaseChanged,
    enraged: next.enraged,
    defeated: next.defeated,
    guaranteedDrops,
    state: next,
  });
}

export function triggerBossPattern(state, event) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, state: null });
  if (!isPlainObject(event)) {
    return deepFreeze({ ok: false, reason: 'INVALID_EVENT_OBJECT', state: v.state });
  }
  const patR = readOwnData(event, 'patternId');
  const timeR = readOwnData(event, 'timeMs');
  if (!patR.ok || !timeR.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', state: v.state });
  }
  if (!isSafeString(patR.value) || !Object.prototype.hasOwnProperty.call(BOSS_PATTERNS, patR.value)) {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_PATTERN_ID', state: v.state });
  }
  if (!isSafeInt(timeR.value, v.state.lastTimeMs, Number.MAX_SAFE_INTEGER)) {
    return deepFreeze({ ok: false, reason: 'NON_MONOTONIC_TIME', state: v.state });
  }

  const next = v.state;
  if (next.defeated) {
    return deepFreeze({ ok: false, reason: 'BOSS_DEFEATED', state: next });
  }
  const spec = BOSS_PATTERNS[patR.value];
  if (next.phase < spec.minPhase) {
    return deepFreeze({ ok: false, reason: 'PHASE_LOCKED_PATTERN', state: next });
  }
  if (timeR.value < next.patternReadyAtMs[spec.id]) {
    return deepFreeze({
      ok: false,
      reason: 'PATTERN_ON_COOLDOWN',
      readyAtMs: next.patternReadyAtMs[spec.id],
      state: next,
    });
  }

  next.lastTimeMs = timeR.value;
  next.patternReadyAtMs[spec.id] = timeR.value + spec.cooldownMs;

  return deepFreeze({
    ok: true,
    triggeredPatternId: spec.id,
    nextReadyAtMs: next.patternReadyAtMs[spec.id],
    enraged: next.enraged,
    state: next,
  });
}
