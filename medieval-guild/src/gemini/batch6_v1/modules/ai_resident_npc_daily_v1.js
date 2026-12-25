export const MODULE_ID = 'ai_resident_npc_daily_v1';
export const VERSION = '1.0.0';

export const RESIDENT_SCHEDULES = Object.freeze([
  Object.freeze({ id: 'bran', labelKo: '브란', day: 'forge_anvil', sunset: 'forge_cooling', night: 'inn_hearth' }),
  Object.freeze({ id: 'innkeeper', labelKo: '여관주인', day: 'inn_counter', sunset: 'inn_serving', night: 'inn_upstairs' }),
  Object.freeze({ id: 'grocer', labelKo: '잡화상', day: 'market_stall', sunset: 'store_closing', night: 'store_home' }),
  Object.freeze({ id: 'farmer', labelKo: '농부', day: 'east_field', sunset: 'village_well', night: 'farm_cabin' }),
  Object.freeze({ id: 'child', labelKo: '아이', day: 'village_square', sunset: 'campfire_story', night: 'home_sleep' }),
]);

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

export function resolveTimeBand(hour) {
  if (typeof hour !== 'number' || !Number.isFinite(hour) || hour < 0 || hour >= 24) {
    return null;
  }
  if (hour >= 6.0 && hour < 17.5) return 'day';
  if (hour >= 17.5 && hour < 19.5) return 'sunset';
  return 'night';
}

export function createSettlerState() {
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      householdId: 'settler_family_1',
      stage: 'arrived', // arrived -> housed -> settled
    },
  });
}

export function evaluateResidentDay(input) {
  if (!input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rHour = readOwnValue(input, 'hour');
  if (!rHour.ok) return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  const band = resolveTimeBand(rHour.value);
  if (!band) return deepFreeze({ ok: false, reason: 'INVALID_HOUR' });
  const assignments = RESIDENT_SCHEDULES.map((npc) => ({
    id: npc.id,
    labelKo: npc.labelKo,
    activity: npc[band],
  }));
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    timeBand: band,
    assignments,
  });
}

export function advanceSettler(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rAction = readOwnValue(input, 'action');
  if (!rAction.ok) return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  const action = rAction.value;
  let stage = state.stage;
  if (action === 'assign_house' && stage === 'arrived') {
    stage = 'housed';
  } else if (action === 'complete_settlement' && stage === 'housed') {
    stage = 'settled';
  } else {
    return deepFreeze({ ok: false, reason: 'INVALID_TRANSITION' });
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: { householdId: state.householdId, stage },
  });
}
