// faction_reputation.js 단위 테스트 (MUSE, 블록 12) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_faction_reputation_test.js
import {
  FACTIONS, FACTION_QUESTS, GUILD_RANKS,
  REPUTATION_MIN, REPUTATION_MAX, MAX_TOTAL_DISCOUNT_RATE,
  getFaction, clampReputation, reputationTier, createFactionState,
  getReputation, applyReputation, totalReputation,
  getGuildRank, guildRankForTotal, guildRank, rankBenefits,
  factionDiscountRate, applyDiscounts, quotePrice,
  getFactionQuest, canUnlockQuest, unlockQuest, availableQuests, unlockedQuests,
  rollReputationGain, validateFactionData,
} from '../src/rpg/faction_reputation.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const near = (a, b) => Math.abs(a - b) < 1e-9;

// 데이터 무결성: 4대 세력 / 계급 4단계
check('data valid', validateFactionData().length === 0);
check('factions 4', FACTIONS.length === 4);
check('faction names', ['황실 소금국', '은빛 상단', '잿빛 결사대', '심연 감시자']
  .every((name) => FACTIONS.some((f) => f.name === name)));
check('ranks order', GUILD_RANKS.map((r) => r.name).join('>') === '견습>백은>황금>심연의 주인');
check('quests 12 unique', FACTION_QUESTS.length === 12
  && new Set(FACTION_QUESTS.map((q) => q.id)).size === 12);
check('getFaction by id/name', getFaction('imperial_salt').name === '황실 소금국'
  && getFaction('은빛 상단').id === 'silver_consortium');
check('getFaction unknown null', getFaction('nope') === null && getFaction(null) === null);

// 클램프 경계
check('clamp inside', clampReputation(0) === 0 && clampReputation(999) === 999);
check('clamp max boundary', clampReputation(REPUTATION_MAX) === REPUTATION_MAX
  && clampReputation(REPUTATION_MAX + 1) === REPUTATION_MAX);
check('clamp min boundary', clampReputation(REPUTATION_MIN) === REPUTATION_MIN
  && clampReputation(REPUTATION_MIN - 500) === REPUTATION_MIN);
check('clamp invalid null', clampReputation(NaN) === null && clampReputation(Infinity) === null
  && clampReputation('100') === null && clampReputation(undefined) === null);
check('tier boundaries', reputationTier(800).id === 'exalted' && reputationTier(799).id === 'honored'
  && reputationTier(100).id === 'friendly' && reputationTier(99).id === 'neutral'
  && reputationTier(-100).id === 'hostile' && reputationTier(-500).id === 'hated');
check('tier invalid null', reputationTier(NaN) === null);

// 상태 생성/조회
const fresh = createFactionState();
check('fresh all zero', FACTIONS.every((f) => getReputation(fresh, f.id) === 0));
check('create clamps initial', getReputation(createFactionState({ imperial_salt: 5000 }), 'imperial_salt') === 1000
  && getReputation(createFactionState({ imperial_salt: -5000 }), 'imperial_salt') === -1000);
check('create ignores invalid initial', getReputation(createFactionState({ imperial_salt: 'x' }), 'imperial_salt') === 0
  && getReputation(createFactionState(null), 'imperial_salt') === 0);
check('getReputation unknown/invalid null', getReputation(fresh, 'nope') === null
  && getReputation(null, 'imperial_salt') === null
  && getReputation({ reputation: { imperial_salt: NaN } }, 'imperial_salt') === null);
check('getReputation missing faction 0', getReputation({ reputation: {} }, 'imperial_salt') === 0);

// 평판 증감 + 클램프 + 불변성
const gained = applyReputation(fresh, 'imperial_salt', 150);
check('gain ok', gained.ok && gained.previous === 0 && gained.current === 150 && gained.appliedDelta === 150);
check('gain does not mutate input', getReputation(fresh, 'imperial_salt') === 0
  && gained.state !== fresh && gained.state.reputation !== fresh.reputation);
