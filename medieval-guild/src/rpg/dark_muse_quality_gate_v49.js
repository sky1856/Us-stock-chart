// 다크뮤즈엔진 v1.7.0 — 테스트 자동화·품질 게이트 레이어 (순수 로직)
// 초코 규격(7915776003): import 0 · deps 주입 · fail-closed · 결정론(Math.random 금지)
// descriptor 스냅샷으로 던지는 getter를 실행하지 않는다.

export const MODULE_ID = 'dark_muse_quality_gate';
export const MODULE_VERSION = '1.7.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});

const MAX_DEPTH = 6;
const MAX_KEYS = 256;
const MAX_ARRAY = 1024;
const MAX_STRING = 4096;
const MAX_CASES = 512;
const MAX_TASKS = 256;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function fail(reason) { return { ok: false, reason }; }

// descriptor 기반 스냅샷: accessor(getter)는 실행하지 않고 거부한다.
function snapshot(value, depth) {
  if (depth > MAX_DEPTH) return fail('too-deep');
  if (value === null) return { ok: true, value: null };
  const t = typeof value;
  if (t === 'string') {
    if (value.length > MAX_STRING) return fail('string-too-long');
    return { ok: true, value };
  }
  if (t === 'boolean') return { ok: true, value };
  if (t === 'number') {
    if (!Number.isFinite(value)) return fail('non-finite-number');
    if (Math.abs(value) > Number.MAX_SAFE_INTEGER) return fail('number-too-large');
    return { ok: true, value };
  }
  if (t !== 'object') return fail('unsupported-type');
  if (Array.isArray(value)) {
    if (value.length > MAX_ARRAY) return fail('array-too-long');
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, i);
      if (!d) return fail('sparse-array');
      if (!('value' in d)) return fail('accessor-not-allowed');
      const s = snapshot(d.value, depth + 1);
      if (!s.ok) return s;
      out.push(s.value);
    }
    return { ok: true, value: out };
  }
  const keys = Object.keys(value);
  if (keys.length > MAX_KEYS) return fail('too-many-keys');
  const out = {};
  for (const k of keys) {
    if (DANGEROUS_KEYS.has(k)) return fail('dangerous-key');
    const d = Object.getOwnPropertyDescriptor(value, k);
    if (!d || !('value' in d)) return fail('accessor-not-allowed');
    const s = snapshot(d.value, depth + 1);
    if (!s.ok) return s;
    out[k] = s.value;
  }
  return { ok: true, value: out };
}

function inputObject(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return fail('input-shape');
  return snapshot(input, 0);
}

function isIntIn(v, lo, hi) { return Number.isSafeInteger(v) && v >= lo && v <= hi; }

// 닷 반례 패턴 카탈로그 — 모든 블록 QA가 기본으로 포함해야 하는 케이스.
export const COUNTEREXAMPLE_CATALOG = Object.freeze([
  Object.freeze({ pattern: 'throwing-getter', expect: 'reject', note: 'descriptor 스냅샷, getter 실행 0회' }),
  Object.freeze({ pattern: 'sparse-array', expect: 'reject', note: '구멍 있는 배열 거부' }),
  Object.freeze({ pattern: 'prototype-key', expect: 'reject', note: '__proto__/constructor/prototype 키 거부' }),
  Object.freeze({ pattern: 'huge-number', expect: 'reject', note: 'MAX_SAFE_INTEGER 초과·MAX_VALUE 거부' }),
  Object.freeze({ pattern: 'non-finite', expect: 'reject', note: 'NaN/Infinity 거부, 대체 지급 없음' }),
  Object.freeze({ pattern: 'null-part', expect: 'reject', note: 'parts=[null] 등 null 원소 거부' }),
  Object.freeze({ pattern: 'external-receipt-id', expect: 'reject', note: '외부 receiptId 신뢰 금지, 내부 고정 키' }),
  Object.freeze({ pattern: 'duplicate-receipt', expect: 'paid-zero', note: '중복 재실행 paid:0, 잔액 불변, requested 분리' }),
  Object.freeze({ pattern: 'foreign-receipt', expect: 'ignore', note: '공용 장부의 타 시스템 영수증은 위조로 오판 금지' }),
  Object.freeze({ pattern: 'decimal-silver', expect: 'preserve', note: '287.20896 등 소수 은화 정본 보존, 화면은 정수' }),
  Object.freeze({ pattern: 'save-capacity', expect: 'reject', note: '저장 상한 초과 성공 계획 금지(100000자 경계)' }),
  Object.freeze({ pattern: 'ledger-capacity', expect: 'reject', note: '영수증 장부 상한 사전 검사' }),
  Object.freeze({ pattern: 'query-pays', expect: 'paid-zero', note: '조회/미리보기는 지급 금지' }),
  Object.freeze({ pattern: 'run-vs-global-record', expect: 'reject', note: '전역 플래그만으로 run 조건 보너스 금지' }),
  Object.freeze({ pattern: 'unregistered-id', expect: 'reject', note: '미등록 itemId는 세트 보너스 계산 제외/거부' }),
  Object.freeze({ pattern: 'mobile-over-desktop', expect: 'reject', note: '모바일 verts/meshes가 데스크톱 초과 금지' }),
]);

