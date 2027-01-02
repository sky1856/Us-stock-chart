export const MODULE_ID = 'siege_ai_director_v1';
export const VERSION = '1.0.0';

export const MAX_SIEGE_UNITS = 40;
export const TACTICAL_SLOW_FACTOR = 0.2;
export const RETREAT_HP_RATIO = 0.25;

export const LANES = Object.freeze(['left_gate', 'center_gate', 'right_gate']);
export const UNIT_CLASSES = Object.freeze(['infantry', 'archer', 'cavalry', 'siege_engine', 'healer']);
export const PHASES = Object.freeze(['outer_siege', 'courtyard_skirmish']);

const CLASS_COUNTERS = Object.create(null);
CLASS_COUNTERS.infantry = Object.freeze({ archer: 1.25, cavalry: 0.85, siege_engine: 1.15, infantry: 1.0, healer: 1.1 });
CLASS_COUNTERS.archer = Object.freeze({ cavalry: 1.25, infantry: 0.85, siege_engine: 0.9, archer: 1.0, healer: 1.2 });
CLASS_COUNTERS.cavalry = Object.freeze({ infantry: 1.25, archer: 1.1, siege_engine: 1.2, cavalry: 1.0, healer: 1.3 });
CLASS_COUNTERS.siege_engine = Object.freeze({ wall_gate: 2.0, infantry: 1.1, archer: 1.0, cavalry: 0.75, siege_engine: 1.0, healer: 0.9 });
CLASS_COUNTERS.healer = Object.freeze({ infantry: 0.7, archer: 0.7, cavalry: 0.7, siege_engine: 0.5, healer: 0.8 });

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

function snapshotUnits(raw) {
  if (!Array.isArray(raw)) return { ok: false, reason: 'INVALID_UNITS_ARRAY' };
  let len;
  try {
    len = raw.length;
  } catch {
    return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  }
  if (len === 0 || len > MAX_SIEGE_UNITS) {
    return { ok: false, reason: len === 0 ? 'EMPTY_UNITS' : 'UNIT_CAP_EXCEEDED' };
  }
  const units = [];
  for (let i = 0; i < len; i += 1) {
    let desc;
    try {
      desc = Object.getOwnPropertyDescriptor(raw, String(i));
    } catch {
      return { ok: false, reason: 'PROXY_TRAP_ERROR' };
    }
    if (!desc || typeof desc.get === 'function' || typeof desc.set === 'function') {
      return { ok: false, reason: 'SPARSE_OR_ACCESSOR_UNIT' };
    }
    const u = desc.value;
    if (!u || typeof u !== 'object') return { ok: false, reason: 'INVALID_UNIT_ITEM' };
    const rId = readOwnValue(u, 'id');
    const rTeam = readOwnValue(u, 'team');
    const rClass = readOwnValue(u, 'unitClass');
    const rHp = readOwnValue(u, 'hp');
    const rMaxHp = readOwnValue(u, 'maxHp');
    const rLane = readOwnValue(u, 'lane');
    if (!rId.ok || !rTeam.ok || !rClass.ok || !rHp.ok || !rMaxHp.ok || !rLane.ok) {
      return { ok: false, reason: 'ACCESSOR_FORBIDDEN' };
    }
    if (typeof rId.value !== 'string' || !rId.value) return { ok: false, reason: 'INVALID_UNIT_ID' };
    if (rTeam.value !== 'ally' && rTeam.value !== 'enemy') return { ok: false, reason: 'INVALID_TEAM' };
    if (typeof rClass.value !== 'string' || UNIT_CLASSES.indexOf(rClass.value) === -1) {
      return { ok: false, reason: 'INVALID_UNIT_CLASS' };
    }
    if (typeof rHp.value !== 'number' || !Number.isFinite(rHp.value) || rHp.value < 0) {
      return { ok: false, reason: 'INVALID_HP' };
    }
    if (typeof rMaxHp.value !== 'number' || !Number.isFinite(rMaxHp.value) || rMaxHp.value <= 0) {
      return { ok: false, reason: 'INVALID_MAX_HP' };
    }
    const lane = rLane.exists ? rLane.value : 'center_gate';
    if (typeof lane !== 'string' || LANES.indexOf(lane) === -1) {
      return { ok: false, reason: 'INVALID_LANE' };
    }
    units.push({
      id: rId.value,
      team: rTeam.value,
      unitClass: rClass.value,
      hp: Math.min(rHp.value, rMaxHp.value),
      maxHp: rMaxHp.value,
      hpRatio: Math.min(rHp.value, rMaxHp.value) / rMaxHp.value,
      lane,
    });
  }
  return { ok: true, units };
}

