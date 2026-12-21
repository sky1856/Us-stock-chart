import assert from 'node:assert/strict';
import {
  AUTOMATION_VERSION, createAutomationState, planAutomationRun,
  runAutomation, learnFromOutcomes, describeAutomation,
} from '../src/rpg/dark_muse_engine_automation_v50.js';

let pass = 0;
const t = (name, fn) => { fn(); pass += 1; console.log(`ok ${pass} - ${name}`); };

const catalogBp = (id) => ({
  id, labelKo: '자동 카탈로그', kind: 'catalog',
  items: [{ id: `${id}_item`, labelKo: '자동 아이템' }],
});
const rewardBp = (id) => ({
  id, labelKo: '자동 보상', kind: 'reward',
  silverAmount: 10, receiptPrefix: `${id}:`,
});

t('버전 명시', () => {
  assert.equal(AUTOMATION_VERSION, 'dark-muse-engine-v0.5.0');
  assert.equal(describeAutomation().version, AUTOMATION_VERSION);
});

t('큐 자동 생성+QA 명령+체크포인트', () => {
  const r = runAutomation([catalogBp('auto_cat'), rewardBp('auto_reward')]);
  assert.equal(r.ok, true);
  assert.deepEqual([...r.generatedIds].sort(), ['auto_cat', 'auto_reward']);
  assert.equal(r.files.length, 4);
  assert.equal(r.qaCommands.length, 2);
  assert.ok(r.qaCommands.every((c) => c.startsWith('node medieval-guild/qa/test_')));
  assert.equal(JSON.parse(r.checkpoint).completedIds.length, 2);
});

t('체크포인트 재개: 완료분 건너뜀, 중복 생성 없음', () => {
  const first = runAutomation([catalogBp('auto_cat')]);
  const second = runAutomation(
    [catalogBp('auto_cat'), rewardBp('auto_reward')],
    JSON.parse(first.checkpoint),
  );
  assert.equal(second.ok, true);
  assert.deepEqual(second.generatedIds, ['auto_reward']);
  assert.deepEqual(second.skipped, [{ id: 'auto_cat', reason: 'already-completed' }]);
  assert.equal(second.nextState.runs, 2);
});

t('무효 설계도 격리: 나머지는 계속', () => {
  const r = runAutomation([
    { id: 'bad_bp', labelKo: '불량', kind: 'reward', silverAmount: -1, receiptPrefix: 'bad:' },
    catalogBp('good_cat'),
  ]);
  assert.equal(r.ok, true);
  assert.deepEqual(r.generatedIds, ['good_cat']);
  assert.equal(r.invalid.length, 1);
  assert.equal(r.invalid[0].id, 'bad_bp');
});

t('우선순위+학습 가중치 정렬 결정론', () => {
  const queue = [
    { blueprint: catalogBp('low_cat'), priority: 0 },
    { blueprint: rewardBp('high_reward'), priority: 5 },
  ];
  const plan = planAutomationRun(queue);
  assert.equal(plan.ready[0].id, 'high_reward');
  const again = planAutomationRun(queue);
  assert.deepEqual(plan.ready, again.ready);
});

t('결과 학습: 성공 종류 가중치 상승, 실패 하락, 클램프', () => {
  const learned = learnFromOutcomes(createAutomationState(), [
    { kind: 'catalog', ok: true },
    { kind: 'reward', ok: false },
  ]);
  assert.equal(learned.ok, true);
  assert.ok(learned.weights.catalog > 1);
  assert.ok(learned.weights.reward < 1);
  const many = learnFromOutcomes(learned.state,
    Array.from({ length: 50 }, () => ({ kind: 'catalog', ok: true })));
  assert.equal(many.weights.catalog, 2);
});

t('데드레터: 재시도 상한 초과분 분리', () => {
  const state = {
    ...createAutomationState(),
    failures: [{ id: 'auto_cat', reason: 'batch-shape', attempts: 3 }],
  };
  const plan = planAutomationRun([catalogBp('auto_cat'), rewardBp('auto_reward')], state);
  assert.deepEqual(plan.deadLetter.map((d) => d.id), ['auto_cat']);
  assert.deepEqual(plan.ready.map((r) => r.id), ['auto_reward']);
});

t('배치 분할 계획', () => {
  const queue = Array.from({ length: 5 }, (_, i) => catalogBp(`batch_cat_${i}`));
  const plan = planAutomationRun(queue, null, { batchSize: 2 });
  assert.deepEqual(plan.batches.map((b) => b.length), [2, 2, 1]);
});

t('던지는 getter 미실행·위조 상태 거부', () => {
  let called = 0;
  const evil = {};
  Object.defineProperty(evil, 'blueprint', {
    enumerable: true,
    get() { called += 1; throw new Error('x'); },
  });
  assert.equal(runAutomation([evil]).ok, false);
  assert.equal(called, 0);
  assert.equal(runAutomation([catalogBp('auto_cat')], { weights: { catalog: 99 } }).ok, false);
  assert.equal(runAutomation('nope').ok, false);
  assert.equal(runAutomation([]).ok, false);
});

console.log(`PASS ${pass}`);
