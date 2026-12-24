// endgame_rift_100f_v49.js — 심연의 균열 1~100층 스케일링·주간 어픽스·타임어택 순수 로직 (MMM4)
//
// 순수 ES module. DOM 없음, Math.random 없음, import 없음, 결정론(seed 기반).
// 본편(index.html/dungeon3d.js/town_v45.js) 미연결 — 통합은 별도 단계.
//
// ── 숫자 가설 (전부 가설값, 밸런스 확정 아님) ─────────────────────────────
// - 층 구간: 10층 단위 10개 구간(1~10 … 91~100). 10의 배수 층은 보스층 표기만
//   하고 별도 배율을 곱하지 않는다(층간 단조성 유지 목적).
// - 몬스터 HP  = min(HP_CAP, round(120 * 1.18^(층-1)))        [가설]
// - 몬스터 피해 = min(DMG_CAP, round(8   * 1.11^(층-1)))        [가설]
// - 기본 보상(골드) = min(REWARD_CAP, round(50 * 1.14^(층-1)))  [가설]
// - 상한: HP 2,000,000,000 / 피해 1,000,000 / 골드 100,000,000 (안전정수 내).
//   100층 원값(약 HP 1.57e9·피해 2.5e5·골드 2.2e7)이 상한 아래라 전 층 엄격
//   단조 증가한다. 상한은 어픽스 보정·향후 계수 변경 시의 안전장치다.
// - 주간 어픽스: 풀 12종 중 주차 seed로 중복 없이 3종 결정. 보정 pct 합산.
// - 타임어택 제한시간 = min(420, 180 + 층*2)초 [가설]. 등급 경계(제한시간
//   대비 소요 비율): S ≤40% / A ≤65% / B ≤85% / C ≤100% / 초과 = 실패.
//   등급 보상 보너스 pct: S +50 / A +30 / B +15 / C +0 [가설].
// - 주간 키: Asia/Seoul(KST, UTC+9 고정·서머타임 없음) 달력 날짜의 ISO 8601
//   주차. 형식 YYYY-Www. 존재하지 않는 주차(예: 2025-W53, 2025년은 52주)는 거부.
//
// ── 클리어/보상 규칙 ───────────────────────────────────────────────────────
// - 접두사 클리어 강제: clearedFloors 는 정확히 [1..k] 형태여야 한다.
//   진입 가능 층은 k+1 이하(재입장 포함), k+2 이상은 거부.
// - planClear 는 실제 클리어 기록(clearRecord)을 요구한다. 이 모듈은 기록을
//   만들지 않으며, 기록이 없거나 층/주차가 어긋나면 거부한다.
// - 보상 영수증 ID 는 모듈이 고정 규칙으로 만든다
//   (`rift100f:floor:<층>:week:<주차키>`). 외부에서 receiptId 를 주입하면 거부.
// - 멱등: 장부에 같은 영수증이 이미 있으면 보상 0, alreadyClaimed=true.
//   같은 ID 인데 층/주차가 다른 영수증은 변조로 보고 거부(fail-closed).
// - 타 장부 항목(우리 접두사가 아닌 receiptId)은 무시한다.
// - 장부는 스캔 전에 길이 상한 1000 을 먼저 검사한다(초과 시 즉시 거부).
// - 이미 클리어한 층(≤k)의 재클리어 계획은 보상 0(alreadyCleared=true).
//   보상은 접두사를 확장하는 첫 클리어(층=k+1)에서만 발생한다. 단, 장부에
//   영수증이 먼저 있는 경우(저장 순서 충돌)에도 보상 0 으로 멱등 처리한다.
//
// ── 오염 입력 fail-closed ──────────────────────────────────────────────────
// - 모든 객체/배열 입력은 descriptor 로만 읽는다. getter/setter 는 실행하지
//   않고 거부한다(비열거 속성 포함). symbol 키, 추가 키(비열거 포함),
//   constructor/__proto__ own 키, sparse 배열, 배열의 추가 own 속성 거부.
// - 숫자는 안전정수만 허용한다(1e250, Number.MAX_VALUE, NaN, 소수 거부).
// - 이름은 한글(공백 구분)만 허용한다. 숫자 이름·영어 이름 거부.

