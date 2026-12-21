// Dark Muse Engine v4.0.6 — unified completion layer (v49 naming per
// DarkChoco integration spec). Integrates the v0.3~v3.5 layer manifest
// (version/dependency/conflict checks), tracks the three AstraGPT review
// items (approval trustworthiness, concurrent-run locking, dependency
// init / reverse dispose), plans feature-flag activation with init and
// reverse shutdown order, lists DarkChoco bridge points, plans batch
// merge order, and guards commercial claims while integration/device
// verification is missing. Pure logic, import 0, fail-closed, no
// Math.random: merging changes no game behavior until staged wiring.
// No auto-merge, no approval bypass, no self-approval.
export const ENGINE_VERSION = '4.0.6';
export const MODULE_ID = 'dark_muse_v400';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa', integration: 'not-verified', device: 'not-verified',
});
export const LIMITS = Object.freeze({ layers: 256, elements: 4096, textChars: 2000 });

// Canonical layer manifest v0.3~v4.0. kind: pure | lifecycle.
const L = (id, version, kind, deps) => Object.freeze({
  id, version, kind, deps: Object.freeze(deps),
});
export const LAYER_MANIFEST = Object.freeze([
  L('common_module_core', '49.0.0', 'pure', []),
  L('block_assembly_engine', '49.0.0', 'pure', ['common_module_core']),
  L('block_factory_generator', '49.0.0', 'pure', ['common_module_core', 'block_assembly_engine']),
  L('dark_muse_engine_v50', '0.3.1', 'pure', ['common_module_core']),
  L('dark_muse_engine_v49', '49.2.1', 'pure', ['block_assembly_engine']),
  L('dark_muse_engine_automation_v50', '0.5.2', 'pure', ['block_factory_generator']),
  L('dark_muse_engine_lite_v51', '0.6.1', 'pure', []),
  L('dark_muse_neuro', '0.7.0', 'pure', []),
  L('dark_muse_quantum', '0.7.0', 'pure', []),
  L('dark_muse_theory', '0.7.0', 'pure', []),
  L('dark_muse_security', '0.8.0', 'pure', []),
  L('dark_muse_blockchain', '0.9.0', 'pure', []),
  L('dark_muse_3d_design', '1.0.0', 'pure', []),
  L('dark_muse_devsupport', '1.1.0', 'pure', []),
  L('dark_muse_frame', '1.2.0', 'pure', []),
  L('dark_muse_feedback', '1.3.0', 'pure', []),
  L('dark_muse_ai', '1.4.0', 'pure', []),
  L('dark_muse_save_sync', '1.5.0', 'pure', ['common_module_core']),
  L('dark_muse_accessibility', '1.6.0', 'pure', []),
  L('dark_muse_quality_gate', '1.7.0', 'pure', []),
  L('dark_muse_unified', '1.8.1', 'pure', ['common_module_core']),
  L('dark_muse_autoreview', '1.9.0', 'pure', ['dark_muse_devsupport']),
  L('dark_muse_intelligence', '2.0.0', 'pure', ['dark_muse_autoreview']),
  L('dark_muse_realtime', '2.1.0', 'lifecycle', []),
  L('dark_muse_content_balance', '2.2.0', 'pure', ['common_module_core']),
  L('dark_muse_proactive', '2.3.0', 'pure', []),
  L('dark_muse_render_intelligence', '2.4.0', 'pure', ['dark_muse_3d_design']),
  L('dark_muse_telemetry', '2.5.0', 'pure', []),
  L('dark_muse_integration_rehearsal', '2.6.0', 'pure', ['dark_muse_unified']),
  L('dark_muse_benchmark', '2.7.0', 'pure', []),
  L('dark_muse_autobuild', '2.8.0', 'pure', ['block_factory_generator', 'dark_muse_autoreview']),
  L('dark_muse_standalone_runner', '2.9.4', 'lifecycle', ['dark_muse_autobuild']),
  L('dark_muse_knowledge', '3.0.8', 'pure', []),
  L('dark_muse_evolution', '3.1.0', 'pure', ['dark_muse_knowledge', 'dark_muse_intelligence']),
  L('dark_muse_world', '3.2.0', 'pure', []),
  L('dark_muse_combat', '3.3.0', 'pure', ['dark_muse_ai']),
  L('dark_muse_narrative', '3.4.0', 'pure', []),
  L('dark_muse_commercial', '3.5.0', 'pure', []),
  L('dark_muse_verification', '4.1.3', 'pure', []),
  L('dark_muse_v400', '4.0.6', 'pure', ['dark_muse_unified', 'dark_muse_knowledge', 'dark_muse_verification']),
]);

