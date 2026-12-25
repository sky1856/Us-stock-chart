import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION, QUESTS, listQuests, getQuest, createState, validateState,
  getAvailable, acceptQuest, recordProgress, turnInQuest,
  failQuest, retryQuest, abandonQuest, summarize,
} from '../modules/act1_subquest_pack_v1.js';

const ctx = (over = {}) => ({ act: 1, level: 5, flags: ['met_tanner', 'met_innkeeper'], ...over });

// One event per physical object: each counted point gets its own instanceId.
function completeQuest(state, questId, choiceId) {
  const quest = getQuest(questId);
  const accepted = acceptQuest(state, questId, ctx());
  assert.equal(accepted.ok, true, `accept ${questId}`);
  let s = accepted.state;
  for (const step of quest.steps) {
    for (let i = 0; i < step.count; i += 1) {
      const r = recordProgress(s, questId, {
        kind: step.kind, targetId: step.targetId, instanceId: `${step.id}_${i + 1}`,
      });
      assert.equal(r.ok, true, `step ${step.id} #${i + 1}`);
      s = r.state;
    }
  }
  assert.equal(s.quests[questId].status, 'ready');
  const done = turnInQuest(s, questId, choiceId);
  assert.equal(done.ok, true, `turn in ${questId}`);
  return done;
}

test('catalog: 4 confirmed titles in order, unique ids, 2 choices each', () => {
  assert.equal(VERSION, 1);
  assert.equal(QUESTS.length, 4);
  assert.deepEqual(QUESTS.map((q) => q.title), [
    '브란의 화덕 불씨', '들개 가죽 납품', '여관 강아지 찾기', '낡은 망루 보수',
  ]);
  assert.deepEqual(QUESTS.map((q) => q.id), [
    'bran_hearth_ember', 'wild_dog_hide_delivery', 'inn_puppy_search', 'old_watchtower_repair',
  ]);
  for (const quest of QUESTS) {
    assert.equal(quest.choices.length, 2);
    assert.ok(quest.steps.length >= 3);
    assert.ok(Object.isFrozen(quest) && Object.isFrozen(quest.steps) && Object.isFrozen(quest.reward));
  }
  assert.equal(listQuests(), QUESTS);
  assert.equal(getQuest('nope'), null);
  assert.equal(getQuest(42), null);
  assert.equal(getQuest('lost_ledger'), null, 'old placeholder quests are gone');
});

test('createState: pristine, frozen, valid, deterministic', () => {
  const a = createState();
  assert.deepEqual(a, createState());
  assert.equal(validateState(a).ok, true);
  assert.ok(Object.isFrozen(a) && Object.isFrozen(a.quests) && Object.isFrozen(a.quests.bran_hearth_ember));
  assert.deepEqual(a.quests.bran_hearth_ember, {
    status: 'available', stepIndex: 0, progress: 0, attempts: 0, choiceId: null,
    seenInstanceIds: [], acceptance: null,
  });
  assert.equal(summarize(a).counts.available, 4);
});

test('availability gates: act, level, flag, prerequisite quest', () => {
  const s = createState();
  assert.deepEqual(getAvailable(s, ctx({ level: 1, flags: [] })).questIds, ['bran_hearth_ember']);
  assert.deepEqual(getAvailable(s, ctx({ act: 2 })).questIds, []);
  assert.deepEqual(getAvailable(s, ctx()).questIds,
    ['bran_hearth_ember', 'wild_dog_hide_delivery', 'inn_puppy_search']);
  assert.equal(acceptQuest(s, 'old_watchtower_repair', ctx()).error.code, 'PREREQ_INCOMPLETE');
  assert.equal(acceptQuest(s, 'wild_dog_hide_delivery', ctx({ level: 1 })).error.code, 'LEVEL_TOO_LOW');
  assert.equal(acceptQuest(s, 'inn_puppy_search', ctx({ flags: [] })).error.code, 'MISSING_FLAG');
  assert.equal(acceptQuest(s, 'bran_hearth_ember', ctx({ act: 2 })).error.code, 'WRONG_ACT');
});

