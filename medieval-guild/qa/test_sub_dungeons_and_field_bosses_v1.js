// QA — sub_dungeons_and_field_bosses_v1 (node qa/test_sub_dungeons_and_field_bosses_v1.js)
import {
  MODULE_ID, VERSION, VERIFICATION_LEVELS, CATALOG, DUNGEONS, FIELD_BOSSES,
  validateCatalog, getDungeon, getFieldBoss, listDungeons, listFieldBosses,
  dailyKey, nextDailyResetMs, msUntilDailyReset, createDailyState,
  planDungeonEntry, applyDungeonEntry, planDungeonClear, applyDungeonClear,
  planFieldBossStatus, planFieldBossReward, applyFieldBossClaim,
} from '../sub_dungeons_and_field_bosses_v1.js';

let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) pass++; else { fail++; console.log('FAIL', label); } };
const clone = (v) => JSON.parse(JSON.stringify(v));

// KST = UTC+9, 리셋 05:00 KST = 20:00 UTC 전날
const T_NOON_KST = Date.UTC(2026, 11, 25, 3, 0, 0);        // 2026-12-25 12:00 KST
const T_BEFORE_RESET = Date.UTC(2026, 11, 24, 19, 59, 59); // 2026-12-25 04:59:59 KST
const T_AT_RESET = Date.UTC(2026, 11, 24, 20, 0, 0);       // 2026-12-25 05:00:00 KST
const T_NEXT_DAY = Date.UTC(2026, 11, 26, 3, 0, 0);        // 2026-12-26 12:00 KST

// 기본 카탈로그
ok(MODULE_ID === 'sub_dungeons_and_field_bosses_v1' && VERSION === '1.0.0', 'module id/version');
ok(validateCatalog().ok, 'catalog ok');
ok(validateCatalog(clone(CATALOG)).ok, 'catalog clone ok');
ok(DUNGEONS.length === 2 && FIELD_BOSSES.length === 4, 'counts 2/4');
ok(listDungeons() === DUNGEONS && listFieldBosses() === FIELD_BOSSES, 'list refs');
ok(VERIFICATION_LEVELS.integration === 'unverified' && VERIFICATION_LEVELS.device === 'unverified', 'verification levels');
ok(getDungeon('forgotten_salt_mine')?.dailyEntryLimit === 2, 'dungeon lookup');
ok(getFieldBoss('ash_marsh_captain')?.level === 44, 'field boss lookup');
ok(getDungeon('constructor') === null && getDungeon(42) === null && getFieldBoss('__proto__') === null, 'lookup guards');
ok(Object.isFrozen(DUNGEONS) && Object.isFrozen(DUNGEONS[0].boss) && Object.isFrozen(FIELD_BOSSES[0].rewardTiers), 'frozen catalog');

