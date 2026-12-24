// test_device_qa_hook_v1.mjs — 《다크 솔트》 실기기 검증(Device QA) 옵트인 훅 v1.2 QA
// 실행: node --experimental-detect-module medieval-guild/qa/test_device_qa_hook_v1.mjs
//
//  · ?devqa=1 OFF → zero-hook(전역·리스너·rAF·배지 아무 것도 만들지 않음) · main.js 옵트인 게이트 정적 확인
//  · ON → 게임 render 진입점(beginRender/endRender) 브리지 · rAF 프레임 간격(#609) · 정책 게이트(#611/#608) 분류 · JSON/복사/다운로드 · 배지 토글
//  · DOT 최종 P0 — exact one-shot ticket guard(WeakMap: epoch·contextGeneration·pending 정확 일치·consumed) · drawAttempted === drawSucceeded + drawFailed + interrupted 불변식
//  · DOT 2차 RECHECK HOLD 3건(P0) 회귀:
//    (A) 950회 idle rAF + beginRender 1회(또는 성공 endRender 1회만) → incomplete · 평가 표본은 성공한 endRender(ticket,{success:true}) 간격만 · draw throw는 invalid 기록
//    (B) lost→restored→beginRender(끝 없음/draw throw)로는 recovered/completed++ 금지 · 실제 성공 endRender에서만 recovered
//    (C) 같은 DOM id라도 새 캔버스 객체/새 GL이면 고유 토큰(canvasSeq+glSeq) · old!==new · orphanRestores>=1 · targetSwitches>=1 · 구 incident 미완료 · 옛 listener 정리 · build는 host-reported 참고값
//  · DOT 1차 HOLD 5건 회귀:
//    (1) 캔버스 0/렌더 0 → reported-pass 금지(incomplete · reason:'no-active-render') · renderer unavailable 금지 · identity 동적 재확인(새 세그먼트)
//    (2) 서로 다른 캔버스 lost/restored 교차 매칭 금지(캔버스/컨텍스트별 incident) · event-restored ≠ render-resumed
//    (3) GPU owner 쿼리 수명주기(stop/destroy/reset/visibility/context switch → end→delete 1회, created===ended===deleted) ·
//        rAF 틱 사이 쿼리 금지 · 외부 active query 소유권 침범 금지 · 캔버스 getContext() 신규 생성 금지
//    (4) getSnapshot() 정상 실행 중 running:true
//    (5) windowFps/windowSamples vs sessionDurationMs/sessionSamples/droppedFromRing 분리 · 이전 gap/disjoint/recovery timeout 최종 판정 보존
//  · GPU: EXT_disjoint_timer_query_webgl2 지원/미지원(정직한 false) · #612 정렬 · GPU_DISJOINT_EXT 무효화·pending 리셋·gap
//  · #613 누적 메모리 추세(지원/미지원, 상승 감지, no-suspect ≠ leak-free)
//  · throw 격리(깨진 DOM/GL/memory/clipboard도 게임으로 던지지 않음) · 신뢰 manifest 동결(URL limit 주입 불가)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  isDevQaRequested, installDeviceQaHook, createDeviceQaHook,
  DEVQA_TRUSTED_POLICY, DEVQA_TIMING, DEVQA_MODULES, DEVQA_HOOK_ID, DEVQA_HOOK_VERSION, DEVQA_REPORT_SCHEMA,
  DEVQA_GAME_SCENARIOS,
} from '../src/dungeon/device_qa_hook_v1.js';

let checks = 0;
const eq = (a, b, msg) => { assert.equal(a, b, msg); checks++; };
const ok = (v, msg) => { assert.ok(v, msg); checks++; };
const near = (a, b, eps, msg) => { assert.ok(typeof a === 'number' && Math.abs(a - b) <= eps, (msg || '') + ' expected ~' + b + ' got ' + a); checks++; };

const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const FRAME = 1000 / 60;

function makeNode(tag) {
  const node = {
    tagName: String(tag).toUpperCase(), style: {}, attributes: {}, children: [], listeners: {},
    textContent: '', id: '', type: '', href: '', download: '', rel: '', value: '', isConnected: true, parentNode: null,
    setAttribute(k, v) { this.attributes[k] = String(v); if (k === 'id') this.id = String(v); },
    getAttribute(k) { return this.attributes[k] == null ? null : this.attributes[k]; },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; },
    remove() { if (this.parentNode && this.parentNode.removeChild) this.parentNode.removeChild(this); },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    removeEventListener(t, fn) { const a = this.listeners[t]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } },
    dispatch(t, ev = {}) { for (const fn of [...(this.listeners[t] || [])]) fn({ type: t, preventDefault() {}, ...ev }); },
    click() { this.clicks = (this.clicks || 0) + 1; for (const fn of [...(this.listeners.click || [])]) fn({ type: 'click', preventDefault() {} }); },
    select() { this.selected = true; },
  };
  return node;
}

class FakeCanvas {
  constructor(id, gl) {
    this.id = id; this.isConnected = true; this._gl = gl || null; this.listeners = {};
    this.width = 390; this.height = 844; this.getContextCalls = 0;
  }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  removeEventListener(t, fn) { const a = this.listeners[t]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } }
  dispatch(t, ev = {}) { for (const fn of [...(this.listeners[t] || [])]) fn({ type: t, preventDefault() {}, ...ev }); }
  getContext(type) { this.getContextCalls += 1; return type === 'webgl2' ? this._gl : null; }
  getBoundingClientRect() { return { width: 390, height: 844 }; }
}

function makeFakeGl(opts = {}) {
  // 실제 WebGL2 모양: QUERY_RESULT/QUERY_RESULT_AVAILABLE는 컨텍스트 상수이고 EXT 객체에는 없다.
  // (훅이 gpuExt.QUERY_*를 읽으면 undefined → 결과 조회 실패로 resolved가 0이 되는 반례)
  const EXT = {
    TIME_ELAPSED_EXT: 0x88BF, GPU_DISJOINT_EXT: 0x8FBB,
    UNMASKED_VENDOR_WEBGL: 0x9245, UNMASKED_RENDERER_WEBGL: 0x9246, CURRENT_QUERY: 0x8865,
  };
  const state = {
    hasExt: opts.ext !== false, disjoint: !!opts.disjoint, available: opts.available !== false,
    resultNs: (opts.resultMs == null ? 8.5 : opts.resultMs) * 1e6,
    created: 0, begun: 0, ended: 0, deleted: 0, active: null, externalQuery: null,
    renderer: opts.renderer == null ? 'Apple GPU' : opts.renderer, vendor: opts.vendor == null ? 'Apple Inc.' : opts.vendor,
    deletedTwice: 0,
  };
  const gl = {
    __state: state, __EXT: EXT,
    QUERY_RESULT: 0x8866, QUERY_RESULT_AVAILABLE: 0x8867, CURRENT_QUERY: 0x8865,
    getExtension(name) {
      if (name === 'EXT_disjoint_timer_query_webgl2') return state.hasExt ? EXT : null;
      if (name === 'WEBGL_debug_renderer_info') return { UNMASKED_VENDOR_WEBGL: EXT.UNMASKED_VENDOR_WEBGL, UNMASKED_RENDERER_WEBGL: EXT.UNMASKED_RENDERER_WEBGL };
      return null;
    },
    createQuery() { state.created += 1; return { id: state.created, resultNs: state.resultNs, __deleted: 0 }; },
    beginQuery(target, q) { state.begun += 1; state.active = q; },
    endQuery() { state.ended += 1; if (state.active) { state.active.ended = true; state.active = null; } },
    getQuery(target, pname) { if (pname === EXT.CURRENT_QUERY) return state.externalQuery || state.active || null; return null; },
    getQueryParameter(q, p) {
      if (p === gl.QUERY_RESULT_AVAILABLE) return state.available;
      if (p === gl.QUERY_RESULT) { if (!state.available) throw new Error('query not available'); return q.resultNs; }
      throw new Error('bad param');
    },
    getParameter(p) {
      if (p === EXT.GPU_DISJOINT_EXT) return state.disjoint;
      if (p === EXT.UNMASKED_VENDOR_WEBGL) return state.vendor;
      if (p === EXT.UNMASKED_RENDERER_WEBGL) return state.renderer;
      return null;
    },
    deleteQuery(q) { state.deleted += 1; if (q) { q.__deleted += 1; if (q.__deleted > 1) state.deletedTwice += 1; } },
  };
  return gl;
}

function makeEnv(opts = {}) {
  const env = {};
  env.window = env; env.self = env;
  env.navigator = {
    userAgent: opts.ua !== undefined ? opts.ua : IPHONE_UA,
    maxTouchPoints: opts.touch !== undefined ? opts.touch : 5,
    webdriver: opts.webdriver === true,
    platform: opts.platform !== undefined ? opts.platform : 'iPhone',
    language: 'ko-KR', hardwareConcurrency: 6,
  };
  const search = opts.search !== undefined ? opts.search : '?devqa=1';
  env.location = { search, href: 'https://sky1856.github.io/Us-stock-chart/medieval-guild/' + search };
  let now = 0;
  env.performance = { now: () => now };
  env.__advance = (ms) => { now += ms; };
  env.__getNow = () => now;
  env.innerWidth = 390; env.innerHeight = 844; env.devicePixelRatio = 3;
  let nextRafId = 1; const rafQueue = new Map();
  env.requestAnimationFrame = (cb) => { const id = nextRafId++; rafQueue.set(id, cb); return id; };
  env.cancelAnimationFrame = (id) => { rafQueue.delete(id); };
  env.__raf = {
    pending: () => rafQueue.size,
    step: () => { const items = [...rafQueue.entries()]; rafQueue.clear(); for (const [, cb] of items) cb(now); },
  };
  const docListeners = {};
  const elements = new Map();
  const body = makeNode('body');
  const created = [];
  const doc = {
    visibilityState: opts.hidden ? 'hidden' : 'visible',
    body,
    addEventListener(t, fn) { (docListeners[t] = docListeners[t] || []).push(fn); },
    removeEventListener(t, fn) { const a = docListeners[t]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } },
    dispatch(t, ev = {}) { for (const fn of [...(docListeners[t] || [])]) fn({ type: t, preventDefault() {}, ...ev }); },
    getElementById(id) { return elements.get(id) || null; },
    querySelector(sel) { if (sel === 'canvas') { for (const el of elements.values()) if (el instanceof FakeCanvas) return el; } if (sel === 'script[type="module"]') return null; return null; },
    createElement(tag) { const n = makeNode(tag); created.push(n); return n; },
    execCommand() { return false; },
  };
  env.document = doc; env.__doc = doc; env.__elements = elements; env.__created = created; env.__docListeners = docListeners;
  env.__gl = opts.gl || null;
  if (opts.canvas !== false) {
    const c = new FakeCanvas(opts.canvasId || 'dungeonCanvas', opts.gl || null);
    elements.set(c.id, c); env.__canvas = c;
  } else { env.__canvas = null; }
  if (opts.withWorld) { const w = new FakeCanvas('world', opts.worldGl || null); elements.set('world', w); env.__world = w; }
  env.__makeCanvas = (id, gl) => { const c = new FakeCanvas(id, gl); elements.set(id, c); if (!env.__canvas) env.__canvas = c; return c; };
  const clip = { copied: null, writeText: async (t) => { clip.copied = t; } };
  env.navigator.clipboard = clip; env.__clip = clip;
  env.__downloads = [];
  env.URL = {
    createObjectURL: (blob) => { const u = 'blob:fake-' + (env.__downloads.length + 1); env.__downloads.push({ url: u, blob }); return u; },
    revokeObjectURL: () => { env.__revoked = (env.__revoked || 0) + 1; },
  };
  env.Blob = class FakeBlob { constructor(parts, o) { this.parts = parts; this.type = o && o.type; } };
  return env;
}

// 게임 render 진입점 계약과 동일: 실제 render 시작/끝에서 beginRender → draw(성공) → endRender(ticket,{success:true})
function gameRender(env, hook, opts = {}) {
  const canvas = opts.canvas !== undefined ? opts.canvas : env.__canvas;
  if (!canvas || !hook) return;
  const gl = opts.gl !== undefined ? opts.gl : (canvas._gl || null);
  const ticket = hook.beginRender({ canvas, gl, scenario: opts.scenario || 'darksalt-dungeon' });
  hook.endRender(ticket, { success: opts.fail ? false : true });
}
function runFrames(env, hook, n, dtMs = FRAME, opts = {}) {
  for (let i = 0; i < n; i++) {
    env.__advance(dtMs);
    env.__raf.step();
    if (opts.render !== false) {
      const canvas = opts.canvas !== undefined ? opts.canvas : env.__canvas;
      if (canvas) gameRender(env, hook, opts);
    }
  }
}

