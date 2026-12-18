'use strict';
/*
 * nemesis_rivals.js — 잿빛 길드 정예 네메시스 라이벌 (순수 모듈)
 *
 * 규칙:
 *  - DOM 접근 없음, 내장 난수 없음. 난수가 필요한 곳은 호출자가 주입한
 *    RNG 만 사용하며, 함수형 rng() 와 엔진 형식 { next() } 를 모두 받는다.
 *  - 모든 함수는 순수 함수다. 입력 state 를 변형하지 않고 새 객체를 돌려준다.
 *  - 플레이어를 쓰러뜨린 정예 적이 네메시스가 된다. 다시 플레이어를
 *    쓰러뜨릴수록 진화 단계와 칭호가 오르고, 능력 배율·복수 보상이 커진다.
 *  - 동시 활성 네메시스는 최대 MAX_ACTIVE(3)기까지만 추적한다.
 *    상한을 넘긴 신규 등록은 거부되며 기존 추적 대상은 밀려나지 않는다.
 *  - 복수 보상은 avenge 시점에 pending 보상 1건으로만 생성되고,
 *    claimReward 로 딱 한 번만 수령할 수 있다. 같은 네메시스를 다시
 *    처리하거나 같은 보상을 다시 수령해도 중복 지급되지 않는다.
 *  - 진화 단계/칭호/보상은 저장된 level 값을 믿지 않고 kills 에서
 *    매번 파생 계산한다. 저장 기록이 부풀려져 있어도 보상이 늘지 않는다.
 *
 * state 형태 (저장/복원 대상):
 *   {
 *     nemeses: [ { id, name, archetypeId, kills, encounters, escapes,
 *                  createdDay, lastSeenDay } ],          // 활성, 최대 3
 *     avengedIds: ['nemesisId', ...],                    // 복수 완료 id
 *     rewards: [ { rewardId, nemesisId, silver, exp, dropRateBonus,
 *                  title, claimed } ]                    // pending/수령 보상
 *   }
 * 어떤 형태로 들어와도 normalizeState 가 중복·미지·음수/NaN 을 걸러
 * 정규형으로 바꾼다.
 */

/* 동시 추적 상한. */
var MAX_ACTIVE = 3;

/* 복수 보상 드롭률 보너스 상한. 진화가 깊어도 이를 넘지 않는다. */
var MAX_DROP_BONUS = 0.10;

/* ---------------- 정예 원형 카탈로그 ---------------- */

var ARCHETYPES = [
  { id: 'bandit_captain',  name: '산적 두목',     trait: 'ambush',    baseAtk: 14, baseHp: 90 },
  { id: 'crypt_wight',     name: '지하묘 망령기사', trait: 'drain',   baseAtk: 16, baseHp: 110 },
  { id: 'ember_alpha',     name: '불씨 늑대 우두머리', trait: 'frenzy', baseAtk: 18, baseHp: 95 },
  { id: 'iron_executioner', name: '철의 처형자',  trait: 'execute',   baseAtk: 20, baseHp: 140 },
  { id: 'plague_priest',   name: '역병 사제',     trait: 'plague',    baseAtk: 13, baseHp: 85 },
  { id: 'salt_reaver',     name: '소금 약탈자',   trait: 'plunder',   baseAtk: 15, baseHp: 100 },
  { id: 'ash_assassin',    name: '잿빛 암살자',   trait: 'backstab',  baseAtk: 22, baseHp: 70 },
  { id: 'abyss_herald',    name: '심연의 전령',   trait: 'abyss',     baseAtk: 24, baseHp: 160 }
];

var ARCHETYPE_BY_ID = {};
ARCHETYPES.forEach(function (a) { ARCHETYPE_BY_ID[a.id] = a; });

/* 이름이 없을 때 붙이는 별칭. RNG 로 고르며, 없으면 첫 번째로 결정된다. */
var EPITHETS = ['잿빛', '피 묻은', '침묵하는', '굶주린', '저주받은', '그림자', '녹슨', '밤의'];

