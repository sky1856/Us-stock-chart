// darkchoco_core_v46.js — 《다크 솔트》 다크초코 3D 엔진 v4.6 「CORE · RENDER 예산 · MEMORY」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// Dot DARK ENGINE P0 로드맵(#issuecomment-7886729124) 2·3·4번(시간·렌더 예산·메모리)을
// 본편(dungeon3d.js / index.html) 무수정 독립 모듈로 구현한다.
//
// 외부 라이브러리·import 없음 · Math.random 없음 · DOM 전역 없음 · 결정론(시간은 인자로만 전달).
// 입력 객체는 수정하지 않고, 유한하지 않은 값(NaN/Infinity/문자열)은 fail-closed 로 안전한 기본값에 수렴한다.
//
//  1. CORE — createEngineClock({ fixedStep, maxFrame, maxSteps, hitstopStopsBattle, battleMaxFrame })
//       세 시계를 분리한다(현행 dungeon3d.js frame() 의 가변 dt · hitstopT · 실경과 telemetry 대체).
//       · simTime    : 물리/모션. 히트스탑·일시정지 시 정지. 고정 스텝(fixedStep) 누적 소비.
//                      maxFrame(0.05s) 클램프 + maxSteps(3) 스파이럴 방지(초과 스텝은 버리고 기록).
//       · battleTime : 전투 쿨다운·버프 지속시간. 히트스탑 영향은 옵션(hitstopStopsBattle, 기본 false —
//                      현행 hitstop_clock.js 처럼 판정은 계속 진행). 탭 전환 스파이크는 battleMaxFrame 컷.
//       · realTime   : 시련/랭킹 경과 시간. 히트스탑 무관, 일시정지 시에만 정지.
//       · hitstop(durationMs): 남은 히트스탑과 최댓값 병합(연타 재시작 최소화). 상한 HITSTOP_MAX_MS.
//       · step(nowMs, onFixedStep) → alpha(0..1 렌더 보간 = accumulator / fixedStep). 매 스텝 할당 0.
//       · resetOnVisibility(): 탭 복귀 시 다음 step 을 기준선 재설정(dt=0)해 숨김 구간 스파이크를 잘라낸다.
//       · pause()/resume()/setPaused(bool)/reset(nowMs?) · getter(simTime/battleTime/realTime/alpha/
//         hitstopMs/frame) · frame 은 재사용 객체(매 프레임 할당 0).
//
//  2. RENDER — createRenderBudget({ minDpr, maxDpr, targetMs, ... })
//       매 프레임 CPU/프레임 시간을 고정 링 버퍼(슬라이딩 윈도우)에 기록하고 p50/p95/p99 를 선형 보간
//       백분위로 계산한다(GPU 타이머 미지원 기기에서도 100% 동작 — CPU 프레임 시간만 사용).
//       · p95 > degradeMs(22ms) 가 degradeHoldFrames 연속 지속 → 한 단계씩 강등:
//           DPR 0.15 씩 하향(maxDpr→minDpr, 마지막 칸은 minDpr 로 스냅)
//           → 블룸/포스트 강도 축소(fxSteps 단계, bloom·post 1→0)
//           → 파티클 예산 축소(particleSteps 단계, particleScale 1→minParticleScale, particleBudget 동반)
//       · p95 < recoverMs(14ms) 가 recoverHoldFrames 연속 지속 + minLevelDwellFrames 경과 → 한 단계씩
//         역순 복구(파티클→블룸/포스트→DPR). 14~22ms 데드밴드 + 지속 카운터 + 체류 프레임 = 히스테리시스
//         (임계 근처 진동에도 레벨 플리커 0).
//       · quality 객체 재사용(매 프레임 할당 0) · sample(frameMs) · reset() · forceLevel(n) · percentiles getter.
//
//  3. RENDER 안전 — probeWebGLSafety(gl, { target, onLost, onRestored })
//       · HalfFloat FBO 지원 여부: 확장(EXT_color_buffer_float / EXT_color_buffer_half_float /
//         OES_texture_half_float) 힌트만으로 판정하지 않고, 실제 1×1 RGBA16F 텍스처+프레임버퍼를
//         바인딩해 checkFramebufferStatus === FRAMEBUFFER_COMPLETE 를 확인한다(현행 v4.3c 원칙).
//         확장 없음·프로브 불가·미완결·예외는 모두 fail-closed(bloomAllowed=false → 기본 렌더 폴백).
//       · 컨텍스트 손실 상태 머신: ok → (webglcontextlost) → lost → (webglcontextrestored) → restored
//         → rebuildDone() → ok. lost 에서 canRender()=false, restored 는 재구축 완료 전까지 canRender()=false.
//         중복 lost / 비정상 restored / 비정상 rebuildDone 은 무시. preventDefault() 호출·카운트.
//
//  4. MEMORY — createObjectPool(factory, reset, initialSize, maxSize)
//       전투 데미지 숫자·파티클·투사체용 할당-0 오브젝트 풀. 생성 시 initialSize 만큼 선할당,
//       한도(maxSize) 안에서만 지연 성장. 상한 도달 시 acquire() → null(fail-closed, 호출자가 스폰 생략).
//       비열거 Symbol 슬롯 표식으로 Set 해싱 없이 O(1) acquire/release/forEachInUse/releaseAll.
//       release(obj) 는 소유+사용중일 때만 reset(obj) 후 반환(중복 해제·외부 객체 해제 무시).
//       factory 는 확장 가능한 객체를 반환해야 한다(비확장 객체 → TypeError, fail-closed).
//       stats() · getter(inUseCount/freeCount/createdCount).
//
//  5. MEMORY — createResourceTracker()
//       track(resource, kind, shared=false) — kind: geometry | material | texture | renderTarget.
//       disposeOwned() 는 shared=false 인 항목만 정확히 1회 dispose() (중복 호출 0회, 공유 캐시 손상 0회).
//       한 번이라도 shared=true 로 추적된 리소스는 보수적으로 공유 취급(해제 안 함).
//       dispose 예외는 잡아서 errors 카운트 후에도 재호출하지 않는다(at-most-once, fail-closed).
//       중복 track 멱등 · 알 수 없는 kind/null 무시 · untrack(resource) · stats().
//
// 검증: qa/test_darkchoco_core_v46.js (Node 단위) · qa/bench_darkchoco_core_v46.js (10,000프레임 실측)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_core_v46';
export const MODULE_VERSION = '46.0.0';

