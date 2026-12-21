// darkchoco_waterfoam_decals_ik_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9 2탄 「해안 물거품·마법진 장판·2본 발 접지 IK」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1탄 파일 무수정 · THREE 를 인자로 주입받는(import 없음 · 물 v4.7 깊이장만 상대 import) 독립 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(전부 GLSL 절차) · Math.random 없음 · DOM 없음 · 결정론.
//
//  ■ ① ShorelineFoamV49 — createShorelineFoam(THREE, opts) — v4.7 물 셰이더 위 1드로우콜 오버레이
//    · v4.7 물 프리셋(harbor · stream · puddle)의 해안선 거리/수심장(sampleWaterEdge · sampleWaterDepth)을 그대로 재사용해
//      수면과 정확히 같은 해안선에 얹힌다(단일 로직 기준표).
//    · 물 안쪽: 밀려오는 흰 파도 거품 띠 — 4옥타브 FBM 노이즈 알파 + 흐르는 스크롤 + 사인 '박자(lap)'로 물가로 밀려왔다 빠지는 레이스 거품,
//      바깥쪽 얇은 재유입 거품 선, 젖은 띠 앞쪽 잔거품(플렉).
//    · 물 밖(물가 바깥): 젖은 바위/모래 띠 — 어두운 젖은 톤 + 노이즈 섭동 법선 기반 태양 스페큘러 하이라이트/글린트(1드로우콜 단일 패스).
//    · 옵션: preset · width · length · segmentsX · segmentsZ · seed · position · rotationY · intensity · foamStrength · wetStrength ·
//            sunDir · sunColor · foamColor · wetColor · margin.  런타임: update(t) · setIntensity · setFoamStrength · setWetStrength · dispose(멱등).
//    · 반환 handle: { kind:'shoreline_foam', group, mesh, geometry, material, uniforms, stats, config, update, ... }
//
//  ■ ② MagicCircleDecalV49 — createMagicCircleDecal(THREE, opts) — 스킬 시전 마법진 · 보스 예고 장판 · 아군 오라 (1드로우콜)
//    · CircleGeometry(1, 128) + 절차 GLSL ShaderMaterial(AdditiveBlending · depthWrite:false · toneMapped:false) — 블룸 없이도 선명한 발광.
//    · 모드 4종:
//        cast      — 스킬 시전 마법진: 8각 별 + 24방사광 + 바깥/안쪽 역회전 룬 링 + 중심 코어. uCharge 로 충전 발광 강화.
//        telegraph — 보스 예고 장판: 0→100% 차오르는 충전 게이지 아크(눈금 60틱 + 선두 헤드 글로우) · 중심에서 차오르는 장판 필 ·
//                    회전 룬 링 · 위험 사선 해저드 · 만충 시 점멸. setCharge(0..1) 로 게이지 제어.
//        heal      — 아군 힐 오라 링: 부드러운 이중 링 + 4분할 회전 아치 + 상승 치유 파문 + 회전 십자 아이콘 4개.
//        buff      — 아군 버프 오라 링: 금빛 역회전 룬 링 + 8방향 상승 화살촉(chevron) + 4각 별/코어.
//    · 옵션: mode · radius · x · y · z · intensity · charge · runeCount · spin · pulseHz · seed · color · hotColor.
//    · 런타임: update(t)(시간의 순수 함수 · NaN/음수/Infinity 무시) · setCharge · setIntensity · setVisible · setPosition · dispose(멱등 · group 분리).
//
//  ■ ③ FootIKV49 — 순수 해석적 2본 IK + THREE 어댑터 createFootIK(THREE, opts)
//    · solveTwoBoneIK(hip, target, l1, l2, poleHint): 코사인 법칙 기반 무릎·발끝 해석해(도달 불가 시 최대 신장으로 클램프 보고).
//    · createFootIK: 22본 액터 리그(pelvis · thighL/R · shinL/R · footL/R)에 붙여
//      좌/우 발 위치의 지면 표고(높이 함수 heightFn 또는 groundMeshes 레이캐스트)와 지면 법선(수치 미분)을 샘플 →
//      (1) 골반 높이 보정: 좌우 발 높이 평균 추종(pelvisFollow) − 최대 도달 결손(leg reach deficit), 상·하한 클램프
//      (2) 허벅지·정강이 월드 방향 회전: 현재 뼈 방향 → 목표 무릎/발목 방향 쿼터니언(무릎은 발 정면 pole 로 앞쪽 굽힘)
//      (3) 발 지면 정렬: 발 로컬 +Y 를 지면 법선으로 최단 회전(최대 각도 클램프 · footAlign 가중)
//    · update(dt) 로 적용 전 로컬 변환을 스냅샷하고 restore() 로 원복(애니메이터가 절대값을 다시 쓰지 않는 뼈 누적 방지).
//    · 옵션: bones · heightFn | groundMeshes · rayFromY · rayLength · ankleHeight · pelvisFollow · pelvisDownMax · pelvisUpMax ·
//            maxReachRatio · footAlign · maxFootAngleDeg · maxStepHeight · weight.  런타임: setWeight · calibrate · restore · dispose.
//
//  · 생성 옵션은 전부 fail-closed(알 수 없는 키 · 타입 · 범위 밖 → 예외), 런타임 입력은 무시/클램프(예외 없음).
//  · 검증: qa/test_darkchoco_v49_part2.js (Node · 실제 r147 three.min.js) · qa/lint_modules.py
//          qa/v49_part2_preview.html + qa/smoke_darkchoco_v49_part2.py (Playwright WebGL2 1920×1080 실렌더 시트)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

import {
  WATER_PRESETS as W47_WATER_PRESETS,
  sampleWaterDepth as W47_sampleWaterDepth,
  sampleWaterEdge as W47_sampleWaterEdge,
} from './darkchoco_water_v47.js';

export const MODULE_ID = 'darkchoco_waterfoam_decals_ik_v49';
export const MODULE_VERSION = '49.0.0';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/* ════════════════════════════════════════════════════════════════════════
   색 변환 · 벡터 유틸
   ════════════════════════════════════════════════════════════════════════ */
function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function hexToLinear(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return Object.freeze([
    srgbToLinear(((n >> 16) & 255) / 255),
    srgbToLinear(((n >> 8) & 255) / 255),
    srgbToLinear((n & 255) / 255),
  ]);
}
function normalize3(v) {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (!(len > 1e-9)) return [0, 1, 0];
  return [v[0] / len, v[1] / len, v[2] / len];
}
function readVec3(v) {
  if (Array.isArray(v) && v.length === 3 && v.every(isFiniteNum)) return [v[0], v[1], v[2]];
  if (v && typeof v === 'object' && isFiniteNum(v.x) && isFiniteNum(v.y) && isFiniteNum(v.z)) return [v.x, v.y, v.z];
  return null;
}

/* ════════════════════════════════════════════════════════════════════════
   공용 검증 · 자원 disposer
   ════════════════════════════════════════════════════════════════════════ */
function assertOptionKeys(input, allowed, label) {
  if (input === undefined) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (allowed.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 옵션 ' + k);
  }
  return input;
}
function assertThree(THREE, ctors, consts, label) {
  if (!THREE || typeof THREE !== 'object') throw new TypeError(label + ': THREE (Three.js r147) 를 주입해야 합니다');
  for (const k of ctors) if (typeof THREE[k] !== 'function') throw new TypeError(label + ': THREE.' + k + ' 생성자가 필요합니다');
  for (const k of consts) if (THREE[k] === undefined) throw new TypeError(label + ': THREE.' + k + ' 상수가 필요합니다');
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
function readHexColor(v, name, label) {
  if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) throw new TypeError(label + ': ' + name + ' 는 #RRGGBB 문자열이어야 합니다');
  const c = hexToLinear(v);
  return [c[0], c[1], c[2]];
}
function readUnitVec3(v, name, label) {
  const a = readVec3(v);
  if (!a) throw new TypeError(label + ': ' + name + ' 는 유한한 수 3개 배열이어야 합니다');
  if (Math.hypot(a[0], a[1], a[2]) < 1e-6) throw new RangeError(label + ': ' + name + ' 는 0 벡터일 수 없습니다');
  return normalize3(a);
}

