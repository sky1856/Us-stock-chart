export const MODULE_ID = 'ai_dungeon_ore_vein_v1';
export const VERSION = '1.1.0';

// Canonical IDs (main DUNGEON_META.ore_vein). Legacy aliases
// ('hidden_ore_vein' / 'rusty_pickaxe_giant' / 'wind_ripper_boots')
// are rejected fail-closed instead of being silently mapped.
export const DUNGEON_ID = 'ore_vein';
export const BOSS_ID = 'boss_rustpick';
export const UNIQUE_DROP_ID = 'wind_boots';
export const MAX_BLUE_ORE_NODES = 3;
export const UNIQUE_DROP_RATE = 0.35;

const BOSS_PATTERNS = new Set(['idle', 'pickaxe_slam_telegraph', 'defeated']);
const RECEIPT_FIELDS = [
  'receiptId', 'dungeonId', 'bossId', 'dayKey', 'canonicalDay',
  'seed', 'roll', 'grantedDropId',
];
const STATE_FIELDS = [
  'moduleId', 'version', 'dungeonId', 'dayKey', 'canonicalDay',
  'highestCanonicalDay', 'seed', 'blueOreMined', 'bossId', 'bossPattern',
  'bossDefeated', 'drops', 'dailyCompleted', 'rewardReceipts',
  'uniqueDropGranted',
];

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

// Canonical day keys are exactly `day_<positive integer>` with no leading
// zeros, so one calendar day has exactly one key and days compare
// monotonically by their integer. Aliases such as `day_01` are invalid,
// which closes the alias-reset re-grant path.
export function canonicalDayOf(dayKey) {
  if (typeof dayKey !== 'string') return null;
  const match = /^day_([1-9]\d*)$/.exec(dayKey);
  if (!match) return null;
  const day = Number(match[1]);
  return Number.isSafeInteger(day) ? day : null;
}

function isValidSeed(seed) {
  return Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff;
}

