export const MODULE_ID = 'ai_mob_leash_respawn_v1';
export const VERSION = '1.0.0';

export const DEFAULT_AGGRO_RADIUS = 8.5;
export const MAX_CONCURRENT_CHASERS = 3;
export const RESPAWN_MIN_SEC = 18;
export const RESPAWN_MAX_SEC = 25;
export const POPIN_GUARD_DIST = 14.0;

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

export function seededRespawnDelay(seed) {
  const s = (Math.abs(Math.trunc(Number(seed) || 0)) * 1664525 + 1013904223) >>> 0;
  const span = RESPAWN_MAX_SEC - RESPAWN_MIN_SEC + 1; // 18..25 inclusive
  return RESPAWN_MIN_SEC + (s % span);
}

export function evaluateAggroCap(input) {
  if (!input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rDist = readOwnValue(input, 'distanceToPlayer');
  const rActive = readOwnValue(input, 'activeChasers');
  const rSafe = readOwnValue(input, 'inVillageSafeZone');
  const rCap = readOwnValue(input, 'maxChasers');
  if (!rDist.ok || !rActive.ok || !rSafe.ok || !rCap.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  if (!Number.isFinite(rDist.value) || rDist.value < 0 || !Number.isInteger(rActive.value) || rActive.value < 0) {
    return deepFreeze({ ok: false, reason: 'INVALID_PARAMS' });
  }
  const cap = rCap.exists ? rCap.value : MAX_CONCURRENT_CHASERS;
  if (!Number.isInteger(cap) || cap < 1 || cap > 3) {
    return deepFreeze({ ok: false, reason: 'INVALID_CHASE_CAP' });
  }
  if (rSafe.value === true) {
    return deepFreeze({ ok: true, moduleId: MODULE_ID, version: VERSION, allowChase: false, reason: 'SAFE_ZONE_LEASH_RETURN' });
  }
  if (rDist.value > DEFAULT_AGGRO_RADIUS) {
    return deepFreeze({ ok: true, moduleId: MODULE_ID, version: VERSION, allowChase: false, reason: 'OUT_OF_AGGRO_RADIUS' });
  }
  if (rActive.value >= cap) {
    return deepFreeze({ ok: true, moduleId: MODULE_ID, version: VERSION, allowChase: false, reason: 'CONCURRENT_CHASE_CAP_REACHED' });
  }
  return deepFreeze({ ok: true, moduleId: MODULE_ID, version: VERSION, allowChase: true, reason: 'CHASE_ALLOWED' });
}

export function evaluateRespawnQueue(input) {
  if (!input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rElapsed = readOwnValue(input, 'elapsedSec');
  const rSeed = readOwnValue(input, 'seed');
  const rDist = readOwnValue(input, 'playerDistToSpawn');
  if (!rElapsed.ok || !rSeed.ok || !rDist.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  if (!Number.isFinite(rElapsed.value) || rElapsed.value < 0 || !Number.isFinite(rDist.value) || rDist.value < 0) {
    return deepFreeze({ ok: false, reason: 'INVALID_PARAMS' });
  }
  const requiredDelaySec = seededRespawnDelay(rSeed.value);
  if (rElapsed.value < requiredDelaySec) {
    return deepFreeze({
      ok: true,
      moduleId: MODULE_ID,
      version: VERSION,
      spawnReady: false,
      requiredDelaySec,
      reason: 'WAITING_RESPAWN_TIMER',
    });
  }
  if (rDist.value < POPIN_GUARD_DIST) {
    return deepFreeze({
      ok: true,
      moduleId: MODULE_ID,
      version: VERSION,
      spawnReady: false,
      requiredDelaySec,
      reason: 'DEFERRED_POPIN_GUARD',
    });
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    spawnReady: true,
    requiredDelaySec,
    reason: 'RESPAWN_ALLOWED',
  });
}
