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
  fingerprintFileContent, fingerprintBlueprint, learnFromOutcomes, describeAutomation,
  MAX_STATE_IDS, MAX_COMPLETED_IDS, MAX_PENDING_IDS, MAX_FAILURE_RECORDS,
  MAX_COMPLETED_REVISIONS, MAX_PATH_OWNERS, RUNNER_WRITE_CONTRACT,
  STATE_SNAPSHOT_MAX_ARRAY_LENGTH,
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
  assert.equal(AUTOMATION_VERSION, 'dark-muse-engine-v0.5.5');
  assert.equal(describeAutomation().version, AUTOMATION_VERSION);
  assert.equal(MODULE_ID, 'dark_muse_engine_automation_v50');
  assert.equal(MODULE_VERSION, '0.5.5');
  assert.equal(Object.isFrozen(BLOCK_META), true);
  assert.equal(BLOCK_META.lifecycle, 'plan-write-verify-qa-confirm');
  assert.deepEqual(createAutomationState().pendingIds, []);
  assert.deepEqual(createAutomationState().completedRevisions, {});
  assert.equal(MAX_STATE_IDS, 1000);
  assert.equal(MAX_COMPLETED_IDS, 1000);
  assert.equal(MAX_PENDING_IDS, 1000);
  assert.equal(MAX_FAILURE_RECORDS, 1000);
  assert.equal(MAX_COMPLETED_REVISIONS, 1000);
  assert.equal(STATE_SNAPSHOT_MAX_ARRAY_LENGTH, 2000);
  assert.equal(MAX_PATH_OWNERS, 1000);
  assert.equal(RUNNER_WRITE_CONTRACT.mode, 'new-file-only');
  assert.equal(RUNNER_WRITE_CONTRACT.defaultWriteMode, 'create-only');
  assert.deepEqual(createAutomationState().completedOwners, {});
  assert.deepEqual(createAutomationState().pendingOwners, {});
  assert.equal(describeAutomation().capacities.maxCompletedIds, 1000);
  assert.equal(describeAutomation().capacities.maxPathOwners, 1000);
  assert.ok(describeAutomation().lines.some((line) => line.includes('automation-state-capacity')));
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

t('P0 전역 경로충돌: same_file은 batchSize 1/50 모두 어느 하나도 생성 안 함', () => {
  const queue = [
    { ...catalogBp('first_cat'), fileBase: 'same_file' },
    { ...rewardBp('second_reward'), fileBase: 'same_file' },
    catalogBp('good_cat'),
  ];
  for (const batchSize of [1, 50]) {
    const plan = planAutomationRun(queue, null, { batchSize });
    assert.deepEqual(plan.ready.map((r) => r.id), ['good_cat']);
    assert.deepEqual(plan.invalid.map((x) => x.id).sort(), ['first_cat', 'second_reward']);
    assert.ok(plan.invalid.every((x) => x.reason === 'duplicate-file'));
    const r = runAutomation(queue, null, { batchSize });
    assert.equal(r.ok, true);
    assert.deepEqual(r.generatedIds, ['good_cat']);
    assert.equal(r.files.length, 2);
    assert.ok(r.files.every((f) => !f.path.includes('same_file')));
    assert.deepEqual(r.pending.items.map((item) => item.id), ['good_cat']);
    assert.deepEqual(r.batchFailures, []);
    assert.deepEqual([...r.nextState.pendingIds], ['good_cat']);
  }
  // 이미 완료된 다른 id와 같은 경로를 쓰는 ready 항목도 덮어쓰지 않는다.
  const blockedByCompleted = runAutomation(queue.slice(0, 2), {
    ...createAutomationState(), completedIds: ['first_cat'],
  }, { batchSize: 1 });
  assert.deepEqual(blockedByCompleted.generatedIds, []);
  assert.deepEqual(blockedByCompleted.invalid.map((x) => x.id), ['second_reward']);
  assert.equal(blockedByCompleted.invalid[0].reason, 'duplicate-file');
  const store = new Map();
  const executed = executeAutomationRun(queue, null, { batchSize: 1 }, memoryDeps(store));
  assert.deepEqual(executed.confirmedIds, ['good_cat']);
  assert.equal(store.size, 2);
  assert.ok([...store.keys()].every((path) => !path.includes('same_file')));
});

