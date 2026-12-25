// Dark Muse Engine v2.7.1 — performance benchmark / budget verification
// layer (v49 naming per DarkChoco integration spec). Per-module execution
// budget measurement plans (operation counts, memory estimates), hot-path
// detection, cache hit-rate simulation, mobile budget alerts (16.6ms
// frame, VRAM 96/128MB), and regression benchmark comparison against a
// previous version. Pure logic, no DOM, no Math.random, import 0: merging
// these files changes no game behavior until staged wiring. Every result
// is a plan/estimate; actual timing measurement stays with the caller on
// a real device, so estimates never masquerade as measured performance.
export const ENGINE_VERSION = '2.7.1';
export const MODULE_ID = 'dark_muse_benchmark';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const LIMITS = Object.freeze({
  modules: 512, samples: 8192, accesses: 65536, cacheCapacityMax: 100000,
  stringMax: 256, frameMsDefault: 16.6, warnRatio: 0.85,
  vramCapsMb: Object.freeze({ 'mobile-lite': 96, mobile: 128 }),
  opsPerMsDefault: 100000, regressionTolerancePctDefault: 5,
});

const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_./-]{0,255}$/;
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });
const round4 = (v) => Math.round(v * 10000) / 10000;

// Descriptor-only snapshot: throwing getters are never executed, sparse
// arrays / prototype keys / non-finite or huge numbers are rejected.
function snapshot(value, depth = 0, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return typeof value === 'string' && value.length > 4096 ? undefined : value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER ? value : undefined;
  }
  if (typeof value !== 'object' || depth > 32 || seen.has(value)) return undefined;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > LIMITS.accesses) return undefined;
      const out = [];
      for (let i = 0; i < value.length; i += 1) {
        const d = Object.getOwnPropertyDescriptor(value, String(i));
        if (!d || !('value' in d)) return undefined;
        const s = snapshot(d.value, depth + 1, seen);
        if (s === undefined && d.value !== undefined) return undefined;
        out.push(s);
      }
      return out;
    }
    const out = {};
    for (const key of Object.keys(value)) {
      if (BAD_KEYS.has(key)) return undefined;
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) return undefined;
      const s = snapshot(d.value, depth + 1, seen);
      if (s === undefined && d.value !== undefined) return undefined;
      out[key] = s;
    }
    return out;
  } catch {
    return undefined;
  }
}
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isId = (v) => typeof v === 'string' && ID_RE.test(v);
const isNonNeg = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= Number.MAX_SAFE_INTEGER;

// Per-module execution budget: estimate frame cost from operation counts
// (opsPerMs calibration supplied by the caller from real-device timing)
// or an explicit msPerCall, plus per-frame allocation estimate. Modules
// over their share or pushing the frame over budget are flagged; the
// estimate is labeled as such, never as a measurement.
export function planModuleBudget(input) {
  const s = snapshot(input);
  if (!isObj(s) || !Array.isArray(s.modules) || s.modules.length === 0 || s.modules.length > LIMITS.modules) {
    return fail('invalid-input');
  }
  const frameMs = s.frameMs === undefined ? LIMITS.frameMsDefault : s.frameMs;
  const opsPerMs = s.opsPerMs === undefined ? LIMITS.opsPerMsDefault : s.opsPerMs;
  if (!isNonNeg(frameMs) || frameMs === 0 || !isNonNeg(opsPerMs) || opsPerMs === 0) return fail('invalid-budget');
  const seen = new Set();
  const rows = [];
  let totalMs = 0;
  let totalBytes = 0;
  for (const m of s.modules) {
    if (!isObj(m) || !isId(m.id) || seen.has(m.id)) return fail('invalid-module');
    seen.add(m.id);
    const calls = m.callsPerFrame === undefined ? 1 : m.callsPerFrame;
    if (!isNonNeg(calls) || !Number.isSafeInteger(calls)) return fail('invalid-module');
    let msPerCall;
    if (m.msPerCall !== undefined) {
      if (!isNonNeg(m.msPerCall)) return fail('invalid-module');
      msPerCall = m.msPerCall;
    } else if (m.opsPerCall !== undefined) {
      if (!isNonNeg(m.opsPerCall)) return fail('invalid-module');
      msPerCall = m.opsPerCall / opsPerMs;
    } else return fail('invalid-module');
    const bytesPerCall = m.bytesPerCall === undefined ? 0 : m.bytesPerCall;
    if (!isNonNeg(bytesPerCall) || !Number.isSafeInteger(bytesPerCall)) return fail('invalid-module');
    const frameCostMs = msPerCall * calls;
    const frameBytes = bytesPerCall * calls;
    if (!Number.isSafeInteger(frameBytes)) return fail('budget-overflow');
    totalMs += frameCostMs;
    totalBytes += frameBytes;
    if (!Number.isSafeInteger(totalBytes)) return fail('budget-overflow');
    rows.push(Object.freeze({
      id: m.id, callsPerFrame: calls, msPerCall: round4(msPerCall),
      frameCostMs: round4(frameCostMs), frameBytes,
      sharePct: 0, // filled below once the total is known
    }));
  }
  const withShare = rows.map((r) => Object.freeze({
    ...r, sharePct: totalMs > 0 ? round4((r.frameCostMs / totalMs) * 100) : 0,
  })).sort((a, b) => b.frameCostMs - a.frameCostMs || (a.id < b.id ? -1 : 1));
  const overBudget = totalMs > frameMs;
  return ok({
    estimate: true, frameMs, totalMs: round4(totalMs),
    headroomMs: round4(frameMs - totalMs), totalBytesPerFrame: totalBytes,
    overBudget, level: overBudget ? 'over' : (totalMs > frameMs * LIMITS.warnRatio ? 'warn' : 'ok'),
    modules: Object.freeze(withShare),
  });
}

