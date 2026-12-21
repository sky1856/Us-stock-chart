// Dark Muse Engine v2.3.0 — proactive intelligence layer (v49 naming per
// DarkChoco integration spec). Turns the engine from reactive to proactive
// without any external model: goal-oriented planning (goal decomposition,
// priority scoring, exact integer resource budgets, dependency waves),
// situation awareness (state-change detection and preemptive anomaly
// alerts with dedupe), an autonomous work queue (file-overlap prevention,
// parallel waves, next-task selection on completion), self-evaluation
// (result quality score, failure-cause classification, strategy weight
// adjustment), and safety guards (big decisions escalate to approval,
// stop directives apply immediately, approval-card bypass is forbidden,
// merge requires explicit approval). Pure logic, no DOM, no Math.random,
// import 0: merging these files changes no game behavior until staged
// wiring. Every plan is a proposal object; executing it stays with the
// caller under the existing approval rules.
export const ENGINE_VERSION = '2.3.0';
export const MODULE_ID = 'dark_muse_proactive';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const LIMITS = Object.freeze({
  goals: 256, tasks: 512, metrics: 512, results: 1024, elements: 4096,
  budgetMax: 1000000, weightMin: 0.25, weightMax: 3,
});
export const STOP_WORDS = Object.freeze(['중단', '빼', '그만해도 되겠다', 'stop', 'halt']);
export const BIG_DECISION_KINDS = Object.freeze([
  'merge', 'delete-save-data', 'remove-feature', 'spend-money', 'publish',
  'change-economy-rules', 'external-send',
]);
const FAILURE_CAUSES = Object.freeze([
  'rate-limit', 'approval-denied', 'approval-expired', 'safety-block',
  'counterexample', 'overlap-conflict', 'timeout', 'unknown',
]);

const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_./-]{0,255}$/;
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round4 = (v) => Math.round(v * 10000) / 10000;

// Descriptor-only snapshot: throwing getters are never executed, sparse
// arrays / prototype keys / non-finite or huge numbers are rejected.
function snapshot(value, depth = 0, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER ? value : undefined;
  if (typeof value !== 'object' || depth > 32 || seen.has(value)) return undefined;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > LIMITS.elements) return undefined;
      const out = [];
      for (let i = 0; i < value.length; i++) {
        const d = Object.getOwnPropertyDescriptor(value, String(i));
        if (!d || !('value' in d)) return undefined;
        const v = snapshot(d.value, depth + 1, seen);
        if (v === undefined && d.value !== undefined) return undefined;
        out.push(v);
      }
      seen.delete(value);
      return Object.freeze(out);
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return undefined;
    const out = {};
    for (const key of Object.keys(value)) {
      if (BAD_KEYS.has(key)) return undefined;
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) return undefined;
      const v = snapshot(d.value, depth + 1, seen);
      if (v === undefined && d.value !== undefined) return undefined;
      out[key] = v;
    }
    seen.delete(value);
    return Object.freeze(out);
  } catch { return undefined; }
}
const snapInput = (input) => {
  const s = snapshot(input);
  return s && typeof s === 'object' && !Array.isArray(s) ? s : undefined;
};
const isId = (v) => typeof v === 'string' && ID_RE.test(v) && !BAD_KEYS.has(v);
const idList = (v, max) => {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > max) return undefined;
  const out = [];
  for (const x of v) { if (!isId(x) || out.includes(x)) return undefined; out.push(x); }
  return out;
};
const isScore = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

// Topological waves over id -> deps. Returns waves of ids, or undefined on
// unknown dependency / cycle. Deterministic: ids sorted inside each wave
// unless a comparator is supplied.
function topoWaves(nodes, compare) {
  const remaining = new Map(nodes.map((n) => [n.id, new Set(n.deps)]));
  for (const n of nodes) for (const d of n.deps) if (!remaining.has(d)) return undefined;
  const waves = [];
  const done = new Set();
  while (remaining.size > 0) {
    const ready = [...remaining.entries()]
      .filter(([, deps]) => [...deps].every((d) => done.has(d)))
      .map(([id]) => id);
    if (ready.length === 0) return undefined; // cycle
    ready.sort(compare);
    waves.push(Object.freeze(ready));
    for (const id of ready) { done.add(id); remaining.delete(id); }
  }
  return Object.freeze(waves);
}

