// paragon_endless_rift.js — 정복자(Paragon) + 타임어택 무한 균열 (블록 P)
// Lv.10 최종 각성 이후의 정복자 레벨/포인트 배분과, 단계 상한 없는
// 타임어택 무한 균열(Endless Rift)을 담당하는 신규 독립 모듈이다.
// endgame_abyss.js(심연 균열 1~20단계)와 별개이며 import하지 않는다.
// 자체 ID 네임스페이스는 `er_` 접두를 쓴다. DOM 없음, Math.random 없음.
//
// 규칙 명시:
// - 해금: hero = { awakened:true, level>=10 } 인 경우에만 정복자 경험치
//   획득·포인트 배분·리셋·균열 클리어 보상이 허용된다. 각성 규칙 자체는
//   재구현하지 않고 근거로만 받으며 hero를 변경하지 않는다. 비각성
//   (awakened!==true, level<10, 누락/오염)은 전부
//   { ok:false, reason:'not_awakened' } 로 거부하고 상태는 무변경이다.
// - 정복자 레벨: 레벨 L 도달 누적 경험치 = 25L^2 + 75L (레벨업 필요량
//   100, 150, 200, ...). 상한 MAX_PARAGON_LEVEL=10000, 레벨당 포인트
//   POINTS_PER_LEVEL=4. 원장: pointsEarned = level*4, spent = 배분 합,
//   available = earned - spent. 셋은 항상 정확히 맞아야 하며 오염 상태는
//   invalid_state 로 거부한다. 경험치는 안전한 정수만 허용한다.
// - 4분류 배분: offense/defense/utility/resource, 분류당 상한 80,
//   스탯별 상한·필요 정복자 레벨·포인트당 보너스는 PARAGON_CATEGORIES에
//   명시한다. 보유 포인트 초과·상한 초과·모르는 분류/스탯·음수/NaN/
//   비정수 포인트·필요 레벨 미달은 예외 없이 거부하고 상태 무변경(원자성).
// - 리셋: 무료(비용 없음). 전체 또는 분류별 리셋 모두 배분 포인트를
//   그대로 available로 되돌리며, 리셋·재배분 반복에도 포인트가 복제/
//   소실되지 않는다. 무료 작업이므로 은화 잔액은 소수 정밀도 그대로
//   건드리지 않는다(287.2089609 가 287.208961 로 변하면 실패).
// - 은화: 실제 잔액(silver)은 소수 정밀도를 그대로 보존한다. 보상 가산도
//   반올림(round6 포함) 없이 plain 덧셈만 한다. round6는 표시 전용이며
//   이 모듈은 잔액에 적용하지 않는다.
// - 무한 균열: stage는 1 이상 안전한 정수, 상한 없음. 스케일링은
//   effectiveStage = min(stage, 10000) 클램프와 배율 상한으로 계산해
//   아주 큰 단계(예: 1e9, Number.MAX_SAFE_INTEGER)에서도 HP/ATK/DEF
//   배율·몬스터 레벨·제한 시간·보상이 전부 유한하다.
// - 타임어택 판정: elapsedMs는 유한하고 0보다 커야 한다. 누락/0/NaN/
//   음수/무한/비숫자는 invalid_elapsed 로 실패 처리하고 보상은 없다
//   (0초 클리어는 인정하지 않는다 — DOT 검수 7842834951). 제한 시간
//   초과는 time_expired 로 실패, 역시 보상·기록 없음, clearId 미소모.
// - 단계 해금(DOT 검수 7843629382): 입장 가능한 단계는 bestStage+1 까지다.
//   처음(bestStage=0)엔 1단계만 열리고, 단계를 클리어해야 다음 단계가
//   열린다. 해금되지 않은 단계는 stage_locked 로 거부하며 보상·기록이
//   없고 clearId도 소모되지 않는다. 이미 해금된 하위 단계 재플레이는
//   허용한다. 따라서 bestStage=0에서 stage=200 같은 점프로 기록과
//   마일스톤 보상을 한꺼번에 얻을 수 없다.
// - 멱등: 같은 clearId 재전송은 JSON 저장·재로드 후에도 duplicate 로
//   1회만 지급한다(보상·경험치·포인트 추가 증가 없음). clearRecords
//   원장({clearId:{stage,elapsedMs}})이 실제 완료 기록이며, 같은
//   clearId로 다른 단계/시간이 오면 새 지급 없이 clear_id_conflict 로
//   구분해 거부한다(기록·최단 시간도 바뀌지 않는다). 마일스톤 보상
//   (er_milestone_<stage>)은 그 단계를 처음 클리어해 bestStage를 넘길
//   때만 1회 지급한다 — 하위 마일스톤 일괄 지급(catch-up)은 없다.
//   경험치 직접 지급도 grantId를 주면 같은 원장으로 중복을 막는다.
// - 최고 기록: bestStage(최고 도달 단계)와 bestTimes{stage:최단 elapsedMs}
//   를 저장한다. 실패한 시도는 기록을 남기지 않는다. 상태 검증은
//   clearRecords·bestTimes가 1..bestStage 전 단계를 빠짐없이 덮고,
//   bestTimes가 단계별 기록 최솟값과 같으며, claimedMilestones가
//   bestStage 이하 마일스톤 집합과 정확히 같을 것을 강제한다(위조
//   상태로 미수령 마일스톤을 끌어다 지급받을 수 없다).
// - RNG: 보상 본체는 결정론이다. 선택적 보너스 샤드 굴림에만 호출자 RNG
//   (함수형 rng() 또는 {next()})를 쓰며, RNG가 NaN/범위 밖/예외면
//   invalid_rng 로 거부하고 대체 지급 없이 상태 무변경이다.

