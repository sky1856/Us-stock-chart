// RPG 길드 의뢰 모듈 (뮤즈) — 순수 함수만. DOM·state·무작위 직접 호출 금지.
// 닷 검수 기준 반영:
//  - 보상 지급은 rewardId 단위로 멱등: 이미 지급된 ID는 다시 지급하지 않는다.
//  - 의뢰 순보상은 같은 턴 수·위험도의 무역 순익 가설 상한을 넘지 않게 캡을 건다.
//  - 반복 의뢰는 쿨다운 턴을 강제해 무한 반복 파밍을 막는다. 수치는 테스트 가설.

export const QUEST_TYPES = Object.freeze(['bounty', 'ruin', 'escort']); // 현상수배·유적탐사·호위
export const CITIES = Object.freeze(['arden', 'castel', 'miren', 'saltmier', 'velkar']);

// 무역 순익 가설: 1턴 기본 무역 순익 상한 60 은화(테스트 가설, 닷 검수 대상).
// 의뢰 순보상(보상-비용) 상한 = 60 × 소요 턴 × 위험 배수(1~1.5).
export const TRADE_PROFIT_PER_TURN_CAP = 60;

export const QUESTS = Object.freeze([
  // 현상수배 (bounty): target 처치/제압 수
  { id: 'q_bounty_miren_1', city: 'miren', type: 'bounty', name: '밀밭 도적단 소탕', turns: 1, risk: 1.2, cost: 10, reward: 70, trust: 3, awe: 2, req: { trust: 0, awe: 0 }, target: 2, repeatCooldown: 3 },
  { id: 'q_bounty_velkar_1', city: 'velkar', type: 'bounty', name: '광산 약탈자 현상금', turns: 2, risk: 1.4, cost: 20, reward: 150, trust: 4, awe: 4, req: { trust: 20, awe: 5 }, target: 3, repeatCooldown: 4 },
  { id: 'q_bounty_castel_1', city: 'castel', type: 'bounty', name: '향신료 밀수단 추적', turns: 2, risk: 1.3, cost: 25, reward: 140, trust: 5, awe: 2, req: { trust: 35, awe: 0 }, target: 2, repeatCooldown: 4 },
  // 유적 탐사 (ruin): 탐사 단계 수
  { id: 'q_ruin_arden_1', city: 'arden', type: 'ruin', name: '옛 소금창고 탐사', turns: 1, risk: 1.1, cost: 15, reward: 65, trust: 2, awe: 0, req: { trust: 10, awe: 0 }, target: 2, repeatCooldown: 3 },
  { id: 'q_ruin_saltmier_1', city: 'saltmier', type: 'ruin', name: '침몰선 화물 인양', turns: 2, risk: 1.5, cost: 30, reward: 165, trust: 3, awe: 3, req: { trust: 25, awe: 0 }, target: 3, repeatCooldown: 5 },
  { id: 'q_ruin_velkar_1', city: 'velkar', type: 'ruin', name: '폐광 심층 조사', turns: 3, risk: 1.5, cost: 40, reward: 240, trust: 4, awe: 5, req: { trust: 40, awe: 10 }, target: 4, repeatCooldown: 6 },
  // 호위 (escort): 목적지 도착
  { id: 'q_escort_miren_1', city: 'miren', type: 'escort', name: '곡물 마차 호위', turns: 1, risk: 1.0, cost: 0, reward: 50, trust: 4, awe: 0, req: { trust: 0, awe: 0 }, target: 1, dest: 'arden', repeatCooldown: 2 },
  { id: 'q_escort_arden_1', city: 'arden', type: 'escort', name: '소금 상단 호위', turns: 2, risk: 1.2, cost: 10, reward: 120, trust: 5, awe: 2, req: { trust: 30, awe: 0 }, target: 1, dest: 'saltmier', repeatCooldown: 3 },
  { id: 'q_escort_castel_1', city: 'castel', type: 'escort', name: '보석 운송 호위', turns: 2, risk: 1.4, cost: 15, reward: 155, trust: 6, awe: 3, req: { trust: 50, awe: 0 }, target: 1, dest: 'arden', repeatCooldown: 4 },
  { id: 'q_escort_saltmier_1', city: 'saltmier', type: 'escort', name: '해안 순례단 호위', turns: 1, risk: 1.1, cost: 5, reward: 60, trust: 4, awe: 1, req: { trust: 15, awe: 0 }, target: 1, dest: 'castel', repeatCooldown: 2 },
].map((q) => Object.freeze({ ...q, req: Object.freeze({ ...q.req }) })));