// ─────────────────────────────────────────────────────────────
// 0) gates & OFF zero-hook & 정적 계약
// ─────────────────────────────────────────────────────────────
eq(isDevQaRequested(''), false); eq(isDevQaRequested('?v=89'), false); eq(isDevQaRequested('?devqa=0'), false);
eq(isDevQaRequested('?devqa=1'), true); eq(isDevQaRequested('?v=89&devqa=1'), true);
{
  const env = makeEnv({ search: '', gl: makeFakeGl() });
  const r = installDeviceQaHook(env, { search: '' });
  eq(r, null);
  eq(Object.prototype.hasOwnProperty.call(env, '__DARKSALT_DEVQA__'), false);
  eq(env.__raf.pending(), 0);
  eq(env.__canvas.listeners.webglcontextlost, undefined);
  eq(env.__doc.body.children.length, 0);
  eq(env.__docListeners.visibilitychange, undefined);
  // main.js: ?devqa=1 게이트 안에서만 동적 import(정적 import 없음)
  const mainSrc = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  ok(mainSrc.includes("new URLSearchParams(location.search).get('devqa') === '1'"));
  ok(mainSrc.includes("import('./dungeon/device_qa_hook_v1.js')"));
  ok(!/^\s*import\s+[^\n]*from\s+['"][^'"]*device_qa_hook_v1/m.test(mainSrc));
  const gateIdx = mainSrc.indexOf("get('devqa') === '1'");
  const importIdx = mainSrc.indexOf("import('./dungeon/device_qa_hook_v1.js')");
  ok(gateIdx > 0 && importIdx > gateIdx);
  // 실제 게임 render 진입점 브리지(월드/던전 renderFrame) 확인
  const worldSrc = fs.readFileSync(new URL('../src/world3d.js', import.meta.url), 'utf8');
  const dungeonSrc = fs.readFileSync(new URL('../src/dungeon3d.js', import.meta.url), 'utf8');
  for (const [name, src] of [['world3d', worldSrc], ['dungeon3d', dungeonSrc]]) {
    ok(src.includes('__DARKSALT_DEVQA__'), name + ' devqa global bridge');
    ok(src.includes('beginRender(') && src.includes('endRender('), name + ' render begin/end bridge');
    ok(src.includes('endRender(ticket, { success: ok })'), name + ' explicit success after draw');
    ok(/try \{ drawFrame\(\); ok = true; \} finally \{/.test(src), name + ' draw throw → success:false');
  }
  ok(worldSrc.includes("scenario: 'darksalt-world'"));
  ok(dungeonSrc.includes("scenario: 'darksalt-dungeon'"));
  // 훅 소스는 캔버스 getContext()를 새로 만들지 않는다
  const hookSrc = fs.readFileSync(new URL('../src/dungeon/device_qa_hook_v1.js', import.meta.url), 'utf8');
  ok(!/\.getContext\s*\(/.test(hookSrc), 'hook must not call getContext()');
  // GPU 쿼리 결과 상수는 컨텍스트(gpuGl)에서 읽는다 — EXT 객체에는 QUERY_*가 없다
  ok(hookSrc.includes('gpuGl.QUERY_RESULT_AVAILABLE') && hookSrc.includes('gpuGl.QUERY_RESULT'), 'gpuGl.QUERY_* 사용');
  ok(!hookSrc.includes('gpuExt.QUERY_'), 'gpuExt.QUERY_* 금지');
  // 모듈 신뢰 manifest 동결
  ok(Object.isFrozen(DEVQA_TRUSTED_POLICY)); ok(Object.isFrozen(DEVQA_TRUSTED_POLICY.metrics));
  ok(Object.isFrozen(DEVQA_TRUSTED_POLICY.metrics[0]));
  assert.throws(() => { DEVQA_TRUSTED_POLICY.metrics[0].limit = 0; }, TypeError); checks++;
  eq(DEVQA_MODULES.evidence, 'astra_device_qa_evidence_v1');
  eq(DEVQA_MODULES.frameStats, 'astra_device_frame_stats_v1');
  eq(DEVQA_MODULES.policy, 'astra_device_qa_policy_v1');
  eq(DEVQA_MODULES.timingAlign, 'astra_device_timing_align_v1');
  eq(DEVQA_MODULES.memoryTrend, 'astra_memory_trend_v1');
  eq(DEVQA_MODULES.memoryEvidence, 'astra_device_memory_evidence_v1');
  eq(DEVQA_MODULES.recoveryEvidence, 'astra_device_recovery_evidence_v1');
  eq(DEVQA_GAME_SCENARIOS.includes('darksalt-world'), true);
  eq(DEVQA_GAME_SCENARIOS.includes('darksalt-dungeon'), true);
  ok(typeof DEVQA_HOOK_VERSION === 'string' && DEVQA_HOOK_VERSION.length > 0);
}

// ─────────────────────────────────────────────────────────────
// 1) ON: rAF 프레임 통계(#609) · 정책 게이트(#611/#608) · 배지 · JSON · 복사/다운로드
// ─────────────────────────────────────────────────────────────
{
  const gl = makeFakeGl({ ext: false }); // iOS Safari처럼 GPU timer 미지원
  const env = makeEnv({ gl, search: '?devqa=1&meanFpsLimit=999&minDurationMs=0' });
  const hook = installDeviceQaHook(env, { search: '?devqa=1&meanFpsLimit=999&minDurationMs=0' });
  ok(!!hook);
  eq(env.__DARKSALT_DEVQA__, hook);
  eq(installDeviceQaHook(env, { search: '?devqa=1' }), hook); // 멱등
  ok(hook.badgeVisible === true);
  ok(env.__doc.body.children.some((n) => n.id === 'darksaltDevQaBadge'));
  eq(env.__canvas.listeners.webglcontextlost.length, 1);
  eq(env.__canvas.listeners.webglcontextrestored.length, 1);
  eq(env.__docListeners.visibilitychange.length, 1);
  ok(env.__raf.pending() >= 1);

  // 짧은 세션 = incomplete (duration 부족) — 게임 render 증거는 있음
  runFrames(env, hook, 60);
  let rep = hook.getReport();
  eq(rep.frameTiming.samples, 59);
  eq(rep.classification.status, 'incomplete');
  ok(rep.classification.reasons.includes('duration-below-min'));
  eq(rep.render.activeRender, true);
  eq(rep.render.activeRenderFrames, 60);
  eq(rep.render.scenario, 'darksalt-dungeon');
  eq(rep.render.renderer, 'Apple GPU');
  eq(rep.device.renderer, 'Apple GPU');
  eq(rep.device.webgl.context, 'webgl2');
  eq(rep.hostReported, true); eq(rep.attested, false);
  eq(rep.classification.attested, false); eq(rep.evidenceClassification.attested, false);
  eq(env.__canvas.getContextCalls, 0); // 훅은 getContext를 호출하지 않는다

  // 950 프레임 ≈ 15.8s @60fps → reported-pass (활성 render 증거 있음)
  runFrames(env, hook, 890);
  rep = hook.getReport();
  eq(rep.frameTiming.samples, 949);
  near(rep.frameTiming.meanFps, 60, 0.05, 'meanFps');
  near(rep.frameTiming.low1Fps, 60, 0.05, 'low1Fps');
  near(rep.frameTiming.p95Ms, 1000 / 60, 0.05, 'p95');
  near(rep.frameTiming.p99Ms, 1000 / 60, 0.05, 'p99');
  near(rep.frameTiming.maxMs, 1000 / 60, 0.05, 'max');
  eq(rep.frameTiming.frameDrops, 0);
  eq(rep.classification.status, 'reported-pass');
  eq(rep.classification.reason, null);
  eq(rep.evidenceClassification.status, 'reported-pass');
  eq(rep.device.source, 'physical-device');
  eq(rep.device.basis, 'host-reported');
  eq(rep.device.attested, false);
  eq(rep.device.physicalDeviceHostReported, true);
  eq(rep.gpuTiming.supported, false); eq(rep.gpuTiming.source, null);
  eq(rep.gpuTiming.meanMs, null);
  ok(String(rep.gpuTiming.note).includes('미지원'));
  // 신뢰 manifest: URL의 limit 주입은 무시된다
  eq(rep.policy.metrics.find((m) => m.id === 'meanFps').limit, 30);
  eq(rep.policy.minDurationMs, 15000); eq(rep.policy.minSamples, 240); eq(rep.policy.minCoverage, 0.8);
  eq(rep.policy.trustedSource, 'hook-source-frozen-manifest');
  eq(rep.policy.scenario, 'darksalt-play');
  // metrics: gpu/memory optional 누락(null)은 통과에 영향 없음
  eq(rep.metrics.find((m) => m.id === 'gpuMeanMs').value, null);
  eq(rep.metrics.find((m) => m.id === 'gpuMeanMs').pass, null);
  eq(rep.metrics.find((m) => m.id === 'memorySuspectBlocks').value, null);
  eq(rep.metrics.find((m) => m.id === 'meanFps').pass, true);

  // 느린 프레임 20개(40ms) + 정상 40개 → overBudget/severe/p99/max 갱신
  runFrames(env, hook, 20, 40);
  runFrames(env, hook, 40);
  rep = hook.getReport();
  eq(rep.frameTiming.samples, 1009);
  eq(rep.frameTiming.frameDrops, 20);
  eq(rep.frameTiming.overBudget, 20);
  eq(rep.frameTiming.severeDrops, 20);
  near(rep.frameTiming.p99Ms, 40, 0.06, 'p99 slow');
  near(rep.frameTiming.maxMs, 40, 0.01, 'max slow');
  near(rep.frameTiming.overBudgetPct, 20 / 1009 * 100, 0.05, 'overBudgetPct');
  ok(rep.frameTiming.meanFps < 60 && rep.frameTiming.meanFps > 30);
  eq(rep.classification.status, 'reported-pass'); // p95는 여전히 통과

  // JSON export — 유한수만, 필수 필드
  const json = hook.exportReportJson();
  ok(typeof json === 'string');
  ok(!/NaN|Infinity/.test(json));
  const parsed = JSON.parse(json);
  eq(parsed.schema, DEVQA_REPORT_SCHEMA);
  eq(parsed.hook.id, DEVQA_HOOK_ID); eq(parsed.hook.version, DEVQA_HOOK_VERSION);
  eq(parsed.device.viewport.width, 390); eq(parsed.device.viewport.height, 844); eq(parsed.device.viewport.dpr, 3);
  ok(parsed.device.ua.includes('iPhone'));
  eq(parsed.memory.supported, false); eq(parsed.memory.leakFreeCertified, false);
  ok(parsed.memory.note.includes('≠'));
  eq(parsed.recovery.status, 'incomplete');
  eq(parsed.session.windowSamples, 1009);
  eq(parsed.session.sessionSamples, 1009);
  eq(parsed.session.droppedFromRing, 0);
  eq(parsed.frameTiming.window.samples, 1009);
  eq(parsed.frameTiming.session.samples, 1009);
  eq(parsed.render.activeRender, true);
  ok(Array.isArray(parsed.notes) && parsed.notes.length >= 8);

  // 배지 토글
  eq(hook.hideBadge(), false); eq(hook.badgeVisible, false);
  eq(hook.showBadge(), true); eq(hook.badgeVisible, true);
  eq(hook.toggleBadge(), false); eq(hook.toggleBadge(), true);
  hook.toggleBadgePanel(); eq(hook.badgeOpen, true); hook.toggleBadgePanel(); eq(hook.badgeOpen, false);
  const badge = env.__doc.body.children.find((n) => n.id === 'darksaltDevQaBadge');
  ok(badge && badge.children.length === 2);

  // 복사/다운로드
  const copied = await hook.copyReport();
  eq(copied, true);
  const copyParsed = JSON.parse(env.__clip.copied);
  eq(copyParsed.schema, DEVQA_REPORT_SCHEMA);
  eq(copyParsed.frameTiming.samples, 1009);
  const dl = hook.downloadReport();
  eq(dl, true);
  eq(env.__downloads.length, 1);
  const anchor = env.__created.filter((n) => n.tagName === 'A').pop();
  ok(anchor && anchor.clicks === 1);
  ok(/^darksalt-devqa-.*\.json$/.test(anchor.download));
  eq(anchor.href, env.__downloads[0].url);
  const dlParsed = JSON.parse(env.__downloads[0].blob.parts[0]);
  eq(dlParsed.schema, DEVQA_REPORT_SCHEMA);
  eq(env.__downloads[0].blob.type, 'application/json');
  // 배지 버튼 클릭 배선
  const panel = badge.children[1];
  const btns = panel.children[2];
  eq(btns.children.length, 4);
  btns.children[1].click(); // JSON 저장
  eq(env.__downloads.length, 2);
  btns.children[3].click(); // 숨기기
  eq(hook.badgeVisible, false);
  hook.destroy();
  eq(Object.prototype.hasOwnProperty.call(env, '__DARKSALT_DEVQA__'), false);
  eq(env.__canvas.listeners.webglcontextlost.length, 0);
  eq(env.__docListeners.visibilitychange.length, 0);
}

// ─────────────────────────────────────────────────────────────
// 1b) emulated/unknown 분류 honest · 데스크톱 physical
// ─────────────────────────────────────────────────────────────
{
  const envEmu = makeEnv({ gl: makeFakeGl({ ext: false }), ua: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36', touch: 0 });
  const hEmu = installDeviceQaHook(envEmu, { search: '?devqa=1', badge: false });
  runFrames(envEmu, hEmu, 950);
  let r = hEmu.getReport();
  eq(r.device.source, 'emulated');
  eq(r.device.physicalDeviceHostReported, false);
  eq(r.classification.status, 'incomplete');
  ok(r.classification.reasons.includes('source-emulated'));
  eq(r.classification.attested, false);
  hEmu.destroy();

  const envUnk = makeEnv({ gl: makeFakeGl({ ext: false }), ua: '', touch: 0 });
  const hUnk = installDeviceQaHook(envUnk, { search: '?devqa=1', badge: false });
  runFrames(envUnk, hUnk, 30);
  r = hUnk.getReport();
  eq(r.device.source, 'unknown');
  eq(r.classification.status, 'incomplete');
  hUnk.destroy();

  // 데스크톱(비헤드리스·하드웨어 렌더러)은 host-reported physical-device
  const envDesk = makeEnv({ gl: makeFakeGl({ ext: false, renderer: 'ANGLE (NVIDIA GeForce RTX 3060)', vendor: 'Google Inc.' }), ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', touch: 0, platform: 'Win32' });
  const hDesk = installDeviceQaHook(envDesk, { search: '?devqa=1', badge: false });
  runFrames(envDesk, hDesk, 10);
  r = hDesk.getReport();
  eq(r.device.source, 'physical-device');
  eq(r.device.deviceClass, 'desktop');
  eq(r.device.basis, 'host-reported'); eq(r.device.attested, false);
  hDesk.destroy();
}

// ─────────────────────────────────────────────────────────────
// 2) getSnapshot() 정상 실행 중 running:true (DOT HOLD (4))
// ─────────────────────────────────────────────────────────────
{
  const env = makeEnv({ gl: makeFakeGl({ ext: false }) });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 30);
  const snap = hook.getSnapshot();
  eq(snap.running, true);
  eq(snap.started, true);
  eq(snap.windowSamples, 29);
  eq(snap.sessionSamples, 29);
  eq(snap.activeRenderFrames, 30);
  eq(snap.renderer, 'Apple GPU');
  ok(typeof snap.classificationStatus === 'string');
  eq(hook.running, true);
  hook.stop();
  eq(hook.getSnapshot().running, false);
  hook.start();
  eq(hook.getSnapshot().running, true);
  hook.destroy();
  ok(hook.getSnapshot().running === false);
}

// ─────────────────────────────────────────────────────────────
// 3) visibility 갭 · 스톨 갭 (세션 누적 보존)
// ─────────────────────────────────────────────────────────────
{
  const env = makeEnv({ gl: makeFakeGl({ ext: false }) });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 120); // window count 119
  eq(hook.getReport().frameTiming.samples, 119);
  eq(hook.getReport().frameTiming.session.samples, 119);
  env.__doc.visibilityState = 'hidden'; env.__doc.dispatch('visibilitychange');
  eq(env.__raf.pending(), 0); // 샘플러 취소
  let r = hook.getReport();
  eq(r.frameTiming.samples, 0); // window 구간 플러시
  eq(r.frameTiming.gaps.visibilityHidden, 1);
  eq(r.frameTiming.session.samples, 119); // 세션 누적은 유지
  env.__advance(5000); // 숨김 5초 동안 rAF 없음
  eq(env.__raf.pending(), 0);
  env.__doc.visibilityState = 'visible'; env.__doc.dispatch('visibilitychange');
  eq(env.__raf.pending(), 1);
  runFrames(env, hook, 60);
  r = hook.getReport();
  eq(r.frameTiming.samples, 59);
  eq(r.frameTiming.gaps.visibilityHidden, 1);
  eq(r.frameTiming.gaps.visibilityResume, 1);
  eq(r.frameTiming.session.samples, 119 + 59);
  ok(r.frameTiming.session.coverage > 0.95); // 숨김 시간은 관측 벽시계에서 제외
  // 스톨 갭(>1000ms 간격의 성공 render): 큰 간격을 프레임으로 기록하지 않고 구간 리셋+갭 집계, 세션 누적은 보존
  env.__advance(1500); env.__raf.step(); gameRender(env, hook);
  r = hook.getReport();
  eq(r.frameTiming.samples, 0);
  eq(r.frameTiming.gaps.stallGaps, 1);
  ok(r.frameTiming.gaps.wallGapMs >= 1500);
  eq(r.frameTiming.session.samples, 178);
  ok(r.frameTiming.session.coverage < 0.8); // 갭이 세션 coverage에 반영 → incomplete
  ok(r.classification.reasons.includes('coverage-below-min'));
  runFrames(env, hook, 30);
  r = hook.getReport();
  eq(r.frameTiming.samples, 30); // 스톨 render 자체는 표본 아니고, 다음 30프레임부터 새 구간
  eq(r.frameTiming.session.samples, 208); // 이전 구간 샘플 누적 보존
  eq(r.frameTiming.gaps.stallGaps, 1);
  hook.destroy();
}

// ─────────────────────────────────────────────────────────────
// 4) GPU 타이밍 지원(#612) · 지연 결과 unknown · DISJOINT 무효화/pending 리셋/gap
// ─────────────────────────────────────────────────────────────
{
  const gl = makeFakeGl({ ext: true, available: true, resultMs: 8.5 });
  const env = makeEnv({ gl });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 80);
  let r = hook.getReport();
  eq(r.gpuTiming.supported, true);
  eq(r.gpuTiming.source, 'EXT_disjoint_timer_query_webgl2');
  eq(r.gpuTiming.glContextFound, true);
  ok(r.gpuTiming.resolved > 50, 'resolved ' + r.gpuTiming.resolved);
  // 반례 고정: EXT에는 QUERY_*가 없고 컨텍스트에만 있어도 결과가 resolve된다
  eq(gl.__EXT.QUERY_RESULT_AVAILABLE, undefined);
  eq(gl.__EXT.QUERY_RESULT, undefined);
  eq(gl.QUERY_RESULT_AVAILABLE, 0x8867);
  eq(gl.QUERY_RESULT, 0x8866);
  eq(r.gpuTiming.unknown, 0);
  near(r.gpuTiming.meanMs, 8.5, 0.01, 'gpu mean');
  near(r.gpuTiming.p95Ms, 8.5, 0.01, 'gpu p95');
  near(r.gpuTiming.maxMs, 8.5, 0.01, 'gpu max');
  eq(r.metrics.find((m) => m.id === 'gpuMeanMs').value, 8.5);
  eq(r.metrics.find((m) => m.id === 'gpuMeanMs').pass, true);
  ok(gl.__state.begun > 0 && gl.__state.ended > 0 && gl.__state.deleted > 0);
  ok(r.gpuTiming.pendingNow <= DEVQA_TIMING.gpuDeadlineFrames + 1);
  ok(r.gpuTiming.queries.active === 0, 'between frames no active query');
  eq(r.gpuTiming.externalQuerySkips, 0);

  // 결과 지연 → 마감 초과 unknown(추정값 없음)
  const resolvedBefore = r.gpuTiming.resolved;
  gl.__state.available = false;
  runFrames(env, hook, 20);
  gl.__state.available = true;
  runFrames(env, hook, 30);
  r = hook.getReport();
  ok(r.gpuTiming.unknown >= 8, 'unknown after deadline: ' + r.gpuTiming.unknown);
  ok(r.gpuTiming.resolved > resolvedBefore);

  // pending 누적 후 DISJOINT → 구간 무효화·pending 리셋·gap
  gl.__state.available = false;
  runFrames(env, hook, 5);
  const before = hook.getReport();
  ok(before.gpuTiming.pendingNow >= 3, 'pending before disjoint: ' + before.gpuTiming.pendingNow);
  const samplesBefore = before.frameTiming.samples;
  gl.__state.disjoint = true;
  runFrames(env, hook, 1);
  let after = hook.getReport();
  eq(after.gpuTiming.disjointEvents, 1);
  ok(after.gpuTiming.invalidatedPending >= 3, 'invalidatedPending: ' + after.gpuTiming.invalidatedPending);
  eq(after.gpuTiming.pendingResets, 1);
  eq(after.frameTiming.gaps.gpuDisjoint, 1);
  eq(after.gpuTiming.pendingNow, 0);
  eq(after.frameTiming.samples, samplesBefore + 1); // 프레임 통계 구간은 계속
  gl.__state.disjoint = false; gl.__state.available = true;
  const resolvedAfterDisjoint = after.gpuTiming.resolved;
  runFrames(env, hook, 50);
  after = hook.getReport();
  ok(after.gpuTiming.resolved >= resolvedAfterDisjoint + 25, 'resume resolved: ' + after.gpuTiming.resolved);
  eq(after.gpuTiming.disjointEvents, 1);
  near(after.gpuTiming.meanMs, 8.5, 0.01, 'gpu mean after resume');
  // 유지 창(600) 초과 후에도 합계·평균이 틀어지지 않는다
  runFrames(env, hook, 650);
  after = hook.getReport();
  near(after.gpuTiming.meanMs, 8.5, 0.01, 'gpu mean after window cap');
  near(after.gpuTiming.maxMs, 8.5, 0.01, 'gpu max after window cap');
  ok(after.gpuTiming.samples > 600);
  hook.destroy();
  const qd = hook.getReport().gpuTiming;
  eq(qd.activeQuery, false);
  eq(qd.pendingNow, 0);
  eq(qd.queries.created, qd.queries.ended);
  eq(qd.queries.created, qd.queries.deleted);
}

// ─────────────────────────────────────────────────────────────
// 5) GPU owner 쿼리 수명주기 (DOT HOLD (3)) — stop/destroy/reset/visibility/context switch · external · rAF 쿼리 금지
// ─────────────────────────────────────────────────────────────
{
  // 5a) 20프레임 후 stop → active query 없음, created === ended === deleted
  const gl = makeFakeGl({ ext: true });
  const env = makeEnv({ gl });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 20);
  let r = hook.getReport();
  ok(r.gpuTiming.queries.created >= 19);
  ok(r.gpuTiming.activeQuery === false);
  hook.stop();
  r = hook.getReport();
  eq(r.gpuTiming.activeQuery, false);
  eq(r.gpuTiming.pendingNow, 0);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.ended);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.deleted);
  eq(gl.__state.created, gl.__state.deleted);
  eq(gl.__state.created, gl.__state.ended);
  ok(gl.__state.deletedTwice === 0, 'delete once');
  const base = r.gpuTiming.queries.created;

  // 5b) restart → reset → 수명주기 유지
  hook.start();
  runFrames(env, hook, 10);
  hook.reset();
  r = hook.getReport();
  eq(r.gpuTiming.activeQuery, false);
  eq(r.gpuTiming.pendingNow, 0);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.ended);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.deleted);
  ok(r.gpuTiming.queries.created > base);
  const afterReset = r.gpuTiming.queries.created;

  // 5c) visibility hidden → 열린 쿼리 정리
  runFrames(env, hook, 10);
  env.__doc.visibilityState = 'hidden'; env.__doc.dispatch('visibilitychange');
  r = hook.getReport();
  eq(r.gpuTiming.activeQuery, false);
  eq(r.gpuTiming.pendingNow, 0);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.ended);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.deleted);
  ok(r.gpuTiming.queries.created > afterReset);
  env.__doc.visibilityState = 'visible'; env.__doc.dispatch('visibilitychange');
  runFrames(env, hook, 5);

  // 5d) 진행 중(active) 쿼리가 열린 채 destroy → end→delete 1회
  const ticket = hook.beginRender({ canvas: env.__canvas, gl, scenario: 'darksalt-dungeon' });
  ok(ticket && ticket.queryOwned === true);
  eq(hook.getReport().gpuTiming.activeQuery, true);
  hook.destroy();
  r = hook.getReport();
  eq(r.gpuTiming.activeQuery, false);
  eq(r.gpuTiming.pendingNow, 0);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.ended);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.deleted);
  eq(gl.__state.created, gl.__state.deleted);
  eq(gl.__state.deletedTwice, 0);
  eq(env.__canvas.listeners.webglcontextlost.length, 0);
  eq(env.__canvas.getContextCalls, 0);
}
{
  // 5e) gl 컨텍스트 스위치 → 이전 컨텍스트 pending 정리·집계 초기화
  const gl1 = makeFakeGl({ ext: true, resultMs: 9 });
  const gl2 = makeFakeGl({ ext: true, resultMs: 4 });
  const env = makeEnv({ gl: gl1 });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 30);
  eq(hook.getReport().gpuTiming.glContextFound, true);
  env.__canvas._gl = gl2;
  runFrames(env, hook, 1, FRAME, { gl: gl2 });
  let r = hook.getReport();
  eq(r.frameTiming.gaps.gpuContextSwitches, 1);
  ok(r.gpuTiming.queries.created >= 30);
  eq(r.gpuTiming.activeQuery, false);
  // 이전 gl의 pending/active가 전부 정리됐는지 — 새 gl에서 다음 프레임이 열리기 전 시점
  eq(gl1.__state.created, gl1.__state.deleted);
  eq(gl1.__state.created, gl1.__state.ended);
  ok(gl1.__state.deletedTwice === 0);
  runFrames(env, hook, 40, FRAME, { gl: gl2 });
  r = hook.getReport();
  near(r.gpuTiming.meanMs, 4, 0.01, 'gpu mean after context switch (old aggregate removed)');
  hook.stop();
  r = hook.getReport();
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.ended);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.deleted);
  eq(gl2.__state.created, gl2.__state.deleted);
  hook.destroy();
}
{
  // 5f) 외부 active query 소유권 침범 금지
  const gl = makeFakeGl({ ext: true });
  const env = makeEnv({ gl });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  const extQuery = { id: 'external' };
  gl.__state.externalQuery = extQuery;
  const ticket = hook.beginRender({ canvas: env.__canvas, gl, scenario: 'darksalt-dungeon' });
  ok(ticket && ticket.noQuery === true);
  eq(gl.__state.begun, 0);
  eq(gl.__state.ended, 0);
  eq(gl.__state.created, 0);
  eq(gl.__state.externalQuery, extQuery);
  eq(hook.getReport().gpuTiming.externalQuerySkips, 1);
  eq(hook.getReport().gpuTiming.queries.created, 0);
  hook.endRender(ticket, { success: true });
  gl.__state.externalQuery = null;
  const t2 = hook.beginRender({ canvas: env.__canvas, gl, scenario: 'darksalt-dungeon' });
  ok(t2 && t2.queryOwned === true);
  hook.endRender(t2, { success: true });
  eq(hook.getReport().gpuTiming.queries.created, 1);
  hook.destroy();
}
{
  // 5g) rAF 틱 사이에는 GPU 쿼리를 열지 않는다 + getContext 미호출
  const gl = makeFakeGl({ ext: true });
  const env = makeEnv({ gl });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 30, FRAME, { render: false });
  eq(gl.__state.created, 0);
  eq(gl.__state.begun, 0);
  eq(hook.getReport().gpuTiming.queries.created, 0);
  eq(hook.getReport().render.activeRenderFrames, 0);
  eq(env.__canvas.getContextCalls, 0);
  hook.destroy();
}

