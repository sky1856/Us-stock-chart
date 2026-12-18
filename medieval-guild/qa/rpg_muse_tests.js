// 뮤즈 RPG 모듈 단위 테스트 — qa/rpg_muse.html 또는 node로 실행.
// node: node qa/rpg_muse_tests.js  (ESM)
import { GEAR_ITEMS, getGear, shopPrice, sellPrice, rollDrop, equipStats } from '../src/rpg/gear.js';
import { QUESTS, canAccept, evaluateQuest, claimReward, cappedReward, netRewardCap } from '../src/rpg/quests.js';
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
check('gear: 입문 장비 가격 40~90', GEAR_ITEMS.filter((i) => i.grade === 'common').every((i) => i.price >= 40 && i.price <= 90));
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
// quests: 보상 멱등 — 같은 rewardId 재청구 시 0 지급
const first = claimReward('q_bounty_miren_1', 'inst-1', []);
const second = claimReward('q_bounty_miren_1', 'inst-1', [first.rewardId]);
check('quests: 보상 1회 지급', first.ok && first.silver > 0);
check('quests: 보상 중복 지급 차단', !second.ok && second.reason === 'already_paid' && second.silver === 0);
check('quests: instanceId 없으면 무효', claimReward('q_bounty_miren_1', '', []).ok === false);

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

export const summary = { pass, fail, results };
if (typeof document === 'undefined') {
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.name}`);
  console.log(`\n${pass}/${pass + fail} passed`);
  if (fail) process.exitCode = 1;
}
