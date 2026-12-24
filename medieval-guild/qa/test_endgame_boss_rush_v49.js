// test_endgame_boss_rush_v49.js — MMM7 QA
// 실행: node medieval-guild/qa/test_endgame_boss_rush_v49.js
import {
  VERIFICATION_LEVELS,
  BOSS_RUSH_CONSTANTS,
  BOSS_RUSH_BOSSES,
  validateBossRushState,
  createBossRushState,
  getBossRushBoss,
  listBossRushBosses,
  getBossRushStatus,
  getBossRushGrade,
  planBossRush,
} from '../src/rpg/endgame_boss_rush_v49.js';

let passed = 0;
let failed = 0;
function check(label, condition) {
  if (condition) { passed += 1; } else { failed += 1; console.log(`FAIL: ${label}`); }
}
function eq(label, actual, expected) {
  check(`${label} (got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)})`,
    JSON.stringify(actual) === JSON.stringify(expected));
}

const ALL_RECORDS = [
  'boss_defeat:blood_lord',
  'boss_defeat:fallen_archbishop',
  'boss_defeat:abyss_avatar',
];
function freshState(records = ALL_RECORDS) {
  const created = createBossRushState({ name: '지훈', defeatRecords: records });
  if (!created.ok) throw new Error(`freshState failed: ${created.errors}`);
  return created.state;
}
function runOf(a, b, c, dateKst = '2026-12-21') {
  return {
    bossTimes: [
      { bossId: 'blood_lord', clearSeconds: a },
      { bossId: 'fallen_archbishop', clearSeconds: b },
      { bossId: 'abyss_avatar', clearSeconds: c },
    ],
    dateKst,
  };
}
const kinds = (plan) => plan.rewards.map((r) => r.kind);

// ---- 기본 정의 --------------------------------------------------------------
eq('verification levels', VERIFICATION_LEVELS,
  ['module-qa-only', 'not-integrated', 'balance-hypothesis', 'real-device-unverified']);
eq('boss order', BOSS_RUSH_BOSSES.map((b) => b.bossId),
  ['blood_lord', 'fallen_archbishop', 'abyss_avatar']);
eq('boss names', BOSS_RUSH_BOSSES.map((b) => b.name), ['아즈고라스', '타락한 대주교', '말라코르']);
eq('defeat records', BOSS_RUSH_BOSSES.map((b) => b.defeatRecord), ALL_RECORDS);
check('get boss', getBossRushBoss('abyss_avatar').boss.name === '말라코르');
check('get unknown boss rejected', !getBossRushBoss('azgorath').ok);
check('get numeric boss rejected', !getBossRushBoss(123).ok);
eq('list all', listBossRushBosses().bosses.length, 3);
eq('list act2', listBossRushBosses({ act: 2 }).bosses.map((b) => b.bossId), ['fallen_archbishop']);
check('list bad act rejected', !listBossRushBosses({ act: 4 }).ok);
check('list extra key rejected', !listBossRushBosses({ act: 1, receiptId: 'x' }).ok);

// ---- 등급 경계 --------------------------------------------------------------
eq('grade S boundary', getBossRushGrade(900).grade, 'S');
eq('grade A boundary', getBossRushGrade(901).grade, 'A');
eq('grade A max', getBossRushGrade(1200).grade, 'A');
eq('grade B', getBossRushGrade(1201).grade, 'B');
eq('grade B max', getBossRushGrade(1800).grade, 'B');
eq('grade C', getBossRushGrade(1801).grade, 'C');
eq('grade C max', getBossRushGrade(2700).grade, 'C');
eq('grade D', getBossRushGrade(2701).grade, 'D');
eq('grade D max', getBossRushGrade(10800).grade, 'D');
check('grade too small rejected', !getBossRushGrade(29).ok);
check('grade too big rejected', !getBossRushGrade(10801).ok);
check('grade 1e250 rejected', !getBossRushGrade(1e250).ok);
check('grade MAX_VALUE rejected', !getBossRushGrade(Number.MAX_VALUE).ok);
check('grade float rejected', !getBossRushGrade(900.5).ok);
check('grade -0 rejected', !getBossRushGrade(-0).ok);

