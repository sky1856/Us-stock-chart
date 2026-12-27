// ai_act1_npc_shop_inn_v1.js
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// Act 1 Village NPC 3-role pure ledger:
// - Blacksmith (enhance / repair)
// - General merchant (buy/sell potion, cooking, elixir)
// - Inn (free rest: restore HP/MP, always wake in the morning / 'day')
// Strict gold/inventory caps, duplicate txId block, bounded tx ledger,
// Proxy/getter fail-closed, serialization round-trip.
//
// Host boundary (닷 #839 · 8114745497): this module is a pure candidate
// calculator and NEVER applies anything. Every merchant/blacksmith/inn
// result (success AND failure) carries applied:false / verified:false.
// A success is only an explicit hostCasCandidate {candidateId, txId,
// expectedState, nextState}: replaying the same original state + txId
// deterministically re-derives the same candidate (ok:true again), which is
// NOT a second application -- the host must claim txId insert-if-absent in
// its persistent ledger AND compare-and-swap live state from expectedState
// to nextState; the replay then fails that host CAS/tx claim. Only the host
// step may flip applied/verified.
// innRest additionally REQUIRES a host-issued bound token context
// {alive:true, proximityToken, accountId, sceneId, distanceM, revision,
// txId} (txId must echo the argument, distanceM <=
// MAX_INN_PROXIMITY_DISTANCE_M); without it innRest fails closed, and the
// full tokenBinding is carried inside hostCasCandidate for host verification.

export const MODULE_ID = 'ai_act1_npc_shop_inn_v1';
export const MODULE_VERSION = '1.2.0';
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

// Host must issue the inn proximity token only within this distance; the
// module fail-closed rejects a bound context claiming a larger distanceM.
export const MAX_INN_PROXIMITY_DISTANCE_M = 5;

export const HOST_CAS_CONTRACT = Object.freeze({
  appliedBeforeHostCas: false,
  verifiedBeforeHostCas: false,
  claim: 'INSERT_TX_IF_ABSENT_AND_CAS_EXPECTED_STATE',
  replayOfSameOriginalStateAndTx: 'SAME_CANDIDATE_NOT_SECOND_APPLICATION',
});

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

// cyrb53-style double hash; deterministic, no RNG. Candidate identity only.
function hashCanonical(parts) {
  const text = JSON.stringify(parts);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

function cloneLedgerState(state) {
  return {
    version: state.version,
    gold: state.gold,
    hp: state.hp,
    maxHp: state.maxHp,
    mp: state.mp,
    maxMp: state.maxMp,
    timeOfDay: state.timeOfDay,
    inventory: { ...state.inventory },
    gearDurability: state.gearDurability,
    gearMaxDurability: state.gearMaxDurability,
    gearEnhanceLevel: state.gearEnhanceLevel,
    consumedTxIds: [...state.consumedTxIds],
  };
}

// Explicit CAS candidate: host applies ONLY if its persistent ledger does
// not yet contain txId (insert-if-absent) and live state still equals
// expectedState, atomically swapping to nextState.
function hostCasCandidateFor(kind, txId, expectedState, nextState, extra = {}) {
  const expected = cloneLedgerState(expectedState);
  const next = cloneLedgerState(nextState);
  return {
    candidateId: `npc-cas:v1:${hashCanonical([kind, txId, expected, next, extra.tokenBinding || null])}`,
    kind,
    txId,
    claim: HOST_CAS_CONTRACT.claim,
    expectedState: expected,
    nextState: next,
    ...extra,
    applied: false,
    verified: false,
  };
}

function casFailure(reason, state, extra = {}) {
  return deepFreeze({
    ok: false,
    reason,
    state,
    ...extra,
    applied: false,
    verified: false,
    hostCasRequired: true,
    hostCasCandidate: null,
  });
}

function casSuccess(fields, candidate) {
  return deepFreeze({
    ok: true,
    ...fields,
    stateIsCandidate: true,
    applied: false,
    verified: false,
    hostCasRequired: true,
    hostCasCandidate: candidate,
  });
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
        return casFailure('INVALID_OPTIONS_OBJECT', null);
      }
      const descs = ownDataDescriptors(options);
      if (!descs) return casFailure('ACCESSOR_PROPERTY_FORBIDDEN', null);
      const goldValue = descriptorValue(descs, 'gold');
      if (!descs.gold || !isSafeInt(goldValue)) {
        return casFailure('INVALID_GOLD', null);
      }
      if (!isSafeDataGraph(options)) {
        return casFailure('HOSTILE_OBJECT_REJECTED', null);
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
    return casFailure('HOSTILE_OBJECT_REJECTED', null);
  }
}

