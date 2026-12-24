// endgame_boss_rush_v49.js — MMM7
// 1~3막 보스 연속 러시 모드·기록 경신 보상 순수 로직.
//
// - 순수 ES module: DOM 없음, Math.random 없음, import 없음, 결정론.
//   시계도 읽지 않는다. 일일/주간 판정용 날짜는 호출자가 KST 달력 날짜
//   (YYYY-MM-DD)로 공급하고, 이 모듈은 달력 유효성과 ISO 주차를 검증한다.
// - 본편(index.html/dungeon3d.js/town_v45.js)에 연결하지 않은 독립 모듈이다.
// - 모든 숫자는 가설이다(밸런스 미확정). 닷 검수 전 머지 금지, 통합은 별도 작업.
// - 정본 보스: 1막 blood_lord(아즈고라스), 2막 fallen_archbishop,
//   3막 abyss_avatar(말라코르). 격파 기록은 boss_defeat:<id> 형식이다.
// - 러시는 1→2→3막 순서를 강제하고, 각 보스의 실제 격파 기록이 이미
//   있어야 한다. 이 모듈은 격파 기록을 만들지 않는다(없는 기록을
//   러시 완료로 채워 주지 않는다).
// - 기록 경신 보상은 이전 최고기록보다 빠를 때만 준다. 동점/느림은
//   경신 보상이 없고, 일일 완주 보상(하루 1회)만 받을 수 있다.
// - 영수증(receiptId)은 내부에서만 고정 파생한다. 외부 receiptId 입력은
//   거부한다. 같은 영수증이 장부에 있으면 보상을 다시 주지 않는다.
// - 타 시스템 장부 항목(bossrush: 접두사가 아닌 항목)은 무시하고 보존한다.
// - 오염 입력은 fail-closed: descriptor 전용 읽기(getter 미실행, 비열거 포함),
//   sparse 배열, constructor/__proto__ 키, symbol/추가/누락 키,
//   1e250/Number.MAX_VALUE/소수/음수 등을 전부 거부한다.
// - 장부(ledger)는 최대 1000건까지만 허용하며, 길이·안전정수를 먼저 검사한다.

export const VERIFICATION_LEVELS = Object.freeze([
  'module-qa-only',
  'not-integrated',
  'balance-hypothesis',
  'real-device-unverified',
]);

// ---- 숫자 가설 상수 -------------------------------------------------------
export const BOSS_RUSH_CONSTANTS = Object.freeze({
  bossCount: 3,
  minBossSeconds: 10, // 보스 1마리 최소 클리어 시간(초, 가설)
  maxBossSeconds: 3600, // 보스 1마리 최대 클리어 시간(초, 가설)
  maxTotalSeconds: 10800,
  maxRushCount: 100000,
  maxLedgerEntries: 1000,
  maxDefeatRecords: 64,
  firstClearGold: 5000, // 최초 완주 보상(골드, 가설)
  recordBreakBaseGold: 3000, // 기록 경신 기본 보상(골드, 가설)
  recordBreakGoldPerSecond: 10, // 단축 1초당 추가(골드, 가설)
  recordBreakGoldCap: 10000, // 기록 경신 보상 상한(골드, 가설)
  dailyCompletionGold: 500, // 일일 완주 보상(골드, 가설, 하루 1회)
  weeklyGradeGold: 2000, // 주간 S/A 등급 보상(골드, 가설, ISO 주 1회)
  minYear: 2020,
  maxYear: 2100,
});

// 등급 경계(총 시간 초, 가설). 경계값 이하이면 해당 등급이다.
export const BOSS_RUSH_GRADES = Object.freeze([
  Object.freeze({ grade: 'S', maxTotalSeconds: 900 }),
  Object.freeze({ grade: 'A', maxTotalSeconds: 1200 }),
  Object.freeze({ grade: 'B', maxTotalSeconds: 1800 }),
  Object.freeze({ grade: 'C', maxTotalSeconds: 2700 }),
  Object.freeze({ grade: 'D', maxTotalSeconds: BOSS_RUSH_CONSTANTS.maxTotalSeconds }),
]);

