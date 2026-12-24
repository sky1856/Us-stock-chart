/**
 * Pure standalone reward ledger, return/re-entry, loot/equip consistency,
 * and save snapshot recovery contract for Dark Salt (Act 2 / multi-floor QA).
 *
 * Isolation guarantees:
 * - Zero imports / zero external dependencies
 * - Zero Math.random usage (deterministic FNV-1a canonical checksum + Mulberry32 helper)
 * - No mutation of existing runtime core files or CHOCO autoplay wiring
 */

export const CONTRACT_META = Object.freeze({
  id: 'gemini_reward_ledger_contract_v1',
  schemaVersion: 1,
  scope: 'standalone_contract_not_runtime_wired',
  runtimeVerified: false,
  imports: 0,
  externalDeps: 0,
});

export const LEDGER_SCHEMA_VERSION = 1;
export const MAX_LEDGER_ENTRIES = 10000;
export const MAX_CURRENCY_AMOUNT = 1_000_000_000;
export const MAX_SAFE_BALANCE = Number.MAX_SAFE_INTEGER;
export const MAX_ID_LENGTH = 128;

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

/**
 * Canonical JSON serialization with sorted object keys for deterministic hashing.
 */
export function canonicalStringify(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map((item) => canonicalStringify(item)).join(',') + ']';
  }
  const keys = Object.keys(value).sort();
  const parts = [];
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    if (value[k] !== undefined) {
      parts.push(JSON.stringify(k) + ':' + canonicalStringify(value[k]));
    }
  }
  return '{' + parts.join(',') + '}';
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

/**
 * Validates and restores a serialized snapshot.
 * Never silently grants extra currency on corruption/tampering:
 * - Parses JSON safely
 * - Rejects schema version mismatch
 * - Detects checksum tampering
 * - Optional allowPartialRecovery rebuilds balances strictly from unique valid entries
 *   (ignoring tampered claimed totals so no double-payout or inflation can occur).
 */
