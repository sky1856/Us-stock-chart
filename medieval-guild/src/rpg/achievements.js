// ES module (본체 브라우저 import 기준). 전역(window) 노출 없음.
/*
 * achievements.js — 잿빛 길드 업적·도감·영구 패시브 보너스 (순수 모듈)
 *
 * 규칙:
 *  - DOM 접근 없음, Math.random 없음. 난수가 필요한 곳은 호출자가 주입한
 *    RNG 만 사용하며, 함수형 rng() 와 엔진 형식 { next() } 를 모두 받는다.
 *  - 모든 함수는 순수 함수다. 입력 state/stats 를 변형하지 않고 새 객체를 돌려준다.
 *  - 영구 보너스는 "해금된 업적 id 집합"에서 매번 파생 계산한다.
 *    같은 기록을 다시 읽거나 evaluate 를 다시 돌려도 보너스가 중복 누적되지 않는다.
 *  - 보너스 합산에는 종류별 상한(BONUS_CAPS)이 있다. 특히 드롭률/은화 보너스는
 *    업적을 전부 모아도 상한을 넘지 않는다.
 *
 * state 형태 (저장/복원 대상):
 *   {
 *     unlocked: ['first_blood', ...] 또는 { first_blood: true, ... },
 *     monsters: { monsterId: 처치/조우 횟수, ... },
 *     legends:  ['legendId', ...] 또는 { legendId: true, ... }
 *   }
 * 어떤 형태로 들어와도 normalizeState 가 중복 없는 정규형으로 바꾼다.
 *
 * stats 형태 (호출자가 누적 기록을 넘긴다, 전부 선택):
 *   { kills, bossKills, questsDone, tradesDone, silverEarned, silverHeld,
 *     daysSurvived, companions, legendItems, maxCombo, deaths, escapes,
 *     escortDone, rumorsHeard }
 * 도감 지표(monsterTypes/legendTypes/codexRate)와 업적 수(achievementCount)는
 * stats 가 아니라 state 에서 파생하므로 기록이 어긋나도 수집률이 부풀지 않는다.
 */

var BONUS_KEYS = ['atk', 'def', 'hp', 'expRate', 'dropRate', 'silverRate', 'critRate'];

/* 영구 패시브 보너스 합산 상한. raw 합이 이를 넘어도 capped 값은 여기서 멈춘다. */
var BONUS_CAPS = {
  atk: 30,
  def: 30,
  hp: 200,
  expRate: 0.30,
  dropRate: 0.15,
  silverRate: 0.30,
  critRate: 0.10
};

/* ---------------- 도감 카탈로그 ---------------- */

var MONSTERS = [
  { id: 'ash_rat',        name: '잿빛 쥐',       tier: 1 },
  { id: 'sewer_slime',    name: '하수구 슬라임', tier: 1 },
  { id: 'wild_dog',       name: '들개 무리',     tier: 1 },
  { id: 'grave_bat',      name: '묘지 박쥐',     tier: 1 },
  { id: 'bandit_scout',   name: '산적 정찰병',   tier: 2 },
  { id: 'bog_lurker',     name: '늪지 잠복자',   tier: 2 },
  { id: 'stone_imp',      name: '돌 임프',       tier: 2 },
  { id: 'plague_crow',    name: '역병 까마귀',   tier: 2 },
  { id: 'bandit_brute',   name: '산적 거한',     tier: 3 },
  { id: 'crypt_skeleton', name: '지하묘 해골',   tier: 3 },
  { id: 'ember_wolf',     name: '불씨 늑대',     tier: 3 },
  { id: 'mire_hag',       name: '진창 마녀',     tier: 3 },
  { id: 'iron_golem',     name: '철 골렘',       tier: 4 },
  { id: 'ash_wraith',     name: '잿빛 망령',     tier: 4 },
  { id: 'dune_manticore', name: '사구 만티코어', tier: 4 },
  { id: 'frost_revenant', name: '서리 원귀',     tier: 4 },
  { id: 'guild_traitor',  name: '길드 배신자',   tier: 5 },
  { id: 'salt_serpent',   name: '소금 뱀',       tier: 5 },
  { id: 'abyss_merchant', name: '심연의 상인',   tier: 5 },
  { id: 'gray_dragon',    name: '잿빛 용',       tier: 5 }
];

