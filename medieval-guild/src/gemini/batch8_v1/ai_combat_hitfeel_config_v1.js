/**
 * ai_combat_hitfeel_config_v1.js
 * Dark Salt Batch 8 — 5 core hitfeel formulas data & deterministic timing controller:
 * (1) Hitstop (normal 25-35ms, heavy 55ms, crit/ultimate 80-110ms)
 * (2) Directional camera shake decay
 * (3) Crit multiplier & bounce curve
 * (4) White flash 80ms
 * (5) Ultimate gauge charge/spend + overlapping stun cap guard
 *
 * v1.1.0 (DOT P0 counterexamples):
 * - Fail-closed state/event validation: a forged/empty state (e.g. `{}`) is
 *   rejected instead of producing ok:true with NaN gauge/timers.
 * - Finite safe domains: baseDamage, timestamps, elapsed and seed are bounded
 *   so crit multiplication and timer arithmetic can never yield Infinity/NaN
 *   (e.g. baseDamage = Number.MAX_VALUE with a crit is rejected, not Infinity).
 * - Authoritative hit receipts: states are issued by this module instance with
 *   a chainId + revision + stateReceiptId and tracked in an in-memory registry.
 *   A successful hit consumes its predecessor state exactly once, so reusing
 *   the same 100-gauge snapshot (original object, spread copy, or JSON clone)
 *   for a second ultimate is rejected as STALE_STATE_SNAPSHOT. Tampering with
 *   any issued field is rejected as STATE_TAMPERED, and a plausible-looking
 *   state this instance never issued is rejected as UNISSUED_STATE.
 *   Duplicate events are rejected via eventId (or, when no eventId is given,
 *   via an exact-repeat fingerprint of the previous hit).
 *   Scope note: this authority is per module instance / process only. It is
 *   replay protection for in-memory state, not a cryptographic or server-side
 *   authority; a state from a previous process/module instance must be
 *   recreated with createCombatFeelState.
 * - Time is monotonic per chain (nowMs may repeat for simultaneous hits with
 *   distinct eventIds, but may never regress) and bounded above.
 * - v1.2.0 reentrancy (DOT 8090573428): applyHitEvent is guarded against
 *   reentry (a Proxy ownKeys/getter trap that calls applyHitEvent nested
 *   gets REENTRANT_CALL) and revalidates chain headRevision/headReceiptId
 *   immediately before commit, so one snapshot can never issue two
 *   ultimates or two states with the same receipt. Registries are bounded
 *   (maxChains / maxConsumedEventIdsPerChain, fail closed when full) and a
 *   chain can be removed at lifecycle end via disposeCombatFeelChain().
 *   Results are in-process candidates only: verified:false, applied:false.
 * - Rapid-hit hitstop has a chain extension cap (overlapHitstopCapMs), like
 *   the stun cap, so chained hits cannot extend hitstop indefinitely.
 * - Stun reporting distinguishes residual stun from newly applied stun:
 *   appliedStunMs is only the newly added extension, stunResidualMs is what
 *   was already remaining, totalStunRemainingMs is their combined remainder.
 *
 * Pure ES module: 0 imports, 0 external deps, 0 external URLs, 0 Math.random.
 * The formula helpers are pure; applyHitEvent additionally updates the
 * in-memory receipt registry described above (that is what makes snapshot
 * replay detectable). Failed hits consume neither the state nor the eventId.
 */

export const MODULE_VERSION = '1.2.0';
export const SPEC_ID = 'dark_salt_combat_hitfeel_config_v1';

/** Finite safe domains. Anything outside is rejected, never clamped silently
 *  (except requestedStunMs, whose effect is capped by overlapStunCapMs by
 *  design and reported via stunCapped). */
export const HITFEEL_LIMITS = Object.freeze({
  // 1e9 * 1.75 crit multiplier stays far inside exact-integer/2-decimal range.
  maxBaseDamage: 1_000_000_000,
  // ~31.7 years of milliseconds; nowMs + any timer cap stays exact.
  maxNowMs: 1_000_000_000_000,
  maxElapsedMs: 1_000_000_000_000,
  maxEventIdLength: 128,
  maxRevision: 1_000_000_000,
  // Registry bounds: fail closed instead of growing without limit.
  // Hosts dispose chains at encounter/lifecycle end.
  maxChains: 10_000,
  maxConsumedEventIdsPerChain: 100_000,
});

