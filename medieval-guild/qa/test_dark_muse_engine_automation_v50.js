import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as engine from '../src/rpg/block_assembly_engine_v49.js';
import {
  MODULE_ID, MODULE_VERSION, BLOCK_META,
  AUTOMATION_VERSION, createAutomationState, planAutomationRun,
  runAutomation, confirmAutomationCompletion, executeAutomationRun,
  fingerprintFileContent, learnFromOutcomes, describeAutomation,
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
  assert.equal(AUTOMATION_VERSION, 'dark-muse-engine-v0.5.3');
  assert.equal(describeAutomation().version, AUTOMATION_VERSION);
  assert.equal(MODULE_ID, 'dark_muse_engine_automation_v50');
  assert.equal(MODULE_VERSION, '0.5.3');
  assert.equal(Object.isFrozen(BLOCK_META), true);
  assert.equal(BLOCK_META.lifecycle, 'plan-write-verify-qa-confirm');
  assert.deepEqual(createAutomationState().pendingIds, []);
});

t('큐 자동 생성+QA 명령+체크포인트(생성만으로는 완료 아님)', () => {
  const r = runAutomation([catalogBp('auto_cat'), rewardBp('auto_reward')]);
  assert.equal(r.ok, true);
  assert.deepEqual([...r.generatedIds].sort(), ['auto_cat', 'auto_reward']);
  assert.equal(r.files.length, 4);
  assert.equal(r.qaCommands.length, 2);
  assert.ok(r.qaCommands.every((c) => c.startsWith('node medieval-guild/qa/test_')));
  const checkpoint = JSON.parse(r.checkpoint);
  assert.deepEqual(checkpoint.completedIds, []);
  assert.deepEqual([...checkpoint.pendingIds].sort(), ['auto_cat', 'auto_reward']);
  assert.equal(r.completion, 'pending-write-verify-qa');
  assert.equal(r.pending.items.length, 2);
  assert.ok(r.pending.items.every((item) => item.files.length === 2
    && item.files.every((f) => typeof f.fingerprint === 'string')));
});