// Hot-path detection: rank sampled modules by total time, report the
// smallest set covering paretoPct of the total (default 80%) plus any
// module individually above hotSharePct (default 10%).
export function detectHotPaths(input) {
  const s = snapshot(input);
  if (!isObj(s) || !Array.isArray(s.samples) || s.samples.length === 0 || s.samples.length > LIMITS.samples) {
    return fail('invalid-input');
  }
  const paretoPct = s.paretoPct === undefined ? 80 : s.paretoPct;
  const hotSharePct = s.hotSharePct === undefined ? 10 : s.hotSharePct;
  if (!isNonNeg(paretoPct) || paretoPct > 100 || !isNonNeg(hotSharePct) || hotSharePct > 100) return fail('invalid-threshold');
  const byId = new Map();
  for (const sample of s.samples) {
    if (!isObj(sample) || !isId(sample.id) || !isNonNeg(sample.totalMs)) return fail('invalid-sample');
    const calls = sample.calls === undefined ? 1 : sample.calls;
    if (!isNonNeg(calls) || !Number.isSafeInteger(calls)) return fail('invalid-sample');
    const prev = byId.get(sample.id) || { id: sample.id, totalMs: 0, calls: 0 };
    prev.totalMs += sample.totalMs;
    prev.calls += calls;
    if (!Number.isSafeInteger(prev.calls)) return fail('budget-overflow');
    byId.set(sample.id, prev);
  }
  const rows = [...byId.values()].sort((a, b) => b.totalMs - a.totalMs || (a.id < b.id ? -1 : 1));
  const grand = rows.reduce((sum, r) => sum + r.totalMs, 0);
  if (grand === 0) return ok({ grandTotalMs: 0, hotPaths: Object.freeze([]), paretoSet: Object.freeze([]) });
  let cumulative = 0;
  const paretoSet = [];
  const hotPaths = [];
  for (const r of rows) {
    const sharePct = (r.totalMs / grand) * 100;
    if (cumulative < paretoPct) paretoSet.push(r.id);
    cumulative += sharePct;
    if (sharePct >= hotSharePct) {
      hotPaths.push(Object.freeze({
        id: r.id, totalMs: round4(r.totalMs), calls: r.calls,
        msPerCall: r.calls > 0 ? round4(r.totalMs / r.calls) : 0,
        sharePct: round4(sharePct),
      }));
    }
  }
  return ok({
    grandTotalMs: round4(grand), paretoPct,
    paretoSet: Object.freeze(paretoSet), hotPaths: Object.freeze(hotPaths),
  });
}