export const ASTRA_REVIEW_ITEMS = Object.freeze([
  Object.freeze({
    id: 'approval-trust', pr: 486,
    title: 'self-declared DOT/ASTRA approval must not count as final approval',
    requires: Object.freeze(['github-review-record', 'test-run-evidence', 'full-sha-binding']),
  }),
  Object.freeze({
    id: 'concurrent-run-lock', pr: 485,
    title: 'output-dir release/publish race under concurrent runs',
    requires: Object.freeze(['separate-lock', 'real-fs-concurrency-test']),
  }),
  Object.freeze({
    id: 'init-dispose-order', pr: 472,
    title: 'init must follow dependencies; dispose must be reverse order',
    requires: Object.freeze(['deps-first-init', 'reverse-dispose']),
  }),
]);

export const BRIDGE_POINTS = Object.freeze([
  'registry-register', 'lifecycle-init', 'lifecycle-update',
  'lifecycle-dispose', 'fail-closed-adapter', 'budget-meta',
]);

// Common verification contract (Astra 2026-12-22): knowledge engine and
// unified engine share ONE verification schema/logic direction — separate
// reviewer records, latest decision wins, real test/verification records
// from the trusted lookup only. Input status flags never grant trust.
export const COMMON_VERIFICATION_CONTRACT = Object.freeze({
  id: 'dark-muse-common-verification', version: '1.0.0',
  reviewerGroups: Object.freeze(['dot', 'astra']),
  separateRecordPerReviewer: true,
  combinedReviewerNameRejected: true,
  latestDecisionPerReviewerWins: true,
  latestRecordByCommentIdOrderIndependent: true,
  bridgeRecordRequired: true,
  changeRequestBlocks: true,
  testRecordRequired: true,
  integrationDeviceRecordsRequired: true,
  inputStatusFlagsTrusted: false,
  trustedLookupOnly: true,
});

const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_./-]{0,255}$/;
const SEMVER_RE = /^\d+\.\d+\.\d+$/;
const SHA_RE = /^[0-9a-f]{40}$/;
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });

function snapshot(value, depth = 0, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    return Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER ? value : undefined;
  }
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

function parseManifest(input) {
  const s = snapshot(input);
  if (!Array.isArray(s) || s.length === 0 || s.length > LIMITS.layers) return null;
  const byId = new Map();
  for (const e of s) {
    if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
    if (!isId(e.id) || typeof e.version !== 'string' || !SEMVER_RE.test(e.version)) return null;
    if (e.kind !== 'pure' && e.kind !== 'lifecycle') return null;
    if (!Array.isArray(e.deps) || e.deps.length > LIMITS.layers) return null;
    for (const d of e.deps) if (!isId(d)) return null;
    if (byId.has(e.id)) return null; // duplicate id = conflict
    byId.set(e.id, e);
  }
  for (const e of s) for (const d of e.deps) if (!byId.has(d)) return null;
  return { entries: s, byId };
}

// Topological order, deps first. Returns null on cycle. Deterministic:
// manifest order breaks ties.
function topoOrder(entries, byId, wanted) {
  const state = new Map(); // 1=visiting 2=done
  const order = [];
  const visit = (id) => {
    const st = state.get(id) || 0;
    if (st === 2) return true;
    if (st === 1) return false;
    state.set(id, 1);
    for (const d of byId.get(id).deps) if (!visit(d)) return false;
    state.set(id, 2);
    order.push(id);
    return true;
  };
  for (const e of entries) {
    if (wanted && !wanted.has(e.id)) continue;
    if (!visit(e.id)) return null;
  }
  return order;
}

