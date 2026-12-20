// darkchoco_vfx_v46.js — 《다크 솔트》 다크초코 3D 엔진 v4.6 「자체 화염·오라 셰이더」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 지시: "불꽃은 자체개발 못하나" · "오라도" · "개발해" ·
//               "캐릭터가 안보이면 안되죠" · "진짜불같이 안되나"
//
// 외부 텍스처·라이브러리 없이 THREE 를 인자로 주입받는(import 없음) 경량 VFX 모듈.
//   · 화염 4종: createFlameCore(THREE, { style:'torch'|'brazier'|'campfire'|'weapon', scale, colorPreset, seed })
//       - 프래그먼트 2옥타브 FBM 노이즈를 위로 스크롤(uTime)·도메인 워프 → 백황 핵 → 주황/진홍 →
//         알파 컷으로 끊겨 날아가는 불꽃 혀. AdditiveBlending · depthWrite:false · DoubleSide · 외부 텍스처 0.
//       - 횃불·화로·모닥불: 교차 리본(2~4장) + 위로 피어오르는 엠버 불씨(Points 1 드로우콜).
//       - 무기(weapon): 절대 십자 막대기·굵은 링 금지 — 칼날 엣지를 얇게 감싸는 불꽃 리본 2겹 +
//         칼끝 불꽃 리본 1장 + 소수 불씨(6). 전부 같은 칼날 평면 위(교차 카드 0 · 링 0).
//   · 오라 5종: createAuraEffect(THREE, { element:'flame'|'frost'|'arcane'|'shadow'|'holy',
//                                       target:'ground'|'shoulder'|'character', intensity, seed })
//       - 박지훈 님 핵심 규칙: 캐릭터 얼굴·갑옷 실루엣을 절대 가리지 않는다.
//         발밑 바닥 룬/연기 링(가운데 구멍) + 등 뒤/어깨 뒤(z-)에서 은은하게 피어오르는 노이즈 오라 레이어.
//         depthTest:true + depthWrite:false → 불투명 캐릭터 뒤에 가려져 실루엣을 침범하지 않는다.
//       - 냉기: 서리 안개 + 얼음 결정(Octahedron 6) / 비전: 보라·청색 룬 파동 / 암흑: 자흑색 연기(NormalBlending) /
//         성스러움: 금빛 빛무리(후광) / 화염: 불씨 오라.
//   · 좌표 규약: 캐릭터 정면 = +z, 등 뒤 = -z, 발바닥 y = 0.
//   · 자원 해제: 모든 핸들은 disposer 레지스트리(Set)로 geometry·material 을 각 1회만 해제(멱등).
//   · 결정론: Math.random 없음 — 시드 LCG + 시간의 순수 함수. update(t) 는 NaN/음수/Infinity 를 무시.
//   · 반환 handle: { group, update(timeSec), setIntensity(v), dispose(), isDisposed(), ... }
//
// 검증: qa/test_darkchoco_vfx_v46.js (Node 단위) · qa/smoke_darkchoco_vfx_v46.py + qa/darkchoco_vfx_v46_preview.html (Playwright WebGL 1컷)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_vfx_v46';
export const MODULE_VERSION = '46.0.0';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const fract = (x) => x - Math.floor(x);
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);

/* ════════════════════════════════════════════════════════════════════════
   공개 규격 — 화염 프리셋 (4종) · 색 프리셋 (4종)
   ════════════════════════════════════════════════════════════════════════ */
export const FLAME_STYLES = Object.freeze(['torch', 'brazier', 'campfire', 'weapon']);

export const FLAME_COLOR_PRESETS = Object.freeze({
  // 지옥불 — 아래 백황 핵 → 주황 → 진홍 (기본)
  inferno: Object.freeze({
    ko: '지옥불', key: '#ff8a3d',
    core: Object.freeze([1.0, 0.97, 0.82]),
    mid: Object.freeze([1.0, 0.42, 0.07]),
    deep: Object.freeze([0.50, 0.045, 0.012]),
    ember: Object.freeze([1.0, 0.56, 0.16]),
  }),
  // 영혼불 — 푸른 백색 핵 → 청록 → 짙은 남색 (전설 무기·유령)
  soul: Object.freeze({
    ko: '영혼불', key: '#4fc3e8',
    core: Object.freeze([0.90, 1.0, 0.98]),
    mid: Object.freeze([0.22, 0.74, 0.96]),
    deep: Object.freeze([0.035, 0.19, 0.46]),
    ember: Object.freeze([0.55, 0.90, 1.0]),
  }),
  // 저주받은 불 — 자홍·핏빛
  cursed: Object.freeze({
    ko: '저주받은 불', key: '#e0487a',
    core: Object.freeze([1.0, 0.88, 0.95]),
    mid: Object.freeze([0.93, 0.20, 0.52]),
    deep: Object.freeze([0.28, 0.025, 0.12]),
    ember: Object.freeze([1.0, 0.42, 0.68]),
  }),
  // 성화 — 금빛 백열
  holy: Object.freeze({
    ko: '성화', key: '#ffcf5c',
    core: Object.freeze([1.0, 0.98, 0.86]),
    mid: Object.freeze([1.0, 0.80, 0.32]),
    deep: Object.freeze([0.50, 0.30, 0.05]),
    ember: Object.freeze([1.0, 0.88, 0.45]),
  }),
});
export const FLAME_COLOR_PRESET_KEYS = Object.freeze(Object.keys(FLAME_COLOR_PRESETS));
export const DEFAULT_FLAME_COLOR_PRESET = 'inferno';
export const FLAME_SCALE_RANGE = Object.freeze([0.25, 4]);
export const SEED_RANGE = Object.freeze([0, 4294967295]);

// 스타일별 카드·엠버 사양 (scale=1 기준, 미터)
export const FLAME_STYLE_SPECS = Object.freeze({
  torch: Object.freeze({
    ko: '횃불', cards: 3, cardAngles: Object.freeze([0, 60, 120]),
    width: 0.42, height: 0.86, segY: 10, taper: 0.80, taperPow: 0.90, bend: 0.05,
    embers: 8, emberRadius: 0.045, emberY0: 0.04, emberRise: Object.freeze([0.55, 0.90]),
    emberSize: Object.freeze([0.036, 0.064]), emberSway: 0.05, emberSpeed: Object.freeze([0.45, 0.95]),
    opacity: 0.82, cut: 0.92, speed: 1.00, turb: 1.15, defaultSeed: 4601,
  }),
  brazier: Object.freeze({
    ko: '화로', cards: 3, cardAngles: Object.freeze([0, 60, 120]),
    width: 1.25, height: 1.75, segY: 12, taper: 0.82, taperPow: 0.86, bend: 0.12,
    embers: 12, emberRadius: 0.26, emberY0: 0.05, emberRise: Object.freeze([0.90, 1.70]),
    emberSize: Object.freeze([0.050, 0.090]), emberSway: 0.14, emberSpeed: Object.freeze([0.32, 0.70]),
    opacity: 0.70, cut: 0.96, speed: 0.95, turb: 1.18, defaultSeed: 4602,
  }),
  campfire: Object.freeze({
    ko: '모닥불', cards: 4, cardAngles: Object.freeze([0, 45, 90, 135]),
    width: 1.58, height: 1.15, segY: 10, taper: 0.78, taperPow: 0.90, bend: 0.14,
    embers: 14, emberRadius: 0.42, emberY0: 0.06, emberRise: Object.freeze([0.65, 1.20]),
    emberSize: Object.freeze([0.050, 0.086]), emberSway: 0.18, emberSpeed: Object.freeze([0.40, 0.85]),
    opacity: 0.54, cut: 0.94, speed: 1.05, turb: 1.15, defaultSeed: 4603,
  }),
  weapon: Object.freeze({
    ko: '무기', cards: 0, cardAngles: Object.freeze([]),
    bladeLength: 1.0, bladeHalfWidth: 0.05,
    edgeWidth: 0.12, edgeHeight: 1.0, edgeTaper: 0.55,
    wispWidth: 0.060, wispHeight: 0.88,
    tipWidth: 0.30, tipHeight: 0.42, segY: 12,
    embers: 6, emberYRange: Object.freeze([0.22, 0.95]), emberRise: Object.freeze([0.28, 0.55]),
    emberSize: Object.freeze([0.026, 0.046]), emberSway: 0.035, emberSpeed: Object.freeze([0.40, 0.80]),
    opacity: 0.85, cut: 0.93, speed: 1.15, turb: 1.10, defaultSeed: 4604,
  }),
});