// Content-based drop roll: FNV-1a over the full dungeon/boss/seed/dayKey
// string, so same-length day keys (day_1 vs day_2) roll independently
// instead of sharing the old length-only seed. Deterministic in [0, 1);
// a drop is rolled when roll < UNIQUE_DROP_RATE (0.35).
export function uniqueDropRoll(seed, dayKey) {
  if (!isValidSeed(seed) || canonicalDayOf(dayKey) === null) return null;
  const text = `${DUNGEON_ID}:${BOSS_ID}:${seed}:${dayKey}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return mulberry32(hash >>> 0)();
}

// Reads one own data property exactly once via its descriptor. Accessors
// are never invoked, inherited properties are ignored, and throwing or
// revoked Proxies fail closed. Callers must use only the returned snapshot
// value, never re-read the source object, so a Proxy cannot present one
// value during validation and another during use.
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

// Snapshots the named own data fields of a plain (non-array) object once.
// Returns null on any accessor, Proxy trap, or missing required field.
function snapshotFields(obj, fields, { requireAll = true } = {}) {
  if (obj === null || typeof obj !== 'object') return null;
  let isArray;
  try {
    isArray = Array.isArray(obj);
  } catch {
    return null;
  }
  if (isArray) return null;
  const snapshot = {};
  for (const field of fields) {
    const read = readOwnValue(obj, field);
    if (!read.ok || (requireAll && !read.exists)) return null;
    snapshot[field] = read.value;
  }
  return snapshot;
}

// Snapshots an array's elements once via descriptors; holes, accessors,
// and Proxy traps fail closed. Returns fresh plain values only.
function snapshotArray(value, maxLength) {
  let isArray;
  try {
    isArray = Array.isArray(value);
  } catch {
    return null;
  }
  if (!isArray) return null;
  const lengthRead = readOwnValue(value, 'length');
  if (!lengthRead.ok || !lengthRead.exists) return null;
  const length = lengthRead.value;
  if (!Number.isSafeInteger(length) || length < 0 || length > maxLength) return null;
  const items = [];
  for (let i = 0; i < length; i += 1) {
    const read = readOwnValue(value, String(i));
    if (!read.ok || !read.exists) return null;
    items.push(read.value);
  }
  return items;
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

function fail(reason) {
  return deepFreeze({ ok: false, reason });
}

// Validates one persisted reward receipt against the state seed and the
// unique grants that precede it. The roll is recomputed from content, so a
// forged or edited receipt (wrong roll, duplicate unique, wrong day) is
// inconsistent with the snapshot and rejected.
function snapshotReceipt(raw, stateSeed, uniqueAlreadyGranted) {
  const receipt = snapshotFields(raw, RECEIPT_FIELDS);
  if (!receipt) return null;
  const {
    receiptId, dungeonId, bossId, dayKey, canonicalDay, seed, roll, grantedDropId,
  } = receipt;
  if (typeof receiptId !== 'string' || !receiptId || receiptId.length > 128) return null;
  if (dungeonId !== DUNGEON_ID || bossId !== BOSS_ID) return null;
  if (canonicalDayOf(dayKey) === null || canonicalDayOf(dayKey) !== canonicalDay) return null;
  if (seed !== stateSeed) return null;
  if (roll !== uniqueDropRoll(seed, dayKey)) return null;
  const expectedGrant = roll < UNIQUE_DROP_RATE && !uniqueAlreadyGranted
    ? UNIQUE_DROP_ID
    : null;
  if (grantedDropId !== expectedGrant) return null;
  return {
    receiptId, dungeonId, bossId, dayKey, canonicalDay, seed, roll, grantedDropId,
  };
}

// Takes one consistent, fully validated snapshot of `state`. Every field
// is read exactly once through its descriptor and all cross-field
// invariants are checked on that snapshot; anything else fails closed
// with INVALID_STATE. Returns fresh plain objects, so freezing the output
// never freezes (or aliases) caller-owned state.
function snapshotState(state) {
  const snap = snapshotFields(state, STATE_FIELDS);
  if (!snap) return null;
  const {
    moduleId, version, dungeonId, dayKey, canonicalDay, highestCanonicalDay,
    seed, blueOreMined, bossId, bossPattern, bossDefeated, dailyCompleted,
    uniqueDropGranted,
  } = snap;
  if (moduleId !== MODULE_ID || version !== VERSION) return null;
  if (dungeonId !== DUNGEON_ID || bossId !== BOSS_ID) return null;
  if (canonicalDayOf(dayKey) === null || canonicalDayOf(dayKey) !== canonicalDay) return null;
  // The monotonic watermark only ever advances together with the current
  // day (daily_reset is the sole day transition), so they must agree.
  if (highestCanonicalDay !== canonicalDay) return null;
  if (!isValidSeed(seed)) return null;
  if (!Number.isInteger(blueOreMined) || blueOreMined < 0 || blueOreMined > MAX_BLUE_ORE_NODES) {
    return null;
  }
  if (!BOSS_PATTERNS.has(bossPattern)) return null;
  if (typeof bossDefeated !== 'boolean' || typeof dailyCompleted !== 'boolean') return null;
  if (dailyCompleted !== bossDefeated) return null;
  if ((bossPattern === 'defeated') !== bossDefeated) return null;
  if (typeof uniqueDropGranted !== 'boolean') return null;

  const rawReceipts = snapshotArray(snap.rewardReceipts, 100000);
  if (!rawReceipts) return null;
  const rewardReceipts = [];
  const seenReceiptIds = new Set();
  let uniqueGranted = false;
  let previousDay = 0;
  for (const raw of rawReceipts) {
    const receipt = snapshotReceipt(raw, seed, uniqueGranted);
    if (!receipt) return null;
    if (seenReceiptIds.has(receipt.receiptId)) return null;
    seenReceiptIds.add(receipt.receiptId);
    if (receipt.canonicalDay <= previousDay || receipt.canonicalDay > canonicalDay) return null;
    previousDay = receipt.canonicalDay;
    if (receipt.grantedDropId === UNIQUE_DROP_ID) uniqueGranted = true;
    rewardReceipts.push(receipt);
  }
  if (uniqueGranted !== uniqueDropGranted) return null;

  const todayReceipt = rewardReceipts.find((r) => r.canonicalDay === canonicalDay) ?? null;
  if (bossDefeated !== (todayReceipt !== null)) return null;

  const drops = snapshotArray(snap.drops, 1);
  if (!drops) return null;
  const expectedDrops = todayReceipt?.grantedDropId ? [todayReceipt.grantedDropId] : [];
  if (drops.length !== expectedDrops.length || drops[0] !== expectedDrops[0]) return null;

  return {
    moduleId,
    version,
    dungeonId,
    dayKey,
    canonicalDay,
    highestCanonicalDay,
    seed,
    blueOreMined,
    bossId,
    bossPattern,
    bossDefeated,
    drops,
    dailyCompleted,
    rewardReceipts,
    uniqueDropGranted,
  };
}

export function createOreVeinState(dayKey = 'day_1', seed = 7201) {
  const canonicalDay = canonicalDayOf(dayKey);
  if (canonicalDay === null) return fail('INVALID_DAY_KEY');
  if (!isValidSeed(seed)) return fail('INVALID_SEED');
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      moduleId: MODULE_ID,
      version: VERSION,
      dungeonId: DUNGEON_ID,
      dayKey,
      canonicalDay,
      highestCanonicalDay: canonicalDay,
      seed,
      blueOreMined: 0,
      bossId: BOSS_ID,
      bossPattern: 'idle',
      bossDefeated: false,
      drops: [],
      dailyCompleted: false,
      rewardReceipts: [],
      uniqueDropGranted: false,
    },
  });
}

export function stepOreVein(state, input) {
  const snap = snapshotState(state);
  if (!snap) return fail('INVALID_STATE');
  const inputSnap = snapshotFields(input, ['action', 'dayKey', 'hostReceipt'], { requireAll: false });
  if (!inputSnap) return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  const { action } = inputSnap;
  const events = [];
  let receipt = null;

  const next = {
    ...snap,
    drops: [...snap.drops],
    rewardReceipts: snap.rewardReceipts.map((r) => ({ ...r })),
  };

  if (action === 'daily_reset') {
    const newDay = canonicalDayOf(inputSnap.dayKey);
    if (newDay === null) return fail('INVALID_DAY_KEY');
    if (newDay === snap.canonicalDay) return fail('ALREADY_RESET_TODAY');
    // Monotonic canonical day: resetting backwards (e.g. day_2 -> day_1)
    // can never reopen an already-rewarded day.
    if (newDay < snap.highestCanonicalDay) return fail('DAY_REGRESSION_BLOCKED');
    next.dayKey = inputSnap.dayKey;
    next.canonicalDay = newDay;
    next.highestCanonicalDay = newDay;
    next.blueOreMined = 0;
    next.bossPattern = 'idle';
    next.bossDefeated = false;
    next.drops = [];
    next.dailyCompleted = false;
    // rewardReceipts and uniqueDropGranted persist across resets: they are
    // the durable record that blocks re-grants and duplicate uniques.
    events.push(`ORE_VEIN_RESET:${next.dayKey}`);
  } else if (action === 'mine_blue_ore') {
    if (snap.blueOreMined >= MAX_BLUE_ORE_NODES) return fail('ORE_NODES_DEPLETED');
    next.blueOreMined = snap.blueOreMined + 1;
    events.push(`BLUE_ORE_MINED:${next.blueOreMined}`);
  } else if (action === 'boss_slam_telegraph') {
    if (snap.bossDefeated) return fail('BOSS_ALREADY_DEFEATED');
    next.bossPattern = 'pickaxe_slam_telegraph';
    events.push('PICKAXE_SLAM_TELEGRAPH');
  } else if (action === 'defeat_boss') {
    if (snap.dailyCompleted || snap.bossDefeated) return fail('DAILY_LIMIT_REACHED');
    // The host must present its defeat receipt for this exact day and
    // canonical dungeon/boss; a stale-day or replayed receipt grants
    // nothing.
    if (inputSnap.hostReceipt === undefined || inputSnap.hostReceipt === null) {
      return fail('HOST_RECEIPT_REQUIRED');
    }
    const host = snapshotFields(
      inputSnap.hostReceipt,
      ['receiptId', 'dungeonId', 'bossId', 'dayKey'],
    );
    if (!host || typeof host.receiptId !== 'string' || !host.receiptId || host.receiptId.length > 128) {
      return fail('INVALID_HOST_RECEIPT');
    }
    if (host.dayKey !== snap.dayKey) return fail('HOST_RECEIPT_DAY_MISMATCH');
    if (host.dungeonId !== DUNGEON_ID) return fail('HOST_RECEIPT_DUNGEON_MISMATCH');
    if (host.bossId !== BOSS_ID) return fail('HOST_RECEIPT_BOSS_MISMATCH');
    if (snap.rewardReceipts.some((r) => r.receiptId === host.receiptId)) {
      return fail('HOST_RECEIPT_REPLAYED');
    }

    const roll = uniqueDropRoll(snap.seed, snap.dayKey);
    const rolledDrop = roll < UNIQUE_DROP_RATE;
    const grantedDropId = rolledDrop && !snap.uniqueDropGranted ? UNIQUE_DROP_ID : null;
    receipt = {
      receiptId: host.receiptId,
      dungeonId: DUNGEON_ID,
      bossId: BOSS_ID,
      dayKey: snap.dayKey,
      canonicalDay: snap.canonicalDay,
      seed: snap.seed,
      roll,
      grantedDropId,
    };
    next.bossDefeated = true;
    next.dailyCompleted = true;
    next.bossPattern = 'defeated';
    next.drops = grantedDropId ? [grantedDropId] : [];
    next.rewardReceipts = [...next.rewardReceipts, receipt];
    next.uniqueDropGranted = snap.uniqueDropGranted || grantedDropId !== null;
    events.push('ORE_VEIN_BOSS_DEFEATED');
    if (grantedDropId) {
      events.push(`DROP:${grantedDropId}`);
    } else if (rolledDrop) {
      // Rolled the unique again on a later day: already owned, never a
      // second copy.
      events.push(`UNIQUE_DROP_ALREADY_GRANTED:${UNIQUE_DROP_ID}`);
    }
  } else {
    return fail('INVALID_ACTION');
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    receipt,
    state: next,
  });
}