export function merchantTrade(state, request) {
  try {
    const v = validateState(state);
    if (!v.ok) return casFailure(v.reason, null);
    if (!isPlainObject(request)) return casFailure('INVALID_REQUEST_OBJECT', v.state);
    const descs = ownDataDescriptors(request);
    if (!descs) return casFailure('ACCESSOR_PROPERTY_FORBIDDEN', v.state);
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
      return casFailure('INVALID_ITEM_OR_TX', v.state);
    }
    if (!isSafeInt(quantity, 1, 999)) return casFailure('INVALID_QUANTITY', v.state);
    if (side !== 'buy' && side !== 'sell') {
      return casFailure('INVALID_SIDE', v.state);
    }
    if (!isSafeDataGraph(request)) {
      return casFailure('HOSTILE_OBJECT_REJECTED', v.state);
    }

    const expectedState = cloneLedgerState(v.state);
    const next = v.state;
    if (next.consumedTxIds.includes(txId)) return casFailure('DUPLICATE_TX_ID', next);
    if (txLedgerFull(next)) return casFailure('TX_LEDGER_FULL', next);

    const spec = SHOP_CATALOG[itemId];
    if (side === 'buy') {
      const cost = spec.buyGold * quantity;
      if (!isSafeInt(cost) || next.gold < cost) return casFailure('INSUFFICIENT_GOLD', next);
      // Inventory cap: 999999999 + 1 must be blocked, not stored.
      if (next.inventory[spec.id] > MAX_SAFE_INT - quantity) {
        return casFailure('INVENTORY_CAP_EXCEEDED', next);
      }
      next.gold -= cost;
      next.inventory[spec.id] += quantity;
    } else {
      if (next.inventory[spec.id] < quantity) return casFailure('INSUFFICIENT_ITEM', next);
      const revenue = spec.sellGold * quantity;
      // Gold cap: selling must not push gold past MAX_SAFE_INT.
      if (!isSafeInt(revenue) || next.gold > MAX_SAFE_INT - revenue) {
        return casFailure('GOLD_CAP_EXCEEDED', next);
      }
      next.inventory[spec.id] -= quantity;
      next.gold += revenue;
    }
    next.consumedTxIds.push(txId);
    // Candidate only (applied/verified false): replaying this same original
    // state + txId re-derives this identical candidate; the host tx-claim +
    // expectedState CAS is what prevents a second application.
    const candidate = hostCasCandidateFor('merchant_trade', txId, expectedState, next, {
      side, itemId: spec.id, quantity,
    });
    return casSuccess({ txId, side, itemId: spec.id, quantity, state: next }, candidate);
  } catch {
    return casFailure('HOSTILE_OBJECT_REJECTED', null);
  }
}

