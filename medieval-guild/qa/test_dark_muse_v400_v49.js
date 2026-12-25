// QA for Dark Muse Engine v4.0.7 unified completion layer.
import assert from 'node:assert/strict';
import {
  ENGINE_VERSION, BLOCK_META, LAYER_MANIFEST, ASTRA_REVIEW_ITEMS,
  COMMON_VERIFICATION_CONTRACT, validateManifest, planActivation, checkAstraItems, verifyApprovalTrust,
  planRunLock, planBridge, evaluateFinalApproval, planMergeOrder, guardCommercialClaim, auditEngine,
  COMMON_VERIFICATION_ADAPTER, evaluateViaCommonVerification, evaluateFinalViaCommonVerification,
  convertToCommonVerificationRecords,
} from '../src/rpg/dark_muse_v400_v49.js';

let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log(`ok ${pass} - ${name}`); };
const SHA = 'a'.repeat(40);

t('version + BLOCK_META frozen', () => {
  assert.equal(ENGINE_VERSION, '4.0.7');
  assert.equal(BLOCK_META.id, 'dark_muse_v400');
  assert.equal(Object.isFrozen(BLOCK_META), true);
});
t('manifest v0.3~v4.0 validates, deps-first init', () => {
  const r = validateManifest();
  assert.equal(r.ok, true);
  assert.ok(r.layerCount >= 38);
  const idx = (id) => r.initOrder.indexOf(id);
  assert.ok(idx('common_module_core') < idx('block_assembly_engine'));
  assert.ok(idx('dark_muse_autoreview') < idx('dark_muse_intelligence'));
  assert.ok(idx('dark_muse_knowledge') < idx('dark_muse_evolution'));
});
t('shutdown is exact reverse of init (Astra 3)', () => {
  const r = validateManifest();
  assert.deepEqual(r.shutdownOrder, [...r.initOrder].reverse());
  const idx = (id) => r.shutdownOrder.indexOf(id);
  assert.ok(idx('dark_muse_evolution') < idx('dark_muse_knowledge'));
});
t('duplicate id / unknown dep / cycle / raw version rejected', () => {
  const base = { id: 'a', version: '1.0.0', kind: 'pure', deps: [] };
  assert.equal(validateManifest([base, base]).ok, false);
  assert.equal(validateManifest([{ ...base, deps: ['ghost'] }]).ok, false);
  assert.equal(validateManifest([
    { ...base, deps: ['b'] }, { id: 'b', version: '1.0.0', kind: 'pure', deps: ['a'] },
  ]).ok, false);
  assert.equal(validateManifest([{ ...base, version: 49 }]).ok, false);
});
t('activation auto-includes deps, reverse shutdown', () => {
  const r = planActivation({ enabled: ['dark_muse_evolution'] });
  assert.equal(r.ok, true);
  assert.ok(r.autoIncluded.includes('dark_muse_knowledge'));
  assert.ok(r.autoIncluded.includes('dark_muse_autoreview'));
  assert.deepEqual(r.shutdownOrder, [...r.initOrder].reverse());
  assert.equal(planActivation({ enabled: ['nope'] }).ok, false);
  assert.equal(planActivation({ enabled: [] }).ok, false);
});
t('astra items hold without evidence, addressed with refs', () => {
  assert.equal(ASTRA_REVIEW_ITEMS.length, 3);
  const hold = checkAstraItems({ evidence: [] });
  assert.equal(hold.allAddressed, false);
  assert.ok(hold.items.every((i) => i.status === 'hold'));
  const evidence = ASTRA_REVIEW_ITEMS.flatMap((item) =>
    item.requires.map((requirement) => ({ itemId: item.id, requirement, ref: `pr-${item.pr}` })));
  const done = checkAstraItems({ evidence });
  assert.equal(done.allAddressed, true);
  assert.equal(done.finalApproval, false);
  assert.equal(checkAstraItems({ evidence: [{ itemId: 'x', requirement: 'y', ref: '  ' }] }).ok, false);
});
t('self-declared approval not trusted (Astra 1)', () => {
  const r = verifyApprovalTrust({ approvers: ['DOT', 'ASTRA'] });
  assert.equal(r.ok, false);
  assert.equal(r.selfDeclaredOnly, true);
  assert.equal(verifyApprovalTrust({ approvers: ['DOT'] }).ok, false);
});
const GOOD = {
  approvers: ['DOT', 'ASTRA-GPT'], githubReviewRef: 'pr1-comment-1',
  testEvidence: { commit: SHA, testId: 'qa-v400', passed: true },
};
const APPROVALS = [
  { reviewer: 'DOT', decision: 'approve', commentId: 101, commit: SHA },
  { reviewer: 'ASTRA-GPT', decision: 'approve', commentId: 102, commit: SHA },
];
const TESTREC = { kind: 'test', testId: 'qa-v400', commit: SHA, status: 'pass', passedCount: 20, totalCount: 20, commentId: 103 };
const COMMON_OK = {
  MODULE_ID: 'dark_muse_verification', MODULE_VERSION: '4.1.3',
  evaluateCommonVerification: () => Object.freeze({ ok: true, consistent: true, finalPass: false, mergeAllowed: false, reasons: Object.freeze([]), contract: 'dark-muse-common-verification', contractVersion: '4.1.3' }),
  evaluateFinalApproval: (input, deps) => Object.freeze({ ok: true, consistent: true, finalPass: typeof deps.fetchVerifiedRecords === 'function' && typeof deps.fetchVerificationPlan === 'function', mergeAllowed: typeof deps.fetchVerifiedRecords === 'function' && typeof deps.fetchVerificationPlan === 'function', reasons: Object.freeze([]), contract: 'dark-muse-common-verification', contractVersion: '4.1.3' }),
};
const PLAN = () => ({ requiredTests: [{ testId: 'qa-v400', scope: 'module' }], reviewerAccounts: { DOT: 111, ASTRA: 222 } });
const DEPS = { verification: COMMON_OK, fetchVerificationPlan: PLAN, fetchVerifiedRecords: () => [...APPROVALS, TESTREC] };
const FULL_DEPS = { verification: COMMON_OK, fetchVerificationPlan: PLAN, fetchVerifiedRecords: () => [...APPROVALS, TESTREC,
  { kind: 'verification', scope: 'integration', status: 'verified', commit: SHA, commentId: 104 },
  { kind: 'verification', scope: 'device', status: 'verified', commit: SHA, commentId: 105 }] };
