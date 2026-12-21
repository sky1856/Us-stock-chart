import assert from 'node:assert/strict';
import {
  defineBlock, createBuiltinRegistry, planAssembly,
} from '../src/rpg/block_assembly_engine_v49.js';
import {
  DARK_MUSE_ENGINE, ENGINE_VERSION, ENGINE_FEATURES,
  checkEngineCompatibility, compileAssembly, pruneAssembly,
  fingerprintAssembly, planIncrementalRun, runAssemblyWithBudget,
  planCheckpoint, restoreCheckpoint,
} from '../src/rpg/dark_muse_engine_v49.js';

let pass = 0;
const t = (name, fn) => { fn(); pass += 1; console.log(`ok ${pass} - ${name}`); };

const double = defineBlock(
  { id: 'double_amount', labelKo: '두 배', inputs: { amount: 'silver' }, outputs: { amount: 'silver' } },
  ({ amount }) => ({ ok: true, outputs: { amount: amount * 2 } }),
).block;
const plus = defineBlock(
  { id: 'plus_one', labelKo: '일 더하기', inputs: { amount: 'silver' }, outputs: { amount: 'silver' } },
  ({ amount }) => ({ ok: true, outputs: { amount: amount + 1 } }),
).block;
const reg = createBuiltinRegistry([double, plus]);
assert.equal(reg.ok, true);

// calc·side는 서로 독립(병렬), pay는 calc에 의존, unused는 아무도 안 씀
const steps = [
  { step: 'calc', block: 'double_amount', bind: { amount: '$input.amount' } },
  { step: 'side', block: 'plus_one', bind: { amount: '$input.amount' } },
  { step: 'unused', block: 'plus_one', bind: { amount: 'side.amount' } },
  { step: 'pay', block: 'silver_reward', bind: { amount: 'calc.amount', event_id: '$input.event_id' } },
];
const plan = planAssembly(reg, steps);
assert.equal(plan.ok, true);
const input = { amount: 10, event_id: 'evt_1' };

t('버전 명시', () => {
  assert.equal(DARK_MUSE_ENGINE.name, '다크뮤즈엔진');
  assert.equal(DARK_MUSE_ENGINE.version, '49.2.0');
  assert.equal(ENGINE_VERSION, 'darkmuse-engine-v49.2.0');
  assert.ok(ENGINE_FEATURES.includes('parallel-waves'));
});
t('버전 호환', () => {
  assert.equal(checkEngineCompatibility('49.0.0').ok, true);
  assert.equal(checkEngineCompatibility('49.2.9').ok, true);
  assert.equal(checkEngineCompatibility('49.3.0').reason, 'version-too-new');
  assert.equal(checkEngineCompatibility('50.0.0').reason, 'version-major-mismatch');
  assert.equal(checkEngineCompatibility('v49').ok, false);
  assert.equal(checkEngineCompatibility(null).ok, false);
});
t('병렬 웨이브 컴파일', () => {
  const c = compileAssembly(reg, plan);
  assert.equal(c.ok, true);
  assert.deepEqual(c.waves[0], ['calc', 'side']);
  assert.deepEqual(c.waves[1], ['unused', 'pay']);
  assert.equal(c.maxParallelism, 2);
  assert.equal(c.criticalPath, 2);
  assert.equal(c.effectCounts.reward, 1);
  assert.ok(c.estimatedCost > c.stepCount);
});
t('가지치기: 안 쓰는 순수 단계 제거, 보상 단계 보존', () => {
  const p = pruneAssembly(reg, plan, ['calc.amount']);
  assert.equal(p.ok, true);
  assert.deepEqual(p.removedSteps.sort(), ['side', 'unused']);
  assert.ok(p.steps.some((s) => s.step === 'pay'));
  assert.equal(pruneAssembly(reg, plan, ['nope.amount']).ok, false);
  assert.equal(pruneAssembly(reg, plan, []).ok, false);
});
t('지문 결정론·입력 변경 감지', () => {
  const a = fingerprintAssembly(reg, plan, input);
  const b = fingerprintAssembly(reg, plan, { ...input });
  assert.deepEqual(a.fingerprints, b.fingerprints);
  const c = fingerprintAssembly(reg, plan, { ...input, amount: 11 });
  assert.notEqual(a.fingerprints.calc, c.fingerprints.calc);
  assert.notEqual(a.fingerprints.pay, c.fingerprints.pay);
});
t('증분 실행: 같은 입력이면 순수 단계 건너뜀, 보상 단계는 항상 실행', () => {
  const first = planIncrementalRun(reg, plan, input, {});
  assert.deepEqual(first.skipSteps, []);
  const second = planIncrementalRun(reg, plan, input, first.fingerprints);
  assert.deepEqual(second.runSteps, ['pay']);
  assert.deepEqual(second.skipSteps.sort(), ['calc', 'side', 'unused']);
  const changed = planIncrementalRun(reg, plan, { ...input, amount: 99 }, first.fingerprints);
  assert.deepEqual(changed.skipSteps, []);
});
t('예산 가드', () => {
  assert.equal(runAssemblyWithBudget(reg, plan, input, { silver: 100, receiptIds: [] }, { maxSteps: 2 }).reason, 'budget-steps-exceeded');
  assert.equal(runAssemblyWithBudget(reg, plan, input, { silver: 100, receiptIds: [] }, { maxCost: 1 }).reason, 'budget-cost-exceeded');
  assert.equal(runAssemblyWithBudget(reg, plan, input, {}, { maxSteps: 0 }).ok, false);
});
t('예산 내 실행 + 중복 영수증 지급 0', () => {
  const r1 = runAssemblyWithBudget(reg, plan, input, { silver: 100, receiptIds: [] }, { maxSteps: 10, maxCost: 100 });
  assert.equal(r1.ok, true);
  assert.equal(r1.engine, ENGINE_VERSION);
  assert.equal(r1.silver, 120);
  assert.equal(r1.outputs.pay.paid, 20);
  const r2 = runAssemblyWithBudget(reg, plan, input, { silver: r1.silver, receiptIds: r1.receiptIds }, {});
  assert.equal(r2.ok, true);
  assert.equal(r2.silver, 120);
  assert.equal(r2.outputs.pay.paid, 0);
  assert.equal(r2.outputs.pay.requested, 20);
});
t('체크포인트 무결성', () => {
  const r = runAssemblyWithBudget(reg, plan, input, { silver: 287.20896, receiptIds: [] }, {});
  const cp = planCheckpoint(r);
  assert.equal(cp.ok, true);
  const restored = restoreCheckpoint(cp);
  assert.equal(restored.ok, true);
  assert.equal(restored.silver, r.silver);
  const tampered = { checkpoint: { ...cp.checkpoint, silver: 999999 } };
  assert.equal(restoreCheckpoint(tampered).reason, 'checkpoint-checksum-mismatch');
  assert.equal(planCheckpoint({ ok: false }).ok, false);
  assert.equal(restoreCheckpoint(null).ok, false);
});
t('던지는 getter 미실행·위조 입력 거부', () => {
  let calls = 0;
  const evil = {};
  Object.defineProperty(evil, 'amount', { enumerable: true, get() { calls += 1; throw new Error('boom'); } });
  const r = fingerprintAssembly(reg, plan, evil);
  assert.equal(calls, 0);
  assert.equal(typeof r.ok, 'boolean');
  assert.equal(compileAssembly(null, plan).ok, false);
  assert.equal(compileAssembly(reg, null).ok, false);
});

console.log(`\n다크뮤즈엔진 v${DARK_MUSE_ENGINE.version} QA ${pass}/${pass} PASS`);
