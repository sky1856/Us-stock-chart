// ES module (본체 브라우저 import 기준). 전역 노출 없음.
/*
 * daily_bounties.js — 잿빛 길드 일일 현상금 3종 + 주간 보스 현상금 (순수 모듈)
 *
 * 규칙:
 *  - 화면(DOM) 접근 없음, 전역 난수 없음, 시계 읽기 없음.
 *    "오늘"은 호출자가 자기 시간대 기준으로 만든 'YYYY-MM-DD' 문자열로 넘긴다.
 *    날짜 경계는 그 문자열이 바뀌는 순간이며, 모듈 안에서는 순수 달력 연산
 *    (윤년/월말/연말 포함)으로만 판정하므로 시간대 오프셋이 끼어들 수 없다.
 *  - 생성은 날짜+시드에서 결정적으로 파생된다. 같은 날짜+같은 시드면
 *    이어하기/재접속/다른 기기에서도 항상 같은 현상금 id·목표·보상이 나온다.
 *    호출자가 RNG 를 주입하면 함수형 rng() 와 엔진 형식 { next() } 를 모두 받는다.
 *  - 현상금 id 에 날짜(주간은 그 주 월요일 날짜)가 박혀 있다.
 *    같은 날짜에 같은 템플릿이 다시 생성돼도 id 가 같으므로, 수령 기록
 *    (claimed)에 id 가 있으면 중복 수령이 차단된다. 날짜가 바뀌면 id 가
 *    달라져 새로 받을 수 있다.
 *  - 모든 함수는 순수 함수다. 입력 state 를 변형하지 않고 새 객체를 돌려준다.
 *    저장 기록을 다시 읽어도(normalizeState) 중복 id·음수·NaN 이 정리되어
 *    보상이 중복 지급되지 않는다.
 *
 * state 형태 (저장/복원 대상):
 *   {
 *     progress: { bountyId: 누적 진행도, ... },
 *     claimed:  ['daily:2026-12-18:slay_rats', ...] 또는 { id: true, ... },
 *     consumedBattles: ['bountyId|battleId', ...]  // 소비한 전투 원장
 *   }
 *
 * 전투 지표(kills:/battleWins/bossDamage:)는 recordBattleProgress 로만
 * 집계한다. 실제 성공(success === true) 이벤트만 진행도를 올리고, 한 번
 * 소비한 (현상금, 전투 id) 쌍은 원장에 남아 같은 전투를 반복 제출해도
 * 무변경/미집계다. 실패로 소비된 전투를 성공으로 뒤집어 재제출하는 것도
 * 같은 원장이 막는다. 전투가 아닌 지표만 recordProgress 직접 집계를 쓴다.
 *
 * bounty 형태 (generateDaily/generateWeekly 반환):
 *   { id, period: 'daily'|'weekly', date, weekKey(주간만), templateId,
 *     name, metric, target, reward: { silver, exp, itemId|null } }
 */

var DAILY_COUNT = 3;

/* 보상 상한: 어떤 시드/목표 조합에서도 한 건의 보상이 이를 넘지 않는다. */
var REWARD_CAPS = { silver: 5000, exp: 2000 };

/* ---------------- 카탈로그 ----------------
 * target: [최소, 최대] 범위에서 날짜+시드로 결정.
 * silverPer/expPer: 목표 1단위당 보상, baseSilver/baseExp: 기본 보상.
 */