t('fake approvers/evidence in input never trusted (Astra v4)', () => {
  assert.equal(verifyApprovalTrust(GOOD).trusted, false);
  assert.equal(verifyApprovalTrust(GOOD).consistent, true);
  assert.equal(evaluateFinalApproval(GOOD).trusted, false);
  assert.equal(evaluateFinalApproval({ ...GOOD, approvers: ['fake-dot', 'fake-astra'] }, DEPS).trusted, false);
  assert.equal(evaluateFinalApproval(GOOD, { fetchVerifiedRecords: () => [] }).trusted, false);
  assert.equal(evaluateFinalApproval(GOOD, { fetchVerifiedRecords: () => [
    { reviewer: 'DOT', decision: 'approve', commentId: 1, commit: SHA },
    { reviewer: 'ASTRA', decision: 'approve', commentId: 1, commit: SHA }] }).trusted, false);
  assert.equal(evaluateFinalApproval(GOOD, { fetchVerifiedRecords: () => [
    ...DEPS.fetchVerifiedRecords(),
    { reviewer: 'ASTRA', decision: 'revoke', commentId: 103, commit: SHA }] }).trusted, false);
  assert.equal(evaluateFinalApproval(GOOD, { fetchVerifiedRecords: async () => [] }).trusted, false);
});
t('manifest latest reviewed versions', () => {
  const v = Object.fromEntries(LAYER_MANIFEST.map((e) => [e.id, e.version]));
  assert.equal(v.dark_muse_standalone_runner, '2.9.4');
  assert.equal(v.dark_muse_knowledge, '3.0.8');
  assert.equal(v.dark_muse_unified, '1.8.1');
});
t('approval consistency needs review ref + full SHA test evidence', () => {
  const good = GOOD;
  assert.equal(verifyApprovalTrust({ ...good, testEvidence: { ...good.testEvidence, commit: 'abc123' } }).ok, false);
  assert.equal(verifyApprovalTrust({ ...good, testEvidence: { ...good.testEvidence, passed: false } }).ok, false);
});
t('run lock outside output dir, release after publish (Astra 2)', () => {
  const r = planRunLock({ outDir: 'out/run1', lockPath: 'locks/run1.lock', holderId: 'choco' });
  assert.equal(r.ok, true);
  assert.equal(r.releaseAfterPublish, true);
  assert.equal(planRunLock({ outDir: 'out/run1', lockPath: 'out/run1/lock', holderId: 'x' }).ok, false);
  assert.equal(planRunLock({ outDir: 'out/run1', lockPath: 'out/run1', holderId: 'x' }).ok, false);
});
t('bridge points known only, unverified flagged', () => {
  const r = planBridge({});
  assert.equal(r.ok, true);
  assert.equal(r.verified, false);
  assert.equal(planBridge({ points: ['nope'] }).ok, false);
});
t('merge blocked without trusted approval + bridge check', () => {
  const no = planMergeOrder({});
  assert.equal(no.mergeAllowed, false);
  assert.equal(no.layerOrder[0], 'common_module_core');
  const BRIDGE_DEPS = { verification: COMMON_OK, fetchVerificationPlan: PLAN, fetchVerifiedRecords: () => [...APPROVALS, TESTREC,
    { kind: 'verification', scope: 'bridge', status: 'verified', commit: SHA, commentId: 109 }] };
  const yes = planMergeOrder({ bridgeChecked: true, approval: GOOD }, BRIDGE_DEPS);
  assert.equal(yes.mergeAllowed, true);
  assert.equal(planMergeOrder({ bridgeChecked: true, approval: GOOD }, DEPS).mergeAllowed, false); // flag alone, no bridge record
  assert.equal(planMergeOrder({ bridgeChecked: true, approval: GOOD }).mergeAllowed, false);
  assert.equal(planMergeOrder({ bridgeChecked: false, approval: GOOD }, DEPS).mergeAllowed, false);
});
t('commercial claim blocked while unverified', () => {
  const r = guardCommercialClaim({});
  assert.equal(r.claimAllowed, false);
  assert.deepEqual(r.missing, ['integration', 'device', 'joint-approval']);
  assert.equal(guardCommercialClaim({
    integrationVerified: true, deviceVerified: true, approvalTrusted: true, approval: GOOD,
  }).claimAllowed, false);
  assert.equal(guardCommercialClaim({
    integrationVerified: true, deviceVerified: true, approval: GOOD,
  }, DEPS).claimAllowed, false); // input flags + approval, no verification records
  assert.equal(guardCommercialClaim({ approval: GOOD }, FULL_DEPS).claimAllowed, true);
});
t('audit summary never allows merge by itself', () => {
  const r = auditEngine({});
  assert.equal(r.ok, true);
  assert.equal(r.version, '4.0.7');
  assert.equal(r.mergeAllowed, false);
  assert.equal(r.commercialClaimAllowed, false);
});
t('getter not executed, sparse/prototype rejected', () => {
  let ran = false;
  const evil = {};
  Object.defineProperty(evil, 'enabled', { enumerable: true, get() { ran = true; return []; } });
  assert.equal(planActivation(evil).ok, false);
  assert.equal(ran, false);
  const sparse = []; sparse.length = 2;
  assert.equal(planActivation({ enabled: sparse }).ok, false);
  assert.equal(validateManifest(JSON.parse('[{"id":"a","version":"1.0.0","kind":"pure","deps":[],"__proto__":{}}]')).ok, false);
});
t('determinism: same input same order', () => {
  assert.deepEqual(planActivation({ enabled: ['dark_muse_v400'] }).initOrder,
    planActivation({ enabled: ['dark_muse_v400'] }).initOrder);
  assert.equal(LAYER_MANIFEST.length, validateManifest().layerCount);
});

