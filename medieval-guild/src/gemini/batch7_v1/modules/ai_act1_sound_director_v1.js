// ai_act1_sound_director_v1 — v1.1.0
//
// v1.1.0 (닷 반례 보완):
// - SFX 키 allow-list(SFX_IDS, main act1_audio 14종). '__proto__'/
//   'constructor'/'prototype' 등 프로토타입 키와 임의 문자열은 거부되어
//   쿨다운 우회가 불가능하다. 쿨다운은 정본 120ms 고정(호스트가 0으로
//   낮춰 우회할 수 없음).
// - 모든 액션은 활성 오디오 감독(host) receipt 필수:
//   {id, kind:'audio_director_host', serial, action}. serial 단조 증가만
//   허용(재사용/역행 거부). 감독 권위 없는 명령은 실행되지 않는다.
// - 시간 단조성: 모든 액션에 nowMs(유한, 0..2^53-1 정수) 필수,
//   state.lastNowMs보다 작으면 NON_MONOTONIC_TIME 거부.
// - mute 유지: 음소거 중 enter_field는 BGM_CROSSFADE를 내지 않고
//   BGM_SUPPRESSED_MUTED만 기록하며 muted=true를 유지한다. 음소거 해제 시
//   BGM_RESUME:<activeBgm>으로 현재 필드 곡 재개를 알린다.
// - state descriptor snapshot + 불변식: activeBgm은 activeField의 정본 곡,
//   sfxLastPlayedMs 키는 allow-list 부분집합이고 값은 lastNowMs 이하,
//   crossfadeMs는 0 또는 1200. 위조 state/getter/revoked Proxy는
//   예외 없이 {ok:false}.
// - 실제 음원 파일 존재·재생 품질·본편 act1_audio 배선은 미검증이다.
//   이 모듈의 이벤트는 재생 의도(intent)일 뿐 실제 오디오 출력이 아니다
//   (AUDIO_ASSETS_VERIFIED=false).

export const MODULE_ID = 'ai_act1_sound_director_v1';
export const VERSION = '1.1.0';
export const AUDIO_ASSETS_VERIFIED = false;

export const FIELD_BGM_MAP = Object.freeze({
  village_day: 'bgm_village_day',
  village_night: 'bgm_village_night',
  hunting_field: 'bgm_hunting_field',
  dungeon_wolf_den: 'bgm_dungeon_wolf_den',
  dungeon_ore_vein: 'bgm_dungeon_ore_vein',
  dungeon_crypt: 'bgm_dungeon_crypt',
  boss_arena: 'bgm_boss_battle',
});

export const SFX_IDS = Object.freeze([
  'swing', 'hit', 'heavy', 'skill', 'guard', 'dodge', 'drop',
  'pickup', 'levelup', 'portal', 'hurt', 'door', 'forge', 'ui',
]);

export const DEFAULT_CROSSFADE_MS = 1200;
export const SFX_COOLDOWN_MS = 120;

const FIELD_SET = new Set(Object.keys(FIELD_BGM_MAP));
const BGM_SET = new Set(Object.values(FIELD_BGM_MAP));
const SFX_SET = new Set(SFX_IDS);
const STATE_KEYS = [
  'activeField', 'activeBgm', 'previousBgm', 'crossfadeMs', 'muted',
  'sfxLastPlayedMs', 'lastNowMs', 'lastHostSerial',
];
const ACTION_INPUT_KEYS = {
  enter_field: ['action', 'fieldId', 'nowMs', 'hostReceipt'],
  play_sfx: ['action', 'sfxId', 'nowMs', 'hostReceipt'],
  set_mute: ['action', 'muted', 'nowMs', 'hostReceipt'],
};

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function fail(reason) {
  return Object.freeze({ ok: false, reason });
}

