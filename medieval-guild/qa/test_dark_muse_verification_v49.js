// QA for dark_muse_verification_v49 (Dark Muse Engine v4.1.3).
import {
  BLOCK_META, ENGINE_VERSION, evaluateCommonVerification,
  evaluateFinalApproval, evaluateFinalApprovalAsync,
} from '../src/rpg/dark_muse_verification_v49.js';

let pass = 0; let failCount = 0;
const t = (name, cond) => { if (cond) pass++; else { failCount++; console.log('FAIL', name); } };

const SHA = 'a'.repeat(40);
const PR = 486;
let cid = 1000;
const approval = (reviewer, decision, at) => ({
  kind: 'approval', commentId: ++cid, pr: PR, commit: SHA, reviewer, decision, at,
  reviewerAccountId: reviewer.toUpperCase().includes('ASTRA') ? 222 : 111,
});
const test = (total, passed, status, at, testId = 'qa-main') => ({
  kind: 'test', commentId: ++cid, pr: PR, commit: SHA, total, passed, status, at, testId, scope: 'module',
});
const rec = (kind, status, at) => ({
  kind, commentId: ++cid, pr: PR, commit: SHA, status, at,
});
const goodSet = () => [
  approval('DOT', 'approved', 10),
  approval('ASTRA GPT', 'approved', 11),
  test(98, 98, 'pass', 12),
  rec('bridge', 'pass', 13),
  rec('device', 'pass', 14),
  rec('integration', 'pass', 15),
];
const input = (records) => ({ pr: PR, commit: SHA, records, requiredTestIds: ['qa-main'] });

t('meta', BLOCK_META.id === 'dark_muse_verification' && BLOCK_META.version === '4.1.3'
  && ENGINE_VERSION === '4.1.3' && Object.isFrozen(BLOCK_META));
t('good-consistent', evaluateCommonVerification(input(goodSet())).consistent === true);
t('internal-never-final', evaluateCommonVerification(input(goodSet())).finalPass === false
  && evaluateCommonVerification(input(goodSet())).mergeAllowed === false);

// Order independence: latest revocation first in array still blocks.
{
  const set = goodSet();
  set.unshift(approval('DOT', 'revoked', 99));
  const r = evaluateCommonVerification(input(set));
  t('revocation-first-blocks', r.consistent === false
    && r.reasons.includes('approval-blocked-dot'));
}
{
  const set = goodSet();
  set.unshift(test(98, 90, 'fail', 99));
  t('test-fail-first-blocks', evaluateCommonVerification(input(set)).consistent === false);
}
{
  const set = goodSet();
  set.unshift(rec('device', 'fail', 99));
  t('device-fail-first-blocks', evaluateCommonVerification(input(set)).consistent === false);
}
{
  const set = goodSet();
  set.unshift(rec('bridge', 'fail', 99));
  t('bridge-fail-first-blocks', evaluateCommonVerification(input(set)).consistent === false);
}
// Re-approval after revocation restores.
{
  const set = [...goodSet(), approval('DOT', 'revoked', 50), approval('DOT', 'approved', 60)];
  t('reapproval-restores', evaluateCommonVerification(input(set)).consistent === true);
}
// changes-requested blocks.
{
  const set = [...goodSet(), approval('ASTRA', 'changes-requested', 50)];
  t('changes-requested-blocks', evaluateCommonVerification(input(set)).consistent === false);
}
// One name containing both groups is malformed.
{
  const set = goodSet();
  set[0] = approval('DOT+ASTRA', 'approved', 10);
  t('combined-reviewer-rejected', evaluateCommonVerification(input(set)).ok === false);
}
// Partial test pass with status pass blocks; 0/0 blocks.
{
  const set = goodSet();
  set[2] = test(2, 1, 'pass', 12);
  t('partial-pass-blocks', evaluateCommonVerification(input(set)).consistent === false);
  set[2] = test(0, 0, 'pass', 12);
  t('zero-test-blocks', evaluateCommonVerification(input(set)).consistent === false);
}
// Missing records block.
t('missing-bridge', evaluateCommonVerification(input(goodSet().slice(0, 3))).consistent === false);
t('empty-records', evaluateCommonVerification(input([])).consistent === false);
// Duplicate comment id / binding mismatch / malformed.
{
  const set = goodSet();
  set.push({ ...set[0] });
  t('duplicate-comment-id', evaluateCommonVerification(input(set)).ok === false);
  const set2 = goodSet();
  set2[0] = { ...set2[0], commit: 'b'.repeat(40) };
  t('binding-mismatch', evaluateCommonVerification(input(set2)).ok === false);
  t('short-sha', evaluateCommonVerification({ pr: PR, commit: 'abc', records: [], requiredTestIds: ['qa-main'] }).ok === false);
}
// Getter never executed; sparse array rejected.
{
  let ran = false;
  const evil = { pr: PR, commit: SHA, requiredTestIds: ['qa-main'] };
  Object.defineProperty(evil, 'records', { get() { ran = true; return goodSet(); } });
  const r = evaluateCommonVerification(evil);
  t('getter-not-run', ran === false && r.ok === false);
  const sparse = goodSet(); delete sparse[1];
  t('sparse-rejected', evaluateCommonVerification(input(sparse)).ok === false);
}
// Final approval only via trusted lookup.
t('final-no-lookup', evaluateFinalApproval(input(goodSet()), {}).finalPass === false);
t('final-trusted', evaluateFinalApproval({ pr: PR, commit: SHA, requiredTestIds: ['qa-main'] },
  { fetchVerifiedRecords: () => goodSet(), fetchVerificationPlan: () => ({ requiredTests: [{ testId: 'qa-main', scope: 'module' }], reviewerAccounts: { DOT: 111, ASTRA: 222 } }) }).finalPass === true);