export const VERIFICATION_LEVELS = Object.freeze({
  MODULE_QA: 'module-qa-only',
  MAIN_INTEGRATION: 'not-integrated',
  REAL_DEVICE: 'not-verified',
  BALANCE: 'hypothesis-not-confirmed',
});

export const RIFT = Object.freeze({
  FLOOR_MIN: 1,
  FLOOR_MAX: 100,
  BAND_SIZE: 10,
  HP_BASE: 120,
  HP_GROWTH: 1.18,
  HP_CAP: 2000000000,
  DMG_BASE: 8,
  DMG_GROWTH: 1.11,
  DMG_CAP: 1000000,
  REWARD_BASE: 50,
  REWARD_GROWTH: 1.14,
  REWARD_CAP: 100000000,
  AFFIX_PER_WEEK: 3,
  TIME_BASE_SEC: 180,
  TIME_PER_FLOOR_SEC: 2,
  TIME_CAP_SEC: 420,
  LEDGER_MAX: 1000,
  RECEIPT_PREFIX: 'rift100f:',
  WEEK_YEAR_MIN: 2000,
  WEEK_YEAR_MAX: 2100,
});

// 구간 이름(한글만). 10층 단위.
const BAND_NAMES = Object.freeze([
  '균열 입구', '잿빛 통로', '침묵의 회랑', '뼈의 정원', '검은 수로',
  '심연의 계단', '울부짖는 공동', '잊힌 왕좌', '균열의 심장', '심연의 바닥',
]);

// 주간 어픽스 풀. pct 는 정수 퍼센트 보정 [가설].
const AFFIX_POOL = Object.freeze([
  { id: 'burning_abyss', name: '불타는 심연', hpPct: 20, dmgPct: 10, rewardPct: 15, timePct: 0 },
  { id: 'frozen_rift', name: '얼어붙은 균열', hpPct: 15, dmgPct: 0, rewardPct: 10, timePct: -10 },
  { id: 'swift_shadows', name: '날랜 그림자', hpPct: -10, dmgPct: 25, rewardPct: 15, timePct: 0 },
  { id: 'iron_skin', name: '무쇠 가죽', hpPct: 40, dmgPct: -10, rewardPct: 20, timePct: 0 },
  { id: 'greedy_depths', name: '탐욕의 심층', hpPct: 10, dmgPct: 10, rewardPct: 40, timePct: 0 },
  { id: 'hasty_void', name: '성급한 공허', hpPct: 0, dmgPct: 15, rewardPct: 20, timePct: -20 },
  { id: 'calm_darkness', name: '고요한 어둠', hpPct: -15, dmgPct: -15, rewardPct: -10, timePct: 10 },
  { id: 'blood_moon', name: '피의 달', hpPct: 25, dmgPct: 25, rewardPct: 35, timePct: 0 },
  { id: 'thin_air', name: '희박한 공기', hpPct: 0, dmgPct: 20, rewardPct: 15, timePct: -10 },
  { id: 'golden_vein', name: '황금 광맥', hpPct: 30, dmgPct: 0, rewardPct: 50, timePct: 0 },
  { id: 'echoing_steps', name: '메아리치는 발걸음', hpPct: 5, dmgPct: 5, rewardPct: 10, timePct: 15 },
  { id: 'crushing_weight', name: '짓누르는 무게', hpPct: 35, dmgPct: 20, rewardPct: 30, timePct: -15 },
].map((a) => Object.freeze(a)));

