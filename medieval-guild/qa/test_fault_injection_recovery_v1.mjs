import assert from 'node:assert/strict';
import {
  MODULE_VERSION, BLOCK_META, FAULT_KINDS, LIMIT_CAPS,
  planFaultInjection, simulateFaultRun, verifyRecovery, evaluateAbort, createFaultLedger,
} from '../modules/fault_injection_recovery_v1.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const C = (id, over = {}) => ({ id, essential: false, replicas: 2, healthyReplicas: 2, ...over });
const fleet = () => Array.from({ length: 12 }, (_, i) =>
  C('svc' + i, { dependencyGroup: 'grp' + (i % 4) }));
const plan1 = (over = {}) => planFaultInjection(
  { components: fleet(), seed: 42, tick: 1000, requestedCount: 4, ...over });
const D = 'a'.repeat(16);
const measuredFor = (plan, over = {}) => plan.injections.map((r) => ({
  injectionId: r.injectionId, componentId: r.componentId, faultKind: r.faultKind,
  source: 'measured', baselineDigest: D, recoveredDigest: D,
  faultObservedTick: r.scheduledTick + 1, recoveredTick: r.scheduledTick + 11,
  dataLossUnits: 0, relapseCount: 0, observationTicks: 120,
  invariantChecks: [{ name: 'state_ok', status: 'pass' }], ...over,
}));

// --- 메타/결정성 ---
t('version+meta', () => {
  assert.equal(MODULE_VERSION, '1.0.0');
  assert.equal(BLOCK_META.verified, false); assert.equal(BLOCK_META.applied, false);
});
t('deterministic same seed', () => {
  assert.deepEqual(plan1().injections, plan1().injections);
  assert.equal(plan1().planDigest, plan1().planDigest);
});
t('seed changes plan', () => {
  const digests = new Set([1, 2, 3, 4, 5].map((s) => plan1({ seed: s }).planDigest));
  assert.ok(digests.size > 1);
});
t('input order independence of eligibility', () => {
  const p = planFaultInjection({ components: [...fleet()].reverse(), seed: 42, tick: 1000, requestedCount: 4 });
  assert.equal(p.ok, true); assert.equal(p.plannedCount, 4);
});
t('bad seed/tick rejected', () => {
  for (const seed of [-1, 1.5, NaN, '42', null]) assert.equal(plan1({ seed }).ok, false);
  for (const tick of [-1, NaN, Infinity]) assert.equal(plan1({ tick }).ok, false);
});
t('empty/duplicate components rejected', () => {
  assert.equal(planFaultInjection({ components: [], seed: 1, tick: 0 }).ok, false);
  assert.equal(planFaultInjection({ components: [C('a'), C('a')], seed: 1, tick: 0 }).ok, false);
});
t('unknown fault kind rejected', () =>
  assert.equal(plan1({ faultKinds: ['explode'] }).ok, false));

// --- 안전 가드 ---
t('essential without redundancy excluded', () => {
  const p = planFaultInjection({ components: [C('core', { essential: true, replicas: 1, healthyReplicas: 1 }),
    ...fleet()], seed: 7, tick: 100, requestedCount: 12 });
  assert.ok(!p.injections.some((r) => r.componentId === 'core'));
  assert.deepEqual(p.excluded, [{ componentId: 'core', reason: 'essential_no_redundancy' }]);
});
t('essential with redundancy eligible', () => {
  const p = planFaultInjection({ components: [C('core', { essential: true, replicas: 3, healthyReplicas: 3 })],
    seed: 7, tick: 100, requestedCount: 1 });
  assert.equal(p.plannedCount, 1);
});
t('already down excluded (vacuous injection)', () => {
  const p = planFaultInjection({ components: [C('dead', { healthyReplicas: 0 }), ...fleet()],
    seed: 7, tick: 100, requestedCount: 12 });
  assert.ok(p.excluded.some((e) => e.componentId === 'dead' && e.reason === 'already_down'));
});
t('cooldown excluded, boundary eligible', () => {
  const comps = [C('cool', { lastFaultTick: 900, cooldownTicks: 200 }), ...fleet()];
  const p = planFaultInjection({ components: comps, seed: 7, tick: 1000, requestedCount: 13 });
  assert.ok(p.excluded.some((e) => e.componentId === 'cool' && e.reason === 'cooldown'));
  const p2 = planFaultInjection({ components: comps, seed: 7, tick: 1100, requestedCount: 13 });
  assert.ok(!p2.excluded.some((e) => e.componentId === 'cool'));
});
t('future lastFaultTick rejected', () =>
  assert.equal(planFaultInjection({ components: [C('a', { lastFaultTick: 9999 })], seed: 1, tick: 10 }).ok, false));
