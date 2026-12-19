// BB3 edge_fuzz_audit — 시드 기반 엣지 퍼즈 감사 (로컬 전용, 실제 저장소 미사용)
//
// 목적: 주요 RPG 모듈의 순수 함수에 null/undefined/NaN/음수/초대형/중복호출 등
//       경계 입력을 시드 기반으로 주입해 아래를 검사한다.
//   1) 예상 밖 예외 throw 금지 (allowThrow 로 명시한 경우만 허용)
//   2) 입력 불변 — 호출 전후 입력 스냅샷 동일
//   3) 재전송 비교 — 같은 입력을 복제해 다시 호출하면 결과 동일 (결정성)
//   4) 중복호출 — 같은 입력 객체로 다시 호출해도 결과 동일·입력 불변 (이중 적용 방지)
//   5) 결과 수치에 NaN/Infinity 누출 금지 (allowNonFinite 로 명시한 경우만 허용)
//   6) 대상별 invariant, 재적용(reapply: 정산 결과에 같은 정산을 다시 적용) 검사
// 정산(settleWorldEventReward) 계약(DOT #155 보완):
//   - 거부(ok:false)면 silverGranted=0 이고 후보 save 전체(잔액·보상 ID·기타
//     필드)가 입력 save 와 완전히 같아야 한다. 잔액만 같은 것은 통과가 아니다.
//   - 성공(ok:true)이면 후보 save 전체가 {입력 기타 필드 보존, 잔액+보상,
//     claimedEventIds+eventId} 와 정확히 같아야 한다.
//   - 재전송은 직접 재적용과 JSON 저장→복원한 save 로의 재적용 모두에서
//     ok:false·silverGranted=0·save 전체 불변이어야 한다. 단, 입력 자체가
//     JSON 왕복 불가(NaN 잔액 등)인 거부 echo 는 원본 보존이 정답이므로
//     직렬화 실패로 세지 않고, 복원본 재적용도 만들지 않는다(복원 자체가
//     상태를 바꾸는 입력이라 불변 요구가 성립하지 않음).
// 실패 시 {seed, caseSeed, module, target, kind, minimalInput} 을 남긴다.
// minimalInput 은 실패가 재현되는 범위에서 축소(shrink)한 최소 입력이다.
//
// 사용법:
//   node qa/edge_fuzz_audit.js [--seed 1] [--iterations 200]
//   import {runEdgeFuzzAudit, createDefaultTargets, loadDefaultTargets} from './edge_fuzz_audit.js';
//
// 주요 모듈은 상대 경로 동적 import(../src/rpg/*.js)로 불러오되, 모듈이 없으면
// 건너뛰고 skipped 에 기록한다. createDefaultTargets(modules) 에 복사본/스텁
// 모듈 객체를 주입하면 실제 소스 없이도 로컬 검증이 가능하다.
// 이 파일은 파일/브라우저 저장소를 읽거나 쓰지 않는다. 전부 메모리 안에서만 돈다.

// 감사 모듈 버전 — 보고서에 함께 기록해 실행 조건을 특정한다.
// bb3-155.2: 정산 전체 상태 불변(거부/재전송/JSON 복원) 검사 추가.
export const EDGE_FUZZ_AUDIT_VERSION = 'bb3-155.2';

// ---------------------------------------------------------------- 시드 RNG
export function hashSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) return seed >>> 0 || 0x9e3779b9;
  const s = String(seed ?? '');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0 || 0x9e3779b9;
}

// mulberry32 — 같은 시드면 항상 같은 수열 (재현성의 근거)
export function createSeededRng(seed) {
  let s = hashSeed(seed);
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (n) => (n <= 0 ? 0 : Math.floor(next() * n)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
    range: (a, b) => a + next() * (b - a),
    state: () => s >>> 0,
  };
}

