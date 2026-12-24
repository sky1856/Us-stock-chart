// device_qa_hook_v1.js — 《다크 솔트》 실기기 검증(Device QA) 독립 옵트인 훅 v1.3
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
//        GPU 쿼리는 게임의 실제 render begin/end(beginRender/endRender)에서만 열고 닫는다(rAF 틱 사이 계측 금지).
//        훅은 캔버스에서 getContext()를 호출하지 않는다 — 게임 renderer가 넘긴 기존 컨텍스트만 사용한다.
//      - #607/#614 incident token은 epoch+단조 증가 seq로 고유(세션·리셋 내 재사용 금지).
//        캔버스/컨텍스트별로 incident를 분리하고, restored 이벤트(event-restored)는 실제 render 재개(render-resumed)와 구분한다.
//      - #613 no-suspect-observed ≠ leak-free — 누수 없음의 증명이 아니다.
//      - 최종 분류 상태는 'reported-pass' | 'incomplete' | 'fail' | 'invalid' (attested 항상 false).
//      - beginRender()는 측정 개시만 담당한다 — 평가 표본(히스토그램·window·커버리지)·활성 render 증거·#614 복구 완료는
//        draw 성공 후 호출된 endRender(ticket,{success:true})가 도착한 프레임만 반영한다. idle rAF·draw throw(성공 미확인)는
//        표본에서 제외하고 실패는 invalid(drawFailures)로 기록한다. 950회 idle rAF + beginRender 1회(또는 성공 endRender 1회) → incomplete.
//      - reported-pass는 실제 게임 render 진입점(beginRender→성공 endRender)의 활성 증거(activeRenderFrames > 0 · 신선한 마지막 render ·
//        renderer !== 'unavailable' · 알려진 시나리오)가 있어야만 가능하다. 없으면 incomplete(reason:'no-active-render').
//      - 토큰 키는 DOM id가 아니라 WeakMap 기반 캔버스 객체 seq + GL 세대 seq(canvasSeq·glSeq)로 만든다 — 같은 DOM id라도
//        새 객체/새 GL이면 다른 토큰(교체 시 옛 listener 정리·orphanRestores·targetSwitches 기록, 구 incident 미완료).
//      - build는 URL/캐시 버전(?v=)에서 읽은 host-reported 참고값이며 #633 exact build40 증거가 아니다.
//      - ticket은 exact one-shot(WeakMap 레코드: epoch·contextGeneration·pending 정확 일치·consumed) — double end·stale end 무시.
//        loss/reset/stop/visibility/context 세대 변경 시 열린 ticket 즉시 무효화(interrupted). GPU cleanup은 ticket 유효성과 무관하게 1회만.
//        drawAttempted === drawSucceeded + drawFailed + interrupted 불변식을 render.drawInvariant로 노출한다.
//      - 정책 게이트는 현재 window가 아니라 세션 누적(histogram) 기준으로 평가한다. 링버퍼에서 밀려난 샘플은 droppedFromRing으로 분리하고,
//        이전 구간의 gap·disjoint·recovery timeout·identity 변경은 최종 판정(classification.reasons / priorIssues)에 보존한다.
//      - identity는 초기 1회 고정이 아니다 — 새 WebGL 컨텍스트/렌더러(예: SwiftShader 전환)·주기 재확인에서 변하면 새 세그먼트를 시작한다.

import { MODULE_ID as EVIDENCE_MODULE_ID, evaluateDeviceEvidence } from './astra_device_qa_evidence_v1.mjs';
import { MODULE_ID as FRAME_STATS_MODULE_ID, createDeviceFrameStats } from './astra_device_frame_stats_v1.mjs';
import { MODULE_ID as POLICY_MODULE_ID, createDeviceQaPolicy } from './astra_device_qa_policy_v1.mjs';
import { MODULE_ID as TIMING_ALIGN_MODULE_ID, createDeviceTimingAlign } from './astra_device_timing_align_v1.mjs';
import { MODULE_ID as MEMORY_TREND_MODULE_ID, createMemoryTrend } from './astra_memory_trend_v1.mjs';
import { MODULE_ID as MEMORY_EVIDENCE_MODULE_ID, createDeviceMemoryEvidence } from './astra_device_memory_evidence_v1.mjs';
import { MODULE_ID as RECOVERY_EVIDENCE_MODULE_ID, createDeviceRecoveryEvidence } from './astra_device_recovery_evidence_v1.mjs';

export const DEVQA_HOOK_ID = 'darksalt_device_qa_hook_v1';
export const DEVQA_HOOK_VERSION = '1.5.2';
export const DEVQA_REPORT_SCHEMA = 'darksalt.devqa.report.v1';
export const DEVQA_GAME_SCENARIOS = Object.freeze(['darksalt-world', 'darksalt-dungeon']);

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
  frameCapacity: 3600,     // ~60s @60fps 링 버퍼(정책 minDuration 15s·120Hz 30s 이상 커버) — 현재 window 표시 전용
  gpuCapacity: 120,
  gpuDeadlineFrames: 8,
  recoveryCapacity: 16,
  recoveryBudgetMs: 5000,
  gapThresholdMs: 1000,        // 이보다 긴 rAF 공백은 탭 스로틀/정지 갭으로 보고 구간을 끊는다.
  renderStaleMs: 1000,         // 마지막 실제 게임 render가 이보다 오래되면 active render 아님
  identityRecheckFrames: 60,   // ~1s마다 identity/glInfo 재확인(동적 SwiftShader 전환 대비)
  memoryCycleMs: 2000,
  memoryBlockSize: 5,
  memoryMinGrowthBytes: 1024 * 1024,
  memoryRequiredGrowthBlocks: 3,
  memoryWindow: Object.freeze({ blockCount: 8, minNetGrowth: 2 * 1024 * 1024, minRises: 4 }),
  sessionQuantileResolutionMs: 0.05, // 세션 누적 histogram 해상도(±0.05ms)
  sessionQuantileMaxMs: 1000,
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

const BUILD_NOTE = 'build 값은 URL/캐시 버전(?v=)에서 읽은 host-reported 참고값이며 #633 exact build40 증거가 아니다.';
const MEMORY_METRIC_ID = 'jsHeapUsedBytes';
const GPU_EXT_NAME = 'EXT_disjoint_timer_query_webgl2';
const EXT_CURRENT_QUERY = 0x8865;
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
    orphanRestores: 0,
    gpuDisjoint: 0,
    gpuContextSwitches: 0,
    renderTargetSwitches: 0,
    segmentResets: 0,
    identityChanges: 0,
  };
}

/**
 * 세션 누적 frame interval histogram — 정책 판정은 이 누적값(세션)으로만 한다.
 * 링버퍼(frameStats)는 최근 window 표시 전용이며, 밀려난 샘플은 droppedFromRing으로 분리한다.
 */
function createIntervalHistogram(T) {
  const res = T.sessionQuantileResolutionMs;
  const max = T.sessionQuantileMaxMs;
  const nBuckets = Math.ceil(max / res) + 1; // 마지막 버킷 = max 초과(overflow)
  const counts = new Float64Array(nBuckets);
  const sums = new Float64Array(nBuckets);
  let count = 0, sum = 0, overBudget = 0, maxMs = 0;
  function reset() { counts.fill(0); sums.fill(0); count = 0; sum = 0; overBudget = 0; maxMs = 0; }
  function record(ms) {
    if (!(typeof ms === 'number' && Number.isFinite(ms) && ms > 0)) return false;
    count += 1; sum += ms;
    if (ms > maxMs) maxMs = ms;
    if (ms > T.frameBudgetMs) overBudget += 1;
    let b = Math.floor(ms / res);
    if (b < 0) b = 0;
    if (b >= nBuckets) b = nBuckets - 1;
    counts[b] += 1; sums[b] += ms;
    return true;
  }
  function quantile(q) {
    if (!count) return null;
    const rank = Math.max(1, Math.ceil(count * q));
    let cum = 0;
    for (let b = 0; b < nBuckets; b++) {
      const c = counts[b];
      if (!c) continue;
      if (cum + c >= rank) return sums[b] / c; // 같은 버킷(폭 0.05ms) 평균 — 상수 간격은 정확
      cum += c;
    }
    return maxMs;
  }
  function low1Fps() {
    if (!count) return null;
    const tail = Math.max(1, Math.ceil(count * 0.01));
    let need = tail, tailSum = 0;
    for (let b = nBuckets - 1; b >= 0 && need > 0; b--) {
      const c = counts[b];
      if (!c) continue;
      const take = Math.min(need, c);
      tailSum += (sums[b] / c) * take;
      need -= take;
    }
    return need > 0 || tailSum <= 0 ? null : (1000 * tail) / tailSum;
  }
  function snapshot() {
    return Object.freeze({
      count, sum, overBudget, maxMs,
      meanFps: count ? (1000 * count) / sum : null,
      low1Fps: low1Fps(),
      p95Ms: quantile(0.95),
      p99Ms: quantile(0.99),
      resolutionMs: res,
    });
  }
  return Object.freeze({ reset, record, snapshot });
}

