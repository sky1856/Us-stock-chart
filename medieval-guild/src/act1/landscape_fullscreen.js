// landscape_fullscreen.js — 《다크 솔트: 꺼져가는 등불의 순례》 안드로이드 강제 가로 전체화면 모듈
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 확정 규칙(2026-12-25): 「안드로이드 강제 가로 전체화면」
//    ① manifest.json — display: "fullscreen" · orientation: "landscape" · name: "다크 솔트" · 아이콘 192/512 · 테마색 #0b0d14
//    ② 일반 브라우저(Android Chrome 등) 첫 사용자 터치/클릭/키 입력 1회에
//         document.documentElement.requestFullscreen({ navigationUI: 'hide' }) → screen.orientation.lock('landscape')
//       를 "안전 래퍼"로 자동 적용한다.
//    ③ 미지원 브라우저 · iOS Safari(아이폰은 documentElement Fullscreen API 자체가 없음)는
//       조용히 폴백하고, 기존 「공유(□↑) → 홈 화면에 추가」 안내 팁(5초 자동 소멸)만 은은하게 보여준다.
//       이미 홈 화면 추가(standalone/fullscreen)로 실행 중이면 팁도 띄우지 않는다.
// ─────────────────────────────────────────────────────────────────────────────
// · 공개 API (본편 act1.html 에 다음 PR에서 1줄로 붙인다):
//     import { createLandscapeFullscreen } from './src/act1/landscape_fullscreen.js';
//     const lsfs = createLandscapeFullscreen();   // 기본: document/window/screen/navigator 자동 감지
//     lsfs.install();                              // 첫 터치/클릭/키 입력 1회에 자동 전체화면 + 가로 잠금
//     lsfs.getState() · lsfs.attempt() · lsfs.exit() · lsfs.destroy()
//   헤드리스(Node)에서도 import·호출 모두 안전(아무 것도 하지 않고 결과 객체만 반환).
// ─────────────────────────────────────────────────────────────────────────────
// · 금지/부작용 없음: 의존성 0(정적 import 0) · THREE 0 · DOM 접근은 전부 try/catch · 무작위 난수 0.
//   모든 Promise 는 reject 하지 않고 { ok, reason, ... } 결과 객체로 귀결된다(미처리 rejection 0).
// ─────────────────────────────────────────────────────────────────────────────
export const MODULE_ID = 'act1_landscape_fullscreen';
export const MODULE_VERSION = '1.0.0';

export const ORIENTATION_LOCK = 'landscape';
export const FULLSCREEN_OPTIONS = Object.freeze({ navigationUI: 'hide' });

export const TIP_ID = 'lsfs-tip';
export const TIP_STYLE_ID = 'lsfs-tip-styles';
export const TIP_DURATION_MS = 5200;
export const TIP_TITLE_KO = '가로 전체화면으로 즐기려면';
export const TIP_TEXT_KO = '공유(□↑) → 「홈 화면에 추가」';
export const TIP_SUB_KO = '아이폰 사파리는 홈 화면에 추가하면 가로 전용 앱처럼 열립니다';

/** 첫 사용자 입력으로 인정하는 이벤트(가장 먼저 들어온 1개에만 자동 시도). */
export const GESTURE_EVENTS = Object.freeze(['pointerdown', 'touchstart', 'click', 'keydown']);

export const MAX_AUTO_ATTEMPTS = 3;

/* ═══════════════════════════════════════════════════════════════════════════
   안전 헬퍼 — 예외는 전부 삼키고 결과값으로만 알린다
   ═══════════════════════════════════════════════════════════════════════════ */
function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function errText(err) {
  if (!err) return '';
  if (typeof err === 'string') return err;
  if (typeof err.message === 'string' && err.message) return err.message;
  if (typeof err.name === 'string' && err.name) return err.name;
  return 'error';
}

function safe(fn, fallback) {
  try { return fn(); } catch (e) { return fallback; }
}

