// Dark Muse Engine v1.3.0 — sound, haptics & hit-feel layer (v49 naming
// per DarkChoco integration spec, PR #1 comment 7915776003).
// Pure deterministic planning/validation for sensory feedback: hitstop and
// screen-shake decay curves (planning/budget only — execution stays with
// the DarkChoco v4.9.12 hitstop), sound-bus mixing, voice allocation,
// distance attenuation, haptic pattern budgets, per-grade feedback combos,
// and accessibility fallbacks (mute / vibration off / reduced motion).
// No DOM, no WebAudio, no navigator.vibrate, no Math.random. This layer
// plans and validates; the game executes. Numbers are test hypotheses
// until integrated and verified on a real device.
export const ENGINE_VERSION = '1.3.0';
export const MODULE_ID = 'dark_muse_feedback';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const LIMITS = Object.freeze({
  hitstopMaxMs: 180, hitstopPerSecondMaxMs: 360,
  shakeMaxPx: 24, shakeMaxMs: 600,
  voicesMobile: 24, voicesDesktop: 48,
  hapticWindowMs: 1000, hapticWindowBudgetMs: 400, hapticSegmentMaxMs: 200,
  events: 512, patternSegments: 16, buses: 8,
});
const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const finite = v => typeof v === 'number' && Number.isFinite(v);
const inRange = (v, lo, hi) => finite(v) && v >= lo && v <= hi;
const round4 = v => Math.round(v * 10000) / 10000;

function snapshot(value, depth = 0, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'object' || depth > 32 || seen.has(value)) return undefined;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > LIMITS.events) return undefined;
      const out = [];
      for (let i = 0; i < value.length; i++) {
        const d = Object.getOwnPropertyDescriptor(value, String(i));
        if (!d || !('value' in d)) return undefined;
        const v = snapshot(d.value, depth + 1, seen);
        if (v === undefined && d.value !== undefined) return undefined;
        out.push(v);
      }
      return Object.freeze(out);
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return undefined;
    const out = {};
    for (const key of Object.keys(value)) {
      if (BAD_KEYS.has(key)) return undefined;
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) return undefined;
      const v = snapshot(d.value, depth + 1, seen);
      if (v === undefined && d.value !== undefined) return undefined;
      out[key] = v;
    }
    return Object.freeze(out);
  } finally { seen.delete(value); }
}
const snapObj = v => {
  const s = snapshot(v);
  return (s && typeof s === 'object' && !Array.isArray(s)) ? s : undefined;
};
// Deterministic hash noise in [-1, 1]; same seed+index -> same value.
function hashNoise(seed, index) {
  let h = (seed | 0) ^ Math.imul(index + 1, 0x9E3779B1);
  h = Math.imul(h ^ (h >>> 15), 0x85EBCA6B);
  h ^= h >>> 13;
  return ((h >>> 0) / 0xFFFFFFFF) * 2 - 1;
}

/* ---------------- hit grades & combo table ---------------- */
export const HIT_GRADES = Object.freeze(['graze', 'light', 'heavy', 'critical', 'kill', 'boss_kill']);
export const GRADE_FEEDBACK = Object.freeze({
  graze: Object.freeze({ hitstopMs: 0, shakePx: 0, shakeMs: 0, soundBus: 'sfx', soundGainDb: -14, hapticMs: 0, flash: 'none' }),
  light: Object.freeze({ hitstopMs: 35, shakePx: 2, shakeMs: 120, soundBus: 'sfx', soundGainDb: -8, hapticMs: 12, flash: 'small' }),
  heavy: Object.freeze({ hitstopMs: 70, shakePx: 6, shakeMs: 220, soundBus: 'sfx', soundGainDb: -4, hapticMs: 30, flash: 'medium' }),
  critical: Object.freeze({ hitstopMs: 110, shakePx: 10, shakeMs: 320, soundBus: 'sfx', soundGainDb: -2, hapticMs: 55, flash: 'large' }),
  kill: Object.freeze({ hitstopMs: 90, shakePx: 8, shakeMs: 280, soundBus: 'sfx', soundGainDb: -3, hapticMs: 45, flash: 'medium' }),
  boss_kill: Object.freeze({ hitstopMs: 180, shakePx: 18, shakeMs: 550, soundBus: 'voice', soundGainDb: 0, hapticMs: 120, flash: 'large' }),
});