/**
 * 코어 훅 생성. 브라우저에서는 installDeviceQaHook()을 쓰고, Node QA는 목 env를 여기에 주입한다.
 * 게임 render 진입점은 `hook.beginRender({ canvas, gl, scenario })` → `hook.endRender(ticket)`을 호출한다.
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
  let epoch = 0, sessionSeq = 0, segmentSeq = 0, incidentSeq = 0;
  let destroyed = false, running = false, started = false;
  // 자동플레이 연동 세대 token — start/cancel/destroy/pending import를 하나의 gate로 묶는다.
  let autoplaySeq = 0, autoplayLoading = false;
  let suspendedHidden = false, samplerId = null;
  // 호스트(main.dispatch)가 넘긴 FSM 영수증 링버퍼 — 자동플레이가 정상 자동 진입(ui.js queueMicrotask 등)을 증거로 읽는다.
  //  · 50ms tick마다 full report를 만들지 않도록 경량 identity accessor(getIdentitySnapshot)와 분리한다.
  const hostDispatchReceipts = [];
  let hostDispatchSeq = 0; // main이 seq를 안 주면 로컬에서 단조 증가
  const HOST_DISPATCH_RECEIPT_CAPACITY = 128;

  // ── 세션 상태 ──
  let frameStats = null, timingAlign = null, recovery = null, memoryTrend = null, memoryEvidence = null;
  let hist = null;
  let memorySupported = false, memoryContextId = '';
  let frameIndex = 0, lastTickNow = null;
  let ringCount = 0, flushedSamples = 0, severeDrops = 0, sessionSevereDrops = 0;
  let wallAccum = 0, wallStart = null;
  let gaps = makeZeroGaps();
  let priorSegments = [];
  let gpuGl = null, gpuExt = null, glInfo = { vendor: null, renderer: null };
  let pendingGpuQueries = new Map(); // frame -> { query, token }
  let activeGpuQuery = null;         // { query, startedAt, startedPerf, canvasKey }
  let gpuTimelineFrame = 0;
  let gpuQueriesCreated = 0, gpuQueriesBegun = 0, gpuQueriesEnded = 0, gpuQueriesDeleted = 0, gpuQueriesAborted = 0;
  let gpuResolved = 0, gpuUnknown = 0, gpuDisjointResults = 0, gpuInvalidatedPending = 0, gpuPendingResets = 0, gpuRegisterRejected = 0, gpuExternalSkips = 0;
  let gpuMsSum = 0, gpuMsSamples = [];
  let renderCpuSum = 0, renderCpuSamples = 0, renderCpuMax = 0;
  let lastDisjointFrameIndex = -1;
  let activeRenderCanvas = null, activeRenderCanvasToken = null, activeRenderScenario = null, lastRenderNowMs = null, activeRenderAt = null;
  let renderByToken = new Map();
  let activeRenderFramesSession = 0, activeRenderFramesTotal = 0;
  let renderAttemptsSession = 0, renderAttemptsTotal = 0;
  let renderDrawFailuresSession = 0, renderDrawFailuresTotal = 0, lastDrawFailureAt = null, lastDrawFailureMsg = null;
  let drawSucceededSession = 0, drawSucceededTotal = 0;
  let drawInterruptedSession = 0, drawInterruptedTotal = 0;
  let ticketsInvalidatedSession = 0, ticketsInvalidatedTotal = 0, staleEndRenderIgnored = 0;
  let ticketGenSeq = 0, contextGeneration = 0;
  let pendingTicket = null, pendingTicketRec = null;
  const ticketRecords = new WeakMap(); // exact ticket object -> one-shot record (epoch/generation/consumed)
  let lastSuccessfulRenderBeginAt = null, renderSampleSeq = 0, renderSeq = 0;
  let renderTargetSwitches = 0, renderResumedAfterRestore = 0, renderSwitches = 0;
  let buildId = 'unknown', buildSource = 'unknown';

  // ── 캔버스/컨텍스트별 incident (객체/GL 세대 고유 seq — DOM id 재사용과 무관) ──
  const canvasTokens = new WeakMap();   // canvas object -> { seq, id, glSeq }
  const glTokens = new WeakMap();       // gl object -> seq
  let canvasSeqCounter = 0, glSeqCounter = 0;
  const boundCanvases = new Map();
  const latestBoundByDomId = new Map(); // DOM id -> 가장 나중에 바인딩된 캔버스 객체(교체 감지용)
  const lostCanvases = new Map();      // token.key -> { canvasKey, canvasId, lostAt }
  let activeIncidents = new Map();     // token.key -> incident
  let incidentHistory = [];            // incident objects (shared refs)
  let lastIncidentByToken = new Map();
  let restoreEvents = [];
  let duplicateLostEvents = 0, incidentBeginRejected = 0, incidentFinishRejected = 0;
  let lastEvtMono = -1;

  let identity = null, identityKey = null, identityConfirmed = false, policyGate = null;

  // ── 메모리 상태 ──
  let memoryCycle = -1, memoryLastSampleWall = 0, memPendingGap = false;
  let memorySamplesTaken = 0, memoryUnknownCycles = 0, memoryWarmupCycles = 0, memGapCycles = 0, memRejected = 0;

  let lastHookError = null, lastUiUpdate = 0;

  // ── 배지 상태 ──
  let badgeRoot = null, badgePill = null, badgePanel = null, badgeRows = null, badgeStatus = null, badgeVisible = false, badgeOpen = false;
  // 배지 위치 모드 — 'desktop-center'(기본, 상단 중앙) | 'mobile-top-gap'(모바일/터치: 상단 안전 영역 빈 구간)
  //                 | 'mobile-below-hud'(상단 빈 구간 ≤ 40px/음수/트레이 없음: HP·트레이 바로 아래 안전 공간)
  let badgeLayoutMode = 'desktop-center';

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
  function detectBuild() {
    try {
      if (doc && typeof doc.querySelector === 'function') {
        const s = doc.querySelector('script[type="module"]');
        if (s && s.src) {
          const m = /[?&]v=([0-9A-Za-z._-]+)/.exec(String(s.src));
          if (m) return { value: 'medieval-guild@v' + m[1], source: 'url-module-script-v' };
        }
      }
      const search = (win && win.location && win.location.search) || (E.location && E.location.search) || '';
      const m2 = /[?&]v=([0-9A-Za-z._-]+)/.exec(String(search));
      if (m2) return { value: 'medieval-guild@v' + m2[1], source: 'url-search-v' };
    } catch { /* noop */ }
    return { value: 'unknown', source: 'unknown' };
  }

  // ── GPU 쿼리 수명주기 (owner query만 end→delete 1회) ──
  function finalizeGpuQueries(reason) {
    try {
      const gl = gpuGl, ext = gpuExt;
      if (activeGpuQuery) {
        const aq = activeGpuQuery; activeGpuQuery = null;
        try { if (gl && ext) gl.endQuery(ext.TIME_ELAPSED_EXT); } catch { /* noop */ }
        gpuQueriesEnded += 1;
        try { if (gl) gl.deleteQuery(aq.query); } catch { /* noop */ }
        gpuQueriesDeleted += 1;
      }
      if (pendingGpuQueries.size > 0) {
        for (const [, pq] of pendingGpuQueries) {
          try { if (gl) gl.deleteQuery(pq.query); } catch { /* noop */ }
          gpuQueriesDeleted += 1;
          try { if (timingAlign) timingAlign.resolve(pq.token, null, false); } catch { /* noop */ }
        }
        pendingGpuQueries = new Map();
      }
      try { if (timingAlign) timingAlign.reset(); } catch { /* noop */ }
      activeGpuQuery = null;
    } catch (e) { lastHookError = errText(e); }
  }
  function closeActiveOwnerQuery() {
    // ticket 무효화와 무관하게 이 ticket이 소유한 활성 GPU 쿼리만 1회 end→delete (다른 pending 결과는 건드리지 않는다).
    if (!activeGpuQuery) return false;
    const aq = activeGpuQuery; activeGpuQuery = null;
    try { if (gpuGl && gpuExt) gpuGl.endQuery(gpuExt.TIME_ELAPSED_EXT); } catch { /* noop */ }
    gpuQueriesEnded += 1;
    try { if (gpuGl) gpuGl.deleteQuery(aq.query); } catch { /* noop */ }
    gpuQueriesDeleted += 1;
    return true;
  }
  function resetGpuAggregate() {
    gpuResolved = 0; gpuUnknown = 0; gpuDisjointResults = 0;
    gpuMsSum = 0; gpuMsSamples = [];
    renderCpuSum = 0; renderCpuSamples = 0; renderCpuMax = 0;
  }
  function invalidateGpu(reason) {
    try {
      const pendingCount = pendingGpuQueries.size + (activeGpuQuery ? 1 : 0);
      finalizeGpuQueries(reason);
      if (reason === 'disjoint') {
        gpuPendingResets += 1;
        gpuInvalidatedPending += pendingCount;
      }
    } catch (e) { lastHookError = errText(e); }
  }
  function checkDisjoint() {
    if (!gpuGl || !gpuExt) return false;
    let disjoint = false;
    try { disjoint = gpuGl.getParameter(gpuExt.GPU_DISJOINT_EXT) === true; } catch { disjoint = false; }
    if (!disjoint) return false;
    if (lastDisjointFrameIndex === frameIndex) return true; // 이번 틱에서 이미 처리
    lastDisjointFrameIndex = frameIndex;
    gaps.gpuDisjoint += 1;
    invalidateGpu('disjoint');
    return true;
  }
  function externalQueryActive() {
    if (!gpuGl || !gpuExt || typeof gpuGl.getQuery !== 'function') return false;
    try {
      const cur = gpuGl.getQuery(gpuExt.TIME_ELAPSED_EXT, EXT_CURRENT_QUERY);
      return !!(cur && !(activeGpuQuery && activeGpuQuery.query === cur));
    } catch { return false; }
  }
  function pollGpuQueries() {
    if (!gpuGl || !gpuExt || pendingGpuQueries.size === 0) {
      // pending이 비어도 timingAlign 마감 정리는 필요할 수 있다
    }
    if (!gpuGl || !gpuExt) return;
    try {
      if (pendingGpuQueries.size > 0) {
        const keys = Array.from(pendingGpuQueries.keys()).sort((a, b) => a - b);
        for (const f of keys) {
          const pq = pendingGpuQueries.get(f);
          if (!pq) continue;
          let available = false;
          // QUERY_RESULT_AVAILABLE/QUERY_RESULT는 WebGL2 컨텍스트 상수다(EXT 객체에는 없다).
          try { available = gpuGl.getQueryParameter(pq.query, gpuGl.QUERY_RESULT_AVAILABLE) === true; } catch { available = false; }
          if (!available) break;
          let gpuMs = null;
          try {
            const ns = gpuGl.getQueryParameter(pq.query, gpuGl.QUERY_RESULT);
            if (typeof ns === 'number' && Number.isFinite(ns) && ns >= 0) gpuMs = ns / 1e6;
          } catch { gpuMs = null; }
          try { timingAlign.resolve(pq.token, gpuMs, false); } catch { /* noop */ }
          try { gpuGl.deleteQuery(pq.query); } catch { /* noop */ }
          gpuQueriesDeleted += 1;
          pendingGpuQueries.delete(f);
        }
      }
      const cutoff = gpuTimelineFrame - T.gpuDeadlineFrames;
      if (cutoff >= 1) {
        let drained = [];
        try { drained = timingAlign.drainThrough(cutoff); } catch { drained = []; }
        if (drained.length) {
          for (const e of drained) {
            const pq = pendingGpuQueries.get(e.frame);
            if (pq) {
              try { gpuGl.deleteQuery(pq.query); } catch { /* noop */ }
              gpuQueriesDeleted += 1;
              pendingGpuQueries.delete(e.frame);
            }
            if (e.disjoint) gpuDisjointResults += 1;
            else if (e.gpuMs === null) gpuUnknown += 1;
            else {
              gpuResolved += 1;
              gpuMsSum += e.gpuMs;
              gpuMsSamples.push(e.gpuMs);
              if (gpuMsSamples.length > 600) gpuMsSum -= gpuMsSamples.shift(); // 유지 창과 합계 동기화
            }
          }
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
    if (!gpuGl) note = 'WebGL2 컨텍스트를 찾지 못함 — GPU 시간 unknown(추정값 없음).';
    else if (!gpuExt) note = GPU_EXT_NAME + ' 미지원(예: iOS Safari) — GPU 시간은 측정하지 않으며 추정값을 넣지 않는다.';
    else note = GPU_EXT_NAME + ' 사용 — 실제 render begin/end에서만 쿼리(owner end→delete 1회). GPU_DISJOINT_EXT 구간은 무효화하고, 기한 내 결과 없음은 unknown으로 집계(추정 없음).';
    return {
      supported: !!gpuExt, source: gpuExt ? GPU_EXT_NAME : null, glContextFound: !!gpuGl,
      queries: {
        created: gpuQueriesCreated, begun: gpuQueriesBegun, ended: gpuQueriesEnded, deleted: gpuQueriesDeleted,
        aborted: gpuQueriesAborted, active: activeGpuQuery ? 1 : 0, pending: pendingGpuQueries.size,
      },
      resolved: gpuResolved, unknown: gpuUnknown, disjointResults: gpuDisjointResults,
      disjointEvents: gaps.gpuDisjoint, invalidatedPending: gpuInvalidatedPending, pendingResets: gpuPendingResets,
      registerRejected: gpuRegisterRejected, externalQuerySkips: gpuExternalSkips,
      pendingNow: pendingGpuQueries.size, activeQuery: !!activeGpuQuery, deadlineFrames: T.gpuDeadlineFrames,
      renderCpu: { samples: renderCpuSamples, meanMs: round(renderCpuSamples ? renderCpuSum / renderCpuSamples : null, 3), maxMs: round(renderCpuSamples ? renderCpuMax : null, 3) },
      meanMsRaw, p95Raw, maxRaw,
      meanMs: round(meanMsRaw, 2), p95Ms: round(p95Raw, 2), maxMs: round(maxRaw, 2),
      note,
    };
  }

  // ── 캔버스/GL 컨텍스트 (getContext 호출 없음 — 게임 renderer가 넘긴 gl만 사용) ──
  // 토큰 키 = DOM id가 아니라 WeakMap 기반 캔버스 객체 seq + GL 세대 seq — 같은 id의 새 객체/새 GL은 항상 다른 토큰.
  function glSeqFor(gl) {
    if (!gl) return 0;
    let s = glTokens.get(gl);
    if (!s) { s = ++glSeqCounter; glTokens.set(gl, s); }
    return s;
  }
  function tokenForCanvas(c) {
    if (!c) return null;
    let st = canvasTokens.get(c);
    if (!st) { st = { seq: ++canvasSeqCounter, id: c.id ? String(c.id) : null, glSeq: 0 }; canvasTokens.set(c, st); }
    const idPart = st.id || 'anon';
    return Object.freeze({
      key: 'canvas:' + idPart + '#c' + st.seq + ':gl' + st.glSeq,
      id: st.id, canvasSeq: st.seq, glSeq: st.glSeq,
    });
  }
  function readGlInfo(gl) {
    const info = { vendor: null, renderer: null };
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const v = gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL);
        const r = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
        info.vendor = v == null ? null : String(v).slice(0, 160);
        info.renderer = r == null ? null : String(r).slice(0, 160);
      }
    } catch { /* noop */ }
    return info;
  }
  function migrateCanvasGlKey(canvas, newGlSeq) {
    // 같은 캔버스 객체의 '아직 GL 미관찰(gl0)' → 첫 GL 채택 시 key를 이관한다(객체는 같고 GL 세대를 알게된 것).
    //   lost/restored incident·lost 표시는 그대로 유지된다. GL 세대가 이후 다시 바뀌면(gl1→gl2) 이관하지 않는다(별개 토큰).
    const st = canvasTokens.get(canvas); if (!st) return;
    const idPart = st.id || 'anon';
    const oldKey = 'canvas:' + idPart + '#c' + st.seq + ':gl0';
    const newKey = 'canvas:' + idPart + '#c' + st.seq + ':gl' + newGlSeq;
    if (oldKey === newKey) return;
    if (lostCanvases.has(oldKey)) { const l = lostCanvases.get(oldKey); lostCanvases.delete(oldKey); lostCanvases.set(newKey, { ...l, canvasKey: newKey }); }
    const inc = activeIncidents.get(oldKey);
    if (inc) { activeIncidents.delete(oldKey); inc.canvasKey = newKey; inc.tokenKey = newKey; activeIncidents.set(newKey, inc); }
    const last = lastIncidentByToken.get(oldKey);
    if (last) { lastIncidentByToken.delete(oldKey); lastIncidentByToken.set(newKey, last); }
  }
  function adoptGl(gl, canvas) {
    // gl === gpuGl 이면 변화 없음. undefined는 "변화 없음", null은 명시적 컨텍스트 없음.
    const g = gl || null;
    if (canvas) {
      let st = canvasTokens.get(canvas);
      if (!st) { tokenForCanvas(canvas); st = canvasTokens.get(canvas); }
      if (st) {
        const prevGlSeq = st.glSeq;
        st.glSeq = glSeqFor(g); // 이 캔버스에 채택된 GL 세대 — 토큰 키에 반영된다
        if (prevGlSeq === 0 && st.glSeq !== 0) migrateCanvasGlKey(canvas, st.glSeq);
      }
    }
    if (g === gpuGl) return false;
    // 컨텍스트 세대 변경: 열린 ticket은 즉시 무효화하고 소유 GPU 쿼리는 1회 정리한다.
    contextGeneration += 1;
    invalidatePendingTicket('context-switch');
    if (gpuGl) {
      finalizeGpuQueries('context-switch');
      gaps.gpuContextSwitches += 1;
      resetGpuAggregate();
    }
    gpuGl = g;
    gpuExt = null;
    glInfo = { vendor: null, renderer: null };
    if (gpuGl) {
      try { gpuExt = gpuGl.getExtension(GPU_EXT_NAME) || null; } catch { gpuExt = null; }
      glInfo = readGlInfo(gpuGl);
    }
    lastDisjointFrameIndex = -1;
    return true;
  }
  function unbindCanvas(c) {
    const h = boundCanvases.get(c);
    if (!h) return;
    try { if (c && typeof c.removeEventListener === 'function') { c.removeEventListener('webglcontextlost', h.lost, false); c.removeEventListener('webglcontextrestored', h.restored, false); } } catch { /* noop */ }
    boundCanvases.delete(c);
    try { if (c && c.id && latestBoundByDomId.get(String(c.id)) === c) latestBoundByDomId.delete(String(c.id)); } catch { /* noop */ }
  }
  function pruneReplacedCanvases() {
    // 같은 DOM id의 캔버스 객체가 교체됐거나 연결이 끊긴 옛 캔버스의 listener를 정리한다(옛 incident는 완료하지 않는다).
    try {
      for (const [c] of [...boundCanvases]) {
        let stale = false;
        try {
          if (c && c.isConnected === false) stale = true;
          else if (c && c.id) {
            const idStr = String(c.id);
            const latest = latestBoundByDomId.get(idStr);
            if (latest && latest !== c) stale = true;
            else if (doc && typeof doc.getElementById === 'function') { const cur = doc.getElementById(idStr); if (cur && cur !== c && latest !== c) stale = true; }
          }
        } catch { /* noop */ }
        if (stale) unbindCanvas(c);
      }
    } catch (e) { lastHookError = errText(e); }
  }
  function bindCanvas(c) {
    if (!c || typeof c.addEventListener !== 'function') return;
    if (!boundCanvases.has(c)) {
      tokenForCanvas(c);
      const lost = () => onContextLostEvent(c, tokenForCanvas(c));
      const restored = () => onContextRestoredEvent(c, tokenForCanvas(c));
      try {
        c.addEventListener('webglcontextlost', lost, false);
        c.addEventListener('webglcontextrestored', restored, false);
        boundCanvases.set(c, { lost, restored });
        if (c.id) {
          const idStr = String(c.id);
          // 같은 DOM id의 옛 객체는 새 객체로 교체된 것 — 옛 listener를 정리한다(옛 incident는 완료하지 않는다).
          for (const [other] of [...boundCanvases]) { if (other !== c && other && other.id && String(other.id) === idStr) unbindCanvas(other); }
          latestBoundByDomId.set(idStr, c);
        }
      } catch { /* noop */ }
    }
    pruneReplacedCanvases();
  }
  function unbindAllCanvases() {
    for (const [c, h] of boundCanvases) {
      try { if (c && typeof c.removeEventListener === 'function') { c.removeEventListener('webglcontextlost', h.lost, false); c.removeEventListener('webglcontextrestored', h.restored, false); } } catch { /* noop */ }
    }
    boundCanvases.clear();
    latestBoundByDomId.clear();
  }
  function discoverTargets() {
    try {
      if (!doc || typeof doc.getElementById !== 'function') return;
      const dg = (() => { try { return doc.getElementById('dungeonCanvas'); } catch { return null; } })();
      const wd = (() => { try { return doc.getElementById('world'); } catch { return null; } })();
      if (dg) bindCanvas(dg);
      if (wd) bindCanvas(wd);
      if (!dg && !wd && typeof doc.querySelector === 'function') {
        try { const any = doc.querySelector('canvas'); if (any) bindCanvas(any); } catch { /* noop */ }
      }
    } catch (e) { lastHookError = errText(e); }
  }

  // ── 기기 식별(host-reported 추정 · attested:false) — 동적 재확인 가능 ──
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
    const rendererId = gpuGl ? ('webgl2:' + (glInfo.renderer || 'unspecified')).slice(0, 128) : 'unavailable';
    return {
      source, basis: 'host-reported', attested: false, deviceId, rendererId, deviceClass,
      rendererAvailable: !!gpuGl,
      ua, platform, language, maxTouchPoints, hardwareConcurrency, deviceMemoryGb,
      signals: { uaMobile, hasTouch, webdriver, headless, softwareGL, glVendor: vs || null, glRenderer: rs || null },
    };
  }
  function identitySig(id) {
    return [id.source, id.deviceClass, id.rendererId, id.signals.glRenderer || '', id.signals.glVendor || ''].join('|');
  }
  function createPolicyGate() {
    try {
      policyGate = createDeviceQaPolicy({
        id: manifest.id, scenario: manifest.scenario, device: identity.deviceId, renderer: identity.rendererId,
        minDurationMs: manifest.minDurationMs, minSamples: manifest.minSamples, minCoverage: manifest.minCoverage,
        metrics: manifest.metrics.map((m) => ({ id: m.id, unit: m.unit, direction: m.direction, limit: m.limit, required: m.required })),
      });
    } catch {
      policyGate = Object.freeze({ evaluate: () => Object.freeze({ status: 'invalid', policyId: manifest.id, attested: false }) });
    }
  }
  function archiveCurrentSegment(reason) {
    try {
      const st = collectState();
      priorSegments.push({
        segmentSeq, epoch, sessionSeq, identityKey, reason,
        identity: { source: identity.source, deviceClass: identity.deviceClass, rendererId: identity.rendererId, renderer: glInfo.renderer || null },
        status: st.classification.status, reasons: st.classification.reasons.slice(),
        sessionSamples: st.sessionSamples, sessionDurationMs: round(st.sessionObserved, 1),
        meanFps: round(st.sessionSnap.meanFps, 2), p95Ms: round(st.sessionSnap.p95Ms, 2), p99Ms: round(st.sessionSnap.p99Ms, 2),
        overBudget: st.sessionSnap.overBudget, coverage: round(st.coverage, 4),
        activeRenderFrames: activeRenderFramesSession,
        gaps: { ...gaps },
        recovery: st.recSnap ? { ...st.recSnap } : null,
        gpuResolved: gpuResolved, gpuUnknown: gpuUnknown,
      });
      if (priorSegments.length > 16) priorSegments.shift();
    } catch (e) { lastHookError = errText(e); }
  }
  function refreshIdentityIfChanged(reason) {
    try {
      if (gpuGl && reason === 'periodic') {
        // 컨텍스트가 살아 있으면 렌더러 문자열을 주기적으로 다시 읽는다(동적 소프트웨어 전환 감지).
        const info = readGlInfo(gpuGl);
        glInfo = info;
      }
      const next = detectDeviceIdentity();
      const sig = identitySig(next);
      if (identityKey === null) {
        identity = next; identityKey = sig; createPolicyGate();
        return false;
      }
      if (sig === identityKey) { identity = next; return false; }
      if (!identityConfirmed) {
        // 첫 실제 render/gl 채택에 의한 잠정 identity 확정 — identity 변경 아님
        identity = next; identityKey = sig; createPolicyGate();
        return false;
      }
      // 실제 identity 변경(예: WebGL→SwiftShader 전환) → 이전 구간 보존·새 세그먼트
      archiveCurrentSegment('identity-changed:' + (reason || ''));
      finalizeGpuQueries('identity-change');
      resetGpuAggregate();
      identity = next; identityKey = sig;
      gaps.identityChanges += 1;
      gaps.segmentResets += 1;
      resetSessionCore({ keepGaps: true, keepPrior: true });
      createPolicyGate();
      return true;
    } catch (e) { lastHookError = errText(e); return false; }
  }

  // ── 세션 초기화 ──
  function resetSessionCore(opts = {}) {
    // 세션/구간 리셋 전에 열린 ticket을 interrupted로 닫는다(새 세션 오염 0). epoch 증가로 구 ticket은 자동 무효.
    if (pendingTicketRec) invalidatePendingTicket('session-reset');
    epoch += 1;
    sessionSeq += 1;
    segmentSeq += 1;
    contextGeneration += 1;
    if (!opts.keepPrior) priorSegments = [];
    frameStats = createDeviceFrameStats({ capacity: T.frameCapacity, budgetMs: T.frameBudgetMs });
    if (!hist) hist = createIntervalHistogram(T);
    hist.reset();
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
    ringCount = 0; flushedSamples = 0; severeDrops = 0; sessionSevereDrops = 0;
    wallAccum = 0; wallStart = null;
    if (!opts.keepGaps) gaps = makeZeroGaps();
    pendingGpuQueries = new Map(); activeGpuQuery = null; gpuTimelineFrame = 0;
    resetGpuAggregate();
    renderCpuSum = 0; renderCpuSamples = 0; renderCpuMax = 0;
    activeIncidents = new Map(); incidentHistory = []; lastIncidentByToken = new Map(); restoreEvents = [];
    duplicateLostEvents = 0; incidentBeginRejected = 0; incidentFinishRejected = 0;
    hostDispatchReceipts.length = 0; // epoch가 바뀌면 이전 세션 영수증은 무효(hookEpoch로도 필터됨)
    memoryCycle = -1; memoryLastSampleWall = 0; memPendingGap = false;
    memorySamplesTaken = 0; memoryUnknownCycles = 0; memoryWarmupCycles = 0; memGapCycles = 0; memRejected = 0;
    lastEvtMono = -1;
    activeRenderFramesSession = 0; activeRenderAt = null; activeRenderScenario = null; lastRenderNowMs = null;
    renderAttemptsSession = 0;
    renderDrawFailuresSession = 0; lastDrawFailureAt = null; lastDrawFailureMsg = null;
    drawSucceededSession = 0; drawInterruptedSession = 0; ticketsInvalidatedSession = 0;
    pendingTicket = null; pendingTicketRec = null;
    lastSuccessfulRenderBeginAt = null; renderSampleSeq = 0;
    renderByToken = new Map();
    renderTargetSwitches = 0; renderResumedAfterRestore = 0; renderSwitches = 0;
    // performance.memory 지원 여부는 정직하게 호스트 환경에서 1회 탐지(없으면 추정하지 않는다).
    memorySupported = false;
    try { const pm = perf && perf.memory; if (pm && Number.isFinite(pm.usedJSHeapSize)) memorySupported = true; } catch { memorySupported = false; }
  }

  // ── 구간(프레임 통계) 플러시 — 세션 누적 histogram은 유지 ──
  function flushFrameSegment() {
    try {
      frameStats.reset();
      flushedSamples += ringCount;
      ringCount = 0;
      severeDrops = 0;
      renderSampleSeq = 0;
      gaps.segmentResets += 1;
    } catch (e) { lastHookError = errText(e); }
  }

  // ── 컨텍스트 손실/복구 (캔버스/컨텍스트별 결속 · #614 토큰) ──
  function activeTokenKey() {
    return activeRenderCanvasToken ? activeRenderCanvasToken.key : null;
  }
  function isActiveCanvasLost() {
    const k = activeTokenKey();
    return !!(k && lostCanvases.has(k));
  }
  function onContextLostEvent(canvas, token) {
    try {
      if (!token) return;
      const t = monoEventMs();
      gaps.contextLost += 1;
      lostCanvases.set(token.key, { canvasKey: token.key, canvasId: token.id, lostAt: t });
      contextGeneration += 1;
      invalidatePendingTicket('context-lost'); // loss 시 열린 ticket 전부 즉시 무효화(이후 성공 endRender 불가)
      const isActiveNow = !!(activeRenderCanvasToken && activeRenderCanvasToken.key === token.key);
      if (isActiveNow) {
        flushFrameSegment();
        lastTickNow = null;
        lastSuccessfulRenderBeginAt = null;
        memPendingGap = true;
        if (gpuGl && canvas === activeRenderCanvas) {
          finalizeGpuQueries('context-lost');
          resetGpuAggregate();
        }
      }
      // 활성 캔버스가 아니어도 이 컨텍스트가 소유한 열린 GPU 쿼리는 1회 end→delete로 닫는다.
      if (activeGpuQuery && activeGpuQuery.canvasKey === token.key) finalizeGpuQueries('context-lost');
      const existing = activeIncidents.get(token.key);
      if (existing) { duplicateLostEvents += 1; return; } // 같은 캔버스 중복 lost는 같은 incident 유지
      const id = 'glctx-e' + epoch + '-i' + (++incidentSeq);
      let rtoken = null;
      try { rtoken = recovery.begin(id, t); } catch { rtoken = null; }
      if (!rtoken) { incidentBeginRejected += 1; return; }
      const inc = {
        id, canvasKey: token.key, canvasId: token.id, tokenKey: token.key,
        canvasSeq: token.canvasSeq, glSeq: token.glSeq,
        beginMs: t, eventRestoredMs: null, renderResumedMs: null, endMs: null,
        outcome: 'active', phase: 'lost', elapsedMs: null, activeAtLoss: isActiveNow, token: rtoken,
      };
      activeIncidents.set(token.key, inc);
      lastIncidentByToken.set(token.key, inc);
      incidentHistory.push(inc);
      if (incidentHistory.length > 64) incidentHistory.shift();
    } catch (e) { lastHookError = errText(e); }
  }
  function finishIncidentTimeout(inc, endT) {
    let ok = false;
    try { ok = recovery.finish(inc.token, endT, 'timeout'); } catch { ok = false; }
    if (ok) { inc.endMs = endT; inc.outcome = 'timeout'; inc.phase = 'timeout'; inc.elapsedMs = Math.max(0, endT - inc.beginMs); }
    else incidentFinishRejected += 1;
    return ok;
  }
  function onContextRestoredEvent(canvas, token) {
    try {
      if (!token) return;
      const t = monoEventMs();
      gaps.contextRestored += 1;
      contextGeneration += 1;
      invalidatePendingTicket('context-restored'); // restored도 컨텍스트 세대 변경 — 구 ticket 무효
      lostCanvases.delete(token.key);
      const isActive = !!(activeRenderCanvasToken && activeRenderCanvasToken.key === token.key);
      if (isActive) {
        lastTickNow = null;
        lastSuccessfulRenderBeginAt = null;
        memPendingGap = true;
        if (gpuGl && canvas === activeRenderCanvas) {
          try { if (gpuGl) gpuExt = gpuGl.getExtension(GPU_EXT_NAME) || null; } catch { /* noop */ }
          finalizeGpuQueries('context-restored');
          invalidateGpu('context-restored');
          const info = readGlInfo(gpuGl); glInfo = info;
        }
        if (running && !isHidden()) scheduleSampler();
      }
      const inc = activeIncidents.get(token.key);
      if (inc && (inc.phase === 'lost' || inc.phase === 'event-restored')) {
        const elapsed = Math.max(0, t - inc.beginMs);
        inc.eventRestoredMs = t;
        if (elapsed >= T.recoveryBudgetMs) {
          // 이미 예산 초과: 이벤트는 기록하되 복구 성공으로 만들지 않는다
          finishIncidentTimeout(inc, inc.beginMs + T.recoveryBudgetMs);
          inc.phase = 'timeout'; inc.outcome = 'timeout';
          activeIncidents.delete(token.key);
          gaps.lateRestore += 1;
        } else {
          // restored 이벤트는 event-restored로만 기록 — 실제 render 재개는 별도로 기다린다
          inc.phase = 'event-restored';
          inc.outcome = 'event-restored';
          inc.elapsedMs = elapsed;
        }
      } else {
        // 이 캔버스에 활성 incident 없음 — 다른 캔버스의 incident를 절대 완료하지 않는다
        const last = lastIncidentByToken.get(token.key);
        if (last && last.outcome === 'timeout') {
          last.eventRestoredMs = t; last.postTimeoutRestoredMs = t;
          gaps.lateRestore += 1;
          restoreEvents.push({ canvasKey: token.key, canvasId: token.id, timeMs: t, outcome: 'late-event-restored' });
        } else {
          gaps.orphanRestores += 1;
          restoreEvents.push({ canvasKey: token.key, canvasId: token.id, timeMs: t, outcome: 'event-restored-no-incident' });
        }
        if (restoreEvents.length > 32) restoreEvents.shift();
      }
      if (isActive && gpuGl && canvas === activeRenderCanvas) refreshIdentityIfChanged('context-restored');
      if (isActive && running && !isHidden()) scheduleSampler();
    } catch (e) { lastHookError = errText(e); }
  }
  function handleRenderResume(inc, t) {
    // restored 이벤트(event-restored) 후 실제 게임 render가 재개됐을 때만 복구 완료로 확정한다.
    if (!inc || inc.phase !== 'event-restored') return;
    const elapsed = Math.max(0, t - inc.beginMs);
    if (elapsed >= T.recoveryBudgetMs) {
      finishIncidentTimeout(inc, inc.beginMs + T.recoveryBudgetMs);
      inc.phase = 'timeout'; inc.outcome = 'timeout';
      activeIncidents.delete(inc.tokenKey);
      gaps.lateRestore += 1;
      return;
    }
    let ok = false;
    try { ok = recovery.finish(inc.token, t, 'recovered'); } catch { ok = false; }
    if (ok) {
      inc.phase = 'recovered'; inc.outcome = 'recovered'; inc.endMs = t; inc.renderResumedMs = t; inc.elapsedMs = elapsed;
      renderResumedAfterRestore += 1;
    } else incidentFinishRejected += 1;
    activeIncidents.delete(inc.tokenKey);
  }
  function stepRecoveryTimeout(now) {
    if (activeIncidents.size === 0) return;
    try {
      const t = monoEventMs(now);
      for (const [tokKey, inc] of [...activeIncidents]) {
        if (t - inc.beginMs < T.recoveryBudgetMs) continue;
        finishIncidentTimeout(inc, inc.beginMs + T.recoveryBudgetMs);
        activeIncidents.delete(tokKey);
      }
    } catch (e) { lastHookError = errText(e); }
  }

  // ── 메모리 추세 (#613) ──
  function stepMemoryCycle(now) {
    if (!memorySupported || isActiveCanvasLost()) return;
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

  // ── 렌더 증거 ──
  function buildRenderEvidence(now) {
    const t = now === undefined ? nowMs() : now;
    const ageMs = lastRenderNowMs === null ? null : Math.max(0, t - lastRenderNowMs);
    const activeLost = isActiveCanvasLost();
    const activeRender = activeRenderFramesSession > 0;
    const activeNow = !!(activeRender && ageMs !== null && ageMs <= T.renderStaleMs && !activeLost);
    const rendererLabel = gpuGl ? (glInfo.renderer || 'webgl2-unspecified') : 'unavailable';
    const scenario = activeRenderScenario;
    const scenarioKnown = DEVQA_GAME_SCENARIOS.includes(scenario);
    return {
      source: 'game-render-entry-bridge',
      measurement: 'successful-endRender-only',
      activeRender, activeNow, activeRenderFrames: activeRenderFramesSession, totalActiveRenderFrames: activeRenderFramesTotal,
      attempts: renderAttemptsSession, totalAttempts: renderAttemptsTotal,
      drawAttempted: renderAttemptsSession, drawSucceeded: drawSucceededSession,
      drawFailed: renderDrawFailuresSession, drawInterrupted: drawInterruptedSession,
      totalDrawAttempted: renderAttemptsTotal, totalDrawSucceeded: drawSucceededTotal,
      totalDrawFailed: renderDrawFailuresTotal, totalDrawInterrupted: drawInterruptedTotal,
      drawInvariant: {
        attempted: renderAttemptsSession, succeeded: drawSucceededSession, failed: renderDrawFailuresSession, interrupted: drawInterruptedSession,
        balanced: renderAttemptsSession === drawSucceededSession + renderDrawFailuresSession + drawInterruptedSession,
        totalBalanced: renderAttemptsTotal === drawSucceededTotal + renderDrawFailuresTotal + drawInterruptedTotal,
        rule: 'drawAttempted === drawSucceeded + drawFailed + interrupted',
      },
      ticketGuard: {
        pending: !!pendingTicket, epoch, generation: contextGeneration,
        ticketsInvalidated: ticketsInvalidatedSession, totalTicketsInvalidated: ticketsInvalidatedTotal,
        staleEndRenderIgnored, mode: 'weakmap-exact-one-shot',
      },
      drawFailures: renderDrawFailuresSession, totalDrawFailures: renderDrawFailuresTotal,
      invalidFrames: renderDrawFailuresSession, lastDrawFailureAt, lastDrawFailureMsg,
      lastRenderAgeMs: ageMs === null ? null : Math.round(ageMs),
      scenario, scenarioKnown, scenariosObserved: [...new Set([...renderByToken.values()].map((r) => r.scenario).filter(Boolean))],
      runId: 'darksalt-run-e' + epoch + '-s' + sessionSeq,
      build: buildId,
      buildMeta: { value: buildId, basis: 'host-reported', exact: false, source: buildSource, note: BUILD_NOTE },
      renderer: rendererLabel, rendererAvailable: !!gpuGl,
      canvasId: activeRenderCanvasToken ? activeRenderCanvasToken.id : null,
      canvasKey: activeRenderCanvasToken ? activeRenderCanvasToken.key : null,
      canvasSeq: activeRenderCanvasToken ? activeRenderCanvasToken.canvasSeq : null,
      glSeq: activeRenderCanvasToken ? activeRenderCanvasToken.glSeq : null,
      renderTargetSwitches, renderSwitches, renderResumedAfterRestore,
      identityChanges: gaps.identityChanges,
    };
  }

  // ── 분류·보고 ──
  function collectState(nowArg) {
    const now = nowArg === undefined ? nowMs() : nowArg;
    const windowSnap = frameStats.snapshot();
    const windowCount = windowSnap.count || 0;
    const sessionSnap = hist.snapshot();
    const sessionSamples = sessionSnap.count;
    const sessionObserved = sessionSnap.sum;
    const wall = visibleWallMs(now);
    const coverage = wall > 0 ? Math.min(1, sessionObserved / wall) : 0;
    const durationMs = Math.max(0, Math.round(sessionObserved));
    const droppedFromRing = Math.max(0, sessionSamples - flushedSamples - ringCount);
    const gpu = gpuSummaryRaw();
    const memEv = memorySupported ? memoryEvidence.snapshot() : null;
    const render = buildRenderEvidence(now);
    let recSnap = null;
    try { recSnap = recovery.snapshot(); } catch { recSnap = null; }
    const rawValues = {
      meanFps: sessionSamples > 0 && sessionSnap.meanFps != null ? sessionSnap.meanFps : null,
      p95FrameMs: sessionSamples > 0 && sessionSnap.p95Ms != null ? sessionSnap.p95Ms : null,
      p99FrameMs: sessionSamples > 0 && sessionSnap.p99Ms != null ? sessionSnap.p99Ms : null,
      overBudgetRatio: sessionSamples > 0 ? sessionSnap.overBudget / sessionSamples : null,
      gpuMeanMs: gpu.resolved > 0 ? gpu.meanMsRaw : null,
      memorySuspectBlocks: memEv ? memEv.suspect : null,
    };
    const evidenceMetrics = manifest.metrics.map((m) => ({ id: m.id, unit: m.unit, value: rawValues[m.id] === undefined ? null : rawValues[m.id] }));
    let gateResult = Object.freeze({ status: 'invalid', policyId: manifest.id, attested: false });
    try {
      gateResult = policyGate.evaluate({
        policyId: manifest.id, scenario: manifest.scenario, device: identity.deviceId, renderer: identity.rendererId,
        source: identity.source, durationMs, samples: sessionSamples, coverage, metrics: evidenceMetrics,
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
    const classification = deriveClassification({
      gateResult, sessionSamples, durationMs, coverage, render, recSnap, rawValues,
    });
    return {
      now, windowSnap, windowCount, sessionSnap, sessionSamples, sessionObserved, wall, coverage, durationMs,
      droppedFromRing, gpu, memEv, rawValues, gateResult, ev608, recSnap, render, classification,
    };
  }

  function deriveClassification({ gateResult, sessionSamples, durationMs, coverage, render, recSnap, rawValues }) {
    const reasons = [];
    const add = (r) => { if (r && !reasons.includes(r)) reasons.push(r); };
    let status = gateResult.status;
    const integrity = [];
    // 렌더/증거 무결성 사유를 먼저 기록한다 — 대표 reason은 'no-active-render' 등 핵심 사유가 된다.
    if (!render.activeRender) { add('no-active-render'); integrity.push('no-active-render'); }
    else if (!render.activeNow) { add('render-stale'); integrity.push('render-stale'); }
    if (!render.rendererAvailable || render.renderer === 'unavailable') { add('renderer-unavailable'); integrity.push('renderer-unavailable'); }
    if (!render.scenarioKnown) { add('scenario-unknown'); integrity.push('scenario-unknown'); }
    if (priorSegments.length > 0 || gaps.identityChanges > 0) { add('identity-changed'); integrity.push('identity-changed'); }
    if (recSnap && recSnap.active > 0) { add('recovery-active'); integrity.push('recovery-active'); }
    if (gaps.gpuDisjoint > 0) { add('gpu-disjoint-invalidated'); integrity.push('gpu-disjoint-invalidated'); }
    const activeRecoveryFailure = incidentHistory.some((i) => i.activeAtLoss && i.outcome === 'timeout');
    if (activeRecoveryFailure) { status = 'fail'; add('recovery-timeout'); }
    else if (recSnap && (recSnap.timedOut > 0 || recSnap.overBudget > 0)) add('recovery-timeout-inactive');
    if (gaps.lateRestore > 0) add('late-restore');
    // 게이트가 incomplete/fail인 이유를 세부 기록
    if (gateResult.status === 'incomplete' || gateResult.status === 'fail') {
      if ((gateResult.missing || 0) > 0) add('required-metric-missing');
      if ((gateResult.failed || 0) > 0) add('metric-limit-failed');
      if (durationMs < manifest.minDurationMs) add('duration-below-min');
      if (sessionSamples < manifest.minSamples) add('samples-below-min');
      if (coverage < manifest.minCoverage) add('coverage-below-min');
      if (identity.source !== 'physical-device') add('source-' + identity.source);
    }
    if (status === 'reported-pass' && integrity.length > 0) status = 'incomplete';
    if (status === 'reported-pass' && reasons.length > 0) status = 'incomplete';
    const priorIssues = priorSegments.map((s) => ({
      segment: s.segmentSeq, identity: s.identity, status: s.status, reasons: s.reasons,
      sessionSamples: s.sessionSamples, sessionDurationMs: s.sessionDurationMs,
      gaps: s.gaps, recovery: s.recovery,
    }));
    return {
      ...gateResult,
      status,
      reason: reasons[0] || null,
      reasons,
      integrityProblems: integrity,
      identityChanged: priorSegments.length > 0 || gaps.identityChanges > 0,
      priorIssues,
      evidence: {
        activeRenderFrames: render.activeRenderFrames, activeNow: render.activeNow, renderer: render.renderer,
        scenario: render.scenario, build: render.build, runId: render.runId,
      },
    };
  }

  function buildReport() {
    const st = collectState();
    const { windowSnap, windowCount, sessionSnap, sessionSamples, sessionObserved, coverage, durationMs, droppedFromRing, gpu, memEv, rawValues, recSnap, render, classification, ev608 } = st;
    let viewport = { width: null, height: null, dpr: null };
    try {
      viewport = {
        width: Number.isFinite(E.innerWidth) ? E.innerWidth : (Number.isFinite(win.innerWidth) ? win.innerWidth : null),
        height: Number.isFinite(E.innerHeight) ? E.innerHeight : (Number.isFinite(win.innerHeight) ? win.innerHeight : null),
        dpr: Number.isFinite(E.devicePixelRatio) ? E.devicePixelRatio : (Number.isFinite(win.devicePixelRatio) ? win.devicePixelRatio : null),
      };
    } catch { /* noop */ }
    let canvasMeta = { id: activeRenderCanvas && activeRenderCanvas.id ? String(activeRenderCanvas.id) : null, width: null, height: null };
    try {
      if (activeRenderCanvas) {
        const r = typeof activeRenderCanvas.getBoundingClientRect === 'function' ? activeRenderCanvas.getBoundingClientRect() : null;
        canvasMeta.width = Math.round((r && Number.isFinite(r.width) ? r.width : activeRenderCanvas.width) || 0) || null;
        canvasMeta.height = Math.round((r && Number.isFinite(r.height) ? r.height : activeRenderCanvas.height) || 0) || null;
      }
    } catch { /* noop */ }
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
      '프레임 간격 표본은 rAF 발화가 아니라 draw 성공 후 호출된 endRender(ticket,{success:true})의 render 시작 시각 간격(performance.now)만 기록한다. idle rAF·draw throw 프레임은 평가 표본이 아니다.',
      'beginRender()는 측정 개시만 담당한다 — 평가 표본(히스토그램·window·커버리지)·활성 render 증거·#614 복구 완료는 성공한 endRender(ticket,{success:true})가 도착했을 때만 반영되고, draw 실패는 invalid(drawFailures)로 기록된다.',
      'GPU 타이밍은 게임 render 진입점의 beginRender/endRender(실제 render begin/end)에서만 owner 쿼리로 계측하며 rAF 틱 사이에 쿼리를 열지 않는다. 훅은 캔버스 getContext()를 호출하지 않는다.',
      '정책 판정은 window가 아니라 세션 누적(histogram) 기준이다. windowFps/windowSamples는 최근 링버퍼(밀려난 샘플 droppedFromRing 분리)이고 sessionSamples/sessionDurationMs와 분리된다.',
      'reported-pass는 성공한 활성 게임 render 증거(activeRenderFrames>0·신선한 마지막 render·renderer 사용 가능·알려진 시나리오)가 있을 때만 가능하다. 없으면 incomplete(reason:no-active-render).',
      'restored 이벤트는 event-restored로만 기록하며, 복구 완료(recovered)는 실제 성공 endRender가 도착했을 때만 확정한다. 캔버스/컨텍스트별로 incident를 분리해 다른 캔버스(또는 같은 id의 새 객체)의 restored가 incident를 완료하지 않는다.',
      'canvas 토큰 키는 DOM id가 아니라 WeakMap 기반 캔버스 객체 seq + GL 세대 seq(canvasSeq·glSeq)다 — 같은 id라도 새 객체·새 GL이면 다른 토큰이며 교체 시 옛 listener를 정리한다.',
      'build(' + buildId + ')는 URL/캐시 버전(?v=)에서 읽은 host-reported 참고값이며 #633 exact build40 증거가 아니다.',
      gpu.note,
      '메모리: ' + (memorySupported ? MEMORY_NOTE : 'performance.memory 미지원 — 측정 불가(추정 없음). ' + MEMORY_NOTE),
      '정책 임계값·필수 manifest는 훅 소스의 동결된 DEVQA_TRUSTED_POLICY에서만 온다(URL·증거 자가 선언 불가).',
      '경량 DEVQA 배지는 ?devqa=1 또는 콘솔 installDeviceQaHook(globalThis,{force:true})로만 표시되며 일반 화면에는 나타나지 않는다. identity는 동적 재확인되며 변경 시 새 세그먼트를 시작한다.',
    ];
    const metricsReport = manifest.metrics.map((m) => {
      const v = rawValues[m.id];
      const has = typeof v === 'number' && Number.isFinite(v);
      return { id: m.id, unit: m.unit, direction: m.direction, limit: m.limit, required: m.required, value: has ? round(v, 4) : null, pass: has ? (m.direction === 'min' ? v >= m.limit : v <= m.limit) : null };
    });
    const sessionMeanFps = round(sessionSnap.meanFps, 2);
    const sessionLow1 = round(sessionSnap.low1Fps, 2);
    const report = {
      schema: DEVQA_REPORT_SCHEMA,
      generatedAt: (() => { try { return new Date().toISOString(); } catch { return null; } })(),
      hook: { id: DEVQA_HOOK_ID, version: DEVQA_HOOK_VERSION, modules: { ...DEVQA_MODULES } },
      hostReported: true,
      attested: false,
      session: {
        epoch, sessionSeq, segmentSeq, sessionId: memoryContextId || ('darksalt-page-session-' + sessionSeq),
        running, started,
        windowFps: round(windowSnap.meanFps, 2), windowSamples: windowCount, windowObservedMs: round(windowSnap.observedMs, 1),
        sessionDurationMs: round(sessionObserved, 1), sessionSamples, sessionFps: sessionMeanFps, sessionOverBudget: sessionSnap.overBudget,
        durationMs, samples: sessionSamples, coverage: round(coverage, 4), sessionCoverage: round(coverage, 4),
        visibleWallMs: round(st.wall, 1), sessionObservedMs: round(sessionObserved, 1),
        droppedFromRing, flushedSamples, ringCapacity: T.frameCapacity, ringSamples: ringCount,
        frameIndex, identityChanged: classification.identityChanged, priorSegmentCount: priorSegments.length,
      },
      device: {
        source: identity.source, basis: 'host-reported', attested: false,
        physicalDeviceHostReported: identity.source === 'physical-device',
        deviceClass: identity.deviceClass, ua: identity.ua, platform: identity.platform, language: identity.language,
        maxTouchPoints: identity.maxTouchPoints, hardwareConcurrency: identity.hardwareConcurrency, deviceMemoryGb: identity.deviceMemoryGb,
        viewport, canvas: canvasMeta,
        renderer: render.renderer, rendererAvailable: render.rendererAvailable, rendererId: identity.rendererId,
        webgl: { context: gpuGl ? 'webgl2' : 'unavailable', vendor: glInfo.vendor, renderer: glInfo.renderer },
        heuristic: { ...identity.signals },
      },
      policy: {
        id: manifest.id, scenario: manifest.scenario, device: identity.deviceId, renderer: identity.rendererId,
        minDurationMs: manifest.minDurationMs, minSamples: manifest.minSamples, minCoverage: manifest.minCoverage,
        trustedSource: 'hook-source-frozen-manifest', attested: false,
        metrics: manifest.metrics.map((m) => ({ id: m.id, unit: m.unit, direction: m.direction, limit: m.limit, required: m.required })),
      },
      render,
      buildMeta: { value: buildId, basis: 'host-reported', exact: false, source: buildSource, note: BUILD_NOTE },
      classification: { ...classification },
      evidenceClassification: { ...ev608 },
      metrics: metricsReport,
      frameTiming: {
        budgetMs: round(T.frameBudgetMs, 3),
        // top-level = 현재 window(최근 링버퍼) — 하위 window/session과 혼용하지 않는다
        samples: windowCount,
        meanFps: round(windowSnap.meanFps, 2),
        low1Fps: round(windowSnap.low1Fps, 2),
        meanIntervalMs: windowCount > 0 ? round(windowSnap.observedMs / windowCount, 3) : null,
        p95Ms: round(windowSnap.p95Ms, 2),
        p99Ms: round(windowSnap.p99Ms, 2),
        maxMs: round(windowSnap.maxMs, 2),
        observedMs: round(windowSnap.observedMs, 1),
        frameDrops: windowSnap.overBudget || 0,
        overBudget: windowSnap.overBudget || 0,
        overBudgetPct: windowCount > 0 ? round((windowSnap.overBudget / windowCount) * 100, 2) : 0,
        severeDrops,
        window: {
          samples: windowCount,
          meanFps: round(windowSnap.meanFps, 2),
          low1Fps: round(windowSnap.low1Fps, 2),
          p95Ms: round(windowSnap.p95Ms, 2),
          p99Ms: round(windowSnap.p99Ms, 2),
          maxMs: round(windowSnap.maxMs, 2),
          overBudget: windowSnap.overBudget || 0,
          observedMs: round(windowSnap.observedMs, 1),
          capacity: T.frameCapacity,
        },
        session: {
          samples: sessionSamples,
          durationMs: round(sessionObserved, 1),
          observedMs: round(sessionObserved, 1),
          meanFps: sessionMeanFps,
          low1Fps: sessionLow1,
          p95Ms: round(sessionSnap.p95Ms, 2),
          p99Ms: round(sessionSnap.p99Ms, 2),
          maxMs: round(sessionSnap.maxMs, 2),
          overBudget: sessionSnap.overBudget || 0,
          overBudgetRatio: sessionSamples > 0 ? round((sessionSnap.overBudget || 0) / sessionSamples, 4) : null,
          severeDrops: sessionSevereDrops,
          coverage: round(coverage, 4),
          droppedFromRing,
        },
        droppedFromRing,
        gaps: { ...gaps },
        note: '성공한 endRender(ticket,{success:true})의 render 시작 시각 간격(performance.now)만 기록 — idle rAF·draw 실패 프레임 제외 · display scanout/CPU/GPU time 아님 · budgetMs=60Hz 예산+0.5ms 계측 허용 오차 · window=최근 링버퍼, session=세션 누적(정책 판정 기준)',
      },
      gpuTiming: {
        supported: gpu.supported, source: gpu.source, glContextFound: gpu.glContextFound,
        samples: gpu.resolved, resolved: gpu.resolved, unknown: gpu.unknown, disjointResults: gpu.disjointResults,
        disjointEvents: gpu.disjointEvents, invalidatedPending: gpu.invalidatedPending, pendingResets: gpu.pendingResets,
        registerRejected: gpu.registerRejected, externalQuerySkips: gpu.externalQuerySkips,
        pendingNow: gpu.pendingNow, activeQuery: gpu.activeQuery, deadlineFrames: gpu.deadlineFrames,
        queries: gpu.queries,
        renderCpu: gpu.renderCpu,
        meanMs: gpu.meanMs, p95Ms: gpu.p95Ms, maxMs: gpu.maxMs, note: gpu.note,
      },
      memory: memoryReport,
      recovery: {
        status: recSnap ? recSnap.status : 'invalid',
        active: recSnap ? recSnap.active : 0, completed: recSnap ? recSnap.completed : 0,
        interrupted: recSnap ? recSnap.interrupted : 0, timedOut: recSnap ? recSnap.timedOut : 0,
        overBudget: recSnap ? recSnap.overBudget : 0, maxMs: recSnap ? recSnap.maxMs : null,
        contextLostEvents: gaps.contextLost, contextRestoredEvents: gaps.contextRestored,
        lateRestore: gaps.lateRestore, orphanRestores: gaps.orphanRestores,
        duplicateLostEvents, beginRejected: incidentBeginRejected, finishRejected: incidentFinishRejected,
        budgetMs: T.recoveryBudgetMs,
        incidents: incidentHistory.slice(-16).map((i) => ({
          id: i.id, canvasKey: i.canvasKey, canvasId: i.canvasId, canvasSeq: i.canvasSeq, glSeq: i.glSeq, beginMs: i.beginMs,
          eventRestoredMs: i.eventRestoredMs, renderResumedMs: i.renderResumedMs, endMs: i.endMs,
          outcome: i.outcome, phase: i.phase, elapsedMs: i.elapsedMs, activeAtLoss: i.activeAtLoss,
        })),
        restoreEvents: restoreEvents.slice(-16).map((e) => ({ ...e })),
        note: 'restored 이벤트는 event-restored로만 기록되며 실제 render 재개(render-resumed)와 구분된다. 캔버스/컨텍스트별로 incident를 분리한다.',
      },
      priorSegments: priorSegments.map((s) => ({
        segmentSeq: s.segmentSeq, epoch: s.epoch, sessionSeq: s.sessionSeq, identityKey: s.identityKey, reason: s.reason,
        identity: s.identity, status: s.status, reasons: s.reasons, sessionSamples: s.sessionSamples, sessionDurationMs: s.sessionDurationMs,
        meanFps: s.meanFps, p95Ms: s.p95Ms, p99Ms: s.p99Ms, overBudget: s.overBudget, coverage: s.coverage,
        activeRenderFrames: s.activeRenderFrames, gaps: s.gaps, recovery: s.recovery,
      })),
      gaps: { ...gaps },
      lastHookError,
      notes,
    };
    // 자동플레이 하네스가 설치되어 있으면 보고서 JSON에 최신 스냅샷을 첨부한다(미설치 시 키 없음 · 기존 계약 무변경).
    try {
      const ap = E && E.__DARKSALT_DEVQA_AUTOPLAY__;
      if (ap && typeof ap.getAttachableReport === 'function') {
        const ar = ap.getAttachableReport();
        if (ar && typeof ar === 'object') report.autoplayReport = ar;
      }
    } catch { /* 자동플레이 첨부 실패는 훅 보고에 영향 없음 */ }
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
    frameIndex += 1;
    // 5) 캔버스 재발견 (던전 캔버스는 동적 생성) — 컨텍스트 손실 중에도 교체된 캔버스 객체를 찾는다
    if (frameIndex % 30 === 0) discoverTargets();
    if (isActiveCanvasLost()) {
      lastTickNow = null;
      stepRecoveryTimeout(now);
      if (badgeRoot && now - lastUiUpdate >= 250) { lastUiUpdate = now; updateBadge(); }
      return;
    }
    // 1) 프레임 간격(#609)은 rAF 틱이 아니라 draw 성공 후 endRender(ticket,{success:true})에서만 기록한다
    //    (recordRenderInterval — idle rAF·draw throw 프레임은 평가 표본에서 제외).
    // 2) GPU 타이밍 (#612) — disjoint 확인 + 종료된 owner 쿼리 결과 폴링/마감(새 쿼리는 beginRender에서만)
    checkDisjoint();
    pollGpuQueries();
    // 3) 메모리 (#613) · 4) 복구 타임아웃 (#614)
    stepMemoryCycle(now);
    stepRecoveryTimeout(now);
    // 6) identity/렌더러 주기 재확인 (동적 WebGL/SwiftShader 전환 감지)
    if (frameIndex % T.identityRecheckFrames === 0) refreshIdentityIfChanged('periodic');
    // 7) 배지 UI 갱신(스로틀)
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
        lastSuccessfulRenderBeginAt = null;
        invalidatePendingTicket('visibility-hidden');
        finalizeGpuQueries('visibility-hidden');
        if (samplerId != null && cafFn) { try { cafFn(samplerId); } catch { /* noop */ } samplerId = null; }
      } else {
        if (!suspendedHidden) return;
        suspendedHidden = false;
        gaps.visibilityResume += 1;
        memPendingGap = true;
        lastTickNow = null;
        lastSuccessfulRenderBeginAt = null;
        if (running) { resumeWall(); scheduleSampler(); }
      }
    } catch (e) { lastHookError = errText(e); }
  }

  // ── exact one-shot ticket guard ──
  // ticket 객체(WeakMap 키)별 1회용 레코드: epoch(세션)·contextGeneration·정확한 pending 객체 일치·consumed 상태를 모두 검사한다.
  function invalidatePendingTicket(reason) {
    const rec = pendingTicketRec;
    if (!rec) return false;
    pendingTicket = null; pendingTicketRec = null;
    if (!rec.invalidated) { rec.invalidated = true; rec.invalidatedReason = reason || 'invalidated'; rec.consumed = true; }
    if (!rec.outcomeCounted) {
      rec.outcomeCounted = true;
      drawInterruptedSession += 1; drawInterruptedTotal += 1;
      ticketsInvalidatedSession += 1; ticketsInvalidatedTotal += 1;
    }
    // 소유 GPU 쿼리는 ticket 유효성과 별개로 즉시 1회 end→delete 보장(이미 정리됐으면 noop).
    if (rec.queryOwned && rec.query && activeGpuQuery && activeGpuQuery.query === rec.query) closeActiveOwnerQuery();
    return true;
  }
  function ticketStillValid(ticket, rec) {
    if (!ticket || !rec) return false;
    if (rec.consumed || rec.invalidated) return false; // one-shot: 이미 소비/무효화된 ticket
    if (rec.epoch !== epoch) return false;               // reset/새 세션 epoch 불일치
    if (rec.generation !== contextGeneration) return false; // 컨텍스트 세대 변경
    if (pendingTicket !== ticket || pendingTicketRec !== rec) return false; // pending exact identity
    if (rec.tokenKey) {
      if (lostCanvases.has(rec.tokenKey)) return false;
      const st = rec.canvas ? canvasTokens.get(rec.canvas) : null;
      if (st) {
        const cur = tokenForCanvas(rec.canvas);
        if (cur.key !== rec.tokenKey) return false; // 같은 캔버스의 GL 세대 변경
      }
    }
    return true;
  }

  // ── 게임 render 진입점 브리지 ──
  // beginRender(meta): 실제 render 시작 직전 호출 — 측정 개시만 담당한다(표본·복구·활성 증거로 계상하지 않는다).
  //   meta = { canvas, gl, scenario }
  // endRender(ticket, { success }): 실제 render 종료 직후 finally에서 호출. draw 성공 후에만 success:true를 넘긴다.
  //   · success===true → 평가 표본(간격 histogram/window/커버리지)·활성 render 증거·#614 복구 완료를 반영
  //   · 그 외(draw throw/중단) → invalid(drawFailures)로 기록하고 표본·복구에서 제외. 훅이 소유한 쿼리는 성공·실패와 무관하게 1회 end→delete.
  function beginRender(meta) {
    let ticket = null, rec = null;
    try {
      if (destroyed) return null;
      const m = meta || {};
      const now = nowMs();
      const canvas = m.canvas || null;
      // 이전에 열린(끝나지 않은) ticket은 새 begin으로 대체 → 즉시 무효화(interrupted). 소유 GPU 쿼리도 1회 end→delete.
      if (pendingTicketRec) invalidatePendingTicket('overlap');
      if (activeGpuQuery) finalizeGpuQueries('overlap');
      if (canvas) bindCanvas(canvas);

      let glChanged = false;
      if (m.gl !== undefined) glChanged = adoptGl(m.gl || null, canvas);
      const token = canvas ? tokenForCanvas(canvas) : null;
      if (glChanged) refreshIdentityIfChanged('gl-adopted');

      const base = { token, canvas, tokenKey: token ? token.key : null, canvasSeq: token ? token.canvasSeq : null, glSeq: token ? token.glSeq : null };
      if (token && lostCanvases.has(token.key)) return { ...base, accepted: false, noQuery: true, reason: 'canvas-lost' };
      if (!running) return { ...base, accepted: false, noQuery: true, reason: 'stopped' };

      const scenario = typeof m.scenario === 'string' && m.scenario ? m.scenario.slice(0, 64) : 'unknown';
      renderSeq += 1; ticketGenSeq += 1;
      renderAttemptsSession += 1; renderAttemptsTotal += 1; // drawAttempted
      ticket = { ...base, accepted: true, renderSeq, ticketGen: ticketGenSeq, scenario, beginAt: now, noQuery: true };
      rec = {
        ticketGen: ticketGenSeq, epoch, generation: contextGeneration,
        tokenKey: base.tokenKey, canvasSeq: base.canvasSeq, glSeq: base.glSeq, canvas,
        consumed: false, invalidated: false, invalidatedReason: null, outcomeCounted: false,
        queryOwned: false, query: null,
      };
      pendingTicket = ticket; pendingTicketRec = rec;
      ticketRecords.set(ticket, rec);

      // GPU owner 쿼리 begin (실제 render begin에서만)
      if (!gpuGl || !gpuExt) return ticket;
      if (checkDisjoint()) return ticket;
      if (externalQueryActive()) { gpuExternalSkips += 1; return ticket; }
      let q = null;
      try { q = gpuGl.createQuery(); } catch { q = null; }
      if (!q) return ticket;
      try {
        gpuGl.beginQuery(gpuExt.TIME_ELAPSED_EXT, q);
      } catch {
        try { gpuGl.deleteQuery(q); } catch { /* noop */ }
        gpuQueriesAborted += 1; // 생성 실패는 created/ended/deleted 불변식에 넣지 않는다
        return ticket;
      }
      gpuQueriesCreated += 1; gpuQueriesBegun += 1;
      activeGpuQuery = { query: q, startedAt: now, canvasKey: token ? token.key : null, renderSeq };
      ticket.queryOwned = true; ticket.query = q; ticket.noQuery = false;
      rec.queryOwned = true; rec.query = q;
      return ticket;
    } catch (e) {
      lastHookError = errText(e);
      if (rec && pendingTicketRec === rec) invalidatePendingTicket('begin-error');
      return null;
    }
  }
  function endRender(ticket, result) {
    try {
      if (!ticket) return;
      const success = !!(result && result.success === true); // explicit success만 인정
      const now = nowMs();
      const rec = ticketRecords.get(ticket);
      const valid = ticketStillValid(ticket, rec);
      if (!valid) {
        staleEndRenderIgnored += 1; // double end / stale(old end) / 위조 ticket은 완전 무시
      } else {
        // exact pending ticket 1회 소비(one-shot). 이후 같은 ticket의 endRender는 항상 무시된다.
        rec.consumed = true; rec.outcomeCounted = true;
        pendingTicket = null; pendingTicketRec = null;
      }
      // owner GPU 쿼리 정리 — ticket 유효성과 무관하게 1회만 end→delete (이미 정리됐으면 activeGpuQuery가 null이라 noop)
      if (ticket.queryOwned && ticket.query && activeGpuQuery && activeGpuQuery.query === ticket.query) {
        const aq = activeGpuQuery; activeGpuQuery = null;
        try { if (gpuGl && gpuExt) gpuGl.endQuery(gpuExt.TIME_ELAPSED_EXT); } catch { /* noop */ }
        gpuQueriesEnded += 1; // owner 논리 수명: end 시도 1회로 계상(불변식 created===ended===deleted 유지)
        if (valid && success) {
          const cpuMs = Math.max(0, now - aq.startedAt);
          renderCpuSum += cpuMs; renderCpuSamples += 1; if (cpuMs > renderCpuMax) renderCpuMax = cpuMs;
          gpuTimelineFrame += 1;
          let tkn = null;
          try { tkn = timingAlign.register(gpuTimelineFrame, cpuMs); } catch { tkn = null; }
          if (tkn) {
            pendingGpuQueries.set(gpuTimelineFrame, { query: aq.query, token: tkn, frame: gpuTimelineFrame });
          } else {
            try { if (gpuGl) gpuGl.deleteQuery(aq.query); } catch { /* noop */ }
            gpuQueriesDeleted += 1; gpuRegisterRejected += 1;
          }
        } else {
          try { if (gpuGl) gpuGl.deleteQuery(aq.query); } catch { /* noop */ }
          gpuQueriesDeleted += 1; // 무효/draw 실패 프레임의 쿼리는 즉시 삭제(표본·정렬에 넣지 않는다)
        }
      }
      if (!valid) return;
      if (!success) {
        // draw throw/중단 → invalid 기록(표본·복구·활성 render로 반영하지 않는다)
        renderDrawFailuresSession += 1; renderDrawFailuresTotal += 1;
        lastDrawFailureAt = now;
        lastDrawFailureMsg = (result && result.error != null) ? String(result.error).slice(0, 200) : 'draw-not-confirmed';
        lastSuccessfulRenderBeginAt = null;
        return;
      }
      drawSucceededSession += 1; drawSucceededTotal += 1;
      completeSuccessfulRender(ticket, now);
    } catch (e) { lastHookError = errText(e); }
  }
  function recordRenderInterval(dt) {
    if (!(typeof dt === 'number' && Number.isFinite(dt) && dt > 0)) return;
    if (dt > T.gapThresholdMs) {
      // 탭 스로틀/장기 정지: 구간을 끊고 갭으로 보고(큰 간격을 프레임으로 기록하지 않음)
      flushFrameSegment();
      gaps.wallGapMs += dt;
      gaps.stallGaps += 1;
      return;
    }
    if (dt < 0.001) return;
    renderSampleSeq += 1;
    let okRec = false;
    try { okRec = frameStats.record(renderSampleSeq, dt); } catch (e) { lastHookError = errText(e); }
    if (okRec) {
      ringCount = Math.min(T.frameCapacity, ringCount + 1);
      try { hist.record(dt); } catch { /* noop */ }
      if (dt > T.frameBudgetMs * 2) { severeDrops += 1; sessionSevereDrops += 1; }
    }
  }
  function completeSuccessfulRender(ticket, now) {
    const token = ticket.token || null;
    const canvas = ticket.canvas || null;
    const scenario = ticket.scenario || 'unknown';
    const rendererLabel = gpuGl ? (glInfo.renderer || 'webgl2-unspecified') : 'unavailable';

    // 활성 render 증거 — draw 성공이 확인된 프레임만 계상
    if (token) {
      const prevKey = activeRenderCanvasToken ? activeRenderCanvasToken.key : null;
      if (prevKey && prevKey !== token.key) { renderTargetSwitches += 1; }
      let rrec = renderByToken.get(token.key);
      if (!rrec) { rrec = { canvasKey: token.key, canvasId: token.id, canvasSeq: token.canvasSeq, glSeq: token.glSeq, activeRenderFrames: 0, lastRenderAt: null, scenario: null, renderer: null }; renderByToken.set(token.key, rrec); }
      rrec.activeRenderFrames += 1; rrec.lastRenderAt = now; rrec.scenario = scenario; rrec.renderer = rendererLabel;
      activeRenderCanvas = canvas;
      activeRenderCanvasToken = token;
    }
    if (activeRenderScenario !== scenario) {
      if (activeRenderScenario !== null) renderSwitches += 1;
      activeRenderScenario = scenario;
    }
    activeRenderFramesSession += 1; activeRenderFramesTotal += 1;
    activeRenderAt = now; lastRenderNowMs = now;
    if (gpuGl && !identityConfirmed) identityConfirmed = true;

    // 평가 표본: 직전 '성공한' render 시작 → 이번 성공 render 시작 간격만 기록(idle rAF·실패 프레임은 표본 아님)
    let dt = null;
    if (lastSuccessfulRenderBeginAt !== null) {
      const d = ticket.beginAt - lastSuccessfulRenderBeginAt;
      if (Number.isFinite(d) && d > 0) dt = d;
    }
    lastSuccessfulRenderBeginAt = ticket.beginAt;
    if (dt !== null) recordRenderInterval(dt);

    // restored 이벤트 후 실제 성공 render(endRender success)가 도착했을 때만 #614 복구 완료로 확정
    if (token) {
      const inc = activeIncidents.get(token.key);
      if (inc) handleRenderResume(inc, monoEventMs(now));
    }
  }

  // ── 배지 UI ──
  function quickStats(st0) {
    const st = st0 || collectState();
    return {
      status: st.classification.status, samples: st.windowCount, meanFps: round(st.windowSnap.meanFps, 1), low1Fps: round(st.windowSnap.low1Fps, 1),
      p95Ms: round(st.windowSnap.p95Ms, 1), p99Ms: round(st.windowSnap.p99Ms, 1), observedMs: round(st.windowSnap.observedMs, 0),
      overBudget: st.windowSnap.overBudget || 0, coverage: round(st.coverage, 3), durationMs: st.durationMs,
      sessionSamples: st.sessionSamples, sessionDurationMs: round(st.sessionObserved, 1), windowSamples: st.windowCount, droppedFromRing: st.droppedFromRing,
      gpuSupported: st.gpu.supported, gpuMeanMs: st.gpu.meanMs, gpuResolved: st.gpu.resolved,
      memSupported: memorySupported, memStatus: st.memEv ? st.memEv.status : 'unsupported', memSuspect: st.memEv ? st.memEv.suspect : null,
      recoveryStatus: st.recSnap ? st.recSnap.status : 'invalid',
      contextLost: gaps.contextLost, disjoint: gaps.gpuDisjoint,
      activeRenderFrames: st.render.activeRenderFrames, activeNow: st.render.activeNow, renderer: st.render.renderer, scenario: st.render.scenario,
      classificationReason: st.classification.reason,
    };
  }
  function updateBadge() {
    if (!badgeRoot) return;
    try {
      const q = quickStats();
      if (badgePill) {
        const s = q.meanFps == null ? '—' : q.meanFps.toFixed(0);
        const pillText = 'DEVQA ' + s + 'fps · ' + q.status;
        if (badgePill.textContent !== pillText) {
          badgePill.textContent = pillText;
        }
        // fps 자릿수로 pill 폭이 바뀌거나 HUD(상단바)가 뒤늦게 뜨면 모바일 배치를 다시 맞춘다(겹침 0 유지).
        if (badgeLayoutMode === 'mobile-top-gap' || badgeLayoutMode === 'mobile-below-hud') layoutBadge();
      }
      if (badgeRows) {
        badgeRows.textContent = [
          'status: ' + q.status + (q.classificationReason ? ' (' + q.classificationReason + ')' : '') + ' (attested:false · host-reported)',
          'fps: ' + (q.meanFps == null ? '—' : q.meanFps) + ' · 1% low ' + (q.low1Fps == null ? '—' : q.low1Fps),
          'p95 / p99: ' + (q.p95Ms == null ? '—' : q.p95Ms) + ' / ' + (q.p99Ms == null ? '—' : q.p99Ms) + ' ms',
          'window: ' + q.windowSamples + ' · session: ' + q.sessionSamples + ' (' + ((q.sessionDurationMs || 0) / 1000).toFixed(1) + 's) · cov ' + (q.coverage == null ? '—' : q.coverage) + ' · dropped ' + q.droppedFromRing,
          'drops: ' + q.overBudget + ' · lost ' + q.contextLost + ' · disjoint ' + q.disjoint,
          'render: ' + (q.activeNow ? 'active' : 'none') + ' (' + q.activeRenderFrames + ') · ' + (q.renderer || 'unavailable') + ' · ' + (q.scenario || '—'),
          'gpu: ' + (q.gpuSupported ? ((q.gpuMeanMs == null ? 'pending' : q.gpuMeanMs + 'ms avg') + ' (' + q.gpuResolved + ')') : 'unsupported (no estimate)'),
          'mem: ' + (q.memSupported ? (q.memStatus + (q.memSuspect ? ' · suspect ' + q.memSuspect : '')) : 'unsupported'),
          'recovery: ' + q.recoveryStatus,
        ].join('\n');
      }
    } catch (e) { lastHookError = errText(e); }
  }
  // ── 자동플레이 하네스(device_qa_autoplay_v1.js) 최소 연결 ──
  //  · ?devqa=1&autoplay=1 이면 installDeviceQaHook이 이 훅을 설치한 뒤 자동으로 불러와 시작한다.
  //  · 배지의 [자동 테스트 시작/중단] 버튼은 눌렀을 때만 동적 import 한다(기본 OFF · 훅 단독 사용 시 오버헤드 0).
  //  · options.autoplay === false 이면 배지 자동 테스트 버튼 생성·모듈 로드·자동 시작을 모두 금지한다.
  //  · start/cancel/destroy/pending import는 통합 generation token(autoplaySeq)으로 게이트한다 —
  //    대기 중 취소·destroy 후 늦게 도착한 .then()은 설치/시작하지 못한다. hook.destroy()는 실행기를 자동 취소한다.
  //  · 정책: hook.stop()/reset()은 측정(measurement)만 멈추거나 리셋하며 실행 중 자동플레이를 취소하지 않는다.
  //    실행기 취소는 배지 [자동 테스트 중단]·cancelAutoplay·hook.destroy()에서만 일어난다.
  function autoplayAllowed() { return !destroyed && options.autoplay !== false; }
  function getAutoplayApi() { try { return (E && E.__DARKSALT_DEVQA_AUTOPLAY__) || null; } catch { return null; } }
  function setBadgeStatus(text) { if (badgeStatus) { try { badgeStatus.textContent = String(text); } catch { /* noop */ } } }
  function autoplayStartMessage(r) {
    if (r && r.started) return '자동 테스트 시작 — ' + (r.attemptId || '');
    if (r && r.alreadyRunning) return '자동 테스트 실행 중';
    if (r && r.alreadyInstalled) return '자동 테스트 모듈 준비됨';
    if (r && r.restorePending) return '저장 복원 미완료 — 새로고침하거나 복원 재시도 후 시작하세요(status: failed)';
    if (r && (r.reason === 'isolation-failed' || r.reason === 'fresh-state-failed')) return '저장 격리 실패 — 자동 테스트를 시작하지 않았습니다(status: failed)';
    if (r && r.reason === 'hook-identity-invalid') return 'QA 훅 신원 확인 불가 — 자동 테스트를 시작하지 않았습니다(status: failed)';
    if (r && r.reason === 'requires-title-phase') return 'TITLE 상태에서만 자동 테스트를 시작할 수 있습니다';
    if (r && r.reason === 'autoplay-disabled') return '자동 테스트가 비활성화되어 있습니다';
    if (r && r.reason === 'game-api-unavailable') return '게임 API 준비 전 — 자동 테스트를 시작하지 못했습니다';
    if (r && r.reason === 'timer-install-failed') return '타이머 설치 실패 — 자동 테스트를 안전 종료했습니다';
    if (r && r.reason === 'listener-install-failed') return '리스너 설치 실패 — 자동 테스트를 안전 종료했습니다';
    return '자동 테스트를 시작하지 못했습니다';
  }
  function requestAutoplayStart(opts = {}) {
    if (!autoplayAllowed()) return Promise.resolve(null);
    const cur = getAutoplayApi();
    if (cur && !cur.destroyed) {
      if (opts.autoStart === false) return Promise.resolve(cur);
      let r = null; try { r = cur.start(); } catch { r = null; }
      if (!opts.silent) setBadgeStatus(autoplayStartMessage(r));
      return Promise.resolve(cur);
    }
    const gen = ++autoplaySeq;
    autoplayLoading = true;
    if (!opts.silent) setBadgeStatus('자동 테스트 준비 중…');
    let p = null;
    try {
      const loader = typeof options.loadAutoplay === 'function' ? options.loadAutoplay : (() => import('./device_qa_autoplay_v1.js'));
      p = Promise.resolve().then(loader);
    } catch { p = Promise.resolve(null); }
    return p.then((m) => {
      if (!autoplayAllowed() || gen !== autoplaySeq) { if (gen === autoplaySeq) autoplayLoading = false; return null; }
      if (!m || typeof m.installDeviceQaAutoplay !== 'function') {
        autoplayLoading = false;
        if (!opts.silent) setBadgeStatus('자동 테스트 모듈을 불러오지 못했습니다');
        return null;
      }
      let ap = null;
      try { ap = m.installDeviceQaAutoplay(E, { hook: api, force: true }); } catch { ap = null; }
      // install 도중 상태가 바뀌었을 수 있다 — 같은 gate 재검사(늦은 시작 방지)
      if (!autoplayAllowed() || gen !== autoplaySeq) {
        try { if (ap && typeof ap.destroy === 'function') ap.destroy(); } catch { /* noop */ }
        return null;
      }
      autoplayLoading = false;
      if (!ap) { if (!opts.silent) setBadgeStatus('자동 테스트 모듈을 불러오지 못했습니다'); return null; }
      if (opts.autoStart === false) return ap;
      let r = null; try { r = ap.start(); } catch { r = null; }
      if (!opts.silent) setBadgeStatus(autoplayStartMessage(r));
      return ap;
    }).catch(() => {
      if (gen === autoplaySeq) autoplayLoading = false;
      if (!opts.silent) setBadgeStatus('자동 테스트 모듈을 불러오지 못했습니다');
      return null;
    });
  }
  function startAutoplayFromBadge() {
    const cur = getAutoplayApi();
    if (cur && !cur.destroyed) {
      let r = null; try { r = cur.start(); } catch { r = null; }
      setBadgeStatus(autoplayStartMessage(r));
      return;
    }
    requestAutoplayStart({ autoStart: true, silent: false });
  }
  function cancelAutoplayFromBadge() {
    const cur = getAutoplayApi();
    const wasPending = autoplayLoading;
    // 대기 중 dynamic import 무효화 + 실행기 취소
    autoplaySeq += 1; autoplayLoading = false;
    if (!cur || cur.destroyed) {
      setBadgeStatus(wasPending ? '자동 테스트 준비 취소' : '자동 테스트가 실행 중이 아닙니다');
      return;
    }
    let ok = false; try { ok = cur.cancel(); } catch { ok = false; }
    setBadgeStatus(ok ? '자동 테스트 중단 — status: cancelled' : (wasPending ? '자동 테스트 준비 취소' : '자동 테스트가 실행 중이 아닙니다'));
  }
  // ── 배지 위치(레이아웃) ──
  //  · 데스크톱: 상단 중앙 정렬(기존 그대로 — 좌측 타이틀·우측 버튼군 사이 빈 공간).
  //  · 모바일/터치(가로 844×390 등): 중앙 정렬 pill 이 상단 `장비` 버튼 왼쪽을 8~9px(181.3px²) 덮던 문제 보완 —
  //    좌상단 HP 바(.dg-mhud) 우측 ~ 상단 버튼 트레이(.dg-topbtns) 좌측 사이의 '상단 안전 영역 빈 구간'에 실측 배치한다.
  //    빈 구간이 pill 보다 좁으면(좁은 가로 화면) pill 폭을 구간에 맞춰 말줄임 — 겹침 0 을 보장한다.
  //  · 상단 빈 구간이 40px 이하(gap=-20/0/40 등)거나 트레이가 없어 빈 구간이 부족하면(DOT #8014051797):
  //    maxWidth 를 풀고 원래 pill 을 HP 우측에 두던 옛 fallback 은 트레이를 최대 125px 덮었다 —
  //    이제는 상단 HP·트레이 바로 아래 안전 공간(top = max(HP bottom, 트레이 bottom) + 4px)에 pill 을 두고
  //    viewport 폭 안으로 max-width 를 제한한다('mobile-below-hud'). 트레이가 없으면 우측 한계는 viewport 우측 - 4px.
  //  · panel 을 열면 배지 root 의 left 가 큰 경우(예: 390px portrait 에서 left≈241 + panel 344px) panel 이 viewport
  //    오른쪽 밖으로 잘리므로, pill 위치는 그대로 두고 panel.style.marginLeft 로 시각 위치만 왼쪽 clamp 한다.
  const DEVQA_BADGE_MOBILE_MQ = '(max-width: 960px), (max-height: 560px), (pointer: coarse)';
  const DEVQA_BADGE_EDGE_PX = 4;
  const DEVQA_BADGE_MIN_TOP_GAP_PX = 40; // 상단 빈 구간 gap > 40 일 때만 상단 배치, 40 이하는 아래 안전 공간
  function isMobileBadgeViewport() {
    try { return !!(win && typeof win.matchMedia === 'function' && win.matchMedia(DEVQA_BADGE_MOBILE_MQ).matches); } catch { return false; }
  }
  function badgeRectOf(el) {
    try { return el && typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null; } catch { return null; }
  }
  function badgeViewportWidth() {
    try {
      if (win && Number.isFinite(win.innerWidth) && win.innerWidth > 0) return win.innerWidth;
      if (E && Number.isFinite(E.innerWidth) && E.innerWidth > 0) return E.innerWidth;
      const de = doc && doc.documentElement;
      if (de && Number.isFinite(de.clientWidth) && de.clientWidth > 0) return de.clientWidth;
    } catch { /* noop */ }
    return 390; // 실측 불가 시 가장 좁은 기준 폭
  }
  function badgePanelOuterWidth(vw) {
    // 열린 패널의 외곽 폭(px) — 실측 우선, 불가 시 CSS(box-sizing:border-box; width:min(320px,100vw-24px)) 기준.
    const r = badgeRectOf(badgePanel);
    if (r && Number.isFinite(r.width) && r.width > 0) return Math.ceil(r.width);
    if (badgePanel) {
      const ow = Number(badgePanel.offsetWidth);
      if (Number.isFinite(ow) && ow > 0) return ow;
    }
    return Math.max(0, Math.min(320, vw - 24));
  }
  function layoutBadge() {
    if (!badgeRoot) return badgeLayoutMode;
    try {
      const st = badgeRoot.style;
      const pst = badgePill && badgePill.style;
      const panelSt = badgePanel && badgePanel.style;
      const resetPanelShift = () => { if (panelSt) panelSt.marginLeft = ''; };
      if (!isMobileBadgeViewport()) {
        badgeLayoutMode = 'desktop-center';
        resetPanelShift();
        st.left = '50%'; st.right = 'auto'; st.top = 'calc(env(safe-area-inset-top, 0px) + 4px)';
        st.transform = 'translateX(-50%)'; st.textAlign = 'center';
        if (pst) { pst.maxWidth = ''; pst.boxSizing = ''; pst.overflow = ''; pst.textOverflow = ''; pst.whiteSpace = ''; }
        return badgeLayoutMode;
      }
      // 모바일: 상단 안전 영역(상단바 높이) 안, HP 바와 버튼 트레이 사이 빈 구간에 맞춤.
      st.transform = 'none'; st.right = 'auto'; st.top = 'calc(env(safe-area-inset-top, 0px) + 4px)'; st.textAlign = 'left';
      resetPanelShift();
      const q = (sel) => (doc && typeof doc.querySelector === 'function' ? doc.querySelector(sel) : null);
      const vw = badgeViewportWidth();
      const hr = badgeRectOf(q('#dungeon .dg-mhud'));
      const tr = badgeRectOf(q('#dungeon .dg-topbar .dg-topbtns'));
      const pr = badgeRectOf(badgePill);
      const rr = badgeRectOf(badgeRoot);
      const hasHud = !!(hr && hr.width > 0);
      const hasTray = !!(tr && tr.width > 0);
      // 기준선(px, viewport 기준): 좌 = HP 바 우측 + 4 / 우 = 버튼 트레이 좌측 - 4(트레이 없으면 viewport 우측 - 4).
      const leftLimit = hasHud ? hr.right + DEVQA_BADGE_EDGE_PX : 218;
      const rightLimit = hasTray ? tr.left - DEVQA_BADGE_EDGE_PX : vw - DEVQA_BADGE_EDGE_PX;
      let pillW = pr && pr.width > 0 ? pr.width : (rr && rr.width > 0 ? rr.width : 108);
      const gap = Math.floor(rightLimit - leftLimit);
      const setPillClamp = (maxW) => {
        if (!pst) return;
        pst.boxSizing = 'border-box'; pst.maxWidth = maxW + 'px';
        pst.overflow = 'hidden'; pst.textOverflow = 'ellipsis'; pst.whiteSpace = 'nowrap';
      };
      // 열린 패널이 viewport 밖으로 잘리지 않게 root left 를 넘지 않는 선에서 panel 만 왼쪽으로 민다(음수 marginLeft).
      const clampOpenPanel = (rootLeft) => {
        if (!badgeOpen || !panelSt) return;
        const pw = badgePanelOuterWidth(vw);
        if (!(pw > 0)) return;
        const fitLeft = Math.max(DEVQA_BADGE_EDGE_PX, Math.floor(vw - pw - DEVQA_BADGE_EDGE_PX));
        const shift = Math.min(0, fitLeft - rootLeft);
        if (shift < 0) panelSt.marginLeft = shift + 'px';
      };
      if (gap > DEVQA_BADGE_MIN_TOP_GAP_PX) {
        setPillClamp(gap);
        pillW = Math.min(Math.ceil(pillW), gap);
        const maxLeft = Math.max(0, Math.floor(rightLimit - pillW));
        const left = Math.max(0, Math.min(Math.round(leftLimit + Math.max(0, (gap - pillW) / 2)), maxLeft));
        st.left = left + 'px';
        badgeLayoutMode = 'mobile-top-gap';
        clampOpenPanel(left);
        return badgeLayoutMode;
      }
      // fallback(gap ≤ 40 · 음수 · 트레이 없음): 상단 HP·트레이 바로 아래 안전 공간에 배치 — 겹침 0.
      const hudBottom = hasHud && Number.isFinite(hr.bottom) ? hr.bottom : 52;
      const trayBottom = hasTray && Number.isFinite(tr.bottom) ? tr.bottom : 29;
      const belowTop = Math.max(0, Math.ceil(Math.max(hudBottom, trayBottom) + DEVQA_BADGE_EDGE_PX));
      const safeW = Math.max(0, Math.floor(vw - DEVQA_BADGE_EDGE_PX * 2));
      setPillClamp(safeW);
      pillW = Math.min(Math.ceil(pillW), safeW);
      const left = DEVQA_BADGE_EDGE_PX;
      // HUD/트레이 rect 를 하나도 못 재면 기본값이 safe-area 위로 들어가지 않게 top 에 env(safe-area-inset-top) 을 더한다.
      st.top = (hasHud || hasTray) ? (belowTop + 'px') : ('calc(env(safe-area-inset-top, 0px) + ' + belowTop + 'px)');
      st.left = left + 'px';
      badgeLayoutMode = 'mobile-below-hud';
      clampOpenPanel(left);
      return badgeLayoutMode;
    } catch { return badgeLayoutMode; }
  }
  function onBadgeViewportChange() { layoutBadge(); }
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
      panel.style.cssText = 'display:none;margin-top:6px;box-sizing:border-box;width:min(320px,calc(100vw - 24px));max-width:calc(100vw - 8px);max-height:64vh;overflow:auto;background:rgba(8,12,18,.94);border:1px solid rgba(120,200,255,.42);border-radius:10px;padding:10px 12px;pointer-events:auto;box-shadow:0 8px 24px rgba(0,0,0,.45);text-align:left;';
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
      // 자동 테스트 버튼은 별도 행 — 기존 4버튼(복사/JSON 저장/리셋/숨기기) 계약·패널 자식 순서는 그대로 유지한다.
      // options.autoplay === false 이면 버튼 자체를 만들지 않는다(DOT P1-4).
      if (options.autoplay !== false) {
        const autoRow = doc.createElement('div');
        autoRow.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;';
        autoRow.appendChild(mkBtn('자동 테스트 시작', () => { startAutoplayFromBadge(); }));
        autoRow.appendChild(mkBtn('자동 테스트 중단', () => { cancelAutoplayFromBadge(); }));
        panel.appendChild(autoRow);
      }
      root.appendChild(pill); root.appendChild(panel);
      doc.body.appendChild(root);
      badgeRoot = root; badgePill = pill; badgePanel = panel; badgeRows = rows; badgeStatus = status;
      updateBadge();
      layoutBadge();
      try {
        if (win && typeof win.addEventListener === 'function') {
          win.addEventListener('resize', onBadgeViewportChange, { passive: true });
          win.addEventListener('orientationchange', onBadgeViewportChange, { passive: true });
        }
        if (win && win.visualViewport && typeof win.visualViewport.addEventListener === 'function') {
          win.visualViewport.addEventListener('resize', onBadgeViewportChange, { passive: true });
        }
      } catch { /* noop */ }
    } catch (e) { lastHookError = errText(e); }
  }
  function toggleBadgePanel() {
    if (!badgePanel) return;
    badgeOpen = !badgeOpen;
    try { badgePanel.style.display = badgeOpen ? 'block' : 'none'; } catch { /* noop */ }
    if (badgeOpen) updateBadge();
    layoutBadge(); // 열린 패널이 viewport 안에 들어오도록 clamp(닫으면 marginLeft 원복)
  }
  function showBadge() {
    if (!badgeRoot) return false;
    try { badgeRoot.style.display = 'block'; badgeVisible = true; updateBadge(); layoutBadge(); } catch { /* noop */ }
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
    invalidatePendingTicket('stop'); // stop 시 열린 ticket 즉시 무효화
    finalizeGpuQueries('stop'); // 열린 owner query를 end→delete 1회로 닫는다
    return false;
  }
  function reset() {
    try {
      finalizeGpuQueries('reset');
      resetSessionCore({ keepGaps: false, keepPrior: false });
      if (gpuGl && !identityConfirmed) identityConfirmed = true;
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
    autoplaySeq += 1; autoplayLoading = false; // 대기 중 dynamic import 무효화(늦은 .then() 시작 금지)
    // 실행 중 자동플레이 자동 취소 + 설치 인스턴스 정리(DOT P1-4)
    try {
      const apNow = getAutoplayApi();
      if (apNow) {
        try { if (apNow.running) apNow.cancel('hook-destroy'); } catch { /* noop */ }
        try { if (typeof apNow.destroy === 'function') apNow.destroy(); } catch { /* noop */ }
      }
    } catch { /* noop */ }
    if (samplerId != null && cafFn) { try { cafFn(samplerId); } catch { /* noop */ } samplerId = null; }
    invalidatePendingTicket('destroy'); // destroy 시 열린 ticket 즉시 무효화
    finalizeGpuQueries('destroy'); // active query도 end→delete 1회로 닫는다
    try { if (doc && typeof doc.removeEventListener === 'function') doc.removeEventListener('visibilitychange', onVisibilityChange); } catch { /* noop */ }
    try {
      if (win && typeof win.removeEventListener === 'function') {
        win.removeEventListener('resize', onBadgeViewportChange);
        win.removeEventListener('orientationchange', onBadgeViewportChange);
      }
      if (win && win.visualViewport && typeof win.visualViewport.removeEventListener === 'function') {
        win.visualViewport.removeEventListener('resize', onBadgeViewportChange);
      }
    } catch { /* noop */ }
    unbindAllCanvases();
    try { if (badgeRoot && badgeRoot.remove) badgeRoot.remove(); else if (badgeRoot && badgeRoot.parentNode && badgeRoot.parentNode.removeChild) badgeRoot.parentNode.removeChild(badgeRoot); } catch { /* noop */ }
    badgeRoot = null; badgePill = null; badgePanel = null; badgeRows = null; badgeStatus = null; badgeVisible = false;
    try { if (E.__DARKSALT_DEVQA__ === api) delete E.__DARKSALT_DEVQA__; } catch { /* noop */ }
  }
  // 경량 immutable identity accessor — 50ms tick에서 full getReport/collectState 없이 신원만 읽는다(DOT #8000145218 P1).
  function getIdentitySnapshot() {
    return Object.freeze({
      epoch, sessionSeq,
      runId: 'darksalt-run-e' + epoch + '-s' + sessionSeq,
      buildId,
      exact: false,
      deviceId: identity && identity.deviceId ? identity.deviceId : null,
    });
  }
  // 호스트 FSM dispatch 영수증 기록 — main.js가 dispatch 성공/실패 직후 호출한다(실패해도 게임 무영향).
  function noteHostDispatch(rec) {
    try {
      if (!rec || typeof rec !== 'object') return false;
      const seqNum = Number(rec.seq);
      const seq = Number.isFinite(seqNum) && seqNum > 0 ? seqNum : (hostDispatchSeq + 1);
      const normPhase = (v) => (typeof v === 'string' && v ? v : null);
      const normRun = (v) => (v === null || v === undefined ? null : String(v).slice(0, 128));
      const normFloor = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
      const side = (s) => (s && typeof s === 'object' ? { phase: normPhase(s.phase), runId: normRun(s.runId), floor: normFloor(s.floor) } : null);
      const r = {
        seq,
        source: typeof rec.source === 'string' && rec.source ? rec.source : 'main.dispatch',
        type: typeof rec.type === 'string' && rec.type ? rec.type : (rec.intent && typeof rec.intent.type === 'string' ? rec.intent.type : null),
        village: rec.village === true,
        floor: rec.floor === undefined || rec.floor === null ? null : normFloor(rec.floor),
        ok: rec.ok === true,
        before: side(rec.before), after: side(rec.after),
        atMs: nowMs(),
        hookEpoch: epoch, hookSessionSeq: sessionSeq, hookSegmentSeq: segmentSeq,
      };
      hostDispatchReceipts.push(r);
      while (hostDispatchReceipts.length > HOST_DISPATCH_RECEIPT_CAPACITY) hostDispatchReceipts.shift();
      if (r.seq > hostDispatchSeq) hostDispatchSeq = r.seq;
      return true;
    } catch { return false; }
  }
  function getHostDispatchReceipts() {
    return hostDispatchReceipts.map((r) => ({
      ...r,
      before: r.before ? { ...r.before } : null,
      after: r.after ? { ...r.after } : null,
    }));
  }
  function getHostDispatchSeq() { return hostDispatchSeq; }

  function getSnapshot() {
    try {
      const st = collectState();
      const q = quickStats(st);
      return {
        running, started, sessionSeq, epoch, segmentSeq,
        samples: st.windowCount, meanFps: round(st.windowSnap.meanFps, 2), low1Fps: round(st.windowSnap.low1Fps, 2),
        p95Ms: round(st.windowSnap.p95Ms, 2), p99Ms: round(st.windowSnap.p99Ms, 2), frameDrops: st.windowSnap.overBudget || 0,
        observedMs: round(st.windowSnap.observedMs, 1), coverage: round(st.coverage, 4), durationMs: st.durationMs,
        windowSamples: q.windowSamples, windowFps: q.meanFps, sessionSamples: q.sessionSamples, sessionDurationMs: q.sessionDurationMs, droppedFromRing: q.droppedFromRing,
        classificationStatus: st.classification.status, classificationReason: st.classification.reason,
        gpuTimingSupported: !!gpuExt, memorySupported, badgeVisible, badgeOpen,
        activeRenderFrames: st.render.activeRenderFrames, activeNow: st.render.activeNow, renderer: st.render.renderer, scenario: st.render.scenario,
        ...q,
        running, // ...q에 running이 없으므로 항상 현재 상태 반환
      };
    } catch (e) { lastHookError = errText(e); return { running: false }; }
  }

  // ── 초기화 ──
  {
    const bi = detectBuild();
    buildId = bi.value; buildSource = bi.source;
  }
  resetSessionCore({});
  discoverTargets();
  {
    const initId = detectDeviceIdentity();
    identity = initId; identityKey = identitySig(initId); createPolicyGate();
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
    get badgeLayout() { return badgeLayoutMode; },
    layoutBadge,
    start, stop, reset, destroy,
    startAutoplay: (opts) => requestAutoplayStart(opts || {}),
    beginRender, endRender,
    getSnapshot, getIdentitySnapshot, getHostDispatchReceipts, getHostDispatchSeq, noteHostDispatch,
    getReport: buildReport, exportReportJson, copyReport, downloadReport,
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
    // ?devqa=1&autoplay=1 — 이때만 자동플레이 하네스를 동적 import 해 자동 시작한다(기본 OFF · 실패해도 게임/훅 무영향).
    // 모든 진입(자동 시작·배지·취소·destroy)이 훅 내부의 통합 generation gate를 지난다.
    if (options.autoplay !== false && isDevAutoplayRequested(search)) {
      try { hook.startAutoplay({ autoStart: options.autoStartAutoplay !== false, silent: true }); } catch { /* noop */ }
    }
    return hook;
  } catch { return null; }
}

function isDevAutoplayRequested(search) {
  try { return new URLSearchParams(String(search == null ? '' : search)).get('autoplay') === '1'; } catch { return false; }
}