// ---- 생성/자격 --------------------------------------------------------------
const fresh = freshState();
check('fresh eligible', getBossRushStatus(fresh).eligible === true);
eq('fresh best', fresh.bestTotalSeconds, 0);
eq('fresh grade', fresh.bestGrade, 'none');
const partial = createBossRushState({ name: '지훈', defeatRecords: [ALL_RECORDS[0]] });
check('partial ok but not eligible', partial.ok && partial.eligible === false);
eq('partial missing', partial.missingDefeatRecords, [ALL_RECORDS[1], ALL_RECORDS[2]]);
const noRecords = freshState([]);
check('no records not eligible', getBossRushStatus(noRecords).eligible === false);
// 기록 순서가 섞여 들어와도 정본 순서로 정규화된다.
eq('records normalized order',
  freshState([ALL_RECORDS[2], ALL_RECORDS[0], ALL_RECORDS[1]]).defeatRecords, ALL_RECORDS);

// ---- 최초 완주 --------------------------------------------------------------
const first = planBossRush(fresh, runOf(300, 300, 300));
check('first clear ok', first.ok);
eq('first total', first.totalSeconds, 900);
eq('first grade', first.grade, 'S');
check('first flags', first.isFirstClear && !first.isRecordBreak && !first.isTie && !first.isSlower);
eq('first rewards', kinds(first), ['first-clear', 'daily-completion', 'weekly-grade']);
eq('first gold', first.totalGold,
  BOSS_RUSH_CONSTANTS.firstClearGold + BOSS_RUSH_CONSTANTS.dailyCompletionGold
  + BOSS_RUSH_CONSTANTS.weeklyGradeGold);
eq('first iso week', first.isoWeekKey, '2026-W52');
eq('next best', first.nextState.bestTotalSeconds, 900);
eq('next rushCount', first.nextState.rushCount, 1);
eq('next records unchanged', first.nextState.defeatRecords, ALL_RECORDS);
check('next state valid', validateBossRushState(first.nextState).ok);
check('plan frozen', Object.isFrozen(first) && Object.isFrozen(first.nextState));

// 결정론: 같은 입력 두 번 = 같은 계획.
eq('deterministic plan', planBossRush(fresh, runOf(300, 300, 300)), first);

// 멱등: nextState에 같은 러시 재적용 시 중복 보상 0 (동점 + 영수증 존재).
const replay = planBossRush(first.nextState, runOf(300, 300, 300));
check('replay ok', replay.ok);
check('replay is tie', replay.isTie && !replay.isRecordBreak);
eq('replay rewards empty', replay.rewards, []);
eq('replay gold 0', replay.totalGold, 0);
eq('replay ledger unchanged', replay.nextState.ledger, first.nextState.ledger);

// ---- 기록 경신 / 동점 / 느림 ------------------------------------------------
// 경신: 900 -> 800 (100초 단축), 다음 날.
const breakPlan = planBossRush(first.nextState, runOf(260, 270, 270, '2026-12-22'));
check('record break ok', breakPlan.ok && breakPlan.isRecordBreak);
eq('improvement', breakPlan.improvementSeconds, 100);
eq('break rewards', kinds(breakPlan), ['record-break', 'daily-completion']);
eq('break gold', breakPlan.totalGold,
  BOSS_RUSH_CONSTANTS.recordBreakBaseGold + 100 * BOSS_RUSH_CONSTANTS.recordBreakGoldPerSecond
  + BOSS_RUSH_CONSTANTS.dailyCompletionGold);