t('체크포인트 재개: 쓰기 전 중단분은 건너뛰지 않고 다시 생성', () => {
  const first = runAutomation([catalogBp('auto_cat')]);
  // 파일 쓰기·QA 없이 반환 체크포인트만 저장된 상태로 재개한다.
  const second = runAutomation(
    [catalogBp('auto_cat'), rewardBp('auto_reward')],
    JSON.parse(first.checkpoint),
  );
  assert.equal(second.ok, true);
  assert.deepEqual([...second.generatedIds].sort(), ['auto_cat', 'auto_reward']);
  assert.deepEqual(second.skipped, []);
  assert.equal(second.files.length, 4);
  const firstPaths = first.files.map((f) => f.path).sort();
  const secondPaths = second.files.map((f) => f.path);
  assert.ok(firstPaths.every((path) => secondPaths.includes(path)));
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

const receiptFor = (item) => ({
  id: item.id,
  files: item.files.map((f) => ({
    path: f.path, fingerprint: f.fingerprint, saved: true, verified: true,
  })),
  qaOk: true,
});
const memoryDeps = (store, calls = []) => ({
  writeFile: (path, content) => { calls.push(path); store.set(path, content); },
  verifyFile: (path) => store.get(path),
  runQa: () => true,
});

t('완료 확인: 저장+검증+QA 영수증이 있어야만 completed 기록', () => {
  const plan = runAutomation([catalogBp('auto_cat'), rewardBp('auto_reward')]);
  const none = confirmAutomationCompletion(plan.pending, []);
  assert.equal(none.ok, true);
  assert.deepEqual(none.confirmedIds, []);
  assert.deepEqual([...none.stillPendingIds].sort(), ['auto_cat', 'auto_reward']);
  assert.deepEqual(none.nextState.completedIds, []);
  const partial = confirmAutomationCompletion(plan.pending, [receiptFor(plan.pending.items[0])]);
  assert.equal(partial.ok, true);
  assert.deepEqual(partial.confirmedIds, [plan.pending.items[0].id]);
  assert.equal(partial.stillPendingIds.length, 1);
  assert.deepEqual(partial.nextState.completedIds, partial.confirmedIds);
  const all = confirmAutomationCompletion(plan.pending, plan.pending.items.map(receiptFor));
  assert.equal(all.ok, true);
  assert.equal(all.nextState.completedIds.length, 2);
  assert.deepEqual(all.nextState.pendingIds, []);
  const resumed = runAutomation(
    [catalogBp('auto_cat'), rewardBp('auto_reward')],
    JSON.parse(all.checkpoint),
  );
  assert.deepEqual(resumed.generatedIds, []);
  assert.equal(resumed.skipped.length, 2);
});

t('위조·불일치 영수증은 fail-closed, 상태 불변', () => {
  const plan = runAutomation([catalogBp('auto_cat')]);
  const good = receiptFor(plan.pending.items[0]);
  const cases = [
    { ...good, qaOk: false },
    { ...good, files: good.files.slice(0, 1) },
    { ...good, files: good.files.map((f, i) => (i === 0 ? { ...f, fingerprint: '0:deadbeef' } : f)) },
    { ...good, files: good.files.map((f, i) => (i === 0 ? { ...f, saved: false } : f)) },
    { ...good, files: good.files.map((f, i) => (i === 0 ? { ...f, verified: false } : f)) },
    { ...good, id: 'unknown_id' },
  ];
  for (const receipt of cases) {
    const r = confirmAutomationCompletion(plan.pending, [receipt]);
    assert.equal(r.ok, false);
    assert.deepEqual(r.nextState.completedIds, []);
    assert.deepEqual(r.nextState.pendingIds, ['auto_cat']);
  }
  assert.equal(confirmAutomationCompletion(null, []).ok, false);
  assert.equal(confirmAutomationCompletion(plan.pending, 'nope').ok, false);
  assert.equal(fingerprintFileContent(42), null);
  assert.equal(
    fingerprintFileContent(plan.files[0].content),
    plan.pending.items[0].files.find((f) => f.path === plan.files[0].path).fingerprint,
  );
});

t('생명주기 실행: 쓰기+검증+QA 후 완료, 재개 시 중복 쓰기 없음', () => {
  const store = new Map();
  const calls = [];
  const r = executeAutomationRun(
    [catalogBp('auto_cat'), rewardBp('auto_reward')], null, null, memoryDeps(store, calls),
  );
  assert.equal(r.ok, true);
  assert.equal(r.confirmedIds.length, 2);
  assert.deepEqual(r.stillPendingIds, []);
  assert.equal(store.size, 4);
  assert.equal(calls.length, 4);
  const callsBefore = calls.length;
  const resumed = executeAutomationRun(
    [catalogBp('auto_cat'), rewardBp('auto_reward')],
    JSON.parse(r.checkpoint), null, memoryDeps(store, calls),
  );
  assert.deepEqual(resumed.confirmedIds, []);
  assert.equal(resumed.skipped.length, 2);
  assert.equal(calls.length, callsBefore);
});

t('파일 쓰기 도중 중단 -> 재개 시 두 파일 모두 다시 쓰고 완료', () => {
  const store = new Map();
  let writes = 0;
  const crashing = {
    writeFile: (path, content) => {
      writes += 1;
      if (writes === 2) throw new Error('crash before second file');
      store.set(path, content);
    },
    verifyFile: (path) => store.get(path),
    runQa: () => true,
  };
  const crashed = executeAutomationRun([catalogBp('auto_cat')], null, null, crashing);
  assert.equal(crashed.ok, true);
  assert.deepEqual(crashed.confirmedIds, []);
  assert.deepEqual(crashed.stillPendingIds, ['auto_cat']);
  assert.deepEqual(crashed.executionFailures, [{ id: 'auto_cat', reason: 'write-interrupted' }]);
  assert.deepEqual(JSON.parse(crashed.checkpoint).completedIds, []);
  assert.deepEqual(JSON.parse(crashed.checkpoint).pendingIds, ['auto_cat']);
  const calls = [];
  const resumed = executeAutomationRun(
    [catalogBp('auto_cat')], JSON.parse(crashed.checkpoint), null, memoryDeps(store, calls),
  );
  assert.equal(resumed.ok, true);
  assert.deepEqual(resumed.confirmedIds, ['auto_cat']);
  assert.deepEqual(resumed.skipped, []);
  assert.equal(calls.length, 2);
  assert.equal(store.size, 2);
  const done = executeAutomationRun(
    [catalogBp('auto_cat')], JSON.parse(resumed.checkpoint), null, memoryDeps(store, calls),
  );
  assert.deepEqual(done.skipped, [{ id: 'auto_cat', reason: 'already-completed' }]);
  assert.equal(calls.length, 2);
});

t('검증 불일치·QA 실패·deps 누락은 완료로 기록하지 않음', () => {
  const store = new Map();
  const badVerify = {
    writeFile: (path, content) => store.set(path, content),
    verifyFile: () => 'tampered',
    runQa: () => true,
  };
  const r1 = executeAutomationRun([catalogBp('auto_cat')], null, null, badVerify);
  assert.deepEqual(r1.confirmedIds, []);
  assert.equal(r1.executionFailures[0].reason, 'write-verify-failed');
  assert.deepEqual(r1.nextState.completedIds, []);
  const badQa = { ...memoryDeps(new Map()), runQa: () => false };
  const r2 = executeAutomationRun([catalogBp('auto_cat')], null, null, badQa);
  assert.deepEqual(r2.confirmedIds, []);
  assert.equal(r2.executionFailures[0].reason, 'qa-failed');
  assert.equal(r2.nextState.failures[0].attempts, 1);
  assert.equal(executeAutomationRun([catalogBp('auto_cat')], null, null, null).reason, 'automation-deps-shape');
  assert.equal(executeAutomationRun([catalogBp('auto_cat')], null, null, { writeFile: () => {} }).ok, false);
});

const assemblyBp = {
  id: 'auto_reward_assembly', labelKo: '자동 보상 조립', kind: 'assembly',
  steps: [
    { step: 'pay', block: 'silver_reward', bind: { amount: { value: 30 }, event_id: '$input.event_id' } },
  ],
};

t('조립형: deps 없으면 큐에서 deps-missing, 같은 deps를 주면 검증·생성 통과', () => {
  const noDeps = runAutomation([assemblyBp]);
  assert.equal(noDeps.ok, true);
  assert.deepEqual(noDeps.generatedIds, []);
  assert.deepEqual(noDeps.invalid, [{ id: 'auto_reward_assembly', reason: 'deps-missing' }]);
  const plan = planAutomationRun([assemblyBp], null, null, engine);
  assert.deepEqual(plan.ready.map((r) => r.id), ['auto_reward_assembly']);
  assert.deepEqual(plan.invalid, []);
  const nested = runAutomation([assemblyBp], null, null, { assembly: engine });
  assert.equal(nested.ok, true);
  assert.deepEqual(nested.generatedIds, ['auto_reward_assembly']);
  assert.equal(nested.files.length, 2);
  assert.deepEqual(nested.invalid, []);
  assert.deepEqual(nested.batchFailures, []);
});

t('스택 고정: 조립형 생성->저장->생성 QA 실제 실행->완료 확인', () => {
  const root = mkdtempSync(join(tmpdir(), 'darkmuse-stack-'));
  try {
    // 생성 모듈/QA가 상대 import하는 스택 파일(코어·조립 엔진)을 같은 구조로 둔다.
    const here = dirname(fileURLToPath(import.meta.url));
    for (const name of ['common_module_core_v49.js', 'block_assembly_engine_v49.js']) {
      const dest = join(root, 'medieval-guild/src/rpg', name);
      mkdirSync(dirname(dest), { recursive: true });
      copyFileSync(join(here, '../src/rpg', name), dest);
    }
    // ESM 범위는 qa/·src/rpg/ 스코프 package.json만으로 재현한다.
    // 루트 medieval-guild/package.json(type=module)은 기존 CJS 호출자
    // (require/__dirname)를 깨뜨리므로 두지 않는다 (DOT 7980092711).
    mkdirSync(join(root, 'medieval-guild/qa'), { recursive: true });
    copyFileSync(join(here, 'package.json'), join(root, 'medieval-guild/qa/package.json'));
    copyFileSync(join(here, '../src/rpg/package.json'), join(root, 'medieval-guild/src/rpg/package.json'));
    assert.equal(JSON.parse(readFileSync(join(here, 'package.json'), 'utf8')).type, 'module');
    assert.equal(JSON.parse(readFileSync(join(here, '../src/rpg/package.json'), 'utf8')).type, 'module');
    const deps = {
      ...engine,
      writeFile: (path, content) => {
        const dest = join(root, path);
        mkdirSync(dirname(dest), { recursive: true });
        writeFileSync(dest, content);
      },
      verifyFile: (path) => readFileSync(join(root, path), 'utf8'),
      runQa: (command) => {
        const qaPath = command.replace(/^node /, '');
        execFileSync(process.execPath, [join(root, qaPath)], { stdio: 'pipe' });
        return true;
      },
    };
    const r = executeAutomationRun([assemblyBp], null, null, deps);
    assert.equal(r.ok, true);
    assert.deepEqual(r.generatedIds, ['auto_reward_assembly']);
    assert.deepEqual(r.confirmedIds, ['auto_reward_assembly']);
    assert.deepEqual(r.stillPendingIds, []);
    assert.deepEqual(r.executionFailures, []);
    assert.deepEqual(JSON.parse(r.checkpoint).completedIds, ['auto_reward_assembly']);
    const resumed = executeAutomationRun(
      [assemblyBp], JSON.parse(r.checkpoint), null, deps,
    );
    assert.deepEqual(resumed.skipped, [{ id: 'auto_reward_assembly', reason: 'already-completed' }]);
    assert.deepEqual(resumed.confirmedIds, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

console.log(`PASS ${pass}`);