/* ════════════════════════════════════════════════════════════════════════
   공개 규격 — 오라 5종 · 타깃 3종
   ════════════════════════════════════════════════════════════════════════ */
export const AURA_ELEMENTS = Object.freeze({
  flame: Object.freeze({
    ko: '화염', mode: 'additive',
    core: Object.freeze([1.0, 0.90, 0.62]), mid: Object.freeze([1.0, 0.42, 0.10]),
    deep: Object.freeze([0.42, 0.06, 0.02]), rim: Object.freeze([1.0, 0.62, 0.26]),
    ring: Object.freeze({ spin: 0.35, seg: 14, wave: 0.60, alpha: 0.80 }),
    back: Object.freeze({ soft: 0.92, alpha: 0.50 }),
    motes: Object.freeze({
      count: 10, hot: Object.freeze([1.0, 0.86, 0.50]), cool: Object.freeze([1.0, 0.34, 0.08]),
      rise: Object.freeze([0.50, 1.05]), size: Object.freeze([0.032, 0.062]), speed: Object.freeze([0.35, 0.75]),
    }),
    halo: false, crystals: 0, defaultSeed: 5601,
  }),
  frost: Object.freeze({
    ko: '냉기', mode: 'additive',
    core: Object.freeze([0.95, 1.0, 1.0]), mid: Object.freeze([0.45, 0.80, 1.0]),
    deep: Object.freeze([0.06, 0.22, 0.52]), rim: Object.freeze([0.70, 0.92, 1.0]),
    ring: Object.freeze({ spin: -0.25, seg: 18, wave: 0.35, alpha: 0.68 }),
    back: Object.freeze({ soft: 1.08, alpha: 0.44 }),
    motes: Object.freeze({
      count: 8, hot: Object.freeze([0.92, 1.0, 1.0]), cool: Object.freeze([0.36, 0.72, 1.0]),
      rise: Object.freeze([0.28, 0.62]), size: Object.freeze([0.026, 0.048]), speed: Object.freeze([0.22, 0.50]),
    }),
    halo: false, crystals: 6, defaultSeed: 5602,
  }),
  arcane: Object.freeze({
    ko: '비전', mode: 'additive',
    core: Object.freeze([0.93, 0.88, 1.0]), mid: Object.freeze([0.55, 0.36, 1.0]),
    deep: Object.freeze([0.16, 0.05, 0.52]), rim: Object.freeze([0.72, 0.58, 1.0]),
    ring: Object.freeze({ spin: 0.78, seg: 20, wave: 0.85, alpha: 0.82 }),
    back: Object.freeze({ soft: 0.95, alpha: 0.48 }),
    motes: Object.freeze({
      count: 9, hot: Object.freeze([0.90, 0.86, 1.0]), cool: Object.freeze([0.46, 0.26, 1.0]),
      rise: Object.freeze([0.45, 0.95]), size: Object.freeze([0.030, 0.056]), speed: Object.freeze([0.35, 0.70]),
    }),
    halo: false, crystals: 0, defaultSeed: 5603,
  }),
    shadow: Object.freeze({
    ko: '암흑', mode: 'normal',
    core: Object.freeze([0.26, 0.17, 0.38]), mid: Object.freeze([0.07, 0.035, 0.12]),
    deep: Object.freeze([0.015, 0.008, 0.030]), rim: Object.freeze([0.34, 0.17, 0.50]),
    ring: Object.freeze({ spin: 0.20, seg: 12, wave: 0.30, alpha: 0.56 }),
    back: Object.freeze({ soft: 1.18, alpha: 0.60 }),
    motes: Object.freeze({
      count: 6, hot: Object.freeze([0.36, 0.20, 0.54]), cool: Object.freeze([0.12, 0.06, 0.22]),
      rise: Object.freeze([0.40, 0.85]), size: Object.freeze([0.030, 0.052]), speed: Object.freeze([0.25, 0.55]),
    }),
    halo: false, crystals: 0, defaultSeed: 5604,
  }),
  holy: Object.freeze({
    ko: '성스러움', mode: 'additive',
    core: Object.freeze([1.0, 0.98, 0.86]), mid: Object.freeze([1.0, 0.82, 0.40]),
    deep: Object.freeze([0.55, 0.34, 0.08]), rim: Object.freeze([1.0, 0.92, 0.66]),
    ring: Object.freeze({ spin: 0.30, seg: 16, wave: 0.55, alpha: 0.72 }),
    back: Object.freeze({ soft: 0.84, alpha: 0.42 }),
    motes: Object.freeze({
      count: 10, hot: Object.freeze([1.0, 0.96, 0.80]), cool: Object.freeze([1.0, 0.78, 0.30]),
      rise: Object.freeze([0.45, 0.95]), size: Object.freeze([0.030, 0.056]), speed: Object.freeze([0.30, 0.65]),
    }),
    halo: true, crystals: 0, defaultSeed: 5605,
  }),
});
export const AURA_ELEMENT_KEYS = Object.freeze(Object.keys(AURA_ELEMENTS));
export const AURA_TARGETS = Object.freeze(['ground', 'shoulder', 'character']);
export const AURA_INTENSITY_RANGE = Object.freeze([0.25, 2.0]); // 옵션 허용 범위
export const SET_INTENSITY_RANGE = Object.freeze([0, 3]);       // setIntensity 클램프 범위

/* 오라 레이아웃 상수 (미터, 캐릭터 정면=+z · 등 뒤=-z · 발바닥 y=0) */
export const AURA_LAYOUT = Object.freeze({
  groundPlaneSize: 2.70,        // 바닥 쿼드 한 변 (반지름 1.35 m)
  groundY: 0.02,                // 바닥 링 높이
  ringRadius: 0.78,             // 셰이더 p-space 반지름 → 1.05 m
  backZ: -0.34,                 // 등 뒤 레이어 앞쪽 기준 z
  backDepth: 0.18,              // 곡면 뒤로 휘는 깊이 (중심 z = -0.52)
  backWidth: 1.90, backHeight: 2.10, backY: 0.20,       // target character
  shoulderWidth: 1.50, shoulderHeight: 1.50, shoulderY: 0.78, // target shoulder
  haloSize: 1.40, haloY: 1.58, haloZ: -0.56,
  crystalRingInner: 0.72, crystalRingOuter: 1.00, crystalY: 0.16,
});

/* ════════════════════════════════════════════════════════════════════════
   결정론 유틸 (Math.random 금지)
   ════════════════════════════════════════════════════════════════════════ */
