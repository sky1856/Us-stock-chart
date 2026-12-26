/**
 * ai_quickslot_auto_eat_v1.js — v1.2.0
 * Dark Salt quickslots: cook/elixir/explore (2 slots each) + independent HP/MP
 * auto-potions.
 *
 * Canonical contract (aligned with the main HUD):
 *   - auto defaults: cook/elixir/explore OFF, hp/mp ON
 *   - potion threshold ratio 0.35 (35%), epsilon 1e-9
 *   - cooldowns: cook 4000, elixir 6000, explore 2500, hp/mp 1500 ms
 *
 * Safety contract:
 *   - HP 0 / alive:false / active:false never consumes.
 *   - Exactly once per snapshot+channel and per transaction receipt: calling
 *     again with the same initial snapshot (or a clone of it, or the same
 *     receiptId on a later snapshot) returns consumed:false with the original
 *     receipt and does not decrement again or extend the cooldown.
 *   - HP and MP have independent slots, toggles, thresholds and cooldowns.
 *   - Damaged / getter / throwing-Proxy state or options fail closed:
 *     values are read once through own data descriptors, getters are never
 *     invoked, and any inconsistency returns ok:false instead of throwing.
 *   - Serialization carries specId + moduleVersion + time basis; unknown
 *     versions, future-dated saves and absurd cooldown clocks are rejected.
 *     Known v1.0.0 / v1.1.0 payloads are migrated explicitly.
 *   - v1.2.0 lineage CAS (DOT 8090573428): every successful transition
 *     (consume / toggle / threshold / slot sync) advances ONE in-process
 *     head per stateId. Branching from a stale snapshot (e.g. HP from s,
 *     then MP or a toggle from the same s) is rejected STALE_REVISION and
 *     consumes nothing; only an exact duplicate consumption returns the
 *     original receipt idempotently. Blocked (non-transition) evaluations
 *     do not advance the head.
 *   - evaluateAutoPotions preflights BOTH channels (resources, actor flags,
 *     actualQty, cooldowns, receipt ids, revision headroom) before either
 *     channel commits, so an invalid MP side can never leave an HP receipt
 *     behind. There is no partial commit.
 *   - revision is capped at MAX_REVISION; a state at/above the cap can
 *     never transition (REVISION_EXHAUSTED / INVALID_STATE), so revision+1
 *     can never leave the safe-integer domain.
 *   - Host boundary: results are candidates only (verified:false,
 *     applied:false, requiresHostCas:true + cas contract). The host ledger
 *     must supply actual qty / alive / active and commit with a CAS on
 *     (stateId, expectedRevision) + unique receiptId; module-local
 *     consumption is never the persisted applied value. The in-process
 *     lineage is not persistence: after a restart the host CAS is the
 *     authority. Call disposeQuickslotLineage() at lifecycle end.
 *
 * Pure ES module: 0 dependencies, 0 external URLs, no randomness.
 */

export const MODULE_VERSION = '1.2.0';
export const MAX_REVISION = 1_000_000_000;
export const HOST_INTEGRATION = Object.freeze({
  status: 'unverified',
  verified: false,
  applied: false,
  requiresHostCas: true,
  hostLedgerRequired: Object.freeze(['actualQty', 'alive', 'active']),
  persistence: 'in_process_lineage_only',
  reason: 'HOST_LEDGER_NOT_CONNECTED',
});
export const SPEC_ID = 'dark_salt_quickslot_auto_eat_v1';

export const QUICKSLOT_GROUPS = Object.freeze({
  cook: Object.freeze({ id: 'cook', labelKo: '요리', capacity: 2 }),
  elixir: Object.freeze({ id: 'elixir', labelKo: '비약', capacity: 2 }),
  explore: Object.freeze({ id: 'explore', labelKo: '탐험', capacity: 2 }),
});
export const GROUP_ALIASES = Object.freeze({ cooking: 'cook' });
export const POTION_CHANNELS = Object.freeze(['hp', 'mp']);
export const ALL_CHANNELS = Object.freeze(['cook', 'elixir', 'explore', 'hp', 'mp']);

export const AUTO_DEFAULT = Object.freeze({
  cook: false, elixir: false, explore: false, hp: true, mp: true,
});
export const DEFAULT_AUTO_ENABLED = AUTO_DEFAULT;

export const DEFAULT_THRESHOLD_RATIO = 0.35;
export const DEFAULT_POTION_THRESHOLD_PCT = 35;
export const THRESHOLD_EPSILON = 1e-9;

export const DEFAULT_COOLDOWN_MS = Object.freeze({
  cook: 4000, elixir: 6000, explore: 2500, hp: 1500, mp: 1500, potion: 1500,
});
export const MAX_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_PAYLOAD_CHARS = 1000000;
const MAX_RECEIPTS = 100000;
const TIME_BASIS = 'caller_ms';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const GROUP_IDS = ['cook', 'elixir', 'explore'];

// ---------------------------------------------------------------------------
// Descriptor-safe reading. Getters are never invoked; a record with an
// accessor, a symbol key, an unknown key, a foreign prototype, or a Proxy
// trap that throws is rejected as a whole (fail closed).
// ---------------------------------------------------------------------------
function readRecord(value, allowedKeys) {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return null;
    const out = new Map();
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== 'string' || FORBIDDEN_KEYS.has(key)) return null;
      if (allowedKeys && !allowedKeys.has(key)) return null;
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc || 'get' in desc || 'set' in desc || !desc.enumerable) return null;
      out.set(key, desc.value);
    }
    return out;
  } catch {
    return null;
  }
}

function readArray(value, maxLength) {
  try {
    if (!Array.isArray(value)) return null;
    if (Object.getPrototypeOf(value) !== Array.prototype) return null;
    const lenDesc = Object.getOwnPropertyDescriptor(value, 'length');
    if (!lenDesc || 'get' in lenDesc || 'set' in lenDesc) return null;
    const length = lenDesc.value;
    if (!Number.isSafeInteger(length) || length < 0 || length > maxLength) return null;
    const keys = Reflect.ownKeys(value);
    if (keys.length !== length + 1) return null; // indices + length only, no holes/extras
    const out = [];
    for (let i = 0; i < length; i++) {
      const desc = Object.getOwnPropertyDescriptor(value, String(i));
      if (!desc || 'get' in desc || 'set' in desc || !desc.enumerable) return null;
      out.push(desc.value);
    }
    return out;
  } catch {
    return null;
  }
}

const isFiniteNonNegative = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const isFinitePositive = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;
const isValidId = (s) => typeof s === 'string' && s.trim() !== '' && s.length <= 128 && !FORBIDDEN_KEYS.has(s);
const fail = (reason, extra) => ({ ok: false, consumed: false, verified: false, applied: false, reason, ...(extra || {}) });

// Threshold input: 0<value<=1 is a ratio (canonical 0.35); 1<value<=100 is a
// percent (legacy 35). Anything else is invalid.
function parseThreshold(value) {
  if (!isFinitePositive(value)) return null;
  if (value <= 1) return value;
  if (value <= 100) return value / 100;
  return null;
}

function canonicalGroup(groupId) {
  if (typeof groupId !== 'string') return null;
  if (GROUP_IDS.includes(groupId)) return groupId;
  if (Object.prototype.hasOwnProperty.call(GROUP_ALIASES, groupId)) return GROUP_ALIASES[groupId];
  return null;
}

// ---------------------------------------------------------------------------
// Slot items
// ---------------------------------------------------------------------------
const ITEM_INPUT_KEYS = new Set(['id', 'qty', 'group', 'healAmount', 'restoreAmount', 'manaAmount', 'durationMs']);
const ITEM_STATE_KEYS = new Set(['id', 'group', 'qty', 'healAmount', 'restoreAmount', 'durationMs']);