const isFiniteNumber = (n) => typeof n === 'number' && Number.isFinite(n);
const inRange = (n, min, max) => isFiniteNumber(n) && n >= min && n <= max;
// Canonicalize -0 to 0 so fingerprints/receipts are stable.
const canon = (n) => (n === 0 ? 0 : n);

/**
 * Read a plain data object without invoking getters or Proxy traps beyond
 * what is unavoidable, and fail closed (return null) on anything unusual:
 * non-plain prototype, symbol keys, unknown keys, accessor descriptors,
 * non-enumerable properties, or a throwing trap.
 * Returns a null-prototype map of the present allowed keys.
 */
const readDataObject = (value, allowedKeys) => {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return null;
    const out = Object.create(null);
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== 'string' || !allowedKeys.has(key)) return null;
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc || !('value' in desc) || desc.enumerable !== true) return null;
      out[key] = desc.value;
    }
    return out;
  } catch {
    return null;
  }
};

/** Deterministic mulberry32 PRNG (no Math.random). Seed must be finite. */
export function createSeededRng(seed = 20261226) {
  if (!isFiniteNumber(seed)) {
    throw new TypeError('INVALID_SEED: seed must be a finite number');
  }
  let a = (Math.trunc(seed) >>> 0) || 1;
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
  // A continuous hitstop chain (each hit lands before the previous hitstop
  // expires) can never extend hitstop past windowStart + this cap.
  overlapHitstopCapMs: 180,
});

const VALID_ATTACK_TYPES = new Set(['normal', 'heavy', 'crit', 'ultimate']);

export function computeHitstopMs(attackType, seed = 1) {
  if (!VALID_ATTACK_TYPES.has(attackType)) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'UNKNOWN_ATTACK_TYPE' });
  }
  if (!isFiniteNumber(seed)) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'INVALID_SEED' });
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
  return Object.freeze({ ok: true, attackType, hitstopMs: ms });
}

const SHAKE_KEYS = new Set(['attackType', 'dirX', 'dirY', 'elapsedMs']);

export function sampleDirectionalShake(params) {
  const input = readDataObject(params, SHAKE_KEYS);
  if (input === null) return Object.freeze({ ok: false, verified: false, applied: false, reason: 'INVALID_SHAKE_PARAMS' });
  const attackType = input.attackType;
  const dirX = 'dirX' in input ? input.dirX : 1;
  const dirY = 'dirY' in input ? input.dirY : 0;
  const elapsedMs = 'elapsedMs' in input ? input.elapsedMs : 0;
  if (!VALID_ATTACK_TYPES.has(attackType)) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'UNKNOWN_ATTACK_TYPE' });
  }
  if (
    !isFiniteNumber(dirX) ||
    !isFiniteNumber(dirY) ||
    !inRange(elapsedMs, 0, HITFEEL_LIMITS.maxElapsedMs)
  ) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'INVALID_SHAKE_PARAMS' });
  }
  // Scale before hypot so huge-but-finite directions (e.g. MAX_VALUE) still
  // normalize correctly instead of overflowing to Infinity.
  const scale = Math.max(Math.abs(dirX), Math.abs(dirY));
  let nx = 1;
  let ny = 0;
  if (scale > 0) {
    const ux = dirX / scale;
    const uy = dirY / scale;
    const mag = Math.hypot(ux, uy);
    nx = ux / mag;
    ny = uy / mag;
  }

  const baseAmp = {
    normal: HITFEEL_CONFIG.shake.normalAmplitude,
    heavy: HITFEEL_CONFIG.shake.heavyAmplitude,
    crit: HITFEEL_CONFIG.shake.critAmplitude,
    ultimate: HITFEEL_CONFIG.shake.ultimateAmplitude,
  }[attackType];

  const decay = Math.exp(-HITFEEL_CONFIG.shake.decayRatePerSec * (elapsedMs / 1000));
  const amp = baseAmp * decay;
  return Object.freeze({
    ok: true,
    offsetX: canon(Number((nx * amp).toFixed(4))),
    offsetY: canon(Number((ny * amp).toFixed(4))),
    amplitude: Number(amp.toFixed(4)),
    decayFactor: Number(decay.toFixed(6)),
  });
}

