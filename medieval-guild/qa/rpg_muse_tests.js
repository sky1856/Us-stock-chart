// 뮤즈 RPG 모듈 단위 테스트 — qa/rpg_muse.html 또는 node로 실행.
// node: node qa/rpg_muse_tests.js  (ESM)
import { GEAR_ITEMS, getGear, shopPrice, sellPrice, rollDrop, equipStats, STARTER_TRADE_NET } from '../src/rpg/gear.js';
import { QUESTS, getQuest, canAccept, evaluateQuest, claimReward, cappedReward, netRewardCap, createQuestInstance, recordQuestProgress, settleQuestReward } from '../src/rpg/quests.js';
import { createCombat, applyAction, combatLoot, LOOT_SILVER_CAP } from '../src/rpg/combat.js';
import { createRng } from '../src/rng.js';

let pass = 0, fail = 0;
const results = [];
function check(name, cond) {
  results.push({ name, ok: !!cond });
  if (cond) pass++; else fail++;
}

// gear: 되팔기 무한 생성 불가 — 모든 아이템, 모든 도시/신뢰 조합에서 sell < buy
let arbitrageFree = true;
for (const item of GEAR_ITEMS) {
  for (const cityCoef of [0.8, 1, 1.3]) {
    for (const trust of [0, 50, 100, 160]) {
      if (!(sellPrice(item) < shopPrice(item, { cityCoef, trust }))) arbitrageFree = false;
    }
  }
}
check('gear: 되팔기 가격 < 구매가 (전 조합)', arbitrageFree);
check('gear: 입문 장비 가격 = 기본 무역 순익(34.74)의 1~2배',
  GEAR_ITEMS.filter((i) => i.grade === 'common').every((i) => i.price >= STARTER_TRADE_NET && i.price <= STARTER_TRADE_NET * 2));
check('gear: 슬롯 4종 존재', ['weapon', 'armor', 'wagon', 'relic'].every((s) => GEAR_ITEMS.some((i) => i.slot === s)));
check('gear: getGear 미지 id는 null', getGear('nope') === null && shopPrice('nope') === null);

// gear: 드롭 결정론 (같은 시드 = 같은 결과), 등급 풀 유효
const drops1 = Array.from({ length: 50 }, () => rollDrop(createRng(42), { source: 'pirate' }).itemId);
const rngA = createRng(7); const seqA = Array.from({ length: 20 }, () => rollDrop(rngA, { source: 'ruin', luck: 3 }).itemId);
const rngB = createRng(7); const seqB = Array.from({ length: 20 }, () => rollDrop(rngB, { source: 'ruin', luck: 3 }).itemId);
check('gear: 드롭 결정론', JSON.stringify(seqA) === JSON.stringify(seqB));
check('gear: 드롭 결과 유효', drops1.every((id) => id === null || getGear(id)));
const rngC = createRng(99);
let noneCount = 0; for (let i = 0; i < 1000; i++) if (!rollDrop(rngC, { source: 'bandit' }).itemId) noneCount++;
check('gear: bandit 무드롭 비율 40~70%', noneCount > 400 && noneCount < 700);
check('gear: equipStats 슬롯 중복은 마지막만', equipStats(['w_rusty_sword', 'w_steel_blade']).atk === 5);
check('gear: equipStats 합산', equipStats(['w_steel_blade', 'a_chainmail', 'c_cargo_rack']).cargo === 2);

// quests: 순보상 캡 (무역 순익 가설 초과 금지)
check('quests: 전 의뢰 순보상 ≤ 캡', QUESTS.every((q) => cappedReward(q) - q.cost <= netRewardCap(q)));
check('quests: 도시 5곳 의뢰 존재', ['arden', 'castel', 'miren', 'saltmier', 'velkar'].every((c) => QUESTS.some((q) => q.city === c)));
check('quests: 수락 조건(신뢰)', canAccept('q_escort_castel_1', { trust: 10 }).ok === false
  && canAccept('q_escort_castel_1', { trust: 60 }).ok === true);
check('quests: 중복 수락 차단', canAccept('q_bounty_miren_1', { activeQuestIds: ['q_bounty_miren_1'] }).reason === 'already_active');
check('quests: 반복 쿨다운', canAccept('q_bounty_miren_1', { turn: 5, lastCompletedTurnByQuest: { q_bounty_miren_1: 4 } }).reason === 'cooldown'
  && canAccept('q_bounty_miren_1', { turn: 8, lastCompletedTurnByQuest: { q_bounty_miren_1: 4 } }).ok === true);
check('quests: 달성 판정', evaluateQuest('q_bounty_miren_1', { count: 1 }).done === false
  && evaluateQuest('q_bounty_miren_1', { count: 2 }).done === true);
