// test_endgame_rift_100f_v49.js — MMM4 심연의 균열 100층 모듈 QA
// 실행: node medieval-guild/qa/test_endgame_rift_100f_v49.js
import {
  VERIFICATION_LEVELS,
  RIFT,
  validateName,
  validateFloor,
  getFloor,
  listFloors,
  listBands,
  getTimeAttack,
  gradeClear,
  isoWeeksInYear,
  validateWeekKey,
  weekKeyFromEpochMs,
  listAffixes,
  validateAffix,
  getWeeklyAffixes,
  validateClearedFloors,
  planEntry,
  receiptIdFor,
  planClear,
} from '../src/rpg/endgame_rift_100f_v49.js';

let passed = 0;
let failed = 0;
function check(name, cond) {
  if (cond) {
    passed += 1;
  } else {
    failed += 1;
    console.error('FAIL:', name);
  }
}
function eq(name, a, b) {
  check(name + ` (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`, a === b);
}

// ── 층 스케일링 ────────────────────────────────────────────────────────────
const floors = listFloors();
eq('listFloors length', floors.length, 100);
check('all floors ok', floors.every((f) => f.ok));
let monotonic = true;
let capsOk = true;
let safeOk = true;
for (let i = 0; i < floors.length; i += 1) {
  const f = floors[i];
  if (f.monsterHp > RIFT.HP_CAP || f.monsterDamage > RIFT.DMG_CAP || f.baseRewardGold > RIFT.REWARD_CAP) capsOk = false;
  if (!Number.isSafeInteger(f.monsterHp) || !Number.isSafeInteger(f.monsterDamage) || !Number.isSafeInteger(f.baseRewardGold)) safeOk = false;
  if (i > 0) {
    const p = floors[i - 1];
    if (!(f.monsterHp > p.monsterHp && f.monsterDamage >= p.monsterDamage && f.baseRewardGold > p.baseRewardGold)) monotonic = false;
  }
}
check('scaling strictly monotonic hp/reward, non-decreasing dmg', monotonic);
check('scaling caps respected', capsOk);
check('scaling safe integers', safeOk);
eq('floor1 hp', getFloor(1).monsterHp, 120);
eq('floor1 dmg', getFloor(1).monsterDamage, 8);
eq('floor1 reward', getFloor(1).baseRewardGold, 50);
check('floor100 hp under cap', getFloor(100).monsterHp < RIFT.HP_CAP);
eq('floor10 boss', getFloor(10).isBossFloor, true);
eq('floor11 not boss', getFloor(11).isBossFloor, false);
eq('floor100 band', getFloor(100).band, 10);
eq('floor1 band name korean', validateName(getFloor(1).bandName).ok, true);
const bands = listBands();
eq('bands length', bands.length, 10);
check('bands tile 1..100', bands.every((b, i) => b.floorMin === i * 10 + 1 && b.floorMax === i * 10 + 10));
check('bands names korean', bands.every((b) => validateName(b.name).ok));

// 층 범위 오염
for (const bad of [0, 101, -1, 1.5, NaN, Infinity, 1e250, Number.MAX_VALUE, '1', null, undefined, {}, []]) {
  eq('validateFloor rejects ' + String(bad), validateFloor(bad).ok, false);
  eq('getFloor rejects ' + String(bad), getFloor(bad).ok, false);
}

// ── 이름 검증: 숫자/영어 거부 ──────────────────────────────────────────────
eq('korean name ok', validateName('불타는 심연').ok, true);
for (const bad of ['123', 'Fire', '불타는123', 'fire 심연', '', ' 심연', '심연 ', '심연  균열', 123, null]) {
  eq('validateName rejects ' + JSON.stringify(bad), validateName(bad).ok, false);
}

// ── 타임어택 ───────────────────────────────────────────────────────────────
eq('time floor1', getTimeAttack(1).timeLimitSec, 182);
eq('time floor100 capped', getTimeAttack(100).timeLimitSec, 380);
check('time limit non-decreasing', floors.every((f, i) => i === 0 || f.timeLimitSec >= floors[i - 1].timeLimitSec));
// floor 50: limit = 280. S≤112, A≤182, B≤238, C≤280
eq('grade S boundary', gradeClear(50, 112).grade, 'S');
eq('grade A boundary', gradeClear(50, 113).grade, 'A');
eq('grade A max', gradeClear(50, 182).grade, 'A');
eq('grade B boundary', gradeClear(50, 183).grade, 'B');
eq('grade B max', gradeClear(50, 238).grade, 'B');
eq('grade C boundary', gradeClear(50, 239).grade, 'C');
eq('grade C max', gradeClear(50, 280).grade, 'C');
eq('grade over limit not cleared', gradeClear(50, 281).cleared, false);
eq('grade over limit null', gradeClear(50, 281).grade, null);
eq('grade 0 sec S', gradeClear(50, 0).grade, 'S');
for (const bad of [-1, 1.5, NaN, 1e250, Number.MAX_VALUE, '10', null]) {
  eq('gradeClear rejects elapsed ' + String(bad), gradeClear(50, bad).ok, false);
}

