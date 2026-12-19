// rpg_tutorial_quest_flow_test.js — CC2 튜토리얼→Act I 전이 반례 테스트
// 실행: node medieval-guild/qa/rpg_tutorial_quest_flow_test.js

import assert from 'node:assert/strict';
import flow, {
  TUTORIAL_STEPS,
  ACT1_FIRST_QUEST_DESCRIPTOR,
  isValidTutorialQuestFlowState,
  createTutorialQuestFlow,
  serializeTutorialQuestFlow,
  restoreTutorialQuestFlow,
  migrateLegacySave,
  getFlowStatus,
  completeTutorialStep,
  skipTutorial,
  transitionToAct1,
  checkStoryQuestAccess,
} from '../src/dungeon/tutorial_quest_flow.js';

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log('ok -', name);
}
function deepFreeze(v) {
  if (v && typeof v === 'object') {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}
function playAll(state) {
  let s = state;
  for (const step of [1, 2, 3]) {
    const r = completeTutorialStep(s, step);
    assert.equal(r.ok, true);
    assert.equal(r.duplicate, false);
    s = r.state;
  }
  return s;
}

check('descriptor: Act I 첫 퀘스트 연결점', () => {
  assert.equal(ACT1_FIRST_QUEST_DESCRIPTOR.questId, 'act1_q1_monastery_bell');
  assert.equal(TUTORIAL_STEPS.length, 3);
  assert.equal(flow.ACT1_FIRST_QUEST_DESCRIPTOR, ACT1_FIRST_QUEST_DESCRIPTOR);
});

check('신규 상태: 1단계, 미해금, 스토리 차단', () => {
  const s = createTutorialQuestFlow();
  assert.equal(isValidTutorialQuestFlowState(s), true);
  assert.deepEqual(getFlowStatus(s), {
    phase: 'tutorial', currentStep: 1, completedSteps: [],
    tutorialCompleted: false, tutorialSkipped: false,
    act1Unlocked: false, nextQuest: null,
  });
  const gate = checkStoryQuestAccess(s, ACT1_FIRST_QUEST_DESCRIPTOR);
  assert.equal(gate.ok, false);
  assert.equal(gate.error, 'tutorial_incomplete');
  assert.equal(gate.state, s);
});

check('순서 위반: 1단계에서 2/3단계 완료 거부·무변경', () => {
  const s = deepFreeze(createTutorialQuestFlow({ silver: 287.2089609 }));
  for (const step of [2, 3, 'tutorial_step_3_guild_oath']) {
    const r = completeTutorialStep(s, step);
    assert.equal(r.ok, false);
    assert.equal(r.error, 'prerequisite_incomplete');
    assert.equal(r.state, s);
    assert.equal(r.reward, null);
  }
  assert.equal(s.silver, 287.2089609);
});

check('정상 진행: 보상+원장 원자, 소수 은화 보존', () => {
  const s0 = deepFreeze(createTutorialQuestFlow({ silver: 287.2089609 }));
  const r1 = completeTutorialStep(s0, 1);
  assert.equal(r1.ok, true);
  assert.equal(r1.state.silver, 297.7089609);
  assert.equal(r1.state.tutorial.step, 2);
  assert.equal(r1.state.tutorial.talked, true);
  assert.deepEqual(r1.state.claimedStepIds, ['tutorial_step_1_goddess_talk']);
  assert.deepEqual(r1.ledgerEntry, r1.state.ledger[0]);
  assert.equal(r1.unlockedQuest, null);
  assert.equal(s0.silver, 287.2089609); // 입력 무변경
  const r2 = completeTutorialStep(r1.state, 'tutorial_step_2_first_hunt');
  assert.equal(r2.state.silver, 317.9589609);
  assert.equal(r2.state.inventory.healing_potion, 1);
  const r3 = completeTutorialStep(r2.state, 3);
  assert.equal(r3.state.silver, 348.7089609);
  assert.equal(r3.state.inventory.town_portal_scroll, 1);
  assert.equal(r3.state.tutorial.completed, true);
  assert.equal(r3.state.tutorial.step, 0);
  assert.equal(r3.state.act1Unlocked, true);
  assert.deepEqual(r3.state.unlockedQuestIds, ['act1_q1_monastery_bell']);
  assert.equal(r3.unlockedQuest.questId, 'act1_q1_monastery_bell');
  assert.equal(getFlowStatus(r3.state).phase, 'act1_unlocked');
});

check('중복 보상: 완료 단계 재전송 duplicate 무지급', () => {
  const s = playAll(createTutorialQuestFlow({ silver: 100 }));
  for (const step of [1, 2, 3]) {
    const r = completeTutorialStep(s, step);
    assert.equal(r.ok, true);
    assert.equal(r.duplicate, true);
    assert.equal(r.state, s);
    assert.equal(r.reward, null);
  }
  assert.equal(s.silver, 161.5);
  assert.equal(s.ledger.length, 3);
});

check('Act I 전이 1회: transitionToAct1 재생만, 해금 원장 1개', () => {
  const s = playAll(createTutorialQuestFlow());
  const a = transitionToAct1(s);
  const b = transitionToAct1(a.state);
  assert.equal(a.ok, true);
  assert.equal(b.duplicate, true);
  assert.equal(b.state, s);
  assert.equal(s.unlockedQuestIds.length, 1);
  const gate = checkStoryQuestAccess(s, { questId: 'act1_q1_monastery_bell', act: 1, order: 1 });
  assert.equal(gate.allowed, true);
});

check('미완료 전이 거부', () => {
  const s = completeTutorialStep(createTutorialQuestFlow(), 1).state;
  const r = transitionToAct1(s);
  assert.equal(r.ok, false);
  assert.equal(r.error, 'tutorial_incomplete');
  assert.equal(r.state, s);
  assert.equal(checkStoryQuestAccess(s, 'act2_q1_ashen_desert').allowed, false);
});

check('JSON 재로드 멱등: 재로드 후 재전송 무지급', () => {
  const s = completeTutorialStep(createTutorialQuestFlow({ silver: 287.2089609 }), 1).state;
  const restored = restoreTutorialQuestFlow(serializeTutorialQuestFlow(s));
  assert.deepEqual(restored, s);
  const dup = completeTutorialStep(restored, 1);
  assert.equal(dup.duplicate, true);
  assert.equal(dup.state.silver, 297.7089609);
  const done = completeTutorialStep(completeTutorialStep(restored, 2).state, 3).state;
  const restoredDone = restoreTutorialQuestFlow(JSON.parse(serializeTutorialQuestFlow(done)));
  assert.equal(completeTutorialStep(restoredDone, 3).duplicate, true);
  assert.equal(restoredDone.unlockedQuestIds.length, 1);
});

check('건너뛰기: 보상 없이 해금 1회, 이후 단계 완료 거부', () => {
  const s0 = createTutorialQuestFlow({ silver: 50.5 });
  const r = skipTutorial(s0);
  assert.equal(r.ok, true);
  assert.equal(r.state.silver, 50.5);
  assert.equal(r.state.tutorial.skipped, true);
  assert.equal(r.state.act1Unlocked, true);
  assert.equal(getFlowStatus(r.state).phase, 'skipped_act1_unlocked');
  assert.equal(skipTutorial(r.state).duplicate, true);
  const late = completeTutorialStep(r.state, 1);
  assert.equal(late.ok, false);
  assert.equal(late.error, 'tutorial_skipped');
  assert.equal(late.state, r.state);
  assert.equal(checkStoryQuestAccess(r.state, ACT1_FIRST_QUEST_DESCRIPTOR).allowed, true);
});

check('완료 후 건너뛰기 duplicate 무변경', () => {
  const s = playAll(createTutorialQuestFlow());
  const r = skipTutorial(s);
  assert.equal(r.duplicate, true);
  assert.equal(r.state, s);
});

check('구세이브: 기록 없음 → 1단계, 은화 보존', () => {
  for (const saved of [null, undefined, {}, { b6: {} }, { b6: { tutorial: null }, silver: 287.2089609 }]) {
    const r = migrateLegacySave(saved);
    assert.equal(r.ok, true);
    assert.equal(r.migrated, true);
    assert.equal(r.source, 'legacy_no_tutorial');
    assert.equal(r.state.tutorial.step, 1);
    assert.equal(r.state.act1Unlocked, false);
  }
  assert.equal(migrateLegacySave({ silver: 287.2089609 }).state.silver, 287.2089609);
});

check('구세이브: step=2 → 1단계 소급 무보상 claimed, 2단계부터 진행', () => {
  const r = migrateLegacySave({
    silver: 287.2089609,
    b6: { tutorial: { step: 2, skipped: false, completed: false, talked: true, blessDay: 'd1', blessBuff: 'atk10', relayDay: null, relayKills: 0, relayClaimed: false, noviceGranted: true } },
  });
  assert.equal(r.ok, true);
  assert.equal(r.state.silver, 287.2089609);
  assert.deepEqual(r.state.completedSteps, [1]);
  assert.equal(r.state.ledger[0].migrated, true);
  assert.equal(r.state.ledger[0].silver, 0);
  assert.equal(r.state.tutorial.blessBuff, 'atk10'); // b6 필드 보존
  assert.equal(completeTutorialStep(r.state, 1).duplicate, true);
  assert.equal(completeTutorialStep(r.state, 3).ok, false);
  const done = completeTutorialStep(completeTutorialStep(r.state, 2).state, 3);
  assert.equal(done.state.act1Unlocked, true);
});

check('구세이브: completed → 해금 상태, 재지급 없음', () => {
  const r = migrateLegacySave({
    silver: 10,
    tutorial: { step: 0, skipped: false, completed: true, talked: true, blessDay: null, blessBuff: null, relayDay: null, relayKills: 3, relayClaimed: true, noviceGranted: true },
  });
  assert.equal(r.ok, true);
  assert.equal(r.state.act1Unlocked, true);
  assert.deepEqual(r.state.completedSteps, [1, 2, 3]);
  assert.equal(completeTutorialStep(r.state, 3).duplicate, true);
  assert.equal(r.state.silver, 10);
});

check('구세이브: skipped → 해금, step 0 미완료 → 1단계 복구', () => {
  const skipped = migrateLegacySave({ tutorial: { step: 0, skipped: true, completed: false, talked: false, blessDay: null, blessBuff: null, relayDay: null, relayKills: 0, relayClaimed: false, noviceGranted: false } });
  assert.equal(skipped.state.act1Unlocked, true);
  const recovered = migrateLegacySave({ tutorial: { step: 0, skipped: false, completed: false, talked: false, blessDay: null, blessBuff: null, relayDay: null, relayKills: 0, relayClaimed: false, noviceGranted: false } });
  assert.equal(recovered.state.tutorial.step, 1);
});

check('현재 state 마이그레이션은 그대로 검증 반환', () => {
  const s = playAll(createTutorialQuestFlow({ silver: 5 }));
  const r = migrateLegacySave(s);
  assert.equal(r.ok, true);
  assert.equal(r.migrated, false);
  assert.deepEqual(r.state, s);
  assert.notEqual(r.state, s);
});

check('오염 입력 무예외 거부', () => {
  assert.equal(createTutorialQuestFlow({ silver: NaN }), null);
  assert.equal(createTutorialQuestFlow({ silver: -1 }), null);
  assert.equal(createTutorialQuestFlow('x'), null);
  assert.equal(restoreTutorialQuestFlow('{bad json'), null);
  assert.equal(restoreTutorialQuestFlow(null), null);
  assert.equal(migrateLegacySave(42).ok, false);
  assert.equal(migrateLegacySave({ tutorial: { step: 99 } }).ok, false);
  assert.equal(migrateLegacySave({ tutorial: { step: '2' } }).ok, false);
  assert.equal(migrateLegacySave({ tutorial: { step: 1, completed: true, skipped: true } }).ok, false);
  assert.equal(migrateLegacySave({ silver: Infinity }).ok, false);
  const s = createTutorialQuestFlow();
  assert.equal(completeTutorialStep(s, 0).error, 'unknown_step');
  assert.equal(completeTutorialStep(s, 'nope').error, 'unknown_step');
  assert.equal(completeTutorialStep(null, 1).error, 'invalid_state');
  assert.equal(skipTutorial(undefined).error, 'invalid_state');
  assert.equal(checkStoryQuestAccess(s, null).error, 'invalid_descriptor');
  assert.equal(checkStoryQuestAccess(s, { act: 9, questId: 'x' }).error, 'invalid_descriptor');
  assert.equal(getFlowStatus({}), null);
});

check('오염 상태 거부: 원장 불일치/접두사 위반/해금 모순', () => {
  const s = completeTutorialStep(createTutorialQuestFlow(), 1).state;
  const tampered = [
    { ...s, claimedStepIds: [] },
    { ...s, completedSteps: [2], claimedStepIds: ['tutorial_step_2_first_hunt'] },
    { ...s, act1Unlocked: true, unlockedQuestIds: ['act1_q1_monastery_bell'] },
    { ...s, silver: NaN },
    { ...s, ledger: [{ ...s.ledger[0], step: 2 }] },
    { ...s, tutorial: { ...s.tutorial, step: 3 } },
  ];
  for (const bad of tampered) {
    assert.equal(isValidTutorialQuestFlowState(bad), false);
    assert.equal(restoreTutorialQuestFlow(bad), null);
    assert.equal(completeTutorialStep(bad, 2).error, 'invalid_state');
  }
});

check('입력 무변경: 동결 상태 전이', () => {
  const s = deepFreeze(playAll(createTutorialQuestFlow({ silver: 287.2089609 })));
  assert.equal(s.silver, 348.7089609);
  assert.equal(transitionToAct1(s).state, s);
  assert.equal(checkStoryQuestAccess(s, ACT1_FIRST_QUEST_DESCRIPTOR).allowed, true);
});

console.log(`\n${passed} checks passed`);
