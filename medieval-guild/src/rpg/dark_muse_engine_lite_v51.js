// dark_muse_engine_lite_v51.js — 다크뮤즈엔진 v0.6.0 (v51 lite), 본편 미연결
// 순수 ES module: DOM/Math.random/네트워크/저장소 접근 없음.

export const DARK_MUSE_LITE = Object.freeze({
  name: '다크뮤즈엔진', version: '0.6.0', codename: 'v51-lite',
  features: Object.freeze(['incremental-dag', 'memoization-cutoff', 'parallel-waves', 'budget-guard']),
  excludedPacks: Object.freeze(['archetype-soa', 'deterministic-codegen-plan', 'automation']),
  sizeBudgetBytes: 8192,
});
export const VERIFICATION_LEVELS = Object.freeze({
  module: '순수 로직 단위 QA', integration: '본편/다크초코엔진 통합 미검증', device: '실기기 미검증',
});
export const LITE_LIMITS = Object.freeze({ maxNodes: 256, maxEdges: 1024, maxCacheEntries: 256, maxDepth: 16 });

const ID = /^[a-z][a-z0-9_]*$/;
const fail = (reason, extra = {}) => ({ ok: false, reason, ...extra });
const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
  && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const own = (o, k) => { const d = o && typeof o === 'object' && Object.getOwnPropertyDescriptor(o, k); return d && 'value' in d ? d.value : undefined; };

function snap(v, seen = new Set(), depth = 0) {
  if (depth > LITE_LIMITS.maxDepth) return null;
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

export function liteHash(value) {
  const c = snap(value);
  if (c === null && value !== null) return fail('hash-shape');
  const text = JSON.stringify(c);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return { ok: true, hash: (h >>> 0).toString(16).padStart(8, '0') };
}

export function compileLite(rawNodes) {
  const nodes = snap(rawNodes);
  if (!Array.isArray(nodes) || !nodes.length || nodes.length > LITE_LIMITS.maxNodes) return fail('graph-shape');
  const byId = new Map(); let edges = 0;
  for (const n of nodes) {
    const deps = n && (n.deps ?? []);
    if (!isPlain(n) || !ID.test(n.id ?? '') || byId.has(n.id) || !Array.isArray(deps)
      || !deps.every((d) => ID.test(d)) || new Set(deps).size !== deps.length
      || !['pure', 'effect'].includes(n.effect ?? 'pure')) return fail('graph-shape');
    edges += deps.length;
    if (edges > LITE_LIMITS.maxEdges) return fail('budget-exceeded', { edges });
    byId.set(n.id, Object.freeze({ id: n.id, deps: Object.freeze([...deps]), effect: n.effect ?? 'pure' }));
  }
  const down = new Map([...byId.keys()].map((id) => [id, []]));
  const remaining = new Map();
  for (const n of byId.values()) {
    remaining.set(n.id, n.deps.length);
    for (const d of n.deps) {
      if (!byId.has(d)) return fail('unknown-dependency', { id: n.id, dep: d });
      down.get(d).push(n.id);
    }
  }
  const waves = []; const order = [];
  let frontier = [...byId.keys()].filter((id) => !remaining.get(id)).sort();
  while (frontier.length) {
    waves.push(Object.freeze(frontier)); order.push(...frontier);
    const next = [];
    for (const id of frontier) for (const d of down.get(id)) {
      remaining.set(d, remaining.get(d) - 1);
      if (!remaining.get(d)) next.push(d);
    }
    frontier = next.sort();
  }
  if (order.length !== byId.size) return fail('dependency-cycle');
  return {
    ok: true,
    graph: Object.freeze({
      version: DARK_MUSE_LITE.version, nodes: Object.freeze([...byId.values()]),
      order: Object.freeze(order), waves: Object.freeze(waves), edges,
      downstream: Object.freeze(Object.fromEntries([...down].map(([k, v]) => [k, Object.freeze(v.sort())]))),
    }),
  };
}

const graphOf = (raw) => {
  const g = own(raw, 'graph') ?? raw;
  if (!g || !Array.isArray(own(g, 'nodes'))) return null;
  const r = compileLite(own(g, 'nodes'));
  return r.ok ? r.graph : null;
};

export function planLiteIncremental(rawGraph, rawChanged) {
  const graph = graphOf(rawGraph); const changed = snap(rawChanged);
  if (!graph || !Array.isArray(changed) || !changed.every((id) => ID.test(id))) return fail('incremental-shape');
  const known = new Set(graph.order);
  if (changed.some((id) => !known.has(id))) return fail('unknown-node');
  const dirty = new Set(changed);
  for (const id of graph.order) if (dirty.has(id)) for (const d of graph.downstream[id]) dirty.add(d);
  return { ok: true, dirty: graph.order.filter((i) => dirty.has(i)), reused: graph.order.filter((i) => !dirty.has(i)) };
}

export function runLite(rawGraph, rawExecutors, rawInputs, rawCache = {}) {
  const graph = graphOf(rawGraph);
  const inputs = snap(rawInputs ?? {}); const cache = snap(rawCache ?? {});
  if (!graph || !isPlain(inputs) || !isPlain(cache)) return fail('incremental-shape');
  if (Object.keys(cache).length > LITE_LIMITS.maxCacheEntries) return fail('budget-exceeded');
  const outputs = {}; const nextCache = {}; const computed = []; const reused = [];
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  for (const id of graph.order) {
    const node = byId.get(id); const deps = {};
    for (const d of node.deps) deps[d] = outputs[d];
    const inputHash = liteHash({ input: inputs[id] ?? null, deps }).hash;
    const hit = cache[id];
    if (node.effect === 'pure' && isPlain(hit) && hit.inputHash === inputHash
      && liteHash(hit.output).hash === hit.outputHash) {
      outputs[id] = hit.output; nextCache[id] = hit; reused.push(id); continue;
    }
    const fn = own(rawExecutors, id);
    if (typeof fn !== 'function') return fail('executor-missing', { id });
    let output;
    try { output = fn(Object.freeze({ input: inputs[id] ?? null, deps: Object.freeze(deps) })); }
    catch { return fail('executor-threw', { id }); }
    const clean = snap(output);
    if (clean === null && output !== null) return fail('output-shape', { id });
    outputs[id] = clean;
    nextCache[id] = { inputHash, outputHash: liteHash(clean).hash, output: clean };
    computed.push(id);
  }
  return { ok: true, outputs, cache: nextCache, computed, reused, waves: graph.waves };
}

export function planLiteBudget(raw) {
  const s = snap(raw);
  if (!isPlain(s)) return fail('budget-shape');
  const nodes = s.nodes ?? 0; const edges = s.edges ?? 0; const cacheEntries = s.cacheEntries ?? 0;
  if (![nodes, edges, cacheEntries].every((n) => Number.isSafeInteger(n) && n >= 0)) return fail('budget-shape');
  const estBytes = nodes * 96 + edges * 32 + cacheEntries * 128;
  const within = nodes <= LITE_LIMITS.maxNodes && edges <= LITE_LIMITS.maxEdges
    && cacheEntries <= LITE_LIMITS.maxCacheEntries;
  return { ok: true, tier: within ? 'lite' : 'full', estBytes, limits: LITE_LIMITS, sizeBudgetBytes: DARK_MUSE_LITE.sizeBudgetBytes };
}