const GRADE_TABLE = Object.freeze([
  Object.freeze({ grade: 'S', maxRatioPct: 40, bonusPct: 50 }),
  Object.freeze({ grade: 'A', maxRatioPct: 65, bonusPct: 30 }),
  Object.freeze({ grade: 'B', maxRatioPct: 85, bonusPct: 15 }),
  Object.freeze({ grade: 'C', maxRatioPct: 100, bonusPct: 0 }),
]);

// ── 오염 안전 읽기 헬퍼 ────────────────────────────────────────────────────

function fail(error) {
  return Object.freeze({ ok: false, error });
}

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

// 객체를 descriptor 로만 읽어 정확히 allowed 키 집합인지 검사한다.
// getter/setter(비열거 포함)·symbol 키·추가 키·비열거 키는 전부 거부.
// 성공 시 { ok:true, values: Map } — 값은 data descriptor 의 value 뿐이다.
function readExactObject(input, allowedKeys, requiredKeys) {
  if (!isPlainObject(input)) return fail('not-plain-object');
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const ownKeys = Reflect.ownKeys(descriptors);
  for (const key of ownKeys) {
    if (typeof key !== 'string') return fail('symbol-key');
    if (key === 'constructor' || key === '__proto__' || key === 'prototype') {
      return fail('forbidden-key');
    }
    if (!allowedKeys.includes(key)) return fail('unexpected-key:' + key);
    const d = descriptors[key];
    if (!('value' in d)) return fail('accessor-key:' + key);
    if (!d.enumerable) return fail('non-enumerable-key:' + key);
  }
  for (const key of requiredKeys) {
    if (!Object.prototype.hasOwnProperty.call(descriptors, key)) {
      return fail('missing-key:' + key);
    }
  }
  const values = new Map();
  for (const key of ownKeys) values.set(key, descriptors[key].value);
  return { ok: true, values };
}

// 배열을 descriptor 로만 읽는다. sparse·getter 원소·추가 own 속성 거부.
function readDenseArray(input, maxLength) {
  if (!Array.isArray(input)) return fail('not-array');
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const lenDesc = descriptors.length;
  if (!lenDesc || !('value' in lenDesc)) return fail('bad-length');
  const len = lenDesc.value;
  if (!Number.isSafeInteger(len) || len < 0) return fail('bad-length');
  if (len > maxLength) return fail('array-too-long');
  const ownKeys = Reflect.ownKeys(descriptors);
  // 허용 키: 'length' + '0'..'len-1' 뿐.
  if (ownKeys.length !== len + 1) return fail('sparse-or-extra');
  const out = new Array(len);
  for (let i = 0; i < len; i += 1) {
    const d = descriptors[String(i)];
    if (!d) return fail('sparse-array');
    if (!('value' in d)) return fail('accessor-element');
    if (!d.enumerable) return fail('non-enumerable-element');
    out[i] = d.value;
  }
  return { ok: true, values: out };
}

function isSafeIntIn(v, min, max) {
  return Number.isSafeInteger(v) && v >= min && v <= max;
}

const KOREAN_NAME_RE = /^[가-힣]+( [가-힣]+)*$/;

export function validateName(name) {
  if (typeof name !== 'string') return fail('name-not-string');
  if (name.length < 1 || name.length > 40) return fail('name-length');
  if (!KOREAN_NAME_RE.test(name)) return fail('name-not-korean');
  return Object.freeze({ ok: true, name });
}

// ── 층 스케일링 ────────────────────────────────────────────────────────────

function scaled(base, growth, floor, cap) {
  const raw = Math.round(base * Math.pow(growth, floor - 1));
  const capped = Math.min(cap, raw);
  // 안전정수 보장: cap 자체가 안전정수이고 raw 가 유한하면 capped 도 안전정수.
  if (!Number.isSafeInteger(capped) || capped < 1) return null;
  return capped;
}

export function validateFloor(floor) {
  if (!isSafeIntIn(floor, RIFT.FLOOR_MIN, RIFT.FLOOR_MAX)) return fail('floor-range');
  return Object.freeze({ ok: true, floor });
}

