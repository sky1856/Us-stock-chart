// Dark Muse Engine v1.9.0 — auto-review layer (v49 naming per DarkChoco
// integration spec). Engine-embedded logic for the program that reviews
// DarkChoco engine development automatically: change detection with a
// duplicate-review watermark, audit run planning (reusing the v1.1.0
// auditModuleSource/auditManifest contract via deps), review-comment
// generation with duplicate suppression, Dark Muse manifest auto-update
// planning, failure handling (429 / approval denial never retried in the
// same cycle), and an idempotent capped review-history ledger.
// Pure deterministic planning/validation. No DOM, no Math.random, import 0:
// the caller injects audit implementations and performs all I/O, so merging
// these files changes no game behavior until staged wiring.
export const ENGINE_VERSION = '1.9.0';
export const MODULE_ID = 'dark_muse_autoreview';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const LIMITS = Object.freeze({
  prs: 128, filesPerPr: 512, findings: 1024, ledger: 1000, elements: 4096, textChars: 20000,
});

// Audit checks run against every changed DarkChoco module. The first three
// come from the v1.1.0 audit of the v4.9 sources (unregistered subsystems,
// shared 49.0.0 versions, hidden v47 imports); the rest are the CHOCO spec
// conventions (comment 7915776003).
export const AUDIT_CHECKS = Object.freeze([
  'unregistered-subsystem', 'version-conflict', 'hidden-import',
  'throw-convention', 'dispose-idempotent', 'math-random',
  'block-meta', 'fail-closed', 'mobile-budget',
]);
export const SEVERITIES = Object.freeze(['blocker', 'major', 'minor', 'info']);
const SEVERITY_RANK = Object.freeze({ blocker: 0, major: 1, minor: 2, info: 3 });

const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_./-]{0,255}$/;
const HEAD_RE = /^[0-9a-f]{7,64}$/i;
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });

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
const isId = (v) => typeof v === 'string' && ID_RE.test(v);
const isHead = (v) => typeof v === 'string' && HEAD_RE.test(v);
const isPr = (v) => Number.isSafeInteger(v) && v > 0 && v <= 10000000;

// FNV-1a 32-bit fingerprint (non-cryptographic; dedupe only, never a MAC).
export function fingerprint(text) {
  if (typeof text !== 'string' || text.length > LIMITS.textChars) return fail('text-shape');
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ok({ fingerprint: h.toString(16).padStart(8, '0') });
}
const fp = (text) => fingerprint(text).fingerprint;

function validPrEntry(e) {
  return e && isPr(e.pr) && isId(e.branch) && isHead(e.head)
    && Array.isArray(e.files) && e.files.length <= LIMITS.filesPerPr
    && e.files.every(f => f && isId(f.path) && typeof f.fingerprint === 'string' && /^[0-9a-f]{8,64}$/i.test(f.fingerprint));
}
const filesKey = (e) => e.files.map(f => `${f.path}@${f.fingerprint}`).sort().join('|');
export const reviewKey = (pr, head) => (isPr(pr) && isHead(head) ? `${pr}@${head.toLowerCase()}` : null);

// Change detection: compare previous vs current DarkChoco PR snapshots.
// A PR enters the review queue only when its head or file fingerprints
// changed AND its pr@head key is not already in the reviewed watermark,
// so the same head is never reviewed twice.
export function planChangeDetection(input) {
  const s = snapInput(input);
  if (!s || !Array.isArray(s.previous) || !Array.isArray(s.current)
    || s.previous.length > LIMITS.prs || s.current.length > LIMITS.prs
    || !s.previous.every(validPrEntry) || !s.current.every(validPrEntry)) return fail('snapshot-shape');
  const watermark = new Set();
  if (s.reviewedKeys !== undefined) {
    if (!Array.isArray(s.reviewedKeys) || s.reviewedKeys.length > LIMITS.ledger
      || !s.reviewedKeys.every(k => typeof k === 'string' && k.length <= 80)) return fail('watermark-shape');
    for (const k of s.reviewedKeys) watermark.add(k);
  }
  const prev = new Map(s.previous.map(e => [e.pr, e]));
  const cur = new Map(s.current.map(e => [e.pr, e]));
  if (prev.size !== s.previous.length || cur.size !== s.current.length) return fail('duplicate-pr');
  const queue = [], unchanged = [], removed = [], skippedReviewed = [];
  for (const e of [...s.current].sort((a, b) => a.pr - b.pr)) {
    const p = prev.get(e.pr);
    const changed = !p || p.head.toLowerCase() !== e.head.toLowerCase() || filesKey(p) !== filesKey(e);
    if (!changed) { unchanged.push(e.pr); continue; }
    const key = reviewKey(e.pr, e.head);
    if (watermark.has(key)) { skippedReviewed.push(key); continue; }
    queue.push(Object.freeze({
      pr: e.pr, branch: e.branch, head: e.head.toLowerCase(), key,
      isNew: !p, fileCount: e.files.length,
    }));
  }
  for (const e of s.previous) if (!cur.has(e.pr)) removed.push(e.pr);
  return ok({
    queue: Object.freeze(queue), unchanged: Object.freeze(unchanged),
    removed: Object.freeze(removed.sort((a, b) => a - b)),
    skippedReviewed: Object.freeze(skippedReviewed),
  });
}