export const BOSS_RUSH_BOSSES = Object.freeze([
  Object.freeze({
    order: 1,
    act: 1,
    bossId: 'blood_lord',
    name: '아즈고라스',
    defeatRecord: 'boss_defeat:blood_lord',
  }),
  Object.freeze({
    order: 2,
    act: 2,
    bossId: 'fallen_archbishop',
    name: '타락한 대주교',
    defeatRecord: 'boss_defeat:fallen_archbishop',
  }),
  Object.freeze({
    order: 3,
    act: 3,
    bossId: 'abyss_avatar',
    name: '말라코르',
    defeatRecord: 'boss_defeat:abyss_avatar',
  }),
]);

const BOSS_BY_ID = new Map(BOSS_RUSH_BOSSES.map((b) => [b.bossId, b]));
const DEFEAT_RECORDS = new Set(BOSS_RUSH_BOSSES.map((b) => b.defeatRecord));

// ---- 오염 fail-closed 읽기 헬퍼 --------------------------------------------
// 값은 오직 own property descriptor로만 읽는다. getter/setter가 있으면
// 실행하지 않고 거부한다. 비열거 속성도 키로 세어 추가/누락을 판정한다.

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function readExactObject(value, allowedKeys, label) {
  const errors = [];
  if (!isPlainObject(value)) return { ok: false, errors: [`${label}:not-plain-object`] };
  const ownKeys = Reflect.ownKeys(value);
  const allowed = new Set(allowedKeys);
  const values = new Map();
  for (const key of ownKeys) {
    if (typeof key === 'symbol') { errors.push(`${label}:symbol-key`); continue; }
    if (key === 'constructor' || key === '__proto__' || key === 'prototype') {
      errors.push(`${label}:forbidden-key:${key}`);
      continue;
    }
    if (!allowed.has(key)) { errors.push(`${label}:extra-key:${key}`); continue; }
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc || !('value' in desc)) { errors.push(`${label}:accessor:${key}`); continue; }
    if (!desc.enumerable) { errors.push(`${label}:non-enumerable:${key}`); continue; }
    values.set(key, desc.value);
  }
  for (const key of allowedKeys) {
    if (!values.has(key) && !errors.some((e) => e.endsWith(`:${key}`))) {
      errors.push(`${label}:missing-key:${key}`);
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true, values };
}

// dense 배열만 허용: sparse, accessor, 비열거, 추가 키 전부 거부.
// maxLength 선검사: 길이가 상한을 넘으면 원소를 읽기 전에 거부한다.
function readDenseArray(value, maxLength, label) {
  if (!Array.isArray(value)) return { ok: false, errors: [`${label}:not-array`] };
  const lengthDesc = Object.getOwnPropertyDescriptor(value, 'length');
  if (!lengthDesc || !('value' in lengthDesc)) return { ok: false, errors: [`${label}:bad-length`] };
  const length = lengthDesc.value;
  if (!Number.isSafeInteger(length) || length < 0) return { ok: false, errors: [`${label}:bad-length`] };
  if (length > maxLength) return { ok: false, errors: [`${label}:too-long`] };
  const errors = [];
  const items = new Array(length);
  for (const key of Reflect.ownKeys(value)) {
    if (key === 'length') continue;
    if (typeof key === 'symbol') { errors.push(`${label}:symbol-key`); continue; }
    if (key === 'constructor' || key === '__proto__' || key === 'prototype') {
      errors.push(`${label}:forbidden-key:${key}`);
      continue;
    }
    const index = Number(key);
    if (!Number.isSafeInteger(index) || index < 0 || index >= length || String(index) !== key) {
      errors.push(`${label}:extra-key:${key}`);
      continue;
    }
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc || !('value' in desc)) { errors.push(`${label}:accessor:${key}`); continue; }
    if (!desc.enumerable) { errors.push(`${label}:non-enumerable:${key}`); continue; }
    items[index] = desc.value;
  }
  for (let i = 0; i < length; i += 1) {
    if (!(i in items)) errors.push(`${label}:sparse:${i}`);
  }
  return errors.length ? { ok: false, errors } : { ok: true, items };
}

function isSafeNonNegativeInt(value) {
  return typeof value === 'number' && Number.isSafeInteger(value)
    && value >= 0 && !Object.is(value, -0);
}

