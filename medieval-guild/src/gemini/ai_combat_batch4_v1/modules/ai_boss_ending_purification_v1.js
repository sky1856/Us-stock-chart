export const MODULE_ID = 'ai_boss_ending_purification_v1';
export const VERSION = '1.1.0';

export const REQ_RELIC_LEVEL = 45;
export const MAX_RELIC_LEVEL = 50;
export const REQUIRED_PURIFY_STEPS = 3;

const VALID_DAWN_WEAPONS = Object.create(null);
VALID_DAWN_WEAPONS.dawn_greatsword = true;
VALID_DAWN_WEAPONS.dawn_greatstaff = true;
VALID_DAWN_WEAPONS.dawn_twinblades = true;
VALID_DAWN_WEAPONS.dawn_greatbow = true;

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

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

function fail(reason, extra) {
  return deepFreeze(Object.assign({ ok: false, moduleId: MODULE_ID, version: VERSION, reason }, extra || {}));
}

function isValidId(value) {
  return typeof value === 'string'
    && value.length >= 1 && value.length <= 128
    && value.trim().length >= 1
    && !/[\u0000-\u001f\u007f]/.test(value);
}

function isDawnWeapon(value) {
  return typeof value === 'string'
    && Object.prototype.hasOwnProperty.call(VALID_DAWN_WEAPONS, value);
}

// Descriptor-only snapshot of processedReceiptIds: a real dense array of
// unique id strings, no accessors, holes, extra keys, or Proxy traps.
function snapshotReceiptIds(value) {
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
  if (!rLength.ok || !Number.isSafeInteger(rLength.value) || rLength.value < 0) return { ok: false };
  // Exactly 'length' + one key per index; anything else (extra props,
  // symbols, holes) breaks the hits/receipts accounting.
  if (keys.length !== rLength.value + 1) return { ok: false };
  const ids = [];
  const seen = Object.create(null);
  for (let i = 0; i < rLength.value; i += 1) {
    const r = readOwnValue(value, String(i));
    if (!r.ok || !r.exists || !isValidId(r.value)) return { ok: false };
    if (seen[r.value] === true) return { ok: false };
    seen[r.value] = true;
    ids.push(r.value);
  }
  return { ok: true, ids };
}

// Full descriptor snapshot + internal-consistency check of the state.
// State properties are never read directly, so a throwing getter (e.g. on
// epilogueTriggered) fails closed instead of throwing out of this module.
function snapshotState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return { ok: false, reason: 'INVALID_STATE' };
  const fields = ['stage', 'purifyHits', 'blackSaltCrystalBroken', 'kingRescued',
    'epilogueTriggered', 'usedWeaponId', 'processedReceiptIds',
    'battleSessionId', 'weaponUid', 'ownerId'];
  const snap = {};
  for (const field of fields) {
    const r = readOwnValue(state, field);
    if (!r.ok) return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    if (!r.exists) return { ok: false, reason: 'INVALID_STATE' };
    snap[field] = r.value;
  }
  const hits = snap.purifyHits;
  if (!Number.isSafeInteger(hits) || hits < 0 || hits > REQUIRED_PURIFY_STEPS) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  const receipts = snapshotReceiptIds(snap.processedReceiptIds);
  if (!receipts.ok) return { ok: false, reason: 'INVALID_STATE' };
  // Forged progress (e.g. purifyHits=2 with no receipts) is rejected:
  // every counted hit must be backed by exactly one processed receipt.
  if (receipts.ids.length !== hits) return { ok: false, reason: 'STATE_HITS_RECEIPTS_MISMATCH' };
  const done = hits >= REQUIRED_PURIFY_STEPS;
  const expectedStage = done ? 'Epilogue' : (hits === 0 ? 'Corrupted' : 'Purifying');
  if (snap.stage !== expectedStage) return { ok: false, reason: 'INVALID_STATE' };
  if (snap.blackSaltCrystalBroken !== done
    || snap.kingRescued !== done
    || snap.epilogueTriggered !== done) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (hits === 0) {
    if (snap.usedWeaponId !== null || snap.weaponUid !== null
      || snap.ownerId !== null || snap.battleSessionId !== null) {
      return { ok: false, reason: 'INVALID_STATE' };
    }
  } else if (!isDawnWeapon(snap.usedWeaponId)
    || !isValidId(snap.weaponUid)
    || !isValidId(snap.ownerId)
    || !isValidId(snap.battleSessionId)) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  snap.processedReceiptIds = receipts.ids;
  return { ok: true, state: snap };
}

