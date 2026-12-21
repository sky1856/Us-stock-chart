// darkchoco_atmosphere_wetness_boss_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.6 (차기 8탄)
//   「구름 그림자 · 공기 산란 · 실시간 비 젖음/서리 표면 변조 · 보스전 3D 다중 장판/텔레그래프」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~7탄/모바일 파일 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0 · Math.random 없음 · DOM 없음 · 결정론 · HalfFloat/렌더타깃 0.
//
//  ■ ① CloudShadowScatterV49 — createCloudShadowScatter(THREE, opts) — 구름 그림자 & 원경 햇살 공기 산란 (1드로우콜 패치)
//    · MeshStandardMaterial / MeshPhysicalMaterial 에 onBeforeCompile 인플레이스 패치(추가 메시·추가 드로우콜 0).
//      지면·건물·성벽 위로 바람 방향을 따라 흐르는 구름 그림자와, 먼 거리 햇살의 공기 산란을 같은 1드로우콜 안에서 입힌다.
//    · 구름 그림자 — 태양 방향 sunDir 로 높이 cloudHeight 의 가상 구름층에 월드 좌표를 투영(tHit=(H-y)/S.y, cp = xz − S.xz·tHit)하고
//      바람 오프셋(windDir·windSpeed·uCloudTime)만큼 흐르는 3옥타브 값노이즈 FBM(절차 · 텍스처 0)으로 밀도를 구한다.
//      density = smoothstep(thr−softness, thr+softness, n), thr = mix(0.78, 0.22, coverage)
//      → diffuseColor *= mix(1, shadowTint, density·shadowStrength) (시원한 파란 회색 그늘).
//    · 공기 산란 — 카메라→표면 시선 방향과 sunDir 의 내적 mu 로 glow=pow(mu, scatterPower),
//      haze = 1−exp(−dist·scatterDensity), amt = clamp(haze·scatterStrength, 0, scatterMax)
//      → gl_FragColor.rgb = col·(1−amt·0.45) + scatterColor·(0.30+0.90·glow)·amt (먼 곳일수록 따뜻하게 감기는 원경 햇살 공기).
//    · 앵커: 버텍스 `#include <common>` · `#include <project_vertex>`(INSTANCING 반영), 프래그먼트 `#include <common>` ·
//      `#include <map_fragment>`(그림자) · `#include <output_fragment>`(산란). 추가 텍스처 0 · HalfFloat 0.
//    · uCloudTime 이 시간 uniform — update(dt≤0.25) 가 자동 누적하고 seek(t) 로 결정론 시킹.
//    · 옵션(fail-closed): coverage · softness · shadowStrength · cloudScale · cloudHeight · windAngle · windSpeed · sunDir ·
//      scatterStrength · scatterPower · scatterDensity · scatterMax · shadowTint · scatterColor · seed · name.
//    · 런타임: attach(mesh|material|group) → 새 패치 수 · detach(target) · createMaterial(params) ·
//      setCoverage · setSoftness · setShadowStrength · setScatterStrength · setScatterPower · setScatterDensity ·
//      setSunDir · setWind · setColors · setCloudHeight · setEnabled · update(dt≤0.25) · seek(t) · getState · getStats · stats · dispose(멱등·원복).
//    · 순수 함수: cloudSampleCPU · cloudScatterCPU · cloudApplyCPU · injectCloudShadowVertex · injectCloudShadowFragment ·
//      normalizeCloudShadowOptions.
//
//  ■ ② WeatherSurfaceModulatorV49 — createWeatherSurfaceModulator(THREE, opts) — 실시간 비 젖음/서리 표면 변조 (1드로우콜 패치)
//    · MeshStandardMaterial / MeshPhysicalMaterial 에 onBeforeCompile 패치(추가 드로우콜 0 · 텍스처 0).
//      바닥·돌·갑옷 재질의 roughness·albedo·반사광(sheen)을 날씨 상태(clear · rain · storm · freeze)에 따라 실시간 변조한다.
//    · 상태 프리셋 — clear(wet 0 · frost 0 · sheen 0) · rain(wet 0.85 · sheen 0.85) · storm(wet 1 · sheen 1) ·
//      freeze(wet 0.15 · frost 1 · sheen 0.35). setWeather(state) 는 목표를 바꾸고 update(dt) 가 blendTime 동안 선형 보간한다.
//    · 젖음 — roughnessFactor *= (1 − wetRoughDrop·wet), albedo *= (1 − wetDarken·wet) (물이 스며 어둡고 매끈해짐),
//      wet sheen = sheenColor · pow(1−N·V, sheenPower) · wet·sheen (눈부신 하늘 반사) 을 output 뒤에 가산.
//    · 서리 — 윗면/엣지(normal.y ↑)와 절차 노이즈 가장자리에 frostColor 를 블렌드하고 roughness 를 frostRough 쪽으로 올린다.
//    · 앵커: 버텍스 `#include <common>` · `#include <beginnormal_vertex>` · `#include <project_vertex>`,
//      프래그먼트 `#include <common>` · `#include <map_fragment>` · `#include <roughnessmap_fragment>` · `#include <output_fragment>`.
//    · 옵션(fail-closed): weather · blendTime · wetRoughDrop · frostRough · wetDarken · sheenStrength · sheenPower ·
//      frostEdgeLo · frostEdgeHi · frostAmount · noiseScale · sheenColor · frostColor · seed · name.
//    · 런타임: attach/detach/createMaterial · setWeather · snapWeather · setBlendTime · setSheenStrength · setSheenPower ·
//      setFrostAmount · setWetRoughDrop · setFrostRough · setWetDarken · setFrostEdge · setNoiseScale · setColors · setEnabled ·
//      update(dt≤0.25) · seek(t) · getState · getStats · stats · dispose(멱등·원복).
//    · 순수 함수: weatherStateTargetCPU · wsmBlendCPU · wsmFrostMaskCPU · wsmRoughnessCPU · wsmAlbedoCPU · wsmSheenCPU ·
//      wsmApplyCPU · injectWeatherVertex · injectWeatherFragment · normalizeWeatherOptions.
//
//  ■ ③ BossTelegraph3DV49 — createBossTelegraph3D(THREE, opts) — 보스전 3D 다중 장판 & 텔레그래프 3종 (각 1드로우콜)
//    · fan_breath 「부채꼴 브레스」 — 각도(spreadDeg) 부채꼴 · 중심에서 바깥으로 차오르는 충전 게이지(charge) · 테두리 림 · 폭발 섬광/충격 링.
//    · donut_ring 「도넛 안전지대」 — 안쪽(innerRatio) 안전 쿨톤 힌트 + 바깥 링 경고 해치 · 링 안쪽→바깥 충전 게이지 · 폭발 링.
//    · charge_lane 「직선 돌진 레인」 — 직선 레인 경고 화살표(셰브런 스크롤) · 보스→전방 충전 게이지 · 화염 궤적/폭발.
//    · 3종 모두 단일 PlaneGeometry(1,1) 를 눕힌 지면 쿼드 1장 · ShaderMaterial · 텍스처 0 · 결정론(해시) · 1회성 재생(duration).
//      페이즈: progress 0→chargeRatio = 텔레그래프(충전 게이지 0→1), 그 뒤 duration 까지 = 폭발(flash 1→0). uCharge/uFlash uniform.
//      facing 은 도(°) — 0 = −Z(북), 90 = +X(동) 방향으로 mesh.rotation.y = −facingRad.
//    · 옵션(fail-closed): parent · seed · intensityScale · radiusScale.
//    · 런타임: play(id,{x,y,z,facing,radius,spreadDeg,outerRadius,innerRatio,length,width,duration,chargeRatio,intensity}) · stop ·
//      stopAll · update(dt≤0.25 자동 종료) · seek(id,t) · getFrame · getActive · getState · getStats · stats · dispose(멱등·부모 분리).
//    · 순수 함수: telegraphFrameCPU · telegraphShapeCPU · normalizeTelegraphParams · normalizeBossTelegraphOptions.
//
//  · 생성 옵션·런타임 파라미터는 fail-closed(알 수 없는 키 · 타입 · 범위 밖 → 예외), 런타임 입력은 무시/클램프.
//  · 검증: qa/test_darkchoco_v49_part8.js (Node · 실제 r147 three.min.js) · qa/lint_modules.py
//          qa/v49_part8_preview.html + qa/smoke_darkchoco_v49_part8.py (Playwright WebGL2 1920×1080 실렌더 시트)
//          → /workspace/downloads/darkchoco-v49-part8.png
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_atmosphere_wetness_boss_v49';
export const MODULE_VERSION = '49.6.0';

