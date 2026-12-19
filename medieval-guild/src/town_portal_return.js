// 《다크 솔트》 DD1 — 보스 처치 후 타운 포탈 귀환 루프 (MUSE)
// 규칙: DOM 없음, Math.random 없음, 순수 함수(입력 무변경, 성공 시 새 상태 반환).
// 거부 시 { ok:false, reason, state: 원본 그대로 } — 오염 입력은 예외 없이 거부한다.
// 예외: 만료된 포탈 진입 시도는 포탈만 정리한 새 상태를 함께 반환한다(단계는 유지).
//
// 목적: 보스 처치 직후 아이템을 줍고 비교할 시간 없이 다음 턴/마을로 넘어가던 문제 해결.
//   - BOSS_SLAIN_LOOTING 단계에는 자동 턴/마을 전환 타이머가 없다(autoAdvanceTimer: null).
//     tick()에 아무리 큰 시간이 흘러도 시간만으로는 단계가 바뀌지 않는다.
//   - 바닥 전리품 잔여는 remainingGroundLoot()/hasRemainingLoot()로 언제든 확인할 수 있다.
//   - 유저가 openTownPortal()을 호출할 때만 캐릭터 주변 안전 좌표에 푸른 타운 포탈이
//     생성된다(portalPos, entryRadius, 활성 타이머 expiresAtMs).
//   - RETURN_TO_TOWN 전이는 (a) 무장(armed)된 포탈 반경 안으로 걸어 들어가거나
//     (b) 반경 안에서 명시적으로 enterTownPortal()을 호출할 때만 일어난다.
//     포탈이 캐릭터 바로 옆에 열려 처음부터 반경 안에 있어도 즉시 귀환하지 않는다:
//     한 번 반경 밖으로 나갔다 다시 들어와야 walk-in이 발동하고(armed), 그 전에는
//     명시적 진입만 가능하다. 줍는 도중 실수로 빨려 들어가는 일을 막기 위함이다.
//   - 포탈 활성 타이머가 만료되면 포탈만 닫히고 단계는 BOSS_SLAIN_LOOTING에 남는다.
//     다시 열 수 있으며, 만료/닫힌 portalId는 재사용할 수 없다(재전송 안전).
//   - 전리품 은화(silver)는 소수 문자열로 정확히 누적한다(부동소수 오차 없음).
//
// 상태 형태:
//   { version:1,
//     phase:'IDLE'|'BOSS_SLAIN_LOOTING'|'RETURN_TO_TOWN',
//     encounterId: string|null,
//     characterPos: {x,y}|null,
//     groundLoot: [ {id, silver?, ...} ],        // 아직 바닥에 남은 전리품
//     pickedLootIds: { [lootId]: true },          // 이번 조우에서 주운 것(멱등)
//     collectedSilver: string,                    // 소수 문자열 누적(예: '12.5')
//     portal: null | { portalId, portalPos:{x,y}, entryRadius, color:'blue',
//                      openedAtMs, expiresAtMs, armed:boolean },
//     autoAdvanceTimer: null,                     // 항상 null — 자동 전환 없음의 명시
//     lastNowMs: number|null,                     // 단조 시간 가드
//     returnInfo: null | { via:'walk_in'|'explicit', portalId, atMs,
//                          remainingLootCount },
//     transitionCount: number,                    // RETURN_TO_TOWN 전이 횟수(조우당 1)
//     seenEncounterIds: { [id]: true },
//     usedPortalIds: { [id]: true } }             // 닫힌/만료/사용된 포탈 ID

export const PHASES = Object.freeze({
  IDLE: 'IDLE',
  BOSS_SLAIN_LOOTING: 'BOSS_SLAIN_LOOTING',
  RETURN_TO_TOWN: 'RETURN_TO_TOWN',
});
export const PORTAL_COLOR = 'blue';
export const DEFAULT_ENTRY_RADIUS = 1.5;
export const DEFAULT_PORTAL_DURATION_MS = 180000;
export const MAX_ENTRY_RADIUS = 10;
export const MAX_PORTAL_DURATION_MS = 3600000;

