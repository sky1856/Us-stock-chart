export const MODULE_ID = 'ai_mount_old_warhorse_v1';
export const VERSION = '1.0.0';

export const MOUNT_ID = 'old_warhorse';
export const UNLOCK_BOSS_ID = 'scout_captain';
export const MOUNT_SPEED_MULT = 1.65;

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

export function createMountState() {
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      mountId: MOUNT_ID,
      unlocked: false,
      summoned: false,
      mounted: false,
      inVillage: true,
      speedMultiplier: 1.0,
    },
  });
}

export function stepMount(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rAction = readOwnValue(input, 'action');
  const rBossId = readOwnValue(input, 'bossId');
  const rInVillage = readOwnValue(input, 'inVillage');
  if (!rAction.ok || !rBossId.ok || !rInVillage.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }

  const action = rAction.value;
  let unlocked = state.unlocked;
  let summoned = state.summoned;
  let mounted = state.mounted;
  let inVillage = rInVillage.exists ? rInVillage.value === true : state.inVillage;
  const events = [];

  if (action === 'unlock_after_boss') {
    if (rBossId.value !== UNLOCK_BOSS_ID) {
      return deepFreeze({ ok: false, reason: 'WRONG_BOSS_ID' });
    }
    if (unlocked) return deepFreeze({ ok: false, reason: 'ALREADY_UNLOCKED' });
    unlocked = true;
    events.push('MOUNT_UNLOCKED:old_warhorse');
  } else if (action === 'summon') {
    if (!unlocked) return deepFreeze({ ok: false, reason: 'MOUNT_LOCKED' });
    if (inVillage) return deepFreeze({ ok: false, reason: 'CANNOT_SUMMON_IN_VILLAGE' });
    summoned = true;
    events.push('MOUNT_SUMMONED');
  } else if (action === 'mount') {
    if (!unlocked) return deepFreeze({ ok: false, reason: 'MOUNT_LOCKED' });
    if (!summoned) return deepFreeze({ ok: false, reason: 'NOT_SUMMONED' });
    if (inVillage) return deepFreeze({ ok: false, reason: 'VILLAGE_NO_MOUNT' });
    mounted = true;
    events.push('MOUNTED');
  } else if (action === 'dismount') {
    if (!mounted) return deepFreeze({ ok: false, reason: 'NOT_MOUNTED' });
    mounted = false;
    events.push('DISMOUNTED');
  } else if (action === 'enter_village') {
    inVillage = true;
    if (mounted) {
      mounted = false;
      events.push('AUTO_DISMOUNT_VILLAGE');
    }
    summoned = false;
    events.push('ENTERED_VILLAGE');
  } else if (action === 'leave_village') {
    inVillage = false;
    events.push('LEFT_VILLAGE');
  } else {
    return deepFreeze({ ok: false, reason: 'INVALID_ACTION' });
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: {
      mountId: state.mountId,
      unlocked,
      summoned,
      mounted,
      inVillage,
      speedMultiplier: mounted ? MOUNT_SPEED_MULT : 1.0,
    },
  });
}
