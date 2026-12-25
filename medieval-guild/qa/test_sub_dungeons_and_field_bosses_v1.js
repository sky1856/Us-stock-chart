// QA — sub_dungeons_and_field_bosses_v1 (node medieval-guild/qa/test_sub_dungeons_and_field_bosses_v1.js)
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  MODULE_ID, VERSION, VERIFICATION_LEVELS, CONFIRMED_ROSTER, LIMITS, CATALOG, DUNGEONS, FIELD_BOSSES,
  validateCatalog, getDungeon, getFieldBoss, listDungeons, listFieldBosses,
  dailyKey, nextDailyResetMs, msUntilDailyReset, createDailyState,
  planDungeonEntry, applyDungeonEntry, planDungeonClear, applyDungeonClear,
  planFieldBossStatus, planFieldBossReward, applyFieldBossClaim,
} from '../modules/sub_dungeons_and_field_bosses_v1.js';

let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) pass++; else { fail++; console.log('FAIL', label); } };
const clone = (v) => JSON.parse(JSON.stringify(v));

// KST = UTC+9, 리셋 05:00 KST = 20:00 UTC 전날
const T_NOON_KST = Date.UTC(2026, 11, 25, 3, 0, 0);        // 2026-12-25 12:00 KST
const T_BEFORE_RESET = Date.UTC(2026, 11, 24, 19, 59, 59); // 2026-12-25 04:59:59 KST
const T_AT_RESET = Date.UTC(2026, 11, 24, 20, 0, 0);       // 2026-12-25 05:00:00 KST
const T_NEXT_DAY = Date.UTC(2026, 11, 26, 3, 0, 0);        // 2026-12-26 12:00 KST

// 완료 영수증 헬퍼: 호스트가 실제 완료 시 발급한 정본 보상 이벤트를 흉내 낸다.
const OWNER = 'player-1';
const dungeonReceipt = (claimId, targetId = 'hidden_vein_cave', completedAtMs = T_NOON_KST, ownerId = OWNER) => ({
  receiptId: `rcpt-${claimId}`, claimId, ownerId, kind: 'dungeon_clear', targetId, completedAtMs,
});
const fieldReceipt = (claimId, targetId = 'ash_fang', contributionPct = 30, completedAtMs = T_NOON_KST, ownerId = OWNER) => ({
  receiptId: `rcpt-${claimId}`, claimId, ownerId, kind: 'field_boss_defeat', targetId, completedAtMs, contributionPct,
});

// 기본 카탈로그
ok(MODULE_ID === 'sub_dungeons_and_field_bosses_v1' && VERSION === '2.0.0', 'module id/version');
ok(validateCatalog().ok, 'catalog ok');
ok(validateCatalog(clone(CATALOG)).ok, 'catalog clone ok');
ok(DUNGEONS.length === 2 && FIELD_BOSSES.length === 4, 'counts 2/4');
ok(listDungeons() === DUNGEONS && listFieldBosses() === FIELD_BOSSES, 'list refs');
ok(VERIFICATION_LEVELS.integration === 'unverified' && VERIFICATION_LEVELS.device === 'unverified', 'verification levels');
ok(getDungeon('hidden_vein_cave')?.dailyEntryLimit === 2, 'dungeon lookup');
ok(getFieldBoss('ash_commander')?.level === 44, 'field boss lookup');
// 확정 명단 (닷 보완): 이름·id·순서 정확히 일치
ok(JSON.stringify(DUNGEONS.map((d) => d.nameKo)) === JSON.stringify(['숨겨진 광맥 굴', '잊혀진 지하 묘지']), 'confirmed dungeon names');
ok(JSON.stringify(FIELD_BOSSES.map((b) => b.nameKo)) === JSON.stringify(['잿빛 송곳니', '늪 고블린 거인', '늪의 흑기사', '잿빛 사령관']), 'confirmed field boss names');
ok(JSON.stringify(DUNGEONS.map((d) => d.id)) === JSON.stringify(CONFIRMED_ROSTER.dungeonIds), 'confirmed dungeon ids');
ok(JSON.stringify(FIELD_BOSSES.map((b) => b.id)) === JSON.stringify(CONFIRMED_ROSTER.fieldBossIds), 'confirmed field boss ids');
ok(getDungeon('constructor') === null && getDungeon(42) === null && getFieldBoss('__proto__') === null, 'lookup guards');
ok(Object.isFrozen(DUNGEONS) && Object.isFrozen(DUNGEONS[0].boss) && Object.isFrozen(FIELD_BOSSES[0].rewardTiers), 'frozen catalog');

