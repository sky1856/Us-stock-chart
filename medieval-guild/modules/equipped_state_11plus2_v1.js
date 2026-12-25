// equipped_state_11plus2_v1 — A안 3단 가방 단일 착용 기준, 순수 로직.
// 가방 3D 착장과 인게임 3D 캐릭터 착장은 이 상태 하나를 1:1로 공유한다.
// 장비 정확히 11슬롯(등불 제외) + 하단 물약 2슬롯.
// 결정론·입력 불변·반환 동결·fail-closed { ok:false, reason }.
// 난수/시계/브라우저 전역/I/O 없음.

export const VERSION = 1;

export const LEFT_SLOTS = Object.freeze(['helm', 'cloak', 'armor', 'gloves', 'boots']);
export const RIGHT_SLOTS = Object.freeze(['weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2']);
export const EQUIPMENT_SLOTS = Object.freeze([...LEFT_SLOTS, ...RIGHT_SLOTS]);
export const POTION_SLOTS = Object.freeze(['potion_hp', 'potion_mp']);
export const ALL_SLOTS = Object.freeze([...EQUIPMENT_SLOTS, ...POTION_SLOTS]);

// 가방 화면 배치의 단일 기준. 캐릭터 착장도 같은 슬롯 집합을 쓴다.
export const BAG_LAYOUT = deepFreeze({
  left: [...LEFT_SLOTS],
  right: [...RIGHT_SLOTS],
  bottom: [...POTION_SLOTS],
  equipmentCount: 11,
  potionCount: 2,
});

export const STAT_KEYS = Object.freeze([
  'attack', 'defense', 'hp', 'mp', 'critBp', 'speed',
  'strength', 'dexterity', 'intelligence', 'vitality',
]);
export const JOBS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
export const RARITIES = Object.freeze(['common', 'fine', 'rare', 'legendary']);

const SLOT_SET = new Set(ALL_SLOTS);
const EQUIPMENT_SET = new Set(EQUIPMENT_SLOTS);
const STAT_SET = new Set(STAT_KEYS);
const JOB_SET = new Set(JOBS);
const RARITY_SET = new Set(RARITIES);
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const ITEM_KEYS = new Set(['id', 'slot', 'name', 'rarity', 'level', 'isHeirloom', 'classes', 'stats', 'amount']);

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function fail(reason, state, details) {
  const result = { ok: false, reason };
  if (details !== undefined) result.details = details;
  if (state !== undefined) result.state = state;
  return deepFreeze(result);
}

function succeed(fields) {
  return deepFreeze({ ok: true, ...fields });
}

function cloneItem(item) {
  const copy = { id: item.id, slot: item.slot };
  if (item.name !== undefined) copy.name = item.name;
  if (item.rarity !== undefined) copy.rarity = item.rarity;
  if (item.level !== undefined) copy.level = item.level;
  copy.isHeirloom = item.isHeirloom === true;
  if (item.classes !== undefined) copy.classes = [...item.classes];
  copy.stats = { ...(item.stats ?? {}) };
  if (item.amount !== undefined) copy.amount = item.amount;
  return copy;
}

