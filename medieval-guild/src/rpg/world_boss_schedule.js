// 《잿빛 길드: 심연의 상인》 — 마을 성문 침공 월드 보스 일정 순수 모듈 (블록27, MUSE)
// 턴/시간 주기별 거점 침공 등장 판정, 기여도, 방어 성공/실패 보상.
// 규칙: 화면 접근 없음, 전역 난수·벽시계 직접 읽기 없음, 상태 저장 없음(입력 -> 새 상태 반환, 입력 불변).
// 현재 턴/시각은 호출자가 인자로 넘긴다. 난수는 인자 rng만 쓰며 두 형식을 모두 받는다:
//   - 함수형: rng() -> [0,1)
//   - 엔진형: rng.next() -> [0,1)   (src/rng.js createRng)
// 경계 규약: 등장 구간은 시작 포함·종료 제외 [start, end) 다. 턴·시간 모두 동일하다.
// 보상 규약: 미등장(활성 침공 없음)·미종료 상태에서는 보상을 주지 않고 rng도 소비하지 않는다.
//   같은 침공 이벤트(eventId) 보상은 1회만 — 반환된 state(rewardClaimed+claimedEventIds)를
//   저장해야 재접속 후에도 중복 수령이 막힌다. 옛 state 재생은 순수 함수로 막을 수 없다.
// 기여도 규약: 보상은 호출자가 주장하는 값이 아니라 state에 기록된 기여도로만 계산한다.
// 수치는 테스트 가설이며 밸런스 확정 시 이 파일 안에서만 조정한다.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const isId = (v) => typeof v === 'string' && v.length > 0;

// rng 양쪽 호환 추첨. 유효한 rng가 없으면 null(없는 난수를 성공으로 치지 않음).
export function drawRng(rng) {
  const v = typeof rng === 'function' ? rng()
    : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  return Number.isFinite(v) ? clamp(v, 0, 0.999999) : null;
}

// ---------------------------------------------------------------- 일정 상수
// 턴 일정: 40턴 주기, 주기 내 31~40턴(phaseTurn 30~39)에 침공, 5턴 전부터 예고.
// 시간 일정: 6시간 주기, 주기 첫 1시간 침공, 30분 전부터 예고. (턴이 있으면 턴 우선)
export const TURN_SCHEDULE = Object.freeze({
  cycleTurns: 40, spawnStartPhase: 30, durationTurns: 10, warningTurns: 5,
});
export const TIME_SCHEDULE = Object.freeze({
  cycleMs: 6 * 60 * 60 * 1000,
  durationMs: 60 * 60 * 1000,
  warningMs: 30 * 60 * 1000,
});

export const WORLD_BOSSES = Object.freeze([
  { id: 'abyss_siege_beast', name: '심연의 공성괴수', baseHp: 9000, gateDamage: 120 },
  { id: 'ashen_gate_breaker', name: '잿빛 성문파괴자', baseHp: 11500, gateDamage: 150 },
  { id: 'salt_flood_leviathan', name: '소금홍수 리바이어던', baseHp: 14000, gateDamage: 180 },
].map((b) => Object.freeze(b)));

const BOSS_BY_ID = new Map(WORLD_BOSSES.map((b) => [b.id, b]));
export const getWorldBoss = (id) => BOSS_BY_ID.get(id) || null;

// 주기 번호로 보스 순환 + 주기가 지날수록 체력 소폭 상승(상한 +50%).
export function bossForCycle(cycleIndex) {
  const cycle = Math.max(0, Math.floor(num(cycleIndex)));
  const boss = WORLD_BOSSES[cycle % WORLD_BOSSES.length];
  const hpScale = 1 + Math.min(0.5, cycle * 0.05);
  return { ...boss, cycleIndex: cycle, maxHp: Math.round(boss.baseHp * hpScale) };
}