const PATTERNS = COUNTEREXAMPLE_CATALOG.map((c) => c.pattern);

// 결정론 LCG (Numerical Recipes 상수). 같은 시드 → 같은 케이스열.
function lcg(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s;
  };
}

// 속성 기반 테스트 케이스 생성 계획. 실행은 호출자 몫, 여기는 계획만.
export function planPropertyCases(input) {
  const s = inputObject(input);
  if (!s.ok) return s;
  const { seed, count, patterns } = s.value;
  if (!isIntIn(seed, 0, 4294967295)) return fail('seed-shape');
  if (!isIntIn(count, 1, MAX_CASES)) return fail('count-range');
  let pool = PATTERNS;
  if (patterns !== undefined) {
    if (!Array.isArray(patterns) || patterns.length === 0) return fail('patterns-shape');
    for (const p of patterns) if (!PATTERNS.includes(p)) return fail('pattern-unknown');
    pool = [...new Set(patterns)];
  }
  const next = lcg(seed);
  const cases = [];
  for (let i = 0; i < count; i++) {
    const pattern = pool[next() % pool.length];
    const variant = next() % 100000;
    cases.push(Object.freeze({
      caseId: `${pattern}#${i}`,
      pattern,
      seed,
      index: i,
      variant,
      expect: COUNTEREXAMPLE_CATALOG.find((c) => c.pattern === pattern).expect,
    }));
  }
  return { ok: true, seed, count, cases: Object.freeze(cases) };
}

// 반례 축소(shrinking) 후보 계획: 크기 절반씩 줄이는 결정론 후보열.
export function planShrink(input) {
  const s = inputObject(input);
  if (!s.ok) return s;
  const { size, minSize } = s.value;
  if (!isIntIn(size, 0, 1000000)) return fail('size-range');
  const floor = minSize === undefined ? 0 : minSize;
  if (!isIntIn(floor, 0, size)) return fail('min-size-range');
  const candidates = [];
  let cur = size;
  while (cur > floor) {
    const nextSize = Math.max(floor, Math.floor(cur / 2));
    if (nextSize === cur) break;
    candidates.push(nextSize);
    cur = nextSize;
    if (candidates.length > 64) return fail('shrink-too-long');
  }
  return { ok: true, size, candidates: Object.freeze(candidates), steps: candidates.length };
}

