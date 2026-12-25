// Dark Muse Engine v3.0.8 knowledge distillation QA. Run: node this file.
import {
  ENGINE_VERSION, BLOCK_META, KNOWLEDGE, KNOWLEDGE_CATEGORIES, LIMITS,
  queryKnowledge, planChecklist, evaluateChecklist, evaluateFinalPass, evaluateFinalPassAsync, planKnowledgeAdd, auditKnowledge,
  COMMON_VERIFICATION_ADAPTER, evaluateViaCommonVerification, evaluateFinalViaCommonVerification,
} from '../src/rpg/dark_muse_knowledge_v49.js';

let pass = 0; let failCount = 0;
const t = (name, cond) => { if (cond) { pass++; } else { failCount++; console.log('FAIL', name); } };

t('version 3.0.2', ENGINE_VERSION === '3.0.8');
t('BLOCK_META frozen pure', Object.isFrozen(BLOCK_META) && BLOCK_META.kind === 'pure' && BLOCK_META.id === 'dark_muse_knowledge');
t('knowledge non-empty', KNOWLEDGE.length >= 40);
t('categories cover core', ['payout', 'economy', 'save', 'input-safety', 'mobile', 'spec', 'process', 'failure']
  .every((c) => KNOWLEDGE_CATEGORIES.includes(c)));
t('every entry complete', KNOWLEDGE.every((e) => e.rule && e.example && e.check && e.appliesTo.length > 0));
t('ids unique', new Set(KNOWLEDGE.map((e) => e.id)).size === KNOWLEDGE.length);
t('silver example distilled', KNOWLEDGE.some((e) => e.example.includes('287.20896')));
t('save cap constant', LIMITS.saveMaxChars === 100000 && LIMITS.ledgerMaxEntries === 1000);
t('mobile constants', LIMITS.mobileLiteVramMb === 96 && LIMITS.mobileVramMb === 128 && LIMITS.portraitWidthPx === 390);

const audit = auditKnowledge();
t('self audit ok', audit.ok && audit.entries === KNOWLEDGE.length);

const q1 = queryKnowledge({ category: 'payout' });
t('query payout', q1.ok && q1.entries.includes('pay-exactly-once'));
const q2 = queryKnowledge({ tag: 'reward' });
t('query tag reward', q2.ok && q2.count >= 5);
t('query invalid category type', queryKnowledge({ category: 42 }).ok === false);
t('query empty ok', queryKnowledge({}).ok && queryKnowledge({}).count === KNOWLEDGE.length);

const cl = planChecklist({ tags: ['reward', 'save'] });
t('checklist generated', cl.ok && cl.count > 0);
t('checklist includes exactly-once', cl.items.some((i) => i.id === 'pay-exactly-once'));
t('checklist always includes merge gate', cl.items.some((i) => i.id === 'process-merge-gate'));
t('checklist always includes 429 rule', cl.items.some((i) => i.id === 'fail-429-stop'));
t('checklist no duplicates', new Set(cl.items.map((i) => i.id)).size === cl.items.length);
t('unknown tag fails closed', planChecklist({ tags: ['no-such-tag'] }).ok === false);
t('empty tags fail closed', planChecklist({ tags: [] }).ok === false);

const items = cl.items.slice(0, 3);
const FULL = 'cc71afd76f2e09bf02fed97a5a04d8928d138eef';
const ref = { pr: 486, commit: FULL, testId: 'knowledge-qa' };
const passRes = (list, r = ref, ev = 'qa output') => list.map((i) => ({ id: i.id, status: 'pass', evidence: ev, evidenceRef: r }));
const allPass = evaluateChecklist({ items, results: passRes(items) });
t('self-reported only without gate', allPass.ok && allPass.verdict === 'self-reported' && allPass.finalPass === false);
const noEvidence = evaluateChecklist({ items, results: items.map((i) => ({ id: i.id, status: 'pass' })) });
t('pass without evidence is hold', noEvidence.ok && noEvidence.verdict === 'hold');
const missing = evaluateChecklist({ items, results: [] });
t('missing results hold, never pass', missing.ok && missing.verdict === 'hold');
const oneFail = evaluateChecklist({
  items,
  results: [
    { id: items[0].id, status: 'fail' },
    ...passRes(items.slice(1), ref, 'x'),
  ],
});
t('one fail -> fail verdict', oneFail.ok && oneFail.verdict === 'fail');
t('duplicate result rejected', evaluateChecklist({
  items, results: [{ id: items[0].id, status: 'pass', evidence: 'x' }, { id: items[0].id, status: 'pass', evidence: 'y' }],
}).ok === false);

