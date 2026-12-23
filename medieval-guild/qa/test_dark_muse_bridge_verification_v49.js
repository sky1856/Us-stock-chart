// QA — Dark Muse Engine v4.2.2 bridge verification. Node, no deps.
import assert from 'node:assert';
import { ENGINE_VERSION, BLOCK_META, BRIDGE_VERIFICATION_PLAN,
  evaluateStageEvidence, evaluateBridgeVerification, planIsolation }
  from '../src/rpg/dark_muse_bridge_verification_v49.js';

let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const SHA = 'a'.repeat(40), SHA2 = 'b'.repeat(40);
const exp = { pr: 471, headSha: SHA };
const ev = (stageId, checks, extra = {}) =>
  ({ stageId, pr: 471, headSha: SHA, sourceRef: 'github:comment:1', checks, ...extra });
const full = {
  'github-ci-records': { pr: true, headSha: true, reviewerAccountId: true, requiredTestIds: true, sourceRef: true },
  'bridge-parent-isolation': { parentInitFailChildBlocked: true, independentModuleRuns: true, throwConverted: true },
  'dependency-dispose': { reverseDisposeOrder: true, disposeIdempotent: true, sharedResourceReleased: true },
  'mobile-long-run': { deviceRecord: true, frameBudgetHeld: true, vramCapHeld: true, leakZero: true },
};

t('version/meta', () => { assert.equal(ENGINE_VERSION, '4.2.2'); assert.equal(BLOCK_META.kind, 'pure'); });
t('plan 4 stages', () => assert.equal(BRIDGE_VERIFICATION_PLAN.stages.length, 4));
t('stage complete', () => assert.equal(evaluateStageEvidence(ev('github-ci-records', full['github-ci-records']), exp).ok, true));
t('stale head holds', () => assert.equal(evaluateStageEvidence(ev('github-ci-records', full['github-ci-records'], { headSha: SHA2 }), exp).ok, false));
t('self-report no source holds', () => assert.equal(evaluateStageEvidence(ev('github-ci-records', full['github-ci-records'], { sourceRef: '' }), exp).ok, false));
t('missing check listed', () => {
  const r = evaluateStageEvidence(ev('mobile-long-run', { deviceRecord: true }), exp);
  assert.equal(r.ok, false); assert.ok(r.missing.includes('leakZero'));
});
t('unknown stage holds', () => assert.equal(evaluateStageEvidence(ev('nope', {}), exp).ok, false));
t('getter not executed', () => {
  let ran = false; const evil = { stageId: 'github-ci-records', pr: 471, headSha: SHA, sourceRef: 'x' };
  Object.defineProperty(evil, 'checks', { get() { ran = true; return {}; } });
  assert.equal(evaluateStageEvidence(evil, exp).ok, false); assert.equal(ran, false);
});
t('all stages complete but never finalPass', () => {
  const r = evaluateBridgeVerification({ ...exp, evidence: Object.entries(full).map(([s, c]) => ev(s, c)) });
  assert.equal(r.complete, true); assert.equal(r.finalPass, false); assert.equal(r.mergeAllowed, false);
});
t('missing device stage holds', () => {
  const list = Object.entries(full).filter(([s]) => s !== 'mobile-long-run').map(([s, c]) => ev(s, c));
  assert.equal(evaluateBridgeVerification({ ...exp, evidence: list }).complete, false);
});
t('sparse evidence rejected', () => {
  const list = []; list.length = 2;
  assert.equal(evaluateBridgeVerification({ ...exp, evidence: list }).ok, false);
});
t('parent fail blocks child not independent', () => {
  const r = planIsolation([
    { id: 'bridge', deps: [] }, { id: 'child', deps: ['bridge'] },
    { id: 'grandchild', deps: ['child'] }, { id: 'solo', deps: [] },
  ], ['bridge']);
  assert.deepEqual(r.blocked, ['bridge', 'child', 'grandchild']);
  assert.deepEqual(r.running, ['solo']);
});
t('dispose reverse of init', () => {
  const r = planIsolation([{ id: 'a', deps: [] }, { id: 'b', deps: ['a'] }], []);
  assert.deepEqual(r.initOrder, ['a', 'b']); assert.deepEqual(r.disposeOrder, ['b', 'a']);
});
t('cycle fail-closed', () => assert.equal(planIsolation([{ id: 'a', deps: ['b'] }, { id: 'b', deps: ['a'] }], []).ok, false));
t('unknown dep fail-closed', () => assert.equal(planIsolation([{ id: 'a', deps: ['ghost'] }], []).ok, false));

t('blank sourceRef all stages holds', () => {
  const list = Object.entries(full).map(([s, c]) => ev(s, c, { sourceRef: ' ' }));
  const r = evaluateBridgeVerification({ ...exp, evidence: list });
  assert.equal(r.complete, false); assert.equal(r.finalPass, false);
});
t('null extra record holds', () => {
  const list = [...Object.entries(full).map(([s, c]) => ev(s, c)), null];
  const r = evaluateBridgeVerification({ ...exp, evidence: list });
  assert.equal(r.complete, false); assert.equal(r.invalidRecords, 1);
});
t('unknown stage extra record holds', () => {
  const list = [...Object.entries(full).map(([s, c]) => ev(s, c)), ev('nope', {})];
  const r = evaluateBridgeVerification({ ...exp, evidence: list });
  assert.equal(r.complete, false); assert.equal(r.invalidRecords, 1);
  assert.equal(r.mergeAllowed, false);
});

t('malformed before valid still holds (DOT 7978752828)', () => {
  const good = Object.entries(full).map(([s, c]) => ev(s, c));
  const bad = { ...good[0], checks: null };
  const r = evaluateBridgeVerification({ ...exp, evidence: [bad, ...good] });
  assert.equal(r.complete, false); assert.equal(r.invalidRecords, 1);
});
t('malformed after valid holds', () => {
  const good = Object.entries(full).map(([s, c]) => ev(s, c));
  const bad = { ...good[0], checks: null };
  const r = evaluateBridgeVerification({ ...exp, evidence: [...good, bad] });
  assert.equal(r.complete, false); assert.equal(r.invalidRecords, 1);
});
t('getter-checks malformed before valid holds, getter not run', () => {
  const good = Object.entries(full).map(([s, c]) => ev(s, c));
  let ran = false; const evil = { ...good[0] };
  Object.defineProperty(evil, 'checks', { get() { ran = true; return {}; } });
  const r = evaluateBridgeVerification({ ...exp, evidence: [evil, ...good] });
  assert.equal(r.complete, false); assert.equal(r.invalidRecords, 1); assert.equal(ran, false);
});
t('stale well-formed superseded by later valid', () => {
  const good = Object.entries(full).map(([s, c]) => ev(s, c));
  const stale = { ...good[0], headSha: SHA2 };
  const r = evaluateBridgeVerification({ ...exp, evidence: [stale, ...good] });
  assert.equal(r.complete, true); assert.equal(r.invalidRecords, 0);
  assert.equal(r.finalPass, false); assert.equal(r.mergeAllowed, false);
});
t('incomplete well-formed superseded by later valid', () => {
  const good = Object.entries(full).map(([s, c]) => ev(s, c));
  const partial = ev('github-ci-records', { pr: true });
  const r = evaluateBridgeVerification({ ...exp, evidence: [partial, ...good] });
  assert.equal(r.complete, true); assert.equal(r.invalidRecords, 0);
});
console.log(`PASS ${n}/${n}`);
