#!/usr/bin/env node
// test_trailer_v93_modal_guard.mjs — DOT 독립 검토(#8034803460) 보완 회귀 테스트.
//
// 실제 src/charselect.js 와 src/trailer_v93.js 를 index.html 마크업의 jsdom 픽스처에 결합해 실행한다.
//   1) 반례 1 — 트레일러가 열려 있을 때: 배경(#charSelect·#app …) inert + aria-hidden, 포커스 모달 이동,
//      Tab/Shift+Tab 트랩, 배경 클릭/입력/엔터(모험 시작·직업·성별·이름·이어하기·새 캐릭터) 차단,
//      닫힘 후 이전 inert/aria-hidden 상태와 포커스 복원.
//   2) 반례 2 — 첫 진입 setTimeout(showTrailer, 420): TITLE 을 벗어나면 즉시 취소, 콜백 직전 phase/seen/token
//      재검증으로 GAME 진입 후 재오픈 차단, 열려 있던 트레일러도 TITLE 이탈 시 정리.
//   3) 저모션(prefers-reduced-motion) — 소리 버튼 disabled + aria-label/title 무음 안내.
//   4) 더미 <video> 레거시 ended/error/loadeddata/timeupdate 바인딩 제거 + 릴리스 기준(main.js?v=93, 옛 MP4 참조 0).
//
// 실행:  node qa/test_trailer_v93_modal_guard.mjs
//        (jsdom 은 node_modules 또는 /workspace/tools/jsd/node_modules 에서 찾는다)
//        jsdom 31 은 Node 22+ 를 전제하므로, Node 20.18 처럼 require(esm)·Iterator helpers 가 없으면
//        이 스크립트가 --experimental-require-module 플래그로 스스로를 다시 실행하고 최소 polyfill 을 채운다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

if (!process.execArgv.includes('--experimental-require-module') && !process.env.TRAILER_V93_TEST_REEXEC) {
  // medieval-guild 에는 package.json 이 없어 .js 가 CJS 로 판정된다 — 실제 src/*.js 를 ESM 으로 그대로 import 하려면 default-type=module
  const r = spawnSync(process.execPath, ['--experimental-require-module', '--experimental-default-type=module', '--no-warnings', fileURLToPath(import.meta.url), ...process.argv.slice(2)], {
    stdio: 'inherit', env: { ...process.env, TRAILER_V93_TEST_REEXEC: '1' },
  });
  process.exit(r.status === null ? 1 : r.status);
}

const require = createRequire(import.meta.url);
const Module = require('node:module');

