import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ACT1_STEPS,
  HOST_EVENT_KINDS,
  MODULE_VERSION,
  RECEIPT_NAMESPACES,
  advanceAct1StoryStep,
  createAct1StoryState,
  evolveGoddessLantern,
  validateAct1StoryState,
} from '../ai_act1_story_unlock_v1.js';

const clone = (value) => structuredClone(value);

function freshState(saveRevision = 41) {
  const created = createAct1StoryState({
    accountId: 'account-1',
    saveId: 'save-1',
    saveRevision,
  });
  assert.equal(created.ok, true);
  return created.state;
}

// Simulates trusted host code issuing an event from its own ledger/save head.
// The receipt is the client-visible claim; hostContext is not copied from it.
function issueStory(state, targetStep, options = {}) {
  const payload = {
    namespace: RECEIPT_NAMESPACES.story,
    receiptId: options.receiptId ?? `story-receipt-${targetStep}`,
    hostEventId: options.hostEventId ?? `story-event-${targetStep}`,
    kind: ACT1_STEPS[targetStep - 1].id,
    accountId: state.accountId,
    saveId: state.saveId,
    expectedSaveRevision: state.saveRevision,
    expectedStateDigest: state.stateDigest,
    fromStep: targetStep - 1,
    toStep: targetStep,
    fromStage: 0,
    toStage: targetStep === 3 ? 1 : 0,
    bossId: null,
    emberId: null,
    ...(options.payloadOverrides ?? {}),
  };
  const event = { ...payload, ...(options.eventOverrides ?? {}) };
  return {
    payload,
    receipt: { ...payload, verified: options.verified ?? true },
    hostContext: {
      accountId: state.accountId,
      saveId: state.saveId,
      saveRevision: state.saveRevision,
      stateDigest: state.stateDigest,
      event,
      ...(options.hostOverrides ?? {}),
    },
  };
}

function issueLantern(state, targetStage, options = {}) {
  const payload = {
    namespace: RECEIPT_NAMESPACES.lantern,
    receiptId: options.receiptId ?? `lantern-receipt-${targetStage}`,
    hostEventId: options.hostEventId ?? `lantern-event-${targetStage}`,
    kind: HOST_EVENT_KINDS.bossEmberAbsorbed,
    accountId: state.accountId,
    saveId: state.saveId,
    expectedSaveRevision: state.saveRevision,
    expectedStateDigest: state.stateDigest,
    fromStep: 3,
    toStep: 3,
    fromStage: targetStage - 1,
    toStage: targetStage,
    bossId: options.bossId ?? `boss-${targetStage}`,
    emberId: options.emberId ?? `ember-${targetStage}`,
    ...(options.payloadOverrides ?? {}),
  };
  const event = { ...payload, ...(options.eventOverrides ?? {}) };
  return {
    payload,
    receipt: { ...payload, verified: options.verified ?? true },
    hostContext: {
      accountId: state.accountId,
      saveId: state.saveId,
      saveRevision: state.saveRevision,
      stateDigest: state.stateDigest,
      event,
      ...(options.hostOverrides ?? {}),
    },
  };
}

function assertRejectedUnchanged(result, state, reason) {
  assert.equal(result.ok, false);
  assert.equal(result.changed, false);
  assert.equal(result.idempotent, false);
  assert.equal(result.reward, null);
  assert.equal(result.commit, null);
  assert.strictEqual(result.state, state);
  if (reason) assert.equal(result.reason, reason);
}

function advanceLegit(state, targetStep, options) {
  const issued = issueStory(state, targetStep, options);
  const result = advanceAct1StoryStep(state, targetStep, issued.receipt, issued.hostContext);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.changed, true);
  return { ...issued, result, state: result.state };
}

function evolveLegit(state, targetStage, options) {
  const issued = issueLantern(state, targetStage, options);
  const result = evolveGoddessLantern(state, targetStage, issued.receipt, issued.hostContext);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.changed, true);
  return { ...issued, result, state: result.state };
}

function legitToLanternStage1(optionsByStep = {}) {
  let state = freshState();
  const issued = [];
  for (const step of [1, 2, 3]) {
    const next = advanceLegit(state, step, optionsByStep[step]);
    issued.push(next);
    state = next.state;
  }
  return { state, issued };
}

