// Dark Muse Engine v4.1.3 — common verification layer (v49 naming per
// DarkChoco integration spec). Single shared approval/verification logic
// for the knowledge and unified engines (AstraGPT item 3): latest-record
// judgement independent of input order, per-reviewer separate approvals,
// full test pass, revocation / changes-requested blocking, and bridge /
// device verification records under the same trust scheme. Pure logic,
// import 0, fail-closed, no Math.random. Internal consistency only:
// finalPass is always false here; final approval authority lives in the
// external trusted lookup injected via deps. No auto-merge, no approval
// bypass, no self-approval.
export const ENGINE_VERSION = '4.1.3';
export const MODULE_ID = 'dark_muse_verification';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa', integration: 'not-verified', device: 'not-verified',
});
export const LIMITS = Object.freeze({ records: 4096, elements: 4096, textChars: 2000 });

export const COMMON_VERIFICATION_CONTRACT = Object.freeze({
  id: 'dark-muse-common-verification',
  version: ENGINE_VERSION,
  consumers: Object.freeze(['dark_muse_knowledge', 'dark_muse_v400']),
  rules: Object.freeze([
    'latest-record-by-timestamp-then-comment-id',
    'per-reviewer-separate-approval-records',
    'exact-reviewer-identifier-only',
    'required-test-ids-latest-full-pass',
    'latest-test-full-pass-required',
    'revocation-and-changes-requested-block',
    'bridge-and-device-records-same-trust-scheme',
    'internal-consistency-never-final-pass',
    'required-tests-from-fixed-ci-plan-not-request',
    'reviewer-role-from-verified-account-id',
    'test-kind-and-scope-separated',
  ]),
});

const REVIEWER_GROUPS = Object.freeze(['DOT', 'ASTRA']);
// Exact identifiers only: substring matches (NOTDOT, NOTASTRA, DOT+ASTRA)
// are never reviewers. Authenticated account binding is the trusted
// lookup's job; here the declared identifier must match exactly.
const REVIEWER_IDS = Object.freeze({ DOT: 'DOT', ASTRA: 'ASTRA', 'ASTRA GPT': 'ASTRA' });
const DECISIONS = Object.freeze(['approved', 'changes-requested', 'revoked', 'opposed']);
const RECORD_KINDS = Object.freeze(['approval', 'test', 'bridge', 'device', 'integration']);
const SHA_RE = /^[0-9a-f]{40}$/;

function isPlainRecord(v) {
  try {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
    const proto = Object.getPrototypeOf(v);
    return proto === Object.prototype || proto === null;
  } catch { return false; } // hostile Proxy traps never throw out
}
// Descriptor snapshot: never executes getters, rejects accessor props.
function snapshot(obj, keys) {
  try {
    if (!isPlainRecord(obj)) return null;
    const out = {};
    for (const k of keys) {
      const d = Object.getOwnPropertyDescriptor(obj, k);
      if (!d) { out[k] = undefined; continue; }
      if (!('value' in d)) return null;
      out[k] = d.value;
    }
    return out;
  } catch { return null; }
}
function snapshotArray(arr, max) {
  try {
    if (!Array.isArray(arr) || arr.length > max) return null;
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      const d = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!d || !('value' in d)) return null; // sparse / accessor rejected
      out.push(d.value);
    }
    return out;
  } catch { return null; }
}
function okText(v) {
  return typeof v === 'string' && v.length > 0 && v.length <= LIMITS.textChars;
}
function okInt(v, min) {
  return Number.isSafeInteger(v) && v >= min;
}
const fail = (reason) => Object.freeze({ ok: false, reason, finalPass: false, mergeAllowed: false });

