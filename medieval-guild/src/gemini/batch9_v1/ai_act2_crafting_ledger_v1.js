// ai_act2_crafting_ledger_v1.js  v1.1.0
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// 4 gathering/crafting tools + 6 canal trade cargo items ledger.
//
// CANDIDATE-ONLY BOUNDARY (v1.1.0, DOT HOLD fix):
//   This module is a pure function over a caller-supplied snapshot. It does
//   NOT own an account, a revision counter, or durable storage, so it can
//   never prove that a transaction was applied exactly once. Replaying the
//   same event against the same initial snapshot will produce the same
//   candidate again. Every successful mutation result is therefore marked
//   candidate:true, verified:false, applied:false. The host MUST apply a
//   candidate exactly once via its own account/revision/tx/payload-digest
//   ledger compare-and-swap plus a persistent readback before granting any
//   real currency, cargo, or tool. Without a bound hostContext
//   (accountId + revision + txId + payloadDigest) no result from this
//   module may be treated as applied, and even with one, applied stays
//   false here because the CAS/readback happens in the host, not here.
//   Inbound cargo is likewise untrusted: a sourceReceiptId may be attached
//   for the host to verify, but receiptVerified is always false here.
//
// MATERIAL ID BOUNDARY (v1.1.0):
//   This module's cargo ids (wood/stone/iron_ingot/wheat_sack/spice_crate/
//   barrel) have ZERO overlap with the main game's MATERIALS ids
//   (rustIron/roughLeather/steelIngot/blueCrystal/starlightOre/
//   officerToken/eternalEmber/relicShard). They are a SEPARATE cargo
//   inventory. No cargo id is silently identical to a main material id;
//   see CARGO_TO_MAIN_MATERIAL_MAP for the explicit boundary table. The
//   single presumed correspondence (iron_ingot -> steelIngot) is marked
//   presumed/unconfirmed and must not be treated as an identity mapping
//   until the host confirms it.

export const MODULE_ID = 'ai_act2_crafting_ledger_v1';
export const MODULE_VERSION = '1.1.0';
export const MAX_SAFE_AMOUNT = 999999999;
export const MAX_TX_IDS = 100000;

export const MODULE_META = Object.freeze({
  moduleId: MODULE_ID,
  version: MODULE_VERSION,
  candidateOnly: true,
  verified: false,
  applied: false,
  hostCasRequired: true,
  persistenceReadbackRequired: true,
});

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

// Main-game material ids, listed only to document the boundary. This module
// never reads or writes main-game material inventory.
export const MAIN_MATERIAL_IDS = Object.freeze([
  'rustIron',
  'roughLeather',
  'steelIngot',
  'blueCrystal',
  'starlightOre',
  'officerToken',
  'eternalEmber',
  'relicShard',
]);

// Explicit boundary table: every cargo id is unmapped / separate inventory.
// presumedMainMaterialId is a guess for host review only (confirmed:false);
// it is NOT an identity mapping and grants no conversion.
export const CARGO_TO_MAIN_MATERIAL_MAP = Object.freeze({
  wood: Object.freeze({ cargoId: 'wood', mainMaterialId: null, presumedMainMaterialId: null, confirmed: false, status: 'unmapped_separate_cargo_inventory' }),
  stone: Object.freeze({ cargoId: 'stone', mainMaterialId: null, presumedMainMaterialId: null, confirmed: false, status: 'unmapped_separate_cargo_inventory' }),
  iron_ingot: Object.freeze({ cargoId: 'iron_ingot', mainMaterialId: null, presumedMainMaterialId: 'steelIngot', confirmed: false, status: 'presumed_unconfirmed_separate_cargo_inventory' }),
  wheat_sack: Object.freeze({ cargoId: 'wheat_sack', mainMaterialId: null, presumedMainMaterialId: null, confirmed: false, status: 'unmapped_separate_cargo_inventory' }),
  spice_crate: Object.freeze({ cargoId: 'spice_crate', mainMaterialId: null, presumedMainMaterialId: null, confirmed: false, status: 'unmapped_separate_cargo_inventory' }),
  barrel: Object.freeze({ cargoId: 'barrel', mainMaterialId: null, presumedMainMaterialId: null, confirmed: false, status: 'unmapped_separate_cargo_inventory' }),
});