// 카탈로그 반례
const mut = (fn, label) => { const c = clone(CATALOG); fn(c); ok(!validateCatalog(c).ok, label); };
mut((c) => { c.dungeons.pop(); }, 'dungeon count 1');
mut((c) => { c.fieldBosses.pop(); }, 'field boss count 3');
mut((c) => { c.dungeons[1].id = c.dungeons[0].id; }, 'dup dungeon id');
mut((c) => { c.fieldBosses[0].id = c.dungeons[0].boss.id; }, 'boss id collision across kinds');
mut((c) => { c.dungeons[0].stages[1].id = c.dungeons[0].stages[0].id; }, 'dup stage id');
mut((c) => { c.dungeons[0].nameKo = '잊힌 소금광산'; }, 'non-roster dungeon name');
mut((c) => { [c.dungeons[0].nameKo, c.dungeons[1].nameKo] = [c.dungeons[1].nameKo, c.dungeons[0].nameKo]; }, 'dungeon roster order swapped');
mut((c) => { c.fieldBosses[3].nameKo = '잿빛 습지 대장'; }, 'non-roster field boss name');
mut((c) => { [c.fieldBosses[0].nameKo, c.fieldBosses[1].nameKo] = [c.fieldBosses[1].nameKo, c.fieldBosses[0].nameKo]; }, 'field boss roster order swapped');
mut((c) => { c.dungeons[0].nameKo = 'Salt Mine'; }, 'english dungeon name');
mut((c) => { c.dungeons[0].nameKo = 123; }, 'numeric dungeon name');
mut((c) => { c.dungeons[0].dailyEntryLimit = 0; }, 'entry limit 0');
mut((c) => { c.dungeons[0].dailyEntryLimit = 99; }, 'entry limit 99');
mut((c) => { c.dungeons[0].partySizeMax = 0; }, 'party size 0');
mut((c) => { c.dungeons[0].stages[1].order = 3; }, 'stage order gap');
mut((c) => { c.dungeons[0].stages[0].enemyCount = 999; }, 'enemy count cap');
mut((c) => { c.dungeons[0].stages[0].eliteId = 'Bad Id'; }, 'elite id pattern');
mut((c) => { c.dungeons[0].boss.hp = 1e250; }, 'huge boss hp');
mut((c) => { c.dungeons[0].boss.phasePcts = [40, 70, 15]; }, 'phase order');
mut((c) => { c.dungeons[0].boss.phasePcts = [70]; }, 'phase too short');
mut((c) => { c.dungeons[0].clearReward.silver = 999999; }, 'reward cap');
mut((c) => { c.dungeons[0].firstClearBonus.silver = c.dungeons[0].clearReward.silver + 1; }, 'bonus exceeds clear');
mut((c) => { delete c.dungeons[0].theme; }, 'dungeon missing key');
mut((c) => { c.dungeons[0].extra = 1; }, 'dungeon extra key');
mut((c) => { c.fieldBosses[1].level = c.fieldBosses[0].level; }, 'field boss level order');
mut((c) => { c.fieldBosses[3].hp = 100; }, 'field boss hp order');
mut((c) => { c.fieldBosses[0].respawnMinutes = 0; }, 'respawn 0');
mut((c) => { c.fieldBosses[0].enrageSeconds = 10; }, 'enrage too short');
mut((c) => { c.fieldBosses[0].dailyRewardCap = 0; }, 'daily cap 0');
mut((c) => { c.fieldBosses[0].rewardTiers[1].minContributionPct = 30; }, 'tier pct order');
mut((c) => { c.fieldBosses[0].rewardTiers[3].silver = 9999; }, 'tier reward order/cap');
mut((c) => { c.fieldBosses[0].rewardTiers = []; }, 'tiers empty');
mut((c) => { c.fieldBosses[0].zone = 'Salt Flat'; }, 'zone pattern');
ok(!validateCatalog(null).ok && !validateCatalog([]).ok && !validateCatalog('x').ok, 'catalog non-object');

