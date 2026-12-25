// 대기 용병 파견·오프라인 정산 모듈 (MUSE, 블록 17) — 순수 함수만.
// 화면 접근·전역 난수·벽시계 직접 읽기 금지. 상태는 입력으로 받아 새
// 객체로 반환하고 입력은 절대 변형하지 않는다. 난수는 함수 rng() 또는
// { next() } 객체 양쪽 호환이며, 보너스를 굴릴 때만 소비한다.
//
// 닷 ACK 핵심:
// - 게임 턴 기준 우선: currentTurn 이 주어지면 경과 구간은 턴 차이로만
//   계산하고 벽시계(nowMs)는 무시한다. 시계를 앞으로 돌리거나 되돌려도
//   턴이 진행되지 않으면 보상은 늘지 않는다. 턴이 없을 때만 벽시계를
//   보조로 쓰며, 그 경우에도 파견 기간(durationTurns)이 상한이다.
// - 출전 중 용병 중복 파견 차단: 파티 출전/전투/부상 상태이거나 이미
//   활성 파견 중인 용병은 다시 파견할 수 없다.
// - 같은 구간 재수령 차단: 정산 구간 [fromTurn, toTurn) 은 claimKey 로
//   기록되고, claimedThroughTurn 이 되감기거나 같은 턴으로 다시 정산해도
//   같은 구간 보상은 두 번 지급되지 않는다(멱등).
// - 음수/역전 클램프: 음수 턴·기간·보상률, 종료보다 앞선 현재 턴,
//   시작보다 이른 벽시계는 모두 0 구간/0 보상으로 클램프된다.
//
// 수치는 테스트 가설이다. 본체 통합 시 정산 결과(state + rewards)는
// 한 번에 저장해야 한다. 이 모듈은 지급 자체를 하지 않고 계산만 한다.

const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
// 턴 값 정규화: 유한수가 아니면 null, 음수는 0, 소수는 버림.
const turnOf = (v) => (typeof v === 'number' && Number.isFinite(v)
  ? Math.max(0, Math.floor(v)) : null);

// rng: () => [0,1) 함수 또는 { next() } 객체. 잘못된 rng 는 null 을
// 반환해 보너스 굴림 없이 결정적 기본 보상만 지급하게 한다.
export function rngValue(rng) {
  const v = typeof rng === 'function'
    ? rng()
    : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  return typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, 0.999999) : null;
}

// ── 파견지 3종 ────────────────────────────────────────────────────
// silverPerTurn/resourcePerTurn: 턴당 기본 보상. bonusChance: 정산
// 1회당 보너스 굴림 성공 확률. minTurns/maxTurns: 파견 기간 클램프 범위.
const site = (id, name, resource, silverPerTurn, resourcePerTurn,
  bonusChance, bonusSilver, desc) => Object.freeze({
  id, name, resource, silverPerTurn, resourcePerTurn,
  bonusChance, bonusSilver, minTurns: 1, maxTurns: 24, desc,
});

export const EXPEDITION_SITES = Object.freeze([
  site('mine', '광산', 'ore', 8, 2, 0.20, 25,
    '대기 용병이 광맥을 캐 은화와 광석을 가져온다.'),
  site('scout', '정찰', 'intel', 5, 2, 0.25, 15,
    '주변을 정찰해 은화와 정보를 가져온다.'),
  site('ruins', '유적', 'artifact', 12, 1, 0.15, 60,
    '옛 유적을 뒤져 은화와 유물을 가져온다. 보너스가 크다.'),
]);

const SITE_ALIASES = Object.freeze({
  mine: 'mine', '광산': 'mine',
  scout: 'scout', scouting: 'scout', '정찰': 'scout',
  ruins: 'ruins', ruin: 'ruins', '유적': 'ruins',
});
const SITE_BY_ID = new Map(EXPEDITION_SITES.map((s) => [s.id, s]));

export function normalizeSite(key) {
  if (typeof key !== 'string') return null;
  return SITE_ALIASES[key.trim().toLowerCase()] || null;
}

export function getSite(key) {
  const id = normalizeSite(key);
  return id ? SITE_BY_ID.get(id) : null;
}

export function listSites() {
  return EXPEDITION_SITES.map((s) => ({ ...s }));
}