export const PARAGON_STATE_KIND = 'er_paragon_rift';
// v2: clearRecords 원장 추가 + 단계 해금 게이트(DOT 7843629382).
export const PARAGON_STATE_VERSION = 2;
export const POINTS_PER_LEVEL = 4;
export const MAX_PARAGON_LEVEL = 10000;
export const CATEGORY_POINT_CAP = 80;
export const RIFT_SCALING_STAGE_CLAMP = 10000;
export const RIFT_MAX_HP_MULTIPLIER = 1e12;
export const RIFT_MAX_ATK_MULTIPLIER = 1e9;
export const RIFT_MAX_DEF_MULTIPLIER = 1e9;
export const RIFT_MAX_MONSTER_LEVEL = 10010;

const stat = (cap, requiredLevel, perPoint, unit) => Object.freeze({ cap, requiredLevel, perPoint, unit });

export const PARAGON_CATEGORIES = Object.freeze({
  offense: Object.freeze({
    label: '공격', cap: CATEGORY_POINT_CAP,
    stats: Object.freeze({
      damage: stat(50, 0, 0.5, 'percent'),
      attack_speed: stat(25, 1, 0.4, 'percent'),
      critical_chance: stat(25, 5, 0.2, 'percent'),
      critical_damage: stat(50, 10, 1, 'percent'),
    }),
  }),
  defense: Object.freeze({
    label: '방어', cap: CATEGORY_POINT_CAP,
    stats: Object.freeze({
      vitality: stat(50, 0, 5, 'flat'),
      armor: stat(50, 1, 0.5, 'percent'),
      resistance: stat(25, 5, 0.2, 'percent'),
      life_regen: stat(25, 10, 0.5, 'flat'),
    }),
  }),
  utility: Object.freeze({
    label: '유틸', cap: CATEGORY_POINT_CAP,
    stats: Object.freeze({
      movement_speed: stat(25, 0, 0.2, 'percent'),
      gold_find: stat(50, 1, 1, 'percent'),
      magic_find: stat(50, 5, 1, 'percent'),
      cooldown_reduction: stat(25, 10, 0.2, 'percent'),
    }),
  }),
  resource: Object.freeze({
    label: '자원', cap: CATEGORY_POINT_CAP,
    stats: Object.freeze({
      max_mana: stat(50, 0, 2, 'flat'),
      mana_regen: stat(25, 1, 0.5, 'flat'),
      cost_reduction: stat(25, 5, 0.2, 'percent'),
      life_on_hit: stat(50, 10, 1, 'flat'),
    }),
  }),
});
export const PARAGON_CATEGORY_IDS = Object.freeze(Object.keys(PARAGON_CATEGORIES));