export function validateManifest(input) {
  const m = parseManifest(input === undefined ? LAYER_MANIFEST : input);
  if (!m) return fail('invalid-manifest');
  const order = topoOrder(m.entries, m.byId, null);
  if (!order) return fail('dependency-cycle');
  return ok({
    layerCount: m.entries.length,
    pureCount: m.entries.filter((e) => e.kind === 'pure').length,
    lifecycleCount: m.entries.filter((e) => e.kind === 'lifecycle').length,
    initOrder: Object.freeze(order),
    shutdownOrder: Object.freeze([...order].reverse()),
  });
}

// Feature-flag activation: enabling a layer auto-includes its deps.
// Init follows dependencies; shutdown is the exact reverse (children
// disposed before parents) — Astra item 3.
export function planActivation(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const m = parseManifest(s.manifest === undefined ? LAYER_MANIFEST : s.manifest);
  if (!m) return fail('invalid-manifest');
  if (!Array.isArray(s.enabled) || s.enabled.length === 0 || s.enabled.length > LIMITS.layers) {
    return fail('invalid-enabled');
  }
  const wanted = new Set();
  const include = (id) => {
    if (wanted.has(id)) return true;
    if (!m.byId.has(id)) return false;
    wanted.add(id);
    return m.byId.get(id).deps.every(include);
  };
  for (const id of s.enabled) {
    if (!isId(id) || !include(id)) return fail('unknown-layer');
  }
  const order = topoOrder(m.entries, m.byId, wanted);
  if (!order) return fail('dependency-cycle');
  const active = order.filter((id) => wanted.has(id));
  return ok({
    active: Object.freeze(active),
    autoIncluded: Object.freeze(active.filter((id) => !s.enabled.includes(id))),
    initOrder: Object.freeze(active),
    shutdownOrder: Object.freeze([...active].reverse()),
    disposeIdempotentRequired: true,
  });
}

// Astra review items: an item is 'addressed' only with concrete evidence
// for every requirement; self-declared status alone stays 'hold'.
export function checkAstraItems(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  if (!Array.isArray(s.evidence) || s.evidence.length > LIMITS.layers) return fail('invalid-evidence');
  const byItem = new Map();
  for (const ev of s.evidence) {
    if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return fail('invalid-evidence');
    if (!isId(ev.itemId) || !isId(ev.requirement)) return fail('invalid-evidence-id');
    if (typeof ev.ref !== 'string' || ev.ref.trim().length === 0 || ev.ref.length > LIMITS.textChars) {
      return fail('evidence-ref-required');
    }
    if (!byItem.has(ev.itemId)) byItem.set(ev.itemId, new Set());
    byItem.get(ev.itemId).add(ev.requirement);
  }
  const items = ASTRA_REVIEW_ITEMS.map((item) => {
    const have = byItem.get(item.id) || new Set();
    const missing = item.requires.filter((r) => !have.has(r));
    return Object.freeze({
      id: item.id, pr: item.pr,
      status: missing.length === 0 ? 'addressed' : 'hold',
      missing: Object.freeze(missing),
    });
  });
  return ok({
    items: Object.freeze(items),
    allAddressed: items.every((i) => i.status === 'addressed'),
    finalApproval: false, // this check never grants approval
  });
}

// One record = one reviewer group. A name mentioning both DOT and ASTRA
// is ambiguous and can never satisfy joint approval by itself.
function reviewerGroup(name) {
  if (typeof name !== 'string') return null;
  const n = name.trim().toLowerCase().replace(/[\s_]+/g, '-');
  const hasDot = /(^|[^a-z])dot([^a-z]|$)/.test(n);
  const hasAstra = /(^|[^a-z])astra([^a-z]|$)/.test(n);
  if (hasDot && hasAstra) return 'ambiguous';
  if (n === 'dot') return 'dot';
  if (n === 'astra' || n === 'astra-gpt') return 'astra';
  return null;
}

