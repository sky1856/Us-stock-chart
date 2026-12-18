// shrines_curses.js — 성소(shrine) 10종 + 상태이상/저주 (블록 O)
// 순수 함수만: DOM 접근 없음, 내장 난수 없음, 입력 객체/배열을 변경하지 않는다.
//
// 규칙 명시 (닷 보완 반영):
// - 성소는 sc_ 접두사 id 10종. 각 성소는 durationTurns와 durationMs를
//   모두 가지며, 활성 구간은 반열린 구간이다:
//     activatedTurn <= turn < expiresTurn
//     activatedAtMs <= nowMs < expiresAtMs
//   즉 turn === expiresTurn 이거나 nowMs === expiresAtMs 인 경계에서는
//   이미 만료다(둘 중 하나만 닿아도 만료). 틱은 현재 turn/nowMs가 활성
//   구간 안일 때만 효과를 낸다.
// - 같은 성소 재활성화는 중첩(stack)이 아니라 갱신(refresh)이다:
//   항목은 1개로 유지되고 stacks는 항상 1이며 만료 시점만 새로 잡힌다.
//   서로 다른 성소는 공존한다.
// - 보석 성소(sc_gem)는 틱마다 RNG를 1회 굴린다. RNG는 함수형 rng()와
//   { next() } 객체를 모두 받는다. 반환값이 유한하고 0 <= v < 1 이
//   아니면(NaN 포함) 틱 전체가 invalid_rng 로 거부되고, 보석 지급도
//   독 피해도 없으며 tickId도 기록되지 않는다(같은 tickId로 재시도 가능).
// - 상태이상/저주는 7종(poison/freeze/burn/shock/amplify/weaken/bleed).
//   각 정의가 maxStacks를 가진다: poison/burn/shock/amplify/weaken/bleed는
//   상한까지 중첩되고, freeze는 중첩 없이 갱신만 된다. 재적용은 항상
//   지속시간을 갱신한다. 틱 피해는 스택 수에 비례한다.
// - 저항 감소(decay) 순서 고정 — difficulty cap과의 순서가 결과를 바꾸므로
//   아래 순서를 계약으로 못 박는다:
//     1) raw = base + difficultyBonus + shrineBonus   (캡 적용 전 합산)
//     2) immune = raw >= 100                          (캡 전 값으로 판정)
//     3) 유효 감소량 = immune ? reduction / 5 : reduction
//        (면역 대상에게는 저항 감소가 1/5만 적용된다)
//     4) uncapped = raw - 유효 감소량
//     5) effective = clamp(uncapped, -100, 95)        (하한 -100, 캡 95)
//   반례: base 80 + difficulty 40 - reduction 50 은 raw 120(면역)이라
//   감소가 10만 적용돼 uncapped 110, effective 95, 여전히 면역이다.
//   캡을 먼저 적용하면 95-50=45가 되지만 그 순서는 쓰지 않는다.
//   피해 계산은 uncapped >= 100 이면 0(면역), 아니면 effective를 쓴다.
// - 틱 멱등(논리 틱): tickId만으로는 부족하다 — 호출자가 tickId만 바꿔
//   같은 turn/nowMs로 다시 부르면 피해·보상이 이중 지급된다. 그래서
//   논리 틱의 정체성은 공용 순번인 (turn, nowMs) 쌍으로 고정한다.
//   turn과 nowMs는 만료 판정에 둘 다 쓰이고, 그 쌍이 곧 논리 틱 1개다.
//   성공한 틱은 processedTickIds(tickId 원장)와
//   processedLogicalTicks({tickId, turn, nowMs} 원장)에 같은 순서로
//   1:1 연결돼 함께 기록되며, 두 원장은 state(JSON 저장본) 안에 있어
//   재로드 후에도 중복이 차단된다. 같은 tickId 재전송, 같은
//   (turn, nowMs)에 tickId만 바꾼 재호출, 이미 처리한 논리 틱보다
//   turn이나 nowMs가 후퇴한 호출은 전부 duplicate:true 로 아무 효과도
//   다시 내지 않는다(독 피해·보석 지급·RNG 소모 전부 없음). 새 논리
//   틱은 turn/nowMs 중 최소 하나가 전진하고 어느 쪽도 후퇴하지 않을
//   때만 성립한다. 두 원장은 상한 없이 보관한다 — 오래된 기록을
//   버리면 재실행 시 이중 지급이 되기 때문이다. 원장 한쪽만 지우거나
//   길이가 어긋난 저장본은 오염 상태로 거부한다(연결 검증).
// - 오염 입력은 예외 없이 { ok:false, reason } 으로 거부하고 입력을
//   바꾸지 않는다.

