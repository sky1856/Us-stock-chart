// cinema_host_adapter_v1.js — 다크뮤즈 시네마 호스트 어댑터 v1.1.0
//
// 목적: 순수 로직 두 모듈(#764 컷신 FSM, #759 영상엔진 v4.7.0 exact)을 실제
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
//   타이머 예약 throw(watchdog/fade 포함), 잠금 acquire/리스너 등록 중
//   재진입 cancel도 공통 settle/롤백으로 닫고, 정리 실패는 cleanupErrors로
//   결과/스냅샷에 노출한다(성공으로 숨기지 않는다).
// - 실제 진행 확정: playing/timeupdate는 paused=false+위치 전진, ended는
//   ended 플래그+끝 위치+이 세션 진행 확인이 모두 있어야 한다. 이전
//   소스/자산/attempt 이벤트와 숨김 중 신호는 확정하지 않으며, hidden
//   시작은 잠금/리스너/play 없이 거부한다(attemptId 미소비).
// - 잠금: input/combat/save 콜백 쌍을 input→combat→save 순서로 획득하고
//   역순으로 해제해 원래 상태로 복원한다. 획득 실패 시 부분 획득을
//   되돌리고 재생을 시작하지 않는다. 잠금 콜백은 동기 계약이다
//   (thenable 반환은 fail-closed).
// - 입력 객체(options/request)는 own data descriptor만 읽는다. getter는
//   호출하지 않고 거부하며, Proxy trap이 throw해도 공개 함수는 throw하지
//   않고 { ok:false, code }로 반환한다.
// - 게임 완료(gameCompletion, 닷 HOLD 8070798549): 구조적 assetBinding만으로
//   성립하지 않는다. 승인 master canonical exact tuple(durationSec strict
//   finite positive, 가짜 assetId/임의 durationMs 거부) + 주입된
//   hostAuthority.verifyAssetBinding 승인 + 실제 active wall time/연속
//   progress(seek 점프·가상시각 ended 차단) + cleanupOk + hostAuthority.
//   persistSeen의 seen persistence/host receipt 성공이 전부 필요하다.
//   hostAuthority가 없으면 game 경로는 거부하고 preview로 분리한다
//   (preview finished는 gameCompletion이 아니다).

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
  planCachePolicy,
  planFallback,
  planPreload,
  validateDeliveryReceipt,
  lookupCanonicalMasterAsset,
  isStrictPositiveDurationSec,
} from './dark_muse_video_engine_v1.js';

export const MODULE_ID = 'cinema_host_adapter_v1';
export const MODULE_VERSION = '1.1.0';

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
  deps: ['cutscene_playback_fsm_v1@1.1.0', 'dark_muse_video_engine_v1@4.7.0'],
  verification: { module: 'module-qa-only', integration: 'not-verified', device: 'not-verified' },
});