// Cache hit-rate simulation: deterministic LRU replay of an access trace.
// Reports hits/misses/evictions and the hit rate; capacity 0 means every
// access misses. Keys are ids only, never payloads.
export function simulateCache(input) {
  const s = snapshot(input);
  if (!isObj(s) || !Array.isArray(s.accesses) || s.accesses.length > LIMITS.accesses) return fail('invalid-input');
  const capacity = s.capacity;
  if (!Number.isSafeInteger(capacity) || capacity < 0 || capacity > LIMITS.cacheCapacityMax) return fail('invalid-capacity');
  const cache = new Map(); // insertion order = LRU order
  let hits = 0;
  let misses = 0;
  let evictions = 0;
  for (const key of s.accesses) {
    if (!isId(key)) return fail('invalid-access');
    if (cache.has(key)) {
      hits += 1;
      cache.delete(key);
      cache.set(key, true);
    } else {
      misses += 1;
      if (capacity > 0) {
        if (cache.size >= capacity) {
          cache.delete(cache.keys().next().value);
          evictions += 1;
        }
        cache.set(key, true);
      }
    }
  }
  const total = hits + misses;
  return ok({
    capacity, accesses: total, hits, misses, evictions,
    hitRatePct: total > 0 ? round4((hits / total) * 100) : 0,
    resident: cache.size,
  });
}

// Mobile budget alert: frame time against 16.6ms and VRAM against the
// tier cap (mobile-lite 96MB, mobile 128MB). Warn above 85% of either
// budget, over above 100%. Unknown tiers fail closed.
export function checkMobileBudget(input) {
  const s = snapshot(input);
  if (!isObj(s) || !isNonNeg(s.frameMs) || !isNonNeg(s.vramMb)) return fail('invalid-input');
  const tier = s.tier === undefined ? 'mobile-lite' : s.tier;
  const vramCapMb = LIMITS.vramCapsMb[tier];
  if (vramCapMb === undefined) return fail('unknown-tier');
  const frameCapMs = s.frameCapMs === undefined ? LIMITS.frameMsDefault : s.frameCapMs;
  if (!isNonNeg(frameCapMs) || frameCapMs === 0) return fail('invalid-budget');
  const frameRatio = s.frameMs / frameCapMs;
  const vramRatio = s.vramMb / vramCapMb;
  const worst = Math.max(frameRatio, vramRatio);
  const level = worst > 1 ? 'over' : (worst > LIMITS.warnRatio ? 'warn' : 'ok');
  const alerts = [];
  if (frameRatio > 1) alerts.push('frame-over');
  else if (frameRatio > LIMITS.warnRatio) alerts.push('frame-warn');
  if (vramRatio > 1) alerts.push('vram-over');
  else if (vramRatio > LIMITS.warnRatio) alerts.push('vram-warn');
  return ok({
    tier, level, alerts: Object.freeze(alerts),
    frameMs: s.frameMs, frameCapMs, frameRatioPct: round4(frameRatio * 100),
    vramMb: s.vramMb, vramCapMb, vramRatioPct: round4(vramRatio * 100),
    fpsEstimate: s.frameMs > 0 ? round4(1000 / s.frameMs) : null,
  });
}

