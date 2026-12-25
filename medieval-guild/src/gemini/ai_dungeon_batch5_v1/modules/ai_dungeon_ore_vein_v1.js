export const MODULE_ID = 'ai_dungeon_ore_vein_v1';
export const VERSION = '1.0.0';

export const BOSS_ID = 'rusty_pickaxe_giant';
export const UNIQUE_DROP_ID = 'wind_ripper_boots';
export const MAX_BLUE_ORE_NODES = 3;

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

export function createOreVeinState(dayKey = 'day_1', seed = 7201) {
  if (typeof dayKey !== 'string' || !dayKey) {
    return deepFreeze({ ok: false, reason: 'INVALID_DAY_KEY' });
  }
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return deepFreeze({ ok: false, reason: 'INVALID_SEED' });
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      dungeonId: 'hidden_ore_vein',
      dayKey,
      seed,
      blueOreMined: 0,
      bossId: BOSS_ID,
      bossPattern: 'idle',
      bossDefeated: false,
      drops: [],
      dailyCompleted: false,
    },
  });
}

export function stepOreVein(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rAction = readOwnValue(input, 'action');
  const rDayKey = readOwnValue(input, 'dayKey');
  if (!rAction.ok || !rDayKey.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  const action = rAction.value;
  const events = [];

  let dayKey = state.dayKey;
  let blueOreMined = state.blueOreMined;
  let bossPattern = state.bossPattern;
  let bossDefeated = state.bossDefeated;
  let drops = state.drops.slice();
  let dailyCompleted = state.dailyCompleted;

  if (action === 'daily_reset') {
    if (typeof rDayKey.value !== 'string' || !rDayKey.value) {
      return deepFreeze({ ok: false, reason: 'INVALID_DAY_KEY' });
    }
    if (rDayKey.value === state.dayKey) {
      return deepFreeze({ ok: false, reason: 'ALREADY_RESET_TODAY' });
    }
    dayKey = rDayKey.value;
    blueOreMined = 0;
    bossPattern = 'idle';
    bossDefeated = false;
    drops = [];
    dailyCompleted = false;
    events.push(`ORE_VEIN_RESET:${dayKey}`);
  } else if (action === 'mine_blue_ore') {
    if (blueOreMined >= MAX_BLUE_ORE_NODES) {
      return deepFreeze({ ok: false, reason: 'ORE_NODES_DEPLETED' });
    }
    blueOreMined += 1;
    events.push(`BLUE_ORE_MINED:${blueOreMined}`);
  } else if (action === 'boss_slam_telegraph') {
    if (bossDefeated) return deepFreeze({ ok: false, reason: 'BOSS_ALREADY_DEFEATED' });
    bossPattern = 'pickaxe_slam_telegraph';
    events.push('PICKAXE_SLAM_TELEGRAPH');
  } else if (action === 'defeat_boss') {
    if (dailyCompleted || bossDefeated) {
      return deepFreeze({ ok: false, reason: 'DAILY_LIMIT_REACHED' });
    }
    bossDefeated = true;
    dailyCompleted = true;
    bossPattern = 'defeated';
    const rng = mulberry32((state.seed + dayKey.length * 31) >>> 0);
    events.push('ORE_VEIN_BOSS_DEFEATED');
    if (rng() < 0.35) {
      drops.push(UNIQUE_DROP_ID);
      events.push(`DROP:${UNIQUE_DROP_ID}`);
    }
  } else {
    return deepFreeze({ ok: false, reason: 'INVALID_ACTION' });
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: {
      dungeonId: state.dungeonId,
      dayKey,
      seed: state.seed,
      blueOreMined,
      bossId: state.bossId,
      bossPattern,
      bossDefeated,
      drops,
      dailyCompleted,
    },
  });
}