function nowMs() {
  return (typeof performance !== 'undefined' && performance && typeof performance.now === 'function')
    ? performance.now() : Date.now();
}

/* ═══════════════════════════════════════════════════════════════════════════
   환경 감지 — UA · standalone · 현재 전체화면 여부
   ═══════════════════════════════════════════════════════════════════════════ */
export function isIOSDevice(navigatorObj, windowObj) {
  if (navigatorObj && typeof navigatorObj.standalone === 'boolean') {
    // iOS 홈 화면 추가 실행(standalone)도 iOS 기기임을 보강
    if (navigatorObj.standalone) return true;
  }
  const ua = String((navigatorObj && (navigatorObj.userAgent || navigatorObj.vendor)) || '');
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS 13+ 데스크톱 UA(Macintosh) + 터치 포인트
  const touchPoints = (navigatorObj && Number(navigatorObj.maxTouchPoints)) || 0;
  if (/Macintosh/i.test(ua) && touchPoints > 1) return true;
  void windowObj;
  return false;
}

export function isAndroidDevice(navigatorObj) {
  const ua = String((navigatorObj && (navigatorObj.userAgent || '')) || '');
  return /Android/i.test(ua);
}

export function isStandaloneDisplay(windowObj, navigatorObj) {
  if (navigatorObj && navigatorObj.standalone === true) return true;
  if (!windowObj || typeof windowObj.matchMedia !== 'function') return false;
  const modes = ['(display-mode: standalone)', '(display-mode: fullscreen)', '(display-mode: minimal-ui)'];
  for (let i = 0; i < modes.length; i++) {
    const mq = safe(() => windowObj.matchMedia(modes[i]), null);
    if (mq && mq.matches === true) return true;
  }
  return false;
}

export function getFullscreenElement(doc) {
  if (!doc) return null;
  return doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement || doc.msFullscreenElement || null;
}

export function isFullscreenActive(doc) {
  return !!getFullscreenElement(doc);
}

export function isTouchDevice(navigatorObj, windowObj) {
  const pts = (navigatorObj && Number(navigatorObj.maxTouchPoints)) || 0;
  if (pts > 0) return true;
  const ontouch = (windowObj && ('ontouchstart' in windowObj)) || (navigatorObj && 'ontouchstart' in navigatorObj);
  return !!ontouch;
}