const TAU = Math.PI * 2;
const DEG2RAD = Math.PI / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const fract = (x) => x - Math.floor(x);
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
/** 결정론 정수 해시 [0,1) — 정수 좌표 + 정수 시드. */
function hash2i(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** 값노이즈 (비주기) — CPU 미러용. */
function valueNoise2CPU(x, y, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2i(xi, yi, seed);
  const b = hash2i(xi + 1, yi, seed);
  const c = hash2i(xi, yi + 1, seed);
  const d = hash2i(xi + 1, yi + 1, seed);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
function fbm2CPU(x, y, octaves, seed) {
  let sum = 0; let amp = 0.55; let norm = 0;
  let px = x; let py = y;
  for (let o = 0; o < octaves; o += 1) {
    sum += amp * valueNoise2CPU(px, py, seed + o * 31);
    norm += amp;
    amp *= 0.5;
    px = px * 2.03 + 17.1;
    py = py * 2.03 + 9.7;
  }
  return norm > 0 ? sum / norm : 0;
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
  if (!isFiniteNum(v) || !isInt(v)) throw new TypeError(label + ': ' + name + ' 는 정수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readHexColor(v, name, label) {
  if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) throw new TypeError(label + ': ' + name + ' 는 #RRGGBB 문자열이어야 합니다');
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

/* ════════════════════════════════════════════════════════════════════════
   공용 onBeforeCompile 패치 키트 — Standard/PhysicalMaterial 인플레이스 패치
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
  let patchSeq = 0;
  let compileCount = 0;
  function patchMaterial(mat) {
    if (records.has(mat)) return false;
    if (!isSupportedStandardMaterial(mat)) return false;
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
   ■ ① CloudShadowScatterV49 — 구름 그림자 & 원경 햇살 공기 산란
   ════════════════════════════════════════════════════════════════════════ */
export const CLOUD_DEFAULTS = Object.freeze({
  coverage: 0.52, softness: 0.2, shadowStrength: 0.55, cloudScale: 0.035, cloudHeight: 26,
  windAngle: 35, windSpeed: 0.55, sunDir: Object.freeze([-0.42, 0.68, 0.6]),
  scatterStrength: 0.6, scatterPower: 6, scatterDensity: 0.012, scatterMax: 0.75,
  shadowTint: '#8090ad', scatterColor: '#ffd08a', seed: 49, name: 'v49_cloud_shadow_scatter',
});
export const CLOUD_RANGES = Object.freeze({
  coverage: Object.freeze([0.05, 0.95]), softness: Object.freeze([0.02, 0.6]), shadowStrength: Object.freeze([0, 1]),
  cloudScale: Object.freeze([0.004, 0.25]), cloudHeight: Object.freeze([4, 120]), windAngle: Object.freeze([-360, 360]),
  windSpeed: Object.freeze([0, 8]), scatterStrength: Object.freeze([0, 2]), scatterPower: Object.freeze([1, 24]),
  scatterDensity: Object.freeze([0, 0.05]), scatterMax: Object.freeze([0, 1]), seed: Object.freeze([0, 1000000]),
});
const CLOUD_OPTION_KEYS = Object.freeze([
  'coverage', 'softness', 'shadowStrength', 'cloudScale', 'cloudHeight', 'windAngle', 'windSpeed', 'sunDir',
  'scatterStrength', 'scatterPower', 'scatterDensity', 'scatterMax', 'shadowTint', 'scatterColor', 'seed', 'name',
]);
export const CLOUD_UNIFORM_NAMES = Object.freeze([
  'uCloudTime', 'uCloudWind', 'uCloudParams', 'uCloudScatter', 'uCloudSunDir', 'uCloudShadowTint', 'uCloudScatterColor', 'uCloudSeed', 'uCloudEnabled',
]);

const CLOUD_GLSL_NOISE = [
  'float v49CloudHash(vec2 p) {',
  '  p = fract(p * vec2(127.1, 311.7));',
  '  p += dot(p, p + 45.32);',
  '  return fract(p.x * p.y);',
  '}',
  'float v49CloudNoise(vec2 p) {',
  '  vec2 i = floor(p);',
  '  vec2 f = fract(p);',
  '  vec2 u = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(v49CloudHash(i), v49CloudHash(i + vec2(1.0, 0.0)), u.x), mix(v49CloudHash(i + vec2(0.0, 1.0)), v49CloudHash(i + vec2(1.0, 1.0)), u.x), u.y);',
  '}',
  'float v49CloudFbm(vec2 p) {',
  '  float s = 0.0;',
  '  float a = 0.55;',
  '  float n = 0.0;',
  '  for (int i = 0; i < 3; i++) {',
  '    s += a * v49CloudNoise(p);',
  '    n += a;',
  '    a *= 0.5;',
  '    p = p * 2.03 + vec2(17.1, 9.7);',
  '  }',
  '  return s / max(n, 1e-4);',
  '}',
].join('\n');

export const CLOUD_SHADER_SOURCES = Object.freeze({
  vertexPars: [
    'varying vec3 v49CloudWorld;',
  ].join('\n'),
  vertexPos: [
    'vec4 v49CloudWP = vec4(transformed, 1.0);',
    '#ifdef USE_INSTANCING',
    '  v49CloudWP = instanceMatrix * v49CloudWP;',
    '#endif',
    'v49CloudWorld = (modelMatrix * v49CloudWP).xyz;',
  ].join('\n'),
  fragmentPars: [
    'uniform float uCloudTime;',
    'uniform vec4 uCloudWind;',        // (windDirX, windDirZ, windSpeed, cloudScale)
    'uniform vec4 uCloudParams;',      // (coverage, softness, shadowStrength, cloudHeight)
    'uniform vec4 uCloudScatter;',     // (strength, power, density, maxMix)
    'uniform vec3 uCloudSunDir;',
    'uniform vec3 uCloudShadowTint;',
    'uniform vec3 uCloudScatterColor;',
    'uniform float uCloudSeed;',
    'uniform float uCloudEnabled;',
    'varying vec3 v49CloudWorld;',
    CLOUD_GLSL_NOISE,
    'float v49CloudDensity(vec3 wp) {',
    '  vec2 off = uCloudWind.xy * (uCloudWind.z * uCloudTime);',
    '  float tHit = (uCloudParams.w - wp.y) / max(uCloudSunDir.y, 0.12);',
    '  vec2 cp = (wp.xz - uCloudSunDir.xz * tHit) * uCloudWind.w + off + vec2(uCloudSeed * 0.137, uCloudSeed * 0.291);',
    '  float n = v49CloudFbm(cp);',
    '  float thr = mix(0.78, 0.22, uCloudParams.x);',
    '  return smoothstep(thr - uCloudParams.y, thr + uCloudParams.y, n);',
    '}',
    'vec3 v49CloudApplyShadow(vec3 albedo, vec3 wp) {',
    '  if (uCloudEnabled < 0.5) return albedo;',
    '  float d = v49CloudDensity(wp);',
    '  return albedo * mix(vec3(1.0), uCloudShadowTint, clamp(d * uCloudParams.z, 0.0, 1.0));',
    '}',
    'vec3 v49CloudScatterApply(vec3 col, vec3 wp, vec3 camPos) {',
    '  if (uCloudEnabled < 0.5) return col;',
    '  vec3 rd = wp - camPos;',
    '  float dist = length(rd);',
    '  vec3 dir = rd / max(dist, 1e-4);',
    '  float mu = max(dot(dir, uCloudSunDir), 0.0);',
    '  float glow = pow(mu, uCloudScatter.y);',
    '  float haze = 1.0 - exp(-dist * uCloudScatter.z);',
    '  float amt = clamp(haze * uCloudScatter.x, 0.0, uCloudScatter.w);',
    '  vec3 sc = uCloudScatterColor * (0.30 + 0.90 * glow);',
    '  return col * (1.0 - amt * 0.45) + sc * amt;',
    '}',
  ].join('\n'),
  albedoInject: 'diffuseColor.rgb = v49CloudApplyShadow(diffuseColor.rgb, v49CloudWorld);',
  scatterInject: 'gl_FragColor.rgb = v49CloudScatterApply(gl_FragColor.rgb, v49CloudWorld, cameraPosition);',
  programKey: 'v49-cloud-shadow-scatter-1',
});

export function injectCloudShadowVertex(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectCloudShadowVertex: 소스 문자열이 필요합니다');
  if (src.indexOf('v49CloudWorld') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectCloudShadowVertex: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <project_vertex>') < 0) throw new Error('injectCloudShadowVertex: #include <project_vertex> 앵커가 없습니다');
  let out = src.replace('#include <common>', '#include <common>\n' + CLOUD_SHADER_SOURCES.vertexPars);
  out = out.replace('#include <project_vertex>', '#include <project_vertex>\n' + CLOUD_SHADER_SOURCES.vertexPos);
  return out;
}
export function injectCloudShadowFragment(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectCloudShadowFragment: 소스 문자열이 필요합니다');
  if (src.indexOf('v49CloudApplyShadow(') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectCloudShadowFragment: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <map_fragment>') < 0) throw new Error('injectCloudShadowFragment: #include <map_fragment> 앵커가 없습니다');
  if (src.indexOf('#include <output_fragment>') < 0) throw new Error('injectCloudShadowFragment: #include <output_fragment> 앵커가 없습니다');
  let out = src.replace('#include <common>', '#include <common>\n' + CLOUD_SHADER_SOURCES.fragmentPars);
  out = out.replace('#include <map_fragment>', '#include <map_fragment>\n' + CLOUD_SHADER_SOURCES.albedoInject);
  out = out.replace('#include <output_fragment>', '#include <output_fragment>\n' + CLOUD_SHADER_SOURCES.scatterInject);
  return out;
}

export function normalizeCloudShadowOptions(opts) {
  const label = 'normalizeCloudShadowOptions';
  const o = assertOptionKeys(opts, CLOUD_OPTION_KEYS, label);
  const R = CLOUD_RANGES;
  const coverage = o.coverage === undefined ? CLOUD_DEFAULTS.coverage : readNumRange(o.coverage, R.coverage, 'coverage', label);
  const softness = o.softness === undefined ? CLOUD_DEFAULTS.softness : readNumRange(o.softness, R.softness, 'softness', label);
  const shadowStrength = o.shadowStrength === undefined ? CLOUD_DEFAULTS.shadowStrength : readNumRange(o.shadowStrength, R.shadowStrength, 'shadowStrength', label);
  const cloudScale = o.cloudScale === undefined ? CLOUD_DEFAULTS.cloudScale : readNumRange(o.cloudScale, R.cloudScale, 'cloudScale', label);
  const cloudHeight = o.cloudHeight === undefined ? CLOUD_DEFAULTS.cloudHeight : readNumRange(o.cloudHeight, R.cloudHeight, 'cloudHeight', label);
  const windAngle = o.windAngle === undefined ? CLOUD_DEFAULTS.windAngle : readNumRange(o.windAngle, R.windAngle, 'windAngle', label);
  const windSpeed = o.windSpeed === undefined ? CLOUD_DEFAULTS.windSpeed : readNumRange(o.windSpeed, R.windSpeed, 'windSpeed', label);
  const sunDir = readVec3(o.sunDir === undefined ? CLOUD_DEFAULTS.sunDir : o.sunDir, 'sunDir', label, false);
  if (!(sunDir[1] >= 0.05)) throw new RangeError(label + ': sunDir.y 는 0.05 이상이어야 합니다 (태양이 지평선 위)');
  const scatterStrength = o.scatterStrength === undefined ? CLOUD_DEFAULTS.scatterStrength : readNumRange(o.scatterStrength, R.scatterStrength, 'scatterStrength', label);
  const scatterPower = o.scatterPower === undefined ? CLOUD_DEFAULTS.scatterPower : readNumRange(o.scatterPower, R.scatterPower, 'scatterPower', label);
  const scatterDensity = o.scatterDensity === undefined ? CLOUD_DEFAULTS.scatterDensity : readNumRange(o.scatterDensity, R.scatterDensity, 'scatterDensity', label);
  const scatterMax = o.scatterMax === undefined ? CLOUD_DEFAULTS.scatterMax : readNumRange(o.scatterMax, R.scatterMax, 'scatterMax', label);
  const shadowTint = readHexColor(o.shadowTint === undefined ? CLOUD_DEFAULTS.shadowTint : o.shadowTint, 'shadowTint', label);
  const scatterColor = readHexColor(o.scatterColor === undefined ? CLOUD_DEFAULTS.scatterColor : o.scatterColor, 'scatterColor', label);
  const seed = o.seed === undefined ? CLOUD_DEFAULTS.seed : readIntRange(o.seed, R.seed, 'seed', label);
  let name = CLOUD_DEFAULTS.name;
  if (o.name !== undefined) {
    if (typeof o.name !== 'string' || !o.name) throw new TypeError(label + ': name 은 비어 있지 않은 문자열이어야 합니다');
    name = o.name;
  }
  return Object.freeze({
    coverage, softness, shadowStrength, cloudScale, cloudHeight, windAngle, windSpeed, sunDir: Object.freeze(sunDir),
    scatterStrength, scatterPower, scatterDensity, scatterMax, shadowTint, scatterColor, seed, name,
  });
}

/** CPU 미러용 옵션 해석 — 누락 키는 기본값으로 채운다(예외 없음). */
function cloudOptsCPU(opts) {
  const s = opts && typeof opts === 'object' ? opts : {};
  const sunRaw = s.sunDir === undefined ? CLOUD_DEFAULTS.sunDir : s.sunDir;
  let sx = 0; let sy = 1; let sz = 0;
  if (Array.isArray(sunRaw) && sunRaw.length === 3) { sx = sunRaw[0]; sy = sunRaw[1]; sz = sunRaw[2]; }
  else if (sunRaw && typeof sunRaw === 'object') { sx = sunRaw.x; sy = sunRaw.y; sz = sunRaw.z; }
  const sl = Math.hypot(sx, sy, sz) || 1;
  const sunDir = [sx / sl, sy / sl, sz / sl];
  const windAngle = isFiniteNum(s.windAngle) ? s.windAngle : CLOUD_DEFAULTS.windAngle;
  const windRad = windAngle * DEG2RAD;
  return {
    coverage: isFiniteNum(s.coverage) ? s.coverage : CLOUD_DEFAULTS.coverage,
    softness: isFiniteNum(s.softness) ? s.softness : CLOUD_DEFAULTS.softness,
    shadowStrength: isFiniteNum(s.shadowStrength) ? s.shadowStrength : CLOUD_DEFAULTS.shadowStrength,
    cloudScale: isFiniteNum(s.cloudScale) ? s.cloudScale : CLOUD_DEFAULTS.cloudScale,
    cloudHeight: isFiniteNum(s.cloudHeight) ? s.cloudHeight : CLOUD_DEFAULTS.cloudHeight,
    windAngle, windDir: [Math.cos(windRad), Math.sin(windRad)],
    windSpeed: isFiniteNum(s.windSpeed) ? s.windSpeed : CLOUD_DEFAULTS.windSpeed,
    sunDir,
    scatterStrength: isFiniteNum(s.scatterStrength) ? s.scatterStrength : CLOUD_DEFAULTS.scatterStrength,
    scatterPower: isFiniteNum(s.scatterPower) ? s.scatterPower : CLOUD_DEFAULTS.scatterPower,
    scatterDensity: isFiniteNum(s.scatterDensity) ? s.scatterDensity : CLOUD_DEFAULTS.scatterDensity,
    scatterMax: isFiniteNum(s.scatterMax) ? s.scatterMax : CLOUD_DEFAULTS.scatterMax,
    shadowTintLinear: hexToLinear(typeof s.shadowTint === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.shadowTint) ? s.shadowTint : CLOUD_DEFAULTS.shadowTint),
    scatterColorLinear: hexToLinear(typeof s.scatterColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.scatterColor) ? s.scatterColor : CLOUD_DEFAULTS.scatterColor),
    seed: isFiniteNum(s.seed) ? s.seed : CLOUD_DEFAULTS.seed,
    enabled: s.enabled === undefined ? true : !!s.enabled,
  };
}

/** 월드 점 wp=[x,y,z] · 시간 t 에서 구름 밀도(0..1) 와 그림자 배수 rgb — GPU v49CloudDensity/v49CloudApplyShadow 미러. */
export function cloudSampleCPU(wp, t, opts, out) {
  const o = cloudOptsCPU(opts);
  const x = Array.isArray(wp) ? wp[0] : (wp && wp.x) || 0;
  const y = Array.isArray(wp) ? wp[1] : (wp && wp.y) || 0;
  const z = Array.isArray(wp) ? wp[2] : (wp && wp.z) || 0;
  const tt = isFiniteNum(t) ? t : 0;
  const offX = o.windDir[0] * o.windSpeed * tt;
  const offZ = o.windDir[1] * o.windSpeed * tt;
  const tHit = (o.cloudHeight - y) / Math.max(o.sunDir[1], 0.12);
  const cpx = (x - o.sunDir[0] * tHit) * o.cloudScale + offX + o.seed * 0.137;
  const cpz = (z - o.sunDir[2] * tHit) * o.cloudScale + offZ + o.seed * 0.291;
  const n = fbm2CPU(cpx, cpz, 3, o.seed);
  const thr = lerp(0.78, 0.22, o.coverage);
  const density = sstep(thr - o.softness, thr + o.softness, n);
  const k = o.enabled ? clamp(density * o.shadowStrength, 0, 1) : 0;
  const mul = [
    lerp(1, o.shadowTintLinear[0], k),
    lerp(1, o.shadowTintLinear[1], k),
    lerp(1, o.shadowTintLinear[2], k),
  ];
  const res = { noise: n, threshold: thr, density, shade: k, mul, offset: [offX, offZ] };
  if (out && typeof out === 'object') { Object.assign(out, res); return out; }
  return res;
}

/** 원경 공기 산란 — GPU v49CloudScatterApply 미러. 반환 { added:[r,g,b], amt, glow, haze, dist }. */
export function cloudScatterCPU(wp, camPos, opts, out) {
  const o = cloudOptsCPU(opts);
  const x = Array.isArray(wp) ? wp[0] : (wp && wp.x) || 0;
  const y = Array.isArray(wp) ? wp[1] : (wp && wp.y) || 0;
  const z = Array.isArray(wp) ? wp[2] : (wp && wp.z) || 0;
  const cx = Array.isArray(camPos) ? camPos[0] : (camPos && camPos.x) || 0;
  const cy = Array.isArray(camPos) ? camPos[1] : (camPos && camPos.y) || 0;
  const cz = Array.isArray(camPos) ? camPos[2] : (camPos && camPos.z) || 0;
  let dx = x - cx; let dy = y - cy; let dz = z - cz;
  const dist = Math.hypot(dx, dy, dz);
  const inv = dist > 1e-4 ? 1 / dist : 0;
  dx *= inv; dy *= inv; dz *= inv;
  const mu = Math.max(dx * o.sunDir[0] + dy * o.sunDir[1] + dz * o.sunDir[2], 0);
  const glow = Math.pow(mu, o.scatterPower);
  const haze = 1 - Math.exp(-dist * o.scatterDensity);
  const amt = o.enabled ? clamp(haze * o.scatterStrength, 0, o.scatterMax) : 0;
  const gain = 0.30 + 0.90 * glow;
  const added = [
    o.scatterColorLinear[0] * gain * amt,
    o.scatterColorLinear[1] * gain * amt,
    o.scatterColorLinear[2] * gain * amt,
  ];
  const res = { added, amt, glow, haze, dist, mu };
  if (out && typeof out === 'object') { Object.assign(out, res); return out; }
  return res;
}

/** 종합 적용 미러 — albedo 그림자 곱 → 산란 감기. rgb [r,g,b] · wp · camPos · t. */
export function cloudApplyCPU(rgb, wp, camPos, t, opts) {
  const o = cloudOptsCPU(opts);
  const s = cloudSampleCPU(wp, t, o);
  const sc = cloudScatterCPU(wp, camPos, o);
  const base = [rgb[0] * s.mul[0], rgb[1] * s.mul[1], rgb[2] * s.mul[2]];
  const f = 1 - sc.amt * 0.45;
  return [
    base[0] * f + sc.added[0],
    base[1] * f + sc.added[1],
    base[2] * f + sc.added[2],
  ];
}

const CLOUD_PATCH_KEY = 'v49_cloud_shadow_scatter_v1';

export function createCloudShadowScatter(THREE, opts) {
  const label = 'darkchoco_atmosphere_wetness_boss_v49.createCloudShadowScatter';
  assertThree(THREE, ['Color', 'Vector3', 'Vector4', 'MeshStandardMaterial'], label);
  const o = normalizeCloudShadowOptions(opts);
  const windRad = o.windAngle * DEG2RAD;
  const shadowTintLin = hexToLinear(o.shadowTint);
  const scatterColorLin = hexToLinear(o.scatterColor);
  const U = {
    uCloudTime: { value: 0 },
    uCloudWind: { value: new THREE.Vector4(Math.cos(windRad), Math.sin(windRad), o.windSpeed, o.cloudScale) },
    uCloudParams: { value: new THREE.Vector4(o.coverage, o.softness, o.shadowStrength, o.cloudHeight) },
    uCloudScatter: { value: new THREE.Vector4(o.scatterStrength, o.scatterPower, o.scatterDensity, o.scatterMax) },
    uCloudSunDir: { value: new THREE.Vector3(o.sunDir[0], o.sunDir[1], o.sunDir[2]) },
    uCloudShadowTint: { value: new THREE.Color().fromArray(shadowTintLin) },
    uCloudScatterColor: { value: new THREE.Color().fromArray(scatterColorLin) },
    uCloudSeed: { value: o.seed },
    uCloudEnabled: { value: 1 },
  };
  const state = { time: 0, enabled: true, name: o.name };
  let disposed = false;
  let report = null;

  const kit = createPatchKit({
    uniforms: U, uniformNames: CLOUD_UNIFORM_NAMES, patchKey: CLOUD_PATCH_KEY, shaderFlag: '__v49CloudPatchId',
    injectVertex: injectCloudShadowVertex, injectFragment: injectCloudShadowFragment,
  });

  function attach(target) {
    if (disposed || !target) return 0;
    return kit.attach(target);
  }
  function detach(target) {
    if (disposed || !target) return 0;
    return kit.detach(target);
  }
  function createMaterial(params) {
    if (disposed) return null;
    const p = assertMaterialParams(params, label);
    const mat = new THREE.MeshStandardMaterial(Object.assign({}, p));
    if (!kit.patchMaterial(mat)) return null;
    return mat;
  }

  function setCoverage(v) {
    if (disposed || !isFiniteNum(v)) return U.uCloudParams.value.x;
    U.uCloudParams.value.x = clamp(v, CLOUD_RANGES.coverage[0], CLOUD_RANGES.coverage[1]);
    return U.uCloudParams.value.x;
  }
  function setSoftness(v) {
    if (disposed || !isFiniteNum(v)) return U.uCloudParams.value.y;
    U.uCloudParams.value.y = clamp(v, CLOUD_RANGES.softness[0], CLOUD_RANGES.softness[1]);
    return U.uCloudParams.value.y;
  }
  function setShadowStrength(v) {
    if (disposed || !isFiniteNum(v)) return U.uCloudParams.value.z;
    U.uCloudParams.value.z = clamp(v, CLOUD_RANGES.shadowStrength[0], CLOUD_RANGES.shadowStrength[1]);
    return U.uCloudParams.value.z;
  }
  function setCloudHeight(v) {
    if (disposed || !isFiniteNum(v)) return U.uCloudParams.value.w;
    U.uCloudParams.value.w = clamp(v, CLOUD_RANGES.cloudHeight[0], CLOUD_RANGES.cloudHeight[1]);
    return U.uCloudParams.value.w;
  }
  function setScatterStrength(v) {
    if (disposed || !isFiniteNum(v)) return U.uCloudScatter.value.x;
    U.uCloudScatter.value.x = clamp(v, CLOUD_RANGES.scatterStrength[0], CLOUD_RANGES.scatterStrength[1]);
    return U.uCloudScatter.value.x;
  }
  function setScatterPower(v) {
    if (disposed || !isFiniteNum(v)) return U.uCloudScatter.value.y;
    U.uCloudScatter.value.y = clamp(v, CLOUD_RANGES.scatterPower[0], CLOUD_RANGES.scatterPower[1]);
    return U.uCloudScatter.value.y;
  }
  function setScatterDensity(v) {
    if (disposed || !isFiniteNum(v)) return U.uCloudScatter.value.z;
    U.uCloudScatter.value.z = clamp(v, CLOUD_RANGES.scatterDensity[0], CLOUD_RANGES.scatterDensity[1]);
    return U.uCloudScatter.value.z;
  }
  function setSunDir(dir) {
    if (disposed) return null;
    let arr = null;
    if (Array.isArray(dir) && dir.length === 3 && dir.every(isFiniteNum)) arr = [dir[0], dir[1], dir[2]];
    else if (dir && typeof dir === 'object' && isFiniteNum(dir.x) && isFiniteNum(dir.y) && isFiniteNum(dir.z)) arr = [dir.x, dir.y, dir.z];
    if (!arr) return null;
    const len = Math.hypot(arr[0], arr[1], arr[2]);
    if (!(len > 1e-6)) return null;
    const nx = arr[0] / len; const ny = arr[1] / len; const nz = arr[2] / len;
    if (!(ny >= 0.05)) return null;
    U.uCloudSunDir.value.set(nx, ny, nz);
    return [nx, ny, nz];
  }
  function setWind(win) {
    if (disposed || !win || typeof win !== 'object') return null;
    if (isFiniteNum(win.angle)) {
      const a = clamp(win.angle, CLOUD_RANGES.windAngle[0], CLOUD_RANGES.windAngle[1]) * DEG2RAD;
      U.uCloudWind.value.x = Math.cos(a);
      U.uCloudWind.value.y = Math.sin(a);
    }
    if (isFiniteNum(win.speed)) U.uCloudWind.value.z = clamp(win.speed, CLOUD_RANGES.windSpeed[0], CLOUD_RANGES.windSpeed[1]);
    if (isFiniteNum(win.scale)) U.uCloudWind.value.w = clamp(win.scale, CLOUD_RANGES.cloudScale[0], CLOUD_RANGES.cloudScale[1]);
    return [U.uCloudWind.value.x, U.uCloudWind.value.y, U.uCloudWind.value.z, U.uCloudWind.value.w];
  }
  function setColors(cols) {
    if (disposed || !cols || typeof cols !== 'object') return false;
    if (typeof cols.shadowTint === 'string' && /^#[0-9a-fA-F]{6}$/.test(cols.shadowTint)) {
      U.uCloudShadowTint.value.fromArray(hexToLinear(cols.shadowTint));
    }
    if (typeof cols.scatterColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(cols.scatterColor)) {
      U.uCloudScatterColor.value.fromArray(hexToLinear(cols.scatterColor));
    }
    return true;
  }
  function setEnabled(flag) {
    if (disposed) return state.enabled;
    state.enabled = !!flag;
    U.uCloudEnabled.value = state.enabled ? 1 : 0;
    return state.enabled;
  }
  function update(dt) {
    if (disposed || !isFiniteNum(dt)) return state.time;
    const d = clamp(dt, 0, 0.25);
    state.time += d;
    U.uCloudTime.value = state.time;
    return state.time;
  }
  function seek(t) {
    if (disposed || !isFiniteNum(t)) return state.time;
    state.time = Math.max(0, t);
    U.uCloudTime.value = state.time;
    return state.time;
  }
  function getState() {
    return Object.freeze({
      time: state.time, enabled: state.enabled, attached: kit.attachedCount, compiled: kit.compiledCount,
      coverage: U.uCloudParams.value.x, softness: U.uCloudParams.value.y, shadowStrength: U.uCloudParams.value.z,
      cloudHeight: U.uCloudParams.value.w, windX: U.uCloudWind.value.x, windZ: U.uCloudWind.value.y,
      windSpeed: U.uCloudWind.value.z, cloudScale: U.uCloudWind.value.w,
      scatterStrength: U.uCloudScatter.value.x, scatterPower: U.uCloudScatter.value.y,
      scatterDensity: U.uCloudScatter.value.z, scatterMax: U.uCloudScatter.value.w,
      sunDir: Object.freeze([U.uCloudSunDir.value.x, U.uCloudSunDir.value.y, U.uCloudSunDir.value.z]),
      disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 0, textures: 0, halfFloatUsed: false, attachedMaterials: kit.attachedCount,
      compiled: kit.compiledCount, time: state.time,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let materials = 0; let errors = 0;
    try { materials = kit.removeAll(); } catch (e) { errors += 1; }
    state.enabled = false;
    U.uCloudEnabled.value = 0;
    report = Object.freeze({ disposed: true, materials, textures: 0, halfFloatUsed: false, drawCallsAdded: 0, errors });
    return report;
  }

  const handle = {
    kind: 'cloud_shadow_scatter', name: o.name, uniforms: U,
    attach, detach, createMaterial,
    setCoverage, setSoftness, setShadowStrength, setCloudHeight, setScatterStrength, setScatterPower, setScatterDensity,
    setSunDir, setWind, setColors, setEnabled, update, seek, getState, getStats,
    stats: getStats(), dispose,
  };
  return handle;
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② WeatherSurfaceModulatorV49 — 실시간 비 젖음/서리 표면 변조
   ════════════════════════════════════════════════════════════════════════ */
export const WSM_STATES = Object.freeze(['clear', 'rain', 'storm', 'freeze']);
export const WSM_PRESETS = Object.freeze({
  clear: Object.freeze({ wetness: 0, frost: 0, sheen: 0 }),
  rain: Object.freeze({ wetness: 0.85, frost: 0, sheen: 0.85 }),
  storm: Object.freeze({ wetness: 1, frost: 0, sheen: 1 }),
  freeze: Object.freeze({ wetness: 0.15, frost: 1, sheen: 0.35 }),
});
export const WSM_DEFAULTS = Object.freeze({
  weather: 'clear', blendTime: 1.3, wetRoughDrop: 0.62, frostRough: 0.88, wetDarken: 0.34,
  sheenStrength: 0.85, sheenPower: 3.2, frostEdgeLo: 0.35, frostEdgeHi: 0.8, frostAmount: 0.78,
  noiseScale: 0.55, sheenColor: '#cfe2ff', frostColor: '#e8f2ff', seed: 46, name: 'v49_weather_surface',
});
export const WSM_RANGES = Object.freeze({
  blendTime: Object.freeze([0, 10]), wetRoughDrop: Object.freeze([0, 0.9]), frostRough: Object.freeze([0.1, 1]),
  wetDarken: Object.freeze([0, 0.8]), sheenStrength: Object.freeze([0, 2]), sheenPower: Object.freeze([1, 12]),
  frostEdgeLo: Object.freeze([0, 0.95]), frostEdgeHi: Object.freeze([0.05, 1]), frostAmount: Object.freeze([0, 1]),
  noiseScale: Object.freeze([0.05, 4]), seed: Object.freeze([0, 1000000]),
});
const WSM_OPTION_KEYS = Object.freeze([
  'weather', 'blendTime', 'wetRoughDrop', 'frostRough', 'wetDarken', 'sheenStrength', 'sheenPower',
  'frostEdgeLo', 'frostEdgeHi', 'frostAmount', 'noiseScale', 'sheenColor', 'frostColor', 'seed', 'name',
]);
export const WSM_UNIFORM_NAMES = Object.freeze([
  'uWsmState', 'uWsmParams', 'uWsmFrost', 'uWsmSheenColor', 'uWsmFrostColor', 'uWsmTime', 'uWsmSeed',
]);

export const WSM_SHADER_SOURCES = Object.freeze({
  vertexPars: [
    'varying vec3 v49WsmWorld;',
    'varying vec3 v49WsmNormal;',
  ].join('\n'),
  vertexNormal: [
    'vec3 v49WsmON = objectNormal;',
    '#ifdef USE_INSTANCING',
    '  v49WsmON = mat3(instanceMatrix) * v49WsmON;',
    '#endif',
    'v49WsmNormal = normalize(mat3(modelMatrix) * v49WsmON);',
  ].join('\n'),
  vertexPos: [
    'vec4 v49WsmWP = vec4(transformed, 1.0);',
    '#ifdef USE_INSTANCING',
    '  v49WsmWP = instanceMatrix * v49WsmWP;',
    '#endif',
    'v49WsmWorld = (modelMatrix * v49WsmWP).xyz;',
  ].join('\n'),
  fragmentPars: [
    'uniform vec4 uWsmState;',       // (wetness, frost, sheenEffective, enabled)
    'uniform vec4 uWsmParams;',      // (wetRoughDrop, frostRough, wetDarken, sheenPower)
    'uniform vec4 uWsmFrost;',       // (frostEdgeLo, frostEdgeHi, frostAmount, noiseScale)
    'uniform vec3 uWsmSheenColor;',
    'uniform vec3 uWsmFrostColor;',
    'uniform float uWsmTime;',
    'uniform float uWsmSeed;',
    'varying vec3 v49WsmWorld;',
    'varying vec3 v49WsmNormal;',
    'float v49WsmHash(vec2 p) {',
    '  p = fract(p * vec2(127.1, 311.7));',
    '  p += dot(p, p + 45.32);',
    '  return fract(p.x * p.y);',
    '}',
    'float v49WsmNoise(vec2 p) {',
    '  vec2 i = floor(p);',
    '  vec2 f = fract(p);',
    '  vec2 u = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(v49WsmHash(i), v49WsmHash(i + vec2(1.0, 0.0)), u.x), mix(v49WsmHash(i + vec2(0.0, 1.0)), v49WsmHash(i + vec2(1.0, 1.0)), u.x), u.y);',
    '}',
    'float v49WsmFrostMask(vec3 wp, vec3 wn) {',
    '  if (uWsmState.w < 0.5) return 0.0;',
    '  float up = smoothstep(uWsmFrost.x, uWsmFrost.y, wn.y);',
    '  float n1 = v49WsmNoise(wp.xz * uWsmFrost.w + vec2(wp.y * 0.37 + uWsmSeed * 0.11));',
    '  float n2 = v49WsmNoise(wp.xz * uWsmFrost.w * 2.3 + vec2(3.7, 1.9));',
    '  float edge = up * smoothstep(0.56, 0.92, n1 * 0.64 + n2 * 0.36 + up * 0.16);',
    '  return clamp(edge * uWsmFrost.z * uWsmState.y, 0.0, 1.0);',
    '}',
    'vec3 v49WsmApplyAlbedo(vec3 albedo, vec3 wp, vec3 wn) {',
    '  if (uWsmState.w < 0.5) return albedo;',
    '  float wet = clamp(uWsmState.x, 0.0, 1.0);',
    '  float fr = v49WsmFrostMask(wp, wn);',
    '  vec3 wetCol = albedo * (1.0 - uWsmParams.z * wet);',
    '  wetCol *= mix(vec3(1.0), vec3(0.94, 0.98, 1.06), wet);',
    '  return mix(wetCol, uWsmFrostColor, fr);',
    '}',
    'float v49WsmRoughness(float rough, vec3 wp, vec3 wn) {',
    '  if (uWsmState.w < 0.5) return rough;',
    '  float wet = clamp(uWsmState.x, 0.0, 1.0);',
    '  float fr = v49WsmFrostMask(wp, wn);',
    '  float r = rough * (1.0 - uWsmParams.x * wet);',
    '  r = mix(r, uWsmParams.y, fr * 0.85);',
    '  return clamp(r, 0.04, 1.0);',
    '}',
    'vec3 v49WsmSheen(vec3 wn, vec3 wp, vec3 camPos) {',
    '  if (uWsmState.w < 0.5) return vec3(0.0);',
    '  float wet = clamp(uWsmState.x, 0.0, 1.0);',
    '  float sheen = clamp(uWsmState.z, 0.0, 1.0);',
    '  vec3 V = normalize(camPos - wp);',
    '  vec3 N = normalize(wn);',
    '  float ndv = clamp(dot(N, V), 0.0, 1.0);',
    '  float fres = pow(1.0 - ndv, uWsmParams.w);',
    '  float upM = smoothstep(uWsmFrost.x, uWsmFrost.y, N.y);',
    '  float maskW = clamp(wet * sheen * (0.30 + 0.70 * upM), 0.0, 1.0);',
    '  float n = v49WsmNoise(wp.xz * uWsmFrost.w * 3.1 + vec2(wp.y * 0.6 + uWsmTime * 0.35, -uWsmTime * 0.22));',
    '  return uWsmSheenColor * (fres * maskW * (0.55 + 0.45 * n));',
    '}',
  ].join('\n'),
  albedoInject: 'diffuseColor.rgb = v49WsmApplyAlbedo(diffuseColor.rgb, v49WsmWorld, normalize(v49WsmNormal));',
  roughnessInject: 'roughnessFactor = v49WsmRoughness(roughnessFactor, v49WsmWorld, normalize(v49WsmNormal));',
  sheenInject: 'gl_FragColor.rgb += v49WsmSheen(v49WsmNormal, v49WsmWorld, cameraPosition);',
  programKey: 'v49-weather-surface-1',
});

export function injectWeatherVertex(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectWeatherVertex: 소스 문자열이 필요합니다');
  if (src.indexOf('v49WsmWorld') >= 0 || src.indexOf('v49WsmNormal') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectWeatherVertex: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <beginnormal_vertex>') < 0) throw new Error('injectWeatherVertex: #include <beginnormal_vertex> 앵커가 없습니다');
  if (src.indexOf('#include <project_vertex>') < 0) throw new Error('injectWeatherVertex: #include <project_vertex> 앵커가 없습니다');
  let out = src.replace('#include <common>', '#include <common>\n' + WSM_SHADER_SOURCES.vertexPars);
  out = out.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + WSM_SHADER_SOURCES.vertexNormal);
  out = out.replace('#include <project_vertex>', '#include <project_vertex>\n' + WSM_SHADER_SOURCES.vertexPos);
  return out;
}
export function injectWeatherFragment(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectWeatherFragment: 소스 문자열이 필요합니다');
  if (src.indexOf('v49WsmApplyAlbedo(') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectWeatherFragment: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <map_fragment>') < 0) throw new Error('injectWeatherFragment: #include <map_fragment> 앵커가 없습니다');
  if (src.indexOf('#include <roughnessmap_fragment>') < 0) throw new Error('injectWeatherFragment: #include <roughnessmap_fragment> 앵커가 없습니다');
  if (src.indexOf('#include <output_fragment>') < 0) throw new Error('injectWeatherFragment: #include <output_fragment> 앵커가 없습니다');
  let out = src.replace('#include <common>', '#include <common>\n' + WSM_SHADER_SOURCES.fragmentPars);
  out = out.replace('#include <map_fragment>', '#include <map_fragment>\n' + WSM_SHADER_SOURCES.albedoInject);
  out = out.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + WSM_SHADER_SOURCES.roughnessInject);
  out = out.replace('#include <output_fragment>', '#include <output_fragment>\n' + WSM_SHADER_SOURCES.sheenInject);
  return out;
}

export function normalizeWeatherOptions(opts) {
  const label = 'normalizeWeatherOptions';
  const o = assertOptionKeys(opts, WSM_OPTION_KEYS, label);
  const R = WSM_RANGES;
  const weather = o.weather === undefined ? WSM_DEFAULTS.weather : o.weather;
  if (typeof weather !== 'string' || WSM_STATES.indexOf(weather) < 0) throw new RangeError(label + ': weather 는 ' + WSM_STATES.join(' · ') + ' 중 하나여야 합니다');
  const blendTime = o.blendTime === undefined ? WSM_DEFAULTS.blendTime : readNumRange(o.blendTime, R.blendTime, 'blendTime', label);
  const wetRoughDrop = o.wetRoughDrop === undefined ? WSM_DEFAULTS.wetRoughDrop : readNumRange(o.wetRoughDrop, R.wetRoughDrop, 'wetRoughDrop', label);
  const frostRough = o.frostRough === undefined ? WSM_DEFAULTS.frostRough : readNumRange(o.frostRough, R.frostRough, 'frostRough', label);
  const wetDarken = o.wetDarken === undefined ? WSM_DEFAULTS.wetDarken : readNumRange(o.wetDarken, R.wetDarken, 'wetDarken', label);
  const sheenStrength = o.sheenStrength === undefined ? WSM_DEFAULTS.sheenStrength : readNumRange(o.sheenStrength, R.sheenStrength, 'sheenStrength', label);
  const sheenPower = o.sheenPower === undefined ? WSM_DEFAULTS.sheenPower : readNumRange(o.sheenPower, R.sheenPower, 'sheenPower', label);
  const frostEdgeLo = o.frostEdgeLo === undefined ? WSM_DEFAULTS.frostEdgeLo : readNumRange(o.frostEdgeLo, R.frostEdgeLo, 'frostEdgeLo', label);
  const frostEdgeHi = o.frostEdgeHi === undefined ? WSM_DEFAULTS.frostEdgeHi : readNumRange(o.frostEdgeHi, R.frostEdgeHi, 'frostEdgeHi', label);
  if (!(frostEdgeHi > frostEdgeLo)) throw new RangeError(label + ': frostEdgeHi 는 frostEdgeLo 보다 커야 합니다');
  const frostAmount = o.frostAmount === undefined ? WSM_DEFAULTS.frostAmount : readNumRange(o.frostAmount, R.frostAmount, 'frostAmount', label);
  const noiseScale = o.noiseScale === undefined ? WSM_DEFAULTS.noiseScale : readNumRange(o.noiseScale, R.noiseScale, 'noiseScale', label);
  const sheenColor = readHexColor(o.sheenColor === undefined ? WSM_DEFAULTS.sheenColor : o.sheenColor, 'sheenColor', label);
  const frostColor = readHexColor(o.frostColor === undefined ? WSM_DEFAULTS.frostColor : o.frostColor, 'frostColor', label);
  const seed = o.seed === undefined ? WSM_DEFAULTS.seed : readIntRange(o.seed, R.seed, 'seed', label);
  let name = WSM_DEFAULTS.name;
  if (o.name !== undefined) {
    if (typeof o.name !== 'string' || !o.name) throw new TypeError(label + ': name 은 비어 있지 않은 문자열이어야 합니다');
    name = o.name;
  }
  return Object.freeze({
    weather, blendTime, wetRoughDrop, frostRough, wetDarken, sheenStrength, sheenPower,
    frostEdgeLo, frostEdgeHi, frostAmount, noiseScale, sheenColor, frostColor, seed, name,
  });
}

/** 날씨 상태 프리셋 반환 — 알 수 없으면 null. */
export function weatherStateTargetCPU(stateId) {
  if (typeof stateId !== 'string' || WSM_STATES.indexOf(stateId) < 0) return null;
  const p = WSM_PRESETS[stateId];
  return Object.freeze({ weather: stateId, wetness: p.wetness, frost: p.frost, sheen: p.sheen });
}
/** 보간 한 스텝 — current {wetness,frost,sheen} → target, blendTime 동안 선형 수렴. */
export function wsmBlendCPU(current, target, dt, blendTime) {
  const k = !(blendTime > 0) ? 1 : clamp(isFiniteNum(dt) ? dt / blendTime : 0, 0, 1);
  const c = current || {};
  const t = target || {};
  return {
    wetness: lerp(isFiniteNum(c.wetness) ? c.wetness : 0, isFiniteNum(t.wetness) ? t.wetness : 0, k),
    frost: lerp(isFiniteNum(c.frost) ? c.frost : 0, isFiniteNum(t.frost) ? t.frost : 0, k),
    sheen: lerp(isFiniteNum(c.sheen) ? c.sheen : 0, isFiniteNum(t.sheen) ? t.sheen : 0, k),
  };
}

/** CPU 미러용 옵션 해석 — 누락 키는 기본값. */
function wsmOptsCPU(opts) {
  const s = opts && typeof opts === 'object' ? opts : {};
  return {
    wetRoughDrop: isFiniteNum(s.wetRoughDrop) ? s.wetRoughDrop : WSM_DEFAULTS.wetRoughDrop,
    frostRough: isFiniteNum(s.frostRough) ? s.frostRough : WSM_DEFAULTS.frostRough,
    wetDarken: isFiniteNum(s.wetDarken) ? s.wetDarken : WSM_DEFAULTS.wetDarken,
    sheenPower: isFiniteNum(s.sheenPower) ? s.sheenPower : WSM_DEFAULTS.sheenPower,
    frostEdgeLo: isFiniteNum(s.frostEdgeLo) ? s.frostEdgeLo : WSM_DEFAULTS.frostEdgeLo,
    frostEdgeHi: isFiniteNum(s.frostEdgeHi) ? s.frostEdgeHi : WSM_DEFAULTS.frostEdgeHi,
    frostAmount: isFiniteNum(s.frostAmount) ? s.frostAmount : WSM_DEFAULTS.frostAmount,
    noiseScale: isFiniteNum(s.noiseScale) ? s.noiseScale : WSM_DEFAULTS.noiseScale,
    sheenColorLinear: hexToLinear(typeof s.sheenColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.sheenColor) ? s.sheenColor : WSM_DEFAULTS.sheenColor),
    frostColorLinear: hexToLinear(typeof s.frostColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.frostColor) ? s.frostColor : WSM_DEFAULTS.frostColor),
    seed: isFiniteNum(s.seed) ? s.seed : WSM_DEFAULTS.seed,
  };
}
function readStateCPU(state) {
  const st = state && typeof state === 'object' ? state : {};
  return {
    wetness: clamp(isFiniteNum(st.wetness) ? st.wetness : 0, 0, 1),
    frost: clamp(isFiniteNum(st.frost) ? st.frost : 0, 0, 1),
    sheen: clamp(isFiniteNum(st.sheen) ? st.sheen : 0, 0, 1),
    time: isFiniteNum(st.time) ? st.time : 0,
    enabled: st.enabled === undefined ? true : !!st.enabled,
  };
}
function readWnCPU(wn) {
  let x = 0; let y = 1; let z = 0;
  if (Array.isArray(wn)) { x = wn[0] || 0; y = wn[1] === undefined ? 1 : wn[1]; z = wn[2] || 0; }
  else if (wn && typeof wn === 'object') { x = wn.x || 0; y = wn.y === undefined ? 1 : wn.y; z = wn.z || 0; }
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}
function readWpCPU(wp) {
  if (Array.isArray(wp)) return [wp[0] || 0, wp[1] || 0, wp[2] || 0];
  if (wp && typeof wp === 'object') return [wp.x || 0, wp.y || 0, wp.z || 0];
  return [0, 0, 0];
}

/** 서리 마스크 0..1 — GPU v49WsmFrostMask 미러. */
export function wsmFrostMaskCPU(wp, wn, state, opts) {
  const o = wsmOptsCPU(opts);
  const st = readStateCPU(state);
  if (!st.enabled) return 0;
  const p = readWpCPU(wp);
  const n = readWnCPU(wn);
  const up = sstep(o.frostEdgeLo, o.frostEdgeHi, n[1]);
  const n1 = valueNoise2CPU(p[0] * o.noiseScale + p[1] * 0.37 + o.seed * 0.11, p[2] * o.noiseScale + p[1] * 0.37 + o.seed * 0.11, o.seed);
  const n2 = valueNoise2CPU(p[0] * o.noiseScale * 2.3 + 3.7, p[2] * o.noiseScale * 2.3 + 1.9, o.seed + 17);
  const edge = up * sstep(0.56, 0.92, n1 * 0.64 + n2 * 0.36 + up * 0.16);
  return clamp(edge * o.frostAmount * st.frost, 0, 1);
}
/** roughness 변조 미러. */
export function wsmRoughnessCPU(rough, wp, wn, state, opts) {
  const o = wsmOptsCPU(opts);
  const st = readStateCPU(state);
  if (!st.enabled) return rough;
  const fr = wsmFrostMaskCPU(wp, wn, st, o);
  let r = rough * (1 - o.wetRoughDrop * st.wetness);
  r = lerp(r, o.frostRough, fr * 0.85);
  return clamp(r, 0.04, 1);
}
/** albedo 변조 미러 — 반환 [r,g,b]. */
export function wsmAlbedoCPU(rgb, wp, wn, state, opts) {
  const o = wsmOptsCPU(opts);
  const st = readStateCPU(state);
  const col = [rgb[0], rgb[1], rgb[2]];
  if (!st.enabled) return col;
  const fr = wsmFrostMaskCPU(wp, wn, st, o);
  const wetCol = [
    col[0] * (1 - o.wetDarken * st.wetness) * lerp(1, 0.94, st.wetness),
    col[1] * (1 - o.wetDarken * st.wetness) * lerp(1, 0.98, st.wetness),
    col[2] * (1 - o.wetDarken * st.wetness) * lerp(1, 1.06, st.wetness),
  ];
  return [
    lerp(wetCol[0], o.frostColorLinear[0], fr),
    lerp(wetCol[1], o.frostColorLinear[1], fr),
    lerp(wetCol[2], o.frostColorLinear[2], fr),
  ];
}
/** wet sheen 가산 미러 — 반환 [r,g,b]. */
export function wsmSheenCPU(wn, wp, camPos, state, opts) {
  const o = wsmOptsCPU(opts);
  const st = readStateCPU(state);
  if (!st.enabled) return [0, 0, 0];
  const n = readWnCPU(wn);
  const p = readWpCPU(wp);
  const c = readWpCPU(camPos);
  let vx = c[0] - p[0]; let vy = c[1] - p[1]; let vz = c[2] - p[2];
  const vl = Math.hypot(vx, vy, vz) || 1;
  vx /= vl; vy /= vl; vz /= vl;
  const ndv = clamp(n[0] * vx + n[1] * vy + n[2] * vz, 0, 1);
  const fres = Math.pow(1 - ndv, o.sheenPower);
  const upM = sstep(o.frostEdgeLo, o.frostEdgeHi, n[1]);
  const maskW = clamp(st.wetness * st.sheen * (0.30 + 0.70 * upM), 0, 1);
  const nz = valueNoise2CPU(p[0] * o.noiseScale * 3.1 + p[1] * 0.6 + st.time * 0.35, p[2] * o.noiseScale * 3.1 - st.time * 0.22, o.seed + 5);
  const k = fres * maskW * (0.55 + 0.45 * nz);
  return [o.sheenColorLinear[0] * k, o.sheenColorLinear[1] * k, o.sheenColorLinear[2] * k];
}
/** 종합 적용 미러 — albedo 변조 + sheen 가산. */
export function wsmApplyCPU(rgb, wp, wn, camPos, state, opts) {
  const alb = wsmAlbedoCPU(rgb, wp, wn, state, opts);
  const sh = wsmSheenCPU(wn, wp, camPos, state, opts);
  return [alb[0] + sh[0], alb[1] + sh[1], alb[2] + sh[2]];
}

const WSM_PATCH_KEY = 'v49_weather_surface_v1';

export function createWeatherSurfaceModulator(THREE, opts) {
  const label = 'darkchoco_atmosphere_wetness_boss_v49.createWeatherSurfaceModulator';
  assertThree(THREE, ['Color', 'Vector4', 'MeshStandardMaterial'], label);
  const o = normalizeWeatherOptions(opts);
  const sheenLin = hexToLinear(o.sheenColor);
  const frostLin = hexToLinear(o.frostColor);
  const U = {
    uWsmState: { value: new THREE.Vector4(0, 0, 0, 1) },
    uWsmParams: { value: new THREE.Vector4(o.wetRoughDrop, o.frostRough, o.wetDarken, o.sheenPower) },
    uWsmFrost: { value: new THREE.Vector4(o.frostEdgeLo, o.frostEdgeHi, o.frostAmount, o.noiseScale) },
    uWsmSheenColor: { value: new THREE.Color().fromArray(sheenLin) },
    uWsmFrostColor: { value: new THREE.Color().fromArray(frostLin) },
    uWsmTime: { value: 0 },
    uWsmSeed: { value: o.seed },
  };
  const startPreset = WSM_PRESETS[o.weather];
  const state = {
    targetWeather: o.weather, target: { wetness: startPreset.wetness, frost: startPreset.frost, sheen: startPreset.sheen },
    current: { wetness: startPreset.wetness, frost: startPreset.frost, sheen: startPreset.sheen },
    blendTime: o.blendTime, blendElapsed: 0, sheenStrength: o.sheenStrength, enabled: true, time: 0, name: o.name,
  };
  let disposed = false;
  let report = null;

  function syncUniforms() {
    U.uWsmState.value.x = state.current.wetness;
    U.uWsmState.value.y = state.current.frost;
    U.uWsmState.value.z = clamp(state.current.sheen * state.sheenStrength, 0, 1);
    U.uWsmState.value.w = state.enabled ? 1 : 0;
    U.uWsmTime.value = state.time;
  }
  syncUniforms();

  const kit = createPatchKit({
    uniforms: U, uniformNames: WSM_UNIFORM_NAMES, patchKey: WSM_PATCH_KEY, shaderFlag: '__v49WsmPatchId',
    injectVertex: injectWeatherVertex, injectFragment: injectWeatherFragment,
  });

  function attach(target) {
    if (disposed || !target) return 0;
    return kit.attach(target);
  }
  function detach(target) {
    if (disposed || !target) return 0;
    return kit.detach(target);
  }
  function createMaterial(params) {
    if (disposed) return null;
    const p = assertMaterialParams(params, label);
    const mat = new THREE.MeshStandardMaterial(Object.assign({}, p));
    if (!kit.patchMaterial(mat)) return null;
    return mat;
  }
  function setWeather(stateId) {
    if (disposed || typeof stateId !== 'string' || WSM_STATES.indexOf(stateId) < 0) return state.targetWeather;
    const p = WSM_PRESETS[stateId];
    state.targetWeather = stateId;
    state.target = { wetness: p.wetness, frost: p.frost, sheen: p.sheen };
    state.blendElapsed = 0;
    return stateId;
  }
  function snapWeather(stateId) {
    if (disposed || typeof stateId !== 'string' || WSM_STATES.indexOf(stateId) < 0) return state.targetWeather;
    const p = WSM_PRESETS[stateId];
    state.targetWeather = stateId;
    state.target = { wetness: p.wetness, frost: p.frost, sheen: p.sheen };
    state.current = { wetness: p.wetness, frost: p.frost, sheen: p.sheen };
    state.blendElapsed = 0;
    syncUniforms();
    return stateId;
  }
  function setBlendTime(v) {
    if (disposed || !isFiniteNum(v)) return state.blendTime;
    state.blendTime = clamp(v, WSM_RANGES.blendTime[0], WSM_RANGES.blendTime[1]);
    return state.blendTime;
  }
  function setSheenStrength(v) {
    if (disposed || !isFiniteNum(v)) return state.sheenStrength;
    state.sheenStrength = clamp(v, WSM_RANGES.sheenStrength[0], WSM_RANGES.sheenStrength[1]);
    syncUniforms();
    return state.sheenStrength;
  }
  function setSheenPower(v) {
    if (disposed || !isFiniteNum(v)) return U.uWsmParams.value.w;
    U.uWsmParams.value.w = clamp(v, WSM_RANGES.sheenPower[0], WSM_RANGES.sheenPower[1]);
    return U.uWsmParams.value.w;
  }
  function setFrostAmount(v) {
    if (disposed || !isFiniteNum(v)) return U.uWsmFrost.value.z;
    U.uWsmFrost.value.z = clamp(v, WSM_RANGES.frostAmount[0], WSM_RANGES.frostAmount[1]);
    return U.uWsmFrost.value.z;
  }
  function setWetRoughDrop(v) {
    if (disposed || !isFiniteNum(v)) return U.uWsmParams.value.x;
    U.uWsmParams.value.x = clamp(v, WSM_RANGES.wetRoughDrop[0], WSM_RANGES.wetRoughDrop[1]);
    return U.uWsmParams.value.x;
  }
  function setFrostRough(v) {
    if (disposed || !isFiniteNum(v)) return U.uWsmParams.value.y;
    U.uWsmParams.value.y = clamp(v, WSM_RANGES.frostRough[0], WSM_RANGES.frostRough[1]);
    return U.uWsmParams.value.y;
  }
  function setWetDarken(v) {
    if (disposed || !isFiniteNum(v)) return U.uWsmParams.value.z;
    U.uWsmParams.value.z = clamp(v, WSM_RANGES.wetDarken[0], WSM_RANGES.wetDarken[1]);
    return U.uWsmParams.value.z;
  }
  function setFrostEdge(lo, hi) {
    if (disposed) return [U.uWsmFrost.value.x, U.uWsmFrost.value.y];
    let l = U.uWsmFrost.value.x; let h = U.uWsmFrost.value.y;
    if (isFiniteNum(lo)) l = clamp(lo, WSM_RANGES.frostEdgeLo[0], WSM_RANGES.frostEdgeLo[1]);
    if (isFiniteNum(hi)) h = clamp(hi, WSM_RANGES.frostEdgeHi[0], WSM_RANGES.frostEdgeHi[1]);
    if (h > l) { U.uWsmFrost.value.x = l; U.uWsmFrost.value.y = h; }
    return [U.uWsmFrost.value.x, U.uWsmFrost.value.y];
  }
  function setNoiseScale(v) {
    if (disposed || !isFiniteNum(v)) return U.uWsmFrost.value.w;
    U.uWsmFrost.value.w = clamp(v, WSM_RANGES.noiseScale[0], WSM_RANGES.noiseScale[1]);
    return U.uWsmFrost.value.w;
  }
  function setColors(cols) {
    if (disposed || !cols || typeof cols !== 'object') return false;
    if (typeof cols.sheenColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(cols.sheenColor)) U.uWsmSheenColor.value.fromArray(hexToLinear(cols.sheenColor));
    if (typeof cols.frostColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(cols.frostColor)) U.uWsmFrostColor.value.fromArray(hexToLinear(cols.frostColor));
    return true;
  }
  function setEnabled(flag) {
    if (disposed) return state.enabled;
    state.enabled = !!flag;
    syncUniforms();
    return state.enabled;
  }
  function update(dt) {
    if (disposed || !isFiniteNum(dt)) return state.time;
    const d = clamp(dt, 0, 0.25);
    const remain = state.blendTime - state.blendElapsed;
    const k = !(state.blendTime > 0) || remain <= 1e-9 ? 1 : clamp(d / remain, 0, 1);
    state.current.wetness += (state.target.wetness - state.current.wetness) * k;
    state.current.frost += (state.target.frost - state.current.frost) * k;
    state.current.sheen += (state.target.sheen - state.current.sheen) * k;
    if (state.blendElapsed < state.blendTime) state.blendElapsed = Math.min(state.blendTime, state.blendElapsed + d);
    state.time += d;
    syncUniforms();
    return state.time;
  }
  function seek(t) {
    if (disposed || !isFiniteNum(t)) return state.time;
    state.time = Math.max(0, t);
    U.uWsmTime.value = state.time;
    return state.time;
  }
  function getState() {
    return Object.freeze({
      weather: state.targetWeather, wetness: state.current.wetness, frost: state.current.frost, sheen: state.current.sheen,
      sheenEffective: U.uWsmState.value.z,
      target: Object.freeze({ wetness: state.target.wetness, frost: state.target.frost, sheen: state.target.sheen }),
      blendTime: state.blendTime, sheenStrength: state.sheenStrength, enabled: state.enabled, time: state.time,
      attached: kit.attachedCount, compiled: kit.compiledCount, disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 0, textures: 0, halfFloatUsed: false, attachedMaterials: kit.attachedCount,
      compiled: kit.compiledCount, weather: state.targetWeather,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let materials = 0; let errors = 0;
    try { materials = kit.removeAll(); } catch (e) { errors += 1; }
    state.enabled = false;
    U.uWsmState.value.w = 0;
    report = Object.freeze({ disposed: true, materials, textures: 0, halfFloatUsed: false, drawCallsAdded: 0, errors });
    return report;
  }

  return {
    kind: 'weather_surface_modulator', name: o.name, uniforms: U,
    attach, detach, createMaterial,
    setWeather, snapWeather, setBlendTime, setSheenStrength, setSheenPower, setFrostAmount, setWetRoughDrop, setFrostRough,
    setWetDarken, setFrostEdge, setNoiseScale, setColors, setEnabled, update, seek, getState, getStats,
    stats: getStats(), dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════
   ■ ③ BossTelegraph3DV49 — 보스전 3D 다중 장판 & 텔레그래프 3종
   ════════════════════════════════════════════════════════════════════ */
export const TELEGRAPH_IDS = Object.freeze(['fan_breath', 'donut_ring', 'charge_lane']);
export const FAN_INNER_FRAC = 0.06;
export const TELEGRAPH_DEFS = Object.freeze({
  fan_breath: Object.freeze({
    id: 'fan_breath', ko: '부채꼴 브레스', duration: 2.1, chargeRatio: 0.62, radius: 7, spreadDeg: 72, facing: 0,
    height: 0.06, colorA: '#ffb347', colorB: '#ff4a1f', colorC: '#fff0c8',
  }),
  donut_ring: Object.freeze({
    id: 'donut_ring', ko: '도넛 안전지대', duration: 2.6, chargeRatio: 0.68, outerRadius: 8, innerRatio: 0.46, facing: 0,
    height: 0.06, colorA: '#ff9a3c', colorB: '#ff3b22', colorC: '#5fd4ff',
  }),
  charge_lane: Object.freeze({
    id: 'charge_lane', ko: '직선 돌진 레인', duration: 1.9, chargeRatio: 0.58, length: 12, width: 2.4, facing: 0,
    height: 0.06, colorA: '#ffb03a', colorB: '#ff3c10', colorC: '#ffe9b0',
  }),
});
export const TELEGRAPH_RANGES = Object.freeze({
  radius: Object.freeze([1.5, 30]), spreadDeg: Object.freeze([15, 180]), outerRadius: Object.freeze([2, 30]),
  innerRatio: Object.freeze([0.15, 0.85]), length: Object.freeze([2, 40]), width: Object.freeze([0.5, 10]),
  duration: Object.freeze([0.4, 8]), chargeRatio: Object.freeze([0.15, 0.95]), intensity: Object.freeze([0.2, 3]),
  facing: Object.freeze([-720, 720]), xz: Object.freeze([-200, 200]), y: Object.freeze([-20, 50]),
});
export const TELEGRAPH_DEFAULTS = Object.freeze({ seed: 496, intensityScale: 1, radiusScale: 1, parent: null, name: 'v49_boss_telegraph' });
export const TELEGRAPH_OPTION_RANGES = Object.freeze({
  seed: Object.freeze([0, 1000000]), intensityScale: Object.freeze([0.2, 3]), radiusScale: Object.freeze([0.5, 2]),
});
const TELEGRAPH_OPTION_KEYS = Object.freeze(['parent', 'seed', 'intensityScale', 'radiusScale', 'name']);
const TELEGRAPH_PARAM_KEYS = Object.freeze({
  common: Object.freeze(['x', 'y', 'z', 'facing', 'intensity', 'duration', 'chargeRatio']),
  fan_breath: Object.freeze(['radius', 'spreadDeg']),
  donut_ring: Object.freeze(['outerRadius', 'innerRatio']),
  charge_lane: Object.freeze(['length', 'width']),
});

export const TELEGRAPH_VERTEX_SHADER = [
  'varying vec2 vUv;',
  'varying vec2 v49TgLocal;',
  'void main() {',
  '  vUv = uv;',
  '  v49TgLocal = vec2(position.x, -position.z) * 2.0;',
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
  '}',
].join('\n');

const TG_FRAGMENT_PARS = [
  'uniform float uTime;',
  'uniform float uProgress;',
  'uniform float uCharge;',
  'uniform float uFlash;',
  'uniform float uIntensity;',
  'uniform float uSeed;',
  'uniform vec4 uShapeA;',
  'uniform vec4 uShapeB;',
  'uniform vec3 uColorA;',
  'uniform vec3 uColorB;',
  'uniform vec3 uColorC;',
  'varying vec2 vUv;',
  'varying vec2 v49TgLocal;',
  'float v49TgHash(vec2 p) {',
  '  p = fract(p * vec2(127.1, 311.7));',
  '  p += dot(p, p + 34.12);',
  '  return fract(p.x * p.y);',
  '}',
  'float v49TgNoise(vec2 p) {',
  '  vec2 i = floor(p);',
  '  vec2 f = fract(p);',
  '  vec2 u = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(v49TgHash(i), v49TgHash(i + vec2(1.0, 0.0)), u.x), mix(v49TgHash(i + vec2(0.0, 1.0)), v49TgHash(i + vec2(1.0, 1.0)), u.x), u.y);',
  '}',
].join('\n');

export const FAN_FRAGMENT_SHADER = [
  TG_FRAGMENT_PARS,
  'void main() {',
  '  vec2 p = v49TgLocal;',
  '  float r = length(p);',
  '  float ang = atan(p.x, p.y);',
  '  float halfA = uShapeA.x;',
  '  float innerR = uShapeA.y;',
  '  float pulse = 0.72 + 0.28 * sin(uTime * uShapeB.x);',
  '  float warn = clamp(1.0 - uFlash * 1.35, 0.0, 1.0);',
  '  float aIn = smoothstep(0.0, 0.06, uProgress);',
  '  float inAng = 1.0 - smoothstep(halfA - 0.025, halfA + 0.025, abs(ang));',
  '  float inR = smoothstep(innerR - 0.02, innerR + 0.02, r) * (1.0 - smoothstep(0.985, 1.0, r));',
  '  float sector = inAng * inR;',
  '  float rimAng = smoothstep(halfA - 0.075, halfA - 0.025, abs(ang)) * (1.0 - smoothstep(halfA, halfA + 0.03, abs(ang)));',
  '  float rimArc = smoothstep(0.945, 0.965, r) * (1.0 - smoothstep(0.975, 1.0, r));',
  '  float rim = clamp(rimAng + rimArc * inAng, 0.0, 1.0);',
  '  float stripe = 0.5 + 0.5 * sin((p.x + p.y) * 15.0 + uSeed * 0.37 - uTime * 6.0);',
  '  vec3 col = uColorA * sector * (0.10 + 0.06 * stripe) * pulse * warn;',
  '  col += uColorA * rim * 0.95 * warn * (0.75 + 0.25 * pulse);',
  '  float fillR = mix(innerR, 1.0, uCharge);',
  '  float onF = step(0.001, uCharge);',
  '  float filled = (1.0 - smoothstep(fillR - 0.03, fillR + 0.03, r)) * inAng * inR * onF;',
  '  float front = smoothstep(0.06, 0.0, abs(r - fillR)) * inAng * step(innerR - 0.02, r) * step(r, 1.0) * onF * (1.0 - step(0.999, uCharge));',
  '  col += mix(uColorA, uColorB, uCharge) * filled * (0.34 + 0.28 * pulse);',
  '  col += uColorC * front * 0.95;',
  '  float shockR = mix(0.18, 1.05, 1.0 - uFlash);',
  '  float shock = smoothstep(0.09, 0.0, abs(r - shockR)) * inAng * uFlash;',
  '  col += mix(uColorB, uColorC, clamp(uFlash, 0.0, 1.0)) * uFlash * uFlash * sector * 0.95;',
  '  col += uColorC * shock * 1.0;',
  '  float a = clamp(sector * (0.55 * warn + 0.35 + uFlash * 1.2) + rim * 0.55 * warn + shock, 0.0, 1.0) * aIn;',
  '  gl_FragColor = vec4(col * uIntensity, a);',
  '}',
].join('\n');

export const DONUT_FRAGMENT_SHADER = [
  TG_FRAGMENT_PARS,
  'void main() {',
  '  vec2 p = v49TgLocal;',
  '  float r = length(p);',
  '  float ang = atan(p.x, p.y);',
  '  float inner = uShapeA.x;',
  '  float pulse = 0.72 + 0.28 * sin(uTime * uShapeB.x);',
  '  float warn = clamp(1.0 - uFlash * 1.35, 0.0, 1.0);',
  '  float aIn = smoothstep(0.0, 0.06, uProgress);',
  '  float ringMask = smoothstep(inner - 0.015, inner + 0.015, r) * (1.0 - smoothstep(0.985, 1.0, r));',
  '  float safeMask = 1.0 - smoothstep(inner - 0.03, inner - 0.008, r);',
  '  float rimIn = smoothstep(0.03, 0.0, abs(r - inner));',
  '  float rimOut = smoothstep(0.025, 0.0, abs(r - 1.0)) * (1.0 - smoothstep(1.0, 1.012, r));',
  '  float swirl = 0.5 + 0.5 * sin(ang * uShapeB.y + r * 18.0 + uSeed * 0.21 - uTime * 5.0);',
  '  float hatch = 0.5 + 0.5 * sin((p.x + p.y) * 22.0 - uTime * 7.0);',
  '  vec3 col = uColorA * ringMask * (0.10 + 0.06 * (swirl * 0.6 + hatch * 0.4)) * pulse * warn;',
  '  col += uColorA * (rimIn + rimOut) * 0.95 * warn * (0.75 + 0.25 * pulse);',
  '  float fillR = mix(inner, 1.0, uCharge);',
  '  float onF = step(0.001, uCharge);',
  '  float filled = ringMask * (1.0 - smoothstep(fillR - 0.025, fillR + 0.025, r)) * onF;',
  '  float front = smoothstep(0.045, 0.0, abs(r - fillR)) * ringMask * onF * (1.0 - step(0.999, uCharge));',
  '  col += mix(uColorA, uColorB, uCharge) * filled * (0.36 + 0.28 * pulse);',
  '  col += uColorC * front * 0.95;',
  '  col += uColorC * safeMask * (0.045 + 0.025 * sin(uTime * 1.8)) * warn;',
  '  float shockR = mix(inner, 1.18, 1.0 - uFlash);',
  '  float shock = smoothstep(0.08, 0.0, abs(r - shockR)) * uFlash;',
  '  vec3 flashCol = mix(uColorB, uColorA, 0.5);',
  '  flashCol = mix(flashCol, vec3(1.0, 0.94, 0.82), clamp(uFlash * uFlash * uFlash, 0.0, 1.0) * 0.15);',
  '  float fn = 0.7 + 0.55 * v49TgNoise(vec2(ang * 6.0 + uSeed * 0.13, r * 16.0 - uTime * 9.0));',
  '  col += flashCol * uFlash * uFlash * ringMask * 1.1 * fn;',
  '  col += uColorC * shock * 1.0;',
  '  float a = clamp(ringMask * (0.50 * warn + uFlash * 1.2) + (rimIn + rimOut) * 0.55 * warn + safeMask * 0.16 * warn + shock, 0.0, 1.0) * aIn;',
  '  gl_FragColor = vec4(col * uIntensity, a);',
  '}',
].join('\n');

export const LANE_FRAGMENT_SHADER = [
  TG_FRAGMENT_PARS,
  'void main() {',
  '  vec2 p = v49TgLocal;',
  '  float pulse = 0.72 + 0.28 * sin(uTime * 6.5);',
  '  float warn = clamp(1.0 - uFlash * 1.35, 0.0, 1.0);',
  '  float aIn = smoothstep(0.0, 0.06, uProgress);',
  '  float edge = 1.0 - smoothstep(0.955, 1.0, abs(p.x));',
  '  float border = smoothstep(0.86, 0.91, abs(p.x)) * edge;',
  '  float arrows = step(abs(p.x), 0.78);',
  '  float f = p.y * uShapeA.x + abs(p.x) * 1.15 - uTime * uShapeA.y + 40.0 + uSeed * 0.13;',
  '  float band = abs(fract(f) - 0.5);',
  '  float chev = smoothstep(0.17, 0.03, band) * arrows * edge;',
  '  vec3 col = uColorA * edge * 0.07 * pulse * warn;',
  '  col += uColorA * border * 0.95 * warn * (0.75 + 0.25 * pulse);',
  '  col += mix(uColorA, uColorC, 0.35) * chev * 0.7 * warn * pulse;',
  '  float fillY = mix(-1.0, 1.0, uCharge);',
  '  float onF = step(0.001, uCharge);',
  '  float filled = (1.0 - smoothstep(fillY - 0.05, fillY + 0.05, p.y)) * edge * onF;',
  '  float front = smoothstep(0.08, 0.0, abs(p.y - fillY)) * edge * onF * (1.0 - step(0.999, uCharge));',
  '  float fl = v49TgNoise(vec2(p.x * 4.0 + uSeed * 0.17, p.y * 6.0 - uTime * 6.0)) * v49TgNoise(vec2(p.x * 7.0 + 3.1, p.y * 3.0 - uTime * 9.0));',
  '  float trail = smoothstep(0.70, 0.0, fillY - p.y) * filled * onF;',
  '  col += mix(uColorA, uColorB, uCharge) * filled * (0.20 + 0.16 * pulse);',
  '  col += mix(uColorA, uColorB, clamp(fl * 1.5, 0.0, 1.0)) * trail * (0.35 + 0.85 * fl);',
  '  col += uColorC * front * 1.0;',
  '  float det = uFlash * edge;',
  '  col += mix(uColorB, uColorC, clamp(fl * 1.6, 0.0, 1.0)) * det * (0.65 + 0.65 * fl);',
  '  float shockY = mix(-1.0, 1.05, 1.0 - uFlash);',
  '  float shock = smoothstep(0.07, 0.0, abs(p.y - shockY)) * edge * uFlash;',
  '  col += uColorC * shock * 1.0;',
  '  float a = clamp(edge * (0.22 * warn + 0.55 * border * warn + 0.6 * chev * warn + 0.55 * filled + uFlash * 0.9) + front * 0.8 + trail * 0.45 + shock, 0.0, 1.0) * aIn;',
  '  gl_FragColor = vec4(col * uIntensity, a);',
  '}',
].join('\n');

export const TELEGRAPH_SHADER_SOURCES = Object.freeze({
  vertex: TELEGRAPH_VERTEX_SHADER,
  fanFragment: FAN_FRAGMENT_SHADER,
  donutFragment: DONUT_FRAGMENT_SHADER,
  laneFragment: LANE_FRAGMENT_SHADER,
  programKey: 'v49-boss-telegraph-1',
});

export function normalizeBossTelegraphOptions(opts) {
  const label = 'normalizeBossTelegraphOptions';
  const o = assertOptionKeys(opts, TELEGRAPH_OPTION_KEYS, label);
  const R = TELEGRAPH_OPTION_RANGES;
  let parent = null;
  if (o.parent !== undefined && o.parent !== null) {
    if (!o.parent || typeof o.parent !== 'object' || o.parent.isObject3D !== true) throw new TypeError(label + ': parent 는 Object3D 여야 합니다');
    parent = o.parent;
  }
  const seed = o.seed === undefined ? TELEGRAPH_DEFAULTS.seed : readIntRange(o.seed, R.seed, 'seed', label);
  const intensityScale = o.intensityScale === undefined ? TELEGRAPH_DEFAULTS.intensityScale : readNumRange(o.intensityScale, R.intensityScale, 'intensityScale', label);
  const radiusScale = o.radiusScale === undefined ? TELEGRAPH_DEFAULTS.radiusScale : readNumRange(o.radiusScale, R.radiusScale, 'radiusScale', label);
  let name = TELEGRAPH_DEFAULTS.name;
  if (o.name !== undefined) {
    if (typeof o.name !== 'string' || !o.name) throw new TypeError(label + ': name 은 비어 있지 않은 문자열이어야 합니다');
    name = o.name;
  }
  return Object.freeze({ parent, seed, intensityScale, radiusScale, name });
}

export function normalizeTelegraphParams(kind, params) {
  const label = 'normalizeTelegraphParams';
  if (TELEGRAPH_IDS.indexOf(kind) < 0) throw new RangeError(label + ': 알 수 없는 텔레그래프 id ' + kind);
  const p = params === undefined || params === null ? {} : params;
  if (!isPlainObject(p)) throw new TypeError(label + ': params 는 객체여야 합니다');
  const allowed = TELEGRAPH_PARAM_KEYS.common.concat(TELEGRAPH_PARAM_KEYS[kind]);
  for (const k of Object.keys(p)) if (allowed.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 파라미터 ' + k);
  const def = TELEGRAPH_DEFS[kind];
  const R = TELEGRAPH_RANGES;
  const num = (v, d, range, name) => (v === undefined ? d : readNumRange(v, range, name, label));
  const out = {
    x: num(p.x, 0, R.xz, 'x'), y: num(p.y, def.height, R.y, 'y'), z: num(p.z, 0, R.xz, 'z'),
    facing: num(p.facing, def.facing, R.facing, 'facing'),
    intensity: num(p.intensity, 1, R.intensity, 'intensity'),
    duration: num(p.duration, def.duration, R.duration, 'duration'),
    chargeRatio: num(p.chargeRatio, def.chargeRatio, R.chargeRatio, 'chargeRatio'),
  };
  if (kind === 'fan_breath') {
    out.radius = num(p.radius, def.radius, R.radius, 'radius');
    out.spreadDeg = num(p.spreadDeg, def.spreadDeg, R.spreadDeg, 'spreadDeg');
  } else if (kind === 'donut_ring') {
    out.outerRadius = num(p.outerRadius, def.outerRadius, R.outerRadius, 'outerRadius');
    out.innerRatio = num(p.innerRatio, def.innerRatio, R.innerRatio, 'innerRatio');
  } else {
    out.length = num(p.length, def.length, R.length, 'length');
    out.width = num(p.width, def.width, R.width, 'width');
  }
  return Object.freeze(out);
}

/** 텔레그래프 프레임 — progress·charge(0→1)·flash(1→0)·phase 결정론 미러. */
export function telegraphFrameCPU(kind, t, params) {
  if (TELEGRAPH_IDS.indexOf(kind) < 0) return null;
  const def = TELEGRAPH_DEFS[kind];
  const pr = params && typeof params === 'object' ? params : {};
  const duration = isFiniteNum(pr.duration) ? clamp(pr.duration, TELEGRAPH_RANGES.duration[0], TELEGRAPH_RANGES.duration[1]) : def.duration;
  const cr = isFiniteNum(pr.chargeRatio) ? clamp(pr.chargeRatio, TELEGRAPH_RANGES.chargeRatio[0], TELEGRAPH_RANGES.chargeRatio[1]) : def.chargeRatio;
  const tt = isFiniteNum(t) ? clamp(t, 0, duration) : 0;
  const progress = tt / duration;
  const charge = clamp(progress / cr, 0, 1);
  const flash = progress <= cr ? 0 : Math.pow(clamp(1 - (progress - cr) / Math.max(1 - cr, 1e-4), 0, 1), 1.6);
  const warning = progress <= cr ? 1 : 0;
  const phase = progress <= cr ? 'telegraph' : (progress < 1 ? 'detonate' : 'done');
  const active = isFiniteNum(t) && t >= 0 && tt < duration;
  return Object.freeze({ id: kind, time: tt, duration, chargeRatio: cr, progress, phase, charge, flash, warning, active });
}

/** 기하 마스크 미러 — lx·ly ∈ [-1,1] 평면 좌표(+ly = 전방). 반환 { inside, filled, front, rim, border, chevron, fill } */
export function telegraphShapeCPU(kind, lx, ly, charge, params) {
  if (TELEGRAPH_IDS.indexOf(kind) < 0) return null;
  const def = TELEGRAPH_DEFS[kind];
  const pr = params && typeof params === 'object' ? params : {};
  const c = clamp(isFiniteNum(charge) ? charge : 0, 0, 1);
  const x = isFiniteNum(lx) ? lx : 0;
  const y = isFiniteNum(ly) ? ly : 0;
  const r = Math.hypot(x, y);
  if (kind === 'fan_breath') {
    const half = (isFiniteNum(pr.spreadDeg) ? pr.spreadDeg : def.spreadDeg) * DEG2RAD * 0.5;
    const ang = Math.atan2(x, y);
    const inside = r <= 1 && r >= FAN_INNER_FRAC && Math.abs(ang) <= half;
    const fillR = lerp(FAN_INNER_FRAC, 1, c);
    const filled = inside && r <= fillR;
    const front = Math.abs(ang) <= half && r >= FAN_INNER_FRAC - 0.02 && r <= 1 && Math.abs(r - fillR) <= 0.06;
    const rim = inside && (Math.abs(Math.abs(ang) - half) <= 0.07 || (r >= 0.945 && r <= 0.985));
    return Object.freeze({ inside, filled, front, rim, border: false, chevron: false, r, ang, fill: fillR });
  }
  if (kind === 'donut_ring') {
    const inner = isFiniteNum(pr.innerRatio) ? pr.innerRatio : def.innerRatio;
    const inside = r >= inner && r <= 1;
    const safe = r < inner && r <= 1;
    const fillR = lerp(inner, 1, c);
    const filled = inside && r <= fillR;
    const front = inside && Math.abs(r - fillR) <= 0.045;
    const rim = Math.abs(r - inner) <= 0.03 || (Math.abs(r - 1) <= 0.025 && r <= 1.012);
    return Object.freeze({ inside, filled, front, rim, border: false, chevron: false, safe, r, ang: Math.atan2(x, y), fill: fillR });
  }
  const inside = Math.abs(x) <= 1 && Math.abs(y) <= 1;
  const border = inside && Math.abs(x) >= 0.9;
  const fillY = lerp(-1, 1, c);
  const filled = inside && y <= fillY;
  const front = inside && Math.abs(y - fillY) <= 0.08;
  const length = isFiniteNum(pr.length) ? pr.length : def.length;
  const arrowCount = clamp(Math.round(length * 0.5), 2, 16);
  const band = Math.abs(fract(y * arrowCount + Math.abs(x) * 1.15 + 40) - 0.5);
  const chevron = inside && Math.abs(x) <= 0.78 && band <= 0.17;
  return Object.freeze({ inside, filled, front, rim: false, border, chevron, r, fill: fillY });
}

function resolveTelegraphPlayParams(kind, raw, opt) {
  const def = TELEGRAPH_DEFS[kind];
  const pr = raw && typeof raw === 'object' ? raw : {};
  const R = TELEGRAPH_RANGES;
  const num = (v, d, range) => (isFiniteNum(v) ? clamp(v, range[0], range[1]) : d);
  const out = {
    x: num(pr.x, 0, R.xz), y: num(pr.y, def.height, R.y), z: num(pr.z, 0, R.xz),
    facing: num(pr.facing, def.facing, R.facing),
    intensity: clamp(num(pr.intensity, 1, R.intensity) * opt.intensityScale, R.intensity[0], R.intensity[1]),
    duration: num(pr.duration, def.duration, R.duration),
    chargeRatio: num(pr.chargeRatio, def.chargeRatio, R.chargeRatio),
  };
  if (kind === 'fan_breath') {
    out.radius = num(pr.radius, def.radius, R.radius) * opt.radiusScale;
    out.spreadDeg = num(pr.spreadDeg, def.spreadDeg, R.spreadDeg);
  } else if (kind === 'donut_ring') {
    out.outerRadius = num(pr.outerRadius, def.outerRadius, R.outerRadius) * opt.radiusScale;
    out.innerRatio = num(pr.innerRatio, def.innerRatio, R.innerRatio);
  } else {
    out.length = num(pr.length, def.length, R.length) * opt.radiusScale;
    out.width = num(pr.width, def.width, R.width) * opt.radiusScale;
  }
  return out;
}

export function createBossTelegraph3D(THREE, opts) {
  const label = 'darkchoco_atmosphere_wetness_boss_v49.createBossTelegraph3D';
  assertThree(THREE, ['Group', 'Mesh', 'PlaneGeometry', 'ShaderMaterial', 'Color', 'Vector4'], label);
  const o = normalizeBossTelegraphOptions(opts);
  const group = new THREE.Group();
  group.name = o.name;
  const skills = {};
  let playCount = 0;
  let finishedCount = 0;
  let updateCalls = 0;
  let activeCount = 0;
  let disposed = false;
  let report = null;

  function buildTelegraph(def) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.rotateX(-Math.PI / 2);
    const uniforms = {
      uTime: { value: 0 }, uProgress: { value: 0 }, uCharge: { value: 0 }, uFlash: { value: 0 },
      uIntensity: { value: 1 }, uSeed: { value: o.seed }, uShapeA: { value: new THREE.Vector4(0, 0, 0, 0) },
      uShapeB: { value: new THREE.Vector4(0, 0, 0, 0) },
      uColorA: { value: new THREE.Color().fromArray(hexToLinear(def.colorA)) },
      uColorB: { value: new THREE.Color().fromArray(hexToLinear(def.colorB)) },
      uColorC: { value: new THREE.Color().fromArray(hexToLinear(def.colorC)) },
    };
    let fragmentShader = LANE_FRAGMENT_SHADER;
    if (def.id === 'fan_breath') fragmentShader = FAN_FRAGMENT_SHADER;
    else if (def.id === 'donut_ring') fragmentShader = DONUT_FRAGMENT_SHADER;
    const material = new THREE.ShaderMaterial({
      uniforms, vertexShader: TELEGRAPH_VERTEX_SHADER, fragmentShader,
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, name: 'v49_tele_' + def.id,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'v49_tele_mesh_' + def.id;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    group.add(mesh);
    const params = resolveTelegraphPlayParams(def.id, {}, o);
    return { id: def.id, def, mesh, geometry, material, uniforms, active: false, time: 0, params };
  }
  for (const id of TELEGRAPH_IDS) skills[id] = buildTelegraph(TELEGRAPH_DEFS[id]);
  if (o.parent) o.parent.add(group);

  function refreshActiveCount() {
    let n = 0;
    for (const id of TELEGRAPH_IDS) if (skills[id].active) n += 1;
    activeCount = n;
    return n;
  }
  function applyUniforms(sk) {
    const frame = telegraphFrameCPU(sk.id, sk.time, sk.params);
    sk.uniforms.uTime.value = sk.time;
    sk.uniforms.uProgress.value = frame.progress;
    sk.uniforms.uCharge.value = frame.charge;
    sk.uniforms.uFlash.value = frame.flash;
    sk.uniforms.uIntensity.value = sk.params.intensity;
    if (sk.id === 'fan_breath') {
      sk.uniforms.uShapeA.value.set(sk.params.spreadDeg * DEG2RAD * 0.5, FAN_INNER_FRAC, 0, 0);
      sk.uniforms.uShapeB.value.set(7, 0, 0, 0);
    } else if (sk.id === 'donut_ring') {
      sk.uniforms.uShapeA.value.set(sk.params.innerRatio, 0, 0, 0);
      sk.uniforms.uShapeB.value.set(7, 3, 0, 0);
    } else {
      const arrowCount = clamp(Math.round(sk.params.length * 0.5), 2, 16);
      sk.uniforms.uShapeA.value.set(arrowCount, 0.9, 0, 0);
      sk.uniforms.uShapeB.value.set(1, 0, 0, 0);
    }
    return frame;
  }
  function applyTransform(sk) {
    const p = sk.params;
    sk.mesh.position.set(p.x, p.y, p.z);
    sk.mesh.rotation.set(0, -p.facing * DEG2RAD, 0);
    if (sk.id === 'fan_breath') sk.mesh.scale.set(p.radius * 2, 1, p.radius * 2);
    else if (sk.id === 'donut_ring') sk.mesh.scale.set(p.outerRadius * 2, 1, p.outerRadius * 2);
    else sk.mesh.scale.set(p.width, 1, p.length);
  }

  function play(id, params) {
    if (disposed || !hasOwn(skills, id)) return false;
    const sk = skills[id];
    sk.params = resolveTelegraphPlayParams(id, params, o);
    sk.time = 0;
    applyTransform(sk);
    applyUniforms(sk);
    sk.mesh.visible = true;
    sk.active = true;
    playCount += 1;
    refreshActiveCount();
    return true;
  }
  function stop(id) {
    if (disposed || !hasOwn(skills, id)) return false;
    const sk = skills[id];
    sk.active = false;
    sk.mesh.visible = false;
    refreshActiveCount();
    return true;
  }
  function stopAll() {
    if (disposed) return 0;
    let n = 0;
    for (const id of TELEGRAPH_IDS) { if (skills[id].active) n += 1; skills[id].active = false; skills[id].mesh.visible = false; }
    refreshActiveCount();
    return n;
  }
  function update(dt) {
    if (disposed || !isFiniteNum(dt)) return null;
    const d = clamp(dt, 0, 0.25);
    updateCalls += 1;
    let updated = 0; let ended = 0;
    for (const id of TELEGRAPH_IDS) {
      const sk = skills[id];
      if (!sk.active) continue;
      sk.time += d;
      if (sk.time >= sk.params.duration) {
        sk.time = sk.params.duration;
        applyUniforms(sk);
        sk.active = false;
        sk.mesh.visible = false;
        ended += 1;
        finishedCount += 1;
        continue;
      }
      applyUniforms(sk);
      updated += 1;
    }
    refreshActiveCount();
    return Object.freeze({ frame: updateCalls, dt: d, updated, ended, active: activeCount });
  }
  function seek(id, t) {
    if (disposed || !hasOwn(skills, id) || !isFiniteNum(t)) return null;
    const sk = skills[id];
    sk.time = clamp(t, 0, sk.params.duration);
    const frame = applyUniforms(sk);
    sk.active = sk.time < sk.params.duration;
    sk.mesh.visible = sk.active;
    refreshActiveCount();
    return Object.freeze(Object.assign({}, frame, { visible: sk.mesh.visible, active: sk.active }));
  }
  function getFrame(id) {
    if (!hasOwn(skills, id)) return null;
    const sk = skills[id];
    const f = telegraphFrameCPU(id, sk.time, sk.params);
    return f ? Object.freeze(Object.assign({}, f, { visible: sk.mesh.visible, active: sk.active })) : null;
  }
  function getActive() {
    const list = [];
    for (const id of TELEGRAPH_IDS) if (skills[id].active) list.push(id);
    return Object.freeze(list);
  }
  function getState() {
    const st = {};
    for (const id of TELEGRAPH_IDS) {
      const sk = skills[id];
      st[id] = Object.freeze({ active: sk.active, time: sk.time, duration: sk.params.duration, visible: sk.mesh.visible, params: Object.freeze(Object.assign({}, sk.params)) });
    }
    return Object.freeze({ activeCount, active: getActive(), skills: Object.freeze(st), plays: playCount, finished: finishedCount, updates: updateCalls, disposed });
  }
  function getStats() {
    return Object.freeze({
      telegraphs: TELEGRAPH_IDS.length, geometries: 3, materials: 3, textures: 0,
      drawCallsAdded: activeCount, active: activeCount, plays: playCount, finished: finishedCount,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let geometries = 0; let materials = 0; let errors = 0; let removed = 0;
    for (const id of TELEGRAPH_IDS) {
      const sk = skills[id];
      try { if (sk.geometry && sk.geometry.dispose) { sk.geometry.dispose(); geometries += 1; } } catch (e) { errors += 1; }
      try { if (sk.material && sk.material.dispose) { sk.material.dispose(); materials += 1; } } catch (e) { errors += 1; }
      sk.active = false; sk.mesh.visible = false;
    }
    try { if (group.parent && typeof group.parent.remove === 'function') { group.parent.remove(group); removed = 1; } } catch (e) { errors += 1; }
    activeCount = 0;
    report = Object.freeze({ disposed: true, geometries, materials, textures: 0, removedFromParent: removed, errors });
    return report;
  }

  return {
    kind: 'boss_telegraph_3d', name: o.name, group, skills,
    play, stop, stopAll, update, seek, getFrame, getActive, getState, getStats,
    stats: getStats(), dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   브리프 이름표(설명용 동결 핸들) · 기본 export
   ════════════════════════════════════════════════════════════════════════ */
export const CloudShadowScatterV49 = Object.freeze({
  id: 'CloudShadowScatterV49', create: createCloudShadowScatter, defaults: CLOUD_DEFAULTS, ranges: CLOUD_RANGES,
  shaderSources: CLOUD_SHADER_SOURCES, uniformNames: CLOUD_UNIFORM_NAMES, programKey: CLOUD_SHADER_SOURCES.programKey,
});
export const WeatherSurfaceModulatorV49 = Object.freeze({
  id: 'WeatherSurfaceModulatorV49', create: createWeatherSurfaceModulator, defaults: WSM_DEFAULTS, ranges: WSM_RANGES,
  states: WSM_STATES, presets: WSM_PRESETS, shaderSources: WSM_SHADER_SOURCES, uniformNames: WSM_UNIFORM_NAMES,
});
export const BossTelegraph3DV49 = Object.freeze({
  id: 'BossTelegraph3DV49', create: createBossTelegraph3D, defaults: TELEGRAPH_DEFAULTS, ranges: TELEGRAPH_RANGES,
  optionRanges: TELEGRAPH_OPTION_RANGES, ids: TELEGRAPH_IDS, defs: TELEGRAPH_DEFS, shaderSources: TELEGRAPH_SHADER_SOURCES,
});

export default {
  MODULE_ID, MODULE_VERSION,
  CLOUD_DEFAULTS, CLOUD_RANGES, CLOUD_UNIFORM_NAMES, CLOUD_SHADER_SOURCES,
  injectCloudShadowVertex, injectCloudShadowFragment, normalizeCloudShadowOptions,
  cloudSampleCPU, cloudScatterCPU, cloudApplyCPU, createCloudShadowScatter, CloudShadowScatterV49,
  WSM_STATES, WSM_PRESETS, WSM_DEFAULTS, WSM_RANGES, WSM_UNIFORM_NAMES, WSM_SHADER_SOURCES,
  injectWeatherVertex, injectWeatherFragment, normalizeWeatherOptions,
  weatherStateTargetCPU, wsmBlendCPU, wsmFrostMaskCPU, wsmRoughnessCPU, wsmAlbedoCPU, wsmSheenCPU, wsmApplyCPU,
  createWeatherSurfaceModulator, WeatherSurfaceModulatorV49,
  TELEGRAPH_IDS, FAN_INNER_FRAC, TELEGRAPH_DEFS, TELEGRAPH_RANGES, TELEGRAPH_DEFAULTS, TELEGRAPH_OPTION_RANGES,
  TELEGRAPH_VERTEX_SHADER, FAN_FRAGMENT_SHADER, DONUT_FRAGMENT_SHADER, LANE_FRAGMENT_SHADER, TELEGRAPH_SHADER_SOURCES,
  normalizeBossTelegraphOptions, normalizeTelegraphParams, telegraphFrameCPU, telegraphShapeCPU,
  createBossTelegraph3D, BossTelegraph3DV49,
};

