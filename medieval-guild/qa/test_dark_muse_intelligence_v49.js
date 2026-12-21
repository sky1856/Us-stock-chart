// Dark Muse Engine v2.0.1 intelligence layer QA. Run: node <this file>
import assert from 'node:assert/strict';
import {
  BLOCK_META, COUNTEREXAMPLE_PATTERNS, ENGINE_VERSION, LIMITS,
  detectNovelPatterns, explainFinding, learnFromFeedback, patternSimilarity,
  planPatch, rankFindings, scoreFinding,
} from '../src/rpg/dark_muse_intelligence_v49.js';

let n = 0;
const PAT = Object.fromEntries(COUNTEREXAMPLE_PATTERNS.map((x) => [x.id, x]));
const ev = (id, extra = {}) => ({ patternId: id, tokens: [...PAT[id].tokens], evidence: { file: 'medieval-guild/src/rpg/example_v49.js', line: 42, excerpt: 'observed source excerpt' }, ...extra });
const t = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };

t('meta frozen, version 2.0.1, pure kind', () => {
  assert.equal(ENGINE_VERSION, '2.0.1');
  assert.equal(BLOCK_META.kind, 'pure');
  assert.ok(Object.isFrozen(BLOCK_META));
  assert.ok(COUNTEREXAMPLE_PATTERNS.length >= 16);
});
t('similarity: identical tokens = 1, disjoint = 0, deterministic', () => {
  const p = COUNTEREXAMPLE_PATTERNS[0];
  assert.equal(patternSimilarity({ patternId: p.id, tokens: [...p.tokens] }).similarity, 1);
  assert.equal(patternSimilarity({ patternId: p.id, tokens: ['zzz'] }).similarity, 0);
  const a = patternSimilarity({ patternId: p.id, tokens: [p.tokens[0]] });
  assert.deepEqual(a, patternSimilarity({ patternId: p.id, tokens: [p.tokens[0]] }));
});
t('unknown pattern fail-closed', () => {
  assert.equal(scoreFinding({ patternId: 'nope' }).ok, false);
  assert.equal(planPatch({ patternId: 'constructor' }).ok, false);
});
t('full match scores high confidence, reportable', () => {
  const r = scoreFinding(ev('external-receipt'));
  assert.equal(r.confidence, 1);
  assert.equal(r.severity, 'blocker');
  assert.equal(r.reportable, true);
});
t('comment/string/test suppression lowers confidence and severity', () => {
  const base = scoreFinding(ev('math-random'));
  const comment = scoreFinding(ev('math-random', { context: { inComment: true } }));
  const test = scoreFinding(ev('math-random', { context: { inTest: true } }));
  assert.ok(comment.confidence < test.confidence && test.confidence < base.confidence);
  assert.equal(comment.reportable, false);
  assert.deepEqual(comment.suppression, ['comment']);
});
t('payout/save/main impact raises severity, clamped at blocker', () => {
  const r = scoreFinding(ev('throw-convention', { context: { touchesPayout: true, touchesSave: true, touchesMain: true } }));
  assert.equal(r.baseSeverity, 'minor');
  assert.equal(r.severity, 'blocker');
  assert.deepEqual(r.impact, ['payout', 'save-data', 'main-game']);
});
t('learned weight scales confidence', () => {
  const low = scoreFinding(ev('dispose-leak', { weights: { 'dispose-leak': LIMITS.weightMin } }));
  const high = scoreFinding(ev('dispose-leak', { weights: { 'dispose-leak': 1 } }));
  assert.ok(low.confidence < high.confidence);
});
t('feedback learning adjusts and clamps, input not mutated', () => {
  const weights = { 'math-random': 2.95 };
  const r = learnFromFeedback({ weights, feedback: [
    { patternId: 'math-random', accepted: true, reviewId: 'rev-1', feedbackId: 'fb-1' },
    { patternId: 'math-random', accepted: true, reviewId: 'rev-1', feedbackId: 'fb-2' },
    { patternId: 'dispose-leak', accepted: false, reviewId: 'rev-1', feedbackId: 'fb-3' },
  ] });
  assert.equal(r.weights['math-random'], LIMITS.weightMax);
  assert.equal(r.weights['dispose-leak'], 0.9);
  assert.equal(weights['math-random'], 2.95);
  assert.equal(r.accepted, 2); assert.equal(r.rejected, 1);
  const floor = learnFromFeedback({ feedback: Array.from({ length: 20 }, (_, i) => ({ patternId: 'math-random', accepted: false, reviewId: 'rev-floor', feedbackId: `fb-${i}` })) });
  assert.equal(floor.weights['math-random'], LIMITS.weightMin);
});
t('bad feedback / weights rejected', () => {
  assert.equal(learnFromFeedback({ feedback: [{ patternId: 'x', accepted: true, reviewId: 'r', feedbackId: 'f' }] }).ok, false);
  assert.equal(scoreFinding(ev('math-random', { weights: { nope: 1 } })).ok, false);
  assert.equal(scoreFinding(ev('math-random', { weights: { 'math-random': Infinity } })).ok, false);
});
t('ranking: reportable blocker first, suppressed last, stable order', () => {
  const r = rankFindings({ findings: [
    ev('math-random', { context: { inComment: true } }),
    ev('version-conflict'),
    ev('duplicate-paid'),
  ] });
  assert.deepEqual(r.ranked.map((f) => f.patternId), ['duplicate-paid', 'version-conflict', 'math-random']);
  assert.equal(r.reportable, 2);
});
t('patch plan carries template, example, steps', () => {
  const r = planPatch({ patternId: 'decimal-silver' });
  assert.equal(r.template, 'integer-unit-ledger');
  assert.match(r.example, /287\.20896/);
  assert.equal(r.steps.length, 3);
});
t('novel patterns: frequency anomaly + prefix clusters', () => {
  const r = detectNovelPatterns({ observations: [
    { token: 'throw-new', count: 12, baseline: 2 },
    { token: 'throw-other', count: 9, baseline: 1 },
    { token: 'normal-token', count: 5, baseline: 5 },
    { token: 'tiny', count: 2, baseline: 0 },
  ] });
  assert.equal(r.anomalies.length, 2);
  assert.equal(r.clusters[0].prefix, 'throw');
  assert.equal(r.clusters[0].tokens.length, 2);
  assert.equal(detectNovelPatterns({ observations: [{ token: 'x', count: -1, baseline: 0 }] }).ok, false);
});
t('explanation has evidence chain with counterexample and template', () => {
  const r = explainFinding(ev('query-payout', { context: { touchesPayout: true } }));
  assert.ok(r.evidence.length >= 5);
  assert.match(r.evidence.join('\n'), /counterexample:/);
  assert.equal(r.template, 'query-never-pays');
});
t('throwing getter never executed', () => {
  let calls = 0;
  const evil = {};
  Object.defineProperty(evil, 'patternId', { enumerable: true, get() { calls++; throw new Error('boom'); } });
  assert.equal(scoreFinding(evil).ok, false);
  assert.equal(calls, 0);
});
t('sparse arrays, prototype keys, huge numbers rejected', () => {
  const sparse = []; sparse.length = 3;
  assert.equal(rankFindings({ findings: sparse }).ok, false);
  assert.equal(scoreFinding(JSON.parse('{"patternId":"math-random","context":{"__proto__":{}}}')).ok, false);
  assert.equal(detectNovelPatterns({ observations: [{ token: 'x', count: Number.MAX_VALUE, baseline: 0 }] }).ok, false);
  assert.equal(patternSimilarity({ patternId: 'math-random', tokens: sparse }).ok, false);
});
t('deterministic end to end', () => {
  const input = { findings: [ev('hidden-import'), ev('dispose-leak', { context: { inTest: true } })] };
  assert.deepEqual(rankFindings(input), rankFindings(input));
});