var LEGENDS = [
  { id: 'legend_salt_crown',   name: '소금 왕관' },
  { id: 'legend_ash_ledger',   name: '잿빛 원장' },
  { id: 'legend_silent_bell',  name: '침묵의 종' },
  { id: 'legend_first_coin',   name: '첫 번째 은화' },
  { id: 'legend_gray_map',     name: '잿빛 지도' },
  { id: 'legend_broken_oath',  name: '깨진 맹세' },
  { id: 'legend_ember_throne', name: '불씨 왕좌' },
  { id: 'legend_last_caravan', name: '마지막 대상' },
  { id: 'legend_abyss_scale',  name: '심연의 저울' },
  { id: 'legend_nameless',     name: '이름 없는 자' }
];

var MONSTER_IDS = {};
MONSTERS.forEach(function (m) { MONSTER_IDS[m.id] = true; });
var LEGEND_IDS = {};
LEGENDS.forEach(function (l) { LEGEND_IDS[l.id] = true; });

/* ---------------- 업적 카탈로그 (37종) ----------------
 * bonus 는 해금 시 영구 패시브로 합산된다(상한 적용).
 * metric 은 stats 키이거나 state 파생 지표(monsterTypes/legendTypes/
 * codexRate/achievementCount)다.
 */
var ACHIEVEMENTS = [
  /* 전투 */
  { id: 'first_blood',    name: '첫 피',          category: 'combat', metric: 'kills',      threshold: 1,    bonus: { atk: 1 } },
  { id: 'hunter_50',      name: '사냥꾼',         category: 'combat', metric: 'kills',      threshold: 50,   bonus: { atk: 2 } },
  { id: 'hunter_200',     name: '숙련 사냥꾼',    category: 'combat', metric: 'kills',      threshold: 200,  bonus: { atk: 3, critRate: 0.01 } },
  { id: 'hunter_1000',    name: '전설의 사냥꾼',  category: 'combat', metric: 'kills',      threshold: 1000, bonus: { atk: 5, critRate: 0.02 } },
  { id: 'boss_1',         name: '거물을 쓰러뜨리다', category: 'combat', metric: 'bossKills', threshold: 1,   bonus: { hp: 20 } },
  { id: 'boss_10',        name: '거물 사냥꾼',    category: 'combat', metric: 'bossKills',  threshold: 10,   bonus: { atk: 4, hp: 30 } },
  { id: 'boss_30',        name: '심연을 마주하다', category: 'combat', metric: 'bossKills', threshold: 30,   bonus: { atk: 6, def: 4 } },
  { id: 'combo_5',        name: '연속 베기',      category: 'combat', metric: 'maxCombo',   threshold: 5,    bonus: { critRate: 0.01 } },
  { id: 'combo_12',       name: '폭풍 같은 검',   category: 'combat', metric: 'maxCombo',   threshold: 12,   bonus: { critRate: 0.02, atk: 2 } },
  { id: 'survivor',       name: '죽음 문턱에서',  category: 'combat', metric: 'deaths',     threshold: 1,    bonus: { def: 2, hp: 20 } },
  { id: 'escape_artist',  name: '발 빠른 자',     category: 'combat', metric: 'escapes',    threshold: 20,   bonus: { def: 3 } },

  /* 의뢰·호위 */
  { id: 'quest_1',        name: '첫 의뢰',        category: 'quest', metric: 'questsDone',  threshold: 1,    bonus: { expRate: 0.02 } },
  { id: 'quest_25',       name: '길드의 일꾼',    category: 'quest', metric: 'questsDone',  threshold: 25,   bonus: { expRate: 0.03, silverRate: 0.02 } },
  { id: 'quest_100',      name: '길드의 기둥',    category: 'quest', metric: 'questsDone',  threshold: 100,  bonus: { expRate: 0.05, silverRate: 0.03 } },
  { id: 'escort_10',      name: '믿음직한 호위',  category: 'quest', metric: 'escortDone',  threshold: 10,   bonus: { def: 3, silverRate: 0.02 } },
  { id: 'escort_50',      name: '대상단의 방패',  category: 'quest', metric: 'escortDone',  threshold: 50,   bonus: { def: 5, hp: 40 } },

  /* 거래·재화 */
  { id: 'trade_1',        name: '첫 거래',        category: 'trade', metric: 'tradesDone',  threshold: 1,    bonus: { silverRate: 0.02 } },
  { id: 'trade_50',       name: '흥정의 달인',    category: 'trade', metric: 'tradesDone',  threshold: 50,   bonus: { silverRate: 0.04 } },
  { id: 'trade_300',      name: '시장의 지배자',  category: 'trade', metric: 'tradesDone',  threshold: 300,  bonus: { silverRate: 0.06, dropRate: 0.02 } },
  { id: 'rich_1000',      name: '은화 주머니',    category: 'trade', metric: 'silverHeld',  threshold: 1000, bonus: { silverRate: 0.02 } },
  { id: 'rich_10000',     name: '부유한 상인',    category: 'trade', metric: 'silverHeld',  threshold: 10000, bonus: { silverRate: 0.04, hp: 30 } },
  { id: 'earned_50000',   name: '은화의 강',      category: 'trade', metric: 'silverEarned', threshold: 50000, bonus: { silverRate: 0.06 } },
  { id: 'earned_200000',  name: '심연의 금고',    category: 'trade', metric: 'silverEarned', threshold: 200000, bonus: { silverRate: 0.08, dropRate: 0.03 } },

  /* 도감 */
  { id: 'codex_mon_5',    name: '몬스터 관찰자',  category: 'codex', metric: 'monsterTypes', threshold: 5,   bonus: { dropRate: 0.01 } },
  { id: 'codex_mon_12',   name: '몬스터 연구자',  category: 'codex', metric: 'monsterTypes', threshold: 12,  bonus: { dropRate: 0.02, atk: 2 } },
  { id: 'codex_mon_all',  name: '몬스터 도감 완성', category: 'codex', metric: 'monsterTypes', threshold: MONSTERS.length, bonus: { dropRate: 0.04, critRate: 0.02 } },
  { id: 'codex_leg_1',    name: '전설의 목격자',  category: 'codex', metric: 'legendTypes', threshold: 1,    bonus: { expRate: 0.03 } },
  { id: 'codex_leg_5',    name: '전설 수집가',    category: 'codex', metric: 'legendTypes', threshold: 5,    bonus: { dropRate: 0.03, expRate: 0.04 } },
  { id: 'codex_leg_all',  name: '전설 도감 완성', category: 'codex', metric: 'legendTypes', threshold: LEGENDS.length, bonus: { dropRate: 0.05, silverRate: 0.05 } },
  { id: 'legend_item_1',  name: '전설을 손에',    category: 'codex', metric: 'legendItems', threshold: 1,    bonus: { dropRate: 0.02 } },
  { id: 'legend_item_5',  name: '유물 보관자',    category: 'codex', metric: 'legendItems', threshold: 5,    bonus: { dropRate: 0.03, def: 3 } },

  /* 길드 생활 */
  { id: 'days_30',        name: '한 달의 기록',   category: 'guild', metric: 'daysSurvived', threshold: 30,  bonus: { hp: 20, expRate: 0.02 } },
  { id: 'days_180',       name: '반년의 기록',    category: 'guild', metric: 'daysSurvived', threshold: 180, bonus: { hp: 40, def: 3 } },
  { id: 'companions_3',   name: '동료들과 함께',  category: 'guild', metric: 'companions',   threshold: 3,   bonus: { def: 2, expRate: 0.02 } },
  { id: 'rumors_50',      name: '소문의 귀',      category: 'guild', metric: 'rumorsHeard',  threshold: 50,  bonus: { dropRate: 0.02, silverRate: 0.02 } },

  /* 메타 */
  { id: 'ach_10',         name: '업적 수집가',    category: 'meta', metric: 'achievementCount', threshold: 10, bonus: { expRate: 0.03, dropRate: 0.01 } },
  { id: 'ach_25',         name: '업적의 화신',    category: 'meta', metric: 'achievementCount', threshold: 25, bonus: { atk: 3, def: 3, hp: 50, expRate: 0.05 } }
];

