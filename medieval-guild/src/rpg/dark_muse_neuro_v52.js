// dark_muse_neuro_v52.js — 다크뮤즈엔진 v0.7.0 (신경 가소성), 본편 미연결
// 틀 밖 혁신: DAG를 사람이 짜는 대신, 엔진이 실행 이력에서 스스로 배선을 학습한다.
//  헤비안 학습(함께 발화하면 연결 강화) · 예측 선행계산 · 블록 융합 · 자기치유 · 수면 통합 · 진화 최적화
// 순수 ES module: DOM/Math.random/네트워크/저장소 접근 없음. 모든 학습은 결정론·불변 반환.
// 안전 불변식: effect/reward/state 블록은 절대 선행계산·캐시·순서변경 대상이 아니다.

export const DARK_MUSE_NEURO = Object.freeze({
  name: '다크뮤즈엔진', version: '0.7.0', codename: 'neuroplasticity',
  features: Object.freeze([
    'hebbian-synapse-learning', 'markov-prediction', 'speculative-pure-precompute',
    'block-fusion-macros', 'circuit-breaker-self-heal', 'sleep-consolidation',
    'deterministic-evolution', 'attention-budget',
  ]),
});
export const VERIFICATION_LEVELS = Object.freeze({
  module: '순수 로직 단위 QA', integration: '본편/다크초코엔진 통합 미검증', device: '실기기 미검증',
});
export const NEURO_LIMITS = Object.freeze({
  maxBlocks: 256, maxSynapses: 4096, maxSequence: 128, maxEpisodes: 512,
  maxDepth: 16, maxCost: 1000000, maxGenerations: 64, maxPopulation: 32,
});
const EFFECTS = Object.freeze(['pure', 'query', 'effect', 'reward', 'state']);
const SPECULATIVE_OK = new Set(['pure', 'query']);
const ID = /^[a-z][a-z0-9_]*$/;
const fail = (reason, extra = {}) => ({ ok: false, reason, ...extra });
const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
  && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const round6 = (x) => Math.round(x * 1e6) / 1e6;

function snap(v, seen = new Set(), depth = 0) {
  if (depth > NEURO_LIMITS.maxDepth) return null;
  if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? (Object.is(v, -0) ? 0 : v) : null;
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

function validBlocks(blocks) {
  if (!Array.isArray(blocks) || !blocks.length || blocks.length > NEURO_LIMITS.maxBlocks) return null;
  const byId = new Map();
  for (const b of blocks) {
    if (!isPlain(b) || !ID.test(b.id ?? '') || byId.has(b.id)
      || !EFFECTS.includes(b.effect ?? 'pure')
      || !(typeof (b.cost ?? 1) === 'number' && (b.cost ?? 1) >= 0 && (b.cost ?? 1) <= NEURO_LIMITS.maxCost)) return null;
    byId.set(b.id, { id: b.id, effect: b.effect ?? 'pure', cost: b.cost ?? 1 });
  }
  return byId;
}

function validNetwork(raw) {
  const net = snap(raw);
  if (!isPlain(net)) return null;
  const byId = validBlocks(net.blocks);
  if (!byId || !Array.isArray(net.synapses) || net.synapses.length > NEURO_LIMITS.maxSynapses
    || !Array.isArray(net.transitions) || net.transitions.length > NEURO_LIMITS.maxSynapses
    || !Number.isSafeInteger(net.episodes) || net.episodes < 0) return null;
  const seen = new Set();
  for (const s of net.synapses) {
    if (!isPlain(s) || !byId.has(s.from) || !byId.has(s.to) || s.from === s.to
      || !(s.weight >= 0 && s.weight <= 1) || !Number.isSafeInteger(s.count) || s.count < 0
      || seen.has(`${s.from}>${s.to}`)) return null;
    seen.add(`${s.from}>${s.to}`);
  }
  const seenT = new Set();
  for (const t of net.transitions) {
    if (!isPlain(t) || !byId.has(t.from) || !byId.has(t.to)
      || !Number.isSafeInteger(t.count) || t.count < 0 || seenT.has(`${t.from}>${t.to}`)) return null;
    seenT.add(`${t.from}>${t.to}`);
  }
  return { net, byId };
}

const sortEdges = (edges) => edges.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1
  : a.to < b.to ? -1 : a.to > b.to ? 1 : 0));

