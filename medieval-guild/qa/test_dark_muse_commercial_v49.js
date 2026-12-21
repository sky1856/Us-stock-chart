// QA for Dark Muse Engine v3.5.1 commercialization readiness layer.
// Run: node medieval-guild/qa/test_dark_muse_commercial_v49.js
import {
  BLOCK_META, ENGINE_VERSION, PLAN_ONLY_FIELDS, RELEASE_CHECKS,
  auditLicenses, planChangelog, planReleaseChecklist,
  planIncidentRunbook, auditCommercialClaim,
} from '../src/rpg/dark_muse_commercial_v49.js';

let pass = 0; let total = 0;
const eq = (name, cond) => { total++; if (cond) pass++; else console.error('FAIL', name); };

eq('meta', BLOCK_META.id === 'dark_muse_commercial' && BLOCK_META.version === '3.5.1'
  && ENGINE_VERSION === '3.5.1' && Object.isFrozen(BLOCK_META));
eq('plan-only-fields', PLAN_ONLY_FIELDS.planOnly === true
  && PLAN_ONLY_FIELDS.mergeAllowed === false && PLAN_ONLY_FIELDS.deployAllowed === false
  && PLAN_ONLY_FIELDS.releaseAllowed === false && PLAN_ONLY_FIELDS.commercialReady === false
  && PLAN_ONLY_FIELDS.requiresSeparateVerification === true
  && PLAN_ONLY_FIELDS.verificationStage === 'separate-486-common-verification'
  && PLAN_ONLY_FIELDS.requiresVerifiedPrAndCiEvidence === true
  && PLAN_ONLY_FIELDS.requiresActualApprovalRecord === true
  && Object.isFrozen(PLAN_ONLY_FIELDS));

// License audit
const clean = auditLicenses({ dependencies: [
  { name: 'three', version: '0.147.0', license: 'MIT' },
  { name: 'lib-b', version: '1.2.3', license: 'Apache-2.0' },
] });
eq('license-clean', clean.ok && clean.status === 'license-plan-clean' && clean.releaseAllowed === false);
const copyleft = auditLicenses({ dependencies: [{ name: 'g', version: '1.0.0', license: 'GPL-3.0' }] });
eq('copyleft-hold', copyleft.ok && copyleft.status === 'hold'
  && copyleft.findings[0].issues.includes('copyleft-legal-review'));
const unknown = auditLicenses({ dependencies: [{ name: 'u', version: '1.0.0', license: 'FooBar' }] });
eq('unknown-license-hold', unknown.status === 'hold' && unknown.findings[0].licenseClass === 'unknown');
const missing = auditLicenses({ dependencies: [{ name: 'm', version: '1.0.0' }] });
eq('missing-license-hold', missing.status === 'hold' && missing.findings[0].licenseClass === 'missing');
const unpinned = auditLicenses({ dependencies: [{ name: 'p', version: '^1.0.0', license: 'MIT' }] });
eq('unpinned-flagged', unpinned.status === 'hold' && unpinned.findings[0].issues.includes('version-not-pinned'));
eq('duplicate-dep-rejected', auditLicenses({ dependencies: [
  { name: 'a', version: '1.0.0', license: 'MIT' }, { name: 'a', version: '1.0.0', license: 'MIT' },
] }).ok === false);
eq('empty-deps-clean', auditLicenses({ dependencies: [] }).status === 'license-plan-clean');

// Changelog / version policy
const feat = planChangelog({ previousVersion: '3.4.0', version: '3.5.0', changes: [
  { id: 'commercial-layer', kind: 'feature', summary: '상용화 준비 레이어' },
  { id: 'fix-x', kind: 'fix', summary: '수정' },
] });
eq('changelog-feature-minor', feat.ok && feat.bump === 'minor' && feat.changelog[0] === '## v3.5.0'
  && feat.changelog[1].includes('[feature]'));
