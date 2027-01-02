export const MODULE_ID = 'ai_dungeon_crypt_v1';
export const VERSION = '1.1.0';

// Canonical main IDs (act1 DUNGEON_META.forgotten_crypt): dungeon
// 'forgotten_crypt', boss 'boss_cryptguard' (묘지의 수호기사), clear
// reward 'dawn_hearth_sword' (여명의 화덕 대검). 'castle_blueprint' /
// 'frostmoon_starstaff' have no main ID yet and keep their module IDs.
export const DUNGEON_ID = 'forgotten_crypt';
export const BOSS_ID = 'boss_cryptguard';
export const CRYPT_LOOT_TABLE = Object.freeze([
  'castle_blueprint',
  'dawn_hearth_sword',
  'frostmoon_starstaff',
]);

export const RECEIPT_KIND_LEVER = 'lever_pulled';
export const RECEIPT_KIND_BOSS_DEFEATED = 'boss_defeated';

// Authority brand: only state objects actually issued by
// createCryptState / stepCrypt carry host authority. A plain restored
// or forged object that merely declares hostAuthority:'verified' (or
// flips ironGateOpen / leverPulled / cleared / drops) is self-declared
// and grants nothing: stepCrypt rejects it. The brand is object
// identity, so it does not survive JSON serialization by design; the
// host rebuilds progress by re-issuing receipts against a fresh
// createCryptState(seed, { sessionId }).
const issuedStates = new WeakSet();
function issueState(state) {
  issuedStates.add(state);
  return state;
}

// Bounded snapshot cap for externally supplied arrays
// (drops / processedReceiptIds).
export const MAX_SNAPSHOT_ITEMS = 64;
const MAX_ID_LENGTH = 128;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Descriptor-only own-value read. Any Proxy trap throw / accessor is a
// fail-closed { ok:false }, never an exception to the caller, and a
// getter is never invoked.
function readOwnValue(obj, key) {
  if (obj === null || typeof obj !== 'object') return { ok: false, reason: 'INVALID_OBJECT' };
  let desc;
  try {
    desc = Object.getOwnPropertyDescriptor(obj, key);
  } catch {
    return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  }
  if (!desc) return { ok: true, exists: false, value: undefined };
  if (typeof desc.get === 'function' || typeof desc.set === 'function') {
    return { ok: false, reason: 'ACCESSOR_FORBIDDEN' };
  }
  return { ok: true, exists: true, value: desc.value };
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_ID_LENGTH;
}

// Snapshot an externally supplied array by descriptor only: own
// 'length' plus own index descriptors, bounded. Accessors, holes,
// throwing Proxy traps, and oversize arrays fail closed.
function snapshotArray(value) {
  if (!Array.isArray(value)) return { ok: false };
  const rLength = readOwnValue(value, 'length');
  if (!rLength.ok || !rLength.exists
    || !Number.isInteger(rLength.value)
    || rLength.value < 0 || rLength.value > MAX_SNAPSHOT_ITEMS) {
    return { ok: false };
  }
  const items = [];
  for (let i = 0; i < rLength.value; i += 1) {
    const r = readOwnValue(value, String(i));
    if (!r.ok || !r.exists) return { ok: false };
    items.push(r.value);
  }
  return { ok: true, items };
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

function authorityFields(verified) {
  return {
    hostAuthority: verified ? 'verified' : 'unverified',
    verified,
    // Without host authority lever/defeat wiring is explicitly held:
    // no receipt can be applied and no drop is reachable.
    applied: verified,
    wiringHeld: !verified,
  };
}

function buildState(fields) {
  return issueState(deepFreeze({
    dungeonId: DUNGEON_ID,
    leverPulled: fields.leverPulled,
    ironGateOpen: fields.ironGateOpen,
    bossId: BOSS_ID,
    bossPattern: fields.bossPattern,
    cleared: fields.cleared,
    drops: fields.drops.slice(),
    seed: fields.seed,
    sessionId: fields.sessionId,
    ...authorityFields(fields.verified),
    processedReceiptIds: fields.processedReceiptIds.slice(),
  }));
}

// createCryptState(seed, { sessionId })
// Host authority requires a sessionId bound at create time. Without
// one the state is hostAuthority:'unverified' (verified/applied
// false, wiringHeld true) and every lever/defeat receipt is rejected:
// arbitrary fake receipts can never open the gate or drop loot.
export function createCryptState(seed = 7301, options = undefined) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return deepFreeze({ ok: false, reason: 'INVALID_SEED' });
  }
  let sessionId = null;
  if (options !== undefined && options !== null) {
    if (typeof options !== 'object') return deepFreeze({ ok: false, reason: 'INVALID_OPTIONS' });
    const rSession = readOwnValue(options, 'sessionId');
    if (!rSession.ok) return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
    if (rSession.exists && rSession.value !== null && rSession.value !== undefined) {
      if (!isNonEmptyString(rSession.value)) {
        return deepFreeze({ ok: false, reason: 'INVALID_SESSION_ID' });
      }
      sessionId = rSession.value;
    }
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: buildState({
      leverPulled: false,
      ironGateOpen: false,
      bossPattern: 'idle',
      cleared: false,
      drops: [],
      seed,
      sessionId,
      verified: sessionId !== null,
      processedReceiptIds: [],
    }),
  });
}

