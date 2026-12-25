/**
 * Pure standalone reward ledger, return/re-entry, loot/equip consistency,
 * and save snapshot recovery contract for Dark Salt (Act 2 / multi-floor QA).
 *
 * Isolation guarantees:
 * - Zero imports / zero external dependencies
 * - Zero Math.random usage (deterministic FNV-1a canonical checksum + Mulberry32 helper)
 * - No mutation of existing runtime core files or CHOCO autoplay wiring
 *
 * Contract boundaries (v1):
 * - Snapshot recovery is FAIL-CLOSED: any checksum mismatch, malformed field, duplicate or
 *   out-of-bound record rejects the whole snapshot (session: null). The caller resets the
 *   old save. Partial recovery is removed; `options.allowPartialRecovery` is never honored.
 * - Legacy save migration is NOT implemented (dev-stage old saves may be reset).
 * - FNV-1a checksum is corruption detection only, NOT authentication. A forged save that
 *   recomputes the checksum is indistinguishable at this layer, so every field is still
 *   validated against strict run/epoch/act/floor/location/token/ledger boundaries, and the
 *   canonical authority for real rewards stays the existing game receipt ledger.
 * - This standalone ledger (gold / salt_shards / guild_tokens) must NOT be wired as a
 *   parallel payout beside the canon silver/expedition receipt ledger. Existing canon
 *   silver precision is unchanged (this module never handles silver). Boss first-clear
 *   (persistent) and repeat-clear (separate policy) rewards are not to be merged here
 *   without a separate wiring review.
 */

export const CONTRACT_META = Object.freeze({
  id: 'gemini_reward_ledger_contract_v1',
  schemaVersion: 1,
  scope: 'standalone_contract_not_runtime_wired',
  runtimeVerified: false,
  imports: 0,
  externalDeps: 0,
  recoveryPolicy: 'fail_closed_reset_no_partial_recovery',
  legacySaveMigration: 'not_supported_dev_reset_allowed',
  checksumRole: 'corruption_detection_not_authentication',
  wiringPolicy: 'no_parallel_payout_canon_silver_receipt_ledger_is_authority',
  silverPrecision: 'not_handled_canon_unchanged',
});

export const RECOVERY_POLICY = Object.freeze({
  mode: 'fail_closed_reset',
  partialRecovery: false,
  legacySaveMigration: false,
  checksumAuthentication: false,
});

export const LEDGER_SCHEMA_VERSION = 1;
export const MAX_LEDGER_ENTRIES = 10000;
export const MAX_CURRENCY_AMOUNT = 1_000_000_000;
export const MAX_SAFE_BALANCE = Number.MAX_SAFE_INTEGER;
export const MAX_ID_LENGTH = 128;
export const MAX_SNAPSHOT_JSON_LENGTH = 8_000_000;
export const MAX_SNAPSHOT_DEPTH = 32;
export const MAX_SNAPSHOT_NODES = 250_000;
export const MAX_SNAPSHOT_STRING_LENGTH = 1_000_000;
export const MAX_INVENTORY_ITEMS = 20000;

const RUN_ID_RE = /^run_[1-9]\d*_e[1-9]\d*$/;
const TOKEN_RE = /^[0-9a-f]{8}$/;
const BOSS_KEY_RE = /^a([1-9]\d*)\|f(1|[1-9]\d*)\|(.+)$/;
const FLOOR_KEY_RE = /^a([1-9]\d*)\|f(1|[1-9]\d*)$/;

const SNAPSHOT_TOP_KEY_SET = new Set(['schemaVersion', 'checksum', 'payload']);
const PAYLOAD_KEYS = Object.freeze([
  'schemaVersion',
  'balances',
  'entries',
  'location',
  'activeRun',
  'runCounter',
  'epoch',
  'defeatedBosses',
  'clearedFloors',
  'inventory',
  'equipped',
  'lastTownReturnToken',
]);
const PAYLOAD_KEY_SET = new Set(PAYLOAD_KEYS);
const ENTRY_KEY_SET = new Set(['seq', 'claimKey', 'act', 'floor', 'sourceType', 'sourceId', 'scope', 'tick', 'amounts']);
const ACTIVE_RUN_KEY_SET = new Set(['runId', 'epoch', 'act', 'floor', 'status', 'previousRunId']);
const TOKEN_KEY_SET = new Set(['token', 'act', 'floor', 'fromRunId', 'fromEpoch']);
const INV_ITEM_KEY_SET = new Set(['itemUid', 'templateId', 'slot', 'qty', 'equipped']);

export const ALLOWED_SOURCE_TYPES = Object.freeze([
  'boss_defeat',
  'quest_clear',
  'floor_clear',
  'chest_loot',
  'salvage',
  'vendor_refund',
]);

const SOURCE_TYPE_SET = new Set(ALLOWED_SOURCE_TYPES);

export const ALLOWED_CURRENCIES = Object.freeze([
  'gold',
  'salt_shards',
  'guild_tokens',
]);

const CURRENCY_SET = new Set(ALLOWED_CURRENCIES);

export const ALLOWED_EQUIP_SLOTS = Object.freeze([
  'weapon',
  'offhand',
  'helm',
  'armor',
  'gloves',
  'boots',
  'ring_1',
  'ring_2',
  'amulet',
]);

const EQUIP_SLOT_SET = new Set(ALLOWED_EQUIP_SLOTS);

export const FORBIDDEN_KEYS = Object.freeze([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty',
  'isPrototypeOf',
  'propertyIsEnumerable',
  'toLocaleString',
]);

const FORBIDDEN_KEY_SET = new Set(FORBIDDEN_KEYS);

const SAFE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:/-]*$/;

function createNullMap() {
  return Object.create(null);
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

export function isForbiddenKey(key) {
  return typeof key !== 'string' || FORBIDDEN_KEY_SET.has(key);
}

export function sanitizeId(raw, label = 'id') {
  if (typeof raw !== 'string') {
    return { ok: false, reason: `${label}_not_string` };
  }
  if (raw.length === 0 || raw.trim().length === 0) {
    return { ok: false, reason: `${label}_empty` };
  }
  if (raw !== raw.trim()) {
    return { ok: false, reason: `${label}_whitespace` };
  }
  if (raw.length > MAX_ID_LENGTH) {
    return { ok: false, reason: `${label}_too_long` };
  }
  if (FORBIDDEN_KEY_SET.has(raw)) {
    return { ok: false, reason: `${label}_forbidden_key` };
  }
  if (!SAFE_ID_RE.test(raw)) {
    return { ok: false, reason: `${label}_invalid_chars` };
  }
  return { ok: true, value: raw };
}

export function validatePositiveInt(raw, max = Number.MAX_SAFE_INTEGER, label = 'value') {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return { ok: false, reason: `${label}_not_finite_number` };
  }
  if (!Number.isInteger(raw) || !Number.isSafeInteger(raw)) {
    return { ok: false, reason: `${label}_not_safe_integer` };
  }
  if (raw <= 0) {
    return { ok: false, reason: `${label}_must_be_positive` };
  }
  if (raw > max) {
    return { ok: false, reason: `${label}_exceeds_max` };
  }
  return { ok: true, value: raw === 0 ? 0 : raw };
}

