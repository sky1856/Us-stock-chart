// ai_act1_npc_shop_inn_v1.js
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// Act 1 Village NPC 3-role pure ledger:
// - Blacksmith (enhance / repair)
// - General merchant (buy/sell potion, cooking, elixir)
// - Inn (free rest: restore HP/MP, always wake in the morning / 'day')
// Strict gold/inventory caps, duplicate txId block, bounded tx ledger,
// Proxy/getter fail-closed, serialization round-trip.
//
// Authority binding (닷 #839 P0 (b), v1.3.0; atomic-claim contract v1.4.0):
// - State itself is bound to an authoritative account/character/revision:
//   createVillageLedgerState REQUIRES {accountId, characterId, revision}
//   (gold optional, default 300). Every successful transition increments
//   revision by exactly 1 (expectedRevision -> nextRevision); failures
//   never change revision. serialize/deserialize validate the binding
//   fields and reject unknown fields, so a payload cannot smuggle or drop
//   the authority binding.
// - merchantTrade / blacksmithService / innRest ALL require a hostContext
//   (3rd argument): {accountId, characterId, npcId, npcRole, sceneId,
//   revision, txId, proximityToken, distanceM} plus {alive:true} for the
//   inn only. accountId/characterId/revision must EXACTLY match state,
//   txId must echo the request txId, npcRole must be the role of the
//   called function ('merchant' | 'blacksmith' | 'innkeeper'), and
//   distanceM must be within MAX_NPC_PROXIMITY_DISTANCE_M. Any mismatch,
//   missing field, unknown field, getter or Proxy fails closed.
//
// Host boundary: this module is a pure candidate calculator and NEVER
// applies anything, and it cannot authenticate a proximityToken (a caller
// can fabricate a self-consistent context with an arbitrary sceneId).
// Every result (success AND failure) therefore carries applied:false /
// verified:false. A success is only an explicit hostCasCandidate carrying
// the full `binding` (account/character/NPC/role/scene/original revision/
// tx/token/distance[/alive]), expectedRevision, nextRevision and a
// `tokenClaimKey` derived from the proximityToken ALONE (no account or
// other field mixed in), so the same token presented under account A and
// account B yields the identical tokenClaimKey. Before applying, the host
// MUST, atomically:
//   1. verify its own token-issuance record matches every binding field
//      exactly (this is what rejects an arbitrary/forged sceneId, NPC,
//      account, character, revision or tx), and
//   2. insert-if-absent BOTH the txId claim AND the tokenClaimKey claim
//      (token claim is global across accounts: single-use evidence), and
//   3. compare-and-swap live state from expectedState (at
//      expectedRevision) to nextState (at nextRevision).
// Replaying the same original state + txId + hostContext deterministically
// re-derives the same candidate (ok:true again); that is NOT a second
// application -- step 2/3 makes the replay fail on the host. Only the host
// step may flip applied/verified.
//
// Single-token atomic claim re-verification (닷 #839 · 8124306156): the
// tokenClaimKey is derived from the proximityToken ALONE, so one token has
// exactly one claim key globally across accounts. The host MUST treat
// steps 1-3 as ONE atomic transaction (all-or-nothing): re-verify its
// token-issuance record against every binding field AT CLAIM TIME (not
// only when the candidate was produced), insert-if-absent both the txId
// claim and the tokenClaimKey claim recording at least
// {tokenClaimKey, txId, accountId, characterId, npcId, npcRole, sceneId,
// revision, candidateId}, and CAS expectedState -> nextState. If either
// claim already exists, the CAS fails, the ACK is lost, or the client
// reconnects, the host/client must read back the existing tx/token claim
// record and HOLD -- never re-apply, never claim the token a second time
// under another account/tx, and never treat a re-derived candidate as a
// fresh application. This module cannot perform or verify that host step,
// so applied/verified stay false on every result and candidate.