// 아이템 검증. slot을 주면 그 슬롯 착용 가능 여부까지 본다.
// 반지 아이템 slot:'ring'은 ring1/ring2 양쪽 허용, 그 외는 정확히 일치.
export function validateItem(item, slot) {
  if (!isPlainObject(item)) return fail('INVALID_ITEM');
  for (const key of Object.keys(item)) {
    if (!ITEM_KEYS.has(key)) return fail('INVALID_ITEM', undefined, { unknownKey: key });
  }
  if (typeof item.id !== 'string' || !ID_PATTERN.test(item.id)) return fail('INVALID_ITEM_ID');
  if (typeof item.slot !== 'string') return fail('INVALID_ITEM_SLOT');
  if (item.slot === 'lantern') return fail('LANTERN_NOT_EQUIPMENT');
  const itemSlotOk = SLOT_SET.has(item.slot) || item.slot === 'ring';
  if (!itemSlotOk) return fail('INVALID_ITEM_SLOT', undefined, { slot: item.slot });
  if (item.name !== undefined && (typeof item.name !== 'string' || item.name.length < 1 || item.name.length > 40)) {
    return fail('INVALID_ITEM_NAME');
  }
  if (item.rarity !== undefined && !RARITY_SET.has(item.rarity)) return fail('INVALID_RARITY');
  if (item.level !== undefined && (!Number.isInteger(item.level) || item.level < 1 || item.level > 50)) {
    return fail('INVALID_ITEM_LEVEL');
  }
  if (item.isHeirloom !== undefined && typeof item.isHeirloom !== 'boolean') return fail('INVALID_HEIRLOOM_FLAG');
  if (item.classes !== undefined) {
    if (!Array.isArray(item.classes) || item.classes.length === 0) return fail('INVALID_CLASSES');
    const seen = new Set();
    for (const job of item.classes) {
      if (!JOB_SET.has(job) || seen.has(job)) return fail('INVALID_CLASSES');
      seen.add(job);
    }
  }
  if (item.stats !== undefined) {
    if (!isPlainObject(item.stats)) return fail('INVALID_STATS');
    for (const [key, value] of Object.entries(item.stats)) {
      if (!STAT_SET.has(key)) return fail('INVALID_STATS', undefined, { unknownStat: key });
      if (!Number.isInteger(value) || value < -100 || value > 10000) return fail('INVALID_STATS', undefined, { stat: key });
    }
  }
  const isPotion = POTION_SLOTS.includes(item.slot);
  if (isPotion) {
    if (!Number.isInteger(item.amount) || item.amount < 1 || item.amount > 999) return fail('INVALID_POTION_AMOUNT');
  } else if (item.amount !== undefined) {
    return fail('INVALID_AMOUNT');
  }
  if (slot !== undefined) {
    if (slot === 'lantern') return fail('LANTERN_NOT_EQUIPMENT');
    if (!SLOT_SET.has(slot)) return fail('UNKNOWN_SLOT', undefined, { slot });
    const fits = item.slot === slot || (item.slot === 'ring' && (slot === 'ring1' || slot === 'ring2'));
    if (!fits) return fail('SLOT_MISMATCH', undefined, { slot, itemSlot: item.slot });
  }
  return succeed({ item: cloneItem(item) });
}

function emptySlots() {
  const slots = {};
  for (const slot of ALL_SLOTS) slots[slot] = null;
  return slots;
}

export function createEquippedState() {
  return succeed({ state: { version: VERSION, slots: emptySlots() } });
}

export function validateState(state) {
  if (!isPlainObject(state)) return fail('INVALID_STATE');
  const keys = Object.keys(state);
  if (keys.length !== 2 || state.version !== VERSION || !isPlainObject(state.slots)) return fail('INVALID_STATE');
  const slotKeys = Object.keys(state.slots);
  if (slotKeys.length !== ALL_SLOTS.length) return fail('INVALID_STATE');
  const seenIds = new Set();
  for (const slot of ALL_SLOTS) {
    if (!Object.prototype.hasOwnProperty.call(state.slots, slot)) return fail('INVALID_STATE', undefined, { missingSlot: slot });
    const item = state.slots[slot];
    if (item === null) continue;
    const checked = validateItem(item, slot);
    if (!checked.ok) return fail('INVALID_STATE', undefined, { slot, cause: checked.reason });
    if (seenIds.has(item.id)) return fail('DUPLICATE_ITEM', undefined, { itemId: item.id });
    seenIds.add(item.id);
  }
  return succeed({});
}

function nextState(state, slot, item) {
  const slots = {};
  for (const s of ALL_SLOTS) {
    const current = s === slot ? item : state.slots[s];
    slots[s] = current === null ? null : cloneItem(current);
  }
  return { version: VERSION, slots };
}

