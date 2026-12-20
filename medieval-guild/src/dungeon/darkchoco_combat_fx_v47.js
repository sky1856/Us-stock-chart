// darkchoco_combat_fx_v47.js — 《다크 솔트》 다크초코 3D 엔진 v4.7 「무기 궤적 · 타격 스파크 · 바닥 데칼 · 카메라 쉐이크」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 지시: "공부한거 다꺼내" · "다반영" · 《템빨》 무기 격돌 스파크 레퍼런스(IMG_3571)
//
// 본편(dungeon3d.js · index.html) 무수정 · THREE 를 인자로 주입받는(import 없음) 독립 통합 모듈.
// 외부 텍스처 의존 0(전부 GLSL + 절차 버퍼) · Three.js r147 호환 · 결정론(Math.random 없음) · DOM 없음.
//
//  ■ ① createWeaponTrail(THREE, opts) — 무기 끝단(tip) · 손잡이(base) 2점 궤적 리본
//    · 매 프레임 push(tip, base, t) / update(t, tip, base) 로 월드 좌표를 링 버퍼(capacity)에 기록.
//    · push 와 별개로 마지막 유효 업데이트 시각(lastUpdateTime)을 유지 — 시간 역행 update(t) 는 거부해
//      만료된 궤적이 재활성되지 않는다(기준 초기화는 명시적 clear() 에서만).
//    · 윈도우(windowSec) 안의 샘플을 Catmull-Rom 으로 리샘플해 삼각 스트립 버퍼를 제자리 갱신(zero-alloc).
//    · 5종 색 프리셋: 'steel' 은백 · 'flame' 화염 · 'emerald' 초록검기 · 'arcane' 보라 · 'holy' 금빛.
//    · 꼬리(끝단)로 갈수록 알파(pow(s, alphaPow))와 기하 너비(pow(s, taperPow))가 함께 뾰족하게 수렴.
//    · AdditiveBlending · depthWrite:false · DoubleSide · frustumCulled:false · renderOrder 992.
//
//  ■ ② createImpactSparkPool(THREE, opts) — 격돌 스파크 폭발 풀(레퍼런스 IMG_3571)
//    · 중심 백청색 섬광 코어(카메라 페이싱 빌보드 · 방사 광선 12~16갈래)
//      + 방사형 금빛 스파크 선분 12~16개(카메라 페이싱 쿼드 선분 · 중력·감쇠·스트리크)
//      + 팽창 충격파 링(카메라 페이싱 빌보드 · 이중 링)
//    · maxBursts 슬롯 링 풀 — fire(position, { power, normal, time }) 즉시 발사 · 최고참 슬롯 덮어쓰기.
//    · update(t) 는 타이핑 배열 제자리 갱신만 수행(zero-alloc) · 활성/소멸 슬롯 알파 0 처리.
//    · 드로우콜 3(코어 1 + 링 1 + 스파크 1) · 팔레트 6종('gold' 기본 · 'flame' · 'frost' · 'arcane' · 'verdant' · 'holy').
//
//  ■ ③ createGroundDecalPool(THREE, opts) — 바닥 데칼 풀(1드로우콜 · 링 버퍼)
//    · 5종: 'scorch' 그을음 · 'crack' 갈라진 균열 · 'frost' 빙결 · 'poison' 독 웅덩이 · 'holy' 신성 문양.
//    · capacity 슬롯 × 쿼드 1장을 단일 BufferGeometry 로 묶고, 셰이더가 aType 으로 절차 패턴을 그린다.
//    · polygonOffset(-4/-4) + depthWrite:false 로 지면 겹침(z-fighting) 방지.
//    · 페이드아웃은 프래그먼트 셰이더가 (uTime - aBirth) / aLife 로 계산 → update(t) 는 유니폼 1개만 갱신.
//
//  ■ ④ createCameraRigFX(opts) + createVignetteOverlay(THREE, opts)
//    · createCameraRigFX — 트라우마 기반 감쇠 카메라 미세 흔들림(x·y 오프셋 m, roll rad) + 피격/위기용
//      화면 테두리 붉은 비네팅 intensity(0..1) 출력. THREE 불필요(순수 수치) · 결정론 다중 사인 노이즈.
//      addTrauma(v) · setVignette(v) · pulseVignette(v) · update(dt) · getShake(out) · getVignette() · sample(out).
//    · createVignetteOverlay — 화면 전체 클립공간 쿼드 GLSL. update(rig) 또는 update(number) 로 intensity 반영.
//
//  · 자원 해제: 모든 핸들은 disposer 레지스트리(Set)로 geometry·material 을 각 1회만 해제(멱등).
//    단위별 try/catch 예외 격리 후 항상 동일한 동결 보고서({disposed, geometries, materials, errors}) 보존·반환,
//    group 비움 + 부모 씬(parent) 분리까지 핸들이 책임진다.
//  · 입력 검증: 생성 옵션은 fail-closed(알 수 없는 키·범위 밖 값 → 예외), 런타임 입력은 무시/거부(예외 없음).
//  · 검증: qa/test_darkchoco_combat_fx_v47.js (Node · 실제 r147 three.min.js)
//          qa/combat_fx_v47_preview.html + qa/smoke_darkchoco_combat_fx_v47.py (Playwright WebGL2 1920×1080 1컷)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_combat_fx_v47';
export const MODULE_VERSION = '47.0.0';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const fract = (x) => x - Math.floor(x);
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isVec3Like = (v) => !!v && typeof v === 'object' && isFiniteNum(v.x) && isFiniteNum(v.y) && isFiniteNum(v.z);
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
// e0 < e1 기준(0→1). 구간 밖은 0/1 로 포화.
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export const SEED_RANGE = Object.freeze([0, 4294967295]);

/* ════════════════════════════════════════════════════════════════════════
   0. 공개 규격 — 무기 궤적(Weapon Trail)
   ════════════════════════════════════════════════════════════════════════ */
export const TRAIL_PRESETS = Object.freeze({
  // 은백 — 강철 검기 (전사 기본 검)
  steel: Object.freeze({
    ko: '은백 철검', key: '#dfeaff',
    core: Object.freeze([1.00, 0.99, 0.96]),
    mid: Object.freeze([0.58, 0.78, 1.00]),
    edge: Object.freeze([0.20, 0.34, 0.66]),
    intensity: 1.35,
  }),
  // 화염 — 붉은 주황 검기
  flame: Object.freeze({
    ko: '화염 검기', key: '#ff8a3d',
    core: Object.freeze([1.00, 0.94, 0.74]),
    mid: Object.freeze([1.00, 0.38, 0.06]),
    edge: Object.freeze([0.55, 0.045, 0.008]),
    intensity: 1.45,
  }),
  // 초록검기 — 《템빨》 레퍼런스의 연녹빛 백색 검기 궤적
  emerald: Object.freeze({
    ko: '초록검기', key: '#8dffb0',
    core: Object.freeze([0.90, 1.00, 0.90]),
    mid: Object.freeze([0.08, 0.92, 0.32]),
    edge: Object.freeze([0.010, 0.30, 0.09]),
    intensity: 1.40,
  }),
  // 비전 — 보라 마력 검기
  arcane: Object.freeze({
    ko: '비전 검기', key: '#a88cff',
    core: Object.freeze([0.95, 0.89, 1.00]),
    mid: Object.freeze([0.46, 0.18, 1.00]),
    edge: Object.freeze([0.13, 0.020, 0.55]),
    intensity: 1.40,
  }),
  // 신성 — 금빛 성스러운 검기
  holy: Object.freeze({
    ko: '신성 검기', key: '#ffcf5c',
    core: Object.freeze([1.00, 0.98, 0.84]),
    mid: Object.freeze([1.00, 0.70, 0.14]),
    edge: Object.freeze([0.55, 0.26, 0.030]),
    intensity: 1.45,
  }),
});
export const TRAIL_PRESET_KEYS = Object.freeze(Object.keys(TRAIL_PRESETS));
export const TRAIL_DEFAULTS = Object.freeze({
  preset: 'steel',
  capacity: 24,        // 링 버퍼 샘플 슬롯 수
  segments: 28,        // 리본 스트립 분할 수(정점 2*(segments+1))
  windowSec: 0.16,     // 궤적 기억 시간(초)
  taperPow: 1.7,       // 기하 너비 테이퍼(s^taperPow → 꼬리에서 0)
  alphaPow: 1.9,       // 알파 테이퍼(s^alphaPow → 꼬리에서 0)
  intensity: 1.0,      // 프리셋 intensity 에 곱하는 배율
  seed: 4701,
});
export const TRAIL_CAPACITY_RANGE = Object.freeze([4, 96]);
export const TRAIL_SEGMENTS_RANGE = Object.freeze([4, 64]);
export const TRAIL_WINDOW_RANGE = Object.freeze([0.02, 1.0]);
export const TRAIL_TAPER_RANGE = Object.freeze([0.5, 4.0]);
export const TRAIL_INTENSITY_RANGE = Object.freeze([0.25, 3.0]); // 생성 옵션 허용 범위
export const TRAIL_SET_INTENSITY_RANGE = Object.freeze([0.0, 4.0]); // setIntensity 클램프 범위

/* ════════════════════════════════════════════════════════════════════════
   1. 공개 규격 — 격돌 스파크(Impact Spark Pool)
   ════════════════════════════════════════════════════════════════════════ */
export const IMPACT_PALETTES = Object.freeze({
  // 기본 — IMG_3571: 백청색 섬광 코어 + 금빛 방사 스파크 + 금빛 충격파 링
  gold: Object.freeze({
    ko: '금빛 격돌', key: '#ffd27a',
    core: Object.freeze([0.86, 0.95, 1.00]),      // 백청색 섬광 코어
    glow: Object.freeze([0.36, 0.68, 1.00]),      // 푸른빛 후광
    ray: Object.freeze([1.00, 0.74, 0.22]),       // 금빛 방사 광선
    sparkHot: Object.freeze([1.00, 0.80, 0.38]),  // 스파크 머리 밝은 금빛
    sparkMid: Object.freeze([1.00, 0.62, 0.10]),  // 금빛 몸통
    sparkTail: Object.freeze([0.86, 0.24, 0.02]), // 주황 꼬리
    ring: Object.freeze([1.00, 0.72, 0.22]),      // 팽창 링
    ringHot: Object.freeze([1.00, 0.88, 0.44]),   // 링 밝은 심
  }),
  flame: Object.freeze({
    ko: '화염 폭발', key: '#ff7a2a',
    core: Object.freeze([1.00, 0.94, 0.78]),
    glow: Object.freeze([1.00, 0.42, 0.10]),
    ray: Object.freeze([1.00, 0.62, 0.20]),
    sparkHot: Object.freeze([1.00, 0.96, 0.80]),
    sparkMid: Object.freeze([1.00, 0.56, 0.14]),
    sparkTail: Object.freeze([0.70, 0.12, 0.02]),
    ring: Object.freeze([1.00, 0.55, 0.20]),
    ringHot: Object.freeze([1.00, 0.92, 0.74]),
  }),
  frost: Object.freeze({
    ko: '냉기 파열', key: '#7fd0ff',
    core: Object.freeze([0.92, 0.99, 1.00]),
    glow: Object.freeze([0.30, 0.68, 1.00]),
    ray: Object.freeze([0.72, 0.92, 1.00]),
    sparkHot: Object.freeze([0.96, 1.00, 1.00]),
    sparkMid: Object.freeze([0.50, 0.84, 1.00]),
    sparkTail: Object.freeze([0.10, 0.34, 0.78]),
    ring: Object.freeze([0.62, 0.90, 1.00]),
    ringHot: Object.freeze([0.96, 1.00, 1.00]),
  }),
  arcane: Object.freeze({
    ko: '비전 파열', key: '#a070ff',
    core: Object.freeze([0.94, 0.90, 1.00]),
    glow: Object.freeze([0.52, 0.30, 1.00]),
    ray: Object.freeze([0.78, 0.56, 1.00]),
    sparkHot: Object.freeze([0.98, 0.94, 1.00]),
    sparkMid: Object.freeze([0.66, 0.42, 1.00]),
    sparkTail: Object.freeze([0.24, 0.08, 0.62]),
    ring: Object.freeze([0.72, 0.52, 1.00]),
    ringHot: Object.freeze([0.96, 0.92, 1.00]),
  }),
  verdant: Object.freeze({
    ko: '초록 검기 폭발', key: '#7dffa8',
    core: Object.freeze([0.92, 1.00, 0.92]),
    glow: Object.freeze([0.28, 0.86, 0.44]),
    ray: Object.freeze([0.62, 1.00, 0.72]),
    sparkHot: Object.freeze([0.96, 1.00, 0.94]),
    sparkMid: Object.freeze([0.42, 0.95, 0.55]),
    sparkTail: Object.freeze([0.05, 0.42, 0.18]),
    ring: Object.freeze([0.52, 1.00, 0.66]),
    ringHot: Object.freeze([0.94, 1.00, 0.94]),
  }),
  holy: Object.freeze({
    ko: '신성 폭발', key: '#ffd866',
    core: Object.freeze([1.00, 0.99, 0.88]),
    glow: Object.freeze([1.00, 0.78, 0.30]),
    ray: Object.freeze([1.00, 0.88, 0.48]),
    sparkHot: Object.freeze([1.00, 0.99, 0.88]),
    sparkMid: Object.freeze([1.00, 0.80, 0.34]),
    sparkTail: Object.freeze([0.62, 0.36, 0.05]),
    ring: Object.freeze([1.00, 0.86, 0.46]),
    ringHot: Object.freeze([1.00, 0.99, 0.90]),
  }),
});
export const IMPACT_PALETTE_KEYS = Object.freeze(Object.keys(IMPACT_PALETTES));
export const IMPACT_DEFAULTS = Object.freeze({
  palette: 'gold',
  maxBursts: 8,        // 동시 폭발 슬롯 수
  sparkCount: 14,      // 방사 스파크 선분 수(12~16)
  life: 0.44,          // 폭발 수명(초)
  coreSize: 0.62,      // 섬광 코어 빌보드 반지름(m)
  ringRadius: 1.15,    // 충격파 링 최대 반지름(m)
  sparkSpeed: 5.8,     // 스파크 초기 속도(m/s)
  streakSec: 0.036,    // 스파크 잔상 길이(속도 × 초)
  sparkWidth: 1.6,     // 스파크 반폭(px, 1920 기준)
  gravity: 4.2,        // 중력(m/s²)
  drag: 3.4,           // 공기 감쇠(1/s)
  intensity: 1.0,
  seed: 4702,
});
export const SPARK_COUNT_RANGE = Object.freeze([12, 16]);
export const MAX_BURSTS_RANGE = Object.freeze([1, 24]);
export const IMPACT_LIFE_RANGE = Object.freeze([0.12, 3.0]);
export const IMPACT_POWER_RANGE = Object.freeze([0.25, 4.0]);
export const IMPACT_INTENSITY_RANGE = Object.freeze([0.25, 3.0]);
export const IMPACT_SET_INTENSITY_RANGE = Object.freeze([0.0, 4.0]);

