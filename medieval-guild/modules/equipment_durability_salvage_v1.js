// equipment_durability_salvage_v1.js
// 장비 내구도·수리·분해·강화석 환원 순수 로직.
// DOM/I/O/난수/시계 읽기 없음. 시간(atMs)과 장비 스냅샷·골드는 호출자가
// 주입한다. 인벤토리·골드 원장은 호스트 몫이며, 이 모듈은 비용/산출 투영과
// 확정 영수증(receipt)만 반환한다. 본편 배선·실기기 검증은 범위 밖이다.
//
// 계약:
// - 내구도 구간: 0=broken(사용 불가, 성능 페널티 100%), 20% 이하=critical
//   (페널티 30%), 50% 이하=worn(페널티 10%), 그 외=good(페널티 0%).
//   경계는 정수 교차곱으로 판정한다(부동소수 오차 없음).
// - 수리: 전량 수리만. 비용 = 부족 내구도 x 등급 단가 + 강화 단계 x 10G.
//   이미 만땅이면 'already-full', 골드 부족이면 'insufficient-gold'로 거부하고
//   영수증을 소비하지 않는다.
// - 분해: 등급별 재료 산출. 파손(broken) 장비는 재료가 절반(내림, 단
//   iron_scrap은 최소 1)으로 줄지만 강화석 환원은 줄지 않는다.
//   장착 중 장비와 보호(유품 등 protected) 장비는 분해할 수 없다.
// - 강화석 환원: 누적 투입량은 삼각수 L(L+1)/2개로 확정하고, 분해 시
//   그 50%(내림)를 환원한다. 예) +5 투입 15개 -> 환원 7개.
// - 영수증 멱등: 수리/분해 확정은 receiptId 1건으로 기록된다. 같은
//   receiptId+같은 내용 재전송은 duplicate로 이중 차감/이중 산출 없이 기존
//   영수증을 돌려주고, 같은 receiptId+다른 내용은 'receipt-conflict' 거부.
// - 공통: eventId 필수, 수락된 eventId 재전송은 duplicate, 거부된 이벤트는
//   eventId를 소비하지 않는다. atMs 역행 금지. 공개 함수는 throw하지 않고
//   { ok:false, code, state }로 반환한다(상태 자체가 무효면 state:null).
//   입력은 mutate하지 않으며 accessor(getter)·비열거/심볼/미지 키는
//   getter를 호출하지 않고 거부한다. 반환 상태는 deep-frozen 복사본이다.

function deepFreeze(value) {
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

export const GRADES = deepFreeze(['common', 'rare', 'epic', 'legendary']);
export const REPAIR_GOLD_PER_POINT = deepFreeze({ common: 2, rare: 5, epic: 12, legendary: 30 });
export const REPAIR_GOLD_PER_ENHANCEMENT_LEVEL = 10;
export const SALVAGE_YIELD = deepFreeze({
  common: { iron_scrap: 2 },
  rare: { iron_scrap: 4, steel_ingot: 1 },
  epic: { steel_ingot: 3, mithril_shard: 1 },
  legendary: { mithril_shard: 3, dragon_scale: 1 },
});
export const ENHANCEMENT_STONE_REFUND_PERCENT = 50;
export const MAX_ENHANCEMENT_LEVEL = 10;
export const MAX_DURABILITY = 1000;

export const BLOCK_META = deepFreeze({
  id: 'equipment_durability_salvage_v1',
  version: '1.0.0',
  name: '장비 내구도·수리·분해·강화석 환원',
  deterministic: true,
  enhancementStoneRefundPercent: ENHANCEMENT_STONE_REFUND_PERCENT,
  verification: { module: 'module-qa-only', integration: 'not-verified', device: 'not-verified' },
});

const MAX_PROCESSED_EVENT_IDS = 256;
const MAX_RECEIPTS = 256;
const EVENT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_:\-]{0,79}$/;
const ID_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;
export function isValidEventKey(value) {
  return typeof value === 'string' && EVENT_ID_PATTERN.test(value)
    && value !== '__proto__' && value !== 'constructor' && value !== 'prototype';
}
export function isValidId(value) {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

// --- 입력 스냅샷: own data descriptor만 읽고 getter는 호출하지 않는다 ---
function snapshot(value, depth = 0) {
  if (value === null || typeof value !== 'object') return { ok: true, value };
  if (depth > 8) return { ok: false };
  if (Array.isArray(value)) {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    for (const key of Reflect.ownKeys(descriptors)) {
      if (key === 'length') continue;
      if (typeof key !== 'string' || !/^(0|[1-9][0-9]*)$/.test(key)) return { ok: false };
      const d = descriptors[key];
      if (!('value' in d) || !d.enumerable) return { ok: false };
    }
    if (Object.keys(descriptors).length !== value.length + 1) return { ok: false };
    const out = [];
    for (let i = 0; i < value.length; i += 1) {
      const item = snapshot(descriptors[String(i)].value, depth + 1);
      if (!item.ok) return { ok: false };
      out.push(item.value);
    }
    return { ok: true, value: out };
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { ok: false };
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const out = {};
  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key !== 'string') return { ok: false };
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') return { ok: false };
    const d = descriptors[key];
    if (!('value' in d) || !d.enumerable) return { ok: false };
    const item = snapshot(d.value, depth + 1);
    if (!item.ok) return { ok: false };
    out[key] = item.value;
  }
  return { ok: true, value: out };
}

