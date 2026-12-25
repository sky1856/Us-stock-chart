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
//   각 1회만 방출한다. tick은 고빈도(60fps) progress/watchdog 신호이므로
//   processedEventIds에 기록하지 않는다(#764): 전환은 상태 자체로 멱등해
//   같은 tick 재전송은 추가 전이·효과가 없고, 지난 시각 재전송은
//   time-regression으로 거부된다. 따라서 tick 수와 무관하게 종료 tick이
//   event-log-full로 막히지 않는다.
// - 자막: cue는 [startMs, endMs) 구간, 시작 오름차순·겹침 금지, 영상 길이
//   이내. 자막 폰트는 초코 폰트로 통일된 Noto Serif KR 계약을 따르며
//   (SUBTITLE_FONT_CONTRACT), 호스트 스타일 투영이 다른 폰트를 주장하면
//   validateSubtitleStyle이 'subtitle-font-mismatch'로 거부한다.
// - 공통: eventId 필수, 수락된 비-tick eventId 재전송은 duplicate, 거부된
//   이벤트는 eventId를 소비하지 않는다. 비-tick 영수증은 최근 128개 ring
//   으로 보관하되(error/recovered 반복으로도 막히지 않음), ring에서 밀려난
//   오래된 콜백이 다시 전이를 일으키지 않도록 두 겹으로 막는다(#764):
//   (1) attempt seq 워터마크 — 호스트가 비-tick 이벤트마다 단조 증가하는
//   seq(또는 attemptSeq)를 붙이면 수락된 최대 seq를 lastEventSeq로 보관하고,
//   seq <= lastEventSeq인 재전송/오래된 콜백은 시각이 같든 지났든
//   duplicate로 차단한다(seq는 이벤트마다 유일해야 한다). 거부된 이벤트는
//   seq를 소비하지 않는다. tick의 seq는 워터마크를 움직이지 않는다.
//   (2) seq 없는 레거시 이벤트는 현재 lastAtMs와 같은 시각에 수락된
//   eventId를 sameAtMsEventIds에 전부 보관한다(시각이 전진하면 비운다).
//   동일 atMs에서 error/recovered를 65쌍 반복해 ring이 밀려나도 최초
//   error 재전송은 duplicate이며 fallback에 재진입하지 않는다. 더 오래된
//   시각의 동일 payload 재전송은 time-regression으로 차단되고, seq가
//   있으면 duplicate로 확정된다. atMs 역행 금지. 공개 함수는 throw하지
//   않고 { ok:false, code, state }로 반환한다(상태 자체가 무효면 state:null).
//   Proxy trap(getPrototypeOf/ownKeys/descriptor/length 등)이 throw해도
//   snapshot 단계에서 격리해 fail-closed로 거부한다. 입력은 mutate하지
//   않으며 accessor(getter)·비열거/심볼/미지 키는 getter를 호출하지 않고
//   거부한다. 반환 상태는 deep-frozen 복사본이다. v1.1.0 상태는
//   lastEventSeq/sameAtMsEventIds를 추가하지만, 구버전(v1.0.x) 상태도
//   deserialize/apply에서 그대로 받아 새 필드를 기본값으로 채운다.