test('full playthrough of all 4 confirmed quests with deterministic rewards', () => {
  let s = createState();
  const bran = completeQuest(s, 'bran_hearth_ember', 'help_stoke');
  assert.deepEqual(bran.reward, {
    gold: 80, xp: 60, reputation: 5, items: [{ itemId: 'iron_ingot', count: 2 }],
  });
  s = bran.state;
  assert.ok(getAvailable(s, ctx()).questIds.includes('old_watchtower_repair'));
  const hides = completeQuest(s, 'wild_dog_hide_delivery', 'haggle');
  assert.equal(hides.reward.gold, 85);
  assert.equal(hides.reward.reputation, 0);
  s = hides.state;
  const puppy = completeQuest(s, 'inn_puppy_search', 'return_quietly');
  assert.equal(puppy.reward.gold, 50);
  assert.equal(puppy.reward.reputation, 6);
  s = puppy.state;
  const tower = completeQuest(s, 'old_watchtower_repair', 'reinforce_extra');
  assert.equal(tower.reward.gold, 70);
  assert.equal(tower.reward.reputation, 8);
  assert.deepEqual(summarize(tower.state).counts,
    { available: 0, active: 0, ready: 0, completed: 4, failed: 0 });
  assert.ok(Object.isFrozen(tower.reward) && Object.isFrozen(tower.reward.items));
});

test('same object cannot count twice toward one step (동일 객체 반복 차단)', () => {
  let s = acceptQuest(createState(), 'bran_hearth_ember', ctx()).state;
  s = recordProgress(s, 'bran_hearth_ember', { kind: 'talk', targetId: 'bran', instanceId: 'bran' }).state;
  const first = recordProgress(s, 'bran_hearth_ember',
    { kind: 'collect', targetId: 'hearth_ember', instanceId: 'ember_a' });
  assert.equal(first.ok, true);
  assert.equal(first.state.quests.bran_hearth_ember.progress, 1);
  assert.deepEqual(first.state.quests.bran_hearth_ember.seenInstanceIds, ['ember_a']);

  const repeat = recordProgress(first.state, 'bran_hearth_ember',
    { kind: 'collect', targetId: 'hearth_ember', instanceId: 'ember_a' });
  assert.equal(repeat.ok, false);
  assert.equal(repeat.error.code, 'DUPLICATE_INSTANCE');
  assert.equal(repeat.state, first.state, 'rejected repeat returns identical state reference');
  assert.equal(first.state.quests.bran_hearth_ember.progress, 1);

  let cur = recordProgress(first.state, 'bran_hearth_ember',
    { kind: 'collect', targetId: 'hearth_ember', instanceId: 'ember_b' }).state;
  cur = recordProgress(cur, 'bran_hearth_ember',
    { kind: 'collect', targetId: 'hearth_ember', instanceId: 'ember_c' }).state;
  assert.equal(cur.quests.bran_hearth_ember.stepIndex, 2);
  assert.deepEqual(cur.quests.bran_hearth_ember.seenInstanceIds, [], 'seen set resets per step');

  // No amount field: one event can never count as several objects.
  const amount = recordProgress(cur, 'bran_hearth_ember',
    { kind: 'inspect', targetId: 'bran_hearth', instanceId: 'hearth', amount: 99 });
  assert.equal(amount.error.code, 'INVALID_EVENT');
  assert.equal(amount.state, cur);
  assert.equal(recordProgress(cur, 'bran_hearth_ember',
    { kind: 'inspect', targetId: 'bran_hearth' }).error.code, 'INVALID_EVENT');

  // Reusing an id in a LATER step is a different interaction (talk, then deliver).
  cur = recordProgress(cur, 'bran_hearth_ember',
    { kind: 'inspect', targetId: 'bran_hearth', instanceId: 'bran_hearth' }).state;
  const delivered = recordProgress(cur, 'bran_hearth_ember',
    { kind: 'deliver', targetId: 'bran', instanceId: 'bran' });
  assert.equal(delivered.ok, true);
  assert.equal(delivered.state.quests.bran_hearth_ember.status, 'ready');
});

test('objective mismatch rejected with identical state', () => {
  const s = acceptQuest(createState(), 'inn_puppy_search', ctx()).state;
  const mismatch = recordProgress(s, 'inn_puppy_search',
    { kind: 'collect', targetId: 'wild_dog_hide', instanceId: 'hide_a' });
  assert.equal(mismatch.error.code, 'OBJECTIVE_MISMATCH');
  assert.equal(mismatch.state, s);
});

