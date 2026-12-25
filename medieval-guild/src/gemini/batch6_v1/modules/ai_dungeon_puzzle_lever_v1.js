export const MODULE_ID = 'ai_dungeon_puzzle_lever_v1';
export const VERSION = '1.0.0';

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

export function createDungeonPuzzleState(dungeonId = 'wolf_den') {
  if (typeof dungeonId !== 'string' || !dungeonId) {
    return deepFreeze({ ok: false, reason: 'INVALID_DUNGEON_ID' });
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      dungeonId,
      forkVisited: false,
      hiddenRoomUnlocked: false,
      leverPulled: false,
      ironGateOpen: false,
      shortcutOpen: false,
      brazierLit: false,
    },
  });
}

export function stepDungeonPuzzle(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rAction = readOwnValue(input, 'action');
  if (!rAction.ok) return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  const action = rAction.value;

  let forkVisited = state.forkVisited;
  let hiddenRoomUnlocked = state.hiddenRoomUnlocked;
  let leverPulled = state.leverPulled;
  let ironGateOpen = state.ironGateOpen;
  let shortcutOpen = state.shortcutOpen;
  let brazierLit = state.brazierLit;
  const events = [];

  if (action === 'visit_fork') {
    if (forkVisited) return deepFreeze({ ok: false, reason: 'ALREADY_VISITED' });
    forkVisited = true;
    events.push('FORK_VISITED');
  } else if (action === 'pull_lever') {
    if (leverPulled) return deepFreeze({ ok: false, reason: 'LEVER_ALREADY_PULLED' });
    leverPulled = true;
    ironGateOpen = true;
    events.push('IRON_GATE_OPENED');
  } else if (action === 'unlock_hidden_room') {
    if (!forkVisited) return deepFreeze({ ok: false, reason: 'FORK_NOT_VISITED' });
    if (hiddenRoomUnlocked) return deepFreeze({ ok: false, reason: 'ALREADY_UNLOCKED' });
    hiddenRoomUnlocked = true;
    events.push('HIDDEN_TREASURE_ROOM_UNLOCKED');
  } else if (action === 'open_shortcut') {
    if (!ironGateOpen) return deepFreeze({ ok: false, reason: 'GATE_CLOSED' });
    if (shortcutOpen) return deepFreeze({ ok: false, reason: 'SHORTCUT_ALREADY_OPEN' });
    shortcutOpen = true;
    events.push('SHORTCUT_DOOR_OPENED');
  } else if (action === 'light_brazier') {
    if (brazierLit) return deepFreeze({ ok: false, reason: 'BRAZIER_ALREADY_LIT' });
    brazierLit = true;
    events.push('REST_BRAZIER_LIT');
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
      forkVisited,
      hiddenRoomUnlocked,
      leverPulled,
      ironGateOpen,
      shortcutOpen,
      brazierLit,
    },
  });
}
