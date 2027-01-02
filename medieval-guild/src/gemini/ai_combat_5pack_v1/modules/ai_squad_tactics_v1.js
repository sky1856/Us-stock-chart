export const MODULE_ID = 'ai_squad_tactics_v1';
export const VERSION = '1.0.0';

export const TACTIC_SLOW_FACTOR = 0.2;
export const RETREAT_HP_THRESHOLD = 0.25;
export const HEAL_URGENT_HP_RATIO = 0.4;
export const FLANK_ANGLE_RAD = (Math.PI * 2) / 3;

const VALID_ORDERS = Object.freeze(['ENGAGE', 'FLANK', 'EVADE', 'RETREAT', 'HOLD']);

function readOwnValue(obj, key) {
  if (obj === null || typeof obj !== 'object') return { ok: false, reason: 'INVALID_OBJECT' };
  const desc = Object.getOwnPropertyDescriptor(obj, key);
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

function isFiniteNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function readVec(v) {
  if (!v || typeof v !== 'object') return null;
  const rx = readOwnValue(v, 'x');
  const rz = readOwnValue(v, 'z');
  if (!rx.ok || !rz.ok || !isFiniteNum(rx.value) || !isFiniteNum(rz.value)) return null;
  return { x: rx.value, z: rz.value };
}

function normalize(x, z) {
  const len = Math.sqrt(x * x + z * z);
  if (len < 1e-6) return { x: 0, z: 0 };
  return { x: Number((x / len).toFixed(4)), z: Number((z / len).toFixed(4)) };
}

export function scaleTacticalDelta(rawDt, tacticalActive) {
  if (!isFiniteNum(rawDt) || rawDt < 0 || rawDt > 5) {
    return deepFreeze({ ok: false, reason: 'INVALID_DT' });
  }
  if (typeof tacticalActive !== 'boolean') {
    return deepFreeze({ ok: false, reason: 'INVALID_FLAG' });
  }
  const factor = tacticalActive ? TACTIC_SLOW_FACTOR : 1.0;
  return deepFreeze({
    ok: true,
    factor,
    effectiveDt: Number((rawDt * factor).toFixed(6)),
  });
}

export function computeSteeringVector(unit, targetPos, order = 'ENGAGE', hazards = []) {
  if (!unit || typeof unit !== 'object' || !VALID_ORDERS.includes(order)) {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  if (!Array.isArray(hazards)) {
    return deepFreeze({ ok: false, reason: 'INVALID_HAZARDS' });
  }
  const rPos = readOwnValue(unit, 'pos');
  const rHp = readOwnValue(unit, 'hp');
  const rMaxHp = readOwnValue(unit, 'maxHp');
  const rForward = readOwnValue(unit, 'targetForward');
  const rSide = readOwnValue(unit, 'flankSide');
  if (!rPos.ok || !rHp.ok || !rMaxHp.ok || !rForward.ok || !rSide.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_FORBIDDEN' });
  }
  const uPos = readVec(rPos.value);
  const tPos = readVec(targetPos);
  if (!uPos || !tPos || !isFiniteNum(rHp.value) || !isFiniteNum(rMaxHp.value) || rMaxHp.value <= 0) {
    return deepFreeze({ ok: false, reason: 'INVALID_UNIT_FIELDS' });
  }

  const hpRatio = Math.max(0, Math.min(1, rHp.value / rMaxHp.value));
  const autoRetreat = hpRatio <= RETREAT_HP_THRESHOLD && order !== 'EVADE';
  const effectiveOrder = autoRetreat ? 'RETREAT' : order;

  let dx = 0;
  let dz = 0;

  if (effectiveOrder === 'ENGAGE') {
    dx = tPos.x - uPos.x;
    dz = tPos.z - uPos.z;
  } else if (effectiveOrder === 'RETREAT') {
    dx = uPos.x - tPos.x;
    dz = uPos.z - tPos.z;
  } else if (effectiveOrder === 'FLANK') {
    const fwd = rForward.exists && rForward.value ? readVec(rForward.value) : null;
    const base = fwd
      ? normalize(fwd.x, fwd.z)
      : normalize(uPos.x - tPos.x, uPos.z - tPos.z);
    const side = rSide.exists && rSide.value === -1 ? -1 : 1;
    const cosA = Math.cos(FLANK_ANGLE_RAD * side);
    const sinA = Math.sin(FLANK_ANGLE_RAD * side);
    const flankDirX = base.x * cosA - base.z * sinA;
    const flankDirZ = base.x * sinA + base.z * cosA;
    const goalX = tPos.x + flankDirX * 3.0;
    const goalZ = tPos.z + flankDirZ * 3.0;
    dx = goalX - uPos.x;
    dz = goalZ - uPos.z;
  } else if (effectiveOrder === 'EVADE') {
    let avoidX = 0;
    let avoidZ = 0;
    for (let i = 0; i < hazards.length; i += 1) {
      if (!(i in hazards)) return deepFreeze({ ok: false, reason: 'SPARSE_HAZARDS' });
      const h = hazards[i];
      const hPos = readVec(h && h.pos);
      const rRad = readOwnValue(h, 'radius');
      if (!hPos || !rRad.ok || !isFiniteNum(rRad.value) || rRad.value <= 0) {
        return deepFreeze({ ok: false, reason: 'INVALID_HAZARD' });
      }
      const vx = uPos.x - hPos.x;
      const vz = uPos.z - hPos.z;
      const dist = Math.sqrt(vx * vx + vz * vz);
      if (dist < rRad.value + 1.5) {
        const weight = (rRad.value + 1.5 - dist) / (rRad.value + 1.5);
        if (dist > 1e-4) {
          avoidX += (vx / dist) * weight;
          avoidZ += (vz / dist) * weight;
        } else {
          avoidX += 1.0 * weight;
        }
      }
    }
    if (avoidX === 0 && avoidZ === 0) {
      dx = uPos.x - tPos.x;
      dz = uPos.z - tPos.z;
    } else {
      dx = avoidX;
      dz = avoidZ;
    }
  }

  const dir = normalize(dx, dz);
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    order: effectiveOrder,
    autoRetreatTriggered: autoRetreat,
    steering: dir,
  });
}

