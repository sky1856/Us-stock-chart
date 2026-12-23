// test_device_qa_hook_v1.mjs — 《다크 솔트》 실기기 검증(Device QA) 옵트인 훅 v1 QA
// 실행: node --experimental-detect-module medieval-guild/qa/test_device_qa_hook_v1.mjs
//
//  · ?devqa=1 OFF → zero-hook(전역·리스너·rAF·배지 아무 것도 만들지 않음) · main.js 옵트인 게이트 정적 확인
//  · ON → rAF 프레임 간격(#609) · 정책 게이트(#611/#608) 분류 · JSON/복사/다운로드 · 배지 토글
//  · GPU: EXT_disjoint_timer_query_webgl2 지원/미지원(정직한 false) · #612 정렬 · GPU_DISJOINT_EXT 무효화·pending 리셋·gap
//  · WebGL context lost/restored → #614 토큰 결속 복구 증거(고유·단조 ID, 타임아웃) · visibility/스톨 갭
//  · #613 누적 메모리 추세(지원/미지원, 상승 감지, no-suspect ≠ leak-free)
//  · throw 격리(깨진 DOM/GL/memory/clipboard도 게임으로 던지지 않음) · 신뢰 manifest 동결(URL limit 주입 불가)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  isDevQaRequested, installDeviceQaHook, createDeviceQaHook,
  DEVQA_TRUSTED_POLICY, DEVQA_TIMING, DEVQA_MODULES, DEVQA_HOOK_ID, DEVQA_HOOK_VERSION, DEVQA_REPORT_SCHEMA,
} from '../src/dungeon/device_qa_hook_v1.js';

let checks = 0;
const eq = (a, b, msg) => { assert.equal(a, b, msg); checks++; };
const ok = (v, msg) => { assert.ok(v, msg); checks++; };
const near = (a, b, eps, msg) => { assert.ok(typeof a === 'number' && Math.abs(a - b) <= eps, (msg || '') + ' expected ~' + b + ' got ' + a); checks++; };

const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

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
    this.width = 390; this.height = 844;
  }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  removeEventListener(t, fn) { const a = this.listeners[t]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } }
  dispatch(t, ev = {}) { for (const fn of [...(this.listeners[t] || [])]) fn({ type: t, preventDefault() {}, ...ev }); }
  getContext(type) { return type === 'webgl2' ? this._gl : null; }
  getBoundingClientRect() { return { width: 390, height: 844 }; }
}