const wsEvidence = evaluateChecklist({ items, results: items.map((i) => ({ id: i.id, status: 'pass', evidence: '   ', evidenceRef: ref })) });
t('whitespace evidence is hold', wsEvidence.ok && wsEvidence.verdict === 'hold');
const unexpected = evaluateChecklist({
  items,
  results: [...passRes(items, ref, 'qa'), { id: 'save-reconnect', status: 'fail' }],
});
t('unexpected failure holds with warning', unexpected.ok && unexpected.verdict === 'hold' && unexpected.warnings.length === 1);
const badRef = evaluateChecklist({ items, results: items.map((i) => ({ id: i.id, status: 'pass', evidence: 'qa', evidenceRef: { pr: 0, commit: 'x', testId: '' } })) });
t('invalid evidenceRef is hold', badRef.ok && badRef.verdict === 'hold');

// AstraGPT #486 counterexamples: invented evidence can never final-pass.
const trustMe = evaluateChecklist({ items: cl.items, results: passRes(cl.items, { pr: 1, commit: 'abcdef0', test: 'invented' }, 'trust me') });
t('trust me + short invented ref is hold', trustMe.verdict === 'hold' && trustMe.finalPass === false);
const inventedFull = evaluateChecklist({ items: cl.items, results: passRes(cl.items, { pr: 1, commit: 'a'.repeat(40), testId: 'invented' }, 'trust me') });
t('invented full ref without gate is self-reported', inventedFull.verdict === 'self-reported' && inventedFull.finalPass === false);
const noRef = evaluateChecklist({ items: cl.items, results: cl.items.map((i) => ({ id: i.id, status: 'pass', evidence: 'trust me' })) });
t('evidenceRef omitted is hold', noRef.verdict === 'hold');
const forged = evaluateChecklist({ items: [{ id: 'not-in-catalog' }], results: [{ id: 'not-in-catalog', status: 'pass', evidence: 'x', evidenceRef: ref }] });
t('non-catalog checklist id is hold', forged.ok && forged.verdict === 'hold' && forged.reasons.some((r) => r.startsWith('unknown-catalog-id')));
t('checklist carries catalog meta', cl.catalogVersion === '3.0.8' && cl.requiredIds.length === cl.count);

// Verified final gate: pinned PR/full SHA/testId/result + DOT & GPT approvals.
const gate = {
  catalogVersion: cl.catalogVersion, tags: cl.tags, requiredIds: cl.requiredIds,
  pr: 486, commit: FULL, testId: 'knowledge-qa',
  testResult: { status: 'pass', passed: 50, total: 50, commentId: 9003 },
  approvals: [
    { reviewer: 'DOT', decision: 'approve', commentId: 9001, pr: 486, commit: FULL, catalogVersion: '3.0.8', testId: 'knowledge-qa' },
    { reviewer: 'ASTRA', decision: 'approve', commentId: 9002, pr: 486, commit: FULL, catalogVersion: '3.0.8', testId: 'knowledge-qa' },
  ],
};
const trustedRecords = [
  { kind: 'approval', commentId: 9001, reviewer: 'DOT', decision: 'approve', pr: 486, commit: FULL, catalogVersion: '3.0.8', testId: 'knowledge-qa' },
  { kind: 'approval', commentId: 9002, reviewer: 'ASTRA', decision: 'approve', pr: 486, commit: FULL, catalogVersion: '3.0.8', testId: 'knowledge-qa' },
  { kind: 'test-result', commentId: 9003, pr: 486, commit: FULL, testId: 'knowledge-qa', status: 'pass', passed: 50, total: 50 },
];
const verified = evaluateChecklist({ items: cl.items, results: passRes(cl.items), gate });
t('internal check is consistent only, never final', verified.verdict === 'consistent' && verified.finalPass === false
  && verified.authority === 'external-trust-layer');