t('combined DOT+ASTRA name cannot satisfy joint approval (Astra)', () => {
  assert.equal(verifyApprovalTrust({ ...GOOD, approvers: ['DOT+ASTRA'] }).ok, false);
  assert.equal(evaluateFinalApproval(GOOD, { fetchVerifiedRecords: () => [
    { reviewer: 'DOT+ASTRA', decision: 'approve', commentId: 201, commit: SHA }, TESTREC] }).trusted, false);
  assert.equal(evaluateFinalApproval(GOOD, { fetchVerifiedRecords: () => [
    { reviewer: 'DOT / ASTRA-GPT', decision: 'approve', commentId: 201, commit: SHA }, TESTREC] }).trusted, false);
});
t('no real test record = no merge; partial counts blocked (Astra)', () => {
  assert.equal(evaluateFinalApproval(GOOD, { fetchVerifiedRecords: () => APPROVALS }).trusted, false);
  assert.equal(planMergeOrder({ bridgeChecked: true, approval: GOOD },
    { fetchVerifiedRecords: () => APPROVALS }).mergeAllowed, false);
  assert.equal(evaluateFinalApproval(GOOD, { fetchVerifiedRecords: () => [...APPROVALS,
    { ...TESTREC, passedCount: 1, totalCount: 2 }] }).trusted, false);
  assert.equal(evaluateFinalApproval(GOOD, { fetchVerifiedRecords: () => [...APPROVALS, TESTREC,
    { ...TESTREC, status: 'fail', passedCount: 19, commentId: 106 }] }).trusted, false);
});
t('changes-requested after approval blocks until re-approval (Astra)', () => {
  assert.equal(evaluateFinalApproval(GOOD, { fetchVerifiedRecords: () => [...APPROVALS, TESTREC,
    { reviewer: 'DOT', decision: 'changes-requested', commentId: 107, commit: SHA }] }).trusted, false);
  assert.equal(evaluateFinalApproval(GOOD, { fetchVerifiedRecords: () => [...APPROVALS, TESTREC,
    { reviewer: 'DOT', decision: 'changes-requested', commentId: 107, commit: SHA },
    { reviewer: 'DOT', decision: 'approve', commentId: 108, commit: SHA }], verification: COMMON_OK, fetchVerificationPlan: PLAN }).trusted, true);
});
t('integration/device need real records, not input flags (Astra)', () => {
  const r = guardCommercialClaim({ integrationVerified: true, deviceVerified: true, approval: GOOD }, DEPS);
  assert.equal(r.claimAllowed, false);
  assert.deepEqual(r.missing, ['integration', 'device']);
  assert.equal(COMMON_VERIFICATION_CONTRACT.inputStatusFlagsTrusted, false);
  assert.equal(COMMON_VERIFICATION_CONTRACT.separateRecordPerReviewer, true);
});

