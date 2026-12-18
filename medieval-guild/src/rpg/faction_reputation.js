// 《잿빛 길드: 심연의 상인》 — 세력 평판·길드 계급 순수 모듈 (MUSE, 블록 12)
// 규칙: DOM 접근 없음, 전역 난수 없음, 상태 저장 없음(입력 -> 반환).
// 난수가 필요한 계산은 인자 rng만 사용하며 함수형 rng와 { next() } 양쪽을 받는다.
// 본체 조립 시 반환된 새 state를 저장 상태에 반영하는 것은 호출자 책임이다.

export const REPUTATION_MIN = -1000;
export const REPUTATION_MAX = 1000;

// 할인 합산 상한. 세력 할인(최대 20%) + 계급 할인(최대 10%)에
// 외부 할인이 더해져도 실제 결제 할인은 이 비율을 넘지 않는다.
export const MAX_TOTAL_DISCOUNT_RATE = 0.3;

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

export const FACTIONS = deepFreeze([
  {
    id: 'imperial_salt',
    name: '황실 소금국',
    specialty: '소금·관세',
    quests: [
      { id: 'imperial_salt_tax_ledger', name: '소금 장부 감사', requiredReputation: 100 },
      { id: 'imperial_salt_royal_convoy', name: '황실 소금 호송', requiredReputation: 400 },
      { id: 'imperial_salt_white_decree', name: '백색 칙령', requiredReputation: 800 },
    ],
  },
  {
    id: 'silver_consortium',
    name: '은빛 상단',
    specialty: '교역·신용',
    quests: [
      { id: 'silver_consortium_credit_line', name: '은빛 신용장', requiredReputation: 100 },
      { id: 'silver_consortium_caravan_pact', name: '대상단 협약', requiredReputation: 400 },
      { id: 'silver_consortium_silver_seat', name: '은빛 의석', requiredReputation: 800 },
    ],
  },
  {
    id: 'ash_alliance',
    name: '잿빛 결사대',
    specialty: '용병·원정',
    quests: [
      { id: 'ash_alliance_ash_oath', name: '잿빛 맹세', requiredReputation: 100 },
      { id: 'ash_alliance_burned_banner', name: '불탄 깃발', requiredReputation: 400 },
      { id: 'ash_alliance_last_company', name: '최후의 결사', requiredReputation: 800 },
    ],
  },
  {
    id: 'abyss_watchers',
    name: '심연 감시자',
    specialty: '유물·심연',
    quests: [
      { id: 'abyss_watchers_deep_signal', name: '심연의 신호', requiredReputation: 100 },
      { id: 'abyss_watchers_sealed_relic', name: '봉인된 유물', requiredReputation: 400 },
      { id: 'abyss_watchers_final_watch', name: '마지막 감시', requiredReputation: 800 },
    ],
  },
]);

export const FACTION_QUESTS = deepFreeze(FACTIONS.flatMap((faction) => faction.quests.map((quest) => ({
  ...quest,
  factionId: faction.id,
  factionName: faction.name,
}))));

// 길드 계급은 4대 세력 평판의 합계로 판정한다. 음수 평판은 합계를 깎는다.
export const GUILD_RANKS = deepFreeze([
  {
    id: 'apprentice',
    name: '견습',
    requiredTotalReputation: 0,
    benefits: { shopDiscountRate: 0, questSlots: 2, warehouseBonus: 0 },
  },
  {
    id: 'white_silver',
    name: '백은',
    requiredTotalReputation: 500,
    benefits: { shopDiscountRate: 0.02, questSlots: 3, warehouseBonus: 10 },
  },
  {
    id: 'golden',
    name: '황금',
    requiredTotalReputation: 1500,
    benefits: { shopDiscountRate: 0.05, questSlots: 4, warehouseBonus: 25 },
  },
  {
    id: 'abyss_lord',
    name: '심연의 주인',
    requiredTotalReputation: 3000,
    benefits: { shopDiscountRate: 0.1, questSlots: 6, warehouseBonus: 50 },
  },
]);