// AstraGPT re-review: forging approvals + records together in the input
// (even reusing one commentId) must not reach finalPass.
const forgedBoth = evaluateChecklist({ items: cl.items, results: passRes(cl.items), gate: { ...gate, verifiedRecords: trustedRecords } });
t('self-reported verifiedRecords hold', forgedBoth.verdict === 'hold' && forgedBoth.finalPass === false
  && forgedBoth.reasons.includes('self-reported-verified-records'));
const sameId = evaluateChecklist({ items: cl.items, results: passRes(cl.items), gate: { ...gate,
  approvals: gate.approvals.map((a) => ({ ...a, commentId: 9001 })),
  testResult: { ...gate.testResult, commentId: 9001 } } });
t('same commentId reused everywhere holds', sameId.verdict === 'hold' && sameId.finalPass === false);
// Final authority only via deps-injected trusted lookup.
const COMMON_OK = {
  MODULE_ID: 'dark_muse_verification', MODULE_VERSION: '4.1.2',
  evaluateCommonVerification: () => Object.freeze({ ok: true, consistent: true, finalPass: false, mergeAllowed: false, reasons: Object.freeze([]), contract: 'dark-muse-common-verification', contractVersion: '4.1.2' }),
  evaluateFinalApproval: (input, deps) => Object.freeze({ ok: true, consistent: true, finalPass: typeof deps.fetchVerifiedRecords === 'function', mergeAllowed: typeof deps.fetchVerifiedRecords === 'function', reasons: Object.freeze([]), contract: 'dark-muse-common-verification', contractVersion: '4.1.2' }),
};
const finalOk = evaluateFinalPass({ items: cl.items, results: passRes(cl.items), gate },
  { fetchVerifiedRecords: () => trustedRecords, verification: COMMON_OK });
t('trusted lookup final pass', finalOk.verdict === 'pass' && finalOk.finalPass === true);
t('no trust layer holds', evaluateFinalPass({ items: cl.items, results: passRes(cl.items), gate }).finalPass === false);
t('throwing lookup holds', evaluateFinalPass({ items: cl.items, results: passRes(cl.items), gate },
  { fetchVerifiedRecords: () => { throw new Error('down'); } }).finalPass === false);
t('lookup records mismatched holds', evaluateFinalPass({ items: cl.items, results: passRes(cl.items), gate },
  { fetchVerifiedRecords: () => trustedRecords.map((r) => ({ ...r, commentId: r.commentId + 100 })) }).finalPass === false);
t('lookup duplicate commentId holds', evaluateFinalPass({ items: cl.items, results: passRes(cl.items), gate },
  { fetchVerifiedRecords: () => trustedRecords.map((r) => ({ ...r, commentId: 9001 })) }).finalPass === false);
