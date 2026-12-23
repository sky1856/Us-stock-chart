// GEMINI 4번 일감 QA: 2막 퀘스트·NPC 분기 상태 머신 & 보상 중복 방지 테스트 (Node v18 단독 실행).
// 실행: node medieval-guild/qa/test_act2_quest_state_gemini.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MODULE_PATH = path.resolve(__dirname, '../src/rpg/act2_quest_state_gemini.js');
const SOURCE = fs.readFileSync(MODULE_PATH, 'utf8');
const mod = await import(
  `data:text/javascript;base64,${Buffer.from(SOURCE, 'utf8').toString('base64')}`
);

const {
  MODULE_ID,
  MODULE_VERSION,
  BLOCK_META,
  QUEST_STATES,
  ACT2_QUEST_CATALOG,
  ACT2_NPC_IDS,
  ACT2_ENTRY_REQUIREMENT,
  createInitialQuestState,
  transitionQuest,
  claimQuestReward,
  getNpcDialogueKey,
  validateQuestState,
} = mod;

let passed = 0;
let total = 0;

function test(name, fn) {
  total += 1;
  fn();
  passed += 1;
  console.log(`PASS [${total}] ${name}`);
}

function mustOk(res, label) {
  assert.equal(res.ok, true, `${label} failed: ${res.error || JSON.stringify(res.errors)}`);
  return res;
}

// 명시적 2막 진입 증거(level >= 12 는 호출부에서 지정)
const ENTRY = Object.freeze({
  bridgeState: 'arrived',
  records: Object.freeze([ACT2_ENTRY_REQUIREMENT.requiredRecord]),
});

