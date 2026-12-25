export const MODULE_ID = 'ai_village_signpost_proximity_v1';
export const VERSION = '1.0.0';

export const SIGNPOST_MAX_DISTANCE = 5.0;
export const SIGNPOST_FULL_DISTANCE = 2.0;

export const VILLAGE_SIGNPOSTS = Object.freeze([
  Object.freeze({ id: 'inn', labelKo: '잿빛 멧돼지 여관', x: -8, z: 4 }),
  Object.freeze({ id: 'blacksmith', labelKo: '브란의 대장간', x: 7, z: 2 }),
  Object.freeze({ id: 'store', labelKo: '마을 잡화점', x: 6, z: -6 }),
  Object.freeze({ id: 'chief_house', labelKo: '촌장의 집', x: -6, z: -7 }),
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

export function evaluateSignpostProximity(input) {
  if (!input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rX = readOwnValue(input, 'playerX');
  const rZ = readOwnValue(input, 'playerZ');
  if (!rX.ok || !rZ.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  if (typeof rX.value !== 'number' || !Number.isFinite(rX.value) || typeof rZ.value !== 'number' || !Number.isFinite(rZ.value)) {
    return deepFreeze({ ok: false, reason: 'INVALID_COORDS' });
  }

  let nearest = null;
  let bestDist = Infinity;
  const results = [];

  for (let i = 0; i < VILLAGE_SIGNPOSTS.length; i += 1) {
    const sign = VILLAGE_SIGNPOSTS[i];
    const dist = Math.hypot(rX.value - sign.x, rZ.value - sign.z);
    let alpha = 0;
    if (dist <= SIGNPOST_FULL_DISTANCE) {
      alpha = 1;
    } else if (dist < SIGNPOST_MAX_DISTANCE) {
      alpha = (SIGNPOST_MAX_DISTANCE - dist) / (SIGNPOST_MAX_DISTANCE - SIGNPOST_FULL_DISTANCE);
    }
    const clampedAlpha = Number(Math.max(0, Math.min(1, alpha)).toFixed(4));
    const entry = { id: sign.id, labelKo: sign.labelKo, distance: Number(dist.toFixed(4)), alpha: clampedAlpha, visible: clampedAlpha > 0 };
    results.push(entry);
    if (dist < bestDist) {
      bestDist = dist;
      nearest = entry;
    }
  }

  const activeSign = nearest && nearest.visible ? nearest : null;
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    floatingIconsCount: 0,
    activeSign,
    signposts: results,
  });
}
