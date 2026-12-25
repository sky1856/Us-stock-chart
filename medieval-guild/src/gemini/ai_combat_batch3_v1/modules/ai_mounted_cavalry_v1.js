export const MODULE_ID = 'ai_mounted_cavalry_v1';
export const VERSION = '1.0.0';

export const FORMATIONS = Object.freeze(['wedge', 'line', 'column']);
export const MIN_CHARGE_SPEED = 6.0;
export const MAX_CAVALRY_SPEED = 14.0;
export const CHARGE_COOLDOWN_SEC = 4.5;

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

export function computeCavalryFormationSlots(input) {
  if (!input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rFormation = readOwnValue(input, 'formation');
  const rCount = readOwnValue(input, 'count');
  const rSpacing = readOwnValue(input, 'spacing');
  if (!rFormation.ok || !rCount.ok || !rSpacing.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  const formation = rFormation.exists ? rFormation.value : 'wedge';
  if (typeof formation !== 'string' || FORMATIONS.indexOf(formation) === -1) {
    return deepFreeze({ ok: false, reason: 'INVALID_FORMATION' });
  }
  const count = rCount.exists ? rCount.value : 0;
  if (!Number.isInteger(count) || count <= 0 || count > 20) {
    return deepFreeze({ ok: false, reason: 'INVALID_COUNT' });
  }
  const spacing = rSpacing.exists ? rSpacing.value : 2.5;
  if (typeof spacing !== 'number' || !Number.isFinite(spacing) || spacing <= 0 || spacing > 10) {
    return deepFreeze({ ok: false, reason: 'INVALID_SPACING' });
  }

  const slots = [];
  for (let i = 0; i < count; i += 1) {
    let offsetX = 0;
    let offsetZ = 0;
    if (formation === 'wedge') {
      const rank = Math.floor((Math.sqrt(8 * i + 1) - 1) / 2);
      const firstInRank = (rank * (rank + 1)) / 2;
      const posInRank = i - firstInRank;
      const rankSize = Math.min(rank + 1, count - firstInRank);
      offsetZ = -rank * spacing;
      offsetX = (posInRank - (rankSize - 1) / 2) * spacing;
    } else if (formation === 'line') {
      offsetX = (i - (count - 1) / 2) * spacing;
      offsetZ = 0;
    } else {
      offsetX = 0;
      offsetZ = -i * spacing;
    }
    slots.push({
      slotIndex: i,
      offsetX: Number(offsetX.toFixed(3)),
      offsetZ: Number(offsetZ.toFixed(3)),
    });
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    formation,
    count,
    slots,
  });
}

export function evaluateMountedAction(input) {
  if (!input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rSpeed = readOwnValue(input, 'speed');
  const rCooldown = readOwnValue(input, 'chargeCooldownRemaining');
  const rDist = readOwnValue(input, 'distanceToTarget');
  if (!rSpeed.ok || !rCooldown.ok || !rDist.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  if (typeof rSpeed.value !== 'number' || !Number.isFinite(rSpeed.value) || rSpeed.value < 0) {
    return deepFreeze({ ok: false, reason: 'INVALID_SPEED' });
  }
  const cd = rCooldown.exists ? rCooldown.value : 0;
  const dist = rDist.exists ? rDist.value : 99;
  if (typeof cd !== 'number' || !Number.isFinite(cd) || cd < 0) {
    return deepFreeze({ ok: false, reason: 'INVALID_COOLDOWN' });
  }
  if (typeof dist !== 'number' || !Number.isFinite(dist) || dist < 0) {
    return deepFreeze({ ok: false, reason: 'INVALID_DISTANCE' });
  }

  const speed = Math.min(rSpeed.value, MAX_CAVALRY_SPEED);
  if (cd <= 0 && speed >= MIN_CHARGE_SPEED && dist <= 12.0 && dist >= 3.0) {
    const damageMultiplier = Number((1.4 + (speed / MAX_CAVALRY_SPEED) * 0.6).toFixed(2));
    return deepFreeze({
      ok: true,
      action: 'GALLOP_CHARGE',
      damageMultiplier,
      knockbackForce: Number((speed * 0.85).toFixed(2)),
      nextCooldownSec: CHARGE_COOLDOWN_SEC,
      stunSec: 0.8, // 승인된 짧은 기절 계약 (호스트 적용)
    });
  }
  if (dist < 3.0) {
    return deepFreeze({
      ok: true,
      action: 'MOUNTED_SLASH',
      damageMultiplier: 1.2,
      knockbackForce: 2.0,
      stunSec: 0,
      nextCooldownSec: cd,
    });
  }
  return deepFreeze({
    ok: true,
    action: 'APPROACH',
    damageMultiplier: 0,
    knockbackForce: 0,
    stunSec: 0,
    nextCooldownSec: cd,
  });
}
