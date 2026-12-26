/**
 * ai_quickslot_auto_eat_v1.js
 * Dark Salt Batch 8 — 3-group quickslots (cooking 2, elixir 2, explore 2),
 * down-arrow auto-eat toggle, and potion <=35% HP auto-drink controller with cooldown & serialization.
 *
 * Pure ES module: 0 imports, 0 external deps, 0 external URLs, 0 Math.random.
 */

export const MODULE_VERSION = '1.0.0';
export const SPEC_ID = 'dark_salt_quickslot_auto_eat_v1';

const FORBIDDEN_KEYS = Object.freeze(new Set(['__proto__', 'constructor', 'prototype']));

const isPlainObject = (value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const safeOwn = (obj, key) => {
  if (!isPlainObject(obj) || typeof key !== 'string' || FORBIDDEN_KEYS.has(key)) return undefined;
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (!desc || 'get' in desc || 'set' in desc) return undefined;
  return desc.value;
};

const isFiniteNonNegative = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const isFinitePositive = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;

export const QUICKSLOT_GROUPS = Object.freeze({
  cooking: Object.freeze({ id: 'cooking', labelKo: '요리', capacity: 2 }),
  elixir: Object.freeze({ id: 'elixir', labelKo: '비약', capacity: 2 }),
  explore: Object.freeze({ id: 'explore', labelKo: '탐험', capacity: 2 }),
});

export const DEFAULT_POTION_THRESHOLD_PCT = 35;
export const DEFAULT_COOLDOWN_MS = Object.freeze({
  cooking: 4000,
  elixir: 6000,
  explore: 2500,
  potion: 3000,
});

function normalizeSlotItem(item, expectedGroup) {
  if (item === null || item === undefined) return null;
  if (!isPlainObject(item)) return { error: 'INVALID_SLOT_ITEM' };
  const id = safeOwn(item, 'id');
  const qty = safeOwn(item, 'qty');
  const group = safeOwn(item, 'group');
  if (typeof id !== 'string' || id.trim() === '' || FORBIDDEN_KEYS.has(id)) {
    return { error: 'INVALID_ITEM_ID' };
  }
  if (!Number.isInteger(qty) || qty < 0) {
    return { error: 'INVALID_ITEM_QTY' };
  }
  if (group !== undefined && group !== expectedGroup) {
    return { error: 'ITEM_GROUP_MISMATCH' };
  }
  const healAmount = safeOwn(item, 'healAmount');
  if (healAmount !== undefined && !isFiniteNonNegative(healAmount)) {
    return { error: 'INVALID_HEAL_AMOUNT' };
  }
  const durationMs = safeOwn(item, 'durationMs');
  if (durationMs !== undefined && !isFiniteNonNegative(durationMs)) {
    return { error: 'INVALID_DURATION_MS' };
  }
  return {
    id,
    group: expectedGroup,
    qty,
    healAmount: healAmount ?? 0,
    durationMs: durationMs ?? 0,
  };
}

export function createQuickslotState(input = {}) {
  if (!isPlainObject(input)) return { ok: false, reason: 'INVALID_INIT_STATE' };
  const thresholdRaw = safeOwn(input, 'potionThresholdPct');
  const potionThresholdPct = thresholdRaw === undefined ? DEFAULT_POTION_THRESHOLD_PCT : thresholdRaw;
  if (!isFinitePositive(potionThresholdPct) || potionThresholdPct > 100) {
    return { ok: false, reason: 'INVALID_POTION_THRESHOLD' };
  }

  const autoEatEnabledRaw = safeOwn(input, 'autoEatEnabled');
  const autoEatEnabled = autoEatEnabledRaw === undefined ? true : autoEatEnabledRaw;
  if (typeof autoEatEnabled !== 'boolean') return { ok: false, reason: 'INVALID_AUTO_EAT_FLAG' };

  const autoPotionEnabledRaw = safeOwn(input, 'autoPotionEnabled');
  const autoPotionEnabled = autoPotionEnabledRaw === undefined ? true : autoPotionEnabledRaw;
  if (typeof autoPotionEnabled !== 'boolean') return { ok: false, reason: 'INVALID_AUTO_POTION_FLAG' };

  const groups = {};
  const inputGroups = safeOwn(input, 'groups');
  for (const [groupId, meta] of Object.entries(QUICKSLOT_GROUPS)) {
    const rawArr = isPlainObject(inputGroups) ? safeOwn(inputGroups, groupId) : undefined;
    if (rawArr !== undefined && (!Array.isArray(rawArr) || rawArr.length > meta.capacity)) {
      return { ok: false, reason: 'INVALID_GROUP_ARRAY', groupId };
    }
    const slots = [];
    for (let i = 0; i < meta.capacity; i++) {
      const normalized = normalizeSlotItem(rawArr ? rawArr[i] : null, groupId);
      if (normalized && normalized.error) return { ok: false, reason: normalized.error, groupId, slotIndex: i };
      slots.push(normalized);
    }
    groups[groupId] = slots;
  }

  const potionInput = safeOwn(input, 'potionSlot');
  const potionSlot = potionInput === undefined || potionInput === null ? null : normalizeSlotItem(potionInput, 'potion');
  if (potionSlot && potionSlot.error) return { ok: false, reason: potionSlot.error, groupId: 'potion' };

  const cooldownInput = safeOwn(input, 'cooldownUntilMs');
  const cooldownUntilMs = { cooking: 0, elixir: 0, explore: 0, potion: 0 };
  if (cooldownInput !== undefined) {
    if (!isPlainObject(cooldownInput)) return { ok: false, reason: 'INVALID_COOLDOWN_MAP' };
    for (const key of Object.keys(cooldownUntilMs)) {
      const val = safeOwn(cooldownInput, key);
      if (val !== undefined) {
        if (!isFiniteNonNegative(val)) return { ok: false, reason: 'INVALID_COOLDOWN_VALUE', key };
        cooldownUntilMs[key] = val;
      }
    }
  }

  return {
    ok: true,
    state: {
      specId: SPEC_ID,
      moduleVersion: MODULE_VERSION,
      autoEatEnabled,
      autoPotionEnabled,
      potionThresholdPct,
      groups,
      potionSlot,
      cooldownUntilMs,
      lastConsumedEvent: null,
    },
  };
}

function cloneState(state) {
  return {
    specId: state.specId,
    moduleVersion: state.moduleVersion,
    autoEatEnabled: state.autoEatEnabled,
    autoPotionEnabled: state.autoPotionEnabled,
    potionThresholdPct: state.potionThresholdPct,
    groups: {
      cooking: state.groups.cooking.map((s) => (s ? { ...s } : null)),
      elixir: state.groups.elixir.map((s) => (s ? { ...s } : null)),
      explore: state.groups.explore.map((s) => (s ? { ...s } : null)),
    },
    potionSlot: state.potionSlot ? { ...state.potionSlot } : null,
    cooldownUntilMs: { ...state.cooldownUntilMs },
    lastConsumedEvent: state.lastConsumedEvent ? { ...state.lastConsumedEvent } : null,
  };
}

export function toggleAutoEat(state, enabled) {
  if (!isPlainObject(state) || typeof enabled !== 'boolean') {
    return { ok: false, reason: 'INVALID_TOGGLE_INPUT' };
  }
  const next = cloneState(state);
  next.autoEatEnabled = enabled;
  return { ok: true, state: next };
}

export function setPotionThreshold(state, thresholdPct) {
  if (!isPlainObject(state) || !isFinitePositive(thresholdPct) || thresholdPct > 100) {
    return { ok: false, reason: 'INVALID_POTION_THRESHOLD' };
  }
  const next = cloneState(state);
  next.potionThresholdPct = thresholdPct;
  return { ok: true, state: next };
}

/**
 * Down-arrow quickslot auto-eat step: checks one group (`cooking` | `elixir` | `explore`)
 * and consumes the first non-empty slot if auto-eat is ON and cooldown has elapsed.
 */
export function triggerQuickslotAutoEat(state, groupId, nowMs, cooldownMsOverride) {
  if (!isPlainObject(state)) return { ok: false, reason: 'INVALID_STATE' };
  if (typeof groupId !== 'string' || !Object.prototype.hasOwnProperty.call(QUICKSLOT_GROUPS, groupId)) {
    return { ok: false, reason: 'UNKNOWN_GROUP' };
  }
  if (!isFiniteNonNegative(nowMs)) return { ok: false, reason: 'INVALID_NOW_MS' };

  const cooldownMs = cooldownMsOverride === undefined ? DEFAULT_COOLDOWN_MS[groupId] : cooldownMsOverride;
  if (!isFiniteNonNegative(cooldownMs)) return { ok: false, reason: 'INVALID_COOLDOWN_MS' };

  if (!state.autoEatEnabled) {
    return { ok: true, consumed: false, reason: 'AUTO_EAT_DISABLED', state: cloneState(state) };
  }
  if (nowMs < (state.cooldownUntilMs[groupId] || 0)) {
    return { ok: true, consumed: false, reason: 'COOLDOWN_ACTIVE', retryAtMs: state.cooldownUntilMs[groupId], state: cloneState(state) };
  }

  const slots = state.groups[groupId];
  const idx = slots.findIndex((s) => s !== null && s.qty > 0);
  if (idx === -1) {
    return { ok: true, consumed: false, reason: 'EMPTY_QUANTITY', state: cloneState(state) };
  }

  const next = cloneState(state);
  const slot = next.groups[groupId][idx];
  slot.qty -= 1;
  next.cooldownUntilMs[groupId] = nowMs + cooldownMs;
  next.lastConsumedEvent = { groupId, slotIndex: idx, itemId: slot.id, atMs: nowMs, remainingQty: slot.qty };

  return {
    ok: true,
    consumed: true,
    groupId,
    slotIndex: idx,
    itemId: slot.id,
    remainingQty: slot.qty,
    durationMs: slot.durationMs,
    cooldownUntilMs: next.cooldownUntilMs[groupId],
    state: next,
  };
}

/**
 * Automatic potion intake when HP% <= threshold (default 35%).
 * Guards against empty quantity, cooldown double-drinking, invalid HP values, and disabled flag.
 */
export function evaluateAutoPotion(state, { currentHp, maxHp, nowMs, cooldownMsOverride } = {}) {
  if (!isPlainObject(state)) return { ok: false, reason: 'INVALID_STATE' };
  if (!isFiniteNonNegative(currentHp) || !isFinitePositive(maxHp) || currentHp > maxHp) {
    return { ok: false, reason: 'INVALID_HP_VALUES' };
  }
  if (!isFiniteNonNegative(nowMs)) return { ok: false, reason: 'INVALID_NOW_MS' };

  const cooldownMs = cooldownMsOverride === undefined ? DEFAULT_COOLDOWN_MS.potion : cooldownMsOverride;
  if (!isFiniteNonNegative(cooldownMs)) return { ok: false, reason: 'INVALID_COOLDOWN_MS' };

  const hpPct = (currentHp / maxHp) * 100;
  if (!state.autoPotionEnabled) {
    return { ok: true, consumed: false, reason: 'AUTO_POTION_DISABLED', hpPct, state: cloneState(state) };
  }
  if (hpPct > state.potionThresholdPct) {
    return { ok: true, consumed: false, reason: 'HP_ABOVE_THRESHOLD', hpPct, thresholdPct: state.potionThresholdPct, state: cloneState(state) };
  }
  if (nowMs < (state.cooldownUntilMs.potion || 0)) {
    return { ok: true, consumed: false, reason: 'COOLDOWN_ACTIVE', hpPct, retryAtMs: state.cooldownUntilMs.potion, state: cloneState(state) };
  }
  if (!state.potionSlot || state.potionSlot.qty <= 0) {
    return { ok: true, consumed: false, reason: 'EMPTY_QUANTITY', hpPct, state: cloneState(state) };
  }

  const next = cloneState(state);
  next.potionSlot.qty -= 1;
  next.cooldownUntilMs.potion = nowMs + cooldownMs;
  next.lastConsumedEvent = { groupId: 'potion', slotIndex: 0, itemId: next.potionSlot.id, atMs: nowMs, remainingQty: next.potionSlot.qty };

  return {
    ok: true,
    consumed: true,
    groupId: 'potion',
    itemId: next.potionSlot.id,
    healAmount: next.potionSlot.healAmount,
    remainingQty: next.potionSlot.qty,
    hpPct,
    cooldownUntilMs: next.cooldownUntilMs.potion,
    state: next,
  };
}

export function serializeQuickslotState(state) {
  if (!isPlainObject(state)) return { ok: false, reason: 'INVALID_STATE' };
  return {
    ok: true,
    payload: JSON.stringify({
      specId: SPEC_ID,
      moduleVersion: MODULE_VERSION,
      autoEatEnabled: state.autoEatEnabled,
      autoPotionEnabled: state.autoPotionEnabled,
      potionThresholdPct: state.potionThresholdPct,
      groups: state.groups,
      potionSlot: state.potionSlot,
      cooldownUntilMs: state.cooldownUntilMs,
    }),
  };
}

export function deserializeQuickslotState(payload) {
  if (typeof payload !== 'string' || payload.trim() === '') {
    return { ok: false, reason: 'EMPTY_PAYLOAD' };
  }
  let parsed;
  try {
    parsed = JSON.parse(payload);
  } catch {
    return { ok: false, reason: 'CORRUPT_JSON' };
  }
  if (!isPlainObject(parsed)) return { ok: false, reason: 'INVALID_PAYLOAD_SHAPE' };
  if (safeOwn(parsed, 'specId') !== SPEC_ID) return { ok: false, reason: 'SPEC_ID_MISMATCH' };
  return createQuickslotState(parsed);
}