function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function exactKeys(obj, required, optional = []) {
  const keys = Object.keys(obj);
  return required.every((k) => keys.includes(k))
    && keys.every((k) => required.includes(k) || optional.includes(k));
}
function isNonNegInt(v, max = Number.MAX_SAFE_INTEGER) {
  return Number.isInteger(v) && v >= 0 && v <= max;
}
function fail(code, state = null) { return deepFreeze({ ok: false, code, state, effects: [] }); }
const clone = (v) => JSON.parse(JSON.stringify(v));

export function enhancementStonesInvested(level) {
  if (!isNonNegInt(level, MAX_ENHANCEMENT_LEVEL)) return null;
  return (level * (level + 1)) / 2;
}
export function enhancementStoneRefund(level) {
  const invested = enhancementStonesInvested(level);
  if (invested === null) return null;
  return Math.floor((invested * ENHANCEMENT_STONE_REFUND_PERCENT) / 100);
}

function validEquipment(e) {
  return isPlainObject(e)
    && exactKeys(e, ['itemId', 'grade', 'enhancementLevel', 'durability', 'maxDurability', 'equipped', 'protected'])
    && isValidId(e.itemId) && GRADES.includes(e.grade)
    && isNonNegInt(e.enhancementLevel, MAX_ENHANCEMENT_LEVEL)
    && Number.isInteger(e.maxDurability) && e.maxDurability >= 1 && e.maxDurability <= MAX_DURABILITY
    && isNonNegInt(e.durability, e.maxDurability)
    && typeof e.equipped === 'boolean' && typeof e.protected === 'boolean';
}

function tierOf(e) {
  if (e.durability === 0) return { tier: 'broken', usable: false, statPenaltyPercent: 100 };
  if (e.durability * 100 <= e.maxDurability * 20) return { tier: 'critical', usable: true, statPenaltyPercent: 30 };
  if (e.durability * 100 <= e.maxDurability * 50) return { tier: 'worn', usable: true, statPenaltyPercent: 10 };
  return { tier: 'good', usable: true, statPenaltyPercent: 0 };
}

export function evaluateDurability(inputEquipment) {
  const snap = snapshot(inputEquipment);
  if (!snap.ok || !validEquipment(snap.value)) return fail('invalid_input');
  const e = snap.value;
  return deepFreeze({
    ok: true,
    itemId: e.itemId,
    durability: e.durability,
    maxDurability: e.maxDurability,
    durabilityPercent: Math.floor((e.durability * 100) / e.maxDurability),
    ...tierOf(e),
  });
}