// ── 용병 상태 ─────────────────────────────────────────────────────
// 대기(idle/대기/available)만 파견 가능. 출전·전투·파견 중·부상은 차단.
const IDLE_STATUSES = new Set(['idle', 'available', 'waiting', '대기', '대기중']);
const BUSY_REASONS = Object.freeze({
  deployed: 'mercenary_deployed', '출전': 'mercenary_deployed',
  '출전중': 'mercenary_deployed', party: 'mercenary_deployed',
  battle: 'mercenary_deployed', '전투': 'mercenary_deployed',
  '전투중': 'mercenary_deployed',
  expedition: 'already_dispatched', dispatched: 'already_dispatched',
  '파견': 'already_dispatched', '파견중': 'already_dispatched',
  injured: 'mercenary_injured', '부상': 'mercenary_injured',
  dead: 'mercenary_unavailable', '사망': 'mercenary_unavailable',
});

export function mercenaryIdOf(mercenary) {
  if (typeof mercenary === 'string' && mercenary !== '') return mercenary;
  if (typeof mercenary === 'number' && Number.isFinite(mercenary)) return String(mercenary);
  if (isPlainObject(mercenary)) {
    const id = mercenary.id ?? mercenary.uid ?? mercenary.mercenaryId;
    if (typeof id === 'string' && id !== '') return id;
    if (typeof id === 'number' && Number.isFinite(id)) return String(id);
  }
  return null;
}

// 용병 자체 상태만으로 본 파견 가능 여부. 상태 표기가 없으면 대기로 본다.
export function mercenaryBusyReason(mercenary) {
  if (!isPlainObject(mercenary)) return null;
  if (mercenary.deployed === true || mercenary.inParty === true
    || mercenary.inBattle === true) return 'mercenary_deployed';
  if (mercenary.onExpedition === true || mercenary.dispatched === true) {
    return 'already_dispatched';
  }
  if (mercenary.injured === true) return 'mercenary_injured';
  const status = mercenary.status ?? mercenary.state;
  if (typeof status !== 'string' || status.trim() === '') return null;
  const key = status.trim().toLowerCase();
  if (IDLE_STATUSES.has(key)) return null;
  return BUSY_REASONS[key] || 'mercenary_unavailable';
}

// ── 상태 ──────────────────────────────────────────────────────────
// state: { expeditions: [...], settledClaimKeys: [...] }
// expedition: { id, mercenaryId, siteId, startTurn, durationTurns,
//   endTurn, claimedThroughTurn, status, power, startMs }
export function createExpeditionState() {
  return { expeditions: [], settledClaimKeys: [] };
}

function normalizeState(state) {
  const s = isPlainObject(state) ? state : {};
  return {
    expeditions: Array.isArray(s.expeditions)
      ? s.expeditions.filter(isPlainObject).map((e) => ({ ...e })) : [],
    settledClaimKeys: Array.isArray(s.settledClaimKeys)
      ? s.settledClaimKeys.filter((k) => typeof k === 'string') : [],
  };
}

export function activeExpeditions(state) {
  return normalizeState(state).expeditions
    .filter((e) => e.status === 'active');
}

export function findExpedition(state, expeditionId) {
  if (typeof expeditionId !== 'string' || expeditionId === '') return null;
  return normalizeState(state).expeditions
    .find((e) => e.id === expeditionId) || null;
}

// 이 용병이 지금 파견 가능한가. opts.deployedIds: 출전 중 용병 id 목록.
export function isMercenaryAvailable(state, mercenary, opts = {}) {
  const o = isPlainObject(opts) ? opts : {};
  const id = mercenaryIdOf(mercenary);
  if (id === null) return false;
  if (mercenaryBusyReason(mercenary) !== null) return false;
  const deployedIds = Array.isArray(o.deployedIds) ? o.deployedIds : [];
  if (deployedIds.map(String).includes(id)) return false;
  return !activeExpeditions(state).some((e) => e.mercenaryId === id);
}

// 기간 클램프: 음수/0/소수는 최소 기간으로, 상한 초과는 상한으로.
export function clampDuration(siteKey, durationTurns) {
  const s = getSite(siteKey);
  const min = s ? s.minTurns : 1;
  const max = s ? s.maxTurns : 24;
  const d = turnOf(durationTurns);
  if (d === null) return min;
  return clamp(d, min, max);
}