function normalizeItem(item, expectedGroup, { strictState = false } = {}) {
  if (item === null || item === undefined) {
    return strictState && item === undefined ? { error: 'INVALID_SLOT_ITEM' } : null;
  }
  const rec = readRecord(item, strictState ? ITEM_STATE_KEYS : ITEM_INPUT_KEYS);
  if (!rec) return { error: 'INVALID_SLOT_ITEM' };
  if (strictState && rec.size !== ITEM_STATE_KEYS.size) return { error: 'INVALID_SLOT_ITEM' };
  const id = rec.get('id');
  const qty = rec.get('qty');
  const group = rec.get('group');
  if (!isValidId(id)) return { error: 'INVALID_ITEM_ID' };
  if (!Number.isSafeInteger(qty) || qty < 0) return { error: 'INVALID_ITEM_QTY' };
  const groupCanonical = group === undefined ? expectedGroup : (canonicalGroup(group) || group);
  if (groupCanonical !== expectedGroup) return { error: 'ITEM_GROUP_MISMATCH' };
  const healAmount = rec.get('healAmount');
  const restoreRaw = rec.get('restoreAmount');
  const manaRaw = rec.get('manaAmount');
  if (restoreRaw !== undefined && manaRaw !== undefined && restoreRaw !== manaRaw) {
    return { error: 'INVALID_RESTORE_AMOUNT' };
  }
  const restoreAmount = restoreRaw !== undefined ? restoreRaw : manaRaw;
  const durationMs = rec.get('durationMs');
  if (healAmount !== undefined && !isFiniteNonNegative(healAmount)) return { error: 'INVALID_HEAL_AMOUNT' };
  if (restoreAmount !== undefined && !isFiniteNonNegative(restoreAmount)) return { error: 'INVALID_RESTORE_AMOUNT' };
  if (durationMs !== undefined && !isFiniteNonNegative(durationMs)) return { error: 'INVALID_DURATION_MS' };
  return {
    id,
    group: expectedGroup,
    qty,
    healAmount: healAmount ?? 0,
    // MP items may carry only healAmount in legacy data; treat it as restore.
    restoreAmount: restoreAmount ?? healAmount ?? 0,
    durationMs: durationMs ?? 0,
  };
}

const cloneItem = (item) => (item ? { ...item } : null);
const itemsEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------------------------------------------------------------------------
// State construction / validation
// ---------------------------------------------------------------------------
let stateCounter = 0;

function buildState(fields) {
  const autoEnabled = { ...fields.autoEnabled };
  const thresholds = { ...fields.thresholds };
  const potionSlots = { hp: cloneItem(fields.potionSlots.hp), mp: cloneItem(fields.potionSlots.mp) };
  return {
    specId: SPEC_ID,
    moduleVersion: MODULE_VERSION,
    stateId: fields.stateId,
    revision: fields.revision,
    timeBasis: TIME_BASIS,
    lastEventAtMs: fields.lastEventAtMs,
    autoEnabled,
    // Legacy mirrors, kept consistent by construction and checked on read.
    autoEatEnabled: GROUP_IDS.some((g) => autoEnabled[g]),
    autoPotionEnabled: autoEnabled.hp || autoEnabled.mp,
    thresholds,
    thresholdRatio: thresholds.hp,
    potionThresholdPct: thresholds.hp * 100,
    groups: {
      cook: fields.groups.cook.map(cloneItem),
      elixir: fields.groups.elixir.map(cloneItem),
      explore: fields.groups.explore.map(cloneItem),
    },
    potionSlots,
    potionSlot: cloneItem(potionSlots.hp),
    cooldownUntilMs: { ...fields.cooldownUntilMs },
    consumedReceiptIds: [...fields.consumedReceiptIds],
    lastConsumedEvent: fields.lastConsumedEvent ? { ...fields.lastConsumedEvent } : null,
  };
}

const STATE_KEYS = new Set([
  'specId', 'moduleVersion', 'stateId', 'revision', 'timeBasis', 'lastEventAtMs',
  'autoEnabled', 'autoEatEnabled', 'autoPotionEnabled', 'thresholds', 'thresholdRatio',
  'potionThresholdPct', 'groups', 'potionSlots', 'potionSlot', 'cooldownUntilMs',
  'consumedReceiptIds', 'lastConsumedEvent',
]);
const CHANNEL_KEYS = new Set(ALL_CHANNELS);
const GROUP_KEYS = new Set(GROUP_IDS);
const POTION_KEYS = new Set(POTION_CHANNELS);
const EVENT_KEYS = new Set(['channel', 'groupId', 'slotIndex', 'itemId', 'atMs', 'remainingQty', 'receiptId']);

/** Returns a normalized deep copy of a valid state, or null (fail closed). */
function validateState(state) {
  const rec = readRecord(state, STATE_KEYS);
  if (!rec || rec.size !== STATE_KEYS.size) return null;
  if (rec.get('specId') !== SPEC_ID) return null;
  if (rec.get('moduleVersion') !== MODULE_VERSION) return null;
  if (!isValidId(rec.get('stateId'))) return null;
  if (!Number.isSafeInteger(rec.get('revision')) || rec.get('revision') < 0 || rec.get('revision') > MAX_REVISION) return null;
  if (rec.get('timeBasis') !== TIME_BASIS) return null;
  const lastEventAtMs = rec.get('lastEventAtMs');
  if (lastEventAtMs !== null && !isFiniteNonNegative(lastEventAtMs)) return null;

  const autoRec = readRecord(rec.get('autoEnabled'), CHANNEL_KEYS);
  if (!autoRec || autoRec.size !== ALL_CHANNELS.length) return null;
  const autoEnabled = {};
  for (const ch of ALL_CHANNELS) {
    if (typeof autoRec.get(ch) !== 'boolean') return null;
    autoEnabled[ch] = autoRec.get(ch);
  }
  if (rec.get('autoEatEnabled') !== GROUP_IDS.some((g) => autoEnabled[g])) return null;
  if (rec.get('autoPotionEnabled') !== (autoEnabled.hp || autoEnabled.mp)) return null;

  const thrRec = readRecord(rec.get('thresholds'), POTION_KEYS);
  if (!thrRec || thrRec.size !== 2) return null;
  const thresholds = {};
  for (const ch of POTION_CHANNELS) {
    const v = thrRec.get(ch);
    if (!isFinitePositive(v) || v > 1) return null;
    thresholds[ch] = v;
  }
  if (rec.get('thresholdRatio') !== thresholds.hp) return null;
  const pct = rec.get('potionThresholdPct');
  if (!isFinitePositive(pct) || Math.abs(pct - thresholds.hp * 100) > 1e-9) return null;

  const groupsRec = readRecord(rec.get('groups'), GROUP_KEYS);
  if (!groupsRec || groupsRec.size !== GROUP_IDS.length) return null;
  const groups = {};
  for (const g of GROUP_IDS) {
    const arr = readArray(groupsRec.get(g), QUICKSLOT_GROUPS[g].capacity);
    if (!arr || arr.length !== QUICKSLOT_GROUPS[g].capacity) return null;
    groups[g] = [];
    for (const raw of arr) {
      const item = normalizeItem(raw, g, { strictState: true });
      if (item && item.error) return null;
      groups[g].push(item);
    }
  }

  const potionRec = readRecord(rec.get('potionSlots'), POTION_KEYS);
  if (!potionRec || potionRec.size !== 2) return null;
  const potionSlots = {};
  for (const ch of POTION_CHANNELS) {
    const item = normalizeItem(potionRec.get(ch), ch, { strictState: true });
    if (item && item.error) return null;
    potionSlots[ch] = item;
  }
  const legacyPotion = normalizeItem(rec.get('potionSlot'), 'hp', { strictState: true });
  if ((legacyPotion && legacyPotion.error) || !itemsEqual(legacyPotion, potionSlots.hp)) return null;

  const cdRec = readRecord(rec.get('cooldownUntilMs'), CHANNEL_KEYS);
  if (!cdRec || cdRec.size !== ALL_CHANNELS.length) return null;
  const cooldownUntilMs = {};
  for (const ch of ALL_CHANNELS) {
    if (!isFiniteNonNegative(cdRec.get(ch))) return null;
    cooldownUntilMs[ch] = cdRec.get(ch);
  }

  const receiptsRaw = readArray(rec.get('consumedReceiptIds'), MAX_RECEIPTS);
  if (!receiptsRaw) return null;
  const seen = new Set();
  for (const r of receiptsRaw) {
    if (!isValidId(r) || seen.has(r)) return null;
    seen.add(r);
  }

  let lastConsumedEvent = null;
  const eventRaw = rec.get('lastConsumedEvent');
  if (eventRaw !== null) {
    const ev = readRecord(eventRaw, EVENT_KEYS);
    if (!ev || ev.size !== EVENT_KEYS.size) return null;
    if (!ALL_CHANNELS.includes(ev.get('channel')) || ev.get('groupId') !== ev.get('channel')) return null;
    if (!Number.isSafeInteger(ev.get('slotIndex')) || ev.get('slotIndex') < 0 || ev.get('slotIndex') > 1) return null;
    if (!isValidId(ev.get('itemId')) || !isValidId(ev.get('receiptId'))) return null;
    if (!isFiniteNonNegative(ev.get('atMs'))) return null;
    if (!Number.isSafeInteger(ev.get('remainingQty')) || ev.get('remainingQty') < 0) return null;
    lastConsumedEvent = {
      channel: ev.get('channel'), groupId: ev.get('groupId'), slotIndex: ev.get('slotIndex'),
      itemId: ev.get('itemId'), atMs: ev.get('atMs'), remainingQty: ev.get('remainingQty'),
      receiptId: ev.get('receiptId'),
    };
  }

  return buildState({
    stateId: rec.get('stateId'),
    revision: rec.get('revision'),
    lastEventAtMs,
    autoEnabled,
    thresholds,
    groups,
    potionSlots,
    cooldownUntilMs,
    consumedReceiptIds: receiptsRaw,
    lastConsumedEvent,
  });
}