eq('break receipt', breakPlan.rewards[0].receiptId, 'bossrush:record-break:2026-12-22');
eq('new best', breakPlan.nextState.bestTotalSeconds, 800);
// 같은 날 재경신: 기록은 갱신되지만 경신 보상은 일일 한도로 0, 일일 완주만.
const breakAgain = planBossRush(breakPlan.nextState, runOf(250, 250, 250, '2026-12-22'));
check('same-day re-break is break', breakAgain.isRecordBreak);
eq('same-day re-break best updated', breakAgain.nextState.bestTotalSeconds, 750);
eq('same-day re-break rewards empty (daily already claimed)', breakAgain.rewards, []);
check('same-day withheld daily-limit',
  breakAgain.withheld.some((w) => w.kind === 'record-break' && w.reason === 'daily-limit'));
// 다음 날 경신하면 경신 보상 다시 가능.
const breakNextDay = planBossRush(breakAgain.nextState, runOf(240, 240, 240, '2026-12-23'));
eq('next-day break rewards', kinds(breakNextDay), ['record-break', 'daily-completion']);
// 경신 보상 상한: 큰 단축도 cap을 넘지 않는다.
const slowFirst = planBossRush(fresh, runOf(1000, 1000, 1000, '2026-12-21'));
const hugeBreak = planBossRush(slowFirst.nextState, runOf(100, 100, 100, '2026-12-22'));
eq('break gold capped',
  hugeBreak.rewards.find((r) => r.kind === 'record-break').gold,
  BOSS_RUSH_CONSTANTS.recordBreakGoldCap);

// 동점: 경신 보상 없음, 일일 완주만 (새 날짜).
const tie = planBossRush(first.nextState, runOf(300, 300, 300, '2026-12-22'));
check('tie flags', tie.isTie && !tie.isRecordBreak && tie.improvementSeconds === 0);
eq('tie rewards', kinds(tie), ['daily-completion']);
eq('tie best unchanged', tie.nextState.bestTotalSeconds, 900);
// 같은 날 동점 재실행: 일일 완주도 중복 없음.
const tieAgain = planBossRush(tie.nextState, runOf(300, 300, 300, '2026-12-22'));
eq('tie again rewards empty', tieAgain.rewards, []);

// 느림: 경신 보상 없음, 일일 완주만, 최고기록 유지.
const slower = planBossRush(first.nextState, runOf(400, 400, 400, '2026-12-23'));
check('slower flags', slower.isSlower && !slower.isRecordBreak);
eq('slower rewards', kinds(slower), ['daily-completion']);
eq('slower best unchanged', slower.nextState.bestTotalSeconds, 900);
eq('slower grade', slower.grade, 'A');
// 1초라도 빠르면 경신, 1초 느리면 경신 아님.
check('1s faster breaks',
  planBossRush(first.nextState, runOf(299, 300, 300, '2026-12-24')).isRecordBreak);
check('1s slower no break',
  !planBossRush(first.nextState, runOf(301, 300, 300, '2026-12-24')).isRecordBreak);

// ---- 주간 등급 보상 / ISO 주차 ----------------------------------------------
// 같은 ISO 주(2026-W52: 12-21 월 ~ 12-27 일) 안에서는 주간 보상 1회만.
const weeklySame = planBossRush(first.nextState, runOf(400, 400, 400, '2026-12-27'));
eq('weekly same week key', weeklySame.isoWeekKey, '2026-W52');
check('weekly same week no weekly reward', !kinds(weeklySame).includes('weekly-grade'));
// 다음 주 월요일(12-28)은 2026-W53, 주간 보상 다시 가능.
const weeklyNext = planBossRush(weeklySame.nextState, runOf(400, 400, 400, '2026-12-28'));
eq('weekly next week key', weeklyNext.isoWeekKey, '2026-W53');
check('weekly next week reward', kinds(weeklyNext).includes('weekly-grade'));
// 연 경계 ISO 주차 (python isocalendar 대조값).
eq('iso 2027-01-01', planBossRush(fresh, runOf(300, 300, 300, '2027-01-01')).isoWeekKey, '2026-W53');
eq('iso 2027-01-04', planBossRush(fresh, runOf(300, 300, 300, '2027-01-04')).isoWeekKey, '2027-W01');
eq('iso 2025-12-29', planBossRush(fresh, runOf(300, 300, 300, '2025-12-29')).isoWeekKey, '2026-W01');
eq('iso 2026-01-01', planBossRush(fresh, runOf(300, 300, 300, '2026-01-01')).isoWeekKey, '2026-W01');
// B 등급 이하에서는 주간 보상 없음.
const gradeB = planBossRush(fresh, runOf(500, 500, 500, '2026-12-21'));
eq('grade B rewards', kinds(gradeB), ['first-clear', 'daily-completion']);