// ── 파견 ──────────────────────────────────────────────────────────
// input: { mercenary | mercenaryId, site, currentTurn, durationTurns,
//          expeditionId?, deployedIds?, startMs? }
// 실패 시 ok:false + reason, state 는 입력과 같은 참조(무변경),
// 난수는 쓰지 않는다. 성공 시 새 state 와 expedition 을 반환한다.
export function dispatchExpedition(state, input = {}) {
  const fail = (reason) => ({ ok: false, reason, state, expedition: null });
  const inp = isPlainObject(input) ? input : {};
  const mercenary = inp.mercenary ?? inp.mercenaryId;
  const mercenaryId = mercenaryIdOf(mercenary);
  if (mercenaryId === null) return fail('invalid_mercenary');
  const s = getSite(inp.site ?? inp.siteId);
  if (!s) return fail('unknown_site');
  const busy = mercenaryBusyReason(mercenary);
  if (busy !== null) return fail(busy);
  const deployedIds = Array.isArray(inp.deployedIds) ? inp.deployedIds : [];
  if (deployedIds.map(String).includes(mercenaryId)) {
    return fail('mercenary_deployed');
  }

  const next = normalizeState(state);
  if (next.expeditions.some(
    (e) => e.status === 'active' && e.mercenaryId === mercenaryId)) {
    return fail('already_dispatched');
  }
  const startTurn = turnOf(inp.currentTurn) ?? 0;
  const durationTurns = clampDuration(s.id, inp.durationTurns);
  const id = typeof inp.expeditionId === 'string' && inp.expeditionId !== ''
    ? inp.expeditionId
    : `${mercenaryId}:${s.id}:${startTurn}`;
  if (next.expeditions.some((e) => e.id === id && e.status === 'active')) {
    return fail('duplicate_expedition');
  }
  const power = isPlainObject(mercenary)
    ? clamp(num(mercenary.power ?? mercenary.level, 0), 0, 100) : 0;
  const expedition = {
    id,
    mercenaryId,
    siteId: s.id,
    startTurn,
    durationTurns,
    endTurn: startTurn + durationTurns,
    claimedThroughTurn: startTurn,
    status: 'active',
    power,
    startMs: typeof inp.startMs === 'number' && Number.isFinite(inp.startMs)
      ? inp.startMs : null,
  };
  next.expeditions.push(expedition);
  return { ok: true, reason: 'dispatched', state: next, expedition: { ...expedition } };
}

// ── 경과 구간 ─────────────────────────────────────────────────────
// 닷 ACK: currentTurn 이 있으면 턴 기준만 쓴다(벽시계 무시). 턴이 없을
// 때만 벽시계 보조: floor((nowMs-startMs)/msPerTurn). 어느 쪽이든
// [0, durationTurns] 로 클램프되어 음수/역전/초과 경과는 생기지 않는다.
export const DEFAULT_MS_PER_TURN = 3600000; // 보조 계산용 1턴 = 1시간 가설

export function elapsedTurns(expedition, opts = {}) {
  if (!isPlainObject(expedition)) return 0;
  const o = isPlainObject(opts) ? opts : {};
  const startTurn = turnOf(expedition.startTurn) ?? 0;
  const duration = clamp(turnOf(expedition.durationTurns) ?? 0, 0,
    getSite(expedition.siteId)?.maxTurns ?? 24);
  const currentTurn = turnOf(o.currentTurn);
  if (currentTurn !== null) {
    return clamp(currentTurn - startTurn, 0, duration);
  }
  const nowMs = typeof o.nowMs === 'number' && Number.isFinite(o.nowMs)
    ? o.nowMs : null;
  const startMs = typeof expedition.startMs === 'number'
    && Number.isFinite(expedition.startMs) ? expedition.startMs : null;
  if (nowMs === null || startMs === null) return 0;
  const msPerTurn = num(o.msPerTurn, DEFAULT_MS_PER_TURN);
  if (!(msPerTurn > 0)) return 0;
  return clamp(Math.floor((nowMs - startMs) / msPerTurn), 0, duration);
}

