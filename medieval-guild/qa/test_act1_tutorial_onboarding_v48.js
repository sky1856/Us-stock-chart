// EEE4 QA: 튜토리얼 온보딩 5단계 순수 로직
import assert from 'node:assert/strict';
import {
  TUTORIAL_STEPS, TUTORIAL_RECORD, validateCatalog, validateStep, getStep, listSteps,
  createInitialState, planGuide, planCompleteStep, planSkipStep, receiptIdFor,
} from '../src/rpg/act1_tutorial_onboarding_v48.js';

let pass = 0;
function check(name, fn) { fn(); pass += 1; console.log(`ok ${pass} - ${name}`); }

const evidenceFor = (step) => ({ type: step.evidenceType, target: step.evidenceTarget });

check('catalog valid, 5 steps linear', () => {
  assert.equal(validateCatalog().ok, true);
  assert.equal(listSteps().length, 5);
  assert.deepEqual(TUTORIAL_STEPS.map((s) => s.id),
    ['first_login', 'equip_weapon', 'town_preparation', 'gate_departure', 'first_combat']);
});

check('full run completes with rewards and record', () => {
  let state = createInitialState();
  let silver = 0; let xp = 0; let last = null;
  for (const step of TUTORIAL_STEPS) {
    const guide = planGuide(state);
    assert.equal(guide.ok, true);
    assert.equal(guide.nextStep.id, step.id);
    last = planCompleteStep({ state, stepId: step.id, evidence: evidenceFor(step) });
    assert.equal(last.ok, true, step.id);
    assert.equal(last.duplicate, false);
    silver += last.silver; xp += last.xp;
    state = last.nextState;
  }
  assert.equal(silver, 150);
  assert.equal(xp, 130);
  assert.equal(last.record, TUTORIAL_RECORD);
  const guide = planGuide(state);
  assert.equal(guide.done, true);
  assert.equal(guide.record, TUTORIAL_RECORD);
});

check('reconnect duplicate pays 0', () => {
  let state = createInitialState();
  const first = planCompleteStep({ state, stepId: 'first_login', evidence: evidenceFor(getStep('first_login')) });
  state = JSON.parse(JSON.stringify(first.nextState)); // 저장→재접속
  const again = planCompleteStep({ state, stepId: 'first_login', evidence: evidenceFor(getStep('first_login')) });
  assert.equal(again.ok, true);
  assert.equal(again.duplicate, true);
  assert.equal(again.silver + again.xp, 0);
});

check('locked step and evidence mismatch rejected', () => {
  const state = createInitialState();
  assert.equal(planCompleteStep({ state, stepId: 'first_combat', evidence: evidenceFor(getStep('first_combat')) }).ok, false);
  assert.equal(planCompleteStep({ state, stepId: 'first_login', evidence: { type: 'defeat', target: 'goddess_descent' } }).ok, false);
  assert.equal(planCompleteStep({ state, stepId: 'first_login', evidence: { type: 'confirm', target: 'ash_gate' } }).ok, false);
  assert.equal(planCompleteStep({ state, stepId: 'constructor', evidence: evidenceFor(getStep('first_login')) }).ok, false);
});

check('skip policy: skippable only, no reward', () => {
  let state = createInitialState();
  const skipped = planSkipStep({ state, stepId: 'first_login' });
  assert.equal(skipped.ok, true);
  assert.equal(skipped.silver + skipped.xp, 0);
  state = skipped.nextState;
  assert.equal(planSkipStep({ state, stepId: 'equip_weapon' }).ok, false);
  const equip = planCompleteStep({ state, stepId: 'equip_weapon', evidence: evidenceFor(getStep('equip_weapon')) });
  state = equip.nextState;
  assert.equal(planSkipStep({ state, stepId: 'town_preparation' }).ok, true);
});

check('forged state rejected: non-prefix, receipt mismatch, duplicate receipts', () => {
  assert.equal(planGuide({ completedStepIds: ['equip_weapon'], claimedReceiptIds: ['tutorial:equip_weapon'] }).ok, false);
  assert.equal(planGuide({ completedStepIds: ['first_login'], claimedReceiptIds: [] }).ok, false);
  assert.equal(planGuide({ completedStepIds: ['first_login'], claimedReceiptIds: ['tutorial:equip_weapon'] }).ok, false);
  assert.equal(planGuide({ completedStepIds: [], claimedReceiptIds: ['x', 'x'] }).ok, false);
  // 타 시스템 영수증은 무시
  assert.equal(planGuide({ completedStepIds: [], claimedReceiptIds: ['boss_defeat:blood_lord'] }).ok, true);
});

check('external receiptId injection rejected', () => {
  const state = createInitialState();
  const r = planCompleteStep({ state, stepId: 'first_login', evidence: evidenceFor(getStep('first_login')), receiptId: 'tutorial:fake' });
  assert.equal(r.ok, false);
  assert.equal(receiptIdFor('first_login'), 'tutorial:first_login');
  assert.equal(receiptIdFor('nope'), null);
});

check('throwing getter never executed, sparse rejected', () => {
  let calls = 0;
  const evil = {};
  Object.defineProperty(evil, 'state', { enumerable: true, get() { calls += 1; throw new Error('boom'); } });
  assert.equal(planCompleteStep(evil).ok, false);
  assert.equal(calls, 0);
  const sparse = { completedStepIds: [,], claimedReceiptIds: [] }; // eslint-disable-line no-sparse-arrays
  assert.equal(planGuide(sparse).ok, false);
});

check('tampered step spec rejected', () => {
  const step = { ...getStep('first_combat'), silver: 999999 };
  assert.equal(validateStep(step).ok, false);
  const huge = { ...getStep('first_combat'), xp: Number.MAX_VALUE };
  assert.equal(validateStep(huge).ok, false);
  assert.equal(validateCatalog(TUTORIAL_STEPS.slice().reverse()).ok, false);
});

check('ledger cap fail-closed', () => {
  const claimedReceiptIds = Array.from({ length: 1000 }, (_, i) => `other:${i}`);
  const state = { completedStepIds: [], claimedReceiptIds };
  const r = planCompleteStep({ state, stepId: 'first_login', evidence: evidenceFor(getStep('first_login')) });
  assert.equal(r.ok, false);
  assert.equal(r.silver + r.xp, 0);
});

console.log(`\nEEE4 QA: ${pass} pass, 0 fail`);
