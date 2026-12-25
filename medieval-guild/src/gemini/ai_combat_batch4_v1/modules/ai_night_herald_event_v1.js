export const MODULE_ID = 'ai_night_herald_event_v1';
export const VERSION = '1.0.0';

export const NIGHT_START_HOUR = 19.5; // 19:30
export const NIGHT_END_HOUR = 6.0;    // 06:00
export const TOTAL_DECREE_STAGES = 3;

export const SPAWN_SPOTS = Object.freeze({
  west_gate_shadow: Object.freeze({ id: 'west_gate_shadow', labelKo: '서문 성벽 뒤 그늘' }),
  watchtower_alcove: Object.freeze({ id: 'watchtower_alcove', labelKo: '망루 뒤 돌틈' }),
});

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

export function isNightWindow(hour) {
  if (typeof hour !== 'number' || !Number.isFinite(hour) || hour < 0 || hour >= 24) {
    return false;
  }
  return hour >= NIGHT_START_HOUR || hour < NIGHT_END_HOUR;
}

export function createNightHeraldState(seed = 6101) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return deepFreeze({ ok: false, reason: 'INVALID_SEED' });
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      npcId: 'night_herald',
      fsm: 'Hidden',
      activeSpotId: null,
      decreeStage: 0,
      completedNightIds: [],
      seed,
      tickCount: 0,
    },
  });
}

export function stepNightHerald(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rHour = readOwnValue(input, 'hour');
  const rNightId = readOwnValue(input, 'nightId');
  const rInteract = readOwnValue(input, 'deliverFragment');
  const rSpot = readOwnValue(input, 'preferredSpotId');
  if (!rHour.ok || !rNightId.ok || !rInteract.ok || !rSpot.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  if (typeof rHour.value !== 'number' || !Number.isFinite(rHour.value) || rHour.value < 0 || rHour.value >= 24) {
    return deepFreeze({ ok: false, reason: 'INVALID_HOUR' });
  }
  const nightId = rNightId.exists ? rNightId.value : 'night_1';
  if (typeof nightId !== 'string' || !nightId) {
    return deepFreeze({ ok: false, reason: 'INVALID_NIGHT_ID' });
  }

  const events = [];
  let fsm = state.fsm;
  let activeSpotId = state.activeSpotId;
  let decreeStage = state.decreeStage;
  const completed = state.completedNightIds.slice();
  const alreadyDoneThisNight = completed.indexOf(nightId) !== -1;

  if (!isNightWindow(rHour.value)) {
    if (fsm !== 'Hidden') {
      fsm = 'Hidden';
      activeSpotId = null;
      events.push('HERALD_VANISHED_DAWN');
    }
  } else if (alreadyDoneThisNight) {
    fsm = 'Completed';
  } else {
    if (fsm === 'Hidden' || fsm === 'Completed') {
      const chosen = rSpot.value === 'watchtower_alcove' ? 'watchtower_alcove' : 'west_gate_shadow';
      activeSpotId = chosen;
      fsm = 'Appeared';
      events.push(`HERALD_APPEARED:${chosen}`);
    }
    if (rInteract.value === true && (fsm === 'Appeared' || fsm === 'WaitingFragment')) {
      decreeStage = Math.min(TOTAL_DECREE_STAGES, decreeStage + 1);
      events.push(`DECREE_FRAGMENT_DELIVERED:${decreeStage}`);
      if (decreeStage >= TOTAL_DECREE_STAGES) {
        fsm = 'Completed';
        completed.push(nightId);
        events.push(`HERALD_DECREE_COMPLETE:${nightId}`);
      } else {
        fsm = 'WaitingFragment';
      }
    }
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: {
      npcId: state.npcId,
      fsm,
      activeSpotId,
      decreeStage,
      completedNightIds: completed,
      seed: state.seed,
      tickCount: state.tickCount + 1,
    },
  });
}
