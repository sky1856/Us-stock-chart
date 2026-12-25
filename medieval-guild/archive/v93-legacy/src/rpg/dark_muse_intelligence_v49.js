// Dark Muse Engine v2.0.1 — intelligence layer (v49 naming per DarkChoco
// integration spec). Makes the v1.9.0 auto-review smart without any external
// model: DOT counterexample pattern learning (similarity scoring against a
// catalog of past counterexamples), false-positive suppression (comment /
// string / test-code context weights with confidence scoring), severity
// inference (main-game, save-data and payout impact), fix-suggestion
// planning (per-pattern patch templates), feedback learning (accepted /
// rejected review history adjusts weights, clamped), novel-pattern
// detection (frequency anomalies and convention-deviation clusters), and
// explainability (evidence chain, confidence, counterexample example).
// Deterministic online-learning weights only. Pure logic, no DOM, no
// Math.random, import 0: merging these files changes no game behavior
// until staged wiring.
export const ENGINE_VERSION = '2.0.1';
export const MODULE_ID = 'dark_muse_intelligence';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const LIMITS = Object.freeze({
  findings: 1024, feedback: 4096, observations: 4096, tokens: 512, elements: 4096,
  weightMin: 0.25, weightMax: 3, learnRate: 0.1,
});
export const SEVERITIES = Object.freeze(['blocker', 'major', 'minor', 'info']);
const SEVERITY_RANK = Object.freeze({ blocker: 0, major: 1, minor: 2, info: 3 });

// Catalog of past DOT counterexamples and audit findings. tokens are the
// code-pattern signals that make a new finding similar to a known one;
// patch is the fix template the reviewer suggests; example is the concrete
// counterexample attached to the explanation.
export const COUNTEREXAMPLE_PATTERNS = Object.freeze([
  { id: 'throwing-getter', tokens: ['destructure', 'getter', 'accessor', 'descriptor'], severity: 'major', patch: 'descriptor-snapshot-first', example: 'destructuring input before descriptor checks executes a throwing receiptId getter' },
  { id: 'sparse-array', tokens: ['array', 'hole', 'length', 'index'], severity: 'major', patch: 'dense-array-check', example: 'sparse parts array passes length check but holes crash iteration' },
  { id: 'prototype-key', tokens: ['constructor', 'proto', 'prototype', 'key'], severity: 'major', patch: 'bad-key-reject', example: 'id "constructor" resolves through the prototype chain' },
  { id: 'huge-number', tokens: ['max-value', 'infinity', 'overflow', 'safe-integer'], severity: 'major', patch: 'finite-bound-check', example: 'Number.MAX_VALUE input overflows budget arithmetic' },
  { id: 'external-receipt', tokens: ['receipt', 'external', 'caller', 'id'], severity: 'blocker', patch: 'internal-receipt-key', example: 'caller-supplied receiptId bypasses duplicate-payout guard' },
  { id: 'duplicate-paid', tokens: ['duplicate', 'paid', 'rerun', 'reconnect'], severity: 'blocker', patch: 'paid-zero-on-duplicate', example: 'duplicate rerun reports paid amount while balance is unchanged' },
  { id: 'decimal-silver', tokens: ['silver', 'decimal', 'cents', 'rounding'], severity: 'blocker', patch: 'integer-unit-ledger', example: '287.20896 silver loses precision through cent rounding' },
  { id: 'save-capacity', tokens: ['save', 'capacity', 'serialize', 'chars'], severity: 'major', patch: 'capacity-precheck', example: 'success plan exceeds the 100000-char save limit and cannot persist' },
  { id: 'shared-ledger-foreign', tokens: ['ledger', 'foreign', 'shared', 'namespace'], severity: 'major', patch: 'ignore-foreign-receipts', example: 'another system receipt in a shared ledger is misclassified as forged' },
  { id: 'query-payout', tokens: ['query', 'preview', 'payout', 'reward'], severity: 'blocker', patch: 'query-never-pays', example: 'preview/query function pays a reward without a canonical record' },
  { id: 'hidden-import', tokens: ['import', 'dependency', 'module', 'direct'], severity: 'major', patch: 'deps-injection', example: 'direct import of a v47 module breaks the import-0 convention' },
  { id: 'throw-convention', tokens: ['throw', 'exception', 'error', 'fail-closed'], severity: 'minor', patch: 'fail-closed-return', example: 'bare throw instead of { ok:false, reason } return' },
  { id: 'dispose-leak', tokens: ['dispose', 'lifecycle', 'resource', 'leak'], severity: 'major', patch: 'idempotent-dispose', example: 'dispose is not idempotent and leaks GPU resources on re-entry' },
  { id: 'math-random', tokens: ['random', 'seed', 'deterministic', 'rng'], severity: 'major', patch: 'seeded-rng', example: 'Math.random breaks deterministic replay and QA' },
  { id: 'unregistered-subsystem', tokens: ['register', 'pipeline', 'stage', 'subsystem'], severity: 'major', patch: 'pipeline-registration', example: 'new subsystem never registered in V49_STAGES, auto-binding fails' },
  { id: 'version-conflict', tokens: ['version', 'module-version', 'shared', 'update'], severity: 'minor', patch: 'unique-module-version', example: 'every module shares MODULE_VERSION 49.0.0 so updates are indistinguishable' },
].map((p) => Object.freeze({ ...p, tokens: Object.freeze([...p.tokens]) })));
const PATTERN_BY_ID = new Map(COUNTEREXAMPLE_PATTERNS.map((p) => [p.id, p]));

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
const tokenSet = (tokens) => {
  if (!Array.isArray(tokens) || tokens.length > LIMITS.tokens) return undefined;
  const set = new Set();
  for (const t of tokens) { if (!isId(t)) return undefined; set.add(t); }
  return set;
};
const weightOf = (weights, id) => {
  const w = weights ? weights[id] : undefined;
  return typeof w === 'number' && Number.isFinite(w) ? clamp(w, LIMITS.weightMin, LIMITS.weightMax) : 1;
};
const validWeights = (weights) => {
  if (weights === undefined) return {};
  if (!weights || typeof weights !== 'object' || Array.isArray(weights)) return undefined;
  const out = {};
  for (const [k, v] of Object.entries(weights)) {
    if (!PATTERN_BY_ID.has(k) || typeof v !== 'number' || !Number.isFinite(v)) return undefined;
    out[k] = clamp(v, LIMITS.weightMin, LIMITS.weightMax);
  }
  return out;
};