export function createNetwork(rawBlocks) {
  const blocks = snap(rawBlocks);
  const byId = validBlocks(blocks);
  if (!byId) return fail('network-shape');
  return {
    ok: true,
    network: {
      version: DARK_MUSE_NEURO.version,
      blocks: [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : 1)),
      synapses: [], transitions: [], episodes: 0,
    },
  };
}

// 헤비안 학습: 연속 발화 쌍은 강하게, 같은 에피소드 동시활성은 약하게 강화하고,
// 모든 시냅스는 조금씩 망각(decay)한다. 실패 에피소드는 연결을 약화시킨다.
export function learnEpisode(rawNet, rawEpisode) {
  const v = validNetwork(rawNet);
  const ep = snap(rawEpisode);
  if (!v || !isPlain(ep) || !Array.isArray(ep.sequence)
    || !ep.sequence.length || ep.sequence.length > NEURO_LIMITS.maxSequence
    || !ep.sequence.every((id) => v.byId.has(id))
    || typeof (ep.success ?? true) !== 'boolean') return fail('episode-shape');
  const learnRate = ep.learnRate ?? 0.2;
  const decay = ep.decay ?? 0.01;
  if (!(learnRate > 0 && learnRate <= 1) || !(decay >= 0 && decay < 1)) return fail('episode-shape');
  const sign = (ep.success ?? true) ? 1 : -1;
  const syn = new Map(v.net.synapses.map((s) => [`${s.from}>${s.to}`, { ...s }]));
  for (const s of syn.values()) s.weight = round6(clamp01(s.weight * (1 - decay)));
  const bump = (from, to, amount) => {
    if (from === to) return;
    const key = `${from}>${to}`;
    const cur = syn.get(key) ?? { from, to, weight: 0, count: 0 };
    cur.weight = round6(clamp01(cur.weight + sign * amount * (1 - cur.weight)));
    cur.count += 1;
    syn.set(key, cur);
  };
  for (let i = 0; i + 1 < ep.sequence.length; i += 1) bump(ep.sequence[i], ep.sequence[i + 1], learnRate);
  const uniq = [...new Set(ep.sequence)];
  for (const a of uniq) for (const b of uniq) if (a !== b) bump(a, b, learnRate * 0.1);
  const trans = new Map(v.net.transitions.map((t) => [`${t.from}>${t.to}`, { ...t }]));
  if (sign > 0) {
    for (let i = 0; i + 1 < ep.sequence.length; i += 1) {
      const key = `${ep.sequence[i]}>${ep.sequence[i + 1]}`;
      const cur = trans.get(key) ?? { from: ep.sequence[i], to: ep.sequence[i + 1], count: 0 };
      cur.count += 1;
      trans.set(key, cur);
    }
  }
  const synapses = sortEdges([...syn.values()].filter((s) => s.weight > 0));
  if (synapses.length > NEURO_LIMITS.maxSynapses) return fail('budget-exceeded');
  return {
    ok: true,
    network: {
      version: DARK_MUSE_NEURO.version, blocks: v.net.blocks,
      synapses, transitions: sortEdges([...trans.values()]), episodes: v.net.episodes + 1,
    },
  };
}

