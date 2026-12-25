// dark_muse_theory_v52.js — 다크뮤즈엔진 v0.7.0 (v52 theory pack), 본편 미연결
// 이론 공부 적용: Adapton 수요구동 / CRDT join-semilattice / 범주론 합성 /
// DBSP Z-set 델타 / Shannon 엔트로피 / PID 피드백 제어.
// 순수 ES module: DOM/Math.random/네트워크/저장소 접근 없음. 숫자 가설.

export const DARK_MUSE_THEORY = Object.freeze({
  name: '다크뮤즈엔진', version: '0.7.0', codename: 'v52-theory',
  theories: Object.freeze([
    'adapton-demand-driven', 'crdt-join-semilattice', 'category-composition',
    'dbsp-zset-delta', 'shannon-entropy-cache', 'pid-feedback-budget',
  ]),
});
export const VERIFICATION_LEVELS = Object.freeze({
  module: '순수 로직 단위 QA', integration: '본편/다크초코엔진 통합 미검증', device: '실기기 미검증',
});
export const THEORY_SOURCES = Object.freeze([
  'http://matthewhammer.org/adapton/adapton-pldi2014.pdf',
  'https://semicolony.dev/papers/crdts',
  'https://learnings.n14n.dev/plans/composable-vs-configurable-architecture/02-algebraic-foundations-of-composition/',
  'https://arxiv.org/pdf/2203.16684',
  'https://arxiv.org/html/2409.20331v1/',
  'http://www.es.mdh.se/pdf_publications/2053.pdf',
]);
export const THEORY_LIMITS = Object.freeze({
  maxNodes: 256, maxEntries: 512, maxDepth: 16, maxWeight: 1000000,
});

const ID = /^[a-z][a-z0-9_]*$/;
const fail = (reason, extra = {}) => ({ ok: false, reason, ...extra });
const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
  && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

function snap(v, seen = new Set(), depth = 0) {
  if (depth > THEORY_LIMITS.maxDepth) return null;
  if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
  if (typeof v === 'number') return finite(v) ? (Object.is(v, -0) ? 0 : v) : null;
  if (!v || typeof v !== 'object' || seen.has(v)) return null;
  seen.add(v);
  try {
    if (Array.isArray(v)) {
      if (Object.keys(v).length !== v.length) return null;
      const out = [];
      for (let i = 0; i < v.length; i += 1) {
        const d = Object.getOwnPropertyDescriptor(v, String(i));
        if (!d || !('value' in d)) return null;
        const c = snap(d.value, seen, depth + 1);
        if (c === null && d.value !== null) return null;
        out.push(c);
      }
      return out;
    }
    if (!isPlain(v)) return null;
    const out = {};
    for (const k of Object.keys(v).sort()) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return null;
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !('value' in d)) return null;
      const c = snap(d.value, seen, depth + 1);
      if (c === null && d.value !== null) return null;
      out[k] = c;
    }
    return out;
  } finally { seen.delete(v); }
}
const snapped = (v) => { const c = snap(v); return (c === null && v !== null) ? undefined : c; };

// 1) Adapton: 관찰자가 요구한 출력의 조상만 계산 계획에 넣는다 (수요구동).
export function planDemand(rawNodes, rawDemanded) {
  const nodes = snapped(rawNodes); const demanded = snapped(rawDemanded);
  if (!Array.isArray(nodes) || !nodes.length || nodes.length > THEORY_LIMITS.maxNodes
    || !Array.isArray(demanded) || !demanded.length
    || !demanded.every((d) => ID.test(d ?? '')) || new Set(demanded).size !== demanded.length) {
    return fail('demand-shape');
  }
  const byId = new Map();
  for (const n of nodes) {
    const deps = n && (n.deps ?? []);
    if (!isPlain(n) || !ID.test(n.id ?? '') || byId.has(n.id) || !Array.isArray(deps)
      || !deps.every((d) => ID.test(d)) || new Set(deps).size !== deps.length
      || !['pure', 'effect'].includes(n.effect ?? 'pure')) return fail('demand-shape');
    byId.set(n.id, { id: n.id, deps, effect: n.effect ?? 'pure' });
  }
  for (const n of byId.values()) for (const d of n.deps) if (!byId.has(d)) return fail('unknown-dependency', { id: d });
  for (const d of demanded) if (!byId.has(d)) return fail('unknown-demand', { id: d });
  const needed = new Set(); const stack = [...demanded];
  while (stack.length) {
    const id = stack.pop();
    if (needed.has(id)) continue;
    needed.add(id); stack.push(...byId.get(id).deps);
  }
  // 위상 순서 (순환이면 fail-closed)
  const order = []; const state = new Map();
  const visit = (id) => {
    if (state.get(id) === 2) return true;
    if (state.get(id) === 1) return false;
    state.set(id, 1);
    for (const d of byId.get(id).deps) if (!visit(d)) return false;
    state.set(id, 2); order.push(id); return true;
  };
  for (const d of demanded) if (!visit(d)) return fail('dependency-cycle');
  const skipped = [...byId.keys()].filter((id) => !needed.has(id)).sort();
  return { ok: true, order, skipped, savedRatio: skipped.length / byId.size };
}