t('final-lookup-throws', evaluateFinalApproval({ pr: PR, commit: SHA, requiredTestIds: ['qa-main'] },
  { fetchVerifiedRecords: () => { throw new Error('x'); } }).finalPass === false);
t('final-async-in-sync', evaluateFinalApproval({ pr: PR, commit: SHA, requiredTestIds: ['qa-main'] },
  { fetchVerifiedRecords: async () => goodSet(), fetchVerificationPlan: async () => ({ requiredTests: [{ testId: 'qa-main', scope: 'module' }], reviewerAccounts: { DOT: 111, ASTRA: 222 } }) }).finalPass === false);
{
  const r = await evaluateFinalApprovalAsync({ pr: PR, commit: SHA, requiredTestIds: ['qa-main'] },
    { fetchVerifiedRecords: async () => goodSet(), fetchVerificationPlan: async () => ({ requiredTests: [{ testId: 'qa-main', scope: 'module' }], reviewerAccounts: { DOT: 111, ASTRA: 222 } }) });
  t('final-async-ok', r.finalPass === true && r.mergeAllowed === true);
  const r2 = await evaluateFinalApprovalAsync({ pr: PR, commit: SHA, requiredTestIds: ['qa-main'] },
    { fetchVerifiedRecords: async () => { throw new Error('x'); } });
  t('final-async-fail-hold', r2.finalPass === false);
}


// Astra item 1: exact reviewer identifiers only.
for (const fake of ['NOTDOT', 'NOTASTRA', 'DOT2', 'xDOT', 'ASTRA-GPT', 'DOT ASTRA']) {
  const set = goodSet();
  set[0] = approval(fake, 'approved', 10);
  t(`fake-reviewer-${fake}`, evaluateCommonVerification(input(set)).ok === false);
}
{
  const set = goodSet();
  set[0] = approval(' dot ', 'approved', 10);
  set[1] = approval('astra  gpt', 'approved', 11);
  t('exact-reviewer-normalized', evaluateCommonVerification(input(set)).consistent === true);
}
// Required test ids: 24/25 required failure + later unrelated 1/1 blocks.
{
  const set = goodSet();
  set[2] = test(25, 24, 'fail', 12, 'qa-main');
  set.push(test(1, 1, 'pass', 99, 'other-suite'));
  const r = evaluateCommonVerification(input(set));
  t('required-24of25-blocks', r.consistent === false
    && r.reasons.includes('required-test-not-full-pass-qa-main'));
  const set2 = [...goodSet(), test(25, 24, 'pass', 50, 'qa-main'), test(25, 25, 'pass', 60, 'qa-main')];
  t('required-later-full-pass-restores', evaluateCommonVerification(input(set2)).consistent === true);
  t('missing-required-list', evaluateCommonVerification({ pr: PR, commit: SHA, records: goodSet() }).consistent === false);
  const set3 = goodSet(); delete set3[2].testId;
  t('test-without-id-malformed', evaluateCommonVerification(input(set3)).ok === false);
}
// Hostile inputs never throw: Proxy traps, evil thenable.
{
  const proxy = new Proxy({}, { getPrototypeOf() { throw new Error('x'); },
    getOwnPropertyDescriptor() { throw new Error('x'); } });
  let threw = false; let r;
  try { r = evaluateCommonVerification(proxy); } catch { threw = true; }
  t('proxy-input-no-throw', threw === false && r.ok === false);
  const set = goodSet(); set[0] = proxy;
  threw = false;
  try { r = evaluateCommonVerification(input(set)); } catch { threw = true; }
  t('proxy-record-no-throw', threw === false && r.ok === false);
  const evilThen = {};
  Object.defineProperty(evilThen, 'then', { get() { throw new Error('x'); } });
  threw = false;
  try {
    r = evaluateFinalApproval({ pr: PR, commit: SHA, requiredTestIds: ['qa-main'] },
      { fetchVerifiedRecords: () => evilThen });
  } catch { threw = true; }
  t('evil-thenable-no-throw', threw === false && r.finalPass === false);
}