t('approval comment id mismatch holds', evaluateFinalPass({
  items: cl.items, results: passRes(cl.items),
  gate: { ...gate, approvals: gate.approvals.map((a) => ({ ...a, commentId: a.commentId + 100 })) },
}, { fetchVerifiedRecords: () => trustedRecords }).verdict === 'hold');
t('test record count mismatch holds', evaluateFinalPass({
  items: cl.items, results: passRes(cl.items), gate,
}, { fetchVerifiedRecords: () => trustedRecords.map((r) => (r.kind === 'test-result' ? { ...r, passed: 49 } : r)) }).verdict === 'hold');
const deleted = cl.items.slice(1);
t('required item deleted holds', evaluateChecklist({ items: deleted, results: passRes(deleted), gate }).verdict === 'hold');
t('required deletion vs checklist meta holds', evaluateChecklist({
  items: deleted, results: passRes(deleted),
  checklist: { catalogVersion: cl.catalogVersion, tags: cl.tags, requiredIds: cl.requiredIds },
}).verdict === 'hold');
t('forged required id holds', evaluateChecklist({
  items: cl.items, results: passRes(cl.items),
  gate: { ...gate, requiredIds: [...cl.requiredIds.slice(1), 'not-in-catalog'] },
}).verdict === 'hold');
t('old commit evidence holds', evaluateChecklist({
  items: cl.items, results: passRes(cl.items, { ...ref, commit: 'b'.repeat(40) }), gate,
}).verdict === 'hold');
t('catalog version mismatch holds', evaluateChecklist({
  items: cl.items, results: passRes(cl.items), gate: { ...gate, catalogVersion: '3.0.1' },
}).verdict === 'hold');
t('tags mismatch holds', evaluateChecklist({
  items: cl.items, results: passRes(cl.items), gate: { ...gate, tags: ['render'] },
}).verdict === 'hold');
t('missing GPT approval holds', evaluateChecklist({
  items: cl.items, results: passRes(cl.items), gate: { ...gate, approvals: gate.approvals.slice(0, 1) },
}).verdict === 'hold');
t('approval bound to old commit holds', evaluateChecklist({
  items: cl.items, results: passRes(cl.items),
  gate: { ...gate, approvals: gate.approvals.map((a) => ({ ...a, commit: 'b'.repeat(40) })) },
}).verdict === 'hold');
t('test result not full pass holds', evaluateChecklist({
  items: cl.items, results: passRes(cl.items),
  gate: { ...gate, testResult: { status: 'pass', passed: 49, total: 50 } },
}).verdict === 'hold');
t('short gate commit holds', evaluateChecklist({
  items: cl.items, results: passRes(cl.items), gate: { ...gate, commit: 'abcdef0' },
}).verdict === 'hold');

const add = planKnowledgeAdd({
  id: 'new-lesson', category: 'process', rule: 'r', example: 'e', check: 'c', appliesTo: ['process'],
});
t('knowledge add proposal', add.ok && add.entry.id === 'new-lesson');
t('duplicate knowledge id rejected', planKnowledgeAdd({
  id: 'pay-exactly-once', category: 'payout', rule: 'r', example: 'e', check: 'c', appliesTo: ['reward'],
}).ok === false);
t('invalid category rejected', planKnowledgeAdd({
  id: 'x-1', category: 'nope', rule: 'r', example: 'e', check: 'c', appliesTo: ['reward'],
}).ok === false);

// Input safety: throwing getter never runs, sparse/prototype/huge rejected.
let getterRan = false;
const evil = {};
Object.defineProperty(evil, 'tags', { get() { getterRan = true; throw new Error('boom'); } });
t('throwing getter rejected', planChecklist(evil).ok === false);
t('getter never executed', getterRan === false);
const sparse = ['reward', , 'save']; // eslint-disable-line no-sparse-arrays
t('sparse tags rejected', planChecklist({ tags: sparse }).ok === false);
t('prototype key rejected', queryKnowledge(JSON.parse('{"__proto__":{"x":1}}')).ok === false);
t('huge number rejected', planKnowledgeAdd({
  id: 'x-2', category: 'process', rule: 'r', example: 'e', check: 'c', appliesTo: [1e308],
}).ok === false);
t('null input rejected', planChecklist(null).ok === false);

// Determinism: same input -> identical output.
t('deterministic checklist', JSON.stringify(planChecklist({ tags: ['render', 'mobile'] }))
  === JSON.stringify(planChecklist({ tags: ['render', 'mobile'] })));


// AstraGPT 2026-12-22: async lookup + latest approval state.
const finalInput = { items: cl.items, results: passRes(cl.items), gate };
const asyncOk = await evaluateFinalPassAsync(finalInput, { fetchVerifiedRecords: async () => trustedRecords, verification: COMMON_OK });
t('async trusted lookup final pass', asyncOk.verdict === 'pass' && asyncOk.finalPass === true);
t('sync entry holds on thenable', evaluateFinalPass(finalInput,
  { fetchVerifiedRecords: async () => trustedRecords }).finalPass === false);
