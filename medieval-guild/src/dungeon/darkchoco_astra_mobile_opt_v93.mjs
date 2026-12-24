/* darkchoco_astra_mobile_opt_v93.mjs — ASTRA 모바일 최적화 4종 《다크 솔트》 본편 실배선 어댑터 (?v=93)
 * ════════════════════════════════════════════════════════════════════════════
 * 대상 모듈(main 병합분 · 순수 계획/예측 API · 부수효과 0):
 *   1) astra_postfx_budget_plan_v1.mjs      — planPostFX / createPostFXPlanCache   : Post-FX 패스 예산 계획
 *   2) astra_gpu_workload_prediction_v1.mjs — createGpuWorkloadPrediction          : GPU 부하 예측(완료된 GPU 타이머 표본)
 *   3) astra_instance_upload_plan_v1.mjs    — planInstanceUploads                  : 인스턴스 부분 업로드 범위 계획
 *   4) astra_shader_variant_dedupe_v1.mjs   — planShaderPrewarm                    : 셰이더 변형 프리워밍 중복 제거
 *
 * 배선 방식(실제 호스트 연동 — 죽은 import·가짜 호출 없음):
 *   ① Post-FX 예산 — dungeon3d.js 의 실제 합성 패스(UnrealBloomPass · FXAA+그레이드 ShaderPass · iOS LDR FXAA 파이프라인)를
 *      예산 계획 결과(selection)대로 «실제로» 켜고 끄고 품질 단계를 바꾼다(호스트 훅 applyPostFx).
 *      · cap 은 브리지(#549/#550 ControlCapArbiter)의 effectiveCap 을 그대로 쓰고,
 *        예산(µs/bytes)은 데스크톱·모바일·저사양 + GPU 부하 압력(0/1/2)으로 정한다.
 *      · 데스크톱 기본은 «관찰 전용»(계획만 계산·적용 안 함 → 기존 화질 무변경). 모바일·저사양에서만 기본 적용,
 *        ?astra_opt=1 로 데스크톱 강제 적용, ?astra_opt=0 으로 완전 비활성(기존 경로 유지).
 *   ② GPU 부하 예측 — EXT_disjoint_timer_query_webgl2 로 «실제 GPU 완료 표본(ms)»을 모아 예측기에 넣고,
 *      overBudgetRisk/상한 초과가 이어지면 압력(0→1→2)을 올려 Post-FX 예산을 줄인다(히스테리시스로 출렁임 방지).
 *      · 확장이 없는 기기(iOS Safari 등)에서는 예측기를 돌리지 않는다(가짜 GPU 표본 금지).
 *        대신 호스트 rAF 프레임 p95(getHostFrameStats)를 «보조 압력»으로만 쓰고 debug 에 basis 를 명시한다.
 *      · ?devqa=1 옵트인 훅이 같은 타이머 쿼리 확장을 소유하면 충돌을 피해 샘플러를 비운다.
 *   ③ 인스턴스 업로드 — V48 잔상·발자국·접지 그림자 InstancedMesh 의 «실제 쓰기»(push/stamp/update)를 감싸
 *      이번 프레임에 바뀐 슬롯만 모아 planInstanceUploads 로 부분 업로드 범위를 계산한 뒤
 *      three r169 BufferAttribute.addUpdateRange(멀티 범위) / 레거시 updateRange(단일 범위) / 전체 업로드(폴백)
 *      순서로 적용한다. 부분 업로드 API 가 없는 환경에서는 계획만 세우고 기존 전체 업로드로 폴백한다.
 *   ④ 셰이더 변형 중복 제거 — 층 구축(onFloorBuilt) 때 현재 씬 재질을 호스트 서명(타입·캐시키·defines·기초 셰이더 소스)으로
 *      기술해 planShaderPrewarm 으로 «같은 변형»을 묶고, 그룹 대표 1개만 브리지 프리워밍 큐(prewarmEnqueue)에 넣는다.
 *      이미 계획한 재질(같은 서명·같은 컨텍스트 에포크)은 다시 넣지 않아 층을 오가도 중복 컴파일 작업이 쌓이지 않는다.
 *
 * 안전 불변식:
 *   · 모든 단계 try/catch 격리 — 어느 하나가 예외여도 게임·기존 렌더 경로는 그대로(안전 폴백).
 *   · 게임 규칙·전투 판정·입력은 건드리지 않는다(시각·업로드·프리워밍 예산만).
 *   · dispose() 는 감싼 풀 메서드를 원복하고 예약 쿼리를 정리한다(멱등 · 누수 0). THREE 자원을 새로 만들지 않는다.
 *   · Math.random / DOM 전역 의존 없음(query 파싱만 location.search 를 옵션으로 받음).
 * ════════════════════════════════════════════════════════════════════════════ */

import { createPostFXPlanCache } from './astra_postfx_budget_plan_v1.mjs';
import { createGpuWorkloadPrediction } from './astra_gpu_workload_prediction_v1.mjs';
import { planInstanceUploads } from './astra_instance_upload_plan_v1.mjs';
import { planShaderPrewarm } from './astra_shader_variant_dedupe_v1.mjs';

export const ASTRA_MOBILE_OPT_ID = 'darkchoco_astra_mobile_opt_v93';
export const ASTRA_MOBILE_OPT_VERSION = '93.0.0';
export const ASTRA_MOBILE_OPT_MODULES = Object.freeze([
  'astra_postfx_budget_plan_v1', 'astra_gpu_workload_prediction_v1',
  'astra_instance_upload_plan_v1', 'astra_shader_variant_dedupe_v1',
]);