/** 현재 환경 요약. opts.isIOS / opts.isAndroid 를 주면 UA 판정을 덮어쓴다(테스트·특수 WebView용). */
export function detectEnvironment(options = {}) {
  const opt = options && typeof options === 'object' ? options : {};
  const doc = opt.document || (typeof document !== 'undefined' ? document : null);
  const win = opt.window || (typeof window !== 'undefined' ? window : null);
  const scr = opt.screen || (win && win.screen) || (typeof screen !== 'undefined' ? screen : null);
  const nav = opt.navigator || (win && win.navigator) || (typeof navigator !== 'undefined' ? navigator : null);
  const ua = String((nav && nav.userAgent) || '');
  const ios = typeof opt.isIOS === 'boolean' ? opt.isIOS : isIOSDevice(nav, win);
  const android = typeof opt.isAndroid === 'boolean' ? opt.isAndroid : isAndroidDevice(nav);
  const standalone = isStandaloneDisplay(win, nav);
  const fullscreen = isFullscreenActive(doc);
  const touch = isTouchDevice(nav, win);
  const hasFullscreenApi = !!(doc && doc.documentElement && (
    typeof doc.documentElement.requestFullscreen === 'function'
    || typeof doc.documentElement.webkitRequestFullscreen === 'function'
    || typeof doc.documentElement.webkitRequestFullScreen === 'function'
  ));
  const hasOrientationLock = !!(scr && scr.orientation && typeof scr.orientation.lock === 'function');
  return {
    hasDocument: !!doc,
    hasWindow: !!win,
    userAgent: ua,
    ios,
    android,
    touch,
    standalone,
    fullscreen,
    hasFullscreenApi,
    hasOrientationLock,
    orientationType: (scr && scr.orientation && typeof scr.orientation.type === 'string') ? scr.orientation.type : '',
    windowWidth: (win && Number(win.innerWidth)) || 0,
    windowHeight: (win && Number(win.innerHeight)) || 0
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   안전 래퍼 ① — requestFullscreen (표준 → webkit 폴백 · 절대 reject 안 함)
   ═══════════════════════════════════════════════════════════════════════════ */
export function requestFullscreenSafe(doc, options = FULLSCREEN_OPTIONS) {
  return new Promise((resolve) => {
    if (!doc) { resolve({ ok: false, method: null, reason: 'no-document' }); return; }
    if (isFullscreenActive(doc)) { resolve({ ok: true, method: 'already', reason: null }); return; }
    const el = doc.documentElement || doc.body || null;
    if (!el) { resolve({ ok: false, method: null, reason: 'no-element' }); return; }

    const opts = options && typeof options === 'object' ? options : FULLSCREEN_OPTIONS;

    const tryWebkit = () => {
      const wk = el.webkitRequestFullscreen || el.webkitRequestFullScreen || el.mozRequestFullScreen || el.msRequestFullscreen;
      if (typeof wk !== 'function') { resolve({ ok: false, method: null, reason: 'unsupported' }); return; }
      try {
        const r = wk.call(el, 0); // 구형 webkit 은 Element.ALLOW_KEYBOARD_INPUT 정수 인자
        if (r && typeof r.then === 'function') {
          r.then(() => resolve({ ok: true, method: 'webkit', reason: null }))
            .catch((err) => resolve({ ok: false, method: 'webkit', reason: 'rejected', error: errText(err) }));
        } else {
          resolve({ ok: true, method: 'webkit', reason: null });
        }
      } catch (err) {
        resolve({ ok: false, method: 'webkit', reason: 'threw', error: errText(err) });
      }
    };

    if (typeof el.requestFullscreen !== 'function') { tryWebkit(); return; }

    let ret;
    try {
      ret = el.requestFullscreen(opts);
    } catch (err) {
      // 일부 브라우저는 옵션 객체를 거부한다 → 옵션 없이 1회 재시도
      try {
        ret = el.requestFullscreen();
      } catch (err2) {
        // 두 번 모두 던지면 webkit 폴백이 있으면 한 번 더, 없으면 threw
        const wk = el.webkitRequestFullscreen || el.webkitRequestFullScreen || el.mozRequestFullScreen || el.msRequestFullscreen;
        if (typeof wk === 'function') { tryWebkit(); return; }
        resolve({ ok: false, method: 'standard', reason: 'threw', error: errText(err2) });
        return;
      }
    }
    if (ret && typeof ret.then === 'function') {
      ret.then(() => resolve({ ok: true, method: 'standard', reason: null }))
        .catch((err) => {
          // 표준 API 는 있는데 거부됐다(제스처 아님 · 정책 · iframe 등) → webkit 이 있으면 한 번 더
          const wk = el.webkitRequestFullscreen || el.webkitRequestFullScreen;
          if (typeof wk === 'function') { tryWebkit(); return; }
          resolve({ ok: false, method: 'standard', reason: 'rejected', error: errText(err) });
        });
    } else {
      resolve({ ok: true, method: 'standard', reason: null });
    }
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   안전 래퍼 ② — screen.orientation.lock('landscape') (절대 reject 안 함)
   ═══════════════════════════════════════════════════════════════════════════ */
export function lockOrientationSafe(screenObj, orientation = ORIENTATION_LOCK) {
  return new Promise((resolve) => {
    const orient = screenObj && screenObj.orientation;
    if (!orient || typeof orient.lock !== 'function') {
      resolve({ ok: false, locked: false, mode: orientation, reason: 'unsupported' });
      return;
    }
    let ret;
    try {
      ret = orient.lock(orientation);
    } catch (err) {
      resolve({ ok: false, locked: false, mode: orientation, reason: 'threw', error: errText(err) });
      return;
    }
    if (ret && typeof ret.then === 'function') {
      ret.then(() => resolve({ ok: true, locked: true, mode: orientation, reason: null }))
        .catch((err) => resolve({ ok: false, locked: false, mode: orientation, reason: 'rejected', error: errText(err) }));
    } else {
      resolve({ ok: true, locked: true, mode: orientation, reason: null });
    }
  });
}

export function unlockOrientationSafe(screenObj) {
  const orient = screenObj && screenObj.orientation;
  if (!orient || typeof orient.unlock !== 'function') return false;
  return safe(() => { orient.unlock(); return true; }, false);
}

export function exitFullscreenSafe(doc) {
  return new Promise((resolve) => {
    if (!doc) { resolve({ ok: false, reason: 'no-document' }); return; }
    if (!isFullscreenActive(doc)) { resolve({ ok: true, reason: 'already-windowed' }); return; }
    const fn = doc.exitFullscreen || doc.webkitExitFullscreen || doc.mozCancelFullScreen || doc.msExitFullscreen;
    if (typeof fn !== 'function') { resolve({ ok: false, reason: 'unsupported' }); return; }
    try {
      const ret = fn.call(doc);
      if (ret && typeof ret.then === 'function') {
        ret.then(() => resolve({ ok: true, reason: null })).catch((err) => resolve({ ok: false, reason: 'rejected', error: errText(err) }));
      } else {
        resolve({ ok: true, reason: null });
      }
    } catch (err) {
      resolve({ ok: false, reason: 'threw', error: errText(err) });
    }
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   iOS Safari 폴백 팁 — 「공유(□↑) → 홈 화면에 추가」(자동 소멸 · safe-area 준수)
   ═══════════════════════════════════════════════════════════════════════════ */
export const TIP_CSS = `
#${TIP_ID}{position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:10050;width:max-content;max-width:min(520px,calc(100vw - 28px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px)));box-sizing:border-box;padding:12px 20px;border:1px solid rgba(232,192,106,.62);border-radius:10px;background:linear-gradient(180deg,rgba(28,19,10,.96),rgba(11,7,4,.97));color:#f7ead0;font-family:"Noto Serif KR","Nanum Myeongjo","Apple SD Gothic Neo",serif;text-align:center;box-shadow:0 10px 34px rgba(0,0,0,.62),inset 0 0 0 1px rgba(255,236,190,.08);pointer-events:none;opacity:0;animation:lsfs-tip-in 360ms ease-out forwards,lsfs-tip-out 520ms ease-in forwards 4680ms}
#${TIP_ID} *{box-sizing:border-box;word-break:keep-all}
#${TIP_ID} .lsfs-tip__title{font-size:12.5px;font-weight:700;letter-spacing:.1em;color:rgba(247,234,208,.8)}
#${TIP_ID} .lsfs-tip__text{margin-top:3px;font-size:16px;font-weight:900;letter-spacing:.02em;background:linear-gradient(100deg,#f4dda6,#fff6dc,#e8c06a,#fff0c4,#d9a84e);-webkit-background-clip:text;background-clip:text;color:transparent}
#${TIP_ID} .lsfs-tip__sub{margin-top:4px;font-size:11.5px;font-weight:600;color:rgba(247,234,208,.62);letter-spacing:.01em}
@media (max-width: 380px){#${TIP_ID}{padding:10px 14px}#${TIP_ID} .lsfs-tip__title{font-size:11.5px}#${TIP_ID} .lsfs-tip__text{font-size:14.5px}#${TIP_ID} .lsfs-tip__sub{font-size:10.5px}}
@keyframes lsfs-tip-in{0%{opacity:0;transform:translate(-50%,10px)}100%{opacity:1;transform:translate(-50%,0)}}
@keyframes lsfs-tip-out{0%{opacity:1}100%{opacity:0}}
@media (prefers-reduced-motion: reduce){#${TIP_ID}{animation:none;opacity:1}}
`;

export function buildTipMarkup(text = {}) {
  const t = text && typeof text === 'object' ? text : {};
  const title = escapeHtml(t.titleKo != null ? t.titleKo : TIP_TITLE_KO);
  const main = escapeHtml(t.textKo != null ? t.textKo : TIP_TEXT_KO);
  const sub = escapeHtml(t.subKo != null ? t.subKo : TIP_SUB_KO);
  return (
    '<div class="lsfs-tip__title">' + title + '</div>' +
    '<div class="lsfs-tip__text">' + main + '</div>' +
    '<div class="lsfs-tip__sub">' + sub + '</div>'
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   컨트롤러 — createLandscapeFullscreen(opts)
   ═══════════════════════════════════════════════════════════════════════════ */
export function createLandscapeFullscreen(options = {}) {
  const opt = options && typeof options === 'object' ? options : {};
  const doc = opt.document || (typeof document !== 'undefined' ? document : null);
  const win = opt.window || (typeof window !== 'undefined' ? window : globalThis);
  const scr = opt.screen || (win && win.screen) || (typeof screen !== 'undefined' ? screen : null);
  const nav = opt.navigator || (win && win.navigator) || (typeof navigator !== 'undefined' ? navigator : null);

  const autoInstall = opt.autoInstall !== false;
  const showIosTip = opt.showIosTip !== false;
  const tipDurationMs = Number.isFinite(opt.tipDurationMs) && opt.tipDurationMs > 0 ? opt.tipDurationMs : TIP_DURATION_MS;
  const lockOnEnter = opt.lockOrientation !== false;
  const maxAutoAttempts = Number.isFinite(opt.maxAutoAttempts) && opt.maxAutoAttempts > 0 ? opt.maxAutoAttempts : MAX_AUTO_ATTEMPTS;
  const setTimer = typeof opt.setTimeout === 'function' ? opt.setTimeout : (typeof setTimeout === 'function' ? setTimeout : null);
  const clearTimerFn = typeof opt.clearTimeout === 'function' ? opt.clearTimeout : (typeof clearTimeout === 'function' ? clearTimeout : null);

  let installed = false;
  let listenersBound = false;
  let tipTimer = null;
  let tipEl = null;
  let autoAttempts = 0;
  let lastResult = null;

  const state = {
    installed: false,
    attempted: false,
    attempts: 0,
    ok: false,
    fullscreen: false,
    locked: false,
    lockMode: null,
    fallback: null,      // 'ios-safari' | 'unsupported' | 'rejected' | null
    reason: null,
    lastError: null,
    tipShown: false,
    skipped: null,       // 'standalone' | 'already-fullscreen' | null
    finished: false,
    lastGesture: null,
    updatedAt: nowMs()
  };

  function snapshot() {
    const env = detectEnvironment({ document: doc, window: win, screen: scr, navigator: nav, isIOS: opt.isIOS, isAndroid: opt.isAndroid });
    return Object.assign({}, state, {
      env,
      chars: '100% 한글',
      module: MODULE_ID,
      version: MODULE_VERSION
    });
  }

  function emit(type, payload) {
    state.updatedAt = nowMs();
    try {
      if (type === 'state' && typeof opt.onStateChange === 'function') opt.onStateChange(snapshot(), payload);
      else if (type === 'result' && typeof opt.onResult === 'function') opt.onResult(payload);
      else if (type === 'fallback' && typeof opt.onFallback === 'function') opt.onFallback(payload);
      else if (type === 'tip' && typeof opt.onTip === 'function') opt.onTip(payload);
      else if (type === 'error' && typeof opt.onError === 'function') opt.onError(payload);
    } catch (e) { /* 사용자 콜백 오류는 전체화면 시도 자체를 막지 않는다 */ }
  }

  function removeGestureListeners() {
    if (!listenersBound || !doc || typeof doc.removeEventListener !== 'function') { listenersBound = false; return; }
    for (let i = 0; i < GESTURE_EVENTS.length; i++) {
      try { doc.removeEventListener(GESTURE_EVENTS[i], onFirstGesture, true); } catch (e) { /* noop */ }
    }
    listenersBound = false;
  }

  function bindGestureListeners() {
    if (listenersBound || !doc || typeof doc.addEventListener !== 'function') return false;
    for (let i = 0; i < GESTURE_EVENTS.length; i++) {
      try { doc.addEventListener(GESTURE_EVENTS[i], onFirstGesture, { capture: true, passive: true }); } catch (e) {
        try { doc.addEventListener(GESTURE_EVENTS[i], onFirstGesture, true); } catch (e2) { /* noop */ }
      }
    }
    listenersBound = true;
    return true;
  }

  function onFirstGesture(ev) {
    if (!state.attempted) state.lastGesture = (ev && ev.type) || 'gesture';
    // 자동 시도는 성공할 때까지 최대 maxAutoAttempts 회 — 그 뒤에는 조용히 멈춘다
    if (state.finished || autoAttempts >= maxAutoAttempts) { removeGestureListeners(); return; }
    autoAttempts += 1;
    let p;
    try { p = attempt('gesture'); } catch (e) { p = Promise.resolve(null); }
    p.then((res) => {
      if (!res) return;
      // 거부(fallback 'rejected')는 다음 제스처에서 한 번 더 시도할 수 있지만, 성공·스킵·폴백 확정은 즉시 해제
      const retryable = res.ok !== true && res.fallback === 'rejected';
      if (!retryable) removeGestureListeners();
      if (autoAttempts >= maxAutoAttempts) removeGestureListeners();
    });
  }

  function onFullscreenChange() {
    const fs = isFullscreenActive(doc);
    state.fullscreen = fs;
    if (fs) {
      state.ok = true;
      state.skipped = null;
      if (lockOnEnter) {
        lockOrientationSafe(scr, ORIENTATION_LOCK).then((lr) => {
          state.locked = lr.ok;
          state.lockMode = lr.mode;
          if (!lr.ok) state.lastError = lr.error || lr.reason;
          emit('state', { fullscreen: true, lock: lr });
        });
      }
    } else {
      state.locked = false;
    }
    emit('state', { fullscreen: fs });
  }

  function injectTipStyle() {
    if (!doc || typeof doc.createElement !== 'function') return;
    try {
      if (typeof doc.getElementById === 'function' && doc.getElementById(TIP_STYLE_ID)) return;
      const st = doc.createElement('style');
      st.id = TIP_STYLE_ID;
      st.textContent = TIP_CSS;
      const root = doc.head || doc.documentElement || doc.body;
      if (root && typeof root.appendChild === 'function') root.appendChild(st);
    } catch (e) { /* 스타일 주입 실패는 팁 기능 자체를 막지 않는다 */ }
  }

  function clearTip() {
    if (tipTimer && clearTimerFn) { try { clearTimerFn(tipTimer); } catch (e) { /* noop */ } }
    tipTimer = null;
    if (tipEl && tipEl.parentNode && typeof tipEl.parentNode.removeChild === 'function') {
      try { tipEl.parentNode.removeChild(tipEl); } catch (e) { /* noop */ }
    }
    tipEl = null;
  }

  /** iOS Safari · 미지원 브라우저 폴백 팁 — 「공유(□↑) → 홈 화면에 추가」 */
  function showFallbackTip(reason = 'ios-safari', tipOpts = {}) {
    if (state.tipShown) return { shown: false, reason: 'already-shown' };
    state.tipShown = true;
    state.fallback = state.fallback || reason;
    injectTipStyle();
    let el = null;
    if (doc && typeof doc.createElement === 'function') {
      try {
        const body = doc.body || doc.documentElement;
        if (body && typeof body.appendChild === 'function') {
          const old = typeof doc.getElementById === 'function' ? doc.getElementById(TIP_ID) : null;
          if (old && old.parentNode) old.parentNode.removeChild(old);
          el = doc.createElement('div');
          el.id = TIP_ID;
          el.setAttribute('role', 'status');
          el.setAttribute('aria-live', 'polite');
          el.innerHTML = buildTipMarkup(tipOpts);
          body.appendChild(el);
          tipEl = el;
        }
      } catch (e) { el = null; }
    }
    if (tipTimer && clearTimerFn) { try { clearTimerFn(tipTimer); } catch (e) { /* noop */ } }
    if (setTimer) {
      tipTimer = setTimer(() => { tipTimer = null; clearTip(); }, tipDurationMs);
    }
    const payload = { shown: !!el, reason, durationMs: tipDurationMs };
    emit('tip', payload);
    emit('fallback', { reason });
    emit('state', { fallback: state.fallback, tipShown: true });
    return payload;
  }

  /**
   * 전체화면 + 가로 잠금 1회 시도. (사용자 제스처 안에서 호출해야 브라우저가 허용한다)
   * 언제나 resolve — 절대 throw/reject 하지 않는다.
   */
  function attempt(trigger = 'manual') {
    const env = detectEnvironment({ document: doc, window: win, screen: scr, navigator: nav, isIOS: opt.isIOS, isAndroid: opt.isAndroid });
    state.attempted = true;
    state.attempts += 1;

    // ① 이미 홈 화면 추가(standalone/fullscreen)로 실행 중 → 아무것도 하지 않는다
    if (env.standalone && !env.fullscreen) {
      state.skipped = 'standalone';
      state.ok = true;
      state.finished = true;
      const res = { ok: true, skipped: true, reason: 'standalone', trigger };
      lastResult = res;
      emit('result', res);
      emit('state', { skipped: 'standalone' });
      return Promise.resolve(res);
    }

    // ② iOS Safari — documentElement Fullscreen API 없음 → 홈 화면 추가 팁 폴백(팁 1회)
    if (env.ios) {
      state.ok = false;
      state.fallback = 'ios-safari';
      state.reason = 'ios-safari-no-fullscreen-api';
      state.finished = true;
      if (showIosTip) showFallbackTip('ios-safari', opt.tipText);
      const res = { ok: false, skipped: false, fallback: 'ios-safari', reason: state.reason, trigger };
      lastResult = res;
      emit('result', res);
      emit('state', { fallback: 'ios-safari' });
      return Promise.resolve(res);
    }

    // ③ 이미 전체화면 → 가로 잠금만 보강
    if (env.fullscreen) {
      state.fullscreen = true;
      return (lockOnEnter ? lockOrientationSafe(scr, ORIENTATION_LOCK) : Promise.resolve({ ok: true, locked: false, mode: null, reason: 'lock-disabled' }))
        .then((lr) => {
          state.locked = !!lr.ok;
          state.lockMode = lr.mode || null;
          state.ok = true;
          state.skipped = 'already-fullscreen';
          state.finished = true;
          state.lastError = lr.ok ? null : (lr.error || lr.reason || null);
          const res = { ok: true, skipped: true, method: 'already', fullscreen: true, locked: state.locked, lock: lr, trigger };
          lastResult = res;
          emit('result', res);
          emit('state', { fullscreen: true, lock: lr });
          return res;
        });
    }

    // ④ 표준 경로(Android Chrome 등) — requestFullscreen → 가로 잠금
    return requestFullscreenSafe(doc, opt.fullscreenOptions || FULLSCREEN_OPTIONS).then((fr) => {
      if (!fr.ok) {
        state.ok = false;
        state.fallback = fr.reason === 'unsupported' ? 'unsupported' : 'rejected';
        state.reason = fr.reason;
        state.lastError = fr.error || fr.reason || null;
        // 터치 기기에서 API 자체가 없을 때만(구형 웹뷰 등) iOS 안내 팁으로 폴백
        if (fr.reason === 'unsupported' && env.touch && showIosTip) showFallbackTip('unsupported', opt.tipText);
        const res = { ok: false, skipped: false, fallback: state.fallback, reason: fr.reason, error: fr.error || null, trigger };
        lastResult = res;
        emit('error', { phase: 'fullscreen', reason: fr.reason, error: fr.error || null });
        emit('result', res);
        emit('state', { fallback: state.fallback, reason: state.reason });
        return res;
      }
      state.fullscreen = true;
      state.ok = true;
      state.fallback = null;
      state.reason = null;
      const lockP = lockOnEnter
        ? lockOrientationSafe(scr, ORIENTATION_LOCK)
        : Promise.resolve({ ok: true, locked: false, mode: null, reason: 'lock-disabled' });
      return lockP.then((lr) => {
        state.locked = !!lr.ok;
        state.lockMode = lr.mode || null;
        if (!lr.ok) state.lastError = lr.error || lr.reason || null;
        state.finished = true;
        const res = {
          ok: true, skipped: false, method: fr.method, fullscreen: true,
          locked: state.locked, lock: lr, trigger
        };
        lastResult = res;
        emit('result', res);
        emit('state', { fullscreen: true, lock: lr });
        return res;
      });
    });
  }

  function install() {
    if (installed) return controller;
    installed = true;
    state.installed = true;
    if (doc && typeof doc.addEventListener === 'function') {
      try {
        doc.addEventListener('fullscreenchange', onFullscreenChange, false);
        doc.addEventListener('webkitfullscreenchange', onFullscreenChange, false);
      } catch (e) { /* noop */ }
    }
    bindGestureListeners();
    emit('state', { installed: true });
    return controller;
  }

  function destroy() {
    removeGestureListeners();
    if (doc && typeof doc.removeEventListener === 'function') {
      try { doc.removeEventListener('fullscreenchange', onFullscreenChange, false); } catch (e) { /* noop */ }
      try { doc.removeEventListener('webkitfullscreenchange', onFullscreenChange, false); } catch (e) { /* noop */ }
    }
    clearTip();
    installed = false;
    state.installed = false;
  }

  function exit() {
    return exitFullscreenSafe(doc).then((r) => {
      if (r.ok) { state.fullscreen = false; state.locked = false; state.ok = false; state.finished = false; autoAttempts = 0; }
      unlockOrientationSafe(scr);
      emit('state', { exit: r });
      return r;
    });
  }

  const controller = {
    available: !!doc,
    install,
    destroy,
    attempt,
    exit,
    showFallbackTip,
    showIosTip: () => showFallbackTip('ios-safari', opt.tipText),
    getState: snapshot,
    getLastResult: () => lastResult,
    getEnvironment: () => detectEnvironment({ document: doc, window: win, screen: scr, navigator: nav, isIOS: opt.isIOS, isAndroid: opt.isAndroid }),
    isInstalled: () => installed,
    isFullscreen: () => isFullscreenActive(doc),
    isLocked: () => state.locked,
    isTipShown: () => state.tipShown
  };

  if (autoInstall) install();
  return controller;
}

/** 간단 설치 헬퍼 — 본편에서 `installLandscapeFullscreen()` 한 줄로 붙일 때 사용. */
export function installLandscapeFullscreen(options = {}) {
  const c = createLandscapeFullscreen(Object.assign({}, options, { autoInstall: true }));
  return c;
}

export default createLandscapeFullscreen;