// Goal-oriented planning: decompose goals, score priority from value,
// urgency and confidence, split an integer resource budget exactly
// (largest-remainder, sums to the budget), and order execution in
// dependency waves. A goal whose deps are missing or cyclic fails closed.
export function planGoals(input) {
  const s = snapInput(input);
  if (!s || !Array.isArray(s.goals) || s.goals.length === 0 || s.goals.length > LIMITS.goals) return fail('goals-shape');
  if (!Number.isSafeInteger(s.budget) || s.budget < 0 || s.budget > LIMITS.budgetMax) return fail('budget-shape');
  const goals = [];
  const seen = new Set();
  for (const g of s.goals) {
    if (!g || typeof g !== 'object' || !isId(g.id) || seen.has(g.id)) return fail('goal-entry');
    if (!isScore(g.value) || !isScore(g.urgency) || !isScore(g.confidence)) return fail('goal-score');
    const deps = idList(g.deps, LIMITS.goals);
    if (!deps || deps.includes(g.id)) return fail('goal-deps');
    seen.add(g.id);
    goals.push({ id: g.id, deps, score: round4(g.value * 0.5 + g.urgency * 0.3 + g.confidence * 0.2) });
  }
  const byScore = (a, b) => {
    const ga = goals.find((g) => g.id === a); const gb = goals.find((g) => g.id === b);
    return gb.score - ga.score || (a < b ? -1 : 1);
  };
  const waves = topoWaves(goals, byScore);
  if (!waves) return fail('goal-graph');
  const totalScore = goals.reduce((sum, g) => sum + g.score, 0);
  const alloc = goals.map((g) => {
    const exact = totalScore === 0 ? s.budget / goals.length : (s.budget * g.score) / totalScore;
    return { id: g.id, score: g.score, base: Math.floor(exact), frac: exact - Math.floor(exact) };
  });
  let rest = s.budget - alloc.reduce((sum, a) => sum + a.base, 0);
  const byFrac = [...alloc].sort((a, b) => b.frac - a.frac || (a.id < b.id ? -1 : 1));
  for (let i = 0; rest > 0; i = (i + 1) % byFrac.length) { byFrac[i].base += 1; rest -= 1; }
  const budgetById = new Map(alloc.map((a) => [a.id, a.base]));
  return ok({
    waves,
    goals: Object.freeze(goals
      .map((g) => Object.freeze({ id: g.id, score: g.score, budget: budgetById.get(g.id), deps: Object.freeze([...g.deps]) }))
      .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1))),
    budgetTotal: alloc.reduce((sum, a) => sum + a.base, 0),
  });
}

// Situation awareness: compare metric snapshots, flag threshold crossings
// and sharp deltas before they become failures, dedupe repeated alerts by
// metric+kind so one anomaly raises one alert.
export function detectSituation(input) {
  const s = snapInput(input);
  if (!s || !Array.isArray(s.metrics) || s.metrics.length > LIMITS.metrics) return fail('metrics-shape');
  const alerts = [];
  const seenAlert = new Set();
  let changed = 0;
  for (const m of s.metrics) {
    if (!m || typeof m !== 'object' || !isId(m.id)
      || typeof m.before !== 'number' || !Number.isFinite(m.before)
      || typeof m.after !== 'number' || !Number.isFinite(m.after)) return fail('metric-entry');
    const warn = m.warnAbove; const crit = m.critAbove;
    if ((warn !== undefined && (typeof warn !== 'number' || !Number.isFinite(warn)))
      || (crit !== undefined && (typeof crit !== 'number' || !Number.isFinite(crit)))) return fail('metric-threshold');
    if (m.after !== m.before) changed += 1;
    const delta = m.after - m.before;
    const ratio = m.before === 0 ? (m.after === 0 ? 1 : Infinity) : Math.abs(m.after / m.before);
    let kind = null; let severity = null;
    if (crit !== undefined && m.after >= crit && m.before < crit) { kind = 'crit-crossing'; severity = 'blocker'; }
    else if (warn !== undefined && m.after >= warn && m.before < warn) { kind = 'warn-crossing'; severity = 'major'; }
    else if (ratio >= 3 && Math.abs(delta) >= 1) { kind = 'sharp-delta'; severity = 'minor'; }
    if (kind && !seenAlert.has(`${m.id}:${kind}`)) {
      seenAlert.add(`${m.id}:${kind}`);
      alerts.push(Object.freeze({ metricId: m.id, kind, severity, before: m.before, after: m.after, delta: round4(delta) }));
    }
  }
  const rank = { blocker: 0, major: 1, minor: 2 };
  alerts.sort((a, b) => rank[a.severity] - rank[b.severity] || (a.metricId < b.metricId ? -1 : 1));
  return ok({ alerts: Object.freeze(alerts), changed, quiet: alerts.length === 0 });
}