/* jsdom 31 이 요구하는 Node 22+ 런타임 조각 — Node 20.18 에서도 돌도록 최소 stub/polyfill */
(function installNode20Compat() {
  const U = {
    Dispatcher: class Dispatcher { constructor() {} },
    DecoratorHandler: class DecoratorHandler { constructor() {} },
    WebSocket: class WebSocket { constructor() {} },
    getGlobalDispatcher: () => null, setGlobalDispatcher: () => {},
    fetch: () => Promise.reject(new Error('no fetch')), Headers: class Headers {}, FormData: class FormData {}, Request: class Request {}, Response: class Response {},
  };
  const origLoad = Module._load;
  Module._load = function (request) { if (request === 'undici') return U; return origLoad.apply(this, arguments); };
  if (typeof globalThis.Iterator === 'function' && typeof globalThis.Iterator.prototype.map === 'function') return;
  class ItPoly { [Symbol.iterator]() { return this; } next() { return { done: true, value: undefined }; } }
  const P = ItPoly.prototype;
  const wrap = (g) => { const it = Object.create(P); it.next = g.next.bind(g); it.return = g.return.bind(g); it.throw = g.throw.bind(g); return it; };
  const gen = (fn) => wrap((function* () { yield* fn(); })());
  P.map = function (fn) { const s = this; let i = 0; return gen(function* () { for (let r = s.next(); !r.done; r = s.next()) yield fn(r.value, i++); }); };
  P.filter = function (fn) { const s = this; let i = 0; return gen(function* () { for (let r = s.next(); !r.done; r = s.next()) { if (fn(r.value, i++)) yield r.value; } }); };
  P.take = function (n) { const s = this; let k = Math.max(0, Number(n) || 0); return gen(function* () { for (let r = s.next(); !r.done && k > 0; r = s.next()) { k--; yield r.value; } }); };
  P.drop = function (n) { const s = this; let k = Math.max(0, Number(n) || 0); return gen(function* () { for (let r = s.next(); !r.done; r = s.next()) { if (k > 0) { k--; continue; } yield r.value; } }); };
  P.flatMap = function (fn) { const s = this; let i = 0; return gen(function* () { for (let r = s.next(); !r.done; r = s.next()) { const v = fn(r.value, i++); for (const x of v) yield x; } }); };
  P.toArray = function () { const s = this, out = []; for (let r = s.next(); !r.done; r = s.next()) out.push(r.value); return out; };
  P.forEach = function (fn) { const s = this; let i = 0; for (let r = s.next(); !r.done; r = s.next()) fn(r.value, i++); };
  P.some = function (fn) { const s = this; let i = 0; for (let r = s.next(); !r.done; r = s.next()) { if (fn(r.value, i++)) return true; } return false; };
  P.every = function (fn) { const s = this; let i = 0; for (let r = s.next(); !r.done; r = s.next()) { if (!fn(r.value, i++)) return false; } return true; };
  P.find = function (fn) { const s = this; let i = 0; for (let r = s.next(); !r.done; r = s.next()) { if (fn(r.value, i++)) return r.value; } return undefined; };
  P.reduce = function (fn, ...init) { const s = this; let acc, k = 0, r = s.next(); if (init.length) acc = init[0]; else { if (r.done) throw new TypeError('Reduce of empty iterator with no initial value'); acc = r.value; r = s.next(); } for (; !r.done; r = s.next()) acc = fn(acc, r.value, k++); return acc; };
  ItPoly.from = function (src) { const s = (src && typeof src[Symbol.iterator] === 'function') ? src[Symbol.iterator]() : src; return wrap((function* () { for (let r = s.next(); !r.done; r = s.next()) yield r.value; })()); };
  globalThis.Iterator = ItPoly;
})();

function loadJsdom() {
  for (const p of ['jsdom', '/workspace/tools/jsd/node_modules/jsdom']) {
    try { return require(p); } catch (e) { /* next */ }
  }
  throw new Error('jsdom 을 찾을 수 없습니다 — npm i jsdom 또는 /workspace/tools/jsd/node_modules 필요');
}
const { JSDOM } = loadJsdom();

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GUILD = path.resolve(HERE, '..');
const INDEX_HTML = fs.readFileSync(path.join(GUILD, 'index.html'), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, maxMs = 1500, step = 20) => {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) { try { if (fn()) return true; } catch (e) { /* retry */ } await sleep(step); }
  try { return !!fn(); } catch (e) { return false; }
};

const checks = [];
function check(name, cond, detail) {
  const ok = !!cond;
  checks.push({ name, ok, detail });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + ((!ok && detail !== undefined) ? ' :: ' + JSON.stringify(detail).slice(0, 360) : ''));
}

/* jsdom 미구현 2D 캔버스 — trailer_v93 렌더가 에러 없이 돌도록 no-op 컨텍스트 */
function makeCtx() {
  const grad = { addColorStop() {} };
  const base = {
    setTransform() {}, clearRect() {}, fillRect() {}, save() {}, restore() {}, beginPath() {}, arc() {}, fill() {},
    drawImage() {}, fillText() {}, strokeRect() {}, moveTo() {}, lineTo() {}, closePath() {}, stroke() {}, translate() {}, rotate() {}, scale() {},
    createRadialGradient: () => grad, createLinearGradient: () => grad,
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
  };
  return new Proxy(base, {
    get(t, k) { return k in t ? t[k] : () => {}; },
    set(t, k, v) { t[k] = v; return true; },
  });
}

