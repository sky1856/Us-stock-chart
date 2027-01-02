// cinema_integration_qa_v1.js — 다크뮤즈 시네마 통합 QA 하니스 v1.2.0
//
// 목적: 실제 어댑터(cinema_host_adapter_v1 / cinema_asset_runtime_v1)를
// 동적 import로 불러 실제 API 그대로 계약 시나리오를 가상 시간으로 검증한다.
// 어댑터가 아직 없으면(병렬 작성 중) 이 파일에 내장된 계약 기준 mock으로
// 단독 실행되며, 그 경우 리포트 mode='mock-contract'이고 실제 어댑터는
// unverified에 남는다. mock 통과를 실제 통합 검증으로 주장하지 않는다
// (verified:false, applied:false 고정).
//
// 실제 어댑터 API (v1.1.0, #759 영상엔진 v4.7.0 exact, 이 하니스가 맞춘 기준):
//   host:  createCinemaHostAdapter({ media, timers, clock, onEvent,
//            watchdogIntervalMs, startupTimeoutMs, stallTimeoutMs })
//          -> { ok:true, adapter } | { ok:false, code }
//          adapter = { start({attemptId,cutsceneId,durationMs,skippable,
//                        fadeInMs,fadeOutMs,subtitles}) -> {ok,promise},
//                      skip(), cancel(), notifyVisibility(hidden),
//                      getSnapshot() -> {active,fsmStatus,positionMs,
//                        activeSubtitle,fallbackReason,hidden,...},
//                      dispose() }
//          tick/dispatch/serialize/restore는 없다. 진행은 호스트가
//          미디어 currentTime + timeupdate/ended/error/playing 이벤트와
//          주입 timers/clock으로 구동하고, 재진입은 호스트 저장 기록을
//          media seek로 반영해 새 attempt를 시작하는 방식으로 검증한다.
//          규칙: 활성 시도 중 재호출은 busy 거부, attemptId 재사용 거부,
//          숨김 구간은 타임라인에서 제외, media error는 fallback(자막
//          타임라인 유지) 후 playing으로 복귀, 정지 stallTimeoutMs면
//          watchdog 1회 후 fallback, settle은 시도당 1회.
//   asset: createCinemaAssetRuntime({ manifest, loader, canPlayType })
//          -> { ok:true, runtime } | { ok:false, code }
//          runtime = { preload({assetId,fallbackAssetIds}|{selection})
//                        -> {ok,preloadId,promise,abort},
//                      abort(preloadId), setManifest(m), getSnapshot(),
//                      dispose() }
//          load는 없다. 선택은 selectCinemaAsset, 매니페스트는
//          validateCinemaManifest 계약(승인 마스터/21:9 tier 치수)을 따른다.
//          규칙: 완료된 자산 재-preload는 cache-hit(loader 재호출 없음),
//          미지 assetId는 fail-closed, abort 뒤 늦은 완료는 캐시에 안 남음.
//
// 계약 mock(레거시) API는 어댑터 부재 시에만 쓰는 참조 구현이다:
//   play/tick/skip/handleVisibility/dispatch/getState/serialize/restore,
//   asset load/getState/dispose. 드라이버가 두 API를 같은 시나리오로 정규화한다.
//
// 제약: DOM 전역 없음, 난수 없음, 실제 시계 읽기 없음(가상 시간 주입),
// 결정적. 독립 대시보드 없음 — 결과는 리포트 객체 반환만 한다.
// GPU 렌더, iPhone 실기기, 본편 배선, 실제 영상 디코딩은 이 하니스로
// 검증되지 않는다(unverified 고정).

export const MODULE_ID = 'cinema_integration_qa_v1';
export const MODULE_VERSION = '1.2.0';

function deepFreeze(value) {
  try {
    if (value !== null && typeof value === 'object') {
      for (const key of Object.keys(value)) deepFreeze(value[key]);
      Object.freeze(value);
    }
  } catch { /* 값 그대로 반환 */ }
  return value;
}

export const BLOCK_META = deepFreeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'qa-harness',
  deterministic: true,
  imports: ['./cinema_host_adapter_v1.js', './cinema_asset_runtime_v1.js'],
  verification: { module: 'module-qa-only', integration: 'not-verified', device: 'not-verified' },
  hostApi: 'start/skip/cancel/notifyVisibility/getSnapshot/dispose',
  assetApi: 'preload/abort/setManifest/getSnapshot/dispose',
});

export const QA_BUDGETS = deepFreeze({
  targetFps: 60,
  frameBudgetMs: 16.667,
  watchdogMs: 60000,
  maxEventLog: 128,
  maxSubtitleCues: 200,
  maxSerializedBytes: 4096,
  maxOpsPerFrame: 64,
  aspect: '21:9',
  aspectRatio: 21 / 9,
  aspectTolerance: 0.001,
});

export const QA_CUTSCENE = deepFreeze({
  cutsceneId: 'qa_cinema_21x9',
  durationMs: 12000,
  aspect: '21:9',
  width: 2520,
  height: 1080,
  subtitles: [
    { cueId: 'cue_open', startMs: 0, endMs: 4000, textKo: '등불이 켜진다.' },
    { cueId: 'cue_mid', startMs: 4000, endMs: 8000, textKo: '용사여, 등불을 밝혀라.' },
    { cueId: 'cue_end', startMs: 8000, endMs: 12000, textKo: '길이 열린다.' },
  ],
});


// 실제 자산 런타임용 매니페스트 픽스처. 승인 마스터 길이(father 20.02초,
// goddess 13.5초)와 인코딩 래더 tier 치수/파일명을 그대로 따른다.
// 해시/바이트는 구조 검증용 결정적 값이며 실제 파일 증빙이 아니다.
export const QA_MANIFEST = deepFreeze({
  manifestVersion: '1.0.0',
  assets: [
    { assetId: 'father_flashback_mobile_h264', templateId: 'father_flashback',
      tier: 'mobile', codec: 'h264', container: 'mp4',
      path: 'assets/cinema/muse-father-flashback-mobile-21x9.mp4',
      bytes: 5000000, sha256: 'a'.repeat(64), durationSec: 20.02,
      width: 1280, height: 548, aspect: '21:9' },
    { assetId: 'father_flashback_mobile_vp9', templateId: 'father_flashback',
      tier: 'mobile', codec: 'vp9', container: 'webm',
      path: 'assets/cinema/muse-father-flashback-mobile-21x9.webm',
      bytes: 4500000, sha256: 'b'.repeat(64), durationSec: 20.02,
      width: 1280, height: 548, aspect: '21:9' },
    { assetId: 'father_flashback_standard_h264', templateId: 'father_flashback',
      tier: 'standard', codec: 'h264', container: 'mp4',
      path: 'assets/cinema/muse-father-flashback-standard-21x9.mp4',
      bytes: 9000000, sha256: 'c'.repeat(64), durationSec: 20.02,
      width: 1680, height: 720, aspect: '21:9' },
    { assetId: 'goddess_descent_mobile_h264', templateId: 'goddess_descent',
      tier: 'mobile', codec: 'h264', container: 'mp4',
      path: 'assets/cinema/muse-goddess-descent-mobile-21x9.mp4',
      bytes: 4000000, sha256: 'd'.repeat(64), durationSec: 13.5,
      width: 1280, height: 548, aspect: '21:9',
      subtitles: [{ cueId: 'goddess_line', startMs: 8500, endMs: 11500,
        textKo: '용사여, 등불을 밝혀라', fontFamily: 'Noto Serif KR' }] },
  ],
});

const HOST_FACTORIES = ['createCinemaHostAdapter', 'createHostAdapter', 'createCinemaAdapter', 'createAdapter', 'createCinemaHost', 'default'];
const ASSET_FACTORIES = ['createCinemaAssetRuntime', 'createAssetRuntime', 'createCinemaAsset', 'createRuntime', 'createAdapter', 'default'];
const TERMINAL = new Set(['completed', 'skipped']);