// Repository-path normalization for overlap checks: 'src/rpg/rules.js',
// 'src/rpg/./rules.js', 'src//rpg/rules.js', './src/rpg/rules.js' and
// backslash forms are the SAME file and must never share a wave.
// '..' segments resolve lexically; escaping the repository root, empty
// results, drive/absolute forms and control characters fail closed.
export function normalizeRepoPath(path) {
  if (typeof path !== 'string' || path.length === 0 || path.length > 512) return undefined;
  if (/[\u0000-\u001f\u007f]/.test(path)) return undefined;
  const unified = path.replace(/\\/g, '/');
  if (/^[a-zA-Z]:/.test(unified)) return undefined;
  const parts = [];
  for (const seg of unified.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (parts.length === 0) return undefined; // escapes repository root
      parts.pop();
      continue;
    }
    parts.push(seg);
  }
  return parts.length > 0 ? parts.join('/') : undefined;
}

// Autonomous work queue: schedule tasks in parallel waves such that no two
// tasks in one wave touch the same file (overlap prevention), dependencies
// finish first, and a wave respects the parallelism budget. Completed ids
// are excluded and unlock their dependents, so the caller can ask for the
// next wave each time a block finishes.
export function planWorkQueue(input) {
  const s = snapInput(input);
  if (!s || !Array.isArray(s.tasks) || s.tasks.length > LIMITS.tasks) return fail('tasks-shape');
  const maxParallel = s.maxParallel === undefined ? 8 : s.maxParallel;
  if (!Number.isSafeInteger(maxParallel) || maxParallel < 1 || maxParallel > 64) return fail('parallel-shape');
  const completed = idList(s.completed, LIMITS.tasks);
  if (!completed) return fail('completed-shape');
  const doneSet = new Set(completed);
  const tasks = [];
  const seen = new Set();
  for (const t of s.tasks) {
    if (!t || typeof t !== 'object' || !isId(t.id) || seen.has(t.id)) return fail('task-entry');
    const deps = idList(t.deps, LIMITS.tasks);
    const rawFiles = t.files === undefined ? []
      : (Array.isArray(t.files) && t.files.length <= LIMITS.elements
        && t.files.every((f) => typeof f === 'string') ? t.files : undefined);
    if (!deps || !rawFiles || deps.includes(t.id)) return fail('task-shape');
    // Normalize before overlap checks so aliases of one file serialize.
    const files = [];
    for (const f of rawFiles) {
      const normalized = normalizeRepoPath(f);
      if (!normalized) return fail('task-file-path');
      if (!files.includes(normalized)) files.push(normalized);
    }
    seen.add(t.id);
    if (!doneSet.has(t.id)) tasks.push({ id: t.id, deps: deps.filter((d) => !doneSet.has(d)), files });
  }
  for (const t of tasks) for (const d of t.deps) if (!seen.has(d)) return fail('task-dep-unknown');
  const waves = [];
  const remaining = new Map(tasks.map((t) => [t.id, t]));
  const finished = new Set();
  while (remaining.size > 0) {
    const ready = [...remaining.values()]
      .filter((t) => t.deps.every((d) => finished.has(d)))
      .sort((a, b) => (a.id < b.id ? -1 : 1));
    if (ready.length === 0) return fail('task-cycle');
    const wave = [];
    const usedFiles = new Set();
    for (const t of ready) {
      if (wave.length >= maxParallel) break;
      if (t.files.some((f) => usedFiles.has(f))) continue; // overlap: next wave
      wave.push(t.id);
      for (const f of t.files) usedFiles.add(f);
    }
    if (wave.length === 0) return fail('task-overlap-deadlock');
    waves.push(Object.freeze(wave));
    for (const id of wave) { finished.add(id); remaining.delete(id); }
  }
  return ok({
    waves: Object.freeze(waves),
    next: waves.length > 0 ? waves[0] : Object.freeze([]),
    pending: tasks.length,
  });
}