// ---------------------------------------------------------------- 등장 판정
// 반환: { mode:'turn'|'time'|null, phase:'active'|'warning'|'idle', active,
//         cycleIndex, eventId(활성/예고 시), boss, startsIn, endsIn }
// startsIn/endsIn 단위는 mode에 따라 턴 또는 ms. 활성 중 startsIn=0, 비활성 중 endsIn=0.
export function invasionAtTurn(turn) {
  const s = TURN_SCHEDULE;
  if (!Number.isFinite(turn) || turn < 1) {
    return { mode: 'turn', phase: 'idle', active: false, cycleIndex: null, eventId: null, boss: null, startsIn: null, endsIn: 0, reason: 'invalid_turn' };
  }
  const t = Math.floor(turn);
  const cycleIndex = Math.floor((t - 1) / s.cycleTurns);
  const phaseTurn = (t - 1) % s.cycleTurns; // 0-based 주기 내 위치
  const start = s.spawnStartPhase;
  const end = start + s.durationTurns; // 종료 제외
  const boss = bossForCycle(cycleIndex);
  const eventId = `world_boss_turn_${cycleIndex}`;
  if (phaseTurn >= start && phaseTurn < end) {
    return { mode: 'turn', phase: 'active', active: true, cycleIndex, eventId, boss, startsIn: 0, endsIn: end - phaseTurn, reason: null };
  }
  if (phaseTurn >= start - s.warningTurns && phaseTurn < start) {
    return { mode: 'turn', phase: 'warning', active: false, cycleIndex, eventId, boss, startsIn: start - phaseTurn, endsIn: 0, reason: null };
  }
  // 다음 침공까지: 이번 주기 시작 전이면 그만큼, 지났으면 다음 주기 시작까지.
  const startsIn = phaseTurn < start ? start - phaseTurn : s.cycleTurns - phaseTurn + start;
  const nextCycle = phaseTurn < start ? cycleIndex : cycleIndex + 1;
  return { mode: 'turn', phase: 'idle', active: false, cycleIndex, eventId: null, boss: bossForCycle(nextCycle), startsIn, endsIn: 0, reason: null };
}

export function invasionAtTime(nowMs) {
  const s = TIME_SCHEDULE;
  if (!Number.isFinite(nowMs) || nowMs < 0) {
    return { mode: 'time', phase: 'idle', active: false, cycleIndex: null, eventId: null, boss: null, startsIn: null, endsIn: 0, reason: 'invalid_time' };
  }
  const cycleIndex = Math.floor(nowMs / s.cycleMs);
  const phaseMs = nowMs - cycleIndex * s.cycleMs;
  const boss = bossForCycle(cycleIndex);
  const eventId = `world_boss_time_${cycleIndex * s.cycleMs}`;
  if (phaseMs < s.durationMs) {
    return { mode: 'time', phase: 'active', active: true, cycleIndex, eventId, boss, startsIn: 0, endsIn: s.durationMs - phaseMs, reason: null };
  }
  if (phaseMs >= s.cycleMs - s.warningMs) {
    const nextCycle = cycleIndex + 1;
    return { mode: 'time', phase: 'warning', active: false, cycleIndex: nextCycle, eventId: `world_boss_time_${nextCycle * s.cycleMs}`, boss: bossForCycle(nextCycle), startsIn: s.cycleMs - phaseMs, endsIn: 0, reason: null };
  }
  return { mode: 'time', phase: 'idle', active: false, cycleIndex, eventId: null, boss: bossForCycle(cycleIndex + 1), startsIn: s.cycleMs - phaseMs, endsIn: 0, reason: null };
}

// 통합 판정. 유효한 턴이 있으면 턴 기준이 우선한다(벽시계 조작으로 침공을 앞당길 수 없음).
// 턴이 없을 때만 시간 기준을 보조로 쓴다. 둘 다 없으면 미등장(idle).
export function invasionSchedule(opts = {}) {
  if (Number.isFinite(opts.turn) && opts.turn >= 1) return invasionAtTurn(opts.turn);
  if (Number.isFinite(opts.nowMs) && opts.nowMs >= 0) return invasionAtTime(opts.nowMs);
  return { mode: null, phase: 'idle', active: false, cycleIndex: null, eventId: null, boss: null, startsIn: null, endsIn: 0, reason: 'no_clock' };
}

// ---------------------------------------------------------------- 침공 상태
export const GATE_MAX_HP = 1000;

// 활성 일정에서만 침공 상태를 만든다. 미등장/예고/idle이면 null —
// 이 null이 이후 모든 보상 경로의 미등장 차단 근거가 된다.
export function createInvasion(schedule) {
  if (!schedule || !schedule.active || !isId(schedule.eventId) || !schedule.boss) return null;
  const boss = getWorldBoss(schedule.boss.id);
  if (!boss) return null;
  const maxHp = Math.max(1, Math.round(num(schedule.boss.maxHp, boss.baseHp)));
  return {
    eventId: schedule.eventId,
    bossId: boss.id,
    cycleIndex: Math.max(0, Math.floor(num(schedule.cycleIndex))),
    mode: schedule.mode === 'time' ? 'time' : 'turn',
    hp: maxHp, maxHp,
    gateHp: GATE_MAX_HP, maxGateHp: GATE_MAX_HP,
    contribution: 0,
    contributions: {},
    status: 'active', // active | defended | failed
    outcome: null, // slain | survived | gate_fallen
    rewardClaimed: false,
    claimedEventIds: [],
  };
}