// Approval trust (Astra item 1): final approval requires a GitHub review
// record reference AND test-run evidence bound to a full commit SHA.
// Self-declared approver names alone are rejected.
export function verifyApprovalTrust(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { approvers, githubReviewRef, testEvidence } = s;
  if (!Array.isArray(approvers) || approvers.length === 0) return fail('no-approvers');
  for (const a of approvers) if (!isId(a)) return fail('invalid-approver');
  const groups = approvers.map(reviewerGroup);
  if (groups.includes('ambiguous')) {
    return fail('combined-reviewer-name-rejected', { trusted: false, separateRecordPerReviewer: true });
  }
  if (!groups.includes('dot') || !groups.includes('astra')) {
    return fail('joint-approval-required', { trusted: false, separateRecordPerReviewer: true });
  }
  if (typeof githubReviewRef !== 'string' || githubReviewRef.trim().length === 0) {
    return fail('github-review-record-required', { trusted: false, selfDeclaredOnly: true });
  }
  if (!testEvidence || typeof testEvidence !== 'object' || Array.isArray(testEvidence)) {
    return fail('test-evidence-required', { trusted: false });
  }
  if (typeof testEvidence.commit !== 'string' || !SHA_RE.test(testEvidence.commit)) {
    return fail('full-sha-required', { trusted: false });
  }
  if (!isId(testEvidence.testId) || testEvidence.passed !== true) {
    return fail('passing-test-evidence-required', { trusted: false });
  }
  return ok({ trusted: false, consistent: true, finalPass: false, commit: testEvidence.commit, reason: 'external-verification-required' });
}



// Convert GitHub/CI results to the common verification record format
// exactly once (DOT 7919640923): consumers must not each read both the
// legacy shape and the common shape. Legacy approval/test/verification
// records become kind approval/test/bridge|device|integration records
// with decision/status/count field names of dark_muse_verification.
export function convertToCommonVerificationRecords(records, context) {
  const snap = snapshot(records);
  const ctx = snapshot(context);
  if (!snap || !ctx || !Number.isSafeInteger(ctx.pr) || ctx.pr <= 0) return null;
  const approvals = Array.isArray(snap) ? snap.filter((r) => r && (r.kind === undefined || r.kind === 'approval'))
    : (Array.isArray(snap.approvals) ? snap.approvals : null);
  const tests = Array.isArray(snap) ? snap.filter((r) => r && r.kind === 'test')
    : (Array.isArray(snap.tests) ? snap.tests : []);
  const verifications = Array.isArray(snap) ? snap.filter((r) => r && r.kind === 'verification')
    : (Array.isArray(snap.verifications) ? snap.verifications : []);
  if (!approvals) return null;
  const decisionMap = { approve: 'approved', 'changes-requested': 'changes-requested',
    'request-changes': 'changes-requested', 'change-request': 'changes-requested',
    reject: 'opposed', hold: 'opposed', revoke: 'revoked' };
  const out = [];
  const atOf = (r) => (Number.isSafeInteger(r.at) && r.at >= 0 ? r.at : r.commentId);
  const prOf = (r) => (Number.isSafeInteger(r.pr) && r.pr > 0 ? r.pr : ctx.pr);
  for (const r of approvals) {
    const group = r && reviewerGroup(r.reviewer);
    if (!group || group === 'ambiguous' || !decisionMap[r.decision]) continue;
    out.push(Object.freeze({ kind: 'approval', commentId: r.commentId, pr: prOf(r),
      commit: r.commit, reviewer: group === 'dot' ? 'DOT' : 'ASTRA',
      decision: decisionMap[r.decision], at: atOf(r),
      ...(Number.isSafeInteger(r.reviewerAccountId) ? { reviewerAccountId: r.reviewerAccountId } : {}) }));
  }
  for (const r of tests) {
    if (!r || typeof r !== 'object') continue;
    out.push(Object.freeze({ kind: 'test', commentId: r.commentId, pr: prOf(r),
      commit: r.commit, testId: r.testId, scope: typeof r.scope === 'string' ? r.scope : 'module',
      total: r.totalCount, passed: r.passedCount, status: r.status, at: atOf(r) }));
  }
  for (const r of verifications) {
    if (!r || !['bridge', 'device', 'integration'].includes(r.scope)) continue;
    out.push(Object.freeze({ kind: r.scope, commentId: r.commentId, pr: prOf(r),
      commit: r.commit, status: (r.status === 'verified' || r.status === 'pass') ? 'pass' : 'fail',
      at: atOf(r) }));
  }
  return Object.freeze(out);
}