/* ---------------- accessibility prefs ---------------- */
export function validateFeedbackPrefs(input) {
  const p = snapObj(input);
  if (!p) return fail('prefs-shape');
  const bool = (v, dflt) => v === undefined ? dflt : (typeof v === 'boolean' ? v : undefined);
  const muted = bool(p.muted, false), haptics = bool(p.haptics, true);
  const reducedMotion = bool(p.reducedMotion, false), monoAudio = bool(p.monoAudio, false);
  if ([muted, haptics, reducedMotion, monoAudio].includes(undefined)) return fail('prefs-shape');
  const intensity = p.intensity === undefined ? 1 : p.intensity;
  if (!inRange(intensity, 0, 1)) return fail('intensity-shape');
  return ok({ prefs: Object.freeze({ muted, haptics, reducedMotion, monoAudio, intensity }) });
}

/* ---------------- hitstop planning ---------------- */
// Plans duration + timescale recovery curve. Execution (freezing the sim)
// belongs to DarkChoco; this only budgets so hitstop cannot chain-freeze.
export function planHitstop(input) {
  const p = snapObj(input);
  if (!p || !HIT_GRADES.includes(p.grade)) return fail('grade-shape');
  const prefs = validateFeedbackPrefs(p.prefs ?? {});
  if (!prefs.ok) return prefs;
  const recentMs = p.recentHitstopMs === undefined ? 0 : p.recentHitstopMs;
  if (!inRange(recentMs, 0, 100000)) return fail('recent-shape');
  const combo = p.combo === undefined ? 0 : p.combo;
  if (!Number.isInteger(combo) || combo < 0 || combo > 999) return fail('combo-shape');
  let ms = GRADE_FEEDBACK[p.grade].hitstopMs;
  ms = Math.round(ms * (1 + Math.min(combo, 20) * 0.01)); // combo adds at most +20%
  if (prefs.prefs.reducedMotion) ms = Math.round(ms * 0.4);
  ms = Math.min(ms, LIMITS.hitstopMaxMs);
  const budgetLeft = Math.max(0, LIMITS.hitstopPerSecondMaxMs - recentMs);
  const granted = Math.min(ms, budgetLeft);
  // Timescale curve: 0.05 during stop, easing back to 1 over recovery.
  const recoveryMs = Math.round(granted * 1.5);
  const samples = granted === 0 ? Object.freeze([])
    : Object.freeze([0, 0.5, 1].map(t => Object.freeze({
        atMs: Math.round(granted * t), timescale: 0.05,
      })).concat([0.25, 0.5, 0.75, 1].map(t => Object.freeze({
        atMs: granted + Math.round(recoveryMs * t),
        timescale: round4(0.05 + 0.95 * t * t),
      }))));
  return ok({
    grade: p.grade, requestedMs: ms, grantedMs: granted,
    trimmedByBudget: granted < ms, recoveryMs, samples,
  });
}

