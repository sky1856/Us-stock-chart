/* darkchoco_astra_mobile_opt_v93.mjs — ASTRA 모바일 최적화 4종 《다크 솔트》 본편 실배선 어댑터 (?v=93)
 * ════════════════════════════════════════════════════════════════════════════
 * 대상 모듈(main 병합분 · 순수 계획/예측 API · 부수효과 0):
 *   1) astra_postfx_budget_plan_v1.mjs      — planPostFX / createPostFXPlanCache   : Post-FX 패스 예산 계획
 *   2) astra_gpu_workload_prediction_v1.mjs — createGpuWorkloadPrediction          : GPU 부하 예측(완료된 GPU 타이머 표본)
 *   3) astra_instance_upload_plan_v1.mjs    — planInstanceUploads                  : 인스턴스 부분 업로드 범위 계획
 *   4) astra_shader_variant_dedupe_v1.mjs   — planShaderPrewarm                    : 셰이더 변형 프리워밍 중복 제거
 *
 * ── 기본 활성화 정책 (DOT 독립 검수 #8018015535 권고 반영 · 옵트인) ──
 *   · 기본은 **OFF** — 검증된 기존 경로를 그대로 쓴다(계획·GL 쿼리·업로드 래핑·프리워밍 예약·호스트 합성 패스 변경 0).
 *   · `?astra_opt=1` 을 붙였을 때만 실험 적용(opt-in). 전 기기(데스크톱 포함)에서 4종이 동작한다.
 *     (기존의 “PC 관찰 전용” 표기는 업로드·프리워밍·GPU 쿼리까지 바꾸므로 폐기 — OFF 와 구분되는 명시적 옵트인만 둔다.)
 *   · `?astra_opt=0` 은 명시적 비활성(기본과 동일하게 완전 무동작). `?astra_prewarm=0` · `?astra_upload=0` 개별 비활성.
 *
 * 배선 방식(실제 호스트 연동 — 죽은 import·가짜 호출 없음):
 *   ① Post-FX 예산 — dungeon3d.js 의 실제 합성 패스(UnrealBloomPass · FXAA+그레이드 ShaderPass · iOS LDR FXAA 파이프라인)를
 *      예산 계획 결과(selection)대로 «실제로» 켜고 끄고 품질 단계를 바꾼다(호스트 훅 applyPostFx).
 *      · cap 은 브리지(#549/#550 ControlCapArbiter)의 effectiveCap 을 그대로 쓰고, 매 프레임 cap 변화를 감지해 즉시 재계획한다.
 *      · 비용·효용 수치는 **호스트 추정치(µs)이며 실측 아님** — bloom low 는 강도 0.55 배율만 바꾸고 동일 렌더 타깃·블러 패스를
 *        그대로 돌리므로 GPU 비용 절감이 보장되지 않는다. iOS FXAA/grade off 도 셰이더 분기 비용 추정일 뿐 실측 전이다.
 *   ② GPU 부하 예측 — EXT_disjoint_timer_query_webgl2 로 «실제 완료된 GPU 표본(ms)»을 모아 예측기에 넣고,
 *      overBudgetRisk/상한 초과가 이어지면 압력(0→1→2)을 올려 Post-FX 예산을 줄인다(히스테리시스로 출렁임 방지).
 *      · 확장이 없는 기기(iOS Safari 등)에서는 예측기를 돌리지 않는다(가짜 GPU 표본 금지). 호스트 rAF p95 를 «보조 압력»으로만.
 *      · begin/end 실패(throw 또는 GL 오류·CURRENT_QUERY 불일치)는 쿼리를 정확히 1회 end/delete 하고 냉각(지수 백오프) 후 재시도,
 *        4회 연속 실패 시 세션 비활성. `?devqa=1` 소유권은 매 begin 재검사. 렌더 예외 프레임은 유효 표본으로 기록하지 않는다.
 *   ③ 인스턴스 업로드 — 잔상·발자국·접지 그림자 InstancedMesh 의 실제 쓰기를 감싸 바뀐 슬롯만 부분 업로드 범위로 계산.
 *      · ACK(렌더러가 범위를 비움/updateRange.count=-1) 전에는 미업로드 범위를 합집합으로 유지한다(렌더 생략 프레임 대응).
 *      · 전체 업로드 폴백은 빈 범위(=전체 표시)가 아니라 명시적 전체 범위(r169 [0,cap*16] · r147 updateRange [0,cap*16])로 예약해
 *        렌더 ACK 전까지 보존한다(빈 범위는 전체 «예약»과 ACK 를 구분할 수 없음).
 *      · wrapper 진입 전 버전이 expected/issued 와 다르면 외부 writer 변화로 보고 forceFull 확정(흡수 금지).
 *      · 실제 uploaded 통계(uploadedSlots/Components/savedSlots)는 렌더 ACK 이후만 반영한다(예정 범위는 issued·planned 항목).
 *      · r147 legacy 는 단일 updateRange 뿐이라 합집합을 min start~max end 한 span 으로 합쳐 올린다.
 *      · 모르는 writer/version/범위가 감지되면 범위를 clear 하고 전체 업로드로 폴백한다.
 *      · 계획 절감치와 «실제 업로드된 컴포넌트 수» 를 분리해 기록한다(실제 업로드가 더 클 수 있음).
 *   ④ 셰이더 변형 중복 제거 — 층 구축 때 재질의 실제 소스·defines·캐시키·렌더 변형(instancing/skinning/morph/tangent/맵/라이트)을
 *      서명으로 묶어 «같은 변형» 그룹 대표 1개만 브리지 프리워밍 큐에 예약한다.
 *      · 예약 성공은 컴파일 완료가 아니다 — 브리지 verify() 로 완료 확인된 변형만 계획 확정, 실패/취소/누락은 다음 층에서 재시도.
 *      · 불확실한 재질(혼합 사용·미지원 라이브러리·소스/키 한도 초과)은 shareable:false. 컨텍스트 복구(epoch++) 시 전 변형 재예약.
 *   ⑤ 컨텍스트 손실/복구 — 호스트 캔버스의 webglcontextlost/restored 이벤트가 notifyContextLost/Restored 를 직접 호출한다.
 *      손실 시 대기 쿼리/토큰/압력/계획/업로드 대기 범위를 초기화, 복구 시 epoch 증가·예측기/계획 캐시 리셋·샘플러 재오픈.
 *
 * 안전 불변식:
 *   · 모든 단계 try/catch 격리 — 어느 하나가 예외여도 게임·기존 렌더 경로는 그대로(안전 폴백).
 *   · 게임 규칙·전투 판정·입력은 건드리지 않는다(시각·업로드·프리워밍 예산만).
 *   · dispose() 는 감싼 풀 메서드를 원복하고 예약 쿼리를 정확히 정리한다(멱등 · 누수 0). THREE 자원을 새로 만들지 않는다.
 *   · Math.random / DOM 전역 의존 없음(query 파싱만 location.search 를 옵션으로 받음).
 * ════════════════════════════════════════════════════════════════════════════ */

import { createPostFXPlanCache } from './astra_postfx_budget_plan_v1.mjs';
import { createGpuWorkloadPrediction } from './astra_gpu_workload_prediction_v1.mjs';
import { planInstanceUploads } from './astra_instance_upload_plan_v1.mjs';
import { planShaderPrewarm } from './astra_shader_variant_dedupe_v1.mjs';

export const ASTRA_MOBILE_OPT_ID = 'darkchoco_astra_mobile_opt_v93';
export const ASTRA_MOBILE_OPT_VERSION = '93.0.1';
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
  gpuFailCooldownFrames: 30,
  gpuFailCooldownMax: 600,
  gpuMaxFailures: 4,
  errorLogMax: 32,
  uploadMaxRanges: 8,
  uploadRangeOverheadComponents: 64,
  uploadComponents: 16,
  prewarmMaxCandidates: 24,
  prewarmScanMs: 4,
  prewarmMaxNodes: 4096,
  prewarmMaxMaterialRefs: 8192,
  prewarmMaxSignatureAttempts: 96,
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

/** 호스트가 실제로 토글하는 합성 패스 3종의 비용/효용 추정(가산 µs · reserved bytes — 실측 아님). */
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

/**
 * ?astra_opt=1(옵트인 실험 적용) · ?astra_opt=0(명시 비활성) · ?astra_prewarm=0 · ?astra_upload=0 파싱.
 * 기본은 **비활성(opt-in)** — 검증된 기존 경로 그대로(계획·GL·업로드·프리워밍·호스트 패스 변경 0).
 */