// 착용/교체. 기존 아이템은 previous로 돌려줘 가방으로 되돌릴 수 있게 한다.
// options: { job?, level? } 주어지면 직업·레벨 제한도 검증한다.
export function equip(state, slot, item, options) {
  const stateCheck = validateState(state);
  if (!stateCheck.ok) return fail(stateCheck.reason, undefined, stateCheck.details);
  if (slot === 'lantern') return fail('LANTERN_NOT_EQUIPMENT', state);
  if (!SLOT_SET.has(slot)) return fail('UNKNOWN_SLOT', state, { slot });
  if (item === null || item === undefined) return fail('EMPTY_ITEM', state);
  const itemCheck = validateItem(item, slot);
  if (!itemCheck.ok) return fail(itemCheck.reason, state, itemCheck.details);
  if (options !== undefined) {
    if (!isPlainObject(options)) return fail('INVALID_OPTIONS', state);
    for (const key of Object.keys(options)) {
      if (key !== 'job' && key !== 'level') return fail('INVALID_OPTIONS', state, { unknownKey: key });
    }
    if (options.job !== undefined) {
      if (!JOB_SET.has(options.job)) return fail('UNKNOWN_JOB', state, { job: options.job });
      if (item.classes !== undefined && !item.classes.includes(options.job)) {
        return fail('CLASS_RESTRICTED', state, { job: options.job, classes: [...item.classes] });
      }
    }
    if (options.level !== undefined) {
      if (!Number.isInteger(options.level) || options.level < 1 || options.level > 50) return fail('INVALID_LEVEL', state);
      if (item.level !== undefined && item.level > options.level) {
        return fail('LEVEL_TOO_LOW', state, { required: item.level, level: options.level });
      }
    }
  }
  for (const s of ALL_SLOTS) {
    const current = state.slots[s];
    if (current !== null && current.id === item.id) {
      return fail(s === slot ? 'ALREADY_EQUIPPED' : 'DUPLICATE_ITEM', state, { itemId: item.id, slot: s });
    }
  }
  const previous = state.slots[slot] === null ? null : cloneItem(state.slots[slot]);
  return succeed({
    state: nextState(state, slot, cloneItem(item)),
    slot,
    equipped: cloneItem(item),
    previous,
    replaced: previous !== null,
  });
}

export function unequip(state, slot) {
  const stateCheck = validateState(state);
  if (!stateCheck.ok) return fail(stateCheck.reason, undefined, stateCheck.details);
  if (slot === 'lantern') return fail('LANTERN_NOT_EQUIPMENT', state);
  if (!SLOT_SET.has(slot)) return fail('UNKNOWN_SLOT', state, { slot });
  const current = state.slots[slot];
  if (current === null) return fail('EMPTY_SLOT', state, { slot });
  return succeed({ state: nextState(state, slot, null), slot, removed: cloneItem(current) });
}

export function getEquipped(state, slot) {
  const stateCheck = validateState(state);
  if (!stateCheck.ok) return fail(stateCheck.reason, undefined, stateCheck.details);
  if (!SLOT_SET.has(slot)) return fail('UNKNOWN_SLOT', state, { slot });
  const item = state.slots[slot];
  return succeed({ slot, item: item === null ? null : cloneItem(item), empty: item === null });
}

export function listEquipped(state) {
  const stateCheck = validateState(state);
  if (!stateCheck.ok) return fail(stateCheck.reason, undefined, stateCheck.details);
  const entries = [];
  for (const slot of ALL_SLOTS) {
    const item = state.slots[slot];
    entries.push({
      slot,
      side: LEFT_SLOTS.includes(slot) ? 'left' : RIGHT_SLOTS.includes(slot) ? 'right' : 'bottom',
      item: item === null ? null : cloneItem(item),
    });
  }
  return succeed({ entries });
}

// 장비 11슬롯 스탯만 합산. 물약은 개수만 세고 스탯에 넣지 않는다.
export function totalStats(state) {
  const stateCheck = validateState(state);
  if (!stateCheck.ok) return fail(stateCheck.reason, undefined, stateCheck.details);
  const stats = {};
  for (const key of STAT_KEYS) stats[key] = 0;
  let equippedCount = 0;
  for (const slot of EQUIPMENT_SLOTS) {
    const item = state.slots[slot];
    if (item === null) continue;
    equippedCount += 1;
    for (const [key, value] of Object.entries(item.stats ?? {})) stats[key] += value;
  }
  let potionCount = 0;
  for (const slot of POTION_SLOTS) if (state.slots[slot] !== null) potionCount += 1;
  return succeed({ stats, equippedCount, emptyEquipmentSlots: 11 - equippedCount, potionCount });
}