export function validateNonNegativeInt(raw, max = Number.MAX_SAFE_INTEGER, label = 'value') {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return { ok: false, reason: `${label}_not_finite_number` };
  }
  if (!Number.isInteger(raw) || !Number.isSafeInteger(raw)) {
    return { ok: false, reason: `${label}_not_safe_integer` };
  }
  if (raw < 0) {
    return { ok: false, reason: `${label}_negative` };
  }
  if (raw > max) {
    return { ok: false, reason: `${label}_exceeds_max` };
  }
  // Normalize -0 to +0
  return { ok: true, value: raw === 0 ? 0 : raw };
}

/**
 * Deterministic Mulberry32 PRNG for reproducible tests/simulations.
 */
export function createSeededRng(seed) {
  let state = (typeof seed === 'number' && Number.isFinite(seed)) ? (seed >>> 0) : 0;
  return function nextFloat() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canonicalError(code) {
  const err = new TypeError(`canonical_stringify_${code}`);
  err.code = code;
  return err;
}

function canonicalStringifyInner(value, seen, depth, maxDepth) {
  if (value === null) return 'null';
  const t = typeof value;
  if (t === 'string' || t === 'boolean') return JSON.stringify(value);
  if (t === 'number') {
    if (!Number.isFinite(value)) throw canonicalError('non_finite_number');
    return JSON.stringify(value);
  }
  if (t !== 'object') throw canonicalError('unsupported_value_type');
  if (depth > maxDepth) throw canonicalError('max_depth_exceeded');
  if (seen.has(value)) throw canonicalError('cyclic_structure');
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const parts = [];
      const len = value.length;
      for (let i = 0; i < len; i += 1) {
        const d = Object.getOwnPropertyDescriptor(value, i);
        if (!d || !('value' in d)) throw canonicalError('array_hole_or_accessor');
        parts.push(canonicalStringifyInner(d.value, seen, depth + 1, maxDepth));
      }
      return '[' + parts.join(',') + ']';
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) throw canonicalError('non_plain_object');
    const keys = Object.keys(value).sort();
    const parts = [];
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      if (isForbiddenKey(k)) throw canonicalError('forbidden_key');
      // Descriptor-only read: accessors are never invoked.
      const d = Object.getOwnPropertyDescriptor(value, k);
      if (!d || !('value' in d)) throw canonicalError('accessor_property');
      if (d.value === undefined) continue;
      parts.push(JSON.stringify(k) + ':' + canonicalStringifyInner(d.value, seen, depth + 1, maxDepth));
    }
    return '{' + parts.join(',') + '}';
  } finally {
    seen.delete(value);
  }
}

/**
 * Canonical JSON serialization with sorted object keys for deterministic hashing.
 * Rejects cycles, excessive depth, non-plain objects and accessor properties instead of
 * recursing until RangeError.
 */
export function canonicalStringify(value) {
  return canonicalStringifyInner(value, new Set(), 0, 64);
}

/**
 * Deterministic 32-bit FNV-1a checksum returned as 8-char lowercase hex.
 */
