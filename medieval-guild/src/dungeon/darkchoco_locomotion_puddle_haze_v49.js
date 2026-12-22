// darkchoco_locomotion_puddle_haze_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.11 (차기 13탄)
//   「걷기→뛰기 가속 블렌딩 · 돌판 물웅덩이 반사 · 모닥불 열기 아지랑이+불티」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~12탄/모바일 파일 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(텍스처 메모리 추가 0MB) · Math.random 없음 · DOM 없음 · 결정론.
//  · ① 은 순수 수학 상태 머신(+ AnimationMixer / 커스텀 포즈 어댑터, 드로우콜 0 · 라이트 0 · 객체 생성 0)
//  · ② 는 MeshStandardMaterial / MeshPhysicalMaterial onBeforeCompile 인플레이스 패치 1드로우콜 (드로우콜 0 · 라이트 0 · RenderTarget 0)
//  · ③ 은 ShaderMaterial 팩토리 2종(아지랑이 빌보드 · 불티 Points) — 매니저가 쓰지 않는 한 드로우콜 0 · 라이트 0 · RenderTarget 0
//
//  ■ ① LocomotionAccelBlendV49 — createLocomotionBlend(THREE, opts) — 걷기→뛰기 S커브 가속 블렌딩 상태 머신
//    · 박지훈 님 요청「처음엔 걷다가 천천히 뛰어」구현.
//    · 조이스틱/이동 입력이 들어오면 먼저 walkHoldSec(기본 0.28s) 동안 «걷기(Walk) 속도·모션»으로 출발하고,
//      계속 밀고 있으면(입력 크기 ≥ minRunInput) 그때부터 «부드러운 S-커브»(smoothstep)로
//      뛰기(Run) 속도·모션으로 크로스페이드 전환한다. 저입력 구간(입력 < minRunInput)은 계속 걷기.
//    · 정지 시에도 짧은 감속 관성(decel · stopRampSec) — 뛰던 속도가 부드럽게 줄며 걷기 모션을 거쳐 정지.
//    · 방향 전환 시 은은한 상체 틸트/리닝 — 입력 방향의 요 레이트(deg/s)를 leanGain 으로 leanRoll(deg) 로 스무딩,
//      전진 피치(leanPitch)는 runBlend · 가속도에 비례.
//    · 순수 함수(CPU 미러): locomotionInputCPU · locomotionSmoothCurveCPU · locomotionWeightsCPU ·
//      locomotionTargetSpeedCPU · locomotionStepCPU · locomotionTurnLeanCPU · locomotionStrideCPU · locomotionPoseMixCPU.
//    · 상태: mode('idle'|'walk'|'run') · speed(m/s) · runBlend(0..1) · curve(S커브) · walkWeight · runWeight ·
//      idleWeight · phase(rad) · strideHz · holdTime · runEngaged · inputMag · yaw(rad) · leanRoll(deg) · leanPitch(deg).
//    · 어댑터:
//        - bindMixer(mixer, { walk, run, idle? }, { autoPlay, driveMixer, walkTimeScale, runTimeScale }) —
//          THREE.AnimationAction.setEffectiveWeight 로 크로스페이드 가중치(walkWeight/runWeight/idleWeight)를
//          적용하고 mixer.update(dt) 를 구동. 원래 가중치는 unbind/dispose 시 복원.
//        - bindPose(fn) — 커스텀 본 클립용 콜백: fn(state, dt) 를 매 update 뒤 호출(상태는 동결 스냅샷).
//    · 옵션(fail-closed): preset · walkSpeed · runSpeed · walkHoldSec · minRunInput · deadzone · walkAccel ·
//      runAccel · decel · runRampSec · stopRampSec · turnLeanDeg · leanGain · runPitchDeg · accelPitchDeg ·
//      leanSmooth · strideWalkHz · strideRunHz · walkSlowScale · headingResponse · name.
//    · 프리셋 default(기본 · 보행 1.55 → 질주 4.2 m/s · 0.28s 걷기 선행) · heavy(중갑 · 느린 가속 · 넓은 턴) ·
//      swift(경갑 · 빠른 가속 · 민첩).
//    · 런타임: update(dt, input) · reset() · bindMixer · unbindMixer · bindPose · unbindPose · setPreset ·
//      setWalkSpeed · setRunSpeed · setWalkHoldSec · setMinRunInput · setDeadzone · setRunRampSec · setStopRampSec ·
//      setDecel · setTurnLeanDeg · setLeanGain · setEnabled · getState · getStats · stats · dispose(멱등).
//    · 입력: { x, y }(조이스틱 · y 전방 · x 우측) | { x, z } | 스칼라 크기 | undefined/0 = 무입력.
//
//  ■ ② StonePuddleMicroV49 — createStonePuddles(THREE, opts) — 돌판·흙바닥 비 온 뒤 물웅덩이 (onBeforeCompile 1드로우콜)
//    · 비 온 뒤 고인 물웅덩이(Puddle)의 «매끈한 거울 스펙큘러 반사 + 프레넬 하늘 반사 + 가장자리 젖은 어두워짐(Porosity Wetting)» 을
//      MeshStandardMaterial / MeshPhysicalMaterial 의 onBeforeCompile 인플레이스 패치 1드로우콜로 입힌다
//      (텍스처 메모리 0MB · 지오메트리 0 · 라이트 0 · RenderTarget 0 · 추가 드로우콜 0).
//    · 웅덩이 지정 구역: addPuddle({ x, z, radius, seed }) 최대 8개 — 월드 XZ 평면의 원판(가장자리는 각도 3·5배음 사인으로 유기적 요철,
//      내부는 절차 노이즈 브레이크업). 정점에서 INSTANCING 반영 월드 위치 v49PWorld 를 varying 으로 넘겨
//      프래그먼트가 원판 마스크(puddle)와 젖은 띠(wet halo)를 계산한다.
//    · 프래그먼트 패치 순서:
//        `#include <color_fragment>` 뒤   : v49Pmask(월드) → puddle · wet 계산 → 젖은 곳 알베도 어두워짐(wetDarken) ·
//                                           웅덩이 안은 물색(waterTint)으로 치환.
//        `#include <roughnessmap_fragment>` 뒤 : wet → wetRoughness(부분 젖음 거칠기 감소) · puddle → puddleRoughness(매끈한 거울면).
//        `#include <normal_fragment_begin>` 뒤 : 웅덩이 안 노멀을 뷰 공간 «세계 위쪽»(viewMatrix*up)으로 94% 블렌드 → 매끈한 수면.
//        `#include <output_fragment>` 뒤   : 프레넬 하늘 반사 — 시선 각도(ndv)로 프레넬 F(fresnelBase~1, fresnelPower),
//                                           흔들리는 리플 법선으로 reflect(V) → 하늘 그라디언트(horizon→zenith) ·
//                                           태양 방향 글로즈(glintStrength·glintPower) 가산 → 물웅덩이에 반사 합성(선형 · 톤매핑 전).
//    · 프리셋 rainy(비 온 뒤 흐린 하늘 · 기본) · dusk(노을 하늘 반사) · moonlit(달빛 반사 · 강한 글로즈).
//    · 옵션(fail-closed): preset · puddleScale · edgeSoftness · edgeWobble · wetDarken · wetEdgeWidth · wetRoughness ·
//      puddleRoughness · reflectStrength · fresnelPower · fresnelBase · rippleAmp · rippleSpeed · skyZenith ·
//      skyHorizon · waterTint · tintStrength · glintStrength · glintPower · sunDir · name.
//    · 런타임: attach(material|mesh|group|scene) · detach(target) · createMaterial(params) · addPuddle · setPuddles ·
//      clearPuddles · setPreset · setReflectStrength · setFresnelPower · setFresnelBase · setEdgeSoftness · setEdgeWobble ·
//      setWetDarken · setWetRoughness · setPuddleRoughness · setRippleAmp · setRippleSpeed · setGlintStrength ·
//      setGlintPower · setSkyColors(zenith, horizon) · setWaterTint · setTintStrength · setSunDir · setPuddleScale ·
//      setWetEdgeWidth · setEnabled · update(dt) · seek(t) · getState · getStats · stats · dispose(멱등·원복).
//    · 순수 함수: normalizePuddleOptions · puddleHashCPU · puddleNoiseCPU · puddleMaskCPU · puddleFresnelCPU ·
//      puddleSkyCPU · puddleRippleNormalCPU · puddleShadeCPU · injectPuddleVertex · injectPuddleFragment.
//
//  ■ ③ CampfireHeatHazeV49 — createHeatHaze(THREE, opts) — 모닥불·대장간 화로·용암 열기 아지랑이 + 상승 불티(Ember)
//    · 《디아블로 2 레저렉션》 모닥불/화로 감성의 «절제된» 열기 이펙트 — 뭉툭한 안개등 글로우 금지. 텍스처 0 · RenderTarget 0 · 라이트 0.
//    · 매니저가 ShaderMaterial 팩토리 2종을 제공한다(지오메트리·메시·라이트는 만들지 않는다 — 드로우콜 0):
//        - createHazeMaterial(params?) : 투명 가산 빌보드용 ShaderMaterial. UV 세로로 흐르는 절차 FBM·사인 띠(streak)로
//          일렁이는 «열기 아지랑이» — 아래는 좁고 위로 갈수록 넓게 퍼지며(rad = 0.30+0.62y) 위로 갈수록 옅어진다(fadeTop).
//          riseSpeed 로 위로 흐르고 shimmerStrength·shimmerFreq·flickerSpeed 로 일렁임을 조절. 엷은 웜 화이트(hazeColor).
//        - createEmberMaterial(params?) : THREE.Points 용 ShaderMaterial. 정점 속성 aSeed(vec2) + position(분출구 기준 위치).
//          수명(ph = fract(time/life + seed.x))마다 위로 riseSpeed·life 만큼 상승, 좌우로 spread·turbulence 로 흔들리며
//          hot→cool 색으로 식는다. 점 크기는 원근 감쇠(260/-mv.z)와 수명 게이트, 깜빡임(flickerSpeed), 코어-소프트 원형 마스크.
//        - 두 머티리얼은 매니저의 같은 시간 uniform 을 공유한다(uHazeTime/uEmberTime 은 같은 객체).
//    · 프리셋 campfire(모닥불 · 기본) · forge(대장간 화로 · 빠르고 강한 아지랑이 + 짧은 수명 불티) ·
//      lava(용암 · 넓고 느린 아지랑이 + 길게 떠오르는 불티).
//    · 옵션(fail-closed): preset · riseSpeed · plumeRadius · plumeHeight · shimmerStrength · shimmerFreq · hazeOpacity ·
//      hazeColor · emberLife · emberSpeed · emberSpread · emberSize · emberTurbulence · emberOpacity · emberFlicker ·
//      emberColorHot · emberColorCool · seed · name.
//    · 런타임: createHazeMaterial · createEmberMaterial · setPreset · setRiseSpeed · setPlumeRadius · setPlumeHeight ·
//      setShimmerStrength · setShimmerFreq · setHazeOpacity · setHazeColor · setEmberLife · setEmberSpeed ·
//      setEmberSpread · setEmberSize · setEmberTurbulence · setEmberOpacity · setEmberFlicker · setEmberColors ·
//      setEnabled · update(dt≤0.25) · seek(t) · getState · getStats · stats · dispose(멱등 · 생성 머티리얼 dispose).
//    · 순수 함수: normalizeHazeOptions · hazeHashCPU · hazeNoiseCPU · hazeFbmCPU · hazeShimmerCPU · emberSeedCPU ·
//      emberParticleCPU · HAZE_VERTEX_SHADER · HAZE_FRAGMENT_SHADER · EMBER_VERTEX_SHADER · EMBER_FRAGMENT_SHADER.
//
//  · 생성 옵션·구조 입력은 fail-closed(알 수 없는 키 · 타입 · 범위 밖 → 예외), 런타임 입력은 무시/클램프.
//  · 검증: qa/test_darkchoco_v49_part13.js (Node · 실제 r147 three.min.js) · qa/lint_modules.py
//          qa/v49_part13_preview.html + qa/smoke_darkchoco_v49_part13.py (Playwright WebGL2 실렌더)
//  · 렌더 화면: ① 걷기→뛰기 가속 커브 & 본 포즈 비교 ② 돌판 물웅덩이 반사 ③ 모닥불 열기 아지랑이+불티 ④ 통합 마을 모퉁이
// ════════════════════════════════════════════════════════════════════════════