/* ---------------- 진화 단계·칭호 ----------------
 * kills(플레이어를 쓰러뜨린 횟수) 기준. 단계는 kills 에서만 파생된다.
 * statMul: 정예 기본 능력치 배율, silver/exp: 복수 보상,
 * dropRateBonus: 복수 보상 드롭률 보너스(MAX_DROP_BONUS 상한 적용).
 */
var EVOLUTION_TIERS = [
  { level: 1, minKills: 1, title: '원한의 씨앗',   statMul: 1.10, silver: 100,  exp: 40,  dropRateBonus: 0.01 },
  { level: 2, minKills: 2, title: '피 묻은 추적자', statMul: 1.25, silver: 250,  exp: 90,  dropRateBonus: 0.02 },
  { level: 3, minKills: 3, title: '길드의 악몽',   statMul: 1.45, silver: 500,  exp: 180, dropRateBonus: 0.04 },
  { level: 4, minKills: 5, title: '잿빛 공포',     statMul: 1.70, silver: 1000, exp: 350, dropRateBonus: 0.07 },
  { level: 5, minKills: 8, title: '심연의 네메시스', statMul: 2.00, silver: 2000, exp: 700, dropRateBonus: 0.10 }
];

var MAX_LEVEL = EVOLUTION_TIERS[EVOLUTION_TIERS.length - 1].level;

/* ---------------- 내부 유틸 ---------------- */

function isFiniteNumber(v) { return typeof v === 'number' && isFinite(v); }

/* 음수/NaN/비숫자는 0, 소수는 버림. */
function toCount(v) {
  return isFiniteNumber(v) && v > 0 ? Math.floor(v) : 0;
}

function isValidId(id) { return typeof id === 'string' && id.length > 0; }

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

/* kills 로 진화 단계 결정. 음수/NaN 은 1단계로 본다(네메시스는 최소 1킬). */
function evolutionFor(kills) {
  var k = Math.max(1, toCount(kills));
  var tier = EVOLUTION_TIERS[0];
  EVOLUTION_TIERS.forEach(function (t) {
    if (k >= t.minKills) tier = t;
  });
  return {
    level: tier.level,
    title: tier.title,
    statMul: tier.statMul,
    silver: tier.silver,
    exp: tier.exp,
    dropRateBonus: Math.min(tier.dropRateBonus, MAX_DROP_BONUS),
    kills: k,
    nextLevelKills: tier.level < MAX_LEVEL
      ? EVOLUTION_TIERS[tier.level].minKills : null
  };
}

function titleForKills(kills) { return evolutionFor(kills).title; }

/* ---------------- 상태 정규화 ----------------
 * - 미지 원형/잘못된 id 항목 제거
 * - 같은 id 중복은 kills 가 큰 쪽 기준으로 병합(횟수는 최대값, 합산 아님:
 *   같은 기록을 다시 읽어 합산하면 진화가 부풀기 때문)
 * - 이미 복수 완료(avengedIds)인 id 가 활성 목록에 남아 있으면 제거
 *   (재처리로 보상이 다시 생기는 경로 차단)
 * - 활성 상한 초과 시 kills 높은 순으로 MAX_ACTIVE 기만 유지
 * - 보상 중복 rewardId 는 병합하되 claimed=true 를 우선한다
 *   (수령 완료 기록이 미수령으로 되돌아가지 않게)
 */
function normalizeNemesis(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!isValidId(raw.id)) return null;
  if (!ARCHETYPE_BY_ID[raw.archetypeId]) return null;
  var kills = Math.max(1, toCount(raw.kills));
  var createdDay = toCount(raw.createdDay);
  var lastSeenDay = Math.max(createdDay, toCount(raw.lastSeenDay));
  return {
    id: raw.id,
    name: typeof raw.name === 'string' && raw.name ? raw.name
      : ARCHETYPE_BY_ID[raw.archetypeId].name,
    archetypeId: raw.archetypeId,
    kills: kills,
    encounters: Math.max(kills, toCount(raw.encounters)),
    escapes: toCount(raw.escapes),
    createdDay: createdDay,
    lastSeenDay: lastSeenDay
  };
}