// 던지는 getter 미실행 / sparse / 비plain
let getterRan = false;
const evil = clone(CATALOG);
Object.defineProperty(evil.dungeons, '0', { get() { getterRan = true; throw new Error('boom'); } });
ok(!validateCatalog(evil).ok && !getterRan, 'throwing getter not run');
const sparse = clone(CATALOG); delete sparse.fieldBosses[2];
ok(!validateCatalog(sparse).ok, 'sparse field bosses');
class Foo {}
ok(!validateCatalog(new Foo()).ok, 'non-plain catalog');

// 일일 리셋 시간
ok(dailyKey(T_NOON_KST) === '2026-12-25', 'dailyKey noon');
ok(dailyKey(T_BEFORE_RESET) === '2026-12-24', 'dailyKey before reset is prev day');
ok(dailyKey(T_AT_RESET) === '2026-12-25', 'dailyKey at reset is new day');
ok(nextDailyResetMs(T_NOON_KST) === Date.UTC(2026, 11, 25, 20, 0, 0), 'next reset ms');
ok(nextDailyResetMs(T_AT_RESET) === T_AT_RESET + 86400000, 'next reset at boundary +24h');
ok(msUntilDailyReset(T_BEFORE_RESET) === 1000, 'ms until reset 1s');
ok(dailyKey(T_NOON_KST, { tzOffsetMinutes: 0, resetHour: 0 }) === '2026-12-25', 'dailyKey UTC opts');
ok(dailyKey(-1) === null && dailyKey(1.5) === null && dailyKey('now') === null, 'dailyKey invalid now');
ok(dailyKey(T_NOON_KST, { resetHour: 24 }) === null, 'resetHour range');
ok(dailyKey(T_NOON_KST, { tzOffsetMinutes: 9999 }) === null, 'tz offset range');
ok(dailyKey(T_NOON_KST, { bogus: 1 }) === null, 'opts unknown key');
ok(nextDailyResetMs(Number.MAX_VALUE) === null, 'huge now rejected');

// 상태 생성/검증
ok(createDailyState('2026-12-25')?.dayKey === '2026-12-25', 'create state');
ok(createDailyState('2026-13-01') !== null, 'create state format only'); // 실제 날짜 검증은 사용 시점
ok(createDailyState('25-12-2026') === null && createDailyState(42) === null, 'create state guards');

