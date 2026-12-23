// device_qa_hook_v1.js — 《다크 솔트》 실기기 검증(Device QA) 독립 옵트인 훅 v1
// ASTRA Device QA v1 코어(#608·#609·#611·#612·#613·#614)를 있는 그대로 import 해 어댑트한다.
//
//  · 진입: `?devqa=1`(main.js 옵트인 블록) 또는 콘솔
//          `await import('./src/dungeon/device_qa_hook_v1.js').then(m => m.installDeviceQaHook(globalThis, { force: true }))`
//  · 기본 OFF: 이 모듈이 로드·설치되지 않으면 훅·리스너·전역·배지 어느 것도 만들지 않는다(게임/UI 무영향).
//  · 호스트 계약:
//      - #608 manifest 자가 선언 금지 — 임계값·필수 metric은 이 소스의 동결된 신뢰 manifest(DEVQA_TRUSTED_POLICY)에서만 온다.
//        URL·localStorage·증거 데이터는 어떤 limit도 공급하지 못한다.
//      - #611 trusted policy gate(#611)로 분류하고, physical-device는 host-reported 추정(attested:false)임을 명시한다.
//      - #612 EXT_disjoint_timer_query_webgl2 — GPU_DISJOINT_EXT 발생 시 구간 무효화·pending 리셋·gap 집계.
//      - #607/#614 incident token은 epoch+단조 증가 seq로 고유(세션·리셋 내 재사용 금지).
//      - #613 no-suspect-observed ≠ leak-free — 누수 없음의 증명이 아니다.
//      - 최종 분류 상태는 'reported-pass' | 'incomplete' | 'fail' | 'invalid' (attested 항상 false).

import { MODULE_ID as EVIDENCE_MODULE_ID, evaluateDeviceEvidence } from './astra_device_qa_evidence_v1.mjs';
import { MODULE_ID as FRAME_STATS_MODULE_ID, createDeviceFrameStats } from './astra_device_frame_stats_v1.mjs';
import { MODULE_ID as POLICY_MODULE_ID, createDeviceQaPolicy } from './astra_device_qa_policy_v1.mjs';
import { MODULE_ID as TIMING_ALIGN_MODULE_ID, createDeviceTimingAlign } from './astra_device_timing_align_v1.mjs';
import { MODULE_ID as MEMORY_TREND_MODULE_ID, createMemoryTrend } from './astra_memory_trend_v1.mjs';
import { MODULE_ID as MEMORY_EVIDENCE_MODULE_ID, createDeviceMemoryEvidence } from './astra_device_memory_evidence_v1.mjs';
import { MODULE_ID as RECOVERY_EVIDENCE_MODULE_ID, createDeviceRecoveryEvidence } from './astra_device_recovery_evidence_v1.mjs';

export const DEVQA_HOOK_ID = 'darksalt_device_qa_hook_v1';
export const DEVQA_HOOK_VERSION = '1.0.0';
export const DEVQA_REPORT_SCHEMA = 'darksalt.devqa.report.v1';

export const DEVQA_MODULES = Object.freeze({
  evidence: EVIDENCE_MODULE_ID,             // #608
  frameStats: FRAME_STATS_MODULE_ID,         // #609
  policy: POLICY_MODULE_ID,                  // #611
  timingAlign: TIMING_ALIGN_MODULE_ID,       // #612
  memoryTrend: MEMORY_TREND_MODULE_ID,       // #598 (trend status for #613)
  memoryEvidence: MEMORY_EVIDENCE_MODULE_ID, // #613
  recoveryEvidence: RECOVERY_EVIDENCE_MODULE_ID, // #614
});

export const DEVQA_TIMING = Object.freeze({
  // 60Hz 예산 + 0.5ms 계측 허용 오차(16.6667 vs 16.67 반올림으로 정상 60fps를 드롭으로 오인하지 않게).
  frameBudgetMs: 1000 / 60 + 0.5,
  frameCapacity: 3600,     // ~60s @60fps 링 버퍼(정책 minDuration 15s·120Hz 30s 이상 커버)
  gpuCapacity: 120,
  gpuDeadlineFrames: 8,
  recoveryCapacity: 16,
  recoveryBudgetMs: 5000,
  gapThresholdMs: 1000,        // 이보다 긴 rAF 공백은 탭 스로틀/정지 갭으로 보고 구간을 끊는다.
  memoryCycleMs: 2000,
  memoryBlockSize: 5,
  memoryMinGrowthBytes: 1024 * 1024,
  memoryRequiredGrowthBlocks: 3,
  memoryWindow: Object.freeze({ blockCount: 8, minNetGrowth: 2 * 1024 * 1024, minRises: 4 }),
});

// 신뢰된 정책 manifest — 이 소스에 동결되어 있다. 증거/URL이 limit을 공급하지 못한다.
export const DEVQA_TRUSTED_POLICY = Object.freeze({
  id: 'darksalt-devqa-policy-v1',
  scenario: 'darksalt-play',
  minDurationMs: 15000,
  minSamples: 240,
  minCoverage: 0.8,
  metrics: Object.freeze([
    Object.freeze({ id: 'meanFps', unit: 'fps', direction: 'min', limit: 30, required: true }),
    Object.freeze({ id: 'p95FrameMs', unit: 'ms', direction: 'max', limit: 50, required: true }),
    Object.freeze({ id: 'p99FrameMs', unit: 'ms', direction: 'max', limit: 100, required: false }),
    Object.freeze({ id: 'overBudgetRatio', unit: 'ratio', direction: 'max', limit: 0.1, required: false }),
    Object.freeze({ id: 'gpuMeanMs', unit: 'ms', direction: 'max', limit: 33.4, required: false }),
    Object.freeze({ id: 'memorySuspectBlocks', unit: 'count', direction: 'max', limit: 0, required: false }),
  ]),
});

const MEMORY_METRIC_ID = 'jsHeapUsedBytes';
const GPU_EXT_NAME = 'EXT_disjoint_timer_query_webgl2';
const round = (x, d = 2) => { if (typeof x !== 'number' || !Number.isFinite(x)) return null; const p = 10 ** d; return Math.round(x * p) / p; };
const errText = (e) => String((e && e.message) || e || 'error').slice(0, 200);

export function isDevQaRequested(search) {
  try {
    return new URLSearchParams(String(search == null ? '' : search)).get('devqa') === '1';
  } catch {
    return false;
  }
}

function makeZeroGaps() {
  return {
    visibilityHidden: 0,
    visibilityResume: 0,
    wallGapMs: 0,
    stallGaps: 0,
    contextLost: 0,
    contextRestored: 0,
    lateRestore: 0,
    gpuDisjoint: 0,
    gpuContextSwitches: 0,
    segmentResets: 0,
  };
}

/**
 * 코어 훅 생성. 브라우저에서는 installDeviceQaHook()을 쓰고, Node QA는 목 env를 여기에 주입한다.
 * @param {object} env 전역(window/globalThis 대응) — performance·navigator·document·requestAnimationFrame 등
 * @param {{doc?:object, badge?:boolean, autoStart?:boolean}} [options]
 */
