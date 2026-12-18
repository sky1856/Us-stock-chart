// rpg_act_story_quests_test.js — Act I~IV 스토리 퀘스트 반례 테스트
// 실행: node medieval-guild/qa/rpg_act_story_quests_test.js

import assert from 'node:assert/strict';
import story, {
  ACTS,
  QUESTS,
  getQuest,
  listQuestsByAct,
  createStoryState,
  serializeStoryState,
  restoreStoryState,
  getQuestStatus,
  availableQuests,
  isZoneUnlocked,
  checkObjective,
  acceptQuest,
  completeQuest,
} from '../src/rpg/act_story_quests.js';

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log('ok -', name);
}

function progressFor(quest) {
  const { type, targetId, count } = quest.objective;
  switch (type) {
    case 'reach_zone': return { zones: [targetId] };
    case 'clear_zone': return { clearedZones: [targetId] };
    case 'defeat_boss': return { bosses: [targetId] };
    case 'collect_item': return { items: { [targetId]: count } };
    case 'slay': return { slain: { [targetId]: count } };
    default: return {};
  }
}

function playThrough(state, quests) {
  let s = state;
  for (const q of quests) {
    const a = acceptQuest(s, q.id);
    assert.equal(a.ok, true, `accept ${q.id}`);
    const c = completeQuest(a.state, q.id, progressFor(q));
    assert.equal(c.ok, true, `complete ${q.id}`);
    assert.equal(c.duplicate, false);
    s = c.state;
  }
  return s;
}