const BY_ID = new Map(QUESTS.map((q) => [q.id, q]));
export function getQuest(id) { return BY_ID.get(id) || null; }
export function questsInCity(city) { return QUESTS.filter((q) => q.city === city); }

const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

// 순보상 상한(가설): 무역 순익 캡 × 턴 × 위험 배수. 실제 지급은 이 캡을 넘지 않는다.
export function netRewardCap(quest) {
  if (!quest) return 0;
  return Math.floor(TRADE_PROFIT_PER_TURN_CAP * Math.max(1, num(quest.turns, 1)) * Math.min(1.5, Math.max(1, num(quest.risk, 1))));
}
export function cappedReward(quest) {
  if (!quest) return 0;
  return Math.max(0, Math.min(num(quest.reward), num(quest.cost) + netRewardCap(quest)));
}

// 수락 가능 판정. ctx: { trust, awe, turn, activeQuestIds[], lastCompletedTurnByQuest{} }
export function canAccept(questOrId, ctx = {}) {
  const quest = typeof questOrId === 'string' ? getQuest(questOrId) : questOrId;
  if (!quest) return { ok: false, reason: 'unknown_quest' };
  if (num(ctx.trust) < num(quest.req && quest.req.trust)) return { ok: false, reason: 'trust' };
  if (num(ctx.awe) < num(quest.req && quest.req.awe)) return { ok: false, reason: 'awe' };
  if (Array.isArray(ctx.activeQuestIds) && ctx.activeQuestIds.includes(quest.id)) {
    return { ok: false, reason: 'already_active' };
  }
  const last = ctx.lastCompletedTurnByQuest && ctx.lastCompletedTurnByQuest[quest.id];
  if (typeof last === 'number' && num(ctx.turn) - last < num(quest.repeatCooldown)) {
    return { ok: false, reason: 'cooldown', readyTurn: last + num(quest.repeatCooldown) };
  }
  return { ok: true, reason: null };
}

// 달성 판정. progress: { count } (처치/탐사 단계/도착 1). 순수 판정만 한다.
export function evaluateQuest(questOrId, progress = {}) {
  const quest = typeof questOrId === 'string' ? getQuest(questOrId) : questOrId;
  if (!quest) return { done: false, remaining: null };
  const count = Math.max(0, Math.floor(num(progress.count)));
  return { done: count >= quest.target, remaining: Math.max(0, quest.target - count) };
}

// 보상 청구(멱등). instanceId는 의뢰 수락 인스턴스 식별자(통합 측 발급).
// rewardId = `${quest.id}:${instanceId}` 가 paidRewardIds에 있으면 재지급하지 않는다.
// 반환값을 통합 측이 state에 반영한다(이 모듈은 state를 건드리지 않는다).
export function claimReward(questOrId, instanceId, paidRewardIds = []) {
  const quest = typeof questOrId === 'string' ? getQuest(questOrId) : questOrId;
  if (!quest || instanceId === undefined || instanceId === null || instanceId === '') {
    return { ok: false, reason: 'invalid', rewardId: null, silver: 0, trust: 0, awe: 0 };
  }
  const rewardId = `${quest.id}:${instanceId}`;
  if (Array.isArray(paidRewardIds) && paidRewardIds.includes(rewardId)) {
    return { ok: false, reason: 'already_paid', rewardId, silver: 0, trust: 0, awe: 0 };
  }
  return {
    ok: true, reason: null, rewardId,
    silver: cappedReward(quest), trust: num(quest.trust), awe: num(quest.awe),
  };
}
