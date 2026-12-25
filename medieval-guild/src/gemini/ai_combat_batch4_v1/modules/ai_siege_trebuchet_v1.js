export const MODULE_ID = 'ai_siege_trebuchet_v1';
export const VERSION = '1.0.0';

export const TREBUCHET_COOLDOWN_SEC = 9.0;
export const FLIGHT_DURATION_SEC = 2.6;
export const WARNING_LEAD_SEC = 1.6;
export const WALL_DAMAGE_PER_HIT = 280;
export const IMPACT_RADIUS = 4.5;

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

export function createTrebuchetState(wallMaxHp = 2000) {
  if (typeof wallMaxHp !== 'number' || !Number.isFinite(wallMaxHp) || wallMaxHp <= 0) {
    return deepFreeze({ ok: false, reason: 'INVALID_WALL_HP' });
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
    },
  });
}

export function stepTrebuchet(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rDt = readOwnValue(input, 'dt');
  const rFire = readOwnValue(input, 'fire');
  const rTx = readOwnValue(input, 'targetX');
  const rTz = readOwnValue(input, 'targetZ');
  if (!rDt.ok || !rFire.ok || !rTx.ok || !rTz.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  if (typeof rDt.value !== 'number' || !Number.isFinite(rDt.value) || rDt.value < 0 || rDt.value > 5) {
    return deepFreeze({ ok: false, reason: 'INVALID_DT' });
  }
  const dt = rDt.value;
  const events = [];
  let fsm = state.fsm;
  let cooldown = Math.max(0, state.cooldownRemaining - dt);
  let flight = state.flightTimer;
  let tx = state.targetX;
  let tz = state.targetZ;
  let wallHp = state.wallHp;
  let shots = state.shotsFired;
  let arcProgress = 0;

  if (fsm === 'Ready' && rFire.value === true && cooldown <= 0) {
    if (typeof rTx.value !== 'number' || !Number.isFinite(rTx.value) || typeof rTz.value !== 'number' || !Number.isFinite(rTz.value)) {
      return deepFreeze({ ok: false, reason: 'INVALID_TARGET_COORDS' });
    }
    fsm = 'InFlight';
    tx = rTx.value;
    tz = rTz.value;
    flight = 0;
    cooldown = TREBUCHET_COOLDOWN_SEC;
    shots += 1;
    events.push('TREBUCHET_FIRED');
  } else if (fsm === 'InFlight') {
    flight += dt;
    arcProgress = Math.min(1, flight / FLIGHT_DURATION_SEC);
    if (flight >= FLIGHT_DURATION_SEC - WARNING_LEAD_SEC && flight - dt < FLIGHT_DURATION_SEC - WARNING_LEAD_SEC) {
      events.push('IMPACT_WARNING_ON');
    }
    if (flight >= FLIGHT_DURATION_SEC) {
      wallHp = Math.max(0, wallHp - WALL_DAMAGE_PER_HIT);
      events.push(wallHp <= 0 ? 'WALL_BREACHED' : 'TREBUCHET_IMPACT');
      fsm = cooldown <= 0 ? 'Ready' : 'Reloading';
      flight = 0;
      arcProgress = 1;
    }
  } else if (fsm === 'Reloading' && cooldown <= 0) {
    fsm = 'Ready';
    events.push('TREBUCHET_READY');
  }

  // Normalized parabolic height: 4 * p * (1 - p)
  const arcHeightRatio = Number((4 * arcProgress * (1 - arcProgress)).toFixed(4));

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    arcHeightRatio,
    impactRadius: IMPACT_RADIUS,
    state: {
      fsm,
      cooldownRemaining: Number(cooldown.toFixed(4)),
      flightTimer: Number(flight.toFixed(4)),
      targetX: tx,
      targetZ: tz,
      wallHp,
      wallMaxHp: state.wallMaxHp,
      shotsFired: shots,
    },
  });
}