function makeFakeGl(opts = {}) {
  const EXT = {
    TIME_ELAPSED_EXT: 0x88BF, QUERY_RESULT: 0x8866, QUERY_RESULT_AVAILABLE: 0x8867, GPU_DISJOINT_EXT: 0x8FBB,
    UNMASKED_VENDOR_WEBGL: 0x9245, UNMASKED_RENDERER_WEBGL: 0x9246,
  };
  const state = {
    hasExt: opts.ext !== false, disjoint: !!opts.disjoint, available: opts.available !== false,
    resultNs: (opts.resultMs == null ? 8.5 : opts.resultMs) * 1e6,
    created: 0, begun: 0, ended: 0, deleted: 0, active: null,
    renderer: opts.renderer == null ? 'Apple GPU' : opts.renderer, vendor: opts.vendor == null ? 'Apple Inc.' : opts.vendor,
  };
  const gl = {
    __state: state,
    getExtension(name) {
      if (name === 'EXT_disjoint_timer_query_webgl2') return state.hasExt ? EXT : null;
      if (name === 'WEBGL_debug_renderer_info') return { UNMASKED_VENDOR_WEBGL: EXT.UNMASKED_VENDOR_WEBGL, UNMASKED_RENDERER_WEBGL: EXT.UNMASKED_RENDERER_WEBGL };
      return null;
    },
    createQuery() { state.created += 1; return { id: state.created, resultNs: state.resultNs }; },
    beginQuery(target, q) { state.begun += 1; state.active = q; },
    endQuery() { state.ended += 1; if (state.active) { state.active.ended = true; state.active = null; } },
    getQueryParameter(q, p) {
      if (p === EXT.QUERY_RESULT_AVAILABLE) return state.available;
      if (p === EXT.QUERY_RESULT) { if (!state.available) throw new Error('query not available'); return q.resultNs; }
      throw new Error('bad param');
    },
    getParameter(p) {
      if (p === EXT.GPU_DISJOINT_EXT) return state.disjoint;
      if (p === EXT.UNMASKED_VENDOR_WEBGL) return state.vendor;
      if (p === EXT.UNMASKED_RENDERER_WEBGL) return state.renderer;
      return null;
    },
    deleteQuery() { state.deleted += 1; },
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
    querySelector(sel) { if (sel === 'canvas') { for (const el of elements.values()) if (el instanceof FakeCanvas) return el; } return null; },
    createElement(tag) { const n = makeNode(tag); created.push(n); return n; },
    execCommand() { return false; },
  };
  env.document = doc; env.__doc = doc; env.__elements = elements; env.__created = created; env.__docListeners = docListeners;
  if (opts.canvas !== false) {
    const c = new FakeCanvas(opts.canvasId || 'dungeonCanvas', opts.gl || null);
    elements.set(c.id, c); env.__canvas = c;
  }
  if (opts.withWorld) { const w = new FakeCanvas('world', opts.worldGl || null); elements.set('world', w); env.__world = w; }
  env.__makeCanvas = (id, gl) => { const c = new FakeCanvas(id, gl); elements.set(id, c); return c; };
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

function runFrames(env, n, dtMs = 1000 / 60) {
  for (let i = 0; i < n; i++) { env.__advance(dtMs); env.__raf.step(); }
}

// ─────────────────────────────────────────────────────────────
// 1) gates & OFF zero-hook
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
}