function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    for (const v of Object.values(obj)) deepFreeze(v);
    Object.freeze(obj);
  }
  return obj;
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const round2 = (v) => Math.round(v * 100) / 100;
const round4 = (v) => Math.round(v * 10000) / 10000;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ------------------------------------------------------------------ 성소

// modifiers 키: atkPct/defPct/speedPct/xpPct/dropPct/manaRegenPct/
// resistBonus(%p)/curseResistPct/maxHpPct — 전부 가산 후 최종 캡을 거친다.
export const SHRINES = deepFreeze([
  { id: 'sc_vigor', label: '활력의 성소', durationTurns: 10, durationMs: 120000,
    modifiers: { atkPct: 0.2 } },
  { id: 'sc_stone', label: '바위의 성소', durationTurns: 10, durationMs: 120000,
    modifiers: { defPct: 0.25 } },
  { id: 'sc_swift', label: '질풍의 성소', durationTurns: 8, durationMs: 90000,
    modifiers: { speedPct: 0.2 } },
  { id: 'sc_fortune', label: '행운의 성소', durationTurns: 10, durationMs: 120000,
    modifiers: { dropPct: 0.25 } },
  { id: 'sc_gem', label: '보석의 성소', durationTurns: 5, durationMs: 60000,
    modifiers: {}, gemPerTick: true },
  { id: 'sc_mana', label: '마나의 성소', durationTurns: 10, durationMs: 120000,
    modifiers: { manaRegenPct: 0.5 } },
  { id: 'sc_ward', label: '수호의 성소', durationTurns: 8, durationMs: 90000,
    modifiers: { resistBonus: 30 } },
  { id: 'sc_wisdom', label: '지혜의 성소', durationTurns: 15, durationMs: 180000,
    modifiers: { xpPct: 0.25 } },
  { id: 'sc_life', label: '생명의 성소', durationTurns: 10, durationMs: 120000,
    modifiers: { maxHpPct: 0.2 } },
  { id: 'sc_purity', label: '정화의 성소', durationTurns: 8, durationMs: 90000,
    modifiers: { curseResistPct: 0.5 } },
]);

const SHRINE_BY_ID = new Map(SHRINES.map((s) => [s.id, s]));
export const getShrine = (id) => SHRINE_BY_ID.get(id) || null;
export const isShrineId = (id) => typeof id === 'string' && SHRINE_BY_ID.has(id);

// 보석 등급 경계: roll < 0.02 flawless, < 0.10 perfect, < 0.30 gem, 그 외 없음.
export const GEM_TIERS = deepFreeze([
  { id: 'flawless_gem', label: '흠없는 보석', below: 0.02 },
  { id: 'perfect_gem', label: '완벽한 보석', below: 0.1 },
  { id: 'gem', label: '보석', below: 0.3 },
]);

// ------------------------------------------------------- 상태이상 / 저주