export function sampleCritBounceScale(elapsedMs) {
  if (!inRange(elapsedMs, 0, HITFEEL_LIMITS.maxElapsedMs)) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'INVALID_ELAPSED_MS' });
  }
  const dur = HITFEEL_CONFIG.crit.bounceDurationMs;
  if (elapsedMs >= dur) return Object.freeze({ ok: true, scale: 1.0, active: false });
  const t = elapsedMs / dur;
  const extra = (HITFEEL_CONFIG.crit.bouncePeakScale - 1) * Math.sin(t * Math.PI) * (1 - t * 0.35);
  return Object.freeze({ ok: true, scale: Number((1 + extra).toFixed(4)), active: true });
}

// ---------------------------------------------------------------------------
// Authoritative state registry (per module instance).
// issuedStates: stateReceiptId -> { fingerprint, chainId, revision }
//   (only the current head of each chain is retained; consumed predecessors
//   are pruned and later recognized as stale by revision < headRevision)
// chains: chainId -> { headReceiptId, headRevision, consumedEventIds:Set,
//                       lastEventFingerprint }
// ---------------------------------------------------------------------------
const issuedStates = new Map();
const chains = new Map();
let nextChainSeq = 1;
let applyInProgress = false;

const STATE_KEYS = new Set([
  'specId',
  'moduleVersion',
  'chainId',
  'revision',
  'stateReceiptId',
  'ultimateGauge',
  'whiteFlashUntilMs',
  'stunUntilMs',
  'stunWindowStartMs',
  'hitstopUntilMs',
  'hitstopWindowStartMs',
  'lastEventMs',
]);

const stateFingerprint = (f) =>
  JSON.stringify([
    f.specId,
    f.moduleVersion,
    f.chainId,
    f.revision,
    f.stateReceiptId,
    f.ultimateGauge,
    f.whiteFlashUntilMs,
    f.stunUntilMs,
    f.stunWindowStartMs,
    f.hitstopUntilMs,
    f.hitstopWindowStartMs,
    f.lastEventMs,
  ]);

const issueState = (fields) => {
  const state = Object.freeze({ ...fields });
  issuedStates.set(fields.stateReceiptId, {
    fingerprint: stateFingerprint(fields),
    chainId: fields.chainId,
    revision: fields.revision,
  });
  return state;
};

export function createCombatFeelState(initialGauge = 0) {
  if (!inRange(initialGauge, 0, HITFEEL_CONFIG.ultimateGauge.max)) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'INVALID_INITIAL_GAUGE' });
  }
  if (nextChainSeq > HITFEEL_LIMITS.maxRevision) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'CHAIN_ID_EXHAUSTED' });
  }
  if (chains.size >= HITFEEL_LIMITS.maxChains) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'CHAIN_REGISTRY_FULL' });
  }
  const chainId = `combat-chain-${nextChainSeq}`;
  nextChainSeq += 1;
  const stateReceiptId = `${chainId}:state:0`;
  chains.set(chainId, {
    headReceiptId: stateReceiptId,
    headRevision: 0,
    consumedEventIds: new Set(),
    lastEventFingerprint: null,
  });
  const state = issueState({
    specId: SPEC_ID,
    moduleVersion: MODULE_VERSION,
    chainId,
    revision: 0,
    stateReceiptId,
    ultimateGauge: canon(initialGauge),
    whiteFlashUntilMs: 0,
    stunUntilMs: 0,
    stunWindowStartMs: 0,
    hitstopUntilMs: 0,
    hitstopWindowStartMs: 0,
    lastEventMs: null,
  });
  return Object.freeze({ ok: true, verified: false, applied: false, state, chainId, revision: 0, stateReceiptId });
}

/**
 * Validate state shape/domains/relations. Returns { fields } or
 * { reason, field } — shape/domain errors only; issuance/replay checks are
 * done against the registry by the caller.
 */