test('v1.1.0 state creation requires an explicit account/save/revision binding', () => {
  assert.equal(MODULE_VERSION, '1.2.0');
  for (const binding of [
    undefined,
    {},
    { accountId: 'account-1', saveId: 'save-1' },
    { accountId: '', saveId: 'save-1', saveRevision: 0 },
    { accountId: 'account-1', saveId: 'save-1', saveRevision: -1 },
    { accountId: 'account-1', saveId: 'save-1', saveRevision: 1.5 },
    { accountId: 'account-1', saveId: 'save-1', saveRevision: 0, extra: true },
  ]) {
    const result = createAct1StoryState(binding);
    assert.equal(result.ok, false);
    assert.equal(result.state, null);
  }

  const state = freshState(41);
  assert.equal(state.accountId, 'account-1');
  assert.equal(state.saveId, 'save-1');
  assert.equal(state.initialSaveRevision, 41);
  assert.equal(state.saveRevision, 41);
  assert.equal(validateAct1StoryState(state).ok, true);
});

test('DOT P0: three verified:false receipts cannot unlock 1->3, even with matching host-shaped payloads', () => {
  const state = freshState();

  for (const step of [1, 2, 3]) {
    const issued = issueStory(state, step, { verified: false });
    assertRejectedUnchanged(
      advanceAct1StoryStep(state, step, issued.receipt, issued.hostContext),
      state,
      'RECEIPT_NOT_VERIFIED',
    );
  }

  assert.equal(state.completedStep, 0);
  assert.deepEqual(state.unlockedSkills, []);
  assert.equal(state.lanternStage, 0);
  assert.deepEqual(state.consumedReceipts, []);
});

test('verified:true is not evidence: fabricated story receipts without a matching host event are blocked', () => {
  const state = freshState();
  const issued = issueStory(state, 1);

  assertRejectedUnchanged(
    advanceAct1StoryStep(state, 1, issued.receipt, undefined),
    state,
    'HOST_EVENT_REQUIRED',
  );
  assertRejectedUnchanged(
    advanceAct1StoryStep(state, 1, issued.receipt, {
      ...issued.hostContext,
      event: { ...issued.hostContext.event, hostEventId: 'some-other-host-event' },
    }),
    state,
    'HOST_EVENT_PAYLOAD_MISMATCH',
  );
  assertRejectedUnchanged(
    advanceAct1StoryStep(state, 1, { ...issued.receipt, verified: 'true' }, issued.hostContext),
    state,
    'INVALID_VERIFIED_FLAG',
  );

  // Failed attempts consumed nothing: the genuine host-bound claim still works.
  const legit = advanceAct1StoryStep(state, 1, issued.receipt, issued.hostContext);
  assert.equal(legit.ok, true);
  assert.deepEqual(legit.state.unlockedSkills, ['basic_attack']);
});

test('host-bound story chain commits skill, lantern grant, receipt, and revision atomically', () => {
  let state = freshState(41);
  const expectedSkills = [
    ['basic_attack'],
    ['basic_attack', 'primary_9oclock'],
    ['basic_attack', 'primary_9oclock', 'ultimate_12oclock'],
  ];

  for (const step of [1, 2, 3]) {
    const before = state;
    const next = advanceLegit(state, step);
    state = next.state;
    assert.deepEqual(state.unlockedSkills, expectedSkills[step - 1]);
    assert.equal(state.completedStep, step);
    assert.equal(state.saveRevision, before.saveRevision + 1);
    assert.equal(state.consumedReceipts.length, step);
    assert.equal(next.result.commit.expectedSaveRevision, before.saveRevision);
    assert.equal(next.result.commit.nextSaveRevision, state.saveRevision);
    assert.equal(next.result.commit.expectedStateDigest, before.stateDigest);
    assert.equal(next.result.commit.nextStateDigest, state.stateDigest);
    assert.equal(next.result.reward.skillId, ACT1_STEPS[step - 1].unlocksSkill);
    assert.equal(validateAct1StoryState(state).ok, true);
  }

  // Step 3 grants ultimate + lantern stage 1 in the same returned state.
  assert.equal(state.lanternStage, 1);
  assert.equal(state.lanternStageId, 'dying_ember');
  assert.equal(state.saveRevision, 44);
});