function deepFreeze(v) {
  if (v && typeof v === 'object') {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}

// ---- 데이터 무결성 -----------------------------------------------------------

check('Act I~IV, 각 액트 메인 퀘스트 4~6개', () => {
  assert.equal(ACTS.length, 4);
  for (const act of ACTS) {
    const qs = listQuestsByAct(act.act);
    assert.ok(qs.length >= 4 && qs.length <= 6, `act ${act.act}: ${qs.length}`);
    assert.deepEqual(qs.map((q) => q.order), qs.map((_, i) => i + 1));
  }
  assert.equal(new Set(QUESTS.map((q) => q.id)).size, QUESTS.length);
});

check('모든 퀘스트에 개시/완료 대사·조건·보상 존재', () => {
  for (const q of QUESTS) {
    assert.ok(q.startDialogue.length >= 1 && q.startDialogue.every((d) => d.length > 0), q.id);
    assert.ok(q.completeDialogue.length >= 1 && q.completeDialogue.every((d) => d.length > 0), q.id);
    assert.ok(['reach_zone', 'clear_zone', 'defeat_boss', 'collect_item', 'slay'].includes(q.objective.type), q.id);
    assert.ok(q.objective.targetId.length > 0 && q.objective.count >= 1, q.id);
    assert.ok(Object.keys(q.reward).length >= 1, q.id);
  }
});

check('보상 4종(스킬+1/스탯+5/룬·열쇠/해금)이 모두 등장', () => {
  assert.ok(QUESTS.some((q) => q.reward.skillPoints === 1));
  assert.ok(QUESTS.some((q) => q.reward.statPoints === 5));
  assert.ok(QUESTS.some((q) => Object.keys(q.reward.items ?? {}).some((i) => i.startsWith('rune:'))));
  assert.ok(QUESTS.some((q) => Object.keys(q.reward.items ?? {}).some((i) => i.endsWith('_key'))));
  for (const act of ACTS) {
    assert.ok(listQuestsByAct(act.act).some((q) => q.reward.unlockZone), `act ${act.act} unlock`);
  }
});

// ---- 상태 머신 / 순서 ---------------------------------------------------------

check('초기 상태: 첫 퀘스트만 available, 나머지는 locked', () => {
  const s = createStoryState();
  assert.equal(getQuestStatus(s, QUESTS[0].id), 'available');
  assert.equal(getQuestStatus(s, QUESTS[1].id), 'locked');
  assert.deepEqual(availableQuests(s).map((q) => q.id), [QUESTS[0].id]);
});

check('순서 위반 수락 거부 + 상태 무변경(동일 참조)', () => {
  const s = createStoryState({ silver: 10.5 });
  const r = acceptQuest(s, QUESTS[2].id);
  assert.equal(r.ok, false);
  assert.equal(r.error, 'prerequisite_incomplete');
  assert.equal(r.state, s);
  assert.equal(s.silver, 10.5);
  assert.deepEqual(s.claimedQuestIds, []);
});

check('액트 건너뛰기 거부 (Act I 미완료로 Act II 수락 불가)', () => {
  const s = createStoryState();
  const act2First = listQuestsByAct(2)[0];
  const r = acceptQuest(s, act2First.id);
  assert.equal(r.ok, false);
  assert.equal(r.state, s);
});

check('수락 전 완료 시도 거부 + 무변경', () => {
  const s = createStoryState();
  const q = QUESTS[0];
  const r = completeQuest(s, q.id, progressFor(q));
  assert.equal(r.ok, false);
  assert.equal(r.error, 'not_active');
  assert.equal(r.state, s);
});

check('available -> active -> completed 전이 + 대사 반환', () => {
  const s = createStoryState();
  const q = QUESTS[0];
  const a = acceptQuest(s, q.id);
  assert.equal(a.ok, true);
  assert.equal(a.dialogue, q.startDialogue[0]);
  assert.equal(getQuestStatus(a.state, q.id), 'active');
  assert.equal(getQuestStatus(s, q.id), 'available'); // 입력 무변경
  const c = completeQuest(a.state, q.id, progressFor(q));
  assert.equal(c.ok, true);
  assert.equal(c.dialogue, q.completeDialogue[0]);
  assert.equal(getQuestStatus(c.state, q.id), 'completed');
  assert.equal(getQuestStatus(c.state, QUESTS[1].id), 'available');
});

check('중복 수락 거부 + 무변경', () => {
  const s = createStoryState();
  const a = acceptQuest(s, QUESTS[0].id);
  const r = acceptQuest(a.state, QUESTS[0].id);
  assert.equal(r.ok, false);
  assert.equal(r.error, 'already_active');
  assert.equal(r.state, a.state);
});

check('완료 퀘스트 재수락 거부', () => {
  const s = playThrough(createStoryState(), [QUESTS[0]]);
  const r = acceptQuest(s, QUESTS[0].id);
  assert.equal(r.ok, false);
  assert.equal(r.error, 'already_completed');
  assert.equal(r.state, s);
});

check('미지 퀘스트 거부 + 무변경', () => {
  const s = createStoryState();
  assert.equal(acceptQuest(s, 'nope').error, 'unknown_quest');
  assert.equal(acceptQuest(s, 'nope').state, s);
  assert.equal(completeQuest(s, 'nope', {}).state, s);
  assert.equal(getQuestStatus(s, 'nope'), null);
  assert.equal(getQuest('nope'), null);
});

// ---- 조건 ---------------------------------------------------------------------

check('조건 미충족 완료 거부: 상태·보상·원장 불변', () => {
  const s = createStoryState({ silver: 33.25 });
  const a = acceptQuest(s, QUESTS[0].id);
  const r = completeQuest(a.state, QUESTS[0].id, { zones: ['ashen_desert'] });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'objective_incomplete');
  assert.equal(r.state, a.state);
  assert.equal(r.state.silver, 33.25);
  assert.deepEqual(r.state.claimedQuestIds, []);
});

check('수량 조건 경계: count-1 거부, count 완료', () => {
  const s = playThrough(createStoryState(), QUESTS.slice(0, 1));
  const q = QUESTS[1]; // slay 10
  const a = acceptQuest(s, q.id);
  const under = completeQuest(a.state, q.id, { slain: { [q.objective.targetId]: q.objective.count - 1 } });
  assert.equal(under.ok, false);
  assert.equal(under.state, a.state);
  const exact = completeQuest(a.state, q.id, { slain: { [q.objective.targetId]: q.objective.count } });
  assert.equal(exact.ok, true);
});

check('오염된 progress는 예외 없이 조건 미충족', () => {
  const q = QUESTS[1];
  for (const bad of [null, undefined, 42, 'x', [], { slain: null }, { slain: { [q.objective.targetId]: NaN } },
    { slain: { [q.objective.targetId]: -5 } }, { slain: { [q.objective.targetId]: 9.5 } },
    { zones: 'arden_monastery' }, { zones: [42] }]) {
    assert.equal(checkObjective(q, bad), false, JSON.stringify(bad));
  }
});

// ---- 보상 / 멱등성 --------------------------------------------------------------

