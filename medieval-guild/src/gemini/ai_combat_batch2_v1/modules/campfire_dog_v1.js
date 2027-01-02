export const MODULE_ID = 'campfire_dog_v1';
export const VERSION = '1.0.0';

export const DOG_NAME_KO = '잿빛';
export const DOG_STATES = Object.freeze([
  'CampfireRest',
  'Follow',
  'Sniff',
  'DigTreasure',
  'BarkAlert',
  'ReturnToCamp',
]);

export const FOLLOW_DISTANCE = 2.4;
export const LEASH_TO_CAMP_DISTANCE = 24.0;
export const SNIFF_DETECT_RADIUS = 8.5;
export const DIG_REACH_RADIUS = 1.6;
export const DIG_DURATION_SEC = 1.8;
export const BARK_DURATION_SEC = 2.2;
export const MAX_TREASURES_PER_DAY = 3;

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

function isFiniteNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function dist(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}

function snapshotTreasures(raw) {
  if (raw === undefined || raw === null) return { ok: true, items: [] };
  if (!Array.isArray(raw)) return { ok: false, reason: 'INVALID_TREASURES_ARRAY' };
  const items = [];
  let len;
  try {
    len = raw.length;
  } catch {
    return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  }
  if (len > 32) return { ok: false, reason: 'TOO_MANY_TREASURES' };
  for (let i = 0; i < len; i += 1) {
    let desc;
    try {
      desc = Object.getOwnPropertyDescriptor(raw, String(i));
    } catch {
      return { ok: false, reason: 'PROXY_TRAP_ERROR' };
    }
    if (!desc || typeof desc.get === 'function' || typeof desc.set === 'function') {
      return { ok: false, reason: 'SPARSE_OR_ACCESSOR_TREASURE' };
    }
    const item = desc.value;
    if (!item || typeof item !== 'object') return { ok: false, reason: 'INVALID_TREASURE_ITEM' };
    const rId = readOwnValue(item, 'id');
    const rX = readOwnValue(item, 'x');
    const rY = readOwnValue(item, 'y');
    const rDisc = readOwnValue(item, 'discovered');
    if (!rId.ok || !rX.ok || !rY.ok || !rDisc.ok) {
      return { ok: false, reason: 'ACCESSOR_FORBIDDEN' };
    }
    if (typeof rId.value !== 'string' || !rId.value) return { ok: false, reason: 'INVALID_TREASURE_ID' };
    if (!isFiniteNum(rX.value) || !isFiniteNum(rY.value)) return { ok: false, reason: 'INVALID_TREASURE_COORDS' };
    items.push({
      id: rId.value,
      x: rX.value,
      y: rY.value,
      discovered: rDisc.value === true,
    });
  }
  return { ok: true, items };
}

export function createCampfireDogState(seed = 2026) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return deepFreeze({ ok: false, reason: 'INVALID_SEED' });
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      dogId: 'campfire_dog_ash',
      nameKo: DOG_NAME_KO,
      fsm: 'CampfireRest',
      x: 0,
      y: 0,
      campX: 0,
      campY: 0,
      targetTreasureId: null,
      stateTimer: 0,
      treasuresFoundToday: 0,
      discoveredIds: [],
      seed,
      rngStep: 0,
      tickCount: 0,
    },
  });
}