t('wave caps: concurrency+blast+dependency group', () => {
  const p = plan1({ requestedCount: 12 });
  const byWave = new Map();
  for (const r of p.injections) byWave.set(r.wave, [...(byWave.get(r.wave) ?? []), r]);
  for (const rows of byWave.values()) {
    assert.ok(rows.length <= LIMIT_CAPS.maxConcurrent);
    assert.ok(rows.length <= Math.floor(12 * LIMIT_CAPS.blastRadiusMaxRatio));
    const groups = rows.map((r) => 'grp' + (Number(r.componentId.slice(3)) % 4));
    assert.equal(new Set(groups).size, groups.length);
  }
});
t('no component injected twice', () => {
  const p = plan1({ requestedCount: 12 });
  assert.equal(new Set(p.injections.map((r) => r.componentId)).size, p.injections.length);
});
t('caller limits only tighten (clamp)', () => {
  const p = plan1({ limits: { maxConcurrent: 99, blastRadiusMaxRatio: 1, maxInjections: 999, minObservationTicks: 1 } });
  assert.equal(p.effectiveLimits.maxConcurrent, LIMIT_CAPS.maxConcurrent);
  assert.equal(p.effectiveLimits.blastRadiusMaxRatio, LIMIT_CAPS.blastRadiusMaxRatio);
  assert.equal(p.effectiveLimits.maxInjections, LIMIT_CAPS.maxInjections);
  assert.equal(p.effectiveLimits.minObservationTicks, LIMIT_CAPS.minObservationTicks);
  const p2 = plan1({ limits: { maxConcurrent: 1, minObservationTicks: 500 } });
  assert.equal(p2.effectiveLimits.maxConcurrent, 1);
  assert.equal(p2.effectiveLimits.minObservationTicks, 500);
});
t('irreversible fault only on sandbox', () => {
  const p = planFaultInjection({ components: fleet(), faultKinds: ['partial_write'],
    seed: 3, tick: 0, requestedCount: 4 });
  assert.equal(p.plannedCount, 0); assert.equal(p.verdict, 'hold_no_eligible');
  const p2 = planFaultInjection({ components: [C('sb', { sandbox: true }), ...fleet()],
    faultKinds: ['partial_write'], seed: 3, tick: 0, requestedCount: 4 });
  assert.deepEqual(p2.injections.map((r) => r.componentId), ['sb']);
});
t('shortfall reported, not fabricated', () => {
  const p = planFaultInjection({ components: [C('only')], seed: 1, tick: 0, requestedCount: 5 });
  assert.equal(p.plannedCount, 1); assert.equal(p.shortfall, 4); assert.equal(p.verdict, 'planned_partial');
});
t('all ineligible -> hold, empty plan', () => {
  const p = planFaultInjection({ components: [C('dead', { healthyReplicas: 0 })], seed: 1, tick: 0 });
  assert.equal(p.ok, true); assert.equal(p.verdict, 'hold_no_eligible'); assert.deepEqual(p.injections, []);
});
t('small fleet blast ratio disclosed', () => {
  const p = planFaultInjection({ components: [C('only')], seed: 1, tick: 0, requestedCount: 1 });
  assert.equal(p.perWaveCap, 1); assert.equal(p.blastRatioPerWave, 1);
  assert.ok(plan1().blastRatioPerWave <= LIMIT_CAPS.blastRadiusMaxRatio);
});
t('wave schedule ticks increase', () => {
  const p = plan1({ requestedCount: 12, waveGapTicks: 100 });
  for (const r of p.injections) assert.equal(r.scheduledTick, 1000 + r.wave * 100);
});

