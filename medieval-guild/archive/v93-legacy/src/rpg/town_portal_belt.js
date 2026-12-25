// 《잿빛 길드: 심연의 상인》 디아블로 블록 C — 타운 포탈 / 벨트 물약 / 감정 (MUSE)
// 규칙: DOM 없음, Math.random 없음(RNG 주입), 순수 함수(입력 무변경, 성공 시 새 상태 반환).
// 거부 시 { ok:false, reason, state: 원본 그대로 } — 오염 상태/입력은 예외 없이 거부하고 원본을 보존한다.
//
// 상태 형태:
//   { version:1,
//     portal: null | { portalId, dungeonId, floor, x, y, createdTurn, expiresTurn|null,
//                      status:'open'|'returned' },
//     belt: [null|{potionId,count}] x4,
//     consumedIds: { [consumeId]: true },
//     usedPortalIds: { [portalId]: true },
//     identifiedItems: { [itemId]: { prefix, suffix } } }
//
// 포탈 규칙(디아블로식): 던전에서 생성(open) -> 포탈로 마을 귀환(returned, 포탈 유지)
//   -> 마을에서 재진입하면 생성 지점(던전/층/좌표)으로 복귀하고 포탈은 소모되어 닫힌다.
//   새 포탈 생성 시 기존 포탈은 교체되고, 교체로 닫힌 ID는 usedPortalIds에 기록되어
//   재요청으로 현 포탈을 덮어쓸 수 없다. 같은 portalId 재호출은 멱등(중복 생성 차단).
//   생성 턴(createdTurn)보다 이른 턴의 귀환/재진입/만료 요청은 거부한다(portal_before_creation).
//   expiresTurn을 넘기면 귀환/재진입 거부(portal_expired), expireTownPortal로 명시적으로 닫는다.

export const BELT_SLOT_COUNT = 4;
export const BELT_HOTKEYS = Object.freeze(['1', '2', '3', '4']);
export const MAX_POTION_STACK = 10;
export const DEFAULT_IDENTIFY_COST_SILVER = 25;

export const POTIONS = Object.freeze({
  minor_healing: Object.freeze({ potionId: 'minor_healing', name: '하급 치유 물약', hp: 40, mp: 0 }),
  healing: Object.freeze({ potionId: 'healing', name: '치유 물약', hp: 100, mp: 0 }),
  greater_healing: Object.freeze({ potionId: 'greater_healing', name: '상급 치유 물약', hp: 220, mp: 0 }),
  minor_mana: Object.freeze({ potionId: 'minor_mana', name: '하급 마나 물약', hp: 0, mp: 30 }),
  mana: Object.freeze({ potionId: 'mana', name: '마나 물약', hp: 0, mp: 80 }),
  rejuvenation: Object.freeze({ potionId: 'rejuvenation', name: '활력 물약', hp: 120, mp: 60 }),
});

// 감정 접두/접미 풀. value = min + floor(rng * (max-min+1)) + itemLevel 보너스(상한 내).
export const IDENTIFY_PREFIXES = Object.freeze([
  Object.freeze({ affixId: 'sturdy', name: '튼튼한', stat: 'defense', min: 2, max: 8 }),
  Object.freeze({ affixId: 'sharp', name: '예리한', stat: 'attack', min: 2, max: 9 }),
  Object.freeze({ affixId: 'swift', name: '신속한', stat: 'speed', min: 1, max: 5 }),
  Object.freeze({ affixId: 'arcane', name: '비전의', stat: 'magic', min: 2, max: 10 }),
  Object.freeze({ affixId: 'vital', name: '생명의', stat: 'maxHp', min: 10, max: 40 }),
  Object.freeze({ affixId: 'lucky', name: '행운의', stat: 'luck', min: 1, max: 6 }),
]);