// 2) CRDT: 상태 병합이 교환·결합·멱등인 join-semilattice (G-Counter + 영수증 집합 + 버전벡터).
function validLedger(s) {
  if (!isPlain(s) || !isPlain(s.counters) || !Array.isArray(s.receipts) || !isPlain(s.versions)) return false;
  const ck = Object.keys(s.counters); const vk = Object.keys(s.versions);
  if (ck.length > THEORY_LIMITS.maxEntries || vk.length > THEORY_LIMITS.maxEntries
    || s.receipts.length > THEORY_LIMITS.maxEntries) return false;
  if (!ck.every((k) => ID.test(k) && Number.isSafeInteger(s.counters[k]) && s.counters[k] >= 0)) return false;
  if (!vk.every((k) => ID.test(k) && Number.isSafeInteger(s.versions[k]) && s.versions[k] >= 0)) return false;
  return s.receipts.every((r) => typeof r === 'string' && r.length > 0 && r.length <= 128)
    && new Set(s.receipts).size === s.receipts.length;
}
export function mergeLedger(rawA, rawB) {
  const a = snapped(rawA); const b = snapped(rawB);
  if (!validLedger(a) || !validLedger(b)) return fail('ledger-shape');
  const joinMax = (x, y) => {
    const out = {};
    for (const k of [...new Set([...Object.keys(x), ...Object.keys(y)])].sort()) out[k] = Math.max(x[k] ?? 0, y[k] ?? 0);
    return out;
  };
  const receipts = [...new Set([...a.receipts, ...b.receipts])].sort();
  if (receipts.length > THEORY_LIMITS.maxEntries) return fail('ledger-capacity');
  const counters = joinMax(a.counters, b.counters);
  const counterTotal = Object.values(counters).reduce((s, v) => s + v, 0);
  if (!Number.isSafeInteger(counterTotal)) return fail('ledger-capacity');
  // 정본은 거래 ID(receipts) 집합이다. 장치별 카운터 합계는 같은 거래를
  // 기기 수만큼 중복 계산할 수 있어 은화·보상 지급에 연결하면 안 된다.
  return { ok: true, state: { counters, receipts, versions: joinMax(a.versions, b.versions) },
    total: receipts.length, canonicalTotal: receipts.length, counterTotal, counterTotalForPayout: false };
}

// 3) 범주론/모노이드: 단계 합성은 결합적이고 항등 단계가 있어야 한다.
export function composePipeline(rawStages) {
  const stages = snapped(rawStages);
  if (!Array.isArray(stages) || stages.length > THEORY_LIMITS.maxNodes) return fail('pipeline-shape');
  let totalCost = 0; const effects = [];
  for (const s of stages) {
    if (!isPlain(s) || !ID.test(s.id ?? '') || !finite(s.cost) || s.cost < 0 || s.cost > THEORY_LIMITS.maxWeight
      || !['pure', 'effect', 'identity'].includes(s.effect ?? 'pure')) return fail('pipeline-shape');
    if ((s.effect ?? 'pure') === 'identity' && s.cost !== 0) return fail('identity-not-neutral', { id: s.id });
    totalCost += s.cost;
    if (!Number.isSafeInteger(Math.round(totalCost * 1000))) return fail('pipeline-capacity');
    if ((s.effect ?? 'pure') === 'effect') effects.push(s.id);
  }
  // 결합법칙: 어떤 그룹핑으로 합쳐도 총비용 동일함을 좌/우 접기로 검증
  const left = stages.reduce((acc, s) => acc + s.cost, 0);
  const right = stages.reduceRight((acc, s) => s.cost + acc, 0);
  if (Math.abs(left - right) > 1e-9) return fail('associativity-broken');
  return { ok: true, totalCost, effects, stageCount: stages.length, associative: true };
}

