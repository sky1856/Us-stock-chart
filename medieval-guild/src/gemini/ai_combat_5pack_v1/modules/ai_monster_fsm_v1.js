export const MODULE_ID = 'ai_monster_fsm_v1';
export const VERSION = '1.0.0';

export const STATES = Object.freeze([
  'Idle',
  'Alert',
  'Chase',
  'Telegraph',
  'Attack',
  'Recover',
  'Dead',
]);

export const MONSTER_PROFILES = Object.freeze({
  wild_dog: Object.freeze({
    id: 'wild_dog',
    nameKo: '들개',
    isBoss: false,
    maxHp: 75,
    aggroRange: 9.0,
    leashRange: 18.0,
    attackRange: 2.1,
    moveSpeed: 5.2,
    alertDuration: 0.45,
    telegraphDuration: 0.45,
    attackDuration: 0.25,
    recoverDuration: 0.75,
    preferredSlotRadius: 2.0,
    maxPackSlots: 6,
  }),
  ash_slime: Object.freeze({
    id: 'ash_slime',
    nameKo: '잿빛 슬라임',
    isBoss: false,
    maxHp: 90,
    aggroRange: 7.0,
    leashRange: 14.0,
    attackRange: 1.8,
    moveSpeed: 2.8,
    alertDuration: 0.6,
    telegraphDuration: 0.65,
    attackDuration: 0.3,
    recoverDuration: 1.0,
    preferredSlotRadius: 1.75,
    maxPackSlots: 8,
  }),
  field_bandit: Object.freeze({
    id: 'field_bandit',
    nameKo: '들판 도적',
    isBoss: false,
    maxHp: 135,
    aggroRange: 10.5,
    leashRange: 22.0,
    attackRange: 2.4,
    moveSpeed: 4.1,
    alertDuration: 0.5,
    telegraphDuration: 0.55,
    attackDuration: 0.28,
    recoverDuration: 0.85,
    preferredSlotRadius: 2.35,
    maxPackSlots: 5,
  }),
  scout_captain: Object.freeze({
    id: 'scout_captain',
    nameKo: '소형 적 정찰대장',
    isBoss: true,
    maxHp: 460,
    aggroRange: 13.0,
    leashRange: 28.0,
    attackRange: 3.1,
    moveSpeed: 4.4,
    alertDuration: 0.4,
    telegraphDuration: 0.75,
    attackDuration: 0.35,
    recoverDuration: 0.9,
    preferredSlotRadius: 2.9,
    maxPackSlots: 4,
  }),
});

const ALLOWED_TRANSITIONS = Object.freeze({
  Idle: Object.freeze(['Alert', 'Dead']),
  Alert: Object.freeze(['Chase', 'Idle', 'Dead']),
  Chase: Object.freeze(['Telegraph', 'Idle', 'Dead']),
  Telegraph: Object.freeze(['Attack', 'Idle', 'Dead']),
  Attack: Object.freeze(['Recover', 'Dead']),
  Recover: Object.freeze(['Chase', 'Telegraph', 'Idle', 'Dead']),
  Dead: Object.freeze([]),
});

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
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (!desc) return { ok: true, exists: false, value: undefined };
  if (typeof desc.get === 'function' || typeof desc.set === 'function') {
    return { ok: false, reason: 'ACCESSOR_FORBIDDEN' };
  }
  return { ok: true, exists: true, value: desc.value };
}

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) {
    deepFreeze(value[keys[i]]);
  }
  return value;
}

function distance2D(a, b) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dz * dz);
}

function cloneVec(v) {
  if (!v || typeof v !== 'object') return null;
  const rx = readOwnValue(v, 'x');
  const rz = readOwnValue(v, 'z');
  if (!rx.ok || !rz.ok || !rx.exists || !rz.exists) return null;
  if (!isFiniteNumber(rx.value) || !isFiniteNumber(rz.value)) return null;
  return { x: rx.value, z: rz.value };
}

