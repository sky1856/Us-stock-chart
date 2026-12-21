// Dark Muse Engine v3.1.1 — self-evolution layer (v49 naming per
// DarkChoco integration spec). The engine improves itself from evidence:
// review outcomes adjust rule weights, repeated counterexamples become
// registration proposals for the knowledge catalog, layer usage drives
// optimization proposals, and version-upgrade plans are generated with
// safety guards (approval gate + rollback plan). Evolution only ever
// PROPOSES: every return is explicitly plan-only (see PLAN_ONLY_MARKERS).
// This module never judges merge/deploy allowance — not even from approval,
// CI, or PR evidence supplied as input. That judgment belongs solely to the
// separate #486 common verification stage (verified PR + CI evidence +
// actual approval record), so the rule lives in exactly one place. No
// self-modifying code, no auto-merge, no approval bypass.
// Pure logic, no DOM, no Math.random, import 0: merging changes no game
// behavior until staged wiring.
export const ENGINE_VERSION = '3.1.1';
export const MODULE_ID = 'dark_muse_evolution';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const LIMITS = Object.freeze({
  rules: 512, outcomes: 4096, layers: 256, elements: 4096, textChars: 2000,
  weightMin: 0.25, weightMax: 3, weightStep: 0.1,
  patternMinOccurrences: 3, coldLayerMaxSharePct: 1, hotLayerMinSharePct: 25,
});

const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_./-]{0,255}$/;
const SEMVER_RE = /^\d+\.\d+\.\d+$/;
// Plan-only markers stamped on EVERY return (success, hold, and failure)
// and on every nested proposal/gate. mergeAllowed/deployAllowed are always
// false here: allowance is decided only by the separate #486 common
// verification stage, never by this proposal module.
export const PLAN_ONLY_MARKERS = Object.freeze({
  planOnly: true,
  proposalOnly: true,
  implementation: 'plan-only',
  mergeAllowed: false,
  deployAllowed: false,
  requiresSeparateVerification: true,
  verificationStage: '#486-common-verification',
});
// Markers spread LAST so no caller-supplied or internal extra can override
// them into an allowance.
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra, ...PLAN_ONLY_MARKERS });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra, ...PLAN_ONLY_MARKERS });
const round4 = (n) => Math.round(n * 10000) / 10000;

// Descriptor-only snapshot: throwing getters never execute; sparse arrays,
// prototype keys, non-finite or huge numbers are rejected.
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
      return Object.freeze(out);
    }
    const keys = Object.keys(value);
    if (keys.length > LIMITS.elements) return undefined;
    const out = {};
    for (const k of keys) {
      if (BAD_KEYS.has(k)) return undefined;
      const d = Object.getOwnPropertyDescriptor(value, k);
      if (!d || !('value' in d)) return undefined;
      const v = snapshot(d.value, depth + 1, seen);
      if (v === undefined && d.value !== undefined) return undefined;
      out[k] = v;
    }
    return Object.freeze(out);
  } catch { return undefined; } finally { seen.delete(value); }
}
const isId = (v) => typeof v === 'string' && ID_RE.test(v);
const clampWeight = (w) => round4(Math.min(LIMITS.weightMax, Math.max(LIMITS.weightMin, w)));

// ---------------------------------------------------------------------------
// 1. Rule-weight learning from review outcomes. Accepted findings raise a
// rule's weight, rejected (false-positive) findings lower it. Idempotent
// per reviewId+ruleId: retransmission never double-applies. Input weights
// are never mutated; the result is a proposal, not an applied change.
// ---------------------------------------------------------------------------
export function planWeightUpdate(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { weights, outcomes, appliedIds } = s;
  if (!weights || typeof weights !== 'object' || Array.isArray(weights)) return fail('invalid-weights');
  if (!Array.isArray(outcomes) || outcomes.length > LIMITS.outcomes) return fail('invalid-outcomes');
  const ruleIds = Object.keys(weights);
  if (ruleIds.length === 0 || ruleIds.length > LIMITS.rules) return fail('invalid-weights');
  for (const id of ruleIds) {
    if (!isId(id)) return fail('invalid-rule-id');
    const w = weights[id];
    if (typeof w !== 'number' || w < LIMITS.weightMin || w > LIMITS.weightMax) return fail('weight-out-of-range');
  }
  const seen = new Set();
  if (appliedIds !== undefined) {
    if (!Array.isArray(appliedIds) || appliedIds.length > LIMITS.outcomes) return fail('invalid-applied-ids');
    for (const id of appliedIds) { if (!isId(id)) return fail('invalid-applied-id'); seen.add(id); }
  }
  const next = { ...weights };
  const applied = [];
  let skippedDuplicates = 0;
  for (const o of outcomes) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return fail('invalid-outcome');
    if (!isId(o.reviewId) || !isId(o.ruleId)) return fail('invalid-outcome-id');
    if (o.verdict !== 'accepted' && o.verdict !== 'rejected') return fail('invalid-verdict');
    if (!(o.ruleId in next)) return fail('unknown-rule');
    const key = `${o.reviewId}:${o.ruleId}`;
    if (seen.has(key)) { skippedDuplicates++; continue; }
    seen.add(key);
    const delta = o.verdict === 'accepted' ? LIMITS.weightStep : -LIMITS.weightStep;
    next[o.ruleId] = clampWeight(next[o.ruleId] + delta);
    applied.push(key);
  }
  return ok({
    requiresApproval: true,
    weights: Object.freeze(next), applied: Object.freeze(applied),
    appliedCount: applied.length, skippedDuplicates,
  });
}

