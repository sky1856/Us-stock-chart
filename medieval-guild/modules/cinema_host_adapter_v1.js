// cinema_host_adapter_v1.js — 다크뮤즈 시네마 호스트 어댑터 v1.0.0
//
// 목적: 순수 로직 두 모듈(#764 컷신 FSM, #759 영상엔진 v4.4.1)을 실제
// 호스트 미디어 재생에 연결하는 얇은 실행 계층. 미디어 엘리먼트·타이머·
// 시계·잠금은 전부 주입받는다. 이 파일은 DOM 전역, 전역 타이머, 벽시계,
// 난수를 직접 쓰지 않으며, 본편 배선·실기기 재생을 주장하지 않는다
// (모든 결과 verified:false / applied:false).
//
// 계약 요약:
// - 의존성: 두 참조 모듈을 실제로 import하고 id/버전/함수/상수를 정확히
//   대조한다. 하나라도 다르면 어댑터 생성을 fail-closed로 거부한다.
// - 미디어 추상화: addEventListener/removeEventListener/play/pause와
//   currentTime/duration/paused/ended/error 읽기만 사용한다. 메서드와
//   속성은 접근 시점에 try/catch로 격리해 검증하고, getter가 throw하거나
//   값이 비유한/음수이면 fail-closed로 처리한다.
// - 이벤트: play/playing/timeupdate/waiting/stalled/ended/error를 미디어에
//   연결하고, visibility(주입 소스 또는 notifyVisibility), skip(), cancel()
//   을 같은 세션 상태기계로 연결한다.
// - 소유권: 어댑터당 활성 시도 1개, 미디어 객체당 소유자 1개(모듈 전역
//   WeakSet). attemptId는 어댑터 수명 내 재사용 금지, generation은 수락된
//   시도마다 단조 증가한다. 모든 리스너/타이머/Promise 콜백은
//   attemptId+generation을 캡처해 늦은 콜백을 차단한다.
// - 정지 watchdog: 주입 timers(setTimeout/clearTimeout)와 clock(now)만
//   사용한다. startupTimeoutMs 안에 playing/timeupdate 진전이 없거나,
//   재생 중 stallTimeoutMs 동안 진전이 없으면 load_timeout으로 FSM
//   fallback에 들어간다(errorPolicy='settle-error'면 즉시 오류 종료).
// - settle: 시도당 정확히 1회. 종료 시 리스너 제거, 타이머 정리, 미디어
//   일시정지(ended 제외), 잠금 역순 해제를 모두 시도한 뒤 resolve한다.
// - 잠금: input/combat/save 콜백 쌍을 input→combat→save 순서로 획득하고
//   역순으로 해제해 원래 상태로 복원한다. 획득 실패 시 부분 획득을
//   되돌리고 재생을 시작하지 않는다. 잠금 콜백은 동기 계약이다
//   (thenable 반환은 fail-closed).
// - 입력 객체(options/request)는 own data descriptor만 읽는다. getter는
//   호출하지 않고 거부하며, Proxy trap이 throw해도 공개 함수는 throw하지
//   않고 { ok:false, code }로 반환한다.

import {
  BLOCK_META as FSM_META,
  MAX_FADE_MS as FSM_MAX_FADE_MS,
  SUBTITLE_FONT_CONTRACT,
  createCutsceneState,
  applyCutsceneEvent,
  getPlaybackProjection,
} from './cutscene_playback_fsm_v1.js';
import {
  MODULE_ID as VIDEO_MODULE_ID,
  MODULE_VERSION as VIDEO_MODULE_VERSION,
  BLOCK_META as VIDEO_META,
  MAX_FADE_MS as VIDEO_MAX_FADE_MS,
  PLAYBACK_CONTRACT,
  QUEUE_ORDER,
  planCutsceneQueue,
  planHostElement,
  planEncodeLadder,
  validateDeliveryReceipt,
} from './dark_muse_video_engine_v1.js';

export const MODULE_ID = 'cinema_host_adapter_v1';
export const MODULE_VERSION = '1.0.0';

function deepFreeze(value) {
  try {
    if (value !== null && typeof value === 'object') {
      for (const key of Object.keys(value)) deepFreeze(value[key]);
      Object.freeze(value);
    }
  } catch { /* 내부 복사본 전용; 실패해도 값은 그대로 반환 */ }
  return value;
}

export const BLOCK_META = deepFreeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'host-adapter',
  deps: ['cutscene_playback_fsm_v1@1.1.0', 'dark_muse_video_engine_v1@4.4.1'],
  verification: { module: 'module-qa-only', integration: 'not-verified', device: 'not-verified' },
});

export const EXPECTED_DEPENDENCIES = deepFreeze({
  cutscene_playback_fsm_v1: { id: 'cutscene_playback_fsm_v1', version: '1.1.0', maxFadeMs: 3000 },
  dark_muse_video_engine_v1: { id: 'dark_muse_video_engine_v1', version: '4.4.1', maxFadeMs: 3000 },
});

export const MEDIA_EVENTS = deepFreeze(
  ['play', 'playing', 'timeupdate', 'waiting', 'stalled', 'ended', 'error'],
);
export const LOCK_KINDS = deepFreeze(['input', 'combat', 'save']);
export const SETTLE_OUTCOMES = deepFreeze(
  ['finished', 'skipped', 'cancelled', 'fallback-finished', 'error'],
);

const ATTEMPT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_:\-]{0,79}$/;
const TEMPLATE_ID_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;
const DEFAULT_WATCHDOG_INTERVAL_MS = 250;
const DEFAULT_STARTUP_TIMEOUT_MS = 8000;
const DEFAULT_STALL_TIMEOUT_MS = 6000;
const MAX_TIMEOUT_MS = 120000;

// 미디어 객체 소유권 레지스트리: 같은 미디어를 두 어댑터가 동시에 소유 금지.
const ownedMedia = new WeakSet();