export function getFloor(floor) {
  const v = validateFloor(floor);
  if (!v.ok) return v;
  const bandIndex = Math.floor((floor - 1) / RIFT.BAND_SIZE); // 0..9
  const hp = scaled(RIFT.HP_BASE, RIFT.HP_GROWTH, floor, RIFT.HP_CAP);
  const dmg = scaled(RIFT.DMG_BASE, RIFT.DMG_GROWTH, floor, RIFT.DMG_CAP);
  const reward = scaled(RIFT.REWARD_BASE, RIFT.REWARD_GROWTH, floor, RIFT.REWARD_CAP);
  if (hp === null || dmg === null || reward === null) return fail('scaling-overflow');
  return Object.freeze({
    ok: true,
    floor,
    band: bandIndex + 1,
    bandName: BAND_NAMES[bandIndex],
    bandFloorMin: bandIndex * RIFT.BAND_SIZE + 1,
    bandFloorMax: bandIndex * RIFT.BAND_SIZE + RIFT.BAND_SIZE,
    isBossFloor: floor % RIFT.BAND_SIZE === 0,
    monsterHp: hp,
    monsterDamage: dmg,
    baseRewardGold: reward,
    timeLimitSec: timeLimitFor(floor),
  });
}

export function listFloors() {
  const floors = [];
  for (let f = RIFT.FLOOR_MIN; f <= RIFT.FLOOR_MAX; f += 1) floors.push(getFloor(f));
  return Object.freeze(floors);
}

export function listBands() {
  const bands = [];
  for (let b = 0; b < BAND_NAMES.length; b += 1) {
    bands.push(Object.freeze({
      band: b + 1,
      name: BAND_NAMES[b],
      floorMin: b * RIFT.BAND_SIZE + 1,
      floorMax: b * RIFT.BAND_SIZE + RIFT.BAND_SIZE,
    }));
  }
  return Object.freeze(bands);
}

// ── 타임어택 ───────────────────────────────────────────────────────────────

function timeLimitFor(floor) {
  return Math.min(RIFT.TIME_CAP_SEC, RIFT.TIME_BASE_SEC + floor * RIFT.TIME_PER_FLOOR_SEC);
}

export function getTimeAttack(floor) {
  const v = validateFloor(floor);
  if (!v.ok) return v;
  return Object.freeze({
    ok: true,
    floor,
    timeLimitSec: timeLimitFor(floor),
    grades: GRADE_TABLE,
  });
}

// 소요 시간 등급. elapsedSec 는 안전정수 초. 제한 초과는 실패(등급 없음).
// gradeClear 는 기본 제한시간 기준, planClear 는 어픽스 보정 제한시간 기준이다.
export function gradeClear(floor, elapsedSec) {
  const v = validateFloor(floor);
  if (!v.ok) return v;
  return gradeAgainstLimit(floor, elapsedSec, timeLimitFor(floor));
}

function gradeAgainstLimit(floor, elapsedSec, limit) {
  if (!isSafeIntIn(elapsedSec, 0, 86400)) return fail('elapsed-range');
  if (elapsedSec > limit) {
    return Object.freeze({
      ok: true, floor, elapsedSec, timeLimitSec: limit,
      cleared: false, grade: null, bonusPct: 0,
    });
  }
  // 비율 비교는 정수 교차곱으로(부동소수 경계 오차 방지).
  for (const row of GRADE_TABLE) {
    if (elapsedSec * 100 <= limit * row.maxRatioPct) {
      return Object.freeze({
        ok: true, floor, elapsedSec, timeLimitSec: limit,
        cleared: true, grade: row.grade, bonusPct: row.bonusPct,
      });
    }
  }
  return fail('grade-unreachable'); // 도달 불가(방어)
}

// ── ISO 주차 (KST) ─────────────────────────────────────────────────────────

const DAY_MS = 86400000;
const KST_OFFSET_MS = 9 * 3600000;