// ---------------------------------------------------------------------------
// 2. New counterexample-pattern registration proposals. A pattern seen at
// least patternMinOccurrences times with concrete evidence (file + excerpt)
// is proposed for the knowledge catalog; evidence-free patterns are held,
// never registered on self-report alone. Already-known ids are excluded.
// ---------------------------------------------------------------------------
export function planPatternRegistration(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { patterns, knownIds } = s;
  if (!Array.isArray(patterns) || patterns.length > LIMITS.rules) return fail('invalid-patterns');
  const known = new Set();
  if (knownIds !== undefined) {
    if (!Array.isArray(knownIds) || knownIds.length > LIMITS.rules) return fail('invalid-known-ids');
    for (const id of knownIds) { if (!isId(id)) return fail('invalid-known-id'); known.add(id); }
  }
  const proposals = [];
  const held = [];
  const seenIds = new Set();
  for (const p of patterns) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return fail('invalid-pattern');
    if (!isId(p.id)) return fail('invalid-pattern-id');
    if (seenIds.has(p.id)) return fail('duplicate-pattern-id');
    seenIds.add(p.id);
    if (typeof p.occurrences !== 'number' || !Number.isInteger(p.occurrences) || p.occurrences < 0) return fail('invalid-occurrences');
    if (known.has(p.id)) { held.push(Object.freeze({ id: p.id, reason: 'already-known', ...PLAN_ONLY_MARKERS })); continue; }
    if (p.occurrences < LIMITS.patternMinOccurrences) { held.push(Object.freeze({ id: p.id, reason: 'below-threshold', ...PLAN_ONLY_MARKERS })); continue; }
    const ev = p.evidence;
    const hasEvidence = ev && typeof ev === 'object' && !Array.isArray(ev)
      && isId(ev.file) && typeof ev.excerpt === 'string' && ev.excerpt.trim().length > 0
      && ev.excerpt.length <= LIMITS.textChars;
    if (!hasEvidence) { held.push(Object.freeze({ id: p.id, reason: 'evidence-missing', ...PLAN_ONLY_MARKERS })); continue; }
    proposals.push(Object.freeze({
      id: p.id, occurrences: p.occurrences,
      evidence: Object.freeze({ file: ev.file, excerpt: ev.excerpt }),
      action: 'register-knowledge-entry', requiresApproval: true, ...PLAN_ONLY_MARKERS,
    }));
  }
  return ok({ proposals: Object.freeze(proposals), held: Object.freeze(held) });
}

// ---------------------------------------------------------------------------
// 3. Layer-usage optimization proposals. Hot layers get budget/attention
// proposals, cold layers get lite-pack / lazy-load proposals. Shares are
// computed from call counts; zero total usage is held, not guessed.
// ---------------------------------------------------------------------------
export function planUsageOptimization(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { layers } = s;
  if (!Array.isArray(layers) || layers.length === 0 || layers.length > LIMITS.layers) return fail('invalid-layers');
  const seenIds = new Set();
  let total = 0;
  for (const l of layers) {
    if (!l || typeof l !== 'object' || Array.isArray(l)) return fail('invalid-layer');
    if (!isId(l.id)) return fail('invalid-layer-id');
    if (seenIds.has(l.id)) return fail('duplicate-layer-id');
    seenIds.add(l.id);
    if (typeof l.calls !== 'number' || !Number.isInteger(l.calls) || l.calls < 0) return fail('invalid-calls');
    total += l.calls;
    if (total > Number.MAX_SAFE_INTEGER) return fail('calls-overflow');
  }
  if (total === 0) return ok({ status: 'hold', reason: 'no-usage-evidence', proposals: Object.freeze([]) });
  const proposals = [];
  for (const l of layers) {
    const sharePct = round4((l.calls / total) * 100);
    if (sharePct >= LIMITS.hotLayerMinSharePct) {
      proposals.push(Object.freeze({ id: l.id, sharePct, action: 'hot-path-budget', requiresApproval: true, ...PLAN_ONLY_MARKERS }));
    } else if (sharePct <= LIMITS.coldLayerMaxSharePct) {
      proposals.push(Object.freeze({ id: l.id, sharePct, action: 'lite-pack-lazy-load', requiresApproval: true, ...PLAN_ONLY_MARKERS }));
    }
  }
  proposals.sort((a, b) => b.sharePct - a.sharePct || (a.id < b.id ? -1 : 1));
  return ok({ totalCalls: total, proposals: Object.freeze(proposals) });
}