export const IDENTIFY_SUFFIXES = Object.freeze([
  Object.freeze({ affixId: 'of_the_bear', name: '곰의', stat: 'strength', min: 1, max: 6 }),
  Object.freeze({ affixId: 'of_the_owl', name: '부엉이의', stat: 'wisdom', min: 1, max: 6 }),
  Object.freeze({ affixId: 'of_embers', name: '잿불의', stat: 'fireResist', min: 3, max: 15 }),
  Object.freeze({ affixId: 'of_frost', name: '서리의', stat: 'coldResist', min: 3, max: 15 }),
  Object.freeze({ affixId: 'of_greed', name: '탐욕의', stat: 'silverFind', min: 2, max: 12 }),
  Object.freeze({ affixId: 'of_the_fox', name: '여우의', stat: 'dexterity', min: 1, max: 6 }),
]);

// ---------- 내부 유틸 ----------

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function isNonNegInt(v) {
  return Number.isInteger(v) && v >= 0;
}

function isPosInt(v) {
  return Number.isInteger(v) && v > 0;
}

function cloneAffix(a) {
  return a ? { affixId: a.affixId, name: a.name, stat: a.stat, value: a.value } : null;
}

function cloneState(state) {
  const identifiedItems = {};
  for (const [id, rec] of Object.entries(state.identifiedItems)) {
    identifiedItems[id] = { prefix: cloneAffix(rec.prefix), suffix: cloneAffix(rec.suffix) };
  }
  return {
    version: 1,
    portal: state.portal ? { ...state.portal } : null,
    belt: state.belt.map((s) => (s ? { potionId: s.potionId, count: s.count } : null)),
    consumedIds: { ...state.consumedIds },
    usedPortalIds: { ...state.usedPortalIds },
    identifiedItems,
  };
}

function reject(state, reason, extra = {}) {
  return { ok: false, reason, state, ...extra };
}

// RNG: 함수형 () => [0,1) 또는 { next() } 양쪽. 누락/NaN/Infinity/범위밖/예외는 invalid_rng.
function drawRng(rng) {
  let v;
  try {
    if (typeof rng === 'function') v = rng();
    else if (rng && typeof rng.next === 'function') v = rng.next();
    else return { ok: false };
  } catch {
    return { ok: false };
  }
  if (!isFiniteNumber(v) || v < 0 || v >= 1) return { ok: false };
  return { ok: true, value: v };
}

// ---------- 상태 생성/검증 ----------

export function createTownPortalBeltState() {
  return {
    version: 1,
    portal: null,
    belt: [null, null, null, null],
    consumedIds: {},
    usedPortalIds: {},
    identifiedItems: {},
  };
}

function validAffix(a) {
  return isPlainObject(a) && isNonEmptyString(a.affixId) && isNonEmptyString(a.name)
    && isNonEmptyString(a.stat) && isFiniteNumber(a.value) && a.value >= 0;
}

