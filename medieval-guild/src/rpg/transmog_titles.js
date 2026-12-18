'use strict';
/*
 * transmog_titles.js — 잿빛 길드 형상변환·칭호·오라·문장 (순수 모듈, 블록25)
 *
 * 규칙:
 *  - DOM 접근 없음, Math.random 없음. 난수가 필요한 곳은 호출자가 주입한
 *    RNG 만 사용하며, 함수형 rng() 와 엔진 형식 { next() } 를 모두 받는다.
 *  - 모든 함수는 순수 함수다. 입력 state 를 변형하지 않고 새 객체를 돌려준다.
 *  - 해금은 누적 카운터(counters)에서 파생 판정한다. 같은 이벤트를 다시
 *    처리해도(processedEvents 에 같은 id) 카운터·해금·보너스가 중복되지 않는다.
 *  - 명예 보너스는 "지금 장착한 칭호/오라/문장"에서 매번 파생 계산하며
 *    종류별 상한(HONOR_CAPS)을 넘지 않는다. 저장 기록에 중복 id 가 있어도
 *    정규화 단계에서 한 번으로 접힌다.
 *  - 미해금 장착, 미지 슬롯/아이템/이벤트는 상태를 바꾸지 않고 사유를 돌려준다.
 *
 * state 형태 (저장/복원 대상):
 *   {
 *     unlocked: { title: [id..], aura: [id..], crest: [id..] },  // 맵형 {id:true} 도 허용
 *     equipped: { title: id|null, aura: id|null, crest: id|null },
 *     counters: { kills, bossKills, questsDone, tradesDone, escortDone,
 *                 arenaWins, abyssClears, craftsDone, rumorsHeard },
 *     processedEvents: ['eventId', ...]
 *   }
 * 어떤 형태로 들어와도 normalizeState 가 중복·미지 id 없는 정규형으로 바꾼다.
 * 장착 슬롯에 미해금/미지 id 가 들어 있으면 null 로 떨어진다.
 */

var SLOTS = ['title', 'aura', 'crest'];

/* 명예 보너스 합산 상한. raw 합이 이를 넘어도 capped 값은 여기서 멈춘다. */
var HONOR_CAPS = { honorRate: 0.20, prestige: 30 };
var BONUS_KEYS = ['honorRate', 'prestige'];

/* 이벤트 타입 -> 누적 카운터 키. 여기 없는 타입은 미지 이벤트로 거부한다. */
var EVENT_COUNTERS = {
  kill: 'kills',
  boss_kill: 'bossKills',
  quest_done: 'questsDone',
  trade_done: 'tradesDone',
  escort_done: 'escortDone',
  arena_win: 'arenaWins',
  abyss_clear: 'abyssClears',
  craft_done: 'craftsDone',
  rumor_heard: 'rumorsHeard'
};
var COUNTER_KEYS = [
  'kills', 'bossKills', 'questsDone', 'tradesDone', 'escortDone',
  'arenaWins', 'abyssClears', 'craftsDone', 'rumorsHeard'
];

/* ---------------- 카탈로그 ----------------
 * metric/threshold: counters[metric] >= threshold 이면 해금.
 * bonus: 장착 시 명예 보너스에 합산(상한 적용).
 */
var TITLES = [
  { id: 'title_novice',       name: '풋내기 상인',     metric: 'tradesDone',  threshold: 1,    bonus: { honorRate: 0.01, prestige: 1 } },
  { id: 'title_haggler',      name: '흥정꾼',          metric: 'tradesDone',  threshold: 50,   bonus: { honorRate: 0.02, prestige: 2 } },
  { id: 'title_market_lord',  name: '시장의 군주',     metric: 'tradesDone',  threshold: 300,  bonus: { honorRate: 0.04, prestige: 5 } },
  { id: 'title_rat_catcher',  name: '쥐잡이',          metric: 'kills',       threshold: 10,   bonus: { honorRate: 0.01, prestige: 1 } },
  { id: 'title_hunter',       name: '잿빛 사냥꾼',     metric: 'kills',       threshold: 200,  bonus: { honorRate: 0.03, prestige: 4 } },
  { id: 'title_dragonslayer', name: '용살자',          metric: 'bossKills',   threshold: 10,   bonus: { honorRate: 0.05, prestige: 7 } },
  { id: 'title_abyss_walker', name: '심연을 걷는 자',  metric: 'abyssClears', threshold: 5,    bonus: { honorRate: 0.06, prestige: 9 } },
  { id: 'title_quest_runner', name: '의뢰 해결사',     metric: 'questsDone',  threshold: 25,   bonus: { honorRate: 0.02, prestige: 3 } },
  { id: 'title_guild_pillar', name: '길드의 기둥',     metric: 'questsDone',  threshold: 100,  bonus: { honorRate: 0.04, prestige: 6 } },
  { id: 'title_shield',       name: '대상단의 방패',   metric: 'escortDone',  threshold: 50,   bonus: { honorRate: 0.04, prestige: 6 } },
  { id: 'title_arena_champ',  name: '투기장 챔피언',   metric: 'arenaWins',   threshold: 30,   bonus: { honorRate: 0.05, prestige: 8 } },
  { id: 'title_artisan',      name: '명장',            metric: 'craftsDone',  threshold: 100,  bonus: { honorRate: 0.03, prestige: 4 } },
  { id: 'title_rumor_monger', name: '소문의 중심',     metric: 'rumorsHeard', threshold: 50,   bonus: { honorRate: 0.02, prestige: 3 } },
  { id: 'title_ash_legend',   name: '잿빛 전설',       metric: 'kills',       threshold: 1000, bonus: { honorRate: 0.07, prestige: 10 } },
  { id: 'title_abyss_merchant', name: '심연의 상인',   metric: 'abyssClears', threshold: 20,   bonus: { honorRate: 0.08, prestige: 12 } }
];