// 세력 평판 구간별 상점 할인율. 경계값은 해당 구간의 할인을 받는다.
export const FACTION_DISCOUNT_TIERS = deepFreeze([
  { minReputation: 1000, rate: 0.2 },
  { minReputation: 600, rate: 0.15 },
  { minReputation: 300, rate: 0.1 },
  { minReputation: 100, rate: 0.05 },
  { minReputation: 1, rate: 0.02 },
  { minReputation: REPUTATION_MIN, rate: 0 },
]);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function getFaction(factionId) {
  return FACTIONS.find((faction) => faction.id === factionId || faction.name === factionId) || null;
}

export function clampReputation(value) {
  if (!isFiniteNumber(value)) return null;
  return Math.min(REPUTATION_MAX, Math.max(REPUTATION_MIN, value));
}

export function reputationTier(value) {
  const reputation = clampReputation(value);
  if (reputation === null) return null;
  if (reputation >= 800) return { id: 'exalted', name: '숭앙', reputation };
  if (reputation >= 400) return { id: 'honored', name: '존경', reputation };
  if (reputation >= 100) return { id: 'friendly', name: '우호', reputation };
  if (reputation > -100) return { id: 'neutral', name: '중립', reputation };
  if (reputation > -500) return { id: 'hostile', name: '적대', reputation };
  return { id: 'hated', name: '증오', reputation };
}

export function createFactionState(initialReputation = {}) {
  const reputation = {};
  for (const faction of FACTIONS) {
    const value = isPlainObject(initialReputation) ? initialReputation[faction.id] : undefined;
    reputation[faction.id] = clampReputation(value) ?? 0;
  }
  return { reputation, unlockedQuestIds: [] };
}

function readState(state) {
  if (!isPlainObject(state)) return null;
  if (state.reputation !== undefined && !isPlainObject(state.reputation)) return null;
  if (state.unlockedQuestIds !== undefined && !Array.isArray(state.unlockedQuestIds)) return null;
  return {
    reputation: state.reputation || {},
    unlockedQuestIds: state.unlockedQuestIds || [],
  };
}

export function getReputation(state, factionId) {
  const faction = getFaction(factionId);
  const parsed = readState(state);
  if (!faction || !parsed) return null;
  const value = parsed.reputation[faction.id];
  if (value === undefined) return 0;
  return clampReputation(value);
}

// 평판 증감. 실패 시 입력 state를 같은 참조로 돌려줘 무변경을 보장한다.
export function applyReputation(state, factionId, delta) {
  const faction = getFaction(factionId);
  if (!faction) {
    return { ok: false, reason: 'unknown_faction', state, appliedDelta: 0, clamped: false };
  }
  if (!isFiniteNumber(delta)) {
    return { ok: false, reason: 'invalid_delta', state, appliedDelta: 0, clamped: false };
  }
  const previous = getReputation(state, faction.id);
  if (previous === null) {
    return { ok: false, reason: 'invalid_state', state, appliedDelta: 0, clamped: false };
  }
  const unclamped = previous + delta;
  const current = clampReputation(unclamped);
  const nextState = {
    ...state,
    reputation: { ...state.reputation, [faction.id]: current },
    unlockedQuestIds: [...(state.unlockedQuestIds || [])],
  };
  return {
    ok: true,
    reason: null,
    state: nextState,
    factionId: faction.id,
    previous,
    current,
    requestedDelta: delta,
    appliedDelta: current - previous,
    clamped: current !== unclamped,
  };
}

export function totalReputation(state) {
  const parsed = readState(state);
  if (!parsed) return null;
  let total = 0;
  for (const faction of FACTIONS) {
    const value = getReputation(state, faction.id);
    if (value === null) return null;
    total += value;
  }
  return total;
}

export function getGuildRank(rankId) {
  return GUILD_RANKS.find((rank) => rank.id === rankId || rank.name === rankId) || null;
}

export function guildRankForTotal(total) {
  if (!isFiniteNumber(total)) return null;
  let current = GUILD_RANKS[0];
  for (const rank of GUILD_RANKS) {
    if (total >= rank.requiredTotalReputation) current = rank;
  }
  const index = GUILD_RANKS.indexOf(current);
  const next = GUILD_RANKS[index + 1] || null;
  return {
    ...current,
    totalReputation: total,
    nextRank: next ? { id: next.id, name: next.name, requiredTotalReputation: next.requiredTotalReputation } : null,
    reputationToNextRank: next ? next.requiredTotalReputation - total : 0,
  };
}