// 그레고리력 날짜 → epoch 일수(1970-01-01=0). Howard Hinnant 알고리즘.
function daysFromCivil(y, m, d) {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const mp = (m + 9) % 12;
  const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function civilFromDays(z) {
  const zz = z + 719468;
  const era = Math.floor(zz / 146097);
  const doe = zz - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  );
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return { year: m <= 2 ? y + 1 : y, month: m, day: d };
}

// epoch 일수의 ISO 요일(월=1 … 일=7). 1970-01-01 은 목요일(4).
function isoWeekday(days) {
  const r = ((days % 7) + 7) % 7; // 0=목
  return ((r + 3) % 7) + 1;
}

// ISO 연도의 주차 수: 1월 1일이 목요일이거나, 윤년이며 수요일이면 53주.
export function isoWeeksInYear(year) {
  if (!isSafeIntIn(year, RIFT.WEEK_YEAR_MIN, RIFT.WEEK_YEAR_MAX)) return fail('year-range');
  const jan1 = isoWeekday(daysFromCivil(year, 1, 1));
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const weeks = jan1 === 4 || (leap && jan1 === 3) ? 53 : 52;
  return Object.freeze({ ok: true, year, weeks });
}

const WEEK_KEY_RE = /^(\d{4})-W(\d{2})$/;

export function validateWeekKey(weekKey) {
  if (typeof weekKey !== 'string') return fail('week-key-not-string');
  const m = WEEK_KEY_RE.exec(weekKey);
  if (!m) return fail('week-key-format');
  const year = Number(m[1]);
  const week = Number(m[2]);
  if (!isSafeIntIn(year, RIFT.WEEK_YEAR_MIN, RIFT.WEEK_YEAR_MAX)) return fail('week-year-range');
  const w = isoWeeksInYear(year);
  if (!w.ok) return w;
  if (week < 1 || week > w.weeks) return fail('week-not-exist');
  return Object.freeze({ ok: true, weekKey, year, week, weeksInYear: w.weeks });
}

// epoch ms(서버 시각) → KST 달력 날짜 기준 ISO 주차 키.
export function weekKeyFromEpochMs(epochMs) {
  // 허용 범위: 2000-01-01T00:00Z .. 2100-12-31T23:59:59Z 근방(안전정수 강제).
  const minMs = daysFromCivil(RIFT.WEEK_YEAR_MIN, 1, 1) * DAY_MS;
  const maxMs = daysFromCivil(RIFT.WEEK_YEAR_MAX + 1, 1, 1) * DAY_MS - 1;
  if (!isSafeIntIn(epochMs, minMs, maxMs)) return fail('epoch-range');
  const kstDays = Math.floor((epochMs + KST_OFFSET_MS) / DAY_MS);
  // ISO 주차: 그 주의 목요일이 속한 연도가 ISO 연도.
  const thursday = kstDays + (4 - isoWeekday(kstDays));
  const isoYear = civilFromDays(thursday).year;
  const jan1 = daysFromCivil(isoYear, 1, 1);
  const firstThursday = jan1 + ((4 - isoWeekday(jan1) + 7) % 7);
  const week = Math.floor((thursday - firstThursday) / 7) + 1;
  const weekKey = String(isoYear).padStart(4, '0') + '-W' + String(week).padStart(2, '0');
  const check = validateWeekKey(weekKey);
  if (!check.ok) return fail('week-key-derive');
  return Object.freeze({ ok: true, weekKey, year: isoYear, week });
}

// ── 주간 어픽스 ────────────────────────────────────────────────────────────

export function listAffixes() {
  return AFFIX_POOL;
}