const TOOL_IDS = Object.freeze(Object.keys(TOOLS));
const CARGO_IDS = Object.freeze(Object.keys(CARGO_ITEMS));
const STATE_KEYS = Object.freeze(['version', 'gold', 'cargo', 'tools', 'consumedTxIds']);

function isPlainObject(v) {
  try {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
    const proto = Object.getPrototypeOf(v);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

// Read an own data property via its descriptor. Accessors are rejected
// without ever invoking a getter/setter. Proxy traps that throw fail closed.
function readOwnData(obj, key) {
  try {
    if (!isPlainObject(obj)) return { ok: false, exists: false, value: undefined };
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    if (!desc) return { ok: true, exists: false, value: undefined };
    if ('get' in desc || 'set' in desc) return { ok: false, exists: true, value: undefined };
    return { ok: true, exists: true, value: desc.value };
  } catch {
    return { ok: false, exists: false, value: undefined };
  }
}

// Own-key audit: returns null on any proxy/descriptor failure, otherwise
// { names } and whether every own property is a data property.
function ownKeyAudit(obj) {
  try {
    const names = Object.getOwnPropertyNames(obj);
    const symbols = Object.getOwnPropertySymbols(obj);
    if (symbols.length !== 0) return null;
    for (const name of names) {
      const desc = Object.getOwnPropertyDescriptor(obj, name);
      if (!desc || 'get' in desc || 'set' in desc) return null;
    }
    return names;
  } catch {
    return null;
  }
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
  return { wood: 0, stone: 0, iron_ingot: 0, wheat_sack: 0, spice_crate: 0, barrel: 0 };
}

function emptyToolMap() {
  return { pickaxe: 0, woodcutter_axe: 0, forge_hammer: 0, fishing_rod: 0 };
}

function meta() {
  return {
    moduleId: MODULE_ID,
    version: MODULE_VERSION,
    candidateOnly: true,
    verified: false,
    applied: false,
    hostCasRequired: true,
    persistenceReadbackRequired: true,
  };
}

function failResult(reason, state, extra) {
  return deepFreeze(Object.assign({
    ok: false,
    reason,
    candidate: false,
    verified: false,
    applied: false,
    state: state === undefined ? null : state,
    meta: meta(),
  }, extra || {}));
}

// Snapshot an array strictly through own data descriptors: index getters
// are never invoked (an accessor descriptor fails closed), holes fail,
// an own custom iterator (or any own symbol key / extra own key) fails,
// and any Proxy trap exception fails closed.
function snapshotTxIdArray(arr) {
  try {
    if (!Array.isArray(arr)) return { ok: false };
    if (Object.getOwnPropertySymbols(arr).length !== 0) return { ok: false };
    const lenDesc = Object.getOwnPropertyDescriptor(arr, 'length');
    if (!lenDesc || 'get' in lenDesc || 'set' in lenDesc) return { ok: false };
    const len = lenDesc.value;
    if (!isSafeInt(len, 0, MAX_TX_IDS)) return { ok: false };
    const names = Object.getOwnPropertyNames(arr);
    // Exactly 'length' plus one own key per index: no holes, no extras.
    if (names.length !== len + 1) return { ok: false };
    const out = [];
    const seen = new Set();
    for (let i = 0; i < len; i += 1) {
      const desc = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!desc || 'get' in desc || 'set' in desc) return { ok: false };
      const tx = desc.value;
      if (!isSafeString(tx, 128) || seen.has(tx)) return { ok: false };
      seen.add(tx);
      out.push(tx);
    }
    return { ok: true, txIds: out };
  } catch {
    return { ok: false };
  }
}

function validateCountMap(value, ids, invalidReason) {
  if (!isPlainObject(value)) return { ok: false, reason: invalidReason };
  const names = ownKeyAudit(value);
  if (!names) return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
  for (const name of names) {
    if (!ids.includes(name)) return { ok: false, reason: invalidReason };
  }
  const out = {};
  for (const id of ids) {
    const r = readOwnData(value, id);
    if (!r.ok) return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    if (!r.exists || !isSafeInt(r.value, 0, MAX_SAFE_AMOUNT)) {
      return { ok: false, reason: invalidReason };
    }
    out[id] = r.value;
  }
  return { ok: true, map: out };
}

function validateState(state) {
  try {
    if (!isPlainObject(state)) return { ok: false, reason: 'INVALID_STATE_OBJECT' };
    const names = ownKeyAudit(state);
    if (!names) return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    if (names.length !== STATE_KEYS.length || !STATE_KEYS.every((k) => names.includes(k))) {
      return { ok: false, reason: 'INVALID_LEDGER_FIELDS' };
    }
    const verR = readOwnData(state, 'version');
    const goldR = readOwnData(state, 'gold');
    const cargoR = readOwnData(state, 'cargo');
    const toolsR = readOwnData(state, 'tools');
    const txR = readOwnData(state, 'consumedTxIds');
    if (!verR.ok || !goldR.ok || !cargoR.ok || !toolsR.ok || !txR.ok) {
      return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    }
    if (verR.value !== MODULE_VERSION) return { ok: false, reason: 'VERSION_MISMATCH' };
    if (!isSafeInt(goldR.value, 0, MAX_SAFE_AMOUNT)) return { ok: false, reason: 'INVALID_GOLD' };

    const cargoV = validateCountMap(cargoR.value, CARGO_IDS, 'INVALID_CARGO_QUANTITY');
    if (!cargoV.ok) return cargoV;
    const toolsV = validateCountMap(toolsR.value, TOOL_IDS, 'INVALID_TOOL_COUNT');
    if (!toolsV.ok) return toolsV;

    const txSnap = snapshotTxIdArray(txR.value);
    if (!txSnap.ok) return { ok: false, reason: 'CORRUPTED_TX_LIST' };

    return {
      ok: true,
      state: {
        version: MODULE_VERSION,
        gold: goldR.value,
        cargo: cargoV.map,
        tools: toolsV.map,
        consumedTxIds: txSnap.txIds,
      },
    };
  } catch {
    return { ok: false, reason: 'INVALID_STATE_OBJECT' };
  }
}

// Deterministic FNV-1a 64-bit digest of the canonical candidate payload.
// The host binds accountId + revision + txId + this digest in its CAS.
function digestCanonical(parts) {
  const text = JSON.stringify(parts);
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= BigInt(text.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

export function computeCraftingCandidateDigest(operation) {
  try {
    if (!isPlainObject(operation)) return null;
    const kindR = readOwnData(operation, 'kind');
    const txR = readOwnData(operation, 'txId');
    if (!kindR.ok || !txR.ok || !isSafeString(txR.value, 128)) return null;
    if (kindR.value === 'recordCargoDelta') {
      const cargoIdR = readOwnData(operation, 'cargoId');
      const qtyR = readOwnData(operation, 'quantity');
      const dirR = readOwnData(operation, 'direction');
      const receiptR = readOwnData(operation, 'sourceReceiptId');
      if (!cargoIdR.ok || !qtyR.ok || !dirR.ok || !receiptR.ok) return null;
      if (!CARGO_IDS.includes(cargoIdR.value)) return null;
      if (!isSafeInt(qtyR.value, 1, MAX_SAFE_AMOUNT)) return null;
      if (dirR.value !== 'in' && dirR.value !== 'out') return null;
      const receipt = receiptR.exists ? receiptR.value : null;
      if (receipt !== null && !isSafeString(receipt, 128)) return null;
      return digestCanonical(['recordCargoDelta', txR.value, cargoIdR.value, qtyR.value, dirR.value, receipt]);
    }
    if (kindR.value === 'craftTool') {
      const toolIdR = readOwnData(operation, 'toolId');
      if (!toolIdR.ok || !TOOL_IDS.includes(toolIdR.value)) return null;
      return digestCanonical(['craftTool', txR.value, toolIdR.value]);
    }
    return null;
  } catch {
    return null;
  }
}

// Optional host binding. Validates shape only; the module cannot verify
// the account/revision against durable storage, so applied stays false.
function validateHostContext(raw, txId, payloadDigest) {
  if (raw === undefined) return { ok: true, hostContext: null };
  if (!isPlainObject(raw)) return { ok: false, reason: 'INVALID_HOST_CONTEXT' };
  const names = ownKeyAudit(raw);
  if (!names) return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
  const allowed = ['accountId', 'revision', 'txId', 'payloadDigest'];
  for (const name of names) {
    if (!allowed.includes(name)) return { ok: false, reason: 'INVALID_HOST_CONTEXT' };
  }
  const accountR = readOwnData(raw, 'accountId');
  const revisionR = readOwnData(raw, 'revision');
  const txR = readOwnData(raw, 'txId');
  const digestR = readOwnData(raw, 'payloadDigest');
  if (!accountR.ok || !revisionR.ok || !txR.ok || !digestR.ok) {
    return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
  }
  if (!isSafeString(accountR.value, 128)) return { ok: false, reason: 'INVALID_HOST_CONTEXT' };
  if (!isSafeInt(revisionR.value, 0, MAX_SAFE_AMOUNT)) return { ok: false, reason: 'INVALID_HOST_CONTEXT' };
  if (txR.exists && txR.value !== txId) return { ok: false, reason: 'HOST_CONTEXT_TX_MISMATCH' };
  if (digestR.exists && digestR.value !== payloadDigest) {
    return { ok: false, reason: 'HOST_CONTEXT_DIGEST_MISMATCH' };
  }
  return {
    ok: true,
    hostContext: {
      accountId: accountR.value,
      revision: revisionR.value,
      txId,
      payloadDigest,
      bound: true,
    },
  };
}

function candidateResult(next, extra) {
  // Success condition: the resulting state must itself validate and be
  // serializable (every gold/cargo/tool count within the safe cap).
  const check = validateState(next);
  if (!check.ok) return null;
  return deepFreeze(Object.assign({
    ok: true,
    candidate: true,
    verified: false,
    applied: false,
    hostBindingRequired: true,
    hostCasRequired: true,
    persistenceReadbackRequired: true,
    state: check.state,
    candidateState: check.state,
    meta: meta(),
  }, extra));
}

// createCraftingLedgerState(options): options is REQUIRED and explicit.
// No silent defaults: a missing/non-plain options object, a missing gold
// or cargo field, any invalid/out-of-range value, unknown key/id, version
// mismatch, or accessor returns { ok:false, reason, state:null } instead
// of quietly substituting a default state. cargo/tools are sparse maps:
// omitted ids are explicitly 0, present ids must be valid.
export function createCraftingLedgerState(options) {
  try {
    if (!isPlainObject(options)) return failResult('INVALID_OPTIONS', null);
    const names = ownKeyAudit(options);
    if (!names) return failResult('ACCESSOR_PROPERTY_FORBIDDEN', null);
    const allowed = ['version', 'gold', 'cargo', 'tools', 'consumedTxIds'];
    for (const name of names) {
      if (!allowed.includes(name)) return failResult('INVALID_OPTIONS', null);
    }
    const verR = readOwnData(options, 'version');
    if (!verR.ok) return failResult('ACCESSOR_PROPERTY_FORBIDDEN', null);
    if (verR.exists && verR.value !== MODULE_VERSION) return failResult('VERSION_MISMATCH', null);

    const goldR = readOwnData(options, 'gold');
    const cargoR = readOwnData(options, 'cargo');
    const toolsR = readOwnData(options, 'tools');
    const txR = readOwnData(options, 'consumedTxIds');
    if (!goldR.ok || !cargoR.ok || !toolsR.ok || !txR.ok) {
      return failResult('ACCESSOR_PROPERTY_FORBIDDEN', null);
    }
    if (!goldR.exists || !cargoR.exists) return failResult('MISSING_REQUIRED_OPTION', null);
    if (!isSafeInt(goldR.value, 0, MAX_SAFE_AMOUNT)) return failResult('INVALID_GOLD', null);

    const cargo = emptyCargoMap();
    if (!isPlainObject(cargoR.value)) return failResult('INVALID_CARGO_QUANTITY', null);
    const cargoNames = ownKeyAudit(cargoR.value);
    if (!cargoNames) return failResult('ACCESSOR_PROPERTY_FORBIDDEN', null);
    for (const name of cargoNames) {
      if (!CARGO_IDS.includes(name)) return failResult('INVALID_CARGO_QUANTITY', null);
      const r = readOwnData(cargoR.value, name);
      if (!r.ok) return failResult('ACCESSOR_PROPERTY_FORBIDDEN', null);
      if (!isSafeInt(r.value, 0, MAX_SAFE_AMOUNT)) return failResult('INVALID_CARGO_QUANTITY', null);
      cargo[name] = r.value;
    }

    const tools = emptyToolMap();
    if (toolsR.exists) {
      if (!isPlainObject(toolsR.value)) return failResult('INVALID_TOOL_COUNT', null);
      const toolNames = ownKeyAudit(toolsR.value);
      if (!toolNames) return failResult('ACCESSOR_PROPERTY_FORBIDDEN', null);
      for (const name of toolNames) {
        if (!TOOL_IDS.includes(name)) return failResult('INVALID_TOOL_COUNT', null);
        const r = readOwnData(toolsR.value, name);
        if (!r.ok) return failResult('ACCESSOR_PROPERTY_FORBIDDEN', null);
        if (!isSafeInt(r.value, 0, MAX_SAFE_AMOUNT)) return failResult('INVALID_TOOL_COUNT', null);
        tools[name] = r.value;
      }
    }

    let consumedTxIds = [];
    if (txR.exists) {
      const snap = snapshotTxIdArray(txR.value);
      if (!snap.ok) return failResult('CORRUPTED_TX_LIST', null);
      consumedTxIds = snap.txIds;
    }

    const state = {
      version: MODULE_VERSION,
      gold: goldR.value,
      cargo,
      tools,
      consumedTxIds,
    };
    const check = validateState(state);
    if (!check.ok) return failResult(check.reason, null);
    return deepFreeze(check.state);
  } catch {
    return failResult('INVALID_OPTIONS', null);
  }
}

export function recordCargoDelta(state, event) {
  try {
    const v = validateState(state);
    if (!v.ok) return failResult(v.reason, null);
    if (!isPlainObject(event)) return failResult('INVALID_EVENT_OBJECT', v.state);

    // LC-01: duplicate-tx check comes before other field validation, so a
    // replayed txId is reported as DUPLICATE_TX_ID even if the rest of the
    // payload is malformed. Only the txId descriptor is read first.
    const txR = readOwnData(event, 'txId');
    if (!txR.ok) return failResult('ACCESSOR_PROPERTY_FORBIDDEN', v.state);
    if (!isSafeString(txR.value, 128)) return failResult('INVALID_TX_ID', v.state);
    if (v.state.consumedTxIds.includes(txR.value)) {
      return failResult('DUPLICATE_TX_ID', v.state);
    }

    const names = ownKeyAudit(event);
    if (!names) return failResult('ACCESSOR_PROPERTY_FORBIDDEN', v.state);
    const allowed = ['txId', 'cargoId', 'quantity', 'direction', 'sourceReceiptId', 'hostContext'];
    for (const name of names) {
      if (!allowed.includes(name)) return failResult('INVALID_CARGO_EVENT', v.state);
    }
    const cargoIdR = readOwnData(event, 'cargoId');
    const qtyR = readOwnData(event, 'quantity');
    const dirR = readOwnData(event, 'direction');
    const receiptR = readOwnData(event, 'sourceReceiptId');
    const hostR = readOwnData(event, 'hostContext');
    if (!cargoIdR.ok || !qtyR.ok || !dirR.ok || !receiptR.ok || !hostR.ok) {
      return failResult('ACCESSOR_PROPERTY_FORBIDDEN', v.state);
    }
    if (!CARGO_IDS.includes(cargoIdR.value)) return failResult('UNKNOWN_CARGO_ID', v.state);
    if (!isSafeInt(qtyR.value, 1, MAX_SAFE_AMOUNT)) return failResult('INVALID_QUANTITY', v.state);
    if (dirR.value !== 'in' && dirR.value !== 'out') return failResult('INVALID_DIRECTION', v.state);
    const sourceReceiptId = receiptR.exists ? receiptR.value : null;
    if (sourceReceiptId !== null && !isSafeString(sourceReceiptId, 128)) {
      return failResult('INVALID_SOURCE_RECEIPT', v.state);
    }

    const payloadDigest = computeCraftingCandidateDigest({
      kind: 'recordCargoDelta',
      txId: txR.value,
      cargoId: cargoIdR.value,
      quantity: qtyR.value,
      direction: dirR.value,
      sourceReceiptId,
    });
    const hostV = validateHostContext(hostR.exists ? hostR.value : undefined, txR.value, payloadDigest);
    if (!hostV.ok) return failResult(hostV.reason, v.state);

    // Pre-validate the safe cap for the result before claiming success.
    const current = v.state.cargo[cargoIdR.value];
    if (dirR.value === 'in' && current + qtyR.value > MAX_SAFE_AMOUNT) {
      return failResult('OVERFLOW_LIMIT', v.state);
    }
    if (dirR.value === 'out' && current < qtyR.value) {
      return failResult('INSUFFICIENT_CARGO', v.state);
    }
    if (v.state.consumedTxIds.length + 1 > MAX_TX_IDS) {
      return failResult('OVERFLOW_LIMIT', v.state);
    }

    const next = v.state;
    next.cargo[cargoIdR.value] = dirR.value === 'in' ? current + qtyR.value : current - qtyR.value;
    next.consumedTxIds.push(txR.value);

    const result = candidateResult(next, {
      txId: txR.value,
      cargoId: cargoIdR.value,
      quantity: qtyR.value,
      direction: dirR.value,
      payloadDigest,
      hostContext: hostV.hostContext,
      // Inbound cargo is never trusted by this module: the receipt (if
      // any) is for the host to verify against its own source ledger.
      sourceReceiptId,
      receiptVerified: false,
      inboundTrust: dirR.value === 'in' ? 'unverified_candidate' : null,
    });
    if (!result) return failResult('OVERFLOW_LIMIT', validateState(state).state || null);
    return result;
  } catch {
    return failResult('INVALID_EVENT_OBJECT', null);
  }
}

export function craftTool(state, request) {
  try {
    const v = validateState(state);
    if (!v.ok) return failResult(v.reason, null);
    if (!isPlainObject(request)) return failResult('INVALID_REQUEST_OBJECT', v.state);

    // LC-01/LC-03: a malformed txId is INVALID_TX_ID (not UNKNOWN_TOOL_ID),
    // and a replayed txId is DUPLICATE_TX_ID before toolId validation.
    const txR = readOwnData(request, 'txId');
    if (!txR.ok) return failResult('ACCESSOR_PROPERTY_FORBIDDEN', v.state);
    if (!isSafeString(txR.value, 128)) return failResult('INVALID_TX_ID', v.state);
    if (v.state.consumedTxIds.includes(txR.value)) {
      return failResult('DUPLICATE_TX_ID', v.state);
    }

    const names = ownKeyAudit(request);
    if (!names) return failResult('ACCESSOR_PROPERTY_FORBIDDEN', v.state);
    const allowed = ['txId', 'toolId', 'hostContext'];
    for (const name of names) {
      if (!allowed.includes(name)) return failResult('INVALID_REQUEST_OBJECT', v.state);
    }
    const toolIdR = readOwnData(request, 'toolId');
    const hostR = readOwnData(request, 'hostContext');
    if (!toolIdR.ok || !hostR.ok) return failResult('ACCESSOR_PROPERTY_FORBIDDEN', v.state);
    if (!TOOL_IDS.includes(toolIdR.value)) return failResult('UNKNOWN_TOOL_ID', v.state);

    const payloadDigest = computeCraftingCandidateDigest({
      kind: 'craftTool',
      txId: txR.value,
      toolId: toolIdR.value,
    });
    const hostV = validateHostContext(hostR.exists ? hostR.value : undefined, txR.value, payloadDigest);
    if (!hostV.ok) return failResult(hostV.reason, v.state);

    const recipe = TOOLS[toolIdR.value];
    // Pre-validate every safe cap the result would touch (tool count,
    // gold, cargo) BEFORE success, so a successful candidate is always
    // serializable. In particular tools[toolId] at MAX_SAFE_AMOUNT must
    // fail here instead of producing MAX+1 that serialize then rejects.
    if (v.state.tools[toolIdR.value] + 1 > MAX_SAFE_AMOUNT) {
      return failResult('OVERFLOW_LIMIT', v.state);
    }
    if (v.state.consumedTxIds.length + 1 > MAX_TX_IDS) {
      return failResult('OVERFLOW_LIMIT', v.state);
    }
    if (v.state.gold < recipe.costGold) return failResult('INSUFFICIENT_GOLD', v.state);
    for (const matId of Object.keys(recipe.costMaterials)) {
      const needed = recipe.costMaterials[matId];
      if (v.state.cargo[matId] < needed) {
        return failResult('INSUFFICIENT_MATERIAL', v.state, {
          missingMaterial: matId,
          required: needed,
          available: v.state.cargo[matId],
        });
      }
    }

    const next = v.state;
    next.gold -= recipe.costGold;
    for (const matId of Object.keys(recipe.costMaterials)) {
      next.cargo[matId] -= recipe.costMaterials[matId];
    }
    next.tools[toolIdR.value] += 1;
    next.consumedTxIds.push(txR.value);

    const result = candidateResult(next, {
      txId: txR.value,
      craftedToolId: toolIdR.value,
      maxDurability: recipe.maxDurability,
      payloadDigest,
      hostContext: hostV.hostContext,
    });
    if (!result) return failResult('OVERFLOW_LIMIT', validateState(state).state || null);
    return result;
  } catch {
    return failResult('INVALID_REQUEST_OBJECT', null);
  }
}

export function serializeLedger(state) {
  try {
    const v = validateState(state);
    if (!v.ok) {
      return deepFreeze({
        ok: false, reason: v.reason, payload: null,
        candidate: false, verified: false, applied: false, meta: meta(),
      });
    }
    return deepFreeze({
      ok: true, payload: JSON.stringify(v.state),
      candidate: true, verified: false, applied: false, meta: meta(),
    });
  } catch {
    return deepFreeze({
      ok: false, reason: 'INVALID_STATE_OBJECT', payload: null,
      candidate: false, verified: false, applied: false, meta: meta(),
    });
  }
}

export function deserializeLedger(payload) {
  try {
    if (typeof payload !== 'string' || payload.length === 0 || payload.length > 1000000) {
      return failResult('INVALID_PAYLOAD', null);
    }
    let parsed;
    try {
      parsed = JSON.parse(payload);
    } catch {
      return failResult('JSON_PARSE_ERROR', null);
    }
    const v = validateState(parsed);
    if (!v.ok) return failResult(v.reason, null);
    return deepFreeze({
      ok: true,
      candidate: true,
      verified: false,
      applied: false,
      state: v.state,
      candidateState: v.state,
      meta: meta(),
    });
  } catch {
    return failResult('INVALID_PAYLOAD', null);
  }
}