var DAILY_TEMPLATES = [
  { templateId: 'slay_rats',      name: '잿빛 쥐 소탕',     metric: 'kills:ash_rat',       target: [5, 12],  baseSilver: 40,  silverPer: 6,  baseExp: 20, expPer: 3 },
  { templateId: 'slay_bandits',   name: '산적 정찰병 격퇴', metric: 'kills:bandit_scout',  target: [3, 8],   baseSilver: 80,  silverPer: 14, baseExp: 40, expPer: 7 },
  { templateId: 'slay_undead',    name: '지하묘 해골 정화', metric: 'kills:crypt_skeleton', target: [3, 7],  baseSilver: 90,  silverPer: 16, baseExp: 45, expPer: 8 },
  { templateId: 'hunt_wolves',    name: '불씨 늑대 사냥',   metric: 'kills:ember_wolf',    target: [2, 6],   baseSilver: 100, silverPer: 20, baseExp: 50, expPer: 10 },
  { templateId: 'gather_salt',    name: '소금 수집',        metric: 'gather:salt',         target: [8, 20],  baseSilver: 30,  silverPer: 4,  baseExp: 15, expPer: 2 },
  { templateId: 'gather_herbs',   name: '약초 채집',        metric: 'gather:herb',         target: [6, 15],  baseSilver: 35,  silverPer: 5,  baseExp: 18, expPer: 2 },
  { templateId: 'trade_goods',    name: '물품 거래',        metric: 'trades',              target: [3, 10],  baseSilver: 50,  silverPer: 10, baseExp: 25, expPer: 4 },
  { templateId: 'escort_caravan', name: '대상 호위',        metric: 'escorts',             target: [1, 3],   baseSilver: 120, silverPer: 60, baseExp: 60, expPer: 30 },
  { templateId: 'hear_rumors',    name: '소문 수집',        metric: 'rumors',              target: [4, 10],  baseSilver: 30,  silverPer: 6,  baseExp: 20, expPer: 3 },
  { templateId: 'craft_items',    name: '물품 제작',        metric: 'crafts',              target: [2, 6],   baseSilver: 60,  silverPer: 15, baseExp: 35, expPer: 8 },
  { templateId: 'win_battles',    name: '전투 승리',        metric: 'battleWins',          target: [3, 8],   baseSilver: 70,  silverPer: 12, baseExp: 40, expPer: 6 },
  { templateId: 'explore_ruins',  name: '폐허 탐험',        metric: 'explores',            target: [2, 5],   baseSilver: 80,  silverPer: 18, baseExp: 45, expPer: 9 }
];

var WEEKLY_BOSSES = [
  { templateId: 'boss_salt_serpent',   name: '주간 현상금: 소금 뱀',       metric: 'bossDamage:salt_serpent',   target: [3000, 6000], baseSilver: 800,  silverPer: 0.12, baseExp: 400, expPer: 0.06, itemId: 'salt_serpent_scale' },
  { templateId: 'boss_gray_dragon',    name: '주간 현상금: 잿빛 용',       metric: 'bossDamage:gray_dragon',    target: [6000, 10000], baseSilver: 1500, silverPer: 0.15, baseExp: 800, expPer: 0.08, itemId: 'gray_dragon_heart' },
  { templateId: 'boss_abyss_merchant', name: '주간 현상금: 심연의 상인',   metric: 'bossDamage:abyss_merchant', target: [4000, 8000], baseSilver: 1200, silverPer: 0.14, baseExp: 600, expPer: 0.07, itemId: 'abyss_ledger_page' },
  { templateId: 'boss_guild_traitor',  name: '주간 현상금: 길드 배신자',   metric: 'bossDamage:guild_traitor',  target: [2500, 5000], baseSilver: 700,  silverPer: 0.12, baseExp: 350, expPer: 0.06, itemId: 'traitor_signet' },
  { templateId: 'boss_frost_revenant', name: '주간 현상금: 서리 원귀',     metric: 'bossDamage:frost_revenant', target: [3500, 7000], baseSilver: 1000, silverPer: 0.13, baseExp: 500, expPer: 0.06, itemId: 'frost_revenant_shard' },
  { templateId: 'boss_iron_golem',     name: '주간 현상금: 철 골렘',       metric: 'bossDamage:iron_golem',     target: [3000, 6500], baseSilver: 900,  silverPer: 0.12, baseExp: 450, expPer: 0.06, itemId: 'iron_golem_core' }
];

