// Dark Muse Engine v3.5.0 — commercialization readiness layer (v49 naming
// per DarkChoco integration spec). License/dependency audit, version policy
// + changelog generation, release checklist, and incident runbook plans.
// Everything here is a PLAN or an AUDIT: it never publishes, deploys, or
// merges. A release is ready only with concrete evidence per check plus
// explicit DOT + AstraGPT approval bound to the exact version; self-report
// alone never passes. Commercial readiness of the whole engine is NOT
// claimed by this module — main-game integration and real-device behavior
// remain unverified.
// Pure logic, no DOM, no Math.random, import 0: merging changes no game
// behavior until staged wiring.
export const ENGINE_VERSION = '3.5.0';
export const MODULE_ID = 'dark_muse_commercial';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const LIMITS = Object.freeze({
  dependencies: 1024, changes: 512, elements: 4096, textChars: 2000,
});

const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_./@-]{0,255}$/;
const SEMVER_RE = /^\d+\.\d+\.\d+$/;
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });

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
const isText = (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= LIMITS.textChars;
function compareSemver(a, b) {
  const pa = a.split('.').map(Number); const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) { if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1; }
  return 0;
}

// ---------------------------------------------------------------------------
// 1. License audit. Permissive licenses pass, copyleft needs legal review,
// unknown/missing licenses hold the release. Duplicate name+version entries
// and unpinned version ranges are rejected/flagged: a commercial build must
// be reproducible from exact versions.
// ---------------------------------------------------------------------------
const PERMISSIVE = new Set(['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'Unlicense', 'CC0-1.0', '0BSD', 'Zlib']);
const COPYLEFT = new Set(['GPL-2.0', 'GPL-3.0', 'LGPL-2.1', 'LGPL-3.0', 'AGPL-3.0', 'MPL-2.0', 'EPL-2.0', 'EUPL-1.2']);
export function auditLicenses(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { dependencies } = s;
  if (!Array.isArray(dependencies) || dependencies.length > LIMITS.dependencies) return fail('invalid-dependencies');
  const seen = new Set();
  const findings = [];
  let holds = 0;
  for (const d of dependencies) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return fail('invalid-dependency');
    if (!isId(d.name)) return fail('invalid-dependency-name');
    if (typeof d.version !== 'string' || d.version.length === 0 || d.version.length > 64) return fail('invalid-dependency-version');
    const key = `${d.name}@${d.version}`;
    if (seen.has(key)) return fail('duplicate-dependency');
    seen.add(key);
    const pinned = SEMVER_RE.test(d.version);
    let licenseClass;
    if (typeof d.license !== 'string' || d.license.trim().length === 0) licenseClass = 'missing';
    else if (PERMISSIVE.has(d.license)) licenseClass = 'permissive';
    else if (COPYLEFT.has(d.license)) licenseClass = 'copyleft';
    else licenseClass = 'unknown';
    const issues = [];
    if (licenseClass === 'missing' || licenseClass === 'unknown') issues.push('license-unresolved');
    if (licenseClass === 'copyleft') issues.push('copyleft-legal-review');
    if (!pinned) issues.push('version-not-pinned');
    if (d.deprecated === true) issues.push('deprecated-dependency');
    if (issues.length > 0) holds++;
    findings.push(Object.freeze({
      name: d.name, version: d.version, license: typeof d.license === 'string' ? d.license : null,
      licenseClass, pinned, issues: Object.freeze(issues),
    }));
  }
  findings.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return ok({
    status: holds === 0 ? 'license-clean' : 'hold',
    releaseAllowed: false, // license-clean alone never authorizes a release
    total: dependencies.length, heldCount: holds,
    findings: Object.freeze(findings),
  });
}

// ---------------------------------------------------------------------------
// 2. Version policy + changelog generation. The bump must match the change
// kinds: breaking -> major, feature -> minor, fix/knowledge/optimization ->
// patch (a larger bump than required is allowed, a smaller one is not).
// Changelog lines are deterministic: grouped by kind, sorted by id.
// ---------------------------------------------------------------------------
const CHANGE_KINDS = Object.freeze(['breaking', 'feature', 'fix', 'knowledge', 'optimization']);
const KIND_ORDER = Object.freeze({ breaking: 0, feature: 1, fix: 2, knowledge: 3, optimization: 4 });
export function planChangelog(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { previousVersion, version, changes } = s;
  if (typeof previousVersion !== 'string' || !SEMVER_RE.test(previousVersion)) return fail('invalid-previous-version');
  if (typeof version !== 'string' || !SEMVER_RE.test(version)) return fail('invalid-version');
  if (compareSemver(version, previousVersion) <= 0) return fail('version-not-newer');
  if (!Array.isArray(changes) || changes.length === 0 || changes.length > LIMITS.changes) return fail('invalid-changes');
  const seen = new Set();
  let required = 'patch';
  for (const c of changes) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) return fail('invalid-change');
    if (!isId(c.id)) return fail('invalid-change-id');
    if (seen.has(c.id)) return fail('duplicate-change-id');
    seen.add(c.id);
    if (!CHANGE_KINDS.includes(c.kind)) return fail('invalid-change-kind');
    if (!isText(c.summary)) return fail('invalid-change-summary');
    if (c.kind === 'breaking') required = 'major';
    else if (c.kind === 'feature' && required === 'patch') required = 'minor';
  }
  const [pMaj, pMin] = previousVersion.split('.').map(Number);
  const [maj, min] = version.split('.').map(Number);
  const actual = maj > pMaj ? 'major' : min > pMin ? 'minor' : 'patch';
  const rank = { patch: 0, minor: 1, major: 2 };
  if (rank[actual] < rank[required]) {
    return fail('version-bump-too-small', { requiredBump: required, actualBump: actual });
  }
  const sorted = [...changes].sort((a, b) =>
    KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.id < b.id ? -1 : 1));
  const lines = sorted.map((c) => `- [${c.kind}] ${c.id}: ${c.summary.trim()}`);
  return ok({
    version, previousVersion, bump: actual, requiredBump: required,
    changelog: Object.freeze([`## v${version}`, ...lines]),
    changeCount: changes.length,
  });
}