// 카탈로그 반례
const mut = (fn, label) => { const c = clone(CATALOG); fn(c); ok(!validateCatalog(c).ok, label); };
mut((c) => { c.dungeons.pop(); }, 'dungeon count 1');
mut((c) => { c.fieldBosses.pop(); }, 'field boss count 3');
mut((c) => { c.dungeons[1].id = c.dungeons[0].id; }, 'dup dungeon id');
mut((c) => { c.fieldBosses[0].id = c.dungeons[0].boss.id; }, 'boss id collision across kinds');
mut((c) => { c.dungeons[0].stages[1].id = c.dungeons[0].stages[0].id; }, 'dup stage id');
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
let r = applyDungeonEntry(null, 'forgotten_salt_mine', T_NOON_KST);
ok(r.ok && r.usedToday === 1 && r.remainingToday === 1 && r.wasReset, 'entry 1 from null state');
const s1 = r.state;
r = applyDungeonEntry(s1, 'forgotten_salt_mine', T_NOON_KST);
ok(r.ok && r.usedToday === 2 && r.remainingToday === 0, 'entry 2');
ok(s1.entries.forgotten_salt_mine === 1, 'input state not mutated');
const s2 = r.state;
r = applyDungeonEntry(s2, 'forgotten_salt_mine', T_NOON_KST);
ok(!r.ok && r.reason === 'daily-entry-limit' && r.state === null, 'entry limit exhausted');
ok(r.resetsAtMs === Date.UTC(2026, 11, 25, 20, 0, 0), 'limit plan carries reset time');
r = applyDungeonEntry(s2, 'forgotten_salt_mine', T_NEXT_DAY);
ok(r.ok && r.usedToday === 1 && r.wasReset && r.dayKey === '2026-12-26', 'next day resets entries');
ok(planDungeonEntry(s2, 'flooded_crypt', T_NOON_KST).ok, 'other dungeon unaffected');
ok(planDungeonEntry(s2, 'nope', T_NOON_KST).reason === 'unknown-dungeon', 'unknown dungeon');
ok(planDungeonEntry({ bogus: 1 }, 'flooded_crypt', T_NOON_KST).reason === 'invalid-state-or-time', 'bogus state');
const futureState = { ...createDailyState('2026-12-27') };
ok(planDungeonEntry(futureState, 'flooded_crypt', T_NOON_KST).reason === 'invalid-state-or-time', 'future state fail-closed');
const overState = createDailyState('2026-12-25');
overState.entries.forgotten_salt_mine = 99;
ok(planDungeonEntry(overState, 'forgotten_salt_mine', T_NOON_KST).reason === 'invalid-state-or-time', 'over-limit state rejected');
const badDateState = createDailyState('2026-02-30');
ok(planDungeonEntry(badDateState, 'flooded_crypt', T_NOON_KST).reason === 'invalid-state-or-time', 'nonexistent date rejected');

// 던전 클리어: 첫 보너스, 중복 claim, 입장 없는 클리어
let c = applyDungeonClear(s1, 'forgotten_salt_mine', '2026-12-25-clear-1', T_NOON_KST);
ok(c.ok && c.firstClearToday && c.reward.silver === 950 && c.reward.xp === 3800, 'first clear with bonus');
const sc1 = c.state;
c = applyDungeonClear(sc1, 'forgotten_salt_mine', '2026-12-25-clear-1', T_NOON_KST);
ok(!c.ok && c.reason === 'duplicate-claim' && c.reward.silver === 0, 'duplicate claim idempotent');
c = applyDungeonClear(sc1, 'forgotten_salt_mine', '2026-12-25-clear-2', T_NOON_KST);
ok(!c.ok && c.reason === 'no-pending-entry', 'clear without pending entry');
const sEntry2 = applyDungeonEntry(sc1, 'forgotten_salt_mine', T_NOON_KST).state;
c = applyDungeonClear(sEntry2, 'forgotten_salt_mine', '2026-12-25-clear-2', T_NOON_KST);
ok(c.ok && !c.firstClearToday && c.reward.silver === 650 && c.reward.xp === 2600, 'second clear no bonus');
ok(planDungeonClear(s1, 'forgotten_salt_mine', 'bad claim!', T_NOON_KST).reason === 'invalid-claim-id', 'claim id pattern');
ok(planDungeonClear(s1, 'nope', 'claim-1', T_NOON_KST).reason === 'unknown-dungeon', 'clear unknown dungeon');
// 리셋 경계: 전날 상태로 리셋 후 클리어 시도 → 입장 기록 소멸
const prevDayState = applyDungeonEntry(null, 'flooded_crypt', T_BEFORE_RESET).state;
ok(prevDayState.dayKey === '2026-12-24', 'pre-reset entry dayKey');
c = applyDungeonClear(prevDayState, 'flooded_crypt', 'claim-x1', T_AT_RESET);
ok(!c.ok && c.reason === 'no-pending-entry' && c.wasReset, 'entry does not survive reset');

