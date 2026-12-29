// darkchoco_weather_aura_prewarm_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.13 (차기 15탄)
//   「날씨 순환 환경 디렉터 · 캐릭터 버프 오라(발밑 룬 링 + 1드로우콜 프레넬 실루엣) · 모바일 셰이더 프리워밍 큐」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~14탄/모바일 파일 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(텍스처 메모리 추가 0MB) · Math.random 없음 · DOM 없음 · 결정론.
//  · ① 은 장면에 새 메시·라이트를 만들지 않는 순수 환경 디렉터 — 넘겨받은 scene.fog · sun · ambient · 재질에만 값을 쓴다.
//  · ② 는 MeshStandard/PhysicalMaterial onBeforeCompile 인플레이스 패치(드로우콜 추가 0) + 발밑 룬 링 메시 1개(1드로우콜 ShaderMaterial).
//  · ③ 은 renderer.compile 를 호출자가 주는 프레임 예산(budgetMs) 안에서 잘라 실행하는 결정론적 프리워밍 큐.
//
//  ■ ① DarkChocoWeatherCycleV49 — createWeatherCycle(THREE, opts) — 낮·노을·밤·폭풍우 4단계 환경 디렉터
//    · 상태 4종: day(낮) · dusk(노을) · night(밤) · storm(폭풍우). 각 상태는
//      태양 고도(sunElevation 도) · 방위(sunAzimuth 도) · 태양 색(sunColor) · 세기(sunIntensity) ·
//      앰비언트 하늘/땅 색(ambientSky · ambientGround) · 세기(ambientIntensity) ·
//      안개 색(fogColor) · 밀도(fogDensity, FogExp2) · 횃불 발광 가중치(torchGlow) · 창문 발광 가중치(windowGlow) · 노출(exposure).
//    · 색은 선형(sRGB→linear) 공간에서 보간하고 다시 hex 로 돌려준다. 태양 방향은 고도·방위에서 계산한 단위 벡터(sunDir).
//    · 상태 전환: setState(name, transitionSec?) → 지금 환경에서 목표 상태로 smoothstep 크로스페이드(기본 transitionSec).
//      transitionSec 0 이면 즉시 전환. 알 수 없는 상태·비유한 시간은 false(fail-closed, 상태 불변).
//    · 자동 순환(autoCycle): 시간 clock(외부 update(dt) 로만 흐름)을 holdSec·transitionSec 4구간으로 나눠
//      day→dusk→night→storm→day… 를 결정론적으로 보간한다(weatherCycleAutoAtCPU 순수 미러와 동일).
//      setState() 는 자동 순환을 멈추고 수동 크로스페이드로 들어간다. setAutoCycle(true) 로 다시 켠다.
//    · applyTo({ scene, sun, ambient, torch, window, renderer, sunDistance }) — 넘겨받은 객체만 제자리 갱신:
//      scene.fog(FogExp2 색·밀도) · sun(DirectionalLight 위치·색·세기) · ambient(Hemisphere/Ambient 색·세기) ·
//      torch/window 재질 배열(emissiveIntensity = 최초값 × 가중치) · renderer.toneMappingExposure(최초값 × exposure × exposureScale).
//    · 옵션(fail-closed · 8종): state · transitionSec · holdSec · autoCycle · exposureScale · seed · name.
//      불변식: transitionSec 0~30 · holdSec 0~120 · exposureScale 0.5~1.5.
//    · 런타임: setState · setTransitionSec · setHoldSec · setExposureScale · setAutoCycle · setEnabled · update(dt≤0.25) ·
//      seek(t) · getEnvironment · getState · getStats · stats · applyTo · dispose(멱등).
//    · 순수 함수(CPU 미러): weatherCycleEaseCPU · weatherCycleSunDirCPU · weatherCycleResolveStateCPU ·
//      weatherCycleBlendEnvCPU · weatherCycleAutoAtCPU · weatherCycleEnvAtCPU · normalizeWeatherCycleOptions.
//
//  ■ ② CharacterBuffAuraRimV49 — createBuffAuraRim(THREE, opts) — 전설 장비·버프·보스 광폭화 오라
//    · (a) 1드로우콜 캐릭터 프레넬 실루엣 오라 — MeshStandard/PhysicalMaterial onBeforeCompile 인플레이스 패치
//      (재질 복제 0 · 드로우콜 0 · 라이트 0 · 텍스처 0). `#include <common>` 뒤 uniform 3(uAuraTime · uAuraRimA · uAuraRimColor),
//      `#include <emissivemap_fragment>` 뒤 프레넬 `pow(1 - n·v, rimPower)` 에 한 번 더 제곱(제곱 프레넬)을 씌워
//      실루엣 가장자리만 남기고 안쪽 뭉툭한 글로우를 차단한다(절제된 톤 · 가산은 totalEmissiveRadiance 로만).
//      세기 = rimIntensity × pulse(t) · enabled. 훅 체이닝 · 이전 onBeforeCompile/customProgramCacheKey 보존 · detach/dispose 시 원복.
//      캐시 키 v49_buff_aura_rim_v1 · programKey v49-buff-aura-rim-1.
//    · (b) 발밑 회전 룬 링 — 1드로우콜 ShaderMaterial(절차 룬 글리프 3×3 해시 픽셀 · 외곽/내곽 링 · 역회전 점선 링),
//      PlaneGeometry 1×1 을 XZ 로 눕혀 ringRadius 로 스케일. createRuneRing() / attachRuneRing(target, { footY }) 로 만든다.
//      링·림이 같은 uAuraTime 을 공유하고, pulse 는 셰이더 안에서 sin(time·pulseSpeed + seed) 로 계산한다.
//    · 프리셋 3종: legendary(전설 장비 · 금빛) · buff(버프 · 청록) · enrage(보스 광폭화 · 진홍).
//    · 옵션(fail-closed · 18종): preset · rimPower · rimIntensity · rimColor · ringOpacity · ringColor · ringRadius ·
//      innerRadius · outerRadius · runeCount · rotSpeed · counterSpin · pulseSpeed · pulseDepth · ringThickness ·
//      glyphDensity · seed · name. 불변식: innerRadius < outerRadius ≤ 1 · ringRadius 0.4~2.5.
//    · uniform 7: uAuraTime · uAuraRimA(rimPower, rimIntensity, enabled, time) · uAuraRimColor(linear rgb, 1) ·
//      uAuraRingA(opacity, inner, outer, runeCount) · uAuraRingB(seed, rotSpeed, pulseDepth, pulseSpeed) ·
//      uAuraRingC(thickness, enabled, counterSpin, glyphDensity) · uAuraRingColor(linear rgb, 1).
//    · 런타임: attach · detach · createRuneRing · attachRuneRing · detachRuneRing · setPreset · setRimPower · setRimIntensity ·
//      setRimColor · setRingOpacity · setRingColor · setRingRadius · setRuneCount · setRotSpeed · setCounterSpin ·
//      setPulseSpeed · setPulseDepth · setRingThickness · setGlyphDensity · setEnabled · update(dt≤0.25) · seek(t) ·
//      getState · getStats · stats · dispose(멱등·원복).
//    · 순수 함수(CPU 미러): normalizeBuffAuraOptions · injectAuraRimFragment · buffAuraPulseCPU · buffAuraFresnelCPU ·
//      buffAuraRingRotCPU · buffAuraRingSampleCPU.
//
//  ■ ③ MobileShaderPrewarmV49 — createShaderPrewarm(THREE, renderer, opts) — 프레임 분산 프리워밍 큐
//    · iOS Safari/모바일에서 첫 스킬·첫 보스 등장 시 셰이더 컴파일로 화면이 순간 멈추는 현상(Stutter)을 막는다.
//    · 큐에 일감(잡)을 넣고 매 프레임 update()/tickFrame() 을 부르면, 그 프레임 예산 budgetMs 안에서
//      costMs(추정) 합이 예산을 넘지 않는 만큼만(단, 큐가 비어있지 않으면 최소 1개는 보장) 실행하고 나머지는 다음 프레임으로 넘긴다.
//      스케줄은 추정치(costMs)만으로 결정되어 결정론적이며, prewarmSelectBatchCPU / prewarmPlanCPU 미러와 완전히 같다.
//    · 잡 종류 3종:
//        'material' — enqueueMaterial(id, material, opts?) : 내부 1×1 웜 메시에 재질을 잠시 끼워 renderer.compile(warmScene, warmCamera) → 원복.
//        'object'   — enqueueObject(id, root, camera?, opts?) : renderer.compile(root, camera || warmCamera) 로 씬·그룹 전체의 변형 셰이더를 미리 컴파일.
//        'callback' — enqueueCallback(id, fn, opts?) : fn({ THREE, renderer, frame, id }) 사용자 정의 워밍.
//    · 실행 결과(실측 ms)는 opts.now 를 주면 기록만 한다(스케줄에는 쓰지 않음). now 없이도 완전 결정론.
//    · 우선순위(priority 높을수록 먼저) · 같은 우선순위는 넣은 순서 · 중복 id·상한(maxJobs)·잘못된 잡은 fail-closed 거부.
//    · 옵션(fail-closed · 10종): preset(mobile|default|desktop) · budgetMs · maxJobsPerFrame · defaultCostMs · maxJobs ·
//      alpha · seed · now · name. 불변식: budgetMs 0.05~50 · maxJobsPerFrame 1~64 · defaultCostMs 0.01~50 · maxJobs 1~512.
//    · 런타임: enqueue · enqueueMaterial · enqueueObject · enqueueCallback · update(dt?) · tickFrame · drainAll · isWarm ·
//      pending · remaining · progress · setBudgetMs · setMaxJobsPerFrame · setDefaultCostMs · getHistory · reset · getState ·
//      getStats · stats · dispose(멱등).
//    · 순수 함수: normalizePrewarmOptions · prewarmEmaCPU · prewarmSelectBatchCPU · prewarmPlanCPU.
//
//  · 검증: qa/test_darkchoco_v49_part15.js (Node · 실제 r147 three.min.js) · qa/lint_modules.py
//          qa/v49_part15_preview.html + qa/smoke_darkchoco_v49_part15.py (Playwright WebGL2 실렌더)
//  · 렌더 화면: ① 날씨 순환 4분할(낮·노을·밤·폭풍우) ② 버프 오라(대조군 · legendary · enrage)
//              ③ 셰이더 프리워밍 큐 타임라인(프레임별 분산 컴파일) ④ 통합 — 폭풍우 속 전설의 기사
// ════════════════════════════════════════════════════════════════════════════

export const MODULE_ID = 'darkchoco_weather_aura_prewarm_v49';
export const MODULE_VERSION = '49.13.0';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const fract = (x) => x - Math.floor(x);
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const FORBIDDEN_KEYS = Object.freeze(['constructor', 'prototype', '__proto__']);
const round4 = (v) => Math.round(v * 10000) / 10000;
const round3 = (v) => Math.round(v * 1000) / 1000;