// Final approval authority (Astra v4 review, shared with v3.0.4): input
// alone NEVER grants trust. Only records returned by the injected
// trusted lookup deps.fetchVerifiedRecords (real GitHub query done by
// caller) count. Fake reviewer names / arbitrary evidence in input,
// duplicate comment ids, reject/revoke records, async results: hold.
function fetchTrustBundle(input, deps) {
  const base = verifyApprovalTrust(input);
  if (!base.ok) return { error: base };
  const d = deps && typeof deps === 'object'
    ? Object.getOwnPropertyDescriptor(deps, 'fetchVerifiedRecords') : undefined;
  if (!d || !('value' in d) || typeof d.value !== 'function') {
    return { error: fail('trusted-lookup-required', { trusted: false, finalPass: false }) };
  }
  let raw;
  try { raw = d.value(); } catch { return { error: fail('trusted-lookup-failed', { trusted: false }) }; }
  if (raw && typeof raw.then === 'function') {
    return { error: fail('async-lookup-not-supported', { trusted: false, finalPass: false }) };
  }
  const records = snapshot(raw);
  if (records === undefined || records === null) {
    return { error: fail('trusted-records-required', { trusted: false }) };
  }
  const approvals = Array.isArray(records) ? records.filter((r) => r && (r.kind === undefined || r.kind === 'approval'))
    : (Array.isArray(records.approvals) ? records.approvals : null);
  const tests = Array.isArray(records) ? records.filter((r) => r && r.kind === 'test')
    : (Array.isArray(records.tests) ? records.tests : []);
  const verifications = Array.isArray(records) ? records.filter((r) => r && r.kind === 'verification')
    : (Array.isArray(records.verifications) ? records.verifications : []);
  if (!approvals) return { error: fail('trusted-records-required', { trusted: false }) };
  const seen = new Set();
  const claimComment = (r) => {
    if (!Number.isSafeInteger(r.commentId) || r.commentId <= 0) return 'comment-id-required';
    if (seen.has(r.commentId)) return 'duplicate-comment-id';
    seen.add(r.commentId); return null;
  };
  // Latest decision per reviewer group wins; change-request/reject/
  // revoke/hold after an approval blocks until a later re-approval.
  const byCommentId = (arr) => [...arr].sort((a, b) => ((a && a.commentId) || 0) - ((b && b.commentId) || 0));
  const latest = { dot: null, astra: null };
  for (const r of byCommentId(approvals)) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) return { error: fail('invalid-trusted-record', { trusted: false }) };
    const group = reviewerGroup(r.reviewer);
    if (group === 'ambiguous') {
      return { error: fail('combined-reviewer-name-rejected', { trusted: false, separateRecordPerReviewer: true }) };
    }
    if (!group) continue;
    const err = claimComment(r);
    if (err) return { error: fail(err, { trusted: false }) };
    if (r.commit !== base.commit) return { error: fail('commit-mismatch', { trusted: false }) };
    if (!['approve', 'reject', 'revoke', 'hold', 'changes-requested', 'request-changes', 'change-request'].includes(r.decision)) {
      return { error: fail('unknown-decision', { trusted: false }) };
    }
    latest[group] = r.decision;
  }
  if (latest.dot !== 'approve' || latest.astra !== 'approve') {
    return { error: fail('joint-approval-unverified', { trusted: false, finalPass: false, latest: Object.freeze({ ...latest }) }) };
  }
  // Real test execution record required: latest record for the bound
  // testId+commit must show every test passed (counts, not just status).
  const testId = snapshot(input).testEvidence.testId;
  let latestTest = null;
  for (const r of byCommentId(tests)) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) return { error: fail('invalid-test-record', { trusted: false }) };
    const err = claimComment(r);
    if (err) return { error: fail(err, { trusted: false }) };
    if (r.testId === testId && r.commit === base.commit) latestTest = r;
  }
  if (!latestTest) return { error: fail('test-record-required', { trusted: false, finalPass: false }) };
  const countsOk = Number.isSafeInteger(latestTest.totalCount) && latestTest.totalCount > 0
    && latestTest.passedCount === latestTest.totalCount;
  if (latestTest.status !== 'pass' || !countsOk) {
    return { error: fail('test-record-not-passing', { trusted: false, finalPass: false }) };
  }
  // Integration/device: actual verification records only, latest wins.
  const verified = { integration: false, device: false, bridge: false };
  for (const r of byCommentId(verifications)) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) return { error: fail('invalid-verification-record', { trusted: false }) };
    const err = claimComment(r);
    if (err) return { error: fail(err, { trusted: false }) };
    if (r.scope !== 'integration' && r.scope !== 'device' && r.scope !== 'bridge') continue;
    if (r.commit !== base.commit) return { error: fail('commit-mismatch', { trusted: false }) };
    verified[r.scope] = r.status === 'verified' || r.status === 'pass';
  }
  // Merge judgement must pass through the common verification engine
  // (Astra 2026-12-22): local trust alone never grants merge/final.
  const snapIn = snapshot(input);
  const commonIn = snapIn && snapIn.commonVerification && typeof snapIn.commonVerification === 'object'
    ? snapIn.commonVerification : {};
  const pr = Number.isSafeInteger(commonIn.pr) && commonIn.pr > 0 ? commonIn.pr : 496;
  const commonRecords = convertToCommonVerificationRecords(records, { pr });
  if (!commonRecords) return { error: fail('common-verification-not-pass', { trusted: false, finalPass: false }) };
  const planFn = deps && typeof deps === 'object'
    ? Object.getOwnPropertyDescriptor(deps, 'fetchVerificationPlan') : undefined;
  const commonDeps = { ...deps, fetchVerifiedRecords: () => commonRecords };
  if (!planFn || !('value' in planFn) || typeof planFn.value !== 'function') {
    // Derive the fixed plan shape from converted records; account ids
    // must be present on approval records or the common engine holds.
    const acct = (name) => {
      const r = commonRecords.find((x) => x.kind === 'approval' && x.reviewer === name
        && Number.isSafeInteger(x.reviewerAccountId));
      return r ? r.reviewerAccountId : 0;
    };
    commonDeps.fetchVerificationPlan = () => ({
      requiredTests: [{ testId, scope: 'module' }],
      reviewerAccounts: { DOT: acct('DOT'), ASTRA: acct('ASTRA') },
    });
  }
  const verdict = evaluateFinalViaCommonVerification(
    { pr, commit: base.commit, requiredTestIds: commonIn.requiredTestIds }, commonDeps);
  if (!(verdict.ok === true && verdict.consistent === true
    && verdict.finalPass === true && verdict.mergeAllowed === true)) {
    return { error: fail(verdict.reason === 'common-verification-missing'
      ? 'common-verification-required' : 'common-verification-not-pass',
      { trusted: false, finalPass: false }) };
  }
  return { base, verified };
}