// Snapshot + fully validate a (possibly restored / hostile) state by
// descriptor only; state fields are never read through getters or
// Proxy [[Get]] traps. Returns { ok:true, state } with a plain
// internal copy, or { ok:false, reason }. Never throws.
function snapshotState(state) {
  if (state === null || typeof state !== 'object') return { ok: false, reason: 'INVALID_STATE' };
  const keys = ['dungeonId', 'leverPulled', 'ironGateOpen', 'bossId', 'bossPattern',
    'cleared', 'drops', 'seed', 'sessionId', 'hostAuthority', 'verified',
    'applied', 'wiringHeld', 'processedReceiptIds'];
  const sv = {};
  for (const k of keys) {
    const r = readOwnValue(state, k);
    if (!r.ok) return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    if (!r.exists) return { ok: false, reason: 'INVALID_STATE' };
    sv[k] = r.value;
  }
  if (sv.dungeonId !== DUNGEON_ID || sv.bossId !== BOSS_ID) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (typeof sv.leverPulled !== 'boolean'
    || typeof sv.ironGateOpen !== 'boolean'
    || typeof sv.cleared !== 'boolean') {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  // The iron gate opens only by the lever and never closes again: a
  // forged ironGateOpen:true with leverPulled:false (or the reverse)
  // is an inconsistent state and can never reach a drop.
  if (sv.ironGateOpen !== sv.leverPulled) return { ok: false, reason: 'INVALID_STATE' };
  if (!Number.isInteger(sv.seed) || sv.seed < 0 || sv.seed > 0xffffffff) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (sv.bossPattern !== 'idle'
    && sv.bossPattern !== 'shield_sweep_telegraph'
    && sv.bossPattern !== 'defeated') {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if ((sv.bossPattern === 'defeated') !== sv.cleared) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (sv.bossPattern === 'shield_sweep_telegraph' && !sv.leverPulled) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  const dropsSnap = snapshotArray(sv.drops);
  if (!dropsSnap.ok) return { ok: false, reason: 'INVALID_STATE' };
  const drops = dropsSnap.items;
  if (drops.length > 1 || drops.some((d) => !CRYPT_LOOT_TABLE.includes(d))) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  // Exactly one deterministic drop, issued only on a real clear.
  if (sv.cleared) {
    if (!sv.leverPulled || drops.length !== 1) return { ok: false, reason: 'INVALID_STATE' };
    const rng = mulberry32(sv.seed >>> 0);
    const pick = CRYPT_LOOT_TABLE[Math.floor(rng() * CRYPT_LOOT_TABLE.length)];
    if (drops[0] !== pick) return { ok: false, reason: 'INVALID_STATE' };
  } else if (drops.length !== 0) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  const receiptsSnap = snapshotArray(sv.processedReceiptIds);
  if (!receiptsSnap.ok
    || receiptsSnap.items.some((id) => !isNonEmptyString(id))
    || new Set(receiptsSnap.items).size !== receiptsSnap.items.length) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  const verified = sv.hostAuthority === 'verified';
  if (!verified && sv.hostAuthority !== 'unverified') {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (sv.verified !== verified || sv.applied !== verified || sv.wiringHeld !== !verified) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (verified) {
    if (!isNonEmptyString(sv.sessionId)) return { ok: false, reason: 'INVALID_STATE' };
  } else if (sv.sessionId !== null
    || sv.leverPulled || sv.cleared || receiptsSnap.items.length !== 0) {
    // Unverified states carry no session and no progress: receipts
    // stay rejected until a host session is bound at create time.
    return { ok: false, reason: 'INVALID_STATE' };
  }
  // Progress (lever pulled / cleared / receipts consumed) is only
  // reachable through host receipts, so the receipts that prove it
  // must be on record: lever = 1, cleared = 2, untouched = 0.
  const expectedReceipts = sv.cleared ? 2 : (sv.leverPulled ? 1 : 0);
  if (receiptsSnap.items.length !== expectedReceipts) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  return {
    ok: true,
    state: {
      leverPulled: sv.leverPulled,
      ironGateOpen: sv.ironGateOpen,
      bossPattern: sv.bossPattern,
      cleared: sv.cleared,
      drops,
      seed: sv.seed,
      sessionId: sv.sessionId,
      verified,
      processedReceiptIds: receiptsSnap.items,
    },
  };
}

// Parse one structured host receipt:
// { receiptId, sessionId, kind, dungeonId, bossId?, hostConfirmed:true }
// Bare strings are never receipts. Descriptor-only reads; never
// throws on hostile input.
function parseReceipt(raw) {
  if (raw === undefined || raw === null) return { ok: false, reason: 'HOST_RECEIPT_REQUIRED' };
  if (typeof raw === 'string') return { ok: false, reason: 'STRING_RECEIPT_FORBIDDEN' };
  if (typeof raw !== 'object') return { ok: false, reason: 'INVALID_HOST_RECEIPT' };
  const rId = readOwnValue(raw, 'receiptId');
  const rSession = readOwnValue(raw, 'sessionId');
  const rKind = readOwnValue(raw, 'kind');
  const rDungeon = readOwnValue(raw, 'dungeonId');
  const rBoss = readOwnValue(raw, 'bossId');
  const rHost = readOwnValue(raw, 'hostConfirmed');
  if (!rId.ok || !rSession.ok || !rKind.ok || !rDungeon.ok || !rBoss.ok || !rHost.ok) {
    return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
  }
  if (!rId.exists || !isNonEmptyString(rId.value)
    || !rSession.exists || !isNonEmptyString(rSession.value)
    || !rKind.exists || (rKind.value !== RECEIPT_KIND_LEVER && rKind.value !== RECEIPT_KIND_BOSS_DEFEATED)
    || !rDungeon.exists || rDungeon.value !== DUNGEON_ID
    || !rHost.exists || rHost.value !== true) {
    return { ok: false, reason: 'INVALID_HOST_RECEIPT' };
  }
  if (rBoss.exists && rBoss.value !== undefined && rBoss.value !== BOSS_ID) {
    return { ok: false, reason: 'INVALID_HOST_RECEIPT' };
  }
  if (rKind.value === RECEIPT_KIND_BOSS_DEFEATED && rBoss.value !== BOSS_ID) {
    return { ok: false, reason: 'INVALID_HOST_RECEIPT' };
  }
  return {
    ok: true,
    receipt: {
      receiptId: rId.value,
      sessionId: rSession.value,
      kind: rKind.value,
      dungeonId: rDungeon.value,
      bossId: rBoss.exists ? rBoss.value : undefined,
      hostConfirmed: true,
    },
  };
}

// Validate a receipt against the snapshotted state for one action.
// A real lever pull / boss defeat is proven only by a host receipt
// bound to this session, of the matching kind, never replayed.
function checkReceipt(sv, rawReceipt, expectedKind) {
  if (!sv.verified) return { ok: false, reason: 'HOST_AUTHORITY_UNVERIFIED' };
  const parsed = parseReceipt(rawReceipt);
  if (!parsed.ok) return parsed;
  const { receipt } = parsed;
  if (receipt.sessionId !== sv.sessionId) return { ok: false, reason: 'RECEIPT_SESSION_MISMATCH' };
  if (receipt.kind !== expectedKind) return { ok: false, reason: 'RECEIPT_KIND_MISMATCH' };
  if (sv.processedReceiptIds.includes(receipt.receiptId)) {
    return { ok: false, reason: 'RECEIPT_REPLAYED' };
  }
  return { ok: true, receipt };
}

function fail(reason, verified) {
  return deepFreeze({
    ok: false,
    moduleId: MODULE_ID,
    version: VERSION,
    reason,
    ...authorityFields(verified === true),
  });
}

export function stepCrypt(state, input) {
  if (state === null || typeof state !== 'object'
    || input === null || typeof input !== 'object') {
    return fail('INVALID_INPUT', false);
  }
  // Snapshot state first (descriptor-only): a Proxy/getter state fails
  // closed here without any trap [[Get]] or getter invocation.
  const snap = snapshotState(state);
  if (!snap.ok) return fail(snap.reason, false);
  const sv = snap.state;
  // Self-declared verified/progressed states grant nothing: only
  // states this module issued may consume receipts or hold progress.
  if (!issuedStates.has(state) && (sv.verified || sv.leverPulled || sv.cleared)) {
    return fail('RESTORED_STATE_REQUIRES_HOST_LEDGER', false);
  }
  const rAction = readOwnValue(input, 'action');
  const rReceipt = readOwnValue(input, 'receipt');
  if (!rAction.ok || !rReceipt.ok) return fail('ACCESSOR_OR_PROXY_FORBIDDEN', sv.verified);
  const action = rAction.value;
  const events = [];

  let { leverPulled, ironGateOpen, bossPattern, cleared } = sv;
  const drops = sv.drops.slice();
  const processedReceiptIds = sv.processedReceiptIds.slice();

  if (action === 'pull_lever') {
    if (leverPulled) return fail('LEVER_ALREADY_PULLED', sv.verified);
    const check = checkReceipt(sv, rReceipt.exists ? rReceipt.value : undefined, RECEIPT_KIND_LEVER);
    if (!check.ok) return fail(check.reason, sv.verified);
    processedReceiptIds.push(check.receipt.receiptId);
    leverPulled = true;
    ironGateOpen = true;
    events.push('IRON_GATE_OPENED');
  } else if (action === 'boss_shield_sweep') {
    // Telegraph only, no reward: still requires the real lever first.
    if (!leverPulled || !ironGateOpen) return fail('GATE_CLOSED', sv.verified);
    if (cleared) return fail('ALREADY_CLEARED', sv.verified);
    bossPattern = 'shield_sweep_telegraph';
    events.push('GUARDIAN_KNIGHT_SHIELD_SWEEP');
  } else if (action === 'defeat_boss') {
    if (!leverPulled || !ironGateOpen) return fail('GATE_CLOSED', sv.verified);
    if (cleared) return fail('ALREADY_CLEARED', sv.verified);
    const check = checkReceipt(sv, rReceipt.exists ? rReceipt.value : undefined, RECEIPT_KIND_BOSS_DEFEATED);
    if (!check.ok) return fail(check.reason, sv.verified);
    processedReceiptIds.push(check.receipt.receiptId);
    cleared = true;
    bossPattern = 'defeated';
    events.push('CRYPT_CLEARED');
    const rng = mulberry32(sv.seed >>> 0);
    const pick = CRYPT_LOOT_TABLE[Math.floor(rng() * CRYPT_LOOT_TABLE.length)];
    drops.push(pick);
    events.push(`DROP:${pick}`);
  } else {
    return fail('INVALID_ACTION', sv.verified);
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: buildState({
      leverPulled,
      ironGateOpen,
      bossPattern,
      cleared,
      drops,
      seed: sv.seed,
      sessionId: sv.sessionId,
      verified: sv.verified,
      processedReceiptIds,
    }),
  });
}