const isInvasionState = (state) => !!state && typeof state === 'object'
  && isId(state.eventId) && !!getWorldBoss(state.bossId);

// 기여 기록: 보스에게 준 피해만큼 기여도가 오른다. 과잉 피해(오버킬)는
// 남은 체력까지만 기여로 인정해 기여도 파밍을 막는다. 음수/NaN 피해는 0.
// 종료된 침공·미등장 상태에서는 무변경 차단.
export function applyInvasionHit(state, damage, opts = {}) {
  if (!isInvasionState(state)) {
    return { state, dealt: 0, contributionGained: 0, defeated: false, ok: false, reason: 'not_spawned' };
  }
  if (state.status !== 'active') {
    return { state, dealt: 0, contributionGained: 0, defeated: state.outcome === 'slain', ok: false, reason: 'already_resolved' };
  }
  const dealt = Math.min(Math.max(0, Math.round(num(damage))), Math.max(0, num(state.hp)));
  const hp = Math.max(0, num(state.hp) - dealt);
  const playerId = isId(opts.playerId) ? opts.playerId : 'guild';
  const contributions = { ...(state.contributions || {}) };
  contributions[playerId] = Math.max(0, num(contributions[playerId])) + dealt;
  const defeated = hp <= 0;
  return {
    ok: true, reason: null, dealt, contributionGained: dealt, defeated,
    state: {
      ...state, hp, contributions,
      contribution: Math.max(0, num(state.contribution)) + dealt,
      status: defeated ? 'defended' : 'active',
      outcome: defeated ? 'slain' : null,
    },
  };
}

// 비전투 기여(수리·치료·버프 등). 피해와 달리 보스 체력을 깎지 않지만
// 1회 상한을 둬 무한 파밍을 막는다. 음수/NaN은 0으로 클램프.
export const SUPPORT_CONTRIBUTION_CAP = 300;
export function recordSupportContribution(state, points, opts = {}) {
  if (!isInvasionState(state)) {
    return { state, contributionGained: 0, ok: false, reason: 'not_spawned' };
  }
  if (state.status !== 'active') {
    return { state, contributionGained: 0, ok: false, reason: 'already_resolved' };
  }
  const gained = clamp(Math.round(num(points)), 0, SUPPORT_CONTRIBUTION_CAP);
  const playerId = isId(opts.playerId) ? opts.playerId : 'guild';
  const contributions = { ...(state.contributions || {}) };
  contributions[playerId] = Math.max(0, num(contributions[playerId])) + gained;
  return {
    ok: true, reason: null, contributionGained: gained,
    state: { ...state, contributions, contribution: Math.max(0, num(state.contribution)) + gained },
  };
}

// 보스의 성문 공격. 성문이 무너지면 방어 실패로 종료된다. 음수/NaN은 0.
export function applyGateDamage(state, damage) {
  if (!isInvasionState(state)) {
    return { state, dealt: 0, gateFallen: false, ok: false, reason: 'not_spawned' };
  }
  if (state.status !== 'active') {
    return { state, dealt: 0, gateFallen: state.outcome === 'gate_fallen', ok: false, reason: 'already_resolved' };
  }
  const dealt = Math.min(Math.max(0, Math.round(num(damage))), Math.max(0, num(state.gateHp)));
  const gateHp = Math.max(0, num(state.gateHp) - dealt);
  const gateFallen = gateHp <= 0;
  return {
    ok: true, reason: null, dealt, gateFallen,
    state: {
      ...state, gateHp,
      status: gateFallen ? 'failed' : 'active',
      outcome: gateFallen ? 'gate_fallen' : null,
    },
  };
}

// 침공 구간 종료 처리. 보스가 살아 있어도 성문이 버텼으면 방어 성공(생존)으로
// 종료하되 보상은 격파보다 낮다. 이미 종료됐으면 그대로(멱등).
export function expireInvasion(state) {
  if (!isInvasionState(state)) return { state, ok: false, reason: 'not_spawned' };
  if (state.status !== 'active') return { state, ok: true, reason: 'already_resolved' };
  const survived = num(state.gateHp) > 0;
  return {
    ok: true, reason: null,
    state: {
      ...state,
      status: survived ? 'defended' : 'failed',
      outcome: survived ? 'survived' : 'gate_fallen',
    },
  };
}