export function createEndingPurificationState() {
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      stage: 'Corrupted',
      purifyHits: 0,
      blackSaltCrystalBroken: false,
      kingRescued: false,
      epilogueTriggered: false,
      usedWeaponId: null,
      weaponUid: null,
      ownerId: null,
      battleSessionId: null,
      processedReceiptIds: [],
    },
  });
}

export function advanceEndingPurification(state, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return fail('INVALID_INPUT');
  }
  const snapResult = snapshotState(state);
  if (!snapResult.ok) return fail(snapResult.reason);
  const snap = snapResult.state;

  const rWeapon = readOwnValue(input, 'weaponId');
  const rLevel = readOwnValue(input, 'weaponLevel');
  const rAura = readOwnValue(input, 'flameAuraActive');
  const rWindow = readOwnValue(input, 'purifyWindowOpen');
  const rReceiptId = readOwnValue(input, 'receiptId');
  const rSessionId = readOwnValue(input, 'battleSessionId');
  const rWeaponUid = readOwnValue(input, 'weaponUid');
  const rOwnerId = readOwnValue(input, 'ownerId');
  if (!rWeapon.ok || !rLevel.ok || !rAura.ok || !rWindow.ok
    || !rReceiptId.ok || !rSessionId.ok || !rWeaponUid.ok || !rOwnerId.ok) {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
  if (!isValidId(rReceiptId.value)) return fail('RECEIPT_ID_REQUIRED');
  if (!isValidId(rSessionId.value)) return fail('BATTLE_SESSION_ID_REQUIRED');
  if (!isValidId(rWeaponUid.value)) return fail('WEAPON_UID_REQUIRED');
  if (!isValidId(rOwnerId.value)) return fail('OWNER_ID_REQUIRED');

  // Completion is terminal: the shatter/rescue/epilogue events fire exactly
  // once, on the transition into Epilogue, and never again.
  if (snap.epilogueTriggered) return fail('ALREADY_COMPLETED');
  // Idempotency: a receipt counts once. Resending the same input (same
  // receiptId) can never advance purifyHits a second time.
  if (snap.processedReceiptIds.includes(rReceiptId.value)) return fail('DUPLICATE_RECEIPT');

  if (!isDawnWeapon(rWeapon.value)) return fail('INVALID_DAWN_WEAPON');
  if (!Number.isSafeInteger(rLevel.value) || rLevel.value < REQ_RELIC_LEVEL || rLevel.value > MAX_RELIC_LEVEL) {
    return fail(rLevel.value > MAX_RELIC_LEVEL ? 'WEAPON_LEVEL_TOO_HIGH' : 'WEAPON_LEVEL_TOO_LOW');
  }
  if (rAura.value !== true) return fail('FLAME_AURA_REQUIRED');
  if (rWindow.value !== true) return fail('PURIFY_WINDOW_CLOSED');

  // The weapon/owner/session bound on the first hit are fixed for the whole
  // purification; swapping any of them mid-sequence is forbidden.
  if (snap.purifyHits > 0) {
    if (rWeapon.value !== snap.usedWeaponId || rWeaponUid.value !== snap.weaponUid) {
      return fail('WEAPON_CHANGE_FORBIDDEN');
    }
    if (rOwnerId.value !== snap.ownerId) return fail('OWNER_MISMATCH');
    if (rSessionId.value !== snap.battleSessionId) return fail('BATTLE_SESSION_MISMATCH');
  }

  const hits = snap.purifyHits + 1;
  const events = [`PURIFY_PULSE:${hits}`];
  const broken = hits >= REQUIRED_PURIFY_STEPS;
  if (broken) {
    events.push('BLACK_SALT_CRYSTAL_SHATTERED');
    events.push('KING_RESCUED');
    events.push('EPILOGUE_TRIGGERED');
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    receiptId: rReceiptId.value,
    battleSessionId: rSessionId.value,
    weaponUid: rWeaponUid.value,
    ownerId: rOwnerId.value,
    events,
    state: {
      stage: broken ? 'Epilogue' : 'Purifying',
      purifyHits: hits,
      blackSaltCrystalBroken: broken,
      kingRescued: broken,
      epilogueTriggered: broken,
      usedWeaponId: rWeapon.value,
      weaponUid: rWeaponUid.value,
      ownerId: rOwnerId.value,
      battleSessionId: rSessionId.value,
      processedReceiptIds: snap.processedReceiptIds.concat([rReceiptId.value]),
    },
  });
}
