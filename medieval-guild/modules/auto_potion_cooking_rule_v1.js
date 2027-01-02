// auto_potion_cooking_rule_v1.js
// 자동 물약(HP 35%) + 자동 요리 규칙 순수 로직.
// DOM/I/O/난수/시계 읽기 없음. 시간(atMs)과 HP/포만도/재고는 호출자가 주입한다.
// 인벤토리·HP 원장은 호스트 몫이며, 이 모듈은 발동 판정과 소비 영수증
// (receipt) 투영만 반환한다. 본편 배선·실기기 검증은 범위 밖이다.
//
// 계약:
// - 자동 물약: HP가 최대 HP의 35% 이하(경계 포함, 정수 교차곱으로 판정)이고
//   살아 있으며(hp>0) 물약 재고가 있고 쿨다운이 지났을 때만 발동한다.
//   임계값 35%는 계약 상수이며 설정으로 바꿀 수 없다.
// - 자동 요리: 포만도 30% 이하(경계 포함)이고 모닥불(campfire) 맥락이며
//   재료가 있을 때만 발동한다. 쿨다운을 둬 프레임 반복 소비를 막는다.
// - ON/OFF 분리: autoPotionEnabled와 autoCookingEnabled는 서로 독립이다.
//   한쪽 토글은 다른 쪽 설정·쿨다운·영수증에 영향을 주지 않는다.
// - 소비 영수증 멱등: 발동 시 receiptId로 영수증 1건이 확정된다. 같은
//   receiptId+같은 내용 재전송은 duplicate로 중복 소비 없이 기존 영수증을
//   돌려주고, 같은 receiptId+다른 내용은 'receipt-conflict'로 거부한다.
//   발동하지 않은 검사는 영수증을 소비하지 않는다(같은 receiptId 재사용 가능).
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

export const AUTO_POTION_HP_THRESHOLD_PERCENT = 35;
export const AUTO_COOKING_SATIETY_THRESHOLD_PERCENT = 30;
export const POTION_COOLDOWN_MS = 3000;
export const COOKING_COOLDOWN_MS = 5000;