/* ---------------- screen shake planning ---------------- */
export function planScreenShake(input) {
  const p = snapObj(input);
  if (!p) return fail('shake-shape');
  const prefs = validateFeedbackPrefs(p.prefs ?? {});
  if (!prefs.ok) return prefs;
  const magnitude = p.magnitudePx === undefined
    ? (HIT_GRADES.includes(p.grade) ? GRADE_FEEDBACK[p.grade].shakePx : undefined)
    : p.magnitudePx;
  const duration = p.durationMs === undefined
    ? (HIT_GRADES.includes(p.grade) ? GRADE_FEEDBACK[p.grade].shakeMs : undefined)
    : p.durationMs;
  if (!inRange(magnitude, 0, 1000) || !inRange(duration, 0, 10000)) return fail('shake-shape');
  const seed = p.seed === undefined ? 1 : p.seed;
  if (!Number.isInteger(seed)) return fail('seed-shape');
  const steps = p.steps === undefined ? 12 : p.steps;
  if (!Number.isInteger(steps) || steps < 2 || steps > 120) return fail('steps-shape');
  let mag = Math.min(magnitude, LIMITS.shakeMaxPx) * prefs.prefs.intensity;
  let dur = Math.min(duration, LIMITS.shakeMaxMs);
  if (prefs.prefs.reducedMotion) { mag = 0; dur = 0; }
  const samples = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const envelope = Math.exp(-3 * t) * (1 - t); // smooth decay to exactly 0
    samples.push(Object.freeze({
      atMs: Math.round(dur * t),
      x: round4(mag * envelope * hashNoise(seed, i * 2)),
      y: round4(mag * envelope * hashNoise(seed, i * 2 + 1)),
    }));
  }
  return ok({
    magnitudePx: round4(mag), durationMs: dur,
    capped: magnitude > LIMITS.shakeMaxPx || duration > LIMITS.shakeMaxMs,
    samples: Object.freeze(samples),
  });
}

/* ---------------- sound buses ---------------- */
export const SOUND_BUSES = Object.freeze(['master', 'music', 'sfx', 'ui', 'voice', 'ambience']);
export const dbToLinear = db => finite(db) ? Math.pow(10, db / 20) : undefined;
export function planSoundBusMix(input) {
  const p = snapObj(input);
  if (!p || !p.buses || typeof p.buses !== 'object' || Array.isArray(p.buses)) return fail('bus-shape');
  const prefs = validateFeedbackPrefs(p.prefs ?? {});
  if (!prefs.ok) return prefs;
  const names = Object.keys(p.buses);
  if (names.length === 0 || names.length > LIMITS.buses) return fail('bus-shape');
  const duckDb = p.duckMusicDb === undefined ? -6 : p.duckMusicDb;
  if (!inRange(duckDb, -24, 0)) return fail('duck-shape');
  const voiceActive = p.voiceActive === true;
  const gains = {};
  let peakSum = 0;
  for (const name of names) {
    if (!SOUND_BUSES.includes(name)) return fail('bus-unknown');
    const db = p.buses[name];
    if (!inRange(db, -60, 6)) return fail('gain-shape');
    let effectiveDb = db;
    if (voiceActive && name === 'music') effectiveDb = Math.max(-60, db + duckDb);
    const linear = prefs.prefs.muted ? 0 : round4(dbToLinear(effectiveDb));
    gains[name] = Object.freeze({ db: effectiveDb, linear });
    if (name !== 'master') peakSum += linear;
  }
  const master = gains.master ? gains.master.linear : 1;
  const peak = round4(peakSum * master);
  return ok({
    gains: Object.freeze(gains), ducked: voiceActive && 'music' in gains,
    muted: prefs.prefs.muted, estimatedPeak: peak,
    // Limiter advice: scale factor that keeps the summed peak at <= 0.95.
    limiterScale: peak > 0.95 ? round4(0.95 / peak) : 1,
  });
}

/* ---------------- voice allocation ---------------- */
export function planVoiceAllocation(input) {
  const p = snapObj(input);
  if (!p || !Array.isArray(p.requests)) return fail('voice-shape');
  const mobile = p.mobile === true;
  const maxVoices = p.maxVoices === undefined
    ? (mobile ? LIMITS.voicesMobile : LIMITS.voicesDesktop) : p.maxVoices;
  if (!Number.isInteger(maxVoices) || maxVoices < 1 || maxVoices > 256) return fail('voice-shape');
  const seen = new Set();
  const reqs = [];
  for (const r of p.requests) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) return fail('voice-shape');
    if (typeof r.id !== 'string' || r.id.length === 0 || r.id.length > 128) return fail('voice-shape');
    if (seen.has(r.id)) return fail('voice-duplicate');
    seen.add(r.id);
    if (!SOUND_BUSES.includes(r.bus) || r.bus === 'master') return fail('bus-unknown');
    if (!inRange(r.priority, 0, 100)) return fail('priority-shape');
    const ageMs = r.ageMs === undefined ? 0 : r.ageMs;
    if (!inRange(ageMs, 0, 3600000)) return fail('age-shape');
    reqs.push({ id: r.id, bus: r.bus, priority: r.priority, ageMs });
  }
  // Highest priority wins; ties go to the newest request (fresh hit > tail).
  const sorted = [...reqs].sort((a, b) =>
    b.priority - a.priority || a.ageMs - b.ageMs || (a.id < b.id ? -1 : 1));
  const accepted = sorted.slice(0, maxVoices);
  const stolen = sorted.slice(maxVoices);
  return ok({
    maxVoices,
    accepted: Object.freeze(accepted.map(r => r.id)),
    stolen: Object.freeze(stolen.map(r => r.id)),
    perBus: Object.freeze(Object.fromEntries(SOUND_BUSES.slice(1).map(bus =>
      [bus, accepted.filter(r => r.bus === bus).length]))),
  });
}