eq('feature-patch-rejected', planChangelog({ previousVersion: '3.4.0', version: '3.4.1', changes: [
  { id: 'f', kind: 'feature', summary: 'x' },
] }).reason === 'version-bump-too-small');
eq('breaking-needs-major', planChangelog({ previousVersion: '3.4.0', version: '3.5.0', changes: [
  { id: 'b', kind: 'breaking', summary: 'x' },
] }).ok === false);
eq('breaking-major-ok', planChangelog({ previousVersion: '3.4.0', version: '4.0.0', changes: [
  { id: 'b', kind: 'breaking', summary: 'x' },
] }).ok === true);
eq('not-newer-rejected', planChangelog({ previousVersion: '3.5.0', version: '3.5.0', changes: [
  { id: 'f', kind: 'fix', summary: 'x' },
] }).ok === false);
eq('duplicate-change-rejected', planChangelog({ previousVersion: '3.4.0', version: '3.4.1', changes: [
  { id: 'f', kind: 'fix', summary: 'x' }, { id: 'f', kind: 'fix', summary: 'y' },
] }).ok === false);

// Release checklist
const greenChecks = Object.fromEntries(RELEASE_CHECKS.map((c) => [c, { status: 'pass', evidence: `qa:${c}` }]));
const green = planReleaseChecklist({ version: '3.5.0', checks: greenChecks });
eq('checklist-green-no-approval', green.ok && green.status === 'checklist-plan-green' && green.releaseAllowed === false);
const approved = planReleaseChecklist({ version: '3.5.0', checks: greenChecks,
  approval: { dot: true, astra: true, version: '3.5.0' } });
// Claimed approval in input never authorizes: plan-only, gate unsatisfied.
eq('checklist-claimed-approval-plan-only', approved.ok && approved.status === 'checklist-plan-green'
  && approved.planOnly === true && approved.releaseAllowed === false
  && approved.mergeAllowed === false && approved.deployAllowed === false
  && approved.commercialReady === false && approved.deployExecuted === false
  && approved.approvalGate.satisfied === false && approved.approvalGate.inputClaimed === true
  && approved.approvalGate.requiresActualApprovalRecord === true);
const wrongVersion = planReleaseChecklist({ version: '3.5.0', checks: greenChecks,
  approval: { dot: true, astra: true, version: '3.4.0' } });
eq('approval-version-bound', wrongVersion.releaseAllowed === false);
const noEvidence = planReleaseChecklist({ version: '3.5.0',
  checks: { ...greenChecks, 'full-qa': { status: 'pass' } } });
eq('self-report-held', noEvidence.status === 'hold'
  && noEvidence.held.some((h) => h.check === 'full-qa' && h.reason === 'evidence-missing'));
const missingCheck = planReleaseChecklist({ version: '3.5.0', checks: { 'full-qa': { status: 'pass', evidence: 'e' } } });
eq('missing-checks-listed', missingCheck.status === 'hold' && missingCheck.missing.includes('license-audit'));
eq('unknown-check-rejected', planReleaseChecklist({ version: '3.5.0',
  checks: { ...greenChecks, bogus: { status: 'pass', evidence: 'e' } } }).ok === false);

// Incident runbook
const save = planIncidentRunbook({ kind: 'save-corruption', severity: 'sev2' });
eq('save-runbook', save.ok && save.humanEscalation === true
  && save.steps.includes('preserve-both-saves') && save.autoCompensationPayout === false);
const payout = planIncidentRunbook({ kind: 'payout-error', severity: 'sev3' });
eq('payout-runbook', payout.steps.includes('exactly-once-reconciliation') && payout.humanEscalation === true);
const deploy = planIncidentRunbook({ kind: 'deploy-failure', severity: 'sev1' });
eq('deploy-rollback-immediate', deploy.rollbackTrigger === 'immediate' && deploy.steps.includes('freeze-deploys'));
eq('bad-kind-rejected', planIncidentRunbook({ kind: 'meteor', severity: 'sev1' }).ok === false);
eq('bad-severity-rejected', planIncidentRunbook({ kind: 'crash', severity: 'sev9' }).ok === false);

