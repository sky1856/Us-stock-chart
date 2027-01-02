import assert from 'node:assert/strict';
import {
  MODULE_VERSION, BLOCK_META, classifyPressure, planRelease as planReleaseRaw, createCheckpoint,
  validateCheckpoint, detectLeaks, evaluateMemoryRecovery,
  classifyPressureWithHysteresis, verifyReleaseReadback as verifyRaw, verifyCheckpointRestore,
  analyzePressureTrend,
} from '../modules/memory_recovery_v1.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const R = (id, kind, bytes, over = {}) =>
  ({ id, kind, bytes, refCount: 0, pinned: false, lastUsedTick: 0, ownerAlive: true, ...over });
const planRelease=(x)=>planReleaseRaw({attemptId:'attempt-1',snapshotRevision:1,...x});
const verifyReleaseReadback=(x)=>verifyRaw(x.rel?{plan:x.rel.plan,attemptId:x.rel.attemptId,snapshotRevision:x.rel.snapshotRevision,snapshotDigest:x.rel.snapshotDigest,planDigest:x.rel.planDigest,sample:x.sample,before:x.before,after:x.after}:x);
const S = (used, budget = 1000, tick = 100) => ({ usedBytes: used, budgetBytes: budget, tick });

// --- 메타/단계 경계 ---
t('version+meta', () => { assert.equal(MODULE_VERSION, '1.2.0'); assert.equal(BLOCK_META.verified, false); assert.equal(BLOCK_META.applied, false); });
t('stage boundaries', () => {
  assert.equal(classifyPressure(S(700)).stage, 'normal');
  assert.equal(classifyPressure(S(701)).stage, 'elevated');
  assert.equal(classifyPressure(S(850)).stage, 'elevated');
  assert.equal(classifyPressure(S(851)).stage, 'high');
  assert.equal(classifyPressure(S(950)).stage, 'high');
  assert.equal(classifyPressure(S(951)).stage, 'critical');
  assert.equal(classifyPressure(S(1000)).stage, 'critical');
  assert.equal(classifyPressure(S(1001)).stage, 'oom_risk');
  assert.equal(classifyPressure(S(0)).stage, 'normal');
});
t('headroom/over', () => {
  assert.equal(classifyPressure(S(600)).headroomBytes, 400);
  assert.equal(classifyPressure(S(1200)).overBytes, 200);
  assert.equal(classifyPressure(S(1200)).headroomBytes, 0);
});
t('budget zero rejected', () => assert.equal(classifyPressure(S(0, 0)).ok, false));
t('negative/NaN/Infinity rejected', () => {
  for (const v of [-1, NaN, Infinity, 1.5, '10', null]) assert.equal(classifyPressure(S(v)).ok, false);
});
t('unknown key rejected', () => assert.equal(classifyPressure({ ...S(1), extra: 1 }).ok, false));
t('missing key rejected', () => assert.equal(classifyPressure({ usedBytes: 1 }).ok, false));

// --- 해제 계획 ---
const pool = [
  R('tex1', 'texture', 300, { lastUsedTick: 10 }),
  R('cache1', 'cache', 200, { lastUsedTick: 50 }),
  R('cache2', 'cache', 200, { lastUsedTick: 5 }),
  R('ess1', 'essential', 500),
  R('pin1', 'texture', 400, { pinned: true }),
  R('use1', 'geometry', 400, { refCount: 2 }),
];
t('release order kind>LRU', () => {
  const r = planRelease({ sample: S(1000), resources: pool }); // critical 60% = 600 target
  assert.equal(r.ok, true);
  assert.deepEqual(r.plan.map((p) => p.id), ['cache2', 'cache1', 'tex1']);
  assert.equal(r.plannedBytes, 700); assert.equal(r.sufficient, true);
});
t('held never planned', () => {
  const r = planRelease({ sample: S(5000), resources: pool }); // oom 100%
  assert.ok(!r.plan.some((p) => ['ess1', 'pin1', 'use1'].includes(p.id)));
  assert.deepEqual(r.held.map((h) => h.reason).sort(), ['essential', 'in_use', 'pinned']);
  assert.equal(r.sufficient, false); assert.ok(r.shortfallBytes > 0);
});
t('normal stage empty plan', () => {
  const r = planRelease({ sample: S(500), resources: pool });
  assert.deepEqual(r.plan, []); assert.equal(r.targetBytes, 0); assert.equal(r.sufficient, true);
});
t('tie-break deterministic by id', () => {
  const rs = [R('b', 'cache', 100), R('a', 'cache', 100)];
  const r1 = planRelease({ sample: S(1000), resources: rs });
  const r2 = planRelease({ sample: S(1000), resources: [...rs].reverse() });
  assert.deepEqual(r1.plan.map((p) => p.id), r2.plan.map((p) => p.id));
});
t('duplicate resource id rejected', () =>
  assert.equal(planRelease({ sample: S(900), resources: [R('x', 'cache', 1), R('x', 'cache', 2)] }).ok, false));