function decorate(n) {
  var evo = evolutionFor(n.kills);
  return {
    id: n.id,
    name: n.name,
    archetypeId: n.archetypeId,
    archetypeName: ARCHETYPE_BY_ID[n.archetypeId].name,
    trait: ARCHETYPE_BY_ID[n.archetypeId].trait,
    kills: n.kills,
    encounters: n.encounters,
    escapes: n.escapes,
    createdDay: n.createdDay,
    lastSeenDay: n.lastSeenDay,
    level: evo.level,
    title: evo.title,
    statMul: evo.statMul,
    nextLevelKills: evo.nextLevelKills
  };
}

function normalizeState(state) {
  var s = (state && typeof state === 'object') ? state : {};

  var avengedSet = {};
  if (Array.isArray(s.avengedIds)) {
    s.avengedIds.forEach(function (id) { if (isValidId(id)) avengedSet[id] = true; });
  } else if (s.avengedIds && typeof s.avengedIds === 'object') {
    Object.keys(s.avengedIds).forEach(function (id) {
      if (s.avengedIds[id]) avengedSet[id] = true;
    });
  }

  var byId = {};
  if (Array.isArray(s.nemeses)) {
    s.nemeses.forEach(function (raw) {
      var n = normalizeNemesis(raw);
      if (!n) return;
      if (avengedSet[n.id]) return; /* 복수 완료자는 활성으로 되살리지 않는다 */
      var prev = byId[n.id];
      if (!prev) { byId[n.id] = n; return; }
      /* 중복 병합: 합산이 아닌 최대값 (재읽기 부풀림 방지) */
      byId[n.id] = {
        id: n.id,
        name: prev.kills >= n.kills ? prev.name : n.name,
        archetypeId: prev.kills >= n.kills ? prev.archetypeId : n.archetypeId,
        kills: Math.max(prev.kills, n.kills),
        encounters: Math.max(prev.encounters, n.encounters),
        escapes: Math.max(prev.escapes, n.escapes),
        createdDay: Math.min(prev.createdDay, n.createdDay),
        lastSeenDay: Math.max(prev.lastSeenDay, n.lastSeenDay)
      };
    });
  }

  var nemeses = Object.keys(byId).map(function (id) { return byId[id]; });
  /* 상한 초과: kills 내림차순, 동률이면 먼저 생긴 쪽 유지 */
  nemeses.sort(function (a, b) {
    if (b.kills !== a.kills) return b.kills - a.kills;
    if (a.createdDay !== b.createdDay) return a.createdDay - b.createdDay;
    return a.id < b.id ? -1 : 1;
  });
  nemeses = nemeses.slice(0, MAX_ACTIVE);

  var rewardById = {};
  if (Array.isArray(s.rewards)) {
    s.rewards.forEach(function (raw) {
      if (!raw || typeof raw !== 'object') return;
      if (!isValidId(raw.rewardId) || !isValidId(raw.nemesisId)) return;
      var reward = {
        rewardId: raw.rewardId,
        nemesisId: raw.nemesisId,
        silver: toCount(raw.silver),
        exp: toCount(raw.exp),
        dropRateBonus: isFiniteNumber(raw.dropRateBonus)
          ? Math.max(0, Math.min(raw.dropRateBonus, MAX_DROP_BONUS)) : 0,
        title: typeof raw.title === 'string' ? raw.title : '',
        claimed: raw.claimed === true
      };
      var prev = rewardById[reward.rewardId];
      if (!prev) { rewardById[reward.rewardId] = reward; return; }
      /* 중복 보상 병합: 금액은 최대값, 수령 완료는 되돌리지 않는다 */
      rewardById[reward.rewardId] = {
        rewardId: reward.rewardId,
        nemesisId: prev.nemesisId,
        silver: Math.max(prev.silver, reward.silver),
        exp: Math.max(prev.exp, reward.exp),
        dropRateBonus: Math.max(prev.dropRateBonus, reward.dropRateBonus),
        title: prev.title || reward.title,
        claimed: prev.claimed || reward.claimed
      };
    });
  }

  return {
    nemeses: nemeses,
    avengedIds: Object.keys(avengedSet).sort(),
    rewards: Object.keys(rewardById).sort().map(function (id) { return rewardById[id]; })
  };
}