var ACHIEVEMENT_BY_ID = {};
ACHIEVEMENTS.forEach(function (a) { ACHIEVEMENT_BY_ID[a.id] = a; });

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

/* RNG 양쪽 호환: 함수 rng() / 엔진 형식 { next() }. 없으면 null. */
function rollFloat(rng) {
  var v = null;
  if (typeof rng === 'function') v = rng();
  else if (rng && typeof rng.next === 'function') v = rng.next();
  if (!isFiniteNumber(v)) return null;
  if (v < 0) return 0;
  if (v >= 1) return 0.999999999;
  return v;
}

/* ---------------- 상태 정규화 ----------------
 * 중복 id, 알 수 없는 업적 id, 음수/NaN 횟수를 걸러낸 정규형을 만든다.
 * 같은 기록을 몇 번 다시 읽어도 결과가 같으므로 보너스 중복이 생기지 않는다.
 */
function normalizeState(state) {
  var s = (state && typeof state === 'object') ? state : {};
  var unlockedSet = toIdSet(s.unlocked);
  var unlocked = Object.keys(unlockedSet).filter(function (id) {
    return !!ACHIEVEMENT_BY_ID[id];
  }).sort();

  var monsters = {};
  if (s.monsters && typeof s.monsters === 'object') {
    Object.keys(s.monsters).forEach(function (id) {
      if (!MONSTER_IDS[id]) return; /* 카탈로그 밖 id 는 수집률에 넣지 않는다 */
      var n = s.monsters[id];
      if (isFiniteNumber(n) && n > 0) monsters[id] = Math.floor(n);
    });
  }

  var legendSet = toIdSet(s.legends);
  var legends = Object.keys(legendSet).filter(function (id) {
    return !!LEGEND_IDS[id];
  }).sort();

  return { unlocked: unlocked, monsters: monsters, legends: legends };
}

