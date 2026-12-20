// AAA7 QA — season_pass_v47 독립 검증 (node 실행)
import {
  VERIFICATION_LEVELS, SEASON_TIERS, DAILY_ATTENDANCE, WEEKLY_ATTENDANCE,
  validateCatalog, validateTier, validateReward, getTier, listTiers,
  planDailyCheckIn, planWeeklyCheckIn, planSeasonProgress,
  planClaimTier, planClaimableTiers, isValidIsoWeekKey, isoWeeksInYear, kstIsoWeekKey,
} from '../src/rpg/season_pass_v47.js';

let pass = 0, fail = 0;
function check(name, cond) { if (cond) pass++; else { fail++; console.log('FAIL', name); } }

// 카탈로그
check('catalog ok', validateCatalog().ok);
check('30 tiers', SEASON_TIERS.length === 30 && listTiers().length === 30);
check('daily 7 weekly 4', DAILY_ATTENDANCE.length === 7 && WEEKLY_ATTENDANCE.length === 4);
check('xp monotonic', SEASON_TIERS.every((t, i) => t.xpRequired === (i + 1) * 100));
check('getTier bounds', getTier(1).tier === 1 && getTier(30).tier === 30 && getTier(0) === null && getTier(31) === null && getTier('1') === null);
check('tier30 premium title', getTier(30).premium.type === 'title');
check('verification levels', !!VERIFICATION_LEVELS.MODULE && !!VERIFICATION_LEVELS.DEVICE);

// validate 반례
check('reward huge amount', !validateReward({ type: 'silver', itemId: 'silver', amount: 1e250, labelKo: '은화' }).ok);
check('reward MAX_VALUE', !validateReward({ type: 'silver', itemId: 'silver', amount: Number.MAX_VALUE, labelKo: '은화' }).ok);
check('reward proto type', !validateReward({ type: 'constructor', itemId: 'silver', amount: 1, labelKo: '은화' }).ok);
check('reward numeric label', !validateReward({ type: 'silver', itemId: 'silver', amount: 1, labelKo: 123 }).ok);
check('reward english label', !validateReward({ type: 'silver', itemId: 'silver', amount: 1, labelKo: 'Silver' }).ok);
check('reward extra key', !validateReward({ type: 'silver', itemId: 'silver', amount: 1, labelKo: '은화', bonus: 9 }).ok);
check('tier xp mismatch', !validateTier({ tier: 2, xpRequired: 100, free: getTier(2).free, premium: getTier(2).premium }).ok);
check('catalog sparse', !validateCatalog(new Array(30)).ok);
check('catalog short', !validateCatalog(SEASON_TIERS.slice(0, 29)).ok);