function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function () {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ════════════════════════════════════════════════════════════════════════
   GLSL — 외부 텍스처 없이 프래그먼트에서 2옥타브 FBM (모바일 예산)
   ════════════════════════════════════════════════════════════════════════ */
const NOISE_GLSL = [
  'float vfxHash(vec2 p){ p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 34.23); return fract(p.x * p.y); }',
  'float vfxNoise(vec2 p){',
  '  vec2 i = floor(p), f = fract(p);',
  '  f = f * f * (3.0 - 2.0 * f);',
  '  float a = vfxHash(i), b = vfxHash(i + vec2(1.0, 0.0)), c = vfxHash(i + vec2(0.0, 1.0)), d = vfxHash(i + vec2(1.0, 1.0));',
  '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
  '}',
  'float vfxFbm2(vec2 p){',
  '  float v = 0.58 * vfxNoise(p);',
  '  v += 0.42 * vfxNoise(p * 2.07 + vec2(13.7, 5.1));',
  '  return v;',
  '}',
].join('\n');

const FLAME_VS = [
  'uniform float uFacing;',
  'varying vec2 vUv;',
  'varying float vFacing;',
  'void main(){',
  '  vUv = uv;',
  '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
  // 교차 리본 카드가 시선에 나란히(edge-on) 보일 때 얇은 밝은 세로 줄이 생기므로 그 카드만 감춥니다.
  // 무기 엣지 리본(uFacing=0)은 칼날 평면 위에 있으므로 페이드하지 않습니다.
  '  vec3 nn = normalize(normalMatrix * normal);',
  '  vFacing = mix(1.0, smoothstep(0.08, 0.40, abs(dot(nn, normalize(-mv.xyz)))), uFacing);',
  '  gl_Position = projectionMatrix * mv;',
  '}',
].join('\n');

const AURA_VS = [
  'varying vec2 vUv;',
  'void main(){',
  '  vUv = uv;',
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
  '}',
].join('\n');

const FLAME_FS = [
  'uniform float uTime, uIntensity, uSeed, uCut, uSpeed, uStyle, uOpacity, uTurb;',
  'uniform vec3 uCore, uMid, uDeep;',
  'varying vec2 vUv;',
  'varying float vFacing;',
  NOISE_GLSL,
  'void main(){',
  '  float t = uTime * uSpeed;',
  '  float x = vUv.x;',
  '  float y = vUv.y;',
  // 위로 스크롤하는 도메인 워프 FBM (2옥타브)
  '  float warp = vfxNoise(vec2(x * 2.2 + uSeed * 5.3, y * 1.9 - t * 0.9)) - 0.5;',
  '  float n = vfxFbm2(vec2(x * 2.6 + warp * 0.85 + uSeed * 3.1, y * 2.1 - t * 1.75));',
  '  float fine = vfxNoise(vec2(x * 6.0 - uSeed * 2.7, y * 5.0 - t * 3.1));',
  '  float body;',
  '  if (uStyle > 0.5) {',
  // 무기 리본: 스트립 중심이 뜨겁고, 위로 오르며 가장자리로 일렁
  '    float across = 1.0 - abs(x - 0.5) * 2.0;',
  '    float ends = smoothstep(0.0, 0.10, y) * smoothstep(1.0, 0.80, y);',
  '    body = (0.30 + across * 0.85) * ends;',
  '  } else {',
  // 원뿔: 아래 넓고 뜨거운 밑동 → 흔들리며 좁아지는 끝
  '    float sway = (vfxNoise(vec2(y * 2.3 - t * 0.85, uSeed * 9.1)) - 0.5) * 0.62 * y;',
  '    float cx = abs((x - 0.5) * 2.0 - sway);',
  '    float halfW = mix(1.0, 0.16, pow(y, 0.88));',
  '    float cone = clamp(1.0 - cx / max(0.08, halfW), 0.0, 1.0);',
  '    body = cone * (1.0 - y * 0.72);',
  '  }',
  '  float d = clamp(body * 1.02 + (n * 0.72 + fine * 0.28) * uTurb * 1.35 - uCut, 0.0, 1.0);',
  '  float a = smoothstep(0.02, 0.30, d);',
  '  a *= smoothstep(0.0, 0.06, x) * smoothstep(1.0, 0.94, x) * smoothstep(1.0, 0.90, y) * smoothstep(0.0, 0.045, y);',
  '  a *= uOpacity * vFacing;',
  '  if (a < 0.004) discard;',
  // blackbody 램프: 진홍 → 주황 → 백황 핵 (가산 카드가 겹쳐도 하얗게 타지 않도록 절제)
  '  vec3 col = mix(uDeep, uMid, smoothstep(0.06, 0.46, d));',
  '  col = mix(col, uCore, smoothstep(0.68, 0.99, d) * 0.82);',
  '  float hotBase = (1.0 - smoothstep(0.0, 0.34, y)) * smoothstep(0.42, 0.95, d);',
  '  col = mix(col, vec3(1.0, 0.985, 0.90), hotBase * 0.62);',
  '  float gain = 0.26 + 0.86 * d;',
  '  gl_FragColor = vec4(col * gain * uIntensity, clamp(a, 0.0, 1.0));',
  '}',
].join('\n');

const EMBER_VS = [
  'attribute float aAlpha, aSize;',
  'uniform float uScale;',
  'varying float vAlpha;',
  'void main(){',
  '  vAlpha = aAlpha;',
  '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
  '  gl_PointSize = aSize * uScale / max(0.1, -mv.z);',
  '  gl_Position = projectionMatrix * mv;',
  '}',
].join('\n');

const EMBER_FS = [
  'uniform float uIntensity;',
  'uniform vec3 uHot, uCool;',
  'varying float vAlpha;',
  'void main(){',
  '  vec2 q = (gl_PointCoord - 0.5) * 2.0;',
  '  float r = length(q);',
  '  float soft = smoothstep(1.0, 0.05, r);',
  '  float core = pow(soft, 3.0);',
  '  float a = soft * vAlpha;',
  '  if (a < 0.01) discard;',
  '  vec3 col = mix(uCool, uHot, core);',
  '  gl_FragColor = vec4(col * (0.8 + core * 1.7) * uIntensity, clamp(a, 0.0, 1.0));',
  '}',
].join('\n');

const GROUND_FS = [
  'uniform float uTime, uIntensity, uSeed, uOpacity, uSpin, uSeg, uWave, uNormal;',
  'uniform vec3 uCore, uMid, uDeep, uRim;',
  'varying vec2 vUv;',
  NOISE_GLSL,
  'void main(){',
  '  vec2 p = (vUv - 0.5) * 2.0;',
  '  float r = length(p);',
  '  float edge = smoothstep(0.99, 0.80, r);',
  '  if (edge <= 0.0) discard;',
  '  float ang = atan(p.y, p.x);',
  '  float t = uTime;',
  '  float n1 = vfxFbm2(vec2(p.x * 2.6 + uSeed * 1.7, p.y * 2.6 - uSeed * 0.9 + t * 0.22));',
  '  float nAng = vfxNoise(vec2(ang * 2.2 + uSeed * 3.3, t * 0.5));',
  '  float rw = r + (nAng - 0.5) * 0.055;',
  '  float ringR = 0.78;',
  '  float ringW = 0.030 + 0.008 * sin(t * 1.9 + uSeed);',
  '  float ring = exp(-pow((rw - ringR) / ringW, 2.0));',
  '  float echo = exp(-pow((rw - ringR - 0.075) / 0.017, 2.0)) * (0.55 + 0.45 * sin(t * 2.2 + ang * 3.0 + uSeed));',
  '  float rot = ang + t * uSpin;',
  '  float seg = fract(rot / 6.2831853 * uSeg + 0.5);',
  '  float segId = floor(rot / 6.2831853 * uSeg + 0.5);',
  '  float dashLen = 0.42 + 0.20 * vfxHash(vec2(segId, uSeed));',
  '  float dash = smoothstep(0.02, 0.10, seg) * smoothstep(dashLen, dashLen - 0.08, seg);',
  '  float dashRing = exp(-pow((r - (ringR - 0.095)) / 0.020, 2.0)) * dash;',
  '  float tk = abs(fract((ang + t * uSpin * 0.6) / 6.2831853 * (uSeg * 0.5) + 0.5) - 0.5) * 2.0;',
  '  float ticks = smoothstep(0.86, 0.98, tk) * smoothstep(ringR + 0.02, ringR + 0.05, r) * smoothstep(ringR + 0.13, ringR + 0.07, r);',
  '  float wave = 0.5 + 0.5 * sin(r * 21.0 - t * 4.4 + n1 * 5.0);',
  // 가운데 구멍(발 영역) — 캐릭터를 덮지 않는다
  '  float hole = smoothstep(0.42, 0.62, r);',
  '  float wisps = smoothstep(0.44, 0.82, n1) * smoothstep(0.40, 0.58, r) * smoothstep(0.97, 0.74, r);',
  '  float a = (ring * 1.05 + dashRing * 1.0 + echo * 0.6 + ticks * 0.55 + wisps * (0.22 + 0.42 * wave * uWave)) * hole * edge * uOpacity;',
  '  if (a < 0.004) discard;',
  '  if (uNormal > 0.5) {',
  '    vec3 c = mix(uDeep, uRim, clamp(dashRing + ring * 0.8 + wisps * 0.9, 0.0, 1.0));',
  '    c = mix(c, uCore, ring * 0.35);',
  '    gl_FragColor = vec4(c, clamp(a * clamp(uIntensity, 0.0, 3.0), 0.0, 1.0));',
  '  } else {',
  '    vec3 col = mix(uDeep, uMid, clamp(ring * 0.85 + dashRing + ticks * 0.4, 0.0, 1.0));',
  '    col = mix(col, uCore, clamp(dashRing * 0.9 + ring * wave * 0.25, 0.0, 1.0));',
  '    float gain = 0.75 + 0.75 * ring + 0.55 * wave * wisps;',
  '    gl_FragColor = vec4(col * gain * uIntensity, clamp(a, 0.0, 1.0));',
  '  }',
  '}',
].join('\n');

const BACK_FS = [
  'uniform float uTime, uIntensity, uSeed, uOpacity, uNormal, uSoft;',
  'uniform vec3 uCore, uMid, uDeep, uRim;',
  'varying vec2 vUv;',
  NOISE_GLSL,
  'void main(){',
  '  float t = uTime;',
  '  float x = vUv.x;',
  '  float y = vUv.y;',
  '  float cx = (x - 0.5) * 2.0;',
  '  float warp = vfxNoise(vec2(x * 2.3 + uSeed * 4.1, y * 2.0 - t * 0.7)) - 0.5;',
  '  float n = vfxFbm2(vec2(x * 2.6 + warp * 0.85 + uSeed * 1.3, y * 2.2 - t * 1.25));',
  '  float fine = vfxNoise(vec2(x * 6.2 - uSeed * 2.9, y * 5.4 - t * 2.35));',
  // 어깨 뒤 두 갈래 깃(plume) — 위로 갈수록 깃털처럼 흩어짐
  '  float plumeW = mix(0.62, 1.0, smoothstep(0.0, 0.45, y)) * (1.0 - 0.72 * smoothstep(0.55, 1.0, y));',
  '  float side = 1.0 - smoothstep(plumeW * 0.45, plumeW, abs(cx));',
  '  float vertical = smoothstep(0.0, 0.12, y) * smoothstep(1.0, 0.72, y);',
  '  float hollow = mix(0.38, 1.0, smoothstep(0.0, 0.38, abs(cx)));',
  '  float shape = side * vertical * hollow;',
  '  float d = clamp(shape * (0.95 + 0.25 * uSoft) + (n * 0.70 + fine * 0.30) * 1.05 * uSoft - 0.74, 0.0, 1.0);',
  '  float a = smoothstep(0.0, 0.45, d) * smoothstep(0.0, 0.10, x) * smoothstep(1.0, 0.90, x) * uOpacity;',
  '  if (a < 0.004) discard;',
  '  if (uNormal > 0.5) {',
  '    float dens = smoothstep(0.06, 0.75, d);',
  '    vec3 c = mix(uDeep, uMid, dens);',
  '    c = mix(c, uRim, pow(dens, 3.0) * 0.9);',
  '    gl_FragColor = vec4(c, clamp(a * (0.55 + 0.75 * dens) * clamp(uIntensity, 0.0, 3.0), 0.0, 1.0));',
  '  } else {',
  '    vec3 col = mix(uDeep, uMid, smoothstep(0.05, 0.55, d));',
  '    col = mix(col, uCore, pow(d, 3.0) * 0.8);',
  '    gl_FragColor = vec4(col * (0.65 + 1.25 * d) * uIntensity, clamp(a, 0.0, 1.0));',
  '  }',
  '}',
].join('\n');

const HALO_FS = [
  'uniform float uTime, uIntensity, uSeed, uOpacity;',
  'uniform vec3 uCore, uMid;',
  'varying vec2 vUv;',
  'void main(){',
  '  vec2 p = (vUv - 0.5) * 2.0;',
  '  float r = length(p);',
  '  if (r > 1.0) discard;',
  '  float ang = atan(p.y, p.x);',
  '  float t = uTime;',
  '  float rays = 0.55 + 0.45 * sin(ang * 12.0 + t * 0.8 + uSeed) * sin(ang * 5.0 - t * 0.5);',
  '  float glow = exp(-r * r * 3.6) * 0.85;',
  '  float ringH = exp(-pow((r - 0.52) / 0.045, 2.0)) * (0.60 + 0.25 * sin(t * 1.6 + uSeed));',
  '  float shimmer = 0.85 + 0.15 * sin(t * 2.3 + ang * 3.0);',
  '  float a = (glow * (0.50 + 0.25 * rays) + ringH) * smoothstep(1.0, 0.86, r) * uOpacity * shimmer;',
  '  if (a < 0.004) discard;',
  '  vec3 col = mix(uMid, uCore, clamp(glow * 1.2, 0.0, 1.0));',
  '  gl_FragColor = vec4(col * (0.70 + 1.20 * glow) * uIntensity, clamp(a, 0.0, 1.0));',
  '}',
].join('\n');

export const SHADER_SOURCES = Object.freeze({
  flameVertex: FLAME_VS, flameFragment: FLAME_FS, auraVertex: AURA_VS,
  emberVertex: EMBER_VS, emberFragment: EMBER_FS,
  groundFragment: GROUND_FS, backFragment: BACK_FS, haloFragment: HALO_FS,
});

/* ════════════════════════════════════════════════════════════════════════
   THREE 검증 · 옵션 검증 (fail-closed)
   ════════════════════════════════════════════════════════════════════════ */
const THREE_REQUIRED_CTORS = ['Group', 'Mesh', 'Points', 'ShaderMaterial', 'BufferGeometry', 'BufferAttribute', 'OctahedronGeometry', 'MeshBasicMaterial'];
const THREE_REQUIRED_CONSTS = ['AdditiveBlending', 'NormalBlending', 'DoubleSide'];

function assertThree(T) {
  if (!T || typeof T !== 'object') throw new TypeError('darkchoco_vfx_v46: THREE 를 주입해야 합니다');
  for (const k of THREE_REQUIRED_CTORS) if (typeof T[k] !== 'function') throw new TypeError('darkchoco_vfx_v46: THREE.' + k + ' 누락');
  for (const k of THREE_REQUIRED_CONSTS) if (typeof T[k] !== 'number') throw new TypeError('darkchoco_vfx_v46: THREE.' + k + ' 누락');
}

function assertOptionsObject(opts, allowed, label) {
  if (opts === undefined) return {};
  if (opts === null || typeof opts !== 'object' || Array.isArray(opts)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(opts)) {
    if (!allowed.includes(k)) throw new TypeError(label + ': 알 수 없는 옵션 ' + k);
  }
  return opts;
}

function readSeed(v, label) {
  if (v === undefined) return null;
  if (!isFiniteNum(v) || !Number.isInteger(v) || v < SEED_RANGE[0] || v > SEED_RANGE[1]) throw new RangeError(label + ': seed 는 ' + SEED_RANGE[0] + '~' + SEED_RANGE[1] + ' 정수여야 합니다');
  return v >>> 0;
}

export function normalizeFlameOptions(opts) {
  const label = 'createFlameCore';
  const o = assertOptionsObject(opts, ['style', 'scale', 'colorPreset', 'seed'], label);
  const style = o.style === undefined ? 'torch' : o.style;
  if (typeof style !== 'string' || !Object.prototype.hasOwnProperty.call(FLAME_STYLE_SPECS, style)) throw new RangeError(label + ': 알 수 없는 style ' + String(style));
  const scale = o.scale === undefined ? 1 : o.scale;
  if (!isFiniteNum(scale)) throw new RangeError(label + ': scale 은 유한한 수여야 합니다');
  if (scale < FLAME_SCALE_RANGE[0] || scale > FLAME_SCALE_RANGE[1]) throw new RangeError(label + ': scale 범위 ' + FLAME_SCALE_RANGE[0] + '~' + FLAME_SCALE_RANGE[1]);
  const colorPreset = o.colorPreset === undefined ? DEFAULT_FLAME_COLOR_PRESET : o.colorPreset;
  if (typeof colorPreset !== 'string' || !Object.prototype.hasOwnProperty.call(FLAME_COLOR_PRESETS, colorPreset)) throw new RangeError(label + ': 알 수 없는 colorPreset ' + String(colorPreset));
  const seed = readSeed(o.seed, label);
  return { style, scale, colorPreset, seed };
}

export function normalizeAuraOptions(opts) {
  const label = 'createAuraEffect';
  const o = assertOptionsObject(opts, ['element', 'target', 'intensity', 'seed'], label);
  const element = o.element === undefined ? 'flame' : o.element;
  if (typeof element !== 'string' || !Object.prototype.hasOwnProperty.call(AURA_ELEMENTS, element)) throw new RangeError(label + ': 알 수 없는 element ' + String(element));
  const target = o.target === undefined ? 'character' : o.target;
  if (typeof target !== 'string' || !AURA_TARGETS.includes(target)) throw new RangeError(label + ': 알 수 없는 target ' + String(target));
  const intensity = o.intensity === undefined ? 1 : o.intensity;
  if (!isFiniteNum(intensity)) throw new RangeError(label + ': intensity 는 유한한 수여야 합니다');
  if (intensity < AURA_INTENSITY_RANGE[0] || intensity > AURA_INTENSITY_RANGE[1]) throw new RangeError(label + ': intensity 범위 ' + AURA_INTENSITY_RANGE[0] + '~' + AURA_INTENSITY_RANGE[1]);
  const seed = readSeed(o.seed, label);
  return { element, target, intensity, seed };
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
      for (const m of reg.mats) { if (m && typeof m.dispose === 'function') { m.dispose(); materials += 1; } }
      for (const g of reg.geos) { if (g && typeof g.dispose === 'function') { g.dispose(); geometries += 1; } }
      if (group && typeof group.clear === 'function') group.clear();
      else if (group && Array.isArray(group.children)) { while (group.children.length > 0) group.remove(group.children[group.children.length - 1]); }
      report = Object.freeze({ disposed: true, geometries, materials });
      return report;
    },
  };
}

