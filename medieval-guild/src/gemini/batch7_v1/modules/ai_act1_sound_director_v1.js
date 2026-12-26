export const MODULE_ID = 'ai_act1_sound_director_v1';
export const VERSION = '1.0.0';

export const FIELD_BGM_MAP = Object.freeze({
  village_day: 'bgm_village_day',
  village_night: 'bgm_village_night',
  hunting_field: 'bgm_hunting_field',
  dungeon_wolf_den: 'bgm_dungeon_wolf_den',
  dungeon_ore_vein: 'bgm_dungeon_ore_vein',
  dungeon_crypt: 'bgm_dungeon_crypt',
  boss_arena: 'bgm_boss_battle',
});

export const DEFAULT_CROSSFADE_MS = 1200;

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

export function createSoundDirectorState() {
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      activeField: 'village_day',
      activeBgm: FIELD_BGM_MAP.village_day,
      previousBgm: null,
      crossfadeMs: 0,
      muted: false,
      sfxLastPlayedMs: {},
    },
  });
}

export function stepSoundDirector(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rAction = readOwnValue(input, 'action');
  const rField = readOwnValue(input, 'fieldId');
  const rSfx = readOwnValue(input, 'sfxId');
  const rNow = readOwnValue(input, 'nowMs');
  const rCooldown = readOwnValue(input, 'cooldownMs');
  const rMuted = readOwnValue(input, 'muted');
  if (!rAction.ok || !rField.ok || !rSfx.ok || !rNow.ok || !rCooldown.ok || !rMuted.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }

  const action = rAction.value;
  let activeField = state.activeField;
  let activeBgm = state.activeBgm;
  let previousBgm = state.previousBgm;
  let crossfadeMs = 0;
  let muted = state.muted;
  const sfxLastPlayedMs = { ...state.sfxLastPlayedMs };
  const events = [];

  if (action === 'enter_field') {
    const fieldId = rField.value;
    if (typeof fieldId !== 'string' || !Object.prototype.hasOwnProperty.call(FIELD_BGM_MAP, fieldId)) {
      return deepFreeze({ ok: false, reason: 'UNKNOWN_FIELD_ID' });
    }
    const nextBgm = FIELD_BGM_MAP[fieldId];
    if (nextBgm !== activeBgm) {
      previousBgm = activeBgm;
      activeBgm = nextBgm;
      crossfadeMs = DEFAULT_CROSSFADE_MS;
      events.push(`BGM_CROSSFADE:${previousBgm}->${activeBgm}`);
    }
    activeField = fieldId;
  } else if (action === 'play_sfx') {
    const sfxId = rSfx.value;
    const nowMs = rNow.value;
    const cooldownMs = rCooldown.exists ? rCooldown.value : 120;
    if (typeof sfxId !== 'string' || !sfxId) return deepFreeze({ ok: false, reason: 'INVALID_SFX_ID' });
    if (!Number.isFinite(nowMs) || nowMs < 0 || !Number.isFinite(cooldownMs) || cooldownMs < 0) {
      return deepFreeze({ ok: false, reason: 'INVALID_TIME_PARAMS' });
    }
    if (muted) {
      events.push(`SFX_SUPPRESSED_MUTED:${sfxId}`);
    } else {
      const last = Object.prototype.hasOwnProperty.call(sfxLastPlayedMs, sfxId) ? sfxLastPlayedMs[sfxId] : -Infinity;
      if (nowMs - last < cooldownMs) {
        events.push(`SFX_COOLDOWN:${sfxId}`);
      } else {
        sfxLastPlayedMs[sfxId] = nowMs;
        events.push(`SFX_PLAY:${sfxId}`);
      }
    }
  } else if (action === 'set_mute') {
    if (typeof rMuted.value !== 'boolean') return deepFreeze({ ok: false, reason: 'INVALID_MUTE_FLAG' });
    muted = rMuted.value;
    events.push(muted ? 'AUDIO_MUTED' : 'AUDIO_UNMUTED');
  } else {
    return deepFreeze({ ok: false, reason: 'INVALID_ACTION' });
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: {
      activeField,
      activeBgm,
      previousBgm,
      crossfadeMs,
      muted,
      sfxLastPlayedMs,
    },
  });
}