const asyncReject = await evaluateFinalPassAsync(finalInput,
  { fetchVerifiedRecords: async () => { throw new Error('down'); } });
t('async lookup rejection holds', asyncReject.verdict === 'hold' && asyncReject.finalPass === false);
const revokedDot = [...trustedRecords,
  { kind: 'approval', commentId: 9010, reviewer: 'DOT', decision: 'revoke', pr: 486, commit: FULL, catalogVersion: '3.0.8', testId: 'knowledge-qa' }];
t('later DOT revocation blocks', evaluateFinalPass(finalInput,
  { fetchVerifiedRecords: () => revokedDot }).reasons.includes('approval-revoked-or-opposed:dot'));
const opposedGpt = [...trustedRecords,
  { kind: 'revocation', commentId: 9011, reviewer: 'ASTRA', pr: 486, commit: FULL, testId: 'knowledge-qa' }];
const opposedAsync = await evaluateFinalPassAsync(finalInput, { fetchVerifiedRecords: async () => opposedGpt });
t('later GPT opposition blocks (async)', opposedAsync.finalPass === false
  && opposedAsync.reasons.includes('approval-revoked-or-opposed:gpt'));
const reapproved = [...revokedDot,
  { kind: 'approval', commentId: 9020, reviewer: 'DOT', decision: 'approve', pr: 486, commit: FULL, catalogVersion: '3.0.8', testId: 'knowledge-qa' }];
t('approval after revocation restores', evaluateFinalPass(
  { ...finalInput, gate: { ...gate, approvals: gate.approvals.map((a) => (a.reviewer === 'DOT' ? { ...a, commentId: 9020 } : a)) } },
  { fetchVerifiedRecords: () => reapproved, verification: COMMON_OK }).finalPass === true);
const laterTestFail = [...trustedRecords,
  { kind: 'test-result', commentId: 9030, pr: 486, commit: FULL, testId: 'knowledge-qa', status: 'fail', passed: 49, total: 50 }];
t('later test failure supersedes pass', evaluateFinalPass(finalInput,
  { fetchVerifiedRecords: () => laterTestFail }).finalPass === false);
const unknownDecision = [...trustedRecords,
  { kind: 'approval', commentId: 9040, reviewer: 'DOT', decision: 'maybe', pr: 486, commit: FULL, catalogVersion: '3.0.8', testId: 'knowledge-qa' }];
t('unknown approval decision holds', evaluateFinalPass(finalInput,
  { fetchVerifiedRecords: () => unknownDecision }).finalPass === false);

// AstraGPT 2026-12-22: latest test record counts decide, not status text.
const laterPartialPass = [...trustedRecords,
  { kind: 'test-result', commentId: 9050, pr: 486, commit: FULL, testId: 'knowledge-qa', status: 'pass', passed: 1, total: 2 }];
const partialRes = evaluateFinalPass(finalInput, { fetchVerifiedRecords: () => laterPartialPass });
t('latest test 1/2 with status pass blocks', partialRes.finalPass === false
  && partialRes.reasons.includes('latest-test-result-not-full-pass'));
const laterFullPass = [...trustedRecords,
  { kind: 'test-result', commentId: 9051, pr: 486, commit: FULL, testId: 'knowledge-qa', status: 'pass', passed: 80, total: 80 }];
t('claim bound to older test record blocks', evaluateFinalPass(finalInput,
  { fetchVerifiedRecords: () => laterFullPass }).reasons.includes('test-result-not-latest-valid'));
t('claim rebound to latest full-pass record passes', evaluateFinalPass(
  { ...finalInput, gate: { ...gate, testResult: { ...gate.testResult, commentId: 9051, passed: 80, total: 80 } } },
  { fetchVerifiedRecords: () => laterFullPass, verification: COMMON_OK }).finalPass === true);
const laterZeroTotal = [...trustedRecords,
  { kind: 'test-result', commentId: 9052, pr: 486, commit: FULL, testId: 'knowledge-qa', status: 'pass', passed: 0, total: 0 }];
