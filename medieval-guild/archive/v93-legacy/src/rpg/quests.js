// RPG 길드 의뢰 모듈 (뮤즈) — 순수 함수만. DOM·state·무작위 직접 호출 금지.
// 닷 검수 기준 반영:
//  - 보상 지급은 rewardId 단위로 멱등: 이미 지급된 ID는 다시 지급하지 않는다.
//  - 지급은 저장된 의뢰 인스턴스가 done:true이고 진행도가 목표를 실제로 충족할 때만 한다.
//    instanceId를 바꿔 재산출하거나 목표 미달(done:false) 상태로 청구하면 0 지급이다.
//  - 의뢰 순보상은 같은 턴 수·위험도의 무역 순익 가설 상한을 넘지 않게 캡을 건다.
//  - 반복 의뢰는 쿨다운 턴을 강제해 무한 반복 파밍을 막는다. 수치는 테스트 가설.

export const QUEST_TYPES = Object.freeze(['bounty', 'ruin', 'escort']); // 현상수배·유적탐사·호위
export const CITIES = Object.freeze(['arden', 'castel', 'miren', 'saltmier', 'velkar']);

// 무역 순익 가설: 1턴 기본 무역 순익 상한 60 은화(테스트 가설, 닷 검수 대상).
// 의뢰 순보상(보상-비용) 상한 = 60 × 소요 턴 × 위험 배수(1~1.5).
export const TRADE_PROFIT_PER_TURN_CAP = 60;