function isValidId(value) {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

function isPlainSnapshotTarget(obj) {
  if (obj === null || typeof obj !== 'object') return false;
  try {
    if (Array.isArray(obj)) return false;
    const proto = Object.getPrototypeOf(obj);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

// plain object를 descriptor snapshot으로 복사한다. getter/setter, 던지는
// Proxy, symbol 키, 비열거 필드는 거부. expectedKeys가 있으면 정확한
// 키 집합을 요구한다.
function snapshotPlainObject(obj, expectedKeys) {
  if (!isPlainSnapshotTarget(obj)) return { ok: false, reason: 'INVALID_OBJECT' };
  let keys;
  try {
    keys = Reflect.ownKeys(obj);
  } catch {
    return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
  }
  if (keys.length > 32) return { ok: false, reason: 'INVALID_OBJECT' };
  const values = Object.create(null);
  for (const key of keys) {
    if (typeof key !== 'string') return { ok: false, reason: 'INVALID_OBJECT' };
    let desc;
    try {
      desc = Object.getOwnPropertyDescriptor(obj, key);
    } catch {
      return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    }
    if (!desc) return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    if (typeof desc.get === 'function' || typeof desc.set === 'function') {
      return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    }
    if (!desc.enumerable) return { ok: false, reason: 'INVALID_OBJECT' };
    values[key] = desc.value;
  }
  if (expectedKeys) {
    if (keys.length !== expectedKeys.length) return { ok: false, reason: 'INVALID_OBJECT' };
    for (const key of expectedKeys) {
      if (!Object.prototype.hasOwnProperty.call(values, key)) {
        return { ok: false, reason: 'INVALID_OBJECT' };
      }
    }
  }
  return { ok: true, values };
}

function snapshotArray(arr, maxLength) {
  let isArr;
  try {
    isArr = Array.isArray(arr);
  } catch {
    return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
  }
  if (!isArr) return { ok: false, reason: 'INVALID_STATE' };
  let proto;
  let lengthDesc;
  let keys;
  try {
    proto = Object.getPrototypeOf(arr);
    lengthDesc = Object.getOwnPropertyDescriptor(arr, 'length');
    keys = Reflect.ownKeys(arr);
  } catch {
    return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
  }
  if (proto !== Array.prototype) return { ok: false, reason: 'INVALID_STATE' };
  if (
    !lengthDesc ||
    typeof lengthDesc.get === 'function' ||
    typeof lengthDesc.set === 'function' ||
    !Number.isInteger(lengthDesc.value) ||
    lengthDesc.value < 0 ||
    lengthDesc.value > maxLength
  ) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  const length = lengthDesc.value;
  if (keys.length !== length + 1) return { ok: false, reason: 'INVALID_STATE' };
  const items = [];
  for (let i = 0; i < length; i += 1) {
    let desc;
    try {
      desc = Object.getOwnPropertyDescriptor(arr, String(i));
    } catch {
      return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    }
    if (!desc) return { ok: false, reason: 'INVALID_STATE' };
    if (typeof desc.get === 'function' || typeof desc.set === 'function') {
      return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    }
    if (!desc.enumerable) return { ok: false, reason: 'INVALID_STATE' };
    items.push(desc.value);
  }
  return { ok: true, items };
}

// 액션별 정확한 input 키 집합 검증. 알 수 없는 액션/여분 필드 거부.
function snapshotActionInput(input, actionInputKeys) {
  const snap = snapshotPlainObject(input);
  if (!snap.ok) return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
  const action = snap.values.action;
  if (typeof action !== 'string' ||
      !Object.prototype.hasOwnProperty.call(actionInputKeys, action)) {
    return { ok: false, reason: 'INVALID_ACTION' };
  }
  const expectedKeys = actionInputKeys[action];
  const keys = Object.keys(snap.values);
  if (keys.length !== expectedKeys.length ||
      !expectedKeys.every((k) => Object.prototype.hasOwnProperty.call(snap.values, k))) {
    return { ok: false, reason: 'INVALID_INPUT' };
  }
  return { ok: true, action, values: snap.values };
}

function isValidSerial(value) {
  return Number.isSafeInteger(value) && value >= 1;
}

function isValidNowMs(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function snapshotState(state) {
  const snap = snapshotPlainObject(state, STATE_KEYS);
  if (!snap.ok) {
    return {
      ok: false,
      reason: snap.reason === 'ACCESSOR_OR_PROXY_FORBIDDEN' ? snap.reason : 'INVALID_STATE',
    };
  }
  const v = snap.values;
  if (!FIELD_SET.has(v.activeField)) return { ok: false, reason: 'INVALID_STATE' };
  if (v.activeBgm !== FIELD_BGM_MAP[v.activeField]) {
    return { ok: false, reason: 'INCONSISTENT_STATE' };
  }
  if (v.previousBgm !== null &&
      (!BGM_SET.has(v.previousBgm) || v.previousBgm === v.activeBgm)) {
    return { ok: false, reason: 'INCONSISTENT_STATE' };
  }
  if (v.crossfadeMs !== 0 && v.crossfadeMs !== DEFAULT_CROSSFADE_MS) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (v.crossfadeMs === DEFAULT_CROSSFADE_MS && v.previousBgm === null) {
    return { ok: false, reason: 'INCONSISTENT_STATE' };
  }
  if (typeof v.muted !== 'boolean') return { ok: false, reason: 'INVALID_STATE' };
  if (v.lastNowMs !== null && !isValidNowMs(v.lastNowMs)) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (!Number.isSafeInteger(v.lastHostSerial) || v.lastHostSerial < 0) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if ((v.lastNowMs === null) !== (v.lastHostSerial === 0)) {
    return { ok: false, reason: 'INCONSISTENT_STATE' };
  }

  const sfxSnap = snapshotPlainObject(v.sfxLastPlayedMs);
  if (!sfxSnap.ok) return { ok: false, reason: 'INVALID_STATE' };
  const sfxLastPlayedMs = {};
  for (const key of Object.keys(sfxSnap.values)) {
    if (!SFX_SET.has(key)) return { ok: false, reason: 'INCONSISTENT_STATE' };
    const at = sfxSnap.values[key];
    if (!isValidNowMs(at) || v.lastNowMs === null || at > v.lastNowMs) {
      return { ok: false, reason: 'INCONSISTENT_STATE' };
    }
    sfxLastPlayedMs[key] = at;
  }

  return {
    ok: true,
    state: {
      activeField: v.activeField, activeBgm: v.activeBgm,
      previousBgm: v.previousBgm, crossfadeMs: v.crossfadeMs,
      muted: v.muted, sfxLastPlayedMs,
      lastNowMs: v.lastNowMs, lastHostSerial: v.lastHostSerial,
    },
  };
}

function okResult(state, events) {
  Object.freeze(state.sfxLastPlayedMs);
  return Object.freeze({
    ok: true, moduleId: MODULE_ID, version: VERSION,
    audioAssetsVerified: AUDIO_ASSETS_VERIFIED,
    events: Object.freeze(events), state: Object.freeze(state),
  });
}

export function createSoundDirectorState() {
  try {
    return okResult({
      activeField: 'village_day',
      activeBgm: FIELD_BGM_MAP.village_day,
      previousBgm: null, crossfadeMs: 0, muted: false,
      sfxLastPlayedMs: {}, lastNowMs: null, lastHostSerial: 0,
    }, []);
  } catch {
    return fail('INTERNAL_FAIL_CLOSED');
  }
}

export function validateSoundDirectorState(state) {
  try {
    const snap = snapshotState(state);
    if (!snap.ok) return fail(snap.reason);
    return okResult(snap.state, []);
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}

function validateReceipt(rawReceipt, action, cur) {
  const snap = snapshotPlainObject(rawReceipt, ['id', 'kind', 'serial', 'action']);
  if (!snap.ok) return { ok: false, reason: 'INVALID_HOST_RECEIPT' };
  const r = snap.values;
  if (!isValidId(r.id) || r.kind !== 'audio_director_host' || !isValidSerial(r.serial)) {
    return { ok: false, reason: 'INVALID_HOST_RECEIPT' };
  }
  if (r.action !== action) return { ok: false, reason: 'HOST_RECEIPT_MISMATCH' };
  if (r.serial <= cur.lastHostSerial) return { ok: false, reason: 'STALE_HOST_SERIAL' };
  return { ok: true, serial: r.serial };
}

export function stepSoundDirector(state, input) {
  try {
    const stateSnap = snapshotState(state);
    if (!stateSnap.ok) return fail(stateSnap.reason);
    const cur = stateSnap.state;
    const inputSnap = snapshotActionInput(input, ACTION_INPUT_KEYS);
    if (!inputSnap.ok) return fail(inputSnap.reason);
    const { action, values: v } = inputSnap;

    if (!isValidNowMs(v.nowMs)) return fail('INVALID_TIME_PARAMS');
    if (cur.lastNowMs !== null && v.nowMs < cur.lastNowMs) {
      return fail('NON_MONOTONIC_TIME');
    }
    const receipt = validateReceipt(v.hostReceipt, action, cur);
    if (!receipt.ok) return fail(receipt.reason);

    let { activeField, activeBgm, previousBgm, muted } = cur;
    let crossfadeMs = 0;
    const sfxLastPlayedMs = { ...cur.sfxLastPlayedMs };
    const events = [];

    if (action === 'enter_field') {
      if (typeof v.fieldId !== 'string' || !FIELD_SET.has(v.fieldId)) {
        return fail('UNKNOWN_FIELD_ID');
      }
      const nextBgm = FIELD_BGM_MAP[v.fieldId];
      if (nextBgm !== activeBgm) {
        previousBgm = activeBgm;
        activeBgm = nextBgm;
        if (muted) {
          // 음소거 유지: 크로스페이드 이벤트를 내지 않는다.
          events.push(`BGM_SUPPRESSED_MUTED:${activeBgm}`);
        } else {
          crossfadeMs = DEFAULT_CROSSFADE_MS;
          events.push(`BGM_CROSSFADE:${previousBgm}->${activeBgm}`);
        }
      }
      activeField = v.fieldId;
    } else if (action === 'play_sfx') {
      if (typeof v.sfxId !== 'string' || !SFX_SET.has(v.sfxId)) {
        return fail('UNKNOWN_SFX_ID');
      }
      if (muted) {
        events.push(`SFX_SUPPRESSED_MUTED:${v.sfxId}`);
      } else if (
        Object.prototype.hasOwnProperty.call(sfxLastPlayedMs, v.sfxId) &&
        v.nowMs - sfxLastPlayedMs[v.sfxId] < SFX_COOLDOWN_MS
      ) {
        events.push(`SFX_COOLDOWN:${v.sfxId}`);
      } else {
        sfxLastPlayedMs[v.sfxId] = v.nowMs;
        events.push(`SFX_PLAY:${v.sfxId}`);
      }
    } else if (action === 'set_mute') {
      if (typeof v.muted !== 'boolean') return fail('INVALID_MUTE_FLAG');
      if (v.muted === muted) return fail(muted ? 'ALREADY_MUTED' : 'ALREADY_UNMUTED');
      muted = v.muted;
      events.push(muted ? 'AUDIO_MUTED' : 'AUDIO_UNMUTED');
      if (!muted) events.push(`BGM_RESUME:${activeBgm}`);
    }

    return okResult({
      activeField, activeBgm, previousBgm, crossfadeMs, muted,
      sfxLastPlayedMs, lastNowMs: v.nowMs, lastHostSerial: receipt.serial,
    }, events);
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}