// ─────────────────────────────────────────────────────────────
// 6) WebGL context lost/restored (#614) — event-restored vs render-resumed, 타임아웃, 리셋 후 재사용 금지
// ─────────────────────────────────────────────────────────────
{
  const env = makeEnv({ gl: makeFakeGl({ ext: false }) });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 60);
  const canvas = env.__canvas;
  canvas.dispatch('webglcontextlost');
  let r = hook.getReport();
  eq(r.recovery.active, 1); eq(r.recovery.contextLostEvents, 1);
  eq(r.frameTiming.samples, 0); // 손실 시 구간 무효화
  let id1 = r.recovery.incidents[0].id;
  ok(id1.startsWith('glctx-e1-i1'));
  eq(r.recovery.incidents[0].outcome, 'active');
  ok(r.recovery.incidents[0].canvasKey.startsWith('canvas:dungeonCanvas#'));
  eq(r.recovery.incidents[0].canvasId, 'dungeonCanvas');
  ok(Number.isInteger(r.recovery.incidents[0].canvasSeq) && r.recovery.incidents[0].canvasSeq >= 1);
  ok(Number.isInteger(r.recovery.incidents[0].glSeq) && r.recovery.incidents[0].glSeq >= 1);
  eq(r.recovery.incidents[0].activeAtLoss, true);
  // 중복 lost 이벤트는 같은 incident 유지
  canvas.dispatch('webglcontextlost');
  r = hook.getReport();
  eq(r.recovery.active, 1); eq(r.recovery.duplicateLostEvents, 1);
  eq(r.recovery.incidents.length, 1);
  // 손실 중 틱·render 핑은 프레임/활성 render로 기록하지 않는다
  runFrames(env, hook, 60); // ~1s
  r = hook.getReport();
  eq(r.frameTiming.samples, 0);
  eq(r.render.activeRenderFrames, 60); // 손실 전 60프레임 값 유지(손실 중 증가 없음)
  env.__advance(1000); // 총 ~2s < 5000ms
  canvas.dispatch('webglcontextrestored');
  r = hook.getReport();
  // restored 이벤트는 event-restored로만 기록 — 아직 복구 완료 아님
  eq(r.recovery.active, 1); eq(r.recovery.completed, 0);
  eq(r.recovery.contextRestoredEvents, 1);
  eq(r.recovery.incidents[0].outcome, 'event-restored');
  eq(r.recovery.incidents[0].phase, 'event-restored');
  ok(r.recovery.incidents[0].eventRestoredMs > 0);
  eq(r.recovery.incidents[0].renderResumedMs, null);
  ok(r.recovery.status !== 'recovery-observed');
  // 실제 게임 render 재개 → render-resumed → recovered
  runFrames(env, hook, 1);
  r = hook.getReport();
  eq(r.recovery.active, 0); eq(r.recovery.completed, 1); eq(r.recovery.status, 'recovery-observed');
  eq(r.recovery.incidents[0].outcome, 'recovered');
  ok(r.recovery.incidents[0].renderResumedMs > 0);
  ok(r.recovery.incidents[0].elapsedMs >= 1500 && r.recovery.incidents[0].elapsedMs < 5000);
  eq(r.render.renderResumedAfterRestore, 1);
  // 복구 후 프레임 재개
  runFrames(env, hook, 30);
  ok(hook.getReport().frameTiming.samples >= 29);

  // 두 번째 incident: lost 후 예산 초과 → 틱에서 타임아웃 → 최종 판정에 보존(fail)
  canvas.dispatch('webglcontextlost');
  r = hook.getReport();
  const id2 = r.recovery.incidents[1].id;
  ok(id2.startsWith('glctx-e1-i2') && id2 !== id1);
  ok(r.recovery.active === 1);
  runFrames(env, hook, 320); // 5.33s > 5s
  r = hook.getReport();
  eq(r.recovery.active, 0); eq(r.recovery.timedOut, 1); eq(r.recovery.status, 'failure-observed');
  eq(r.recovery.incidents[1].outcome, 'timeout');
  eq(r.recovery.incidents[1].elapsedMs, DEVQA_TIMING.recoveryBudgetMs);
  eq(r.classification.status, 'fail');
  ok(r.classification.reasons.includes('recovery-timeout'));
  // 타임아웃 후 늦은 복구
  canvas.dispatch('webglcontextrestored');
  r = hook.getReport();
  eq(r.recovery.contextRestoredEvents, 2);
  eq(r.recovery.lateRestore, 1);
  eq(r.recovery.active, 0);
  ok(r.recovery.restoreEvents.some((e) => e.outcome === 'late-event-restored'));

  // reset → epoch 증가, incident seq는 계속 단조 증가(재사용 금지)
  hook.reset();
  runFrames(env, hook, 1);
  canvas.dispatch('webglcontextlost');
  r = hook.getReport();
  const id3 = r.recovery.incidents[0].id;
  ok(id3.startsWith('glctx-e2-i3') && id3 !== id1 && id3 !== id2);
  canvas.dispatch('webglcontextrestored');
  r = hook.getReport();
  eq(r.recovery.incidents[0].outcome, 'event-restored');
  runFrames(env, hook, 1);
  r = hook.getReport();
  eq(r.recovery.status, 'recovery-observed');
  eq(r.recovery.completed, 1);
  eq(r.session.epoch, 2);
  hook.destroy();
  eq(canvas.listeners.webglcontextlost.length, 0);
}