export const RIFT_MILESTONES = Object.freeze([5, 10, 25, 50, 100, 250, 500, 1000].map((stage) => Object.freeze({
  id: `er_milestone_${stage}`,
  stage,
  silver: 100 * stage,
  paragonXp: 200 + 40 * stage,
  materials: Object.freeze({ er_rift_core: Math.max(1, Math.floor(stage / 10)) }),
})));

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isSafeInt = (v) => typeof v === 'number' && Number.isSafeInteger(v);
const isNonNegSafeInt = (v) => isSafeInt(v) && v >= 0;
const isPosSafeInt = (v) => isSafeInt(v) && v > 0;
const isId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 128;
const clone = (v) => JSON.parse(JSON.stringify(v));
const fail = (reason, extra) => ({ ok: false, reason, ...(extra || {}) });

export function isAwakenedHero(hero) {
  try {
    return isObj(hero) && hero.awakened === true
      && typeof hero.level === 'number' && Number.isFinite(hero.level) && hero.level >= 10;
  } catch { return false; }
}

// 레벨 L 도달 누적 경험치. L=0 이면 0.
export function xpForParagonLevel(level) {
  if (!isNonNegSafeInt(level) || level > MAX_PARAGON_LEVEL) return null;
  return 25 * level * level + 75 * level;
}

export function paragonLevelForXp(xp) {
  if (!isNonNegSafeInt(xp)) return null;
  if (xp >= xpForParagonLevel(MAX_PARAGON_LEVEL)) return MAX_PARAGON_LEVEL;
  let level = Math.floor((-75 + Math.sqrt(5625 + 100 * xp)) / 50);
  if (level < 0) level = 0;
  while (level < MAX_PARAGON_LEVEL && xpForParagonLevel(level + 1) <= xp) level += 1;
  while (level > 0 && xpForParagonLevel(level) > xp) level -= 1;
  return level;
}

function emptyAllocations() {
  const allocations = {};
  for (const catId of PARAGON_CATEGORY_IDS) {
    allocations[catId] = {};
    for (const statId of Object.keys(PARAGON_CATEGORIES[catId].stats)) allocations[catId][statId] = 0;
  }
  return allocations;
}

export function createParagonRiftState(options) {
  try {
    const opts = options === undefined ? {} : options;
    if (!isObj(opts)) return fail('invalid_options');
    const silver = opts.silver === undefined ? 0 : opts.silver;
    if (typeof silver !== 'number' || !Number.isFinite(silver) || silver < 0) return fail('invalid_silver');
    return {
      ok: true,
      state: {
        kind: PARAGON_STATE_KIND,
        version: PARAGON_STATE_VERSION,
        paragonXp: 0,
        paragonLevel: 0,
        pointsEarned: 0,
        allocations: emptyAllocations(),
        silver,
        xpGrants: [],
        clearIds: [],
        clearRecords: {},
        claimedMilestones: [],
        bestStage: 0,
        bestTimes: {},
      },
    };
  } catch { return fail('invalid_options'); }
}

function spentPoints(allocations) {
  let total = 0;
  for (const catId of PARAGON_CATEGORY_IDS) {
    for (const statId of Object.keys(PARAGON_CATEGORIES[catId].stats)) total += allocations[catId][statId];
  }
  return total;
}

function categorySpent(allocations, catId) {
  let total = 0;
  for (const statId of Object.keys(PARAGON_CATEGORIES[catId].stats)) total += allocations[catId][statId];
  return total;
}

const STATE_KEYS = ['kind', 'version', 'paragonXp', 'paragonLevel', 'pointsEarned', 'allocations',
  'silver', 'xpGrants', 'clearIds', 'clearRecords', 'claimedMilestones', 'bestStage', 'bestTimes'];

// 해금 상한: bestStage+1 (단계 자체가 안전한 정수 범위라 상한도 캡).
export function maxUnlockedRiftStage(bestStage) {
  if (!isNonNegSafeInt(bestStage)) return null;
  return Math.min(bestStage + 1, Number.MAX_SAFE_INTEGER);
}