// ---------- 내부 유틸 ----------
function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}
function isNonEmptyString(v) {
  return typeof v === 'string' && v.length > 0;
}
function isValidPos(p) {
  return isPlainObject(p) && isFiniteNumber(p.x) && isFiniteNumber(p.y);
}
function clonePos(p) {
  return p === null ? null : { x: p.x, y: p.y };
}
function distance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}
function reject(state, reason) {
  return { ok: false, reason, state };
}

// 소수 문자열/숫자 -> { units: BigInt, scale } (값 = units / 10^scale). 실패 시 null.
function parseDecimal(value) {
  let s;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    s = String(value);
  } else if (typeof value === 'string') {
    s = value.trim();
  } else {
    return null;
  }
  const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(s);
  if (!m || (m[2] === '' && (m[3] === undefined || m[3] === ''))) return null;
  const intPart = m[2] === '' ? '0' : m[2];
  const fracPart = m[3] || '';
  let units = BigInt(intPart + fracPart);
  let scale = fracPart.length;
  const exp = m[4] === undefined ? 0 : Number(m[4]);
  if (!Number.isSafeInteger(exp) || Math.abs(exp) > 100) return null;
  if (exp >= 0) {
    if (exp >= scale) {
      units *= 10n ** BigInt(exp - scale);
      scale = 0;
    } else {
      scale -= exp;
    }
  } else {
    scale += -exp;
  }
  if (m[1] === '-') units = -units;
  return { units, scale };
}
function formatDecimal(units, scale) {
  const neg = units < 0n;
  let digits = (neg ? -units : units).toString();
  if (scale === 0) return (neg ? '-' : '') + digits;
  while (digits.length <= scale) digits = '0' + digits;
  const intPart = digits.slice(0, digits.length - scale);
  const fracPart = digits.slice(digits.length - scale).replace(/0+$/, '');
  return (neg ? '-' : '') + intPart + (fracPart ? '.' + fracPart : '');
}
function addDecimalStrings(a, b) {
  const pa = parseDecimal(a);
  const pb = parseDecimal(b);
  if (!pa || !pb) return null;
  const scale = Math.max(pa.scale, pb.scale);
  const units = pa.units * 10n ** BigInt(scale - pa.scale)
    + pb.units * 10n ** BigInt(scale - pb.scale);
  return formatDecimal(units, scale);
}
function isNonNegativeDecimal(value) {
  const p = parseDecimal(value);
  return p !== null && p.units >= 0n;
}

function cloneLootItem(item) {
  const copy = { ...item };
  if (isValidPos(item.pos)) copy.pos = clonePos(item.pos);
  return copy;
}
function cloneState(state) {
  return {
    version: 1,
    phase: state.phase,
    encounterId: state.encounterId,
    characterPos: clonePos(state.characterPos),
    groundLoot: state.groundLoot.map(cloneLootItem),
    pickedLootIds: { ...state.pickedLootIds },
    collectedSilver: state.collectedSilver,
    portal: state.portal === null ? null : {
      ...state.portal,
      portalPos: clonePos(state.portal.portalPos),
    },
    autoAdvanceTimer: null,
    lastNowMs: state.lastNowMs,
    returnInfo: state.returnInfo === null ? null : { ...state.returnInfo },
    transitionCount: state.transitionCount,
    seenEncounterIds: { ...state.seenEncounterIds },
    usedPortalIds: { ...state.usedPortalIds },
  };
}

// ---------- 생성/검증 ----------
export function createTownPortalReturnState() {
  return {
    version: 1,
    phase: PHASES.IDLE,
    encounterId: null,
    characterPos: null,
    groundLoot: [],
    pickedLootIds: {},
    collectedSilver: '0',
    portal: null,
    autoAdvanceTimer: null,
    lastNowMs: null,
    returnInfo: null,
    transitionCount: 0,
    seenEncounterIds: {},
    usedPortalIds: {},
  };
}