test('fail-closed: bad inputs never mutate and return the same state', () => {
  const s = createState();
  const snapshot = JSON.stringify(s);
  const cases = [
    acceptQuest(s, 'unknown_quest', ctx()),
    acceptQuest(s, 'bran_hearth_ember', { act: 1, level: 1 }),
    acceptQuest(s, 'bran_hearth_ember', ctx({ flags: ['met_tanner', 'met_tanner'] })),
    recordProgress(s, 'bran_hearth_ember', { kind: 'talk', targetId: 'bran', instanceId: 'Bad Id!' }),
    recordProgress(s, 'bran_hearth_ember', { kind: 'talk', targetId: 'bran', instanceId: 'bran', extra: 1 }),
    recordProgress(s, 'bran_hearth_ember', { kind: 'talk', targetId: 'bran', instanceId: 'bran' }),
    turnInQuest(s, 'bran_hearth_ember', 'help_stoke'),
    failQuest(s, 'bran_hearth_ember'),
    retryQuest(s, 'bran_hearth_ember'),
    abandonQuest(s, 'bran_hearth_ember'),
  ];
  for (const result of cases) {
    assert.equal(result.ok, false);
    assert.equal(result.state, s);
    assert.ok(Object.isFrozen(result) && Object.isFrozen(result.error));
  }
  assert.equal(JSON.stringify(s), snapshot, 'input state untouched');
});

test('prerequisite / gate bypass via forged states is rejected wholesale', () => {
  const good = createState();
  const acceptance = { act: 1, level: 5, flags: ['met_tanner', 'met_innkeeper'] };
  const entry = (id, over) => ({ ...good.quests[id], ...over });
  const forged = [
    null, [], {}, { version: 2, quests: good.quests },
    { version: 1, quests: { ...good.quests, bonus: good.quests.bran_hearth_ember } },
    // Ready without acceptance snapshot (gates never proven).
    { version: 1, quests: { ...good.quests, bran_hearth_ember: entry('bran_hearth_ember', { status: 'ready', stepIndex: 4 }) } },
    // Progress without the distinct objects that produced it.
    { version: 1, quests: { ...good.quests, bran_hearth_ember: entry('bran_hearth_ember', { status: 'active', stepIndex: 1, progress: 2, seenInstanceIds: ['ember_a'], acceptance }) } },
    // Same object listed twice as seen.
    { version: 1, quests: { ...good.quests, bran_hearth_ember: entry('bran_hearth_ember', { status: 'active', stepIndex: 1, progress: 2, seenInstanceIds: ['ember_a', 'ember_a'], acceptance }) } },
    // Watchtower past available while prerequisite incomplete, plausible snapshot.
    { version: 1, quests: { ...good.quests, old_watchtower_repair: entry('old_watchtower_repair', { status: 'active', acceptance }) } },
    { version: 1, quests: { ...good.quests, old_watchtower_repair: entry('old_watchtower_repair', { status: 'ready', stepIndex: 4, acceptance }) } },
    { version: 1, quests: { ...good.quests, old_watchtower_repair: entry('old_watchtower_repair', { status: 'completed', stepIndex: 4, choiceId: 'minimal_repair', acceptance }) } },
    // Acceptance snapshot below level gate / missing required flag.
    { version: 1, quests: { ...good.quests, wild_dog_hide_delivery: entry('wild_dog_hide_delivery', { status: 'active', acceptance: { act: 1, level: 1, flags: ['met_tanner'] } }) } },
    { version: 1, quests: { ...good.quests, inn_puppy_search: entry('inn_puppy_search', { status: 'active', acceptance: { act: 1, level: 5, flags: [] } }) } },
    { version: 1, quests: { ...good.quests, bran_hearth_ember: entry('bran_hearth_ember', { cheat: true }) } },
  ];
  for (const state of forged) {
    assert.equal(validateState(state).ok, false, JSON.stringify(state)?.slice(0, 120));
    assert.equal(acceptQuest(state, 'bran_hearth_ember', ctx()).error.code, 'INVALID_STATE');
    assert.equal(recordProgress(state, 'old_watchtower_repair',
      { kind: 'talk', targetId: 'scout_captain', instanceId: 'captain' }).error.code, 'INVALID_STATE');
    assert.equal(turnInQuest(state, 'old_watchtower_repair', 'minimal_repair').error.code, 'INVALID_STATE');
  }
});