var AURAS = [
  { id: 'aura_ember',    name: '잿불 오라',     metric: 'kills',       threshold: 50,   bonus: { honorRate: 0.01, prestige: 1 } },
  { id: 'aura_gilded',   name: '금빛 오라',     metric: 'tradesDone',  threshold: 100,  bonus: { honorRate: 0.02, prestige: 2 } },
  { id: 'aura_frost',    name: '서리 오라',     metric: 'escortDone',  threshold: 20,   bonus: { honorRate: 0.02, prestige: 3 } },
  { id: 'aura_storm',    name: '폭풍 오라',     metric: 'arenaWins',   threshold: 10,   bonus: { honorRate: 0.03, prestige: 4 } },
  { id: 'aura_blood',    name: '혈빛 오라',     metric: 'bossKills',   threshold: 5,    bonus: { honorRate: 0.04, prestige: 5 } },
  { id: 'aura_moon',     name: '월광 오라',     metric: 'rumorsHeard', threshold: 100,  bonus: { honorRate: 0.04, prestige: 6 } },
  { id: 'aura_void',     name: '공허 오라',     metric: 'abyssClears', threshold: 10,   bonus: { honorRate: 0.06, prestige: 8 } },
  { id: 'aura_ashen',    name: '잿빛 왕관 오라', metric: 'questsDone', threshold: 200,  bonus: { honorRate: 0.07, prestige: 10 } }
];

var CRESTS = [
  { id: 'crest_coin',     name: '은화 문장',     metric: 'tradesDone',  threshold: 10,   bonus: { honorRate: 0.01, prestige: 1 } },
  { id: 'crest_sword',    name: '검 문장',       metric: 'kills',       threshold: 100,  bonus: { honorRate: 0.02, prestige: 2 } },
  { id: 'crest_shield',   name: '방패 문장',     metric: 'escortDone',  threshold: 10,   bonus: { honorRate: 0.02, prestige: 3 } },
  { id: 'crest_anvil',    name: '모루 문장',     metric: 'craftsDone',  threshold: 50,   bonus: { honorRate: 0.03, prestige: 4 } },
  { id: 'crest_crow',     name: '까마귀 문장',   metric: 'rumorsHeard', threshold: 25,   bonus: { honorRate: 0.03, prestige: 4 } },
  { id: 'crest_lion',     name: '사자 문장',     metric: 'arenaWins',   threshold: 20,   bonus: { honorRate: 0.04, prestige: 6 } },
  { id: 'crest_dragon',   name: '용 문장',       metric: 'bossKills',   threshold: 20,   bonus: { honorRate: 0.05, prestige: 7 } },
  { id: 'crest_abyss',    name: '심연 문장',     metric: 'abyssClears', threshold: 15,   bonus: { honorRate: 0.06, prestige: 9 } }
];

var CATALOGS = { title: TITLES, aura: AURAS, crest: CRESTS };
var ITEM_BY_ID = { title: {}, aura: {}, crest: {} };
SLOTS.forEach(function (slot) {
  CATALOGS[slot].forEach(function (item) { ITEM_BY_ID[slot][item.id] = item; });
});

/* ---------------- 내부 유틸 ---------------- */

function isFiniteNumber(v) { return typeof v === 'number' && isFinite(v); }

function clampCount(v) {
  if (!isFiniteNumber(v) || v <= 0) return 0;
  return Math.floor(v);
}