// --- 복구 검증 ---
t('measured recovery passes (still unverified)', () => {
  const p = plan1();
  const v = verifyRecovery({ plan: p, evidence: measuredFor(p), asOfTick: 100000 });
  assert.equal(v.verdict, 'recovered'); assert.equal(v.recoveredCount, 4);
  assert.equal(v.verified, false); assert.equal(v.applied, false);
});
t('empty plan is hold, not recovered', () => {
  const p = planFaultInjection({ components: [C('dead', { healthyReplicas: 0 })], seed: 1, tick: 0 });
  const v = verifyRecovery({ plan: p, evidence: [], asOfTick: 10 });
  assert.equal(v.verdict, 'hold_no_evidence'); assert.equal(v.totalCount, 0);
});
t('missing evidence hold', () => {
  const p = plan1();
  const v = verifyRecovery({ plan: p, evidence: measuredFor(p).slice(1), asOfTick: 100000 });
  assert.equal(v.verdict, 'hold');
  assert.equal(v.results[0].verdict, 'hold_missing_evidence');
});
t('simulated/estimated never recovered', () => {
  const p = plan1();
  for (const source of ['simulated', 'estimated']) {
    const v = verifyRecovery({ plan: p, evidence: measuredFor(p, { source }), asOfTick: 100000 });
    assert.equal(v.verdict, 'hold');
    assert.ok(v.results.every((r) => r.verdict === 'hold_not_measured'));
  }
});
t('not injected (no observed tick) hold', () => {
  const p = plan1();
  const ev = measuredFor(p); ev[0].faultObservedTick = null;
  const v = verifyRecovery({ plan: p, evidence: ev, asOfTick: 100000 });
  assert.equal(v.results[0].verdict, 'hold_not_injected');
});
t('SLO timeout fails, boundary passes', () => {
  const p = planFaultInjection({ components: fleet(), faultKinds: ['latency_spike'],
    seed: 5, tick: 0, requestedCount: 1 });
  const slo = FAULT_KINDS.latency_spike.sloTicks;
  const ev = measuredFor(p); ev[0].recoveredTick = ev[0].faultObservedTick + slo;
  assert.equal(verifyRecovery({ plan: p, evidence: ev, asOfTick: 100000 }).verdict, 'recovered');
  ev[0].recoveredTick += 1;
  const v = verifyRecovery({ plan: p, evidence: ev, asOfTick: 100000 });
  assert.equal(v.verdict, 'failed'); assert.equal(v.results[0].verdict, 'failed_slo_timeout');
});
t('order violations fail', () => {
  const p = plan1();
  const ev = measuredFor(p); ev[0].recoveredTick = ev[0].faultObservedTick;
  assert.equal(verifyRecovery({ plan: p, evidence: ev, asOfTick: 100000 }).results[0].verdict, 'failed_order');
  const ev2 = measuredFor(p); ev2[0].faultObservedTick = p.injections[0].scheduledTick - 1;
  assert.equal(verifyRecovery({ plan: p, evidence: ev2, asOfTick: 100000 }).results[0].verdict, 'failed_order');
});
t('future ticks fail', () => {
  const p = plan1();
  const v = verifyRecovery({ plan: p, evidence: measuredFor(p), asOfTick: 1005 });
  assert.ok(v.results.some((r) => r.verdict === 'failed_future_tick'));
});
t('exact digest mismatch fails', () => {
  const p = planFaultInjection({ components: fleet(), faultKinds: ['component_crash'],
    seed: 5, tick: 0, requestedCount: 1 });
  const ev = measuredFor(p, { recoveredDigest: 'b'.repeat(16) });
  assert.equal(verifyRecovery({ plan: p, evidence: ev, asOfTick: 100000 }).results[0].verdict,
    'failed_digest_mismatch');
});
t('invariant policy needs all-pass checks', () => {
  const p = planFaultInjection({ components: fleet(), faultKinds: ['stale_cache'],
    seed: 5, tick: 0, requestedCount: 1 });
  const diff = { recoveredDigest: 'b'.repeat(16) };
  assert.equal(verifyRecovery({ plan: p, evidence: measuredFor(p, diff), asOfTick: 100000 }).verdict, 'recovered');
  for (const checks of [[], [{ name: 'x', status: 'unknown' }], [{ name: 'x', status: 'skipped' }],
    [{ name: 'x', status: 'pass' }, { name: 'y', status: 'fail' }]]) {
    const v = verifyRecovery({ plan: p, evidence: measuredFor(p, { ...diff, invariantChecks: checks }), asOfTick: 100000 });
    assert.equal(v.results[0].verdict, 'hold_invariant_unproven');
  }
});
t('data loss fails; packet_loss bounded allowance', () => {
  const p = plan1();
  assert.equal(verifyRecovery({ plan: p, evidence: measuredFor(p, { dataLossUnits: 1 }), asOfTick: 100000 })
    .results[0].verdict, 'failed_data_loss');
  const pp = planFaultInjection({ components: fleet(), faultKinds: ['packet_loss'],
    seed: 5, tick: 0, requestedCount: 1 });
  assert.equal(verifyRecovery({ plan: pp, evidence: measuredFor(pp, { dataLossUnits: 100 }), asOfTick: 100000 }).verdict, 'recovered');
  assert.equal(verifyRecovery({ plan: pp, evidence: measuredFor(pp, { dataLossUnits: 101 }), asOfTick: 100000 })
    .results[0].verdict, 'failed_data_loss');
});
t('missing dataLoss/relapse fields are hold, not zero', () => {
  const p = plan1();
  const ev = measuredFor(p); delete ev[0].dataLossUnits;
  assert.equal(verifyRecovery({ plan: p, evidence: ev, asOfTick: 100000 }).results[0].verdict, 'hold_no_evidence');
  const ev2 = measuredFor(p); delete ev2[0].relapseCount;
  assert.equal(verifyRecovery({ plan: p, evidence: ev2, asOfTick: 100000 }).results[0].verdict, 'hold_no_evidence');
});
t('flapping fails, short observation hold', () => {
  const p = plan1();
  assert.equal(verifyRecovery({ plan: p, evidence: measuredFor(p, { relapseCount: 1 }), asOfTick: 100000 })
    .results[0].verdict, 'failed_flapping');
  assert.equal(verifyRecovery({ plan: p, evidence: measuredFor(p, { observationTicks: 59 }), asOfTick: 100000 })
    .results[0].verdict, 'hold_insufficient_observation');
});
t('evidence mismatch/duplicate/unknown rejected', () => {
  const p = plan1();
  const ev = measuredFor(p); ev[0].componentId = 'other';
  assert.equal(verifyRecovery({ plan: p, evidence: ev, asOfTick: 100000 }).results[0].verdict,
    'failed_evidence_mismatch');
  const ev2 = measuredFor(p); ev2.push({ ...ev2[0] });
  assert.equal(verifyRecovery({ plan: p, evidence: ev2, asOfTick: 100000 }).ok, false);
  const ev3 = measuredFor(p); ev3[0].injectionId = 'inj-999';
  assert.equal(verifyRecovery({ plan: p, evidence: ev3, asOfTick: 100000 }).ok, false);
});
t('forged plan digest / SLO rejected', () => {
  const p = plan1();
  const forged = JSON.parse(JSON.stringify(p)); forged.planDigest = 'f'.repeat(16);
  assert.equal(verifyRecovery({ plan: forged, evidence: [], asOfTick: 1 }).ok, false);
  const forged2 = JSON.parse(JSON.stringify(p)); forged2.injections[0].sloTicks = 999999;
  assert.equal(verifyRecovery({ plan: forged2, evidence: [], asOfTick: 1 }).ok, false);
  const forged3 = JSON.parse(JSON.stringify(p)); forged3.injections[0].componentId = 'svc99';
  assert.equal(verifyRecovery({ plan: forged3, evidence: [], asOfTick: 1 }).ok, false);
});
t('not recovered fails', () => {
  const p = plan1();
  const ev = measuredFor(p); ev[0].recoveredTick = null;
  assert.equal(verifyRecovery({ plan: p, evidence: ev, asOfTick: 100000 }).results[0].verdict,
    'failed_not_recovered');
});