/* ---------------- distance attenuation & pan ---------------- */
export function planDistanceAttenuation(input) {
  const p = snapObj(input);
  if (!p) return fail('distance-shape');
  const prefs = validateFeedbackPrefs(p.prefs ?? {});
  if (!prefs.ok) return prefs;
  const { distance, refDistance = 1, maxDistance = 40, model = 'inverse', angleDeg = 0 } = p;
  if (!inRange(distance, 0, 100000) || !inRange(refDistance, 0.01, 1000)
      || !inRange(maxDistance, refDistance, 100000)) return fail('distance-shape');
  if (!['inverse', 'linear', 'exponential'].includes(model)) return fail('model-shape');
  if (!inRange(angleDeg, -180, 180)) return fail('angle-shape');
  let gain;
  if (distance <= refDistance) gain = 1;
  else if (distance >= maxDistance) gain = 0;
  else if (model === 'inverse') gain = refDistance / distance;
  else if (model === 'linear') gain = 1 - (distance - refDistance) / (maxDistance - refDistance);
  else gain = Math.pow(refDistance / distance, 2);
  const pan = prefs.prefs.monoAudio ? 0 : round4(Math.sin(angleDeg * Math.PI / 180));
  return ok({
    gain: prefs.prefs.muted ? 0 : round4(clamp(gain, 0, 1)),
    pan, audible: gain > 0.001 && !prefs.prefs.muted,
  });
}

/* ---------------- haptics budget ---------------- */
export function planHaptics(input) {
  const p = snapObj(input);
  if (!p) return fail('haptic-shape');
  const prefs = validateFeedbackPrefs(p.prefs ?? {});
  if (!prefs.ok) return prefs;
  let pattern = p.pattern;
  if (pattern === undefined && HIT_GRADES.includes(p.grade)) {
    const ms = GRADE_FEEDBACK[p.grade].hapticMs;
    pattern = ms === 0 ? [] : [ms];
  }
  if (!Array.isArray(pattern) || pattern.length > LIMITS.patternSegments) return fail('haptic-shape');
  for (const seg of pattern) {
    if (!Number.isInteger(seg) || seg < 0 || seg > LIMITS.hapticSegmentMaxMs) return fail('haptic-shape');
  }
  const recentMs = p.recentHapticMs === undefined ? 0 : p.recentHapticMs;
  if (!inRange(recentMs, 0, 100000)) return fail('recent-shape');
  // Vibration segments sit at even indices (vibrate, pause, vibrate, ...).
  const vibrateTotal = pattern.reduce((s, seg, i) => s + (i % 2 === 0 ? seg : 0), 0);
  const scaled = pattern.map((seg, i) => i % 2 === 0
    ? Math.round(seg * prefs.prefs.intensity) : seg);
  const scaledTotal = scaled.reduce((s, seg, i) => s + (i % 2 === 0 ? seg : 0), 0);
  const budgetLeft = Math.max(0, LIMITS.hapticWindowBudgetMs - recentMs);
  const enabled = prefs.prefs.haptics && prefs.prefs.intensity > 0;
  const granted = enabled && scaledTotal <= budgetLeft;
  return ok({
    enabled, granted,
    pattern: granted ? Object.freeze(scaled) : Object.freeze([]),
    requestedMs: vibrateTotal, grantedMs: granted ? scaledTotal : 0,
    // When vibration is off or over budget, the visual flash must carry it.
    visualFallback: !granted && vibrateTotal > 0,
  });
}