function validateLootList(loot) {
  if (!Array.isArray(loot)) return 'invalid_loot';
  const seen = new Set();
  for (const item of loot) {
    if (!isPlainObject(item) || !isNonEmptyString(item.id)) return 'invalid_loot';
    if (seen.has(item.id)) return 'duplicate_loot_id';
    seen.add(item.id);
    if (item.silver !== undefined && !isNonNegativeDecimal(item.silver)) return 'invalid_loot_silver';
    if (item.quantity !== undefined
      && (!Number.isSafeInteger(item.quantity) || item.quantity <= 0)) return 'invalid_loot_quantity';
    if (item.pos !== undefined && !isValidPos(item.pos)) return 'invalid_loot_pos';
  }
  return null;
}

export function validateTownPortalReturnState(state) {
  const bad = (reason) => ({ ok: false, reason });
  if (!isPlainObject(state)) return bad('invalid_state');
  if (state.version !== 1) return bad('invalid_version');
  if (!Object.values(PHASES).includes(state.phase)) return bad('invalid_phase');
  if (state.autoAdvanceTimer !== null) return bad('auto_advance_timer_present');
  if (state.encounterId !== null && !isNonEmptyString(state.encounterId)) return bad('invalid_encounter_id');
  if (state.characterPos !== null && !isValidPos(state.characterPos)) return bad('invalid_character_pos');
  const lootErr = validateLootList(state.groundLoot);
  if (lootErr) return bad(lootErr);
  if (!isPlainObject(state.pickedLootIds)
    || !Object.values(state.pickedLootIds).every((v) => v === true)) return bad('invalid_picked_loot_ids');
  for (const item of state.groundLoot) {
    if (state.pickedLootIds[item.id]) return bad('loot_both_picked_and_on_ground');
  }
  if (typeof state.collectedSilver !== 'string' || !isNonNegativeDecimal(state.collectedSilver)) {
    return bad('invalid_collected_silver');
  }
  if (state.portal !== null) {
    const p = state.portal;
    if (!isPlainObject(p) || !isNonEmptyString(p.portalId)) return bad('invalid_portal');
    if (!isValidPos(p.portalPos)) return bad('invalid_portal_pos');
    if (!isFiniteNumber(p.entryRadius) || p.entryRadius <= 0 || p.entryRadius > MAX_ENTRY_RADIUS) {
      return bad('invalid_entry_radius');
    }
    if (p.color !== PORTAL_COLOR) return bad('invalid_portal_color');
    if (!isFiniteNumber(p.openedAtMs) || !isFiniteNumber(p.expiresAtMs)
      || p.expiresAtMs <= p.openedAtMs) return bad('invalid_portal_timer');
    if (typeof p.armed !== 'boolean') return bad('invalid_portal_armed');
    if (state.usedPortalIds && state.usedPortalIds[p.portalId]) return bad('portal_id_already_used');
    if (state.phase !== PHASES.BOSS_SLAIN_LOOTING) return bad('portal_outside_looting_phase');
  }
  if (state.lastNowMs !== null && !isFiniteNumber(state.lastNowMs)) return bad('invalid_last_now_ms');
  if (!Number.isSafeInteger(state.transitionCount) || state.transitionCount < 0) {
    return bad('invalid_transition_count');
  }
  if (state.phase === PHASES.RETURN_TO_TOWN) {
    if (!isPlainObject(state.returnInfo)) return bad('missing_return_info');
    if (state.transitionCount < 1) return bad('missing_transition');
    if (state.portal !== null) return bad('portal_after_return');
  }
  if (state.phase === PHASES.BOSS_SLAIN_LOOTING && state.encounterId === null) {
    return bad('looting_without_encounter');
  }
  if (!isPlainObject(state.seenEncounterIds)
    || !Object.values(state.seenEncounterIds).every((v) => v === true)) return bad('invalid_seen_encounters');
  if (!isPlainObject(state.usedPortalIds)
    || !Object.values(state.usedPortalIds).every((v) => v === true)) return bad('invalid_used_portals');
  return { ok: true };
}

function guardState(state) {
  return validateTownPortalReturnState(state).ok;
}

// nowMs 해석: 생략 시 마지막 시각(없으면 0). 역행이면 null 반환.
function resolveNowMs(state, input) {
  if (input.nowMs === undefined) return state.lastNowMs === null ? 0 : state.lastNowMs;
  if (!isFiniteNumber(input.nowMs) || input.nowMs < 0) return null;
  if (state.lastNowMs !== null && input.nowMs < state.lastNowMs) return null;
  return input.nowMs;
}