// 던전 입장: 제한 2회, 소진, 다음 날 리셋
let r = applyDungeonEntry(null, 'hidden_vein_cave', T_NOON_KST);
ok(r.ok && r.usedToday === 1 && r.remainingToday === 1 && r.wasReset, 'entry 1 from null state');
const s1 = r.state;
r = applyDungeonEntry(s1, 'hidden_vein_cave', T_NOON_KST);
ok(r.ok && r.usedToday === 2 && r.remainingToday === 0, 'entry 2');
ok(s1.entries.hidden_vein_cave === 1, 'input state not mutated');
const s2 = r.state;
r = applyDungeonEntry(s2, 'hidden_vein_cave', T_NOON_KST);
ok(!r.ok && r.reason === 'daily-entry-limit' && r.state === null, 'entry limit exhausted');
ok(r.resetsAtMs === Date.UTC(2026, 11, 25, 20, 0, 0), 'limit plan carries reset time');
r = applyDungeonEntry(s2, 'hidden_vein_cave', T_NEXT_DAY);
ok(r.ok && r.usedToday === 1 && r.wasReset && r.dayKey === '2026-12-26', 'next day resets entries');
ok(planDungeonEntry(s2, 'forgotten_underground_cemetery', T_NOON_KST).ok, 'other dungeon unaffected');
ok(planDungeonEntry(s2, 'nope', T_NOON_KST).reason === 'unknown-dungeon', 'unknown dungeon');
ok(planDungeonEntry({ bogus: 1 }, 'forgotten_underground_cemetery', T_NOON_KST).reason === 'invalid-state-or-time', 'bogus state');
const futureState = { ...createDailyState('2026-12-27') };
ok(planDungeonEntry(futureState, 'forgotten_underground_cemetery', T_NOON_KST).reason === 'invalid-state-or-time', 'future state fail-closed');
const overState = createDailyState('2026-12-25');
overState.entries.hidden_vein_cave = 99;
ok(planDungeonEntry(overState, 'hidden_vein_cave', T_NOON_KST).reason === 'invalid-state-or-time', 'over-limit state rejected');
const badDateState = createDailyState('2026-02-30');
ok(planDungeonEntry(badDateState, 'forgotten_underground_cemetery', T_NOON_KST).reason === 'invalid-state-or-time', 'nonexistent date rejected');

// 던전 클리어: 첫 보너스, 중복 claim, 입장 없는 클리어
let c = applyDungeonClear(s1, 'hidden_vein_cave', '2026-12-25-clear-1', dungeonReceipt('2026-12-25-clear-1'), OWNER, T_NOON_KST);
ok(c.ok && c.firstClearToday && c.reward.silver === 950 && c.reward.xp === 3800, 'first clear with bonus');
const sc1 = c.state;
c = applyDungeonClear(sc1, 'hidden_vein_cave', '2026-12-25-clear-1', dungeonReceipt('2026-12-25-clear-1'), OWNER, T_NOON_KST);
ok(!c.ok && c.reason === 'duplicate-claim' && c.reward.silver === 0, 'duplicate claim idempotent');
c = applyDungeonClear(sc1, 'hidden_vein_cave', '2026-12-25-clear-2', dungeonReceipt('2026-12-25-clear-2'), OWNER, T_NOON_KST);
ok(!c.ok && c.reason === 'no-pending-entry', 'clear without pending entry');
const sEntry2 = applyDungeonEntry(sc1, 'hidden_vein_cave', T_NOON_KST).state;
c = applyDungeonClear(sEntry2, 'hidden_vein_cave', '2026-12-25-clear-2', dungeonReceipt('2026-12-25-clear-2'), OWNER, T_NOON_KST);
ok(c.ok && !c.firstClearToday && c.reward.silver === 650 && c.reward.xp === 2600, 'second clear no bonus');
ok(planDungeonClear(s1, 'hidden_vein_cave', 'bad claim!', dungeonReceipt('bad-claim'), OWNER, T_NOON_KST).reason === 'invalid-claim-id', 'claim id pattern');
ok(planDungeonClear(s1, 'nope', 'claim-1', dungeonReceipt('claim-1'), OWNER, T_NOON_KST).reason === 'unknown-dungeon', 'clear unknown dungeon');
// 리셋 경계: 전날 상태로 리셋 후 클리어 시도 → 입장 기록 소멸
const prevDayState = applyDungeonEntry(null, 'forgotten_underground_cemetery', T_BEFORE_RESET).state;
ok(prevDayState.dayKey === '2026-12-24', 'pre-reset entry dayKey');
c = applyDungeonClear(prevDayState, 'forgotten_underground_cemetery', 'claim-x1', dungeonReceipt('claim-x1', 'forgotten_underground_cemetery', T_AT_RESET), OWNER, T_AT_RESET);
ok(!c.ok && c.reason === 'no-pending-entry' && c.wasReset, 'entry does not survive reset');

