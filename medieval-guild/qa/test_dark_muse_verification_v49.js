// QA for dark_muse_verification_v49 (Dark Muse Engine v4.1.0).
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
});
const test = (total, passed, status, at) => ({
  kind: 'test', commentId: ++cid, pr: PR, commit: SHA, total, passed, status, at,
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
const input = (records) => ({ pr: PR, commit: SHA, records });

t('meta', BLOCK_META.id === 'dark_muse_verification' && BLOCK_META.version === '4.1.0'
  && ENGINE_VERSION === '4.1.0' && Object.isFrozen(BLOCK_META));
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
  t('short-sha', evaluateCommonVerification({ pr: PR, commit: 'abc', records: [] }).ok === false);
}
// Getter never executed; sparse array rejected.
{
  let ran = false;
  const evil = { pr: PR, commit: SHA };
  Object.defineProperty(evil, 'records', { get() { ran = true; return goodSet(); } });
  const r = evaluateCommonVerification(evil);
  t('getter-not-run', ran === false && r.ok === false);
  const sparse = goodSet(); delete sparse[1];
  t('sparse-rejected', evaluateCommonVerification(input(sparse)).ok === false);
}
// Final approval only via trusted lookup.
t('final-no-lookup', evaluateFinalApproval(input(goodSet()), {}).finalPass === false);
t('final-trusted', evaluateFinalApproval({ pr: PR, commit: SHA },
  { fetchVerifiedRecords: () => goodSet() }).finalPass === true);
t('final-lookup-throws', evaluateFinalApproval({ pr: PR, commit: SHA },
  { fetchVerifiedRecords: () => { throw new Error('x'); } }).finalPass === false);
t('final-async-in-sync', evaluateFinalApproval({ pr: PR, commit: SHA },
  { fetchVerifiedRecords: async () => goodSet() }).finalPass === false);
{
  const r = await evaluateFinalApprovalAsync({ pr: PR, commit: SHA },
    { fetchVerifiedRecords: async () => goodSet() });
  t('final-async-ok', r.finalPass === true && r.mergeAllowed === true);
  const r2 = await evaluateFinalApprovalAsync({ pr: PR, commit: SHA },
    { fetchVerifiedRecords: async () => { throw new Error('x'); } });
  t('final-async-fail-hold', r2.finalPass === false);
}

console.log(`dark_muse_verification QA ${pass}/${pass + failCount}`);
if (failCount) process.exit(1);
