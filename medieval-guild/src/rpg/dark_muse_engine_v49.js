// dark_muse_engine_v49.js — 다크뮤즈엔진 v49.2.0 혁신 업데이트 (신규, 본편 미연결)
//
// 공용 코어(common_module_core_v49)·블록 조립 엔진(block_assembly_engine_v49)
// 위에 얹는 가속 레이어다. 기존 실행 의미(원자 롤백·영수증 멱등)는 바꾸지 않고,
// 조립 계획을 "컴파일"해 병렬 실행 웨이브·가지치기·증분 재실행·예산 가드·
// 체크포인트 무결성을 제공한다. 반복 작업이 많을수록 같은 블록을 다시 계산하지
// 않고, 필요한 단계만 돌리는 것이 목적이다.
// 쓰기 충돌 계약(DOT #452 보완): 값 바인딩이 독립이어도 reward 단계끼리는
// 같은 잔액(silver)·장부(receiptIds)를, state 단계는 공유 상태(state)를
// 쓰므로 같은 웨이브에 배치하지 않는다. effectful(reward/state) 단계는
// 계획 순서대로 순차 커밋 체인으로 직렬화하고, 실행 결과의 trace가 그
// 커밋 순서를 지켰는지 검증한 뒤에만 결과를 확정한다(fail-closed).
// 순수 ES module: DOM/Math.random/네트워크/저장소/타이머 접근 없음. 결정론적.

import {
  VERIFICATION_LEVELS, SAVE_MAX_CHARS, snapshotData, isPlainObject, isId,
  isInt, fail, hashString32,
} from './common_module_core_v49.js';
import {
  ENGINE_VERSION as ASSEMBLY_ENGINE_VERSION, planAssembly, runAssembly,
} from './block_assembly_engine_v49.js';

export { VERIFICATION_LEVELS };
export const MODULE_ID = 'dark_muse_engine_v49';
export const MODULE_VERSION = '49.2.1';
export const BLOCK_META = Object.freeze({
  moduleId: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'engine',
  purity: 'pure',
  lifecycle: 'plan-then-sequential-commit',
  dependencies: Object.freeze(['common_module_core_v49', 'block_assembly_engine_v49']),
  writeConflictRule: 'same-wave-shared-write-target-forbidden',
});
export const DARK_MUSE_ENGINE = Object.freeze({
  name: '다크뮤즈엔진',
  version: MODULE_VERSION,
  codename: '병렬 웨이브·증분 실행',
  assemblyEngine: ASSEMBLY_ENGINE_VERSION,
});
export const ENGINE_VERSION = `darkmuse-engine-v${DARK_MUSE_ENGINE.version}`;
export const ENGINE_FEATURES = Object.freeze([
  'parallel-waves', 'pure-step-pruning', 'incremental-fingerprints',
  'budget-guard', 'checkpoint-integrity', 'version-compatibility',
  'write-conflict-serialization', 'wave-execution-contract',
]);

const EFFECT_WEIGHT = Object.freeze({ pure: 1, query: 1, state: 3, reward: 5 });

// 효과별 암묵 쓰기 대상. reward는 잔액+장부를 함께 바꾸므로 두 보상 단계는
// 바인딩이 독립이어도 병렬 실행하면 같은 잔액을 덮어쓸 수 있다.
// 블록이 writes를 명시하면 암묵 대상과 합집합으로 쓰며, 암묵 대상은
// 명시로 제거할 수 없다(충돌 회피 선언으로 빠져나가지 못하게).
export const EFFECT_WRITE_TARGETS = Object.freeze({
  pure: Object.freeze([]),
  query: Object.freeze([]),
  state: Object.freeze(['state']),
  reward: Object.freeze(['silver', 'receiptIds']),
});

export function writeTargetsForEffect(effect) {
  const targets = EFFECT_WRITE_TARGETS[effect];
  return targets ? Object.freeze(targets.slice()) : null;
}

function isEffectful(effect) {
  return effect === 'reward' || effect === 'state';
}