t('P0 revision: 동일 설계 skip, 같은 id 설계 변경 재생성, 구버전 legacy skip', () => {
  assert.equal(
    fingerprintBlueprint({ b: 1, a: { d: 2, c: 3 } }),
    fingerprintBlueprint({ a: { c: 3, d: 2 }, b: 1 }),
  );
  const store = new Map();
  const calls = [];
  const v1 = executeAutomationRun([rewardBp('rev_reward')], null, null, memoryDeps(store, calls));
  assert.deepEqual(v1.confirmedIds, ['rev_reward']);
  const revision1 = v1.nextState.completedRevisions.rev_reward;
  assert.equal(typeof revision1, 'string');
  const same = executeAutomationRun(
    [rewardBp('rev_reward')], JSON.parse(v1.checkpoint), null, memoryDeps(store, calls),
  );
  assert.deepEqual(same.generatedIds, []);
  assert.deepEqual(same.skipped, [{ id: 'rev_reward', reason: 'already-completed' }]);
  assert.equal(calls.length, 2);
  const changedBp = { ...rewardBp('rev_reward'), silverAmount: 11 };
  const changedPlan = runAutomation([changedBp], JSON.parse(v1.checkpoint));
  assert.deepEqual(changedPlan.generatedIds, ['rev_reward']);
  assert.deepEqual(changedPlan.skipped, []);
  assert.notEqual(changedPlan.pending.items[0].revision, revision1);
  assert.deepEqual(changedPlan.nextState.completedIds, []);
  assert.deepEqual(changedPlan.nextState.completedRevisions, {});
  assert.deepEqual(changedPlan.nextState.pendingIds, ['rev_reward']);
  const changed = executeAutomationRun(
    [changedBp], JSON.parse(v1.checkpoint), null, memoryDeps(store, calls),
  );
  assert.deepEqual(changed.confirmedIds, ['rev_reward']);
  assert.notEqual(changed.nextState.completedRevisions.rev_reward, revision1);
  const changedSame = runAutomation([changedBp], JSON.parse(changed.checkpoint));
  assert.deepEqual(changedSame.generatedIds, []);
  assert.equal(changedSame.skipped.length, 1);
  // 구버전 state(revision 없음)는 설계가 달라도 호환 skip + legacy 표기.
  const legacyState = { ...createAutomationState(), completedIds: ['rev_reward'] };
  delete legacyState.completedRevisions;
  const legacy = runAutomation([changedBp], legacyState);
  assert.deepEqual(legacy.generatedIds, []);
  assert.deepEqual(legacy.skipped, [
    { id: 'rev_reward', reason: 'already-completed', revision: 'legacy-missing' },
  ]);
});

t('P0 pending 전역 경로중복 거부', () => {
  const plan = runAutomation([catalogBp('pend_cat'), rewardBp('pend_reward')]);
  const tampered = JSON.parse(JSON.stringify(plan.pending));
  tampered.items[1].files = tampered.items[0].files;
  tampered.items[1].qaCommand = tampered.items[0].qaCommand;
  const r = confirmAutomationCompletion(tampered, [receiptFor(tampered.items[0])]);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'automation-pending-shape');
});

t('P0 용량: completed 500+1 성공 후 다음 plan 정상', () => {
  const state = {
    ...createAutomationState(),
    completedIds: Array.from({ length: 500 }, (_, i) => `done_${i}`),
  };
  const plan = runAutomation([catalogBp('cap_next_cat')], state);
  assert.equal(plan.ok, true);
  const confirmed = confirmAutomationCompletion(plan.pending, plan.pending.items.map(receiptFor));
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.nextState.completedIds.length, 501);
  const next = planAutomationRun(
    [catalogBp('cap_next_cat'), rewardBp('cap_after_reward')],
    JSON.parse(confirmed.checkpoint),
  );
  assert.equal(next.ok, true);
  assert.deepEqual(next.skipped, [{ id: 'cap_next_cat', reason: 'already-completed' }]);
  assert.deepEqual(next.ready.map((r) => r.id), ['cap_after_reward']);
});