// 필드 보스 등장/리스폰
ok(planFieldBossStatus('ash_fang', null, T_NOON_KST).alive === true, 'never defeated alive');
let st = planFieldBossStatus('ash_fang', T_NOON_KST, T_NOON_KST + 60 * 60000);
ok(st.ok && !st.alive && st.msUntilSpawn === 60 * 60000, 'respawn pending 60m left');
st = planFieldBossStatus('ash_fang', T_NOON_KST, T_NOON_KST + 120 * 60000);
ok(st.alive && st.nextSpawnMs === null, 'respawned at exact boundary');
ok(planFieldBossStatus('nope', null, T_NOON_KST).reason === 'unknown-field-boss', 'status unknown boss');
ok(planFieldBossStatus('ash_fang', T_NOON_KST + 1000, T_NOON_KST).reason === 'invalid-last-defeated', 'future defeat rejected');
ok(planFieldBossStatus('ash_fang', null, -5).reason === 'invalid-time', 'status invalid now');

// 필드 보스 보상: 구간 경계, 일일 캡, 중복, 기여도 부족
let f = applyFieldBossClaim(null, 'ash_fang', '2026-12-25-fb-1', fieldReceipt('2026-12-25-fb-1', 'ash_fang', 30), OWNER, T_NOON_KST);
ok(f.ok && f.reward.silver === 900 && f.tierMinContributionPct === 30, 'tier 30 boundary');
const sf1 = f.state;
f = applyFieldBossClaim(sf1, 'ash_fang', '2026-12-25-fb-2', fieldReceipt('2026-12-25-fb-2', 'ash_fang', 50), OWNER, T_NOON_KST);
ok(!f.ok && f.reason === 'daily-reward-cap', 'daily reward cap 1');
f = applyFieldBossClaim(sf1, 'swamp_goblin_giant', '2026-12-25-fb-3', fieldReceipt('2026-12-25-fb-3', 'swamp_goblin_giant', 14.9), OWNER, T_NOON_KST);
ok(f.ok && f.tierMinContributionPct === 5 && f.reward.silver === 520, 'tier falls to 5 at 14.9');
const sf2 = f.state;
f = applyFieldBossClaim(sf2, 'swamp_black_knight', '2026-12-25-fb-4', fieldReceipt('2026-12-25-fb-4', 'swamp_black_knight', 0.5), OWNER, T_NOON_KST);
ok(!f.ok && f.reason === 'contribution-too-low' && f.reward.silver === 0, 'contribution below 1');
f = applyFieldBossClaim(sf2, 'swamp_black_knight', '2026-12-25-fb-1', fieldReceipt('2026-12-25-fb-1', 'swamp_black_knight', 100), OWNER, T_NOON_KST);
ok(!f.ok && f.reason === 'duplicate-claim', 'field boss duplicate claim');
ok(planFieldBossReward(null, 'ash_fang', 'claim-9', fieldReceipt('claim-9', 'ash_fang', 101), OWNER, T_NOON_KST).reason === 'invalid-contribution', 'receipt contribution >100');
ok(planFieldBossReward(null, 'ash_fang', 'claim-9', fieldReceipt('claim-9', 'ash_fang', NaN), OWNER, T_NOON_KST).reason === 'invalid-contribution', 'receipt contribution NaN');
f = applyFieldBossClaim(sf1, 'ash_fang', '2026-12-26-fb-1', fieldReceipt('2026-12-26-fb-1', 'ash_fang', 30, T_NEXT_DAY), OWNER, T_NEXT_DAY);
ok(f.ok && f.wasReset, 'field boss cap resets next day');
// 던전 claim과 필드 대장 claim 원장 공유
const shared = applyDungeonEntry(null, 'forgotten_underground_cemetery', T_NOON_KST).state;
const sharedClear = applyDungeonClear(shared, 'forgotten_underground_cemetery', 'shared-claim-1', dungeonReceipt('shared-claim-1', 'forgotten_underground_cemetery'), OWNER, T_NOON_KST).state;
ok(planFieldBossReward(sharedClear, 'ash_fang', 'shared-claim-1', fieldReceipt('shared-claim-1', 'ash_fang', 30), OWNER, T_NOON_KST).reason === 'duplicate-claim', 'shared claim ledger');