export function blacksmithService(state, request) {
  try {
    const v = validateState(state);
    if (!v.ok) return casFailure(v.reason, null);
    if (!isPlainObject(request)) return casFailure('INVALID_REQUEST_OBJECT', v.state);
    const descs = ownDataDescriptors(request);
    if (!descs) return casFailure('ACCESSOR_PROPERTY_FORBIDDEN', v.state);
    const txId = descriptorValue(descs, 'txId');
    const action = descriptorValue(descs, 'action');
    if (!isSafeString(txId)) return casFailure('INVALID_TX_ID', v.state);
    if (typeof action !== 'string') {
      return casFailure('UNKNOWN_BLACKSMITH_ACTION', v.state);
    }
    if (!isSafeDataGraph(request)) {
      return casFailure('HOSTILE_OBJECT_REJECTED', v.state);
    }

    const expectedState = cloneLedgerState(v.state);
    const next = v.state;
    if (next.consumedTxIds.includes(txId)) return casFailure('DUPLICATE_TX_ID', next);
    if (txLedgerFull(next)) return casFailure('TX_LEDGER_FULL', next);

    if (action === 'repair') {
      const missing = next.gearMaxDurability - next.gearDurability;
      if (missing <= 0) return casFailure('ALREADY_FULL_DURABILITY', next);
      const cost = missing * BLACKSMITH_RATES.repairPerMissingPointGold;
      if (!isSafeInt(cost) || next.gold < cost) return casFailure('INSUFFICIENT_GOLD', next);
      next.gold -= cost;
      next.gearDurability = next.gearMaxDurability;
      next.consumedTxIds.push(txId);
      const candidate = hostCasCandidateFor('blacksmith_service', txId, expectedState, next, {
        action: 'repair', costGold: cost,
      });
      return casSuccess({ txId, action: 'repair', costGold: cost, state: next }, candidate);
    }

    if (action === 'enhance') {
      if (next.gearEnhanceLevel >= BLACKSMITH_RATES.maxEnhanceLevel) {
        return casFailure('MAX_ENHANCE_REACHED', next);
      }
      const cost = BLACKSMITH_RATES.enhanceBaseGold + next.gearEnhanceLevel * BLACKSMITH_RATES.enhanceStepGold;
      if (next.gold < cost) return casFailure('INSUFFICIENT_GOLD', next);
      next.gold -= cost;
      next.gearEnhanceLevel += 1;
      next.consumedTxIds.push(txId);
      const candidate = hostCasCandidateFor('blacksmith_service', txId, expectedState, next, {
        action: 'enhance', costGold: cost, newEnhanceLevel: next.gearEnhanceLevel,
      });
      return casSuccess({
        txId,
        action: 'enhance',
        newEnhanceLevel: next.gearEnhanceLevel,
        costGold: cost,
        state: next,
      }, candidate);
    }

    return casFailure('UNKNOWN_BLACKSMITH_ACTION', next);
  } catch {
    return casFailure('HOSTILE_OBJECT_REJECTED', null);
  }
}

function innFailure(reason, state) {
  return casFailure(reason, state, {
    requiresAlive: true,
    requiresProximityToken: true,
    tokenBinding: null,
  });
}

function isBoundString(v) {
  return isSafeString(v) && !/[\u0000-\u001f\u007f]/.test(v);
}

const INN_HOST_CONTEXT_KEYS = new Set([
  'alive', 'proximityToken', 'accountId', 'sceneId', 'distanceM', 'revision', 'txId',
]);