export function evaluateFinalApproval(input, deps) {
  const bundle = fetchTrustBundle(input, deps);
  if (bundle.error) return bundle.error;
  return ok({ trusted: true, finalPass: true, commit: bundle.base.commit, testRecordVerified: true });
}

// Concurrent-run lock plan (Astra item 2): lock lives outside the output
// directory, is held across publish, and release happens only after the
// atomic publish completes. Pure plan; real fs locking is the runner's job.
export function planRunLock(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { outDir, lockPath, holderId } = s;
  if (!isId(outDir) || !isId(lockPath) || !isId(holderId)) return fail('invalid-lock-input');
  const norm = (p) => p.replace(/\/+$/, '');
  if (norm(lockPath) === norm(outDir) || norm(lockPath).startsWith(`${norm(outDir)}/`)) {
    return fail('lock-inside-output-dir');
  }
  return ok({
    steps: Object.freeze([
      'acquire-exclusive-lock', 'stage-output', 'atomic-publish',
      'verify-published', 'release-lock',
    ]),
    releaseAfterPublish: true,
    secondRunner: 'hold-or-fail-closed',
    realFsConcurrencyTestRequired: true,
  });
}

export function planBridge(input) {
  const s = snapshot(input);
  if (s !== undefined && (typeof s !== 'object' || s === null || Array.isArray(s))) {
    return fail('invalid-input');
  }
  const requested = s && s.points !== undefined ? s.points : BRIDGE_POINTS;
  if (!Array.isArray(requested) || requested.length === 0) return fail('invalid-points');
  for (const p of requested) if (!BRIDGE_POINTS.includes(p)) return fail('unknown-bridge-point');
  return ok({
    points: Object.freeze([...requested]),
    adapterRequired: true,
    throwToFailClosed: true,
    disposeIdempotent: true,
    bridgePr: 471,
    verified: false, // real bridge wiring not verified by this plan
  });
}