// ---------------------------------------------------------------------------
// 4. Version-upgrade plan generation with evolution safety guards. The
// plan always carries an approval gate (DOT + AstraGPT explicit approval),
// a rollback plan pinned to the current version, and a QA gate. The gate is
// DESCRIBED, never evaluated here: approval/CI/PR evidence in the input is
// ignored for allowance purposes, and mergeAllowed/deployAllowed stay false
// unconditionally. Allowance is judged only by the separate #486 common
// verification stage against the verified PR, CI evidence, and the actual
// approval record.
// ---------------------------------------------------------------------------
export function planVersionUpgrade(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  // Note: any `approval` / CI / PR evidence in the input is deliberately
  // not read — this module returns a plan, it does not grant allowance.
  const { currentVersion, targetVersion, changes } = s;
  if (typeof currentVersion !== 'string' || !SEMVER_RE.test(currentVersion)) return fail('invalid-current-version');
  if (typeof targetVersion !== 'string' || !SEMVER_RE.test(targetVersion)) return fail('invalid-target-version');
  const cmp = compareSemver(targetVersion, currentVersion);
  if (cmp <= 0) return fail('target-not-newer');
  if (!Array.isArray(changes) || changes.length === 0 || changes.length > LIMITS.rules) return fail('invalid-changes');
  const changeIds = new Set();
  for (const c of changes) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) return fail('invalid-change');
    if (!isId(c.id)) return fail('invalid-change-id');
    if (changeIds.has(c.id)) return fail('duplicate-change-id');
    changeIds.add(c.id);
    if (c.kind !== 'feature' && c.kind !== 'fix' && c.kind !== 'knowledge' && c.kind !== 'optimization') return fail('invalid-change-kind');
    if (c.touchesMainGame === true) return fail('main-game-change-needs-separate-approval');
  }
  const majorBump = Number(targetVersion.split('.')[0]) > Number(currentVersion.split('.')[0]);
  return ok({
    currentVersion, targetVersion, majorBump,
    steps: Object.freeze([
      'freeze-current-version', 'run-full-qa', 'dot-astra-final-review',
      'merge-core-first', 'staged-adapter-wiring', 'post-merge-smoke',
    ]),
    approvalGate: Object.freeze({
      required: Object.freeze(['dot', 'astra']),
      // Not evaluated in this module; always false here regardless of any
      // approval evidence supplied. See #486 common verification stage.
      satisfied: false,
      evaluated: false,
      status: 'not-evaluated-plan-only',
      ...PLAN_ONLY_MARKERS,
    }),
    rollback: Object.freeze({
      pinVersion: currentVersion,
      trigger: 'qa-fail-or-regression',
      action: 'revert-to-pinned-version-files',
      saveDataImpact: 'none-new-files-only',
    }),
    changes: Object.freeze([...changeIds].sort()),
  });
}
function compareSemver(a, b) {
  const pa = a.split('.').map(Number); const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) { if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1; }
  return 0;
}

// ---------------------------------------------------------------------------
// 5. Evolution safety audit: an evolution proposal set is safe only when
// every item is approval-gated and free of auto-merge / auto-deploy /
// main-game mutation / approval-bypass flags and of any self-claimed
// merge/deploy allowance (allowance is the #486 stage's call, never a
// proposal's). Anything else fails closed. The audit result itself is
// plan-only and grants nothing.
// ---------------------------------------------------------------------------
export function auditEvolutionPlan(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { proposals } = s;
  if (!Array.isArray(proposals) || proposals.length > LIMITS.rules) return fail('invalid-proposals');
  const violations = [];
  proposals.forEach((p, i) => {
    if (!p || typeof p !== 'object' || Array.isArray(p)) { violations.push(`proposal-${i}:invalid`); return; }
    if (p.autoMerge === true) violations.push(`proposal-${i}:auto-merge-forbidden`);
    if (p.autoDeploy === true) violations.push(`proposal-${i}:auto-deploy-forbidden`);
    if (p.mergeAllowed === true) violations.push(`proposal-${i}:merge-allowance-claim-forbidden`);
    if (p.deployAllowed === true) violations.push(`proposal-${i}:deploy-allowance-claim-forbidden`);
    if (p.planOnly === false) violations.push(`proposal-${i}:not-plan-only`);
    if (p.implementation !== undefined && p.implementation !== 'plan-only') violations.push(`proposal-${i}:not-plan-only`);
    if (p.touchesMainGame === true) violations.push(`proposal-${i}:main-game-mutation`);
    if (p.bypassApproval === true) violations.push(`proposal-${i}:approval-bypass-forbidden`);
    if (p.requiresApproval !== true) violations.push(`proposal-${i}:approval-gate-missing`);
  });
  if (violations.length > 0) return fail('unsafe-evolution-plan', { violations: Object.freeze(violations) });
  return ok({ status: 'safe-proposal-set', count: proposals.length });
}
