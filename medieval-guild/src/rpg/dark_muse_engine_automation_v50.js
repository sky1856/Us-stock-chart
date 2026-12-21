// dark_muse_engine_automation_v50.js — 다크뮤즈엔진 자동화 레이어 (신규, 본편 미연결)
//
// 블록공장(#449) 위에 얹는 자동화: 설계도 큐를 넣으면
// 1) 완료 체크포인트를 건너뛰고(재개), 2) 실패 1건이 전체를 막지 않게 격리하고,
// 3) 최대 50건씩 자동 배치로 찍고, 4) QA 실행 명령 매니페스트를 만들고,
// 5) 실행 결과(성공/실패)를 온라인 학습해 종류별 우선순위 가중치를 조정한다.
// 학습은 가벼운 온라인 로지스틱식 가중치 갱신이다. 외부 모델·네트워크 없이
// 결정론적으로 동작하며, 같은 큐+상태는 항상 같은 계획을 낸다.
// 순수 ES module: DOM/Math.random/네트워크/파일시스템 접근 없음.
// 파일 쓰기·QA 실행·PR 생성은 호출 측(자동화 러너) 몫이고, 이 모듈은 계획과
// 생성 결과·다음 체크포인트만 반환한다.

import {
  VERIFICATION_LEVELS, snapshotData, isPlainObject, isId, isInt,
  isFiniteNumber, fail, clampNumber,
} from './common_module_core_v49.js';
import {
  FACTORY_VERSION, BLUEPRINT_KINDS, MAX_BATCH,
  validateBlueprint, generateBatch,
} from './block_factory_generator_v49.js';

export { VERIFICATION_LEVELS };
export const ENGINE_NAME_KO = '다크뮤즈엔진';
export const AUTOMATION_VERSION = 'dark-muse-engine-v0.5.0';
export const MAX_QUEUE = 500;
export const DEFAULT_MAX_RETRIES = 2;
const WEIGHT_MIN = 0.5;
const WEIGHT_MAX = 2;
const LEARNING_RATE = 0.1;

function defaultWeights() {
  return Object.fromEntries(BLUEPRINT_KINDS.map((kind) => [kind, 1]));
}

export function createAutomationState() {
  return Object.freeze({
    version: AUTOMATION_VERSION,
    completedIds: Object.freeze([]),
    failures: Object.freeze([]), // [{id, reason, attempts}]
    weights: Object.freeze(defaultWeights()),
    runs: 0,
  });
}

function normalizeState(raw) {
  if (raw === undefined || raw === null) return { ok: true, state: createAutomationState() };
  const snap = snapshotData(raw, { maxArrayLength: MAX_QUEUE, maxDepth: 6 });
  if (!snap.ok || !isPlainObject(snap.value)) return fail('automation-state-shape');
  const s = snap.value;
  const completedIds = s.completedIds ?? [];
  const failures = s.failures ?? [];
  const weightsIn = s.weights ?? {};
  if (!Array.isArray(completedIds) || !completedIds.every((id) => isId(id))
    || new Set(completedIds).size !== completedIds.length
    || !Array.isArray(failures) || !isPlainObject(weightsIn)
    || !isInt(s.runs ?? 0, 0, 1000000)) return fail('automation-state-shape');
  const weights = defaultWeights();
  for (const kind of BLUEPRINT_KINDS) {
    const w = weightsIn[kind] ?? 1;
    if (!isFiniteNumber(w, WEIGHT_MIN, WEIGHT_MAX)) return fail('automation-state-shape');
    weights[kind] = w;
  }
  const cleanFailures = [];
  for (const f of failures) {
    if (!isPlainObject(f) || !isId(f.id) || typeof f.reason !== 'string'
      || f.reason.length === 0 || f.reason.length > 80
      || !isInt(f.attempts, 1, 100)) return fail('automation-state-shape');
    cleanFailures.push({ id: f.id, reason: f.reason, attempts: f.attempts });
  }
  if (new Set(cleanFailures.map((f) => f.id)).size !== cleanFailures.length) {
    return fail('automation-state-shape');
  }
  return {
    ok: true,
    state: {
      version: AUTOMATION_VERSION,
      completedIds: completedIds.slice(),
      failures: cleanFailures,
      weights,
      runs: s.runs ?? 0,
    },
  };
}

function normalizeOptions(raw) {
  if (raw === undefined || raw === null) {
    return { ok: true, options: { maxRetries: DEFAULT_MAX_RETRIES, batchSize: MAX_BATCH } };
  }
  const snap = snapshotData(raw);
  if (!snap.ok || !isPlainObject(snap.value)) return fail('automation-options-shape');
  const maxRetries = snap.value.maxRetries ?? DEFAULT_MAX_RETRIES;
  const batchSize = snap.value.batchSize ?? MAX_BATCH;
  if (!isInt(maxRetries, 0, 10) || !isInt(batchSize, 1, MAX_BATCH)) {
    return fail('automation-options-shape');
  }
  return { ok: true, options: { maxRetries, batchSize } };
}