// tickDamage: 스택당 틱 피해(저항 적용 전). modifiers는 스택당 수치.
export const STATUSES = deepFreeze([
  { id: 'poison', label: '중독', kind: 'status', element: 'poison',
    durationTurns: 5, durationMs: 30000, maxStacks: 5, tickDamage: 4,
    modifiers: {} },
  { id: 'freeze', label: '동결', kind: 'status', element: 'cold',
    durationTurns: 2, durationMs: 8000, maxStacks: 1, tickDamage: 0,
    modifiers: { speedPct: -0.5 }, flags: { frozen: true } },
  { id: 'burn', label: '화상', kind: 'status', element: 'fire',
    durationTurns: 4, durationMs: 20000, maxStacks: 3, tickDamage: 6,
    modifiers: { defPct: -0.05 } },
  { id: 'shock', label: '감전', kind: 'status', element: 'lightning',
    durationTurns: 3, durationMs: 15000, maxStacks: 3, tickDamage: 3,
    modifiers: { speedPct: -0.1 } },
  { id: 'amplify', label: '피해 증폭 저주', kind: 'curse', element: 'magic',
    durationTurns: 6, durationMs: 45000, maxStacks: 4, tickDamage: 0,
    modifiers: { incomingDamagePct: 0.25 } },
  { id: 'weaken', label: '약화 저주', kind: 'curse', element: 'magic',
    durationTurns: 6, durationMs: 45000, maxStacks: 3, tickDamage: 0,
    modifiers: { atkPct: -0.2 } },
  { id: 'bleed', label: '출혈', kind: 'status', element: 'physical',
    durationTurns: 4, durationMs: 20000, maxStacks: 5, tickDamage: 3,
    modifiers: {} },
]);

const STATUS_BY_ID = new Map(STATUSES.map((s) => [s.id, s]));
export const getStatus = (id) => STATUS_BY_ID.get(id) || null;
export const isStatusId = (id) => typeof id === 'string' && STATUS_BY_ID.has(id);

export function validateShrineCurseData() {
  const errors = [];
  if (SHRINES.length !== 10) errors.push(`shrines:${SHRINES.length}`);
  if (new Set(SHRINES.map((s) => s.id)).size !== SHRINES.length) errors.push('shrine_duplicate_id');
  for (const s of SHRINES) {
    if (!s.id.startsWith('sc_')) errors.push(`shrine_prefix:${s.id}`);
    if (!(s.durationTurns > 0) || !(s.durationMs > 0)) errors.push(`shrine_duration:${s.id}`);
  }
  if (STATUSES.length < 6) errors.push(`statuses:${STATUSES.length}`);
  if (new Set(STATUSES.map((s) => s.id)).size !== STATUSES.length) errors.push('status_duplicate_id');
  for (const id of ['poison', 'freeze', 'burn', 'shock', 'amplify', 'weaken']) {
    if (!isStatusId(id)) errors.push(`status_missing:${id}`);
  }
  for (const s of STATUSES) {
    if (!(s.durationTurns > 0) || !(s.durationMs > 0)) errors.push(`status_duration:${s.id}`);
    if (!(s.maxStacks >= 1)) errors.push(`status_stacks:${s.id}`);
    if (!(s.tickDamage >= 0)) errors.push(`status_damage:${s.id}`);
  }
  return errors;
}

// ------------------------------------------------------------------ 저항

export const RESIST_CAP = 95; // % — 난이도 모듈과 같은 캡
export const RESIST_FLOOR = -100; // %
export const IMMUNE_THRESHOLD = 100; // % — 캡 전 raw 기준
export const IMMUNE_REDUCTION_DIVISOR = 5; // 면역 대상 감소 1/5

// 저항 감소(decay) 순수 함수. 입력 { base, difficultyBonus?, shrineBonus?,
// reduction? } 전부 %p 유한 숫자. 순서는 파일 상단 계약 참조.
export function decayResistance(input) {
  try {
    if (!isPlainObject(input)) return { ok: false, reason: 'invalid_resistance' };
    const base = input.base;
    const difficultyBonus = input.difficultyBonus === undefined ? 0 : input.difficultyBonus;
    const shrineBonus = input.shrineBonus === undefined ? 0 : input.shrineBonus;
    const reduction = input.reduction === undefined ? 0 : input.reduction;
    for (const v of [base, difficultyBonus, shrineBonus, reduction]) {
      if (!isFiniteNumber(v)) return { ok: false, reason: 'invalid_resistance' };
    }
    if (reduction < 0) return { ok: false, reason: 'invalid_resistance' };
    const raw = round2(base + difficultyBonus + shrineBonus);
    const immuneBeforeReduction = raw >= IMMUNE_THRESHOLD;
    const effectiveReduction = round2(
      immuneBeforeReduction ? reduction / IMMUNE_REDUCTION_DIVISOR : reduction,
    );
    const uncapped = round2(raw - effectiveReduction);
    const immune = uncapped >= IMMUNE_THRESHOLD;
    const effective = clamp(uncapped, RESIST_FLOOR, RESIST_CAP);
    return {
      ok: true, raw, immuneBeforeReduction, effectiveReduction,
      uncapped, immune, effective,
    };
  } catch {
    return { ok: false, reason: 'invalid_resistance' };
  }
}