const cappedGain = applyReputation(createFactionState({ imperial_salt: 990 }), 'imperial_salt', 50);
check('gain clamps at max', cappedGain.current === 1000 && cappedGain.appliedDelta === 10 && cappedGain.clamped === true);
const cappedLoss = applyReputation(createFactionState({ imperial_salt: -990 }), 'imperial_salt', -50);
check('loss clamps at min', cappedLoss.current === -1000 && cappedLoss.appliedDelta === -10 && cappedLoss.clamped === true);
const exactMax = applyReputation(createFactionState({ imperial_salt: 900 }), 'imperial_salt', 100);
check('exact max not clamped', exactMax.current === 1000 && exactMax.clamped === false);

// 반례: 미지 세력/잘못된 증감값은 무변경(같은 참조)
for (const [name, result] of [
  ['unknown faction', applyReputation(fresh, 'nope', 10)],
  ['NaN delta', applyReputation(fresh, 'imperial_salt', NaN)],
  ['Infinity delta', applyReputation(fresh, 'imperial_salt', Infinity)],
  ['string delta', applyReputation(fresh, 'imperial_salt', '10')],
  ['invalid state', applyReputation(null, 'imperial_salt', 10)],
]) {
  check(`applyReputation reject ${name}`, result.ok === false && result.appliedDelta === 0);
}
check('reject keeps same state ref', applyReputation(fresh, 'nope', 10).state === fresh
  && applyReputation(fresh, 'imperial_salt', NaN).state === fresh);

// 합계와 길드 계급 승급 경계
check('total sums factions', totalReputation(createFactionState({
  imperial_salt: 100, silver_consortium: 200, ash_alliance: -50, abyss_watchers: 25,
})) === 275);
check('total invalid null', totalReputation(null) === null
  && totalReputation({ reputation: { imperial_salt: NaN } }) === null);
check('rank apprentice below 500', guildRankForTotal(499).id === 'apprentice'
  && guildRankForTotal(499).reputationToNextRank === 1);
check('rank white_silver at 500', guildRankForTotal(500).id === 'white_silver');
check('rank golden boundary', guildRankForTotal(1499).id === 'white_silver'
  && guildRankForTotal(1500).id === 'golden');
check('rank abyss_lord boundary', guildRankForTotal(2999).id === 'golden'
  && guildRankForTotal(3000).id === 'abyss_lord'
  && guildRankForTotal(4000).nextRank === null
  && guildRankForTotal(4000).reputationToNextRank === 0);
check('rank negative total apprentice', guildRankForTotal(-1000).id === 'apprentice');
check('rank invalid total null', guildRankForTotal(NaN) === null && guildRank(null) === null);
check('rank from state', guildRank(createFactionState({
  imperial_salt: 1000, silver_consortium: 1000, ash_alliance: 1000,
})).id === 'abyss_lord');
check('rank benefits', rankBenefits('golden').shopDiscountRate === 0.05
  && rankBenefits('심연의 주인').questSlots === 6
  && rankBenefits('nope') === null && getGuildRank('nope') === null);

// 세력 할인 구간 경계
const discountAt = (rep) => factionDiscountRate(createFactionState({ imperial_salt: rep }), 'imperial_salt');
check('discount tiers', discountAt(-1000) === 0 && discountAt(0) === 0 && discountAt(1) === 0.02
  && discountAt(99) === 0.02 && discountAt(100) === 0.05 && discountAt(299) === 0.05
  && discountAt(300) === 0.1 && discountAt(600) === 0.15 && discountAt(999) === 0.15
  && discountAt(1000) === 0.2);
check('discount unknown null', factionDiscountRate(fresh, 'nope') === null);