test('DOT P0: fabricated emberId/receiptId cannot evolve lantern to stage 2', () => {
  const { state } = legitToLanternStage1();
  const fabricated = issueLantern(state, 2, {
    receiptId: 'fabricated-receipt',
    hostEventId: 'fabricated-event',
    bossId: 'fabricated-boss',
    emberId: 'fabricated-ember',
  });

  assertRejectedUnchanged(
    evolveGoddessLantern(state, 2, fabricated.receipt, undefined),
    state,
    'HOST_EVENT_REQUIRED',
  );
  assertRejectedUnchanged(
    evolveGoddessLantern(state, 2, { ...fabricated.receipt, verified: false }, fabricated.hostContext),
    state,
    'RECEIPT_NOT_VERIFIED',
  );

  const mismatches = [
    [{ eventOverrides: { emberId: 'real-ember' } }, 'HOST_EVENT_PAYLOAD_MISMATCH'],
    [{ eventOverrides: { bossId: 'real-boss' } }, 'HOST_EVENT_PAYLOAD_MISMATCH'],
    [{ eventOverrides: { receiptId: 'real-receipt' } }, 'HOST_EVENT_PAYLOAD_MISMATCH'],
    [{ payloadOverrides: { accountId: 'other-account' }, eventOverrides: { accountId: 'other-account' } }, 'ACCOUNT_MISMATCH'],
    [{ payloadOverrides: { saveId: 'other-save' }, eventOverrides: { saveId: 'other-save' } }, 'SAVE_MISMATCH'],
    [{ payloadOverrides: { expectedSaveRevision: state.saveRevision - 1 }, eventOverrides: { expectedSaveRevision: state.saveRevision - 1 } }, 'SAVE_REVISION_MISMATCH'],
    [{ payloadOverrides: { expectedStateDigest: '0000000000000000' }, eventOverrides: { expectedStateDigest: '0000000000000000' } }, 'STATE_DIGEST_MISMATCH'],
    [{ hostOverrides: { saveRevision: state.saveRevision + 1 } }, 'HOST_SAVE_REVISION_MISMATCH'],
    [{ hostOverrides: { stateDigest: '0000000000000000' } }, 'HOST_STATE_DIGEST_MISMATCH'],
  ];
  for (const [options, reason] of mismatches) {
    const attempt = issueLantern(state, 2, {
      receiptId: 'fabricated-receipt',
      hostEventId: 'fabricated-event',
      bossId: 'fabricated-boss',
      emberId: 'fabricated-ember',
      ...options,
    });
    assertRejectedUnchanged(
      evolveGoddessLantern(state, 2, attempt.receipt, attempt.hostContext),
      state,
      reason,
    );
  }

  assert.equal(state.lanternStage, 1);
  assert.deepEqual(state.absorbedEmberIds, []);
  assert.deepEqual(state.absorbedBossIds, []);

  // No invalid attempt consumed the IDs; a genuine host boss event can commit.
  const legit = evolveGoddessLantern(state, 2, fabricated.receipt, fabricated.hostContext);
  assert.equal(legit.ok, true);
  assert.equal(legit.state.lanternStage, 2);
  assert.equal(legit.reward.bossId, 'fabricated-boss');
  assert.equal(legit.reward.emberId, 'fabricated-ember');
});

test('receipt namespaces are separate, while same-namespace payload replay conflicts fail closed', () => {
  const { state: stage1 } = legitToLanternStage1({
    1: { receiptId: 'shared-receipt-id', hostEventId: 'story-event-shared' },
  });

  // Same raw receiptId in the lantern namespace is a different receipt.
  const stage2 = evolveLegit(stage1, 2, {
    receiptId: 'shared-receipt-id',
    hostEventId: 'lantern-event-shared',
    bossId: 'boss-alpha',
    emberId: 'ember-alpha',
  });
  assert.equal(stage2.state.lanternStage, 2);
  assert.deepEqual(
    stage2.state.consumedReceipts.map((record) => [record.namespace, record.receiptId]),
    [
      ['act1_story', 'shared-receipt-id'],
      ['act1_story', 'story-receipt-2'],
      ['act1_story', 'story-receipt-3'],
      ['goddess_lantern', 'shared-receipt-id'],
    ],
  );

  // Exact replay against the current host head: idempotent, no second reward.
  const replayHost = {
    accountId: stage2.state.accountId,
    saveId: stage2.state.saveId,
    saveRevision: stage2.state.saveRevision,
    stateDigest: stage2.state.stateDigest,
    event: stage2.payload,
  };
  const replay = evolveGoddessLantern(stage2.state, 2, stage2.receipt, replayHost);
  assert.equal(replay.ok, true);
  assert.equal(replay.idempotent, true);
  assert.equal(replay.changed, false);
  assert.equal(replay.reward, null);
  assert.strictEqual(replay.state, stage2.state);

  // Same namespaced receipt ID with altered boss/ember payload is a conflict,
  // even if a host-shaped event is presented for the altered payload.
  const altered = issueLantern(stage2.state, 3, {
    receiptId: 'shared-receipt-id',
    hostEventId: 'lantern-event-3',
    bossId: 'boss-beta',
    emberId: 'ember-beta',
  });
  assertRejectedUnchanged(
    evolveGoddessLantern(stage2.state, 3, altered.receipt, altered.hostContext),
    stage2.state,
    'RECEIPT_PAYLOAD_CONFLICT',
  );

  // Same host event ID with a different receipt payload is also a conflict.
  const alteredEvent = issueLantern(stage2.state, 3, {
    receiptId: 'lantern-receipt-3',
    hostEventId: 'lantern-event-shared',
    bossId: 'boss-beta',
    emberId: 'ember-beta',
  });
  assertRejectedUnchanged(
    evolveGoddessLantern(stage2.state, 3, alteredEvent.receipt, alteredEvent.hostContext),
    stage2.state,
    'HOST_EVENT_PAYLOAD_CONFLICT',
  );
});