export function importLedgerSnapshot(rawInput, options = {}) {
  const allowPartialRecovery = Boolean(isPlainObject(options) && options.allowPartialRecovery);

  let parsed = rawInput;
  if (typeof rawInput === 'string') {
    try {
      parsed = JSON.parse(rawInput);
    } catch {
      return {
        ok: false,
        status: 'rejected_corrupt',
        reason: 'json_parse_failed',
        session: null,
      };
    }
  }

  if (!isPlainObject(parsed)) {
    return {
      ok: false,
      status: 'rejected_corrupt',
      reason: 'snapshot_not_object',
      session: null,
    };
  }

  if (parsed.schemaVersion !== LEDGER_SCHEMA_VERSION) {
    return {
      ok: false,
      status: 'rejected_corrupt',
      reason: 'schema_version_mismatch',
      session: null,
    };
  }

  if (!isPlainObject(parsed.payload) || typeof parsed.checksum !== 'string') {
    return {
      ok: false,
      status: 'rejected_corrupt',
      reason: 'missing_payload_or_checksum',
      session: null,
    };
  }

  const expectedChecksum = fnv1aHex(parsed.payload);
  const checksumValid = parsed.checksum === expectedChecksum;
  if (!checksumValid && !allowPartialRecovery) {
    return {
      ok: false,
      status: 'rejected_corrupt',
      reason: 'checksum_mismatch',
      expectedChecksum,
      actualChecksum: parsed.checksum,
      session: null,
    };
  }

  const payload = parsed.payload;
  if (payload.schemaVersion !== LEDGER_SCHEMA_VERSION) {
    return {
      ok: false,
      status: 'rejected_corrupt',
      reason: 'payload_schema_mismatch',
      session: null,
    };
  }

  const session = createSessionLedgerState(options);
  const quarantined = [];
  let duplicateDropped = 0;

  if (!Array.isArray(payload.entries)) {
    if (!allowPartialRecovery) {
      return { ok: false, status: 'rejected_corrupt', reason: 'entries_not_array', session: null };
    }
    quarantined.push('entries_not_array');
  } else {
    for (let i = 0; i < payload.entries.length; i += 1) {
      const rawEntry = payload.entries[i];
      if (!isPlainObject(rawEntry)) {
        quarantined.push(`entry_${i}_not_object`);
        continue;
      }
      const res = claimReward(session.ledger, {
        act: rawEntry.act,
        floor: rawEntry.floor,
        sourceType: rawEntry.sourceType,
        sourceId: rawEntry.sourceId,
        runId: typeof rawEntry.scope === 'string' && rawEntry.scope.startsWith('run:')
          ? rawEntry.scope.slice(4)
          : undefined,
        amounts: rawEntry.amounts,
        tick: rawEntry.tick,
      });
      if (!res.ok) {
        if (res.status === 'duplicate_blocked') {
          duplicateDropped += 1;
        }
        quarantined.push(`entry_${i}_${res.reason}`);
      } else if (typeof rawEntry.claimKey === 'string' && rawEntry.claimKey !== res.claimKey) {
        quarantined.push(`entry_${i}_key_mismatch`);
      }
    }
  }

  // Restore progression locks
  if (Array.isArray(payload.defeatedBosses)) {
    for (let i = 0; i < payload.defeatedBosses.length; i += 1) {
      const bk = payload.defeatedBosses[i];
      if (typeof bk === 'string' && bk.length > 0 && !isForbiddenKey(bk)) {
        session.defeatedBosses[bk] = Object.freeze({ bossKey: bk, restored: true });
      }
    }
  }
  if (Array.isArray(payload.clearedFloors)) {
    for (let i = 0; i < payload.clearedFloors.length; i += 1) {
      const fk = payload.clearedFloors[i];
      if (typeof fk === 'string' && fk.length > 0 && !isForbiddenKey(fk)) {
        session.clearedFloors[fk] = true;
      }
    }
  }

  // Restore inventory/equipment strictly without duplicates or negative qty
  if (Array.isArray(payload.inventory)) {
    for (let i = 0; i < payload.inventory.length; i += 1) {
      const it = payload.inventory[i];
      const addRes = addLootItem(session, it);
      if (!addRes.ok) {
        quarantined.push(`inv_${i}_${addRes.reason}`);
      }
    }
  }
  if (isPlainObject(payload.equipped)) {
    const eqSlots = Object.keys(payload.equipped);
    for (let i = 0; i < eqSlots.length; i += 1) {
      const s = eqSlots[i];
      if (isForbiddenKey(s) || !EQUIP_SLOT_SET.has(s)) {
        quarantined.push(`equip_slot_invalid_${String(s)}`);
        continue;
      }
      const uid = payload.equipped[s];
      const eqRes = equipItem(session, uid);
      if (!eqRes.ok) {
        quarantined.push(`equip_${s}_${eqRes.reason}`);
      }
    }
  }

  // Restore run/location metadata conservatively
  const rcCheck = validateNonNegativeInt(payload.runCounter ?? 0, Number.MAX_SAFE_INTEGER, 'runCounter');
  const epCheck = validatePositiveInt(payload.epoch ?? 1, Number.MAX_SAFE_INTEGER, 'epoch');
  session.runCounter = rcCheck.ok ? rcCheck.value : 0;
  session.epoch = epCheck.ok ? epCheck.value : 1;

  if (payload.location === 'dungeon' && isPlainObject(payload.activeRun)) {
    session.location = 'dungeon';
    session.activeRun = Object.freeze({ ...payload.activeRun });
  } else {
    session.location = 'town';
    session.activeRun = null;
    if (isPlainObject(payload.lastTownReturnToken)) {
      session.lastTownReturnToken = Object.freeze({ ...payload.lastTownReturnToken });
    }
  }

  // Strict check: reconstructed balances must match saved balances unless partial recovery is enabled
  let balanceMismatch = false;
  if (isPlainObject(payload.balances)) {
    for (let i = 0; i < ALLOWED_CURRENCIES.length; i += 1) {
      const c = ALLOWED_CURRENCIES[i];
      const savedVal = payload.balances[c];
      if (savedVal !== session.ledger.balances[c]) {
        balanceMismatch = true;
        quarantined.push(`balance_mismatch_${c}`);
      }
    }
  } else {
    balanceMismatch = true;
    quarantined.push('balances_missing');
  }

  if ((!checksumValid || balanceMismatch || duplicateDropped > 0 || quarantined.length > 0) && !allowPartialRecovery) {
    return {
      ok: false,
      status: 'rejected_corrupt',
      reason: 'integrity_check_failed',
      quarantined,
      duplicateDropped,
      session: null,
    };
  }

  const status = (!checksumValid || quarantined.length > 0 || duplicateDropped > 0)
    ? 'recovered_partial'
    : 'ok';

  return {
    ok: true,
    status,
    checksumValid,
    duplicateDropped,
    quarantined,
    session,
  };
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