export function fnv1aHex(input) {
  const str = typeof input === 'string' ? input : canonicalStringify(input);
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function buildClaimKey(parts) {
  if (!isPlainObject(parts)) {
    return { ok: false, reason: 'claim_parts_invalid' };
  }
  // Single-read snapshot of all properties to guard against getter mutation traps
  const rawAct = parts.act;
  const rawFloor = parts.floor;
  const rawSourceType = parts.sourceType;
  const rawSourceId = parts.sourceId;
  const rawRunId = parts.runId;

  const actCheck = validatePositiveInt(rawAct, 99, 'act');
  if (!actCheck.ok) return actCheck;

  const floorCheck = validateNonNegativeInt(rawFloor, 9999, 'floor');
  if (!floorCheck.ok) return floorCheck;

  const stCheck = sanitizeId(rawSourceType, 'sourceType');
  if (!stCheck.ok) return stCheck;
  if (!SOURCE_TYPE_SET.has(stCheck.value)) {
    return { ok: false, reason: 'sourceType_unsupported' };
  }

  const sidCheck = sanitizeId(rawSourceId, 'sourceId');
  if (!sidCheck.ok) return sidCheck;

  // Persistent progression sources (boss/quest/floor first clear) must NOT include runId
  // so town return -> re-entry -> new run cannot double-claim them.
  const isPersistent =
    stCheck.value === 'boss_defeat' ||
    stCheck.value === 'quest_clear' ||
    stCheck.value === 'floor_clear';

  let scopeSegment = 'persistent';
  if (!isPersistent) {
    const runCheck = sanitizeId(rawRunId, 'runId');
    if (!runCheck.ok) return runCheck;
    scopeSegment = `run:${runCheck.value}`;
  }

  const key = `a${actCheck.value}|f${floorCheck.value}|${stCheck.value}|${sidCheck.value}|${scopeSegment}`;
  return {
    ok: true,
    key,
    act: actCheck.value,
    floor: floorCheck.value,
    sourceType: stCheck.value,
    sourceId: sidCheck.value,
    scope: scopeSegment,
    isPersistent,
  };
}

function emptyBalances() {
  const balances = createNullMap();
  for (let i = 0; i < ALLOWED_CURRENCIES.length; i += 1) {
    balances[ALLOWED_CURRENCIES[i]] = 0;
  }
  return balances;
}

export function createRewardLedger(options = {}) {
  const maxEntriesRaw = isPlainObject(options) && options.maxEntries !== undefined
    ? options.maxEntries
    : MAX_LEDGER_ENTRIES;
  const maxCheck = validatePositiveInt(maxEntriesRaw, MAX_LEDGER_ENTRIES, 'maxEntries');
  const maxEntries = maxCheck.ok ? maxCheck.value : MAX_LEDGER_ENTRIES;

  return {
    schemaVersion: LEDGER_SCHEMA_VERSION,
    maxEntries,
    nextSeq: 1,
    balances: emptyBalances(),
    claimsByKey: createNullMap(),
    claimOrder: [],
    entryCount: 0,
  };
}

function normalizeCurrencyAmounts(rawAmounts) {
  if (!isPlainObject(rawAmounts)) {
    return { ok: false, reason: 'amounts_not_object' };
  }
  const keys = Object.keys(rawAmounts);
  if (keys.length === 0) {
    return { ok: false, reason: 'amounts_empty' };
  }
  const normalized = createNullMap();
  let hasPositive = false;

  for (let i = 0; i < keys.length; i += 1) {
    const currency = keys[i];
    if (isForbiddenKey(currency)) {
      return { ok: false, reason: 'currency_forbidden_key' };
    }
    if (!CURRENCY_SET.has(currency)) {
      return { ok: false, reason: 'currency_unsupported' };
    }
    // Single-read of property value
    const rawVal = rawAmounts[currency];
    const amtCheck = validateNonNegativeInt(rawVal, MAX_CURRENCY_AMOUNT, `amount_${currency}`);
    if (!amtCheck.ok) {
      return amtCheck;
    }
    normalized[currency] = amtCheck.value;
    if (amtCheck.value > 0) hasPositive = true;
  }

  if (!hasPositive) {
    return { ok: false, reason: 'amounts_all_zero' };
  }

  return { ok: true, amounts: normalized };
}

/**
 * Atomically records a reward claim if and only if:
 * 1) All inputs pass single-read validation
 * 2) Claim key is not already present (idempotent duplicate block)
 * 3) Ledger capacity is not exceeded
 * 4) No currency balance overflows MAX_SAFE_INTEGER
 *
 * Returns a result object without mutating the ledger on any failure.
 */
export function claimReward(ledger, input) {
  if (!isPlainObject(ledger) || !isPlainObject(ledger.claimsByKey) || !isPlainObject(ledger.balances)) {
    return { ok: false, status: 'invalid_ledger', reason: 'ledger_malformed' };
  }
  if (!isPlainObject(input)) {
    return { ok: false, status: 'rejected', reason: 'input_not_object' };
  }

  // Single-read snapshot of input fields (prevents getter side-effect races)
  const snap = {
    act: input.act,
    floor: input.floor,
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    runId: input.runId,
    amounts: input.amounts,
    tick: input.tick,
  };

  const keyResult = buildClaimKey(snap);
  if (!keyResult.ok) {
    return { ok: false, status: 'rejected', reason: keyResult.reason };
  }

  if (hasOwn(ledger.claimsByKey, keyResult.key)) {
    return {
      ok: false,
      status: 'duplicate_blocked',
      reason: 'claim_already_recorded',
      claimKey: keyResult.key,
    };
  }

  if (ledger.entryCount >= ledger.maxEntries) {
    return {
      ok: false,
      status: 'rejected',
      reason: 'ledger_capacity_exceeded',
      claimKey: keyResult.key,
    };
  }

  const amountsResult = normalizeCurrencyAmounts(snap.amounts);
  if (!amountsResult.ok) {
    return {
      ok: false,
      status: 'rejected',
      reason: amountsResult.reason,
      claimKey: keyResult.key,
    };
  }

  const tickRaw = snap.tick === undefined ? ledger.nextSeq : snap.tick;
  const tickCheck = validateNonNegativeInt(tickRaw, Number.MAX_SAFE_INTEGER, 'tick');
  if (!tickCheck.ok) {
    return { ok: false, status: 'rejected', reason: tickCheck.reason };
  }

  // Overflow check BEFORE mutating anything
  const amountEntries = Object.keys(amountsResult.amounts);
  const nextBalances = createNullMap();
  for (let i = 0; i < ALLOWED_CURRENCIES.length; i += 1) {
    const c = ALLOWED_CURRENCIES[i];
    const current = hasOwn(ledger.balances, c) ? ledger.balances[c] : 0;
    const add = hasOwn(amountsResult.amounts, c) ? amountsResult.amounts[c] : 0;
    if (add > MAX_SAFE_BALANCE - current) {
      return {
        ok: false,
        status: 'rejected',
        reason: `balance_overflow_${c}`,
        claimKey: keyResult.key,
      };
    }
    nextBalances[c] = current + add;
  }

  // Commit atomically
  const recordAmounts = {};
  for (let i = 0; i < amountEntries.length; i += 1) {
    const c = amountEntries[i];
    recordAmounts[c] = amountsResult.amounts[c];
  }

  const entry = Object.freeze({
    seq: ledger.nextSeq,
    claimKey: keyResult.key,
    act: keyResult.act,
    floor: keyResult.floor,
    sourceType: keyResult.sourceType,
    sourceId: keyResult.sourceId,
    scope: keyResult.scope,
    tick: tickCheck.value,
    amounts: Object.freeze(recordAmounts),
  });

  ledger.claimsByKey[keyResult.key] = entry;
  ledger.claimOrder.push(keyResult.key);
  ledger.entryCount += 1;
  ledger.nextSeq += 1;
  for (let i = 0; i < ALLOWED_CURRENCIES.length; i += 1) {
    const c = ALLOWED_CURRENCIES[i];
    ledger.balances[c] = nextBalances[c];
  }

  return {
    ok: true,
    status: 'claimed',
    claimKey: keyResult.key,
    entry,
    balances: getBalancesCopy(ledger),
  };
}

export function getBalancesCopy(ledger) {
  const out = {};
  for (let i = 0; i < ALLOWED_CURRENCIES.length; i += 1) {
    const c = ALLOWED_CURRENCIES[i];
    out[c] = (ledger && ledger.balances && hasOwn(ledger.balances, c)) ? ledger.balances[c] : 0;
  }
  return Object.freeze(out);
}

/**
 * Session state tracking dungeon run epochs, boss defeats, town portal returns,
 * re-entries, and loot/equip/unequip uniqueness conservation.
 */
export function createSessionLedgerState(options = {}) {
  return {
    schemaVersion: LEDGER_SCHEMA_VERSION,
    ledger: createRewardLedger(options),
    location: 'town',
    activeRun: null,
    runCounter: 0,
    epoch: 1,
    defeatedBosses: createNullMap(),
    clearedFloors: createNullMap(),
    inventory: createNullMap(), // itemUid -> { itemUid, templateId, qty: 1, slot, equipped }
    equipped: createNullMap(),  // slot -> itemUid
    lastTownReturnToken: null,
    transitionLog: [],
  };
}

export function beginDungeonRun(session, params) {
  if (!isPlainObject(session) || !isPlainObject(params)) {
    return { ok: false, reason: 'invalid_session_or_params' };
  }
  if (session.location !== 'town') {
    return { ok: false, reason: 'must_start_from_town' };
  }
  const actCheck = validatePositiveInt(params.act, 99, 'act');
  if (!actCheck.ok) return actCheck;

  const floorCheck = validatePositiveInt(params.floor, 9999, 'floor');
  if (!floorCheck.ok) return floorCheck;

  session.runCounter += 1;
  session.epoch += 1;
  const runId = `run_${session.runCounter}_e${session.epoch}`;
  const run = Object.freeze({
    runId,
    epoch: session.epoch,
    act: actCheck.value,
    floor: floorCheck.value,
    status: 'active',
  });
  session.activeRun = run;
  session.location = 'dungeon';
  session.lastTownReturnToken = null;
  session.transitionLog.push({ type: 'begin_run', runId, epoch: session.epoch, act: run.act, floor: run.floor });

  return { ok: true, run };
}

export function recordBossDefeat(session, params) {
  if (!isPlainObject(session) || !isPlainObject(params)) {
    return { ok: false, reason: 'invalid_session_or_params' };
  }
  if (session.location !== 'dungeon' || !session.activeRun) {
    return { ok: false, reason: 'no_active_dungeon_run' };
  }
  const run = session.activeRun;
  if (params.runId !== run.runId || params.epoch !== run.epoch) {
    return { ok: false, reason: 'stale_run_token' };
  }
  const bossCheck = sanitizeId(params.bossId, 'bossId');
  if (!bossCheck.ok) return bossCheck;

  const bossKey = `a${run.act}|f${run.floor}|${bossCheck.value}`;
  if (hasOwn(session.defeatedBosses, bossKey)) {
    return { ok: false, status: 'already_defeated', reason: 'boss_already_defeated', bossKey };
  }

  const rewardRes = claimReward(session.ledger, {
    act: run.act,
    floor: run.floor,
    sourceType: 'boss_defeat',
    sourceId: bossCheck.value,
    runId: run.runId,
    amounts: params.amounts,
    tick: params.tick,
  });

  if (!rewardRes.ok) {
    return rewardRes;
  }

  session.defeatedBosses[bossKey] = Object.freeze({
    bossKey,
    bossId: bossCheck.value,
    act: run.act,
    floor: run.floor,
    defeatedInRunId: run.runId,
    claimKey: rewardRes.claimKey,
  });
  session.clearedFloors[`a${run.act}|f${run.floor}`] = true;
  session.transitionLog.push({ type: 'boss_defeat', runId: run.runId, bossKey, claimKey: rewardRes.claimKey });

  return {
    ok: true,
    status: 'boss_defeated_and_rewarded',
    bossKey,
    claimKey: rewardRes.claimKey,
    balances: rewardRes.balances,
  };
}

export function recordReturnToTown(session, params = {}) {
  if (!isPlainObject(session)) {
    return { ok: false, reason: 'invalid_session' };
  }
  if (session.location !== 'dungeon' || !session.activeRun) {
    return { ok: false, reason: 'not_in_dungeon' };
  }
  const run = session.activeRun;
  if (params.runId !== undefined && params.runId !== run.runId) {
    return { ok: false, reason: 'stale_run_token' };
  }
  if (params.epoch !== undefined && params.epoch !== run.epoch) {
    return { ok: false, reason: 'stale_run_epoch' };
  }

  const returnToken = fnv1aHex(`${run.runId}|${run.epoch}|a${run.act}|f${run.floor}`);
  session.location = 'town';
  session.lastTownReturnToken = Object.freeze({
    token: returnToken,
    act: run.act,
    floor: run.floor,
    fromRunId: run.runId,
    fromEpoch: run.epoch,
  });
  session.activeRun = null;
  session.epoch += 1;
  session.transitionLog.push({ type: 'return_town', fromRunId: run.runId, token: returnToken });

  return { ok: true, status: 'returned_to_town', returnToken: session.lastTownReturnToken };
}

export function reenterFloor(session, params) {
  if (!isPlainObject(session) || !isPlainObject(params)) {
    return { ok: false, reason: 'invalid_session_or_params' };
  }
  if (session.location !== 'town') {
    return { ok: false, reason: 'must_reenter_from_town' };
  }
  if (!session.lastTownReturnToken) {
    return { ok: false, reason: 'no_return_portal_token' };
  }
  const saved = session.lastTownReturnToken;
  if (params.token !== saved.token) {
    return { ok: false, reason: 'return_token_mismatch' };
  }
  if (params.act !== saved.act || params.floor !== saved.floor) {
    return { ok: false, reason: 'reenter_floor_mismatch' };
  }

  // Start a new run epoch on the same floor; persistent rewards remain locked in ledger.
  session.runCounter += 1;
  session.epoch += 1;
  const runId = `run_${session.runCounter}_e${session.epoch}`;
  const run = Object.freeze({
    runId,
    epoch: session.epoch,
    act: saved.act,
    floor: saved.floor,
    status: 'reentered',
    previousRunId: saved.fromRunId,
  });
  session.activeRun = run;
  session.location = 'dungeon';
  session.lastTownReturnToken = null;
  session.transitionLog.push({ type: 'reenter_floor', runId, act: run.act, floor: run.floor, previousRunId: saved.fromRunId });

  return { ok: true, status: 'reentered', run };
}

export function addLootItem(session, item) {
  if (!isPlainObject(session) || !isPlainObject(item)) {
    return { ok: false, reason: 'invalid_session_or_item' };
  }
  const uidCheck = sanitizeId(item.itemUid, 'itemUid');
  if (!uidCheck.ok) return uidCheck;

  const tplCheck = sanitizeId(item.templateId, 'templateId');
  if (!tplCheck.ok) return tplCheck;

  const slotCheck = sanitizeId(item.slot, 'slot');
  if (!slotCheck.ok) return slotCheck;
  if (!EQUIP_SLOT_SET.has(slotCheck.value)) {
    return { ok: false, reason: 'equip_slot_unsupported' };
  }

  const qtyRaw = item.qty === undefined ? 1 : item.qty;
  const qtyCheck = validatePositiveInt(qtyRaw, 1, 'qty');
  if (!qtyCheck.ok) return qtyCheck;

  if (hasOwn(session.inventory, uidCheck.value)) {
    return { ok: false, status: 'duplicate_blocked', reason: 'item_uid_already_exists' };
  }

  const record = {
    itemUid: uidCheck.value,
    templateId: tplCheck.value,
    slot: slotCheck.value,
    qty: 1,
    equipped: false,
  };
  session.inventory[uidCheck.value] = record;
  return { ok: true, status: 'loot_added', item: Object.freeze({ ...record }) };
}

export function equipItem(session, itemUid) {
  if (!isPlainObject(session)) {
    return { ok: false, reason: 'invalid_session' };
  }
  const uidCheck = sanitizeId(itemUid, 'itemUid');
  if (!uidCheck.ok) return uidCheck;

  if (!hasOwn(session.inventory, uidCheck.value)) {
    return { ok: false, reason: 'item_not_in_inventory' };
  }
  const item = session.inventory[uidCheck.value];
  if (item.equipped) {
    return { ok: false, status: 'noop_already_equipped', reason: 'item_already_equipped' };
  }

  const prevUid = hasOwn(session.equipped, item.slot) ? session.equipped[item.slot] : null;
  if (prevUid !== null && hasOwn(session.inventory, prevUid)) {
    session.inventory[prevUid].equipped = false;
  }
  session.equipped[item.slot] = item.itemUid;
  item.equipped = true;

  return {
    ok: true,
    status: 'equipped',
    slot: item.slot,
    itemUid: item.itemUid,
    replacedItemUid: prevUid,
  };
}

export function unequipSlot(session, slot) {
  if (!isPlainObject(session)) {
    return { ok: false, reason: 'invalid_session' };
  }
  const slotCheck = sanitizeId(slot, 'slot');
  if (!slotCheck.ok) return slotCheck;
  if (!EQUIP_SLOT_SET.has(slotCheck.value)) {
    return { ok: false, reason: 'equip_slot_unsupported' };
  }
  if (!hasOwn(session.equipped, slotCheck.value)) {
    return { ok: false, status: 'noop_empty_slot', reason: 'slot_empty' };
  }
  const uid = session.equipped[slotCheck.value];
  delete session.equipped[slotCheck.value];
  if (hasOwn(session.inventory, uid)) {
    session.inventory[uid].equipped = false;
  }
  return { ok: true, status: 'unequipped', slot: slotCheck.value, itemUid: uid };
}

/**
 * Deterministic save snapshot export with schema version and FNV-1a checksum.
 */
export function exportLedgerSnapshot(session) {
  if (!isPlainObject(session) || !isPlainObject(session.ledger)) {
    return { ok: false, reason: 'invalid_session' };
  }
  const entries = [];
  for (let i = 0; i < session.ledger.claimOrder.length; i += 1) {
    const k = session.ledger.claimOrder[i];
    const e = session.ledger.claimsByKey[k];
    if (e) {
      entries.push({
        seq: e.seq,
        claimKey: e.claimKey,
        act: e.act,
        floor: e.floor,
        sourceType: e.sourceType,
        sourceId: e.sourceId,
        scope: e.scope,
        tick: e.tick,
        amounts: { ...e.amounts },
      });
    }
  }

  const invList = Object.keys(session.inventory)
    .sort()
    .map((uid) => {
      const it = session.inventory[uid];
      return {
        itemUid: it.itemUid,
        templateId: it.templateId,
        slot: it.slot,
        qty: it.qty,
        equipped: Boolean(it.equipped),
      };
    });

  const equippedMap = {};
  const eqKeys = Object.keys(session.equipped).sort();
  for (let i = 0; i < eqKeys.length; i += 1) {
    equippedMap[eqKeys[i]] = session.equipped[eqKeys[i]];
  }

  const payload = {
    schemaVersion: LEDGER_SCHEMA_VERSION,
    balances: {
      gold: session.ledger.balances.gold,
      salt_shards: session.ledger.balances.salt_shards,
      guild_tokens: session.ledger.balances.guild_tokens,
    },
    entries,
    location: session.location,
    activeRun: session.activeRun ? { ...session.activeRun } : null,
    runCounter: session.runCounter,
    epoch: session.epoch,
    defeatedBosses: Object.keys(session.defeatedBosses).sort(),
    clearedFloors: Object.keys(session.clearedFloors).sort(),
    inventory: invList,
    equipped: equippedMap,
    lastTownReturnToken: session.lastTownReturnToken ? { ...session.lastTownReturnToken } : null,
  };

  const checksum = fnv1aHex(payload);
  return {
    ok: true,
    snapshot: {
      schemaVersion: LEDGER_SCHEMA_VERSION,
      checksum,
      payload,
    },
    json: JSON.stringify({
      schemaVersion: LEDGER_SCHEMA_VERSION,
      checksum,
      payload,
    }),
  };
}

function sanitizeSnapshotInner(raw, state, depth) {
  if (raw === null) return { ok: true, value: null };
  const t = typeof raw;
  if (t === 'boolean') return { ok: true, value: raw };
  if (t === 'string') {
    if (raw.length > MAX_SNAPSHOT_STRING_LENGTH) return { ok: false, reason: 'snapshot_string_too_long' };
    return { ok: true, value: raw };
  }
  if (t === 'number') {
    if (!Number.isFinite(raw)) return { ok: false, reason: 'snapshot_number_not_finite' };
    return { ok: true, value: raw };
  }
  if (t !== 'object') return { ok: false, reason: 'snapshot_unsupported_value_type' };
  if (depth > MAX_SNAPSHOT_DEPTH) return { ok: false, reason: 'snapshot_too_deep' };
  state.nodes += 1;
  if (state.nodes > MAX_SNAPSHOT_NODES) return { ok: false, reason: 'snapshot_too_large' };
  if (state.seen.has(raw)) return { ok: false, reason: 'snapshot_cyclic' };
  state.seen.add(raw);
  try {
    if (Object.getOwnPropertySymbols(raw).length > 0) {
      return { ok: false, reason: 'snapshot_symbol_key' };
    }
    if (Array.isArray(raw)) {
      const len = raw.length;
      if (!Number.isSafeInteger(len) || len < 0 || len > MAX_SNAPSHOT_NODES) {
        return { ok: false, reason: 'snapshot_array_too_long' };
      }
      const names = Object.getOwnPropertyNames(raw);
      let indexCount = 0;
      for (let i = 0; i < names.length; i += 1) {
        const n = names[i];
        if (n === 'length') continue;
        const idx = Number(n);
        if (!Number.isInteger(idx) || idx < 0 || idx >= len || String(idx) !== n) {
          return { ok: false, reason: 'snapshot_array_extra_properties' };
        }
        indexCount += 1;
      }
      if (indexCount !== len) return { ok: false, reason: 'snapshot_array_hole_or_accessor' };
      const out = [];
      for (let i = 0; i < len; i += 1) {
        const d = Object.getOwnPropertyDescriptor(raw, i);
        if (!d || !('value' in d)) return { ok: false, reason: 'snapshot_array_hole_or_accessor' };
        const r = sanitizeSnapshotInner(d.value, state, depth + 1);
        if (!r.ok) return r;
        out.push(r.value);
      }
      return { ok: true, value: out };
    }
    const proto = Object.getPrototypeOf(raw);
    if (proto !== Object.prototype && proto !== null) {
      return { ok: false, reason: 'snapshot_non_plain_object' };
    }
    const keys = Object.keys(raw);
    const out = {};
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      if (isForbiddenKey(k)) return { ok: false, reason: 'snapshot_forbidden_key' };
      // Descriptor-only read: getters/setters are rejected without being invoked.
      const d = Object.getOwnPropertyDescriptor(raw, k);
      if (!d || !('value' in d)) return { ok: false, reason: 'snapshot_accessor_property' };
      const r = sanitizeSnapshotInner(d.value, state, depth + 1);
      if (!r.ok) return r;
      out[k] = r.value;
    }
    return { ok: true, value: out };
  } finally {
    state.seen.delete(raw);
  }
}