export const MODULE_ID = 'darkchoco_locomotion_puddle_haze_v49';
export const MODULE_VERSION = '49.11.0';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const fract = (x) => x - Math.floor(x);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/** a→b 구간 smoothstep(x). a === b 이면 계단. */
function sstep(a, b, x) {
  if (a === b) return x < a ? 0 : 1;
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function hexToLinear(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return [
    srgbToLinear(((n >> 16) & 255) / 255),
    srgbToLinear(((n >> 8) & 255) / 255),
    srgbToLinear((n & 255) / 255),
  ];
}
function vnorm(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 0];
}
function vdot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function vcross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function vlen(a) { return Math.hypot(a[0], a[1], a[2]); }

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
function readBool(v, name, label) {
  if (typeof v !== 'boolean') throw new TypeError(label + ': ' + name + ' 는 boolean 이어야 합니다');
  return v;
}
function readHexColor(v, name, label) {
  if (typeof v !== 'string' || !HEX_RE.test(v)) throw new TypeError(label + ': ' + name + ' 는 #RRGGBB 문자열이어야 합니다');
  return v;
}
function readVec3(v, name, label, allowZero) {
  let arr = null;
  if (Array.isArray(v) && v.length === 3 && v.every(isFiniteNum)) arr = [v[0], v[1], v[2]];
  else if (v && typeof v === 'object' && isFiniteNum(v.x) && isFiniteNum(v.y) && isFiniteNum(v.z)) arr = [v.x, v.y, v.z];
  if (!arr) throw new TypeError(label + ': ' + name + ' 는 유한한 수 3개 배열([x,y,z]) 이어야 합니다');
  const len = Math.hypot(arr[0], arr[1], arr[2]);
  if (!allowZero && !(len > 1e-8)) throw new RangeError(label + ': ' + name + ' 는 0 벡터일 수 없습니다');
  const inv = len > 1e-8 ? 1 / len : 0;
  return [arr[0] * inv, arr[1] * inv, arr[2] * inv];
}
function readName(v, fallback, label) {
  if (v === undefined) return fallback;
  if (typeof v !== 'string' || !v.length || v.length > 64) throw new TypeError(label + ': name 은 1~64자 문자열이어야 합니다');
  return v;
}
const MATERIAL_PARAM_KEYS = Object.freeze([
  'color', 'roughness', 'metalness', 'map', 'normalMap', 'normalScale', 'emissive', 'emissiveIntensity',
  'opacity', 'transparent', 'side', 'flatShading', 'vertexColors', 'envMapIntensity', 'aoMap', 'aoMapIntensity',
  'alphaTest', 'wireframe', 'name', 'userData', 'depthWrite', 'depthTest', 'toneMapped', 'fog', 'roughnessMap', 'metalnessMap',
]);
function assertMaterialParams(params, label) {
  if (params === undefined || params === null) return {};
  if (!isPlainObject(params)) throw new TypeError(label + ': createMaterial params 는 객체여야 합니다');
  for (const k of Object.keys(params)) {
    if (MATERIAL_PARAM_KEYS.indexOf(k) < 0) throw new TypeError(label + ': createMaterial 알 수 없는 파라미터 ' + k);
  }
  return params;
}
function wrapAngle(a) {
  let x = a;
  while (x > Math.PI) x -= TAU;
  while (x < -Math.PI) x += TAU;
  return x;
}

/* ════════════════════════════════════════════════════════════════════════
   공용 onBeforeCompile 패치 키트 — 머티리얼 인플레이스 패치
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
    mat.onBeforeCompile = function v49KitOnBeforeCompile(shader) {
      if (typeof prevOB === 'function') prevOB.call(this, shader);
      if (!shader) return;
      if (shader[cfg.shaderFlag] === patchId) return;
      shader[cfg.shaderFlag] = patchId;
      shader.vertexShader = cfg.injectVertex(shader.vertexShader);
      shader.fragmentShader = cfg.injectFragment(shader.fragmentShader);
      if (!shader.uniforms) shader.uniforms = {};
      for (const n of cfg.uniformNames) shader.uniforms[n] = cfg.uniforms[n];
      compileCount += 1;
    };
    mat.customProgramCacheKey = function v49KitCacheKey() {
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
   ■ ① LocomotionAccelBlendV49 — 걷기→뛰기 S커브 가속 블렌딩
   ════════════════════════════════════════════════════════════════════════ */
const RAW_LOCO_PRESETS = {
  default: {
    walkSpeed: 1.55, runSpeed: 4.2, walkHoldSec: 0.28, minRunInput: 0.55, deadzone: 0.12,
    walkAccel: 7.5, runAccel: 3.2, decel: 6.0, runRampSec: 0.62, stopRampSec: 0.22,
    turnLeanDeg: 7.0, leanGain: 0.022, runPitchDeg: 5.5, accelPitchDeg: 2.2, leanSmooth: 6.5,
    strideWalkHz: 1.35, strideRunHz: 2.35, walkSlowScale: 0.45, headingResponse: 14.0,
  },
  heavy: {
    walkSpeed: 1.3, runSpeed: 3.45, walkHoldSec: 0.34, minRunInput: 0.6, deadzone: 0.14,
    walkAccel: 6.0, runAccel: 2.3, decel: 4.6, runRampSec: 0.85, stopRampSec: 0.3,
    turnLeanDeg: 5.0, leanGain: 0.017, runPitchDeg: 4.5, accelPitchDeg: 1.8, leanSmooth: 4.8,
    strideWalkHz: 1.1, strideRunHz: 1.9, walkSlowScale: 0.5, headingResponse: 9.0,
  },
  swift: {
    walkSpeed: 1.75, runSpeed: 4.95, walkHoldSec: 0.2, minRunInput: 0.5, deadzone: 0.1,
    walkAccel: 9.5, runAccel: 4.4, decel: 8.0, runRampSec: 0.42, stopRampSec: 0.16,
    turnLeanDeg: 9.0, leanGain: 0.028, runPitchDeg: 7.0, accelPitchDeg: 2.6, leanSmooth: 8.0,
    strideWalkHz: 1.55, strideRunHz: 2.7, walkSlowScale: 0.4, headingResponse: 18.0,
  },
};
/** 프리셋 — default(기본) · heavy(중갑) · swift(경갑). */
export const LOCO_PRESETS = Object.freeze(Object.fromEntries(Object.entries(RAW_LOCO_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))])));
export const LOCO_DEFAULTS = Object.freeze(Object.assign({ preset: 'default', name: 'v49_locomotion_blend' }, LOCO_PRESETS.default));
export const LOCO_RANGES = Object.freeze({
  walkSpeed: Object.freeze([0.2, 6]), runSpeed: Object.freeze([0.5, 14]), walkHoldSec: Object.freeze([0, 2]),
  minRunInput: Object.freeze([0.05, 1]), deadzone: Object.freeze([0, 0.5]),
  walkAccel: Object.freeze([1, 40]), runAccel: Object.freeze([0.5, 20]), decel: Object.freeze([0.5, 40]),
  runRampSec: Object.freeze([0.08, 3]), stopRampSec: Object.freeze([0.05, 2]),
  turnLeanDeg: Object.freeze([0, 25]), leanGain: Object.freeze([0, 0.15]), runPitchDeg: Object.freeze([0, 20]),
  accelPitchDeg: Object.freeze([0, 10]), leanSmooth: Object.freeze([0.5, 30]),
  strideWalkHz: Object.freeze([0.3, 3]), strideRunHz: Object.freeze([0.5, 5]),
  walkSlowScale: Object.freeze([0.2, 1]), headingResponse: Object.freeze([1, 40]),
});
const LOCO_OPTION_KEYS = Object.freeze([
  'preset', 'walkSpeed', 'runSpeed', 'walkHoldSec', 'minRunInput', 'deadzone',
  'walkAccel', 'runAccel', 'decel', 'runRampSec', 'stopRampSec',
  'turnLeanDeg', 'leanGain', 'runPitchDeg', 'accelPitchDeg', 'leanSmooth',
  'strideWalkHz', 'strideRunHz', 'walkSlowScale', 'headingResponse', 'name',
]);

/** ① 옵션 정규화 — 알 수 없는 키·타입·범위 밖은 예외(fail-closed). */
export function normalizeLocomotionOptions(opts) {
  const label = 'locomotion';
  const input = assertOptionKeys(opts, LOCO_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? LOCO_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(LOCO_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = LOCO_PRESETS[presetName];
  const o = { preset: presetName };
  for (const k of Object.keys(LOCO_RANGES)) {
    const v = input[k] === undefined ? preset[k] : input[k];
    o[k] = readNumRange(v, LOCO_RANGES[k], k, label);
  }
  o.name = readName(input.name, LOCO_DEFAULTS.name, label);
  if (!(o.walkSpeed < o.runSpeed)) throw new RangeError(label + ': walkSpeed 는 runSpeed 보다 작아야 합니다');
  if (!(o.minRunInput > o.deadzone)) throw new RangeError(label + ': minRunInput 은 deadzone 보다 커야 합니다');
  if (!(o.strideWalkHz < o.strideRunHz)) throw new RangeError(label + ': strideWalkHz 는 strideRunHz 보다 작아야 합니다');
  if (!(o.runAccel < o.walkAccel)) throw new RangeError(label + ': runAccel 은 walkAccel 보다 작아야 합니다 (가속은 S커브로 완만하게)');
  return Object.freeze(o);
}

/* ── ① 순수 함수(CPU 미러) ── */
/** 입력 정규화 — {x,y} | {x,z} | 스칼라 | null → { x, y, mag } (방향 유지 · 크기 0..1 클램프). */
export function locomotionInputCPU(input) {
  if (input === undefined || input === null) return Object.freeze({ x: 0, y: 0, mag: 0 });
  if (isFiniteNum(input)) {
    const m = clamp(input, -1, 1);
    return Object.freeze({ x: 0, y: m, mag: Math.abs(m) });
  }
  if (typeof input !== 'object') return Object.freeze({ x: 0, y: 0, mag: 0 });
  let x = 0; let y = 0;
  if (isFiniteNum(input.x)) x = input.x;
  else if (isFiniteNum(input.strafe)) x = input.strafe;
  if (isFiniteNum(input.z)) y = input.z;
  else if (isFiniteNum(input.y)) y = input.y;
  x = clamp(x, -1, 1); y = clamp(y, -1, 1);
  let mag = Math.hypot(x, y);
  if (mag > 1) { x /= mag; y /= mag; mag = 1; }
  return Object.freeze({ x, y, mag });
}
/** 부드러운 S-커브(0..1 smoothstep) — 걷기→뛰기 속도·모션 블렌드 곡선. */
export function locomotionSmoothCurveCPU(t) {
  return sstep(0, 1, clamp(t, 0, 1));
}
/** 모션 가중치 — { curve, moveBlend, walkWeight, runWeight, idleWeight }. */
export function locomotionWeightsCPU(runBlend, speed, opt) {
  const curve = sstep(0, 1, clamp(runBlend, 0, 1));
  const moveBlend = clamp(speed / Math.max(opt.walkSpeed * 0.6, 0.01), 0, 1);
  return Object.freeze({
    curve: +curve.toFixed(6), moveBlend: +moveBlend.toFixed(6),
    walkWeight: +(moveBlend * (1 - curve)).toFixed(6), runWeight: +(moveBlend * curve).toFixed(6),
    idleWeight: +(1 - moveBlend).toFixed(6),
  });
}
/** 목표 속도 — 입력 크기·runEngaged·runBlend(→S커브)로 정해지는 현재 목표 이동 속도(m/s). */
export function locomotionTargetSpeedCPU(inputMag, runEngaged, runBlend, opt) {
  const mag = clamp(inputMag, 0, 1);
  if (!(mag > opt.deadzone)) return 0;
  const curve = sstep(0, 1, clamp(runBlend, 0, 1));
  const slow = lerp(opt.walkSlowScale, 1, sstep(opt.deadzone, Math.max(opt.minRunInput, opt.deadzone + 0.01), mag));
  const walk = opt.walkSpeed * slow;
  return runEngaged ? lerp(walk, opt.runSpeed, curve) : walk;
}
/** 요 레이트(deg/s)·속도 → 상체 틸트(deg) 클램프. */
export function locomotionTurnLeanCPU(yawRateDeg, speed, opt) {
  const speedFactor = clamp(speed / Math.max(opt.walkSpeed, 0.01), 0, 1.2);
  return clamp(yawRateDeg * opt.leanGain, -opt.turnLeanDeg, opt.turnLeanDeg) * speedFactor;
}
/** 보행 위상(rad) 전진 — 속도에 맞춘 보폭 주파수(발 미끄러짐 억제). */
export function locomotionStrideCPU(phase, speed, curve, dt, opt) {
  if (!(speed > 0.02)) return phase;
  const freq = lerp(opt.strideWalkHz, opt.strideRunHz, curve);
  const refSpeed = Math.max(lerp(opt.walkSpeed, opt.runSpeed, curve), 0.01);
  const scale = clamp(speed / refSpeed, 0.3, 1.25);
  let p = phase + TAU * freq * scale * dt;
  p %= TAU;
  if (p < 0) p += TAU;
  return p;
}
/** 포즈 배열 블렌드 — 걷기 포즈 a · 뛰기 포즈 b 를 S커브 t 로 섞는다. */
export function locomotionPoseMixCPU(a, b, t) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) throw new TypeError('locomotionPoseMixCPU: 같은 길이의 배열 2개가 필요합니다');
  const k = clamp(t, 0, 1);
  const out = new Array(a.length);
  for (let i = 0; i < a.length; i += 1) out[i] = a[i] + (b[i] - a[i]) * k;
  return out;
}
/** 순수 상태 스텝 — 평범한 상태 객체 st 를 제자리에서 갱신하고 반환한다(결정론 · 테스트/시뮬레이션용). */
export function locomotionStepCPU(st, dt, input, opt) {
  const step = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
  const inp = input && isFiniteNum(input.mag) && isFiniteNum(input.x) ? input : locomotionInputCPU(input);
  const mag = inp.mag;
  const moving = mag > opt.deadzone;
  const fast = mag >= opt.minRunInput;

  if (moving && fast) {
    st.holdTime += step;
    if (st.holdTime >= opt.walkHoldSec) st.runEngaged = true;
  } else {
    st.holdTime = 0;
    st.runEngaged = false;
  }

  let runBlend = isFiniteNum(st.runBlend) ? clamp(st.runBlend, 0, 1) : 0;
  if (st.runEngaged) {
    runBlend = Math.min(1, runBlend + step / Math.max(opt.runRampSec, 1e-4));
  } else {
    const rate = moving ? (1 / Math.max(opt.runRampSec, 1e-4)) : (1 / Math.max(opt.stopRampSec, 1e-4));
    runBlend = Math.max(0, runBlend - step * rate);
  }
  const curve = sstep(0, 1, runBlend);

  const slow = lerp(opt.walkSlowScale, 1, sstep(opt.deadzone, Math.max(opt.minRunInput, opt.deadzone + 0.01), mag));
  const target = moving ? lerp(opt.walkSpeed * slow, opt.runSpeed, curve) : 0;
  const prevSpeed = isFiniteNum(st.speed) ? st.speed : 0;
  let speed = prevSpeed;
  if (target > speed) {
    const accel = lerp(opt.walkAccel, opt.runAccel, curve);
    speed = Math.min(target, speed + accel * step);
  } else if (target < speed) {
    speed = Math.max(target, speed - opt.decel * step);
  }
  const accelNow = step > 1e-6 ? (speed - prevSpeed) / step : 0;

  let yaw = isFiniteNum(st.yaw) ? st.yaw : 0;
  let leanRoll = isFiniteNum(st.leanRoll) ? st.leanRoll : 0;
  let leanPitch = isFiniteNum(st.leanPitch) ? st.leanPitch : 0;
  const smoothK = 1 - Math.exp(-opt.leanSmooth * step);
  if (moving) {
    const desired = Math.atan2(inp.x, inp.y);
    const dyaw = wrapAngle(desired - yaw);
    const resp = clamp(step * opt.headingResponse, 0, 1);
    const yawRateDeg = step > 1e-6 ? (dyaw * resp / step) * (180 / Math.PI) : 0;
    yaw = wrapAngle(yaw + dyaw * resp);
    const leanTarget = locomotionTurnLeanCPU(yawRateDeg, speed, opt);
    leanRoll += (leanTarget - leanRoll) * smoothK;
  } else {
    leanRoll += (0 - leanRoll) * smoothK;
  }
  const pitchTarget = opt.runPitchDeg * curve + clamp(accelNow / Math.max(opt.runAccel, 0.01), -1, 1) * opt.accelPitchDeg * (moving ? 1 : 0.4);
  leanPitch += (pitchTarget - leanPitch) * smoothK;
  if (!moving && speed < 0.02) { leanRoll += (0 - leanRoll) * smoothK; leanPitch += (0 - leanPitch) * smoothK; }

  const w = locomotionWeightsCPU(runBlend, speed, opt);
  const phase = locomotionStrideCPU(isFiniteNum(st.phase) ? st.phase : 0, speed, curve, step, opt);
  const mode = (!moving && speed < 0.05) ? 'idle' : (curve >= 0.5 ? 'run' : 'walk');

  st.time = (isFiniteNum(st.time) ? st.time : 0) + step;
  st.inputMag = mag;
  st.moving = moving;
  st.runBlend = runBlend;
  st.curve = curve;
  st.targetSpeed = target;
  st.speed = speed;
  st.accel = accelNow;
  st.phase = phase;
  st.strideHz = lerp(opt.strideWalkHz, opt.strideRunHz, curve);
  st.walkWeight = w.walkWeight;
  st.runWeight = w.runWeight;
  st.idleWeight = w.idleWeight;
  st.moveBlend = w.moveBlend;
  st.yaw = yaw;
  st.leanRoll = leanRoll;
  st.leanPitch = leanPitch;
  st.mode = mode;
  return st;
}