export const EXPECTED_DEPENDENCIES = deepFreeze({
  cutscene_playback_fsm_v1: { id: 'cutscene_playback_fsm_v1', version: '1.1.0', maxFadeMs: 3000 },
  dark_muse_video_engine_v1: { id: 'dark_muse_video_engine_v1', version: '4.7.0', maxFadeMs: 3000 },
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
const ASSET_ID_PATTERN = /^[a-z][a-z0-9_]{1,79}$/;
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
    check('video-plan-functions', typeof planCachePolicy === 'function'
      && typeof planFallback === 'function' && typeof planPreload === 'function');
    const cachePolicy = planCachePolicy({ templateId: 'father_flashback' });
    check('video-cache-policy-exact', cachePolicy.ok === true
      && cachePolicy.cacheKey === 'dark-muse-video-4.7.0-father_flashback'
      && cachePolicy.strategy === 'cache-first-versioned'
      && cachePolicy.evictOnVersionChange === true
      && (cachePolicy.exactCacheKey === undefined || cachePolicy.exactCacheKey === null));
    const fallbackPlan = planFallback({ templateId: 'father_flashback', errorKind: 'decode' });
    check('video-fallback-plan', fallbackPlan.ok === true
      && fallbackPlan.marksSeen === false
      && Array.isArray(fallbackPlan.show) && fallbackPlan.show.includes('poster'));
    const preloadPlan = planPreload({ templateId: 'father_flashback', network: '4g' });
    check('video-preload-plan', preloadPlan.ok === true
      && preloadPlan.preload === 'metadata-only' && preloadPlan.tier === 'mobile');
    const badReceipt = validateDeliveryReceipt({
      templateId: 'father_flashback', fileName: 'nope.mp4', checksum: 'x',
      frameSheet: true, aspect: '21:9', durationSec: 22, sizeBytes: 1,
    });
    check('video-receipt-rejects', badReceipt.ok === false
      && badReceipt.verified === false && badReceipt.applied === false);
    // 승인 master canonical exact tuple: father 20.02s / goddess 13.5s.
    const canonFather = lookupCanonicalMasterAsset({
      templateId: 'father_flashback', tier: 'mobile', codec: 'h264', container: 'mp4',
    });
    const canonGoddess = lookupCanonicalMasterAsset({
      templateId: 'goddess_descent', tier: 'mobile', codec: 'h264', container: 'mp4',
    });
    check('video-canonical-master-assets', canonFather.ok === true
      && canonFather.assetId === 'father_flashback_mobile_h264'
      && canonFather.durationSec === 20.02 && canonFather.durationMs === 20020
      && canonGoddess.ok === true
      && canonGoddess.assetId === 'goddess_descent_mobile_h264'
      && canonGoddess.durationSec === 13.5 && canonGoddess.durationMs === 13500
      && lookupCanonicalMasterAsset({
        templateId: 'opening_trailer', tier: 'mobile', codec: 'h264', container: 'mp4',
      }).ok === false
      && lookupCanonicalMasterAsset({
        templateId: 'father_flashback', tier: 'mobile', codec: 'h264', container: 'webm',
      }).ok === false);
    check('video-strict-duration-sec', isStrictPositiveDurationSec(20.02) === true
      && isStrictPositiveDurationSec('bad') === false
      && isStrictPositiveDurationSec('20.02') === false
      && isStrictPositiveDurationSec(Number.NaN) === false
      && isStrictPositiveDurationSec(Number.POSITIVE_INFINITY) === false
      && isStrictPositiveDurationSec(0) === false
      && isStrictPositiveDurationSec(-20.02) === false);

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
  'watchdogIntervalMs', 'startupTimeoutMs', 'stallTimeoutMs', 'errorPolicy', 'hostAuthority'];
const REQUEST_KEYS = ['attemptId', 'cutsceneId', 'templateId', 'assetId', 'durationMs', 'skippable',
  'fadeInMs', 'fadeOutMs', 'subtitles', 'startupTimeoutMs', 'stallTimeoutMs',
  'mode', 'assetBinding', 'restoreReceipt'];
const BINDING_KEYS=['templateId','assetId','tier','codec','container','fileName','bytes','sha256','durationSec','aspect','width','height','manifestVersion','attemptId','hashAuthority','hashVerifiedAgainstBytes'];


// 게임 경로 자산 바인딩: 승인 master canonical exact tuple만 허용한다.
// - durationSec는 strict finite positive number여야 한다. 문자열 'bad'는
//   Math.abs('bad'-20.02)=NaN이라 tolerance 비교를 우회하므로 먼저 거부한다.
// - assetId는 canonical(`${templateId}_${tier}_${codec}`)과 정확히 같아야
//   한다. prefix만 맞는 father_flashback_fake 같은 가짜 자산은 거부한다.
// - durationSec/durationMs는 승인 master exact 값(father 20.02s/20020ms,
//   goddess 13.5s/13500ms)이어야 한다. durationMs=1000 같은 임의 길이는
//   구조적 바인딩을 꾸며도 게임 경로에 들어오지 못한다.
// - 그래도 구조 검증일 뿐이다: bytes/sha256의 실제 파일 대조는 주입된
//   hostAuthority.verifyAssetBinding이 승인해야 하며, hashAuthority 문자열
//   자기주장만으로는 권위가 되지 않는다.
function validateAssetBinding(binding, templateId, assetId, durationMs, attemptId) {
  const snap = snapshotPlain(binding);
  if (!snap.ok || snap.value === null || typeof snap.value !== 'object' || Array.isArray(snap.value)) return null;
  const b = snap.value;
  if (Object.keys(b).some((k) => !BINDING_KEYS.includes(k))
    || BINDING_KEYS.some((k) => !(k in b))) return null;
  if (!isStrictPositiveDurationSec(b.durationSec)) return null;
  if (!Number.isSafeInteger(durationMs) || durationMs <= 0) return null;
  const canonical = lookupCanonicalMasterAsset({
    templateId: b.templateId, tier: b.tier, codec: b.codec, container: b.container,
  });
  if (!canonical.ok) return null;
  if (b.templateId !== templateId || b.assetId !== assetId
    || b.assetId !== canonical.assetId || b.attemptId !== attemptId) return null;
  if (b.durationSec !== canonical.durationSec || durationMs !== canonical.durationMs
    || b.aspect !== canonical.aspect || b.width !== canonical.width
    || b.height !== canonical.height || b.fileName !== canonical.fileName
    || b.manifestVersion !== canonical.manifestVersion) return null;
  if (!Number.isSafeInteger(b.bytes) || b.bytes <= 0 || b.bytes > 64*1024*1024) return null;
  // tier 비트레이트 예산(자산 런타임과 동일): 마스터 길이×상한×1.25 초과 거부.
  const budgetBytes = Math.floor(
    canonical.durationSec * canonical.maxBitrateMbps * 1e6 / 8 * 1.25);
  if (b.bytes > budgetBytes) return null;
  if (typeof b.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(b.sha256)) return null;
  if (b.hashAuthority !== 'host-file-bytes' || b.hashVerifiedAgainstBytes !== true) return null;
  return deepFreeze({ ...b, canonicalTuple: canonical.canonicalTuple });
}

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

    // 호스트 권위(선택, game 경로에서는 필수): 구조적 바인딩의 실제 파일
    // 대조와 seen persistence/host receipt를 소유한 호스트 콜백 쌍이다.
    // 동기 계약이며 thenable 반환은 fail-closed다(잠금과 동일).
    // 없으면 preview 전용 어댑터로 동작하고 game start를 거부한다.
    let hostAuthority = null;
    if (opts.hostAuthority !== undefined && opts.hostAuthority !== null) {
      const authoritySnap = snapshotTop(opts.hostAuthority,
        ['verifyAssetBinding', 'persistSeen', 'verifyRestoreReceipt'],
        ['verifyAssetBinding', 'persistSeen']);
      if (!authoritySnap
        || typeof authoritySnap.verifyAssetBinding !== 'function'
        || typeof authoritySnap.persistSeen !== 'function'
        || (authoritySnap.verifyRestoreReceipt !== undefined
          && typeof authoritySnap.verifyRestoreReceipt !== 'function')) {
        return fail('invalid-host-authority');
      }
      hostAuthority = authoritySnap;
    }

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
    let inHostAuthority = false; // 권위 콜백 재진입 start 차단
    let active = null; // 현재 시도 세션
    const usedAttemptIds = new Set();
    let callbackErrorCount = 0;
    let adapterHidden = false; // 세션 전/후에도 유지되는 마지막 visibility
    let lastSettle = null;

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

    function recordCleanup(session, error) {
      if (!session.cleanupErrors.includes(error)) session.cleanupErrors.push(error);
      if (lastSettle && lastSettle.attemptId === session.attemptId
        && lastSettle.generation === session.generation
        && !lastSettle.cleanupErrors.includes(error)) {
        lastSettle.cleanupErrors.push(error);
      }
    }

    function clearOneTimer(session, key, label) {
      // 토큰을 먼저 무효화한다: clearTimeout이 throw하거나 실제로 지우지
      // 못해도 늦은 콜백은 토큰 불일치로 차단된다.
      session.timerTokens[key] += 1;
      if (session[key] === null) return;
      const id = session[key];
      session[key] = null;
      try {
        clearTimeoutFn.call(timers, id);
      } catch {
        recordCleanup(session, `timer-clear-failed:${label}`);
      }
    }

    function clearSessionTimers(session) {
      clearOneTimer(session, 'watchdogTimer', 'watchdog');
      clearOneTimer(session, 'fadeTimer', 'fade');
    }

    // 타이머 예약 공통 경로: setTimeout throw/재진입 cancel을 세션 잔존으로
    // 남기지 않는다. 실패는 false로 반환하고 호출자가 공통 settle로 닫는다.
    function scheduleSessionTimer(session, key, label, callback, ms) {
      if (session.settled) return false;
      clearOneTimer(session, key, label);
      const token = session.timerTokens[key] + 1;
      session.timerTokens[key] = token;
      let id;
      try {
        id = setTimeoutFn.call(timers, () => {
          if (session.timerTokens[key] !== token) return; // stale 타이머 차단
          session[key] = null;
          try {
            callback();
          } catch {
            if (!session.settled) settle(session, 'error', { code: `timer-callback-failed:${label}` });
          }
        }, ms);
      } catch {
        recordCleanup(session, `timer-schedule-failed:${label}`);
        return false;
      }
      if (session.settled || session.timerTokens[key] !== token) {
        // setTimeout 안에서 재진입 cancel/skip이 settle한 뒤 등록된 타이머:
        // settle의 정리가 이 id를 보지 못했으므로 여기서 직접 되돌린다.
        session.timerTokens[key] += 1;
        try {
          clearTimeoutFn.call(timers, id);
        } catch {
          recordCleanup(session, `timer-clear-failed:${label}`);
        }
        return false;
      }
      session[key] = id;
      return true;
    }

    function releaseOneLock(session, kind) {
      try {
        const returned = lockPairs[kind].release(deepFreeze({
          kind, attemptId: session.attemptId, generation: session.generation,
        }));
        if (isThenable(returned)) {
          swallowThenable(returned);
          return `${kind}:async-release`;
        }
        if (returned === false) return `${kind}:release-refused`;
        return null;
      } catch {
        return `${kind}:release-threw`;
      }
    }

    function releaseLocks(session) {
      const errors = [];
      for (const kind of [...session.locksHeld].reverse()) {
        const error = releaseOneLock(session, kind);
        if (error) {
          errors.push(error);
          recordCleanup(session, error);
        }
      }
      session.locksHeld = [];
      return errors;
    }

    function pauseMedia(session, label) {
      try {
        const returned = mediaFns.pause.call(media);
        if (isThenable(returned)) swallowThenable(returned);
        return true;
      } catch {
        recordCleanup(session, `media-pause-failed:${label}`);
        return false;
      }
    }

    // 호스트 권위 동기 호출: throw/thenable/true 아님은 전부 거부다.
    // 콜백 안에서 start를 재진입하면 inHostAuthority로 차단한다.
    function callHostAuthority(fn, arg) {
      if (inHostAuthority) return { ok: false, value: null };
      inHostAuthority = true;
      try {
        const returned = fn(deepFreeze(arg));
        if (isThenable(returned)) {
          swallowThenable(returned);
          return { ok: false, value: null };
        }
        return { ok: true, value: returned };
      } catch {
        return { ok: false, value: null };
      } finally {
        inHostAuthority = false;
      }
    }

    // 실제 진행 표본 기록: 위치 전진이 active wall time(숨김 제외)과 함께
    // 움직일 때만 covered span으로 센다. 0초 playing 뒤 5ms 만에 20.02초
    // ended 같은 가상시각 점프는 seek로 표시되고 covered에 들어가지 않는다.
    // 뒤로 seek는 기준점만 옮긴다(다시 재생한 구간은 표본으로 다시 센다).
    function recordProgressSample(session, positionMs, rawNow) {
      const activeNowMs = rawNow - session.hiddenAccumMs;
      const last = session.lastProgressSample;
      session.progressSampleCount += 1;
      if (last !== null) {
        const deltaPosMs = positionMs - last.positionMs;
        const deltaWallMs = Math.max(0, activeNowMs - last.activeNowMs);
        if (deltaPosMs > 0) {
          session.maxProgressGapMs = Math.max(session.maxProgressGapMs, deltaPosMs);
          if (deltaPosMs <= deltaWallMs * 1.25 + 300) {
            session.coveredSpanMs += deltaPosMs;
            session.activeWallMs += Math.min(deltaWallMs, deltaPosMs * 1.25 + 300);
          } else {
            session.seekDetected = true;
            session.seekJumpCount += 1;
          }
        } else if (deltaPosMs < 0) {
          session.backwardSeekCount += 1;
        }
      }
      session.lastProgressSample = { positionMs, activeNowMs };
    }

    function timingEvidence(session) {
      const requiredSpanMs = Math.max(0,
        session.durationMs - 750 - session.startPositionMs);
      // restore segment는 끝 근처라 requiredSpan이 0이 될 수 있다. 실제
      // 재생 구간(segmentSpan)만큼의 벽시계는 그래도 흘러야 한다.
      const segmentSpanMs = Math.max(0, session.durationMs - session.startPositionMs);
      return {
        activeWallMs: Math.round(session.activeWallMs),
        coveredSpanMs: session.coveredSpanMs,
        requiredSpanMs,
        segmentSpanMs,
        progressSampleCount: session.progressSampleCount,
        maxProgressGapMs: session.maxProgressGapMs,
        seekDetected: session.seekDetected,
        seekJumpCount: session.seekJumpCount,
        backwardSeekCount: session.backwardSeekCount,
        startPositionMs: session.startPositionMs,
        durationMs: session.durationMs,
      };
    }

    // 게임 완료 판정: timing/cleanup/권위/seen persistence/host receipt가
    // 전부 성공해야 gameCompletion=true다. 하나라도 실패하면 seen을
    // 기록하지 않는다(재시도 가능) — 특히 입력 잠금 release throw 같은
    // cleanup 실패 뒤에 완료로 확정하지 않는다.
    function evaluateGameCompletion(session, outcome, cleanupErrors) {
      const timing = timingEvidence(session);
      if (session.mode !== 'game' || outcome !== 'finished') {
        return {
          gameCompletion: false,
          completionBlockedReasons: session.mode === 'preview' && outcome === 'finished'
            ? ['preview-only'] : [],
          seenPersisted: false, hostReceipt: null, timing,
        };
      }
      const reasons = [];
      // fallback(포스터/텍스트) 구간이 있었던 세션은 실제 영상 전 구간
      // 재생으로 인정하지 않는다(fallback-finished와 같은 취급).
      if (session.fallbackEntered) reasons.push('fallback-entered');
      if (session.seekDetected) reasons.push('seek-jump-detected');
      if (timing.coveredSpanMs < timing.requiredSpanMs) reasons.push('covered-span-too-short');
      if (timing.activeWallMs < timing.segmentSpanMs * 0.8) reasons.push('active-wall-time-too-short');
      const minSamples = timing.requiredSpanMs <= 1000
        ? 2 : Math.max(4, Math.ceil(timing.requiredSpanMs / 2500));
      if (timing.progressSampleCount < minSamples) reasons.push('progress-samples-too-few');
      if (timing.maxProgressGapMs > Math.max(2500, timing.requiredSpanMs / 3)) {
        reasons.push('progress-gap-too-large');
      }
      if (cleanupErrors.length > 0) reasons.push('cleanup-failed');
      if (!hostAuthority) reasons.push('host-authority-required');
      if (reasons.length > 0) {
        return {
          gameCompletion: false, completionBlockedReasons: reasons,
          seenPersisted: false, hostReceipt: null, timing,
        };
      }
      // 완료 시점에 권위를 다시 확인한다(시작 승인 뒤 철회/실패 차단).
      const reverified = callHostAuthority(hostAuthority.verifyAssetBinding, {
        attemptId: session.attemptId, generation: session.generation,
        templateId: session.templateId, assetId: session.assetId,
        assetBinding: session.assetBinding, phase: 'completion',
      });
      if (!reverified.ok || reverified.value !== true) {
        return {
          gameCompletion: false, completionBlockedReasons: ['host-authority-rejected'],
          seenPersisted: false, hostReceipt: null, timing,
        };
      }
      const persisted = callHostAuthority(hostAuthority.persistSeen, {
        attemptId: session.attemptId, generation: session.generation,
        templateId: session.templateId, assetId: session.assetId,
        assetBinding: session.assetBinding, timingEvidence: timing,
      });
      const receiptSnap = persisted.ok ? snapshotPlain(persisted.value) : { ok: false };
      const receipt = receiptSnap.ok ? receiptSnap.value : null;
      const receiptOk = receipt !== null && typeof receipt === 'object'
        && !Array.isArray(receipt)
        && Object.keys(receipt).length === 5
        && receipt.attemptId === session.attemptId
        && receipt.templateId === session.templateId
        && receipt.assetId === session.assetId
        && receipt.seenPersisted === true
        && typeof receipt.receiptId === 'string'
        && /^[A-Za-z0-9][A-Za-z0-9_:\-]{0,127}$/.test(receipt.receiptId);
      if (!receiptOk) {
        return {
          gameCompletion: false, completionBlockedReasons: ['seen-persistence-failed'],
          seenPersisted: false, hostReceipt: null, timing,
        };
      }
      return {
        gameCompletion: true, completionBlockedReasons: [],
        seenPersisted: true, hostReceipt: deepFreeze({ ...receipt }), timing,
      };
    }

    // settle 정확히 1회: 정리(리스너/타이머/일시정지/잠금)를 전부 시도하고,
    // 정리 실패는 cleanupErrors로 노출한 뒤에야 resolve한다. 어느 단계가
    // throw해도 active/소유권 해제와 resolve는 finally 경로로 보장한다.
    function settle(session, outcome, detail = {}) {
      if (session.settled) return false;
      session.settled = true;
      session.settling = true;
      session.outcome = outcome;
      let lockReleaseErrors = [];
      let projection = null;
      try {
        clearSessionTimers(session);
        for (const [type, handler] of [...session.listeners]) {
          try {
            const returned = mediaFns.removeEventListener.call(media, type, handler);
            if (returned === false) recordCleanup(session, `listener-remove-refused:${type}`);
          } catch {
            recordCleanup(session, `listener-remove-failed:${type}`);
          }
        }
        session.listeners = [];
        if (session.visibilityHandler) {
          const handler = session.visibilityHandler;
          session.visibilityHandler = null;
          try {
            const returned = visibility.remove.call(visibility.source, 'visibilitychange', handler);
            if (returned === false) recordCleanup(session, 'listener-remove-refused:visibilitychange');
          } catch {
            recordCleanup(session, 'listener-remove-failed:visibilitychange');
          }
        }
        if (outcome !== 'finished' && outcome !== 'fallback-finished') {
          pauseMedia(session, 'settle');
        }
        lockReleaseErrors = releaseLocks(session);
        try {
          projection = getPlaybackProjection(session.fsmState, session.lastFsmAtMs);
        } catch {
          recordCleanup(session, 'projection-failed');
        }
      } finally {
        if (active === session) active = null;
        ownedMedia.delete(media);
        session.settling = false;
      }
      const cleanupErrors = [...session.cleanupErrors];
      const completion = evaluateGameCompletion(session, outcome, cleanupErrors);
      const completionBlocked = session.mode === 'game' && outcome === 'finished'
        && !completion.gameCompletion;
      const result = deepFreeze({
        ...detail,
        ...(completionBlocked && typeof detail.code !== 'string'
          ? { code: 'game-completion-blocked' } : {}),
        ok: outcome !== 'error' && cleanupErrors.length === 0 && !completionBlocked,
        outcome,
        attemptId: session.attemptId,
        generation: session.generation,
        cutsceneId: session.cutsceneId,
        templateId: session.templateId,
        assetId: session.assetId,
        fsmStatus: session.fsmState.status,
        fsmOutcome: session.fsmState.outcome,
        positionMs: projection && projection.ok ? projection.positionMs : null,
        lastPositionMs: session.lastPositionMs,
        startPositionMs: session.startPositionMs,
        playedSpanMs: Math.max(0, session.lastPositionMs - session.startPositionMs),
        mode: session.mode,
        previewOnly: session.mode === 'preview',
        gameCompletion: completion.gameCompletion,
        completionBlockedReasons: completion.completionBlockedReasons,
        seenPersisted: completion.seenPersisted,
        hostReceipt: completion.hostReceipt,
        timingEvidence: completion.timing,
        assetBinding: session.assetBinding,
        completionEvidence: session.restoreReceipt ? 'restore-receipt+played-segment' : 'played-segment',
        playbackConfirmed: session.playbackConfirmed,
        spuriousEventCount: session.spuriousEventCount,
        fallbackReason: session.fallbackReason,
        stallCount: session.stallCount,
        hiddenCount: session.hiddenCount,
        lockReleaseErrors,
        cleanupErrors,
        cleanupOk: cleanupErrors.length === 0,
        callbackErrorCount,
        verified: false,
        applied: false,
      });
      session.settleResult = result;
      lastSettle = {
        attemptId: session.attemptId,
        generation: session.generation,
        outcome,
        code: typeof detail.code === 'string' ? detail.code : null,
        cleanupErrors: [...cleanupErrors],
      };
      emit(session, 'settled', { outcome, cleanupErrors: [...cleanupErrors] });
      session.resolve(result);
      return true;
    }

    function isCurrent(session) {
      return !session.settled && active === session
        && session.generation === generation;
    }

    // fade_out 단계를 주입 타이머로 기다린 뒤 settle한다. 재예약 throw도
    // 공통 settle(error)로 닫아 fade 대기에 세션이 갇히지 않는다.
    function scheduleFadeSettle(session, outcome) {
      if (session.settled) return false;
      if (session.fadeScheduled) return true;
      try {
        const rawNow = readClock();
        if (rawNow === null) { settle(session, 'error', { code: 'clock-failed' }); return false; }
        const atMs = fsmNow(session, rawNow);
        const phaseEnds = session.fsmState.phaseEndsAtMs;
        // 미디어 타임라인이 벽시계보다 앞서 끝난 경우(ended 조기 도착)에도
        // fade 대기는 설정된 fade 길이를 넘지 않는다.
        const waitMs = phaseEnds === null ? 0
          : Math.min(session.fadeOutMs, Math.max(0, phaseEnds - atMs));
        if (waitMs === 0) {
          if (session.fsmState.status === 'fading_out') applyFsm(session, 'tick', atMs);
          if (!session.settled) settle(session, outcome);
          return true;
        }
        session.fadeScheduled = true;
        clearSessionTimers(session);
        const scheduled = scheduleSessionTimer(session, 'fadeTimer', 'fade', () => {
          if (!isCurrent(session)) return;
          const now = readClock();
          if (now === null) { settle(session, 'error', { code: 'clock-failed' }); return; }
          const ends = session.fsmState.phaseEndsAtMs;
          const tickAt = ends === null
            ? fsmNow(session, now) : Math.max(fsmNow(session, now), ends);
          applyFsm(session, 'tick', tickAt);
          if (!session.settled) settle(session, outcome);
        }, waitMs);
        if (!scheduled && !session.settled) {
          settle(session, 'error', { code: 'timer-schedule-failed:fade' });
          return false;
        }
        return scheduled;
      } catch {
        if (!session.settled) settle(session, 'error', { code: 'fade-schedule-failed' });
        return false;
      }
    }

    function enterFallback(session, reason, code) {
      if (session.settled || session.fsmState.status === 'fallback') return;
      session.playbackConfirmed = false;
      try {
        if (errorPolicy === 'settle-error') {
          session.fallbackReason = reason;
          settle(session, 'error', { code, reason });
          return;
        }
        const rawNow = readClock();
        if (rawNow === null) { settle(session, 'error', { code: 'clock-failed' }); return; }
        const atMs = fsmNow(session, rawNow);
        const result = applyFsm(session, 'media_error', atMs, reason);
        if (session.settled) return; // fsm-effect 재진입 cancel
        if (result.ok && session.fsmState.status === 'fallback') {
          session.fallbackReason = reason;
          session.fallbackEntered = true;
          session.fallbackActive = true;
          session.fallbackPositionMs = session.lastPositionMs;
          emit(session, 'fallback', { reason, code });
          if (session.settled) return;
          pauseMedia(session, 'fallback');
        } else if (session.fsmState.status === 'completed'
          || session.fsmState.status === 'fading_out') {
          scheduleFadeSettle(session, session.fallbackActive ? 'fallback-finished' : 'finished');
        } else {
          settle(session, 'error', { code, reason });
        }
      } catch {
        if (!session.settled) settle(session, 'error', { code: 'fallback-failed', reason });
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

    function mediaSourceValue() {
      const currentSrc = safeRead(media, 'currentSrc');
      if (!currentSrc.ok) return undefined;
      if (typeof currentSrc.value === 'string' && currentSrc.value.length > 0) {
        return currentSrc.value;
      }
      const src = safeRead(media, 'src');
      if (!src.ok) return undefined;
      return typeof src.value === 'string' && src.value.length > 0 ? src.value : null;
    }

    // 이벤트가 현재 세션/자산/소스의 것인지 검증한다. 이전 소스의 늦은
    // 이벤트는 핸들러 캡처(attempt+generation), 소스 문자열, 자산 ID 중
    // 하나라도 어긋나면 현재 세션에 닿지 않는다.
    function eventIdentityOk(session, event) {
      const source = mediaSourceValue();
      if (source === undefined) return false;
      if (session.mediaSource !== null && source !== null && source !== session.mediaSource) {
        return false;
      }
      if (session.mediaSource === null && source !== null) session.mediaSource = source;
      const mediaAsset = safeRead(media, 'assetId');
      if (mediaAsset.ok && typeof mediaAsset.value === 'string' && session.assetId !== null
        && mediaAsset.value !== session.assetId) return false;
      if (event !== null && (typeof event === 'object' || typeof event === 'function')) {
        const fields = [
          ['attemptId', session.attemptId],
          ['generation', session.generation],
          ['assetId', session.assetId],
          ['templateId', session.templateId],
          ['source', session.mediaSource],
          ['currentSrc', session.mediaSource],
        ];
        for (const [key, expected] of fields) {
          const read = safeRead(event, key);
          if (!read.ok) return false;
          if (read.value !== undefined && expected !== null && read.value !== expected) return false;
          if (read.value !== undefined && expected === null && key === 'assetId') return false;
        }
      }
      return true;
    }

    function spurious(session, type, reason) {
      session.spuriousEventCount += 1;
      emit(session, 'spurious-media-event', { mediaType: type, reason });
    }

    function noteProgress(session, rawNow) {
      session.lastProgressRawMs = rawNow;
      session.startedPlaying = true;
      session.playbackConfirmed = true;
      session.confirmedPlaySeq = session.playSeq;
      session.stalled = false;
    }

    // ended 이벤트만으로 종료를 확정하지 않는다: ended 플래그, 실제 위치가
    // 끝 근처, 이 세션에서 확인된 재생 진행이 모두 있어야 한다.
    function actualEndedPositionMs(session) {
      const endedRead = safeRead(media, 'ended');
      if (!endedRead.ok || endedRead.value !== true) return null;
      const errorRead = safeRead(media, 'error');
      if (!errorRead.ok || (errorRead.value !== null && errorRead.value !== undefined)) return null;
      const positionMs = readMediaPositionMs(session);
      if (typeof positionMs !== 'number') return null;
      if (positionMs < session.durationMs - 750) return null;
      if (!session.startedPlaying) return null;
      // 완료 증거는 현재 timestamp가 아니라 이 세션의 실진행 구간이다.
      // restore receipt가 있으면 그 구간부터, 없으면 처음부터 끝 근처까지
      // 실제로 전진한 span이 있어야 한다(19.95s에서 시작해 0.07s만 재생 금지).
      const spanMs = positionMs - session.startPositionMs;
      const requiredSpanMs = session.durationMs - 750 - session.startPositionMs;
      if (spanMs < requiredSpanMs) return null;
      return positionMs;
    }

    function finishFromActualEnded(session) {
      const positionMs = actualEndedPositionMs(session);
      if (positionMs === null) return false;
      const rawNow = readClock();
      if (rawNow !== null) recordProgressSample(session, positionMs, rawNow);
      session.lastPositionMs = Math.max(session.lastPositionMs, positionMs);
      const endAtMs = session.startedFsmAtMs + session.fadeInMs + session.durationMs;
      const atMs = Math.max(session.lastFsmAtMs, endAtMs);
      applyFsm(session, 'tick', atMs);
      if (session.settled) return true;
      if (session.fsmState.status === 'fading_out'
        || session.fsmState.status === 'completed') {
        scheduleFadeSettle(session, session.fallbackActive ? 'fallback-finished' : 'finished');
      } else {
        settle(session, 'error', { code: 'ended-before-fsm-complete' });
      }
      return true;
    }

    function watchdogTick(session) {
      if (!isCurrent(session)) return;
      try {
        const rawNow = readClock();
        if (rawNow === null) { settle(session, 'error', { code: 'clock-failed' }); return; }
        const atMs = fsmNow(session, rawNow);
        const status = session.fsmState.status;

        if (status === 'fading_out') {
          scheduleFadeSettle(session,
            session.fallbackActive && session.fsmState.outcome === 'finished'
              ? 'fallback-finished' : session.fsmState.outcome);
          return;
        }
        if (status === 'completed') {
          settle(session, session.fallbackActive && session.fsmState.outcome === 'finished'
            ? 'fallback-finished' : session.fsmState.outcome);
          return;
        }
        // ended 이벤트를 놓쳤어도 실제 종료 상태가 확인되면 닫는다.
        if (session.hiddenSinceRawMs === null && finishFromActualEnded(session)) return;
        if (session.settled) return;

        // fade_in/fallback은 벽시계 타임라인이 정본이라 watchdog tick으로
        // 진행한다. playing 중에는 미디어 위치(timeupdate/ended)가 정본이며,
        // 벽시계만으로 finished를 만들지 않는다(정지 시 아래 stall 판정).
        if (status === 'fading_in' || status === 'fallback') {
          const ticked = applyFsm(session, 'tick', atMs);
          if (session.settled) return;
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
            if (session.settled) return;
            enterFallback(session, 'load_timeout', 'watchdog-stall');
            if (session.settled) return;
          }
        }
        const scheduled = scheduleSessionTimer(session, 'watchdogTimer', 'watchdog',
          () => watchdogTick(session), watchdogIntervalMs);
        if (!scheduled && !session.settled) {
          settle(session, 'error', { code: 'timer-schedule-failed:watchdog' });
        }
      } catch {
        if (!session.settled) settle(session, 'error', { code: 'watchdog-failed' });
      }
    }

    function recoverFromFallback(session, rawNow) {
      if (session.fsmState.status !== 'fallback') return true;
      const recovered = applyFsm(session, 'media_recovered', fsmNow(session, rawNow));
      if (session.settled) return false;
      if (recovered.ok) {
        session.fallbackReason = null;
        session.fallbackActive = false;
        emit(session, 'recovered', {});
      }
      return !session.settled;
    }

    function handleMediaEvent(session, type, event) {
      if (!isCurrent(session)) return; // 늦은 콜백 차단
      try {
        if (!eventIdentityOk(session, event)) {
          spurious(session, type, 'stale-source-or-identity');
          return;
        }
        const rawNow = readClock();
        if (rawNow === null) { settle(session, 'error', { code: 'clock-failed' }); return; }
        emit(session, `media-${type}`, {});
        if (!isCurrent(session)) return; // onEvent 재진입 cancel/skip 차단

        // 숨김 중 재생 신호는 확정하지 않는다. 복귀 시 실제 상태를 다시
        // 확인하고 play를 재요청한 뒤 playing/timeupdate로만 확정한다.
        if (session.hiddenSinceRawMs !== null && type !== 'error') {
          spurious(session, type, 'hidden');
          return;
        }

        if (type === 'error') {
          const errorRead = safeRead(media, 'error');
          if (!errorRead.ok) {
            enterFallback(session, 'media_error', 'media-read-failed');
            return;
          }
          if (errorRead.value === null || errorRead.value === undefined) {
            spurious(session, type, 'error-without-media-error');
            return;
          }
          session.playbackConfirmed = false;
          enterFallback(session, mapMediaErrorReason(media), 'media-error');
          return;
        }
        if (type === 'ended') {
          if (!finishFromActualEnded(session)) {
            const endedRead = safeRead(media, 'ended');
            spurious(session, type, !endedRead.ok || endedRead.value !== true
              ? 'ended-flag-false' : 'ended-not-at-actual-end');
          }
          return;
        }
        if (type === 'waiting' || type === 'stalled') {
          session.stalled = true;
          session.playbackConfirmed = false;
          session.stallCount += 1;
          // 즉시 오류로 만들지 않는다: watchdog가 stallTimeoutMs를 재고 판정.
          return;
        }
        if (type === 'play') {
          session.playEventSeen = true; // play 이벤트만으로 재생 확정 금지
          return;
        }
        if (type === 'playing' || type === 'timeupdate') {
          const pausedRead = safeRead(media, 'paused');
          if (!pausedRead.ok || pausedRead.value !== false) {
            spurious(session, type, 'not-actually-playing');
            return;
          }
          const errorRead = safeRead(media, 'error');
          if (!errorRead.ok || (errorRead.value !== null && errorRead.value !== undefined)) {
            enterFallback(session, mapMediaErrorReason(media), 'media-error-state');
            return;
          }
          const positionMs = readMediaPositionMs(session);
          if (positionMs === null) {
            enterFallback(session, 'media_error', 'media-read-failed');
            return;
          }
          if (positionMs === 'duration-mismatch') {
            enterFallback(session, 'unsupported_format', 'duration-mismatch');
            return;
          }
          if (type === 'timeupdate' && positionMs <= session.lastPositionMs
            && session.startedPlaying) {
            // 위치가 전진하지 않은 timeupdate는 진행 증거가 아니다.
            if (positionMs >= session.durationMs - 750
              && session.lastPositionMs >= session.durationMs - 750) {
              // 이미 끝 위치를 확인한 경우에만 FSM 종료를 닫는다.
            } else {
              return;
            }
          }
          noteProgress(session, rawNow);
          recordProgressSample(session, positionMs, rawNow);
          session.lastPositionMs = Math.max(session.lastPositionMs, positionMs);
          if (!recoverFromFallback(session, rawNow)) return;
          // playing도 실제 위치를 FSM에 동기화한다(seek 재진입 위치 반영).
          // FSM 시각은 미디어 위치 기준으로 전진시킨다(벽시계와 이중 진행 금지).
          const mediaAtMs = session.startedFsmAtMs + session.fadeInMs + positionMs;
          const atMs = Math.max(session.lastFsmAtMs, mediaAtMs);
          applyFsm(session, 'tick', atMs);
          if (session.settled) return;
          if (session.fsmState.status === 'fading_out'
            || session.fsmState.status === 'completed') {
            scheduleFadeSettle(session,
              session.fallbackActive && session.fsmState.outcome === 'finished'
                ? 'fallback-finished' : session.fsmState.outcome);
          }
        }
      } catch {
        if (!session.settled) settle(session, 'error', { code: 'media-event-failed' });
      }
    }

    function handleVisibility(session, hidden) {
      if (!isCurrent(session)) return fail('not-active');
      if (typeof hidden !== 'boolean') return fail('invalid-visibility');
      const rawNow = readClock();
      if (rawNow === null) { settle(session, 'error', { code: 'clock-failed' }); return fail('clock-failed'); }
      adapterHidden = hidden;
      if (hidden && session.hiddenSinceRawMs === null) {
        session.hiddenSinceRawMs = rawNow;
        session.hiddenCount += 1;
        session.playbackConfirmed = false;
        // 재생 전(playing 확정 전)에 숨겨져도 복귀 시 play를 재요청한다.
        session.wasPlayingBeforeHidden = session.fsmState.status !== 'fallback'
          && session.fsmState.status !== 'completed'
          && session.fsmState.status !== 'fading_out'
          && (session.startedPlaying || session.playRequested);
        pauseMedia(session, 'hidden');
        if (!session.settled) emit(session, 'hidden', {});
      } else if (!hidden && session.hiddenSinceRawMs !== null) {
        session.hiddenAccumMs += rawNow - session.hiddenSinceRawMs;
        session.hiddenSinceRawMs = null;
        session.lastProgressRawMs = rawNow; // 복귀 직후 watchdog 오판 방지
        emit(session, 'visible', {});
        if (session.settled) {
          return deepFreeze({
            ok: false, code: 'settled-during-visibility', hidden,
            cleanupErrors: [...session.cleanupErrors], verified: false, applied: false,
          });
        }
        // 숨김 중 실제로 끝난 경우 play 재요청으로 되감지 않고 종료로 닫는다.
        if (finishFromActualEnded(session)) {
          return deepFreeze({ ok: true, hidden, verified: false, applied: false });
        }
        if (session.wasPlayingBeforeHidden && !session.settled) {
          session.wasPlayingBeforeHidden = false;
          callPlay(session); // 확정은 이후 playing/timeupdate 실제 진행으로만
        }
      }
      return deepFreeze({
        ok: session.cleanupErrors.length === 0,
        ...(session.cleanupErrors.length > 0 ? { code: 'cleanup-failed' } : {}),
        hidden,
        playbackConfirmed: session.playbackConfirmed,
        cleanupErrors: [...session.cleanupErrors],
        verified: false,
        applied: false,
      });
    }

    function callPlay(session) {
      if (session.settled || session.hiddenSinceRawMs !== null) return false;
      session.playRequested = true;
      session.playbackConfirmed = false;
      session.playSeq += 1;
      const playSeq = session.playSeq;
      let returned;
      try {
        returned = mediaFns.play.call(media);
      } catch {
        if (session.settled) {
          pauseMedia(session, 'late-play');
          return false;
        }
        enterFallback(session, 'media_error', 'play-threw');
        return false;
      }
      if (session.settled) {
        // play() 안 재진입 cancel 뒤 실제로 재생이 시작됐을 수 있어 되돌린다.
        if (isThenable(returned)) swallowThenable(returned);
        pauseMedia(session, 'late-play');
        return false;
      }
      if (returned === undefined || returned === null) return true; // 구형 호스트 허용
      if (!isThenable(returned)) {
        enterFallback(session, 'media_error', 'play-invalid-return');
        return false;
      }
      // 핸들러를 즉시 붙여 unhandled rejection을 막고, 늦은 완료는 차단한다.
      // Promise resolve는 재생 확정이 아니다(playing/timeupdate만 확정).
      try {
        returned.then(
          () => { if (isCurrent(session)) emit(session, 'play-promise-resolved', {}); },
          (error) => {
            if (!isCurrent(session)) return; // skip/cancel 뒤 늦은 거부 무시
            if (session.playSeq !== playSeq) return; // 이전 play 요청의 늦은 거부
            if (session.confirmedPlaySeq === playSeq) return; // 이미 실제 진행 확인됨
            if (session.hiddenSinceRawMs !== null) return; // 복귀 시 재요청한다
            enterFallback(session, mapPlayRejectionReason(error), 'play-rejected');
          },
        );
      } catch {
        if (!session.settled) enterFallback(session, 'media_error', 'play-then-threw');
        return false;
      }
      return true;
    }

    function start(request) {
      let session = null;
      let promise = null;
      const handle = () => deepFreeze({
        ok: true,
        attemptId: session.attemptId,
        generation: session.generation,
        assetId: session.assetId,
        promise,
        verified: false,
        applied: false,
      });
      try {
        if (disposed) return fail('disposed');
        if (inHostAuthority) return fail('reentrant-host-authority');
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
        const assetId = req.assetId === undefined ? null : req.assetId;
        if (assetId !== null && (typeof assetId !== 'string' || !ASSET_ID_PATTERN.test(assetId))) {
          return fail('invalid-asset-id');
        }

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
        if (assetId !== null && templateId !== null && !assetId.startsWith(`${templateId}_`)) {
          return fail('asset-template-mismatch');
        }
        const mode = req.mode === undefined ? (templateId ? 'game' : 'preview') : req.mode;
        if (mode !== 'game' && mode !== 'preview') return fail('invalid-mode');
        let assetBinding = null;
        if (mode === 'game') {
          if (!templateId || assetId === null) return fail('asset-binding-required');
          assetBinding = validateAssetBinding(req.assetBinding, templateId, assetId,
            req.durationMs, req.attemptId);
          if (!assetBinding) return fail('asset-binding-mismatch');
          // 구조적 바인딩은 권위가 아니다: 호스트 권위가 없으면 game 경로를
          // 거부한다(preview로만 분리). attemptId는 소비하지 않는다.
          if (!hostAuthority) return fail('host-authority-required');
          const verified = callHostAuthority(hostAuthority.verifyAssetBinding, {
            attemptId: req.attemptId, templateId, assetId,
            assetBinding, phase: 'start',
          });
          if (!verified.ok || verified.value !== true) {
            return fail('host-authority-rejected');
          }
        } else if (req.assetBinding !== undefined) return fail('preview-binding-forbidden');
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

        // hidden 시작 거부: 잠금/리스너/play 없이 거부하고 attemptId도
        // 소비하지 않는다. 복귀(notifyVisibility(false)/소스 visible) 뒤
        // 같은 attemptId로 다시 시작할 수 있다.
        let hiddenAtStart = adapterHidden;
        if (visibility) {
          const hiddenRead = safeRead(visibility.source, 'hidden');
          if (!hiddenRead.ok || typeof hiddenRead.value !== 'boolean') {
            return fail('visibility-read-failed');
          }
          hiddenAtStart = hiddenRead.value;
          adapterHidden = hiddenRead.value;
        }
        if (hiddenAtStart) return fail('hidden-at-start');

        // 이전 소스/세션 상태가 새 세션으로 새지 않게 시작 상태를 검증한다.
        // 호스트는 재시작 전에 media를 reset/seek하고 error를 지워야 한다.
        const endedRead = safeRead(media, 'ended');
        if (!endedRead.ok || typeof endedRead.value !== 'boolean') return fail('invalid-media-state');
        if (endedRead.value) return fail('media-ended-at-start');
        const errorRead = safeRead(media, 'error');
        if (!errorRead.ok) return fail('invalid-media-state');
        if (errorRead.value !== null && errorRead.value !== undefined) {
          return fail('media-error-at-start');
        }
        const mediaAssetRead = safeRead(media, 'assetId');
        if (assetId !== null && mediaAssetRead.ok
          && typeof mediaAssetRead.value === 'string'
          && mediaAssetRead.value !== assetId) return fail('asset-mismatch');
        const mediaSource = mediaSourceValue();
        if (mediaSource === undefined) return fail('invalid-media-state');
        const startPosRead = safeRead(media, 'currentTime');
        if (!startPosRead.ok || typeof startPosRead.value !== 'number'
          || !Number.isFinite(startPosRead.value) || startPosRead.value < 0) {
          return fail('invalid-media-state');
        }
        const startPositionMs = Math.round(startPosRead.value * 1000);
        let restoreReceipt = null;
        if (startPositionMs > 250) {
          const rs = snapshotPlain(req.restoreReceipt);
          const r = rs.ok ? rs.value : null;
          if (!r || typeof r !== 'object' || Array.isArray(r)
            || Object.keys(r).some((k) => !['attemptId','assetId','positionMs','reason'].includes(k))
            || r.attemptId !== req.attemptId || r.assetId !== assetId
            || r.reason !== 'approved-restore'
            || !Number.isSafeInteger(r.positionMs)
            || Math.abs(r.positionMs - startPositionMs) > 250) {
            return fail('media-not-reset-at-start');
          }
          restoreReceipt = deepFreeze({ ...r });
          // restore 영수증 자기주장만으로 중간 구간을 건너뛴 게임 완료를
          // 인정하지 않는다: game 경로는 호스트 권위 확인이 필요하다.
          // (재생 구간 timing은 restore 위치부터의 segment로 판정한다.)
          if (mode === 'game') {
            if (!hostAuthority
              || typeof hostAuthority.verifyRestoreReceipt !== 'function') {
              return fail('restore-authority-required');
            }
            const restoreVerified = callHostAuthority(
              hostAuthority.verifyRestoreReceipt, {
                attemptId: req.attemptId, templateId, assetId,
                restoreReceipt, assetBinding,
              });
            if (!restoreVerified.ok || restoreVerified.value !== true) {
              return fail('restore-authority-rejected');
            }
          }
        } else if (req.restoreReceipt !== undefined) return fail('restore-receipt-unneeded');

        generation += 1;
        usedAttemptIds.add(req.attemptId);
        session = {
          attemptId: req.attemptId,
          generation,
          cutsceneId,
          templateId,
          assetId,
          mediaSource,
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
          lastPositionMs: startPositionMs,
          startPositionMs,
          mode,
          assetBinding,
          restoreReceipt,
          progressSampleCount: 0,
          coveredSpanMs: 0,
          activeWallMs: 0,
          maxProgressGapMs: 0,
          seekDetected: false,
          seekJumpCount: 0,
          backwardSeekCount: 0,
          lastProgressSample: null,
          startedPlaying: false,
          playbackConfirmed: false,
          playRequested: false,
          playSeq: 0,
          confirmedPlaySeq: 0,
          playEventSeen: false,
          stalled: false,
          stallCount: 0,
          spuriousEventCount: 0,
          hiddenCount: 0,
          hiddenSinceRawMs: null,
          hiddenAccumMs: 0,
          wasPlayingBeforeHidden: false,
          fallbackEntered: false,
          fallbackActive: false,
          fallbackReason: null,
          fallbackPositionMs: 0,
          locksHeld: [],
          listeners: [],
          visibilityHandler: null,
          watchdogTimer: null,
          fadeTimer: null,
          timerTokens: { watchdogTimer: 0, fadeTimer: 0 },
          fadeScheduled: false,
          cleanupErrors: [],
          settled: false,
          settling: false,
          outcome: null,
          settleResult: null,
          resolve: null,
        };
        promise = new Promise((resolve) => { session.resolve = resolve; });
        active = session;
        ownedMedia.add(media);

        // 잠금 획득: 실패하면 부분 획득을 되돌리고 재생 없이 종료한다.
        // acquire 안에서 재진입 cancel/skip/dispose가 settle한 뒤 성공이
        // 돌아오면, 늦게 획득한 잠금은 session owner 재확인 후 즉시
        // 롤백한다(취소 promise는 이미 settle됐으므로 오류는 스냅샷의
        // lastCleanupErrors로 노출한다).
        for (const kind of LOCK_KINDS) {
          if (!lockPairs[kind]) continue;
          let acquired;
          try {
            acquired = lockPairs[kind].acquire(deepFreeze({
              kind, attemptId: session.attemptId, generation: session.generation,
              cutsceneId, templateId, assetId,
            }));
          } catch {
            if (!session.settled) settle(session, 'error', { code: `lock-acquire-threw:${kind}` });
            return handle();
          }
          if (isThenable(acquired)) swallowThenable(acquired);
          if (session.settled || active !== session) {
            if (!isThenable(acquired) && acquired !== false) {
              const rollbackError = releaseOneLock(session, kind);
              if (rollbackError) recordCleanup(session, rollbackError);
            }
            return handle();
          }
          if (isThenable(acquired) || acquired === false) {
            settle(session, 'error', {
              code: isThenable(acquired) ? `lock-acquire-async:${kind}` : `lock-acquire-refused:${kind}`,
            });
            return handle();
          }
          session.locksHeld.push(kind);
        }

        // 리스너 연결: 등록 전에 목록에 넣어, add가 등록 후 throw하거나
        // 안에서 재진입 settle해도 제거 시도가 빠지지 않게 한다.
        try {
          for (const type of MEDIA_EVENTS) {
            const handler = (event) => handleMediaEvent(session, type, event);
            session.listeners.push([type, handler]);
            mediaFns.addEventListener.call(media, type, handler);
            if (session.settled) {
              // settle의 제거가 실제 등록보다 먼저 일어났을 수 있어 재제거.
              try {
                const returned = mediaFns.removeEventListener.call(media, type, handler);
                if (returned === false) recordCleanup(session, `listener-remove-refused:${type}`);
              } catch {
                recordCleanup(session, `listener-remove-failed:${type}`);
              }
              return handle();
            }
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
            session.visibilityHandler = handler;
            visibility.add.call(visibility.source, 'visibilitychange', handler);
            if (session.settled) {
              try {
                const returned = visibility.remove.call(
                  visibility.source, 'visibilitychange', handler);
                if (returned === false) {
                  recordCleanup(session, 'listener-remove-refused:visibilitychange');
                }
              } catch {
                recordCleanup(session, 'listener-remove-failed:visibilitychange');
              }
              return handle();
            }
          }
        } catch {
          if (!session.settled) settle(session, 'error', { code: 'listener-attach-failed' });
          return handle();
        }

        const played = applyFsm(session, 'play', session.startedFsmAtMs);
        if (session.settled) return handle();
        if (!played.ok) {
          settle(session, 'error', { code: 'fsm-play-failed' });
          return handle();
        }
        emit(session, 'started', { cutsceneId, templateId, assetId });
        if (session.settled) return handle();
        const scheduled = scheduleSessionTimer(session, 'watchdogTimer', 'watchdog',
          () => watchdogTick(session), watchdogIntervalMs);
        if (!scheduled) {
          if (!session.settled) {
            settle(session, 'error', { code: 'timer-schedule-failed:watchdog' });
          }
          return handle();
        }
        callPlay(session);
        return handle();
      } catch {
        // 세션이 만들어진 뒤의 예외는 invalid-request로 숨기지 않고
        // 공통 settle로 정리한다(active/lock/listener 잔존 금지).
        if (session && !session.settled) {
          settle(session, 'error', { code: 'start-failed' });
          return handle();
        }
        if (session) return handle();
        return fail('invalid-request');
      }
    }

    function operationResult(session, accepted) {
      const cleanupErrors = [...session.cleanupErrors];
      const settledError = session.settled && session.outcome === 'error';
      return deepFreeze({
        ok: accepted && !settledError && cleanupErrors.length === 0,
        ...(settledError
          ? { code: session.settleResult && session.settleResult.code
            ? session.settleResult.code : 'settled-error' }
          : cleanupErrors.length > 0 ? { code: 'cleanup-failed' } : {}),
        attemptId: session.attemptId,
        generation: session.generation,
        outcome: session.outcome,
        cleanupErrors,
        cleanupOk: cleanupErrors.length === 0,
        verified: false,
        applied: false,
      });
    }

    function skip() {
      const session = active;
      try {
        if (!session || session.settled) return fail('not-active');
        if (!session.skippable) return fail('skip-not-allowed');
        const rawNow = readClock();
        if (rawNow === null) {
          settle(session, 'error', { code: 'clock-failed' });
          return operationResult(session, false);
        }
        const result = applyFsm(session, 'skip', fsmNow(session, rawNow));
        if (session.settled) return operationResult(session, true);
        if (!result.ok) return fail(result.code || 'skip-rejected');
        pauseMedia(session, 'skip');
        if (!session.settled) emit(session, 'skip-requested', {});
        if (session.settled) return operationResult(session, true);
        if (session.fsmState.status === 'completed') settle(session, 'skipped');
        else scheduleFadeSettle(session, 'skipped');
        return operationResult(session, true);
      } catch {
        if (session && !session.settled) settle(session, 'error', { code: 'skip-failed' });
        return session ? operationResult(session, false) : fail('skip-failed');
      }
    }

    function cancel(reason = 'cancelled-by-host') {
      const session = active;
      try {
        if (!session || session.settled) return fail('not-active');
        if (typeof reason !== 'string' || reason.length === 0 || reason.length > 80) {
          return fail('invalid-cancel-reason');
        }
        // cancel은 FSM 전이가 아니다: 완료로 위조하지 않고 별도 outcome으로 닫는다.
        settle(session, 'cancelled', { code: reason });
        return operationResult(session, true);
      } catch {
        if (session && !session.settled) settle(session, 'error', { code: 'cancel-failed' });
        return session ? operationResult(session, false) : fail('cancel-failed');
      }
    }

    function notifyVisibility(hidden) {
      if (typeof hidden !== 'boolean') return fail('invalid-visibility');
      const session = active;
      if (!session || session.settled) {
        // 세션 전 visibility도 기억한다: hidden이면 다음 start를 거부한다.
        adapterHidden = hidden;
        return deepFreeze({
          ok: true, active: false, hidden, verified: false, applied: false,
        });
      }
      return handleVisibility(session, hidden);
    }

    function getSnapshot() {
      try {
        const session = active;
        if (!session) {
          return deepFreeze({
            ok: true,
            active: false,
            disposed,
            generation,
            hidden: adapterHidden,
            lastOutcome: lastSettle ? lastSettle.outcome : null,
            lastAttemptId: lastSettle ? lastSettle.attemptId : null,
            lastGeneration: lastSettle ? lastSettle.generation : null,
            lastCode: lastSettle ? lastSettle.code : null,
            lastCleanupErrors: lastSettle ? [...lastSettle.cleanupErrors] : [],
            cleanupOk: !lastSettle || lastSettle.cleanupErrors.length === 0,
            verified: false,
            applied: false,
          });
        }
        const rawNow = readClock();
        const atMs = rawNow === null ? session.lastFsmAtMs : fsmNow(session, rawNow);
        const projection = getPlaybackProjection(session.fsmState, atMs);
        return deepFreeze({
          ok: true,
          active: true,
          settling: session.settling,
          disposed,
          attemptId: session.attemptId,
          generation: session.generation,
          cutsceneId: session.cutsceneId,
          templateId: session.templateId,
          assetId: session.assetId,
          fsmStatus: session.fsmState.status,
          positionMs: projection.ok ? projection.positionMs : null,
          lastPositionMs: session.lastPositionMs,
          playbackConfirmed: session.playbackConfirmed,
          startedPlaying: session.startedPlaying,
          timingEvidence: timingEvidence(session),
          spuriousEventCount: session.spuriousEventCount,
          activeSubtitle: projection.ok ? projection.activeSubtitle : null,
          subtitleFont: projection.ok ? projection.subtitleFont : null,
          stalled: session.stalled,
          hidden: session.hiddenSinceRawMs !== null,
          fallbackReason: session.fallbackReason,
          locksHeld: [...session.locksHeld],
          cleanupErrors: [...session.cleanupErrors],
          cleanupOk: session.cleanupErrors.length === 0,
          verified: false,
          applied: false,
        });
      } catch {
        return fail('snapshot-failed');
      }
    }

    function dispose() {
      const session = active;
      try {
        if (disposed) {
          return deepFreeze({
            ok: !lastSettle || lastSettle.cleanupErrors.length === 0,
            alreadyDisposed: true,
            cleanupErrors: lastSettle ? [...lastSettle.cleanupErrors] : [],
            verified: false,
            applied: false,
          });
        }
        disposed = true;
        if (session && !session.settled) {
          settle(session, 'cancelled', { code: 'adapter-disposed' });
          return operationResult(session, true);
        }
        return deepFreeze({ ok: true, verified: false, applied: false });
      } catch {
        if (session && !session.settled) settle(session, 'error', { code: 'dispose-failed' });
        return session ? operationResult(session, false) : fail('dispose-failed');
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