var TEMPLATE_BY_ID = {};
DAILY_TEMPLATES.concat(WEEKLY_BOSSES).forEach(function (t) { TEMPLATE_BY_ID[t.templateId] = t; });

/* ---------------- 내부 유틸 ---------------- */

function isFiniteNumber(v) { return typeof v === 'number' && isFinite(v); }

function toIdSet(listOrMap) {
  var set = {};
  if (Array.isArray(listOrMap)) {
    listOrMap.forEach(function (id) { if (typeof id === 'string' && id) set[id] = true; });
  } else if (listOrMap && typeof listOrMap === 'object') {
    Object.keys(listOrMap).forEach(function (id) { if (listOrMap[id]) set[id] = true; });
  }
  return set;
}

/* RNG 양쪽 호환: 함수 rng() / 엔진 형식 { next() }. 없거나 잘못되면 null. */
function rollFloat(rng) {
  var v = null;
  if (typeof rng === 'function') v = rng();
  else if (rng && typeof rng.next === 'function') v = rng.next();
  if (!isFiniteNumber(v)) return null;
  if (v < 0) return 0;
  if (v >= 1) return 0.999999999;
  return v;
}

/* 문자열 시드 해시(FNV-1a) + mulberry32: 같은 입력이면 항상 같은 수열. */
function hashString(str) {
  var h = 0x811c9dc5;
  for (var i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function seededRng(seedString) {
  var a = hashString(seedString);
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    var t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* opts.rng 가 있으면 그걸(양쪽 형식), 없으면 날짜+시드 파생 RNG 를 쓴다. */
function resolveRng(opts, seedBasis) {
  var rng = opts && typeof opts === 'object' ? opts.rng : null;
  if (typeof rng === 'function' || (rng && typeof rng.next === 'function')) {
    return function () {
      var v = rollFloat(rng);
      return v === null ? 0 : v;
    };
  }
  var seed = opts && typeof opts === 'object' && opts.seed !== undefined && opts.seed !== null
    ? String(opts.seed) : 'guild';
  return seededRng(seedBasis + '|' + seed);
}

function pickInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

/* ---------------- 달력 연산 (순수, 시간대 무관) ---------------- */

function isLeapYear(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function daysInMonth(y, m) {
  return [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

/* 'YYYY-MM-DD' 를 검증해 {y, m, d} 로. 형식/실존하지 않는 날짜는 null. */
function parseDate(dateStr) {
  if (typeof dateStr !== 'string') return null;
  var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return null;
  var y = parseInt(match[1], 10);
  var m = parseInt(match[2], 10);
  var d = parseInt(match[3], 10);
  if (m < 1 || m > 12) return null;
  if (d < 1 || d > daysInMonth(y, m)) return null;
  return { y: y, m: m, d: d };
}

function formatDate(y, m, d) {
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  return y + '-' + pad(m) + '-' + pad(d);
}

/* civil 날짜 -> 일련번호(Howard Hinnant 알고리즘). 역변환과 쌍을 이룬다. */
function daysFromCivil(y, m, d) {
  var yy = m <= 2 ? y - 1 : y;
  var era = Math.floor(yy / 400);
  var yoe = yy - era * 400;
  var mp = m > 2 ? m - 3 : m + 9;
  var doy = Math.floor((153 * mp + 2) / 5) + d - 1;
  var doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function civilFromDays(z) {
  var zz = z + 719468;
  var era = Math.floor(zz / 146097);
  var doe = zz - era * 146097;
  var yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  var y = yoe + era * 400;
  var doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  var mp = Math.floor((5 * doy + 2) / 153);
  var d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  var m = mp < 10 ? mp + 3 : mp - 9;
  return { y: m <= 2 ? y + 1 : y, m: m, d: d };
}

function addDays(dateStr, n) {
  var p = parseDate(dateStr);
  if (!p || !isFiniteNumber(n)) return null;
  var c = civilFromDays(daysFromCivil(p.y, p.m, p.d) + Math.floor(n));
  return formatDate(c.y, c.m, c.d);
}

/* 요일: 0=월 ... 6=일. 1970-01-01(목요일)이 일련번호 0이다. */
function weekdayMon0(dateStr) {
  var p = parseDate(dateStr);
  if (!p) return null;
  var z = daysFromCivil(p.y, p.m, p.d);
  return ((z + 3) % 7 + 7) % 7;
}

/* 그 날짜가 속한 주의 월요일 날짜 = 주간 현상금의 주 식별자.
 * 일요일은 전날 월요일이 아니라 그 주 월요일에 속한다. */
function weekKeyOf(dateStr) {
  var wd = weekdayMon0(dateStr);
  if (wd === null) return null;
  return addDays(dateStr, -wd);
}

/* ---------------- 현상금 생성 ---------------- */

function buildBounty(period, date, weekKey, template, rng) {
  var target = pickInt(rng, template.target[0], template.target[1]);
  var silver = Math.min(
    Math.floor(template.baseSilver + template.silverPer * target),
    REWARD_CAPS.silver
  );
  var exp = Math.min(
    Math.floor(template.baseExp + template.expPer * target),
    REWARD_CAPS.exp
  );
  var bounty = {
    id: period + ':' + (period === 'weekly' ? weekKey : date) + ':' + template.templateId,
    period: period,
    date: date,
    templateId: template.templateId,
    name: template.name,
    metric: template.metric,
    target: target,
    reward: {
      silver: silver,
      exp: exp,
      itemId: template.itemId || null
    }
  };
  if (period === 'weekly') bounty.weekKey = weekKey;
  return bounty;
}

/* 일일 현상금 3종: 서로 다른 템플릿을 날짜+시드로 뽑는다.
 * 잘못된 날짜면 빈 배열. 같은 날짜+시드면 항상 같은 3종(재현성). */
function generateDaily(dateStr, opts) {
  if (!parseDate(dateStr)) return [];
  var rng = resolveRng(opts, 'daily|' + dateStr);
  var indices = DAILY_TEMPLATES.map(function (_, i) { return i; });
  /* Fisher-Yates 부분 셔플로 앞 DAILY_COUNT 개만 확정한다. */
  for (var i = 0; i < DAILY_COUNT; i++) {
    var j = i + Math.floor(rng() * (indices.length - i));
    var tmp = indices[i]; indices[i] = indices[j]; indices[j] = tmp;
  }
  return indices.slice(0, DAILY_COUNT).map(function (idx) {
    return buildBounty('daily', dateStr, null, DAILY_TEMPLATES[idx], rng);
  });
}

/* 주간 보스 현상금 1종: 같은 주(월~일) 어느 날 불러도 같은 보스·같은 id.
 * 잘못된 날짜면 null. */
function generateWeekly(dateStr, opts) {
  var weekKey = weekKeyOf(dateStr);
  if (!weekKey) return null;
  var rng = resolveRng(opts, 'weekly|' + weekKey);
  var idx = Math.floor(rng() * WEEKLY_BOSSES.length);
  if (idx >= WEEKLY_BOSSES.length) idx = WEEKLY_BOSSES.length - 1;
  return buildBounty('weekly', dateStr, weekKey, WEEKLY_BOSSES[idx], rng);
}

/* ---------------- 상태 정규화 ----------------
 * 중복 claimed id, 음수/NaN 진행도, 형식이 깨진 id 를 걸러낸 정규형을 만든다.
 * 이어하기로 같은 기록을 몇 번 다시 읽어도 수령 상태가 되살아나지 않는다.
 */
var BOUNTY_ID_RE = /^(daily|weekly):(\d{4}-\d{2}-\d{2}):([a-z0-9_]+)$/;

function isValidBountyId(id) {
  if (typeof id !== 'string') return false;
  var match = BOUNTY_ID_RE.exec(id);
  if (!match) return false;
  if (!parseDate(match[2])) return false;
  var template = TEMPLATE_BY_ID[match[3]];
  if (!template) return false;
  /* 일일 id 에 보스 템플릿, 주간 id 에 일일 템플릿이 섞인 기록은 버린다. */
  var isBoss = WEEKLY_BOSSES.indexOf(template) !== -1;
  return match[1] === 'weekly' ? isBoss : !isBoss;
}

/* 원장 항목 'bountyId|battleId': 현상금 id 에는 '|' 가 없으므로 첫 '|' 로 가른다.
 * 같은 전투라도 현상금이 다르면 각각 한 번씩 집계될 수 있고(처치+승리 등),
 * 같은 현상금에 같은 전투를 반복 제출하는 것만 차단된다. */
function battleLedgerKey(bountyId, battleId) {
  return bountyId + '|' + battleId;
}

function isValidConsumedBattle(entry) {
  if (typeof entry !== 'string') return false;
  var sep = entry.indexOf('|');
  if (sep <= 0 || sep === entry.length - 1) return false;
  return isValidBountyId(entry.slice(0, sep));
}

function normalizeState(state) {
  var s = (state && typeof state === 'object') ? state : {};
  var claimedSet = toIdSet(s.claimed);
  var claimed = Object.keys(claimedSet).filter(isValidBountyId).sort();

  var consumedSet = toIdSet(s.consumedBattles);
  var consumedBattles = Object.keys(consumedSet).filter(isValidConsumedBattle).sort();

  var progress = {};
  if (s.progress && typeof s.progress === 'object') {
    Object.keys(s.progress).forEach(function (id) {
      if (!isValidBountyId(id)) return;
      var n = s.progress[id];
      if (isFiniteNumber(n) && n > 0) progress[id] = Math.floor(n);
    });
  }
  return { progress: progress, claimed: claimed, consumedBattles: consumedBattles };
}

function createState() {
  return { progress: {}, claimed: [], consumedBattles: [] };
}

function isKnownBounty(bounty) {
  if (!bounty || typeof bounty !== 'object') return false;
  if (!isValidBountyId(bounty.id)) return false;
  var parts = bounty.id.split(':');
  if (parts[2] !== bounty.templateId) return false;
  if (parts[0] !== bounty.period) return false;
  if (!parseDate(bounty.date)) return false;
  /* id 에 박힌 날짜와 bounty 의 날짜/주 식별자가 어긋난 위조 객체는 거부한다.
   * 그래야 날짜를 바꿔 같은 id 를 재수령하는 우회가 생기지 않는다. */
  if (bounty.period === 'daily' && bounty.date !== parts[1]) return false;
  if (bounty.period === 'weekly'
    && (bounty.weekKey !== parts[1] || weekKeyOf(bounty.date) !== parts[1])) return false;
  return isFiniteNumber(bounty.target) && bounty.target > 0;
}

/* ---------------- 진행도 ----------------
 * 음수/NaN/미지 현상금은 무변화. 목표 초과분은 목표에서 멈춘다.
 * 이미 수령한 현상금은 진행도가 다시 쌓이지 않는다.
 *
 * 전투 지표는 전투 이벤트 없이 집계할 수 없다(우회 차단): recordProgress 에
 * 전투 현상금을 amount 만으로 넣으면 무변경이며, opts 에 { battleId, success }
 * 를 주거나 recordBattleProgress 를 써야 한다.
 */
function isBattleMetric(metric) {
  return typeof metric === 'string' &&
    (metric === 'battleWins' ||
     metric.indexOf('kills:') === 0 ||
     metric.indexOf('bossDamage:') === 0);
}

function recordProgress(state, bounty, amount, opts) {
  var next = normalizeState(state);
  if (!isKnownBounty(bounty)) return next;
  if (!isFiniteNumber(amount) || amount <= 0) return next;
  if (next.claimed.indexOf(bounty.id) !== -1) return next;
  if (isBattleMetric(bounty.metric)) {
    var event = (opts && typeof opts === 'object') ? opts : {};
    return recordBattleProgress(next, bounty, {
      battleId: event.battleId,
      success: event.success,
      metric: event.metric,
      amount: amount
    }).state;
  }
  var target = Math.floor(bounty.target);
  var current = next.progress[bounty.id] || 0;
  next.progress[bounty.id] = Math.min(current + Math.floor(amount), target);
  return next;
}

/*
 * 전투 1건의 결과를 현상금에 집계한다. event = { battleId, success, amount?, metric? }
 *  - 실제 성공(success === true) 이벤트만 진행도를 올린다.
 *  - 형식이 갖춰진 전투(성공/실패 모두)는 원장(consumedBattles)에 소비 기록이
 *    남는다. 같은 (현상금, 전투 id) 재제출은 duplicate 로 무변경/미집계이며,
 *    실패한 전투를 성공으로 뒤집어 다시 내는 것도 막힌다.
 *  - 형식 오류(battleId 없음, success 비불리언, metric 불일치, 잘못된 amount,
 *    미지/수령완료 현상금)는 기록을 남기지 않아 고친 이벤트를 다시 낼 수 있다.
 * 반환: { state, applied, duplicate, reason, progressAdded }
 */
function recordBattleProgress(state, bounty, event) {
  var next = normalizeState(state);
  function reject(reason) {
    return { state: next, applied: false, duplicate: false, reason: reason, progressAdded: 0 };
  }
  if (!isKnownBounty(bounty)) return reject('unknown_bounty');
  if (!isBattleMetric(bounty.metric)) return reject('not_battle_bounty');
  if (!event || typeof event !== 'object') return reject('invalid_event');
  if (typeof event.battleId !== 'string' || !event.battleId) return reject('missing_battle_id');
  var key = battleLedgerKey(bounty.id, event.battleId);
  if (next.consumedBattles.indexOf(key) !== -1) {
    return { state: next, applied: false, duplicate: true, reason: 'duplicate_battle', progressAdded: 0 };
  }
  if (typeof event.success !== 'boolean') return reject('invalid_event');
  if (event.metric !== undefined && event.metric !== bounty.metric) return reject('metric_mismatch');
  var amount = (event.amount === undefined) ? 1 : event.amount;
  if (!isFiniteNumber(amount) || Math.floor(amount) < 1) return reject('invalid_amount');
  if (next.claimed.indexOf(bounty.id) !== -1) return reject('already_claimed');

  /* 여기부터는 실제 전투 1건으로 소비한다(실패 포함). */
  next.consumedBattles.push(key);
  next.consumedBattles.sort();
  if (event.success !== true) {
    return { state: next, applied: false, duplicate: false, reason: 'battle_not_successful', progressAdded: 0 };
  }
  var target = Math.floor(bounty.target);
  var current = next.progress[bounty.id] || 0;
  var updated = Math.min(current + Math.floor(amount), target);
  next.progress[bounty.id] = updated;
  return {
    state: next,
    applied: true,
    duplicate: false,
    reason: null,
    progressAdded: updated - current
  };
}

function bountyStatus(state, bounty) {
  var s = normalizeState(state);
  if (!isKnownBounty(bounty)) return null;
  var target = Math.floor(bounty.target);
  var progress = Math.min(s.progress[bounty.id] || 0, target);
  var claimed = s.claimed.indexOf(bounty.id) !== -1;
  return {
    id: bounty.id,
    progress: progress,
    target: target,
    remaining: target - progress,
    rate: target > 0 ? progress / target : 1,
    complete: progress >= target,
    claimed: claimed,
    claimable: progress >= target && !claimed
  };
}

function listWithStatus(state, bounties) {
  if (!Array.isArray(bounties)) return [];
  return bounties.map(function (b) {
    return { bounty: b, status: bountyStatus(state, b) };
  }).filter(function (entry) { return entry.status !== null; });
}

/* ---------------- 보상 수령 (멱등) ----------------
 * 완료 + 미수령일 때만 보상을 돌려주고 claimed 에 id 를 남긴다.
 * 같은 날짜 id 로 다시 부르거나, 저장 기록을 다시 읽어 불러도
 * already_claimed 로 차단되어 보상이 두 번 나가지 않는다.
 * opts.today 를 주면 기간이 지난 현상금 수령을 expired 로 막는다
 * (일일: 날짜가 지남, 주간: 주가 지남). 미래 날짜 현상금도 막는다.
 */
function claimReward(state, bounty, opts) {
  var next = normalizeState(state);
  var empty = { silver: 0, exp: 0, itemId: null };
  if (!isKnownBounty(bounty)) {
    return { state: next, claimed: false, reason: 'unknown_bounty', reward: empty };
  }
  if (next.claimed.indexOf(bounty.id) !== -1) {
    return { state: next, claimed: false, reason: 'already_claimed', reward: empty };
  }
  var today = opts && typeof opts === 'object' ? opts.today : null;
  if (today !== null && today !== undefined) {
    if (!parseDate(today)) {
      return { state: next, claimed: false, reason: 'invalid_date', reward: empty };
    }
    var bountyPeriodKey = bounty.period === 'weekly' ? bounty.weekKey : bounty.date;
    var todayPeriodKey = bounty.period === 'weekly' ? weekKeyOf(today) : today;
    if (bountyPeriodKey < todayPeriodKey) {
      return { state: next, claimed: false, reason: 'expired', reward: empty };
    }
    if (bountyPeriodKey > todayPeriodKey) {
      return { state: next, claimed: false, reason: 'not_yet_active', reward: empty };
    }
  }
  var status = bountyStatus(next, bounty);
  if (!status.complete) {
    return { state: next, claimed: false, reason: 'incomplete', reward: empty };
  }
  next.claimed.push(bounty.id);
  next.claimed.sort();
  var reward = bounty.reward && typeof bounty.reward === 'object' ? bounty.reward : {};
  return {
    state: next,
    claimed: true,
    reason: 'ok',
    reward: {
      silver: isFiniteNumber(reward.silver)
        ? Math.max(0, Math.min(Math.floor(reward.silver), REWARD_CAPS.silver)) : 0,
      exp: isFiniteNumber(reward.exp)
        ? Math.max(0, Math.min(Math.floor(reward.exp), REWARD_CAPS.exp)) : 0,
      itemId: typeof reward.itemId === 'string' ? reward.itemId : null
    }
  };
}

/* 기간 판정 도우미: 현상금이 today 기준 활성/만료/미래인지. */
function periodState(bounty, today) {
  if (!isKnownBounty(bounty) || !parseDate(today)) return null;
  var bountyPeriodKey = bounty.period === 'weekly' ? bounty.weekKey : bounty.date;
  var todayPeriodKey = bounty.period === 'weekly' ? weekKeyOf(today) : today;
  if (bountyPeriodKey < todayPeriodKey) return 'expired';
  if (bountyPeriodKey > todayPeriodKey) return 'future';
  return 'active';
}

export {
  DAILY_COUNT, REWARD_CAPS, DAILY_TEMPLATES, WEEKLY_BOSSES,
  parseDate, addDays, weekdayMon0, weekKeyOf,
  generateDaily, generateWeekly, createState, normalizeState,
  isValidBountyId, isBattleMetric, recordProgress, recordBattleProgress,
  bountyStatus, listWithStatus, claimReward, periodState,
  rollFloat, hashString
};
export const GuildDailyBounties = Object.freeze({
  DAILY_COUNT, REWARD_CAPS, DAILY_TEMPLATES, WEEKLY_BOSSES,
  parseDate, addDays, weekdayMon0, weekKeyOf,
  generateDaily, generateWeekly, createState, normalizeState,
  isValidBountyId, isBattleMetric, recordProgress, recordBattleProgress,
  bountyStatus, listWithStatus, claimReward, periodState,
  rollFloat, hashString
});
export default GuildDailyBounties;