export const MODULE_ID = 'ai_act1_npc_shop_inn_v1';
export const MODULE_VERSION = '1.4.0';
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

// Host must issue the NPC proximity token only within this distance; the
// module fail-closed rejects a bound context claiming a larger distanceM.
export const MAX_NPC_PROXIMITY_DISTANCE_M = 5;
export const MAX_INN_PROXIMITY_DISTANCE_M = MAX_NPC_PROXIMITY_DISTANCE_M;

// Exact npcRole each entry point accepts in its hostContext.
export const NPC_ROLES = Object.freeze({
  merchant: 'merchant',
  blacksmith: 'blacksmith',
  inn: 'innkeeper',
});

export const HOST_CAS_CONTRACT = Object.freeze({
  appliedBeforeHostCas: false,
  verifiedBeforeHostCas: false,
  // Both claims are insert-if-absent, in the same atomic host step as the
  // expectedState -> nextState CAS. The token claim key is derived from
  // the proximityToken alone and is claimed globally across accounts, so
  // one token can never be spent twice, even under a different account.
  claim: 'INSERT_TX_ID_AND_TOKEN_CLAIM_KEY_IF_ABSENT_AND_CAS_EXPECTED_STATE',
  txClaim: 'INSERT_TX_ID_IF_ABSENT',
  tokenClaim: 'INSERT_TOKEN_CLAIM_KEY_IF_ABSENT_GLOBALLY_ACROSS_ACCOUNTS',
  tokenClaimKeyScope: 'PROXIMITY_TOKEN_ALONE',
  verifyTokenIssuanceBinding: 'EXACT_MATCH_ACCOUNT_CHARACTER_NPC_ROLE_SCENE_REVISION_TX',
  revisionCas: 'EXPECTED_REVISION_TO_NEXT_REVISION_PLUS_ONE',
  replayOfSameOriginalStateAndTx: 'SAME_CANDIDATE_NOT_SECOND_APPLICATION',
  // The tx claim, the single global token claim and the state CAS are one
  // all-or-nothing host transaction; a partial claim is a host bug, and
  // this module's applied/verified false never covers for it.
  atomicClaim: 'SINGLE_ATOMIC_HOST_TRANSACTION_ALL_OR_NOTHING',
  reverifyAtClaimTime: 'REVERIFY_TOKEN_ISSUANCE_BINDING_AT_ATOMIC_CLAIM_TIME',
  claimRecordRequiredFields: Object.freeze([
    'tokenClaimKey', 'txId', 'accountId', 'characterId', 'npcId', 'npcRole',
    'sceneId', 'revision', 'candidateId',
  ]),
  onClaimConflict: 'HOLD_DO_NOT_APPLY_READBACK_EXISTING_TX_AND_TOKEN_CLAIM',
  onCasFailure: 'HOLD_DO_NOT_APPLY_READBACK_EXISTING_TX_AND_TOKEN_CLAIM',
  onAckLoss: 'READBACK_TX_AND_TOKEN_CLAIM_BEFORE_ANY_RETRY_NEVER_REAPPLY',
  onReconnect: 'READBACK_TX_AND_TOKEN_CLAIM_BEFORE_ANY_RETRY_NEVER_REAPPLY',
  exactlyOnce: 'ONE_TOKEN_ONE_TX_ONE_APPLICATION_GLOBALLY_ACROSS_ACCOUNTS',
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

// True when descs carries no key outside `allowed` (symbol keys included).
function hasOnlyKeys(descs, allowed) {
  for (const key of Reflect.ownKeys(descs)) {
    if (typeof key !== 'string' || !allowed.has(key)) return false;
  }
  return true;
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

// Binding identifiers (account/character/NPC/scene/token): non-empty,
// bounded, no control characters.
function isBoundString(v) {
  return isSafeString(v) && !/[\u0000-\u001f\u007f]/.test(v);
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

// cyrb53-style double hash; deterministic, no RNG. Candidate/claim identity
// only -- a claim-key collision can only make the host reject (fail
// closed), never double-apply.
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

// Single-use token claim key: derived from the proximityToken ALONE, so
// the identical token yields the identical key under any account /
// character / NPC / scene / revision / tx, and the host's global
// insert-if-absent claim on this key blocks cross-account reuse.
export function tokenClaimKeyFor(proximityToken) {
  if (!isBoundString(proximityToken)) return null;
  return `npc-token-claim:v1:${hashCanonical(['proximityToken', proximityToken])}`;
}

function cloneLedgerState(state) {
  return {
    version: state.version,
    accountId: state.accountId,
    characterId: state.characterId,
    revision: state.revision,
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

// Explicit CAS candidate: host applies ONLY if (a) its token-issuance
// record matches `binding` exactly, (b) its persistent ledger contains
// neither txId nor tokenClaimKey (both insert-if-absent, token claim
// global across accounts), and (c) live state still equals expectedState
// at expectedRevision, atomically swapping to nextState at nextRevision.
function hostCasCandidateFor(kind, txId, expectedState, nextState, binding, extra = {}) {
  const expected = cloneLedgerState(expectedState);
  const next = cloneLedgerState(nextState);
  const tokenClaimKey = tokenClaimKeyFor(binding.proximityToken);
  return {
    ...extra,
    candidateId: `npc-cas:v1:${hashCanonical([kind, txId, binding, expected, next])}`,
    kind,
    txId,
    claim: HOST_CAS_CONTRACT.claim,
    binding: { ...binding },
    // Alias kept for hosts written against the v1.2.0 inn tokenBinding.
    tokenBinding: { ...binding },
    expectedRevision: binding.revision,
    nextRevision: binding.revision + 1,
    tokenClaimKey,
    hostVerification: {
      required: true,
      verifyTokenIssuanceBinding: HOST_CAS_CONTRACT.verifyTokenIssuanceBinding,
      txClaim: HOST_CAS_CONTRACT.txClaim,
      tokenClaim: HOST_CAS_CONTRACT.tokenClaim,
      tokenClaimKey,
      expectedRevision: binding.revision,
      nextRevision: binding.revision + 1,
      // Re-verification at atomic claim time: the host re-checks its own
      // issuance record and claims tx+token in the same atomic step as
      // the state CAS. Conflict/CAS failure/ACK loss/reconnect resolve by
      // reading back the existing claim record, never by re-applying.
      atomicClaim: HOST_CAS_CONTRACT.atomicClaim,
      reverifyAtClaimTime: HOST_CAS_CONTRACT.reverifyAtClaimTime,
      claimRecordRequiredFields: [...HOST_CAS_CONTRACT.claimRecordRequiredFields],
      onClaimConflict: HOST_CAS_CONTRACT.onClaimConflict,
      onCasFailure: HOST_CAS_CONTRACT.onCasFailure,
      onAckLoss: HOST_CAS_CONTRACT.onAckLoss,
      onReconnect: HOST_CAS_CONTRACT.onReconnect,
      exactlyOnce: HOST_CAS_CONTRACT.exactlyOnce,
      applied: false,
      verified: false,
    },
    expectedState: expected,
    nextState: next,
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

// Failure shape shared by the three NPC entry points: no binding was
// accepted, so binding/tokenClaimKey are explicitly null.
function npcFailure(reason, state, expectedNpcRole) {
  const extra = {
    requiresHostContext: true,
    requiresProximityToken: true,
    expectedNpcRole,
    binding: null,
    tokenBinding: null,
    tokenClaimKey: null,
  };
  if (expectedNpcRole === NPC_ROLES.inn) extra.requiresAlive = true;
  return casFailure(reason, state, extra);
}

function npcSuccessFields(binding) {
  return {
    binding: { ...binding },
    tokenBinding: { ...binding },
    expectedRevision: binding.revision,
    nextRevision: binding.revision + 1,
    tokenClaimKey: tokenClaimKeyFor(binding.proximityToken),
  };
}

const STATE_KEYS = new Set([
  'version', 'accountId', 'characterId', 'revision',
  'gold', 'hp', 'maxHp', 'mp', 'maxMp', 'timeOfDay', 'inventory',
  'gearDurability', 'gearMaxDurability', 'gearEnhanceLevel', 'consumedTxIds',
]);
const INVENTORY_KEYS = new Set(Object.keys(SHOP_CATALOG));

function validateState(state) {
  try {
    if (!isPlainObject(state)) return { ok: false, reason: 'INVALID_STATE_OBJECT' };
    const descs = ownDataDescriptors(state);
    if (!descs) return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    if (!hasOnlyKeys(descs, STATE_KEYS)) return { ok: false, reason: 'UNKNOWN_FIELD' };

    const version = descriptorValue(descs, 'version');
    const accountId = descriptorValue(descs, 'accountId');
    const characterId = descriptorValue(descs, 'characterId');
    const revision = descriptorValue(descs, 'revision');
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
    // Authority binding is part of state identity: missing/forged shapes
    // fail closed everywhere (transitions and deserialize alike).
    if (!isBoundString(accountId)) return { ok: false, reason: 'ACCOUNT_BINDING_REQUIRED' };
    if (!isBoundString(characterId)) return { ok: false, reason: 'CHARACTER_BINDING_REQUIRED' };
    if (!isSafeInt(revision, 0, MAX_SAFE_INT)) return { ok: false, reason: 'REVISION_BINDING_REQUIRED' };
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
    if (!hasOnlyKeys(invDescs, INVENTORY_KEYS)) return { ok: false, reason: 'UNKNOWN_FIELD' };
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
        accountId,
        characterId,
        revision,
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

const HOST_CONTEXT_KEYS = new Set([
  'accountId', 'characterId', 'npcId', 'npcRole', 'sceneId',
  'revision', 'txId', 'proximityToken', 'distanceM',
]);
const INN_HOST_CONTEXT_KEYS = new Set([...HOST_CONTEXT_KEYS, 'alive']);

// Required for every NPC entry point. Shape/binding check only: this pure
// module cannot authenticate the token, so a fabricated self-consistent
// context still yields only an applied:false / verified:false candidate
// whose binding + tokenClaimKey the host must verify/claim (see header).
// accountId / characterId / revision must exactly match state; txId must
// echo the request; npcRole must be this entry point's role.
function validateHostContext(state, txId, hostContext, expectedNpcRole) {
  const requireAlive = expectedNpcRole === NPC_ROLES.inn;
  if (hostContext === undefined) return { ok: false, reason: 'HOST_CONTEXT_REQUIRED' };
  if (!isPlainObject(hostContext)) return { ok: false, reason: 'INVALID_HOST_CONTEXT' };
  const descs = ownDataDescriptors(hostContext);
  if (!descs) return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
  if (!hasOnlyKeys(descs, requireAlive ? INN_HOST_CONTEXT_KEYS : HOST_CONTEXT_KEYS)) {
    return { ok: false, reason: 'UNKNOWN_FIELD' };
  }

  const accountId = descriptorValue(descs, 'accountId');
  if (!isBoundString(accountId)) return { ok: false, reason: 'ACCOUNT_BINDING_REQUIRED' };
  if (accountId !== state.accountId) return { ok: false, reason: 'ACCOUNT_BINDING_MISMATCH' };
  const characterId = descriptorValue(descs, 'characterId');
  if (!isBoundString(characterId)) return { ok: false, reason: 'CHARACTER_BINDING_REQUIRED' };
  if (characterId !== state.characterId) return { ok: false, reason: 'CHARACTER_BINDING_MISMATCH' };
  const npcId = descriptorValue(descs, 'npcId');
  if (!isBoundString(npcId)) return { ok: false, reason: 'NPC_BINDING_REQUIRED' };
  const npcRole = descriptorValue(descs, 'npcRole');
  if (npcRole !== expectedNpcRole) return { ok: false, reason: 'NPC_ROLE_MISMATCH' };
  const sceneId = descriptorValue(descs, 'sceneId');
  if (!isBoundString(sceneId)) return { ok: false, reason: 'SCENE_BINDING_REQUIRED' };
  const revision = descriptorValue(descs, 'revision');
  if (!isSafeInt(revision, 0, MAX_SAFE_INT)) {
    return { ok: false, reason: 'REVISION_BINDING_REQUIRED' };
  }
  if (revision !== state.revision) return { ok: false, reason: 'REVISION_BINDING_MISMATCH' };
  if (revision >= MAX_SAFE_INT) return { ok: false, reason: 'REVISION_LIMIT_EXCEEDED' };
  if (descriptorValue(descs, 'txId') !== txId) {
    return { ok: false, reason: 'TX_BINDING_MISMATCH' };
  }
  const proximityToken = descriptorValue(descs, 'proximityToken');
  if (!isBoundString(proximityToken)) {
    return { ok: false, reason: 'PROXIMITY_TOKEN_REQUIRED' };
  }
  const distanceM = descriptorValue(descs, 'distanceM');
  if (typeof distanceM !== 'number' || !Number.isFinite(distanceM)
    || distanceM < 0 || distanceM > MAX_NPC_PROXIMITY_DISTANCE_M) {
    return { ok: false, reason: 'PROXIMITY_DISTANCE_INVALID' };
  }
  if (requireAlive && descriptorValue(descs, 'alive') !== true) {
    return { ok: false, reason: 'PLAYER_NOT_ALIVE' };
  }
  if (!isSafeDataGraph(hostContext)) return { ok: false, reason: 'HOSTILE_OBJECT_REJECTED' };

  const binding = {
    accountId,
    characterId,
    npcId,
    npcRole,
    sceneId,
    revision,
    txId,
    proximityToken,
    distanceM: Object.is(distanceM, -0) ? 0 : distanceM,
  };
  if (requireAlive) binding.alive = true;
  return { ok: true, binding };
}

const CREATE_KEYS = new Set(['accountId', 'characterId', 'revision', 'gold']);

// No silent authority defaults: the host must bind the fresh ledger to its
// authoritative account/character/revision explicitly. gold is the only
// optional field (documented fresh-start default 300G); a present gold
// must be valid. Anything else is an explicit failure result.
export function createVillageLedgerState(...args) {
  try {
    if (args.length === 0) return casFailure('CREATE_BINDING_REQUIRED', null);
    const options = args[0];
    if (!isPlainObject(options)) {
      return casFailure('INVALID_OPTIONS_OBJECT', null);
    }
    const descs = ownDataDescriptors(options);
    if (!descs) return casFailure('ACCESSOR_PROPERTY_FORBIDDEN', null);
    if (!hasOnlyKeys(descs, CREATE_KEYS)) return casFailure('UNKNOWN_FIELD', null);
    const accountId = descriptorValue(descs, 'accountId');
    if (!isBoundString(accountId)) return casFailure('ACCOUNT_BINDING_REQUIRED', null);
    const characterId = descriptorValue(descs, 'characterId');
    if (!isBoundString(characterId)) return casFailure('CHARACTER_BINDING_REQUIRED', null);
    const revision = descriptorValue(descs, 'revision');
    if (!isSafeInt(revision, 0, MAX_SAFE_INT)) {
      return casFailure('REVISION_BINDING_REQUIRED', null);
    }
    let gold = 300;
    if (descs.gold) {
      const goldValue = descriptorValue(descs, 'gold');
      if (!isSafeInt(goldValue)) return casFailure('INVALID_GOLD', null);
      gold = goldValue;
    }
    if (!isSafeDataGraph(options)) {
      return casFailure('HOSTILE_OBJECT_REJECTED', null);
    }
    return deepFreeze({
      version: MODULE_VERSION,
      accountId,
      characterId,
      revision,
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

const MERCHANT_REQUEST_KEYS = new Set(['txId', 'itemId', 'quantity', 'side']);

export function merchantTrade(state, request, hostContext) {
  try {
    const v = validateState(state);
    if (!v.ok) return npcFailure(v.reason, null, NPC_ROLES.merchant);
    if (!isPlainObject(request)) return npcFailure('INVALID_REQUEST_OBJECT', v.state, NPC_ROLES.merchant);
    const descs = ownDataDescriptors(request);
    if (!descs) return npcFailure('ACCESSOR_PROPERTY_FORBIDDEN', v.state, NPC_ROLES.merchant);
    if (!hasOnlyKeys(descs, MERCHANT_REQUEST_KEYS)) {
      return npcFailure('UNKNOWN_FIELD', v.state, NPC_ROLES.merchant);
    }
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
      return npcFailure('INVALID_ITEM_OR_TX', v.state, NPC_ROLES.merchant);
    }
    if (!isSafeInt(quantity, 1, 999)) return npcFailure('INVALID_QUANTITY', v.state, NPC_ROLES.merchant);
    if (side !== 'buy' && side !== 'sell') {
      return npcFailure('INVALID_SIDE', v.state, NPC_ROLES.merchant);
    }
    if (!isSafeDataGraph(request)) {
      return npcFailure('HOSTILE_OBJECT_REJECTED', v.state, NPC_ROLES.merchant);
    }
    const ctx = validateHostContext(v.state, txId, hostContext, NPC_ROLES.merchant);
    if (!ctx.ok) return npcFailure(ctx.reason, v.state, NPC_ROLES.merchant);

    const expectedState = cloneLedgerState(v.state);
    const next = v.state;
    if (next.consumedTxIds.includes(txId)) return npcFailure('DUPLICATE_TX_ID', next, NPC_ROLES.merchant);
    if (txLedgerFull(next)) return npcFailure('TX_LEDGER_FULL', next, NPC_ROLES.merchant);

    const spec = SHOP_CATALOG[itemId];
    if (side === 'buy') {
      const cost = spec.buyGold * quantity;
      if (!isSafeInt(cost) || next.gold < cost) return npcFailure('INSUFFICIENT_GOLD', next, NPC_ROLES.merchant);
      // Inventory cap: 999999999 + 1 must be blocked, not stored.
      if (next.inventory[spec.id] > MAX_SAFE_INT - quantity) {
        return npcFailure('INVENTORY_CAP_EXCEEDED', next, NPC_ROLES.merchant);
      }
      next.gold -= cost;
      next.inventory[spec.id] += quantity;
    } else {
      if (next.inventory[spec.id] < quantity) return npcFailure('INSUFFICIENT_ITEM', next, NPC_ROLES.merchant);
      const revenue = spec.sellGold * quantity;
      // Gold cap: selling must not push gold past MAX_SAFE_INT.
      if (!isSafeInt(revenue) || next.gold > MAX_SAFE_INT - revenue) {
        return npcFailure('GOLD_CAP_EXCEEDED', next, NPC_ROLES.merchant);
      }
      next.inventory[spec.id] -= quantity;
      next.gold += revenue;
    }
    next.consumedTxIds.push(txId);
    next.revision += 1;
    // Candidate only (applied/verified false): replaying this same original
    // state + txId + hostContext re-derives this identical candidate; the
    // host tx/token claims + expectedState CAS prevent a second application.
    const candidate = hostCasCandidateFor('merchant_trade', txId, expectedState, next, ctx.binding, {
      side, itemId: spec.id, quantity,
    });
    return casSuccess(
      { txId, side, itemId: spec.id, quantity, state: next, ...npcSuccessFields(ctx.binding) },
      candidate,
    );
  } catch {
    return npcFailure('HOSTILE_OBJECT_REJECTED', null, NPC_ROLES.merchant);
  }
}

const BLACKSMITH_REQUEST_KEYS = new Set(['txId', 'action']);

export function blacksmithService(state, request, hostContext) {
  try {
    const v = validateState(state);
    if (!v.ok) return npcFailure(v.reason, null, NPC_ROLES.blacksmith);
    if (!isPlainObject(request)) return npcFailure('INVALID_REQUEST_OBJECT', v.state, NPC_ROLES.blacksmith);
    const descs = ownDataDescriptors(request);
    if (!descs) return npcFailure('ACCESSOR_PROPERTY_FORBIDDEN', v.state, NPC_ROLES.blacksmith);
    if (!hasOnlyKeys(descs, BLACKSMITH_REQUEST_KEYS)) {
      return npcFailure('UNKNOWN_FIELD', v.state, NPC_ROLES.blacksmith);
    }
    const txId = descriptorValue(descs, 'txId');
    const action = descriptorValue(descs, 'action');
    if (!isSafeString(txId)) return npcFailure('INVALID_TX_ID', v.state, NPC_ROLES.blacksmith);
    if (typeof action !== 'string') {
      return npcFailure('UNKNOWN_BLACKSMITH_ACTION', v.state, NPC_ROLES.blacksmith);
    }
    if (!isSafeDataGraph(request)) {
      return npcFailure('HOSTILE_OBJECT_REJECTED', v.state, NPC_ROLES.blacksmith);
    }
    const ctx = validateHostContext(v.state, txId, hostContext, NPC_ROLES.blacksmith);
    if (!ctx.ok) return npcFailure(ctx.reason, v.state, NPC_ROLES.blacksmith);

    const expectedState = cloneLedgerState(v.state);
    const next = v.state;
    if (next.consumedTxIds.includes(txId)) return npcFailure('DUPLICATE_TX_ID', next, NPC_ROLES.blacksmith);
    if (txLedgerFull(next)) return npcFailure('TX_LEDGER_FULL', next, NPC_ROLES.blacksmith);

    if (action === 'repair') {
      const missing = next.gearMaxDurability - next.gearDurability;
      if (missing <= 0) return npcFailure('ALREADY_FULL_DURABILITY', next, NPC_ROLES.blacksmith);
      const cost = missing * BLACKSMITH_RATES.repairPerMissingPointGold;
      if (!isSafeInt(cost) || next.gold < cost) return npcFailure('INSUFFICIENT_GOLD', next, NPC_ROLES.blacksmith);
      next.gold -= cost;
      next.gearDurability = next.gearMaxDurability;
      next.consumedTxIds.push(txId);
      next.revision += 1;
      const candidate = hostCasCandidateFor('blacksmith_service', txId, expectedState, next, ctx.binding, {
        action: 'repair', costGold: cost,
      });
      return casSuccess(
        { txId, action: 'repair', costGold: cost, state: next, ...npcSuccessFields(ctx.binding) },
        candidate,
      );
    }

    if (action === 'enhance') {
      if (next.gearEnhanceLevel >= BLACKSMITH_RATES.maxEnhanceLevel) {
        return npcFailure('MAX_ENHANCE_REACHED', next, NPC_ROLES.blacksmith);
      }
      const cost = BLACKSMITH_RATES.enhanceBaseGold + next.gearEnhanceLevel * BLACKSMITH_RATES.enhanceStepGold;
      if (next.gold < cost) return npcFailure('INSUFFICIENT_GOLD', next, NPC_ROLES.blacksmith);
      next.gold -= cost;
      next.gearEnhanceLevel += 1;
      next.consumedTxIds.push(txId);
      next.revision += 1;
      const candidate = hostCasCandidateFor('blacksmith_service', txId, expectedState, next, ctx.binding, {
        action: 'enhance', costGold: cost, newEnhanceLevel: next.gearEnhanceLevel,
      });
      return casSuccess(
        {
          txId,
          action: 'enhance',
          newEnhanceLevel: next.gearEnhanceLevel,
          costGold: cost,
          state: next,
          ...npcSuccessFields(ctx.binding),
        },
        candidate,
      );
    }

    return npcFailure('UNKNOWN_BLACKSMITH_ACTION', next, NPC_ROLES.blacksmith);
  } catch {
    return npcFailure('HOSTILE_OBJECT_REJECTED', null, NPC_ROLES.blacksmith);
  }
}

// hostContext is REQUIRED (see validateHostContext) and, for the inn only,
// must additionally carry alive:true. The full binding (incl. alive) and
// the token-alone tokenClaimKey ride inside hostCasCandidate so the host
// can verify the token was issued for exactly this account/character/NPC/
// scene/original revision/tx and claim it single-use before applying.
export function innRest(state, txId, hostContext) {
  try {
    const v = validateState(state);
    if (!v.ok) return npcFailure(v.reason, null, NPC_ROLES.inn);
    if (!isSafeString(txId)) return npcFailure('INVALID_TX_ID', v.state, NPC_ROLES.inn);
    const ctx = validateHostContext(v.state, txId, hostContext, NPC_ROLES.inn);
    if (!ctx.ok) return npcFailure(ctx.reason, v.state, NPC_ROLES.inn);
    const binding = ctx.binding;

    const expectedState = cloneLedgerState(v.state);
    const next = v.state;
    // A dead player (HP 0) cannot rest at the inn.
    if (next.hp <= 0) return npcFailure('PLAYER_NOT_ALIVE', next, NPC_ROLES.inn);
    if (next.consumedTxIds.includes(txId)) return npcFailure('DUPLICATE_TX_ID', next, NPC_ROLES.inn);
    if (txLedgerFull(next)) return npcFailure('TX_LEDGER_FULL', next, NPC_ROLES.inn);

    const expected = {
      gold: next.gold,
      hp: next.hp,
      mp: next.mp,
      timeOfDay: next.timeOfDay,
      revision: next.revision,
      consumedTxCount: next.consumedTxIds.length,
    };
    // Free rest, always wake in the morning.
    next.gold -= INN_REST_COST_GOLD;
    next.hp = next.maxHp;
    next.mp = next.maxMp;
    next.timeOfDay = 'day';
    next.consumedTxIds.push(txId);
    next.revision += 1;
    const candidate = hostCasCandidateFor('inn_rest', txId, expectedState, next, binding, {
      costGold: INN_REST_COST_GOLD,
      expected,
      next: {
        gold: next.gold,
        hp: next.hp,
        mp: next.mp,
        timeOfDay: next.timeOfDay,
        revision: next.revision,
        consumedTxCount: next.consumedTxIds.length,
      },
      proximityToken: binding.proximityToken,
      accountId: binding.accountId,
      characterId: binding.characterId,
      npcId: binding.npcId,
      npcRole: binding.npcRole,
      sceneId: binding.sceneId,
      distanceM: binding.distanceM,
      revision: binding.revision,
    });
    return casSuccess({
      txId,
      costGold: INN_REST_COST_GOLD,
      timeOfDay: next.timeOfDay,
      state: next,
      requiresAlive: true,
      requiresHostContext: true,
      requiresProximityToken: true,
      ...npcSuccessFields(binding),
    }, candidate);
  } catch {
    return npcFailure('HOSTILE_OBJECT_REJECTED', null, NPC_ROLES.inn);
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
    // validateState enforces version + account/character/revision binding
    // and rejects unknown fields: a v1.2.0 payload (no binding) or a
    // tampered binding shape fails closed here.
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