export function validateParagonRiftState(state) {
  try {
    if (!isObj(state)) return fail('invalid_state');
    const keys = Object.keys(state);
    if (keys.length !== STATE_KEYS.length || !STATE_KEYS.every((k) => Object.prototype.hasOwnProperty.call(state, k))) {
      return fail('invalid_state');
    }
    if (state.kind !== PARAGON_STATE_KIND || state.version !== PARAGON_STATE_VERSION) return fail('invalid_state');
    if (!isNonNegSafeInt(state.paragonXp)) return fail('invalid_state');
    if (state.paragonLevel !== paragonLevelForXp(state.paragonXp)) return fail('invalid_state');
    if (state.pointsEarned !== state.paragonLevel * POINTS_PER_LEVEL) return fail('invalid_state');
    if (typeof state.silver !== 'number' || !Number.isFinite(state.silver) || state.silver < 0) return fail('invalid_state');
    if (!isObj(state.allocations)) return fail('invalid_state');
    const catKeys = Object.keys(state.allocations);
    if (catKeys.length !== PARAGON_CATEGORY_IDS.length
      || !PARAGON_CATEGORY_IDS.every((c) => Object.prototype.hasOwnProperty.call(state.allocations, c))) return fail('invalid_state');
    for (const catId of PARAGON_CATEGORY_IDS) {
      const cat = PARAGON_CATEGORIES[catId];
      const alloc = state.allocations[catId];
      if (!isObj(alloc)) return fail('invalid_state');
      const statIds = Object.keys(cat.stats);
      const allocKeys = Object.keys(alloc);
      if (allocKeys.length !== statIds.length
        || !statIds.every((s) => Object.prototype.hasOwnProperty.call(alloc, s))) return fail('invalid_state');
      for (const statId of statIds) {
        const pts = alloc[statId];
        if (!isNonNegSafeInt(pts) || pts > cat.stats[statId].cap) return fail('invalid_state');
        if (pts > 0 && state.paragonLevel < cat.stats[statId].requiredLevel) return fail('invalid_state');
      }
      if (categorySpent(state.allocations, catId) > cat.cap) return fail('invalid_state');
    }
    if (spentPoints(state.allocations) > state.pointsEarned) return fail('invalid_state');
    for (const listName of ['xpGrants', 'clearIds', 'claimedMilestones']) {
      const list = state[listName];
      if (!Array.isArray(list) || !list.every(isId) || new Set(list).size !== list.length) return fail('invalid_state');
    }
    const milestoneById = new Map(RIFT_MILESTONES.map((m) => [m.id, m]));
    if (!state.claimedMilestones.every((id) => milestoneById.has(id))) return fail('invalid_state');
    if (!isNonNegSafeInt(state.bestStage)) return fail('invalid_state');
    if (!isObj(state.bestTimes)) return fail('invalid_state');
    let maxRecordedStage = 0;
    for (const [stageKey, elapsed] of Object.entries(state.bestTimes)) {
      const stage = Number(stageKey);
      if (!isPosSafeInt(stage) || String(stage) !== stageKey) return fail('invalid_state');
      if (typeof elapsed !== 'number' || !Number.isFinite(elapsed) || elapsed <= 0) return fail('invalid_state');
      if (stage > maxRecordedStage) maxRecordedStage = stage;
    }
    // 클리어 기록과 최고 단계는 서로 맞아야 한다.
    if (state.bestStage !== maxRecordedStage) return fail('invalid_state');
    if ((state.clearIds.length === 0) !== (state.bestStage === 0)) return fail('invalid_state');
    // 단계 해금은 순차적이므로 bestTimes는 1..bestStage를 빠짐없이 덮어야
    // 한다(서로 다른 키가 전부 1..bestStage 안이고 개수가 bestStage와
    // 같으면 정확히 그 집합이다 — 거대한 bestStage도 개수 비교로 즉시 거른다).
    if (Object.keys(state.bestTimes).length !== state.bestStage) return fail('invalid_state');
    // clearRecords 원장: clearIds와 정확히 같은 키 집합, 각 기록은
    // {stage, elapsedMs}뿐이며 제한 시간 안의 실제 완료여야 한다.
    if (!isObj(state.clearRecords)) return fail('invalid_state');
    const recordIds = Object.keys(state.clearRecords);
    if (recordIds.length !== state.clearIds.length
      || !state.clearIds.every((id) => Object.prototype.hasOwnProperty.call(state.clearRecords, id))) {
      return fail('invalid_state');
    }
    const minElapsedByStage = new Map();
    for (const clearId of recordIds) {
      if (!isId(clearId)) return fail('invalid_state');
      const record = state.clearRecords[clearId];
      if (!isObj(record)) return fail('invalid_state');
      const recordKeys = Object.keys(record);
      if (recordKeys.length !== 2
        || !Object.prototype.hasOwnProperty.call(record, 'stage')
        || !Object.prototype.hasOwnProperty.call(record, 'elapsedMs')) return fail('invalid_state');
      if (!isPosSafeInt(record.stage) || record.stage > state.bestStage) return fail('invalid_state');
      if (typeof record.elapsedMs !== 'number' || !Number.isFinite(record.elapsedMs) || record.elapsedMs <= 0) {
        return fail('invalid_state');
      }
      const profileResult = riftStageProfile(record.stage);
      if (!profileResult.ok || record.elapsedMs > profileResult.profile.timeLimitMs) return fail('invalid_state');
      const prevMin = minElapsedByStage.get(record.stage);
      if (prevMin === undefined || record.elapsedMs < prevMin) minElapsedByStage.set(record.stage, record.elapsedMs);
    }
    // 실제 완료 기록이 1..bestStage 전 단계를 덮고, bestTimes는 단계별
    // 기록 최솟값과 정확히 같아야 한다(지급·기록을 완료 기록에 묶는다).
    if (minElapsedByStage.size !== state.bestStage) return fail('invalid_state');
    for (const [stage, minElapsed] of minElapsedByStage) {
      if (state.bestTimes[String(stage)] !== minElapsed) return fail('invalid_state');
    }
    // 마일스톤은 도달 즉시 지급되므로 claimed 집합은 bestStage 이하
    // 마일스톤과 정확히 같아야 한다(미수령 상태 위조로 일괄 지급 불가).
    const expectedMilestones = RIFT_MILESTONES.filter((m) => m.stage <= state.bestStage).map((m) => m.id);
    if (state.claimedMilestones.length !== expectedMilestones.length
      || !expectedMilestones.every((id) => state.claimedMilestones.includes(id))) return fail('invalid_state');
    return { ok: true };
  } catch { return fail('invalid_state'); }
}