function deepFreeze(value) {
  // 내부에서 만든 plain 복사본에만 쓰지만, 혹시 모를 trap/동결 실패에도
  // 공개 함수가 throw하지 않도록 격리한다.
  try {
    if (value !== null && typeof value === 'object') {
      for (const key of Object.keys(value)) deepFreeze(value[key]);
      Object.freeze(value);
    }
  } catch { /* fail-closed: 값 자체는 그대로 반환 */ }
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
  version: '1.1.0',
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
// 같은 atMs에 seq 없이 수락할 수 있는 비-tick 이벤트 상한. 이를 넘기면
// dedupe 보장을 위해 seq 첨부를 요구한다(event-seq-required).
export const MAX_SAME_AT_EVENT_IDS = 8192;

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
// Proxy trap은 어느 지점에서든 throw할 수 있다: Array.isArray(취소된 Proxy),
// getPrototypeOf, ownKeys, getOwnPropertyDescriptor(s), length 접근 등.
// 전체를 try/catch로 격리해 어떤 trap 실패도 { ok:false } fail-closed로
// 바꾼다. 배열 length도 value.length(get trap 가능)가 아니라 length
// descriptor의 data 값으로만 읽는다.
function snapshot(value, depth = 0) {
  try {
    if (value === null || typeof value !== 'object') return { ok: true, value };
    if (depth > 8) return { ok: false };
    if (Array.isArray(value)) {
      const descriptors = Object.getOwnPropertyDescriptors(value);
      const lengthDesc = descriptors.length;
      if (!lengthDesc || !('value' in lengthDesc)
        || !Number.isInteger(lengthDesc.value) || lengthDesc.value < 0) return { ok: false };
      const length = lengthDesc.value;
      for (const key of Reflect.ownKeys(descriptors)) {
        if (key === 'length') continue;
        if (typeof key !== 'string' || !/^(0|[1-9][0-9]*)$/.test(key)) return { ok: false };
        const d = descriptors[key];
        if (!d || !('value' in d) || !d.enumerable) return { ok: false };
      }
      if (Object.keys(descriptors).length !== length + 1) return { ok: false };
      const out = [];
      for (let i = 0; i < length; i += 1) {
        const desc = descriptors[String(i)];
        if (!desc || !('value' in desc)) return { ok: false };
        const item = snapshot(desc.value, depth + 1);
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
      if (!d || !('value' in d) || !d.enumerable) return { ok: false };
      const item = snapshot(d.value, depth + 1);
      if (!item.ok) return { ok: false };
      out[key] = item.value;
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false };
  }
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
  const legacyShape = exactKeys(s, ['config', 'status', 'outcome', 'startedAtMs',
    'phaseEndsAtMs', 'fallbackReason', 'lastAtMs', 'processedEventIds']);
  const currentShape = exactKeys(s, ['config', 'status', 'outcome', 'startedAtMs',
    'phaseEndsAtMs', 'fallbackReason', 'lastAtMs', 'processedEventIds',
    'lastEventSeq', 'sameAtMsEventIds']);
  if (!legacyShape && !currentShape) return false;
  if (currentShape) {
    if (!(s.lastEventSeq === null || isNonNegInt(s.lastEventSeq, Number.MAX_SAFE_INTEGER))) return false;
    if (!Array.isArray(s.sameAtMsEventIds)
      || s.sameAtMsEventIds.length > MAX_SAME_AT_EVENT_IDS) return false;
    if (!s.sameAtMsEventIds.every(isValidEventKey)) return false;
    if (new Set(s.sameAtMsEventIds).size !== s.sameAtMsEventIds.length) return false;
  }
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
      && s.fallbackReason === null && s.lastAtMs === null && s.processedEventIds.length === 0
      && (s.lastEventSeq === undefined || s.lastEventSeq === null)
      && (s.sameAtMsEventIds === undefined || s.sameAtMsEventIds.length === 0);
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
  try {
    const snap = snapshot(input);
    return snap.ok && validState(snap.value);
  } catch {
    return false;
  }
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
    lastEventSeq: null,
    sameAtMsEventIds: [],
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
  if (!exactKeys(ev, ['eventId', 'type', 'atMs'], ['reason', 'seq', 'attemptSeq'])) {
    return fail('invalid_input', frozenState());
  }
  if (!isValidEventKey(ev.eventId) || !EVENT_TYPES.includes(ev.type)
    || !isNonNegInt(ev.atMs, Number.MAX_SAFE_INTEGER)) return fail('invalid_input', frozenState());
  // attempt seq: seq/attemptSeq 둘 다 오면 같아야 하고, 음이 아닌 정수.
  let evSeq = null;
  for (const key of ['seq', 'attemptSeq']) {
    if (key in ev) {
      if (!isNonNegInt(ev[key], Number.MAX_SAFE_INTEGER)) return fail('invalid_input', frozenState());
      if (evSeq !== null && evSeq !== ev[key]) return fail('invalid_input', frozenState());
      evSeq = ev[key];
    }
  }
  if (ev.type === 'media_error') {
    if (!FALLBACK_REASONS.includes(ev.reason)) return fail('invalid_input', frozenState());
  } else if ('reason' in ev) return fail('invalid_input', frozenState());

  // tick은 영수증 검사를 받지 않는다(#764): 60fps tick이 로그를 채워
  // 종료 tick까지 막는 stuck을 막고, 재전송 tick은 상태 전이의 멱등성과
  // time-regression으로 무해하게 처리된다.
  // 비-tick 중복/오래된 콜백 차단: ring(최근 128) + 같은 atMs 전체
  // eventId + seq 워터마크. ring에서 밀려난 최초 error라도 같은 atMs면
  // sameAtMsEventIds가, seq가 있으면 워터마크가 duplicate로 막는다.
  const lastEventSeq = s.lastEventSeq === undefined ? null : s.lastEventSeq;
  const sameAtMsEventIds = s.sameAtMsEventIds === undefined ? [] : s.sameAtMsEventIds;
  if (ev.type !== 'tick' && (s.processedEventIds.includes(ev.eventId)
    || sameAtMsEventIds.includes(ev.eventId)
    || (evSeq !== null && lastEventSeq !== null && evSeq <= lastEventSeq))) {
    return deepFreeze({ ok: true, duplicate: true, state: frozenState(), effects: [] });
  }
  // seq 없는 같은-atMs 이벤트가 상한을 넘으면 dedupe를 보장할 수 없어
  // seq 첨부를 요구하며 fail-closed로 거부한다(상태 무변경).
  if (ev.type !== 'tick' && evSeq === null && s.lastAtMs !== null
    && ev.atMs === s.lastAtMs && sameAtMsEventIds.length >= MAX_SAME_AT_EVENT_IDS) {
    return fail('event-seq-required', frozenState());
  }
  if (s.lastAtMs !== null && ev.atMs < s.lastAtMs) return fail('time-regression', frozenState());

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
  // 비-tick 전환 이벤트만 최근 128개 ring으로 기록한다. 상한 도달 시
  // 가장 오래된 영수증을 밀어내므로 error/recovered 반복으로도 완료가
  // 막히지 않는다. tick은 기록하지 않는다.
  next.processedEventIds = ev.type === 'tick'
    ? [...s.processedEventIds]
    : [...s.processedEventIds, ev.eventId].slice(-MAX_PROCESSED_EVENT_IDS);
  // seq 워터마크는 수락된 비-tick 이벤트의 seq로만 전진한다. tick seq와
  // 거부된 이벤트의 seq는 소비되지 않는다.
  next.lastEventSeq = (ev.type !== 'tick' && evSeq !== null) ? evSeq : lastEventSeq;
  // 같은 atMs dedupe 집합: 시각이 전진하면 비우고, 같은 시각의 seq 없는
  // 비-tick 이벤트는 전부 남긴다(seq 있는 이벤트는 워터마크가 보장).
  if (s.lastAtMs === null || ev.atMs > s.lastAtMs) {
    next.sameAtMsEventIds = ev.type !== 'tick' ? [ev.eventId] : [];
  } else if (ev.type !== 'tick' && sameAtMsEventIds.length < MAX_SAME_AT_EVENT_IDS) {
    next.sameAtMsEventIds = [...sameAtMsEventIds, ev.eventId];
  } else {
    // 상한 도달 후의 seq 이벤트는 워터마크가 dedupe를 보장하므로
    // sameAtMsEventIds에 더 쌓지 않는다.
    next.sameAtMsEventIds = [...sameAtMsEventIds];
  }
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
