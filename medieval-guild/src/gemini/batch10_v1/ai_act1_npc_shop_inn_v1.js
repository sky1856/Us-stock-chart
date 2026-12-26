// ai_act1_npc_shop_inn_v1.js
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// Act 1 Village NPC 3-role pure ledger:
// - Blacksmith (enhance / repair)
// - General merchant (buy/sell potion, cooking, elixir)
// - Inn (free rest: restore HP/MP, always wake in the morning / 'day')
// Strict gold/inventory caps, duplicate txId block, bounded tx ledger,
// Proxy/getter fail-closed, serialization round-trip.
//
// Host boundary: this module is a pure candidate calculator. In particular
// innRest never claims host verification or application: every inn result
// carries verified:false / applied:false, and a successful result carries a
// hostCasCandidate that the host must check (alive + proximity token) and
// compare-and-swap against live state before applying anything.

export const MODULE_ID = 'ai_act1_npc_shop_inn_v1';
export const MODULE_VERSION = '1.1.0';
export const MAX_SAFE_INT = 999999999;
// Bounded so the ledger cannot grow without limit and a max-length txId
// ledger still fits the deserialize payload cap (4096 * ~131 bytes < 1MB).
export const MAX_CONSUMED_TX_IDS = 4096;

export const SHOP_CATALOG = Object.freeze({
  hp_potion: Object.freeze({ id: 'hp_potion', label: '체력 물약', category: 'potion', buyGold: 25, sellGold: 12 }),
  // Main-game parity: MP potion buys for 20G (sell stays at half of buy).
  mp_potion: Object.freeze({ id: 'mp_potion', label: '마나 물약', category: 'potion', buyGold: 20, sellGold: 10 }),
  hearth_stew: Object.freeze({ id: 'hearth_stew', label: '모닥불 스튜', category: 'cooking', buyGold: 40, sellGold: 20 }),
  iron_elixir: Object.freeze({ id: 'iron_elixir', label: '강철 비약', category: 'elixir', buyGold: 65, sellGold: 32 }),
});

export const BLACKSMITH_RATES = Object.freeze({
  repairPerMissingPointGold: 2,
  enhanceBaseGold: 50,
  enhanceStepGold: 40,
  maxEnhanceLevel: 10,
});

// Main-game parity: resting at the inn is free and always wakes in the
// morning. No new price is introduced here.
export const INN_REST_COST_GOLD = 0;