t('unknown kind rejected', () =>
  assert.equal(planRelease({ sample: S(900), resources: [R('x', 'gpu_magic', 1)] }).ok, false));
t('bad id rejected', () => {
  for (const id of ['', 'a b', '__proto__', 'x'.repeat(200), 7])
    assert.equal(planRelease({ sample: S(900), resources: [R(id, 'cache', 1)] }).ok, false);
});
t('resource cap', () => {
  const many = Array.from({ length: 1025 }, (_, i) => R('r' + i, 'cache', 1));
  assert.equal(planRelease({ sample: S(900), resources: many }).ok, false);
});
t('plan frozen', () => {
  const r = planRelease({ sample: S(1000), resources: pool });
  assert.throws(() => { r.plan.push({}); }, TypeError);
});

// --- 체크포인트 ---
t('checkpoint roundtrip', () => {
  const c = createCheckpoint({ id: 'cp1', sample: S(900), resources: pool, revision: 3 });
  assert.equal(c.ok, true); assert.equal(c.checkpoint.stage, 'high');
  assert.equal(validateCheckpoint({ checkpoint: c.checkpoint, previousRevision: 3 }).ok, true);
  assert.equal(validateCheckpoint({ checkpoint: c.checkpoint, previousRevision: 2 }).ok, true);
});
t('checkpoint tamper rejected', () => {
  const c = createCheckpoint({ id: 'cp1', sample: S(900), resources: pool, revision: 3 }).checkpoint;
  for (const k of ['totalBytes', 'resourceCount', 'stage', 'tick', 'revision', 'resourcesDigest'])
    assert.equal(validateCheckpoint({ checkpoint: { ...c, [k]: k === 'stage' ? 'normal' : k === 'resourcesDigest' ? 'deadbeef' : c[k] + 1 } }).ok, false, k);
});
t('checkpoint revision regression', () => {
  const c = createCheckpoint({ id: 'cp1', sample: S(900), resources: pool, revision: 3 }).checkpoint;
  assert.equal(validateCheckpoint({ checkpoint: c, previousRevision: 4 }).reason, 'checkpoint_revision_regression');
});
t('checkpoint order-independent digest', () => {
  const a = createCheckpoint({ id: 'cp1', sample: S(900), resources: pool, revision: 1 }).checkpoint;
  const b = createCheckpoint({ id: 'cp1', sample: S(900), resources: [...pool].reverse(), revision: 1 }).checkpoint;
  assert.equal(a.digest, b.digest);
});
t('checkpoint unknown field rejected', () => {
  const c = createCheckpoint({ id: 'cp1', sample: S(900), resources: pool, revision: 1 }).checkpoint;
  assert.equal(validateCheckpoint({ checkpoint: { ...c, verified: true } }).ok, false);
});
t('restore exact/mismatch', () => {
  const c = createCheckpoint({ id: 'cp1', sample: S(900), resources: pool, revision: 1 }).checkpoint;
  assert.equal(verifyCheckpointRestore({ checkpoint: c, resources: pool }).ok, true);
  assert.equal(verifyCheckpointRestore({ checkpoint: c, resources: pool.slice(1) }).ok, false);
  const mutated = pool.map((r) => r.id === 'tex1' ? { ...r, bytes: 301 } : r);
  assert.equal(verifyCheckpointRestore({ checkpoint: c, resources: mutated }).ok, false);
});