// ─────────────────────────────────────────────────────────────
// 2) ON: rAF 프레임 통계(#609) · 정책 게이트(#611/#608) · 배지 · JSON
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

  // 짧은 세션 = incomplete (duration 부족)
  runFrames(env, 60);
  let rep = hook.getReport();
  eq(rep.frameTiming.samples, 59);
  eq(rep.classification.status, 'incomplete');
  eq(rep.hostReported, true); eq(rep.attested, false);
  eq(rep.classification.attested, false); eq(rep.evidenceClassification.attested, false);

  // 950 프레임 ≈ 15.8s @60fps → reported-pass
  runFrames(env, 890);
  rep = hook.getReport();
  eq(rep.frameTiming.samples, 949);
  near(rep.frameTiming.meanFps, 60, 0.05, 'meanFps');
  near(rep.frameTiming.low1Fps, 60, 0.05, 'low1Fps');
  near(rep.frameTiming.p95Ms, 1000 / 60, 0.05, 'p95');
  near(rep.frameTiming.p99Ms, 1000 / 60, 0.05, 'p99');
  near(rep.frameTiming.maxMs, 1000 / 60, 0.05, 'max');
  eq(rep.frameTiming.frameDrops, 0);
  eq(rep.classification.status, 'reported-pass');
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
  for (let i = 0; i < 20; i++) { env.__advance(40); env.__raf.step(); }
  runFrames(env, 40);
  rep = hook.getReport();
  eq(rep.frameTiming.samples, 1009);
  eq(rep.frameTiming.frameDrops, 20);
  eq(rep.frameTiming.overBudget, 20);
  eq(rep.frameTiming.severeDrops, 20);
  near(rep.frameTiming.p99Ms, 40, 0.01, 'p99 slow');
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
  ok(Array.isArray(parsed.notes) && parsed.notes.length >= 5);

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
// 3) emulated/unknown 분류 honest · 짧은 세션 incomplete
// ─────────────────────────────────────────────────────────────
{
  const envEmu = makeEnv({ gl: makeFakeGl({ ext: false }), ua: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36', touch: 0 });
  const hEmu = installDeviceQaHook(envEmu, { search: '?devqa=1', badge: false });
  runFrames(envEmu, 950);
  let r = hEmu.getReport();
  eq(r.device.source, 'emulated');
  eq(r.device.physicalDeviceHostReported, false);
  eq(r.classification.status, 'incomplete');
  eq(r.classification.attested, false);
  hEmu.destroy();

  const envUnk = makeEnv({ gl: makeFakeGl({ ext: false }), ua: '', touch: 0 });
  const hUnk = installDeviceQaHook(envUnk, { search: '?devqa=1', badge: false });
  runFrames(envUnk, 30);
  r = hUnk.getReport();
  eq(r.device.source, 'unknown');
  eq(r.classification.status, 'incomplete');
  hUnk.destroy();

  // 데스크톱(비헤드리스·하드웨어 렌더러)은 host-reported physical-device
  const envDesk = makeEnv({ gl: makeFakeGl({ ext: false, renderer: 'ANGLE (NVIDIA GeForce RTX 3060)', vendor: 'Google Inc.' }), ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', touch: 0, platform: 'Win32' });
  const hDesk = installDeviceQaHook(envDesk, { search: '?devqa=1', badge: false });
  runFrames(envDesk, 10);
  r = hDesk.getReport();
  eq(r.device.source, 'physical-device');
  eq(r.device.deviceClass, 'desktop');
  eq(r.device.basis, 'host-reported'); eq(r.device.attested, false);
  hDesk.destroy();
}

// ─────────────────────────────────────────────────────────────
// 4) visibility 갭 · 스톨 갭
// ─────────────────────────────────────────────────────────────
{
  const env = makeEnv({ gl: makeFakeGl({ ext: false }) });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, 120); // count 119
  eq(hook.getReport().frameTiming.samples, 119);
  env.__doc.visibilityState = 'hidden'; env.__doc.dispatch('visibilitychange');
  eq(env.__raf.pending(), 0); // 샘플러 취소
  let r = hook.getReport();
  eq(r.frameTiming.samples, 0); // 구간 플러시
  eq(r.frameTiming.gaps.visibilityHidden, 1);
  eq(r.frameTiming.session.samples, 119);
  env.__advance(5000); // 숨김 5초 동안 rAF 없음
  eq(env.__raf.pending(), 0);
  env.__doc.visibilityState = 'visible'; env.__doc.dispatch('visibilitychange');
  eq(env.__raf.pending(), 1);
  runFrames(env, 60);
  r = hook.getReport();
  eq(r.frameTiming.samples, 59);
  eq(r.frameTiming.gaps.visibilityHidden, 1);
  eq(r.frameTiming.gaps.visibilityResume, 1);
  ok(r.frameTiming.session.samples >= 119 + 59);
  ok(r.frameTiming.session.coverage > 0.95); // 숨김 시간은 관측 벽시계에서 제외
  // 스톨 갭(>1000ms 한 프레임): 큰 간격을 프레임으로 기록하지 않고 구간 리셋+갭 집계
  env.__advance(1500); env.__raf.step();
  r = hook.getReport();
  eq(r.frameTiming.samples, 0);
  eq(r.frameTiming.gaps.stallGaps, 1);
  ok(r.frameTiming.gaps.wallGapMs >= 1500);
  runFrames(env, 30);
  r = hook.getReport();
  eq(r.frameTiming.samples, 30); // 스톨 틱은 프레임으로 기록하지 않고, 다음 30프레임부터 새 구간
  hook.destroy();
}

// ─────────────────────────────────────────────────────────────
// 5) GPU 타이밍 지원(#612) · 지연 결과 unknown · DISJOINT 무효화/pending 리셋/gap
// ─────────────────────────────────────────────────────────────
{
  const gl = makeFakeGl({ ext: true, available: true, resultMs: 8.5 });
  const env = makeEnv({ gl });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, 80);
  let r = hook.getReport();
  eq(r.gpuTiming.supported, true);
  eq(r.gpuTiming.source, 'EXT_disjoint_timer_query_webgl2');
  eq(r.gpuTiming.glContextFound, true);
  ok(r.gpuTiming.resolved > 50);
  eq(r.gpuTiming.unknown, 0);
  near(r.gpuTiming.meanMs, 8.5, 0.01, 'gpu mean');
  near(r.gpuTiming.p95Ms, 8.5, 0.01, 'gpu p95');
  near(r.gpuTiming.maxMs, 8.5, 0.01, 'gpu max');
  eq(r.metrics.find((m) => m.id === 'gpuMeanMs').value, 8.5);
  eq(r.metrics.find((m) => m.id === 'gpuMeanMs').pass, true);
  ok(gl.__state.begun > 0 && gl.__state.ended > 0 && gl.__state.deleted > 0);
  ok(r.gpuTiming.pendingNow <= DEVQA_TIMING.gpuDeadlineFrames + 1);

  // 결과 지연 → 마감 초과 unknown(추정값 없음)
  const resolvedBefore = r.gpuTiming.resolved;
  gl.__state.available = false;
  runFrames(env, 20);
  gl.__state.available = true;
  runFrames(env, 30);
  r = hook.getReport();
  ok(r.gpuTiming.unknown >= 8, 'unknown after deadline: ' + r.gpuTiming.unknown);
  ok(r.gpuTiming.resolved > resolvedBefore);

  // pending 누적 후 DISJOINT → 구간 무효화·pending 리셋·gap
  gl.__state.available = false;
  runFrames(env, 5);
  const before = hook.getReport();
  ok(before.gpuTiming.pendingNow >= 3, 'pending before disjoint: ' + before.gpuTiming.pendingNow);
  const samplesBefore = before.frameTiming.samples;
  gl.__state.disjoint = true;
  runFrames(env, 1);
  let after = hook.getReport();
  eq(after.gpuTiming.disjointEvents, 1);
  ok(after.gpuTiming.invalidatedPending >= 3, 'invalidatedPending: ' + after.gpuTiming.invalidatedPending);
  eq(after.gpuTiming.pendingResets, 1);
  eq(after.frameTiming.gaps.gpuDisjoint, 1);
  eq(after.gpuTiming.pendingNow, 0);
  eq(after.frameTiming.samples, samplesBefore + 1); // 프레임 통계 구간은 계속
  gl.__state.disjoint = false; gl.__state.available = true;
  const resolvedAfterDisjoint = after.gpuTiming.resolved;
  runFrames(env, 50);
  after = hook.getReport();
  ok(after.gpuTiming.resolved >= resolvedAfterDisjoint + 25, 'resume resolved: ' + after.gpuTiming.resolved);
  eq(after.gpuTiming.disjointEvents, 1);
  near(after.gpuTiming.meanMs, 8.5, 0.01, 'gpu mean after resume');
  // 유지 창(600) 초과 후에도 합계·평균이 틀어지지 않는다
  runFrames(env, 650);
  after = hook.getReport();
  near(after.gpuTiming.meanMs, 8.5, 0.01, 'gpu mean after window cap');
  near(after.gpuTiming.maxMs, 8.5, 0.01, 'gpu max after window cap');
  ok(after.gpuTiming.samples > 600);
  hook.destroy();
}

// ─────────────────────────────────────────────────────────────
// 6) WebGL context lost/restored (#614) — 고유·단조 토큰, 복구/타임아웃, 리셋 후 재사용 금지
// ─────────────────────────────────────────────────────────────
{
  const env = makeEnv({ gl: makeFakeGl({ ext: false }) });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  runFrames(env, 60);
  const canvas = env.__canvas;
  canvas.dispatch('webglcontextlost');
  let r = hook.getReport();
  eq(r.recovery.active, 1); eq(r.recovery.contextLostEvents, 1);
  eq(r.frameTiming.samples, 0); // 손실 시 구간 무효화
  let id1 = r.recovery.incidents[0].id;
  ok(id1.startsWith('glctx-e1-i1'));
  eq(r.recovery.incidents[0].outcome, 'active');
  // 중복 lost 이벤트는 같은 incident 유지
  canvas.dispatch('webglcontextlost');
  r = hook.getReport();
  eq(r.recovery.active, 1); eq(r.recovery.duplicateLostEvents, 1);
  eq(r.recovery.incidents.length, 1);
  // 손실 중 틱은 프레임을 기록하지 않는다
  runFrames(env, 60); // ~1s
  eq(hook.getReport().frameTiming.samples, 0);
  env.__advance(1000); // 총 ~2s < 5000ms
  canvas.dispatch('webglcontextrestored');
  r = hook.getReport();
  eq(r.recovery.active, 0); eq(r.recovery.completed, 1); eq(r.recovery.status, 'recovery-observed');
  eq(r.recovery.contextRestoredEvents, 1);
  eq(r.recovery.incidents[0].outcome, 'recovered');
  ok(r.recovery.incidents[0].elapsedMs >= 1500 && r.recovery.incidents[0].elapsedMs < 5000);
  // 복구 후 프레임 재개
  runFrames(env, 30);
  ok(hook.getReport().frameTiming.samples >= 29);

  // 두 번째 incident: lost 후 예산 초과 → 틱에서 타임아웃
  canvas.dispatch('webglcontextlost');
  r = hook.getReport();
  const id2 = r.recovery.incidents[1].id;
  ok(id2.startsWith('glctx-e1-i2') && id2 !== id1);
  ok(r.recovery.active === 1);
  runFrames(env, 320); // 5.33s > 5s
  r = hook.getReport();
  eq(r.recovery.active, 0); eq(r.recovery.timedOut, 1); eq(r.recovery.status, 'failure-observed');
  eq(r.recovery.incidents[1].outcome, 'timeout');
  eq(r.recovery.incidents[1].elapsedMs, DEVQA_TIMING.recoveryBudgetMs);
  // 타임아웃 후 늦은 복구
  canvas.dispatch('webglcontextrestored');
  r = hook.getReport();
  eq(r.recovery.contextRestoredEvents, 2);
  eq(r.recovery.lateRestore, 1);
  eq(r.recovery.active, 0);

  // reset → epoch 증가, incident seq는 계속 단조 증가(재사용 금지)
  hook.reset();
  canvas.dispatch('webglcontextlost');
  r = hook.getReport();
  const id3 = r.recovery.incidents[0].id;
  ok(id3.startsWith('glctx-e2-i3') && id3 !== id1 && id3 !== id2);
  canvas.dispatch('webglcontextrestored');
  r = hook.getReport();
  eq(r.recovery.status, 'recovery-observed');
  eq(r.recovery.completed, 1);
  eq(r.session.epoch, 2);

  // 경과 예산을 넘긴 late restore(활성 토큰 없음 경로)
  canvas.dispatch('webglcontextlost');
  runFrames(env, 320); // 타임아웃
  canvas.dispatch('webglcontextrestored');
  r = hook.getReport();
  eq(r.recovery.timedOut, 1); ok(r.recovery.lateRestore >= 1);
  eq(r.recovery.status, 'failure-observed');
  hook.destroy();
}

// ─────────────────────────────────────────────────────────────
// 7) 메모리 추세(#613) — 미지원 정직 · 상수 no-trend(≠ leak-free) · 상승 suspect
// ─────────────────────────────────────────────────────────────
{
  // 7a) 미지원(iOS Safari 등)
  const envNo = makeEnv({ gl: makeFakeGl({ ext: false }) });
  const hNo = installDeviceQaHook(envNo, { search: '?devqa=1', badge: false });
  runFrames(envNo, 200);
  let r = hNo.getReport();
  eq(r.memory.supported, false); eq(r.memory.source, null);
  eq(r.memory.leakFreeCertified, false); eq(r.memory.evidence, null);
  ok(r.memory.note.includes('≠'));
  hNo.destroy();

  // 7b) 상수 힙 → no-suspect-observed (하지만 leak-free 증명 아님)
  const envConst = makeEnv({ gl: makeFakeGl({ ext: false }) });
  Object.defineProperty(envConst.performance, 'memory', { get() { return { usedJSHeapSize: 40_000_000 }; } });
  const hConst = installDeviceQaHook(envConst, { search: '?devqa=1', badge: false });
  runFrames(envConst, 2450); // ~40.8s → 21 cycles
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

  // 7c) 선형 상승 힙 → suspect → 정책 optional metric fail → classification fail
  const envGrow = makeEnv({ gl: makeFakeGl({ ext: false }) });
  Object.defineProperty(envGrow.performance, 'memory', {
    get() { return { usedJSHeapSize: 40_000_000 + Math.floor(envGrow.__getNow() / DEVQA_TIMING.memoryCycleMs) * 4_000_000 }; },
  });
  const hGrow = installDeviceQaHook(envGrow, { search: '?devqa=1', badge: false });
  runFrames(envGrow, 2450);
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
// 8) throw 격리 — 깨진 DOM/GL/memory/clipboard도 게임으로 던지지 않는다
// ─────────────────────────────────────────────────────────────
{
  // 깨진 DOM(getElementById throws)
  const env1 = makeEnv({ gl: makeFakeGl() });
  env1.__doc.getElementById = () => { throw new Error('dom boom'); };
  let h1 = null;
  assert.doesNotThrow(() => { h1 = installDeviceQaHook(env1, { search: '?devqa=1' }); }); checks++;
  ok(!!h1);
  assert.doesNotThrow(() => runFrames(env1, 20)); checks++;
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
  assert.doesNotThrow(() => runFrames(env2, 60)); checks++;
  let r2 = h2.getReport();
  eq(r2.gpuTiming.supported, false);
  eq(r2.gpuTiming.glContextFound, true);
  ok(r2.lastHookError === null || typeof r2.lastHookError === 'string');
  ok(r2.classification.status === 'incomplete' || r2.classification.status === 'invalid');
  // memory getter throws
  Object.defineProperty(env2.performance, 'memory', { get() { throw new Error('mem boom'); } });
  assert.doesNotThrow(() => runFrames(env2, 150)); checks++;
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
// 9) 동적 던전 캔버스 발견 — #world만 있다가 #dungeonCanvas 생성 후 GPU/컨텍스트 연결
// ─────────────────────────────────────────────────────────────
{
  const env = makeEnv({ gl: null, canvas: false, withWorld: true, worldGl: null });
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false });
  let r = hook.getReport();
  eq(r.gpuTiming.glContextFound, false);
  const gl = makeFakeGl({ ext: true, resultMs: 6 });
  const dg = env.__makeCanvas('dungeonCanvas', gl);
  runFrames(env, 31); // 30프레임마다 재발견
  r = hook.getReport();
  eq(r.gpuTiming.glContextFound, true);
  eq(r.gpuTiming.supported, true);
  eq(dg.listeners.webglcontextlost.length, 1);
  runFrames(env, 40);
  r = hook.getReport();
  ok(r.gpuTiming.resolved > 10, 'resolved after dynamic canvas: ' + r.gpuTiming.resolved);
  near(r.gpuTiming.meanMs, 6, 0.01);
  hook.destroy();
  eq(dg.listeners.webglcontextlost.length, 0);
}

console.log('Device QA hook v1 QA ' + checks + ' PASS');