// 커버리지·뮤테이션·통과율 품질 게이트. 임계 미달은 fail-closed로 차단.
export function evaluateQualityGate(input) {
  const s = inputObject(input);
  if (!s.ok) return s;
  const v = s.value;
  const pct = (x) => typeof x === 'number' && x >= 0 && x <= 100;
  if (!pct(v.coveragePct) || !pct(v.mutationPct)) return fail('pct-range');
  if (!isIntIn(v.passed, 0, 1000000) || !isIntIn(v.failed, 0, 1000000)) return fail('count-range');
  const flaky = v.flaky === undefined ? 0 : v.flaky;
  if (!isIntIn(flaky, 0, 1000000)) return fail('count-range');
  const minCoverage = v.minCoveragePct === undefined ? 80 : v.minCoveragePct;
  const minMutation = v.minMutationPct === undefined ? 60 : v.minMutationPct;
  if (!pct(minCoverage) || !pct(minMutation)) return fail('pct-range');
  const reasons = [];
  if (v.failed > 0) reasons.push('tests-failed');
  if (v.passed + v.failed === 0) reasons.push('no-tests');
  if (v.coveragePct < minCoverage) reasons.push('coverage-below-gate');
  if (v.mutationPct < minMutation) reasons.push('mutation-below-gate');
  if (flaky > 0) reasons.push('flaky-tests');
  return {
    ok: true,
    gate: reasons.length === 0 ? 'pass' : 'block',
    reasons: Object.freeze(reasons),
    coveragePct: v.coveragePct,
    mutationPct: v.mutationPct,
    total: v.passed + v.failed,
  };
}

// 회귀 스냅샷 비교: 키 단위 추가/삭제/변경 + 결정론 지문.
// 정규 직렬화: 중첩 객체·배열까지 재귀 포함하고 키를 정렬한다.
// (JSON.stringify(obj, 최상위키배열)는 중첩 키를 걸러내 hp 10→20 같은
//  중첩 변경이 지문에 반영되지 않는 닷 반례가 있었다.)
// 입력은 snapshot()을 거친 값만 오므로 유한 수치·문자열·불리언·null·
// 배열·일반 객체만 있고 깊이도 제한돼 있어 재귀가 안전하다.
function canonicalStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalStringify(v)).join(',')}]`;
  }
  const parts = Object.keys(value).sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalStringify(value[k])}`);
  return `{${parts.join(',')}}`;
}