/* 배열형/맵형 해금 기록을 중복·미지 없는 정렬 배열로 접는다. */
function normalizeUnlocked(slot, raw) {
  var seen = {};
  var out = [];
  function take(id) {
    if (typeof id === 'string' && ITEM_BY_ID[slot][id] && !seen[id]) {
      seen[id] = true;
      out.push(id);
    }
  }
  if (Array.isArray(raw)) raw.forEach(take);
  else if (raw && typeof raw === 'object') {
    Object.keys(raw).forEach(function (id) { if (raw[id]) take(id); });
  }
  out.sort();
  return out;
}

function createState() {
  return {
    unlocked: { title: [], aura: [], crest: [] },
    equipped: { title: null, aura: null, crest: null },
    counters: {
      kills: 0, bossKills: 0, questsDone: 0, tradesDone: 0, escortDone: 0,
      arenaWins: 0, abyssClears: 0, craftsDone: 0, rumorsHeard: 0
    },
    processedEvents: []
  };
}

function normalizeState(state) {
  var src = (state && typeof state === 'object') ? state : {};
  var out = createState();
  var rawUnlocked = (src.unlocked && typeof src.unlocked === 'object') ? src.unlocked : {};
  SLOTS.forEach(function (slot) {
    out.unlocked[slot] = normalizeUnlocked(slot, rawUnlocked[slot]);
  });
  var rawEquipped = (src.equipped && typeof src.equipped === 'object') ? src.equipped : {};
  SLOTS.forEach(function (slot) {
    var id = rawEquipped[slot];
    /* 미해금/미지 장착은 인정하지 않는다 (저장 기록 오염 방어). */
    out.equipped[slot] = (typeof id === 'string' &&
      out.unlocked[slot].indexOf(id) !== -1) ? id : null;
  });
  var rawCounters = (src.counters && typeof src.counters === 'object') ? src.counters : {};
  COUNTER_KEYS.forEach(function (key) { out.counters[key] = clampCount(rawCounters[key]); });
  if (Array.isArray(src.processedEvents)) {
    var seen = {};
    src.processedEvents.forEach(function (id) {
      if (typeof id === 'string' && id && !seen[id]) {
        seen[id] = true;
        out.processedEvents.push(id);
      }
    });
  }
  return out;
}

/* 카운터 기준으로 새로 해금되는 항목을 state 에 반영한 사본과 목록을 돌려준다. */
function evaluateUnlocks(state) {
  var next = normalizeState(state);
  var newly = [];
  SLOTS.forEach(function (slot) {
    CATALOGS[slot].forEach(function (item) {
      if (next.unlocked[slot].indexOf(item.id) === -1 &&
          next.counters[item.metric] >= item.threshold) {
        next.unlocked[slot].push(item.id);
        newly.push({ slot: slot, id: item.id });
      }
    });
    next.unlocked[slot].sort();
  });
  return { state: next, newlyUnlocked: newly };
}

/*
 * 이벤트 1건 적용. event = { id, type, amount? }
 *  - id 없음/미지 type/잘못된 amount: 적용하지 않고 사유 반환(기록도 안 남김,
 *    고친 이벤트를 같은 id 로 다시 보낼 수 있다).
 *  - 이미 처리한 id: duplicate 로 돌려주고 카운터·해금을 다시 올리지 않는다.
 */
function applyEvent(state, event) {
  var base = normalizeState(state);
  function reject(reason) {
    return { state: base, applied: false, duplicate: false, reason: reason, newlyUnlocked: [] };
  }
  if (!event || typeof event !== 'object') return reject('invalid_event');
  if (typeof event.id !== 'string' || !event.id) return reject('missing_event_id');
  if (base.processedEvents.indexOf(event.id) !== -1) {
    return { state: base, applied: false, duplicate: true, reason: 'duplicate_event', newlyUnlocked: [] };
  }
  var counterKey = EVENT_COUNTERS[event.type];
  if (!counterKey) return reject('unknown_type');
  var amount = (event.amount === undefined) ? 1 : event.amount;
  if (!isFiniteNumber(amount) || Math.floor(amount) < 1) return reject('invalid_amount');

  base.counters[counterKey] += Math.floor(amount);
  base.processedEvents.push(event.id);
  var evaluated = evaluateUnlocks(base);
  return {
    state: evaluated.state,
    applied: true,
    duplicate: false,
    reason: null,
    newlyUnlocked: evaluated.newlyUnlocked
  };
}

/* 직접 해금(보상 지급 등). 이미 해금이면 멱등하게 ok, 미지는 거부. */
function unlock(state, slot, id) {
  var base = normalizeState(state);
  if (SLOTS.indexOf(slot) === -1) return { state: base, ok: false, changed: false, reason: 'unknown_slot' };
  if (!ITEM_BY_ID[slot][id]) return { state: base, ok: false, changed: false, reason: 'unknown_item' };
  if (base.unlocked[slot].indexOf(id) !== -1) {
    return { state: base, ok: true, changed: false, reason: null };
  }
  base.unlocked[slot].push(id);
  base.unlocked[slot].sort();
  return { state: base, ok: true, changed: true, reason: null };
}