check('보상 원자 지급: 스킬+1·스탯+5·룬·해금·소수 은화', () => {
  // Act I 전체 진행: q1 해금+은화, q2 스탯+5, q3 스킬+1+룬, q5 스킬+1/스탯+5/해금
  const s = playThrough(createStoryState({ silver: 0.25 }), listQuestsByAct(1));
  assert.equal(s.skillPoints, 2);
  assert.equal(s.statPoints, 10);
  assert.equal(s.inventory['rune:tal'], 1);
  assert.equal(s.inventory.crypt_key, 1);
  assert.ok(isZoneUnlocked(s, 'monastery_crypt'));
  assert.ok(isZoneUnlocked(s, 'ashen_desert'));
  const expectedSilver = 0.25 + listQuestsByAct(1).reduce((sum, q) => sum + (q.reward.silver ?? 0), 0);
  assert.equal(s.silver, expectedSilver); // 소수 은화 보존(절삭 없음)
  assert.equal(s.claimedQuestIds.length, 5);
});

check('같은 퀘스트 재완료는 duplicate 재생, 보상·해금 재지급 없음', () => {
  const s = playThrough(createStoryState(), [QUESTS[0]]);
  const r = completeQuest(s, QUESTS[0].id, progressFor(QUESTS[0]));
  assert.equal(r.ok, true);
  assert.equal(r.duplicate, true);
  assert.equal(r.reward, null);
  assert.equal(r.state, s);
  assert.equal(s.unlockedZones.filter((z) => z === 'monastery_crypt').length, 1);
});

check('저장·재로드(JSON) 후에도 재수령 차단', () => {
  const s = playThrough(createStoryState({ silver: 7.5 }), QUESTS.slice(0, 3));
  const saved = serializeStoryState(s);
  assert.equal(typeof saved, 'string');
  const restored = restoreStoryState(saved);
  assert.deepEqual(restored, s);
  const r = completeQuest(restored, QUESTS[2].id, progressFor(QUESTS[2]));
  assert.equal(r.duplicate, true);
  assert.equal(r.state.skillPoints, s.skillPoints);
  assert.equal(r.state.inventory['rune:tal'], 1);
  // 재로드 후에도 다음 퀘스트는 정상 진행 가능
  const next = acceptQuest(restored, QUESTS[3].id);
  assert.equal(next.ok, true);
});

check('지급-원장 불일치 저장본 거부 (claimed만/완료만/중복 원장)', () => {
  const s = playThrough(createStoryState(), [QUESTS[0]]);
  const noClaim = JSON.parse(serializeStoryState(s));
  noClaim.claimedQuestIds = [];
  assert.equal(restoreStoryState(JSON.stringify(noClaim)), null);
  const noStatus = JSON.parse(serializeStoryState(s));
  noStatus.questStatus = {};
  assert.equal(restoreStoryState(noStatus), null);
  const dupClaim = JSON.parse(serializeStoryState(s));
  dupClaim.claimedQuestIds.push(QUESTS[0].id);
  assert.equal(restoreStoryState(dupClaim), null);
});

check('순서 건너뛴 완료 저장본 거부', () => {
  const s = createStoryState();
  const bad = {
    ...s,
    questStatus: { [QUESTS[1].id]: 'completed' },
    claimedQuestIds: [QUESTS[1].id],
  };
  assert.equal(restoreStoryState(bad), null);
  assert.equal(acceptQuest(bad, QUESTS[0].id).error, 'invalid_state');
});

check('구역 해금은 1회만 (이미 해금된 구역 재추가 없음)', () => {
  const s = createStoryState({ unlockedZones: ['arden_monastery', 'monastery_crypt'] });
  const done = playThrough(s, [QUESTS[0]]);
  assert.equal(done.unlockedZones.filter((z) => z === 'monastery_crypt').length, 1);
});

// ---- 입력 무변경 / 오염 입력 ------------------------------------------------------

check('동결(frozen) 입력에도 전이 가능, 입력 무변경', () => {
  const s = deepFreeze(createStoryState({ silver: 1.5, inventory: { potion: 2 } }));
  const a = acceptQuest(s, QUESTS[0].id);
  assert.equal(a.ok, true);
  const frozenActive = deepFreeze(a.state);
  const c = completeQuest(frozenActive, QUESTS[0].id, deepFreeze(progressFor(QUESTS[0])));
  assert.equal(c.ok, true);
  assert.equal(s.silver, 1.5);
  assert.deepEqual(s.questStatus, {});
});