// 마모 투영: 타격 1회당 내구도 1 감소, 0에서 clamp. 원본은 바꾸지 않는다.
export function projectWear(inputEquipment, inputHits) {
  const snap = snapshot(inputEquipment);
  if (!snap.ok || !validEquipment(snap.value) || !isNonNegInt(inputHits, 100000)) {
    return fail('invalid_input');
  }
  const e = snap.value;
  const durability = Math.max(0, e.durability - inputHits);
  const next = { ...e, durability };
  return deepFreeze({ ok: true, equipment: next, ...tierOf(next), durabilityPercent: Math.floor((durability * 100) / e.maxDurability) });
}

function repairPlan(e) {
  const missing = e.maxDurability - e.durability;
  const goldCost = missing * REPAIR_GOLD_PER_POINT[e.grade]
    + e.enhancementLevel * REPAIR_GOLD_PER_ENHANCEMENT_LEVEL;
  return { missing, goldCost };
}

export function planRepair(inputEquipment, inputGoldAvailable) {
  const snap = snapshot(inputEquipment);
  if (!snap.ok || !validEquipment(snap.value) || !isNonNegInt(inputGoldAvailable)) {
    return fail('invalid_input');
  }
  const e = snap.value;
  if (e.durability === e.maxDurability) return fail('already-full');
  const { missing, goldCost } = repairPlan(e);
  if (inputGoldAvailable < goldCost) {
    return deepFreeze({ ok: false, code: 'insufficient-gold', goldCost, effects: [] });
  }
  return deepFreeze({
    ok: true, itemId: e.itemId, missingDurability: missing, goldCost,
    durabilityAfter: e.maxDurability,
  });
}

function salvageYield(e) {
  const base = SALVAGE_YIELD[e.grade];
  const broken = e.durability === 0;
  const materials = {};
  for (const [material, count] of Object.entries(base)) {
    let yielded = broken ? Math.floor(count / 2) : count;
    if (broken && material === 'iron_scrap' && yielded === 0) yielded = 1;
    if (yielded > 0) materials[material] = yielded;
  }
  return materials;
}

export function planSalvage(inputEquipment) {
  const snap = snapshot(inputEquipment);
  if (!snap.ok || !validEquipment(snap.value)) return fail('invalid_input');
  const e = snap.value;
  if (e.protected) return fail('protected-item');
  if (e.equipped) return fail('equipped-item-salvage-forbidden');
  return deepFreeze({
    ok: true,
    itemId: e.itemId,
    materials: salvageYield(e),
    enhancementStonesInvested: enhancementStonesInvested(e.enhancementLevel),
    enhancementStoneRefund: enhancementStoneRefund(e.enhancementLevel),
    broken: e.durability === 0,
  });
}

// --- 확정 영수증 원장 상태 ---
function validReceipt(r, ownerId) {
  if (!isPlainObject(r)) return false;
  if (r.operation === 'repair') {
    return exactKeys(r, ['receiptId', 'operation', 'ownerId', 'atMs', 'equipment', 'goldCost', 'durabilityAfter'])
      && isValidEventKey(r.receiptId) && r.ownerId === ownerId && isNonNegInt(r.atMs)
      && validEquipment(r.equipment) && r.equipment.durability < r.equipment.maxDurability
      && r.goldCost === repairPlan(r.equipment).goldCost
      && r.durabilityAfter === r.equipment.maxDurability;
  }
  if (r.operation === 'salvage') {
    if (!exactKeys(r, ['receiptId', 'operation', 'ownerId', 'atMs', 'equipment',
      'materials', 'enhancementStoneRefund'])) return false;
    if (!isValidEventKey(r.receiptId) || r.ownerId !== ownerId || !isNonNegInt(r.atMs)) return false;
    if (!validEquipment(r.equipment) || r.equipment.protected || r.equipment.equipped) return false;
    if (JSON.stringify(r.materials) !== JSON.stringify(salvageYield(r.equipment))) return false;
    return r.enhancementStoneRefund === enhancementStoneRefund(r.equipment.enhancementLevel);
  }
  return false;
}