// ─────────────────────────────────────────────────────────────
// 7) 서로 다른 캔버스 lost/restored 교차 매칭 금지 (DOT HOLD (2))
// ─────────────────────────────────────────────────────────────
{
  const gl = makeFakeGl({ ext: false });
  const env = makeEnv({ gl, withWorld: true, worldGl: makeFakeGl({ ext: false }) });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 30); // 활성 render = dungeonCanvas
  const world = env.__world;
  const dungeon = env.__canvas;

  // 비활성 world lost → world 전용 incident (activeAtLoss=false)
  world.dispatch('webglcontextlost');
  let r = hook.getReport();
  eq(r.recovery.active, 1);
  eq(r.recovery.incidents.length, 1);
  ok(r.recovery.incidents[0].canvasKey.startsWith('canvas:world#'));
  eq(r.recovery.incidents[0].canvasId, 'world');
  eq(r.recovery.incidents[0].activeAtLoss, false);
  eq(r.recovery.incidents[0].outcome, 'active');

  // dungeonCanvas restored는 world incident를 절대 완료하지 않는다(오인 복구 0)
  dungeon.dispatch('webglcontextrestored');
  r = hook.getReport();
  eq(r.recovery.active, 1);
  eq(r.recovery.completed, 0);
  eq(r.recovery.orphanRestores, 1);
  eq(r.recovery.restoreEvents.length, 1);
  eq(r.recovery.restoreEvents[0].outcome, 'event-restored-no-incident');
  ok(r.recovery.restoreEvents[0].canvasKey.startsWith('canvas:dungeonCanvas#'));
  eq(r.recovery.incidents[0].phase, 'lost');
  eq(r.recovery.incidents[0].outcome, 'active');

  // world restored → event-restored만 (render 재개 전까지 completed 0)
  world.dispatch('webglcontextrestored');
  r = hook.getReport();
  eq(r.recovery.active, 1);
  eq(r.recovery.completed, 0);
  eq(r.recovery.incidents[0].outcome, 'event-restored');
  ok(r.recovery.incidents[0].eventRestoredMs > 0);
  eq(r.recovery.incidents[0].renderResumedMs, null);
  // world render 재개 핑 → 그 incident만 recovered
  runFrames(env, hook, 1, FRAME, { canvas: world, gl: env.__world._gl, scenario: 'darksalt-world' });
  r = hook.getReport();
  eq(r.recovery.active, 0);
  eq(r.recovery.completed, 1);
  eq(r.recovery.incidents[0].outcome, 'recovered');
  ok(r.recovery.incidents[0].renderResumedMs > 0);
  // 다시 dungeon 렌더로 복귀
  runFrames(env, hook, 5, FRAME, { canvas: dungeon, gl, scenario: 'darksalt-dungeon' });

  // 두 캔버스 동시 lost → 서로 다른 토큰/incident로 분리
  world.dispatch('webglcontextlost');
  dungeon.dispatch('webglcontextlost');
  r = hook.getReport();
  eq(r.recovery.active, 2);
  const activeIds = r.recovery.incidents.filter((i) => i.outcome === 'active' || i.outcome === 'event-restored').map((i) => i.id + '|' + i.canvasKey);
  ok(activeIds.some((x) => x.includes('canvas:world')));
  ok(activeIds.some((x) => x.includes('canvas:dungeonCanvas')));
  // world만 restored → dungeon incident는 여전히 lost
  world.dispatch('webglcontextrestored');
  r = hook.getReport();
  eq(r.recovery.active, 2);
  eq(r.recovery.completed, 1);
  const wInc = r.recovery.incidents.filter((i) => i.canvasKey.startsWith('canvas:world#')).pop();
  const dInc = r.recovery.incidents.filter((i) => i.canvasKey.startsWith('canvas:dungeonCanvas#')).pop();
  eq(wInc.outcome, 'event-restored');
  eq(dInc.outcome, 'active');
  // 활성 render 캔버스(dungeon)가 lost 상태이므로 window 샘플링 정지
  runFrames(env, hook, 10, FRAME, { canvas: dungeon, gl, scenario: 'darksalt-dungeon' });
  eq(hook.getReport().frameTiming.samples, 0);
  hook.destroy();
  eq(world.listeners.webglcontextlost.length, 0);
  eq(dungeon.listeners.webglcontextlost.length, 0);
}

// ─────────────────────────────────────────────────────────────
// 8) 캔버스 0 / 렌더 0 → reported-pass 금지 (DOT HOLD (1))
// ─────────────────────────────────────────────────────────────
{
  // 8a) 캔버스 0 + rAF만 950회 → incomplete · reason:'no-active-render' (old: reported-pass)
  //     v1.2: idle rAF는 평가 표본이 아니다 → samples 0
  const env = makeEnv({ canvas: false });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 950, FRAME, { render: false });
  let r = hook.getReport();
  eq(r.frameTiming.samples, 0); // idle rAF는 표본 아님
  eq(r.frameTiming.meanFps, null);
  eq(r.session.sessionSamples, 0);
  eq(r.classification.status, 'incomplete');
  eq(r.classification.reason, 'no-active-render');
  ok(r.classification.reasons.includes('no-active-render'));
  ok(r.classification.reasons.includes('renderer-unavailable'));
  ok(r.classification.reasons.includes('scenario-unknown'));
  eq(r.render.activeRender, false);
  eq(r.render.activeRenderFrames, 0);
  eq(r.render.renderer, 'unavailable');
  eq(r.device.renderer, 'unavailable');
  eq(r.device.webgl.context, 'unavailable');
  eq(r.classification.attested, false);
  hook.destroy();

  // 8b) 캔버스·GL은 있지만 게임 render 진입점 핑 0 → 여전히 incomplete(no-active-render)
  const env2 = makeEnv({ gl: makeFakeGl({ ext: false }) });
  const hook2 = installDeviceQaHook(env2, { search: '?devqa=1', badge: false });
  runFrames(env2, hook2, 950, FRAME, { render: false });
  r = hook2.getReport();
  eq(r.frameTiming.samples, 0);
  eq(r.render.activeRenderFrames, 0);
  eq(r.render.renderer, 'unavailable');
  eq(r.classification.status, 'incomplete');
  eq(r.classification.reason, 'no-active-render');
  eq(env2.__canvas.getContextCalls, 0);
  hook2.destroy();

  // 8c) 렌더가 오래전에 멈춘(stale) 세션 → incomplete(render-stale)
  const env3 = makeEnv({ gl: makeFakeGl({ ext: false }) });
  const hook3 = installDeviceQaHook(env3, { search: '?devqa=1', badge: false });
  runFrames(env3, hook3, 950); // reported-pass
  eq(hook3.getReport().classification.status, 'reported-pass');
  for (let i = 0; i < 90; i++) { env3.__advance(FRAME); env3.__raf.step(); } // render 핑 없이 1.5s 경과
  r = hook3.getReport();
  ok(r.render.lastRenderAgeMs >= 1000, 'age ' + r.render.lastRenderAgeMs);
  eq(r.render.activeNow, false);
  eq(r.classification.status, 'incomplete');
  ok(r.classification.reasons.includes('render-stale'));
  hook3.destroy();

  // 8d) 알 수 없는 시나리오(게임 render 진입점 아닌 시나리오 라벨) → incomplete(scenario-unknown)
  const env4 = makeEnv({ gl: makeFakeGl({ ext: false }) });
  const hook4 = installDeviceQaHook(env4, { search: '?devqa=1', badge: false });
  runFrames(env4, hook4, 950, FRAME, { scenario: 'darksalt-title' });
  r = hook4.getReport();
  eq(r.render.scenario, 'darksalt-title');
  eq(r.render.scenarioKnown, false);
  eq(r.classification.status, 'incomplete');
  ok(r.classification.reasons.includes('scenario-unknown'));
  hook4.destroy();
}