function ownData(obj, key) {
  if (!obj || typeof obj !== 'object') return undefined;
  const d = Object.getOwnPropertyDescriptor(obj, key);
  return d && 'value' in d ? d.value : undefined;
}

function blocksById(rawRegistry) {
  const reg = ownData(rawRegistry, 'registry') ?? rawRegistry;
  const blocks = ownData(reg, 'blocks');
  if (!Array.isArray(blocks)) return null;
  const byId = {};
  for (const b of blocks) {
    const id = ownData(b, 'id');
    if (!isId(id) || Object.prototype.hasOwnProperty.call(byId, id)) return null;
    const effect = ownData(b, 'effect') ?? 'pure';
    const implicit = writeTargetsForEffect(effect);
    if (!implicit) return null; // 알 수 없는 효과는 순수 단계로 간주하지 않는다
    const declared = ownData(b, 'writes') ?? [];
    if (!Array.isArray(declared)
      || !declared.every((w) => typeof w === 'string' && /^[a-z][a-zA-Z0-9_]*$/.test(w))) {
      return null;
    }
    byId[id] = {
      id,
      labelKo: ownData(b, 'labelKo'),
      version: ownData(b, 'version') ?? 1,
      effect,
      writes: Object.freeze([...new Set([...implicit, ...declared])]),
      inputs: ownData(b, 'inputs') ?? {},
      outputs: ownData(b, 'outputs') ?? {},
    };
  }
  return byId;
}

function plannedSteps(rawRegistry, rawPlan) {
  const plan = ownData(rawPlan, 'plan') ?? rawPlan;
  const planned = planAssembly(rawRegistry, ownData(plan, 'steps'));
  return planned.ok ? planned.plan.steps : planned;
}

// 단계가 의존하는 이전 단계 목록 (바인딩 기준). $input·상수는 의존성 없음.
function stepDependencies(step) {
  const deps = [];
  for (const source of Object.values(step.bind)) {
    if (typeof source === 'string' && !source.startsWith('$input.')) {
      const from = source.slice(0, source.indexOf('.'));
      if (!deps.includes(from)) deps.push(from);
    }
  }
  return deps;
}

// 버전 호환: 같은 메이저(49)이고 요구 마이너 이하이면 호환. 패치는 무시한다.
export function checkEngineCompatibility(rawRequired) {
  if (typeof rawRequired !== 'string') return fail('version-shape');
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(rawRequired.trim());
  if (!m) return fail('version-shape');
  const [major, minor] = [Number(m[1]), Number(m[2])];
  const [curMajor, curMinor] = DARK_MUSE_ENGINE.version.split('.').map(Number);
  if (major !== curMajor) {
    return { ok: false, reason: 'version-major-mismatch', required: rawRequired, current: DARK_MUSE_ENGINE.version };
  }
  if (minor > curMinor) {
    return { ok: false, reason: 'version-too-new', required: rawRequired, current: DARK_MUSE_ENGINE.version };
  }
  return { ok: true, required: rawRequired, current: DARK_MUSE_ENGINE.version };
}