function createState() {
  return { nemeses: [], avengedIds: [], rewards: [] };
}

function findIndex(state, id) {
  for (var i = 0; i < state.nemeses.length; i++) {
    if (state.nemeses[i].id === id) return i;
  }
  return -1;
}

/* ---------------- 조회 ---------------- */

function activeNemeses(state) {
  return normalizeState(state).nemeses.map(decorate);
}

function nemesisById(state, id) {
  if (!isValidId(id)) return null;
  var s = normalizeState(state);
  var idx = findIndex(s, id);
  return idx === -1 ? null : decorate(s.nemeses[idx]);
}

function summary(state) {
  var s = normalizeState(state);
  var highest = null;
  s.nemeses.forEach(function (n) {
    var d = decorate(n);
    if (!highest || d.level > highest.level) highest = d;
  });
  return {
    activeCount: s.nemeses.length,
    maxActive: MAX_ACTIVE,
    slotsFree: MAX_ACTIVE - s.nemeses.length,
    totalAvenged: s.avengedIds.length,
    pendingRewards: s.rewards.filter(function (r) { return !r.claimed; }).length,
    claimedRewards: s.rewards.filter(function (r) { return r.claimed; }).length,
    highest: highest
  };
}

/* 네메시스 능력치: 원형 기본값 x 진화 배율. 미지 id 면 null. */
function scaledStats(state, id) {
  var n = nemesisById(state, id);
  if (!n) return null;
  var arch = ARCHETYPE_BY_ID[n.archetypeId];
  return {
    id: n.id,
    level: n.level,
    title: n.title,
    statMul: n.statMul,
    atk: Math.floor(arch.baseAtk * n.statMul),
    hp: Math.floor(arch.baseHp * n.statMul),
    trait: arch.trait
  };
}

/* 임의 기본 스탯에 배율 적용. 음수/NaN 기본값은 0 으로 본다. */
function applyStatMul(base, state, id) {
  var n = nemesisById(state, id);
  var b = isFiniteNumber(base) && base > 0 ? base : 0;
  if (!n) return Math.floor(b);
  return Math.floor(b * n.statMul);
}

/* ---------------- 등록·진화 추적 ----------------
 * 플레이어가 정예에게 쓰러졌을 때 호출한다.
 * enemy: { id, name?, archetypeId, day? }
 * 반환: { state, nemesis, created, evolved, rejected, reason }
 *  - 기존 활성 네메시스면 kills+1 하고 진화 여부를 알린다.
 *  - 신규인데 활성 상한(MAX_ACTIVE)에 닿았으면 rejected='max_active',
 *    state 는 그대로다(기존 추적 대상을 밀어내지 않는다).
 *  - 이미 복수 완료한 id, 미지 원형, 잘못된 id 는 거부된다.
 */