// --- 누수 탐지 ---
t('leak new beyond grace', () => {
  const r = detectLeaks({ baseline: [R('a', 'cache', 10)], current: [R('a', 'cache', 10), R('b', 'texture', 99, { lastUsedTick: 0 })], tick: 100, graceTicks: 10 });
  assert.equal(r.verdict, 'leak_suspected'); assert.equal(r.leaks[0].id, 'b'); assert.equal(r.leakBytes, 99);
});
t('within grace clean', () => {
  const r = detectLeaks({ baseline: [R('a', 'cache', 10)], current: [R('a', 'cache', 10), R('b', 'texture', 99, { lastUsedTick: 95 })], tick: 100, graceTicks: 10 });
  assert.equal(r.verdict, 'clean');
});
t('grew beyond grace', () => {
  const r = detectLeaks({ baseline: [R('a', 'cache', 10)], current: [R('a', 'cache', 50)], tick: 100, graceTicks: 10 });
  assert.equal(r.leaks[0].reason, 'grew_beyond_grace'); assert.equal(r.leaks[0].growthBytes, 40);
});
t('orphan owner dead', () => {
  const r = detectLeaks({ baseline: [R('a', 'cache', 10)], current: [R('a', 'cache', 10), R('z', 'texture', 5, { ownerAlive: false })], tick: 100, graceTicks: 10 });
  assert.equal(r.verdict, 'orphans_found'); assert.equal(r.orphans[0].id, 'z');
});
t('pinned/in-use not leak', () => {
  const r = detectLeaks({ baseline: [], current: [R('p', 'texture', 5, { pinned: true }), R('u', 'texture', 5, { refCount: 1 })], tick: 100, graceTicks: 0 });
  assert.equal(r.verdict, 'clean');
});
t('empty evidence hold not clean', () => {
  assert.equal(detectLeaks({ baseline: [], current: [], tick: 1, graceTicks: 0 }).verdict, 'hold_no_evidence');
});
t('future resource rejected', () =>
  assert.equal(detectLeaks({ baseline: [], current: [R('a', 'cache', 1, { lastUsedTick: 200 })], tick: 100, graceTicks: 0 }).ok, false));

// --- 히스테리시스 ---
t('hysteresis holds downgrade', () => {
  const r = classifyPressureWithHysteresis({ sample: S(840), previousStage: 'high', hysteresisRatio: 0.05 });
  assert.equal(r.stage, 'high'); assert.equal(r.heldByHysteresis, true); assert.equal(r.rawStage, 'elevated');
});
t('hysteresis allows real downgrade', () => {
  const r = classifyPressureWithHysteresis({ sample: S(790), previousStage: 'high', hysteresisRatio: 0.05 });
  assert.equal(r.stage, 'elevated'); assert.equal(r.heldByHysteresis, false);
});
t('upgrade immediate', () => {
  const r = classifyPressureWithHysteresis({ sample: S(990), previousStage: 'normal' });
  assert.equal(r.stage, 'critical'); assert.equal(r.heldByHysteresis, false);
});
t('hysteresis bad inputs', () => {
  assert.equal(classifyPressureWithHysteresis({ sample: S(1), previousStage: 'nope' }).ok, false);
  assert.equal(classifyPressureWithHysteresis({ sample: S(1), previousStage: 'normal', hysteresisRatio: 2 }).ok, false);
});

// --- 해제 readback ---
t('readback exact', () => {
  const rel = planRelease({ sample: S(1000), resources: pool });
  const after = pool.filter((r) => !rel.plan.some((p) => p.id === r.id));
  const v = verifyReleaseReadback({ rel, sample: S(1000), before: pool, after });
  assert.equal(v.ok, true); assert.equal(v.freedBytes, 700);
});
t('readback still present', () => {
  const rel = planRelease({ sample: S(1000), resources: pool });
  const v = verifyReleaseReadback({ rel, sample: S(1000), before: pool, after: pool });
  assert.equal(v.ok, false); assert.equal(v.stillPresent.length, 3);
});
t('readback unexpected gone (essential lost)', () => {
  const rel = planRelease({ sample: S(1000), resources: pool });
  const after = pool.filter((r) => !rel.plan.some((p) => p.id === r.id) && r.id !== 'ess1');
  const v = verifyReleaseReadback({ rel, sample: S(1000), before: pool, after });
  assert.equal(v.ok, false); assert.deepEqual(v.unexpectedGone, ['ess1']);
});
t('readback forged plan targets pinned', () => {
  const v = verifyReleaseReadback({ plan: [{ id: 'pin1', kind: 'texture', bytes: 400, order: 0 }], before: pool, after: pool });
  assert.equal(v.ok, false); assert.equal(v.ok, false);
});
t('readback plan mismatch/duplicate/order', () => {
  assert.equal(verifyReleaseReadback({ plan: [{ id: 'cache1', kind: 'cache', bytes: 999, order: 0 }], before: pool, after: pool }).ok, false);
  assert.equal(verifyReleaseReadback({ plan: [{ id: 'cache1', kind: 'cache', bytes: 200, order: 0 }, { id: 'cache1', kind: 'cache', bytes: 200, order: 1 }], before: pool, after: pool }).ok, false);
  assert.equal(verifyReleaseReadback({ plan: [{ id: 'cache1', kind: 'cache', bytes: 200, order: 5 }], before: pool, after: pool }).ok, false);
});

