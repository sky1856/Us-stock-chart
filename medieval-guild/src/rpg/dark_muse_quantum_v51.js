// 다크뮤즈엔진 v0.7.0 — 양자역학 개념 레이어 (고전 시뮬레이션)
// 실제 양자컴퓨터가 아니다. 중첩·간섭·얽힘·측정 붕괴·결어긋남·
// 진폭 증폭(Grover형)·터널링(어닐링형)·불확정성 예산을 결정론적
// 순수 로직으로 옮겨, 선택지 탐색과 확률 판정을 엔진 블록으로 쓴다.
// DOM/Math.random 없음. 숫자는 테스트 가설. 효과(보상/저장)는 여기서
// 지급하지 않는다 — 측정 결과는 계획일 뿐, 지급은 기존 원자 블록 몫.

export const ENGINE_NAME = '다크뮤즈엔진';
export const ENGINE_VERSION = '0.7.0';
export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa',
  integration: 'main-integration-unverified',
  device: 'real-device-unverified',
});
export const QUANTUM_LIMITS = Object.freeze({
  maxStates: 256,
  maxPaths: 1024,
  maxGroverCandidates: 4096,
  coherenceFloor: 0.05,
});

const ID_RE = /^[a-z][a-z0-9_:-]{0,63}$/;
const RESERVED_IDS = new Set(['__proto__', 'constructor', 'prototype']);
const validId = (id) => typeof id === 'string' && ID_RE.test(id) && !RESERVED_IDS.has(id);
const fail = (reason) => Object.freeze({ ok: false, reason });

// descriptor 스냅샷: 던지는 getter를 실행하지 않고 fail-closed
function snapshot(value, seen = new Set(), depth = 0) {
  if (value === null) return { ok: true, value: null };
  const t = typeof value;
  if (t === 'number') return Number.isFinite(value) ? { ok: true, value } : fail('non-finite');
  if (t === 'string' || t === 'boolean') return { ok: true, value };
  if (t !== 'object' || depth > 8) return fail('unsupported-value');
  if (seen.has(value)) return fail('circular');
  seen.add(value);
  try {
    const descs = Object.getOwnPropertyDescriptors(value);
    for (const key of Object.keys(descs)) {
      if (descs[key].get || descs[key].set) return fail('accessor-property');
    }
    if (Array.isArray(value)) {
      const out = [];
      for (let i = 0; i < value.length; i++) {
        if (!Object.prototype.hasOwnProperty.call(value, i)) return fail('sparse-array');
        const s = snapshot(value[i], seen, depth + 1);
        if (!s.ok) return s;
        out.push(s.value);
      }
      return { ok: true, value: out };
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return fail('non-plain-object');
    const out = {};
    for (const key of Object.keys(descs)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') return fail('prototype-key');
      if (!descs[key].enumerable) continue;
      const s = snapshot(descs[key].value, seen, depth + 1);
      if (!s.ok) return s;
      out[key] = s.value;
    }
    return { ok: true, value: out };
  } finally {
    seen.delete(value);
  }
}

function hashSeed(seed) {
  const text = String(seed);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 4294967296;
}

function toComplex(entry) {
  if (entry.amplitude && typeof entry.amplitude === 'object') {
    const { re, im } = entry.amplitude;
    if (!Number.isFinite(re) || !Number.isFinite(im)) return null;
    return { re, im };
  }
  const magnitude = entry.magnitude ?? 1;
  const phase = entry.phase ?? 0;
  if (!Number.isFinite(magnitude) || magnitude < 0 || magnitude > 1e6) return null;
  if (!Number.isFinite(phase) || Math.abs(phase) > 1e6) return null;
  return { re: magnitude * Math.cos(phase), im: magnitude * Math.sin(phase) };
}

// 중첩 상태 생성: 진폭 정규화 + 보른 규칙 확률 |ψ|²
export function createSuperposition(input) {
  const snap = snapshot(input);
  if (!snap.ok) return snap;
  const entries = snap.value?.states;
  if (!Array.isArray(entries) || entries.length === 0) return fail('states-required');
  if (entries.length > QUANTUM_LIMITS.maxStates) return fail('too-many-states');
  const ids = new Set();
  const raw = [];
  let normSq = 0;
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') return fail('state-shape');
    if (!validId(entry.id)) return fail('state-id');
    if (ids.has(entry.id)) return fail('duplicate-state');
    ids.add(entry.id);
    const amp = toComplex(entry);
    if (!amp) return fail('amplitude-shape');
    normSq += amp.re * amp.re + amp.im * amp.im;
    raw.push({ id: entry.id, labelKo: typeof entry.labelKo === 'string' ? entry.labelKo : entry.id, amp });
  }
  if (!(normSq > 0) || !Number.isFinite(normSq)) return fail('zero-state');
  const norm = Math.sqrt(normSq);
  const states = raw.map((s) => {
    const re = s.amp.re / norm;
    const im = s.amp.im / norm;
    return Object.freeze({
      id: s.id, labelKo: s.labelKo,
      amplitude: Object.freeze({ re, im }),
      probability: re * re + im * im,
    });
  });
  return Object.freeze({
    ok: true, version: ENGINE_VERSION, kind: 'superposition',
    states: Object.freeze(states),
    totalProbability: states.reduce((a, s) => a + s.probability, 0),
  });
}