t('record order does not change verdict: latest by commentId (Astra)', () => {
  const rejectFirst = [{ reviewer: 'DOT', decision: 'reject', commentId: 300, commit: SHA }, ...APPROVALS, TESTREC];
  assert.equal(evaluateFinalApproval(GOOD, { fetchVerifiedRecords: () => rejectFirst }).trusted, false);
  const failFirst = [{ ...TESTREC, status: 'fail', passedCount: 19, commentId: 301 }, ...APPROVALS, TESTREC];
  assert.equal(evaluateFinalApproval(GOOD, { fetchVerifiedRecords: () => failFirst }).trusted, false);
  const deviceFailFirst = [{ kind: 'verification', scope: 'device', status: 'fail', commit: SHA, commentId: 302 },
    ...FULL_DEPS.fetchVerifiedRecords()];
  assert.equal(guardCommercialClaim({ approval: GOOD }, { fetchVerifiedRecords: () => deviceFailFirst }).claimAllowed, false);
  const shuffled = [TESTREC, APPROVALS[1], APPROVALS[0]];
  assert.equal(evaluateFinalApproval(GOOD, { verification: COMMON_OK, fetchVerificationPlan: PLAN, fetchVerifiedRecords: () => shuffled }).trusted, true);
});
t('bridge needs real verification record, latest wins (Astra)', () => {
  const bridgeFailFirst = [{ kind: 'verification', scope: 'bridge', status: 'fail', commit: SHA, commentId: 303 },
    ...APPROVALS, TESTREC,
    { kind: 'verification', scope: 'bridge', status: 'verified', commit: SHA, commentId: 110 }];
  assert.equal(planMergeOrder({ approval: GOOD }, { fetchVerifiedRecords: () => bridgeFailFirst }).mergeAllowed, false);
});
t('common verification v4.1.3 adapter: same data same verdict (Astra item 3)', () => {
  const refCommon = {
    MODULE_ID: 'dark_muse_verification', MODULE_VERSION: '4.1.3',
    evaluateCommonVerification: (input) => Object.freeze({
      ok: true, consistent: input.records.length >= 5, finalPass: false, mergeAllowed: false,
      reasons: Object.freeze(input.records.length >= 5 ? [] : ['missing-records']),
      contract: 'dark-muse-common-verification', contractVersion: '4.1.3',
    }),
    evaluateFinalApproval: (input, deps) => Object.freeze({
      ok: true, consistent: true, finalPass: typeof deps.fetchVerifiedRecords === 'function',
      mergeAllowed: typeof deps.fetchVerifiedRecords === 'function',
      reasons: Object.freeze([]), contract: 'dark-muse-common-verification', contractVersion: '4.1.3',
    }),
  };
  const sharedData = { pr: 496, commit: SHA, records: [1, 2, 3, 4, 5] };
  const viaAdapter = evaluateViaCommonVerification(sharedData, { verification: refCommon });
  const directVerdict = refCommon.evaluateCommonVerification(sharedData);
  assert.equal(COMMON_VERIFICATION_ADAPTER.contractVersion, '4.1.3');
  assert.equal(viaAdapter.consistent, directVerdict.consistent);
  assert.equal(viaAdapter.finalPass, false);
  assert.equal(evaluateViaCommonVerification(sharedData, {}).ok, false);
  assert.equal(evaluateViaCommonVerification(sharedData,
    Object.defineProperty({}, 'verification', { get() { throw new Error('getter'); } })).ok, false);
  assert.equal(evaluateFinalViaCommonVerification(sharedData, { verification: refCommon }).finalPass, false);
  assert.equal(evaluateFinalViaCommonVerification(sharedData,
    { verification: refCommon, fetchVerifiedRecords: () => [] }).finalPass, true);
  const m = validateManifest();
  assert.ok(m.initOrder.indexOf('dark_muse_verification') < m.initOrder.indexOf('dark_muse_v400'));
});

