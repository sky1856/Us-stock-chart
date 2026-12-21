// QA for Dark Muse Engine v1.9.0 auto-review layer. Run: node <this file>
import assert from 'node:assert/strict';
import {
  ENGINE_VERSION, BLOCK_META, AUDIT_CHECKS, fingerprint, reviewKey,
  planChangeDetection, planAuditRun, gradeFindings, planReviewComment,
  planManifestUpdate, planFailureHandling, appendReviewLedger, planAutoReviewCycle,
  AUDIT_CONVERSION, adaptAuditResult, runAuditReview,
} from '../src/rpg/dark_muse_autoreview_v49.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', n, name); };
const deps = { auditModuleSource: () => ({}), auditManifest: () => ({}) };
const entry = (pr, head, fpv = 'aabbccdd') => ({
  pr, branch: `choco/v49-x${pr}`, head,
  files: [{ path: `medieval-guild/src/dungeon/darkchoco_x${pr}_v49.js`, fingerprint: fpv }],
});

t('meta', () => {
  assert.equal(ENGINE_VERSION, '1.9.0');
  assert.equal(BLOCK_META.kind, 'pure');
  assert.deepEqual([...BLOCK_META.deps], []);
  assert.ok(Object.isFrozen(BLOCK_META));
  assert.equal(AUDIT_CHECKS.length, 9);
});
t('fingerprint deterministic + shape guard', () => {
  assert.equal(fingerprint('darkchoco').fingerprint, fingerprint('darkchoco').fingerprint);
  assert.notEqual(fingerprint('a').fingerprint, fingerprint('b').fingerprint);
  assert.equal(fingerprint(42).ok, false);
  assert.equal(reviewKey(378, 'ABCDEF1'), '378@abcdef1');
  assert.equal(reviewKey(0, 'abcdef1'), null);
});
t('change detection queues new + changed only', () => {
  const r = planChangeDetection({
    previous: [entry(364, 'aaaaaaa'), entry(365, 'bbbbbbb')],
    current: [entry(364, 'aaaaaaa'), entry(365, 'ccccccc'), entry(460, 'ddddddd')],
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.queue.map(q => q.pr), [365, 460]);
  assert.deepEqual([...r.unchanged], [364]);
  assert.equal(r.queue[1].isNew, true);
});
t('file fingerprint change queues even with same head', () => {
  const r = planChangeDetection({
    previous: [entry(364, 'aaaaaaa', '11111111')],
    current: [entry(364, 'aaaaaaa', '22222222')],
  });
  assert.deepEqual(r.queue.map(q => q.pr), [364]);
});
t('watermark skips already-reviewed head', () => {
  const r = planChangeDetection({
    previous: [], current: [entry(460, 'ddddddd')],
    reviewedKeys: ['460@ddddddd'],
  });
  assert.equal(r.queue.length, 0);
  assert.deepEqual([...r.skippedReviewed], ['460@ddddddd']);
});
t('removed PR reported, duplicate PR rejected', () => {
  const r = planChangeDetection({ previous: [entry(364, 'aaaaaaa')], current: [] });
  assert.deepEqual([...r.removed], [364]);
  assert.equal(planChangeDetection({
    previous: [], current: [entry(364, 'aaaaaaa'), entry(364, 'bbbbbbb')],
  }).ok, false);
});
t('audit plan needs v1.1.0 deps, fails closed without', () => {
  const queue = [{ pr: 378, head: 'abcdef1' }];
  assert.equal(planAuditRun({ queue }, {}).reason, 'deps-missing');
  assert.equal(planAuditRun({ queue }, null).reason, 'deps-missing');
  const r = planAuditRun({ queue }, deps);
  assert.equal(r.ok, true);
  assert.equal(r.checkCount, 9);
  assert.equal(r.steps[0].contract, 'dark_muse_devsupport@1.1.0');
});
t('findings graded, deduped, verdict by severity', () => {
  const f = { check: 'unregistered-subsystem', severity: 'major', evidence: 'v4.9.5 module not in V49_STAGES', suggestion: 'register stage' };
  const r = gradeFindings({ findings: [f, f, { check: 'math-random', severity: 'info', evidence: 'comment only', suggestion: '' }] });
  assert.equal(r.findings.length, 2);
  assert.equal(r.verdict, 'review');
  assert.equal(gradeFindings({ findings: [{ ...f, severity: 'blocker' }] }).verdict, 'changes-requested');
  assert.equal(gradeFindings({ findings: [] }).verdict, 'pass');
  assert.equal(gradeFindings({ findings: [{ ...f, severity: 'fatal' }] }).ok, false);
});
t('review comment starts with MUSE, duplicate suppressed', () => {
  const findings = [{ check: 'hidden-import', severity: 'major', evidence: '#364 imports v47 directly', suggestion: 'inject via deps' }];
  const r = planReviewComment({ pr: 364, head: 'abcdef1', findings, auditStatus: 'completed' });
  assert.equal(r.action, 'post');
  assert.ok(r.body.startsWith('MUSE 자동 검토'));
  assert.ok(r.body.includes('hidden-import'));
  const dup = planReviewComment({ pr: 364, head: 'abcdef1', findings, auditStatus: 'completed', postedFingerprints: [r.bodyFingerprint] });
  assert.equal(dup.action, 'skip-duplicate');
  const clean = planReviewComment({ pr: 364, head: 'abcdef1', findings: [], auditStatus: 'completed' });
  assert.ok(clean.body.includes('발견 없음'));
});
t('#464 audit output converts via explicit contract', () => {
  // Exact #464 shape: error/warn + code/detail, pass flag.
  const audit = {
    ok: true, pass: false,
    findings: [
      { severity: 'error', code: 'pipeline-unregistered', detail: '7개 모듈 미등록' },
      { severity: 'warn', code: 'direct-import', detail: '../v47.js 직접 import' },
      { severity: 'warn', code: 'block-meta-missing', detail: 'BLOCK_META 없음' },
    ],
  };
  const r = adaptAuditResult({ audit });
  assert.equal(r.ok, true);
  assert.equal(r.auditStatus, 'completed');
  assert.equal(r.verdict, 'changes-requested');
  assert.deepEqual(r.findings.map(f => [f.check, f.severity]), [
    ['unregistered-subsystem', 'blocker'],
    ['hidden-import', 'major'],
    ['block-meta', 'minor'],
  ]);
  assert.ok(r.findings.every(f => f.evidence.includes(': ') && f.suggestion.length > 0));
  assert.equal(adaptAuditResult({ audit: { ok: true, pass: true, findings: [{ severity: 'error', code: 'nope', detail: 'x' }] } }).reason, 'audit-code-unknown');
  assert.ok(Object.keys(AUDIT_CONVERSION).length >= 15);
});
t('not-run / failed / no-findings stay distinct, empty pass held', () => {
  assert.equal(adaptAuditResult({}).auditStatus, 'not-run');
  assert.equal(adaptAuditResult({ audit: null }).auditStatus, 'not-run');
  const failed = adaptAuditResult({ audit: { ok: false, reason: 'source-required' } });
  assert.equal(failed.auditStatus, 'failed');
  assert.equal(failed.verdict, null);
  const clean = adaptAuditResult({ audit: { ok: true, pass: true, findings: [] } });
  assert.equal(clean.auditStatus, 'completed');
  assert.equal(clean.verdict, 'pass');
  // Empty findings without a confirmed completed audit never post as pass.
  for (const auditStatus of [undefined, 'not-run', 'failed']) {
    const held = planReviewComment({ pr: 364, head: 'abcdef1', findings: [], auditStatus });
    assert.equal(held.action, 'hold-audit-unconfirmed');
    assert.equal(held.body, undefined);
  }
});
t('runAuditReview connects injected #464 audits end to end', () => {
  const auditDeps = {
    auditModuleSource: ({ id }) => ({ ok: true, id, pass: false, findings: [{ severity: 'warn', code: 'throw-only-errors', detail: 'throw 3개' }] }),
    auditManifest: () => ({ ok: true, pass: true, findings: [] }),
  };
  const r = runAuditReview({ pr: 378, head: 'abcdef1', module: { id: 'darkchoco_x', source: '...' }, manifest: [] }, auditDeps);
  assert.equal(r.auditStatus, 'completed');
  assert.equal(r.findings.length, 1);
  assert.equal(r.findings[0].check, 'throw-convention');
  assert.equal(runAuditReview({ pr: 378, head: 'abcdef1', module: { id: 'x', source: '' } }, {}).auditStatus, 'not-run');
  assert.equal(runAuditReview({ pr: 378, head: 'abcdef1' }, auditDeps).auditStatus, 'not-run');
  const throwing = { auditModuleSource: () => { throw new Error('boom'); }, auditManifest: () => ({ ok: true, findings: [] }) };
  assert.equal(runAuditReview({ pr: 378, head: 'abcdef1', module: { id: 'x', source: '' } }, throwing).auditStatus, 'failed');
  const failing = { auditModuleSource: () => ({ ok: false, reason: 'source-too-large' }), auditManifest: () => ({ ok: true, findings: [] }) };
  assert.equal(runAuditReview({ pr: 378, head: 'abcdef1', module: { id: 'x', source: '' } }, failing).auditStatus, 'failed');
  const cleanDeps = { auditModuleSource: () => ({ ok: true, pass: true, findings: [] }), auditManifest: () => ({ ok: true, pass: true, findings: [] }) };
  const cleanRun = runAuditReview({ pr: 378, head: 'abcdef1', module: { id: 'x', source: '' }, manifest: [] }, cleanDeps);
  assert.equal(cleanRun.verdict, 'pass');
  const comment = planReviewComment({ pr: 378, head: 'abcdef1', findings: cleanRun.findings, auditStatus: cleanRun.auditStatus });
  assert.equal(comment.action, 'post');
  assert.ok(comment.body.includes('발견 없음'));
});
t('manifest update candidates + drift, no silent overwrite', () => {
  const r = planManifestUpdate({
    manifest: [{ id: 'darkchoco_pipeline', version: '4.9.0' }, { id: 'darkchoco_foam', version: '4.9.0' }],
    subsystems: [
      { id: 'darkchoco_pipeline', version: '4.9.0', pr: 378 },
      { id: 'darkchoco_foam', version: '4.9.5', pr: 364 },
      { id: 'darkchoco_locomotion', version: '4.9.11', pr: 460 },
    ],
  });
  assert.equal(r.needsUpdate, true);
  assert.deepEqual(r.candidates.map(c => c.id), ['darkchoco_locomotion']);
  assert.deepEqual(r.drift.map(d => d.id), ['darkchoco_foam']);
  assert.deepEqual([...r.current], ['darkchoco_pipeline']);
});
t('failure handling never retries now, watermark held', () => {
  for (const kind of ['rate-limit-429', 'approval-denied', 'approval-expired', 'transient']) {
    const r = planFailureHandling({ errorKind: kind });
    assert.equal(r.retryNow, false);
    assert.equal(r.advanceWatermark, false);
    assert.equal(r.resurfaceNextCycle, true);
  }
  assert.equal(planFailureHandling({ errorKind: 'safety-blocked' }).needsUserApproval, true);
  assert.equal(planFailureHandling({ errorKind: 'nope' }).ok, false);
});
t('ledger idempotent append + cap prune + no mutation', () => {
  const first = appendReviewLedger({ ledger: [], entry: { pr: 378, head: 'abcdef1', verdict: 'review' } });
  assert.equal(first.appended, true);
  const dup = appendReviewLedger({ ledger: first.ledger, entry: { pr: 378, head: 'ABCDEF1', verdict: 'pass' } });
  assert.equal(dup.appended, false);
  assert.equal(dup.ledger.length, 1);
  let ledger = first.ledger;
  for (let i = 0; i < 5; i++)
    ledger = appendReviewLedger({ ledger, entry: { pr: 400 + i, head: `aaaaaa${i}`, verdict: 'pass' }, cap: 3 }).ledger;
  assert.equal(ledger.length, 3);
  assert.equal(first.ledger.length, 1);
});
t('full cycle plan combines detection + audit', () => {
  const r = planAutoReviewCycle({
    previous: [entry(364, 'aaaaaaa')],
    current: [entry(364, 'bbbbbbb'), entry(460, 'ddddddd')],
    reviewedKeys: ['460@ddddddd'],
  }, deps);
  assert.equal(r.ok, true);
  assert.deepEqual(r.queue.map(q => q.pr), [364]);
  assert.deepEqual([...r.watermarkAdvanceOnConfirm], ['364@bbbbbbb']);
  assert.equal(planAutoReviewCycle({ previous: [], current: [] }, {}).reason, 'deps-missing');
});
t('hostile input rejected without executing getters', () => {
  let called = 0;
  const evil = {};
  Object.defineProperty(evil, 'previous', { enumerable: true, get() { called++; throw new Error('boom'); } });
  assert.equal(planChangeDetection(evil).ok, false);
  assert.equal(called, 0);
  const sparse = [entry(364, 'aaaaaaa')]; sparse.length = 3;
  assert.equal(planChangeDetection({ previous: [], current: sparse }).ok, false);
  assert.equal(planChangeDetection({ previous: [], current: [{ ...entry(364, 'aaaaaaa'), pr: Number.MAX_VALUE }] }).ok, false);
  assert.equal(gradeFindings({ findings: [{ check: 'x', severity: 'info', evidence: 'e', suggestion: '', constructor: 1 }] }).ok, false);
});
console.log(`PASS ${n}/${n}`);