t('readback survivor attribute/generation/bytes change rejected', () => {
  const rel = planRelease({ sample: S(1000), resources: pool });
  const base = pool.filter((r) => !rel.plan.some((p) => p.id === r.id));
  for (const mut of [{bytes:999},{kind:'cache'},{pinned:true},{refCount:9},{lastUsedTick:99},{ownerAlive:false},{generation:1}]) {
    const after = base.map((r) => r.id === 'ess1' ? { ...r, ...mut } : r);
    const v = verifyReleaseReadback({ rel, sample: S(1000), before: pool, after });
    assert.equal(v.ok, false, JSON.stringify(mut));
    assert.equal(v.changedSurvivors[0].id, 'ess1');
  }
});
t('readback appeared resource rejected', () => {
  const rel = planRelease({ sample: S(1000), resources: pool });
  const after = [...pool.filter((r) => !rel.plan.some((p) => p.id === r.id)), R('new1','cache',10)];
  const v = verifyReleaseReadback({ rel, sample: S(1000), before: pool, after });
  assert.equal(v.ok, false); assert.deepEqual(v.appeared, ['new1']);
});

// --- 추세 ---
t('trend rising fast + transitions', () => {
  const r = analyzePressureTrend({ samples: [S(500, 1000, 0), S(800, 1000, 10), S(990, 1000, 20)] });
  assert.equal(r.verdict, 'rising_fast'); assert.equal(r.finalStage, 'critical');
  assert.deepEqual(r.transitions.map((x) => x.to), ['elevated', 'critical']);
  assert.ok(r.ticksToExhaust <= 600);
});
t('trend recovering/flat/hold', () => {
  assert.equal(analyzePressureTrend({ samples: [S(900, 1000, 0), S(500, 1000, 10)] }).verdict, 'recovering');
  assert.equal(analyzePressureTrend({ samples: [S(500, 1000, 0), S(500, 1000, 10)] }).verdict, 'flat');
  assert.equal(analyzePressureTrend({ samples: [S(500)] }).verdict, 'hold_no_evidence');
  assert.equal(analyzePressureTrend({ samples: [] }).verdict, 'hold_no_evidence');
});
t('trend tick regression/budget change rejected', () => {
  assert.equal(analyzePressureTrend({ samples: [S(1, 1000, 5), S(2, 1000, 5)] }).ok, false);
  assert.equal(analyzePressureTrend({ samples: [S(1, 1000, 0), S(2, 2000, 1)] }).ok, false);
});

// --- 통합 ---
t('integrated stable', () => {
  const r = evaluateMemoryRecovery({ attemptId:'attempt-1', sample: S(500), resources: pool, baseline: pool, checkpointId: 'cp', revision: 1, graceTicks: 10 });
  assert.equal(r.ok, true); assert.equal(r.verdict, 'stable'); assert.deepEqual(r.recoverySteps, []);
  assert.equal(r.verified, false); assert.equal(r.applied, false);
});
t('integrated recover_now oom', () => {
  const r = evaluateMemoryRecovery({ attemptId:'attempt-1', sample: S(2000), resources: pool, baseline: pool, checkpointId: 'cp', revision: 1, graceTicks: 10 });
  assert.equal(r.verdict, 'recover_now');
  assert.ok(r.recoverySteps.includes('snapshot_checkpoint'));
  assert.ok(r.recoverySteps.includes('escalate_host_budget_or_restart_scene'));
  assert.equal(r.recoverySteps[r.recoverySteps.length - 1], 'recheck_readback_after_release');
});
t('integrated fail-closed on any sub-contract', () => {
  assert.equal(evaluateMemoryRecovery({ attemptId:'attempt-1', sample: S(500), resources: [R('x', 'nope', 1)], baseline: [], checkpointId: 'cp', revision: 1, graceTicks: 0 }).ok, false);
  assert.equal(evaluateMemoryRecovery({ attemptId:'attempt-1', sample: S(500), resources: pool, baseline: pool, checkpointId: 'bad id', revision: 1, graceTicks: 0 }).ok, false);
});
t('integrated deterministic', () => {
  const inp = { attemptId:'attempt-1', sample: S(990), resources: pool, baseline: pool, checkpointId: 'cp', revision: 7, graceTicks: 3 };
  assert.equal(JSON.stringify(evaluateMemoryRecovery(inp)), JSON.stringify(evaluateMemoryRecovery(inp)));
});