check('오염 상태는 예외 없이 거부', () => {
  for (const bad of [null, undefined, 42, 'x', [], {}, { version: 1 },
    { ...createStoryState(), silver: NaN },
    { ...createStoryState(), silver: -1 },
    { ...createStoryState(), skillPoints: 1.5 },
    { ...createStoryState(), inventory: { x: 0 } },
    { ...createStoryState(), inventory: { x: -2 } },
    { ...createStoryState(), claimedQuestIds: ['unknown_quest'] },
    { ...createStoryState(), questStatus: { [QUESTS[0].id]: 'weird' } }]) {
    assert.equal(acceptQuest(bad, QUESTS[0].id).ok, false);
    assert.equal(completeQuest(bad, QUESTS[0].id, {}).ok, false);
    assert.equal(serializeStoryState(bad), null);
    assert.equal(restoreStoryState(bad), null);
  }
  assert.equal(restoreStoryState('{broken json'), null);
});

check('createStoryState 오염 입력은 null, 소수 은화 보존', () => {
  assert.equal(createStoryState({ silver: NaN }), null);
  assert.equal(createStoryState({ silver: -0.5 }), null);
  assert.equal(createStoryState('x'), null);
  assert.equal(createStoryState({ silver: 12.75 }).silver, 12.75);
});

// ---- RNG 양쪽 호환 ----------------------------------------------------------------

check('함수형 RNG와 {next()} RNG 모두 대사 변형 선택', () => {
  const q = QUESTS[0]; // 개시 대사 2종
  const s = createStoryState();
  const fn = acceptQuest(s, q.id, () => 0.99);
  assert.equal(fn.ok, true);
  assert.equal(fn.dialogue, q.startDialogue[1]);
  const obj = acceptQuest(s, q.id, { next: () => 0 });
  assert.equal(obj.ok, true);
  assert.equal(obj.dialogue, q.startDialogue[0]);
});

check('잘못된 RNG는 invalid_rng 거부 + 무변경', () => {
  const s = createStoryState();
  for (const badRng of [() => NaN, () => 1, () => -0.1, () => Infinity,
    () => { throw new Error('boom'); }, { next: () => 'x' }, 42, {}]) {
    const r = acceptQuest(s, QUESTS[0].id, badRng);
    assert.equal(r.ok, false);
    assert.equal(r.error, 'invalid_rng');
    assert.equal(r.state, s);
  }
  const a = acceptQuest(s, QUESTS[0].id);
  const c = completeQuest(a.state, QUESTS[0].id, progressFor(QUESTS[0]), () => NaN);
  assert.equal(c.error, 'invalid_rng');
  assert.equal(c.state, a.state);
  assert.deepEqual(c.state.claimedQuestIds, []);
});

check('duplicate 재생은 RNG를 소비하지 않는다', () => {
  const s = playThrough(createStoryState(), [QUESTS[0]]);
  let calls = 0;
  const r = completeQuest(s, QUESTS[0].id, progressFor(QUESTS[0]), () => { calls += 1; return NaN; });
  assert.equal(r.duplicate, true);
  assert.equal(calls, 0);
});

// ---- 전체 플레이스루 ----------------------------------------------------------------

check('Act I~IV 전체 진행: 총 보상·원장·해금 정합', () => {
  const s = playThrough(createStoryState(), QUESTS);
  assert.equal(s.claimedQuestIds.length, QUESTS.length);
  assert.equal(s.skillPoints, QUESTS.reduce((n, q) => n + (q.reward.skillPoints ?? 0), 0));
  assert.equal(s.statPoints, QUESTS.reduce((n, q) => n + (q.reward.statPoints ?? 0), 0));
  assert.equal(s.silver, QUESTS.reduce((n, q) => n + (q.reward.silver ?? 0), 0));
  for (const q of QUESTS) {
    assert.equal(getQuestStatus(s, q.id), 'completed');
    if (q.reward.unlockZone) assert.ok(isZoneUnlocked(s, q.reward.unlockZone), q.id);
  }
  assert.deepEqual(availableQuests(s), []);
  // 최종 저장·재로드 후에도 전부 duplicate
  const restored = restoreStoryState(serializeStoryState(s));
  const r = completeQuest(restored, QUESTS[QUESTS.length - 1].id, progressFor(QUESTS[QUESTS.length - 1]));
  assert.equal(r.duplicate, true);
  assert.equal(r.state.silver, s.silver);
});

check('default export 정합', () => {
  assert.equal(story.QUESTS, QUESTS);
  assert.equal(typeof story.acceptQuest, 'function');
  assert.equal(typeof story.completeQuest, 'function');
});

console.log(`\n${passed} checks passed`);
