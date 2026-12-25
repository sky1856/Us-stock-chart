// cutscene_playback_fsm_v1.js
// 컷신 재생 FSM 순수 로직: play / skip / fade(in·out) / fallback(미디어 오류).
// DOM/I/O/난수/시계 읽기 없음. 시간(atMs)은 호출자가 주입한다.
// 실제 영상 디코딩·렌더·자막 표시는 호스트 몫이며, 이 모듈은 상태 전이와
// 효과(effects) 투영만 반환한다. 본편 배선·실기기 검증은 범위 밖이다.
//
// 계약:
// - 상태: idle -> fading_in -> playing -> fading_out -> completed(종단).
//   fade 길이가 0이면 해당 fade 단계를 건너뛴다.
// - skip: skippable=true이고 fading_in/playing/fallback일 때만 수락되며
//   fading_out으로 전이하고 outcome='skipped'로 확정된다. 종단/대기 상태의
//   skip과 skippable=false인 skip은 거부된다.
// - fallback: media_error(사유 enum 필수)는 fading_in/playing에서만 수락되어
//   fallback(정지 화면+자막 유지 모드)으로 전이한다. 타임라인은 멈추지
//   않으므로 자막·종료 시점은 원래 일정 그대로다. media_recovered는
//   fallback에서 playing으로 복귀한다. fallback에서도 skip/자연 종료 가능.
// - tick: atMs 기준으로 단계를 한 번에 여러 개 건너뛸 수 있다(캐스케이드).
//   예) fading_in에서 종료+fade_out 이후 시각으로 tick하면 completed까지
//   전이하고 fade_in_complete/media_complete/fade_out_complete를 순서대로
//   각 1회만 방출한다. 같은 tick 재전송은 eventId 중복으로 제거된다.
// - 자막: cue는 [startMs, endMs) 구간, 시작 오름차순·겹침 금지, 영상 길이
//   이내. 자막 폰트는 초코 폰트로 통일된 Noto Serif KR 계약을 따르며
//   (SUBTITLE_FONT_CONTRACT), 호스트 스타일 투영이 다른 폰트를 주장하면
//   validateSubtitleStyle이 'subtitle-font-mismatch'로 거부한다.
// - 공통: eventId 필수, 수락된 eventId 재전송은 duplicate, 거부된 이벤트는
//   eventId를 소비하지 않는다. atMs 역행 금지. 공개 함수는 throw하지 않고
//   { ok:false, code, state }로 반환한다(상태 자체가 무효면 state:null).
//   입력은 mutate하지 않으며 accessor(getter)·비열거/심볼/미지 키는
//   getter를 호출하지 않고 거부한다. 반환 상태는 deep-frozen 복사본이다.

function deepFreeze(value) {
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

export const SUBTITLE_FONT_CONTRACT = deepFreeze({
  fontFamily: 'Noto Serif KR',
  fontStack: "'Noto Serif KR', serif",
  // 호스트는 이 폰트 패밀리를 그대로 써야 한다. 대체 폰트 사용은 계약 위반.
  allowFallbackFontFamily: false,
});

export const BLOCK_META = deepFreeze({
  id: 'cutscene_playback_fsm_v1',
  version: '1.0.1',
  name: '컷신 재생 FSM(play/skip/fade/fallback)',
  deterministic: true,
  subtitleFontFamily: SUBTITLE_FONT_CONTRACT.fontFamily,
  verification: { module: 'module-qa-only', integration: 'not-verified', device: 'not-verified' },
});

export const STATUSES = deepFreeze(['idle', 'fading_in', 'playing', 'fallback', 'fading_out', 'completed']);
export const FALLBACK_REASONS = deepFreeze(['media_error', 'decode_error', 'unsupported_format', 'load_timeout']);
export const MAX_FADE_MS = 3000; // #759 여신 3초 여운 페이드와 단일 기준
export const DEFAULT_FADE_MS = 400;
export const MAX_DURATION_MS = 600000;
export const MAX_SUBTITLE_CUES = 200;
const MAX_PROCESSED_EVENT_IDS = 128;

const EVENT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_:\-]{0,79}$/;
const ID_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;
export function isValidEventKey(value) {
  return typeof value === 'string' && EVENT_ID_PATTERN.test(value)
    && value !== '__proto__' && value !== 'constructor' && value !== 'prototype';
}
export function isValidId(value) {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

// --- 입력 스냅샷: own data descriptor만 읽고 getter는 호출하지 않는다 ---
function snapshot(value, depth = 0) {
  if (value === null || typeof value !== 'object') return { ok: true, value };
  if (depth > 8) return { ok: false };
  if (Array.isArray(value)) {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    for (const key of Reflect.ownKeys(descriptors)) {
      if (key === 'length') continue;
      if (typeof key !== 'string' || !/^(0|[1-9][0-9]*)$/.test(key)) return { ok: false };
      const d = descriptors[key];
      if (!('value' in d) || !d.enumerable) return { ok: false };
    }
    if (Object.keys(descriptors).length !== value.length + 1) return { ok: false };
    const out = [];
    for (let i = 0; i < value.length; i += 1) {
      const item = snapshot(descriptors[String(i)].value, depth + 1);
      if (!item.ok) return { ok: false };
      out.push(item.value);
    }
    return { ok: true, value: out };
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { ok: false };
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const out = {};
  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key !== 'string') return { ok: false };
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') return { ok: false };
    const d = descriptors[key];
    if (!('value' in d) || !d.enumerable) return { ok: false };
    const item = snapshot(d.value, depth + 1);
    if (!item.ok) return { ok: false };
    out[key] = item.value;
  }
  return { ok: true, value: out };
}

