import assert from 'node:assert/strict';
import { evaluateLongSession, MODULE_VERSION } from '../modules/long_session_stability_guard_v1.js';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
// Realistic long session: 61 samples, one per minute over an hour.
const series = (memFn, over = {}) => ({
  samples: Array.from({ length: 61 }, (_, i) => ({
    tMs: i * 60000, frameMs: 16, memoryMb: memFn(i), resources: 10,
  })),
  budget: { frameP95MaxMs: 33, memoryGrowthMaxPct: 25, resourceGrowthMax: 64 },
  ...over,
});
const base = (over = {}) => series((i) => 100 + i * 0.08, over); // 100 -> ~104.8 MB

t('version', () => assert.equal(MODULE_VERSION, '1.1.0'));
t('stable long session', () => { const r = evaluateLongSession(base()); assert.equal(r.ok, true); assert.equal(r.verdict, 'stable'); assert.equal(r.verified, false); assert.equal(r.applied, false); });
// DOT counterexample 1: zero baseline must not read as 0% growth / stable.
t('zero baseline 0->1000MB/1hr not stable', () => {
  const r = evaluateLongSession({ samples: [{ tMs: 0, frameMs: 16, memoryMb: 0, resources: 0 }, { tMs: 3600000, frameMs: 16, memoryMb: 1000, resources: 0 }], budget: {} });
  assert.notEqual(r.verdict, 'stable'); assert.equal(r.memoryGrowthPct, null);
  assert.ok(r.evidenceIssues.includes('baseline_invalid'));
});
t('zero memory mid-series is dead sensor', () => {
  const r = evaluateLongSession(series((i) => (i === 30 ? 0 : 100)));
  assert.equal(r.verdict, 'insufficient_evidence'); assert.ok(r.evidenceIssues.includes('baseline_invalid'));
});
// DOT counterexample 2: 1ms / 2 samples can never prove stability.
t('1ms 2 samples insufficient', () => {
  const r = evaluateLongSession({ samples: [{ tMs: 0, frameMs: 16, memoryMb: 100, resources: 1 }, { tMs: 1, frameMs: 16, memoryMb: 100, resources: 1 }], budget: {} });
  assert.equal(r.verdict, 'insufficient_evidence');
  assert.ok(r.evidenceIssues.includes('observation_too_short'));
  assert.ok(r.evidenceIssues.includes('samples_too_few'));
});
t('2 samples over 1hr still insufficient (gap)', () => {
  const r = evaluateLongSession({ samples: [{ tMs: 0, frameMs: 16, memoryMb: 100, resources: 1 }, { tMs: 3600000, frameMs: 16, memoryMb: 100, resources: 1 }], budget: {} });
  assert.equal(r.verdict, 'insufficient_evidence');
  assert.ok(r.evidenceIssues.includes('sample_gap_too_large'));
});
t('clustered samples with blind middle insufficient', () => {
  const s = [0, 1000, 2000, 3598000, 3599000, 3600000].map((tMs) => ({ tMs, frameMs: 16, memoryMb: 100, resources: 1 }));
  const r = evaluateLongSession({ samples: s, budget: {} });
  assert.equal(r.verdict, 'insufficient_evidence');
  assert.ok(r.evidenceIssues.includes('sample_gap_too_large'));
});
t('many samples but only 60s insufficient', () => {
  const s = Array.from({ length: 61 }, (_, i) => ({ tMs: i * 1000, frameMs: 16, memoryMb: 100, resources: 1 }));
  assert.equal(evaluateLongSession({ samples: s, budget: {} }).verdict, 'insufficient_evidence');
});
t('budget cannot lower evidence floors', () => {
  const r = evaluateLongSession({ samples: [{ tMs: 0, frameMs: 16, memoryMb: 100, resources: 1 }, { tMs: 1, frameMs: 16, memoryMb: 100, resources: 1 }], budget: { minDurationMs: 0, minSamples: 2, maxGapMs: 1e12 } });
  assert.equal(r.verdict, 'insufficient_evidence');
});
t('budget cannot widen frame cap to stable', () => {
  const r = evaluateLongSession(series(() => 100, { samples: Array.from({ length: 61 }, (_, i) => ({ tMs: i * 60000, frameMs: 200, memoryMb: 100, resources: 1 })), budget: { frameP95MaxMs: 1000 } }));
  assert.equal(r.verdict, 'degraded'); assert.ok(r.issues.includes('frame_p95_over_budget'));
});
// Peak vs retained: spike that recovers is degraded peak, not leak, not stable.
t('peak spike then recover degraded not stable', () => {
  const r = evaluateLongSession(series((i) => (i === 30 ? 900 : 100)));
  assert.equal(r.verdict, 'degraded'); assert.ok(r.issues.includes('memory_peak_spike'));
  assert.equal(r.peakMemoryMb, 900); assert.ok(Math.abs(r.memoryGrowthPct) < 1);
});
t('retained climb is growth issue', () => {
  const r = evaluateLongSession(series((i) => 100 + i * 2)); // 100 -> 220
  assert.ok(r.issues.includes('memory_retained_growth_over_budget'));
  assert.notEqual(r.verdict, 'stable'); assert.ok(r.memorySlopeMbPerHour > 100);
});
t('post-GC last sample cannot hide retained climb', () => {
  const r = evaluateLongSession(series((i) => (i === 60 ? 100 : 100 + i * 2)));
  assert.ok(r.issues.includes('memory_retained_growth_over_budget'));
});
t('high first sample cannot hide retained climb', () => {
  const r = evaluateLongSession(series((i) => (i === 0 ? 220 : 100 + i * 2)));
  assert.ok(r.issues.includes('memory_retained_growth_over_budget'));
});
t('fast trend inside window budget not stable', () => {
  // 100 -> 124 MB in 30 minutes: +24% (< 25) but ~48%/hour trend.
  const s = Array.from({ length: 31 }, (_, i) => ({ tMs: i * 60000, frameMs: 16, memoryMb: 100 + i * 0.8, resources: 1 }));
  const r = evaluateLongSession({ samples: s, budget: {} });
  assert.notEqual(r.verdict, 'stable'); assert.ok(r.issues.includes('memory_trend_over_budget'));
});
t('huge absolute growth at low pct not stable', () => {
  const r = evaluateLongSession(series((i) => 10000 + i * 6)); // +360MB, +3.6%
  assert.notEqual(r.verdict, 'stable');
  assert.ok(r.issues.includes('memory_retained_growth_mb_over_budget'));
});
t('resource peak spike distinguished', () => {
  const s = Array.from({ length: 61 }, (_, i) => ({ tMs: i * 60000, frameMs: 16, memoryMb: 100, resources: i === 30 ? 500 : 10 }));
  const r = evaluateLongSession({ samples: s, budget: {} });
  assert.equal(r.verdict, 'degraded'); assert.ok(r.issues.includes('resource_peak_spike'));
  assert.equal(r.resourceGrowth, 0); assert.equal(r.peakResources, 500);
});
t('frame degraded even when short', () => assert.equal(evaluateLongSession({ samples: [{ tMs: 0, frameMs: 50, memoryMb: 100, resources: 1 }, { tMs: 1, frameMs: 50, memoryMb: 100, resources: 1 }], budget: {} }).verdict, 'degraded'));
t('leak suspected multi-issue', () => { const r = evaluateLongSession({ samples: [{ tMs: 0, frameMs: 50, memoryMb: 100, resources: 1 }, { tMs: 1, frameMs: 50, memoryMb: 200, resources: 500 }], budget: {} }); assert.equal(r.verdict, 'leak_suspected'); assert.ok(r.recoveryPlan.length); });
t('zero frame measurement insufficient', () => {
  const s = Array.from({ length: 61 }, (_, i) => ({ tMs: i * 60000, frameMs: 0, memoryMb: 100, resources: 1 }));
  const r = evaluateLongSession({ samples: s, budget: {} });
  assert.equal(r.verdict, 'insufficient_evidence');
  assert.ok(r.evidenceIssues.includes('frame_measurement_invalid'));
});
t('time order', () => assert.equal(evaluateLongSession({ samples: [{ tMs: 2, frameMs: 1, memoryMb: 1, resources: 1 }, { tMs: 1, frameMs: 1, memoryMb: 1, resources: 1 }], budget: {} }).ok, false));
t('sparse', () => { const a = []; a.length = 2; assert.equal(evaluateLongSession({ samples: a, budget: {} }).ok, false); });
t('getter', () => { const o = { budget: {} }; Object.defineProperty(o, 'samples', { get() { throw new Error('x'); } }); assert.equal(evaluateLongSession(o).ok, false); });
t('sample getter hostile', () => {
  const s = { tMs: 0, frameMs: 16, resources: 1 };
  Object.defineProperty(s, 'memoryMb', { get() { throw new Error('x'); } });
  assert.equal(evaluateLongSession({ samples: [s, { tMs: 1, frameMs: 16, memoryMb: 100, resources: 1 }], budget: {} }).ok, false);
});
t('proto key not stable, no crash', () => assert.notEqual(evaluateLongSession(JSON.parse('{"samples":[{"tMs":0,"frameMs":1,"memoryMb":1,"resources":1},{"tMs":1,"frameMs":1,"memoryMb":1,"resources":1}],"budget":{},"__proto__":{}}')).verdict, 'stable'));
t('deterministic', () => assert.equal(evaluateLongSession(base()).digest, evaluateLongSession(base()).digest));
t('insufficient single', () => assert.equal(evaluateLongSession({ samples: [{ tMs: 0, frameMs: 1, memoryMb: 1, resources: 1 }], budget: {} }).ok, false));
console.log(`QA ${n}/${n} PASS`);