// --- hostile ---
t('getter not invoked', () => {
  let called = false;
  const o = { budgetBytes: 1000, tick: 1 };
  Object.defineProperty(o, 'usedBytes', { get() { called = true; return 1; } });
  assert.equal(classifyPressure(o).ok, false); assert.equal(called, false);
});
t('proxy trap fail-closed', () => {
  const p = new Proxy({}, { ownKeys() { throw new Error('trap'); } });
  assert.equal(classifyPressure(p).ok, false);
});
t('revoked proxy fail-closed', () => {
  const { proxy, revoke } = Proxy.revocable({ usedBytes: 1, budgetBytes: 2, tick: 0 }, {});
  revoke();
  assert.equal(classifyPressure(proxy).ok, false);
});
t('sparse array rejected', () => {
  const a = []; a.length = 2;
  assert.equal(planRelease({ sample: S(900), resources: a }).ok, false);
});
t('symbol key rejected', () => {
  const o = { ...S(1), [Symbol('x')]: 1 };
  assert.equal(classifyPressure(o).ok, false);
});
t('proto pollution key rejected', () => {
  const o = JSON.parse('{"usedBytes":1,"budgetBytes":10,"tick":0,"__proto__":{"polluted":true}}');
  assert.equal(classifyPressure(o).ok, false);
  assert.equal({}.polluted, undefined);
});
t('array extra prop rejected', () => {
  const a = [R('a', 'cache', 1)]; a.extra = 1;
  assert.equal(planRelease({ sample: S(900), resources: a }).ok, false);
});
t('huge bytes rejected', () =>
  assert.equal(planRelease({ sample: S(900), resources: [R('a', 'cache', 2 ** 41)] }).ok, false));
t('non-object inputs', () => {
  for (const v of [null, undefined, 42, 'x', []]) {
    assert.equal(classifyPressure(v).ok, false);
    assert.equal(evaluateMemoryRecovery(v).ok, false);
  }
});
t('verified/applied always false', () => {
  const outs = [classifyPressure(S(1)), planRelease({ sample: S(1), resources: [] }),
    detectLeaks({ baseline: [], current: [], tick: 0, graceTicks: 0 }),
    analyzePressureTrend({ samples: [] })];
  for (const o of outs) { assert.equal(o.verified, false); assert.equal(o.applied, false); }
});

t('ABA recreated planned id rejected', () => {
  const before=[R('a','cache',600,{generation:1}),R('b','texture',400,{generation:1})];
  const rel=planRelease({sample:S(1000),resources:before});
  assert.equal(rel.plan[0].generation,1);
  const after=[R('a','cache',600,{generation:2}),before[1]];
  const v=verifyReleaseReadback({rel,sample:S(1000),before,after});
  assert.equal(v.ok,false); assert.deepEqual(v.recreated,['a']);
});
t('ABA survivor generation swap rejected', () => {
  const before=[R('a','cache',600,{generation:1}),R('b','texture',400,{generation:1})];
  const rel=planRelease({sample:S(1000),resources:before});
  const v=verifyReleaseReadback({rel,sample:S(1000),before,after:[R('b','texture',400,{generation:2})]});
  assert.equal(v.ok,false);
});
t('attempt/snapshot binding required and exact', () => {
  assert.equal(planReleaseRaw({sample:S(1000),resources:pool}).ok,false);
  const rel=planRelease({sample:S(1000),resources:pool});
  const after=pool.filter(r=>!rel.plan.some(p=>p.id===r.id));
  const base={plan:rel.plan,attemptId:rel.attemptId,snapshotRevision:rel.snapshotRevision,snapshotDigest:rel.snapshotDigest,planDigest:rel.planDigest,sample:S(1000),before:pool,after};
  assert.equal(verifyRaw(base).ok,true);
  assert.equal(verifyRaw({...base,attemptId:'attempt-2'}).ok,false);
  assert.equal(verifyRaw({...base,snapshotRevision:2}).ok,false);
  assert.equal(verifyRaw({...base,before:pool.map(r=>r.id==='tex1'?{...r,generation:9}:r)}).ok,false);
  assert.equal(verifyRaw({plan:rel.plan,before:pool,after}).ok,false);
});

console.log(`QA ${n}/${n} PASS`);
