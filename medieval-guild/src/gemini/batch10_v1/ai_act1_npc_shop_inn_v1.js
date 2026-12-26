// ai_act1_npc_shop_inn_v1.js
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// Act 1 Village NPC 3-role pure ledger:
// - Blacksmith (enhance / repair)
// - General merchant (buy/sell potion, cooking, elixir)
// - Inn (rest: restore HP/MP & toggle day/night)
// Strict gold check, duplicate txId block, serialization round-trip

export const MODULE_ID = 'ai_act1_npc_shop_inn_v1';
export const MODULE_VERSION = '1.0.0';
export const MAX_SAFE_INT = 999999999;

export const SHOP_CATALOG = Object.freeze({
  hp_potion: Object.freeze({ id: 'hp_potion', label: '체력 물약', category: 'potion', buyGold: 25, sellGold: 12 }),
  mp_potion: Object.freeze({ id: 'mp_potion', label: '마나 물약', category: 'potion', buyGold: 30, sellGold: 15 }),
  hearth_stew: Object.freeze({ id: 'hearth_stew', label: '모닥불 스튜', category: 'cooking', buyGold: 40, sellGold: 20 }),
  iron_elixir: Object.freeze({ id: 'iron_elixir', label: '강철 비약', category: 'elixir', buyGold: 65, sellGold: 32 }),
});

export const BLACKSMITH_RATES = Object.freeze({
  repairPerMissingPointGold: 2,
  enhanceBaseGold: 50,
  enhanceStepGold: 40,
  maxEnhanceLevel: 10,
});

export const INN_REST_COST_GOLD = 35;

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function readOwnData(obj, key) {
  if (!isPlainObject(obj)) return { ok: false, exists: false, value: undefined };
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (!desc) return { ok: true, exists: false, value: undefined };
  if ('get' in desc || 'set' in desc) return { ok: false, exists: true, value: undefined };
  return { ok: true, exists: true, value: desc.value };
}

function isSafeInt(v, min = 0, max = MAX_SAFE_INT) {
  return typeof v === 'number' && Number.isFinite(v) && Number.isSafeInteger(v) && v >= min && v <= max;
}

function isSafeString(v, maxLen = 128) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen;
}

function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Object.isFrozen(obj)) return obj;
  for (const key of Object.keys(obj)) {
    deepFreeze(obj[key]);
  }
  return Object.freeze(obj);
}

function emptyInventory() {
  return { hp_potion: 0, mp_potion: 0, hearth_stew: 0, iron_elixir: 0 };
}