export const effectiveResistance = decayResistance;

// 저항 적용 후 피해. 면역(uncapped >= 100)이면 0, 아니면 effective(%)만큼
// 줄이고, 음수 저항이면 그만큼 증폭된다. 결과는 소수 둘째 자리 반올림.
export function damageAfterResistance(amount, resistanceInput) {
  if (!isFiniteNumber(amount) || amount < 0) {
    return { ok: false, reason: 'invalid_damage' };
  }
  const r = decayResistance(resistanceInput);
  if (!r.ok) return r;
  if (r.immune) return { ok: true, damage: 0, immune: true, effective: r.effective };
  return {
    ok: true,
    damage: round2(amount * (1 - r.effective / 100)),
    immune: false,
    effective: r.effective,
  };
}

// ------------------------------------------------------------------ 상태

export function createShrineCurseState() {
  return {
    ok: true,
    state: {
      shrines: [], statuses: [], processedTickIds: [], processedLogicalTicks: [],
    },
  };
}

// 논리 틱 공용 순번 키: (turn, nowMs) 쌍. tickId와 무관하게 같은 쌍은
// 같은 논리 틱이다.
export function logicalTickKey(turn, nowMs) {
  return `${turn}|${nowMs}`;
}

function isValidTickId(v) {
  return (typeof v === 'string' && v.length > 0)
    || (typeof v === 'number' && Number.isFinite(v));
}

function validClock(ctx) {
  if (!isPlainObject(ctx)) return null;
  const turn = ctx.turn;
  const nowMs = ctx.nowMs;
  if (!Number.isSafeInteger(turn) || turn < 0) return null;
  if (!isFiniteNumber(nowMs) || nowMs < 0) return null;
  return { turn, nowMs };
}

// 항목 정규형 검증: id가 실재하고, 만료-활성 차이가 정의의 지속시간과
// 정확히 같으며, stacks가 범위 안이어야 한다. 아니면 오염 상태다.
function validateEntry(entry, def, maxStacks) {
  if (!isPlainObject(entry) || !def) return false;
  const { activatedTurn, activatedAtMs, expiresTurn, expiresAtMs, stacks } = entry;
  if (!Number.isSafeInteger(activatedTurn) || activatedTurn < 0) return false;
  if (!isFiniteNumber(activatedAtMs) || activatedAtMs < 0) return false;
  if (expiresTurn !== activatedTurn + def.durationTurns) return false;
  if (expiresAtMs !== activatedAtMs + def.durationMs) return false;
  if (!Number.isSafeInteger(stacks) || stacks < 1 || stacks > maxStacks) return false;
  return true;
}