// --- 시뮬레이션 ---
t('simulation produces simulated evidence only', () => {
  const p = plan1();
  const profiles = p.injections.map((r) => ({ componentId: r.componentId, recoverTicks: 10 }));
  const s = simulateFaultRun({ plan: p, profiles });
  assert.equal(s.ok, true); assert.equal(s.verdict, 'simulated_only');
  assert.ok(s.evidence.every((e) => e.source === 'simulated'));
  const v = verifyRecovery({ plan: p, evidence: s.evidence, asOfTick: 100000 });
  assert.equal(v.verdict, 'hold'); // 시뮬은 복구 통과가 아니다
});
t('simulation missing profile rejected', () => {
  const p = plan1();
  assert.equal(simulateFaultRun({ plan: p, profiles: [] }).ok, false);
});

// --- 중단 판정 ---
t('abort on data loss / blast / error spike', () => {
  const base = { errorRate: 0.01, baselineErrorRate: 0.01, downComponents: 1, totalComponents: 12, dataLossUnits: 0 };
  assert.equal(evaluateAbort(base).verdict, 'continue');
  assert.equal(evaluateAbort({ ...base, dataLossUnits: 1 }).verdict, 'abort');
  assert.equal(evaluateAbort({ ...base, downComponents: 5 }).verdict, 'abort');
  assert.equal(evaluateAbort({ ...base, errorRate: 0.2 }).verdict, 'abort');
  assert.equal(evaluateAbort({ ...base, errorRate: 2 }).ok, false);
});