// hostContext is REQUIRED and must be a host-issued bound token context:
// { alive:true, proximityToken, accountId, sceneId, distanceM, revision,
// txId } with txId echoing the argument and distanceM within
// MAX_INN_PROXIMITY_DISTANCE_M. This pure module only shape/binding-checks
// it; it cannot authenticate the token, so results always report
// verified:false / applied:false and a successful rest is returned as a
// hostCasCandidate carrying the full tokenBinding for the host to verify
// (token authenticity + alive + proximity + revision/tx claim) and
// compare-and-swap before applying anything.
export function innRest(state, txId, hostContext) {
  try {
    const v = validateState(state);
    if (!v.ok) return innFailure(v.reason, null);
    if (!isSafeString(txId)) return innFailure('INVALID_TX_ID', v.state);
    if (hostContext === undefined) return innFailure('HOST_CONTEXT_REQUIRED', v.state);
    if (!isPlainObject(hostContext)) return innFailure('INVALID_HOST_CONTEXT', v.state);
    const descs = ownDataDescriptors(hostContext);
    if (!descs) return innFailure('ACCESSOR_PROPERTY_FORBIDDEN', v.state);
    for (const key of Reflect.ownKeys(descs)) {
      if (typeof key !== 'string' || !INN_HOST_CONTEXT_KEYS.has(key)) {
        return innFailure('UNKNOWN_FIELD', v.state);
      }
    }
    if (descriptorValue(descs, 'alive') !== true) return innFailure('PLAYER_NOT_ALIVE', v.state);
    const proximityToken = descriptorValue(descs, 'proximityToken');
    if (!isBoundString(proximityToken)) {
      return innFailure('PROXIMITY_TOKEN_REQUIRED', v.state);
    }
    const accountId = descriptorValue(descs, 'accountId');
    if (!isBoundString(accountId)) return innFailure('ACCOUNT_BINDING_REQUIRED', v.state);
    const sceneId = descriptorValue(descs, 'sceneId');
    if (!isBoundString(sceneId)) return innFailure('SCENE_BINDING_REQUIRED', v.state);
    const distanceM = descriptorValue(descs, 'distanceM');
    if (typeof distanceM !== 'number' || !Number.isFinite(distanceM)
      || distanceM < 0 || distanceM > MAX_INN_PROXIMITY_DISTANCE_M) {
      return innFailure('PROXIMITY_DISTANCE_INVALID', v.state);
    }
    const revision = descriptorValue(descs, 'revision');
    if (!isSafeInt(revision, 0, MAX_SAFE_INT)) {
      return innFailure('REVISION_BINDING_REQUIRED', v.state);
    }
    if (revision >= MAX_SAFE_INT) return innFailure('REVISION_LIMIT_EXCEEDED', v.state);
    if (descriptorValue(descs, 'txId') !== txId) {
      return innFailure('TX_BINDING_MISMATCH', v.state);
    }
    if (!isSafeDataGraph(hostContext)) return innFailure('HOSTILE_OBJECT_REJECTED', v.state);

    const tokenBinding = {
      accountId,
      sceneId,
      distanceM: Object.is(distanceM, -0) ? 0 : distanceM,
      alive: true,
      revision,
      txId,
      proximityToken,
    };

    const expectedState = cloneLedgerState(v.state);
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
    const candidate = hostCasCandidateFor('inn_rest', txId, expectedState, next, {
      costGold: INN_REST_COST_GOLD,
      expected,
      next: {
        gold: next.gold,
        hp: next.hp,
        mp: next.mp,
        timeOfDay: next.timeOfDay,
        consumedTxCount: next.consumedTxIds.length,
      },
      tokenBinding,
      proximityToken,
      accountId,
      sceneId,
      distanceM: tokenBinding.distanceM,
      revision,
      expectedRevision: revision,
      nextRevision: revision + 1,
    });
    return casSuccess({
      txId,
      costGold: INN_REST_COST_GOLD,
      timeOfDay: next.timeOfDay,
      state: next,
      requiresAlive: true,
      requiresProximityToken: true,
      tokenBinding,
    }, candidate);
  } catch {
    return innFailure('HOSTILE_OBJECT_REJECTED', null);
  }
}

export function serializeVillageLedger(state) {
  try {
    const v = validateState(state);
    if (!v.ok) {
      return deepFreeze({
        ok: false, reason: v.reason, payload: null,
        applied: false, verified: false, hostCasCandidate: null,
      });
    }
    return deepFreeze({
      ok: true, payload: JSON.stringify(v.state),
      applied: false, verified: false, hostCasCandidate: null,
    });
  } catch {
    return deepFreeze({
      ok: false, reason: 'HOSTILE_OBJECT_REJECTED', payload: null,
      applied: false, verified: false, hostCasCandidate: null,
    });
  }
}

export function deserializeVillageLedger(payload) {
  try {
    if (typeof payload !== 'string' || payload.length === 0 || payload.length > 1000000) {
      return deepFreeze({
        ok: false, reason: 'INVALID_PAYLOAD', state: null,
        applied: false, verified: false, hostCasCandidate: null,
      });
    }
    let parsed;
    try {
      parsed = JSON.parse(payload);
    } catch {
      return deepFreeze({
        ok: false, reason: 'JSON_PARSE_ERROR', state: null,
        applied: false, verified: false, hostCasCandidate: null,
      });
    }
    const v = validateState(parsed);
    if (!v.ok) {
      return deepFreeze({
        ok: false, reason: v.reason, state: null,
        applied: false, verified: false, hostCasCandidate: null,
      });
    }
    // Restored state is a candidate for the host to adopt via CAS, not an
    // application performed here.
    return deepFreeze({
      ok: true, state: deepFreeze(v.state),
      applied: false, verified: false, hostCasCandidate: null,
    });
  } catch {
    return deepFreeze({
      ok: false, reason: 'HOSTILE_OBJECT_REJECTED', state: null,
      applied: false, verified: false, hostCasCandidate: null,
    });
  }
}
