import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION, QUESTS, listQuests, getQuest, createState, validateState,
  getAvailable, acceptQuest, recordProgress, turnInQuest,
  failQuest, retryQuest, abandonQuest, summarize,
} from '../modules/act1_subquest_pack_v1.js';

const ctx = (over = {}) => ({ act: 1, level: 5, flags: ['met_smith', 'met_healer'], ...over });

function completeQuest(state, questId, choiceId) {
  const quest = getQuest(questId);
  let current = acceptQuest(state, questId, ctx());
  assert.equal(current.ok, true, `accept ${questId}`);
  let s = current.state;
  for (const step of quest.steps) {
    const r = recordProgress(s, questId, { kind: step.kind, targetId: step.targetId, amount: step.count });
    assert.equal(r.ok, true, `step ${step.id}`);
    s = r.state;
  }
  assert.equal(s.quests[questId].status, 'ready');
  const done = turnInQuest(s, questId, choiceId);
  assert.equal(done.ok, true, `turn in ${questId}`);
  return done;
}

test('catalog: exactly 4 frozen quests with unique ids and 2 choices each', () => {
  assert.equal(VERSION, 1);
  assert.equal(QUESTS.length, 4);
  assert.equal(new Set(QUESTS.map((q) => q.id)).size, 4);
  assert.deepEqual(QUESTS.map((q) => q.id), ['lost_ledger', 'smithy_charcoal', 'well_fever', 'lantern_pilgrim']);
  for (const quest of QUESTS) {
    assert.equal(quest.choices.length, 2);
    assert.ok(quest.steps.length >= 3);
    assert.ok(Object.isFrozen(quest) && Object.isFrozen(quest.steps) && Object.isFrozen(quest.reward));
  }
  assert.equal(listQuests(), QUESTS);
  assert.equal(getQuest('nope'), null);
  assert.equal(getQuest(42), null);
});

test('createState: pristine, frozen, valid, deterministic', () => {
  const a = createState();
  const b = createState();
  assert.deepEqual(a, b);
  assert.notEqual(a, b);
  assert.equal(validateState(a).ok, true);
  assert.ok(Object.isFrozen(a) && Object.isFrozen(a.quests) && Object.isFrozen(a.quests.lost_ledger));
  assert.equal(summarize(a).counts.available, 4);
});

test('availability gates: act, level, flag, prerequisite quest', () => {
  const s = createState();
  assert.deepEqual(getAvailable(s, ctx({ level: 1, flags: [] })).questIds, ['lost_ledger']);
  assert.deepEqual(getAvailable(s, ctx({ act: 2 })).questIds, []);
  assert.deepEqual(
    getAvailable(s, ctx()).questIds,
    ['lost_ledger', 'smithy_charcoal', 'well_fever'],
    'pilgrim locked until ledger completed',
  );
  assert.equal(acceptQuest(s, 'lantern_pilgrim', ctx()).error.code, 'PREREQ_INCOMPLETE');
  assert.equal(acceptQuest(s, 'well_fever', ctx({ level: 1 })).error.code, 'LEVEL_TOO_LOW');
  assert.equal(acceptQuest(s, 'smithy_charcoal', ctx({ flags: [] })).error.code, 'MISSING_FLAG');
  assert.equal(acceptQuest(s, 'lost_ledger', ctx({ act: 2 })).error.code, 'WRONG_ACT');
});

test('full playthrough of all 4 quests with deterministic rewards', () => {
  let s = createState();
  const ledger = completeQuest(s, 'lost_ledger', 'report_thief');
  assert.deepEqual(ledger.reward, {
    gold: 80, xp: 60, reputation: 5, items: [{ itemId: 'guild_token', count: 1 }],
  });
  s = ledger.state;
  assert.ok(getAvailable(s, ctx()).questIds.includes('lantern_pilgrim'));

  const charcoal = completeQuest(s, 'smithy_charcoal', 'haggle');
  assert.equal(charcoal.reward.gold, 85);
  assert.equal(charcoal.reward.reputation, 0);
  s = charcoal.state;

  const well = completeQuest(s, 'well_fever', 'donate_reward');
  assert.equal(well.reward.gold, 70);
  assert.equal(well.reward.reputation, 8);
  s = well.state;

  const pilgrim = completeQuest(s, 'lantern_pilgrim', 'ask_payment');
  assert.equal(pilgrim.reward.gold, 160);
  s = pilgrim.state;

  assert.deepEqual(summarize(s).counts, { available: 0, active: 0, ready: 0, completed: 4, failed: 0 });
  assert.ok(Object.isFrozen(pilgrim.reward) && Object.isFrozen(pilgrim.reward.items));
});

test('step progress: partial counts, overflow discarded, mismatch rejected', () => {
  let s = acceptQuest(createState(), 'lost_ledger', ctx()).state;
  s = recordProgress(s, 'lost_ledger', { kind: 'talk', targetId: 'guild_clerk', amount: 1 }).state;
  const partial = recordProgress(s, 'lost_ledger', { kind: 'inspect', targetId: 'market_crate', amount: 2 });
  assert.equal(partial.state.quests.lost_ledger.progress, 2);
  assert.equal(partial.state.quests.lost_ledger.stepIndex, 1);
  const over = recordProgress(partial.state, 'lost_ledger', { kind: 'inspect', targetId: 'market_crate', amount: 99 });
  assert.equal(over.state.quests.lost_ledger.stepIndex, 2);
  assert.equal(over.state.quests.lost_ledger.progress, 0, 'overflow must not carry over');

  const mismatch = recordProgress(over.state, 'lost_ledger', { kind: 'defeat', targetId: 'well_rat', amount: 1 });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.error.code, 'OBJECTIVE_MISMATCH');
  assert.equal(mismatch.state, over.state, 'failed transition returns identical state reference');
});

