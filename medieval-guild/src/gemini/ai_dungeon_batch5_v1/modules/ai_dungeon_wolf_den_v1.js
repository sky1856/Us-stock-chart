export const MODULE_ID = 'ai_dungeon_wolf_den_v1';
export const VERSION = '1.1.0';

export const ZONES = Object.freeze(['entrance_safe', 'curved_stream_fork', 'boss_hall']);
export const BOSS_ID = 'boss_ashfang';

const STATE_KEYS = Object.freeze([
  'dungeonId',
  'zoneIndex',
  'zone',
  'forkCleared',
  'bossId',
  'bossHp',
  'bossMaxHp',
  'telegraphActive',
  'cleared',
  'chestClaimed',
  'returnPortalOpen',
  'combatReceiptIds',
  'clearReceiptId',
  'chestReceiptId',
]);
const STATE_KEY_SET = new Set(STATE_KEYS);
const MAX_COMBAT_RECEIPTS = 10000;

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

function isValidReceiptId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 256;
}

// Snapshot the receipt list through descriptors only: never invoke getters,
// iterators, or [[Get]] on a host-supplied (possibly Proxy) array.
function snapshotReceiptList(value) {
  let isArray;
  try {
    isArray = Array.isArray(value);
  } catch {
    return { ok: false };
  }
  if (!isArray) return { ok: false };

  let keys;
  try {
    keys = Reflect.ownKeys(value);
  } catch {
    return { ok: false };
  }
  const rLength = readOwnValue(value, 'length');
  if (!rLength.ok || !rLength.exists) return { ok: false };
  const length = rLength.value;
  if (!Number.isInteger(length) || length < 0 || length > MAX_COMBAT_RECEIPTS) return { ok: false };
  // Exactly `length` plus one data descriptor per index: no holes, no extras.
  if (keys.length !== length + 1) return { ok: false };

  const receipts = [];
  for (let i = 0; i < length; i += 1) {
    const r = readOwnValue(value, String(i));
    if (!r.ok || !r.exists || !isValidReceiptId(r.value)) return { ok: false };
    receipts.push(r.value);
  }
  return { ok: true, value: receipts };
}

// Read the host-supplied state exactly once per field via own-property
// descriptors (getters/setters and throwing Proxy traps fail closed), then
// validate the detached snapshot for internal consistency. Nothing outside
// this function ever touches the original state object again, so a Proxy
// cannot change values between validation and use.
function snapshotState(state) {
  if (state === null || typeof state !== 'object') return { ok: false, reason: 'INVALID_STATE' };
  let stateIsArray;
  try {
    stateIsArray = Array.isArray(state);
  } catch {
    return { ok: false, reason: 'STATE_ACCESSOR_OR_PROXY_FORBIDDEN' };
  }
  if (stateIsArray) return { ok: false, reason: 'INVALID_STATE' };

  let keys;
  try {
    keys = Reflect.ownKeys(state);
  } catch {
    return { ok: false, reason: 'STATE_ACCESSOR_OR_PROXY_FORBIDDEN' };
  }
  if (keys.length !== STATE_KEYS.length || keys.some((k) => !STATE_KEY_SET.has(k))) {
    return { ok: false, reason: 'INVALID_STATE' };
  }

  const snap = {};
  for (const key of STATE_KEYS) {
    const r = readOwnValue(state, key);
    if (!r.ok) return { ok: false, reason: 'STATE_ACCESSOR_OR_PROXY_FORBIDDEN' };
    if (!r.exists) return { ok: false, reason: 'INVALID_STATE' };
    snap[key] = r.value;
  }

  const receipts = snapshotReceiptList(snap.combatReceiptIds);
  if (!receipts.ok) return { ok: false, reason: 'INVALID_STATE' };
  snap.combatReceiptIds = receipts.value;

  if (!isConsistentState(snap)) return { ok: false, reason: 'INVALID_STATE' };
  return { ok: true, value: snap };
}