const validateStateFields = (raw) => {
  const f = readDataObject(raw, STATE_KEYS);
  if (f === null) return { reason: 'INVALID_STATE', field: null };
  for (const key of STATE_KEYS) {
    if (!(key in f)) return { reason: 'INVALID_STATE', field: key };
  }
  const maxTimerMs = HITFEEL_LIMITS.maxNowMs + HITFEEL_CONFIG.overlapStunCapMs;
  const checks = [
    ['specId', f.specId === SPEC_ID],
    ['moduleVersion', f.moduleVersion === MODULE_VERSION],
    ['chainId', typeof f.chainId === 'string' && f.chainId.length > 0 && f.chainId.length <= 64],
    [
      'revision',
      Number.isSafeInteger(f.revision) && f.revision >= 0 && f.revision <= HITFEEL_LIMITS.maxRevision,
    ],
    [
      'stateReceiptId',
      typeof f.stateReceiptId === 'string' &&
        f.stateReceiptId.length > 0 &&
        f.stateReceiptId.length <= 128,
    ],
    ['ultimateGauge', inRange(f.ultimateGauge, 0, HITFEEL_CONFIG.ultimateGauge.max)],
    ['whiteFlashUntilMs', inRange(f.whiteFlashUntilMs, 0, maxTimerMs)],
    ['stunUntilMs', inRange(f.stunUntilMs, 0, maxTimerMs)],
    ['stunWindowStartMs', inRange(f.stunWindowStartMs, 0, HITFEEL_LIMITS.maxNowMs)],
    ['hitstopUntilMs', inRange(f.hitstopUntilMs, 0, maxTimerMs)],
    ['hitstopWindowStartMs', inRange(f.hitstopWindowStartMs, 0, HITFEEL_LIMITS.maxNowMs)],
    [
      'lastEventMs',
      f.lastEventMs === null || inRange(f.lastEventMs, 0, HITFEEL_LIMITS.maxNowMs),
    ],
  ];
  for (const [field, ok] of checks) {
    if (!ok) return { reason: 'INVALID_STATE', field };
  }
  // Cross-field relations every issued state satisfies.
  const relations = [
    // A stun window never extends past its chain cap.
    f.stunUntilMs <= f.stunWindowStartMs + HITFEEL_CONFIG.overlapStunCapMs,
    f.hitstopUntilMs <= f.hitstopWindowStartMs + HITFEEL_CONFIG.overlapHitstopCapMs,
    // Timers are only ever set by an event at lastEventMs (or stay 0).
    f.lastEventMs !== null ||
      (f.whiteFlashUntilMs === 0 && f.stunUntilMs === 0 && f.hitstopUntilMs === 0),
    f.lastEventMs === null || f.whiteFlashUntilMs <= f.lastEventMs + HITFEEL_CONFIG.whiteFlashMs,
    f.lastEventMs === null || f.stunWindowStartMs <= f.lastEventMs,
    f.lastEventMs === null || f.hitstopWindowStartMs <= f.lastEventMs,
    f.revision !== 0 || f.lastEventMs === null,
    f.revision === 0 || f.lastEventMs !== null,
  ];
  if (relations.some((ok) => !ok)) return { reason: 'INVALID_STATE', field: null };
  // Canonicalize -0 so a JSON round-trip fingerprints identically.
  return {
    fields: {
      specId: f.specId,
      moduleVersion: f.moduleVersion,
      chainId: f.chainId,
      revision: f.revision,
      stateReceiptId: f.stateReceiptId,
      ultimateGauge: canon(f.ultimateGauge),
      whiteFlashUntilMs: canon(f.whiteFlashUntilMs),
      stunUntilMs: canon(f.stunUntilMs),
      stunWindowStartMs: canon(f.stunWindowStartMs),
      hitstopUntilMs: canon(f.hitstopUntilMs),
      hitstopWindowStartMs: canon(f.hitstopWindowStartMs),
      lastEventMs: f.lastEventMs === null ? null : canon(f.lastEventMs),
    },
  };
};

const EVENT_KEYS = new Set([
  'attackType',
  'nowMs',
  'baseDamage',
  'isCrit',
  'requestedStunMs',
  'seed',
  'eventId',
]);

const isValidEventId = (id) =>
  typeof id === 'string' &&
  id.length > 0 &&
  id.length <= HITFEEL_LIMITS.maxEventIdLength &&
  // No control characters / surrounding whitespace ambiguity.
  id.trim() === id &&
  !/[\u0000-\u001f\u007f]/.test(id);

/** Lifecycle end: remove a chain + its issued head from the registries. */
export function disposeCombatFeelChain(stateOrChainId) {
  const chainId = typeof stateOrChainId === 'string'
    ? stateOrChainId
    : (stateOrChainId && typeof stateOrChainId === 'object' ? stateOrChainId.chainId : null);
  if (typeof chainId !== 'string' || chainId.length === 0) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'INVALID_CHAIN_ID' });
  }
  const chain = chains.get(chainId);
  if (chain) {
    issuedStates.delete(chain.headReceiptId);
    chains.delete(chainId);
  }
  return Object.freeze({ ok: true, verified: false, applied: false, disposed: true, chainId });
}