// ─────────────────────────────────────────────────────────────
// 9) identity 동적 재확인 — WebGL → SwiftShader 전환 시 새 세그먼트·이전 구간 보존 (DOT HOLD (1))
// ─────────────────────────────────────────────────────────────
{
  const gl1 = makeFakeGl({ ext: false, renderer: 'Apple GPU', vendor: 'Apple Inc.' });
  const env = makeEnv({ gl: gl1 });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 950);
  let r = hook.getReport();
  eq(r.classification.status, 'reported-pass');
  eq(r.device.source, 'physical-device');
  eq(r.device.renderer, 'Apple GPU');
  eq(r.session.segmentSeq, 1);

  // 동적 SwiftShader 전환(새 GL 컨텍스트) — identity 재확인 → 새 세그먼트
  const swiftGl = makeFakeGl({ ext: false, renderer: 'Google SwiftShader', vendor: 'Google Inc.' });
  env.__canvas._gl = swiftGl;
  runFrames(env, hook, 1, FRAME, { gl: swiftGl });
  r = hook.getReport();
  eq(r.gaps.identityChanges, 1);
  eq(r.gaps.gpuContextSwitches, 1);
  eq(r.session.segmentSeq, 2);
  eq(r.session.epoch, 2);
  eq(r.session.identityChanged, true);
  eq(r.device.source, 'emulated'); // SwiftShader → emulated(정직)
  eq(r.device.renderer, 'Google SwiftShader');
  eq(r.priorSegments.length, 1);
  eq(r.priorSegments[0].identity.rendererId.includes('Apple GPU'), true);
  eq(r.priorSegments[0].status, 'reported-pass');
  eq(r.classification.identityChanged, true);
  eq(r.classification.priorIssues.length, 1);
  ok(r.classification.reasons.includes('identity-changed'));

  // 새 세그먼트에서 950프레임 더 → 여전히 incomplete(identity-changed · source-emulated)
  runFrames(env, hook, 950, FRAME, { gl: swiftGl });
  r = hook.getReport();
  eq(r.classification.status, 'incomplete');
  ok(r.classification.reasons.includes('identity-changed'));
  ok(r.classification.reasons.includes('source-emulated'));
  eq(r.session.epoch, 2);
  eq(r.priorSegments.length, 1);
  eq(r.render.activeRenderFrames, 951);
  hook.destroy();
}

// ─────────────────────────────────────────────────────────────
// 10) 링버퍼 밀림 · window/session 분리 · 이전 gap/disjoint/timeout 최종 판정 보존 (DOT HOLD (5))
// ─────────────────────────────────────────────────────────────
{
  const env = makeEnv({ gl: makeFakeGl({ ext: false }) });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 5000); // ~83.3s @60fps > 링버퍼 3600
  let r = hook.getReport();
  eq(r.frameTiming.window.samples, 3600);
  eq(r.frameTiming.session.samples, 4999);
  eq(r.session.windowSamples, 3600);
  eq(r.session.sessionSamples, 4999);
  eq(r.session.droppedFromRing, 4999 - 3600);
  eq(r.frameTiming.droppedFromRing, 4999 - 3600);
  near(r.session.windowFps, 60, 0.05, 'windowFps');
  near(r.session.sessionFps, 60, 0.05, 'sessionFps');
  near(r.session.sessionDurationMs, 4999 * FRAME, 2, 'sessionDurationMs');
  ok(r.session.sessionCoverage > 0.99);
  eq(r.classification.status, 'reported-pass'); // 세션 기준이므로 링버퍼 밀림에도 pass

  // window FPS와 session FPS 혼용 금지 — 최근 300프레임만 느리게
  runFrames(env, hook, 300, 40);
  r = hook.getReport();
  eq(r.frameTiming.window.samples, 3600);
  eq(r.frameTiming.session.samples, 5299);
  eq(r.session.droppedFromRing, 5299 - 3600);
  const winSum = 3300 * FRAME + 300 * 40;
  near(r.frameTiming.window.meanFps, 3600 * 1000 / winSum, 0.05, 'windowFps slow tail');
  near(r.frameTiming.session.meanFps, 5299 * 1000 / (4999 * FRAME + 300 * 40), 0.05, 'session mean cumulative');
  ok(r.frameTiming.session.meanFps > r.frameTiming.window.meanFps, 'window FPS and session FPS are distinct');
  eq(r.frameTiming.window.overBudget, 300);
  eq(r.frameTiming.session.overBudget, 300);
  eq(r.frameTiming.session.overBudget, 300);
  eq(r.classification.status, 'reported-pass'); // 판정은 session 누적 기준

  // 이전 구간 stall gap 보존(세션 coverage에 반영)
  env.__advance(1500); env.__raf.step(); gameRender(env, hook);
  r = hook.getReport();
  eq(r.frameTiming.window.samples, 0);
  eq(r.frameTiming.session.samples, 5299);
  eq(r.frameTiming.gaps.stallGaps, 1);
  ok(r.frameTiming.session.coverage < 1);
  runFrames(env, hook, 60);
  r = hook.getReport();
  eq(r.frameTiming.session.samples, 5359);
  eq(r.frameTiming.gaps.stallGaps, 1);
  hook.destroy();
}
{
  // 이전 구간 GPU disjoint → 최종 판정에 보존(incomplete · gpu-disjoint-invalidated)
  const gl = makeFakeGl({ ext: true, available: true });
  const env = makeEnv({ gl });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 950);
  eq(hook.getReport().classification.status, 'reported-pass');
  gl.__state.disjoint = true;
  runFrames(env, hook, 1);
  gl.__state.disjoint = false;
  runFrames(env, hook, 200);
  const r = hook.getReport();
  eq(r.classification.status, 'incomplete');
  ok(r.classification.reasons.includes('gpu-disjoint-invalidated'));
  eq(r.frameTiming.gaps.gpuDisjoint, 1);
  eq(r.gpuTiming.disjointEvents, 1);
  hook.destroy();
}
{
  // 이전 구간 recovery timeout → 이후 정상 프레임이 쌓여도 최종 판정 fail 유지
  const env = makeEnv({ gl: makeFakeGl({ ext: false }) });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 950);
  eq(hook.getReport().classification.status, 'reported-pass');
  const canvas = env.__canvas;
  canvas.dispatch('webglcontextlost');
  runFrames(env, hook, 320); // 타임아웃
  canvas.dispatch('webglcontextrestored');
  runFrames(env, hook, 300); // render 재개·정상 프레임 누적
  const r = hook.getReport();
  eq(r.recovery.timedOut, 1);
  eq(r.recovery.completed, 0);
  eq(r.classification.status, 'fail');
  ok(r.classification.reasons.includes('recovery-timeout'));
  eq(r.frameTiming.gaps.contextLost, 1);
  ok(r.frameTiming.session.samples >= 949 + 299); // 복구 후 첫 틱은 간격 없음
  hook.destroy();
}

// ─────────────────────────────────────────────────────────────
// 11) 메모리 추세(#613) — 미지원 정직 · 상수 no-trend(≠ leak-free) · 상승 suspect
// ─────────────────────────────────────────────────────────────
{
  // 11a) 미지원(iOS Safari 등)
  const envNo = makeEnv({ gl: makeFakeGl({ ext: false }) });
  const hNo = installDeviceQaHook(envNo, { search: '?devqa=1', badge: false });
  runFrames(envNo, hNo, 200);
  let r = hNo.getReport();
  eq(r.memory.supported, false); eq(r.memory.source, null);
  eq(r.memory.leakFreeCertified, false); eq(r.memory.evidence, null);
  ok(r.memory.note.includes('≠'));
  hNo.destroy();

  // 11b) 상수 힙 → no-suspect-observed (하지만 leak-free 증명 아님)
  const envConst = makeEnv({ gl: makeFakeGl({ ext: false }) });
  Object.defineProperty(envConst.performance, 'memory', { get() { return { usedJSHeapSize: 40_000_000 }; } });
  const hConst = installDeviceQaHook(envConst, { search: '?devqa=1', badge: false });
  runFrames(envConst, hConst, 2450); // ~40.8s → 21 cycles
  r = hConst.getReport();
  eq(r.memory.supported, true);
  eq(r.memory.source, 'performance.memory.usedJSHeapSize');
  ok(r.memory.samples >= 20, 'mem samples ' + r.memory.samples);
  eq(r.memory.evidence.status, 'no-suspect-observed');
  eq(r.memory.evidence.suspect, 0);
  eq(r.memory.evidence.gaps, 0);
  ok(r.memory.evidence.known >= 12, 'known ' + r.memory.evidence.known);
  eq(r.memory.evidence.coverage, 1);
  ok(r.memory.warmupCycles >= 5);
  eq(r.memory.leakFreeCertified, false);
  ok(r.memory.note.includes('≠'));
  eq(r.metrics.find((m) => m.id === 'memorySuspectBlocks').value, 0);
  eq(r.metrics.find((m) => m.id === 'memorySuspectBlocks').pass, true);
  eq(r.classification.status, 'reported-pass');
  hConst.destroy();

  // 11c) 선형 상승 힙 → suspect → 정책 optional metric fail → classification fail
  const envGrow = makeEnv({ gl: makeFakeGl({ ext: false }) });
  Object.defineProperty(envGrow.performance, 'memory', {
    get() { return { usedJSHeapSize: 40_000_000 + Math.floor(envGrow.__getNow() / DEVQA_TIMING.memoryCycleMs) * 4_000_000 }; },
  });
  const hGrow = installDeviceQaHook(envGrow, { search: '?devqa=1', badge: false });
  runFrames(envGrow, hGrow, 2450);
  r = hGrow.getReport();
  eq(r.memory.supported, true);
  ok(r.memory.evidence.suspect >= 1, 'suspect ' + r.memory.evidence.suspect);
  eq(r.memory.evidence.status, 'suspect-observed');
  ok(r.memory.trend && r.memory.trend.status === 'suspect');
  ok(r.memory.evidence.peak >= 100_000_000);
  eq(r.metrics.find((m) => m.id === 'memorySuspectBlocks').pass, false);
  eq(r.classification.status, 'fail'); // #611 정책 게이트: 선택 지표(memorySuspectBlocks) 실패도 fail
  eq(r.evidenceClassification.status, 'reported-pass'); // #608은 필수 metric만 분류(선택 지표 실패는 #611 담당)
  eq(r.memory.leakFreeCertified, false);
  hGrow.destroy();
}

// ─────────────────────────────────────────────────────────────
// 12) throw 격리 — 깨진 DOM/GL/memory/clipboard도 게임으로 던지지 않는다
// ─────────────────────────────────────────────────────────────
{
  // 깨진 DOM(getElementById throws)
  const env1 = makeEnv({ gl: makeFakeGl() });
  env1.__doc.getElementById = () => { throw new Error('dom boom'); };
  let h1 = null;
  assert.doesNotThrow(() => { h1 = installDeviceQaHook(env1, { search: '?devqa=1' }); }); checks++;
  ok(!!h1);
  assert.doesNotThrow(() => runFrames(env1, h1, 20)); checks++;
  ok(typeof h1.exportReportJson() === 'string');
  h1.destroy();

  // 모든 GL 메서드가 던지는 컨텍스트
  const brokenGl = {
    getExtension() { throw new Error('gl boom'); }, getParameter() { throw new Error('gl boom'); },
    getQueryParameter() { throw new Error('gl boom'); }, createQuery() { throw new Error('gl boom'); },
    beginQuery() { throw new Error('gl boom'); }, endQuery() { throw new Error('gl boom'); }, deleteQuery() { throw new Error('gl boom'); },
  };
  const env2 = makeEnv({ gl: brokenGl });
  const h2 = installDeviceQaHook(env2, { search: '?devqa=1', badge: false });
  assert.doesNotThrow(() => runFrames(env2, h2, 60)); checks++;
  let r2 = h2.getReport();
  eq(r2.gpuTiming.supported, false);
  eq(r2.gpuTiming.glContextFound, true);
  ok(r2.lastHookError === null || typeof r2.lastHookError === 'string');
  ok(r2.classification.status === 'incomplete' || r2.classification.status === 'invalid');
  // memory getter throws
  Object.defineProperty(env2.performance, 'memory', { get() { throw new Error('mem boom'); } });
  assert.doesNotThrow(() => runFrames(env2, h2, 150)); checks++;
  eq(h2.getReport().memory.supported, false);
  // clipboard 거부 → false 반환, throw 없음
  env2.navigator.clipboard.writeText = async () => { throw new Error('denied'); };
  let copied = null;
  await assert.doesNotReject(async () => { copied = await h2.copyReport(); }); checks++;
  eq(copied, false);
  // DOM 없는 최소 env
  const bare = {}; bare.window = bare;
  let hBare = null;
  assert.doesNotThrow(() => { hBare = createDeviceQaHook(bare, { autoStart: true }); }); checks++;
  ok(!!hBare);
  assert.doesNotThrow(() => hBare.sampleFrame()); checks++;
  ok(typeof hBare.exportReportJson() === 'string');
  assert.doesNotThrow(() => hBare.destroy()); checks++;
  // rAF가 아예 없는 환경에서도 실패하지 않음
  const noRaf = {}; noRaf.window = noRaf; noRaf.location = { search: '?devqa=1' };
  assert.doesNotThrow(() => { const h = installDeviceQaHook(noRaf, { force: true, badge: false }); h.destroy(); }); checks++;
}