// 이름은 한글만 허용(숫자/영어/공백/기호 거부), 2~12자.
const NAME_PATTERN = /^[가-힣]{2,12}$/u;
// 장부 항목 공통 형식. bossrush: 항목은 아래 고정 영수증 형식까지 검증하고,
// 그 외(타 장부)는 이 형식만 통과하면 무시·보존한다.
const LEDGER_ENTRY_PATTERN = /^[a-z0-9][a-zA-Z0-9:_>-]{0,119}$/;
const RECEIPT_PATTERNS = Object.freeze({
  firstClear: /^bossrush:first-clear$/,
  recordBreak: /^bossrush:record-break:(\d{4}-\d{2}-\d{2})$/,
  dailyCompletion: /^bossrush:daily-completion:(\d{4}-\d{2}-\d{2})$/,
  weeklyGrade: /^bossrush:weekly-grade:(\d{4})-W(\d{2})$/,
});

function fail(errors) {
  return Object.freeze({ ok: false, errors: Object.freeze([...errors]) });
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

// ---- 달력(KST 날짜 입력) / ISO 주차 ---------------------------------------
// Date를 쓰지 않는 순수 달력 연산(days-from-civil)으로 결정론을 보장한다.

function isLeapYear(year) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function daysInMonth(year, month) {
  return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30,
    31, 31, 30, 31, 30, 31][month - 1];
}

// 'YYYY-MM-DD'가 실제 달력 날짜인지 검증한다. 성공 시 {year,month,day}.
function parseKstDate(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < BOSS_RUSH_CONSTANTS.minYear || year > BOSS_RUSH_CONSTANTS.maxYear) return null;
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

// 1970-01-01 기준 일수(Howard Hinnant days_from_civil).
function daysFromCivil(year, month, day) {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const mp = month > 2 ? month - 3 : month + 9;
  const doy = Math.floor((153 * mp + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

// ISO 8601 주차 키 'YYYY-Www'. 목요일이 속한 해가 ISO 연도다.
function isoWeekKey(date) {
  const days = daysFromCivil(date.year, date.month, date.day);
  // 1970-01-01은 목요일. ISO 요일: 월=1 .. 일=7.
  const isoWeekday = (((days + 3) % 7) + 7) % 7 + 1;
  const thursday = days + (4 - isoWeekday);
  // thursday가 속한 달력 연도를 구한다(civil_from_days).
  const z = thursday + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524)
    - Math.floor(doe / 146096)) / 365);
  let isoYear = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const month = mp < 10 ? mp + 3 : mp - 9;
  if (month <= 2) isoYear += 1;
  const jan1 = daysFromCivil(isoYear, 1, 1);
  const week = Math.floor((thursday - jan1) / 7) + 1;
  return `${String(isoYear).padStart(4, '0')}-W${String(week).padStart(2, '0')}`;
}

function isValidIsoWeekKey(yearText, weekText) {
  const year = Number(yearText);
  const week = Number(weekText);
  if (year < BOSS_RUSH_CONSTANTS.minYear - 1 || year > BOSS_RUSH_CONSTANTS.maxYear) return false;
  if (week < 1 || week > 53) return false;
  // 해당 ISO 연도에 실제로 존재하는 주차인지: 12월 28일은 항상 마지막 주에 속한다.
  const last = isoWeekKey({ year, month: 12, day: 28 });
  const lastWeek = Number(last.slice(6, 8));
  return week <= lastWeek;
}

// ---- 등급 -------------------------------------------------------------------

function gradeForTotal(totalSeconds) {
  for (const entry of BOSS_RUSH_GRADES) {
    if (totalSeconds <= entry.maxTotalSeconds) return entry.grade;
  }
  return null;
}

export function getBossRushGrade(totalSeconds) {
  if (!isSafeNonNegativeInt(totalSeconds)
    || totalSeconds < BOSS_RUSH_CONSTANTS.bossCount * BOSS_RUSH_CONSTANTS.minBossSeconds
    || totalSeconds > BOSS_RUSH_CONSTANTS.maxTotalSeconds) {
    return fail(['grade:invalid-total-seconds']);
  }
  return Object.freeze({ ok: true, totalSeconds, grade: gradeForTotal(totalSeconds) });
}