// 조립 컴파일: 병렬 웨이브(같은 웨이브 = 서로 의존 없음, 동시 실행 가능),
// 임계 경로 길이, 효과별 단계 수, 추정 비용을 정적으로 계산한다.
export function compileAssembly(rawRegistry, rawPlan) {
  const byId = blocksById(rawRegistry);
  if (!byId) return fail('registry-shape');
  const steps = plannedSteps(rawRegistry, rawPlan);
  if (!Array.isArray(steps)) return steps;
  const levelOf = new Map();
  const waves = [];
  let estimatedCost = 0;
  const effectCounts = { pure: 0, query: 0, state: 0, reward: 0 };
  const stepEffects = {};
  const writeTargets = {};
  const commitOrder = [];
  // 순차 커밋 체인: 직전 effectful 단계보다 뒤 웨이브에 배치한다.
  // 쓰기 대상이 서로 겹치지 않는다고 명시된 경우에도 컴파일 기본값은
  // 보수적으로 직렬화한다(병렬 허용은 validateExecutionWaves의 명시 검증 몫).
  let lastCommitLevel = -1;
  for (const step of steps) {
    const block = byId[step.block];
    const deps = stepDependencies(step);
    let level = deps.length === 0 ? 0 : Math.max(...deps.map((d) => levelOf.get(d))) + 1;
    if (isEffectful(block.effect)) {
      level = Math.max(level, lastCommitLevel + 1);
      lastCommitLevel = level;
      commitOrder.push(step.step);
    }
    levelOf.set(step.step, level);
    if (!waves[level]) waves[level] = [];
    waves[level].push(step.step);
    estimatedCost += EFFECT_WEIGHT[block.effect] ?? 1;
    effectCounts[block.effect] += 1;
    stepEffects[step.step] = block.effect;
    writeTargets[step.step] = block.writes;
  }
  const frozenWaves = waves.map((w) => Object.freeze(w.slice()));
  return {
    ok: true,
    engine: ENGINE_VERSION,
    stepCount: steps.length,
    stepOrder: Object.freeze(steps.map((s) => s.step)),
    waves: frozenWaves,
    waveCount: waves.length,
    maxParallelism: Math.max(...waves.map((w) => w.length)),
    criticalPath: waves.length,
    effectCounts,
    estimatedCost,
    stepEffects,
    writeTargets,
    commitOrder: Object.freeze(commitOrder.slice()),
    serializedSteps: Object.freeze(commitOrder.slice()),
    parallelSafe: true,
    executionContract: Object.freeze({
      mode: 'waves-parallel-pure-sequential-commit',
      rule: '같은 웨이브 안에서 쓰기 대상이 겹치는 단계는 동시 실행 금지',
      commitOrder: Object.freeze(commitOrder.slice()),
    }),
    lines: waves.map((w, i) => `웨이브 ${i + 1}: ${w.join(' ∥ ')}`),
  };
}

// 외부(러너)가 제안한 웨이브 배치를 실행 전에 검증한다. 단계 누락·중복·
// 의존 역전·같은 웨이브 쓰기 충돌 중 하나라도 있으면 fail-closed로 거부해
// 실제 병렬 실행이 잔액·장부를 동시에 건드리지 못하게 한다.
export function validateExecutionWaves(rawRegistry, rawPlan, rawWaves) {
  const byId = blocksById(rawRegistry);
  if (!byId) return fail('registry-shape');
  const steps = plannedSteps(rawRegistry, rawPlan);
  if (!Array.isArray(steps)) return steps;
  const snap = snapshotData(rawWaves);
  if (!snap.ok || !Array.isArray(snap.value) || snap.value.length === 0
    || !snap.value.every((w) => Array.isArray(w) && w.length > 0)) {
    return fail('wave-plan-shape');
  }
  const stepByName = new Map(steps.map((s) => [s.step, s]));
  const waveOf = new Map();
  for (let i = 0; i < snap.value.length; i += 1) {
    for (const name of snap.value[i]) {
      if (!isId(name) || !stepByName.has(name)) return fail('wave-plan-unknown-step', { step: name });
      if (waveOf.has(name)) return fail('wave-plan-duplicate-step', { step: name });
      waveOf.set(name, i);
    }
  }
  if (waveOf.size !== steps.length) return fail('wave-plan-missing-step');
  for (const step of steps) {
    for (const dep of stepDependencies(step)) {
      if (waveOf.get(dep) >= waveOf.get(step.step)) {
        return fail('wave-dependency-order', { step: step.step, dep });
      }
    }
  }
  for (let i = 0; i < snap.value.length; i += 1) {
    const ownerByTarget = new Map();
    for (const name of snap.value[i]) {
      for (const target of byId[stepByName.get(name).block].writes) {
        const owner = ownerByTarget.get(target);
        if (owner) {
          return fail('wave-write-conflict', { wave: i, steps: [owner, name], target });
        }
        ownerByTarget.set(target, name);
      }
    }
  }
  const planIndex = new Map(steps.map((s, i) => [s.step, i]));
  const commitOrder = steps
    .filter((s) => isEffectful(byId[s.block].effect))
    .sort((a, b) => (waveOf.get(a.step) - waveOf.get(b.step))
      || (planIndex.get(a.step) - planIndex.get(b.step)))
    .map((s) => s.step);
  return {
    ok: true,
    engine: ENGINE_VERSION,
    parallelSafe: true,
    waves: snap.value.map((w) => Object.freeze(w.slice())),
    commitOrder: Object.freeze(commitOrder),
  };
}