t('contradictory common verdict + version mismatch rejected (Astra item 2)', () => {
  const contradictory = { ...COMMON_OK, evaluateFinalApproval: () => Object.freeze({
    ok: false, consistent: false, finalPass: true, mergeAllowed: true,
    reasons: Object.freeze([]), contract: 'dark-muse-common-verification', contractVersion: '4.1.3' }) };
  assert.equal(evaluateFinalViaCommonVerification({ commit: SHA },
    { verification: contradictory, fetchVerifiedRecords: () => [] }).finalPass, false);
  assert.equal(evaluateViaCommonVerification({ commit: SHA },
    { verification: { ...COMMON_OK, MODULE_VERSION: '4.1.2' } }).ok, false);
  assert.equal(evaluateFinalApproval(GOOD,
    { fetchVerifiedRecords: DEPS.fetchVerifiedRecords }).trusted, false); // no common engine
  assert.equal(planMergeOrder({ approval: GOOD },
    { fetchVerifiedRecords: FULL_DEPS.fetchVerifiedRecords }).mergeAllowed, false);
});


// Real-entrypoint integration (DOT 7919640923): legacy GitHub/CI-shaped
// records converted once must pass through the actual #498 common
// verification module (v4.1.3) via evaluateFinalApproval/planMergeOrder,
// not a mock. In the merged repo the module sits beside this one; in the
// stacked-PR workspace it is the sibling dark-muse-verification tree.
async function realCommonIntegration() {
  let common = null;
  for (const rel of ['../src/rpg/dark_muse_verification_v49.js',
    '../../../dark-muse-verification/medieval-guild/src/rpg/dark_muse_verification_v49.js']) {
    try { common = await import(new URL(rel, import.meta.url)); break; } catch { /* try next */ }
  }
  assert.ok(common, 'real common verification module must be importable');
  assert.equal(common.MODULE_VERSION, '4.1.3');
  const legacy = [
    { reviewer: 'DOT', decision: 'approve', commentId: 401, commit: SHA, reviewerAccountId: 111 },
    { reviewer: 'ASTRA-GPT', decision: 'approve', commentId: 402, commit: SHA, reviewerAccountId: 222 },
    { kind: 'test', testId: 'qa-v400', commit: SHA, status: 'pass', passedCount: 25, totalCount: 25, commentId: 403 },
    { kind: 'verification', scope: 'bridge', status: 'verified', commit: SHA, commentId: 404 },
    { kind: 'verification', scope: 'device', status: 'verified', commit: SHA, commentId: 405 },
    { kind: 'verification', scope: 'integration', status: 'verified', commit: SHA, commentId: 406 },
  ];
  const converted = convertToCommonVerificationRecords(legacy, { pr: 496 });
  assert.deepEqual(converted.map((r) => r.kind),
    ['approval', 'approval', 'test', 'bridge', 'device', 'integration']);
  assert.equal(converted[0].decision, 'approved');
  assert.equal(converted[2].total, 25);
  assert.equal(converted[2].passed, 25);
  const deps = { verification: common, fetchVerificationPlan: PLAN, fetchVerifiedRecords: () => legacy };
  const final = evaluateFinalApproval(GOOD, deps);
  assert.equal(final.trusted, true, JSON.stringify(final));
  assert.equal(planMergeOrder({ approval: GOOD }, deps).mergeAllowed, true);
  assert.equal(guardCommercialClaim({ approval: GOOD }, deps).claimAllowed, true);
  // Same records without account binding must hold in the real engine.
  const noAcct = legacy.map(({ reviewerAccountId, ...r }) => r);
  assert.equal(evaluateFinalApproval(GOOD,
    { verification: common, fetchVerificationPlan: PLAN, fetchVerifiedRecords: () => noAcct }).trusted, false);
  // DOT 7920010975: no fixed plan / plan lookup failure = hold, even
  // though request+records alone could derive tests and accounts.
  const noPlan = evaluateFinalApproval(GOOD, { verification: common, fetchVerifiedRecords: () => legacy });
  assert.equal(noPlan.trusted, false); assert.equal(noPlan.reason, 'verification-plan-required');
  assert.equal(planMergeOrder({ approval: GOOD },
    { verification: common, fetchVerifiedRecords: () => legacy }).mergeAllowed, false);
  assert.equal(guardCommercialClaim({ approval: GOOD },
    { verification: common, fetchVerifiedRecords: () => legacy }).claimAllowed, false);
  assert.equal(evaluateFinalApproval(GOOD, { verification: common,
    fetchVerificationPlan: () => { throw new Error('plan down'); },
    fetchVerifiedRecords: () => legacy }).trusted, false);
  assert.equal(evaluateFinalApproval(GOOD, { verification: common,
    fetchVerificationPlan: () => null, fetchVerifiedRecords: () => legacy }).trusted, false);
  assert.equal(evaluateFinalApproval(GOOD, { verification: common,
    fetchVerificationPlan: () => ({ requiredTests: [], reviewerAccounts: {} }),
    fetchVerifiedRecords: () => legacy }).trusted, false);
  pass++; console.log(`ok ${pass} - real #498 v4.1.3 entrypoint integration (DOT 7919640923)`);
}
await realCommonIntegration();

console.log(`\n${pass}/${pass} PASS`);