// 상태 오염 입력
let stateGetterRan = false;
const evilState = createDailyState('2026-12-25');
Object.defineProperty(evilState, 'entries', { get() { stateGetterRan = true; throw new Error('boom'); } });
ok(planDungeonEntry(evilState, 'forgotten_underground_cemetery', T_NOON_KST).reason === 'invalid-state-or-time' && !stateGetterRan, 'state getter not run');
const dupClaims = createDailyState('2026-12-25');
dupClaims.claimedIds = ['claim-1', 'claim-1'];
ok(planDungeonEntry(dupClaims, 'forgotten_underground_cemetery', T_NOON_KST).reason === 'invalid-state-or-time', 'dup claimed ids in state');
const unknownCount = createDailyState('2026-12-25');
unknownCount.entries = { nope_dungeon: 1 };
ok(planDungeonEntry(unknownCount, 'forgotten_underground_cemetery', T_NOON_KST).reason === 'invalid-state-or-time', 'unknown dungeon in state');

// --- 닷 보완 반례: 영수증·owner 없으면 보상 거부 ---
const sReceipt = applyDungeonEntry(null, 'hidden_vein_cave', T_NOON_KST).state;
const dPlan = (receipt, ownerId, claimId = 'evt-receipt-1') =>
  planDungeonClear(sReceipt, 'hidden_vein_cave', claimId, receipt, ownerId, T_NOON_KST);
ok(dPlan(null, OWNER).reason === 'missing-completion-receipt' && dPlan(null, OWNER).reward.silver === 0, 'dungeon no receipt denied');
ok(dPlan(undefined, OWNER).reason === 'missing-completion-receipt', 'dungeon undefined receipt denied');
ok(dPlan(dungeonReceipt('evt-receipt-1'), undefined).reason === 'missing-owner', 'dungeon no owner denied');
ok(dPlan(dungeonReceipt('evt-receipt-1'), '').reason === 'missing-owner', 'dungeon empty owner denied');
const noOwnerReceipt = dungeonReceipt('evt-receipt-1'); delete noOwnerReceipt.ownerId;
ok(dPlan(noOwnerReceipt, OWNER).reason === 'missing-owner', 'dungeon receipt without owner denied');
ok(dPlan(dungeonReceipt('evt-receipt-1'), 'player-2').reason === 'receipt-owner-mismatch', 'dungeon owner mismatch denied');
ok(dPlan(dungeonReceipt('evt-receipt-1', 'forgotten_underground_cemetery'), OWNER).reason === 'receipt-mismatch', 'dungeon receipt target mismatch');
ok(dPlan({ ...dungeonReceipt('evt-receipt-1'), kind: 'field_boss_defeat' }, OWNER).reason === 'receipt-mismatch', 'dungeon receipt kind mismatch');
ok(dPlan(dungeonReceipt('evt-other-1'), OWNER).reason === 'receipt-mismatch', 'dungeon receipt claim mismatch (no rename)');
ok(dPlan(dungeonReceipt('evt-receipt-1', 'hidden_vein_cave', T_NOON_KST + 1000), OWNER).reason === 'invalid-completion-receipt', 'dungeon future receipt denied');
ok(dPlan({ ...dungeonReceipt('evt-receipt-1'), extra: 1 }, OWNER).reason === 'invalid-completion-receipt', 'dungeon receipt extra key denied');
ok(dPlan(dungeonReceipt('evt-receipt-1', 'hidden_vein_cave', T_BEFORE_RESET), OWNER).reason === 'receipt-not-current-day', 'dungeon stale unclaimed receipt denied');
let receiptGetterRan = false;
const evilReceipt = dungeonReceipt('evt-receipt-1');
Object.defineProperty(evilReceipt, 'ownerId', { get() { receiptGetterRan = true; throw new Error('boom'); } });
ok(dPlan(evilReceipt, OWNER).reason === 'invalid-completion-receipt' && !receiptGetterRan, 'receipt getter not run');