export function validateShrineCurseState(state) {
  try {
    if (!isPlainObject(state)) return { ok: false, reason: 'invalid_state' };
    const { shrines, statuses, processedTickIds } = state;
    if (!Array.isArray(shrines) || !Array.isArray(statuses)
      || !Array.isArray(processedTickIds)) {
      return { ok: false, reason: 'invalid_state' };
    }
    const seenShrines = new Set();
    for (const e of shrines) {
      if (!isPlainObject(e) || seenShrines.has(e.id)) {
        return { ok: false, reason: 'invalid_state' };
      }
      seenShrines.add(e.id);
      // 성소는 중첩 없음: stacks는 정확히 1
      if (!validateEntry(e, getShrine(e.id), 1)) {
        return { ok: false, reason: 'invalid_state' };
      }
    }
    const seenStatuses = new Set();
    for (const e of statuses) {
      if (!isPlainObject(e) || seenStatuses.has(e.id)) {
        return { ok: false, reason: 'invalid_state' };
      }
      seenStatuses.add(e.id);
      const def = getStatus(e.id);
      if (!validateEntry(e, def, def ? def.maxStacks : 0)) {
        return { ok: false, reason: 'invalid_state' };
      }
      // 적용 시점 저항 스냅샷: 유한 숫자이거나 생략(=0)
      if (e.resistUncapped !== undefined && !isFiniteNumber(e.resistUncapped)) {
        return { ok: false, reason: 'invalid_state' };
      }
    }
    const seenTicks = new Set();
    for (const id of processedTickIds) {
      if (!isValidTickId(id) || seenTicks.has(id)) {
        return { ok: false, reason: 'invalid_state' };
      }
      seenTicks.add(id);
    }
    // 논리 틱 원장 연결 검증: tickId 원장과 같은 길이·같은 순서로
    // 1:1 대응해야 하고, (turn, nowMs)는 단조 전진 사슬이어야 한다.
    // 구버전 저장본처럼 원장이 아예 없으면 tickId 기록도 없을 때만
    // 빈 원장으로 인정한다 — 기록이 있는데 원장만 없으면(삭제/유실)
    // 이중 지급을 막을 수 없으므로 오염으로 거부한다.
    const logical = state.processedLogicalTicks;
    if (logical === undefined) {
      if (processedTickIds.length !== 0) return { ok: false, reason: 'invalid_state' };
    } else {
      if (!Array.isArray(logical) || logical.length !== processedTickIds.length) {
        return { ok: false, reason: 'invalid_state' };
      }
      let prev = null;
      for (let i = 0; i < logical.length; i += 1) {
        const e = logical[i];
        if (!isPlainObject(e) || e.tickId !== processedTickIds[i]) {
          return { ok: false, reason: 'invalid_state' };
        }
        if (!Number.isSafeInteger(e.turn) || e.turn < 0) {
          return { ok: false, reason: 'invalid_state' };
        }
        if (!isFiniteNumber(e.nowMs) || e.nowMs < 0) {
          return { ok: false, reason: 'invalid_state' };
        }
        if (prev && (e.turn < prev.turn || e.nowMs < prev.nowMs
          || (e.turn === prev.turn && e.nowMs === prev.nowMs))) {
          return { ok: false, reason: 'invalid_state' };
        }
        prev = e;
      }
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'invalid_state' };
  }
}

function cloneState(state) {
  return {
    shrines: state.shrines.map((e) => ({ ...e })),
    statuses: state.statuses.map((e) => ({ ...e })),
    processedTickIds: [...state.processedTickIds],
    // 검증 통과한 구버전 빈 원장(undefined)은 빈 배열로 실체화한다.
    processedLogicalTicks: (state.processedLogicalTicks || []).map((e) => ({ ...e })),
  };
}

function makeEntry(def, clock, stacks) {
  return {
    id: def.id,
    stacks,
    activatedTurn: clock.turn,
    activatedAtMs: clock.nowMs,
    expiresTurn: clock.turn + def.durationTurns,
    expiresAtMs: clock.nowMs + def.durationMs,
  };
}

// 반열린 구간 활성 판정. 경계(=== 만료)는 만료다.
function entryActiveAt(entry, clock) {
  return clock.turn >= entry.activatedTurn && clock.turn < entry.expiresTurn
    && clock.nowMs >= entry.activatedAtMs && clock.nowMs < entry.expiresAtMs;
}

export function isShrineActive(state, shrineId, ctx) {
  const clock = validClock(ctx);
  if (!clock || !isShrineId(shrineId)) return { ok: false, reason: 'invalid_input', active: false };
  if (!validateShrineCurseState(state).ok) return { ok: false, reason: 'invalid_state', active: false };
  const entry = state.shrines.find((e) => e.id === shrineId);
  return { ok: true, active: entry ? entryActiveAt(entry, clock) : false };
}