// 정산 가능한 구간 [fromTurn, toTurn). 역전/음수는 빈 구간이 된다.
export function claimableInterval(expedition, opts = {}) {
  if (!isPlainObject(expedition)) return { fromTurn: 0, toTurn: 0, turns: 0 };
  const startTurn = turnOf(expedition.startTurn) ?? 0;
  const endTurn = Math.max(startTurn,
    turnOf(expedition.endTurn) ?? startTurn);
  const claimed = clamp(turnOf(expedition.claimedThroughTurn) ?? startTurn,
    startTurn, endTurn);
  const reached = startTurn + elapsedTurns(expedition, opts);
  const toTurn = clamp(reached, claimed, endTurn);
  return { fromTurn: claimed, toTurn, turns: Math.max(0, toTurn - claimed) };
}

export function expeditionProgress(expedition, opts = {}) {
  if (!isPlainObject(expedition)) return 0;
  const duration = turnOf(expedition.durationTurns) ?? 0;
  if (duration <= 0) return expedition.status === 'active' ? 0 : 1;
  return clamp(elapsedTurns(expedition, opts) / duration, 0, 1);
}

export function isExpeditionComplete(expedition, opts = {}) {
  if (!isPlainObject(expedition)) return false;
  if (expedition.status !== 'active') return true;
  const duration = turnOf(expedition.durationTurns) ?? 0;
  return duration > 0 && elapsedTurns(expedition, opts) >= duration;
}

// ── 보상 계산 ─────────────────────────────────────────────────────
// turns 음수/소수는 0 이상 정수로 클램프. rates 덮어쓰기의 음수 보상률도
// 0 으로 클램프되어 음수 보상은 절대 나오지 않는다. rng 를 주면 정산
// 구간당 보너스 굴림 1회, 없으면 결정적 기본 보상만.
export function computeReward(siteKey, turns, opts = {}) {
  const s = getSite(siteKey);
  const zero = {
    silver: 0, resource: s ? s.resource : null, resourceAmount: 0,
    bonusSilver: 0, bonus: false, turns: 0,
  };
  if (!s) return zero;
  const o = isPlainObject(opts) ? opts : {};
  const t = turnOf(turns) ?? 0;
  if (t <= 0) return zero;
  const rates = isPlainObject(o.rates) ? o.rates : {};
  const silverPerTurn = Math.max(0, num(rates.silverPerTurn, s.silverPerTurn));
  const resourcePerTurn = Math.max(0,
    num(rates.resourcePerTurn, s.resourcePerTurn));
  const power = clamp(num(o.power, 0), 0, 100);
  let silver = Math.floor(t * silverPerTurn + (t * power) / 10);
  const resourceAmount = Math.floor(t * resourcePerTurn);
  let bonusSilver = 0;
  let bonus = false;
  if (o.rng !== undefined && o.rng !== null) {
    const roll = rngValue(o.rng);
    const chance = clamp(num(rates.bonusChance, s.bonusChance), 0, 1);
    if (roll !== null && roll < chance) {
      bonus = true;
      bonusSilver = Math.max(0, Math.floor(num(rates.bonusSilver, s.bonusSilver)));
      silver += bonusSilver;
    }
  }
  return {
    silver: Math.max(0, silver), resource: s.resource,
    resourceAmount: Math.max(0, resourceAmount),
    bonusSilver, bonus, turns: t,
  };
}

export function claimKeyOf(expeditionId, fromTurn, toTurn) {
  return `${String(expeditionId)}:${turnOf(fromTurn) ?? 0}-${turnOf(toTurn) ?? 0}`;
}