function createState() {
  return { unlocked: [], monsters: {}, legends: [] };
}

/* ---------------- 도감 기록 ---------------- */

function recordMonster(state, monsterId, count) {
  var next = normalizeState(state);
  if (!MONSTER_IDS[monsterId]) return next;
  var add = isFiniteNumber(count) && count > 0 ? Math.floor(count) : 1;
  next.monsters[monsterId] = (next.monsters[monsterId] || 0) + add;
  return next;
}

function recordLegend(state, legendId) {
  var next = normalizeState(state);
  if (!LEGEND_IDS[legendId]) return next;
  if (next.legends.indexOf(legendId) === -1) {
    next.legends.push(legendId);
    next.legends.sort();
  }
  return next;
}

function codexProgress(state) {
  var s = normalizeState(state);
  var monsterSeen = Object.keys(s.monsters).length;
  var legendSeen = s.legends.length;
  var totalSeen = monsterSeen + legendSeen;
  var total = MONSTERS.length + LEGENDS.length;
  return {
    monsters: { seen: monsterSeen, total: MONSTERS.length, rate: monsterSeen / MONSTERS.length },
    legends: { seen: legendSeen, total: LEGENDS.length, rate: legendSeen / LEGENDS.length },
    overall: { seen: totalSeen, total: total, rate: totalSeen / total }
  };
}

/* ---------------- 지표 ---------------- */