// ---------------------------------------------------------------------------
// Creation
// ---------------------------------------------------------------------------
const INIT_KEYS = new Set([
  'specId', 'moduleVersion', 'groups', 'potionSlot', 'hpPotionSlot', 'mpPotionSlot',
  'potionSlots', 'autoEnabled', 'autoEatEnabled', 'autoPotionEnabled',
  'thresholdRatio', 'potionThresholdRatio', 'hpThresholdRatio', 'mpThresholdRatio',
  'potionThresholdPct', 'cooldownUntilMs', 'nowMs',
]);

export function createQuickslotState(input = {}) {
  const rec = readRecord(input, INIT_KEYS);
  if (!rec) return fail('INVALID_INIT_STATE');
  if (rec.has('specId') && rec.get('specId') !== SPEC_ID) return fail('SPEC_ID_MISMATCH');
  if (rec.has('moduleVersion') && rec.get('moduleVersion') !== MODULE_VERSION) {
    return fail('VERSION_MISMATCH');
  }

  const nowMs = rec.get('nowMs');
  if (nowMs !== undefined && !isFiniteNonNegative(nowMs)) return fail('INVALID_NOW_MS');

  // Toggles: canonical defaults, legacy flags, then per-channel overrides.
  const autoEnabled = { ...AUTO_DEFAULT };
  const legacyEat = rec.get('autoEatEnabled');
  if (legacyEat !== undefined) {
    if (typeof legacyEat !== 'boolean') return fail('INVALID_AUTO_EAT_FLAG');
    for (const g of GROUP_IDS) autoEnabled[g] = legacyEat;
  }
  const legacyPotion = rec.get('autoPotionEnabled');
  if (legacyPotion !== undefined) {
    if (typeof legacyPotion !== 'boolean') return fail('INVALID_AUTO_POTION_FLAG');
    autoEnabled.hp = legacyPotion;
    autoEnabled.mp = legacyPotion;
  }
  if (rec.has('autoEnabled')) {
    const autoRec = readRecord(rec.get('autoEnabled'), new Set([...ALL_CHANNELS, 'cooking', 'potion']));
    if (!autoRec) return fail('INVALID_AUTO_ENABLED');
    for (const [key, value] of autoRec) {
      if (typeof value !== 'boolean') return fail('INVALID_AUTO_ENABLED');
      if (key === 'cooking') autoEnabled.cook = value;
      else if (key === 'potion') { autoEnabled.hp = value; autoEnabled.mp = value; }
      else autoEnabled[key] = value;
    }
  }

  // Thresholds (ratio canonical; percent accepted).
  const thresholds = { hp: DEFAULT_THRESHOLD_RATIO, mp: DEFAULT_THRESHOLD_RATIO };
  const applyThreshold = (value, channels) => {
    if (value === undefined) return true;
    const ratio = parseThreshold(value);
    if (ratio === null) return false;
    for (const ch of channels) thresholds[ch] = ratio;
    return true;
  };
  if (!applyThreshold(rec.get('thresholdRatio'), POTION_CHANNELS)) return fail('INVALID_POTION_THRESHOLD');
  if (!applyThreshold(rec.get('potionThresholdRatio'), POTION_CHANNELS)) return fail('INVALID_POTION_THRESHOLD');
  if (!applyThreshold(rec.get('potionThresholdPct'), POTION_CHANNELS)) return fail('INVALID_POTION_THRESHOLD');
  if (!applyThreshold(rec.get('hpThresholdRatio'), ['hp'])) return fail('INVALID_POTION_THRESHOLD');
  if (!applyThreshold(rec.get('mpThresholdRatio'), ['mp'])) return fail('INVALID_POTION_THRESHOLD');

  // Groups (cook canonical; cooking accepted as legacy alias, not both).
  const groups = { cook: [null, null], elixir: [null, null], explore: [null, null] };
  if (rec.has('groups')) {
    const groupsRec = readRecord(rec.get('groups'), new Set([...GROUP_IDS, 'cooking']));
    if (!groupsRec) return fail('INVALID_GROUPS');
    if (groupsRec.has('cook') && groupsRec.has('cooking')) return fail('AMBIGUOUS_GROUP_ALIAS');
    for (const [key, rawArr] of groupsRec) {
      const groupId = canonicalGroup(key);
      const arr = readArray(rawArr, QUICKSLOT_GROUPS[groupId].capacity);
      if (!arr) return fail('INVALID_GROUP_ARRAY', { groupId });
      for (let i = 0; i < arr.length; i++) {
        const item = normalizeItem(arr[i], groupId);
        if (item && item.error) return fail(item.error, { groupId, slotIndex: i });
        groups[groupId][i] = item;
      }
    }
  }

  // HP/MP potion slots from any of the accepted shapes; conflicts rejected.
  const potionSlots = { hp: null, mp: null };
  const potionSources = { hp: [], mp: [] };
  if (rec.has('potionSlots')) {
    const psRec = readRecord(rec.get('potionSlots'), POTION_KEYS);
    if (!psRec) return fail('INVALID_POTION_SLOTS');
    for (const ch of POTION_CHANNELS) {
      if (psRec.has(ch)) potionSources[ch].push(psRec.get(ch));
    }
  }
  if (rec.has('potionSlot')) potionSources.hp.push(rec.get('potionSlot'));
  if (rec.has('hpPotionSlot')) potionSources.hp.push(rec.get('hpPotionSlot'));
  if (rec.has('mpPotionSlot')) potionSources.mp.push(rec.get('mpPotionSlot'));
  for (const ch of POTION_CHANNELS) {
    let chosen = null;
    for (const raw of potionSources[ch]) {
      const item = normalizeItem(raw, ch);
      if (item && item.error) return fail(item.error, { groupId: ch });
      if (chosen !== null && !itemsEqual(chosen, item)) return fail('AMBIGUOUS_POTION_SLOT', { groupId: ch });
      chosen = item;
    }
    potionSlots[ch] = chosen;
  }

  // Cooldown clocks.
  const cooldownUntilMs = { cook: 0, elixir: 0, explore: 0, hp: 0, mp: 0 };
  if (rec.has('cooldownUntilMs')) {
    const cdRec = readRecord(rec.get('cooldownUntilMs'), new Set([...ALL_CHANNELS, 'cooking', 'potion']));
    if (!cdRec) return fail('INVALID_COOLDOWN_MAP');
    for (const [key, value] of cdRec) {
      if (!isFiniteNonNegative(value)) return fail('INVALID_COOLDOWN_VALUE', { key });
      const channel = key === 'cooking' ? 'cook' : key === 'potion' ? 'hp' : key;
      if (cooldownUntilMs[channel] !== 0 && cooldownUntilMs[channel] !== value) {
        return fail('AMBIGUOUS_COOLDOWN', { key });
      }
      cooldownUntilMs[channel] = value;
    }
  }
  if (nowMs !== undefined) {
    for (const ch of ALL_CHANNELS) {
      if (cooldownUntilMs[ch] > nowMs + MAX_COOLDOWN_MS) return fail('COOLDOWN_TIME_BASIS_INVALID', { channel: ch });
    }
  }

  stateCounter += 1;
  const state = buildState({
    stateId: `qs-${stateCounter}`,
    revision: 0,
    lastEventAtMs: nowMs !== undefined ? nowMs : null,
    autoEnabled,
    thresholds,
    groups,
    potionSlots,
    cooldownUntilMs,
    consumedReceiptIds: [],
    lastConsumedEvent: null,
  });
  registerHead(state);
  return { ok: true, verified: false, applied: false, state };
}

