/**
 * ai_combat_hitfeel_config_v1.js
 * Dark Salt Batch 8 — 5 core hitfeel formulas data & deterministic timing controller:
 * (1) Hitstop (normal 25-35ms, heavy 55ms, crit/ultimate 80-110ms)
 * (2) Directional camera shake decay
 * (3) Crit multiplier & bounce curve
 * (4) White flash 80ms
 * (5) Ultimate gauge charge/spend + overlapping stun cap guard
 *
 * Pure ES module: 0 imports, 0 external deps, 0 external URLs, 0 Math.random.
 */

export const MODULE_VERSION = '1.0.0';
export const SPEC_ID = 'dark_salt_combat_hitfeel_config_v1';

const isPlainObject = (value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const isFiniteNumber = (n) => typeof n === 'number' && Number.isFinite(n);

/** Deterministic mulberry32 PRNG (no Math.random). */
export function createSeededRng(seed = 20261226) {
  let a = (Number(seed) >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const HITFEEL_CONFIG = Object.freeze({
  hitstopMs: Object.freeze({
    normalMin: 25,
    normalMax: 35,
    heavy: 55,
    critMin: 80,
    critMax: 110,
    ultimate: 110,
  }),
  whiteFlashMs: 80,
  shake: Object.freeze({
    normalAmplitude: 3.5,
    heavyAmplitude: 7.0,
    critAmplitude: 11.0,
    ultimateAmplitude: 14.0,
    decayRatePerSec: 12.0,
  }),
  crit: Object.freeze({
    baseMultiplier: 1.75,
    bouncePeakScale: 1.32,
    bounceDurationMs: 180,
  }),
  ultimateGauge: Object.freeze({
    max: 100,
    chargeNormal: 8,
    chargeHeavy: 15,
    chargeCritBonus: 6,
    spendCost: 100,
  }),
  overlapStunCapMs: 180,
});

const VALID_ATTACK_TYPES = new Set(['normal', 'heavy', 'crit', 'ultimate']);

export function computeHitstopMs(attackType, seed = 1) {
  if (!VALID_ATTACK_TYPES.has(attackType)) {
    return { ok: false, reason: 'UNKNOWN_ATTACK_TYPE' };
  }
  const rng = createSeededRng(seed);
  const cfg = HITFEEL_CONFIG.hitstopMs;
  let ms;
  if (attackType === 'normal') {
    ms = Math.round(cfg.normalMin + rng() * (cfg.normalMax - cfg.normalMin));
  } else if (attackType === 'heavy') {
    ms = cfg.heavy;
  } else if (attackType === 'crit') {
    ms = Math.round(cfg.critMin + rng() * (cfg.critMax - cfg.critMin));
  } else {
    ms = cfg.ultimate;
  }
  return { ok: true, attackType, hitstopMs: ms };
}

export function sampleDirectionalShake({ attackType, dirX = 1, dirY = 0, elapsedMs = 0 }) {
  if (!VALID_ATTACK_TYPES.has(attackType)) return { ok: false, reason: 'UNKNOWN_ATTACK_TYPE' };
  if (!isFiniteNumber(dirX) || !isFiniteNumber(dirY) || !isFiniteNumber(elapsedMs) || elapsedMs < 0) {
    return { ok: false, reason: 'INVALID_SHAKE_PARAMS' };
  }
  const mag = Math.hypot(dirX, dirY);
  const nx = mag > 0 ? dirX / mag : 1;
  const ny = mag > 0 ? dirY / mag : 0;

  const baseAmp = {
    normal: HITFEEL_CONFIG.shake.normalAmplitude,
    heavy: HITFEEL_CONFIG.shake.heavyAmplitude,
    crit: HITFEEL_CONFIG.shake.critAmplitude,
    ultimate: HITFEEL_CONFIG.shake.ultimateAmplitude,
  }[attackType];

  const decay = Math.exp(-HITFEEL_CONFIG.shake.decayRatePerSec * (elapsedMs / 1000));
  const amp = baseAmp * decay;
  return {
    ok: true,
    offsetX: Number((nx * amp).toFixed(4)),
    offsetY: Number((ny * amp).toFixed(4)),
    amplitude: Number(amp.toFixed(4)),
    decayFactor: Number(decay.toFixed(6)),
  };
}

export function sampleCritBounceScale(elapsedMs) {
  if (!isFiniteNumber(elapsedMs) || elapsedMs < 0) {
    return { ok: false, reason: 'INVALID_ELAPSED_MS' };
  }
  const dur = HITFEEL_CONFIG.crit.bounceDurationMs;
  if (elapsedMs >= dur) return { ok: true, scale: 1.0, active: false };
  const t = elapsedMs / dur;
  const extra = (HITFEEL_CONFIG.crit.bouncePeakScale - 1) * Math.sin(t * Math.PI) * (1 - t * 0.35);
  return { ok: true, scale: Number((1 + extra).toFixed(4)), active: true };
}

export function createCombatFeelState(initialGauge = 0) {
  if (!isFiniteNumber(initialGauge) || initialGauge < 0 || initialGauge > HITFEEL_CONFIG.ultimateGauge.max) {
    return { ok: false, reason: 'INVALID_INITIAL_GAUGE' };
  }
  return {
    ok: true,
    state: {
      specId: SPEC_ID,
      moduleVersion: MODULE_VERSION,
      ultimateGauge: initialGauge,
      whiteFlashUntilMs: 0,
      stunUntilMs: 0,
      stunWindowStartMs: 0,
      hitstopUntilMs: 0,
    },
  };
}

export function applyHitEvent(state, event) {
  if (!isPlainObject(state) || !isPlainObject(event)) {
    return { ok: false, reason: 'INVALID_INPUT' };
  }
  const { attackType, nowMs, baseDamage, isCrit = false, requestedStunMs = 0, seed = 1 } = event;
  if (!VALID_ATTACK_TYPES.has(attackType)) return { ok: false, reason: 'UNKNOWN_ATTACK_TYPE' };
  if (!isFiniteNumber(nowMs) || nowMs < 0) return { ok: false, reason: 'INVALID_NOW_MS' };
  if (!isFiniteNumber(baseDamage) || baseDamage < 0) return { ok: false, reason: 'INVALID_DAMAGE' };
  if (typeof isCrit !== 'boolean') return { ok: false, reason: 'INVALID_CRIT_FLAG' };
  if (!isFiniteNumber(requestedStunMs) || requestedStunMs < 0) return { ok: false, reason: 'INVALID_STUN_MS' };

  const effectiveType = attackType === 'ultimate' ? 'ultimate' : isCrit ? 'crit' : attackType;
  const hitstop = computeHitstopMs(effectiveType, seed).hitstopMs;
  const damage = isCrit || effectiveType === 'crit'
    ? Number((baseDamage * HITFEEL_CONFIG.crit.baseMultiplier).toFixed(2))
    : baseDamage;

  let gauge = state.ultimateGauge;
  if (attackType === 'ultimate') {
    if (gauge < HITFEEL_CONFIG.ultimateGauge.spendCost) {
      return { ok: false, reason: 'INSUFFICIENT_ULTIMATE_GAUGE', gauge };
    }
    gauge -= HITFEEL_CONFIG.ultimateGauge.spendCost;
  } else {
    const delta =
      (attackType === 'heavy' ? HITFEEL_CONFIG.ultimateGauge.chargeHeavy : HITFEEL_CONFIG.ultimateGauge.chargeNormal) +
      (isCrit ? HITFEEL_CONFIG.ultimateGauge.chargeCritBonus : 0);
    gauge = Math.min(HITFEEL_CONFIG.ultimateGauge.max, gauge + delta);
  }

  // Overlapping stun cap guard: total active stun within a continuous chain never exceeds overlapStunCapMs.
  const cap = HITFEEL_CONFIG.overlapStunCapMs;
  const inActiveStun = nowMs < state.stunUntilMs;
  const windowStart = inActiveStun ? state.stunWindowStartMs : nowMs;
  const proposedEnd = Math.max(state.stunUntilMs, nowMs + requestedStunMs);
  const cappedEnd = Math.min(proposedEnd, windowStart + cap);
  const appliedStunMs = Math.max(0, cappedEnd - nowMs);

  const whiteFlashUntilMs = Math.max(state.whiteFlashUntilMs, nowMs + HITFEEL_CONFIG.whiteFlashMs);
  const hitstopUntilMs = Math.max(state.hitstopUntilMs, nowMs + hitstop);

  return {
    ok: true,
    effectiveType,
    damage,
    hitstopMs: hitstop,
    whiteFlashMs: HITFEEL_CONFIG.whiteFlashMs,
    appliedStunMs,
    stunCapped: cappedEnd < proposedEnd,
    ultimateGauge: gauge,
    state: {
      specId: SPEC_ID,
      moduleVersion: MODULE_VERSION,
      ultimateGauge: gauge,
      whiteFlashUntilMs,
      stunUntilMs: cappedEnd,
      stunWindowStartMs: windowStart,
      hitstopUntilMs,
    },
  };
}
