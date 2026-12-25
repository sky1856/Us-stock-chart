export const MODULE_ID = 'ai_cabin_opening_sequence_v1';
export const VERSION = '1.0.0';

export const OPENING_STEPS = Object.freeze([
  'bed_wakeup_closeup',
  'look_at_chest',
  'chest_closeup_cinema',
  'open_chest_heirloom',
  'exit_to_village',
]);

export const CINEMA_ASSET_ID = 'father-flashback.mp4';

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

export function createCabinOpeningState() {
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      stepIndex: 0,
      step: OPENING_STEPS[0],
      cinemaAssetId: null,
      cinemaSkipped: false,
      heirloomGranted: false,
      heirloomTooltipShown: false,
      completed: false,
    },
  });
}

export function advanceCabinOpening(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rAction = readOwnValue(input, 'action');
  if (!rAction.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  const action = rAction.value;
  if (state.completed) {
    return deepFreeze({ ok: false, reason: 'SEQUENCE_ALREADY_COMPLETED' });
  }

  let stepIndex = state.stepIndex;
  let cinemaAssetId = state.cinemaAssetId;
  let cinemaSkipped = state.cinemaSkipped;
  let heirloomGranted = state.heirloomGranted;
  let heirloomTooltipShown = state.heirloomTooltipShown;
  let completed = state.completed;
  const events = [];

  if (action === 'next') {
    if (stepIndex === 0) {
      stepIndex = 1;
      events.push('STEP:look_at_chest');
    } else if (stepIndex === 1) {
      stepIndex = 2;
      cinemaAssetId = CINEMA_ASSET_ID;
      events.push('STEP:chest_closeup_cinema');
      events.push(`PLAY_CINEMA:${CINEMA_ASSET_ID}`);
    } else if (stepIndex === 2) {
      stepIndex = 3;
      events.push('STEP:open_chest_heirloom');
    } else if (stepIndex === 3) {
      if (!heirloomGranted) {
        return deepFreeze({ ok: false, reason: 'HEIRLOOM_NOT_CLAIMED' });
      }
      stepIndex = 4;
      completed = true;
      events.push('STEP:exit_to_village');
      events.push('CABIN_OPENING_COMPLETE');
    } else {
      return deepFreeze({ ok: false, reason: 'INVALID_STEP' });
    }
  } else if (action === 'skip_cinema') {
    if (stepIndex !== 2) {
      return deepFreeze({ ok: false, reason: 'NOT_IN_CINEMA' });
    }
    cinemaSkipped = true;
    stepIndex = 3;
    events.push('CINEMA_SKIPPED');
    events.push('STEP:open_chest_heirloom');
  } else if (action === 'claim_heirloom') {
    if (stepIndex !== 3) {
      return deepFreeze({ ok: false, reason: 'NOT_AT_CHEST_OPEN_STEP' });
    }
    if (heirloomGranted) {
      return deepFreeze({ ok: false, reason: 'HEIRLOOM_ALREADY_CLAIMED' });
    }
    heirloomGranted = true;
    heirloomTooltipShown = true;
    events.push('HEIRLOOM_LV1_GRANTED');
    events.push('HEIRLOOM_TOOLTIP_SHOWN');
  } else {
    return deepFreeze({ ok: false, reason: 'INVALID_ACTION' });
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: {
      stepIndex,
      step: OPENING_STEPS[stepIndex],
      cinemaAssetId,
      cinemaSkipped,
      heirloomGranted,
      heirloomTooltipShown,
      completed,
    },
  });
}