export const BLOCK_META = deepFreeze({
  id: 'auto_potion_cooking_rule_v1',
  version: '1.0.0',
  name: '자동 물약(HP35%)·자동 요리 규칙',
  deterministic: true,
  autoPotionHpThresholdPercent: AUTO_POTION_HP_THRESHOLD_PERCENT,
  autoCookingSatietyThresholdPercent: AUTO_COOKING_SATIETY_THRESHOLD_PERCENT,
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

function validReceipt(r, ownerId) {
  if (!isPlainObject(r)) return false;
  if (r.kind === 'potion') {
    return exactKeys(r, ['receiptId', 'kind', 'ownerId', 'itemId', 'quantity', 'atMs', 'hpBefore', 'maxHp'])
      && isValidEventKey(r.receiptId) && r.ownerId === ownerId && isValidId(r.itemId)
      && r.quantity === 1 && isNonNegInt(r.atMs)
      && isNonNegInt(r.hpBefore) && Number.isInteger(r.maxHp) && r.maxHp >= 1
      && r.hpBefore > 0 && r.hpBefore <= r.maxHp
      && r.hpBefore * 100 <= r.maxHp * AUTO_POTION_HP_THRESHOLD_PERCENT;
  }
  if (r.kind === 'cooking') {
    return exactKeys(r, ['receiptId', 'kind', 'ownerId', 'recipeId', 'quantity', 'atMs', 'satietyBefore'])
      && isValidEventKey(r.receiptId) && r.ownerId === ownerId && isValidId(r.recipeId)
      && r.quantity === 1 && isNonNegInt(r.atMs)
      && isNonNegInt(r.satietyBefore, 100)
      && r.satietyBefore <= AUTO_COOKING_SATIETY_THRESHOLD_PERCENT;
  }
  return false;
}

function validState(s) {
  if (!isPlainObject(s)) return false;
  if (!exactKeys(s, ['ownerId', 'autoPotionEnabled', 'autoCookingEnabled',
    'lastPotionAtMs', 'lastCookingAtMs', 'lastAtMs', 'processedEventIds', 'receipts'])) return false;
  if (!isValidId(s.ownerId)) return false;
  if (typeof s.autoPotionEnabled !== 'boolean' || typeof s.autoCookingEnabled !== 'boolean') return false;
  for (const k of ['lastPotionAtMs', 'lastCookingAtMs', 'lastAtMs']) {
    if (!(s[k] === null || isNonNegInt(s[k]))) return false;
  }
  if (!Array.isArray(s.processedEventIds) || s.processedEventIds.length > MAX_PROCESSED_EVENT_IDS) return false;
  if (!s.processedEventIds.every(isValidEventKey)) return false;
  if (new Set(s.processedEventIds).size !== s.processedEventIds.length) return false;
  if (!Array.isArray(s.receipts) || s.receipts.length > MAX_RECEIPTS) return false;
  if (!s.receipts.every((r) => validReceipt(r, s.ownerId))) return false;
  if (new Set(s.receipts.map((r) => r.receiptId)).size !== s.receipts.length) return false;
  // 영수증 시각 단조 + 쿨다운 간격 + last* 정합성 재계산(위조 거부).
  let prevAt = null; let lastPotion = null; let lastCooking = null;
  for (const r of s.receipts) {
    if (prevAt !== null && r.atMs < prevAt) return false;
    prevAt = r.atMs;
    if (r.kind === 'potion') {
      if (lastPotion !== null && r.atMs - lastPotion < POTION_COOLDOWN_MS) return false;
      lastPotion = r.atMs;
    } else {
      if (lastCooking !== null && r.atMs - lastCooking < COOKING_COOLDOWN_MS) return false;
      lastCooking = r.atMs;
    }
  }
  if (s.lastPotionAtMs !== lastPotion || s.lastCookingAtMs !== lastCooking) return false;
  if (s.processedEventIds.length === 0) {
    return s.lastAtMs === null && s.receipts.length === 0;
  }
  if (s.lastAtMs === null) return false;
  if (prevAt !== null && s.lastAtMs < prevAt) return false;
  return true;
}

export function isValidAutoRuleState(input) {
  const snap = snapshot(input);
  return snap.ok && validState(snap.value);
}

export function createAutoRuleState(input) {
  const snap = snapshot(input);
  if (!snap.ok || !isPlainObject(snap.value)
    || !exactKeys(snap.value, ['ownerId'], ['autoPotionEnabled', 'autoCookingEnabled'])
    || !isValidId(snap.value.ownerId)
    || (snap.value.autoPotionEnabled !== undefined && typeof snap.value.autoPotionEnabled !== 'boolean')
    || (snap.value.autoCookingEnabled !== undefined && typeof snap.value.autoCookingEnabled !== 'boolean')) {
    return fail('invalid_input');
  }
  const state = {
    ownerId: snap.value.ownerId,
    // 기본값: 물약 ON(생존 보조), 요리 OFF(재료 소비는 명시적 opt-in).
    autoPotionEnabled: snap.value.autoPotionEnabled === undefined ? true : snap.value.autoPotionEnabled,
    autoCookingEnabled: snap.value.autoCookingEnabled === undefined ? false : snap.value.autoCookingEnabled,
    lastPotionAtMs: null,
    lastCookingAtMs: null,
    lastAtMs: null,
    processedEventIds: [],
    receipts: [],
  };
  return deepFreeze({ ok: true, state, effects: [] });
}

// --- 순수 판정 투영(상태 변경 없음) ---
function validVitals(v) {
  return isPlainObject(v) && exactKeys(v, ['hp', 'maxHp', 'potionCount'])
    && isNonNegInt(v.hp) && Number.isInteger(v.maxHp) && v.maxHp >= 1
    && v.hp <= v.maxHp && isNonNegInt(v.potionCount, 9999);
}

export function evaluateAutoPotion(inputState, inputVitals, inputAtMs) {
  const snapState = snapshot(inputState);
  if (!snapState.ok || !validState(snapState.value)) return fail('invalid_state');
  const s = snapState.value;
  const snap = snapshot(inputVitals);
  if (!snap.ok || !validVitals(snap.value) || !isNonNegInt(inputAtMs)) {
    return fail('invalid_input', deepFreeze(clone(s)));
  }
  const v = snap.value;
  let reason = null;
  if (!s.autoPotionEnabled) reason = 'disabled';
  else if (v.hp === 0) reason = 'dead';
  else if (v.hp * 100 > v.maxHp * AUTO_POTION_HP_THRESHOLD_PERCENT) reason = 'hp-above-threshold';
  else if (v.potionCount === 0) reason = 'no-potion';
  else if (s.lastPotionAtMs !== null && inputAtMs - s.lastPotionAtMs < POTION_COOLDOWN_MS) reason = 'cooldown';
  return deepFreeze({
    ok: true,
    triggered: reason === null,
    reason,
    thresholdPercent: AUTO_POTION_HP_THRESHOLD_PERCENT,
    hpPercent: Math.floor((v.hp * 100) / v.maxHp),
  });
}

function validCookingContext(c) {
  return isPlainObject(c) && exactKeys(c, ['satietyPercent', 'context', 'ingredientCount'])
    && isNonNegInt(c.satietyPercent, 100)
    && (c.context === 'campfire' || c.context === 'field' || c.context === 'town')
    && isNonNegInt(c.ingredientCount, 9999);
}

export function evaluateAutoCooking(inputState, inputContext, inputAtMs) {
  const snapState = snapshot(inputState);
  if (!snapState.ok || !validState(snapState.value)) return fail('invalid_state');
  const s = snapState.value;
  const snap = snapshot(inputContext);
  if (!snap.ok || !validCookingContext(snap.value) || !isNonNegInt(inputAtMs)) {
    return fail('invalid_input', deepFreeze(clone(s)));
  }
  const c = snap.value;
  let reason = null;
  if (!s.autoCookingEnabled) reason = 'disabled';
  else if (c.satietyPercent > AUTO_COOKING_SATIETY_THRESHOLD_PERCENT) reason = 'satiety-above-threshold';
  else if (c.context !== 'campfire') reason = 'not-campfire';
  else if (c.ingredientCount === 0) reason = 'no-ingredients';
  else if (s.lastCookingAtMs !== null && inputAtMs - s.lastCookingAtMs < COOKING_COOLDOWN_MS) reason = 'cooldown';
  return deepFreeze({
    ok: true,
    triggered: reason === null,
    reason,
    thresholdPercent: AUTO_COOKING_SATIETY_THRESHOLD_PERCENT,
  });
}

// --- 이벤트 적용: 토글(분리) + 검사·소비(영수증 멱등) ---
function prepareEvent(inputState, inputEvent, requiredKeys) {
  const snapState = snapshot(inputState);
  if (!snapState.ok || !validState(snapState.value)) return { error: fail('invalid_state') };
  const s = snapState.value;
  const frozen = () => deepFreeze(clone(s));
  const snapEvent = snapshot(inputEvent);
  if (!snapEvent.ok || !isPlainObject(snapEvent.value)
    || !exactKeys(snapEvent.value, requiredKeys)) {
    return { error: fail('invalid_input', frozen()) };
  }
  const ev = snapEvent.value;
  if (!isValidEventKey(ev.eventId) || !isNonNegInt(ev.atMs)) {
    return { error: fail('invalid_input', frozen()) };
  }
  if (s.processedEventIds.includes(ev.eventId)) {
    return { duplicate: deepFreeze({ ok: true, duplicate: true, triggered: false, state: frozen(), effects: [] }) };
  }
  if (s.lastAtMs !== null && ev.atMs < s.lastAtMs) return { error: fail('time-regression', frozen()) };
  if (s.processedEventIds.length >= MAX_PROCESSED_EVENT_IDS) return { error: fail('event-log-full', frozen()) };
  return { s, ev, frozen };
}

function commit(s, ev, mutate, extra = {}) {
  const next = clone(s);
  const effects = mutate(next);
  next.lastAtMs = ev.atMs;
  next.processedEventIds = [...s.processedEventIds, ev.eventId];
  if (!validState(next)) return fail('invalid_state', deepFreeze(clone(s)));
  return deepFreeze({ ok: true, duplicate: false, state: next, effects, ...extra });
}

function setToggle(inputState, inputEvent, field, effectType) {
  const prep = prepareEvent(inputState, inputEvent, ['eventId', 'atMs', 'enabled']);
  if (prep.error) return prep.error;
  if (prep.duplicate) return prep.duplicate;
  if (typeof prep.ev.enabled !== 'boolean') return fail('invalid_input', prep.frozen());
  return commit(prep.s, prep.ev, (next) => {
    next[field] = prep.ev.enabled;
    return [{ type: effectType, enabled: prep.ev.enabled }];
  });
}

export function setAutoPotionEnabled(inputState, inputEvent) {
  return setToggle(inputState, inputEvent, 'autoPotionEnabled', 'auto_potion_toggled');
}
export function setAutoCookingEnabled(inputState, inputEvent) {
  return setToggle(inputState, inputEvent, 'autoCookingEnabled', 'auto_cooking_toggled');
}

function sameReceipt(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

export function applyAutoPotionCheck(inputState, inputEvent) {
  const prep = prepareEvent(inputState, inputEvent,
    ['eventId', 'atMs', 'receiptId', 'itemId', 'hp', 'maxHp', 'potionCount']);
  if (prep.error) return prep.error;
  if (prep.duplicate) return prep.duplicate;
  const { s, ev } = prep;
  if (!isValidEventKey(ev.receiptId) || !isValidId(ev.itemId)
    || !validVitals({ hp: ev.hp, maxHp: ev.maxHp, potionCount: ev.potionCount })) {
    return fail('invalid_input', prep.frozen());
  }
  const candidate = {
    receiptId: ev.receiptId, kind: 'potion', ownerId: s.ownerId,
    itemId: ev.itemId, quantity: 1, atMs: ev.atMs, hpBefore: ev.hp, maxHp: ev.maxHp,
  };
  const existing = s.receipts.find((r) => r.receiptId === ev.receiptId);
  if (existing) {
    if (sameReceipt(existing, candidate)) {
      // 멱등 재전송: 새 eventId여도 소비는 1회뿐. eventId는 소비해 재플레이를 닫는다.
      return commit(s, ev, () => [], { triggered: true, receipt: clone(existing), receiptDuplicate: true });
    }
    return fail('receipt-conflict', prep.frozen());
  }
  const verdict = evaluateAutoPotion(s, { hp: ev.hp, maxHp: ev.maxHp, potionCount: ev.potionCount }, ev.atMs);
  if (!verdict.triggered) {
    // 발동 없음: eventId만 소비, receiptId는 소비하지 않는다.
    return commit(s, ev, () => [], { triggered: false, reason: verdict.reason, receipt: null });
  }
  if (s.receipts.length >= MAX_RECEIPTS) return fail('receipt-log-full', prep.frozen());
  return commit(s, ev, (next) => {
    next.receipts = [...s.receipts, candidate];
    next.lastPotionAtMs = ev.atMs;
    return [{ type: 'potion_consumed', receiptId: ev.receiptId, itemId: ev.itemId, quantity: 1 }];
  }, { triggered: true, receipt: clone(candidate), receiptDuplicate: false });
}

export function applyAutoCookingCheck(inputState, inputEvent) {
  const prep = prepareEvent(inputState, inputEvent,
    ['eventId', 'atMs', 'receiptId', 'recipeId', 'satietyPercent', 'context', 'ingredientCount']);
  if (prep.error) return prep.error;
  if (prep.duplicate) return prep.duplicate;
  const { s, ev } = prep;
  if (!isValidEventKey(ev.receiptId) || !isValidId(ev.recipeId)
    || !validCookingContext({
      satietyPercent: ev.satietyPercent, context: ev.context, ingredientCount: ev.ingredientCount,
    })) {
    return fail('invalid_input', prep.frozen());
  }
  const candidate = {
    receiptId: ev.receiptId, kind: 'cooking', ownerId: s.ownerId,
    recipeId: ev.recipeId, quantity: 1, atMs: ev.atMs, satietyBefore: ev.satietyPercent,
  };
  const existing = s.receipts.find((r) => r.receiptId === ev.receiptId);
  if (existing) {
    if (sameReceipt(existing, candidate)) {
      return commit(s, ev, () => [], { triggered: true, receipt: clone(existing), receiptDuplicate: true });
    }
    return fail('receipt-conflict', prep.frozen());
  }
  const verdict = evaluateAutoCooking(s, {
    satietyPercent: ev.satietyPercent, context: ev.context, ingredientCount: ev.ingredientCount,
  }, ev.atMs);
  if (!verdict.triggered) {
    return commit(s, ev, () => [], { triggered: false, reason: verdict.reason, receipt: null });
  }
  if (s.receipts.length >= MAX_RECEIPTS) return fail('receipt-log-full', prep.frozen());
  return commit(s, ev, (next) => {
    next.receipts = [...s.receipts, candidate];
    next.lastCookingAtMs = ev.atMs;
    return [{ type: 'cooking_consumed', receiptId: ev.receiptId, recipeId: ev.recipeId, quantity: 1 }];
  }, { triggered: true, receipt: clone(candidate), receiptDuplicate: false });
}

export function getConsumptionTotals(inputState) {
  const snap = snapshot(inputState);
  if (!snap.ok || !validState(snap.value)) return fail('invalid_state');
  const byItem = {};
  let potionCount = 0; let cookingCount = 0;
  for (const r of snap.value.receipts) {
    const key = r.kind === 'potion' ? r.itemId : r.recipeId;
    byItem[key] = (byItem[key] || 0) + r.quantity;
    if (r.kind === 'potion') potionCount += 1; else cookingCount += 1;
  }
  return deepFreeze({ ok: true, potionCount, cookingCount, byItem });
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