test('double accept / double turn-in are refused (no reward farming)', () => {
  const active = acceptQuest(createState(), 'bran_hearth_ember', ctx()).state;
  assert.equal(acceptQuest(active, 'bran_hearth_ember', ctx()).error.code, 'NOT_AVAILABLE');
  const done = completeQuest(createState(), 'bran_hearth_ember', 'demand_payment');
  assert.equal(done.reward.gold, 120);
  assert.equal(turnInQuest(done.state, 'bran_hearth_ember', 'help_stoke').error.code, 'NOT_READY');
  assert.equal(acceptQuest(done.state, 'bran_hearth_ember', ctx()).error.code, 'NOT_AVAILABLE');
});

test('unknown choice at turn-in is refused, quest stays ready', () => {
  let s = acceptQuest(createState(), 'bran_hearth_ember', ctx()).state;
  for (const step of getQuest('bran_hearth_ember').steps) {
    for (let i = 0; i < step.count; i += 1) {
      s = recordProgress(s, 'bran_hearth_ember',
        { kind: step.kind, targetId: step.targetId, instanceId: `${step.id}_${i}` }).state;
    }
  }
  const bad = turnInQuest(s, 'bran_hearth_ember', 'keep_everything');
  assert.equal(bad.error.code, 'UNKNOWN_CHOICE');
  assert.equal(bad.state, s);
  assert.equal(s.quests.bran_hearth_ember.status, 'ready');
});

test('fail -> retry resets seen/acceptance with attempts+1; abandon keeps attempts', () => {
  let s = acceptQuest(createState(), 'wild_dog_hide_delivery', ctx()).state;
  s = recordProgress(s, 'wild_dog_hide_delivery', { kind: 'talk', targetId: 'tanner', instanceId: 'tanner' }).state;
  s = recordProgress(s, 'wild_dog_hide_delivery', { kind: 'collect', targetId: 'wild_dog_hide', instanceId: 'hide_a' }).state;
  const failed = failQuest(s, 'wild_dog_hide_delivery');
  assert.equal(failed.state.quests.wild_dog_hide_delivery.status, 'failed');
  assert.deepEqual(failed.state.quests.wild_dog_hide_delivery.seenInstanceIds, ['hide_a']);
  assert.equal(recordProgress(failed.state, 'wild_dog_hide_delivery',
    { kind: 'collect', targetId: 'wild_dog_hide', instanceId: 'hide_b' }).error.code, 'NOT_ACTIVE');
  const retried = retryQuest(failed.state, 'wild_dog_hide_delivery');
  assert.deepEqual(retried.state.quests.wild_dog_hide_delivery, {
    status: 'available', stepIndex: 0, progress: 0, attempts: 1, choiceId: null,
    seenInstanceIds: [], acceptance: null,
  });
  let s2 = acceptQuest(retried.state, 'wild_dog_hide_delivery', ctx()).state;
  s2 = recordProgress(s2, 'wild_dog_hide_delivery', { kind: 'talk', targetId: 'tanner', instanceId: 'tanner' }).state;
  const recollected = recordProgress(s2, 'wild_dog_hide_delivery',
    { kind: 'collect', targetId: 'wild_dog_hide', instanceId: 'hide_a' });
  assert.equal(recollected.ok, true, 'same objects may count again in a new attempt');
  const abandoned = abandonQuest(recollected.state, 'wild_dog_hide_delivery');
  assert.equal(abandoned.state.quests.wild_dog_hide_delivery.status, 'available');
  assert.equal(abandoned.state.quests.wild_dog_hide_delivery.attempts, 1);
  assert.equal(abandoned.state.quests.wild_dog_hide_delivery.acceptance, null);
});

test('acceptance snapshot is a copy: mutating caller context cannot rewrite it', () => {
  const context = ctx();
  const s = acceptQuest(createState(), 'inn_puppy_search', context).state;
  context.flags.length = 0;
  context.level = 1;
  assert.deepEqual(s.quests.inn_puppy_search.acceptance,
    { act: 1, level: 5, flags: ['met_tanner', 'met_innkeeper'] });
  assert.equal(validateState(s).ok, true);
});

test('determinism: identical event streams produce deep-equal states', () => {
  const run = () => completeQuest(createState(), 'inn_puppy_search', 'ask_reward');
  assert.deepEqual(run(), run());
});