function isConsistentState(s) {
  if (s.dungeonId !== 'wolf_den') return false;
  if (!Number.isInteger(s.zoneIndex) || s.zoneIndex < 0 || s.zoneIndex >= ZONES.length) return false;
  if (s.zone !== ZONES[s.zoneIndex]) return false;
  if (s.bossId !== BOSS_ID) return false;
  if (typeof s.forkCleared !== 'boolean') return false;
  if (typeof s.telegraphActive !== 'boolean') return false;
  if (typeof s.cleared !== 'boolean') return false;
  if (typeof s.chestClaimed !== 'boolean') return false;
  if (typeof s.returnPortalOpen !== 'boolean') return false;
  if (!Number.isFinite(s.bossMaxHp) || s.bossMaxHp <= 0) return false;
  if (!Number.isFinite(s.bossHp) || s.bossHp < 0 || s.bossHp > s.bossMaxHp) return false;

  // Zone progression invariants.
  if (s.zoneIndex === 0 && s.forkCleared) return false;
  if (s.zoneIndex === 2 && !s.forkCleared) return false;
  if (s.zoneIndex !== 2 && s.telegraphActive) return false;
  if (s.zoneIndex !== 2 && (s.bossHp !== s.bossMaxHp || s.combatReceiptIds.length !== 0)) return false;

  // Clear invariants: cleared is exactly "boss HP reached 0 in the boss hall",
  // and the return portal opens exactly with the clear. A forged
  // cleared=true with HP still at full (or HP 0 without cleared) is rejected
  // before any chest/portal logic can act on it.
  if (s.cleared !== (s.bossHp === 0)) return false;
  if (s.cleared && s.zoneIndex !== 2) return false;
  if (s.returnPortalOpen !== s.cleared) return false;
  if (s.cleared && s.telegraphActive) return false;
  if (s.chestClaimed && !s.cleared) return false;

  // Receipt invariants: every HP loss and the clear/chest must be backed by
  // host receipts, present exactly when the corresponding event happened,
  // and no receipt id may be reused across combat/clear/chest.
  if (s.bossHp < s.bossMaxHp && s.combatReceiptIds.length === 0) return false;
  if (s.cleared && s.combatReceiptIds.length === 0) return false;
  if (s.cleared !== isValidReceiptId(s.clearReceiptId)) return false;
  if (!s.cleared && s.clearReceiptId !== null) return false;
  if (s.chestClaimed !== isValidReceiptId(s.chestReceiptId)) return false;
  if (!s.chestClaimed && s.chestReceiptId !== null) return false;

  const seen = new Set();
  for (const id of s.combatReceiptIds) {
    if (seen.has(id)) return false;
    seen.add(id);
  }
  if (s.clearReceiptId !== null) {
    if (seen.has(s.clearReceiptId)) return false;
    seen.add(s.clearReceiptId);
  }
  if (s.chestReceiptId !== null && seen.has(s.chestReceiptId)) return false;

  return true;
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

export function createWolfDenState(bossMaxHp = 1200) {
  if (!Number.isFinite(bossMaxHp) || bossMaxHp <= 0) {
    return deepFreeze({ ok: false, reason: 'INVALID_BOSS_HP' });
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      dungeonId: 'wolf_den',
      zoneIndex: 0,
      zone: ZONES[0],
      forkCleared: false,
      bossId: BOSS_ID,
      bossHp: bossMaxHp,
      bossMaxHp,
      telegraphActive: false,
      cleared: false,
      chestClaimed: false,
      returnPortalOpen: false,
      combatReceiptIds: [],
      clearReceiptId: null,
      chestReceiptId: null,
    },
  });
}