export function summarizeParagonRift(state) {
  try {
    if (!validateParagonRiftState(state).ok) return fail('invalid_state');
    const spent = spentPoints(state.allocations);
    const atCap = state.paragonLevel >= MAX_PARAGON_LEVEL;
    return {
      ok: true,
      paragonLevel: state.paragonLevel,
      paragonXp: state.paragonXp,
      xpToNextLevel: atCap ? null : xpForParagonLevel(state.paragonLevel + 1) - state.paragonXp,
      pointsEarned: state.pointsEarned,
      pointsSpent: spent,
      pointsAvailable: state.pointsEarned - spent,
      categorySpent: Object.fromEntries(PARAGON_CATEGORY_IDS.map((c) => [c, categorySpent(state.allocations, c)])),
      silver: state.silver,
      bestStage: state.bestStage,
      maxUnlockedStage: maxUnlockedRiftStage(state.bestStage),
      bestTimes: clone(state.bestTimes),
      totalClears: state.clearIds.length,
      claimedMilestones: [...state.claimedMilestones],
    };
  } catch { return fail('invalid_state'); }
}

export function computeParagonBonuses(state) {
  try {
    if (!validateParagonRiftState(state).ok) return fail('invalid_state');
    const bonuses = {};
    for (const catId of PARAGON_CATEGORY_IDS) {
      bonuses[catId] = {};
      for (const [statId, def] of Object.entries(PARAGON_CATEGORIES[catId].stats)) {
        const points = state.allocations[catId][statId];
        bonuses[catId][statId] = { points, bonus: points * def.perPoint, unit: def.unit };
      }
    }
    return { ok: true, bonuses };
  } catch { return fail('invalid_state'); }
}