// --- 입력 스냅샷: own data descriptor만, getter 미호출, Proxy fail-closed ---
// topLevelOnly=true이면 값(미디어/타이머 등 호스트 객체)은 참조 그대로 둔다.
function snapshotTop(input, allowedKeys, requiredKeys) {
  try {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) return null;
    const proto = Object.getPrototypeOf(input);
    if (proto !== Object.prototype && proto !== null) return null;
    const descriptors = Object.getOwnPropertyDescriptors(input);
    const keys = Reflect.ownKeys(descriptors);
    if (keys.length > allowedKeys.length) return null;
    const out = {};
    for (const key of keys) {
      if (typeof key !== 'string' || !allowedKeys.includes(key)) return null;
      const d = descriptors[key];
      if (!d || !('value' in d) || !d.enumerable) return null;
      out[key] = d.value;
    }
    for (const key of requiredKeys) if (!Object.hasOwn(out, key)) return null;
    return out;
  } catch {
    return null;
  }
}

// 순수 데이터(request 본문/자막)용 깊은 스냅샷. 호스트 객체는 넣지 않는다.
function snapshotPlain(value, depth = 0) {
  try {
    if (value === null || typeof value !== 'object') return { ok: true, value };
    if (depth > 8) return { ok: false };
    if (Array.isArray(value)) {
      const descriptors = Object.getOwnPropertyDescriptors(value);
      const lengthDesc = descriptors.length;
      if (!lengthDesc || !('value' in lengthDesc)
        || !Number.isInteger(lengthDesc.value) || lengthDesc.value < 0
        || lengthDesc.value > 1000) return { ok: false };
      if (Object.keys(descriptors).length !== lengthDesc.value + 1) return { ok: false };
      const out = [];
      for (let i = 0; i < lengthDesc.value; i += 1) {
        const desc = descriptors[String(i)];
        if (!desc || !('value' in desc) || !desc.enumerable) return { ok: false };
        const item = snapshotPlain(desc.value, depth + 1);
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
      const item = snapshotPlain(d.value, depth + 1);
      if (!item.ok) return { ok: false };
      out[key] = item.value;
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false };
  }
}

function fail(code, extra = {}) {
  return deepFreeze({ ok: false, code, verified: false, applied: false, ...extra });
}
function isBoundedInt(v, lo, hi) {
  return Number.isInteger(v) && v >= lo && v <= hi;
}

// 호스트 객체에서 함수 하나를 안전하게 캡처한다. getter throw/비함수는 null.
function captureFn(owner, key) {
  try {
    if (owner === null || (typeof owner !== 'object' && typeof owner !== 'function')) return null;
    const fn = owner[key];
    return typeof fn === 'function' ? fn : null;
  } catch {
    return null;
  }
}
function safeRead(owner, key) {
  try {
    return { ok: true, value: owner[key] };
  } catch {
    return { ok: false, value: undefined };
  }
}
function swallowThenable(value) {
  try {
    if (value !== null && (typeof value === 'object' || typeof value === 'function')
      && typeof value.then === 'function') value.then(() => {}, () => {});
  } catch { /* 무시 */ }
}
function isThenable(value) {
  try {
    return value !== null && (typeof value === 'object' || typeof value === 'function')
      && typeof value.then === 'function';
  } catch {
    return false;
  }
}

// --- 의존성 정확 계약 검증 ---
export function verifyDependencyContracts() {
  try {
    const checks = [];
    const check = (name, cond) => { checks.push({ name, ok: cond === true }); };

    check('fsm-id', FSM_META && FSM_META.id === EXPECTED_DEPENDENCIES.cutscene_playback_fsm_v1.id);
    check('fsm-version', FSM_META && FSM_META.version === EXPECTED_DEPENDENCIES.cutscene_playback_fsm_v1.version);
    check('fsm-max-fade', FSM_MAX_FADE_MS === EXPECTED_DEPENDENCIES.cutscene_playback_fsm_v1.maxFadeMs);
    check('fsm-functions', typeof createCutsceneState === 'function'
      && typeof applyCutsceneEvent === 'function'
      && typeof getPlaybackProjection === 'function');
    check('fsm-subtitle-font', SUBTITLE_FONT_CONTRACT
      && SUBTITLE_FONT_CONTRACT.fontFamily === 'Noto Serif KR'
      && SUBTITLE_FONT_CONTRACT.allowFallbackFontFamily === false);

    check('video-id', VIDEO_MODULE_ID === EXPECTED_DEPENDENCIES.dark_muse_video_engine_v1.id
      && VIDEO_META && VIDEO_META.id === VIDEO_MODULE_ID);
    check('video-version', VIDEO_MODULE_VERSION === EXPECTED_DEPENDENCIES.dark_muse_video_engine_v1.version
      && VIDEO_META && VIDEO_META.version === VIDEO_MODULE_VERSION);
    check('video-max-fade', VIDEO_MAX_FADE_MS === EXPECTED_DEPENDENCIES.dark_muse_video_engine_v1.maxFadeMs
      && FSM_MAX_FADE_MS === VIDEO_MAX_FADE_MS);
    check('video-functions', typeof planCutsceneQueue === 'function'
      && typeof planHostElement === 'function'
      && typeof planEncodeLadder === 'function'
      && typeof validateDeliveryReceipt === 'function');
    check('video-playback-contract', PLAYBACK_CONTRACT
      && PLAYBACK_CONTRACT.maxFadeMs === VIDEO_MAX_FADE_MS);

    // 동작 스모크: 큐 정본 순서, 호스트 계약, 래더, 영수증 거부 경로.
    const queue = planCutsceneQueue({ seenTemplateIds: [] });
    check('video-queue-order', queue.ok === true
      && Array.isArray(queue.queue) && queue.queue.length === QUEUE_ORDER.length
      && queue.queue.every((item, i) => item.templateId === QUEUE_ORDER[i].templateId
        && item.trigger === QUEUE_ORDER[i].trigger));
    const host = planHostElement({ templateId: 'father_flashback' });
    check('video-host-element', host.ok === true
      && host.attributes && host.attributes.playsInline === true
      && host.attributes.controls === false
      && host.subtitleStyle && host.subtitleStyle.fontFamily.includes('Noto Serif KR'));
    const ladder = planEncodeLadder({ templateId: 'father_flashback' });
    check('video-encode-ladder', ladder.ok === true
      && Array.isArray(ladder.tiers) && ladder.tiers.length === 3
      && ladder.defaultTier === 'mobile');
    const badReceipt = validateDeliveryReceipt({
      templateId: 'father_flashback', fileName: 'nope.mp4', checksum: 'x',
      frameSheet: true, aspect: '21:9', durationSec: 22, sizeBytes: 1,
    });
    check('video-receipt-rejects', badReceipt.ok === false
      && badReceipt.verified === false && badReceipt.applied === false);

    // FSM 스모크: 생성→재생→종료 전이가 계약대로인지.
    const created = createCutsceneState({
      cutsceneId: 'contract_smoke', durationMs: 1000, skippable: true, fadeInMs: 0, fadeOutMs: 0,
    });
    let fsmOk = created.ok === true;
    if (fsmOk) {
      const played = applyCutsceneEvent(created.state,
        { eventId: 'smoke-play', type: 'play', atMs: 0 });
      fsmOk = played.ok === true && played.state.status === 'playing';
      if (fsmOk) {
        const ticked = applyCutsceneEvent(played.state,
          { eventId: 'smoke-tick', type: 'tick', atMs: 1000 });
        fsmOk = ticked.ok === true && ticked.state.status === 'completed'
          && ticked.state.outcome === 'finished';
        const projection = getPlaybackProjection(ticked.state, 1000);
        fsmOk = fsmOk && projection.ok === true && projection.positionMs === 1000;
      }
    }
    check('fsm-smoke', fsmOk);

    const ok = checks.every((c) => c.ok);
    return deepFreeze({
      ok,
      code: ok ? 'dependency-contract-ok' : 'dependency-contract-mismatch',
      moduleId: MODULE_ID,
      version: MODULE_VERSION,
      dependencies: EXPECTED_DEPENDENCIES,
      checks,
      verified: false,
      applied: false,
      note: 'contract check only: host wiring and device playback are separate',
    });
  } catch {
    return fail('dependency-contract-mismatch');
  }
}

// 미디어 오류 객체/이벤트에서 FSM fallback 사유를 고른다. 알 수 없으면 media_error.
function mapMediaErrorReason(media) {
  const errRead = safeRead(media, 'error');
  const err = errRead.ok ? errRead.value : null;
  if (err !== null && typeof err === 'object') {
    const codeRead = safeRead(err, 'code');
    if (codeRead.ok) {
      if (codeRead.value === 3) return 'decode_error'; // MEDIA_ERR_DECODE
      if (codeRead.value === 4) return 'unsupported_format'; // MEDIA_ERR_SRC_NOT_SUPPORTED
      if (codeRead.value === 2) return 'load_timeout'; // MEDIA_ERR_NETWORK
    }
  }
  return 'media_error';
}
function mapPlayRejectionReason(error) {
  try {
    const name = error !== null && typeof error === 'object' ? error.name : null;
    if (name === 'NotSupportedError') return 'unsupported_format';
    if (name === 'AbortError') return 'media_error';
  } catch { /* 이름 읽기 실패는 기본 사유로 */ }
  return 'media_error';
}

const OPTION_KEYS = ['media', 'timers', 'clock', 'locks', 'visibilitySource', 'onEvent',
  'watchdogIntervalMs', 'startupTimeoutMs', 'stallTimeoutMs', 'errorPolicy'];
const REQUEST_KEYS = ['attemptId', 'cutsceneId', 'templateId', 'durationMs', 'skippable',
  'fadeInMs', 'fadeOutMs', 'subtitles', 'startupTimeoutMs', 'stallTimeoutMs'];

export function createCinemaHostAdapter(options) {
  try {
    const contract = verifyDependencyContracts();
    if (!contract.ok) return fail('dependency-contract-mismatch');

    const opts = snapshotTop(options, OPTION_KEYS, ['media', 'timers', 'clock']);
    if (!opts) return fail('invalid-options');

    const media = opts.media;
    if (media === null || (typeof media !== 'object' && typeof media !== 'function')) {
      return fail('invalid-media');
    }
    const mediaFns = {
      addEventListener: captureFn(media, 'addEventListener'),
      removeEventListener: captureFn(media, 'removeEventListener'),
      play: captureFn(media, 'play'),
      pause: captureFn(media, 'pause'),
    };
    if (!mediaFns.addEventListener || !mediaFns.removeEventListener
      || !mediaFns.play || !mediaFns.pause) return fail('invalid-media');
    // 속성 존재/형식은 시도 시작 시점에 다시 검증한다(값이 바뀌는 호스트 대비).
    for (const key of ['currentTime', 'duration', 'paused', 'ended', 'error']) {
      if (!safeRead(media, key).ok) return fail('invalid-media');
    }

    const timers = opts.timers;
    const setTimeoutFn = captureFn(timers, 'setTimeout');
    const clearTimeoutFn = captureFn(timers, 'clearTimeout');
    if (!setTimeoutFn || !clearTimeoutFn) return fail('invalid-timers');
    const nowFn = captureFn(opts.clock, 'now');
    if (!nowFn) return fail('invalid-clock');

    const watchdogIntervalMs = opts.watchdogIntervalMs === undefined
      ? DEFAULT_WATCHDOG_INTERVAL_MS : opts.watchdogIntervalMs;
    const startupTimeoutMs = opts.startupTimeoutMs === undefined
      ? DEFAULT_STARTUP_TIMEOUT_MS : opts.startupTimeoutMs;
    const stallTimeoutMs = opts.stallTimeoutMs === undefined
      ? DEFAULT_STALL_TIMEOUT_MS : opts.stallTimeoutMs;
    if (!isBoundedInt(watchdogIntervalMs, 16, 5000)
      || !isBoundedInt(startupTimeoutMs, 100, MAX_TIMEOUT_MS)
      || !isBoundedInt(stallTimeoutMs, 100, MAX_TIMEOUT_MS)) return fail('invalid-timeout');
    const errorPolicy = opts.errorPolicy === undefined ? 'fallback-timeline' : opts.errorPolicy;
    if (errorPolicy !== 'fallback-timeline' && errorPolicy !== 'settle-error') {
      return fail('invalid-error-policy');
    }
    const onEvent = opts.onEvent === undefined ? null : opts.onEvent;
    if (onEvent !== null && typeof onEvent !== 'function') return fail('invalid-on-event');

    // 잠금 콜백: 제공된 종류는 acquire/release 쌍이 모두 함수여야 한다.
    const lockPairs = {};
    if (opts.locks !== undefined) {
      const locksSnap = snapshotTop(opts.locks, [...LOCK_KINDS], []);
      if (!locksSnap) return fail('invalid-locks');
      for (const kind of LOCK_KINDS) {
        if (locksSnap[kind] === undefined) continue;
        const pair = snapshotTop(locksSnap[kind], ['acquire', 'release'], ['acquire', 'release']);
        if (!pair || typeof pair.acquire !== 'function' || typeof pair.release !== 'function') {
          return fail('invalid-locks');
        }
        lockPairs[kind] = pair;
      }
    }

    // visibility 소스(선택): add/removeEventListener + hidden 읽기.
    let visibility = null;
    if (opts.visibilitySource !== undefined && opts.visibilitySource !== null) {
      const source = opts.visibilitySource;
      const add = captureFn(source, 'addEventListener');
      const remove = captureFn(source, 'removeEventListener');
      if (!add || !remove || !safeRead(source, 'hidden').ok) return fail('invalid-visibility-source');
      visibility = { source, add, remove };
    }

    let disposed = false;
    let generation = 0;
    let active = null; // 현재 시도 세션
    const usedAttemptIds = new Set();
    let callbackErrorCount = 0;

    function readClock() {
      try {
        const value = nowFn.call(opts.clock);
        return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
      } catch {
        return null;
      }
    }

    function emit(session, type, detail = {}) {
      if (!onEvent) return;
      try {
        onEvent(deepFreeze({
          type,
          attemptId: session.attemptId,
          generation: session.generation,
          ...detail,
          verified: false,
          applied: false,
        }));
      } catch {
        callbackErrorCount += 1; // 호스트 콜백 오류가 settle을 막지 않는다
      }
    }

    // 세션 FSM 시각: 숨김 구간을 제외한 단조 시각. 역행은 clamp한다.
    function fsmNow(session, rawNow) {
      let effective = rawNow - session.hiddenAccumMs;
      if (session.hiddenSinceRawMs !== null) effective -= (rawNow - session.hiddenSinceRawMs);
      const atMs = Math.max(session.lastFsmAtMs, Math.round(effective));
      return atMs;
    }

    function applyFsm(session, type, atMs, reason) {
      if (session.settled) return { ok: false, code: 'not-active', effects: [] };
      session.eventSeq += 1;
      const event = {
        eventId: `${session.attemptId}:${session.generation}:${session.eventSeq}`,
        type,
        atMs,
        // FSM v1.1.0 attempt seq 워터마크: 오래된 콜백 재전송을 duplicate로 차단.
        seq: session.eventSeq,
        attemptSeq: session.eventSeq,
      };
      if (reason !== undefined) event.reason = reason;
      const result = applyCutsceneEvent(session.fsmState, event);
      if (result.ok) {
        session.fsmState = result.state;
        session.lastFsmAtMs = Math.max(session.lastFsmAtMs, atMs);
        for (const effect of result.effects) emit(session, 'fsm-effect', { effect });
      }
      return result;
    }

    function clearSessionTimers(session) {
      for (const key of ['watchdogTimer', 'fadeTimer']) {
        if (session[key] !== null) {
          try { clearTimeoutFn.call(timers, session[key]); } catch { /* 정리 실패 무시 */ }
          session[key] = null;
        }
      }
    }

    function releaseLocks(session) {
      const errors = [];
      for (const kind of [...session.locksHeld].reverse()) {
        try {
          const returned = lockPairs[kind].release(deepFreeze({
            kind, attemptId: session.attemptId, generation: session.generation,
          }));
          if (isThenable(returned)) { swallowThenable(returned); errors.push(`${kind}:async-release`); }
          else if (returned === false) errors.push(`${kind}:release-refused`);
        } catch {
          errors.push(`${kind}:release-threw`);
        }
      }
      session.locksHeld = [];
      return errors;
    }

    // settle 정확히 1회: 정리(리스너/타이머/일시정지/잠금) 후 resolve.
    function settle(session, outcome, detail = {}) {
      if (session.settled) return false;
      session.settled = true;
      session.outcome = outcome;
      clearSessionTimers(session);
      for (const [type, handler] of session.listeners) {
        try { mediaFns.removeEventListener.call(media, type, handler); } catch { /* 계속 정리 */ }
      }
      session.listeners = [];
      if (session.visibilityHandler) {
        try {
          visibility.remove.call(visibility.source, 'visibilitychange', session.visibilityHandler);
        } catch { /* 계속 정리 */ }
        session.visibilityHandler = null;
      }
      if (outcome !== 'finished' && outcome !== 'fallback-finished') {
        try { mediaFns.pause.call(media); } catch { /* 일시정지 실패가 settle을 막지 않음 */ }
      }
      const lockReleaseErrors = releaseLocks(session);
      if (active === session) active = null;
      ownedMedia.delete(media);
      const projection = getPlaybackProjection(session.fsmState, session.lastFsmAtMs);
      const result = deepFreeze({
        ok: outcome !== 'error',
        outcome,
        attemptId: session.attemptId,
        generation: session.generation,
        cutsceneId: session.cutsceneId,
        templateId: session.templateId,
        fsmStatus: session.fsmState.status,
        fsmOutcome: session.fsmState.outcome,
        positionMs: projection.ok ? projection.positionMs : null,
        fallbackReason: session.fallbackReason,
        stallCount: session.stallCount,
        hiddenCount: session.hiddenCount,
        lockReleaseErrors,
        callbackErrorCount,
        verified: false,
        applied: false,
        ...detail,
      });
      emit(session, 'settled', { outcome });
      session.resolve(result);
      return true;
    }

    function isCurrent(session) {
      return !session.settled && active === session
        && session.generation === generation;
    }

    // fade_out 단계를 주입 타이머로 기다린 뒤 settle한다.
    function scheduleFadeSettle(session, outcome) {
      if (session.settled) return;
      const rawNow = readClock();
      if (rawNow === null) { settle(session, 'error', { code: 'clock-failed' }); return; }
      const atMs = fsmNow(session, rawNow);
      const phaseEnds = session.fsmState.phaseEndsAtMs;
      // 미디어 타임라인이 벽시계보다 앞서 끝난 경우(ended 조기 도착)에도
      // fade 대기는 설정된 fade 길이를 넘지 않는다.
      const waitMs = phaseEnds === null ? 0
        : Math.min(session.fadeOutMs, Math.max(0, phaseEnds - atMs));
      if (waitMs === 0) {
        if (session.fsmState.status === 'fading_out') applyFsm(session, 'tick', atMs);
        settle(session, outcome);
        return;
      }
      clearSessionTimers(session);
      session.fadeTimer = setTimeoutFn.call(timers, () => {
        session.fadeTimer = null;
        if (!isCurrent(session)) return; // 늦은 타이머 차단
        const now = readClock();
        if (now === null) { settle(session, 'error', { code: 'clock-failed' }); return; }
        // fade 대기가 끝났으므로 FSM을 phase 종료 시각까지 닫는다.
        const phaseEnds = session.fsmState.phaseEndsAtMs;
        const tickAt = phaseEnds === null
          ? fsmNow(session, now) : Math.max(fsmNow(session, now), phaseEnds);
        applyFsm(session, 'tick', tickAt);
        settle(session, outcome);
      }, waitMs);
    }

    function enterFallback(session, reason, code) {
      if (session.settled || session.fsmState.status === 'fallback') return;
      if (errorPolicy === 'settle-error') {
        session.fallbackReason = reason;
        settle(session, 'error', { code, reason });
        return;
      }
      const rawNow = readClock();
      if (rawNow === null) { settle(session, 'error', { code: 'clock-failed' }); return; }
      const atMs = fsmNow(session, rawNow);
      const result = applyFsm(session, 'media_error', atMs, reason);
      if (result.ok && session.fsmState.status === 'fallback') {
        session.fallbackReason = reason;
        session.fallbackEntered = true;
        session.fallbackActive = true;
        emit(session, 'fallback', { reason, code });
        try { mediaFns.pause.call(media); } catch { /* 정지 화면 유지 */ }
      } else if (session.fsmState.status === 'completed'
        || session.fsmState.status === 'fading_out') {
        scheduleFadeSettle(session, session.fallbackActive ? 'fallback-finished' : 'finished');
      } else {
        settle(session, 'error', { code, reason });
      }
    }

    function readMediaPositionMs(session) {
      const current = safeRead(media, 'currentTime');
      if (!current.ok || typeof current.value !== 'number'
        || !Number.isFinite(current.value) || current.value < 0) return null;
      const duration = safeRead(media, 'duration');
      if (!duration.ok) return null;
      // duration은 NaN(메타데이터 전)/Infinity(라이브)일 수 있다. 유한 양수면
      // 요청 durationMs와 ±0.75초 넘게 어긋날 때 계약 위반으로 본다.
      // 승인 마스터(20.02/13.5초)와 템플릿 유효길이(22/16초)의 차이는
      // 1.98/2.5초라 이 허용폭으로는 통과하지 못한다.
      if (typeof duration.value === 'number' && Number.isFinite(duration.value)
        && duration.value > 0
        && Math.abs(duration.value * 1000 - session.durationMs) > 750) {
        return 'duration-mismatch';
      }
      return Math.min(session.durationMs, Math.round(current.value * 1000));
    }

    function noteProgress(session, rawNow) {
      session.lastProgressRawMs = rawNow;
      session.startedPlaying = true;
      session.stalled = false;
    }

    function watchdogTick(session) {
      if (!isCurrent(session)) return;
      const rawNow = readClock();
      if (rawNow === null) { settle(session, 'error', { code: 'clock-failed' }); return; }
      const atMs = fsmNow(session, rawNow);
      const status = session.fsmState.status;

      if (status === 'fading_out') { scheduleFadeSettle(session,
        session.fallbackActive && session.fsmState.outcome === 'finished'
          ? 'fallback-finished' : session.fsmState.outcome); return; }
      if (status === 'completed') {
        settle(session, session.fallbackActive && session.fsmState.outcome === 'finished'
          ? 'fallback-finished' : session.fsmState.outcome);
        return;
      }

      // fade_in/fallback은 벽시계 타임라인이 정본이라 watchdog tick으로
      // 진행한다. playing 중에는 미디어 위치(timeupdate/ended)가 정본이며,
      // 벽시계만으로 finished를 만들지 않는다(정지 시 아래 stall 판정).
      if (status === 'fading_in' || status === 'fallback') {
        const ticked = applyFsm(session, 'tick', atMs);
        if (ticked.ok && (session.fsmState.status === 'fading_out'
          || session.fsmState.status === 'completed')) {
          scheduleFadeSettle(session,
            session.fallbackActive && session.fsmState.outcome === 'finished'
              ? 'fallback-finished' : session.fsmState.outcome);
          return;
        }
      }

      // 정지 감지: 숨김 중에는 미디어를 멈춰 둔 상태라 watchdog를 쉰다.
      if (session.hiddenSinceRawMs === null && session.fsmState.status !== 'fallback') {
        const limit = session.startedPlaying ? session.stallTimeoutMs : session.startupTimeoutMs;
        if (rawNow - session.lastProgressRawMs >= limit) {
          session.stallCount += 1;
          emit(session, 'watchdog-stall', { limitMs: limit });
          enterFallback(session, 'load_timeout', 'watchdog-stall');
          if (session.settled) return;
        }
      }
      session.watchdogTimer = setTimeoutFn.call(timers, () => {
        session.watchdogTimer = null;
        watchdogTick(session);
      }, watchdogIntervalMs);
    }

    function handleMediaEvent(session, type) {
      if (!isCurrent(session)) return; // 늦은 콜백 차단
      const rawNow = readClock();
      if (rawNow === null) { settle(session, 'error', { code: 'clock-failed' }); return; }
      emit(session, `media-${type}`, {});
      if (!isCurrent(session)) return; // onEvent 재진입 cancel/skip 차단

      if (type === 'error') {
        enterFallback(session, mapMediaErrorReason(media), 'media-error');
        return;
      }
      if (type === 'ended') {
        const endedRead = safeRead(media, 'ended');
        if (!endedRead.ok) { enterFallback(session, 'media_error', 'media-read-failed'); return; }
        // 자연 종료: 미디어 위치를 끝으로 확정해 FSM을 닫는다.
        const endAtMs = session.startedFsmAtMs + session.fadeInMs + session.durationMs;
        const atMs = Math.max(session.lastFsmAtMs, endAtMs);
        applyFsm(session, 'tick', atMs);
        if (session.fsmState.status === 'fading_out'
          || session.fsmState.status === 'completed') {
          scheduleFadeSettle(session, session.fallbackActive ? 'fallback-finished' : 'finished');
        } else {
          settle(session, 'error', { code: 'ended-before-fsm-complete' });
        }
        return;
      }
      if (type === 'waiting' || type === 'stalled') {
        session.stalled = true;
        session.stallCount += 1;
        // 즉시 오류로 만들지 않는다: watchdog가 stallTimeoutMs를 재고 판정.
        return;
      }
      if (type === 'play') {
        session.playEventSeen = true;
        return;
      }
      if (type === 'playing') {
        noteProgress(session, rawNow);
        if (session.fsmState.status === 'fallback') {
          const recovered = applyFsm(session, 'media_recovered', fsmNow(session, rawNow));
          if (recovered.ok) {
            session.fallbackReason = null;
            session.fallbackActive = false;
            emit(session, 'recovered', {});
          }
        }
        return;
      }
      if (type === 'timeupdate') {
        const positionMs = readMediaPositionMs(session);
        if (positionMs === null) {
          enterFallback(session, 'media_error', 'media-read-failed');
          return;
        }
        if (positionMs === 'duration-mismatch') {
          enterFallback(session, 'unsupported_format', 'duration-mismatch');
          return;
        }
        if (positionMs > session.lastPositionMs) noteProgress(session, rawNow);
        session.lastPositionMs = Math.max(session.lastPositionMs, positionMs);
        // FSM 시각은 미디어 위치 기준으로 전진시킨다(벽시계와 이중 진행 금지).
        const mediaAtMs = session.startedFsmAtMs + session.fadeInMs + positionMs;
        const atMs = Math.max(session.lastFsmAtMs, mediaAtMs);
        // 단, fallback 중에는 벽시계 타임라인이 정본이라 tick을 건너뛴다.
        if (session.fsmState.status !== 'fallback') {
          applyFsm(session, 'tick', atMs);
          if (session.fsmState.status === 'fading_out'
            || session.fsmState.status === 'completed') {
            scheduleFadeSettle(session,
              session.fallbackActive && session.fsmState.outcome === 'finished'
                ? 'fallback-finished' : session.fsmState.outcome);
          }
        }
      }
    }

    function handleVisibility(session, hidden) {
      if (!isCurrent(session)) return { ok: false, code: 'not-active' };
      if (typeof hidden !== 'boolean') return fail('invalid-visibility');
      const rawNow = readClock();
      if (rawNow === null) { settle(session, 'error', { code: 'clock-failed' }); return fail('clock-failed'); }
      if (hidden && session.hiddenSinceRawMs === null) {
        session.hiddenSinceRawMs = rawNow;
        session.hiddenCount += 1;
        session.wasPlayingBeforeHidden = session.startedPlaying
          && session.fsmState.status !== 'fallback';
        try { mediaFns.pause.call(media); } catch { /* 숨김 일시정지 실패 무시 */ }
        emit(session, 'hidden', {});
      } else if (!hidden && session.hiddenSinceRawMs !== null) {
        session.hiddenAccumMs += rawNow - session.hiddenSinceRawMs;
        session.hiddenSinceRawMs = null;
        session.lastProgressRawMs = rawNow; // 복귀 직후 watchdog 오판 방지
        emit(session, 'visible', {});
        if (session.wasPlayingBeforeHidden && !session.settled) {
          session.wasPlayingBeforeHidden = false;
          callPlay(session);
        }
      }
      return deepFreeze({ ok: true, hidden, verified: false, applied: false });
    }

    function callPlay(session) {
      let returned;
      try {
        returned = mediaFns.play.call(media);
      } catch {
        enterFallback(session, 'media_error', 'play-threw');
        return;
      }
      if (returned === undefined || returned === null) return; // 구형 호스트 허용
      if (!isThenable(returned)) {
        enterFallback(session, 'media_error', 'play-invalid-return');
        return;
      }
      // 핸들러를 즉시 붙여 unhandled rejection을 막고, 늦은 완료는 차단한다.
      try {
        returned.then(
          () => { if (isCurrent(session)) emit(session, 'play-promise-resolved', {}); },
          (error) => {
            if (!isCurrent(session)) return; // skip/cancel 뒤 늦은 거부 무시
            // 이미 playing/timeupdate로 진전이 있으면 거부로 되돌리지 않는다.
            if (session.startedPlaying) return;
            enterFallback(session, mapPlayRejectionReason(error), 'play-rejected');
          },
        );
      } catch {
        enterFallback(session, 'media_error', 'play-then-threw');
      }
    }

    function start(request) {
      try {
        if (disposed) return fail('disposed');
        if (active) {
          return fail('busy', { activeAttemptId: active.attemptId, generation: active.generation });
        }
        const snap = snapshotPlain(request);
        if (!snap.ok) return fail('invalid-request');
        const req = snap.value;
        if (req === null || typeof req !== 'object' || Array.isArray(req)) return fail('invalid-request');
        const keys = Object.keys(req);
        if (keys.some((k) => !REQUEST_KEYS.includes(k))) return fail('invalid-request');
        if (typeof req.attemptId !== 'string' || !ATTEMPT_ID_PATTERN.test(req.attemptId)
          || req.attemptId === '__proto__') return fail('invalid-attempt-id');
        if (usedAttemptIds.has(req.attemptId)) return fail('duplicate-attempt-id');
        if (!Number.isInteger(req.durationMs) || req.durationMs < 1 || req.durationMs > 600000) {
          return fail('invalid-duration');
        }
        const skippable = req.skippable === undefined ? true : req.skippable;
        if (typeof skippable !== 'boolean') return fail('invalid-skippable');
        const reqStartup = req.startupTimeoutMs === undefined ? startupTimeoutMs : req.startupTimeoutMs;
        const reqStall = req.stallTimeoutMs === undefined ? stallTimeoutMs : req.stallTimeoutMs;
        if (!isBoundedInt(reqStartup, 100, MAX_TIMEOUT_MS)
          || !isBoundedInt(reqStall, 100, MAX_TIMEOUT_MS)) return fail('invalid-timeout');

        // templateId가 있으면 영상엔진 계약(큐/호스트/fade)으로 대조한다.
        let templateId = null;
        let fadeOutMs = req.fadeOutMs;
        if (req.templateId !== undefined) {
          if (typeof req.templateId !== 'string' || !TEMPLATE_ID_PATTERN.test(req.templateId)) {
            return fail('invalid-template');
          }
          const queue = planCutsceneQueue({ seenTemplateIds: [] });
          const hostPlan = planHostElement({ templateId: req.templateId });
          if (!queue.ok || !hostPlan.ok
            || !queue.queue.some((item) => item.templateId === req.templateId)) {
            return fail('unknown-template');
          }
          templateId = req.templateId;
          if (fadeOutMs === undefined) {
            fadeOutMs = PLAYBACK_CONTRACT.fadeMsByTemplate[templateId];
          }
        }
        const cutsceneId = req.cutsceneId === undefined
          ? (templateId || 'cinema_cutscene') : req.cutsceneId;
        if (typeof cutsceneId !== 'string' || !TEMPLATE_ID_PATTERN.test(cutsceneId)) {
          return fail('invalid-cutscene-id');
        }

        const created = createCutsceneState({
          cutsceneId,
          durationMs: req.durationMs,
          skippable,
          ...(req.fadeInMs === undefined ? {} : { fadeInMs: req.fadeInMs }),
          ...(fadeOutMs === undefined ? {} : { fadeOutMs }),
          ...(req.subtitles === undefined ? {} : { subtitles: req.subtitles }),
        });
        if (!created.ok) return fail('invalid-cutscene-config', { fsmCode: created.code });

        const rawNow = readClock();
        if (rawNow === null) return fail('clock-failed');
        if (ownedMedia.has(media)) return fail('busy-media');

        generation += 1;
        usedAttemptIds.add(req.attemptId);
        const session = {
          attemptId: req.attemptId,
          generation,
          cutsceneId,
          templateId,
          durationMs: req.durationMs,
          fadeInMs: created.state.config.fadeInMs,
          fadeOutMs: created.state.config.fadeOutMs,
          skippable,
          startupTimeoutMs: reqStartup,
          stallTimeoutMs: reqStall,
          fsmState: created.state,
          eventSeq: 0,
          startedFsmAtMs: Math.round(rawNow),
          lastFsmAtMs: Math.round(rawNow),
          lastProgressRawMs: rawNow,
          lastPositionMs: 0,
          startedPlaying: false,
          playEventSeen: false,
          stalled: false,
          stallCount: 0,
          hiddenCount: 0,
          hiddenSinceRawMs: null,
          hiddenAccumMs: 0,
          wasPlayingBeforeHidden: false,
          fallbackEntered: false,
          fallbackActive: false,
          fallbackReason: null,
          locksHeld: [],
          listeners: [],
          visibilityHandler: null,
          watchdogTimer: null,
          fadeTimer: null,
          settled: false,
          outcome: null,
          resolve: null,
        };
        const promise = new Promise((resolve) => { session.resolve = resolve; });
        active = session;
        ownedMedia.add(media);

        // 잠금 획득: 실패하면 부분 획득을 되돌리고 재생 없이 종료한다.
        for (const kind of LOCK_KINDS) {
          if (!lockPairs[kind]) continue;
          let acquired;
          try {
            acquired = lockPairs[kind].acquire(deepFreeze({
              kind, attemptId: session.attemptId, generation: session.generation,
              cutsceneId, templateId,
            }));
          } catch {
            settle(session, 'error', { code: `lock-acquire-threw:${kind}` });
            return deepFreeze({
              ok: true, attemptId: session.attemptId, generation: session.generation, promise,
            });
          }
          if (isThenable(acquired)) swallowThenable(acquired);
          if (isThenable(acquired) || acquired === false) {
            settle(session, 'error', {
              code: isThenable(acquired) ? `lock-acquire-async:${kind}` : `lock-acquire-refused:${kind}`,
            });
            return deepFreeze({
              ok: true, attemptId: session.attemptId, generation: session.generation, promise,
            });
          }
          session.locksHeld.push(kind);
        }

        // 리스너 연결: 하나라도 실패하면 전부 정리하고 오류 settle.
        try {
          for (const type of MEDIA_EVENTS) {
            const handler = () => handleMediaEvent(session, type);
            mediaFns.addEventListener.call(media, type, handler);
            session.listeners.push([type, handler]);
          }
          if (visibility) {
            const handler = () => {
              const hiddenRead = safeRead(visibility.source, 'hidden');
              if (!hiddenRead.ok || typeof hiddenRead.value !== 'boolean') {
                if (isCurrent(session)) enterFallback(session, 'media_error', 'visibility-read-failed');
                return;
              }
              handleVisibility(session, hiddenRead.value);
            };
            visibility.add.call(visibility.source, 'visibilitychange', handler);
            session.visibilityHandler = handler;
          }
        } catch {
          settle(session, 'error', { code: 'listener-attach-failed' });
          return deepFreeze({
            ok: true, attemptId: session.attemptId, generation: session.generation, promise,
          });
        }

        const played = applyFsm(session, 'play', session.startedFsmAtMs);
        if (!played.ok) {
          settle(session, 'error', { code: 'fsm-play-failed' });
          return deepFreeze({
            ok: true, attemptId: session.attemptId, generation: session.generation, promise,
          });
        }
        emit(session, 'started', { cutsceneId, templateId });
        if (session.settled) {
          return deepFreeze({
            ok: true, attemptId: session.attemptId, generation: session.generation, promise,
          });
        }
        session.watchdogTimer = setTimeoutFn.call(timers, () => {
          session.watchdogTimer = null;
          watchdogTick(session);
        }, watchdogIntervalMs);
        callPlay(session);

        return deepFreeze({
          ok: true,
          attemptId: session.attemptId,
          generation: session.generation,
          promise,
          verified: false,
          applied: false,
        });
      } catch {
        return fail('invalid-request');
      }
    }

    function skip() {
      try {
        const session = active;
        if (!session) return fail('not-active');
        if (!session.skippable) return fail('skip-not-allowed');
        const rawNow = readClock();
        if (rawNow === null) { settle(session, 'error', { code: 'clock-failed' }); return fail('clock-failed'); }
        const result = applyFsm(session, 'skip', fsmNow(session, rawNow));
        if (!result.ok) return fail(result.code || 'skip-rejected');
        try { mediaFns.pause.call(media); } catch { /* skip 진행 계속 */ }
        emit(session, 'skip-requested', {});
        if (session.fsmState.status === 'completed') settle(session, 'skipped');
        else scheduleFadeSettle(session, 'skipped');
        return deepFreeze({ ok: true, attemptId: session.attemptId, verified: false, applied: false });
      } catch {
        return fail('skip-failed');
      }
    }

    function cancel(reason = 'cancelled-by-host') {
      try {
        const session = active;
        if (!session) return fail('not-active');
        if (typeof reason !== 'string' || reason.length === 0 || reason.length > 80) {
          return fail('invalid-cancel-reason');
        }
        // cancel은 FSM 전이가 아니다: 완료로 위조하지 않고 별도 outcome으로 닫는다.
        settle(session, 'cancelled', { code: reason });
        return deepFreeze({ ok: true, attemptId: session.attemptId, verified: false, applied: false });
      } catch {
        return fail('cancel-failed');
      }
    }

    function notifyVisibility(hidden) {
      const session = active;
      if (!session) return fail('not-active');
      return handleVisibility(session, hidden);
    }

    function getSnapshot() {
      try {
        const session = active;
        if (!session) {
          return deepFreeze({
            ok: true, active: false, disposed, generation,
            verified: false, applied: false,
          });
        }
        const rawNow = readClock();
        const atMs = rawNow === null ? session.lastFsmAtMs : fsmNow(session, rawNow);
        const projection = getPlaybackProjection(session.fsmState, atMs);
        return deepFreeze({
          ok: true,
          active: true,
          disposed,
          attemptId: session.attemptId,
          generation: session.generation,
          cutsceneId: session.cutsceneId,
          templateId: session.templateId,
          fsmStatus: session.fsmState.status,
          positionMs: projection.ok ? projection.positionMs : null,
          activeSubtitle: projection.ok ? projection.activeSubtitle : null,
          subtitleFont: projection.ok ? projection.subtitleFont : null,
          stalled: session.stalled,
          hidden: session.hiddenSinceRawMs !== null,
          fallbackReason: session.fallbackReason,
          locksHeld: [...session.locksHeld],
          verified: false,
          applied: false,
        });
      } catch {
        return fail('snapshot-failed');
      }
    }

    function dispose() {
      try {
        if (disposed) return deepFreeze({ ok: true, alreadyDisposed: true, verified: false, applied: false });
        disposed = true;
        if (active) settle(active, 'cancelled', { code: 'adapter-disposed' });
        return deepFreeze({ ok: true, verified: false, applied: false });
      } catch {
        return fail('dispose-failed');
      }
    }

    const adapter = deepFreeze({
      moduleId: MODULE_ID,
      version: MODULE_VERSION,
      start,
      skip,
      cancel,
      notifyVisibility,
      getSnapshot,
      dispose,
    });
    return deepFreeze({ ok: true, adapter, verified: false, applied: false });
  } catch {
    return fail('invalid-options');
  }
}