// ---------------------------------------------------------------- utilities
function isPlainObject(v) {
  try {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
    const proto = Object.getPrototypeOf(v);
    return proto === Object.prototype || proto === null;
  } catch { return false; }
}
function finite(v) { return typeof v === 'number' && Number.isFinite(v); }
function pickFn(obj, names) {
  if (!obj || (typeof obj !== 'object' && typeof obj !== 'function')) return null;
  for (const name of names) {
    try { if (typeof obj[name] === 'function') return { name, fn: obj[name].bind(obj) }; } catch { /* 계속 */ }
  }
  return null;
}
function byteLength(str) {
  // UTF-8 바이트 수의 결정적 근사(인코더 전역에 의존하지 않음)
  let n = 0;
  for (let i = 0; i < str.length; i += 1) {
    const c = str.codePointAt(i);
    if (c > 0xffff) i += 1;
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return n;
}

// ------------------------------------------------------- 가상 clock / mock
export function createVirtualClock(startMs = 0) {
  let nowMs = Number.isInteger(startMs) && startMs >= 0 ? startMs : 0;
  return Object.freeze({
    now: () => nowMs,
    advance: (dtMs) => { if (finite(dtMs) && dtMs > 0) nowMs += dtMs; return nowMs; },
    set: (ms) => { if (finite(ms) && ms >= nowMs) nowMs = ms; return nowMs; },
  });
}

// 미디어 흉내: 실제 어댑터 계약(addEventListener/currentTime/duration/
// paused/ended/error/play/pause)과 레거시 mock 계약(positionMs/seek/
// advance/setStalled/injectError)을 함께 만족한다. 실제 디코딩 없음.
export function createMockMedia(options = {}) {
  const durationMs = isPlainObject(options) && finite(options.durationMs) ? options.durationMs : QA_CUTSCENE.durationMs;
  const listeners = new Map();
  const media = {
    kind: 'mock-media',
    durationMs,
    currentTime: 0,
    duration: durationMs / 1000,
    paused: true,
    ended: false,
    error: null,
    playing: false,
    stalled: false,
    errorCode: null,
    playCount: 0,
    pauseCount: 0,
    seekCount: 0,
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(handler);
    },
    removeEventListener(type, handler) {
      if (listeners.has(type)) listeners.get(type).delete(handler);
    },
    listenerCount() {
      let count = 0;
      for (const set of listeners.values()) count += set.size;
      return count;
    },
    emit(type) {
      if (type === 'playing' || type === 'play') { media.paused = false; media.playing = true; }
      if (type === 'ended') { media.ended = true; media.paused = true; media.playing = false; }
      if (type === 'error') { media.paused = true; media.playing = false; }
      for (const handler of [...(listeners.get(type) || [])]) handler({ type });
      return { ok: true };
    },
    play() {
      media.playCount += 1;
      media.paused = false;
      media.playing = true;
      return Promise.resolve({ ok: true });
    },
    pause() {
      media.pauseCount += 1;
      media.paused = true;
      media.playing = false;
      return { ok: true };
    },
    seek(ms) {
      media.seekCount += 1;
      const clamped = Math.max(0, Math.min(durationMs, finite(ms) ? ms : 0));
      media.currentTime = clamped / 1000;
      if (clamped < durationMs) media.ended = false;
      return { ok: true, positionMs: clamped };
    },
    advance(dtMs) {
      if (media.playing && !media.stalled && !media.errorCode && finite(dtMs) && dtMs > 0) {
        media.currentTime = Math.min(durationMs, media.currentTime * 1000 + dtMs) / 1000;
      }
      return media.positionMs;
    },
    setStalled(v) { media.stalled = v === true; return { ok: true, stalled: media.stalled }; },
    injectError(code) {
      media.errorCode = typeof code === 'string' && code ? code : 'media_error';
      media.error = { code: media.errorCode === 'decode_error' ? 3
        : media.errorCode === 'unsupported_format' ? 4 : 0 };
      media.playing = false;
      media.paused = true;
      return { ok: true };
    },
    clearError() { media.errorCode = null; media.error = null; return { ok: true }; },
    getState() {
      return { positionMs: media.positionMs, playing: media.playing, stalled: media.stalled,
        errorCode: media.errorCode, playCount: media.playCount, pauseCount: media.pauseCount };
    },
  };
  Object.defineProperty(media, 'positionMs', {
    enumerable: true,
    get: () => Math.round(media.currentTime * 1000),
    set: (ms) => { media.currentTime = Math.max(0, Math.min(durationMs, finite(ms) ? ms : 0)) / 1000; },
  });
  return media;
}

// ------------------------------------------------- 자막 / 가로비 순수 검사
export function formatTimecode(ms) {
  if (!finite(ms) || ms < 0) return null;
  const total = Math.round(ms);
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const milli = total % 1000;
  return '00:' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0')
    + '.' + String(milli).padStart(3, '0');
}

export function validateSubtitleTimecodes(cues, durationMs) {
  try {
    if (!Array.isArray(cues) || cues.length > QA_BUDGETS.maxSubtitleCues || !finite(durationMs) || durationMs <= 0) {
      return deepFreeze({ ok: false, code: 'invalid-cues', cueCount: 0 });
    }
    const seen = new Set();
    let prevEnd = 0;
    for (const cue of cues) {
      if (!isPlainObject(cue) || typeof cue.cueId !== 'string' || !cue.cueId || seen.has(cue.cueId)) {
        return deepFreeze({ ok: false, code: 'invalid-cue-id', cueCount: cues.length });
      }
      seen.add(cue.cueId);
      if (!finite(cue.startMs) || !finite(cue.endMs) || cue.startMs < prevEnd
        || cue.startMs >= cue.endMs || cue.endMs > durationMs
        || typeof cue.textKo !== 'string' || cue.textKo.length === 0) {
        return deepFreeze({ ok: false, code: 'invalid-cue-range', cueId: cue.cueId, cueCount: cues.length });
      }
      if (formatTimecode(cue.startMs) === null || formatTimecode(cue.endMs) === null) {
        return deepFreeze({ ok: false, code: 'invalid-timecode', cueId: cue.cueId, cueCount: cues.length });
      }
      prevEnd = cue.endMs;
    }
    return deepFreeze({ ok: true, cueCount: cues.length,
      firstTimecode: cues.length ? formatTimecode(cues[0].startMs) : null,
      lastTimecode: cues.length ? formatTimecode(cues[cues.length - 1].endMs) : null });
  } catch { return deepFreeze({ ok: false, code: 'invalid-cues', cueCount: 0 }); }
}

export function activeCueAt(cues, positionMs) {
  if (!Array.isArray(cues) || !finite(positionMs)) return null;
  for (const cue of cues) {
    if (isPlainObject(cue) && positionMs >= cue.startMs && positionMs < cue.endMs) return cue.cueId;
  }
  return null;
}

// 21:9 검사 + 임의 뷰포트에 크롭 없이 들어가는 레터박스 크기(순수 계산).
export function checkAspect21x9(input) {
  try {
    if (!isPlainObject(input) || !finite(input.width) || !finite(input.height)
      || input.width <= 0 || input.height <= 0) {
      return deepFreeze({ ok: false, code: 'invalid-size' });
    }
    const ratio = input.width / input.height;
    const ok = Math.abs(ratio - QA_BUDGETS.aspectRatio) <= QA_BUDGETS.aspectTolerance
      && (input.aspect === undefined || input.aspect === '21:9');
    let fit = null;
    if (finite(input.viewportWidth) && finite(input.viewportHeight)
      && input.viewportWidth > 0 && input.viewportHeight > 0) {
      const scale = Math.min(input.viewportWidth / input.width, input.viewportHeight / input.height);
      fit = { width: Math.round(input.width * scale * 1000) / 1000,
        height: Math.round(input.height * scale * 1000) / 1000, cropped: false };
    }
    return deepFreeze({ ok, code: ok ? 'ok' : 'aspect-mismatch',
      ratio: Math.round(ratio * 1000000) / 1000000, expectedRatio: QA_BUDGETS.aspectRatio, fit });
  } catch { return deepFreeze({ ok: false, code: 'invalid-size' }); }
}