// ---------- 조회 (순수, 상태 무변경) ----------
export function remainingGroundLoot(state) {
  if (!guardState(state)) return [];
  return state.groundLoot.map(cloneLootItem);
}
export function hasRemainingLoot(state) {
  return guardState(state) && state.groundLoot.length > 0;
}
export function getPortalStatus(state, nowMs) {
  if (!guardState(state) || state.portal === null) {
    return { active: false, portalPos: null, entryRadius: null, color: PORTAL_COLOR, remainingMs: 0 };
  }
  const now = isFiniteNumber(nowMs) ? nowMs : (state.lastNowMs === null ? state.portal.openedAtMs : state.lastNowMs);
  const remainingMs = Math.max(0, state.portal.expiresAtMs - now);
  return {
    active: remainingMs > 0,
    portalId: state.portal.portalId,
    portalPos: clonePos(state.portal.portalPos),
    entryRadius: state.portal.entryRadius,
    color: PORTAL_COLOR,
    armed: state.portal.armed,
    remainingMs,
  };
}
export function canEnterPortal(state, characterPos) {
  if (!guardState(state) || state.phase !== PHASES.BOSS_SLAIN_LOOTING || state.portal === null) return false;
  const pos = characterPos === undefined ? state.characterPos : characterPos;
  if (!isValidPos(pos)) return false;
  return distance(pos, state.portal.portalPos) <= state.portal.entryRadius;
}

// ---------- 보스 처치 -> 루팅 단계 ----------
export function enterBossSlainLooting(state, input) {
  if (!guardState(state)) return reject(state, 'invalid_state');
  if (!isPlainObject(input) || !isNonEmptyString(input.encounterId)) {
    return reject(state, 'invalid_encounter_id');
  }
  if (!isValidPos(input.characterPos)) return reject(state, 'invalid_character_pos');
  const loot = input.groundLoot === undefined ? [] : input.groundLoot;
  const lootErr = validateLootList(loot);
  if (lootErr) return reject(state, lootErr);

  // 같은 조우 재전송: 루팅 중이면 멱등(바닥 전리품/포탈을 되돌리지 않는다).
  if (state.phase === PHASES.BOSS_SLAIN_LOOTING && state.encounterId === input.encounterId) {
    return { ok: true, duplicate: true, state, remainingLoot: remainingGroundLoot(state) };
  }
  if (state.seenEncounterIds[input.encounterId]) return reject(state, 'encounter_already_seen');
  if (state.phase === PHASES.BOSS_SLAIN_LOOTING) return reject(state, 'already_looting_other_encounter');

  const nowMs = resolveNowMs(state, input);
  if (nowMs === null) return reject(state, 'invalid_now_ms');

  const next = cloneState(state);
  next.phase = PHASES.BOSS_SLAIN_LOOTING;
  next.encounterId = input.encounterId;
  next.characterPos = clonePos(input.characterPos);
  next.groundLoot = loot.map(cloneLootItem);
  next.pickedLootIds = {};
  next.collectedSilver = '0';
  next.portal = null;
  next.returnInfo = null;
  next.transitionCount = 0;
  next.lastNowMs = nowMs;
  next.seenEncounterIds[input.encounterId] = true;
  return { ok: true, state: next, remainingLoot: remainingGroundLoot(next) };
}

// ---------- 전리품 줍기 ----------
export function pickUpLoot(state, input) {
  if (!guardState(state)) return reject(state, 'invalid_state');
  if (!isPlainObject(input) || !isNonEmptyString(input.lootId)) return reject(state, 'invalid_loot_id');
  if (state.phase !== PHASES.BOSS_SLAIN_LOOTING) return reject(state, 'not_looting');
  // 재전송: 이미 주운 아이템은 다시 주워지지 않고 은화도 중복 누적되지 않는다.
  if (state.pickedLootIds[input.lootId]) {
    return { ok: true, duplicate: true, state, remainingLoot: remainingGroundLoot(state) };
  }
  const idx = state.groundLoot.findIndex((item) => item.id === input.lootId);
  if (idx === -1) return reject(state, 'loot_not_found');

  const item = state.groundLoot[idx];
  const next = cloneState(state);
  next.groundLoot.splice(idx, 1);
  next.pickedLootIds[input.lootId] = true;
  if (item.silver !== undefined) {
    const total = addDecimalStrings(next.collectedSilver, item.silver);
    if (total === null) return reject(state, 'invalid_loot_silver');
    next.collectedSilver = total;
  }
  return {
    ok: true,
    state: next,
    picked: cloneLootItem(item),
    collectedSilver: next.collectedSilver,
    remainingLoot: remainingGroundLoot(next),
  };
}