// ── 정산 ──────────────────────────────────────────────────────────
// opts: { currentTurn, nowMs?, msPerTurn?, rng?, rates? }
// - 구간이 비었으면(같은 턴 재수령/역전/미경과) ok:false, 보상 0,
//   state 무변경(같은 참조), 난수 미소비.
// - claimKey 가 이미 기록돼 있으면 claimedThroughTurn 이 되감겼어도
//   같은 구간 재수령으로 차단한다.
// - 성공 시 claimedThroughTurn 전진 + claimKey 기록을 새 state 로 반환.
//   기간을 다 채우면 status:'completed' 가 되어 용병이 풀린다.
export function settleExpedition(state, expeditionId, opts = {}) {
  const o = isPlainObject(opts) ? opts : {};
  const zeroReward = (siteId) => computeReward(siteId, 0);
  const fail = (reason, expedition = null) => ({
    ok: false, reason, state, expedition,
    rewards: zeroReward(expedition?.siteId),
    interval: expedition ? claimableInterval(expedition, o)
      : { fromTurn: 0, toTurn: 0, turns: 0 },
    claimKey: null,
  });
  const current = normalizeState(state);
  const idx = current.expeditions.findIndex((e) => e.id === expeditionId);
  if (idx < 0) return fail('expedition_not_found');
  const expedition = current.expeditions[idx];
  if (expedition.status !== 'active') {
    return fail('already_settled', { ...expedition });
  }
  const interval = claimableInterval(expedition, o);
  if (interval.turns <= 0) {
    const reachedEnd = (turnOf(expedition.claimedThroughTurn) ?? 0)
      >= (turnOf(expedition.endTurn) ?? 0);
    return fail(reachedEnd ? 'already_settled' : 'nothing_to_claim',
      { ...expedition });
  }
  const claimKey = claimKeyOf(expedition.id, interval.fromTurn, interval.toTurn);
  if (current.settledClaimKeys.includes(claimKey)) {
    return fail('duplicate_claim', { ...expedition });
  }
  const rewards = computeReward(expedition.siteId, interval.turns, {
    rng: o.rng, rates: o.rates, power: expedition.power,
  });
  const updated = {
    ...expedition,
    claimedThroughTurn: interval.toTurn,
    status: interval.toTurn >= (turnOf(expedition.endTurn) ?? interval.toTurn)
      ? 'completed' : 'active',
  };
  current.expeditions[idx] = updated;
  current.settledClaimKeys.push(claimKey);
  return {
    ok: true, reason: 'settled', state: current,
    expedition: { ...updated }, rewards, interval, claimKey,
  };
}

// ── 조기 귀환 ─────────────────────────────────────────────────────
// 지금까지 경과한 구간만 정산하고 파견을 종료해 용병을 푼다. 경과가
// 없으면 보상 0 으로 종료만 한다. 이미 종료된 파견은 차단(중복 정산 방지).
export function recallExpedition(state, expeditionId, opts = {}) {
  const o = isPlainObject(opts) ? opts : {};
  const current = normalizeState(state);
  const idx = current.expeditions.findIndex((e) => e.id === expeditionId);
  if (idx < 0) {
    return {
      ok: false, reason: 'expedition_not_found', state, expedition: null,
      rewards: computeReward(null, 0),
      interval: { fromTurn: 0, toTurn: 0, turns: 0 }, claimKey: null,
    };
  }
  const expedition = current.expeditions[idx];
  if (expedition.status !== 'active') {
    return {
      ok: false, reason: 'already_settled', state,
      expedition: { ...expedition },
      rewards: computeReward(expedition.siteId, 0),
      interval: claimableInterval(expedition, o), claimKey: null,
    };
  }
  const settled = settleExpedition(state, expeditionId, o);
  const base = settled.ok ? normalizeState(settled.state) : current;
  const at = base.expeditions.findIndex((e) => e.id === expeditionId);
  base.expeditions[at] = { ...base.expeditions[at], status: 'recalled' };
  return {
    ok: true, reason: 'recalled', state: base,
    expedition: { ...base.expeditions[at] },
    rewards: settled.rewards, interval: settled.interval,
    claimKey: settled.claimKey,
  };
}

// 데이터 자체 검증(빈 배열 = 유효).
export function validateExpeditionData() {
  const errors = [];
  if (EXPEDITION_SITES.length !== 3) errors.push('site_count');
  for (const name of ['광산', '정찰', '유적']) {
    if (!getSite(name)) errors.push(`missing_site:${name}`);
  }
  for (const s of EXPEDITION_SITES) {
    if (!(s.silverPerTurn >= 0) || !(s.resourcePerTurn >= 0)) {
      errors.push(`negative_rate:${s.id}`);
    }
    if (!(s.bonusChance >= 0 && s.bonusChance <= 1)) {
      errors.push(`bonus_chance:${s.id}`);
    }
    if (!(s.minTurns >= 1 && s.maxTurns >= s.minTurns)) {
      errors.push(`duration_range:${s.id}`);
    }
  }
  return errors;
}