// ---- 날짜 검증 --------------------------------------------------------------
for (const bad of ['2026-02-29', '2026-13-01', '2026-00-10', '2026-12-32',
  '2026/12/21', '20261221', '26-12-21', '2019-12-31', '2101-01-01', '', 20261221, null]) {
  check(`bad date rejected: ${String(bad)}`, !planBossRush(fresh, runOf(300, 300, 300, bad)).ok);
}
check('leap day ok', planBossRush(fresh, runOf(300, 300, 300, '2028-02-29')).ok);

// ---- 순서 강제 / 격파 기록 요구 ---------------------------------------------
check('reversed order rejected', !planBossRush(fresh, {
  bossTimes: [
    { bossId: 'abyss_avatar', clearSeconds: 300 },
    { bossId: 'fallen_archbishop', clearSeconds: 300 },
    { bossId: 'blood_lord', clearSeconds: 300 },
  ],
  dateKst: '2026-12-21',
}).ok);
check('swapped 2-3 rejected', !planBossRush(fresh, {
  bossTimes: [
    { bossId: 'blood_lord', clearSeconds: 300 },
    { bossId: 'abyss_avatar', clearSeconds: 300 },
    { bossId: 'fallen_archbishop', clearSeconds: 300 },
  ],
  dateKst: '2026-12-21',
}).ok);
check('duplicate boss rejected', !planBossRush(fresh, {
  bossTimes: [
    { bossId: 'blood_lord', clearSeconds: 300 },
    { bossId: 'blood_lord', clearSeconds: 300 },
    { bossId: 'abyss_avatar', clearSeconds: 300 },
  ],
  dateKst: '2026-12-21',
}).ok);
check('missing boss (2 entries) rejected', !planBossRush(fresh, {
  bossTimes: [
    { bossId: 'blood_lord', clearSeconds: 300 },
    { bossId: 'fallen_archbishop', clearSeconds: 300 },
  ],
  dateKst: '2026-12-21',
}).ok);
check('extra boss (4 entries) rejected', !planBossRush(fresh, {
  bossTimes: [
    { bossId: 'blood_lord', clearSeconds: 300 },
    { bossId: 'fallen_archbishop', clearSeconds: 300 },
    { bossId: 'abyss_avatar', clearSeconds: 300 },
    { bossId: 'blood_lord', clearSeconds: 300 },
  ],
  dateKst: '2026-12-21',
}).ok);
check('unknown boss rejected', !planBossRush(fresh, {
  bossTimes: [
    { bossId: 'azgorath', clearSeconds: 300 },
    { bossId: 'fallen_archbishop', clearSeconds: 300 },
    { bossId: 'abyss_avatar', clearSeconds: 300 },
  ],
  dateKst: '2026-12-21',
}).ok);
// 격파 기록이 없으면 러시 거부, 기록이 만들어지지 않는다.
const missingRun = planBossRush(partial.state, runOf(300, 300, 300));
check('missing defeat record rejected', !missingRun.ok);
check('missing error names record',
  missingRun.errors.some((e) => e.includes('boss_defeat:abyss_avatar')));
check('no-record rush rejected', !planBossRush(noRecords, runOf(300, 300, 300)).ok);
eq('records not created by failed plan', partial.state.defeatRecords, [ALL_RECORDS[0]]);

// ---- 시간 검증 --------------------------------------------------------------
for (const bad of [0, 9, 3601, -1, 300.5, 1e250, Number.MAX_VALUE, NaN, Infinity, '300', null]) {
  check(`bad clearSeconds rejected: ${String(bad)}`,
    !planBossRush(fresh, runOf(bad, 300, 300)).ok);
}
check('min seconds ok', planBossRush(fresh, runOf(10, 10, 10)).ok);
check('max seconds ok', planBossRush(fresh, runOf(3600, 3600, 3600)).ok);