// ---------- 포탈 열기 ----------
function candidateOffsets() {
  // 결정적 순서: 반경 2 -> 3 -> 4 링(진입 반경 밖 우선), 마지막에 인접 칸 폴백.
  const offsets = [];
  for (const ring of [2, 3, 4, 1]) {
    const ringOffsets = [];
    for (let dx = -ring; dx <= ring; dx += 1) {
      for (let dy = -ring; dy <= ring; dy += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        ringOffsets.push({ dx, dy, d: Math.sqrt(dx * dx + dy * dy) });
      }
    }
    ringOffsets.sort((a, b) => (a.d - b.d) || (a.dy - b.dy) || (a.dx - b.dx));
    offsets.push(...ringOffsets);
  }
  return offsets;
}

export function openTownPortal(state, input) {
  if (!guardState(state)) return reject(state, 'invalid_state');
  if (!isPlainObject(input) || !isNonEmptyString(input.portalId)) return reject(state, 'invalid_portal_id');
  if (state.phase !== PHASES.BOSS_SLAIN_LOOTING) return reject(state, 'not_looting');

  // 재전송: 같은 포탈이 이미 열려 있으면 타이머를 리셋하지 않고 그대로 반환.
  if (state.portal !== null && state.portal.portalId === input.portalId) {
    return {
      ok: true, duplicate: true, state,
      portal: { ...state.portal, portalPos: clonePos(state.portal.portalPos) },
      remainingLoot: remainingGroundLoot(state),
    };
  }
  if (state.usedPortalIds[input.portalId]) return reject(state, 'portal_id_already_used');
  if (state.portal !== null) return reject(state, 'portal_already_open');

  const characterPos = input.characterPos === undefined ? state.characterPos : input.characterPos;
  if (!isValidPos(characterPos)) return reject(state, 'invalid_character_pos');
  const entryRadius = input.entryRadius === undefined ? DEFAULT_ENTRY_RADIUS : input.entryRadius;
  if (!isFiniteNumber(entryRadius) || entryRadius <= 0 || entryRadius > MAX_ENTRY_RADIUS) {
    return reject(state, 'invalid_entry_radius');
  }
  const durationMs = input.durationMs === undefined ? DEFAULT_PORTAL_DURATION_MS : input.durationMs;
  if (!isFiniteNumber(durationMs) || durationMs <= 0 || durationMs > MAX_PORTAL_DURATION_MS) {
    return reject(state, 'invalid_duration_ms');
  }
  const blocked = input.blockedPositions === undefined ? [] : input.blockedPositions;
  if (!Array.isArray(blocked) || !blocked.every(isValidPos)) return reject(state, 'invalid_blocked_positions');
  let bounds = null;
  if (input.bounds !== undefined) {
    const b = input.bounds;
    if (!isPlainObject(b) || !isFiniteNumber(b.minX) || !isFiniteNumber(b.maxX)
      || !isFiniteNumber(b.minY) || !isFiniteNumber(b.maxY)
      || b.minX > b.maxX || b.minY > b.maxY) return reject(state, 'invalid_bounds');
    bounds = b;
  }
  const nowMs = resolveNowMs(state, input);
  if (nowMs === null) return reject(state, 'invalid_now_ms');

  const lootPositions = state.groundLoot.filter((i) => isValidPos(i.pos)).map((i) => i.pos);
  let portalPos = null;
  for (const { dx, dy } of candidateOffsets()) {
    const cand = { x: characterPos.x + dx, y: characterPos.y + dy };
    if (bounds && (cand.x < bounds.minX || cand.x > bounds.maxX
      || cand.y < bounds.minY || cand.y > bounds.maxY)) continue;
    if (distance(cand, characterPos) < 0.5) continue;
    // 막힌 칸/전리품 칸과 같은 타일(0.5 미만 거리)이면 안전하지 않다.
    if (blocked.some((p) => distance(cand, p) < 0.5)) continue;
    if (lootPositions.some((p) => distance(cand, p) < 0.5)) continue;
    portalPos = cand;
    break;
  }
  if (portalPos === null) return reject(state, 'no_safe_portal_position');

  const next = cloneState(state);
  next.characterPos = clonePos(characterPos);
  next.lastNowMs = nowMs;
  next.portal = {
    portalId: input.portalId,
    portalPos,
    entryRadius,
    color: PORTAL_COLOR,
    openedAtMs: nowMs,
    expiresAtMs: nowMs + durationMs,
    // 처음부터 반경 안이면 무장 해제 — 나갔다 다시 들어와야 walk-in 발동.
    armed: distance(characterPos, portalPos) > entryRadius,
  };
  return {
    ok: true,
    state: next,
    portal: { ...next.portal, portalPos: clonePos(portalPos) },
    remainingLoot: remainingGroundLoot(next),
    warning: next.groundLoot.length > 0 ? 'loot_remaining' : null,
  };
}

