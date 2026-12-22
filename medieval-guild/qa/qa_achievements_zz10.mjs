// ZZ10 QA — 업적 30종 & 누적 보상 순수 로직
import {
  ACHIEVEMENTS, MILESTONES, TOTAL_POINTS, CATEGORIES,
  validateAchievement, validateCatalog, getAchievement, listAchievements,
  planProgress, planClaim, planClaimAll, planMilestones,
} from '../src/rpg/achievements_zz10.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log('FAIL:', name); }
}
const clone = (o) => JSON.parse(JSON.stringify(o));

// 카탈로그 기본
check('catalog ok', validateCatalog().ok === true);
check('30 achievements', ACHIEVEMENTS.length === 30);
check('5 milestones', MILESTONES.length === 5);
check('total points 1060', TOTAL_POINTS === 1060);
for (const c of CATEGORIES) check(`category ${c} x5`, listAchievements(c).length === 5);
check('unknown category null', listAchievements('constructor') === null);
check('getAchievement', getAchievement('ach_kills_10')?.target === 10);
check('getAchievement unknown', getAchievement('ach_nope') === null);
check('getAchievement numeric', getAchievement(42) === null);

// validateAchievement 반례
const base = clone(ACHIEVEMENTS[0]);
check('base valid', validateAchievement(base).ok);
check('numeric name rejected', !validateAchievement({ ...base, nameKo: 123 }).ok);
check('english name rejected', !validateAchievement({ ...base, nameKo: 'First Blood' }).ok);
check('proto category rejected', !validateAchievement({ ...base, category: 'constructor' }).ok);
check('metric-category mismatch', !validateAchievement({ ...base, metric: 'quests_done' }).ok);
check('unregistered metric', !validateAchievement({ ...base, metric: 'fly' }).ok);
check('huge target', !validateAchievement({ ...base, target: 1e250 }).ok);
check('MAX_VALUE target', !validateAchievement({ ...base, target: Number.MAX_VALUE }).ok);
check('zero target', !validateAchievement({ ...base, target: 0 }).ok);
check('fractional target', !validateAchievement({ ...base, target: 1.5 }).ok);
check('points mismatch', !validateAchievement({ ...base, points: 999 }).ok);
check('bronze gems rejected', !validateAchievement({ ...base, reward: { silver: 50, gems: 1 } }).ok);
check('bronze title rejected',
  !validateAchievement({ ...base, reward: { silver: 50, gems: 0, titleId: 'title_x' } }).ok);
check('silver over band', !validateAchievement({ ...base, reward: { silver: 101, gems: 0 } }).ok);
const plat = clone(ACHIEVEMENTS.find((a) => a.tier === 'platinum'));
check('platinum without title rejected',
  !validateAchievement({ ...plat, reward: { silver: 100, gems: 1 } }).ok);
check('extra key rejected', !validateAchievement({ ...base, hack: 1 }).ok);
check('null rejected', !validateAchievement(null).ok);
check('array rejected', !validateAchievement([base]).ok);

// 던지는 getter 미실행
let getterCalls = 0;
const evil = { ...base };
Object.defineProperty(evil, 'target', {
  enumerable: true, get() { getterCalls++; throw new Error('boom'); },
});
check('getter not executed (validate)', !validateAchievement(evil).ok && getterCalls === 0);
const evilCounters = {};
Object.defineProperty(evilCounters, 'kills', {
  enumerable: true, get() { getterCalls++; throw new Error('boom'); },
});
check('getter not executed (counters)',
  planProgress({ counters: evilCounters, claimedIds: [] }).ok === false && getterCalls === 0);
const evilInput = { achievementId: 'ach_kills_10', counters: { kills: 10 }, claimedIds: [] };
Object.defineProperty(evilInput, 'receiptId', {
  enumerable: true, get() { getterCalls++; throw new Error('boom'); },
});
check('getter not executed (receiptId)', planClaim(evilInput).ok === false && getterCalls === 0);

// validateCatalog 반례
const dup = clone(ACHIEVEMENTS); dup[1] = { ...dup[1], id: dup[0].id };
check('duplicate id rejected', !validateCatalog(dup).ok);
const dupTitle = clone(ACHIEVEMENTS);
const titled = dupTitle.filter((a) => a.reward.titleId);
titled[1].reward.titleId = titled[0].reward.titleId;
check('duplicate title rejected', !validateCatalog(dupTitle).ok);
const sparse = clone(ACHIEVEMENTS); delete sparse[3];
check('sparse catalog rejected', !validateCatalog(sparse).ok);
check('short catalog rejected', !validateCatalog(clone(ACHIEVEMENTS).slice(0, 29)).ok);

// 진행도
const p0 = planProgress({ counters: {}, claimedIds: [] });
check('progress empty ok', p0.ok && p0.claimableIds.length === 0 && p0.claimedPoints === 0);
const p1 = planProgress({ counters: { kills: 100 }, claimedIds: [] });
check('progress claimable 2', p1.ok && p1.claimableIds.join() === 'ach_kills_10,ach_kills_100');
check('progress ratio capped',
  p1.entries.find((e) => e.id === 'ach_kills_10').ratio === 1);
check('unknown counter key rejected',
  planProgress({ counters: { constructor: 5 }, claimedIds: [] }).ok === false);
check('huge counter rejected',
  planProgress({ counters: { kills: 1e250 }, claimedIds: [] }).ok === false);
