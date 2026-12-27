// test_act1_modules_pack.mjs — 《다크 솔트》 1막 미구현 체크리스트 독립 모듈 3종(#7·#10·#5) 계약·동작 QA
// 실행(저장소 루트 또는 medieval-guild 폴더에서 — 둘 다 동일하게 PASS):
//   node medieval-guild/qa/test_act1_modules_pack.mjs
//
// 검증 경계(헤드리스 — 실제 DOM/WebAudio 없이 가짜 document/AudioContext 로 전 경로 검증):
//  A. #7 manifest.json — name "다크 솔트" · display "fullscreen" · orientation "landscape" · 아이콘 192/512 실존 · 테마색
//  B. #7 landscape_fullscreen.js — 환경 감지 · requestFullscreen/lock 안전 래퍼(표준·webkit·거부·미지원) ·
//       첫 터치 1회 자동 시도 · iOS Safari 폴백 팁 · standalone 스킵 · 자동 시도 상한 · 해제
//  C. #10 rank_ceremony.js — 2.5초 앤틱골드 명조 서임 배너(descriptor·마크업 이스케이프·CSS·hold·자동 숨김·연속 호출) ·
//       Web Audio 북/나팔 팡파르(패턴·스케줄·on/off) · iOS 첫 터치 언락
//  D. #5 mount_system.js — 이동 속도 정본(4.20 / 5.67 / 1.75 / 7.35 / 2.10 / 8.82 · 신발 8등급 · 50% 반영 · 상한) ·
//       군마 5종 .glb 레지스트리(PR #795·#799 · 실존) · 5대 기능 상태기계(호루라기·탑승/하차·질주 돌입·마상 베기·안장 가방 +12칸)
//  E. 소스 위생 — 정적 import 0 · Math.random 0 · THREE/DOM 최소 · 100% 한글 · 미배선(금지 파일 무수정) 확인
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..'); // medieval-guild/
const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');
const exists = (rel) => existsSync(resolve(ROOT, rel));
const abs = (rel) => resolve(ROOT, rel);

// 정적 import 0 인 단일 파일 모듈 → data: URL 로 평가(package.json type 없이도 실행).
async function loadModule(rel) {
  const src = read(rel);
  return import('data:text/javascript;base64,' + Buffer.from(src, 'utf8').toString('base64'));
}

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) pass += 1;
  else {
    fail += 1;
    failures.push(name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''));
    console.log('FAIL: ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : ''));
  }
}
function section(t) { console.log('\n── ' + t); }
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// update(dt) 는 maxStepMs(5000ms) 클램프 — 큰 시간 점프는 5000ms 이하 청크로 나눠 진행한다.
const advance = (sys, ms) => { let left = ms; while (left > 0) { const step = Math.min(left, 5000); sys.update(step); left -= step; } };

/* ═══════════════════════════════════════════════════════════════════════════
   가짜 DOM · 가짜 AudioContext · 가짜 타이머 (전부 결정적)
   ═══════════════════════════════════════════════════════════════════════════ */
function makeFakeDocument() {
  const elements = new Map();
  const listeners = new Map(); // type → [{ fn, capture }]

  function makeClassList() {
    const set = new Set();
    return {
      add(c) { set.add(c); },
      remove(c) { set.delete(c); },
      contains(c) { return set.has(c); },
      toArray() { return Array.from(set); }
    };
  }

  function makeElement(tag) {
    const el = {
      tagName: String(tag || 'div').toUpperCase(),
      _id: '',
      _innerHTML: '',
      textContent: '',
      attrs: {},
      children: [],
      parentNode: null,
      style: {},
      classList: makeClassList(),
      _listeners: new Map(),
      setAttribute(name, value) {
        this.attrs[String(name)] = String(value);
        if (name === 'id') this.id = String(value);
      },
      getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null; },
      appendChild(child) {
        if (!child) return child;
        if (child.parentNode && typeof child.parentNode.removeChild === 'function') child.parentNode.removeChild(child);
        child.parentNode = this;
        this.children.push(child);
        return child;
      },
      removeChild(child) {
        const i = this.children.indexOf(child);
        if (i >= 0) this.children.splice(i, 1);
        child.parentNode = null;
        if (child._id && elements.get(child._id) === child) elements.delete(child._id);
        return child;
      },
      remove() { if (this.parentNode) this.parentNode.removeChild(this); },
      addEventListener(type, fn, opts) {
        const arr = this._listeners.get(type) || [];
        arr.push({ fn, capture: !!(opts && opts.capture === true) });
        this._listeners.set(type, arr);
      },
      removeEventListener(type, fn) {
        const arr = this._listeners.get(type) || [];
        const i = arr.findIndex((l) => l.fn === fn);
        if (i >= 0) arr.splice(i, 1);
        this._listeners.set(type, arr);
      },
      get firstElementChild() { return this.children[0] || null; }
    };
    Object.defineProperty(el, 'id', {
      get() { return this._id; },
      set(v) { this._id = String(v); if (this._id) elements.set(this._id, this); }
    });
    Object.defineProperty(el, 'innerHTML', {
      get() { return this._innerHTML; },
      set(v) {
        this._innerHTML = String(v);
        this.children = [];
        if (this._innerHTML.startsWith('<')) {
          const child = makeElement('div');
          const idm = /^<div[^>]*\bid="([^"]+)"/.exec(this._innerHTML);
          if (idm) child.id = idm[1];
          const cm = /^<div[^>]*\bclass="([^"]+)"/.exec(this._innerHTML);
          if (cm) cm[1].split(/\s+/).filter(Boolean).forEach((c) => child.classList.add(c));
          child._innerHTML = this._innerHTML;
          child.parentNode = this;
          this.children.push(child);
        }
      }
    });
    return el;
  }

  const documentElement = makeElement('html');
  const head = makeElement('head');
  const body = makeElement('body');
  documentElement.appendChild(head);
  documentElement.appendChild(body);

  const doc = {
    documentElement, head, body,
    fullscreenElement: null,
    _elements: elements,
    createElement(tag) { return makeElement(tag); },
    getElementById(id) { return elements.get(id) || null; },
    addEventListener(type, fn, opts) {
      const arr = listeners.get(type) || [];
      arr.push({ fn, capture: !!(opts && opts.capture === true) });
      listeners.set(type, arr);
    },
    removeEventListener(type, fn) {
      const arr = listeners.get(type) || [];
      const i = arr.findIndex((l) => l.fn === fn);
      if (i >= 0) arr.splice(i, 1);
      listeners.set(type, arr);
    },
    listenerCount(type) { return (listeners.get(type) || []).length; },
    totalListenerCount() { let n = 0; for (const arr of listeners.values()) n += arr.length; return n; },
    dispatch(type, ev = {}) {
      const arr = (listeners.get(type) || []).slice();
      for (const l of arr) l.fn(Object.assign({ type, target: doc }, ev));
      return arr.length;
    },
    exitFullscreen() {
      if (doc._exitImpl === 'reject') return Promise.reject(new Error('exit-denied'));
      doc.fullscreenElement = null;
      return Promise.resolve();
    }
  };
  return doc;
}

const UA_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const UA_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const UA_DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function makeFakeScreen(lockImpl = 'resolve') {
  const calls = { lock: [], unlock: 0 };
  const screenObj = {
    orientation: {
      type: 'portrait-primary',
      lock(mode) {
        calls.lock.push(mode);
        if (lockImpl === 'reject') return Promise.reject(new Error('lock-denied'));
        if (lockImpl === 'throw') throw new Error('lock-threw');
        return Promise.resolve();
      },
      unlock() { calls.unlock += 1; }
    }
  };
  return { screenObj, calls };
}

function makeFakeEnv(ua, extra = {}) {
  const doc = makeFakeDocument();
  const nav = { userAgent: ua, maxTouchPoints: extra.touchPoints != null ? extra.touchPoints : (/Android|iPhone/.test(ua) ? 5 : 0), standalone: !!extra.standalone };
  const scr = makeFakeScreen(extra.lockImpl || 'resolve');
  const win = {
    navigator: nav, screen: scr.screenObj, innerWidth: 915, innerHeight: 412,
    matchMedia: (q) => ({ matches: extra.standaloneDisplay ? /display-mode:\s*(standalone|fullscreen)/.test(q) : false })
  };
  return { doc, nav, win, scr };
}

function installFullscreenApi(doc, impl = 'resolve') {
  const calls = { request: [] };
  doc.documentElement.requestFullscreen = function (opts) {
    calls.request.push(opts);
    if (impl === 'reject' || impl === 'reject-with-webkit') return Promise.reject(new Error('denied'));
    if (impl === 'throw') { if (opts !== undefined) throw new Error('options-unsupported'); doc.fullscreenElement = doc.documentElement; return Promise.resolve(); }
    if (impl === 'manual') return new Promise((res) => { calls.resolve = () => { doc.fullscreenElement = doc.documentElement; res(); }; });
    doc.fullscreenElement = doc.documentElement;
    return Promise.resolve();
  };
  if (impl === 'reject-with-webkit' || impl === 'webkit-only') {
    doc.documentElement.removeAttribute && doc.documentElement.removeAttribute('x');
    if (impl === 'webkit-only') delete doc.documentElement.requestFullscreen;
    doc.documentElement.webkitRequestFullscreen = function () {
      calls.webkit = (calls.webkit || 0) + 1;
      doc.fullscreenElement = doc.documentElement;
      return undefined;
    };
  }
  return calls;
}

function makeFakeTimers() {
  let nextId = 1;
  const pending = new Map();
  const cleared = [];
  return {
    pending, cleared,
    setTimeout(fn, ms) { const id = nextId++; pending.set(id, { fn, ms }); return id; },
    clearTimeout(id) { cleared.push(id); pending.delete(id); },
    runNext() {
      const first = pending.entries().next();
      if (first.done) return false;
      const [id, t] = first.value;
      pending.delete(id);
      t.fn();
      return true;
    },
    runAll() { for (const [id, t] of Array.from(pending.entries())) { pending.delete(id); t.fn(); } }
  };
}