function isPlainObject(v) {
  try {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
    const proto = Object.getPrototypeOf(v);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

// Own data descriptors only. Reading descriptors never invokes a getter.
// Returns null when any own property is an accessor or inspection throws
// (e.g. a hostile Proxy trap), so callers fail closed.
function ownDataDescriptors(obj) {
  try {
    const descs = Object.getOwnPropertyDescriptors(obj);
    for (const key of Reflect.ownKeys(descs)) {
      const desc = descs[key];
      if ('get' in desc || 'set' in desc) return null;
    }
    return descs;
  } catch {
    return null;
  }
}

function descriptorValue(descs, key) {
  const desc = descs[key];
  return desc ? desc.value : undefined;
}

// Fail-closed check for Proxy / getter / exotic object graphs.
// 1) Descriptor scan (never invokes getters) rejects accessors, functions,
//    symbols and non-plain objects anywhere in the graph.
// 2) structuredClone, when available, rejects Proxies (including nested
//    ones whose traps lied during the descriptor scan) without invoking
//    their get traps. It only runs after the scan proved there are no
//    getters/functions to invoke.
function isSafeDataGraph(root) {
  try {
    const seen = new WeakSet();
    const stack = [{ value: root, depth: 0 }];
    let objects = 0;
    while (stack.length > 0) {
      const { value, depth } = stack.pop();
      if (value === null) continue;
      const type = typeof value;
      if (type === 'string' || type === 'number' || type === 'boolean' ||
          type === 'undefined' || type === 'bigint') {
        continue;
      }
      if (type !== 'object') return false; // function / symbol
      if (seen.has(value)) continue;
      seen.add(value);
      objects += 1;
      if (objects > 512 || depth > 32) return false;
      if (Array.isArray(value)) {
        const proto = Object.getPrototypeOf(value);
        if (proto !== Array.prototype && proto !== null) return false;
      } else if (!isPlainObject(value)) {
        return false;
      }
      const descs = ownDataDescriptors(value);
      if (!descs) return false;
      for (const key of Reflect.ownKeys(descs)) {
        stack.push({ value: descs[key].value, depth: depth + 1 });
      }
    }
    if (typeof structuredClone === 'function') {
      structuredClone(root);
    }
    return true;
  } catch {
    return false;
  }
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
  try {
    if (!isPlainObject(state)) return { ok: false, reason: 'INVALID_STATE_OBJECT' };
    const descs = ownDataDescriptors(state);
    if (!descs) return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };

    const version = descriptorValue(descs, 'version');
    const gold = descriptorValue(descs, 'gold');
    const hp = descriptorValue(descs, 'hp');
    const maxHp = descriptorValue(descs, 'maxHp');
    const mp = descriptorValue(descs, 'mp');
    const maxMp = descriptorValue(descs, 'maxMp');
    const timeOfDay = descriptorValue(descs, 'timeOfDay');
    const inventoryValue = descriptorValue(descs, 'inventory');
    const gearDurability = descriptorValue(descs, 'gearDurability');
    const gearMaxDurability = descriptorValue(descs, 'gearMaxDurability');
    const gearEnhanceLevel = descriptorValue(descs, 'gearEnhanceLevel');
    const txValue = descriptorValue(descs, 'consumedTxIds');

    if (version !== MODULE_VERSION) return { ok: false, reason: 'VERSION_MISMATCH' };
    if (!isSafeInt(gold)) return { ok: false, reason: 'INVALID_GOLD' };
    if (!isSafeInt(maxHp, 1) || !isSafeInt(hp, 0, maxHp)) return { ok: false, reason: 'INVALID_HP' };
    if (!isSafeInt(maxMp, 0) || !isSafeInt(mp, 0, maxMp)) return { ok: false, reason: 'INVALID_MP' };
    if (timeOfDay !== 'day' && timeOfDay !== 'night') return { ok: false, reason: 'INVALID_TIME_OF_DAY' };
    if (!isSafeInt(gearMaxDurability, 1) || !isSafeInt(gearDurability, 0, gearMaxDurability)) {
      return { ok: false, reason: 'INVALID_DURABILITY' };
    }
    if (!isSafeInt(gearEnhanceLevel, 0, BLACKSMITH_RATES.maxEnhanceLevel)) {
      return { ok: false, reason: 'INVALID_ENHANCE_LEVEL' };
    }
    if (!isPlainObject(inventoryValue) || !Array.isArray(txValue)) {
      return { ok: false, reason: 'INVALID_LEDGER_FIELDS' };
    }

    const invDescs = ownDataDescriptors(inventoryValue);
    if (!invDescs) return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    const inventory = emptyInventory();
    for (const itemId of Object.keys(SHOP_CATALOG)) {
      const qty = descriptorValue(invDescs, itemId);
      if (!isSafeInt(qty)) return { ok: false, reason: 'INVALID_INVENTORY_QTY' };
      inventory[itemId] = qty;
    }

    // Read the tx array through descriptors: no iterator, no element getter.
    const txDescs = ownDataDescriptors(txValue);
    if (!txDescs) return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    const txLength = descriptorValue(txDescs, 'length');
    if (!isSafeInt(txLength, 0, MAX_CONSUMED_TX_IDS)) {
      return { ok: false, reason: 'TX_LEDGER_TOO_LARGE' };
    }
    const consumedTxIds = [];
    const txSet = new Set();
    for (let i = 0; i < txLength; i += 1) {
      const tx = descriptorValue(txDescs, String(i));
      if (!isSafeString(tx) || txSet.has(tx)) return { ok: false, reason: 'CORRUPTED_TX_LIST' };
      txSet.add(tx);
      consumedTxIds.push(tx);
    }

    if (!isSafeDataGraph(state)) return { ok: false, reason: 'HOSTILE_OBJECT_REJECTED' };

    return {
      ok: true,
      state: {
        version: MODULE_VERSION,
        gold,
        hp,
        maxHp,
        mp,
        maxMp,
        timeOfDay,
        inventory,
        gearDurability,
        gearMaxDurability,
        gearEnhanceLevel,
        consumedTxIds,
      },
    };
  } catch {
    return { ok: false, reason: 'HOSTILE_OBJECT_REJECTED' };
  }
}

function txLedgerFull(state) {
  return state.consumedTxIds.length >= MAX_CONSUMED_TX_IDS;
}

// No silent defaults: createVillageLedgerState() with no argument is the
// documented fresh start (300G). An explicitly passed options object must
// carry a valid gold value; anything else is an explicit failure result
// instead of silently falling back to 300G.
export function createVillageLedgerState(...args) {
  try {
    let gold = 300;
    if (args.length > 0) {
      const options = args[0];
      if (!isPlainObject(options)) {
        return deepFreeze({ ok: false, reason: 'INVALID_OPTIONS_OBJECT', state: null });
      }
      const descs = ownDataDescriptors(options);
      if (!descs) return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', state: null });
      const goldValue = descriptorValue(descs, 'gold');
      if (!descs.gold || !isSafeInt(goldValue)) {
        return deepFreeze({ ok: false, reason: 'INVALID_GOLD', state: null });
      }
      if (!isSafeDataGraph(options)) {
        return deepFreeze({ ok: false, reason: 'HOSTILE_OBJECT_REJECTED', state: null });
      }
      gold = goldValue;
    }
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
  } catch {
    return deepFreeze({ ok: false, reason: 'HOSTILE_OBJECT_REJECTED', state: null });
  }
}

export function merchantTrade(state, request) {
  try {
    const v = validateState(state);
    if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, state: null });
    if (!isPlainObject(request)) return deepFreeze({ ok: false, reason: 'INVALID_REQUEST_OBJECT', state: v.state });
    const descs = ownDataDescriptors(request);
    if (!descs) return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', state: v.state });
    const txId = descriptorValue(descs, 'txId');
    const itemId = descriptorValue(descs, 'itemId');
    const quantity = descriptorValue(descs, 'quantity');
    const side = descriptorValue(descs, 'side');
    // String validation first: a non-string itemId (e.g. an object with a
    // toString/Symbol.toPrimitive) is rejected by typeof before any property
    // lookup could coerce it. Short-circuiting keeps hasOwnProperty from
    // ever receiving a non-string key.
    if (!isSafeString(txId) || !isSafeString(itemId) ||
        !Object.prototype.hasOwnProperty.call(SHOP_CATALOG, itemId)) {
      return deepFreeze({ ok: false, reason: 'INVALID_ITEM_OR_TX', state: v.state });
    }
    if (!isSafeInt(quantity, 1, 999)) return deepFreeze({ ok: false, reason: 'INVALID_QUANTITY', state: v.state });
    if (side !== 'buy' && side !== 'sell') {
      return deepFreeze({ ok: false, reason: 'INVALID_SIDE', state: v.state });
    }
    if (!isSafeDataGraph(request)) {
      return deepFreeze({ ok: false, reason: 'HOSTILE_OBJECT_REJECTED', state: v.state });
    }

    const next = v.state;
    if (next.consumedTxIds.includes(txId)) return deepFreeze({ ok: false, reason: 'DUPLICATE_TX_ID', state: next });
    if (txLedgerFull(next)) return deepFreeze({ ok: false, reason: 'TX_LEDGER_FULL', state: next });

    const spec = SHOP_CATALOG[itemId];
    if (side === 'buy') {
      const cost = spec.buyGold * quantity;
      if (!isSafeInt(cost) || next.gold < cost) return deepFreeze({ ok: false, reason: 'INSUFFICIENT_GOLD', state: next });
      // Inventory cap: 999999999 + 1 must be blocked, not stored.
      if (next.inventory[spec.id] > MAX_SAFE_INT - quantity) {
        return deepFreeze({ ok: false, reason: 'INVENTORY_CAP_EXCEEDED', state: next });
      }
      next.gold -= cost;
      next.inventory[spec.id] += quantity;
    } else {
      if (next.inventory[spec.id] < quantity) return deepFreeze({ ok: false, reason: 'INSUFFICIENT_ITEM', state: next });
      const revenue = spec.sellGold * quantity;
      // Gold cap: selling must not push gold past MAX_SAFE_INT.
      if (!isSafeInt(revenue) || next.gold > MAX_SAFE_INT - revenue) {
        return deepFreeze({ ok: false, reason: 'GOLD_CAP_EXCEEDED', state: next });
      }
      next.inventory[spec.id] -= quantity;
      next.gold += revenue;
    }
    next.consumedTxIds.push(txId);
    return deepFreeze({ ok: true, txId, side, itemId: spec.id, quantity, state: next });
  } catch {
    return deepFreeze({ ok: false, reason: 'HOSTILE_OBJECT_REJECTED', state: null });
  }
}