test('boss and ember are single-use across lantern stages; a distinct boss event reaches stage 3', () => {
  const { state: stage1 } = legitToLanternStage1();
  const stage2 = evolveLegit(stage1, 2, { bossId: 'boss-alpha', emberId: 'ember-alpha' });

  const reuseEmber = issueLantern(stage2.state, 3, { bossId: 'boss-beta', emberId: 'ember-alpha' });
  assertRejectedUnchanged(
    evolveGoddessLantern(stage2.state, 3, reuseEmber.receipt, reuseEmber.hostContext),
    stage2.state,
    'EMBER_ALREADY_ABSORBED',
  );

  const reuseBoss = issueLantern(stage2.state, 3, { bossId: 'boss-alpha', emberId: 'ember-beta' });
  assertRejectedUnchanged(
    evolveGoddessLantern(stage2.state, 3, reuseBoss.receipt, reuseBoss.hostContext),
    stage2.state,
    'BOSS_EMBER_ALREADY_CLAIMED',
  );

  const stage3 = evolveLegit(stage2.state, 3, { bossId: 'boss-beta', emberId: 'ember-beta' });
  assert.equal(stage3.state.lanternStage, 3);
  assert.equal(stage3.state.lanternStageId, 'goddess_heart');
  assert.deepEqual(stage3.state.absorbedBossIds, ['boss-alpha', 'boss-beta']);
  assert.deepEqual(stage3.state.absorbedEmberIds, ['ember-alpha', 'ember-beta']);
  assert.equal(validateAct1StoryState(stage3.state).ok, true);
});

test('order, skip, regression, and non-exact duplicate requests change nothing', () => {
  const initial = freshState();
  const skipStory = issueStory(initial, 2);
  assertRejectedUnchanged(
    advanceAct1StoryStep(initial, 2, skipStory.receipt, skipStory.hostContext),
    initial,
    'STEP_ORDER_VIOLATION',
  );

  const { state: stage1, issued } = legitToLanternStage1();
  const duplicateStep = issueStory(stage1, 3, {
    receiptId: 'another-step-3-receipt',
    hostEventId: 'another-step-3-event',
  });
  assertRejectedUnchanged(
    advanceAct1StoryStep(stage1, 3, duplicateStep.receipt, duplicateStep.hostContext),
    stage1,
    'STEP_ALREADY_COMPLETED',
  );

  const skipLantern = issueLantern(stage1, 3);
  assertRejectedUnchanged(
    evolveGoddessLantern(stage1, 3, skipLantern.receipt, skipLantern.hostContext),
    stage1,
    'LANTERN_SKIP_BLOCKED',
  );

  const stage2 = evolveLegit(stage1, 2).state;
  const regression = issueLantern(stage2, 1, {
    receiptId: 'regression-receipt',
    hostEventId: 'regression-event',
    bossId: 'boss-regression',
    emberId: 'ember-regression',
  });
  assertRejectedUnchanged(
    evolveGoddessLantern(stage2, 1, regression.receipt, regression.hostContext),
    stage2,
    'LANTERN_REGRESSION_BLOCKED',
  );

  // Exact story replay remains idempotent after later lantern evolution.
  const step3 = issued[2];
  const replay = advanceAct1StoryStep(stage2, 3, step3.receipt, {
    accountId: stage2.accountId,
    saveId: stage2.saveId,
    saveRevision: stage2.saveRevision,
    stateDigest: stage2.stateDigest,
    event: step3.payload,
  });
  assert.equal(replay.ok, true);
  assert.equal(replay.idempotent, true);
  assert.equal(replay.reward, null);
  assert.strictEqual(replay.state, stage2);
});