// Audit run planning. The v1.1.0 audit implementations are injected via
// deps (import 0); without them the plan fails closed instead of silently
// skipping checks.
export function planAuditRun(input, deps) {
  const s = snapInput(input);
  if (!s || !Array.isArray(s.queue) || s.queue.length > LIMITS.prs
    || !s.queue.every(q => q && isPr(q.pr) && isHead(q.head))) return fail('queue-shape');
  const d = deps && typeof deps === 'object' ? deps : {};
  const auditModuleSource = Object.getOwnPropertyDescriptor(d, 'auditModuleSource');
  const auditManifest = Object.getOwnPropertyDescriptor(d, 'auditManifest');
  if (!auditModuleSource || typeof auditModuleSource.value !== 'function'
    || !auditManifest || typeof auditManifest.value !== 'function') return fail('deps-missing');
  const steps = s.queue.map(q => Object.freeze({
    pr: q.pr, head: q.head.toLowerCase(), key: reviewKey(q.pr, q.head),
    checks: AUDIT_CHECKS, contract: 'dark_muse_devsupport@1.1.0',
  }));
  return ok({ steps: Object.freeze(steps), checkCount: steps.length * AUDIT_CHECKS.length });
}

// Conversion contract between the v1.1.0 audit output (#464:
// { ok, pass, findings: [{ severity: 'error'|'warn', code, detail }] })
// and this layer's finding input ({ check, severity, evidence,
// suggestion }). Every #464 code is mapped explicitly; an unknown code
// fails closed instead of being silently dropped or mis-graded.
export const AUDIT_CONVERSION = Object.freeze({
  'module-id-missing': Object.freeze({ check: 'block-meta', severity: 'blocker', suggestion: 'export MODULE_ID' }),
  'module-id-mismatch': Object.freeze({ check: 'block-meta', severity: 'blocker', suggestion: 'align MODULE_ID with manifest id' }),
  'module-version-missing': Object.freeze({ check: 'version-conflict', severity: 'blocker', suggestion: 'export MODULE_VERSION' }),
  'block-meta-missing': Object.freeze({ check: 'block-meta', severity: 'minor', suggestion: 'add BLOCK_META with deps' }),
  'direct-import': Object.freeze({ check: 'hidden-import', severity: 'major', suggestion: 'inject via deps (import 0)' }),
  'hidden-import': Object.freeze({ check: 'hidden-import', severity: 'major', suggestion: 'inject via deps (import 0)' }),
  'math-random': Object.freeze({ check: 'math-random', severity: 'blocker', suggestion: 'use seeded deterministic RNG' }),
  'dom-global': Object.freeze({ check: 'fail-closed', severity: 'blocker', suggestion: 'remove DOM global from pure module' }),
  'throw-only-errors': Object.freeze({ check: 'throw-convention', severity: 'minor', suggestion: 'return { ok:false, reason }' }),
  'dispose-missing': Object.freeze({ check: 'dispose-idempotent', severity: 'blocker', suggestion: 'add idempotent dispose()' }),
  'update-missing': Object.freeze({ check: 'dispose-idempotent', severity: 'minor', suggestion: 'add update/step for lifecycle block' }),
  'duplicate-module-id': Object.freeze({ check: 'block-meta', severity: 'blocker', suggestion: 'make MODULE_ID unique' }),
  'factory-naming': Object.freeze({ check: 'block-meta', severity: 'info', suggestion: 'name factories createXxx' }),
  'version-collision': Object.freeze({ check: 'version-conflict', severity: 'major', suggestion: 'give each module a distinct MODULE_VERSION' }),
  'pipeline-unregistered': Object.freeze({ check: 'unregistered-subsystem', severity: 'blocker', suggestion: 'register in pipeline stages' }),
});