function fingerprint(obj) {
  const text = canonicalStringify(obj);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function compareSnapshot(input) {
  const s = inputObject(input);
  if (!s.ok) return s;
  const { before, after } = s.value;
  if (before === null || typeof before !== 'object' || Array.isArray(before)) return fail('before-shape');
  if (after === null || typeof after !== 'object' || Array.isArray(after)) return fail('after-shape');
  const added = [], removed = [], changed = [];
  for (const k of Object.keys(after).sort()) if (!(k in before)) added.push(k);
  for (const k of Object.keys(before).sort()) {
    if (!(k in after)) removed.push(k);
    // 중첩 값까지 정규 직렬화로 비교: 중첩 변경을 잡고, 키 순서만
    // 다른 경우는 변경으로 오판하지 않는다.
    else if (canonicalStringify(before[k]) !== canonicalStringify(after[k])) changed.push(k);
  }
  const beforeFingerprint = fingerprint(before);
  const afterFingerprint = fingerprint(after);
  return {
    ok: true,
    // 회귀 판정은 지문이 아니라 내용(정규 직렬화) 비교로 한다.
    // 지문이 우연히 같아도(충돌) 내용이 다르면 identical은 false다.
    identical: canonicalStringify(before) === canonicalStringify(after),
    added: Object.freeze(added),
    removed: Object.freeze(removed),
    changed: Object.freeze(changed),
    beforeFingerprint,
    afterFingerprint,
    fingerprintEqual: beforeFingerprint === afterFingerprint,
  };
}

// QA 매니페스트 병렬 실행 웨이브 계획: 의존 위상 정렬, 사이클 거부, 임계경로.
export function planQaWaves(input) {
  const s = inputObject(input);
  if (!s.ok) return s;
  const { tasks, maxParallel } = s.value;
  if (!Array.isArray(tasks) || tasks.length === 0 || tasks.length > MAX_TASKS) return fail('tasks-shape');
  const cap = maxParallel === undefined ? 4 : maxParallel;
  if (!isIntIn(cap, 1, 64)) return fail('parallel-range');
  const byId = new Map();
  for (const t of tasks) {
    if (t === null || typeof t !== 'object' || Array.isArray(t)) return fail('task-shape');
    if (typeof t.id !== 'string' || t.id.length === 0 || t.id.length > 128) return fail('task-id');
    if (byId.has(t.id)) return fail('task-duplicate');
    const deps = t.deps === undefined ? [] : t.deps;
    if (!Array.isArray(deps) || deps.some((d) => typeof d !== 'string')) return fail('task-deps');
    const dur = t.durationMs === undefined ? 1 : t.durationMs;
    if (!isIntIn(dur, 0, 3600000)) return fail('task-duration');
    byId.set(t.id, { id: t.id, deps: [...new Set(deps)], durationMs: dur });
  }
  for (const t of byId.values()) for (const d of t.deps) if (!byId.has(d)) return fail('dep-unknown');
  const done = new Set();
  const waves = [];
  const finishAt = new Map();
  let remaining = new Set(byId.keys());
  while (remaining.size > 0) {
    const ready = [...remaining]
      .filter((id) => byId.get(id).deps.every((d) => done.has(d)))
      .sort();
    if (ready.length === 0) return fail('dep-cycle');
    // 병렬 상한만큼만 한 웨이브에, 나머지는 다음 웨이브로 미룬다.
    const wave = ready.slice(0, cap);
    for (const id of wave) {
      const t = byId.get(id);
      const start = t.deps.reduce((m, d) => Math.max(m, finishAt.get(d) || 0), 0);
      finishAt.set(id, start + t.durationMs);
      done.add(id);
      remaining.delete(id);
    }
    waves.push(Object.freeze(wave));
    if (waves.length > MAX_TASKS) return fail('waves-too-many');
  }
  const criticalPathMs = Math.max(...finishAt.values());
  return { ok: true, waves: Object.freeze(waves), waveCount: waves.length, criticalPathMs, maxParallel: cap };
}

// 실패 분류: 재시도 가능 여부까지 결정론으로 판정.
export function classifyFailure(input) {
  const s = inputObject(input);
  if (!s.ok) return s;
  const { message, exitCode } = s.value;
  if (typeof message !== 'string') return fail('message-shape');
  if (exitCode !== undefined && !isIntIn(exitCode, -1, 255)) return fail('exit-code-range');
  const m = message.toLowerCase();
  let category = 'unknown', retryable = false;
  if (m.includes('429') || m.includes('rate limit')) { category = 'rate-limit'; }
  else if (m.includes('approval') || m.includes('denied') || m.includes('expired')) { category = 'approval'; }
  else if (m.includes('timeout') || m.includes('timed out')) { category = 'timeout'; retryable = true; }
  else if (m.includes('syntaxerror') || m.includes('unexpected token')) { category = 'syntax'; }
  else if (m.includes('assert') || m.includes('expected')) { category = 'assertion'; }
  else if (m.includes('econnreset') || m.includes('network')) { category = 'network'; retryable = true; }
  // 429·승인 거부는 재시도 금지 규칙이 분류보다 우선한다.
  if (category === 'rate-limit' || category === 'approval') retryable = false;
  return { ok: true, category, retryable, exitCode: exitCode === undefined ? null : exitCode };
}

const SAFE_TOKEN = /^[A-Za-z0-9_.\/-]+$/;

// 재현 명령 생성: 셸 메타문자는 거부해 명령 주입을 막는다.
export function planReproCommand(input) {
  const s = inputObject(input);
  if (!s.ok) return s;
  const { file, seed, caseId } = s.value;
  if (typeof file !== 'string' || !SAFE_TOKEN.test(file) || file.includes('..')) return fail('file-unsafe');
  if (!file.endsWith('.js') && !file.endsWith('.mjs')) return fail('file-shape');
  let cmd = `node ${file}`;
  if (seed !== undefined) {
    if (!isIntIn(seed, 0, 4294967295)) return fail('seed-shape');
    cmd += ` --seed ${seed}`;
  }
  if (caseId !== undefined) {
    if (typeof caseId !== 'string' || !/^[A-Za-z0-9_#.\/-]+$/.test(caseId)) return fail('case-unsafe');
    cmd += ` --case ${caseId}`;
  }
  return { ok: true, command: cmd };
}

export function describeQualityGate() {
  return Object.freeze({
    id: MODULE_ID,
    version: MODULE_VERSION,
    patterns: Object.freeze([...PATTERNS]),
    functions: Object.freeze([
      'planPropertyCases', 'planShrink', 'evaluateQualityGate',
      'compareSnapshot', 'planQaWaves', 'classifyFailure', 'planReproCommand',
    ]),
  });
}
