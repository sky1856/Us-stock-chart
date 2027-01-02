export const MODULE_ID = 'ai_siege_trebuchet_v1';
export const VERSION = '1.1.0';

export const TREBUCHET_COOLDOWN_SEC = 9.0;
export const FLIGHT_DURATION_SEC = 2.6;
export const WARNING_LEAD_SEC = 1.6;
export const WALL_DAMAGE_PER_HIT = 280;
export const IMPACT_RADIUS = 4.5;
// Bounded idempotency ledger kept inside the state snapshot. When it is
// full, new shots are refused (fail closed) instead of evicting an old id
// and silently allowing that receipt to be replayed; the host checkpoints
// or starts a fresh siege state.
export const MAX_PROCESSED_SHOT_IDS = 256;

const MAX_WALL_HP = 1_000_000_000;
const MAX_TARGET_COORD = 100_000;
const SHOT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const FSM_STATES = new Set(['Ready', 'InFlight', 'Reloading', 'Breached']);
const STATE_KEYS = new Set([
  'fsm',
  'cooldownRemaining',
  'flightTimer',
  'targetX',
  'targetZ',
  'wallHp',
  'wallMaxHp',
  'shotsFired',
  'wallBreached',
  'processedShotIds',
]);

// Descriptor snapshot read: never invokes a getter, and a throwing Proxy
// trap fails closed instead of leaking a partially-read value.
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

function isPlainObject(obj) {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return false;
  let proto;
  try {
    proto = Object.getPrototypeOf(obj);
  } catch {
    return false;
  }
  return proto === Object.prototype || proto === null;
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

function round4(value) {
  return Number(value.toFixed(4));
}

function isFiniteInRange(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value)
    && value >= min && value <= max;
}

function isValidShotId(value) {
  return typeof value === 'string' && SHOT_ID_PATTERN.test(value);
}

// Snapshot-copy processedShotIds through descriptors: rejects accessors,
// holes, Proxy traps, duplicates, malformed ids and over-cap arrays, so a
// hostile/tampered array cannot smuggle a replay past the duplicate check.
function snapshotProcessedShotIds(raw) {
  let isArray;
  try {
    isArray = Array.isArray(raw);
  } catch {
    return { ok: false };
  }
  if (!isArray) return { ok: false };
  const rLength = readOwnValue(raw, 'length');
  if (!rLength.ok || !rLength.exists
    || !Number.isInteger(rLength.value)
    || rLength.value < 0 || rLength.value > MAX_PROCESSED_SHOT_IDS) {
    return { ok: false };
  }
  const ids = [];
  const seen = new Set();
  for (let i = 0; i < rLength.value; i += 1) {
    const rItem = readOwnValue(raw, String(i));
    if (!rItem.ok || !rItem.exists || !isValidShotId(rItem.value)
      || seen.has(rItem.value)) {
      return { ok: false };
    }
    seen.add(rItem.value);
    ids.push(rItem.value);
  }
  return { ok: true, ids };
}