/** a→b 구간 smoothstep(x). a === b 이면 계단. */
function sstep(a, b, x) {
  if (a === b) return x < a ? 0 : 1;
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function linearToSrgb(c) {
  const x = clamp(c, 0, 1);
  return x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
}
function hexToLinear(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return [
    srgbToLinear(((n >> 16) & 255) / 255),
    srgbToLinear(((n >> 8) & 255) / 255),
    srgbToLinear((n & 255) / 255),
  ];
}
function linearToHex(rgb) {
  const to2 = (v) => Math.round(clamp(linearToSrgb(v), 0, 1) * 255).toString(16).padStart(2, '0');
  return '#' + to2(rgb[0]) + to2(rgb[1]) + to2(rgb[2]);
}

/* ════════════════════════════════════════════════════════════════════════
   공용 검증 유틸
   ════════════════════════════════════════════════════════════════════════ */
function assertOptionKeys(input, allowed, label) {
  if (input === undefined || input === null) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (allowed.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 옵션 ' + k);
  }
  return input;
}
function assertThree(THREE, ctors, label) {
  if (!THREE || typeof THREE !== 'object') throw new TypeError(label + ': THREE (Three.js r147) 를 주입해야 합니다');
  for (const k of ctors) if (THREE[k] === undefined) throw new TypeError(label + ': THREE.' + k + ' 생성자/상수가 필요합니다');
}
function readNumRange(v, range, name, label) {
  if (!isFiniteNum(v)) throw new TypeError(label + ': ' + name + ' 는 유한한 수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readIntRange(v, range, name, label) {
  if (!isInt(v)) throw new TypeError(label + ': ' + name + ' 는 정수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readBool(v, name, label) {
  if (typeof v !== 'boolean') throw new TypeError(label + ': ' + name + ' 는 boolean 이어야 합니다');
  return v;
}
function readHexColor(v, name, label) {
  if (typeof v !== 'string' || !HEX_RE.test(v)) throw new TypeError(label + ': ' + name + ' 는 #RRGGBB 문자열이어야 합니다');
  return v;
}
function readName(v, fallback, label) {
  if (v === undefined) return fallback;
  if (typeof v !== 'string' || !v.length || v.length > 64) throw new TypeError(label + ': name 은 1~64자 문자열이어야 합니다');
  return v;
}

/* ════════════════════════════════════════════════════════════════════════
   공용 onBeforeCompile 패치 키트 — 머티리얼 인플레이스 패치 (14탄 규격과 동일 계약)
   ════════════════════════════════════════════════════════════════════════ */
function collectTargetMaterials(target, out) {
  if (!target) return;
  if (Array.isArray(target)) { for (const t of target) collectTargetMaterials(t, out); return; }
  if (target.isMaterial) { out.push(target); return; }
  if (target.isObject3D && typeof target.traverse === 'function') {
    target.traverse((node) => {
      if (!node || !node.material) return;
      if (Array.isArray(node.material)) { for (const m of node.material) out.push(m); } else out.push(node.material);
    });
  }
}
function isSupportedStandardMaterial(mat) {
  return !!mat && !Array.isArray(mat) && (mat.isMeshStandardMaterial === true || mat.isMeshPhysicalMaterial === true) && typeof mat.onBeforeCompile === 'function';
}
function createPatchKit(cfg) {
  const records = new Map(); // material → { onBeforeCompile, customProgramCacheKey }
  const isSupported = typeof cfg.isSupported === 'function' ? cfg.isSupported : isSupportedStandardMaterial;
  let patchSeq = 0;
  let compileCount = 0;
  function patchMaterial(mat) {
    if (records.has(mat)) return false;
    if (!isSupported(mat)) return false;
    const prevOB = mat.onBeforeCompile;
    const prevKey = mat.customProgramCacheKey;
    records.set(mat, { onBeforeCompile: prevOB, customProgramCacheKey: prevKey });
    const patchId = ++patchSeq;
    mat.onBeforeCompile = function v49AuraKitOnBeforeCompile(shader) {
      if (typeof prevOB === 'function') prevOB.call(this, shader);
      if (!shader) return;
      if (shader[cfg.shaderFlag] === patchId) return;
      shader[cfg.shaderFlag] = patchId;
      if (typeof cfg.injectVertex === 'function' && typeof shader.vertexShader === 'string') shader.vertexShader = cfg.injectVertex(shader.vertexShader);
      if (typeof cfg.injectFragment === 'function' && typeof shader.fragmentShader === 'string') shader.fragmentShader = cfg.injectFragment(shader.fragmentShader);
      if (!shader.uniforms) shader.uniforms = {};
      for (const n of cfg.uniformNames) shader.uniforms[n] = cfg.uniforms[n];
      compileCount += 1;
    };
    mat.customProgramCacheKey = function v49AuraKitCacheKey() {
      const base = typeof prevKey === 'function' ? String(prevKey.call(this) || '') : '';
      return base + '|' + cfg.patchKey;
    };
    mat.needsUpdate = true;
    return true;
  }
  function unpatchMaterial(mat) {
    const rec = records.get(mat);
    if (!rec) return false;
    mat.onBeforeCompile = rec.onBeforeCompile;
    mat.customProgramCacheKey = rec.customProgramCacheKey;
    records.delete(mat);
    mat.needsUpdate = true;
    return true;
  }
  function attach(target) {
    const mats = [];
    collectTargetMaterials(target, mats);
    let added = 0;
    for (const m of mats) if (patchMaterial(m)) added += 1;
    return added;
  }
  function detach(target) {
    const mats = [];
    collectTargetMaterials(target, mats);
    let removed = 0;
    for (const m of mats) if (unpatchMaterial(m)) removed += 1;
    return removed;
  }
  function removeAll() {
    let removed = 0;
    for (const m of Array.from(records.keys())) if (unpatchMaterial(m)) removed += 1;
    return removed;
  }
  return {
    attach, detach, patchMaterial, unpatchMaterial, removeAll, records,
    get attachedCount() { return records.size; },
    get compiledCount() { return compileCount; },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ① DarkChocoWeatherCycleV49 — 날씨 순환 환경 디렉터 (day · dusk · night · storm)
   ════════════════════════════════════════════════════════════════════════ */
export const WEATHER_CYCLE_ORDER = Object.freeze(['day', 'dusk', 'night', 'storm']);
const RAW_WEATHER_STATES = {
  day: {
    sunElevation: 58, sunAzimuth: 40, sunColor: '#fff2d4', sunIntensity: 1.05,
    ambientSky: '#8fb3e6', ambientGround: '#3a352c', ambientIntensity: 0.55,
    fogColor: '#aec6de', fogDensity: 0.012, torchGlow: 0.25, windowGlow: 0.15, exposure: 0.95,
  },
  dusk: {
    sunElevation: 7, sunAzimuth: 262, sunColor: '#ff9a5c', sunIntensity: 0.85,
    ambientSky: '#6e6aa0', ambientGround: '#332420', ambientIntensity: 0.45,
    fogColor: '#c98a6b', fogDensity: 0.018, torchGlow: 0.6, windowGlow: 0.55, exposure: 0.95,
  },
  night: {
    sunElevation: 44, sunAzimuth: 155, sunColor: '#7f9dff', sunIntensity: 0.28,
    ambientSky: '#26365e', ambientGround: '#0c0e16', ambientIntensity: 0.24,
    fogColor: '#18223a', fogDensity: 0.024, torchGlow: 1.0, windowGlow: 1.0, exposure: 0.92,
  },
  storm: {
    sunElevation: 24, sunAzimuth: 205, sunColor: '#6f7f96', sunIntensity: 0.42,
    ambientSky: '#3a4350', ambientGround: '#14161a', ambientIntensity: 0.36,
    fogColor: '#4a5560', fogDensity: 0.055, torchGlow: 0.85, windowGlow: 0.9, exposure: 0.9,
  },
};
/** 4단계 환경 상태 원본(동결) — day · dusk · night · storm. */
export const WEATHER_CYCLE_STATES = Object.freeze(Object.fromEntries(
  Object.entries(RAW_WEATHER_STATES).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))]),
));
export const WEATHER_STATE_NUMERIC_KEYS = Object.freeze([
  'sunElevation', 'sunAzimuth', 'sunIntensity', 'ambientIntensity', 'fogDensity', 'torchGlow', 'windowGlow', 'exposure',
]);
export const WEATHER_STATE_COLOR_KEYS = Object.freeze(['sunColor', 'ambientSky', 'ambientGround', 'fogColor']);
export const WEATHER_CYCLE_DEFAULTS = Object.freeze({
  state: 'day', transitionSec: 6, holdSec: 14, autoCycle: false, exposureScale: 1.0, seed: 0, name: 'v49_weather_cycle',
});
export const WEATHER_CYCLE_RANGES = Object.freeze({
  transitionSec: Object.freeze([0, 30]), holdSec: Object.freeze([0, 120]),
  exposureScale: Object.freeze([0.5, 1.5]), seed: Object.freeze([-100, 100]),
});
export const WEATHER_CYCLE_OPTION_KEYS = Object.freeze(['state', 'transitionSec', 'holdSec', 'autoCycle', 'exposureScale', 'seed', 'name']);

/** ① 옵션 정규화 — fail-closed. */
export function normalizeWeatherCycleOptions(opts) {
  const label = 'weatherCycle';
  const input = assertOptionKeys(opts, WEATHER_CYCLE_OPTION_KEYS, label);
  const stateName = input.state === undefined ? WEATHER_CYCLE_DEFAULTS.state : input.state;
  if (typeof stateName !== 'string' || !hasOwn(WEATHER_CYCLE_STATES, stateName)) throw new TypeError(label + ': 알 수 없는 state ' + String(stateName));
  const o = { state: stateName };
  for (const k of Object.keys(WEATHER_CYCLE_RANGES)) {
    o[k] = readNumRange(input[k] === undefined ? WEATHER_CYCLE_DEFAULTS[k] : input[k], WEATHER_CYCLE_RANGES[k], k, label);
  }
  o.autoCycle = readBool(input.autoCycle === undefined ? WEATHER_CYCLE_DEFAULTS.autoCycle : input.autoCycle, 'autoCycle', label);
  o.name = readName(input.name, WEATHER_CYCLE_DEFAULTS.name, label);
  return Object.freeze(o);
}

/** smoothstep 0→1 (t clamp). */
export function weatherCycleEaseCPU(t) {
  const x = clamp(isFiniteNum(t) ? t : 0, 0, 1);
  return x * x * (3 - 2 * x);
}
/** 태양 고도(elevation 도)·방위(azimuth 도) → 단위 방향 벡터 [x, y, z]. */
export function weatherCycleSunDirCPU(elevationDeg, azimuthDeg) {
  const e = (isFiniteNum(elevationDeg) ? elevationDeg : 0) * Math.PI / 180;
  const a = (isFiniteNum(azimuthDeg) ? azimuthDeg : 0) * Math.PI / 180;
  const ce = Math.cos(e);
  return Object.freeze([round4(ce * Math.sin(a)), round4(Math.sin(e)), round4(ce * Math.cos(a))]);
}
function buildWeatherEnvCPU(stateName, vals) {
  const sunLin = hexToLinear(vals.sunColor);
  const skyLin = hexToLinear(vals.ambientSky);
  const groundLin = hexToLinear(vals.ambientGround);
  const fogLin = hexToLinear(vals.fogColor);
  return Object.freeze({
    state: stateName,
    sunElevation: vals.sunElevation, sunAzimuth: vals.sunAzimuth,
    sunDir: weatherCycleSunDirCPU(vals.sunElevation, vals.sunAzimuth),
    sunColor: vals.sunColor, sunLinear: Object.freeze(sunLin.map(round4)), sunIntensity: vals.sunIntensity,
    ambientSky: vals.ambientSky, ambientSkyLinear: Object.freeze(skyLin.map(round4)),
    ambientGround: vals.ambientGround, ambientGroundLinear: Object.freeze(groundLin.map(round4)),
    ambientIntensity: vals.ambientIntensity,
    fogColor: vals.fogColor, fogLinear: Object.freeze(fogLin.map(round4)), fogDensity: vals.fogDensity,
    torchGlow: vals.torchGlow, windowGlow: vals.windowGlow, exposure: vals.exposure,
  });
}
/** 상태 이름 → 완성된 환경 스냅샷(hex + linear + sunDir). */
export function weatherCycleResolveStateCPU(stateName) {
  if (typeof stateName !== 'string' || !hasOwn(WEATHER_CYCLE_STATES, stateName)) throw new TypeError('weatherCycle: 알 수 없는 상태 ' + String(stateName));
  return buildWeatherEnvCPU(stateName, WEATHER_CYCLE_STATES[stateName]);
}
function lerpColorHexCPU(hexA, hexB, k) {
  const a = hexToLinear(hexA); const b = hexToLinear(hexB);
  return linearToHex([lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]);
}
/** 두 환경 스냅샷을 k(0..1, clamp) 로 선형 보간 — 색은 선형 공간에서 보간 후 hex 로 환산. */
export function weatherCycleBlendEnvCPU(a, b, t) {
  const k = clamp(isFiniteNum(t) ? t : 0, 0, 1);
  const vals = {};
  vals.sunColor = lerpColorHexCPU(a.sunColor, b.sunColor, k);
  vals.ambientSky = lerpColorHexCPU(a.ambientSky, b.ambientSky, k);
  vals.ambientGround = lerpColorHexCPU(a.ambientGround, b.ambientGround, k);
  vals.fogColor = lerpColorHexCPU(a.fogColor, b.fogColor, k);
  for (const key of WEATHER_STATE_NUMERIC_KEYS) vals[key] = lerp(a[key], b[key], k);
  const name = k >= 1 ? b.state : (k <= 0 ? a.state : (a.state === b.state ? a.state : a.state + '>' + b.state));
  return buildWeatherEnvCPU(name, vals);
}
/** 자동 순환 순수 샘플 — time clock → { index, from, to, blend, env }. holdSec 마다 상태 유지, transitionSec 동안 smoothstep 전환. */
export function weatherCycleAutoAtCPU(time, opt) {
  const o = opt || WEATHER_CYCLE_DEFAULTS;
  const hold = isFiniteNum(o.holdSec) ? Math.max(0, o.holdSec) : WEATHER_CYCLE_DEFAULTS.holdSec;
  const trans = isFiniteNum(o.transitionSec) ? Math.max(0, o.transitionSec) : WEATHER_CYCLE_DEFAULTS.transitionSec;
  const seg = hold + trans;
  const n = WEATHER_CYCLE_ORDER.length;
  if (!(seg > 0)) {
    const env = weatherCycleResolveStateCPU(WEATHER_CYCLE_ORDER[0]);
    return Object.freeze({ index: 0, from: 'day', to: 'day', state: 'day', blend: 0, env });
  }
  const cycle = seg * n;
  const tt = ((isFiniteNum(time) ? time : 0) % cycle + cycle) % cycle;
  const idx = Math.min(n - 1, Math.floor(tt / seg));
  const local = tt - idx * seg;
  const from = WEATHER_CYCLE_ORDER[idx];
  const to = WEATHER_CYCLE_ORDER[(idx + 1) % n];
  if (trans <= 0 || local <= hold) {
    const env = weatherCycleResolveStateCPU(from);
    return Object.freeze({ index: idx, from, to: from, state: from, blend: 0, env });
  }
  const k = weatherCycleEaseCPU((local - hold) / trans);
  const env = weatherCycleBlendEnvCPU(weatherCycleResolveStateCPU(from), weatherCycleResolveStateCPU(to), k);
  return Object.freeze({ index: idx, from, to, state: to, blend: round4(k), env });
}
/** 자동 순환 clock 시점의 환경 스냅샷만 반환. */
export function weatherCycleEnvAtCPU(time, opt) {
  return weatherCycleAutoAtCPU(time, opt).env;
}

/* ── ① 생성기 ── */
export function createWeatherCycle(THREE, opts) {
  const label = 'darkchoco_weather_aura_prewarm_v49.createWeatherCycle';
  assertThree(THREE, ['Color'], label);
  const o = normalizeWeatherCycleOptions(opts);
  const cur = Object.assign({}, o);
  const state = { state: cur.state, enabled: true, time: 0, autoCycle: cur.autoCycle, transitioning: false, blend: 0, from: cur.state, to: cur.state, name: cur.name };
  let currentEnv = weatherCycleResolveStateCPU(cur.state);
  let transition = null; // { fromEnv, fromState, toState, progress, duration }
  let updates = 0;
  let transitions = 0;
  let applied = 0;
  let disposed = false;
  let report = null;
  const emissiveBase = new Map(); // material → 최초 emissiveIntensity
  const exposureBase = new Map(); // renderer → 최초 toneMappingExposure

  function applyEmissive(mats, weight) {
    for (const m of mats) {
      if (!m || typeof m.emissiveIntensity !== 'number') continue;
      if (!emissiveBase.has(m)) emissiveBase.set(m, m.emissiveIntensity);
      m.emissiveIntensity = emissiveBase.get(m) * weight;
    }
  }
  function snapshot() {
    return Object.freeze({
      time: round4(state.time), enabled: state.enabled, autoCycle: state.autoCycle,
      state: state.state, from: state.from, to: state.to, blend: round4(state.blend), transitioning: state.transitioning,
      environment: currentEnv,
    });
  }
  function sampleAuto() {
    const s = weatherCycleAutoAtCPU(state.time, cur);
    state.state = s.to; state.from = s.from; state.to = s.to; state.blend = s.blend;
    state.transitioning = s.from !== s.to;
    currentEnv = s.env;
  }
  function setState(name, dur) {
    if (disposed) return false;
    if (typeof name !== 'string' || !hasOwn(WEATHER_CYCLE_STATES, name)) return false;
    let duration;
    if (dur === undefined) duration = cur.transitionSec;
    else if (!isFiniteNum(dur)) return false;
    else duration = clamp(dur, 0, 30);
    state.autoCycle = false;
    if (duration <= 0) {
      currentEnv = weatherCycleResolveStateCPU(name);
      state.state = name; state.from = name; state.to = name; state.blend = 0; state.transitioning = false;
      transition = null; transitions += 1;
      return true;
    }
    if (state.state === name && !transition) return true;
    if (transition && transition.toState === name) return true;
    transition = { fromEnv: currentEnv, fromState: state.state, toState: name, progress: 0, duration };
    state.transitioning = true; state.from = state.state; state.to = name; state.blend = 0;
    transitions += 1;
    return true;
  }
  function update(dt) {
    if (disposed) return null;
    const step = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
    if (step > 0) updates += 1;
    if (state.enabled) {
      state.time += step;
      if (state.autoCycle) {
        sampleAuto();
      } else if (transition) {
        transition.progress += transition.duration > 0 ? step / transition.duration : 1;
        const p = clamp(transition.progress, 0, 1);
        const k = weatherCycleEaseCPU(p);
        state.blend = k;
        currentEnv = weatherCycleBlendEnvCPU(transition.fromEnv, weatherCycleResolveStateCPU(transition.toState), k);
        if (p >= 1 - 1e-9) {
          state.state = transition.toState;
          currentEnv = weatherCycleResolveStateCPU(state.state);
          transition = null; state.transitioning = false; state.blend = 0;
          state.from = state.state; state.to = state.state;
        }
      }
    }
    return snapshot();
  }
  function seek(t) {
    if (!isFiniteNum(t) || t < 0) return false;
    state.time = t;
    if (state.autoCycle) sampleAuto();
    return true;
  }
  function applyTo(targets) {
    if (disposed || !state.enabled) return null;
    if (!isPlainObject(targets)) throw new TypeError(label + '.applyTo: targets 객체가 필요합니다');
    const env = currentEnv;
    if (targets.scene && targets.scene.fog) {
      const fog = targets.scene.fog;
      if (fog.color && typeof fog.color.setRGB === 'function') fog.color.setRGB(env.fogLinear[0], env.fogLinear[1], env.fogLinear[2]);
      if (fog.isFogExp2 === true) fog.density = env.fogDensity;
    }
    if (targets.sun) {
      const dist = targets.sunDistance === undefined ? 18 : readNumRange(targets.sunDistance, [1, 100], 'sunDistance', label + '.applyTo');
      const dir = env.sunDir;
      if (targets.sun.position && typeof targets.sun.position.set === 'function') targets.sun.position.set(dir[0] * dist, Math.max(dir[1], 0.08) * dist, dir[2] * dist);
      if (targets.sun.color && typeof targets.sun.color.setRGB === 'function') targets.sun.color.setRGB(env.sunLinear[0], env.sunLinear[1], env.sunLinear[2]);
      targets.sun.intensity = env.sunIntensity;
      if (targets.sun.target && typeof targets.sun.target.updateMatrixWorld === 'function') targets.sun.target.updateMatrixWorld();
    }
    if (targets.ambient) {
      const a = targets.ambient;
      if (a.isHemisphereLight === true) {
        if (a.color && typeof a.color.setRGB === 'function') a.color.setRGB(env.ambientSkyLinear[0], env.ambientSkyLinear[1], env.ambientSkyLinear[2]);
        if (a.groundColor && typeof a.groundColor.setRGB === 'function') a.groundColor.setRGB(env.ambientGroundLinear[0], env.ambientGroundLinear[1], env.ambientGroundLinear[2]);
      } else if (a.color && typeof a.color.setRGB === 'function') {
        a.color.setRGB(env.ambientSkyLinear[0], env.ambientSkyLinear[1], env.ambientSkyLinear[2]);
      }
      a.intensity = env.ambientIntensity;
    }
    if (Array.isArray(targets.torch)) applyEmissive(targets.torch, env.torchGlow);
    if (Array.isArray(targets.window)) applyEmissive(targets.window, env.windowGlow);
    if (targets.renderer && typeof targets.renderer.toneMappingExposure === 'number') {
      if (!exposureBase.has(targets.renderer)) exposureBase.set(targets.renderer, targets.renderer.toneMappingExposure);
      targets.renderer.toneMappingExposure = exposureBase.get(targets.renderer) * env.exposure * cur.exposureScale;
    }
    applied += 1;
    return env;
  }
  function getState() {
    return Object.freeze({
      name: state.name, preset: state.state, state: state.state, enabled: state.enabled, time: round4(state.time),
      autoCycle: state.autoCycle, transitioning: state.transitioning, blend: round4(state.blend), from: state.from, to: state.to,
      transitionSec: cur.transitionSec, holdSec: cur.holdSec, exposureScale: cur.exposureScale,
      environment: currentEnv,
    });
  }
  function getStats() {
    return Object.freeze({
      updates, transitions, applied, drawCallsAdded: 0, lightsAdded: 0, textures: 0, textureMemoryMB: 0, exposedRenderers: exposureBase.size, disposed,
    });
  }
  const setters = {
    setTransitionSec(v) { if (!isFiniteNum(v)) return false; cur.transitionSec = clamp(v, WEATHER_CYCLE_RANGES.transitionSec[0], WEATHER_CYCLE_RANGES.transitionSec[1]); return true; },
    setHoldSec(v) { if (!isFiniteNum(v)) return false; cur.holdSec = clamp(v, WEATHER_CYCLE_RANGES.holdSec[0], WEATHER_CYCLE_RANGES.holdSec[1]); if (state.autoCycle) sampleAuto(); return true; },
    setExposureScale(v) { if (!isFiniteNum(v)) return false; cur.exposureScale = clamp(v, WEATHER_CYCLE_RANGES.exposureScale[0], WEATHER_CYCLE_RANGES.exposureScale[1]); return true; },
    setAutoCycle(flag) {
      if (typeof flag !== 'boolean') return false;
      state.autoCycle = flag;
      if (flag) { transition = null; state.transitioning = false; sampleAuto(); }
      return true;
    },
    setEnabled(flag) { if (typeof flag !== 'boolean') return false; state.enabled = flag; return true; },
  };
  function dispose() {
    if (disposed) return report;
    disposed = true; state.enabled = false; transition = null; state.transitioning = false;
    const exposed = exposureBase.size;
    emissiveBase.clear(); exposureBase.clear();
    report = Object.freeze({ disposed: true, kind: 'weather_cycle', exposedRenderers: exposed, textures: 0, drawCallsAdded: 0, errors: 0, updates, transitions });
    return report;
  }
  return {
    kind: 'weather_cycle', name: o.name, options: o,
    setState, update, seek, applyTo, getEnvironment() { return currentEnv; }, getState, getStats,
    ...setters, dispose,
    get stats() { return getStats(); },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② CharacterBuffAuraRimV49 — 발밑 회전 룬 링 + 1드로우콜 프레넬 실루엣 오라
   ════════════════════════════════════════════════════════════════════════ */
const RAW_BUFF_AURA_PRESETS = {
  legendary: {
    rimPower: 2.8, rimIntensity: 0.62, rimColor: '#ffd27a',
    ringOpacity: 0.55, ringColor: '#ffca6e', ringRadius: 1.05, innerRadius: 0.62, outerRadius: 0.94, runeCount: 12,
    rotSpeed: 0.55, counterSpin: 0.6, pulseSpeed: 2.2, pulseDepth: 0.22, ringThickness: 0.035, glyphDensity: 0.46, seed: 0,
  },
  buff: {
    rimPower: 2.3, rimIntensity: 0.46, rimColor: '#8fe6ff',
    ringOpacity: 0.48, ringColor: '#7fdcff', ringRadius: 0.98, innerRadius: 0.58, outerRadius: 0.9, runeCount: 10,
    rotSpeed: 0.7, counterSpin: 0.8, pulseSpeed: 2.8, pulseDepth: 0.18, ringThickness: 0.03, glyphDensity: 0.42, seed: 1,
  },
  enrage: {
    rimPower: 3.1, rimIntensity: 0.84, rimColor: '#ff5f4a',
    ringOpacity: 0.68, ringColor: '#ff5340', ringRadius: 1.18, innerRadius: 0.68, outerRadius: 0.96, runeCount: 14,
    rotSpeed: 1.05, counterSpin: 1.2, pulseSpeed: 4.2, pulseDepth: 0.34, ringThickness: 0.042, glyphDensity: 0.5, seed: 2,
  },
};
/** 프리셋 3종 — legendary(전설 장비 · 기본) · buff(버프) · enrage(보스 광폭화). */
export const BUFF_AURA_PRESETS = Object.freeze(Object.fromEntries(
  Object.entries(RAW_BUFF_AURA_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))]),
));
export const BUFF_AURA_DEFAULTS = Object.freeze(Object.assign({ preset: 'legendary', name: 'v49_buff_aura_rim' }, BUFF_AURA_PRESETS.legendary));
export const BUFF_AURA_RANGES = Object.freeze({
  rimPower: Object.freeze([1.2, 5]), rimIntensity: Object.freeze([0, 1.5]), ringOpacity: Object.freeze([0, 1]),
  ringRadius: Object.freeze([0.4, 2.5]), innerRadius: Object.freeze([0.2, 0.95]), outerRadius: Object.freeze([0.5, 1.0]),
  runeCount: Object.freeze([4, 24]), rotSpeed: Object.freeze([-4, 4]), counterSpin: Object.freeze([-2, 2]),
  pulseSpeed: Object.freeze([0, 10]), pulseDepth: Object.freeze([0, 0.8]), ringThickness: Object.freeze([0.005, 0.08]),
  glyphDensity: Object.freeze([0.1, 0.8]), seed: Object.freeze([-100, 100]),
});
export const BUFF_AURA_OPTION_KEYS = Object.freeze([
  'preset', 'rimPower', 'rimIntensity', 'rimColor', 'ringOpacity', 'ringColor', 'ringRadius', 'innerRadius', 'outerRadius',
  'runeCount', 'rotSpeed', 'counterSpin', 'pulseSpeed', 'pulseDepth', 'ringThickness', 'glyphDensity', 'seed', 'name',
]);
export const AURA_RIM_UNIFORM_NAMES = Object.freeze(['uAuraTime', 'uAuraRimA', 'uAuraRimColor']);
export const AURA_RING_UNIFORM_NAMES = Object.freeze(['uAuraTime', 'uAuraRingA', 'uAuraRingB', 'uAuraRingC', 'uAuraRingColor']);
export const AURA_ALL_UNIFORM_NAMES = Object.freeze([
  'uAuraTime', 'uAuraRimA', 'uAuraRimColor', 'uAuraRingA', 'uAuraRingB', 'uAuraRingC', 'uAuraRingColor',
]);
export const AURA_RIM_PATCH_KEY = 'v49_buff_aura_rim_v1';
export const AURA_RIM_PROGRAM_KEY = 'v49-buff-aura-rim-1';
export const AURA_RING_PROGRAM_KEY = 'v49-buff-aura-ring-1';