t('P0 용량 초과 사전 거부: confirm/run 상태 불변, 파일 미반환', () => {
  const fullCompleted = Array.from({ length: 1000 }, (_, i) => `done_${i}`);
  const pending = {
    version: AUTOMATION_VERSION,
    ids: ['cap_new'],
    items: [{
      id: 'cap_new', kind: 'catalog', revision: '1:aaaaaaaa:bbbbbbbb',
      files: [
        { path: 'medieval-guild/src/rpg/cap_new_v49.js', fingerprint: '1:aaaaaaaa' },
        { path: 'medieval-guild/qa/test_cap_new_v49.js', fingerprint: '1:bbbbbbbb' },
      ],
      qaCommand: 'node medieval-guild/qa/test_cap_new_v49.js',
    }],
    state: {
      ...createAutomationState(),
      completedIds: fullCompleted,
      pendingIds: ['cap_new'],
    },
  };
  const rejected = confirmAutomationCompletion(pending, [receiptFor(pending.items[0])]);
  assert.equal(rejected.ok, false);
  assert.equal(rejected.reason, 'automation-state-capacity');
  assert.equal(rejected.nextState.completedIds.length, 1000);
  assert.deepEqual(rejected.nextState.pendingIds, ['cap_new']);
  // 상한을 이미 넘은 상태는 shape 영구중단이 아니라 capacity로 판정한다.
  const over = planAutomationRun([catalogBp('cap_next_cat')], {
    ...createAutomationState(),
    completedIds: [...fullCompleted, 'done_extra'],
  });
  assert.equal(over.ok, false);
  assert.equal(over.reason, 'automation-state-capacity');
  // run pending 상한: 생성분이 pending을 넘기면 파일 없이 거부.
  const pendingFull = runAutomation([catalogBp('cap_new_cat')], {
    ...createAutomationState(),
    pendingIds: Array.from({ length: 1000 }, (_, i) => `pend_${i}`),
  });
  assert.equal(pendingFull.ok, false);
  assert.equal(pendingFull.reason, 'automation-state-capacity');
  assert.deepEqual(pendingFull.files, []);
  assert.equal(pendingFull.nextState.pendingIds.length, 1000);
  // run failures 상한: 생성분이 쓰기·QA 실패로 failures에 넘어갈 경우까지
  // 포함해 사전 거부한다.
  const failuresFull = runAutomation([catalogBp('cap_new_cat')], {
    ...createAutomationState(),
    failures: Array.from({ length: 1000 }, (_, i) => (
      { id: `fail_${i}`, reason: 'batch-shape', attempts: 1 }
    )),
  });
  assert.equal(failuresFull.ok, false);
  assert.equal(failuresFull.reason, 'automation-state-capacity');
  assert.deepEqual(failuresFull.files, []);
  assert.equal(failuresFull.nextState.failures.length, 1000);
  // revisions 1000건 상태도 snapshot 키 상한에 걸리지 않는다.
  const revisionsFull = planAutomationRun([catalogBp('done_0')], {
    ...createAutomationState(),
    completedIds: fullCompleted,
    completedRevisions: Object.fromEntries(
      fullCompleted.map((id) => [id, '1:aaaaaaaa:bbbbbbbb']),
    ),
  });
  assert.equal(revisionsFull.ok, true);
  // 생명주기 실행은 완료 상한 초과 예정이면 파일 쓰기 전에 거부한다.
  const execStore = new Map();
  const execRejected = executeAutomationRun([catalogBp('cap_new_cat')], {
    ...createAutomationState(), completedIds: fullCompleted,
  }, null, memoryDeps(execStore));
  assert.equal(execRejected.ok, false);
  assert.equal(execRejected.reason, 'automation-state-capacity');
  assert.equal(execStore.size, 0);
  // 사전 거부 계약(DOT #453): 생성분이 pending으로 새지 않고 runs도
  // 오르지 않는다. 반환 state는 입력 checkpoint와 동일하다.
  assert.deepEqual(execRejected.generatedIds, []);
  assert.deepEqual(execRejected.pendingIds, []);
  assert.deepEqual(execRejected.stillPendingIds, []);
  assert.equal(execRejected.nextState.runs, 0);
  assert.deepEqual(execRejected.nextState.pendingIds, []);
  assert.equal(execRejected.nextState.completedIds.length, 1000);
  assert.deepEqual(JSON.parse(execRejected.checkpoint).pendingIds, []);
  assert.equal(JSON.parse(execRejected.checkpoint).runs, 0);
});