// ---------------------------------------------------------------- 기여도 등급·보상
export const CONTRIBUTION_TIERS = Object.freeze([
  Object.freeze({ id: 'legend', min: 4000, silver: 3000, itemChance: 0.5, itemTier: 'legendary' }),
  Object.freeze({ id: 'gold', min: 1500, silver: 1800, itemChance: 0.35, itemTier: 'rare' }),
  Object.freeze({ id: 'silver', min: 500, silver: 900, itemChance: 0.2, itemTier: 'rare' }),
  Object.freeze({ id: 'bronze', min: 100, silver: 400, itemChance: 0.08, itemTier: 'common' }),
]);
export const MIN_REWARD_CONTRIBUTION = CONTRIBUTION_TIERS[CONTRIBUTION_TIERS.length - 1].min;

// 음수/NaN 기여도는 0 취급 -> 등급 없음(null).
export function contributionTier(contribution) {
  const c = Math.max(0, num(contribution));
  return CONTRIBUTION_TIERS.find((t) => c >= t.min) || null;
}

// 결과별 보상 배율: 격파 100%, 생존 방어 60%, 성문 함락 25%(위로 보상, 최소 기여 필요).
export const OUTCOME_REWARD_SCALE = Object.freeze({ slain: 1, survived: 0.6, gate_fallen: 0.25 });

// 방어 보상 수령. 차단 순서(모두 rng 미소비·상태 무변경):
//   미등장(not_spawned) -> 중복(already_claimed) -> 미종료(not_resolved)
//   -> 기여 부족(insufficient_contribution)
// 성공 시 은화는 결정적(등급 은화 x 결과 배율 + 기여 보너스), 아이템만 rng 추첨.
// rng가 없으면 아이템 없이 은화만 지급한다(없는 난수를 아이템 성공으로 치지 않음).
// opts.contribution 같은 주장값은 받지 않는다 — 기록된 state.contribution만 본다.
export function claimDefenseReward(state, opts = {}) {
  const blocked = (reason) => ({ state, ok: false, reason, reward: null });
  if (!isInvasionState(state)) return blocked('not_spawned');
  const claimed = Array.isArray(state.claimedEventIds) ? state.claimedEventIds : [];
  if (state.rewardClaimed || claimed.includes(state.eventId)) return blocked('already_claimed');
  if (state.status !== 'defended' && state.status !== 'failed') return blocked('not_resolved');
  const tier = contributionTier(state.contribution);
  if (!tier) return blocked('insufficient_contribution');
  const scale = OUTCOME_REWARD_SCALE[state.outcome] ?? 0;
  if (!(scale > 0)) return blocked('not_resolved');
  const contributionBonus = Math.floor(Math.max(0, num(state.contribution)) * 0.05);
  const silver = Math.round((tier.silver + contributionBonus) * scale);
  const roll = drawRng(opts.rng);
  const itemTier = roll !== null && roll < tier.itemChance * scale ? tier.itemTier : null;
  return {
    ok: true, reason: null,
    reward: { silver, itemTier, tierId: tier.id, outcome: state.outcome, scale },
    state: {
      ...state, rewardClaimed: true,
      claimedEventIds: [...claimed, state.eventId],
    },
  };
}

// ---------------------------------------------------------------- 데이터 검증
export function validateWorldBossData() {
  const errors = [];
  if (WORLD_BOSSES.length < 1) errors.push('no world bosses');
  if (new Set(WORLD_BOSSES.map((b) => b.id)).size !== WORLD_BOSSES.length) errors.push('boss id 중복');
  for (const b of WORLD_BOSSES) {
    if (!(b.baseHp > 0 && b.gateDamage > 0)) errors.push(`bad stats: ${b.id}`);
  }
  const t = TURN_SCHEDULE;
  if (!(t.spawnStartPhase >= t.warningTurns)) errors.push('turn warning overlaps cycle start');
  if (!(t.spawnStartPhase + t.durationTurns <= t.cycleTurns)) errors.push('turn window exceeds cycle');
  const tm = TIME_SCHEDULE;
  if (!(tm.durationMs + tm.warningMs < tm.cycleMs)) errors.push('time window overlaps warning');
  for (let i = 1; i < CONTRIBUTION_TIERS.length; i += 1) {
    if (!(CONTRIBUTION_TIERS[i].min < CONTRIBUTION_TIERS[i - 1].min)) errors.push('tier order');
    if (!(CONTRIBUTION_TIERS[i].silver < CONTRIBUTION_TIERS[i - 1].silver)) errors.push('tier silver order');
  }
  return errors;
}