// 4) DBSP Z-set: 삽입 +w / 철회 -w 델타만으로 뷰를 유지한다.
export function applyZSet(rawState, rawDelta) {
  const state = snapped(rawState); const delta = snapped(rawDelta);
  const valid = (m) => isPlain(m) && Object.keys(m).length <= THEORY_LIMITS.maxEntries
    && Object.entries(m).every(([k, v]) => k.length > 0 && k.length <= 128
      && Number.isSafeInteger(v) && Math.abs(v) <= THEORY_LIMITS.maxWeight);
  if (!valid(state) || !valid(delta)) return fail('zset-shape');
  const next = { ...state }; let changed = 0;
  for (const [k, w] of Object.entries(delta)) {
    const v = (next[k] ?? 0) + w;
    if (!Number.isSafeInteger(v) || Math.abs(v) > THEORY_LIMITS.maxWeight) return fail('zset-capacity');
    if (v === 0) delete next[k]; else next[k] = v;
    if (w !== 0) changed += 1;
  }
  const sorted = {};
  for (const k of Object.keys(next).sort()) sorted[k] = next[k];
  return {
    ok: true, state: sorted, changed,
    distinct: Object.keys(sorted).length,
    totalWeight: Object.values(sorted).reduce((s, v) => s + v, 0),
  };
}

// 5) Shannon 엔트로피: 접근 분포의 불확실성으로 메모이즈 이득을 추정한다.
export function entropyCachePlan(rawEntries) {
  const entries = snapped(rawEntries);
  if (!Array.isArray(entries) || !entries.length || entries.length > THEORY_LIMITS.maxEntries) return fail('entropy-shape');
  let totalCount = 0;
  for (const e of entries) {
    if (!isPlain(e) || !ID.test(e.id ?? '') || !finite(e.count) || e.count < 0
      || !finite(e.computeCost) || e.computeCost < 0 || !finite(e.sizeBytes) || e.sizeBytes < 0) return fail('entropy-shape');
    totalCount += e.count;
  }
  if (!(totalCount > 0) || new Set(entries.map((e) => e.id)).size !== entries.length) return fail('entropy-shape');
  let entropy = 0;
  const scored = entries.map((e) => {
    const p = e.count / totalCount;
    if (p > 0) entropy -= p * Math.log2(p);
    // 기대 절감 = 재사용 확률 × 계산비용, 비용 = 크기 비례 보관 비용(가설 계수 0.001)
    const benefit = p * e.computeCost - e.sizeBytes * 0.001;
    return { id: e.id, p, benefit, memoize: benefit > 0 };
  }).sort((x, y) => y.benefit - x.benefit);
  return {
    ok: true, entropyBits: entropy, maxEntropyBits: Math.log2(entries.length),
    memoize: scored.filter((s) => s.memoize).map((s) => s.id), scored,
  };
}

// 6) PID 피드백: 프레임 시간 오차로 다음 단계 예산을 조절 (anti-windup 클램프).
export function pidBudgetPlan(raw) {
  const input = snapped(raw);
  if (!isPlain(input) || !finite(input.targetMs) || input.targetMs <= 0
    || !Array.isArray(input.samplesMs) || !input.samplesMs.length
    || input.samplesMs.length > THEORY_LIMITS.maxEntries
    || !input.samplesMs.every((v) => finite(v) && v >= 0)
    || !finite(input.currentBudget) || input.currentBudget <= 0) return fail('pid-shape');
  const kp = input.kp ?? 0.5; const ki = input.ki ?? 0.1; const kd = input.kd ?? 0.05;
  const min = input.minBudget ?? 1; const max = input.maxBudget ?? input.currentBudget * 4;
  if (![kp, ki, kd, min, max].every(finite) || kp < 0 || ki < 0 || kd < 0 || min <= 0 || max < min) return fail('pid-shape');
  const errors = input.samplesMs.map((v) => input.targetMs - v); // 양수 = 여유 있음
  const last = errors[errors.length - 1];
  const integralRaw = errors.reduce((s, v) => s + v, 0);
  const integral = Math.max(-input.targetMs * 4, Math.min(input.targetMs * 4, integralRaw)); // anti-windup
  const derivative = errors.length > 1 ? last - errors[errors.length - 2] : 0;
  const adjust = (kp * last + ki * integral + kd * derivative) / input.targetMs;
  const boundedAdjust = Math.max(-0.5, Math.min(0.5, adjust));
  const nextBudget = Math.max(min, Math.min(max, input.currentBudget * (1 + boundedAdjust)));
  return {
    ok: true, nextBudget, adjustRatio: adjust, integral, derivative,
    saturated: nextBudget === min || nextBudget === max, requiresMeasurement: true, defaultGameBudget: false,
  };
}