function validState(s) {
  if (!isPlainObject(s)) return false;
  if (!exactKeys(s, ['ownerId', 'lastAtMs', 'processedEventIds', 'receipts'])) return false;
  if (!isValidId(s.ownerId)) return false;
  if (!(s.lastAtMs === null || isNonNegInt(s.lastAtMs))) return false;
  if (!Array.isArray(s.processedEventIds) || s.processedEventIds.length > MAX_PROCESSED_EVENT_IDS) return false;
  if (!s.processedEventIds.every(isValidEventKey)) return false;
  if (new Set(s.processedEventIds).size !== s.processedEventIds.length) return false;
  if (!Array.isArray(s.receipts) || s.receipts.length > MAX_RECEIPTS) return false;
  if (!s.receipts.every((r) => validReceipt(r, s.ownerId))) return false;
  if (new Set(s.receipts.map((r) => r.receiptId)).size !== s.receipts.length) return false;
  // 같은 itemId는 분해 후 다시 등장할 수 없다(분해는 종단). 수리는 반복 가능하되
  // 분해된 itemId의 수리/재분해 영수증은 위조로 거부한다.
  const salvaged = new Set();
  let prevAt = null;
  for (const r of s.receipts) {
    if (prevAt !== null && r.atMs < prevAt) return false;
    prevAt = r.atMs;
    if (salvaged.has(r.equipment.itemId)) return false;
    if (r.operation === 'salvage') salvaged.add(r.equipment.itemId);
  }
  if (s.processedEventIds.length === 0) return s.lastAtMs === null && s.receipts.length === 0;
  if (s.lastAtMs === null) return false;
  if (prevAt !== null && s.lastAtMs < prevAt) return false;
  return true;
}

export function isValidEquipmentLedgerState(input) {
  const snap = snapshot(input);
  return snap.ok && validState(snap.value);
}

export function createEquipmentLedgerState(input) {
  const snap = snapshot(input);
  if (!snap.ok || !isPlainObject(snap.value) || !exactKeys(snap.value, ['ownerId'])
    || !isValidId(snap.value.ownerId)) return fail('invalid_input');
  const state = {
    ownerId: snap.value.ownerId, lastAtMs: null, processedEventIds: [], receipts: [],
  };
  return deepFreeze({ ok: true, state, effects: [] });
}