export function blacksmithService(state, request) {
  try {
    const v = validateState(state);
    if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, state: null });
    if (!isPlainObject(request)) return deepFreeze({ ok: false, reason: 'INVALID_REQUEST_OBJECT', state: v.state });
    const descs = ownDataDescriptors(request);
    if (!descs) return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN', state: v.state });
    const txId = descriptorValue(descs, 'txId');
    const action = descriptorValue(descs, 'action');
    if (!isSafeString(txId)) return deepFreeze({ ok: false, reason: 'INVALID_TX_ID', state: v.state });
    if (typeof action !== 'string') {
      return deepFreeze({ ok: false, reason: 'UNKNOWN_BLACKSMITH_ACTION', state: v.state });
    }
    if (!isSafeDataGraph(request)) {
      return deepFreeze({ ok: false, reason: 'HOSTILE_OBJECT_REJECTED', state: v.state });
    }

    const next = v.state;
    if (next.consumedTxIds.includes(txId)) return deepFreeze({ ok: false, reason: 'DUPLICATE_TX_ID', state: next });
    if (txLedgerFull(next)) return deepFreeze({ ok: false, reason: 'TX_LEDGER_FULL', state: next });

    if (action === 'repair') {
      const missing = next.gearMaxDurability - next.gearDurability;
      if (missing <= 0) return deepFreeze({ ok: false, reason: 'ALREADY_FULL_DURABILITY', state: next });
      const cost = missing * BLACKSMITH_RATES.repairPerMissingPointGold;
      if (!isSafeInt(cost) || next.gold < cost) return deepFreeze({ ok: false, reason: 'INSUFFICIENT_GOLD', state: next });
      next.gold -= cost;
      next.gearDurability = next.gearMaxDurability;
      next.consumedTxIds.push(txId);
      return deepFreeze({ ok: true, txId, action: 'repair', costGold: cost, state: next });
    }

    if (action === 'enhance') {
      if (next.gearEnhanceLevel >= BLACKSMITH_RATES.maxEnhanceLevel) {
        return deepFreeze({ ok: false, reason: 'MAX_ENHANCE_REACHED', state: next });
      }
      const cost = BLACKSMITH_RATES.enhanceBaseGold + next.gearEnhanceLevel * BLACKSMITH_RATES.enhanceStepGold;
      if (next.gold < cost) return deepFreeze({ ok: false, reason: 'INSUFFICIENT_GOLD', state: next });
      next.gold -= cost;
      next.gearEnhanceLevel += 1;
      next.consumedTxIds.push(txId);
      return deepFreeze({
        ok: true,
        txId,
        action: 'enhance',
        newEnhanceLevel: next.gearEnhanceLevel,
        costGold: cost,
        state: next,
      });
    }

    return deepFreeze({ ok: false, reason: 'UNKNOWN_BLACKSMITH_ACTION', state: next });
  } catch {
    return deepFreeze({ ok: false, reason: 'HOSTILE_OBJECT_REJECTED', state: null });
  }
}