// 닷 검수: 할인 합산 상한 / 결제액 음수 방지 / 중복 할인 방지
check('cap constant 30%', MAX_TOTAL_DISCOUNT_RATE === 0.3);
const cappedQuote = applyDiscounts(1000, [
  { id: 'a', rate: 0.2 }, { id: 'b', rate: 0.1 }, { id: 'coupon', rate: 0.2 },
]);
check('combined rate capped', near(cappedQuote.rawRate, 0.5) && cappedQuote.rate === 0.3
  && cappedQuote.capped === true && cappedQuote.payable === 700 && cappedQuote.discountAmount === 300);
const hugeQuote = applyDiscounts(1000, [{ id: 'a', rate: 0.9 }, { id: 'b', rate: 0.9 }]);
check('payable never negative', hugeQuote.payable === 700 && hugeQuote.payable >= 0);
const dupQuote = applyDiscounts(1000, [{ id: 'coupon', rate: 0.1 }, { id: 'coupon', rate: 0.1 }]);
check('duplicate discount applied once', near(dupQuote.rate, 0.1) && dupQuote.payable === 900
  && dupQuote.applied.length === 1 && dupQuote.duplicates.join() === 'coupon');
const dupDifferentRate = applyDiscounts(1000, [{ id: 'coupon', rate: 0.1 }, { id: 'coupon', rate: 0.25 }]);
check('duplicate keeps first rate', near(dupDifferentRate.rate, 0.1) && dupDifferentRate.payable === 900);
const invalidQuote = applyDiscounts(1000, [
  { id: 'ok', rate: 0.1 }, { id: 'over', rate: 1.5 }, { id: 'neg', rate: -0.1 },
  { id: 'nan', rate: NaN }, { rate: 0.1 }, { id: '', rate: 0.1 }, null, 0.1,
]);
check('invalid discounts rejected', near(invalidQuote.rate, 0.1) && invalidQuote.payable === 900
  && invalidQuote.applied.length === 1 && invalidQuote.rejected.length === 7);
check('discount amount floors', applyDiscounts(333, [{ id: 'a', rate: 0.1 }]).discountAmount === 33
  && applyDiscounts(333, [{ id: 'a', rate: 0.1 }]).payable === 300);
check('tiny price stays payable', applyDiscounts(1, [{ id: 'a', rate: 0.3 }]).payable === 1);
check('zero price', applyDiscounts(0, [{ id: 'a', rate: 0.3 }]).payable === 0);
check('invalid price rejected', applyDiscounts(-100, []).ok === false
  && applyDiscounts(-100, []).payable === null
  && applyDiscounts(10.5, []).ok === false
  && applyDiscounts(NaN, []).ok === false
  && applyDiscounts(1000, 'x').ok === false);
check('no discounts full price', applyDiscounts(1000).payable === 1000
  && applyDiscounts(1000, []).rate === 0);

// 견적: 세력 할인 + 계급 할인 합산이 실제 결제액과 일치
const lordState = createFactionState({
  imperial_salt: 1000, silver_consortium: 1000, ash_alliance: 1000,
});
const lordQuote = quotePrice(lordState, 'imperial_salt', 1000);
check('faction+rank quote exact', lordQuote.factionDiscountRate === 0.2
  && lordQuote.guildRankDiscountRate === 0.1
  && near(lordQuote.rate, 0.3) && lordQuote.capped === false && lordQuote.payable === 700);
const lordCoupon = quotePrice(lordState, 'imperial_salt', 1000, [{ id: 'coupon', rate: 0.2 }]);
check('extra discount capped in quote', lordCoupon.capped === true
  && lordCoupon.rate === 0.3 && lordCoupon.payable === 700);
const forgedQuote = quotePrice(lordState, 'imperial_salt', 1000, [
  { id: 'faction:imperial_salt', rate: 0.2 },
  { id: 'guild_rank:abyss_lord', rate: 0.1 },
]);
check('reserved discount ids cannot double-apply', near(forgedQuote.rawRate, 0.3)
  && forgedQuote.payable === 700 && forgedQuote.duplicates.length === 2);