t('P0 운영 재개 소유권: 이전 설계도가 큐에 없어도 같은 경로 거부 (DOT #453)', () => {
  const store = new Map();
  const calls = [];
  const firstBp = { ...rewardBp('first'), fileBase: 'same_file' };
  const secondBp = { ...rewardBp('second'), silverAmount: 20, fileBase: 'same_file' };
  const first = executeAutomationRun([firstBp], null, null, memoryDeps(store, calls));
  assert.deepEqual(first.confirmedIds, ['first']);
  assert.equal(first.nextState.completedOwners.first.fileBase, 'same_file');
  assert.equal(
    first.nextState.completedOwners.first.revision,
    first.nextState.completedRevisions.first,
  );
  const moduleBefore = store.get('medieval-guild/src/rpg/same_file.js');
  assert.ok(moduleBefore.includes('\"first\"'));
  const callsBefore = calls.length;
  // 다음 실행에는 second만 전달한다. checkpoint 소유권이 충돌을 막아야 한다.
  const second = executeAutomationRun(
    [secondBp], JSON.parse(first.checkpoint), null, memoryDeps(store, calls),
  );
  assert.equal(second.ok, true);
  assert.deepEqual(second.confirmedIds, []);
  assert.deepEqual(second.generatedIds, []);
  assert.equal(second.invalid.length, 1);
  assert.equal(second.invalid[0].id, 'second');
  assert.equal(second.invalid[0].reason, 'duplicate-file');
  assert.equal(second.invalid[0].ownerId, 'first');
  assert.deepEqual(second.nextState.completedIds, ['first']);
  assert.equal(store.get('medieval-guild/src/rpg/same_file.js'), moduleBefore);
  assert.equal(calls.length, callsBefore);
  // pending 소유권도 checkpoint에 남아 다른 id 주장을 막는다.
  const pendingPlan = runAutomation([firstBp]);
  assert.equal(pendingPlan.nextState.pendingOwners.first.fileBase, 'same_file');
  const blockedByPending = runAutomation(
    [secondBp], JSON.parse(pendingPlan.checkpoint),
  );
  assert.deepEqual(blockedByPending.generatedIds, []);
  assert.equal(blockedByPending.invalid[0].reason, 'duplicate-file');
  assert.equal(blockedByPending.invalid[0].ownerId, 'first');
  // 같은 id의 pending 재개와 revision 변경 재생성은 자기 경로라 허용된다.
  const resumed = executeAutomationRun(
    [firstBp], JSON.parse(pendingPlan.checkpoint), null, memoryDeps(store, calls),
  );
  assert.deepEqual(resumed.confirmedIds, ['first']);
  const changed = executeAutomationRun(
    [{ ...firstBp, silverAmount: 11 }],
    JSON.parse(resumed.checkpoint), null, memoryDeps(store, calls),
  );
  assert.deepEqual(changed.confirmedIds, ['first']);
  // 같은 id의 fileBase 변경은 소유권 이전 절차 없이는 거부한다.
  const moved = runAutomation(
    [{ ...firstBp, fileBase: 'moved_file' }], JSON.parse(changed.checkpoint),
  );
  assert.deepEqual(moved.generatedIds, []);
  assert.equal(moved.invalid[0].reason, 'ownership-conflict');
  // 같은 fileBase를 다른 id가 주장하는 위조 checkpoint는 shape 거부.
  const forged = JSON.parse(changed.checkpoint);
  forged.pendingIds = ['second'];
  forged.pendingOwners = {
    second: { fileBase: 'same_file', revision: forged.completedOwners.first.revision },
  };
  assert.equal(runAutomation([secondBp], forged).ok, false);
});

t('P0 자기 엔진 fileBase는 execute에서 confirmed 도달 불가 (DOT #449/#453)', () => {
  const store = new Map();
  const calls = [];
  const r = executeAutomationRun(
    [{ ...rewardBp('self_engine'), fileBase: 'dark_muse_engine_automation_v50' }],
    null, null, memoryDeps(store, calls),
  );
  assert.equal(r.ok, true);
  assert.deepEqual(r.confirmedIds, []);
  assert.deepEqual(r.generatedIds, []);
  assert.equal(r.invalid[0].reason, 'blueprint-file-reserved');
  assert.equal(store.size, 0);
  assert.equal(calls.length, 0);
});