/* ---------------- combined per-grade feedback ---------------- */
export function planGradeFeedback(input) {
  const p = snapObj(input);
  if (!p || !HIT_GRADES.includes(p.grade)) return fail('grade-shape');
  const prefs = validateFeedbackPrefs(p.prefs ?? {});
  if (!prefs.ok) return prefs;
  const base = GRADE_FEEDBACK[p.grade];
  const hitstop = planHitstop({ grade: p.grade, prefs: p.prefs ?? {}, recentHitstopMs: p.recentHitstopMs ?? 0, combo: p.combo ?? 0 });
  const shake = planScreenShake({ grade: p.grade, prefs: p.prefs ?? {}, seed: p.seed ?? 1 });
  const haptics = planHaptics({ grade: p.grade, prefs: p.prefs ?? {}, recentHapticMs: p.recentHapticMs ?? 0 });
  if (!hitstop.ok) return hitstop;
  if (!shake.ok) return shake;
  if (!haptics.ok) return haptics;
  const sound = prefs.prefs.muted
    ? Object.freeze({ bus: base.soundBus, gainDb: base.soundGainDb, linear: 0, muted: true })
    : Object.freeze({ bus: base.soundBus, gainDb: base.soundGainDb, linear: round4(dbToLinear(base.soundGainDb)), muted: false });
  // Accessibility: flash size is capped at the grade's base level and is
  // never promoted when sound/haptics/motion are off (photosensitivity).
  // Disabled channels are compensated by a fixed outline+icon+text cue.
  const disabledChannels = [];
  if (prefs.prefs.muted && base.soundGainDb > -14) disabledChannels.push('sound');
  if (haptics.visualFallback) disabledChannels.push('haptics');
  if (prefs.prefs.reducedMotion && base.shakePx > 0) disabledChannels.push('motion');
  const visualFallback = disabledChannels.length > 0;
  return ok({
    grade: p.grade, hitstop, shake, haptics, sound,
    flash: base.flash,
    visualFallback,
    cue: visualFallback
      ? Object.freeze({ type: 'outline-icon-text', flashCapped: true, channels: Object.freeze(disabledChannels) })
      : Object.freeze({ type: 'none', flashCapped: true, channels: Object.freeze([]) }),
  });
}

/* ---------------- aggregate feedback budget ---------------- */
export function planFeedbackBudget(input) {
  const p = snapObj(input);
  if (!p || !Array.isArray(p.events) || p.events.length > LIMITS.events) return fail('events-shape');
  let hitstopMs = 0, hapticMs = 0, shakePeakPx = 0;
  const byGrade = {};
  for (const e of p.events) {
    if (!e || typeof e !== 'object' || !HIT_GRADES.includes(e.grade)) return fail('grade-shape');
    const g = GRADE_FEEDBACK[e.grade];
    hitstopMs += g.hitstopMs;
    hapticMs += g.hapticMs;
    shakePeakPx = Math.max(shakePeakPx, g.shakePx);
    byGrade[e.grade] = (byGrade[e.grade] ?? 0) + 1;
  }
  return ok({
    eventCount: p.events.length, byGrade: Object.freeze(byGrade),
    hitstopMs, hapticMs, shakePeakPx,
    hitstopOverBudget: hitstopMs > LIMITS.hitstopPerSecondMaxMs,
    hapticOverBudget: hapticMs > LIMITS.hapticWindowBudgetMs,
    // Suggested global intensity scale that brings both under budget.
    suggestedIntensity: round4(Math.min(1,
      hitstopMs > 0 ? LIMITS.hitstopPerSecondMaxMs / hitstopMs : 1,
      hapticMs > 0 ? LIMITS.hapticWindowBudgetMs / hapticMs : 1)),
  });
}