// ---------------------------------------------------------------------------
// Exactly-once registry (in-process). Keyed by snapshot identity
// (stateId+revision+channel) and by transaction receiptId, so re-calling
// with the same initial snapshot, a clone of it, or the same receipt on a
// later snapshot can never consume twice. The resulting state is retained
// so a duplicate call returns the post-consumption state idempotently.
// ---------------------------------------------------------------------------
const snapshotLedger = new Map();
const receiptLedger = new Map();

// Single-head lineage per stateId (in-process CAS). head = the only
// snapshot allowed to transition next; anything else is a stale branch.
const MAX_LINEAGES = 100000;
const lineageHeads = new Map(); // stateId -> { revision, fingerprint, state }
const disposedLineages = new Set();

const stateFingerprint = (state) => JSON.stringify(buildState(state));

function registerHead(state) {
  lineageHeads.set(state.stateId, {
    revision: state.revision,
    fingerprint: stateFingerprint(state),
    state: buildState(state),
  });
}

/** Peek without registering: { stale, latestRevision } for reporting. */
function lineagePeek(state) {
  if (disposedLineages.has(state.stateId)) {
    return { stale: true, disposed: true, latestRevision: null };
  }
  const head = lineageHeads.get(state.stateId);
  if (!head) return { stale: false, latestRevision: state.revision };
  const stale = head.revision !== state.revision
    || head.fingerprint !== stateFingerprint(state);
  return { stale, latestRevision: head.revision };
}

/**
 * Gate for a transition about to commit. First sight of a stateId
 * (deserialized / rehydrated) registers it as head; after that only the
 * exact head snapshot may transition.
 */
function lineageGate(state) {
  if (disposedLineages.has(state.stateId)) {
    return fail('LINEAGE_DISPOSED', { verified: false, applied: false, stateId: state.stateId });
  }
  const head = lineageHeads.get(state.stateId);
  if (!head) {
    if (lineageHeads.size + disposedLineages.size >= MAX_LINEAGES) {
      return fail('LINEAGE_REGISTRY_FULL', { verified: false, applied: false });
    }
    registerHead(state);
    return null;
  }
  if (head.revision !== state.revision || head.fingerprint !== stateFingerprint(state)) {
    return fail('STALE_REVISION', {
      verified: false,
      applied: false,
      stateId: state.stateId,
      snapshotRevision: state.revision,
      latestRevision: head.revision,
      state: buildState(head.state),
    });
  }
  return null;
}

/**
 * Lifecycle end: drop the lineage head + its exactly-once ledgers and
 * tombstone the stateId so a retained snapshot can never transition again
 * in this process. The host must persist via its own CAS before disposal.
 */
export function disposeQuickslotLineage(stateOrId) {
  const stateId = typeof stateOrId === 'string'
    ? stateOrId
    : (stateOrId && typeof stateOrId === 'object' ? stateOrId.stateId : null);
  if (!isValidId(stateId)) return fail('INVALID_STATE_ID', { verified: false, applied: false });
  const head = lineageHeads.get(stateId);
  if (head) {
    for (const receiptId of head.state.consumedReceiptIds) receiptLedger.delete(receiptId);
    for (const key of [...snapshotLedger.keys()]) {
      if (key.startsWith(`${stateId}\0`)) snapshotLedger.delete(key);
    }
    lineageHeads.delete(stateId);
  }
  disposedLineages.add(stateId);
  return { ok: true, verified: false, applied: false, disposed: true, stateId };
}

// ---------------------------------------------------------------------------
// Options parsing (descriptor-safe; null/getter options fail closed)
// ---------------------------------------------------------------------------
const CONSUME_OPTION_KEYS = new Set([
  'nowMs', 'cooldownMs', 'cooldownMsOverride', 'receiptId', 'txId', 'transactionId',
  'actualQty', 'expectedQty', 'alive', 'isAlive', 'active', 'isActive',
  'currentHp', 'maxHp', 'currentMp', 'maxMp', 'current', 'max',
]);

function parseConsumeOptions(rawOptions, { nowMsArg, cooldownArg } = {}) {
  let rec = new Map();
  if (rawOptions !== undefined) {
    rec = readRecord(rawOptions, CONSUME_OPTION_KEYS);
    if (!rec) return null;
  }
  const pick = (...keys) => {
    let found;
    for (const key of keys) {
      if (!rec.has(key)) continue;
      if (found !== undefined && found !== rec.get(key)) return { conflict: true };
      found = rec.get(key);
    }
    return { value: found };
  };

  const nowPick = pick('nowMs');
  if (nowMsArg !== undefined && nowPick.value !== undefined && nowMsArg !== nowPick.value) return null;
  const nowMs = nowMsArg !== undefined ? nowMsArg : nowPick.value;
  if (nowPick.conflict || !isFiniteNonNegative(nowMs)) return null;

  let cooldownMs;
  if (typeof cooldownArg === 'number') cooldownMs = cooldownArg;
  else {
    const cdPick = pick('cooldownMs', 'cooldownMsOverride');
    if (cdPick.conflict) return null;
    cooldownMs = cdPick.value;
  }
  if (cooldownMs !== undefined && (!isFiniteNonNegative(cooldownMs) || cooldownMs > MAX_COOLDOWN_MS)) return null;

  const receiptPick = pick('receiptId', 'txId', 'transactionId');
  if (receiptPick.conflict) return null;
  const receiptId = receiptPick.value;
  if (receiptId !== undefined && !isValidId(receiptId)) return null;

  const qtyPick = pick('actualQty', 'expectedQty');
  if (qtyPick.conflict) return null;
  const actualQty = qtyPick.value;
  if (actualQty !== undefined && (!Number.isSafeInteger(actualQty) || actualQty < 0)) return null;

  const alivePick = pick('alive', 'isAlive');
  const activePick = pick('active', 'isActive');
  if (alivePick.conflict || activePick.conflict) return null;
  if (alivePick.value !== undefined && typeof alivePick.value !== 'boolean') return null;
  if (activePick.value !== undefined && typeof activePick.value !== 'boolean') return null;

  return {
    rec,
    nowMs,
    cooldownMs,
    receiptId,
    actualQty,
    alive: alivePick.value,
    active: activePick.value,
    hostValuesProvided: Object.freeze({
      actualQty: actualQty !== undefined,
      alive: alivePick.value !== undefined,
      active: activePick.value !== undefined,
    }),
  };
}