function registerDefeat(state, enemy, rng) {
  var s = normalizeState(state);
  var e = (enemy && typeof enemy === 'object') ? enemy : {};
  function reject(reason) {
    return {
      state: s, nemesis: null, created: false, evolved: false,
      rejected: true, reason: reason
    };
  }
  if (!isValidId(e.id)) return reject('invalid_id');
  if (!ARCHETYPE_BY_ID[e.archetypeId]) return reject('unknown_archetype');
  if (s.avengedIds.indexOf(e.id) !== -1) return reject('already_avenged');

  var day = toCount(e.day);
  var idx = findIndex(s, e.id);
  if (idx !== -1) {
    var prev = s.nemeses[idx];
    var beforeLevel = evolutionFor(prev.kills).level;
    var updated = {
      id: prev.id,
      name: prev.name,
      archetypeId: prev.archetypeId,
      kills: prev.kills + 1,
      encounters: prev.encounters + 1,
      escapes: prev.escapes,
      createdDay: prev.createdDay,
      lastSeenDay: Math.max(prev.lastSeenDay, day)
    };
    s.nemeses[idx] = updated;
    var after = decorate(updated);
    return {
      state: s, nemesis: after, created: false,
      evolved: after.level > beforeLevel,
      rejected: false, reason: null
    };
  }

  if (s.nemeses.length >= MAX_ACTIVE) return reject('max_active');

  var name = typeof e.name === 'string' && e.name ? e.name : null;
  if (!name) {
    var roll = rollFloat(rng);
    var epithet = roll === null ? EPITHETS[0]
      : EPITHETS[Math.min(EPITHETS.length - 1, Math.floor(roll * EPITHETS.length))];
    name = epithet + ' ' + ARCHETYPE_BY_ID[e.archetypeId].name;
  }
  var created = {
    id: e.id,
    name: name,
    archetypeId: e.archetypeId,
    kills: 1,
    encounters: 1,
    escapes: 0,
    createdDay: day,
    lastSeenDay: day
  };
  s.nemeses.push(created);
  return {
    state: s, nemesis: decorate(created), created: true, evolved: false,
    rejected: false, reason: null
  };
}

/* 조우 기록(승패 무관). 미지 id 면 state 그대로, found=false. */
function recordEncounter(state, id, day) {
  var s = normalizeState(state);
  var idx = isValidId(id) ? findIndex(s, id) : -1;
  if (idx === -1) return { state: s, nemesis: null, found: false };
  var n = s.nemeses[idx];
  n.encounters += 1;
  n.lastSeenDay = Math.max(n.lastSeenDay, toCount(day));
  return { state: s, nemesis: decorate(n), found: true };
}

/* 네메시스가 도주했을 때. 진화하지 않고 도주 횟수만 쌓인다. */
function recordEscape(state, id, day) {
  var s = normalizeState(state);
  var idx = isValidId(id) ? findIndex(s, id) : -1;
  if (idx === -1) return { state: s, nemesis: null, found: false };
  var n = s.nemeses[idx];
  n.encounters += 1;
  n.escapes += 1;
  n.lastSeenDay = Math.max(n.lastSeenDay, toCount(day));
  return { state: s, nemesis: decorate(n), found: true };
}

/* ---------------- 복수·보상 (중복 차단) ----------------
 * avenge: 활성 네메시스를 쓰러뜨리면 활성에서 제거하고 avengedIds 에
 * 기록하며 pending 보상 1건을 만든다. 보상액은 kills 파생 단계 기준에
 * RNG 보너스(은화의 최대 +20%, RNG 없으면 0)를 더한다.
 * 같은 id 를 다시 avenge 하면 alreadyAvenged=true, 보상 null 로
 * 재처리가 차단된다. 미지 id 도 보상 없이 state 그대로다.
 */
function rewardIdFor(nemesisId) { return 'nemesis:' + nemesisId; }

function avenge(state, id, rng) {
  var s = normalizeState(state);
  if (!isValidId(id)) {
    return { state: s, reward: null, avenged: false, alreadyAvenged: false, reason: 'invalid_id' };
  }
  if (s.avengedIds.indexOf(id) !== -1) {
    return { state: s, reward: null, avenged: false, alreadyAvenged: true, reason: 'already_avenged' };
  }
  var idx = findIndex(s, id);
  if (idx === -1) {
    return { state: s, reward: null, avenged: false, alreadyAvenged: false, reason: 'unknown_nemesis' };
  }
  var target = s.nemeses[idx];
  var evo = evolutionFor(target.kills);
  var roll = rollFloat(rng);
  var bonusSilver = roll === null ? 0 : Math.floor(evo.silver * 0.2 * roll);
  var reward = {
    rewardId: rewardIdFor(id),
    nemesisId: id,
    silver: evo.silver + bonusSilver,
    exp: evo.exp,
    dropRateBonus: evo.dropRateBonus,
    title: evo.title,
    claimed: false
  };
  s.nemeses.splice(idx, 1);
  s.avengedIds.push(id);
  s.avengedIds.sort();
  /* 같은 rewardId 가 이미 있으면(비정상 기록) 새로 만들지 않는다 */
  var exists = s.rewards.some(function (r) { return r.rewardId === reward.rewardId; });
  if (!exists) {
    s.rewards.push(reward);
    s.rewards.sort(function (a, b) { return a.rewardId < b.rewardId ? -1 : 1; });
  } else {
    reward = s.rewards.filter(function (r) { return r.rewardId === reward.rewardId; })[0];
  }
  return {
    state: s,
    reward: Object.assign({}, reward),
    avenged: true,
    alreadyAvenged: false,
    reason: null
  };
}