// Adapt one #464 audit result. Three states stay distinct and are never
// collapsed into "pass": audit not run (no result), audit failed
// (ok:false), audit completed (ok:true, findings converted — possibly
// empty, which only then means "no findings").
export function adaptAuditResult(input) {
  const s = snapInput(input);
  if (!s) return fail('audit-shape');
  if (s.audit === undefined || s.audit === null)
    return ok({ auditStatus: 'not-run', findings: Object.freeze([]), verdict: null });
  const a = s.audit;
  if (typeof a !== 'object' || Array.isArray(a) || typeof a.ok !== 'boolean') return fail('audit-shape');
  if (a.ok === false)
    return ok({ auditStatus: 'failed', findings: Object.freeze([]), verdict: null, reason: typeof a.reason === 'string' ? a.reason : 'audit-failed' });
  if (!Array.isArray(a.findings) || a.findings.length > LIMITS.findings) return fail('audit-shape');
  const findings = [];
  for (const f of a.findings) {
    if (!f || (f.severity !== 'error' && f.severity !== 'warn')
      || typeof f.code !== 'string' || typeof f.detail !== 'string'
      || f.detail.length === 0 || f.detail.length > 500) return fail('audit-finding-shape');
    const conv = AUDIT_CONVERSION[f.code];
    if (!conv) return fail('audit-code-unknown', { code: f.code });
    findings.push(Object.freeze({
      check: conv.check, severity: conv.severity,
      evidence: `${f.code}: ${f.detail}`.slice(0, 500), suggestion: conv.suggestion,
    }));
  }
  const graded = gradeFindings({ findings });
  if (!graded.ok) return graded;
  return ok({
    auditStatus: 'completed', findings: graded.findings, counts: graded.counts,
    verdict: graded.verdict, auditPass: a.pass === true,
  });
}

// Run the injected #464 audits and adapt their output in one step, so the
// two modules are actually connected: missing deps = not-run, a throwing
// or ok:false audit = failed, converted findings = completed.
export function runAuditReview(input, deps) {
  const s = snapInput(input);
  if (!s || !isPr(s.pr) || !isHead(s.head)) return fail('review-shape');
  const d = deps && typeof deps === 'object' ? deps : {};
  const srcDesc = Object.getOwnPropertyDescriptor(d, 'auditModuleSource');
  const manDesc = Object.getOwnPropertyDescriptor(d, 'auditManifest');
  if (!srcDesc || typeof srcDesc.value !== 'function'
    || !manDesc || typeof manDesc.value !== 'function')
    return ok({ auditStatus: 'not-run', findings: Object.freeze([]), verdict: null, reason: 'deps-missing' });
  let results;
  try {
    results = [];
    if (s.module !== undefined) results.push(srcDesc.value(s.module));
    if (s.manifest !== undefined) results.push(manDesc.value({ manifest: s.manifest }));
  } catch {
    return ok({ auditStatus: 'failed', findings: Object.freeze([]), verdict: null, reason: 'audit-threw' });
  }
  if (results.length === 0)
    return ok({ auditStatus: 'not-run', findings: Object.freeze([]), verdict: null, reason: 'nothing-to-audit' });
  const all = [];
  for (const r of results) {
    const adapted = adaptAuditResult({ audit: r });
    if (!adapted.ok) return adapted;
    if (adapted.auditStatus !== 'completed') return adapted;
    all.push(...adapted.findings);
  }
  const graded = gradeFindings({ findings: all });
  if (!graded.ok) return graded;
  return ok({
    auditStatus: 'completed', findings: graded.findings, counts: graded.counts,
    verdict: graded.verdict, key: reviewKey(s.pr, s.head),
  });
}

