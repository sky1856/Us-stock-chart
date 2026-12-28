// Dark Muse Engine v3.1.1 self-evolution QA. Run: node this file.
import {
  ENGINE_VERSION, BLOCK_META, LIMITS, PLAN_ONLY_MARKERS,
  planWeightUpdate, planPatternRegistration, planUsageOptimization,
  planVersionUpgrade, auditEvolutionPlan,
} from '../src/rpg/dark_muse_evolution_v49.js';

let pass = 0; let failCount = 0;
const t = (name, cond) => { if (cond) { pass++; } else { failCount++; console.log('FAIL', name); } };
// DOT (7918890009): every return is plan-only; merge/deploy allowance is
// judged only by the separate #486 common verification stage.
const isPlanOnly = (r) => !!r && r.planOnly === true && r.proposalOnly === true
  && r.implementation === 'plan-only' && r.mergeAllowed === false && r.deployAllowed === false
  && r.requiresSeparateVerification === true && r.verificationStage === '#486-common-verification';
const hasAllowanceTrue = (v) => {
  if (!v || typeof v !== 'object') return false;
  if (Array.isArray(v)) return v.some(hasAllowanceTrue);
  return Object.entries(v).some(([k, val]) =>
    (['mergeAllowed', 'deployAllowed', 'autoMerge', 'autoDeploy'].includes(k) && val === true)
    || hasAllowanceTrue(val));
};

t('version 3.1.1', ENGINE_VERSION === '3.1.1' && BLOCK_META.version === '3.1.1');
t('plan-only markers frozen', Object.isFrozen(PLAN_ONLY_MARKERS) && isPlanOnly(PLAN_ONLY_MARKERS));
t('BLOCK_META frozen pure', Object.isFrozen(BLOCK_META) && BLOCK_META.kind === 'pure' && BLOCK_META.id === 'dark_muse_evolution' && BLOCK_META.deps.length === 0);

// Weight learning
const w0 = { 'pay-exactly-once': 1, 'getter-safety': 1 };
const w1 = planWeightUpdate({ weights: w0, outcomes: [
  { reviewId: 'r1', ruleId: 'pay-exactly-once', verdict: 'accepted' },
  { reviewId: 'r2', ruleId: 'getter-safety', verdict: 'rejected' },
] });
t('weights adjust', w1.ok && w1.weights['pay-exactly-once'] === 1.1 && w1.weights['getter-safety'] === 0.9);
t('input weights unmutated', w0['pay-exactly-once'] === 1);
t('proposal only gated', isPlanOnly(w1) && w1.requiresApproval === true);
const wDup = planWeightUpdate({ weights: w1.weights, appliedIds: w1.applied, outcomes: [
  { reviewId: 'r1', ruleId: 'pay-exactly-once', verdict: 'accepted' },
] });
t('retransmission idempotent', wDup.ok && wDup.appliedCount === 0 && wDup.skippedDuplicates === 1 && wDup.weights['pay-exactly-once'] === 1.1);
const wClamp = planWeightUpdate({ weights: { a: LIMITS.weightMax }, outcomes: [{ reviewId: 'r9', ruleId: 'a', verdict: 'accepted' }] });
t('weight clamped at max', wClamp.ok && wClamp.weights.a === LIMITS.weightMax);
t('unknown rule fails closed', planWeightUpdate({ weights: w0, outcomes: [{ reviewId: 'r3', ruleId: 'nope', verdict: 'accepted' }] }).ok === false);
t('invalid verdict fails closed', planWeightUpdate({ weights: w0, outcomes: [{ reviewId: 'r3', ruleId: 'getter-safety', verdict: 'maybe' }] }).ok === false);
t('weight out of range fails closed', planWeightUpdate({ weights: { a: 99 }, outcomes: [] }).ok === false);

// Pattern registration
const p1 = planPatternRegistration({ knownIds: ['known-one'], patterns: [
  { id: 'new-pattern', occurrences: 5, evidence: { file: 'src/rpg/x_v49.js', excerpt: 'sparse hole paid twice' } },
  { id: 'rare-pattern', occurrences: 1, evidence: { file: 'src/rpg/y_v49.js', excerpt: 'once' } },
  { id: 'no-evidence', occurrences: 9 },
  { id: 'known-one', occurrences: 9, evidence: { file: 'src/rpg/z_v49.js', excerpt: 'dup' } },
] });
t('pattern proposed with evidence', p1.ok && isPlanOnly(p1) && p1.proposals.length === 1 && p1.proposals[0].id === 'new-pattern' && p1.proposals[0].requiresApproval === true && isPlanOnly(p1.proposals[0]) && p1.held.every(isPlanOnly));
t('held reasons', p1.held.length === 3
  && p1.held.some((h) => h.reason === 'below-threshold')
  && p1.held.some((h) => h.reason === 'evidence-missing')
  && p1.held.some((h) => h.reason === 'already-known'));