// ------------------------------------------------------ 계약 기준 mock 구현
// 실제 어댑터가 없을 때만 쓰는 참조 구현. QA가 이 mock을 검증하는 것은
// 계약 시나리오 자체의 자기일관성 확인일 뿐, 실제 통합 검증이 아니다.
export function createMockHostAdapter(deps = {}) {
  const media = deps && deps.media ? deps.media : createMockMedia();
  const onEvent = deps && typeof deps.onEvent === 'function' ? deps.onEvent : () => {};
  let status = 'idle';
  let outcome = null;
  let cutsceneId = null;
  let durationMs = 0;
  let subtitles = [];
  let positionMs = 0;
  let lastAtMs = null;
  let stallMs = 0;
  let watchdogFired = false;
  let disposed = false;
  let ops = 0;
  const seenEventIds = [];
  const seenSet = new Set();

  function emit(type, extra = {}) { onEvent(Object.freeze({ type, cutsceneId, positionMs, ...extra })); }
  function remember(eventId) {
    if (typeof eventId !== 'string' || !eventId) return false;
    if (seenSet.has(eventId)) return true;
    seenSet.add(eventId); seenEventIds.push(eventId);
    if (seenEventIds.length > QA_BUDGETS.maxEventLog) seenSet.delete(seenEventIds.shift());
    return false;
  }
  function finish(nextStatus, nextOutcome) {
    if (TERMINAL.has(status)) return;
    status = nextStatus; outcome = nextOutcome;
    if (typeof media.pause === 'function') media.pause();
    emit(nextStatus === 'completed' ? 'completed' : 'skipped', { outcome: nextOutcome });
  }
  function state() {
    return { status, outcome, cutsceneId, positionMs, durationMs,
      activeCueId: activeCueAt(subtitles, positionMs),
      watchdogFired, stallMs, eventLogLength: seenEventIds.length, ops, disposed };
  }

  return {
    play(input = {}) {
      ops += 1;
      if (disposed) return { ok: false, code: 'disposed' };
      if (!isPlainObject(input) || typeof input.cutsceneId !== 'string' || !input.cutsceneId
        || !finite(input.durationMs) || input.durationMs <= 0) return { ok: false, code: 'invalid-play' };
      if (input.subtitles !== undefined && !validateSubtitleTimecodes(input.subtitles, input.durationMs).ok) {
        return { ok: false, code: 'invalid-subtitles' };
      }
      if (remember(input.eventId)) return { ok: true, deduped: true, duplicate: true, state: state() };
      // 빠른 재호출: 재생/일시정지 중 같은 컷신은 재시작하지 않는다.
      if ((status === 'playing' || status === 'fallback' || status === 'hidden' || status === 'stalled')
        && cutsceneId === input.cutsceneId) {
        return { ok: true, deduped: true, state: state() };
      }
      if (status === 'paused' && cutsceneId === input.cutsceneId) {
        status = 'playing'; lastAtMs = finite(input.atMs) ? input.atMs : lastAtMs;
        if (typeof media.play === 'function') media.play();
        emit('resumed');
        return { ok: true, resumed: true, state: state() };
      }
      cutsceneId = input.cutsceneId;
      durationMs = input.durationMs;
      subtitles = Array.isArray(input.subtitles) ? input.subtitles.map((c) => ({ ...c })) : [];
      positionMs = 0; outcome = null; stallMs = 0; watchdogFired = false;
      status = 'playing';
      lastAtMs = finite(input.atMs) ? input.atMs : 0;
      if (typeof media.seek === 'function') media.seek(0);
      if (typeof media.play === 'function') media.play();
      emit('started');
      return { ok: true, state: state() };
    },
    tick(input = {}) {
      ops += 1;
      if (disposed) return { ok: false, code: 'disposed' };
      const atMs = isPlainObject(input) && finite(input.atMs) ? input.atMs : null;
      if (atMs === null) return { ok: false, code: 'invalid-tick' };
      if (lastAtMs !== null && atMs < lastAtMs) return { ok: false, code: 'time-regression' };
      const dtMs = lastAtMs === null ? 0 : atMs - lastAtMs;
      lastAtMs = atMs;
      if (status === 'playing') {
        const before = typeof media.positionMs === 'number' ? media.positionMs : positionMs;
        if (typeof media.advance === 'function') media.advance(dtMs);
        const advanced = (typeof media.positionMs === 'number' ? media.positionMs : positionMs) - before;
        if (dtMs > 0 && advanced <= 0) {
          stallMs += dtMs; // 미디어 정지: 위치 동결, watchdog 누적
          if (stallMs >= QA_BUDGETS.watchdogMs && !watchdogFired) {
            watchdogFired = true; status = 'stalled';
            emit('watchdog_timeout', { stallMs });
          }
        } else {
          stallMs = 0;
          positionMs = Math.min(durationMs, positionMs + dtMs);
        }
      } else if (status === 'fallback') {
        positionMs = Math.min(durationMs, positionMs + dtMs); // 자막 타임라인 유지
        if (typeof media.seek === 'function') media.seek(positionMs);
      }
      // hidden/paused/stalled/terminal: 위치 동결, watchdog 누적 없음
      if ((status === 'playing' || status === 'fallback') && positionMs >= durationMs) {
        finish('completed', 'completed');
      }
      return { ok: true, state: state() };
    },
    skip(input = {}) {
      ops += 1;
      if (disposed) return { ok: false, code: 'disposed' };
      if (isPlainObject(input) && remember(input.eventId)) {
        return { ok: true, deduped: true, duplicate: true, state: state() };
      }
      if (TERMINAL.has(status) || status === 'idle') return { ok: false, code: 'not-skippable', state: state() };
      finish('skipped', 'skipped');
      return { ok: true, state: state() };
    },
    handleVisibility(input = {}) {
      ops += 1;
      if (disposed || !isPlainObject(input) || typeof input.hidden !== 'boolean') {
        return { ok: false, code: 'invalid-visibility' };
      }
      if (remember(input.eventId)) return { ok: true, deduped: true, duplicate: true, state: state() };
      if (finite(input.atMs)) lastAtMs = input.atMs;
      if (input.hidden && (status === 'playing' || status === 'fallback')) {
        status = 'hidden';
        if (typeof media.pause === 'function') media.pause();
        emit('hidden');
      } else if (!input.hidden && status === 'hidden') {
        status = 'playing';
        if (typeof media.play === 'function') media.play();
        emit('visible');
      }
      return { ok: true, state: state() };
    },
    dispatch(event = {}) {
      ops += 1;
      if (disposed || !isPlainObject(event) || typeof event.type !== 'string') {
        return { ok: false, code: 'invalid-event' };
      }
      if (remember(event.eventId)) return { ok: true, deduped: true, duplicate: true, state: state() };
      if (finite(event.atMs)) lastAtMs = event.atMs;
      if (event.type === 'media_error') {
        if (status === 'playing' || status === 'stalled') {
          status = 'fallback';
          if (typeof media.injectError === 'function') media.injectError(event.reason);
          emit('fallback', { reason: event.reason || 'media_error' });
        }
      } else if (event.type === 'media_recovered') {
        if (status === 'fallback' || status === 'stalled') {
          status = 'playing'; stallMs = 0; watchdogFired = false;
          if (typeof media.clearError === 'function') media.clearError();
          if (typeof media.setStalled === 'function') media.setStalled(false);
          if (typeof media.seek === 'function') media.seek(positionMs);
          if (typeof media.play === 'function') media.play();
          emit('recovered');
        }
      } else if (event.type === 'ended') {
        if (status === 'playing' || status === 'fallback') { positionMs = durationMs; finish('completed', 'completed'); }
      } else if (event.type === 'skip') {
        if (!TERMINAL.has(status) && status !== 'idle') finish('skipped', 'skipped');
      } else {
        return { ok: false, code: 'unknown-event', state: state() };
      }
      return { ok: true, state: state() };
    },
    getState: state,
    serialize() {
      return { version: 1, cutsceneId, durationMs, subtitles: subtitles.map((c) => ({ ...c })),
        positionMs, status: TERMINAL.has(status) ? status : 'paused', outcome,
        seenEventIds: [...seenEventIds] };
    },
    restore(data) {
      ops += 1;
      if (disposed || !isPlainObject(data) || data.version !== 1
        || typeof data.cutsceneId !== 'string' || !data.cutsceneId
        || !finite(data.durationMs) || data.durationMs <= 0
        || !finite(data.positionMs) || data.positionMs < 0 || data.positionMs > data.durationMs
        || !['paused', 'completed', 'skipped'].includes(data.status)
        || (data.subtitles !== undefined && !validateSubtitleTimecodes(data.subtitles, data.durationMs).ok)) {
        return { ok: false, code: 'invalid-save', state: state() };
      }
      cutsceneId = data.cutsceneId; durationMs = data.durationMs;
      subtitles = Array.isArray(data.subtitles) ? data.subtitles.map((c) => ({ ...c })) : [];
      positionMs = data.positionMs; status = data.status; outcome = data.outcome || null;
      stallMs = 0; watchdogFired = false; lastAtMs = null;
      seenEventIds.length = 0; seenSet.clear();
      if (Array.isArray(data.seenEventIds)) {
        for (const id of data.seenEventIds.slice(-QA_BUDGETS.maxEventLog)) remember(id);
      }
      if (typeof media.seek === 'function') media.seek(positionMs);
      emit('restored');
      return { ok: true, state: state() };
    },
    dispose() {
      if (!disposed) { disposed = true; if (typeof media.pause === 'function') media.pause(); }
      return { ok: true, disposed: true };
    },
  };
}

const MOCK_ASSETS = deepFreeze({
  qa_cinema_21x9: { assetId: 'qa_cinema_21x9', aspect: '21:9', width: 2520, height: 1080, durationMs: 12000 },
  goddess_descent: { assetId: 'goddess_descent', aspect: '21:9', width: 2520, height: 1080, durationMs: 12000 },
  father_flashback: { assetId: 'father_flashback', aspect: '21:9', width: 2520, height: 1080, durationMs: 20000 },
});

export function createMockAssetRuntime() {
  const cache = new Map();
  let loadCount = 0;
  let disposed = false;
  let failNext = false;
  return {
    load(input) {
      const assetId = typeof input === 'string' ? input
        : isPlainObject(input) ? input.assetId : null;
      if (disposed) return { ok: false, code: 'disposed' };
      if (typeof assetId !== 'string' || !Object.hasOwn(MOCK_ASSETS, assetId)) {
        return { ok: false, code: 'unknown-asset' };
      }
      if (cache.has(assetId)) return { ok: true, cached: true, asset: cache.get(assetId), loadCount };
      if (failNext) { failNext = false; return { ok: false, code: 'load-failed' }; }
      loadCount += 1;
      const asset = { ...MOCK_ASSETS[assetId] };
      cache.set(assetId, asset);
      return { ok: true, cached: false, asset, loadCount };
    },
    failNextLoad() { failNext = true; return { ok: true }; },
    getState() { return { cachedIds: [...cache.keys()], loadCount, disposed }; },
    dispose() { disposed = true; cache.clear(); return { ok: true, disposed: true }; },
  };
}

// ---------------------------------------------------------- 드라이버 정규화
// 실제 API와 계약 mock(레거시) API를 시나리오 수준 연산으로 정규화한다.
// 실제 호스트에는 tick/dispatch/serialize가 없으므로, 드라이버가 호스트
// 역할을 맡아 가상 시간 전진 + 미디어 currentTime/timeupdate/ended/error/
// playing 이벤트 주입으로 구동한다. 실제 자산 런타임에는 load/dispose가
// 없으므로 preload/abort로 구동한다.
function normalizeLegacyState(raw) {
  const s = isPlainObject(raw) ? raw : {};
  const status = s.status || s.state || s.phase || null;
  const positionMs = [s.positionMs, s.currentTimeMs, s.elapsedMs, s.progressMs, s.timeMs]
    .find((v) => finite(v));
  return {
    status: typeof status === 'string' ? status : null,
    positionMs: positionMs === undefined ? null : positionMs,
    outcome: typeof s.outcome === 'string' ? s.outcome : null,
    activeCueId: typeof s.activeCueId === 'string' ? s.activeCueId
      : typeof s.currentCueId === 'string' ? s.currentCueId : null,
    fallbackReason: typeof s.fallbackReason === 'string' ? s.fallbackReason : null,
    hidden: s.hidden === true || status === 'hidden',
    active: status !== null && status !== 'idle'
      && status !== 'completed' && status !== 'skipped',
    watchdogFired: s.watchdogFired === true,
    eventLogLength: finite(s.eventLogLength) ? s.eventLogLength : null,
    raw: s,
  };
}