function makeStore() {
  const listeners = [];
  const log = [];
  const state = { phase: 'TITLE', rpg: { heroClass: 'warrior', heroGender: 'M', heroName: '아셀' }, flags: { savedExists: false } };
  const notify = () => { for (const fn of listeners.slice()) { try { fn(); } catch (e) { log.push('ERR:' + e.message); } } };
  const deps = {
    getState: () => state,
    subscribe: (fn) => { listeners.push(fn); },
    dispatch: (a) => {
      log.push(a.type);
      if (a.type === 'SET_HERO_CLASS') state.rpg.heroClass = a.value;
      else if (a.type === 'SET_HERO_GENDER') state.rpg.heroGender = a.value;
      else if (a.type === 'SET_HERO_NAME') state.rpg.heroName = a.value;
      else if (a.type === 'START_GAME' || a.type === 'ENTER_DUNGEON' || a.type === 'CONTINUE') state.phase = 'DUNGEON';
      else if (a.type === 'RESTART') state.flags.savedExists = false;
      notify();
      return true;
    },
    play: () => {},
  };
  return { state, deps, log, notify };
}

let caseSeq = 0;
async function setup(opts = {}) {
  const id = ++caseSeq;
  const dom = new JSDOM(INDEX_HTML, { url: 'http://127.0.0.1/medieval-guild/', pretendToBeVisual: true });
  const win = dom.window;
  const doc = win.document;
  // jsdom 미구현 캔버스/미디어 스텁
  win.HTMLCanvasElement.prototype.getContext = () => makeCtx();
  win.HTMLMediaElement.prototype.play = () => Promise.resolve();
  win.HTMLMediaElement.prototype.pause = () => {};
  // matchMedia — 저모션 제어
  win.matchMedia = (q) => ({
    matches: !!opts.reduced && String(q).includes('prefers-reduced-motion'), media: String(q),
    addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, onchange: null,
  });
  if (opts.seen) { try { win.localStorage.setItem('ds:trailerSeen:v1', '1'); } catch (e) { /* noop */ } }

  const g = globalThis;
  let alive = true;
  const timers = new Set();
  g.window = win;
  g.document = doc;
  g.localStorage = win.localStorage;
  g.CustomEvent = win.CustomEvent;
  g.Event = win.Event;
  g.KeyboardEvent = win.KeyboardEvent;
  g.MouseEvent = win.MouseEvent;
  g.Image = win.Image;
  g.MutationObserver = win.MutationObserver;
  g.HTMLElement = win.HTMLElement;
  g.Node = win.Node;
  g.getComputedStyle = win.getComputedStyle.bind(win);
  g.matchMedia = win.matchMedia;
  g.devicePixelRatio = 1;
  g.requestAnimationFrame = (cb) => {
    const h = setTimeout(() => { timers.delete(h); if (!alive) return; cb(performance.now()); }, 16);
    timers.add(h);
    return h;
  };
  g.cancelAnimationFrame = (h) => { timers.delete(h); clearTimeout(h); };

  const store = makeStore();
  const modBase = pathToFileURL(path.join(GUILD, 'src')).href;
  const csMod = await import(`${modBase}/charselect.js?case=${id}`);
  const trMod = await import(`${modBase}/trailer_v93.js?case=${id}`);
  const csApi = csMod.initCharSelect(store.deps);
  const api = trMod.initTrailerV93();

  const $ = (sel) => doc.querySelector(sel);
  const byId = (x) => doc.getElementById(x);
  const cleanup = async () => {
    alive = false;
    for (const h of timers) clearTimeout(h);
    timers.clear();
    try { win.close(); } catch (e) { /* noop */ }
  };
  return { dom, win, doc, store, api, cs: csMod, csApi, tr: trMod, $, byId, cleanup };
}

const activeId = (doc) => (doc.activeElement && (doc.activeElement.id || doc.activeElement.tagName)) || '';
const inModal = (doc, el) => !!(el && doc.getElementById('trailerModal').contains(el));