t('DOT: no evidence tokens -> hold, never major/reportable', () => {
  const r = scoreFinding({ patternId: 'throwing-getter' });
  assert.equal(r.status, 'hold'); assert.equal(r.similarity, 0); assert.equal(r.confidence, 0);
  assert.equal(r.reportable, false); assert.notEqual(r.severity, 'major');
  const noLoc = scoreFinding({ patternId: 'throwing-getter', tokens: [...PAT['throwing-getter'].tokens] });
  assert.equal(noLoc.status, 'hold'); assert.equal(noLoc.reportable, false);
  const ranked = rankFindings({ findings: [{ patternId: 'throwing-getter' }] });
  assert.equal(ranked.reportable, 0);
});
t('DOT: feedback retransmission applied once (reviewId+feedbackId)', () => {
  const fb = [{ patternId: 'math-random', accepted: true, reviewId: 'rev-9', feedbackId: 'fb-9' }];
  const first = learnFromFeedback({ feedback: fb });
  assert.equal(first.weights['math-random'], 1.1);
  const again = learnFromFeedback({ weights: first.weights, processedFeedbackIds: first.processedFeedbackIds, feedback: fb });
  assert.equal(again.weights['math-random'], 1.1);
  assert.equal(again.duplicates, 1); assert.equal(again.accepted, 0);
  const dupBatch = learnFromFeedback({ feedback: [...fb, ...fb] });
  assert.equal(dupBatch.weights['math-random'], 1.1); assert.equal(dupBatch.duplicates, 1);
  assert.equal(learnFromFeedback({ feedback: [{ patternId: 'math-random', accepted: true }] }).ok, false);
});

console.log(`\n${n}/${n} PASS`);