t('P0 기존 파일 신규-only: 소유권/신뢰 매니페스트 없이는 덮지 않음', () => {
  const bp = { ...rewardBp('existing_reward'), fileBase: 'existing_file' };
  const modulePath = 'medieval-guild/src/rpg/existing_file.js';
  const qaPath = 'medieval-guild/qa/test_existing_file.js';
  const store = new Map([[modulePath, 'original-module'], [qaPath, 'original-qa']]);
  const modes = [];
  const deps = {
    writeFile: (path, content, options) => {
      modes.push(options.mode); store.set(path, content);
    },
    verifyFile: (path) => store.get(path),
    runQa: () => true,
    fileExists: (path) => store.has(path),
  };
  const blocked = executeAutomationRun([bp], null, null, deps);
  assert.deepEqual(blocked.confirmedIds, []);
  assert.deepEqual(blocked.executionFailures, [
    { id: 'existing_reward', reason: 'existing-file-not-owned' },
  ]);
  assert.equal(store.get(modulePath), 'original-module');
  assert.equal(modes.length, 0);
  assert.deepEqual(blocked.nextState.pendingIds, ['existing_reward']);
  assert.equal(blocked.nextState.pendingOwners.existing_reward.fileBase, 'existing_file');
  // revision이 어긋난 매니페스트는 승인이 아니다.
  const revision = blocked.nextState.pendingOwners.existing_reward.revision;
  const stale = executeAutomationRun([bp], null, null, {
    ...deps,
    trustedOwnershipManifest: {
      entries: [modulePath, qaPath].map((path) => ({
        id: 'existing_reward', path, revision: '1:aaaaaaaa:bbbbbbbb',
      })),
    },
  });
  assert.deepEqual(stale.confirmedIds, []);
  assert.equal(store.get(modulePath), 'original-module');
  // id·path·revision이 일치하는 신뢰 매니페스트만 덮어쓰기를 허용한다.
  const approved = executeAutomationRun([bp], null, null, {
    ...deps,
    trustedOwnershipManifest: {
      entries: [modulePath, qaPath].map((path) => ({
        id: 'existing_reward', path, revision,
      })),
    },
  });
  assert.deepEqual(approved.confirmedIds, ['existing_reward']);
  assert.deepEqual(modes, ['overwrite-owned', 'overwrite-owned']);
  assert.notEqual(store.get(modulePath), 'original-module');
  // 신규 파일은 create-only 모드로 쓴다.
  const freshModes = [];
  const freshStore = new Map();
  const fresh = executeAutomationRun([rewardBp('fresh_reward')], null, null, {
    writeFile: (path, content, options) => {
      freshModes.push(options.mode); freshStore.set(path, content);
    },
    verifyFile: (path) => freshStore.get(path),
    runQa: () => true,
    fileExists: (path) => freshStore.has(path),
  });
  assert.deepEqual(fresh.confirmedIds, ['fresh_reward']);
  assert.deepEqual(freshModes, ['create-only', 'create-only']);
  assert.equal(fresh.writePolicy, 'new-file-only');
  // 쓰기 도중 중단 후 재개: checkpoint pending 소유권이 같은 id라
  // 이미 쓰인 자기 파일은 overwrite-owned로 다시 쓸 수 있다.
  const crashStore = new Map();
  let crashWrites = 0;
  const crashDeps = {
    writeFile: (path, content) => {
      crashWrites += 1;
      if (crashWrites === 2) throw new Error('crash');
      crashStore.set(path, content);
    },
    verifyFile: (path) => crashStore.get(path),
    runQa: () => true,
    fileExists: (path) => crashStore.has(path),
  };
  const crashed = executeAutomationRun([rewardBp('crash_reward')], null, null, crashDeps);
  assert.deepEqual(crashed.confirmedIds, []);
  assert.equal(crashStore.size, 1);
  const resumeModes = [];
  const resumed = executeAutomationRun(
    [rewardBp('crash_reward')], JSON.parse(crashed.checkpoint), null,
    {
      writeFile: (path, content, options) => {
        resumeModes.push(options.mode); crashStore.set(path, content);
      },
      verifyFile: (path) => crashStore.get(path),
      runQa: () => true,
      fileExists: (path) => crashStore.has(path),
    },
  );
  assert.deepEqual(resumed.confirmedIds, ['crash_reward']);
  assert.deepEqual(resumeModes, ['overwrite-owned', 'create-only']);
});

console.log(`PASS ${pass}`);