async function call(fn, arg) {
  if (typeof fn !== 'function') return { ok: false, code: 'missing-method' };
  try {
    const result = await fn(arg);
    return result === undefined ? { ok: true } : result;
  } catch { return { ok: false, code: 'threw' }; }
}

function flushMicrotasks() {
  return Promise.resolve().then(() => Promise.resolve());
}

// 가상 시간: clock(now)과 timers(setTimeout/clearTimeout)를 함께 제공한다.
// advance는 만료 타이머를 시각순으로 실행하며, 콜백이 새로 건 타이머도
// 목표 시각 이내면 같은 advance 안에서 실행한다(실제 어댑터 watchdog).
function createFakeTime() {
  let nowMs = 0;
  let nextId = 1;
  const timers = new Map();
  const clock = { now: () => nowMs };
  const timerApi = {
    setTimeout: (cb, ms) => {
      const id = nextId;
      nextId += 1;
      timers.set(id, { at: nowMs + (finite(ms) && ms > 0 ? ms : 0), cb });
      return id;
    },
    clearTimeout: (id) => { timers.delete(id); },
  };
  function advance(ms) {
    const target = nowMs + ms;
    for (;;) {
      let earliest = null;
      for (const [id, timer] of timers) {
        if (timer.at <= target
          && (earliest === null || timer.at < earliest.timer.at
            || (timer.at === earliest.timer.at && id < earliest.id))) {
          earliest = { id, timer };
        }
      }
      if (!earliest) break;
      timers.delete(earliest.id);
      nowMs = earliest.timer.at;
      earliest.timer.cb();
    }
    nowMs = target;
    return nowMs;
  }
  return { clock, timerApi, advance, now: () => nowMs, pendingTimers: () => timers.size };
}

function playArg(atMs, eventId, overrides = {}) {
  return { cutsceneId: QA_CUTSCENE.cutsceneId, durationMs: QA_CUTSCENE.durationMs,
    subtitles: QA_CUTSCENE.subtitles.map((c) => ({ ...c })),
    aspect: QA_CUTSCENE.aspect, width: QA_CUTSCENE.width, height: QA_CUTSCENE.height,
    atMs, eventId, ...overrides };
}

async function createHostDriver(hostFactory, options = {}) {
  const durationMs = finite(options.durationMs) ? options.durationMs : QA_CUTSCENE.durationMs;
  const time = createFakeTime();
  const media = createMockMedia({ durationMs });
  const counters = {};
  const retained = [];
  let maxRetained = 0;
  let totalEvents = 0;
  const pushEvent = (type) => {
    counters[type] = (counters[type] || 0) + 1;
    totalEvents += 1;
    retained.push(type);
    if (retained.length > QA_BUDGETS.maxEventLog) retained.shift(); // ring 상한
    if (retained.length > maxRetained) maxRetained = retained.length;
  };
  const onEvent = (event) => {
    if (!event || typeof event.type !== 'string') return;
    // 실제 어댑터 이벤트를 시나리오 카운터로 정규화한다. 고빈도
    // media-timeupdate/fsm-effect는 카운터에 넣지 않는다(로그 예산 보호).
    if (event.type === 'watchdog-stall') pushEvent('watchdog_timeout');
    else if (event.type === 'settled') {
      if (event.outcome === 'finished' || event.outcome === 'fallback-finished') pushEvent('completed');
      else if (event.outcome === 'skipped') pushEvent('skipped');
      else pushEvent('settled-' + String(event.outcome));
    } else if (['started', 'fallback', 'recovered', 'hidden', 'visible',
      'completed', 'skipped', 'watchdog_timeout', 'resumed', 'restored'].includes(event.type)) {
      pushEvent(event.type);
    }
  };

  let created = null;
  try {
    created = await hostFactory({
      media,
      timers: time.timerApi,
      clock: time.clock,
      onEvent,
      watchdogIntervalMs: 250,
      startupTimeoutMs: finite(options.startupTimeoutMs) ? options.startupTimeoutMs : 6000,
      stallTimeoutMs: finite(options.stallTimeoutMs) ? options.stallTimeoutMs : 6000,
    });
  } catch { created = null; }

  let kind = 'failed';
  let adapter = null;
  let creationCode = null;
  if (created && created.ok === true && created.adapter
    && typeof created.adapter.start === 'function') {
    kind = 'real';
    adapter = created.adapter;
  } else if (created && typeof created === 'object'
    && typeof created.start === 'function') {
    kind = 'real';
    adapter = created;
  } else if (created && typeof created === 'object'
    && typeof created.play === 'function') {
    kind = 'legacy';
    adapter = created;
  } else {
    creationCode = created && typeof created.code === 'string'
      ? created.code : 'invalid-factory-result';
  }

  let nowMs = 0;
  let hidden = false;
  let seq = 0;
  let settledResult = null;
  let lastAttemptId = null;
  let lastRequest = null;
  const nextEventId = (prefix) => { seq += 1; return prefix + '-' + seq; };
  const isReal = () => kind === 'real';

  async function state() {
    await flushMicrotasks();
    if (kind === 'failed') {
      return { status: null, positionMs: null, outcome: null, activeCueId: null,
        fallbackReason: null, hidden, active: false, watchdogFired: false,
        eventLogLength: retained.length, raw: {} };
    }
    if (isReal()) {
      const snap = await call(adapter.getSnapshot.bind(adapter), undefined);
      const watchdogFired = (counters.watchdog_timeout || 0) > 0;
      if (snap && snap.active) {
        return { status: snap.fsmStatus || null,
          positionMs: finite(snap.positionMs) ? snap.positionMs : null,
          outcome: null,
          activeCueId: snap.activeSubtitle && typeof snap.activeSubtitle.cueId === 'string'
            ? snap.activeSubtitle.cueId : null,
          fallbackReason: typeof snap.fallbackReason === 'string' ? snap.fallbackReason : null,
          hidden: snap.hidden === true, active: true, watchdogFired,
          eventLogLength: retained.length, raw: snap };
      }
      if (settledResult) {
        const outcome = settledResult.outcome || null;
        return { status: outcome === 'finished' || outcome === 'fallback-finished'
            ? 'completed' : outcome,
          positionMs: finite(settledResult.positionMs) ? settledResult.positionMs : null,
          outcome, activeCueId: null,
          fallbackReason: typeof settledResult.fallbackReason === 'string'
            ? settledResult.fallbackReason : null,
          hidden: false, active: false, watchdogFired,
          eventLogLength: retained.length, raw: settledResult };
      }
      return { status: 'idle', positionMs: null, outcome: null, activeCueId: null,
        fallbackReason: null, hidden: false, active: false, watchdogFired,
        eventLogLength: retained.length, raw: snap || {} };
    }
    const getState = pickFn(adapter, ['getState', 'snapshot', 'getSnapshot']);
    const raw = getState ? await call(getState.fn, undefined) : null;
    const normalized = normalizeLegacyState(
      raw && raw.state && isPlainObject(raw.state) ? raw.state : raw);
    normalized.watchdogFired = normalized.watchdogFired
      || (counters.watchdog_timeout || 0) > 0;
    if (normalized.eventLogLength === null) normalized.eventLogLength = retained.length;
    return normalized;
  }

  const driver = {
    kind,
    creationCode,
    media,
    time,
    counters,
    count: (type) => counters[type] || 0,
    retainedLength: () => retained.length,
    maxRetained: () => maxRetained,
    totalEvents: () => totalEvents,
    now: () => nowMs,
    state,

    async play(input = {}) {
      if (kind === 'failed') return { ok: false, code: creationCode };
      const reqDuration = finite(input.durationMs) ? input.durationMs : durationMs;
      const subtitles = Array.isArray(input.subtitles)
        ? input.subtitles.map((c) => ({ ...c })) : [];
      const cutsceneId = typeof input.cutsceneId === 'string'
        ? input.cutsceneId : QA_CUTSCENE.cutsceneId;
      lastRequest = { cutsceneId, durationMs: reqDuration, subtitles };
      if (isReal()) {
        const attemptId = typeof input.eventId === 'string' ? input.eventId : nextEventId('qa-attempt');
        if (finite(input.startPositionMs) && input.startPositionMs > 0) {
          media.seek(input.startPositionMs); // 호스트 재진입: 저장 위치로 seek
        }
        let result;
        try {
          result = adapter.start({ attemptId, cutsceneId, durationMs: reqDuration,
            skippable: true, fadeInMs: 0, fadeOutMs: 0, subtitles,
            ...(finite(input.startPositionMs) && input.startPositionMs > 250
              ? { restoreReceipt: { attemptId, assetId: null,
                  positionMs: Math.round(input.startPositionMs),
                  reason: 'approved-restore' } } : {}) });
        } catch { result = { ok: false, code: 'threw' }; }
        if (result && result.ok) {
          lastAttemptId = attemptId;
          settledResult = null;
          if (result.promise && typeof result.promise.then === 'function') {
            result.promise.then((r) => { settledResult = r; });
          }
          media.emit('play');
          media.emit('playing');
          if (finite(input.startPositionMs) && input.startPositionMs > 0) {
            media.emit('timeupdate'); // seek 위치를 FSM 타임라인에 동기화
          }
        }
        return { ...(result || { ok: false, code: 'invalid-result' }),
          deduped: false, busy: Boolean(result && result.code === 'busy') };
      }
      const result = await call(adapter.play.bind(adapter),
        playArg(nowMs, input.eventId || nextEventId('qa-play'),
          { cutsceneId, durationMs: reqDuration, subtitles }));
      return result;
    },

    // 가상 시간을 atMs까지 전진한다. 실제 어댑터는 타이머(watchdog/
    // fallback 타임라인)와 미디어 진행(timeupdate)을 함께 구동하고,
    // 레거시는 tick을 호출한다. 큰 점프는 250ms 단위로 나눈다.
    async tickTo(atMs) {
      if (kind === 'failed') return { ok: false, code: creationCode };
      if (!finite(atMs) || atMs < nowMs) {
        if (!isReal()) {
          return call(adapter.tick.bind(adapter), { atMs, dtMs: 0 });
        }
        return { ok: false, code: 'time-regression' };
      }
      while (nowMs < atMs) {
        const step = Math.min(250, atMs - nowMs);
        time.advance(step);
        nowMs += step;
        if (isReal()) {
          const canProgress = !hidden && !media.stalled && !media.paused
            && !media.errorCode && !settledResult;
          if (canProgress) {
            media.currentTime = Math.min(media.duration, media.currentTime + step / 1000);
            if (media.currentTime >= media.duration) media.ended = true;
            media.emit('timeupdate');
          }
        } else {
          await call(adapter.tick.bind(adapter), { atMs: nowMs, dtMs: step });
        }
      }
      await flushMicrotasks();
      return { ok: true, state: await state() };
    },

    async skip() {
      if (kind === 'failed') return { ok: false, code: creationCode };
      if (isReal()) {
        try { return adapter.skip(); } catch { return { ok: false, code: 'threw' }; }
      }
      return call(adapter.skip.bind(adapter),
        { atMs: nowMs, eventId: nextEventId('qa-skip') });
    },

    async visibility(nextHidden) {
      hidden = nextHidden === true;
      if (kind === 'failed') return { ok: false, code: creationCode };
      if (isReal()) {
        try { return adapter.notifyVisibility(hidden); }
        catch { return { ok: false, code: 'threw' }; }
      }
      const fn = pickFn(adapter, ['handleVisibility', 'setVisibility', 'onVisibilityChange']);
      return call(fn && fn.fn,
        { hidden, atMs: nowMs, eventId: nextEventId('qa-vis') });
    },

    async dispatchError(eventId, reason = 'decode_error') {
      if (kind === 'failed') return { ok: false, code: creationCode };
      const fallbackBefore = counters.fallback || 0;
      let result;
      if (isReal()) {
        media.injectError(reason);
        media.emit('error');
        result = { ok: true };
      } else {
        const fn = pickFn(adapter, ['dispatch', 'handleMediaEvent', 'handleEvent']);
        result = await call(fn && fn.fn,
          { eventId: eventId || nextEventId('qa-err'), type: 'media_error', atMs: nowMs, reason });
      }
      await flushMicrotasks();
      const noEffect = (counters.fallback || 0) === fallbackBefore;
      return { ...result, duplicate: Boolean(result && (result.duplicate || result.deduped)),
        noEffect };
    },

    async dispatchRecovered() {
      if (kind === 'failed') return { ok: false, code: creationCode };
      if (isReal()) {
        const current = await state();
        media.clearError();
        media.setStalled(false);
        if (finite(current.positionMs)) media.seek(current.positionMs);
        media.paused = false;
        media.playing = true;
        media.emit('playing'); // fallback -> playing 복귀 신호
        await flushMicrotasks();
        return { ok: true };
      }
      const fn = pickFn(adapter, ['dispatch', 'handleMediaEvent', 'handleEvent']);
      return call(fn && fn.fn,
        { eventId: nextEventId('qa-recover'), type: 'media_recovered', atMs: nowMs });
    },

    // 저장 기록: 레거시는 serialize(), 실제 어댑터는 serialize가 없으므로
    // 호스트가 보관할 최소 기록(cutscene/위치/자막)을 드라이버가 만든다.
    async saveRecord() {
      if (kind === 'failed') return { ok: false, code: creationCode };
      if (!isReal()) {
        const fn = pickFn(adapter, ['serialize', 'save', 'exportState']);
        const saved = fn ? await call(fn.fn, undefined) : { ok: false, code: 'missing-method' };
        return saved && saved.data && isPlainObject(saved.data) ? saved.data : saved;
      }
      const current = await state();
      return { version: 1, kind: 'host-save-record',
        cutsceneId: lastRequest ? lastRequest.cutsceneId : QA_CUTSCENE.cutsceneId,
        durationMs: lastRequest ? lastRequest.durationMs : durationMs,
        positionMs: current.positionMs,
        subtitles: lastRequest ? lastRequest.subtitles.map((c) => ({ ...c })) : [] };
    },

    // 재진입: 레거시는 restore() 후 play로 재개하고, 실제 어댑터는
    // 새 attempt를 저장 위치로 seek한 미디어로 시작한다(resumed=true).
    async restore(record, eventId) {
      if (kind === 'failed') return { ok: false, code: creationCode };
      if (isReal()) {
        if (!isPlainObject(record) || !finite(record.positionMs)
          || !finite(record.durationMs)) return { ok: false, code: 'invalid-save-record' };
        const result = await driver.play({ eventId: eventId || nextEventId('qa-restore'),
          cutsceneId: record.cutsceneId, durationMs: record.durationMs,
          subtitles: record.subtitles, startPositionMs: record.positionMs });
        return { ...result, resumed: result.ok === true };
      }
      const fn = pickFn(adapter, ['restore', 'load', 'importState', 'rehydrate']);
      const result = fn ? await call(fn.fn, record) : { ok: false, code: 'missing-method' };
      return { ...result, resumed: false };
    },

    // 무효 재진입 fail-closed: 레거시는 무효 restore, 실제 어댑터는
    // 이미 쓴 attemptId 재사용 거부(duplicate-attempt-id)로 확인한다.
    async invalidRestore() {
      if (kind === 'failed') return { ok: false, code: creationCode };
      if (isReal()) {
        try {
          return adapter.start({ attemptId: lastAttemptId || 'qa-never-used',
            cutsceneId: lastRequest ? lastRequest.cutsceneId : QA_CUTSCENE.cutsceneId,
            durationMs: lastRequest ? lastRequest.durationMs : durationMs,
            skippable: true, fadeInMs: 0, fadeOutMs: 0,
            subtitles: lastRequest ? lastRequest.subtitles : [] });
        } catch { return { ok: false, code: 'threw' }; }
      }
      const fn = pickFn(adapter, ['restore', 'load', 'importState', 'rehydrate']);
      return fn ? call(fn.fn, { version: 999, cutsceneId: 42 })
        : { ok: false, code: 'missing-method' };
    },

    async dispose() {
      if (kind === 'failed') return { ok: false, code: creationCode };
      const fn = pickFn(adapter, ['dispose', 'destroy', 'teardown', 'close']);
      const result = fn ? await call(fn.fn, undefined) : { ok: false, code: 'missing-method' };
      await flushMicrotasks();
      return result;
    },
  };
  return driver;
}