function sanitizeSnapshotValue(raw) {
  return sanitizeSnapshotInner(raw, { nodes: 0, seen: new Set() }, 0);
}

function rejectSnapshot(reason, extra, partialRequested) {
  return {
    ...(extra || {}),
    ok: false,
    status: 'rejected_corrupt',
    reason,
    session: null,
    partialRecoveryRequested: partialRequested === true,
    partialRecoveryHonored: false,
  };
}

function amountsEqual(a, b) {
  if (!isPlainObject(a) || !isPlainObject(b)) return false;
  const ak = Object.keys(a);
  const bk = Object.keys(b);
  if (ak.length !== bk.length) return false;
  for (let i = 0; i < ak.length; i += 1) {
    const k = ak[i];
    if (!hasOwn(b, k) || a[k] !== b[k]) return false;
  }
  return true;
}

function parseBossKey(key) {
  if (typeof key !== 'string' || key.length > MAX_ID_LENGTH * 2) return null;
  const m = BOSS_KEY_RE.exec(key);
  if (!m) return null;
  const act = Number(m[1]);
  const floor = Number(m[2]);
  if (!Number.isSafeInteger(act) || act < 1 || act > 99) return null;
  if (!Number.isSafeInteger(floor) || floor < 1 || floor > 9999) return null;
  const idCheck = sanitizeId(m[3], 'bossId');
  if (!idCheck.ok) return null;
  return {
    act,
    floor,
    bossId: idCheck.value,
    bossKey: key,
    claimKey: `a${act}|f${floor}|boss_defeat|${idCheck.value}|persistent`,
  };
}