// 큐 항목: {blueprint, priority?(정수 -100..100)} 또는 설계도 자체.
// 우선순위 점수 = priority + 종류 가중치*10. 동점이면 id 오름차순(결정론).
function normalizeQueue(rawQueue, state, options) {
  const snap = snapshotData(rawQueue, { maxArrayLength: MAX_QUEUE, maxDepth: 10 });
  if (!snap.ok || !Array.isArray(snap.value) || snap.value.length === 0) {
    return fail('automation-queue-shape');
  }
  const completed = new Set(state.completedIds);
  const failureById = new Map(state.failures.map((f) => [f.id, f]));
  const seen = new Set();
  const ready = [];
  const skipped = [];
  const deadLetter = [];
  const invalid = [];
  for (const entry of snap.value) {
    const wrapped = isPlainObject(entry) && isPlainObject(entry.blueprint);
    const blueprint = wrapped ? entry.blueprint : entry;
    const priority = wrapped ? (entry.priority ?? 0) : 0;
    if (!isInt(priority, -100, 100)) {
      invalid.push({ id: null, reason: 'automation-priority-shape' });
      continue;
    }
    const checked = validateBlueprint(blueprint);
    if (!checked.ok) {
      const id = isPlainObject(blueprint) && isId(blueprint.id) ? blueprint.id : null;
      invalid.push({ id, reason: checked.reason });
      continue;
    }
    const bp = checked.blueprint;
    if (seen.has(bp.id)) {
      invalid.push({ id: bp.id, reason: 'duplicate-blueprint' });
      continue;
    }
    seen.add(bp.id);
    if (completed.has(bp.id)) {
      skipped.push({ id: bp.id, reason: 'already-completed' });
      continue;
    }
    const prior = failureById.get(bp.id);
    if (prior && prior.attempts > options.maxRetries) {
      deadLetter.push({ id: bp.id, reason: prior.reason, attempts: prior.attempts });
      continue;
    }
    ready.push({
      blueprint: bp,
      priority,
      score: priority + state.weights[bp.kind] * 10,
      attempts: prior ? prior.attempts : 0,
    });
  }
  ready.sort((a, b) => (b.score - a.score)
    || (a.blueprint.id < b.blueprint.id ? -1 : 1));
  return { ok: true, ready, skipped, deadLetter, invalid };
}

// 실행 계획만 세운다(생성 없음): 배치 분할·건너뜀·데드레터·무효 격리 확인용.
export function planAutomationRun(rawQueue, rawState, rawOptions) {
  const stateResult = normalizeState(rawState);
  if (!stateResult.ok) return stateResult;
  const optionsResult = normalizeOptions(rawOptions);
  if (!optionsResult.ok) return optionsResult;
  const queue = normalizeQueue(rawQueue, stateResult.state, optionsResult.options);
  if (!queue.ok) return queue;
  const batches = [];
  for (let i = 0; i < queue.ready.length; i += optionsResult.options.batchSize) {
    batches.push(queue.ready.slice(i, i + optionsResult.options.batchSize)
      .map((item) => item.blueprint.id));
  }
  return {
    ok: true,
    version: AUTOMATION_VERSION,
    factory: FACTORY_VERSION,
    batches,
    ready: queue.ready.map((item) => ({
      id: item.blueprint.id, kind: item.blueprint.kind,
      score: item.score, attempts: item.attempts,
    })),
    skipped: queue.skipped,
    deadLetter: queue.deadLetter,
    invalid: queue.invalid,
  };
}

// 결과 학습: 성공한 종류 가중치는 올리고 실패한 종류는 내린다(0.5..2 클램프).
// 딥러닝 모델이 아니라, 반복 실행 데이터로 우선순위를 스스로 조정하는
// 온라인 학습이다. outcomes=[{kind, ok}] 순수 입력.
export function learnFromOutcomes(rawState, rawOutcomes) {
  const stateResult = normalizeState(rawState);
  if (!stateResult.ok) return stateResult;
  const snap = snapshotData(rawOutcomes, { maxArrayLength: MAX_QUEUE });
  if (!snap.ok || !Array.isArray(snap.value)) return fail('automation-outcomes-shape');
  const weights = { ...stateResult.state.weights };
  for (const outcome of snap.value) {
    if (!isPlainObject(outcome) || !BLUEPRINT_KINDS.includes(outcome.kind)
      || typeof outcome.ok !== 'boolean') return fail('automation-outcomes-shape');
    const delta = outcome.ok ? LEARNING_RATE : -LEARNING_RATE;
    weights[outcome.kind] = clampNumber(weights[outcome.kind] + delta, WEIGHT_MIN, WEIGHT_MAX);
  }
  return {
    ok: true,
    state: { ...stateResult.state, weights },
    weights,
  };
}