const AURA_RIM_PARS = [
  'uniform float uAuraTime;',
  'uniform vec4 uAuraRimA;', // (rimPower, rimIntensity, enabled, time)
  'uniform vec4 uAuraRimColor;', // (linear rgb, 1)
].join('\n');
const AURA_RIM_BODY = [
  '{',
  '  float v49AuraNdv = clamp( dot( normalize( normal ), normalize( vViewPosition ) ), 0.0, 1.0 );',
  '  float v49AuraRim = pow( 1.0 - v49AuraNdv, max( uAuraRimA.x, 0.1 ) );',
  '  v49AuraRim = v49AuraRim * v49AuraRim;',
  '  totalEmissiveRadiance += uAuraRimColor.rgb * ( v49AuraRim * uAuraRimA.y * uAuraRimA.z );',
  '}',
].join('\n');
export const AURA_RIM_SHADER_SOURCES = Object.freeze({
  pars: AURA_RIM_PARS, body: AURA_RIM_BODY,
  anchorPars: '#include <common>', anchorBody: '#include <emissivemap_fragment>',
  patchKey: AURA_RIM_PATCH_KEY, programKey: AURA_RIM_PROGRAM_KEY,
});

export const AURA_RING_VERTEX_SHADER = [
  'varying vec2 vAuraUv;',
  'void main() {',
  '  vAuraUv = uv;',
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );',
  '}',
].join('\n');
export const AURA_RING_FRAGMENT_SHADER = [
  'uniform float uAuraTime;',
  'uniform vec4 uAuraRingA;', // (opacity, inner, outer, runeCount)
  'uniform vec4 uAuraRingB;', // (seed, rotSpeed, pulseDepth, pulseSpeed)
  'uniform vec4 uAuraRingC;', // (thickness, enabled, counterSpin, glyphDensity)
  'uniform vec4 uAuraRingColor;', // (linear rgb, 1)
  'varying vec2 vAuraUv;',
  'float v49AuraFract( float x ) { return x - floor( x ); }',
  'float v49AuraHash( vec2 p ) { return v49AuraFract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453123 ); }',
  'float v49AuraBand( float r, float c, float hw ) { return 1.0 - smoothstep( hw, hw * 2.0, abs( r - c ) ); }',
  'float v49AuraGlyphLayer( vec2 p, float rot, float inner, float outer, float thick, float count, float seed, float glyphDensity ) {',
  '  float c = cos( rot ); float s = sin( rot );',
  '  vec2 q = vec2( c * p.x - s * p.y, s * p.x + c * p.y );',
  '  float r = length( q );',
  '  float a01 = atan( q.y, q.x ) / 6.2831853 + 0.5;',
  '  float ringOuter = v49AuraBand( r, outer, thick );',
  '  float ringInner = v49AuraBand( r, inner, thick * 0.7 );',
  '  float gx01 = a01 * count;',
  '  float sector = floor( gx01 );',
  '  float fx = v49AuraFract( gx01 );',
  '  float gy01 = clamp( ( r - inner ) / max( outer - inner, 0.001 ), 0.0, 1.0 );',
  '  float cellX = floor( fx * 3.0 ); float cellY = floor( gy01 * 3.0 );',
  '  float h = v49AuraHash( vec2( sector * 7.13 + seed * 3.7, cellX * 11.31 + cellY * 5.17 + sector * 1.9 ) );',
  '  vec2 cell = vec2( v49AuraFract( fx * 3.0 ) - 0.5, v49AuraFract( gy01 * 3.0 ) - 0.5 );',
  '  float sq = 1.0 - smoothstep( 0.22, 0.33, max( abs( cell.x ), abs( cell.y ) ) );',
  '  float bandZone = smoothstep( inner + 0.04, inner + 0.075, r ) * ( 1.0 - smoothstep( outer - 0.085, outer - 0.05, r ) );',
  '  float sectorGap = smoothstep( 0.05, 0.11, fx ) * ( 1.0 - smoothstep( 0.89, 0.95, fx ) );',
  '  float glyph = bandZone * sectorGap * step( 1.0 - glyphDensity, h ) * sq;',
  '  return max( max( ringOuter, ringInner * 0.82 ), glyph );',
  '}',
  'void main() {',
  '  vec2 p = vAuraUv * 2.0 - 1.0;',
  '  float r = length( p );',
  '  if ( r > 1.0 ) discard;',
  '  float t = uAuraTime;',
  '  float rot = t * uAuraRingB.y;',
  '  float spin = -t * uAuraRingB.y * uAuraRingC.z;',
  '  float glyph = v49AuraGlyphLayer( p, rot, uAuraRingA.y, uAuraRingA.z, max( uAuraRingC.x, 0.004 ), uAuraRingA.w, uAuraRingB.x, uAuraRingC.w );',
  '  float c2 = cos( spin ); float s2 = sin( spin );',
  '  vec2 q2 = vec2( c2 * p.x - s2 * p.y, s2 * p.x + c2 * p.y );',
  '  float r2 = length( q2 );',
  '  float a2 = atan( q2.y, q2.x ) / 6.2831853 + 0.5;',
  '  float dash = step( 0.5, v49AuraFract( a2 * uAuraRingA.w * 2.0 + uAuraRingB.x * 0.37 ) );',
  '  float innerDash = v49AuraBand( r2, uAuraRingA.y * 0.68, max( uAuraRingC.x, 0.004 ) * 0.9 ) * dash * 0.6;',
  '  float shape = max( glyph, innerDash );',
  '  float pulse = 1.0 - uAuraRingB.z + uAuraRingB.z * ( 0.5 + 0.5 * sin( t * uAuraRingB.w + uAuraRingB.x * 2.1 ) );',
  '  float act = uAuraRingC.y > 0.5 ? 1.0 : 0.0;',
  '  float alpha = clamp( shape * uAuraRingA.x * pulse * act, 0.0, 1.0 );',
  '  if ( alpha < 0.004 ) discard;',
  '  gl_FragColor = vec4( uAuraRingColor.rgb, alpha );',
  '}',
].join('\n');
export const AURA_RING_SHADER_SOURCES = Object.freeze({
  vertex: AURA_RING_VERTEX_SHADER, fragment: AURA_RING_FRAGMENT_SHADER, programKey: AURA_RING_PROGRAM_KEY,
});