// ── ISO 주차 ───────────────────────────────────────────────────────────────
eq('2025 weeks 52', isoWeeksInYear(2025).weeks, 52);
eq('2026 weeks 53', isoWeeksInYear(2026).weeks, 53);
eq('2020 weeks 53', isoWeeksInYear(2020).weeks, 53);
eq('2025-W53 rejected (nonexistent)', validateWeekKey('2025-W53').ok, false);
eq('2026-W53 ok', validateWeekKey('2026-W53').ok, true);
eq('2025-W52 ok', validateWeekKey('2025-W52').ok, true);
for (const bad of ['2025-W00', '2025-W54', '2025-53', '2025-W5', '25-W05', '2025-w05', 'abcd-W01', '', 202505, null, '1999-W01', '2101-W01', '2025-W01 ']) {
  eq('validateWeekKey rejects ' + JSON.stringify(bad), validateWeekKey(bad).ok, false);
}
// KST 경계: 2025-12-28T15:00:00Z = KST 2025-12-29 00:00 (월) → 2026-W01
eq('KST monday boundary', weekKeyFromEpochMs(Date.UTC(2025, 11, 28, 15, 0, 0)).weekKey, '2026-W01');
// 1초 전 KST 2025-12-28 23:59:59 (일) → 2025-W52
eq('KST sunday before', weekKeyFromEpochMs(Date.UTC(2025, 11, 28, 14, 59, 59)).weekKey, '2025-W52');
// 2026-01-01 KST 목요일 → 2026-W01
eq('2026 new year', weekKeyFromEpochMs(Date.UTC(2025, 11, 31, 15, 0, 0)).weekKey, '2026-W01');
// 2023-01-01 KST 일요일 → 2022-W52
eq('2023 new year belongs 2022-W52', weekKeyFromEpochMs(Date.UTC(2022, 11, 31, 15, 0, 0)).weekKey, '2022-W52');
for (const bad of [1e250, Number.MAX_VALUE, NaN, 1.5, -1, '0', null]) {
  eq('weekKeyFromEpochMs rejects ' + String(bad), weekKeyFromEpochMs(bad).ok, false);
}
// 1년치 매일 키가 유효한 주차인지
let weekSweepOk = true;
for (let d = 0; d < 370; d += 1) {
  const r = weekKeyFromEpochMs(Date.UTC(2025, 0, 1) + d * 86400000);
  if (!r.ok || !validateWeekKey(r.weekKey).ok) weekSweepOk = false;
}
check('week key sweep 370 days valid', weekSweepOk);

// ── 주간 어픽스 ────────────────────────────────────────────────────────────
const pool = listAffixes();
eq('affix pool size', pool.length, 12);
check('affix pool all valid', pool.every((a) => validateAffix(a).ok));
check('affix names korean', pool.every((a) => validateName(a.name).ok));
eq('affix ids unique', new Set(pool.map((a) => a.id)).size, pool.length);

const w1 = getWeeklyAffixes('2026-W01');
eq('weekly affix ok', w1.ok, true);
eq('weekly affix count 3', w1.affixes.length, 3);
eq('weekly affix distinct', new Set(w1.affixes.map((a) => a.id)).size, 3);
const w1again = getWeeklyAffixes('2026-W01');
eq('weekly affix deterministic', JSON.stringify(w1again.affixes), JSON.stringify(w1.affixes));
// 주차가 바뀌면 조합이 달라지는 경우가 존재
const combos = new Set();
for (let w = 1; w <= 52; w += 1) {
  const key = '2026-W' + String(w).padStart(2, '0');
  const r = getWeeklyAffixes(key);
  if (!r.ok) check('weekly ' + key + ' ok', false);
  combos.add(r.affixes.map((a) => a.id).join(','));
}
check('weekly combos vary across weeks', combos.size > 20);
eq('weekly rejects nonexistent week', getWeeklyAffixes('2025-W53').ok, false);
// totals 합산 일치
check('weekly totals match', ['hpPct', 'dmgPct', 'rewardPct', 'timePct'].every(
  (k) => w1.totals[k] === w1.affixes.reduce((s, a) => s + a[k], 0),
));