export function applyHitEvent(state, event) {
  // Reentrancy guard set BEFORE any descriptor/Proxy trap can run: a trap
  // that nested-calls applyHitEvent (same or another chain) is rejected,
  // so the outer call is the only one that can commit from this snapshot.
  if (applyInProgress) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'REENTRANT_CALL' });
  }
  applyInProgress = true;
  try {
    return applyHitEventInner(state, event);
  } finally {
    applyInProgress = false;
  }
}

function applyHitEventInner(state, event) {
  // --- State: shape/domains first ({} and friends die here, no NaN). ---
  const validated = validateStateFields(state);
  if (!validated.fields) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: validated.reason, field: validated.field });
  }
  const prev = validated.fields;

  // --- State: authoritative issuance / tamper / replay checks. ---
  const chain = chains.get(prev.chainId);
  if (chain && prev.revision < chain.headRevision) {
    // Same snapshot reused after a successful hit (incl. clones): the
    // 100-gauge ultimate cannot be spent twice from one snapshot.
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'STALE_STATE_SNAPSHOT' });
  }
  const issued = issuedStates.get(prev.stateReceiptId);
  if (
    !chain ||
    !issued ||
    issued.chainId !== prev.chainId ||
    issued.revision !== prev.revision ||
    chain.headReceiptId !== prev.stateReceiptId
  ) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'UNISSUED_STATE' });
  }
  if (issued.fingerprint !== stateFingerprint(prev)) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'STATE_TAMPERED' });
  }
  if (prev.revision >= HITFEEL_LIMITS.maxRevision) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'REVISION_EXHAUSTED' });
  }

  // --- Event: shape/domains (descriptor-safe read, getters never run). ---
  const ev = readDataObject(event, EVENT_KEYS);
  if (ev === null) return Object.freeze({ ok: false, verified: false, applied: false, reason: 'INVALID_INPUT' });
  const attackType = ev.attackType;
  const nowMs = ev.nowMs;
  const baseDamage = ev.baseDamage;
  const isCrit = 'isCrit' in ev ? ev.isCrit : false;
  const requestedStunMs = 'requestedStunMs' in ev ? ev.requestedStunMs : 0;
  const seed = 'seed' in ev ? ev.seed : 1;
  const eventId = 'eventId' in ev ? ev.eventId : null;

  if (!VALID_ATTACK_TYPES.has(attackType)) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'UNKNOWN_ATTACK_TYPE' });
  }
  if (!inRange(nowMs, 0, HITFEEL_LIMITS.maxNowMs)) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'INVALID_NOW_MS' });
  }
  if (!inRange(baseDamage, 0, HITFEEL_LIMITS.maxBaseDamage)) {
    // Includes Number.MAX_VALUE: rejected here, so a crit can never
    // multiply it into Infinity.
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'INVALID_DAMAGE' });
  }
  if (typeof isCrit !== 'boolean') {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'INVALID_CRIT_FLAG' });
  }
  if (!isFiniteNumber(requestedStunMs) || requestedStunMs < 0) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'INVALID_STUN_MS' });
  }
  if (!isFiniteNumber(seed)) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'INVALID_SEED' });
  }
  if (eventId !== null && !isValidEventId(eventId)) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'INVALID_EVENT_ID' });
  }

  // --- Time monotonicity per chain (equal = simultaneous, allowed). ---
  if (prev.lastEventMs !== null && nowMs < prev.lastEventMs) {
    return Object.freeze({
      ok: false,
      verified: false,
      applied: false,
      reason: 'TIME_REGRESSION',
      lastEventMs: prev.lastEventMs,
      nowMs: canon(nowMs),
    });
  }

  // --- Duplicate event guard. ---
  // With an eventId, that id may succeed at most once per chain. Without
  // one, an exact repeat of the previous hit is indistinguishable from a
  // retry, so it is rejected; distinct simultaneous hits must carry
  // distinct eventIds. requestedStunMs is fingerprinted at its capped
  // effect so inflating it past the cap cannot evade the check.
  const eventFingerprint = JSON.stringify([
    attackType,
    canon(nowMs),
    canon(baseDamage),
    isCrit,
    Math.min(requestedStunMs, HITFEEL_CONFIG.overlapStunCapMs),
    Math.trunc(seed) >>> 0,
  ]);
  if (eventId !== null && chain.consumedEventIds.has(eventId)) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'DUPLICATE_HIT_EVENT', eventId });
  }
  if (eventId === null && chain.lastEventFingerprint === eventFingerprint) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'DUPLICATE_HIT_EVENT', eventId: null });
  }

  // --- Gauge (always within 0..100 by validation + clamp/spend). ---
  const effectiveType = attackType === 'ultimate' ? 'ultimate' : isCrit ? 'crit' : attackType;
  const hitstop = computeHitstopMs(effectiveType, seed).hitstopMs;
  const damage =
    isCrit || effectiveType === 'crit'
      ? Number((baseDamage * HITFEEL_CONFIG.crit.baseMultiplier).toFixed(2))
      : canon(baseDamage);

  let gauge = prev.ultimateGauge;
  if (attackType === 'ultimate') {
    if (gauge < HITFEEL_CONFIG.ultimateGauge.spendCost) {
      // Failure consumes neither the state snapshot nor the eventId, so the
      // caller may charge the gauge and retry the same event.
      return Object.freeze({
        ok: false,
        verified: false,
        applied: false,
        reason: 'INSUFFICIENT_ULTIMATE_GAUGE',
        gauge,
        ultimateGauge: gauge,
      });
    }
    gauge -= HITFEEL_CONFIG.ultimateGauge.spendCost;
  } else {
    const delta =
      (attackType === 'heavy'
        ? HITFEEL_CONFIG.ultimateGauge.chargeHeavy
        : HITFEEL_CONFIG.ultimateGauge.chargeNormal) +
      (isCrit ? HITFEEL_CONFIG.ultimateGauge.chargeCritBonus : 0);
    gauge = Math.min(HITFEEL_CONFIG.ultimateGauge.max, gauge + delta);
  }
  gauge = canon(gauge);

  // --- Stun: residual vs newly applied, chain cap 180ms. ---
  const stunCap = HITFEEL_CONFIG.overlapStunCapMs;
  const stunActive = nowMs < prev.stunUntilMs;
  const stunResidualMs = stunActive ? prev.stunUntilMs - nowMs : 0;
  let stunWindowStartMs = prev.stunWindowStartMs;
  let stunUntilMs = prev.stunUntilMs;
  let appliedStunMs = 0;
  let stunCapped = false;
  if (requestedStunMs > 0) {
    if (!stunActive) stunWindowStartMs = canon(nowMs);
    // Cap the request before adding so MAX_VALUE cannot overflow; any
    // request past the chain cap is capped by definition.
    const proposedEnd = Math.max(
      prev.stunUntilMs,
      nowMs + Math.min(requestedStunMs, stunCap),
    );
    stunUntilMs = Math.min(proposedEnd, stunWindowStartMs + stunCap);
    appliedStunMs = Math.max(0, stunUntilMs - Math.max(nowMs, prev.stunUntilMs));
    stunCapped =
      requestedStunMs > stunCap ||
      proposedEnd > stunWindowStartMs + stunCap;
  }
  const totalStunRemainingMs = Math.max(0, stunUntilMs - nowMs);

  // --- Hitstop: chain extension cap, residual vs extension. ---
  const hitstopCap = HITFEEL_CONFIG.overlapHitstopCapMs;
  const hitstopActive = nowMs < prev.hitstopUntilMs;
  const hitstopResidualMs = hitstopActive ? prev.hitstopUntilMs - nowMs : 0;
  const hitstopWindowStartMs = hitstopActive ? prev.hitstopWindowStartMs : canon(nowMs);
  const hitstopProposedEnd = Math.max(prev.hitstopUntilMs, nowMs + hitstop);
  const hitstopUntilMs = Math.min(hitstopProposedEnd, hitstopWindowStartMs + hitstopCap);
  const hitstopExtensionMs = Math.max(
    0,
    hitstopUntilMs - Math.max(nowMs, prev.hitstopUntilMs),
  );
  const hitstopCapped = hitstopProposedEnd > hitstopWindowStartMs + hitstopCap;

  const whiteFlashUntilMs = Math.max(
    prev.whiteFlashUntilMs,
    nowMs + HITFEEL_CONFIG.whiteFlashMs,
  );

  // --- Final finite/range audit before committing anything. ---
  const numericOutputs = [
    damage,
    gauge,
    appliedStunMs,
    stunResidualMs,
    totalStunRemainingMs,
    stunUntilMs,
    hitstopExtensionMs,
    hitstopResidualMs,
    hitstopUntilMs,
    whiteFlashUntilMs,
  ];
  if (
    numericOutputs.some((n) => !Number.isFinite(n)) ||
    gauge < 0 ||
    gauge > HITFEEL_CONFIG.ultimateGauge.max
  ) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'INTERNAL_NON_FINITE' });
  }

  if (chain.consumedEventIds.size >= HITFEEL_LIMITS.maxConsumedEventIdsPerChain) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'EVENT_REGISTRY_FULL' });
  }

  // --- Commit: consume predecessor + event exactly once, issue successor. ---
  // Defense in depth: revalidate the chain head immediately before commit.
  // If anything (reentrancy, trap side effect) advanced the head while this
  // call was validating/computing, this snapshot is stale and must not
  // issue a second successor with the same receipt.
  if (chain.headRevision !== prev.revision || chain.headReceiptId !== prev.stateReceiptId) {
    return Object.freeze({ ok: false, verified: false, applied: false, reason: 'STALE_STATE_SNAPSHOT' });
  }
  const revision = prev.revision + 1;
  const stateReceiptId = `${prev.chainId}:state:${revision}`;
  let resolvedEventId = eventId !== null ? eventId : `evt:${prev.chainId}:${revision}`;
  if (eventId === null && chain.consumedEventIds.has(resolvedEventId)) {
    // A caller pre-claimed the would-be derived id; derive a distinct one.
    let suffix = 2;
    while (chain.consumedEventIds.has(`${resolvedEventId}:auto${suffix}`)) suffix += 1;
    resolvedEventId = `${resolvedEventId}:auto${suffix}`;
  }
  const nextState = issueState({
    specId: SPEC_ID,
    moduleVersion: MODULE_VERSION,
    chainId: prev.chainId,
    revision,
    stateReceiptId,
    ultimateGauge: gauge,
    whiteFlashUntilMs: canon(whiteFlashUntilMs),
    stunUntilMs: canon(stunUntilMs),
    stunWindowStartMs: canon(stunWindowStartMs),
    hitstopUntilMs: canon(hitstopUntilMs),
    hitstopWindowStartMs: canon(hitstopWindowStartMs),
    lastEventMs: canon(nowMs),
  });
  issuedStates.delete(prev.stateReceiptId);
  chain.headReceiptId = stateReceiptId;
  chain.headRevision = revision;
  chain.consumedEventIds.add(resolvedEventId);
  chain.lastEventFingerprint = eventFingerprint;

  const receipt = Object.freeze({
    receiptId: stateReceiptId,
    eventId: resolvedEventId,
    chainId: prev.chainId,
    revision,
    previousRevision: prev.revision,
    previousStateReceiptId: prev.stateReceiptId,
    attackType,
    effectiveType,
    nowMs: canon(nowMs),
    ultimateGauge: gauge,
  });

  return Object.freeze({
    ok: true,
    verified: false,
    applied: false,
    candidate: true,
    effectiveType,
    damage,
    hitstopMs: hitstop,
    hitstopExtensionMs: canon(hitstopExtensionMs),
    hitstopResidualMs: canon(hitstopResidualMs),
    hitstopCapped,
    hitstopUntilMs: canon(hitstopUntilMs),
    hitstopWindowStartMs: canon(hitstopWindowStartMs),
    whiteFlashMs: HITFEEL_CONFIG.whiteFlashMs,
    whiteFlashUntilMs: canon(whiteFlashUntilMs),
    requestedStunMs: canon(requestedStunMs),
    appliedStunMs: canon(appliedStunMs),
    stunResidualMs: canon(stunResidualMs),
    totalStunRemainingMs: canon(totalStunRemainingMs),
    stunCapped,
    stunUntilMs: canon(stunUntilMs),
    stunWindowStartMs: canon(stunWindowStartMs),
    ultimateGauge: gauge,
    eventId: resolvedEventId,
    receiptId: stateReceiptId,
    receipt,
    state: nextState,
  });
}