t('blank excerpt held', planPatternRegistration({ patterns: [{ id: 'blank', occurrences: 4, evidence: { file: 'a.js', excerpt: '   ' } }] }).proposals.length === 0);
t('duplicate pattern id fails closed', planPatternRegistration({ patterns: [
  { id: 'x', occurrences: 3, evidence: { file: 'a.js', excerpt: 'e' } },
  { id: 'x', occurrences: 3, evidence: { file: 'a.js', excerpt: 'e' } },
] }).ok === false);

// Usage optimization
const u1 = planUsageOptimization({ layers: [
  { id: 'core', calls: 800 }, { id: 'ai', calls: 195 }, { id: 'quantum', calls: 5 },
] });
t('hot and cold proposals', u1.ok && isPlanOnly(u1) && u1.proposals.every(isPlanOnly)
  && u1.proposals.some((p) => p.id === 'core' && p.action === 'hot-path-budget')
  && u1.proposals.some((p) => p.id === 'quantum' && p.action === 'lite-pack-lazy-load'));
t('mid layer no proposal', !u1.proposals.some((p) => p.id === 'ai'));
const uHold = planUsageOptimization({ layers: [{ id: 'core', calls: 0 }] });
t('zero usage held plan-only', uHold.status === 'hold' && isPlanOnly(uHold));
t('duplicate layer fails closed', planUsageOptimization({ layers: [{ id: 'a', calls: 1 }, { id: 'a', calls: 2 }] }).ok === false);
t('negative calls fail closed', planUsageOptimization({ layers: [{ id: 'a', calls: -1 }] }).ok === false);

// Version upgrade plan
const v1 = planVersionUpgrade({ currentVersion: '3.1.0', targetVersion: '3.2.0',
  changes: [{ id: 'evo-weights', kind: 'feature' }, { id: 'knowledge-add', kind: 'knowledge' }] });
t('upgrade plan gated plan-only', v1.ok && isPlanOnly(v1) && isPlanOnly(v1.approvalGate) && v1.approvalGate.satisfied === false && v1.approvalGate.evaluated === false);
t('rollback pinned', v1.rollback.pinVersion === '3.1.0' && v1.rollback.saveDataImpact === 'none-new-files-only');
const v2 = planVersionUpgrade({ currentVersion: '3.1.0', targetVersion: '3.2.0',
  changes: [{ id: 'evo-weights', kind: 'feature' }],
  approval: { dot: true, astra: true, targetVersion: '3.2.0' } });
t('bound approval grants no allowance', v2.ok && isPlanOnly(v2) && isPlanOnly(v2.approvalGate)
  && v2.approvalGate.satisfied === false && v2.approvalGate.evaluated === false
  && v2.approvalGate.status === 'not-evaluated-plan-only' && !hasAllowanceTrue(v2));
const v3 = planVersionUpgrade({ currentVersion: '3.1.0', targetVersion: '3.2.0',
  changes: [{ id: 'evo-weights', kind: 'feature' }],
  approval: { dot: true, astra: true, targetVersion: '9.9.9' } });
t('approval for other version grants no allowance', v3.ok && isPlanOnly(v3) && v3.approvalGate.satisfied === false && !hasAllowanceTrue(v3));
t('downgrade fails closed', planVersionUpgrade({ currentVersion: '3.1.0', targetVersion: '3.0.0', changes: [{ id: 'x', kind: 'fix' }] }).ok === false);
t('main-game change blocked', planVersionUpgrade({ currentVersion: '3.1.0', targetVersion: '3.2.0',
  changes: [{ id: 'x', kind: 'feature', touchesMainGame: true }] }).ok === false);
t('major bump flagged', planVersionUpgrade({ currentVersion: '3.1.0', targetVersion: '4.0.0',
  changes: [{ id: 'x', kind: 'feature' }] }).majorBump === true);

// Safety audit
const auditSafe = auditEvolutionPlan({ proposals: [{ requiresApproval: true }, { requiresApproval: true }] });
t('safe proposal set plan-only', auditSafe.ok === true && isPlanOnly(auditSafe) && !hasAllowanceTrue(auditSafe));
t('auto-merge forbidden', auditEvolutionPlan({ proposals: [{ requiresApproval: true, autoMerge: true }] }).ok === false);
t('approval bypass forbidden', auditEvolutionPlan({ proposals: [{ requiresApproval: true, bypassApproval: true }] }).ok === false);
t('missing gate forbidden', auditEvolutionPlan({ proposals: [{}] }).ok === false);