function applyXp(next, amount) {
  const beforeLevel = next.paragonLevel;
  next.paragonXp += amount;
  next.paragonLevel = paragonLevelForXp(next.paragonXp);
  next.pointsEarned = next.paragonLevel * POINTS_PER_LEVEL;
  return {
    levelsGained: next.paragonLevel - beforeLevel,
    pointsGained: (next.paragonLevel - beforeLevel) * POINTS_PER_LEVEL,
  };
}

// 정복자 경험치 직접 지급. grantId를 주면 중복 지급을 막는다.
export function gainParagonXp(state, amount, hero, grantId) {
  try {
    if (!validateParagonRiftState(state).ok) return fail('invalid_state');
    if (!isAwakenedHero(hero)) return fail('not_awakened');
    if (!isPosSafeInt(amount)) return fail('invalid_amount');
    if (grantId !== undefined && !isId(grantId)) return fail('invalid_grant_id');
    if (grantId !== undefined && state.xpGrants.includes(grantId)) {
      return { ok: true, duplicate: true, state: clone(state), levelsGained: 0, pointsGained: 0 };
    }
    if (state.paragonXp + amount > Number.MAX_SAFE_INTEGER) return fail('invalid_amount');
    const next = clone(state);
    const gained = applyXp(next, amount);
    if (grantId !== undefined) next.xpGrants.push(grantId);
    return { ok: true, duplicate: false, state: next, ...gained };
  } catch { return fail('invalid_input'); }
}

export function allocateParagonPoints(state, categoryId, statId, points, hero) {
  try {
    if (!validateParagonRiftState(state).ok) return fail('invalid_state');
    if (!isAwakenedHero(hero)) return fail('not_awakened');
    if (typeof categoryId !== 'string' || !Object.prototype.hasOwnProperty.call(PARAGON_CATEGORIES, categoryId)) {
      return fail('unknown_category');
    }
    const cat = PARAGON_CATEGORIES[categoryId];
    if (typeof statId !== 'string' || !Object.prototype.hasOwnProperty.call(cat.stats, statId)) {
      return fail('unknown_stat');
    }
    if (!isPosSafeInt(points)) return fail('invalid_points');
    const def = cat.stats[statId];
    if (state.paragonLevel < def.requiredLevel) return fail('required_level_not_met');
    if (state.allocations[categoryId][statId] + points > def.cap) return fail('stat_cap_exceeded');
    if (categorySpent(state.allocations, categoryId) + points > cat.cap) return fail('category_cap_exceeded');
    const available = state.pointsEarned - spentPoints(state.allocations);
    if (points > available) return fail('insufficient_points');
    const next = clone(state);
    next.allocations[categoryId][statId] += points;
    return { ok: true, state: next, pointsAvailable: available - points };
  } catch { return fail('invalid_input'); }
}

// 무료 리셋. scope: 'all'(기본) 또는 분류 ID. 은화 잔액은 건드리지 않는다.
export function resetParagonPoints(state, hero, scope) {
  try {
    if (!validateParagonRiftState(state).ok) return fail('invalid_state');
    if (!isAwakenedHero(hero)) return fail('not_awakened');
    const target = scope === undefined ? 'all' : scope;
    if (target !== 'all'
      && !(typeof target === 'string' && Object.prototype.hasOwnProperty.call(PARAGON_CATEGORIES, target))) {
      return fail('unknown_category');
    }
    const next = clone(state);
    let refunded = 0;
    const cats = target === 'all' ? PARAGON_CATEGORY_IDS : [target];
    for (const catId of cats) {
      refunded += categorySpent(next.allocations, catId);
      for (const statId of Object.keys(next.allocations[catId])) next.allocations[catId][statId] = 0;
    }
    const spent = spentPoints(next.allocations);
    return {
      ok: true, state: next, refundedPoints: refunded,
      pointsAvailable: next.pointsEarned - spent, silver: next.silver,
    };
  } catch { return fail('invalid_input'); }
}