// Regression benchmark comparison: current vs baseline per module.
// A module slower by more than tolerancePct is a regression; faster by
// more than the tolerance is an improvement; modules present on only one
// side are listed, never silently dropped. A zero baseline with a
// positive current value is a regression (new cost), not a divide-by-zero.
export function compareBenchmarks(input) {
  const s = snapshot(input);
  if (!isObj(s) || !Array.isArray(s.baseline) || !Array.isArray(s.current)
    || s.baseline.length > LIMITS.modules || s.current.length > LIMITS.modules) return fail('invalid-input');
  const tolerancePct = s.tolerancePct === undefined ? LIMITS.regressionTolerancePctDefault : s.tolerancePct;
  if (!isNonNeg(tolerancePct) || tolerancePct > 1000) return fail('invalid-threshold');
  const required = new Set();
  if (s.requiredIds !== undefined) {
    if (!Array.isArray(s.requiredIds) || s.requiredIds.length > LIMITS.modules) return fail('invalid-required');
    for (const id of s.requiredIds) {
      if (!isId(id) || required.has(id)) return fail('invalid-required');
      required.add(id);
    }
  }
  const read = (list, collectRequired) => {
    const map = new Map();
    for (const row of list) {
      if (!isObj(row) || !isId(row.id) || !isNonNeg(row.ms) || map.has(row.id)) return null;
      if (row.required !== undefined && typeof row.required !== 'boolean') return null;
      if (collectRequired && row.required) required.add(row.id);
      map.set(row.id, row.ms);
    }
    return map;
  };
  const base = read(s.baseline, true);
  const cur = read(s.current, false);
  if (!base || !cur) return fail('invalid-benchmark');
  const regressions = [];
  const improvements = [];
  const unchanged = [];
  const added = [];
  const removed = [];
  for (const [id, curMs] of cur) {
    if (!base.has(id)) { added.push(id); continue; }
    const baseMs = base.get(id);
    const deltaPct = baseMs > 0 ? ((curMs - baseMs) / baseMs) * 100 : (curMs > 0 ? Infinity : 0);
    const row = Object.freeze({
      id, baselineMs: baseMs, currentMs: curMs,
      deltaPct: deltaPct === Infinity ? null : round4(deltaPct),
      newCost: baseMs === 0 && curMs > 0,
    });
    if (deltaPct > tolerancePct) regressions.push(row);
    else if (deltaPct < -tolerancePct) improvements.push(row);
    else unchanged.push(id);
  }
  for (const id of base.keys()) if (!cur.has(id)) removed.push(id);
  // DOT 7917760685: a required benchmark missing from current is a
  // measurement gap / hold, never a silent pass (baseline render 18ms,
  // current [] must not read as hasRegression:false normal).
  const missingRequired = [...required].filter((id) => !cur.has(id)).sort();
  // Compare only under identical conditions when conditions are given:
  // device, scene and quality must all match, else hold.
  const condKeys = ['device', 'scene', 'quality'];
  const conditionMismatches = [];
  let comparable = true;
  if (s.baselineConditions !== undefined || s.currentConditions !== undefined) {
    if (!isObj(s.baselineConditions) || !isObj(s.currentConditions)) return fail('invalid-conditions');
    for (const key of condKeys) {
      const b = s.baselineConditions[key];
      const c = s.currentConditions[key];
      if (!isId(b) || !isId(c)) return fail('invalid-conditions');
      if (b !== c) conditionMismatches.push(key);
    }
    comparable = conditionMismatches.length === 0;
  }
  const byDelta = (a, b) => (b.deltaPct ?? Infinity) - (a.deltaPct ?? Infinity) || (a.id < b.id ? -1 : 1);
  regressions.sort(byDelta);
  improvements.sort((a, b) => a.deltaPct - b.deltaPct || (a.id < b.id ? -1 : 1));
  const verdict = (missingRequired.length > 0 || !comparable) ? 'hold'
    : (regressions.length > 0 ? 'regression' : 'pass');
  return ok({
    tolerancePct, verdict, comparable,
    conditionMismatches: Object.freeze(conditionMismatches),
    missingRequired: Object.freeze(missingRequired),
    measurementGap: missingRequired.length > 0,
    hasRegression: regressions.length > 0,
    regressions: Object.freeze(regressions),
    improvements: Object.freeze(improvements),
    unchanged: Object.freeze(unchanged.sort()),
    added: Object.freeze(added.sort()),
    removed: Object.freeze(removed.sort()),
  });
}

// Benchmark run plan: how many warmup + measured iterations fit a time
// budget at an estimated per-iteration cost, with a minimum sample floor.
// If even the floor does not fit, the plan says so instead of shrinking
// silently below statistical usefulness.
export function planBenchmarkRun(input) {
  const s = snapshot(input);
  if (!isObj(s) || !isNonNeg(s.msPerIteration) || s.msPerIteration === 0
    || !isNonNeg(s.timeBudgetMs) || s.timeBudgetMs === 0) return fail('invalid-input');
  const warmup = s.warmupIterations === undefined ? 10 : s.warmupIterations;
  const minSamples = s.minSamples === undefined ? 30 : s.minSamples;
  if (!Number.isSafeInteger(warmup) || warmup < 0 || !Number.isSafeInteger(minSamples) || minSamples < 1) {
    return fail('invalid-plan');
  }
  const affordable = Math.floor(s.timeBudgetMs / s.msPerIteration);
  const measured = affordable - warmup;
  if (measured < minSamples) {
    return ok({
      fits: false, warmupIterations: warmup, measuredIterations: Math.max(0, measured),
      minSamples, neededMs: round4((warmup + minSamples) * s.msPerIteration),
      timeBudgetMs: s.timeBudgetMs,
    });
  }
  return ok({
    fits: true, warmupIterations: warmup, measuredIterations: measured,
    minSamples, estimatedMs: round4(affordable * s.msPerIteration),
    timeBudgetMs: s.timeBudgetMs,
  });
}