export function guildRank(state) {
  const total = totalReputation(state);
  return total === null ? null : guildRankForTotal(total);
}

export function rankBenefits(rankId) {
  const rank = getGuildRank(rankId);
  return rank ? { ...rank.benefits } : null;
}

export function factionDiscountRate(state, factionId) {
  const reputation = getReputation(state, factionId);
  if (reputation === null) return null;
  const tier = FACTION_DISCOUNT_TIERS.find((entry) => reputation >= entry.minReputation);
  return tier ? tier.rate : 0;
}

// 할인 합산의 단일 관문.
// - 각 할인은 고유한 출처 id를 가져야 하며, 같은 id는 첫 번째만 적용된다(중복 할인 방지).
// - rate는 0 이상 1 이하의 유한한 수만 허용한다(잘못된 입력은 거부 목록으로 분리).
// - 합산은 만분율(bp) 정수 연산으로 해 0.2 + 0.1 같은 부동소수점 오차를 없앤다.
// - 합산 비율은 MAX_TOTAL_DISCOUNT_RATE로 상한을 건다.
// - 할인액은 내림, 결제액은 0 아래로 내려가지 않는다.
export function applyDiscounts(basePrice, discounts = []) {
  if (!Number.isInteger(basePrice) || basePrice < 0) {
    return {
      ok: false, reason: 'invalid_price', basePrice,
      rawRate: 0, rate: 0, capped: false,
      discountAmount: 0, payable: null,
      applied: [], duplicates: [], rejected: [],
    };
  }
  if (!Array.isArray(discounts)) {
    return {
      ok: false, reason: 'invalid_discounts', basePrice,
      rawRate: 0, rate: 0, capped: false,
      discountAmount: 0, payable: null,
      applied: [], duplicates: [], rejected: [],
    };
  }

  const seen = new Set();
  const applied = [];
  const duplicates = [];
  const rejected = [];
  let rawBasisPoints = 0;

  for (const discount of discounts) {
    const id = isPlainObject(discount) ? discount.id : null;
    const rate = isPlainObject(discount) ? discount.rate : null;
    if (typeof id !== 'string' || id.length === 0 || !isFiniteNumber(rate) || rate < 0 || rate > 1) {
      rejected.push(discount);
      continue;
    }
    if (seen.has(id)) {
      duplicates.push(id);
      continue;
    }
    seen.add(id);
    applied.push({ id, rate });
    rawBasisPoints += Math.round(rate * 10000);
  }

  const rawRate = rawBasisPoints / 10000;
  const rate = Math.min(rawBasisPoints, Math.round(MAX_TOTAL_DISCOUNT_RATE * 10000)) / 10000;
  const discountAmount = Math.min(basePrice, Math.floor(basePrice * rate));
  const payable = Math.max(0, basePrice - discountAmount);
  return {
    ok: true,
    reason: null,
    basePrice,
    rawRate,
    rate,
    capped: rawRate > MAX_TOTAL_DISCOUNT_RATE,
    discountAmount,
    payable,
    applied,
    duplicates,
    rejected,
  };
}

// 세력 할인 + 길드 계급 할인 + 외부 할인(쿠폰 등)을 한 번에 견적 낸다.
// 세력/계급 할인의 출처 id는 예약되어 있어 외부 할인이 같은 id로
// 다시 들어와도 중복으로 걸러진다.
export function quotePrice(state, factionId, basePrice, extraDiscounts = []) {
  const faction = getFaction(factionId);
  if (!faction) {
    return { ok: false, reason: 'unknown_faction', basePrice, payable: null };
  }
  const factionRate = factionDiscountRate(state, faction.id);
  const rank = guildRank(state);
  if (factionRate === null || rank === null) {
    return { ok: false, reason: 'invalid_state', basePrice, payable: null };
  }
  if (!Array.isArray(extraDiscounts)) {
    return { ok: false, reason: 'invalid_discounts', basePrice, payable: null };
  }
  const discounts = [
    { id: `faction:${faction.id}`, rate: factionRate },
    { id: `guild_rank:${rank.id}`, rate: rank.benefits.shopDiscountRate },
    ...extraDiscounts,
  ];
  const quote = applyDiscounts(basePrice, discounts);
  return {
    ...quote,
    factionId: faction.id,
    factionDiscountRate: factionRate,
    guildRankId: rank.id,
    guildRankDiscountRate: rank.benefits.shopDiscountRate,
  };
}