function countStats(group, reg, extra = {}) {
  let meshes = 0;
  let points = 0;
  let shaderMaterials = 0;
  if (group && typeof group.traverse === 'function') {
    group.traverse((o) => {
      if (o && o.isMesh) meshes += 1;
      if (o && o.isPoints) points += 1;
    });
  }
  for (const m of reg.mats) if (m && m.isShaderMaterial) shaderMaterials += 1;
  return Object.freeze(Object.assign({
    geometries: reg.geos.size, materials: reg.mats.size, shaderMaterials,
    meshes, points, particles: 0,
  }, extra));
}

/* ════════════════════════════════════════════════════════════════════════
   지오메트리 빌더 (전부 자체 BufferGeometry — 외부 텍스처 없음)
   ════════════════════════════════════════════════════════════════════════ */
// 아래 밑동(width) → 위로 갈수록 taper 만큼 좁아지는 세로 리본. uv.y=0 밑동, 1 끝.
function makeRibbonGeometry(T, spec) {
  const {
    width, height, segX = 1, segY = 8, taper = 0.45, taperPow = 1.0, taperStart = 0,
    bend = 0, waveAmp = 0, waveFreq = 1.0, wavePhase = 0, baseOffsetX = 0, skew = 0,
  } = spec;
  const cols = segX + 1;
  const rows = segY + 1;
  const verts = new Float32Array(rows * cols * 3);
  const uvs = new Float32Array(rows * cols * 2);
  const idx = [];
  let p = 0;
  let q = 0;
  for (let j = 0; j < rows; j += 1) {
    const v = j / segY;
    const tv = taperStart > 0 ? Math.max(0, (v - taperStart) / (1 - taperStart)) : v;
    const w = width * (1 - taper * Math.pow(tv, taperPow));
    for (let i = 0; i < cols; i += 1) {
      const u = i / segX;
      const x = baseOffsetX + (u - 0.5) * w + skew * Math.pow(v, 1.6);
      const y = v * height;
      const z = bend * (u - 0.5) * (u - 0.5) * 4 + waveAmp * Math.sin(v * waveFreq * TAU + wavePhase) * v;
      verts[p] = x; verts[p + 1] = y; verts[p + 2] = z; p += 3;
      uvs[q] = u; uvs[q + 1] = v; q += 2;
    }
  }
  for (let j = 0; j < segY; j += 1) {
    for (let i = 0; i < segX; i += 1) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(verts, 3));
  g.setAttribute('uv', new T.BufferAttribute(uvs, 2));
  const nrm = new Float32Array(rows * cols * 3);
  for (let i = 0; i < rows * cols; i += 1) { nrm[i * 3] = 0; nrm[i * 3 + 1] = 0; nrm[i * 3 + 2] = 1; }
  g.setAttribute('normal', new T.BufferAttribute(nrm, 3));
  g.setIndex(idx);
  return g;
}

