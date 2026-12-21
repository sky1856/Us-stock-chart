// test_dark_muse_theory_v52.js — 다크뮤즈엔진 v0.7.0 이론 팩 QA
import assert from 'node:assert/strict';
import {
  DARK_MUSE_THEORY, THEORY_SOURCES, planDemand, mergeLedger,
  composePipeline, applyZSet, entropyCachePlan, pidBudgetPlan,
} from '../src/rpg/dark_muse_theory_v52.js';

let pass = 0;
const t = (name, fn) => { fn(); pass += 1; console.log(`ok ${pass} - ${name}`); };

t('버전·이론 목록·출처', () => {
  assert.equal(DARK_MUSE_THEORY.version, '0.7.0');
  assert.equal(DARK_MUSE_THEORY.theories.length, 6);
  assert.equal(THEORY_SOURCES.length, 6);
});
const nodes = [
  { id: 'a' }, { id: 'b', deps: ['a'] }, { id: 'c', deps: ['a'] },
  { id: 'd', deps: ['b', 'c'] }, { id: 'side', deps: ['a'] }, { id: 'pay', deps: ['d'], effect: 'effect' },
];
t('Adapton 수요구동: 요구 출력 조상만', () => {
  const r = planDemand(nodes, ['b']);
  assert.deepEqual(r.order, ['a', 'b']);
  assert.ok(r.skipped.includes('side') && r.skipped.includes('pay'));
  assert.ok(r.savedRatio > 0.5);
});
t('Adapton 전체 요구·순환·미지 거부', () => {
  assert.equal(planDemand(nodes, ['pay']).order.length, 5);
  assert.equal(planDemand([{ id: 'a', deps: ['b'] }, { id: 'b', deps: ['a'] }], ['a']).reason, 'dependency-cycle');
  assert.equal(planDemand(nodes, ['zzz']).reason, 'unknown-demand');
});
const L1 = { counters: { phone: 3, pc: 1 }, receipts: ['r1', 'r2'], versions: { phone: 5 } };
const L2 = { counters: { phone: 2, pc: 4 }, receipts: ['r2', 'r3'], versions: { phone: 3, pc: 2 } };
t('CRDT 병합 교환·결합·멱등', () => {
  const ab = mergeLedger(L1, L2); const ba = mergeLedger(L2, L1);
  assert.deepEqual(ab.state, ba.state);
  assert.deepEqual(mergeLedger(ab.state, ab.state).state, ab.state);
  assert.deepEqual(mergeLedger(mergeLedger(L1, L2).state, L1).state, ab.state);
  assert.equal(ab.total, 3); assert.equal(ab.counterTotal, 7); assert.equal(ab.counterTotalForPayout, false);
  assert.deepEqual(ab.state.receipts, ['r1', 'r2', 'r3']);
});
t('CRDT 위조 상태 거부', () => {
  assert.equal(mergeLedger({ counters: { a: -1 }, receipts: [], versions: {} }, L1).ok, false);
  assert.equal(mergeLedger({ counters: {}, receipts: ['x', 'x'], versions: {} }, L1).ok, false);
});
t('범주론 합성 결합·항등', () => {
  const r = composePipeline([
    { id: 'id_stage', cost: 0, effect: 'identity' },
    { id: 'calc', cost: 2.5 }, { id: 'pay', cost: 1, effect: 'effect' },
  ]);
  assert.equal(r.totalCost, 3.5); assert.deepEqual(r.effects, ['pay']); assert.equal(r.associative, true);
  assert.equal(composePipeline([{ id: 'bad', cost: 1, effect: 'identity' }]).reason, 'identity-not-neutral');
  assert.equal(composePipeline([]).totalCost, 0);
});
t('DBSP Z-set 삽입·철회·상쇄', () => {
  const r1 = applyZSet({}, { sword: 1, potion: 3 });
  assert.equal(r1.distinct, 2); assert.equal(r1.totalWeight, 4);
  const r2 = applyZSet(r1.state, { sword: -1, potion: -1 });
  assert.deepEqual(r2.state, { potion: 2 });
  assert.equal(applyZSet(r1.state, { sword: 0 }).changed, 0);
  assert.equal(applyZSet({}, { x: 1.5 }).ok, false);
});
t('Shannon 엔트로피·메모이즈 판정', () => {
  const uniform = entropyCachePlan([
    { id: 'a', count: 50, computeCost: 100, sizeBytes: 10 },
    { id: 'b', count: 50, computeCost: 100, sizeBytes: 10 },
  ]);
  assert.ok(Math.abs(uniform.entropyBits - 1) < 1e-9);
  const skewed = entropyCachePlan([
    { id: 'hot', count: 99, computeCost: 100, sizeBytes: 10 },
    { id: 'cold', count: 1, computeCost: 1, sizeBytes: 100000 },
  ]);
  assert.ok(skewed.entropyBits < uniform.entropyBits);
  assert.deepEqual(skewed.memoize, ['hot']);
  assert.equal(entropyCachePlan([{ id: 'a', count: 0, computeCost: 1, sizeBytes: 1 }]).ok, false);
});
t('PID 예산: 여유 있으면 늘리고 초과하면 줄임', () => {
  const up = pidBudgetPlan({ targetMs: 16, samplesMs: [8, 8, 8], currentBudget: 100 });
  assert.ok(up.nextBudget > 100);
  const down = pidBudgetPlan({ targetMs: 16, samplesMs: [32, 32, 32], currentBudget: 100 });
  assert.ok(down.nextBudget < 100);
  const clamped = pidBudgetPlan({ targetMs: 16, samplesMs: [0, 0, 0, 0, 0, 0, 0, 0], currentBudget: 100, maxBudget: 120 });
  assert.equal(clamped.nextBudget, 120); assert.equal(clamped.saturated, true);
  assert.equal(pidBudgetPlan({ targetMs: 0, samplesMs: [1], currentBudget: 1 }).ok, false);
});
t('던지는 getter 미실행·sparse·프로토타입 키 거부', () => {
  let called = 0;
  const evil = {}; Object.defineProperty(evil, 'counters', { enumerable: true, get() { called += 1; throw new Error('x'); } });
  evil.receipts = []; evil.versions = {};
  assert.equal(mergeLedger(evil, L1).ok, false); assert.equal(called, 0);
  const sparse = []; sparse.length = 3;
  assert.equal(planDemand(sparse, ['a']).ok, false);
  assert.equal(applyZSet(JSON.parse('{"__proto__":1}'), {}).ok, false);
  assert.equal(pidBudgetPlan({ targetMs: Number.NaN, samplesMs: [1], currentBudget: 1 }).ok, false);
});

t('same receipt on two devices counted once', () => {
  const phone={counters:{phone:1},receipts:['tx1'],versions:{phone:1}};
  const pc={counters:{pc:1},receipts:['tx1'],versions:{pc:1}};
  const m=mergeLedger(phone,pc); assert.equal(m.canonicalTotal,1); assert.equal(m.counterTotal,2);
});
t('pid requires measurement, not default budget', () => {
  const r=pidBudgetPlan({targetMs:16,samplesMs:[8,32,8,32],currentBudget:100});
  assert.equal(r.requiresMeasurement,true); assert.equal(r.defaultGameBudget,false);
});

console.log(`\n${pass} pass, 0 fail`);