/** ② 옵션 정규화 — fail-closed. */
export function normalizeBuffAuraOptions(opts) {
  const label = 'buffAura';
  const input = assertOptionKeys(opts, BUFF_AURA_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? BUFF_AURA_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(BUFF_AURA_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = BUFF_AURA_PRESETS[presetName];
  const o = { preset: presetName };
  for (const k of Object.keys(BUFF_AURA_RANGES)) {
    const base = preset[k] === undefined ? BUFF_AURA_DEFAULTS[k] : preset[k];
    const v = input[k] === undefined ? base : input[k];
    o[k] = (k === 'runeCount') ? readIntRange(v, BUFF_AURA_RANGES[k], k, label) : readNumRange(v, BUFF_AURA_RANGES[k], k, label);
  }
  o.rimColor = input.rimColor === undefined ? preset.rimColor : readHexColor(input.rimColor, 'rimColor', label);
  o.ringColor = input.ringColor === undefined ? preset.ringColor : readHexColor(input.ringColor, 'ringColor', label);
  o.name = readName(input.name, BUFF_AURA_DEFAULTS.name, label);
  if (!(o.innerRadius < o.outerRadius)) throw new RangeError(label + ': innerRadius 는 outerRadius 보다 작아야 합니다');
  if (!(o.outerRadius <= 1)) throw new RangeError(label + ': outerRadius 는 1 이하여야 합니다');
  return Object.freeze(o);
}

/** `#include <common>` 뒤 uniform 3 선언 · `#include <emissivemap_fragment>` 뒤 제곱 프레넬 실루엣 림 가산 주입(멱등 · 앵커 정확히 1개). */
export function injectAuraRimFragment(src) {
  if (typeof src !== 'string' || !src.length) throw new TypeError('injectAuraRimFragment: fragment shader 문자열이 필요합니다');
  if (src.indexOf('uAuraRimA') >= 0) return src;
  const anchorPars = '#include <common>';
  const anchorBody = '#include <emissivemap_fragment>';
  if (src.split(anchorPars).length - 1 !== 1) throw new Error('injectAuraRimFragment: ' + anchorPars + ' 앵커를 정확히 1개 찾지 못했습니다 (count=' + (src.split(anchorPars).length - 1) + ')');
  if (src.split(anchorBody).length - 1 !== 1) throw new Error('injectAuraRimFragment: ' + anchorBody + ' 앵커를 정확히 1개 찾지 못했습니다 (count=' + (src.split(anchorBody).length - 1) + ')');
  let out = src.replace(anchorPars, anchorPars + '\n' + AURA_RIM_PARS);
  out = out.replace(anchorBody, anchorBody + '\n' + AURA_RIM_BODY);
  return out;
}

/* ── ② CPU 미러 ── */
/** 오라 맥동(0..1) — 셰이더 pulse 와 같은 식. */
export function buffAuraPulseCPU(time, opt) {
  const t = isFiniteNum(time) ? time : 0;
  const depth = isFiniteNum(opt && opt.pulseDepth) ? clamp(opt.pulseDepth, 0, 1) : 0;
  const speed = isFiniteNum(opt && opt.pulseSpeed) ? opt.pulseSpeed : 0;
  const seed = isFiniteNum(opt && opt.seed) ? opt.seed : 0;
  return 1 - depth + depth * (0.5 + 0.5 * Math.sin(t * speed + seed * 2.1));
}
/** 제곱 프레넬 실루엣 세기 — 셰이더 림 식과 같은 식. */
export function buffAuraFresnelCPU(ndv, opt, time) {
  const n = clamp(isFiniteNum(ndv) ? ndv : 0, 0, 1);
  const power = Math.max(opt && isFiniteNum(opt.rimPower) ? opt.rimPower : 2.8, 0.1);
  const r = Math.pow(1 - n, power);
  return r * r * (opt && isFiniteNum(opt.rimIntensity) ? opt.rimIntensity : 0) * buffAuraPulseCPU(time, opt);
}
/** 룬 링 회전각(rad) · 역회전 점선 링 각(rad). */
export function buffAuraRingRotCPU(time, opt, counter) {
  const t = isFiniteNum(time) ? time : 0;
  const speed = opt && isFiniteNum(opt.rotSpeed) ? opt.rotSpeed : 0;
  const cs = opt && isFiniteNum(opt.counterSpin) ? opt.counterSpin : 0;
  return counter === true ? -t * speed * cs : t * speed;
}
/** 룬 링 알파 CPU 미러 — 반지름 r(0..1) · 각 angleRad · 시점 time. 셰이더와 같은 절차 룬 식. */
export function buffAuraRingSampleCPU(r, angleRad, time, opt) {
  const rr = clamp(isFiniteNum(r) ? r : 0, 0, 2);
  const a = isFiniteNum(angleRad) ? angleRad : 0;
  const t = isFiniteNum(time) ? time : 0;
  const inner = opt.innerRadius; const outer = opt.outerRadius; const thick = Math.max(opt.ringThickness, 0.004);
  const count = opt.runeCount; const seed = opt.seed; const density = opt.glyphDensity;
  const hash = (x, y) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453123);
  const band = (rad, c, hw) => 1 - sstep(hw, hw * 2, Math.abs(rad - c));
  // 외곽 룬 레이어(회전 rot)
  const rot = buffAuraRingRotCPU(t, opt, false);
  const ang = a - rot;
  const a01 = ((ang / TAU) % 1 + 1) % 1;
  const ringOuter = band(rr, outer, thick);
  const ringInner = band(rr, inner, thick * 0.7);
  const fx = fract(a01 * count);
  const sector = Math.floor(a01 * count);
  const gy01 = clamp((rr - inner) / Math.max(outer - inner, 0.001), 0, 1);
  const cellX = Math.floor(fx * 3); const cellY = Math.floor(gy01 * 3);
  const h = hash(sector * 7.13 + seed * 3.7, cellX * 11.31 + cellY * 5.17 + sector * 1.9);
  const cell = [fract(fx * 3) - 0.5, fract(gy01 * 3) - 0.5];
  const sq = 1 - sstep(0.22, 0.33, Math.max(Math.abs(cell[0]), Math.abs(cell[1])));
  const bandZone = sstep(inner + 0.04, inner + 0.075, rr) * (1 - sstep(outer - 0.085, outer - 0.05, rr));
  const sectorGap = sstep(0.05, 0.11, fx) * (1 - sstep(0.89, 0.95, fx));
  const glyph = bandZone * sectorGap * (1 - density <= h ? 1 : 0) * sq;
  // 내곽 역회전 점선 링
  const spin = buffAuraRingRotCPU(t, opt, true);
  const a2 = (((a - spin) / TAU) % 1 + 1) % 1;
  const dash = fract(a2 * count * 2 + seed * 0.37) >= 0.5 ? 1 : 0;
  const innerDash = band(rr, inner * 0.68, thick * 0.9) * dash * 0.6;
  const shape = Math.max(Math.max(ringOuter, ringInner * 0.82), glyph, innerDash);
  const pulse = buffAuraPulseCPU(t, opt);
  const alpha = clamp(shape * opt.ringOpacity * pulse, 0, 1);
  return Object.freeze({
    ringOuter: round4(ringOuter), ringInner: round4(ringInner), glyph: round4(glyph), innerDash: round4(innerDash),
    shape: round4(shape), pulse: round4(pulse), alpha: round4(alpha),
  });
}

/* ── ② 생성기 ── */
export function createBuffAuraRim(THREE, opts) {
  const label = 'darkchoco_weather_aura_prewarm_v49.createBuffAuraRim';
  assertThree(THREE, ['Vector4', 'ShaderMaterial', 'PlaneGeometry', 'Mesh', 'MeshStandardMaterial'], label);
  const o = normalizeBuffAuraOptions(opts);
  const cur = Object.assign({}, o);
  const U = {
    uAuraTime: { value: 0 },
    uAuraRimA: { value: new THREE.Vector4(cur.rimPower, cur.rimIntensity, 1, 0) },
    uAuraRimColor: { value: new THREE.Vector4(...hexToLinear(cur.rimColor), 1) },
    uAuraRingA: { value: new THREE.Vector4(cur.ringOpacity, cur.innerRadius, cur.outerRadius, cur.runeCount) },
    uAuraRingB: { value: new THREE.Vector4(cur.seed, cur.rotSpeed, cur.pulseDepth, cur.pulseSpeed) },
    uAuraRingC: { value: new THREE.Vector4(cur.ringThickness, 1, cur.counterSpin, cur.glyphDensity) },
    uAuraRingColor: { value: new THREE.Vector4(...hexToLinear(cur.ringColor), 1) },
  };
  const state = { preset: cur.preset, enabled: true, time: 0, name: cur.name };
  const kit = createPatchKit({
    shaderFlag: '__v49AuraRimPatch', patchKey: AURA_RIM_PATCH_KEY, uniformNames: AURA_RIM_UNIFORM_NAMES, uniforms: U,
    injectVertex: (src) => src, injectFragment: injectAuraRimFragment,
  });
  let ringGeometry = null;
  let ringMaterial = null;
  const rings = new Set();
  let updates = 0;
  let ringCreates = 0;
  let disposed = false;
  let report = null;

  function syncUniforms() {
    U.uAuraTime.value = state.time;
    U.uAuraRimA.value.set(cur.rimPower, cur.rimIntensity, state.enabled ? 1 : 0, state.time);
    U.uAuraRingA.value.set(cur.ringOpacity, cur.innerRadius, cur.outerRadius, cur.runeCount);
    U.uAuraRingB.value.set(cur.seed, cur.rotSpeed, cur.pulseDepth, cur.pulseSpeed);
    U.uAuraRingC.value.set(cur.ringThickness, state.enabled ? 1 : 0, cur.counterSpin, cur.glyphDensity);
  }
  syncUniforms();

  function ensureRingMaterial() {
    if (ringMaterial) return ringMaterial;
    ringGeometry = new THREE.PlaneGeometry(1, 1);
    ringMaterial = new THREE.ShaderMaterial({
      name: 'v49_buff_aura_ring_mat', uniforms: U,
      vertexShader: AURA_RING_VERTEX_SHADER, fragmentShader: AURA_RING_FRAGMENT_SHADER,
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    });
    return ringMaterial;
  }
  function createRuneRing(ringOpts) {
    if (disposed) return null;
    const ro = ringOpts === undefined || ringOpts === null ? {} : assertOptionKeys(ringOpts, ['radius', 'footY', 'renderOrder'], label + '.createRuneRing');
    const radius = ro.radius === undefined ? cur.ringRadius : readNumRange(ro.radius, BUFF_AURA_RANGES.ringRadius, 'radius', label + '.createRuneRing');
    const mat = ensureRingMaterial();
    const mesh = new THREE.Mesh(ringGeometry, mat);
    mesh.name = 'v49_aura_rune_ring';
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.setScalar(radius);
    mesh.position.y = ro.footY === undefined ? 0.02 : ro.footY;
    mesh.renderOrder = ro.renderOrder === undefined ? 3 : ro.renderOrder;
    mesh.frustumCulled = false;
    mesh.castShadow = false; mesh.receiveShadow = false;
    rings.add(mesh); ringCreates += 1;
    return mesh;
  }
  function attachRuneRing(target, ringOpts) {
    if (disposed) return null;
    if (!target || target.isObject3D !== true || typeof target.add !== 'function') throw new TypeError(label + '.attachRuneRing: Object3D(target) 가 필요합니다');
    const mesh = createRuneRing(ringOpts);
    if (!mesh) return null;
    target.add(mesh);
    return mesh;
  }
  function detachRuneRing(targetOrRing) {
    if (!targetOrRing) return 0;
    let removed = 0;
    if (rings.has(targetOrRing)) {
      if (targetOrRing.parent && typeof targetOrRing.parent.remove === 'function') targetOrRing.parent.remove(targetOrRing);
      rings.delete(targetOrRing); removed += 1;
      return removed;
    }
    if (targetOrRing.isObject3D && typeof targetOrRing.remove === 'function') {
      for (const m of Array.from(rings)) {
        if (m.parent === targetOrRing) { targetOrRing.remove(m); rings.delete(m); removed += 1; }
      }
    }
    return removed;
  }
  function update(dt) {
    if (disposed) return null;
    const step = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
    if (step > 0) updates += 1;
    if (state.enabled) state.time += step;
    syncUniforms();
    return Object.freeze({
      time: round4(state.time), enabled: state.enabled, preset: state.preset,
      pulse: round4(buffAuraPulseCPU(state.time, cur)),
      rimIntensity: round4(cur.rimIntensity * buffAuraPulseCPU(state.time, cur)),
      ringRotation: round4(buffAuraRingRotCPU(state.time, cur, false)), ringCounterRotation: round4(buffAuraRingRotCPU(state.time, cur, true)),
      targets: kit.attachedCount, rings: rings.size,
    });
  }
  function seek(t) {
    if (!isFiniteNum(t) || t < 0) return false;
    state.time = t; syncUniforms();
    return true;
  }
  function applyPreset(name) {
    if (typeof name !== 'string' || !hasOwn(BUFF_AURA_PRESETS, name)) return false;
    const next = normalizeBuffAuraOptions(Object.assign({}, BUFF_AURA_PRESETS[name], { name: state.name }));
    Object.assign(cur, next);
    U.uAuraRimColor.value.set(...hexToLinear(next.rimColor), 1);
    U.uAuraRingColor.value.set(...hexToLinear(next.ringColor), 1);
    for (const m of rings) m.scale.setScalar(next.ringRadius);
    state.preset = name;
    syncUniforms();
    return true;
  }
  const setters = {
    setRimPower(v) { if (!isFiniteNum(v)) return false; cur.rimPower = clamp(v, BUFF_AURA_RANGES.rimPower[0], BUFF_AURA_RANGES.rimPower[1]); syncUniforms(); return true; },
    setRimIntensity(v) { if (!isFiniteNum(v)) return false; cur.rimIntensity = clamp(v, BUFF_AURA_RANGES.rimIntensity[0], BUFF_AURA_RANGES.rimIntensity[1]); syncUniforms(); return true; },
    setRimColor(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.rimColor = hex; U.uAuraRimColor.value.set(...hexToLinear(hex), 1); return true; },
    setRingOpacity(v) { if (!isFiniteNum(v)) return false; cur.ringOpacity = clamp(v, BUFF_AURA_RANGES.ringOpacity[0], BUFF_AURA_RANGES.ringOpacity[1]); syncUniforms(); return true; },
    setRingColor(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.ringColor = hex; U.uAuraRingColor.value.set(...hexToLinear(hex), 1); return true; },
    setRingRadius(v) { if (!isFiniteNum(v)) return false; cur.ringRadius = clamp(v, BUFF_AURA_RANGES.ringRadius[0], BUFF_AURA_RANGES.ringRadius[1]); for (const m of rings) m.scale.setScalar(cur.ringRadius); return true; },
    setRuneCount(v) { if (!isFiniteNum(v)) return false; const n = clamp(Math.round(v), BUFF_AURA_RANGES.runeCount[0], BUFF_AURA_RANGES.runeCount[1]); cur.runeCount = n; syncUniforms(); return true; },
    setRotSpeed(v) { if (!isFiniteNum(v)) return false; cur.rotSpeed = clamp(v, BUFF_AURA_RANGES.rotSpeed[0], BUFF_AURA_RANGES.rotSpeed[1]); syncUniforms(); return true; },
    setCounterSpin(v) { if (!isFiniteNum(v)) return false; cur.counterSpin = clamp(v, BUFF_AURA_RANGES.counterSpin[0], BUFF_AURA_RANGES.counterSpin[1]); syncUniforms(); return true; },
    setPulseSpeed(v) { if (!isFiniteNum(v)) return false; cur.pulseSpeed = clamp(v, BUFF_AURA_RANGES.pulseSpeed[0], BUFF_AURA_RANGES.pulseSpeed[1]); syncUniforms(); return true; },
    setPulseDepth(v) { if (!isFiniteNum(v)) return false; cur.pulseDepth = clamp(v, BUFF_AURA_RANGES.pulseDepth[0], BUFF_AURA_RANGES.pulseDepth[1]); syncUniforms(); return true; },
    setRingThickness(v) { if (!isFiniteNum(v)) return false; cur.ringThickness = clamp(v, BUFF_AURA_RANGES.ringThickness[0], BUFF_AURA_RANGES.ringThickness[1]); syncUniforms(); return true; },
    setGlyphDensity(v) { if (!isFiniteNum(v)) return false; cur.glyphDensity = clamp(v, BUFF_AURA_RANGES.glyphDensity[0], BUFF_AURA_RANGES.glyphDensity[1]); syncUniforms(); return true; },
    setEnabled(flag) { if (typeof flag !== 'boolean') return false; state.enabled = flag; syncUniforms(); return true; },
  };
  function getState() {
    return Object.freeze({
      name: state.name, preset: state.preset, enabled: state.enabled, time: round4(state.time),
      rimPower: cur.rimPower, rimIntensity: cur.rimIntensity, rimColor: cur.rimColor, ringOpacity: cur.ringOpacity, ringColor: cur.ringColor,
      ringRadius: cur.ringRadius, innerRadius: cur.innerRadius, outerRadius: cur.outerRadius, runeCount: cur.runeCount,
      rotSpeed: cur.rotSpeed, counterSpin: cur.counterSpin, pulseSpeed: cur.pulseSpeed, pulseDepth: cur.pulseDepth,
      ringThickness: cur.ringThickness, glyphDensity: cur.glyphDensity, seed: cur.seed,
      targets: kit.attachedCount, attachedMaterials: kit.attachedCount, rings: rings.size,
      ringRotation: round4(buffAuraRingRotCPU(state.time, cur, false)), pulse: round4(buffAuraPulseCPU(state.time, cur)),
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 0, ringDrawCalls: rings.size, lightsAdded: 0, textures: 0, geometries: ringGeometry ? 1 : 0, textureMemoryMB: 0,
      mappedUniforms: AURA_ALL_UNIFORM_NAMES.length, rimUniforms: AURA_RIM_UNIFORM_NAMES.length, ringUniforms: AURA_RING_UNIFORM_NAMES.length,
      attachedMaterials: kit.attachedCount, compiled: kit.compiledCount, rings: rings.size, ringCreates, updates, disposed,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let errors = 0;
    const mats = kit.attachedCount;
    const ringCount = rings.size;
    try { kit.removeAll(); } catch (e) { errors += 1; }
    for (const m of Array.from(rings)) {
      try { if (m.parent && typeof m.parent.remove === 'function') m.parent.remove(m); } catch (e) { errors += 1; }
    }
    rings.clear();
    try { if (ringGeometry && typeof ringGeometry.dispose === 'function') ringGeometry.dispose(); } catch (e) { errors += 1; }
    try { if (ringMaterial && typeof ringMaterial.dispose === 'function') ringMaterial.dispose(); } catch (e) { errors += 1; }
    ringGeometry = null; ringMaterial = null;
    state.enabled = false; U.uAuraRimA.value.y = 0; U.uAuraRimA.value.z = 0; U.uAuraRingC.value.y = 0;
    report = Object.freeze({ disposed: true, kind: 'buff_aura_rim', materials: mats, rings: ringCount, textures: 0, drawCallsAdded: 0, lightsAdded: 0, errors });
    return report;
  }
  return {
    kind: 'buff_aura_rim', name: o.name, options: o, uniforms: U,
    attach(target) { if (disposed) return 0; return kit.attach(target); },
    detach(target) { if (disposed) return 0; return kit.detach(target); },
    createRuneRing, attachRuneRing, detachRuneRing,
    setPreset: applyPreset, ...setters,
    update, seek, getState, getStats, dispose,
    get stats() { return getStats(); },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ③ MobileShaderPrewarmV49 — 프레임 분산형 셰이더 프리워밍 큐
   ════════════════════════════════════════════════════════════════════════ */
export const PREWARM_JOB_KINDS = Object.freeze(['material', 'object', 'callback']);
const RAW_PREWARM_PRESETS = {
  mobile: { budgetMs: 1.5, maxJobsPerFrame: 2, defaultCostMs: 1.2 },
  default: { budgetMs: 4.0, maxJobsPerFrame: 8, defaultCostMs: 2.0 },
  desktop: { budgetMs: 8.0, maxJobsPerFrame: 16, defaultCostMs: 2.0 },
};
export const PREWARM_PRESETS = Object.freeze(Object.fromEntries(
  Object.entries(RAW_PREWARM_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))]),
));
export const PREWARM_DEFAULTS = Object.freeze(Object.assign({ preset: 'default', maxJobs: 128, alpha: 0.35, seed: 0, name: 'v49_shader_prewarm' }, PREWARM_PRESETS.default));
export const PREWARM_RANGES = Object.freeze({
  budgetMs: Object.freeze([0.05, 50]), maxJobsPerFrame: Object.freeze([1, 64]), defaultCostMs: Object.freeze([0.01, 50]),
  maxJobs: Object.freeze([1, 512]), alpha: Object.freeze([0, 1]), seed: Object.freeze([-100, 100]),
});
export const PREWARM_OPTION_KEYS = Object.freeze(['preset', 'budgetMs', 'maxJobsPerFrame', 'defaultCostMs', 'maxJobs', 'alpha', 'seed', 'now', 'name']);
const PREWARM_JOB_KEYS = Object.freeze(['id', 'kind', 'material', 'root', 'camera', 'run', 'costMs', 'priority', 'beforeCompile']);
const PREWARM_COST_RANGE = Object.freeze([0.01, 100]);
const PREWARM_PRIORITY_RANGE = Object.freeze([-1000, 1000]);

/** ③ 옵션 정규화 — fail-closed. */
export function normalizePrewarmOptions(opts) {
  const label = 'prewarm';
  const input = assertOptionKeys(opts, PREWARM_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? PREWARM_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(PREWARM_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = PREWARM_PRESETS[presetName];
  const o = { preset: presetName };
  for (const k of ['budgetMs', 'maxJobsPerFrame', 'defaultCostMs', 'maxJobs', 'alpha', 'seed']) {
    const base = preset[k] === undefined ? PREWARM_DEFAULTS[k] : preset[k];
    const v = input[k] === undefined ? base : input[k];
    o[k] = (k === 'maxJobsPerFrame' || k === 'maxJobs') ? readIntRange(v, PREWARM_RANGES[k], k, label) : readNumRange(v, PREWARM_RANGES[k], k, label);
  }
  if (input.now !== undefined && input.now !== null && typeof input.now !== 'function') throw new TypeError(label + ': now 는 함수여야 합니다');
  o.now = typeof input.now === 'function' ? input.now : null;
  o.name = readName(input.name, PREWARM_DEFAULTS.name, label);
  return Object.freeze(o);
}

/** 지수 이동 평균 — prev 가 비유한이면 actual. */
export function prewarmEmaCPU(prev, actual, alpha) {
  const a = clamp(isFiniteNum(alpha) ? alpha : 0.35, 0, 1);
  const x = isFiniteNum(actual) ? Math.max(0, actual) : 0;
  if (!isFiniteNum(prev)) return x;
  return prev * (1 - a) + x * a;
}
/** 한 프레임에 예산 안에서 실행할 잡 수 — 비어있지 않으면 최소 1개(첫 잡이 예산을 넘어도 진행 보장). */
export function prewarmSelectBatchCPU(costs, budgetMs, maxJobsPerFrame) {
  const list = Array.isArray(costs) ? costs : [];
  const budget = isFiniteNum(budgetMs) ? Math.max(0, budgetMs) : 0;
  const cap = isInt(maxJobsPerFrame) && maxJobsPerFrame > 0 ? maxJobsPerFrame : 1;
  let used = 0; let count = 0;
  for (const raw of list) {
    if (count >= cap) break;
    const c = isFiniteNum(raw) && raw > 0 ? raw : 0;
    if (count === 0) { used += c; count = 1; continue; }
    if (used + c > budget + 1e-9) break;
    used += c; count += 1;
  }
  return Object.freeze({ count, usedMs: round4(used) });
}
/** 큐 비용 배열 → 프레임별 실행 계획 [{ frame, start, count, usedMs }] · 총 프레임 수. */
export function prewarmPlanCPU(costs, budgetMs, maxJobsPerFrame) {
  const list = Array.isArray(costs) ? costs : [];
  const frames = [];
  let i = 0;
  let guard = 0;
  while (i < list.length && guard < 4096) {
    guard += 1;
    const b = prewarmSelectBatchCPU(list.slice(i), budgetMs, maxJobsPerFrame);
    frames.push(Object.freeze({ frame: frames.length + 1, start: i, count: b.count, usedMs: b.usedMs }));
    i += b.count;
  }
  return Object.freeze({ frames: Object.freeze(frames), totalFrames: frames.length, totalJobs: list.length });
}

/* ── ③ 생성기 ── */
export function createShaderPrewarm(THREE, renderer, opts) {
  const label = 'darkchoco_weather_aura_prewarm_v49.createShaderPrewarm';
  assertThree(THREE, ['Scene', 'PerspectiveCamera', 'Mesh', 'PlaneGeometry', 'MeshBasicMaterial'], label);
  if (!renderer || typeof renderer.compile !== 'function') throw new TypeError(label + ': renderer.compile(scene, camera) 를 가진 렌더러가 필요합니다');
  const o = normalizePrewarmOptions(opts);
  const cur = Object.assign({}, o);
  const state = { name: cur.name, disposed: false, paused: false };
  const warmScene = new THREE.Scene();
  const warmCamera = new THREE.PerspectiveCamera(50, 1, 0.1, 10);
  warmCamera.position.set(0, 0, 2);
  const warmGeometry = new THREE.PlaneGeometry(1, 1);
  const warmBaseMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const warmMesh = new THREE.Mesh(warmGeometry, warmBaseMat);
  warmMesh.frustumCulled = false;
  warmScene.add(warmMesh);

  const jobs = new Map(); // id → record (대기 중 + 유한 완료 이력; maxJobs 상한)
  let completedOrder = []; // 완료(성공·실패)된 잡 id FIFO — 오래된 것부터 정리/참조 해제
  let queue = [];
  let seq = 0;
  let frames = 0;
  let framesWithWork = 0;
  let jobsAdded = 0;
  let jobsDone = 0;
  let failureCount = 0; // Keep cumulative failures separate from the bounded diagnostic log.
  let rejects = 0;
  let compileCalls = 0;
  let overflowRuns = 0;
  let lastFrameUsedMs = 0;
  let lastFrameJobs = 0;
  let lastFrameJobsIds = Object.freeze([]);
  let maxFrameUsedMs = 0;
  let totalMeasuredMs = 0;
  const errors = [];
  const history = [];
  const costEma = { material: null, object: null, callback: null };
  let report = null;

  function nowMs() {
    if (typeof cur.now !== 'function') return null;
    try { const v = cur.now(); return isFiniteNum(v) ? v : null; } catch (e) { return null; }
  }
  function sortQueue() {
    queue.sort((a, b) => (b.priority - a.priority) || (a.seq - b.seq));
  }
  function reject(reason) { rejects += 1; return Object.freeze({ ok: false, reason }); }
  // 완료된 잡 레코드의 중량 참조(재질·노드·카메라·콜백)를 즉시 놓아준다. isWarm/id 이력만 남긴다.
  function releaseJobRefs(job) {
    if (!job) return;
    job.beforeCompile = null; job.material = null; job.root = null; job.camera = null; job.run = null;
  }
  function evictOldestCompleted() {
    while (completedOrder.length > 0) {
      const id = completedOrder.shift();
      const j = jobs.get(id);
      if (j && j.done) { jobs.delete(id); return true; }
    }
    return false;
  }
  /** 완료된 잡 이력 정리 — 최근 keepLast 개만 남기고 오래된 완료 레코드를 제거한다(반환: 제거 수). */
  function pruneCompleted(keepLast) {
    const keep = isFiniteNum(keepLast) ? clamp(Math.floor(keepLast), 0, cur.maxJobs) : 0;
    let removed = 0;
    const survivors = [];
    for (let i = 0; i < completedOrder.length; i += 1) {
      const id = completedOrder[i];
      const j = jobs.get(id);
      if (!j || !j.done) continue;
      if (i < completedOrder.length - keep) { jobs.delete(id); removed += 1; } else survivors.push(id);
    }
    completedOrder = survivors;
    return removed;
  }

  function enqueue(spec) {
    if (state.disposed) return reject('disposed');
    if (!isPlainObject(spec)) throw new TypeError(label + '.enqueue: 잡 스펙 객체가 필요합니다');
    assertOptionKeys(spec, PREWARM_JOB_KEYS, label + '.enqueue');
    const id = spec.id;
    if (typeof id !== 'string' || !id.length || id.length > 64 || FORBIDDEN_KEYS.indexOf(id) >= 0) throw new TypeError(label + '.enqueue: id 는 1~64자 문자열이어야 합니다');
    if (jobs.has(id)) return reject('duplicate');
    if (queue.length >= cur.maxJobs) return reject('full');
    let kind = spec.kind;
    if (kind === undefined) {
      if (spec.material !== undefined) kind = 'material';
      else if (spec.root !== undefined) kind = 'object';
      else if (spec.run !== undefined) kind = 'callback';
      else throw new TypeError(label + '.enqueue: material · root · run 중 하나가 필요합니다');
    }
    if (PREWARM_JOB_KINDS.indexOf(kind) < 0) throw new TypeError(label + '.enqueue: 알 수 없는 kind ' + String(kind));
    if (kind === 'material' && (!spec.material || spec.material.isMaterial !== true)) throw new TypeError(label + '.enqueue: material 잡은 isMaterial 재질이 필요합니다');
    if (kind === 'object' && (!spec.root || spec.root.isObject3D !== true)) throw new TypeError(label + '.enqueue: object 잡은 Object3D(root) 가 필요합니다');
    if (kind === 'callback' && typeof spec.run !== 'function') throw new TypeError(label + '.enqueue: callback 잡은 run 함수가 필요합니다');
    if (kind === 'object' && spec.camera !== undefined && (!spec.camera || spec.camera.isCamera !== true)) throw new TypeError(label + '.enqueue: camera 는 Camera 여야 합니다');
    if (spec.beforeCompile !== undefined && (kind !== 'material' || typeof spec.beforeCompile !== 'function')) {
      throw new TypeError('beforeCompile requires a material job and a function');
    }
    const costMs = spec.costMs === undefined ? cur.defaultCostMs : readNumRange(spec.costMs, PREWARM_COST_RANGE, 'costMs', label + '.enqueue');
    const priority = spec.priority === undefined ? 0 : readNumRange(spec.priority, PREWARM_PRIORITY_RANGE, 'priority', label + '.enqueue');
    // 완료 이력이 상한을 채웠으면 오래된 완료 기록부터 FIFO 로 비워 새 잡을 받는다(층 전환 누적 방지).
    while (jobs.size >= cur.maxJobs && completedOrder.length > 0) {
      if (!evictOldestCompleted()) break;
    }
    if (jobs.size >= cur.maxJobs) return reject('full');
    const rec = {
      beforeCompile: spec.beforeCompile || null, outcome: 'pending',
      id, kind, material: spec.material || null, root: spec.root || null, camera: spec.camera || null, run: spec.run || null,
      estMs: costMs, priority, seq: seq++, done: false, attempts: 0, actualMs: null,
    };
    jobs.set(id, rec); queue.push(rec); sortQueue(); jobsAdded += 1;
    // Keep the individual result even when bounded error history is full.
    if (kind === 'material') return Object.freeze({ ok: true, id, kind, estMs: costMs, priority, verify: () => rec.outcome });
    return Object.freeze({ ok: true, id, kind, estMs: costMs, priority });
  }
  function enqueueMaterial(id, material, extra) {
    const ex = assertOptionKeys(extra, ['costMs', 'priority', 'beforeCompile'], label + '.enqueueMaterial');
    return enqueue(Object.assign({ id, kind: 'material', material }, ex));
  }
  function enqueueObject(id, root, camera, extra) {
    const ex = assertOptionKeys(extra, ['costMs', 'priority'], label + '.enqueueObject');
    if (camera && isPlainObject(camera) && camera.isCamera !== true) {
      // enqueueObject(id, root, { costMs, priority }) 호출도 허용
      return enqueue(Object.assign({ id, kind: 'object', root }, assertOptionKeys(camera, ['costMs', 'priority'], label + '.enqueueObject')));
    }
    return enqueue(Object.assign({ id, kind: 'object', root, camera: camera || undefined }, ex));
  }
  function enqueueCallback(id, fn, extra) {
    const ex = assertOptionKeys(extra, ['costMs', 'priority'], label + '.enqueueCallback');
    return enqueue(Object.assign({ id, kind: 'callback', run: fn }, ex));
  }

  function compileJob(job) {
    if (job.kind === 'material') {
      if (job.beforeCompile && (job.beforeCompile() !== true || job.outcome !== 'pending')) return false;
      const prev = warmMesh.material;
      warmMesh.material = job.material;
      try { compileCalls += 1; renderer.compile(warmScene, warmCamera); } finally { warmMesh.material = prev; }
      return;
    }
    if (job.kind === 'object') {
      compileCalls += 1;
      renderer.compile(job.root, job.camera || warmCamera);
      return;
    }
    job.run(Object.freeze({ THREE, renderer, frame: frames, id: job.id }));
  }
  // A hook may retire this job and reuse its ID before returning. Compare
  // record identity and publish only after the final external clock sample.
  let pumping = false, resetCount = 0;
  function ownsJob(job) {
    return !state.disposed && jobs.get(job.id) === job && job.outcome === 'pending';
  }
  function runOne(job) {
    job.attempts += 1;
    const t0 = nowMs();
    if (!ownsJob(job)) return null;
    let outcome, message;
    try {
      outcome = compileJob(job) === false ? 'stale' : 'done';
    } catch (e) {
      outcome = 'failed';
      try { message = String((e && e.message) || e).slice(0, 240); }
      catch { message = 'compile failed'; }
    }
    if (!ownsJob(job)) return null;
    const t1 = nowMs();
    if (!ownsJob(job)) return null;
    job.outcome = outcome;
    const failed = outcome !== 'done';
    if (outcome === 'failed') {
      failureCount += 1;
      if (errors.length < 64) {
        errors.push(Object.freeze({ id: job.id, kind: job.kind, message }));
      }
    }
    const measured = (t0 !== null && t1 !== null) ? Math.max(0, t1 - t0) : null;
    job.actualMs = measured;
    if (measured !== null) {
      totalMeasuredMs += measured;
      costEma[job.kind] = prewarmEmaCPU(costEma[job.kind] === null ? measured : costEma[job.kind], measured, cur.alpha);
    }
    job.done = true;
    jobsDone += failed ? 0 : 1;
    releaseJobRefs(job);
    completedOrder.push(job.id);
    queue = queue.filter((q) => q !== job);
    return !failed;
  }
  /** 대기 중인 잡 하나를 취소한다(층 전환 등에서 이전 큐 정리). 반환: 취소 여부. */
  function cancel(id) {
    const j = jobs.get(id);
    if (!j || j.done) return false;
    j.outcome = 'cancelled';
    jobs.delete(id);
    queue = queue.filter((q) => q !== j);
    releaseJobRefs(j);
    return true;
  }

  function idleFrame() {
    return Object.freeze({ frame: frames, ran: 0, usedMs: 0, budgetMs: cur.budgetMs,
      ids: Object.freeze([]), done: jobsDone, total: jobsAdded, remaining: queue.length,
      complete: queue.length === 0, ranOverBudget: false, measuredLastFrame: null });
  }
  function tickFrame() {
    if (pumping || state.disposed) return idleFrame();
    pumping = true;
    try { return runFrameBatch(); } finally { pumping = false; }
  }
  function runFrameBatch() {
    const generation = resetCount;
    frames += 1;
    let used = 0;
    let ran = 0;
    const ids = [];
    let frameErrors = 0;
    if (!state.disposed && !state.paused) {
      while (queue.length > 0 && ran < cur.maxJobsPerFrame) {
        const job = queue[0];
        if (ran > 0 && used + job.estMs > cur.budgetMs + 1e-9) break;
        if (ran === 0 && job.estMs > cur.budgetMs + 1e-9) overflowRuns += 1;
        const ok = runOne(job);
        if (ok === null) {
          if (state.disposed || resetCount !== generation) return idleFrame();
          break;
        }
        used += job.estMs; ran += 1; ids.push(job.id);
        if (!ok) frameErrors += 1;
      }
    }
    lastFrameUsedMs = round4(used); lastFrameJobs = ran; lastFrameJobsIds = Object.freeze(ids);
    if (ran > 0) framesWithWork += 1;
    if (used > maxFrameUsedMs) maxFrameUsedMs = round4(used);
    history.push(Object.freeze({ frame: frames, ran, usedMs: lastFrameUsedMs, ids: lastFrameJobsIds, errors: frameErrors }));
    while (history.length > 120) history.shift();
    return Object.freeze({
      frame: frames, ran, usedMs: lastFrameUsedMs, budgetMs: cur.budgetMs, ids: lastFrameJobsIds,
      done: jobsDone, total: jobsAdded, remaining: queue.length, complete: queue.length === 0,
      ranOverBudget: ran === 1 && lastFrameUsedMs > cur.budgetMs + 1e-9,
      measuredLastFrame: sumMeasured(ids),
    });
  }
  function sumMeasured(ids) {
    if (typeof cur.now !== 'function') return null;
    let s = 0; let any = false;
    for (const id of ids) { const j = jobs.get(id); if (j && j.actualMs !== null) { s += j.actualMs; any = true; } }
    return any ? round4(s) : null;
  }
  function drainAll() {
    if (pumping || state.disposed) {
      return Object.freeze({ ran: 0, done: jobsDone, errors: 0, complete: queue.length === 0 });
    }
    pumping = true;
    try {
      const generation = resetCount;
      let ran = 0, errs = 0;
      while (queue.length > 0) {
        const ok = runOne(queue[0]);
        if (ok === null) {
          if (resetCount !== generation) { ran = 0; errs = 0; }
          break;
        }
        ran += 1;
        if (!ok) errs += 1;
      }
      return Object.freeze({ ran, done: jobsDone, errors: errs, complete: queue.length === 0 });
    } finally { pumping = false; }
  }
  function retirePending() {
    for (const job of queue) {
      job.outcome = 'cancelled';
      releaseJobRefs(job);
    }
    queue = [];
  }
  function reset() {
    resetCount += 1;
    retirePending(); jobs.clear(); completedOrder = [];
    seq = 0; frames = 0; framesWithWork = 0; jobsAdded = 0; jobsDone = 0; failureCount = 0; rejects = 0; compileCalls = 0; overflowRuns = 0;
    lastFrameUsedMs = 0; lastFrameJobs = 0; lastFrameJobsIds = Object.freeze([]); maxFrameUsedMs = 0; totalMeasuredMs = 0;
    errors.length = 0; history.length = 0;
    costEma.material = null; costEma.object = null; costEma.callback = null;
    return true;
  }
  function getState() {
    const total = jobsAdded;
    const remaining = queue.length;
    return Object.freeze({
      name: state.name, preset: cur.preset, disposed: state.disposed, paused: state.paused,
      frames, total, done: jobsDone, remaining, progress: total === 0 ? 0 : round4(jobsDone / total),
      complete: total > 0 && remaining === 0, warm: remaining === 0 && jobsDone > 0,
      budgetMs: cur.budgetMs, maxJobsPerFrame: cur.maxJobsPerFrame, defaultCostMs: cur.defaultCostMs, maxJobs: cur.maxJobs,
      lastFrameUsedMs, lastFrameJobs, maxFrameUsedMs, overflowRuns, measured: typeof cur.now === 'function',
    });
  }
  function getStats() {
    return Object.freeze({
      frames, framesWithWork, jobs: jobs.size, jobsAdded, done: jobsDone, remaining: queue.length, rejects,
      compileCalls, errors: failureCount, overflowRuns, maxFrameUsedMs, lastFrameUsedMs, lastFrameJobs, totalMeasuredMs: round4(totalMeasuredMs),
      completed: completedOrder.length,
      costEma: Object.freeze({
        material: costEma.material === null ? null : round4(costEma.material),
        object: costEma.object === null ? null : round4(costEma.object),
        callback: costEma.callback === null ? null : round4(costEma.callback),
      }),
      budgetMs: cur.budgetMs, maxJobsPerFrame: cur.maxJobsPerFrame, defaultCostMs: cur.defaultCostMs, maxJobs: cur.maxJobs, disposed: state.disposed,
    });
  }
  const setters = {
    setBudgetMs(v) { if (!isFiniteNum(v)) return false; cur.budgetMs = clamp(v, PREWARM_RANGES.budgetMs[0], PREWARM_RANGES.budgetMs[1]); return true; },
    setMaxJobsPerFrame(v) { if (!isFiniteNum(v)) return false; cur.maxJobsPerFrame = clamp(Math.round(v), PREWARM_RANGES.maxJobsPerFrame[0], PREWARM_RANGES.maxJobsPerFrame[1]); return true; },
    setDefaultCostMs(v) { if (!isFiniteNum(v)) return false; cur.defaultCostMs = clamp(v, PREWARM_RANGES.defaultCostMs[0], PREWARM_RANGES.defaultCostMs[1]); return true; },
    setPaused(flag) { if (typeof flag !== 'boolean') return false; state.paused = flag; return true; },
  };
  function dispose() {
    if (state.disposed) return report;
    state.disposed = true; state.paused = true;
    let errs = failureCount;
    try { warmGeometry.dispose(); } catch (e) { errs += 1; }
    try { warmBaseMat.dispose(); } catch (e) { errs += 1; }
    retirePending();
    const seen = jobs.size; jobs.clear(); completedOrder = [];
    report = Object.freeze({
      disposed: true, kind: 'shader_prewarm', jobs: seen, jobsAdded, done: jobsDone, frames, compileCalls, errors: errs, history: history.length,
    });
    return report;
  }
  return {
    kind: 'shader_prewarm', name: o.name, options: o, renderer, warmScene, warmCamera,
    enqueue, enqueueMaterial, enqueueObject, enqueueCallback,
    tickFrame, update() { return tickFrame(); }, drainAll, reset, pruneCompleted, cancel, getState, getStats, dispose,
    ...setters,
    isWarm(id) { const j = jobs.get(id); return !!(j && j.done && j.outcome === 'done'); },
    pending() { return queue.length; },
    remaining() { return queue.length; },
    progress() { return jobsAdded === 0 ? 0 : jobsDone / jobsAdded; },
    getHistory() { return Object.freeze(history.slice()); },
    getErrors() { return Object.freeze(errors.slice()); },
    get stats() { return getStats(); },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   설명 핸들 (brief 이름 그대로 · 동결)
   ════════════════════════════════════════════════════════════════════════ */
export const DarkChocoWeatherCycleV49 = Object.freeze({
  id: 'DarkChocoWeatherCycleV49', create: createWeatherCycle,
  states: WEATHER_CYCLE_STATES, order: WEATHER_CYCLE_ORDER, defaults: WEATHER_CYCLE_DEFAULTS, ranges: WEATHER_CYCLE_RANGES,
  optionKeys: WEATHER_CYCLE_OPTION_KEYS, numericKeys: WEATHER_STATE_NUMERIC_KEYS, colorKeys: WEATHER_STATE_COLOR_KEYS,
});
export const CharacterBuffAuraRimV49 = Object.freeze({
  id: 'CharacterBuffAuraRimV49', create: createBuffAuraRim,
  presets: BUFF_AURA_PRESETS, defaults: BUFF_AURA_DEFAULTS, ranges: BUFF_AURA_RANGES, optionKeys: BUFF_AURA_OPTION_KEYS,
  rimUniformNames: AURA_RIM_UNIFORM_NAMES, ringUniformNames: AURA_RING_UNIFORM_NAMES, allUniformNames: AURA_ALL_UNIFORM_NAMES,
  rimShaderSources: AURA_RIM_SHADER_SOURCES, ringShaderSources: AURA_RING_SHADER_SOURCES,
  patchKey: AURA_RIM_PATCH_KEY, rimProgramKey: AURA_RIM_PROGRAM_KEY, ringProgramKey: AURA_RING_PROGRAM_KEY,
});
export const MobileShaderPrewarmV49 = Object.freeze({
  id: 'MobileShaderPrewarmV49', create: createShaderPrewarm,
  presets: PREWARM_PRESETS, defaults: PREWARM_DEFAULTS, ranges: PREWARM_RANGES, optionKeys: PREWARM_OPTION_KEYS, jobKinds: PREWARM_JOB_KINDS,
});

const DEFAULT_EXPORT = Object.freeze({
  MODULE_ID, MODULE_VERSION,
  WEATHER_CYCLE_STATES, WEATHER_CYCLE_ORDER, WEATHER_CYCLE_DEFAULTS, WEATHER_CYCLE_RANGES, WEATHER_CYCLE_OPTION_KEYS,
  WEATHER_STATE_NUMERIC_KEYS, WEATHER_STATE_COLOR_KEYS,
  BUFF_AURA_PRESETS, BUFF_AURA_DEFAULTS, BUFF_AURA_RANGES, BUFF_AURA_OPTION_KEYS,
  AURA_RIM_UNIFORM_NAMES, AURA_RING_UNIFORM_NAMES, AURA_ALL_UNIFORM_NAMES, AURA_RIM_SHADER_SOURCES, AURA_RING_SHADER_SOURCES,
  AURA_RING_VERTEX_SHADER, AURA_RING_FRAGMENT_SHADER, AURA_RIM_PATCH_KEY, AURA_RIM_PROGRAM_KEY, AURA_RING_PROGRAM_KEY,
  PREWARM_PRESETS, PREWARM_DEFAULTS, PREWARM_RANGES, PREWARM_OPTION_KEYS, PREWARM_JOB_KINDS,
  DarkChocoWeatherCycleV49, CharacterBuffAuraRimV49, MobileShaderPrewarmV49,
  createWeatherCycle, createBuffAuraRim, createShaderPrewarm,
  normalizeWeatherCycleOptions, normalizeBuffAuraOptions, normalizePrewarmOptions,
  weatherCycleEaseCPU, weatherCycleSunDirCPU, weatherCycleResolveStateCPU, weatherCycleBlendEnvCPU, weatherCycleAutoAtCPU, weatherCycleEnvAtCPU,
  injectAuraRimFragment, buffAuraPulseCPU, buffAuraFresnelCPU, buffAuraRingRotCPU, buffAuraRingSampleCPU,
  prewarmEmaCPU, prewarmSelectBatchCPU, prewarmPlanCPU,
});
export default DEFAULT_EXPORT;