function makeFakeAudioContext(initialState = 'suspended') {
  const log = { oscillators: [], gains: [], bufferStarts: [], resumes: 0, closes: 0, buffers: 0 };
  const ctx = {
    state: initialState, currentTime: 1.0, sampleRate: 8000, destination: { name: 'destination' },
    _log: log,
    resume() { log.resumes += 1; ctx.state = 'running'; return Promise.resolve(); },
    close() { log.closes += 1; return Promise.resolve(); },
    createGain() {
      const g = {
        gain: {
          value: 1,
          setValueAtTime(v, t) { g._set = { v, t }; },
          exponentialRampToValueAtTime(v, t) { g._ramps = (g._ramps || []); g._ramps.push({ v, t }); }
        },
        connect() {}
      };
      log.gains.push(g);
      return g;
    },
    createOscillator() {
      const o = {
        type: '', _freq: null, _start: null, _stop: null,
        frequency: {
          setValueAtTime(v, t) { o._freq = v; o._freqAt = t; },
          exponentialRampToValueAtTime(v, t) { o._freqEnd = v; }
        },
        connect() {},
        start(t) { o._start = t; log.oscillators.push(o); },
        stop(t) { o._stop = t; }
      };
      return o;
    },
    createBuffer(ch, len, rate) { log.buffers += 1; return { getChannelData() { return new Float32Array(len); } }; },
    createBufferSource() {
      const s = { buffer: null, connect() {}, start(t) { log.bufferStarts.push(t); }, stop() {} };
      return s;
    }
  };
  return ctx;
}

// ── 모듈 로드
const LS = await loadModule('src/act1/landscape_fullscreen.js');
const RC = await loadModule('src/act1/rank_ceremony.js');
const MS = await loadModule('src/act1/mount_system.js');

const LS_SRC = read('src/act1/landscape_fullscreen.js');
const RC_SRC = read('src/act1/rank_ceremony.js');
const MS_SRC = read('src/act1/mount_system.js');
const ACT1_HTML = read('act1.html');
const INDEX_HTML = read('index.html');

/* ═══════════════════════════════════════════════════════════════════════════
   A. #7 manifest.json — 안드로이드 강제 가로 전체화면
   ═══════════════════════════════════════════════════════════════════════════ */