function makeDisposer(group, reg) {
  let disposed = false;
  let report = null;
  return {
    isDisposed() { return disposed; },
    dispose() {
      if (disposed) return report;
      disposed = true;
      let geometries = 0;
      let materials = 0;
      let errors = 0;
      for (const m of reg.mats) {
        if (!m || typeof m.dispose !== 'function') continue;
        try { m.dispose(); materials += 1; } catch (e) { errors += 1; }
      }
      for (const g of reg.geos) {
        if (!g || typeof g.dispose !== 'function') continue;
        try { g.dispose(); geometries += 1; } catch (e) { errors += 1; }
      }
      try {
        if (group && typeof group.clear === 'function') group.clear();
        else if (group && Array.isArray(group.children)) {
          while (group.children.length > 0) group.remove(group.children[group.children.length - 1]);
        }
      } catch (e) { errors += 1; }
      try {
        if (group && group.parent && typeof group.parent.remove === 'function') group.parent.remove(group);
      } catch (e) { errors += 1; }
      report = Object.freeze({ disposed: true, geometries, materials, errors });
      return report;
    },
  };
}
function makeRegistry() {
  const geos = new Set();
  const mats = new Set();
  return { geos, mats, geo(g) { if (g) geos.add(g); return g; }, mat(m) { if (m) mats.add(m); return m; } };
}
function compatFragmentShader(THREE, src) {
  try {
    if (THREE && THREE.ShaderChunk && THREE.ShaderChunk.colorspace_fragment && !THREE.ShaderChunk.encodings_fragment) {
      return String(src).replace(/#include <encodings_fragment>/g, '#include <colorspace_fragment>');
    }
  } catch (e) { /* noop */ }
  return src;
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ① ShorelineFoamV49 — 해안 물거품 & 젖은 지면 스페큘러 1드로우콜 오버레이
   ════════════════════════════════════════════════════════════════════════ */
export const FOAM_PRESET_KEYS = Object.freeze(['harbor', 'stream', 'puddle']);
export const DEFAULT_FOAM_PRESET = 'harbor';
export const FOAM_SIZE_RANGE = Object.freeze([0.4, 200]);
export const FOAM_SEGMENTS_RANGE = Object.freeze([8, 200]);
export const FOAM_SEED_RANGE = Object.freeze([0, 4294967295]);
export const FOAM_MARGIN_RANGE = Object.freeze([0, 0.4]);
export const FOAM_INTENSITY_RANGE = Object.freeze([0, 3]);
export const FOAM_STRENGTH_RANGE = Object.freeze([0, 3]);

// 프리셋의 크기·분할·시드·깊이장은 v4.7 물 프리셋과 같은 기준표를 쓴다(해안선 1:1 정합).
export const FOAM_PRESETS = Object.freeze({
  harbor: Object.freeze({
    ko: '항구 해안 물거품',
    defaultWidth: W47_WATER_PRESETS.harbor.defaultWidth,
    defaultLength: W47_WATER_PRESETS.harbor.defaultLength,
    segX: W47_WATER_PRESETS.harbor.segX, segZ: W47_WATER_PRESETS.harbor.segZ,
    defaultSeed: W47_WATER_PRESETS.harbor.defaultSeed,
    flowDir: W47_WATER_PRESETS.harbor.flowDir,
    foamStart: 0.64, foamEnd: 0.895, foamPulse: 0.030, lapSpeed: 0.85,
    foamScale: 2.1, foamSpeed: 0.34, fbmGain: 1.0, gritScale: 3.1,
    foamStrength: 1.05, wetStrength: 0.95, wetWidth: 0.085, sheenStrength: 1.25, sheenPower: 110, grainScale: 9.0,
    foamColor: '#eef5f7', wetColor: '#131c24', sunColor: '#ffd39a', sunDir: Object.freeze([-0.3611, 0.3009, -0.8826]),
    margin: 0.10, intensity: 1.0,
  }),
  stream: Object.freeze({
    ko: '개울 물가 물거품',
    defaultWidth: W47_WATER_PRESETS.stream.defaultWidth,
    defaultLength: W47_WATER_PRESETS.stream.defaultLength,
    segX: W47_WATER_PRESETS.stream.segX, segZ: W47_WATER_PRESETS.stream.segZ,
    defaultSeed: W47_WATER_PRESETS.stream.defaultSeed,
    flowDir: W47_WATER_PRESETS.stream.flowDir,
    foamStart: 0.70, foamEnd: 0.905, foamPulse: 0.028, lapSpeed: 1.7,
    foamScale: 4.6, foamSpeed: 0.55, fbmGain: 1.05, gritScale: 3.4,
    foamStrength: 1.20, wetStrength: 1.0, wetWidth: 0.14, sheenStrength: 0.95, sheenPower: 72, grainScale: 8.0,
    foamColor: '#eaf2f4', wetColor: '#221b14', sunColor: '#ffc87c', sunDir: Object.freeze([-0.3611, 0.3009, -0.8826]),
    margin: 0.14, intensity: 1.0,
  }),
  puddle: Object.freeze({
    ko: '웅덩이 물가 물거품',
    defaultWidth: W47_WATER_PRESETS.puddle.defaultWidth,
    defaultLength: W47_WATER_PRESETS.puddle.defaultLength,
    segX: W47_WATER_PRESETS.puddle.segX, segZ: W47_WATER_PRESETS.puddle.segZ,
    defaultSeed: W47_WATER_PRESETS.puddle.defaultSeed,
    flowDir: W47_WATER_PRESETS.puddle.flowDir,
    foamStart: 0.80, foamEnd: 0.925, foamPulse: 0.016, lapSpeed: 1.15,
    foamScale: 3.8, foamSpeed: 0.14, fbmGain: 0.95, gritScale: 3.0,
    foamStrength: 0.78, wetStrength: 0.95, wetWidth: 0.16, sheenStrength: 0.90, sheenPower: 96, grainScale: 10.0,
    foamColor: '#e8f1f2', wetColor: '#241c15', sunColor: '#ffd08e', sunDir: Object.freeze([-0.3611, 0.3009, -0.8826]),
    margin: 0.20, intensity: 1.0,
  }),
});

const FOAM_OPTION_KEYS = Object.freeze([
  'preset', 'width', 'length', 'segmentsX', 'segmentsZ', 'seed', 'position', 'rotationY',
  'intensity', 'foamStrength', 'wetStrength', 'sunDir', 'sunColor', 'foamColor', 'wetColor', 'margin',
]);

export function normalizeFoamOptions(opts) {
  const label = 'createShorelineFoam';
  const o = assertOptionKeys(opts, FOAM_OPTION_KEYS, label);
  const preset = o.preset === undefined ? DEFAULT_FOAM_PRESET : o.preset;
  if (typeof preset !== 'string' || FOAM_PRESET_KEYS.indexOf(preset) < 0) {
    throw new RangeError(label + ': 알 수 없는 preset ' + String(preset));
  }
  const P = FOAM_PRESETS[preset];
  const width = o.width === undefined ? P.defaultWidth : readNumRange(o.width, FOAM_SIZE_RANGE, 'width', label);
  const length = o.length === undefined ? P.defaultLength : readNumRange(o.length, FOAM_SIZE_RANGE, 'length', label);
  const segmentsX = o.segmentsX === undefined ? P.segX : readIntRange(o.segmentsX, FOAM_SEGMENTS_RANGE, 'segmentsX', label);
  const segmentsZ = o.segmentsZ === undefined ? P.segZ : readIntRange(o.segmentsZ, FOAM_SEGMENTS_RANGE, 'segmentsZ', label);
  const seed = o.seed === undefined ? P.defaultSeed : readIntRange(o.seed, FOAM_SEED_RANGE, 'seed', label) >>> 0;
  let position = [0, 0.02, 0];
  if (o.position !== undefined) {
    const p = readVec3(o.position);
    if (!p) throw new TypeError(label + ': position 은 유한한 수 3개 배열이어야 합니다');
    position = p;
  }
  const rotationY = o.rotationY === undefined ? 0 : o.rotationY;
  if (!isFiniteNum(rotationY)) throw new TypeError(label + ': rotationY 는 유한한 수여야 합니다');
  const intensity = o.intensity === undefined ? P.intensity : readNumRange(o.intensity, FOAM_INTENSITY_RANGE, 'intensity', label);
  const foamStrength = o.foamStrength === undefined ? P.foamStrength : readNumRange(o.foamStrength, FOAM_STRENGTH_RANGE, 'foamStrength', label);
  const wetStrength = o.wetStrength === undefined ? P.wetStrength : readNumRange(o.wetStrength, FOAM_STRENGTH_RANGE, 'wetStrength', label);
  const margin = o.margin === undefined ? P.margin : readNumRange(o.margin, FOAM_MARGIN_RANGE, 'margin', label);
  const sunDir = o.sunDir === undefined ? W47_WATER_PRESETS[preset].sunDir.slice() : readUnitVec3(o.sunDir, 'sunDir', label);
  const sunColor = o.sunColor === undefined ? P.sunColor : (typeof o.sunColor === 'string' ? o.sunColor : null);
  if (sunColor === null || !/^#[0-9a-fA-F]{6}$/.test(sunColor)) throw new TypeError(label + ': sunColor 는 #RRGGBB 문자열이어야 합니다');
  const foamColor = o.foamColor === undefined ? P.foamColor : o.foamColor;
  const wetColor = o.wetColor === undefined ? P.wetColor : o.wetColor;
  if (typeof foamColor !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(foamColor)) throw new TypeError(label + ': foamColor 는 #RRGGBB 문자열이어야 합니다');
  if (typeof wetColor !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(wetColor)) throw new TypeError(label + ': wetColor 는 #RRGGBB 문자열이어야 합니다');
  return { preset, width, length, segmentsX, segmentsZ, seed, position, rotationY, intensity, foamStrength, wetStrength, sunDir, sunColor, foamColor, wetColor, margin };
}

export const FOAM_VERTEX_SHADER = [
  'attribute float aDepth;',
  'attribute float aEdge;',
  'varying vec3 vWorldPos;',
  'varying float vDepth;',
  'varying float vEdge;',
  'void main() {',
  '  vec4 wp = modelMatrix * vec4(position, 1.0);',
  '  vWorldPos = wp.xyz;',
  '  vDepth = clamp(aDepth, 0.0, 1.0);',
  '  vEdge = aEdge;',
  '  gl_Position = projectionMatrix * viewMatrix * wp;',
  '}',
].join('\n');

export const FOAM_FRAGMENT_SHADER = [
  'varying vec3 vWorldPos;',
  'varying float vDepth;',
  'varying float vEdge;',
  '',
  'uniform float uTime;',
  'uniform float uSeed;',
  'uniform float uIntensity;',
  'uniform float uFoamStrength;',
  'uniform float uWetStrength;',
  'uniform vec2 uFlowDir;',
  'uniform vec3 uFoamColor;',
  'uniform vec3 uWetColor;',
  'uniform vec3 uSunColor;',
  'uniform vec3 uSunDir;',
  'uniform vec4 uFoamParams;',   // (foamStart, foamEnd, foamPulse, lapSpeed)
  'uniform vec4 uFoamDetail;',   // (foamScale, foamSpeed, fbmGain, gritScale)
  'uniform vec4 uWetParams;',    // (wetWidth, sheenStrength, sheenPower, grainScale)
  '',
  'float hash12(vec2 p) {',
  '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
  '  p3 += dot(p3, p3.yzx + 33.33);',
  '  return fract((p3.x + p3.y) * p3.z);',
  '}',
  'float vnoise(vec2 p) {',
  '  vec2 i = floor(p);',
  '  vec2 f = fract(p);',
  '  vec2 u = f * f * (3.0 - 2.0 * f);',
  '  float a = hash12(i);',
  '  float b = hash12(i + vec2(1.0, 0.0));',
  '  float c = hash12(i + vec2(0.0, 1.0));',
  '  float d = hash12(i + vec2(1.0, 1.0));',
  '  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);',
  '}',
  'float fbm4(vec2 p) {',
  '  float v = 0.0;',
  '  float amp = 0.52;',
  '  for (int i = 0; i < 4; i++) {',
  '    v += amp * vnoise(p);',
  '    p = p * 2.07 + vec2(13.1, 7.7);',
  '    amp *= 0.5;',
  '  }',
  '  return v;',
  '}',
  'void main() {',
  '  float edge = vEdge;',
  '  float wetWidth = uWetParams.x;',
  '  if (edge < -wetWidth) discard;',
  '  if (edge > 0.0 && vDepth > 0.995) discard;',
  '',
  '  vec2 p = vWorldPos.xz;',
  '  float inside = step(0.0, edge);',
  '  float shore = 1.0 - clamp(vDepth, 0.0, 1.0);',
  '',
  '  // 흔들리는 해안선(노이즈) + 밀려오는 파도 박자',
  '  float wob = vnoise(p * 0.9 + vec2(uSeed * 3.1, uSeed * 1.7)) - 0.5;',
  '  float shoreW = clamp(shore + wob * 0.035, 0.0, 1.0);',
  '  float lap = sin(uTime * uFoamParams.w + dot(p, uFlowDir) * 1.65 + uSeed * 2.0) * uFoamParams.z;',
  '  float f0 = uFoamParams.x + lap;',
  '  float f1 = uFoamParams.y + lap * 0.42;',
  '  float band = smoothstep(f0, f0 + (f1 - f0) * 0.45, shoreW) * (1.0 - smoothstep(f1 - 0.022, f1, shoreW));',
  '',
  '  // 흐르는 FBM 4옥타브 거품 무늬 (바다/개울은 흐름 방향으로 스크롤)',
  '  vec2 fp = p * uFoamDetail.x - uFlowDir * (uTime * uFoamDetail.y * uFoamDetail.x * 0.35) + vec2(uSeed * 0.71, uSeed * 0.33);',
  '  float fbmA = fbm4(fp);',
  '  float fbmB = fbm4(fp * 2.3 + vec2(-4.7, 6.1) + vec2(uTime * 0.06, 0.0));',
  '  float lace = mix(fbmA, fbmB, 0.45) * uFoamDetail.z;',
  '  float crease = smoothstep(0.44, 0.74, lace);',
  '  float grit = vnoise(fp * uFoamDetail.w + vec2(3.7, -1.9 + uTime * 0.2));',
  '',
  '  // 주 거품 띠 + 바깥쪽 얇은 재유입 거품 선 + 물가 앞쪽 잔거품(플렉)',
  '  float foam = band * (0.18 + 0.92 * crease + 0.24 * grit) * uFoamStrength;',
  '  float band2 = smoothstep(f0 - 0.11, f0 - 0.035, shoreW) * (1.0 - smoothstep(f0 - 0.008, f0 + 0.03, shoreW));',
  '  foam += band2 * smoothstep(0.50, 0.84, fbmB) * 0.34 * uFoamStrength;',
  '  float fleck = smoothstep(0.62, 0.86, fbmB) * smoothstep(f1 - 0.01, f1 + 0.05, shoreW)',
  '    * (1.0 - smoothstep(f1 + 0.06, min(1.0, f1 + 0.16), shoreW)) * 0.28 * uFoamStrength;',
  '  foam += fleck;',
  '  foam = clamp(foam * inside * uIntensity, 0.0, 1.0);',
  '',
  '  // 물가 바깥 젖은 바위/모래 — 어두운 젖은 톤 + 노이즈 섭동 법선 태양 스페큘러',
  '  float landDist = -edge;',
  '  float wetMask = (1.0 - inside) * (1.0 - smoothstep(0.0, wetWidth, landDist));',
  '  float grain = 0.55 + 0.45 * vnoise(p * uWetParams.w + vec2(1.3, 7.9));',
  '  float nC = vnoise(p * 5.3);',
  '  float nX = vnoise(p * 5.3 + vec2(0.07, 0.0));',
  '  float nZ = vnoise(p * 5.3 + vec2(0.0, 0.07));',
  '  vec3 N = normalize(vec3((nC - nX) * 4.2, 1.0, (nC - nZ) * 4.2));',
  '  vec3 V = normalize(cameraPosition - vWorldPos);',
  '  vec3 R = reflect(-V, N);',
  '  float sdot = max(dot(R, uSunDir), 0.0);',
  '  float sheen = pow(sdot, uWetParams.z) * uWetParams.y;',
  '  float glint = pow(sdot, 14.0) * 0.18;',
  '  float ripple = 0.6 + 0.4 * vnoise(p * 7.0 + vec2(uTime * 0.12, -uTime * 0.08));',
  '  vec3 wetCol = uWetColor * (0.50 + 0.50 * grain) + uSunColor * ((sheen + glint) * ripple * grain);',
  '  float wetA = wetMask * uWetStrength * (0.55 + 0.45 * clamp(sheen * 1.4 + 0.3, 0.0, 1.0)) * uIntensity;',
  '  wetA *= smoothstep(-wetWidth, -wetWidth * 0.55, edge) * 0.92;',
  '',
  '  vec3 foamCol = uFoamColor * (0.86 + 0.30 * lace);',
  '  vec3 col = mix(wetCol, foamCol, foam);',
  '  float alpha = clamp(max(foam, wetA), 0.0, 1.0);',
  '  if (alpha <= 0.002) discard;',
  '  gl_FragColor = vec4(col, alpha);',
  '  #include <tonemapping_fragment>',
  '  #include <encodings_fragment>',
  '}',
].join('\n');

export const FOAM_SHADER_SOURCES = Object.freeze({
  vertex: FOAM_VERTEX_SHADER,
  fragment: FOAM_FRAGMENT_SHADER,
});

function buildFoamGeometry(T, o) {
  const cols = o.segmentsX + 1;
  const rows = o.segmentsZ + 1;
  const vCount = cols * rows;
  const pos = new Float32Array(vCount * 3);
  const uvs = new Float32Array(vCount * 2);
  const dep = new Float32Array(vCount);
  const edg = new Float32Array(vCount);
  const span = 1 + 2 * o.margin;
  let p = 0; let q = 0; let k = 0;
  let wetVertices = 0; let foamVertices = 0;
  for (let j = 0; j < rows; j += 1) {
    const baseV = -o.margin + (j / o.segmentsZ) * span;
    for (let i = 0; i < cols; i += 1) {
      const baseU = -o.margin + (i / o.segmentsX) * span;
      const d = W47_sampleWaterDepth(o.preset, baseU, baseV, o.seed);
      const e = W47_sampleWaterEdge(o.preset, baseU, baseV, o.seed);
      pos[p++] = (baseU - 0.5) * o.width;
      pos[p++] = 0;
      pos[p++] = (baseV - 0.5) * o.length;
      uvs[q++] = baseU;
      uvs[q++] = baseV;
      dep[k] = d;
      edg[k] = e;
      if (d > 0) foamVertices += 1;
      if (e < 0 && e >= -FOAM_PRESETS[o.preset].wetWidth) wetVertices += 1;
      k += 1;
    }
  }
  const triCount = o.segmentsX * o.segmentsZ * 2;
  const idx = new Uint32Array(triCount * 3);
  let t = 0;
  for (let j = 0; j < o.segmentsZ; j += 1) {
    for (let i = 0; i < o.segmentsX; i += 1) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d2 = c + 1;
      idx[t++] = a; idx[t++] = c; idx[t++] = b;
      idx[t++] = b; idx[t++] = c; idx[t++] = d2;
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.BufferAttribute(uvs, 2));
  geo.setAttribute('aDepth', new T.BufferAttribute(dep, 1));
  geo.setAttribute('aEdge', new T.BufferAttribute(edg, 1));
  geo.setIndex(new T.BufferAttribute(idx, 1));
  return { geometry: geo, vertices: vCount, triangles: triCount, foamVertices, wetVertices };
}

function buildFoamUniforms(P, o) {
  return {
    uTime: { value: 0 },
    uSeed: { value: (o.seed % 257) * 0.37 + 0.41 },
    uIntensity: { value: o.intensity },
    uFoamStrength: { value: o.foamStrength },
    uWetStrength: { value: o.wetStrength },
    uFlowDir: { value: [P.flowDir[0], P.flowDir[1]] },
    uFoamColor: { value: hexToLinear(o.foamColor).slice() },
    uWetColor: { value: hexToLinear(o.wetColor).slice() },
    uSunColor: { value: hexToLinear(o.sunColor).slice() },
    uSunDir: { value: o.sunDir.slice() },
    uFoamParams: { value: [P.foamStart, P.foamEnd, P.foamPulse, P.lapSpeed] },
    uFoamDetail: { value: [P.foamScale, P.foamSpeed, P.fbmGain, P.gritScale] },
    uWetParams: { value: [P.wetWidth, P.sheenStrength, P.sheenPower, P.grainScale] },
  };
}

export function createShorelineFoam(THREE, opts) {
  const label = 'darkchoco_waterfoam_decals_ik_v49.createShorelineFoam';
  assertThree(THREE, ['Group', 'Mesh', 'ShaderMaterial', 'BufferGeometry', 'BufferAttribute'], ['NormalBlending', 'DoubleSide'], label);
  const o = normalizeFoamOptions(opts);
  const P = FOAM_PRESETS[o.preset];
  const reg = makeRegistry();

  const group = new THREE.Group();
  group.name = 'v49_shoreline_foam_' + o.preset;
  if (group.position && typeof group.position.set === 'function') group.position.set(o.position[0], o.position[1], o.position[2]);
  group.rotation.y = o.rotationY;

  const built = buildFoamGeometry(THREE, o);
  reg.geo(built.geometry);
  const uniforms = buildFoamUniforms(P, o);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: FOAM_VERTEX_SHADER,
    fragmentShader: compatFragmentShader(THREE, FOAM_FRAGMENT_SHADER),
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  material.name = 'v49_shoreline_foam_material_' + o.preset;
  reg.mat(material);
  const mesh = new THREE.Mesh(built.geometry, material);
  mesh.name = 'v49_shoreline_foam_mesh_' + o.preset;
  mesh.renderOrder = 5;
  group.add(mesh);

  const disposer = makeDisposer(group, reg);
  const state = { time: 0, intensity: o.intensity, foamStrength: o.foamStrength, wetStrength: o.wetStrength };
  const stats = Object.freeze({
    geometries: 1, materials: 1, meshes: 1, drawCalls: 1,
    vertices: built.vertices, triangles: built.triangles,
    foamVertices: built.foamVertices, wetVertices: built.wetVertices,
  });
  const config = Object.freeze(Object.assign({}, o, { position: o.position.slice(), sunDir: o.sunDir.slice() }));
  const snapshot = () => Object.freeze({
    time: state.time, intensity: state.intensity, foamStrength: state.foamStrength, wetStrength: state.wetStrength,
    preset: o.preset, seeded: o.seed, drawCalls: 1,
  });

  return {
    kind: 'shoreline_foam', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    preset: o.preset, ko: P.ko, seed: o.seed,
    width: o.width, length: o.length, segmentsX: o.segmentsX, segmentsZ: o.segmentsZ, margin: o.margin,
    group, mesh, geometry: built.geometry, material, uniforms, stats, config,
    getTime() { return state.time; },
    getState: snapshot,
    update(t) {
      if (disposer.isDisposed() || !isFiniteNum(t) || t < 0) return state.time;
      state.time = t;
      uniforms.uTime.value = t;
      return state.time;
    },
    setIntensity(v) {
      if (disposer.isDisposed() || !isFiniteNum(v)) return state.intensity;
      state.intensity = clamp(v, FOAM_INTENSITY_RANGE[0], FOAM_INTENSITY_RANGE[1]);
      uniforms.uIntensity.value = state.intensity;
      return state.intensity;
    },
    setFoamStrength(v) {
      if (disposer.isDisposed() || !isFiniteNum(v)) return state.foamStrength;
      state.foamStrength = clamp(v, FOAM_STRENGTH_RANGE[0], FOAM_STRENGTH_RANGE[1]);
      uniforms.uFoamStrength.value = state.foamStrength;
      return state.foamStrength;
    },
    setWetStrength(v) {
      if (disposer.isDisposed() || !isFiniteNum(v)) return state.wetStrength;
      state.wetStrength = clamp(v, FOAM_STRENGTH_RANGE[0], FOAM_STRENGTH_RANGE[1]);
      uniforms.uWetStrength.value = state.wetStrength;
      return state.wetStrength;
    },
    dispose: disposer.dispose,
    isDisposed: disposer.isDisposed,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② MagicCircleDecalV49 — 스킬 시전 마법진 · 보스 예고 장판(충전 게이지) · 힐/버프 오라 링
   ════════════════════════════════════════════════════════════════════════ */
export const MAGIC_MODE_IDS = Object.freeze(['cast', 'telegraph', 'heal', 'buff']);
export const MAGIC_MODES = Object.freeze({
  cast: Object.freeze({
    index: 0, ko: '스킬 시전 마법진', color: '#3fa8ff', hotColor: '#d8f4ff',
    defaultRadius: 3.2, runeCount: 24, spin: 1.0, pulseHz: 1.4, intensity: 1.05, charge: 0.85,
  }),
  telegraph: Object.freeze({
    index: 1, ko: '보스 예고 장판', color: '#ff4a2a', hotColor: '#ffd36a',
    defaultRadius: 5.0, runeCount: 28, spin: 0.7, pulseHz: 1.6, intensity: 1.15, charge: 0.72,
  }),
  heal: Object.freeze({
    index: 2, ko: '아군 힐 오라', color: '#43e08a', hotColor: '#e8ffe9',
    defaultRadius: 2.6, runeCount: 16, spin: 0.8, pulseHz: 1.1, intensity: 1.0, charge: 1.0,
  }),
  buff: Object.freeze({
    index: 3, ko: '아군 버프 오라', color: '#f2b938', hotColor: '#fff2c4',
    defaultRadius: 2.8, runeCount: 20, spin: 1.15, pulseHz: 2.0, intensity: 1.05, charge: 1.0,
  }),
});

export const MAGIC_RANGES = Object.freeze({
  radius: Object.freeze([0.3, 30]),
  x: Object.freeze([-500, 500]),
  y: Object.freeze([0, 2]),
  z: Object.freeze([-500, 500]),
  intensity: Object.freeze([0.2, 3]),
  charge: Object.freeze([0, 1]),
  runeCount: Object.freeze([8, 64]),
  spin: Object.freeze([-4, 4]),
  pulseHz: Object.freeze([0, 6]),
  seed: Object.freeze([0, 4294967295]),
});

const MAGIC_OPTION_KEYS = Object.freeze([
  'mode', 'radius', 'x', 'y', 'z', 'intensity', 'charge', 'runeCount', 'spin', 'pulseHz', 'seed', 'color', 'hotColor',
]);

export function normalizeMagicOptions(opts) {
  const label = 'createMagicCircleDecal';
  const o = assertOptionKeys(opts, MAGIC_OPTION_KEYS, label);
  const mode = o.mode === undefined ? 'cast' : o.mode;
  if (typeof mode !== 'string' || MAGIC_MODE_IDS.indexOf(mode) < 0) throw new RangeError(label + ': 알 수 없는 mode ' + String(mode));
  const M = MAGIC_MODES[mode];
  const num = (key, range, def) => {
    if (o[key] === undefined) return def;
    if (!isFiniteNum(o[key])) throw new TypeError(label + ': ' + key + ' 는 유한한 수여야 합니다');
    if (o[key] < range[0] || o[key] > range[1]) throw new RangeError(label + ': ' + key + ' 범위 ' + range[0] + '~' + range[1]);
    return o[key];
  };
  const int = (key, range, def) => {
    if (o[key] === undefined) return def;
    if (!isInt(o[key])) throw new TypeError(label + ': ' + key + ' 는 정수여야 합니다');
    if (o[key] < range[0] || o[key] > range[1]) throw new RangeError(label + ': ' + key + ' 범위 ' + range[0] + '~' + range[1]);
    return o[key];
  };
  const color = (key, def) => {
    if (o[key] === undefined) return def;
    if (typeof o[key] !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(o[key])) throw new TypeError(label + ': ' + key + ' 는 #RRGGBB 문자열이어야 합니다');
    return o[key];
  };
  return {
    mode,
    radius: num('radius', MAGIC_RANGES.radius, M.defaultRadius),
    x: num('x', MAGIC_RANGES.x, 0),
    y: num('y', MAGIC_RANGES.y, 0.045),
    z: num('z', MAGIC_RANGES.z, 0),
    intensity: num('intensity', MAGIC_RANGES.intensity, M.intensity),
    charge: num('charge', MAGIC_RANGES.charge, M.charge),
    runeCount: int('runeCount', MAGIC_RANGES.runeCount, M.runeCount),
    spin: num('spin', MAGIC_RANGES.spin, M.spin),
    pulseHz: num('pulseHz', MAGIC_RANGES.pulseHz, M.pulseHz),
    seed: int('seed', MAGIC_RANGES.seed, 4917),
    color: color('color', M.color),
    hotColor: color('hotColor', M.hotColor),
  };
}

export const MAGIC_VERTEX_SHADER = [
  'varying vec2 vP;',
  'void main() {',
  '  vP = position.xy;',
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
  '}',
].join('\n');

export const MAGIC_FRAGMENT_SHADER = [
  'varying vec2 vP;',
  'uniform float uTime;',
  'uniform float uMode;',      // 0 cast · 1 telegraph · 2 heal · 3 buff
  'uniform float uCharge;',    // 0..1
  'uniform float uIntensity;',
  'uniform float uSeed;',
  'uniform float uRuneCount;',
  'uniform float uPulseHz;',
  'uniform float uCastAngle;',
  'uniform float uRuneAngle;',
  'uniform vec3 uColor;',
  'uniform vec3 uHot;',
  '',
  'const float TAU = 6.283185307179586;',
  'const float PI = 3.141592653589793;',
  '',
  'float hash11(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453123); }',
  'float ringLine(float r, float at, float w) { float d = (r - at) / w; return exp(-d * d); }',
  'float segD(vec2 p, vec2 a, vec2 b) {',
  '  vec2 pa = p - a; vec2 ba = b - a;',
  '  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);',
  '  return length(pa - ba * h);',
  '}',
  'float boxD(vec2 p, vec2 b) {',
  '  vec2 d = abs(p) - b;',
  '  return length(max(d, vec2(0.0))) + min(max(d.x, d.y), 0.0);',
  '}',
  'float vnoise(vec2 p) {',
  '  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
  '  float a = hash11(dot(i, vec2(2.17, 3.91)) + 1.7);',
  '  float b = hash11(dot(i + vec2(1.0, 0.0), vec2(2.17, 3.91)) + 1.7);',
  '  float c = hash11(dot(i + vec2(0.0, 1.0), vec2(2.17, 3.91)) + 1.7);',
  '  float d = hash11(dot(i + vec2(1.0, 1.0), vec2(2.17, 3.91)) + 1.7);',
  '  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);',
  '}',
  '',
  '// 회전 룬 링 — [inner, outer] 정규 반경, 셀마다 시드 해시 기반 7획 조합 룬 글리프',
  'float runeBand(float r, float a, float inner, float outer, float count, float angle, float seed) {',
  '  if (r < inner - 0.02 || r > outer + 0.02) return 0.0;',
  '  float rMid = 0.5 * (inner + outer);',
  '  float rHalf = 0.5 * (outer - inner);',
  '  float frame = ringLine(r, inner, 0.0030) * 0.95 + ringLine(r, outer, 0.0034) * 1.10;',
  '  float af = (a + angle) / TAU * count;',
  '  float id = floor(af);',
  '  float f = fract(af);',
  '  vec2 gp = vec2((f - 0.5) * 2.0, (r - rMid) / rHalf);',
  '  vec2 q = vec2(gp.x * 1.0, gp.y * 0.82);',
  '  float h = hash11(id * 1.37 + seed);',
  '  float k = floor(h * 127.0);',
  '  float b0 = mod(k, 2.0); k = floor(k / 2.0);',
  '  float b1 = mod(k, 2.0); k = floor(k / 2.0);',
  '  float b2 = mod(k, 2.0); k = floor(k / 2.0);',
  '  float b3 = mod(k, 2.0); k = floor(k / 2.0);',
  '  float b4 = mod(k, 2.0); k = floor(k / 2.0);',
  '  float b5 = mod(k, 2.0); k = floor(k / 2.0);',
  '  float b6 = mod(k, 2.0);',
  '  float anyStroke = b0 + b1 + b2 + b3 + b4 + b5 + b6;',
  '  float w = 0.060;',
  '  float d = 9.0;',
  '  d = min(d, mix(9.0, segD(q, vec2(-0.42, 0.48), vec2(0.42, 0.48)), b0));',
  '  d = min(d, mix(9.0, segD(q, vec2(0.0, -0.50), vec2(0.0, 0.50)), b1));',
  '  d = min(d, mix(9.0, segD(q, vec2(-0.38, -0.44), vec2(0.38, 0.44)), b2));',
  '  d = min(d, mix(9.0, segD(q, vec2(0.38, -0.44), vec2(-0.38, 0.44)), b3));',
  '  d = min(d, mix(9.0, segD(q, vec2(-0.42, -0.48), vec2(0.42, -0.48)), b4));',
  '  d = min(d, mix(9.0, segD(q, vec2(-0.28, 0.0), vec2(0.28, 0.0)), b5));',
  '  d = min(d, mix(9.0, segD(q, vec2(-0.30, 0.06), vec2(0.30, 0.38)), b6));',
  '  d = min(d, mix(9.0, segD(q, vec2(0.0, -0.44), vec2(0.0, 0.44)), 1.0 - step(0.5, anyStroke)));', // 전 비트 0 → 최소 1획 보장
  '  float glyph = 1.0 - smoothstep(w * 0.5, w * 1.25, d);',
  '  float glow = exp(-(d * d) / (w * w * 2.6)) * 0.32;',
  '  float inside = (1.0 - smoothstep(0.80, 0.92, abs(gp.y))) * (1.0 - smoothstep(0.76, 0.90, abs(gp.x)));',
  '  float sep = (1.0 - smoothstep(0.0, 0.07, abs(abs(gp.x) - 0.99)))',
  '    * smoothstep(inner + 0.008, inner + 0.016, r) * (1.0 - smoothstep(outer - 0.016, outer - 0.008, r)) * 0.55;',
  '  return frame + (glyph + glow) * inside * step(inner - 0.02, r) * step(r, outer + 0.02) + sep;',
  '}',
  '',
  'void main() {',
  '  vec2 q = vP;',
  '  float r = length(q);',
  '  if (r > 1.02) discard;',
  '  float a = atan(q.y, q.x);',
  '  float pulseHz = max(uPulseHz, 0.01);',
  '  float v = 0.0;',
  '  float hot = 0.0;',
  '',
  '  if (uMode < 0.5) {',
  '    // ── cast: 스킬 시전 마법진 ──',
  '    float rings = ringLine(r, 0.985, 0.0045) * 1.05 + ringLine(r, 0.905, 0.0036) * 0.85',
  '      + ringLine(r, 0.60, 0.0030) * 0.55 + ringLine(r, 0.40, 0.0024) * 0.40;',
  '    float runesOuter = runeBand(r, a, 0.68, 0.88, uRuneCount, uRuneAngle, uSeed);',
  '    float innerCount = max(6.0, floor(uRuneCount * 0.5));',
  '    float runesInner = runeBand(r, a, 0.44, 0.585, innerCount, -uRuneAngle * 1.35, uSeed + 17.0) * 0.72;',
  '    float star = 0.0;',
  '    for (int i = 0; i < 4; i++) {',
  '      float ang = uCastAngle * 0.35 + float(i) * (TAU / 8.0) + 0.3927;',
  '      vec2 dir = vec2(cos(ang), sin(ang));',
  '      float dd = abs(q.x * dir.y - q.y * dir.x);',
  '      star += exp(-(dd * dd) / 0.00020) * smoothstep(0.12, 0.20, r) * (1.0 - smoothstep(0.56, 0.60, r));',
  '    }',
  '    float af = (a + uCastAngle) / TAU * 24.0;',
  '    float rid = floor(af);',
  '    float rf = fract(af) - 0.5;',
  '    float rays = exp(-(rf * rf) / 0.0022) * smoothstep(0.60, 0.66, r) * (1.0 - smoothstep(0.86, 0.90, r)) * (0.45 + 0.55 * hash11(rid + 3.0));',
  '    float core = exp(-r * r / 0.0018) * 0.90 + (1.0 - smoothstep(0.0, 0.18, r)) * 0.16;',
  '    float pulse = 0.85 + 0.15 * sin(uTime * pulseHz * TAU);',
  '    float chargeGain = 0.72 + 0.60 * clamp(uCharge, 0.0, 1.0);',
  '    v = (rings + runesOuter + runesInner + star * 0.8 + rays) * pulse * chargeGain + core;',
  '    hot = clamp(runesOuter * 0.55 + runesInner * 0.5 + core * 0.9 + rings * 0.25, 0.0, 1.0);',
  '  } else if (uMode < 1.5) {',
  '    // ── telegraph: 보스 예고 장판 + 0→100% 충전 게이지 ──',
  '    float ch = clamp(uCharge, 0.0, 1.0);',
  '    float outer = ringLine(r, 0.985, 0.007) * 1.25 + ringLine(r, 0.930, 0.0042) * 0.55;',
  '    float runesOuter = runeBand(r, a, 0.72, 0.86, uRuneCount, uRuneAngle * 1.1, uSeed + 5.0) * 0.85;',
  '    float stripe = 0.5 + 0.5 * sin((q.x + q.y) * 26.0 - uTime * 2.2);',
  '    float hazard = smoothstep(0.55, 0.95, stripe) * (1.0 - smoothstep(0.62, 0.66, r)) * 0.20;',
  '    float fillR = mix(0.0, 0.66, ch);',
  '    float fill = (1.0 - smoothstep(fillR - 0.02, fillR + 0.015, r)) * smoothstep(0.15, 0.66, ch) * 0.30;',
  '    // 충전 게이지 아크 — top(+Y)에서 시계 방향으로 ch 만큼 채워진다',
  '    float prog = fract((-a + PI * 0.5) / TAU + 1.0);',
  '    float arcR = ringLine(r, 0.895, 0.011) * 1.30;',
  '    float gauge = arcR * step(prog, ch);',
  '    float tick = smoothstep(0.55, 0.95, 0.5 + 0.5 * sin(a * 60.0 + 1.57));',
  '    float ticksLit = tick * step(prog, ch) * 0.55 + tick * (1.0 - step(prog, ch)) * 0.10;',
  '    float headA = PI * 0.5 - ch * TAU;',
  '    float da = abs(mod(a - headA + PI, TAU) - PI);',
  '    float head = exp(-(da * da) / 0.0035) * exp(-pow((r - 0.895) / 0.030, 2.0)) * 1.35 * step(0.01, ch);',
  '    float full = smoothstep(0.90, 1.0, ch) * (0.5 + 0.5 * sin(uTime * 12.0)) * 0.75;',
  '    float crossArm = (exp(-pow(q.x * 3.2, 2.0)) * (1.0 - smoothstep(0.0, 0.24, abs(q.y))) + exp(-pow(q.y * 3.2, 2.0)) * (1.0 - smoothstep(0.0, 0.24, abs(q.x))));',
  '    float sigil = crossArm * 0.34 * smoothstep(0.25, 0.70, ch);',
  '    float pulse = 0.86 + 0.14 * sin(uTime * pulseHz * TAU);',
  '    v = (outer * (1.0 + full) + runesOuter + hazard + fill + gauge + ticksLit + head + sigil) * pulse;',
  '    hot = clamp(gauge * 0.85 + head + ticksLit * 0.8 + full * 0.6 + sigil * 0.7, 0.0, 1.0);',
  '  } else if (uMode < 2.5) {',
  '    // ── heal: 아군 힐 오라 링 ──',
  '    float rings = ringLine(r, 0.960, 0.010) * 1.05 + ringLine(r, 0.905, 0.005) * 0.55 + ringLine(r, 0.52, 0.004) * 0.32;',
  '    float af = (a + uCastAngle * 0.9) / TAU * 4.0;',
  '    float f = fract(af) - 0.5;',
  '    float arcMask = 1.0 - smoothstep(0.26, 0.36, abs(f));',
  '    float arcs = arcMask * ringLine(r, 0.83, 0.022) * 0.75;',
  '    float af2 = (a - uCastAngle * 1.2) / TAU * 4.0;',
  '    float f2 = fract(af2) - 0.5;',
  '    float arcs2 = (1.0 - smoothstep(0.22, 0.32, abs(f2))) * ringLine(r, 0.74, 0.008) * 0.45;',
  '    float rise = 0.5 + 0.5 * sin(r * 26.0 - uTime * 3.0 * pulseHz);',
  '    float waveR = smoothstep(0.72, 1.0, rise) * smoothstep(0.28, 0.44, r) * (1.0 - smoothstep(0.86, 0.94, r)) * 0.22;',
  '    // 회전 십자 아이콘 4개 (r=0.55)',
  '    float qa = (floor((a + uCastAngle * 0.5) / (TAU / 4.0)) + 0.5) * (TAU / 4.0);',
  '    vec2 lq = vec2(q.x * cos(qa) + q.y * sin(qa), -q.x * sin(qa) + q.y * cos(qa));',
  '    vec2 cp = lq - vec2(0.55, 0.0);',
  '    float plusD = min(boxD(cp, vec2(0.075, 0.018)), boxD(cp, vec2(0.018, 0.075)));',
  '    float plus = (1.0 - smoothstep(0.008, 0.020, plusD)) * 1.0;',
  '    float core = exp(-r * r / 0.0022) * 0.55;',
  '    float pulse = 0.84 + 0.16 * sin(uTime * pulseHz * TAU);',
  '    v = (rings + arcs + arcs2 + waveR + plus * 0.95) * pulse + core;',
  '    hot = clamp(plus + rings * 0.35 + arcMask * ringLine(r, 0.83, 0.022) * 0.6 + core * 0.8, 0.0, 1.0);',
  '  } else {',
  '    // ── buff: 아군 버프 오라 링 ──',
  '    float rings = ringLine(r, 0.975, 0.005) * 1.0 + ringLine(r, 0.655, 0.0035) * 0.6 + ringLine(r, 0.40, 0.0030) * 0.45;',
  '    float runes = runeBand(r, a, 0.72, 0.90, uRuneCount, -uRuneAngle * 1.2, uSeed + 31.0);',
  '    // 8방향 상승 화살촉(chevron) — 바깥(+x)을 향하는 ^ 모양',
  '    float caf = a / (TAU / 8.0) + uCastAngle * 0.12;',
  '    float ca = (floor(caf) + 0.5) * (TAU / 8.0);',
  '    vec2 lq = vec2(q.x * cos(ca) + q.y * sin(ca), -q.x * sin(ca) + q.y * cos(ca));',
  '    vec2 cp = lq - vec2(0.50, 0.0);',
  '    float chD = min(segD(cp, vec2(0.020, 0.062), vec2(0.068, 0.0)), segD(cp, vec2(0.020, -0.062), vec2(0.068, 0.0)));',
  '    float chev = (1.0 - smoothstep(0.006, 0.016, chD)) * (0.55 + 0.45 * fract(caf));',
  '    float chev2 = (1.0 - smoothstep(0.005, 0.014, chD - 0.012)) * 0.0;',
  '    float star = exp(-abs(q.x * q.y) * 240.0) * (1.0 - smoothstep(0.30, 0.42, r)) * 0.55;',
  '    float core = exp(-r * r / 0.0016) * 0.85 + (1.0 - smoothstep(0.0, 0.17, r)) * 0.14;',
  '    float pulse = 0.80 + 0.20 * sin(uTime * pulseHz * TAU);',
  '    v = (rings + runes + chev + chev2 + star) * pulse + core;',
  '    hot = clamp(runes * 0.55 + chev * 0.95 + core * 0.9 + star * 0.4, 0.0, 1.0);',
  '  }',
  '',
  '  v *= 1.0 - smoothstep(0.985, 1.0, r);',
  '  float i = clamp(v * uIntensity, 0.0, 1.0);',
  '  if (i <= 0.003) discard;',
  '  vec3 col = mix(uColor, uHot, clamp(hot, 0.0, 1.0));',
  '  gl_FragColor = vec4(col * (1.15 + 0.55 * i), i);',
  '}',
].join('\n');

export const MAGIC_SHADER_SOURCES = Object.freeze({
  vertex: MAGIC_VERTEX_SHADER,
  fragment: MAGIC_FRAGMENT_SHADER,
});

export function createMagicCircleDecal(THREE, opts) {
  const label = 'darkchoco_waterfoam_decals_ik_v49.createMagicCircleDecal';
  assertThree(THREE, ['Group', 'Mesh', 'ShaderMaterial', 'CircleGeometry', 'Color'], ['AdditiveBlending', 'FrontSide'], label);
  const o = normalizeMagicOptions(opts);
  const M = MAGIC_MODES[o.mode];
  const reg = makeRegistry();

  const group = new THREE.Group();
  group.name = 'v49_magic_circle_' + o.mode;
  if (group.position && typeof group.position.set === 'function') group.position.set(o.x, o.y, o.z);

  const uniforms = {
    uTime: { value: 0 },
    uMode: { value: M.index },
    uCharge: { value: o.charge },
    uIntensity: { value: o.intensity },
    uSeed: { value: (o.seed % 997) + 0.37 },
    uRuneCount: { value: o.runeCount },
    uPulseHz: { value: o.pulseHz },
    uCastAngle: { value: 0 },
    uRuneAngle: { value: 0 },
    uColor: { value: new THREE.Color(o.color) },
    uHot: { value: new THREE.Color(o.hotColor) },
  };
  const geometry = reg.geo(new THREE.CircleGeometry(1, 128));
  const material = reg.mat(new THREE.ShaderMaterial({
    uniforms,
    vertexShader: MAGIC_VERTEX_SHADER,
    fragmentShader: MAGIC_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    toneMapped: false,
    fog: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  material.name = 'v49_magic_circle_material_' + o.mode;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'v49_magic_circle_mesh_' + o.mode;
  mesh.rotation.x = -Math.PI / 2;
  if (mesh.scale && typeof mesh.scale.set === 'function') mesh.scale.set(o.radius, o.radius, o.radius);
  mesh.renderOrder = 6;
  mesh.frustumCulled = false;
  group.add(mesh);

  const disposer = makeDisposer(group, reg);
  const state = { time: 0, charge: o.charge, intensity: o.intensity, spin: o.spin, visible: true };

  function refreshAngles() {
    const cast = state.time * 0.45 * state.spin;
    const rune = -state.time * 0.62 * state.spin;
    uniforms.uCastAngle.value = cast;
    uniforms.uRuneAngle.value = rune;
    state.castAngle = cast;
    state.runeAngle = rune;
  }
  const snapshot = () => Object.freeze({
    time: state.time, mode: o.mode, index: M.index, charge: state.charge, intensity: state.intensity,
    castAngle: state.castAngle || 0, runeAngle: state.runeAngle || 0, visible: state.visible,
    x: group.position.x, y: group.position.y, z: group.position.z, drawCalls: 1,
  });

  const stats = Object.freeze({
    geometries: 1, materials: 1, meshes: 1, drawCalls: 1,
    radius: o.radius, runeCount: o.runeCount, mode: o.mode, seed: o.seed,
  });
  const config = Object.freeze(Object.assign({}, o));

  const handle = {
    kind: 'magic_circle', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    mode: o.mode, ko: M.ko,
    group, mesh, geometry, material, uniforms, stats, config,
    getTime() { return state.time; },
    getCharge() { return state.charge; },
    getState: snapshot,
    update(t) {
      if (disposer.isDisposed() || !isFiniteNum(t) || t < 0) return snapshot();
      state.time = t;
      uniforms.uTime.value = t;
      refreshAngles();
      return snapshot();
    },
    setCharge(v) {
      if (disposer.isDisposed() || !isFiniteNum(v)) return state.charge;
      state.charge = clamp(v, 0, 1);
      uniforms.uCharge.value = state.charge;
      return state.charge;
    },
    setIntensity(v) {
      if (disposer.isDisposed() || !isFiniteNum(v)) return state.intensity;
      state.intensity = clamp(v, MAGIC_RANGES.intensity[0], MAGIC_RANGES.intensity[1]);
      uniforms.uIntensity.value = state.intensity;
      return state.intensity;
    },
    setVisible(v) {
      if (disposer.isDisposed()) return state.visible;
      state.visible = !!v;
      group.visible = state.visible;
      return state.visible;
    },
    setPosition(x, z, y) {
      if (disposer.isDisposed()) return false;
      if (!isFiniteNum(x) || !isFiniteNum(z)) return false;
      if (x < MAGIC_RANGES.x[0] || x > MAGIC_RANGES.x[1] || z < MAGIC_RANGES.z[0] || z > MAGIC_RANGES.z[1]) return false;
      const yy = isFiniteNum(y) && y >= MAGIC_RANGES.y[0] && y <= MAGIC_RANGES.y[1] ? y : group.position.y;
      group.position.set(x, yy, z);
      return true;
    },
    dispose: disposer.dispose,
    isDisposed: disposer.isDisposed,
  };
  refreshAngles();
  return handle;
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ③ FootIKV49 — 해석적 2본 IK + 좌/우 발 접지 어댑터
   ════════════════════════════════════════════════════════════════════════ */
export const FOOT_IK_DEFAULTS = Object.freeze({
  ankleHeight: 0.13,       // 발목 본 원점(발바닥 기준) 높이 — 월드 단위
  pelvisFollow: 0.5,       // 좌우 지면 높이 평균 변화에 골반을 따라 움직이는 비율
  pelvisDownMax: 0.45,     // 골반 최대 하강
  pelvisUpMax: 0.20,       // 골반 최대 상승
  maxReachRatio: 0.995,    // (l1+l2) 대비 최대 신장 비율 — 넘으면 골반을 내려 도달시킨다
  footAlign: 0.85,         // 발 지면 법선 정렬 강도 0..1
  maxFootAngleDeg: 32,     // 발 피치/롤 보정 최대 각(도)
  maxStepHeight: 0.6,      // 현재 발 높이 대비 이 이상 다른 지면은 무시(벽/허공)
  rayFromY: 3.0,           // 레이캐스트 시작 높이(발 위)
  rayLength: 6.0,          // 레이캐스트 사거리
  weight: 1.0,             // IK 전체 가중 0..1
});
export const FOOT_IK_RANGES = Object.freeze({
  ankleHeight: Object.freeze([0.02, 0.5]),
  pelvisFollow: Object.freeze([0, 1]),
  pelvisDownMax: Object.freeze([0, 1]),
  pelvisUpMax: Object.freeze([0, 0.6]),
  maxReachRatio: Object.freeze([0.5, 0.999]),
  footAlign: Object.freeze([0, 1]),
  maxFootAngleDeg: Object.freeze([0, 60]),
  maxStepHeight: Object.freeze([0.05, 2]),
  rayFromY: Object.freeze([0.2, 50]),
  rayLength: Object.freeze([0.1, 100]),
  weight: Object.freeze([0, 1]),
});
export const FOOT_IK_BONE_KEYS = Object.freeze(['pelvis', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR']);
const FOOT_IK_OPTION_KEYS = Object.freeze([
  'bones', 'heightFn', 'groundMeshes', 'rayFromY', 'rayLength', 'ankleHeight', 'pelvisFollow',
  'pelvisDownMax', 'pelvisUpMax', 'maxReachRatio', 'footAlign', 'maxFootAngleDeg', 'maxStepHeight', 'weight',
]);

/**
 * 2본 해석적 IK — hip → knee → end. 코사인 법칙으로 무릎 위치를 푼다.
 * 도달 불가(너무 멀거나 가까움)면 reach 를 클램프하고 clamped=true 로 보고한다.
 * @returns {{knee:number[], end:number[], clamped:boolean, reach:number, reachRatio:number, bendDeg:number, l1:number, l2:number}|null}
 */
export function solveTwoBoneIK(hipIn, targetIn, l1, l2, poleHintIn) {
  const hip = readVec3(hipIn);
  const target = readVec3(targetIn);
  if (!hip || !target || !isFiniteNum(l1) || !isFiniteNum(l2) || l1 <= 0 || l2 <= 0) return null;
  const pole = poleHintIn === undefined ? [0, 0, 1] : readVec3(poleHintIn);
  if (!pole) return null;
  const dx = target[0] - hip[0];
  const dy = target[1] - hip[1];
  const dz = target[2] - hip[2];
  const rawDist = Math.hypot(dx, dy, dz);
  const maxReach = l1 + l2;
  const minReach = Math.abs(l1 - l2) + 1e-5;
  let dist = rawDist;
  let clamped = false;
  if (dist > maxReach) { dist = maxReach; clamped = true; } else if (dist < minReach) { dist = minReach; clamped = true; }
  let ax, ay, az;
  if (rawDist > 1e-9) { ax = dx / rawDist; ay = dy / rawDist; az = dz / rawDist; } else { ax = 0; ay = -1; az = 0; }
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h2 = l1 * l1 - a * a;
  const h = h2 > 0 ? Math.sqrt(h2) : 0;
  // pole 힌트에서 축 성분을 제거한 수직 방향(무릎 굽힘 방향)
  const pd = pole[0] * ax + pole[1] * ay + pole[2] * az;
  let px = pole[0] - ax * pd;
  let py = pole[1] - ay * pd;
  let pz = pole[2] - az * pd;
  let pl = Math.hypot(px, py, pz);
  if (pl < 1e-6) {
    // 축과 평행 → 결정론적 수직 벡터
    const rf = Math.abs(ax) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    px = ay * rf[2] - az * rf[1];
    py = az * rf[0] - ax * rf[2];
    pz = ax * rf[1] - ay * rf[0];
    pl = Math.hypot(px, py, pz) || 1;
  }
  px /= pl; py /= pl; pz /= pl;
  const knee = [hip[0] + ax * a + px * h, hip[1] + ay * a + py * h, hip[2] + az * a + pz * h];
  const end = [hip[0] + ax * dist, hip[1] + ay * dist, hip[2] + az * dist];
  // 굽힘 각: (hip-knee) 와 (end-knee) 사이 각의 보각(0=일자, 클수록 굽음)
  const ux = hip[0] - knee[0], uy = hip[1] - knee[1], uz = hip[2] - knee[2];
  const vx = end[0] - knee[0], vy = end[1] - knee[1], vz = end[2] - knee[2];
  const cosA = clamp((ux * vx + uy * vy + uz * vz) / (l1 * l2), -1, 1);
  const bendDeg = (Math.PI - Math.acos(cosA)) / DEG;
  return {
    knee, end, clamped,
    reach: rawDist, reachRatio: rawDist / maxReach,
    bendDeg, l1, l2,
  };
}

/** 높이 함수 주변 4샘플 유한차분 지면 법선 */
export function groundNormalFromHeight(heightFn, x, z, eps = 0.09) {
  if (typeof heightFn !== 'function' || !isFiniteNum(x) || !isFiniteNum(z)) return null;
  const e = isFiniteNum(eps) && eps > 1e-4 ? eps : 0.09;
  let hL, hR, hM, hP;
  try {
    hL = heightFn(x - e, z); hR = heightFn(x + e, z);
    hM = heightFn(x, z - e); hP = heightFn(x, z + e);
  } catch (err) { return null; }
  if (![hL, hR, hM, hP].every(isFiniteNum)) return null;
  const nx = (hL - hR) / (2 * e);
  const nz = (hM - hP) / (2 * e);
  return normalize3([nx, 1, nz]);
}

/**
 * 레이캐스트 지면 표고 — raycastor(THREE.Raycaster)로 (x, fromY, z) 에서 수직 하향 첫 타격의 y.
 * @returns {number|null}
 */
export function sampleGroundRaycast(THREE, raycaster, meshes, x, z, fromY, far) {
  if (!THREE || !raycaster || !Array.isArray(meshes) || !meshes.length) return null;
  if (!isFiniteNum(x) || !isFiniteNum(z) || !isFiniteNum(fromY)) return null;
  const origin = new THREE.Vector3(x, fromY, z);
  const down = new THREE.Vector3(0, -1, 0);
  if (typeof raycaster.set === 'function') raycaster.set(origin, down);
  raycaster.near = 0;
  raycaster.far = isFiniteNum(far) && far > 0 ? far : FOOT_IK_DEFAULTS.rayLength;
  const hits = raycaster.intersectObjects(meshes, true);
  if (!hits || !hits.length) return null;
  for (let i = 0; i < hits.length; i += 1) {
    const p = hits[i] && hits[i].point;
    if (p && isFiniteNum(p.y) && p.y <= fromY + 1e-4) return p.y;
  }
  return null;
}

export function normalizeFootIKOptions(opts, THREE) {
  const label = 'createFootIK';
  const o = assertOptionKeys(opts, FOOT_IK_OPTION_KEYS, label);
  if (!o.bones || typeof o.bones !== 'object' || Array.isArray(o.bones)) throw new TypeError(label + ': bones 객체가 필요합니다');
  for (const k of FOOT_IK_BONE_KEYS) {
    const b = o.bones[k];
    if (!b || typeof b !== 'object' || !b.position || !b.quaternion) throw new TypeError(label + ': bones.' + k + ' (Object3D/Bone) 가 필요합니다');
  }
  const hasFn = o.heightFn !== undefined;
  const hasMeshes = o.groundMeshes !== undefined;
  if (hasFn === hasMeshes) throw new TypeError(label + ': heightFn 또는 groundMeshes 중 정확히 하나가 필요합니다');
  if (hasFn && typeof o.heightFn !== 'function') throw new TypeError(label + ': heightFn 은 함수여야 합니다');
  if (hasMeshes && (!Array.isArray(o.groundMeshes) || o.groundMeshes.length === 0)) throw new TypeError(label + ': groundMeshes 는 비어 있지 않은 배열이어야 합니다');
  const num = (key) => {
    if (o[key] === undefined) return FOOT_IK_DEFAULTS[key];
    if (!isFiniteNum(o[key])) throw new TypeError(label + ': ' + key + ' 는 유한한 수여야 합니다');
    const r = FOOT_IK_RANGES[key];
    if (o[key] < r[0] || o[key] > r[1]) throw new RangeError(label + ': ' + key + ' 범위 ' + r[0] + '~' + r[1]);
    return o[key];
  };
  if (hasMeshes) {
    for (const k of ['Raycaster']) if (!THREE || typeof THREE[k] !== 'function') throw new TypeError(label + ': groundMeshes 사용 시 THREE.' + k + ' 가 필요합니다');
    const bad = o.groundMeshes.some((m) => !m || typeof m !== 'object');
    if (bad) throw new TypeError(label + ': groundMeshes 항목은 Object3D 여야 합니다');
  }
  return {
    bones: o.bones,
    heightFn: hasFn ? o.heightFn : null,
    groundMeshes: hasMeshes ? o.groundMeshes.slice() : null,
    rayFromY: num('rayFromY'), rayLength: num('rayLength'),
    ankleHeight: num('ankleHeight'), pelvisFollow: num('pelvisFollow'),
    pelvisDownMax: num('pelvisDownMax'), pelvisUpMax: num('pelvisUpMax'),
    maxReachRatio: num('maxReachRatio'), footAlign: num('footAlign'),
    maxFootAngleDeg: num('maxFootAngleDeg'), maxStepHeight: num('maxStepHeight'),
    weight: num('weight'),
  };
}

export function createFootIK(THREE, opts) {
  const label = 'darkchoco_waterfoam_decals_ik_v49.createFootIK';
  if (!THREE || typeof THREE !== 'object') throw new TypeError(label + ': THREE (Three.js r147) 를 주입해야 합니다');
  for (const k of ['Vector3', 'Quaternion']) if (typeof THREE[k] !== 'function') throw new TypeError(label + ': THREE.' + k + ' 생성자가 필요합니다');
  const o = normalizeFootIKOptions(opts, THREE);
  const B = o.bones;
  const sides = ['L', 'R'];
  const raycaster = o.groundMeshes ? new THREE.Raycaster() : null;
  const rayOrigin = new THREE.Vector3();
  const RAY_DOWN = new THREE.Vector3(0, -1, 0);
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpC = new THREE.Vector3();

  let disposed = false;
  let applied = false;
  let saved = null;
  let appliedPose = null;
  let time = 0;
  let weight = o.weight;
  let lastReport = Object.freeze({ applied: false, time: 0, weight, pelvisShiftY: 0, legs: Object.freeze({}) });
  const legs = { L: { l1: 0, l2: 0 }, R: { l1: 0, l2: 0 } };

  /* ── 골격 길이 실측 ── */
  function calibrate() {
    if (disposed) return false;
    B.pelvis.updateMatrixWorld(true);
    const okAll = sides.every((s) => {
      const th = B['thigh' + s];
      const sh = B['shin' + s];
      const ft = B['foot' + s];
      const a = th.getWorldPosition(new THREE.Vector3());
      const b = sh.getWorldPosition(new THREE.Vector3());
      const c = ft.getWorldPosition(new THREE.Vector3());
      const l1 = a.distanceTo(b);
      const l2 = b.distanceTo(c);
      legs[s].l1 = l1;
      legs[s].l2 = l2;
      return l1 > 1e-5 && l2 > 1e-5;
    });
    return okAll;
  }
  if (!calibrate()) throw new RangeError(label + ': 다리 뼈 길이를 잴 수 없습니다(뼈대 배치 확인)');

  function sampleGroundRaw(x, z, anchorY) {
    if (o.heightFn) {
      try {
        const y = o.heightFn(x, z);
        return isFiniteNum(y) ? y : null;
      } catch (e) { return null; }
    }
    const fromY = anchorY + o.rayFromY;
    try {
      raycaster.set(rayOrigin.set(x, fromY, z), RAY_DOWN);
      raycaster.near = 0;
      raycaster.far = o.rayLength;
      const hits = raycaster.intersectObjects(o.groundMeshes, true);
      if (!hits || !hits.length) return null;
      for (let i = 0; i < hits.length; i += 1) {
        const p = hits[i] && hits[i].point;
        if (p && isFiniteNum(p.y) && p.y <= fromY + 1e-4) return p.y;
      }
      return null;
    } catch (e) { return null; }
  }
  function groundNormalAt(x, z, anchorY, eps) {
    const e = eps || 0.09;
    const hL = sampleGroundRaw(x - e, z, anchorY);
    const hR = sampleGroundRaw(x + e, z, anchorY);
    const hM = sampleGroundRaw(x, z - e, anchorY);
    const hP = sampleGroundRaw(x, z + e, anchorY);
    if (![hL, hR, hM, hP].every(isFiniteNum)) return [0, 1, 0];
    return normalize3([(hL - hR) / (2 * e), 1, (hM - hP) / (2 * e)]);
  }

  const POSE_BONES = ['thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
  function snapshotPose() {
    const s = { pelvisPos: B.pelvis.position.clone(), quats: {} };
    for (const k of POSE_BONES) s.quats[k] = B[k].quaternion.clone();
    return s;
  }
  function poseEqual(a, b) {
    if (Math.abs(a.pelvisPos.x - b.pelvisPos.x) > 1e-9 || Math.abs(a.pelvisPos.y - b.pelvisPos.y) > 1e-9 || Math.abs(a.pelvisPos.z - b.pelvisPos.z) > 1e-9) return false;
    for (const k of POSE_BONES) {
      const qa = a.quats[k]; const qb = b.quats[k];
      if (Math.abs(qa.x - qb.x) > 1e-9 || Math.abs(qa.y - qb.y) > 1e-9 || Math.abs(qa.z - qb.z) > 1e-9 || Math.abs(qa.w - qb.w) > 1e-9) return false;
    }
    return true;
  }
  function restorePose() {
    if (!saved) return;
    B.pelvis.position.copy(saved.pelvisPos);
    for (const k of Object.keys(saved.quats)) B[k].quaternion.copy(saved.quats[k]);
    B.pelvis.updateMatrixWorld(true);
  }
  // 직전 update 가 적용한 자세와 지금 자세를 뼈 단위로 대조:
  // 호스트 애니메이터가 다시 쓴 뼈는 그 값을 새 기준으로 유지하고, 그대로 남은 뼈만 이전 IK 를 되돌려 누적을 막는다.
  function undoPreviousApply() {
    if (!applied || !saved || !appliedPose) return;
    const cur = snapshotPose();
    if (Math.abs(cur.pelvisPos.x - appliedPose.pelvisPos.x) <= 1e-9 && Math.abs(cur.pelvisPos.y - appliedPose.pelvisPos.y) <= 1e-9
      && Math.abs(cur.pelvisPos.z - appliedPose.pelvisPos.z) <= 1e-9) {
      B.pelvis.position.copy(saved.pelvisPos);
    }
    for (const k of POSE_BONES) {
      const qc = cur.quats[k]; const qa = appliedPose.quats[k];
      if (Math.abs(qc.x - qa.x) <= 1e-9 && Math.abs(qc.y - qa.y) <= 1e-9 && Math.abs(qc.z - qa.z) <= 1e-9 && Math.abs(qc.w - qa.w) <= 1e-9) {
        B[k].quaternion.copy(saved.quats[k]);
      }
    }
    B.pelvis.updateMatrixWorld(true);
  }

  // bone → child 방향을 wantPoint 방향으로 회전 (월드 공간, weight 로 보간)
  function rotateBoneToward(bone, child, wantArr, w) {
    bone.getWorldPosition(tmpA);
    child.getWorldPosition(tmpB);
    const cur = tmpC.subVectors(tmpB, tmpA);
    if (cur.lengthSq() < 1e-12) return false;
    cur.normalize();
    const want = new THREE.Vector3(wantArr[0] - tmpA.x, wantArr[1] - tmpA.y, wantArr[2] - tmpA.z);
    if (want.lengthSq() < 1e-12) return false;
    want.normalize();
    const qDelta = new THREE.Quaternion().setFromUnitVectors(cur, want);
    const wq = bone.getWorldQuaternion(new THREE.Quaternion());
    const nwq = qDelta.multiply(wq);
    const pq = bone.parent ? bone.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();
    const localQ = pq.invert().multiply(nwq);
    if (w >= 0.999) bone.quaternion.copy(localQ);
    else {
      const base = bone.quaternion.clone();
      bone.quaternion.copy(base).slerp(localQ, w);
    }
    bone.updateWorldMatrix(false, true);
    return true;
  }

  function alignFoot(foot, normal, w) {
    const n = new THREE.Vector3(normal[0], normal[1], normal[2]).normalize();
    // 지면 법선 기울기가 maxFootAngleDeg 를 넘으면 수직 기준 최대 각으로 클램프
    const maxRad = o.maxFootAngleDeg * DEG;
    const tilt = Math.acos(clamp(n.y, -1, 1));
    let targetN = n;
    if (tilt > maxRad && tilt > 1e-6) {
      const qLim = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
      qLim.slerp(new THREE.Quaternion(), 1 - maxRad / tilt);
      targetN = new THREE.Vector3(0, 1, 0).applyQuaternion(qLim);
    }
    const wq = foot.getWorldQuaternion(new THREE.Quaternion());
    const curUp = new THREE.Vector3(0, 1, 0).applyQuaternion(wq);
    const qAlign = new THREE.Quaternion().setFromUnitVectors(curUp, targetN);
    const t = o.footAlign * w;
    if (t <= 1e-5) return;
    const qApply = new THREE.Quaternion().identity().slerp(qAlign, t);
    const nwq = qApply.multiply(wq);
    const pq = foot.parent ? foot.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();
    const localQ = pq.invert().multiply(nwq);
    const base = foot.quaternion.clone();
    foot.quaternion.copy(base).slerp(localQ, w);
    foot.updateWorldMatrix(false, true);
  }

  function update(dt) {
    if (disposed || !isFiniteNum(dt) || dt < 0) return lastReport;
    if (dt > 0) time += dt;
    undoPreviousApply();
    saved = snapshotPose();
    applied = true;
    appliedPose = null;
    B.pelvis.updateMatrixWorld(true);

    const legState = { L: null, R: null };
    const footW = {};
    const hipW = {};
    for (const s of sides) {
      const ft = B['foot' + s];
      const th = B['thigh' + s];
      const fp = ft.getWorldPosition(new THREE.Vector3());
      const hp = th.getWorldPosition(new THREE.Vector3());
      footW[s] = fp; hipW[s] = hp;
      const g = sampleGroundRaw(fp.x, fp.z, fp.y);
      if (g === null || !isFiniteNum(g)) {
        legState[s] = { valid: false, reason: 'no-ground', groundY: null, target: null, normal: [0, 1, 0], footW: fp };
        continue;
      }
      const expected = fp.y - o.ankleHeight;
      if (Math.abs(g - expected) > o.maxStepHeight) {
        legState[s] = { valid: false, reason: 'step-too-high', groundY: g, target: null, normal: [0, 1, 0], footW: fp };
        continue;
      }
      const target = new THREE.Vector3(fp.x, g + o.ankleHeight, fp.z);
      const normal = groundNormalAt(fp.x, fp.z, fp.y);
      legState[s] = { valid: true, reason: 'ok', groundY: g, target, normal, footW: fp };
    }

    // 골반 높이: 좌우 지면 높이 평균 추종 − 최대 도달 결손
    let validCount = 0;
    let sumDelta = 0;
    for (const s of sides) {
      const ls = legState[s];
      if (!ls.valid) continue;
      sumDelta += (ls.groundY + o.ankleHeight) - ls.footW.y;
      validCount += 1;
    }
    const avgDelta = validCount > 0 ? sumDelta / validCount : 0;
    let shift = avgDelta * o.pelvisFollow;
    let deficitMax = 0;
    for (const s of sides) {
      const ls = legState[s];
      if (!ls.valid) continue;
      const hip = hipW[s];
      const hy = hip.y + shift;
      const dist = Math.hypot(ls.target.x - hip.x, ls.target.y - hy, ls.target.z - hip.z);
      const lmax = (legs[s].l1 + legs[s].l2) * o.maxReachRatio;
      const def = Math.max(0, dist - lmax);
      if (def > deficitMax) deficitMax = def;
    }
    shift -= deficitMax;
    shift = clamp(shift, -o.pelvisUpMax, o.pelvisDownMax);
    const pelvisShiftY = shift * weight;
    if (Math.abs(pelvisShiftY) > 1e-9) {
      const sc = B.pelvis.parent && typeof B.pelvis.parent.getWorldScale === 'function'
        ? B.pelvis.parent.getWorldScale(new THREE.Vector3())
        : new THREE.Vector3(1, 1, 1);
      const sy = Math.abs(sc.y) > 1e-6 ? Math.abs(sc.y) : 1;
      B.pelvis.position.y += pelvisShiftY / sy;
      B.pelvis.updateWorldMatrix(false, true);
    }

    // 다리별 2본 IK + 발 지면 정렬
    for (const s of sides) {
      const ls = legState[s];
      if (!ls.valid) continue;
      const th = B['thigh' + s];
      const sh = B['shin' + s];
      const ft = B['foot' + s];
      const hip = th.getWorldPosition(new THREE.Vector3());
      // 무릎 굽힘 방향 = 발 정면(+Z) 수평 투영
      const fq = ft.getWorldQuaternion(new THREE.Quaternion());
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(fq);
      fwd.y = 0;
      if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, 1);
      fwd.normalize();
      const sol = solveTwoBoneIK(hip.toArray(), ls.target.toArray(), legs[s].l1, legs[s].l2, fwd.toArray());
      if (!sol) { ls.solution = null; continue; }
      // 허벅지: 정강이(무릎) 방향을 해석해의 무릎 점으로 → 정강이: 발목 방향을 목표 발목점으로
      rotateBoneToward(th, sh, sol.knee, weight);
      rotateBoneToward(sh, ft, ls.target.toArray(), weight);
      alignFoot(ft, ls.normal, weight);
      ls.solution = sol;
    }

    B.pelvis.updateMatrixWorld(true);

    const outLegs = {};
    for (const s of sides) {
      const ls = legState[s];
      const ft = B['foot' + s];
      const fp = ft.getWorldPosition(new THREE.Vector3());
      let normalNow = [0, 1, 0];
      if (ls.valid) {
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(ft.getWorldQuaternion(new THREE.Quaternion()));
        normalNow = up.toArray();
      }
      outLegs[s] = Object.freeze({
        valid: ls.valid,
        reason: ls.reason,
        groundY: ls.groundY,
        targetY: ls.valid ? ls.target.y : null,
        footY: fp.y,
        error: ls.valid ? Math.hypot(fp.x - ls.target.x, fp.y - ls.target.y, fp.z - ls.target.z) : null,
        reachRatio: ls.solution ? ls.solution.reachRatio : null,
        reachClamped: ls.solution ? ls.solution.clamped : false,
        bendDeg: ls.solution ? ls.solution.bendDeg : null,
        l1: legs[s].l1, l2: legs[s].l2,
        groundNormal: ls.normal ? ls.normal.slice() : [0, 1, 0],
        footUp: normalNow,
        alignDot: ls.valid ? clamp(normalNow[0] * ls.normal[0] + normalNow[1] * ls.normal[1] + normalNow[2] * ls.normal[2], -1, 1) : null,
      });
    }
    appliedPose = snapshotPose();
    lastReport = Object.freeze({
      applied: true, time, weight, pelvisShiftY,
      legs: Object.freeze(outLegs),
    });
    return lastReport;
  }

  function restore() {
    if (!applied) return false;
    restorePose();
    applied = false;
    appliedPose = null;
    return true;
  }

  let reportedDispose = Object.freeze({ disposed: true, geometries: 0, materials: 0, errors: 0 });
  function dispose() {
    if (disposed) return reportedDispose;
    restore();
    disposed = true;
    return reportedDispose;
  }

  const stats = Object.freeze({
    geometries: 0, materials: 0, meshes: 0, drawCalls: 0,
    bones: FOOT_IK_BONE_KEYS.length, legs: 2,
  });

  return {
    kind: 'foot_ik', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    bones: Object.freeze(Object.assign({}, B)),
    stats,
    config: Object.freeze({
      ankleHeight: o.ankleHeight, pelvisFollow: o.pelvisFollow, pelvisDownMax: o.pelvisDownMax,
      pelvisUpMax: o.pelvisUpMax, maxReachRatio: o.maxReachRatio, footAlign: o.footAlign,
      maxFootAngleDeg: o.maxFootAngleDeg, maxStepHeight: o.maxStepHeight, rayFromY: o.rayFromY, rayLength: o.rayLength,
    }),
    calibrate() { if (applied) restore(); return calibrate(); },
    getLegLengths() { return Object.freeze({ L: Object.freeze({ l1: legs.L.l1, l2: legs.L.l2 }), R: Object.freeze({ l1: legs.R.l1, l2: legs.R.l2 }) }); },
    update, restore,
    setWeight(v) {
      if (disposed || !isFiniteNum(v)) return weight;
      weight = clamp(v, 0, 1);
      return weight;
    },
    getWeight() { return weight; },
    getTime() { return time; },
    isApplied() { return applied; },
    getState() { return lastReport; },
    dispose,
    isDisposed() { return disposed; },
  };
}

export default {
  MODULE_ID, MODULE_VERSION,
  FOAM_PRESET_KEYS, FOAM_PRESETS, DEFAULT_FOAM_PRESET, FOAM_SIZE_RANGE, FOAM_SEGMENTS_RANGE, FOAM_SEED_RANGE,
  FOAM_MARGIN_RANGE, FOAM_INTENSITY_RANGE, FOAM_STRENGTH_RANGE, FOAM_SHADER_SOURCES, FOAM_VERTEX_SHADER, FOAM_FRAGMENT_SHADER,
  normalizeFoamOptions, createShorelineFoam,
  MAGIC_MODE_IDS, MAGIC_MODES, MAGIC_RANGES, MAGIC_SHADER_SOURCES, MAGIC_VERTEX_SHADER, MAGIC_FRAGMENT_SHADER,
  normalizeMagicOptions, createMagicCircleDecal,
  FOOT_IK_DEFAULTS, FOOT_IK_RANGES, FOOT_IK_BONE_KEYS,
  solveTwoBoneIK, groundNormalFromHeight, sampleGroundRaycast, normalizeFootIKOptions, createFootIK,
};