// ---------- 귀환 전이 (공통) ----------
function transitionToTown(state, via, nowMs, characterPos) {
  const next = cloneState(state);
  next.phase = PHASES.RETURN_TO_TOWN;
  next.characterPos = clonePos(characterPos);
  next.lastNowMs = nowMs;
  next.usedPortalIds[state.portal.portalId] = true;
  next.returnInfo = {
    via,
    portalId: state.portal.portalId,
    atMs: nowMs,
    remainingLootCount: state.groundLoot.length,
  };
  next.portal = null;
  next.transitionCount = state.transitionCount + 1;
  return {
    ok: true,
    state: next,
    returnInfo: { ...next.returnInfo },
    remainingLoot: remainingGroundLoot(next),
    warning: next.groundLoot.length > 0 ? 'loot_remaining' : null,
  };
}

function expirePortal(state, nowMs) {
  const next = cloneState(state);
  next.usedPortalIds[state.portal.portalId] = true;
  next.portal = null;
  next.lastNowMs = nowMs;
  return next;
}

// ---------- 이동 (walk-in 판정) ----------
export function moveCharacter(state, input) {
  if (!guardState(state)) return reject(state, 'invalid_state');
  if (!isPlainObject(input) || !isValidPos(input.characterPos)) {
    return reject(state, 'invalid_character_pos');
  }
  if (state.phase !== PHASES.BOSS_SLAIN_LOOTING) return reject(state, 'not_looting');
  const nowMs = resolveNowMs(state, input);
  if (nowMs === null) return reject(state, 'invalid_now_ms');

  if (state.portal !== null && nowMs >= state.portal.expiresAtMs) {
    const next = expirePortal(state, nowMs);
    next.characterPos = clonePos(input.characterPos);
    return { ok: true, state: next, portalExpired: true, remainingLoot: remainingGroundLoot(next) };
  }

  if (state.portal !== null) {
    const inside = distance(input.characterPos, state.portal.portalPos) <= state.portal.entryRadius;
    if (inside && state.portal.armed) {
      return transitionToTown(state, 'walk_in', nowMs, input.characterPos);
    }
    const next = cloneState(state);
    next.characterPos = clonePos(input.characterPos);
    next.lastNowMs = nowMs;
    if (!inside) next.portal.armed = true; // 반경 밖으로 나가면 무장
    return { ok: true, state: next, remainingLoot: remainingGroundLoot(next) };
  }

  const next = cloneState(state);
  next.characterPos = clonePos(input.characterPos);
  next.lastNowMs = nowMs;
  return { ok: true, state: next, remainingLoot: remainingGroundLoot(next) };
}

