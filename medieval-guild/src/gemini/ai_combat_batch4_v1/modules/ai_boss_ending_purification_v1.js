export const MODULE_ID = 'ai_boss_ending_purification_v1';
export const VERSION = '1.0.0';

export const REQ_RELIC_LEVEL = 45;
export const REQUIRED_PURIFY_STEPS = 3;

const VALID_DAWN_WEAPONS = Object.create(null);
VALID_DAWN_WEAPONS.dawn_greatsword = true;
VALID_DAWN_WEAPONS.dawn_greatstaff = true;
VALID_DAWN_WEAPONS.dawn_twinblades = true;
VALID_DAWN_WEAPONS.dawn_greatbow = true;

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

export function createEndingPurificationState() {
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      stage: 'Corrupted',
      purifyHits: 0,
      blackSaltCrystalBroken: false,
      kingRescued: false,
      epilogueTriggered: false,
      usedWeaponId: null,
    },
  });
}

export function advanceEndingPurification(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rWeapon = readOwnValue(input, 'weaponId');
  const rLevel = readOwnValue(input, 'weaponLevel');
  const rAura = readOwnValue(input, 'flameAuraActive');
  const rWindow = readOwnValue(input, 'purifyWindowOpen');
  if (!rWeapon.ok || !rLevel.ok || !rAura.ok || !rWindow.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  if (state.epilogueTriggered) {
    return deepFreeze({ ok: false, reason: 'ALREADY_COMPLETED' });
  }
  if (typeof rWeapon.value !== 'string' || !Object.prototype.hasOwnProperty.call(VALID_DAWN_WEAPONS, rWeapon.value)) {
    return deepFreeze({ ok: false, reason: 'INVALID_DAWN_WEAPON' });
  }
  if (!Number.isInteger(rLevel.value) || rLevel.value < REQ_RELIC_LEVEL) {
    return deepFreeze({ ok: false, reason: 'WEAPON_LEVEL_TOO_LOW' });
  }
  if (rAura.value !== true) {
    return deepFreeze({ ok: false, reason: 'FLAME_AURA_REQUIRED' });
  }
  if (rWindow.value !== true) {
    return deepFreeze({ ok: false, reason: 'PURIFY_WINDOW_CLOSED' });
  }

  const hits = Math.min(REQUIRED_PURIFY_STEPS, state.purifyHits + 1);
  const events = [`PURIFY_PULSE:${hits}`];
  const broken = hits >= REQUIRED_PURIFY_STEPS;
  if (broken) {
    events.push('BLACK_SALT_CRYSTAL_SHATTERED');
    events.push('KING_RESCUED');
    events.push('EPILOGUE_TRIGGERED');
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: {
      stage: broken ? 'Epilogue' : 'Purifying',
      purifyHits: hits,
      blackSaltCrystalBroken: broken,
      kingRescued: broken,
      epilogueTriggered: broken,
      usedWeaponId: rWeapon.value,
    },
  });
}