function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function exactKeys(obj, required, optional = []) {
  const keys = Object.keys(obj);
  return required.every((k) => keys.includes(k))
    && keys.every((k) => required.includes(k) || optional.includes(k));
}
function isNonNegInt(v, max) { return Number.isInteger(v) && v >= 0 && v <= max; }
function fail(code, state = null) { return deepFreeze({ ok: false, code, state, effects: [] }); }

function validCues(cues, durationMs) {
  if (!Array.isArray(cues) || cues.length > MAX_SUBTITLE_CUES) return false;
  const seen = new Set();
  let prevEnd = 0;
  for (const cue of cues) {
    if (!isPlainObject(cue) || !exactKeys(cue, ['cueId', 'startMs', 'endMs', 'textKo'], ['textEn'])) return false;
    if (!isValidId(cue.cueId) || seen.has(cue.cueId)) return false;
    seen.add(cue.cueId);
    if (!isNonNegInt(cue.startMs, durationMs) || !isNonNegInt(cue.endMs, durationMs)) return false;
    if (cue.startMs >= cue.endMs || cue.startMs < prevEnd) return false;
    prevEnd = cue.endMs;
    if (typeof cue.textKo !== 'string' || cue.textKo.length === 0 || cue.textKo.length > 300) return false;
    if ('textEn' in cue && (typeof cue.textEn !== 'string' || cue.textEn.length > 300)) return false;
  }
  return true;
}

function validConfig(c) {
  return isPlainObject(c)
    && exactKeys(c, ['cutsceneId', 'durationMs', 'skippable'], ['fadeInMs', 'fadeOutMs', 'subtitles'])
    && isValidId(c.cutsceneId)
    && Number.isInteger(c.durationMs) && c.durationMs >= 1 && c.durationMs <= MAX_DURATION_MS
    && typeof c.skippable === 'boolean'
    && (c.fadeInMs === undefined || isNonNegInt(c.fadeInMs, MAX_FADE_MS))
    && (c.fadeOutMs === undefined || isNonNegInt(c.fadeOutMs, MAX_FADE_MS))
    && validCues(c.subtitles === undefined ? [] : c.subtitles, c.durationMs);
}

function normalizeConfig(c) {
  return {
    cutsceneId: c.cutsceneId,
    durationMs: c.durationMs,
    skippable: c.skippable,
    fadeInMs: c.fadeInMs === undefined ? DEFAULT_FADE_MS : c.fadeInMs,
    fadeOutMs: c.fadeOutMs === undefined ? DEFAULT_FADE_MS : c.fadeOutMs,
    subtitles: (c.subtitles === undefined ? [] : c.subtitles).map((cue) => ({ ...cue })),
  };
}