// 평면 쿼드 (발밑 바닥 · 후광용). uv 0..1.
function makeQuadGeometry(T, width, height) {
  const hw = width / 2;
  const hh = height / 2;
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array([
    -hw, -hh, 0, hw, -hh, 0, hw, hh, 0, -hw, hh, 0,
  ]), 3));
  g.setAttribute('uv', new T.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

// 등 뒤 오라 레이어: 가운데가 뒤로 휘는(curve) 곡면 쿼드 — 어깨를 감싸듯
function makeBackGeometry(T, width, height, segX, depth) {
  const cols = segX + 1;
  const verts = new Float32Array(cols * 2 * 3);
  const uvs = new Float32Array(cols * 2 * 2);
  const idx = [];
  let p = 0;
  let q = 0;
  for (let j = 0; j < 2; j += 1) {
    const v = j;
    for (let i = 0; i < cols; i += 1) {
      const u = i / segX;
      const cx = (u - 0.5) * 2;
      const x = (u - 0.5) * width;
      const y = v * height;
      const z = -depth * (1 - cx * cx);
      verts[p] = x; verts[p + 1] = y; verts[p + 2] = z; p += 3;
      uvs[q] = u; uvs[q + 1] = v; q += 2;
    }
  }
  for (let i = 0; i < segX; i += 1) {
    const a = i;
    const b = i + 1;
    const c = cols + i;
    const d = cols + i + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(verts, 3));
  g.setAttribute('uv', new T.BufferAttribute(uvs, 2));
  g.setIndex(idx);
  return g;
}

/* ════════════════════════════════════════════════════════════════════════
   엠버 불씨 시스템 (Points · gl_PointSize · 결정론적 시간 함수)
   ════════════════════════════════════════════════════════════════════════ */
function buildEmberSystem(T, cfg, reg) {
  const N = cfg.count;
  const rng = makeRng(cfg.seed);
  const pos = new Float32Array(N * 3);
  const alpha = new Float32Array(N);
  const size = new Float32Array(N);
  const P = {
    phase: new Float32Array(N), speed: new Float32Array(N),
    x0: new Float32Array(N), y0: new Float32Array(N), z0: new Float32Array(N),
    rise: new Float32Array(N), driftX: new Float32Array(N), driftZ: new Float32Array(N),
    wobAmp: new Float32Array(N), wobFreq: new Float32Array(N), wobPhase: new Float32Array(N),
  };
  for (let i = 0; i < N; i += 1) {
    const place = cfg.place(rng, i) || {};
    P.phase[i] = rng();
    P.speed[i] = lerp(cfg.speed[0], cfg.speed[1], rng());
    P.x0[i] = place.x0 || 0;
    P.y0[i] = place.y0 || 0;
    P.z0[i] = place.z0 || 0;
    P.rise[i] = place.rise !== undefined ? place.rise : lerp(cfg.rise[0], cfg.rise[1], rng());
    P.driftX[i] = (rng() * 2 - 1) * cfg.sway;
    P.driftZ[i] = (rng() * 2 - 1) * cfg.sway;
    P.wobAmp[i] = cfg.sway * (0.45 + rng() * 1.1);
    P.wobFreq[i] = 1.1 + rng() * 2.1;
    P.wobPhase[i] = rng() * TAU;
    size[i] = lerp(cfg.size[0], cfg.size[1], rng());
  }
  const geometry = new T.BufferGeometry();
  const posAttr = new T.BufferAttribute(pos, 3);
  const alphaAttr = new T.BufferAttribute(alpha, 1);
  const sizeAttr = new T.BufferAttribute(size, 1);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aAlpha', alphaAttr);
  geometry.setAttribute('aSize', sizeAttr);
  if (cfg.role) geometry.userData = { v46Role: cfg.role };
  reg.geo(geometry);
  const uniforms = {
    uIntensity: { value: cfg.intensity !== undefined ? cfg.intensity : 1 },
    uScale: { value: cfg.pixelScale !== undefined ? cfg.pixelScale : 420 },
    uHot: { value: cfg.hot.slice() },
    uCool: { value: cfg.cool.slice() },
  };
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: EMBER_VS,
    fragmentShader: EMBER_FS,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: T.AdditiveBlending,
  });
  material.isShaderMaterial = true; // Fake/일부 래퍼에서도 식별 가능하게 (three 에선 getter)
  reg.mat(material);
  const points = new T.Points(geometry, material);
  points.name = cfg.name || 'v46_embers';
  points.frustumCulled = false;
  points.renderOrder = 4;

  function update(t) {
    for (let i = 0; i < N; i += 1) {
      const life = fract(t * P.speed[i] + P.phase[i]);
      const w = Math.sin(life * P.wobFreq[i] * TAU + P.wobPhase[i]) * P.wobAmp[i] * life;
      const w2 = Math.cos(life * P.wobFreq[i] * TAU + P.wobPhase[i] * 1.3) * P.wobAmp[i] * life * 0.6;
      pos[i * 3] = P.x0[i] + P.driftX[i] * life + w;
      pos[i * 3 + 1] = P.y0[i] + Math.pow(life, 0.86) * P.rise[i];
      pos[i * 3 + 2] = P.z0[i] + P.driftZ[i] * life + w2;
      alpha[i] = Math.sin(Math.PI * life) * (0.55 + 0.45 * (1 - life));
    }
    posAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
  }
  update(0);
  return { points, geometry, material, uniforms, update, count: N, attrs: { posAttr, alphaAttr, sizeAttr }, arrays: { pos, alpha, size }, P };
}