// Grade and dedupe findings from an audit run. Unknown severities and
// malformed findings fail closed; duplicates collapse by fingerprint.
export function gradeFindings(input) {
  const s = snapInput(input);
  if (!s || !Array.isArray(s.findings) || s.findings.length > LIMITS.findings) return fail('findings-shape');
  const byKey = new Map();
  for (const f of s.findings) {
    if (!f || !isId(f.check) || !SEVERITIES.includes(f.severity)
      || typeof f.evidence !== 'string' || f.evidence.length === 0 || f.evidence.length > 500
      || typeof f.suggestion !== 'string' || f.suggestion.length > 500) return fail('finding-shape');
    const key = fp(`${f.check}|${f.evidence}`);
    if (!byKey.has(key)) byKey.set(key, Object.freeze({ ...f, fingerprint: key }));
  }
  const graded = [...byKey.values()].sort((a, b) =>
    SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || a.check.localeCompare(b.check));
  const counts = { blocker: 0, major: 0, minor: 0, info: 0 };
  for (const f of graded) counts[f.severity]++;
  return ok({
    findings: Object.freeze(graded), counts: Object.freeze(counts),
    verdict: counts.blocker > 0 ? 'changes-requested' : counts.major > 0 ? 'review' : 'pass',
  });
}

// Review-comment generation for PR #1. Body always starts with MUSE,
// carries severity/evidence/suggestion per finding, and a content
// fingerprint; if that fingerprint was already posted, skip (no duplicate
// comments for the same head + findings).
export function planReviewComment(input) {
  const s = snapInput(input);
  if (!s || !isPr(s.pr) || !isHead(s.head) || !Array.isArray(s.findings)
    || s.findings.length > LIMITS.findings) return fail('comment-shape');
  // An empty finding list may only be posted as "pass" after a completed
  // audit is confirmed. Not-run / failed / unconfirmed audits hold the
  // comment instead of publishing a false pass.
  if (s.auditStatus !== 'completed')
    return ok({ action: 'hold-audit-unconfirmed', auditStatus: s.auditStatus ?? 'not-run', key: reviewKey(s.pr, s.head) });
  const graded = gradeFindings({ findings: s.findings });
  if (!graded.ok) return graded;
  const key = reviewKey(s.pr, s.head);
  const bodyFingerprint = fp(`${key}|${graded.findings.map(f => f.fingerprint).join(',')}`);
  const posted = Array.isArray(s.postedFingerprints) ? s.postedFingerprints : [];
  if (!posted.every(p => typeof p === 'string' && p.length <= 80)) return fail('posted-shape');
  if (posted.includes(bodyFingerprint)) return ok({ action: 'skip-duplicate', key, bodyFingerprint });
  const lines = [
    `MUSE 자동 검토 · 다크초코 PR #${s.pr} (${s.head.toLowerCase().slice(0, 7)}) · 다크뮤즈엔진 v${ENGINE_VERSION}`,
    `판정: ${graded.verdict} (blocker ${graded.counts.blocker} · major ${graded.counts.major} · minor ${graded.counts.minor} · info ${graded.counts.info})`,
  ];
  for (const f of graded.findings)
    lines.push(`- [${f.severity}] ${f.check}: ${f.evidence}${f.suggestion ? ` → ${f.suggestion}` : ''}`);
  if (graded.findings.length === 0) lines.push('- 발견 없음. 규약·등록·예산 검사 통과.');
  lines.push('본편 통합·실기기 미검증. 머지 승인은 닷·아스트라GPT 최종 검토 기준.');
  return ok({
    action: 'post', key, bodyFingerprint, verdict: graded.verdict,
    body: lines.join('\n'),
  });
}