// ---------------------------------------------------------------------------
// 3. Release checklist. Every required check needs status 'pass' AND a
// non-empty evidence reference; a bare self-reported pass is held. Even a
// fully green checklist does not authorize deployment by itself:
// releaseAllowed additionally requires DOT + AstraGPT approval bound to the
// exact version.
// ---------------------------------------------------------------------------
export const RELEASE_CHECKS = Object.freeze([
  'full-qa', 'license-audit', 'dot-review', 'astra-review',
  'bridge-check', 'rollback-plan', 'changelog', 'device-check',
]);
export function planReleaseChecklist(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { version, checks, approval } = s;
  if (typeof version !== 'string' || !SEMVER_RE.test(version)) return fail('invalid-version');
  if (!checks || typeof checks !== 'object' || Array.isArray(checks)) return fail('invalid-checks');
  for (const k of Object.keys(checks)) {
    if (!RELEASE_CHECKS.includes(k)) return fail('unknown-release-check');
  }
  const missing = [];
  const held = [];
  for (const name of RELEASE_CHECKS) {
    const c = checks[name];
    if (c === undefined) { missing.push(name); continue; }
    if (!c || typeof c !== 'object' || Array.isArray(c)) return fail('invalid-check-entry');
    if (c.status !== 'pass' && c.status !== 'fail' && c.status !== 'hold') return fail('invalid-check-status');
    if (c.status !== 'pass') { held.push(Object.freeze({ check: name, reason: `status-${c.status}` })); continue; }
    if (!isText(c.evidence)) held.push(Object.freeze({ check: name, reason: 'evidence-missing' }));
  }
  const approved = approval && typeof approval === 'object' && !Array.isArray(approval)
    && approval.dot === true && approval.astra === true && approval.version === version;
  const green = missing.length === 0 && held.length === 0;
  return ok({
    version,
    status: green ? 'checklist-green' : 'hold',
    missing: Object.freeze(missing), held: Object.freeze(held),
    approvalGate: Object.freeze({ required: Object.freeze(['dot', 'astra']), satisfied: approved === true }),
    releaseAllowed: green && approved === true,
    deployExecuted: false,
  });
}

// ---------------------------------------------------------------------------
// 4. Incident runbook plan. Severity drives response steps, escalation, and
// rollback trigger. Save-data / payout incidents always escalate to a human
// and forbid automatic compensation payouts (exactly-once rules apply).
// ---------------------------------------------------------------------------
const INCIDENT_KINDS = Object.freeze([
  'crash', 'save-corruption', 'payout-error', 'performance', 'security', 'deploy-failure',
]);
export function planIncidentRunbook(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { kind, severity } = s;
  if (!INCIDENT_KINDS.includes(kind)) return fail('invalid-incident-kind');
  if (severity !== 'sev1' && severity !== 'sev2' && severity !== 'sev3' && severity !== 'sev4') {
    return fail('invalid-severity');
  }
  const steps = ['detect-and-record', 'assess-blast-radius'];
  if (severity === 'sev1' || severity === 'sev2') steps.push('freeze-deploys', 'notify-maintainers');
  if (kind === 'save-corruption') steps.push('preserve-both-saves', 'restore-from-valid-backup', 'verify-ledger-integrity');
  if (kind === 'payout-error') steps.push('halt-payouts', 'audit-receipt-ledger', 'exactly-once-reconciliation');
  if (kind === 'security') steps.push('revoke-affected-credentials', 'audit-access-log');
  if (kind === 'deploy-failure') steps.push('rollback-to-pinned-version', 'verify-pages-live');
  if (kind === 'crash' || kind === 'performance') steps.push('capture-repro-evidence', 'apply-quality-degradation');
  steps.push('fix-with-qa', 'dot-review-before-merge', 'postmortem');
  const humanEscalation = severity === 'sev1' || kind === 'save-corruption'
    || kind === 'payout-error' || kind === 'security';
  return ok({
    kind, severity,
    steps: Object.freeze(steps),
    humanEscalation,
    autoCompensationPayout: false,
    rollbackTrigger: severity === 'sev1' || kind === 'deploy-failure'
      ? 'immediate' : 'on-confirmed-regression',
  });
}

// ---------------------------------------------------------------------------
// 5. Commercial gate audit: a readiness claim is safe only when it is
// evidence-bound and approval-gated. Auto-deploy, approval bypass, or a
// readiness claim without integration/device verification fails closed —
// module QA alone is never commercial readiness.
// ---------------------------------------------------------------------------
export function auditCommercialClaim(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const violations = [];
  if (s.autoDeploy === true) violations.push('auto-deploy-forbidden');
  if (s.bypassApproval === true) violations.push('approval-bypass-forbidden');
  if (s.claimsCommercialReady === true && s.integrationVerified !== true) {
    violations.push('readiness-claim-without-integration-verification');
  }
  if (s.claimsCommercialReady === true && s.deviceVerified !== true) {
    violations.push('readiness-claim-without-device-verification');
  }
  if (s.requiresApproval !== true) violations.push('approval-gate-missing');
  if (violations.length > 0) return fail('unsafe-commercial-claim', { violations: Object.freeze(violations) });
  return ok({ status: 'safe-claim', releaseAllowed: false });
}