// Batch merge order: joint explicit approval -> bridge check -> common
// core first -> staged adapters. Without trusted approval, mergeAllowed
// stays false.
export function planMergeOrder(input, deps) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const bundle = fetchTrustBundle(s.approval === undefined ? {} : s.approval, deps);
  const trust = bundle.error ? bundle.error : ok({ trusted: true });
  const m = parseManifest(LAYER_MANIFEST);
  const order = topoOrder(m.entries, m.byId, null);
  return ok({
    mergeAllowed: trust.ok === true && trust.trusted === true && bundle.verified?.bridge === true,
    steps: Object.freeze([
      'dot-astra-joint-explicit-approval',
      'darkchoco-bridge-check',
      'merge-common-core-first',
      'merge-layers-in-dependency-order',
      'staged-adapter-wiring',
    ]),
    layerOrder: Object.freeze(order),
    approvalTrusted: trust.ok === true && trust.trusted === true,
    bridgeChecked: bundle.verified ? bundle.verified.bridge === true : false,
  });
}

// Commercial-claim guard: no commercial/readiness claim while integration
// or device verification is missing.
export function guardCommercialClaim(input, deps) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  // Input status flags (integrationVerified/deviceVerified) are NOT
  // trusted: only actual verification records from the trusted lookup.
  const bundle = fetchTrustBundle(s.approval === undefined ? {} : s.approval, deps);
  const missing = [];
  if (bundle.error || !bundle.verified.integration) missing.push('integration');
  if (bundle.error || !bundle.verified.device) missing.push('device');
  if (bundle.error) missing.push('joint-approval');
  return ok({
    claimAllowed: missing.length === 0,
    missing: Object.freeze(missing),
    allowedWording: missing.length === 0
      ? 'commercial-ready'
      : 'module-qa-verified; integration/device not verified',
  });
}

export function auditEngine(input) {
  const manifest = validateManifest(undefined);
  const astra = checkAstraItems(input && input.evidence ? { evidence: input.evidence } : { evidence: [] });
  const claim = guardCommercialClaim(input && typeof input === 'object' ? input : {});
  if (!manifest.ok || !astra.ok || !claim.ok) return fail('audit-input-invalid');
  return ok({
    version: ENGINE_VERSION,
    layerCount: manifest.layerCount,
    astraAllAddressed: astra.allAddressed,
    commercialClaimAllowed: claim.claimAllowed,
    verification: VERIFICATION_LEVELS,
    mergeAllowed: false,
  });
}