test('fail-closed: bad inputs never mutate and return the same state', () => {
  const s = createState();
  const snapshot = JSON.stringify(s);
  const cases = [
    acceptQuest(s, 'unknown_quest', ctx()),
    acceptQuest(s, 'lost_ledger', { act: 1, level: 1 }),
    acceptQuest(s, 'lost_ledger', ctx({ flags: ['met_smith', 'met_smith'] })),
    recordProgress(s, 'lost_ledger', { kind: 'talk', targetId: 'guild_clerk', amount: 0 }),
    recordProgress(s, 'lost_ledger', { kind: 'talk', targetId: 'guild_clerk', amount: 1.5 }),
    recordProgress(s, 'lost_ledger', { kind: 'talk', targetId: 'guild_clerk', amount: 1, extra: 1 }),
    recordProgress(s, 'lost_ledger', { kind: 'talk', targetId: 'guild_clerk', amount: 1 }),
    turnInQuest(s, 'lost_ledger', 'report_thief'),
    failQuest(s, 'lost_ledger'),
    retryQuest(s, 'lost_ledger'),
    abandonQuest(s, 'lost_ledger'),
  ];
  for (const result of cases) {
    assert.equal(result.ok, false);
    assert.equal(result.state, s);
    assert.ok(Object.isFrozen(result) && Object.isFrozen(result.error));
  }
  assert.equal(JSON.stringify(s), snapshot, 'input state untouched');
});

test('invalid states are rejected wholesale', () => {
  const good = createState();
  const tampered = [
    null, [], {}, { version: 2, quests: good.quests },
    { version: 1, quests: { ...good.quests, bonus: good.quests.lost_ledger } },
    { version: 1, quests: { ...good.quests, lost_ledger: { ...good.quests.lost_ledger, status: 'ready' } } },
    { version: 1, quests: { ...good.quests, lost_ledger: { ...good.quests.lost_ledger, progress: 5 } } },
    { version: 1, quests: { ...good.quests, lost_ledger: { ...good.quests.lost_ledger, cheat: true } } },
  ];
  for (const state of tampered) {
    assert.equal(validateState(state).ok, false);
    assert.equal(acceptQuest(state, 'lost_ledger', ctx()).error.code, 'INVALID_STATE');
  }
});

test('double accept / double turn-in are refused (no reward farming)', () => {
  const active = acceptQuest(createState(), 'lost_ledger', ctx()).state;
  assert.equal(acceptQuest(active, 'lost_ledger', ctx()).error.code, 'NOT_AVAILABLE');
  const done = completeQuest(createState(), 'lost_ledger', 'take_hush_money');
  assert.equal(done.reward.gold, 120);
  assert.equal(turnInQuest(done.state, 'lost_ledger', 'report_thief').error.code, 'NOT_READY');
  assert.equal(acceptQuest(done.state, 'lost_ledger', ctx()).error.code, 'NOT_AVAILABLE');
});

test('unknown choice at turn-in is refused, quest stays ready', () => {
  let s = acceptQuest(createState(), 'lost_ledger', ctx()).state;
  for (const step of getQuest('lost_ledger').steps) {
    s = recordProgress(s, 'lost_ledger', { kind: step.kind, targetId: step.targetId, amount: step.count }).state;
  }
  const bad = turnInQuest(s, 'lost_ledger', 'keep_everything');
  assert.equal(bad.error.code, 'UNKNOWN_CHOICE');
  assert.equal(bad.state, s);
  assert.equal(s.quests.lost_ledger.status, 'ready');
});

test('fail -> retry resets with attempts+1; abandon keeps attempts', () => {
  let s = acceptQuest(createState(), 'smithy_charcoal', ctx()).state;
  s = recordProgress(s, 'smithy_charcoal', { kind: 'talk', targetId: 'blacksmith', amount: 1 }).state;
  const failed = failQuest(s, 'smithy_charcoal');
  assert.equal(failed.state.quests.smithy_charcoal.status, 'failed');
  assert.equal(recordProgress(failed.state, 'smithy_charcoal', { kind: 'collect', targetId: 'charcoal_sack', amount: 1 }).error.code, 'NOT_ACTIVE');
  const retried = retryQuest(failed.state, 'smithy_charcoal');
  assert.deepEqual(retried.state.quests.smithy_charcoal, {
    status: 'available', stepIndex: 0, progress: 0, attempts: 1, choiceId: null,
  });

  let s2 = acceptQuest(retried.state, 'smithy_charcoal', ctx()).state;
  const abandoned = abandonQuest(s2, 'smithy_charcoal');
  assert.equal(abandoned.state.quests.smithy_charcoal.status, 'available');
  assert.equal(abandoned.state.quests.smithy_charcoal.attempts, 1);
});

test('determinism: identical event streams produce deep-equal states', () => {
  const run = () => completeQuest(createState(), 'well_fever', 'keep_reward');
  assert.deepEqual(run(), run());
});