export function parseAstraOptFlags(search) {
  const out = { enabled: false, forced: false, explicitOff: false, optIn: false, prewarm: true, upload: true };
  try {
    const s = typeof search === 'string' ? search : (typeof location !== 'undefined' && location && location.search ? location.search : '');
    const q = new URLSearchParams(s);
    const v = q.get('astra_opt');
    if (v === '1' || v === 'on' || v === 'true') { out.enabled = true; out.forced = true; out.optIn = true; }
    else if (v === '0' || v === 'off' || v === 'false') { out.enabled = false; out.explicitOff = true; }
    const pw = q.get('astra_prewarm');
    if (pw === '0' || pw === 'off' || pw === 'false') out.prewarm = false;
    const up = q.get('astra_upload');
    if (up === '0' || up === 'off' || up === 'false') out.upload = false;
  } catch (e) { /* URLSearchParams 없는 환경 — 기본값(비활성) */ }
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

const MATERIAL_MAP_KEYS = Object.freeze(['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap', 'bumpMap', 'displacementMap', 'lightMap', 'envMap', 'specularMap', 'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'sheenColorMap', 'sheenRoughnessMap', 'transmissionMap', 'thicknessMap', 'iridescenceMap', 'iridescenceThicknessMap', 'gradientMap']);
const MATERIAL_PROP_KEYS = Object.freeze(['side', 'transparent', 'opacity', 'depthTest', 'depthWrite', 'flatShading', 'vertexColors', 'wireframe', 'alphaTest', 'toneMapped', 'fog', 'premultipliedAlpha', 'dithering', 'metalness', 'roughness', 'emissiveIntensity', 'shininess', 'transmission', 'thickness', 'clearcoat', 'clearcoatRoughness', 'sheen', 'sheenRoughness', 'iridescence', 'iridescenceIOR', 'specularIntensity', 'ior', 'reflectivity', 'combine', 'refractionRatio', 'sizeAttenuation', 'rotation', 'polarAngle', 'lights', 'clipping', 'clipShadows', 'morphTargets', 'morphNormals', 'skinning', 'alphaToCoverage', 'forceSinglePass', 'blending', 'shadowSide', 'precision', 'wireframeLinewidth']);

/** 재질 상태(맵 유무·주요 플래그/수치)를 결정적 문자열로 기술(프로그램 변형에 영향). */
function materialFlagsStr(material) {
  let maps = '';
  for (let i = 0; i < MATERIAL_MAP_KEYS.length; i += 1) maps += material[MATERIAL_MAP_KEYS[i]] ? '1' : '0';
  const props = [];
  for (let i = 0; i < MATERIAL_PROP_KEYS.length; i += 1) {
    const v = material[MATERIAL_PROP_KEYS[i]];
    if (v === undefined || v === null) { props.push('-'); continue; }
    if (typeof v === 'number') props.push(Number.isFinite(v) ? String(Math.round(v * 1000) / 1000) : 'NaN');
    else if (typeof v === 'boolean' || typeof v === 'string') props.push(String(v));
    else props.push('o');
  }
  return maps + '|' + props.join(',');
}

/** 렌더 변형 사용 정보(같은 재질이 일반/인스턴싱 등에 섞여 쓰이면 불확실 → shareable:false 근거). */
function usageStrOf(u) {
  if (!u || typeof u !== 'object') return 'usage:none';
  return 'usage:n' + u.n + ',i' + u.instanced + ',s' + u.skinned + ',m' + u.morph + ',t' + u.tangent + ',ic' + u.instanceColor;
}
function usageAmbiguous(u, traverseOk) {
  if (!traverseOk) return true;
  if (!u || u.n <= 0) return true;
  if (u.instanced > 0 && u.instanced < u.n) return true;
  if (u.skinned > 0 && u.skinned < u.n) return true;
  if (u.morph > 0 && u.morph < u.n) return true;
  if (u.tangent > 0 && u.tangent < u.n) return true;
  if (u.instanceColor > 0 && u.instanceColor < u.n) return true;
  return false;
}
function definesStrOf(material) {
  try {
    if (!material.defines) return '';
    const s = JSON.stringify(material.defines);
    return typeof s === 'string' ? s : null;
  } catch (e) { return null; }
}
function mergeRanges(list) {
  const arr = [];
  for (const r of list) {
    if (!r) continue;
    const start = r.start, count = r.count;
    if (!(Number.isFinite(start) && Number.isFinite(count) && count > 0 && start >= 0)) continue;
    arr.push({ start: Math.floor(start), count: Math.floor(count) });
  }
  arr.sort((a, b) => a.start - b.start || a.count - b.count);
  const out = [];
  for (const r of arr) {
    const last = out[out.length - 1];
    if (last && r.start <= last.start + last.count) {
      const end = Math.max(last.start + last.count, r.start + r.count);
      last.count = end - last.start;
    } else out.push({ start: r.start, count: r.count });
  }
  return out;
}
function rangesMatch(attrRanges, ours) {
  if (!attrRanges || !ours || attrRanges.length !== ours.length) return false;
  for (let i = 0; i < ours.length; i += 1) {
    const a = attrRanges[i], b = ours[i];
    if (!a) return false;
    const start = (a.start !== undefined ? a.start : a.offset);
    if (start !== b.start || a.count !== b.count) return false;
  }
  return true;
}
function validateRanges(ranges, capacity, components) {
  const max = capacity * components;
  for (const r of ranges) { if (!(r.start >= 0 && r.count > 0 && r.start + r.count <= max)) return false; }
  return true;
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
  function pushErr(msg) {
    try {
      if (state.errors.length >= T.errorLogMax) state.errors.splice(0, state.errors.length - T.errorLogMax + 1);
      state.errors.push(String(msg).slice(0, 200));
    } catch (e) { /* noop */ }
  }

  /* ── ① Post-FX 예산 계획 상태 ─────────────────────────────────────────── */
  const postfx = {
    cache: createPostFXPlanCache(), runs: 0, applied: 0, skipped: 0, fails: 0,
    dirty: true, plannedOnce: false, lastErr: null, reason: null,
    lastInput: null, lastPlan: null, lastApplied: null, lastSignature: '', appliedFrame: 0, appliedCount: 0,
    lastCapSeen: null,
  };

  /* ── ② GPU 부하 예측·타이머 샘플러 상태 ────────────────────────────────── */
  const gpu = {
    gl: null, ext: null, available: false, reason: 'uninit',
    active: null, pending: [], epoch: 1, sampleSeq: 0, samples: 0, invalid: 0, dropped: 0,
    lastGpuMs: null, forecast: null,
    pressure: 0, pressureBasis: 'none', pressureCandidate: null, pressureStreak: 0, pressureChanges: 0,
    failCount: 0, cooldownUntilFrame: 0, disabled: false,
    predictor: createGpuWorkloadPrediction({ budgetMs: T.gpuBudgetMs, window: 32, minSamples: 4, maxMs: 10000 }),
  };
  const ctx = { lost: false, losses: 0, restores: 0 };

  /* ── ③ 인스턴스 업로드 상태 ───────────────────────────────────────────── */
  const upload = {
    pools: [], flushes: 0, rangesTotal: 0, dirtyTotal: 0, uploadedSlots: 0, savedSlots: 0,
    plannedUploadedSlots: 0, plannedSavedSlots: 0, uploadedComponents: 0,
    fullFallbacks: 0, errors: 0, last: null, lastAck: null,
  };
  let issueSeq = 0;

  /* ── ④ 셰이더 변형 중복 제거 상태 ─────────────────────────────────────── */
  const prewarm = {
    runs: 0, enqueued: 0, rejected: 0, avoided: 0, requested: 0, planned: 0, skippedPlanned: 0, skippedInflight: 0,
    confirmed: 0, failed: 0, retried: 0, errors: 0, seq: 0, last: null,
    plannedByMaterial: new WeakMap(), inflight: [], failedSigs: new Set(),
  };

  /* ════════════════════════ GPU 타이머 샘플러 ════════════════════════ */
  function devqaOwnsQueries() {
    try {
      const dq = typeof globalThis !== 'undefined' ? globalThis.__DARKSALT_DEVQA__ : null;
      return !!(dq && typeof dq.beginRender === 'function');
    } catch (e) { return false; }
  }
  function glNoError(gl) { return (gl && typeof gl.NO_ERROR === 'number') ? gl.NO_ERROR : 0; }
  function drainGlError(gl) {
    try { if (gl && typeof gl.getError === 'function') { const e = gl.getError(); if (typeof e === 'number') return e; } } catch (e) { /* noop */ }
    return 0;
  }
  function readGlError(gl) {
    try {
      if (!gl || typeof gl.getError !== 'function') return 0;
      const e = gl.getError();
      if (typeof e !== 'number') return 0;
      return e === glNoError(gl) ? 0 : e;
    } catch (e) { return 0; }
  }
  function hasQueryInspect(gl) {
    return !!(gl && typeof gl.getQuery === 'function' && typeof gl.CURRENT_QUERY === 'number');
  }
  function currentActiveQuery(gl, target) {
    try {
      if (hasQueryInspect(gl)) { const q = gl.getQuery(target, gl.CURRENT_QUERY); return q || null; }
    } catch (e) { /* noop */ }
    return null;
  }
  function releaseQuery(t, endFirst) {
    if (!t) return;
    if (t.released) { t.q = null; return; }
    const gl = gpu.gl;
    if (endFirst && gl && typeof gl.endQuery === 'function') {
      try { gl.endQuery(t.target !== undefined ? t.target : (gpu.ext ? gpu.ext.TIME_ELAPSED_EXT : undefined)); } catch (e) { /* noop */ }
    }
    t.released = true;
    const q = t.q; t.q = null;
    if (gl && q && typeof gl.deleteQuery === 'function') { try { gl.deleteQuery(q); } catch (e) { /* noop */ } }
  }
  function releaseAllSamplerQueries() {
    if (gpu.active) { releaseQuery(gpu.active, true); gpu.active = null; }
    for (const t of gpu.pending) releaseQuery(t, false);
    gpu.pending.length = 0;
  }
  function noteGpuFail(reason, msg) {
    gpu.available = false; gpu.reason = reason;
    gpu.failCount += 1;
    const wait = Math.min(T.gpuFailCooldownMax, T.gpuFailCooldownFrames * Math.pow(2, Math.min(4, gpu.failCount - 1)));
    gpu.cooldownUntilFrame = Math.max(gpu.cooldownUntilFrame, frameSeq + wait);
    if (gpu.failCount >= T.gpuMaxFailures) gpu.disabled = true;
    pushErr('gpu.' + reason + (msg ? ':' + msg : ''));
  }

  function initSampler() {
    if (gpu.available) return true;
    if (ctx.lost) { gpu.reason = 'context-lost'; return false; }
    if (gpu.disabled) return false;
    if (devqaOwnsQueries()) { gpu.reason = 'devqa-owned'; return false; }
    try {
      // 이미 검증한 확장은 재사용(getExtension 반복 호출 방지)
      if (gpu.gl && gpu.ext) { gpu.available = true; gpu.reason = 'ok'; return true; }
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
    releaseAllSamplerQueries();
    gpu.gl = null; gpu.ext = null;
  }

  /** 프레임 렌더 «직전» 호출 — 이번 프레임 GPU 시간을 잰다(확장 없으면 null). */
  function beginGpuSample() {
    if (disposed || !flags.enabled) return null;
    if (ctx.lost) return null;
    if (gpu.active) return null; // 한 번에 1개 쿼리만(재진입 방지)
    // devqa 소유권은 매 begin 재검사(도중에 devqa 가 확장을 가져갈 수 있다)
    if (devqaOwnsQueries()) { gpu.reason = 'devqa-owned'; return null; }
    if (gpu.disabled) return null;
    if (frameSeq < gpu.cooldownUntilFrame) return null; // 실패 후 안전 냉각
    if (!gpu.available && !initSampler()) return null;
    const gl = gpu.gl, ext = gpu.ext;
    if (!gl || !ext) return null;
    let q = null, token = null;
    try {
      if (typeof gl.isContextLost === 'function' && gl.isContextLost()) { markContextLost(); return null; }
      // 외부(devqa/다른 코드)가 이미 활성 쿼리를 갖고 있으면 시작하지 않는다(중첩 INVALID_OPERATION 예방)
      if (hasQueryInspect(gl) && currentActiveQuery(gl, ext.TIME_ELAPSED_EXT)) { gpu.reason = 'query-already-active'; return null; }
      while (gpu.pending.length >= T.gpuQueryMaxInflight) {
        gpu.dropped += 1;
        releaseQuery(gpu.pending.shift(), false);
      }
      q = gl.createQuery();
      if (!q) { noteGpuFail('create-query-null', 'null'); return null; }
      token = { q, epoch: gpu.epoch, target: ext.TIME_ELAPSED_EXT, valid: true, released: false };
      drainGlError(gl);
      let begun = false;
      try { gl.beginQuery(ext.TIME_ELAPSED_EXT, q); begun = true; } catch (e) { begun = false; }
      if (!begun) {
        // beginQuery throw — 생성한 쿼리는 우리 소유이므로 정확히 1회 delete
        releaseQuery(token, false);
        noteGpuFail('begin-error', 'throw');
        return null;
      }
      // throw 하지 않는 GL 오류(INVALID_OPERATION 등) · CURRENT_QUERY 불일치 감지
      const err = readGlError(gl);
      const curOk = hasQueryInspect(gl) ? (currentActiveQuery(gl, ext.TIME_ELAPSED_EXT) === q) : true;
      if (err !== 0 || !curOk) {
        if (curOk) { try { gl.endQuery(ext.TIME_ELAPSED_EXT); } catch (e2) { /* noop */ } }
        releaseQuery(token, false);
        noteGpuFail('begin-error', err !== 0 ? ('gl-' + err) : 'current-query-mismatch');
        return null;
      }
      gpu.active = token;
      return token;
    } catch (e) {
      if (token) releaseQuery(token, false);
      else if (q && gl && typeof gl.deleteQuery === 'function') { try { gl.deleteQuery(q); } catch (e2) { /* noop */ } }
      noteGpuFail('begin-error', errText(e));
      return null;
    }
  }

  /** 프레임 렌더 «직후» 호출 — 쿼리를 닫고 결과 대기열에 넣는다. ok===false(렌더 예외)면 무효 표본. */
  function endGpuSample(token, ok) {
    const t = token || gpu.active;
    if (!t || t !== gpu.active) return false;
    gpu.active = null;
    const renderOk = !(ok === false || (ok && typeof ok === 'object' && ok.success === false));
    if (!renderOk) t.valid = false;
    const gl = gpu.gl, ext = gpu.ext;
    if (!gl || !ext) { releaseQuery(t, false); return false; }
    let ended = false;
    let failMsg = '';
    try {
      if (typeof gl.isContextLost === 'function' && gl.isContextLost()) { releaseQuery(t, false); markContextLost(); return false; }
      drainGlError(gl);
      let threw = false;
      try { gl.endQuery(t.target); } catch (e) { threw = true; failMsg = 'throw'; }
      if (!threw) {
        const err = readGlError(gl);
        const curOk = hasQueryInspect(gl) ? (currentActiveQuery(gl, t.target) === null) : true;
        ended = err === 0 && curOk;
        if (!ended) failMsg = err !== 0 ? ('gl-' + err) : 'current-query-mismatch';
      }
    } catch (e) { ended = false; failMsg = errText(e); }
    if (ended) {
      gpu.pending.push(t);
      if (gpu.failCount > 0) gpu.failCount = 0;
      return true;
    }
    // end 실패 — 쿼리를 우리 소유로 정확히 1회 delete(대기열에 남기지 않는다)
    releaseQuery(t, false);
    noteGpuFail('end-error', failMsg || 'end-failed');
    return false;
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
        releaseQuery(t, false);
        recordGpuSample(gpuMs, t.valid !== false && !disjoint && gpuMs !== null);
        polled += 1;
      }
    } catch (e) {
      noteGpuFail('poll-error', errText(e));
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
  function resetPostFxPlanState() {
    postfx.dirty = true; postfx.plannedOnce = false; postfx.lastSignature = '';
    postfx.lastApplied = null; postfx.lastPlan = null; postfx.lastInput = null; postfx.lastCapSeen = null;
  }
  function resetPrewarm() {
    prewarm.inflight = [];
    prewarm.plannedByMaterial = new WeakMap();
    prewarm.failedSigs.clear();
    prewarm.last = null;
  }
  function markContextLost() {
    if (disposed || !flags.enabled) return;
    if (ctx.lost) return;
    ctx.lost = true; ctx.losses += 1;
    releaseAllSamplerQueries();
    gpu.available = false; gpu.reason = 'context-lost'; gpu.ext = null;
    gpu.forecast = null; gpu.lastGpuMs = null; gpu.sampleSeq = 0;
    gpu.pressure = 0; gpu.pressureCandidate = null; gpu.pressureStreak = 0; gpu.pressureBasis = 'none';
    gpu.failCount = 0; gpu.cooldownUntilFrame = 0;
    try { gpu.predictor.reset(); } catch (e) { /* noop */ }
    resetPostFxPlanState();
    for (const rec of upload.pools) {
      rec.pendingRanges = []; rec.inflight = null; rec.issuedVersion = null; rec.forceFull = true;
      rec.expectedVersion = (rec.attr && isFiniteNum(rec.attr.version)) ? rec.attr.version : 0;
    }
    resetPrewarm();
  }
  function markContextRestored() {
    if (disposed || !flags.enabled) return;
    if (!ctx.lost) return;
    ctx.lost = false; ctx.restores += 1;
    gpu.epoch += 1;
    gpu.reason = 'uninit';
    gpu.disabled = false; gpu.failCount = 0; gpu.cooldownUntilFrame = 0;
    try { postfx.cache.clear(); } catch (e) { /* noop */ }
    resetPostFxPlanState();
    resetPrewarm();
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
    // 옵트인(?astra_opt=1)일 때만 활성. 기본 OFF 는 어떤 패스도 바꾸지 않는다.
    return !!flags.enabled;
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
      postfx.lastCapSeen = cap;
      const budget = budgetFor(info);
      const input = buildPostFxInput(info, cap, budget);
      const plan = postfx.cache.plan(input);
      postfx.lastInput = Object.freeze({
        cap, tier: budget.tier, pressure: budget.pressure, pressureBasis: gpu.pressureBasis,
        budgetUs: budget.budgetUs, budgetBytes: budget.budgetBytes,
        costBasis: 'host-estimate-unmeasured',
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
      if (!applyActiveNow()) { postfx.skipped += 1; postfx.reason = 'disabled'; return null; }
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
      pushErr('postfx:' + errText(e));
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
      if (existing) return Object.freeze({ name: existing.name, capacity: existing.capacity, multi: existing.multi });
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
        legacy: false,
        pendingRanges: [], inflight: null, issuedVersion: null, expectedVersion: (isFiniteNum(attr.version) ? attr.version : 0),
        forceFull: false, unknownFull: 0,
        marks: 0, flushes: 0, ranges: 0, dirtySlots: 0,
        plannedUploadedSlots: 0, uploadedSlots: 0, plannedSavedSlots: 0, savedSlots: 0, uploadedComponents: 0,
        fallbackFull: 0, lastErr: null,
      };
      rec.legacy = !rec.multi && !!(attr.updateRange && typeof attr.updateRange === 'object');
      const wrapped = function (...args) {
        // 원래 writer 내부의 needsUpdate(예: #674) 로 인한 버전 증가만 «알려진 것»으로 기록한다.
        // wrapper 진입 전 버전이 expected/issued 와 다르면 외부 writer 가 먼저 버퍼를 건드린 것 → 전체 업로드 확정,
        // 그 변화를 «알려진 것»으로 흡수하지 않는다(다음 flush 가 전체 범위를 예약해 기존 dirty 를 잃지 않는다).
        const vBefore = (rec.attr && isFiniteNum(rec.attr.version)) ? rec.attr.version : 0;
        const knownBefore = (vBefore === rec.expectedVersion) || (rec.issuedVersion !== null && vBefore === rec.issuedVersion);
        const out = orig.apply(this, args);
        try {
          if (!disposed && flags.enabled && flags.upload) {
            if (!knownBefore) {
              if (!rec.forceFull) rec.unknownFull += 1;
              rec.forceFull = true; rec.pendingRanges = []; rec.inflight = null;
            } else if (rec.attr && isFiniteNum(rec.attr.version) && rec.attr.version !== vBefore) {
              rec.expectedVersion = rec.attr.version;
            }
            if (out !== undefined && out !== null) {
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
          }
        } catch (e) { /* 계측 실패는 원래 동작을 막지 않는다 */ }
        return out;
      };
      rec.wrapped = wrapped;
      handle[writeName] = wrapped;
      upload.pools.push(rec);
      return Object.freeze({ name: rec.name, capacity: rec.capacity, multi: rec.multi, legacy: rec.legacy });
    } catch (e) {
      upload.errors += 1; pushErr('upload.track:' + errText(e));
      return null;
    }
  }

  /** ACK 확인 — 렌더러가 범위를 비웠을 때만 «실제 업로드» 통계에 반영한다(예정 범위로 세지 않음). */
  function commitAck(rec) {
    const inf = rec.inflight;
    rec.inflight = null;
    if (!inf) return;
    const saved = Math.max(0, rec.capacity - inf.slots);
    rec.uploadedSlots += inf.slots;
    rec.uploadedComponents += inf.components;
    rec.savedSlots += saved;
    upload.uploadedSlots += inf.slots;
    upload.uploadedComponents += inf.components;
    upload.savedSlots += saved;
    upload.lastAck = Object.freeze({
      pool: rec.name, mode: inf.mode, dirtySlots: inf.dirtySlots,
      plannedUploadedSlots: inf.plannedUploadedSlots, plannedSavedSlots: inf.plannedSavedSlots,
      uploadedSlots: inf.slots, uploadedComponents: inf.components, actualSavedSlots: saved,
      ranges: inf.ranges, full: !!inf.full, unknownWriter: !!inf.unknownWriter, issueId: inf.id,
    });
    if (upload.last && upload.last.issueId === inf.id && upload.last.pendingAck) {
      upload.last = Object.freeze(Object.assign({}, upload.last, {
        acked: true, pendingAck: false, uploadedSlots: inf.slots, uploadedComponents: inf.components, actualSavedSlots: saved,
      }));
    }
  }

  /** 이번 flush 에서 예약한 업로드를 기록한다(통계는 ACK 전까지 0 · issued* 는 예정 범위). */
  function recordIssue(rec, o) {
    const id = (issueSeq += 1);
    const wrote = !!o.wroteRange && o.ranges > 0;
    rec.pendingRanges = o.pendingRanges;
    rec.inflight = wrote ? {
      id, slots: o.slots, components: o.components, ranges: o.ranges, mode: o.mode, dirtySlots: o.dirtySlots,
      plannedUploadedSlots: o.plannedUploadedSlots, plannedSavedSlots: o.plannedSavedSlots,
      full: !!o.full, unknownWriter: !!o.unknownWriter,
    } : null;
    upload.last = Object.freeze({
      pool: rec.name, mode: o.mode, dirtySlots: o.dirtySlots,
      plannedUploadedSlots: o.plannedUploadedSlots, plannedSavedSlots: o.plannedSavedSlots,
      issuedSlots: wrote ? o.slots : 0, issuedComponents: wrote ? o.components : 0,
      uploadedSlots: 0, uploadedComponents: 0, actualSavedSlots: 0,
      ranges: o.ranges, plannedRanges: o.plannedRanges !== undefined ? o.plannedRanges : o.ranges,
      pendingRanges: o.pendingRanges.length, extraSlots: o.extraSlots,
      full: !!o.full, unknownWriter: !!o.unknownWriter,
      acked: false, pendingAck: wrote, issueId: id,
    });
    if (wrote) checkImmediateAck(rec);
  }

  /** needsUpdate 직후 이미 ACK 이 관측되면(동기 모의 렌더러 등) 같은 호출 안에서 확정한다. */
  function checkImmediateAck(rec) {
    if (!rec.inflight || rec.pendingRanges.length === 0) return;
    const attr = rec.attr;
    if (rec.multi) {
      const configured = Array.isArray(attr.updateRanges) ? attr.updateRanges : [];
      if (configured.length === 0) { rec.pendingRanges = []; commitAck(rec); }
    } else if (rec.legacy && attr.updateRange) {
      if (attr.updateRange.count === -1) { rec.pendingRanges = []; commitAck(rec); }
    }
  }

  /**
   * 전체 업로드 — 빈 범위(=전체 표시)는 «전체 예약»과 «ACK(비었음)»을 구분할 수 없으므로
   * 명시적 전체 범위(r169 [0, cap*16] · r147 updateRange [0, cap*16])로 예약해 렌더 ACK 전까지 유지한다.
   * 반환: 1 명시 범위 기록 · -1 범위 API 예외(빈 범위 + needsUpdate 최소 폴백 · ACK 증거 없음)
   */
  function writeFull(rec) {
    const attr = rec.attr, maxComp = rec.capacity * rec.components;
    try {
      if (rec.multi) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, maxComp);
        attr.needsUpdate = true;
        return 1;
      }
      if (rec.legacy && attr.updateRange) {
        attr.updateRange.offset = 0;
        attr.updateRange.count = maxComp;
        attr.needsUpdate = true;
        return 1;
      }
      attr.needsUpdate = true;
      return 1;
    } catch (e) {
      rec.lastErr = errText(e);
      try {
        if (rec.multi && attr.clearUpdateRanges) attr.clearUpdateRanges();
        attr.needsUpdate = true;
      } catch (e2) { /* noop */ }
      return -1;
    }
  }

  function issueFullFallback(rec, dirty, unknownWriter, errAlreadyCounted, plannedUploadedSlots) {
    const attr = rec.attr;
    const cap = rec.capacity, comps = rec.components, maxComp = cap * comps;
    const curVersion = isFiniteNum(attr.version) ? attr.version : 0;
    const wrote = writeFull(rec);
    if (wrote === -1 && !errAlreadyCounted) upload.errors += 1;
    const ranges = wrote === 1 ? 1 : 0;
    const planned = plannedUploadedSlots || 0;
    rec.flushes += 1; rec.ranges += ranges; rec.fallbackFull += 1; upload.fullFallbacks += 1; upload.flushes += 1;
    rec.dirtySlots += dirty.length; upload.dirtyTotal += dirty.length;
    upload.rangesTotal += ranges;
    rec.plannedUploadedSlots += planned; upload.plannedUploadedSlots += planned;
    rec.issuedVersion = isFiniteNum(attr.version) ? attr.version : curVersion;
    rec.expectedVersion = rec.issuedVersion;
    recordIssue(rec, {
      mode: 'full-fallback', dirtySlots: dirty.length,
      plannedUploadedSlots: planned, plannedSavedSlots: 0,
      ranges, slots: cap, components: maxComp,
      pendingRanges: ranges ? [{ start: 0, count: maxComp }] : [],
      full: true, unknownWriter: !!unknownWriter, wroteRange: ranges === 1,
    });
  }

  function flushInstanceUploads() {
    if (disposed || !flags.enabled || !flags.upload) return;
    for (const rec of upload.pools) {
      try {
        if (!rec.dirty.length) {
          // dirty 가 없어도 ACK/외부 writer 상태만 갱신한다(대기 범위 합집합 유지 · ACK 커밋).
          reconcilePoolAck(rec);
          continue;
        }
        flushPool(rec);
      } catch (e) {
        rec.lastErr = errText(e); upload.errors += 1;
        rec.pendingRanges = []; rec.inflight = null;
        const dirty = rec.dirty.slice(); rec.dirty.length = 0; rec.seen.clear();
        try {
          if (rec.multi || rec.legacy) {
            issueFullFallback(rec, dirty, false, true, 0);
          } else {
            rec.fallbackFull += 1; upload.fullFallbacks += 1;
            rec.flushes += 1; upload.flushes += 1;
            rec.attr.needsUpdate = true;
            rec.issuedVersion = isFiniteNum(rec.attr.version) ? rec.attr.version : rec.issuedVersion;
            rec.expectedVersion = rec.issuedVersion;
          }
        } catch (e2) {
          try { rec.attr.needsUpdate = true; } catch (e3) { /* noop */ }
          rec.issuedVersion = isFiniteNum(rec.attr.version) ? rec.attr.version : rec.issuedVersion;
          rec.expectedVersion = rec.issuedVersion;
        }
      }
    }
  }

  /** dirty 없이도 렌더러 ACK / 외부 writer 를 판정해 대기 범위를 정리·커밋한다. */
  function reconcilePoolAck(rec) {
    const attr = rec.attr;
    const curVersion = isFiniteNum(attr.version) ? attr.version : 0;
    const versionUnknown = (curVersion !== rec.issuedVersion && curVersion !== rec.expectedVersion);
    if (rec.multi) {
      const configured = Array.isArray(attr.updateRanges) ? attr.updateRanges : [];
      if (rec.pendingRanges.length > 0 && configured.length === 0) { rec.pendingRanges = []; commitAck(rec); } // r169 ACK
      else if (configured.length > 0 && versionUnknown) {
        // 외부 writer 가 버퍼를 건드렸다 — 다음 flush 에서 전체 업로드로 폴백하도록 표시
        rec.forceFull = true; rec.inflight = null;
      } else if (configured.length > 0 && rec.pendingRanges.length > 0 && !rangesMatch(configured, rec.pendingRanges)) {
        rec.forceFull = true; rec.inflight = null;
      }
    } else if (rec.legacy && attr.updateRange) {
      const ur = attr.updateRange;
      if (ur.count === -1) {
        if (rec.pendingRanges.length > 0) { rec.pendingRanges = []; commitAck(rec); } // r147 ACK
        if (versionUnknown) rec.forceFull = true;
      } else if (rec.pendingRanges.length > 0) {
        const p = rec.pendingRanges[0];
        if (ur.offset !== p.start || ur.count !== p.count || versionUnknown) { rec.forceFull = true; rec.inflight = null; }
      } else if (versionUnknown) rec.forceFull = true;
    }
  }

  function flushPool(rec) {
    const attr = rec.attr;
    const cap = rec.capacity, comps = rec.components;
    const maxComp = cap * comps;
    const curVersion = isFiniteNum(attr.version) ? attr.version : 0;
    let fullUpload = false;
    let unknownWriter = false;

    /* 1) 이전 flush 의 ACK 확인 — 미업로드 범위는 합집합으로 남긴다(렌더 생략 프레임 대응). */
    if (rec.multi) {
      const configured = Array.isArray(attr.updateRanges) ? attr.updateRanges : [];
      if (rec.forceFull) {
        rec.pendingRanges = []; rec.inflight = null; rec.forceFull = false; fullUpload = true;
      } else if (configured.length === 0) {
        if (rec.pendingRanges.length > 0) { rec.pendingRanges = []; commitAck(rec); } // r169 렌더러가 업로드 후 clear → ACK
        if (curVersion !== rec.issuedVersion && curVersion !== rec.expectedVersion) { unknownWriter = true; }
      } else {
        // 아직 범위가 비워지지 않았다 → 렌더 생략(미업로드 · pending 유지) 또는 외부 writer
        if (curVersion !== rec.issuedVersion && curVersion !== rec.expectedVersion) { unknownWriter = true; }
        else if (rec.pendingRanges.length > 0 && !rangesMatch(configured, rec.pendingRanges)) { unknownWriter = true; }
      }
      if (unknownWriter) {
        rec.unknownFull += 1; rec.pendingRanges = []; rec.inflight = null; fullUpload = true;
      }
    } else if (rec.legacy) {
      const ur = attr.updateRange;
      const acked = (ur.count === -1);
      if (rec.forceFull) {
        rec.pendingRanges = []; rec.inflight = null; rec.forceFull = false; fullUpload = true;
      } else if (acked) {
        if (rec.pendingRanges.length > 0) { rec.pendingRanges = []; commitAck(rec); } // r147 렌더러가 업로드 후 count=-1 → ACK
        if (curVersion !== rec.issuedVersion && curVersion !== rec.expectedVersion) unknownWriter = true;
      } else if (rec.pendingRanges.length > 0) {
        const p = rec.pendingRanges[0];
        if (ur.offset !== p.start || ur.count !== p.count) {
          rec.unknownFull += 1; rec.pendingRanges = []; rec.inflight = null; fullUpload = true;
        } else if (curVersion !== rec.issuedVersion && curVersion !== rec.expectedVersion) {
          rec.unknownFull += 1; rec.pendingRanges = []; rec.inflight = null; fullUpload = true;
        }
      } else if (curVersion !== rec.issuedVersion && curVersion !== rec.expectedVersion) {
        rec.unknownFull += 1; rec.inflight = null; fullUpload = true;
      }
    } else {
      // 부분 업로드 API 없음 — 계획만 세우고 기존 전체 업로드(동작 동일).
      const dirty = rec.dirty.slice(); rec.dirty.length = 0; rec.seen.clear();
      let plan = null;
      try {
        plan = planInstanceUploads({ capacity: cap, components: comps, dirty, maxGapSlots: 0, maxRanges: 1, singleRange: true, rangeOverheadComponents: T.uploadRangeOverheadComponents });
      } catch (e) { rec.lastErr = errText(e); upload.errors += 1; plan = null; }
      rec.flushes += 1; rec.fallbackFull += 1; upload.fullFallbacks += 1; upload.flushes += 1;
      rec.dirtySlots += dirty.length; upload.dirtyTotal += dirty.length;
      if (plan) { rec.plannedUploadedSlots += plan.uploadedSlots; upload.plannedUploadedSlots += plan.uploadedSlots; rec.plannedSavedSlots += Math.max(0, cap - plan.uploadedSlots); upload.plannedSavedSlots += Math.max(0, cap - plan.uploadedSlots); }
      try { attr.needsUpdate = true; } catch (e) { /* noop */ }
      rec.uploadedSlots += cap; rec.uploadedComponents += maxComp; upload.uploadedSlots += cap; upload.uploadedComponents += maxComp;
      upload.last = Object.freeze({
        pool: rec.name, mode: 'full-fallback', dirtySlots: dirty.length, plannedUploadedSlots: plan ? plan.uploadedSlots : 0,
        plannedSavedSlots: plan ? Math.max(0, cap - plan.uploadedSlots) : 0,
        issuedSlots: cap, issuedComponents: maxComp, uploadedSlots: cap, uploadedComponents: maxComp,
        actualSavedSlots: 0, ranges: 0, pendingRanges: 0, full: true, unknownWriter: false,
        acked: true, pendingAck: false, issueId: 0,
      });
      return;
    }

    const dirty = rec.dirty.slice(); rec.dirty.length = 0; rec.seen.clear();

    if (fullUpload) {
      // 명시적 전체 범위로 예약(빈 범위는 전체 예약과 ACK 를 구분할 수 없음) → 렌더 ACK 전까지 보존
      issueFullFallback(rec, dirty, unknownWriter, false, 0);
      return;
    }

    if (!dirty.length) return;

    let plan = null;
    try {
      plan = planInstanceUploads({
        capacity: cap, components: comps, dirty,
        maxGapSlots: 0, maxRanges: rec.multi ? T.uploadMaxRanges : 1, singleRange: !rec.multi,
        rangeOverheadComponents: T.uploadRangeOverheadComponents,
      });
    } catch (e) {
      rec.lastErr = errText(e); upload.errors += 1;
      issueFullFallback(rec, dirty, false, true, 0);
      return;
    }

    const newRanges = plan.ranges.map((r) => ({ start: r.offset, count: r.count }));
    const merged = mergeRanges(rec.pendingRanges.concat(newRanges));
    if (!validateRanges(merged, cap, comps)) {
      // 범위 예외 — 전체 업로드 폴백
      rec.unknownFull += 1;
      issueFullFallback(rec, dirty, true, false, plan.uploadedSlots);
      return;
    }

    // r169 multi 는 합집합 구간 각각 · r147 legacy 는 단일 updateRange 뿐이라 합집합의 min start ~ max end 한 span 으로 합친다.
    const spans = rec.multi ? merged : [{ start: merged[0].start, count: (merged[merged.length - 1].start + merged[merged.length - 1].count) - merged[0].start }];
    const components = spans.reduce((s, r) => s + r.count, 0);
    const slots = components / comps;
    try {
      if (rec.multi) {
        attr.clearUpdateRanges();
        for (const r of spans) attr.addUpdateRange(r.start, r.count);
        attr.needsUpdate = true;
      } else {
        const span = spans[0];
        attr.updateRange.offset = span.start;
        attr.updateRange.count = span.count;
        attr.needsUpdate = true;
      }
    } catch (e) {
      rec.lastErr = errText(e); upload.errors += 1;
      issueFullFallback(rec, dirty, false, true, plan.uploadedSlots);
      return;
    }
    rec.flushes += 1; rec.ranges += spans.length;
    rec.dirtySlots += plan.dirtySlots;
    rec.plannedUploadedSlots += plan.uploadedSlots;
    rec.plannedSavedSlots += Math.max(0, cap - plan.uploadedSlots);
    upload.flushes += 1; upload.rangesTotal += spans.length; upload.dirtyTotal += plan.dirtySlots;
    upload.plannedUploadedSlots += plan.uploadedSlots;
    upload.plannedSavedSlots += Math.max(0, cap - plan.uploadedSlots);
    rec.issuedVersion = isFiniteNum(attr.version) ? attr.version : curVersion;
    rec.expectedVersion = rec.issuedVersion;
    recordIssue(rec, {
      mode: rec.multi ? 'ranges' : 'single-range', dirtySlots: plan.dirtySlots,
      plannedUploadedSlots: plan.uploadedSlots, plannedSavedSlots: Math.max(0, cap - plan.uploadedSlots),
      ranges: spans.length, plannedRanges: plan.ranges.length,
      pendingRanges: spans.map((r) => ({ start: r.start, count: r.count })),
      extraSlots: plan.extraSlots, slots, components, full: false, unknownWriter: false, wroteRange: true,
    });
  }

  /* ════════════════════════ 셰이더 변형 중복 제거(프리워밍) ════════════════════════ */
  /**
   * 재질 하나의 프리워밍 잡 기술자.
   * - 실제 vertex/fragment 소스(같은 길이 다른 내용도 구분) · defines · customProgramCacheKey
   * - 렌더 변형: usage(instancing/skinning/morph/tangent/instanceColor) · 라이트 구성 · 맵/주요 플래그
   * - 불확실(혼합 사용·미지원 라이브러리·한도 초과)이면 shareable:false
   */
  function materialJob(material, id, epoch, backend, usage, lightSig, traverseOk) {
    try {
      const type = String(material.type || '');
      const cacheKey = typeof material.customProgramCacheKey === 'function' ? String(material.customProgramCacheKey() || '') : '';
      if (cacheKey.length > 2048) return { id, priority: 5, shareable: false, _sig: 'N|' + backend + '|' + epoch + '|' + type + '|keytoo' };
      const defines = definesStrOf(material);
      if (defines === null) return { id, priority: 5, shareable: false, _sig: 'N|' + backend + '|' + epoch + '|' + type + '|defines-error' };
      const uStr = usageStrOf(usage);
      const ambiguous = usageAmbiguous(usage, traverseOk);
      const lStr = lightSig || 'L0:0,0,0,0,0,0,env0';
      if (material.isShaderMaterial) {
        const vs = String(material.vertexShader || '');
        const fs = String(material.fragmentShader || '');
        if (!vs || !fs || vs.length > 131072 || fs.length > 131072) {
          return { id, priority: 5, shareable: false, _sig: 'N|' + backend + '|' + epoch + '|' + type + '|srclimit|' + vs.length + '|' + fs.length };
        }
        let extStr = '';
        try { extStr = material.extensions ? JSON.stringify(material.extensions) : ''; } catch (e) { extStr = '?'; }
        const clipN = Array.isArray(material.clippingPlanes) ? material.clippingPlanes.length : 0;
        const context = 'S|' + (material.glslVersion || '') + '|' + defines + '|' + extStr + '|' + uStr + '|' + lStr + '|' + (material.lights ? 'l1' : 'l0') + '|c' + clipN;
        const programKey = type + '|' + (material.name || '') + '|' + cacheKey + '|' + uStr;
        const sig = backend + '|' + epoch + '|' + context + '|' + programKey + '|' + vs + '|' + fs;
        if (ambiguous || context.length > 2048 || programKey.length > 8192) {
          return { id, priority: 5, shareable: false, _sig: 'N|' + sig };
        }
        return { id, priority: 10, shareable: true, backend, epoch, context, programKey, vertex: vs, fragment: fs, _sig: 'S|' + sig };
      }
      const libId = shaderLibIdOf(material);
      const lib = libId && THREEref && THREEref.ShaderLib ? THREEref.ShaderLib[libId] : null;
      if (!lib || typeof lib.vertexShader !== 'string' || typeof lib.fragmentShader !== 'string') {
        return { id, priority: 5, shareable: false, _sig: 'N|' + backend + '|' + epoch + '|' + type + '|' + cacheKey + '|nolib' };
      }
      const flagsStr = materialFlagsStr(material);
      const clipN = Array.isArray(material.clippingPlanes) ? material.clippingPlanes.length : 0;
      const context = 'B|' + libId + '|' + defines + '|' + uStr + '|' + lStr + '|c' + clipN;
      const programKey = type + '|' + flagsStr + '|' + cacheKey + '|' + uStr + '|' + lStr;
      const sig = backend + '|' + epoch + '|' + context + '|' + programKey + '|' + lib.vertexShader + '|' + lib.fragmentShader;
      if (ambiguous || context.length > 2048 || programKey.length > 8192) {
        return { id, priority: 5, shareable: false, _sig: 'N|' + sig };
      }
      return { id, priority: 10, shareable: true, backend, epoch, context, programKey, vertex: lib.vertexShader, fragment: lib.fragmentShader, _sig: 'S|' + sig };
    } catch (e) { return null; }
  }

  /** 예약된 프리워밍의 실제 컴파일 완료/실패/취소를 확인한다(예약 성공 ≠ 컴파일 완료). */
  function reconcilePrewarm(checkCurrent) {
    if (!prewarm.inflight.length) return;
    const remain = [];
    for (const ent of prewarm.inflight) {
      checkCurrent();
      let st = 'unknown';
      // A failed poll says nothing about the external job's completion.
      try { if (ent.verify) st = Reflect.apply(ent.verify, ent.receipt, []); }
      catch (e) { st = 'unknown'; }
      checkCurrent();
      if (st === 'done') {
        prewarm.confirmed += 1;
        for (const { m, sig } of ent.members) {
          const variants = prewarm.plannedByMaterial.get(m);
          if (!variants || variants.pending.get(sig) !== ent.id) continue;
          variants.pending.delete(sig);
          // Bound historical signatures without evicting an outstanding reservation.
          if (variants.confirmed.size >= T.prewarmMaxCandidates) {
            variants.confirmed.delete(variants.confirmed.values().next().value);
          }
          variants.confirmed.add(sig);
        }
        continue;
      }
      if (st === 'stale' || st === 'failed' || st === 'cancelled' || st === 'missing') {
        prewarm.failed += 1;
        for (const mem of ent.members) {
          if (!mem || !mem.m || !mem.sig) continue;
          if (prewarm.failedSigs.size >= 64) prewarm.failedSigs.clear();
          prewarm.failedSigs.add(mem.sig);
          const variants = prewarm.plannedByMaterial.get(mem.m);
          if (variants && variants.pending.get(mem.sig) === ent.id) variants.pending.delete(mem.sig);
        }
        continue;
      }
      remain.push(ent); // pending / unknown(검증 훅 없음) — 중복 예약하지 않고 유지
    }
    checkCurrent();
    prewarm.inflight = remain;
  }

  // Cooperative budget: one native callback cannot be preempted; stop before the next unit.
  function createPrewarmBudget(checkCurrent) {
    const now = () => {
      checkCurrent();
      try {
        const clock = H.prewarmNow;
        checkCurrent();
        if (typeof clock === 'function') return Reflect.apply(clock, H, []);
        return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
      } catch (e) { return NaN; } finally { checkCurrent(); }
    };
    const start = now();
    let last = start;
    const stats = { visitedNodes: 0, materialRefs: 0, signatureAttempts: 0, elapsedMs: 0, truncated: false, truncatedStage: null };
    function stop(stage) {
      stats.truncated = true;
      if (!stats.truncatedStage) stats.truncatedStage = stage;
      return false;
    }
    function allow(stage) {
      const v = now();
      if (!Number.isFinite(v) || !Number.isFinite(start) || v < last) return stop('clock');
      last = v; stats.elapsedMs = v - start;
      if (stats.truncated) return false;
      if (stats.elapsedMs >= T.prewarmScanMs) return stop(stage + '-time');
      return true;
    }
    function unit(stage, key, max) {
      if (!allow(stage)) return false;
      if (stats[key] >= max) return stop(stage + '-limit');
      stats[key]++;
      return true;
    }
    return { allow, unit, stop, snapshot: () => { allow('finish'); return { ...stats, budgetMs: T.prewarmScanMs }; } };
  }

  /** 층 구축 직후 — 씬 재질을 변형 서명으로 묶어 «대표 1개»만 프리워밍 큐에 넣는다. */
  function onFloorBuilt(theme) {
    if (disposed || !flags.enabled || !flags.prewarm) return null;
    if (prewarm.busy) return Object.freeze({ ok: false, reason: 'prewarm-busy', enqueued: 0 });
    // Hooks may synchronously dispose or lose and restore the GL context.
    // Check both the loss counter and the epoch before publishing any result.
    const epoch = gpu.epoch, losses = ctx.losses;
    const stale = () => disposed || ctx.lost || ctx.losses !== losses || gpu.epoch !== epoch;
    const interrupted = () => Object.freeze({ ok: false, enqueued: 0,
      reason: disposed ? 'disposed' : ctx.lost ? 'context-lost' : 'context-changed' });
    if (stale()) return interrupted();
    const checkCurrent = () => { if (stale()) throw Error('prewarm interrupted'); };
    prewarm.busy = true;
    prewarm.runs += 1;
    try {
      reconcilePrewarm(checkCurrent);
      // Share one floor's candidate budget across pending compile groups.
      // Do not evict unknown jobs: their compiles may still be running.
      if (prewarm.inflight.length >= T.prewarmMaxCandidates) {
        prewarm.last = Object.freeze({ ok: false, reason: 'inflight-limit', truncated: true,
          inflight: prewarm.inflight.length, enqueued: 0, retryPolicy: 'no-auto-resume' });
        return prewarm.last;
      }
      const scene = call('getScene', null);
      checkCurrent();
      if (!scene || typeof scene.traverse !== 'function') { prewarm.last = Object.freeze({ ok: false, reason: 'no-scene' }); return prewarm.last; }
      const budget = createPrewarmBudget(checkCurrent);
      const abortScan = {};
      const finishScanAbort = () => {
        prewarm.last = Object.freeze({ ok: false, reason: 'scan-incomplete', theme: theme || null,
          requested: 0, planned: 0, enqueued: 0, ...budget.snapshot() });
        return prewarm.last;
      };
      const backend = (renderer && renderer.capabilities && renderer.capabilities.isWebGL2 === false) ? 'webgl1' : 'webgl2';
      const mats = []; const seenMat = new Set();
      const usageByMat = new Map();
      const lightCounts = { total: 0, dir: 0, hemi: 0, point: 0, spot: 0, ambient: 0, rect: 0 };
      let envPresent = false;
      try { envPresent = !!scene.environment; } catch (e) { /* noop */ }
      const touchUsage = (m, o) => {
        try {
          let u = usageByMat.get(m);
          if (!u) { u = { n: 0, instanced: 0, skinned: 0, morph: 0, tangent: 0, instanceColor: 0 }; usageByMat.set(m, u); }
          u.n += 1;
          if (o && o.isInstancedMesh) { u.instanced += 1; if (o.instanceColor) u.instanceColor += 1; }
          if (o && o.isSkinnedMesh) u.skinned += 1;
          const g = o && o.geometry;
          if (g) {
            if (g.morphAttributes && Object.keys(g.morphAttributes).length > 0) u.morph += 1;
            if (o.morphTargetInfluences && o.morphTargetInfluences.length > 0) u.morph += 1;
            if (g.attributes && g.attributes.tangent) u.tangent += 1;
          }
        } catch (e) { /* usage 기록 실패 → 불확실 처리로 이어짐 */ }
      };
      checkCurrent();
      const floorMat = call('getFloorMaterial', null);
      checkCurrent();
      if (floorMat && floorMat.isMaterial) { seenMat.add(floorMat); mats.push(floorMat); }
      let traverseOk = true;
      try {
        checkCurrent();
        scene.traverse((o) => {
          if (!budget.unit('scan', 'visitedNodes', T.prewarmMaxNodes)) throw abortScan;
          if (!o) return;
          if (o.isLight) {
            lightCounts.total += 1;
            if (o.isDirectionalLight) lightCounts.dir += 1;
            else if (o.isHemisphereLight) lightCounts.hemi += 1;
            else if (o.isPointLight) lightCounts.point += 1;
            else if (o.isSpotLight) lightCounts.spot += 1;
            else if (o.isAmbientLight) lightCounts.ambient += 1;
            else if (o.isRectAreaLight) lightCounts.rect += 1;
          }
          if (!o.material) return;
          const mm = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mm) {
            if (!budget.unit('material', 'materialRefs', T.prewarmMaxMaterialRefs)) throw abortScan;
            if (m && m.isMaterial) {
              if (!seenMat.has(m)) { seenMat.add(m); mats.push(m); }
              touchUsage(m, o);
            }
          }
        });
      } catch (e) {
        traverseOk = false;
        if (e !== abortScan) budget.stop('traverse-error');
      }
      checkCurrent();
      // Do not group materials using incomplete scene light/usage counts.
      if (!traverseOk || !budget.allow('scan')) return finishScanAbort();
      const lightSig = 'L' + lightCounts.total + ':' + lightCounts.dir + ',' + lightCounts.hemi + ',' + lightCounts.point + ',' + lightCounts.spot + ',' + lightCounts.ambient + ',' + lightCounts.rect + (envPresent ? ',env1' : ',env0');
      const jobs = []; const jobToMaterial = new Map(); const sigByJobId = new Map();
      let candidateLimit = false, signatureLimit = false;
      for (let i = 0; i < mats.length; i += 1) {
        if (jobs.length >= T.prewarmMaxCandidates) { candidateLimit = true; break; }
        if (i >= T.prewarmMaxSignatureAttempts) { signatureLimit = true; break; }
        if (!budget.unit('signature', 'signatureAttempts', T.prewarmMaxSignatureAttempts)) break;
        const m = mats[i];
        const u = usageByMat.get(m) || null;
        const job = materialJob(m, 'v93m' + i, epoch, backend, u, lightSig, traverseOk);
        if (!job) continue;
        const sig = job._sig || null;
        checkCurrent();
        const prev = prewarm.plannedByMaterial.get(m);
        if (sig !== null && prev) {
          if (prev.confirmed.has(sig)) { prewarm.skippedPlanned += 1; continue; }
          if (prev.pending.has(sig)) { prewarm.skippedInflight += 1; continue; }
        }
        if (m === floorMat) job.priority = 20;
        jobs.push(job); jobToMaterial.set(job.id, m); sigByJobId.set(job.id, sig);
      }
      if (!budget.allow('plan')) return finishScanAbort();
      if (!jobs.length) {
        prewarm.last = Object.freeze({
          ok: true, theme: theme || null, requested: 0, planned: 0, avoided: 0, unshared: 0,
          enqueued: 0, confirmed: prewarm.confirmed, inflight: prewarm.inflight.length, rejected: 0, failed: prewarm.failed, retried: 0,
          skippedPlanned: prewarm.skippedPlanned, skippedInflight: prewarm.skippedInflight, reps: Object.freeze([]),
          ...budget.snapshot(), candidateLimit, signatureLimit,
          coverage: 'bounded-subset', retryPolicy: 'no-auto-resume',
        });
        return prewarm.last;
      }
      const plan = planShaderPrewarm({ jobs });
      prewarm.seq += 1;
      const reps = []; let enqueued = 0; let rejected = 0; let retried = 0; let ackUnknown = 0;
      const enqueueHook = H.enqueuePrewarm;
      checkCurrent();
      const enqueueFn = typeof enqueueHook === 'function' ? enqueueHook : null;
      for (const g of plan.groups) {
        if (prewarm.inflight.length >= T.prewarmMaxCandidates) {
          budget.stop('inflight-limit');
          break;
        }
        if (!budget.allow('enqueue')) break;
        const material = jobToMaterial.get(g.representative);
        if (!material) continue;
        if (!enqueueFn) continue;
        const id = 'v93_' + prewarm.seq + '_' + g.representative;
        const members = [];
        for (const mid of g.members) {
          const m = jobToMaterial.get(mid);
          if (m) members.push({ m, sig: sigByJobId.get(mid) || null, usage: usageByMat.get(m) || null });
        }
        // Reserve before dispatch: a host can submit work and then throw.
        const entry = { id, members, verify: null, receipt: null, ackUnknown: true };
        checkCurrent();
        prewarm.inflight.push(entry);
        let res, ack;
        try {
          // The queue retains live materials. Validate every member at dispatch,
          // using the planned scene usage. A warm mesh is not a full scene draw.
          const beforeCompile = () => {
            if (stale()) return false;
            const activeBackend = renderer?.capabilities?.isWebGL2 === false ? 'webgl1' : 'webgl2';
            if (backend !== activeBackend) return false;
            for (const member of members) {
              const current = materialJob(member.m, id, epoch, backend, member.usage, lightSig, traverseOk);
              if (stale() || !current || !member.sig || current._sig !== member.sig) return false;
            }
            return true;
          };
          res = enqueueFn(id, material, { costMs: 0.5, priority: g.priority, beforeCompile });
          checkCurrent();
          const value = typeof res === 'boolean' ? res : res?.ok;
          checkCurrent();
          if (value === false) {
            // The v49 bridge cannot guarantee cancellation on scheduler failure.
            const reason = res?.reason;
            if (reason !== 'throw' && reason !== 'not-scheduled') ack = false;
          } else if (value === true) ack = true;
        } catch (e) { /* retain the reservation when acknowledgement is unknown */ }
        checkCurrent();
        if (ack === false) {
          prewarm.inflight.pop(); // nested floor builds are blocked by prewarm.busy
          rejected += 1;
          continue;
        }
        entry.ackUnknown = ack !== true;
        if (entry.ackUnknown) ackUnknown += 1;
        else { enqueued += 1; reps.push(g.representative); }
        for (const { m, sig } of members) {
          if (!sig) continue;
          // Each material can have multiple variants in flight in the same epoch.
          let variants = prewarm.plannedByMaterial.get(m);
          if (!variants) {
            variants = { pending: new Map(), confirmed: new Set() };
            prewarm.plannedByMaterial.set(m, variants);
          }
          variants.pending.set(sig, id);
          if (ack === true && prewarm.failedSigs.delete(sig)) retried += 1;
        }
        let verify;
        try { verify = res?.verify; } catch (e) { /* keep slot until reset */ }
        checkCurrent();
        if (typeof verify === 'function') {
          entry.verify = verify;
          entry.receipt = res;
        }
      }
      reconcilePrewarm(checkCurrent);
      const finalBudget = budget.snapshot();
      checkCurrent();
      prewarm.requested += plan.requested; prewarm.planned += plan.planned; prewarm.avoided += plan.avoided;
      prewarm.enqueued += enqueued; prewarm.rejected += rejected; prewarm.retried += retried;
      prewarm.last = Object.freeze({
        ok: true, theme: theme || null, requested: plan.requested, planned: plan.planned, avoided: plan.avoided,
        unshared: plan.unshared, enqueued, ackUnknown, confirmed: prewarm.confirmed, inflight: prewarm.inflight.length,
        rejected, failed: prewarm.failed, retried, skippedPlanned: prewarm.skippedPlanned, skippedInflight: prewarm.skippedInflight,
        reps: Object.freeze(reps), ...finalBudget, candidateLimit, signatureLimit,
          coverage: 'bounded-subset', retryPolicy: 'no-auto-resume',
      });
      return prewarm.last;
    } catch (e) {
      if (stale()) return interrupted();
      prewarm.errors += 1; pushErr('prewarm:' + errText(e));
      prewarm.last = Object.freeze({ ok: false, reason: 'error:' + errText(e) });
      return prewarm.last;
    } finally {
      prewarm.busy = false;
    }
  }

  /* ════════════════════════ 프레임 훅 ════════════════════════ */
  function update() {
    if (disposed) return;
    // 최상단 OFF gate — 기본(옵트인 전)·?astra_opt=0 에서는 detectContextChange/initSampler/계획/GL 호출 0.
    if (!flags.enabled) return;
    frameSeq += 1;
    try { detectContextChange(); } catch (e) { /* noop */ }
    if (!ctx.lost && !gpu.available && !gpu.disabled && (gpu.reason === 'uninit' || gpu.reason === 'devqa-owned')
      && frameSeq >= gpu.cooldownUntilFrame) {
      try { initSampler(); } catch (e) { /* noop */ }
    }
    try { pollGpuQueries(); } catch (e) { /* noop */ }
    if (frameSeq % T.pressurePollFrames === 0) { try { updatePressure(); } catch (e) { /* noop */ } }
    // cap 변화 즉시 반영 — 30프레임 주기를 기다리지 않고 브리지 effectiveCap 변화를 감지하면 재계획.
    try {
      const capNow = readCap();
      if (postfx.lastCapSeen === null || capNow !== postfx.lastCapSeen) { postfx.lastCapSeen = capNow; postfx.dirty = true; }
    } catch (e) { /* noop */ }
    const due = (frameSeq % T.postfxIntervalFrames === 0) || postfx.dirty || !postfx.plannedOnce;
    if (due) { postfx.dirty = false; planPostFxNow(); }
  }

  /** 렌더 직전 — 이번 프레임에 바뀐 인스턴스 슬롯만 부분 업로드 범위로 반영한다. */
  function beforeRender() {
    if (disposed || !flags.enabled) return;
    flushInstanceUploads();
  }

  function debug() {
    return Object.freeze({
      id: ASTRA_MOBILE_OPT_ID, version: ASTRA_MOBILE_OPT_VERSION, disposed,
      flags: Object.freeze(Object.assign({}, flags)),
      policy: 'opt-in',
      mode: flags.enabled ? 'opt-in-active' : 'off',
      applyActive: applyActiveNow(),
      frame: frameSeq,
      postfx: Object.freeze({
        runs: postfx.runs, applied: postfx.applied, skipped: postfx.skipped, fails: postfx.fails,
        appliedFrame: postfx.appliedFrame, reason: postfx.reason, lastErr: postfx.lastErr,
        appliedSignature: postfx.lastSignature || null,
        lastApplied: postfx.lastApplied ? Object.freeze(postfx.lastApplied.map((s) => Object.freeze({ id: s.id, level: s.level }))) : null,
        lastInput: postfx.lastInput, lastPlan: postfx.lastPlan,
        costBasis: 'host-estimate-unmeasured',
      }),
      gpu: Object.freeze({
        available: gpu.available, reason: gpu.reason, epoch: gpu.epoch, samples: gpu.samples, invalid: gpu.invalid, dropped: gpu.dropped,
        pending: gpu.pending.length, lastGpuMs: gpu.lastGpuMs, forecast: gpu.forecast,
        pressure: gpu.pressure, pressureBasis: gpu.pressureBasis, pressureChanges: gpu.pressureChanges,
        failCount: gpu.failCount, disabled: gpu.disabled, cooldownUntilFrame: gpu.cooldownUntilFrame,
        snapshot: gpu.predictor.snapshot(),
      }),
      upload: Object.freeze({
        pools: Object.freeze(upload.pools.map((p) => Object.freeze({
          name: p.name, capacity: p.capacity, write: p.writeName, mode: p.mode, multi: p.multi, legacy: p.legacy,
          dirtyPending: p.dirty.length, marks: p.marks, flushes: p.flushes, ranges: p.ranges,
          dirtySlots: p.dirtySlots, plannedUploadedSlots: p.plannedUploadedSlots, uploadedSlots: p.uploadedSlots,
          plannedSavedSlots: p.plannedSavedSlots, savedSlots: p.savedSlots, uploadedComponents: p.uploadedComponents,
          pendingRanges: p.pendingRanges.length, pendingAck: !!p.inflight, unknownFull: p.unknownFull, fallbackFull: p.fallbackFull, lastErr: p.lastErr,
        }))),
        flushes: upload.flushes, rangesTotal: upload.rangesTotal, dirtyTotal: upload.dirtyTotal,
        plannedUploadedSlots: upload.plannedUploadedSlots, uploadedSlots: upload.uploadedSlots,
        plannedSavedSlots: upload.plannedSavedSlots, savedSlots: upload.savedSlots, uploadedComponents: upload.uploadedComponents,
        fullFallbacks: upload.fullFallbacks, errors: upload.errors, last: upload.last, lastAck: upload.lastAck,
      }),
      prewarm: Object.freeze({
        scope: 'warm-mesh', sceneVariantsVerified: false,
        runs: prewarm.runs, requested: prewarm.requested, planned: prewarm.planned, avoided: prewarm.avoided,
        enqueued: prewarm.enqueued, rejected: prewarm.rejected, skippedPlanned: prewarm.skippedPlanned, skippedInflight: prewarm.skippedInflight,
        confirmed: prewarm.confirmed, failed: prewarm.failed, retried: prewarm.retried, inflight: prewarm.inflight.length,
        ackUnknown: prewarm.inflight.filter(entry => entry.ackUnknown).length,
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
      rec.dirty.length = 0; rec.seen.clear(); rec.pendingRanges = []; rec.inflight = null;
    }
    disposeSamplerQueries();
    try { gpu.predictor.reset(); } catch (e) { /* noop */ }
    try { postfx.cache.clear(); } catch (e) { /* noop */ }
    postfx.lastApplied = null; postfx.lastSignature = '';
    resetPrewarm();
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