// ---------- 명시적 포탈 진입 ----------
export function enterTownPortal(state, input = {}) {
  if (!guardState(state)) return reject(state, 'invalid_state');
  if (!isPlainObject(input)) return reject(state, 'invalid_input');
  // 재전송: 이미 귀환한 포탈의 진입 재요청은 멱등(전이 횟수 증가 없음).
  if (state.phase === PHASES.RETURN_TO_TOWN) {
    if (input.portalId === undefined || input.portalId === state.returnInfo.portalId) {
      return {
        ok: true, duplicate: true, state,
        returnInfo: { ...state.returnInfo },
        remainingLoot: remainingGroundLoot(state),
      };
    }
    return reject(state, 'already_returned');
  }
  if (state.phase !== PHASES.BOSS_SLAIN_LOOTING) return reject(state, 'not_looting');
  if (state.portal === null) return reject(state, 'no_portal');
  if (input.portalId !== undefined && input.portalId !== state.portal.portalId) {
    return reject(state, 'portal_id_mismatch');
  }
  const characterPos = input.characterPos === undefined ? state.characterPos : input.characterPos;
  if (!isValidPos(characterPos)) return reject(state, 'invalid_character_pos');
  const nowMs = resolveNowMs(state, input);
  if (nowMs === null) return reject(state, 'invalid_now_ms');
  if (nowMs >= state.portal.expiresAtMs) {
    const next = expirePortal(state, nowMs);
    return { ok: false, reason: 'portal_expired', state: next, remainingLoot: remainingGroundLoot(next) };
  }
  if (distance(characterPos, state.portal.portalPos) > state.portal.entryRadius) {
    return reject(state, 'portal_too_far');
  }
  return transitionToTown(state, 'explicit', nowMs, characterPos);
}

// ---------- 포탈 닫기 ----------
export function closeTownPortal(state, input = {}) {
  if (!guardState(state)) return reject(state, 'invalid_state');
  if (!isPlainObject(input)) return reject(state, 'invalid_input');
  if (state.portal === null) {
    if (input.portalId !== undefined && state.usedPortalIds[input.portalId]) {
      return { ok: true, duplicate: true, state };
    }
    return reject(state, 'no_portal');
  }
  if (input.portalId !== undefined && input.portalId !== state.portal.portalId) {
    return reject(state, 'portal_id_mismatch');
  }
  const nowMs = resolveNowMs(state, input);
  if (nowMs === null) return reject(state, 'invalid_now_ms');
  const next = expirePortal(state, nowMs); // 닫힌 ID도 재사용 불가
  return { ok: true, state: next, remainingLoot: remainingGroundLoot(next) };
}

// ---------- 시간 진행 (자동 전환 없음이 핵심) ----------
export function tick(state, input = {}) {
  if (!guardState(state)) return reject(state, 'invalid_state');
  if (!isPlainObject(input)) return reject(state, 'invalid_input');
  const nowMs = resolveNowMs(state, input);
  if (nowMs === null) return reject(state, 'invalid_now_ms');

  // 루팅 단계: 시간이 아무리 흘러도 턴/마을로 자동 전환하지 않는다.
  // 포탈 활성 타이머 만료 시 포탈만 닫히고 단계는 그대로다.
  if (state.phase === PHASES.BOSS_SLAIN_LOOTING
    && state.portal !== null && nowMs >= state.portal.expiresAtMs) {
    const next = expirePortal(state, nowMs);
    return { ok: true, state: next, portalExpired: true, remainingLoot: remainingGroundLoot(next) };
  }
  if (nowMs === state.lastNowMs) {
    return { ok: true, duplicate: true, state, remainingLoot: remainingGroundLoot(state) };
  }
  const next = cloneState(state);
  next.lastNowMs = nowMs;
  return { ok: true, state: next, remainingLoot: remainingGroundLoot(next) };
}

export default {
  PHASES,
  PORTAL_COLOR,
  DEFAULT_ENTRY_RADIUS,
  DEFAULT_PORTAL_DURATION_MS,
  createTownPortalReturnState,
  validateTownPortalReturnState,
  remainingGroundLoot,
  hasRemainingLoot,
  getPortalStatus,
  canEnterPortal,
  enterBossSlainLooting,
  pickUpLoot,
  openTownPortal,
  moveCharacter,
  enterTownPortal,
  closeTownPortal,
  tick,
};
