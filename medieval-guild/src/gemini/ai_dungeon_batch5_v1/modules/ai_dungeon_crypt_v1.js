export const MODULE_ID = 'ai_dungeon_crypt_v1';
export const VERSION = '1.0.0';

export const BOSS_ID = 'crypt_guardian_knight';
export const CRYPT_LOOT_TABLE = Object.freeze([
  'castle_blueprint',
  'dawn_hearth_greatsword',
  'frostmoon_starstaff',
]);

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

export function createCryptState(seed = 7301) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return deepFreeze({ ok: false, reason: 'INVALID_SEED' });
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      dungeonId: 'forgotten_crypt',
      leverPulled: false,
      ironGateOpen: false,
      bossId: BOSS_ID,
      bossPattern: 'idle',
      cleared: false,
      drops: [],
      seed,
    },
  });
}

export function stepCrypt(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rAction = readOwnValue(input, 'action');
  if (!rAction.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  const action = rAction.value;
  const events = [];

  let leverPulled = state.leverPulled;
  let ironGateOpen = state.ironGateOpen;
  let bossPattern = state.bossPattern;
  let cleared = state.cleared;
  const drops = state.drops.slice();

  if (action === 'pull_lever') {
    if (leverPulled) return deepFreeze({ ok: false, reason: 'LEVER_ALREADY_PULLED' });
    leverPulled = true;
    ironGateOpen = true;
    events.push('IRON_GATE_OPENED');
  } else if (action === 'boss_shield_sweep') {
    if (!ironGateOpen) return deepFreeze({ ok: false, reason: 'GATE_CLOSED' });
    if (cleared) return deepFreeze({ ok: false, reason: 'ALREADY_CLEARED' });
    bossPattern = 'shield_sweep_telegraph';
    events.push('GUARDIAN_KNIGHT_SHIELD_SWEEP');
  } else if (action === 'defeat_boss') {
    if (!ironGateOpen) return deepFreeze({ ok: false, reason: 'GATE_CLOSED' });
    if (cleared) return deepFreeze({ ok: false, reason: 'ALREADY_CLEARED' });
    cleared = true;
    bossPattern = 'defeated';
    events.push('CRYPT_CLEARED');
    const rng = mulberry32(state.seed >>> 0);
    const pick = CRYPT_LOOT_TABLE[Math.floor(rng() * CRYPT_LOOT_TABLE.length)];
    drops.push(pick);
    events.push(`DROP:${pick}`);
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
      leverPulled,
      ironGateOpen,
      bossId: state.bossId,
      bossPattern,
      cleared,
      drops,
      seed: state.seed,
    },
  });
}