/* ════════════════════════════════════════════════════════════════════════════
   공용 유틸 · 기본 파라미터(동결)
   ════════════════════════════════════════════════════════════════════════════ */
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v, d = 0) => (isNum(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const clampInt = (v, lo, hi) => Math.floor(clamp(v, lo, hi));
const round3 = (v) => Math.round(v * 1000) / 1000;
const round4 = (v) => Math.round(v * 10000) / 10000;

export const CLOCK_DEFAULTS = Object.freeze({
  fixedStep: 1 / 60,       // 고정 물리 스텝(초)
  maxFrame: 0.05,          // sim 프레임 상한(초) — 스파이크 방어
  maxSteps: 3,             // 한 프레임 최대 고정 스텝(스파이럴 방지)
  hitstopStopsBattle: false, // 전투 시계도 히트스탑에 멈출지(현행 게임: false — 판정은 계속)
  battleMaxFrame: 0.05,    // 전투 시계 프레임 상한(초) — 탭 복귀 스파이크 컷
  realMaxFrame: Infinity,  // 실경과 상한(기본 무제한 — 일시정지·가시성 리셋으로만 컷)
});
export const HITSTOP_MAX_MS = 1000;

export const RENDER_BUDGET_DEFAULTS = Object.freeze({
  minDpr: 0.85,
  maxDpr: 2.0,
  targetMs: 16.7,
  degradeMs: 22,            // p95 > 22ms 지속 → 강등
  recoverMs: 14,            // p95 < 14ms 지속 → 복구
  windowSize: 120,          // 슬라이딩 윈도우(프레임)
  minSamples: 30,           // 판정 최소 표본
  degradeHoldFrames: 30,    // 강등 지속 프레임(≈0.5s @60Hz)
  recoverHoldFrames: 120,   // 복구 지속 프레임(≈2s @60Hz)
  minLevelDwellFrames: 30,  // 레벨 변경 뒤 최소 체류 프레임(진동 방지)
  dprStep: 0.15,            // DPR 강등 1칸
  fxSteps: 4,               // 블룸/포스트 강도 축소 단계
  particleSteps: 4,         // 파티클 예산 축소 단계
  minParticleScale: 0.15,
  baseParticles: 400,       // 기준 파티클 수(particleBudget 계산용)
});

export const POOL_DEFAULTS = Object.freeze({
  initialSize: 0,
  maxSize: 1024,
});

export const RESOURCE_KINDS = Object.freeze(['geometry', 'material', 'texture', 'renderTarget']);

export const CONTEXT_STATES = Object.freeze({
  OK: 'ok',
  LOST: 'lost',
  RESTORED: 'restored',
});

// WebGL 상수(컨텍스트가 없거나 상수를 노출하지 않는 환경에서도 프로브가 동작하도록 고정값 사용)
export const WEBGL_CONST = Object.freeze({
  VERSION: 0x1F02,
  RENDERER: 0x1F01,
  VENDOR: 0x1F00,
  MAX_TEXTURE_SIZE: 0x0D33,
  FRAMEBUFFER: 0x8D40,
  DRAW_FRAMEBUFFER: 0x8CA9,
  PIXEL_UNPACK_BUFFER: 0x88EC,
  PIXEL_UNPACK_BUFFER_BINDING: 0x88EF,
  FRAMEBUFFER_COMPLETE: 0x8CD5,
  COLOR_ATTACHMENT0: 0x8CE0,
  TEXTURE_2D: 0x0DE1,
  TEXTURE_MIN_FILTER: 0x2801,
  TEXTURE_MAG_FILTER: 0x2800,
  NEAREST: 0x2600,
  RGBA: 0x1908,
  HALF_FLOAT: 0x140B,
  HALF_FLOAT_OES: 0x8D61,
  RGBA16F: 0x881A,
  FRAMEBUFFER_BINDING: 0x8CA6,
  TEXTURE_BINDING_2D: 0x8069,
});

/* ════════════════════════════════════════════════════════════════════════════
   1. CORE — createEngineClock
   ════════════════════════════════════════════════════════════════════════════ */

/**
 * 시계 3종(시뮬레이션·전투·실경과)을 분리한 고정 스텝 엔진 클록을 만든다.
 * @param {{fixedStep?:number,maxFrame?:number,maxSteps?:number,hitstopStopsBattle?:boolean,battleMaxFrame?:number,realMaxFrame?:number}} [options]
 */
export function createEngineClock(options) {
  const opts = (options && typeof options === 'object') ? options : {};

  const fixedStepIn = isNum(opts.fixedStep) ? opts.fixedStep : CLOCK_DEFAULTS.fixedStep;
  const fixedStep = clamp(fixedStepIn, 1 / 240, 1 / 10); // 240Hz~10Hz 밖이면 클램프(0·음수·NaN 방어)
  const maxFrameIn = isNum(opts.maxFrame) ? opts.maxFrame : CLOCK_DEFAULTS.maxFrame;
  const maxFrame = clamp(maxFrameIn, 0.001, 1.0);
  const maxStepsIn = isNum(opts.maxSteps) ? opts.maxSteps : CLOCK_DEFAULTS.maxSteps;
  const maxSteps = clampInt(maxStepsIn, 1, 32);
  const hitstopStopsBattle = !!(opts.hitstopStopsBattle || opts.battleFreezesOnHitstop || opts.hitstopAffectsBattle);
  const battleMaxFrameIn = isNum(opts.battleMaxFrame) ? opts.battleMaxFrame : maxFrame;
  const battleMaxFrame = clamp(battleMaxFrameIn, 0, 1.0);
  const realMaxFrame = isNum(opts.realMaxFrame) ? Math.max(0, opts.realMaxFrame) : CLOCK_DEFAULTS.realMaxFrame;

  const config = Object.freeze({
    fixedStep, maxFrame, maxSteps, hitstopStopsBattle, battleMaxFrame, realMaxFrame,
  });

  // 내부 상태(모두 스칼라 — 매 스텝 할당 0)
  let simTime = 0;
  let battleTime = 0;
  let realTime = 0;
  let accumulator = 0;
  let alpha = 0;
  let hitstopRemainingMs = 0;
  let paused = false;
  let hasLast = false;
  let needsBaseline = false;
  let lastNow = 0;

  // 누적 통계
  let stepCalls = 0;
  let fixedStepsTotal = 0;
  let droppedFixedSteps = 0;
  let droppedTime = 0;
  let hitstopRequests = 0;
  let hitstopConsumedMs = 0;
  let visibilityResets = 0;
  let callbackErrors = 0;

  // 재사용 프레임 정보(매 스텝 갱신 — 새 객체 생성 없음)
  const frame = {
    rawDt: 0, simDt: 0, battleDt: 0, realDt: 0,
    frozenMs: 0, fixedSteps: 0, droppedSteps: 0,
    alpha: 0, hitstopMs: 0, paused: false, baseline: false,
  };

  /**
   * 히트스탑 요청(ms). 남은 잔여와 최댓값 병합(연타로 인한 재시작 최소화).
   * NaN·음수는 무시, HITSTOP_MAX_MS 로 클램프한다.
   * @param {number} durationMs
   * @returns {number} 남은 히트스탑(ms)
   */
  function hitstop(durationMs) {
    if (!isNum(durationMs) || durationMs <= 0) return hitstopRemainingMs;
    const d = Math.min(HITSTOP_MAX_MS, durationMs);
    if (d > hitstopRemainingMs) hitstopRemainingMs = d;
    hitstopRequests += 1;
    return hitstopRemainingMs;
  }

  function clearHitstop() {
    hitstopRemainingMs = 0;
    return 0;
  }

  function setPaused(v) {
    const next = !!v;
    if (next !== paused) {
      paused = next;
      needsBaseline = true; // 일시정지·재개 경계의 실제 공백을 시계에 넣지 않는다
    }
    return paused;
  }
  function pause() { return setPaused(true); }
  function resume() { return setPaused(false); }

  /** 탭 복귀(visibilitychange 등) 시 호출 — 다음 step 의 dt 를 0(기준선 재설정)으로 만든다. */
  function resetOnVisibility() {
    needsBaseline = true;
    visibilityResets += 1;
    return visibilityResets;
  }

  /** 모든 시계·잔여 히트스탑·누적기를 초기화. nowMs 를 주면 그 시점을 기준선으로 삼는다. */
  function reset(nowMs) {
    simTime = 0; battleTime = 0; realTime = 0;
    accumulator = 0; alpha = 0;
    hitstopRemainingMs = 0;
    paused = false;
    if (isNum(nowMs)) { hasLast = true; lastNow = nowMs; needsBaseline = false; }
    else { hasLast = false; needsBaseline = false; lastNow = 0; }
    frame.rawDt = 0; frame.simDt = 0; frame.battleDt = 0; frame.realDt = 0;
    frame.frozenMs = 0; frame.fixedSteps = 0; frame.droppedSteps = 0;
    frame.alpha = 0; frame.hitstopMs = 0; frame.paused = false; frame.baseline = false;
    return api;
  }

  /**
   * 한 프레임 진행.
   * @param {number} nowMs 현재 시각(ms)
   * @param {(fixedStep:number, simTime:number)=>void} [onFixedStep] 고정 스텝마다 호출
   * @returns {number} alpha(0..1) — 렌더 보간용 누적 비율
   */
  function step(nowMs, onFixedStep) {
    stepCalls += 1;
    const validNow = isNum(nowMs);
    const now = validNow ? nowMs : (hasLast ? lastNow : 0);

    let rawDt = 0;
    let baseline = false;
    if (!hasLast || needsBaseline) {
      baseline = true;
      hasLast = true;
      needsBaseline = false;
      lastNow = now;
      rawDt = 0;
    } else {
      rawDt = (now - lastNow) / 1000;
      if (!(rawDt > 0)) rawDt = 0; // 음수(시계 역행)·0 → 0, 기준선은 갱신
      if (!validNow) rawDt = 0;    // 잘못된 시각 입력은 시간을 진행시키지 않는다(fail-closed)
      lastNow = now;
    }

    if (paused) {
      frame.rawDt = 0; frame.simDt = 0; frame.battleDt = 0; frame.realDt = 0;
      frame.frozenMs = 0; frame.fixedSteps = 0; frame.droppedSteps = 0;
      frame.alpha = alpha; frame.hitstopMs = hitstopRemainingMs; frame.paused = true; frame.baseline = baseline;
      return alpha;
    }

    // ── 히트스탑: 이번 프레임 실경과에서 잔여만큼 동결(부분 동결 포함) ──
    const rawMs = rawDt * 1000;
    let frozenMs = 0;
    if (hitstopRemainingMs > 0 && rawMs > 0) {
      frozenMs = Math.min(hitstopRemainingMs, rawMs);
      hitstopRemainingMs -= frozenMs;
      if (hitstopRemainingMs < 1e-9) hitstopRemainingMs = 0;
      hitstopConsumedMs += frozenMs;
    }
    const unfrozenDt = rawDt - frozenMs / 1000;

    // ── simTime: 히트스탑 제외분을 maxFrame 으로 클램프 후 고정 스텝 소비 ──
    const simDt = Math.min(Math.max(0, unfrozenDt), maxFrame);
    if (simDt > 0) accumulator += simDt;

    let steps = 0;
    let droppedSteps = 0;
    let dropped = 0;
    let cbError;
    let callbackFailed = false;
    const hasCb = typeof onFixedStep === 'function';
    while (accumulator >= fixedStep && steps < maxSteps) {
      accumulator -= fixedStep;
      simTime += fixedStep;
      steps += 1;
      if (hasCb) {
        try {
          onFixedStep(fixedStep, simTime);
        } catch (err) {
          callbackErrors += 1;
          callbackFailed = true;
          cbError = err;
          break;
        }
        if (paused) break; // 콜백이 일시정지를 걸면 남은 스텝은 재개 후로
      }
    }
    if (!paused && accumulator >= fixedStep) {
      // maxSteps 소진 — 초과 정수 스텝은 버려 스파이럴을 막고, 소수 나머지는 alpha 로 보존
      droppedSteps = Math.floor(accumulator / fixedStep);
      dropped = droppedSteps * fixedStep;
      accumulator -= dropped;
      droppedFixedSteps += droppedSteps;
      droppedTime += dropped;
    }
    fixedStepsTotal += steps;

    // ── battleTime: 히트스탑 옵션 반영 + 프레임 상한 컷(탭 전환 스파이크 방어) ──
    const battleRaw = hitstopStopsBattle ? unfrozenDt : rawDt;
    const battleDt = Math.min(Math.max(0, battleRaw), battleMaxFrame);
    battleTime += battleDt;

    // ── realTime: 히트스탑 무관, 일시정지 시에만 정지(여기까지 왔으면 비일시정지) ──
    const realDt = Math.min(Math.max(0, rawDt), realMaxFrame);
    realTime += realDt;

    alpha = fixedStep > 0 ? clamp(accumulator / fixedStep, 0, 1) : 0;

    frame.rawDt = rawDt;
    frame.simDt = simDt;
    frame.battleDt = battleDt;
    frame.realDt = realDt;
    frame.frozenMs = frozenMs;
    frame.fixedSteps = steps;
    frame.droppedSteps = droppedSteps;
    frame.alpha = alpha;
    frame.hitstopMs = hitstopRemainingMs;
    frame.paused = false;
    frame.baseline = baseline;

    if (callbackFailed) throw cbError;
    return alpha;
  }

  function snapshot() {
    return {
      simTime, battleTime, realTime, alpha, accumulator,
      hitstopMs: hitstopRemainingMs, paused,
      frame: {
        rawDt: frame.rawDt, simDt: frame.simDt, battleDt: frame.battleDt, realDt: frame.realDt,
        frozenMs: frame.frozenMs, fixedSteps: frame.fixedSteps, droppedSteps: frame.droppedSteps,
        alpha: frame.alpha, hitstopMs: frame.hitstopMs, paused: frame.paused, baseline: frame.baseline,
      },
      stats: {
        stepCalls, fixedStepsTotal, droppedFixedSteps, droppedTime,
        hitstopRequests, hitstopConsumedMs, visibilityResets, callbackErrors,
      },
    };
  }

  const api = {
    config,
    hitstop, clearHitstop, setPaused, pause, resume,
    resetOnVisibility, reset, step, snapshot,
    get simTime() { return simTime; },
    get battleTime() { return battleTime; },
    get realTime() { return realTime; },
    get alpha() { return alpha; },
    get paused() { return paused; },
    get hitstopMs() { return hitstopRemainingMs; },
    get frame() { return frame; },
    get stats() {
      return { stepCalls, fixedStepsTotal, droppedFixedSteps, droppedTime, hitstopRequests, hitstopConsumedMs, visibilityResets, callbackErrors };
    },
  };
  return api;
}

/* ════════════════════════════════════════════════════════════════════════════
   2. RENDER — createRenderBudget
   ════════════════════════════════════════════════════════════════════════════ */

/**
 * 실측 CPU/프레임 시간 기반 동적 해상도·효과 예산 관리자.
 * GPU 타이머 없이도 매 프레임 슬라이딩 윈도우 p50/p95/p99 로 강등/복구를 판정한다.
 */
export function createRenderBudget(options) {
  const opts = (options && typeof options === 'object') ? options : {};
  const D = RENDER_BUDGET_DEFAULTS;

  let minDpr = isNum(opts.minDpr) ? clamp(opts.minDpr, 0.25, 4) : D.minDpr;
  let maxDpr = isNum(opts.maxDpr) ? clamp(opts.maxDpr, 0.25, 4) : D.maxDpr;
  if (minDpr > maxDpr) { minDpr = D.minDpr; maxDpr = D.maxDpr; }
  const targetMs = isNum(opts.targetMs) && opts.targetMs > 0 ? clamp(opts.targetMs, 1, 1000) : D.targetMs;
  let degradeMs = isNum(opts.degradeMs) && opts.degradeMs > 0 ? clamp(opts.degradeMs, 1, 1000) : D.degradeMs;
  let recoverMs = isNum(opts.recoverMs) && opts.recoverMs > 0 ? clamp(opts.recoverMs, 0.5, 1000) : D.recoverMs;
  if (recoverMs >= degradeMs) { degradeMs = D.degradeMs; recoverMs = D.recoverMs; } // 역전 설정은 기본값으로(fail-closed)

  const windowSize = clampInt(isNum(opts.windowSize) ? opts.windowSize : D.windowSize, 8, 1024);
  const minSamples = clampInt(isNum(opts.minSamples) ? opts.minSamples : D.minSamples, 1, windowSize);
  const degradeHoldFrames = clampInt(isNum(opts.degradeHoldFrames) ? opts.degradeHoldFrames : D.degradeHoldFrames, 1, 100000);
  const recoverHoldFrames = clampInt(isNum(opts.recoverHoldFrames) ? opts.recoverHoldFrames : D.recoverHoldFrames, 1, 100000);
  const minLevelDwellFrames = clampInt(isNum(opts.minLevelDwellFrames) ? opts.minLevelDwellFrames : D.minLevelDwellFrames, 0, 100000);
  const dprStep = isNum(opts.dprStep) && opts.dprStep > 0 ? clamp(opts.dprStep, 0.01, 1) : D.dprStep;
  const fxSteps = clampInt(isNum(opts.fxSteps) ? opts.fxSteps : D.fxSteps, 0, 16);
  const particleSteps = clampInt(isNum(opts.particleSteps) ? opts.particleSteps : D.particleSteps, 0, 16);
  const minParticleScale = isNum(opts.minParticleScale) ? clamp(opts.minParticleScale, 0, 1) : D.minParticleScale;
  const baseParticles = clampInt(isNum(opts.baseParticles) ? opts.baseParticles : D.baseParticles, 0, 100000);
  const maxFrameMs = 1e6;

  const nDprSteps = Math.max(0, Math.ceil((maxDpr - minDpr) / dprStep - 1e-9));
  const maxLevel = nDprSteps + fxSteps + particleSteps;

  const config = Object.freeze({
    minDpr, maxDpr, targetMs, degradeMs, recoverMs,
    windowSize, minSamples, degradeHoldFrames, recoverHoldFrames, minLevelDwellFrames,
    dprStep, fxSteps, particleSteps, minParticleScale, baseParticles,
    nDprSteps, fxLevelStart: nDprSteps, particleLevelStart: nDprSteps + fxSteps, maxLevel,
  });

  // 슬라이딩 윈도우(링 버퍼) + 정렬 스크래치 — 생성 시 1회만 할당
  const ring = new Float64Array(windowSize);
  const scratch = new Float64Array(windowSize);
  let head = 0;
  let count = 0;
  let samplesTotal = 0;
  let ignoredSamples = 0;

  let level = 0;
  let phase = 'idle'; // idle | degrade | recover
  let sinceChange = 0;
  let degradeStreak = 0;
  let recoverStreak = 0;
  let degradeCount = 0;
  let recoverCount = 0;

  // 재사용 결과 객체
  const percentiles = { p50: 0, p95: 0, p99: 0, n: 0 };
  const quality = {
    level: 0, maxLevel, dpr: round4(maxDpr), bloom: 1, post: 1,
    particleScale: 1, particleBudget: baseParticles,
  };

  function computeQuality(lv, out) {
    let dpr;
    let bloom;
    let post;
    let particleScale;
    if (lv <= nDprSteps) {
      dpr = Math.max(minDpr, maxDpr - dprStep * lv);
      bloom = 1; post = 1; particleScale = 1;
    } else if (lv <= nDprSteps + fxSteps) {
      dpr = minDpr;
      const t = fxSteps > 0 ? (lv - nDprSteps) / fxSteps : 1;
      bloom = 1 - t; post = 1 - t; particleScale = 1;
    } else {
      dpr = minDpr; bloom = 0; post = 0;
      const t = particleSteps > 0 ? (lv - nDprSteps - fxSteps) / particleSteps : 1;
      particleScale = 1 - (1 - minParticleScale) * t;
    }
    out.level = lv;
    out.maxLevel = maxLevel;
    out.dpr = round4(dpr);
    out.bloom = round4(bloom);
    out.post = round4(post);
    out.particleScale = round4(particleScale);
    out.particleBudget = Math.max(0, Math.round(baseParticles * particleScale));
    return out;
  }
  computeQuality(0, quality);

  function percentileOf(sorted, n, q) {
    if (n <= 0) return 0;
    const pos = (n - 1) * q;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    const a = sorted[lo];
    const b = sorted[hi];
    return a + (b - a) * (pos - lo);
  }

  function recomputePercentiles() {
    const n = count;
    if (n <= 0) { percentiles.p50 = 0; percentiles.p95 = 0; percentiles.p99 = 0; percentiles.n = 0; return percentiles; }
    for (let i = 0; i < n; i += 1) scratch[i] = ring[i];
    if (n < windowSize) for (let i = n; i < windowSize; i += 1) scratch[i] = Infinity;
    scratch.sort();
    percentiles.p50 = percentileOf(scratch, n, 0.5);
    percentiles.p95 = percentileOf(scratch, n, 0.95);
    percentiles.p99 = percentileOf(scratch, n, 0.99);
    percentiles.n = n;
    return percentiles;
  }

  function applyLevel(nextLevel, cause) {
    const lv = clampInt(nextLevel, 0, maxLevel);
    if (lv === level) return quality;
    level = lv;
    phase = cause === 'recover' ? 'recover' : (cause === 'degrade' ? 'degrade' : phase);
    if (cause === 'degrade') degradeCount += 1;
    else if (cause === 'recover') recoverCount += 1;
    sinceChange = 0;
    degradeStreak = 0;
    recoverStreak = 0;
    return computeQuality(level, quality);
  }

  function evaluate() {
    if (count < minSamples) return;
    sinceChange += 1;
    const p95 = percentiles.p95;
    if (p95 > degradeMs) {
      degradeStreak += 1;
      recoverStreak = 0;
    } else if (p95 < recoverMs) {
      recoverStreak += 1;
      degradeStreak = 0;
    } else {
      degradeStreak = 0;
      recoverStreak = 0;
    }
    if (level < maxLevel && degradeStreak >= degradeHoldFrames && sinceChange >= minLevelDwellFrames) {
      applyLevel(level + 1, 'degrade');
    } else if (level > 0 && recoverStreak >= recoverHoldFrames && sinceChange >= minLevelDwellFrames) {
      applyLevel(level - 1, 'recover');
    }
  }

  /**
   * 이번 프레임의 CPU/프레임 시간(ms)을 윈도우에 기록하고 예산을 갱신한다.
   * NaN·음수는 무시(fail-closed). 반환 객체(quality)는 재사용되므로 보관용으로 쓰지 말 것.
   */
  function sample(frameMs) {
    if (!isNum(frameMs) || frameMs < 0) { ignoredSamples += 1; return quality; }
    const v = Math.min(frameMs, maxFrameMs);
    ring[head] = v;
    head = (head + 1) % windowSize;
    if (count < windowSize) count += 1;
    samplesTotal += 1;
    recomputePercentiles();
    evaluate();
    return quality;
  }

  /** 윈도우·레벨·카운터를 초기 상태로 되돌린다(씬 재진입·컨텍스트 복구 후). */
  function reset() {
    ring.fill(0);
    head = 0; count = 0; samplesTotal = 0; ignoredSamples = 0;
    level = 0; phase = 'idle'; sinceChange = 0; degradeStreak = 0; recoverStreak = 0;
    degradeCount = 0; recoverCount = 0;
    percentiles.p50 = 0; percentiles.p95 = 0; percentiles.p99 = 0; percentiles.n = 0;
    computeQuality(0, quality);
    return api;
  }

  /** QA·디버그용 레벨 강제(클램프). 카운터는 올리지 않는다. */
  function forceLevel(nextLevel) {
    if (!isNum(nextLevel)) return quality;
    return applyLevel(nextLevel, 'force');
  }

  function snapshot() {
    return {
      level, phase, maxLevel, sinceChange, degradeStreak, recoverStreak, degradeCount, recoverCount,
      samplesTotal, ignoredSamples,
      p50: percentiles.p50, p95: percentiles.p95, p99: percentiles.p99, windowN: percentiles.n,
      quality: { level: quality.level, maxLevel: quality.maxLevel, dpr: quality.dpr, bloom: quality.bloom, post: quality.post, particleScale: quality.particleScale, particleBudget: quality.particleBudget },
    };
  }

  const api = {
    config,
    sample, reset, forceLevel, snapshot,
    get quality() { return quality; },
    get percentiles() { return percentiles; },
    get dpr() { return quality.dpr; },
    get bloom() { return quality.bloom; },
    get post() { return quality.post; },
    get particleScale() { return quality.particleScale; },
    get particleBudget() { return quality.particleBudget; },
    get level() { return level; },
    get maxLevel() { return maxLevel; },
    get phase() { return phase; },
    get degradeCount() { return degradeCount; },
    get recoverCount() { return recoverCount; },
    get degradeStreak() { return degradeStreak; },
    get recoverStreak() { return recoverStreak; },
    get windowCount() { return count; },
  };
  return api;
}

/* ════════════════════════════════════════════════════════════════════════════
   3. RENDER 안전 — probeWebGLSafety
   ════════════════════════════════════════════════════════════════════════════ */

/**
 * WebGL 안전 프로브: HalfFloat FBO 실검증 + 컨텍스트 손실/복구 상태 머신.
 * DOM 전역을 참조하지 않고, gl.canvas 또는 options.target 이 addEventListener 를 제공할 때만 리스너를 건다.
 * @param {object|null} gl WebGL 컨텍스트
 * @param {{target?:object,onLost?:Function,onRestored?:Function,onStateChange?:Function}} [options]
 */
export function probeWebGLSafety(gl, options) {
  const opts = (options && typeof options === 'object') ? options : {};
  const G = WEBGL_CONST;

  const capabilities = {
    ok: false, webgl2: false,
    halfFloatSupported: false, halfFloatFboComplete: false, fboStatus: -1,
    extColorBufferFloat: false, extColorBufferHalfFloat: false,
    oesTextureHalfFloat: false, oesTextureHalfFloatLinear: false,
    maxTextureSize: 0, renderer: '', vendor: '',
    reason: 'unchecked',
  };

  function glConst(name) {
    try {
      const v = gl ? gl[name] : undefined;
      return (typeof v === 'number') ? v : G[name];
    } catch (e) { return G[name]; }
  }

  function safeGetParam(p) {
    try { return gl.getParameter(p); } catch (e) { return null; }
  }

  function runProbe() {
    capabilities.ok = false;
    capabilities.webgl2 = false;
    capabilities.halfFloatSupported = false;
    capabilities.halfFloatFboComplete = false;
    capabilities.fboStatus = -1;
    capabilities.extColorBufferFloat = false;
    capabilities.extColorBufferHalfFloat = false;
    capabilities.oesTextureHalfFloat = false;
    capabilities.oesTextureHalfFloatLinear = false;
    capabilities.maxTextureSize = 0;
    capabilities.renderer = '';
    capabilities.vendor = '';
    capabilities.reason = 'unchecked';

    if (!gl || typeof gl !== 'object' || typeof gl.getParameter !== 'function') {
      capabilities.reason = 'invalid-gl';
      return capabilities;
    }

    if (typeof gl.isContextLost === 'function') {
      try {
        if (gl.isContextLost()) { capabilities.reason = 'context-lost'; return capabilities; }
      } catch (e) { capabilities.reason = 'probe-error'; return capabilities; }
    }
    let versionRaw;
    try { versionRaw = gl.getParameter(glConst('VERSION')); }
    catch (e) { capabilities.reason = 'probe-error'; return capabilities; }
    const version = (typeof versionRaw === 'string') ? versionRaw : '';

    let isWebGL2 = /webgl\s*2/i.test(version);
    if (!isWebGL2) {
      try {
        // typeof undeclared 는 안전 — 브라우저 WebGL2 환경에서만 참조
        if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) isWebGL2 = true;
      } catch (e) { /* */ }
    }
    capabilities.webgl2 = isWebGL2;
    capabilities.ok = true;

    const getExt = (name) => {
      try {
        if (typeof gl.getExtension !== 'function') return null;
        return gl.getExtension(name) || null;
      } catch (e) { return null; }
    };
    const eFloat = getExt('EXT_color_buffer_float');
    const eHalf = getExt('EXT_color_buffer_half_float');
    const oesHalf = getExt('OES_texture_half_float');
    const oesHalfLinear = getExt('OES_texture_half_float_linear');
    capabilities.extColorBufferFloat = !!eFloat;
    capabilities.extColorBufferHalfFloat = !!eHalf;
    capabilities.oesTextureHalfFloat = !!oesHalf;
    capabilities.oesTextureHalfFloatLinear = !!oesHalfLinear;

    const maxTex = safeGetParam(glConst('MAX_TEXTURE_SIZE'));
    capabilities.maxTextureSize = isNum(Number(maxTex)) ? Number(maxTex) : 0;
    const rnd = safeGetParam(glConst('RENDERER'));
    capabilities.renderer = (typeof rnd === 'string') ? rnd : '';
    const ven = safeGetParam(glConst('VENDOR'));
    capabilities.vendor = (typeof ven === 'string') ? ven : '';

    // HalfFloat 렌더 타깃 확장 힌트 — WebGL2 는 EXT_color_buffer_float/half_float, WebGL1 은 OES_texture_half_float + half_float color buffer
    const extHint = isWebGL2
      ? (capabilities.extColorBufferFloat || capabilities.extColorBufferHalfFloat)
      : (capabilities.oesTextureHalfFloat && capabilities.extColorBufferHalfFloat);
    if (!extHint) {
      capabilities.reason = 'no-half-float-ext';
      return capabilities;
    }

    const need = ['createTexture', 'bindTexture', 'texImage2D', 'createFramebuffer', 'bindFramebuffer', 'framebufferTexture2D', 'checkFramebufferStatus'];
    let canProbe = true;
    for (let i = 0; i < need.length; i += 1) {
      if (typeof gl[need[i]] !== 'function') { canProbe = false; break; }
    }
    if (!canProbe) {
      // 확장 힌트만으로 지원을 주장하지 않는다(fail-closed)
      capabilities.reason = 'fbo-probe-unavailable';
      return capabilities;
    }

    const TEX_2D = glConst('TEXTURE_2D');
    const FRAMEBUFFER = glConst(isWebGL2 ? 'DRAW_FRAMEBUFFER' : 'FRAMEBUFFER');
    const RGBA = glConst('RGBA');
    const RGBA16F = glConst('RGBA16F');
    const HALF_FLOAT = glConst('HALF_FLOAT');
    const HALF_FLOAT_OES = glConst('HALF_FLOAT_OES');
    const NEAREST = glConst('NEAREST');
    const COLOR_ATTACHMENT0 = glConst('COLOR_ATTACHMENT0');
    const FRAMEBUFFER_COMPLETE = glConst('FRAMEBUFFER_COMPLETE');

    let prevFbo = null;
    let prevTex = null;
    let prevUnpack = null;
    let unpackDetached = false;
    try { prevFbo = gl.getParameter(glConst('FRAMEBUFFER_BINDING')); } catch (e) { prevFbo = null; }
    try { prevTex = gl.getParameter(glConst('TEXTURE_BINDING_2D')); } catch (e) { prevTex = null; }

    let tex = null;
    let fbo = null;
    try {
      if (isWebGL2) {
        prevUnpack = gl.getParameter(glConst('PIXEL_UNPACK_BUFFER_BINDING'));
        if (prevUnpack) {
          gl.bindBuffer(glConst('PIXEL_UNPACK_BUFFER'), null);
          unpackDetached = true;
        }
      }
      tex = gl.createTexture();
      gl.bindTexture(TEX_2D, tex);
      const internalFormat = isWebGL2 ? RGBA16F : RGBA;
      const type = isWebGL2 ? HALF_FLOAT : HALF_FLOAT_OES;
      gl.texImage2D(TEX_2D, 0, internalFormat, 1, 1, 0, RGBA, type, null);
      if (typeof gl.texParameteri === 'function') {
        try {
          gl.texParameteri(TEX_2D, glConst('TEXTURE_MIN_FILTER'), NEAREST);
          gl.texParameteri(TEX_2D, glConst('TEXTURE_MAG_FILTER'), NEAREST);
        } catch (e) { /* 필터 설정 실패는 완결성 판정에 영향 없음 */ }
      }
      fbo = gl.createFramebuffer();
      gl.bindFramebuffer(FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(FRAMEBUFFER, COLOR_ATTACHMENT0, TEX_2D, tex, 0);
      const status = gl.checkFramebufferStatus(FRAMEBUFFER);
      capabilities.fboStatus = isNum(Number(status)) ? Number(status) : -1;
      capabilities.halfFloatFboComplete = (status === FRAMEBUFFER_COMPLETE);
      capabilities.halfFloatSupported = capabilities.halfFloatFboComplete;
      capabilities.reason = capabilities.halfFloatFboComplete ? 'verified' : 'fbo-incomplete';
    } catch (e) {
      capabilities.halfFloatFboComplete = false;
      capabilities.halfFloatSupported = false;
      capabilities.reason = 'fbo-probe-error';
    } finally {
      try { if (unpackDetached) gl.bindBuffer(glConst('PIXEL_UNPACK_BUFFER'), prevUnpack); } catch (e) { /* */ }
      try { if (typeof gl.bindFramebuffer === 'function') gl.bindFramebuffer(FRAMEBUFFER, prevFbo || null); } catch (e) { /* */ }
      try { if (fbo && typeof gl.deleteFramebuffer === 'function') gl.deleteFramebuffer(fbo); } catch (e) { /* */ }
      try { if (typeof gl.bindTexture === 'function') gl.bindTexture(TEX_2D, prevTex || null); } catch (e) { /* */ }
      try { if (tex && typeof gl.deleteTexture === 'function') gl.deleteTexture(tex); } catch (e) { /* */ }
    }
    return capabilities;
  }

  runProbe();

  const stateInfo = {
    current: capabilities.ok ? CONTEXT_STATES.OK : CONTEXT_STATES.LOST,
    lostCount: 0, restoredCount: 0, rebuildCount: 0,
    preventDefaultCalls: 0, callbackErrors: 0, reprobes: 1,
  };

  const lostListeners = [];
  const restoredListeners = [];
  const stateListeners = [];
  let disposed = false;
  let attached = false;

  function addListener(list, fn) {
    if (typeof fn !== 'function') return () => {};
    list.push(fn);
    return function unsubscribe() {
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
      return i >= 0;
    };
  }

  function notify(list, arg) {
    const n = list.length;
    for (let i = 0; i < n; i += 1) {
      const fn = list[i];
      if (typeof fn !== 'function') continue;
      try { fn(arg, api); } catch (e) { stateInfo.callbackErrors += 1; }
    }
  }
  function notifyState(prevState) {
    notify(stateListeners, { state: stateInfo.current, previous: prevState });
  }

  function handleContextLost(ev) {
    if (disposed) return false;
    if (ev && typeof ev.preventDefault === 'function') {
      try { ev.preventDefault(); stateInfo.preventDefaultCalls += 1; } catch (e) { /* */ }
    }
    if (stateInfo.current === CONTEXT_STATES.LOST) return false; // 중복 lost 무시
    const prev = stateInfo.current;
    stateInfo.current = CONTEXT_STATES.LOST;
    stateInfo.lostCount += 1;
    notify(lostListeners, ev);
    notifyState(prev);
    return true;
  }

  function handleContextRestored(ev) {
    if (disposed) return false;
    if (stateInfo.current !== CONTEXT_STATES.LOST) return false; // 비정상 restored 무시
    runProbe();
    stateInfo.reprobes += 1;
    if (!capabilities.ok) return false; // 복구 후에도 컨텍스트 무효 → lost 유지(fail-closed)
    const prev = stateInfo.current;
    stateInfo.current = CONTEXT_STATES.RESTORED;
    stateInfo.restoredCount += 1;
    notify(restoredListeners, ev);
    notifyState(prev);
    return true;
  }

  /** 복구된 컨텍스트의 재구축(합성 타깃·재질·버퍼)이 끝났을 때 호출 → ok 복귀. */
  function rebuildDone() {
    if (disposed) return false;
    if (stateInfo.current !== CONTEXT_STATES.RESTORED || !capabilities.ok) return false;
    const prev = stateInfo.current;
    stateInfo.current = CONTEXT_STATES.OK;
    stateInfo.rebuildCount += 1;
    notifyState(prev);
    return true;
  }

  /** 컨텍스트 능력을 다시 확인한다(복구 시 자동 호출). */
  function reprobe() {
    if (disposed) return capabilities;
    runProbe();
    stateInfo.reprobes += 1;
    if (!capabilities.ok && stateInfo.current === CONTEXT_STATES.OK) {
      const prev = stateInfo.current;
      stateInfo.current = CONTEXT_STATES.LOST;
      stateInfo.lostCount += 1;
      notifyState(prev);
    }
    return capabilities;
  }

  function evLost(ev) { handleContextLost(ev); }
  function evRestored(ev) { handleContextRestored(ev); }

  const target = opts.target || (gl && gl.canvas) || null;
  if (target && typeof target.addEventListener === 'function') {
    try {
      target.addEventListener('webglcontextlost', evLost, false);
      target.addEventListener('webglcontextrestored', evRestored, false);
      attached = true;
    } catch (e) { attached = false; }
  }

  function dispose() {
    if (disposed) return false;
    disposed = true;
    if (attached && target && typeof target.removeEventListener === 'function') {
      try {
        target.removeEventListener('webglcontextlost', evLost, false);
        target.removeEventListener('webglcontextrestored', evRestored, false);
      } catch (e) { /* */ }
    }
    attached = false;
    lostListeners.length = 0;
    restoredListeners.length = 0;
    stateListeners.length = 0;
    return true;
  }

  function stats() {
    return {
      state: stateInfo.current,
      lostCount: stateInfo.lostCount, restoredCount: stateInfo.restoredCount, rebuildCount: stateInfo.rebuildCount,
      preventDefaultCalls: stateInfo.preventDefaultCalls, callbackErrors: stateInfo.callbackErrors,
      reprobes: stateInfo.reprobes, attached, disposed,
    };
  }

  const api = {
    capabilities,
    get state() { return stateInfo.current; },
    get ok() { return capabilities.ok; },
    get webgl2() { return capabilities.webgl2; },
    get halfFloatSupported() { return capabilities.halfFloatSupported; },
    get halfFloatFboComplete() { return capabilities.halfFloatFboComplete; },
    get bloomAllowed() { return capabilities.ok && capabilities.halfFloatSupported; },
    get reason() { return capabilities.reason; },
    get maxTextureSize() { return capabilities.maxTextureSize; },
    get renderer() { return capabilities.renderer; },
    canRender() { return !disposed && stateInfo.current === CONTEXT_STATES.OK; },
    isLost() { return stateInfo.current === CONTEXT_STATES.LOST; },
    isRestored() { return stateInfo.current === CONTEXT_STATES.RESTORED; },
    isDisposed() { return disposed; },
    handleContextLost, handleContextRestored, rebuildDone, reprobe,
    onLost(fn) { return addListener(lostListeners, fn); },
    onRestored(fn) { return addListener(restoredListeners, fn); },
    onStateChange(fn) { return addListener(stateListeners, fn); },
    dispose, stats,
  };

  if (opts.onLost) addListener(lostListeners, opts.onLost);
  if (opts.onRestored) addListener(restoredListeners, opts.onRestored);
  if (opts.onStateChange) addListener(stateListeners, opts.onStateChange);

  return api;
}

/* ════════════════════════════════════════════════════════════════════════════
   4. MEMORY — createObjectPool
   ════════════════════════════════════════════════════════════════════════════ */

// 풀 소유 표식(비열거 Symbol 슬롯) — Set 해싱 없이 O(1) acquire/release
const POOL_SLOT = Symbol('darkchoco_pool_v46_slot');

/**
 * 매 틱 할당 0 오브젝트 풀(데미지 숫자·파티클·투사체).
 * factory 는 확장 가능한 객체(일반 객체 리터럴 등)를 반환해야 한다(비열거 Symbol 슬롯으로 소유 판별).
 * @param {Function} factory 새 객체 생성자
 * @param {Function} [reset] release 시 초기화 함수(reset(obj))
 * @param {number} [initialSize=0] 선할당 수
 * @param {number} [maxSize=1024] 최대 생성 상한(초과 acquire → null)
 */
export function createObjectPool(factory, reset, initialSize, maxSize) {
  if (typeof factory !== 'function') throw new TypeError('createObjectPool: factory must be a function');
  const resetFn = typeof reset === 'function' ? reset : null;

  const initialIn = isNum(initialSize) ? initialSize : POOL_DEFAULTS.initialSize;
  let max = clampInt(isNum(maxSize) ? maxSize : POOL_DEFAULTS.maxSize, 0, 1000000);
  let init = clampInt(initialIn, 0, 1000000);
  if (init > max) init = max;

  const all = [];          // slot -> obj
  const free = [];         // 사용 가능한 slot 스택
  const activeSlots = [];  // 사용 중 slot 목록(swap-pop 으로 O(1) 제거)
  const activePos = [];    // slot -> activeSlots 내 위치

  let created = 0;
  let acquires = 0;
  let releases = 0;
  let misses = 0;
  let resets = 0;
  let resetErrors = 0;
  let doubleReleases = 0;
  let foreignReleases = 0;
  let highWater = 0;
  let growths = 0;
  let factoryErrors = 0;

  function makeOne() {
    const obj = factory(created);
    if (obj === null || obj === undefined) throw new TypeError('createObjectPool: factory returned null/undefined');
    if (typeof obj !== 'object' && typeof obj !== 'function') throw new TypeError('createObjectPool: factory must return an object');
    if (!Object.isExtensible(obj)) throw new TypeError('createObjectPool: factory must return an extensible object');
    if (Object.prototype.hasOwnProperty.call(obj, POOL_SLOT)) throw new TypeError('createObjectPool: factory must return a fresh object not owned by any pool');
    Object.defineProperty(obj, POOL_SLOT, { value: -1, writable: true, enumerable: false, configurable: true });
    const slot = created;
    created += 1;
    all.push(obj);
    activePos.push(-1);
    return slot;
  }

  try {
    for (let i = 0; i < init; i += 1) free.push(makeOne());
  } catch (error) {
    // Failed construction never publishes the pool; release marks it installed.
    for (const obj of all) {
      try { delete obj[POOL_SLOT]; } catch { /* preserve the factory error */ }
    }
    throw error;
  }

  function acquire() {
    let slot = -1;
    if (free.length > 0) {
      slot = free.pop();
    } else if (created < max) {
      try {
        slot = makeOne();
      } catch (e) {
        factoryErrors += 1;
        misses += 1;
        return null; // 성장 실패도 fail-closed — 초과 스폰 생략
      }
      growths += 1;
    } else {
      misses += 1;
      return null; // 상한 도달 — 새 객체를 만들지 않는다
    }
    const obj = all[slot];
    obj[POOL_SLOT] = slot;
    activePos[slot] = activeSlots.length;
    activeSlots.push(slot);
    acquires += 1;
    if (activeSlots.length > highWater) highWater = activeSlots.length;
    return obj;
  }

  function release(obj) {
    if (obj === null || obj === undefined || (typeof obj !== 'object' && typeof obj !== 'function')) return false;
    let slot;
    try { slot = obj[POOL_SLOT]; } catch (e) { foreignReleases += 1; return false; }
    if (slot === -1) { doubleReleases += 1; return false; } // 이미 반납된 풀 객체
    if (typeof slot !== 'number' || slot < 0 || all[slot] !== obj) { foreignReleases += 1; return false; } // 외부 객체
    const pos = activePos[slot];
    if (pos < 0) { doubleReleases += 1; return false; }
    const lastSlot = activeSlots.pop();
    if (pos < activeSlots.length) {
      activeSlots[pos] = lastSlot;
      activePos[lastSlot] = pos;
    }
    activePos[slot] = -1;
    obj[POOL_SLOT] = -1;
    if (resetFn) {
      resets += 1;
      try { resetFn(obj); } catch (e) { resetErrors += 1; }
    }
    free.push(slot);
    releases += 1;
    return true;
  }

  function releaseAll() {
    const n = activeSlots.length;
    if (n === 0) return 0;
    for (let i = n - 1; i >= 0; i -= 1) {
      const slot = activeSlots[i];
      const obj = all[slot];
      activeSlots.pop();
      activePos[slot] = -1;
      obj[POOL_SLOT] = -1;
      if (resetFn) {
        resets += 1;
        try { resetFn(obj); } catch (e) { resetErrors += 1; }
      }
      free.push(slot);
    }
    releases += n;
    return n;
  }

  /** 사용 중인 객체 순회(업데이트용). 순회 중 acquire/release 는 넣지 말 것(문서 계약). */
  function forEachInUse(fn) {
    if (typeof fn !== 'function') return 0;
    const len = activeSlots.length;
    let n = 0;
    for (let i = 0; i < len; i += 1) {
      fn(all[activeSlots[i]]);
      n += 1;
    }
    return n;
  }

  function stats() {
    return {
      created, free: free.length, inUse: activeSlots.length, capacity: max, initial: init,
      highWater, acquires, releases, misses, resets, resetErrors,
      doubleReleases, foreignReleases, growths, factoryErrors,
    };
  }

  return {
    acquire, release, releaseAll, forEachInUse, stats,
    get inUseCount() { return activeSlots.length; },
    get freeCount() { return free.length; },
    get createdCount() { return created; },
    get capacity() { return max; },
  };
}

/* ════════════════════════════════════════════════════════════════════════════
   5. MEMORY — createResourceTracker
   ════════════════════════════════════════════════════════════════════════════ */

function normalizeResourceKind(kind) {
  if (typeof kind !== 'string') return null;
  const k = kind.trim();
  if (k === 'geometry' || k === 'material' || k === 'texture' || k === 'renderTarget') return k;
  if (k === 'render_target' || k === 'render-target' || k === 'rendertarget' || k === 'rt') return 'renderTarget';
  return null;
}

/**
 * 씬 전용 Three.js 리소스(geometry/material/texture/renderTarget) 소유권 추적기.
 * disposeOwned() 는 shared=false 항목만 정확히 1회 dispose() 한다.
 */
export function createResourceTracker() {
  const entries = new Map(); // resource -> { kind, shared, disposed }
  let ignored = 0;
  let duplicateTracks = 0;
  let sharedUpgrades = 0;
  let disposeCalls = 0;
  let errors = 0;
  let untracked = 0;

  /**
   * @param {object} resource dispose() 를 가진 리소스
   * @param {'geometry'|'material'|'texture'|'renderTarget'} kind
   * @param {boolean} [shared=false] 공유 캐시 리소스면 true(절대 해제하지 않음)
   * @returns {object|null} 추적되면 resource, 무효 입력이면 null
   */
  function track(resource, kind, shared) {
    if (!resource || (typeof resource !== 'object' && typeof resource !== 'function')) {
      ignored += 1;
      return null;
    }
    const k = normalizeResourceKind(kind);
    if (!k) {
      ignored += 1;
      return null;
    }
    const isShared = !!shared;
    const cur = entries.get(resource);
    if (cur) {
      duplicateTracks += 1;
      // 한 번이라도 공유로 표시된 리소스는 보수적으로 계속 공유(공유 캐시 손상 방지)
      if (isShared && !cur.shared) { cur.shared = true; sharedUpgrades += 1; }
      return resource;
    }
    entries.set(resource, { kind: k, shared: isShared, disposed: false });
    return resource;
  }

  /** 리소스 여러 개를 한 번에 추적. 추적된 개수를 반환. */
  function trackAll(list, kind, shared) {
    if (!list || typeof list.length !== 'number') return 0;
    let n = 0;
    for (let i = 0; i < list.length; i += 1) {
      if (track(list[i], kind, shared)) n += 1;
    }
    return n;
  }

  /**
   * 소유(shared=false) 리소스를 정확히 1회 dispose. 두 번 불러도 중복 dispose 0회.
   * @returns {{disposed:number, skippedShared:number, alreadyDisposed:number, noDispose:number, errors:number}}
   */
  function disposeOwned() {
    let disposedNow = 0;
    let skippedShared = 0;
    let alreadyDisposed = 0;
    let noDispose = 0;
    let errorsNow = 0;
    for (const [res, entry] of entries) {
      if (entry.shared) { skippedShared += 1; continue; }
      if (entry.disposed) { alreadyDisposed += 1; continue; }
      entry.disposed = true; // 시도 전에 표시 — 예외가 나도 재호출하지 않는다(at-most-once)
      try {
        const dispose = res.dispose;
        if (typeof dispose === 'function') {
          dispose.call(res);
          disposeCalls += 1;
          disposedNow += 1;
        } else noDispose += 1;
      } catch (e) {
        errors += 1;
        errorsNow += 1;
      }
    }
    return { disposed: disposedNow, skippedShared, alreadyDisposed, noDispose, errors: errorsNow };
  }

  /** 추적만 해제(dispose 하지 않음 — 소유권 이전 등). */
  function untrack(resource) {
    if (entries.delete(resource)) { untracked += 1; return true; }
    return false;
  }

  function isTracked(resource) {
    return entries.has(resource);
  }

  function stats() {
    let shared = 0;
    let disposed = 0;
    let owned = 0;
    for (const entry of entries.values()) {
      if (entry.shared) shared += 1;
      if (entry.disposed) disposed += 1;
      if (!entry.shared && !entry.disposed) owned += 1;
    }
    return {
      tracked: entries.size, owned, shared, disposed,
      disposeCalls, errors, ignored, duplicateTracks, sharedUpgrades, untracked,
    };
  }

  return { track, trackAll, disposeOwned, untrack, isTracked, stats };
}

/* ════════════════════════════════════════════════════════════════════════════
   기본 네임스페이스
   ════════════════════════════════════════════════════════════════════════════ */
const DarkChocoCoreV46 = {
  MODULE_ID, MODULE_VERSION,
  CLOCK_DEFAULTS, HITSTOP_MAX_MS, RENDER_BUDGET_DEFAULTS, POOL_DEFAULTS, RESOURCE_KINDS, CONTEXT_STATES, WEBGL_CONST,
  createEngineClock, createRenderBudget, probeWebGLSafety, createObjectPool, createResourceTracker,
};
export default DarkChocoCoreV46;