// Full descriptor snapshot of the incoming state. Values are copied once,
// up front: getters/Proxies cannot change a field between validation and
// use, and any enum/range/cross-field inconsistency fails closed with
// INVALID_STATE instead of being "repaired" into a second breach or shot.
function snapshotState(state) {
  if (!isPlainObject(state)) return { ok: false };
  let keys;
  try {
    keys = Reflect.ownKeys(state);
  } catch {
    return { ok: false };
  }
  if (keys.length !== STATE_KEYS.size) return { ok: false };
  for (let i = 0; i < keys.length; i += 1) {
    if (typeof keys[i] !== 'string' || !STATE_KEYS.has(keys[i])) return { ok: false };
  }
  const raw = {};
  for (const key of STATE_KEYS) {
    const r = readOwnValue(state, key);
    if (!r.ok || !r.exists) return { ok: false };
    raw[key] = r.value;
  }

  if (!FSM_STATES.has(raw.fsm)) return { ok: false };
  if (!isFiniteInRange(raw.cooldownRemaining, 0, TREBUCHET_COOLDOWN_SEC)) return { ok: false };
  if (!isFiniteInRange(raw.flightTimer, 0, FLIGHT_DURATION_SEC)) return { ok: false };
  if (!isFiniteInRange(raw.targetX, -MAX_TARGET_COORD, MAX_TARGET_COORD)) return { ok: false };
  if (!isFiniteInRange(raw.targetZ, -MAX_TARGET_COORD, MAX_TARGET_COORD)) return { ok: false };
  if (!isFiniteInRange(raw.wallMaxHp, Number.MIN_VALUE, MAX_WALL_HP)
    || raw.wallMaxHp <= 0) return { ok: false };
  if (!isFiniteInRange(raw.wallHp, 0, raw.wallMaxHp)) return { ok: false };
  if (!Number.isInteger(raw.shotsFired)
    || raw.shotsFired < 0 || raw.shotsFired > MAX_PROCESSED_SHOT_IDS) return { ok: false };
  if (typeof raw.wallBreached !== 'boolean') return { ok: false };

  const processed = snapshotProcessedShotIds(raw.processedShotIds);
  if (!processed.ok) return { ok: false };
  // Every accepted shot consumes exactly one receipt id, atomically.
  if (processed.ids.length !== raw.shotsFired) return { ok: false };

  // Breach is terminal and singular: flag, hp and fsm must agree. A state
  // claiming wallHp 0 without the flag (or the flag with hp left, or a
  // non-terminal fsm) is tampered/inconsistent and is rejected rather
  // than emitting WALL_BREACHED (again).
  if (raw.wallBreached !== (raw.wallHp === 0)) return { ok: false };
  if (raw.wallBreached !== (raw.fsm === 'Breached')) return { ok: false };
  if (raw.fsm !== 'InFlight' && raw.flightTimer !== 0) return { ok: false };

  return {
    ok: true,
    state: {
      fsm: raw.fsm,
      cooldownRemaining: raw.cooldownRemaining,
      flightTimer: raw.flightTimer,
      targetX: raw.targetX,
      targetZ: raw.targetZ,
      wallHp: raw.wallHp,
      wallMaxHp: raw.wallMaxHp,
      shotsFired: raw.shotsFired,
      wallBreached: raw.wallBreached,
      processedShotIds: processed.ids,
    },
  };
}

export function createTrebuchetState(wallMaxHp = 2000) {
  if (!isFiniteInRange(wallMaxHp, Number.MIN_VALUE, MAX_WALL_HP) || wallMaxHp <= 0) {
    return fail('INVALID_WALL_HP');
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      fsm: 'Ready',
      cooldownRemaining: 0,
      flightTimer: 0,
      targetX: 0,
      targetZ: 0,
      wallHp: wallMaxHp,
      wallMaxHp,
      shotsFired: 0,
      wallBreached: false,
      processedShotIds: [],
    },
  });
}