const ASSET_LOGICAL_IDS = deepFreeze({
  standard21x9: { real: 'father_flashback_standard_h264', legacy: 'qa_cinema_21x9' },
  fatherMobile: { real: 'father_flashback_mobile_h264', legacy: 'qa_cinema_21x9' },
  goddess: { real: 'goddess_descent_mobile_h264', legacy: 'goddess_descent' },
  unknown: { real: 'qa_no_such_asset', legacy: 'qa_no_such_asset' },
});

async function createAssetDriver(assetFactory, moduleFns = {}, options = {}) {
  let loaderCalls = 0;
  let gateResolve = null;
  const gate = options.gated
    ? new Promise((resolve) => { gateResolve = resolve; }) : null;
  const loader = async ({ asset }) => {
    loaderCalls += 1;
    if (gate) await gate;
    return { bytes: asset.bytes, sha256: asset.sha256 };
  };
  let created = null;
  try {
    // 실제 런타임은 fallback codec 지원 확인용 canPlayType을 받는다.
    created = await assetFactory({ manifest: QA_MANIFEST, loader, canPlayType: () => 'probably' });
  } catch { created = null; }

  let kind = 'failed';
  let runtime = null;
  let creationCode = null;
  if (created && created.ok === true && created.runtime
    && typeof created.runtime.preload === 'function') {
    kind = 'real';
    runtime = created.runtime;
  } else if (created && typeof created === 'object'
    && typeof created.preload === 'function') {
    kind = 'real';
    runtime = created;
  } else if (created && typeof created === 'object'
    && typeof created.load === 'function') {
    kind = 'legacy';
    runtime = created;
  } else {
    creationCode = created && typeof created.code === 'string'
      ? created.code : 'invalid-factory-result';
  }
  const isReal = () => kind === 'real';
  const manifestAsset = (assetId) => QA_MANIFEST.assets.find((a) => a.assetId === assetId) || null;

  async function preloadReal(input) {
    let handle;
    try { handle = runtime.preload(input); }
    catch { return { ok: false, code: 'threw' }; }
    if (!handle || handle.ok !== true) return handle || { ok: false, code: 'invalid-result' };
    const result = await handle.promise;
    return { ...result, asset: manifestAsset(result.assetId) };
  }

  const driver = {
    kind,
    creationCode,
    loaderCalls: () => loaderCalls,
    releaseGate: () => { if (gateResolve) gateResolve(); },

    async loadLogical(key) {
      if (kind === 'failed') return { ok: false, code: creationCode };
      const ids = ASSET_LOGICAL_IDS[key] || ASSET_LOGICAL_IDS.unknown;
      if (isReal()) return preloadReal({ assetId: ids.real });
      const result = await call(runtime.load.bind(runtime), { assetId: ids.legacy });
      if (result && result.ok === undefined && (result.assetId || result.asset)) {
        return { ok: true, asset: result.asset || result };
      }
      return result;
    },

    // 실제 경로: selectCinemaAsset(표준 tier 선택) -> preload({selection}).
    // 레거시 mock은 선택 API가 없어 21:9 자산 load로 대체한다.
    async loadSelectedStandard() {
      if (kind === 'failed') return { ok: false, code: creationCode };
      if (isReal() && typeof moduleFns.selectCinemaAsset === 'function') {
        const selection = moduleFns.selectCinemaAsset({
          manifest: QA_MANIFEST,
          templateId: 'father_flashback',
          device: { mobile: false, viewportWidth: 1440, devicePixelRatio: 1 },
          canPlayType: () => 'probably',
        });
        if (!selection || selection.ok !== true) {
          return { ok: false, code: selection && selection.code ? selection.code : 'select-failed' };
        }
        const result = await preloadReal({ selection });
        return { ...result, asset: selection.selected,
          selectedTier: selection.selected.tier, requestedTier: selection.requestedTier };
      }
      return driver.loadLogical('standard21x9');
    },

    // abort 검증용: 완료를 기다리지 않는 preload 핸들(실제 API 전용).
    preloadHandle(key) {
      if (!isReal()) return { ok: false, code: 'no-preload-api' };
      const ids = ASSET_LOGICAL_IDS[key] || ASSET_LOGICAL_IDS.unknown;
      try { return runtime.preload({ assetId: ids.real }); }
      catch { return { ok: false, code: 'threw' }; }
    },
    abort(preloadId) {
      if (!isReal()) return { ok: false, code: 'no-abort-api' };
      try { return runtime.abort(preloadId); }
      catch { return { ok: false, code: 'threw' }; }
    },

    async state() {
      if (kind === 'failed') return null;
      if (isReal()) {
        const snap = await call(runtime.getSnapshot.bind(runtime), undefined);
        return { ...snap, loaderCalls };
      }
      const fn = pickFn(runtime, ['getState', 'snapshot', 'getSnapshot']);
      const raw = fn ? await call(fn.fn, undefined) : null;
      return { ...(raw || {}), loaderCalls };
    },

    async dispose() {
      if (kind === 'failed') return { ok: false, code: creationCode };
      const fn = pickFn(runtime, ['dispose', 'destroy', 'teardown', 'close']);
      return fn ? call(fn.fn, undefined) : { ok: false, code: 'missing-method' };
    },
  };
  return driver;
}