// 성소 활성화/갱신. 같은 성소는 중첩되지 않고 만료 시점만 새로 잡힌다.
export function activateShrine(state, shrineId, ctx) {
  const def = getShrine(shrineId);
  if (!def) return { ok: false, reason: 'unknown_shrine' };
  const clock = validClock(ctx);
  if (!clock) return { ok: false, reason: 'invalid_clock' };
  if (!validateShrineCurseState(state).ok) return { ok: false, reason: 'invalid_state' };
  const next = cloneState(state);
  const existing = next.shrines.find((e) => e.id === shrineId);
  const refreshed = Boolean(existing && entryActiveAt(existing, clock));
  next.shrines = next.shrines.filter((e) => e.id !== shrineId);
  next.shrines.push(makeEntry(def, clock, 1));
  return { ok: true, refreshed, stacked: false, state: next };
}

// 상태이상/저주 적용. resistanceInput을 주면 decayResistance 순서로
// 저항을 계산해 스냅샷(resistUncapped)을 항목에 남기고, 면역이면 적용
// 자체가 막힌다(blocked:true, 상태 무변경). 재적용은 스택+1(상한까지)
// + 지속시간 갱신. freeze처럼 maxStacks=1이면 갱신만 된다.
export function applyStatus(state, statusId, ctx, resistanceInput) {
  const def = getStatus(statusId);
  if (!def) return { ok: false, reason: 'unknown_status' };
  const clock = validClock(ctx);
  if (!clock) return { ok: false, reason: 'invalid_clock' };
  if (!validateShrineCurseState(state).ok) return { ok: false, reason: 'invalid_state' };

  let resistUncapped = 0;
  if (resistanceInput !== undefined) {
    const r = decayResistance(resistanceInput);
    if (!r.ok) return { ok: false, reason: r.reason };
    resistUncapped = r.uncapped;
    if (r.immune) {
      return {
        ok: true, applied: false, blocked: true, reason: 'immune',
        state: cloneState(state),
      };
    }
  }

  const next = cloneState(state);
  const existing = next.statuses.find((e) => e.id === statusId);
  const wasActive = Boolean(existing && entryActiveAt(existing, clock));
  const prevStacks = wasActive ? existing.stacks : 0;
  const stacks = Math.min(def.maxStacks, prevStacks + 1);
  next.statuses = next.statuses.filter((e) => e.id !== statusId);
  next.statuses.push({ ...makeEntry(def, clock, stacks), resistUncapped });
  return {
    ok: true,
    applied: true,
    blocked: false,
    refreshed: wasActive,
    stacks,
    stackCapped: wasActive && prevStacks >= def.maxStacks,
    state: next,
  };
}

export function removeStatus(state, statusId) {
  if (!isStatusId(statusId)) return { ok: false, reason: 'unknown_status' };
  if (!validateShrineCurseState(state).ok) return { ok: false, reason: 'invalid_state' };
  const next = cloneState(state);
  const removed = next.statuses.some((e) => e.id === statusId);
  next.statuses = next.statuses.filter((e) => e.id !== statusId);
  return { ok: true, removed, state: next };
}

// 만료 항목 제거(경계 포함). 틱과 별개로 호출할 수 있다.
export function pruneExpired(state, ctx) {
  const clock = validClock(ctx);
  if (!clock) return { ok: false, reason: 'invalid_clock' };
  if (!validateShrineCurseState(state).ok) return { ok: false, reason: 'invalid_state' };
  const next = cloneState(state);
  const expiredShrines = next.shrines.filter((e) => !entryActiveAt(e, clock)).map((e) => e.id);
  const expiredStatuses = next.statuses.filter((e) => !entryActiveAt(e, clock)).map((e) => e.id);
  next.shrines = next.shrines.filter((e) => entryActiveAt(e, clock));
  next.statuses = next.statuses.filter((e) => entryActiveAt(e, clock));
  return { ok: true, expiredShrines, expiredStatuses, state: next };
}

// ------------------------------------------------------------------ RNG

function drawRng(rng) {
  try {
    let value;
    if (typeof rng === 'function') value = rng();
    else if (rng && typeof rng === 'object' && typeof rng.next === 'function') value = rng.next();
    else return { ok: false, reason: 'invalid_rng' };
    if (!isFiniteNumber(value) || value < 0 || value >= 1) {
      return { ok: false, reason: 'invalid_rng' };
    }
    return { ok: true, value };
  } catch {
    return { ok: false, reason: 'invalid_rng' };
  }
}