/* ════════════════════════════════════════════════════════════════════════
   2. 공개 규격 — 바닥 데칼(Ground Decal Pool)
   ════════════════════════════════════════════════════════════════════════ */
export const DECAL_TYPES = Object.freeze(['scorch', 'crack', 'frost', 'poison', 'holy']);
export const DECAL_TYPE_INDEX = Object.freeze({ scorch: 0, crack: 1, frost: 2, poison: 3, holy: 4 });
export const DECAL_DEFAULTS = Object.freeze({
  capacity: 24,        // 데칼 슬롯 수
  groundY: 0.02,       // 기본 지면 높이(m)
  radius: 0.9,         // 기본 반지름(m)
  life: 9.0,           // 기본 수명(초 · 서서히 페이드)
  strength: 1.0,       // 기본 불투명 배율
  fadeStart: 0.62,     // 수명 진행률 중 페이드아웃 시작 지점
  seed: 4703,
});
export const DECAL_CAPACITY_RANGE = Object.freeze([1, 96]);
export const DECAL_RADIUS_RANGE = Object.freeze([0.25, 8.0]);
export const DECAL_LIFE_RANGE = Object.freeze([0.5, 120.0]);
export const DECAL_STRENGTH_RANGE = Object.freeze([0.0, 1.5]);
export const DECAL_FADE_START_RANGE = Object.freeze([0.10, 0.95]);
const DECAL_CORNER_X = Object.freeze([-1, -1, 1, 1]);
const DECAL_CORNER_Z = Object.freeze([-1, 1, 1, -1]);
const DECAL_SPAWN_KEYS = Object.freeze(['radius', 'rotation', 'life', 'strength', 'seed', 'time']);

/* ════════════════════════════════════════════════════════════════════════
   3. 공개 규격 — 카메라 쉐이크 · 붉은 비네팅(Camera Rig FX + Vignette)
   ════════════════════════════════════════════════════════════════════════ */
export const CAMERA_FX_DEFAULTS = Object.freeze({
  traumaDecay: 1.6,     // 트라우마 감쇠(1/s · 선형)
  maxOffsetX: 0.085,    // 최대 좌우 흔들림(m)
  maxOffsetY: 0.060,    // 최대 상하 흔들림(m)
  maxRoll: 0.014,       // 최대 롤(rad ≈ 0.8°)
  freqX: 31.0,          // 흔들림 주파수(rad/s)
  freqY: 37.0,
  freqRoll: 23.0,
  vignetteDecay: 2.8,   // 피격 비네팅 펄스 감쇠(1/s · 선형)
  maxVignette: 1.0,     // 출력 상한
  intensity: 1.0,       // 흔들림 배율
  seed: 4704,
});
export const VIGNETTE_DEFAULTS = Object.freeze({
  color: Object.freeze([0.55, 0.015, 0.010]),  // 테두리 짙은 붉은색
  hot: Object.freeze([1.00, 0.10, 0.05]),      // 모서리 밝은 붉은빛
  maxAlpha: 0.90,
  inner: 0.48,   // 비네팅 시작 반지름(화면 중앙=0, 모서리≈1.2)
  outer: 1.08,
  seed: 4705,
});

/* ════════════════════════════════════════════════════════════════════════
   결정론 유틸 (Math.random 금지 · 시드 LCG)
   ════════════════════════════════════════════════════════════════════════ */