function validateState(state) {
  if (!isPlainObject(state)) return { ok: false, reason: 'INVALID_STATE_OBJECT' };
  const verR = readOwnData(state, 'version');
  const goldR = readOwnData(state, 'gold');
  const hpR = readOwnData(state, 'hp');
  const maxHpR = readOwnData(state, 'maxHp');
  const mpR = readOwnData(state, 'mp');
  const maxMpR = readOwnData(state, 'maxMp');
  const todR = readOwnData(state, 'timeOfDay');
  const invR = readOwnData(state, 'inventory');
  const durR = readOwnData(state, 'gearDurability');
  const maxDurR = readOwnData(state, 'gearMaxDurability');
  const enhR = readOwnData(state, 'gearEnhanceLevel');
  const txR = readOwnData(state, 'consumedTxIds');

  if (!verR.ok || !goldR.ok || !hpR.ok || !maxHpR.ok || !mpR.ok || !maxMpR.ok || !todR.ok || !invR.ok || !durR.ok || !maxDurR.ok || !enhR.ok || !txR.ok) {
    return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
  }
  if (verR.value !== MODULE_VERSION) return { ok: false, reason: 'VERSION_MISMATCH' };
  if (!isSafeInt(goldR.value)) return { ok: false, reason: 'INVALID_GOLD' };
  if (!isSafeInt(maxHpR.value, 1) || !isSafeInt(hpR.value, 0, maxHpR.value)) return { ok: false, reason: 'INVALID_HP' };
  if (!isSafeInt(maxMpR.value, 0) || !isSafeInt(mpR.value, 0, maxMpR.value)) return { ok: false, reason: 'INVALID_MP' };
  if (todR.value !== 'day' && todR.value !== 'night') return { ok: false, reason: 'INVALID_TIME_OF_DAY' };
  if (!isSafeInt(maxDurR.value, 1) || !isSafeInt(durR.value, 0, maxDurR.value)) return { ok: false, reason: 'INVALID_DURABILITY' };
  if (!isSafeInt(enhR.value, 0, BLACKSMITH_RATES.maxEnhanceLevel)) return { ok: false, reason: 'INVALID_ENHANCE_LEVEL' };
  if (!isPlainObject(invR.value) || !Array.isArray(txR.value)) return { ok: false, reason: 'INVALID_LEDGER_FIELDS' };

  const inv = emptyInventory();
  for (const itemId of Object.keys(SHOP_CATALOG)) {
    const r = readOwnData(invR.value, itemId);
    if (!r.ok) return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    if (!isSafeInt(r.value)) return { ok: false, reason: 'INVALID_INVENTORY_QTY' };
    inv[itemId] = r.value;
  }

  const consumedTxIds = [];
  const txSet = new Set();
  for (const tx of txR.value) {
    if (!isSafeString(tx) || txSet.has(tx)) return { ok: false, reason: 'CORRUPTED_TX_LIST' };
    txSet.add(tx);
    consumedTxIds.push(tx);
  }

  return {
    ok: true,
    state: {
      version: MODULE_VERSION,
      gold: goldR.value,
      hp: hpR.value,
      maxHp: maxHpR.value,
      mp: mpR.value,
      maxMp: maxMpR.value,
      timeOfDay: todR.value,
      inventory: inv,
      gearDurability: durR.value,
      gearMaxDurability: maxDurR.value,
      gearEnhanceLevel: enhR.value,
      consumedTxIds,
    },
  };
}

export function createVillageLedgerState(options = {}) {
  const goldR = isPlainObject(options) ? readOwnData(options, 'gold') : { ok: false };
  const gold = goldR.ok && isSafeInt(goldR.value) ? goldR.value : 300;
  return deepFreeze({
    version: MODULE_VERSION,
    gold,
    hp: 100,
    maxHp: 100,
    mp: 60,
    maxMp: 60,
    timeOfDay: 'day',
    inventory: emptyInventory(),
    gearDurability: 70,
    gearMaxDurability: 100,
    gearEnhanceLevel: 0,
    consumedTxIds: [],
  });
}

export function merchantTrade(state, request) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, state: null });
  if (!isPlainObject(request)) return deepFreeze({ ok: false, reason: 'INVALID_REQUEST_OBJECT', state: v.state });
  const txR = readOwnData(request, 'txId');
  const itemR = readOwnData(request, 'itemId');
  const qtyR = readOwnData(request, 'quantity');
  const sideR = readOwnData(request, 'side');
  if (!txR.ok || !itemR.ok || !qtyR.ok || !sideR.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', state: v.state });
  }
  if (!isSafeString(txR.value) || !Object.prototype.hasOwnProperty.call(SHOP_CATALOG, itemR.value)) {
    return deepFreeze({ ok: false, reason: 'INVALID_ITEM_OR_TX', state: v.state });
  }
  if (!isSafeInt(qtyR.value, 1, 999)) return deepFreeze({ ok: false, reason: 'INVALID_QUANTITY', state: v.state });
  if (sideR.value !== 'buy' && sideR.value !== 'sell') {
    return deepFreeze({ ok: false, reason: 'INVALID_SIDE', state: v.state });
  }

  const next = v.state;
  if (next.consumedTxIds.includes(txR.value)) return deepFreeze({ ok: false, reason: 'DUPLICATE_TX_ID', state: next });

  const spec = SHOP_CATALOG[itemR.value];
  if (sideR.value === 'buy') {
    const cost = spec.buyGold * qtyR.value;
    if (!isSafeInt(cost) || next.gold < cost) return deepFreeze({ ok: false, reason: 'INSUFFICIENT_GOLD', state: next });
    next.gold -= cost;
    next.inventory[spec.id] += qtyR.value;
  } else {
    if (next.inventory[spec.id] < qtyR.value) return deepFreeze({ ok: false, reason: 'INSUFFICIENT_ITEM', state: next });
    const revenue = spec.sellGold * qtyR.value;
    next.inventory[spec.id] -= qtyR.value;
    next.gold += revenue;
  }
  next.consumedTxIds.push(txR.value);
  return deepFreeze({ ok: true, txId: txR.value, side: sideR.value, itemId: spec.id, quantity: qtyR.value, state: next });
}