// ---- 상태 검증 --------------------------------------------------------------
// state: { name, defeatRecords, bestTotalSeconds, bestGrade, rushCount, ledger }
// - defeatRecords: boss_defeat:<id> 기록들. 정본 3종만 허용, 중복 거부.
// - bestTotalSeconds: 0이면 기록 없음(bestGrade 'none'), 아니면 등급 일치.
// - 최고기록이 있으면 완주 이력이 있어야 한다(rushCount>=1, 최초 완주 영수증,
//   정본 격파 기록 3종 전부). 격파 기록이 없는데 최고기록만 있는 상태는 거부.
// - bossrush: 영수증은 고정 형식 + 날짜/주차 유효성까지 검증한다.
//   타 장부 항목은 형식만 검증하고 무시한다.

function readLedger(value) {
  const read = readDenseArray(value, BOSS_RUSH_CONSTANTS.maxLedgerEntries, 'ledger');
  if (!read.ok) return read;
  const errors = [];
  const seen = new Set();
  for (const entry of read.items) {
    if (typeof entry !== 'string' || !LEDGER_ENTRY_PATTERN.test(entry)) {
      errors.push('state:invalid-ledger-entry');
      continue;
    }
    if (seen.has(entry)) { errors.push('state:duplicate-ledger-entry'); continue; }
    seen.add(entry);
    if (entry.startsWith('bossrush:')) {
      if (RECEIPT_PATTERNS.firstClear.test(entry)) continue;
      const recordBreak = RECEIPT_PATTERNS.recordBreak.exec(entry);
      if (recordBreak) {
        if (!parseKstDate(recordBreak[1])) errors.push('state:invalid-receipt-date');
        continue;
      }
      const daily = RECEIPT_PATTERNS.dailyCompletion.exec(entry);
      if (daily) {
        if (!parseKstDate(daily[1])) errors.push('state:invalid-receipt-date');
        continue;
      }
      const weekly = RECEIPT_PATTERNS.weeklyGrade.exec(entry);
      if (weekly) {
        if (!isValidIsoWeekKey(weekly[1], weekly[2])) errors.push('state:invalid-receipt-week');
        continue;
      }
      errors.push('state:unknown-bossrush-receipt');
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true, items: read.items, seen };
}

export function validateBossRushState(state) {
  const read = readExactObject(
    state,
    ['name', 'defeatRecords', 'bestTotalSeconds', 'bestGrade', 'rushCount', 'ledger'],
    'state',
  );
  if (!read.ok) return fail(read.errors);
  const errors = [];
  const name = read.values.get('name');
  const bestTotalSeconds = read.values.get('bestTotalSeconds');
  const bestGrade = read.values.get('bestGrade');
  const rushCount = read.values.get('rushCount');

  if (typeof name !== 'string' || !NAME_PATTERN.test(name)) errors.push('state:invalid-name');
  if (!isSafeNonNegativeInt(bestTotalSeconds)
    || (bestTotalSeconds !== 0
      && (bestTotalSeconds < BOSS_RUSH_CONSTANTS.bossCount * BOSS_RUSH_CONSTANTS.minBossSeconds
        || bestTotalSeconds > BOSS_RUSH_CONSTANTS.maxTotalSeconds))) {
    errors.push('state:invalid-best-total-seconds');
  }
  if (typeof bestGrade !== 'string'
    || !['none', 'S', 'A', 'B', 'C', 'D'].includes(bestGrade)) {
    errors.push('state:invalid-best-grade');
  }
  if (!isSafeNonNegativeInt(rushCount) || rushCount > BOSS_RUSH_CONSTANTS.maxRushCount) {
    errors.push('state:invalid-rush-count');
  }
  if (errors.length) return fail(errors);

  if (bestTotalSeconds === 0 && bestGrade !== 'none') errors.push('state:best-grade-mismatch');
  if (bestTotalSeconds !== 0 && bestGrade !== gradeForTotal(bestTotalSeconds)) {
    errors.push('state:best-grade-mismatch');
  }

  const recordsRead = readDenseArray(
    read.values.get('defeatRecords'), BOSS_RUSH_CONSTANTS.maxDefeatRecords, 'defeatRecords',
  );
  if (!recordsRead.ok) return fail([...errors, ...recordsRead.errors]);
  const recordSet = new Set();
  for (const record of recordsRead.items) {
    if (typeof record !== 'string' || !DEFEAT_RECORDS.has(record)) {
      errors.push('state:unknown-defeat-record');
      continue;
    }
    if (recordSet.has(record)) { errors.push('state:duplicate-defeat-record'); continue; }
    recordSet.add(record);
  }
  if (errors.length) return fail(errors);

  const ledgerRead = readLedger(read.values.get('ledger'));
  if (!ledgerRead.ok) return fail([...errors, ...ledgerRead.errors]);
  const ledgerSet = ledgerRead.seen;

  // 최고기록/완주 이력 정합성
  const hasFirstClear = ledgerSet.has('bossrush:first-clear');
  if (bestTotalSeconds !== 0) {
    if (rushCount < 1) errors.push('state:best-without-rush');
    if (!hasFirstClear) errors.push('state:best-without-first-clear');
    for (const boss of BOSS_RUSH_BOSSES) {
      if (!recordSet.has(boss.defeatRecord)) {
        errors.push(`state:best-without-defeat-record:${boss.bossId}`);
      }
    }
  } else {
    if (rushCount !== 0) errors.push('state:rush-without-best');
    if (hasFirstClear) errors.push('state:first-clear-without-best');
    for (const entry of ledgerSet) {
      if (entry.startsWith('bossrush:') && entry !== 'bossrush:first-clear') {
        errors.push('state:bossrush-receipt-without-best');
        break;
      }
    }
  }
  if (errors.length) return fail(errors);

  const missingDefeatRecords = BOSS_RUSH_BOSSES
    .filter((boss) => !recordSet.has(boss.defeatRecord))
    .map((boss) => boss.defeatRecord);
  const normalized = deepFreeze({
    name,
    defeatRecords: BOSS_RUSH_BOSSES
      .filter((boss) => recordSet.has(boss.defeatRecord))
      .map((boss) => boss.defeatRecord),
    bestTotalSeconds,
    bestGrade,
    rushCount,
    ledger: [...ledgerRead.items],
  });
  return Object.freeze({
    ok: true,
    state: normalized,
    eligible: missingDefeatRecords.length === 0,
    missingDefeatRecords: Object.freeze(missingDefeatRecords),
  });
}

export function createBossRushState(input) {
  const read = readExactObject(input, ['name', 'defeatRecords'], 'input');
  if (!read.ok) return fail(read.errors);
  return validateBossRushState({
    name: read.values.get('name'),
    defeatRecords: read.values.get('defeatRecords'),
    bestTotalSeconds: 0,
    bestGrade: 'none',
    rushCount: 0,
    ledger: [],
  });
}

// ---- 조회 -------------------------------------------------------------------

export function getBossRushBoss(bossId) {
  if (typeof bossId !== 'string' || !BOSS_BY_ID.has(bossId)) {
    return fail([`boss:unknown:${String(bossId)}`]);
  }
  return Object.freeze({ ok: true, boss: BOSS_BY_ID.get(bossId) });
}

export function listBossRushBosses(filter) {
  let act = null;
  if (filter !== undefined) {
    const read = readExactObject(filter, ['act'], 'filter');
    if (!read.ok) return fail(read.errors);
    act = read.values.get('act');
    if (!isSafeNonNegativeInt(act) || act < 1 || act > 3) return fail(['filter:invalid-act']);
  }
  const bosses = BOSS_RUSH_BOSSES.filter((boss) => act === null || boss.act === act);
  return Object.freeze({ ok: true, bosses: Object.freeze([...bosses]) });
}

export function getBossRushStatus(state) {
  const validated = validateBossRushState(state);
  if (!validated.ok) return validated;
  return Object.freeze({
    ok: true,
    eligible: validated.eligible,
    missingDefeatRecords: validated.missingDefeatRecords,
    bestTotalSeconds: validated.state.bestTotalSeconds,
    bestGrade: validated.state.bestGrade,
    rushCount: validated.state.rushCount,
    bosses: BOSS_RUSH_BOSSES,
  });
}

// ---- 러시 계획 --------------------------------------------------------------
// run: { bossTimes: [{ bossId, clearSeconds } x3], dateKst: 'YYYY-MM-DD' }
// - bossTimes는 정확히 3개, 1→2→3막 순서 강제(중복/누락/역순 거부).
// - 정본 격파 기록 3종이 상태에 있어야 한다. 없으면 거부하고, 어떤 경우에도
//   격파 기록을 새로 만들지 않는다(nextState의 defeatRecords는 입력 그대로).
// - 보상(전부 골드 가설, 고정 영수증):
//   * 최초 완주: bossrush:first-clear, 1회만.
//   * 기록 경신: 이전 최고기록보다 빠를 때만. 동점/느림은 경신 보상 없음.
//     bossrush:record-break:<dateKst>, 하루 1회(같은 날 재경신은 기록만 갱신).
//   * 일일 완주: bossrush:daily-completion:<dateKst>, 하루 1회.
//     최초 완주/경신 보상과 별개로 그날 첫 완주에 준다. 그래서 같은
//     계획을 nextState에 재적용해도 새 보상이 나오지 않는다(멱등).
//   * 주간 등급: S/A 등급이면 bossrush:weekly-grade:<ISO주차>, 주 1회.
// - 장부에 같은 영수증이 이미 있으면 그 보상은 0이다(중복 보상 없음).
//   같은 계획을 nextState에 다시 적용해도 보상은 다시 나오지 않는다.

export function planBossRush(state, run) {
  const validated = validateBossRushState(state);
  if (!validated.ok) return validated;
  const current = validated.state;

  const runRead = readExactObject(run, ['bossTimes', 'dateKst'], 'run');
  if (!runRead.ok) return fail(runRead.errors);
  const dateKst = runRead.values.get('dateKst');
  const parsedDate = parseKstDate(dateKst);
  if (!parsedDate) return fail(['run:invalid-date-kst']);

  const timesRead = readDenseArray(
    runRead.values.get('bossTimes'), BOSS_RUSH_CONSTANTS.bossCount, 'bossTimes',
  );
  if (!timesRead.ok) return fail(timesRead.errors);
  if (timesRead.items.length !== BOSS_RUSH_CONSTANTS.bossCount) {
    return fail(['run:boss-times-length']);
  }

  const errors = [];
  const splits = [];
  for (let i = 0; i < BOSS_RUSH_BOSSES.length; i += 1) {
    const expected = BOSS_RUSH_BOSSES[i];
    const entryRead = readExactObject(timesRead.items[i], ['bossId', 'clearSeconds'], `bossTimes[${i}]`);
    if (!entryRead.ok) { errors.push(...entryRead.errors); continue; }
    const bossId = entryRead.values.get('bossId');
    const clearSeconds = entryRead.values.get('clearSeconds');
    if (typeof bossId !== 'string' || !BOSS_BY_ID.has(bossId)) {
      errors.push(`run:unknown-boss:${String(bossId)}`);
      continue;
    }
    if (bossId !== expected.bossId) {
      errors.push(`run:order-violation:${i}:${bossId}`);
      continue;
    }
    if (!isSafeNonNegativeInt(clearSeconds)
      || clearSeconds < BOSS_RUSH_CONSTANTS.minBossSeconds
      || clearSeconds > BOSS_RUSH_CONSTANTS.maxBossSeconds) {
      errors.push(`run:invalid-clear-seconds:${bossId}`);
      continue;
    }
    splits.push({ bossId, act: expected.act, clearSeconds });
  }
  if (errors.length) return fail(errors);

  // 실제 격파 기록 요구: 없으면 러시 자체를 거부한다(기록 생성 안 함).
  if (!validated.eligible) {
    return fail(validated.missingDefeatRecords.map(
      (record) => `run:missing-defeat-record:${record}`,
    ));
  }
  if (current.rushCount >= BOSS_RUSH_CONSTANTS.maxRushCount) {
    return fail(['run:rush-count-cap']);
  }
  if (current.ledger.length >= BOSS_RUSH_CONSTANTS.maxLedgerEntries) {
    return fail(['run:ledger-full']);
  }

  const totalSeconds = splits.reduce((sum, split) => sum + split.clearSeconds, 0);
  if (!Number.isSafeInteger(totalSeconds) || totalSeconds > BOSS_RUSH_CONSTANTS.maxTotalSeconds) {
    return fail(['run:invalid-total-seconds']);
  }
  const grade = gradeForTotal(totalSeconds);
  const previousBestTotalSeconds = current.bestTotalSeconds;
  const isFirstClear = previousBestTotalSeconds === 0;
  const isRecordBreak = !isFirstClear && totalSeconds < previousBestTotalSeconds;
  const isTie = !isFirstClear && totalSeconds === previousBestTotalSeconds;
  const isSlower = !isFirstClear && totalSeconds > previousBestTotalSeconds;
  const improvementSeconds = isRecordBreak ? previousBestTotalSeconds - totalSeconds : 0;
  const newBestTotalSeconds = isFirstClear || isRecordBreak
    ? totalSeconds : previousBestTotalSeconds;
  const weekKey = isoWeekKey(parsedDate);
  const ledgerSet = new Set(current.ledger);

  const rewards = [];
  const withheld = [];
  const addReward = (kind, gold, receiptId) => {
    if (ledgerSet.has(receiptId)) {
      withheld.push({ kind, receiptId, reason: 'already-claimed' });
      return false;
    }
    if (!Number.isSafeInteger(gold) || gold <= 0) {
      withheld.push({ kind, receiptId, reason: 'invalid-amount' });
      return false;
    }
    rewards.push({ kind, gold, receiptId });
    ledgerSet.add(receiptId);
    return true;
  };

  if (isFirstClear) {
    addReward('first-clear', BOSS_RUSH_CONSTANTS.firstClearGold, 'bossrush:first-clear');
  } else if (isRecordBreak) {
    const gold = Math.min(
      BOSS_RUSH_CONSTANTS.recordBreakBaseGold
        + improvementSeconds * BOSS_RUSH_CONSTANTS.recordBreakGoldPerSecond,
      BOSS_RUSH_CONSTANTS.recordBreakGoldCap,
    );
    const breakRewarded = addReward('record-break', gold, `bossrush:record-break:${dateKst}`);
    if (!breakRewarded) {
      // 같은 날 이미 경신 보상을 받았으면 기록만 갱신되고 보상은 없다.
      withheld[withheld.length - 1].reason = 'daily-limit';
    }
  }

  // 일일 완주: 동점/느림 포함 그날 첫 완주에 1회. 영수증이 있으면 0.
  addReward(
    'daily-completion',
    BOSS_RUSH_CONSTANTS.dailyCompletionGold,
    `bossrush:daily-completion:${dateKst}`,
  );

  if (grade === 'S' || grade === 'A') {
    addReward(
      'weekly-grade',
      BOSS_RUSH_CONSTANTS.weeklyGradeGold,
      `bossrush:weekly-grade:${weekKey}`,
    );
  }

  const totalGold = rewards.reduce((sum, reward) => sum + reward.gold, 0);
  if (!Number.isSafeInteger(totalGold)) return fail(['run:invalid-total-gold']);
  if (current.ledger.length + rewards.length > BOSS_RUSH_CONSTANTS.maxLedgerEntries) {
    return fail(['run:ledger-full']);
  }

  const nextState = deepFreeze({
    name: current.name,
    defeatRecords: [...current.defeatRecords],
    bestTotalSeconds: newBestTotalSeconds,
    bestGrade: gradeForTotal(newBestTotalSeconds),
    rushCount: current.rushCount + 1,
    ledger: [...current.ledger, ...rewards.map((reward) => reward.receiptId)],
  });
  // 내부 정합성 재검증: 계획이 만든 상태는 항상 유효해야 한다.
  const revalidated = validateBossRushState(nextState);
  if (!revalidated.ok) return fail(revalidated.errors);

  return deepFreeze({
    ok: true,
    splits,
    totalSeconds,
    grade,
    dateKst,
    isoWeekKey: weekKey,
    isFirstClear,
    isRecordBreak,
    isTie,
    isSlower,
    improvementSeconds,
    previousBestTotalSeconds,
    newBestTotalSeconds,
    rewards,
    withheld,
    totalGold,
    nextState,
  });
}