export function validateAffix(affix) {
  const read = readExactObject(
    affix,
    ['id', 'name', 'hpPct', 'dmgPct', 'rewardPct', 'timePct'],
    ['id', 'name', 'hpPct', 'dmgPct', 'rewardPct', 'timePct'],
  );
  if (!read.ok) return read;
  const id = read.values.get('id');
  if (typeof id !== 'string' || !/^[a-z][a-z0-9_]{1,39}$/.test(id)) return fail('affix-id');
  const nameCheck = validateName(read.values.get('name'));
  if (!nameCheck.ok) return nameCheck;
  for (const key of ['hpPct', 'dmgPct', 'rewardPct', 'timePct']) {
    if (!isSafeIntIn(read.values.get(key), -90, 200)) return fail('affix-pct:' + key);
  }
  return Object.freeze({ ok: true, id });
}

// FNV-1a 32bit 해시 → mulberry32 PRNG. 전부 결정론.
function seedFromString(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getWeeklyAffixes(weekKey) {
  const v = validateWeekKey(weekKey);
  if (!v.ok) return v;
  const rand = mulberry32(seedFromString('rift100f:' + weekKey));
  const indices = AFFIX_POOL.map((_, i) => i);
  // 부분 Fisher-Yates 로 중복 없이 AFFIX_PER_WEEK 개 선택.
  for (let i = 0; i < RIFT.AFFIX_PER_WEEK; i += 1) {
    const j = i + Math.floor(rand() * (indices.length - i));
    const tmp = indices[i];
    indices[i] = indices[j];
    indices[j] = tmp;
  }
  const picked = indices.slice(0, RIFT.AFFIX_PER_WEEK).sort((a, b) => a - b);
  const affixes = picked.map((i) => AFFIX_POOL[i]);
  const totals = { hpPct: 0, dmgPct: 0, rewardPct: 0, timePct: 0 };
  for (const a of affixes) {
    totals.hpPct += a.hpPct;
    totals.dmgPct += a.dmgPct;
    totals.rewardPct += a.rewardPct;
    totals.timePct += a.timePct;
  }
  return Object.freeze({
    ok: true,
    weekKey,
    affixes: Object.freeze(affixes),
    totals: Object.freeze(totals),
  });
}

// 어픽스 보정 적용. pct 합이 -100 이하면 최소 1 보장(풀 설계상 도달 불가).
function applyPct(value, pct, cap) {
  const adjusted = Math.round((value * (100 + pct)) / 100);
  const bounded = Math.max(1, Math.min(cap, adjusted));
  if (!Number.isSafeInteger(bounded)) return null;
  return bounded;
}

// ── 진행도(접두사) 검증 ────────────────────────────────────────────────────

// clearedFloors 가 정확히 [1..k] 인지 검사. 중복·누락·역순·범위 밖 거부.
export function validateClearedFloors(clearedFloors) {
  const read = readDenseArray(clearedFloors, RIFT.FLOOR_MAX);
  if (!read.ok) return read;
  const arr = read.values;
  for (let i = 0; i < arr.length; i += 1) {
    if (!isSafeIntIn(arr[i], RIFT.FLOOR_MIN, RIFT.FLOOR_MAX)) return fail('cleared-floor-range');
    if (arr[i] !== i + 1) return fail('cleared-not-prefix');
  }
  return Object.freeze({ ok: true, highestCleared: arr.length, nextFloor: arr.length + 1 });
}

// ── 진입 계획 ──────────────────────────────────────────────────────────────

// input: { floor, clearedFloors, weekKey }
export function planEntry(input) {
  const read = readExactObject(
    input,
    ['floor', 'clearedFloors', 'weekKey'],
    ['floor', 'clearedFloors', 'weekKey'],
  );
  if (!read.ok) return read;
  const floor = read.values.get('floor');
  const fv = validateFloor(floor);
  if (!fv.ok) return fv;
  const progress = validateClearedFloors(read.values.get('clearedFloors'));
  if (!progress.ok) return progress;
  if (floor > progress.highestCleared + 1) return fail('floor-locked');
  const weekly = getWeeklyAffixes(read.values.get('weekKey'));
  if (!weekly.ok) return weekly;
  const base = getFloor(floor);
  const hp = applyPct(base.monsterHp, weekly.totals.hpPct, RIFT.HP_CAP);
  const dmg = applyPct(base.monsterDamage, weekly.totals.dmgPct, RIFT.DMG_CAP);
  const reward = applyPct(base.baseRewardGold, weekly.totals.rewardPct, RIFT.REWARD_CAP);
  const timeLimitSec = Math.max(
    30,
    Math.round((base.timeLimitSec * (100 + weekly.totals.timePct)) / 100),
  );
  if (hp === null || dmg === null || reward === null || !Number.isSafeInteger(timeLimitSec)) {
    return fail('entry-overflow');
  }
  return Object.freeze({
    ok: true,
    floor,
    band: base.band,
    bandName: base.bandName,
    isBossFloor: base.isBossFloor,
    isReplay: floor <= progress.highestCleared,
    weekKey: weekly.weekKey,
    affixes: weekly.affixes,
    monsterHp: hp,
    monsterDamage: dmg,
    rewardGold: reward,
    timeLimitSec,
  });
}

// ── 클리어 계획 ────────────────────────────────────────────────────────────

export function receiptIdFor(floor, weekKey) {
  const fv = validateFloor(floor);
  if (!fv.ok) return fv;
  const wv = validateWeekKey(weekKey);
  if (!wv.ok) return wv;
  return Object.freeze({
    ok: true,
    receiptId: RIFT.RECEIPT_PREFIX + 'floor:' + floor + ':week:' + weekKey,
  });
}

// 장부 스캔. 길이 1000 선검사 후, 우리 영수증만 엄격 검증하고 타 장부는 무시.
// 반환: { ok, claimed:boolean } — 같은 ID·다른 층/주차면 변조로 거부.
function scanLedger(ledger, expectedReceiptId, floor, weekKey) {
  if (!Array.isArray(ledger)) return fail('ledger-not-array');
  // 선검사: 원소를 읽기 전에 길이 상한부터 본다.
  const lenDesc = Object.getOwnPropertyDescriptor(ledger, 'length');
  if (!lenDesc || !('value' in lenDesc) || !Number.isSafeInteger(lenDesc.value)) {
    return fail('ledger-bad-length');
  }
  if (lenDesc.value > RIFT.LEDGER_MAX) return fail('ledger-too-long');
  const read = readDenseArray(ledger, RIFT.LEDGER_MAX);
  if (!read.ok) return read;
  let claimed = false;
  for (const entry of read.values) {
    if (!isPlainObject(entry)) return fail('ledger-entry-not-object');
    const descriptors = Object.getOwnPropertyDescriptors(entry);
    const idDesc = descriptors.receiptId;
    if (!idDesc) return fail('ledger-entry-missing-receipt-id');
    if (!('value' in idDesc)) return fail('ledger-entry-accessor');
    if (!idDesc.enumerable) return fail('ledger-entry-non-enumerable');
    const receiptId = idDesc.value;
    if (typeof receiptId !== 'string') return fail('ledger-receipt-id-not-string');
    if (!receiptId.startsWith(RIFT.RECEIPT_PREFIX)) continue; // 타 장부 무시
    // 우리 영수증은 정확히 { receiptId, floor, weekKey } 형태여야 한다.
    const entryRead = readExactObject(entry, ['receiptId', 'floor', 'weekKey'], ['receiptId', 'floor', 'weekKey']);
    if (!entryRead.ok) return entryRead;
    const entryFloor = entryRead.values.get('floor');
    const entryWeek = entryRead.values.get('weekKey');
    if (!isSafeIntIn(entryFloor, RIFT.FLOOR_MIN, RIFT.FLOOR_MAX)) return fail('ledger-floor-range');
    const wv = validateWeekKey(entryWeek);
    if (!wv.ok) return wv;
    const canonical = receiptIdFor(entryFloor, entryWeek);
    if (!canonical.ok || canonical.receiptId !== receiptId) return fail('ledger-receipt-mismatch');
    if (receiptId === expectedReceiptId) {
      if (entryFloor !== floor || entryWeek !== weekKey) return fail('ledger-receipt-tampered');
      claimed = true;
    }
  }
  return { ok: true, claimed };
}

// input: { floor, clearedFloors, weekKey, clearRecord, ledger }
// clearRecord: { floor, weekKey, elapsedSec } — 실제 클리어 기록(필수).
// receiptId 를 외부에서 넣으면(어느 위치든) 거부한다.
export function planClear(input) {
  const read = readExactObject(
    input,
    ['floor', 'clearedFloors', 'weekKey', 'clearRecord', 'ledger'],
    ['floor', 'clearedFloors', 'weekKey', 'clearRecord', 'ledger'],
  );
  if (!read.ok) return read;
  const floor = read.values.get('floor');
  const fv = validateFloor(floor);
  if (!fv.ok) return fv;
  const weekKey = read.values.get('weekKey');
  const wv = validateWeekKey(weekKey);
  if (!wv.ok) return wv;
  const progress = validateClearedFloors(read.values.get('clearedFloors'));
  if (!progress.ok) return progress;
  if (floor > progress.highestCleared + 1) return fail('floor-locked');

  // 실제 클리어 기록 요구 — 없거나 어긋나면 거부, 모듈이 만들지 않는다.
  const recordRead = readExactObject(
    read.values.get('clearRecord'),
    ['floor', 'weekKey', 'elapsedSec'],
    ['floor', 'weekKey', 'elapsedSec'],
  );
  if (!recordRead.ok) return fail('clear-record:' + recordRead.error);
  if (recordRead.values.get('floor') !== floor) return fail('clear-record-floor-mismatch');
  if (recordRead.values.get('weekKey') !== weekKey) return fail('clear-record-week-mismatch');
  const elapsedSec = recordRead.values.get('elapsedSec');
  const entry = planEntry({ floor, clearedFloors: read.values.get('clearedFloors'), weekKey });
  if (!entry.ok) return entry;
  const graded = gradeAgainstLimit(floor, elapsedSec, entry.timeLimitSec);
  if (!graded.ok) return graded;
  if (!graded.cleared) return fail('clear-record-over-time-limit');

  const receipt = receiptIdFor(floor, weekKey);
  if (!receipt.ok) return receipt;
  const scan = scanLedger(read.values.get('ledger'), receipt.receiptId, floor, weekKey);
  if (!scan.ok) return scan;

  const isFirstClear = floor === progress.highestCleared + 1;
  const alreadyCleared = !isFirstClear;
  const alreadyClaimed = scan.claimed;
  let rewardGold = 0;
  if (isFirstClear && !alreadyClaimed) {
    const withBonus = Math.round((entry.rewardGold * (100 + graded.bonusPct)) / 100);
    rewardGold = Math.min(RIFT.REWARD_CAP, withBonus);
    if (!Number.isSafeInteger(rewardGold) || rewardGold < 1) return fail('reward-overflow');
  }
  return Object.freeze({
    ok: true,
    floor,
    weekKey,
    grade: graded.grade,
    bonusPct: graded.bonusPct,
    elapsedSec,
    timeLimitSec: graded.timeLimitSec,
    isFirstClear,
    alreadyCleared,
    alreadyClaimed,
    rewardGold,
    // 보상 발생 시에만 새 영수증 발급 계획을 낸다. 중복이면 null(재발급 없음).
    receipt: rewardGold > 0
      ? Object.freeze({ receiptId: receipt.receiptId, floor, weekKey })
      : null,
    nextClearedFloors: Object.freeze(
      isFirstClear
        ? [...Array.from({ length: floor }, (_, i) => i + 1)]
        : [...Array.from({ length: progress.highestCleared }, (_, i) => i + 1)],
    ),
  });
}