// Similarity between observed code-pattern tokens and a known counterexample
// pattern (Jaccard). High similarity means "we have seen this bug before".
export function patternSimilarity(input) {
  const s = snapInput(input);
  if (!s || !PATTERN_BY_ID.has(s.patternId)) return fail('pattern-unknown');
  const observed = tokenSet(s.tokens);
  if (!observed) return fail('tokens-shape');
  const known = new Set(PATTERN_BY_ID.get(s.patternId).tokens);
  let inter = 0;
  for (const t of observed) if (known.has(t)) inter++;
  const union = observed.size + known.size - inter;
  return ok({ patternId: s.patternId, similarity: union === 0 ? 0 : round4(inter / union), matched: inter });
}

// Observed-source evidence required before any finding may be reported:
// a catalog example never substitutes for evidence. file + location
// (line number or location label) + observed excerpt are all required.
const validEvidence = (e) => {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return undefined;
  const fileOk = typeof e.file === 'string' && e.file.length >= 1 && e.file.length <= 512 && !e.file.includes('..');
  const locOk = (Number.isSafeInteger(e.line) && e.line >= 1) || (typeof e.location === 'string' && e.location.length >= 1 && e.location.length <= 256);
  const excerptOk = typeof e.excerpt === 'string' && e.excerpt.trim().length >= 1 && e.excerpt.length <= 1024;
  return fileOk && locOk && excerptOk ? e : undefined;
};