const fPlan = (receipt, ownerId, claimId = 'evt-receipt-2') =>
  planFieldBossReward(null, 'ash_fang', claimId, receipt, ownerId, T_NOON_KST);
ok(fPlan(null, OWNER).reason === 'missing-completion-receipt' && fPlan(null, OWNER).reward.silver === 0, 'field no receipt denied');
ok(fPlan(fieldReceipt('evt-receipt-2'), undefined).reason === 'missing-owner', 'field no owner denied');
const noOwnerField = fieldReceipt('evt-receipt-2'); delete noOwnerField.ownerId;
ok(fPlan(noOwnerField, OWNER).reason === 'missing-owner', 'field receipt without owner denied');
ok(fPlan(fieldReceipt('evt-receipt-2'), 'player-2').reason === 'receipt-owner-mismatch', 'field owner mismatch denied');
ok(fPlan(fieldReceipt('evt-receipt-2', 'ash_commander'), OWNER).reason === 'receipt-mismatch', 'field receipt target mismatch');
ok(fPlan(fieldReceipt('evt-receipt-2', 'ash_fang', 30, T_BEFORE_RESET), OWNER).reason === 'receipt-not-current-day', 'field stale unclaimed receipt denied');
ok(fPlan(fieldReceipt('evt-receipt-2', 'ash_fang', 5), OWNER).tierMinContributionPct === 5, 'field tier from receipt contribution');

// --- 닷 보완 반례: 24h 리셋 후 같은 claimId 재지급 금지 (리셋은 이용 횟수만) ---
let dReset = applyDungeonEntry(null, 'hidden_vein_cave', T_NOON_KST).state;
dReset = applyDungeonClear(dReset, 'hidden_vein_cave', 'evt-dungeon-1', dungeonReceipt('evt-dungeon-1'), OWNER, T_NOON_KST).state;
const dNextEntry = applyDungeonEntry(dReset, 'hidden_vein_cave', T_NEXT_DAY);
ok(dNextEntry.ok && dNextEntry.wasReset && dNextEntry.usedToday === 1, 'reset restores dungeon entries');
ok(dNextEntry.state.claimedIds.includes('evt-dungeon-1') && Object.keys(dNextEntry.state.clears).length === 0,
  'reset keeps claim ledger, clears usage only');
const dReplay = applyDungeonClear(dNextEntry.state, 'hidden_vein_cave', 'evt-dungeon-1', dungeonReceipt('evt-dungeon-1'), OWNER, T_NEXT_DAY);
ok(!dReplay.ok && dReplay.reason === 'duplicate-claim' && dReplay.reward.silver === 0 && dReplay.state === null,
  'same claimId after 24h reset not repaid (dungeon)');
const dFresh = applyDungeonClear(dNextEntry.state, 'hidden_vein_cave', 'evt-dungeon-2',
  dungeonReceipt('evt-dungeon-2', 'hidden_vein_cave', T_NEXT_DAY), OWNER, T_NEXT_DAY);
ok(dFresh.ok && dFresh.firstClearToday && dFresh.reward.silver === 950, 'fresh claim next day paid with bonus');

const fReset = applyFieldBossClaim(null, 'ash_fang', 'evt-field-1', fieldReceipt('evt-field-1'), OWNER, T_NOON_KST).state;
const fReplay = applyFieldBossClaim(fReset, 'ash_fang', 'evt-field-1', fieldReceipt('evt-field-1'), OWNER, T_NEXT_DAY);
ok(!fReplay.ok && fReplay.reason === 'duplicate-claim' && fReplay.reward.silver === 0 && fReplay.wasReset,
  'same claimId after 24h reset not repaid (field boss)');
