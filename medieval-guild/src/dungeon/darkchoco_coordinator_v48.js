// darkchoco_coordinator_v48.js — 《다크 솔트》 다크초코 3D 엔진 v4.8 「통합 프레임 오케스트레이터 · 프리로드/메모리 예산 매니저」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html)과 병렬 v4.8 모듈(darkchoco_render_v48.js · darkchoco_combat_feel_v48.js ·
// darkchoco_spatial_ui_v48.js) 무수정 · import 없음(THREE 비의존) · DOM 비의존 · 결정론(난수 없음, 시간은 인자/주입) ·
// 입력 객체 무수정 · 생성 옵션은 fail-closed(알 수 없는 키·범위 밖 값 → 예외).
//
//  ■ ① PBR/GLB/텍스처 비동기 프리로드 & 메모리 예산 매니저 — createAssetPreloadManager(opts)
//    · register / request / requestAll — 자산 디스크립터 { key, kind:'pbr'|'glb'|'texture', zone, bytes, priority?,
//      pinned?, required?, loader?, fallback?, unload?, label? }. zone: core(주인공) · village · field · catacomb · boss.
//    · 우선순위 큐: priority 높은 순(기본 core 100 > village 90 > field 60 > catacomb 40 > boss 20), 같은 우선순위는 등록 순(FIFO).
//      maxConcurrent 한도 안에서 tick(nowMs) 이 가장 높은 우선순위부터 시작한다 →
//      "필수 주인공/마을 먼저 → 던전/보스는 백그라운드 프리패치".
//    · 중복 요청 병합(dedup): 같은 key 를 여러 번 request/register 하면 loader 는 정확히 1회만 호출되고
//      같은 Promise 핸들(동일 객체)을 돌려준다. dedupHits 카운트. dedup 은 대기/로딩/재시도 대기/유효(loaded·fallback) 상태에만
//      적용하고, 회수(evicted) 또는 실패(failed) 뒤 재요청은 새 로드 세대(새 Promise)로 다시 로드한다.
//    · 실패 시 지수 백오프 재시도: 실패 k번째(1-based) 뒤 notBefore = now + min(retryMaxMs, retryBaseMs * retryFactor^(k-1))
//      (기본 250 → 500 → 1000ms), maxRetries 회 재시도 후에는 폴백(fallback 함수/전역) 호출.
//      폴백도 없거나 실패하면 state='failed'. 모든 종료 상태(loaded/fallback/failed)가 진행률에 반영된다.
//    · 진행률(0~100%) 콜백: 선언 bytes 가중(0 바이트 자산은 1 가중) · 단조 증가 · 마지막 항목 종료 시 정확히 100 ·
//      onProgress(percent, snapshot). 같은 값은 중복 호출하지 않는다.
//    · 메모리 예산: loader 가 돌려준 값의 bytes(없으면 선언 bytes)를 합산해 loadedBytes > byteBudget 이면
//      활성 존(activeZone) 밖 · pinned 아님 · LRU(가장 오래 안 쓴 순, touch()/setActiveZone() 이 갱신) 자산부터 unload.
//      비활성 존 백그라운드 프리패치가 예산 밖으로 밀려 스스로 회수되면 selfEvictions.
//      활성 존 자산만 남아 상한을 넘기면 예산을 지키기 위해 아무것도 쫓아내지 않고 budgetOverflows 만 기록.
//      unload 처리는 asset.unload(value, asset) → value.dispose() → opts.onUnload 순 단일 경로 · 자산당 정확히 1회.
//    · dispose() 멱등 · 대기 중 Promise 전부 종료(disposed). 비동기 로딩 중 dispose/회수된 뒤 loader 가 뒤늦게 성공하면
//      그 값도 unload 체인(asset.unload → value.dispose → onUnload)으로 정리한다(누수 0).
//
//  ■ ② 통합 프레임 오케스트레이터 — createEngineFrameLoop(opts) / loop.registerSubsystem(name, module)
//    · 서브시스템 6종과 고정 실행 우선순위(등록 순서 무관 — SUBSYSTEM_SPECS.priority):
//        10 combatFeel (rawDt)   → 히트스톱 소스. step(rawDt) 가 반환한 animDt/cameraDt 를 이번 프레임 분배에 채택
//        20 actors     (animDt)  → 애니메이션·이동 (히트스톱 동결)
//        30 particles  (particleDt) → VFX 파티클 (히트스톱 동결)
//        40 spatialUI  (hudDt)   → 데미지 텍스트·마커·HUD (실경과 — 멈추지 않음)
//        50 audio      (cameraDt) → BGM/SFX 스케줄 (실경과)
//        60 render     (cameraDt) → 카메라 쉐이크·최종 렌더 (실경과)
//      각 step(dt, ctx) — dt 는 그 서브시스템의 dt 채널 값, ctx 는 재사용 객체(rawDt/animDt/particleDt/cameraDt/hudDt/
//      animScale/frozenMs/hitstopMs/hitstopActive/frameIndex/zone/tier/tierName/device).
//    · 히트스톱: loop.requestHitstop(ms) 가 잔여와 max 병합(상한 1000ms). resolveHitstopFrame 이
//      animDt = rawDt * animScale, particleDt = animDt, cameraDt = hudDt = rawDt(항상 실경과) 로 분해한다.
//      combatFeel 서브시스템이 step 결과로 { animDt, cameraDt, particleDt?, hudDt?, animScale?, remainingMs? } 를
//      돌려주면 그 값을 "정확히" 각 채널에 분배하고 remainingMs 를 동기화한다(내장 해석 대체).
//      partial-frame(프레임 도중 히트스톱 종료)에서도 animScale = 1 - frozenMs/rawDtMs 로 비율 보존.
//    · 프로파일러: 서브시스템별 step 실행 ms 를 링 버퍼(profileWindow)에 기록 → last/avg/p95/max.
//      총 프레임 ms 도 같은 방식으로 기록 → p95 초과 판정. now 주입(opts.now)으로 결정론 테스트 가능 · 프레임당 할당 0.
//    · 자동 티어 다운스케일 훅: device(desktop 16.7ms · mobile/ios 22.0ms — detectDeviceProfile) 예산 대비
//      p95 > frameBudgetMs 가 degradeHoldFrames 연속이면 QUALITY_TIERS[tier+1] 로 한 단계 하향(maxTier 한도).
//      티어 변경 직후에는 프레임 표본 창을 비워 새 품질의 신선한 실측으로 다음 단계를 판단한다(연속 강등 캐스케이드 방지).
//      opts.onTierDown(tier, info) + 각 서브시스템 module.onTierChange(tier, info) 또는 module.setTier(tier, info) 호출.
//      TIER_SETTINGS: high/medium/low/minimal — dprScale·dprCap·particleScale·bloomScale·shadowMapSize·maxLights·lodBias.
//    · 존 전환(village ↔ field ↔ catacomb ↔ boss): loop.enterZone(zone)/setZone(zone) →
//      이전 존 서브시스템 onZoneExit → disposeZone(prev)(일회성 핸들 전부 1회 정리 · throw 격리) → 존 전환 + 히트스톱 잔여·연속 초과 카운터 초기화
//      → 새 존 onZoneEnter → preload.setActiveZone(zone) → opts.onZoneChange. 이전 존 핸들 잔여 0(누수 0).
//      registerZoneHandle(zone, fnOrDisposeObj) — 일회성 · disposeZone(zone) 반복 호출해도 dispose 는 정확히 1회.
//    · dispose() 멱등: 남은 존 핸들·서브시스템 dispose 정확히 1회 · 이후 step 은 null · 등록/전환은 예외.
//
//  · 검증: medieval-guild/qa/test_darkchoco_coordinator_v48.js (Node 단위·계약 QA)
//          medieval-guild/qa/coordinator_v48_preview.html + qa/smoke_darkchoco_coordinator_v48.py
//            (Playwright WebGL2 1920×1080 실렌더 → /workspace/downloads/darkchoco-v48-coordinator.png)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_coordinator_v48';
export const MODULE_VERSION = '48.0.0';

/* ════════════════════════════════════════════════════════════════════════════
   공용 유틸 · 검증
   ════════════════════════════════════════════════════════════════════════════ */
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isFn = (v) => typeof v === 'function';
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round3 = (v) => Math.round(v * 1000) / 1000;
const round4 = (v) => Math.round(v * 10000) / 10000;