export function stepCampfireDog(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rDt = readOwnValue(input, 'dt');
  const rPx = readOwnValue(input, 'playerX');
  const rPy = readOwnValue(input, 'playerY');
  const rTreas = readOwnValue(input, 'treasures');
  const rDayReset = readOwnValue(input, 'resetDay');
  if (!rDt.ok || !rPx.ok || !rPy.ok || !rTreas.ok || !rDayReset.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  if (!isFiniteNum(rDt.value) || rDt.value < 0 || rDt.value > 5) {
    return deepFreeze({ ok: false, reason: 'INVALID_DT' });
  }
  if (!isFiniteNum(rPx.value) || !isFiniteNum(rPy.value)) {
    return deepFreeze({ ok: false, reason: 'INVALID_PLAYER_COORDS' });
  }
  const snap = snapshotTreasures(rTreas.value);
  if (!snap.ok) return deepFreeze(snap);

  const dt = rDt.value;
  const px = rPx.value;
  const py = rPy.value;
  const speed = 3.8;
  const events = [];

  let fsm = state.fsm;
  let x = state.x;
  let y = state.y;
  let timer = state.stateTimer + dt;
  let targetTreasureId = state.targetTreasureId;
  let foundToday = rDayReset.value === true ? 0 : state.treasuresFoundToday;
  const discoveredIds = state.discoveredIds.slice();
  let rngStep = state.rngStep;

  const dCamp = dist(px, py, state.campX, state.campY);

  // Pick nearest undiscovered treasure within sniff radius
  let nearest = null;
  let nearestDist = Infinity;
  if (foundToday < MAX_TREASURES_PER_DAY) {
    for (let i = 0; i < snap.items.length; i += 1) {
      const t = snap.items[i];
      if (t.discovered || discoveredIds.indexOf(t.id) !== -1) continue;
      const d = dist(x, y, t.x, t.y);
      if (d <= SNIFF_DETECT_RADIUS && d < nearestDist) {
        nearest = t;
        nearestDist = d;
      }
    }
  }

  function moveToward(tx, ty) {
    const d = dist(x, y, tx, ty);
    if (d <= 0.001) return 0;
    const step = Math.min(d, speed * dt);
    x += ((tx - x) / d) * step;
    y += ((ty - y) / d) * step;
    return dist(x, y, tx, ty);
  }

  let leashTriggered = false;
  if (dCamp > LEASH_TO_CAMP_DISTANCE && fsm !== 'ReturnToCamp') {
    fsm = 'ReturnToCamp';
    targetTreasureId = null;
    timer = 0;
    leashTriggered = true;
    events.push('LEASH_RETURN_TO_CAMP');
  }

  if (fsm === 'CampfireRest') {
    if (dCamp > 3.5 && dCamp <= LEASH_TO_CAMP_DISTANCE) {
      fsm = 'Follow';
      timer = 0;
      events.push('START_FOLLOW');
    } else if (nearest) {
      fsm = 'Sniff';
      targetTreasureId = nearest.id;
      timer = 0;
      events.push(`SNIFF_DETECTED:${nearest.id}`);
    }
  } else if (fsm === 'Follow') {
    if (nearest) {
      fsm = 'Sniff';
      targetTreasureId = nearest.id;
      timer = 0;
      events.push(`SNIFF_DETECTED:${nearest.id}`);
    } else if (dist(x, y, px, py) > FOLLOW_DISTANCE) {
      moveToward(px, py);
    } else if (dCamp <= 2.5) {
      fsm = 'CampfireRest';
      timer = 0;
      events.push('REST_BY_CAMPFIRE');
    }
  } else if (fsm === 'Sniff') {
    const target = snap.items.find((t) => t.id === targetTreasureId && !t.discovered);
    if (!target) {
      fsm = 'Follow';
      targetTreasureId = null;
      timer = 0;
      events.push('TREASURE_LOST');
    } else {
      const rem = moveToward(target.x, target.y);
      if (rem <= DIG_REACH_RADIUS) {
        fsm = 'DigTreasure';
        timer = 0;
        events.push(`DIG_START:${target.id}`);
      }
    }
  } else if (fsm === 'DigTreasure') {
    if (timer >= DIG_DURATION_SEC) {
      const tid = targetTreasureId;
      if (tid && discoveredIds.indexOf(tid) === -1) {
        discoveredIds.push(tid);
        foundToday += 1;
      }
      const rng = mulberry32((state.seed + rngStep) >>> 0);
      rngStep += 1;
      const bonusRoll = rng();
      events.push(bonusRoll >= 0.75 ? `TREASURE_FOUND_RARE:${tid}` : `TREASURE_FOUND:${tid}`);
      fsm = 'BarkAlert';
      timer = 0;
    }
  } else if (fsm === 'BarkAlert') {
    if (timer >= BARK_DURATION_SEC) {
      targetTreasureId = null;
      fsm = 'Follow';
      timer = 0;
      events.push('RESUME_FOLLOW');
    }
  } else if (fsm === 'ReturnToCamp' && !leashTriggered) {
    const rem = moveToward(state.campX, state.campY);
    if (rem <= 1.2) {
      fsm = 'CampfireRest';
      timer = 0;
      events.push('ARRIVED_CAMPFIRE');
    }
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: {
      dogId: state.dogId,
      nameKo: state.nameKo,
      fsm,
      x: Number(x.toFixed(3)),
      y: Number(y.toFixed(3)),
      campX: state.campX,
      campY: state.campY,
      targetTreasureId,
      stateTimer: Number(timer.toFixed(4)),
      treasuresFoundToday: foundToday,
      discoveredIds,
      seed: state.seed,
      rngStep,
      tickCount: state.tickCount + 1,
    },
  });
}