// ---------------------------------------------------------------- 엣지 값 코퍼스
// kind 는 실패 보고에 그대로 실린다. 값은 사용 시점에 복제한다(객체 오염 방지).
export const EDGE_VALUES = Object.freeze([
  { kind: 'null', value: null },
  { kind: 'undefined', value: undefined },
  { kind: 'nan', value: NaN },
  { kind: 'infinity', value: Infinity },
  { kind: 'neg_infinity', value: -Infinity },
  { kind: 'negative', value: -1 },
  { kind: 'negative_large', value: -999999999 },
  { kind: 'huge', value: 1e308 },
  { kind: 'max_safe_plus', value: Number.MAX_SAFE_INTEGER + 2 },
  { kind: 'zero', value: 0 },
  { kind: 'neg_zero', value: -0 },
  { kind: 'fraction', value: 0.1 + 0.2 },
  { kind: 'tiny', value: Number.MIN_VALUE },
  { kind: 'empty_string', value: '' },
  { kind: 'numeric_string', value: '123' },
  { kind: 'junk_string', value: '💀'.repeat(64) },
  { kind: 'boolean_true', value: true },
  { kind: 'boolean_false', value: false },
  { kind: 'empty_array', value: [] },
  { kind: 'empty_object', value: {} },
  { kind: 'dup_array', value: ['dup', 'dup', 'dup'] },
  { kind: 'nested_null', value: { a: null, b: [undefined, NaN] } },
]);

// ---------------------------------------------------------------- 값 유틸
export function cloneValue(v, seen = new Map()) {
  if (v === null || typeof v !== 'object') return v; // 함수/원시값은 참조 그대로
  if (seen.has(v)) return seen.get(v);
  if (Array.isArray(v)) {
    const out = [];
    seen.set(v, out);
    for (const item of v) out.push(cloneValue(item, seen));
    return out;
  }
  const out = {};
  seen.set(v, out);
  for (const [k, val] of Object.entries(v)) out[k] = cloneValue(val, seen);
  return out;
}