function parseFloorKey(key) {
  if (typeof key !== 'string' || key.length > MAX_ID_LENGTH) return null;
  const m = FLOOR_KEY_RE.exec(key);
  if (!m) return null;
  const act = Number(m[1]);
  const floor = Number(m[2]);
  if (!Number.isSafeInteger(act) || act < 1 || act > 99) return null;
  if (!Number.isSafeInteger(floor) || floor < 1 || floor > 9999) return null;
  return { act, floor };
}

/**
 * Validates every restored boundary before a session is constructed.
 * Returns a reason string on the first violation, or null when the payload shape is sound.
 */
function validateSnapshotPayload(payload) {
  if (!isPlainObject(payload)) return 'payload_not_object';
  if (payload.schemaVersion !== LEDGER_SCHEMA_VERSION) return 'payload_schema_mismatch';
  const pKeys = Object.keys(payload);
  for (let i = 0; i < PAYLOAD_KEYS.length; i += 1) {
    if (!hasOwn(payload, PAYLOAD_KEYS[i])) return `payload_missing_${PAYLOAD_KEYS[i]}`;
  }
  if (pKeys.length !== PAYLOAD_KEYS.length) return 'payload_unknown_key';
  for (let i = 0; i < pKeys.length; i += 1) {
    if (!PAYLOAD_KEY_SET.has(pKeys[i])) return 'payload_unknown_key';
  }

  if (!isPlainObject(payload.balances)) return 'balances_invalid';
  const bKeys = Object.keys(payload.balances);
  if (bKeys.length !== ALLOWED_CURRENCIES.length) return 'balances_currency_set_invalid';
  for (let i = 0; i < bKeys.length; i += 1) {
    if (!CURRENCY_SET.has(bKeys[i])) return 'balances_unknown_currency';
  }
  for (let i = 0; i < ALLOWED_CURRENCIES.length; i += 1) {
    const c = ALLOWED_CURRENCIES[i];
    const chk = validateNonNegativeInt(payload.balances[c], MAX_SAFE_BALANCE, `balance_${c}`);
    if (!chk.ok) return chk.reason;
  }

  if (!Array.isArray(payload.entries)) return 'entries_not_array';
  if (payload.entries.length > MAX_LEDGER_ENTRIES) return 'entries_too_many';

  const rcCheck = validateNonNegativeInt(payload.runCounter, Number.MAX_SAFE_INTEGER, 'runCounter');
  if (!rcCheck.ok) return rcCheck.reason;
  const epCheck = validatePositiveInt(payload.epoch, Number.MAX_SAFE_INTEGER, 'epoch');
  if (!epCheck.ok) return epCheck.reason;

  if (payload.location !== 'town' && payload.location !== 'dungeon') return 'location_invalid';

  if (payload.location === 'town') {
    if (payload.activeRun !== null) return 'town_with_active_run';
  } else {
    const ar = payload.activeRun;
    if (!isPlainObject(ar)) return 'dungeon_without_active_run';
    const aKeys = Object.keys(ar);
    for (let i = 0; i < aKeys.length; i += 1) {
      if (!ACTIVE_RUN_KEY_SET.has(aKeys[i])) return 'active_run_unknown_key';
    }
    const requiredRunFields = ['runId', 'epoch', 'act', 'floor', 'status'];
    for (let i = 0; i < requiredRunFields.length; i += 1) {
      if (!hasOwn(ar, requiredRunFields[i])) return `active_run_missing_${requiredRunFields[i]}`;
    }
    if (ar.status !== 'active' && ar.status !== 'reentered') return 'active_run_status_invalid';
    const arEpochCheck = validatePositiveInt(ar.epoch, Number.MAX_SAFE_INTEGER, 'activeRun_epoch');
    if (!arEpochCheck.ok) return arEpochCheck.reason;
    const arActCheck = validatePositiveInt(ar.act, 99, 'activeRun_act');
    if (!arActCheck.ok) return arActCheck.reason;
    const arFloorCheck = validatePositiveInt(ar.floor, 9999, 'activeRun_floor');
    if (!arFloorCheck.ok) return arFloorCheck.reason;
    if (typeof ar.runId !== 'string' || ar.runId.length > MAX_ID_LENGTH || !RUN_ID_RE.test(ar.runId)) {
      return 'active_run_id_invalid';
    }
    if (ar.epoch !== payload.epoch) return 'active_run_epoch_mismatch';
    if (payload.runCounter < 1) return 'active_run_without_run_counter';
    if (ar.runId !== `run_${payload.runCounter}_e${payload.epoch}`) return 'active_run_id_mismatch';
    if (ar.status === 'active') {
      if (hasOwn(ar, 'previousRunId')) return 'active_run_unexpected_previous';
    } else {
      if (typeof ar.previousRunId !== 'string' || ar.previousRunId.length > MAX_ID_LENGTH || !RUN_ID_RE.test(ar.previousRunId)) {
        return 'active_run_previous_invalid';
      }
      if (payload.runCounter < 2 || payload.epoch < 3) return 'active_run_previous_mismatch';
      if (ar.previousRunId !== `run_${payload.runCounter - 1}_e${payload.epoch - 2}`) {
        return 'active_run_previous_mismatch';
      }
    }
  }

  if (payload.location === 'dungeon') {
    if (payload.lastTownReturnToken !== null) return 'dungeon_with_town_return_token';
  } else if (payload.lastTownReturnToken !== null) {
    const tk = payload.lastTownReturnToken;
    if (!isPlainObject(tk)) return 'return_token_invalid';
    const tKeys = Object.keys(tk);
    for (let i = 0; i < tKeys.length; i += 1) {
      if (!TOKEN_KEY_SET.has(tKeys[i])) return 'return_token_unknown_key';
    }
    const requiredTokenFields = ['token', 'act', 'floor', 'fromRunId', 'fromEpoch'];
    for (let i = 0; i < requiredTokenFields.length; i += 1) {
      if (!hasOwn(tk, requiredTokenFields[i])) return `return_token_missing_${requiredTokenFields[i]}`;
    }
    const tActCheck = validatePositiveInt(tk.act, 99, 'token_act');
    if (!tActCheck.ok) return tActCheck.reason;
    const tFloorCheck = validatePositiveInt(tk.floor, 9999, 'token_floor');
    if (!tFloorCheck.ok) return tFloorCheck.reason;
    const tEpochCheck = validatePositiveInt(tk.fromEpoch, Number.MAX_SAFE_INTEGER, 'token_fromEpoch');
    if (!tEpochCheck.ok) return tEpochCheck.reason;
    if (typeof tk.fromRunId !== 'string' || tk.fromRunId.length > MAX_ID_LENGTH || !RUN_ID_RE.test(tk.fromRunId)) {
      return 'return_token_runid_invalid';
    }
    if (typeof tk.token !== 'string' || !TOKEN_RE.test(tk.token)) return 'return_token_format_invalid';
    if (tk.fromEpoch !== payload.epoch - 1) return 'return_token_epoch_mismatch';
    if (payload.runCounter < 1) return 'return_token_without_run';
    if (tk.fromRunId !== `run_${payload.runCounter}_e${tk.fromEpoch}`) return 'return_token_runid_mismatch';
    const expectedToken = fnv1aHex(`${tk.fromRunId}|${tk.fromEpoch}|a${tk.act}|f${tk.floor}`);
    if (tk.token !== expectedToken) return 'return_token_checksum_mismatch';
  }

  if (!Array.isArray(payload.defeatedBosses)) return 'defeatedBosses_not_array';
  if (payload.defeatedBosses.length > MAX_LEDGER_ENTRIES) return 'defeatedBosses_too_many';
  for (let i = 0; i < payload.defeatedBosses.length; i += 1) {
    if (typeof payload.defeatedBosses[i] !== 'string' || !parseBossKey(payload.defeatedBosses[i])) {
      return `defeated_boss_key_invalid_${i}`;
    }
  }

  if (!Array.isArray(payload.clearedFloors)) return 'clearedFloors_not_array';
  if (payload.clearedFloors.length > MAX_LEDGER_ENTRIES) return 'clearedFloors_too_many';
  for (let i = 0; i < payload.clearedFloors.length; i += 1) {
    if (typeof payload.clearedFloors[i] !== 'string' || !parseFloorKey(payload.clearedFloors[i])) {
      return `cleared_floor_key_invalid_${i}`;
    }
  }

  if (!Array.isArray(payload.inventory)) return 'inventory_not_array';
  if (payload.inventory.length > MAX_INVENTORY_ITEMS) return 'inventory_too_many';
  for (let i = 0; i < payload.inventory.length; i += 1) {
    const it = payload.inventory[i];
    if (!isPlainObject(it)) return `inventory_${i}_not_object`;
    const iKeys = Object.keys(it);
    if (iKeys.length !== INV_ITEM_KEY_SET.size) return `inventory_${i}_shape_invalid`;
    for (let j = 0; j < iKeys.length; j += 1) {
      if (!INV_ITEM_KEY_SET.has(iKeys[j])) return `inventory_${i}_shape_invalid`;
    }
    if (typeof it.equipped !== 'boolean') return `inventory_${i}_equipped_not_boolean`;
    if (it.qty !== 1) return `inventory_${i}_qty_invalid`;
  }

  if (!isPlainObject(payload.equipped)) return 'equipped_not_object';
  const eqKeys = Object.keys(payload.equipped);
  for (let i = 0; i < eqKeys.length; i += 1) {
    const slot = eqKeys[i];
    if (!EQUIP_SLOT_SET.has(slot)) return `equip_slot_invalid_${slot}`;
    const uidCheck = sanitizeId(payload.equipped[slot], 'itemUid');
    if (!uidCheck.ok) return `equip_uid_invalid_${slot}`;
  }

  return null;
}