export function getFactionQuest(questId) {
  return FACTION_QUESTS.find((quest) => quest.id === questId) || null;
}

export function canUnlockQuest(state, questId) {
  const quest = getFactionQuest(questId);
  if (!quest) return { ok: false, reason: 'unknown_quest', quest: null };
  const parsed = readState(state);
  const reputation = getReputation(state, quest.factionId);
  if (!parsed || reputation === null) {
    return { ok: false, reason: 'invalid_state', quest };
  }
  if (parsed.unlockedQuestIds.includes(quest.id)) {
    return { ok: false, reason: 'already_unlocked', quest, reputation, requiredReputation: quest.requiredReputation };
  }
  if (reputation < quest.requiredReputation) {
    return { ok: false, reason: 'reputation_too_low', quest, reputation, requiredReputation: quest.requiredReputation };
  }
  return { ok: true, reason: null, quest, reputation, requiredReputation: quest.requiredReputation };
}

// 전용 의뢰 해금. 이미 해금됐거나 조건 미달이면 입력 state를 그대로 돌려준다.
export function unlockQuest(state, questId) {
  const check = canUnlockQuest(state, questId);
  if (!check.ok) return { ...check, state };
  const nextState = {
    ...state,
    reputation: { ...(state.reputation || {}) },
    unlockedQuestIds: [...(state.unlockedQuestIds || []), check.quest.id],
  };
  return { ...check, state: nextState };
}

export function availableQuests(state) {
  return FACTION_QUESTS.filter((quest) => canUnlockQuest(state, quest.id).ok);
}

export function unlockedQuests(state) {
  const parsed = readState(state);
  if (!parsed) return [];
  const ids = new Set(parsed.unlockedQuestIds);
  return FACTION_QUESTS.filter((quest) => ids.has(quest.id));
}

function drawUnit(rng) {
  let value;
  if (typeof rng === 'function') value = rng();
  else if (rng && typeof rng.next === 'function') value = rng.next();
  else return null;
  if (!isFiniteNumber(value) || value < 0 || value >= 1) return null;
  return value;
}

// 평판 획득량 굴림. 함수형 rng와 { next() } rng가 같은 수열을 주면 결과도 같다.
export function rollReputationGain(rng, options = {}) {
  const min = options && options.min !== undefined ? options.min : 1;
  const max = options && options.max !== undefined ? options.max : 10;
  if (!Number.isInteger(min) || !Number.isInteger(max) || min > max) return null;
  const unit = drawUnit(rng);
  if (unit === null) return null;
  return min + Math.floor(unit * (max - min + 1));
}

export function validateFactionData() {
  const errors = [];
  if (FACTIONS.length !== 4) errors.push('faction_count');
  const factionIds = new Set(FACTIONS.map((faction) => faction.id));
  if (factionIds.size !== FACTIONS.length) errors.push('duplicate_faction_id');
  const questIds = new Set(FACTION_QUESTS.map((quest) => quest.id));
  if (questIds.size !== FACTION_QUESTS.length) errors.push('duplicate_quest_id');
  for (const quest of FACTION_QUESTS) {
    if (!factionIds.has(quest.factionId)) errors.push(`quest_faction:${quest.id}`);
    if (quest.requiredReputation < REPUTATION_MIN || quest.requiredReputation > REPUTATION_MAX) {
      errors.push(`quest_reputation:${quest.id}`);
    }
  }
  for (let i = 1; i < GUILD_RANKS.length; i += 1) {
    if (GUILD_RANKS[i].requiredTotalReputation <= GUILD_RANKS[i - 1].requiredTotalReputation) {
      errors.push('rank_threshold_order');
    }
  }
  const maxFactionRate = Math.max(...FACTION_DISCOUNT_TIERS.map((tier) => tier.rate));
  const maxRankRate = Math.max(...GUILD_RANKS.map((rank) => rank.benefits.shopDiscountRate));
  if (Math.round((maxFactionRate + maxRankRate) * 10000) > Math.round(MAX_TOTAL_DISCOUNT_RATE * 10000)) {
    errors.push('discount_cap_exceeded_by_design');
  }
  return errors;
}