// quests: 보상 멱등 — 저장 인스턴스가 done:true일 때만, 같은 rewardId 재청구 시 0 지급
const instDone = recordQuestProgress(createQuestInstance('q_bounty_miren_1', 'inst-1', 1), 2);
const first = claimReward('q_bounty_miren_1', 'inst-1', [], [instDone]);
const second = claimReward('q_bounty_miren_1', 'inst-1', [first.rewardId], [instDone]);
check('quests: 보상 1회 지급', first.ok && first.silver === cappedReward(getQuest('q_bounty_miren_1')));
check('quests: 보상 중복 지급 차단', !second.ok && second.reason === 'already_paid' && second.silver === 0);
check('quests: instanceId 없으면 무효', claimReward('q_bounty_miren_1', '', [], [instDone]).ok === false);
// 닷 반례: 목표 미달(done:false) 의뢰는 70은화를 산출하면 안 된다
const instNotDone = recordQuestProgress(createQuestInstance('q_bounty_miren_1', 'inst-2', 1), 1);
const notDoneClaim = claimReward('q_bounty_miren_1', 'inst-2', [], [instNotDone]);
check('quests: 목표 미달(done:false) 0 지급', instNotDone.done === false
  && !notDoneClaim.ok && notDoneClaim.reason === 'not_done' && notDoneClaim.silver === 0);
// 닷 반례: instanceId를 바꾸면 저장 인스턴스가 없어 재산출 불가
const renamedClaim = claimReward('q_bounty_miren_1', 'inst-1-renamed', [first.rewardId], [instDone]);
check('quests: instanceId 변경 재산출 차단', !renamedClaim.ok
  && renamedClaim.reason === 'unknown_instance' && renamedClaim.silver === 0);
// 저장 인스턴스 없이(구 호출 방식) 청구해도 지급 불가, questId 불일치도 불가
check('quests: 저장 인스턴스 없으면 0 지급',
  claimReward('q_bounty_miren_1', 'inst-1', [], []).silver === 0
  && claimReward('q_bounty_miren_1', 'inst-1', []).silver === 0);
check('quests: questId 불일치 인스턴스 0 지급',
  claimReward('q_escort_miren_1', 'inst-1', [], [instDone]).reason === 'unknown_instance');
// done만 위조하고 진행도가 모자라면 재평가에서 차단
const forgedDone = { ...instNotDone, instanceId: 'inst-3', done: true };
check('quests: done 위조(진행도 미달) 차단',
  claimReward('q_bounty_miren_1', 'inst-3', [], [forgedDone]).reason === 'not_done');
// claimed 표시된 인스턴스는 paidRewardIds가 비어도 재지급 불가
check('quests: claimed 인스턴스 재지급 차단',
  claimReward('q_bounty_miren_1', 'inst-1', [], [{ ...instDone, claimed: true }]).reason === 'already_paid');

// quests 통합: 은화 반영 + 지급 ID 저장이 한 상태 전이로 원자적으로 일어난다
const state0 = { silver: 100, trust: 50, awe: 10, questInstances: [instDone, instNotDone], paidRewardIds: [] };
const expectSilver = 100 + cappedReward(getQuest('q_bounty_miren_1'));
const state0Snapshot = JSON.stringify(state0);
const settled = settleQuestReward(state0, 'inst-1');
check('quests 통합: 정산 성공 시 은화+지급ID+claimed 동시 반영', settled.ok
  && settled.state.silver === expectSilver && settled.state.trust === 53 && settled.state.awe === 12
  && settled.state.paidRewardIds.includes('q_bounty_miren_1:inst-1')
  && settled.state.questInstances[0].claimed === true);
check('quests 통합: 정산 입력 state 불변', JSON.stringify(state0) === state0Snapshot);
// 재접속·중복 클릭 재현: 정산된 state로 다시 정산하면 은화·ID 모두 그대로
const settledAgain = settleQuestReward(settled.state, 'inst-1');
check('quests 통합: 재정산 시 중복 지급 없음', !settledAgain.ok
  && settledAgain.reason === 'already_paid' && settledAgain.state === settled.state
  && settledAgain.state.silver === expectSilver && settledAgain.state.paidRewardIds.length === 1);
// 목표 미달 정산: 부분 반영 없이 state 그대로
const settleNotDone = settleQuestReward(state0, 'inst-2');
check('quests 통합: 목표 미달 정산은 무변경', !settleNotDone.ok
  && settleNotDone.reason === 'not_done' && settleNotDone.state === state0
  && settleNotDone.state.silver === 100 && settleNotDone.state.paidRewardIds.length === 0);
// instanceId 변경 정산: 부분 반영 없이 state 그대로
const settleRenamed = settleQuestReward(settled.state, 'inst-1-renamed');
check('quests 통합: instanceId 변경 정산은 무변경', !settleRenamed.ok
  && settleRenamed.reason === 'unknown_instance' && settleRenamed.state === settled.state
  && settleRenamed.state.silver === expectSilver);