/** 조정 상수(호스트 추정치 — 모듈 계약의 정수 범위 안). */
export const ASTRA_OPT_TUNING = Object.freeze({
  postfxIntervalFrames: 30,
  pressurePollFrames: 20,
  gpuBudgetMs: 16.667,
  gpuQueryMaxInflight: 3,
  uploadMaxRanges: 8,
  uploadRangeOverheadComponents: 64,
  uploadComponents: 16,
  prewarmMaxCandidates: 24,
  switchPenalty: 2,
  pressureFactor: Object.freeze([1, 0.5, 0.3]),
  pressureBudgetMinUs: 280,
  pressureUpStreak: 2,
  pressureDownStreak: 4,
  budgets: Object.freeze({
    desktop: Object.freeze({ budgetUs: 2000, budgetBytes: 96 * 1024 * 1024 }),
    mobile: Object.freeze({ budgetUs: 900, budgetBytes: 32 * 1024 * 1024 }),
    lowEnd: Object.freeze({ budgetUs: 620, budgetBytes: 24 * 1024 * 1024 }),
  }),
});

/** 호스트가 실제로 토글하는 합성 패스 3종의 비용/효용 추정(가산 µs · reserved bytes). */
export const ASTRA_OPT_POSTFX_PASSES = Object.freeze([
  Object.freeze({ id: 'bloom', levels: Object.freeze([
    Object.freeze({ id: 'off', quality: 0, us: 0, bytes: 0, utility: 0, off: true }),
    Object.freeze({ id: 'low', quality: 45, us: 420, bytes: 2 * 1024 * 1024, utility: 16, off: false }),
    Object.freeze({ id: 'high', quality: 100, us: 900, bytes: 6 * 1024 * 1024, utility: 28, off: false }),
  ]) }),
  Object.freeze({ id: 'fxaa', levels: Object.freeze([
    Object.freeze({ id: 'off', quality: 0, us: 0, bytes: 0, utility: 0, off: true }),
    Object.freeze({ id: 'on', quality: 60, us: 260, bytes: 1024 * 1024, utility: 24, off: false }),
  ]) }),
  Object.freeze({ id: 'grade', levels: Object.freeze([
    Object.freeze({ id: 'off', quality: 0, us: 0, bytes: 0, utility: 0, off: true }),
    Object.freeze({ id: 'on', quality: 50, us: 180, bytes: 512 * 1024, utility: 10, off: false }),
  ]) }),
]);

/** ?astra_opt=0/1 · ?astra_prewarm=0/1 · ?astra_upload=0/1 파싱(실패 시 기본값). */
export function parseAstraOptFlags(search) {
  const out = { enabled: true, forced: false, explicitOff: false, prewarm: true, upload: true };
  try {
    const s = typeof search === 'string' ? search : (typeof location !== 'undefined' && location && location.search ? location.search : '');
    const q = new URLSearchParams(s);
    const v = q.get('astra_opt');
    if (v === '0' || v === 'off' || v === 'false') { out.enabled = false; out.explicitOff = true; }
    else if (v === '1' || v === 'on' || v === 'true') { out.enabled = true; out.forced = true; }
    const pw = q.get('astra_prewarm');
    if (pw === '0' || pw === 'off' || pw === 'false') out.prewarm = false;
    const up = q.get('astra_upload');
    if (up === '0' || up === 'off' || up === 'false') out.upload = false;
  } catch (e) { /* URLSearchParams 없는 환경 — 기본값 */ }
  return out;
}

const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const errText = (e) => String((e && e.message) || e).slice(0, 160);

/** 내장 재질 → THREE.ShaderLib 키. */
function shaderLibIdOf(material) {
  if (!material) return null;
  if (material.isMeshPhysicalMaterial) return 'physical';
  if (material.isMeshStandardMaterial) return 'standard';
  if (material.isMeshLambertMaterial) return 'lambert';
  if (material.isMeshPhongMaterial) return 'phong';
  if (material.isMeshToonMaterial) return 'toon';
  if (material.isMeshBasicMaterial) return 'basic';
  if (material.isSpriteMaterial) return 'sprite';
  if (material.isPointsMaterial) return 'points';
  return null;
}

/**
 * 어댑터 생성.
 * @param {object} THREEref  three 네임스페이스(ShaderLib 서명용 — 생성자는 쓰지 않는다)
 * @param {object} renderer  WebGLRenderer(또는 모의 객체)
 * @param {object} hooks     호스트 훅(전부 지연 호출 · 예외는 어댑터가 흡수)
 *   getTheme, isMobile, isLowEnd, getHostFrameStats, getPostFxInfo, applyPostFx,
 *   getCap, getScene, getFloorMaterial, enqueuePrewarm, search
 */