function metricValue(state, stats, metric) {
  var s = normalizeState(state);
  if (metric === 'monsterTypes') return Object.keys(s.monsters).length;
  if (metric === 'legendTypes') return s.legends.length;
  if (metric === 'codexRate') return codexProgress(s).overall.rate;
  if (metric === 'achievementCount') return s.unlocked.length;
  var v = stats && typeof stats === 'object' ? stats[metric] : undefined;
  return isFiniteNumber(v) && v > 0 ? v : 0;
}

/* ---------------- 업적 판정 (멱등) ----------------
 * stats 를 보고 새로 달성한 업적만 newlyUnlocked 로 돌려준다.
 * 반환된 state 로 같은 stats 를 다시 evaluate 하면 newlyUnlocked 는 비어 있고
 * passiveBonuses 도 동일하다(재읽기 중복 없음).
 * 메타 업적(achievementCount)은 이번 판정 시작 시점의 해금 수로 판정한다.
 * 한 번의 evaluate 안에서 연쇄 해금으로 부풀지 않으며, 다음 evaluate 에서 잡힌다.
 */
function evaluate(state, stats) {
  var s = normalizeState(state);
  var unlockedSet = toIdSet(s.unlocked);
  var newlyUnlocked = [];
  ACHIEVEMENTS.forEach(function (a) {
    if (unlockedSet[a.id]) return;
    if (metricValue(s, stats, a.metric) >= a.threshold) {
      newlyUnlocked.push(a.id);
    }
  });
  newlyUnlocked.forEach(function (id) { unlockedSet[id] = true; });
  var next = {
    unlocked: Object.keys(unlockedSet).sort(),
    monsters: s.monsters,
    legends: s.legends
  };
  return { state: next, newlyUnlocked: newlyUnlocked };
}

/* ---------------- 영구 패시브 보너스 합산 (상한 적용) ----------------
 * 해금 집합에서 파생 계산하므로 중복 id 가 있어도 한 번만 더해진다.
 * 반환: { atk, def, hp, expRate, dropRate, silverRate, critRate, raw: {...}, caps }
 * 앞쪽 값이 실제 적용값(상한 적용 후), raw 는 상한 전 합이다.
 */
function passiveBonuses(state) {
  var s = normalizeState(state);
  var raw = {};
  BONUS_KEYS.forEach(function (k) { raw[k] = 0; });
  s.unlocked.forEach(function (id) {
    var bonus = ACHIEVEMENT_BY_ID[id].bonus || {};
    BONUS_KEYS.forEach(function (k) {
      if (isFiniteNumber(bonus[k])) raw[k] += bonus[k];
    });
  });
  var out = { raw: raw, caps: Object.assign({}, BONUS_CAPS) };
  BONUS_KEYS.forEach(function (k) {
    out[k] = Math.min(raw[k], BONUS_CAPS[k]);
  });
  return out;
}

/* 은화 획득량에 보너스 적용. 음수/NaN 입력은 0 으로 본다. */
function applySilverBonus(amount, bonuses) {
  var base = isFiniteNumber(amount) && amount > 0 ? amount : 0;
  var rate = bonuses && isFiniteNumber(bonuses.silverRate) ? bonuses.silverRate : 0;
  rate = Math.max(0, Math.min(rate, BONUS_CAPS.silverRate));
  return Math.floor(base * (1 + rate));
}

/* 드롭률에 보너스 적용. 최종 확률은 [0, 0.95] 로 클램프한다. */
function applyDropRate(baseRate, bonuses) {
  var base = isFiniteNumber(baseRate) ? baseRate : 0;
  var bonus = bonuses && isFiniteNumber(bonuses.dropRate) ? bonuses.dropRate : 0;
  bonus = Math.max(0, Math.min(bonus, BONUS_CAPS.dropRate));
  return Math.max(0, Math.min(base + bonus, 0.95));
}

/* ---------------- 표시용 진행도 ---------------- */