// 가지치기: 원하는 출력(step.port)에 닿지 않는 pure/query 단계를 제거한다.
// reward/state 단계는 부작용이 목적이므로 항상 루트로 보존한다(임의 제거 금지).
export function pruneAssembly(rawRegistry, rawPlan, rawWanted) {
  const byId = blocksById(rawRegistry);
  if (!byId) return fail('registry-shape');
  const steps = plannedSteps(rawRegistry, rawPlan);
  if (!Array.isArray(steps)) return steps;
  const wantedSnap = snapshotData(rawWanted);
  if (!wantedSnap.ok || !Array.isArray(wantedSnap.value) || wantedSnap.value.length === 0) {
    return fail('prune-shape');
  }
  const stepByName = new Map(steps.map((s) => [s.step, s]));
  const keep = new Set();
  const queue = [];
  for (const target of wantedSnap.value) {
    if (typeof target !== 'string') return fail('prune-shape');
    const dot = target.indexOf('.');
    if (dot < 1) return fail('prune-shape');
    const stepName = target.slice(0, dot);
    const port = target.slice(dot + 1);
    const step = stepByName.get(stepName);
    if (!step || !Object.prototype.hasOwnProperty.call(byId[step.block].outputs, port)) {
      return fail('prune-unknown-target', { target });
    }
    queue.push(stepName);
  }
  for (const step of steps) {
    const effect = byId[step.block].effect;
    if (effect === 'reward' || effect === 'state') queue.push(step.step);
  }
  while (queue.length > 0) {
    const name = queue.pop();
    if (keep.has(name)) continue;
    keep.add(name);
    for (const dep of stepDependencies(stepByName.get(name))) queue.push(dep);
  }
  const keptSteps = steps.filter((s) => keep.has(s.step));
  const removedSteps = steps.filter((s) => !keep.has(s.step)).map((s) => s.step);
  return {
    ok: true,
    engine: ENGINE_VERSION,
    steps: keptSteps.map((s) => ({ step: s.step, block: s.block, bind: { ...s.bind } })),
    removedSteps,
    savedSteps: removedSteps.length,
  };
}

function hashText(text) {
  let acc = 'darkmuse';
  for (let i = 0; i < text.length; i += 8000) {
    acc = hashString32(`${acc}|${text.slice(i, i + 8000)}`).toString(16);
  }
  return acc.padStart(8, '0');
}

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

// 단계 지문: 블록 id·버전 + 바인딩 구조 + 실제 입력값 해시.
// 입력이 그대로면 지문이 같아 재계산을 건너뛸 수 있다(증분 실행).
export function fingerprintAssembly(rawRegistry, rawPlan, rawInput) {
  const byId = blocksById(rawRegistry);
  if (!byId) return fail('registry-shape');
  const steps = plannedSteps(rawRegistry, rawPlan);
  if (!Array.isArray(steps)) return steps;
  const inputSnap = snapshotData(rawInput ?? {});
  if (!inputSnap.ok || !isPlainObject(inputSnap.value)) return fail('assembly-input-shape');
  const input = inputSnap.value;
  const fingerprints = {};
  for (const step of steps) {
    const block = byId[step.block];
    const parts = [`${step.block}@${block.version}`];
    for (const [port, source] of Object.entries(step.bind).sort()) {
      if (isPlainObject(source)) parts.push(`${port}=const:${stableStringify(source.value)}`);
      else if (source.startsWith('$input.')) {
        const key = source.slice('$input.'.length);
        parts.push(`${port}=input:${stableStringify(input[key] ?? null)}`);
      } else {
        const from = source.slice(0, source.indexOf('.'));
        parts.push(`${port}=step:${fingerprints[from] ?? '?'}.${source.slice(source.indexOf('.') + 1)}`);
      }
    }
    fingerprints[step.step] = hashText(parts.join('|'));
  }
  return { ok: true, engine: ENGINE_VERSION, fingerprints };
}