console.log(`dark_muse_verification QA ${pass}/${pass + failCount}`);
if (failCount) process.exit(1);

// DOT recheck: fixed CI plan + account-id role + scope separation.
{
  const plan = { requiredTests: [{ testId: 'qa-main', scope: 'module' }], reviewerAccounts: { DOT: 111, ASTRA: 222 } };
  t('plan-consistent', evaluateCommonVerification({ pr: PR, commit: SHA, records: goodSet(), plan }).consistent === true);
  const wrongAcct = goodSet(); wrongAcct[0] = { ...wrongAcct[0], reviewerAccountId: 999 };
  t('account-mismatch-blocks', evaluateCommonVerification({ pr: PR, commit: SHA, records: wrongAcct, plan }).consistent === false);
  const noAcct = goodSet(); delete noAcct[0].reviewerAccountId;
  t('account-missing-blocks', evaluateCommonVerification({ pr: PR, commit: SHA, records: noAcct, plan }).consistent === false);
  const wrongScope = goodSet(); wrongScope[2] = { ...wrongScope[2], scope: 'integration' };
  t('scope-mismatch-blocks', evaluateCommonVerification({ pr: PR, commit: SHA, records: wrongScope, plan }).consistent === false);
  t('final-no-plan-hold', evaluateFinalApproval({ pr: PR, commit: SHA },
    { fetchVerifiedRecords: () => goodSet() }).finalPass === false);
  t('final-request-required-rejected', evaluateFinalApproval({ pr: PR, commit: SHA, requiredTestIds: ['other'] },
    { fetchVerifiedRecords: () => goodSet(), fetchVerificationPlan: () => plan }).finalPass === false);
  // AstraGPT: removing a failed required suite from the request list
  // must not approve; the fixed plan still requires it.
  const plan2 = { requiredTests: [{ testId: 'qa-main', scope: 'module' }, { testId: 'qa-extra', scope: 'module' }], reviewerAccounts: { DOT: 111, ASTRA: 222 } };
  const failedExtra = [...goodSet(), test(25, 24, 'fail', 20, 'qa-extra')];
  t('removed-failed-required-blocks', evaluateCommonVerification(
    { pr: PR, commit: SHA, records: failedExtra, plan: plan2, requiredTestIds: ['qa-main'] }).consistent === false);
  t('removed-failed-required-final-blocks', evaluateFinalApproval(
    { pr: PR, commit: SHA, requiredTestIds: ['qa-main'] },
    { fetchVerifiedRecords: () => failedExtra, fetchVerificationPlan: () => plan2 }).finalPass === false);
  t('plan-list-exact-ok', evaluateFinalApproval(
    { pr: PR, commit: SHA, requiredTestIds: ['qa-main'] },
    { fetchVerifiedRecords: () => goodSet(), fetchVerificationPlan: () => plan }).finalPass === true);
}
console.log(`dark_muse_verification QA ${pass}/${pass + failCount} (final)`);
if (failCount) process.exit(1);