check('negative counter rejected',
  planProgress({ counters: { kills: -1 }, claimedIds: [] }).ok === false);
check('fractional counter rejected',
  planProgress({ counters: { kills: 2.5 }, claimedIds: [] }).ok === false);
check('forged claimed rejected',
  planProgress({ counters: { kills: 0 }, claimedIds: ['ach_kills_10'] }).ok === false);
check('duplicate claimed rejected',
  planProgress({ counters: { kills: 100 }, claimedIds: ['ach_kills_10', 'ach_kills_10'] }).ok === false);
check('unregistered claimed rejected',
  planProgress({ counters: {}, claimedIds: ['ach_forged'] }).ok === false);
const sparseClaimed = ['ach_kills_10']; sparseClaimed.length = 3;
check('sparse claimed rejected',
  planProgress({ counters: { kills: 100 }, claimedIds: sparseClaimed }).ok === false);

// 단일 수령
const c1 = planClaim({
  achievementId: 'ach_kills_10', counters: { kills: 10 }, claimedIds: [], receiptId: 'rcpt-1',
});
check('claim ok', c1.ok && !c1.duplicate && c1.reward.silver === 50 && c1.points === 10);
check('claim atomicSave', c1.atomicSave.includes('receiptId'));
const cDup = planClaim({
  achievementId: 'ach_kills_10', counters: { kills: 10 },
  claimedIds: c1.nextClaimedIds, receiptId: 'rcpt-2',
});
check('claim duplicate pays 0', cDup.ok && cDup.duplicate && cDup.reward.silver === 0);
const cLocked = planClaim({
  achievementId: 'ach_kills_100', counters: { kills: 10 }, claimedIds: [], receiptId: 'rcpt-3',
});
check('claim locked rejected', !cLocked.ok && cLocked.reason === 'locked' && cLocked.reward.silver === 0);
check('claim bad receipt', !planClaim({
  achievementId: 'ach_kills_10', counters: { kills: 10 }, claimedIds: [], receiptId: '',
}).ok);
check('claim unknown id', !planClaim({
  achievementId: 'constructor', counters: {}, claimedIds: [], receiptId: 'rcpt-4',
}).ok);

// 일괄 수령 + 누적 마일스톤
const allCounters = {
  kills: 1000, elite_kills: 50, boss_kills: 10, dungeon_clears: 50,
  flawless_clears: 25, quests_done: 500, silver_earned: 100000,
  items_sold: 1000, items_crafted: 500, items_enhanced: 200,
  zones_visited: 50, secrets_found: 40,
};
const all = planClaimAll({
  counters: allCounters, claimedIds: [], claimedMilestoneIds: [], receiptId: 'rcpt-all',
});
check('claimAll ok', all.ok && all.achievementIds.length === 30);
check('claimAll all milestones', all.milestoneIds.length === 5);
check('claimAll points', all.pointsBefore === 0 && all.pointsAfter === TOTAL_POINTS);
const expectedSilver = ACHIEVEMENTS.reduce((s, a) => s + a.reward.silver, 0)
  + MILESTONES.reduce((s, m) => s + m.reward.silver, 0);
check('claimAll silver sum', all.reward.silver === expectedSilver);
check('claimAll titles unique',
  new Set(all.reward.titleIds).size === all.reward.titleIds.length && all.reward.titleIds.length > 0);
const allAgain = planClaimAll({
  counters: allCounters, claimedIds: all.nextClaimedIds,
  claimedMilestoneIds: all.nextClaimedMilestoneIds, receiptId: 'rcpt-all-2',
});
check('claimAll repeat pays 0',
  allAgain.ok && allAgain.duplicate && allAgain.reward.silver === 0 && allAgain.reward.gems === 0);
check('claimAll forged milestone rejected', !planClaimAll({
  counters: {}, claimedIds: [], claimedMilestoneIds: ['ms_points_100'], receiptId: 'rcpt-x',
}).ok);
check('claimAll forged claimed rejected', !planClaimAll({
  counters: {}, claimedIds: ['ach_kills_10'], claimedMilestoneIds: [], receiptId: 'rcpt-y',
}).ok);

// 부분 누적: 점수 100 도달 시 첫 마일스톤만
const partial = planClaimAll({
  counters: { kills: 1000, dungeon_clears: 10 }, claimedIds: [],
  claimedMilestoneIds: [], receiptId: 'rcpt-p',
});
// kills 10+20+40=70, dungeon 10+20=30 → 100점
check('partial points 100', partial.ok && partial.pointsAfter === 100);
check('partial first milestone only', partial.milestoneIds.join() === 'ms_points_100');

// 마일스톤 현황
const ms0 = planMilestones({ counters: {}, claimedIds: [], claimedMilestoneIds: [] });
check('milestones empty', ms0.ok && ms0.points === 0 && ms0.nextMilestone.remaining === 100);
const ms1 = planMilestones({
  counters: allCounters, claimedIds: all.nextClaimedIds,
  claimedMilestoneIds: all.nextClaimedMilestoneIds,
});
check('milestones complete', ms1.ok && ms1.nextMilestone === null
  && ms1.milestones.every((m) => m.claimed && !m.claimable));
check('milestones forged rejected', !planMilestones({
  counters: {}, claimedIds: [], claimedMilestoneIds: ['ms_points_1000'],
}).ok);

console.log(`ZZ10 QA: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
