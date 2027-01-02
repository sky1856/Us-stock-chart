export const MODULE_ID = 'long_session_stability_guard_v1';
export const MODULE_VERSION = '1.1.0';
export const BLOCK_META = Object.freeze({ id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]) });

// Evidence floors: a caller budget may raise these, never lower them.
// A short or sparse observation can prove a problem, never stability.
export const MIN_DURATION_MS = 600000; // 10 minutes
export const MIN_SAMPLES = 5;
export const MAX_GAP_MS = 600000; // no blind interval longer than 10 minutes

const MAX = 512;
function bad(r) { return { ok: false, reason: r, verified: false, applied: false }; }
function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }
function safeKeys(o) { try { return Reflect.ownKeys(o); } catch { return null; } }
function get(o, k) {
  const d = Object.getOwnPropertyDescriptor(o, k);
  if (!d || !('value' in d)) throw 0;
  return d.value;
}
function snapArr(a) {
  if (!Array.isArray(a)) throw 0;
  const ks = safeKeys(a);
  if (!ks) throw 0;
  const len = get(a, 'length');
  if (!Number.isSafeInteger(len) || len < 0 || len > MAX) throw 0;
  for (const k of ks) {
    if (k === 'length') continue;
    if (typeof k !== 'string' || !/^(0|[1-9]\d*)$/.test(k) || +k >= len) throw 0;
  }
  const out = [];
  for (let i = 0; i < len; i++) {
    if (!Object.prototype.hasOwnProperty.call(a, i)) throw 0;
    out.push(get(a, String(i)));
  }
  return out;
}
function num(v, min, max) { return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max; }
function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
function round2(v) { return Math.round(v * 100) / 100; }
function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
function digest(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function evaluateLongSession(input) {
  try {
    if (!isObj(input)) return bad('input_invalid');
    const samples = snapArr(get(input, 'samples'));
    if (samples.length < 2) return bad('samples_insufficient');
    const budgetRaw = get(input, 'budget');
    const budget = isObj(budgetRaw) ? budgetRaw : {};
    const opt = (k) => {
      const d = Object.getOwnPropertyDescriptor(budget, k);
      if (!d) return undefined;
      if (!('value' in d)) throw 0;
      return d.value;
    };
    // Budget values are read once each and clamped to module bounds, so a
    // caller cannot widen its way to a stable verdict.
    const frameOpt = opt('frameP95MaxMs');
    const frameP95Max = num(frameOpt, 1, 1000) ? clamp(frameOpt, 1, 100) : 33;
    const memPctOpt = opt('memoryGrowthMaxPct');
    const memGrowthMax = num(memPctOpt, 0, 1000) ? clamp(memPctOpt, 0, 100) : 25;
    const memMbOpt = opt('memoryGrowthMaxMb');
    const memGrowthMaxMb = num(memMbOpt, 0, 100000) ? clamp(memMbOpt, 0, 4096) : 256;
    const resOpt = opt('resourceGrowthMax');
    const resGrowthMax = num(resOpt, 0, 100000) ? clamp(resOpt, 0, 10000) : 64;
    const durOpt = opt('minDurationMs');
    const minDurationMs = num(durOpt, 0, 1e12) ? Math.max(MIN_DURATION_MS, durOpt) : MIN_DURATION_MS;
    const sampOpt = opt('minSamples');
    const minSamples = Number.isSafeInteger(sampOpt) ? clamp(sampOpt, MIN_SAMPLES, MAX) : MIN_SAMPLES;
    const gapOpt = opt('maxGapMs');
    const maxGapLimitMs = num(gapOpt, 1, 1e12) ? Math.min(MAX_GAP_MS, gapOpt) : MAX_GAP_MS;

    const rows = [];
    let prevT = null;
    let maxGapMs = 0;
    for (const s of samples) {
      if (!isObj(s)) return bad('sample_invalid');
      const t = get(s, 'tMs'), f = get(s, 'frameMs'), m = get(s, 'memoryMb'), r = get(s, 'resources');
      if (!num(t, 0, 1e12) || (prevT !== null && t <= prevT) || !num(f, 0, 10000) || !num(m, 0, 1e6) || !Number.isSafeInteger(r) || r < 0 || r > 1e7) return bad('sample_invalid');
      if (prevT !== null) maxGapMs = Math.max(maxGapMs, t - prevT);
      prevT = t;
      rows.push({ t, f, m, r });
    }
    const durationMs = rows[rows.length - 1].t - rows[0].t;

    // Evidence quality: insufficient observation is its own verdict,
    // distinct from both stable and degraded.
    const evidenceIssues = [];
    if (durationMs < minDurationMs) evidenceIssues.push('observation_too_short');
    if (rows.length < minSamples) evidenceIssues.push('samples_too_few');
    if (maxGapMs > maxGapLimitMs) evidenceIssues.push('sample_gap_too_large');
    // A zero memory or frame reading is a dead sensor, not a measurement.
    // In particular a 0 MB baseline must never yield 0% growth.
    const baselineValid = rows.every((x) => x.m > 0);
    if (!baselineValid) evidenceIssues.push('baseline_invalid');
    if (rows.some((x) => x.f <= 0)) evidenceIssues.push('frame_measurement_invalid');

    // Baseline and retained memory are head/tail window medians, so one
    // high first sample or one post-GC last sample cannot hide a climb.
    // Peak is reported and judged separately from retained trend.
    const win = Math.max(1, Math.floor(rows.length / 4));
    const head = rows.slice(0, win);
    const tail = rows.slice(rows.length - win);
    const baselineMemoryMb = median(head.map((x) => x.m));
    const retainedMemoryMb = median(tail.map((x) => x.m));
    const peakMemoryMb = Math.max(...rows.map((x) => x.m));
    const baselineResources = median(head.map((x) => x.r));
    const retainedResources = median(tail.map((x) => x.r));
    const peakResources = Math.max(...rows.map((x) => x.r));

    let retainedGrowthPct = null, retainedGrowthMb = null, peakGrowthPct = null, slopeMbPerHour = null;
    if (baselineValid && baselineMemoryMb > 0) {
      retainedGrowthMb = retainedMemoryMb - baselineMemoryMb;
      retainedGrowthPct = (retainedGrowthMb / baselineMemoryMb) * 100;
      peakGrowthPct = ((peakMemoryMb - baselineMemoryMb) / baselineMemoryMb) * 100;
      // Least-squares memory trend over the whole window (MB/hour).
      const t0 = rows[0].t;
      const xs = rows.map((x) => (x.t - t0) / 3600000);
      const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
      const my = rows.reduce((a, x) => a + x.m, 0) / rows.length;
      let numSum = 0, denSum = 0;
      rows.forEach((x, i) => { numSum += (xs[i] - mx) * (x.m - my); denSum += (xs[i] - mx) ** 2; });
      slopeMbPerHour = denSum > 0 ? numSum / denSum : 0;
    }
    const resourceGrowth = retainedResources - baselineResources;

    const sortedFrames = rows.map((x) => x.f).sort((a, b) => a - b);
    const p95 = sortedFrames[Math.min(sortedFrames.length - 1, Math.ceil(sortedFrames.length * 0.95) - 1)];

    const issues = [];
    if (p95 > frameP95Max) issues.push('frame_p95_over_budget');
    if (retainedGrowthPct !== null && retainedGrowthPct > memGrowthMax) issues.push('memory_retained_growth_over_budget');
    if (retainedGrowthMb !== null && retainedGrowthMb > memGrowthMaxMb) issues.push('memory_retained_growth_mb_over_budget');
    // A spike that fully recovers is a peak problem, not a retained leak.
    if (peakGrowthPct !== null && peakGrowthPct > memGrowthMax && !(retainedGrowthPct > memGrowthMax)) issues.push('memory_peak_spike');
    // Trend gate: growth still inside the window budget but fast enough to
    // exceed it within an hour is not stable.
    if (slopeMbPerHour !== null && baselineMemoryMb > 0 && (slopeMbPerHour / baselineMemoryMb) * 100 > memGrowthMax && !(retainedGrowthPct > memGrowthMax)) issues.push('memory_trend_over_budget');
    if (resourceGrowth > resGrowthMax) issues.push('resource_growth_over_budget');
    else if (peakResources - baselineResources > resGrowthMax) issues.push('resource_peak_spike');

    let verdict, recoveryPlan;
    if (issues.length >= 2) { verdict = 'leak_suspected'; recoveryPlan = ['snapshot_evidence', 'dispose_optional_modules', 'recheck_readback']; }
    else if (issues.length === 1) { verdict = 'degraded'; recoveryPlan = ['snapshot_evidence', 'dispose_optional_modules', 'recheck_readback']; }
    else if (evidenceIssues.length > 0) { verdict = 'insufficient_evidence'; recoveryPlan = ['collect_longer_samples', 'recheck_readback']; }
    else { verdict = 'stable'; recoveryPlan = []; }

    const core = {
      samples: rows.length,
      durationMs,
      maxGapMs,
      frameP95Ms: p95,
      baselineMemoryMb: round2(baselineMemoryMb),
      retainedMemoryMb: round2(retainedMemoryMb),
      peakMemoryMb: round2(peakMemoryMb),
      lastMemoryMb: round2(rows[rows.length - 1].m),
      memoryGrowthPct: retainedGrowthPct === null ? null : round2(retainedGrowthPct),
      memoryGrowthMb: retainedGrowthMb === null ? null : round2(retainedGrowthMb),
      peakGrowthPct: peakGrowthPct === null ? null : round2(peakGrowthPct),
      memorySlopeMbPerHour: slopeMbPerHour === null ? null : round2(slopeMbPerHour),
      baselineResources,
      retainedResources,
      peakResources,
      resourceGrowth,
      verdict,
      issues,
      evidenceIssues,
    };
    return { ok: true, ...core, recoveryPlan, digest: digest(JSON.stringify(core)), verified: false, applied: false };
  } catch { return bad('hostile_input'); }
}
export default evaluateLongSession;