// 증분 계획: 이전 지문과 비교해 바뀐 단계와 그 하위 단계만 dirty로 표시한다.
// reward/state 단계는 지문이 같아도 멱등 영수증 확인이 필요하므로 항상 실행한다.
export function planIncrementalRun(rawRegistry, rawPlan, rawInput, rawPrevious) {
  const byId = blocksById(rawRegistry);
  if (!byId) return fail('registry-shape');
  const steps = plannedSteps(rawRegistry, rawPlan);
  if (!Array.isArray(steps)) return steps;
  const current = fingerprintAssembly(rawRegistry, rawPlan, rawInput);
  if (!current.ok) return current;
  const prevSnap = snapshotData(rawPrevious ?? {});
  if (!prevSnap.ok || !isPlainObject(prevSnap.value)) return fail('fingerprint-shape');
  const previous = prevSnap.value.fingerprints ?? prevSnap.value;
  if (!isPlainObject(previous)) return fail('fingerprint-shape');
  const dirty = new Set();
  for (const step of steps) {
    const effect = byId[step.block].effect;
    const changed = previous[step.step] !== current.fingerprints[step.step];
    const depDirty = stepDependencies(step).some((d) => dirty.has(d));
    if (changed || depDirty || effect === 'reward' || effect === 'state') dirty.add(step.step);
  }
  const runSteps = steps.filter((s) => dirty.has(s.step)).map((s) => s.step);
  const skipSteps = steps.filter((s) => !dirty.has(s.step)).map((s) => s.step);
  return {
    ok: true,
    engine: ENGINE_VERSION,
    fingerprints: current.fingerprints,
    runSteps,
    skipSteps,
    savedSteps: skipSteps.length,
  };
}