export function createDeviceQaHook(env = globalThis, options = {}) {
  const E = env || {};
  const win = E.window || E;
  const doc = options.doc !== undefined ? options.doc : (E.document || null);
  const nav = E.navigator || (win && win.navigator) || {};
  const perf = E.performance || (win && win.performance) || null;
  const rafFn = (win && typeof win.requestAnimationFrame === 'function') ? win.requestAnimationFrame.bind(win) : null;
  const cafFn = (win && typeof win.cancelAnimationFrame === 'function') ? win.cancelAnimationFrame.bind(win) : null;
  const T = DEVQA_TIMING;
  const manifest = DEVQA_TRUSTED_POLICY;

  // ── 영속 상태 (리셋으로 재사용 금지) ──
  let epoch = 0, sessionSeq = 0, incidentSeq = 0;
  let destroyed = false, running = false, started = false;
  let suspendedHidden = false, contextLost = false, samplerId = null;

  // ── 세션 상태 ──
  let frameStats = null, timingAlign = null, recovery = null, memoryTrend = null, memoryEvidence = null;
  let memorySupported = false, memoryContextId = '';
  let frameIndex = 0, lastTickNow = null;
  let observedMsAccum = 0, accSamples = 0, accOverBudget = 0, severeDrops = 0;
  let wallAccum = 0, wallStart = null;
  let gaps = makeZeroGaps();
  let pendingQueries = new Map();
  let activeQuery = null;
  let gpuExt = null, gl = null, activeCanvas = null, glInfo = { vendor: null, renderer: null };
  let gpuQueriesCreated = 0, gpuQueriesBegun = 0, gpuQueriesEnded = 0, gpuQueriesDeleted = 0;
  let gpuResolved = 0, gpuUnknown = 0, gpuDisjointResults = 0, gpuInvalidatedPending = 0, gpuPendingResets = 0, gpuRegisterRejected = 0;
  let gpuMsSum = 0, gpuMsSamples = [];
  let activeIncident = null, incidentHistory = [];
  let incidentBeginRejected = 0, incidentFinishRejected = 0, duplicateLostEvents = 0;
  let memoryCycle = -1, memoryLastSampleWall = 0, memPendingGap = false;
  let memorySamplesTaken = 0, memoryUnknownCycles = 0, memoryWarmupCycles = 0, memGapCycles = 0, memRejected = 0;
  let lastEvtMono = -1;
  let lastHookError = null;
  let lastUiUpdate = 0;

  let identity = null, policyGate = null;
  const boundCanvases = new Map();

  // ── 배지 상태 ──
  let badgeRoot = null, badgePill = null, badgePanel = null, badgeRows = null, badgeStatus = null, badgeVisible = false, badgeOpen = false;

  // ── 유틸 ──
  function nowMs() {
    try {
      const t = perf && typeof perf.now === 'function' ? perf.now() : Date.now();
      return typeof t === 'number' && Number.isFinite(t) ? t : Date.now();
    } catch { return Date.now(); }
  }
  function isHidden() { try { return !!(doc && doc.visibilityState === 'hidden'); } catch { return false; } }
  function visibleWallMs(now) {
    const t = now === undefined ? nowMs() : now;
    return wallAccum + (wallStart !== null ? Math.max(0, t - wallStart) : 0);
  }
  function pauseWall(now) {
    const t = now === undefined ? nowMs() : now;
    if (wallStart !== null) { wallAccum += Math.max(0, t - wallStart); wallStart = null; }
  }
  function resumeWall(now) {
    if (wallStart === null) wallStart = now === undefined ? nowMs() : now;
  }
  function monoEventMs(raw) {
    const v = Math.round(typeof raw === 'number' && Number.isFinite(raw) ? raw : nowMs());
    lastEvtMono = Math.max(lastEvtMono, v);
    return lastEvtMono;
  }

  // ── GPU 쿼리 정리 ──
  function deletePendingQueries() {
    for (const [, pq] of pendingQueries) {
      try { if (gl && typeof gl.deleteQuery === 'function') { gl.deleteQuery(pq.query); gpuQueriesDeleted += 1; } } catch { /* noop */ }
    }
    pendingQueries = new Map();
    activeQuery = null;
  }
  function invalidateGpu(reason) {
    try {
      const pendingCount = pendingQueries.size;
      deletePendingQueries();
      try { if (timingAlign) timingAlign.reset(); } catch { /* noop */ }
      if (reason === 'disjoint') {
        gpuPendingResets += 1;
        gpuInvalidatedPending += pendingCount;
      }
    } catch (e) { lastHookError = errText(e); }
  }

  // ── 세션 초기화 ──
  function initSession() {
    try { deletePendingQueries(); } catch { /* noop */ }
    epoch += 1;
    sessionSeq += 1;
    frameStats = createDeviceFrameStats({ capacity: T.frameCapacity, budgetMs: T.frameBudgetMs });
    timingAlign = createDeviceTimingAlign({ capacity: T.gpuCapacity });
    recovery = createDeviceRecoveryEvidence({ capacity: T.recoveryCapacity, budgetMs: T.recoveryBudgetMs });
    memoryTrend = createMemoryTrend({
      blockSize: T.memoryBlockSize,
      minGrowth: T.memoryMinGrowthBytes,
      requiredGrowthBlocks: T.memoryRequiredGrowthBlocks,
      window: { blockCount: T.memoryWindow.blockCount, minNetGrowth: T.memoryWindow.minNetGrowth, minRises: T.memoryWindow.minRises },
    });
    memoryContextId = 'darksalt-page-session-' + sessionSeq;
    memoryEvidence = createDeviceMemoryEvidence({ metric: MEMORY_METRIC_ID, context: memoryContextId });
    frameIndex = 0; lastTickNow = null;
    observedMsAccum = 0; accSamples = 0; accOverBudget = 0; severeDrops = 0;
    wallAccum = 0; wallStart = null;
    gaps = makeZeroGaps();
    gpuQueriesCreated = 0; gpuQueriesBegun = 0; gpuQueriesEnded = 0; gpuQueriesDeleted = 0;
    gpuResolved = 0; gpuUnknown = 0; gpuDisjointResults = 0; gpuInvalidatedPending = 0; gpuPendingResets = 0; gpuRegisterRejected = 0;
    gpuMsSum = 0; gpuMsSamples = [];
    activeIncident = null; incidentHistory = [];
    incidentBeginRejected = 0; incidentFinishRejected = 0; duplicateLostEvents = 0;
    memoryCycle = -1; memoryLastSampleWall = 0; memPendingGap = false;
    memorySamplesTaken = 0; memoryUnknownCycles = 0; memoryWarmupCycles = 0; memGapCycles = 0; memRejected = 0;
    lastEvtMono = -1;
    contextLost = false;
    // performance.memory 지원 여부는 정직하게 호스트 환경에서 1회 탐지(없으면 추정하지 않는다).
    memorySupported = false;
    try { const pm = perf && perf.memory; if (pm && Number.isFinite(pm.usedJSHeapSize)) memorySupported = true; } catch { memorySupported = false; }
  }

  // ── 캔버스·WebGL 컨텍스트 발견/바인딩 ──
  function bindCanvas(c) {
    if (!c || boundCanvases.has(c) || typeof c.addEventListener !== 'function') return;
    const lost = () => onContextLostEvent();
    const restored = () => onContextRestoredEvent();
    try {
      c.addEventListener('webglcontextlost', lost, false);
      c.addEventListener('webglcontextrestored', restored, false);
      boundCanvases.set(c, { lost, restored });
    } catch { /* noop */ }
  }
  function unbindAllCanvases() {
    for (const [c, h] of boundCanvases) {
      try { if (c && typeof c.removeEventListener === 'function') { c.removeEventListener('webglcontextlost', h.lost, false); c.removeEventListener('webglcontextrestored', h.restored, false); } } catch { /* noop */ }
    }
    boundCanvases.clear();
  }
  function canvasVisible(c) {
    try {
      if (!c || c.isConnected === false) return false;
      if (typeof c.getBoundingClientRect === 'function') {
        const r = c.getBoundingClientRect();
        if (r && (r.width <= 0 || r.height <= 0)) return false; // display:none 조상(예: 던전 닫힘) 시 0x0
      }
      return true;
    } catch { return false; }
  }
  function discoverTargets() {
    try {
      if (!doc || typeof doc.getElementById !== 'function') return;
      const dg = (() => { try { return doc.getElementById('dungeonCanvas'); } catch { return null; } })();
      const wd = (() => { try { return doc.getElementById('world'); } catch { return null; } })();
      if (dg) bindCanvas(dg);
      if (wd) bindCanvas(wd);
      let chosen = null;
      if (canvasVisible(dg)) chosen = dg;
      else if (canvasVisible(wd)) chosen = wd;
      else if (dg || wd) chosen = dg || wd;
      if (!chosen && typeof doc.querySelector === 'function') {
        try { const any = doc.querySelector('canvas'); if (any) { bindCanvas(any); chosen = any; } } catch { /* noop */ }
      }
      if (chosen && chosen === activeCanvas && gl) return;
      if (gl && chosen !== activeCanvas) {
        invalidateGpu('context-switch');
        gaps.gpuContextSwitches += 1;
      }
      activeCanvas = chosen || null;
      gl = null; gpuExt = null; glInfo = { vendor: null, renderer: null };
      if (activeCanvas && typeof activeCanvas.getContext === 'function') {
        try { gl = activeCanvas.getContext('webgl2') || null; } catch { gl = null; }
      }
      if (gl) {
        try { gpuExt = gl.getExtension(GPU_EXT_NAME) || null; } catch { gpuExt = null; }
        try {
          const dbg = gl.getExtension('WEBGL_debug_renderer_info');
          if (dbg) {
            const v = gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL);
            const r = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
            glInfo.vendor = v == null ? null : String(v).slice(0, 160);
            glInfo.renderer = r == null ? null : String(r).slice(0, 160);
          }
        } catch { /* noop */ }
      }
    } catch (e) { lastHookError = errText(e); }
  }

  // ── 기기 식별(host-reported 추정 · attested:false) ──
  function detectDeviceIdentity() {
    let ua = '', platform = '', language = '', maxTouchPoints = 0, hardwareConcurrency = null, deviceMemoryGb = null, webdriver = false;
    try { ua = String(nav.userAgent || ''); } catch { /* noop */ }
    try { platform = String(nav.platform || ''); } catch { /* noop */ }
    try { language = String(nav.language || ''); } catch { /* noop */ }
    try { maxTouchPoints = Number(nav.maxTouchPoints || 0) || 0; } catch { /* noop */ }
    try { hardwareConcurrency = Number.isFinite(nav.hardwareConcurrency) ? nav.hardwareConcurrency : null; } catch { /* noop */ }
    try { deviceMemoryGb = Number.isFinite(nav.deviceMemory) ? nav.deviceMemory : null; } catch { /* noop */ }
    try { webdriver = nav.webdriver === true; } catch { /* noop */ }
    let hasTouch = maxTouchPoints > 0;
    try { if (!hasTouch && win && 'ontouchstart' in win) hasTouch = true; } catch { /* noop */ }
    try { if (!hasTouch && doc && 'ontouchstart' in doc) hasTouch = true; } catch { /* noop */ }
    const uaMobile = /iPhone|iPad|iPod|Android/i.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
    let deviceClass = 'unknown';
    if (/iPhone|iPod/.test(ua)) deviceClass = 'iphone-ios';
    else if (/iPad/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1)) deviceClass = 'ipad-ios';
    else if (/Android/i.test(ua)) deviceClass = 'android';
    else if (/Windows|Macintosh|Linux|CrOS|X11/.test(ua)) deviceClass = 'desktop';
    const headless = webdriver || /HeadlessChrome|PhantomJS|jsdom|Electron/i.test(ua);
    const rs = String((glInfo && glInfo.renderer) || '');
    const vs = String((glInfo && glInfo.vendor) || '');
    const softwareGL = /SwiftShader|llvmpipe|Software|Microsoft Basic Render|Mesa OffScreen/i.test(rs + ' ' + vs);
    let source = 'unknown';
    if (headless) source = 'emulated';
    else if (softwareGL) source = 'emulated';
    else if (uaMobile && hasTouch) source = 'physical-device';
    else if (deviceClass === 'desktop' && (rafFn || win)) source = 'physical-device';
    const deviceId = deviceClass; // #611 identity (host-derived label)
    const rendererId = gl ? 'webgl2' : (deviceClass !== 'unknown' ? 'webgl2-unavailable' : 'unknown');
    return {
      source, basis: 'host-reported', attested: false, deviceId, rendererId, deviceClass,
      ua, platform, language, maxTouchPoints, hardwareConcurrency, deviceMemoryGb,
      signals: { uaMobile, hasTouch, webdriver, headless, softwareGL, glVendor: vs || null, glRenderer: rs || null },
    };
  }

  // ── 구간(프레임 통계) 플러시 ──
  function flushFrameSegment() {
    try {
      const snap = frameStats.snapshot();
      observedMsAccum += Number.isFinite(snap.observedMs) ? snap.observedMs : 0;
      accSamples += snap.count || 0;
      accOverBudget += snap.overBudget || 0;
      frameStats.reset();
      severeDrops = 0;
      gaps.segmentResets += 1;
    } catch (e) { lastHookError = errText(e); }
  }

  // ── 컨텍스트 손실/복구 (#614 토큰 결속 증거) ──
  function updateIncidentHistory(id, endMs, outcome, elapsedMs) {
    for (let i = incidentHistory.length - 1; i >= 0; i--) {
      if (incidentHistory[i].id === id) { incidentHistory[i].endMs = endMs; incidentHistory[i].outcome = outcome; incidentHistory[i].elapsedMs = elapsedMs; return; }
    }
  }
  function onContextLostEvent() {
    try {
      const t = monoEventMs();
      gaps.contextLost += 1;
      contextLost = true;
      flushFrameSegment();
      lastTickNow = null;
      invalidateGpu('context-lost');
      if (activeIncident) { duplicateLostEvents += 1; return; }
      const id = 'glctx-e' + epoch + '-i' + (++incidentSeq);
      let token = null;
      try { token = recovery.begin(id, t); } catch { token = null; }
      if (!token) { incidentBeginRejected += 1; return; }
      activeIncident = { token, id, startMs: t };
      incidentHistory.push({ id, beginMs: t, endMs: null, outcome: 'active', elapsedMs: null });
      if (incidentHistory.length > 32) incidentHistory.shift();
    } catch (e) { lastHookError = errText(e); }
  }
  function onContextRestoredEvent() {
    try {
      const t = monoEventMs();
      gaps.contextRestored += 1;
      contextLost = false;
      lastTickNow = null;
      memPendingGap = true;
      invalidateGpu('context-restored');
      if (activeIncident) {
        const elapsed = Math.max(0, t - activeIncident.startMs);
        let ok = false;
        if (elapsed >= T.recoveryBudgetMs) {
          const endT = activeIncident.startMs + T.recoveryBudgetMs;
          try { ok = recovery.finish(activeIncident.token, endT, 'timeout'); } catch { ok = false; }
          if (ok) { updateIncidentHistory(activeIncident.id, endT, 'timeout', T.recoveryBudgetMs); gaps.lateRestore += 1; } else incidentFinishRejected += 1;
        } else {
          try { ok = recovery.finish(activeIncident.token, t, 'recovered'); } catch { ok = false; }
          if (ok) updateIncidentHistory(activeIncident.id, t, 'recovered', elapsed); else incidentFinishRejected += 1;
        }
        activeIncident = null;
      } else {
        gaps.lateRestore += 1;
      }
      if (running && !isHidden()) { lastTickNow = null; scheduleSampler(); }
    } catch (e) { lastHookError = errText(e); }
  }
  function stepRecoveryTimeout(now) {
    if (!activeIncident) return;
    try {
      const t = monoEventMs(now);
      if (t - activeIncident.startMs < T.recoveryBudgetMs) return;
      const endT = activeIncident.startMs + T.recoveryBudgetMs;
      let ok = false;
      try { ok = recovery.finish(activeIncident.token, endT, 'timeout'); } catch { ok = false; }
      if (ok) updateIncidentHistory(activeIncident.id, endT, 'timeout', T.recoveryBudgetMs); else incidentFinishRejected += 1;
      activeIncident = null;
    } catch (e) { lastHookError = errText(e); }
  }

  // ── GPU 타이밍 (#612) — 호스트가 쿼리 수명·disjoint 감지·마감을 소유 ──
  function stepGpuTiming(dt) {
    if (!gpuExt || !gl || contextLost) return;
    try {
      // 1) 직전 프레임 쿼리 종료
      if (activeQuery) {
        try { gl.endQuery(gpuExt.TIME_ELAPSED_EXT); gpuQueriesEnded += 1; } catch { /* noop */ }
        activeQuery = null;
      }
      // 2) GPU_DISJOINT_EXT — 구간 무효화·pending 리셋·gap 집계
      let disjoint = false;
      try { disjoint = gl.getParameter(gpuExt.GPU_DISJOINT_EXT) === true; } catch { disjoint = false; }
      if (disjoint) {
        gaps.gpuDisjoint += 1;
        invalidateGpu('disjoint');
        return; // 이번 틱은 새 쿼리를 시작하지 않는다
      }
      // 3) 종료된 쿼리 결과 폴링(등록 순서 유지)
      if (pendingQueries.size > 0) {
        const keys = Array.from(pendingQueries.keys()).sort((a, b) => a - b);
        for (const f of keys) {
          const pq = pendingQueries.get(f);
          if (!pq) continue;
          let available = false;
          try { available = gl.getQueryParameter(pq.query, gpuExt.QUERY_RESULT_AVAILABLE) === true; } catch { available = false; }
          if (!available) break;
          let gpuMs = null;
          try {
            const ns = gl.getQueryParameter(pq.query, gpuExt.QUERY_RESULT);
            if (typeof ns === 'number' && Number.isFinite(ns) && ns >= 0) gpuMs = ns / 1e6;
          } catch { gpuMs = null; }
          try { timingAlign.resolve(pq.token, gpuMs, false); } catch { /* noop */ }
          try { gl.deleteQuery(pq.query); gpuQueriesDeleted += 1; } catch { /* noop */ }
          pendingQueries.delete(f);
        }
      }
      // 4) 마감 초과 미해결 → unknown으로 확정 (추정값 없음)
      const cutoff = frameIndex - T.gpuDeadlineFrames;
      if (cutoff >= 0) {
        let drained = [];
        try { drained = timingAlign.drainThrough(cutoff); } catch { drained = []; }
        if (drained.length) {
          for (const e of drained) {
            const pq = pendingQueries.get(e.frame);
            if (pq) {
              try { gl.deleteQuery(pq.query); gpuQueriesDeleted += 1; } catch { /* noop */ }
              pendingQueries.delete(e.frame);
            }
            if (e.disjoint) { gpuDisjointResults += 1; }
            else if (e.gpuMs === null) { gpuUnknown += 1; }
            else {
              gpuResolved += 1;
              gpuMsSum += e.gpuMs;
              gpuMsSamples.push(e.gpuMs);
              if (gpuMsSamples.length > 600) gpuMsSum -= gpuMsSamples.shift(); // 유지 창과 합계 동기화
            }
          }
        }
      }
      // 5) 현재 프레임 토큰 등록 + 쿼리 시작
      if (dt !== null && dt >= 0) {
        let token = null;
        try { token = timingAlign.register(frameIndex, dt); } catch { token = null; }
        if (!token) { gpuRegisterRejected += 1; return; }
        let q = null;
        try { q = gl.createQuery(); } catch { q = null; }
        if (!q) { try { timingAlign.resolve(token, null, false); } catch { /* noop */ } return; }
        gpuQueriesCreated += 1;
        try {
          gl.beginQuery(gpuExt.TIME_ELAPSED_EXT, q);
          gpuQueriesBegun += 1;
          activeQuery = { query: q, frame: frameIndex };
          pendingQueries.set(frameIndex, { query: q, token, ended: false });
        } catch {
          try { gl.deleteQuery(q); gpuQueriesDeleted += 1; } catch { /* noop */ }
          try { timingAlign.resolve(token, null, false); } catch { /* noop */ }
        }
      }
    } catch (e) { lastHookError = errText(e); }
  }
  function gpuSummaryRaw() {
    const n = gpuMsSamples.length;
    let meanMsRaw = null, p95Raw = null, maxRaw = null;
    if (n > 0) {
      meanMsRaw = gpuMsSum / n;
      const sorted = gpuMsSamples.slice().sort((a, b) => a - b);
      p95Raw = sorted[Math.ceil(n * 0.95) - 1];
      maxRaw = sorted[n - 1];
    }
    let note;
    if (!gl) note = 'WebGL2 컨텍스트를 찾지 못함 — GPU 시간 unknown(추정값 없음).';
    else if (!gpuExt) note = GPU_EXT_NAME + ' 미지원(예: iOS Safari) — GPU 시간은 측정하지 않으며 추정값을 넣지 않는다.';
    else note = GPU_EXT_NAME + ' 사용 — GPU_DISJOINT_EXT 구간은 무효화하고, 기한 내 결과 없음은 unknown으로 집계(추정 없음).';
    return {
      supported: !!gpuExt, source: gpuExt ? GPU_EXT_NAME : null, glContextFound: !!gl,
      queries: { created: gpuQueriesCreated, begun: gpuQueriesBegun, ended: gpuQueriesEnded, deleted: gpuQueriesDeleted },
      resolved: gpuResolved, unknown: gpuUnknown, disjointResults: gpuDisjointResults,
      disjointEvents: gaps.gpuDisjoint, invalidatedPending: gpuInvalidatedPending, pendingResets: gpuPendingResets,
      registerRejected: gpuRegisterRejected, pendingNow: pendingQueries.size, deadlineFrames: T.gpuDeadlineFrames,
      meanMsRaw, p95Raw, maxRaw,
      meanMs: round(meanMsRaw, 2), p95Ms: round(p95Raw, 2), maxMs: round(maxRaw, 2),
      note,
    };
  }

  // ── 메모리 추세 (#613) ──
  function stepMemoryCycle(now) {
    if (!memorySupported || contextLost) return;
    try {
      const wall = visibleWallMs(now);
      if (memoryCycle < 0) {
        memoryCycle = 0; memoryLastSampleWall = wall;
        recordMemorySample(memoryCycle);
        return;
      }
      if (wall - memoryLastSampleWall < T.memoryCycleMs) return;
      memoryLastSampleWall = wall;
      if (memPendingGap) { memPendingGap = false; memGapCycles += 1; memoryCycle += 1; } // 비교 불가 구간 명시
      memoryCycle += 1;
      recordMemorySample(memoryCycle);
    } catch (e) { lastHookError = errText(e); }
  }
  function recordMemorySample(cycle) {
    let value = null;
    try { const pm = perf && perf.memory; if (pm && Number.isFinite(pm.usedJSHeapSize)) value = Math.round(pm.usedJSHeapSize); } catch { value = null; }
    if (value === null || value < 0) {
      memoryUnknownCycles += 1;
      try { memoryEvidence.record(cycle, MEMORY_METRIC_ID, memoryContextId, null, 'unknown'); } catch { memRejected += 1; }
      return;
    }
    memorySamplesTaken += 1;
    let status = 'unknown';
    let trendOk = false;
    try {
      const r = memoryTrend.record(cycle, value);
      if (r && r.ok) { trendOk = true; status = r.status; if (r.gap) memGapCycles += 1; }
    } catch { status = 'unknown'; }
    // #613 계약: 기대 warm-up(첫 블록)은 unknown 증거로 남기지 않고 시작 커버리지로 별도 계상한다.
    if (!trendOk || status === 'warming') { memoryWarmupCycles += 1; return; }
    if (status === 'unknown') {
      memoryUnknownCycles += 1;
      try { memoryEvidence.record(cycle, MEMORY_METRIC_ID, memoryContextId, null, 'unknown'); } catch { memRejected += 1; }
      return;
    }
    try {
      const ok = memoryEvidence.record(cycle, MEMORY_METRIC_ID, memoryContextId, value, status);
      if (!ok) memRejected += 1;
    } catch { memRejected += 1; }
  }
  const MEMORY_NOTE = 'no-suspect-observed ≠ leak-free — 누수 없음의 증명이 아니다. 강제 GC 없는 주기 표본(비교 가능성 한계).';

  // ── 분류·보고 ──
  function collectState() {
    const snap = frameStats.snapshot();
    const count = snap.count || 0;
    const observedNow = Number.isFinite(snap.observedMs) ? snap.observedMs : 0;
    const sessionObserved = observedMsAccum + observedNow;
    const wall = visibleWallMs();
    const coverage = wall > 0 ? Math.min(1, sessionObserved / wall) : 0;
    const durationMs = Math.max(0, Math.round(observedNow));
    const gpu = gpuSummaryRaw();
    const memEv = memorySupported ? memoryEvidence.snapshot() : null;
    const rawValues = {
      meanFps: count > 0 && snap.meanFps != null ? snap.meanFps : null,
      p95FrameMs: count > 0 && snap.p95Ms != null ? snap.p95Ms : null,
      p99FrameMs: count > 0 && snap.p99Ms != null ? snap.p99Ms : null,
      overBudgetRatio: count > 0 ? snap.overBudget / count : null,
      gpuMeanMs: gpu.resolved > 0 ? gpu.meanMsRaw : null,
      memorySuspectBlocks: memEv ? memEv.suspect : null,
    };
    const evidenceMetrics = manifest.metrics.map((m) => ({ id: m.id, unit: m.unit, value: rawValues[m.id] === undefined ? null : rawValues[m.id] }));
    let gateResult = Object.freeze({ status: 'invalid', policyId: manifest.id, attested: false });
    try {
      gateResult = policyGate.evaluate({
        policyId: manifest.id, scenario: manifest.scenario, device: identity.deviceId, renderer: identity.rendererId,
        source: identity.source, durationMs, samples: count, coverage, metrics: evidenceMetrics,
      });
    } catch { /* fail closed */ }
    let ev608 = Object.freeze({ status: 'invalid', attested: false });
    try {
      // #608은 required/optional 구분이 없다 — 필수 metric만 넘겨 선택 지표(GPU/메모리 미지원) 부재를 누락으로 오인하지 않게 한다.
      ev608 = evaluateDeviceEvidence({
        source: identity.source, durationMs, requiredMs: manifest.minDurationMs, coverage, minCoverage: manifest.minCoverage,
        metrics: manifest.metrics.filter((m) => m.required).map((m) => ({ id: m.id, value: rawValues[m.id] === undefined ? null : rawValues[m.id], limit: m.limit, direction: m.direction })),
      });
    } catch { /* fail closed */ }
    return { snap, count, observedNow, sessionObserved, wall, coverage, durationMs, gpu, memEv, rawValues, gateResult, ev608 };
  }

  function buildReport() {
    const st = collectState();
    const { snap, count, sessionObserved, coverage, durationMs, gpu, memEv, rawValues, gateResult, ev608 } = st;
    let viewport = { width: null, height: null, dpr: null };
    try {
      viewport = {
        width: Number.isFinite(E.innerWidth) ? E.innerWidth : (Number.isFinite(win.innerWidth) ? win.innerWidth : null),
        height: Number.isFinite(E.innerHeight) ? E.innerHeight : (Number.isFinite(win.innerHeight) ? win.innerHeight : null),
        dpr: Number.isFinite(E.devicePixelRatio) ? E.devicePixelRatio : (Number.isFinite(win.devicePixelRatio) ? win.devicePixelRatio : null),
      };
    } catch { /* noop */ }
    let canvasMeta = { id: activeCanvas && activeCanvas.id ? String(activeCanvas.id) : null, width: null, height: null };
    try {
      if (activeCanvas) {
        const r = typeof activeCanvas.getBoundingClientRect === 'function' ? activeCanvas.getBoundingClientRect() : null;
        canvasMeta.width = Math.round((r && Number.isFinite(r.width) ? r.width : activeCanvas.width) || 0) || null;
        canvasMeta.height = Math.round((r && Number.isFinite(r.height) ? r.height : activeCanvas.height) || 0) || null;
      }
    } catch { /* noop */ }
    let recSnap = null;
    try { recSnap = recovery.snapshot(); } catch { recSnap = null; }
    const memoryReport = memorySupported
      ? {
        supported: true, source: 'performance.memory.usedJSHeapSize', unit: 'bytes', leakFreeCertified: false,
        note: MEMORY_NOTE, cycleMs: T.memoryCycleMs, samples: memorySamplesTaken, unknownCycles: memoryUnknownCycles,
        warmupCycles: memoryWarmupCycles, gapCycles: memGapCycles, rejected: memRejected,
        trend: (() => { try { return { ...memoryTrend.snapshot() }; } catch { return null; } })(),
        evidence: memEv ? { ...memEv } : null,
      }
      : {
        supported: false, source: null, unit: 'bytes', leakFreeCertified: false,
        note: 'performance.memory 미지원(예: iOS Safari·Firefox) — 메모리 추세 측정 불가·추정값 없음. ' + MEMORY_NOTE,
        cycleMs: T.memoryCycleMs, samples: 0, unknownCycles: 0, warmupCycles: 0, gapCycles: 0, rejected: 0, trend: null, evidence: null,
      };
    const notes = [
      'physical-device(source)는 host-reported 추정이며 하드웨어 증명(attested)이 아니다. UA·터치·렌더러 문자열은 위조·에뮬레이션될 수 있다.',
      '프레임 간격은 requestAnimationFrame 발화 간격(performance.now)이며 실제 디스플레이 스캔아웃이나 CPU/GPU 실행 시간이 아니다.',
      gpu.note,
      '메모리: ' + (memorySupported ? MEMORY_NOTE : 'performance.memory 미지원 — 측정 불가(추정 없음). ' + MEMORY_NOTE),
      '정책 임계값·필수 manifest는 훅 소스의 동결된 DEVQA_TRUSTED_POLICY에서만 온다(URL·증거 자가 선언 불가).',
      '경량 DEVQA 배지는 ?devqa=1 또는 콘솔 installDeviceQaHook(globalThis,{force:true})로만 표시되며 일반 화면에는 나타나지 않는다.',
    ];
    const metricsReport = manifest.metrics.map((m) => {
      const v = rawValues[m.id];
      const has = typeof v === 'number' && Number.isFinite(v);
      return { id: m.id, unit: m.unit, direction: m.direction, limit: m.limit, required: m.required, value: has ? round(v, 4) : null, pass: has ? (m.direction === 'min' ? v >= m.limit : v <= m.limit) : null };
    });
    const report = {
      schema: DEVQA_REPORT_SCHEMA,
      generatedAt: (() => { try { return new Date().toISOString(); } catch { return null; } })(),
      hook: { id: DEVQA_HOOK_ID, version: DEVQA_HOOK_VERSION, modules: { ...DEVQA_MODULES } },
      hostReported: true,
      attested: false,
      session: {
        epoch, sessionId: memoryContextId || ('darksalt-page-session-' + sessionSeq), running,
        durationMs, samples: count, coverage: round(coverage, 4),
        sessionSamples: accSamples + count, sessionObservedMs: round(sessionObserved, 1), visibleWallMs: round(st.wall, 1),
        frameIndex,
      },
      device: {
        source: identity.source, basis: 'host-reported', attested: false,
        physicalDeviceHostReported: identity.source === 'physical-device',
        deviceClass: identity.deviceClass, ua: identity.ua, platform: identity.platform, language: identity.language,
        maxTouchPoints: identity.maxTouchPoints, hardwareConcurrency: identity.hardwareConcurrency, deviceMemoryGb: identity.deviceMemoryGb,
        viewport, canvas: canvasMeta,
        webgl: { context: gl ? 'webgl2' : 'unavailable', vendor: glInfo.vendor, renderer: glInfo.renderer },
        heuristic: { ...identity.signals },
      },
      policy: {
        id: manifest.id, scenario: manifest.scenario, device: identity.deviceId, renderer: identity.rendererId,
        minDurationMs: manifest.minDurationMs, minSamples: manifest.minSamples, minCoverage: manifest.minCoverage,
        trustedSource: 'hook-source-frozen-manifest', attested: false,
        metrics: manifest.metrics.map((m) => ({ id: m.id, unit: m.unit, direction: m.direction, limit: m.limit, required: m.required })),
      },
      classification: { ...gateResult },
      evidenceClassification: { ...ev608 },
      metrics: metricsReport,
      frameTiming: {
        budgetMs: round(T.frameBudgetMs, 3),
        samples: count,
        meanFps: round(snap.meanFps, 2),
        low1Fps: round(snap.low1Fps, 2),
        meanIntervalMs: count > 0 ? round(snap.observedMs / count, 3) : null,
        p95Ms: round(snap.p95Ms, 2),
        p99Ms: round(snap.p99Ms, 2),
        maxMs: round(snap.maxMs, 2),
        observedMs: round(snap.observedMs, 1),
        frameDrops: snap.overBudget || 0,
        overBudget: snap.overBudget || 0,
        overBudgetPct: count > 0 ? round((snap.overBudget / count) * 100, 2) : 0,
        severeDrops,
        session: { samples: accSamples + count, observedMs: round(sessionObserved, 1), overBudget: accOverBudget + (snap.overBudget || 0), coverage: round(coverage, 4), durationMs },
        gaps: { ...gaps },
        note: 'rAF presentation interval(performance.now) — display scanout/CPU/GPU time 아님 · budgetMs=60Hz 예산+0.5ms 계측 허용 오차',
      },
      gpuTiming: {
        supported: gpu.supported, source: gpu.source, glContextFound: gpu.glContextFound,
        samples: gpu.resolved, resolved: gpu.resolved, unknown: gpu.unknown, disjointResults: gpu.disjointResults,
        disjointEvents: gpu.disjointEvents, invalidatedPending: gpu.invalidatedPending, pendingResets: gpu.pendingResets,
        registerRejected: gpu.registerRejected, pendingNow: gpu.pendingNow, deadlineFrames: gpu.deadlineFrames,
        meanMs: gpu.meanMs, p95Ms: gpu.p95Ms, maxMs: gpu.maxMs, queries: gpu.queries, note: gpu.note,
      },
      memory: memoryReport,
      recovery: {
        status: recSnap ? recSnap.status : 'invalid',
        active: recSnap ? recSnap.active : 0, completed: recSnap ? recSnap.completed : 0,
        interrupted: recSnap ? recSnap.interrupted : 0, timedOut: recSnap ? recSnap.timedOut : 0,
        overBudget: recSnap ? recSnap.overBudget : 0, maxMs: recSnap ? recSnap.maxMs : null,
        contextLostEvents: gaps.contextLost, contextRestoredEvents: gaps.contextRestored,
        lateRestore: gaps.lateRestore, duplicateLostEvents, beginRejected: incidentBeginRejected, finishRejected: incidentFinishRejected,
        budgetMs: T.recoveryBudgetMs,
        incidents: incidentHistory.slice(-16).map((i) => ({ ...i })),
      },
      gaps: { ...gaps },
      lastHookError,
      notes,
    };
    return report;
  }

  function exportReportJson() { return JSON.stringify(buildReport(), null, 2); }

  // ── 복사/다운로드 ──
  async function copyReport() {
    const json = exportReportJson();
    try {
      if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
        await nav.clipboard.writeText(json);
        return true;
      }
    } catch { /* fallback */ }
    try {
      if (doc && typeof doc.createElement === 'function' && doc.body) {
        const ta = doc.createElement('textarea');
        ta.value = json;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        doc.body.appendChild(ta);
        let ok = false;
        if (typeof ta.select === 'function') ta.select();
        if (typeof doc.execCommand === 'function') { try { ok = !!doc.execCommand('copy'); } catch { ok = false; } }
        if (ta.remove) ta.remove(); else if (doc.body.removeChild) doc.body.removeChild(ta);
        if (ok) return true;
      }
    } catch { /* noop */ }
    return false;
  }
  function downloadReport() {
    const json = exportReportJson();
    try {
      const URLObj = E.URL || (win && win.URL) || (typeof URL !== 'undefined' ? URL : null);
      const BlobCtor = E.Blob || (win && win.Blob) || (typeof Blob !== 'undefined' ? Blob : null);
      if (!doc || typeof doc.createElement !== 'function' || !URLObj || !BlobCtor) return false;
      const blob = new BlobCtor([json], { type: 'application/json' });
      const url = URLObj.createObjectURL(blob);
      const a = doc.createElement('a');
      a.href = url;
      const stamp = (() => { try { return new Date().toISOString().replace(/[:.]/g, '-'); } catch { return String(Date.now()); } })();
      a.download = 'darksalt-devqa-' + stamp + '.json';
      a.rel = 'noopener';
      if (doc.body && doc.body.appendChild) doc.body.appendChild(a);
      if (typeof a.click === 'function') a.click();
      if (typeof a.remove === 'function') a.remove(); else if (doc.body && doc.body.removeChild) doc.body.removeChild(a);
      const st = E.setTimeout || (win && win.setTimeout);
      if (typeof st === 'function') { try { st(() => { try { URLObj.revokeObjectURL(url); } catch { /* noop */ } }, 1500); } catch { /* noop */ } }
      else if (typeof URLObj.revokeObjectURL === 'function') URLObj.revokeObjectURL(url);
      return true;
    } catch { return false; }
  }

  // ── 샘플러 틱 ──
  function scheduleSampler() {
    if (!running || destroyed || suspendedHidden || samplerId != null || !rafFn) return;
    try { samplerId = rafFn(tick); } catch { samplerId = null; }
  }
  function tick() {
    samplerId = null;
    if (!running || destroyed) return;
    try { scheduleSampler(); } catch { /* noop */ }
    try { handleTick(); } catch (e) { lastHookError = errText(e); }
  }
  function handleTick() {
    if (destroyed || !running) return;
    if (isHidden() || suspendedHidden) return;
    const now = nowMs();
    if (contextLost) {
      lastTickNow = null;
      stepRecoveryTimeout(now);
      if (badgeRoot && now - lastUiUpdate >= 250) { lastUiUpdate = now; updateBadge(); }
      return;
    }
    frameIndex += 1;
    // 1) 프레임 간격 (#609)
    let dt = null;
    if (lastTickNow !== null) {
      const d = now - lastTickNow;
      if (Number.isFinite(d) && d > 0) dt = d;
    }
    if (dt !== null) {
      if (dt > T.gapThresholdMs) {
        // 탭 스로틀/장기 정지: 구간을 끊고 갭으로 보고(큰 간격을 프레임으로 기록하지 않음)
        flushFrameSegment();
        gaps.wallGapMs += dt;
        gaps.stallGaps += 1;
        dt = null;
      } else if (dt >= 0.001) {
        try {
          const ok = frameStats.record(frameIndex, dt);
          if (ok && dt > T.frameBudgetMs * 2) severeDrops += 1;
        } catch (e) { lastHookError = errText(e); }
      }
    }
    lastTickNow = now;
    // 2) GPU 타이밍 (#612) · 3) 메모리 (#613) · 4) 복구 타임아웃 (#614)
    stepGpuTiming(dt);
    stepMemoryCycle(now);
    stepRecoveryTimeout(now);
    // 5) 캔버스/컨텍스트 재발견 (던전 캔버스는 동적 생성)
    if (frameIndex % 30 === 0) discoverTargets();
    // 6) 배지 UI 갱신(스로틀)
    if (badgeRoot && now - lastUiUpdate >= 250) { lastUiUpdate = now; updateBadge(); }
  }

  function onVisibilityChange() {
    try {
      if (isHidden()) {
        if (suspendedHidden) return;
        suspendedHidden = true;
        pauseWall();
        flushFrameSegment();
        gaps.visibilityHidden += 1;
        lastTickNow = null;
        if (samplerId != null && cafFn) { try { cafFn(samplerId); } catch { /* noop */ } samplerId = null; }
      } else {
        if (!suspendedHidden) return;
        suspendedHidden = false;
        gaps.visibilityResume += 1;
        memPendingGap = true;
        lastTickNow = null;
        if (running) { resumeWall(); scheduleSampler(); }
      }
    } catch (e) { lastHookError = errText(e); }
  }

  // ── 배지 UI ──
  function quickStats() {
    const st = collectState();
    return {
      status: st.gateResult.status, samples: st.count, meanFps: round(st.snap.meanFps, 1), low1Fps: round(st.snap.low1Fps, 1),
      p95Ms: round(st.snap.p95Ms, 1), p99Ms: round(st.snap.p99Ms, 1), observedMs: round(st.snap.observedMs, 0),
      overBudget: st.snap.overBudget || 0, coverage: round(st.coverage, 3), durationMs: st.durationMs,
      gpuSupported: st.gpu.supported, gpuMeanMs: st.gpu.meanMs, gpuResolved: st.gpu.resolved,
      memSupported: memorySupported, memStatus: st.memEv ? st.memEv.status : 'unsupported', memSuspect: st.memEv ? st.memEv.suspect : null,
      recoveryStatus: (() => { try { return recovery.snapshot().status; } catch { return 'invalid'; } })(),
      contextLost: gaps.contextLost, disjoint: gaps.gpuDisjoint,
    };
  }
  function updateBadge() {
    if (!badgeRoot) return;
    try {
      const q = quickStats();
      if (badgePill) {
        const s = q.meanFps == null ? '—' : q.meanFps.toFixed(0);
        badgePill.textContent = 'DEVQA ' + s + 'fps · ' + q.status;
      }
      if (badgeRows) {
        badgeRows.textContent = [
          'status: ' + q.status + ' (attested:false · host-reported)',
          'fps: ' + (q.meanFps == null ? '—' : q.meanFps) + ' · 1% low ' + (q.low1Fps == null ? '—' : q.low1Fps),
          'p95 / p99: ' + (q.p95Ms == null ? '—' : q.p95Ms) + ' / ' + (q.p99Ms == null ? '—' : q.p99Ms) + ' ms',
          'samples: ' + q.samples + ' · ' + ((q.observedMs || 0) / 1000).toFixed(1) + 's · cov ' + (q.coverage == null ? '—' : q.coverage),
          'drops: ' + q.overBudget + ' · lost ' + q.contextLost + ' · disjoint ' + q.disjoint,
          'gpu: ' + (q.gpuSupported ? ((q.gpuMeanMs == null ? 'pending' : q.gpuMeanMs + 'ms avg') + ' (' + q.gpuResolved + ')') : 'unsupported (no estimate)'),
          'mem: ' + (q.memSupported ? (q.memStatus + (q.memSuspect ? ' · suspect ' + q.memSuspect : '')) : 'unsupported'),
          'recovery: ' + q.recoveryStatus,
        ].join('\n');
      }
    } catch (e) { lastHookError = errText(e); }
  }
  function createBadge() {
    if (badgeRoot || !doc || typeof doc.createElement !== 'function' || !doc.body) return;
    try {
      const root = doc.createElement('div');
      root.id = 'darksaltDevQaBadge';
      root.setAttribute('data-devqa', '1');
      root.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top, 0px) + 4px);transform:translateX(-50%);z-index:2147483000;font:11px/1.35 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#e8f6ff;pointer-events:none;user-select:none;display:none;text-align:center;';
      const pill = doc.createElement('button');
      pill.type = 'button';
      pill.textContent = 'DEVQA';
      pill.setAttribute('aria-label', 'Device QA 패널 열기/닫기');
      pill.style.cssText = 'pointer-events:auto;appearance:none;border:1px solid rgba(130,205,255,.55);background:rgba(10,18,28,.82);color:#bfe9ff;border-radius:999px;padding:3px 9px;font:inherit;cursor:pointer;';
      pill.addEventListener('click', (e) => { try { if (e && e.preventDefault) e.preventDefault(); } catch { /* noop */ } toggleBadgePanel(); });
      const panel = doc.createElement('div');
      panel.style.cssText = 'display:none;margin-top:6px;width:min(320px,calc(100vw - 24px));max-height:64vh;overflow:auto;background:rgba(8,12,18,.94);border:1px solid rgba(120,200,255,.42);border-radius:10px;padding:10px 12px;pointer-events:auto;box-shadow:0 8px 24px rgba(0,0,0,.45);text-align:left;';
      const title = doc.createElement('div');
      title.textContent = 'DARK SALT · Device QA v1 (host-reported · attested:false)';
      title.style.cssText = 'font-weight:700;color:#9fe0ff;margin-bottom:6px;';
      const rows = doc.createElement('pre');
      rows.textContent = '';
      rows.style.cssText = 'margin:0 0 8px;white-space:pre-wrap;word-break:break-word;font:inherit;color:#d7e9f5;';
      const btns = doc.createElement('div');
      btns.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:4px;';
      const status = doc.createElement('div');
      status.textContent = '';
      status.style.cssText = 'color:#8fd6a8;min-height:14px;';
      const mkBtn = (label, fn) => {
        const b = doc.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.style.cssText = 'pointer-events:auto;appearance:none;border:1px solid rgba(130,205,255,.45);background:rgba(20,32,46,.9);color:#e8f6ff;border-radius:7px;padding:5px 9px;font:inherit;cursor:pointer;';
        b.addEventListener('click', (e) => { try { if (e && e.preventDefault) e.preventDefault(); } catch { /* noop */ } try { fn(); } catch { /* noop */ } });
        return b;
      };
      btns.appendChild(mkBtn('복사', () => { copyReport().then((ok) => { if (status) status.textContent = ok ? '복사됨' : '복사 실패'; }); }));
      btns.appendChild(mkBtn('JSON 저장', () => { const ok = downloadReport(); if (status) status.textContent = ok ? '다운로드 시작' : '다운로드 실패'; }));
      btns.appendChild(mkBtn('리셋', () => { reset(); if (status) status.textContent = '측정 리셋'; }));
      btns.appendChild(mkBtn('숨기기', () => { hideBadge(); }));
      panel.appendChild(title); panel.appendChild(rows); panel.appendChild(btns); panel.appendChild(status);
      root.appendChild(pill); root.appendChild(panel);
      doc.body.appendChild(root);
      badgeRoot = root; badgePill = pill; badgePanel = panel; badgeRows = rows; badgeStatus = status;
      updateBadge();
    } catch (e) { lastHookError = errText(e); }
  }
  function toggleBadgePanel() {
    if (!badgePanel) return;
    badgeOpen = !badgeOpen;
    try { badgePanel.style.display = badgeOpen ? 'block' : 'none'; } catch { /* noop */ }
    if (badgeOpen) updateBadge();
  }
  function showBadge() {
    if (!badgeRoot) return false;
    try { badgeRoot.style.display = 'block'; badgeVisible = true; updateBadge(); } catch { /* noop */ }
    return badgeVisible;
  }
  function hideBadge() {
    if (!badgeRoot) return false;
    try { badgeRoot.style.display = 'none'; badgeVisible = false; badgeOpen = false; if (badgePanel) badgePanel.style.display = 'none'; } catch { /* noop */ }
    return badgeVisible;
  }

  // ── 생명주기 ──
  function start() {
    if (destroyed) return false;
    if (running) return true;
    running = true; started = true;
    suspendedHidden = isHidden();
    if (!suspendedHidden) { resumeWall(); if (doc && typeof doc.addEventListener === 'function') discoverTargets(); scheduleSampler(); }
    return true;
  }
  function stop() {
    running = false;
    if (samplerId != null && cafFn) { try { cafFn(samplerId); } catch { /* noop */ } samplerId = null; }
    pauseWall();
    return false;
  }
  function reset() {
    try {
      initSession();
      if (running) {
        suspendedHidden = isHidden();
        if (!suspendedHidden) { resumeWall(); scheduleSampler(); }
      }
      updateBadge();
    } catch (e) { lastHookError = errText(e); }
    return true;
  }
  function destroy() {
    if (destroyed) return;
    destroyed = true; running = false;
    if (samplerId != null && cafFn) { try { cafFn(samplerId); } catch { /* noop */ } samplerId = null; }
    try { if (doc && typeof doc.removeEventListener === 'function') doc.removeEventListener('visibilitychange', onVisibilityChange); } catch { /* noop */ }
    unbindAllCanvases();
    try { invalidateGpu('destroy'); } catch { /* noop */ }
    try { if (badgeRoot && badgeRoot.remove) badgeRoot.remove(); else if (badgeRoot && badgeRoot.parentNode && badgeRoot.parentNode.removeChild) badgeRoot.parentNode.removeChild(badgeRoot); } catch { /* noop */ }
    badgeRoot = null; badgePill = null; badgePanel = null; badgeRows = null; badgeStatus = null; badgeVisible = false;
    try { if (E.__DARKSALT_DEVQA__ === api) delete E.__DARKSALT_DEVQA__; } catch { /* noop */ }
  }
  function getSnapshot() {
    try {
      const q = quickStats();
      const snap = frameStats.snapshot();
      return {
        running, sessionSeq, epoch,
        samples: snap.count, meanFps: round(snap.meanFps, 2), low1Fps: round(snap.low1Fps, 2),
        p95Ms: round(snap.p95Ms, 2), p99Ms: round(snap.p99Ms, 2), frameDrops: snap.overBudget || 0,
        observedMs: round(snap.observedMs, 1), coverage: round(st.coverage, 4), durationMs: st.durationMs,
        classificationStatus: st.gateResult.status, gpuTimingSupported: !!gpuExt, memorySupported,
        badgeVisible, badgeOpen, ...q,
      };
    } catch { return { running: false }; }
  }

  // ── 초기화 ──
  initSession();
  discoverTargets();
  identity = detectDeviceIdentity();
  try {
    policyGate = createDeviceQaPolicy({
      id: manifest.id, scenario: manifest.scenario, device: identity.deviceId, renderer: identity.rendererId,
      minDurationMs: manifest.minDurationMs, minSamples: manifest.minSamples, minCoverage: manifest.minCoverage,
      metrics: manifest.metrics.map((m) => ({ id: m.id, unit: m.unit, direction: m.direction, limit: m.limit, required: m.required })),
    });
  } catch {
    policyGate = Object.freeze({ evaluate: () => Object.freeze({ status: 'invalid', policyId: manifest.id, attested: false }) });
  }
  try { if (doc && typeof doc.addEventListener === 'function') doc.addEventListener('visibilitychange', onVisibilityChange); } catch { /* noop */ }
  if (options.badge !== false) { createBadge(); if (options.badgeVisible !== false) showBadge(); }

  const api = {
    id: DEVQA_HOOK_ID, version: DEVQA_HOOK_VERSION,
    get running() { return running; },
    get started() { return started; },
    get badgeVisible() { return badgeVisible; },
    get badgeOpen() { return badgeOpen; },
    get badgeElement() { return badgeRoot; },
    start, stop, reset, destroy,
    getSnapshot, getReport: buildReport, exportReportJson, copyReport, downloadReport,
    showBadge, hideBadge, toggleBadge: () => (badgeVisible ? hideBadge() : showBadge()), toggleBadgePanel,
    // 수동 틱(테스트/디버그) — 브라우저에서는 rAF 샘플러가 자동 호출한다.
    sampleFrame: () => { try { handleTick(); } catch (e) { lastHookError = errText(e); } },
    get quickStats() { return quickStats(); },
  };
  if (options.autoStart !== false) start();
  return api;
}

/**
 * 브라우저 설치 진입점. `?devqa=1`(또는 options.force)일 때만 설치하며, 그 외에는 아무 것도 만들지 않는다.
 * 어떤 실패도 밖으로 던지지 않는다(게임 무영향).
 * @returns {object|null} 설치된 훅 또는 null(= OFF)
 */
export function installDeviceQaHook(env = globalThis, options = {}) {
  try {
    const search = options.search !== undefined ? options.search : ((env && env.location && env.location.search) || '');
    if (!options.force && !isDevQaRequested(search)) return null;
    if (env && env.__DARKSALT_DEVQA__) return env.__DARKSALT_DEVQA__;
    const hook = createDeviceQaHook(env, options);
    if (env) env.__DARKSALT_DEVQA__ = hook;
    return hook;
  } catch { return null; }
}