// Score one finding: confidence from pattern similarity and learned weight,
// suppressed when the match sits in a comment, string or test code;
// severity inferred from impact (payout/save/main-game raise it, low
// confidence lowers it). Deterministic: same input, same score.
export function scoreFinding(input) {
  const s = snapInput(input);
  if (!s || !PATTERN_BY_ID.has(s.patternId)) return fail('pattern-unknown');
  const weights = validWeights(s.weights);
  if (!weights) return fail('weights-shape');
  const ctx = s.context === undefined ? {} : s.context;
  if (!ctx || typeof ctx !== 'object' || Array.isArray(ctx)) return fail('context-shape');
  const pattern0 = PATTERN_BY_ID.get(s.patternId);
  const evidence = validEvidence(s.evidence);
  const hasTokens = Array.isArray(s.tokens) && s.tokens.length > 0;
  if (!hasTokens || !evidence) {
    // No observed source evidence: judgment is held. Catalog example
    // tokens never substitute, similarity/confidence stay 0 and the
    // finding is never reportable (no auto-comment without observed
    // file, location and excerpt).
    return ok({
      patternId: s.patternId, status: 'hold', holdReason: !hasTokens ? 'evidence-tokens-missing' : 'evidence-missing',
      similarity: 0, confidence: 0, severity: 'info', baseSeverity: pattern0.severity,
      suppression: Object.freeze([]), impact: Object.freeze([]), reportable: false,
    });
  }
  const sim = patternSimilarity({ patternId: s.patternId, tokens: s.tokens });
  if (!sim.ok) return sim;
  let confidence = (0.35 + 0.65 * sim.similarity) * weightOf(weights, s.patternId);
  const suppression = [];
  if (ctx.inComment === true) { confidence *= 0.1; suppression.push('comment'); }
  if (ctx.inString === true) { confidence *= 0.2; suppression.push('string'); }
  if (ctx.inTest === true) { confidence *= 0.4; suppression.push('test-code'); }
  confidence = round4(clamp(confidence, 0, 1));
  const pattern = PATTERN_BY_ID.get(s.patternId);
  let rank = SEVERITY_RANK[pattern.severity];
  const impact = [];
  if (ctx.touchesPayout === true) { rank -= 1; impact.push('payout'); }
  if (ctx.touchesSave === true) { rank -= 1; impact.push('save-data'); }
  if (ctx.touchesMain === true) { rank -= 1; impact.push('main-game'); }
  if (confidence < 0.3) rank += 2; else if (confidence < 0.55) rank += 1;
  rank = clamp(rank, 0, SEVERITIES.length - 1);
  return ok({
    patternId: s.patternId, status: 'scored', evidence: Object.freeze({ file: evidence.file, line: evidence.line ?? null, location: evidence.location ?? null }),
    similarity: sim.similarity, confidence,
    severity: SEVERITIES[rank], baseSeverity: pattern.severity,
    suppression: Object.freeze(suppression), impact: Object.freeze(impact),
    reportable: confidence >= 0.3,
  });
}

// Rank findings for a review comment: reportable first, then severity,
// then confidence, then pattern id for a stable deterministic order.
export function rankFindings(input) {
  const s = snapInput(input);
  if (!s || !Array.isArray(s.findings) || s.findings.length > LIMITS.findings) return fail('findings-shape');
  const scored = [];
  for (const f of s.findings) {
    const r = scoreFinding({ ...f, weights: s.weights });
    if (!r.ok) return r;
    scored.push(r);
  }
  scored.sort((a, b) =>
    Number(b.reportable) - Number(a.reportable)
    || SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]
    || b.confidence - a.confidence
    || (a.patternId < b.patternId ? -1 : a.patternId > b.patternId ? 1 : 0));
  return ok({ ranked: Object.freeze(scored), reportable: scored.filter((f) => f.reportable).length });
}