async function main() {
  /* ══════════════════════════════════════════════════════════════════════
   * 1) 정상 모션 — 첫 진입 자동 열림 + 모달 계약(반례 1)
   * ══════════════════════════════════════════════════════════════════════ */
  {
    const s = await setup({ seen: false, reduced: false });
    const { win, doc, store, api, byId } = s;
    const csRoot = byId('charSelect');
    const modal = byId('trailerModal');
    const skip = byId('trailerSkip');
    const sound = byId('trailerSound');
    const csStart = byId('csStart');

    check('1-0 오토 타이머 대기 중(420ms 전): 트레일러 닫힘 · 배경 inert 아님',
      modal.hidden === true && api.state().open === false && !csRoot.hasAttribute('inert') && csRoot.getAttribute('aria-hidden') === null,
      { hidden: modal.hidden, inert: csRoot.inert, aria: csRoot.getAttribute('aria-hidden') });

    await until(() => !modal.hidden, 1500);
    await sleep(30);
    const stOpen = api.state();
    check('1-1 첫 진입 자동 열림: modal 표시 · open=true · TITLE', !modal.hidden && stOpen.open === true && store.state.phase === 'TITLE', stOpen);

    // 반례 1 — 배경 inert + aria-hidden
    check('1-2 배경 #charSelect inert=true + inert 속성 + aria-hidden="true"',
      csRoot.inert === true && csRoot.hasAttribute('inert') && csRoot.getAttribute('aria-hidden') === 'true',
      { inert: csRoot.inert, attr: csRoot.getAttribute('inert'), aria: csRoot.getAttribute('aria-hidden') });
    check('1-3 다른 배경(#app·#dungeon)도 inert + aria-hidden, 모달 자신은 아님',
      byId('app').inert === true && byId('app').getAttribute('aria-hidden') === 'true' && byId('dungeon').inert === true
      && !modal.hasAttribute('inert') && !modal.hasAttribute('aria-hidden'),
      { appInert: byId('app').inert, appAria: byId('app').getAttribute('aria-hidden'), dInert: byId('dungeon').inert });

    // 열기 시 포커스 모달 내부로
    check('1-4 열기 시 포커스가 모달 내부(#trailerSkip)로 이동', inModal(doc, doc.activeElement) && doc.activeElement === skip, activeId(doc));
    check('1-5 일반 모드 소리 버튼은 활성(disabled 아님)', sound.disabled === false && !sound.hasAttribute('aria-disabled'), { d: sound.disabled });

    // 반례 1 — 배경 액션(클릭/입력/터치) 차단
    // (Enter/Space 키다운은 트레일러 자체의 '건너뛰기' 단축키 설계 — 모달이 열려 있으면 focus 가 모달 안이라 배경 입력이 아니다)
    store.log.length = 0;
    csStart.click();
    doc.querySelector('.cs-class[data-class="mage"]').click();
    doc.querySelector('.cs-gbtn[data-gender="F"]').click();
    byId('csContinue').click();
    byId('csNew').click();
    const inp = byId('csNameInput');
    inp.value = '린';
    inp.dispatchEvent(new win.Event('input', { bubbles: true }));
    // touchend 경로(터치)도 막힌다
    csStart.dispatchEvent(new win.Event('touchend', { bubbles: true, cancelable: true }));
    await sleep(20);
    check('1-6 반례1: 열림 중 배경 클릭/입력/터치 → dispatch 0 · phase=TITLE 유지 · 모달 열림 유지',
      store.log.length === 0 && store.state.phase === 'TITLE' && store.state.rpg.heroClass === 'warrior' && store.state.rpg.heroGender === 'M'
      && modal.hidden === false && api.state().open === true,
      { log: store.log.slice(), phase: store.state.phase, hero: store.state.rpg });
    // Enter 키다운으로 배경의 '모험 시작'을 우회할 수 없는지: 모달 열림 중 Enter 는 트레일러를 건너뛰(기존 설계)므로
    // 배경 START_GAME 은 절대 실행되지 않는다.
    inp.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await sleep(20);
    check('1-6b 모달 열림 중 배경 입력에서 Enter → 배경 START_GAME 은 실행되지 않음(트레일러만 닫힘) · phase=TITLE 유지',
      store.state.phase === 'TITLE' && !store.log.some((x) => x === 'START_GAME' || x === 'ENTER_DUNGEON'), { log: store.log.slice(), phase: store.state.phase });
    // 다시 열어 나머지 모달 계약 검증을 이어간다 (다시보기 버튼 = TITLE 이라 정상)
    byId('csTrailerBtn').click();
    const syncOpen = { hidden: modal.hidden, inert: csRoot.inert, aria: csRoot.getAttribute('aria-hidden'), focusIn: inModal(doc, doc.activeElement) };
    check('1-6c 열림은 같은 틱에 동기 적용: 다시보기 클릭 직후(대기 없이) 이미 inert + aria-hidden + 포커스 모달 내부',
      syncOpen.hidden === false && syncOpen.inert === true && syncOpen.aria === 'true' && syncOpen.focusIn, syncOpen);
    await until(() => !modal.hidden, 800);
    await sleep(40);

    // Tab / Shift+Tab 트랩 (모달 내부 포커스 가능 요소 = [trailerSound, trailerSkip])
    const tabEv = (shift) => {
      const ev = new win.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true, shiftKey: !!shift });
      (doc.activeElement || doc.body).dispatchEvent(ev);
      return ev.defaultPrevented;
    };
    // 현재 포커스 skip(마지막) → Tab → 첫 번째(sound)로 순환
    const p1 = tabEv(false);
    const afterTab = doc.activeElement;
    // sound(첫 번째) → Shift+Tab → 마지막(skip)으로 순환
    const p2 = tabEv(true);
    const afterShiftTab = doc.activeElement;
    check('1-7 Tab 트랩: 마지막(skip)→Tab→첫(sound), 첫(sound)→Shift+Tab→마지막(skip) 순환',
      p1 && afterTab === sound && p2 && afterShiftTab === skip && inModal(doc, afterTab) && inModal(doc, afterShiftTab),
      { p1, afterTab: activeId(doc), afterTabId: afterTab && afterTab.id, p2, afterShiftTab: afterShiftTab && afterShiftTab.id });

    // 포커스가 모달 밖으로 나가려 하면 안으로 되돌림
    csStart.focus();
    await sleep(20);
    check('1-8 배경 요소로 포커스 시도 → 모달 내부로 되돌림(focusin 가드)', inModal(doc, doc.activeElement), activeId(doc));

    // 반례 2 보강 — 더미 <video> 레거시 ended/error/timeupdate/loadeddata 바인딩 제거
    const video = byId('trailerVideo');
    for (const evName of ['ended', 'error', 'timeupdate', 'loadeddata']) video.dispatchEvent(new win.Event(evName));
    await sleep(20);
    check('1-9 더미 video ended/error/timeupdate/loadeddata → 모달 유지(레거시 바인딩 제거) · video src 없음',
      modal.hidden === false && api.state().open === true && video.getAttribute('src') === null, { open: api.state().open, src: video.getAttribute('src') });

    // 닫힘(Skip) → 배경 상태 복원 + 포커스 복원
    skip.click();
    await sleep(40);
    const stClosed = api.state();
    check('1-10 Skip 닫힘: modal hidden · open=false · seen=1 · 배경 inert/aria-hidden 복원(원래 없던 상태)',
      modal.hidden === true && stClosed.open === false && win.localStorage.getItem('ds:trailerSeen:v1') === '1'
      && csRoot.inert === false && !csRoot.hasAttribute('inert') && csRoot.getAttribute('aria-hidden') === null
      && byId('app').inert === false && byId('app').getAttribute('aria-hidden') === null,
      { open: stClosed.open, inert: csRoot.inert, attr: csRoot.getAttribute('inert'), aria: csRoot.getAttribute('aria-hidden'), appAria: byId('app').getAttribute('aria-hidden') });
    check('1-11 닫힘 후 포커스 복원(첫 화면 조작 요소로 · 모달 밖)', !inModal(doc, doc.activeElement) && !!doc.activeElement && doc.activeElement !== doc.body && !!csRoot.contains(doc.activeElement),
      activeId(doc));

    // 다시보기(#csTrailerBtn) — 열기 전 포커스가 버튼이면 닫힘에서 그 버튼으로 복원
    await sleep(420); // bindTap 350ms 터치 디바운스 간격
    const rewatch = byId('csTrailerBtn');
    rewatch.focus();
    rewatch.click();
    await until(() => !modal.hidden, 800);
    await sleep(40);
    check('1-12 다시보기: 재열림 · 배경 inert 재적용 · 포커스 모달 내부 · 이전 포커스 기억',
      !modal.hidden && api.state().open === true && csRoot.inert === true && csRoot.getAttribute('aria-hidden') === 'true' && inModal(doc, doc.activeElement),
      { open: api.state().open, inert: csRoot.inert, active: activeId(doc) });
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await sleep(40);
    check('1-13 Escape 닫힘 → 이전 포커스(#csTrailerBtn)로 복원 · 배경 복원',
      modal.hidden === true && api.state().open === false && doc.activeElement === rewatch && csRoot.inert === false && csRoot.getAttribute('aria-hidden') === null,
      { hidden: modal.hidden, active: activeId(doc), inert: csRoot.inert });

    // 이전 상태 보존 — 열기 전 이미 attr 이 있던 경우 정확히 그대로 복원
    csRoot.setAttribute('aria-hidden', 'false');
    csRoot.setAttribute('inert', '');
    byId('app').setAttribute('aria-hidden', 'false');
    api.open();
    await sleep(40);
    const during = { aria: csRoot.getAttribute('aria-hidden'), inert: csRoot.hasAttribute('inert'), appAria: byId('app').getAttribute('aria-hidden') };
    api.close();
    await sleep(40);
    check('1-14 이전 상태 보존/복원: 열림 중 aria-hidden="true" 로 덮고, 닫힘에서 원래 aria-hidden="false"·inert 유지 복원',
      during.aria === 'true' && during.inert === true && during.appAria === 'true'
      && csRoot.getAttribute('aria-hidden') === 'false' && csRoot.hasAttribute('inert') && byId('app').getAttribute('aria-hidden') === 'false',
      { during, after: { aria: csRoot.getAttribute('aria-hidden'), inertAttr: csRoot.hasAttribute('inert'), appAria: byId('app').getAttribute('aria-hidden') } });

    await s.cleanup();
  }

  /* ══════════════════════════════════════════════════════════════════════
   * 2) 반례 2 — setTimeout(showTrailer, 420) 취소 & phase 재검증
   * ══════════════════════════════════════════════════════════════════════ */
  {
    // 2a: TITLE 이탈(sync 경유) → 대기 타이머 즉시 취소
    const s = await setup({ seen: false, reduced: false });
    await sleep(80);
    s.store.state.phase = 'GAME';
    s.store.notify(); // sync() → cancelAutoTrailer
    await sleep(520);
    const st = s.api.state();
    check('2-1 TITLE 이탈(sync 경유) → 대기 중 420ms 타이머 즉시 취소 · 재오픈 없음',
      s.byId('trailerModal').hidden === true && st.open === false && s.byId('charSelect').hidden === true, st);
    await s.cleanup();
  }
  {
    // 2b: sync 없이 phase 만 GAME 으로 바뀐 뒤 콜백 실행 → 콜백 직전 재검증으로 차단 (DOT 반례 그대로)
    const s = await setup({ seen: false, reduced: false });
    await sleep(80);
    s.store.state.phase = 'GAME'; // notify 없음 — 타이머는 살아 있다
    await sleep(520);             // 420ms 콜백이 실제로 실행되는 시점 경과
    const st = s.api.state();
    check('2-2 GAME 진입 후 420ms 콜백 실행 → phase 재검증으로 트레일러 재오픈 차단',
      s.byId('trailerModal').hidden === true && st.open === false, { hidden: s.byId('trailerModal').hidden, open: st.open, phase: s.store.state.phase });
    await s.cleanup();
  }
  {
    // 2c: 420ms 안에 모험 시작 → START_GAME/ENTER_DUNGEON → sync 가 타이머 취소
    const s = await setup({ seen: false, reduced: false });
    await sleep(60);
    s.byId('csStart').click(); // 모달 닫힘·TITLE 이므로 정상 동작해야 한다
    const afterStart = s.store.state.phase;
    await sleep(560);
    const st = s.api.state();
    check('2-3 420ms 내 모험 시작: 정상 진입(DUNGEON) 후 대기 타이머 취소 → 트레일러가 게임 위로 뜨지 않음',
      afterStart === 'DUNGEON' && s.byId('trailerModal').hidden === true && st.open === false, { afterStart, open: st.open, log: s.store.log.slice() });
    await s.cleanup();
  }
  {
    // 2d: 420ms 전에 열고 닫음(seen=1) → 콜백 실행 시 재오픈 금지
    const s = await setup({ seen: false, reduced: false });
    await sleep(100);
    s.api.open();
    await sleep(30);
    s.api.close();
    await sleep(520);
    const st = s.api.state();
    check('2-4 대기 중 먼저 열고 닫음(seen=1) → 420ms 콜백은 재오픈하지 않음',
      s.byId('trailerModal').hidden === true && st.open === false && s.win.localStorage.getItem('ds:trailerSeen:v1') === '1', st);
    await s.cleanup();
  }
  {
    // 2e: 열려 있던 트레일러 — TITLE 이탈 시 모달/RAF/배경 계약 정리
    const s = await setup({ seen: true, reduced: false });
    s.api.open();
    await until(() => s.api.state().open, 500);
    await sleep(40);
    const openT = s.api.state().t;
    await sleep(60);
    const movedT = s.api.state().t;
    s.store.state.phase = 'DUNGEON';
    s.store.notify();
    await sleep(60);
    const st = s.api.state();
    await sleep(80);
    const t2 = s.api.state().t;
    check('2-5 TITLE 이탈 시 열려 있던 트레일러 정리: hidden · open=false · 배경 복원 · RAF 정지(loopActive=false)',
      s.byId('trailerModal').hidden === true && st.open === false && st.backgroundInert === false && st.loopActive === false
      && s.api.state().loopActive === false
      && s.byId('charSelect').inert === false && s.byId('charSelect').getAttribute('aria-hidden') === null
      && movedT > openT && s.api.state().events.length === 1,
      { st, openT, movedT, t2 });
    await s.cleanup();
  }

  /* ══════════════════════════════════════════════════════════════════════
   * 3) 저모션(prefers-reduced-motion) — 소리 버튼 disabled + 무음 안내
   * ══════════════════════════════════════════════════════════════════════ */
  {
    const s = await setup({ seen: false, reduced: true });
    await until(() => !s.byId('trailerModal').hidden, 1500);
    await sleep(40);
    const st = s.api.state();
    const sound = s.byId('trailerSound');
    check('3-0 저모션 자동 재생: reduced=true · 총 6초 정적 모드', st.open === true && st.reduced === true && st.total === 6000, st);
    check('3-1 저모션 소리 버튼: disabled=true · aria-disabled · aria-label/title 로 무음 안내 · aria-pressed=false',
      sound.disabled === true && sound.getAttribute('aria-disabled') === 'true' && sound.getAttribute('aria-pressed') === 'false'
      && /저모션/.test(sound.getAttribute('aria-label') || '') && /모션 최소화|소리/.test(sound.getAttribute('title') || ''),
      { disabled: sound.disabled, aria: sound.getAttribute('aria-label'), title: sound.getAttribute('title') });
    sound.dispatchEvent(new s.win.MouseEvent('click', { bubbles: true, cancelable: true }));
    await sleep(20);
    check('3-2 저모션에서 소리 버튼 눌러도 아무 일 없음: 모달 유지 · muted 변화 없음 · 라벨 유지',
      s.byId('trailerModal').hidden === false && s.api.state().open === true && s.api.state().soundMuted === false && sound.disabled === true,
      { open: s.api.state().open, muted: s.api.state().soundMuted });
    // 저모션에서도 포커스 트랩 대상은 skip 하나 — Tab 이 모달 밖으로 빠지지 않는다
    s.doc.dispatchEvent(new s.win.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    check('3-3 저모션 Tab 트랩: 비활성 소리 버튼 제외 · 포커스가 모달 밖으로 나가지 않음', inModal(s.doc, s.doc.activeElement), activeId(s.doc));
    // Skip 닫힘 + 복원
    s.byId('trailerSkip').click();
    await sleep(40);
    check('3-4 저모션 Skip 닫힘 · 배경 복원', s.byId('trailerModal').hidden === true && s.byId('charSelect').inert === false && s.byId('charSelect').getAttribute('aria-hidden') === null,
      { hidden: s.byId('trailerModal').hidden, inert: s.byId('charSelect').inert });
    const css = fs.readFileSync(path.join(GUILD, 'styles', 'trailer_v93.css'), 'utf8');
    check('3-5 CSS: .tr-btn:disabled 비활성 스타일 존재', /\.tr-btn:disabled\{/.test(css));
    await s.cleanup();
  }

  /* ══════════════════════════════════════════════════════════════════════
   * 4) 정적 계약 — 레거시 바인딩 제거 · 동일 릴리스 기준(?v=93) · 옛 MP4 참조 0
   * ══════════════════════════════════════════════════════════════════════ */
  {
    const charselect = fs.readFileSync(path.join(GUILD, 'src', 'charselect.js'), 'utf8');
    const charselectCode = charselect.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const mainjs = fs.readFileSync(path.join(GUILD, 'src', 'main.js'), 'utf8');
    const trailer = fs.readFileSync(path.join(GUILD, 'src', 'trailer_v93.js'), 'utf8');
    check('4-1 charselect.js: 더미 video 레거시 바인딩(ended/error/timeupdate/loadeddata) 제거',
      !/els\.video\.addEventListener|video\.addEventListener/.test(charselectCode) && !/loadeddata|timeupdate/.test(charselectCode),
      { hits: (charselectCode.match(/els\.video\.addEventListener|timeupdate|loadeddata/g) || []) });
    check('4-2 릴리스 기준 동일: index.html main.js?v=93 · main.js 가 charselect/trailer_v93 를 ?v=93 으로 로드',
      /src="\.\/src\/main\.js\?v=93"/.test(INDEX_HTML) && /from '\.\/charselect\.js\?v=93'/.test(mainjs) && /from '\.\/trailer_v93\.js\?v=93'/.test(mainjs),
      { idx: /main\.js\?v=\d+/.exec(INDEX_HTML) && /main\.js\?v=\d+/.exec(INDEX_HTML)[0], imp: mainjs.match(/from '\.\/(charselect|trailer_v93)\.js[^']*'/g) });
    check('4-3 옛 MP4 참조 0: index.html · main.js · charselect.js · trailer_v93.js 에 dark-salt-trailer-complete 없음',
      !/dark-salt-trailer-complete/.test(INDEX_HTML) && !/dark-salt-trailer-complete/.test(mainjs) && !/dark-salt-trailer-complete/.test(charselect) && !/dark-salt-trailer-complete/.test(trailer));
    check('4-4 trailer_v93.js 모달 계약 구현: lockBackground/unlockBackground · trapTabKey · focusin 가드 · aria-hidden',
      /function lockBackground/.test(trailer) && /function unlockBackground/.test(trailer) && /function trapTabKey/.test(trailer)
      && /addEventListener\('focusin'/.test(trailer) && /aria-hidden/.test(trailer) && /el\.inert = true/.test(trailer));
    check('4-5 charselect.js 배경 가드: backgroundBlocked 가 bindTap·bindDelegatedTap·입력·continueGame 에 적용',
      /function backgroundBlocked/.test(charselect) && (charselect.match(/backgroundBlocked\(/g) || []).length >= 7,
      { count: (charselect.match(/backgroundBlocked\(/g) || []).length });
    check('4-6 trailer_v93.js: 자동 열기 전 phase/seen/token 재검증 · TITLE 이탈 시 타이머 취소가 charselect 에 존재',
      /autoTrailerToken/.test(charselect) && /autoTrailerTimer/.test(charselect) && /st\.phase !== 'TITLE'\) return/.test(charselect) && /cancelAutoTrailer\(\)/.test(charselect));
  }

  const passed = checks.filter((c) => c.ok).length;
  const failed = checks.filter((c) => !c.ok);
  console.log(`\n==== trailer v93 modal guard: ${passed}/${checks.length} PASS ====`);
  if (failed.length) {
    console.log('FAILED:');
    for (const f of failed) console.log(' - ' + f.name + ' :: ' + JSON.stringify(f.detail).slice(0, 500));
    process.exitCode = 1;
  }
}

main().catch((e) => { console.error('FATAL', e); process.exitCode = 1; });