// Dark Muse manifest auto-update planning: new DarkChoco subsystems become
// registration candidates; version drift against the manifest is flagged
// instead of silently overwritten.
export function planManifestUpdate(input) {
  const s = snapInput(input);
  if (!s || !Array.isArray(s.manifest) || !Array.isArray(s.subsystems)
    || s.manifest.length > LIMITS.prs || s.subsystems.length > LIMITS.prs) return fail('manifest-shape');
  const known = new Map();
  for (const m of s.manifest) {
    if (!m || !isId(m.id) || typeof m.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(m.version)) return fail('manifest-entry');
    if (known.has(m.id)) return fail('manifest-duplicate');
    known.set(m.id, m.version);
  }
  const candidates = [], drift = [], current = [];
  for (const sub of s.subsystems) {
    if (!sub || !isId(sub.id) || typeof sub.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(sub.version)
      || (sub.pr !== undefined && !isPr(sub.pr))) return fail('subsystem-entry');
    if (!known.has(sub.id)) candidates.push(Object.freeze({ id: sub.id, version: sub.version, pr: sub.pr ?? null }));
    else if (known.get(sub.id) !== sub.version)
      drift.push(Object.freeze({ id: sub.id, manifestVersion: known.get(sub.id), sourceVersion: sub.version }));
    else current.push(sub.id);
  }
  return ok({
    candidates: Object.freeze(candidates), drift: Object.freeze(drift),
    current: Object.freeze(current), needsUpdate: candidates.length > 0 || drift.length > 0,
  });
}

// Failure handling: rate limits and approval denial/expiry are never
// retried inside the same cycle (standing collaboration rule); the item
// resurfaces next cycle via the watermark staying put.
export function planFailureHandling(input) {
  const s = snapInput(input);
  if (!s || typeof s.errorKind !== 'string') return fail('error-shape');
  const table = {
    'rate-limit-429': { retryNow: false, resurfaceNextCycle: true, advanceWatermark: false },
    'approval-denied': { retryNow: false, resurfaceNextCycle: true, advanceWatermark: false },
    'approval-expired': { retryNow: false, resurfaceNextCycle: true, advanceWatermark: false },
    'safety-blocked': { retryNow: false, resurfaceNextCycle: true, advanceWatermark: false, needsUserApproval: true },
    'transient': { retryNow: false, resurfaceNextCycle: true, advanceWatermark: false },
  };
  const plan = table[s.errorKind];
  if (!plan) return fail('error-unknown');
  return ok({ errorKind: s.errorKind, ...plan });
}

// Review-history ledger: append is idempotent by pr@head key, capped with
// oldest-first pruning, and never mutates the input ledger.
export function appendReviewLedger(input) {
  const s = snapInput(input);
  if (!s || !Array.isArray(s.ledger) || s.ledger.length > LIMITS.ledger
    || !s.entry || !isPr(s.entry.pr) || !isHead(s.entry.head)
    || typeof s.entry.verdict !== 'string' || s.entry.verdict.length > 40) return fail('ledger-shape');
  const cap = s.cap === undefined ? LIMITS.ledger : s.cap;
  if (!Number.isSafeInteger(cap) || cap < 1 || cap > LIMITS.ledger) return fail('cap-shape');
  const key = reviewKey(s.entry.pr, s.entry.head);
  const existing = s.ledger.map(e => {
    if (!e || !isPr(e.pr) || !isHead(e.head)) return null;
    return Object.freeze({ pr: e.pr, head: e.head.toLowerCase(), verdict: String(e.verdict ?? ''), key: reviewKey(e.pr, e.head) });
  });
  if (existing.includes(null)) return fail('ledger-entry');
  if (existing.some(e => e.key === key))
    return ok({ ledger: Object.freeze(existing), appended: false, duplicate: true, key });
  let next = [...existing, Object.freeze({ pr: s.entry.pr, head: s.entry.head.toLowerCase(), verdict: s.entry.verdict, key })];
  const pruned = Math.max(0, next.length - cap);
  if (pruned > 0) next = next.slice(pruned);
  return ok({ ledger: Object.freeze(next), appended: true, duplicate: false, key, pruned });
}

// One full auto-review cycle plan: detect changes -> plan audits ->
// (caller runs audits via deps and posts comments) -> ledger keys to
// record. Watermark advances only for keys the caller confirms reviewed.
export function planAutoReviewCycle(input, deps) {
  const s = snapInput(input);
  if (!s) return fail('cycle-shape');
  const detection = planChangeDetection(s);
  if (!detection.ok) return detection;
  const audit = planAuditRun({ queue: detection.queue }, deps);
  if (!audit.ok) return audit;
  return ok({
    queue: detection.queue, auditSteps: audit.steps,
    unchanged: detection.unchanged, removed: detection.removed,
    skippedReviewed: detection.skippedReviewed,
    watermarkAdvanceOnConfirm: Object.freeze(detection.queue.map(q => q.key)),
  });
}
