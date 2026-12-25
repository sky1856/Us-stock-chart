export const MODULE_ID = 'ai_village_safe_zone_leash_v1';
export const VERSION = '1.0.0';

export const VILLAGE_SAFE_RADIUS = 18.0;
export const REGEN_RATIO_PER_SEC = 0.25;
export const VILLAGE_GATES = Object.freeze([
  Object.freeze({ id: 'north_gate', x: 0, z: -18 }),
  Object.freeze({ id: 'south_gate', x: 0, z: 18 }),
  Object.freeze({ id: 'east_gate', x: 18, z: 0 }),
  Object.freeze({ id: 'west_gate', x: -18, z: 0 }),
]);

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

export function isInsideSafeZone(x, z, radius = VILLAGE_SAFE_RADIUS) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(radius) || radius <= 0) {
    return false;
  }
  return Math.hypot(x, z) < radius;
}

export function createMobLeashState(spawnX, spawnZ, maxHp = 200) {
  if (!Number.isFinite(spawnX) || !Number.isFinite(spawnZ) || !Number.isFinite(maxHp) || maxHp <= 0) {
    return deepFreeze({ ok: false, reason: 'INVALID_SPAWN' });
  }
  if (isInsideSafeZone(spawnX, spawnZ)) {
    return deepFreeze({ ok: false, reason: 'SPAWN_INSIDE_SAFE_ZONE' });
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      fsm: 'Idle',
      spawnX,
      spawnZ,
      x: spawnX,
      z: spawnZ,
      hp: maxHp,
      maxHp,
      safeRadius: VILLAGE_SAFE_RADIUS,
    },
  });
}

export function stepMobLeash(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rX = readOwnValue(input, 'nextX');
  const rZ = readOwnValue(input, 'nextZ');
  const rDt = readOwnValue(input, 'dt');
  const rHp = readOwnValue(input, 'hp');
  if (!rX.ok || !rZ.ok || !rDt.ok || !rHp.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  if (!Number.isFinite(rX.value) || !Number.isFinite(rZ.value) || !Number.isFinite(rDt.value) || rDt.value < 0) {
    return deepFreeze({ ok: false, reason: 'INVALID_PARAMS' });
  }

  let fsm = state.fsm;
  let x = rX.value;
  let z = rZ.value;
  let hp = rHp.exists && Number.isFinite(rHp.value) ? Math.max(0, Math.min(state.maxHp, rHp.value)) : state.hp;
  const events = [];

  if (isInsideSafeZone(x, z, state.safeRadius)) {
    // 100% block entry into safe zone and trigger leash return
    const dist = Math.hypot(x, z) || 1;
    const clampScale = (state.safeRadius + 0.5) / dist;
    x = Number((x * clampScale).toFixed(4));
    z = Number((z * clampScale).toFixed(4));
    fsm = 'Leashing';
    events.push('SAFE_ZONE_BLOCKED');
    events.push('LEASH_RESET');
  } else if (fsm === 'Leashing') {
    x = state.spawnX;
    z = state.spawnZ;
    hp = Math.min(state.maxHp, hp + state.maxHp * REGEN_RATIO_PER_SEC * rDt.value);
    events.push('LEASH_REGEN');
    if (hp >= state.maxHp) {
      hp = state.maxHp;
      fsm = 'Idle';
      events.push('LEASH_COMPLETE');
    }
  } else {
    fsm = 'Chase';
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: {
      fsm,
      spawnX: state.spawnX,
      spawnZ: state.spawnZ,
      x,
      z,
      hp: Number(hp.toFixed(4)),
      maxHp: state.maxHp,
      safeRadius: state.safeRadius,
    },
  });
}
