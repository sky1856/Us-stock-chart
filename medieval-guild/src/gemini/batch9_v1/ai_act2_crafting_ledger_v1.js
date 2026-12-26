// ai_act2_crafting_ledger_v1.js
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// 4 gathering/crafting tools + 6 canal trade cargo items ledger with duplicate txId block & serialization round-trip

export const MODULE_ID = 'ai_act2_crafting_ledger_v1';
export const MODULE_VERSION = '1.0.0';
export const MAX_SAFE_AMOUNT = 999999999;

export const TOOLS = Object.freeze({
  pickaxe: Object.freeze({
    id: 'pickaxe',
    label: '곡괭이',
    category: 'mining',
    costGold: 60,
    costMaterials: Object.freeze({ wood: 2, iron_ingot: 3 }),
    maxDurability: 100,
  }),
  woodcutter_axe: Object.freeze({
    id: 'woodcutter_axe',
    label: '벌목도끼',
    category: 'logging',
    costGold: 55,
    costMaterials: Object.freeze({ wood: 2, iron_ingot: 2 }),
    maxDurability: 100,
  }),
  forge_hammer: Object.freeze({
    id: 'forge_hammer',
    label: '대장간 망치',
    category: 'smithing',
    costGold: 90,
    costMaterials: Object.freeze({ wood: 1, iron_ingot: 4 }),
    maxDurability: 120,
  }),
  fishing_rod: Object.freeze({
    id: 'fishing_rod',
    label: '낚싯대',
    category: 'fishing',
    costGold: 45,
    costMaterials: Object.freeze({ wood: 3 }),
    maxDurability: 80,
  }),
});

export const CARGO_ITEMS = Object.freeze({
  wood: Object.freeze({ id: 'wood', label: '목재', unitWeightKg: 10, baseValueGold: 12 }),
  stone: Object.freeze({ id: 'stone', label: '석재', unitWeightKg: 18, baseValueGold: 15 }),
  iron_ingot: Object.freeze({ id: 'iron_ingot', label: '철괴', unitWeightKg: 14, baseValueGold: 32 }),
  wheat_sack: Object.freeze({ id: 'wheat_sack', label: '밀 포대', unitWeightKg: 8, baseValueGold: 10 }),
  spice_crate: Object.freeze({ id: 'spice_crate', label: '향신료 상자', unitWeightKg: 6, baseValueGold: 55 }),
  barrel: Object.freeze({ id: 'barrel', label: '술통', unitWeightKg: 16, baseValueGold: 28 }),
});

const TOOL_IDS = Object.freeze(Object.keys(TOOLS));
const CARGO_IDS = Object.freeze(Object.keys(CARGO_ITEMS));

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

function isSafeInt(v, min = 0, max = MAX_SAFE_AMOUNT) {
  return typeof v === 'number' && Number.isFinite(v) && Number.isSafeInteger(v) && v >= min && v <= max;
}