function actorBlockReason(state, opts) {
  if (opts.alive === false) return 'NOT_ALIVE';
  if (opts.active === false) return 'NOT_ACTIVE';
  const currentHp = opts.rec.get('currentHp');
  if (currentHp !== undefined) {
    if (!isFiniteNonNegative(currentHp)) return 'INVALID_HP_VALUES';
    if (currentHp === 0) return 'NOT_ALIVE';
  }
  return null;
}

// ---------------------------------------------------------------------------
// Core consumption: one channel, exactly once.
// ---------------------------------------------------------------------------
function consumeChannel(stateInput, channel, opts, resource) {
  const state = validateState(stateInput);
  if (!state) return fail('INVALID_STATE');
  if (!opts) return fail('INVALID_OPTIONS');
  const { nowMs } = opts;
  if (state.lastEventAtMs !== null && nowMs < state.lastEventAtMs) {
    return fail('TIME_REGRESSION', { lastEventAtMs: state.lastEventAtMs });
  }

  const isPotion = POTION_CHANNELS.includes(channel);
  let ratio = null;
  if (isPotion) {
    if (!resource || !isFiniteNonNegative(resource.current)
      || !isFinitePositive(resource.max) || resource.current > resource.max) {
      return fail(channel === 'hp' ? 'INVALID_HP_VALUES' : 'INVALID_MP_VALUES');
    }
    ratio = resource.current / resource.max;
  }

  const peek = lineagePeek(state);
  const blocked = (reason, extra) => ({
    ok: true, consumed: false, verified: false, applied: false,
    ...(peek.stale ? { staleSnapshot: true, latestRevision: peek.latestRevision } : {}),
    reason, channel, groupId: channel,
    ...(ratio !== null ? { ratio, hpPct: ratio * 100, thresholdRatio: state.thresholds[channel] } : {}),
    ...(extra || {}),
    state: buildState(state),
  });

  // Alive/active gate first: a dead or inactive actor never consumes,
  // including HP exactly 0 (the v1.0.0 P0).
  const actorReason = actorBlockReason(state, opts);
  if (actorReason === 'INVALID_HP_VALUES') return fail(actorReason);
  if (actorReason) return blocked(actorReason);
  if (channel === 'hp' && resource.current === 0) return blocked('NOT_ALIVE');

  if (!state.autoEnabled[channel]) {
    return blocked(isPotion ? 'AUTO_POTION_DISABLED' : 'AUTO_EAT_DISABLED');
  }
  if (isPotion && ratio > state.thresholds[channel] + THRESHOLD_EPSILON) {
    return blocked(channel === 'hp' ? 'HP_ABOVE_THRESHOLD' : 'MP_ABOVE_THRESHOLD');
  }
  if (nowMs < state.cooldownUntilMs[channel]) {
    return blocked('COOLDOWN_ACTIVE', { retryAtMs: state.cooldownUntilMs[channel] });
  }

  const slots = isPotion ? [state.potionSlots[channel]] : state.groups[channel];
  const slotIndex = slots.findIndex((s) => s !== null && s.qty > 0);
  if (slotIndex === -1) return blocked('EMPTY_QUANTITY');
  const slot = slots[slotIndex];

  // Actual-quantity check: if the caller's real inventory count disagrees
  // with the snapshot, fail closed instead of consuming a phantom item.
  if (opts.actualQty !== undefined && opts.actualQty !== slot.qty) {
    return fail('QUANTITY_MISMATCH', {
      channel, groupId: channel, slotIndex, itemId: slot.id,
      snapshotQty: slot.qty, actualQty: opts.actualQty,
    });
  }

  const receiptId = opts.receiptId !== undefined
    ? opts.receiptId
    : `${state.stateId}:${state.revision}:${channel}`;
  const snapshotKey = `${state.stateId}\0${state.revision}\0${channel}`;

  const snapshotHit = snapshotLedger.get(snapshotKey);
  if (snapshotHit) {
    return {
      ok: true, consumed: false, verified: false, applied: false,
      duplicate: true, idempotent: true,
      reason: 'ALREADY_CONSUMED', channel, groupId: channel,
      receipt: snapshotHit.receipt, receiptId: snapshotHit.receipt.receiptId,
      remainingQty: snapshotHit.receipt.qtyAfter,
      cooldownUntilMs: snapshotHit.receipt.cooldownUntilMs,
      state: buildState(snapshotHit.state),
    };
  }
  const receiptHit = receiptLedger.get(receiptId);
  if (receiptHit || state.consumedReceiptIds.includes(receiptId)) {
    return {
      ok: true, consumed: false, verified: false, applied: false,
      duplicate: true, idempotent: true,
      reason: 'ALREADY_CONSUMED', channel, groupId: channel,
      receipt: receiptHit ? receiptHit.receipt : null, receiptId,
      state: buildState(state),
    };
  }

  // Lineage CAS: a stale branch (same initial snapshot, other channel or
  // after a toggle) can never commit. Exact duplicates returned above.
  const gate = lineageGate(state);
  if (gate) return { ...gate, channel, groupId: channel };
  if (state.revision >= MAX_REVISION) {
    return fail('REVISION_EXHAUSTED', {
      verified: false, applied: false, channel, groupId: channel, revision: state.revision,
    });
  }
  if (snapshotLedger.size >= MAX_RECEIPTS || receiptLedger.size >= MAX_RECEIPTS) {
    return fail('LEDGER_FULL', { verified: false, applied: false, channel, groupId: channel });
  }

  const cooldownMs = opts.cooldownMs !== undefined ? opts.cooldownMs : DEFAULT_COOLDOWN_MS[channel];
  const qtyBefore = slot.qty;
  const qtyAfter = qtyBefore - 1;
  const cooldownUntilMs = nowMs + cooldownMs;

  const next = buildState(state);
  if (isPotion) {
    next.potionSlots[channel].qty = qtyAfter;
    if (channel === 'hp') next.potionSlot = cloneItem(next.potionSlots.hp);
  } else {
    next.groups[channel][slotIndex].qty = qtyAfter;
  }
  next.revision = state.revision + 1;
  next.lastEventAtMs = nowMs;
  next.cooldownUntilMs[channel] = cooldownUntilMs;
  next.consumedReceiptIds = [...state.consumedReceiptIds, receiptId];
  next.lastConsumedEvent = {
    channel, groupId: channel, slotIndex, itemId: slot.id,
    atMs: nowMs, remainingQty: qtyAfter, receiptId,
  };

  const receipt = Object.freeze({
    receiptId,
    channel,
    groupId: channel,
    slotIndex,
    itemId: slot.id,
    consumedQty: 1,
    qtyBefore,
    qtyAfter,
    atMs: nowMs,
    cooldownMs,
    cooldownUntilMs,
    revisionBefore: state.revision,
    revisionAfter: next.revision,
  });
  const ledgerEntry = { receipt, state: buildState(next) };
  snapshotLedger.set(snapshotKey, ledgerEntry);
  receiptLedger.set(receiptId, ledgerEntry);
  registerHead(next);

  return {
    ok: true,
    consumed: true,
    verified: false,
    applied: false,
    candidate: true,
    requiresHostCas: true,
    hostValuesProvided: opts.hostValuesProvided,
    hostLedgerComplete: opts.hostValuesProvided.actualQty
      && opts.hostValuesProvided.alive && opts.hostValuesProvided.active,
    cas: Object.freeze({
      stateId: state.stateId,
      expectedRevision: state.revision,
      nextRevision: next.revision,
      receiptId,
      channel,
      itemId: slot.id,
      qtyBefore,
      qtyAfter,
    }),
    channel,
    groupId: channel,
    slotIndex,
    itemId: slot.id,
    qtyBefore,
    remainingQty: qtyAfter,
    healAmount: slot.healAmount,
    restoreAmount: slot.restoreAmount,
    durationMs: slot.durationMs,
    ...(ratio !== null ? { ratio, hpPct: ratio * 100, thresholdRatio: state.thresholds[channel] } : {}),
    cooldownMs,
    cooldownUntilMs,
    receipt,
    receiptId,
    state: next,
  };
}