const apprenticeQuote = quotePrice(createFactionState({ imperial_salt: 100 }), 'imperial_salt', 1000);
check('apprentice quote faction only', apprenticeQuote.guildRankId === 'apprentice'
  && near(apprenticeQuote.rate, 0.05) && apprenticeQuote.payable === 950);
check('quote unknown faction', quotePrice(fresh, 'nope', 1000).ok === false
  && quotePrice(fresh, 'nope', 1000).payable === null);
check('quote invalid price/state', quotePrice(fresh, 'imperial_salt', -1).ok === false
  && quotePrice(null, 'imperial_salt', 1000).ok === false
  && quotePrice(fresh, 'imperial_salt', 1000, 'x').ok === false);

// 전용 의뢰 해금: 경계 / 미달 / 재해금 차단 / 미지 의뢰
const quest = getFactionQuest('imperial_salt_tax_ledger');
check('quest lookup', quest.factionId === 'imperial_salt' && quest.requiredReputation === 100
  && getFactionQuest('nope') === null);
const justBelow = createFactionState({ imperial_salt: 99 });
check('quest locked below threshold', canUnlockQuest(justBelow, quest.id).ok === false
  && canUnlockQuest(justBelow, quest.id).reason === 'reputation_too_low');
const lockedAttempt = unlockQuest(justBelow, quest.id);
check('locked unlock no change', lockedAttempt.ok === false && lockedAttempt.state === justBelow);
const atThreshold = createFactionState({ imperial_salt: 100 });
const unlocked = unlockQuest(atThreshold, quest.id);
check('quest unlocks at exact threshold', unlocked.ok === true
  && unlocked.state.unlockedQuestIds.includes(quest.id)
  && atThreshold.unlockedQuestIds.length === 0);
const reunlock = unlockQuest(unlocked.state, quest.id);
check('already unlocked blocked', reunlock.ok === false && reunlock.reason === 'already_unlocked'
  && reunlock.state === unlocked.state
  && reunlock.state.unlockedQuestIds.filter((id) => id === quest.id).length === 1);
check('unknown quest blocked', unlockQuest(atThreshold, 'nope').reason === 'unknown_quest'
  && unlockQuest(atThreshold, 'nope').state === atThreshold);
check('available excludes unlocked/locked', availableQuests(unlocked.state)
  .every((q) => q.id !== quest.id)
  && availableQuests(createFactionState({ imperial_salt: 1000, silver_consortium: 100 })).length === 4);
check('unlockedQuests lists unlocked only', unlockedQuests(unlocked.state).length === 1
  && unlockedQuests(null).length === 0);

// RNG 양쪽 호환: 함수형과 { next() }가 같은 수열이면 같은 결과
const seq = [0, 0.5, 0.999];
let fi = 0; const fnRng = () => seq[fi++];
let oi = 0; const objRng = { next: () => seq[oi++] };
const fnRolls = [rollReputationGain(fnRng), rollReputationGain(fnRng), rollReputationGain(fnRng)];
const objRolls = [rollReputationGain(objRng), rollReputationGain(objRng), rollReputationGain(objRng)];
check('rng both forms identical', fnRolls.join() === objRolls.join() && fnRolls.join() === '1,6,10');
check('rng custom range', rollReputationGain(() => 0, { min: 5, max: 5 }) === 5
  && rollReputationGain({ next: () => 0.999 }, { min: -3, max: -1 }) === -1);
check('rng invalid rejected', rollReputationGain(null) === null
  && rollReputationGain({}) === null
  && rollReputationGain(() => 1) === null
  && rollReputationGain(() => -0.1) === null
  && rollReputationGain(() => NaN) === null
  && rollReputationGain(() => 0.5, { min: 10, max: 1 }) === null
  && rollReputationGain(() => 0.5, { min: 1.5, max: 10 }) === null);

console.log(`rpg_faction_reputation_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