// 예산 가드 실행: 단계 수·추정 비용 상한을 넘으면 실행 전에 fail-closed.
// 상한 안이면 기존 runAssembly 의미(원자 롤백·멱등)를 그대로 쓴다.
export function runAssemblyWithBudget(rawRegistry, rawPlan, rawInput, rawContext, rawBudget, rawDeps) {
  const budgetSnap = snapshotData(rawBudget ?? {});
  if (!budgetSnap.ok || !isPlainObject(budgetSnap.value)) return fail('budget-shape');
  const maxSteps = budgetSnap.value.maxSteps ?? 256;
  const maxCost = budgetSnap.value.maxCost ?? Number.MAX_SAFE_INTEGER;
  if (!isInt(maxSteps, 1, 256) || !isInt(maxCost, 1)) return fail('budget-shape');
  // deps 주입: 실행기는 교체 가능하되 함수형이 아니면 fail-closed.
  // descriptor로만 읽어 던지는 getter를 실행하지 않는다.
  let runner = runAssembly;
  if (rawDeps !== undefined && rawDeps !== null) {
    const injected = ownData(rawDeps, 'runAssembly');
    if (injected !== undefined) {
      if (typeof injected !== 'function') return fail('deps-shape');
      runner = injected;
    }
  }
  const compiled = compileAssembly(rawRegistry, rawPlan);
  if (!compiled.ok) return compiled;
  if (compiled.stepCount > maxSteps) {
    return fail('budget-steps-exceeded', { stepCount: compiled.stepCount, maxSteps });
  }
  if (compiled.estimatedCost > maxCost) {
    return fail('budget-cost-exceeded', { estimatedCost: compiled.estimatedCost, maxCost });
  }
  const waveCheck = validateExecutionWaves(rawRegistry, rawPlan, compiled.waves);
  if (!waveCheck.ok) return waveCheck;
  const ctxSnap = snapshotData(rawContext ?? {});
  const original = {
    silver: isPlainObject(ctxSnap.value) ? (ctxSnap.value.silver ?? 0) : 0,
    receiptIds: isPlainObject(ctxSnap.value) && Array.isArray(ctxSnap.value.receiptIds)
      ? ctxSnap.value.receiptIds.slice() : [],
  };
  let result;
  try {
    result = runner(rawRegistry, rawPlan, rawInput, rawContext);
  } catch {
    return { ok: false, reason: 'assembly-runner-threw', ...original };
  }
  if (!result || typeof result !== 'object' || result.ok !== true) return result;
  // 실행 계약 검증: trace가 계획 순서·순차 커밋 순서를 지켰을 때만 확정한다.
  // 위반 시 잔액·장부는 원래 값으로 되돌린 실패를 반환한다(부분 커밋 없음).
  const traceSteps = Array.isArray(result.trace)
    ? result.trace.map((entry) => ownData(entry, 'step')) : null;
  const orderOk = traceSteps !== null
    && traceSteps.length === compiled.stepOrder.length
    && traceSteps.every((name, i) => name === compiled.stepOrder[i]);
  const commitIndices = compiled.commitOrder.map((name) => (traceSteps ?? []).indexOf(name));
  const commitOk = commitIndices.every((idx, i) => idx >= 0
    && (i === 0 || idx > commitIndices[i - 1]));
  const resultShapeOk = typeof result.silver === 'number'
    && Number.isFinite(result.silver) && result.silver >= 0
    && Array.isArray(result.receiptIds)
    && result.receiptIds.every((id) => typeof id === 'string');
  if (!orderOk || !commitOk || !resultShapeOk) {
    return { ok: false, reason: 'wave-commit-order-violation', ...original };
  }
  return {
    ...result,
    engine: ENGINE_VERSION,
    waves: compiled.waves,
    estimatedCost: compiled.estimatedCost,
    execution: Object.freeze({
      mode: 'waves-parallel-pure-sequential-commit',
      parallelSafe: true,
      commitOrder: compiled.commitOrder,
      serializedSteps: compiled.serializedSteps,
      writeTargets: compiled.writeTargets,
    }),
  };
}

// 체크포인트: 실행 결과(출력·은화·영수증)를 체크섬과 함께 직렬화한다.
// 복원 시 체크섬·용량을 검증해 변조/손상된 체크포인트를 fail-closed로 거부한다.
export function planCheckpoint(rawResult) {
  const snap = snapshotData(rawResult);
  if (!snap.ok || !isPlainObject(snap.value) || snap.value.ok !== true) {
    return fail('checkpoint-shape');
  }
  const payload = {
    engine: ENGINE_VERSION,
    outputs: snap.value.outputs ?? {},
    silver: snap.value.silver ?? 0,
    receiptIds: snap.value.receiptIds ?? [],
  };
  const body = stableStringify(payload);
  if (body.length > SAVE_MAX_CHARS) return fail('save-capacity');
  const checksum = hashText(body);
  return { ok: true, checkpoint: { ...payload, checksum }, chars: body.length };
}

export function restoreCheckpoint(rawCheckpoint) {
  const snap = snapshotData(rawCheckpoint);
  if (!snap.ok || !isPlainObject(snap.value)) return fail('checkpoint-shape');
  const cp = snap.value.checkpoint ?? snap.value;
  if (!isPlainObject(cp) || typeof cp.checksum !== 'string') return fail('checkpoint-shape');
  const compat = checkEngineCompatibility(
    typeof cp.engine === 'string' ? cp.engine.replace(/^darkmuse-engine-v/, '') : '',
  );
  if (!compat.ok) return compat;
  const payload = {
    engine: cp.engine,
    outputs: cp.outputs ?? {},
    silver: cp.silver ?? 0,
    receiptIds: cp.receiptIds ?? [],
  };
  const body = stableStringify(payload);
  if (body.length > SAVE_MAX_CHARS) return fail('save-capacity');
  const checksum = hashText(body);
  if (checksum !== cp.checksum) return fail('checkpoint-checksum-mismatch');
  return { ok: true, engine: ENGINE_VERSION, ...payload };
}