// 어픽스 검증 오염
eq('affix english name rejected', validateAffix({ id: 'fire', name: 'Fire', hpPct: 1, dmgPct: 1, rewardPct: 1, timePct: 0 }).ok, false);
eq('affix numeric name rejected', validateAffix({ id: 'fire', name: '123', hpPct: 1, dmgPct: 1, rewardPct: 1, timePct: 0 }).ok, false);
eq('affix huge pct rejected', validateAffix({ id: 'fire', name: '불꽃', hpPct: 1e250, dmgPct: 1, rewardPct: 1, timePct: 0 }).ok, false);
eq('affix missing key rejected', validateAffix({ id: 'fire', name: '불꽃', hpPct: 1, dmgPct: 1, rewardPct: 1 }).ok, false);
eq('affix extra key rejected', validateAffix({ id: 'fire', name: '불꽃', hpPct: 1, dmgPct: 1, rewardPct: 1, timePct: 0, extra: 1 }).ok, false);

// ── 접두사 클리어 ──────────────────────────────────────────────────────────
eq('prefix empty ok', validateClearedFloors([]).highestCleared, 0);
eq('prefix [1,2,3] ok', validateClearedFloors([1, 2, 3]).nextFloor, 4);
eq('prefix full ok', validateClearedFloors(Array.from({ length: 100 }, (_, i) => i + 1)).highestCleared, 100);
for (const bad of [[2], [1, 3], [1, 1], [1, 2, 2], [3, 2, 1], [0], [101], [1, '2'], [1, 2.5], [1, 1e250], 'x', null, 3]) {
  eq('prefix rejects ' + JSON.stringify(bad), validateClearedFloors(bad).ok, false);
}
const sparse = [1, , 3]; // eslint-disable-line no-sparse-arrays
eq('prefix sparse rejected', validateClearedFloors(sparse).ok, false);
const withExtra = [1, 2];
withExtra.extra = 3;
eq('prefix extra prop rejected', validateClearedFloors(withExtra).ok, false);

// ── 진입 계획 ──────────────────────────────────────────────────────────────
const entry1 = planEntry({ floor: 1, clearedFloors: [], weekKey: '2026-W01' });
eq('entry floor1 ok', entry1.ok, true);
eq('entry floor1 not replay', entry1.isReplay, false);
check('entry affixes applied safe int', Number.isSafeInteger(entry1.monsterHp) && entry1.monsterHp >= 1);
eq('entry locked floor rejected', planEntry({ floor: 3, clearedFloors: [1], weekKey: '2026-W01' }).ok, false);
eq('entry replay ok', planEntry({ floor: 1, clearedFloors: [1, 2], weekKey: '2026-W01' }).isReplay, true);
eq('entry next ok', planEntry({ floor: 3, clearedFloors: [1, 2], weekKey: '2026-W01' }).ok, true);
eq('entry bad week rejected', planEntry({ floor: 1, clearedFloors: [], weekKey: '2025-W53' }).ok, false);
eq('entry missing key rejected', planEntry({ floor: 1, clearedFloors: [] }).ok, false);
eq('entry extra key rejected', planEntry({ floor: 1, clearedFloors: [], weekKey: '2026-W01', receiptId: 'x' }).ok, false);
// 어픽스 보정 후에도 층간 단조(같은 주차)
let entryMonotonic = true;
let prev = null;
const fullPrefix = [];
for (let f = 1; f <= 100; f += 1) {
  const e = planEntry({ floor: f, clearedFloors: [...fullPrefix], weekKey: '2026-W01' });
  if (!e.ok) { entryMonotonic = false; break; }
  if (prev && !(e.monsterHp >= prev.monsterHp && e.rewardGold >= prev.rewardGold)) entryMonotonic = false;
  prev = e;
  fullPrefix.push(f);
}
check('entry adjusted scaling monotonic same week', entryMonotonic);

// ── 클리어 계획 ────────────────────────────────────────────────────────────
const baseInput = () => ({
  floor: 1,
  clearedFloors: [],
  weekKey: '2026-W01',
  clearRecord: { floor: 1, weekKey: '2026-W01', elapsedSec: 10 },
  ledger: [],
});
const clear1 = planClear(baseInput());
eq('clear ok', clear1.ok, true);
eq('clear grade S', clear1.grade, 'S');
check('clear reward positive', clear1.rewardGold > 0);
eq('clear receipt id fixed', clear1.receipt.receiptId, 'rift100f:floor:1:week:2026-W01');
eq('receiptIdFor matches', receiptIdFor(1, '2026-W01').receiptId, clear1.receipt.receiptId);
eq('clear next prefix', JSON.stringify(clear1.nextClearedFloors), '[1]');