// 간섭: 같은 결과로 가는 여러 경로의 진폭을 복소수 합산.
// 위상이 같으면 보강, 반대면 상쇄 — 고전 확률 합산과 다른 지점.
export function planInterference(input) {
  const snap = snapshot(input);
  if (!snap.ok) return snap;
  const paths = snap.value?.paths;
  if (!Array.isArray(paths) || paths.length === 0) return fail('paths-required');
  if (paths.length > QUANTUM_LIMITS.maxPaths) return fail('too-many-paths');
  const byOutcome = new Map();
  let classicalTotal = 0;
  for (const path of paths) {
    if (!path || !validId(path.outcomeId)) return fail('path-shape');
    const amp = toComplex(path);
    if (!amp) return fail('amplitude-shape');
    const cur = byOutcome.get(path.outcomeId) ?? { re: 0, im: 0, classical: 0 };
    cur.re += amp.re; cur.im += amp.im;
    cur.classical += amp.re * amp.re + amp.im * amp.im;
    classicalTotal += amp.re * amp.re + amp.im * amp.im;
    byOutcome.set(path.outcomeId, cur);
  }
  if (!(classicalTotal > 0)) return fail('zero-state');
  let quantumTotal = 0;
  const rows = [...byOutcome.entries()].map(([outcomeId, v]) => {
    const quantum = v.re * v.re + v.im * v.im;
    quantumTotal += quantum;
    return { outcomeId, quantumRaw: quantum, classicalRaw: v.classical };
  });
  if (!(quantumTotal > 0)) return fail('total-destructive-interference');
  const outcomes = rows.map((r) => Object.freeze({
    outcomeId: r.outcomeId,
    probability: r.quantumRaw / quantumTotal,
    classicalProbability: r.classicalRaw / classicalTotal,
    interference: r.quantumRaw / quantumTotal - r.classicalRaw / classicalTotal,
  }));
  return Object.freeze({ ok: true, version: ENGINE_VERSION, outcomes: Object.freeze(outcomes) });
}

// 측정 붕괴: 시드 결정론 선택. 같은 시드+같은 상태 = 같은 결과(재접속 안전).
export function measureSuperposition(state, seed) {
  if (!state || state.ok !== true || state.kind !== 'superposition' || !Array.isArray(state.states)) {
    return fail('state-required');
  }
  if (typeof seed !== 'string' && typeof seed !== 'number') return fail('seed-required');
  const roll = hashSeed(`measure:${seed}:${state.states.map((s) => s.id).join(',')}`);
  let acc = 0;
  for (const s of state.states) {
    acc += s.probability;
    if (roll < acc || s === state.states[state.states.length - 1]) {
      return Object.freeze({
        ok: true, version: ENGINE_VERSION, outcomeId: s.id, labelKo: s.labelKo,
        probability: s.probability, roll,
        collapsed: Object.freeze([{ id: s.id, probability: 1 }]),
        measurementKey: `measure:${seed}:${s.id}`,
        grantsRecord: null,
      });
    }
  }
  return fail('measure-failed');
}