export function stepWolfDen(state, input) {
  if (!input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const snapshot = snapshotState(state);
  if (!snapshot.ok) {
    return deepFreeze({ ok: false, reason: snapshot.reason });
  }
  const s = snapshot.value;

  const rAction = readOwnValue(input, 'action');
  const rDamage = readOwnValue(input, 'damage');
  const rCombatReceipt = readOwnValue(input, 'combatReceiptId');
  const rClearReceipt = readOwnValue(input, 'clearReceiptId');
  const rChestReceipt = readOwnValue(input, 'chestReceiptId');
  if (!rAction.ok || !rDamage.ok || !rCombatReceipt.ok || !rClearReceipt.ok || !rChestReceipt.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  // Any receipt id the host supplies must be well-formed, even on actions
  // that end up not consuming it.
  for (const r of [rCombatReceipt, rClearReceipt, rChestReceipt]) {
    if (r.exists && r.value !== undefined && !isValidReceiptId(r.value)) {
      return deepFreeze({ ok: false, reason: 'INVALID_RECEIPT' });
    }
  }

  const action = rAction.value;
  const events = [];
  let { zoneIndex, forkCleared, bossHp, telegraphActive, cleared, chestClaimed, returnPortalOpen } = s;
  let combatReceiptIds = s.combatReceiptIds;
  let clearReceiptId = s.clearReceiptId;
  let chestReceiptId = s.chestReceiptId;

  const usedReceiptIds = new Set(combatReceiptIds);
  if (clearReceiptId !== null) usedReceiptIds.add(clearReceiptId);
  if (chestReceiptId !== null) usedReceiptIds.add(chestReceiptId);

  if (action === 'enter_fork' && zoneIndex === 0) {
    zoneIndex = 1;
    events.push('ZONE_CURVED_STREAM_FORK');
  } else if (action === 'clear_fork' && zoneIndex === 1) {
    if (forkCleared) {
      return deepFreeze({ ok: false, reason: 'FORK_ALREADY_CLEARED' });
    }
    forkCleared = true;
    events.push('FORK_CLEARED');
  } else if (action === 'enter_boss' && zoneIndex === 1 && forkCleared) {
    zoneIndex = 2;
    events.push('ZONE_BOSS_HALL');
  } else if (action === 'boss_telegraph' && zoneIndex === 2 && !cleared) {
    telegraphActive = true;
    events.push('ASH_FANG_RED_TELEGRAPH');
  } else if (action === 'boss_damage' && zoneIndex === 2 && !cleared) {
    const dmg = rDamage.value;
    if (typeof dmg !== 'number' || !Number.isFinite(dmg) || dmg < 0) {
      return deepFreeze({ ok: false, reason: 'INVALID_DAMAGE' });
    }
    // One host combat receipt per damage application; replays are rejected
    // before HP changes.
    if (!isValidReceiptId(rCombatReceipt.value)) {
      return deepFreeze({ ok: false, reason: 'COMBAT_RECEIPT_REQUIRED' });
    }
    if (usedReceiptIds.has(rCombatReceipt.value)) {
      return deepFreeze({ ok: false, reason: 'DUPLICATE_RECEIPT' });
    }
    const nextHp = Math.max(0, bossHp - dmg);
    if (nextHp === 0) {
      // The killing blow also consumes a distinct one-time clear receipt;
      // without it the whole step fails atomically (no HP/receipt change).
      if (!isValidReceiptId(rClearReceipt.value)) {
        return deepFreeze({ ok: false, reason: 'CLEAR_RECEIPT_REQUIRED' });
      }
      if (rClearReceipt.value === rCombatReceipt.value || usedReceiptIds.has(rClearReceipt.value)) {
        return deepFreeze({ ok: false, reason: 'DUPLICATE_RECEIPT' });
      }
      clearReceiptId = rClearReceipt.value;
      cleared = true;
      returnPortalOpen = true;
    } else if (isValidReceiptId(rClearReceipt.value) && usedReceiptIds.has(rClearReceipt.value)) {
      return deepFreeze({ ok: false, reason: 'DUPLICATE_RECEIPT' });
    }
    bossHp = nextHp;
    telegraphActive = false;
    combatReceiptIds = [...combatReceiptIds, rCombatReceipt.value];
    events.push('ASH_FANG_HIT');
    if (cleared) {
      events.push('WOLF_DEN_CLEARED');
      events.push('RETURN_PORTAL_OPENED');
    }
  } else if (action === 'claim_chest') {
    if (!cleared) return deepFreeze({ ok: false, reason: 'NOT_CLEARED' });
    if (chestClaimed) return deepFreeze({ ok: false, reason: 'CHEST_ALREADY_CLAIMED' });
    if (!isValidReceiptId(rChestReceipt.value)) {
      return deepFreeze({ ok: false, reason: 'CHEST_RECEIPT_REQUIRED' });
    }
    if (usedReceiptIds.has(rChestReceipt.value)) {
      return deepFreeze({ ok: false, reason: 'DUPLICATE_RECEIPT' });
    }
    chestClaimed = true;
    chestReceiptId = rChestReceipt.value;
    events.push('TREASURE_CHEST_CLAIMED');
  } else {
    return deepFreeze({ ok: false, reason: 'INVALID_TRANSITION' });
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: {
      dungeonId: s.dungeonId,
      zoneIndex,
      zone: ZONES[zoneIndex],
      forkCleared,
      bossId: s.bossId,
      bossHp,
      bossMaxHp: s.bossMaxHp,
      telegraphActive,
      cleared,
      chestClaimed,
      returnPortalOpen,
      combatReceiptIds,
      clearReceiptId,
      chestReceiptId,
    },
  });
}