function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function () {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ════════════════════════════════════════════════════════════════════════
   GLSL — 외부 텍스처 0 · 2옥타브 FBM 해시 노이즈 (모바일 예산)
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

/* ─────────── ① Weapon Trail shader ─────────── */
const TRAIL_VS = [
  'varying vec2 vUv;',
  'void main(){',
  '  vUv = uv;',
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
  '}',
].join('\n');

const TRAIL_FS = [
  'uniform float uTime, uFade, uIntensity, uSeed, uAlphaPow;',
  'uniform vec3 uCore, uMid, uEdge;',
  'varying vec2 vUv;',
  NOISE_GLSL,
  'void main(){',
  '  float s = clamp(vUv.x, 0.0, 1.0);',   // 0 꼬리(과거) → 1 머리(현재 칼날)
  '  float v = clamp(vUv.y, 0.0, 1.0);',   // 0 손잡이 쪽 안쪽 → 1 칼끝 엣지
  '  float taper = pow(s, uAlphaPow);',    // 끝단 알파 테이퍼 — 꼬리로 갈수록 0
  '  float edgeLine = smoothstep(0.84, 0.995, v);', // 칼끝 엣지 얇은 백열 코어 라인
  '  float body = smoothstep(0.0, 0.20, v) * smoothstep(1.0, 0.93, v);',
  '  float head = smoothstep(0.60, 1.0, s);',
  '  float n = vfxFbm2(vec2(s * 9.0 - uTime * 5.0 + uSeed, v * 3.2 + uSeed * 1.7));',
  '  float fine = vfxNoise(vec2(s * 30.0 - uTime * 11.0, v * 7.0 + uSeed * 2.3));',
  '  float streak = 0.42 + 0.58 * (n * 0.68 + fine * 0.32);',
  '  float dissolve = smoothstep(0.14, 0.70, n * 0.55 + fine * 0.17 + s * 0.62);',
  '  vec3 col = mix(uEdge, uMid, smoothstep(0.02, 0.50, v));',  // 안쪽 진한 속성색 → 바깥 속성색
  '  col = mix(col, uMid * 1.18, smoothstep(0.45, 0.82, v));',
  '  col = mix(col, uCore, clamp(edgeLine * 0.92 + head * 0.12 * smoothstep(0.55, 1.0, v), 0.0, 1.0));',
  '  float gain = 0.95 + 0.58 * edgeLine + 0.28 * head;',
  '  float a = taper * body * streak * mix(0.42, 1.0, dissolve) * uFade;',
  '  a *= smoothstep(0.0, 0.015, s) * (0.86 + 0.14 * head);',
  '  if (a < 0.004) discard;',
  '  gl_FragColor = vec4(col * gain * uIntensity, clamp(a, 0.0, 1.0));',
  '}',
].join('\n');

/* ─────────── ② Impact Spark Pool shaders ─────────── */
// 섬광 코어 · 충격파 링 공용 카메라 페이싱 빌보드 버텍스
const IMPACT_BILLBOARD_VS = [
  'attribute vec3 aCenter;',
  'attribute vec4 aParams;', // x = 월드 반지름, y = 진행률 0..1, z = 회전, w = 표시(0/1)
  'varying vec2 vUv;',
  'varying float vProg;',
  'varying float vVis;',
  'varying float vRot;',
  'void main(){',
  '  vUv = position.xy;',
  '  float c = cos(aParams.z), s = sin(aParams.z);',
  '  vec2 q = vec2(position.x * c - position.y * s, position.x * s + position.y * c);',
  '  vec4 mv = modelViewMatrix * vec4(aCenter, 1.0);',
  '  mv.xy += q * aParams.x;',
  '  gl_Position = projectionMatrix * mv;',
  '  vProg = aParams.y; vVis = aParams.w; vRot = aParams.z;',
  '}',
].join('\n');

const IMPACT_CORE_FS = [
  'uniform vec3 uCore, uGlow, uRay;',
  'uniform float uIntensity;',
  'varying vec2 vUv;',
  'varying float vProg;',
  'varying float vVis;',
  'varying float vRot;',
  NOISE_GLSL,
  'void main(){',
  '  if (vVis <= 0.001) discard;',
  '  vec2 p = vUv;',
  '  float r = length(p);',
  '  float ang = atan(p.y, p.x);',
  '  float prog = clamp(vProg, 0.0, 1.0);',
  '  float env = pow(1.0 - prog, 2.0);',              // 빠른 섬광 감쇠 봉투
  '  float coreR = mix(0.34, 0.16, prog);',
  '  float core = smoothstep(coreR, 0.0, r);',         // 백청색 섬광 코어
  '  float glow = exp(-r * 3.3) * 0.66;',              // 푸른빛 후광
  // 금빛 방사 광선 — 12갈래(cos 6a) + 8갈래(cos 4a) 이중 스파이크
  '  float rays1 = pow(abs(cos(ang * 6.0 + vRot * 1.7)), 26.0);',
  '  float rays2 = pow(abs(cos(ang * 4.0 - vRot * 0.9 + 0.5)), 46.0) * 0.7;',
  '  float rayMask = smoothstep(0.98, 0.10, r) * smoothstep(0.025, 0.14, r);',
  '  float rays = clamp(rays1 + rays2, 0.0, 1.5) * rayMask;',
  '  float flecks = smoothstep(0.58, 0.82, vfxNoise(vec2(ang * 5.0 + vRot, r * 9.0 - prog * 14.0))) * smoothstep(0.95, 0.25, r) * 0.55;',
  '  float aCore = clamp(core * 1.25 * env + glow * env * 0.75, 0.0, 1.0);',
  '  float aRay = rays * (0.62 + 0.38 * env) * (1.0 - smoothstep(0.55, 1.0, prog));',
  '  float a = clamp(aCore + aRay + flecks * env, 0.0, 1.0) * vVis;',
  '  if (a < 0.004) discard;',
  '  vec3 col = uGlow * (glow * 1.7 + core * 0.5);',
  '  col = mix(col, uCore, clamp(core * 1.35 + glow * 0.25, 0.0, 1.0));',
  '  col = mix(col, uRay * 1.3, clamp(aRay * 1.6, 0.0, 1.0));',
  '  col += uRay * (rays * (1.15 + 0.65 * env) + flecks * 1.2);',
  '  col += uCore * core * 1.5;',
  '  gl_FragColor = vec4(col * uIntensity, clamp(a, 0.0, 1.0));',
  '}',
].join('\n');

const IMPACT_RING_FS = [
  'uniform vec3 uRing, uRingHot;',
  'uniform float uIntensity;',
  'varying vec2 vUv;',
  'varying float vProg;',
  'varying float vVis;',
  'varying float vRot;',
  NOISE_GLSL,
  'void main(){',
  '  if (vVis <= 0.001) discard;',
  '  vec2 p = vUv;',
  '  float r = length(p);',
  '  float ang = atan(p.y, p.x);',
  '  float prog = clamp(vProg, 0.0, 1.0);',
  '  float wob = (vfxNoise(vec2(ang * 3.0 + vRot * 2.0, prog * 3.0)) - 0.5) * 0.05;',
  '  float ring = smoothstep(0.045, 0.0, abs(r - (0.86 + wob)));',   // 팽창 충격파 링
  '  float innerRing = smoothstep(0.030, 0.0, abs(r - 0.64)) * 0.55;',
  '  float halo = smoothstep(0.24, 0.0, abs(r - 0.84)) * 0.20;',
  '  float fade = (1.0 - smoothstep(0.40, 0.94, prog)) * (0.55 + 0.45 * smoothstep(0.0, 0.12, prog));',
  '  float a = clamp(ring * 1.3 + innerRing + halo, 0.0, 1.0) * fade * smoothstep(1.0, 0.90, r) * vVis;',
  '  if (a < 0.004) discard;',
  '  vec3 col = mix(uRing, uRingHot, clamp(ring * 1.25, 0.0, 1.0));',
  '  gl_FragColor = vec4(col * (0.85 + ring * 0.85) * uIntensity, clamp(a, 0.0, 1.0));',
  '}',
].join('\n');

// 방사형 스파크 선분 — 카메라 페이싱 쿼드(px 폭 고정 · 머리에서 꼬리로 테이퍼)
const IMPACT_SPARK_VS = [
  'attribute vec3 aTail;',
  'attribute vec4 aMisc;', // x = side(-1/+1), y = along(0 머리 → 1 꼬리), z = 반폭(px), w = 알파
  'uniform vec2 uResolution;',
  'varying float vU;',
  'varying float vSide;',
  'varying float vAlpha;',
  'void main(){',
  '  vec4 hc = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
  '  vec4 tc = projectionMatrix * modelViewMatrix * vec4(position + aTail, 1.0);',
  '  vec4 c = mix(hc, tc, aMisc.y);',
  '  vec2 hs = hc.xy / max(1e-4, abs(hc.w));',
  '  vec2 ts = tc.xy / max(1e-4, abs(tc.w));',
  '  vec2 d = hs - ts;',
  '  float l = length(d);',
  '  vec2 dir = l > 1e-6 ? d / l : vec2(1.0, 0.0);',
  '  vec2 perp = vec2(-dir.y, dir.x);',
  '  c.xy += perp * aMisc.x * aMisc.z * 2.0 / uResolution * c.w;',
  '  gl_Position = c;',
  '  vU = aMisc.y; vSide = aMisc.x; vAlpha = aMisc.w;',
  '}',
].join('\n');

const IMPACT_SPARK_FS = [
  'uniform vec3 uHot, uMid, uTail;',
  'uniform float uIntensity;',
  'varying float vU;',
  'varying float vSide;',
  'varying float vAlpha;',
  'void main(){',
  '  if (vAlpha <= 0.003) discard;',
  '  float across = 1.0 - smoothstep(0.25, 1.0, abs(vSide));',
  '  float taper = pow(max(0.0, 1.0 - vU), 1.45);',
  '  float a = across * taper * vAlpha;',
  '  if (a < 0.004) discard;',
  '  vec3 col = mix(uMid, uHot, pow(max(0.0, 1.0 - vU), 2.6));',
  '  col = mix(col, uTail, smoothstep(0.40, 1.0, vU));',
  '  gl_FragColor = vec4(col * (0.72 + 0.38 * (1.0 - vU)) * uIntensity, clamp(a, 0.0, 1.0));',
  '}',
].join('\n');

/* ─────────── ③ Ground Decal shader ─────────── */
const DECAL_VS = [
  'uniform float uTime;',
  'attribute float aType, aSeed, aBirth, aLife, aStrength;',
  'varying vec2 vUv;',
  'varying float vType, vSeed, vAge01, vStrength, vFadeIn;',
  'void main(){',
  '  vUv = uv;',
  '  vType = aType; vSeed = aSeed; vStrength = aStrength;',
  '  float ageSec = uTime - aBirth;',
  '  vAge01 = ageSec / max(0.0001, aLife);',
  '  vFadeIn = smoothstep(0.0, 0.12, ageSec);',   // 등장은 수명과 무관하게 0.12초에 선명하게
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
  '}',
].join('\n');

const DECAL_FS = [
  'uniform float uFadeStart;',
  'varying vec2 vUv;',
  'varying float vType, vSeed, vAge01, vStrength, vFadeIn;',
  NOISE_GLSL,
  'void main(){',
  '  if (vAge01 < 0.0 || vAge01 >= 1.0) discard;',
  '  vec2 p = (vUv - 0.5) * 2.0;',
  '  float r = length(p);',
  '  if (r > 1.02) discard;',
  '  float ang = atan(p.y, p.x);',
  '  float t = floor(vType + 0.5);',
  '  vec3 col = vec3(0.0);',
  '  float a = 0.0;',
  '  if (t < 0.5) {',
  // ── 0 scorch: 그을음 — 불규칙 검은 탄 자국 + 옅은 재 테두리 + 식어가는 잔불
  '    float n1 = vfxFbm2(p * 2.4 + vec2(vSeed * 3.7, vSeed * 1.9));',
  '    float n2 = vfxNoise(p * 7.5 + vSeed * 5.1);',
  '    float edge = 0.84 + (n1 - 0.5) * 0.40 + (n2 - 0.5) * 0.12;',
  '    float body = smoothstep(edge, edge * 0.22, r);',
  '    float char = smoothstep(0.30, 0.80, n1 * 0.75 + (1.0 - r) * 0.35);',
  '    vec3 soot = mix(vec3(0.004, 0.004, 0.004), vec3(0.055, 0.042, 0.030), char);',
  '    float rim = smoothstep(edge, edge * 0.55, r) * (1.0 - smoothstep(edge * 0.55, edge * 0.16, r));',
  '    soot = mix(soot, vec3(0.20, 0.17, 0.13), rim * 0.55);',
  '    col = soot;',
  '    a = body * (0.84 + 0.16 * char);',
  '    float ember = smoothstep(0.70, 0.90, n2) * smoothstep(0.70, 0.10, r);',
  '    col = mix(col, vec3(1.0, 0.44, 0.08), ember * 0.9);',
  '    a = max(a, ember * 0.92);',
  '  } else if (t < 1.5) {',
  // ── 1 crack: 갈라진 균열 — 노이즈 등고선 균열선 + 패인 흙 + 중심 잔열
  '    vec2 sp = p * 2.6 + vec2(vSeed * 2.3, vSeed * 4.1);',
  '    float f1 = vfxFbm2(sp);',
  '    float f2 = vfxNoise(sp * 3.1 + 4.7);',
  '    float d1 = abs(f1 - 0.5);',
  '    float crack1 = smoothstep(0.070, 0.006, d1);',
  '    float crack2 = smoothstep(0.032, 0.004, abs(f2 - 0.5)) * 0.55;',
  '    float fissure = max(crack1, crack2);',
  '    float mask = smoothstep(1.0, 0.80, r);',
  '    float pit = smoothstep(0.84, 0.0, r + (f2 - 0.5) * 0.35);',
  '    float heat = smoothstep(0.50, 0.0, r) * smoothstep(0.080, 0.0, d1);',
  '    float edgeAsh = smoothstep(0.70, 0.90, f1 + (0.9 - r) * 0.3) * mask;',
  '    vec3 earth = mix(vec3(0.025, 0.020, 0.016), vec3(0.24, 0.18, 0.12), pit * 0.8 + edgeAsh * 0.4);',
  '    earth = mix(earth, vec3(1.0, 0.44, 0.08), heat * 0.72);',
  '    col = mix(earth, vec3(0.004, 0.003, 0.003), fissure * 0.92);',
  '    a = clamp(pit * 0.62 + fissure * 1.25 + heat * 0.35, 0.0, 1.0) * mask;',
  '  } else if (t < 2.5) {',
  // ── 2 frost: 빙결 — 서리 판 + 6갈래 결정 팔 + 얼음 링 + 파편
  '    vec2 fp = p * 2.7 + vec2(vSeed * 1.7, vSeed * 3.3);',
  '    float n1 = vfxFbm2(fp);',
  '    float n2 = vfxNoise(fp * 2.9 + 8.1);',
  '    float edge = 0.88 + (n1 - 0.5) * 0.34;',
  '    float sheet = smoothstep(edge, edge * 0.45, r);',
  '    float arms = pow(abs(cos(ang * 3.0 + vSeed * 1.3)), 9.0);',
  '    float spokes = arms * smoothstep(0.96, 0.15, r) * smoothstep(0.08, 0.30, r);',
  '    float ring = smoothstep(0.052, 0.0, abs(r - 0.60 - (n1 - 0.5) * 0.14));',
  '    float shard = smoothstep(0.48, 0.78, n1 * 0.55 + n2 * 0.25 + arms * 0.48) * smoothstep(1.0, 0.18, r);',
  '    float core = smoothstep(0.22, 0.0, r);',
  '    vec3 cDeep = vec3(0.05, 0.28, 0.86);',
  '    vec3 cMid = vec3(0.40, 0.78, 1.0);',
  '    vec3 cHot = vec3(0.92, 0.98, 1.0);',
  '    col = mix(cDeep, cMid, clamp(sheet * 0.8 + shard * 0.6, 0.0, 1.0));',
  '    col = mix(col, cHot, clamp(spokes * 0.85 + ring + shard * shard + core * 0.9, 0.0, 1.0));',
  '    a = clamp(sheet * 0.46 + spokes * 0.92 + ring * 0.8 + shard * 0.92 + core * 0.7, 0.0, 1.0) * 0.95;',
  '  } else if (t < 3.5) {',
  // ── 3 poison: 독 웅덩이 — 불규칙 녹색 웅덩이 + 거품 링
  '    vec2 pp = p * 2.1 + vec2(vSeed * 2.9, vSeed * 1.1);',
  '    float n1 = vfxFbm2(pp);',
  '    float n2 = vfxFbm2(pp * 2.4 + 3.7);',
  '    float edge = 0.76 + (n1 - 0.5) * 0.40;',
  '    float pool = smoothstep(edge, edge * 0.58, r);',
  '    float depth = smoothstep(edge * 0.9, edge * 0.15, r);',
  '    col = mix(vec3(0.015, 0.085, 0.028), vec3(0.10, 0.44, 0.07), depth * 0.82 + n2 * 0.22);',
  '    float bub = 0.0;',
  '    float bubRim = 0.0;',
  '    for (int i = 0; i < 5; i++) {',
  '      float fi = float(i);',
  '      vec2 bc = vec2(fract(sin((vSeed + fi * 1.7) * 12.9898) * 43758.5), fract(sin((vSeed + fi * 2.3) * 78.233) * 12345.6)) * 1.05 - 0.525;',
  '      float br = 0.06 + 0.055 * fract(sin((vSeed + fi) * 3.17) * 917.3);',
  '      float dd = abs(length(p - bc) - br);',
  '      bub += smoothstep(br * 0.45, 0.0, dd);',
  '      bubRim += smoothstep(0.016, 0.0, dd);',
  '    }',
  '    col = mix(col, vec3(0.42, 0.98, 0.20), clamp(bub * 0.55 + bubRim * 1.0 + n2 * n2 * 0.45, 0.0, 1.0));',
  '    a = pool * (0.84 + 0.16 * depth) * smoothstep(1.0, 0.9, r);',
  '  } else {',
  // ── 4 holy: 신성 문양 — 삼중 룬 링 + 8각 별 + 방사 침 + 룬 눈금
  '    float n1 = vfxNoise(p * 5.0 + vSeed);',
  '    float ring1 = smoothstep(0.060, 0.0, abs(r - 0.86));',
  '    float ring2 = smoothstep(0.044, 0.0, abs(r - 0.66));',
  '    float ring3 = smoothstep(0.026, 0.0, abs(r - 0.44));',
  '    float star = pow(abs(cos(ang * 4.0 + 0.785 + vSeed * 0.35)), 12.0) * smoothstep(0.88, 0.42, r) * smoothstep(0.10, 0.38, r);',
  '    float spikes = pow(abs(cos(ang * 8.0 + vSeed * 0.7)), 36.0) * smoothstep(0.90, 0.36, r);',
  '    float ticks = step(0.50, fract(ang / 6.2831853 * 16.0 + vSeed * 0.13)) * smoothstep(0.042, 0.0, abs(r - 0.76));',
  '    float core = smoothstep(0.20, 0.0, r);',
  '    float glow = smoothstep(0.95, 0.1, r) * (0.28 + 0.24 * n1);',
  '    float glyph = clamp(ring1 * 1.05 + ring2 * 0.95 + ring3 * 0.85 + star * 1.0 + spikes * 0.85 + ticks * 1.0, 0.0, 1.3);',
  '    col = mix(vec3(1.0, 0.72, 0.20), vec3(1.0, 0.96, 0.80), clamp(glyph * 0.75 + glow * 0.35 + core, 0.0, 1.0));',
  '    a = clamp(glyph * 1.05 + glow * 0.55 + core * 0.85, 0.0, 1.0);',
  '  }',
  '  float fadeOut = 1.0 - smoothstep(uFadeStart, 1.0, vAge01);',
  '  a *= vFadeIn * fadeOut * vStrength;',
  '  if (a < 0.004) discard;',
  '  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));',
  '}',
].join('\n');

/* ─────────── ④ Vignette overlay shader ─────────── */
const VIGNETTE_VS = [
  'varying vec2 vUv;',
  'void main(){',
  '  vUv = uv;',
  '  gl_Position = vec4(position.xy, 0.0, 1.0);', // 클립공간 풀스크린 쿼드(카메라 무관)
  '}',
].join('\n');

const VIGNETTE_FS = [
  'uniform float uIntensity, uMaxAlpha, uInner, uOuter;',
  'uniform vec3 uColor, uHot;',
  'varying vec2 vUv;',
  NOISE_GLSL,
  'void main(){',
  '  vec2 p = (vUv - 0.5) * 2.0;',
  '  float r = length(p * vec2(0.92, 1.0));',
  '  float edge = smoothstep(uInner, uOuter, r);',
  '  float pulse = 0.86 + 0.14 * vfxNoise(vec2(vUv.x * 6.0, vUv.y * 4.0));',
  '  float a = pow(edge, 1.35) * uMaxAlpha * uIntensity * pulse;',
  '  if (a < 0.003) discard;',
  '  vec3 col = mix(uColor, uHot, pow(edge, 2.2));',
  '  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));',
  '}',
].join('\n');

export const SHADER_SOURCES = Object.freeze({
  trailVertex: TRAIL_VS, trailFragment: TRAIL_FS,
  impactBillboardVertex: IMPACT_BILLBOARD_VS, impactCoreFragment: IMPACT_CORE_FS,
  impactRingFragment: IMPACT_RING_FS, impactSparkVertex: IMPACT_SPARK_VS, impactSparkFragment: IMPACT_SPARK_FS,
  decalVertex: DECAL_VS, decalFragment: DECAL_FS,
  vignetteVertex: VIGNETTE_VS, vignetteFragment: VIGNETTE_FS,
});

/* ════════════════════════════════════════════════════════════════════════
   THREE 검증 · 옵션 검증 (fail-closed)
   ════════════════════════════════════════════════════════════════════════ */
function assertThree(T, ctors, consts, label) {
  if (!T || typeof T !== 'object') throw new TypeError(label + ': THREE 를 주입해야 합니다');
  for (let i = 0; i < ctors.length; i += 1) {
    if (typeof T[ctors[i]] !== 'function') throw new TypeError(label + ': THREE.' + ctors[i] + ' 누락');
  }
  for (let i = 0; i < consts.length; i += 1) {
    if (typeof T[consts[i]] !== 'number') throw new TypeError(label + ': THREE.' + consts[i] + ' 누락');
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

function readSeed(v, label) {
  if (v === undefined) return null;
  if (!isFiniteNum(v) || !Number.isInteger(v) || v < SEED_RANGE[0] || v > SEED_RANGE[1]) {
    throw new RangeError(label + ': seed 는 ' + SEED_RANGE[0] + '~' + SEED_RANGE[1] + ' 정수여야 합니다');
  }
  return v >>> 0;
}

function readIntInRange(v, range, label) {
  if (!isFiniteNum(v) || !Number.isInteger(v) || v < range[0] || v > range[1]) {
    throw new RangeError(label + ': ' + range[0] + '~' + range[1] + ' 정수여야 합니다');
  }
  return v;
}

function readNumInRange(v, range, label) {
  if (!isFiniteNum(v) || v < range[0] || v > range[1]) {
    throw new RangeError(label + ': ' + range[0] + '~' + range[1] + ' 범위의 유한한 수여야 합니다');
  }
  return v;
}

function markDynamic(T, attr) {
  if (attr && typeof attr.setUsage === 'function' && T.DynamicDrawUsage !== undefined) attr.setUsage(T.DynamicDrawUsage);
  return attr;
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

function countStats(group, reg, extra = {}) {
  let meshes = 0;
  let shaderMaterials = 0;
  if (group && typeof group.traverse === 'function') {
    group.traverse((o) => { if (o && o.isMesh) meshes += 1; });
  }
  for (const m of reg.mats) if (m && m.isShaderMaterial) shaderMaterials += 1;
  return Object.freeze(Object.assign({
    geometries: reg.geos.size, materials: reg.mats.size, shaderMaterials, meshes,
  }, extra));
}

/* ════════════════════════════════════════════════════════════════════════
   ① createWeaponTrail — 무기 궤적 리본 (링 버퍼 + Catmull-Rom · zero-alloc)
   ════════════════════════════════════════════════════════════════════════ */
const TRAIL_THREE_CTORS = Object.freeze(['Group', 'Mesh', 'ShaderMaterial', 'BufferGeometry', 'BufferAttribute', 'Color']);
const TRAIL_THREE_CONSTS = Object.freeze(['AdditiveBlending', 'DoubleSide']);
const TRAIL_OPTION_KEYS = Object.freeze(['preset', 'capacity', 'segments', 'windowSec', 'taperPow', 'alphaPow', 'intensity', 'seed']);

export function normalizeTrailOptions(opts) {
  const label = 'createWeaponTrail';
  const o = assertOptionsObject(opts, TRAIL_OPTION_KEYS, label);
  const preset = o.preset === undefined ? TRAIL_DEFAULTS.preset : o.preset;
  if (typeof preset !== 'string' || !hasOwn(TRAIL_PRESETS, preset)) throw new RangeError(label + ': 알 수 없는 preset ' + String(preset));
  const capacity = readIntInRange(o.capacity === undefined ? TRAIL_DEFAULTS.capacity : o.capacity, TRAIL_CAPACITY_RANGE, label + '.capacity');
  const segments = readIntInRange(o.segments === undefined ? TRAIL_DEFAULTS.segments : o.segments, TRAIL_SEGMENTS_RANGE, label + '.segments');
  const windowSec = readNumInRange(o.windowSec === undefined ? TRAIL_DEFAULTS.windowSec : o.windowSec, TRAIL_WINDOW_RANGE, label + '.windowSec');
  const taperPow = readNumInRange(o.taperPow === undefined ? TRAIL_DEFAULTS.taperPow : o.taperPow, TRAIL_TAPER_RANGE, label + '.taperPow');
  const alphaPow = readNumInRange(o.alphaPow === undefined ? TRAIL_DEFAULTS.alphaPow : o.alphaPow, TRAIL_TAPER_RANGE, label + '.alphaPow');
  const intensity = readNumInRange(o.intensity === undefined ? TRAIL_DEFAULTS.intensity : o.intensity, TRAIL_INTENSITY_RANGE, label + '.intensity');
  const seed = readSeed(o.seed, label);
  return { preset, capacity, segments, windowSec, taperPow, alphaPow, intensity, seed };
}

// Catmull-Rom (균일 · tension 0.5) 성분 1개 보간 — typed array 인덱스 4개에서 스칼라 반환(할당 0)
function catmullRomScalar(arr, i0, i1, i2, i3, f) {
  const p0 = arr[i0];
  const p1 = arr[i1];
  const p2 = arr[i2];
  const p3 = arr[i3];
  const f2 = f * f;
  const f3 = f2 * f;
  return 0.5 * ((2 * p1) + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f2 + (-p0 + 3 * p1 - 3 * p2 + p3) * f3);
}

export function createWeaponTrail(THREE, opts) {
  const label = 'darkchoco_combat_fx_v47.createWeaponTrail';
  assertThree(THREE, TRAIL_THREE_CTORS, TRAIL_THREE_CONSTS, label);
  const o = normalizeTrailOptions(opts);
  const seed = o.seed === null ? TRAIL_DEFAULTS.seed : o.seed;
  const cap = o.capacity;
  const segs = o.segments;
  const reg = makeRegistry();
  const group = new THREE.Group();
  group.name = 'weaponTrail_v47';

  // ── 리본 지오메트리: 스트립 (segs + 1)열 × 2정점 ──
  const vCount = (segs + 1) * 2;
  const posArr = new Float32Array(vCount * 3);
  const uvArr = new Float32Array(vCount * 2);
  const idx = [];
  for (let j = 0; j <= segs; j += 1) {
    const s = j / segs;
    uvArr[(2 * j) * 2] = s; uvArr[(2 * j) * 2 + 1] = 0;
    uvArr[(2 * j + 1) * 2] = s; uvArr[(2 * j + 1) * 2 + 1] = 1;
    if (j < segs) {
      const a = 2 * j; const b = a + 1; const c = a + 2; const d = a + 3;
      idx.push(a, b, d, a, d, c);
    }
  }
  const geo = reg.geo(new THREE.BufferGeometry());
  const posAttr = markDynamic(THREE, new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geo.setIndex(idx);

  const pal = TRAIL_PRESETS[o.preset];
  const uniforms = {
    uTime: { value: 0 },
    uFade: { value: 0 },
    uIntensity: { value: pal.intensity * o.intensity },
    uSeed: { value: fract((seed % 997) * 0.137 + 0.21) * 10 },
    uAlphaPow: { value: o.alphaPow },
    uCore: { value: new THREE.Color(pal.core[0], pal.core[1], pal.core[2]) },
    uMid: { value: new THREE.Color(pal.mid[0], pal.mid[1], pal.mid[2]) },
    uEdge: { value: new THREE.Color(pal.edge[0], pal.edge[1], pal.edge[2]) },
  };
  const mat = reg.mat(new THREE.ShaderMaterial({
    uniforms, vertexShader: TRAIL_VS, fragmentShader: TRAIL_FS,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
  }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'weaponTrailRibbon';
  mesh.frustumCulled = false;
  mesh.renderOrder = 992;
  mesh.visible = false;
  group.add(mesh);

  // ── 샘플 링 버퍼 (typed array 고정 할당) ──
  const tipX = new Float32Array(cap); const tipY = new Float32Array(cap); const tipZ = new Float32Array(cap);
  const baseX = new Float32Array(cap); const baseY = new Float32Array(cap); const baseZ = new Float32Array(cap);
  const sampleT = new Float64Array(cap);
  let head = 0;                    // 다음 기록 슬롯
  let count = 0;                   // 유효 샘플 수 (<= cap)
  let lastSampleTime = -Infinity;  // 마지막 push 시각
  let lastUpdateTime = -Infinity;  // 마지막 유효 update 시각 (시간 역행으로 궤적 재활성 방지 · clear 에서만 초기화)

  const disposer = makeDisposer(group, reg);
  const state = {
    preset: o.preset, presetIntensity: pal.intensity, intensity: o.intensity,
    validSamples: 0, fade: 0,
  };
  function dispose() {
    const first = !disposer.isDisposed();
    const r = disposer.dispose();
    if (first) {
      mesh.visible = false;
      uniforms.uFade.value = 0;
      state.validSamples = 0;
      state.fade = 0;
    }
    return r;
  }
  function isDisposed() { return disposer.isDisposed(); }

  function push(tip, base, timeSec) {
    if (disposer.isDisposed()) return false;
    if (!isVec3Like(tip) || !isVec3Like(base) || !isFiniteNum(timeSec) || timeSec < 0) return false;
    if (count > 0 && timeSec <= lastSampleTime) return false; // 시간 역행·중복 거부
    const k = head;
    tipX[k] = tip.x; tipY[k] = tip.y; tipZ[k] = tip.z;
    baseX[k] = base.x; baseY[k] = base.y; baseZ[k] = base.z;
    sampleT[k] = timeSec;
    head = (head + 1) % cap;
    if (count < cap) count += 1;
    lastSampleTime = timeSec;
    return true;
  }

  function clear() {
    if (disposer.isDisposed()) return;
    head = 0; count = 0; lastSampleTime = -Infinity; lastUpdateTime = -Infinity;
    state.validSamples = 0; state.fade = 0;
    mesh.visible = false; uniforms.uFade.value = 0;
  }

  function update(timeSec, tip, base) {
    if (disposer.isDisposed()) return false;
    let t = timeSec;
    if (!isFiniteNum(t) || t < 0) {
      if (timeSec === undefined && isFiniteNum(lastSampleTime)) t = lastSampleTime;
      else return false;
    }
    // 시간 역행 방지 — 마지막 유효 업데이트보다 과거 시각은 무시(만료된 궤적 재활성 금지).
    if (isFiniteNum(lastUpdateTime) && t < lastUpdateTime) return false;
    lastUpdateTime = t;
    if (tip !== undefined || base !== undefined) push(tip, base, t);
    uniforms.uTime.value = t;

    const win = o.windowSec;
    const oldest = (head - count + cap) % cap;
    let firstValid = -1;
    let lastValid = -1;
    let valid = 0;
    for (let k = 0; k < count; k += 1) {
      const idxS = (oldest + k) % cap;
      const st = sampleT[idxS];
      if (st >= t - win - 1e-9 && st <= t + 1e-9) {
        if (firstValid < 0) firstValid = k;
        lastValid = k;
        valid += 1;
      }
    }
    state.validSamples = valid;
    if (valid < 2) {
      mesh.visible = false; state.fade = 0; uniforms.uFade.value = 0;
      return false;
    }
    const firstT = sampleT[(oldest + firstValid) % cap];
    const lastT = sampleT[(oldest + lastValid) % cap];
    const span = lastT - firstT;
    const ageNewest = t - lastT;
    const fade = smoothstep(0, Math.min(0.025, win * 0.25), span)
      * (1 - smoothstep(win * 0.62, win, ageNewest));
    state.fade = fade;
    uniforms.uFade.value = fade;
    if (fade <= 0.004) { mesh.visible = false; return false; }

    const m = valid;
    const basePos = oldest + firstValid; // chronological offset in ring
    for (let j = 0; j <= segs; j += 1) {
      const s = j / segs;
      const u = s * (m - 1);
      let i = Math.floor(u);
      if (i > m - 2) i = m - 2;
      if (i < 0) i = 0;
      const f = u - i;
      const iA = basePos + (i > 0 ? i - 1 : 0);
      const iB = basePos + i;
      const iC = basePos + i + 1;
      const iD = basePos + (i + 2 <= m - 1 ? i + 2 : m - 1);
      const p0 = iA % cap; const p1 = iB % cap; const p2 = iC % cap; const p3 = iD % cap;
      const tx = catmullRomScalar(tipX, p0, p1, p2, p3, f);
      const ty = catmullRomScalar(tipY, p0, p1, p2, p3, f);
      const tz = catmullRomScalar(tipZ, p0, p1, p2, p3, f);
      const bx = catmullRomScalar(baseX, p0, p1, p2, p3, f);
      const by = catmullRomScalar(baseY, p0, p1, p2, p3, f);
      const bz = catmullRomScalar(baseZ, p0, p1, p2, p3, f);
      // 꼬리(s=0)에서 너비 0 → 팁 곡선 위로 수렴, 머리(s=1)에서 손잡이~칼끝 전체 폭
      const w = Math.pow(s, o.taperPow);
      const k = 1 - w;
      const ix = bx + (tx - bx) * k;
      const iy = by + (ty - by) * k;
      const iz = bz + (tz - bz) * k;
      const v0 = (j * 2) * 3;
      posArr[v0] = ix; posArr[v0 + 1] = iy; posArr[v0 + 2] = iz;
      posArr[v0 + 3] = tx; posArr[v0 + 4] = ty; posArr[v0 + 5] = tz;
    }
    posAttr.needsUpdate = true;
    mesh.visible = true;
    return true;
  }

  function setPreset(name) {
    if (disposer.isDisposed()) return false;
    if (typeof name !== 'string' || !hasOwn(TRAIL_PRESETS, name)) return false;
    const p = TRAIL_PRESETS[name];
    state.preset = name;
    state.presetIntensity = p.intensity;
    uniforms.uCore.value.setRGB(p.core[0], p.core[1], p.core[2]);
    uniforms.uMid.value.setRGB(p.mid[0], p.mid[1], p.mid[2]);
    uniforms.uEdge.value.setRGB(p.edge[0], p.edge[1], p.edge[2]);
    uniforms.uIntensity.value = p.intensity * state.intensity;
    return true;
  }

  function setIntensity(v) {
    if (disposer.isDisposed()) return state.intensity;
    if (!isFiniteNum(v)) return state.intensity;
    state.intensity = clamp(v, TRAIL_SET_INTENSITY_RANGE[0], TRAIL_SET_INTENSITY_RANGE[1]);
    uniforms.uIntensity.value = state.presetIntensity * state.intensity;
    return state.intensity;
  }

  const stats = countStats(group, reg, {
    capacity: cap, segments: segs, vertices: vCount, triangles: segs * 2,
  });

  const handle = {
    kind: 'weapon_trail', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    preset: o.preset, seed,
    group, mesh, material: mat, geometry: geo, uniforms, positionAttribute: posAttr,
    stats,
    push, update, clear, setPreset, setIntensity,
    getPreset() { return state.preset; },
    getSampleCount() { return count; },
    getValidSampleCount() { return state.validSamples; },
    getFade() { return state.fade; },
    getCapacity() { return cap; },
    getIntensity() { return state.intensity; },
    getLastSampleTime() { return lastSampleTime; },
    getLastUpdateTime() { return lastUpdateTime; },
    dispose, isDisposed,
  };
  return handle;
}

/* ════════════════════════════════════════════════════════════════════════
   ② createImpactSparkPool — 격돌 스파크 폭발 풀 (zero-alloc · 3 draw calls)
   ════════════════════════════════════════════════════════════════════════ */
const IMPACT_THREE_CTORS = Object.freeze(['Group', 'Mesh', 'ShaderMaterial', 'BufferGeometry', 'BufferAttribute', 'Color', 'Vector2']);
const IMPACT_THREE_CONSTS = Object.freeze(['AdditiveBlending', 'DoubleSide']);
const IMPACT_OPTION_KEYS = Object.freeze([
  'palette', 'maxBursts', 'sparkCount', 'life', 'coreSize', 'ringRadius', 'sparkSpeed',
  'streakSec', 'sparkWidth', 'gravity', 'drag', 'intensity', 'seed',
]);
const IMPACT_FIRE_KEYS = Object.freeze(['power', 'normal', 'time']);

export function normalizeImpactOptions(opts) {
  const label = 'createImpactSparkPool';
  const o = assertOptionsObject(opts, IMPACT_OPTION_KEYS, label);
  const palette = o.palette === undefined ? IMPACT_DEFAULTS.palette : o.palette;
  if (typeof palette !== 'string' || !hasOwn(IMPACT_PALETTES, palette)) throw new RangeError(label + ': 알 수 없는 palette ' + String(palette));
  const maxBursts = readIntInRange(o.maxBursts === undefined ? IMPACT_DEFAULTS.maxBursts : o.maxBursts, MAX_BURSTS_RANGE, label + '.maxBursts');
  const sparkCount = readIntInRange(o.sparkCount === undefined ? IMPACT_DEFAULTS.sparkCount : o.sparkCount, SPARK_COUNT_RANGE, label + '.sparkCount');
  const life = readNumInRange(o.life === undefined ? IMPACT_DEFAULTS.life : o.life, IMPACT_LIFE_RANGE, label + '.life');
  const coreSize = readNumInRange(o.coreSize === undefined ? IMPACT_DEFAULTS.coreSize : o.coreSize, [0.05, 5.0], label + '.coreSize');
  const ringRadius = readNumInRange(o.ringRadius === undefined ? IMPACT_DEFAULTS.ringRadius : o.ringRadius, [0.1, 8.0], label + '.ringRadius');
  const sparkSpeed = readNumInRange(o.sparkSpeed === undefined ? IMPACT_DEFAULTS.sparkSpeed : o.sparkSpeed, [0.2, 30.0], label + '.sparkSpeed');
  const streakSec = readNumInRange(o.streakSec === undefined ? IMPACT_DEFAULTS.streakSec : o.streakSec, [0.002, 0.4], label + '.streakSec');
  const sparkWidth = readNumInRange(o.sparkWidth === undefined ? IMPACT_DEFAULTS.sparkWidth : o.sparkWidth, [0.25, 12.0], label + '.sparkWidth');
  const gravity = readNumInRange(o.gravity === undefined ? IMPACT_DEFAULTS.gravity : o.gravity, [0.0, 40.0], label + '.gravity');
  const drag = readNumInRange(o.drag === undefined ? IMPACT_DEFAULTS.drag : o.drag, [0.05, 30.0], label + '.drag');
  const intensity = readNumInRange(o.intensity === undefined ? IMPACT_DEFAULTS.intensity : o.intensity, IMPACT_INTENSITY_RANGE, label + '.intensity');
  const seed = readSeed(o.seed, label);
  return { palette, maxBursts, sparkCount, life, coreSize, ringRadius, sparkSpeed, streakSec, sparkWidth, gravity, drag, intensity, seed };
}

export function createImpactSparkPool(THREE, opts) {
  const label = 'darkchoco_combat_fx_v47.createImpactSparkPool';
  assertThree(THREE, IMPACT_THREE_CTORS, IMPACT_THREE_CONSTS, label);
  const o = normalizeImpactOptions(opts);
  const seed = o.seed === null ? IMPACT_DEFAULTS.seed : o.seed;
  const maxBursts = o.maxBursts;
  const sparkCount = o.sparkCount;
  const reg = makeRegistry();
  const group = new THREE.Group();
  group.name = 'impactSparkPool_v47';

  // ── 빌보드 지오메트리(코어·링 공용 구조): 버스트당 쿼드 1장 ──
  function buildBillboard() {
    const verts = maxBursts * 4;
    const corner = new Float32Array(verts * 3);
    const center = new Float32Array(verts * 3);
    const params = new Float32Array(verts * 4);
    const idx = [];
    for (let b = 0; b < maxBursts; b += 1) {
      const v = b * 4;
      corner[v * 3] = -1; corner[v * 3 + 1] = -1;
      corner[(v + 1) * 3] = 1; corner[(v + 1) * 3 + 1] = -1;
      corner[(v + 2) * 3] = 1; corner[(v + 2) * 3 + 1] = 1;
      corner[(v + 3) * 3] = -1; corner[(v + 3) * 3 + 1] = 1;
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
    const geo = reg.geo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(corner, 3));
    const centerAttr = markDynamic(THREE, new THREE.BufferAttribute(center, 3));
    const paramsAttr = markDynamic(THREE, new THREE.BufferAttribute(params, 4));
    geo.setAttribute('aCenter', centerAttr);
    geo.setAttribute('aParams', paramsAttr);
    geo.setIndex(idx);
    return { geo, center, params, centerAttr, paramsAttr };
  }
  const core = buildBillboard();
  const ring = buildBillboard();

  // ── 방사 스파크 선분(스파크당 쿼드 1장: 머리 2 + 꼬리 2 정점) ──
  const totalSparks = maxBursts * sparkCount;
  const sVerts = totalSparks * 4;
  const sHead = new Float32Array(sVerts * 3);
  const sTail = new Float32Array(sVerts * 3);
  const sMisc = new Float32Array(sVerts * 4);
  const sIdx = [];
  for (let k = 0; k < totalSparks; k += 1) {
    const v = k * 4;
    sMisc[(v + 0) * 4 + 0] = -1; sMisc[(v + 0) * 4 + 1] = 0;
    sMisc[(v + 1) * 4 + 0] = 1; sMisc[(v + 1) * 4 + 1] = 0;
    sMisc[(v + 2) * 4 + 0] = -1; sMisc[(v + 2) * 4 + 1] = 1;
    sMisc[(v + 3) * 4 + 0] = 1; sMisc[(v + 3) * 4 + 1] = 1;
    sIdx.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
  }
  const sparkGeo = reg.geo(new THREE.BufferGeometry());
  const headAttr = markDynamic(THREE, new THREE.BufferAttribute(sHead, 3));
  const tailAttr = markDynamic(THREE, new THREE.BufferAttribute(sTail, 3));
  const miscAttr = markDynamic(THREE, new THREE.BufferAttribute(sMisc, 4));
  sparkGeo.setAttribute('position', headAttr);
  sparkGeo.setAttribute('aTail', tailAttr);
  sparkGeo.setAttribute('aMisc', miscAttr);
  sparkGeo.setIndex(sIdx);

  // ── 매테리얼 3종 ──
  const pal0 = IMPACT_PALETTES[o.palette];
  const uCore = {
    uCore: { value: new THREE.Color(pal0.core[0], pal0.core[1], pal0.core[2]) },
    uGlow: { value: new THREE.Color(pal0.glow[0], pal0.glow[1], pal0.glow[2]) },
    uRay: { value: new THREE.Color(pal0.ray[0], pal0.ray[1], pal0.ray[2]) },
    uIntensity: { value: o.intensity },
  };
  const uRing = {
    uRing: { value: new THREE.Color(pal0.ring[0], pal0.ring[1], pal0.ring[2]) },
    uRingHot: { value: new THREE.Color(pal0.ringHot[0], pal0.ringHot[1], pal0.ringHot[2]) },
    uIntensity: { value: o.intensity },
  };
  const uSpark = {
    uHot: { value: new THREE.Color(pal0.sparkHot[0], pal0.sparkHot[1], pal0.sparkHot[2]) },
    uMid: { value: new THREE.Color(pal0.sparkMid[0], pal0.sparkMid[1], pal0.sparkMid[2]) },
    uTail: { value: new THREE.Color(pal0.sparkTail[0], pal0.sparkTail[1], pal0.sparkTail[2]) },
    uIntensity: { value: o.intensity },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
  };
  const coreMat = reg.mat(new THREE.ShaderMaterial({
    uniforms: uCore, vertexShader: IMPACT_BILLBOARD_VS, fragmentShader: IMPACT_CORE_FS,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
  }));
  const ringMat = reg.mat(new THREE.ShaderMaterial({
    uniforms: uRing, vertexShader: IMPACT_BILLBOARD_VS, fragmentShader: IMPACT_RING_FS,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
  }));
  const sparkMat = reg.mat(new THREE.ShaderMaterial({
    uniforms: uSpark, vertexShader: IMPACT_SPARK_VS, fragmentShader: IMPACT_SPARK_FS,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
  }));
  const coreMesh = new THREE.Mesh(core.geo, coreMat);
  coreMesh.name = 'impactCoreFlash'; coreMesh.frustumCulled = false; coreMesh.renderOrder = 996;
  const ringMesh = new THREE.Mesh(ring.geo, ringMat);
  ringMesh.name = 'impactShockRing'; ringMesh.frustumCulled = false; ringMesh.renderOrder = 994;
  const sparkMesh = new THREE.Mesh(sparkGeo, sparkMat);
  sparkMesh.name = 'impactSparkStreaks'; sparkMesh.frustumCulled = false; sparkMesh.renderOrder = 997;
  group.add(ringMesh); group.add(coreMesh); group.add(sparkMesh);

  // ── 버스트 슬롯 상태(typed array 고정 할당) ──
  const bActive = new Uint8Array(maxBursts);
  const bBirth = new Float64Array(maxBursts);
  const bLife = new Float32Array(maxBursts);
  const bPower = new Float32Array(maxBursts);
  const bRot = new Float32Array(maxBursts);
  const bOx = new Float32Array(maxBursts); const bOy = new Float32Array(maxBursts); const bOz = new Float32Array(maxBursts);
  const bNx = new Float32Array(maxBursts); const bNy = new Float32Array(maxBursts); const bNz = new Float32Array(maxBursts);
  // ── 스파크별 파라미터 ──
  const sDirX = new Float32Array(totalSparks); const sDirY = new Float32Array(totalSparks); const sDirZ = new Float32Array(totalSparks);
  const sSpeed = new Float32Array(totalSparks);
  const sLifeFrac = new Float32Array(totalSparks);
  const sWidth = new Float32Array(totalSparks);

  let fireCount = 0;
  let cursor = 0;
  let now = 0;
  const disposer = makeDisposer(group, reg);
  const state = { active: 0, palette: o.palette, intensity: o.intensity };
  function dispose() {
    const first = !disposer.isDisposed();
    const r = disposer.dispose();
    if (first) state.active = 0;
    return r;
  }
  function isDisposed() { return disposer.isDisposed(); }

  function fire(position, fireOpts) {
    if (disposer.isDisposed()) return -1;
    if (!isVec3Like(position)) return -1;
    let power = 1;
    let nx = 0; let ny = 0; let nz = 1;
    let birth = now;
    if (fireOpts !== undefined) {
      if (fireOpts === null || typeof fireOpts !== 'object' || Array.isArray(fireOpts)) return -1;
      for (const k in fireOpts) {
        if (!hasOwn(fireOpts, k)) continue;
        if (!IMPACT_FIRE_KEYS.includes(k)) return -1;
      }
      if (fireOpts.power !== undefined) {
        if (!isFiniteNum(fireOpts.power) || fireOpts.power < IMPACT_POWER_RANGE[0] || fireOpts.power > IMPACT_POWER_RANGE[1]) return -1;
        power = fireOpts.power;
      }
      if (fireOpts.normal !== undefined) {
        const n = fireOpts.normal;
        if (!isVec3Like(n)) return -1;
        const nl = Math.sqrt(n.x * n.x + n.y * n.y + n.z * n.z);
        if (nl > 1e-6) { nx = n.x / nl; ny = n.y / nl; nz = n.z / nl; }
      }
      if (fireOpts.time !== undefined) {
        if (!isFiniteNum(fireOpts.time) || fireOpts.time < 0) return -1;
        birth = fireOpts.time;
      }
    }
    const slot = cursor;
    cursor = (cursor + 1) % maxBursts;
    bActive[slot] = 1;
    bBirth[slot] = birth;
    bLife[slot] = o.life;
    bPower[slot] = power;
    bOx[slot] = position.x; bOy[slot] = position.y; bOz[slot] = position.z;
    bNx[slot] = nx; bNy[slot] = ny; bNz[slot] = nz;

    const rnd = makeRng((seed + Math.imul(fireCount + 1, 2654435761)) >>> 0);
    fireCount += 1;
    bRot[slot] = rnd() * TAU;

    // 접선 기저 T, B (법선 n 기준)
    let ax = 0; let ay = 1; let az = 0;
    if (Math.abs(ny) > 0.92) { ax = 1; ay = 0; az = 0; }
    let tx = ny * az - nz * ay;
    let ty = nz * ax - nx * az;
    let tz = nx * ay - ny * ax;
    const tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    const bx = ny * tz - nz * ty;
    const by = nz * tx - nx * tz;
    const bz = nx * ty - ny * tx;

    const speedMul = Math.pow(power, 0.55);
    const widthMul = 0.8 + 0.25 * Math.min(2.2, power);
    const baseSpark = slot * sparkCount;
    for (let i = 0; i < sparkCount; i += 1) {
      const k = baseSpark + i;
      const azim = (i + rnd() * 0.7) / sparkCount * TAU;
      const tilt = (rnd() * 2 - 1) * 0.85;
      const ca = Math.cos(azim);
      const sa = Math.sin(azim);
      let dx = tx * ca + bx * sa + nx * tilt;
      let dy = ty * ca + by * sa + ny * tilt;
      let dz = tz * ca + bz * sa + nz * tilt;
      const dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      dx /= dl; dy /= dl; dz /= dl;
      sDirX[k] = dx; sDirY[k] = dy; sDirZ[k] = dz;
      sSpeed[k] = o.sparkSpeed * (0.5 + 0.85 * rnd()) * speedMul;
      sLifeFrac[k] = 0.55 + 0.45 * rnd();
      sWidth[k] = o.sparkWidth * (0.65 + 0.6 * rnd()) * widthMul;
    }
    return slot;
  }

  function update(timeSec) {
    if (disposer.isDisposed()) return false;
    if (!isFiniteNum(timeSec) || timeSec < 0) return false;
    now = timeSec;
    let active = 0;
    const cCenter = core.center; const cParams = core.params;
    const rCenter = ring.center; const rParams = ring.params;
    for (let b = 0; b < maxBursts; b += 1) {
      const v0 = b * 4;
      const age = timeSec - bBirth[b];
      const life = bLife[b];
      if (!bActive[b] || age < 0 || age >= life) {
        for (let k = 0; k < 4; k += 1) {
          cParams[(v0 + k) * 4 + 3] = 0;
          rParams[(v0 + k) * 4 + 3] = 0;
        }
        const sBaseOff = b * sparkCount;
        for (let i = 0; i < sparkCount; i += 1) {
          const sv = (sBaseOff + i) * 4;
          sMisc[(sv) * 4 + 3] = 0; sMisc[(sv + 1) * 4 + 3] = 0;
          sMisc[(sv + 2) * 4 + 3] = 0; sMisc[(sv + 3) * 4 + 3] = 0;
        }
        if (bActive[b] && age >= life) bActive[b] = 0;
        continue;
      }
      active += 1;
      const ox = bOx[b]; const oy = bOy[b]; const oz = bOz[b];
      const p = age / life;
      const power = bPower[b];
      const powerScale = 0.74 + 0.36 * Math.min(2.2, power);

      // 섬광 코어 — 부풀며 빠르게 감쇠
      const cSize = o.coreSize * powerScale * (0.70 + 0.55 * easeOutCubic(p));
      const cRot = bRot[b] + p * 0.55;
      for (let k = 0; k < 4; k += 1) {
        const vi = v0 + k;
        cCenter[vi * 3] = ox; cCenter[vi * 3 + 1] = oy; cCenter[vi * 3 + 2] = oz;
        cParams[vi * 4] = cSize; cParams[vi * 4 + 1] = p; cParams[vi * 4 + 2] = cRot; cParams[vi * 4 + 3] = 1;
      }
      // 팽창 충격파 링
      const rSize = o.ringRadius * powerScale * (0.12 + 0.88 * easeOutCubic(p));
      const rRot = bRot[b] * 0.37 + p * 0.22;
      const rVis = p < 0.94 ? 1 : 0;
      for (let k = 0; k < 4; k += 1) {
        const vi = v0 + k;
        rCenter[vi * 3] = ox; rCenter[vi * 3 + 1] = oy; rCenter[vi * 3 + 2] = oz;
        rParams[vi * 4] = rSize; rParams[vi * 4 + 1] = p; rParams[vi * 4 + 2] = rRot; rParams[vi * 4 + 3] = rVis;
      }
      // 방사 스파크 선분 — 감쇠 적분 궤적 + 중력 + 속도 비례 잔상
      const decay = Math.exp(-o.drag * age);
      const distF = (1 - decay) / o.drag;
      const streak = o.streakSec;
      const gravAge = o.gravity * age;
      const baseSparkOff = b * sparkCount;
      for (let i = 0; i < sparkCount; i += 1) {
        const si = baseSparkOff + i;
        const sv = si * 4;
        const spLife = sLifeFrac[si] * life;
        const spP = age / spLife;
        if (spP >= 1) {
          sMisc[(sv) * 4 + 3] = 0; sMisc[(sv + 1) * 4 + 3] = 0;
          sMisc[(sv + 2) * 4 + 3] = 0; sMisc[(sv + 3) * 4 + 3] = 0;
          continue;
        }
        const dx = sDirX[si]; const dy = sDirY[si]; const dz = sDirZ[si];
        const speed = sSpeed[si];
        const d = speed * distF;
        const hx = ox + dx * d;
        const hy = oy + dy * d - 0.5 * o.gravity * age * age;
        const hz = oz + dz * d;
        const vNow = speed * decay;
        const tlx = -(dx * vNow) * streak;
        const tly = -(dy * vNow - gravAge) * streak;
        const tlz = -(dz * vNow) * streak;
        const fade = 1 - spP;
        const alpha = Math.pow(fade, 1.35) * (0.62 + 0.38 * fade) * Math.min(1, age * 60 + 0.4);
        const width = sWidth[si] * (1 - 0.5 * spP);
        for (let k = 0; k < 4; k += 1) {
          const vi = sv + k;
          sHead[vi * 3] = hx; sHead[vi * 3 + 1] = hy; sHead[vi * 3 + 2] = hz;
          sTail[vi * 3] = tlx; sTail[vi * 3 + 1] = tly; sTail[vi * 3 + 2] = tlz;
          sMisc[vi * 4 + 2] = width; sMisc[vi * 4 + 3] = alpha;
        }
      }
    }
    core.centerAttr.needsUpdate = true; core.paramsAttr.needsUpdate = true;
    ring.centerAttr.needsUpdate = true; ring.paramsAttr.needsUpdate = true;
    sparkGeo.attributes.position.needsUpdate = true;
    sparkGeo.attributes.aTail.needsUpdate = true;
    sparkGeo.attributes.aMisc.needsUpdate = true;
    state.active = active;
    return true;
  }

  function clear() {
    if (disposer.isDisposed()) return;
    for (let b = 0; b < maxBursts; b += 1) {
      bActive[b] = 0;
      const v0 = b * 4;
      for (let k = 0; k < 4; k += 1) {
        core.params[(v0 + k) * 4 + 3] = 0;
        ring.params[(v0 + k) * 4 + 3] = 0;
      }
      const sBaseOff = b * sparkCount;
      for (let i = 0; i < sparkCount; i += 1) {
        const sv = (sBaseOff + i) * 4;
        sMisc[(sv) * 4 + 3] = 0; sMisc[(sv + 1) * 4 + 3] = 0;
        sMisc[(sv + 2) * 4 + 3] = 0; sMisc[(sv + 3) * 4 + 3] = 0;
      }
    }
    core.paramsAttr.needsUpdate = true; ring.paramsAttr.needsUpdate = true; miscAttr.needsUpdate = true;
    state.active = 0;
  }

  function setPalette(name) {
    if (disposer.isDisposed()) return false;
    if (typeof name !== 'string' || !hasOwn(IMPACT_PALETTES, name)) return false;
    const p = IMPACT_PALETTES[name];
    uCore.uCore.value.setRGB(p.core[0], p.core[1], p.core[2]);
    uCore.uGlow.value.setRGB(p.glow[0], p.glow[1], p.glow[2]);
    uCore.uRay.value.setRGB(p.ray[0], p.ray[1], p.ray[2]);
    uRing.uRing.value.setRGB(p.ring[0], p.ring[1], p.ring[2]);
    uRing.uRingHot.value.setRGB(p.ringHot[0], p.ringHot[1], p.ringHot[2]);
    uSpark.uHot.value.setRGB(p.sparkHot[0], p.sparkHot[1], p.sparkHot[2]);
    uSpark.uMid.value.setRGB(p.sparkMid[0], p.sparkMid[1], p.sparkMid[2]);
    uSpark.uTail.value.setRGB(p.sparkTail[0], p.sparkTail[1], p.sparkTail[2]);
    state.palette = name;
    return true;
  }

  function setIntensity(v) {
    if (disposer.isDisposed()) return state.intensity;
    if (!isFiniteNum(v)) return state.intensity;
    state.intensity = clamp(v, IMPACT_SET_INTENSITY_RANGE[0], IMPACT_SET_INTENSITY_RANGE[1]);
    uCore.uIntensity.value = state.intensity;
    uRing.uIntensity.value = state.intensity;
    uSpark.uIntensity.value = state.intensity;
    return state.intensity;
  }

  function setViewport(w, h) {
    if (disposer.isDisposed()) return false;
    if (!isFiniteNum(w) || !isFiniteNum(h) || w <= 0 || h <= 0) return false;
    uSpark.uResolution.value.set(w, h);
    return true;
  }

  const stats = countStats(group, reg, {
    maxBursts, sparkCount, maxSparks: totalSparks, draws: 3,
    vertices: (maxBursts * 4 * 2) + sVerts,
  });

  const handle = {
    kind: 'impact_spark_pool', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    palette: o.palette, seed,
    group, parts: { core: coreMesh, ring: ringMesh, sparks: sparkMesh },
    coreMesh, ringMesh, sparkMesh,
    materials: { core: coreMat, ring: ringMat, sparks: sparkMat },
    uniforms: { core: uCore, ring: uRing, sparks: uSpark },
    geometry: { core: core.geo, ring: ring.geo, sparks: sparkGeo },
    stats,
    fire, update, clear, setPalette, setIntensity, setViewport,
    getActiveCount() { return state.active; },
    getPalette() { return state.palette; },
    getIntensity() { return state.intensity; },
    getMaxBursts() { return maxBursts; },
    getSparkCount() { return sparkCount; },
    dispose, isDisposed,
  };
  return handle;
}

/* ════════════════════════════════════════════════════════════════════════
   ③ createGroundDecalPool — 바닥 데칼 풀 (1드로우콜 · 링 버퍼 · polygonOffset)
   ════════════════════════════════════════════════════════════════════════ */
const DECAL_THREE_CTORS = Object.freeze(['Group', 'Mesh', 'ShaderMaterial', 'BufferGeometry', 'BufferAttribute']);
const DECAL_THREE_CONSTS = Object.freeze(['NormalBlending', 'DoubleSide']);
const DECAL_OPTION_KEYS = Object.freeze(['capacity', 'groundY', 'radius', 'life', 'strength', 'fadeStart', 'seed']);

export function normalizeDecalOptions(opts) {
  const label = 'createGroundDecalPool';
  const o = assertOptionsObject(opts, DECAL_OPTION_KEYS, label);
  const capacity = readIntInRange(o.capacity === undefined ? DECAL_DEFAULTS.capacity : o.capacity, DECAL_CAPACITY_RANGE, label + '.capacity');
  const groundY = readNumInRange(o.groundY === undefined ? DECAL_DEFAULTS.groundY : o.groundY, [-10.0, 50.0], label + '.groundY');
  const radius = readNumInRange(o.radius === undefined ? DECAL_DEFAULTS.radius : o.radius, DECAL_RADIUS_RANGE, label + '.radius');
  const life = readNumInRange(o.life === undefined ? DECAL_DEFAULTS.life : o.life, DECAL_LIFE_RANGE, label + '.life');
  const strength = readNumInRange(o.strength === undefined ? DECAL_DEFAULTS.strength : o.strength, DECAL_STRENGTH_RANGE, label + '.strength');
  const fadeStart = readNumInRange(o.fadeStart === undefined ? DECAL_DEFAULTS.fadeStart : o.fadeStart, DECAL_FADE_START_RANGE, label + '.fadeStart');
  const seed = readSeed(o.seed, label);
  return { capacity, groundY, radius, life, strength, fadeStart, seed };
}

export function createGroundDecalPool(THREE, opts) {
  const label = 'darkchoco_combat_fx_v47.createGroundDecalPool';
  assertThree(THREE, DECAL_THREE_CTORS, DECAL_THREE_CONSTS, label);
  const o = normalizeDecalOptions(opts);
  const seed = o.seed === null ? DECAL_DEFAULTS.seed : o.seed;
  const cap = o.capacity;
  const reg = makeRegistry();
  const group = new THREE.Group();
  group.name = 'groundDecalPool_v47';

  const verts = cap * 4;
  const posArr = new Float32Array(verts * 3);
  const uvArr = new Float32Array(verts * 2);
  const typeArr = new Float32Array(verts);
  const seedArr = new Float32Array(verts);
  const birthArr = new Float32Array(verts);
  const lifeArr = new Float32Array(verts);
  const strengthArr = new Float32Array(verts);
  const idx = [];
  for (let s = 0; s < cap; s += 1) {
    const v0 = s * 4;
    for (let k = 0; k < 4; k += 1) {
      const vi = v0 + k;
      uvArr[vi * 2] = (DECAL_CORNER_X[k] + 1) * 0.5;
      uvArr[vi * 2 + 1] = (DECAL_CORNER_Z[k] + 1) * 0.5;
      birthArr[vi] = -1e9;
      lifeArr[vi] = 1;
      strengthArr[vi] = 0;
    }
    idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
  }
  const geo = reg.geo(new THREE.BufferGeometry());
  const posAttr = markDynamic(THREE, new THREE.BufferAttribute(posArr, 3));
  const typeAttr = markDynamic(THREE, new THREE.BufferAttribute(typeArr, 1));
  const seedAttr = markDynamic(THREE, new THREE.BufferAttribute(seedArr, 1));
  const birthAttr = markDynamic(THREE, new THREE.BufferAttribute(birthArr, 1));
  const lifeAttr = markDynamic(THREE, new THREE.BufferAttribute(lifeArr, 1));
  const strengthAttr = markDynamic(THREE, new THREE.BufferAttribute(strengthArr, 1));
  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geo.setAttribute('aType', typeAttr);
  geo.setAttribute('aSeed', seedAttr);
  geo.setAttribute('aBirth', birthAttr);
  geo.setAttribute('aLife', lifeAttr);
  geo.setAttribute('aStrength', strengthAttr);
  geo.setIndex(idx);

  const uniforms = {
    uTime: { value: 0 },
    uFadeStart: { value: o.fadeStart },
  };
  const mat = reg.mat(new THREE.ShaderMaterial({
    uniforms, vertexShader: DECAL_VS, fragmentShader: DECAL_FS,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.NormalBlending, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    toneMapped: false,
  }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'groundDecalSheet';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  group.add(mesh);

  let cursor = 0;
  let spawnCount = 0;
  let now = 0;
  const disposer = makeDisposer(group, reg);
  const state = { spawned: 0 };
  function dispose() { return disposer.dispose(); }
  function isDisposed() { return disposer.isDisposed(); }

  function spawn(type, position, spawnOpts) {
    if (disposer.isDisposed()) return -1;
    if (typeof type !== 'string' || !hasOwn(DECAL_TYPE_INDEX, type)) return -1;
    if (!position || typeof position !== 'object' || Array.isArray(position)) return -1;
    if (!isFiniteNum(position.x) || !isFiniteNum(position.z)) return -1;
    if (position.y !== undefined && !isFiniteNum(position.y)) return -1;
    let radius = o.radius;
    let rotation = NaN;
    let life = o.life;
    let strength = o.strength;
    let userSeed = NaN;
    let time = now;
    if (spawnOpts !== undefined) {
      if (spawnOpts === null || typeof spawnOpts !== 'object' || Array.isArray(spawnOpts)) return -1;
      for (const k in spawnOpts) {
        if (!hasOwn(spawnOpts, k)) continue;
        if (!DECAL_SPAWN_KEYS.includes(k)) return -1;
      }
      if (spawnOpts.radius !== undefined) {
        if (!isFiniteNum(spawnOpts.radius) || spawnOpts.radius < DECAL_RADIUS_RANGE[0] || spawnOpts.radius > DECAL_RADIUS_RANGE[1]) return -1;
        radius = spawnOpts.radius;
      }
      if (spawnOpts.rotation !== undefined) {
        if (!isFiniteNum(spawnOpts.rotation)) return -1;
        rotation = spawnOpts.rotation;
      }
      if (spawnOpts.life !== undefined) {
        if (!isFiniteNum(spawnOpts.life) || spawnOpts.life < DECAL_LIFE_RANGE[0] || spawnOpts.life > DECAL_LIFE_RANGE[1]) return -1;
        life = spawnOpts.life;
      }
      if (spawnOpts.strength !== undefined) {
        if (!isFiniteNum(spawnOpts.strength) || spawnOpts.strength < DECAL_STRENGTH_RANGE[0] || spawnOpts.strength > DECAL_STRENGTH_RANGE[1]) return -1;
        strength = spawnOpts.strength;
      }
      if (spawnOpts.seed !== undefined) {
        if (!isFiniteNum(spawnOpts.seed)) return -1;
        userSeed = spawnOpts.seed;
      }
      if (spawnOpts.time !== undefined) {
        if (!isFiniteNum(spawnOpts.time) || spawnOpts.time < 0) return -1;
        time = spawnOpts.time;
      }
    }
    const slot = cursor;
    cursor = (cursor + 1) % cap;
    const rnd = makeRng((seed + Math.imul(spawnCount + 1, 40503)) >>> 0);
    spawnCount += 1;
    const rot = isFiniteNum(rotation) ? rotation : rnd() * TAU;
    const sd = isFiniteNum(userSeed) ? userSeed : rnd() * 97;
    const typeIdx = DECAL_TYPE_INDEX[type];
    const y = position.y === undefined ? o.groundY : position.y;
    const cx = position.x; const cz = position.z;
    const cosR = Math.cos(rot); const sinR = Math.sin(rot);
    const v0 = slot * 4;
    for (let k = 0; k < 4; k += 1) {
      const lx = DECAL_CORNER_X[k] * radius;
      const lz = DECAL_CORNER_Z[k] * radius;
      const vi = v0 + k;
      posArr[vi * 3] = cx + lx * cosR + lz * sinR;
      posArr[vi * 3 + 1] = y;
      posArr[vi * 3 + 2] = cz - lx * sinR + lz * cosR;
      typeArr[vi] = typeIdx;
      seedArr[vi] = sd;
      birthArr[vi] = time;
      lifeArr[vi] = life;
      strengthArr[vi] = strength;
    }
    posAttr.needsUpdate = true; typeAttr.needsUpdate = true; seedAttr.needsUpdate = true;
    birthAttr.needsUpdate = true; lifeAttr.needsUpdate = true; strengthAttr.needsUpdate = true;
    state.spawned = spawnCount;
    return slot;
  }

  function update(timeSec) {
    if (disposer.isDisposed()) return false;
    if (!isFiniteNum(timeSec) || timeSec < 0) return false;
    now = timeSec;
    uniforms.uTime.value = timeSec;
    return true;
  }

  function clear() {
    if (disposer.isDisposed()) return;
    for (let s = 0; s < cap; s += 1) {
      const v0 = s * 4;
      for (let k = 0; k < 4; k += 1) {
        const vi = v0 + k;
        birthArr[vi] = -1e9;
        lifeArr[vi] = 1;
        strengthArr[vi] = 0;
      }
    }
    birthAttr.needsUpdate = true; lifeAttr.needsUpdate = true; strengthAttr.needsUpdate = true;
  }

  function getActiveCount(timeSec) {
    if (disposer.isDisposed()) return 0;
    const t = timeSec === undefined ? now : timeSec;
    if (!isFiniteNum(t)) return 0;
    let n = 0;
    for (let s = 0; s < cap; s += 1) {
      const vi = s * 4;
      const b = birthArr[vi]; const l = lifeArr[vi];
      if (strengthArr[vi] > 0 && l > 0 && t >= b && t < b + l) n += 1;
    }
    return n;
  }

  function getCursor() { return cursor; }

  const stats = countStats(group, reg, { capacity: cap, vertices: verts, triangles: cap * 2, draws: 1 });

  const handle = {
    kind: 'ground_decal_pool', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    seed, group, mesh, material: mat, geometry: geo, uniforms,
    stats,
    spawn, update, clear, getActiveCount, getCursor,
    dispose, isDisposed,
  };
  return handle;
}

/* ════════════════════════════════════════════════════════════════════════
   ④ createCameraRigFX — 감쇠 카메라 쉐이크 + 붉은 비네팅 intensity 출력 (순수 수치)
   ════════════════════════════════════════════════════════════════════════ */
const CAMERA_FX_OPTION_KEYS = Object.freeze([
  'traumaDecay', 'maxOffsetX', 'maxOffsetY', 'maxRoll', 'freqX', 'freqY', 'freqRoll',
  'vignetteDecay', 'maxVignette', 'intensity', 'seed',
]);

export function normalizeCameraFxOptions(opts) {
  const label = 'createCameraRigFX';
  const o = assertOptionsObject(opts, CAMERA_FX_OPTION_KEYS, label);
  const traumaDecay = readNumInRange(o.traumaDecay === undefined ? CAMERA_FX_DEFAULTS.traumaDecay : o.traumaDecay, [0.05, 20.0], label + '.traumaDecay');
  const maxOffsetX = readNumInRange(o.maxOffsetX === undefined ? CAMERA_FX_DEFAULTS.maxOffsetX : o.maxOffsetX, [0.0, 1.0], label + '.maxOffsetX');
  const maxOffsetY = readNumInRange(o.maxOffsetY === undefined ? CAMERA_FX_DEFAULTS.maxOffsetY : o.maxOffsetY, [0.0, 1.0], label + '.maxOffsetY');
  const maxRoll = readNumInRange(o.maxRoll === undefined ? CAMERA_FX_DEFAULTS.maxRoll : o.maxRoll, [0.0, 0.5], label + '.maxRoll');
  const freqX = readNumInRange(o.freqX === undefined ? CAMERA_FX_DEFAULTS.freqX : o.freqX, [1.0, 200.0], label + '.freqX');
  const freqY = readNumInRange(o.freqY === undefined ? CAMERA_FX_DEFAULTS.freqY : o.freqY, [1.0, 200.0], label + '.freqY');
  const freqRoll = readNumInRange(o.freqRoll === undefined ? CAMERA_FX_DEFAULTS.freqRoll : o.freqRoll, [1.0, 200.0], label + '.freqRoll');
  const vignetteDecay = readNumInRange(o.vignetteDecay === undefined ? CAMERA_FX_DEFAULTS.vignetteDecay : o.vignetteDecay, [0.05, 20.0], label + '.vignetteDecay');
  const maxVignette = readNumInRange(o.maxVignette === undefined ? CAMERA_FX_DEFAULTS.maxVignette : o.maxVignette, [0.0, 1.0], label + '.maxVignette');
  const intensity = readNumInRange(o.intensity === undefined ? CAMERA_FX_DEFAULTS.intensity : o.intensity, [0.0, 4.0], label + '.intensity');
  const seed = readSeed(o.seed, label);
  return { traumaDecay, maxOffsetX, maxOffsetY, maxRoll, freqX, freqY, freqRoll, vignetteDecay, maxVignette, intensity, seed };
}

export function createCameraRigFX(opts) {
  const o = normalizeCameraFxOptions(opts);
  const seed = o.seed === null ? CAMERA_FX_DEFAULTS.seed : o.seed;
  const rnd = makeRng((seed ^ 0x9e3779b9) >>> 0);
  const ph1 = rnd() * TAU; const ph2 = rnd() * TAU; const ph3 = rnd() * TAU;
  const ph4 = rnd() * TAU; const ph5 = rnd() * TAU; const ph6 = rnd() * TAU;

  let disposed = false;
  let time = 0;
  let trauma = 0;
  let baseVignette = 0;
  let pulse = 0;
  const shake = { x: 0, y: 0, roll: 0 };
  const sampleOut = { x: 0, y: 0, roll: 0, vignette: 0 };
  const state = { intensity: o.intensity };
  const report = Object.freeze({ disposed: true, geometries: 0, materials: 0 });
  let disposeReport = null;

  // 결정론 다중 사인 노이즈 — [-1, 1] 근사 · 시간의 순수 함수
  function noise(t, f, p1, p2) {
    return Math.sin(t * f + p1) * 0.58 + Math.sin(t * f * 1.73 + p2) * 0.27 + Math.sin(t * f * 2.91 + p1 + p2) * 0.15;
  }

  function addTrauma(v) {
    if (disposed) return trauma;
    if (!isFiniteNum(v) || v < 0) return trauma;
    trauma = clamp(trauma + v, 0, 1);
    return trauma;
  }

  function setVignette(v) {
    if (disposed) return baseVignette;
    if (!isFiniteNum(v)) return baseVignette;
    baseVignette = clamp(v, 0, 1);
    return baseVignette;
  }

  function pulseVignette(v) {
    if (disposed) return pulse;
    if (!isFiniteNum(v) || v < 0) return pulse;
    pulse = clamp(pulse + v, 0, 1);
    return pulse;
  }

  function update(dt) {
    if (disposed) return false;
    if (!isFiniteNum(dt) || dt < 0) return false;
    time += dt;
    trauma = Math.max(0, trauma - o.traumaDecay * dt);
    pulse = Math.max(0, pulse - o.vignetteDecay * dt);
    return true;
  }

  function getShake(out) {
    const target = out && typeof out === 'object' ? out : shake;
    if (disposed || trauma <= 0) { target.x = 0; target.y = 0; target.roll = 0; return target; }
    const amp = trauma * trauma * state.intensity;
    target.x = amp * o.maxOffsetX * noise(time, o.freqX, ph1, ph2);
    target.y = amp * o.maxOffsetY * noise(time, o.freqY, ph3, ph4);
    target.roll = amp * o.maxRoll * noise(time, o.freqRoll, ph5, ph6);
    return target;
  }

  function getVignette() {
    if (disposed) return 0;
    return clamp((baseVignette + pulse) * 1.0, 0, o.maxVignette);
  }

  function sample(out) {
    const target = out && typeof out === 'object' ? out : sampleOut;
    getShake(target);
    target.vignette = getVignette();
    return target;
  }

  function setIntensity(v) {
    if (disposed) return state.intensity;
    if (!isFiniteNum(v)) return state.intensity;
    state.intensity = clamp(v, 0, 4);
    return state.intensity;
  }

  function reset() {
    if (disposed) return;
    time = 0; trauma = 0; baseVignette = 0; pulse = 0;
  }

  function dispose() {
    if (disposed) return disposeReport;
    disposed = true;
    trauma = 0; baseVignette = 0; pulse = 0;
    shake.x = 0; shake.y = 0; shake.roll = 0;
    disposeReport = report;
    return report;
  }

  return {
    kind: 'camera_rig_fx', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION, seed,
    addTrauma, setVignette, pulseVignette, update, getShake, getVignette, sample,
    setIntensity, reset, dispose,
    isDisposed() { return disposed; },
    getTrauma() { return trauma; },
    getPulse() { return pulse; },
    getTime() { return time; },
    getIntensity() { return state.intensity; },
    stats: Object.freeze({ geometries: 0, materials: 0, maxOffsetX: o.maxOffsetX, maxOffsetY: o.maxOffsetY, maxRoll: o.maxRoll }),
  };
}

/* ════════════════════════════════════════════════════════════════════════
   createVignetteOverlay — 화면 테두리 붉은 비네팅 풀스크린 쿼드
   ════════════════════════════════════════════════════════════════════════ */
const VIGNETTE_THREE_CTORS = Object.freeze(['Mesh', 'ShaderMaterial', 'PlaneGeometry', 'Color']);
const VIGNETTE_THREE_CONSTS = Object.freeze(['NormalBlending']);
const VIGNETTE_OPTION_KEYS = Object.freeze(['color', 'hot', 'maxAlpha', 'inner', 'outer', 'seed']);

function readColorTriple(v, label) {
  if (!Array.isArray(v) || v.length !== 3) throw new RangeError(label + ': [r, g, b] 배열이어야 합니다');
  for (let i = 0; i < 3; i += 1) {
    if (!isFiniteNum(v[i]) || v[i] < 0 || v[i] > 1) throw new RangeError(label + ': 색 성분은 0~1 유한한 수여야 합니다');
  }
  return [v[0], v[1], v[2]];
}

export function normalizeVignetteOptions(opts) {
  const label = 'createVignetteOverlay';
  const o = assertOptionsObject(opts, VIGNETTE_OPTION_KEYS, label);
  const color = o.color === undefined ? VIGNETTE_DEFAULTS.color.slice() : readColorTriple(o.color, label + '.color');
  const hot = o.hot === undefined ? VIGNETTE_DEFAULTS.hot.slice() : readColorTriple(o.hot, label + '.hot');
  const maxAlpha = readNumInRange(o.maxAlpha === undefined ? VIGNETTE_DEFAULTS.maxAlpha : o.maxAlpha, [0.0, 1.0], label + '.maxAlpha');
  const inner = readNumInRange(o.inner === undefined ? VIGNETTE_DEFAULTS.inner : o.inner, [0.0, 1.4], label + '.inner');
  const outer = readNumInRange(o.outer === undefined ? VIGNETTE_DEFAULTS.outer : o.outer, [0.1, 2.0], label + '.outer');
  if (outer <= inner) throw new RangeError(label + ': outer 는 inner 보다 커야 합니다');
  const seed = readSeed(o.seed, label);
  return { color, hot, maxAlpha, inner, outer, seed };
}

export function createVignetteOverlay(THREE, opts) {
  const label = 'darkchoco_combat_fx_v47.createVignetteOverlay';
  assertThree(THREE, VIGNETTE_THREE_CTORS, VIGNETTE_THREE_CONSTS, label);
  const o = normalizeVignetteOptions(opts);
  const seed = o.seed === null ? VIGNETTE_DEFAULTS.seed : o.seed;
  const reg = makeRegistry();

  const geo = reg.geo(new THREE.PlaneGeometry(2, 2));
  const uniforms = {
    uIntensity: { value: 0 },
    uMaxAlpha: { value: o.maxAlpha },
    uInner: { value: o.inner },
    uOuter: { value: o.outer },
    uColor: { value: new THREE.Color(o.color[0], o.color[1], o.color[2]) },
    uHot: { value: new THREE.Color(o.hot[0], o.hot[1], o.hot[2]) },
  };
  const mat = reg.mat(new THREE.ShaderMaterial({
    uniforms, vertexShader: VIGNETTE_VS, fragmentShader: VIGNETTE_FS,
    transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.NormalBlending, toneMapped: false,
  }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'vignetteOverlayQuad';
  mesh.frustumCulled = false;
  mesh.renderOrder = 9999;
  mesh.visible = false;

  const disposer = makeDisposer(null, reg);
  const state = { intensity: 0 };
  function dispose() {
    mesh.visible = false;
    return disposer.dispose();
  }
  function isDisposed() { return disposer.isDisposed(); }

  function setIntensity(v) {
    if (disposer.isDisposed()) return state.intensity;
    if (!isFiniteNum(v)) return state.intensity;
    state.intensity = clamp(v, 0, 1);
    uniforms.uIntensity.value = state.intensity;
    mesh.visible = state.intensity > 0.001;
    return state.intensity;
  }

  function update(source) {
    if (disposer.isDisposed()) return state.intensity;
    if (isFiniteNum(source)) return setIntensity(source);
    if (source && typeof source === 'object' && typeof source.getVignette === 'function') return setIntensity(source.getVignette());
    return state.intensity;
  }

  const stats = Object.freeze({ geometries: 1, materials: 1, meshes: 1, seed });

  return {
    kind: 'vignette_overlay', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION, seed,
    mesh, material: mat, geometry: geo, uniforms, stats,
    setIntensity, update, dispose,
    isDisposed,
    getIntensity() { return state.intensity; },
  };
}

export default {
  MODULE_ID, MODULE_VERSION,
  TRAIL_PRESETS, TRAIL_PRESET_KEYS, TRAIL_DEFAULTS,
  IMPACT_PALETTES, IMPACT_PALETTE_KEYS, IMPACT_DEFAULTS,
  DECAL_TYPES, DECAL_TYPE_INDEX, DECAL_DEFAULTS,
  CAMERA_FX_DEFAULTS, VIGNETTE_DEFAULTS,
  SHADER_SOURCES,
  normalizeTrailOptions, normalizeImpactOptions, normalizeDecalOptions, normalizeCameraFxOptions, normalizeVignetteOptions,
  createWeaponTrail, createImpactSparkPool, createGroundDecalPool, createCameraRigFX, createVignetteOverlay,
};