// 보석 1회 추첨. 비정상 RNG(NaN 등)는 지급 없이 invalid_rng.
export function rollGemShrine(rng) {
  const draw = drawRng(rng);
  if (!draw.ok) return { ok: false, reason: 'invalid_rng', gem: null, payout: 0 };
  const tier = GEM_TIERS.find((t) => draw.value < t.below) || null;
  return {
    ok: true,
    roll: draw.value,
    gem: tier ? tier.id : null,
    payout: tier ? 1 : 0,
  };
}

// ------------------------------------------------------------------ 틱

// 틱 1회 처리. 순서 고정:
//   1) 중복 검사 — 같은 tickId, 같은 논리 틱 (turn, nowMs)에 tickId만
//      바꾼 재호출, 마지막 논리 틱보다 turn/nowMs가 후퇴한 호출은
//      duplicate:true (RNG도 소모하지 않고 즉시 반환, 상태 무변경)
//   2) 만료 항목 제거 (경계에서 만료된 독/보석 성소는 이번 틱 효과 없음)
//   3) 보석 성소가 활성이면 RNG 검증·추첨 (비정상이면 틱 전체 거부,
//      두 원장 모두 미기록 — 같은 논리 틱으로 재시도 가능)
//   4) 상태이상 틱 피해 (스택 × tickDamage, 저항 스냅샷 적용)
//   5) tickId 원장 + 논리 틱 원장에 함께 기록 (같은 반환 state로
//      저장돼야 재로드 후에도 중복이 차단된다)
export function tickEffects(state, ctx) {
  try {
    if (!isPlainObject(ctx) || !isValidTickId(ctx.tickId)) {
      return { ok: false, reason: 'invalid_tick_id' };
    }
    const tickId = ctx.tickId;
    const clock = validClock(ctx);
    if (!clock) return { ok: false, reason: 'invalid_clock' };
    if (!validateShrineCurseState(state).ok) return { ok: false, reason: 'invalid_state' };

    const logicalTicks = state.processedLogicalTicks || [];
    const lastLogical = logicalTicks.length > 0
      ? logicalTicks[logicalTicks.length - 1] : null;
    let duplicateReason = null;
    if (state.processedTickIds.includes(tickId)) {
      duplicateReason = 'tick_id';
    } else if (logicalTicks.some(
      (e) => e.turn === clock.turn && e.nowMs === clock.nowMs,
    )) {
      // tickId만 바꾼 같은 논리 틱 재호출 (DOT 반례)
      duplicateReason = 'logical_tick';
    } else if (lastLogical
      && (clock.turn < lastLogical.turn || clock.nowMs < lastLogical.nowMs)) {
      // 공용 순번 후퇴: 이미 지난 논리 틱 구간 재실행
      duplicateReason = 'stale_logical_tick';
    }
    if (duplicateReason) {
      return {
        ok: true, duplicate: true, duplicateReason, tickId,
        logicalTick: { turn: clock.turn, nowMs: clock.nowMs },
        events: [], totalDamage: 0, gem: null, gemPayout: 0,
        expiredShrines: [], expiredStatuses: [],
        state: cloneState(state),
      };
    }

    const next = cloneState(state);
    const expiredShrines = next.shrines.filter((e) => !entryActiveAt(e, clock)).map((e) => e.id);
    const expiredStatuses = next.statuses.filter((e) => !entryActiveAt(e, clock)).map((e) => e.id);
    next.shrines = next.shrines.filter((e) => entryActiveAt(e, clock));
    next.statuses = next.statuses.filter((e) => entryActiveAt(e, clock));

    // 보석: 활성일 때만 RNG를 요구·소모한다.
    let gem = null;
    let gemPayout = 0;
    let gemRoll = null;
    if (next.shrines.some((e) => e.id === 'sc_gem')) {
      const rolled = rollGemShrine(ctx.rng);
      if (!rolled.ok) {
        // 원자적 거부: 독 피해도, 만료 정리도, tickId 기록도 하지 않는다.
        return {
          ok: false, reason: 'invalid_rng', tickId,
          events: [], totalDamage: 0, gem: null, gemPayout: 0,
          state: cloneState(state),
        };
      }
      gem = rolled.gem;
      gemPayout = rolled.payout;
      gemRoll = rolled.roll;
    }

    const events = [];
    let totalDamage = 0;
    for (const entry of next.statuses) {
      const def = getStatus(entry.id);
      if (def.tickDamage <= 0) continue;
      const rawDamage = def.tickDamage * entry.stacks;
      const resistUncapped = entry.resistUncapped === undefined ? 0 : entry.resistUncapped;
      const dmg = damageAfterResistance(rawDamage, { base: resistUncapped });
      const damage = dmg.ok ? dmg.damage : 0;
      totalDamage = round2(totalDamage + damage);
      events.push({
        type: 'status_tick', statusId: entry.id, stacks: entry.stacks,
        rawDamage, damage,
      });
    }
    if (gemPayout > 0) events.push({ type: 'gem_payout', gem, payout: gemPayout, roll: gemRoll });

    next.processedTickIds.push(tickId);
    next.processedLogicalTicks.push({ tickId, turn: clock.turn, nowMs: clock.nowMs });
    return {
      ok: true, duplicate: false, tickId,
      logicalTick: { turn: clock.turn, nowMs: clock.nowMs },
      events, totalDamage, gem, gemPayout, gemRoll,
      expiredShrines, expiredStatuses,
      state: next,
    };
  } catch {
    return { ok: false, reason: 'invalid_state' };
  }
}