export function validateTownPortalBeltState(state) {
  const errors = [];
  if (!isPlainObject(state)) return { ok: false, errors: ['state_not_object'] };
  if (state.version !== 1) errors.push('bad_version');

  if (state.portal !== null) {
    const p = state.portal;
    if (!isPlainObject(p)) errors.push('portal_not_object');
    else {
      if (!isNonEmptyString(p.portalId)) errors.push('portal_id');
      if (!isNonEmptyString(p.dungeonId)) errors.push('portal_dungeon');
      if (!isPosInt(p.floor)) errors.push('portal_floor');
      if (!isFiniteNumber(p.x) || !isFiniteNumber(p.y)) errors.push('portal_xy');
      if (!isNonNegInt(p.createdTurn)) errors.push('portal_created_turn');
      if (!(p.expiresTurn === null || isNonNegInt(p.expiresTurn))) errors.push('portal_expires_turn');
      if (p.status !== 'open' && p.status !== 'returned') errors.push('portal_status');
    }
  }

  if (!Array.isArray(state.belt) || state.belt.length !== BELT_SLOT_COUNT) {
    errors.push('belt_length');
  } else {
    for (const slot of state.belt) {
      if (slot === null) continue;
      if (!isPlainObject(slot) || !POTIONS[slot.potionId]
        || !isPosInt(slot.count) || slot.count > MAX_POTION_STACK) {
        errors.push('belt_slot');
        break;
      }
    }
  }

  for (const key of ['consumedIds', 'usedPortalIds']) {
    if (!isPlainObject(state[key])
      || !Object.values(state[key]).every((v) => v === true)) errors.push(key);
  }
  // 현 포탈 ID가 이미 닫힌 ID 목록에 있으면 오염 상태(교체/종료 기록과 모순).
  if (isPlainObject(state.portal) && isPlainObject(state.usedPortalIds)
    && state.usedPortalIds[state.portal.portalId]) errors.push('portal_id_already_used');

  if (!isPlainObject(state.identifiedItems)) errors.push('identified_items');
  else {
    for (const rec of Object.values(state.identifiedItems)) {
      if (!isPlainObject(rec) || !validAffix(rec.prefix) || !validAffix(rec.suffix)) {
        errors.push('identified_record');
        break;
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

function corrupt(state) {
  return !validateTownPortalBeltState(state).ok;
}

// ---------- 타운 포탈 ----------

export function openTownPortal(state, input) {
  if (corrupt(state)) return reject(state, 'corrupt_state');
  if (!isPlainObject(input)) return reject(state, 'invalid_input');
  const { portalId, dungeonId, floor, x, y, turn } = input;
  const ttlTurns = input.ttlTurns === undefined ? null : input.ttlTurns;
  if (!isNonEmptyString(portalId) || !isNonEmptyString(dungeonId)) return reject(state, 'invalid_input');
  if (!isPosInt(floor) || !isFiniteNumber(x) || !isFiniteNumber(y)) return reject(state, 'invalid_input');
  if (!isNonNegInt(turn)) return reject(state, 'invalid_input');
  if (!(ttlTurns === null || isPosInt(ttlTurns))) return reject(state, 'invalid_input');
  if (state.usedPortalIds[portalId]) return reject(state, 'portal_id_used');

  // 같은 포탈 재호출 = 멱등. 위치가 다르면 ID 재사용으로 거부(조용한 이동 금지).
  if (state.portal && state.portal.portalId === portalId) {
    const p = state.portal;
    if (turn < p.createdTurn) return reject(state, 'portal_before_creation');
    if (p.dungeonId === dungeonId && p.floor === floor && p.x === x && p.y === y) {
      return { ok: true, duplicate: true, state: cloneState(state), portal: { ...p } };
    }
    return reject(state, 'portal_id_conflict');
  }
  // 기존 포탈 생성보다 이른 턴의 교체 요청도 거부(시간 역행으로 현 포탈 덮어쓰기 금지).
  if (state.portal && turn < state.portal.createdTurn) {
    return reject(state, 'portal_before_creation');
  }

  const next = cloneState(state);
  const replaced = next.portal ? { ...next.portal } : null;
  // 교체로 닫힌 ID를 기록해, 같은 ID 재요청이 현 포탈을 덮어쓰지 못하게 한다.
  if (replaced) next.usedPortalIds[replaced.portalId] = true;
  next.portal = {
    portalId, dungeonId, floor, x, y,
    createdTurn: turn,
    expiresTurn: ttlTurns === null ? null : turn + ttlTurns,
    status: 'open',
  };
  return { ok: true, duplicate: false, state: next, portal: { ...next.portal }, replaced };
}

function portalExpired(portal, turn) {
  return portal.expiresTurn !== null && turn > portal.expiresTurn;
}

function portalGate(state, input, expectedStatus) {
  if (corrupt(state)) return { error: reject(state, 'corrupt_state') };
  if (!isPlainObject(input) || !isNonNegInt(input.turn)) {
    return { error: reject(state, 'invalid_input') };
  }
  if (input.portalId !== undefined && !isNonEmptyString(input.portalId)) {
    return { error: reject(state, 'invalid_input') };
  }
  if (!state.portal) return { error: reject(state, 'no_portal') };
  if (input.portalId !== undefined && input.portalId !== state.portal.portalId) {
    return { error: reject(state, 'portal_mismatch') };
  }
  if (input.turn < state.portal.createdTurn) {
    return { error: reject(state, 'portal_before_creation') };
  }
  if (portalExpired(state.portal, input.turn)) {
    return { error: reject(state, 'portal_expired') };
  }
  if (state.portal.status !== expectedStatus) {
    return {
      error: reject(state, expectedStatus === 'open' ? 'already_returned' : 'not_returned'),
    };
  }
  return { portal: state.portal };
}

// 던전 -> 마을 귀환. 포탈은 재진입용으로 유지된다.
export function enterTownPortal(state, input) {
  const gate = portalGate(state, input, 'open');
  if (gate.error) return gate.error;
  const next = cloneState(state);
  next.portal.status = 'returned';
  return {
    ok: true, state: next, destination: { location: 'town' },
    portal: { ...next.portal },
  };
}

// 마을 -> 던전 재진입. 생성 지점으로 복귀하고 포탈은 소모된다(재사용 불가).
export function reenterDungeon(state, input) {
  const gate = portalGate(state, input, 'returned');
  if (gate.error) return gate.error;
  const p = gate.portal;
  const next = cloneState(state);
  next.portal = null;
  next.usedPortalIds[p.portalId] = true;
  return {
    ok: true, state: next,
    destination: { location: 'dungeon', dungeonId: p.dungeonId, floor: p.floor, x: p.x, y: p.y },
    consumedPortalId: p.portalId,
  };
}

// 만료된 포탈을 명시적으로 닫는다. 만료 전이면 무변경(ok, expired:false).
export function expireTownPortal(state, input) {
  if (corrupt(state)) return reject(state, 'corrupt_state');
  if (!isPlainObject(input) || !isNonNegInt(input.turn)) return reject(state, 'invalid_input');
  if (!state.portal) return { ok: true, expired: false, state: cloneState(state) };
  if (input.turn < state.portal.createdTurn) return reject(state, 'portal_before_creation');
  if (!portalExpired(state.portal, input.turn)) {
    return { ok: true, expired: false, state: cloneState(state), portal: { ...state.portal } };
  }
  const next = cloneState(state);
  const closed = { ...next.portal };
  next.portal = null;
  next.usedPortalIds[closed.portalId] = true;
  return { ok: true, expired: true, state: next, closedPortal: closed };
}

export function closeTownPortal(state) {
  if (corrupt(state)) return reject(state, 'corrupt_state');
  if (!state.portal) return { ok: true, closed: false, state: cloneState(state) };
  const next = cloneState(state);
  const closed = { ...next.portal };
  next.portal = null;
  next.usedPortalIds[closed.portalId] = true;
  return { ok: true, closed: true, state: next, closedPortal: closed };
}

// ---------- 벨트 물약 ----------

export function slotForHotkey(hotkey) {
  const idx = BELT_HOTKEYS.indexOf(hotkey);
  return idx === -1 ? -1 : idx;
}

export function hotkeyForSlot(slot) {
  return isNonNegInt(slot) && slot < BELT_SLOT_COUNT ? BELT_HOTKEYS[slot] : null;
}

function validSlotIndex(slot) {
  return Number.isInteger(slot) && slot >= 0 && slot < BELT_SLOT_COUNT;
}

// 지정 슬롯 장착: 같은 물약이면 스택(상한 초과분은 overflow로 반환, 조용히 버리지 않음),
// 다른 물약이면 교체하고 기존을 replaced로 반환한다.
export function equipPotion(state, input) {
  if (corrupt(state)) return reject(state, 'corrupt_state');
  if (!isPlainObject(input)) return reject(state, 'invalid_input');
  const { slot, potionId } = input;
  const count = input.count === undefined ? 1 : input.count;
  if (!validSlotIndex(slot)) return reject(state, 'invalid_slot');
  if (!POTIONS[potionId]) return reject(state, 'unknown_potion');
  if (!isPosInt(count) || count > MAX_POTION_STACK) return reject(state, 'invalid_count');

  const next = cloneState(state);
  const current = next.belt[slot];
  if (current && current.potionId === potionId) {
    const total = current.count + count;
    const kept = Math.min(total, MAX_POTION_STACK);
    next.belt[slot] = { potionId, count: kept };
    return { ok: true, state: next, slot, overflow: total - kept, replaced: null };
  }
  next.belt[slot] = { potionId, count };
  return {
    ok: true, state: next, slot, overflow: 0,
    replaced: current ? { ...current } : null,
  };
}

// 자동 장착: 같은 물약 스택 우선, 다음 빈 슬롯. 4슬롯이 다른 물약으로 가득 차면 belt_full.
export function equipPotionAuto(state, input) {
  if (corrupt(state)) return reject(state, 'corrupt_state');
  if (!isPlainObject(input)) return reject(state, 'invalid_input');
  const { potionId } = input;
  const count = input.count === undefined ? 1 : input.count;
  if (!POTIONS[potionId]) return reject(state, 'unknown_potion');
  if (!isPosInt(count) || count > MAX_POTION_STACK) return reject(state, 'invalid_count');

  let slot = state.belt.findIndex(
    (s) => s && s.potionId === potionId && s.count < MAX_POTION_STACK,
  );
  if (slot === -1) slot = state.belt.findIndex((s) => s === null);
  if (slot === -1) return reject(state, 'belt_full');
  return equipPotion(state, { slot, potionId, count });
}

export function unequipPotion(state, input) {
  if (corrupt(state)) return reject(state, 'corrupt_state');
  if (!isPlainObject(input) || !validSlotIndex(input.slot)) return reject(state, 'invalid_slot');
  const current = state.belt[input.slot];
  if (!current) return reject(state, 'empty_slot');
  const next = cloneState(state);
  next.belt[input.slot] = null;
  return { ok: true, state: next, slot: input.slot, removed: { ...current } };
}

// 소비: slot 또는 hotkey('1'~'4') 중 하나. consumeId 멱등 키 필수 —
// 같은 ID 재소비는 차단(duplicate_consume)되어 물약이 두 번 줄지 않는다.
// 실패(빈 슬롯 등)는 consumeId를 기록하지 않아 장착 후 같은 ID로 재시도할 수 있다.
export function consumePotion(state, input) {
  if (corrupt(state)) return reject(state, 'corrupt_state');
  if (!isPlainObject(input)) return reject(state, 'invalid_input');
  if (!isNonEmptyString(input.consumeId)) return reject(state, 'invalid_consume_id');

  let slot;
  if (input.hotkey !== undefined) {
    slot = slotForHotkey(input.hotkey);
    if (slot === -1) return reject(state, 'invalid_hotkey');
    if (input.slot !== undefined && input.slot !== slot) return reject(state, 'slot_hotkey_mismatch');
  } else if (validSlotIndex(input.slot)) {
    slot = input.slot;
  } else {
    return reject(state, 'invalid_slot');
  }

  if (state.consumedIds[input.consumeId]) {
    return reject(state, 'duplicate_consume', { duplicate: true });
  }
  const current = state.belt[slot];
  if (!current) return reject(state, 'empty_slot');

  const next = cloneState(state);
  const remaining = current.count - 1;
  next.belt[slot] = remaining > 0 ? { potionId: current.potionId, count: remaining } : null;
  next.consumedIds[input.consumeId] = true;
  const potion = POTIONS[current.potionId];
  return {
    ok: true, state: next, slot, hotkey: BELT_HOTKEYS[slot],
    potionId: current.potionId, remaining,
    effect: { hp: potion.hp, mp: potion.mp },
  };
}

// ---------- 감정(identify) ----------

function rollAffix(pool, rng, itemLevel) {
  const pick = drawRng(rng);
  if (!pick.ok) return null;
  const base = pool[Math.floor(pick.value * pool.length)];
  const roll = drawRng(rng);
  if (!roll.ok) return null;
  const span = base.max - base.min + 1;
  const levelBonus = Math.min(Math.floor(itemLevel / 5), 5);
  const value = Math.min(base.min + Math.floor(roll.value * span) + levelBonus, base.max + 5);
  return { affixId: base.affixId, name: base.name, stat: base.stat, value };
}

// 미확인 아이템 감정: 접두/접미 개방. 결정론(RNG 주입), 같은 아이템 ID 재감정은 멱등 —
// 상태 레지스트리/이미 감정된 아이템이면 재추첨·재차감 없이 기존 옵션을 그대로 반환한다.
// options: { silver, costSilver } — 은화는 소수 보존(정수 절삭 금지), 부족하면 무변경 거부.
// 반환 item은 새 객체(입력 아이템 무변경). silver 미지정 시 차감 없음(silver:null).
export function identifyItem(state, item, rng, options = {}) {
  if (corrupt(state)) return { ...reject(state, 'corrupt_state'), item };
  if (!isPlainObject(item) || !isNonEmptyString(item.id)) {
    return { ...reject(state, 'invalid_item'), item };
  }
  if (!isPlainObject(options)) return { ...reject(state, 'invalid_input'), item };

  const itemLevel = item.itemLevel === undefined ? 1 : item.itemLevel;
  if (!isPosInt(itemLevel)) return { ...reject(state, 'invalid_item'), item };

  const hasSilver = options.silver !== undefined;
  const cost = options.costSilver === undefined
    ? DEFAULT_IDENTIFY_COST_SILVER : options.costSilver;
  if (hasSilver && (!isFiniteNumber(options.silver) || options.silver < 0)) {
    return { ...reject(state, 'invalid_input'), item };
  }
  if (!isFiniteNumber(cost) || cost < 0) return { ...reject(state, 'invalid_input'), item };

  // 멱등 경로 1: 레지스트리에 이미 있음(저장/재로드 후에도 유지).
  const registered = state.identifiedItems[item.id];
  if (registered) {
    return {
      ok: true, duplicate: true, chargedSilver: 0,
      silver: hasSilver ? options.silver : null,
      state: cloneState(state),
      item: {
        ...item, identified: true,
        prefix: cloneAffix(registered.prefix), suffix: cloneAffix(registered.suffix),
      },
    };
  }
  // 멱등 경로 2: 아이템 자체가 이미 감정됨 — 옵션을 레지스트리에 등록만 한다.
  if (item.identified === true) {
    if (!validAffix(item.prefix) || !validAffix(item.suffix)) {
      return { ...reject(state, 'corrupt_item'), item };
    }
    const next = cloneState(state);
    next.identifiedItems[item.id] = {
      prefix: cloneAffix(item.prefix), suffix: cloneAffix(item.suffix),
    };
    return {
      ok: true, duplicate: true, chargedSilver: 0,
      silver: hasSilver ? options.silver : null,
      state: next,
      item: { ...item, prefix: cloneAffix(item.prefix), suffix: cloneAffix(item.suffix) },
    };
  }
  if (item.identified !== undefined && item.identified !== false) {
    return { ...reject(state, 'corrupt_item'), item };
  }

  // 차감 가능 여부를 추첨 전에 확인(부족 시 RNG도 소모하지 않음).
  if (hasSilver && options.silver < cost) {
    return { ...reject(state, 'not_enough_silver'), item };
  }

  const prefix = rollAffix(IDENTIFY_PREFIXES, rng, itemLevel);
  if (!prefix) return { ...reject(state, 'invalid_rng'), item };
  const suffix = rollAffix(IDENTIFY_SUFFIXES, rng, itemLevel);
  if (!suffix) return { ...reject(state, 'invalid_rng'), item };

  const next = cloneState(state);
  next.identifiedItems[item.id] = { prefix: cloneAffix(prefix), suffix: cloneAffix(suffix) };
  // 소수 은화 보존: 반올림/절삭 없이 잔액에서 비용만 차감한다(예: 287.20896-18=269.20896).
  const silverAfter = hasSilver ? options.silver - cost : null;
  return {
    ok: true, duplicate: false, chargedSilver: hasSilver ? cost : 0,
    silver: silverAfter, state: next,
    item: { ...item, identified: true, prefix, suffix },
  };
}

export default {
  BELT_SLOT_COUNT, BELT_HOTKEYS, MAX_POTION_STACK, DEFAULT_IDENTIFY_COST_SILVER,
  POTIONS, IDENTIFY_PREFIXES, IDENTIFY_SUFFIXES,
  createTownPortalBeltState, validateTownPortalBeltState,
  openTownPortal, enterTownPortal, reenterDungeon, expireTownPortal, closeTownPortal,
  slotForHotkey, hotkeyForSlot, equipPotion, equipPotionAuto, unequipPotion, consumePotion,
  identifyItem,
};