/* ════════════════════════════════════════════════════════════════════════
   ① 생성기 — createLocomotionBlend(THREE, opts)
   ════════════════════════════════════════════════════════════════════════ */
export function createLocomotionBlend(THREE, opts) {
  const label = 'darkchoco_locomotion_puddle_haze_v49.createLocomotionBlend';
  assertThree(THREE, ['Vector3'], label);
  const o = normalizeLocomotionOptions(opts);
  let cfg = o;
  const st = {
    time: 0, inputMag: 0, moving: false, holdTime: 0, runEngaged: false, runBlend: 0, curve: 0,
    targetSpeed: 0, speed: 0, accel: 0, phase: 0, strideHz: o.strideWalkHz,
    walkWeight: 0, runWeight: 0, idleWeight: 1, moveBlend: 0,
    yaw: 0, leanRoll: 0, leanPitch: 0, mode: 'idle',
  };
  const state = { preset: o.preset, enabled: true, name: o.name };
  let disposed = false;
  let updateCount = 0;
  const mixerBindings = []; // { mixer, walk, run, idle, autoPlay, driveMixer, walkTimeScale, runTimeScale, prev: Map }
  const poseCallbacks = [];
  let report = null;

  function snapshot() {
    return Object.freeze({
      preset: state.preset, enabled: state.enabled, name: state.name, mode: st.mode,
      time: st.time, speed: st.speed, targetSpeed: st.targetSpeed, accel: st.accel,
      runBlend: st.runBlend, curve: st.curve, moveBlend: st.moveBlend,
      walkWeight: st.walkWeight, runWeight: st.runWeight, idleWeight: st.idleWeight,
      phase: st.phase, strideHz: st.strideHz, holdTime: st.holdTime, runEngaged: st.runEngaged,
      inputMag: st.inputMag, moving: st.moving, yaw: st.yaw, leanRoll: st.leanRoll, leanPitch: st.leanPitch,
      walkSpeed: cfg.walkSpeed, runSpeed: cfg.runSpeed, walkHoldSec: cfg.walkHoldSec,
    });
  }

  function validateAction(action, name) {
    if (!action || typeof action.setEffectiveWeight !== 'function' || typeof action.getEffectiveWeight !== 'function') {
      throw new TypeError(label + ': bindMixer 의 ' + name + ' 는 THREE.AnimationAction 이어야 합니다');
    }
    return action;
  }
  function bindMixer(mixer, actions, options) {
    if (disposed) throw new Error(label + ': dispose 후에는 bindMixer 할 수 없습니다');
    if (!mixer || typeof mixer.update !== 'function') throw new TypeError(label + ': bindMixer 첫 인자는 THREE.AnimationMixer 여야 합니다');
    if (!isPlainObject(actions) || !actions.walk || !actions.run) throw new TypeError(label + ': bindMixer actions 에 walk · run 액션이 필요합니다');
    const optIn = assertOptionKeys(options, ['autoPlay', 'driveMixer', 'walkTimeScale', 'runTimeScale'], label + '.bindMixer');
    const walk = validateAction(actions.walk, 'walk');
    const run = validateAction(actions.run, 'run');
    const idle = actions.idle ? validateAction(actions.idle, 'idle') : null;
    const binding = {
      mixer, walk, run, idle,
      autoPlay: optIn.autoPlay === undefined ? false : readBool(optIn.autoPlay, 'autoPlay', label + '.bindMixer'),
      driveMixer: optIn.driveMixer === undefined ? true : readBool(optIn.driveMixer, 'driveMixer', label + '.bindMixer'),
      walkTimeScale: optIn.walkTimeScale === undefined ? 1 : readNumRange(optIn.walkTimeScale, [0.1, 4], 'walkTimeScale', label + '.bindMixer'),
      runTimeScale: optIn.runTimeScale === undefined ? 1 : readNumRange(optIn.runTimeScale, [0.1, 4], 'runTimeScale', label + '.bindMixer'),
      prev: new Map(),
    };
    for (const a of [walk, run, idle]) if (a) binding.prev.set(a, a.getEffectiveWeight());
    if (binding.autoPlay) { walk.play(); run.play(); if (idle) idle.play(); }
    mixerBindings.push(binding);
    return binding;
  }
  function unbindMixer(binding) {
    const i = mixerBindings.indexOf(binding);
    if (i < 0) return false;
    for (const [a, w] of binding.prev.entries()) {
      try { a.setEffectiveWeight(w); } catch (e) { /* noop */ }
    }
    mixerBindings.splice(i, 1);
    return true;
  }
  function bindPose(fn) {
    if (disposed) throw new Error(label + ': dispose 후에는 bindPose 할 수 없습니다');
    if (typeof fn !== 'function') throw new TypeError(label + ': bindPose 는 콜백 함수가 필요합니다');
    if (poseCallbacks.indexOf(fn) >= 0) return fn;
    poseCallbacks.push(fn);
    return fn;
  }
  function unbindPose(fn) {
    const i = poseCallbacks.indexOf(fn);
    if (i < 0) return false;
    poseCallbacks.splice(i, 1);
    return true;
  }

  function update(dt, input) {
    if (disposed) return snapshot();
    const step = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
    if (state.enabled) {
      locomotionStepCPU(st, step, input, cfg);
      updateCount += 1;
    }
    const snap = snapshot();
    if (state.enabled) {
      for (const b of mixerBindings) {
        b.walk.setEffectiveWeight(st.walkWeight);
        b.run.setEffectiveWeight(st.runWeight);
        if (b.idle) b.idle.setEffectiveWeight(st.idleWeight);
        b.walk.timeScale = (0.55 + 0.45 * st.moveBlend) * b.walkTimeScale;
        b.run.timeScale = (0.7 + 0.3 * st.curve) * b.runTimeScale;
        if (b.driveMixer) b.mixer.update(step * (0.55 + 0.45 * st.moveBlend));
      }
      for (const fn of poseCallbacks) fn(snap, step);
    }
    return snap;
  }
  function reset() {
    st.time = 0; st.inputMag = 0; st.moving = false; st.holdTime = 0; st.runEngaged = false; st.runBlend = 0; st.curve = 0;
    st.targetSpeed = 0; st.speed = 0; st.accel = 0; st.phase = 0; st.strideHz = cfg.strideWalkHz;
    st.walkWeight = 0; st.runWeight = 0; st.idleWeight = 1; st.moveBlend = 0;
    st.yaw = 0; st.leanRoll = 0; st.leanPitch = 0; st.mode = 'idle';
  }
  function setPreset(name) {
    if (typeof name !== 'string' || !hasOwn(LOCO_PRESETS, name)) return false;
    const keep = { yaw: st.yaw, phase: st.phase, time: st.time };
    cfg = normalizeLocomotionOptions(Object.assign({}, LOCO_PRESETS[name], { name: cfg.name }));
    state.preset = name;
    st.yaw = keep.yaw; st.phase = keep.phase; st.time = keep.time;
    return true;
  }
  function applyCfg(patch) {
    const merged = Object.assign({}, cfg, patch, { preset: cfg.preset, name: cfg.name });
    const next = normalizeLocomotionOptions(merged);
    cfg = next;
    state.preset = next.preset;
    return true;
  }
  function setNum(key, v) {
    if (!isFiniteNum(v)) return false;
    const r = LOCO_RANGES[key];
    const c = clamp(v, r[0], r[1]);
    try { applyCfg({ [key]: c }); } catch (e) { return false; }
    return true;
  }
  function setWalkSpeed(v) { return setNum('walkSpeed', v); }
  function setRunSpeed(v) { return setNum('runSpeed', v); }
  function setWalkHoldSec(v) { return setNum('walkHoldSec', v); }
  function setMinRunInput(v) { return setNum('minRunInput', v); }
  function setDeadzone(v) { return setNum('deadzone', v); }
  function setRunRampSec(v) { return setNum('runRampSec', v); }
  function setStopRampSec(v) { return setNum('stopRampSec', v); }
  function setDecel(v) { return setNum('decel', v); }
  function setTurnLeanDeg(v) { return setNum('turnLeanDeg', v); }
  function setLeanGain(v) { return setNum('leanGain', v); }
  function setEnabled(flag) {
    if (typeof flag !== 'boolean') return false;
    state.enabled = flag;
    if (!flag) {
      st.walkWeight = 0; st.runWeight = 0; st.idleWeight = 1;
      for (const b of mixerBindings) { b.walk.setEffectiveWeight(0); b.run.setEffectiveWeight(0); if (b.idle) b.idle.setEffectiveWeight(1); }
    }
    return true;
  }
  function getState() { return snapshot(); }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 0, lightsAdded: 0, textures: 0, geometries: 0,
      updates: updateCount, boundMixers: mixerBindings.length, boundActions: mixerBindings.reduce((n, b) => n + (b.idle ? 3 : 2), 0),
      poseCallbacks: poseCallbacks.length, disposed,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let mixers = 0; let errors = 0;
    try {
      for (const b of mixerBindings.slice()) { if (unbindMixer(b)) mixers += 1; }
      poseCallbacks.length = 0;
    } catch (e) { errors += 1; }
    state.enabled = false;
    report = Object.freeze({ disposed: true, mixers, poseCallbacks: 0, drawCallsAdded: 0, lightsAdded: 0, textures: 0, errors });
    return report;
  }

  return {
    kind: 'locomotion_accel_blend', name: o.name,
    update, reset, bindMixer, unbindMixer, bindPose, unbindPose,
    setPreset, setWalkSpeed, setRunSpeed, setWalkHoldSec, setMinRunInput, setDeadzone, setRunRampSec, setStopRampSec,
    setDecel, setTurnLeanDeg, setLeanGain, setEnabled,
    getState, getStats, stats: getStats(), dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② StonePuddleMicroV49 — 돌판 물웅덩이 반사 (onBeforeCompile 1드로우콜)
   ════════════════════════════════════════════════════════════════════════ */
const RAW_PUDDLE_PRESETS = {
  rainy: {
    puddleScale: 1.0, edgeSoftness: 0.18, edgeWobble: 0.22, wetDarken: 0.42, wetEdgeWidth: 0.35,
    wetRoughness: 0.32, puddleRoughness: 0.06, reflectStrength: 1.05, fresnelPower: 2.4, fresnelBase: 0.08,
    rippleAmp: 0.045, rippleSpeed: 1.0, skyZenith: '#7fa4dc', skyHorizon: '#f0e2c8', waterTint: '#26303c',
    tintStrength: 0.35, glintStrength: 1.2, glintPower: 120, sunDir: [-0.45, 0.62, 0.64],
  },
  dusk: {
    puddleScale: 1.0, edgeSoftness: 0.2, edgeWobble: 0.24, wetDarken: 0.46, wetEdgeWidth: 0.38,
    wetRoughness: 0.3, puddleRoughness: 0.055, reflectStrength: 1.05, fresnelPower: 2.3, fresnelBase: 0.09,
    rippleAmp: 0.05, rippleSpeed: 0.85, skyZenith: '#3f5488', skyHorizon: '#e6a878', waterTint: '#2c2320',
    tintStrength: 0.32, glintStrength: 1.7, glintPower: 90, sunDir: [-0.72, 0.3, 0.62],
  },
  moonlit: {
    puddleScale: 1.05, edgeSoftness: 0.16, edgeWobble: 0.2, wetDarken: 0.38, wetEdgeWidth: 0.32,
    wetRoughness: 0.34, puddleRoughness: 0.05, reflectStrength: 1.05, fresnelPower: 2.8, fresnelBase: 0.06,
    rippleAmp: 0.035, rippleSpeed: 0.7, skyZenith: '#243a66', skyHorizon: '#9fb4dc', waterTint: '#141c2a',
    tintStrength: 0.3, glintStrength: 1.8, glintPower: 220, sunDir: [0.34, 0.72, 0.6],
  },
};
/** 프리셋 — rainy(비 온 뒤 흐린 하늘) · dusk(노을) · moonlit(달빛). */
export const PUDDLE_PRESETS = Object.freeze(Object.fromEntries(Object.entries(RAW_PUDDLE_PRESETS).map(([k, v]) => [
  k, Object.freeze(Object.assign({}, v, { sunDir: Object.freeze(vnorm(v.sunDir)) })),
])));
export const PUDDLE_DEFAULTS = Object.freeze(Object.assign({ preset: 'rainy', name: 'v49_stone_puddle_micro' }, PUDDLE_PRESETS.rainy));
export const PUDDLE_RANGES = Object.freeze({
  puddleScale: Object.freeze([0.2, 8]), edgeSoftness: Object.freeze([0.01, 0.8]), edgeWobble: Object.freeze([0, 0.6]),
  wetDarken: Object.freeze([0, 0.85]), wetEdgeWidth: Object.freeze([0.02, 2]), wetRoughness: Object.freeze([0.05, 0.9]),
  puddleRoughness: Object.freeze([0.01, 0.4]), reflectStrength: Object.freeze([0, 2]), fresnelPower: Object.freeze([0.5, 8]),
  fresnelBase: Object.freeze([0.01, 0.4]), rippleAmp: Object.freeze([0, 0.25]), rippleSpeed: Object.freeze([0, 4]),
  tintStrength: Object.freeze([0, 1]), glintStrength: Object.freeze([0, 4]), glintPower: Object.freeze([8, 600]),
});
const PUDDLE_OPTION_KEYS = Object.freeze([
  'preset', 'puddleScale', 'edgeSoftness', 'edgeWobble', 'wetDarken', 'wetEdgeWidth', 'wetRoughness',
  'puddleRoughness', 'reflectStrength', 'fresnelPower', 'fresnelBase', 'rippleAmp', 'rippleSpeed',
  'skyZenith', 'skyHorizon', 'waterTint', 'tintStrength', 'glintStrength', 'glintPower', 'sunDir', 'name',
]);
export const PUDDLE_UNIFORM_NAMES = Object.freeze([
  'uPuddleA', 'uPuddleB', 'uPuddleC', 'uPuddleSky', 'uPuddleHorizon', 'uPuddleWater', 'uPuddleSun', 'uPuddleSun2', 'uPuddleDiscs',
]);
export const PUDDLE_MAX_DISCS = 8;

export const PUDDLE_SHADER_SOURCES = Object.freeze({
  vertexPars: [
    'varying vec3 v49PWorld;',
  ].join('\n'),
  vertexMain: [
    '#ifdef USE_INSTANCING',
    '  v49PWorld = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;',
    '#else',
    '  v49PWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;',
    '#endif',
  ].join('\n'),
  fragmentPars: [
    'uniform vec4 uPuddleA;',
    'uniform vec4 uPuddleB;',
    'uniform vec4 uPuddleC;',
    'uniform vec4 uPuddleSky;',
    'uniform vec4 uPuddleHorizon;',
    'uniform vec4 uPuddleWater;',
    'uniform vec4 uPuddleSun;',
    'uniform vec4 uPuddleSun2;',
    'uniform vec4 uPuddleDiscs[ 8 ];',
    'varying vec3 v49PWorld;',
    'float v49Pfract( float x ) { return x - floor( x ); }',
    'float v49Phash( vec2 p ) { return v49Pfract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453123 ); }',
    'float v49Pnoise( vec2 p ) {',
    '  vec2 i = floor( p );',
    '  vec2 f = p - i;',
    '  vec2 u = f * f * ( 3.0 - 2.0 * f );',
    '  float a = v49Phash( i );',
    '  float b = v49Phash( i + vec2( 1.0, 0.0 ) );',
    '  float c = v49Phash( i + vec2( 0.0, 1.0 ) );',
    '  float d = v49Phash( i + vec2( 1.0, 1.0 ) );',
    '  return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );',
    '}',
    'float v49Pmask( vec3 wp, out float wetOut ) {',
    '  float count = uPuddleC.x;',
    '  float scale = max( uPuddleC.y, 0.05 );',
    '  float wetW = max( uPuddleC.z, 0.001 );',
    '  float wob = uPuddleC.w;',
    '  float edgeSoft = clamp( uPuddleA.w, 0.001, 0.95 );',
    '  float puddle = 0.0;',
    '  float wet = 0.0;',
    '  for ( int i = 0; i < 8; i ++ ) {',
    '    if ( float( i ) >= count ) break;',
    '    vec4 d = uPuddleDiscs[ i ];',
    '    vec2 rel = wp.xz - d.xy;',
    '    float r = max( d.z, 0.001 );',
    '    float dist = length( rel );',
    '    float ang = atan( rel.y, rel.x );',
    '    float seed = d.w;',
    '    float wobble = 1.0 + wob * ( 0.6 * sin( ang * 3.0 + seed * 6.3 ) + 0.4 * sin( ang * 5.0 - seed * 4.1 ) );',
    '    float rn = max( r * wobble, 0.001 );',
    '    float shape = 1.0 - smoothstep( rn * ( 1.0 - edgeSoft ), rn, dist );',
    '    float brk = v49Pnoise( wp.xz * scale * 2.1 + vec2( seed * 5.7, seed * 2.9 ) );',
    '    shape *= mix( 0.82, 1.0, smoothstep( 0.22, 0.62, brk ) );',
    '    puddle = max( puddle, shape );',
    '    float halo = 1.0 - smoothstep( rn, rn + wetW, dist );',
    '    wet = max( wet, halo );',
    '  }',
    '  wetOut = wet;',
    '  return clamp( puddle, 0.0, 1.0 );',
    '}',
  ].join('\n'),
  fragmentColorInject: [
    'float v49Pwet = 0.0;',
    'float v49Ppud = v49Pmask( v49PWorld, v49Pwet );',
    'v49Pwet = clamp( max( v49Pwet, v49Ppud ), 0.0, 1.0 );',
    'vec3 v49PNup = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );',
    'float v49Pact = uPuddleSun2.y > 0.5 ? 1.0 : 0.0;',
    'diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.0 - clamp( uPuddleB.x, 0.0, 0.92 ) ), v49Pwet * v49Pact );',
    'diffuseColor.rgb = mix( diffuseColor.rgb, uPuddleWater.rgb, v49Ppud * v49Pact * clamp( 0.55 + 0.45 * uPuddleSky.w, 0.0, 1.0 ) );',
  ].join('\n'),
  fragmentRoughInject: [
    'roughnessFactor = mix( roughnessFactor, min( roughnessFactor, uPuddleB.y ), v49Pwet * v49Pact );',
    'roughnessFactor = mix( roughnessFactor, uPuddleB.z, v49Ppud * v49Pact );',
  ].join('\n'),
  fragmentNormalInject: [
    'if ( v49Ppud * v49Pact > 0.002 ) {',
    '  normal = normalize( mix( normal, v49PNup, v49Ppud * v49Pact * 0.94 ) );',
    '  geometryNormal = normal;',
    '}',
  ].join('\n'),
  fragmentReflectInject: [
    'if ( v49Ppud * v49Pact > 0.002 && uPuddleA.y > 0.0 ) {',
    '  vec3 v49Pv = normalize( v49PWorld - cameraPosition );',
    '  float v49Pndv = clamp( -v49Pv.y, 0.0, 1.0 );',
    '  float v49Pfr = uPuddleHorizon.w + ( 1.0 - uPuddleHorizon.w ) * pow( 1.0 - v49Pndv, max( uPuddleA.z, 0.1 ) );',
    '  float v49Pt = uPuddleA.x * max( uPuddleWater.w, 0.0 );',
    '  vec2 v49Prp = v49PWorld.xz * max( uPuddleC.y, 0.05 );',
    '  float v49Pr1 = v49Pnoise( v49Prp * 2.6 + vec2( v49Pt * 0.7, v49Pt * 0.35 ) );',
    '  float v49Pr2 = v49Pnoise( v49Prp * 4.3 - vec2( v49Pt * 0.45, 1.7 + v49Pt * 0.2 ) );',
    '  vec3 v49Prn = normalize( vec3( ( v49Pr1 - 0.5 ) * uPuddleB.w * 2.4, 1.0, ( v49Pr2 - 0.5 ) * uPuddleB.w * 2.4 ) );',
    '  vec3 v49Prefl = reflect( v49Pv, v49Prn );',
    '  vec3 v49Psky = mix( uPuddleHorizon.rgb, uPuddleSky.rgb, pow( clamp( v49Prefl.y, 0.0, 1.0 ), 0.55 ) );',
    '  float v49Pglint = pow( max( dot( v49Prefl, normalize( uPuddleSun.xyz ) ), 0.0 ), max( uPuddleSun2.x, 1.0 ) ) * uPuddleSun.w;',
    '  vec3 v49Preflect = v49Psky * v49Pfr * uPuddleA.y + vec3( 1.0, 0.92, 0.78 ) * v49Pglint;',
    '  float v49Pk = clamp( v49Ppud * v49Pact, 0.0, 1.0 );',
    '  gl_FragColor.rgb = mix( gl_FragColor.rgb, gl_FragColor.rgb * 0.25 + v49Preflect, v49Pk );',
    '}',
  ].join('\n'),
  programKey: 'v49-stone-puddle-micro-1',
});
const PUDDLE_PATCH_KEY = 'v49_stone_puddle_micro_v1';

export function injectPuddleVertex(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectPuddleVertex: 소스 문자열이 필요합니다');
  if (src.indexOf('v49PWorld') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectPuddleVertex: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <project_vertex>') < 0) throw new Error('injectPuddleVertex: #include <project_vertex> 앵커가 없습니다');
  return src
    .replace('#include <common>', '#include <common>\n' + PUDDLE_SHADER_SOURCES.vertexPars)
    .replace('#include <project_vertex>', '#include <project_vertex>\n' + PUDDLE_SHADER_SOURCES.vertexMain);
}
export function injectPuddleFragment(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectPuddleFragment: 소스 문자열이 필요합니다');
  if (src.indexOf('uPuddleA') >= 0) return src;
  for (const anchor of ['#include <common>', '#include <color_fragment>', '#include <roughnessmap_fragment>', '#include <normal_fragment_begin>']) {
    if (src.indexOf(anchor) < 0) throw new Error('injectPuddleFragment: ' + anchor + ' 앵커가 없습니다');
  }
  // r147 은 `#include <output_fragment>`, r154+ · 본편 vendor three(?v=84) 는 `#include <opaque_fragment>` — 둘 다 지원한다.
  const hasOutput = src.indexOf('#include <output_fragment>') >= 0;
  const hasOpaque = src.indexOf('#include <opaque_fragment>') >= 0;
  if (!hasOutput && !hasOpaque) throw new Error('injectPuddleFragment: #include <output_fragment> 앵커가 없습니다');
  const outAnchor = hasOutput ? '#include <output_fragment>' : '#include <opaque_fragment>';
  // r147 은 normal_fragment_begin 청크 끝에 `vec3 geometryNormal = normal;` 가 있어 같이 갱신해야 하지만, r154+ 본편 three 는
  //   그 선언이 없고 geometryNormal 을 뒤의 lights_fragment_begin 에서 `normal` 로부터 복사하므로 normal 만 바꾸면 된다(미선언 참조 오류 방지).
  //   onBeforeCompile 에 오는 소스는 #include 가 아직 펼쳐지지 않은 텍스트라, 앵커(output_fragment ↔ opaque_fragment)으로 구분한다.
  const normalInject = (hasOpaque && !hasOutput)
    ? PUDDLE_SHADER_SOURCES.fragmentNormalInject.replace('\n  geometryNormal = normal;', '')
    : PUDDLE_SHADER_SOURCES.fragmentNormalInject;
  return src
    .replace('#include <common>', '#include <common>\n' + PUDDLE_SHADER_SOURCES.fragmentPars)
    .replace('#include <color_fragment>', '#include <color_fragment>\n' + PUDDLE_SHADER_SOURCES.fragmentColorInject)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + PUDDLE_SHADER_SOURCES.fragmentRoughInject)
    .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n' + normalInject)
    .replace(outAnchor, outAnchor + '\n' + PUDDLE_SHADER_SOURCES.fragmentReflectInject);
}

/** ② 옵션 정규화 — fail-closed. */
export function normalizePuddleOptions(opts) {
  const label = 'puddle';
  const input = assertOptionKeys(opts, PUDDLE_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? PUDDLE_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(PUDDLE_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = PUDDLE_PRESETS[presetName];
  const o = { preset: presetName };
  for (const k of Object.keys(PUDDLE_RANGES)) {
    const v = input[k] === undefined ? preset[k] : input[k];
    o[k] = readNumRange(v, PUDDLE_RANGES[k], k, label);
  }
  o.skyZenith = input.skyZenith === undefined ? preset.skyZenith : readHexColor(input.skyZenith, 'skyZenith', label);
  o.skyHorizon = input.skyHorizon === undefined ? preset.skyHorizon : readHexColor(input.skyHorizon, 'skyHorizon', label);
  o.waterTint = input.waterTint === undefined ? preset.waterTint : readHexColor(input.waterTint, 'waterTint', label);
  o.sunDir = input.sunDir === undefined ? preset.sunDir.slice() : readVec3(input.sunDir, 'sunDir', label, false);
  o.name = readName(input.name, PUDDLE_DEFAULTS.name, label);
  return Object.freeze(o);
}
function normalizePuddleDisc(d, index, label) {
  if (!isPlainObject(d)) throw new TypeError(label + ': 웅덩이는 { x, z, radius, seed? } 객체여야 합니다');
  const keys = Object.keys(d);
  for (const k of keys) {
    if (['x', 'z', 'radius', 'seed'].indexOf(k) < 0) throw new TypeError(label + ': 웅덩이 알 수 없는 옵션 ' + k);
  }
  if (!isFiniteNum(d.x) || !isFiniteNum(d.z)) throw new TypeError(label + ': 웅덩이 x·z 는 유한한 수여야 합니다');
  const radius = readNumRange(d.radius, [0.05, 60], 'radius', label);
  let seed = d.seed === undefined ? fract((index + 1) * 0.6180339887 + 0.137) * 17.0 : d.seed;
  if (!isFiniteNum(seed)) throw new TypeError(label + ': 웅덩이 seed 는 유한한 수여야 합니다');
  seed = clamp(seed, -1000, 1000);
  return Object.freeze({ x: d.x, z: d.z, radius, seed });
}

/* ── ② CPU 미러 (GLSL v49P* 와 동일 수식) ── */
export function puddleHashCPU(x, y) {
  return fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453123);
}
export function puddleNoiseCPU(x, y) {
  const ix = Math.floor(x); const iy = Math.floor(y);
  const fx = x - ix; const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx); const uy = fy * fy * (3 - 2 * fy);
  const a = puddleHashCPU(ix, iy);
  const b = puddleHashCPU(ix + 1, iy);
  const c = puddleHashCPU(ix, iy + 1);
  const d = puddleHashCPU(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
/** 웅덩이 마스크 CPU 미러 — { puddle, wet } (shader v49Pmask 와 동일). */
export function puddleMaskCPU(worldPos, discs, opt) {
  const wp = worldPos;
  const scale = Math.max(opt.puddleScale, 0.05);
  const wetW = Math.max(opt.wetEdgeWidth, 0.001);
  const wob = opt.edgeWobble;
  const edgeSoft = clamp(opt.edgeSoftness, 0.001, 0.95);
  let puddle = 0; let wet = 0;
  for (let i = 0; i < discs.length; i += 1) {
    const d = discs[i];
    const rx = wp[0] - d.x; const rz = wp[2] - d.z;
    const r = Math.max(d.radius, 0.001);
    const dist = Math.hypot(rx, rz);
    const ang = Math.atan2(rz, rx);
    const seed = d.seed;
    const wobble = 1 + wob * (0.6 * Math.sin(ang * 3 + seed * 6.3) + 0.4 * Math.sin(ang * 5 - seed * 4.1));
    const rn = Math.max(r * wobble, 0.001);
    let shape = 1 - sstep(rn * (1 - edgeSoft), rn, dist);
    const brk = puddleNoiseCPU(wp[0] * scale * 2.1 + seed * 5.7, wp[2] * scale * 2.1 + seed * 2.9);
    shape *= lerp(0.82, 1.0, sstep(0.22, 0.62, brk));
    puddle = Math.max(puddle, shape);
    const halo = 1 - sstep(rn, rn + wetW, dist);
    wet = Math.max(wet, halo);
  }
  wet = clamp(Math.max(wet, puddle), 0, 1);
  return Object.freeze({ puddle: clamp(puddle, 0, 1), wet });
}
/** 프레넬 F = F0 + (1−F0)(1−ndv)^power. */
export function puddleFresnelCPU(ndv, opt) {
  const n = clamp(ndv, 0, 1);
  return opt.fresnelBase + (1 - opt.fresnelBase) * Math.pow(1 - n, Math.max(opt.fresnelPower, 0.1));
}
/** 반사 하늘색(선형) — horizon→zenith (refl.y^0.55). */
export function puddleSkyCPU(reflY, opt) {
  const zen = hexToLinear(opt.skyZenith);
  const hor = hexToLinear(opt.skyHorizon);
  const t = Math.pow(clamp(reflY, 0, 1), 0.55);
  return Object.freeze([lerp(hor[0], zen[0], t), lerp(hor[1], zen[1], t), lerp(hor[2], zen[2], t)]);
}
/** 리플 법선 CPU 미러 — 시간에 따른 잔물결 반사 법선(정규화). */
export function puddleRippleNormalCPU(worldPos, opt, time) {
  const t = (time || 0) * Math.max(opt.rippleSpeed, 0);
  const sc = Math.max(opt.puddleScale, 0.05);
  const px = worldPos[0] * sc; const pz = worldPos[2] * sc;
  const r1 = puddleNoiseCPU(px * 2.6 + t * 0.7, pz * 2.6 + t * 0.35);
  const r2 = puddleNoiseCPU(px * 4.3 - t * 0.45, pz * 4.3 - (1.7 + t * 0.2));
  return Object.freeze(vnorm([(r1 - 0.5) * opt.rippleAmp * 2.4, 1, (r2 - 0.5) * opt.rippleAmp * 2.4]));
}
/** 웅덩이 셰이딩 CPU 미러 — { puddle, wet, fresnel, refl, sky, glint, color:[r,g,b](선형 반사색), roughness }. */
export function puddleShadeCPU(worldPos, viewDir, discs, opt, time) {
  const vd = vnorm(viewDir);
  const ndv = clamp(-vd[1], 0, 1);
  const fresnel = puddleFresnelCPU(ndv, opt);
  const n = puddleRippleNormalCPU(worldPos, opt, time || 0);
  const d = vdot(vd, n);
  const refl = vnorm([vd[0] - 2 * d * n[0], vd[1] - 2 * d * n[1], vd[2] - 2 * d * n[2]]);
  const sky = puddleSkyCPU(refl[1], opt);
  const sun = vnorm(opt.sunDir);
  const glint = Math.pow(Math.max(vdot(refl, sun), 0), Math.max(opt.glintPower, 1)) * opt.glintStrength;
  const color = [
    sky[0] * fresnel * opt.reflectStrength + 1.0 * glint,
    sky[1] * fresnel * opt.reflectStrength + 0.92 * glint,
    sky[2] * fresnel * opt.reflectStrength + 0.78 * glint,
  ];
  const m = puddleMaskCPU(worldPos, discs, opt);
  return Object.freeze({
    puddle: m.puddle, wet: m.wet, fresnel, refl, sky, glint,
    color: Object.freeze(color), roughness: lerp(opt.wetRoughness, opt.puddleRoughness, m.puddle),
  });
}

/* ════════════════════════════════════════════════════════════════════════
   ② 생성기 — createStonePuddles(THREE, opts)
   ════════════════════════════════════════════════════════════════════════ */
export function createStonePuddles(THREE, opts) {
  const label = 'darkchoco_locomotion_puddle_haze_v49.createStonePuddles';
  assertThree(THREE, ['Color', 'Vector3', 'Vector4', 'MeshStandardMaterial'], label);
  const o = normalizePuddleOptions(opts);
  let discs = [];
  const emptyVec4 = () => new THREE.Vector4(0, 0, 0, 0);
  const U = {
    uPuddleA: { value: new THREE.Vector4(0, o.reflectStrength, o.fresnelPower, o.edgeSoftness) },
    uPuddleB: { value: new THREE.Vector4(o.wetDarken, o.wetRoughness, o.puddleRoughness, o.rippleAmp) },
    uPuddleC: { value: new THREE.Vector4(0, o.puddleScale, o.wetEdgeWidth, o.edgeWobble) },
    uPuddleSky: { value: new THREE.Vector4(...hexToLinear(o.skyZenith), o.tintStrength) },
    uPuddleHorizon: { value: new THREE.Vector4(...hexToLinear(o.skyHorizon), o.fresnelBase) },
    uPuddleWater: { value: new THREE.Vector4(...hexToLinear(o.waterTint), o.rippleSpeed) },
    uPuddleSun: { value: new THREE.Vector4(o.sunDir[0], o.sunDir[1], o.sunDir[2], o.glintStrength) },
    uPuddleSun2: { value: new THREE.Vector4(o.glintPower, 1, 0, 0) }, // y = enabled
    uPuddleDiscs: { value: Array.from({ length: PUDDLE_MAX_DISCS }, emptyVec4) },
  };
  const state = {
    preset: o.preset, skyZenith: o.skyZenith, skyHorizon: o.skyHorizon, waterTint: o.waterTint,
    sunDir: o.sunDir.slice(), enabled: true, time: 0, name: o.name,
  };
  let disposed = false;
  let updateCount = 0;
  let report = null;

  function writeDiscs() {
    for (let i = 0; i < PUDDLE_MAX_DISCS; i += 1) {
      const v = U.uPuddleDiscs.value[i];
      if (i < discs.length) v.set(discs[i].x, discs[i].z, discs[i].radius, discs[i].seed);
      else v.set(0, 0, 0, 0);
    }
    U.uPuddleC.value.x = discs.length;
  }
  const kit = createPatchKit({
    uniforms: U, uniformNames: PUDDLE_UNIFORM_NAMES, patchKey: PUDDLE_PATCH_KEY, shaderFlag: '__v49PuddlePatchId',
    isSupported: isSupportedStandardMaterial,
    injectVertex: injectPuddleVertex, injectFragment: injectPuddleFragment,
  });

  function addPuddle(d) {
    if (disposed) return false;
    if (discs.length >= PUDDLE_MAX_DISCS) return false;
    const rec = normalizePuddleDisc(d, discs.length, label);
    discs = discs.concat(rec);
    writeDiscs();
    return true;
  }
  function setPuddles(list) {
    if (disposed) return false;
    if (!Array.isArray(list)) throw new TypeError(label + ': setPuddles 는 배열이어야 합니다');
    if (list.length > PUDDLE_MAX_DISCS) throw new RangeError(label + ': 웅덩이는 최대 ' + PUDDLE_MAX_DISCS + '개입니다');
    const next = list.map((d, i) => normalizePuddleDisc(d, i, label));
    discs = next;
    writeDiscs();
    return discs.length;
  }
  function clearPuddles() { discs = []; writeDiscs(); return true; }
  function getPuddleCount() { return discs.length; }

  function applyPreset(name) {
    if (typeof name !== 'string' || !hasOwn(PUDDLE_PRESETS, name)) return false;
    const p = PUDDLE_PRESETS[name];
    const next = normalizePuddleOptions(Object.assign({}, p, { name: state.name }));
    U.uPuddleA.value.y = next.reflectStrength; U.uPuddleA.value.z = next.fresnelPower; U.uPuddleA.value.w = next.edgeSoftness;
    U.uPuddleB.value.set(next.wetDarken, next.wetRoughness, next.puddleRoughness, next.rippleAmp);
    U.uPuddleC.value.y = next.puddleScale; U.uPuddleC.value.z = next.wetEdgeWidth; U.uPuddleC.value.w = next.edgeWobble;
    U.uPuddleSky.value.set(...hexToLinear(next.skyZenith), next.tintStrength);
    U.uPuddleHorizon.value.set(...hexToLinear(next.skyHorizon), next.fresnelBase);
    U.uPuddleWater.value.set(...hexToLinear(next.waterTint), next.rippleSpeed);
    U.uPuddleSun.value.set(next.sunDir[0], next.sunDir[1], next.sunDir[2], next.glintStrength);
    U.uPuddleSun2.value.x = next.glintPower;
    state.preset = name; state.skyZenith = next.skyZenith; state.skyHorizon = next.skyHorizon; state.waterTint = next.waterTint; state.sunDir = next.sunDir.slice();
    return true;
  }
  function setReflectStrength(v) { if (!isFiniteNum(v)) return false; U.uPuddleA.value.y = clamp(v, PUDDLE_RANGES.reflectStrength[0], PUDDLE_RANGES.reflectStrength[1]); return true; }
  function setFresnelPower(v) { if (!isFiniteNum(v)) return false; U.uPuddleA.value.z = clamp(v, PUDDLE_RANGES.fresnelPower[0], PUDDLE_RANGES.fresnelPower[1]); return true; }
  function setFresnelBase(v) { if (!isFiniteNum(v)) return false; U.uPuddleHorizon.value.w = clamp(v, PUDDLE_RANGES.fresnelBase[0], PUDDLE_RANGES.fresnelBase[1]); return true; }
  function setEdgeSoftness(v) { if (!isFiniteNum(v)) return false; U.uPuddleA.value.w = clamp(v, PUDDLE_RANGES.edgeSoftness[0], PUDDLE_RANGES.edgeSoftness[1]); return true; }
  function setEdgeWobble(v) { if (!isFiniteNum(v)) return false; U.uPuddleC.value.w = clamp(v, PUDDLE_RANGES.edgeWobble[0], PUDDLE_RANGES.edgeWobble[1]); return true; }
  function setWetDarken(v) { if (!isFiniteNum(v)) return false; U.uPuddleB.value.x = clamp(v, PUDDLE_RANGES.wetDarken[0], PUDDLE_RANGES.wetDarken[1]); return true; }
  function setWetRoughness(v) { if (!isFiniteNum(v)) return false; U.uPuddleB.value.y = clamp(v, PUDDLE_RANGES.wetRoughness[0], PUDDLE_RANGES.wetRoughness[1]); return true; }
  function setPuddleRoughness(v) { if (!isFiniteNum(v)) return false; U.uPuddleB.value.z = clamp(v, PUDDLE_RANGES.puddleRoughness[0], PUDDLE_RANGES.puddleRoughness[1]); return true; }
  function setRippleAmp(v) { if (!isFiniteNum(v)) return false; U.uPuddleB.value.w = clamp(v, PUDDLE_RANGES.rippleAmp[0], PUDDLE_RANGES.rippleAmp[1]); return true; }
  function setRippleSpeed(v) { if (!isFiniteNum(v)) return false; U.uPuddleWater.value.w = clamp(v, PUDDLE_RANGES.rippleSpeed[0], PUDDLE_RANGES.rippleSpeed[1]); return true; }
  function setGlintStrength(v) { if (!isFiniteNum(v)) return false; U.uPuddleSun.value.w = clamp(v, PUDDLE_RANGES.glintStrength[0], PUDDLE_RANGES.glintStrength[1]); return true; }
  function setGlintPower(v) { if (!isFiniteNum(v)) return false; U.uPuddleSun2.value.x = clamp(v, PUDDLE_RANGES.glintPower[0], PUDDLE_RANGES.glintPower[1]); return true; }
  function setPuddleScale(v) { if (!isFiniteNum(v)) return false; U.uPuddleC.value.y = clamp(v, PUDDLE_RANGES.puddleScale[0], PUDDLE_RANGES.puddleScale[1]); return true; }
  function setWetEdgeWidth(v) { if (!isFiniteNum(v)) return false; U.uPuddleC.value.z = clamp(v, PUDDLE_RANGES.wetEdgeWidth[0], PUDDLE_RANGES.wetEdgeWidth[1]); return true; }
  function setTintStrength(v) { if (!isFiniteNum(v)) return false; U.uPuddleSky.value.w = clamp(v, PUDDLE_RANGES.tintStrength[0], PUDDLE_RANGES.tintStrength[1]); return true; }
  function setSkyColors(zenith, horizon) {
    if (typeof zenith !== 'string' || !HEX_RE.test(zenith) || typeof horizon !== 'string' || !HEX_RE.test(horizon)) return false;
    U.uPuddleSky.value.set(...hexToLinear(zenith), U.uPuddleSky.value.w);
    U.uPuddleHorizon.value.set(...hexToLinear(horizon), U.uPuddleHorizon.value.w);
    state.skyZenith = zenith; state.skyHorizon = horizon;
    return true;
  }
  function setWaterTint(hex) {
    if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
    U.uPuddleWater.value.set(...hexToLinear(hex), U.uPuddleWater.value.w);
    state.waterTint = hex;
    return true;
  }
  function setSunDir(v) {
    let dir;
    try { dir = readVec3(v, 'sunDir', label, false); } catch (e) { return false; }
    U.uPuddleSun.value.set(dir[0], dir[1], dir[2], U.uPuddleSun.value.w);
    state.sunDir = dir;
    return true;
  }
  function setEnabled(flag) {
    if (typeof flag !== 'boolean') return false;
    state.enabled = flag;
    U.uPuddleSun2.value.y = flag ? 1 : 0;
    return true;
  }
  function update(dt) {
    if (disposed) return;
    const step = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
    if (state.enabled) { state.time += step; updateCount += 1; }
    U.uPuddleA.value.x = state.time;
  }
  function seek(t) {
    if (!isFiniteNum(t)) return false;
    state.time = Math.max(0, t);
    U.uPuddleA.value.x = state.time;
    return true;
  }
  function createMaterial(params) {
    const p = assertMaterialParams(params, label + '.createMaterial');
    const mat = new THREE.MeshStandardMaterial(Object.assign({ color: 0x514c44, roughness: 0.9, metalness: 0.02 }, p));
    kit.patchMaterial(mat);
    return mat;
  }
  function getState() {
    return Object.freeze({
      preset: state.preset, enabled: state.enabled, name: state.name, time: state.time,
      reflectStrength: U.uPuddleA.value.y, fresnelPower: U.uPuddleA.value.z, edgeSoftness: U.uPuddleA.value.w,
      wetDarken: U.uPuddleB.value.x, wetRoughness: U.uPuddleB.value.y, puddleRoughness: U.uPuddleB.value.z, rippleAmp: U.uPuddleB.value.w,
      puddleScale: U.uPuddleC.value.y, wetEdgeWidth: U.uPuddleC.value.z, edgeWobble: U.uPuddleC.value.w,
      tintStrength: U.uPuddleSky.value.w, fresnelBase: U.uPuddleHorizon.value.w, rippleSpeed: U.uPuddleWater.value.w,
      glintStrength: U.uPuddleSun.value.w, glintPower: U.uPuddleSun2.value.x,
      skyZenith: state.skyZenith, skyHorizon: state.skyHorizon, waterTint: state.waterTint, sunDir: state.sunDir.slice(),
      puddles: discs.length, attached: kit.attachedCount, compiled: kit.compiledCount,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 0, lightsAdded: 0, textures: 0, textureMemoryMB: 0, geometries: 0,
      mappedUniforms: PUDDLE_UNIFORM_NAMES.length, maxPuddles: PUDDLE_MAX_DISCS, puddles: discs.length,
      attachedMaterials: kit.attachedCount, compiled: kit.compiledCount, updates: updateCount, disposed,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let materials = 0; let errors = 0;
    try {
      materials = kit.records.size; kit.removeAll();
      discs = []; writeDiscs();
    } catch (e) { errors += 1; }
    state.enabled = false; U.uPuddleSun2.value.y = 0;
    report = Object.freeze({ disposed: true, materials, puddlesCleared: true, textures: 0, textureMemoryMB: 0, drawCallsAdded: 0, lightsAdded: 0, errors });
    return report;
  }

  return {
    kind: 'stone_puddle_micro', name: o.name, uniforms: U,
    attach: kit.attach, detach: kit.detach, createMaterial,
    addPuddle, setPuddles, clearPuddles, getPuddleCount,
    setPreset: applyPreset, setReflectStrength, setFresnelPower, setFresnelBase, setEdgeSoftness, setEdgeWobble,
    setWetDarken, setWetRoughness, setPuddleRoughness, setRippleAmp, setRippleSpeed, setGlintStrength, setGlintPower,
    setPuddleScale, setWetEdgeWidth, setTintStrength, setSkyColors, setWaterTint, setSunDir,
    setEnabled, update, seek, getState, getStats, stats: getStats(), dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ③ CampfireHeatHazeV49 — 모닥불·화로·용암 열기 아지랑이 + 상승 불티
   ════════════════════════════════════════════════════════════════════════ */
const RAW_HAZE_PRESETS = {
  campfire: {
    riseSpeed: 1.15, plumeRadius: 0.55, plumeHeight: 1.9, shimmerStrength: 0.22, shimmerFreq: 3.2, hazeOpacity: 0.42,
    hazeColor: '#ffd2a0', emberLife: 1.35, emberSpeed: 1.25, emberSpread: 0.35, emberSize: 6, emberTurbulence: 0.28,
    emberOpacity: 0.95, emberFlicker: 7.0, emberColorHot: '#ffd27a', emberColorCool: '#c23a10',
  },
  forge: {
    riseSpeed: 1.8, plumeRadius: 0.5, plumeHeight: 2.3, shimmerStrength: 0.30, shimmerFreq: 4.2, hazeOpacity: 0.50,
    hazeColor: '#ffc08a', emberLife: 0.9, emberSpeed: 2.1, emberSpread: 0.3, emberSize: 5.5, emberTurbulence: 0.34,
    emberOpacity: 1.0, emberFlicker: 10.0, emberColorHot: '#ffd88a', emberColorCool: '#c83c10',
  },
  lava: {
    riseSpeed: 0.8, plumeRadius: 1.2, plumeHeight: 2.8, shimmerStrength: 0.28, shimmerFreq: 2.2, hazeOpacity: 0.34,
    hazeColor: '#ffbc6a', emberLife: 2.4, emberSpeed: 0.85, emberSpread: 0.9, emberSize: 6.5, emberTurbulence: 0.45,
    emberOpacity: 0.9, emberFlicker: 4.0, emberColorHot: '#ffb45a', emberColorCool: '#8a2208',
  },
};
/** 프리셋 — campfire(모닥불 · 기본) · forge(대장간 화로) · lava(용암). */
export const HAZE_PRESETS = Object.freeze(Object.fromEntries(Object.entries(RAW_HAZE_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))])));
export const HAZE_DEFAULTS = Object.freeze(Object.assign({ preset: 'campfire', seed: 0.0, name: 'v49_campfire_heat_haze' }, HAZE_PRESETS.campfire));
export const HAZE_RANGES = Object.freeze({
  riseSpeed: Object.freeze([0.1, 5]), plumeRadius: Object.freeze([0.15, 4]), plumeHeight: Object.freeze([0.4, 8]),
  shimmerStrength: Object.freeze([0, 1]), shimmerFreq: Object.freeze([0.5, 12]), hazeOpacity: Object.freeze([0, 1.5]),
  emberLife: Object.freeze([0.3, 6]), emberSpeed: Object.freeze([0.1, 5]), emberSpread: Object.freeze([0, 3]),
  emberSize: Object.freeze([1.5, 40]), emberTurbulence: Object.freeze([0, 2]), emberOpacity: Object.freeze([0, 2]),
  emberFlicker: Object.freeze([0, 20]), seed: Object.freeze([-100, 100]),
});
const HAZE_OPTION_KEYS = Object.freeze([
  'preset', 'riseSpeed', 'plumeRadius', 'plumeHeight', 'shimmerStrength', 'shimmerFreq', 'hazeOpacity', 'hazeColor',
  'emberLife', 'emberSpeed', 'emberSpread', 'emberSize', 'emberTurbulence', 'emberOpacity', 'emberFlicker',
  'emberColorHot', 'emberColorCool', 'seed', 'name',
]);
export const HAZE_UNIFORM_NAMES = Object.freeze(['uHazeTime', 'uHazeA', 'uHazeB', 'uHazeColor']);
export const EMBER_UNIFORM_NAMES = Object.freeze(['uEmberTime', 'uEmberA', 'uEmberB', 'uEmberHot', 'uEmberCool']);
export const HAZE_ALL_UNIFORM_NAMES = Object.freeze(['uHazeTime', 'uHazeA', 'uHazeB', 'uHazeColor', 'uEmberA', 'uEmberB', 'uEmberHot', 'uEmberCool']);
const HAZE_MATERIAL_PARAM_KEYS = Object.freeze(['side', 'depthWrite', 'depthTest', 'transparent', 'blending', 'toneMapped', 'name']);

export const HAZE_VERTEX_SHADER = [
  'varying vec2 vHazeUv;',
  'void main() {',
  '  vHazeUv = uv;',
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );',
  '}',
].join('\n');
export const HAZE_FRAGMENT_SHADER = [
  'uniform float uHazeTime;',
  'uniform vec4 uHazeA;', // (riseSpeed, shimmerStrength, shimmerFreq, flickerSpeed)
  'uniform vec4 uHazeB;', // (plumeHeight, hazeOpacity, plumeRadius, enabled)
  'uniform vec4 uHazeColor;', // (linear rgb, seed)
  'varying vec2 vHazeUv;',
  'float v49Hfract( float x ) { return x - floor( x ); }',
  'float v49Hhash( vec2 p ) { return v49Hfract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453123 ); }',
  'float v49Hnoise( vec2 p ) {',
  '  vec2 i = floor( p );',
  '  vec2 f = p - i;',
  '  vec2 u = f * f * ( 3.0 - 2.0 * f );',
  '  float a = v49Hhash( i );',
  '  float b = v49Hhash( i + vec2( 1.0, 0.0 ) );',
  '  float c = v49Hhash( i + vec2( 0.0, 1.0 ) );',
  '  float d = v49Hhash( i + vec2( 1.0, 1.0 ) );',
  '  return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );',
  '}',
  'float v49Hfbm( vec2 p ) {',
  '  return 0.58 * v49Hnoise( p ) + 0.28 * v49Hnoise( p * 2.03 + vec2( 13.1, 7.7 ) ) + 0.14 * v49Hnoise( p * 4.01 + vec2( 31.3, 5.9 ) );',
  '}',
  'void main() {',
  '  float y = clamp( vHazeUv.y, 0.0, 1.0 );',
  '  float x = ( vHazeUv.x - 0.5 ) * 2.0;',
  '  float hgt = max( uHazeB.x, 0.1 );',
  '  float rise = uHazeTime * uHazeA.x / hgt;',
  '  float wob = sin( y * 6.5 - uHazeTime * ( 1.4 + uHazeA.x * 0.5 ) + uHazeColor.w * 3.0 ) * 0.06;',
  '  float nx = x + wob;',
  '  vec2 q = vec2( nx * max( uHazeA.z, 0.2 ) * 0.6, ( y * 1.6 - rise ) * 1.15 );',
  '  float n1 = v49Hfbm( q + vec2( uHazeColor.w * 4.1, 0.0 ) );',
  '  float n2 = v49Hfbm( q * 1.9 + vec2( 5.3, -rise * 0.6 + uHazeColor.w * 2.3 ) );',
  '  float wave = 0.5 + 0.5 * sin( ( y * 9.0 - uHazeTime * ( 2.2 + uHazeA.x * 0.9 ) ) + ( n1 - 0.5 ) * 5.0 + sin( nx * 6.5 + y * 5.0 + uHazeTime * 1.3 ) * 1.4 );',
  '  float streak = smoothstep( 0.58, 0.93, wave ) * ( 0.45 + 0.55 * n2 );',
  '  float rad = 0.30 + 0.62 * y;',
  '  float edge = 1.0 - smoothstep( rad * 0.45, rad, abs( nx ) );',
  '  float fadeTop = 1.0 - smoothstep( 0.48, 1.0, y );',
  '  float fadeBottom = smoothstep( 0.0, 0.14, y );',
  '  float act = uHazeB.w > 0.5 ? 1.0 : 0.0;',
  '  float amt = clamp( streak * edge * fadeTop * fadeBottom * act, 0.0, 1.0 );',
  '  float alpha = amt * uHazeB.y * ( 1.0 + uHazeA.y * 2.0 );',
  '  gl_FragColor = vec4( uHazeColor.rgb * ( 0.75 + 0.35 * n1 ), alpha );',
  '}',
].join('\n');
export const EMBER_VERTEX_SHADER = [
  'attribute vec2 aSeed;',
  'uniform float uEmberTime;',
  'uniform vec4 uEmberA;', // (life, riseSpeed, spread, turbulence)
  'uniform vec4 uEmberB;', // (sizePx, flickerSpeed, opacity, enabled)
  'varying float vEmberLife;',
  'varying float vEmberSeed;',
  'varying float vEmberGate;',
  'void main() {',
  '  float life = max( uEmberA.x, 0.1 );',
  '  float ph = fract( uEmberTime / life + aSeed.x );',
  '  float t = uEmberTime * 1.6 + aSeed.y * 37.0;',
  '  vec3 p = position;',
  '  float drift = uEmberA.z * ( 0.35 + 0.65 * aSeed.y );',
  '  p.x += sin( t + aSeed.x * 6.2831853 ) * drift * ( 0.35 + ph ) + sin( t * 0.41 + 1.7 ) * uEmberA.w * ph;',
  '  p.z += cos( t * 0.87 + aSeed.x * 4.1 ) * drift * ( 0.35 + ph ) + cos( t * 0.53 + 0.6 ) * uEmberA.w * ph;',
  '  p.y += ph * uEmberA.y * life + sin( t * 1.3 + aSeed.y * 9.0 ) * uEmberA.w * 0.35 * ph;',
  '  vec4 mv = modelViewMatrix * vec4( p, 1.0 );',
  '  gl_Position = projectionMatrix * mv;',
  '  float gate = smoothstep( 0.0, 0.10, ph ) * ( 1.0 - smoothstep( 0.45, 1.0, ph ) );',
  '  float size = uEmberB.x * ( 0.55 + 0.65 * aSeed.y ) * gate;',
  '  gl_PointSize = clamp( size * ( 9.0 / max( 1.0, -mv.z ) ), 1.0, 20.0 );',
  '  vEmberLife = ph;',
  '  vEmberSeed = aSeed.y;',
  '  vEmberGate = gate * ( uEmberB.w > 0.5 ? 1.0 : 0.0 );',
  '}',
].join('\n');
export const EMBER_FRAGMENT_SHADER = [
  'uniform float uEmberTime;',
  'uniform vec4 uEmberB;', // (sizePx, flickerSpeed, opacity, enabled)
  'uniform vec4 uEmberHot;',
  'uniform vec4 uEmberCool;',
  'varying float vEmberLife;',
  'varying float vEmberSeed;',
  'varying float vEmberGate;',
  'void main() {',
  '  vec2 c = gl_PointCoord - 0.5;',
  '  float d = length( c );',
  '  float core = 1.0 - smoothstep( 0.10, 0.5, d );',
  '  float flick = 0.62 + 0.38 * sin( uEmberTime * max( uEmberB.y, 0.0 ) + vEmberSeed * 41.0 );',
  '  vec3 col = mix( uEmberHot.rgb, uEmberCool.rgb, smoothstep( 0.12, 0.95, vEmberLife ) );',
  '  float a = core * flick * clamp( uEmberB.z, 0.0, 2.0 ) * vEmberGate;',
  '  if ( a < 0.003 ) discard;',
  '  gl_FragColor = vec4( col, a );',
  '}',
].join('\n');
export const HAZE_SHADER_SOURCES = Object.freeze({
  hazeVertex: HAZE_VERTEX_SHADER, hazeFragment: HAZE_FRAGMENT_SHADER,
  emberVertex: EMBER_VERTEX_SHADER, emberFragment: EMBER_FRAGMENT_SHADER,
  programKey: 'v49-campfire-heat-haze-1',
});

/** ③ 옵션 정규화 — fail-closed. */
export function normalizeHazeOptions(opts) {
  const label = 'haze';
  const input = assertOptionKeys(opts, HAZE_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? HAZE_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(HAZE_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = HAZE_PRESETS[presetName];
  const o = { preset: presetName };
  for (const k of Object.keys(HAZE_RANGES)) {
    const base = preset[k] === undefined ? HAZE_DEFAULTS[k] : preset[k];
    const v = input[k] === undefined ? base : input[k];
    o[k] = readNumRange(v, HAZE_RANGES[k], k, label);
  }
  o.hazeColor = input.hazeColor === undefined ? preset.hazeColor : readHexColor(input.hazeColor, 'hazeColor', label);
  o.emberColorHot = input.emberColorHot === undefined ? preset.emberColorHot : readHexColor(input.emberColorHot, 'emberColorHot', label);
  o.emberColorCool = input.emberColorCool === undefined ? preset.emberColorCool : readHexColor(input.emberColorCool, 'emberColorCool', label);
  o.name = readName(input.name, HAZE_DEFAULTS.name, label);
  if (!(o.plumeRadius <= o.plumeHeight * 2)) throw new RangeError(label + ': plumeRadius 는 plumeHeight*2 이하여야 합니다');
  return Object.freeze(o);
}

/* ── ③ CPU 미러 (GLSL v49H* · ember 와 동일 수식) ── */
export function hazeHashCPU(x, y) {
  return fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453123);
}
export function hazeNoiseCPU(x, y) {
  const ix = Math.floor(x); const iy = Math.floor(y);
  const fx = x - ix; const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx); const uy = fy * fy * (3 - 2 * fy);
  const a = hazeHashCPU(ix, iy);
  const b = hazeHashCPU(ix + 1, iy);
  const c = hazeHashCPU(ix, iy + 1);
  const d = hazeHashCPU(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
export function hazeFbmCPU(x, y) {
  return 0.58 * hazeNoiseCPU(x, y) + 0.28 * hazeNoiseCPU(x * 2.03 + 13.1, y * 2.03 + 7.7) + 0.14 * hazeNoiseCPU(x * 4.01 + 31.3, y * 4.01 + 5.9);
}
/** 아지랑이 빌보드 알파 CPU 미러 — u,v∈[0,1], time(초), opt(normalizeHazeOptions 또는 동일 필드). */
export function hazeShimmerCPU(u, v, time, opt) {
  const y = clamp(v, 0, 1);
  const x = (clamp(u, 0, 1) - 0.5) * 2;
  const hgt = Math.max(opt.plumeHeight, 0.1);
  const rise = time * opt.riseSpeed / hgt;
  const seed = opt.seed || 0;
  const wob = Math.sin(y * 6.5 - time * (1.4 + opt.riseSpeed * 0.5) + seed * 3.0) * 0.06;
  const nx = x + wob;
  const qx = nx * Math.max(opt.shimmerFreq, 0.2) * 0.6;
  const qy = (y * 1.6 - rise) * 1.15;
  const n1 = hazeFbmCPU(qx + seed * 4.1, qy);
  const n2 = hazeFbmCPU(qx * 1.9 + 5.3, qy * 1.9 - rise * 0.6 + seed * 2.3);
  const wave = 0.5 + 0.5 * Math.sin((y * 9.0 - time * (2.2 + opt.riseSpeed * 0.9)) + (n1 - 0.5) * 5.0 + Math.sin(nx * 6.5 + y * 5.0 + time * 1.3) * 1.4);
  const streak = sstep(0.58, 0.93, wave) * (0.45 + 0.55 * n2);
  const rad = 0.30 + 0.62 * y;
  const edge = 1 - sstep(rad * 0.45, rad, Math.abs(nx));
  const fadeTop = 1 - sstep(0.48, 1.0, y);
  const fadeBottom = sstep(0, 0.14, y);
  const amt = clamp(streak * edge * fadeTop * fadeBottom, 0, 1);
  const alpha = amt * opt.hazeOpacity * (1.0 + opt.shimmerStrength * 2.0);
  return Object.freeze({ alpha, amt, streak, edge, fadeTop, fadeBottom, n1, n2 });
}
/** 결정론 불티 시드 i → [seedA, seedB] ∈ [0,1). */
export function emberSeedCPU(i) {
  const a = fract(Math.sin((i + 1) * 12.9898 + 4.1) * 43758.5453);
  const b = fract(Math.sin((i + 1) * 78.233 + 9.7) * 24634.6345);
  return Object.freeze([a, b]);
}
/** 불티 파티클 CPU 미러 — 로컬 기준위치 position, 시드 a·b, 시간, opt → { x,y,z, life, gate, size, flicker, colorMix, alpha }. */
export function emberParticleCPU(position, seedA, seedB, time, opt) {
  const life = Math.max(opt.emberLife, 0.1);
  const ph = fract(time / life + seedA);
  const t = time * 1.6 + seedB * 37.0;
  const drift = opt.emberSpread * (0.35 + 0.65 * seedB);
  let x = position[0]; let y = position[1]; let z = position[2];
  x += Math.sin(t + seedA * TAU) * drift * (0.35 + ph) + Math.sin(t * 0.41 + 1.7) * opt.emberTurbulence * ph;
  z += Math.cos(t * 0.87 + seedA * 4.1) * drift * (0.35 + ph) + Math.cos(t * 0.53 + 0.6) * opt.emberTurbulence * ph;
  y += ph * opt.emberSpeed * life + Math.sin(t * 1.3 + seedB * 9.0) * opt.emberTurbulence * 0.35 * ph;
  const gate = sstep(0, 0.10, ph) * (1 - sstep(0.45, 1.0, ph));
  const size = opt.emberSize * (0.55 + 0.65 * seedB) * gate;
  const flicker = 0.62 + 0.38 * Math.sin(time * opt.emberFlicker + seedB * 41.0);
  const colorMix = sstep(0.12, 0.95, ph);
  const alpha = gate * flicker * opt.emberOpacity;
  return Object.freeze({ x, y, z, life: ph, gate, size, flicker, colorMix, alpha });
}

/* ════════════════════════════════════════════════════════════════════════
   ③ 생성기 — createHeatHaze(THREE, opts)
   ════════════════════════════════════════════════════════════════════════ */
export function createHeatHaze(THREE, opts) {
  const label = 'darkchoco_locomotion_puddle_haze_v49.createHeatHaze';
  assertThree(THREE, ['Color', 'Vector4', 'ShaderMaterial', 'AdditiveBlending'], label);
  const o = normalizeHazeOptions(opts);
  const uTime = { value: 0 };
  const U = {
    uHazeTime: uTime,
    uHazeA: { value: new THREE.Vector4(o.riseSpeed, o.shimmerStrength, o.shimmerFreq, o.emberFlicker) },
    uHazeB: { value: new THREE.Vector4(o.plumeHeight, o.hazeOpacity, o.plumeRadius, 1) },
    uHazeColor: { value: new THREE.Vector4(...hexToLinear(o.hazeColor), o.seed) },
    uEmberTime: uTime,
    uEmberA: { value: new THREE.Vector4(o.emberLife, o.emberSpeed, o.emberSpread, o.emberTurbulence) },
    uEmberB: { value: new THREE.Vector4(o.emberSize, o.emberFlicker, o.emberOpacity, 1) },
    uEmberHot: { value: new THREE.Vector4(...hexToLinear(o.emberColorHot), 0) },
    uEmberCool: { value: new THREE.Vector4(...hexToLinear(o.emberColorCool), 0) },
  };
  const state = { preset: o.preset, enabled: true, time: 0, name: o.name, emberFlickerMode: true };
  const materials = [];
  let disposed = false;
  let updateCount = 0;
  let report = null;

  function makeMaterial(params, uniformNames, vertexShader, fragmentShader) {
    const pin = params === undefined || params === null ? {} : params;
    if (!isPlainObject(pin)) throw new TypeError(label + ': 머티리얼 params 는 객체여야 합니다');
    for (const k of Object.keys(pin)) {
      if (HAZE_MATERIAL_PARAM_KEYS.indexOf(k) < 0) throw new TypeError(label + ': 머티리얼 알 수 없는 파라미터 ' + k);
    }
    const uniforms = {};
    for (const n of uniformNames) uniforms[n] = U[n];
    const mat = new THREE.ShaderMaterial(Object.assign({
      uniforms, vertexShader, fragmentShader,
      transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, toneMapped: false,
    }, pin));
    mat.userData = Object.assign({}, mat.userData || {}, { v49HazeKind: fragmentShader === HAZE_FRAGMENT_SHADER ? 'haze' : 'ember' });
    materials.push(mat);
    return mat;
  }
  function createHazeMaterial(params) { return makeMaterial(params, HAZE_UNIFORM_NAMES, HAZE_VERTEX_SHADER, HAZE_FRAGMENT_SHADER); }
  function createEmberMaterial(params) {
    return makeMaterial(params, EMBER_UNIFORM_NAMES, EMBER_VERTEX_SHADER, EMBER_FRAGMENT_SHADER);
  }

  function applyPreset(name) {
    if (typeof name !== 'string' || !hasOwn(HAZE_PRESETS, name)) return false;
    const next = normalizeHazeOptions(Object.assign({}, HAZE_PRESETS[name], { seed: U.uHazeColor.value.w, name: state.name }));
    U.uHazeA.value.set(next.riseSpeed, next.shimmerStrength, next.shimmerFreq, next.emberFlicker);
    U.uHazeB.value.set(next.plumeHeight, next.hazeOpacity, next.plumeRadius, U.uHazeB.value.w);
    U.uHazeColor.value.set(...hexToLinear(next.hazeColor), next.seed);
    U.uEmberA.value.set(next.emberLife, next.emberSpeed, next.emberSpread, next.emberTurbulence);
    U.uEmberB.value.set(next.emberSize, next.emberFlicker, next.emberOpacity, U.uEmberB.value.w);
    U.uEmberHot.value.set(...hexToLinear(next.emberColorHot), 0);
    U.uEmberCool.value.set(...hexToLinear(next.emberColorCool), 0);
    state.preset = name;
    return true;
  }
  const setters = {
    setRiseSpeed(v) { if (!isFiniteNum(v)) return false; U.uHazeA.value.x = clamp(v, HAZE_RANGES.riseSpeed[0], HAZE_RANGES.riseSpeed[1]); return true; },
    setShimmerStrength(v) { if (!isFiniteNum(v)) return false; U.uHazeA.value.y = clamp(v, HAZE_RANGES.shimmerStrength[0], HAZE_RANGES.shimmerStrength[1]); return true; },
    setShimmerFreq(v) { if (!isFiniteNum(v)) return false; U.uHazeA.value.z = clamp(v, HAZE_RANGES.shimmerFreq[0], HAZE_RANGES.shimmerFreq[1]); return true; },
    setPlumeHeight(v) { if (!isFiniteNum(v)) return false; U.uHazeB.value.x = clamp(v, HAZE_RANGES.plumeHeight[0], HAZE_RANGES.plumeHeight[1]); return true; },
    setHazeOpacity(v) { if (!isFiniteNum(v)) return false; U.uHazeB.value.y = clamp(v, HAZE_RANGES.hazeOpacity[0], HAZE_RANGES.hazeOpacity[1]); return true; },
    setPlumeRadius(v) { if (!isFiniteNum(v)) return false; U.uHazeB.value.z = clamp(v, HAZE_RANGES.plumeRadius[0], HAZE_RANGES.plumeRadius[1]); return true; },
    setEmberLife(v) { if (!isFiniteNum(v)) return false; U.uEmberA.value.x = clamp(v, HAZE_RANGES.emberLife[0], HAZE_RANGES.emberLife[1]); return true; },
    setEmberSpeed(v) { if (!isFiniteNum(v)) return false; U.uEmberA.value.y = clamp(v, HAZE_RANGES.emberSpeed[0], HAZE_RANGES.emberSpeed[1]); return true; },
    setEmberSpread(v) { if (!isFiniteNum(v)) return false; U.uEmberA.value.z = clamp(v, HAZE_RANGES.emberSpread[0], HAZE_RANGES.emberSpread[1]); return true; },
    setEmberTurbulence(v) { if (!isFiniteNum(v)) return false; U.uEmberA.value.w = clamp(v, HAZE_RANGES.emberTurbulence[0], HAZE_RANGES.emberTurbulence[1]); return true; },
    setEmberSize(v) { if (!isFiniteNum(v)) return false; U.uEmberB.value.x = clamp(v, HAZE_RANGES.emberSize[0], HAZE_RANGES.emberSize[1]); return true; },
    setEmberFlicker(v) { if (!isFiniteNum(v)) return false; U.uEmberB.value.y = clamp(v, HAZE_RANGES.emberFlicker[0], HAZE_RANGES.emberFlicker[1]); U.uHazeA.value.w = U.uEmberB.value.y; return true; },
    setEmberOpacity(v) { if (!isFiniteNum(v)) return false; U.uEmberB.value.z = clamp(v, HAZE_RANGES.emberOpacity[0], HAZE_RANGES.emberOpacity[1]); return true; },
    setHazeColor(hex) {
      if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
      U.uHazeColor.value.set(...hexToLinear(hex), U.uHazeColor.value.w);
      return true;
    },
    setEmberColors(hot, cool) {
      if (typeof hot !== 'string' || !HEX_RE.test(hot) || typeof cool !== 'string' || !HEX_RE.test(cool)) return false;
      U.uEmberHot.value.set(...hexToLinear(hot), 0);
      U.uEmberCool.value.set(...hexToLinear(cool), 0);
      return true;
    },
    setSeed(v) { if (!isFiniteNum(v)) return false; U.uHazeColor.value.w = clamp(v, HAZE_RANGES.seed[0], HAZE_RANGES.seed[1]); return true; },
    setEnabled(flag) {
      if (typeof flag !== 'boolean') return false;
      state.enabled = flag;
      U.uHazeB.value.w = flag ? 1 : 0;
      U.uEmberB.value.w = flag ? 1 : 0;
      return true;
    },
  };
  function update(dt) {
    if (disposed) return;
    const step = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
    if (state.enabled) { state.time += step; updateCount += 1; }
    uTime.value = state.time;
  }
  function seek(t) {
    if (!isFiniteNum(t)) return false;
    state.time = Math.max(0, t);
    uTime.value = state.time;
    return true;
  }
  function getState() {
    return Object.freeze({
      preset: state.preset, enabled: state.enabled, name: state.name, time: state.time,
      riseSpeed: U.uHazeA.value.x, shimmerStrength: U.uHazeA.value.y, shimmerFreq: U.uHazeA.value.z,
      plumeHeight: U.uHazeB.value.x, hazeOpacity: U.uHazeB.value.y, plumeRadius: U.uHazeB.value.z,
      emberLife: U.uEmberA.value.x, emberSpeed: U.uEmberA.value.y, emberSpread: U.uEmberA.value.z, emberTurbulence: U.uEmberA.value.w,
      emberSize: U.uEmberB.value.x, emberFlicker: U.uEmberB.value.y, emberOpacity: U.uEmberB.value.z, seed: U.uHazeColor.value.w,
      materials: materials.length,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 0, lightsAdded: 0, textures: 0, geometries: 0,
      mappedUniforms: HAZE_ALL_UNIFORM_NAMES.length, hazeUniforms: HAZE_UNIFORM_NAMES.length, emberUniforms: EMBER_UNIFORM_NAMES.length,
      materials: materials.length, updates: updateCount, disposed,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let disposedMats = 0; let errors = 0;
    try {
      for (const m of materials) { if (m && typeof m.dispose === 'function') m.dispose(); disposedMats += 1; }
      materials.length = 0;
    } catch (e) { errors += 1; }
    state.enabled = false; U.uHazeB.value.w = 0; U.uEmberB.value.w = 0;
    report = Object.freeze({ disposed: true, materials: disposedMats, textures: 0, drawCallsAdded: 0, lightsAdded: 0, errors });
    return report;
  }

  return {
    kind: 'campfire_heat_haze', name: o.name, uniforms: U, uTime,
    createHazeMaterial, createEmberMaterial,
    setPreset: applyPreset,
    ...setters,
    update, seek, getState, getStats, stats: getStats(), dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   설명 핸들 (brief 이름 그대로 · 동결)
   ════════════════════════════════════════════════════════════════════════ */
export const LocomotionAccelBlendV49 = Object.freeze({
  id: 'LocomotionAccelBlendV49', create: createLocomotionBlend,
  defaults: LOCO_DEFAULTS, ranges: LOCO_RANGES, presets: LOCO_PRESETS,
});
export const StonePuddleMicroV49 = Object.freeze({
  id: 'StonePuddleMicroV49', create: createStonePuddles,
  defaults: PUDDLE_DEFAULTS, ranges: PUDDLE_RANGES, presets: PUDDLE_PRESETS,
  uniformNames: PUDDLE_UNIFORM_NAMES, shaderSources: PUDDLE_SHADER_SOURCES, maxDiscs: PUDDLE_MAX_DISCS,
  programKey: 'v49-stone-puddle-micro-1', patchKey: PUDDLE_PATCH_KEY,
});
export const CampfireHeatHazeV49 = Object.freeze({
  id: 'CampfireHeatHazeV49', create: createHeatHaze,
  defaults: HAZE_DEFAULTS, ranges: HAZE_RANGES, presets: HAZE_PRESETS,
  uniformNames: HAZE_UNIFORM_NAMES, emberUniformNames: EMBER_UNIFORM_NAMES, allUniformNames: HAZE_ALL_UNIFORM_NAMES,
  shaderSources: HAZE_SHADER_SOURCES, programKey: 'v49-campfire-heat-haze-1',
});

const DEFAULT_EXPORT = Object.freeze({
  MODULE_ID, MODULE_VERSION,
  LOCO_PRESETS, LOCO_DEFAULTS, LOCO_RANGES,
  PUDDLE_PRESETS, PUDDLE_DEFAULTS, PUDDLE_RANGES, PUDDLE_UNIFORM_NAMES, PUDDLE_SHADER_SOURCES, PUDDLE_MAX_DISCS,
  HAZE_PRESETS, HAZE_DEFAULTS, HAZE_RANGES, HAZE_UNIFORM_NAMES, EMBER_UNIFORM_NAMES, HAZE_ALL_UNIFORM_NAMES, HAZE_SHADER_SOURCES,
  HAZE_VERTEX_SHADER, HAZE_FRAGMENT_SHADER, EMBER_VERTEX_SHADER, EMBER_FRAGMENT_SHADER,
  LocomotionAccelBlendV49, StonePuddleMicroV49, CampfireHeatHazeV49,
  createLocomotionBlend, createStonePuddles, createHeatHaze,
  normalizeLocomotionOptions, normalizePuddleOptions, normalizeHazeOptions,
  locomotionInputCPU, locomotionSmoothCurveCPU, locomotionWeightsCPU, locomotionTargetSpeedCPU, locomotionTurnLeanCPU,
  locomotionStrideCPU, locomotionPoseMixCPU, locomotionStepCPU,
  injectPuddleVertex, injectPuddleFragment, puddleHashCPU, puddleNoiseCPU, puddleMaskCPU, puddleFresnelCPU, puddleSkyCPU,
  puddleRippleNormalCPU, puddleShadeCPU,
  hazeHashCPU, hazeNoiseCPU, hazeFbmCPU, hazeShimmerCPU, emberSeedCPU, emberParticleCPU,
});
export default DEFAULT_EXPORT;