function isSafeString(v, maxLen = 64) {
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

function emptyCargoMap() {
  return {
    wood: 0,
    stone: 0,
    iron_ingot: 0,
    wheat_sack: 0,
    spice_crate: 0,
    barrel: 0,
  };
}

function validateState(state) {
  if (!isPlainObject(state)) return { ok: false, reason: 'INVALID_STATE_OBJECT' };
  const verR = readOwnData(state, 'version');
  const goldR = readOwnData(state, 'gold');
  const cargoR = readOwnData(state, 'cargo');
  const toolsR = readOwnData(state, 'tools');
  const txR = readOwnData(state, 'consumedTxIds');

  if (!verR.ok || !goldR.ok || !cargoR.ok || !toolsR.ok || !txR.ok) {
    return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
  }
  if (verR.value !== MODULE_VERSION) {
    return { ok: false, reason: 'VERSION_MISMATCH' };
  }
  if (!isSafeInt(goldR.value, 0, MAX_SAFE_AMOUNT)) {
    return { ok: false, reason: 'INVALID_GOLD' };
  }
  if (!isPlainObject(cargoR.value) || !isPlainObject(toolsR.value) || !Array.isArray(txR.value)) {
    return { ok: false, reason: 'INVALID_LEDGER_FIELDS' };
  }

  const cargo = emptyCargoMap();
  for (const cid of CARGO_IDS) {
    const r = readOwnData(cargoR.value, cid);
    if (!r.ok) return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    if (!isSafeInt(r.value, 0, MAX_SAFE_AMOUNT)) {
      return { ok: false, reason: 'INVALID_CARGO_QUANTITY' };
    }
    cargo[cid] = r.value;
  }

  const tools = {};
  for (const tid of TOOL_IDS) {
    const r = readOwnData(toolsR.value, tid);
    if (!r.ok) return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    if (!isSafeInt(r.value, 0, MAX_SAFE_AMOUNT)) {
      return { ok: false, reason: 'INVALID_TOOL_COUNT' };
    }
    tools[tid] = r.value;
  }

  const consumedTxIds = [];
  const txSet = new Set();
  for (const tx of txR.value) {
    if (!isSafeString(tx, 128) || txSet.has(tx)) {
      return { ok: false, reason: 'CORRUPTED_TX_LIST' };
    }
    txSet.add(tx);
    consumedTxIds.push(tx);
  }

  return {
    ok: true,
    state: {
      version: MODULE_VERSION,
      gold: goldR.value,
      cargo,
      tools,
      consumedTxIds,
    },
  };
}

export function createCraftingLedgerState(options = {}) {
  let gold = 500;
  const cargo = emptyCargoMap();
  const tools = { pickaxe: 0, woodcutter_axe: 0, forge_hammer: 0, fishing_rod: 0 };

  if (isPlainObject(options)) {
    const gR = readOwnData(options, 'gold');
    if (gR.ok && isSafeInt(gR.value, 0, MAX_SAFE_AMOUNT)) gold = gR.value;
    const cR = readOwnData(options, 'cargo');
    if (cR.ok && isPlainObject(cR.value)) {
      for (const cid of CARGO_IDS) {
        const cr = readOwnData(cR.value, cid);
        if (cr.ok && isSafeInt(cr.value, 0, MAX_SAFE_AMOUNT)) cargo[cid] = cr.value;
      }
    }
  }

  return deepFreeze({
    version: MODULE_VERSION,
    gold,
    cargo,
    tools,
    consumedTxIds: [],
  });
}

export function recordCargoDelta(state, event) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, state: null });
  if (!isPlainObject(event)) {
    return deepFreeze({ ok: false, reason: 'INVALID_EVENT_OBJECT', state: v.state });
  }
  const txR = readOwnData(event, 'txId');
  const cargoIdR = readOwnData(event, 'cargoId');
  const qtyR = readOwnData(event, 'quantity');
  const dirR = readOwnData(event, 'direction');
  if (!txR.ok || !cargoIdR.ok || !qtyR.ok || !dirR.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', state: v.state });
  }
  if (!isSafeString(txR.value, 128) || !CARGO_IDS.includes(cargoIdR.value)) {
    return deepFreeze({ ok: false, reason: 'INVALID_CARGO_EVENT', state: v.state });
  }
  if (!isSafeInt(qtyR.value, 1, MAX_SAFE_AMOUNT)) {
    return deepFreeze({ ok: false, reason: 'INVALID_QUANTITY', state: v.state });
  }
  if (dirR.value !== 'in' && dirR.value !== 'out') {
    return deepFreeze({ ok: false, reason: 'INVALID_DIRECTION', state: v.state });
  }

  const next = v.state;
  if (next.consumedTxIds.includes(txR.value)) {
    return deepFreeze({ ok: false, reason: 'DUPLICATE_TX_ID', state: next });
  }
  if (dirR.value === 'in') {
    if (next.cargo[cargoIdR.value] + qtyR.value > MAX_SAFE_AMOUNT) {
      return deepFreeze({ ok: false, reason: 'OVERFLOW_LIMIT', state: next });
    }
    next.cargo[cargoIdR.value] += qtyR.value;
  } else {
    if (next.cargo[cargoIdR.value] < qtyR.value) {
      return deepFreeze({ ok: false, reason: 'INSUFFICIENT_CARGO', state: next });
    }
    next.cargo[cargoIdR.value] -= qtyR.value;
  }
  next.consumedTxIds.push(txR.value);
  return deepFreeze({ ok: true, txId: txR.value, cargoId: cargoIdR.value, state: next });
}

export function craftTool(state, request) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, state: null });
  if (!isPlainObject(request)) {
    return deepFreeze({ ok: false, reason: 'INVALID_REQUEST_OBJECT', state: v.state });
  }
  const txR = readOwnData(request, 'txId');
  const toolIdR = readOwnData(request, 'toolId');
  if (!txR.ok || !toolIdR.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', state: v.state });
  }
  if (!isSafeString(txR.value, 128) || !TOOL_IDS.includes(toolIdR.value)) {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_TOOL_ID', state: v.state });
  }

  const next = v.state;
  if (next.consumedTxIds.includes(txR.value)) {
    return deepFreeze({ ok: false, reason: 'DUPLICATE_TX_ID', state: next });
  }

  const recipe = TOOLS[toolIdR.value];
  if (next.gold < recipe.costGold) {
    return deepFreeze({ ok: false, reason: 'INSUFFICIENT_GOLD', state: next });
  }
  for (const [matId, needed] of Object.entries(recipe.costMaterials)) {
    if (next.cargo[matId] < needed) {
      return deepFreeze({
        ok: false,
        reason: 'INSUFFICIENT_MATERIAL',
        missingMaterial: matId,
        required: needed,
        available: next.cargo[matId],
        state: next,
      });
    }
  }

  next.gold -= recipe.costGold;
  for (const [matId, needed] of Object.entries(recipe.costMaterials)) {
    next.cargo[matId] -= needed;
  }
  next.tools[toolIdR.value] += 1;
  next.consumedTxIds.push(txR.value);

  return deepFreeze({
    ok: true,
    txId: txR.value,
    craftedToolId: toolIdR.value,
    maxDurability: recipe.maxDurability,
    state: next,
  });
}

export function serializeLedger(state) {
  const v = validateState(state);
  if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, payload: null });
  return deepFreeze({ ok: true, payload: JSON.stringify(v.state) });
}

export function deserializeLedger(payload) {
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
