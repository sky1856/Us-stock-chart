// darkchoco_splat_ibl_v46.js — 《다크 솔트》 다크초코 3D 엔진 v4.6
//   「4레이어 Height-lerp 지형 스플래팅 + PMREM IBL 환경광 + Instanced 블롭 그림자」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 지시 「실행」 · work/dark-engine-research-v2.md §1-3(코드 B)·§1-4(코드 C)·§2-1(코드 D)·§2-2(코드 E/F) 를
// Three.js **r147** (레거시 `outputEncoding=sRGBEncoding` · `texture.encoding` · `material.envMapIntensity` · WebGL2 GLSL3 자동 변환)
// 그대로에서 쓸 수 있는 독립 엔진 모듈로 구현했다. 본편(dungeon3d.js · index.html · 50_app.js)은 건드리지 않는다.
//
// 외부 라이브러리·import 없음 · THREE 는 인자로 주입 · Math.random 없음 · 결정론(시간은 인자로만 전달).
// DOM·타이머 접근 없음 → Node 단위 테스트 가능. 실패는 조용히 넘기지 않고 fail-closed.
//
//  1) 4레이어 Height-lerp 지형 스플래팅 — createTerrainSplatMaterial(THREE, opts)
//       레이어 0 흙길(2.2m) · 1 잔디(2.6m) · 2 고대 판석(1.8m·방향성→회전 off) · 3 젖은 웅덩이/젖은 코블(1.6m)
//       텍스처는 레이어당 2장(샘플러 8개):  *_ah(RGB=albedo sRGB, A=height 선형) · *_nr(RG=normal.xy, B=rough, A=AO 선형)
//       RGBA 스플랫 마스크 텍스처(R=흙길, G=잔디, B=판석, A=웅덩이)를 월드 XZ 로 샘플(마스크가 없으면 월드 절차 마스크로 폴백).
//       MeshStandardMaterial.onBeforeCompile — r147 청크(color_fragment · roughnessmap_fragment · metalnessmap_fragment ·
//       normal_fragment_maps · aomap_fragment · lights_fragment_end) 치환으로 **드로우콜 1**.
//       높이 가중은 Gabriel Jadderson / Tempest Terrain 방식: h=clamp((h-0.5)*contrast+0.5), ww=w*exp2((h-hMax)*sharp), ww=max(ww,w*0.02), W=ww/Σww (sharp 8~12).
//       안티타일(0 1차 2샘플 회전 + 매크로 fbm 색 변조)은 WebGL2 에서만 `textureGrad` 로 켠다(판석·웅덩이는 기본 회전 off).
//       유니폼 uSplatTime 으로 웅덩이 가장자리 미세 물결. disposeTerrainSplatMaterial(mat) 로 깔끔 해제.
//  2) PMREM IBL 환경광 — setupSceneIBL(THREE, renderer, scene, opts)
//       r147 PMREMGenerator.fromScene(scene, sigma, near, far) (256 cubeUV 고정) 로 경량 프로시저럴 패널 환경맵(field/dungeon/studio)
//       또는 HDRI(THREE.Texture equirect → fromEquirectangular)를 구워 scene.environment 에 연결.
//       재질별 envMapIntensity 등급 프리셋(ENV_INTENSITY_TIERS) + getEnvIntensity(tier, override) + applyEnvMapTiers(materials, opts).
//       handle.rebake(preset) / handle.setTiers() / handle.dispose() — 이전 environment 복원 + 렌더타깃 dispose, 멱등.
//  3) Instanced 블롭·콘택트 섀도 풀 — createBlobShadowPool(THREE, opts)
//       액터 64명(최대 256) 그림자를 **단 1개 InstancedMesh 드로우콜**로: 쿼드 1장(XZ 평면) · 인스턴스 속성 aOpacity ·
//       방사형 그라디언트는 프래그먼트에서 해석적(텍스처 0장). update(actors) 에서 점프 높이 h 에 따라
//       크기 = 폭×1.25×(1+h·0.4), 불투명도 = 기본×(max(0.15, 1−h·0.5)), y = 지면+0.012. dispose() 멱등.
//
// 검증: qa/test_darkchoco_splat_ibl_v46.js (Node 단위) · qa/splat_ibl_v46_preview.html + qa/smoke_darkchoco_splat_ibl_v46.py
//       (실제 Three.js r147 WebGL2 브라우저 렌더 → downloads/darkchoco-splat-ibl-v46-preview.png)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_splat_ibl_v46';
export const MODULE_VERSION = '46.0.0';
export const R147_REVISION = '147';
export const MAX_COORD = 1e6;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v, d = 0) => (isNum(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function assertThree(THREE, ctors, consts) {
  if (!THREE || typeof THREE !== 'object') throw new TypeError(MODULE_ID + ': THREE 를 주입해야 합니다');
  for (const k of ctors || []) if (typeof THREE[k] !== 'function') throw new TypeError(MODULE_ID + ': THREE.' + k + ' 누락');
  for (const k of consts || []) if (typeof THREE[k] !== 'number') throw new TypeError(MODULE_ID + ': THREE.' + k + ' 누락');
}

function assertOptionsObject(opts, allowed, label) {
  if (opts === undefined || opts === null) return;
  if (typeof opts !== 'object' || Array.isArray(opts)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(opts)) if (!allowed.includes(k)) throw new TypeError(label + ': 알 수 없는 옵션 ' + k);
}

/* ════════════════════════════════════════════════════════════════════════════
   1. 4레이어 Height-lerp 지형 스플래팅 — 규격 · 순수 함수 · GLSL
   ════════════════════════════════════════════════════════════════════════════ */
export const SPLAT_LAYER_IDS = Object.freeze(['mud', 'grass', 'slab', 'puddle']);
export const SPLAT_LAYER_META = Object.freeze({
  mud: Object.freeze({ index: 0, ko: '흙길(진흙·자갈)', tileMeters: 2.2, rotate: true, tint: Object.freeze([1.00, 0.98, 0.95]) }),
  grass: Object.freeze({ index: 1, ko: '잔디·이끼', tileMeters: 2.6, rotate: true, tint: Object.freeze([0.74, 0.90, 0.72]) }),
  slab: Object.freeze({ index: 2, ko: '고대 판석', tileMeters: 1.8, rotate: false, tint: Object.freeze([0.94, 0.98, 1.05]) }),
  puddle: Object.freeze({ index: 3, ko: '젖은 웅덩이·젖은 코블', tileMeters: 1.6, rotate: true, tint: Object.freeze([0.92, 0.97, 1.00]) }),
});
// 레이어 타일 크기(m) — 비정수배(2.2/2.6/1.8/1.6) 자체가 반복을 깬다.
export const SPLAT_TILE_METERS = Object.freeze([2.2, 2.6, 1.8, 1.6]);
export const SPLAT_ROTATE = Object.freeze([true, true, false, true]); // 판석(2)은 방향성 → 회전 금지
export const HEIGHT_SHARP_RANGE = Object.freeze([8, 12]);
export const HEIGHT_SHARP_DEFAULT = 10;
export const HEIGHT_CONTRAST_RANGE = Object.freeze([0.5, 3.0]);
export const HEIGHT_CONTRAST_DEFAULT = 1.25;
export const HEIGHT_WEIGHT_FLOOR = 0.02;   // 마스크 경계를 부드럽게 유지하는 하한 (research §1-3 ③)
export const SPLAT_WEIGHT_EPS = 0.0001;

export const SPLAT_DEFAULTS = Object.freeze({
  tiles: SPLAT_TILE_METERS,
  heightSharp: HEIGHT_SHARP_DEFAULT,        // 8~12
  heightContrast: HEIGHT_CONTRAST_DEFAULT,  // 1.0~1.5 출발값
  nrmScale: 1.0,
  antiTile: 'auto',                         // 'auto' | 'rot2' | 'off'
  rotSlab: false,                           // 판석 회전 off (기본)
  rotPuddle: true,
  antiStrength: 0.65,                       // 매크로 fbm 혼합 65%
  antiScaleA: 0.86,                         // 흙길 2번째 샘플 스케일
  antiScaleB: 0.84,                         // 잔디 2번째 샘플 스케일
  maskScale: 1 / 40,                        // 스플랫 마스크 1장이 덮는 월드 범위(m)의 역수
  maskOffset: Object.freeze([0, 0]),
  puddleRoughness: 0.055,                   // 웅덩이 거울 러프니스
  puddleMetalness: 0.86,                    // 웅덩이 금속도(반사)
  wetStrength: 1.0,
  macroScale: 0.045,                        // 매크로 색 변조 파장(≈22m)
  splatTint: Object.freeze([1, 1, 1]),
  grassTint: Object.freeze([0.74, 0.90, 0.72]), // v91 — 잔디 레이어 색조(기본 = 기존 spT1 상수값[0.74,0.90,0.72]. 마을은 따뜻한 올리브·골든으로 보정)
  envTier: 'wet_ground',                    // ENV_INTENSITY_TIERS 키
  envMapIntensity: null,                    // null → envTier 기본값
  anisotropy: 4,
  ownsTextures: false,
  time: 0,
});

export const SPLAT_OPTION_KEYS = Object.freeze([
  'ah', 'nr', 'layers', 'splatMap', 'tiles', 'heightSharp', 'heightContrast', 'nrmScale',
  'antiTile', 'rotSlab', 'rotPuddle', 'antiStrength', 'antiScaleA', 'antiScaleB',
  'maskScale', 'maskOffset', 'puddleRoughness', 'puddleMetalness', 'wetStrength',
  'macroScale', 'splatTint', 'grassTint', 'envTier', 'envMapIntensity', 'anisotropy', 'side',
  'ownsTextures', 'time', 'name',
]);

/* ── 레이어 팩 파일 규격 (CC0 · Poly Haven) — preview/로더가 그대로 사용 ── */
export const SPLAT_PACK_DIR = 'splat-v46';
export const SPLAT_PACK_FILES = Object.freeze({
  mud: Object.freeze({ id: 'brown_mud_rocks_01', ko: '흙길', source: 'Poly Haven · CC0', ah: 'brown_mud_rocks_01_ah.webp', nr: 'brown_mud_rocks_01_nr.webp' }),
  grass: Object.freeze({ id: 'leafy_grass', ko: '잔디', source: 'Poly Haven · CC0', ah: 'leafy_grass_ah.webp', nr: 'leafy_grass_nr.webp' }),
  slab: Object.freeze({ id: 'medieval_blocks_05', ko: '고대 판석', source: 'Poly Haven · CC0', ah: 'medieval_blocks_05_ah.webp', nr: 'medieval_blocks_05_nr.webp' }),
  puddle: Object.freeze({ id: 'cobblestone_floor_04', ko: '젖은 웅덩이', source: 'Poly Haven · CC0', ah: 'cobblestone_floor_04_ah.webp', nr: 'cobblestone_floor_04_nr.webp' }),
});

export function splatPackUrls(baseUrl) {
  const base = String(baseUrl === undefined || baseUrl === null ? '' : baseUrl).replace(/\/+$/, '');
  const prefix = base ? base + '/' : '';
  const ah = []; const nr = [];
  for (let i = 0; i < SPLAT_LAYER_IDS.length; i += 1) {
    const f = SPLAT_PACK_FILES[SPLAT_LAYER_IDS[i]];
    ah.push(prefix + f.ah); nr.push(prefix + f.nr);
  }
  return { ah, nr };
}

/* ── ① 마스크 가중치 + 높이 대비 → exp2 height blend → 정규화 (GLSL 과 1:1 동일식) ── */
export function computeHeightWeights(weights, heights, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const sharp = clamp(num(o.heightSharp, HEIGHT_SHARP_DEFAULT), HEIGHT_SHARP_RANGE[0], HEIGHT_SHARP_RANGE[1]);
  const contrast = clamp(num(o.heightContrast, HEIGHT_CONTRAST_DEFAULT), HEIGHT_CONTRAST_RANGE[0], HEIGHT_CONTRAST_RANGE[1]);
  const w = new Float32Array(4);
  const h = new Float32Array(4);
  for (let i = 0; i < 4; i += 1) {
    const wi = Array.isArray(weights) || ArrayBuffer.isView(weights) ? weights[i] : NaN;
    const hi = Array.isArray(heights) || ArrayBuffer.isView(heights) ? heights[i] : NaN;
    w[i] = Math.max(num(wi, 0), SPLAT_WEIGHT_EPS);                 // 0·음수·NaN → 하한
    h[i] = clamp((num(hi, 0.5) - 0.5) * contrast + 0.5, 0, 1);      // NaN 높이 → 0.5(중립)
  }
  let hMax = h[0];
  for (let i = 1; i < 4; i += 1) if (h[i] > hMax) hMax = h[i];
  const ww = new Float32Array(4);
  let sum = 0;
  for (let i = 0; i < 4; i += 1) {
    const v = w[i] * Math.pow(2, (h[i] - hMax) * sharp);
    const floored = Math.max(v, w[i] * HEIGHT_WEIGHT_FLOOR);
    ww[i] = isNum(floored) ? floored : w[i] * HEIGHT_WEIGHT_FLOOR;
    sum += ww[i];
  }
  const out = new Float32Array(4);
  const denom = Math.max(sum, 1e-6);
  for (let i = 0; i < 4; i += 1) out[i] = ww[i] / denom;
  return out;
}

/* ── ② 웅덩이/젖음 표면 상태 (GLSL ⑤ 블록과 동일식) ── */
export function applyPuddleSurface(base, puddle, wet, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const pRough = clamp(num(o.puddleRoughness, SPLAT_DEFAULTS.puddleRoughness), 0.02, 0.5);
  const pMetal = clamp(num(o.puddleMetalness, SPLAT_DEFAULTS.puddleMetalness), 0, 1);
  const wStr = clamp(num(o.wetStrength, SPLAT_DEFAULTS.wetStrength), 0, 2);
  const b = base && typeof base === 'object' ? base : {};
  const p = clamp(num(puddle, 0), 0, 1);
  const w = clamp(num(wet, 0), 0, 1) * clamp(wStr, 0, 1);
  let rough = clamp(num(b.roughness, 0.8), 0.0, 1.0);
  rough = rough + (pRough - rough) * (p * 0.96);                       // mix(spRough, 0.055, p*0.96)
  rough = rough + (rough * 0.55 - rough) * (w * (1 - p) * 0.70);        // 젖은 바닥 45% 감소
  const metal = pMetal * p;                                             // mix(0, 0.86, p)
  const f1 = p * 0.94;
  const f2 = w * (1 - p) * 0.35;
  const normalFlatten = 1 - (1 - f1) * (1 - f2);                        // 순차 mix 와 동치
  const albedoMul = 1 + (0.62 - 1) * p;                                 // mix(1, 0.62, p)
  return {
    roughness: clamp(rough, 0.045, 1.0), metalness: clamp(metal, 0, 1),
    normalFlatten: clamp(normalFlatten, 0, 1), albedoMul,
    puddle: p, wet: w, fresnel: p * 0.55 + w * (1 - p) * 0.10,
  };
}

/* ── ③ 옵션 정규화 (안전 클램프 — 팩토리 검증을 통과한 값/직접 호출 모두 유한값 보장) ── */
export function normalizeSplatOptions(opts) {
  const src = opts && typeof opts === 'object' ? opts : {};
  const tilesIn = Array.isArray(src.tiles) && src.tiles.length === 4 ? src.tiles : SPLAT_TILE_METERS;
  const tiles = Object.freeze(SPLAT_TILE_METERS.map((d, i) => clamp(num(tilesIn[i], d), 0.05, 64)));
  const tintIn = Array.isArray(src.splatTint) && src.splatTint.length === 3 ? src.splatTint : [1, 1, 1];
  const splatTint = Object.freeze([0, 1, 2].map((i) => clamp(num(tintIn[i], 1), 0, 8)));
  const gtDef = SPLAT_DEFAULTS.grassTint;
  const gtIn = Array.isArray(src.grassTint) && src.grassTint.length === 3 ? src.grassTint : gtDef;
  const grassTint = Object.freeze([0, 1, 2].map((i) => clamp(num(gtIn[i], gtDef[i]), 0, 8)));
  const offIn = Array.isArray(src.maskOffset) && src.maskOffset.length === 2 ? src.maskOffset : [0, 0];
  const maskOffset = Object.freeze([clamp(num(offIn[0], 0), -64, 64), clamp(num(offIn[1], 0), -64, 64)]);
  const antiTile = src.antiTile === 'off' ? 'off' : src.antiTile === 'rot2' ? 'rot2' : 'auto';
  const tierOk = typeof src.envTier === 'string' && hasOwn(ENV_INTENSITY_TIERS, src.envTier);
  const envTier = tierOk ? src.envTier : SPLAT_DEFAULTS.envTier;
  const envOverride = isNum(src.envMapIntensity) ? clamp(src.envMapIntensity, 0.05, 4) : null;
  const envIntensity = envOverride !== null ? envOverride : getEnvIntensity(envTier);
  return Object.freeze({
    tiles,
    heightSharp: clamp(num(src.heightSharp, HEIGHT_SHARP_DEFAULT), HEIGHT_SHARP_RANGE[0], HEIGHT_SHARP_RANGE[1]),
    heightContrast: clamp(num(src.heightContrast, HEIGHT_CONTRAST_DEFAULT), HEIGHT_CONTRAST_RANGE[0], HEIGHT_CONTRAST_RANGE[1]),
    nrmScale: clamp(num(src.nrmScale, SPLAT_DEFAULTS.nrmScale), 0, 4),
    antiTile,
    rotSlab: src.rotSlab === true,
    rotPuddle: src.rotPuddle === false ? false : true,
    antiStrength: clamp(num(src.antiStrength, SPLAT_DEFAULTS.antiStrength), 0, 1),
    antiScaleA: clamp(num(src.antiScaleA, SPLAT_DEFAULTS.antiScaleA), 0.25, 2),
    antiScaleB: clamp(num(src.antiScaleB, SPLAT_DEFAULTS.antiScaleB), 0.25, 2),
    maskScale: clamp(num(src.maskScale, SPLAT_DEFAULTS.maskScale), 1e-5, 64),
    maskOffset,
    puddleRoughness: clamp(num(src.puddleRoughness, SPLAT_DEFAULTS.puddleRoughness), 0.02, 0.5),
    puddleMetalness: clamp(num(src.puddleMetalness, SPLAT_DEFAULTS.puddleMetalness), 0, 1),
    wetStrength: clamp(num(src.wetStrength, SPLAT_DEFAULTS.wetStrength), 0, 2),
    macroScale: clamp(num(src.macroScale, SPLAT_DEFAULTS.macroScale), 0.001, 2),
    splatTint,
    grassTint,
    envTier,
    envMapIntensity: envIntensity,
    anisotropy: clamp(Math.round(num(src.anisotropy, SPLAT_DEFAULTS.anisotropy)), 1, 32),
    ownsTextures: src.ownsTextures === true,
    time: clamp(num(src.time, 0), 0, 1e6),
  });
}

/* ── ④ GLSL — r147 MeshStandardMaterial 청크 치환용 블록 ── */
export const SPLAT_VERTEX_DECL = 'varying vec3 vSplatPosW;';
export const SPLAT_VERTEX_BODY = '#include <begin_vertex>\n  vSplatPosW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;';

export const SPLAT_NOISE_GLSL = [
  'float fHash(vec2 p){ p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  'float fNoise(vec2 p){',
  '  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
  '  float a = fHash(i), b = fHash(i + vec2(1.0, 0.0)), c = fHash(i + vec2(0.0, 1.0)), d = fHash(i + vec2(1.0, 1.0));',
  '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
  '}',
  'float fFbm(vec2 p){',
  '  float v = 0.0, a = 0.55;',
  '  for (int i = 0; i < 3; i++) { v += a * fNoise(p); p = p * 2.07 + vec2(13.1, 7.7); a *= 0.5; }',
  '  return v;',
  '}',
].join('\n');

export function splatDeclGLSL() {
  return [
    'varying vec3 vSplatPosW;',
    'uniform sampler2D tAh0; uniform sampler2D tAh1; uniform sampler2D tAh2; uniform sampler2D tAh3;',
    'uniform sampler2D tNr0; uniform sampler2D tNr1; uniform sampler2D tNr2; uniform sampler2D tNr3;',
    'uniform sampler2D tSplat;',
    'uniform vec4 uTile;',
    'uniform vec2 uMaskScale; uniform vec2 uMaskOffset;',
    'uniform vec2 uAntiScale; uniform float uAntiStrength;',
    'uniform float uHeightSharp; uniform float uHeightContrast; uniform float uNrmScale;',
    'uniform float uUseSplatMap; uniform float uPuddleRough; uniform float uPuddleMetal; uniform float uWetStrength;',
    'uniform float uMacroScale; uniform float uSplatTime; uniform vec3 uSplatTint; uniform vec3 uGrassTint;',
    SPLAT_NOISE_GLSL,
  ].join('\n');
}

export const SPLAT_COLOR_GLSL = [
  'float spRough = 1.0; float spAO = 1.0; float spPuddle = 0.0; float spWet = 0.0;',
  'vec2 spNrm = vec2( 0.0 ); vec3 spAlb = vec3( 0.5 );',
  '{',
  '  vec2 wp = vSplatPosW.xz;',
  '  vec2 su0 = wp * uTile.x; vec2 su1 = wp * uTile.y; vec2 su2 = wp * uTile.z; vec2 su3 = wp * uTile.w;',
  '  vec4 ah0 = texture2D( tAh0, su0 ); vec4 ah1 = texture2D( tAh1, su1 ); vec4 ah2 = texture2D( tAh2, su2 ); vec4 ah3 = texture2D( tAh3, su3 );',
  '  vec4 nr0 = texture2D( tNr0, su0 ); vec4 nr1 = texture2D( tNr1, su1 ); vec4 nr2 = texture2D( tNr2, su2 ); vec4 nr3 = texture2D( tNr3, su3 );',
  '#ifdef SPLAT_ANTITILE',
  '  {',
  '    vec2 d0x = dFdx( su0 ), d0y = dFdy( su0 );',
  '    vec4 ah0b = textureGrad( tAh0, vec2( su0.y, - su0.x ) * uAntiScale.x + vec2( 0.37, 0.19 ), vec2( d0x.y, - d0x.x ) * uAntiScale.x, vec2( d0y.y, - d0y.x ) * uAntiScale.x );',
  '    float am0 = smoothstep( 0.34, 0.66, fFbm( wp * 0.11 + 3.7 ) );',
  '    ah0.rgb = mix( ah0.rgb, ah0b.rgb, am0 * uAntiStrength );',
  '    vec2 d1x = dFdx( su1 ), d1y = dFdy( su1 );',
  '    vec4 ah1b = textureGrad( tAh1, vec2( su1.y, - su1.x ) * uAntiScale.y + vec2( 0.61, 0.43 ), vec2( d1x.y, - d1x.x ) * uAntiScale.y, vec2( d1y.y, - d1y.x ) * uAntiScale.y );',
  '    float am1 = smoothstep( 0.34, 0.66, fFbm( wp * 0.09 + 11.3 ) );',
  '    ah1.rgb = mix( ah1.rgb, ah1b.rgb, am1 * uAntiStrength );',
  '#ifdef SPLAT_ROT_SLAB',
  '    vec2 d2x = dFdx( su2 ), d2y = dFdy( su2 );',
  '    vec4 ah2b = textureGrad( tAh2, vec2( su2.y, - su2.x ) * 0.88 + vec2( 0.23, 0.71 ), vec2( d2x.y, - d2x.x ) * 0.88, vec2( d2y.y, - d2y.x ) * 0.88 );',
  '    float am2 = smoothstep( 0.40, 0.70, fFbm( wp * 0.07 + 5.9 ) );',
  '    ah2.rgb = mix( ah2.rgb, ah2b.rgb, am2 * uAntiStrength * 0.5 );',
  '#endif',
  '#ifdef SPLAT_ROT_PUDDLE',
  '    vec2 d3x = dFdx( su3 ), d3y = dFdy( su3 );',
  '    vec4 ah3b = textureGrad( tAh3, vec2( su3.y, - su3.x ) * 0.82 + vec2( 0.53, 0.17 ), vec2( d3x.y, - d3x.x ) * 0.82, vec2( d3y.y, - d3y.x ) * 0.82 );',
  '    float am3 = smoothstep( 0.40, 0.70, fFbm( wp * 0.08 + 17.7 ) );',
  '    ah3.rgb = mix( ah3.rgb, ah3b.rgb, am3 * uAntiStrength * 0.5 );',
  '#endif',
  '  }',
  '#endif',
  '  vec4 mw;',
  '  if ( uUseSplatMap > 0.5 ) {',
  '    mw = texture2D( tSplat, wp * uMaskScale + uMaskOffset );',
  '  } else {',
  '    float mb1 = fFbm( vec2( wp.x * 0.31 + 1.3, wp.y * 0.31 + 4.1 ) );',
  '    float pathZ = 0.3 + 4.2 * sin( wp.x * 0.095 + 0.35 ) + 1.55 * sin( wp.x * 0.24 + 2.1 );',
  '    float road = 1.0 - smoothstep( 1.35, 2.45, abs( wp.y - pathZ ) + ( mb1 - 0.5 ) * 1.25 );',
  '    vec2 pp = ( wp - vec2( 0.6, 1.5 ) ) / vec2( 6.9, 5.3 );',
  '    float plaza = 1.0 - smoothstep( 0.86, 1.04, length( pp ) + ( mb1 - 0.5 ) * 0.16 );',
  '    float slabM = clamp( plaza, 0.0, 1.0 );',
  '    float opens = 1.0 - max( road, slabM );',
  '    float grassM = smoothstep( 0.33, 0.58, fFbm( vec2( wp.x * 0.29 + 19.0, wp.y * 0.29 + 8.0 ) ) + opens * 0.30 ) * opens;',
  '    float pn = fFbm( vec2( wp.x * 0.33 + 7.7, wp.y * 0.42 + 2.9 ) );',
  '    float pud = smoothstep( 0.505, 0.595, pn ) * max( road * 0.95, slabM * 0.34 );',
  '    mw = vec4( road, grassM, slabM, pud );',
  '  }',
  '  /* ① 마스크 가중치 */',
  '  float wSlab = clamp( mw.b, 0.0, 1.0 );',
  '  float wRoad = clamp( mw.r, 0.0, 1.0 ) * ( 1.0 - wSlab * 0.35 );',
  '  float openG = 1.0 - max( wRoad, wSlab );',
  '  float wGrass = clamp( mw.g * 1.10 + openG * 0.16, 0.0, 1.0 );',
  '  float wMud = max( wRoad, openG * ( 1.0 - wGrass * 0.85 ) );',
  '  float wPud = clamp( mw.a, 0.0, 1.0 );',
  '  vec4 w = max( vec4( wMud, wGrass, wSlab * 1.15, wPud * 1.35 ), vec4( 0.0001 ) );',
  '  /* ② 높이 대비 → exp2 height blend → 정규화 */',
  '  vec4 h = clamp( ( vec4( ah0.a, ah1.a, ah2.a, ah3.a ) - 0.5 ) * uHeightContrast + 0.5, 0.0, 1.0 );',
  '  float hMax = max( max( h.x, h.y ), max( h.z, h.w ) );',
  '  vec4 ww = w * exp2( ( h - vec4( hMax ) ) * uHeightSharp );',
  '  ww = max( ww, w * 0.02 );',
  '  vec4 W = ww / max( dot( ww, vec4( 1.0 ) ), 1e-6 );',
  '  /* ③ 알베도(선형 — ah 텍스처는 sRGB 디코딩, 알파 높이는 선형) */',
  '  vec3 spT0 = vec3( 1.00, 0.98, 0.95 ); vec3 spT1 = uGrassTint; vec3 spT2 = vec3( 0.86, 0.93, 1.04 ); vec3 spT3 = vec3( 0.92, 0.97, 1.00 );',
  '  spAlb = ah0.rgb * spT0 * W.x + ah1.rgb * spT1 * W.y + ah2.rgb * spT2 * W.z + ah3.rgb * spT3 * W.w;',
  '  spAlb *= uSplatTint;',
  '  spAlb *= 0.90 + 0.20 * fFbm( wp * uMacroScale + 7.1 );',
  '  /* ④ 접선공간 노멀 XY · 러프니스 · AO */',
  '  vec2 nxy = ( nr0.rg * 2.0 - 1.0 ) * W.x + ( nr1.rg * 2.0 - 1.0 ) * W.y + ( nr2.rg * 2.0 - 1.0 ) * W.z + ( nr3.rg * 2.0 - 1.0 ) * W.w;',
  '  spNrm = nxy * uNrmScale;',
  '  spRough = nr0.b * W.x + nr1.b * W.y + nr2.b * W.z + nr3.b * W.w;',
  '  spAO = nr0.a * W.x + nr1.a * W.y + nr2.a * W.z + nr3.a * W.w;',
  '  /* ⑤ 웅덩이/젖음 상태 */',
  '  spPuddle = wPud;',
  '  float wetNoise = fFbm( vec2( wp.x * 1.05 + 3.0, wp.y * 1.05 + 11.0 ) );',
  '  spWet = clamp( uWetStrength * ( 0.30 + 0.70 * clamp( mw.r, 0.0, 1.0 ) ) * ( 0.40 + 0.80 * wetNoise ), 0.0, 1.0 );',
  '  spAlb *= mix( 1.0, 0.62, spPuddle );',
  '  spAlb = mix( spAlb, vec3( 0.070, 0.095, 0.125 ), spPuddle * 0.72 );',
  '  spRough = mix( spRough, uPuddleRough, spPuddle * 0.96 );',
  '  spRough = mix( spRough, spRough * 0.55, spWet * ( 1.0 - spPuddle ) * 0.70 );',
  '  spNrm = mix( spNrm, vec2( 0.0 ), spPuddle * 0.94 );',
  '  spNrm = mix( spNrm, vec2( 0.0 ), spWet * ( 1.0 - spPuddle ) * 0.35 );',
  '  diffuseColor.rgb = spAlb;',
  '}',
].join('\n');

export const SPLAT_ROUGH_GLSL = 'float roughnessFactor = clamp( spRough, 0.045, 1.0 );';
export const SPLAT_METAL_GLSL = 'float metalnessFactor = mix( 0.0, uPuddleMetal, spPuddle );';

export const SPLAT_NORMAL_GLSL = [
  '{',
  '  vec3 spNW = normalize( vec3( spNrm.x, sqrt( max( 0.02, 1.0 - dot( spNrm, spNrm ) ) ), spNrm.y ) );',
  '  normal = normalize( ( viewMatrix * vec4( spNW, 0.0 ) ).xyz );',
  '  float spEdge = smoothstep( 0.02, 0.25, spPuddle ) * ( 1.0 - smoothstep( 0.55, 0.95, spPuddle ) );',
  '  if ( spEdge > 0.001 ) {',
  '    vec2 rp = vSplatPosW.xz * 1.9 + vec2( uSplatTime * 0.05, uSplatTime * -0.04 );',
  '    vec2 rip = vec2( fNoise( rp ) - 0.5, fNoise( rp + 7.3 ) - 0.5 ) * 0.10 * spEdge;',
  '    normal = normalize( normal + ( viewMatrix * vec4( rip.x, 0.0, rip.y, 0.0 ) ).xyz );',
  '  }',
  '}',
].join('\n');

export const SPLAT_AO_GLSL = [
  '{',
  '  float spAOc = mix( spAO, 1.0, spPuddle );',
  '  reflectedLight.indirectDiffuse *= spAOc;',
  '  #if defined( USE_ENVMAP ) && defined( STANDARD )',
  '    float spDotNV = saturate( dot( geometry.normal, geometry.viewDir ) );',
  '    reflectedLight.indirectSpecular *= computeSpecularOcclusion( spDotNV, spAOc, material.roughness );',
  '  #endif',
  '}',
].join('\n');

export const SPLAT_LIGHTS_GLSL = [
  '{',
  '  float spNdv = saturate( dot( normalize( normal ), normalize( vViewPosition ) ) );',
  '  float spFres = pow( 1.0 - spNdv, 3.2 );',
  '  reflectedLight.indirectSpecular += vec3( 0.34, 0.46, 0.62 ) * spFres * ( spPuddle * 0.55 + spWet * ( 1.0 - spPuddle ) * 0.10 );',
  '  reflectedLight.indirectSpecular *= 1.0 + spPuddle * 0.40;',
  '}',
].join('\n');

/* ── r147 표준 프래그먼트 청크 치환 (순수 함수 · DOM/THREE 불필요) ── */
export const SPLAT_CHUNK_TAGS = Object.freeze({
  color: '#include <color_fragment>',
  roughness: '#include <roughnessmap_fragment>',
  metalness: '#include <metalnessmap_fragment>',
  normal: '#include <normal_fragment_maps>',
  ao: '#include <aomap_fragment>',
  lights: '#include <lights_fragment_end>',
});

export function patchSplatFragment(fragmentShader, flags) {
  const applied = { color: false, roughness: false, metalness: false, normal: false, ao: false, lights: false };
  const missing = [];
  if (typeof fragmentShader !== 'string' || fragmentShader.length === 0) {
    return { ok: false, fragmentShader: '', applied, missing: ['fragmentShader'], defines: [] };
  }
  const f = flags && typeof flags === 'object' ? flags : {};
  const anti = f.antiTile === true;
  const rotSlab = anti && f.rotSlab === true;
  const rotPuddle = anti && f.rotPuddle === true;
  const defines = [];
  if (anti) defines.push('#define SPLAT_ANTITILE 1');
  if (rotSlab) defines.push('#define SPLAT_ROT_SLAB 1');
  if (rotPuddle) defines.push('#define SPLAT_ROT_PUDDLE 1');

  let out = fragmentShader;
  // 각 청크를 1회만 치환(색상은 include 유지 + 본문 뒤 삽입, 나머지는 통째 교체)
  const replaceOnce = (tag, repl, key) => {
    const i = out.indexOf(tag);
    if (i < 0) { missing.push(key); return; }
    applied[key] = true;
    out = out.slice(0, i) + repl + out.slice(i + tag.length);
  };
  replaceOnce(SPLAT_CHUNK_TAGS.color, SPLAT_CHUNK_TAGS.color + '\n' + SPLAT_COLOR_GLSL, 'color');
  replaceOnce(SPLAT_CHUNK_TAGS.roughness, SPLAT_ROUGH_GLSL, 'roughness');
  replaceOnce(SPLAT_CHUNK_TAGS.metalness, SPLAT_METAL_GLSL, 'metalness');
  replaceOnce(SPLAT_CHUNK_TAGS.normal, SPLAT_NORMAL_GLSL, 'normal');
  replaceOnce(SPLAT_CHUNK_TAGS.ao, SPLAT_AO_GLSL, 'ao');
  replaceOnce(SPLAT_CHUNK_TAGS.lights, SPLAT_CHUNK_TAGS.lights + '\n' + SPLAT_LIGHTS_GLSL, 'lights');
  // r169(본편 벤더) 호환 — r154+ 청크는 geometry.normal/viewDir 대신 geometryNormal/geometryViewDir 를 쓴다.
  if (f.modernGeometry === true) {
    out = out.replace(/geometry\.normal\b/g, 'geometryNormal').replace(/geometry\.viewDir\b/g, 'geometryViewDir');
  }
  const top = defines.concat([splatDeclGLSL()]).join('\n') + '\n';
  out = top + out;
  const ok = applied.color && applied.roughness && applied.metalness && applied.normal && applied.ao && applied.lights;
  return { ok, fragmentShader: out, applied, missing, defines };
}

export function patchSplatVertex(vertexShader) {
  if (typeof vertexShader !== 'string' || vertexShader.indexOf('#include <begin_vertex>') < 0) {
    return { ok: false, vertexShader: typeof vertexShader === 'string' ? vertexShader : '', missing: ['begin_vertex'] };
  }
  let vs = vertexShader.replace('#include <begin_vertex>', SPLAT_VERTEX_BODY);
  if (vs.indexOf('varying vec3 vSplatPosW;') < 0) vs = SPLAT_VERTEX_DECL + '\n' + vs;
  return { ok: true, vertexShader: vs, missing: [] };
}

/* ── 텍스처 설정 (r147 encoding 규약) ── */
export function configureSplatTextures(THREE, pack, opts) {
  if (!pack || typeof pack !== 'object') throw new TypeError(MODULE_ID + ': 텍스처 팩이 필요합니다');
  const aniso = clamp(Math.round(num(opts && opts.anisotropy, 4)), 1, 32);
  const list = [];
  for (let i = 0; i < 4; i += 1) {
    const ah = pack.ah && pack.ah[i]; const nr = pack.nr && pack.nr[i];
    if (!ah || !nr) throw new TypeError(MODULE_ID + ': splat 레이어 텍스처 4쌍(ah/nr)이 필요합니다');
    list.push({ tex: ah, sRGB: true }, { tex: nr, sRGB: false });
  }
  if (pack.splatMap) list.push({ tex: pack.splatMap, sRGB: false, mask: true });
  for (const it of list) {
    const t = it.tex;
    if (t.wrapS !== undefined && THREE.RepeatWrapping !== undefined) t.wrapS = THREE.RepeatWrapping;
    if (t.wrapT !== undefined && THREE.RepeatWrapping !== undefined) t.wrapT = THREE.RepeatWrapping;
    if (t.minFilter !== undefined && THREE.LinearMipmapLinearFilter !== undefined) t.minFilter = THREE.LinearMipmapLinearFilter;
    if (t.magFilter !== undefined && THREE.LinearFilter !== undefined) t.magFilter = THREE.LinearFilter;
    if (t.anisotropy !== undefined) t.anisotropy = aniso;
    if (t.encoding !== undefined) {
      if (it.sRGB && THREE.sRGBEncoding !== undefined) t.encoding = THREE.sRGBEncoding;
      if (!it.sRGB && THREE.LinearEncoding !== undefined) t.encoding = THREE.LinearEncoding;
    }
    // r169(본편 벤더) 호환 — encoding 대신 colorSpace 로 sRGB/선형을 지정한다.
    if (t.colorSpace !== undefined) {
      if (it.sRGB && THREE.SRGBColorSpace !== undefined) t.colorSpace = THREE.SRGBColorSpace;
      else if (!it.sRGB && THREE.NoColorSpace !== undefined) t.colorSpace = THREE.NoColorSpace;
    }
    if (it.mask && t.generateMipmaps !== undefined) t.generateMipmaps = true;
    if (t.needsUpdate !== undefined) t.needsUpdate = true;
  }
  return pack;
}

/* ── 4레이어 Height-lerp 지형 스플래팅 재질 팩토리 ── */
export function createTerrainSplatMaterial(THREE, opts) {
  assertThree(THREE, ['MeshStandardMaterial'], ['DoubleSide']);
  assertOptionsObject(opts, SPLAT_OPTION_KEYS, 'createTerrainSplatMaterial');
  if (!opts || typeof opts !== 'object') throw new TypeError('createTerrainSplatMaterial: 옵션이 필요합니다 (ah/nr 텍스처 4쌍)');
  let ah = opts.ah; let nr = opts.nr;
  if (Array.isArray(opts.layers)) {
    ah = opts.layers.map((l) => (l ? l.ah : null)); nr = opts.layers.map((l) => (l ? l.nr : null));
  }
  if (!Array.isArray(ah) || !Array.isArray(nr) || ah.length !== 4 || nr.length !== 4) {
    throw new TypeError('createTerrainSplatMaterial: ah[4] · nr[4] 텍스처가 필요합니다');
  }
  for (let i = 0; i < 4; i += 1) {
    if (!ah[i] || typeof ah[i] !== 'object') throw new TypeError('createTerrainSplatMaterial: ah[' + i + '] 텍스처 누락');
    if (!nr[i] || typeof nr[i] !== 'object') throw new TypeError('createTerrainSplatMaterial: nr[' + i + '] 텍스처 누락');
  }
  if (opts.splatMap !== undefined && opts.splatMap !== null && typeof opts.splatMap !== 'object') {
    throw new TypeError('createTerrainSplatMaterial: splatMap 은 텍스처여야 합니다');
  }
  // 수치 검증 — 범위 밖은 조용히 보정하지 않고 거부(fail-closed)
  if (opts.heightSharp !== undefined && (!isNum(opts.heightSharp) || opts.heightSharp < HEIGHT_SHARP_RANGE[0] || opts.heightSharp > HEIGHT_SHARP_RANGE[1])) {
    throw new RangeError('createTerrainSplatMaterial: heightSharp 는 ' + HEIGHT_SHARP_RANGE[0] + '~' + HEIGHT_SHARP_RANGE[1] + ' 이어야 합니다');
  }
  if (opts.heightContrast !== undefined && (!isNum(opts.heightContrast) || opts.heightContrast < HEIGHT_CONTRAST_RANGE[0] || opts.heightContrast > HEIGHT_CONTRAST_RANGE[1])) {
    throw new RangeError('createTerrainSplatMaterial: heightContrast 는 ' + HEIGHT_CONTRAST_RANGE[0] + '~' + HEIGHT_CONTRAST_RANGE[1] + ' 이어야 합니다');
  }
  if (opts.antiTile !== undefined && opts.antiTile !== 'auto' && opts.antiTile !== 'rot2' && opts.antiTile !== 'off') {
    throw new RangeError('createTerrainSplatMaterial: antiTile 은 auto|rot2|off 여야 합니다');
  }
  if (opts.tiles !== undefined) {
    if (!Array.isArray(opts.tiles) || opts.tiles.length !== 4 || !opts.tiles.every((v) => isNum(v) && v >= 0.05 && v <= 64)) {
      throw new RangeError('createTerrainSplatMaterial: tiles 는 0.05~64m 4개 배열이어야 합니다');
    }
  }
  const envOverride = opts.envMapIntensity;
  if (envOverride !== undefined && envOverride !== null && (!isNum(envOverride) || envOverride < 0.05 || envOverride > 4)) {
    throw new RangeError('createTerrainSplatMaterial: envMapIntensity 는 0.05~4 이어야 합니다');
  }
  const O = normalizeSplatOptions(opts);
  const pack = { ah: ah.slice(0, 4), nr: nr.slice(0, 4), splatMap: opts.splatMap || null };
  configureSplatTextures(THREE, pack, O);

  const V4 = typeof THREE.Vector4 === 'function' ? (x, y, z, w) => new THREE.Vector4(x, y, z, w) : (x, y, z, w) => ({ x, y, z, w });
  const V2 = typeof THREE.Vector2 === 'function' ? (x, y) => new THREE.Vector2(x, y) : (x, y) => ({ x, y });
  const V3 = typeof THREE.Vector3 === 'function' ? (x, y, z) => new THREE.Vector3(x, y, z) : (x, y, z) => ({ x, y, z });

  const uniforms = {
    tAh0: { value: pack.ah[0] }, tAh1: { value: pack.ah[1] }, tAh2: { value: pack.ah[2] }, tAh3: { value: pack.ah[3] },
    tNr0: { value: pack.nr[0] }, tNr1: { value: pack.nr[1] }, tNr2: { value: pack.nr[2] }, tNr3: { value: pack.nr[3] },
    tSplat: { value: pack.splatMap },
    uTile: { value: V4(1 / O.tiles[0], 1 / O.tiles[1], 1 / O.tiles[2], 1 / O.tiles[3]) },
    uMaskScale: { value: V2(O.maskScale, O.maskScale) },
    uMaskOffset: { value: V2(O.maskOffset[0], O.maskOffset[1]) },
    uAntiScale: { value: V2(O.antiScaleA, O.antiScaleB) },
    uAntiStrength: { value: O.antiStrength },
    uHeightSharp: { value: O.heightSharp },
    uHeightContrast: { value: O.heightContrast },
    uNrmScale: { value: O.nrmScale },
    uUseSplatMap: { value: pack.splatMap ? 1 : 0 },
    uPuddleRough: { value: O.puddleRoughness },
    uPuddleMetal: { value: O.puddleMetalness },
    uWetStrength: { value: O.wetStrength },
    uMacroScale: { value: O.macroScale },
    uSplatTime: { value: O.time },
    uSplatTint: { value: V3(O.splatTint[0], O.splatTint[1], O.splatTint[2]) },
    uGrassTint: { value: V3(O.grassTint[0], O.grassTint[1], O.grassTint[2]) },
  };

  const flags = {
    antiTile: O.antiTile !== 'off',
    rotSlab: O.rotSlab,
    rotPuddle: O.rotPuddle,
    hasMap: !!pack.splatMap,
  };
  const cacheKey = () => 'dc46-splat|' + (flags.antiTile ? 'a' : 'n') + (flags.rotSlab ? 's' : '-') + (flags.rotPuddle ? 'p' : '-');
  const state = {
    patched: false, patchedAntiTile: false, patchedRotSlab: false, patchedRotPuddle: false,
    compileCount: 0, lastApplied: null, lastMissing: [], compileError: null,
  };

  const mat = new THREE.MeshStandardMaterial({
    name: typeof opts.name === 'string' ? opts.name : 'dc46_terrain_splat',
    color: 0xffffff, roughness: 1.0, metalness: 0.0,
    side: opts.side === undefined ? THREE.DoubleSide : opts.side,
    envMapIntensity: O.envMapIntensity,
  });
  mat.userData = mat.userData && typeof mat.userData === 'object' ? mat.userData : {};
  mat.userData.dcSplat = true;

  mat.onBeforeCompile = function (shader) {
    if (!shader || typeof shader !== 'object') return;
    // r147 getProgram: onBeforeCompile(parameters, renderer) — renderer 는 두 번째 인자
    const renderer = arguments.length > 1 ? arguments[1] : null;
    const webgl2 = !(renderer && renderer.capabilities && renderer.capabilities.isWebGL2 === false);
    const useAnti = flags.antiTile && webgl2;
    const rotSlab = useAnti && flags.rotSlab;
    const rotPuddle = useAnti && flags.rotPuddle;
    if (!shader.uniforms || typeof shader.uniforms !== 'object') shader.uniforms = {};
    for (const k of Object.keys(uniforms)) shader.uniforms[k] = uniforms[k];
    const vr = patchSplatVertex(String(shader.vertexShader || ''));
    if (!vr.ok) { state.compileError = 'vertex:' + vr.missing.join(','); return; }
    const fr = patchSplatFragment(String(shader.fragmentShader || ''), { antiTile: useAnti, rotSlab, rotPuddle, modernGeometry: !!(THREE.ShaderChunk && THREE.ShaderChunk.colorspace_fragment && !THREE.ShaderChunk.encodings_fragment) });
    if (!fr.ok) { state.compileError = 'fragment:' + fr.missing.join(','); state.lastMissing = fr.missing; return; }
    shader.vertexShader = vr.vertexShader;
    shader.fragmentShader = fr.fragmentShader;
    state.patched = true; state.patchedAntiTile = useAnti; state.patchedRotSlab = rotSlab; state.patchedRotPuddle = rotPuddle;
    state.compileCount += 1; state.lastApplied = fr.applied; state.lastMissing = []; state.compileError = null;
  };
  mat.customProgramCacheKey = function () { return cacheKey(); };

  const api = {
    module: MODULE_ID, version: MODULE_VERSION, options: O, uniforms, flags, state, pack,
    setSplatMap(tex) {
      if (tex !== null && tex !== undefined && typeof tex !== 'object') throw new TypeError('setSplatMap: 텍스처 또는 null');
      uniforms.tSplat.value = tex || null;
      uniforms.uUseSplatMap.value = tex ? 1 : 0;
      flags.hasMap = !!tex;
      return flags.hasMap;
    },
    setAntiTile(mode) {
      const m = typeof mode === 'string' ? mode : (mode ? 'rot2' : 'off');
      if (m !== 'auto' && m !== 'rot2' && m !== 'off') throw new RangeError('setAntiTile: auto|rot2|off');
      flags.antiTile = m !== 'off';
      mat.needsUpdate = true;
      return flags.antiTile;
    },
    setTime(t) { uniforms.uSplatTime.value = clamp(num(t, 0), 0, 1e6); return uniforms.uSplatTime.value; },
    setEnvIntensity(v) {
      const nv = isNum(v) ? clamp(v, 0.05, 4) : O.envMapIntensity;
      mat.envMapIntensity = nv;
      return nv;
    },
    dispose() { return disposeTerrainSplatMaterial(mat, O.ownsTextures); },
  };
  mat.userData.dcSplat = api;
  return mat;
}

export function disposeTerrainSplatMaterial(mat, ownsTextures) {
  if (!mat || typeof mat !== 'object') return { disposed: false, alreadyDisposed: false, materialDisposed: false, texturesDisposed: 0 };
  const api = mat.userData && mat.userData.dcSplat && typeof mat.userData.dcSplat === 'object' && mat.userData.dcSplat.module === MODULE_ID ? mat.userData.dcSplat : null;
  if (mat.userData && mat.userData.dcSplatDisposed) {
    return { disposed: true, alreadyDisposed: true, materialDisposed: false, texturesDisposed: 0 };
  }
  let texCount = 0;
  if (ownsTextures && api && api.pack) {
    const seen = new Set();
    for (const t of api.pack.ah.concat(api.pack.nr, api.pack.splatMap ? [api.pack.splatMap] : [])) {
      if (t && typeof t.dispose === 'function' && !seen.has(t)) { seen.add(t); t.dispose(); texCount += 1; }
    }
  }
  if (typeof mat.dispose === 'function') mat.dispose();
  if (mat.userData && typeof mat.userData === 'object') mat.userData.dcSplatDisposed = true;
  return { disposed: true, alreadyDisposed: false, materialDisposed: true, texturesDisposed: texCount };
}

/* ════════════════════════════════════════════════════════════════════════════
   2. PMREM IBL 환경광 — 프리셋 · 등급표 · setupSceneIBL
   ════════════════════════════════════════════════════════════════════════════ */
export const IBL_CUBE_SIZE_R147 = 256; // r147 PMREMGenerator.fromScene 고정 크기 (size 옵션 없음)
export const IBL_SIGMA_RANGE = Object.freeze([0, 0.5]);
export const IBL_SIGMA_DEFAULT = 0.04;

// research §2-1 코드 D-1: 달빛 야간 필드 패널 값 그대로 + 던전(횃불)·스튜디오(중성) 프리셋
export const IBL_PRESETS = Object.freeze({
  field: Object.freeze({
    ko: '달빛 야간 필드', bg: 0x060d13, sigma: 0.04,
    panels: Object.freeze([
      Object.freeze({ color: 0x9fc4ff, intensity: 1.55, w: 2.0, h: 1.2, pos: Object.freeze([-4.5, 6.6, 2.0]), look: null }),
      Object.freeze({ color: 0x24384a, intensity: 0.30, w: 12, h: 5.0, pos: Object.freeze([0, 7.4, -2.0]), look: null }),
      Object.freeze({ color: 0xff9a5c, intensity: 0.95, w: 11, h: 0.8, pos: Object.freeze([0, 1.25, -6.6]), look: null }),
      Object.freeze({ color: 0xffb070, intensity: 0.42, w: 5.0, h: 0.8, pos: Object.freeze([-6.2, 1.5, 1.6]), look: null }),
      Object.freeze({ color: 0x4f8fbe, intensity: 0.36, w: 6.0, h: 1.0, pos: Object.freeze([5.5, 1.9, 3.2]), look: null }),
      Object.freeze({ color: 0x101b14, intensity: 0.20, w: 14, h: 14, pos: Object.freeze([0, -1.4, 0]), look: Object.freeze([0, 0, 0]) }),
    ]),
  }),
  dungeon: Object.freeze({
    ko: '횃불 던전', bg: 0x050303, sigma: 0.04,
    panels: Object.freeze([
      Object.freeze({ color: 0xff8a3d, intensity: 1.35, w: 1.6, h: 1.6, pos: Object.freeze([-4.0, 2.6, 2.5]), look: null }),
      Object.freeze({ color: 0xff7a2e, intensity: 1.05, w: 1.6, h: 1.6, pos: Object.freeze([4.2, 2.4, -2.0]), look: null }),
      Object.freeze({ color: 0xffd7a0, intensity: 0.50, w: 3.0, h: 1.2, pos: Object.freeze([0, 2.2, -5.5]), look: null }),
      Object.freeze({ color: 0xffb070, intensity: 0.80, w: 3.0, h: 2.0, pos: Object.freeze([3.5, 3.2, 4.0]), look: null }),
      Object.freeze({ color: 0xffc890, intensity: 0.55, w: 3.0, h: 2.0, pos: Object.freeze([-3.5, 3.0, 3.5]), look: null }),
      Object.freeze({ color: 0x6a7fa8, intensity: 0.80, w: 8.0, h: 4.0, pos: Object.freeze([0, 6.0, 0]), look: Object.freeze([0, 0, 0]) }),
      Object.freeze({ color: 0x1a1410, intensity: 0.40, w: 10, h: 10, pos: Object.freeze([0, -1.0, 0]), look: Object.freeze([0, 0, 0]) }),
    ]),
  }),
  studio: Object.freeze({
    ko: '중성 스튜디오', bg: 0x0b0d12, sigma: 0.035,
    panels: Object.freeze([
      Object.freeze({ color: 0xfff1e2, intensity: 1.15, w: 4.0, h: 3.0, pos: Object.freeze([-3.5, 5.0, 3.5]), look: null }),
      Object.freeze({ color: 0x9fb4e0, intensity: 0.55, w: 5.0, h: 3.5, pos: Object.freeze([4.5, 3.0, 2.5]), look: null }),
      Object.freeze({ color: 0xff9a60, intensity: 0.75, w: 2.5, h: 1.2, pos: Object.freeze([0.5, 2.4, -5.5]), look: null }),
      Object.freeze({ color: 0x39465c, intensity: 0.30, w: 10, h: 6.0, pos: Object.freeze([0, 6.5, -1.0]), look: null }),
      Object.freeze({ color: 0x15171c, intensity: 0.25, w: 12, h: 12, pos: Object.freeze([0, -1.2, 0]), look: Object.freeze([0, 0, 0]) }),
    ]),
  }),
});
export const IBL_PRESET_KEYS = Object.freeze(Object.keys(IBL_PRESETS));

// research §2-1 재질별 envMapIntensity 등급표 [min, max] + 기본값(범위 안)
export const ENV_INTENSITY_TIERS = Object.freeze({
  steel: Object.freeze({ min: 1.2, max: 1.6, value: 1.40, ko: '강철·철 갑옷/검' }),
  gold: Object.freeze({ min: 1.3, max: 1.7, value: 1.50, ko: '황금·청동 장식' }),
  stone: Object.freeze({ min: 0.7, max: 1.0, value: 0.85, ko: '돌·성벽·석판' }),
  wood: Object.freeze({ min: 0.6, max: 0.9, value: 0.75, ko: '나무·판자' }),
  leather: Object.freeze({ min: 0.6, max: 0.9, value: 0.75, ko: '가죽·천·가방' }),
  skin: Object.freeze({ min: 0.5, max: 0.7, value: 0.60, ko: '피부' }),
  dirt: Object.freeze({ min: 0.8, max: 1.2, value: 1.00, ko: '흙·진흙 바닥' }),
  wet_ground: Object.freeze({ min: 1.5, max: 2.2, value: 1.85, ko: '젖은 바닥·웅덩이(splat)' }),
  rust: Object.freeze({ min: 0.8, max: 1.1, value: 0.95, ko: '녹슨 철' }),
});
export const ENV_INTENSITY_KEYS = Object.freeze(Object.keys(ENV_INTENSITY_TIERS));

// 이름 휴리스틱 — 명시 tier(userData.envTier / tierOf / tiers)가 없을 때만 사용
export const ENV_TIER_NAME_RULES = Object.freeze([
  Object.freeze({ tier: 'wet_ground', re: /puddle|wet|cobble|splat/i }),
  Object.freeze({ tier: 'rust', re: /rust/i }),
  Object.freeze({ tier: 'gold', re: /gold|brass|bronze/i }),
  Object.freeze({ tier: 'steel', re: /steel|iron|armor|armour|sword|blade/i }),
  Object.freeze({ tier: 'stone', re: /stone|rock|marble|slab|wall/i }),
  Object.freeze({ tier: 'wood', re: /wood|plank|timber|bark|pine|oak/i }),
  Object.freeze({ tier: 'leather', re: /leather|cloth|linen|tent|fabric/i }),
  Object.freeze({ tier: 'skin', re: /skin|face/i }),
  Object.freeze({ tier: 'dirt', re: /dirt|mud|soil|grass/i }),
]);

export function getEnvIntensity(tier, override) {
  const t = typeof tier === 'string' && hasOwn(ENV_INTENSITY_TIERS, tier) ? ENV_INTENSITY_TIERS[tier] : null;
  if (!t) return isNum(override) ? clamp(override, 0.05, 4) : 1.0; // 알 수 없는 등급 — override 또는 안전 기본 1.0
  if (isNum(override)) return clamp(override, t.min, t.max);       // 등급 범위 안으로 클램프
  return t.value;
}

export function tierForMaterialName(name) {
  if (typeof name !== 'string' || name.length === 0) return null;
  for (const r of ENV_TIER_NAME_RULES) if (r.re.test(name)) return r.tier;
  return null;
}

/* 재질 묶음에 등급별 envMapIntensity 적용 — r147 은 scene.environment 에도 material.envMapIntensity 가 곱해진다 */
export function applyEnvMapTiers(materials, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const report = { applied: 0, skipped: 0, byTier: {}, values: [], errors: [] };
  let list = [];
  if (Array.isArray(materials)) list = materials;
  else if (materials && typeof materials[Symbol.iterator] === 'function' && typeof materials !== 'string') list = Array.from(materials);
  else if (materials && typeof materials === 'object') list = Object.values(materials);
  for (const m of list) {
    if (!m || typeof m !== 'object') { report.skipped += 1; continue; }
    let tier = null;
    try {
      if (typeof o.tierOf === 'function') tier = o.tierOf(m);
      if (!tier && m.userData && typeof m.userData.envTier === 'string') tier = m.userData.envTier;
      if (!tier && o.tiers && typeof o.tiers === 'object') {
        if (typeof m.name === 'string' && typeof o.tiers[m.name] === 'string') tier = o.tiers[m.name];
        else if (typeof m.uuid === 'string' && typeof o.tiers[m.uuid] === 'string') tier = o.tiers[m.uuid];
      }
      if (!tier) tier = tierForMaterialName(m.name) || (typeof o.defaultTier === 'string' ? o.defaultTier : null);
    } catch (e) {
      report.errors.push(String(e && e.message ? e.message : e));
      report.skipped += 1;
      continue;
    }
    if (!tier || !hasOwn(ENV_INTENSITY_TIERS, tier)) { report.skipped += 1; continue; }
    const v = getEnvIntensity(tier, o.override);
    try { m.envMapIntensity = v; } catch (e) { report.errors.push(String(e && e.message ? e.message : e)); report.skipped += 1; continue; }
    report.applied += 1;
    report.byTier[tier] = (report.byTier[tier] || 0) + 1;
    report.values.push({ name: typeof m.name === 'string' ? m.name : '', tier, envMapIntensity: v });
  }
  return report;
}

/* 패널 씬 생성(정리 함수 포함) — preset 문자열 또는 커스텀 { bg, panels } */
export function createEnvPanelScene(THREE, preset) {
  assertThree(THREE, ['Scene', 'Color', 'PlaneGeometry', 'MeshBasicMaterial', 'Mesh'], ['DoubleSide']);
  let def; let name = null;
  if (typeof preset === 'string') {
    if (!hasOwn(IBL_PRESETS, preset)) throw new RangeError('createEnvPanelScene: 알 수 없는 프리셋 ' + preset);
    def = IBL_PRESETS[preset]; name = preset;
  } else if (preset && typeof preset === 'object' && Array.isArray(preset.panels)) {
    def = preset;
  } else {
    throw new TypeError('createEnvPanelScene: 프리셋 이름 또는 { bg, panels } 가 필요합니다');
  }
  if (!isNum(def.bg)) throw new TypeError('createEnvPanelScene: bg 색상(hex)이 필요합니다');
  if (def.panels.length < 1 || def.panels.length > 64) throw new RangeError('createEnvPanelScene: 패널은 1~64장이어야 합니다');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(def.bg);
  const owned = [];
  for (let i = 0; i < def.panels.length; i += 1) {
    const p = def.panels[i];
    if (!p || !isNum(p.color) || !isNum(p.intensity) || !isNum(p.w) || !isNum(p.h) || !Array.isArray(p.pos) || p.pos.length !== 3) {
      throw new TypeError('createEnvPanelScene: panels[' + i + '] 형식 오류');
    }
    const geo = new THREE.PlaneGeometry(clamp(p.w, 0.05, 200), clamp(p.h, 0.05, 200));
    const col = new THREE.Color(p.color).multiplyScalar(clamp(p.intensity, 0, 100));
    const mat = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(num(p.pos[0], 0), num(p.pos[1], 0), num(p.pos[2], 0));
    if (Array.isArray(p.look) && p.look.length === 3) mesh.lookAt(num(p.look[0], 0), num(p.look[1], 0), num(p.look[2], 0));
    else mesh.lookAt(0, 0, 0);
    scene.add(mesh);
    owned.push({ geo, mat });
  }
  let disposed = false;
  return {
    preset: name, scene, panels: owned.length,
    dispose() {
      if (disposed) return { disposed: true, alreadyDisposed: true, geometries: 0, materials: 0 };
      disposed = true;
      let g = 0; let m = 0;
      for (const o of owned) {
        if (o.geo && typeof o.geo.dispose === 'function') { o.geo.dispose(); g += 1; }
        if (o.mat && typeof o.mat.dispose === 'function') { o.mat.dispose(); m += 1; }
      }
      if (scene.background && typeof scene.background === 'object' && typeof scene.remove === 'function') {
        // scene.background 는 Color — dispose 대상 아님
      }
      return { disposed: true, alreadyDisposed: false, geometries: g, materials: m };
    },
  };
}

/* r147 PMREM 패널 베이크 — 반환된 rt 는 호출자 소유(폐기 시 rt.dispose()) */
export function bakePanelEnv(THREE, renderer, preset, sigmaOpt) {
  assertThree(THREE, ['PMREMGenerator']);
  if (!renderer || typeof renderer !== 'object') throw new TypeError('bakePanelEnv: renderer 가 필요합니다');
  const def = typeof preset === 'string' ? IBL_PRESETS[preset] : preset;
  const sigmaDefault = def && isNum(def.sigma) ? def.sigma : IBL_SIGMA_DEFAULT;
  const sigma = clamp(num(sigmaOpt, sigmaDefault), IBL_SIGMA_RANGE[0], IBL_SIGMA_RANGE[1]);
  const panel = createEnvPanelScene(THREE, preset);
  const pm = new THREE.PMREMGenerator(renderer);
  try {
    const rt = pm.fromScene(panel.scene, sigma); // r147: (scene, sigma, near, far) · 256 cubeUV 고정
    return rt;
  } finally {
    if (typeof pm.dispose === 'function') pm.dispose();
    panel.dispose();
  }
}

export const IBL_OPTION_KEYS = Object.freeze([
  'preset', 'sigma', 'hdrTexture', 'disposeHdr', 'applyTiers', 'tierOf', 'tiers', 'tierOverride', 'defaultTier', 'name',
]);

export function setupSceneIBL(THREE, renderer, scene, opts) {
  assertThree(THREE, ['PMREMGenerator', 'Scene', 'Color', 'PlaneGeometry', 'MeshBasicMaterial', 'Mesh'], ['DoubleSide']);
  if (!renderer || typeof renderer !== 'object') throw new TypeError('setupSceneIBL: renderer 가 필요합니다');
  if (!scene || typeof scene !== 'object') throw new TypeError('setupSceneIBL: scene 이 필요합니다');
  assertOptionsObject(opts, IBL_OPTION_KEYS, 'setupSceneIBL');
  const o = opts && typeof opts === 'object' ? opts : {};
  const preset = o.preset === undefined ? 'field' : o.preset;
  if (o.preset !== undefined && typeof o.preset !== 'string') throw new TypeError('setupSceneIBL: preset 은 문자열이어야 합니다');
  if (typeof preset === 'string' && !hasOwn(IBL_PRESETS, preset)) throw new RangeError('setupSceneIBL: 알 수 없는 프리셋 ' + preset);
  if (o.hdrTexture !== undefined && o.hdrTexture !== null && typeof o.hdrTexture !== 'object') throw new TypeError('setupSceneIBL: hdrTexture 는 텍스처여야 합니다');
  const presetDef = IBL_PRESETS[preset];
  const sigma = clamp(num(o.sigma, presetDef.sigma), IBL_SIGMA_RANGE[0], IBL_SIGMA_RANGE[1]);

  const state = {
    preset, sigma, mode: o.hdrTexture ? 'hdr' : 'panels', bakeCount: 0, disposed: false,
    rt: null, prevEnv: scene.environment === undefined ? null : scene.environment, lastTiers: null, name: typeof o.name === 'string' ? o.name : 'dc46_ibl',
  };

  let hdrSource = o.hdrTexture || null;
  function bake(candPreset, candSigma, candMode = state.mode) {
    if (candMode === 'hdr') {
      if (!hdrSource) throw new Error('rebake: HDR source was disposed; select a panel preset');
      const pm = new THREE.PMREMGenerator(renderer);
      try {
        if (typeof pm.compileEquirectangularShader === 'function') pm.compileEquirectangularShader();
        return pm.fromEquirectangular(hdrSource);
      } finally {
        if (typeof pm.dispose === 'function') pm.dispose();
      }
    }
    return bakePanelEnv(THREE, renderer, candPreset === undefined ? state.preset : candPreset, candSigma === undefined ? state.sigma : candSigma);
  }

  function swapIn(rt) {
    const old = state.rt;
    state.rt = rt;
    scene.environment = rt.texture;
    state.bakeCount += 1;
    if (old && old !== rt && typeof old.dispose === 'function') old.dispose();
  }

  const first = bake();
  swapIn(first);
  if (hdrSource && o.disposeHdr === true && typeof hdrSource.dispose === 'function') {
    hdrSource.dispose();
    hdrSource = null;
  }

  let lastDisposeReport = null;
  const handle = {
    module: MODULE_ID, name: state.name,
    get preset() { return state.preset; },
    get rt() { return state.rt; },
    get texture() { return state.rt ? state.rt.texture : null; },
    setTiers(materials, tierOpts) {
      const rep = applyEnvMapTiers(materials, Object.assign({ tierOf: o.tierOf, tiers: o.tiers, override: o.tierOverride, defaultTier: o.defaultTier }, tierOpts || {}));
      state.lastTiers = rep;
      return rep;
    },
    rebake(next) {
      if (state.disposed) return null;
      const nx = typeof next === 'string' ? { preset: next } : (next && typeof next === 'object' ? next : {});
      let candPreset = state.preset; let candSigma = state.sigma; let candMode = state.mode;
      if (nx.preset !== undefined) {
        if (typeof nx.preset !== 'string' || !hasOwn(IBL_PRESETS, nx.preset)) throw new RangeError('rebake: 알 수 없는 프리셋 ' + String(nx.preset));
        candPreset = nx.preset;
        candSigma = clamp(num(nx.sigma, IBL_PRESETS[nx.preset].sigma), IBL_SIGMA_RANGE[0], IBL_SIGMA_RANGE[1]);
        candMode = 'panels';
      } else if (nx.sigma !== undefined) {
        candSigma = clamp(num(nx.sigma, state.sigma), IBL_SIGMA_RANGE[0], IBL_SIGMA_RANGE[1]);
      }
      const rt = bake(candPreset, candSigma, candMode); // 실패하면 여기서 throw → 기존 환경 유지(fail-closed)
      state.preset = candPreset; state.sigma = candSigma; state.mode = candMode;
      swapIn(rt);                             // 성공 시에만 교체 + 이전 rt.dispose()
      return handle.stats();
    },
    stats() {
      return {
        preset: state.preset, sigma: state.sigma, mode: state.mode, bakeCount: state.bakeCount, disposed: state.disposed,
        cubeSize: IBL_CUBE_SIZE_R147, rtWidth: state.rt ? state.rt.width : 0, rtHeight: state.rt ? state.rt.height : 0,
        textureAttached: !!state.rt && scene.environment === state.rt.texture,
        textureIsRenderTarget: !!(state.rt && state.rt.texture),
        tiers: state.lastTiers ? { applied: state.lastTiers.applied, skipped: state.lastTiers.skipped, byTier: state.lastTiers.byTier } : null,
        prevEnvironmentWasNull: state.prevEnv === null || state.prevEnv === undefined,
      };
    },
    dispose() {
      if (state.disposed) return Object.assign({}, lastDisposeReport, { alreadyDisposed: true });
      let restored = false;
      const tex = state.rt ? state.rt.texture : null;
      if (scene.environment === tex) {
        const prev = state.prevEnv === tex ? null : state.prevEnv;
        scene.environment = prev === undefined ? null : prev;
        restored = true;
      }
      let rtDisposed = false;
      if (state.rt && typeof state.rt.dispose === 'function') { state.rt.dispose(); rtDisposed = true; }
      state.disposed = true;
      lastDisposeReport = {
        disposed: true, alreadyDisposed: false, rtDisposed, environmentRestored: restored,
        preset: state.preset, bakeCount: state.bakeCount,
      };
      return lastDisposeReport;
    },
  };
  if (Array.isArray(o.applyTiers) || (o.applyTiers && typeof o.applyTiers === 'object')) handle.setTiers(o.applyTiers);
  return handle;
}

/* ════════════════════════════════════════════════════════════════════════════
   3. Instanced 블롭·콘택트 섀도 풀 — 64액터 1드로우콜
   ════════════════════════════════════════════════════════════════════════════ */
export const BLOB_DEFAULTS = Object.freeze({
  max: 64, maxCap: 256, minCap: 1,
  widthFactor: 1.25,        // 쿼드 = 액터 폭 × 1.15~1.35
  opacity: 0.65,            // 중심 alpha 0.55~0.75
  yOffset: 0.012,           // 지면 + 0.010~0.015 (z-fight·웅덩이 안전)
  jumpScale: 0.4,           // 점프 높이 h: scale × (1 + h·0.4)
  jumpOpacityDecay: 0.5,    // opacity × max(0.15, 1 − h·0.5)
  minOpacityFactor: 0.15,
  baseWidth: 1.0,
  dark: 1.0,
  renderOrder: 2,
  name: 'dc46_blob_shadows',
});
export const BLOB_OPTION_KEYS = Object.freeze([
  'max', 'scene', 'parent', 'widthFactor', 'opacity', 'yOffset', 'jumpScale', 'jumpOpacityDecay',
  'minOpacityFactor', 'baseWidth', 'dark', 'renderOrder', 'name',
]);
export const BLOB_FLAG_DISCARD = 0.004;   // alpha < 0.004 → discard
export const BLOB_PROFILE = Object.freeze({ inner: 0.88, mid: 0.48, midRadius: 0.55 });

export const BLOB_VERTEX_SHADER = [
  'attribute float aOpacity;',
  'varying vec2 vBlobUv;',
  'varying float vBlobOp;',
  'void main() {',
  '  vBlobUv = uv;',
  '  vBlobOp = aOpacity;',
  '  vec4 wp = instanceMatrix * vec4( position, 1.0 );',
  '  gl_Position = projectionMatrix * modelViewMatrix * wp;',
  '}',
].join('\n');

export const BLOB_FRAGMENT_SHADER = [
  'uniform float uDark;',
  'varying vec2 vBlobUv;',
  'varying float vBlobOp;',
  'float dcBlobAlpha( float r ) {',
  '  r = clamp( r, 0.0, 1.0 );',
  '  return r < 0.55 ? mix( 0.88, 0.48, r / 0.55 ) : mix( 0.48, 0.0, ( r - 0.55 ) / 0.45 );',
  '}',
  'void main() {',
  '  vec2 c = vBlobUv - 0.5;',
  '  float a = dcBlobAlpha( length( c ) * 2.0 ) * vBlobOp * uDark;',
  '  if ( a < 0.004 ) discard;',
  '  gl_FragColor = vec4( 0.0, 0.0, 0.0, a );',
  '}',
].join('\n');

/* 방사형 프로파일 r∈[0,1] → alpha (GLSL dcBlobAlpha 와 동일식) */
export function blobAlphaAtRadius(r) {
  const t = clamp(num(r, 1), 0, 1);
  if (t < BLOB_PROFILE.midRadius) return BLOB_PROFILE.inner + (BLOB_PROFILE.mid - BLOB_PROFILE.inner) * (t / BLOB_PROFILE.midRadius);
  return BLOB_PROFILE.mid + (0 - BLOB_PROFILE.mid) * ((t - BLOB_PROFILE.midRadius) / (1 - BLOB_PROFILE.midRadius));
}

export function normalizeBlobOptions(opts) {
  const src = opts && typeof opts === 'object' ? opts : {};
  const maxIn = Math.round(num(src.max, BLOB_DEFAULTS.max));
  return Object.freeze({
    max: clamp(maxIn, BLOB_DEFAULTS.minCap, BLOB_DEFAULTS.maxCap),
    widthFactor: clamp(num(src.widthFactor, BLOB_DEFAULTS.widthFactor), 0.5, 2.5),
    opacity: clamp(num(src.opacity, BLOB_DEFAULTS.opacity), 0, 1),
    yOffset: clamp(num(src.yOffset, BLOB_DEFAULTS.yOffset), 0, 0.25),
    jumpScale: clamp(num(src.jumpScale, BLOB_DEFAULTS.jumpScale), 0, 1.5),
    jumpOpacityDecay: clamp(num(src.jumpOpacityDecay, BLOB_DEFAULTS.jumpOpacityDecay), 0, 1.5),
    minOpacityFactor: clamp(num(src.minOpacityFactor, BLOB_DEFAULTS.minOpacityFactor), 0, 1),
    baseWidth: clamp(num(src.baseWidth, BLOB_DEFAULTS.baseWidth), 0.05, 40),
    dark: clamp(num(src.dark, BLOB_DEFAULTS.dark), 0, 2),
    renderOrder: clamp(Math.round(num(src.renderOrder, BLOB_DEFAULTS.renderOrder)), -10, 100),
    name: typeof src.name === 'string' && src.name.length > 0 ? src.name : BLOB_DEFAULTS.name,
  });
}

/* 액터 1명 → 블롭 1장 계산 (순수 · fail-closed) */
export function computeBlobEntry(actor, opts) {
  const O = opts && typeof opts === 'object' ? normalizeBlobOptions(opts) : BLOB_DEFAULTS;
  if (!actor || typeof actor !== 'object' || actor.visible === false || actor.hidden === true) {
    return { visible: false, x: 0, y: 0, z: 0, scale: 0, opacity: 0, height: 0, width: 0 };
  }
  const x = clamp(num(actor.x, 0), -MAX_COORD, MAX_COORD);
  const z = clamp(num(actor.z, 0), -MAX_COORD, MAX_COORD);
  const groundY = clamp(num(actor.groundY, num(actor.ground, 0)), -MAX_COORD, MAX_COORD);
  let width = NaN;
  if (isNum(actor.width)) width = actor.width;
  else if (isNum(actor.size)) width = actor.size;
  else if (isNum(actor.radius)) width = actor.radius * 2;
  if (!isNum(width)) width = O.baseWidth;
  width = clamp(width, 0.05, 40);
  const h = clamp(num(actor.height, num(actor.jump, 0)), 0, 200);
  const baseOp = clamp(num(actor.opacity, O.opacity), 0, 1);
  const scale = width * O.widthFactor * (1 + h * O.jumpScale);
  const opacity = baseOp * Math.max(O.minOpacityFactor, 1 - h * O.jumpOpacityDecay);
  return { visible: opacity > 0.0005 && scale > 0, x, y: groundY + O.yOffset, z, scale, opacity, height: h, width };
}

/* 인스턴스 행렬(열 우선 4×4): XZ 평면 쿼드 → diag(s,1,s) + 이동(x,y,z) */
export function writeBlobInstanceMatrix(out, index, x, y, z, scale) {
  if (!out || typeof out.length !== 'number' || !Number.isInteger(index) || index < 0) return false;
  const o = index * 16;
  if (out.length < o + 16) return false;
  const s = isNum(scale) && scale > 0 ? scale : 0;
  const px = clamp(num(x, 0), -MAX_COORD, MAX_COORD);
  const py = clamp(num(y, 0), -MAX_COORD, MAX_COORD);
  const pz = clamp(num(z, 0), -MAX_COORD, MAX_COORD);
  out[o] = s; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 0;
  out[o + 4] = 0; out[o + 5] = 1; out[o + 6] = 0; out[o + 7] = 0;
  out[o + 8] = 0; out[o + 9] = 0; out[o + 10] = s; out[o + 11] = 0;
  out[o + 12] = px; out[o + 13] = py; out[o + 14] = pz; out[o + 15] = 1;
  return true;
}

export function createBlobShadowPool(THREE, opts) {
  assertThree(THREE, ['PlaneGeometry', 'InstancedMesh', 'InstancedBufferAttribute', 'ShaderMaterial'], ['DynamicDrawUsage']);
  assertOptionsObject(opts, BLOB_OPTION_KEYS, 'createBlobShadowPool');
  const src = opts && typeof opts === 'object' ? opts : {};
  const max = src.max === undefined ? BLOB_DEFAULTS.max : src.max;
  if (!isNum(max) || !Number.isInteger(max) || max < BLOB_DEFAULTS.minCap || max > BLOB_DEFAULTS.maxCap) {
    throw new RangeError('createBlobShadowPool: max 는 ' + BLOB_DEFAULTS.minCap + '~' + BLOB_DEFAULTS.maxCap + ' 정수여야 합니다');
  }
  if (src.opacity !== undefined && (!isNum(src.opacity) || src.opacity < 0 || src.opacity > 1)) throw new RangeError('createBlobShadowPool: opacity 는 0~1');
  if (src.widthFactor !== undefined && (!isNum(src.widthFactor) || src.widthFactor < 1 || src.widthFactor > 2)) throw new RangeError('createBlobShadowPool: widthFactor 는 1~2');
  if (src.yOffset !== undefined && (!isNum(src.yOffset) || src.yOffset < 0 || src.yOffset > 0.2)) throw new RangeError('createBlobShadowPool: yOffset 은 0~0.2');
  if (src.minOpacityFactor !== undefined && (!isNum(src.minOpacityFactor) || src.minOpacityFactor < 0 || src.minOpacityFactor > 1)) throw new RangeError('createBlobShadowPool: minOpacityFactor 는 0~1');
  const O = normalizeBlobOptions(src);

  const geo = new THREE.PlaneGeometry(1, 1);
  if (typeof geo.rotateX !== 'function') throw new TypeError('createBlobShadowPool: PlaneGeometry.rotateX 누락');
  geo.rotateX(-Math.PI / 2);                       // XZ 평면, 밑면 중심
  const aOp = new THREE.InstancedBufferAttribute(new Float32Array(O.max), 1);
  if (typeof aOp.setUsage === 'function') aOp.setUsage(THREE.DynamicDrawUsage);
  if (typeof geo.setAttribute === 'function') geo.setAttribute('aOpacity', aOp);

  const mat = new THREE.ShaderMaterial({
    name: O.name + '_mat',
    uniforms: { uDark: { value: O.dark } },
    vertexShader: BLOB_VERTEX_SHADER,
    fragmentShader: BLOB_FRAGMENT_SHADER,
    transparent: true, depthWrite: false, depthTest: true,
    // 핫픽스 — 바닥과의 깊이 비교 안정화(polygonOffset)로 원거리 뷰 z-fighting 방지
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, O.max);
  mesh.name = O.name;
  mesh.frustumCulled = false;                      // r147 에는 computeBoundingSphere 가 없으므로 수동 토글 전제
  mesh.renderOrder = O.renderOrder;
  mesh.count = 0;
  if (mesh.instanceMatrix && typeof mesh.instanceMatrix.setUsage === 'function') mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.userData = mesh.userData && typeof mesh.userData === 'object' ? mesh.userData : {};
  mesh.userData.dcBlobPool = true;

  const parent = src.parent || src.scene || null;
  if (parent && typeof parent.add === 'function') parent.add(mesh);
  if ('visible' in mesh) mesh.visible = true;

  const state = { disposed: false, updateCalls: 0, lastCount: 0, lastDropped: 0, peak: 0, addedToParent: !!(parent && typeof parent.add === 'function') };
  let lastDispose = null;

  const pool = {
    module: MODULE_ID, mesh, max: O.max, options: O,
    get count() { return mesh.count; },
    get disposed() { return state.disposed; },
    update(actors) {
      if (state.disposed) return { count: 0, dropped: 0, total: 0, disposed: true };
      const list = actors && typeof actors.length === 'number' && typeof actors !== 'string' ? actors : [];
      const arr = mesh.instanceMatrix && mesh.instanceMatrix.array ? mesh.instanceMatrix.array : null;
      const opArr = aOp.array;
      if (!arr || arr.length < O.max * 16 || !opArr || opArr.length < O.max) {
        state.lastCount = 0; state.lastDropped = 0;
        mesh.count = 0;
        return { count: 0, dropped: 0, total: list.length, error: 'buffer-missing' };
      }
      let n = 0;
      for (let i = 0; i < list.length; i += 1) {
        if (n >= O.max) break;
        const e = computeBlobEntry(list[i], O);
        if (!e.visible) continue;
        if (!writeBlobInstanceMatrix(arr, n, e.x, e.y, e.z, e.scale)) continue;
        opArr[n] = e.opacity;
        n += 1;
      }
      const total = list.length;
      const dropped = total > O.max ? total - O.max : 0;
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      aOp.needsUpdate = true;
      state.updateCalls += 1; state.lastCount = n; state.lastDropped = dropped;
      if (n > state.peak) state.peak = n;
      return { count: n, dropped, total };
    },
    clear() {
      if (state.disposed) return 0;
      mesh.count = 0; state.lastCount = 0;
      if (mesh.instanceMatrix) mesh.instanceMatrix.needsUpdate = true;
      aOp.needsUpdate = true;
      return 0;
    },
    setVisible(v) { if (!state.disposed && mesh) mesh.visible = !!v; return !!(mesh && mesh.visible); },
    setDark(v) {
      const d = clamp(num(v, O.dark), 0, 2);
      if (mat.uniforms && mat.uniforms.uDark) mat.uniforms.uDark.value = d;
      return d;
    },
    stats() {
      return { max: O.max, count: mesh ? mesh.count : 0, peak: state.peak, updateCalls: state.updateCalls, lastDropped: state.lastDropped, disposed: state.disposed, visible: !!(mesh && mesh.visible), drawObjects: 1 };
    },
    dispose() {
      if (state.disposed) return Object.assign({}, lastDispose, { alreadyDisposed: true });
      let removed = false;
      if (mesh && mesh.parent && typeof mesh.parent.remove === 'function') { mesh.parent.remove(mesh); removed = true; }
      if (typeof geo.dispose === 'function') geo.dispose();
      if (typeof mat.dispose === 'function') mat.dispose();
      state.disposed = true;
      if (mesh) mesh.count = 0;
      state.lastCount = 0;
      lastDispose = { disposed: true, alreadyDisposed: false, geometryDisposed: true, materialDisposed: true, removedFromParent: removed, count: 0 };
      return lastDispose;
    },
  };
  return pool;
}

export default {
  MODULE_ID, MODULE_VERSION,
  createTerrainSplatMaterial, disposeTerrainSplatMaterial, configureSplatTextures,
  computeHeightWeights, applyPuddleSurface, normalizeSplatOptions, patchSplatFragment, patchSplatVertex, splatPackUrls,
  SPLAT_LAYER_IDS, SPLAT_LAYER_META, SPLAT_TILE_METERS, SPLAT_ROTATE, SPLAT_DEFAULTS, SPLAT_PACK_FILES, SPLAT_PACK_DIR,
  setupSceneIBL, bakePanelEnv, createEnvPanelScene, applyEnvMapTiers, getEnvIntensity, tierForMaterialName,
  IBL_PRESETS, IBL_PRESET_KEYS, ENV_INTENSITY_TIERS, ENV_INTENSITY_KEYS, IBL_CUBE_SIZE_R147,
  createBlobShadowPool, computeBlobEntry, writeBlobInstanceMatrix, blobAlphaAtRadius, normalizeBlobOptions,
  BLOB_DEFAULTS, BLOB_PROFILE, BLOB_VERTEX_SHADER, BLOB_FRAGMENT_SHADER,
};