// ---------------------------------------------------------------------------
// Public consumption APIs
// ---------------------------------------------------------------------------
export function triggerQuickslotAutoEat(state, groupId, nowMs, cooldownOrOptions) {
  const channel = canonicalGroup(groupId);
  if (!channel) return fail('UNKNOWN_GROUP');
  const opts = typeof cooldownOrOptions === 'object' && cooldownOrOptions !== null
    ? parseConsumeOptions(cooldownOrOptions, { nowMsArg: nowMs })
    : parseConsumeOptions(undefined, { nowMsArg: nowMs, cooldownArg: cooldownOrOptions });
  if (!opts) return fail('INVALID_OPTIONS');
  return consumeChannel(state, channel, opts, null);
}

function potionResource(rec, channel) {
  const current = channel === 'hp'
    ? (rec.has('currentHp') ? rec.get('currentHp') : rec.get('current'))
    : (rec.has('currentMp') ? rec.get('currentMp') : rec.get('current'));
  const max = channel === 'hp'
    ? (rec.has('maxHp') ? rec.get('maxHp') : rec.get('max'))
    : (rec.has('maxMp') ? rec.get('maxMp') : rec.get('max'));
  return { current, max };
}

export function evaluateAutoPotionChannel(state, channel, options) {
  if (!POTION_CHANNELS.includes(channel)) return fail('UNKNOWN_CHANNEL');
  const opts = parseConsumeOptions(options, {});
  if (!opts) return fail('INVALID_OPTIONS');
  return consumeChannel(state, channel, opts, potionResource(opts.rec, channel));
}

export function evaluateAutoPotion(state, options) {
  return evaluateAutoPotionChannel(state, 'hp', options);
}

export function evaluateAutoMpPotion(state, options) {
  return evaluateAutoPotionChannel(state, 'mp', options);
}

const POTIONS_OPTION_KEYS = new Set([
  'nowMs', 'alive', 'isAlive', 'active', 'isActive',
  'currentHp', 'maxHp', 'currentMp', 'maxMp',
  'receiptId', 'hpReceiptId', 'mpReceiptId',
  'actualQty', 'hpActualQty', 'mpActualQty',
  'cooldownMs', 'hpCooldownMs', 'mpCooldownMs',
]);

/**
 * HP and MP evaluated as ONE batch on one state lineage.
 * Preflight validates both channels before either commits: an invalid
 * resource / actor flag / actualQty / cooldown / receipt id, or revision
 * headroom too small for the channels that would consume, fails the whole
 * batch with consumed:false and leaves no receipt behind (no partial
 * commit). Blocked channels (threshold/cooldown/disabled/empty/dead) are
 * not errors and do not block the other channel.
 */
export function evaluateAutoPotions(stateInput, options) {
  const rec = options === undefined ? null : readRecord(options, POTIONS_OPTION_KEYS);
  if (!rec) return fail('INVALID_OPTIONS', { verified: false, applied: false });
  const nowMs = rec.get('nowMs');
  if (!isFiniteNonNegative(nowMs)) return fail('INVALID_OPTIONS', { verified: false, applied: false });

  const state = validateState(stateInput);
  if (!state) return fail('INVALID_STATE', { verified: false, applied: false });

  const preflightFail = (reason, extra) => ({
    ok: false,
    consumed: false,
    verified: false,
    applied: false,
    reason,
    preflight: true,
    hp: { ok: false, consumed: false, verified: false, applied: false, reason: 'PREFLIGHT_FAILED', channel: 'hp' },
    mp: { ok: false, consumed: false, verified: false, applied: false, reason: 'PREFLIGHT_FAILED', channel: 'mp' },
    receipts: [],
    state: buildState(state),
    ...(extra || {}),
  });

  for (const key of ['receiptId', 'hpReceiptId', 'mpReceiptId']) {
    if (rec.has(key) && !isValidId(rec.get(key))) return preflightFail('INVALID_OPTIONS');
  }
  const hpReceiptId = rec.get('hpReceiptId')
    ?? (rec.has('receiptId') ? `${rec.get('receiptId')}:hp` : undefined);
  const mpReceiptId = rec.get('mpReceiptId')
    ?? (rec.has('receiptId') ? `${rec.get('receiptId')}:mp` : undefined);
  if (hpReceiptId !== undefined && hpReceiptId === mpReceiptId) {
    return preflightFail('INVALID_OPTIONS', { detail: 'DUPLICATE_RECEIPT_ID' });
  }

  // Actor flags: type + alias conflicts, before any commit.
  for (const [a, b] of [['alive', 'isAlive'], ['active', 'isActive']]) {
    for (const key of [a, b]) {
      if (rec.has(key) && typeof rec.get(key) !== 'boolean') return preflightFail('INVALID_OPTIONS');
    }
    if (rec.has(a) && rec.has(b) && rec.get(a) !== rec.get(b)) return preflightFail('INVALID_OPTIONS');
  }
  const alive = rec.get('alive') ?? rec.get('isAlive');
  const active = rec.get('active') ?? rec.get('isActive');

  // Both resources fully validated up front (the DOT partial-commit case:
  // HP valid + MP NaN must not consume HP).
  const resources = {
    hp: { current: rec.get('currentHp'), max: rec.get('maxHp') },
    mp: { current: rec.get('currentMp'), max: rec.get('maxMp') },
  };
  for (const channel of POTION_CHANNELS) {
    const r = resources[channel];
    if (!isFiniteNonNegative(r.current) || !isFinitePositive(r.max) || r.current > r.max) {
      return preflightFail(channel === 'hp' ? 'INVALID_HP_VALUES' : 'INVALID_MP_VALUES', { channel });
    }
  }
  if (state.lastEventAtMs !== null && nowMs < state.lastEventAtMs) {
    return preflightFail('TIME_REGRESSION', { lastEventAtMs: state.lastEventAtMs });
  }

  const actualQty = {
    hp: rec.get('hpActualQty') ?? rec.get('actualQty'),
    mp: rec.get('mpActualQty'),
  };
  const cooldowns = {
    hp: rec.get('hpCooldownMs') ?? rec.get('cooldownMs'),
    mp: rec.get('mpCooldownMs') ?? rec.get('cooldownMs'),
  };
  for (const channel of POTION_CHANNELS) {
    if (actualQty[channel] !== undefined
      && (!Number.isSafeInteger(actualQty[channel]) || actualQty[channel] < 0)) {
      return preflightFail('INVALID_OPTIONS', { channel });
    }
    if (cooldowns[channel] !== undefined
      && (!isFiniteNonNegative(cooldowns[channel]) || cooldowns[channel] > MAX_COOLDOWN_MS)) {
      return preflightFail('INVALID_OPTIONS', { channel });
    }
  }

  // Which channels would actually commit? Only those can partial-fail, so
  // only those need actualQty / revision-headroom preflight.
  const wouldConsume = (channel) => {
    if (alive === false || active === false) return false;
    if (resources.hp.current === 0) return false;
    if (!state.autoEnabled[channel]) return false;
    const ratio = resources[channel].current / resources[channel].max;
    if (ratio > state.thresholds[channel] + THRESHOLD_EPSILON) return false;
    if (nowMs < state.cooldownUntilMs[channel]) return false;
    const slot = state.potionSlots[channel];
    return slot !== null && slot.qty > 0;
  };
  let commitCount = 0;
  for (const channel of POTION_CHANNELS) {
    if (!wouldConsume(channel)) continue;
    commitCount += 1;
    if (actualQty[channel] !== undefined && actualQty[channel] !== state.potionSlots[channel].qty) {
      return preflightFail('QUANTITY_MISMATCH', {
        channel,
        snapshotQty: state.potionSlots[channel].qty,
        actualQty: actualQty[channel],
      });
    }
  }
  if (commitCount > 0 && state.revision + commitCount > MAX_REVISION) {
    return preflightFail('REVISION_EXHAUSTED', { revision: state.revision });
  }

  const buildOpts = (channel) => {
    const sub = { nowMs };
    for (const key of ['alive', 'isAlive', 'active', 'isActive', 'currentHp', 'maxHp', 'currentMp', 'maxMp']) {
      if (rec.has(key)) sub[key] = rec.get(key);
    }
    const receipt = channel === 'hp' ? hpReceiptId : mpReceiptId;
    if (receipt !== undefined) sub.receiptId = receipt;
    if (actualQty[channel] !== undefined) sub.actualQty = actualQty[channel];
    if (cooldowns[channel] !== undefined) sub.cooldownMs = cooldowns[channel];
    return sub;
  };

  const hp = evaluateAutoPotionChannel(state, 'hp', buildOpts('hp'));
  if (!hp.state) return { ...hp, consumed: false };
  const mp = evaluateAutoPotionChannel(hp.state, 'mp', buildOpts('mp'));
  if (!mp.state) return { ...mp, hp, consumed: hp.consumed };
  return {
    ok: true,
    consumed: hp.consumed || mp.consumed,
    verified: false,
    applied: false,
    candidate: hp.consumed || mp.consumed,
    requiresHostCas: hp.consumed || mp.consumed,
    hp,
    mp,
    receipts: [hp.receipt, mp.receipt].filter(Boolean),
    state: mp.state,
  };
}