// NaN/Infinity/-0/undefined 를 구분하는 정규 스냅샷 문자열 (불변·동등 비교용)
export function snapshotValue(v, seen = new Set(), { negZeroAsZero = false } = {}) {
  if (v === undefined) return 'undefined';
  if (v === null) return 'null';
  if (typeof v === 'number') {
    if (Number.isNaN(v)) return 'NaN';
    if (v === Infinity) return 'Infinity';
    if (v === -Infinity) return '-Infinity';
    if (Object.is(v, -0)) return negZeroAsZero ? 'n:0' : '-0';
    return `n:${v}`;
  }
  if (typeof v === 'string') return `s:${JSON.stringify(v)}`;
  if (typeof v === 'boolean') return `b:${v}`;
  if (typeof v === 'bigint') return `bi:${v}`;
  if (typeof v === 'function') return '[function]';
  if (seen.has(v)) return '[circular]';
  seen.add(v);
  const body = Array.isArray(v)
    ? `[${v.map((x) => snapshotValue(x, seen, { negZeroAsZero })).join(',')}]`
    : `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${snapshotValue(v[k], seen, { negZeroAsZero })}`).join(',')}}`;
  seen.delete(v);
  return body;
}

export const deepEqualCanonical = (a, b) => snapshotValue(a) === snapshotValue(b);

// JSON 저장→복원 왕복에서 전체 상태가 그대로인가 (-0->0 만 무해로 동일 취급).
// undefined/NaN/Infinity/함수/순환 참조가 있으면 false.
export function isJsonRoundTripStable(v) {
  if (v === undefined) return false; // JSON.stringify(undefined) 는 문자열이 아님
  try {
    const round = JSON.parse(JSON.stringify(v ?? null));
    return snapshotValue(round, new Set(), { negZeroAsZero: true })
      === snapshotValue(v ?? null, new Set(), { negZeroAsZero: true });
  } catch {
    return false;
  }
}
export const jsonRoundTrip = (v) => JSON.parse(JSON.stringify(v));

// 보고용 JSON 안전 직렬화 — 특수값은 {$edge:'NaN'} 마커로 남긴다
export function serializeForReport(v, seen = new Set()) {
  if (v === undefined) return { $edge: 'undefined' };
  if (typeof v === 'number') {
    if (Number.isNaN(v)) return { $edge: 'NaN' };
    if (v === Infinity) return { $edge: 'Infinity' };
    if (v === -Infinity) return { $edge: '-Infinity' };
    if (Object.is(v, -0)) return { $edge: '-0' };
    return v;
  }
  if (typeof v === 'bigint') return { $edge: `bigint:${v}` };
  if (typeof v === 'function') return { $edge: 'function' };
  if (v === null || typeof v !== 'object') return v;
  if (seen.has(v)) return { $edge: 'circular' };
  seen.add(v);
  const out = Array.isArray(v)
    ? v.map((x) => serializeForReport(x, seen))
    : Object.fromEntries(Object.entries(v).map(([k, val]) => [k, serializeForReport(val, seen)]));
  seen.delete(v);
  return out;
}

// 결과에서 새로 생긴 NaN/Infinity 수치 잎을 찾는다 (경로 반환, 없으면 null).
// 이미 오염된 입력을 그대로 반환(echo)하거나 복사해 온 비유한 값은 함수가
// 만든 것이 아니므로, 입력에 있던 종류별 개수만큼은 결과에서 허용한다.
// 그 개수를 넘겨 새로 생긴 비유한 값만 누출로 본다.
function findNonFinite(v, path = '$', seen = new Set(), inputRefs = new Set(), allowance = {}) {
  if (typeof v === 'number') {
    if (Number.isFinite(v)) return null;
    const kind = Number.isNaN(v) ? 'NaN' : v > 0 ? 'Infinity' : '-Infinity';
    if (allowance[kind] > 0) { allowance[kind]--; return null; }
    return path;
  }
  if (v === null || typeof v !== 'object' || seen.has(v) || inputRefs.has(v)) return null;
  seen.add(v);
  const entries = Array.isArray(v) ? v.map((x, i) => [i, x]) : Object.entries(v);
  for (const [k, val] of entries) {
    const hit = findNonFinite(val, `${path}.${k}`, seen, inputRefs, allowance);
    if (hit) return hit;
  }
  return null;
}

function collectRefs(v, refs = new Set()) {
  if (v === null || typeof v !== 'object' || refs.has(v)) return refs;
  refs.add(v);
  for (const val of Object.values(v)) collectRefs(val, refs);
  return refs;
}

function countNonFinite(v, counts = { NaN: 0, Infinity: 0, '-Infinity': 0 }, seen = new Set()) {
  if (typeof v === 'number' && !Number.isFinite(v)) {
    counts[Number.isNaN(v) ? 'NaN' : v > 0 ? 'Infinity' : '-Infinity']++;
  } else if (v !== null && typeof v === 'object' && !seen.has(v)) {
    seen.add(v);
    for (const val of Object.values(v)) countNonFinite(val, counts, seen);
  }
  return counts;
}

// ---------------------------------------------------------------- 입력 변형(퍼즈)
// 노드 경로 수집: [ [key,...], value ] 목록 (루트 args 배열 자체는 제외).
// 잎뿐 아니라 중간 노드/인자 자체도 포함해 state=null 같은 통째 교체도 만든다.
function nodePaths(args) {
  const out = [];
  const walk = (v, path) => {
    out.push([path, v]);
    if (v === null || typeof v !== 'object') return;
    const entries = Array.isArray(v) ? v.map((x, i) => [i, x]) : Object.entries(v);
    for (const [k, val] of entries) walk(val, [...path, k]);
  };
  args.forEach((a, i) => walk(a, [i]));
  return out;
}
const getAt = (root, path) => path.reduce((o, k) => o?.[k], root);
function setAt(root, path, value) {
  let o = root;
  for (let i = 0; i < path.length - 1; i++) o = o[path[i]];
  o[path[path.length - 1]] = value;
}

// baseArgs 를 복제해 엣지 변형을 적용한다. 원본 base 는 절대 건드리지 않는다.
// sweepEdge 가 주어지면 그 엣지 하나만 적용(코퍼스 전수 보장), 아니면 시드 랜덤 1~3개.
export function mutateInput(baseArgs, rng, { sweepEdge = null } = {}) {
  const args = cloneValue(baseArgs);
  const edgeKinds = [];
  const leaves = nodePaths(args);
  if (!leaves.length) return { args, edgeKinds };

  const applyEdge = (path, edge) => {
    setAt(args, path, cloneValue(edge.value));
    edgeKinds.push(edge.kind);
  };

  if (sweepEdge) {
    applyEdge(rng.pick(leaves)[0], sweepEdge);
    return { args, edgeKinds };
  }

  const mutations = 1 + rng.int(3);
  for (let m = 0; m < mutations; m++) {
    const [path, value] = rng.pick(nodePaths(args));
    const roll = rng.next();
    if (roll < 0.55) {
      applyEdge(path, rng.pick(EDGE_VALUES));
    } else if (roll < 0.65 && path.length > 1) {
      // 키 삭제 / 배열 원소 제거
      const parent = getAt(args, path.slice(0, -1));
      const key = path[path.length - 1];
      if (Array.isArray(parent)) parent.splice(key, 1); else delete parent[key];
      edgeKinds.push('key_dropped');
    } else if (roll < 0.75 && Array.isArray(getAt(args, path.slice(0, -1)))) {
      // 배열 원소 중복 (중복 id/중복 항목 시나리오)
      const parent = getAt(args, path.slice(0, -1));
      parent.push(cloneValue(value));
      edgeKinds.push('element_duplicated');
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      const scaled = rng.pick([-value, value * 1e12, value / 3, -Math.abs(value) - 1]);
      setAt(args, path, scaled);
      edgeKinds.push(scaled < 0 ? 'negated' : 'scaled_huge');
    } else {
      applyEdge(path, rng.pick(EDGE_VALUES));
    }
  }
  return { args, edgeKinds };
}

// ---------------------------------------------------------------- 단일 케이스 검사
// target: {module, name, fn, base:()=>args|args, invariant?, allowThrow?,
//          allowNonFinite?, requireSerializable?(true|((result,args)=>boolean)),
//          duplicateModes?, reapply?({makeArgs|makeArgSets, check})}
// 반환: null(통과) | {kind, detail}
export function runCase(target, rawArgs) {
  const args = cloneValue(rawArgs);
  const before = snapshotValue(args);
  let result;
  try {
    result = target.fn(...args);
  } catch (err) {
    if (target.allowThrow?.(err, cloneValue(rawArgs))) return null;
    return { kind: 'throw', detail: `${err?.name || 'Error'}: ${err?.message || err}` };
  }
  if (snapshotValue(args) !== before) {
    return { kind: 'input_mutated', detail: '호출 후 입력이 변경됨' };
  }
  if (!target.allowNonFinite) {
    const badPath = findNonFinite(result, '$', new Set(), collectRefs(args), countNonFinite(args));
    if (badPath) return { kind: 'non_finite_result', detail: `결과 ${badPath} 에 NaN/Infinity` };
  }
  // requireSerializable 이 함수면 (result,args) 로 적용 여부를 정한다.
  // 예: 정산 거부가 JSON 불가 입력을 원본 그대로 echo 한 경우는 제외.
  const requireSerializable = typeof target.requireSerializable === 'function'
    ? target.requireSerializable(result, cloneValue(rawArgs))
    : target.requireSerializable;
  if (requireSerializable && !isJsonRoundTripStable(result ?? null)) {
    return { kind: 'not_serializable', detail: 'JSON 왕복 후 결과 불일치' };
  }
  if (target.invariant) {
    let verdict;
    try { verdict = target.invariant(result, cloneValue(rawArgs)); }
    catch (err) { return { kind: 'invariant', detail: `invariant 예외: ${err.message}` }; }
    if (verdict !== true) return { kind: 'invariant', detail: String(verdict || 'invariant 위반') };
  }

  const modes = target.duplicateModes ?? ['replay', 'same'];
  const firstSnap = snapshotValue(result);

  if (modes.includes('replay')) {
    // 재전송: 같은 입력을 새로 복제해 다시 호출 → 결과 동일해야 함
    let again;
    try { again = target.fn(...cloneValue(rawArgs)); }
    catch (err) { return { kind: 'replay_mismatch', detail: `재전송 호출 throw: ${err.message}` }; }
    if (snapshotValue(again) !== firstSnap) {
      return { kind: 'replay_mismatch', detail: '재전송 결과 불일치 (비결정성/숨은 상태)' };
    }
  }
  if (modes.includes('same')) {
    // 중복호출: 같은 입력 객체로 다시 호출 → 결과 동일 + 입력 여전히 불변
    let again;
    try { again = target.fn(...args); }
    catch (err) { return { kind: 'duplicate_mismatch', detail: `중복호출 throw: ${err.message}` }; }
    if (snapshotValue(args) !== before) {
      return { kind: 'input_mutated', detail: '중복호출 후 입력이 변경됨' };
    }
    if (snapshotValue(again) !== firstSnap) {
      return { kind: 'duplicate_mismatch', detail: '중복호출 결과 불일치 (이중 적용 의심)' };
    }
  }
  if (target.reapply) {
    // 재적용: 결과 상태에 같은 연산을 다시 적용 (예: 정산 재시도) → check 통과해야 함.
    // makeArgSets 가 있으면 변형별로 모두 검사한다 (예: 직접 / JSON 복원본).
    try {
      const argSets = target.reapply.makeArgSets
        ? target.reapply.makeArgSets(result, cloneValue(rawArgs))
        : [{ label: 'direct', args: target.reapply.makeArgs(result, cloneValue(rawArgs)) }];
      for (const set of argSets) {
        // 복제하지 않고 후보 상태 객체 그대로 재적용한다(동결 등 후보 속성 보존).
        // 대신 호출 전 스냅샷과 비교해 재적용이 입력 상태를 바꾸면 위반으로 본다.
        const setBefore = snapshotValue(set.args);
        const second = target.fn(...set.args);
        if (snapshotValue(set.args) !== setBefore) {
          return { kind: 'reapply_violation', detail: `재전송(${set.label ?? 'direct'}) 입력 상태 변경` };
        }
        const verdict = target.reapply.check(second, result, set, cloneValue(rawArgs));
        if (verdict !== true) return { kind: 'reapply_violation', detail: String(verdict || '재적용 위반') };
      }
    } catch (err) {
      return { kind: 'reapply_violation', detail: `재적용 예외: ${err.message}` };
    }
  }
  return null;
}

// ---------------------------------------------------------------- 최소 입력 축소
// 같은 kind 의 실패가 재현되는 한 입력을 단순화한다 (탐욕, 평가 횟수 상한).
export function shrinkFailure(target, rawArgs, failureKind, { maxEvals = 200 } = {}) {
  let current = cloneValue(rawArgs);
  let evals = 0;
  const reproduces = (candidate) => {
    if (evals >= maxEvals) return false;
    evals++;
    return runCase(target, candidate)?.kind === failureKind;
  };
  if (!reproduces(current)) return current;

  // 복잡도가 strictly 낮은 후보만 제안한다 ('' <-> 'x' 같은 왕복 축소 방지)
  const complexity = (v) => {
    if (typeof v === 'number') return Number.isNaN(v) ? 0 : Math.log10(Math.abs(v) + 1) + 1;
    if (typeof v === 'string') return v.length;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (Array.isArray(v)) return v.length + 1;
    if (v !== null && typeof v === 'object') return Object.keys(v).length + 1;
    return 0;
  };
  const simplifications = (v) => {
    let candidates = [];
    if (typeof v === 'number') candidates = [0, 1, -1, NaN];
    else if (typeof v === 'string') candidates = ['', 'x'];
    else if (typeof v === 'boolean') candidates = [false];
    else if (Array.isArray(v)) candidates = [[]];
    else if (v !== null && typeof v === 'object') candidates = [{}];
    return candidates.filter((x) => complexity(x) < complexity(v));
  };

  let improved = true;
  while (improved && evals < maxEvals) {
    improved = false;
    for (const [path, value] of nodePaths(current)) {
      // 1) 잎 값 단순화
      for (const simple of simplifications(value)) {
        const candidate = cloneValue(current);
        setAt(candidate, path, cloneValue(simple));
        if (reproduces(candidate)) { current = candidate; improved = true; break; }
      }
      if (improved) break;
      // 2) 키/원소 제거 (최상위 인자는 유지)
      if (path.length > 1) {
        const candidate = cloneValue(current);
        const parent = getAt(candidate, path.slice(0, -1));
        const key = path[path.length - 1];
        if (Array.isArray(parent)) parent.splice(key, 1); else delete parent[key];
        if (reproduces(candidate)) { current = candidate; improved = true; break; }
      }
    }
  }
  return current;
}

// ---------------------------------------------------------------- 감사 실행
export function runEdgeFuzzAudit(targets, {
  seed = 1,
  iterations = 200,
  maxFailures = 20,
  shrink = true,
} = {}) {
  const failures = [];
  const byModule = {};
  const byKind = {};
  const byTarget = {};
  let totalCases = 0;
  let failedCases = 0;

  for (const target of targets) {
    const baseArgs = typeof target.base === 'function' ? target.base() : target.base;
    byModule[target.module] ??= { cases: 0, failures: 0 };
    byTarget[`${target.module}.${target.name}`] ??= { cases: 0, failures: 0, byKind: {} };
    for (let i = 0; i < iterations; i++) {
      // 케이스 시드: 전체 시드 + 모듈/대상/순번에서 결정 → 실패 케이스 단독 재현 가능
      const caseSeed = hashSeed(`${seed}:${target.module}:${target.name}:${i}`);
      const rng = createSeededRng(caseSeed);
      // 앞부분은 엣지 코퍼스 전수 스윕, 이후는 랜덤 복합 변형
      const sweepEdge = i < EDGE_VALUES.length ? EDGE_VALUES[i] : null;
      const { args, edgeKinds } = mutateInput(baseArgs, rng, { sweepEdge });
      totalCases++;
      byModule[target.module].cases++;
      byTarget[`${target.module}.${target.name}`].cases++;

      const failure = runCase(target, args);
      if (!failure) continue;
      failedCases++;
      byModule[target.module].failures++;
      byKind[failure.kind] = (byKind[failure.kind] || 0) + 1;
      const targetStat = byTarget[`${target.module}.${target.name}`];
      targetStat.failures++;
      targetStat.byKind[failure.kind] = (targetStat.byKind[failure.kind] || 0) + 1;
      if (failures.length < maxFailures) {
        const minimal = shrink ? shrinkFailure(target, args, failure.kind) : args;
        failures.push({
          seed,
          caseSeed,
          module: target.module,
          target: target.name,
          iteration: i,
          edgeKinds,
          kind: failure.kind,
          detail: failure.detail,
          minimalInput: serializeForReport(minimal),
          originalInput: serializeForReport(args),
        });
      }
    }
  }

  return {
    version: EDGE_FUZZ_AUDIT_VERSION,
    seed,
    iterations,
    targets: targets.map((t) => `${t.module}.${t.name}`),
    totalCases,
    passedCases: totalCases - failedCases,
    failedCases,
    byModule,
    byKind,
    byTarget,
    failures,
    ok: failedCases === 0,
  };
}

export function formatAuditReport(report) {
  const lines = [
    `edge_fuzz_audit version=${report.version ?? '?'} seed=${report.seed} iterations=${report.iterations} ` +
    `targets=${report.targets?.length ?? '?'} cases=${report.totalCases} passed=${report.passedCases} failed=${report.failedCases}`,
  ];
  for (const [mod, s] of Object.entries(report.byModule)) {
    lines.push(`  ${mod}: cases=${s.cases} failures=${s.failures}`);
  }
  // 실패 구분: 종류별 + 대상별(실패 있는 대상만) — 총건수만으로 뭉개지 않는다
  const kindText = Object.entries(report.byKind ?? {})
    .map(([k, n]) => `${k}=${n}`).join(' ');
  if (kindText) lines.push(`  byKind: ${kindText}`);
  for (const [name, s] of Object.entries(report.byTarget ?? {})) {
    if (!s.failures) continue;
    const kinds = Object.entries(s.byKind).map(([k, n]) => `${k}=${n}`).join(' ');
    lines.push(`  ${name}: cases=${s.cases} failures=${s.failures} (${kinds})`);
  }
  for (const f of report.failures) {
    lines.push(
      `FAIL seed=${f.seed} caseSeed=${f.caseSeed} module=${f.module} target=${f.target} ` +
      `iter=${f.iteration} edges=${f.edgeKinds.join('+') || '-'} kind=${f.kind} detail=${f.detail}`,
      `  minimalInput=${JSON.stringify(f.minimalInput)}`,
    );
  }
  if (report.ok) lines.push('OK — 실패 없음');
  return lines.join('\n');
}

// ---------------------------------------------------------------- 기본 대상 (주요 모듈)
// modules: {hero_classes:{...}, boss_raids:{...}, ...} — 실제 모듈/복사본/스텁 모두 가능.
// 존재하는 함수만 대상으로 등록한다.
export function createDefaultTargets(modules = {}) {
  const defs = [
    ['hero_classes', 'classStats', () => ['ash_knight', 10]],
    ['hero_classes', 'castSkill', () => [{ classId: 'ash_knight', level: 10, mp: 60, cooldowns: {} }, 'knight_charge', { rng: () => 0.5 }]],
    ['hero_classes', 'tickCooldowns', () => [{ classId: 'ash_knight', level: 10, mp: 60, cooldowns: { knight_charge: 3 } }, 1]],
    ['boss_raids', 'phaseFor', () => ['malaka', 0.9, 10]],
    ['boss_raids', 'applyBossDamage', () => [{ bossId: 'malaka', hp: 1000, maxHp: 1000, phase: 1 }, 100]],
    ['boss_raids', 'partyScaling', () => ['malaka', 2]],
    ['alchemy_craft', 'craft', () => [{ herb: 2, crystal: 1 }, 'hp_potion']],
    ['alchemy_craft', 'enhance', () => [{ iron_scrap: 5 }, 1000, 3, () => 0.5]],
    ['alchemy_craft', 'enhanceSuccessRate', () => [3]],
    ['items_legendary', 'totalStats', () => [[{ id: 'a', instanceId: '1', affixes: [{ key: 'atk', value: 10 }], gems: ['ruby'] }]]],
    ['items_legendary', 'setCounts', () => [[{ id: 'set_knight_helm', setId: 'ash_knight_set', instanceId: 'a' }]]],
    ['items_legendary', 'socketGem', () => [{ id: 'x', sockets: 1, gems: [] }, 'ruby']],
    ['items_legendary', 'extractGem', () => [{ id: 'x', sockets: 1, gems: ['ruby'] }, 0]],
    ['achievements', 'evaluateAchievements', () => [{ kills: 100 }, []]],
    ['achievements', 'achievementBonus', () => [['first_blood']]],
    ['endgame_abyss', 'clampRiftLevel', () => [10]],
    ['endgame_abyss', 'riftScaling', () => [10, { azgorasCleared: true }]],
    ['world_events', 'validateWorldEventSave', () => [{ silver: 100, claimedEventIds: [] }]],
    ['world_events', 'makeEventId', () => ['save1', 1, 'goblin']],
  ];
  const targets = [];
  for (const [module, name, base] of defs) {
    const fn = modules[module]?.[name];
    if (typeof fn === 'function') targets.push({ module, name, fn, base });
  }

  const settle = modules.world_events?.settleWorldEventReward;
  if (typeof settle === 'function') targets.push(createSettlementTarget(settle));
  return targets;
}

// 정산 대상: 거부/성공/재전송(직접+JSON 복원본) 전체 상태 불변 검사.
// 잔액만 비교하면 거부 후 후보 잔액 변경, 재전송 시 보상 ID 추가를 놓친다(DOT).
export function createSettlementTarget(settle) {
  const isValidSilver = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  return {
    module: 'world_events',
    name: 'settleWorldEventReward',
    fn: settle,
    base: () => [{ silver: 287.20896, claimedEventIds: [] }, 'evt_1', { silver: 18 }],
    // 성공 후보는 저장될 상태라 항상 JSON 왕복 가능해야 하고, 거부 후보는
    // 입력이 왕복 가능할 때만 요구한다(왕복 불가 입력의 원본 echo 는 정상).
    requireSerializable: (r, args) => r?.ok === true || isJsonRoundTripStable(args[0]),
    invariant: (r, args) => {
      const [save, eventId, reward] = args;
      if (!r || typeof r !== 'object') return '정산 결과가 객체가 아님';
      if (typeof r.ok !== 'boolean') return '정산 결과 ok 가 boolean 이 아님';
      if (!r.ok) {
        if (r.silverGranted !== 0) return `정산 거부인데 silverGranted=${r.silverGranted}`;
        if (!deepEqualCanonical(r.save, save)) {
          return '정산 거부 후 후보 save 전체 상태 변경 (잔액/보상ID/기타 필드)';
        }
        return true;
      }
      // 성공은 유효 입력에서만: 무효 입력 성공 자체가 위반
      const claimed = Array.isArray(save?.claimedEventIds) ? save.claimedEventIds : [];
      if (!save || typeof save !== 'object' || !isValidSilver(save.silver)
        || typeof eventId !== 'string' || !eventId || claimed.includes(eventId)
        || !isValidSilver(reward?.silver) || !isValidSilver(save.silver + reward.silver)) {
        return '무효/중복 입력인데 정산 성공';
      }
      if (r.silverGranted !== reward.silver) {
        return `정산 silverGranted=${r.silverGranted} != 보상 ${reward.silver}`;
      }
      const expectedSave = {
        ...save,
        silver: save.silver + reward.silver,
        claimedEventIds: [...claimed, eventId],
      };
      if (!deepEqualCanonical(r.save, expectedSave)) {
        return '정산 성공 후보 save 전체 상태 불일치 (잔액/보상ID/기타 필드)';
      }
      return true;
    },
    reapply: {
      // 직접 재전송 + JSON 저장→복원본 재전송. 복원본은 후보가 왕복 가능할
      // 때만 만든다(왕복 불가 거부 echo 는 복원 자체가 상태를 바꾸므로 제외).
      makeArgSets: (r, args) => {
        const sets = [{ label: 'direct', args: [r.save, args[1], args[2]] }];
        if (isJsonRoundTripStable(r.save)) {
          sets.push({ label: 'json_restored', args: [jsonRoundTrip(r.save), args[1], args[2]] });
        }
        return sets;
      },
      // 첫 결과가 거부든 성공이든, 같은 정산 재전송은 거부+전체 불변이어야 한다.
      check: (second, first, set) => {
        const label = set?.label ?? 'direct';
        const reasons = [];
        if (!second || typeof second !== 'object') return `재전송(${label}) 결과가 객체가 아님`;
        // -0 -> 0 은 JSON 왕복의 무해한 변화라 이 비교에서만 동일 취급
        if (label === 'json_restored'
          && snapshotValue(set.args[0], new Set(), { negZeroAsZero: true })
            !== snapshotValue(first.save, new Set(), { negZeroAsZero: true })) {
          reasons.push('JSON 복원본이 후보 save 전체 상태와 다름');
        }
        if (second.ok !== false) reasons.push(`ok=${second.ok} (거부여야 함)`);
        if (second.silverGranted !== 0) reasons.push(`silverGranted=${second.silverGranted} (이중 지급)`);
        if (!deepEqualCanonical(second.save, set.args[0])) {
          reasons.push('save 전체 상태 변동 (잔액/보상ID/기타 필드)');
        }
        return reasons.length ? `재전송(${label}) ${reasons.join('; ')}` : true;
      },
    },
  };
}

const DEFAULT_MODULE_PATHS = {
  hero_classes: '../src/rpg/hero_classes.js',
  boss_raids: '../src/rpg/boss_raids.js',
  alchemy_craft: '../src/rpg/alchemy_craft.js',
  items_legendary: '../src/rpg/items_legendary.js',
  achievements: '../src/rpg/achievements.js',
  endgame_abyss: '../src/rpg/endgame_abyss.js',
  world_events: '../src/rpg/world_events.js',
};

// 상대 경로 동적 import — 없는 모듈은 skipped 로 기록하고 계속 진행 (스텁 환경 대응)
export async function loadDefaultTargets(paths = DEFAULT_MODULE_PATHS) {
  const modules = {};
  const skipped = [];
  for (const [name, path] of Object.entries(paths)) {
    try {
      modules[name] = await import(path);
    } catch (err) {
      skipped.push({ module: name, path, error: err?.code || err?.message || String(err) });
    }
  }
  return { targets: createDefaultTargets(modules), modules, skipped };
}

// ---------------------------------------------------------------- CLI
const isMain = typeof process !== 'undefined'
  && process.argv?.[1]
  && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const arg = (flag, fallback) => {
    const i = process.argv.indexOf(flag);
    return i >= 0 ? Number(process.argv[i + 1]) : fallback;
  };
  const { targets, skipped } = await loadDefaultTargets();
  for (const s of skipped) console.log(`SKIP module=${s.module} path=${s.path} (${s.error})`);
  if (!targets.length) {
    console.log('대상 모듈 없음 — src 복사본이 있는 위치에서 실행하거나 스텁을 주입하세요.');
    process.exitCode = 2;
  } else {
    const report = runEdgeFuzzAudit(targets, {
      seed: arg('--seed', 1),
      iterations: arg('--iterations', 200),
    });
    console.log(formatAuditReport(report));
    process.exitCode = report.ok ? 0 : 1;
  }
}