// 필드 대장 등장/리스폰
ok(planFieldBossStatus('salt_flat_captain', null, T_NOON_KST).alive === true, 'never defeated alive');
let st = planFieldBossStatus('salt_flat_captain', T_NOON_KST, T_NOON_KST + 60 * 60000);
ok(st.ok && !st.alive && st.msUntilSpawn === 60 * 60000, 'respawn pending 60m left');
st = planFieldBossStatus('salt_flat_captain', T_NOON_KST, T_NOON_KST + 120 * 60000);
ok(st.alive && st.nextSpawnMs === null, 'respawned at exact boundary');
ok(planFieldBossStatus('nope', null, T_NOON_KST).reason === 'unknown-field-boss', 'status unknown boss');
ok(planFieldBossStatus('salt_flat_captain', T_NOON_KST + 1000, T_NOON_KST).reason === 'invalid-last-defeated', 'future defeat rejected');
ok(planFieldBossStatus('salt_flat_captain', null, -5).reason === 'invalid-time', 'status invalid now');

// 필드 대장 보상: 구간 경계, 일일 캡, 중복, 기여도 부족
let f = applyFieldBossClaim(null, 'salt_flat_captain', 30, '2026-12-25-fb-1', T_NOON_KST);
ok(f.ok && f.reward.silver === 900 && f.tierMinContributionPct === 30, 'tier 30 boundary');
const sf1 = f.state;
f = applyFieldBossClaim(sf1, 'salt_flat_captain', 50, '2026-12-25-fb-2', T_NOON_KST);
ok(!f.ok && f.reason === 'daily-reward-cap', 'daily reward cap 1');
f = applyFieldBossClaim(sf1, 'sunken_harbor_captain', 14.9, '2026-12-25-fb-3', T_NOON_KST);
ok(f.ok && f.tierMinContributionPct === 5 && f.reward.silver === 520, 'tier falls to 5 at 14.9');
const sf2 = f.state;
f = applyFieldBossClaim(sf2, 'pine_ridge_captain', 0.5, '2026-12-25-fb-4', T_NOON_KST);
ok(!f.ok && f.reason === 'contribution-too-low' && f.reward.silver === 0, 'contribution below 1');
f = applyFieldBossClaim(sf2, 'pine_ridge_captain', 100, '2026-12-25-fb-1', T_NOON_KST);
ok(!f.ok && f.reason === 'duplicate-claim', 'field boss duplicate claim');
ok(planFieldBossReward(null, 'salt_flat_captain', 101, 'claim-9', T_NOON_KST).reason === 'invalid-contribution', 'contribution >100');
ok(planFieldBossReward(null, 'salt_flat_captain', NaN, 'claim-9', T_NOON_KST).reason === 'invalid-contribution', 'contribution NaN');
f = applyFieldBossClaim(sf1, 'salt_flat_captain', 30, '2026-12-26-fb-1', T_NEXT_DAY);
ok(f.ok && f.wasReset, 'field boss cap resets next day');
// 던전 claim과 필드 대장 claim 원장 공유
const shared = applyDungeonEntry(null, 'flooded_crypt', T_NOON_KST).state;
const sharedClear = applyDungeonClear(shared, 'flooded_crypt', 'shared-claim-1', T_NOON_KST).state;
ok(planFieldBossReward(sharedClear, 'salt_flat_captain', 30, 'shared-claim-1', T_NOON_KST).reason === 'duplicate-claim', 'shared claim ledger');

// 상태 오염 입력
let stateGetterRan = false;
const evilState = createDailyState('2026-12-25');
Object.defineProperty(evilState, 'entries', { get() { stateGetterRan = true; throw new Error('boom'); } });
ok(planDungeonEntry(evilState, 'flooded_crypt', T_NOON_KST).reason === 'invalid-state-or-time' && !stateGetterRan, 'state getter not run');
const dupClaims = createDailyState('2026-12-25');
dupClaims.claimedIds = ['claim-1', 'claim-1'];
ok(planDungeonEntry(dupClaims, 'flooded_crypt', T_NOON_KST).reason === 'invalid-state-or-time', 'dup claimed ids in state');
const unknownCount = createDailyState('2026-12-25');
unknownCount.entries = { nope_dungeon: 1 };
ok(planDungeonEntry(unknownCount, 'flooded_crypt', T_NOON_KST).reason === 'invalid-state-or-time', 'unknown dungeon in state');

console.log(`\n${MODULE_ID} v${VERSION} QA: ${pass} pass / ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