/* ════════════════════════════════════════════════════════════════════════
   화염 셰이더 재질
   ════════════════════════════════════════════════════════════════════════ */
function makeFlameMaterial(T, { style, seed, palette, opacity, intensity = 1, cut, turb }) {
  const spec = FLAME_STYLE_SPECS[style];
  const isWeapon = style === 'weapon';
  const uniforms = {
    uTime: { value: 0 },
    uIntensity: { value: intensity },
    uSeed: { value: (seed % 997) + 0.37 },
    uCut: { value: cut !== undefined ? cut : spec.cut },
    uSpeed: { value: spec.speed },
    uTurb: { value: turb !== undefined ? turb : spec.turb },
    uStyle: { value: isWeapon ? 1 : 0 },
    uFacing: { value: isWeapon ? 0 : 1 },
    uOpacity: { value: opacity },
    uCore: { value: palette.core.slice() },
    uMid: { value: palette.mid.slice() },
    uDeep: { value: palette.deep.slice() },
  };
  const mat = new T.ShaderMaterial({
    uniforms,
    vertexShader: FLAME_VS,
    fragmentShader: FLAME_FS,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    toneMapped: false,
  });
  mat.isShaderMaterial = true;
  return mat;
}

/* ════════════════════════════════════════════════════════════════════════
   1) 화염 프리셋 빌더 — 횃불 · 화로 · 모닥불 · 무기
   ════════════════════════════════════════════════════════════════════════ */
export function createFlameCore(THREE, opts) {
  assertThree(THREE);
  const o = normalizeFlameOptions(opts);
  const spec = FLAME_STYLE_SPECS[o.style];
  const palette = FLAME_COLOR_PRESETS[o.colorPreset];
  const seed = o.seed !== null ? o.seed : spec.defaultSeed;
  const reg = makeRegistry();
  const group = new THREE.Group();
  group.name = 'v46_flame_' + o.style;
  group.scale.set(o.scale, o.scale, o.scale);
  const uniformsList = [];
  const cards = [];
  let edgeMesh = null;
  let wispMesh = null;
  let tipMesh = null;

  if (o.style !== 'weapon') {
    // 교차 리본(2~4장) — 하나의 지오메트리·재질 공유(드로우콜 절약)
    const geo = reg.geo(makeRibbonGeometry(THREE, {
      width: spec.width, height: spec.height, segX: 1, segY: spec.segY,
      taper: spec.taper, taperPow: spec.taperPow, bend: spec.bend,
    }));
    geo.userData = { v46Role: 'flame_card', style: o.style };
    const mat = reg.mat(makeFlameMaterial(THREE, { style: o.style, seed, palette, opacity: spec.opacity }));
    uniformsList.push(mat.uniforms);
    for (let i = 0; i < spec.cardAngles.length; i += 1) {
      const m = new THREE.Mesh(geo, mat);
      m.name = 'v46_flame_card_' + i;
      const ang = spec.cardAngles[i] * DEG;
      // 카드가 한 축에서 모두 교차해 밝은 세로 줄이 생기지 않도록 법선 방향으로 살짝 엇갈리게
      const off = (i - (spec.cardAngles.length - 1) / 2) * 0.045;
      m.rotation.y = ang;
      m.position.set(Math.sin(ang) * off, 0, Math.cos(ang) * off);
      m.renderOrder = 1;
      m.frustumCulled = false;
      m.userData = { v46Role: 'flame_card', style: o.style };
      group.add(m);
      cards.push(m);
    }
  } else {
    // 무기: 십자 막대기·굵은 링 금지 — 칼날 평면(XY) 위 얇은 리본만
    const edgeGeo = reg.geo(makeRibbonGeometry(THREE, {
      width: spec.edgeWidth, height: spec.edgeHeight, segX: 1, segY: spec.segY,
      taper: spec.edgeTaper, taperPow: 1.25, bend: 0.0,
      waveAmp: 0.022, waveFreq: 1.5, wavePhase: 0.4, baseOffsetX: spec.bladeHalfWidth + 0.02,
    }));
    edgeGeo.userData = { v46Role: 'weapon_edge_ribbon', width: spec.edgeWidth, height: spec.edgeHeight };
    const edgeMat = reg.mat(makeFlameMaterial(THREE, { style: 'weapon', seed, palette, opacity: spec.opacity }));
    uniformsList.push(edgeMat.uniforms);
    edgeMesh = new THREE.Mesh(edgeGeo, edgeMat);
    edgeMesh.name = 'v46_weapon_edge_ribbon';
    edgeMesh.position.y = 0.02;
    edgeMesh.renderOrder = 1;
    edgeMesh.frustumCulled = false;
    edgeMesh.userData = { v46Role: 'weapon_edge_ribbon' };
    group.add(edgeMesh);

    // 반대쪽 엣지를 스치는 가는 윗불결 — 같은 칼날 평면(교차 아님)
    const wispGeo = reg.geo(makeRibbonGeometry(THREE, {
      width: spec.wispWidth, height: spec.wispHeight, segX: 1, segY: spec.segY,
      taper: 0.60, taperPow: 1.30, bend: 0.0,
      waveAmp: 0.018, waveFreq: 1.9, wavePhase: 2.1, baseOffsetX: spec.bladeHalfWidth + 0.045,
    }));
    wispGeo.userData = { v46Role: 'weapon_edge_wisp', width: spec.wispWidth, height: spec.wispHeight };
    const wispMat = reg.mat(makeFlameMaterial(THREE, { style: 'weapon', seed: (seed + 131) >>> 0, palette, opacity: spec.opacity * 0.62 }));
    uniformsList.push(wispMat.uniforms);
    wispMesh = new THREE.Mesh(wispGeo, wispMat);
    wispMesh.name = 'v46_weapon_edge_wisp';
    wispMesh.position.y = 0.05;
    wispMesh.renderOrder = 1;
    wispMesh.frustumCulled = false;
    wispMesh.userData = { v46Role: 'weapon_edge_wisp' };
    group.add(wispMesh);

    // 칼끝 불꽃 리본 1장 — 칼날 평면 위, 칼끝에서 위로 일렁
    const tipGeo = reg.geo(makeRibbonGeometry(THREE, {
      width: spec.tipWidth, height: spec.tipHeight, segX: 1, segY: 8,
      taper: 0.94, taperPow: 1.15, taperStart: 0.32, bend: 0.0,
      waveAmp: 0.032, waveFreq: 1.6, wavePhase: 1.1, skew: 0.055,
    }));
    tipGeo.userData = { v46Role: 'weapon_tip_ribbon', width: spec.tipWidth, height: spec.tipHeight };
    const tipMat = reg.mat(makeFlameMaterial(THREE, { style: 'weapon', seed: (seed + 271) >>> 0, palette, opacity: spec.opacity, cut: 1.00, turb: 1.28 }));
    uniformsList.push(tipMat.uniforms);
    tipMesh = new THREE.Mesh(tipGeo, tipMat);
    tipMesh.name = 'v46_weapon_tip_ribbon';
    tipMesh.position.y = spec.bladeLength - 0.04;
    tipMesh.renderOrder = 1;
    tipMesh.frustumCulled = false;
    tipMesh.userData = { v46Role: 'weapon_tip_ribbon' };
    group.add(tipMesh);
  }

  // 엠버 불씨 (Points)
  const emberCfg = {
    count: spec.embers,
    seed: (seed ^ 0x9e3779b9) >>> 0,
    speed: spec.emberSpeed,
    size: spec.emberSize,
    rise: spec.emberRise,
    sway: spec.emberSway,
    hot: palette.core,
    cool: palette.ember,
    role: 'flame_embers',
    name: 'v46_flame_embers_' + o.style,
    place: o.style === 'weapon'
      ? (rng) => ({
        x0: spec.bladeHalfWidth + (rng() * 2 - 1) * 0.014,
        y0: lerp(spec.emberYRange[0], spec.emberYRange[1], rng()),
        z0: (rng() * 2 - 1) * 0.02,
      })
      : (rng) => {
        const ang = rng() * TAU;
        const rad = spec.emberRadius * (0.35 + 0.65 * Math.sqrt(rng()));
        return { x0: Math.cos(ang) * rad, y0: spec.emberY0, z0: Math.sin(ang) * rad };
      },
  };
  const embers = buildEmberSystem(THREE, emberCfg, reg);
  embers.uniforms.uScale.value = 420 * o.scale;
  group.add(embers.points);

  const disposer = makeDisposer(group, reg);
  const state = { intensity: 1, time: 0 };
  const stats = countStats(group, reg, {
    particles: embers.count,
    cards: cards.length,
    crossedCards: cards.length,
    ribbons: o.style === 'weapon' ? 3 : 0,
    rings: 0,
  });

  const handle = {
    kind: 'flame', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    style: o.style, colorPreset: o.colorPreset, scale: o.scale, seed,
    group,
    parts: { cards, edge: edgeMesh, wisp: wispMesh, tip: tipMesh, embers: embers.points },
    materials: { flame: cards.length ? cards[0].material : edgeMesh.material, embers: embers.material },
    uniforms: uniformsList,
    stats,
    getIntensity() { return state.intensity; },
    update(t) {
      if (disposer.isDisposed() || !isFiniteNum(t) || t < 0) return;
      state.time = t;
      for (let i = 0; i < uniformsList.length; i += 1) uniformsList[i].uTime.value = t;
      embers.update(t);
    },
    setIntensity(v) {
      if (disposer.isDisposed() || !isFiniteNum(v)) return state.intensity;
      state.intensity = clamp(v, SET_INTENSITY_RANGE[0], SET_INTENSITY_RANGE[1]);
      for (let i = 0; i < uniformsList.length; i += 1) uniformsList[i].uIntensity.value = state.intensity;
      embers.uniforms.uIntensity.value = state.intensity;
      return state.intensity;
    },
    setViewportHeight(px) {
      if (disposer.isDisposed() || !isFiniteNum(px) || px <= 0) return;
      embers.uniforms.uScale.value = px * 0.5 * o.scale;
    },
    dispose: disposer.dispose,
    isDisposed: disposer.isDisposed,
  };
  return handle;
}