// ---- 타 장부 무시 / 보존 ----------------------------------------------------
const withOtherLedger = {
  ...first.nextState,
  ledger: ['paragon:earn:core-01', 'mythic:craft:blade', ...first.nextState.ledger],
};
check('other ledger state valid', validateBossRushState(withOtherLedger).ok);
const otherPlan = planBossRush(withOtherLedger, runOf(300, 300, 300, '2026-12-22'));
check('other ledger plan ok', otherPlan.ok);
eq('other ledger preserved',
  otherPlan.nextState.ledger.slice(0, 2), ['paragon:earn:core-01', 'mythic:craft:blade']);
eq('other ledger does not block daily', kinds(otherPlan), ['daily-completion']);

// ---- 오염 fail-closed -------------------------------------------------------
check('english name rejected',
  !createBossRushState({ name: 'Jihoon', defeatRecords: ALL_RECORDS }).ok);
check('numeric name rejected',
  !createBossRushState({ name: '지훈123', defeatRecords: ALL_RECORDS }).ok);
check('name with space rejected',
  !createBossRushState({ name: '박 지훈', defeatRecords: ALL_RECORDS }).ok);
check('short name rejected',
  !createBossRushState({ name: '훈', defeatRecords: ALL_RECORDS }).ok);
check('duplicate defeat record rejected',
  !createBossRushState({ name: '지훈', defeatRecords: [ALL_RECORDS[0], ALL_RECORDS[0]] }).ok);
check('unknown defeat record rejected',
  !createBossRushState({ name: '지훈', defeatRecords: ['boss_defeat:azgorath'] }).ok);
check('bare boss id record rejected',
  !createBossRushState({ name: '지훈', defeatRecords: ['blood_lord'] }).ok);
check('external receiptId in create rejected',
  !createBossRushState({ name: '지훈', defeatRecords: ALL_RECORDS, receiptId: 'bossrush:first-clear' }).ok);
check('external receiptId in run rejected',
  !planBossRush(fresh, { ...runOf(300, 300, 300), receiptId: 'bossrush:first-clear' }).ok);
check('external receiptId in split rejected', !planBossRush(fresh, {
  bossTimes: [
    { bossId: 'blood_lord', clearSeconds: 300, receiptId: 'x' },
    { bossId: 'fallen_archbishop', clearSeconds: 300 },
    { bossId: 'abyss_avatar', clearSeconds: 300 },
  ],
  dateKst: '2026-12-21',
}).ok);
check('missing key rejected', !validateBossRushState({ name: '지훈' }).ok);
check('extra key rejected', !validateBossRushState({ ...fresh, gold: 999 }).ok);
check('null state rejected', !validateBossRushState(null).ok);
check('array state rejected', !validateBossRushState([]).ok);
check('best grade mismatch rejected',
  !validateBossRushState({ ...first.nextState, bestGrade: 'D' }).ok);
check('best without first-clear rejected',
  !validateBossRushState({ ...first.nextState, ledger: [] }).ok);
check('best without defeat record rejected',
  !validateBossRushState({ ...first.nextState, defeatRecords: [ALL_RECORDS[0]] }).ok);
check('rushCount without best rejected',
  !validateBossRushState({ ...fresh, rushCount: 1 }).ok);
check('duplicate ledger rejected',
  !validateBossRushState({ ...first.nextState, ledger: [...first.nextState.ledger, 'bossrush:first-clear'] }).ok);
check('unknown bossrush receipt rejected',
  !validateBossRushState({ ...first.nextState, ledger: [...first.nextState.ledger, 'bossrush:free-gold'] }).ok);
check('bad receipt date rejected',
  !validateBossRushState({ ...first.nextState, ledger: [...first.nextState.ledger, 'bossrush:record-break:2026-02-29'] }).ok);