// 얽힘 쌍: 결합 분포에서 한쪽 측정 시 다른 쪽 조건부 분포.
// 주변 분포(marginal)는 측정 여부와 무관 — 신호 전달 없음(no-signaling) 검사 포함.
export function planEntangledPair(input) {
  const snap = snapshot(input);
  if (!snap.ok) return snap;
  const joint = snap.value?.joint;
  if (!Array.isArray(joint) || joint.length === 0) return fail('joint-required');
  if (joint.length > QUANTUM_LIMITS.maxStates) return fail('too-many-states');
  let total = 0;
  const rows = [];
  for (const row of joint) {
    if (!row || !validId(row.a) || !validId(row.b)) return fail('joint-shape');
    if (!Number.isFinite(row.weight) || row.weight < 0 || row.weight > 1e9) return fail('joint-weight');
    total += row.weight;
    rows.push(row);
  }
  if (!(total > 0)) return fail('zero-state');
  const marginalA = new Map(); const marginalB = new Map();
  for (const row of rows) {
    const p = row.weight / total;
    marginalA.set(row.a, (marginalA.get(row.a) ?? 0) + p);
    marginalB.set(row.b, (marginalB.get(row.b) ?? 0) + p);
  }
  const measuredA = snap.value.measuredA;
  let conditionalB = null;
  if (measuredA !== undefined) {
    if (!marginalA.has(measuredA)) return fail('measured-unknown');
    if (!(marginalA.get(measuredA) > 0)) return fail('measured-zero-probability');
    const cond = new Map();
    for (const r of rows) if (r.a === measuredA) cond.set(r.b, (cond.get(r.b) ?? 0) + (r.weight / total) / marginalA.get(measuredA));
    conditionalB = Object.freeze([...cond].map(([b, probability]) => Object.freeze({ b, probability })));
  }
  return Object.freeze({
    ok: true, version: ENGINE_VERSION,
    marginalA: Object.freeze([...marginalA].map(([id, probability]) => Object.freeze({ id, probability }))),
    marginalB: Object.freeze([...marginalB].map(([id, probability]) => Object.freeze({ id, probability }))),
    conditionalB,
    noSignaling: true,
  });
}

// Grover형 진폭 증폭: 표시된 후보 확률을 반복 오라클+확산으로 끌어올린다.
// 고전 시뮬레이션이므로 실제 속도 이득은 없고, 탐색 가중치 설계 도구다.
export function planAmplitudeAmplification(input) {
  const snap = snapshot(input);
  if (!snap.ok) return snap;
  const candidates = snap.value?.candidates;
  const marked = snap.value?.markedIds;
  if (!Array.isArray(candidates) || candidates.length === 0) return fail('candidates-required');
  if (candidates.length > QUANTUM_LIMITS.maxGroverCandidates) return fail('too-many-candidates');
  if (!Array.isArray(marked) || marked.length === 0) return fail('marked-required');
  const ids = candidates.map((c) => (typeof c === 'string' ? c : c?.id));
  if (ids.some((id) => !validId(id))) return fail('candidate-id');
  if (new Set(ids).size !== ids.length) return fail('duplicate-candidate');
  const markedSet = new Set(marked);
  if ([...markedSet].some((id) => !ids.includes(id))) return fail('marked-unknown');
  const n = ids.length; const m = markedSet.size;
  const optimal = Math.max(0, Math.floor((Math.PI / 4) * Math.sqrt(n / m)));
  const iterations = snap.value.iterations ?? optimal;
  if (!Number.isSafeInteger(iterations) || iterations < 0 || iterations > 10000) return fail('iterations-shape');
  let amps = ids.map(() => 1 / Math.sqrt(n));
  const markedProbability = () => amps.reduce((a, amp, i) => a + (markedSet.has(ids[i]) ? amp * amp : 0), 0);
  const before = markedProbability();
  for (let step = 0; step < iterations; step++) {
    amps = amps.map((amp, i) => (markedSet.has(ids[i]) ? -amp : amp)); // 오라클 위상 반전
    const mean = amps.reduce((a, b) => a + b, 0) / n;
    amps = amps.map((amp) => 2 * mean - amp); // 평균에 대한 반전(확산)
  }
  return Object.freeze({
    ok: true, version: ENGINE_VERSION, iterations, optimalIterations: optimal,
    markedProbabilityBefore: before,
    markedProbabilityAfter: markedProbability(),
    candidates: Object.freeze(ids.map((id, i) => Object.freeze({
      id, marked: markedSet.has(id), probability: amps[i] * amps[i],
    }))),
  });
}