// ---------------------------------------------------------------------------
// Toggles / thresholds / slot sync (each returns a new revision)
// ---------------------------------------------------------------------------
function transition(stateInput, mutate, nowMs) {
  const state = validateState(stateInput);
  if (!state) return fail('INVALID_STATE', { verified: false, applied: false });
  if (nowMs !== undefined) {
    if (!isFiniteNonNegative(nowMs)) return fail('INVALID_NOW_MS', { verified: false, applied: false });
    if (state.lastEventAtMs !== null && nowMs < state.lastEventAtMs) {
      return fail('TIME_REGRESSION', { verified: false, applied: false });
    }
  }
  // Same lineage CAS as consumption: a toggle/threshold/slot change from a
  // stale snapshot would resurrect pre-consumption quantities.
  const gate = lineageGate(state);
  if (gate) return gate;
  if (state.revision >= MAX_REVISION) {
    return fail('REVISION_EXHAUSTED', { verified: false, applied: false, revision: state.revision });
  }
  const next = buildState(state);
  const error = mutate(next);
  if (error) return error;
  const rebuilt = buildState(next);
  rebuilt.revision = state.revision + 1;
  rebuilt.lastEventAtMs = nowMs !== undefined ? nowMs : state.lastEventAtMs;
  registerHead(rebuilt);
  return {
    ok: true,
    verified: false,
    applied: false,
    candidate: true,
    requiresHostCas: true,
    cas: Object.freeze({
      stateId: state.stateId,
      expectedRevision: state.revision,
      nextRevision: rebuilt.revision,
    }),
    state: rebuilt,
  };
}

export function toggleAutoChannel(state, channel, enabled, nowMs) {
  const canonical = canonicalGroup(channel) || (POTION_CHANNELS.includes(channel) ? channel : null);
  if (!canonical || typeof enabled !== 'boolean') return fail('INVALID_TOGGLE_INPUT');
  return transition(state, (next) => { next.autoEnabled[canonical] = enabled; }, nowMs);
}

/** Legacy: toggles all three food groups, or one group when groupId is given. */
export function toggleAutoEat(state, enabled, groupId, nowMs) {
  if (typeof enabled !== 'boolean') return fail('INVALID_TOGGLE_INPUT');
  if (groupId !== undefined) return toggleAutoChannel(state, groupId, enabled, nowMs);
  return transition(state, (next) => {
    for (const g of GROUP_IDS) next.autoEnabled[g] = enabled;
  }, nowMs);
}

export function toggleAutoPotion(state, enabled, channel, nowMs) {
  if (typeof enabled !== 'boolean') return fail('INVALID_TOGGLE_INPUT');
  if (channel !== undefined) {
    if (!POTION_CHANNELS.includes(channel)) return fail('UNKNOWN_CHANNEL');
    return toggleAutoChannel(state, channel, enabled, nowMs);
  }
  return transition(state, (next) => {
    next.autoEnabled.hp = enabled;
    next.autoEnabled.mp = enabled;
  }, nowMs);
}

/** value: ratio (0.35) or percent (35). channel defaults to hp. */
export function setPotionThreshold(state, value, channel = 'hp', nowMs) {
  const ratio = parseThreshold(value);
  if (ratio === null || !POTION_CHANNELS.includes(channel)) return fail('INVALID_POTION_THRESHOLD');
  return transition(state, (next) => { next.thresholds[channel] = ratio; }, nowMs);
}

export function setQuickslotSlot(state, groupId, slotIndex, item, nowMs) {
  const channel = canonicalGroup(groupId);
  if (!channel || !Number.isSafeInteger(slotIndex)
    || slotIndex < 0 || slotIndex >= QUICKSLOT_GROUPS[channel].capacity) {
    return fail('INVALID_SLOT');
  }
  const normalized = normalizeItem(item, channel);
  if (normalized && normalized.error) return fail(normalized.error);
  return transition(state, (next) => { next.groups[channel][slotIndex] = normalized; }, nowMs);
}

export function setPotionSlot(state, channel, item, nowMs) {
  if (!POTION_CHANNELS.includes(channel)) return fail('UNKNOWN_CHANNEL');
  const normalized = normalizeItem(item, channel);
  if (normalized && normalized.error) return fail(normalized.error);
  return transition(state, (next) => { next.potionSlots[channel] = normalized; }, nowMs);
}

// ---------------------------------------------------------------------------
// Serialization: version + time-basis validation, v1.0.0 migration.
// ---------------------------------------------------------------------------
export function serializeQuickslotState(stateInput, nowOrOptions) {
  const state = validateState(stateInput);
  if (!state) return fail('INVALID_STATE');
  let nowMs;
  if (typeof nowOrOptions === 'number') nowMs = nowOrOptions;
  else if (nowOrOptions !== undefined) {
    const rec = readRecord(nowOrOptions, new Set(['nowMs']));
    if (!rec) return fail('INVALID_OPTIONS');
    nowMs = rec.get('nowMs');
  }
  if (nowMs !== undefined) {
    if (!isFiniteNonNegative(nowMs)) return fail('INVALID_NOW_MS');
    if (state.lastEventAtMs !== null && nowMs < state.lastEventAtMs) return fail('TIME_REGRESSION');
  }
  const cooldownRemainingMs = {};
  for (const ch of ALL_CHANNELS) {
    cooldownRemainingMs[ch] = nowMs === undefined
      ? null
      : Math.max(0, state.cooldownUntilMs[ch] - nowMs);
  }
  return {
    ok: true,
    payload: JSON.stringify({
      ...state,
      serializedAtMs: nowMs !== undefined ? nowMs : null,
      cooldownRemainingMs,
    }),
  };
}

const PAYLOAD_KEYS = new Set([...STATE_KEYS, 'serializedAtMs', 'cooldownRemainingMs']);
const V1_PAYLOAD_KEYS = new Set([
  'specId', 'moduleVersion', 'autoEatEnabled', 'autoPotionEnabled',
  'potionThresholdPct', 'groups', 'potionSlot', 'cooldownUntilMs',
]);