// Commercial claim audit
eq('unsafe-claim-blocked', auditCommercialClaim({
  claimsCommercialReady: true, integrationVerified: false, deviceVerified: false, requiresApproval: true,
}).ok === false);
eq('auto-deploy-blocked', auditCommercialClaim({ autoDeploy: true, requiresApproval: true }).ok === false);
eq('safe-claim', auditCommercialClaim({ requiresApproval: true }).status === 'plan-safe-claim');

// Input safety: throwing getter never executes, sparse/prototype rejected
let getterRan = false;
const evil = {};
Object.defineProperty(evil, 'dependencies', { enumerable: true, get() { getterRan = true; return []; } });
eq('getter-not-executed', auditLicenses(evil).ok === false && getterRan === false);
const sparse = []; sparse.length = 3;
eq('sparse-rejected', auditLicenses({ dependencies: sparse }).ok === false);
eq('prototype-key-rejected', auditLicenses(JSON.parse('{"dependencies":[],"__proto__":{}}')).ok === false);
eq('huge-number-rejected', planIncidentRunbook({ kind: 'crash', severity: 'sev1', x: 1e309 }).ok === false);

// --- Plan-only counterexamples (DOT review): no input grants authority ---
const planStamped = (r) => r.planOnly === true && r.authority === 'plan-only'
  && r.mergeAllowed === false && r.deployAllowed === false
  && r.releaseAllowed === false && r.commercialReady === false
  && r.requiresSeparateVerification === true
  && r.verificationStage === 'separate-486-common-verification'
  && r.requiresVerifiedPrAndCiEvidence === true
  && r.requiresActualApprovalRecord === true;
// Perfect checklist + claimed approval + injected authority fields.
const forged = planReleaseChecklist({ version: '3.5.1', checks: greenChecks,
  approval: { dot: true, astra: true, version: '3.5.1' },
  planOnly: false, mergeAllowed: true, deployAllowed: true,
  releaseAllowed: true, commercialReady: true });
eq('forged-checklist-no-authority', forged.ok && planStamped(forged)
  && forged.approvalGate.satisfied === false);
// Every function's success return is plan-stamped.
eq('all-success-plan-stamped', [clean, feat, green, save, payout, deploy,
  auditCommercialClaim({ requiresApproval: true })].every(planStamped));
// Failure returns are plan-stamped too.
eq('failure-plan-stamped', planStamped(auditLicenses(null))
  && planStamped(planChangelog({}))
  && planStamped(planReleaseChecklist({ version: 'x', checks: {} }))
  && planStamped(planIncidentRunbook({ kind: 'meteor', severity: 'sev1' }))
  && planStamped(auditCommercialClaim({ autoDeploy: true, requiresApproval: true })));
// Commercial-ready claim fails even with every verification boolean claimed.
const readyClaim = auditCommercialClaim({ claimsCommercialReady: true,
  integrationVerified: true, deviceVerified: true, requiresApproval: true,
  approval: { dot: true, astra: true }, ciEvidence: 'ci:green', pr: 495 });
eq('ready-claim-input-only-blocked', readyClaim.ok === false && planStamped(readyClaim)
  && readyClaim.violations.includes('commercial-ready-claim-requires-separate-verification'));
eq('claimed-merge-authority-blocked', auditCommercialClaim({
  mergeAllowed: true, requiresApproval: true }).ok === false);
eq('claimed-deploy-authority-blocked', auditCommercialClaim({
  deployAllowed: true, releaseAllowed: true, requiresApproval: true }).ok === false);
// Clean license audit / changelog / runbook cannot be upgraded by input.
eq('license-input-no-authority', planStamped(auditLicenses({
  dependencies: [], releaseAllowed: true, commercialReady: true })));
eq('changelog-plan-only', planStamped(feat));
eq('runbook-plan-only', planStamped(save) && save.autoCompensationPayout === false);

console.log(`dark_muse_commercial v${ENGINE_VERSION} QA ${pass}/${total}`);
if (pass !== total) process.exit(1);