// --- 원장 ---
t('ledger exactly-once + monotonic + count consistency', () => {
  const led = createFaultLedger();
  const run = { runId: 'run1', tick: 100, planDigest: D, verdict: 'recovered', recoveredCount: 4, totalCount: 4 };
  assert.equal(led.recordRun(run).ok, true);
  assert.equal(led.recordRun(run).ok, false); // replay
  assert.equal(led.recordRun({ ...run, runId: 'run2', tick: 99 }).ok, false);
  assert.equal(led.recordRun({ ...run, runId: 'run3', tick: 101, recoveredCount: 3 }).ok, false);
  assert.equal(led.recordRun({ ...run, runId: 'run4', tick: 101, verdict: 'failed', recoveredCount: 3 }).ok, true);
  const snap = led.snapshot();
  assert.equal(snap.runCount, 2); assert.equal(snap.recoveryRate, 0.5);
});
t('empty ledger recoveryRate null, empty run rejected', () => {
  const led = createFaultLedger();
  assert.equal(led.snapshot().recoveryRate, null);
  assert.equal(led.recordRun({ runId: 'r', tick: 0, planDigest: D, verdict: 'recovered',
    recoveredCount: 0, totalCount: 0 }).ok, false);
});

// --- hostile fuzz: 어떤 입력에도 throw 없음, verified/applied 항상 false ---
t('hostile fuzz no throw', () => {
  const hostile = [null, undefined, 0, 'x', [], {}, { components: 'x' },
    { components: [null], seed: 1, tick: 0 },
    { components: [{ id: '__proto__', essential: false, replicas: 1, healthyReplicas: 1 }], seed: 1, tick: 0 },
    Object.create(null),
    { components: fleet(), seed: 1, tick: 0, limits: { maxConcurrent: 'x' } },
    { components: fleet(), seed: 1, tick: 0, extra: 1 },
    { plan: null, evidence: [], asOfTick: 0 },
    { plan: plan1(), evidence: [null], asOfTick: 0 },
    { plan: plan1(), evidence: 'x', asOfTick: 0 },
    { errorRate: NaN, baselineErrorRate: 0, downComponents: 0, totalComponents: 1, dataLossUnits: 0 },
  ];
  const getter = {};
  Object.defineProperty(getter, 'components', { enumerable: true, get() { throw new Error('boom'); } });
  hostile.push(getter);
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke(); hostile.push(proxy);
  let calls = 0;
  for (const h of hostile) {
    for (const fn of [planFaultInjection, simulateFaultRun, verifyRecovery, evaluateAbort]) {
      const r = fn(h); calls++;
      assert.equal(typeof r.ok, 'boolean');
      assert.equal(r.verified, false); assert.equal(r.applied, false);
    }
    const led = createFaultLedger();
    assert.equal(led.recordRun(h).verified, false); calls++;
  }
  console.log('  fuzz calls:', calls);
});
t('results frozen', () => {
  const p = plan1();
  assert.ok(Object.isFrozen(p)); assert.ok(Object.isFrozen(p.injections));
  assert.throws(() => { p.injections.push({}); }, TypeError);
});

console.log(`\n${n}/${n} PASS`);