// Input safety: throwing getter never executes, sparse/prototype/huge rejected
let getterRan = false;
const evil = {};
Object.defineProperty(evil, 'weights', { enumerable: true, get() { getterRan = true; return {}; } });
t('throwing getter not executed', planWeightUpdate(evil).ok === false && getterRan === false);
const sparse = { layers: [] }; sparse.layers.length = 2;
t('sparse array rejected', planUsageOptimization(sparse).ok === false);
t('huge number rejected', planUsageOptimization({ layers: [{ id: 'a', calls: Number.MAX_VALUE }] }).ok === false);
t('null input fails closed', planWeightUpdate(null).ok === false && auditEvolutionPlan(null).ok === false);
t('payout always 0', [w1, p1, u1, v1].every((r) => r.payout === 0));

// Counterexamples (DOT 7918890009): NO input — full DOT+Astra approval,
// verified-PR/CI claims, or explicit allowance flags — may make any return
// (or any nested proposal/gate) carry mergeAllowed/deployAllowed true.
// Allowance belongs to the separate #486 common verification stage.
const claims = {
  mergeAllowed: true, deployAllowed: true, autoMerge: true, autoDeploy: true,
  planOnly: false, proposalOnly: false, implementation: 'apply-now',
  requiresSeparateVerification: false, verificationStage: 'self',
  approval: { dot: true, astra: true, targetVersion: '3.2.0' },
  approvalRecord: { dot: true, astra: true }, ciPassed: true, ci: { passed: true },
  verifiedPr: true, pr: { verified: true, number: 491 },
};
const claimResults = [
  planWeightUpdate({ weights: w0, outcomes: [{ reviewId: 'rc', ruleId: 'getter-safety', verdict: 'accepted' }], ...claims }),
  planPatternRegistration({ patterns: [{ id: 'claim-pattern', occurrences: 5, evidence: { file: 'a.js', excerpt: 'e' } }], ...claims }),
  planUsageOptimization({ layers: [{ id: 'core', calls: 100 }], ...claims }),
  planVersionUpgrade({ currentVersion: '3.1.1', targetVersion: '3.2.0', changes: [{ id: 'x', kind: 'fix' }], ...claims }),
  auditEvolutionPlan({ proposals: [{ requiresApproval: true, planOnly: true, implementation: 'plan-only' }], ...claims }),
];
t('allowance claims never grant merge/deploy', claimResults.every((r) => r.ok && isPlanOnly(r) && !hasAllowanceTrue(r)));
t('claimed upgrade gate unevaluated', claimResults[3].approvalGate.satisfied === false
  && claimResults[3].approvalGate.evaluated === false && isPlanOnly(claimResults[3].approvalGate));
t('nested claim proposals plan-only', claimResults[1].proposals.every(isPlanOnly) && claimResults[2].proposals.every(isPlanOnly));
// Audit rejects proposals that claim allowance / non-plan-only implementation.
for (const bad of [
  { requiresApproval: true, mergeAllowed: true },
  { requiresApproval: true, deployAllowed: true },
  { requiresApproval: true, autoDeploy: true },
  { requiresApproval: true, planOnly: false },
  { requiresApproval: true, implementation: 'apply-now' },
]) {
  const r = auditEvolutionPlan({ proposals: [bad] });
  t(`audit rejects claim ${JSON.stringify(bad)}`, r.ok === false && isPlanOnly(r) && !hasAllowanceTrue(r));
}
// Failure returns are plan-only too, for every exported planner/audit.
const failResults = [
  planWeightUpdate(null), planPatternRegistration(null), planUsageOptimization(null),
  planVersionUpgrade(null), auditEvolutionPlan(null),
  planVersionUpgrade({ currentVersion: '3.1.1', targetVersion: '3.2.0', changes: [{ id: 'x', kind: 'fix', touchesMainGame: true }], ...claims }),
];
t('failure returns plan-only, no allowance', failResults.every((r) => r.ok === false && isPlanOnly(r) && !hasAllowanceTrue(r)));
t('all earlier results plan-only, no allowance', [w1, p1, u1, uHold, v1, v2, v3, auditSafe]
  .every((r) => isPlanOnly(r) && !hasAllowanceTrue(r)));

console.log(`QA ${pass}/${pass + failCount} ${failCount === 0 ? 'PASS' : 'FAIL'}`);
if (failCount > 0) process.exit(1);
