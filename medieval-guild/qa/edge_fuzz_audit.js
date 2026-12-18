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
//          allowNonFinite?, requireSerializable?, duplicateModes?, reapply?}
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
  if (target.requireSerializable) {
    try {
      const round = JSON.parse(JSON.stringify(result ?? null));
      // JSON 왕복에서 -0 -> 0 은 무해하므로 이 검사에서만 동일 취급
      const same = snapshotValue(round, new Set(), { negZeroAsZero: true })
        === snapshotValue(result ?? null, new Set(), { negZeroAsZero: true });
      if (!same) {
        return { kind: 'not_serializable', detail: 'JSON 왕복 후 결과 불일치' };
      }
    } catch (err) {
      return { kind: 'not_serializable', detail: `JSON 직렬화 실패: ${err.message}` };
    }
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
    // 재적용: 결과 상태에 같은 연산을 다시 적용 (예: 정산 재시도) → check 통과해야 함
    try {
      const secondArgs = target.reapply.makeArgs(result, cloneValue(rawArgs));
      const second = target.fn(...cloneValue(secondArgs));
      const verdict = target.reapply.check(second, result);
      if (verdict !== true) return { kind: 'reapply_violation', detail: String(verdict || '재적용 위반') };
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
  let totalCases = 0;
  let failedCases = 0;

  for (const target of targets) {
    const baseArgs = typeof target.base === 'function' ? target.base() : target.base;
    byModule[target.module] ??= { cases: 0, failures: 0 };
    for (let i = 0; i < iterations; i++) {
      // 케이스 시드: 전체 시드 + 모듈/대상/순번에서 결정 → 실패 케이스 단독 재현 가능
      const caseSeed = hashSeed(`${seed}:${target.module}:${target.name}:${i}`);
      const rng = createSeededRng(caseSeed);
      // 앞부분은 엣지 코퍼스 전수 스윕, 이후는 랜덤 복합 변형
      const sweepEdge = i < EDGE_VALUES.length ? EDGE_VALUES[i] : null;
      const { args, edgeKinds } = mutateInput(baseArgs, rng, { sweepEdge });
      totalCases++;
      byModule[target.module].cases++;

      const failure = runCase(target, args);
      if (!failure) continue;
      failedCases++;
      byModule[target.module].failures++;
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
    seed,
    iterations,
    targets: targets.map((t) => `${t.module}.${t.name}`),
    totalCases,
    passedCases: totalCases - failedCases,
    failedCases,
    byModule,
    failures,
    ok: failedCases === 0,
  };
}

export function formatAuditReport(report) {
  const lines = [
    `edge_fuzz_audit seed=${report.seed} iterations=${report.iterations} ` +
    `cases=${report.totalCases} passed=${report.passedCases} failed=${report.failedCases}`,
  ];
  for (const [mod, s] of Object.entries(report.byModule)) {
    lines.push(`  ${mod}: cases=${s.cases} failures=${s.failures}`);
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

  // 정산: 재적용(같은 eventId 재전송) 시 이중 지급 금지 + 저장 직렬화 가능해야 함
  const settle = modules.world_events?.settleWorldEventReward;
  if (typeof settle === 'function') {
    targets.push({
      module: 'world_events',
      name: 'settleWorldEventReward',
      fn: settle,
      base: () => [{ silver: 287.20896, claimedEventIds: [] }, 'evt_1', { silver: 18 }],
      requireSerializable: true,
      invariant: (r) => {
        if (!r || typeof r !== 'object') return '결과가 객체가 아님';
        if (r.ok && !(Number.isFinite(r.save?.silver) && r.save.silver >= 0)) return '정산 후 잔액 비정상';
        return true;
      },
      reapply: {
        makeArgs: (r, args) => [r.save ?? args[0], args[1], args[2]],
        check: (second, first) => {
          if (!first.ok) return true; // 첫 정산이 거부됐으면 재적용도 거부/무변경이면 됨 (아래 공통 검사)
          if (second.ok && second.silverGranted > 0) return '재전송 정산 이중 지급';
          if (second.save?.silver !== first.save?.silver) return '재전송 정산 후 잔액 변동';
          return true;
        },
      },
    });
  }
  return targets;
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