// ------------------------------------------------------------- 동적 import
async function probeModule(specifier, factoryNames) {
  try {
    const mod = await import(specifier);
    const found = factoryNames.find((name) => typeof mod[name] === 'function') || null;
    const moduleFns = {};
    for (const name of ['verifyDependencyContracts', 'validateCinemaManifest',
      'selectCinemaAsset', 'selectTierForDevice']) {
      if (typeof mod[name] === 'function') moduleFns[name] = mod[name];
    }
    return { present: true, missing: false, factoryName: found,
      factory: found ? mod[found] : null, moduleFns,
      exports: Object.keys(mod).sort(), importError: null };
  } catch (err) {
    const code = err && typeof err.code === 'string' ? err.code : 'import-failed';
    // 대상 파일 자체가 없을 때만 missing으로 본다. 의존 파일이 없어서
    // 실패한 경우는 import 오류로 기록해 mock으로 조용히 덮지 않는다.
    const message = err && typeof err.message === 'string' ? err.message : '';
    const quoted = message.match(/'([^']+)'/);
    const missingPath = quoted ? quoted[1] : '';
    const target = specifier.replace('./', '');
    const missing = code === 'ERR_MODULE_NOT_FOUND'
      && missingPath.endsWith('/' + target);
    return { present: false, missing, factoryName: null, factory: null, moduleFns: {},
      exports: [], importError: missing ? 'module-not-found' : code };
  }
}

export async function probeAdapters() {
  const host = await probeModule('./cinema_host_adapter_v1.js', HOST_FACTORIES);
  const asset = await probeModule('./cinema_asset_runtime_v1.js', ASSET_FACTORIES);
  const strip = ({ factory, moduleFns, ...rest }) => rest;
  return deepFreeze({ host: strip(host), asset: strip(asset) });
}