// 상태 불변식: 단계별 시각 필드 정합성을 재계산해 위조 상태를 거부한다.
function validState(s) {
  if (!isPlainObject(s)) return false;
  if (!exactKeys(s, ['config', 'status', 'outcome', 'startedAtMs', 'phaseEndsAtMs',
    'fallbackReason', 'lastAtMs', 'processedEventIds'])) return false;
  if (!validConfig(s.config)) return false;
  // config는 정규형(기본값 채움)이어야 한다.
  if (s.config.fadeInMs === undefined || s.config.fadeOutMs === undefined
    || s.config.subtitles === undefined) return false;
  if (!STATUSES.includes(s.status)) return false;
  if (!(s.outcome === null || s.outcome === 'finished' || s.outcome === 'skipped')) return false;
  if (!(s.fallbackReason === null || FALLBACK_REASONS.includes(s.fallbackReason))) return false;
  if (!(s.lastAtMs === null || isNonNegInt(s.lastAtMs, Number.MAX_SAFE_INTEGER))) return false;
  if (!Array.isArray(s.processedEventIds) || s.processedEventIds.length > MAX_PROCESSED_EVENT_IDS) return false;
  if (!s.processedEventIds.every(isValidEventKey)) return false;
  if (new Set(s.processedEventIds).size !== s.processedEventIds.length) return false;
  const cfg = s.config;
  const started = s.startedAtMs;
  if (s.status === 'idle') {
    return started === null && s.phaseEndsAtMs === null && s.outcome === null
      && s.fallbackReason === null && s.lastAtMs === null && s.processedEventIds.length === 0;
  }
  if (!isNonNegInt(started, Number.MAX_SAFE_INTEGER)) return false;
  if (s.lastAtMs === null || s.lastAtMs < started) return false;
  if (s.processedEventIds.length === 0) return false;
  const mediaEndsAt = started + cfg.fadeInMs + cfg.durationMs;
  switch (s.status) {
    case 'fading_in':
      return cfg.fadeInMs > 0 && s.outcome === null && s.fallbackReason === null
        && s.phaseEndsAtMs === started + cfg.fadeInMs && s.lastAtMs < s.phaseEndsAtMs;
    case 'playing':
      return s.outcome === null && s.fallbackReason === null
        && s.phaseEndsAtMs === mediaEndsAt && s.lastAtMs < mediaEndsAt;
    case 'fallback':
      return s.outcome === null && s.fallbackReason !== null
        && s.phaseEndsAtMs === mediaEndsAt && s.lastAtMs < mediaEndsAt;
    case 'fading_out':
      // 자연 종료면 phaseEnds=mediaEnds+fadeOut, skip이면 skip 시각+fadeOut.
      // skip 시각 자체는 저장하지 않으므로 범위만 검증한다.
      return cfg.fadeOutMs > 0 && s.outcome !== null && s.fallbackReason === null
        && isNonNegInt(s.phaseEndsAtMs, Number.MAX_SAFE_INTEGER)
        && s.phaseEndsAtMs > started && s.lastAtMs < s.phaseEndsAtMs
        && (s.outcome === 'finished' ? s.phaseEndsAtMs === mediaEndsAt + cfg.fadeOutMs
          : s.phaseEndsAtMs <= mediaEndsAt + cfg.fadeOutMs);
    case 'completed':
      return s.outcome !== null && s.fallbackReason === null && s.phaseEndsAtMs === null;
    default:
      return false;
  }
}

export function isValidCutsceneState(input) {
  const snap = snapshot(input);
  return snap.ok && validState(snap.value);
}

export function createCutsceneState(input) {
  const snap = snapshot(input);
  if (!snap.ok || !validConfig(snap.value)) return fail('invalid_input');
  const state = {
    config: normalizeConfig(snap.value),
    status: 'idle',
    outcome: null,
    startedAtMs: null,
    phaseEndsAtMs: null,
    fallbackReason: null,
    lastAtMs: null,
    processedEventIds: [],
  };
  return deepFreeze({ ok: true, state, effects: [] });
}

// 재생 위치(ms). fade_in 중 0, 종료 후 durationMs로 clamp.
function positionAt(s, atMs) {
  if (s.startedAtMs === null) return 0;
  const pos = atMs - s.startedAtMs - s.config.fadeInMs;
  return Math.max(0, Math.min(s.config.durationMs, pos));
}