// Feedback learning: accepted findings raise a pattern weight, rejected
// ones lower it, each step clamped so no pattern can dominate or vanish.
// Pure: returns new weights, never mutates the input.
export function learnFromFeedback(input) {
  const s = snapInput(input);
  if (!s || !Array.isArray(s.feedback) || s.feedback.length > LIMITS.feedback) return fail('feedback-shape');
  const weights = validWeights(s.weights);
  if (!weights) return fail('weights-shape');
  const processedIn = s.processedFeedbackIds === undefined ? [] : s.processedFeedbackIds;
  if (!Array.isArray(processedIn) || processedIn.length > LIMITS.feedback || !processedIn.every(isId)) {
    return fail('processed-feedback-shape');
  }
  const processed = new Set(processedIn);
  const next = { ...weights };
  let accepted = 0; let rejected = 0; let duplicates = 0;
  for (const f of s.feedback) {
    if (!f || typeof f !== 'object' || !PATTERN_BY_ID.has(f.patternId) || typeof f.accepted !== 'boolean'
      || !isId(f.reviewId) || !isId(f.feedbackId)) {
      return fail('feedback-entry');
    }
    const key = `${f.reviewId}:${f.feedbackId}`;
    if (processed.has(key)) { duplicates++; continue; }
    processed.add(key);
    const w = weightOf(next, f.patternId);
    next[f.patternId] = round4(clamp(w + (f.accepted ? LIMITS.learnRate : -LIMITS.learnRate), LIMITS.weightMin, LIMITS.weightMax));
    if (f.accepted) accepted++; else rejected++;
  }
  return ok({ weights: Object.freeze(next), accepted, rejected, duplicates, processedFeedbackIds: Object.freeze([...processed].sort()) });
}

// Fix-suggestion plan: the patch template for the pattern, with the
// counterexample example attached so the author sees the failing case.
export function planPatch(input) {
  const s = snapInput(input);
  if (!s || !PATTERN_BY_ID.has(s.patternId)) return fail('pattern-unknown');
  const p = PATTERN_BY_ID.get(s.patternId);
  return ok({
    patternId: p.id, template: p.patch, example: p.example,
    steps: Object.freeze([
      `apply template ${p.patch}`,
      `add regression case: ${p.example}`,
      'rerun module QA and attach result to the review reply',
    ]),
  });
}

// Novel-pattern detection: tokens whose observed count deviates strongly
// from baseline, clustered by shared prefix so a new convention deviation
// surfaces as one cluster instead of many isolated hits.
export function detectNovelPatterns(input) {
  const s = snapInput(input);
  if (!s || !Array.isArray(s.observations) || s.observations.length > LIMITS.observations) return fail('observations-shape');
  const anomalies = [];
  for (const o of s.observations) {
    if (!o || typeof o !== 'object' || !isId(o.token)
      || !Number.isSafeInteger(o.count) || o.count < 0
      || !Number.isSafeInteger(o.baseline) || o.baseline < 0) return fail('observation-entry');
    const expected = Math.max(o.baseline, 1);
    const ratio = o.count / expected;
    if (o.count >= 3 && ratio >= 3) {
      anomalies.push(Object.freeze({ token: o.token, count: o.count, baseline: o.baseline, ratio: round4(ratio) }));
    }
  }
  anomalies.sort((a, b) => b.ratio - a.ratio || (a.token < b.token ? -1 : 1));
  const clusters = new Map();
  for (const a of anomalies) {
    const prefix = a.token.split(/[-:_]/)[0];
    if (!clusters.has(prefix)) clusters.set(prefix, []);
    clusters.get(prefix).push(a.token);
  }
  return ok({
    anomalies: Object.freeze(anomalies),
    clusters: Object.freeze([...clusters.entries()]
      .map(([prefix, tokens]) => Object.freeze({ prefix, tokens: Object.freeze(tokens) }))
      .sort((a, b) => b.tokens.length - a.tokens.length || (a.prefix < b.prefix ? -1 : 1))),
  });
}

// Explainability: the evidence chain behind a score, so a reviewer (or
// CHOCO) can see why the engine flagged it and how sure it is.
export function explainFinding(input) {
  const scored = scoreFinding(input);
  if (!scored.ok) return scored;
  const p = PATTERN_BY_ID.get(scored.patternId);
  const evidence = [
    `pattern ${p.id} similarity ${scored.similarity} to known counterexample`,
    `confidence ${scored.confidence} after suppression [${scored.suppression.join(', ') || 'none'}]`,
    `severity ${scored.baseSeverity} -> ${scored.severity} via impact [${scored.impact.join(', ') || 'none'}]`,
    `counterexample: ${p.example}`,
    `suggested fix template: ${p.patch}`,
  ];
  return ok({ ...scored, evidence: Object.freeze(evidence), example: p.example, template: p.patch });
}