// getter 미실행
let getterCalls = 0;
const evil = { todayKey: '2026-12-21', claimedKeys: [] };
Object.defineProperty(evil, 'dateKey', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
check('daily getter blocked', planDailyCheckIn(evil).ok === false && getterCalls === 0);
const evil2 = { seasonId: 'S1', tier: 1, track: 'free', premiumOwned: false, claimedKeys: [] };
Object.defineProperty(evil2, 'xp', { enumerable: false, get() { getterCalls++; throw new Error('boom'); } });
check('tier non-enum getter blocked', planClaimTier(evil2).ok === false && getterCalls === 0);
const evilArr = ['daily:2026-12-20'];
Object.defineProperty(evilArr, '1', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
evilArr.length = 2;
check('claimed getter element blocked', planDailyCheckIn({ todayKey: '2026-12-21', dateKey: '2026-12-21', claimedKeys: evilArr }).ok === false && getterCalls === 0);

// 일일 출석
const d1 = planDailyCheckIn({ todayKey: '2026-12-21', dateKey: '2026-12-21', claimedKeys: [] });
check('daily claim day1', d1.ok && d1.cycleDay === 1 && d1.receiptKey === 'daily:2026-12-21' && d1.reward.amount === 100);
const dDup = planDailyCheckIn({ todayKey: '2026-12-21', dateKey: '2026-12-21', claimedKeys: ['daily:2026-12-21'] });
check('daily duplicate 0', dDup.ok && dDup.duplicate && dDup.reward === null);
check('daily past blocked', !planDailyCheckIn({ todayKey: '2026-12-21', dateKey: '2026-12-20', claimedKeys: [] }).ok);
check('daily future blocked', !planDailyCheckIn({ todayKey: '2026-12-21', dateKey: '2026-12-22', claimedKeys: [] }).ok);
check('daily invalid date', !planDailyCheckIn({ todayKey: '2026-02-30', dateKey: '2026-02-30', claimedKeys: [] }).ok);
check('daily forged claimed', !planDailyCheckIn({ todayKey: '2026-12-21', dateKey: '2026-12-21', claimedKeys: ['daily:2026-13-01'] }).ok);
check('daily dup claimed keys', !planDailyCheckIn({ todayKey: '2026-12-21', dateKey: '2026-12-21', claimedKeys: ['daily:2026-12-20', 'daily:2026-12-20'] }).ok);
check('daily sparse claimed', !planDailyCheckIn({ todayKey: '2026-12-21', dateKey: '2026-12-21', claimedKeys: new Array(2) }).ok);
const seven = Array.from({ length: 7 }, (_, i) => `daily:2026-12-${String(14 + i).padStart(2, '0')}`);
check('daily cycle wraps', planDailyCheckIn({ todayKey: '2026-12-21', dateKey: '2026-12-21', claimedKeys: seven }).cycleDay === 1);
check('daily external receiptId rejected', !planDailyCheckIn({ todayKey: '2026-12-21', dateKey: '2026-12-21', claimedKeys: [], receiptId: 'x' }).ok);

// 주간 출석
const w1 = planWeeklyCheckIn({ currentWeekKey: '2026-W52', weekKey: '2026-W52', claimedKeys: [] });
check('weekly claim', w1.ok && w1.cycleWeek === 1 && w1.receiptKey === 'weekly:2026-W52');
check('weekly duplicate', planWeeklyCheckIn({ currentWeekKey: '2026-W52', weekKey: '2026-W52', claimedKeys: ['weekly:2026-W52'] }).duplicate === true);
check('weekly past blocked', !planWeeklyCheckIn({ currentWeekKey: '2026-W52', weekKey: '2026-W51', claimedKeys: [] }).ok);
check('weekly invalid W54', !planWeeklyCheckIn({ currentWeekKey: '2026-W54', weekKey: '2026-W54', claimedKeys: [] }).ok);
check('weekly invalid W00', !planWeeklyCheckIn({ currentWeekKey: '2026-W00', weekKey: '2026-W00', claimedKeys: [] }).ok);
check('weekly nonexistent 2025-W53 blocked', !planWeeklyCheckIn({ currentWeekKey: '2025-W53', weekKey: '2025-W53', claimedKeys: [] }).ok);
check('weekly forged claimed 2025-W53 blocked', !planWeeklyCheckIn({ currentWeekKey: '2026-W52', weekKey: '2026-W52', claimedKeys: ['weekly:2025-W53'] }).ok);
check('iso weeks 2025=52 2026=53 2020=53', isoWeeksInYear(2025) === 52 && isoWeeksInYear(2026) === 53 && isoWeeksInYear(2020) === 53);
check('iso valid 2026-W53 2020-W53', isValidIsoWeekKey('2026-W53') && isValidIsoWeekKey('2020-W53') && !isValidIsoWeekKey('2025-W53'));
check('weekly real 2026-W53 claimable', planWeeklyCheckIn({ currentWeekKey: '2026-W53', weekKey: '2026-W53', claimedKeys: [] }).ok);
check('kst week 2026-12-21 KST', kstIsoWeekKey(Date.UTC(2026, 11, 21, 0, 0) - 9 * 3600 * 1000) === '2026-W52');
check('kst week boundary UTC/KST', kstIsoWeekKey(Date.UTC(2025, 11, 28, 15, 30)) === '2026-W01');
check('kst week invalid input', kstIsoWeekKey('now') === null && kstIsoWeekKey(1.5) === null && kstIsoWeekKey(Number.MAX_VALUE) === null);

// 진행도
check('progress 0', planSeasonProgress({ xp: 0 }).currentTier === 0);
check('progress 250', planSeasonProgress({ xp: 250 }).currentTier === 2 && planSeasonProgress({ xp: 250 }).xpToNext === 50);
check('progress complete', planSeasonProgress({ xp: 3000 }).complete === true && planSeasonProgress({ xp: 3000 }).nextTier === null);
check('progress huge xp', !planSeasonProgress({ xp: 1e250 }).ok && !planSeasonProgress({ xp: Number.MAX_VALUE }).ok);
check('progress negative/float', !planSeasonProgress({ xp: -1 }).ok && !planSeasonProgress({ xp: 1.5 }).ok);

// 단계 수령
const c1 = planClaimTier({ seasonId: 'S1', tier: 1, track: 'free', xp: 100, premiumOwned: false, claimedKeys: [] });
check('claim tier1 free', c1.ok && c1.receiptKey === 'season:S1:tier:01:free' && c1.reward.amount === 60);
check('claim xp insufficient', !planClaimTier({ seasonId: 'S1', tier: 2, track: 'free', xp: 100, premiumOwned: false, claimedKeys: [] }).ok);
check('claim premium locked', !planClaimTier({ seasonId: 'S1', tier: 1, track: 'premium', xp: 100, premiumOwned: false, claimedKeys: [] }).ok);
check('claim premium owned', planClaimTier({ seasonId: 'S1', tier: 1, track: 'premium', xp: 100, premiumOwned: true, claimedKeys: [] }).ok);
check('claim duplicate', planClaimTier({ seasonId: 'S1', tier: 1, track: 'free', xp: 100, premiumOwned: false, claimedKeys: ['season:S1:tier:01:free'] }).duplicate === true);
check('claim wrong season', !planClaimTier({ seasonId: 'S2', tier: 1, track: 'free', xp: 100, premiumOwned: false, claimedKeys: [] }).ok);
check('claim proto track', !planClaimTier({ seasonId: 'S1', tier: 1, track: 'constructor', xp: 100, premiumOwned: true, claimedKeys: [] }).ok);
check('claim tier 31', !planClaimTier({ seasonId: 'S1', tier: 31, track: 'free', xp: 9999, premiumOwned: true, claimedKeys: [] }).ok);
check('claim forged key tier31', !planClaimTier({ seasonId: 'S1', tier: 1, track: 'free', xp: 100, premiumOwned: false, claimedKeys: ['season:S1:tier:31:free'] }).ok);
check('claim external receiptId rejected', !planClaimTier({ seasonId: 'S1', tier: 1, track: 'free', xp: 100, premiumOwned: false, claimedKeys: [], receiptId: 'new' }).ok);
check('claim premium flag type', !planClaimTier({ seasonId: 'S1', tier: 1, track: 'premium', xp: 100, premiumOwned: 'yes', claimedKeys: [] }).ok);

// 일괄
const all = planClaimableTiers({ seasonId: 'S1', xp: 300, premiumOwned: true, claimedKeys: ['season:S1:tier:01:free'] });
check('claimable batch', all.ok && all.claims.length === 5);
const freeOnly = planClaimableTiers({ seasonId: 'S1', xp: 3000, premiumOwned: false, claimedKeys: [] });
check('claimable free only 30', freeOnly.ok && freeOnly.claims.length === 30 && freeOnly.claims.every(c => c.track === 'free'));
check('claimable null input', !planClaimableTiers(null).ok);
check('daily null input', !planDailyCheckIn(null).ok);

console.log(`QA ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