// ─────────────────────────────────────────────────────────────
// 13) 동적 던전 캔버스 발견 — #world만 있다가 #dungeonCanvas 생성 후 render 브리지로 GL 채택
// ─────────────────────────────────────────────────────────────
{
  const env = makeEnv({ gl: null, canvas: false, withWorld: true, worldGl: null });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  let r = hook.getReport();
  eq(r.gpuTiming.glContextFound, false);
  eq(r.classification.status, 'incomplete');
  eq(r.classification.reason, 'no-active-render');
  const gl = makeFakeGl({ ext: true, resultMs: 6 });
  const dg = env.__makeCanvas('dungeonCanvas', gl);
  runFrames(env, hook, 31, FRAME, { canvas: dg, gl, scenario: 'darksalt-dungeon' }); // beginRender가 바인딩·GL 채택
  r = hook.getReport();
  eq(r.gpuTiming.glContextFound, true);
  eq(r.gpuTiming.supported, true);
  eq(r.render.renderer, 'Apple GPU');
  eq(dg.listeners.webglcontextlost.length, 1);
  eq(dg.getContextCalls, 0);
  runFrames(env, hook, 40, FRAME, { canvas: dg, gl, scenario: 'darksalt-dungeon' });
  r = hook.getReport();
  ok(r.gpuTiming.resolved > 10, 'resolved after dynamic canvas: ' + r.gpuTiming.resolved);
  near(r.gpuTiming.meanMs, 6, 0.01);
  hook.destroy();
  eq(dg.listeners.webglcontextlost.length, 0);
  eq(env.__world.listeners.webglcontextlost.length, 0);
}

// ─────────────────────────────────────────────────────────────
// 14) DOT 2차 RECHECK HOLD 3건(P0) 회귀 — 성공 endRender만 표본 · 복구는 성공 render 후에만 · 객체/GL 세대별 토큰
// ─────────────────────────────────────────────────────────────
{
  // 14a) 950회 idle rAF만 → incomplete(no-active-render) · 표본 0
  const gl = makeFakeGl({ ext: true });
  const env = makeEnv({ gl });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  for (let i = 0; i < 950; i++) { env.__advance(FRAME); env.__raf.step(); } // render 없음
  let r = hook.getReport();
  eq(r.frameTiming.samples, 0);
  eq(r.session.sessionSamples, 0);
  eq(r.render.activeRenderFrames, 0);
  eq(r.render.attempts, 0);
  eq(r.classification.status, 'incomplete');
  eq(r.classification.reason, 'no-active-render');
  // 직후 beginRender 1회(끝/draw 없음) → 여전히 incomplete
  const t1 = hook.beginRender({ canvas: env.__canvas, gl, scenario: 'darksalt-dungeon' });
  ok(t1 && t1.accepted === true);
  r = hook.getReport();
  eq(r.render.attempts, 1);
  eq(r.render.activeRenderFrames, 0); // begin만으로는 활성 render 아님
  eq(r.frameTiming.samples, 0);
  eq(r.render.activeNow, false);
  eq(r.classification.status, 'incomplete');
  eq(r.classification.reason, 'no-active-render');
  // endRender(ticket)에 explicit success가 없으면 성공 표본 아님(성공 미확인 → invalid)
  hook.endRender(t1);
  r = hook.getReport();
  eq(r.render.activeRenderFrames, 0);
  eq(r.render.drawFailures, 1);
  eq(r.render.invalidFrames, 1);
  eq(r.frameTiming.samples, 0);
  eq(r.classification.status, 'incomplete');
  eq(r.classification.reason, 'no-active-render');
  hook.destroy();
}
{
  // 14b) 950회 idle rAF + 성공 endRender 1회만 → incomplete(표본 0·기간 0) — reported-pass 금지
  const gl = makeFakeGl({ ext: true });
  const env = makeEnv({ gl });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  for (let i = 0; i < 950; i++) { env.__advance(FRAME); env.__raf.step(); }
  const t = hook.beginRender({ canvas: env.__canvas, gl, scenario: 'darksalt-dungeon' });
  hook.endRender(t, { success: true });
  const r = hook.getReport();
  eq(r.render.activeRenderFrames, 1); // 성공 1프레임만 셈
  eq(r.frameTiming.samples, 0);        // 직전 성공 render가 없으므로 간격 표본 0
  eq(r.session.sessionSamples, 0);
  eq(r.session.sessionDurationMs, 0);
  eq(r.classification.status, 'incomplete');
  ok(!r.classification.reasons.includes('no-active-render'));
  ok(r.classification.reasons.includes('samples-below-min'));
  ok(r.classification.reasons.includes('duration-below-min'));
  // 성공 2번째 endRender부터 간격 표본 1개(그래도 950프레임 미만 → incomplete)
  env.__advance(FRAME); env.__raf.step();
  gameRender(env, hook);
  const r2 = hook.getReport();
  eq(r2.render.activeRenderFrames, 2);
  eq(r2.frameTiming.samples, 1);
  near(r2.frameTiming.meanFps, 60, 0.05, 'only successful render interval counted');
  eq(r2.classification.status, 'incomplete');
  hook.destroy();
}
{
  // 14c) lost → restored → beginRender(끝 없음 / draw throw)으로는 절대 recovered·completed++ 금지. 성공 endRender에서만 복구 완료
  const gl = makeFakeGl({ ext: true });
  const env = makeEnv({ gl });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 60);
  const canvas = env.__canvas;
  eq(hook.getReport().render.activeRenderFrames, 60);
  canvas.dispatch('webglcontextlost');
  env.__advance(100);
  canvas.dispatch('webglcontextrestored');
  let r = hook.getReport();
  eq(r.recovery.active, 1); eq(r.recovery.completed, 0);
  eq(r.recovery.incidents[0].outcome, 'event-restored');
  eq(r.recovery.status, 'incomplete');
  // ① beginRender만 (draw/end 없음)
  const t1 = hook.beginRender({ canvas, gl, scenario: 'darksalt-dungeon' });
  ok(t1 && t1.accepted === true);
  r = hook.getReport();
  eq(r.recovery.active, 1); eq(r.recovery.completed, 0);
  eq(r.recovery.incidents[0].outcome, 'event-restored');
  eq(r.recovery.status, 'incomplete');
  eq(r.render.activeRenderFrames, 60);
  // ② draw throw → endRender(ticket,{success:false}) → 복구 금지·invalid 기록·쿼리 1회 end→delete
  hook.endRender(t1, { success: false, error: 'draw throw' });
  r = hook.getReport();
  eq(r.recovery.active, 1); eq(r.recovery.completed, 0);
  eq(r.recovery.incidents[0].outcome, 'event-restored');
  eq(r.recovery.status, 'incomplete');
  eq(r.render.drawFailures, 1); eq(r.render.invalidFrames, 1);
  eq(r.render.lastDrawFailureMsg, 'draw throw');
  eq(r.render.activeRenderFrames, 60);
  eq(r.gpuTiming.activeQuery, false);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.ended);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.deleted);
  ok(gl.__state.deletedTwice === 0, 'failed draw query deleted once');
  // ③ 실제 성공 endRender가 도착했을 때만 recovered로 #614 토큰 완료
  const t2 = hook.beginRender({ canvas, gl, scenario: 'darksalt-dungeon' });
  hook.endRender(t2, { success: true });
  r = hook.getReport();
  eq(r.recovery.active, 0); eq(r.recovery.completed, 1);
  eq(r.recovery.status, 'recovery-observed');
  eq(r.recovery.incidents[0].outcome, 'recovered');
  ok(r.recovery.incidents[0].renderResumedMs > 0);
  eq(r.render.activeRenderFrames, 61);
  eq(r.frameTiming.samples, 0); // 복구 후 첫 성공 render는 기준점(간격 없음)
  hook.destroy();
}
{
  // 14d) 같은 DOM id `dungeonCanvas`의 새 객체+새 GL — 토큰 분리·orphanRestores·targetSwitches·구 incident 미완료·옛 listener 정리
  const glA = makeFakeGl({ ext: true, renderer: 'Apple GPU' });
  const env = makeEnv({ gl: glA });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 30);
  const A = env.__canvas;
  const oldKey = hook.getReport().render.canvasKey;
  ok(typeof oldKey === 'string' && oldKey.startsWith('canvas:dungeonCanvas#'));
  A.dispatch('webglcontextlost');
  let r = hook.getReport();
  eq(r.recovery.active, 1);
  const oldInc = r.recovery.incidents[0];
  eq(oldInc.canvasKey, oldKey);

  // 같은 DOM id의 새 캔버스 객체 + 새 GL
  const glB = makeFakeGl({ ext: true, renderer: 'Apple GPU' });
  const B = env.__makeCanvas('dungeonCanvas', glB);
  ok(B !== A);
  // 컨텍스트 손실 중에도 캔버스 재발견(30틱) → 새 객체 바인딩 + 옛 객체 listener 정리
  for (let i = 0; i < 30; i++) { env.__advance(FRAME); env.__raf.step(); }
  eq(A.listeners.webglcontextlost.length, 0, 'old canvas lost listener removed');
  eq(A.listeners.webglcontextrestored.length, 0, 'old canvas restored listener removed');
  eq(B.listeners.webglcontextlost.length, 1);
  eq(B.listeners.webglcontextrestored.length, 1);

  // 새 객체 restored → 구 객체 incident와 교차 매칭 금지(orphanRestores)
  B.dispatch('webglcontextrestored');
  r = hook.getReport();
  eq(r.recovery.active, 1); eq(r.recovery.completed, 0);
  eq(r.recovery.orphanRestores, 1);
  ok(r.recovery.restoreEvents.some((e) => e.outcome === 'event-restored-no-incident' && e.canvasKey !== oldKey));

  // 새 객체 render → 새 토큰(old !== new)·target switch·구 incident는 완료되지 않는다
  runFrames(env, hook, 2, FRAME, { canvas: B, gl: glB, scenario: 'darksalt-dungeon' });
  r = hook.getReport();
  const newKey = r.render.canvasKey;
  ok(newKey !== oldKey, 'old ' + oldKey + ' new ' + newKey);
  ok(newKey.startsWith('canvas:dungeonCanvas#'));
  eq(r.render.canvasId, 'dungeonCanvas');
  ok(r.render.canvasSeq !== oldInc.canvasSeq, 'canvas object seq differs for same DOM id');
  ok(r.render.renderTargetSwitches >= 1, 'targetSwitches ' + r.render.renderTargetSwitches);
  eq(r.recovery.completed, 0);
  const oldAfter = r.recovery.incidents.find((i) => i.id === oldInc.id);
  eq(oldAfter.outcome, 'active');
  eq(oldAfter.endMs, null);
  eq(oldAfter.canvasKey, oldKey);
  eq(r.render.activeRenderFrames, 32);
  eq(env.__canvas.getContextCalls + B.getContextCalls, 0);
  hook.destroy();
  eq(B.listeners.webglcontextlost.length, 0);
}
{
  // 14e) 같은 캔버스 객체라도 GL 컨텍스트를 교체하면 새 토큰(구 incident는 완료되지 않는다)
  const gl1 = makeFakeGl({ ext: true, renderer: 'Apple GPU' });
  const env = makeEnv({ gl: gl1 });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 20);
  const canvas = env.__canvas;
  const key1 = hook.getReport().render.canvasKey;
  canvas.dispatch('webglcontextlost');
  canvas.dispatch('webglcontextrestored');
  const gl2 = makeFakeGl({ ext: true, renderer: 'Apple GPU' });
  runFrames(env, hook, 2, FRAME, { canvas, gl: gl2, scenario: 'darksalt-dungeon' });
  const r = hook.getReport();
  ok(r.render.canvasKey !== key1, 'same canvas, new GL object → new token ' + key1 + ' → ' + r.render.canvasKey);
  eq(r.recovery.completed, 0); // 새 GL 토큰은 구 incident(gl1 키)를 완료하지 않는다
  eq(r.recovery.incidents[0].outcome, 'event-restored');
  ok(r.render.renderTargetSwitches >= 1);
  hook.destroy();
}
{
  // 14f) build 메타는 URL/cache 버전 기반 host-reported 참고값 — #633 exact build40 증거 아님
  const env = makeEnv({ gl: makeFakeGl({ ext: false }), search: '?devqa=1&v=89' });
  const hook = installDeviceQaHook(env, { search: '?devqa=1&v=89', badge: false });
  runFrames(env, hook, 5);
  const r = hook.getReport();
  eq(r.buildMeta.value, 'medieval-guild@v89');
  eq(r.buildMeta.basis, 'host-reported');
  eq(r.buildMeta.exact, false);
  ok(String(r.buildMeta.note).includes('build40'));
  eq(r.render.buildMeta.basis, 'host-reported');
  eq(r.render.buildMeta.exact, false);
  eq(r.render.build, 'medieval-guild@v89');
  ok(r.notes.some((n) => String(n).includes('build40')));
  hook.destroy();
}