function innFailure(reason, state) {
  return deepFreeze({
    ok: false,
    reason,
    state,
    verified: false,
    applied: false,
    requiresAlive: true,
    requiresProximityToken: true,
    hostCasCandidate: null,
  });
}

// Optional hostContext ({ alive, proximityToken }) is only shape-checked
// here; this pure module cannot authenticate a proximity token or apply a
// CAS, so results always report verified:false / applied:false and a
// successful rest is returned as a hostCasCandidate for the host to verify
// (alive + proximity token) and compare-and-swap before applying.
export function innRest(state, txId, hostContext) {
  try {
    const v = validateState(state);
    if (!v.ok) return innFailure(v.reason, null);
    if (!isSafeString(txId)) return innFailure('INVALID_TX_ID', v.state);

    if (hostContext !== undefined) {
      if (!isPlainObject(hostContext)) return innFailure('INVALID_HOST_CONTEXT', v.state);
      const descs = ownDataDescriptors(hostContext);
      if (!descs) return innFailure('ACCESSOR_PROPERTY_FORBIDDEN', v.state);
      if (descriptorValue(descs, 'alive') !== true) return innFailure('PLAYER_NOT_ALIVE', v.state);
      if (!isSafeString(descriptorValue(descs, 'proximityToken'))) {
        return innFailure('PROXIMITY_TOKEN_REQUIRED', v.state);
      }
      if (!isSafeDataGraph(hostContext)) return innFailure('HOSTILE_OBJECT_REJECTED', v.state);
    }

    const next = v.state;
    // A dead player (HP 0) cannot rest at the inn.
    if (next.hp <= 0) return innFailure('PLAYER_NOT_ALIVE', next);
    if (next.consumedTxIds.includes(txId)) return innFailure('DUPLICATE_TX_ID', next);
    if (txLedgerFull(next)) return innFailure('TX_LEDGER_FULL', next);

    const expected = {
      gold: next.gold,
      hp: next.hp,
      mp: next.mp,
      timeOfDay: next.timeOfDay,
      consumedTxCount: next.consumedTxIds.length,
    };
    // Free rest, always wake in the morning.
    next.gold -= INN_REST_COST_GOLD;
    next.hp = next.maxHp;
    next.mp = next.maxMp;
    next.timeOfDay = 'day';
    next.consumedTxIds.push(txId);
    return deepFreeze({
      ok: true,
      txId,
      costGold: INN_REST_COST_GOLD,
      timeOfDay: next.timeOfDay,
      state: next,
      verified: false,
      applied: false,
      requiresAlive: true,
      requiresProximityToken: true,
      hostCasCandidate: {
        kind: 'inn_rest',
        txId,
        costGold: INN_REST_COST_GOLD,
        expected,
        next: {
          gold: next.gold,
          hp: next.hp,
          mp: next.mp,
          timeOfDay: next.timeOfDay,
          consumedTxCount: next.consumedTxIds.length,
        },
        verified: false,
        applied: false,
      },
    });
  } catch {
    return innFailure('HOSTILE_OBJECT_REJECTED', null);
  }
}

export function serializeVillageLedger(state) {
  try {
    const v = validateState(state);
    if (!v.ok) return deepFreeze({ ok: false, reason: v.reason, payload: null });
    return deepFreeze({ ok: true, payload: JSON.stringify(v.state) });
  } catch {
    return deepFreeze({ ok: false, reason: 'HOSTILE_OBJECT_REJECTED', payload: null });
  }
}

export function deserializeVillageLedger(payload) {
  try {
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
    return deepFreeze({ ok: true, state: deepFreeze(v.state) });
  } catch {
    return deepFreeze({ ok: false, reason: 'HOSTILE_OBJECT_REJECTED', state: null });
  }
}
