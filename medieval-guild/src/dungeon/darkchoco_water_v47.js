// darkchoco_water_v47.js — 《다크 솔트》 다크초코 3D 엔진 v4.7 「실사 GLSL 물 셰이더」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 지시: "물표현이 중요" · "물표현 이미지 보자"
//
// 외부 텍스처 파일 0 · 외부 라이브러리 0 — THREE 를 인자로 주입받는(import 없음) 경량 물 셰이더 모듈.
// Three.js r147 (tools/darkchoco-v4/vendor/three.min.js) WebGL2 에서 컴파일 에러 0 으로 동작.
//
//   createRealisticWater(THREE, { preset:'puddle'|'stream'|'harbor', width, length, segmentsX, segmentsZ,
//                                 seed, position, rotationY, lights, sunDir, sunColor, opacity })
//     → 반환 handle: { group, mesh, geometry, material, uniforms, stats, preset, update(t), setLights(list), dispose(), isDisposed() }
//
//   · 2방향 스크롤 노멀 잔물결 — 서로 다른 방향·속도·주파수·스트레치로 흐르는 미세 파동 2겹(해석적 값노이즈 기울기,
//     옥타브 2겹) + 항구 전용 스웰(사인 파열)을 합성 → 자연스러운 일렁임. 외부 노멀맵 파일 없음(GLSL 프로시저럴).
//   · 프레넬(Fresnel) 반사 + 스페큘러 태양/횃불 반짝임 — 시선 각도에 따라 수직에선 투명/깊은 물색(Beer-Lambert 흡수),
//     비스듬한 쿼터뷰 각도에선 하늘·지평선·주변 어둠 반사가 선명하게 차오름. 태양 반사광 + 반짝임(sparkle) +
//     최대 4개 횃불/랜턴 포인트 반사(거울 반사 벡터 기반 하이라이트·글로우). 프로시저럴 하늘 반사(외부 환경맵 0).
//   · 깊이감(Depth Color Absorption) & 물가 거품/젖은 테두리 — 정점 속성 aDepth(0=물가, 1=깊은 중심)로
//     얕은 곳은 맑고 반투명(낮은 알파 → 바닥이 비침), 깊은 곳은 짙은 청록/남색으로 가라앉음(높은 알파).
//     물가에는 흔들리며 밀려오는 레이스 포말(Shoreline Foam) 띠 + 그 바깥 물막 같은 짙고 번들거리는 젖은 테두리(Wet Rim).
//   · 프리셋 3종 — 'puddle'(마을/돌바닥 고인 물: 잔잔한 거울빛·엷은 포말), 'stream'(필드 흐르는 개울: 흐름 방향으로
//     길게 늘어진 잔물결·둑을 따라 굽이치는 수로·포말), 'harbor'(2막 항구/깊은 바다: 큰 너울·스웰·부두 물가 포말·태양 반짝임 길).
//   · 좌표 규약: y=0 수면 평면, +Z가 프리셋의 흐름 방향(개울 하류), harbor 는 v=0(z=-length/2) 쪽이 해안/부두.
//   · 자원 해제: geometry·material 을 레지스트리로 각 1회만 해제(멱등 dispose). 재질·지오메트리·그룹 정리를
//     단위별 try/catch 로 예외 격리해 하나가 던져도 나머지는 계속 정리하고, 마지막에 항상 동일한 동결 보고서를
//     보존/반환. group 비움 + 부모 씬(parent)이 있으면 분리(빈 그룹 잔류 방지는 핸들 쪽이 책임짐).
//   · 결정론: Math.random 없음 — 시드 해시 + 시간의 순수 함수. update(t) 는 NaN/음수/Infinity 무시.
//   · r147 셰이더 출력: `#include <tonemapping_fragment>` + `#include <encodings_fragment>` 로
//     렌더러의 ACESFilmicToneMapping·sRGBEncoding 에 맞춰 출력(다른 MeshStandardMaterial 과 같은 톤).
//
// 검증: qa/test_darkchoco_water_v47.js (Node 단위) · qa/water_v47_preview.html + qa/smoke_darkchoco_water_v47.py (Playwright WebGL2 실렌더 1컷)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_water_v47';
export const MODULE_VERSION = '47.0.0';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
/* r169(본편 벤더) 호환 — r154+ 에서 encodings_fragment 청크가 colorspace_fragment 로 바뀌었다.
   r147(구 테스트 벤더)에서는 원문 그대로 반환해 SHADER_SOURCES 동일성 검사를 유지한다. */