// 다음 블록 예측: 마르코프 전이 확률 70% + 시냅스 가중치 30%. 결정론 동률 처리(id 순).
export function predictNext(rawNet, rawHistory, rawTopK = 3) {
  const v = validNetwork(rawNet);
  const history = snap(rawHistory);
  if (!v || !Array.isArray(history) || !history.length || history.length > NEURO_LIMITS.maxSequence
    || !history.every((id) => v.byId.has(id))
    || !Number.isSafeInteger(rawTopK) || rawTopK < 1 || rawTopK > 32) return fail('predict-shape');
  const last = history[history.length - 1];
  const trans = v.net.transitions.filter((t) => t.from === last);
  const total = trans.reduce((a, t) => a + t.count, 0);
  const scores = new Map();
  for (const t of trans) scores.set(t.to, (scores.get(t.to) ?? 0) + 0.7 * (total ? t.count / total : 0));
  for (const s of v.net.synapses) if (s.from === last) scores.set(s.to, (scores.get(s.to) ?? 0) + 0.3 * s.weight);
  const ranked = [...scores.entries()]
    .map(([id, score]) => ({ id, score: round6(score), effect: v.byId.get(id).effect }))
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  const sum = ranked.reduce((a, r) => a + r.score, 0);
  return {
    ok: true, from: last,
    predictions: ranked.slice(0, rawTopK).map((r) => ({ ...r, probability: sum ? round6(r.score / sum) : 0 })),
  };
}

// 예측 선행계산: 확률 높은 pure/query만 예산 안에서 미리 계산한다.
// effect/reward/state는 예측이 맞아도 절대 미리 실행하지 않는다(지급·저장 안전).
export function planSpeculative(rawNet, rawHistory, rawBudget) {
  const budget = snap(rawBudget);
  if (!isPlain(budget) || !(budget.maxCost >= 0 && budget.maxCost <= NEURO_LIMITS.maxCost)
    || !(budget.minProbability >= 0 && budget.minProbability <= 1)) return fail('budget-shape');
  const pred = predictNext(rawNet, rawHistory, 32);
  if (!pred.ok) return pred;
  const v = validNetwork(rawNet);
  let spent = 0;
  const precompute = []; const excludedEffects = [];
  for (const p of pred.predictions) {
    if (p.probability < budget.minProbability) continue;
    if (!SPECULATIVE_OK.has(p.effect) || (p.effect === 'query' && budget.verifiedReadOnly !== true)) { excludedEffects.push(p.id); continue; }
    const cost = v.byId.get(p.id).cost;
    if (spent + cost > budget.maxCost) continue;
    spent += cost;
    precompute.push({ id: p.id, probability: p.probability, cost });
  }
  return { ok: true, planOnly: true, payout: 0, requiresVerifiedReadOnlyRegistry: true, precompute, excludedEffects, spent, savedIfHit: spent };
}

// 블록 융합: 늘 붙어 다니는 강한 연결은 매크로 블록 후보로 제안한다(겹침 없는 탐욕 선택).
// effect 포함 매크로는 원자 실행 필수 표시를 붙인다.
export function planFusion(rawNet, rawThreshold = 0.8) {
  const v = validNetwork(rawNet);
  if (!v || !(rawThreshold > 0 && rawThreshold <= 1)) return fail('fusion-shape');
  const strong = v.net.synapses.filter((s) => s.weight >= rawThreshold)
    .sort((a, b) => b.weight - a.weight || (a.from < b.from ? -1 : a.from > b.from ? 1 : a.to < b.to ? -1 : 1));
  const used = new Set(); const macros = [];
  for (const s of strong) {
    if (used.has(s.from) || used.has(s.to)) continue;
    used.add(s.from); used.add(s.to);
    const effects = [v.byId.get(s.from).effect, v.byId.get(s.to).effect];
    macros.push({
      macroId: `fuse_${s.from}_${s.to}`, steps: [s.from, s.to], weight: s.weight,
      requiresAtomic: effects.some((e) => !SPECULATIVE_OK.has(e)),
      cost: v.byId.get(s.from).cost + v.byId.get(s.to).cost,
    });
  }
  return { ok: true, macros };
}

