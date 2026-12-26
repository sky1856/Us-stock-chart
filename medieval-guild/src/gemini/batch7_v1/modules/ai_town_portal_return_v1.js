export const MODULE_ID = 'ai_town_portal_return_v1';
export const VERSION = '1.0.0';

export const CHANNEL_DURATION_SEC = 3.0;
export const PORTAL_COOLDOWN_SEC = 30.0;
export const VILLAGE_RETURN_SPAWN = Object.freeze({ x: 0, z: 0, zoneId: 'village_square' });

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

export function createTownPortalState() {
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      channeling: false,
      channelElapsedSec: 0,
      cooldownRemainingSec: 0,
      lastZoneId: 'hunting_field',
      returnSpawn: VILLAGE_RETURN_SPAWN,
    },
  });
}

export function stepTownPortal(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rAction = readOwnValue(input, 'action');
  const rDt = readOwnValue(input, 'dt');
  const rZone = readOwnValue(input, 'currentZone');
  if (!rAction.ok || !rDt.ok || !rZone.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }

  const action = rAction.value;
  let channeling = state.channeling;
  let channelElapsedSec = state.channelElapsedSec;
  let cooldownRemainingSec = state.cooldownRemainingSec;
  let lastZoneId = state.lastZoneId;
  const events = [];

  if (action === 'start_channel') {
    if (rZone.value === 'village_square') {
      return deepFreeze({ ok: false, reason: 'ALREADY_IN_VILLAGE' });
    }
    if (cooldownRemainingSec > 0) {
      return deepFreeze({ ok: false, reason: 'PORTAL_ON_COOLDOWN' });
    }
    if (channeling) return deepFreeze({ ok: false, reason: 'ALREADY_CHANNELING' });
    channeling = true;
    channelElapsedSec = 0;
    lastZoneId = typeof rZone.value === 'string' && rZone.value ? rZone.value : state.lastZoneId;
    events.push('PORTAL_CHANNEL_STARTED');
  } else if (action === 'take_damage') {
    if (!channeling) return deepFreeze({ ok: false, reason: 'NOT_CHANNELING' });
    channeling = false;
    channelElapsedSec = 0;
    events.push('PORTAL_CANCELLED_BY_DAMAGE');
  } else if (action === 'tick') {
    const dt = rDt.value;
    if (!Number.isFinite(dt) || dt < 0) return deepFreeze({ ok: false, reason: 'INVALID_DT' });
    cooldownRemainingSec = Math.max(0, Number((cooldownRemainingSec - dt).toFixed(4)));
    if (channeling) {
      channelElapsedSec = Number((channelElapsedSec + dt).toFixed(4));
      if (channelElapsedSec >= CHANNEL_DURATION_SEC) {
        channeling = false;
        channelElapsedSec = 0;
        cooldownRemainingSec = PORTAL_COOLDOWN_SEC;
        events.push('PORTAL_TELEPORT_TO_VILLAGE');
      }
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
      channeling,
      channelElapsedSec,
      cooldownRemainingSec,
      lastZoneId,
      returnSpawn: VILLAGE_RETURN_SPAWN,
    },
  });
}