const fFresh = applyFieldBossClaim(fReset, 'ash_fang', 'evt-field-2',
  fieldReceipt('evt-field-2', 'ash_fang', 30, T_NEXT_DAY), OWNER, T_NEXT_DAY);
ok(fFresh.ok && fFresh.wasReset && fFresh.reward.silver === 900, 'fresh field claim next day paid');
ok(fFresh.state.claimedIds.includes('evt-field-1') && fFresh.state.claimedIds.includes('evt-field-2'),
  'claim ledger accumulates across reset');
// 종류를 바꿔 같은 정본 이벤트를 소비하는 것도 금지 (공유 원장, 리셋 후에도)
const crossEntry = applyDungeonEntry(fReset, 'hidden_vein_cave', T_NEXT_DAY).state;
ok(planDungeonClear(crossEntry, 'hidden_vein_cave', 'evt-field-1',
  dungeonReceipt('evt-field-1', 'hidden_vein_cave', T_NEXT_DAY), OWNER, T_NEXT_DAY).reason === 'duplicate-claim',
  'cross-kind same claimId after reset denied');

// 원장 가득 참: 지급 후 상태가 무효해지는 대신 지급 전에 거부
const fullState = createDailyState('2026-12-25');
fullState.entries.hidden_vein_cave = 1;
fullState.claimedIds = Array.from({ length: LIMITS.maxClaimedIds }, (_, i) => `old-claim-${i}`);
ok(planDungeonClear(fullState, 'hidden_vein_cave', 'evt-new-1', dungeonReceipt('evt-new-1'), OWNER, T_NOON_KST).reason === 'claim-ledger-full',
  'dungeon claim ledger full denied before payment');
ok(planFieldBossReward(fullState, 'ash_fang', 'evt-new-2', fieldReceipt('evt-new-2'), OWNER, T_NOON_KST).reason === 'claim-ledger-full',
  'field claim ledger full denied before payment');

// --- 전용 manifest 정합성 ---
const HERE = dirname(fileURLToPath(import.meta.url));
const manifestPath = join(HERE, '..', 'modules', 'sub_dungeons_and_field_bosses_v1.manifest.json');
ok(existsSync(manifestPath), 'manifest exists');
if (existsSync(manifestPath)) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  ok(manifest.id === MODULE_ID && manifest.version === VERSION, 'manifest id/version');
  ok(JSON.stringify(manifest.confirmedRoster?.dungeonNamesKo) === JSON.stringify(CONFIRMED_ROSTER.dungeonNamesKo)
    && JSON.stringify(manifest.confirmedRoster?.fieldBossNamesKo) === JSON.stringify(CONFIRMED_ROSTER.fieldBossNamesKo),
    'manifest confirmed roster');
  ok(manifest.rewardPolicy?.requiresCompletionReceipt === true
    && manifest.rewardPolicy?.requiresOwnerMatch === true
    && manifest.rewardPolicy?.claimLedgerPersistsAcrossDailyReset === true, 'manifest reward policy');
  ok(manifest.verification?.data === 'module-qa-only'
    && manifest.verification?.integration === 'unverified'
    && manifest.verification?.device === 'unverified', 'manifest verification');
  for (const file of manifest.files ?? []) {
    const abs = join(HERE, '..', '..', file.path);
    ok(existsSync(abs), `manifest file exists ${file.path}`);
    if (existsSync(abs) && file.sha256) {
      ok(createHash('sha256').update(readFileSync(abs)).digest('hex') === file.sha256, `manifest sha256 ${file.path}`);
    }
  }
}

console.log(`\n${MODULE_ID} v${VERSION} QA: ${pass} pass / ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