// Normalize one verification record; returns null when malformed.
function normalizeRecord(raw) {
  const r = snapshot(raw, ['kind', 'commentId', 'pr', 'commit', 'reviewer',
    'decision', 'status', 'total', 'passed', 'at', 'testId', 'scope', 'reviewerAccountId']);
  if (!r) return null;
  if (!RECORD_KINDS.includes(r.kind)) return null;
  if (!okInt(r.commentId, 1) || !okInt(r.pr, 1)) return null;
  if (typeof r.commit !== 'string' || !SHA_RE.test(r.commit)) return null;
  if (!okInt(r.at, 0)) return null; // epoch ms, latest-record ordering key
  const base = { kind: r.kind, commentId: r.commentId, pr: r.pr, commit: r.commit, at: r.at };
  if (r.kind === 'approval') {
    if (!okText(r.reviewer)) return null;
    // Exact identifier only (trim + collapse spaces + case-fold):
    // NOTDOT / NOTASTRA / DOT+ASTRA are not reviewers.
    const normalized = r.reviewer.trim().replace(/\s+/g, ' ').toUpperCase();
    const group = REVIEWER_IDS[normalized];
    if (!group) return null;
    if (!DECISIONS.includes(r.decision)) return null;
    const accountId = okInt(r.reviewerAccountId, 1) ? r.reviewerAccountId : null;
    return Object.freeze({ ...base, reviewer: normalized, group, decision: r.decision, reviewerAccountId: accountId });
  }
  if (r.kind === 'test') {
    if (!okText(r.testId)) return null; // every suite has a unique id
    if (!okInt(r.total, 0) || !okInt(r.passed, 0) || r.passed > r.total) return null;
    if (r.status !== 'pass' && r.status !== 'fail') return null;
    const scope = okText(r.scope) ? r.scope : 'module';
    return Object.freeze({ ...base, testId: r.testId, scope, total: r.total, passed: r.passed, status: r.status });
  }
  // bridge / device / integration verification records
  if (r.status !== 'pass' && r.status !== 'fail') return null;
  return Object.freeze({ ...base, status: r.status });
}

// Latest record independent of input order: max by (at, commentId).
function latest(records) {
  let best = null;
  for (const r of records) {
    if (!best || r.at > best.at || (r.at === best.at && r.commentId > best.commentId)) best = r;
  }
  return best;
}

// Internal consistency evaluation shared by knowledge/unified engines.
// input: { pr, commit, records } — records are claims; consistency only.
export function evaluateCommonVerification(input) {
  const inp = snapshot(input, ['pr', 'commit', 'records', 'requiredTestIds', 'plan']);
  if (!inp || !okInt(inp.pr, 1)) return fail('invalid-input');
  if (typeof inp.commit !== 'string' || !SHA_RE.test(inp.commit)) return fail('invalid-commit');
  const rawRecords = snapshotArray(inp.records, LIMITS.records);
  if (!rawRecords) return fail('invalid-records');
  const records = [];
  const seenCommentIds = new Set();
  for (const raw of rawRecords) {
    const r = normalizeRecord(raw);
    if (!r) return fail('malformed-record');
    if (seenCommentIds.has(r.commentId)) return fail('duplicate-comment-id');
    seenCommentIds.add(r.commentId);
    if (r.pr !== inp.pr || r.commit !== inp.commit) return fail('record-binding-mismatch');
    records.push(r);
  }
  // Fixed CI verification plan (not request content): required tests
  // with kind/scope and reviewer account-id -> role binding.
  let planTests = null; let planAccounts = null;
  if (inp.plan !== undefined) {
    const plan = snapshot(inp.plan, ['requiredTests', 'reviewerAccounts']);
    const rt = plan && snapshotArray(plan.requiredTests, LIMITS.elements);
    const ra = plan && snapshot(plan.reviewerAccounts, REVIEWER_GROUPS);
    if (!plan || !rt || rt.length === 0 || !ra
      || !okInt(ra.DOT, 1) || !okInt(ra.ASTRA, 1) || ra.DOT === ra.ASTRA) {
      return fail('invalid-verification-plan');
    }
    planTests = [];
    for (const entry of rt) {
      const e = snapshot(entry, ['testId', 'scope']);
      if (!e || !okText(e.testId) || !okText(e.scope)) return fail('invalid-verification-plan');
      planTests.push({ testId: e.testId, scope: e.scope });
    }
    if (new Set(planTests.map((e) => `${e.scope}:${e.testId}`)).size !== planTests.length) {
      return fail('invalid-verification-plan');
    }
    planAccounts = ra;
  }
  const reasons = [];
  // Per-reviewer separate approvals: latest record per group decides.
  for (const group of REVIEWER_GROUPS) {
    const mine = records.filter((r) => r.kind === 'approval' && r.group === group);
    const last = latest(mine);
    if (!last) reasons.push(`missing-approval-${group.toLowerCase()}`);
    else if (last.decision !== 'approved') reasons.push(`approval-blocked-${group.toLowerCase()}`);
    else if (planAccounts && last.reviewerAccountId !== planAccounts[group]) {
      reasons.push(`reviewer-account-mismatch-${group.toLowerCase()}`);
    }
  }
  // Every required test id's latest record must be a full pass. A later
  // unrelated 1/1 suite never covers a required suite's 24/25 failure.
  // Required tests are fixed by the verification plan. A requester
  // supplied list that differs (e.g. a failed suite removed) is
  // rejected outright, never silently honoured.
  if (planTests && inp.requiredTestIds !== undefined) {
    const req = snapshotArray(inp.requiredTestIds, LIMITS.elements);
    const planIds = planTests.map((e) => e.testId);
    if (!req || req.some((id) => !okText(id))
      || req.length !== planIds.length
      || !planIds.every((id) => req.includes(id))) {
      reasons.push('required-test-list-not-from-plan');
    }
  }
  const requiredEntries = planTests
    || (() => {
      const raw = snapshotArray(inp.requiredTestIds, LIMITS.elements);
      if (!raw || raw.length === 0 || raw.some((id) => !okText(id))
        || new Set(raw).size !== raw.length) return null;
      return raw.map((testId) => ({ testId, scope: null }));
    })();
  if (!requiredEntries) {
    reasons.push('missing-required-test-ids');
  } else {
    for (const { testId: id, scope } of requiredEntries) {
      const last = latest(records.filter((r) => r.kind === 'test' && r.testId === id
        && (scope === null || r.scope === scope)));
      if (!last) reasons.push(`missing-required-test-${id}`);
      else if (last.status !== 'pass' || last.total === 0 || last.passed !== last.total) {
        reasons.push(`required-test-not-full-pass-${id}`);
      }
    }
  }
  // Bridge / device / integration: same trust scheme, latest record pass.
  for (const kind of ['bridge', 'device', 'integration']) {
    const last = latest(records.filter((r) => r.kind === kind));
    if (!last) reasons.push(`missing-${kind}-record`);
    else if (last.status !== 'pass') reasons.push(`latest-${kind}-not-pass`);
  }
  const consistent = reasons.length === 0;
  return Object.freeze({
    ok: true,
    consistent,
    reasons: Object.freeze(reasons),
    // Internal consistency is never final approval authority.
    finalPass: false,
    mergeAllowed: false,
    contract: COMMON_VERIFICATION_CONTRACT.id,
    contractVersion: ENGINE_VERSION,
  });
}