export function getPlaybackProjection(inputState, inputAtMs) {
  const snap = snapshot(inputState);
  if (!snap.ok || !validState(snap.value)) return fail('invalid_state');
  const s = snap.value;
  if (!isNonNegInt(inputAtMs, Number.MAX_SAFE_INTEGER)) return fail('invalid_input', deepFreeze(s));
  if (s.lastAtMs !== null && inputAtMs < s.lastAtMs) return fail('time-regression', deepFreeze(s));
  const positionMs = s.status === 'completed' && s.outcome === 'finished'
    ? s.config.durationMs : positionAt(s, inputAtMs);
  let activeCue = null;
  if (s.status === 'playing' || s.status === 'fallback') {
    const cue = s.config.subtitles.find((c) => positionMs >= c.startMs && positionMs < c.endMs);
    if (cue) activeCue = { ...cue };
  }
  return deepFreeze({
    ok: true,
    status: s.status,
    outcome: s.outcome,
    positionMs,
    durationMs: s.config.durationMs,
    skippable: s.config.skippable,
    fallbackReason: s.fallbackReason,
    activeSubtitle: activeCue,
    subtitleFont: { ...SUBTITLE_FONT_CONTRACT },
  });
}

// 호스트가 실제로 적용한 자막 스타일 투영이 계약과 맞는지 검사한다.
export function validateSubtitleStyle(input) {
  const snap = snapshot(input);
  if (!snap.ok || !isPlainObject(snap.value)
    || !exactKeys(snap.value, ['fontFamily'], ['fontStack'])) return fail('invalid_input');
  if (snap.value.fontFamily !== SUBTITLE_FONT_CONTRACT.fontFamily) {
    return fail('subtitle-font-mismatch');
  }
  if (snap.value.fontStack !== undefined
    && snap.value.fontStack !== SUBTITLE_FONT_CONTRACT.fontStack) {
    return fail('subtitle-font-mismatch');
  }
  return deepFreeze({ ok: true, fontFamily: SUBTITLE_FONT_CONTRACT.fontFamily });
}

const EVENT_TYPES = ['play', 'tick', 'skip', 'media_error', 'media_recovered'];