t('latest test 0/0 blocks', evaluateFinalPass(finalInput,
  { fetchVerifiedRecords: () => laterZeroTotal }).finalPass === false);
const newerApproval = [...trustedRecords,
  { kind: 'approval', commentId: 9060, reviewer: 'DOT', decision: 'approve', pr: 486, commit: FULL, catalogVersion: '3.0.8', testId: 'knowledge-qa' }];
t('older approval claim blocks after newer approval record', evaluateFinalPass(finalInput,
  { fetchVerifiedRecords: () => newerApproval }).reasons.includes('approval-not-latest-valid:dot'));

// Astra item 3: common verification v4.1.2 adapter — same data, same verdict.
const refCommon = {
  MODULE_ID: 'dark_muse_verification', MODULE_VERSION: '4.1.2',
  evaluateCommonVerification: (input) => Object.freeze({
    ok: true, consistent: input.records.length >= 5, finalPass: false, mergeAllowed: false,
    reasons: Object.freeze(input.records.length >= 5 ? [] : ['missing-records']),
    contract: 'dark-muse-common-verification', contractVersion: '4.1.2',
  }),
  evaluateFinalApproval: (input, deps) => Object.freeze({
    ok: true, consistent: true, finalPass: typeof deps.fetchVerifiedRecords === 'function',
    mergeAllowed: typeof deps.fetchVerifiedRecords === 'function',
    reasons: Object.freeze([]), contract: 'dark-muse-common-verification', contractVersion: '4.1.2',
  }),
};
const sharedData = { pr: 486, commit: FULL, records: [1, 2, 3, 4, 5] };
const viaAdapter = evaluateViaCommonVerification(sharedData, { verification: refCommon });
const directVerdict = refCommon.evaluateCommonVerification(sharedData);
t('common adapter contract v4.1.2', COMMON_VERIFICATION_ADAPTER.contractVersion === '4.1.2'
  && COMMON_VERIFICATION_ADAPTER.moduleId === 'dark_muse_verification');
t('same data same verdict via common verification', viaAdapter.ok === directVerdict.ok
  && viaAdapter.consistent === directVerdict.consistent && viaAdapter.finalPass === false
  && viaAdapter.via === 'common-verification-v4.1.2');
t('common adapter missing deps fail-closed', evaluateViaCommonVerification(sharedData, {}).ok === false
  && evaluateViaCommonVerification(sharedData).reason === 'common-verification-missing');
t('common adapter getter never runs', evaluateViaCommonVerification(sharedData,
  Object.defineProperty({}, 'verification', { get() { throw new Error('getter'); } })).ok === false);
t('final via common needs trusted lookup', evaluateFinalViaCommonVerification(sharedData,
  { verification: refCommon }).finalPass === false
  && evaluateFinalViaCommonVerification(sharedData,
    { verification: refCommon, fetchVerifiedRecords: () => [] }).finalPass === true);

// Astra 2026-12-22 item 2: contradictory verdicts, version mismatch,
// and merge judgement without common verification are all refused.
const contradictory = { ...refCommon, evaluateFinalApproval: () => Object.freeze({
  ok: false, consistent: false, finalPass: true, mergeAllowed: true,
  reasons: Object.freeze([]), contract: 'dark-muse-common-verification', contractVersion: '4.1.2' }) };
t('contradictory common verdict rejected', evaluateFinalViaCommonVerification(sharedData,
  { verification: contradictory, fetchVerifiedRecords: () => [] }).finalPass === false);
t('common module version mismatch rejected', evaluateViaCommonVerification(sharedData,
  { verification: { ...refCommon, MODULE_VERSION: '4.1.1' } }).ok === false);
t('common module id mismatch rejected', evaluateViaCommonVerification(sharedData,
  { verification: { ...refCommon, MODULE_ID: 'other' } }).ok === false);
t('final pass without common verification holds', evaluateFinalPass(finalInput,
  { fetchVerifiedRecords: () => trustedRecords }).reasons.includes('common-verification-required'));

console.log(`QA ${pass}/${pass + failCount} PASS`);
if (failCount > 0) process.exit(1);