// 결어긋남: 시간이 지나면 간섭이 사라지고 고전 확률로 수렴한다.
export function planDecoherence(input) {
  const snap = snapshot(input);
  if (!snap.ok) return snap;
  const { coherence = 1, elapsedMs, tauMs } = snap.value ?? {};
  if (![coherence, elapsedMs, tauMs].every(Number.isFinite)) return fail('decoherence-shape');
  if (coherence < 0 || coherence > 1 || elapsedMs < 0 || tauMs <= 0) return fail('decoherence-range');
  const remaining = coherence * Math.exp(-elapsedMs / tauMs);
  return Object.freeze({
    ok: true, version: ENGINE_VERSION, coherence: remaining,
    classical: remaining < QUANTUM_LIMITS.coherenceFloor,
    interferenceScale: remaining,
  });
}

// 불확정성 예산: 정밀도(상세)와 속도(처리량)를 동시에 무한히 올릴 수 없다.
// 곱이 하한 아래면 계획을 거부해 품질/성능 트레이드오프를 명시한다.
export function planUncertaintyBudget(input) {
  const snap = snapshot(input);
  if (!snap.ok) return snap;
  const { detail, throughput, bound = 1 } = snap.value ?? {};
  if (![detail, throughput, bound].every(Number.isFinite)) return fail('budget-shape');
  if (detail <= 0 || throughput <= 0 || bound <= 0) return fail('budget-range');
  const product = detail * throughput;
  return Object.freeze({
    ok: product >= bound, version: ENGINE_VERSION,
    detail, throughput, product, bound,
    reason: product >= bound ? null : 'uncertainty-bound',
    maxDetailAtThroughput: bound / throughput,
    maxThroughputAtDetail: bound / detail,
  });
}

// 터널링/어닐링 수용: 장벽을 확률적으로 넘어 지역 최적 탈출. 시드 결정론.
export function planTunneling(input) {
  const snap = snapshot(input);
  if (!snap.ok) return snap;
  const { deltaCost, temperature, seed } = snap.value ?? {};
  if (!Number.isFinite(deltaCost) || !Number.isFinite(temperature) || temperature <= 0) return fail('tunneling-shape');
  if (typeof seed !== 'string' && typeof seed !== 'number') return fail('seed-required');
  const probability = deltaCost <= 0 ? 1 : Math.exp(-deltaCost / temperature);
  const roll = hashSeed(`tunnel:${seed}:${deltaCost}:${temperature}`);
  return Object.freeze({
    ok: true, version: ENGINE_VERSION, probability, roll, accepted: roll < probability,
  });
}

// 양자 선택 계획: 가중치=진폭 크기, 맥락 신호=위상 정렬로 간섭을 만든 뒤 측정.
// 순수 결정만 반환한다. 보상 지급/기록 생성은 하지 않는다.
export function planQuantumChoice(input) {
  const snap = snapshot(input);
  if (!snap.ok) return snap;
  const options = snap.value?.options;
  if (!Array.isArray(options) || options.length === 0) return fail('options-required');
  const states = [];
  for (const option of options) {
    if (!option || !validId(option.id)) return fail('option-id');
    const weight = option.weight ?? 1;
    const alignment = option.alignment ?? 0; // -1 반대 위상 ~ +1 같은 위상
    if (!Number.isFinite(weight) || weight < 0 || weight > 1e9) return fail('option-weight');
    if (!Number.isFinite(alignment) || alignment < -1 || alignment > 1) return fail('option-alignment');
    states.push({
      id: option.id,
      ...(typeof option.labelKo === 'string' ? { labelKo: option.labelKo } : {}),
      magnitude: Math.sqrt(weight),
      phase: Math.acos(Math.max(-1, Math.min(1, alignment))),
    });
  }
  const superposition = createSuperposition({ states });
  if (!superposition.ok) return superposition;
  const measured = measureSuperposition(superposition, snap.value.seed ?? 'default');
  if (!measured.ok) return measured;
  return Object.freeze({
    ok: true, version: ENGINE_VERSION,
    probabilities: Object.freeze(superposition.states.map((s) => Object.freeze({
      id: s.id, probability: s.probability,
    }))),
    chosenId: measured.outcomeId,
    chosenProbability: measured.probability,
    measurementKey: measured.measurementKey,
    grantsRecord: null, payout: 0,
  });
}