function compatFragmentShader(THREE, src) {
  try {
    if (THREE && THREE.ShaderChunk && THREE.ShaderChunk.colorspace_fragment && !THREE.ShaderChunk.encodings_fragment) {
      return String(src).replace(/#include <encodings_fragment>/g, '#include <colorspace_fragment>');
    }
  } catch (e) { /* noop */ }
  return src;
}
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const lumaOf = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/* ════════════════════════════════════════════════════════════════════════
   색 변환 (sRGB #hex → 선형 RGB — r147 선형 조명·톤매핑 전제)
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
function dirFromDeg(deg) {
  const r = deg * DEG;
  return [Math.sin(r), Math.cos(r)]; // 0° = +Z(프리셋 흐름 방향), 90° = +X
}
function normalize3(v) {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (!(len > 1e-9)) return [0, 1, 0];
  return [v[0] / len, v[1] / len, v[2] / len];
}

/* ════════════════════════════════════════════════════════════════════════
   공개 규격 — 프리셋 3종
   ════════════════════════════════════════════════════════════════════════ */
export const WATER_PRESET_KEYS = Object.freeze(['puddle', 'stream', 'harbor']);
export const DEFAULT_WATER_PRESET = 'stream';
export const SIZE_RANGE = Object.freeze([0.4, 200]);          // 가로·세로 (m)
export const SEGMENTS_RANGE = Object.freeze([8, 200]);        // 격자 분할 수
export const SEED_RANGE = Object.freeze([0, 4294967295]);
export const MAX_LIGHTS = 4;                                  // 횃불/랜턴 반사 상한
export const LIGHT_INTENSITY_RANGE = Object.freeze([0, 8]);
export const OPACITY_RANGE = Object.freeze([0, 1]);

export const WATER_PRESETS = Object.freeze({
  // ── 마을/돌바닥 고인 물 — 잔잔한 거울빛, 엷은 포말, 젖은 cobble 테두리
  puddle: Object.freeze({
    ko: '웅덩이', key: '#6a9a9c',
    defaultWidth: 4.6, defaultLength: 3.8, segX: 56, segZ: 48, defaultSeed: 4701,
    depthShape: 'radial', shoreFrac: 0.60, bankFrac: 0, shoreInset: 0,
    shallowColor: hexToLinear('#54857e'), deepColor: hexToLinear('#04141d'),
    absorption: 3.1, alphaShallow: 0.22, alphaDeep: 0.88, opacity: 1.0,
    fresnelBias: 0.05, fresnelStrength: 1.20, fresnelPower: 2.9,
    skyZenith: hexToLinear('#071631'), skyHorizon: hexToLinear('#35597c'), skyGround: hexToLinear('#060b0e'),
    envIntensity: 0.95,
    sunDir: [-0.3611, 0.3009, -0.8826], sunColor: hexToLinear('#ffd08e'), sunSpec: 1.20, sunShininess: 260, sunReflect: 0.22,
    waves: Object.freeze([
      Object.freeze({ dirDeg: 24, freq: 3.6, speed: 0.18, amp: 0.020, stretch: Object.freeze([0.9, 1.1]), octaveMix: 0.60 }),
      Object.freeze({ dirDeg: 118, freq: 6.0, speed: 0.10, amp: 0.011, stretch: Object.freeze([1.05, 0.9]), octaveMix: 0.45 }),
    ]),
    swell: Object.freeze({ dirDeg: 0, freq: 0.9, speed: 0.0, amp: 0.0 }),
    flowDir: Object.freeze([0, 1]), normalStrength: 1.0, sparkle: 0.40, sparkleScale: 30,
    foamColor: hexToLinear('#e8f1f2'), foamStrength: 0.35, foamStart: 0.78, foamEnd: 0.878, foamPulse: 0.018,
    foamScale: 4.2, foamSpeed: 0.12, wetStart: 0.88, wetColor: hexToLinear('#241c15'), wetStrength: 0.85,
    depthWobble: 0.03, vertexAmp: 0.0, vertexFreq: 1.6, vertexSpeed: 0.0,
    torchFalloff: 0.07, torchSpec: 2.2, torchReflect: 0.55, torchSpecExp: 48,
  }),
  // ── 필드 흐르는 개울 — 흐름 방향으로 늘어진 잔물결 + 비스듬한 교차 잔물결, 굽이치는 둑, 물가 포말
  stream: Object.freeze({
    ko: '개울', key: '#4e948d',
    defaultWidth: 6.2, defaultLength: 28.0, segX: 40, segZ: 120, defaultSeed: 4702,
    depthShape: 'lateral', shoreFrac: 0.46, bankFrac: 0.70, shoreInset: 0,
    shallowColor: hexToLinear('#5f9a8c'), deepColor: hexToLinear('#041a25'),
    absorption: 2.6, alphaShallow: 0.22, alphaDeep: 0.90, opacity: 1.0,
    fresnelBias: 0.045, fresnelStrength: 1.10, fresnelPower: 3.0,
    skyZenith: hexToLinear('#061430'), skyHorizon: hexToLinear('#35587a'), skyGround: hexToLinear('#060c0f'),
    envIntensity: 1.0,
    sunDir: [-0.3611, 0.3009, -0.8826], sunColor: hexToLinear('#ffc87c'), sunSpec: 2.00, sunShininess: 400, sunReflect: 0.28,
    waves: Object.freeze([
      Object.freeze({ dirDeg: 12, freq: 1.90, speed: 0.72, amp: 0.060, stretch: Object.freeze([0.50, 1.35]), octaveMix: 1.00 }),
      Object.freeze({ dirDeg: -52, freq: 4.20, speed: 1.05, amp: 0.028, stretch: Object.freeze([0.85, 1.15]), octaveMix: 0.90 }),
    ]),
    swell: Object.freeze({ dirDeg: 0, freq: 0.5, speed: 0.0, amp: 0.0 }),
    flowDir: Object.freeze([0, 1]), normalStrength: 1.12, sparkle: 0.50, sparkleScale: 32,
    foamColor: hexToLinear('#eaf2f4'), foamStrength: 0.95, foamStart: 0.74, foamEnd: 0.878, foamPulse: 0.028,
    foamScale: 5.0, foamSpeed: 0.55, wetStart: 0.88, wetColor: hexToLinear('#241d16'), wetStrength: 0.90,
    depthWobble: 0.035, vertexAmp: 0.010, vertexFreq: 2.3, vertexSpeed: 2.1,
    torchFalloff: 0.065, torchSpec: 1.7, torchReflect: 0.90, torchSpecExp: 64,
  }),
  // ── 2막 항구/깊은 바다 — 큰 너울 + 사인 스웰, 부두 물가 포말, 깊은 남색 바다, 태양 반짝임 길
  harbor: Object.freeze({
    ko: '항구', key: '#1f5f86',
    defaultWidth: 34.0, defaultLength: 24.0, segX: 76, segZ: 56, defaultSeed: 4703,
    depthShape: 'shore', shoreFrac: 0.40, bankFrac: 0, shoreInset: 0.045,
    shallowColor: hexToLinear('#3a7880'), deepColor: hexToLinear('#031622'),
    absorption: 1.9, alphaShallow: 0.34, alphaDeep: 0.94, opacity: 1.0,
    fresnelBias: 0.045, fresnelStrength: 1.02, fresnelPower: 3.3,
    skyZenith: hexToLinear('#051129'), skyHorizon: hexToLinear('#3a678e'), skyGround: hexToLinear('#060f17'),
    envIntensity: 1.0,
    sunDir: [-0.3611, 0.3009, -0.8826], sunColor: hexToLinear('#ffc27a'), sunSpec: 1.90, sunShininess: 340, sunReflect: 0.30,
    waves: Object.freeze([
      Object.freeze({ dirDeg: -6, freq: 0.52, speed: 1.05, amp: 0.100, stretch: Object.freeze([0.65, 1.45]), octaveMix: 1.00 }),
      Object.freeze({ dirDeg: 54, freq: 2.10, speed: 0.82, amp: 0.050, stretch: Object.freeze([0.80, 1.20]), octaveMix: 0.90 }),
    ]),
    swell: Object.freeze({ dirDeg: 4, freq: 0.36, speed: 1.25, amp: 0.10 }),
    flowDir: Object.freeze([0.12, 0.9928]), normalStrength: 1.10, sparkle: 0.65, sparkleScale: 10,
    foamColor: hexToLinear('#edf3f5'), foamStrength: 0.60, foamStart: 0.845, foamEnd: 0.885, foamPulse: 0.028,
    foamScale: 1.9, foamSpeed: 0.32, wetStart: 0.885, wetColor: hexToLinear('#161e26'), wetStrength: 0.85,
    depthWobble: 0.05, vertexAmp: 0.040, vertexFreq: 0.95, vertexSpeed: 1.35,
    torchFalloff: 0.04, torchSpec: 2.6, torchReflect: 1.30, torchSpecExp: 44,
  }),
});

/* ════════════════════════════════════════════════════════════════════════
   깊이장(Depth Field) — 해안선에서 0, 깊은 중심에서 1 (정점 속성 aDepth · JS 미러 공개)
   ════════════════════════════════════════════════════════════════════════ */
function presetOf(presetId, label) {
  if (typeof presetId !== 'string' || !Object.prototype.hasOwnProperty.call(WATER_PRESETS, presetId)) {
    throw new RangeError(label + ': 알 수 없는 preset ' + String(presetId));
  }
  return WATER_PRESETS[presetId];
}

// 해안선까지의 부호 있는 거리(정규화 단위). >0 물 안, <=0 물 밖(둑/바닥).
export function sampleWaterEdge(presetId, u, v, seed = 0) {
  const p = presetOf(presetId, 'sampleWaterEdge');
  const s = isFiniteNum(seed) ? (seed >>> 0) : 0;
  const sd = ((s % 1000) / 1000) * TAU;
  const nx = (u - 0.5) * 2;
  const nz = (v - 0.5) * 2;
  if (p.depthShape === 'radial') {
    // 웅덩이: 각도에 따라 가장자리 반경이 유기적으로 흔들리는 타원형 꼬리
    const ang = Math.atan2(nz, nx);
    const r = Math.hypot(nx, nz);
    const edgeR = 0.80 + 0.10 * Math.sin(ang * 3 + sd) + 0.055 * Math.sin(ang * 5 - sd * 1.7) + 0.03 * Math.sin(ang * 8 + sd * 0.6);
    return edgeR - r;
  }
  if (p.depthShape === 'lateral') {
    // 개울: 양쪽 둑 경계가 흐름(z)을 따라 굽이친다
    const bank = p.bankFrac + 0.085 * Math.sin(v * 9.5 + sd) + 0.045 * Math.sin(v * 21.0 - sd * 1.3) + 0.025 * Math.sin(v * 37.0 + sd * 2.1);
    return bank - Math.abs(nx);
  }
  // 항구: v≈0(부두/해안)에서 멀어질수록 깊은 바다
  const v0 = p.shoreInset + 0.012 * Math.sin(u * 17.0 + sd) + 0.006 * Math.sin(u * 41.0 - sd * 1.4);
  return v - v0;
}

// 깊이값 0..1 (해안 0 → 깊은 중심 1). 지오메트리 aDepth 와 동일식.
export function sampleWaterDepth(presetId, u, v, seed = 0) {
  const p = presetOf(presetId, 'sampleWaterDepth');
  const t = sampleWaterEdge(presetId, u, v, seed);
  if (t <= 0) return 0;
  let d = Math.min(1, t / p.shoreFrac);
  if (p.depthShape === 'lateral') {
    // 여울(riffle)과 웅덩이(pool)의 반복 — 개울 바닥 깊이 변화
    const sd = (((isFiniteNum(seed) ? seed >>> 0 : 0) % 1000) / 1000) * TAU;
    const pool = 0.78 + 0.22 * Math.sin(v * 7.3 + sd * 0.8) * Math.sin(v * 3.1 + 0.6);
    d *= pool;
  } else if (p.depthShape === 'shore') {
    d = Math.pow(d, 0.85); // 부두 앞은 완만히, 곧 깊어짐
  }
  return clamp(d, 0, 1);
}

/* ════════════════════════════════════════════════════════════════════════
   옵션 검증(fail-closed) — 정규화
   ════════════════════════════════════════════════════════════════════════ */
function assertThree(T) {
  if (!T || typeof T !== 'object') throw new TypeError('darkchoco_water_v47: THREE 를 주입해야 합니다');
  for (const k of ['Group', 'Mesh', 'ShaderMaterial', 'BufferGeometry', 'BufferAttribute']) {
    if (typeof T[k] !== 'function') throw new TypeError('darkchoco_water_v47: THREE.' + k + ' 누락');
  }
  for (const k of ['NormalBlending', 'DoubleSide']) {
    if (typeof T[k] !== 'number') throw new TypeError('darkchoco_water_v47: THREE.' + k + ' 누락');
  }
}

function assertOptionsObject(opts, allowed, label) {
  if (opts === undefined) return {};
  if (opts === null || typeof opts !== 'object' || Array.isArray(opts)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(opts)) {
    if (!allowed.includes(k)) throw new TypeError(label + ': 알 수 없는 옵션 ' + k);
  }
  return opts;
}

function readRange(v, range, name, label) {
  if (!isFiniteNum(v)) throw new RangeError(label + ': ' + name + ' 는 유한한 수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readIntRange(v, range, name, label) {
  if (!isFiniteNum(v) || !Number.isInteger(v)) throw new RangeError(label + ': ' + name + ' 는 정수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readHexColor(v, name, label) {
  if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) throw new TypeError(label + ': ' + name + ' 는 #RRGGBB 문자열이어야 합니다');
  const c = hexToLinear(v);
  return [c[0], c[1], c[2]];
}
function readVec3(v, name, label) {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(isFiniteNum)) throw new TypeError(label + ': ' + name + ' 는 유한한 수 3개 배열이어야 합니다');
  return [v[0], v[1], v[2]];
}

function normalizeLights(list, label) {
  if (!Array.isArray(list)) throw new TypeError(label + ': lights 는 배열이어야 합니다');
  if (list.length > MAX_LIGHTS) throw new RangeError(label + ': lights 는 최대 ' + MAX_LIGHTS + '개');
  const out = [];
  for (let i = 0; i < list.length; i += 1) {
    const L = list[i];
    if (!L || typeof L !== 'object' || Array.isArray(L)) throw new TypeError(label + ': lights[' + i + '] 는 객체여야 합니다');
    for (const k of Object.keys(L)) {
      if (!['pos', 'color', 'intensity'].includes(k)) throw new TypeError(label + ': lights[' + i + '] 알 수 없는 옵션 ' + k);
    }
    const pos = readVec3(L.pos, 'lights[' + i + '].pos', label);
    const color = readHexColor(L.color === undefined ? '#ffb066' : L.color, 'lights[' + i + '].color', label);
    const intensity = L.intensity === undefined ? 1 : readRange(L.intensity, LIGHT_INTENSITY_RANGE, 'lights[' + i + '].intensity', label);
    out.push({ pos, color, intensity });
  }
  return out;
}

export function normalizeWaterOptions(opts) {
  const label = 'createRealisticWater';
  const o = assertOptionsObject(opts, [
    'preset', 'width', 'length', 'segmentsX', 'segmentsZ', 'seed', 'position', 'rotationY',
    'lights', 'sunDir', 'sunColor', 'opacity',
  ], label);
  const preset = o.preset === undefined ? DEFAULT_WATER_PRESET : o.preset;
  if (typeof preset !== 'string' || !Object.prototype.hasOwnProperty.call(WATER_PRESETS, preset)) {
    throw new RangeError(label + ': 알 수 없는 preset ' + String(preset));
  }
  const P = WATER_PRESETS[preset];
  const width = o.width === undefined ? P.defaultWidth : readRange(o.width, SIZE_RANGE, 'width', label);
  const length = o.length === undefined ? P.defaultLength : readRange(o.length, SIZE_RANGE, 'length', label);
  const segmentsX = o.segmentsX === undefined ? P.segX : readIntRange(o.segmentsX, SEGMENTS_RANGE, 'segmentsX', label);
  const segmentsZ = o.segmentsZ === undefined ? P.segZ : readIntRange(o.segmentsZ, SEGMENTS_RANGE, 'segmentsZ', label);
  const seed = o.seed === undefined ? P.defaultSeed : readIntRange(o.seed, SEED_RANGE, 'seed', label) >>> 0;
  const position = o.position === undefined ? [0, 0, 0] : readVec3(o.position, 'position', label);
  const rotationY = o.rotationY === undefined ? 0 : o.rotationY;
  if (!isFiniteNum(rotationY)) throw new RangeError(label + ': rotationY 는 유한한 수여야 합니다');
  const opacity = o.opacity === undefined ? P.opacity : readRange(o.opacity, OPACITY_RANGE, 'opacity', label);
  const lights = o.lights === undefined ? [] : normalizeLights(o.lights, label);
  let sunDir = null;
  if (o.sunDir !== undefined) {
    const sd = readVec3(o.sunDir, 'sunDir', label);
    if (Math.hypot(sd[0], sd[1], sd[2]) < 1e-6) throw new RangeError(label + ': sunDir 는 0 벡터일 수 없습니다');
    sunDir = normalize3(sd);
  }
  let sunColor = null;
  if (o.sunColor !== undefined) sunColor = typeof o.sunColor === 'string' ? readHexColor(o.sunColor, 'sunColor', label) : readVec3(o.sunColor, 'sunColor', label);
  return { preset, width, length, segmentsX, segmentsZ, seed, position, rotationY, opacity, lights, sunDir, sunColor };
}

/* ════════════════════════════════════════════════════════════════════════
   자원 레지스트리 · disposer (각 1회 · 멱등)
   ════════════════════════════════════════════════════════════════════════ */
function makeRegistry() {
  const geos = new Set();
  const mats = new Set();
  return {
    geos, mats,
    geo(g) { if (g) geos.add(g); return g; },
    mat(m) { if (m) mats.add(m); return m; },
  };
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
      // 단위별 예외 격리 — 재질 dispose 리스너가 던져도 지오메트리·그룹 정리는 계속한다.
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
      // 빈 그룹이 부모 씬에 남지 않도록 핸들이 분리까지 책임진다.
      try {
        if (group && group.parent && typeof group.parent.remove === 'function') group.parent.remove(group);
      } catch (e) { errors += 1; }
      report = Object.freeze({ disposed: true, geometries, materials, errors });
      return report;
    },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   GLSL — 꼭짓점(수면 미세 출렁임) / 프래그먼트(잔물결 노멀 · 프레넬 · 흡수 · 포말 · 젖은 테두리)
   ════════════════════════════════════════════════════════════════════════ */
const WATER_VERTEX_SHADER = [
  'attribute float aDepth;',
  'varying vec3 vWorldPos;',
  'varying float vDepth;',
  'varying vec2 vUv2;',
  'uniform float uTime;',
  'uniform vec4 uVertex;', // (amp, freq, speed, 0)
  'uniform vec2 uFlowDir;',
  'void main() {',
  '  vec3 transformed = position;',
  '  float d = clamp(aDepth, 0.0, 1.0);',
  '  vec4 wp0 = modelMatrix * vec4(transformed, 1.0);',
  '  vec2 perp = vec2(-uFlowDir.y, uFlowDir.x);',
  '  float ph = dot(wp0.xz, uFlowDir) * uVertex.y - uTime * uVertex.z;',
  '  float bob = sin(ph) * 0.62 + sin(dot(wp0.xz, perp) * uVertex.y * 0.73 + ph * 1.37 + 1.3) * 0.38;',
  '  transformed.y += bob * uVertex.x * d * d;', // 해안(aDepth=0)은 고정, 깊은 곳만 출렁
  '  vec4 wp = modelMatrix * vec4(transformed, 1.0);',
  '  vWorldPos = wp.xyz;',
  '  vDepth = d;',
  '  vUv2 = uv;',
  '  gl_Position = projectionMatrix * viewMatrix * wp;',
  '}',
].join('\n');

const WATER_FRAGMENT_SHADER = [
  'varying vec3 vWorldPos;',
  'varying float vDepth;',
  'varying vec2 vUv2;',
  '',
  'uniform float uTime;',
  'uniform float uSeed;',
  // 몸체·흡수
  'uniform vec3 uShallowColor;',
  'uniform vec3 uDeepColor;',
  'uniform vec4 uBodyParams;',   // (absorption, alphaShallow, alphaDeep, opacity)
  // 프레넬
  'uniform vec3 uFresnel;',      // (bias, strength, power)
  // 하늘 반사
  'uniform vec3 uSkyZenith;',
  'uniform vec3 uSkyHorizon;',
  'uniform vec3 uSkyGround;',
  'uniform float uEnvIntensity;',
  // 태양 반사·스페큘러
  'uniform vec3 uSunDir;',
  'uniform vec3 uSunColor;',
  'uniform vec3 uSunParams;',    // (spec, shininess, reflect)
  // 2방향 스크롤 잔물결 A · B
  'uniform vec2 uWaveADir;',
  'uniform vec4 uWaveAParams;',  // (freq, speed, amp, octaveMix)
  'uniform vec2 uWaveAStretch;',
  'uniform vec2 uWaveBDir;',
  'uniform vec4 uWaveBParams;',
  'uniform vec2 uWaveBStretch;',
  // 스웰(항구)
  'uniform vec4 uSwell;',        // (dir.x, dir.y, freq, speed)
  'uniform float uSwellAmp;',
  // 흐름·노멀·반짝임
  'uniform vec2 uFlowDir;',
  'uniform float uNormalStrength;',
  'uniform vec2 uSparkleParams;', // (amount, scale)
  // 포말·젖은 테두리
  'uniform vec3 uFoamColor;',
  'uniform vec4 uFoamParams;',   // (strength, start, end, pulse)
  'uniform vec4 uFoamParams2;',  // (scale, speed, wetStart, wetStrength)
  'uniform vec3 uWetColor;',
  'uniform float uDepthWobble;',
  // 횃불/랜턴 최대 4개
  'uniform float uTorchCount;',
  'uniform vec3 uTorchPos[4];',
  'uniform vec3 uTorchCol[4];',
  'uniform vec4 uTorchParams;',  // (falloff, spec, specExp, reflect)
  '',
  'const float W47_PI2 = 6.28318530718;',
  '',
  // ── 값노이즈(해시 기반 · sin 없음) — 정적 분석/테스트에서 이름 그대로 확인 가능
  'float hash12(vec2 p) {',
  '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
  '  p3 += dot(p3, p3.yzx + 33.33);',
  '  return fract((p3.x + p3.y) * p3.z);',
  '}',
  // 해석적 기울기 반환: x=값, yz=∂/∂x, ∂/∂y (스무스스텝 이중선형 보간이라 샘플 추가 없음)
  'vec3 vnoiseD(vec2 p) {',
  '  vec2 i = floor(p);',
  '  vec2 f = fract(p);',
  '  vec2 u = f * f * (3.0 - 2.0 * f);',
  '  vec2 du = 6.0 * f * (1.0 - f);',
  '  float a = hash12(i);',
  '  float b = hash12(i + vec2(1.0, 0.0));',
  '  float c = hash12(i + vec2(0.0, 1.0));',
  '  float d = hash12(i + vec2(1.0, 1.0));',
  '  float k1 = b - a;',
  '  float k2 = c - a;',
  '  float k4 = a - b - c + d;',
  '  float v = a + k1 * u.x + k2 * u.y + k4 * u.x * u.y;',
  '  return vec3(v, (k1 + k4 * u.y) * du.x, (k2 + k4 * u.x) * du.y);',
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
  'float fbm3(vec2 p) {',
  '  float v = 0.0;',
  '  float amp = 0.56;',
  '  for (int i = 0; i < 3; i++) {',
  '    v += amp * vnoise(p);',
  '    p = p * 2.07 + vec2(13.1, 7.7);',
  '    amp *= 0.5;',
  '  }',
  '  return v;',
  '}',
  // 한 겹의 흐르는 잔물결 — 레이어 좌표에서 스크롤 후 해석적 기울기를 월드 XZ 로 되돌림
  'vec2 waveLayerGrad(vec2 p, vec2 dir, float freq, float speed, float amp, vec2 stretch, float octMix, float seed) {',
  '  vec2 perp = vec2(-dir.y, dir.x);',
  '  vec2 q = vec2(dot(p, dir), dot(p, perp));',
  '  vec2 s = q * freq * stretch - vec2(uTime * speed * freq, 0.0);',
  '  vec3 n1 = vnoiseD(s + vec2(seed, seed * 0.61 + 3.7));',
  '  vec2 g = n1.yz * 0.62;',
  '  if (octMix > 0.01) {',
  '    vec3 n2 = vnoiseD(s * 2.03 + vec2(seed * 1.7 + 11.3, 5.1));',
  '    g += n2.yz * (0.38 * octMix);',
  '  }',
  '  if (octMix > 0.50) {',
  '    vec3 n3 = vnoiseD(s * 5.60 + vec2(seed * 2.3 + 4.1, 23.7));',
  '    g += n3.yz * (0.36 * octMix);',
  '  }',
  '  vec2 gw = dir * (g.x * freq * stretch.x) + perp * (g.y * freq * stretch.y);',
  '  return gw * amp;',
  '}',
  // 하늘·지평선·주변 어둠의 프로시저럴 반사 환경
  'vec3 skyColor(vec3 r) {',
  '  float h = r.y;',
  '  vec3 c = mix(uSkyHorizon, uSkyZenith, pow(clamp(h, 0.0, 1.0), 0.58));',
  '  vec3 flatR = normalize(vec3(r.x, 0.0001, r.z));',
  '  vec3 flatSun = normalize(vec3(uSunDir.x, 0.0001, uSunDir.z));',
  '  float az = max(dot(flatR, flatSun), 0.0);',
  '  float band = 1.0 - smoothstep(0.0, 0.38, abs(h - 0.05));',
  '  c += uSunColor * (pow(az, 6.0) * 0.08 * uSunParams.z * band);', // 지평선 태양 방위의 따뜻한 저녁 띠
  '  c = mix(uSkyGround, c, smoothstep(-0.22, 0.06, h));',           // 지평선 아래 = 둑·나무·건물의 어두운 반사
  '  return c;',
  '}',
  // 횃불/랜턴 하나의 거울 반사 하이라이트 + 넓은 글로우
  'void addTorch(vec3 lightPos, vec3 lightCol, vec3 R, vec3 wpos, float spark, inout vec3 specOut, inout vec3 reflOut) {',
  '  vec3 L = lightPos - wpos;',
  '  float dist = length(L);',
  '  vec3 Ld = L / max(dist, 0.0001);',
  '  float atten = 1.0 / (1.0 + dist * dist * uTorchParams.x);',
  '  float sd = max(dot(R, Ld), 0.0);',
  '  specOut += lightCol * (pow(sd, uTorchParams.z) * uTorchParams.y * spark * atten);',
  '  reflOut += lightCol * (pow(sd, 5.0) * uTorchParams.w * atten);',
  '}',
  'void main() {',
  '  float d = clamp(vDepth, 0.0, 1.0);',
  '  if (d <= 0.0006) discard;',
  '  vec2 p = vWorldPos.xz;',
  '',
  '  // ── 1) 2방향 스크롤 잔물결 노멀 + 항구 스웰',
  '  vec2 grad = waveLayerGrad(p, uWaveADir, uWaveAParams.x, uWaveAParams.y, uWaveAParams.z, uWaveAStretch, uWaveAParams.w, 1.7 + uSeed);',
  '  grad += waveLayerGrad(p, uWaveBDir, uWaveBParams.x, uWaveBParams.y, uWaveBParams.z, uWaveBStretch, uWaveBParams.w, 17.3 + uSeed * 1.3);',
  '  if (uSwellAmp > 0.0001) {',
  '    float ph = (dot(p, uSwell.xy) - uTime * uSwell.w) * uSwell.z * W47_PI2 + uSeed;',
  '    grad += uSwell.xy * (cos(ph) * uSwell.z * W47_PI2 * uSwellAmp);',
  '  }',
  '',
  '  float shore = 1.0 - d;', // 0=깊은 중심, 1=물가
  '  float wob = vnoise(p * 0.83 + vec2(uSeed * 3.1, uSeed * 1.7)) - 0.5;',
  '  float shoreW = clamp(shore + wob * uDepthWobble, 0.0, 1.0);',
  '  float wet = smoothstep(uFoamParams2.z, min(1.0, uFoamParams2.z + 0.035), shoreW);', // 젖은 테두리
  '  grad *= uNormalStrength * (1.0 - 0.82 * wet);', // 젖은 띠는 물막처럼 평평하게
  '  vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));',
  '  vec3 V = normalize(cameraPosition - vWorldPos);',
  '  float ndv = clamp(dot(N, V), 0.0, 1.0);',
  '  float fres = uFresnel.x + (1.0 - uFresnel.x) * pow(1.0 - ndv, uFresnel.z);',
  '  fres = clamp(fres * uFresnel.y, 0.0, 1.0);',
  '  vec3 R = reflect(-V, N);',
  '',
  '  // ── 2) 깊이 흡수(Beer-Lambert) · 물색 — 얕은 곳은 맑고 반투명, 깊은 곳은 짙은 청록/남색',
  '  float absorb = 1.0 - exp(-uBodyParams.x * d);',
  '  vec3 body = mix(uShallowColor, uDeepColor, absorb);',
  '  float alphaBody = mix(uBodyParams.y, uBodyParams.z, absorb);',
  '',
  '  // ── 3) 프레넬 반사 + 태양 스페큘러·반짝임 + 횃불 반사',
  '  float sparkN = vnoise(p * uSparkleParams.y + vec2(uTime * 0.55, -uTime * 0.42));',
  '  float spark = mix(1.0, 0.28 + smoothstep(0.60, 0.90, sparkN) * 2.3, clamp(uSparkleParams.x, 0.0, 1.0));',
  '  vec3 sky = skyColor(R) * uEnvIntensity;',
  '  float sdot = max(dot(R, uSunDir), 0.0);',
  '  vec3 sunSpec = uSunColor * (pow(sdot, uSunParams.y) * uSunParams.x * spark);',
  '  vec3 sunGlow = uSunColor * (pow(sdot, 24.0) * uSunParams.z * 0.07);',
  '  vec3 torchSpec = vec3(0.0);',
  '  vec3 torchRefl = vec3(0.0);',
  '  if (uTorchCount > 0.5) addTorch(uTorchPos[0], uTorchCol[0], R, vWorldPos, spark, torchSpec, torchRefl);',
  '  if (uTorchCount > 1.5) addTorch(uTorchPos[1], uTorchCol[1], R, vWorldPos, spark, torchSpec, torchRefl);',
  '  if (uTorchCount > 2.5) addTorch(uTorchPos[2], uTorchCol[2], R, vWorldPos, spark, torchSpec, torchRefl);',
  '  if (uTorchCount > 3.5) addTorch(uTorchPos[3], uTorchCol[3], R, vWorldPos, spark, torchSpec, torchRefl);',
  '  vec3 reflCol = sky + sunGlow + torchRefl;',
  '  vec3 col = mix(body, reflCol, fres);',
  '  col += sunSpec + torchSpec;',
  '',
  '  // ── 4) 물가 포말(Shoreline Foam) — 흔들리며 밀려오는 띠 + 레이스 노이즈 + 안쪽 잔거품',
  '  vec2 foamP = p * uFoamParams2.x - uFlowDir * (uTime * uFoamParams2.y * uFoamParams2.x * 0.35) + vec2(uSeed * 0.71, uSeed * 0.33);',
  '  float lace = fbm3(foamP);',
  '  float fine = vnoise(foamP * 3.1 + vec2(3.7, -1.9 + uTime * 0.18 * uFoamParams2.y));',
  '  float fine2 = vnoise(foamP * 2.7 + vec2(-5.3, 4.1));',
  '  float lap = sin(uTime * 1.15 + uSeed * 2.0 + dot(p, uFlowDir) * 1.55) * uFoamParams.w;',
  '  float f0 = uFoamParams.y + lap;',
  '  float f1 = uFoamParams.z + lap * 0.35;',
  '  float bandMid = f0 + (f1 - f0) * 0.55;',
  '  float band = smoothstep(f0, bandMid, shoreW) * (1.0 - smoothstep(f1 - 0.02, f1, shoreW));',
  '  float foamRaw = band * (0.14 + 0.85 * lace + 0.30 * fine2) + (fine - 0.5) * 0.45 * band;',
  '  float foam = smoothstep(0.50, 0.80, foamRaw) * uFoamParams.x;',
  '  float band2 = smoothstep(f0 - 0.10, f0 - 0.015, shoreW) * (1.0 - smoothstep(f0, f0 + 0.04, shoreW));',
  '  float foam2 = smoothstep(0.45, 0.82, band2 * (0.30 + 0.85 * vnoise(foamP * 1.9 + 9.3))) * 0.30 * uFoamParams.x;',
  '  float foamMix = clamp(foam + foam2, 0.0, 1.0);',
  '',
  '  // ── 5) 젖은 테두리(Wet Rim) — 물가 바깥 물막처럼 짙고 번들거리는 띠',
  '  vec3 wetSheen = uSunColor * (pow(max(dot(R, uSunDir), 0.0), 120.0) * uSunParams.x * 0.35 * spark);',
  '  vec3 wetCol = uWetColor + wetSheen + torchRefl * 0.35;',
  '  float wetMix = clamp(wet * uFoamParams2.w, 0.0, 1.0);',
  '',
  '  // ── 합성 + 가장자리 페더',
  '  col = mix(col, uFoamColor, foamMix);',
  '  col = mix(col, wetCol, wetMix);',
  '  float alpha = mix(alphaBody, 1.0, clamp(foam * 0.88 + foam2 * 0.6, 0.0, 1.0));',
  '  alpha = mix(alpha, max(alpha, 0.94), wetMix);',
  '  alpha = max(alpha, fres * 0.88);',
  '  alpha *= smoothstep(0.0, 0.012, d);',
  '  alpha *= uBodyParams.w;',
  '  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));',
  '  #include <tonemapping_fragment>',
  '  #include <encodings_fragment>',
  '}',
].join('\n');

export const SHADER_SOURCES = Object.freeze({
  vertex: WATER_VERTEX_SHADER,
  fragment: WATER_FRAGMENT_SHADER,
});

/* ════════════════════════════════════════════════════════════════════════
   지오메트리 — XZ 수면 격자 + 정점 깊이 속성 aDepth (외부 텍스처 0)
   ════════════════════════════════════════════════════════════════════════ */
function buildWaterGeometry(T, o) {
  const cols = o.segmentsX + 1;
  const rows = o.segmentsZ + 1;
  const vCount = cols * rows;
  const pos = new Float32Array(vCount * 3);
  const uvs = new Float32Array(vCount * 2);
  const dep = new Float32Array(vCount);
  let p = 0;
  let q = 0;
  let k = 0;
  let dMin = 1;
  let dMax = 0;
  for (let j = 0; j < rows; j += 1) {
    const v = j / o.segmentsZ;
    for (let i = 0; i < cols; i += 1) {
      const u = i / o.segmentsX;
      const d = sampleWaterDepth(o.preset, u, v, o.seed);
      pos[p++] = (u - 0.5) * o.width;
      pos[p++] = 0;
      pos[p++] = (v - 0.5) * o.length;
      uvs[q++] = u;
      uvs[q++] = v;
      dep[k++] = d;
      if (d < dMin) dMin = d;
      if (d > dMax) dMax = d;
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
      idx[t++] = a; idx[t++] = c; idx[t++] = b; // 위(+Y)를 향하는 CCW
      idx[t++] = b; idx[t++] = c; idx[t++] = d2;
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.BufferAttribute(uvs, 2));
  geo.setAttribute('aDepth', new T.BufferAttribute(dep, 1));
  geo.setIndex(new T.BufferAttribute(idx, 1));
  return { geometry: geo, vertices: vCount, triangles: triCount, depthMin: dMin, depthMax: dMax };
}

/* ════════════════════════════════════════════════════════════════════════
   유니폼 조립
   ════════════════════════════════════════════════════════════════════════ */
function applyLights(uniforms, list) {
  const pos = uniforms.uTorchPos.value;
  const col = uniforms.uTorchCol.value;
  for (let i = 0; i < MAX_LIGHTS; i += 1) {
    const o3 = i * 3;
    if (i < list.length) {
      const L = list[i];
      pos[o3] = L.pos[0]; pos[o3 + 1] = L.pos[1]; pos[o3 + 2] = L.pos[2];
      col[o3] = L.color[0] * L.intensity; col[o3 + 1] = L.color[1] * L.intensity; col[o3 + 2] = L.color[2] * L.intensity;
    } else {
      pos[o3] = 0; pos[o3 + 1] = 0; pos[o3 + 2] = 0;
      col[o3] = 0; col[o3 + 1] = 0; col[o3 + 2] = 0;
    }
  }
  uniforms.uTorchCount.value = list.length;
  return list.length;
}

function buildUniforms(preset, o) {
  const wA = preset.waves[0];
  const wB = preset.waves[1];
  const sw = preset.swell;
  const sunDir = o.sunDir !== null ? o.sunDir : normalize3(preset.sunDir);
  const sunColor = o.sunColor !== null ? o.sunColor : preset.sunColor;
  const uniforms = {
    uTime: { value: 0 },
    uSeed: { value: (o.seed % 257) * 0.37 + 0.41 },
    // 몸체·흡수
    uShallowColor: { value: preset.shallowColor.slice() },
    uDeepColor: { value: preset.deepColor.slice() },
    uBodyParams: { value: [preset.absorption, preset.alphaShallow, preset.alphaDeep, o.opacity] },
    // 프레넬
    uFresnel: { value: [preset.fresnelBias, preset.fresnelStrength, preset.fresnelPower] },
    // 하늘 반사
    uSkyZenith: { value: preset.skyZenith.slice() },
    uSkyHorizon: { value: preset.skyHorizon.slice() },
    uSkyGround: { value: preset.skyGround.slice() },
    uEnvIntensity: { value: preset.envIntensity },
    // 태양
    uSunDir: { value: sunDir.slice() },
    uSunColor: { value: sunColor.slice() },
    uSunParams: { value: [preset.sunSpec, preset.sunShininess, preset.sunReflect] },
    // 2방향 스크롤 잔물결
    uWaveADir: { value: dirFromDeg(wA.dirDeg) },
    uWaveAParams: { value: [wA.freq, wA.speed, wA.amp, wA.octaveMix] },
    uWaveAStretch: { value: wA.stretch.slice() },
    uWaveBDir: { value: dirFromDeg(wB.dirDeg) },
    uWaveBParams: { value: [wB.freq, wB.speed, wB.amp, wB.octaveMix] },
    uWaveBStretch: { value: wB.stretch.slice() },
    // 스웰
    uSwell: { value: [dirFromDeg(sw.dirDeg)[0], dirFromDeg(sw.dirDeg)[1], sw.freq, sw.speed] },
    uSwellAmp: { value: sw.amp },
    // 흐름·노멀·반짝임
    uFlowDir: { value: preset.flowDir.slice() },
    uNormalStrength: { value: preset.normalStrength },
    uSparkleParams: { value: [preset.sparkle, preset.sparkleScale] },
    // 포말·젖은 테두리
    uFoamColor: { value: preset.foamColor.slice() },
    uFoamParams: { value: [preset.foamStrength, preset.foamStart, preset.foamEnd, preset.foamPulse] },
    uFoamParams2: { value: [preset.foamScale, preset.foamSpeed, preset.wetStart, preset.wetStrength] },
    uWetColor: { value: preset.wetColor.slice() },
    uDepthWobble: { value: preset.depthWobble },
    // 횃불
    uTorchCount: { value: 0 },
    uTorchPos: { value: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    uTorchCol: { value: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    uTorchParams: { value: [preset.torchFalloff, preset.torchSpec, preset.torchSpecExp, preset.torchReflect] },
    // 꼭짓점 출렁임
    uVertex: { value: [preset.vertexAmp, preset.vertexFreq, preset.vertexSpeed, 0] },
  };
  applyLights(uniforms, o.lights);
  return uniforms;
}

/* ════════════════════════════════════════════════════════════════════════
   공개 빌더 — createRealisticWater(THREE, opts)
   ════════════════════════════════════════════════════════════════════════ */
export function createRealisticWater(THREE, opts) {
  assertThree(THREE);
  const o = normalizeWaterOptions(opts);
  const preset = WATER_PRESETS[o.preset];
  const reg = makeRegistry();
  const group = new THREE.Group();
  group.name = 'v47_water_' + o.preset;
  if (typeof group.position === 'object' && group.position !== null && typeof group.position.set === 'function') {
    group.position.set(o.position[0], o.position[1], o.position[2]);
  }
  group.rotation.y = o.rotationY;

  const built = buildWaterGeometry(THREE, o);
  reg.geo(built.geometry);
  const uniforms = buildUniforms(preset, o);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: compatFragmentShader(THREE, WATER_FRAGMENT_SHADER),
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    // 핫픽스 — 바닥(z=0)에 대한 깊이 비교를 앞당겨 iOS 원거리 뷰의 물웅덩이 z-fighting 번쩍임을 막는다.
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  material.name = 'v47_water_material_' + o.preset;
  reg.mat(material);
  const mesh = new THREE.Mesh(built.geometry, material);
  mesh.name = 'v47_water_mesh_' + o.preset;
  mesh.renderOrder = 4;
  group.add(mesh);

  const disposer = makeDisposer(group, reg);
  const state = { time: 0, lightCount: o.lights.length };
  const stats = Object.freeze({
    geometries: reg.geos.size, materials: reg.mats.size, meshes: 1,
    vertices: built.vertices, triangles: built.triangles,
    depthMin: built.depthMin, depthMax: built.depthMax,
  });

  const handle = {
    kind: 'water', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    preset: o.preset, ko: preset.ko, seed: o.seed,
    width: o.width, length: o.length, segmentsX: o.segmentsX, segmentsZ: o.segmentsZ,
    group, mesh, geometry: built.geometry, material, uniforms, stats,
    getTime() { return state.time; },
    getLightCount() { return state.lightCount; },
    update(t) {
      if (disposer.isDisposed() || !isFiniteNum(t) || t < 0) return state.time;
      state.time = t;
      uniforms.uTime.value = t;
      return state.time;
    },
    setLights(lights) {
      if (disposer.isDisposed()) return state.lightCount;
      const list = normalizeLights(lights, 'setLights');
      state.lightCount = applyLights(uniforms, list);
      return state.lightCount;
    },
    dispose: disposer.dispose,
    isDisposed: disposer.isDisposed,
  };
  return handle;
}

export default {
  MODULE_ID, MODULE_VERSION,
  WATER_PRESET_KEYS, WATER_PRESETS, DEFAULT_WATER_PRESET,
  SIZE_RANGE, SEGMENTS_RANGE, SEED_RANGE, MAX_LIGHTS, LIGHT_INTENSITY_RANGE, OPACITY_RANGE,
  SHADER_SOURCES, sampleWaterEdge, sampleWaterDepth, normalizeWaterOptions, createRealisticWater,
};