// Common verification adapter (Astra item 3): duplicate verification logic
// is replaced by delegation to the shared v4.1.3 common verification
// module (dark_muse_verification), injected via deps per import-0 spec.
// Same verification data must yield the same verdict in every consumer.
export const COMMON_VERIFICATION_ADAPTER = Object.freeze({
  contractId: 'dark-muse-common-verification',
  contractVersion: '4.1.3',
  moduleId: 'dark_muse_verification',
  entrypoints: Object.freeze(['evaluateCommonVerification', 'evaluateFinalApproval']),
  delegation: 'deps.verification',
  internalFinalPass: false,
});
function resolveCommonVerification(deps) {
  if (!deps || typeof deps !== 'object' || Array.isArray(deps)) return null;
  const d = Object.getOwnPropertyDescriptor(deps, 'verification');
  if (!d || !('value' in d)) return null; // getter never runs
  const v = d.value;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  // Injected module identity/version must match the adapter contract
  // exactly (Astra 2026-12-22): a different module or version is refused.
  const idD = Object.getOwnPropertyDescriptor(v, 'MODULE_ID');
  const verD = Object.getOwnPropertyDescriptor(v, 'MODULE_VERSION');
  if (!idD || !('value' in idD) || idD.value !== COMMON_VERIFICATION_ADAPTER.moduleId) return null;
  if (!verD || !('value' in verD) || verD.value !== COMMON_VERIFICATION_ADAPTER.contractVersion) return null;
  const out = {};
  for (const k of ['evaluateCommonVerification', 'evaluateFinalApproval']) {
    const fd = Object.getOwnPropertyDescriptor(v, k);
    if (!fd || !('value' in fd) || typeof fd.value !== 'function') return null;
    out[k] = fd.value;
  }
  return out;
}
function normalizeCommonVerdict(raw, finalAuthority) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const s = {};
  for (const k of ['ok', 'consistent', 'finalPass', 'mergeAllowed', 'reason', 'reasons', 'contract', 'contractVersion']) {
    const d = Object.getOwnPropertyDescriptor(raw, k);
    if (d && !('value' in d)) return null;
    s[k] = d ? d.value : undefined;
  }
  if (typeof s.ok !== 'boolean') return null;
  if (s.contract !== COMMON_VERIFICATION_ADAPTER.contractId) return null;
  if (s.contractVersion !== COMMON_VERIFICATION_ADAPTER.contractVersion) return null;
  // Contradictory verdicts are malformed, never honoured (Astra
  // 2026-12-22): ok:false / consistent:false with finalPass or
  // mergeAllowed true, or consistent without ok, is refused outright.
  if ((s.finalPass === true || s.mergeAllowed === true) && !(s.ok === true && s.consistent === true)) return null;
  if (s.ok === false && s.consistent === true) return null;
  // Final authority only when every required condition holds together.
  const allPass = s.ok === true && s.consistent === true
    && s.finalPass === true && s.mergeAllowed === true;
  return Object.freeze({
    ok: s.ok,
    consistent: s.consistent === true,
    // Internal delegation never grants final authority by itself.
    finalPass: finalAuthority === true && allPass,
    mergeAllowed: finalAuthority === true && allPass,
    reason: typeof s.reason === 'string' ? s.reason : undefined,
    reasons: Array.isArray(s.reasons) ? Object.freeze([...s.reasons]) : Object.freeze([]),
    contract: COMMON_VERIFICATION_ADAPTER.contractId,
    contractVersion: COMMON_VERIFICATION_ADAPTER.contractVersion,
    via: 'common-verification-v4.1.3',
  });
}
export function evaluateViaCommonVerification(input, deps) {
  const v = resolveCommonVerification(deps);
  if (!v) return Object.freeze({ ok: false, reason: 'common-verification-missing', consistent: false, finalPass: false, mergeAllowed: false });
  let raw;
  try { raw = v.evaluateCommonVerification(input); } catch { return Object.freeze({ ok: false, reason: 'common-verification-failed', consistent: false, finalPass: false, mergeAllowed: false }); }
  const verdict = normalizeCommonVerdict(raw, false);
  if (!verdict) return Object.freeze({ ok: false, reason: 'common-verification-malformed-verdict', consistent: false, finalPass: false, mergeAllowed: false });
  return verdict;
}
export function evaluateFinalViaCommonVerification(input, deps) {
  const v = resolveCommonVerification(deps);
  if (!v) return Object.freeze({ ok: false, reason: 'common-verification-missing', consistent: false, finalPass: false, mergeAllowed: false });
  let raw;
  try { raw = v.evaluateFinalApproval(input, deps); } catch { return Object.freeze({ ok: false, reason: 'common-verification-failed', consistent: false, finalPass: false, mergeAllowed: false }); }
  const verdict = normalizeCommonVerdict(raw, true);
  if (!verdict) return Object.freeze({ ok: false, reason: 'common-verification-malformed-verdict', consistent: false, finalPass: false, mergeAllowed: false });
  return verdict;
}