function checkKeys(input, allowed, label) {
  if (input === undefined || input === null) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (!hasOwn(allowed, k)) throw new TypeError(label + ': 알 수 없는 옵션 — ' + k);
  }
  return input;
}
function intOpt(o, key, min, max, def, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return def;
  const v = o[key];
  if (!isInt(v) || v < min || v > max) throw new RangeError(label + '.' + key + ': ' + min + '..' + max + ' 정수여야 합니다');
  return v;
}
function numOpt(o, key, min, max, def, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return def;
  const v = o[key];
  if (!isFiniteNum(v) || v < min || v > max) throw new RangeError(label + '.' + key + ': ' + min + '..' + max + ' 숫자여야 합니다');
  return v;
}
function fnOpt(o, key, def, label) {
  if (!hasOwn(o, key) || o[key] === undefined || o[key] === null) return def;
  if (!isFn(o[key])) throw new TypeError(label + '.' + key + ': 함수여야 합니다');
  return o[key];
}

/** 선형 보간 백분위(정렬된 오름차순 배열 · n개) — core v4.6 과 동일 정의. */
export function percentileOf(sorted, n, q) {
  if (!sorted || n <= 0) return 0;
  const pos = (n - 1) * clamp(q, 0, 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = sorted[lo];
  const b = sorted[hi];
  return a + (b - a) * (pos - lo);
}

/* ════════════════════════════════════════════════════════════════════════════
   공용 상수 — 존 · 서브시스템 · 히트스톱
   ════════════════════════════════════════════════════════════════════════════ */
export const ZONE_IDS = Object.freeze(['village', 'field', 'catacomb', 'boss']);
export const ZONE_LABELS = Object.freeze({
  village: '아르덴 마을', field: '황야', catacomb: '카타콤', boss: '보스 아레나',
});

export const SUBSYSTEM_NAMES = Object.freeze(['render', 'combatFeel', 'spatialUI', 'particles', 'audio', 'actors']);
/** 실행 순서(고정) — 등록 순서와 무관하게 priority 오름차순. */
export const SUBSYSTEM_ORDER = Object.freeze(['combatFeel', 'actors', 'particles', 'spatialUI', 'audio', 'render']);
export const SUBSYSTEM_SPECS = Object.freeze({
  combatFeel: Object.freeze({ priority: 10, dtChannel: 'rawDt', label: '전투 타격감 · 히트스톱 소스' }),
  actors: Object.freeze({ priority: 20, dtChannel: 'animDt', label: '액터 · 애니메이션' }),
  particles: Object.freeze({ priority: 30, dtChannel: 'particleDt', label: '파티클 · VFX' }),
  spatialUI: Object.freeze({ priority: 40, dtChannel: 'hudDt', label: '공간 UI · 데미지 텍스트' }),
  audio: Object.freeze({ priority: 50, dtChannel: 'cameraDt', label: '오디오 · BGM' }),
  render: Object.freeze({ priority: 60, dtChannel: 'cameraDt', label: '카메라 · 렌더' }),
});

export const HITSTOP_MAX_MS = 1000;

/**
 * 잔여 히트스톱(ms)을 실경과 rawDt(초)만큼 소비하고 이번 프레임의 dt 채널을 분해한다(순수 함수).
 * · animDt = rawDt * animScale (actors)      · particleDt = rawDt * animScale (particles)
 * · cameraDt = rawDt (audio·render)          · hudDt = rawDt (spatialUI)
 * · 프레임 도중 히트스톱이 끝나면 남은 시간 비율만큼 animScale > 0(부분 동결).
 * @param {number} remainingMs 히트스톱 잔여(ms)
 * @param {number} rawDt 실경과(초)
 * @param {object} [target] 재사용 출력 버퍼(프레임당 할당 0)
 */
export function resolveHitstopFrame(remainingMs, rawDt, target) {
  const before = isFiniteNum(remainingMs) && remainingMs > 0 ? remainingMs : 0;
  const dt = isFiniteNum(rawDt) && rawDt > 0 ? rawDt : 0;
  const dtMs = dt * 1000;
  let frozenMs = 0;
  let remaining = before;
  if (before > 0 && dtMs > 0) {
    frozenMs = Math.min(before, dtMs);
    remaining = before - frozenMs;
    if (remaining < 1e-9) remaining = 0;
  }
  const animScale = dtMs > 0 ? 1 - frozenMs / dtMs : (before > 0 ? 0 : 1);
  const out = target || {};
  out.rawDt = dt;
  out.animScale = animScale;
  out.animDt = dt * animScale;
  out.particleDt = dt * animScale;
  out.cameraDt = dt;
  out.hudDt = dt;
  out.frozenMs = frozenMs;
  out.remainingMs = remaining;
  out.active = remaining > 0;
  return out;
}

/** 히트스톱 요청 병합 — 잔여와 신규 중 큰 값(연타 재시작 최소화) · 상한 HITSTOP_MAX_MS. */
export function mergeHitstopMs(currentMs, requestMs) {
  const cur = isFiniteNum(currentMs) && currentMs > 0 ? Math.min(HITSTOP_MAX_MS, currentMs) : 0;
  if (!isFiniteNum(requestMs) || requestMs <= 0) return cur;
  return Math.max(cur, Math.min(HITSTOP_MAX_MS, requestMs));
}

/* ════════════════════════════════════════════════════════════════════════════
   ① 프리로드 & 메모리 예산 매니저
   ════════════════════════════════════════════════════════════════════════════ */
export const ASSET_KINDS = Object.freeze(['pbr', 'glb', 'texture']);
export const ASSET_ZONES = Object.freeze(['core', 'village', 'field', 'catacomb', 'boss']);
export const ASSET_STATES = Object.freeze(['queued', 'loading', 'retry-wait', 'loaded', 'fallback', 'failed', 'evicted']);
export const ZONE_DEFAULT_PRIORITY = Object.freeze({ core: 100, village: 90, field: 60, catacomb: 40, boss: 20 });
export const PRELOAD_DEFAULTS = Object.freeze({
  byteBudget: 192 * 1024 * 1024, // 192 MiB
  maxConcurrent: 4,
  maxRetries: 3,
  retryBaseMs: 250,
  retryFactor: 2,
  retryMaxMs: 8000,
});

const ASSET_KEYS = Object.freeze({
  key: 1, kind: 1, zone: 1, bytes: 1, priority: 1, pinned: 1, required: 1, loader: 1, fallback: 1, unload: 1, label: 1,
});
const PRELOAD_OPTION_KEYS = Object.freeze({
  byteBudget: 1, maxConcurrent: 1, maxRetries: 1, retryBaseMs: 1, retryFactor: 1, retryMaxMs: 1,
  loader: 1, fallback: 1, onProgress: 1, onEvict: 1, onUnload: 1, onError: 1,
});

/** 지수 백오프 지연(ms) — failureCount(1-based)번째 실패 뒤 대기 = min(max, base * factor^(k-1)). */
export function computeRetryBackoffMs(failureCount, options) {
  const o = isPlainObject(options) ? options : {};
  const base = isFiniteNum(o.retryBaseMs) && o.retryBaseMs > 0 ? o.retryBaseMs : PRELOAD_DEFAULTS.retryBaseMs;
  const factor = isFiniteNum(o.retryFactor) && o.retryFactor >= 1 ? o.retryFactor : PRELOAD_DEFAULTS.retryFactor;
  const max = isFiniteNum(o.retryMaxMs) && o.retryMaxMs > 0 ? o.retryMaxMs : PRELOAD_DEFAULTS.retryMaxMs;
  const n = Math.max(1, Math.floor(isFiniteNum(failureCount) ? failureCount : 1));
  return Math.round(Math.min(max, base * Math.pow(factor, n - 1)));
}

function normalizeAssetDesc(desc, label) {
  if (!isPlainObject(desc)) throw new TypeError(label + ': 자산 디스크립터는 객체여야 합니다');
  checkKeys(desc, ASSET_KEYS, label);
  if (typeof desc.key !== 'string' || desc.key.length < 1 || desc.key.length > 160) {
    throw new TypeError(label + ': key 는 1..160자 문자열이어야 합니다');
  }
  if (!ASSET_KINDS.includes(desc.kind)) throw new TypeError(label + ': 알 수 없는 kind — ' + String(desc.kind));
  if (!ASSET_ZONES.includes(desc.zone)) throw new TypeError(label + ': 알 수 없는 zone — ' + String(desc.zone));
  let bytes = 0;
  if (desc.bytes !== undefined) {
    if (!isInt(desc.bytes) || desc.bytes < 0 || desc.bytes > 1e12) throw new RangeError(label + ': bytes 는 0..1e12 정수여야 합니다');
    bytes = desc.bytes;
  }
  let priority = ZONE_DEFAULT_PRIORITY[desc.zone];
  if (desc.priority !== undefined) {
    if (!isFiniteNum(desc.priority) || desc.priority < -1e6 || desc.priority > 1e6) throw new RangeError(label + ': priority 는 -1e6..1e6 숫자여야 합니다');
    priority = desc.priority;
  }
  for (const fnKey of ['loader', 'fallback', 'unload']) {
    if (desc[fnKey] !== undefined && desc[fnKey] !== null && !isFn(desc[fnKey])) throw new TypeError(label + '.' + fnKey + ': 함수여야 합니다');
  }
  if (desc.label !== undefined && typeof desc.label !== 'string') throw new TypeError(label + '.label: 문자열이어야 합니다');
  const pinned = desc.pinned === undefined ? desc.zone === 'core' : !!desc.pinned;
  const required = desc.required === undefined ? (desc.zone === 'core' || desc.zone === 'village') : !!desc.required;
  return {
    key: desc.key, kind: desc.kind, zone: desc.zone, bytes,
    priority, pinned, required,
    loader: desc.loader || null, fallback: desc.fallback || null, unload: desc.unload || null,
    label: desc.label === undefined ? desc.key : desc.label,
  };
}

/**
 * PBR/GLB/텍스처 비동기 프리로드 & 메모리 예산 매니저.
 * @param {object} [options] byteBudget · maxConcurrent · maxRetries · retryBaseMs · retryFactor · retryMaxMs ·
 *                           loader · fallback · onProgress · onEvict · onUnload · onError
 */
export function createAssetPreloadManager(options) {
  const L = 'PreloadManager';
  const o = checkKeys(options, PRELOAD_OPTION_KEYS, L);
  const byteBudget = intOpt(o, 'byteBudget', 1, 64 * 1024 * 1024 * 1024, PRELOAD_DEFAULTS.byteBudget, L);
  const maxConcurrent = intOpt(o, 'maxConcurrent', 1, 64, PRELOAD_DEFAULTS.maxConcurrent, L);
  const maxRetries = intOpt(o, 'maxRetries', 0, 10, PRELOAD_DEFAULTS.maxRetries, L);
  const retryBaseMs = numOpt(o, 'retryBaseMs', 1, 60000, PRELOAD_DEFAULTS.retryBaseMs, L);
  const retryFactor = numOpt(o, 'retryFactor', 1, 4, PRELOAD_DEFAULTS.retryFactor, L);
  const retryMaxMs = numOpt(o, 'retryMaxMs', 1, 600000, PRELOAD_DEFAULTS.retryMaxMs, L);
  if (retryMaxMs < retryBaseMs) throw new RangeError(L + ': retryMaxMs 는 retryBaseMs 이상이어야 합니다');
  const defaultLoader = fnOpt(o, 'loader', null, L);
  const defaultFallback = fnOpt(o, 'fallback', null, L);
  const onProgress = fnOpt(o, 'onProgress', null, L);
  const onEvict = fnOpt(o, 'onEvict', null, L);
  const onUnload = fnOpt(o, 'onUnload', null, L);
  const onError = fnOpt(o, 'onError', null, L);

  const config = Object.freeze({ byteBudget, maxConcurrent, maxRetries, retryBaseMs, retryFactor, retryMaxMs });
  // dedup 허용 상태 — 대기/로딩/재시도 대기/'유효(적재·폴백)'. 회수(evicted)·실패(failed)는 새 로드 세대를 시작한다.
  const DEDUP_STATES = Object.freeze({ queued: 1, loading: 1, 'retry-wait': 1, loaded: 1, fallback: 1 });

  const entries = new Map();
  let seqCounter = 0;
  let useSeq = 0;
  let totalWeight = 0;
  let settledWeight = 0;
  let loadedBytes = 0;
  let inflight = 0;
  let activeZone = 'village';
  let lastTickNow = 0;
  let lastProgress = -1;
  let disposed = false;
  const stats = {
    dedupHits: 0, loaderCalls: 0, retryScheduled: 0, retryAttempts: 0, fallbacks: 0, failures: 0,
    evictions: 0, selfEvictions: 0, zoneUnloads: 0, evictedBytes: 0, budgetOverflows: 0,
    unloadErrors: 0, errorCallbacks: 0, progressEmits: 0, loadedCount: 0,
  };

  function assertAlive(where) {
    if (disposed) throw new Error('PreloadManager: dispose 된 매니저입니다 — ' + where);
  }

  function publicAsset(e) {
    return { key: e.key, kind: e.kind, zone: e.zone, bytes: e.bytes, priority: e.priority, label: e.label };
  }

  function computeProgress() {
    if (totalWeight <= 0) return 0;
    return Math.min(100, Math.floor((settledWeight / totalWeight) * 100));
  }

  function snapshot() {
    let queued = 0;
    let loading = 0;
    let retryWait = 0;
    let loaded = 0;
    let fallback = 0;
    let failed = 0;
    let evicted = 0;
    for (const e of entries.values()) {
      switch (e.state) {
        case 'queued': queued += 1; break;
        case 'loading': loading += 1; break;
        case 'retry-wait': retryWait += 1; break;
        case 'loaded': loaded += 1; break;
        case 'fallback': fallback += 1; break;
        case 'failed': failed += 1; break;
        case 'evicted': evicted += 1; break;
        default: break;
      }
    }
    return {
      progress: computeProgress(), total: entries.size,
      queued, loading, retryWait, loaded, fallback, failed, evicted,
      inflight, loadedBytes, byteBudget, activeZone, totalWeight, settledWeight,
      dedupHits: stats.dedupHits, loaderCalls: stats.loaderCalls, retryScheduled: stats.retryScheduled,
      retryAttempts: stats.retryAttempts, fallbacks: stats.fallbacks, failures: stats.failures,
      evictions: stats.evictions, selfEvictions: stats.selfEvictions, zoneUnloads: stats.zoneUnloads,
      evictedBytes: stats.evictedBytes, budgetOverflows: stats.budgetOverflows,
      unloadErrors: stats.unloadErrors, progressEmits: stats.progressEmits, loadedCount: stats.loadedCount,
    };
  }

  function emitProgress() {
    const p = computeProgress();
    if (p === lastProgress) return p;
    lastProgress = p;
    stats.progressEmits += 1;
    if (onProgress) {
      try { onProgress(p, snapshot()); } catch (err) { stats.errorCallbacks += 1; }
    }
    return p;
  }

  function notifyError(err, entry, willRetry) {
    if (!onError) return;
    try {
      onError(err, { key: entry.key, zone: entry.zone, attempt: entry.attempts, willRetry: !!willRetry, state: entry.state });
    } catch (e2) { stats.errorCallbacks += 1; }
  }

  function settle(entry) {
    if (entry.settled) return;
    entry.settled = true;
    settledWeight += entry.weight;
  }

  function runUnloadChain(entry, value) {
    try {
      if (isFn(entry.unload)) entry.unload(value, publicAsset(entry));
      else if (value && isFn(value.dispose)) value.dispose();
      else if (onUnload) onUnload(value, publicAsset(entry));
    } catch (err) {
      stats.unloadErrors += 1;
      notifyError(err, entry, false);
    }
  }

  function disposeValue(entry) {
    if (entry.unloaded) return;
    entry.unloaded = true;
    runUnloadChain(entry, entry.value);
  }

  // 회수/중단 뒤 뒤늦게 도착한 자산 정리 — 같은 unload 체인으로 1회(누수 0).
  function disposeLateValue(entry, value) {
    if (value === undefined || value === null) return;
    if (isFn(entry.unload) || (value && isFn(value.dispose)) || onUnload) runUnloadChain(entry, value);
  }

  function evictEntry(entry, reason) {
    if (entry.state !== 'loaded' && entry.state !== 'fallback') return false;
    const b = entry.bytes;
    disposeValue(entry);
    entry.state = 'evicted';
    entry.evictReason = reason;
    entry.value = undefined; // 참조 해제 → GC 허용(누수 0)
    // 이미 결과를 실어 보낸 Promise 는 회수된 객체를 계속 붙잡는다 → 매니저 참조를 끊는다.
    // (onResolve 자가 회수처럼 아직 resolve 전이면 onResolve 가 null 결과로 마무리한 뒤 해제된다.)
    if (entry._resolve === null) entry.promise = null;
    loadedBytes = Math.max(0, loadedBytes - b);
    stats.evictedBytes += b;
    if (reason === 'lru') stats.evictions += 1;
    else if (reason === 'self') stats.selfEvictions += 1;
    else if (reason === 'zone') stats.zoneUnloads += 1;
    if (onEvict) {
      try { onEvict({ key: entry.key, zone: entry.zone, bytes: b, reason }); } catch (err) { stats.errorCallbacks += 1; }
    }
    return true;
  }

  function enforceBudget(justLoaded) {
    while (loadedBytes > byteBudget) {
      let victim = null;
      for (const e of entries.values()) {
        if (e === justLoaded) continue;
        if (e.state !== 'loaded' && e.state !== 'fallback') continue;
        if (e.zone === activeZone) continue; // 미사용 구역만 회수
        if (e.pinned) continue;              // core(주인공) 등 고정 자산 보호
        if (!victim || e.lastUsedSeq < victim.lastUsedSeq || (e.lastUsedSeq === victim.lastUsedSeq && e.seq < victim.seq)) victim = e;
      }
      if (!victim) {
        // 회수할 미사용 구역 자산이 없다.
        // 비활성 존 백그라운드 프리패치가 상한을 밀어내면 스스로 내려 상한을 지킨다.
        if (justLoaded && justLoaded.zone !== activeZone && !justLoaded.pinned && !justLoaded.required) {
          evictEntry(justLoaded, 'self');
        } else {
          stats.budgetOverflows += 1; // 활성 존 자산만으로 상한 초과 — 쓰고 있는 건 쫓아낼 수 없다
        }
        return;
      }
      evictEntry(victim, 'lru');
    }
  }

  function onResolve(entry, value) {
    inflight = Math.max(0, inflight - 1);
    if (disposed || entry.state !== 'loading') {
      // 중단(dispose)/회수 뒤 뒤늦은 성공 — 호출자 Promise 는 이미 종료됐고,
      // 중단 불가한 loader 가 만든 자산은 정리 경로로 보내 누수 0.
      disposeLateValue(entry, value);
      return;
    }
    entry.value = value;
    entry.loadedAtMs = lastTickNow;
    entry.lastUsedSeq = ++useSeq;
    const actual = value && typeof value === 'object' && isFiniteNum(value.bytes) && value.bytes >= 0 ? value.bytes : entry.bytes;
    entry.bytes = Math.min(actual, 1e12);
    entry.state = 'loaded';
    entry.degraded = false;
    entry.unloaded = false;
    stats.loadedCount += 1;
    loadedBytes += entry.bytes;
    settle(entry);
    enforceBudget(entry);
    emitProgress();
    const resolveFn = entry._resolve;
    entry._resolve = null;
    if (resolveFn) {
      resolveFn({
        key: entry.key, status: entry.state,
        value: entry.value === undefined ? null : entry.value,
        degraded: entry.state !== 'loaded',
      });
    }
  }

  function onReject(entry, err) {
    inflight = Math.max(0, inflight - 1);
    if (disposed || entry.state !== 'loading') return;
    entry.error = err || new Error('load failed');
    if (entry.attempts <= maxRetries) {
      const backoff = computeRetryBackoffMs(entry.attempts, { retryBaseMs, retryFactor, retryMaxMs });
      entry.state = 'retry-wait';
      entry.backoffMs = backoff;
      entry.nextAttemptAt = lastTickNow + backoff;
      stats.retryScheduled += 1;
      notifyError(entry.error, entry, true);
      return;
    }
    // 재시도 소진 → 폴백
    const fb = entry.fallback || defaultFallback;
    if (isFn(fb)) {
      try {
        const fv = fb(publicAsset(entry), { error: entry.error, attempts: entry.attempts });
        if (fv !== undefined) {
          entry.value = fv;
          entry.state = 'fallback';
          entry.degraded = true;
          entry.loadedAtMs = lastTickNow;
          entry.lastUsedSeq = ++useSeq;
          entry.unloaded = false;
          entry.bytes = (fv && typeof fv === 'object' && isFiniteNum(fv.bytes) && fv.bytes >= 0) ? fv.bytes : 0;
          stats.fallbacks += 1;
          loadedBytes += entry.bytes;
          settle(entry);
          enforceBudget(entry);
          emitProgress();
          notifyError(entry.error, entry, false);
          const resolveFb = entry._resolve;
          entry._resolve = null;
          if (resolveFb) resolveFb({ key: entry.key, status: entry.state, value: entry.value === undefined ? null : entry.value, degraded: true });
          return;
        }
      } catch (fbErr) {
        entry.error = fbErr;
      }
    }
    entry.state = 'failed';
    entry.degraded = true;
    stats.failures += 1;
    settle(entry);
    emitProgress();
    notifyError(entry.error, entry, false);
    const resolveFail = entry._resolve;
    entry._resolve = null;
    if (resolveFail) {
      resolveFail({
        key: entry.key, status: 'failed', value: null, degraded: true,
        error: String((entry.error && entry.error.message) || entry.error),
      });
    }
  }

  function startLoad(entry) {
    entry.state = 'loading';
    entry.attempts += 1;
    if (entry.attempts > 1) stats.retryAttempts += 1;
    inflight += 1;
    const loader = entry.loader || defaultLoader;
    if (!isFn(loader)) {
      Promise.resolve().then(() => onReject(entry, new Error('loader 없음 — ' + entry.key)));
      return;
    }
    stats.loaderCalls += 1;
    const gen = entry.generation; // 로드 세대 — 회수 뒤 재요청으로 세대가 바뀌면 이 세대의 늦은 결과는 정리 경로로
    let result;
    try {
      result = loader(publicAsset(entry), { attempt: entry.attempts, key: entry.key, kind: entry.kind, zone: entry.zone });
    } catch (err) {
      result = Promise.reject(err);
    }
    Promise.resolve(result).then(
      (value) => {
        if (entry.generation !== gen) disposeLateValue(entry, value);
        else onResolve(entry, value);
      },
      (err) => { if (entry.generation === gen) onReject(entry, err); },
    );
  }

  function makeHandle(entry) {
    const promise = entry.promise;
    const generation = entry.generation;
    return {
      key: entry.key,
      get promise() { return promise; },
      get generation() { return generation; },
      get state() { return entry.generation === generation ? entry.state : 'evicted'; },
      get value() { return entry.generation === generation ? entry.value : undefined; },
    };
  }

  // 회수(evicted)/실패(failed) 자산을 새 로드 세대로 재등록 — 새 Promise · 이전 세대의 늦은 콜백은 무시·정리.
  function reopenEntry(entry, a) {
    if (entry.settled) { settledWeight -= entry.weight; entry.settled = false; }
    totalWeight -= entry.weight;
    entry.kind = a.kind; entry.zone = a.zone; entry.label = a.label;
    entry.bytes = a.bytes; entry.weight = a.bytes > 0 ? a.bytes : 1;
    entry.priority = a.priority; entry.pinned = a.pinned; entry.required = a.required;
    entry.loader = a.loader; entry.fallback = a.fallback; entry.unload = a.unload;
    entry.seq = ++seqCounter;
    entry.generation += 1;
    entry.state = 'queued'; entry.attempts = 0; entry.nextAttemptAt = 0; entry.backoffMs = 0;
    entry.value = undefined; entry.error = null; entry.degraded = false;
    entry.lastUsedSeq = 0; entry.loadedAtMs = 0;
    entry.unloaded = false; entry.evictReason = null;
    totalWeight += entry.weight;
    entry.promise = new Promise((res) => { entry._resolve = res; });
  }

  function register(desc) {
    assertAlive('register');
    const a = normalizeAssetDesc(desc, L + '.register');
    const existing = entries.get(a.key);
    if (existing) {
      if (DEDUP_STATES[existing.state]) {
        stats.dedupHits += 1;
        return existing;
      }
      // 회수/실패 뒤 재등록 — 새 Promise·새 로드 세대
      reopenEntry(existing, a);
      emitProgress();
      return existing;
    }
    const entry = {
      key: a.key, kind: a.kind, zone: a.zone, label: a.label,
      bytes: a.bytes, weight: a.bytes > 0 ? a.bytes : 1,
      priority: a.priority, pinned: a.pinned, required: a.required,
      loader: a.loader, fallback: a.fallback, unload: a.unload,
      seq: ++seqCounter, generation: 1, state: 'queued', attempts: 0, nextAttemptAt: 0, backoffMs: 0,
      value: undefined, error: null, degraded: false, lastUsedSeq: 0, loadedAtMs: 0,
      unloaded: false, evictReason: null, settled: false, promise: null, _resolve: null,
    };
    entry.promise = new Promise((res) => { entry._resolve = res; });
    totalWeight += entry.weight;
    entries.set(a.key, entry);
    emitProgress();
    return entry;
  }

  /** 등록 + 요청 핸들 반환(중복 key → 기존 핸들과 "같은 Promise" 반환 · dedup). 회수/실패 뒤에는 새 로드 세대. */
  function request(desc) {
    assertAlive('request');
    const key = isPlainObject(desc) ? desc.key : null;
    if (typeof key === 'string' && entries.has(key)) {
      const existing = entries.get(key);
      if (DEDUP_STATES[existing.state]) {
        stats.dedupHits += 1;
        return makeHandle(existing);
      }
      // 회수/실패 뒤 재요청 — 새 Promise·새 로드 세대(신규 로드 필요)
      const a = normalizeAssetDesc(desc, L + '.request');
      reopenEntry(existing, a);
      emitProgress();
      return makeHandle(existing);
    }
    return makeHandle(register(desc));
  }

  function requestAll(list) {
    assertAlive('requestAll');
    if (!Array.isArray(list)) throw new TypeError(L + '.requestAll: 배열이어야 합니다');
    const handles = list.map((d) => request(d));
    return Promise.all(handles.map((h) => h.promise));
  }

  /** 우선순위 큐에서 maxConcurrent 한도 안에서 시작 가능한 항목을 시작한다(시간 주입 · 결정론). */
  function tick(nowMs) {
    if (disposed) return snapshot();
    if (isFiniteNum(nowMs)) lastTickNow = nowMs;
    while (inflight < maxConcurrent) {
      let next = null;
      for (const e of entries.values()) {
        if (e.state !== 'queued' && e.state !== 'retry-wait') continue;
        if (e.state === 'retry-wait' && lastTickNow < e.nextAttemptAt) continue;
        if (!next || e.priority > next.priority || (e.priority === next.priority && e.seq < next.seq)) next = e;
      }
      if (!next) break;
      startLoad(next);
    }
    return snapshot();
  }

  /** LRU 갱신 — 사용 중인 자산을 최근 사용으로 표시. */
  function touch(key) {
    const e = entries.get(key);
    if (!e) return false;
    if (e.state !== 'loaded' && e.state !== 'fallback') return false;
    e.lastUsedSeq = ++useSeq;
    return true;
  }

  /** 활성 존 변경 — 새 활성 존의 적재 자산을 최근 사용으로 갱신(그 존은 LRU 회수 대상에서 제외됨). */
  function setActiveZone(zone) {
    if (!ASSET_ZONES.includes(zone)) throw new TypeError(L + '.setActiveZone: 알 수 없는 zone — ' + String(zone));
    activeZone = zone;
    let touched = 0;
    for (const e of entries.values()) {
      if (e.zone === zone && (e.state === 'loaded' || e.state === 'fallback')) {
        e.lastUsedSeq = ++useSeq;
        touched += 1;
      }
    }
    return touched;
  }

  /** 특정 존의 적재 자산을 명시적으로 언로드(핸들 dispose 체인 1회). */
  function unloadZone(zone) {
    if (disposed) return 0;
    if (!ASSET_ZONES.includes(zone)) throw new TypeError(L + '.unloadZone: 알 수 없는 zone — ' + String(zone));
    let n = 0;
    for (const e of entries.values()) {
      if (e.zone !== zone) continue;
      if (e.state !== 'loaded' && e.state !== 'fallback') continue;
      if (evictEntry(e, 'zone')) n += 1;
    }
    return n;
  }

  function getEntry(key) { return entries.get(key) || null; }

  function entriesSnapshot() {
    const out = [];
    for (const e of entries.values()) {
      out.push({
        key: e.key, label: e.label, kind: e.kind, zone: e.zone, bytes: e.bytes, weight: e.weight,
        priority: e.priority, pinned: e.pinned, required: e.required, state: e.state,
        attempts: e.attempts, backoffMs: e.backoffMs, nextAttemptAt: e.nextAttemptAt,
        degraded: e.degraded, evictReason: e.evictReason, lastUsedSeq: e.lastUsedSeq, seq: e.seq,
      });
    }
    return out;
  }

  /** dispose — 멱등 · 적재 자산 전부 1회 정리 · 대기 중 Promise 종료. */
  function dispose() {
    if (disposed) return { disposed: true, alreadyDisposed: true, unloaded: 0 };
    disposed = true;
    let unloaded = 0;
    for (const e of entries.values()) {
      if (e.state === 'loaded' || e.state === 'fallback') {
        if (evictEntry(e, 'dispose')) unloaded += 1;
      }
      if (!e.settled) {
        e.settled = true;
        if (e.state === 'queued' || e.state === 'loading' || e.state === 'retry-wait') e.state = 'evicted';
        const resolveFn = e._resolve;
        e._resolve = null;
        e.promise = null;
        if (resolveFn) resolveFn({ key: e.key, status: 'disposed', value: null, degraded: true });
      }
    }
    return { disposed: true, alreadyDisposed: false, unloaded };
  }

  const api = {
    kind: 'asset_preload_manager',
    config,
    register, request, requestAll, tick, touch, setActiveZone, unloadZone,
    getEntry, entriesSnapshot, snapshot, stats: snapshot, dispose,
    get progress() { return computeProgress(); },
    get activeZone() { return activeZone; },
    get loadedBytes() { return loadedBytes; },
    get disposed() { return disposed; },
  };
  return api;
}

/* ════════════════════════════════════════════════════════════════════════════
   ② 통합 프레임 오케스트레이터
   ════════════════════════════════════════════════════════════════════════════ */
export const QUALITY_TIERS = Object.freeze(['high', 'medium', 'low', 'minimal']);
export const TIER_SETTINGS = Object.freeze({
  high: Object.freeze({
    tier: 0, dprScale: 1.0, dprCap: 2.0, particleScale: 1.0, bloomScale: 1.0,
    shadowMapSize: 2048, maxLights: 8, lodBias: 1.0,
  }),
  medium: Object.freeze({
    tier: 1, dprScale: 0.85, dprCap: 1.5, particleScale: 0.6, bloomScale: 0.6,
    shadowMapSize: 1024, maxLights: 6, lodBias: 0.8,
  }),
  low: Object.freeze({
    tier: 2, dprScale: 0.7, dprCap: 1.25, particleScale: 0.35, bloomScale: 0.0,
    shadowMapSize: 512, maxLights: 4, lodBias: 0.65,
  }),
  minimal: Object.freeze({
    tier: 3, dprScale: 0.55, dprCap: 1.0, particleScale: 0.15, bloomScale: 0.0,
    shadowMapSize: 0, maxLights: 2, lodBias: 0.5,
  }),
});

export const DEVICE_BUDGETS = Object.freeze({
  desktop: Object.freeze({ device: 'desktop', p95BudgetMs: 16.7, profileWindow: 120, minSamples: 30, degradeHoldFrames: 30 }),
  mobile: Object.freeze({ device: 'mobile', p95BudgetMs: 22.0, profileWindow: 90, minSamples: 24, degradeHoldFrames: 20 }),
  ios: Object.freeze({ device: 'ios', p95BudgetMs: 22.0, profileWindow: 90, minSamples: 24, degradeHoldFrames: 20 }),
});

/** UA/뷰포트로 디바이스 프로파일과 p95 프레임 예산을 판별한다(iPhone/iPad/iPod → ios, Android/모바일/짧은 변<520 → mobile). */
export function detectDeviceProfile(input) {
  const o = isPlainObject(input) ? input : {};
  const ua = typeof o.userAgent === 'string' ? o.userAgent : '';
  const platform = typeof o.platform === 'string' ? o.platform : '';
  const w = isFiniteNum(o.viewportWidth) ? o.viewportWidth : 0;
  const h = isFiniteNum(o.viewportHeight) ? o.viewportHeight : 0;
  const touch = isFiniteNum(o.maxTouchPoints) ? o.maxTouchPoints : 0;
  let device = 'desktop';
  if (/iPhone|iPad|iPod/i.test(ua) || (platform === 'MacIntel' && touch > 1)) device = 'ios';
  else if (/Android|Mobi|Mobile/i.test(ua)) device = 'mobile';
  else if (w > 0 && h > 0 && Math.min(w, h) < 520) device = 'mobile';
  const b = DEVICE_BUDGETS[device];
  return {
    device: b.device, p95BudgetMs: b.p95BudgetMs, profileWindow: b.profileWindow,
    minSamples: b.minSamples, degradeHoldFrames: b.degradeHoldFrames,
  };
}

const LOOP_OPTION_KEYS = Object.freeze({
  device: 1, userAgent: 1, viewportWidth: 1, viewportHeight: 1, maxTouchPoints: 1, platform: 1,
  frameBudgetMs: 1, profileWindow: 1, minSamples: 1, degradeHoldFrames: 1, maxTier: 1, initialTier: 1,
  maxRawDt: 1, initialZone: 1, preload: 1, now: 1, onTierDown: 1, onZoneChange: 1, onSubsystemError: 1, autoTierDown: 1,
});

/**
 * 다크엔진 v4.8 통합 프레임 오케스트레이터.
 * @param {object} [options] device · frameBudgetMs · profileWindow · minSamples · degradeHoldFrames · maxTier · initialTier ·
 *                           maxRawDt · initialZone · preload · now · onTierDown · onZoneChange · onSubsystemError · autoTierDown
 */
export function createEngineFrameLoop(options) {
  const L = 'EngineFrameLoop';
  const o = checkKeys(options, LOOP_OPTION_KEYS, L);

  const deviceInput = o.device === undefined ? 'auto' : o.device;
  if (deviceInput !== 'auto' && !hasOwn(DEVICE_BUDGETS, deviceInput)) {
    throw new TypeError(L + '.device: desktop | mobile | ios | auto 중 하나여야 합니다');
  }
  const detected = deviceInput === 'auto'
    ? detectDeviceProfile({
      userAgent: o.userAgent, viewportWidth: o.viewportWidth, viewportHeight: o.viewportHeight,
      maxTouchPoints: o.maxTouchPoints, platform: o.platform,
    })
    : DEVICE_BUDGETS[deviceInput];
  const device = detected.device;
  const frameBudgetMs = numOpt(o, 'frameBudgetMs', 0.5, 1000, detected.p95BudgetMs, L);
  const profileWindow = intOpt(o, 'profileWindow', 8, 600, detected.profileWindow, L);
  const minSamples = intOpt(o, 'minSamples', 1, profileWindow, detected.minSamples, L);
  const degradeHoldFrames = intOpt(o, 'degradeHoldFrames', 1, 100000, detected.degradeHoldFrames, L);
  const maxTier = intOpt(o, 'maxTier', 0, QUALITY_TIERS.length - 1, QUALITY_TIERS.length - 1, L);
  const initialTier = intOpt(o, 'initialTier', 0, maxTier, 0, L);
  const maxRawDt = numOpt(o, 'maxRawDt', 0.001, 1, 0.1, L);
  const autoTierDown = o.autoTierDown === undefined ? true : !!o.autoTierDown;

  const initialZone = o.initialZone === undefined ? 'village' : o.initialZone;
  if (!ZONE_IDS.includes(initialZone)) throw new TypeError(L + '.initialZone: 알 수 없는 zone — ' + String(initialZone));
  const preload = o.preload === undefined || o.preload === null ? null : o.preload;
  if (preload !== null && !isFn(preload.setActiveZone)) {
    throw new TypeError(L + '.preload: setActiveZone(zone) 을 가진 프리로드 매니저여야 합니다');
  }
  const defaultNow = (typeof performance !== 'undefined' && performance && isFn(performance.now))
    ? () => performance.now()
    : () => Date.now();
  const nowFn = fnOpt(o, 'now', defaultNow, L);
  const onTierDown = fnOpt(o, 'onTierDown', null, L);
  const onZoneChange = fnOpt(o, 'onZoneChange', null, L);
  const onSubsystemError = fnOpt(o, 'onSubsystemError', null, L);

  const config = Object.freeze({
    device, frameBudgetMs, profileWindow, minSamples, degradeHoldFrames, maxTier, initialTier,
    maxRawDt, initialZone, autoTierDown, order: SUBSYSTEM_ORDER,
  });

  /* ── 상태 ── */
  const subsystems = new Map();
  let tier = initialTier;
  let overStreak = 0;
  let tierDowns = 0;
  const tierLog = [];

  let remainingMs = 0;
  let hitstopRequests = 0;
  let zone = initialZone;
  const zoneHandles = { village: [], field: [], catacomb: [], boss: [] };
  let zoneTransitions = 0;
  let handleSeq = 0;
  let handlesRegistered = 0;
  let handlesDisposed = 0;
  let disposeErrors = 0;
  let zoneDisposeCalls = 0;
  let zoneHitstopClears = 0;

  let frameIndex = 0;
  let subErrors = 0;
  let hookErrors = 0;
  let clampedDts = 0;
  let disposed = false;
  let hasLastNow = false;
  let lastNowMs = 0;

  /* ── 재사용 버퍼(프레임당 할당 0) ── */
  const hsOut = {
    rawDt: 0, animScale: 1, animDt: 0, particleDt: 0, cameraDt: 0, hudDt: 0,
    frozenMs: 0, remainingMs: 0, active: false,
  };
  const ctx = {
    rawDt: 0, animDt: 0, particleDt: 0, cameraDt: 0, hudDt: 0, animScale: 1, frozenMs: 0,
    hitstopMs: 0, hitstopActive: false, frameIndex: 0, zone, tier, tierName: QUALITY_TIERS[tier], device,
  };
  const frameOut = {
    rawDt: 0, animDt: 0, particleDt: 0, cameraDt: 0, hudDt: 0, animScale: 1, frozenMs: 0,
    hitstopMs: 0, hitstopActive: false, combatFeelSource: false,
    totalMs: 0, p95Ms: 0, tier: 0, tierName: 'high', zone, frameIndex: 0,
  };
  const frameRing = {
    ring: new Float64Array(profileWindow), scratch: new Float64Array(profileWindow),
    head: 0, count: 0, lastMs: 0, maxMs: 0, totalMs: 0, calls: 0,
  };

  function ringPush(r, ms) {
    r.ring[r.head] = ms;
    r.head = (r.head + 1) % profileWindow;
    if (r.count < profileWindow) r.count += 1;
    r.lastMs = ms;
    if (ms > r.maxMs) r.maxMs = ms;
    r.totalMs += ms;
    r.calls += 1;
  }

  function ringPercentile(r, q) {
    const n = r.count;
    if (n <= 0) return 0;
    for (let i = 0; i < n; i += 1) r.scratch[i] = r.ring[i];
    r.scratch.subarray(0, n).sort();
    const p = percentileOf(r.scratch, n, q);
    return isFiniteNum(p) ? p : 0;
  }

  function ringAverage(r) {
    const n = r.count;
    if (n <= 0) return 0;
    let s = 0;
    for (let i = 0; i < n; i += 1) s += r.ring[i];
    return s / n;
  }

  function makeTierInfo(cause, prev, next, p95Ms) {
    return {
      cause, previousTier: prev, newTier: next,
      previousName: QUALITY_TIERS[prev], tierName: QUALITY_TIERS[next],
      tierSettings: TIER_SETTINGS[QUALITY_TIERS[next]],
      p95Ms: round4(isFiniteNum(p95Ms) ? p95Ms : 0), budgetMs: frameBudgetMs,
      frameIndex, zone, device,
    };
  }

  function notifyTierSync(sub) {
    const info = makeTierInfo('initial_sync', tier, tier, 0);
    try {
      if (isFn(sub.module.onTierChange)) sub.module.onTierChange(tier, info);
      else if (isFn(sub.module.setTier)) sub.module.setTier(tier, info);
    } catch (err) {
      sub.errors += 1;
      hookErrors += 1;
    }
  }

  function applyTier(next, cause, p95Ms) {
    const prev = tier;
    const t = clamp(Math.floor(next), 0, maxTier);
    if (t === prev) return false;
    tier = t;
    ctx.tier = tier;
    ctx.tierName = QUALITY_TIERS[tier];
    // 티어 변경 뒤에는 프레임 표본 창을 비워 새 품질에서의 '신선한' 실측으로 다음 단계를 판단한다
    // (옛 창의 오래된 스파이크만으로 연속 강등되는 캐스케이드 방지).
    frameRing.head = 0;
    frameRing.count = 0;
    overStreak = 0;
    const info = makeTierInfo(cause, prev, tier, p95Ms);
    if (cause === 'p95_over_budget') tierDowns += 1;
    tierLog.push({
      previousTier: prev, newTier: tier, cause: cause,
      p95Ms: round4(info.p95Ms), budgetMs: frameBudgetMs, frameIndex,
    });
    if (tierLog.length > 16) tierLog.shift();
    if (onTierDown) {
      try { onTierDown(tier, info); } catch (err) { hookErrors += 1; }
    }
    for (let i = 0; i < SUBSYSTEM_ORDER.length; i += 1) {
      const sub = subsystems.get(SUBSYSTEM_ORDER[i]);
      if (!sub) continue;
      try {
        if (isFn(sub.module.onTierChange)) sub.module.onTierChange(tier, info);
        else if (isFn(sub.module.setTier)) sub.module.setTier(tier, info);
      } catch (err) {
        sub.errors += 1;
        hookErrors += 1;
      }
    }
    return true;
  }

  /** combatFeel 이 돌려준 dt 채널을 이번 프레임 분배의 단일 진실 원천으로 채택한다. */
  function applyCombatFeelChannels(ret, dt) {
    let any = false;
    if (isFiniteNum(ret.animDt) && ret.animDt >= 0) {
      ctx.animDt = Math.min(ret.animDt, dt);
      any = true;
    }
    if (isFiniteNum(ret.particleDt) && ret.particleDt >= 0) ctx.particleDt = Math.min(ret.particleDt, dt);
    else if (any) ctx.particleDt = ctx.animDt;
    if (isFiniteNum(ret.cameraDt) && ret.cameraDt >= 0) {
      ctx.cameraDt = Math.min(ret.cameraDt, dt);
      any = true;
    }
    if (isFiniteNum(ret.hudDt) && ret.hudDt >= 0) ctx.hudDt = Math.min(ret.hudDt, dt);
    else if (any) ctx.hudDt = ctx.cameraDt;
    if (isFiniteNum(ret.animScale)) {
      ctx.animScale = clamp(ret.animScale, 0, 1);
      any = true;
      if (!isFiniteNum(ret.animDt)) ctx.animDt = dt * ctx.animScale;
      if (!isFiniteNum(ret.particleDt)) ctx.particleDt = dt * ctx.animScale;
    }
    if (!any) return false;
    // 채널을 돌려준 combatFeel 이 히트스톱의 단일 진실 원천이 된다 — 내장 잔여 시계는 대체된다.
    if (isFiniteNum(ret.remainingMs) && ret.remainingMs >= 0) remainingMs = Math.min(HITSTOP_MAX_MS, ret.remainingMs);
    else remainingMs = 0;
    ctx.hitstopMs = remainingMs;
    ctx.hitstopActive = remainingMs > 0 || ctx.animScale < 1;
    ctx.frozenMs = Math.max(0, (1 - ctx.animScale) * dt * 1000);
    return true;
  }

  /** 한 프레임 실행(rawDt 초). 반환 객체는 재사용된다(프레임당 할당 0). dispose 후 null. */
  function step(rawDt) {
    if (disposed) return null;
    frameIndex += 1;
    let dt = isFiniteNum(rawDt) ? rawDt : 0;
    if (dt < 0) dt = 0;
    if (dt > maxRawDt) { dt = maxRawDt; clampedDts += 1; }

    // 1) 내장 히트스톱 해석(전투 타격감 서브시스템이 dt 를 반환하면 그 값으로 대체)
    resolveHitstopFrame(remainingMs, dt, hsOut);
    remainingMs = hsOut.remainingMs;
    ctx.rawDt = dt;
    ctx.animDt = hsOut.animDt;
    ctx.particleDt = hsOut.particleDt;
    ctx.cameraDt = hsOut.cameraDt;
    ctx.hudDt = hsOut.hudDt;
    ctx.animScale = hsOut.animScale;
    ctx.frozenMs = hsOut.frozenMs;
    ctx.hitstopMs = hsOut.remainingMs;
    ctx.hitstopActive = hsOut.active;
    ctx.frameIndex = frameIndex;
    ctx.zone = zone;
    ctx.tier = tier;
    ctx.tierName = QUALITY_TIERS[tier];
    ctx.device = device;

    // 2) 고정 우선순위 순서로 서브시스템 실행
    const tStart = nowFn();
    let combatUsed = false;
    for (let i = 0; i < SUBSYSTEM_ORDER.length; i += 1) {
      const name = SUBSYSTEM_ORDER[i];
      const sub = subsystems.get(name);
      if (!sub) continue;
      const subDt = sub.channel === 'rawDt' ? dt : ctx[sub.channel];
      const t0 = nowFn();
      let ret;
      try {
        ret = sub.stepFn(subDt, ctx);
      } catch (err) {
        sub.errors += 1;
        subErrors += 1;
        if (onSubsystemError) {
          try { onSubsystemError(err, name, frameIndex); } catch (e2) { hookErrors += 1; }
        }
        ret = undefined;
      }
      const t1 = nowFn();
      ringPush(sub, t1 > t0 ? t1 - t0 : 0);
      if (name === 'combatFeel' && ret && typeof ret === 'object') {
        if (applyCombatFeelChannels(ret, dt)) combatUsed = true;
      }
    }
    const tEnd = nowFn();
    const totalMs = tEnd > tStart ? tEnd - tStart : 0;
    ringPush(frameRing, totalMs);

    // 3) p95 프레임 예산 판정 → 자동 티어 다운스케일
    let p95 = 0;
    if (frameRing.count >= minSamples) p95 = ringPercentile(frameRing, 0.95);
    if (autoTierDown && frameRing.count >= minSamples) {
      if (p95 > frameBudgetMs) overStreak += 1;
      else overStreak = 0;
      if (overStreak >= degradeHoldFrames && tier < maxTier) {
        overStreak = 0;
        applyTier(tier + 1, 'p95_over_budget', p95);
      }
    }

    frameOut.rawDt = dt;
    frameOut.animDt = ctx.animDt;
    frameOut.particleDt = ctx.particleDt;
    frameOut.cameraDt = ctx.cameraDt;
    frameOut.hudDt = ctx.hudDt;
    frameOut.animScale = ctx.animScale;
    frameOut.frozenMs = ctx.frozenMs;
    frameOut.hitstopMs = remainingMs;
    frameOut.hitstopActive = ctx.hitstopActive;
    frameOut.combatFeelSource = combatUsed;
    frameOut.totalMs = round4(totalMs);
    frameOut.p95Ms = round4(p95);
    frameOut.tier = tier;
    frameOut.tierName = QUALITY_TIERS[tier];
    frameOut.zone = zone;
    frameOut.frameIndex = frameIndex;
    return frameOut;
  }

  /** rAF 스타일 프레임 — nowMs(ms) 로 rawDt 를 계산해 step. 첫 호출/시계 리셋 뒤 기준선은 dt 0. */
  function frame(nowMs) {
    if (disposed) return null;
    if (!isFiniteNum(nowMs)) { hasLastNow = false; return step(0); }
    let rawDt = 0;
    if (hasLastNow) {
      rawDt = (nowMs - lastNowMs) / 1000;
      if (!(rawDt > 0)) rawDt = 0;
    }
    hasLastNow = true;
    lastNowMs = nowMs;
    return step(rawDt);
  }

  function resetClock() {
    hasLastNow = false;
    lastNowMs = 0;
    return true;
  }

  function requestHitstop(ms) {
    if (disposed) return 0;
    hitstopRequests += 1;
    remainingMs = mergeHitstopMs(remainingMs, ms);
    return remainingMs;
  }

  function clearHitstop() {
    remainingMs = 0;
    return 0;
  }

  /* ── 서브시스템 등록/해제 ── */
  function registerSubsystem(name, subsystem) {
    if (disposed) throw new Error('EngineFrameLoop: dispose 된 루프에는 등록할 수 없습니다');
    if (typeof name !== 'string' || !hasOwn(SUBSYSTEM_SPECS, name)) {
      throw new TypeError('EngineFrameLoop.registerSubsystem: 알 수 없는 서브시스템 — ' + String(name));
    }
    if (subsystems.has(name)) throw new Error('EngineFrameLoop.registerSubsystem: 이미 등록된 서브시스템 — ' + name);
    let mod = subsystem;
    let stepFn;
    if (isFn(mod)) {
      stepFn = mod;
    } else if (mod && typeof mod === 'object') {
      stepFn = mod.step;
    }
    if (!isFn(stepFn)) {
      throw new TypeError('EngineFrameLoop.registerSubsystem: ' + name + '.step(dt, ctx) 함수가 필요합니다');
    }
    const spec = SUBSYSTEM_SPECS[name];
    const sub = {
      name, module: mod, stepFn, priority: spec.priority, channel: spec.dtChannel,
      ring: new Float64Array(profileWindow), scratch: new Float64Array(profileWindow),
      head: 0, count: 0, lastMs: 0, maxMs: 0, totalMs: 0, calls: 0, errors: 0,
    };
    subsystems.set(name, sub);
    if (tier > 0) notifyTierSync(sub);
    return api;
  }

  function unregisterSubsystem(name, opts) {
    if (disposed) return false;
    const sub = subsystems.get(name);
    if (!sub) return false;
    const doDispose = !(opts && opts.dispose === false);
    subsystems.delete(name);
    if (doDispose && sub.module && isFn(sub.module.dispose)) {
      try { sub.module.dispose(); } catch (err) { subErrors += 1; }
    }
    return true;
  }

  function getSubsystems() {
    const out = [];
    for (let i = 0; i < SUBSYSTEM_ORDER.length; i += 1) {
      const sub = subsystems.get(SUBSYSTEM_ORDER[i]);
      if (sub) out.push({ name: sub.name, priority: sub.priority, dtChannel: sub.channel, calls: sub.calls, errors: sub.errors });
    }
    return out;
  }

  /* ── 존 전환 & 일회성 핸들 정리 ── */
  function registerZoneHandle(zoneOrHandle, maybeHandle) {
    if (disposed) throw new Error('EngineFrameLoop: dispose 된 루프에는 핸들을 등록할 수 없습니다');
    let zoneName;
    let handle;
    if (maybeHandle === undefined) { zoneName = zone; handle = zoneOrHandle; }
    else { zoneName = zoneOrHandle; handle = maybeHandle; }
    if (!ZONE_IDS.includes(zoneName)) throw new TypeError('EngineFrameLoop.registerZoneHandle: 알 수 없는 zone — ' + String(zoneName));
    const isObj = !!handle && typeof handle === 'object' && isFn(handle.dispose);
    if (!isFn(handle) && !isObj) {
      throw new TypeError('EngineFrameLoop.registerZoneHandle: 핸들은 함수이거나 dispose() 를 가진 객체여야 합니다');
    }
    zoneHandles[zoneName].push({ zone: zoneName, handle, kind: isFn(handle) ? 'function' : 'object', seq: ++handleSeq, disposed: false });
    handlesRegistered += 1;
    return api;
  }

  /** 이전 존 핸들을 정확히 1회씩 정리(멱등 · throw 격리). 반환: 이번 호출에서 정리한 핸들 수. */
  function disposeZone(zoneName) {
    if (!ZONE_IDS.includes(zoneName)) throw new TypeError('EngineFrameLoop.disposeZone: 알 수 없는 zone — ' + String(zoneName));
    zoneDisposeCalls += 1;
    const list = zoneHandles[zoneName];
    if (!list || list.length === 0) return 0;
    let disposedCount = 0;
    for (let i = 0; i < list.length; i += 1) {
      const rec = list[i];
      if (rec.disposed) continue; // 일회성: 이미 정리한 핸들은 다시 부르지 않는다
      rec.disposed = true;
      try {
        if (rec.kind === 'function') rec.handle(zoneName);
        else rec.handle.dispose(zoneName);
      } catch (err) {
        disposeErrors += 1;
        if (onSubsystemError) {
          try { onSubsystemError(err, 'zone:' + zoneName, frameIndex); } catch (e2) { hookErrors += 1; }
        }
      }
      disposedCount += 1;
      handlesDisposed += 1;
    }
    zoneHandles[zoneName] = []; // 참조 즉시 비워 GC 허용(누수 0)
    return disposedCount;
  }

  function callZoneHooks(hookName, a, b) {
    for (let i = 0; i < SUBSYSTEM_ORDER.length; i += 1) {
      const sub = subsystems.get(SUBSYSTEM_ORDER[i]);
      if (!sub || !sub.module || !isFn(sub.module[hookName])) continue;
      try {
        sub.module[hookName](a, b);
      } catch (err) {
        sub.errors += 1;
        subErrors += 1;
        if (onSubsystemError) {
          try { onSubsystemError(err, sub.name + ':' + hookName, frameIndex); } catch (e2) { hookErrors += 1; }
        }
      }
    }
  }

  function enterZone(nextZone) {
    if (disposed) throw new Error('EngineFrameLoop: dispose 된 루프에서는 존을 바꿀 수 없습니다');
    if (!ZONE_IDS.includes(nextZone)) throw new TypeError('EngineFrameLoop.enterZone: 알 수 없는 zone — ' + String(nextZone));
    if (nextZone === zone) return { previousZone: zone, zone, changed: false, disposedHandles: 0 };
    const prev = zone;
    callZoneHooks('onZoneExit', prev, nextZone);
    const disposedHandles = disposeZone(prev);
    zone = nextZone;
    ctx.zone = zone;
    if (remainingMs > 0) { remainingMs = 0; zoneHitstopClears += 1; }
    overStreak = 0;
    callZoneHooks('onZoneEnter', nextZone, prev);
    if (preload) preload.setActiveZone(nextZone);
    zoneTransitions += 1;
    if (onZoneChange) {
      try { onZoneChange(prev, nextZone, { disposedHandles }); } catch (err) { hookErrors += 1; }
    }
    return { previousZone: prev, zone, changed: true, disposedHandles };
  }

  function getZoneStats() {
    const handlesByZone = {};
    let live = 0;
    for (let i = 0; i < ZONE_IDS.length; i += 1) {
      const z = ZONE_IDS[i];
      const n = zoneHandles[z] ? zoneHandles[z].length : 0;
      handlesByZone[z] = n;
      live += n;
    }
    return {
      zone, transitions: zoneTransitions, handlesByZone, liveHandles: live,
      handlesRegistered, handlesDisposed, disposeErrors, disposeCalls: zoneDisposeCalls, zoneHitstopClears,
    };
  }

  /* ── 프로파일 스냅샷 ── */
  function getProfile() {
    const totalCount = frameRing.count;
    const totalP95 = totalCount > 0 ? ringPercentile(frameRing, 0.95) : 0;
    const totalAvg = ringAverage(frameRing);
    const outSubs = {};
    const names = [];
    for (let i = 0; i < SUBSYSTEM_ORDER.length; i += 1) {
      const name = SUBSYSTEM_ORDER[i];
      const sub = subsystems.get(name);
      if (!sub) continue;
      names.push(name);
      const n = sub.count;
      const avg = ringAverage(sub);
      const p95 = n > 0 ? ringPercentile(sub, 0.95) : 0;
      outSubs[name] = {
        name, label: SUBSYSTEM_SPECS[name].label, priority: sub.priority, dtChannel: sub.channel,
        lastMs: round4(sub.lastMs), avgMs: round4(avg), p95Ms: round4(p95), maxMs: round4(sub.maxMs),
        samples: n, calls: sub.calls, errors: sub.errors,
        overBudget: n > 0 && p95 > frameBudgetMs,
        sharePct: totalAvg > 0 ? round4((avg / totalAvg) * 100) : 0,
      };
    }
    return {
      frameIndex, device, frameBudgetMs, windowSize: profileWindow, minSamples,
      p95Ms: round4(totalP95), avgMs: round4(totalAvg), samples: totalCount,
      overBudget: totalCount >= minSamples && totalP95 > frameBudgetMs,
      tier, tierName: QUALITY_TIERS[tier], maxTier, tierDowns, overStreak, degradeHoldFrames,
      order: names, subsystems: outSubs,
      tierLog: tierLog.map((t) => ({ ...t })),
    };
  }

  function stats() {
    let liveHandles = 0;
    for (let i = 0; i < ZONE_IDS.length; i += 1) liveHandles += zoneHandles[ZONE_IDS[i]].length;
    return {
      frames: frameIndex, subsystemErrors: subErrors, hookErrors, clampedDts,
      tier, tierName: QUALITY_TIERS[tier], tierDowns,
      zone, zoneTransitions, hitstopRequests, remainingMs: remainingMs, zoneHitstopClears,
      handlesRegistered, handlesDisposed, disposeErrors, zoneDisposeCalls, liveHandles,
      subsystems: subsystems.size,
    };
  }

  /** 전체 정리 — 멱등 · 남은 존 핸들/서브시스템 dispose 정확히 1회. */
  function dispose() {
    if (disposed) return { disposed: true, alreadyDisposed: true, disposedHandles: 0, disposedSubsystems: 0 };
    disposed = true;
    let disposedHandles = 0;
    for (let i = 0; i < ZONE_IDS.length; i += 1) disposedHandles += disposeZone(ZONE_IDS[i]);
    let disposedSubsystems = 0;
    for (let i = 0; i < SUBSYSTEM_ORDER.length; i += 1) {
      const sub = subsystems.get(SUBSYSTEM_ORDER[i]);
      if (!sub) continue;
      try {
        if (sub.module && isFn(sub.module.dispose)) { sub.module.dispose(); disposedSubsystems += 1; }
      } catch (err) { subErrors += 1; }
    }
    subsystems.clear();
    remainingMs = 0;
    return { disposed: true, alreadyDisposed: false, disposedHandles, disposedSubsystems };
  }

  /** 수동 티어 변경(0..maxTier) — 훅은 자동 강등과 동일하게 통지된다. */
  function setTier(next) {
    if (disposed) return false;
    if (!isInt(next) || next < 0 || next > maxTier) throw new RangeError('EngineFrameLoop.setTier: 0..' + maxTier + ' 정수여야 합니다');
    return applyTier(next, 'manual', 0);
  }

  const api = {
    kind: 'engine_frame_loop',
    config,
    registerSubsystem, unregisterSubsystem, getSubsystems,
    step, frame, resetClock,
    requestHitstop, clearHitstop, setTier,
    registerZoneHandle, disposeZone, enterZone, setZone: enterZone, getZone: () => zone,
    getZoneStats, getProfile, stats, dispose,
    get tier() { return tier; },
    get tierName() { return QUALITY_TIERS[tier]; },
    get hitstopMs() { return remainingMs; },
    get frameIndex() { return frameIndex; },
    get disposed() { return disposed; },
    get ctx() { return ctx; },
  };
  return api;
}

export default {
  MODULE_ID, MODULE_VERSION,
  ZONE_IDS, SUBSYSTEM_NAMES, SUBSYSTEM_ORDER, SUBSYSTEM_SPECS, HITSTOP_MAX_MS,
  percentileOf, resolveHitstopFrame, mergeHitstopMs,
  ASSET_KINDS, ASSET_ZONES, ASSET_STATES, ZONE_DEFAULT_PRIORITY, PRELOAD_DEFAULTS,
  computeRetryBackoffMs, createAssetPreloadManager,
  QUALITY_TIERS, TIER_SETTINGS, DEVICE_BUDGETS, detectDeviceProfile, createEngineFrameLoop,
};