export function createMonsterState(input) {
  if (!input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rId = readOwnValue(input, 'entityId');
  const rType = readOwnValue(input, 'monsterType');
  const rHome = readOwnValue(input, 'home');
  const rSeed = readOwnValue(input, 'seed');
  if (!rId.ok || !rType.ok || !rHome.ok || !rSeed.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_FORBIDDEN' });
  }
  if (typeof rId.value !== 'string' || rId.value.length === 0 || rId.value.length > 64) {
    return deepFreeze({ ok: false, reason: 'INVALID_ENTITY_ID' });
  }
  const profile = MONSTER_PROFILES[rType.value];
  if (!profile) {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_MONSTER_TYPE' });
  }
  const home = cloneVec(rHome.value);
  if (!home) {
    return deepFreeze({ ok: false, reason: 'INVALID_HOME_POSITION' });
  }
  const seed = rSeed.exists ? rSeed.value : 1337;
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return deepFreeze({ ok: false, reason: 'INVALID_SEED' });
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      entityId: rId.value,
      monsterType: rType.value,
      fsm: 'Idle',
      hp: profile.maxHp,
      maxHp: profile.maxHp,
      pos: { x: home.x, z: home.z },
      home: { x: home.x, z: home.z },
      stateTimer: 0,
      tickCount: 0,
      targetId: null,
      slotIndex: -1,
      slotAngleRad: 0,
      seed,
      attackCount: 0,
      resetCount: 0,
    },
  });
}