// 자동 실행 1회: 준비된 설계도를 배치로 찍고, 다음 체크포인트를 반환한다.
// 무효 설계도는 격리(invalid)되고 나머지는 계속 진행한다. 같은 체크포인트로
// 다시 실행하면 완료분은 건너뛰므로 중단 후 재개해도 중복 생성하지 않는다.
export function runAutomation(rawQueue, rawState, rawOptions) {
  const stateResult = normalizeState(rawState);
  if (!stateResult.ok) return stateResult;
  const optionsResult = normalizeOptions(rawOptions);
  if (!optionsResult.ok) return optionsResult;
  const { state } = stateResult;
  const { options } = optionsResult;
  const queue = normalizeQueue(rawQueue, state, options);
  if (!queue.ok) return queue;

  const files = [];
  const manifests = [];
  const generatedIds = [];
  const batchFailures = [];
  for (let i = 0; i < queue.ready.length; i += options.batchSize) {
    const chunk = queue.ready.slice(i, i + options.batchSize);
    const generated = generateBatch(chunk.map((item) => item.blueprint));
    if (!generated.ok) {
      // 배치 전체 실패 시 건별로 격리해 성공 가능한 것만 살린다.
      for (const item of chunk) {
        const single = generateBatch([item.blueprint]);
        if (single.ok) {
          files.push(...single.files);
          manifests.push(...single.manifests);
          generatedIds.push(item.blueprint.id);
        } else {
          batchFailures.push({ id: item.blueprint.id, reason: single.reason, kind: item.blueprint.kind });
        }
      }
      continue;
    }
    files.push(...generated.files);
    manifests.push(...generated.manifests);
    generatedIds.push(...chunk.map((item) => item.blueprint.id));
  }

  const kindById = new Map(queue.ready.map((item) => [item.blueprint.id, item.blueprint.kind]));
  const outcomes = [
    ...generatedIds.map((id) => ({ kind: kindById.get(id), ok: true })),
    ...batchFailures.map((f) => ({ kind: f.kind, ok: false })),
    ...queue.invalid
      .filter((entry) => entry.id && kindById.has(entry.id))
      .map((entry) => ({ kind: kindById.get(entry.id), ok: false })),
  ];
  const learned = learnFromOutcomes(state, outcomes);
  if (!learned.ok) return learned;

  const failureById = new Map(state.failures.map((f) => [f.id, { ...f }]));
  for (const id of generatedIds) failureById.delete(id);
  for (const failure of batchFailures) {
    const prior = failureById.get(failure.id);
    failureById.set(failure.id, {
      id: failure.id,
      reason: failure.reason,
      attempts: (prior ? prior.attempts : 0) + 1,
    });
  }
  const nextState = {
    version: AUTOMATION_VERSION,
    completedIds: [...state.completedIds, ...generatedIds],
    failures: [...failureById.values()],
    weights: learned.weights,
    runs: state.runs + 1,
  };
  const qaCommands = manifests.map(
    (m) => `node ${m.files[1]}`,
  );
  return {
    ok: true,
    version: AUTOMATION_VERSION,
    factory: FACTORY_VERSION,
    generatedIds,
    files,
    manifests,
    qaCommands,
    skipped: queue.skipped,
    deadLetter: queue.deadLetter,
    invalid: queue.invalid,
    batchFailures: batchFailures.map(({ id, reason }) => ({ id, reason })),
    nextState,
    checkpoint: JSON.stringify(nextState),
    verification: VERIFICATION_LEVELS,
  };
}

export function describeAutomation() {
  return {
    ok: true,
    engine: ENGINE_NAME_KO,
    version: AUTOMATION_VERSION,
    factory: FACTORY_VERSION,
    lines: [
      '큐 입력 -> 완료 체크포인트 건너뜀(재개) -> 무효 설계도 격리',
      '우선순위+학습 가중치 정렬 -> 최대 50건 자동 배치 생성',
      'QA 명령 매니페스트 + 다음 체크포인트 반환(파일 쓰기는 러너 몫)',
      '성공/실패 결과로 종류별 가중치 온라인 학습(0.5..2)',
      '재시도 상한 초과분은 데드레터로 분리',
    ],
  };
}