export function createAstraMobileOptV93(THREEref, renderer, hooks) {
  const H = (hooks && typeof hooks === 'object') ? hooks : {};
  const flags = parseAstraOptFlags(H.search !== undefined ? H.search : undefined);
  const T = ASTRA_OPT_TUNING;
  const call = (name, fallback) => {
    try { const fn = H[name]; if (typeof fn !== 'function') return fallback; const v = fn(); return v === undefined ? fallback : v; } catch (e) { return fallback; }
  };

  let frameSeq = 0;
  let disposed = false;
  const state = { disposed: false, errors: [] };

  /* ── ① Post-FX 예산 계획 상태 ─────────────────────────────────────────── */
  const postfx = {
    cache: createPostFXPlanCache(), runs: 0, applied: 0, skipped: 0, fails: 0,
    dirty: true, plannedOnce: false, lastErr: null, reason: null,
    lastInput: null, lastPlan: null, lastApplied: null, lastSignature: '', appliedFrame: 0, appliedCount: 0,
  };

  /* ── ② GPU 부하 예측·타이머 샘플러 상태 ────────────────────────────────── */
  const gpu = {
    gl: null, ext: null, available: false, reason: 'uninit',
    active: null, pending: [], epoch: 1, sampleSeq: 0, samples: 0, invalid: 0, dropped: 0,
    lastGpuMs: null, forecast: null,
    pressure: 0, pressureBasis: 'none', pressureCandidate: null, pressureStreak: 0, pressureChanges: 0,
    predictor: createGpuWorkloadPrediction({ budgetMs: T.gpuBudgetMs, window: 32, minSamples: 4, maxMs: 10000 }),
  };
  const ctx = { lost: false, losses: 0, restores: 0 };

  /* ── ③ 인스턴스 업로드 상태 ───────────────────────────────────────────── */
  const upload = {
    pools: [], flushes: 0, rangesTotal: 0, dirtyTotal: 0, uploadedSlots: 0, savedSlots: 0,
    fullFallbacks: 0, errors: 0, last: null,
  };

  /* ── ④ 셰이더 변형 중복 제거 상태 ─────────────────────────────────────── */
  const prewarm = {
    runs: 0, enqueued: 0, rejected: 0, avoided: 0, requested: 0, planned: 0, skippedPlanned: 0,
    errors: 0, seq: 0, last: null, plannedByMaterial: new WeakMap(),
  };

  /* ════════════════════════ GPU 타이머 샘플러 ════════════════════════ */
  function devqaOwnsQueries() {
    try {
      const dq = typeof globalThis !== 'undefined' ? globalThis.__DARKSALT_DEVQA__ : null;
      return !!(dq && typeof dq.beginRender === 'function');
    } catch (e) { return false; }
  }

  function initSampler() {
    if (gpu.available) return true;
    if (ctx.lost) { gpu.reason = 'context-lost'; return false; }
    if (devqaOwnsQueries()) { gpu.reason = 'devqa-owned'; return false; }
    try {
      const gl = renderer && typeof renderer.getContext === 'function' ? renderer.getContext() : null;
      if (!gl || typeof gl.createQuery !== 'function' || typeof gl.beginQuery !== 'function' || typeof gl.endQuery !== 'function') {
        gpu.reason = 'no-query-api'; return false;
      }
      const ext = typeof gl.getExtension === 'function' ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
      if (!ext || typeof ext.TIME_ELAPSED_EXT !== 'number') { gpu.reason = 'no-ext'; return false; }
      gpu.gl = gl; gpu.ext = ext; gpu.available = true; gpu.reason = 'ok';
      return true;
    } catch (e) { gpu.reason = 'init-error'; return false; }
  }

  function disposeSamplerQueries() {
    const gl = gpu.gl;
    if (gl && typeof gl.deleteQuery === 'function') {
      try { if (gpu.active && gpu.active.q) gl.deleteQuery(gpu.active.q); } catch (e) { /* noop */ }
      for (const t of gpu.pending) { try { if (t && t.q) gl.deleteQuery(t.q); } catch (e) { /* noop */ } }
    }
    gpu.active = null;
    gpu.pending.length = 0;
  }

  /** 프레임 렌더 «직전» 호출 — 이번 프레임 GPU 시간을 잰다(확장 없으면 null). */
  function beginGpuSample() {
    if (disposed || !flags.enabled) return null;
    if (gpu.active) return null; // 한 번에 1개 쿼리만(재진입 방지)
    if (ctx.lost) return null;
    if (!gpu.available && !initSampler()) return null;
    try {
      const gl = gpu.gl, ext = gpu.ext;
      if (typeof gl.isContextLost === 'function' && gl.isContextLost()) { markContextLost(); return null; }
      while (gpu.pending.length >= T.gpuQueryMaxInflight) {
        const old = gpu.pending.shift();
        gpu.dropped += 1;
        try { if (old && old.q) gl.deleteQuery(old.q); } catch (e) { /* noop */ }
      }
      const q = gl.createQuery();
      if (!q) { gpu.reason = 'create-query-null'; return null; }
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      const token = { q, epoch: gpu.epoch };
      gpu.active = token;
      return token;
    } catch (e) {
      gpu.available = false; gpu.reason = 'begin-error';
      state.errors.push('gpu.begin:' + errText(e));
      return null;
    }
  }

  /** 프레임 렌더 «직후» 호출 — 쿼리를 닫고 결과 대기열에 넣는다. */
  function endGpuSample(token) {
    const t = token || gpu.active;
    if (!t || t !== gpu.active) return false;
    gpu.active = null;
    if (!gpu.available) return false;
    try {
      gpu.gl.endQuery(gpu.ext.TIME_ELAPSED_EXT);
      gpu.pending.push(t);
      return true;
    } catch (e) { gpu.available = false; gpu.reason = 'end-error'; state.errors.push('gpu.end:' + errText(e)); return false; }
  }

  function recordGpuSample(gpuMs, valid) {
    gpu.sampleSeq += 1;
    let ok = false;
    try {
      ok = gpu.predictor.record({ context: gpu.epoch, frame: gpu.sampleSeq, gpuMs: valid ? gpuMs : 0, valid: !!valid });
    } catch (e) { ok = false; }
    if (ok) { gpu.samples += 1; gpu.lastGpuMs = gpuMs; }
    else { if (!valid) gpu.invalid += 1; gpu.lastGpuMs = null; }
  }

  function pollGpuQueries() {
    if (!gpu.available || !gpu.pending.length) return 0;
    let polled = 0;
    try {
      const gl = gpu.gl, ext = gpu.ext;
      while (gpu.pending.length) {
        const t = gpu.pending[0];
        let avail = false;
        try { avail = !!gl.getQueryParameter(t.q, gl.QUERY_RESULT_AVAILABLE); } catch (e) { avail = false; }
        if (!avail) break;
        gpu.pending.shift();
        let disjoint = true;
        try { disjoint = !!gl.getParameter(ext.GPU_DISJOINT_EXT); } catch (e) { disjoint = true; }
        let gpuMs = null;
        if (!disjoint) {
          try { const ns = gl.getQueryParameter(t.q, gl.QUERY_RESULT); if (isFiniteNum(ns) && ns >= 0) gpuMs = ns / 1e6; } catch (e) { gpuMs = null; }
        }
        try { gl.deleteQuery(t.q); } catch (e) { /* noop */ }
        recordGpuSample(gpuMs, !disjoint && gpuMs !== null);
        polled += 1;
      }
    } catch (e) {
      gpu.available = false; gpu.reason = 'poll-error';
      state.errors.push('gpu.poll:' + errText(e));
    }
    return polled;
  }

  function updatePressure() {
    const budgetMs = T.gpuBudgetMs;
    let want = null; let basis = 'none';
    let forecast = null;
    try { forecast = gpu.predictor.forecast(); } catch (e) { forecast = null; }
    gpu.forecast = forecast;
    if (forecast) {
      basis = 'gpu-forecast';
      if (forecast.upperEstimateMs > budgetMs * 1.35) want = 2;
      else if (forecast.overBudgetRisk) want = 1;
      else want = 0;
    } else {
      // 확장 미지원 기기 — 예측기가 «없다»고 명시하고, 호스트 rAF p95 를 보조 압력으로만 쓴다(가짜 GPU 표본 아님).
      const hs = call('getHostFrameStats', null);
      if (hs && isFiniteNum(hs.p95Ms) && hs.p95Ms > 0) {
        basis = 'hostFrame-fallback';
        const p = hs.p95Ms;
        if (p > 34) want = 2; else if (p > 24) want = 1; else if (p < 18) want = 0; else want = gpu.pressure;
      }
    }
    gpu.pressureBasis = basis;
    if (want === null) { gpu.pressureCandidate = null; gpu.pressureStreak = 0; return; }
    if (want === gpu.pressure) { gpu.pressureCandidate = null; gpu.pressureStreak = 0; return; }
    const up = want > gpu.pressure;
    const need = up ? T.pressureUpStreak : T.pressureDownStreak;
    if (gpu.pressureCandidate === want) gpu.pressureStreak += 1;
    else { gpu.pressureCandidate = want; gpu.pressureStreak = 1; }
    if (gpu.pressureStreak >= need) {
      gpu.pressure = want; gpu.pressureCandidate = null; gpu.pressureStreak = 0;
      gpu.pressureChanges += 1;
      postfx.dirty = true; // 압력이 바뀌면 다음 틱에 예산 계획을 다시 세운다
    }
  }

  /* ════════════════════════ 컨텍스트 손실/복구 ════════════════════════ */
  function markContextLost() {
    if (ctx.lost) return;
    ctx.lost = true; ctx.losses += 1;
    gpu.active = null; gpu.pending.length = 0; gpu.available = false; gpu.reason = 'context-lost';
    gpu.ext = null; gpu.forecast = null; gpu.lastGpuMs = null;
    gpu.pressure = 0; gpu.pressureCandidate = null; gpu.pressureStreak = 0; gpu.pressureBasis = 'none';
    gpu.sampleSeq = 0;
    try { gpu.predictor.reset(); } catch (e) { /* noop */ }
    postfx.dirty = true; postfx.lastSignature = '';
    postfx.plannedOnce = false;
  }
  function markContextRestored() {
    if (!ctx.lost) return;
    ctx.lost = false; ctx.restores += 1;
    gpu.epoch += 1;
    gpu.reason = 'uninit';
    try { postfx.cache.clear(); } catch (e) { /* noop */ }
    postfx.dirty = true; postfx.lastSignature = ''; postfx.plannedOnce = false;
    initSampler();
  }
  function detectContextChange() {
    const gl = gpu.gl;
    if (!gl || typeof gl.isContextLost !== 'function') return;
    let lost = false;
    try { lost = !!gl.isContextLost(); } catch (e) { lost = false; }
    if (lost && !ctx.lost) markContextLost();
    else if (!lost && ctx.lost) markContextRestored();
  }

  /* ════════════════════════ Post-FX 예산 계획/적용 ════════════════════════ */
  function applyActiveNow() {
    if (!flags.enabled) return false;
    if (flags.forced) return true;
    if (call('isMobile', false)) return true;
    if (call('isLowEnd', false)) return true;
    return false; // 데스크톱 기본 — 계획만(관찰 전용), 기존 화질 그대로
  }

  function readCap() {
    const v = call('getCap', 100);
    return clamp(Math.round(isFiniteNum(v) ? v : 100), 0, 100);
  }

  function budgetFor(info) {
    const lowEnd = !!call('isLowEnd', false);
    const mobile = !!call('isMobile', false) || lowEnd || !!info.ios;
    const tier = lowEnd ? 'lowEnd' : (mobile ? 'mobile' : 'desktop');
    const base = T.budgets[tier];
    const p = clamp(gpu.pressure | 0, 0, 2);
    const budgetUs = Math.max(T.pressureBudgetMinUs, Math.round(base.budgetUs * T.pressureFactor[p]));
    return { tier, budgetUs, budgetBytes: base.budgetBytes, pressure: p };
  }

  function buildPostFxInput(info, cap, budget) {
    const prev = Array.isArray(postfx.lastApplied) ? postfx.lastApplied : [];
    const passes = ASTRA_OPT_POSTFX_PASSES.map((p) => {
      const supported = (p.id === 'bloom') ? !!info.bloomSupported
        : (p.id === 'fxaa') ? !!info.fxaaSupported
        : !!info.gradeSupported;
      const item = { id: p.id, required: false, levels: p.levels.map((l) => Object.assign({}, l, { supported: l.off ? true : supported })) };
      const pv = prev.find((s) => s.id === p.id);
      if (pv && p.levels.some((l) => l.id === pv.level)) item.previous = pv.level;
      return item;
    });
    return { cap, budgetUs: budget.budgetUs, budgetBytes: budget.budgetBytes, switchPenalty: T.switchPenalty, passes };
  }

  function planPostFxNow() {
    postfx.runs += 1;
    postfx.plannedOnce = true;
    try {
      const rawInfo = H.getPostFxInfo ? call('getPostFxInfo', null) : null;
      const info = (rawInfo && typeof rawInfo === 'object') ? rawInfo : { bloomSupported: false, fxaaSupported: false, gradeSupported: false, ios: false };
      const cap = readCap();
      const budget = budgetFor(info);
      const input = buildPostFxInput(info, cap, budget);
      const plan = postfx.cache.plan(input);
      postfx.lastInput = Object.freeze({
        cap, tier: budget.tier, pressure: budget.pressure, pressureBasis: gpu.pressureBasis,
        budgetUs: budget.budgetUs, budgetBytes: budget.budgetBytes,
        supported: Object.freeze({ bloom: !!info.bloomSupported, fxaa: !!info.fxaaSupported, grade: !!info.gradeSupported }),
      });
      if (!plan.ok) {
        postfx.lastPlan = Object.freeze({ ok: false, reason: plan.reason || 'no-feasible', selection: Object.freeze([]) });
        postfx.skipped += 1; postfx.reason = plan.reason || 'no-feasible';
        return null;
      }
      const sel = plan.selection.map((s) => Object.freeze({ id: s.id, level: s.level, off: !!s.off }));
      postfx.lastPlan = Object.freeze({
        ok: true, score: plan.score, utility: plan.utility, us: plan.us, bytes: plan.bytes, switches: plan.switches, visited: plan.visited,
        selection: Object.freeze(sel),
      });
      if (!applyActiveNow()) { postfx.skipped += 1; postfx.reason = 'observe-only'; return null; }
      const sig = sel.map((s) => s.id + ':' + s.level).join('|');
      if (sig === postfx.lastSignature) return null; // 이미 같은 구성이 적용됨
      let res = null;
      try { res = H.applyPostFx ? H.applyPostFx(sel.map((s) => ({ id: s.id, level: s.level, off: s.off }))) : null; } catch (e) { res = { applied: false, reason: 'host-throw:' + errText(e) }; }
      const applied = res === true || !!(res && res.applied === true);
      if (!applied) {
        postfx.skipped += 1;
        postfx.reason = (res && res.reason) || 'host-not-applied';
        return null;
      }
      postfx.lastSignature = sig;
      postfx.lastApplied = sel.map((s) => Object.freeze({ id: s.id, level: s.level }));
      postfx.applied += 1; postfx.appliedCount += 1; postfx.appliedFrame = frameSeq;
      postfx.reason = null; postfx.lastErr = null;
      return sig;
    } catch (e) {
      postfx.fails += 1; postfx.lastErr = errText(e);
      state.errors.push('postfx:' + errText(e));
      return null;
    }
  }

  /* ════════════════════════ 인스턴스 업로드 계획/적용 ════════════════════════ */
  function poolAdd(rec, slot) {
    if (!(slot >= 0 && slot < rec.capacity)) return;
    if (rec.seen.has(slot)) return;
    rec.seen.add(slot);
    rec.dirty.push(slot);
  }

  /**
   * InstancedMesh 풀의 실제 쓰기 메서드(push/stamp/update)를 감싼다.
   * opts: { name, mesh?, write?: 'push'|'stamp'|'update', mode?: 'slot'|'prefix', capacity?: number }
   */
  function trackInstancePool(handle, opts) {
    if (disposed || !flags.enabled || !flags.upload) return null;
    if (!handle || typeof handle !== 'object' || !opts || typeof opts !== 'object') return null;
    try {
      const writeName = String(opts.write || 'push');
      const orig = handle[writeName];
      const mesh = opts.mesh || handle.mesh;
      if (typeof orig !== 'function' || !mesh || !mesh.instanceMatrix) return null;
      const existing = upload.pools.find((p) => p.handle === handle && p.writeName === writeName);
      if (existing) return Object.freeze({ name: existing.name, capacity: existing.capacity });
      const attr = mesh.instanceMatrix;
      const capOpt = isFiniteNum(opts.capacity) ? opts.capacity : 0;
      const capacity = capOpt > 0 ? Math.floor(capOpt)
        : (isFiniteNum(mesh.count) && mesh.count > 0 ? Math.floor(mesh.count)
          : (isFiniteNum(attr.count) ? Math.floor(attr.count / T.uploadComponents) : 0));
      if (!(capacity > 0)) return null;
      const rec = {
        name: String(opts.name || writeName), handle, writeName, orig, mesh, attr, capacity,
        components: T.uploadComponents, mode: opts.mode === 'prefix' ? 'prefix' : 'slot',
        dirty: [], seen: new Set(),
        multi: typeof attr.addUpdateRange === 'function' && typeof attr.clearUpdateRanges === 'function',
        legacySingle: false,
        marks: 0, flushes: 0, ranges: 0, dirtySlots: 0, uploadedSlots: 0, savedSlots: 0, fallbackFull: 0, lastErr: null,
      };
      const wrapped = function (...args) {
        const out = orig.apply(this, args);
        try {
          if (!disposed && flags.upload && out !== undefined && out !== null) {
            if (rec.mode === 'prefix') {
              if (Number.isInteger(out) && out > 0) {
                const n = Math.min(out, rec.capacity);
                for (let i = 0; i < n; i += 1) poolAdd(rec, i);
                rec.marks += 1;
              }
            } else if (Number.isInteger(out) && out >= 0) {
              poolAdd(rec, out);
              rec.marks += 1;
            }
          }
        } catch (e) { /* 계측 실패는 원래 동작을 막지 않는다 */ }
        return out;
      };
      rec.wrapped = wrapped;
      handle[writeName] = wrapped;
      upload.pools.push(rec);
      return Object.freeze({ name: rec.name, capacity: rec.capacity, multi: rec.multi });
    } catch (e) {
      upload.errors += 1; state.errors.push('upload.track:' + errText(e));
      return null;
    }
  }

  function flushInstanceUploads() {
    if (disposed || !flags.enabled || !flags.upload) return;
    for (const rec of upload.pools) {
      if (!rec.dirty.length) continue;
      const dirty = rec.dirty.slice();
      rec.dirty.length = 0; rec.seen.clear();
      let plan = null;
      try {
        const multi = rec.multi;
        plan = planInstanceUploads({
          capacity: rec.capacity, components: rec.components, dirty,
          maxGapSlots: 0, maxRanges: T.uploadMaxRanges, singleRange: !multi,
          rangeOverheadComponents: T.uploadRangeOverheadComponents,
        });
      } catch (e) {
        rec.lastErr = errText(e); upload.errors += 1; rec.fallbackFull += 1; upload.fullFallbacks += 1;
        try { rec.attr.needsUpdate = true; } catch (e2) { /* noop */ }
        continue;
      }
      try {
        if (rec.multi) {
          rec.attr.clearUpdateRanges();
          for (const r of plan.ranges) rec.attr.addUpdateRange(r.offset, r.count);
          rec.attr.needsUpdate = true;
          rec.ranges += plan.ranges.length; rec.flushes += 1;
          rec.dirtySlots += plan.dirtySlots; rec.uploadedSlots += plan.uploadedSlots;
          rec.savedSlots += Math.max(0, rec.capacity - plan.uploadedSlots);
          upload.flushes += 1; upload.rangesTotal += plan.ranges.length; upload.dirtyTotal += plan.dirtySlots;
          upload.uploadedSlots += plan.uploadedSlots; upload.savedSlots += Math.max(0, rec.capacity - plan.uploadedSlots);
          upload.last = Object.freeze({ pool: rec.name, mode: 'ranges', dirtySlots: plan.dirtySlots, uploadedSlots: plan.uploadedSlots, extraSlots: plan.extraSlots, ranges: plan.ranges.length });
        } else if (rec.attr.updateRange && typeof rec.attr.updateRange === 'object') {
          // 레거시 three(r147) 단일 범위 — singleRange 계획의 스팬만 업로드(구간 밖은 건드리지 않는다).
          const span = plan.ranges[0] || { offset: 0, count: 0 };
          rec.attr.updateRange.offset = span.offset;
          rec.attr.updateRange.count = span.count;
          rec.attr.needsUpdate = true;
          rec.ranges += 1; rec.flushes += 1; rec.dirtySlots += plan.dirtySlots; rec.uploadedSlots += plan.uploadedSlots;
          upload.flushes += 1; upload.rangesTotal += 1; upload.dirtyTotal += plan.dirtySlots; upload.uploadedSlots += plan.uploadedSlots;
          upload.last = Object.freeze({ pool: rec.name, mode: 'single-range', dirtySlots: plan.dirtySlots, uploadedSlots: plan.uploadedSlots, extraSlots: plan.extraSlots, ranges: 1 });
        } else {
          // 부분 업로드 API 없음 — 계획은 세웠으나 기존 전체 업로드로 폴백(동작 동일).
          rec.attr.needsUpdate = true;
          rec.fallbackFull += 1; upload.fullFallbacks += 1;
          upload.last = Object.freeze({ pool: rec.name, mode: 'full-fallback', dirtySlots: plan.dirtySlots, uploadedSlots: plan.uploadedSlots, ranges: plan.ranges.length });
        }
      } catch (e) {
        rec.lastErr = errText(e); upload.errors += 1; rec.fallbackFull += 1; upload.fullFallbacks += 1;
        try { rec.attr.needsUpdate = true; } catch (e2) { /* noop */ }
      }
    }
  }

  /* ════════════════════════ 셰이더 변형 중복 제거(프리워밍) ════════════════════════ */
  function materialSignature(material, epoch) {
    try {
      const type = String(material.type || '');
      const cacheKey = typeof material.customProgramCacheKey === 'function' ? String(material.customProgramCacheKey() || '') : '';
      if (material.isShaderMaterial) {
        return epoch + '|S|' + type + '|' + cacheKey + '|' + String(material.vertexShader || '').length + '|' + String(material.fragmentShader || '').length + '|' + (material.glslVersion || '');
      }
      const libId = shaderLibIdOf(material);
      const flagsStr = [type, libId, String(material.side), material.transparent ? 't' : 'f', material.flatShading ? 'flat' : '',
        material.map ? 'map' : 'nomap', material.vertexColors ? 'vc' : '', material.alphaTest ? 'at' + material.alphaTest : '',
        material.isMeshStandardMaterial ? ('m' + (material.metalness === 1 ? 1 : 0)) : ''].join(',');
      return epoch + '|B|' + flagsStr + '|' + cacheKey;
    } catch (e) { return null; }
  }

  function materialJob(material, id, epoch, backend) {
    try {
      const type = String(material.type || '');
      const cacheKey = typeof material.customProgramCacheKey === 'function' ? String(material.customProgramCacheKey() || '') : '';
      if (material.isShaderMaterial) {
        const vs = String(material.vertexShader || '');
        const fs = String(material.fragmentShader || '');
        if (!vs || !fs || vs.length > 131072 || fs.length > 131072) return { id, priority: 5, shareable: false };
        if (cacheKey.length > 2048) return { id, priority: 5, shareable: false };
        let defines = '';
        try { defines = material.defines ? JSON.stringify(material.defines) : ''; } catch (e) { defines = ''; }
        const context = ('ShaderMaterial|' + (material.glslVersion || '') + '|' + defines).slice(0, 2048);
        const programKey = (type + '|' + (material.name || '') + '|' + cacheKey).slice(0, 8192);
        return { id, priority: 10, shareable: true, backend, epoch, context, programKey, vertex: vs, fragment: fs };
      }
      const libId = shaderLibIdOf(material);
      const lib = libId && THREEref && THREEref.ShaderLib ? THREEref.ShaderLib[libId] : null;
      if (!lib || typeof lib.vertexShader !== 'string' || typeof lib.fragmentShader !== 'string') return { id, priority: 5, shareable: false };
      if (cacheKey.length > 2048) return { id, priority: 5, shareable: false };
      let defines = '';
      try { defines = material.defines ? JSON.stringify(material.defines) : ''; } catch (e) { defines = ''; }
      const flagsStr = [type, String(material.side), material.transparent ? 't' : 'f', material.flatShading ? 'flat' : '',
        material.map ? 'map' : 'nomap', material.vertexColors ? 'vc' : '', material.alphaTest ? 'at' + material.alphaTest : '',
        material.isMeshStandardMaterial ? ('m' + (material.metalness === 1 ? 1 : 0)) : ''].join(',');
      const context = ('builtin|' + libId + '|' + defines).slice(0, 2048);
      const programKey = (type + '|' + flagsStr + '|' + cacheKey).slice(0, 8192);
      return { id, priority: 10, shareable: true, backend, epoch, context, programKey, vertex: lib.vertexShader, fragment: lib.fragmentShader };
    } catch (e) { return null; }
  }

  /** 층 구축 직후 — 씬 재질을 호스트 서명으로 묶어 «대표 1개»만 프리워밍 큐에 넣는다. */
  function onFloorBuilt(theme) {
    if (disposed || !flags.enabled || !flags.prewarm) return null;
    prewarm.runs += 1;
    try {
      const scene = call('getScene', null);
      if (!scene || typeof scene.traverse !== 'function') { prewarm.last = Object.freeze({ ok: false, reason: 'no-scene' }); return prewarm.last; }
      const backend = (renderer && renderer.capabilities && renderer.capabilities.isWebGL2 === false) ? 'webgl1' : 'webgl2';
      const epoch = gpu.epoch;
      const mats = []; const seenMat = new Set();
      const floorMat = call('getFloorMaterial', null);
      if (floorMat && floorMat.isMaterial) { seenMat.add(floorMat); mats.push(floorMat); }
      try {
        scene.traverse((o) => {
          if (!o || !o.material) return;
          const mm = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mm) { if (m && m.isMaterial && !seenMat.has(m)) { seenMat.add(m); mats.push(m); } }
        });
      } catch (e) { /* 부분 수집으로 계속 */ }
      // 이미 계획한 재질(같은 서명·같은 에포크)은 건너뛴다 — 층 전환마다 같은 변형을 다시 예약하지 않는다.
      const fresh = [];
      for (const m of mats) {
        if (fresh.length >= T.prewarmMaxCandidates) break;
        const sig = materialSignature(m, epoch);
        const prev = sig !== null ? prewarm.plannedByMaterial.get(m) : undefined;
        if (prev !== undefined && prev === sig) { prewarm.skippedPlanned += 1; continue; }
        fresh.push(m);
      }
      if (!fresh.length) {
        prewarm.last = Object.freeze({ ok: true, theme: theme || null, requested: 0, planned: 0, avoided: 0, enqueued: 0, skippedPlanned: prewarm.skippedPlanned, reps: Object.freeze([]) });
        return prewarm.last;
      }
      const jobToMaterial = new Map();
      const jobs = [];
      for (let i = 0; i < fresh.length; i += 1) {
        const m = fresh[i];
        const job = materialJob(m, 'v93m' + i, epoch, backend);
        if (!job) continue;
        if (m === floorMat) job.priority = 20;
        jobs.push(job); jobToMaterial.set(job.id, m);
      }
      if (!jobs.length) { prewarm.last = Object.freeze({ ok: false, reason: 'no-jobs' }); return prewarm.last; }
      const plan = planShaderPrewarm({ jobs });
      prewarm.seq += 1;
      const reps = []; let enqueued = 0; let rejected = 0;
      const enqueueFn = typeof H.enqueuePrewarm === 'function' ? H.enqueuePrewarm : null;
      for (const g of plan.groups) {
        const material = jobToMaterial.get(g.representative);
        if (!material) continue;
        let ok = false;
        if (enqueueFn) {
          let res = null;
          try { res = enqueueFn('v93_' + prewarm.seq + '_' + g.representative, material, { costMs: 0.5, priority: g.priority }); } catch (e) { res = null; }
          ok = res === true || !!(res && res.ok === true);
        }
        if (ok) {
          enqueued += 1; reps.push(g.representative);
          // 대표가 성공하면 그 그룹 구성원 전체가 이번 컨텍스트 에포크에서 계획 완료된 변형이다.
          for (const mid of g.members) {
            const mm = jobToMaterial.get(mid);
            if (mm) { const sig = materialSignature(mm, epoch); if (sig !== null) prewarm.plannedByMaterial.set(mm, sig); }
          }
        } else if (enqueueFn) { rejected += 1; }
      }
      prewarm.requested += plan.requested; prewarm.planned += plan.planned; prewarm.avoided += plan.avoided;
      prewarm.enqueued += enqueued; prewarm.rejected += rejected;
      prewarm.last = Object.freeze({
        ok: true, theme: theme || null, requested: plan.requested, planned: plan.planned, avoided: plan.avoided,
        enqueued, rejected, skippedPlanned: prewarm.skippedPlanned, reps: Object.freeze(reps),
      });
      return prewarm.last;
    } catch (e) {
      prewarm.errors += 1; state.errors.push('prewarm:' + errText(e));
      prewarm.last = Object.freeze({ ok: false, reason: 'error:' + errText(e) });
      return prewarm.last;
    }
  }

  /* ════════════════════════ 프레임 훅 ════════════════════════ */
  function update() {
    if (disposed) return;
    frameSeq += 1;
    try { detectContextChange(); } catch (e) { /* noop */ }
    if (!ctx.lost && !gpu.available && gpu.reason === 'uninit') { try { initSampler(); } catch (e) { /* noop */ } }
    try { pollGpuQueries(); } catch (e) { /* noop */ }
    if (frameSeq % T.pressurePollFrames === 0) { try { updatePressure(); } catch (e) { /* noop */ } }
    if (!flags.enabled) return;
    const due = (frameSeq % T.postfxIntervalFrames === 0) || postfx.dirty || !postfx.plannedOnce;
    if (due) { postfx.dirty = false; planPostFxNow(); }
  }

  /** 렌더 직전 — 이번 프레임에 바뀐 인스턴스 슬롯만 부분 업로드 범위로 반영한다. */
  function beforeRender() {
    if (disposed) return;
    flushInstanceUploads();
  }

  function debug() {
    return Object.freeze({
      id: ASTRA_MOBILE_OPT_ID, version: ASTRA_MOBILE_OPT_VERSION, disposed,
      flags: Object.freeze(Object.assign({}, flags)),
      applyActive: applyActiveNow(),
      frame: frameSeq,
      postfx: Object.freeze({
        runs: postfx.runs, applied: postfx.applied, skipped: postfx.skipped, fails: postfx.fails,
        appliedFrame: postfx.appliedFrame, reason: postfx.reason, lastErr: postfx.lastErr,
        appliedSignature: postfx.lastSignature || null,
        lastApplied: postfx.lastApplied ? Object.freeze(postfx.lastApplied.map((s) => Object.freeze({ id: s.id, level: s.level }))) : null,
        lastInput: postfx.lastInput, lastPlan: postfx.lastPlan,
      }),
      gpu: Object.freeze({
        available: gpu.available, reason: gpu.reason, epoch: gpu.epoch, samples: gpu.samples, invalid: gpu.invalid, dropped: gpu.dropped,
        pending: gpu.pending.length, lastGpuMs: gpu.lastGpuMs, forecast: gpu.forecast,
        pressure: gpu.pressure, pressureBasis: gpu.pressureBasis, pressureChanges: gpu.pressureChanges,
        snapshot: gpu.predictor.snapshot(),
      }),
      upload: Object.freeze({
        pools: Object.freeze(upload.pools.map((p) => Object.freeze({
          name: p.name, capacity: p.capacity, write: p.writeName, mode: p.mode, multi: p.multi,
          dirtyPending: p.dirty.length, marks: p.marks, flushes: p.flushes, ranges: p.ranges,
          dirtySlots: p.dirtySlots, uploadedSlots: p.uploadedSlots, savedSlots: p.savedSlots,
          fallbackFull: p.fallbackFull, lastErr: p.lastErr,
        }))),
        flushes: upload.flushes, rangesTotal: upload.rangesTotal, dirtyTotal: upload.dirtyTotal,
        uploadedSlots: upload.uploadedSlots, savedSlots: upload.savedSlots, fullFallbacks: upload.fullFallbacks,
        errors: upload.errors, last: upload.last,
      }),
      prewarm: Object.freeze({
        runs: prewarm.runs, requested: prewarm.requested, planned: prewarm.planned, avoided: prewarm.avoided,
        enqueued: prewarm.enqueued, rejected: prewarm.rejected, skippedPlanned: prewarm.skippedPlanned,
        errors: prewarm.errors, last: prewarm.last,
      }),
      context: Object.freeze({ lost: ctx.lost, losses: ctx.losses, restores: ctx.restores }),
      errors: Object.freeze(state.errors.slice(-8)),
    });
  }

  function dispose() {
    if (disposed) return Object.freeze({ disposed: true, already: true });
    disposed = true; state.disposed = true;
    // 감싼 풀 메서드 원복(호스트는 원래 함수 그대로 사용)
    for (const rec of upload.pools) {
      try { if (rec.handle && rec.handle[rec.writeName] === rec.wrapped && typeof rec.orig === 'function') rec.handle[rec.writeName] = rec.orig; } catch (e) { /* noop */ }
      rec.dirty.length = 0; rec.seen.clear();
    }
    disposeSamplerQueries();
    try { gpu.predictor.reset(); } catch (e) { /* noop */ }
    try { postfx.cache.clear(); } catch (e) { /* noop */ }
    postfx.lastApplied = null; postfx.lastSignature = '';
    return Object.freeze({ disposed: true, already: false, pools: upload.pools.length, flushes: upload.flushes, errs: state.errors.length });
  }

  return Object.freeze({
    id: ASTRA_MOBILE_OPT_ID, version: ASTRA_MOBILE_OPT_VERSION, modules: ASTRA_MOBILE_OPT_MODULES, flags,
    update, beforeRender, flushInstanceUploads, trackInstancePool, onFloorBuilt,
    beginGpuSample, endGpuSample, notifyContextLost: markContextLost, notifyContextRestored: markContextRestored,
    planPostFxNow, debug, dispose,
    get disposed() { return disposed; },
  });
}