export function applyEquipmentOperation(inputState, inputEvent) {
  const snapState = snapshot(inputState);
  if (!snapState.ok || !validState(snapState.value)) return fail('invalid_state');
  const s = snapState.value;
  const frozen = () => deepFreeze(clone(s));
  const snapEvent = snapshot(inputEvent);
  if (!snapEvent.ok || !isPlainObject(snapEvent.value)
    || !exactKeys(snapEvent.value, ['eventId', 'atMs', 'receiptId', 'operation', 'equipment'], ['goldAvailable'])) {
    return fail('invalid_input', frozen());
  }
  const ev = snapEvent.value;
  if (!isValidEventKey(ev.eventId) || !isValidEventKey(ev.receiptId) || !isNonNegInt(ev.atMs)
    || (ev.operation !== 'repair' && ev.operation !== 'salvage')
    || !validEquipment(ev.equipment)
    || (ev.operation === 'repair' && !isNonNegInt(ev.goldAvailable))
    || (ev.operation === 'salvage' && 'goldAvailable' in ev)) {
    return fail('invalid_input', frozen());
  }
  if (s.processedEventIds.includes(ev.eventId)) {
    return deepFreeze({ ok: true, duplicate: true, state: frozen(), effects: [] });
  }
  if (s.lastAtMs !== null && ev.atMs < s.lastAtMs) return fail('time-regression', frozen());
  if (s.processedEventIds.length >= MAX_PROCESSED_EVENT_IDS) return fail('event-log-full', frozen());

  const e = ev.equipment;
  const candidate = ev.operation === 'repair'
    ? {
      receiptId: ev.receiptId, operation: 'repair', ownerId: s.ownerId, atMs: ev.atMs,
      equipment: clone(e), goldCost: repairPlan(e).goldCost, durabilityAfter: e.maxDurability,
    }
    : {
      receiptId: ev.receiptId, operation: 'salvage', ownerId: s.ownerId, atMs: ev.atMs,
      equipment: clone(e), materials: salvageYield(e),
      enhancementStoneRefund: enhancementStoneRefund(e.enhancementLevel),
    };

  const existing = s.receipts.find((r) => r.receiptId === ev.receiptId);
  if (existing) {
    if (JSON.stringify(existing) === JSON.stringify(candidate)) {
      const next = clone(s);
      next.lastAtMs = ev.atMs;
      next.processedEventIds = [...s.processedEventIds, ev.eventId];
      if (!validState(next)) return fail('invalid_state', frozen());
      return deepFreeze({
        ok: true, duplicate: false, receiptDuplicate: true,
        state: next, receipt: clone(existing), effects: [],
      });
    }
    return fail('receipt-conflict', frozen());
  }

  if (s.receipts.some((r) => r.operation === 'salvage' && r.equipment.itemId === e.itemId)) {
    return fail('item-already-salvaged', frozen());
  }
  if (ev.operation === 'repair') {
    if (e.durability === e.maxDurability) return fail('already-full', frozen());
    if (ev.goldAvailable < candidate.goldCost) return fail('insufficient-gold', frozen());
  } else {
    if (e.protected) return fail('protected-item', frozen());
    if (e.equipped) return fail('equipped-item-salvage-forbidden', frozen());
  }
  if (s.receipts.length >= MAX_RECEIPTS) return fail('receipt-log-full', frozen());

  const next = clone(s);
  next.receipts = [...s.receipts, candidate];
  next.lastAtMs = ev.atMs;
  next.processedEventIds = [...s.processedEventIds, ev.eventId];
  if (!validState(next)) return fail('invalid_state', frozen());
  const effects = ev.operation === 'repair'
    ? [{ type: 'repaired', receiptId: ev.receiptId, itemId: e.itemId, goldCost: candidate.goldCost, durabilityAfter: e.maxDurability }]
    : [{
      type: 'salvaged', receiptId: ev.receiptId, itemId: e.itemId,
      materials: clone(candidate.materials), enhancementStoneRefund: candidate.enhancementStoneRefund,
    }];
  return deepFreeze({
    ok: true, duplicate: false, receiptDuplicate: false, state: next, receipt: clone(candidate), effects,
  });
}

export function getLedgerTotals(inputState) {
  const snap = snapshot(inputState);
  if (!snap.ok || !validState(snap.value)) return fail('invalid_state');
  let goldSpent = 0; let repairCount = 0; let salvageCount = 0; let stonesRefunded = 0;
  const materials = {};
  for (const r of snap.value.receipts) {
    if (r.operation === 'repair') { goldSpent += r.goldCost; repairCount += 1; } else {
      salvageCount += 1;
      stonesRefunded += r.enhancementStoneRefund;
      for (const [m, c] of Object.entries(r.materials)) materials[m] = (materials[m] || 0) + c;
    }
  }
  return deepFreeze({
    ok: true, goldSpent, repairCount, salvageCount,
    enhancementStonesRefunded: stonesRefunded, materials,
  });
}

export function serializeState(inputState) {
  const snap = snapshot(inputState);
  if (!snap.ok || !validState(snap.value)) return fail('invalid_state');
  return deepFreeze({ ok: true, json: JSON.stringify(snap.value) });
}

export function deserializeState(input) {
  if (typeof input !== 'string' || input.length === 0 || input.length > 500000) {
    return fail('invalid_input');
  }
  let parsed;
  try { parsed = JSON.parse(input); } catch { return fail('invalid_input'); }
  const snap = snapshot(parsed);
  if (!snap.ok || !validState(snap.value)) return fail('invalid_state');
  return deepFreeze({ ok: true, state: snap.value, effects: [] });
}