export function allocateSurroundSlots(targetPos, monsters) {
  const tPos = cloneVec(targetPos);
  if (!tPos || !Array.isArray(monsters)) {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const active = [];
  for (let i = 0; i < monsters.length; i += 1) {
    if (!(i in monsters)) return deepFreeze({ ok: false, reason: 'SPARSE_ARRAY' });
    const m = monsters[i];
    if (!m || typeof m !== 'object') return deepFreeze({ ok: false, reason: 'INVALID_MONSTER' });
    const rId = readOwnValue(m, 'entityId');
    const rType = readOwnValue(m, 'monsterType');
    const rFsm = readOwnValue(m, 'fsm');
    const rPos = readOwnValue(m, 'pos');
    const rSeed = readOwnValue(m, 'seed');
    if (!rId.ok || !rType.ok || !rFsm.ok || !rPos.ok || !rSeed.ok) {
      return deepFreeze({ ok: false, reason: 'ACCESSOR_FORBIDDEN' });
    }
    const profile = MONSTER_PROFILES[rType.value];
    if (!profile) return deepFreeze({ ok: false, reason: 'UNKNOWN_MONSTER_TYPE' });
    if (rFsm.value === 'Dead' || rFsm.value === 'Idle') continue;
    const pos = cloneVec(rPos.value);
    if (!pos) return deepFreeze({ ok: false, reason: 'INVALID_POSITION' });
    active.push({
      entityId: rId.value,
      monsterType: rType.value,
      pos,
      radius: profile.preferredSlotRadius,
      seed: isFiniteNumber(rSeed.value) ? rSeed.value : 0,
      dist: distance2D(pos, tPos),
    });
  }

  active.sort((a, b) => {
    if (a.dist !== b.dist) return a.dist - b.dist;
    return a.entityId < b.entityId ? -1 : a.entityId > b.entityId ? 1 : 0;
  });

  const assignments = [];
  const count = active.length;
  for (let i = 0; i < count; i += 1) {
    const item = active[i];
    const baseAngle = (Math.PI * 2 * i) / Math.max(count, 1);
    const rng = mulberry32((item.seed ^ (i * 2654435761)) >>> 0);
    const jitter = count > 1 ? (rng() - 0.5) * 0.14 : 0;
    const angle = baseAngle + jitter;
    const ringBonus = i >= 6 ? Math.floor(i / 6) * 1.15 : 0;
    const radius = item.radius + ringBonus;
    assignments.push({
      entityId: item.entityId,
      slotIndex: i,
      angleRad: Number(angle.toFixed(6)),
      radius: Number(radius.toFixed(4)),
      slotPos: {
        x: Number((tPos.x + Math.cos(angle) * radius).toFixed(4)),
        z: Number((tPos.z + Math.sin(angle) * radius).toFixed(4)),
      },
    });
  }

  return deepFreeze({ ok: true, count: assignments.length, assignments });
}

export function stepMonsterFsm(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rType = readOwnValue(state, 'monsterType');
  const rFsm = readOwnValue(state, 'fsm');
  const rHp = readOwnValue(state, 'hp');
  const rPos = readOwnValue(state, 'pos');
  const rHome = readOwnValue(state, 'home');
  const rTimer = readOwnValue(state, 'stateTimer');
  const rTick = readOwnValue(state, 'tickCount');
  const rSeed = readOwnValue(state, 'seed');
  const rAttackCount = readOwnValue(state, 'attackCount');
  const rResetCount = readOwnValue(state, 'resetCount');
  if (
    !rType.ok || !rFsm.ok || !rHp.ok || !rPos.ok || !rHome.ok ||
    !rTimer.ok || !rTick.ok || !rSeed.ok || !rAttackCount.ok || !rResetCount.ok
  ) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_FORBIDDEN' });
  }
  const profile = MONSTER_PROFILES[rType.value];
  if (!profile || !ALLOWED_TRANSITIONS[rFsm.value]) {
    return deepFreeze({ ok: false, reason: 'INVALID_STATE' });
  }
  const pos = cloneVec(rPos.value);
  const home = cloneVec(rHome.value);
  if (!pos || !home || !isFiniteNumber(rHp.value) || !isFiniteNumber(rTimer.value)) {
    return deepFreeze({ ok: false, reason: 'INVALID_STATE_FIELDS' });
  }
  if (!Number.isSafeInteger(rTick.value) || rTick.value >= Number.MAX_SAFE_INTEGER) {
    return deepFreeze({ ok: false, reason: 'TICK_OVERFLOW' });
  }

  const rDt = readOwnValue(input, 'dt');
  const rTargetPos = readOwnValue(input, 'targetPos');
  const rTargetId = readOwnValue(input, 'targetId');
  const rDamage = readOwnValue(input, 'damageTaken');
  const rSlotPos = readOwnValue(input, 'slotPos');
  const rSlotIdx = readOwnValue(input, 'slotIndex');
  if (!rDt.ok || !rTargetPos.ok || !rTargetId.ok || !rDamage.ok || !rSlotPos.ok || !rSlotIdx.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_FORBIDDEN' });
  }
  if (!isFiniteNumber(rDt.value) || rDt.value < 0 || rDt.value > 5) {
    return deepFreeze({ ok: false, reason: 'INVALID_DT' });
  }
  const damage = rDamage.exists ? rDamage.value : 0;
  if (!isFiniteNumber(damage) || damage < 0) {
    return deepFreeze({ ok: false, reason: 'INVALID_DAMAGE' });
  }
  const dt = rDt.value;
  const targetPos = rTargetPos.exists && rTargetPos.value !== null ? cloneVec(rTargetPos.value) : null;
  if (rTargetPos.exists && rTargetPos.value !== null && !targetPos) {
    return deepFreeze({ ok: false, reason: 'INVALID_TARGET_POS' });
  }
  const slotPos = rSlotPos.exists && rSlotPos.value !== null ? cloneVec(rSlotPos.value) : null;

  let nextHp = Math.max(0, rHp.value - damage);
  let nextFsm = rFsm.value;
  let nextTimer = rTimer.value + dt;
  let nextPos = { x: pos.x, z: pos.z };
  let nextTargetId = rTargetId.exists && typeof rTargetId.value === 'string' ? rTargetId.value : state.targetId;
  let nextSlotIdx = rSlotIdx.exists && Number.isInteger(rSlotIdx.value) ? rSlotIdx.value : state.slotIndex;
  let nextAttackCount = rAttackCount.value;
  let nextResetCount = rResetCount.value;
  const events = [];

  if (nextFsm === 'Dead') {
    return deepFreeze({
      ok: true,
      events,
      state: { ...state, pos: nextPos, home, tickCount: rTick.value + 1 },
    });
  }

  if (nextHp <= 0) {
    nextFsm = 'Dead';
    nextTimer = 0;
    nextTargetId = null;
    events.push('ENTER_DEAD');
  } else {
    const distToTarget = targetPos ? distance2D(nextPos, targetPos) : Infinity;
    const distFromHome = distance2D(nextPos, home);
    const shouldLeash =
      nextFsm !== 'Idle' &&
      (distFromHome > profile.leashRange || (targetPos === null && nextFsm !== 'Recover'));

    if (shouldLeash) {
      nextFsm = 'Idle';
      nextTimer = 0;
      nextTargetId = null;
      nextHp = profile.maxHp;
      nextPos = { x: home.x, z: home.z };
      nextResetCount += 1;
      events.push('LEASH_RESET');
    } else if (nextFsm === 'Idle') {
      if (targetPos && distToTarget <= profile.aggroRange) {
        nextFsm = 'Alert';
        nextTimer = 0;
        events.push('ENTER_ALERT');
      }
    } else if (nextFsm === 'Alert') {
      if (distToTarget > profile.aggroRange * 1.25) {
        nextFsm = 'Idle';
        nextTimer = 0;
        nextTargetId = null;
        events.push('LOST_TARGET');
      } else if (nextTimer >= profile.alertDuration) {
        nextFsm = 'Chase';
        nextTimer = 0;
        events.push('ENTER_CHASE');
      }
    } else if (nextFsm === 'Chase') {
      const dest = slotPos || targetPos;
      if (dest) {
        const dDest = distance2D(nextPos, dest);
        if (dDest > 0.0001) {
          const step = Math.min(dDest, profile.moveSpeed * dt);
          const ratio = step / dDest;
          nextPos = {
            x: Number((nextPos.x + (dest.x - nextPos.x) * ratio).toFixed(4)),
            z: Number((nextPos.z + (dest.z - nextPos.z) * ratio).toFixed(4)),
          };
        }
      }
      if (distance2D(nextPos, targetPos) <= profile.attackRange) {
        nextFsm = 'Telegraph';
        nextTimer = 0;
        events.push('ENTER_TELEGRAPH');
      }
    } else if (nextFsm === 'Telegraph') {
      if (nextTimer >= profile.telegraphDuration) {
        nextFsm = 'Attack';
        nextTimer = 0;
        nextAttackCount += 1;
        events.push('ENTER_ATTACK');
      }
    } else if (nextFsm === 'Attack') {
      if (nextTimer >= profile.attackDuration) {
        nextFsm = 'Recover';
        nextTimer = 0;
        events.push('ENTER_RECOVER');
      }
    } else if (nextFsm === 'Recover') {
      if (nextTimer >= profile.recoverDuration) {
        if (targetPos && distToTarget <= profile.attackRange) {
          nextFsm = 'Telegraph';
          events.push('ENTER_TELEGRAPH');
        } else if (targetPos && distToTarget <= profile.leashRange) {
          nextFsm = 'Chase';
          events.push('ENTER_CHASE');
        } else {
          nextFsm = 'Idle';
          nextTargetId = null;
          nextResetCount += 1;
          events.push('LEASH_RESET');
        }
        nextTimer = 0;
      }
    }
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: {
      entityId: state.entityId,
      monsterType: rType.value,
      fsm: nextFsm,
      hp: Number(nextHp.toFixed(2)),
      maxHp: profile.maxHp,
      pos: nextPos,
      home,
      stateTimer: Number(nextTimer.toFixed(4)),
      tickCount: rTick.value + 1,
      targetId: nextTargetId,
      slotIndex: nextSlotIdx,
      slotAngleRad: state.slotAngleRad,
      seed: rSeed.value,
      attackCount: nextAttackCount,
      resetCount: nextResetCount,
    },
  });
}