// ------------------------------------------------------------------ 시나리오
export async function runCinemaIntegrationQa(options = {}) {
  const opts = isPlainObject(options) ? options : {};
  const results = [];
  const check = (id, ok, detail) => { results.push({ id, ok: ok === true, detail: String(detail) }); };
  const observed = { framesProcessed: 0, maxFrameDtMs: 0, dedupedOrBusyCalls: 0,
    loaderCalls: 0, maxEventLogLength: 0, totalHostEvents: 0,
    serializedBytes: 0, opsPerFrame: null };

  // 어댑터 결정: 주입 > 실제 import > 계약 mock. 파일은 있으나 import가
  // 깨진 경우(의존 누락 등)는 조용히 mock으로 덮지 않고 실패로 기록한다.
  let hostFactory = typeof opts.hostFactory === 'function' ? opts.hostFactory : null;
  let assetFactory = typeof opts.assetFactory === 'function' ? opts.assetFactory : null;
  let assetModuleFns = {};
  let mode = hostFactory || assetFactory ? 'injected' : 'mock-contract';
  let probe = null;
  if (!hostFactory && !assetFactory && opts.probe !== false) {
    const hostProbe = await probeModule('./cinema_host_adapter_v1.js', HOST_FACTORIES);
    const assetProbe = await probeModule('./cinema_asset_runtime_v1.js', ASSET_FACTORIES);
    const strip = ({ factory, moduleFns, ...rest }) => rest;
    probe = { host: strip(hostProbe), asset: strip(assetProbe) };
    if (hostProbe.present && hostProbe.factory) hostFactory = hostProbe.factory;
    if (assetProbe.present && assetProbe.factory) {
      assetFactory = assetProbe.factory;
      assetModuleFns = assetProbe.moduleFns;
    }
    if (hostProbe.present && !hostProbe.factory) {
      check('adapter-host-api', false, 'host module present but no known factory export: ' + hostProbe.exports.join(','));
    }
    if (assetProbe.present && !assetProbe.factory) {
      check('adapter-asset-api', false, 'asset module present but no known factory export: ' + assetProbe.exports.join(','));
    }
    if ((hostProbe.present && !hostProbe.factory) || (assetProbe.present && !assetProbe.factory)) {
      mode = 'real-api-mismatch';
    } else if (hostFactory && assetFactory) mode = 'real';
    else if (hostFactory || assetFactory) mode = 'mixed-real-mock';
    else if ((!hostProbe.missing && hostProbe.importError)
      || (!assetProbe.missing && assetProbe.importError)) {
      mode = 'mock-after-import-error';
      check('adapter-import', false, 'import error host=' + hostProbe.importError + ' asset=' + assetProbe.importError);
    }
  }
  const usingRealHost = Boolean(hostFactory) && mode !== 'injected';
  const usingRealAsset = Boolean(assetFactory) && mode !== 'injected';
  if (!hostFactory) hostFactory = createMockHostAdapter;
  if (!assetFactory) assetFactory = createMockAssetRuntime;

  let hostKind = null;
  let assetKind = null;
  async function newHost(driverOptions = {}) {
    const driver = await createHostDriver(hostFactory, driverOptions);
    if (hostKind === null) hostKind = driver.kind;
    return driver;
  }
  const trackHost = (driver) => {
    observed.maxEventLogLength = Math.max(observed.maxEventLogLength, driver.maxRetained());
    observed.totalHostEvents += driver.totalEvents();
  };
  const qaSubs = () => QA_CUTSCENE.subtitles.map((c) => ({ ...c }));

  // 1) 60fps 전체 재생 (가상 시간, 17/17/16ms 패턴 = 평균 60fps)
  {
    const driver = await newHost();
    const started = await driver.play({ eventId: 'qa-play-1',
      durationMs: QA_CUTSCENE.durationMs, subtitles: qaSubs() });
    let atMs = 0; let frames = 0; let monotonic = true; let prev = 0; let maxDt = 0;
    const cueAt = {};
    while (atMs < QA_CUTSCENE.durationMs) {
      const dt = [17, 17, 16][frames % 3];
      atMs += dt; frames += 1; maxDt = Math.max(maxDt, dt);
      await driver.tickTo(atMs);
      const s = await driver.state();
      if (s.positionMs !== null && s.positionMs < prev) monotonic = false;
      if (s.positionMs !== null) prev = s.positionMs;
      if (atMs >= 2000 && cueAt.mid1 === undefined) cueAt.mid1 = s.activeCueId;
      if (atMs >= 6000 && cueAt.mid2 === undefined) cueAt.mid2 = s.activeCueId;
      if (atMs >= 10000 && cueAt.mid3 === undefined) cueAt.mid3 = s.activeCueId;
    }
    const end = await driver.state();
    observed.framesProcessed = frames;
    observed.maxFrameDtMs = maxDt;
    check('playback-60fps-full', started.ok === true && frames === 720 && monotonic
      && end.status === 'completed'
      && end.positionMs !== null && end.positionMs >= QA_CUTSCENE.durationMs,
      'frames=' + frames + ' status=' + end.status + ' outcome=' + end.outcome
      + ' positionMs=' + end.positionMs + ' kind=' + driver.kind);
    check('playback-completed-once', driver.count('completed') === 1,
      'completedEvents=' + driver.count('completed'));
    check('subtitle-active-cues', cueAt.mid1 === 'cue_open' && cueAt.mid2 === 'cue_mid' && cueAt.mid3 === 'cue_end',
      'cues=' + [cueAt.mid1, cueAt.mid2, cueAt.mid3].join(','));
    // 종료 뒤 시간 전진/스킵 재전송은 무효과
    await driver.tickTo(atMs + 1000);
    const lateSkip = await driver.skip();
    const after = await driver.state();
    check('playback-terminal-idempotent', after.status === end.status
      && driver.count('completed') === 1 && lateSkip.ok === false,
      'status=' + after.status + ' lateSkipCode=' + (lateSkip.code || 'none'));
    trackHost(driver);
    await driver.dispose();
  }

  // 2) 오류 / 복구 (실제: media error 이벤트 -> fallback -> playing 복귀)
  {
    const driver = await newHost();
    await driver.play({ eventId: 'qa-err-play',
      durationMs: QA_CUTSCENE.durationMs, subtitles: qaSubs() });
    await driver.tickTo(2000);
    await driver.dispatchError('qa-err-1', 'decode_error');
    const during = await driver.state();
    await driver.tickTo(5000);
    const advanced = await driver.state();
    await driver.dispatchRecovered();
    const recovered = await driver.state();
    await driver.tickTo(QA_CUTSCENE.durationMs);
    const end = await driver.state();
    check('error-fallback', during.status === 'fallback',
      'status=' + during.status + ' reason=' + (during.fallbackReason || 'n/a'));
    check('error-timeline-continues', advanced.positionMs !== null && advanced.positionMs >= 5000,
      'positionMs=' + advanced.positionMs);
    check('error-recovery', recovered.status === 'playing' && end.status === 'completed'
      && driver.count('fallback') === 1,
      'recovered=' + recovered.status + ' end=' + end.status
      + ' outcome=' + end.outcome + ' fallbackEvents=' + driver.count('fallback'));
    trackHost(driver);
    await driver.dispose();
  }

  // 3) 스킵
  {
    const driver = await newHost();
    await driver.play({ eventId: 'qa-skip-play',
      durationMs: QA_CUTSCENE.durationMs, subtitles: qaSubs() });
    await driver.tickTo(3000);
    const skipResult = await driver.skip();
    const skipped = await driver.state();
    const secondSkip = await driver.skip();
    await driver.tickTo(12000);
    const after = await driver.state();
    check('skip', skipResult.ok === true
      && (skipped.status === 'skipped' || skipped.outcome === 'skipped')
      && driver.count('skipped') === 1,
      'status=' + skipped.status + ' outcome=' + skipped.outcome
      + ' skippedEvents=' + driver.count('skipped'));
    check('skip-terminal-idempotent', after.status === skipped.status
      && secondSkip.ok === false
      && after.positionMs !== null && after.positionMs < QA_CUTSCENE.durationMs,
      'status=' + after.status + ' positionMs=' + after.positionMs
      + ' secondSkipCode=' + (secondSkip.code || 'none'));
    trackHost(driver);
    await driver.dispose();
  }

  // 4) 빠른 재호출: 실제 어댑터는 busy 거부, mock은 dedupe. 어느 쪽이든
  // 재생 재시작 없이 위치/미디어 play 횟수가 유지돼야 한다.
  {
    const driver = await newHost();
    await driver.play({ eventId: 'qa-rapid-0',
      durationMs: QA_CUTSCENE.durationMs, subtitles: qaSubs() });
    await driver.tickTo(1000);
    let rejectedOrDeduped = 0;
    for (let i = 1; i <= 5; i += 1) {
      const r = await driver.play({ eventId: 'qa-rapid-' + i,
        durationMs: QA_CUTSCENE.durationMs, subtitles: qaSubs() });
      if (r && (r.deduped || r.busy || r.code === 'busy')) rejectedOrDeduped += 1;
    }
    observed.dedupedOrBusyCalls = rejectedOrDeduped;
    const s = await driver.state();
    check('rapid-recall-no-restart', s.positionMs !== null && s.positionMs >= 1000
      && s.status === 'playing' && rejectedOrDeduped === 5
      && driver.media.playCount === 1,
      'positionMs=' + s.positionMs + ' dedupedOrBusy=' + rejectedOrDeduped
      + ' mediaPlayCount=' + driver.media.playCount);
    trackHost(driver);
    await driver.dispose();
  }

  // 5) 페이지 이탈 / 복귀 (실제: notifyVisibility, 숨김 구간 시간 제외)
  {
    const driver = await newHost();
    await driver.play({ eventId: 'qa-vis-play',
      durationMs: QA_CUTSCENE.durationMs, subtitles: qaSubs() });
    await driver.tickTo(2000);
    await driver.visibility(true);
    await driver.tickTo(9000); // 이탈 중 시간은 재생 위치에 반영 금지
    const hiddenState = await driver.state();
    await driver.visibility(true); // 중복 hidden
    await driver.visibility(false);
    await driver.tickTo(10000);
    const resumed = await driver.state();
    check('visibility-freezes-position', hiddenState.positionMs !== null
      && hiddenState.positionMs <= 2000
      && (hiddenState.hidden || hiddenState.status === 'hidden'),
      'hiddenPositionMs=' + hiddenState.positionMs + ' status=' + hiddenState.status
      + ' hidden=' + hiddenState.hidden);
    check('visibility-resume', resumed.status === 'playing'
      && resumed.positionMs !== null && resumed.positionMs >= 3000 && resumed.positionMs < 4000,
      'positionMs=' + resumed.positionMs + ' status=' + resumed.status);
    trackHost(driver);
    await driver.dispose();
  }

  // 6) 동일 오류 이벤트 중복: fallback 효과 1회
  {
    const driver = await newHost();
    await driver.play({ eventId: 'qa-dup-play',
      durationMs: QA_CUTSCENE.durationMs, subtitles: qaSubs() });
    await driver.tickTo(1000);
    const first = await driver.dispatchError('qa-dup-err', 'media_error');
    const second = await driver.dispatchError('qa-dup-err', 'media_error');
    const s = await driver.state();
    check('duplicate-event-once', first.ok !== false && s.status === 'fallback'
      && driver.count('fallback') === 1
      && (second.duplicate === true || second.noEffect === true),
      'fallbackEvents=' + driver.count('fallback')
      + ' duplicate=' + Boolean(second.duplicate) + ' noEffect=' + Boolean(second.noEffect));
    trackHost(driver);
    await driver.dispose();
  }

  // 7) 60초 정지 watchdog (경계 59999ms 미발화 -> 60000ms 발화 1회 -> 복구)
  // 실제 어댑터는 stallTimeoutMs=60000으로 생성한다. 발화 뒤 fallback
  // 타임라인은 계속 흐르므로 위치 동결이 아니라 상태/사유/1회성을 본다.
  {
    const longMs = 90000;
    const driver = await newHost({ durationMs: longMs,
      startupTimeoutMs: 60000, stallTimeoutMs: 60000 });
    await driver.play({ eventId: 'qa-wd-play', durationMs: longMs, subtitles: [] });
    await driver.tickTo(1000);
    driver.media.setStalled(true);
    await driver.tickTo(1000 + 59999);
    const before = await driver.state();
    const watchdogBefore = driver.count('watchdog_timeout');
    await driver.tickTo(1000 + 60000);
    const fired = await driver.state();
    await driver.tickTo(1000 + 70000);
    const still = await driver.state();
    const watchdogTotal = driver.count('watchdog_timeout');
    await driver.dispatchRecovered();
    const recovered = await driver.state();
    check('watchdog-not-before-60s', !before.watchdogFired && watchdogBefore === 0
      && before.status === 'playing',
      'status=' + before.status + ' positionMs=' + before.positionMs);
    check('watchdog-fires-at-60s-once',
      (fired.status === 'fallback' || fired.status === 'stalled')
      && watchdogTotal === 1
      && (fired.fallbackReason === null || fired.fallbackReason === 'load_timeout'),
      'status=' + fired.status + ' reason=' + (fired.fallbackReason || 'n/a')
      + ' watchdogEvents=' + watchdogTotal + ' positionMs=' + still.positionMs);
    check('watchdog-recovery', recovered.status === 'playing',
      'status=' + recovered.status);
    trackHost(driver);
    await driver.dispose();
  }

  // 8) 재진입: 실제 어댑터에는 serialize/restore가 없어 호스트 저장
  // 기록 + media seek로 새 attempt를 시작한다. mock은 serialize/restore.
  {
    const first = await newHost();
    await first.play({ eventId: 'qa-save-play',
      durationMs: QA_CUTSCENE.durationMs, subtitles: qaSubs() });
    await first.tickTo(5000);
    const record = await first.saveRecord();
    observed.serializedBytes = byteLength(JSON.stringify(record || {}));
    trackHost(first);
    await first.dispose();

    const second = await newHost();
    const restored = await second.restore(record, 'qa-save-resume');
    const restoredState = await second.state();
    if (restored.ok === true && !restored.resumed) {
      await second.play({ eventId: 'qa-save-resume-play',
        durationMs: QA_CUTSCENE.durationMs, subtitles: qaSubs() });
    }
    await second.tickTo(7000);
    const end = await second.state();
    check('save-restore-position', restored.ok === true
      && restoredState.positionMs !== null && restoredState.positionMs >= 5000
      && (restoredState.status === 'paused' || restoredState.status === 'playing'),
      'restoredPositionMs=' + restoredState.positionMs + ' status=' + restoredState.status
      + ' via=' + (second.kind === 'real' ? 'host-record+media-seek' : 'serialize/restore'));
    check('save-restore-completes', end.status === 'completed',
      'status=' + end.status + ' outcome=' + end.outcome + ' positionMs=' + end.positionMs);
    const bad = await second.invalidRestore();
    check('save-restore-invalid-fail-closed', bad.ok === false,
      'code=' + (bad.code || 'none')
      + (second.kind === 'real' ? ' (attemptId 재사용 거부)' : ' (무효 restore 거부)'));
    trackHost(second);
    await second.dispose();
  }

  // 9) 자막 타임코드 / 21:9 가로비 (순수 검사 + 음성 케이스)
  {
    const subs = validateSubtitleTimecodes(QA_CUTSCENE.subtitles, QA_CUTSCENE.durationMs);
    const overlap = validateSubtitleTimecodes([
      { cueId: 'a', startMs: 0, endMs: 5000, textKo: 'x' },
      { cueId: 'b', startMs: 4000, endMs: 6000, textKo: 'y' },
    ], QA_CUTSCENE.durationMs);
    const outOfRange = validateSubtitleTimecodes([
      { cueId: 'a', startMs: 0, endMs: 99999, textKo: 'x' },
    ], QA_CUTSCENE.durationMs);
    check('subtitle-timecodes', subs.ok && subs.firstTimecode === '00:00:00.000'
      && subs.lastTimecode === '00:00:12.000' && !overlap.ok && !outOfRange.ok,
      'first=' + subs.firstTimecode + ' last=' + subs.lastTimecode);
    check('subtitle-boundaries', activeCueAt(QA_CUTSCENE.subtitles, 0) === 'cue_open'
      && activeCueAt(QA_CUTSCENE.subtitles, 3999) === 'cue_open'
      && activeCueAt(QA_CUTSCENE.subtitles, 4000) === 'cue_mid'
      && activeCueAt(QA_CUTSCENE.subtitles, 12000) === null, '[start,end) 경계');
    const wide = checkAspect21x9({ width: 2520, height: 1080, aspect: '21:9', viewportWidth: 390, viewportHeight: 844 });
    const notWide = checkAspect21x9({ width: 1920, height: 1080, aspect: '21:9' });
    check('aspect-21x9', wide.ok && !notWide.ok && wide.fit !== null
      && wide.fit.width === 390 && Math.abs(wide.fit.width / wide.fit.height - 21 / 9) < 0.01
      && wide.fit.cropped === false,
      'ratio=' + wide.ratio + ' fit=' + (wide.fit ? wide.fit.width + 'x' + wide.fit.height : 'none'));
  }

  // 10) 에셋 런타임: 실제는 select+preload(캐시 dedupe/미지 id 거부/abort/dispose),
  // mock은 load/dispose.
  {
    const asset = await createAssetDriver(assetFactory, assetModuleFns);
    assetKind = asset.kind;
    const firstLoad = await asset.loadSelectedStandard();
    const firstAsset = firstLoad && firstLoad.asset;
    check('asset-load-21x9', firstLoad && firstLoad.ok === true
      && firstAsset && checkAspect21x9(firstAsset).ok
      && (firstLoad.status === undefined || firstLoad.status === 'loaded'
        || firstLoad.status === 'cache-hit'),
      'asset=' + (firstAsset ? firstAsset.width + 'x' + firstAsset.height : 'none')
      + ' status=' + (firstLoad && firstLoad.status ? firstLoad.status : 'ok')
      + ' tier=' + (firstLoad && firstLoad.selectedTier ? firstLoad.selectedTier : 'n/a')
      + ' kind=' + asset.kind);
    const repeats = [];
    for (let i = 0; i < 4; i += 1) repeats.push(await asset.loadSelectedStandard());
    const assetState = await asset.state();
    const loadCount = asset.kind === 'real' ? asset.loaderCalls()
      : assetState && finite(assetState.loadCount) ? assetState.loadCount : null;
    observed.loaderCalls = asset.loaderCalls();
    check('asset-rapid-recall-dedupe', repeats.every((r) => r && r.ok === true)
      && loadCount === 1
      && (asset.kind !== 'real' || repeats.every((r) => r.status === 'cache-hit')),
      'loadCount=' + loadCount
      + ' repeatStatuses=' + repeats.map((r) => r.status || 'ok').join(','));
    const unknown = await asset.loadLogical('unknown');
    const retry = await asset.loadLogical('goddess');
    check('asset-error-then-recovery', unknown.ok === false && retry.ok === true,
      'unknownCode=' + (unknown.code || 'none') + ' retryOk=' + (retry.ok === true)
      + ' retryStatus=' + (retry.status || 'ok'));
    if (asset.kind === 'real') {
      // 진행 중 preload abort + 늦은 완료 무시 + dispose 뒤 거부까지 본다.
      const gated = await createAssetDriver(assetFactory, assetModuleFns, { gated: true });
      const handle = gated.preloadHandle('fatherMobile');
      const abortResult = handle && handle.ok ? gated.abort(handle.preloadId) : { ok: false };
      const aborted = handle && handle.promise ? await handle.promise : { ok: false };
      gated.releaseGate();
      await flushMicrotasks();
      const gatedState = await gated.state();
      const abortAgain = handle && handle.ok ? gated.abort(handle.preloadId) : { ok: false };
      const disposeResult = await gated.dispose();
      const afterDispose = gated.preloadHandle('fatherMobile');
      check('asset-teardown-rejects-load', abortResult.ok === true
        && aborted.ok === false && aborted.status === 'aborted'
        && gatedState && gatedState.cacheEntries === 0
        && abortAgain.ok === false
        && disposeResult.ok === true && afterDispose.ok === false,
        'via=abort+dispose status=' + aborted.status
        + ' cacheEntries=' + (gatedState ? gatedState.cacheEntries : 'none')
        + ' abortAgainCode=' + (abortAgain.code || 'none')
        + ' afterDisposeCode=' + (afterDispose.code || 'none'));
    } else {
      await asset.dispose();
      const afterDispose = await asset.loadLogical('standard21x9');
      check('asset-teardown-rejects-load', afterDispose.ok === false,
        'via=dispose code=' + (afterDispose.code || 'none'));
    }
  }

  // 11) 성능/메모리 예산 (결정적 카운터 기준, 실측 힙 아님)
  {
    check('budget-frame', observed.framesProcessed === 720
      && observed.maxFrameDtMs <= Math.ceil(QA_BUDGETS.frameBudgetMs)
      && (observed.opsPerFrame === null || observed.opsPerFrame <= QA_BUDGETS.maxOpsPerFrame),
      'frames=' + observed.framesProcessed + ' maxDtMs=' + observed.maxFrameDtMs
      + ' opsPerFrame=' + (observed.opsPerFrame === null ? 'not-exposed' : observed.opsPerFrame));
    check('budget-memory', observed.maxEventLogLength <= QA_BUDGETS.maxEventLog
      && observed.serializedBytes > 0 && observed.serializedBytes <= QA_BUDGETS.maxSerializedBytes
      && QA_CUTSCENE.subtitles.length <= QA_BUDGETS.maxSubtitleCues,
      'retainedEventLog=' + observed.maxEventLogLength
      + ' totalHostEvents=' + observed.totalHostEvents
      + ' hostSaveBytes=' + observed.serializedBytes);
  }

  const passed = results.filter((r) => r.ok).length;
  const unverified = ['GPU', 'iPhone 실기기', '본편 배선(호스트 통합)', '실제 영상 파일 디코딩'];
  if (!usingRealHost && mode !== 'injected') unverified.push('실제 cinema_host_adapter_v1');
  if (!usingRealAsset && mode !== 'injected') unverified.push('실제 cinema_asset_runtime_v1');

  const hostApi = hostKind === 'real'
    ? { kind: 'real', methods: ['start', 'skip', 'cancel', 'notifyVisibility', 'getSnapshot', 'dispose'],
      tick: false, dispatch: false, serialize: false, restore: false }
    : { kind: hostKind || 'unknown',
      methods: ['play', 'tick', 'skip', 'handleVisibility', 'dispatch', 'getState', 'serialize', 'restore', 'dispose'],
      tick: true, dispatch: true, serialize: true, restore: true };
  const assetApi = assetKind === 'real'
    ? { kind: 'real', methods: ['preload', 'abort', 'setManifest', 'getSnapshot', 'dispose'],
      load: false, dispose: true }
    : { kind: assetKind || 'unknown', methods: ['load', 'getState', 'dispose'],
      load: true, dispose: true };

  return deepFreeze({
    ok: passed === results.length,
    moduleId: MODULE_ID,
    version: MODULE_VERSION,
    mode,
    checks: results.length,
    passed,
    failed: results.length - passed,
    results,
    adapterProbe: probe,
    hostApi,
    assetApi,
    budgets: QA_BUDGETS,
    observed,
    verified: false,
    applied: false,
    unverified,
    note: mode === 'real'
      ? '실제 cinema_host_adapter_v1(start/notifyVisibility/getSnapshot, tick/dispatch/serialize 없음: 재진입은 호스트 저장 기록+media seek)과 cinema_asset_runtime_v1(select/preload/abort/dispose, load 없음) import 경로로 실행. GPU/iPhone 실기기/본편 배선/실제 디코딩은 미검증.'
      : '어댑터 부재/주입 시 계약 mock 기준 QA. 실제 어댑터/GPU/iPhone 실기기 검증 아님.',
  });
}