check('bad receipt week rejected',
  !validateBossRushState({ ...first.nextState, ledger: [...first.nextState.ledger, 'bossrush:weekly-grade:2026-W54'] }).ok);
check('nonexistent W53 rejected (2027 has 52 weeks)',
  !validateBossRushState({ ...first.nextState, ledger: [...first.nextState.ledger, 'bossrush:weekly-grade:2027-W53'] }).ok);
check('malformed ledger entry rejected',
  !validateBossRushState({ ...first.nextState, ledger: [...first.nextState.ledger, 'bad entry!'] }).ok);
check('huge best rejected',
  !validateBossRushState({ ...first.nextState, bestTotalSeconds: 1e250 }).ok);
check('MAX_VALUE rushCount rejected',
  !validateBossRushState({ ...first.nextState, rushCount: Number.MAX_VALUE }).ok);

// getter 미실행 (열거/비열거 모두)
let getterRan = false;
const getterState = { ...fresh };
Object.defineProperty(getterState, 'name', {
  enumerable: true,
  get() { getterRan = true; return '지훈'; },
});
check('getter state rejected', !validateBossRushState(getterState).ok);
check('getter not executed', getterRan === false);
const hiddenGetter = { ...fresh };
Object.defineProperty(hiddenGetter, 'secret', {
  enumerable: false,
  get() { getterRan = true; return 1; },
});
check('non-enumerable extra rejected', !validateBossRushState(hiddenGetter).ok);
check('hidden getter not executed', getterRan === false);
const hiddenName = { ...fresh };
Object.defineProperty(hiddenName, 'name', { enumerable: false, value: '지훈' });
check('non-enumerable required rejected', !validateBossRushState(hiddenName).ok);
const symbolState = { ...fresh, [Symbol('x')]: 1 };
check('symbol key rejected', !validateBossRushState(symbolState).ok);
const protoState = JSON.parse(
  `${JSON.stringify(fresh).slice(0, -1)},"__proto__":{"polluted":true}}`,
);
check('__proto__ key rejected', !validateBossRushState(protoState).ok);
check('no prototype pollution', ({}).polluted === undefined);
const ctorState = { ...fresh, constructor: 'x' };
check('constructor key rejected', !validateBossRushState(ctorState).ok);
const getterRun = runOf(300, 300, 300);
Object.defineProperty(getterRun.bossTimes[0], 'clearSeconds', {
  enumerable: true,
  get() { getterRan = true; return 300; },
});
check('getter split rejected', !planBossRush(fresh, getterRun).ok);
check('split getter not executed', getterRan === false);

// sparse 배열
const sparseTimes = runOf(300, 300, 300);
delete sparseTimes.bossTimes[1];
check('sparse bossTimes rejected', !planBossRush(fresh, sparseTimes).ok);
const sparseRecords = [ALL_RECORDS[0], , ALL_RECORDS[2]]; // eslint-disable-line no-sparse-arrays
check('sparse defeatRecords rejected',
  !createBossRushState({ name: '지훈', defeatRecords: sparseRecords }).ok);
const sparseLedger = [...first.nextState.ledger];
sparseLedger.length = 5;
check('sparse ledger rejected',
  !validateBossRushState({ ...first.nextState, ledger: sparseLedger }).ok);
const arrayExtra = runOf(300, 300, 300);
arrayExtra.bossTimes.extra = 1;
check('array extra key rejected', !planBossRush(fresh, arrayExtra).ok);

// 장부 1000 상한 선검사
const fullLedger = Array.from({ length: 1000 }, (_, i) => `other:entry:${i}`);
const fullState = { ...first.nextState, ledger: ['bossrush:first-clear', ...fullLedger.slice(1)] };
check('ledger 1000 valid', validateBossRushState(fullState).ok);
check('ledger full plan rejected', !planBossRush(fullState, runOf(300, 300, 300, '2026-12-22')).ok);
const overLedger = [...fullLedger, 'other:entry:1000'];
check('ledger 1001 rejected',
  !validateBossRushState({ ...first.nextState, ledger: overLedger }).ok);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
console.log('ALL PASS');