export function applyCutsceneEvent(inputState, inputEvent) {
  const snapState = snapshot(inputState);
  if (!snapState.ok || !validState(snapState.value)) return fail('invalid_state');
  const s = snapState.value;
  const frozenState = () => deepFreeze(JSON.parse(JSON.stringify(s)));
  const snapEvent = snapshot(inputEvent);
  if (!snapEvent.ok || !isPlainObject(snapEvent.value)) return fail('invalid_input', frozenState());
  const ev = snapEvent.value;
  if (!exactKeys(ev, ['eventId', 'type', 'atMs'], ['reason'])) return fail('invalid_input', frozenState());
  if (!isValidEventKey(ev.eventId) || !EVENT_TYPES.includes(ev.type)
    || !isNonNegInt(ev.atMs, Number.MAX_SAFE_INTEGER)) return fail('invalid_input', frozenState());
  if (ev.type === 'media_error') {
    if (!FALLBACK_REASONS.includes(ev.reason)) return fail('invalid_input', frozenState());
  } else if ('reason' in ev) return fail('invalid_input', frozenState());

  if (s.processedEventIds.includes(ev.eventId)) {
    return deepFreeze({ ok: true, duplicate: true, state: frozenState(), effects: [] });
  }
  if (s.lastAtMs !== null && ev.atMs < s.lastAtMs) return fail('time-regression', frozenState());
  if (s.processedEventIds.length >= MAX_PROCESSED_EVENT_IDS) return fail('event-log-full', frozenState());

  const cfg = s.config;
  const next = JSON.parse(JSON.stringify(s));
  const effects = [];
  const mediaEndsAt = s.startedAtMs === null ? null
    : s.startedAtMs + cfg.fadeInMs + cfg.durationMs;

  // tick 캐스케이드: 현재 단계에서 atMs가 지나친 단계를 순서대로 닫는다.
  function advanceTo(atMs) {
    for (;;) {
      if (next.status === 'fading_in' && atMs >= next.phaseEndsAtMs) {
        next.status = 'playing';
        next.phaseEndsAtMs = next.startedAtMs + cfg.fadeInMs + cfg.durationMs;
        effects.push({ type: 'fade_in_complete' });
        continue;
      }
      if ((next.status === 'playing' || next.status === 'fallback')
        && atMs >= next.phaseEndsAtMs) {
        const wasFallback = next.status === 'fallback';
        next.outcome = 'finished';
        next.fallbackReason = null;
        effects.push({ type: 'media_complete', fromFallback: wasFallback });
        if (cfg.fadeOutMs > 0) {
          next.status = 'fading_out';
          next.phaseEndsAtMs = next.startedAtMs + cfg.fadeInMs + cfg.durationMs + cfg.fadeOutMs;
          effects.push({ type: 'fade_out_started', outcome: 'finished' });
        } else {
          next.status = 'completed';
          next.phaseEndsAtMs = null;
          effects.push({ type: 'completed', outcome: 'finished' });
        }
        continue;
      }
      if (next.status === 'fading_out' && atMs >= next.phaseEndsAtMs) {
        next.status = 'completed';
        next.phaseEndsAtMs = null;
        effects.push({ type: 'fade_out_complete' });
        effects.push({ type: 'completed', outcome: next.outcome });
        continue;
      }
      break;
    }
  }

  switch (ev.type) {
    case 'play': {
      if (s.status !== 'idle') return fail('invalid-transition', frozenState());
      next.startedAtMs = ev.atMs;
      if (cfg.fadeInMs > 0) {
        next.status = 'fading_in';
        next.phaseEndsAtMs = ev.atMs + cfg.fadeInMs;
        effects.push({ type: 'fade_in_started', fadeInMs: cfg.fadeInMs });
      } else {
        next.status = 'playing';
        next.phaseEndsAtMs = ev.atMs + cfg.durationMs;
      }
      effects.push({ type: 'play_started', cutsceneId: cfg.cutsceneId });
      break;
    }
    case 'tick': {
      if (s.status === 'idle' || s.status === 'completed') {
        return fail('invalid-transition', frozenState());
      }
      advanceTo(ev.atMs);
      break;
    }
    case 'skip': {
      if (!cfg.skippable) return fail('skip-not-allowed', frozenState());
      if (!['fading_in', 'playing', 'fallback'].includes(s.status)) {
        return fail('invalid-transition', frozenState());
      }
      // 이미 자연 종료 시각을 지난 skip은 종료로 확정한다(캐스케이드 우선).
      if (ev.atMs >= mediaEndsAt) { advanceTo(ev.atMs); break; }
      next.outcome = 'skipped';
      next.fallbackReason = null;
      effects.push({ type: 'skipped', positionMs: positionAt(s, ev.atMs) });
      if (cfg.fadeOutMs > 0) {
        next.status = 'fading_out';
        next.phaseEndsAtMs = ev.atMs + cfg.fadeOutMs;
        effects.push({ type: 'fade_out_started', outcome: 'skipped' });
      } else {
        next.status = 'completed';
        next.phaseEndsAtMs = null;
        effects.push({ type: 'completed', outcome: 'skipped' });
      }
      break;
    }
    case 'media_error': {
      if (!['fading_in', 'playing'].includes(s.status)) {
        return fail('invalid-transition', frozenState());
      }
      if (ev.atMs >= mediaEndsAt) { advanceTo(ev.atMs); break; }
      // fade_in 중 오류: fade를 접고 fallback으로. 타임라인 기준점은 유지.
      next.status = 'fallback';
      next.fallbackReason = ev.reason;
      next.phaseEndsAtMs = mediaEndsAt;
      effects.push({
        type: 'fallback_entered', reason: ev.reason, positionMs: positionAt(s, ev.atMs),
      });
      break;
    }
    case 'media_recovered': {
      if (s.status !== 'fallback') return fail('invalid-transition', frozenState());
      if (ev.atMs >= mediaEndsAt) { advanceTo(ev.atMs); break; }
      next.status = 'playing';
      next.fallbackReason = null;
      effects.push({ type: 'fallback_recovered', positionMs: positionAt(s, ev.atMs) });
      break;
    }
    default:
      return fail('invalid_input', frozenState());
  }

  next.lastAtMs = ev.atMs;
  next.processedEventIds = [...s.processedEventIds, ev.eventId];
  if (!validState(next)) return fail('invalid_state', frozenState());
  return deepFreeze({ ok: true, duplicate: false, state: next, effects });
}

export function serializeState(inputState) {
  const snap = snapshot(inputState);
  if (!snap.ok || !validState(snap.value)) return fail('invalid_state');
  return deepFreeze({ ok: true, json: JSON.stringify(snap.value) });
}

export function deserializeState(input) {
  if (typeof input !== 'string' || input.length === 0 || input.length > 200000) {
    return fail('invalid_input');
  }
  let parsed;
  try { parsed = JSON.parse(input); } catch { return fail('invalid_input'); }
  const snap = snapshot(parsed);
  if (!snap.ok || !validState(snap.value)) return fail('invalid_state');
  return deepFreeze({ ok: true, state: snap.value, effects: [] });
}