// 1. 모듈 정합성 & 순수성 정적 검사
test('module metadata alignment and purity (no import, no DOM, no Math.random)', () => {
  assert.equal(MODULE_ID, 'act2_quest_state_gemini');
  assert.equal(BLOCK_META.id, MODULE_ID);
  assert.equal(BLOCK_META.version, MODULE_VERSION);
  assert.equal(BLOCK_META.kind, 'pure');
  assert.deepEqual(BLOCK_META.deps, []);
  assert.equal(/^\s*import\s+/m.test(SOURCE), false, 'unexpected import statement');
  assert.equal(/\bMath\.random\s*\(/.test(SOURCE), false, 'unexpected Math.random call');
  assert.equal(/\b(window|document|localStorage)\b/.test(SOURCE), false, 'unexpected DOM ref');
});

// 2. 1막/브리지 미완료 진입 차단
test('entry gate keeps all quests locked when bridge or level requirement unmet', () => {
  const lowLv = mustOk(createInitialQuestState({ playerLevel: 11, ...ENTRY }), 'lowLv').state;
  assert.equal(lowLv.entryUnlocked, false);
  assert.equal(lowLv.quests.h1_arrival_seal, QUEST_STATES.LOCKED);
  const blocked = transitionQuest(lowLv, { type: 'accept', questId: 'h1_arrival_seal' });
  assert.equal(blocked.ok, false);

  const badBridge = mustOk(
    createInitialQuestState({ playerLevel: 15, ...ENTRY, bridgeState: 'departing' }),
    'badBridge'
  ).state;
  assert.equal(badBridge.entryUnlocked, false);

  const noRecord = mustOk(
    createInitialQuestState({ playerLevel: 15, ...ENTRY, records: [] }),
    'noRecord'
  ).state;
  assert.equal(noRecord.entryUnlocked, false);
});

// 3. 정상 선행 조건 해금 및 퀘스트 완료→보상 수령
test('prerequisite chain unlocks h1 -> h2 -> h3 sequentially', () => {
  let state = mustOk(createInitialQuestState({ playerLevel: 20, ...ENTRY }), 'init').state;
  assert.equal(state.quests.h1_arrival_seal, QUEST_STATES.AVAILABLE);
  assert.equal(state.quests.h2_tide_chart, QUEST_STATES.LOCKED);

  // 선행 미완료 상태에서 h2 수락 시도 → 거부
  assert.equal(transitionQuest(state, { type: 'accept', questId: 'h2_tide_chart' }).ok, false);

  state = mustOk(transitionQuest(state, { type: 'accept', questId: 'h1_arrival_seal' }), 'acc h1').state;
  state = mustOk(transitionQuest(state, { type: 'complete', questId: 'h1_arrival_seal' }), 'cmp h1').state;
  assert.equal(state.quests.h2_tide_chart, QUEST_STATES.AVAILABLE);

  const claim1 = mustOk(claimQuestReward(state, 'h1_arrival_seal'), 'claim h1');
  assert.equal(claim1.granted, true);
  assert.equal(claim1.state.totals.silver, 120);
  assert.equal(claim1.state.totals.xp, 400);
});

// 4. 보상 중복 수령 방지 (idempotent claim)
test('repeated claim_reward is idempotent and never double-grants', () => {
  let state = mustOk(createInitialQuestState({ playerLevel: 20, ...ENTRY }), 'init').state;
  state = mustOk(transitionQuest(state, { type: 'accept', questId: 'h1_arrival_seal' }), 'acc').state;
  state = mustOk(transitionQuest(state, { type: 'complete', questId: 'h1_arrival_seal' }), 'cmp').state;

  const first = mustOk(claimQuestReward(state, 'h1_arrival_seal'), 'first');
  assert.equal(first.granted, true);
  assert.equal(first.alreadyClaimed, false);

  const second = mustOk(claimQuestReward(first.state, 'h1_arrival_seal'), 'second');
  assert.equal(second.granted, false);
  assert.equal(second.alreadyClaimed, true);
  assert.equal(second.state.totals.silver, 120);
  assert.equal(second.state.totals.xp, 400);

  // 완료 전 수령 시도 → fail-closed
  const tooEarly = claimQuestReward(second.state, 'h2_tide_chart');
  assert.equal(tooEarly.ok, false);
});

// 5. 포기→재수락, 실패→재수락, 저장 복구 후 보상 중복 방지
test('abandon/fail/reaccept and restore preserve claimed rewards and lock completed quests', () => {
  let state = mustOk(createInitialQuestState({ playerLevel: 20, ...ENTRY }), 'init').state;
  state = mustOk(transitionQuest(state, { type: 'accept', questId: 'h1_arrival_seal' }), 'acc h1').state;
  state = mustOk(transitionQuest(state, { type: 'abandon', questId: 'h1_arrival_seal' }), 'abn h1').state;
  assert.equal(state.quests.h1_arrival_seal, QUEST_STATES.ABANDONED);

  state = mustOk(transitionQuest(state, { type: 'reaccept', questId: 'h1_arrival_seal' }), 're h1').state;
  state = mustOk(transitionQuest(state, { type: 'fail', questId: 'h1_arrival_seal' }), 'fail h1').state;
  state = mustOk(transitionQuest(state, { type: 'reaccept', questId: 'h1_arrival_seal' }), 're2 h1').state;
  state = mustOk(transitionQuest(state, { type: 'complete', questId: 'h1_arrival_seal' }), 'cmp h1').state;

  const claim = mustOk(claimQuestReward(state, 'h1_arrival_seal'), 'claim h1');
  const restored = mustOk(transitionQuest(claim.state, { type: 'restore' }), 'restore');
  const reClaim = mustOk(claimQuestReward(restored.state, 'h1_arrival_seal'), 'reClaim');
  assert.equal(reClaim.granted, false);
  assert.equal(reClaim.alreadyClaimed, true);
  assert.equal(reClaim.state.totals.silver, 120);

  // 완료된 퀘스트는 포기/재수락/완료 재전이 모두 거부
  assert.equal(transitionQuest(reClaim.state, { type: 'abandon', questId: 'h1_arrival_seal' }).ok, false);
  assert.equal(transitionQuest(reClaim.state, { type: 'reaccept', questId: 'h1_arrival_seal' }).ok, false);
});

// 6. NPC 분기 선택 필수 & 상호배타 잠금 & 보너스 보상 반영
test('branch quest requires exclusive branch choice and awards branch bonus once', () => {
  let state = mustOk(createInitialQuestState({ playerLevel: 20, ...ENTRY }), 'init').state;
  for (const qid of ['h1_arrival_seal', 'h2_tide_chart', 'h3_salt_warehouse']) {
    state = mustOk(transitionQuest(state, { type: 'accept', questId: qid }), `acc ${qid}`).state;
    state = mustOk(transitionQuest(state, { type: 'complete', questId: qid }), `cmp ${qid}`).state;
  }

  state = mustOk(transitionQuest(state, { type: 'accept', questId: 'h4_lighthouse_oil' }), 'acc h4').state;
  // 분기 미선택 완료 시도 → 거부
  assert.equal(transitionQuest(state, { type: 'complete', questId: 'h4_lighthouse_oil' }).ok, false);
  // 알 수 없는 분기 ID → 거부
  assert.equal(
    transitionQuest(state, { type: 'choose_branch', questId: 'h4_lighthouse_oil', branchId: 'fake' }).ok,
    false
  );

  state = mustOk(
    transitionQuest(state, {
      type: 'choose_branch',
      questId: 'h4_lighthouse_oil',
      branchId: 'odo_salt_barrier',
    }),
    'choose odo'
  ).state;
  // 다른 분기로 번복 시도 → 거부
  assert.equal(
    transitionQuest(state, {
      type: 'choose_branch',
      questId: 'h4_lighthouse_oil',
      branchId: 'mara_flare',
    }).ok,
    false
  );

  state = mustOk(transitionQuest(state, { type: 'complete', questId: 'h4_lighthouse_oil' }), 'cmp h4').state;
  const claimed = mustOk(claimQuestReward(state, 'h4_lighthouse_oil'), 'claim h4');
  assert.equal(claimed.reward.silver, 380); // base 300 + odo bonus 80
  assert.equal(claimed.reward.xp, 1250); // base 1150 + odo bonus 100
  assert.deepEqual(claimed.reward.items, ['lamp_oil']);
});

// 7. 전체 메인 체인(h1~h8) 완주 검증
test('full act 2 main chain h1..h8 completes with consistent totals', () => {
  let state = mustOk(createInitialQuestState({ playerLevel: 20, ...ENTRY }), 'init').state;
  const branchChoices = {
    h4_lighthouse_oil: 'mara_flare',
    h7_fortress_gate: 'lune_ritual',
  };
  const mainIds = ACT2_QUEST_CATALOG.filter((q) => q.kind === 'main').map((q) => q.id);
  for (const qid of mainIds) {
    state = mustOk(transitionQuest(state, { type: 'accept', questId: qid }), `acc ${qid}`).state;
    if (branchChoices[qid]) {
      state = mustOk(
        transitionQuest(state, { type: 'choose_branch', questId: qid, branchId: branchChoices[qid] }),
        `br ${qid}`
      ).state;
    }
    state = mustOk(transitionQuest(state, { type: 'complete', questId: qid }), `cmp ${qid}`).state;
    state = mustOk(claimQuestReward(state, qid), `clm ${qid}`).state;
  }
  assert.equal(state.quests.h8_fallen_archbishop, QUEST_STATES.COMPLETED);
  // h1..h8 base silver 3140 + mara 40 + lune 40 = 3220
  assert.equal(state.totals.silver, 3220);
  // h1..h8 base xp 12900 + mara 150 + lune 260 = 13310
  assert.equal(state.totals.xp, 13310);
  assert.equal(state.totals.items.includes('archbishop_relic'), true);
  assert.equal(validateQuestState(state).ok, true);
});

// 8. NPC 대사 상태 키 매핑 및 알 수 없는 NPC 거부
test('getNpcDialogueKey maps greeting/active/done and rejects unknown NPC', () => {
  let state = mustOk(createInitialQuestState({ playerLevel: 20, ...ENTRY }), 'init').state;
  assert.equal(mustOk(getNpcDialogueKey(state, 'harbormaster_bren'), 'bren greet').key, 'greeting');
  state = mustOk(transitionQuest(state, { type: 'accept', questId: 'h1_arrival_seal' }), 'acc h1').state;
  assert.equal(mustOk(getNpcDialogueKey(state, 'harbormaster_bren'), 'bren active').key, 'active');
  assert.equal(getNpcDialogueKey(state, 'ghost_npc').ok, false);
  for (const npcId of ACT2_NPC_IDS) {
    assert.equal(getNpcDialogueKey(state, npcId).ok, true);
  }
});

// 9. 반례: undefined / 던지는 getter / 접근자 / 프로토타입 키 / 누락 ID fail-closed
test('fail-closed on undefined, throwing getter, prototype key, and missing quest ID', () => {
  const defaultState = createInitialQuestState(undefined);
  assert.equal(defaultState.ok, true); // default arg
  assert.equal(defaultState.state.entryUnlocked, false); // 회귀: 기본 인자로 가짜 해금 금지
  assert.equal(defaultState.state.quests.h1_arrival_seal, QUEST_STATES.LOCKED);
  assert.equal(createInitialQuestState(null).ok, false);
  assert.equal(transitionQuest(undefined, { type: 'accept', questId: 'h1_arrival_seal' }).ok, false);
  assert.equal(transitionQuest({}, undefined).ok, false);

  let getterRan = false;
  const evilOpts = {};
  Object.defineProperty(evilOpts, 'playerLevel', {
    enumerable: true,
    get() {
      getterRan = true;
      throw new Error('boom');
    },
  });
  const res = createInitialQuestState(evilOpts);
  assert.equal(res.ok, false);
  assert.equal(getterRan, false, 'throwing getter must never execute');

  const evilAction = {};
  Object.defineProperty(evilAction, 'questId', {
    enumerable: true,
    get() {
      getterRan = true;
      throw new Error('boom');
    },
  });
  const initState = mustOk(createInitialQuestState({ playerLevel: 20, ...ENTRY }), 'init').state;
  const res2 = transitionQuest(initState, evilAction);
  assert.equal(res2.ok, false);
  assert.equal(getterRan, false, 'throwing getter on action must never execute');

  const missingQuest = JSON.parse(JSON.stringify(initState));
  delete missingQuest.quests.h8_fallen_archbishop;
  assert.equal(validateQuestState(missingQuest).ok, false);

  const protoObj = JSON.parse('{"__proto__":{"polluted":true}}');
  assert.equal(validateQuestState(protoObj).ok, false);
});

// 10. 레벨 부족 해금 제어 및 set_level 해금
test('set_level unlocks newly eligible quests without mutating previous state', () => {
  const init = mustOk(createInitialQuestState({ playerLevel: 12, ...ENTRY }), 'lv12').state;
  assert.equal(init.quests.h1_arrival_seal, QUEST_STATES.AVAILABLE);
  let s = mustOk(transitionQuest(init, { type: 'accept', questId: 'h1_arrival_seal' }), 'acc h1').state;
  s = mustOk(transitionQuest(s, { type: 'complete', questId: 'h1_arrival_seal' }), 'cmp h1').state;
  // h2는 minLevel 13이므로 레벨 12에서는 여전히 LOCKED
  assert.equal(s.quests.h2_tide_chart, QUEST_STATES.LOCKED);
  assert.equal(transitionQuest(s, { type: 'accept', questId: 'h2_tide_chart' }).ok, false);

  const leveled = mustOk(transitionQuest(s, { type: 'set_level', level: 13 }), 'lv13').state;
  assert.equal(leveled.quests.h2_tide_chart, QUEST_STATES.AVAILABLE);
  // 원본 불변성 확인
  assert.equal(s.quests.h2_tide_chart, QUEST_STATES.LOCKED);
});

// --- DOT #573 실반례 회귀 테스트 ---

test('regression: default createInitialQuestState() is fail-closed (no fake entryUnlocked=true)', () => {
  const def = mustOk(createInitialQuestState(), 'default').state;
  assert.equal(def.entryUnlocked, false);
  assert.equal(def.playerLevel, 1);
  for (const id of ACT2_QUEST_CATALOG.map((q) => q.id)) {
    assert.equal(def.quests[id], QUEST_STATES.LOCKED);
  }
  // 레벨만 높고 증거 없음 / 증거 일부만 있음 → 여전히 미해금
  assert.equal(mustOk(createInitialQuestState({ playerLevel: 20 }), 'lvOnly').state.entryUnlocked, false);
  assert.equal(mustOk(createInitialQuestState({ playerLevel: 20, bridgeState: 'arrived' }), 'noRecord').state.entryUnlocked, false);
  assert.equal(
    mustOk(createInitialQuestState({ playerLevel: 20, records: [ACT2_ENTRY_REQUIREMENT.requiredRecord] }), 'noBridge').state.entryUnlocked,
    false
  );
  assert.equal(mustOk(createInitialQuestState({ playerLevel: 20, ...ENTRY }), 'full').state.entryUnlocked, true);
});

test('regression: forged state (playerLevel=1, h1~h4 completed, branches={}) is rejected and cannot claim h4 reward', () => {
  const base = mustOk(createInitialQuestState({ playerLevel: 20, ...ENTRY }), 'init').state;
  const forged = JSON.parse(JSON.stringify(base));
  forged.playerLevel = 1;
  forged.quests.h1_arrival_seal = QUEST_STATES.COMPLETED;
  forged.quests.h2_tide_chart = QUEST_STATES.COMPLETED;
  forged.quests.h3_salt_warehouse = QUEST_STATES.COMPLETED;
  forged.quests.h4_lighthouse_oil = QUEST_STATES.COMPLETED;
  forged.branches = {};
  forged.claimedRewards = {};
  forged.totals = { silver: 0, xp: 0, items: [] };
  forged.history = [];

  const v = validateQuestState(forged);
  assert.equal(v.ok, false);
  assert.ok(v.errors.some((e) => e.includes('player-level-below-min-level')));
  assert.ok(v.errors.some((e) => e.includes('branch-choice-missing')));
  assert.ok(v.errors.some((e) => e.includes('entryUnlocked:below-min-level')));

  const claim = claimQuestReward(forged, 'h4_lighthouse_oil');
  assert.equal(claim.ok, false);

  // 레벨은 정상이어도 분기 없는 h4 완료 상태는 거부
  const forged2 = JSON.parse(JSON.stringify(base));
  forged2.quests.h1_arrival_seal = QUEST_STATES.COMPLETED;
  forged2.quests.h2_tide_chart = QUEST_STATES.COMPLETED;
  forged2.quests.h3_salt_warehouse = QUEST_STATES.COMPLETED;
  forged2.quests.h4_lighthouse_oil = QUEST_STATES.COMPLETED;
  forged2.branches = {};
  assert.equal(validateQuestState(forged2).ok, false);
  assert.equal(claimQuestReward(forged2, 'h4_lighthouse_oil').ok, false);
});

test('regression: prerequisite, claim reward and totals consistency are enforced', () => {
  let state = mustOk(createInitialQuestState({ playerLevel: 20, ...ENTRY }), 'init').state;
  state = mustOk(transitionQuest(state, { type: 'accept', questId: 'h1_arrival_seal' }), 'acc h1').state;
  state = mustOk(transitionQuest(state, { type: 'complete', questId: 'h1_arrival_seal' }), 'cmp h1').state;
  const claimed = mustOk(claimQuestReward(state, 'h1_arrival_seal'), 'claim h1');
  assert.equal(validateQuestState(claimed.state).ok, true);

  // 선행 조건 위반: h1을 되돌리고 h2를 active로 위조
  const brokenPrereq = JSON.parse(JSON.stringify(state));
  brokenPrereq.quests.h2_tide_chart = QUEST_STATES.ACTIVE;
  brokenPrereq.quests.h1_arrival_seal = QUEST_STATES.AVAILABLE;
  assert.equal(validateQuestState(brokenPrereq).ok, false);

  // 보상 금액 위조
  const forgedReward = JSON.parse(JSON.stringify(claimed.state));
  forgedReward.claimedRewards.h1_arrival_seal.silver = 9999;
  assert.equal(validateQuestState(forgedReward).ok, false);

  // 누적 합계 위조
  const forgedTotals = JSON.parse(JSON.stringify(claimed.state));
  forgedTotals.totals.silver += 500;
  assert.equal(validateQuestState(forgedTotals).ok, false);
  const forgedItems = JSON.parse(JSON.stringify(claimed.state));
  forgedItems.totals.items.push('fake_item');
  assert.equal(validateQuestState(forgedItems).ok, false);

  // 분기 선택 전 완료 퀘스트에 분기 기록이 붙은 경우도 거부
  let s = mustOk(createInitialQuestState({ playerLevel: 20, ...ENTRY }), 'init2').state;
  s = mustOk(transitionQuest(s, { type: 'accept', questId: 'h1_arrival_seal' }), 'acc h1b').state;
  s = mustOk(transitionQuest(s, { type: 'complete', questId: 'h1_arrival_seal' }), 'cmp h1b').state;
  const badBranch = JSON.parse(JSON.stringify(s));
  badBranch.branches.h4_lighthouse_oil = 'mara_flare'; // h4는 아직 LOCKED
  assert.equal(validateQuestState(badBranch).ok, false);
});

console.log(`\nALL PASSED: ${passed}/${total}`);