/**
 * Validates and restores a serialized snapshot (FAIL-CLOSED / reset on corruption).
 *
 * Security contract:
 * - Input is sanitized into a fresh descriptor-safe, cycle-free, size-bounded copy before
 *   hashing (no getter execution, no prototype tricks, bounded JSON length/depth/nodes).
 * - Checksum (FNV-1a) is corruption detection only, NOT authentication. Any mismatch rejects.
 * - Partial recovery is removed: `options.allowPartialRecovery` is NEVER honored. A snapshot
 *   with a checksum mismatch, tampered entry, duplicate/malformed record or out-of-bound
 *   metadata is rejected in full (`ok: false, status: 'rejected_corrupt', session: null`),
 *   so the caller resets the old save instead of re-crediting untrusted entries.
 * - Every run/epoch/act/floor/location/token/lock/inventory/ledger field is validated
 *   against strict boundaries and replayed from fresh ledger entries; reconstructed
 *   balances must equal the saved balances exactly.
 */
export function importLedgerSnapshot(rawInput, options = {}) {
  let partialRequested = false;
  try {
    partialRequested = isPlainObject(options) && Boolean(options.allowPartialRecovery);
    let parsed = rawInput;
    if (typeof rawInput === 'string') {
      if (rawInput.length === 0) return rejectSnapshot('json_parse_failed', null, partialRequested);
      if (rawInput.length > MAX_SNAPSHOT_JSON_LENGTH) {
        return rejectSnapshot('snapshot_json_too_large', null, partialRequested);
      }
      try {
        parsed = JSON.parse(rawInput);
      } catch {
        return rejectSnapshot('json_parse_failed', null, partialRequested);
      }
    }

    const sanitized = sanitizeSnapshotValue(parsed);
    if (!sanitized.ok) return rejectSnapshot(sanitized.reason, null, partialRequested);
    const snap = sanitized.value;

    if (!isPlainObject(snap)) return rejectSnapshot('snapshot_not_object', null, partialRequested);
    const topKeys = Object.keys(snap);
    for (let i = 0; i < topKeys.length; i += 1) {
      if (!SNAPSHOT_TOP_KEY_SET.has(topKeys[i])) return rejectSnapshot('snapshot_unknown_key', null, partialRequested);
    }
    if (snap.schemaVersion !== LEDGER_SCHEMA_VERSION) {
      return rejectSnapshot('schema_version_mismatch', null, partialRequested);
    }
    if (!isPlainObject(snap.payload) || typeof snap.checksum !== 'string') {
      return rejectSnapshot('missing_payload_or_checksum', null, partialRequested);
    }

    const expectedChecksum = fnv1aHex(snap.payload);
    if (snap.checksum !== expectedChecksum) {
      return rejectSnapshot(
        'checksum_mismatch',
        { expectedChecksum, actualChecksum: snap.checksum },
        partialRequested,
      );
    }

    const payload = snap.payload;
    const payloadReason = validateSnapshotPayload(payload);
    if (payloadReason) return rejectSnapshot(payloadReason, null, partialRequested);

    const session = createSessionLedgerState(options);
    const bossClaimFloors = new Set();

    // Replay ledger entries all-or-nothing: any invalid, duplicate or mismatched record rejects.
    for (let i = 0; i < payload.entries.length; i += 1) {
      const rawEntry = payload.entries[i];
      if (!isPlainObject(rawEntry)) return rejectSnapshot(`entry_${i}_not_object`, null, partialRequested);
      const eKeys = Object.keys(rawEntry);
      if (eKeys.length !== ENTRY_KEY_SET.size) return rejectSnapshot(`entry_${i}_shape_invalid`, null, partialRequested);
      for (let j = 0; j < eKeys.length; j += 1) {
        if (!ENTRY_KEY_SET.has(eKeys[j])) return rejectSnapshot(`entry_${i}_shape_invalid`, null, partialRequested);
      }

      let runId;
      if (rawEntry.scope === 'persistent') {
        runId = undefined;
      } else if (typeof rawEntry.scope === 'string' && rawEntry.scope.startsWith('run:')) {
        const runCheck = sanitizeId(rawEntry.scope.slice(4), 'runId');
        if (!runCheck.ok) return rejectSnapshot(`entry_${i}_${runCheck.reason}`, null, partialRequested);
        runId = runCheck.value;
      } else {
        return rejectSnapshot(`entry_${i}_scope_invalid`, null, partialRequested);
      }

      const res = claimReward(session.ledger, {
        act: rawEntry.act,
        floor: rawEntry.floor,
        sourceType: rawEntry.sourceType,
        sourceId: rawEntry.sourceId,
        runId,
        amounts: rawEntry.amounts,
        tick: rawEntry.tick,
      });
      if (!res.ok) return rejectSnapshot(`entry_${i}_${res.reason}`, null, partialRequested);

      const entry = res.entry;
      if (
        rawEntry.seq !== entry.seq ||
        rawEntry.claimKey !== entry.claimKey ||
        rawEntry.scope !== entry.scope ||
        rawEntry.tick !== entry.tick ||
        rawEntry.act !== entry.act ||
        rawEntry.floor !== entry.floor ||
        rawEntry.sourceType !== entry.sourceType ||
        rawEntry.sourceId !== entry.sourceId ||
        !amountsEqual(rawEntry.amounts, entry.amounts)
      ) {
        return rejectSnapshot(`entry_${i}_record_mismatch`, null, partialRequested);
      }
      if (entry.sourceType === 'boss_defeat') {
        bossClaimFloors.add(`a${entry.act}|f${entry.floor}`);
      }
    }

    // Reconstructed balances must equal saved balances exactly (no inflation, no drift).
    for (let i = 0; i < ALLOWED_CURRENCIES.length; i += 1) {
      const c = ALLOWED_CURRENCIES[i];
      if (payload.balances[c] !== session.ledger.balances[c]) {
        return rejectSnapshot(
          `balance_mismatch_${c}`,
          { savedBalance: payload.balances[c], rebuiltBalance: session.ledger.balances[c] },
          partialRequested,
        );
      }
    }

    // Progression locks are restored only when backed by an existing ledger receipt.
    for (let i = 0; i < payload.defeatedBosses.length; i += 1) {
      const parsedBoss = parseBossKey(payload.defeatedBosses[i]);
      if (!parsedBoss) return rejectSnapshot(`defeated_boss_key_invalid_${i}`, null, partialRequested);
      if (!hasOwn(session.ledger.claimsByKey, parsedBoss.claimKey)) {
        return rejectSnapshot(`defeated_boss_without_receipt_${i}`, null, partialRequested);
      }
      if (hasOwn(session.defeatedBosses, parsedBoss.bossKey)) {
        return rejectSnapshot(`defeated_boss_duplicate_${i}`, null, partialRequested);
      }
      session.defeatedBosses[parsedBoss.bossKey] = Object.freeze({
        bossKey: parsedBoss.bossKey,
        bossId: parsedBoss.bossId,
        act: parsedBoss.act,
        floor: parsedBoss.floor,
        claimKey: parsedBoss.claimKey,
        restored: true,
      });
    }

    for (let i = 0; i < payload.clearedFloors.length; i += 1) {
      const fk = payload.clearedFloors[i];
      if (!parseFloorKey(fk)) return rejectSnapshot(`cleared_floor_key_invalid_${i}`, null, partialRequested);
      if (!bossClaimFloors.has(fk)) {
        return rejectSnapshot(`cleared_floor_without_receipt_${i}`, null, partialRequested);
      }
      if (hasOwn(session.clearedFloors, fk)) {
        return rejectSnapshot(`cleared_floor_duplicate_${i}`, null, partialRequested);
      }
      session.clearedFloors[fk] = true;
    }

    // Inventory & equipment: strict bijection, no duplicates, equipped flags must agree.
    const invEquippedFlag = new Map();
    for (let i = 0; i < payload.inventory.length; i += 1) {
      const it = payload.inventory[i];
      const addRes = addLootItem(session, {
        itemUid: it.itemUid,
        templateId: it.templateId,
        slot: it.slot,
        qty: 1,
      });
      if (!addRes.ok) return rejectSnapshot(`inventory_${i}_${addRes.reason}`, null, partialRequested);
      invEquippedFlag.set(it.itemUid, it.equipped);
    }

    const eqSlots = Object.keys(payload.equipped).sort();
    for (let i = 0; i < eqSlots.length; i += 1) {
      const slot = eqSlots[i];
      const eqRes = equipItem(session, payload.equipped[slot]);
      if (!eqRes.ok) return rejectSnapshot(`equip_${slot}_${eqRes.reason}`, null, partialRequested);
      if (eqRes.slot !== slot) return rejectSnapshot(`equip_slot_mismatch_${slot}`, null, partialRequested);
    }

    for (const [uid, declaredEquipped] of invEquippedFlag) {
      const it = session.inventory[uid];
      const actualEquipped = hasOwn(session.equipped, it.slot) && session.equipped[it.slot] === uid;
      if (declaredEquipped !== actualEquipped) {
        return rejectSnapshot(`inventory_equipped_flag_mismatch_${uid}`, null, partialRequested);
      }
    }

    // Metadata was fully boundary-validated above; copy only the known fields.
    session.runCounter = payload.runCounter;
    session.epoch = payload.epoch;
    if (payload.location === 'dungeon') {
      const ar = payload.activeRun;
      session.location = 'dungeon';
      session.activeRun = Object.freeze({
        runId: ar.runId,
        epoch: ar.epoch,
        act: ar.act,
        floor: ar.floor,
        status: ar.status,
        ...(ar.status === 'reentered' ? { previousRunId: ar.previousRunId } : {}),
      });
      session.lastTownReturnToken = null;
    } else {
      session.location = 'town';
      session.activeRun = null;
      const tk = payload.lastTownReturnToken;
      session.lastTownReturnToken = tk === null
        ? null
        : Object.freeze({
          token: tk.token,
          act: tk.act,
          floor: tk.floor,
          fromRunId: tk.fromRunId,
          fromEpoch: tk.fromEpoch,
        });
    }

    const audit = auditLedgerConsistency(session);
    if (!audit.ok) return rejectSnapshot('restored_invariant_failed', { errors: audit.errors }, partialRequested);

    return {
      ok: true,
      status: 'ok',
      checksumValid: true,
      policy: RECOVERY_POLICY.mode,
      partialRecoveryRequested: partialRequested,
      partialRecoveryHonored: false,
      duplicateDropped: 0,
      quarantined: [],
      session,
      balances: getBalancesCopy(session.ledger),
    };
  } catch (err) {
    return rejectSnapshot(
      'snapshot_unreadable',
      { errorCode: err && typeof err.code === 'string' ? err.code : undefined },
      partialRequested,
    );
  }
}