// 유품 보호: 판매/분해 거부 판정 (경제 처리는 호출자 몫).
export function canSell(item) {
  const checked = validateItem(item);
  if (!checked.ok) return fail(checked.reason, undefined, checked.details);
  if (item.isHeirloom === true) return fail('HEIRLOOM_PROTECTED', undefined, { itemId: item.id, action: 'sell' });
  return succeed({ itemId: item.id, action: 'sell' });
}

export function canDismantle(item) {
  const checked = validateItem(item);
  if (!checked.ok) return fail(checked.reason, undefined, checked.details);
  if (item.isHeirloom === true) return fail('HEIRLOOM_PROTECTED', undefined, { itemId: item.id, action: 'dismantle' });
  if (POTION_SLOTS.includes(item.slot)) return fail('NOT_DISMANTLABLE', undefined, { itemId: item.id });
  return succeed({ itemId: item.id, action: 'dismantle' });
}

// 착용 중 아이템을 판매/분해용으로 꺼내기. 유품이면 상태 그대로 거부.
export function releaseForSell(state, slot) {
  return release(state, slot, 'sell');
}

export function releaseForDismantle(state, slot) {
  return release(state, slot, 'dismantle');
}

function release(state, slot, action) {
  const stateCheck = validateState(state);
  if (!stateCheck.ok) return fail(stateCheck.reason, undefined, stateCheck.details);
  if (!SLOT_SET.has(slot)) return fail('UNKNOWN_SLOT', state, { slot });
  const current = state.slots[slot];
  if (current === null) return fail('EMPTY_SLOT', state, { slot });
  const guard = action === 'sell' ? canSell(current) : canDismantle(current);
  if (!guard.ok) return fail(guard.reason, state, guard.details);
  return succeed({ state: nextState(state, slot, null), slot, item: cloneItem(current), action });
}

// 가방 착장 ↔ 캐릭터 착장 1:1 대조. 두 맵의 슬롯 집합·아이템 id가 같아야 한다.
export function verifyBagCharacterMirror(bagSlots, characterSlots) {
  for (const [label, map] of [['bag', bagSlots], ['character', characterSlots]]) {
    if (!isPlainObject(map)) return fail('INVALID_MIRROR_MAP', undefined, { side: label });
    for (const key of Object.keys(map)) {
      if (key === 'lantern') return fail('LANTERN_NOT_EQUIPMENT', undefined, { side: label });
      if (!SLOT_SET.has(key)) return fail('UNKNOWN_SLOT', undefined, { side: label, slot: key });
    }
    for (const slot of ALL_SLOTS) {
      if (!Object.prototype.hasOwnProperty.call(map, slot)) {
        return fail('MIRROR_SLOT_MISSING', undefined, { side: label, slot });
      }
    }
  }
  const mismatches = [];
  for (const slot of ALL_SLOTS) {
    const bagId = bagSlots[slot] === null ? null : bagSlots[slot]?.id ?? undefined;
    const charId = characterSlots[slot] === null ? null : characterSlots[slot]?.id ?? undefined;
    if (bagId === undefined || charId === undefined) return fail('INVALID_MIRROR_ITEM', undefined, { slot });
    if (bagId !== charId) mismatches.push({ slot, bagItemId: bagId, characterItemId: charId });
  }
  if (mismatches.length > 0) return fail('MIRROR_MISMATCH', undefined, { mismatches });
  return succeed({ slotCount: ALL_SLOTS.length, equipmentCount: 11, potionCount: 2 });
}

export function isEquipmentSlot(slot) {
  return EQUIPMENT_SET.has(slot);
}

export function summarize(state) {
  const totals = totalStats(state);
  if (!totals.ok) return totals;
  let heirloomCount = 0;
  for (const slot of ALL_SLOTS) {
    const item = state.slots[slot];
    if (item !== null && item.isHeirloom === true) heirloomCount += 1;
  }
  return succeed({
    equipmentSlots: 11,
    potionSlots: 2,
    equippedCount: totals.equippedCount,
    potionCount: totals.potionCount,
    heirloomCount,
    stats: totals.stats,
  });
}