export function blacksmithService(state, request) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, state: null });
  if (!isPlainObject(request)) return deepFreeze({ ok: false, reason: 'INVALID_REQUEST_OBJECT', state: v.state });
  const txR = readOwnData(request, 'txId');
  const actR = readOwnData(request, 'action');
  if (!txR.ok || !actR.ok) return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', state: v.state });
  if (!isSafeString(txR.value)) return deepFreeze({ ok: false, reason: 'INVALID_TX_ID', state: v.state });

  const next = v.state;
  if (next.consumedTxIds.includes(txR.value)) return deepFreeze({ ok: false, reason: 'DUPLICATE_TX_ID', state: next });

  if (actR.value === 'repair') {
    const missing = next.gearMaxDurability - next.gearDurability;
    if (missing <= 0) return deepFreeze({ ok: false, reason: 'ALREADY_FULL_DURABILITY', state: next });
    const cost = missing * BLACKSMITH_RATES.repairPerMissingPointGold;
    if (next.gold < cost) return deepFreeze({ ok: false, reason: 'INSUFFICIENT_GOLD', state: next });
    next.gold -= cost;
    next.gearDurability = next.gearMaxDurability;
    next.consumedTxIds.push(txR.value);
    return deepFreeze({ ok: true, txId: txR.value, action: 'repair', costGold: cost, state: next });
  }

  if (actR.value === 'enhance') {
    if (next.gearEnhanceLevel >= BLACKSMITH_RATES.maxEnhanceLevel) {
      return deepFreeze({ ok: false, reason: 'MAX_ENHANCE_REACHED', state: next });
    }
    const cost = BLACKSMITH_RATES.enhanceBaseGold + next.gearEnhanceLevel * BLACKSMITH_RATES.enhanceStepGold;
    if (next.gold < cost) return deepFreeze({ ok: false, reason: 'INSUFFICIENT_GOLD', state: next });
    next.gold -= cost;
    next.gearEnhanceLevel += 1;
    next.consumedTxIds.push(txR.value);
    return deepFreeze({
      ok: true,
      txId: txR.value,
      action: 'enhance',
      newEnhanceLevel: next.gearEnhanceLevel,
      costGold: cost,
      state: next,
    });
  }

  return deepFreeze({ ok: false, reason: 'UNKNOWN_BLACKSMITH_ACTION', state: next });
}

export function innRest(state, txId) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, state: null });
  if (!isSafeString(txId)) return deepFreeze({ ok: false, reason: 'INVALID_TX_ID', state: v.state });
  const next = v.state;
  if (next.consumedTxIds.includes(txId)) return deepFreeze({ ok: false, reason: 'DUPLICATE_TX_ID', state: next });
  if (next.gold < INN_REST_COST_GOLD) return deepFreeze({ ok: false, reason: 'INSUFFICIENT_GOLD', state: next });

  next.gold -= INN_REST_COST_GOLD;
  next.hp = next.maxHp;
  next.mp = next.maxMp;
  next.timeOfDay = next.timeOfDay === 'day' ? 'night' : 'day';
  next.consumedTxIds.push(txId);
  return deepFreeze({
    ok: true,
    txId,
    costGold: INN_REST_COST_GOLD,
    timeOfDay: next.timeOfDay,
    state: next,
  });
}

export function serializeVillageLedger(state) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, payload: null });
  return deepFreeze({ ok: true, payload: JSON.stringify(v.state) });
}

export function deserializeVillageLedger(payload) {
  if (typeof payload !== 'string' || payload.length === 0 || payload.length > 1000000) {
    return deepFreeze({ ok: false, reason: 'INVALID_PAYLOAD', state: null });
  }
  let parsed;
  try {
    parsed = JSON.parse(payload);
  } catch {
    return deepFreeze({ ok: false, reason: 'JSON_PARSE_ERROR', state: null });
  }
  const v = validateState(parsed);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, state: null });
  return deepFreeze({ ok: true, state: v.state });
}