/* ════════════════════════════════════════════════════════════════════════
   2) 절제된 오라 빌더 — 5종 원소 · 3종 타깃
   ════════════════════════════════════════════════════════════════════════ */
function makeAuraUniforms(pal, seed, intensity, normal) {
  return {
    uTime: { value: 0 },
    uIntensity: { value: intensity },
    uSeed: { value: (seed % 997) + 0.19 },
    uOpacity: { value: 1 },
    uSpin: { value: 0.35 },
    uSeg: { value: 14 },
    uWave: { value: 0.5 },
    uSoft: { value: 1 },
    uNormal: { value: normal ? 1 : 0 },
    uCore: { value: pal.core.slice() },
    uMid: { value: pal.mid.slice() },
    uDeep: { value: pal.deep.slice() },
    uRim: { value: (pal.rim || pal.mid).slice() },
  };
}

function makeAuraMaterial(T, kind, uniforms) {
  const src = kind === 'ground' ? GROUND_FS : kind === 'back' ? BACK_FS : HALO_FS;
  const normal = uniforms.uNormal.value > 0.5;
  const mat = new T.ShaderMaterial({
    uniforms,
    vertexShader: AURA_VS, // uv → vUv 공통 (투영행렬 포함)
    fragmentShader: src,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: normal ? T.NormalBlending : T.AdditiveBlending,
    side: T.DoubleSide,
    toneMapped: false,
  });
  mat.isShaderMaterial = true;
  return mat;
}