function migrateV1(rec) {
  // v1.0.0 shape: cooking group, single HP potionSlot, percent threshold.
  const autoEat = rec.get('autoEatEnabled');
  const autoPotion = rec.get('autoPotionEnabled');
  if (typeof autoEat !== 'boolean' || typeof autoPotion !== 'boolean') return fail('INVALID_PAYLOAD_SHAPE');
  const ratio = parseThreshold(rec.get('potionThresholdPct'));
  if (ratio === null) return fail('INVALID_POTION_THRESHOLD');

  const groupsRec = readRecord(rec.get('groups'), new Set(['cooking', 'elixir', 'explore']));
  if (!groupsRec) return fail('INVALID_PAYLOAD_SHAPE');
  const groups = { cook: [null, null], elixir: [null, null], explore: [null, null] };
  for (const [key, rawArr] of groupsRec) {
    const groupId = canonicalGroup(key);
    const arr = readArray(rawArr, 2);
    if (!arr) return fail('INVALID_GROUP_ARRAY', { groupId });
    for (let i = 0; i < arr.length; i++) {
      const item = normalizeItem(arr[i], groupId);
      if (item && item.error) return fail(item.error, { groupId, slotIndex: i });
      groups[groupId][i] = item;
    }
  }
  const hpSlot = normalizeItem(rec.get('potionSlot'), 'hp');
  if (hpSlot && hpSlot.error) return fail(hpSlot.error);

  const cooldownUntilMs = { cook: 0, elixir: 0, explore: 0, hp: 0, mp: 0 };
  const cdRec = readRecord(rec.get('cooldownUntilMs'), new Set(['cooking', 'elixir', 'explore', 'potion']));
  if (!cdRec) return fail('INVALID_COOLDOWN_MAP');
  for (const [key, value] of cdRec) {
    if (!isFiniteNonNegative(value)) return fail('INVALID_COOLDOWN_VALUE', { key });
    cooldownUntilMs[key === 'cooking' ? 'cook' : key === 'potion' ? 'hp' : key] = value;
  }

  stateCounter += 1;
  const migratedState = buildState({
    stateId: `qs-${stateCounter}`,
    revision: 0,
    lastEventAtMs: null,
    autoEnabled: { cook: autoEat, elixir: autoEat, explore: autoEat, hp: autoPotion, mp: autoPotion },
    thresholds: { hp: ratio, mp: ratio },
    groups,
    potionSlots: { hp: hpSlot, mp: null },
    cooldownUntilMs,
    consumedReceiptIds: [],
    lastConsumedEvent: null,
  });
  registerHead(migratedState);
  return { ok: true, verified: false, applied: false, migratedFrom: '1.0.0', state: migratedState };
}

export function deserializeQuickslotState(payload, nowOrOptions) {
  if (typeof payload !== 'string' || payload.trim() === '') return fail('EMPTY_PAYLOAD');
  if (payload.length > MAX_PAYLOAD_CHARS) return fail('PAYLOAD_TOO_LARGE');
  let nowMs;
  if (typeof nowOrOptions === 'number') nowMs = nowOrOptions;
  else if (nowOrOptions !== undefined) {
    const rec = readRecord(nowOrOptions, new Set(['nowMs']));
    if (!rec) return fail('INVALID_OPTIONS');
    nowMs = rec.get('nowMs');
  }
  if (nowMs !== undefined && !isFiniteNonNegative(nowMs)) return fail('INVALID_NOW_MS');

  let parsed;
  try {
    parsed = JSON.parse(payload);
  } catch {
    return fail('CORRUPT_JSON');
  }
  const probe = readRecord(parsed, null);
  if (!probe) return fail('INVALID_PAYLOAD_SHAPE');
  if (probe.get('specId') !== SPEC_ID) return fail('SPEC_ID_MISMATCH');
  const version = probe.get('moduleVersion');

  if (version === '1.0.0') {
    const rec = readRecord(parsed, V1_PAYLOAD_KEYS);
    if (!rec || rec.size !== V1_PAYLOAD_KEYS.size) return fail('INVALID_PAYLOAD_SHAPE');
    const migrated = migrateV1(rec);
    if (!migrated.ok) return migrated;
    if (nowMs !== undefined) {
      for (const ch of ALL_CHANNELS) {
        if (migrated.state.cooldownUntilMs[ch] > nowMs + MAX_COOLDOWN_MS) {
          return fail('COOLDOWN_TIME_BASIS_INVALID', { channel: ch });
        }
      }
    }
    return migrated;
  }
  if (version !== MODULE_VERSION && version !== '1.1.0') return fail('VERSION_MISMATCH');

  const rec = readRecord(parsed, PAYLOAD_KEYS);
  if (!rec || rec.size !== PAYLOAD_KEYS.size) return fail('INVALID_PAYLOAD_SHAPE');

  const serializedAtMs = rec.get('serializedAtMs');
  if (serializedAtMs !== null && !isFiniteNonNegative(serializedAtMs)) return fail('INVALID_SERIALIZED_AT');
  if (nowMs !== undefined && serializedAtMs !== null && serializedAtMs > nowMs) {
    return fail('TIME_BASIS_MISMATCH');
  }

  const candidate = {};
  for (const key of STATE_KEYS) candidate[key] = rec.get(key);
  candidate.moduleVersion = MODULE_VERSION; // v1.1.0 shape is identical
  const state = validateState(candidate);
  if (!state) return fail('INVALID_PAYLOAD_SHAPE');
  if (nowMs !== undefined && state.lastEventAtMs !== null && state.lastEventAtMs > nowMs) {
    return fail('TIME_BASIS_MISMATCH');
  }

  const remainingRec = readRecord(rec.get('cooldownRemainingMs'), CHANNEL_KEYS);
  if (!remainingRec || remainingRec.size !== ALL_CHANNELS.length) return fail('INVALID_COOLDOWN_MAP');
  for (const ch of ALL_CHANNELS) {
    const remaining = remainingRec.get(ch);
    if (remaining !== null && (!isFiniteNonNegative(remaining) || remaining > MAX_COOLDOWN_MS)) {
      return fail('COOLDOWN_TIME_BASIS_INVALID', { channel: ch });
    }
    if (remaining !== null && serializedAtMs !== null) {
      const expected = Math.max(0, state.cooldownUntilMs[ch] - serializedAtMs);
      if (Math.abs(expected - remaining) > 1) return fail('COOLDOWN_TIME_BASIS_INVALID', { channel: ch });
    }
    if (nowMs !== undefined) {
      if (remaining !== null) {
        // Rebase the cooldown onto the loading clock: the save's absolute
        // clock basis does not survive a restart, the remaining time does.
        state.cooldownUntilMs[ch] = nowMs + remaining;
      } else if (state.cooldownUntilMs[ch] > nowMs + MAX_COOLDOWN_MS) {
        return fail('COOLDOWN_TIME_BASIS_INVALID', { channel: ch });
      }
    }
  }
  const restored = buildState(state);
  // Host save load supersedes the in-process head at the same-or-newer
  // revision (cooldown rebasing legitimately changes content at the same
  // revision; exactly-once receipts still block re-consumption). A save
  // BEHIND the known head cannot rewind the lineage.
  const existingHead = lineageHeads.get(restored.stateId);
  const peek = disposedLineages.has(restored.stateId)
    ? { stale: true, latestRevision: null }
    : (existingHead && restored.revision < existingHead.revision)
      ? { stale: true, latestRevision: existingHead.revision }
      : { stale: false, latestRevision: restored.revision };
  if (!peek.stale) registerHead(restored);
  return {
    ok: true,
    verified: false,
    applied: false,
    ...(version !== MODULE_VERSION ? { migratedFrom: version } : {}),
    ...(peek.stale ? { staleSnapshot: true, latestRevision: peek.latestRevision } : {}),
    state: restored,
  };
}