// combat: 순수성(입력 불변) + 결정론
const party = [{ id: 'asel', name: '아셀', hp: 30, maxHp: 30, atk: 8, def: 2, speed: 5 }];
const base = createCombat({ party, enemies: ['bandit', 'bandit'] });
const snapshot = JSON.stringify(base);
const r1 = applyAction(base, { type: 'attack' }, createRng(123));
check('combat: 입력 상태 불변', JSON.stringify(base) === snapshot);
const r2 = applyAction(base, { type: 'attack' }, createRng(123));
check('combat: 같은 시드 같은 결과', JSON.stringify(r1.state) === JSON.stringify(r2.state));
check('combat: 공격으로 적 피해', r1.state.enemies.some((e) => e.hp < e.maxHp));

// combat: 승리까지 진행 + 전리품 상한/멱등 키
let st = createCombat({ party: [{ ...party[0], atk: 20 }], enemies: ['bandit_chief', 'pirate_captain'] });
const rngFight = createRng(2026);
for (let i = 0; i < 20 && st.status === 'ongoing'; i++) st = applyAction(st, { type: 'attack' }, rngFight).state;
check('combat: 승리 도달', st.status === 'won');
const loot = combatLoot(st, createRng(5), { instanceId: 'fight-1', luck: 2 });
check('combat: 전리품 상한', loot.ok && loot.silver <= LOOT_SILVER_CAP && loot.lootId === 'combat:fight-1');
check('combat: 미승리 전리품 없음', combatLoot(base, createRng(5)).ok === false);

// combat: 뇌물/도주/방어/종료 후 행동
const bribed = applyAction(base, { type: 'bribe', silver: 100 }, createRng(1));
check('combat: 뇌물 성립', bribed.state.status === 'bribed' && bribed.events[0].cost === base.bribeCost);
check('combat: 뇌물 은화 부족', applyAction(base, { type: 'bribe', silver: 10 }, createRng(1)).events[0].reason === 'insufficient_silver');
check('combat: 종료 후 행동 무효', applyAction(bribed.state, { type: 'attack' }, createRng(1)).events[0].type === 'already_finished');
const defended = applyAction(base, { type: 'defend' }, createRng(3));
check('combat: 방어 후 라운드 진행', defended.state.round === 2 && defended.state.status === 'ongoing');
let fled = false;
for (let seed = 1; seed < 50 && !fled; seed++) {
  fled = applyAction(base, { type: 'flee' }, createRng(seed)).state.status === 'fled';
}
check('combat: 도주 성공 가능', fled);
// 패배 경로
let weak = createCombat({ party: [{ id: 'x', hp: 3, maxHp: 3, atk: 1, def: 0, speed: 1 }], enemies: ['pirate_captain'] });
const rngWeak = createRng(11);
for (let i = 0; i < 20 && weak.status === 'ongoing'; i++) weak = applyAction(weak, { type: 'attack' }, rngWeak).state;
check('combat: 패배 도달', weak.status === 'lost');

// combat: 파트너 스킬(회전 베기·치유·저주) + 쿨다운
const skillBase = createCombat({ party: [{ id: 'korban', name: '코르반', hp: 30, maxHp: 30, atk: 10, def: 2, speed: 5 }], enemies: ['bandit', 'bandit'] });
const cleaved = applyAction(skillBase, { type: 'skill', skill: 'cleave' }, createRng(77));
check('combat: 회전 베기 — 적 전체 피해', cleaved.state.enemies.every((e) => e.hp < e.maxHp));
check('combat: 스킬 쿨다운 설정', cleaved.state.skillCd === 1 && skillBase.skillCd === 0);
const cdBlock = applyAction({ ...skillBase, skillCd: 2 }, { type: 'skill', skill: 'cleave' }, createRng(77));
check('combat: 쿨다운 중 스킬 무효', cdBlock.events[0].type === 'skill_cooldown');
const rallyBase = createCombat({ party: [{ id: 'asel', name: '아셀', hp: 10, maxHp: 28, atk: 5, def: 2, speed: 4 }], enemies: ['bandit'] });
const rallied = applyAction(rallyBase, { type: 'skill', skill: 'rally' }, createRng(5));
check('combat: 장부의 외침 — 아군 회복', rallied.state.party[0].hp > 10 || rallied.state.party[0].hp === 28);
const hexBase = createCombat({ party: [{ id: 'lia', name: '리아', hp: 18, maxHp: 18, atk: 4, def: 1, speed: 5 }], enemies: ['bandit_chief'] });
const hexed = applyAction(hexBase, { type: 'skill', skill: 'hex' }, createRng(9));
check('combat: 소문의 저주 — 적 방어 −2', hexed.state.enemies[0].def === Math.max(0, hexBase.enemies[0].def - 2));

export const summary = { pass, fail, results };
if (typeof document === 'undefined') {
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.name}`);
  console.log(`\n${pass}/${pass + fail} passed`);
  if (fail) process.exitCode = 1;
}