export function createAuraEffect(THREE, opts) {
  assertThree(THREE);
  const o = normalizeAuraOptions(opts);
  const pal = AURA_ELEMENTS[o.element];
  const seed = o.seed !== null ? o.seed : pal.defaultSeed;
  const normal = pal.mode === 'normal';
  const reg = makeRegistry();
  const group = new THREE.Group();
  group.name = 'v46_aura_' + o.element + '_' + o.target;
  const uniformsList = [];
  const parts = { ground: null, back: null, halo: null, crystals: null, motes: null };
  const crystals = [];
  let crystalState = null;

  const wantGround = o.target === 'ground' || o.target === 'character';
  const wantBack = o.target === 'shoulder' || o.target === 'character';

  // ① 발밑 바닥 룬/연기 링 (가운데 구멍 — 발 영역을 덮지 않음)
  if (wantGround) {
    const L = AURA_LAYOUT;
    const geo = reg.geo(makeQuadGeometry(THREE, L.groundPlaneSize, L.groundPlaneSize));
    geo.userData = { v46Role: 'aura_ground_ring', element: o.element };
    const u = makeAuraUniforms(pal, seed, o.intensity, normal);
    u.uSpin.value = pal.ring.spin;
    u.uSeg.value = pal.ring.seg;
    u.uWave.value = pal.ring.wave;
    u.uOpacity.value = pal.ring.alpha;
    const mat = reg.mat(makeAuraMaterial(THREE, 'ground', u));
    uniformsList.push(u);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'v46_aura_ground_ring';
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = L.groundY;
    mesh.renderOrder = 2;
    mesh.frustumCulled = false;
    mesh.userData = { v46Role: 'aura_ground_ring', element: o.element };
    group.add(mesh);
    parts.ground = mesh;
  }

  // ② 등 뒤/어깨 뒤 노이즈 오라 레이어 (z- · depthTest 로 실루엣 뒤에 가려짐)
  if (wantBack) {
    const L = AURA_LAYOUT;
    const shoulderOnly = o.target === 'shoulder';
    const w = shoulderOnly ? L.shoulderWidth : L.backWidth;
    const h = shoulderOnly ? L.shoulderHeight : L.backHeight;
    const y = shoulderOnly ? L.shoulderY : L.backY;
    const geo = reg.geo(makeBackGeometry(THREE, w, h, 6, L.backDepth));
    geo.userData = { v46Role: 'aura_back_layer', element: o.element, width: w, height: h };
    const u = makeAuraUniforms(pal, (seed + 53) >>> 0, o.intensity, normal);
    u.uSoft.value = pal.back.soft;
    u.uOpacity.value = pal.back.alpha;
    const mat = reg.mat(makeAuraMaterial(THREE, 'back', u));
    uniformsList.push(u);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'v46_aura_back_layer';
    mesh.position.set(0, y, L.backZ);
    mesh.renderOrder = 1;
    mesh.frustumCulled = false;
    mesh.userData = { v46Role: 'aura_back_layer', element: o.element };
    group.add(mesh);
    parts.back = mesh;
  }

  // ③ 성스러움 — 뒤통수/어깨 뒤 은은한 금빛 빛무리(후광)
  if (pal.halo && o.target !== 'ground') {
    const L = AURA_LAYOUT;
    const geo = reg.geo(makeQuadGeometry(THREE, L.haloSize, L.haloSize));
    geo.userData = { v46Role: 'aura_halo', element: o.element };
    const u = makeAuraUniforms(pal, (seed + 97) >>> 0, o.intensity, false);
    u.uOpacity.value = 0.62;
    const mat = reg.mat(makeAuraMaterial(THREE, 'halo', u));
    uniformsList.push(u);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'v46_aura_halo';
    mesh.position.set(0, L.haloY, L.haloZ);
    mesh.renderOrder = 3;
    mesh.frustumCulled = false;
    mesh.userData = { v46Role: 'aura_halo', element: o.element };
    group.add(mesh);
    parts.halo = mesh;
  }

  // ④ 냉기 — 얼음 결정(Octahedron) 6개 · 발밑 링 위 가장자리 (얼굴·몸통 가림 없음)
  if (pal.crystals > 0 && o.target !== 'shoulder') {
    const L = AURA_LAYOUT;
    const cGeo = reg.geo(new THREE.OctahedronGeometry(0.05, 0));
    cGeo.userData = { v46Role: 'aura_ice_crystal', element: o.element };
    const cMat = reg.mat(new THREE.MeshBasicMaterial({ color: 0xcdeeff, transparent: true, opacity: 0.86, depthWrite: false }));
    cMat.isMeshBasicMaterial = true;
    const rng = makeRng((seed ^ 0x51ed270b) >>> 0);
    crystalState = [];
    const N = pal.crystals;
    for (let i = 0; i < N; i += 1) {
      const ang = (i / N) * TAU + (rng() - 0.5) * 0.5 + 0.4;
      // 정면(+z) 한가운데는 비워 실루엣 앞을 가리지 않는다
      const rad = lerp(L.crystalRingInner, L.crystalRingOuter, rng());
      const baseY = L.crystalY + rng() * 0.16;
      const m = new THREE.Mesh(cGeo, cMat);
      m.name = 'v46_aura_ice_crystal_' + i;
      m.position.set(Math.cos(ang) * rad, baseY, Math.sin(ang) * rad);
      m.rotation.y = rng() * TAU;
      const s = 0.8 + rng() * 0.7;
      m.scale.set(s, s * (1.6 + rng() * 0.8), s);
      m.renderOrder = 3;
      m.userData = { v46Role: 'aura_ice_crystal', element: o.element };
      group.add(m);
      crystals.push(m);
      crystalState.push({ baseY, phase: rng() * TAU, bob: 0.035 + rng() * 0.03, rot: (rng() < 0.5 ? -1 : 1) * (0.5 + rng() * 0.8), s });
    }
    parts.crystals = crystals;
  }

  // ⑤ 피어오르는 작은 빛입자(모트) — 불씨·서리 가루·비전 티끌·암흑 연기·성광
  {
    const m = pal.motes;
    const rngS = makeRng((seed ^ 0x2545f491) >>> 0);
    const shoulderOnly = o.target === 'shoulder';
    const cfg = {
      count: m.count,
      seed: (seed ^ 0x6c8e9cf5) >>> 0,
      speed: m.speed,
      size: m.size,
      rise: shoulderOnly ? [0.25, 0.55] : m.rise,
      sway: shoulderOnly ? 0.08 : 0.16,
      hot: m.hot, cool: m.cool,
      intensity: o.intensity,
      role: 'aura_motes',
      name: 'v46_aura_motes_' + o.element,
      place: shoulderOnly
        ? (rng) => ({
          x0: (rng() * 2 - 1) * 0.55,
          y0: 1.15 + rng() * 0.75,
          z0: -0.34 - rng() * 0.22,
        })
        : (rng) => {
          const ang = rng() * TAU;
          const rad = 0.55 + rng() * 0.45;
          return { x0: Math.cos(ang) * rad, y0: 0.05 + rng() * 0.12, z0: Math.sin(ang) * rad };
        },
    };
    const motes = buildEmberSystem(THREE, cfg, reg);
    motes.uniforms.uScale.value = 420;
    group.add(motes.points);
    parts.motes = motes.points;
    parts._motesSys = motes;
  }

  const disposer = makeDisposer(group, reg);
  const state = { intensity: o.intensity, time: 0 };
  const stats = countStats(group, reg, {
    particles: parts._motesSys ? parts._motesSys.count : 0,
    crystals: crystals.length,
    layers: (parts.ground ? 1 : 0) + (parts.back ? 1 : 0) + (parts.halo ? 1 : 0),
  });

  const handle = {
    kind: 'aura', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    element: o.element, target: o.target, seed,
    group, parts,
    materials: {
      ground: parts.ground ? parts.ground.material : null,
      back: parts.back ? parts.back.material : null,
      halo: parts.halo ? parts.halo.material : null,
      motes: parts._motesSys ? parts._motesSys.material : null,
      crystal: crystals.length ? crystals[0].material : null,
    },
    uniforms: uniformsList,
    stats,
    getIntensity() { return state.intensity; },
    update(t) {
      if (disposer.isDisposed() || !isFiniteNum(t) || t < 0) return;
      state.time = t;
      for (let i = 0; i < uniformsList.length; i += 1) uniformsList[i].uTime.value = t;
      if (parts._motesSys) parts._motesSys.update(t);
      if (crystalState) {
        for (let i = 0; i < crystals.length; i += 1) {
          const c = crystals[i];
          const cs = crystalState[i];
          c.position.y = cs.baseY + Math.sin(t * 1.15 + cs.phase) * cs.bob;
          c.rotation.y = t * cs.rot + cs.phase;
          const k = 1 + 0.06 * Math.sin(t * 1.9 + cs.phase * 1.7);
          c.scale.set(cs.s * k, cs.s * (1.6 + 0.25 * Math.sin(cs.phase)) * k, cs.s * k);
        }
      }
    },
    setIntensity(v) {
      if (disposer.isDisposed() || !isFiniteNum(v)) return state.intensity;
      state.intensity = clamp(v, SET_INTENSITY_RANGE[0], SET_INTENSITY_RANGE[1]);
      for (let i = 0; i < uniformsList.length; i += 1) {
        // 후광·바닥·등 뒤의 상대 알파는 유지하고 세기(uIntensity)만 조절
        if (uniformsList[i].uIntensity) uniformsList[i].uIntensity.value = state.intensity;
      }
      if (parts._motesSys) parts._motesSys.uniforms.uIntensity.value = state.intensity;
      return state.intensity;
    },
    setViewportHeight(px) {
      if (disposer.isDisposed() || !isFiniteNum(px) || px <= 0) return;
      if (parts._motesSys) parts._motesSys.uniforms.uScale.value = px * 0.5;
    },
    dispose: disposer.dispose,
    isDisposed: disposer.isDisposed,
  };
  return handle;
}

export default {
  MODULE_ID, MODULE_VERSION,
  FLAME_STYLES, FLAME_COLOR_PRESETS, FLAME_STYLE_SPECS, FLAME_SCALE_RANGE,
  AURA_ELEMENTS, AURA_TARGETS, AURA_LAYOUT, AURA_INTENSITY_RANGE, SET_INTENSITY_RANGE,
  SHADER_SOURCES, normalizeFlameOptions, normalizeAuraOptions,
  createFlameCore, createAuraEffect,
};