// ------------------------------------------------------------- 수정치 합산

export const MODIFIER_CAPS = deepFreeze({
  atkPct: { min: -0.9, max: 2 },
  defPct: { min: -0.9, max: 2 },
  speedPct: { min: -0.9, max: 2 },
  xpPct: { min: 0, max: 2 },
  dropPct: { min: 0, max: 2 },
  manaRegenPct: { min: 0, max: 3 },
  maxHpPct: { min: -0.5, max: 2 },
  curseResistPct: { min: 0, max: 0.9 },
  incomingDamagePct: { min: 0, max: 2 },
  resistBonus: { min: -100, max: 100 },
});

// 활성 성소+상태이상의 수정치 합산. 만료 항목은 제외한다(ctx 필수).
// 성소는 중첩이 없으므로 같은 성소 수치가 두 번 더해질 수 없다.
export function aggregateModifiers(state, ctx) {
  const clock = validClock(ctx);
  if (!clock) return { ok: false, reason: 'invalid_clock' };
  if (!validateShrineCurseState(state).ok) return { ok: false, reason: 'invalid_state' };
  const mods = {};
  for (const key of Object.keys(MODIFIER_CAPS)) mods[key] = 0;
  let frozen = false;
  const add = (modifiers, stacks) => {
    for (const [key, value] of Object.entries(modifiers)) {
      if (key in mods) mods[key] = round4(mods[key] + value * stacks);
    }
  };
  for (const entry of state.shrines) {
    if (!entryActiveAt(entry, clock)) continue;
    add(getShrine(entry.id).modifiers, 1);
  }
  for (const entry of state.statuses) {
    if (!entryActiveAt(entry, clock)) continue;
    const def = getStatus(entry.id);
    add(def.modifiers, entry.stacks);
    if (def.flags && def.flags.frozen) frozen = true;
  }
  for (const [key, cap] of Object.entries(MODIFIER_CAPS)) {
    mods[key] = clamp(mods[key], cap.min, cap.max);
  }
  return { ok: true, modifiers: mods, frozen };
}

export default {
  SHRINES, STATUSES, GEM_TIERS,
  RESIST_CAP, RESIST_FLOOR, IMMUNE_THRESHOLD, IMMUNE_REDUCTION_DIVISOR,
  MODIFIER_CAPS,
  getShrine, isShrineId, getStatus, isStatusId, validateShrineCurseData,
  decayResistance, effectiveResistance, damageAfterResistance,
  createShrineCurseState, validateShrineCurseState, logicalTickKey,
  isShrineActive, activateShrine, applyStatus, removeStatus, pruneExpired,
  rollGemShrine, tickEffects, aggregateModifiers,
};