export function stepTrebuchet(state, input) {
  if (!input || typeof input !== 'object') {
    return fail('INVALID_INPUT');
  }
  const snap = snapshotState(state);
  if (!snap.ok) return fail('INVALID_STATE');
  const s = snap.state;

  const rDt = readOwnValue(input, 'dt');
  const rFire = readOwnValue(input, 'fire');
  const rTx = readOwnValue(input, 'targetX');
  const rTz = readOwnValue(input, 'targetZ');
  const rShot = readOwnValue(input, 'shotReceiptId');
  if (!rDt.ok || !rFire.ok || !rTx.ok || !rTz.ok || !rShot.ok) {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
  if (!isFiniteInRange(rDt.value, 0, 5)) {
    return fail('INVALID_DT');
  }
  if (rFire.exists && typeof rFire.value !== 'boolean') {
    return fail('INVALID_FIRE');
  }
  if (rShot.exists && rShot.value !== undefined && !isValidShotId(rShot.value)) {
    return fail('INVALID_SHOT_RECEIPT_ID');
  }
  const dt = rDt.value;
  const wantsFire = rFire.value === true;

  // A shot is a settlement-like action: it needs a host-issued receipt id,
  // each id fires at most once, and a breached wall accepts no more shots.
  // Rejected attempts consume nothing, so the host can retry the same id
  // after fixing the cause (except duplicates/breach, which are final).
  if (wantsFire) {
    if (s.wallBreached) return fail('WALL_ALREADY_BREACHED');
    if (!rShot.exists || rShot.value === undefined) {
      return fail('SHOT_RECEIPT_REQUIRED');
    }
    if (s.processedShotIds.includes(rShot.value)) {
      return fail('DUPLICATE_SHOT_RECEIPT_ID');
    }
    if (s.processedShotIds.length >= MAX_PROCESSED_SHOT_IDS) {
      return fail('PROCESSED_SHOT_IDS_FULL');
    }
    if (!isFiniteInRange(rTx.value, -MAX_TARGET_COORD, MAX_TARGET_COORD)
      || !isFiniteInRange(rTz.value, -MAX_TARGET_COORD, MAX_TARGET_COORD)) {
      return fail('INVALID_TARGET_COORDS');
    }
  }

  const events = [];
  let { fsm } = s;
  // Round before deciding transitions so the emitted state always
  // satisfies the snapshot invariants checked on the next step.
  let cooldown = round4(Math.max(0, s.cooldownRemaining - dt));
  let flight = s.flightTimer;
  let tx = s.targetX;
  let tz = s.targetZ;
  let wallHp = s.wallHp;
  let shots = s.shotsFired;
  let wallBreached = s.wallBreached;
  let processedShotIds = s.processedShotIds;
  let arcProgress = 0;
  let firedShotReceiptId = null;

  if (fsm === 'Breached') {
    // Terminal: no events, no timers, WALL_BREACHED is never re-emitted.
    cooldown = s.cooldownRemaining;
    flight = 0;
  } else if (fsm === 'Ready' && wantsFire && cooldown <= 0) {
    fsm = 'InFlight';
    tx = rTx.value;
    tz = rTz.value;
    flight = 0;
    cooldown = TREBUCHET_COOLDOWN_SEC;
    shots += 1;
    processedShotIds = [...s.processedShotIds, rShot.value];
    firedShotReceiptId = rShot.value;
    events.push('TREBUCHET_FIRED');
  } else if (fsm === 'InFlight') {
    const prevFlight = flight;
    flight = round4(flight + dt);
    arcProgress = Math.min(1, flight / FLIGHT_DURATION_SEC);
    const warningAt = FLIGHT_DURATION_SEC - WARNING_LEAD_SEC;
    if (flight >= warningAt && prevFlight < warningAt) {
      events.push('IMPACT_WARNING_ON');
    }
    if (flight >= FLIGHT_DURATION_SEC) {
      wallHp = Math.max(0, wallHp - WALL_DAMAGE_PER_HIT);
      flight = 0;
      arcProgress = 1;
      if (wallHp <= 0 && !wallBreached) {
        // The one and only breach transition for this siege.
        wallBreached = true;
        fsm = 'Breached';
        events.push('WALL_BREACHED');
      } else {
        fsm = cooldown <= 0 ? 'Ready' : 'Reloading';
        events.push('TREBUCHET_IMPACT');
      }
    }
  } else if (fsm === 'Reloading' && cooldown <= 0) {
    fsm = 'Ready';
    events.push('TREBUCHET_READY');
  }
  // A fire request while InFlight/Reloading (or Ready on cooldown) is not
  // queued and does not consume its receipt id; retry it once Ready.

  // Normalized parabolic height: 4 * p * (1 - p)
  const arcHeightRatio = Number((4 * arcProgress * (1 - arcProgress)).toFixed(4));

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    arcHeightRatio,
    impactRadius: IMPACT_RADIUS,
    shotReceiptId: firedShotReceiptId,
    state: {
      fsm,
      cooldownRemaining: cooldown,
      flightTimer: flight,
      targetX: tx,
      targetZ: tz,
      wallHp,
      wallMaxHp: s.wallMaxHp,
      shotsFired: shots,
      wallBreached,
      processedShotIds,
    },
  });
}