// ─────────────────────────────────────────────────────────────
// 15) DOT 최종 P0 — exact one-shot ticket generation guard (epoch · contextGeneration · pending exact identity · consumed)
//   (1) double endRender 무시(frames 1→2 금지) (2) begin→reset→old end 새 세션 오염 0
//   (3) begin→lost→restored→old end recovered 0 (4) loss/reset/stop/visibility/context 세대 변경 시 열린 ticket 즉시 무효화
//   (5) GPU cleanup은 ticket 유효성과 무관하게 1회(created===ended===deleted, deletedTwice 0)
//   (6) drawAttempted === drawSucceeded + drawFailed + interrupted 불변식(session/total)
// ─────────────────────────────────────────────────────────────
{
  // 15a) double endRender(t,{success:true}) → 두 번째 호출 무시(frames 1→2 금지) · forged/unknown ticket도 무시
  const gl = makeFakeGl({ ext: true });
  const env = makeEnv({ gl });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 5);
  let r = hook.getReport();
  eq(r.render.activeRenderFrames, 5);
  eq(r.render.drawAttempted, 5); eq(r.render.drawSucceeded, 5); eq(r.render.drawFailed, 0); eq(r.render.drawInterrupted, 0);
  ok(r.render.drawInvariant.balanced); ok(r.render.drawInvariant.totalBalanced);
  const t = hook.beginRender({ canvas: env.__canvas, gl, scenario: 'darksalt-dungeon' });
  ok(t && t.accepted === true && t.queryOwned === true);
  env.__advance(FRAME);
  hook.endRender(t, { success: true });
  r = hook.getReport();
  eq(r.render.activeRenderFrames, 6);
  eq(r.render.drawAttempted, 6); eq(r.render.drawSucceeded, 6);
  eq(r.render.ticketGuard.staleEndRenderIgnored, 0);
  const samples1 = r.frameTiming.samples;
  env.__advance(FRAME);
  hook.endRender(t, { success: true }); // 두 번째 호출 → 무시
  r = hook.getReport();
  eq(r.render.activeRenderFrames, 6, 'double endRender must not increment frames 1→2');
  eq(r.render.drawSucceeded, 6);
  eq(r.frameTiming.samples, samples1, 'double endRender must not add sample');
  eq(r.render.ticketGuard.staleEndRenderIgnored, 1);
  ok(r.render.drawInvariant.balanced); ok(r.render.drawInvariant.totalBalanced);
  // 위조/복사 ticket도 exact WeakMap 레코드가 없으므로 무시
  hook.endRender({ ...t, accepted: true }, { success: true });
  r = hook.getReport();
  eq(r.render.activeRenderFrames, 6);
  eq(r.render.ticketGuard.staleEndRenderIgnored, 2);
  eq(r.gpuTiming.activeQuery, false);
  hook.stop();
  r = hook.getReport();
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.ended);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.deleted);
  ok(gl.__state.deletedTwice === 0, 'double end must not delete query twice');
  ok(r.render.drawInvariant.balanced); ok(r.render.drawInvariant.totalBalanced);
  hook.destroy();
}
{
  // 15b) begin → reset → old end → 새 세션 오염 0 (frames===0 · samples 0) · interrupted 집계
  const gl = makeFakeGl({ ext: true });
  const env = makeEnv({ gl });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 10);
  const tOld = hook.beginRender({ canvas: env.__canvas, gl, scenario: 'darksalt-dungeon' });
  ok(tOld && tOld.accepted === true && tOld.queryOwned === true);
  eq(hook.getReport().gpuTiming.activeQuery, true);
  hook.reset();
  let r = hook.getReport();
  eq(r.render.activeRenderFrames, 0);
  eq(r.session.sessionSamples, 0);
  eq(r.render.ticketGuard.pending, false);
  eq(r.gpuTiming.activeQuery, false);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.ended);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.deleted);
  eq(r.render.drawAttempted, 0); eq(r.render.drawSucceeded, 0);
  ok(r.render.drawInvariant.balanced); ok(r.render.drawInvariant.totalBalanced);
  env.__advance(FRAME);
  hook.endRender(tOld, { success: true }); // reset 전 ticket의 늦은 end
  r = hook.getReport();
  eq(r.render.activeRenderFrames, 0, 'stale old end must not contaminate new session (frames===0)');
  eq(r.render.drawAttempted, 0); eq(r.render.drawSucceeded, 0);
  eq(r.frameTiming.samples, 0);
  eq(r.render.ticketGuard.staleEndRenderIgnored, 1);
  eq(r.render.totalDrawAttempted, 11);
  eq(r.render.totalDrawSucceeded, 10);
  eq(r.render.totalDrawInterrupted, 1);
  ok(r.render.drawInvariant.balanced); ok(r.render.drawInvariant.totalBalanced);
  ok(gl.__state.deletedTwice === 0, 'reset closed old query once');
  // 새 세션 정상 render는 다시 카운트
  runFrames(env, hook, 2);
  r = hook.getReport();
  eq(r.render.activeRenderFrames, 2);
  ok(r.render.drawInvariant.balanced); ok(r.render.drawInvariant.totalBalanced);
  hook.destroy();
}
{
  // 15c) begin → lost → restored → old end → 새 draw 없이 recovered/completed 0 (stale recovery 오판 금지)
  const gl = makeFakeGl({ ext: true });
  const env = makeEnv({ gl });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 30);
  const canvas = env.__canvas;
  const tOld = hook.beginRender({ canvas, gl, scenario: 'darksalt-dungeon' });
  ok(tOld && tOld.accepted === true && tOld.queryOwned === true);
  canvas.dispatch('webglcontextlost');
  let r = hook.getReport();
  eq(r.render.ticketGuard.pending, false);
  eq(r.render.drawInterrupted, 1);
  eq(r.gpuTiming.activeQuery, false);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.ended);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.deleted);
  env.__advance(100);
  canvas.dispatch('webglcontextrestored');
  r = hook.getReport();
  eq(r.recovery.active, 1); eq(r.recovery.completed, 0);
  eq(r.recovery.incidents[0].outcome, 'event-restored');
  env.__advance(FRAME);
  hook.endRender(tOld, { success: true }); // restore 후 old ticket 늦은 end (새 draw/end 없음)
  r = hook.getReport();
  eq(r.recovery.completed, 0, 'stale end after lost/restored must not complete recovery');
  eq(r.recovery.active, 1);
  eq(r.recovery.incidents[0].outcome, 'event-restored');
  eq(r.render.activeRenderFrames, 30);
  eq(r.render.drawSucceeded, 30);
  eq(r.render.ticketGuard.staleEndRenderIgnored, 1);
  eq(r.render.drawAttempted, 31); eq(r.render.drawInterrupted, 1);
  ok(r.render.drawInvariant.balanced); ok(r.render.drawInvariant.totalBalanced);
  ok(gl.__state.deletedTwice === 0, 'lost closed old query once');
  // 실제 새 draw 성공 endRender에서만 recovered
  const tNew = hook.beginRender({ canvas, gl, scenario: 'darksalt-dungeon' });
  hook.endRender(tNew, { success: true });
  r = hook.getReport();
  eq(r.recovery.completed, 1);
  eq(r.recovery.incidents[0].outcome, 'recovered');
  eq(r.render.activeRenderFrames, 31);
  ok(r.render.drawInvariant.balanced); ok(r.render.drawInvariant.totalBalanced);
  hook.destroy();
}
{
  // 15d) stop · visibility hidden · context 세대 변경(gl 교체) 시 열린 ticket 즉시 무효화 + GPU cleanup 1회 보장
  const gl = makeFakeGl({ ext: true });
  const env = makeEnv({ gl });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, hook, 4);
  // stop
  const t1 = hook.beginRender({ canvas: env.__canvas, gl, scenario: 'darksalt-dungeon' });
  ok(t1 && t1.queryOwned === true);
  hook.stop();
  let r = hook.getReport();
  eq(r.render.ticketGuard.pending, false);
  eq(r.render.drawInterrupted, 1);
  eq(r.gpuTiming.activeQuery, false);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.ended);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.deleted);
  ok(gl.__state.deletedTwice === 0);
  hook.endRender(t1, { success: true });
  r = hook.getReport();
  eq(r.render.activeRenderFrames, 4);
  eq(r.render.drawSucceeded, 4);
  eq(r.render.ticketGuard.staleEndRenderIgnored, 1);
  ok(r.render.drawInvariant.balanced);

  // visibility hidden
  hook.start();
  runFrames(env, hook, 1);
  const t2 = hook.beginRender({ canvas: env.__canvas, gl, scenario: 'darksalt-dungeon' });
  ok(t2 && t2.queryOwned === true);
  env.__advance(FRAME);
  env.__doc.visibilityState = 'hidden'; env.__doc.dispatch('visibilitychange');
  r = hook.getReport();
  eq(r.render.ticketGuard.pending, false);
  eq(r.render.drawInterrupted, 2);
  eq(r.gpuTiming.activeQuery, false);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.ended);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.deleted);
  hook.endRender(t2, { success: true });
  r = hook.getReport();
  eq(r.render.activeRenderFrames, 5);
  eq(r.render.ticketGuard.staleEndRenderIgnored, 2);
  ok(r.render.drawInvariant.balanced);
  env.__doc.visibilityState = 'visible'; env.__doc.dispatch('visibilitychange');
  runFrames(env, hook, 1);

  // context 세대 변경(새 GL 컨텍스트) — gl1에서 열린 t3가 새 gl2 begin으로 즉시 무효화·정리
  const gl2 = makeFakeGl({ ext: true });
  env.__canvas._gl = gl2;
  const t3 = hook.beginRender({ canvas: env.__canvas, gl, scenario: 'darksalt-dungeon' });
  ok(t3 && t3.queryOwned === true);
  const t4 = hook.beginRender({ canvas: env.__canvas, gl: gl2, scenario: 'darksalt-dungeon' });
  r = hook.getReport();
  eq(r.render.ticketGuard.pending, true);
  eq(r.render.drawInterrupted, 3);
  ok(gl.__state.created === gl.__state.deleted && gl.__state.created === gl.__state.ended, 'old gl queries cleaned once');
  ok(gl.__state.deletedTwice === 0);
  hook.endRender(t3, { success: true }); // 구 세대 ticket 늦은 end → 무시
  r = hook.getReport();
  eq(r.render.activeRenderFrames, 6);
  eq(r.render.ticketGuard.staleEndRenderIgnored, 3);
  hook.endRender(t4, { success: true });
  r = hook.getReport();
  eq(r.render.activeRenderFrames, 7);
  eq(r.render.drawAttempted, 10); eq(r.render.drawSucceeded, 7); eq(r.render.drawFailed, 0); eq(r.render.drawInterrupted, 3);
  ok(r.render.drawInvariant.balanced); ok(r.render.drawInvariant.totalBalanced);
  hook.destroy();
  r = hook.getReport();
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.ended);
  eq(r.gpuTiming.queries.created, r.gpuTiming.queries.deleted);
  ok(gl2.__state.deletedTwice === 0);
}
{
  // 15e) draw 집계 불변식 — 성공/실패/중단/중복 혼합에서 항상 attempted === succeeded + failed + interrupted
  const gl = makeFakeGl({ ext: true });
  const env = makeEnv({ gl });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  const check = (label) => {
    const r = hook.getReport();
    ok(r.render.drawInvariant.balanced, label + ' session invariant');
    ok(r.render.drawInvariant.totalBalanced, label + ' total invariant');
    eq(r.render.drawAttempted, r.render.drawSucceeded + r.render.drawFailed + r.render.drawInterrupted, label + ' exact');
  };
  runFrames(env, hook, 3);
  check('frames');
  const f1 = hook.beginRender({ canvas: env.__canvas, gl, scenario: 'darksalt-dungeon' });
  hook.endRender(f1, { success: false, error: 'draw throw' });
  check('failed');
  const s1 = hook.beginRender({ canvas: env.__canvas, gl, scenario: 'darksalt-dungeon' });
  hook.endRender(s1, { success: true });
  hook.endRender(s1, { success: true }); // double → ignored
  check('succeeded+double');
  const i1 = hook.beginRender({ canvas: env.__canvas, gl, scenario: 'darksalt-dungeon' });
  ok(i1 && i1.accepted === true);
  const i2 = hook.beginRender({ canvas: env.__canvas, gl, scenario: 'darksalt-dungeon' }); // overlap → i1 interrupted
  hook.endRender(i1, { success: true });
  hook.endRender(i2, { success: true });
  check('overlap');
  const r = hook.getReport();
  eq(r.render.drawAttempted, 7); eq(r.render.drawSucceeded, 5); eq(r.render.drawFailed, 1); eq(r.render.drawInterrupted, 1);
  hook.destroy();
  const rd = hook.getReport();
  eq(rd.render.drawAttempted, 7); eq(rd.render.drawSucceeded, 5); eq(rd.render.drawFailed, 1); eq(rd.render.drawInterrupted, 1);
  ok(rd.render.drawInvariant.balanced); ok(rd.render.drawInvariant.totalBalanced);
}