export function selectHealTarget(allies) {
  if (!Array.isArray(allies)) {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const candidates = [];
  for (let i = 0; i < allies.length; i += 1) {
    if (!(i in allies)) return deepFreeze({ ok: false, reason: 'SPARSE_ARRAY' });
    const a = allies[i];
    if (!a || typeof a !== 'object') return deepFreeze({ ok: false, reason: 'INVALID_ALLY' });
    const rId = readOwnValue(a, 'id');
    const rHp = readOwnValue(a, 'hp');
    const rMax = readOwnValue(a, 'maxHp');
    const rRole = readOwnValue(a, 'role');
    const rAlive = readOwnValue(a, 'alive');
    if (!rId.ok || !rHp.ok || !rMax.ok || !rRole.ok || !rAlive.ok) {
      return deepFreeze({ ok: false, reason: 'ACCESSOR_FORBIDDEN' });
    }
    if (typeof rId.value !== 'string' || !isFiniteNum(rHp.value) || !isFiniteNum(rMax.value) || rMax.value <= 0) {
      return deepFreeze({ ok: false, reason: 'INVALID_ALLY_FIELDS' });
    }
    if (rAlive.value === false || rHp.value <= 0) continue;
    const ratio = Math.max(0, Math.min(1, rHp.value / rMax.value));
    if (ratio >= 0.999) continue;

    const missingRatio = 1 - ratio;
    const roleWeight = rRole.value === 'tank' ? 1.2 : rRole.value === 'healer' ? 1.15 : 1.0;
    const urgencyBonus = ratio <= HEAL_URGENT_HP_RATIO ? 0.5 : 0;
    const score = Number((missingRatio * roleWeight + urgencyBonus).toFixed(6));
    candidates.push({
      id: rId.value,
      hpRatio: Number(ratio.toFixed(4)),
      role: typeof rRole.value === 'string' ? rRole.value : 'dps',
      urgent: ratio <= HEAL_URGENT_HP_RATIO,
      priorityScore: score,
    });
  }

  candidates.sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
    if (a.hpRatio !== b.hpRatio) return a.hpRatio - b.hpRatio;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  return deepFreeze({
    ok: true,
    target: candidates.length > 0 ? candidates[0] : null,
    ranked: candidates,
  });
}