// 멱등: 영수증이 장부에 있으면 보상 0
const dupInput = baseInput();
dupInput.ledger = [clear1.receipt];
const dup = planClear(dupInput);
eq('duplicate ok', dup.ok, true);
eq('duplicate reward 0', dup.rewardGold, 0);
eq('duplicate alreadyClaimed', dup.alreadyClaimed, true);
eq('duplicate no new receipt', dup.receipt, null);

// 재클리어(이미 접두사에 포함) 보상 0
const replayInput = baseInput();
replayInput.clearedFloors = [1];
const replay = planClear(replayInput);
eq('replay reward 0', replay.rewardGold, 0);
eq('replay alreadyCleared', replay.alreadyCleared, true);

// 타 장부 무시
const otherInput = baseInput();
otherInput.ledger = [
  { receiptId: 'shop:order:1', amount: 999 },
  { receiptId: 'guild:quest:7' },
];
const other = planClear(otherInput);
eq('other ledger ignored ok', other.ok, true);
check('other ledger reward still paid', other.rewardGold > 0);

// 외부 receiptId 주입 거부 (최상위/기록 내부)
const ext1 = baseInput();
ext1.receiptId = 'rift100f:floor:1:week:2026-W01';
eq('external receiptId top rejected', planClear(ext1).ok, false);
const ext2 = baseInput();
ext2.clearRecord = { floor: 1, weekKey: '2026-W01', elapsedSec: 10, receiptId: 'x' };
eq('external receiptId in record rejected', planClear(ext2).ok, false);

// 실제 기록 요구: 없음/불일치/시간초과 거부
const noRecord = baseInput();
delete noRecord.clearRecord;
eq('missing clear record rejected', planClear(noRecord).ok, false);
const nullRecord = baseInput();
nullRecord.clearRecord = null;
eq('null clear record rejected', planClear(nullRecord).ok, false);
const wrongFloor = baseInput();
wrongFloor.clearRecord = { floor: 2, weekKey: '2026-W01', elapsedSec: 10 };
eq('record floor mismatch rejected', planClear(wrongFloor).ok, false);
const wrongWeek = baseInput();
wrongWeek.clearRecord = { floor: 1, weekKey: '2026-W02', elapsedSec: 10 };
eq('record week mismatch rejected', planClear(wrongWeek).ok, false);
const overTime = baseInput();
overTime.clearRecord = { floor: 1, weekKey: '2026-W01', elapsedSec: 86400 };
eq('record over time limit rejected', planClear(overTime).ok, false);

// 잠긴 층 클리어 거부
const locked = baseInput();
locked.floor = 5;
locked.clearRecord = { floor: 5, weekKey: '2026-W01', elapsedSec: 10 };
eq('locked floor clear rejected', planClear(locked).ok, false);

// 장부 1000 선검사: 1001개는 내용과 무관하게 거부, 1000개는 허용
const bigLedger = baseInput();
bigLedger.ledger = Array.from({ length: 1001 }, (_, i) => ({ receiptId: 'other:' + i }));
eq('ledger 1001 rejected', planClear(bigLedger).ok, false);
const maxLedger = baseInput();
maxLedger.ledger = Array.from({ length: 1000 }, (_, i) => ({ receiptId: 'other:' + i }));
eq('ledger 1000 ok', planClear(maxLedger).ok, true);

// 변조 영수증: 우리 접두사인데 층/주차와 ID 불일치
const tampered = baseInput();
tampered.ledger = [{ receiptId: 'rift100f:floor:1:week:2026-W01', floor: 2, weekKey: '2026-W01' }];
eq('tampered receipt rejected', planClear(tampered).ok, false);
const malformedOurs = baseInput();
malformedOurs.ledger = [{ receiptId: 'rift100f:floor:1:week:2026-W01' }];
eq('malformed our receipt rejected', planClear(malformedOurs).ok, false);
const badLedgerEntry = baseInput();
badLedgerEntry.ledger = [null];
eq('null ledger entry rejected', planClear(badLedgerEntry).ok, false);
const sparseLedger = baseInput();
sparseLedger.ledger = [{ receiptId: 'other:1' }, , { receiptId: 'other:2' }]; // eslint-disable-line no-sparse-arrays
eq('sparse ledger rejected', planClear(sparseLedger).ok, false);