function achievementProgress(state, stats) {
  var s = normalizeState(state);
  var unlockedSet = toIdSet(s.unlocked);
  return ACHIEVEMENTS.map(function (a) {
    var current = metricValue(s, stats, a.metric);
    return {
      id: a.id,
      name: a.name,
      category: a.category,
      metric: a.metric,
      threshold: a.threshold,
      current: Math.min(current, a.threshold),
      rate: a.threshold > 0 ? Math.min(current / a.threshold, 1) : 1,
      unlocked: !!unlockedSet[a.id],
      bonus: Object.assign({}, a.bonus)
    };
  });
}

/* 아직 못 딴 업적 중 하나를 골라 추천한다. RNG 가 없으면 카탈로그 순서 첫 번째.
 * 전부 해금했으면 null. */
function featuredAchievement(state, rng) {
  var s = normalizeState(state);
  var unlockedSet = toIdSet(s.unlocked);
  var locked = ACHIEVEMENTS.filter(function (a) { return !unlockedSet[a.id]; });
  if (locked.length === 0) return null;
  var roll = rollFloat(rng);
  var idx = roll === null ? 0 : Math.floor(roll * locked.length);
  if (idx >= locked.length) idx = locked.length - 1;
  return locked[idx];
}

/* ---- 통합 기준 API (#83 단일화) ----
 * 본체는 named import 로 가져간다:
 *   import { evaluate, passiveBonuses } from './achievements.js';
 * #78 합본의 같은 경로 구현은 통합 시 제외하고, 아래 호환 이름은
 * #78 호출부가 이 파일 하나로 옮겨올 수 있게 같은 카탈로그 기준으로 제공한다.
 */
function getAchievement(id) { return ACHIEVEMENT_BY_ID[id] || null; }
function evaluateAchievements(stats, unlockedIds) {
  var r = evaluate({ unlocked: unlockedIds || [], monsters: {}, legends: [] }, stats || {});
  return { newly: r.newlyUnlocked, unlockedIds: r.state.unlocked };
}
function achievementBonus(unlockedIds) {
  var b = passiveBonuses({ unlocked: unlockedIds || [], monsters: {}, legends: [] });
  var out = {};
  BONUS_KEYS.forEach(function (k) { out[k] = b[k]; });
  return out;
}
function collectionRate(collectedIds, totalIds) {
  var total = {};
  (totalIds || []).forEach(function (id) { total[id] = true; });
  var totalCount = Object.keys(total).length;
  if (!totalCount) return { pct: 0, collected: 0, total: 0 };
  var got = {};
  (collectedIds || []).forEach(function (id) { if (total[id]) got[id] = true; });
  var collected = Object.keys(got).length;
  return { pct: Math.round(collected / totalCount * 1000) / 10, collected: collected, total: totalCount };
}
function combinedBonus(equipBonus, unlockedIds) {
  var out = Object.assign({}, equipBonus || {});
  var bonus = achievementBonus(unlockedIds);
  BONUS_KEYS.forEach(function (k) {
    out[k] = Math.min((isFiniteNumber(out[k]) ? out[k] : 0) + bonus[k], BONUS_CAPS[k]);
  });
  return out;
}

export {
  BONUS_KEYS, BONUS_CAPS, MONSTERS, LEGENDS, ACHIEVEMENTS,
  createState, normalizeState, recordMonster, recordLegend, codexProgress,
  metricValue, evaluate, passiveBonuses, applySilverBonus, applyDropRate,
  achievementProgress, featuredAchievement, rollFloat,
  getAchievement, evaluateAchievements, achievementBonus, collectionRate, combinedBonus
};
export const GuildAchievements = Object.freeze({
  BONUS_KEYS, BONUS_CAPS, MONSTERS, LEGENDS, ACHIEVEMENTS,
  createState, normalizeState, recordMonster, recordLegend, codexProgress,
  metricValue, evaluate, passiveBonuses, applySilverBonus, applyDropRate,
  achievementProgress, featuredAchievement, rollFloat,
  getAchievement, evaluateAchievements, achievementBonus, collectionRate, combinedBonus
});
export default GuildAchievements;