test('tampered or inconsistent state fails closed without throwing or mutating it', () => {
  const { state } = legitToLanternStage1();
  const issued = issueLantern(state, 2);

  const tamperedStates = [
    { ...clone(state), completedStep: 2 },
    { ...clone(state), unlockedSkills: ['basic_attack'] },
    { ...clone(state), lanternStage: 2 },
    { ...clone(state), lanternStageLabelKo: '성화의 등불' },
    { ...clone(state), saveRevision: state.saveRevision + 1 },
    { ...clone(state), accountId: 'other-account' },
    { ...clone(state), stateDigest: '0000000000000000' },
    { ...clone(state), extra: true },
  ];
  const recordTampered = clone(state);
  recordTampered.consumedReceipts[2].receiptId = 'tampered-receipt';
  tamperedStates.push(recordTampered);

  for (const tampered of tamperedStates) {
    assert.equal(validateAct1StoryState(tampered).ok, false);
    const result = evolveGoddessLantern(tampered, 2, issued.receipt, issued.hostContext);
    assertRejectedUnchanged(result, tampered);
  }

  let getterCalls = 0;
  const getterState = clone(state);
  Object.defineProperty(getterState, 'completedStep', {
    enumerable: true,
    get() {
      getterCalls += 1;
      return 3;
    },
  });
  assertRejectedUnchanged(
    evolveGoddessLantern(getterState, 2, issued.receipt, issued.hostContext),
    getterState,
    'INVALID_STATE',
  );
  assert.equal(getterCalls, 0);
});

test('strict payload shape: extra fields and receipt getters are rejected without invocation', () => {
  const state = freshState();
  const issued = issueStory(state, 1);

  assertRejectedUnchanged(
    advanceAct1StoryStep(state, 1, { ...issued.receipt, rewardOverride: 'ultimate_12oclock' }, issued.hostContext),
    state,
    'INVALID_RECEIPT_PAYLOAD',
  );
  assertRejectedUnchanged(
    advanceAct1StoryStep(state, 1, issued.receipt, {
      ...issued.hostContext,
      event: { ...issued.hostContext.event, timestamp: 123 },
    }),
    state,
    'HOST_EVENT_REQUIRED',
  );

  let getterCalls = 0;
  const getterReceipt = { ...issued.receipt };
  Object.defineProperty(getterReceipt, 'verified', {
    enumerable: true,
    get() {
      getterCalls += 1;
      return true;
    },
  });
  assertRejectedUnchanged(
    advanceAct1StoryStep(state, 1, getterReceipt, issued.hostContext),
    state,
    'INVALID_RECEIPT_PAYLOAD',
  );
  assert.equal(getterCalls, 0);
});

test('stale cloned branch cannot commit against the newer host save head', () => {
  const initial = freshState();
  const branch = advanceLegit(initial, 1);
  const staleIssued = issueStory(initial, 1, {
    receiptId: 'stale-receipt',
    hostEventId: 'stale-event',
  });

  // Old state + new host head: revision/digest no longer agree.
  assertRejectedUnchanged(
    advanceAct1StoryStep(initial, 1, staleIssued.receipt, {
      accountId: branch.state.accountId,
      saveId: branch.state.saveId,
      saveRevision: branch.state.saveRevision,
      stateDigest: branch.state.stateDigest,
      event: staleIssued.payload,
    }),
    initial,
    'HOST_SAVE_REVISION_MISMATCH',
  );

  // New state + event issued for the old pre-state: payload binding fails.
  assertRejectedUnchanged(
    advanceAct1StoryStep(branch.state, 1, staleIssued.receipt, {
      accountId: branch.state.accountId,
      saveId: branch.state.saveId,
      saveRevision: branch.state.saveRevision,
      stateDigest: branch.state.stateDigest,
      event: staleIssued.payload,
    }),
    branch.state,
    'STEP_ALREADY_COMPLETED',
  );
});


// --- DOT 8090573428: COMMITTED is a candidate until host CAS ----------------
test('DOT: story transition is COMMIT_CANDIDATE with verified/applied false', () => {
  const state = freshState();
  const { result } = advanceLegit(state, 1);
  assert.equal(result.reason, 'COMMIT_CANDIDATE');
  assert.equal(result.verified, false);
  assert.equal(result.applied, false);
  assert.equal(result.candidate, true);
  assert.equal(result.requiresHostCas, true);
  assert.equal(result.rewardStatus, 'candidate_until_host_cas');
  assert.ok(result.reward);
  assert.ok(result.commit);
});