// 단계 스케일링/보상 미리보기. 순수 계산이라 각성 여부와 무관하다.
export function riftStageProfile(stage) {
  try {
    if (!isPosSafeInt(stage)) return fail('invalid_stage');
    const eff = Math.min(stage, RIFT_SCALING_STAGE_CLAMP);
    const hpMultiplier = Math.min(RIFT_MAX_HP_MULTIPLIER, Math.pow(1.15, Math.min(eff - 1, 300)));
    const atkMultiplier = Math.min(RIFT_MAX_ATK_MULTIPLIER, Math.pow(1.10, Math.min(eff - 1, 300)));
    const defMultiplier = Math.min(RIFT_MAX_DEF_MULTIPLIER, Math.pow(1.08, Math.min(eff - 1, 300)));
    const monsterLevel = Math.min(RIFT_MAX_MONSTER_LEVEL, 10 + eff);
    const timeLimitMs = 240000 + Math.min(60000, eff * 1000);
    const rewardEff = Math.min(stage, 100000);
    const rewards = {
      // 소수 은화: 반올림 없이 그대로 지급한다.
      silver: 12.5 * Math.sqrt(rewardEff) + 0.75 * Math.min(stage, 1000),
      paragonXp: 40 + 15 * Math.min(stage, 1000),
      materials: { er_rift_shard: 1 + Math.floor(Math.min(stage, 100) / 10) },
    };
    const profile = {
      stage, effectiveStage: eff, monsterLevel,
      hpMultiplier, atkMultiplier, defMultiplier, timeLimitMs, rewards,
    };
    const finite = [hpMultiplier, atkMultiplier, defMultiplier, monsterLevel, timeLimitMs,
      rewards.silver, rewards.paragonXp].every(Number.isFinite);
    if (!finite) return fail('invalid_stage');
    return { ok: true, profile };
  } catch { return fail('invalid_stage'); }
}

function rollRng(rng) {
  // 반환: {ok:true, value} | {ok:false}
  try {
    let value;
    if (typeof rng === 'function') value = rng();
    else if (isObj(rng) && typeof rng.next === 'function') value = rng.next();
    else return { ok: false };
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= 1) return { ok: false };
    return { ok: true, value };
  } catch { return { ok: false }; }
}