export const QUESTS = Object.freeze([
  // 현상수배 (bounty): target 처치/제압 수
  { id: 'q_bounty_miren_1', city: 'miren', type: 'bounty', name: '밀밭 도적단 소탕', turns: 1, risk: 1.2, cost: 35, reward: 48, trust: 3, awe: 2, req: { trust: 0, awe: 0 }, target: 2, repeatCooldown: 4 },
  { id: 'q_bounty_velkar_1', city: 'velkar', type: 'bounty', name: '광산 약탈자 현상금', turns: 2, risk: 1.4, cost: 60, reward: 105, trust: 4, awe: 4, req: { trust: 20, awe: 5 }, target: 3, repeatCooldown: 6 },
  { id: 'q_bounty_castel_1', city: 'castel', type: 'bounty', name: '향신료 밀수단 추적', turns: 2, risk: 1.3, cost: 60, reward: 95, trust: 5, awe: 2, req: { trust: 35, awe: 0 }, target: 2, repeatCooldown: 6 },
  // 유적 탐사 (ruin): 탐사 단계 수
  { id: 'q_ruin_arden_1', city: 'arden', type: 'ruin', name: '옛 소금창고 탐사', turns: 1, risk: 1.1, cost: 35, reward: 44, trust: 2, awe: 0, req: { trust: 10, awe: 0 }, target: 2, repeatCooldown: 4 },
  { id: 'q_ruin_saltmier_1', city: 'saltmier', type: 'ruin', name: '침몰선 화물 인양', turns: 2, risk: 1.5, cost: 70, reward: 105, trust: 3, awe: 3, req: { trust: 25, awe: 0 }, target: 3, repeatCooldown: 7 },
  { id: 'q_ruin_velkar_1', city: 'velkar', type: 'ruin', name: '폐광 심층 조사', turns: 3, risk: 1.5, cost: 90, reward: 152, trust: 4, awe: 5, req: { trust: 40, awe: 10 }, target: 4, repeatCooldown: 7 },
  // 호위 (escort): 목적지 도착
  { id: 'q_escort_miren_1', city: 'miren', type: 'escort', name: '곡물 마차 호위', turns: 1, risk: 1.0, cost: 20, reward: 40, trust: 4, awe: 0, req: { trust: 0, awe: 0 }, target: 1, dest: 'arden', repeatCooldown: 4 },
  { id: 'q_escort_arden_1', city: 'arden', type: 'escort', name: '소금 상단 호위', turns: 2, risk: 1.2, cost: 40, reward: 80, trust: 5, awe: 2, req: { trust: 30, awe: 0 }, target: 1, dest: 'saltmier', repeatCooldown: 5 },
  { id: 'q_escort_castel_1', city: 'castel', type: 'escort', name: '보석 운송 호위', turns: 2, risk: 1.4, cost: 50, reward: 100, trust: 6, awe: 3, req: { trust: 50, awe: 0 }, target: 1, dest: 'arden', repeatCooldown: 6 },
  { id: 'q_escort_saltmier_1', city: 'saltmier', type: 'escort', name: '해안 순례단 호위', turns: 1, risk: 1.1, cost: 28, reward: 42, trust: 4, awe: 1, req: { trust: 15, awe: 0 }, target: 1, dest: 'castel', repeatCooldown: 4 },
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

// 저장 의뢰 인스턴스 생성(통합 측이 state에 저장). 진행도는 0, done:false로 시작한다.
export function createQuestInstance(questOrId, instanceId, acceptedTurn = null) {
  const quest = typeof questOrId === 'string' ? getQuest(questOrId) : questOrId;
  if (!quest || instanceId === undefined || instanceId === null || instanceId === '') return null;
  return {
    instanceId: String(instanceId), questId: quest.id,
    progress: { count: 0 }, done: false, claimed: false,
    acceptedTurn: typeof acceptedTurn === 'number' && Number.isFinite(acceptedTurn) ? acceptedTurn : null,
  };
}

// 저장 인스턴스의 진행도 갱신(입력 불변). done은 진행도에서 다시 계산하므로
// done 플래그만 바꿔서는 달성으로 만들 수 없다.
export function recordQuestProgress(instance, count) {
  if (!instance || typeof instance !== 'object') return null;
  const quest = getQuest(instance.questId);
  if (!quest) return null;
  const nextCount = Math.max(0, Math.floor(num(count)));
  return {
    ...instance,
    progress: { count: nextCount },
    done: evaluateQuest(quest, { count: nextCount }).done,
  };
}

function findSavedInstance(savedInstances, quest, instanceId) {
  if (!Array.isArray(savedInstances)) return null;
  return savedInstances.find((inst) => inst && typeof inst === 'object'
    && String(inst.instanceId) === String(instanceId)
    && inst.questId === quest.id) || null;
}

// 보상 청구(멱등). 지급 조건(전부 충족해야 함):
//  1) savedInstances에 questId+instanceId가 정확히 일치하는 저장 인스턴스가 있다.
//     (instanceId를 임의로 바꾸면 저장 인스턴스가 없어 재산출 불가)
//  2) 그 인스턴스가 done:true이고, 저장된 진행도 재평가로도 목표를 충족한다.
//     (done:false 목표 미달, 또는 done만 위조하고 진행도가 모자라면 0 지급)
//  3) rewardId = `${quest.id}:${instanceId}`가 paidRewardIds에 없고 claimed가 아니다.
// 반환값을 통합 측이 state에 반영한다. 은화+지급 ID를 한 번에 반영하려면
// 아래 settleQuestReward를 써서 부분 반영(은화만/ID만)을 피한다.
export function claimReward(questOrId, instanceId, paidRewardIds = [], savedInstances = []) {
  const quest = typeof questOrId === 'string' ? getQuest(questOrId) : questOrId;
  const invalid = (reason, rewardId = null) => ({ ok: false, reason, rewardId, silver: 0, trust: 0, awe: 0 });
  if (!quest || instanceId === undefined || instanceId === null || instanceId === '') {
    return invalid('invalid');
  }
  const rewardId = `${quest.id}:${instanceId}`;
  const saved = findSavedInstance(savedInstances, quest, instanceId);
  if (!saved) return invalid('unknown_instance', rewardId);
  const progressCount = saved.progress && typeof saved.progress === 'object' ? saved.progress.count : undefined;
  if (saved.done !== true || !evaluateQuest(quest, { count: progressCount }).done) {
    return invalid('not_done', rewardId);
  }
  if (saved.claimed === true
    || (Array.isArray(paidRewardIds) && paidRewardIds.includes(rewardId))) {
    return invalid('already_paid', rewardId);
  }
  return {
    ok: true, reason: null, rewardId,
    silver: cappedReward(quest), trust: num(quest.trust), awe: num(quest.awe),
  };
}

// 보상 정산(원자적 상태 전이). state: { silver, trust, awe, questInstances[], paidRewardIds[] }
// 성공 시 은화·신뢰·위압 반영, paidRewardIds에 rewardId 추가, 인스턴스 claimed 표시를
// 하나의 새 state로 한꺼번에 반환한다. 실패 시 입력 state를 그대로 반환해
// 은화만 반영되거나 지급 ID만 저장되는 부분 반영이 생기지 않는다. 입력은 불변.
export function settleQuestReward(state, instanceId) {
  const base = state && typeof state === 'object' ? state : {};
  const instances = Array.isArray(base.questInstances) ? base.questInstances : [];
  const paid = Array.isArray(base.paidRewardIds) ? base.paidRewardIds : [];
  const saved = instances.find((inst) => inst && typeof inst === 'object'
    && String(inst.instanceId) === String(instanceId)) || null;
  if (!saved) {
    return { ok: false, reason: 'unknown_instance', rewardId: null, silver: 0, trust: 0, awe: 0, state };
  }
  const claim = claimReward(saved.questId, saved.instanceId, paid, instances);
  if (!claim.ok) return { ...claim, state };
  const nextState = {
    ...base,
    silver: num(base.silver) + claim.silver,
    trust: num(base.trust) + claim.trust,
    awe: num(base.awe) + claim.awe,
    paidRewardIds: [...paid, claim.rewardId],
    questInstances: instances.map((inst) => (inst === saved ? { ...inst, claimed: true } : inst)),
  };
  return { ...claim, state: nextState };
}