// Final approval: only via deps-injected trusted lookup (real GitHub/CI
// records fetched by the caller). Self-declared records never count.
export function evaluateFinalApproval(input, deps) {
  const d = snapshot(deps, ['fetchVerifiedRecords', 'fetchVerificationPlan']);
  if (!d || typeof d.fetchVerifiedRecords !== 'function') {
    return fail('trusted-lookup-missing');
  }
  let fetched;
  try {
    fetched = d.fetchVerifiedRecords();
  } catch {
    return fail('trusted-lookup-failed');
  }
  let thenable = false;
  try {
    thenable = !!fetched && (typeof fetched === 'object' || typeof fetched === 'function')
      && typeof fetched.then === 'function';
  } catch { return fail('trusted-lookup-failed'); }
  if (thenable) return fail('trusted-lookup-async-use-async-entry');
  const inp = snapshot(input, ['pr', 'commit', 'requiredTestIds']);
  if (!inp) return fail('invalid-input');
  if (typeof d.fetchVerificationPlan !== 'function') return fail('verification-plan-missing');
  let plan;
  try { plan = d.fetchVerificationPlan(); } catch { return fail('verification-plan-failed'); }
  const result = evaluateCommonVerification({ pr: inp.pr, commit: inp.commit, records: fetched, plan, requiredTestIds: inp.requiredTestIds });
  if (!result.ok) return result;
  if (!result.consistent) {
    return Object.freeze({ ...result, finalPass: false, mergeAllowed: false });
  }
  return Object.freeze({ ...result, finalPass: true, mergeAllowed: true });
}

export async function evaluateFinalApprovalAsync(input, deps) {
  const d = snapshot(deps, ['fetchVerifiedRecords', 'fetchVerificationPlan']);
  if (!d || typeof d.fetchVerifiedRecords !== 'function') {
    return fail('trusted-lookup-missing');
  }
  let fetched;
  try {
    fetched = await d.fetchVerifiedRecords();
  } catch {
    return fail('trusted-lookup-failed');
  }
  const inp = snapshot(input, ['pr', 'commit', 'requiredTestIds']);
  if (!inp) return fail('invalid-input');
  if (typeof d.fetchVerificationPlan !== 'function') return fail('verification-plan-missing');
  let plan;
  try { plan = await d.fetchVerificationPlan(); } catch { return fail('verification-plan-failed'); }
  const result = evaluateCommonVerification({ pr: inp.pr, commit: inp.commit, records: fetched, plan, requiredTestIds: inp.requiredTestIds });
  if (!result.ok) return result;
  if (!result.consistent) {
    return Object.freeze({ ...result, finalPass: false, mergeAllowed: false });
  }
  return Object.freeze({ ...result, finalPass: true, mergeAllowed: true });
}