export function getClassCounterMultiplier(attackerClass, defenderClass) {
  if (typeof attackerClass !== 'string' || typeof defenderClass !== 'string') {
    return { ok: false, reason: 'INVALID_CLASS' };
  }
  if (!Object.prototype.hasOwnProperty.call(CLASS_COUNTERS, attackerClass)) {
    return { ok: false, reason: 'UNKNOWN_ATTACKER_CLASS' };
  }
  const table = CLASS_COUNTERS[attackerClass];
  if (!Object.prototype.hasOwnProperty.call(table, defenderClass)) {
    return { ok: false, reason: 'UNKNOWN_DEFENDER_CLASS' };
  }
  return deepFreeze({
    ok: true,
    attackerClass,
    defenderClass,
    multiplier: table[defenderClass],
  });
}

export function planSiegeOrders(input) {
  if (!input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rPhase = readOwnValue(input, 'phase');
  const rSlow = readOwnValue(input, 'tacticalSlow');
  const rSeed = readOwnValue(input, 'seed');
  const rUnits = readOwnValue(input, 'units');
  if (!rPhase.ok || !rSlow.ok || !rSeed.ok || !rUnits.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  const phase = rPhase.exists ? rPhase.value : 'outer_siege';
  if (typeof phase !== 'string' || PHASES.indexOf(phase) === -1) {
    return deepFreeze({ ok: false, reason: 'INVALID_PHASE' });
  }
  const slowActive = rSlow.value === true;
  const seed = rSeed.exists ? rSeed.value : 5000;
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return deepFreeze({ ok: false, reason: 'INVALID_SEED' });
  }
  const snap = snapshotUnits(rUnits.value);
  if (!snap.ok) return deepFreeze(snap);

  const rng = mulberry32(seed);
  const allies = snap.units.filter((u) => u.team === 'ally' && u.hp > 0);
  const enemies = snap.units.filter((u) => u.team === 'enemy' && u.hp > 0);

  const orders = [];
  for (let i = 0; i < snap.units.length; i += 1) {
    const u = snap.units[i];
    if (u.hp <= 0) {
      orders.push({ unitId: u.id, action: 'DOWN', targetId: null, lane: u.lane, multiplier: 0 });
      continue;
    }
    if (u.hpRatio <= RETREAT_HP_RATIO && u.unitClass !== 'siege_engine') {
      orders.push({ unitId: u.id, action: 'RETREAT', targetId: null, lane: u.lane, multiplier: 1.0 });
      continue;
    }
    const foes = u.team === 'ally' ? enemies : allies;
    const friends = u.team === 'ally' ? allies : enemies;

    if (u.unitClass === 'healer') {
      let lowest = null;
      for (let j = 0; j < friends.length; j += 1) {
        const f = friends[j];
        if (f.id === u.id || f.hpRatio >= 0.99) continue;
        if (!lowest || f.hpRatio < lowest.hpRatio) lowest = f;
      }
      orders.push({
        unitId: u.id,
        action: lowest ? 'HEAL' : 'HOLD',
        targetId: lowest ? lowest.id : null,
        lane: u.lane,
        multiplier: 1.0,
      });
      continue;
    }

    if (u.unitClass === 'siege_engine' && phase === 'outer_siege') {
      orders.push({
        unitId: u.id,
        action: 'SIEGE_WALL',
        targetId: u.lane,
        lane: u.lane,
        multiplier: 2.0,
      });
      continue;
    }

    if (foes.length === 0) {
      orders.push({ unitId: u.id, action: 'ADVANCE', targetId: null, lane: u.lane, multiplier: 1.0 });
      continue;
    }

    // Prefer same-lane enemy with highest counter multiplier
    let bestTarget = null;
    let bestScore = -1;
    for (let j = 0; j < foes.length; j += 1) {
      const f = foes[j];
      const mult = CLASS_COUNTERS[u.unitClass][f.unitClass] || 1.0;
      const laneBonus = f.lane === u.lane ? 0.35 : 0;
      const jitter = rng() * 0.05;
      const score = mult + laneBonus + jitter;
      if (score > bestScore) {
        bestScore = score;
        bestTarget = { foe: f, mult };
      }
    }

    const action = phase === 'courtyard_skirmish' && u.unitClass === 'cavalry' ? 'FLANK' : 'ENGAGE';
    orders.push({
      unitId: u.id,
      action,
      targetId: bestTarget.foe.id,
      lane: bestTarget.foe.lane,
      multiplier: bestTarget.mult,
    });
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    phase,
    timeScale: slowActive ? TACTICAL_SLOW_FACTOR : 1.0,
    unitCount: snap.units.length,
    orders,
  });
}