/* 보상 수령: 딱 한 번만. 재수령은 alreadyClaimed, 미지 보상은 unknown. */
function claimReward(state, rewardId) {
  var s = normalizeState(state);
  if (!isValidId(rewardId)) {
    return { state: s, reward: null, claimed: false, alreadyClaimed: false, reason: 'invalid_id' };
  }
  var found = null;
  s.rewards.forEach(function (r) { if (r.rewardId === rewardId) found = r; });
  if (!found) {
    return { state: s, reward: null, claimed: false, alreadyClaimed: false, reason: 'unknown_reward' };
  }
  if (found.claimed) {
    return { state: s, reward: null, claimed: false, alreadyClaimed: true, reason: 'already_claimed' };
  }
  found.claimed = true;
  return {
    state: s,
    reward: Object.assign({}, found),
    claimed: true,
    alreadyClaimed: false,
    reason: null
  };
}

function pendingRewards(state) {
  return normalizeState(state).rewards
    .filter(function (r) { return !r.claimed; })
    .map(function (r) { return Object.assign({}, r); });
}

/* ---------------- 습격 대상 선정 ----------------
 * 활성 네메시스 중 진화 단계 가중으로 한 기를 고른다.
 * RNG 가 없으면 가장 높은 단계(동률이면 kills 많은 쪽)를 결정적으로 고른다.
 * 활성이 없으면 null.
 */
function pickEncounter(state, rng) {
  var list = activeNemeses(state);
  if (list.length === 0) return null;
  var roll = rollFloat(rng);
  if (roll === null) {
    return list.slice().sort(function (a, b) {
      if (b.level !== a.level) return b.level - a.level;
      return b.kills - a.kills;
    })[0];
  }
  var totalWeight = list.reduce(function (sum, n) { return sum + n.level; }, 0);
  var cursor = roll * totalWeight;
  for (var i = 0; i < list.length; i++) {
    cursor -= list[i].level;
    if (cursor < 0) return list[i];
  }
  return list[list.length - 1];
}

var GuildNemesisRivals = {
  MAX_ACTIVE: MAX_ACTIVE,
  MAX_LEVEL: MAX_LEVEL,
  MAX_DROP_BONUS: MAX_DROP_BONUS,
  ARCHETYPES: ARCHETYPES,
  EPITHETS: EPITHETS,
  EVOLUTION_TIERS: EVOLUTION_TIERS,
  createState: createState,
  normalizeState: normalizeState,
  evolutionFor: evolutionFor,
  titleForKills: titleForKills,
  activeNemeses: activeNemeses,
  nemesisById: nemesisById,
  summary: summary,
  scaledStats: scaledStats,
  applyStatMul: applyStatMul,
  registerDefeat: registerDefeat,
  recordEncounter: recordEncounter,
  recordEscape: recordEscape,
  avenge: avenge,
  claimReward: claimReward,
  pendingRewards: pendingRewards,
  rewardIdFor: rewardIdFor,
  pickEncounter: pickEncounter,
  rollFloat: rollFloat
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = GuildNemesisRivals;
}
if (typeof window !== 'undefined') {
  window.GuildNemesisRivals = GuildNemesisRivals;
}