// 자기치유 서킷브레이커: 실패율 높으면 차단하고 폴백으로 우회, 쿨다운 뒤 탐침 1회만 허용.
export function planSelfHeal(rawHealth, rawNowMs) {
  const health = snap(rawHealth);
  if (!Array.isArray(health) || !health.length || health.length > NEURO_LIMITS.maxBlocks
    || !Number.isSafeInteger(rawNowMs) || rawNowMs < 0) return fail('health-shape');
  const ids = new Set();
  for (const h of health) {
    if (!isPlain(h) || !ID.test(h.id ?? '') || ids.has(h.id)
      || !Number.isSafeInteger(h.failures) || h.failures < 0
      || !Number.isSafeInteger(h.successes) || h.successes < 0
      || !Number.isSafeInteger(h.lastFailureAt ?? 0) || (h.lastFailureAt ?? 0) < 0
      || !(h.cooldownMs === undefined || (Number.isSafeInteger(h.cooldownMs) && h.cooldownMs >= 0))
      || !(h.fallbackId === undefined || ID.test(h.fallbackId))) return fail('health-shape');
    ids.add(h.id);
  }
  const routes = health.map((h) => {
    const total = h.failures + h.successes;
    const rate = total ? h.failures / total : 0;
    const cooldown = h.cooldownMs ?? 60000;
    let state = 'closed';
    if (h.failures >= 3 && rate >= 0.5) {
      state = rawNowMs - (h.lastFailureAt ?? 0) >= cooldown ? 'half-open' : 'open';
    }
    return {
      id: h.id, state, failureRate: round6(rate),
      routeTo: state === 'open' ? (h.fallbackId ?? null) : h.id,
      probeOnly: state === 'half-open',
    };
  });
  return { ok: true, routes };
}

// 수면 통합: 하루 이력을 재생해 학습하고, 약한 시냅스는 가지치기, 강한 연결은 매크로로 굳힌다.
export function consolidate(rawNet, rawEpisodes, rawPruneBelow = 0.05) {
  const episodes = snap(rawEpisodes);
  if (!Array.isArray(episodes) || episodes.length > NEURO_LIMITS.maxEpisodes
    || !(rawPruneBelow >= 0 && rawPruneBelow < 1)) return fail('consolidate-shape');
  let net = rawNet;
  for (const ep of episodes) {
    const next = learnEpisode(net, ep);
    if (!next.ok) return next;
    net = next.network;
  }
  const before = net.synapses.length;
  net = { ...net, synapses: net.synapses.filter((s) => s.weight >= rawPruneBelow) };
  const fusion = planFusion(net);
  return {
    ok: true, network: net,
    stats: { replayed: episodes.length, prunedSynapses: before - net.synapses.length, macros: fusion.macros },
  };
}