section('A. #7 manifest.json');
let manifest = null;
try { manifest = JSON.parse(read('manifest.json')); } catch (e) { manifest = null; }
check('manifest.json 파싱', !!manifest);
check('name = "다크 솔트" · short_name', !!manifest && manifest.name === '다크 솔트' && manifest.short_name === '다크 솔트');
check('display = "fullscreen" + display_override [fullscreen, standalone]', !!manifest && manifest.display === 'fullscreen' && Array.isArray(manifest.display_override) && manifest.display_override[0] === 'fullscreen' && manifest.display_override.includes('standalone'));
check('orientation = "landscape"', !!manifest && manifest.orientation === 'landscape');
check('theme_color / background_color = #0b0d14', !!manifest && manifest.theme_color === '#0b0d14' && manifest.background_color === '#0b0d14');
check('lang ko · start_url/scope "./" · categories games', !!manifest && manifest.lang === 'ko' && manifest.start_url === './' && manifest.scope === './' && Array.isArray(manifest.categories) && manifest.categories.includes('games'));
check('아이콘 192·512 실존(> 5KB) + purpose maskable', !!manifest && Array.isArray(manifest.icons) && manifest.icons.length >= 2
  && manifest.icons.some((i) => i.sizes === '192x192' && i.type === 'image/png' && exists(i.src.replace(/^\.\//, '')) && statSync(abs(i.src.replace(/^\.\//, ''))).size > 5000)
  && manifest.icons.some((i) => i.sizes === '512x512' && i.type === 'image/png' && /maskable/.test(i.purpose || '') && exists(i.src.replace(/^\.\//, '')) && statSync(abs(i.src.replace(/^\.\//, ''))).size > 5000));
check('설명·국문(100% 한글 UI)', !!manifest && /[가-힣]/.test(manifest.description) && /[가-힣]/.test(manifest.name));
check('index.html 이 ./manifest.json 연결(기존 그대로)', INDEX_HTML.includes('<link rel="manifest" href="./manifest.json">'));

/* ═══════════════════════════════════════════════════════════════════════════
   B. #7 landscape_fullscreen.js
   ═══════════════════════════════════════════════════════════════════════════ */
section('B. #7 landscape_fullscreen.js — 환경 감지·안전 래퍼');
check('export 계약 — MODULE_ID · ORIENTATION_LOCK · GESTURE_EVENTS 4종 · TIP_TEXT_KO 한글', LS.MODULE_ID === 'act1_landscape_fullscreen' && LS.ORIENTATION_LOCK === 'landscape'
  && Array.isArray(LS.GESTURE_EVENTS) && LS.GESTURE_EVENTS.length === 4 && LS.GESTURE_EVENTS.includes('pointerdown') && LS.GESTURE_EVENTS.includes('touchstart') && LS.GESTURE_EVENTS.includes('keydown')
  && /홈 화면에 추가/.test(LS.TIP_TEXT_KO) && /[가-힣]/.test(LS.TIP_TITLE_KO));
check('FULLSCREEN_OPTIONS.navigationUI = hide', LS.FULLSCREEN_OPTIONS.navigationUI === 'hide');
check('isIOSDevice — iPhone/iPad UA · Macintosh+터치 · Android/데스크톱 false', LS.isIOSDevice({ userAgent: UA_IOS, maxTouchPoints: 5 }) === true
  && LS.isIOSDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 }) === true
  && LS.isIOSDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0 }) === false
  && LS.isIOSDevice({ userAgent: UA_ANDROID, maxTouchPoints: 5 }) === false && LS.isAndroidDevice({ userAgent: UA_ANDROID }) === true && LS.isAndroidDevice({ userAgent: UA_DESKTOP }) === false);
check('isStandaloneDisplay — navigator.standalone · display-mode standalone/fullscreen', LS.isStandaloneDisplay({}, { standalone: true }) === true
  && LS.isStandaloneDisplay({ matchMedia: (q) => ({ matches: /standalone/.test(q) }) }, {}) === true
  && LS.isStandaloneDisplay({ matchMedia: () => ({ matches: false }) }, {}) === false);

// b-1. requestFullscreenSafe
const noDocRes = await LS.requestFullscreenSafe(null);
check('requestFullscreenSafe(문서 없음) → no-document (reject 0)', noDocRes.ok === false && noDocRes.reason === 'no-document');
{
  const d = makeFakeDocument(); const calls = installFullscreenApi(d, 'resolve');
  const r = await LS.requestFullscreenSafe(d);
  check('requestFullscreenSafe 표준 성공 → method standard · {navigationUI:"hide"} 전달 · fullscreenElement 세팅', r.ok === true && r.method === 'standard' && calls.request.length === 1 && calls.request[0] && calls.request[0].navigationUI === 'hide' && d.fullscreenElement === d.documentElement);
  const r2 = await LS.requestFullscreenSafe(d);
  check('이미 전체화면 → method already', r2.ok === true && r2.method === 'already' && calls.request.length === 1);
}
{
  const d = makeFakeDocument(); installFullscreenApi(d, 'reject');
  const r = await LS.requestFullscreenSafe(d);
  check('requestFullscreenSafe 거부(웹킷 없음) → ok false reason rejected (reject 안 함)', r.ok === false && r.reason === 'rejected' && /denied/.test(r.error || ''));
}
{
  const d = makeFakeDocument(); const calls = installFullscreenApi(d, 'throw');
  const r = await LS.requestFullscreenSafe(d);
  check('옵션 객체 거부(throw) → 옵션 없이 재시도 성공', r.ok === true && r.method === 'standard' && calls.request.length === 2 && calls.request[1] === undefined);
}
{
  const d = makeFakeDocument(); const calls = installFullscreenApi(d, 'reject-with-webkit');
  const r = await LS.requestFullscreenSafe(d);
  check('표준 거부 → webkit 폴백 성공', r.ok === true && r.method === 'webkit' && calls.webkit === 1);
}
{
  const d = makeFakeDocument();
  const r = await LS.requestFullscreenSafe(d);
  check('Fullscreen API 자체 없음 → unsupported', r.ok === false && r.reason === 'unsupported');
}
{
  const d = makeFakeDocument(); delete d.documentElement.requestFullscreen; installFullscreenApi(d, 'webkit-only');
  const r = await LS.requestFullscreenSafe(d);
  check('webkitRequestFullscreen 만 있는 구형 WebView → method webkit', r.ok === true && r.method === 'webkit');
}

// b-2. lockOrientationSafe / exitFullscreenSafe
{
  const { screenObj, calls } = makeFakeScreen('resolve');
  const r = await LS.lockOrientationSafe(screenObj, 'landscape');
  check('lockOrientationSafe 성공 → locked true · lock("landscape")', r.ok === true && r.locked === true && calls.lock[0] === 'landscape');
  const r2 = await LS.lockOrientationSafe(makeFakeScreen('reject').screenObj);
  check('lockOrientationSafe 거부 → reject 없이 reason rejected', r2.ok === false && r2.locked === false && r2.reason === 'rejected');
  const r3 = await LS.lockOrientationSafe(makeFakeScreen('throw').screenObj);
  check('lockOrientationSafe throw → reason threw', r3.ok === false && r3.reason === 'threw');
  const r4 = await LS.lockOrientationSafe(null);
  check('lockOrientationSafe API 없음 → unsupported', r4.ok === false && r4.reason === 'unsupported');
}
{
  const d = makeFakeDocument();
  const r0 = await LS.exitFullscreenSafe(d);
  check('exitFullscreenSafe (창 모드) → already-windowed', r0.ok === true && r0.reason === 'already-windowed');
  d.fullscreenElement = d.documentElement;
  const r1 = await LS.exitFullscreenSafe(d);
  check('exitFullscreenSafe 전체화면 → 종료 ok', r1.ok === true && d.fullscreenElement === null);
}

// b-3. 컨트롤러 — Android Chrome 첫 터치 → 전체화면 + 가로 잠금
section('B-2. #7 첫 터치 자동 전체화면 · iOS 폴백 · standalone · 상한');
{
  const env = makeFakeEnv(UA_ANDROID);
  const calls = installFullscreenApi(env.doc, 'resolve');
  const states = [];
  const c = LS.createLandscapeFullscreen({ document: env.doc, window: env.win, screen: env.scr.screenObj, navigator: env.nav, onStateChange: (s) => states.push(s.ok) });
  check('설치 즉시 GESTURE_EVENTS 4종 리스너 등록', LS.GESTURE_EVENTS.every((t) => env.doc.listenerCount(t) === 1));
  check('첫 터치 전에는 아무 것도 요청하지 않음', calls.request.length === 0 && env.scr.calls.lock.length === 0);
  env.doc.dispatch('pointerdown');
  await sleep(10);
  check('첫 pointerdown → requestFullscreen 호출', calls.request.length === 1);
  check('전체화면 성공 → screen.orientation.lock("landscape") 호출', env.scr.calls.lock.length === 1 && env.scr.calls.lock[0] === 'landscape');
  const st = c.getState();
  check('상태 ok·fullscreen·locked·attempts=1', st.ok === true && st.fullscreen === true && st.locked === true && st.attempts === 1 && st.fallback === null);
  check('성공 후 제스처 리스너 해제', env.doc.totalListenerCount() === 2); // fullscreenchange 2종만 남음
  env.doc.dispatch('pointerdown');
  await sleep(5);
  check('성공 후 추가 제스처는 재요청하지 않음', calls.request.length === 1 && c.getState().attempts === 1);
  check('onStateChange 콜백 수신', states.length >= 2 && states.includes(true));
  c.destroy();
  check('destroy → 리스너 0', env.doc.totalListenerCount() === 0);
}
{
  // iOS Safari — Fullscreen API 없음 → 홈 화면 추가 팁
  const env = makeFakeEnv(UA_IOS, { touchPoints: 5 });
  const fallbacks = [];
  const tips = [];
  const ft = makeFakeTimers();
  const c = LS.createLandscapeFullscreen({ document: env.doc, window: env.win, screen: env.scr.screenObj, navigator: env.nav, onFallback: (p) => fallbacks.push(p), onTip: (p) => tips.push(p), setTimeout: ft.setTimeout, clearTimeout: ft.clearTimeout });
  env.doc.dispatch('touchstart');
  await sleep(10);
  const st = c.getState();
  check('iOS → fallback ios-safari · 전체화면 시도 0', st.fallback === 'ios-safari' && st.ok === false && st.tipShown === true && fallbacks.some((f) => f.reason === 'ios-safari'));
  const tipEl = env.doc.getElementById('lsfs-tip');
  check('폴백 팁 DOM #lsfs-tip 표시(「홈 화면에 추가」·role=status)', !!tipEl && /홈 화면에 추가/.test(tipEl.innerHTML) && tipEl.getAttribute('role') === 'status');
  check('팁 스타일 #lsfs-tip-styles 주입 · safe-area 준수', !!env.doc.getElementById('lsfs-tip-styles') && /safe-area-inset-bottom/.test(env.doc.getElementById('lsfs-tip-styles').textContent));
  check('팁 표시 후 제스처 리스너 해제', env.doc.listenerCount('touchstart') === 0 && env.doc.listenerCount('pointerdown') === 0);
  check('팁 타이머 1개 예약 · onTip 콜백', ft.pending.size === 1 && tips.length === 1 && tips[0].shown === true);
  c.showFallbackTip('ios-safari');
  check('팁 중복 표시 차단', tips.length === 1);
  ft.runAll();
  check('타이머 만료 → 팁 DOM 제거', env.doc.getElementById('lsfs-tip') === null);
  c.destroy();
}
{
  // standalone(홈 화면 추가 실행) → 아무 것도 하지 않음
  const env = makeFakeEnv(UA_ANDROID, { standalone: true, standaloneDisplay: true });
  const c = LS.createLandscapeFullscreen({ document: env.doc, window: env.win, screen: env.scr.screenObj, navigator: env.nav });
  const r = await c.attempt('test');
  check('standalone → skipped standalone · 팁 0', r.ok === true && r.skipped === true && r.reason === 'standalone' && c.getState().tipShown === false && env.doc.getElementById('lsfs-tip') === null);
  c.destroy();
}
{
  // 미지원 터치 기기(구형 웹뷰) → 팁 폴백 / 데스크톱 미지원 → 팁 없음
  const env = makeFakeEnv(UA_ANDROID);
  const c = LS.createLandscapeFullscreen({ document: env.doc, window: env.win, screen: env.scr.screenObj, navigator: env.nav, autoInstall: false });
  const r = await c.attempt('test');
  check('API 없는 터치 기기 → unsupported + 폴백 팁', r.ok === false && r.fallback === 'unsupported' && env.doc.getElementById('lsfs-tip') !== null);
  c.destroy();
  const envD = makeFakeEnv(UA_DESKTOP);
  const cD = LS.createLandscapeFullscreen({ document: envD.doc, window: envD.win, screen: envD.scr.screenObj, navigator: envD.nav, autoInstall: false });
  const rD = await cD.attempt('test');
  check('데스크톱 미지원 → unsupported · 팁 없음(조용히 폴백)', rD.ok === false && rD.fallback === 'unsupported' && envD.doc.getElementById('lsfs-tip') === null);
  cD.destroy();
}
{
  // 거부 반복 → 자동 시도 상한(3) 후 리스너 해제
  const env = makeFakeEnv(UA_ANDROID);
  installFullscreenApi(env.doc, 'reject');
  const c = LS.createLandscapeFullscreen({ document: env.doc, window: env.win, screen: env.scr.screenObj, navigator: env.nav });
  env.doc.dispatch('pointerdown');
  await sleep(5);
  env.doc.dispatch('touchstart');
  await sleep(5);
  env.doc.dispatch('click');
  await sleep(5);
  const st = c.getState();
  check('거부 3회 → attempts=3 · 자동 시도 중단 · 리스너 해제 · fallback rejected', st.attempts === 3 && st.ok === false && st.fallback === 'rejected' && env.doc.listenerCount('pointerdown') === 0 && env.doc.listenerCount('click') === 0);
  env.doc.dispatch('click');
  await sleep(5);
  check('상한 후 추가 제스처 무시', c.getState().attempts === 3);
  c.destroy();
}
{
  // 거부 후 두 번째 제스처에서 성공하는 경우(브라우저 제스처 요건)
  const env = makeFakeEnv(UA_ANDROID);
  let n = 0;
  env.doc.documentElement.requestFullscreen = (opts) => {
    n += 1;
    if (n === 1) return Promise.reject(new Error('needs-click'));
    env.doc.fullscreenElement = env.doc.documentElement;
    return Promise.resolve();
  };
  const c = LS.createLandscapeFullscreen({ document: env.doc, window: env.win, screen: env.scr.screenObj, navigator: env.nav });
  env.doc.dispatch('pointerdown');
  await sleep(5);
  check('1차 거부 → 재시도 가능 상태 유지', c.getState().ok === false && c.getState().attempts === 1 && env.doc.listenerCount('click') === 1);
  env.doc.dispatch('click');
  await sleep(10);
  check('2차 click → 전체화면 + 가로 잠금 성공', c.getState().ok === true && c.getState().locked === true && n === 2);
  c.destroy();
}
{
  // orientation.lock 거부 → 전체화면은 성공 · lock 실패만 기록
  const env = makeFakeEnv(UA_ANDROID, { lockImpl: 'reject' });
  installFullscreenApi(env.doc, 'resolve');
  const c = LS.createLandscapeFullscreen({ document: env.doc, window: env.win, screen: env.scr.screenObj, navigator: env.nav, autoInstall: false });
  const r = await c.attempt('test');
  check('lock 거부 → ok true(fullscreen) · locked false · 오류 기록', r.ok === true && r.fullscreen === true && r.locked === false && r.lock.reason === 'rejected' && c.getState().locked === false);
  c.destroy();
}
{
  // 헤드리스 — 문서 없음
  const c = LS.createLandscapeFullscreen({ document: null, window: {}, screen: null, navigator: {}, autoInstall: false });
  const r = await c.attempt('headless');
  check('헤드리스(문서 없음) → reject 없이 결과 객체', r.ok === false && r.reason === 'no-document' && c.getState().ok === false);
}
check('팁 CSS — fixed · 10050 · Noto Serif KR · reduced-motion', /position:fixed/.test(LS.TIP_CSS) && /z-index:10050/.test(LS.TIP_CSS) && /Noto Serif KR/.test(LS.TIP_CSS) && /prefers-reduced-motion/.test(LS.TIP_CSS));

/* ═══════════════════════════════════════════════════════════════════════════
   C. #10 rank_ceremony.js
   ═══════════════════════════════════════════════════════════════════════════ */
section('C. #10 rank_ceremony.js — 서임 배너 descriptor·마크업·CSS');
check('export 계약 — 2500ms · Noto Serif KR · host/style/font id · 100% 한글 기본값', RC.MODULE_ID === 'act1_rank_ceremony' && RC.CEREMONY_DURATION_MS === 2500
  && /Noto Serif KR/.test(RC.CEREMONY_FONT_FAMILY) && RC.CEREMONY_STYLE_ID === 'rk-ceremony-styles' && RC.CEREMONY_HOST_ID === 'rkCeremonyHost'
  && /[가-힣]/.test(RC.DEFAULT_KICKER_KO) && /[가-힣]/.test(RC.DEFAULT_SUBTITLE_KO));
check('FANFARE_PATTERNS — drum_trumpet / trumpet_two / horn_single / royal 모두 2.5초 내 종지', RC.FANFARE_KINDS.length === 4
  && RC.FANFARE_KINDS.every((k) => {
    const p = RC.FANFARE_PATTERNS[k];
    const lastNote = Math.max(0, ...p.notes.map((n) => n.at + n.dur));
    const lastDrum = Math.max(0, ...p.drums.map((d) => d.at + 0.25));
    return p.notes.length >= 2 && Math.max(lastNote, lastDrum) <= 2.5 && RC.FANFARE_PATTERNS[k].notes.every((n) => n.freq > 100 && n.dur > 0);
  }), Object.fromEntries(RC.FANFARE_KINDS.map((k) => [k, { notes: RC.FANFARE_PATTERNS[k].notes.length, drums: RC.FANFARE_PATTERNS[k].drums.length }])));
check('기본 팡파르 = drum_trumpet · 북 5타 + 나팔 5음', RC.DEFAULT_FANFARE === 'drum_trumpet' && RC.FANFARE_PATTERNS.drum_trumpet.drums.length === 5 && RC.FANFARE_PATTERNS.drum_trumpet.notes.length === 5);
check('royal = bell 포함', RC.FANFARE_PATTERNS.royal.bell === true);

{
  const d = RC.normalizeRankCeremony('남작', '목책 주둔지의 성주');
  check('normalize 기본 — kind/rank/title/subtitle/kicker/duration/fanfare', d.kind === 'rank_ceremony' && d.titleKo === '남작' && d.subtitleKo === '목책 주둔지의 성주' && d.kickerKo === RC.DEFAULT_KICKER_KO && d.durationMs === 2500 && d.fanfare === 'drum_trumpet' && d.glyph === '🏰');
  const d2 = RC.normalizeRankCeremony('수습 순례 기사', '');
  check('부제 없음 → 기본 부제 · glyph 🛡️', d2.subtitleKo === RC.DEFAULT_SUBTITLE_KO && d2.glyph === '🛡️');
  const d3 = RC.normalizeRankCeremony('백작 · 대성주', '석조 요새 완성', { tierKo: '대성주', fanfare: 'royal', glyph: '👑', kickerKo: '왕명', durationMs: 3000 });
  check('opts — tierKo/fanfare/glyph/kickerKo/durationMs 반영', d3.tierKo === '대성주' && d3.fanfare === 'royal' && d3.kickerKo === '왕명' && d3.durationMs === 3000 && d3.glyph === '👑');
  const d4 = RC.normalizeRankCeremony({ nameKo: '왕국의 영웅', subtitleKo: '성광 리본', glyph: '🌟', fanfare: 'royal' });
  check('객체 입력 — nameKo/subtitleKo/glyph/fanfare', d4.titleKo === '왕국의 영웅' && d4.subtitleKo === '성광 리본' && d4.glyph === '🌟' && d4.fanfare === 'royal');
  const d5 = RC.normalizeRankCeremony('', '', { durationMs: 0, fanfare: 'constructor' });
  check('빈 이름 → "서임" · durationMs 0 무시(2500) · 프로토타입 키 fanfare 차단 → 기본', d5.titleKo === '서임' && d5.durationMs === 2500 && d5.fanfare === 'drum_trumpet');
  const d6 = RC.normalizeRankCeremony('  남 작  ', '  부 제  ');
  check('공백 정규화', d6.titleKo === '남 작' || d6.titleKo === '남 작');
  const d7 = RC.normalizeRankCeremony('남작', '부제', { hold: true });
  check('hold 옵션', d7.hold === true);
}

{
  const desc = RC.normalizeRankCeremony('남작', '목책 주둔지의 성주', { glyph: '🏰' });
  const html = RC.buildCeremonyMarkup(desc);
  check('마크업 — id/role/aria-live/aria-label/data-fanfare/스타일 변수', html.includes('id="rkCeremonyBanner"') && html.includes('role="status"') && html.includes('aria-live="assertive"')
    && html.includes('aria-label="서임 배너: 남작 — 목책 주둔지의 성주"') && html.includes('data-fanfare="drum_trumpet"') && html.includes('--rk-duration:2500ms') && html.includes('is-active'));
  check('마크업 — 제목·부제·문장·서임 문구·2.5초 표기', html.includes('>남작<') && html.includes('>목책 주둔지의 성주<') && html.includes('>🏰<') && html.includes('<b>서 임</b>') && html.includes('2.5초') && html.includes('rk-ceremony__meter'));
  const long = RC.buildCeremonyMarkup(RC.normalizeRankCeremony('수습 순례 기사 · 은빛 방패', '정찰대장 격파'));
  check('긴 제목(>10자) → --long 클래스', '수습 순례 기사 · 은빛 방패'.length > 10 && long.includes('rk-ceremony__title--long'));
  const holdHtml = RC.buildCeremonyMarkup(desc, { hold: true });
  check('hold 마크업 → is-hold 클래스', holdHtml.includes('is-hold'));
  const evil = RC.buildCeremonyMarkup(RC.normalizeRankCeremony('<img src=x onerror=alert(1)>', '<b>"부제"</b> & \'test\''));
  check('HTML 이스케이프 — 원시 태그 0', !evil.includes('<img') && !evil.includes('<b>"') && evil.includes('&lt;img src=x onerror=alert(1)&gt;') && evil.includes('&lt;b&gt;&quot;부제&quot;&lt;/b&gt; &amp; &#39;test&#39;'));
  const tierHtml = RC.buildCeremonyMarkup(RC.normalizeRankCeremony('백작', '석조 요새', { tierKo: '대성주' }));
  check('tierKo → rk-ceremony__tier 표기', tierHtml.includes('rk-ceremony__tier') && tierHtml.includes('>대성주<'));
}
check('CSS — 앤틱골드 · Noto Serif KR · safe-area · 2.5초 타임라인 · reduced-motion · z-index', /--rk-gold:#e8c06a/.test(RC.CEREMONY_CSS) && /Noto Serif KR/.test(RC.CEREMONY_CSS)
  && /env\(safe-area-inset-top/.test(RC.CEREMONY_CSS) && /env\(safe-area-inset-bottom/.test(RC.CEREMONY_CSS) && /var\(--rk-duration\)/.test(RC.CEREMONY_CSS)
  && /prefers-reduced-motion/.test(RC.CEREMONY_CSS) && /z-index:10020/.test(RC.CEREMONY_CSS) && /rk-shell/.test(RC.CEREMONY_CSS) && /rk-meter/.test(RC.CEREMONY_CSS));
check('CSS — 노치 좌우 안전영역 + 가로 화면 높이 제한(max-height)', /env\(safe-area-inset-left/.test(RC.CEREMONY_CSS) && /env\(safe-area-inset-right/.test(RC.CEREMONY_CSS) && /max-height:calc\(100% - 44px\)/.test(RC.CEREMONY_CSS));

// c-2. 헤드리스 표시(문서 없음) + 가짜 AudioContext
section('C-2. #10 서임 배너 표시·자동 숨김·연출 오디오');
{
  const r = RC.showRankCeremony('남작', '목책 주둔지의 성주', { document: null, audio: null, sound: false });
  check('헤드리스(문서 없음) → shown false no-op · descriptor 정상', r.shown === false && r.descriptor.titleKo === '남작' && r.audioPlayed === false && r.isActive() === false);
}
{
  // 가짜 AudioContext — 팡파르 스케줄 정확도
  const ctx = makeFakeAudioContext('suspended');
  const audio = RC.createCeremonyAudio({ AudioContext: function () { return ctx; }, autoUnlock: false });
  check('사운드 활성 기본 · available true', audio.available === true && audio.isEnabled() === true && audio.isUnlocked() === false);
  const before = ctx._log.oscillators.length;
  const p = audio.play('drum_trumpet');
  const osc = ctx._log.oscillators.slice(before);
  const drums = osc.filter((o) => o.type === 'sine');
  const notes = osc.filter((o) => o.type === 'sawtooth');
  check('play(drum_trumpet) → played true · 북 5 + 나팔 5 = 오실레이터 10', p.played === true && p.drums === 5 && p.notes === 5 && osc.length === 10 && drums.length === 5 && notes.length === 5);
  check('북 피치 112→92 · 시작 시각 0.02+at · 나팔 주파수 D4→F#5', drums[0]._freq === 112 && drums[4]._freq === 92 && near(drums[0]._start, 1.02, 1e-6) && near(notes[0]._freq, 293.66, 1e-6) && near(notes[4]._freq, 739.99, 1e-6));
  const lastEnd = Math.max(...RC.FANFARE_PATTERNS.drum_trumpet.notes.map((n) => n.at + n.dur), ...RC.FANFARE_PATTERNS.drum_trumpet.drums.map((d) => d.at + 0.25));
  check('가장 늦은 나팔 종료 ≤ 2.5초 (2.33초)', lastEnd <= 2.5 && near(lastEnd, 2.33, 1e-9));
  check('suspended → resume 호출', ctx._log.resumes >= 1 && ctx.state === 'running');
  const p2 = audio.play('royal');
  check('royal → 종소리 2음 추가(오실레이터 +2)', p2.played === true && p2.bell === true && ctx._log.oscillators.length === before + 10 + 12);
  check('알 수 없는 kind → played false unknown-kind', audio.play('nope').played === false && audio.play('nope').reason === 'unknown-kind');
  audio.setEnabled(false);
  check('비활성화 → played false disabled', audio.play('drum_trumpet').played === false && audio.play('drum_trumpet').reason === 'disabled');
  audio.setEnabled(true);
  audio.stop();
  check('stop → close 호출', ctx._log.closes === 1);
}
{
  // AudioContext 없음 → 조용히 false
  const audio = RC.createCeremonyAudio({ AudioContext: null, autoUnlock: false });
  check('AudioContext 없음 → available false · play false no-audio-context', audio.available === false && audio.play('drum_trumpet').played === false && audio.play('drum_trumpet').reason === 'no-audio-context');
  const saved = globalThis.AudioContext;
  globalThis.AudioContext = undefined; globalThis.webkitAudioContext = undefined;
  const a2 = RC.createCeremonyAudio({ autoUnlock: false });
  check('전역 AudioContext 없음(Node) → 안전', a2.available === false && a2.play('royal').played === false);
  globalThis.AudioContext = saved;
}
{
  // iOS 첫 터치 언락
  const env = makeFakeEnv(UA_IOS);
  const ctx = makeFakeAudioContext('suspended');
  const unlockedEvents = [];
  const audio = RC.createCeremonyAudio({ AudioContext: function () { return ctx; }, document: env.doc, onUnlock: (p) => unlockedEvents.push(p) });
  check('iOS 언락 리스너 4종 등록(pointerdown/touchstart/click/keydown)', RC.UNLOCK_EVENTS.every((t) => env.doc.listenerCount(t) === 1) && audio.isUnlocked() === false);
  env.doc.dispatch('touchstart');
  check('첫 touchstart → unlock OK · resume 호출 · 무음 버퍼 재생 · unlockedBy=touchstart', audio.isUnlocked() === true && audio.getUnlockedBy() === 'touchstart'
    && ctx.state === 'running' && ctx._log.resumes >= 1 && ctx._log.bufferStarts.length >= 1 && unlockedEvents.length === 1 && unlockedEvents[0].trigger === 'touchstart');
  check('언락 후 리스너 해제', env.doc.totalListenerCount() === 0);
  const r = audio.play('trumpet_two');
  check('언락 후 팡파르 재생 성공 · 결과에 unlocked 표시', r.played === true && r.unlocked === true && r.unlockedBy === 'touchstart');
  audio.destroy();
}
{
  // 가짜 DOM — 표시/자동 숨김/연속 호출/hold/숨기기
  const env = makeFakeEnv(UA_ANDROID);
  const ft = makeFakeTimers();
  const ends = [];
  const shows = [];
  const ctx = makeFakeAudioContext('running');
  const audio = RC.createCeremonyAudio({ AudioContext: function () { return ctx; }, autoUnlock: false });
  const r1 = RC.showRankCeremony('남작', '목책 주둔지의 성주', {
    document: env.doc, audio, setTimeout: ft.setTimeout, clearTimeout: ft.clearTimeout,
    onEnd: (d) => ends.push(d), onShow: (d) => shows.push(d)
  });
  check('가짜 DOM 표시 — shown true · element is-active · host #rkCeremonyHost', r1.shown === true && !!r1.element && r1.element.classList.contains('is-active') && !!env.doc.getElementById('rkCeremonyHost'));
  check('스타일 #rk-ceremony-styles + 폰트 링크 #rk-ceremony-font 주입', !!env.doc.getElementById('rk-ceremony-styles') && env.doc.getElementById('rk-ceremony-styles').textContent.includes('.rk-ceremony{')
    && !!env.doc.getElementById('rk-ceremony-font') && /Noto\+Serif\+KR/.test(env.doc.getElementById('rk-ceremony-font').getAttribute('href')));
  check('배너 마크업 주입 — 제목·부제·팡파르 재생됨', env.doc.getElementById('rkCeremonyHost').innerHTML.includes('>남작<') && r1.audioPlayed === true && r1.descriptor.durationMs === 2500);
  check('onShow 콜백 · isActive true', shows.length === 1 && r1.isActive() === true && RC.isCeremonyActive() === true);
  check('자동 숨김 타이머 = 정확히 2500ms', ft.pending.size === 1 && Array.from(ft.pending.values())[0].ms === 2500);
  ft.runAll();
  check('2.5초 후 자동 숨김 — host 비움 · isActive false · onEnd 호출', env.doc.getElementById('rkCeremonyHost').innerHTML === '' && r1.isActive() === false && RC.isCeremonyActive() === false && ends.length === 1 && ends[0].titleKo === '남작');

  // 연속 호출 — 이전 타이머 정리 후 새로 표시
  const a = RC.showRankCeremony('수습 순례 기사', '정찰대장 격파', { document: env.doc, audio, setTimeout: ft.setTimeout, clearTimeout: ft.clearTimeout });
  const firstTimerId = Array.from(ft.pending.keys())[0];
  const b = RC.showRankCeremony('백작 · 대성주', '석조 요새 완성', { document: env.doc, audio, setTimeout: ft.setTimeout, clearTimeout: ft.clearTimeout, glyph: '👑' });
  check('연속 호출 → 이전 타이머 clearTimeout · 새 배너로 교체', ft.cleared.includes(firstTimerId) && ft.pending.size === 1 && env.doc.getElementById('rkCeremonyHost').innerHTML.includes('>백작 · 대성주<') && a.isActive() === false && b.isActive() === true);
  b.hide();
  check('hide() → 즉시 정리 · 타이머 0', env.doc.getElementById('rkCeremonyHost').innerHTML === '' && ft.pending.size === 0 && b.isActive() === false);

  // hold — 타이머 없음 · is-hold 유지
  const h = RC.showRankCeremony('남작', '연출 확인', { document: env.doc, audio, hold: true, setTimeout: ft.setTimeout, clearTimeout: ft.clearTimeout });
  check('hold → 타이머 예약 0 · is-hold 클래스 · 유지', ft.pending.size === 0 && h.element.classList.contains('is-hold') && h.hold === true && h.isActive() === true);
  RC.hideRankCeremony();
  check('hideRankCeremony() → 정리', env.doc.getElementById('rkCeremonyHost').innerHTML === '' && RC.isCeremonyActive() === false && RC.getActiveCeremony() === null);

  // sound:false → 소리 0
  const ctxBefore = ctx._log.oscillators.length;
  const q = RC.showRankCeremony('남작', '무음', { document: env.doc, audio, sound: false, setTimeout: ft.setTimeout, clearTimeout: ft.clearTimeout });
  check('sound:false → 오디오 스케줄 0', q.audioPlayed === false && ctx._log.oscillators.length === ctxBefore);
  RC.hideRankCeremony();
  audio.destroy();
}
{
  // 모듈 기본 오디오 경로(showRankCeremony 가 document 만 받고 전역 AudioContext 사용)
  const env = makeFakeEnv(UA_ANDROID);
  const saved = globalThis.AudioContext;
  const ctx = makeFakeAudioContext('running');
  globalThis.AudioContext = function () { return ctx };
  const ft = makeFakeTimers();
  const r = RC.showRankCeremony('남작', '기본 오디오 경로', { document: env.doc, setTimeout: ft.setTimeout, clearTimeout: ft.clearTimeout });
  check('기본 오디오 경로 → 팡파르 자동 재생 · 언락 리스너 자동 설치', r.audioPlayed === true && RC.UNLOCK_EVENTS.some((t) => env.doc.listenerCount(t) === 1));
  RC.hideRankCeremony();
  globalThis.AudioContext = saved;
  if (RC.getCeremonyAudioState) { const st = RC.getCeremonyAudioState(); check('getCeremonyAudioState — 상태 객체', typeof st.unlocked === 'boolean' && st.available === true); }
}

/* ═══════════════════════════════════════════════════════════════════════════
   D. #5 mount_system.js
   ═══════════════════════════════════════════════════════════════════════════ */
section('D. #5 mount_system.js — 이동 속도 정본 1:1 일치');
check('상수 정본 — 야외 3.40 / 실내 0.60·2.04 / 1.35 / 4.59·2.754 / 1.75 / 5.95 / 0.5 / 1.2 / 2.10 / 7.14 / 12칸', MS.BASE_WALK_SPEED === 3.4 && MS.INDOOR_SPEED_MULT === 0.6 && MS.INDOOR_WALK_SPEED === 2.04
  && MS.WALK_SPEED_CAP_MULT === 1.35 && MS.WALK_SPEED_CAP === 4.59 && MS.INDOOR_WALK_SPEED_CAP === 2.754
  && MS.MOUNT_SPEED_MULT === 1.75 && MS.MOUNT_BASE_SPEED === 5.95 && MS.MOUNT_SHOE_REFLECT === 0.5 && MS.MOUNT_CHARGE_BOOST === 1.2
  && MS.MOUNT_SPEED_CAP_MULT === 2.1 && MS.MOUNT_SPEED_CAP === 7.14 && MS.SADDLE_BAG_SLOTS === 12);
check('파생값 일치 — 3.4×0.60=2.04 · 3.4×1.35=4.59 · 2.04×1.35=2.754 · 3.4×1.75=5.95 · 3.4×2.10=7.14 · 1.75×1.2=2.10', near(MS.BASE_WALK_SPEED * MS.INDOOR_SPEED_MULT, 2.04, 1e-9) && near(MS.BASE_WALK_SPEED * MS.WALK_SPEED_CAP_MULT, 4.59, 1e-9)
  && near(MS.INDOOR_WALK_SPEED * MS.WALK_SPEED_CAP_MULT, 2.754, 1e-9) && near(MS.BASE_WALK_SPEED * MS.MOUNT_SPEED_MULT, 5.95, 1e-9)
  && near(MS.BASE_WALK_SPEED * MS.MOUNT_SPEED_CAP_MULT, 7.14, 1e-9) && near(MS.MOUNT_SPEED_MULT * MS.MOUNT_CHARGE_BOOST, 2.1, 1e-9));

const SHOE_EXPECT = [
  ['common', '일반', 0.04], ['advanced', '고급', 0.07], ['rare', '희귀', 0.10], ['epic', '영웅', 0.13],
  ['set', '세트', 0.15], ['legendary', '전설', 0.16], ['unique', '유니크', 0.18], ['mythic', '신화', 0.20]
];
check('신발 8등급 — 키·한글명·보너스(4/7/10/13/15/16/18/20%) 1:1', MS.SHOE_GRADE_ORDER.length === 8 && SHOE_EXPECT.every(([k, ko, b]) => MS.SHOE_GRADES[k] && MS.SHOE_GRADES[k].nameKo === ko && near(MS.SHOE_GRADES[k].bonus, b, 1e-12)) && MS.SHOE_GRADE_ORDER.join(',') === SHOE_EXPECT.map((x) => x[0]).join(','));
check('resolveShoeBonus — 영문 키·한글 이름·별칭·숫자·방어', near(MS.resolveShoeBonus('mythic'), 0.20) && near(MS.resolveShoeBonus('신화'), 0.20) && near(MS.resolveShoeBonus('일반'), 0.04) && near(MS.resolveShoeBonus('legend'), 0.16) && near(MS.resolveShoeBonus(0.07), 0.07)
  && MS.resolveShoeBonus('모름') === 0 && MS.resolveShoeBonus('__proto__') === 0 && MS.resolveShoeBonus('constructor') === 0 && MS.resolveShoeBonus(-1) === 0 && MS.resolveShoeBonus(5) === 1 && MS.resolveShoeBonus(null) === 0);

{
  const w = MS.computeMoveSpeed({});
  check('기본 도보(야외) → 3.4 m/s · ×1 · 100% · 상한 미적용', w.speed === 3.4 && w.multiplier === 1 && w.percent === 100 && w.walkSpeed === 3.4 && w.walkCapped === false && w.mounted === false && w.indoor === false);
  const wi = MS.computeMoveSpeed({ indoor: true });
  check('기본 도보(실내) → ×0.60 = 2.04 m/s · 100% · indoor', wi.speed === 2.04 && wi.indoor === true && wi.baseSpeed === 2.04 && wi.indoorMult === 0.6 && wi.percent === 100);

  let walkOk = true; const walkDetail = [];
  for (const [k, ko, b] of SHOE_EXPECT) {
    for (const g of [k, ko]) {
      const r = MS.computeMoveSpeed({ shoeGrade: g });
      const exp = Math.round(3.4 * (1 + b) * 1000) / 1000;
      if (!near(r.speed, exp, 1e-9) || r.walkCapped || !near(r.multiplier, 1 + b, 1e-9)) { walkOk = false; walkDetail.push([g, r.speed, exp]); }
    }
  }
  check('도보 신발 8등급(한글/영문) → 3.4×(1+보너스) 정확 · 상한 미달', walkOk, walkDetail);
  check('도보 신화 = 4.08 m/s (120%)', MS.computeMoveSpeed({ shoeGrade: 'mythic' }).speed === 4.08 && MS.computeMoveSpeed({ shoeGrade: 'mythic' }).percent === 120);
  check('실내 도보 신화 = 2.448 m/s (120%)', MS.computeMoveSpeed({ shoeGrade: 'mythic', indoor: true }).speed === 2.448);

  const cap1 = MS.computeMoveSpeed({ shoeGrade: 'mythic', walkBuffPct: 0.2 });
  check('도보 신화 20% + 버프 20% = 140% → 상한 135% = 4.59 m/s · walkCapped', cap1.speed === 4.59 && cap1.walkCapped === true && cap1.walkMult === 1.35 && cap1.percent === 135);
  const cap1i = MS.computeMoveSpeed({ shoeGrade: 'mythic', walkBuffPct: 0.2, indoor: true });
  check('실내 도보 상한 135% = 2.754 m/s · walkCapped', cap1i.speed === 2.754 && cap1i.walkCapped === true && cap1i.walkMult === 1.35 && cap1i.percent === 135);
  const cap2 = MS.computeMoveSpeed({ shoeBonus: 0.6 });
  check('도보 극단 +60% → 4.59 고정', cap2.speed === 4.59 && cap2.walkCapped === true);
  const buffOnly = MS.computeMoveSpeed({ walkBuffPct: 0.1 });
  check('벌꿀 빵 +10%(신발 없음) → 3.74 m/s', buffOnly.speed === 3.74 && near(buffOnly.multiplier, 1.1, 1e-9));

  const m0 = MS.computeMoveSpeed({ mounted: true });
  check('군마 탑승 기본 → ×1.75 · 5.95 m/s · 175%', m0.speed === 5.95 && m0.multiplier === 1.75 && m0.percent === 175 && m0.mountMult === 1.75 && m0.mountSpeed === 5.95 && m0.mounted === true && m0.charging === false);

  let mountOk = true; const mountDetail = [];
  for (const [k, ko, b] of SHOE_EXPECT) {
    const r = MS.computeMoveSpeed({ mounted: true, shoeGrade: k });
    const exp = Math.round(3.4 * 1.75 * (1 + b * 0.5) * 1000) / 1000;
    if (!near(r.speed, exp, 1e-9) || !near(r.mountMult, Math.round(1.75 * (1 + b * 0.5) * 1000) / 1000, 1e-9)) { mountOk = false; mountDetail.push([k, r.speed, exp]); }
  }
  check('탑승 신발 8등급 → 신발 옵션 50%만 반영 (3.4×1.75×(1+보너스×0.5))', mountOk, mountDetail);
  check('탑승 일반 신발(+4%) → 6.069 m/s (1.75×1.02)', MS.computeMoveSpeed({ mounted: true, shoeGrade: 'common' }).speed === 6.069);
  check('탑승 신화(+20%) → 6.545 m/s (1.75×1.10)', MS.computeMoveSpeed({ mounted: true, shoeGrade: 'mythic' }).speed === 6.545);

  const c0 = MS.computeMoveSpeed({ mounted: true, charging: true });
  check('질주 돌진 기본 → ×2.10 · 7.14 m/s · 210%', c0.speed === 7.14 && c0.multiplier === 2.1 && c0.percent === 210 && c0.chargeSpeed === 7.14 && c0.charging === true);
  const c1 = MS.computeMoveSpeed({ mounted: true, charging: true, shoeGrade: 'mythic' });
  check('질주 돌진 신화(+20%) → 원값 2.31× 상한 → 7.14 · chargeCapped', c1.speed === 7.14 && c1.chargeCapped === true && near(c1.mountMult, 1.925, 1e-9));
  const c2 = MS.computeMoveSpeed({ mounted: true, charging: true, shoeGrade: 'common' });
  check('질주 돌진 일반(+4%) → 원값 1.785×1.2=2.142 → 상한 7.14 · chargeCapped', c2.speed === 7.14 && c2.chargeCapped === true);
  const c3 = MS.computeMoveSpeed({ charging: true });
  check('탑승 없이 charging=true → 무시(도보 3.4)', c3.speed === 3.4 && c3.charging === false && c3.mounted === false);
  const mCap = MS.computeMoveSpeed({ mounted: true, shoeGrade: 'mythic', walkBuffPct: 0.2 });
  check('탑승 신화+버프 20% → (0.2+0.2)×0.5=0.2 → 1.75×1.2=2.10 상한 7.14', mCap.speed === 7.14 && mCap.mountMult === 2.1);
}

section('D-2. #5 군마 5종 .glb 레지스트리 (PR #795 · #799)');
{
  const v = MS.validateMountRegistry({ exists });
  check('레지스트리 검증 — 5종 · 문제 0 · 누락 파일 0', v.ok === true && v.count === 5 && v.problems.length === 0 && v.missingFiles.length === 0, v);
  check('MOUNT_MODEL_ORDER 5종 순서', MS.MOUNT_MODEL_ORDER.join(',') === 'old_warhorse,black_warhorse,white_warhorse,heavy_black_barded,heavy_white_barded');
  const models = MS.listMountModels();
  check('5종 모두 .glb·.png 실존(실파일)', models.every((m) => exists(m.file.replace(/^\.\//, '')) && exists(m.icon.replace(/^\.\//, ''))) && models.length === 5);
  check('낡은 군마 — 기본 · PR #795 · 밤색 3구역 · 경갑', MS.getMountModel('old_warhorse').nameKo === '낡은 군마' && MS.getMountModel('old_warhorse').sourcePr === '#795' && MS.getMountModel('old_warhorse').barding === false && /3구역/.test(MS.getMountModel('old_warhorse').noteKo));
  check('흑마·백마 — PR #795 · 경갑/탐험용', ['black_warhorse', 'white_warhorse'].every((id) => MS.getMountModel(id).sourcePr === '#795' && MS.getMountModel(id).barding === false && /탐험용/.test(MS.getMountModel(id).roleKo)));
  check('중갑 흑마·중갑 백마 — PR #799 · 판금 마갑 · 중갑기병 전용', ['heavy_black_barded', 'heavy_white_barded'].every((id) => MS.getMountModel(id).sourcePr === '#799' && MS.getMountModel(id).barding === true && MS.getMountModel(id).tierKo === '중갑기병' && /마갑/.test(MS.getMountModel(id).roleKo)));
  check('모든 모델 speedMult = 1.75(단일 기준) · 미지/프로토타입 키 null', models.every((m) => m.speedMult === MS.MOUNT_SPEED_MULT) && MS.getMountModel('constructor') === null && MS.getMountModel('__proto__') === null && MS.getMountModel('nope') === null);

  const bad = MS.validateMountRegistry({ exists: (p) => !/heavy-white/.test(p) });
  check('레지스트리 검증 — 파일 누락 감지', bad.ok === false && bad.missingFiles.length === 2 && bad.problems.some((p) => /missing files/.test(p)));
}

section('D-3. #5 상태기계 — 호루라기 · 탑승/하차 · 야외 전용');
{
  const ev = { whistle: 0, summoned: 0, mount: 0, dismount: 0, dismiss: 0, saddle: [], state: [] };
  const invCalls = [];
  const adapter = { baseCapacity: 24, onCapacityChange: (cap, info) => invCalls.push([cap, info.bonus]) };
  const m = MS.createMountSystem({
    modelId: 'old_warhorse', inventory: adapter,
    onWhistle: () => ev.whistle += 1, onSummoned: () => ev.summoned += 1, onMount: () => ev.mount += 1,
    onDismount: () => ev.dismount += 1, onDismiss: () => ev.dismiss += 1,
    onSaddleBagChange: (i) => ev.saddle.push(i), onStateChange: (s) => ev.state.push(s.state)
  });
  const s0 = m.getState();
  check('초기 — stabled · 도보 3.4 · 안장 가방 0(비활성)', s0.state === 'stabled' && s0.mounted === false && s0.speed.speed === 3.4 && s0.saddleBag.bonus === 0 && s0.saddleBag.available === false && s0.modelId === 'old_warhorse');
  check('소환 전 탑승 불가 → not_summoned', m.mount(1).ok === false && m.mount(1).reason === 'not_summoned');
  check('소환 전 하차 → not_mounted', m.dismount().ok === false && m.dismount().reason === 'not_mounted');
  const w = m.whistle();
  check('호루라기 → ok · summoning · delay 1200ms · cooldown 12000ms · 낡은 군마', w.ok === true && w.state === 'summoning' && w.delayMs === 1200 && w.cooldownMs === 12000 && w.model.nameKo === '낡은 군마' && w.model.sourcePr === '#795');
  check('소환 중 재호루라기 → summoning 거부', m.whistle().ok === false && m.whistle().reason === 'summoning');
  check('소환 중 탑승 → not_arrived', m.mount(1).ok === false && m.mount(1).reason === 'not_arrived');
  m.update(600);
  check('600ms — 아직 소환 중', m.getState().state === 'summoning' && m.isSummoned() === false);
  m.update(600);
  check('1200ms — 도착 · summoned · onSummoned 1 · 안장 가방 +12 활성', m.getState().state === 'summoned' && ev.summoned === 1 && m.isSaddleBagAvailable() === true && m.getSaddleBagBonus() === 12);
  check('안장 가방으로 가방 24칸 → 36칸 · 어댑터 통지 [36, 12]', m.getInventoryCapacity(24).capacity === 36 && m.getInventoryCapacity(24).bonus === 12 && invCalls.length === 1 && invCalls[0][0] === 36 && invCalls[0][1] === 12);
  check('소환 완료 후 재호루라기 → already_summoned', m.whistle().ok === false && m.whistle().reason === 'already_summoned');
  check('너무 멀리서 탑승(5m > 3m) → too_far', m.mount(5).ok === false && m.mount(5).reason === 'too_far' && m.mount(5).maxDistance === 3.0);
  check('경계 3.0m → 탑승 성공', m.mount(3.0).ok === true && m.isMounted() === true);
  const sM = m.getState();
  check('탑승 중 — mounted · 이동속도 ×1.75 = 5.95 m/s · 175% · onMount 1', sM.state === 'mounted' && sM.speed.speed === 5.95 && sM.speed.multiplier === 1.75 && sM.speed.percent === 175 && ev.mount === 1);
  check('탑승 중 재탑승 → already_mounted · 호루라기 → already_mounted', m.mount(0).reason === 'already_mounted' && m.whistle().reason === 'already_mounted');
  check('탑승 중 안장 가방 유지 +12', m.getSaddleBagBonus() === 12 && m.getInventoryCapacity(20).capacity === 32);
  const dm = m.dismount();
  check('하차 → summoned · 도보 3.4 m/s · 안장 가방 유지 · onDismount 1', dm.ok === true && dm.state === 'summoned' && dm.speed === 3.4 && dm.speedMult === 1 && ev.dismount === 1 && m.getSaddleBagBonus() === 12);
  const dis = m.dismiss();
  check('돌려보내기 → stabled · 안장 가방 0(비활성) · 어댑터 [24, 0] · onDismiss 1', dis.ok === true && dis.state === 'stabled' && dis.saddleBagBonus === 0 && m.getSaddleBagBonus() === 0 && invCalls[invCalls.length - 1][0] === 24 && invCalls[invCalls.length - 1][1] === 0 && ev.dismiss === 1);
  check('이미 stabled → dismiss already_stabled', m.dismiss().ok === false && m.dismiss().reason === 'already_stabled');
  const w2 = m.whistle();
  check('소환 직후 12초 쿨다운 — 남은 시간 10800ms', w2.ok === false && w2.reason === 'cooldown' && w2.remainingMs === 10800);
  advance(m, 10799);
  check('10799ms — 아직 1ms 남음', m.whistle().ok === false && m.whistle().remainingMs === 1);
  advance(m, 1);
  check('12000ms — 쿨다운 해제 후 호루라기 성공', m.whistle().ok === true);
  check('onWhistle 콜백 2회', ev.whistle === 2);
}
{
  // 야외 전용 — 실내/던전 진입 시 자동 하차·해제
  const m = MS.createMountSystem({});
  m.whistle(); m.update(1200); m.mount(0);
  check('야외(outdoor)에서 탑승 상태', m.isMounted() === true && m.getState().outdoor === true);
  const loc = m.setLocationType('dungeon');
  check('setLocationType("dungeon") → 자동 하차 + 해제(stabled) · autoDismounted true', loc.ok === true && loc.outdoor === false && loc.autoDismounted === true && loc.autoDismissed === true && m.getState().state === 'stabled' && m.getSaddleBagBonus() === 0);
  const w = (() => { m.reset(); return m.whistle(); })();
  m.update(1200);
  check('reset 후 소환 · 던전 상태에선 탑승 거부', w.ok === true && m.isSummoned() === true && m.setLocationType('dungeon').autoDismissed === true);
  m.reset(); m.whistle(); m.update(1200);
  m.setLocationType('indoor');
  check('소환된 상태에서도 실내 진입 → 자동 해제(stabled)', m.isSummoned() === false && m.getState().state === 'stabled');
  const okOut = m.setOutdoor(true);
  check('setOutdoor(true) → 야외 복귀', okOut.ok === true && okOut.outdoor === true && m.getState().outdoor === true);
  // 실내 상태로 생성된 시스템 — 소환은 되지만 탑승은 거부(야외 전용 방어 게이트)
  const mi = MS.createMountSystem({ locationType: 'indoor' });
  mi.whistle(); mi.update(1200);
  const mnt = mi.mount(0);
  check('실내에서 탑승 시도 → indoor_not_allowed', mnt.ok === false && mnt.reason === 'indoor_not_allowed' && mi.isSummoned() === true);
  check('잘못된 위치 입력 → invalid_location', m.setLocationType('').ok === false && m.setLocationType(null).ok === false);
  for (const locName of ['field', 'village', 'east_field', 'outdoor', '야외', '필드', '마을']) check('야외 위치 인정: ' + locName, MS.isOutdoorLocationType(locName) === true);
  for (const locName of ['indoor', 'dungeon', 'inn', 'cabin', '실내', '']) check('실내 위치 거부: ' + (locName || '(빈값)'), MS.isOutdoorLocationType(locName) === false);
}

section('D-4. #5 질주 돌진 — 넉백 + 기절 파라미터 · 쿨다운 · 1회 판정');
{
  const hits = [];
  const m = MS.createMountSystem({ onChargeHit: (h) => hits.push(h) });
  check('미탑승 질주 → not_mounted', m.charge().ok === false && m.charge().reason === 'not_mounted');
  m.whistle(); m.update(1200); m.mount(0);
  const c = m.charge(1);
  check('질주 돌진 시작 → ok · 속도 7.14 m/s · 210% · 지속 450ms · 쿨다운 6000ms', c.ok === true && c.speed === 7.14 && c.speedMult === 2.1 && c.percent === 210 && c.durationMs === 450 && c.cooldownMs === 6000);
  check('돌진 파라미터 — 넉백 4.0m · 기절 700ms · 판정 반경 2.2m · 1회', c.params.knockbackDistance === 4.0 && c.params.stunMs === 700 && c.params.hitRadius === 2.2 && c.params.hitOnce === true);
  check('돌진 중 이동 속도 7.14(mounted+charging)', m.getMoveSpeed().speed === 7.14 && m.getMoveSpeed().charging === true && m.getState().charging === true);
  check('돌진 중 재돌진 → charging 거부', m.charge(1).ok === false && m.charge(1).reason === 'charging');
  const h1 = m.resolveChargeHit('wolf-1', 1.5);
  check('대상 판정(1.5m ≤ 2.2m) → hit · 넉백 {4, 방향} · 기절 700ms', h1.hit === true && h1.targetId === 'wolf-1' && h1.knockback.distance === 4.0 && h1.knockback.direction === 1 && h1.stunMs === 700);
  check('같은 대상 두 번째 판정 → already_hit(1회 제한)', m.resolveChargeHit('wolf-1', 1.0).hit === false && m.resolveChargeHit('wolf-1', 1.0).reason === 'already_hit');
  check('경계 2.2m → hit · 대상 2', m.resolveChargeHit('wolf-2', 2.2).hit === true);
  check('2.21m → out_of_range', m.resolveChargeHit('wolf-3', 2.21).hit === false && m.resolveChargeHit('wolf-3', 2.21).reason === 'out_of_range');
  check('대상 id 없음 → no_target', m.resolveChargeHit('', 1).hit === false && m.resolveChargeHit('', 1).reason === 'no_target');
  check('거리 NaN → out_of_range', m.resolveChargeHit('wolf-4', NaN).hit === false && m.resolveChargeHit('wolf-4', NaN).reason === 'out_of_range');
  check('onChargeHit 콜백 2회', hits.length === 2);
  m.update(449);
  check('449ms — 아직 돌진 중 · 7.14 m/s', m.isCharging() === true && m.getMoveSpeed().speed === 7.14);
  m.update(1);
  check('450ms — 돌진 종료 → 탑승 속도 5.95 복귀', m.isCharging() === false && m.getMoveSpeed().speed === 5.95 && m.getState().charge === null);
  check('돌진 종료 후 대상 판정 → not_charging', m.resolveChargeHit('wolf-9', 1).hit === false && m.resolveChargeHit('wolf-9', 1).reason === 'not_charging');
  const c2 = m.charge(1);
  check('직후 재돌진 → cooldown 남은 5550ms', c2.ok === false && c2.reason === 'cooldown' && c2.remainingMs === 5550);
  advance(m, 5549);
  check('5549ms — 1ms 남음', m.charge(1).ok === false && m.charge(1).remainingMs === 1);
  advance(m, 1);
  check('5550ms — 쿨다운 해제 → 재돌진 ok', m.charge(1).ok === true);
  const d = m.dismount();
  check('돌진 중 하차 → 돌진 취소(chargeEnded) · 속도 도보', d.ok === true && d.chargeEnded === true && m.isCharging() === false && d.speed === 3.4);
}

section('D-5. #5 마상 베기 — 부채꼴 판정 · 쿨다운');
{
  const m = MS.createMountSystem({});
  check('미탑승 베기 → not_mounted', m.slash(0).ok === false && m.slash(0).reason === 'not_mounted');
  m.whistle(); m.update(1200); m.mount(0);
  const origin = { x: 0, z: 0 };
  const targets = [
    { id: 'front', x: 0, z: 2.0 },      // 정면 2m → hit
    { id: 'right', x: 2.0, z: 0.0 },    // 90° → out_of_arc
    { id: 'far', x: 0, z: 5.0 },        // 5m → out_of_range
    { id: 'edge', x: Math.sin(Math.PI / 3) * 2.79, z: Math.cos(Math.PI / 3) * 2.79 } // 60°·2.79m → 경계 hit
  ];
  const s = m.slash(0, { origin, targets });
  check('마상 베기 시작 → ok · hitbox {range 2.8 · arc 120° · damageMult 1.6 · cd 1100ms}', s.ok === true && s.hitbox.range === 2.8 && s.hitbox.arcDeg === 120 && s.hitbox.halfArcDeg === 60 && s.hitbox.damageMult === 1.6 && s.hitbox.cooldownMs === 1100 && s.cooldownMs === 1100);
  check('판정 — 정면·경계(60°, 2.79m) hit · 90° out_of_arc · 5m out_of_range', s.hits.length === 2 && s.hits.some((h) => h.targetId === 'front') && s.hits.some((h) => h.targetId === 'edge') && !s.hits.some((h) => h.targetId === 'right') && !s.hits.some((h) => h.targetId === 'far'), s.hits);
  check('직후 재베기 → cooldown 1100ms', m.slash(0).ok === false && m.slash(0).reason === 'cooldown' && m.slash(0).remainingMs === 1100);
  m.update(1099);
  check('1099ms — 1ms 남음', m.slash(0).ok === false && m.slash(0).remainingMs === 1);
  m.update(1);
  check('1100ms — 쿨다운 해제 → 재베기 ok', m.slash(0).ok === true);

  const pure = MS.computeSlashHit(origin, 0, { x: 0, z: 2 });
  check('computeSlashHit 정면 → hit · distance 2 · angle 0', pure.hit === true && pure.distance === 2 && pure.angleDeg === 0 && pure.damageMult === 1.6);
  const back = MS.computeSlashHit(origin, 0, { x: 0, z: -2 });
  check('computeSlashHit 뒤 → out_of_arc (180°)', back.hit === false && back.reason === 'out_of_arc' && back.angleDeg === 180);
  const left = MS.computeSlashHit(origin, 0, { x: -2, z: 0 });
  check('computeSlashHit 왼쪽 90° → out_of_arc', left.hit === false && left.reason === 'out_of_arc' && left.angleDeg === 90);
  const exactRange = MS.computeSlashHit(origin, 0, { x: 0, z: 2.8 });
  check('경계 거리 2.8m → hit · 2.801m → out_of_range', exactRange.hit === true && MS.computeSlashHit(origin, 0, { x: 0, z: 2.801 }).hit === false && MS.computeSlashHit(origin, 0, { x: 0, z: 2.801 }).reason === 'out_of_range');
  const exactArc = MS.computeSlashHit(origin, 0, { x: Math.sin(Math.PI / 3) * 2, z: Math.cos(Math.PI / 3) * 2 });
  check('경계 각도 60.0° → hit · 60.5° → out_of_arc', exactArc.hit === true && Math.abs(exactArc.angleDeg - 60) < 1e-6 && MS.computeSlashHit(origin, 0, { x: Math.sin((60.5 * Math.PI) / 180) * 2, z: Math.cos((60.5 * Math.PI) / 180) * 2 }).hit === false);
  const facingPi = MS.computeSlashHit(origin, Math.PI, { x: 0, z: -2 });
  check('yaw π(북쪽 -Z) 정면 → hit', facingPi.hit === true);
  const wrap = MS.computeSlashHit(origin, -Math.PI + 0.1, { x: 0.1, z: -2 });
  check('±π 경계 각도 래핑 → hit', wrap.hit === true);
  check('NaN 좌표 → no_position · null → no_position', MS.computeSlashHit(origin, 0, { x: NaN, z: 1 }).reason === 'no_position' && MS.computeSlashHit(null, 0, { x: 0, z: 1 }).reason === 'no_position');
  const rx = m.resolveSlashHit(0, origin, { id: 't', x: 1, z: 1 });
  check('resolveSlashHit 메서드 → hit true', rx.hit === true);
  m.dismount();
  check('하차 후 베기 → not_mounted', m.slash(0).ok === false && m.slash(0).reason === 'not_mounted');
}

section('D-6. #5 장비 속도 연동 · 모델 · 스냅샷 · 리셋');
{
  const m = MS.createMountSystem({ shoeGrade: 'mythic', walkBuffPct: 0.05 });
  const w0 = m.getMoveSpeed();
  check('초기 장비(신화+버프 5%) 도보 → 3.4×1.25=4.25 (125%)', w0.speed === 4.25 && w0.percent === 125 && w0.mounted === false);
  m.whistle(); m.update(1200); m.mount(0);
  const m0 = m.getMoveSpeed();
  check('탑승(신화+5%) → (0.20+0.05)×0.5=0.125 → 1.75×1.125=1.96875 → 6.694 m/s · 196.88%', near(m0.multiplier, 1.969, 1e-3) && m0.speed === 6.694 && m0.percent === 196.88, { speed: m0.speed, mult: m0.multiplier, percent: m0.percent });
  const eq1 = m.setEquip({ shoeGrade: 'common', walkBuffPct: 0 });
  check('setEquip(일반 신발) → 탑승 6.069 · 도보 3.536', eq1.speed === 6.069 && eq1.mountSpeed === 6.069 && eq1.walkSpeed === 3.536);
  const eq2 = m.setEquip({ shoeBonus: 0.6 });
  check('setEquip(shoeBonus 0.6) → 도보 상한 4.59 · 탑승 상한 7.14', eq2.walkSpeed === 4.59 && eq2.walkCapped === true && eq2.mountSpeed === 7.14 && eq2.mountCapped === true);
  const eq3 = m.setEquip({ shoeGrade: null, shoeBonus: 0, walkBuffPct: 0 });
  check('장비 초기화 → 탑승 5.95', eq3.speed === 5.95);

  const sm = m.setModel('heavy_white_barded');
  check('setModel(중갑 백마) → ok · barding true · 중갑기병', sm.ok === true && sm.model.barding === true && sm.model.tierKo === '중갑기병' && m.getModel() === MS.MOUNT_MODELS.heavy_white_barded);
  const bad = m.setModel('nope');
  check('setModel(미지) → unknown_model · 기존 유지', bad.ok === false && bad.reason === 'unknown_model' && m.getState().modelId === 'heavy_white_barded');
  check('setModel(프로토타입 키) → 거부', m.setModel('constructor').ok === false && m.setModel('__proto__').ok === false);

  const snap = m.getState();
  check('스냅샷 필드 — module/model/state/speed/saddleBag/cooldowns/equip/counts', snap.module === 'act1_mount_system' && snap.modelId === 'heavy_white_barded' && snap.state === 'mounted' && snap.mounted === true && snap.summoned === false
    && typeof snap.cooldowns.whistleRemainingMs === 'number' && typeof snap.cooldowns.chargeRemainingMs === 'number' && typeof snap.cooldowns.slashRemainingMs === 'number'
    && snap.saddleBag.bonus === 12 && snap.speed.speed === 5.95 && snap.counts.whistle === 1);
  const r = m.reset();
  check('reset() → stabled · 속도 3.4 · 쿨다운 0(재소환 가능) · counts 0 · 안장 0', r.state === 'stabled' && r.speed.speed === 3.4 && r.saddleBag.bonus === 0 && r.counts.whistle === 0 && r.counts.charge === 0 && r.counts.slash === 0 && r.cooldowns.whistleRemainingMs === 0 && m.whistle().ok === true);
}
{
  // 어댑터 교체(setInventory) + getInventoryCapacity 어댑터 경유 + update 큰 dt 폭주 방지
  const calls = [];
  const m = MS.createMountSystem({});
  m.setInventory({ getBaseCapacity: () => 18, onCapacityChange: (cap, info) => calls.push([cap, info.bonus]) });
  check('setInventory → 초기 통지 18칸(보너스 0)', calls.length === 1 && calls[0][0] === 18 && calls[0][1] === 0);
  check('getInventoryCapacity() 어댑터 경유 → base 18 + 0', m.getInventoryCapacity().capacity === 18 && m.getInventoryCapacity().base === 18);
  m.whistle(); m.update(99999);
  check('update(99999) → maxStepMs 5000 클램프 후 소환 도착 · 가방 30칸', m.isSummoned() === true && calls[calls.length - 1][0] === 30 && m.getInventoryCapacity().capacity === 30);
  m.update(-5); m.update(NaN);
  check('음수/NaN dt → 무시(상태 유지)', m.isSummoned() === true);
  m.setInventory(null);
  check('setInventory(null) → 안전', m.getInventoryCapacity(10).capacity === 22);
}

/* ═══════════════════════════════════════════════════════════════════════════
   E. 소스 위생 · 미배선(금지 파일 무수정) · 100% 한글
   ═══════════════════════════════════════════════════════════════════════════ */
section('E. 소스 위생 · 미배선 확인');
// 주석(설명문)은 제외하고 실제 코드만 검사한다.
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const ALL_SRC = [['landscape_fullscreen.js', stripComments(LS_SRC)], ['rank_ceremony.js', stripComments(RC_SRC)], ['mount_system.js', stripComments(MS_SRC)]];
for (const [name, src] of ALL_SRC) {
  check(name + ' — 정적 import 0 (독립 모듈)', !/^\s*import\s/m.test(src) && !/\brequire\(/.test(src));
  check(name + ' — Math.random 0 (결정적)', !/Math\.random/.test(src));
  check(name + ' — THREE 0 · localStorage 0 · document.write 0', !/\bTHREE\b/.test(src) && !/localStorage/.test(src) && !/document\.write/.test(src));
}
check('landscape_fullscreen.js — DOM 0(헤드리스 안전) · 외부 URL 0', !/\bwindow\.location\b/.test(stripComments(LS_SRC)) && !/https?:\/\//.test(stripComments(LS_SRC)));
check('rank_ceremony.js — 외부 URL 은 Noto Serif KR 폰트 1개뿐', (stripComments(RC_SRC).match(/https?:\/\//g) || []).length === 1 && /fonts\.googleapis\.com\/css2\?family=Noto\+Serif\+KR/.test(stripComments(RC_SRC)));
check('mount_system.js — DOM 0 · 외부 URL 0 (순수 로직)', !/https?:\/\//.test(stripComments(MS_SRC)) && !/\bdocument\b/.test(stripComments(MS_SRC)) && !/\bwindow\b/.test(stripComments(MS_SRC)));
check('문자열 100% 한글 UI — 서임 문구·팁·오류 사유는 영문 코드, 표시 문구는 한글', /서 임/.test(RC_SRC) && /홈 화면에 추가/.test(LS_SRC) && /낡은 군마/.test(MS_SRC) && /중갑 흑마/.test(MS_SRC));
check('미배선 — act1.html 에 아직 import 0 (다음 PR 통합 배선 예정)', !/landscape_fullscreen|rank_ceremony|mount_system/.test(ACT1_HTML));
const PREVIEW_HTML = exists('modules-pack-preview.html') ? read('modules-pack-preview.html') : '';
check('미리보기 modules-pack-preview.html — 3종 모듈 import · 한글 버튼 6종 · 100% 한글', !!PREVIEW_HTML
  && PREVIEW_HTML.includes("./src/act1/rank_ceremony.js") && PREVIEW_HTML.includes("./src/act1/landscape_fullscreen.js") && PREVIEW_HTML.includes("./src/act1/mount_system.js")
  && PREVIEW_HTML.includes('남작 서임') && PREVIEW_HTML.includes('군마 5종 기능 점검') && PREVIEW_HTML.includes('iOS 홈 화면 추가 안내'));
check('금지 파일 무수정 확인용 — act1.html 에 신규 모듈 흔적 0 · manifest.json 만 수정', ACT1_HTML.length > 0 && !/rk-ceremony|lsfs-tip|mount_system/.test(ACT1_HTML));

/* ═══════════════════════════════════════════════════════════════════════════
   결과 요약
   ═══════════════════════════════════════════════════════════════════════════ */
console.log('\n════════════════════════════════════════════');
console.log('PASS ' + pass + ' / FAIL ' + fail + ' (total ' + (pass + fail) + ')');
console.log('════════════════════════════════════════════');
if (fail > 0) {
  console.log('\n실패 목록:');
  for (const f of failures) console.log(' - ' + f);
  process.exit(1);
}