function equip(state, slot, id) {
  var base = normalizeState(state);
  if (SLOTS.indexOf(slot) === -1) return { state: base, ok: false, changed: false, reason: 'unknown_slot' };
  if (!ITEM_BY_ID[slot][id]) return { state: base, ok: false, changed: false, reason: 'unknown_item' };
  if (base.unlocked[slot].indexOf(id) === -1) {
    return { state: base, ok: false, changed: false, reason: 'not_unlocked' };
  }
  var changed = base.equipped[slot] !== id;
  base.equipped[slot] = id;
  return { state: base, ok: true, changed: changed, reason: null };
}

function unequip(state, slot) {
  var base = normalizeState(state);
  if (SLOTS.indexOf(slot) === -1) return { state: base, ok: false, changed: false, reason: 'unknown_slot' };
  var changed = base.equipped[slot] !== null;
  base.equipped[slot] = null;
  return { state: base, ok: true, changed: changed, reason: null };
}

function isUnlocked(state, slot, id) {
  if (SLOTS.indexOf(slot) === -1 || !ITEM_BY_ID[slot][id]) return false;
  return normalizeState(state).unlocked[slot].indexOf(id) !== -1;
}

/* 장착분에서 파생하는 명예 보너스. raw 와 상한 적용값을 함께 돌려준다. */
function honorBonus(state) {
  var s = normalizeState(state);
  var raw = { honorRate: 0, prestige: 0 };
  SLOTS.forEach(function (slot) {
    var item = s.equipped[slot] ? ITEM_BY_ID[slot][s.equipped[slot]] : null;
    if (!item) return;
    BONUS_KEYS.forEach(function (key) { raw[key] += item.bonus[key] || 0; });
  });
  var out = { raw: raw };
  BONUS_KEYS.forEach(function (key) {
    out[key] = Math.min(raw[key], HONOR_CAPS[key]);
  });
  return out;
}

/* 명예 점수 지급액 = floor(base * (1 + capped honorRate)). 음수/NaN base 는 0. */
function applyHonor(base, stateOrBonus) {
  if (!isFiniteNumber(base) || base <= 0) return 0;
  var rate;
  if (stateOrBonus && typeof stateOrBonus === 'object' &&
      isFiniteNumber(stateOrBonus.honorRate) && !stateOrBonus.unlocked) {
    rate = Math.min(Math.max(stateOrBonus.honorRate, 0), HONOR_CAPS.honorRate);
  } else {
    rate = honorBonus(stateOrBonus).honorRate;
  }
  return Math.floor(base * (1 + rate));
}

/* 슬롯별 해금 진행도 (UI 표시용 파생값). */
function progress(state) {
  var s = normalizeState(state);
  var out = {};
  var totalUnlocked = 0;
  var total = 0;
  SLOTS.forEach(function (slot) {
    out[slot] = { unlocked: s.unlocked[slot].length, total: CATALOGS[slot].length };
    totalUnlocked += s.unlocked[slot].length;
    total += CATALOGS[slot].length;
  });
  out.all = { unlocked: totalUnlocked, total: total };
  return out;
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

/* 해금된 항목 중 하나를 RNG 로 고른다(전시용). 해금 0/RNG 없음이면 null. */
function pickRandomUnlocked(state, slot, rng) {
  if (SLOTS.indexOf(slot) === -1) return null;
  var list = normalizeState(state).unlocked[slot];
  if (!list.length) return null;
  var roll = rollFloat(rng);
  if (roll === null) return null;
  return list[Math.floor(roll * list.length)];
}

var GuildTransmogTitles = {
  SLOTS: SLOTS,
  TITLES: TITLES,
  AURAS: AURAS,
  CRESTS: CRESTS,
  CATALOGS: CATALOGS,
  HONOR_CAPS: HONOR_CAPS,
  BONUS_KEYS: BONUS_KEYS,
  EVENT_COUNTERS: EVENT_COUNTERS,
  COUNTER_KEYS: COUNTER_KEYS,
  createState: createState,
  normalizeState: normalizeState,
  evaluateUnlocks: evaluateUnlocks,
  applyEvent: applyEvent,
  unlock: unlock,
  equip: equip,
  unequip: unequip,
  isUnlocked: isUnlocked,
  honorBonus: honorBonus,
  applyHonor: applyHonor,
  progress: progress,
  rollFloat: rollFloat,
  pickRandomUnlocked: pickRandomUnlocked
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = GuildTransmogTitles;
}
if (typeof window !== 'undefined') {
  window.GuildTransmogTitles = GuildTransmogTitles;
}