// 진화 최적화: 의존성·effect 상대순서를 깨지 않는 교환만 허용하는 결정론 유전 탐색.
// 원래 순서보다 나쁜 결과는 반환하지 않는다.
export function evolveOrder(rawSteps, rawOptions = {}) {
  const steps = snap(rawSteps);
  const opts = snap(rawOptions);
  if (!Array.isArray(steps) || steps.length > NEURO_LIMITS.maxBlocks || !isPlain(opts)) {
    return fail('evolve-shape');
  }
  const byId = new Map();
  for (const s of steps) {
    if (!isPlain(s) || !ID.test(s.id ?? '') || byId.has(s.id) || !EFFECTS.includes(s.effect ?? 'pure')
      || !(typeof (s.cost ?? 1) === 'number' && (s.cost ?? 1) >= 0 && (s.cost ?? 1) <= NEURO_LIMITS.maxCost)
      || !Array.isArray(s.deps ?? []) || !(s.deps ?? []).every((d) => ID.test(d))) return fail('evolve-shape');
    byId.set(s.id, { id: s.id, effect: s.effect ?? 'pure', cost: s.cost ?? 1, deps: [...(s.deps ?? [])] });
  }
  for (const s of byId.values()) for (const d of s.deps) if (!byId.has(d) || d === s.id) return fail('evolve-shape');
  const seed = opts.seed ?? 1;
  const generations = opts.generations ?? 16;
  const populationSize = opts.population ?? 12;
  if (!Number.isSafeInteger(seed) || !Number.isSafeInteger(generations)
    || generations < 1 || generations > NEURO_LIMITS.maxGenerations
    || !Number.isSafeInteger(populationSize) || populationSize < 2 || populationSize > NEURO_LIMITS.maxPopulation) {
    return fail('evolve-shape');
  }
  const original = steps.map((s) => s.id);
  const posOf = (order) => new Map(order.map((id, i) => [id, i]));
  const valid = (order) => {
    const pos = posOf(order);
    for (const s of byId.values()) for (const d of s.deps) if (pos.get(d) > pos.get(s.id)) return false;
    const eff = order.filter((id) => !SPECULATIVE_OK.has(byId.get(id).effect));
    const effOrig = original.filter((id) => !SPECULATIVE_OK.has(byId.get(id).effect));
    return eff.every((id, i) => id === effOrig[i]);
  };
  if (!valid(original)) return fail('order-invalid');
  // 적합도: 임계경로 비용(병렬 웨이브 기준) — 낮을수록 좋다.
  const fitness = (order) => {
    const depth = new Map();
    let critical = 0;
    for (const id of order) {
      const s = byId.get(id);
      const d = s.cost + Math.max(0, ...s.deps.map((dep) => depth.get(dep) ?? 0));
      depth.set(id, d);
      critical = Math.max(critical, d);
    }
    return critical;
  };
  let rngState = (seed >>> 0) || 1;
  const rand = () => { // mulberry32 결정론
    rngState = (rngState + 0x6D2B79F5) >>> 0;
    let t = rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const mutate = (order) => {
    const next = [...order];
    if (next.length < 2) return next;
    for (let tries = 0; tries < 8; tries += 1) {
      const i = Math.floor(rand() * (next.length - 1));
      [next[i], next[i + 1]] = [next[i + 1], next[i]];
      if (valid(next)) return next;
      [next[i], next[i + 1]] = [next[i + 1], next[i]];
    }
    return next;
  };
  let population = [original];
  while (population.length < populationSize) population.push(mutate(original));
  let best = original; let bestScore = fitness(original);
  for (let g = 0; g < generations; g += 1) {
    population.sort((a, b) => fitness(a) - fitness(b));
    if (fitness(population[0]) < bestScore) { best = population[0]; bestScore = fitness(population[0]); }
    const parents = population.slice(0, Math.max(2, populationSize >> 1));
    population = [best];
    while (population.length < populationSize) {
      population.push(mutate(parents[Math.floor(rand() * parents.length)]));
    }
  }
  return {
    ok: true, order: best, criticalPathCost: bestScore,
    originalCriticalPathCost: fitness(original), improved: bestScore < fitness(original),
  };
}

// 주의 예산: 현저성(salience) 제곱근 비례로 정수 예산을 정확히 나눈다(최대잔여법).
export function attentionBudget(rawCandidates, rawTotal) {
  const candidates = snap(rawCandidates);
  if (!Array.isArray(candidates) || !candidates.length || candidates.length > NEURO_LIMITS.maxBlocks
    || !Number.isSafeInteger(rawTotal) || rawTotal < 0) return fail('attention-shape');
  const ids = new Set();
  for (const c of candidates) {
    if (!isPlain(c) || !ID.test(c.id ?? '') || ids.has(c.id)
      || !(typeof c.salience === 'number' && c.salience >= 0 && c.salience <= NEURO_LIMITS.maxCost)) {
      return fail('attention-shape');
    }
    ids.add(c.id);
  }
  const weights = candidates.map((c) => Math.sqrt(c.salience));
  const sum = weights.reduce((a, w) => a + w, 0);
  const raw = candidates.map((c, i) => ({
    id: c.id, exact: sum ? (rawTotal * weights[i]) / sum : rawTotal / candidates.length,
  }));
  const alloc = raw.map((r) => ({ id: r.id, amount: Math.floor(r.exact), frac: r.exact - Math.floor(r.exact) }));
  let remain = rawTotal - alloc.reduce((a, r) => a + r.amount, 0);
  const byFrac = [...alloc].sort((a, b) => b.frac - a.frac || (a.id < b.id ? -1 : 1));
  for (let i = 0; remain > 0; i = (i + 1) % byFrac.length) { byFrac[i].amount += 1; remain -= 1; }
  return { ok: true, allocations: alloc.map(({ id, amount }) => ({ id, amount })), total: rawTotal };
}