/**
 * Verifies conservation & consistency invariants across ledger, inventory, and equipment.
 */
export function auditLedgerConsistency(session) {
  const errors = [];
  if (!isPlainObject(session) || !isPlainObject(session.ledger)) {
    return { ok: false, errors: ['invalid_session_or_ledger'] };
  }

  const ledger = session.ledger;
  const recomputed = emptyBalances();
  const seenKeys = new Set();

  if (ledger.claimOrder.length !== ledger.entryCount) {
    errors.push('entry_count_mismatch');
  }

  for (let i = 0; i < ledger.claimOrder.length; i += 1) {
    const key = ledger.claimOrder[i];
    if (seenKeys.has(key)) {
      errors.push(`duplicate_claim_key_in_order:${key}`);
      continue;
    }
    seenKeys.add(key);
    const entry = ledger.claimsByKey[key];
    if (!entry) {
      errors.push(`missing_claim_entry:${key}`);
      continue;
    }
    const amtKeys = Object.keys(entry.amounts);
    for (let j = 0; j < amtKeys.length; j += 1) {
      const c = amtKeys[j];
      const v = entry.amounts[c];
      if (!CURRENCY_SET.has(c) || typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0) {
        errors.push(`invalid_entry_amount:${key}:${c}`);
        continue;
      }
      recomputed[c] += v;
    }
  }

  for (let i = 0; i < ALLOWED_CURRENCIES.length; i += 1) {
    const c = ALLOWED_CURRENCIES[i];
    const actual = ledger.balances[c];
    if (typeof actual !== 'number' || !Number.isSafeInteger(actual) || actual < 0) {
      errors.push(`invalid_balance:${c}`);
    } else if (actual !== recomputed[c]) {
      errors.push(`balance_drift:${c}:actual=${actual}:expected=${recomputed[c]}`);
    }
  }

  // Equipment <-> inventory bijection check
  const equippedUids = new Set();
  const eqSlots = Object.keys(session.equipped);
  for (let i = 0; i < eqSlots.length; i += 1) {
    const slot = eqSlots[i];
    const uid = session.equipped[slot];
    if (equippedUids.has(uid)) {
      errors.push(`item_equipped_twice:${uid}`);
    }
    equippedUids.add(uid);
    const invItem = session.inventory[uid];
    if (!invItem) {
      errors.push(`equipped_item_missing_from_inventory:${uid}`);
    } else if (invItem.slot !== slot) {
      errors.push(`equipped_slot_mismatch:${uid}:${invItem.slot}:${slot}`);
    } else if (!invItem.equipped) {
      errors.push(`equipped_flag_false:${uid}`);
    }
  }

  const invUids = Object.keys(session.inventory);
  for (let i = 0; i < invUids.length; i += 1) {
    const uid = invUids[i];
    const it = session.inventory[uid];
    if (it.qty !== 1) {
      errors.push(`invalid_item_qty:${uid}:${it.qty}`);
    }
    if (it.equipped && session.equipped[it.slot] !== uid) {
      errors.push(`inventory_equipped_orphan:${uid}`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    entryCount: ledger.entryCount,
    balances: getBalancesCopy(ledger),
    inventoryCount: invUids.length,
    equippedCount: eqSlots.length,
  };
}