// 타임어택 클리어 판정 + 보상 지급(멱등).
// input: { clearId, stage, elapsedMs, hero, rng? }
// 해금: stage <= bestStage+1 인 단계만 입장할 수 있다(DOT 7843629382).
export function claimRiftClear(state, input) {
  try {
    if (!validateParagonRiftState(state).ok) return fail('invalid_state');
    if (!isObj(input)) return fail('invalid_input');
    if (!isAwakenedHero(input.hero)) return fail('not_awakened');
    if (!isId(input.clearId)) return fail('invalid_clear_id');
    // 멱등/충돌: clearRecords의 실제 완료 기록과 대조한다. 같은 단계·
    // 같은 시간이면 duplicate(지급 없음), 다르면 clear_id_conflict로
    // 구분해 거부한다(새 지급·기록 변경 없음).
    if (Object.prototype.hasOwnProperty.call(state.clearRecords, input.clearId)) {
      const record = state.clearRecords[input.clearId];
      if (record.stage === input.stage && record.elapsedMs === input.elapsedMs) {
        return {
          ok: true, duplicate: true, cleared: true, state: clone(state),
          rewards: { silver: 0, paragonXp: 0, materials: {}, milestoneIds: [] },
          levelsGained: 0, pointsGained: 0,
          recordedStage: record.stage, recordedElapsedMs: record.elapsedMs,
        };
      }
      return fail('clear_id_conflict', {
        duplicate: false, conflict: true,
        recordedStage: record.stage, recordedElapsedMs: record.elapsedMs,
        rewards: { silver: 0, paragonXp: 0, materials: {}, milestoneIds: [] },
      });
    }
    const profileResult = riftStageProfile(input.stage);
    if (!profileResult.ok) return fail('invalid_stage');
    const { profile } = profileResult;
    // 단계 해금 게이트: 처음엔 1단계만, 이후 bestStage+1까지만 입장.
    // 잠긴 단계는 보상·기록 없이 거부하고 clearId를 소모하지 않는다.
    if (input.stage - 1 > state.bestStage) {
      return fail('stage_locked', {
        bestStage: state.bestStage,
        maxUnlockedStage: maxUnlockedRiftStage(state.bestStage),
      });
    }
    const elapsedMs = input.elapsedMs;
    // 누락/0/NaN/음수/무한/비숫자는 실패 — 보상 없음, clearId 미소모.
    if (typeof elapsedMs !== 'number' || !Number.isFinite(elapsedMs) || elapsedMs <= 0) {
      return fail('invalid_elapsed');
    }
    if (elapsedMs > profile.timeLimitMs) return fail('time_expired');

    let bonusShard = 0;
    if (input.rng !== undefined) {
      const roll = rollRng(input.rng);
      if (!roll.ok) return fail('invalid_rng');
      if (roll.value < 0.2) bonusShard = 1;
    }

    const next = clone(state);
    const materials = { ...profile.rewards.materials };
    if (bonusShard > 0) materials.er_rift_shard += bonusShard;
    let silverReward = profile.rewards.silver;
    let xpReward = profile.rewards.paragonXp;
    const milestoneIds = [];
    // 마일스톤은 그 단계를 처음 클리어해 bestStage를 넘길 때만 지급한다.
    // 하위 마일스톤 일괄 지급(catch-up)은 없다.
    const isNewBestStage = input.stage > state.bestStage;
    for (const milestone of RIFT_MILESTONES) {
      if (isNewBestStage && milestone.stage === input.stage
        && !next.claimedMilestones.includes(milestone.id)) {
        milestoneIds.push(milestone.id);
        next.claimedMilestones.push(milestone.id);
        silverReward += milestone.silver;
        xpReward += milestone.paragonXp;
        for (const [matId, count] of Object.entries(milestone.materials)) {
          materials[matId] = (materials[matId] || 0) + count;
        }
      }
    }
    if (next.paragonXp + xpReward > Number.MAX_SAFE_INTEGER) return fail('invalid_amount');
    // 소수 은화 보존: 반올림 없이 plain 덧셈.
    next.silver = next.silver + silverReward;
    if (!Number.isFinite(next.silver)) return fail('invalid_amount');
    const gained = applyXp(next, xpReward);
    next.clearIds.push(input.clearId);
    // '__proto__' 같은 clearId도 own property로 안전하게 기록한다.
    Object.defineProperty(next.clearRecords, input.clearId, {
      value: { stage: input.stage, elapsedMs },
      enumerable: true, writable: true, configurable: true,
    });
    if (isNewBestStage) next.bestStage = input.stage;
    const prevBest = next.bestTimes[String(input.stage)];
    const isBestTime = prevBest === undefined || elapsedMs < prevBest;
    if (isBestTime) next.bestTimes[String(input.stage)] = elapsedMs;
    return {
      ok: true, duplicate: false, cleared: true, state: next,
      rewards: { silver: silverReward, paragonXp: xpReward, materials, milestoneIds },
      bonusShard, isBestTime, isNewBestStage, bestStage: next.bestStage,
      maxUnlockedStage: maxUnlockedRiftStage(next.bestStage), ...gained,
    };
  } catch { return fail('invalid_input'); }
}

export default {
  PARAGON_STATE_KIND, PARAGON_STATE_VERSION, POINTS_PER_LEVEL, MAX_PARAGON_LEVEL,
  CATEGORY_POINT_CAP, RIFT_SCALING_STAGE_CLAMP, RIFT_MAX_HP_MULTIPLIER,
  RIFT_MAX_ATK_MULTIPLIER, RIFT_MAX_DEF_MULTIPLIER, RIFT_MAX_MONSTER_LEVEL,
  PARAGON_CATEGORIES, PARAGON_CATEGORY_IDS, RIFT_MILESTONES,
  isAwakenedHero, xpForParagonLevel, paragonLevelForXp,
  createParagonRiftState, validateParagonRiftState, summarizeParagonRift,
  computeParagonBonuses, gainParagonXp, allocateParagonPoints,
  resetParagonPoints, riftStageProfile, claimRiftClear, maxUnlockedRiftStage,
};
