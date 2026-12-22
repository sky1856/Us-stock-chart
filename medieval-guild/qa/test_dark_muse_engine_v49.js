import assert from 'node:assert/strict';
import {
  defineBlock, createBuiltinRegistry, planAssembly,
} from '../src/rpg/block_assembly_engine_v49.js';
import {
  MODULE_ID, MODULE_VERSION, BLOCK_META,
  DARK_MUSE_ENGINE, ENGINE_VERSION, ENGINE_FEATURES, EFFECT_WRITE_TARGETS,
  writeTargetsForEffect, validateExecutionWaves,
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
  assert.equal(DARK_MUSE_ENGINE.version, '49.2.1');
  assert.equal(ENGINE_VERSION, 'darkmuse-engine-v49.2.1');
  assert.ok(ENGINE_FEATURES.includes('parallel-waves'));
  assert.equal(MODULE_ID, 'dark_muse_engine_v49');
  assert.equal(MODULE_VERSION, '49.2.1');
  assert.equal(Object.isFrozen(BLOCK_META), true);
  assert.equal(BLOCK_META.moduleId, MODULE_ID);
  assert.equal(BLOCK_META.purity, 'pure');
  assert.deepEqual(writeTargetsForEffect('reward'), ['silver', 'receiptIds']);
  assert.deepEqual(writeTargetsForEffect('state'), ['state']);
  assert.deepEqual(writeTargetsForEffect('pure'), []);
  assert.equal(writeTargetsForEffect('bogus'), null);
  assert.equal(Object.isFrozen(EFFECT_WRITE_TARGETS.reward), true);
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

// DOT #452: 값 바인딩이 독립인 은화 보상 두 건은 같은 잔액·장부를 쓰므로
// 같은 웨이브에 배치되면 안 되고, 실행도 순차 커밋으로 확정돼야 한다.
const twoPaySteps = [
  { step: 'calc', block: 'double_amount', bind: { amount: '$input.amount' } },
  { step: 'pay_a', block: 'silver_reward', bind: { amount: { value: 10 }, event_id: { value: 'evt_a' } } },
  { step: 'pay_b', block: 'silver_reward', bind: { amount: { value: 15 }, event_id: { value: 'evt_b' } } },
];
const twoPayPlan = planAssembly(reg, twoPaySteps);
assert.equal(twoPayPlan.ok, true);

t('독립 보상 두 건은 같은 웨이브에 배치되지 않음(순차 커밋)', () => {
  const c = compileAssembly(reg, twoPayPlan);
  assert.equal(c.ok, true);
  assert.equal(c.parallelSafe, true);
  assert.deepEqual(c.commitOrder, ['pay_a', 'pay_b']);
  assert.deepEqual(c.writeTargets.pay_a, ['silver', 'receiptIds']);
  assert.deepEqual(c.writeTargets.pay_b, ['silver', 'receiptIds']);
  const waveOf = (name) => c.waves.findIndex((w) => w.includes(name));
  assert.notEqual(waveOf('pay_a'), waveOf('pay_b'));
  assert.ok(waveOf('pay_a') < waveOf('pay_b'));
  assert.equal(validateExecutionWaves(reg, twoPayPlan, c.waves).ok, true);
});

t('외부 웨이브 계획의 쓰기 충돌·의존 역전·중복/누락 거부', () => {
  const conflict = validateExecutionWaves(reg, twoPayPlan, [['calc', 'pay_a', 'pay_b']]);
  assert.equal(conflict.ok, false);
  assert.equal(conflict.reason, 'wave-write-conflict');
  assert.equal(conflict.target, 'silver');
  assert.deepEqual(conflict.steps, ['pay_a', 'pay_b']);
  assert.equal(validateExecutionWaves(reg, twoPayPlan, [['pay_a'], ['calc', 'pay_b']]).ok, true);
  assert.equal(validateExecutionWaves(reg, plan, [['pay', 'calc', 'side', 'unused']]).reason, 'wave-dependency-order');
  assert.equal(validateExecutionWaves(reg, twoPayPlan, [['calc', 'calc'], ['pay_a'], ['pay_b']]).reason, 'wave-plan-duplicate-step');
  assert.equal(validateExecutionWaves(reg, twoPayPlan, [['calc'], ['pay_a']]).reason, 'wave-plan-missing-step');
  assert.equal(validateExecutionWaves(reg, twoPayPlan, [['calc'], ['pay_a'], ['nope']]).reason, 'wave-plan-unknown-step');
  assert.equal(validateExecutionWaves(reg, twoPayPlan, 'nope').ok, false);
});

t('보상 두 건 실행: 순차 커밋으로 합산, 재실행 시 중복 지급 0', () => {
  const r = runAssemblyWithBudget(reg, twoPayPlan, { amount: 1 }, { silver: 100, receiptIds: [] }, {});
  assert.equal(r.ok, true);
  assert.equal(r.silver, 125);
  assert.equal(r.receiptIds.length, 2);
  assert.deepEqual(r.execution.commitOrder, ['pay_a', 'pay_b']);
  assert.equal(r.execution.parallelSafe, true);
  assert.deepEqual(r.trace.map((e) => e.step), ['calc', 'pay_a', 'pay_b']);
  const again = runAssemblyWithBudget(reg, twoPayPlan, { amount: 1 },
    { silver: r.silver, receiptIds: r.receiptIds }, {});
  assert.equal(again.ok, true);
  assert.equal(again.silver, 125);
  assert.equal(again.outputs.pay_a.paid, 0);
  assert.equal(again.outputs.pay_b.paid, 0);
});

t('state 단계도 보상과 직렬화, 알 수 없는 효과·중복 블록은 fail-closed', () => {
  const mark = defineBlock(
    { id: 'mark_state', labelKo: '상태 표시', effect: 'state', inputs: { amount: 'silver' }, outputs: { done: 'boolean' } },
    () => ({ ok: true, outputs: { done: true } }),
  ).block;
  const reg2 = createBuiltinRegistry([double, mark]);
  const mixed = planAssembly(reg2, [
    { step: 'mark', block: 'mark_state', bind: { amount: { value: 1 } } },
    { step: 'pay', block: 'silver_reward', bind: { amount: { value: 5 }, event_id: { value: 'evt_m' } } },
  ]);
  assert.equal(mixed.ok, true);
  const c = compileAssembly(reg2, mixed);
  assert.deepEqual(c.commitOrder, ['mark', 'pay']);
  assert.notEqual(
    c.waves.findIndex((w) => w.includes('mark')),
    c.waves.findIndex((w) => w.includes('pay')),
  );
  const bogus = { blocks: [{ id: 'x_block', labelKo: '엑스', effect: 'bogus', inputs: {}, outputs: { v: 'integer' }, run: () => ({ ok: true, outputs: { v: 1 } }) }] };
  assert.equal(compileAssembly(bogus, [{ step: 'x', block: 'x_block', bind: {} }]).ok, false);
  const dup = { blocks: [bogus.blocks[0], { ...bogus.blocks[0], effect: 'pure' }] };
  assert.equal(compileAssembly(dup, [{ step: 'x', block: 'x_block', bind: {} }]).ok, false);
});

t('deps 주입 실행기가 커밋 순서를 어기면 잔액·장부 원복(fail-closed)', () => {
  const outOfOrder = () => ({
    ok: true, outputs: {}, silver: 999, receiptIds: ['forged'],
    trace: [{ step: 'pay_b' }, { step: 'pay_a' }, { step: 'calc' }],
  });
  const r = runAssemblyWithBudget(reg, twoPayPlan, { amount: 1 },
    { silver: 100, receiptIds: ['keep'] }, {}, { runAssembly: outOfOrder });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'wave-commit-order-violation');
  assert.equal(r.silver, 100);
  assert.deepEqual(r.receiptIds, ['keep']);
  const throwing = () => { throw new Error('boom'); };
  const r2 = runAssemblyWithBudget(reg, twoPayPlan, { amount: 1 },
    { silver: 100, receiptIds: [] }, {}, { runAssembly: throwing });
  assert.equal(r2.ok, false);
  assert.equal(r2.silver, 100);
  assert.equal(runAssemblyWithBudget(reg, twoPayPlan, { amount: 1 }, {}, {}, { runAssembly: 42 }).reason, 'deps-shape');
});

console.log(`\n다크뮤즈엔진 v${DARK_MUSE_ENGINE.version} QA ${pass}/${pass} PASS`);