// 16) 모바일(844×390) 배지 위치 — 상단 중앙 pill 이 `장비` 버튼을 8~9px(181.3px²) 덮던 문제 보완
//     · 모바일/터치에서는 HP 바(.dg-mhud) 우측 ~ 상단 버튼 트레이(.dg-topbtns) 좌측 사이 빈 구간에 실측 배치(겹침 0)
//     · 좁은 가로 화면은 빈 구간 폭으로 pill 를 제한(border-box + 말줄임) · 데스크톱은 기존 상단 중앙 유지
//     · resize/orientationchange 즉시 재배치 · destroy 시 리스너 해제
{
  const gl = makeFakeGl({ ext: false });
  const env = makeEnv({ gl, search: '?devqa=1' });
  const winL = {};
  env.addEventListener = (t, fn) => { (winL[t] = winL[t] || []).push(fn); };
  env.removeEventListener = (t, fn) => { const a = winL[t]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } };
  env.dispatch = (t) => { for (const fn of [...(winL[t] || [])]) fn({ type: t, preventDefault() {} }); };
  let mobile = false;
  env.matchMedia = (q) => ({ matches: mobile && /max-width: 960px/.test(q) });
  const hook = installDeviceQaHook(env, { search: '?devqa=1' });
  const badge = hook.badgeElement;
  const pill = badge.children[0];
  ok(badge && pill, 'badge root/pill');
  // 데스크톱 기본: 상단 중앙 정렬
  eq(badge.style.left, '50%'); eq(badge.style.transform, 'translateX(-50%)'); eq(badge.style.textAlign, 'center');
  eq(hook.badgeLayout, 'desktop-center');
  // 실측 DOM 모의 — HP 바(6..212) · 버튼 트레이(466..838) · pill 109×23
  let hudRect = { left: 6, right: 212, top: 4, bottom: 52, width: 206, height: 48 };
  let trayRect = { left: 466, right: 838, top: 2, bottom: 29, width: 372, height: 27 };
  let pillW = 109;
  const hudEl = { getBoundingClientRect: () => hudRect };
  const trayEl = { getBoundingClientRect: () => trayRect };
  pill.getBoundingClientRect = () => ({ left: 0, right: pillW, top: 4, bottom: 27, width: pillW, height: 23 });
  badge.getBoundingClientRect = () => ({ left: 0, right: pillW, top: 4, bottom: 27, width: pillW, height: 23 });
  const origQS = env.__doc.querySelector;
  env.__doc.querySelector = (sel) => {
    if (typeof sel === 'string' && sel.includes('.dg-mhud')) return hudEl;
    if (typeof sel === 'string' && sel.includes('.dg-topbtns')) return trayEl;
    return origQS(sel);
  };
  ok((winL.resize || []).length === 1 && (winL.orientationchange || []).length === 1, 'resize/orientationchange 리스너 1개씩');
  // 844×390 모바일: 빈 구간 216..462(gap 246) 중앙 배치 → pill 285..394 · 장비(469) 겹침 0
  mobile = true;
  eq(hook.layoutBadge(), 'mobile-top-gap');
  eq(hook.badgeLayout, 'mobile-top-gap');
  eq(badge.style.left, '285px'); eq(badge.style.transform, 'none'); eq(badge.style.right, 'auto'); eq(badge.style.textAlign, 'left');
  eq(pill.style.maxWidth, '246px'); eq(pill.style.boxSizing, 'border-box'); eq(pill.style.textOverflow, 'ellipsis');
  const l1 = parseInt(badge.style.left, 10);
  ok(l1 >= hudRect.right + 4 && l1 + Math.min(pillW, 246) <= trayRect.left - 4, '844×390: HP 바·버튼 트레이와 겹침 0');
  ok(l1 + pillW < 469, '장비 버튼(469) 미침범 — 이전 181.3px² 겹침 해소');
  // 좁은 가로(667×375): 빈 구간 204..310(gap 106) < pill 109 → 구간 폭으로 제한 → 겹침 0
  hudRect = { left: 6, right: 200, top: 4, bottom: 52, width: 194, height: 48 };
  trayRect = { left: 314, right: 661, top: 2, bottom: 29, width: 347, height: 27 };
  env.dispatch('resize');
  eq(badge.style.left, '204px'); eq(pill.style.maxWidth, '106px');
  ok(parseInt(badge.style.left, 10) + 106 <= trayRect.left - 4 && parseInt(badge.style.left, 10) >= hudRect.right + 4, '667×375: 말줄임 폭 제한으로 겹침 0');
  // orientationchange → 현재 트레이 위치로 즉시 재배치
  trayRect = { left: 500, right: 838, top: 2, bottom: 29, width: 338, height: 27 };
  env.dispatch('orientationchange');
  ok(parseInt(badge.style.left, 10) + 109 <= 496, 'orientationchange 즉시 재배치');
  // 데스크톱으로 돌아오면 상단 중앙 + pill 제한 해제
  mobile = false;
  hook.layoutBadge();
  eq(badge.style.left, '50%'); eq(badge.style.transform, 'translateX(-50%)'); eq(pill.style.maxWidth, ''); eq(pill.style.boxSizing, '');
  eq(hook.badgeLayout, 'desktop-center');
  hook.destroy();
  eq((winL.resize || []).length, 0); eq((winL.orientationchange || []).length, 0);
}

// 17) 좁은 fallback 보완(DOT #8014051797) — 상단 빈 구간 gap 경계(-20/0/40/41) · safe-area · 트레이 없음 · panel viewport clamp
//     · gap ≤ 40 은 옛 fallback 처럼 원래 pill(109px)을 HP 우측에 두지 않고, HP·트레이 바로 아래 안전 공간('mobile-below-hud')에 배치 → 겹침 0
//     · gap = 41 은 기존 상단 빈 구간('mobile-top-gap') 유지 + maxWidth 41px 로 겹침 0
//     · 트레이 없는 화면은 viewport 우측 - 4px 을 우측 한계로 사용
//     · 열린 panel 은 pill 위치는 유지한 채 marginLeft 로 viewport 안 clamp, resize 시 재계산
{
  const gl = makeFakeGl({ ext: false });
  const env = makeEnv({ gl, search: '?devqa=1' });
  const winL = {};
  env.addEventListener = (t, fn) => { (winL[t] = winL[t] || []).push(fn); };
  env.removeEventListener = (t, fn) => { const a = winL[t]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } };
  env.dispatch = (t) => { for (const fn of [...(winL[t] || [])]) fn({ type: t, preventDefault() {} }); };
  env.innerWidth = 390; env.innerHeight = 844;
  env.matchMedia = (q) => ({ matches: /max-width: 960px/.test(q) });
  const hook = installDeviceQaHook(env, { search: '?devqa=1' });
  const badge = hook.badgeElement;
  const pill = badge.children[0];
  const panel = badge.children[1];
  const PILL_W = 109, PILL_H = 23;
  let hudRect = { left: 6, right: 200, top: 4, bottom: 52, width: 194, height: 48 };
  let trayRect = { left: 314, right: 386, top: 2, bottom: 29, width: 72, height: 27 };
  let hasTray = true;
  const panelW = 344;
  pill.getBoundingClientRect = () => ({ left: 0, right: PILL_W, top: 4, bottom: 27, width: PILL_W, height: PILL_H });
  badge.getBoundingClientRect = () => ({ left: 0, right: PILL_W, top: 4, bottom: 27, width: PILL_W, height: PILL_H });
  panel.getBoundingClientRect = () => ({ left: 0, right: panelW, top: 30, bottom: 300, width: panelW, height: 270 });
  const hudEl = { getBoundingClientRect: () => hudRect };
  const trayEl = { getBoundingClientRect: () => trayRect };
  const origQS = env.__doc.querySelector;
  env.__doc.querySelector = (sel) => {
    if (typeof sel === 'string' && sel.includes('.dg-mhud')) return hudEl;
    if (typeof sel === 'string' && sel.includes('.dg-topbtns')) return hasTray ? trayEl : null;
    return origQS(sel);
  };
  // style 에서 실제 pill 사각형을 계산(safe-area 0 모의: calc(...) top = 4px)
  const pillRect = () => {
    const left = parseInt(badge.style.left, 10) || 0;
    const maxW = pill.style.maxWidth ? parseInt(pill.style.maxWidth, 10) : PILL_W;
    const w = Math.min(PILL_W, maxW);
    const t = String(badge.style.top || '');
    const top = t.endsWith('px') ? parseInt(t, 10) : 4;
    return { left, right: left + w, top, bottom: top + PILL_H, width: w, height: PILL_H };
  };
  const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const inViewport = (r) => r.left >= 0 && r.right <= env.innerWidth;
  const setTrayLeft = (left) => { trayRect = { left, right: 386, top: 2, bottom: 29, width: 386 - left, height: 27 }; };
  // ① gap 경계: leftLimit = hud.right(200) + 4 = 204 · rightLimit = tray.left - 4
  //   gap=-20 → tray.left 188, gap=0 → 208, gap=40 → 248 : 모두 'mobile-below-hud' + 겹침 0
  for (const [ho, trayLeft] of [['-20', 188], ['0', 208], ['40', 248]]) {
    setTrayLeft(trayLeft);
    eq(hook.layoutBadge(), 'mobile-below-hud', 'gap ' + ho + ' → mobile-below-hud');
    eq(badge.style.left, '4px');
    eq(badge.style.top, '56px'); // max(hud.bottom 52, tray.bottom 29) + 4
    eq(pill.style.maxWidth, '382px'); // 390 - 8
    const pr = pillRect();
    ok(!overlaps(pr, hudRect), 'gap ' + ho + ': HP 바와 겹침 0');
    ok(!overlaps(pr, trayRect), 'gap ' + ho + ': 트레이와 겹침 0');
    ok(inViewport(pr), 'gap ' + ho + ': viewport 안');
    ok(pr.right <= env.innerWidth - 4, 'gap ' + ho + ': 우측 여유 4px');
  }
  // ② gap=41 → 기존 상단 빈 구간 유지(축약 pill 41px), 겹침 0 · top 원복
  setTrayLeft(249);
  eq(hook.layoutBadge(), 'mobile-top-gap', 'gap 41 → mobile-top-gap');
  eq(pill.style.maxWidth, '41px'); eq(badge.style.left, '204px');
  eq(badge.style.top, 'calc(env(safe-area-inset-top, 0px) + 4px)');
  {
    const pr = pillRect();
    eq(pr.left, 204); eq(pr.right, 245); eq(pr.right, trayRect.left - 4);
    ok(!overlaps(pr, hudRect) && !overlaps(pr, trayRect), 'gap 41: 겹침 0');
    ok(inViewport(pr), 'gap 41: viewport 안');
  }
  // ③ safe-area(safe inset 44px): rect bottom 이 44px 내려가도 fallback 은 실측 bottom + 4 아래에 배치
  hudRect = { left: 6, right: 200, top: 48, bottom: 96, width: 194, height: 48 };
  setTrayLeft(248); trayRect = { ...trayRect, top: 46, bottom: 73 };
  eq(hook.layoutBadge(), 'mobile-below-hud', 'safe-area gap 40 → below');
  eq(badge.style.top, '100px'); // max(96, 73) + 4
  {
    const pr = pillRect();
    ok(!overlaps(pr, hudRect) && !overlaps(pr, trayRect), 'safe-area: 겹침 0');
    ok(pr.top >= hudRect.bottom + 4 && pr.top >= trayRect.bottom + 4, 'safe-area: HP·트레이 아래 안전 공간');
  }
  // ④ 트레이 없는 화면: 우측 한계 = viewport 우측 - 4
  hudRect = { left: 6, right: 200, top: 4, bottom: 52, width: 194, height: 48 };
  hasTray = false;
  eq(hook.layoutBadge(), 'mobile-top-gap', '트레이 없음(390): viewport 우측 기준 top-gap');
  eq(pill.style.maxWidth, '182px'); eq(badge.style.left, '241px'); // 204 + (182-109)/2 = 240.5 → 241
  {
    const pr = pillRect();
    eq(pr.right, 350); ok(!overlaps(pr, hudRect), '트레이 없음: HP와 겹침 0');
    ok(inViewport(pr) && pr.right <= env.innerWidth - 4, '트레이 없음: viewport 안');
  }
  // 트레이 없음 + HP 바가 넓은 좁은 화면(gap = 386-354 = 32 ≤ 40) → 아래 안전 공간
  hudRect = { left: 6, right: 350, top: 4, bottom: 52, width: 344, height: 48 };
  eq(hook.layoutBadge(), 'mobile-below-hud', '트레이 없음 + 좁은 gap 32 → below');
  eq(badge.style.top, '56px'); eq(badge.style.left, '4px');
  {
    const pr = pillRect();
    ok(!overlaps(pr, hudRect) && inViewport(pr), '트레이 없음 좁은: 겹침 0 · viewport 안');
  }
  // ⑤ 열린 panel viewport clamp: 390px portrait · base left 241 · panel 344px → panel 만 왼쪽으로
  hudRect = { left: 6, right: 200, top: 4, bottom: 52, width: 194, height: 48 };
  hasTray = false;
  eq(hook.layoutBadge(), 'mobile-top-gap'); eq(badge.style.left, '241px');
  hook.toggleBadgePanel();
  eq(hook.badgeOpen, true); eq(panel.style.display, 'block');
  eq(badge.style.left, '241px'); // pill 위치는 그대로
  eq(panel.style.marginLeft, '-199px'); // fitLeft = 390-344-4 = 42 → 42-241
  {
    const pl = parseInt(badge.style.left, 10) + parseInt(panel.style.marginLeft || '0', 10);
    ok(pl >= 4, 'panel visual left ≥ 4'); ok(pl + panelW <= env.innerWidth - 4, 'panel visual right ≤ viewport - 4');
    eq(pl + panelW, 386);
  }
  // panel 열린 채 리사이즈: 844px → clamp 불필요(marginLeft 원복)
  env.innerWidth = 844; env.innerHeight = 390;
  env.dispatch('resize');
  eq(hook.badgeLayout, 'mobile-top-gap'); eq(badge.style.left, '468px'); // 204 + (636-109)/2 = 467.5 → 468
  eq(panel.style.marginLeft, '');
  {
    const pl = parseInt(badge.style.left, 10);
    ok(pl + panelW <= env.innerWidth - 4, '844: panel viewport 안');
  }
  // 다시 390px 로 리사이즈 → clamp 재적용
  env.innerWidth = 390; env.innerHeight = 844;
  env.dispatch('resize');
  eq(panel.style.marginLeft, '-199px');
  {
    const pl = parseInt(badge.style.left, 10) + parseInt(panel.style.marginLeft || '0', 10);
    ok(pl >= 4 && pl + panelW <= env.innerWidth - 4, '390 복귀: panel viewport 안');
  }
  // panel 닫으면 marginLeft 원복 · pill 위치 유지
  hook.toggleBadgePanel();
  eq(hook.badgeOpen, false); eq(panel.style.marginLeft, ''); eq(badge.style.left, '241px');
  hook.destroy();
}

console.log('Device QA hook v1 QA ' + checks + ' PASS');