// ── 오염 입력: getter 미실행 ───────────────────────────────────────────────
let getterCalls = 0;
const evilEntry = { floor: 1, clearedFloors: [], weekKey: '2026-W01' };
Object.defineProperty(evilEntry, 'floor', {
  enumerable: true,
  get() { getterCalls += 1; return 1; },
});
eq('getter input rejected', planEntry(evilEntry).ok, false);
eq('getter not executed', getterCalls, 0);

const evilHidden = { floor: 1, clearedFloors: [], weekKey: '2026-W01' };
Object.defineProperty(evilHidden, 'secret', {
  enumerable: false,
  get() { getterCalls += 1; return 1; },
});
eq('non-enumerable getter extra rejected', planEntry(evilHidden).ok, false);
eq('non-enumerable getter not executed', getterCalls, 0);

const hiddenRequired = { clearedFloors: [], weekKey: '2026-W01' };
Object.defineProperty(hiddenRequired, 'floor', { enumerable: false, value: 1 });
eq('non-enumerable required rejected', planEntry(hiddenRequired).ok, false);

const evilArray = [1, 2];
Object.defineProperty(evilArray, '1', {
  enumerable: true,
  get() { getterCalls += 1; return 2; },
});
eq('array getter element rejected', validateClearedFloors(evilArray).ok, false);
eq('array getter not executed', getterCalls, 0);

const evilLedgerEntry = {};
Object.defineProperty(evilLedgerEntry, 'receiptId', {
  enumerable: true,
  get() { getterCalls += 1; return 'other:1'; },
});
const evilLedger = baseInput();
evilLedger.ledger = [evilLedgerEntry];
eq('ledger getter rejected', planClear(evilLedger).ok, false);
eq('ledger getter not executed', getterCalls, 0);

// constructor/__proto__/symbol 오염
const ctorInput = JSON.parse('{"floor":1,"clearedFloors":[],"weekKey":"2026-W01","constructor":{"x":1}}');
eq('constructor key rejected', planEntry(ctorInput).ok, false);
const protoInput = JSON.parse('{"floor":1,"clearedFloors":[],"weekKey":"2026-W01","__proto__":{"polluted":true}}');
eq('__proto__ key rejected', planEntry(protoInput).ok, false);
eq('prototype not polluted', {}.polluted, undefined);
const symbolInput = { floor: 1, clearedFloors: [], weekKey: '2026-W01' };
symbolInput[Symbol('s')] = 1;
eq('symbol key rejected', planEntry(symbolInput).ok, false);
class FakeInput { constructor() { this.floor = 1; this.clearedFloors = []; this.weekKey = '2026-W01'; } }
eq('class instance rejected', planEntry(new FakeInput()).ok, false);
eq('array as input rejected', planEntry([1, [], '2026-W01']).ok, false);
eq('null input rejected', planEntry(null).ok, false);
eq('planClear null rejected', planClear(null).ok, false);

// 중복/누락 키 (JSON 파싱 중복은 마지막 값 — 형태 자체는 정상이라 허용,
// 누락은 거부로 확인)
const missing = baseInput();
delete missing.ledger;
eq('missing ledger rejected', planClear(missing).ok, false);
const dupCleared = baseInput();
dupCleared.clearedFloors = [1, 1];
dupCleared.floor = 2;
dupCleared.clearRecord = { floor: 2, weekKey: '2026-W01', elapsedSec: 10 };
eq('duplicate cleared floors rejected', planClear(dupCleared).ok, false);

// 거대한 숫자 오염
for (const bad of [1e250, Number.MAX_VALUE]) {
  const inp = baseInput();
  inp.clearRecord = { floor: 1, weekKey: '2026-W01', elapsedSec: bad };
  eq('huge elapsed rejected ' + String(bad), planClear(inp).ok, false);
  const inp2 = baseInput();
  inp2.floor = bad;
  eq('huge floor rejected ' + String(bad), planClear(inp2).ok, false);
}

// ── 결정론/동결 ────────────────────────────────────────────────────────────
eq('planClear deterministic', JSON.stringify(planClear(baseInput())), JSON.stringify(clear1));
check('outputs frozen', Object.isFrozen(clear1) && Object.isFrozen(entry1) && Object.isFrozen(floors));
check('VERIFICATION_LEVELS present', typeof VERIFICATION_LEVELS.MODULE_QA === 'string'
  && VERIFICATION_LEVELS.MAIN_INTEGRATION === 'not-integrated');

console.log(`endgame_rift_100f_v49 QA: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