// Self-evaluation: score result quality, classify failure causes, and
// adjust strategy weights (clamped, input never mutated) so strategies
// that keep failing get deprioritized and proven ones get preferred.
// Rate-limit / approval outcomes never retry automatically.
export function evaluateSelf(input) {
  const s = snapInput(input);
  if (!s || !Array.isArray(s.results) || s.results.length > LIMITS.results) return fail('results-shape');
  const weightsIn = s.weights === undefined ? {} : s.weights;
  if (!weightsIn || typeof weightsIn !== 'object' || Array.isArray(weightsIn)) return fail('weights-shape');
  const weights = {};
  for (const [k, v] of Object.entries(weightsIn)) {
    if (!isId(k) || typeof v !== 'number' || !Number.isFinite(v)) return fail('weights-entry');
    weights[k] = clamp(v, LIMITS.weightMin, LIMITS.weightMax);
  }
  const causes = {};
  let passed = 0; let failed = 0; let qualitySum = 0;
  for (const r of s.results) {
    if (!r || typeof r !== 'object' || !isId(r.strategy) || typeof r.ok !== 'boolean') return fail('result-entry');
    if (r.quality !== undefined && !isScore(r.quality)) return fail('result-quality');
    if (!r.ok && !FAILURE_CAUSES.includes(r.cause)) return fail('result-cause');
    const w = weights[r.strategy] === undefined ? 1 : weights[r.strategy];
    if (r.ok) {
      passed += 1;
      qualitySum += r.quality === undefined ? 1 : r.quality;
      weights[r.strategy] = round4(clamp(w + 0.05, LIMITS.weightMin, LIMITS.weightMax));
    } else {
      failed += 1;
      causes[r.cause] = (causes[r.cause] || 0) + 1;
      weights[r.strategy] = round4(clamp(w - 0.15, LIMITS.weightMin, LIMITS.weightMax));
    }
  }
  const total = passed + failed;
  return ok({
    passed, failed,
    qualityScore: total === 0 ? 1 : round4(qualitySum / total),
    causes: Object.freeze(causes),
    weights: Object.freeze(weights),
    noAutoRetry: Object.freeze(['rate-limit', 'approval-denied', 'approval-expired']),
  });
}

// Safety guard: decide whether a planned action may proceed autonomously,
// must escalate to explicit approval, or must halt. Stop directives halt
// immediately and outrank everything; approval bypass is always refused;
// merge and other big decisions need explicit approval on record.
export function safetyGuard(input) {
  const s = snapInput(input);
  if (!s || !isId(s.action)) return fail('action-shape');
  if (s.directive !== undefined && typeof s.directive !== 'string') return fail('directive-shape');
  if (typeof s.directive === 'string' && STOP_WORDS.some((w) => s.directive.includes(w))) {
    return ok({ decision: 'halt', reason: 'stop-directive', action: s.action });
  }
  if (s.bypassApproval === true) {
    return ok({ decision: 'refuse', reason: 'approval-bypass-forbidden', action: s.action });
  }
  if (BIG_DECISION_KINDS.includes(s.action) && s.explicitApproval !== true) {
    return ok({ decision: 'escalate', reason: 'big-decision-needs-explicit-approval', action: s.action });
  }
  if (s.action === 'merge' && s.explicitApproval === true && s.reviewPassed !== true) {
    return ok({ decision: 'escalate', reason: 'merge-needs-review-pass', action: s.action });
  }
  return ok({ decision: 'proceed', reason: 'within-autonomous-scope', action: s.action });
}

// One proactive cycle: guard first (halt/refuse/escalate short-circuits),
// then situation alerts, then the next work wave. The engine proposes;
// approval rules still govern execution.
export function planProactiveCycle(input) {
  const s = snapInput(input);
  if (!s) return fail('input-shape');
  const guard = safetyGuard(s.guard === undefined ? { action: 'work-queue' } : s.guard);
  if (!guard.ok) return guard;
  if (guard.decision !== 'proceed') {
    return ok({ decision: guard.decision, reason: guard.reason, alerts: Object.freeze([]), next: Object.freeze([]) });
  }
  const situation = detectSituation({ metrics: s.metrics === undefined ? [] : s.metrics });
  if (!situation.ok) return situation;
  const queue = planWorkQueue({
    tasks: s.tasks === undefined ? [] : s.tasks,
    completed: s.completed, maxParallel: s.maxParallel,
  });
  if (!queue.ok) return queue;
  return ok({
    decision: 'proceed',
    alerts: situation.alerts,
    next: queue.next,
    waves: queue.waves,
    pending: queue.pending,
  });
}
