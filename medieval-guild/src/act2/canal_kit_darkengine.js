// canal_kit_darkengine.js — 《다크 솔트: 꺼져가는 등불의 순례》 다크엔진 공식 운하 키트 12종 + 선박 3종 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 확정(2026-12-26): 운하 키트 시안(concept-canal-kit-sheet-v1.png) 12종 + 선박 3종
//   (vessel-canal-rowboat-concept.png · vessel-cargo-barge-concept.png · vessel-large-carrack-concept.png)을
//   nature_darkengine.js(PR #798) · castle_kit_darkengine.js(PR #802)와 같은 표준 모듈 + 쇼케이스로 구축한다.
//   "운하는 직접 지을껀 아니도 단계별로 자재랑 골드모으면 진화하는걸로" → 0~1단계 흙 제방/직선·곡선·T자 수로,
//   2~3단계 가동식 목조 수문·아치 돌다리·계류 부두·선착장·목조 크레인·등대.
//
//   ① createCanalStyle({ seed }) — 절차 PBR 텍스처(외부 이미지 0) + 공용 타일 머티리얼 세트
//      · 석재(회청색 풍화 석조) · 다듬은 돌 · 젖은 기단석 · 판석 포장 · 통나무/판재 · 흙 · 천막/돛 …
//      · 월드 공간 수면 부근 이끼·젖은 오염 셰이더 훅(onBeforeCompile)
//   ② createCanalWaterMaterial({ flow }) — 물 흐름 셰이더(흐름 줄무늬 · 잔물결 · 포말) — 시간 uTime
//   ③ 모듈형 6m 그리드 운하 키트(createCanalKit) — 12종(MODULE_CATALOG):
//      직선 수로 · 곡선 수로 · T자 합류부 · 흙 제방(0~1단계) · 가동식 목조 수문(열림↔닫힘 애니메이션 API)
//      · 1연/2연 아치 돌다리 · 계류 부두 · 선착장 · 계단 선착장 · 목조 크레인 · 등대
//   ④ 선박 3종(createVessel) — 운하 나룻배 · 물자 수송 바지선 · 대형 범선 캐랙
//      · 로프트 선체(Loft Hull) · 부력 피치/롤 흔들림(update) · 수로/항구 이동 데모
//   ⑤ createCanalComposition({ seed }) — 운하 전체 조감: 흙 제방→수로→수문→아치교→부두·크레인·선착장→등대·항구
//      · 수문 열기↔닫기(상류 수위 상승 0.42m + 하류 포말) · 선박 3종 항해/정박 · PR #798 nature_darkengine 강변 버드나무·각진 이끼 바위 연동
//
// · 외부 이미지 0 · 외부 URL 0 · 순수 Three.js r169 로컬 벤더 · Math.random 금지(시드 mulberry32)
// · 미리보기: medieval-guild/canal-showcase.html · QA: qa/test_canal_kit_darkengine.mjs
// · 기존 게임 파일(act1.html · act1_hometown_darkengine.js · act1_east_field_darkengine.js) 무수정
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from '../../vendor/three/three.module.min.js';
import {
  createFracturedRockPool, createTreeLibrary, scatterLandscape,
  distanceToPolyline, nearestOnPolyline,
  fbm2, mulberry32, hashSeed, clamp, lerp, smoothstep01
} from '../act1/nature_darkengine.js';

export const MODULE_ID = 'canal_kit_darkengine';
export const MODULE_VERSION = '2.0.0';
export const DEFAULT_SEED = 0xca7a1;
export const TAU = Math.PI * 2;

/* ═════════════════════════════════════════════════════════════════════════════
   0. 6m 그리드 · 기준 좌표계 · 모듈 카탈로그 12종 · 선박 3종 · 기준선(CANAL_STANDARD)
   ═════════════════════════════════════════════════════════════════════════════ */
export const CANAL_GRID = Object.freeze({
  tile: 20,            // 메인 모듈 1칸 (X·Z 20m) — 수로 14m + 좌우 호안 3m
  module: 20,
  waterWidth: 14.0,    // 메인 수로 폭 (m) — 현실 규격 (물자 수송 바지선 2척 좌우 교행)
  waterHalf: 7.0,
  waterY: 0,           // 수면 기준 높이 (m)
  bedY: -2.6,          // 수로 바닥 (m)
  quayY: 3.0,          // 석조 호안 상단(통행로) 높이 (m)
  curbH: 0.16,         // 호안 안쪽 갓돌 높이 (m)
  wallThick: 0.75,     // 곡선 호안 벽 두께 (m)
  quayWidth: 3.0,      // 호안 통행로 폭 (m)
  archRadius: 7.5,     // 아치 반폭 — 타원 아치 (m)
  archSpring: 0.4,     // 아치 시작 높이 (m)
  archRise: 5.4,       // 아치 정점 높이 (수면 기준, m) — 바지선 돛대 3.45m + 여유 1.95m
  deckRise: 3.4,       // 교면 정점이 호안 상단보다 솟는 높이 (m)
  bridgeWidth: 4.6,    // 교면 폭 (X 방향, m)
  branchWaterWidth: 6.5,
  branchWaterHalf: 3.25
});

export const MODULE_IDS = Object.freeze([
  'canal-straight', 'canal-curve', 'canal-t-junction', 'canal-embankment',
  'lock-gate', 'bridge-arch-single', 'bridge-arch-double', 'mooring-quay',
  'wooden-dock', 'stone-stair-landing', 'wooden-crane-dock', 'lighthouse',
  'branch-straight', 'branch-bridge-wood'
]);

export const MODULE_CATALOG = Object.freeze([
  Object.freeze({ id: 'canal-straight', index: 1, group: 'canal', stage: 1, icon: '🛶', label: '직선 수로', en: 'STRAIGHT CANAL 14m', tag: '메인 폭 14m · 석조 호안 3m · 물가 계단 · 배수 그레이트' }),
  Object.freeze({ id: 'canal-curve', index: 2, group: 'canal', stage: 1, icon: '↩️', label: '곡선 수로', en: 'CURVED CANAL 14m', tag: '90° 곡선 호안 (r 7~21m) · 둥근 수로 벽' }),
  Object.freeze({ id: 'canal-t-junction', index: 3, group: 'canal', stage: 1, icon: '🔀', label: 'T자 합류부', en: 'T-JUNCTION 14m+6.5m', tag: '메인 14m + 지선 6.5m 합류 · 모서리 받침 돌' }),
  Object.freeze({ id: 'canal-embankment', index: 4, group: 'canal', stage: 1, icon: '⛏️', label: '흙 제방', en: 'EARTH EMBANKMENT', tag: '0~1단계 초기 공사 · 말뚝 가설벽 · 자루 · 판재' }),
  Object.freeze({ id: 'lock-gate', index: 5, group: 'lock', stage: 2, icon: '🚪', label: '가동식 목조 수문', en: 'MOVABLE LOCK GATE 14m', tag: '문짝 2짝(각 6.5m) · 윈치 · 쇠사슬 · 통로 폭 13m · 물살 포말' }),
  Object.freeze({ id: 'bridge-arch-single', index: 6, group: 'bridge', stage: 2, icon: '🌉', label: '1연 아치 돌다리', en: 'SINGLE-ARCH BRIDGE', tag: '타원 아치 개구부 15m × 높이 5.4m · 혹등 판석 교면 · 램프등' }),
  Object.freeze({ id: 'bridge-arch-double', index: 7, group: 'bridge', stage: 2, icon: '🌉', label: '2연 아치 돌다리', en: 'DOUBLE-ARCH BRIDGE', tag: '메인 아치 15m + 둑 옆 보행 아치 · 혹등 교면' }),
  Object.freeze({ id: 'mooring-quay', index: 8, group: 'harbor', stage: 2, icon: '⚓', label: '계류 부두', en: 'MOORING QUAY', tag: '석조 부두 6.5m · 계류 말뚝 10기 · 쇠고리 · 밧줄' }),
  Object.freeze({ id: 'wooden-dock', index: 9, group: 'harbor', stage: 2, icon: '🏮', label: '선착장', en: 'WOODEN DOCK', tag: '널빤지 잔교 9m · 말뚝 · 사다리 · 등불 기둥' }),
  Object.freeze({ id: 'stone-stair-landing', index: 10, group: 'harbor', stage: 2, icon: '🪜', label: '계단 선착장', en: 'STONE STAIR LANDING', tag: '성곽 흉벽 석조 계단 9단 · 물속까지 넓은 계단' }),
  Object.freeze({ id: 'wooden-crane-dock', index: 11, group: 'harbor', stage: 3, icon: '🏗️', label: '목조 크레인', en: 'WOODEN CRANE DOCK', tag: 'A프레임 목조 크레인 7.6m · 도르래 · 갈고리 · 화물' }),
  Object.freeze({ id: 'lighthouse', index: 12, group: 'harbor', stage: 3, icon: '🗼', label: '등대', en: 'LIGHTHOUSE', tag: '원형 석탑 7.6m · 유리 등실 · 황동 돔 · 외돌계단' }),
  Object.freeze({ id: 'branch-straight', index: 13, group: 'branch', stage: 1, icon: '🌿', label: '지선 수로', en: 'BRANCH CANAL 6.5m', tag: '지선 폭 6.5m · 나룻배 통행 · 호안 3m' }),
  Object.freeze({ id: 'branch-bridge-wood', index: 14, group: 'branch', stage: 2, icon: '🌉', label: '지선 나무다리', en: 'BRANCH WOODEN BRIDGE', tag: '트레슬 목조 다리 · 하부 통과 높이 3.35m · 나룻배 여유 통과' })
]);

export const VESSEL_IDS = Object.freeze(['canal-rowboat', 'cargo-barge', 'large-carrack']);

export const VESSELS = Object.freeze({
  'canal-rowboat': Object.freeze({
    id: 'canal-rowboat', index: 1, icon: '🛶', label: '운하 나룻배', en: 'CANAL ROWBOAT',
    tag: '길이 4.3m · 노 2자루 · 뱃머리 등불 · 심지 없는 목조 클링커 선체',
    length: 4.3, beam: 1.42, depth: 0.52, sheer: 0.42, draft: 0.30, height: 1.35,
    masts: 0, oars: 2, concept: 'downloads/vessel-canal-rowboat-concept.png'
  }),
  'cargo-barge': Object.freeze({
    id: 'cargo-barge', index: 2, icon: '⛵', label: '물자 수송 바지선', en: 'CARGO BARGE',
    tag: '길이 9.2m · 낮은 돛대 · 화물 자루·나무 상자·통 · 천막 지붕',
    length: 9.2, beam: 2.56, depth: 1.12, sheer: 0.94, draft: 0.52, height: 3.45,
    masts: 1, oars: 0, concept: 'downloads/vessel-cargo-barge-concept.png'
  }),
  'large-carrack': Object.freeze({
    id: 'large-carrack', index: 3, icon: '🚢', label: '대형 범선 캐랙', en: 'LARGE CARRACK',
    tag: '길이 22m · 3돛대 · 까마귀 둥지 · 선미 성루 · 등불 · 돛을 걷어 올린 돛대',
    length: 22, beam: 6.4, depth: 3.2, sheer: 2.6, draft: 2.1, height: 19.5,
    masts: 3, oars: 0, concept: 'downloads/vessel-large-carrack-concept.png'
  })
});

/** 다크엔진 운하 키트 표준 기준선 — QA(test_canal_kit_darkengine.mjs)가 이 수치로 통과/실패를 판정한다. */
export const CANAL_STANDARD = Object.freeze({
  version: '2.0.0',
  moduleCount: 14,
  vesselCount: 3,
  grid: Object.freeze({
    tile: 20, waterWidth: 14.0, waterHalf: 7.0, waterY: 0, bedY: -2.6, quayY: 3.0, curbH: 0.16, quayWidth: 3.0,
    archRadius: 7.5, archSpring: 0.4, archRise: 5.4, deckRise: 3.4, bridgeWidth: 4.6, branchWaterWidth: 6.5, branchWaterHalf: 3.25
  }),
  texture: Object.freeze({ size: 256, minStd: 0.02, tileMetersStone: 4, tileMetersWood: 2, tileMetersEarth: 4 }),
  water: Object.freeze({ flowSpeed: 0.62, harborFlowSpeed: 0.14, flowStripeMin: 0.28, waveScaleCanal: 1.0, waveScaleHarbor: 0.85 }),
  lock: Object.freeze({
    openAngle: 1.66,            // rad — 문짝 최대 개방각 (약 95°)
    animSpeed: 1.15,            // 1/s — 0↔1 전환 속도
    passableT: 0.82,            // 통행 가능 열림 비율
    leafCount: 2,
    pierInner: 6.5,             // 교각 수로 쪽 면 z = ±6.5 → 통로 폭 13m
    pierTopY: 5.2,              // 교각 상단 높이 (m)
    doorWidth: 6.5, doorHeight: 3.8, doorTop: 2.9, doorBottom: -0.9,
    upstreamRiseClosed: 0.42,   // m — 수문 닫힘 시 상류 수위 상승
    gearTeeth: 12, gearRadius: 0.7, chainCount: 4, foamOpacityClosed: 0.85
  }),
  passage: Object.freeze({
    minClearWidth: 10.0,             // 수문·아치교 통로 최소 폭 (m)
    bridgeClearWidthWater: 15.0,      // 아치 개구부 폭 (수면)
    bridgeClearHeight: 5.4,           // 아치 정점 하부 높이 (수면 기준, m)
    bridgeClearWidthAtBargeMast: 11.88, // 바지선 돛대 높이(3.45m)에서의 아치 통과 폭 (m)
    lockClearWidth: 13.0,             // 수문 통로 폭 (좌우 교각 안쪽 면 사이, m)
    lockClearHeight: 5.2,             // 수문 교각 상단 높이 (통로 상부 장애물 0, m)
    branchClearHeight: 3.35,          // 지선 나무다리 하부 통과 높이 (m)
    passingLaneZ: 2.5,                // 바지선 교행 차로 반간격 (z = ±2.5m)
    passingGapMin: 1.5                // 교행 여유 간격 최소 (m)
  }),
  branchBridge: Object.freeze({ underClearance: 3.35, deckRise: 0.45, halfSpanX: 7.6, halfWidthZ: 1.4 }),
  vessel: Object.freeze({
    buoyancyPitchAmp: 0.026, buoyancyRollAmp: 0.044, bobAmp: 0.07,
    rowboatLength: 4.3, bargeLength: 9.2, carrackLength: 22,
    carrackMasts: 3, bargeMasts: 1, rowboatOars: 2,
    rowboatMinSpeed: 1.2, bargeAxisSpeed: 1.05, rowboatAxisSpeed: 0.9, passingLaneZ: 2.5, carrackBluewaterDraft: 2.1
  }),
  nature: Object.freeze({ rocksMin: 16, treesMin: 30, willowsMin: 5, species: Object.freeze(['pine', 'oak', 'birch', 'willow', 'dead']) })
});

/* ═════════════════════════════════════════════════════════════════════════════
   1. 결정적 난수 · 타일 노이즈 · 절차 텍스처 유틸 (Math.random 금지)
   ═════════════════════════════════════════════════════════════════════════════ */
function mod(a, n) { return ((a % n) + n) % n; }
function hash2i(x, y, seed) {
  let h = (seed >>> 0) ^ Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function tileNoise(u, v, period, seed) {
  const x = u * period, y = v * period;
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u2 = xf * xf * (3 - 2 * xf), v2 = yf * yf * (3 - 2 * yf);
  const x0 = mod(xi, period), x1 = mod(xi + 1, period), y0 = mod(yi, period), y1 = mod(yi + 1, period);
  const a = hash2i(x0, y0, seed), b = hash2i(x1, y0, seed);
  const c = hash2i(x0, y1, seed), d = hash2i(x1, y1, seed);
  return a + (b - a) * u2 + (c - a) * v2 + (a - b - c + d) * u2 * v2;
}
function tileFbm(u, v, period, seed, oct = 3) {
  let s = 0, a = 1, n = 0, p = period;
  for (let o = 0; o < oct; o++) {
    s += a * tileNoise(u, v, p, (seed + o * 131) >>> 0);
    n += a; a *= 0.5; p *= 2;
  }
  return s / n;
}
function hexToRgb01(hex) {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}
function bufferTexture(rgba, size, { srgb = true, repeat = [1, 1], anisotropy = 4 } = {}) {
  let tex;
  const hasDoc = typeof document !== 'undefined' && typeof document.createElement === 'function';
  if (hasDoc) {
    const canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    img.data.set(rgba);
    ctx.putImageData(img, 0, 0);
    tex = new THREE.CanvasTexture(canvas);
    tex.userData.canvas = canvas;
  } else {
    tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  }
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (tex.isDataTexture) tex.needsUpdate = true;
  return tex;
}
/** painter(u,v) → [r,g,b,height] (0..1) → { map, bumpMap, stats } */
function makeTexturePair(size, painter, opts = {}) {
  const rgba = new Uint8Array(size * size * 4);
  const hbuf = opts.withHeight ? new Uint8Array(size * size * 4) : null;
  let sum = 0, sum2 = 0, n = 0, min = 1, max = 0;
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const c = painter(u, v);
      const i = (y * size + x) * 4;
      const r = clamp(c[0], 0, 1), g = clamp(c[1], 0, 1), b = clamp(c[2], 0, 1);
      rgba[i] = Math.round(r * 255); rgba[i + 1] = Math.round(g * 255); rgba[i + 2] = Math.round(b * 255); rgba[i + 3] = 255;
      if (hbuf) { const h = Math.round(clamp(c[3] ?? 0.5, 0, 1) * 255); hbuf[i] = hbuf[i + 1] = hbuf[i + 2] = h; hbuf[i + 3] = 255; }
      const lum = (r + g + b) / 3;
      sum += lum; sum2 += lum * lum; n++;
      if (lum < min) min = lum; if (lum > max) max = lum;
    }
  }
  const mean = sum / n, std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
  const map = bufferTexture(rgba, size, { srgb: true, repeat: opts.repeat || [1, 1] });
  const bumpMap = hbuf ? bufferTexture(hbuf, size, { srgb: false, repeat: opts.repeat || [1, 1] }) : null;
  return { map, bumpMap, stats: { size, mean, std, min, max, bytes: rgba.length } };
}

/* ── 절차 페인터: 석조 · 판석 · 판재 · 통나무 · 흙 · 천막/돛 ── */
function paintMasonry({ cols, rows, base, mortar, variance = 0.12, seed = 1, mortarW = 0.05, mortarH = 0.09, bevel = 0.07, streak = 0.10, tone = 0.03 }) {
  return (u, v) => {
    const row = Math.floor(v * rows);
    const off = mod(row, 2) * 0.5;
    const cu = u * cols + off;
    const col = Math.floor(cu);
    const fx = cu - col, fy = v * rows - row;
    const rnd = hash2i(mod(col, cols), row, seed);
    const n1 = tileFbm(u, v, 24, seed + 7, 3);
    const n2 = tileFbm(u, v, 5, seed + 19, 3);
    const st = tileFbm(u, v, 6, seed + 31, 3);
    const isMortar = fx < mortarW || fy < mortarH;
    let r, g, b, h;
    if (isMortar) {
      const m = 1 + (n1 - 0.5) * 0.25;
      r = mortar[0] * m; g = mortar[1] * m; b = mortar[2] * m; h = 0.14;
    } else {
      let shade = 1 + (rnd - 0.5) * variance * 2 + (n1 - 0.5) * tone * 2;
      const top = fy < mortarH + 0.075 ? 1 : 0, left = fx < mortarW + 0.04 ? 1 : 0;
      const bottom = fy > 1 - 0.085 ? 1 : 0, right = fx > 1 - 0.055 ? 1 : 0;
      shade += (top + left) * bevel - (bottom + right) * bevel * 1.35;
      shade *= 0.9 + 0.2 * n2;
      r = base[0] * shade; g = base[1] * shade; b = base[2] * shade;
      const sp = (n1 - 0.5) * 0.06;
      r += sp; g += sp * 0.9; b += sp * 0.7;
      h = 0.72 + (rnd - 0.5) * 0.26 + (n2 - 0.5) * 0.12;
    }
    const k = (0.88 + 0.24 * st) * (1 + (streak - 0.1) * (n2 - 0.5) * 0.3);
    return [r * k, g * k, b * k, h];
  };
}
function paintFlags({ cols = 4, rows = 4, base, mortar, seed = 41 }) {
  return (u, v) => {
    const row = Math.floor(v * rows), off = mod(row, 2) * 0.375;
    const cu = u * cols + off, col = Math.floor(cu);
    const fx = cu - col, fy = v * rows - row;
    const rnd = hash2i(mod(col, cols), row, seed);
    const n = tileFbm(u, v, 9, seed + 5, 3);
    const n2 = tileFbm(u, v, 28, seed + 11, 2);
    const gap = fx < 0.028 || fy < 0.036;
    if (gap) { const m = 1 + (n2 - 0.5) * 0.3; return [mortar[0] * m, mortar[1] * m, mortar[2] * m, 0.12]; }
    let shade = 1 + (rnd - 0.5) * 0.16 + (n - 0.5) * 0.22 + (n2 - 0.5) * 0.08;
    shade += (fy < 0.095 ? 0.08 : 0) + (fx < 0.06 ? 0.07 : 0) - (fy > 0.92 ? 0.1 : 0) - (fx > 0.955 ? 0.09 : 0);
    return [base[0] * shade, base[1] * shade, base[2] * shade, 0.68 + (rnd - 0.5) * 0.2 + (n - 0.5) * 0.12];
  };
}
function paintPlanks({ cols = 5, base, seed = 3, variance = 0.1, nail = true, along = 'v' }) {
  return (u, v) => {
    const pu = along === 'v' ? u : v, pv = along === 'v' ? v : u;
    const cu = pu * cols;
    const col = Math.floor(cu), fx = cu - col;
    const rnd = hash2i(mod(col, cols), 0, seed);
    const grain = tileFbm(pu * 0.5, pv, 8, seed + 5, 3);
    const fine = tileFbm(pu, pv, 32, seed + 11, 2);
    const gap = fx < 0.045 || fx > 0.965;
    const isNail = nail && Math.abs(pv - 0.1) < 0.012 && Math.abs(fx - 0.5) < 0.035;
    let shade = 1 + (rnd - 0.5) * variance * 2 + (grain - 0.5) * 0.24 + (fine - 0.5) * 0.07;
    if (gap) shade *= 0.42;
    if (isNail) shade *= 0.3;
    const h = gap ? 0.1 : 0.55 + (grain - 0.5) * 0.3 + (rnd - 0.5) * 0.15;
    return [base[0] * shade, base[1] * shade, base[2] * shade, h];
  };
}
function paintEarth({ base, seed = 51 }) {
  return (u, v) => {
    const n = tileFbm(u, v, 5, seed, 4);
    const g = tileFbm(u, v, 16, seed + 7, 3);
    const pebble = tileFbm(u, v, 40, seed + 13, 2);
    const crack = Math.abs(tileFbm(u, v, 4, seed + 23, 3) - 0.5) < 0.012 ? 0.6 : 1;
    let shade = (0.78 + 0.44 * n) * (0.9 + 0.2 * g) * crack;
    if (pebble > 0.78) shade *= 0.82;
    const r = base[0] * shade * 1.02, gg = base[1] * shade, b = base[2] * shade * 0.94;
    return [r, gg, b, 0.45 + (n - 0.5) * 0.4 + (g - 0.5) * 0.2];
  };
}
function paintCloth({ base, seed = 61, weave = 0.05 }) {
  return (u, v) => {
    const w = (Math.sin(u * 220) * 0.5 + 0.5) * 0.5 + (Math.sin(v * 220) * 0.5 + 0.5) * 0.5;
    const n = tileFbm(u, v, 6, seed, 3);
    const stain = tileFbm(u, v, 12, seed + 9, 3);
    let shade = (0.86 + 0.24 * n) * (0.94 + weave * w);
    if (stain > 0.66) shade *= 0.84;
    return [base[0] * shade, base[1] * shade, base[2] * shade, 0.5 + (n - 0.5) * 0.2 + w * 0.06];
  };
}

function makeWeatherNoiseTexture(seed, size = 128) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size, v = (y + 0.5) / size;
    const macro = tileFbm(u, v, 3, (seed ^ 0x11) >>> 0, 4);
    const grain = tileFbm(u, v, 10, (seed ^ 0x22) >>> 0, 3);
    const speck = tileFbm(u, v, 24, (seed ^ 0x33) >>> 0, 2);
    const i = (y * size + x) * 4;
    data[i] = Math.round(macro * 255); data[i + 1] = Math.round(grain * 255);
    data[i + 2] = Math.round(speck * 255); data[i + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true;
  return tex;
}

/* ── 월드 공간 수면 부근 이끼 · 젖은 오염 셰이더 훅 (uWaterY = 0) ── */
const WEATHER_VERT_HEAD = 'varying vec3 vCanalWeatherWorld;';
const WEATHER_VERT_BLOCK = 'vCanalWeatherWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;';
const WEATHER_FRAG_HEAD = `
uniform sampler2D uWeatherNoise;
uniform vec3 uMossColor;
uniform float uMossStrength;
uniform float uWeatherScale;
varying vec3 vCanalWeatherWorld;
float ckCanalMoss(vec3 wp) {
  float n = texture2D(uWeatherNoise, wp.xz * uWeatherScale).r;
  float band = smoothstep(1.15, -0.25, wp.y + (n - 0.5) * 1.15);
  return band;
}
`;
const WEATHER_COLOR_BLOCK = `
{
  vec2 wuv = vec2(vCanalWeatherWorld.x + vCanalWeatherWorld.z, vCanalWeatherWorld.y * 0.4) * uWeatherScale;
  float wn = texture2D(uWeatherNoise, vCanalWeatherWorld.xz * uWeatherScale).r;
  float wg = texture2D(uWeatherNoise, wuv).g;
  float wm = ckCanalMoss(vCanalWeatherWorld) * uMossStrength * (0.45 + 0.55 * wn);
  diffuseColor.rgb = mix(diffuseColor.rgb, uMossColor, clamp(wm, 0.0, 1.0));
  float wet = smoothstep(0.45, -0.1, vCanalWeatherWorld.y + (wn - 0.5) * 0.4);
  diffuseColor.rgb *= 1.0 - 0.28 * wet;
  diffuseColor.rgb *= 0.86 + 0.24 * wg;
}
`;
function attachCanalWeathering(material, { noiseTex, mossColor, mossStrength, scale }) {
  const uniforms = {
    uWeatherNoise: { value: noiseTex },
    uMossColor: { value: new THREE.Color(mossColor) },
    uMossStrength: { value: mossStrength },
    uWeatherScale: { value: scale }
  };
  material.userData.weatherUniforms = uniforms;
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uWeatherNoise = uniforms.uWeatherNoise;
    sh.uniforms.uMossColor = uniforms.uMossColor;
    sh.uniforms.uMossStrength = uniforms.uMossStrength;
    sh.uniforms.uWeatherScale = uniforms.uWeatherScale;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + WEATHER_VERT_HEAD)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WEATHER_VERT_BLOCK);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + WEATHER_FRAG_HEAD)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + WEATHER_COLOR_BLOCK);
  };
  material.customProgramCacheKey = () => 'canalKitWeatherV1';
  return material;
}

/* ═════════════════════════════════════════════════════════════════════════════
   2. ② 물 흐름 셰이더 · createCanalStyle — 절차 PBR 머티리얼 세트
   ═════════════════════════════════════════════════════════════════════════════ */
const WATER_VERT_HEAD = 'varying vec3 vCanalWaterPos;';
const WATER_VERT_BLOCK = 'vCanalWaterPos = (modelMatrix * vec4(transformed, 1.0)).xyz;';
const WATER_FRAG_HEAD = `
uniform float uTime;
uniform float uFlow;
uniform float uScale;
uniform float uFoam;
uniform float uGlint;
varying vec3 vCanalWaterPos;
float ckWaterWave(vec3 wp) {
  float x = wp.x * uScale, z = wp.z * uScale;
  float f1 = sin(x * 1.15 + z * 0.42 - uTime * uFlow * 2.4 + sin(z * 1.7 + uTime * 0.6) * 1.3);
  float f2 = sin(x * 2.35 - z * 1.9 - uTime * uFlow * 3.6 + 1.7);
  float f3 = sin(x * 4.6 + z * 3.8 - uTime * uFlow * 5.2 + 0.4);
  return 0.5 * f1 + 0.3 * f2 + 0.2 * f3;
}
`;
const WATER_COLOR_BLOCK = `
{
  float cwWave = ckWaterWave(vCanalWaterPos);
  float cwStripe = smoothstep(0.02, 0.72, cwWave);
  diffuseColor.rgb *= 0.80 + 0.36 * cwStripe;
  float cwGlint = smoothstep(0.64, 0.95, cwWave) * uGlint;
  diffuseColor.rgb += vec3(0.085, 0.115, 0.125) * cwGlint;
  float cwFoam = smoothstep(0.84, 0.995, cwWave) * uFoam;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.92, 0.94), cwFoam);
}
`;

/** 물 흐름 셰이더 머티리얼 — 흐름 줄무늬 · 잔물결 · 포말(uFoam) — 머티리얼마다 고유 프로그램 키(=uniforms 분리) */
let WATER_MAT_SEQ = 0;
export function createCanalWaterMaterial(opts = {}) {
  const uniforms = {
    uTime: { value: opts.time ?? 0 },
    uFlow: { value: opts.flow ?? CANAL_STANDARD.water.flowSpeed },
    uScale: { value: opts.scale ?? 1.0 },
    uFoam: { value: opts.foam ?? 0.34 },
    uGlint: { value: opts.glint ?? 1.0 }
  };
  const mat = new THREE.MeshStandardMaterial({
    color: opts.color ?? 0x3d6672,
    transparent: true,
    opacity: opts.opacity ?? 0.88,
    depthWrite: false,
    roughness: opts.roughness ?? 0.13,
    metalness: 0.34,
    side: THREE.DoubleSide
  });
  mat.name = 'canal_water';
  mat.userData.waterUniforms = uniforms;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.uniforms.uFlow = uniforms.uFlow;
    sh.uniforms.uScale = uniforms.uScale;
    sh.uniforms.uFoam = uniforms.uFoam;
    sh.uniforms.uGlint = uniforms.uGlint;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + WATER_VERT_HEAD)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WATER_VERT_BLOCK);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + WATER_FRAG_HEAD)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + WATER_COLOR_BLOCK);
  };
  const seq = ++WATER_MAT_SEQ;
  mat.customProgramCacheKey = () => 'canalKitWaterV1:' + seq;
  return mat;
}

function makeFoamTexture(size = 64) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size, v = (y + 0.5) / size;
    const ex = 1 - Math.pow(Math.abs(u * 2 - 1), 2.4);
    const ey = Math.min(1, v * 5) * Math.min(1, (1 - v) * 3.4);
    const streak = 0.55 + 0.45 * Math.sin(u * 23 + v * 9) * Math.sin(v * 14 + u * 5);
    const n = tileFbm(u, v, 8, 0xfa9, 3);
    const a = Math.max(0, Math.min(1, ex * ey * (0.5 + 0.5 * n) * (0.55 + streak * 0.5)));
    const i = (y * size + x) * 4;
    data[i] = 255; data[i + 1] = Math.round(a * 255); data[i + 2] = Math.round(a * 255); data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/** 절차 PBR 머티리얼 세트 — 석조·다듬은 돌·기단석·판석·통나무·판재·흙·천막 + 철·황동·유리·밧줄·물 */
export function createCanalStyle(opts = {}) {
  const seed = (opts.seed ?? DEFAULT_SEED) >>> 0;
  const size = opts.textureSize ?? CANAL_STANDARD.texture.size;
  const textures = {};

  const stoneC = hexToRgb01(0x6c7373), trimC = hexToRgb01(0x8b928c), baseC = hexToRgb01(0x48524e);
  const flagC = hexToRgb01(0x7c817c), woodC = hexToRgb01(0x5a4530), plankC = hexToRgb01(0x7a6044);
  const earthC = hexToRgb01(0x6b533a), clothC = hexToRgb01(0xb59f78);

  textures.stone = makeTexturePair(size, paintMasonry({ cols: 4, rows: 8, base: stoneC, mortar: stoneC.map((v) => v * 0.62), variance: 0.13, mortarW: 0.05, mortarH: 0.085, bevel: 0.075, streak: 0.13, tone: 0.035, seed: seed ^ 1 }), { withHeight: true, repeat: [1 / 4, 1 / 4] });
  textures.trim = makeTexturePair(size, paintMasonry({ cols: 3, rows: 6, base: trimC, mortar: trimC.map((v) => v * 0.76), variance: 0.07, mortarW: 0.035, mortarH: 0.06, bevel: 0.09, streak: 0.08, tone: 0.025, seed: seed ^ 2 }), { withHeight: true, repeat: [1 / 3, 1 / 3] });
  textures.base = makeTexturePair(size, paintMasonry({ cols: 3, rows: 6, base: baseC, mortar: baseC.map((v) => v * 0.56), variance: 0.17, mortarW: 0.06, mortarH: 0.1, bevel: 0.07, streak: 0.2, tone: 0.05, seed: seed ^ 3 }), { withHeight: true, repeat: [1 / 3, 1 / 3] });
  textures.paving = makeTexturePair(size, paintFlags({ cols: 4, rows: 4, base: flagC, mortar: flagC.map((v) => v * 0.5), seed: seed ^ 4 }), { withHeight: true, repeat: [1 / 3, 1 / 3] });
  textures.wood = makeTexturePair(size, paintPlanks({ cols: 4, base: woodC, seed: seed ^ 5, variance: 0.13 }), { withHeight: true, repeat: [1 / 2, 1 / 2] });
  textures.plank = makeTexturePair(size, paintPlanks({ cols: 5, base: plankC, seed: seed ^ 6, variance: 0.14 }), { withHeight: true, repeat: [1 / 2, 1 / 2] });
  textures.earth = makeTexturePair(size, paintEarth({ base: earthC, seed: seed ^ 7 }), { withHeight: true, repeat: [1 / 4, 1 / 4] });
  textures.cloth = makeTexturePair(size, paintCloth({ base: clothC, seed: seed ^ 8 }), { withHeight: true, repeat: [1 / 2, 1 / 2] });

  const noiseTex = makeWeatherNoiseTexture(seed ^ 0x77);
  const weatherCfg = { noiseTex, mossColor: 0x4d5c2b, mossStrength: 0.62, scale: 0.11 };

  const mats = {};
  const std = (name, o) => { const m = new THREE.MeshStandardMaterial(o); m.name = 'canal_' + name; mats[name] = m; return m; };
  std('stone', { map: textures.stone.map, bumpMap: textures.stone.bumpMap, bumpScale: 2.6, roughness: 0.9, metalness: 0.0 });
  std('trim', { map: textures.trim.map, bumpMap: textures.trim.bumpMap, bumpScale: 1.6, roughness: 0.84, metalness: 0.0 });
  std('base', { map: textures.base.map, bumpMap: textures.base.bumpMap, bumpScale: 3.0, roughness: 0.95, metalness: 0.0 });
  std('paving', { map: textures.paving.map, bumpMap: textures.paving.bumpMap, bumpScale: 2.0, roughness: 0.92, metalness: 0.0 });
  std('wood', { map: textures.wood.map, bumpMap: textures.wood.bumpMap, bumpScale: 1.5, roughness: 0.86, metalness: 0.0 });
  std('plank', { map: textures.plank.map, bumpMap: textures.plank.bumpMap, bumpScale: 1.9, roughness: 0.84, metalness: 0.0 });
  std('earth', { map: textures.earth.map, bumpMap: textures.earth.bumpMap, bumpScale: 2.4, roughness: 1.0, metalness: 0.0, side: THREE.DoubleSide });
  std('cloth', { map: textures.cloth.map, bumpMap: textures.cloth.bumpMap, bumpScale: 1.2, roughness: 0.95, metalness: 0.0, side: THREE.DoubleSide });
  std('iron', { color: 0x22262a, roughness: 0.48, metalness: 0.78 });
  std('gold', { color: 0xc79a46, roughness: 0.32, metalness: 0.86 });
  std('dark', { color: 0x0b0c0c, roughness: 0.96, metalness: 0.0 });
  std('rope', { color: 0x8a7248, roughness: 0.98, metalness: 0.0 });
  std('straw', { color: 0xb89b5e, roughness: 0.96, metalness: 0.0 });
  std('glass', { color: 0x6b4a1e, emissive: 0xffb44c, emissiveIntensity: 1.55, roughness: 0.35, metalness: 0.0, side: THREE.DoubleSide });
  std('roof', { color: 0x5a3b2e, roughness: 0.9, metalness: 0.0 });
  std('plaster', { color: 0xd9cbb0, map: textures.cloth.map, bumpMap: textures.cloth.bumpMap, bumpScale: 0.8, roughness: 0.95, metalness: 0.0 });

  for (const k of ['stone', 'trim', 'base', 'paving', 'wood', 'plank', 'earth']) attachCanalWeathering(mats[k], weatherCfg);

  // 천막/돛은 DoubleSide 목재 클론(선체 내부 확인용)도 함께
  const woodDouble = mats.wood.clone(); woodDouble.name = 'canal_wood_double'; woodDouble.side = THREE.DoubleSide;
  const plankDouble = mats.plank.clone(); plankDouble.name = 'canal_plank_double'; plankDouble.side = THREE.DoubleSide;
  attachCanalWeathering(woodDouble, weatherCfg);
  mats.woodDouble = woodDouble; mats.plankDouble = plankDouble;

  // 물 · 포말(파티클 대신 평면 셰이더 + 알파 페더 텍스처)
  const waterMat = createCanalWaterMaterial({});
  mats.water = waterMat;
  const foamTex = makeFoamTexture(64);
  const foamMat = new THREE.MeshBasicMaterial({ color: 0xe8f2f4, alphaMap: foamTex, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide });
  foamMat.name = 'canal_foam';
  mats.foam = foamMat;

  const stats = {
    seed, textureSize: size,
    textureKeys: Object.keys(textures),
    textureStats: Object.fromEntries(Object.entries(textures).map(([k, v]) => [k, v.stats])),
    minStd: Math.min(...Object.values(textures).map((t) => t.stats.std)),
    materialKeys: Object.keys(mats),
    materialCount: Object.keys(mats).length,
    weatheringHookCount: Object.values(mats).filter((m) => !!m.userData.weatherUniforms).length
  };
  return {
    seed, materials: mats, textures, noiseTex, waterMat, foamMat, stats,
    dispose() {
      for (const t of Object.values(textures)) { t.map?.dispose(); t.bumpMap?.dispose(); }
      for (const m of Object.values(mats)) m.dispose();
      woodDouble.dispose(); plankDouble.dispose();
      noiseTex.dispose(); waterMat.dispose(); foamMat.dispose(); foamTex.dispose();
    }
  };
}

/* ═════════════════════════════════════════════════════════════════════════════
   3. 지오메트리 헬퍼 · 미터 단위 UV · 배처
   ═════════════════════════════════════════════════════════════════════════════ */
function scaleBoxUV(g, w, h, d) {
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) { const f = Math.floor(i / 4); uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]); }
  return g;
}
function scaleCylUV(g, r, h) {
  const uv = g.attributes.uv, circ = TAU * r;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * h);
  return g;
}
function scaleLatheUV(g, r, h) {
  const uv = g.attributes.uv, circ = TAU * r;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * h);
  return g;
}
function boxG(w, h, d) { return scaleBoxUV(new THREE.BoxGeometry(w, h, d), w, h, d); }
function cylG(rt, rb, h, seg = 14, open = false) { const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open); return scaleCylUV(g, Math.max(rt, rb), h); }
function coneG(r, h, seg = 14) { const g = new THREE.ConeGeometry(r, h, seg); return scaleCylUV(g, r, Math.hypot(r, h)); }
function sphereG(r, ws = 10, hs = 8) { const g = new THREE.SphereGeometry(r, ws, hs); return scaleCylUV(g, r, r * 2); }
function planeG(w, h, ws = 1, hs = 1) { return new THREE.PlaneGeometry(w, h, ws, hs); }
function torusG(r, tube, arc = TAU, radial = 8, tubular = 20) { return new THREE.TorusGeometry(r, tube, radial, tubular, arc); }

function placeMatrix(x, y, z, rx, ry, rz, sx, sy, sz) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
}
function mergeFlatGeos(geos) {
  let total = 0;
  for (const g of geos) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  let o = 0;
  for (const g of geos) {
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    pos.set(p.array, o * 3);
    if (n) nor.set(n.array, o * 3);
    if (u) uv.set(u.array, o * 2);
    o += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}

const NO_CAST_KEYS = new Set(['glass', 'water', 'foam']);
const NO_RECEIVE_KEYS = new Set(['glass', 'water', 'foam']);

/** 모듈/조립용 배처 — 같은 머티리얼 키의 지오메트리를 모아 병합 메시 1개로 만든다 */
function createBatch(mats, tag = 'canal') {
  const buckets = new Map();
  function push(key, geo) {
    if (!mats[key]) throw new Error('canal kit: unknown material key ' + key);
    let g = geo;
    if (g.index) { const g2 = g.toNonIndexed(); g.dispose(); g = g2; }
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) { const n = g.attributes.position.count; g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); }
    let arr = buckets.get(key);
    if (!arr) { arr = []; buckets.set(key, arr); }
    arr.push(g);
  }
  const api = {
    add(key, geo, o = {}) {
      if (geo.index) { const g2 = geo.toNonIndexed(); geo.dispose(); geo = g2; }
      if (!geo.attributes.normal) geo.computeVertexNormals();
      if (!geo.attributes.uv) { const n = geo.attributes.position.count; geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); }
      geo.applyMatrix4(placeMatrix(o.x ?? 0, o.y ?? 0, o.z ?? 0, o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, o.sx ?? 1, o.sy ?? 1, o.sz ?? 1));
      let arr = buckets.get(key);
      if (!arr || !mats[key]) {
        if (!mats[key]) throw new Error('canal kit: unknown material key ' + key);
        arr = []; buckets.set(key, arr);
      }
      arr.push(geo);
      return api;
    },
    addRaw(key, geo) { push(key, geo); return api; },
    finalize(name = tag) {
      const group = new THREE.Group();
      group.name = name;
      let tris = 0, meshes = 0;
      for (const [key, list] of buckets) {
        const merged = mergeFlatGeos(list);
        for (const g of list) g.dispose();
        const mesh = new THREE.Mesh(merged, mats[key]);
        mesh.name = name + ':' + key;
        mesh.userData.matKey = key;
        mesh.castShadow = !NO_CAST_KEYS.has(key);
        mesh.receiveShadow = !NO_RECEIVE_KEYS.has(key);
        if (key === 'water') mesh.renderOrder = 2;
        if (key === 'foam') mesh.renderOrder = 3;
        tris += merged.attributes.position.count / 3; meshes += 1;
        group.add(mesh);
      }
      group.userData.tris = tris; group.userData.meshes = meshes;
      buckets.clear();
      return group;
    },
    get bucketCount() { return buckets.size; }
  };
  return api;
}

/** 완성된 그룹을 배치 행렬로 변환해 대상 배처에 병합 */
function placeGroupIntoBatch(batch, group, x, y, z, ry = 0, scale = 1) {
  group.updateMatrixWorld(true);
  const M = placeMatrix(x, y, z, 0, ry, 0, scale, scale, scale);
  const kids = [];
  group.traverse((o) => { if (o.isMesh) kids.push(o); });
  for (const ch of kids) {
    const key = ch.userData.matKey;
    if (!key) continue;
    const g = ch.geometry.clone();
    g.applyMatrix4(ch.matrixWorld);
    g.applyMatrix4(M);
    batch.addRaw(key, g);
  }
  return batch;
}

/* ── 공용 부품 헬퍼 ── */
function addBox(B, key, w, h, d, x, yBottom, z, o = {}) {
  B.add(key, boxG(w, h, d), { x, y: yBottom + h / 2, z, ry: o.ry || 0, rx: o.rx || 0, rz: o.rz || 0 });
}
/** 두 점 사이를 잇는 원기둥(막대·밧줄·기둥) */
function addRod(B, key, ax, ay, az, bx, by, bz, r, seg = 6, r2 = null) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const L = Math.hypot(dx, dy, dz) || 1e-4;
  const g = new THREE.CylinderGeometry(r2 ?? r, r, L, seg, 1, false);
  scaleCylUV(g, r, L);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / L, dy / L, dz / L));
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), q, new THREE.Vector3(1, 1, 1)));
  B.addRaw(key, g);
}
/** 두 점 사이를 잇는 직육면체 빔 (bx,by,bz 방향 길이 L) */
function addBeam(B, key, ax, ay, az, bx, by, bz, w, d, seg = 6) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const L = Math.hypot(dx, dy, dz) || 1e-4;
  const g = boxG(w, L, d);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / L, dy / L, dz / L));
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), q, new THREE.Vector3(1, 1, 1)));
  B.addRaw(key, g);
}
function addSphere(B, key, r, x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0, rz = 0, ws = 10, hs = 8) {
  B.add(key, sphereG(r, ws, hs), { x, y, z, sx, sy, sz, ry, rx, rz });
}
function addTorusFlat(B, key, r, tube, x, y, z, o = {}) {
  B.add(key, torusG(r, tube, o.arc ?? TAU, o.radial ?? 8, o.tubular ?? 18), { x, y, z, rx: o.rx ?? Math.PI / 2, ry: o.ry ?? 0, rz: o.rz ?? 0 });
}
/** 축분(軸分)·사분원 섹터 Shape (x, shapeY = -z) — extrudeXZ 와 함께 사용 */
function annulusShape(cx, cy, rIn, rOut, a0, a1) {
  const sh = new THREE.Shape();
  sh.absarc(cx, cy, rOut, a0, a1, false);
  sh.absarc(cx, cy, rIn, a1, a0, true);
  sh.closePath();
  return sh;
}
function extrudeXZ(shape, h) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 18 });
  g.rotateX(-Math.PI / 2);
  return g;
}
function extrudeZY(shape, depth, xCenter) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 14 });
  g.rotateY(Math.PI / 2);
  g.translate(xCenter - depth / 2, 0, 0);
  return g;
}
function extractGroup(geo, start, count) {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const a = geo.attributes[name];
    if (!a) continue;
    const arr = a.array.slice(start * a.itemSize, (start + count) * a.itemSize);
    out.setAttribute('position', out.attributes.position || new THREE.BufferAttribute(arr, a.itemSize));
    out.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
  }
  return out;
}
/** ExtrudeGeometry(그룹 2개: 0=캡/윗면, 1=옆면) → 배치에 키별로 분할 추가 */
function addExtrudeCS(B, geo, y0, capKey, sideKey) {
  if (geo.index) { const g2 = geo.toNonIndexed(); geo.dispose(); geo = g2; }
  geo.translate(0, y0, 0);
  const groups = geo.groups && geo.groups.length ? geo.groups : [{ start: 0, count: geo.attributes.position.count, materialIndex: 1 }];
  for (const grp of groups) {
    const sub = extractGroup(geo, grp.start, grp.count);
    B.addRaw(grp.materialIndex === 0 ? capKey : sideKey, sub);
  }
  geo.dispose();
}
/** X 방향으로 단면 프로파일 [z,y] 를 미는 로프트 (흙 둑용) */
function loftAlongX(profile, len, segX = 1) {
  const n = profile.length, pos = [], uv = [], idx = [];
  const cum = [0];
  for (let j = 1; j < n; j++) cum[j] = cum[j - 1] + Math.hypot(profile[j][0] - profile[j - 1][0], profile[j][1] - profile[j - 1][1]);
  for (let i = 0; i <= segX; i++) {
    const x = -len / 2 + (i / segX) * len;
    for (let j = 0; j < n; j++) { pos.push(x, profile[j][1], profile[j][0]); uv.push(x, cum[j]); }
  }
  for (let i = 0; i < segX; i++) for (let j = 0; j < n - 1; j++) {
    const a = i * n + j, b = a + 1, c = a + n, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** 수면 평면 패치(배치 'water' 키) */
function addWaterPlane(B, w, d, x = 0, z = 0, y = 0.012) {
  const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
  B.add('water', g, { x, y, z });
}

/** 석조 호안 블록 — 본체 + 젖은 기단석 + 갓돌(curbs) + 판석 포장 */
function addQuayBlock(B, { x0, x1, z0, z1, top = CANAL_GRID.quayY, bed = CANAL_GRID.bedY, curbs = [], paving = true, base = true, capKey = 'trim' }) {
  const G = CANAL_GRID;
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  addBox(B, 'stone', w, top - bed, d, cx, bed, cz);
  if (base) addBox(B, 'base', w, 0.46, d, cx, bed, cz);
  let ix0 = x0, ix1 = x1, iz0 = z0, iz1 = z1;
  for (const e of curbs) {
    if (e === 'nz') { addBox(B, capKey, w, G.curbH, 0.5, cx, top, z0 + 0.25); iz0 = Math.max(iz0, z0 + 0.5); }
    else if (e === 'pz') { addBox(B, capKey, w, G.curbH, 0.5, cx, top, z1 - 0.25); iz1 = Math.min(iz1, z1 - 0.5); }
    else if (e === 'nx') { addBox(B, capKey, 0.5, G.curbH, iz1 - iz0, x0 + 0.25, top, (iz0 + iz1) / 2); ix0 = Math.max(ix0, x0 + 0.5); }
    else if (e === 'px') { addBox(B, capKey, 0.5, G.curbH, iz1 - iz0, x1 - 0.25, top, (iz0 + iz1) / 2); ix1 = Math.min(ix1, x1 - 0.5); }
  }
  if (paving && ix1 - ix0 > 0.2 && iz1 - iz0 > 0.2) addBox(B, 'paving', ix1 - ix0, 0.07, iz1 - iz0, (ix0 + ix1) / 2, top, (iz0 + iz1) / 2);
}
/** 벽면 배수 그레이트(어두운 홈 + 쇠살) — 평면 z 위치 faceZ, facing ±Z */
function addGrateZ(B, x, y0, faceZ, dir = -1, w = 0.72, h = 0.56) {
  addBox(B, 'dark', w, h, 0.05, x, y0, faceZ + dir * 0.02);
  for (let i = 0; i < 5; i++) addBox(B, 'iron', 0.055, h - 0.06, 0.06, x - w / 2 + 0.09 + i * ((w - 0.18) / 4), y0 + 0.03, faceZ + dir * 0.055);
  addBox(B, 'iron', w + 0.08, 0.05, 0.07, x, y0 + h - 0.02, faceZ + dir * 0.05);
  addBox(B, 'iron', w + 0.08, 0.05, 0.07, x, y0 - 0.01, faceZ + dir * 0.05);
}

/* ═════════════════════════════════════════════════════════════════════════════
   4. 운하 키트 v2 빌더 — 메인 20m 타일(수로 14m) · 지선 6.5m (현실 규격 확장)
      · 시안 concept-canal-wide-realistic-v2.png 비율 매칭: 아치 개구부 15m · 바지선 2척 교행(차로 z ±2.5)
   ═════════════════════════════════════════════════════════════════════════════ */
/** 벽면 배수 그레이트(X면) — 평면 x 위치 faceX, facing ±X */
function addGrateX(B, z, y0, faceX, dir = -1, w = 0.72, h = 0.56) {
  addBox(B, 'dark', 0.05, h, w, faceX + dir * 0.02, y0, z);
  for (let i = 0; i < 5; i++) addBox(B, 'iron', 0.06, h - 0.06, 0.055, faceX + dir * 0.055, y0 + 0.03, z - w / 2 + 0.09 + i * ((w - 0.18) / 4));
  addBox(B, 'iron', 0.07, 0.05, w + 0.08, faceX + dir * 0.05, y0 + h - 0.02, z);
  addBox(B, 'iron', 0.07, 0.05, w + 0.08, faceX + dir * 0.05, y0 - 0.01, z);
}

function buildCanalStraight(B, ctx, opts) {
  const G = CANAL_GRID;
  addBox(B, 'base', G.tile, 0.4, G.waterWidth + 0.2, 0, G.bedY - 0.1, 0);
  // +Z 호안 (물가 계단 recess: x -6.2..-1.4)
  addQuayBlock(B, { x0: -10, x1: -6.2, z0: 7, z1: 10, curbs: ['nz'] });
  addQuayBlock(B, { x0: -1.4, x1: 10, z0: 7, z1: 10, curbs: ['nz'] });
  addQuayBlock(B, { x0: -6.2, x1: -1.4, z0: 9.2, z1: 10, curbs: [] });
  // -Z 호안
  addQuayBlock(B, { x0: -10, x1: 10, z0: -10, z1: -7, curbs: ['pz'] });
  // 물가 계단 9단 (recess 안, 수면 쪽으로 내려감 · 마지막 단 물속)
  for (let i = 0; i < 9; i++) {
    const top = G.quayY - (i + 1) * 0.3;
    const zFar = 9.2 - i * 0.36, zNear = zFar - 0.36;
    addBox(B, 'trim', 4.8, top - G.bedY, 0.36, -3.8, G.bedY, (zFar + zNear) / 2);
  }
  addBox(B, 'trim', 0.3, 1.0, 1.3, -6.05, G.quayY, 8.1);
  addBox(B, 'trim', 0.3, 1.0, 1.3, -1.55, G.quayY, 8.1);
  // 배수 그레이트 — -Z 벽면 2기 + +Z 포장면 1기
  addGrateZ(B, 2.2, 0.9, -7, 1, 1.0, 0.78);
  addGrateZ(B, 6.4, 0.9, -7, 1, 1.0, 0.78);
  addBox(B, 'iron', 0.9, 0.03, 0.52, 3.6, G.quayY + 0.07, 9.6);
  addBox(B, 'dark', 0.72, 0.03, 0.36, 3.6, G.quayY + 0.086, 9.6);
  // 물때 돌기
  for (let i = 0; i < 5; i++) addBox(B, 'trim', 0.8, 0.3, 0.14, -8.4 + i * 4.2, 0.2 + (i % 2) * 0.5, -6.94);
  for (let i = 0; i < 4; i++) addBox(B, 'trim', 0.8, 0.3, 0.14, -8.6 + i * 4.2, 0.15 + (i % 2) * 0.5, 6.94);
  // 계류용 물가 말뚝 2기 + 감긴 밧줄
  for (const x of [1.0, 8.6]) {
    B.add('wood', cylG(0.14, 0.17, 1.0, 8), { x, y: 0.16, z: 6.55 });
    addTorusFlat(B, 'rope', 0.165, 0.04, x, 0.6, 6.55);
  }
  if (opts.water !== false) addWaterPlane(B, G.tile + 0.02, G.waterWidth + 0.06, 0, 0);
}

function buildCanalCurve(B, ctx, opts) {
  const G = CANAL_GRID, cx = 10, cy = -10;
  const a0 = Math.PI / 2, a1 = Math.PI;
  const rIn = 3.0, rOut = 17.0;              // 타일 양 끝(±10)에서 수로 z -7..7 과 정확히 맞물리는 90° 곡선 (폭 14m)
  const rb = rOut + 2.5;                     // 19.5 — 바깥 호안 안쪽 면 (타일 20m 안에 들어가는 호안 폭 2.5m)
  // 안쪽 호안 (r 0..3)
  addExtrudeCS(B, extrudeXZ(annulusShape(cx, cy, 0.02, rIn, a0, a1), G.quayY - G.bedY), G.bedY, 'paving', 'stone');
  addExtrudeCS(B, extrudeXZ(annulusShape(cx, cy, 0.02, rIn - 0.6, a0, a1), 0.07), G.quayY, 'paving', 'paving');
  addExtrudeCS(B, extrudeXZ(annulusShape(cx, cy, rIn - 0.6, rIn, a0, a1), G.curbH), G.quayY, 'trim', 'trim');
  // 수로 바닥
  addExtrudeCS(B, extrudeXZ(annulusShape(cx, cy, 0.02, rOut + 0.25, a0, a1), 0.4), G.bedY - 0.1, 'base', 'base');
  // 바깥 호안 = 사각형 − 사분원(r 19.5)
  const bank = new THREE.Shape();
  bank.moveTo(-10, -10); bank.lineTo(10, -10); bank.lineTo(10, 10); bank.lineTo(-10, 10); bank.closePath();
  const hole = new THREE.Path();
  hole.moveTo(cx - rb, cy); hole.absarc(cx, cy, rb, Math.PI, Math.PI / 2, true); hole.lineTo(cx, cy); hole.closePath();
  bank.holes.push(hole);
  addExtrudeCS(B, extrudeXZ(bank, G.quayY - G.bedY), G.bedY, 'paving', 'stone');
  addExtrudeCS(B, extrudeXZ(annulusShape(cx, cy, rb, 20.0, a0, a1), G.curbH), G.quayY, 'trim', 'trim');
  // 물 (수로 채널 r 2.98..17.02)
  if (opts.water !== false) addExtrudeCS(B, extrudeXZ(annulusShape(cx, cy, rIn - 0.02, rOut + 0.02, a0, a1), 0.016), -0.004, 'water', 'water');
  // 물때 돌기 (바깥 벽 곡면)
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * (0.54 + i * 0.1);
    const rx = cx + Math.cos(a) * (rOut - 0.08), rz = -(cy + Math.sin(a) * (rOut - 0.08));
    addBox(B, 'trim', 0.8, 0.3, 0.15, rx, 0.18 + (i % 2) * 0.5, rz, { ry: a + Math.PI / 2 });
  }
  // 안쪽 호안 물가 말뚝 2기
  for (const a of [Math.PI * 0.62, Math.PI * 0.86]) {
    B.add('wood', cylG(0.14, 0.17, 1.0, 8), { x: cx + Math.cos(a) * (rIn - 0.45), y: 0.16, z: -(cy + Math.sin(a) * (rIn - 0.45)) });
  }
}

function buildCanalTJunction(B, ctx, opts) {
  const G = CANAL_GRID, bh = G.branchWaterHalf;           // 3.25
  addBox(B, 'base', G.tile, 0.4, G.waterWidth + 0.2, 0, G.bedY - 0.1, 0);
  addBox(B, 'base', bh * 2, 0.4, G.quayWidth + 0.2, 0, G.bedY - 0.1, G.waterHalf + G.quayWidth / 2);
  addQuayBlock(B, { x0: -10, x1: 10, z0: -10, z1: -7, curbs: ['pz'] });
  addQuayBlock(B, { x0: -10, x1: -bh, z0: 7, z1: 10, curbs: ['nz', 'px'] });
  addQuayBlock(B, { x0: bh, x1: 10, z0: 7, z1: 10, curbs: ['nz', 'nx'] });
  // 지선 입구 모서리 받침 돌 + 끝 테두리 갓돌
  for (const sx of [-1, 1]) {
    addBox(B, 'trim', 1.0, 0.5, 1.0, sx * (bh + 0.36), 0.25, 6.94);
    addBox(B, 'trim', bh - 0.6, G.curbH, 0.5, sx * (bh / 2 + 0.5), G.quayY, 9.75);
  }
  addGrateZ(B, -6.4, 0.9, -7, 1, 1.0, 0.78);
  addGrateX(B, 2.2, 0.8, bh, -1, 0.9, 0.7);
  addGrateX(B, -2.6, 0.8, -bh, 1, 0.9, 0.7);
  if (opts.water !== false) {
    addWaterPlane(B, G.tile + 0.02, G.waterWidth + 0.06, 0, 0);
    addWaterPlane(B, G.branchWaterWidth + 0.04, G.quayWidth + 0.02, 0, G.waterHalf + G.quayWidth / 2, 0.016);
  }
}

function buildCanalEmbankment(B, ctx, opts) {
  const G = CANAL_GRID;
  addBox(B, 'earth', G.tile, 0.4, G.waterWidth + 0.2, 0, G.bedY - 0.1, 0);
  const prof = [[6.45, G.bedY], [7.0, -0.9], [7.7, 0.6], [8.6, 1.9], [9.55, 2.95], [10.0, 2.95], [10.0, G.bedY]];
  for (const side of [1, -1]) B.addRaw('earth', loftAlongX(prof.map(([z, y]) => [side * z, y]), G.tile, 18));
  // 0~1단계 초기 공사 흔적 — 말뚝 가설벽 · 가로 판재 · 사선 버팀목 · 자루 · 판재
  const stakeXs = [-8.8, -2.95, 2.95, 8.8];
  for (const side of [1, -1]) {
    for (const x of stakeXs) {
      const z = side * 7.42, baseY = 0.55;
      B.add('wood', cylG(0.13, 0.16, 2.5, 8), { x, y: baseY + 1.25, z });
      addTorusFlat(B, 'rope', 0.17, 0.045, x, baseY + 2.1, z, { rx: Math.PI / 2 });
      addRod(B, 'wood', x + 0.5, 0.2, z + side * 0.62, x + 0.03, 2.25, z - side * 0.03, 0.085);
    }
    for (const [ya, hh] of [[1.35, 0.38], [1.9, 0.38]]) {
      for (let i = 0; i < stakeXs.length - 1; i++) {
        const xm = (stakeXs[i] + stakeXs[i + 1]) / 2;
        addBox(B, 'wood', Math.abs(stakeXs[i + 1] - stakeXs[i]) + 0.15, hh, 0.11, xm, ya, side * 7.32);
      }
    }
    const bagSpots = [[-5.6, 0.35], [-3.9, 0.3], [4.0, 0.32], [5.7, 0.38], [7.4, 0.3]];
    for (const [bx, by] of bagSpots) addSphere(B, 'straw', 0.55, bx, by, side * 6.62, 1.45, 0.52, 0.88, 0.15 * side, 0, 0, 9, 6);
    addBox(B, 'plank', 2.6, 0.1, 0.52, 0.4, 1.3, side * 7.95, { ry: 0.28, rz: 0.1 });
    addBox(B, 'plank', 2.1, 0.1, 0.5, -1.2, 0.72, side * 6.4, { ry: -0.2, rz: -0.15 });
    addSphere(B, 'trim', 0.28, -0.4, -0.1, side * 6.3, 1.25, 0.75, 0.9, 0.4, 0, 0, 8, 6);
  }
  // 흙 둑 위 이끼 돌 · 공사 자재 더미 (판재 2장 · 말뚝 2개)
  addSphere(B, 'trim', 0.42, -6.6, 2.85, 8.6, 1.3, 0.68, 1.0, 0.6);
  addSphere(B, 'trim', 0.36, 6.2, 2.9, 8.7, 1.2, 0.65, 0.95, 2.1);
  addBox(B, 'plank', 3.6, 0.12, 0.56, 2.6, 2.98, 8.6, { ry: 0.1, rz: 0.03 });
  addBox(B, 'plank', 3.4, 0.12, 0.54, 2.65, 3.1, 8.62, { ry: -0.05, rz: 0.03 });
  addRod(B, 'wood', -4.2, 2.9, 9.3, -1.0, 3.12, 8.9, 0.12);
  addRod(B, 'wood', -3.8, 2.95, 8.5, -0.8, 3.2, 9.25, 0.11);
  if (opts.water !== false) addWaterPlane(B, G.tile + 0.02, G.waterWidth + 0.06, 0, 0);
}

/* ═════════════════════════════════════════════════════════════════════════════
   5. 키트 ⑤ 가동식 목조 수문(열림↔닫힘 애니메이션 API) · ⑥⑦ 아치 돌다리 · ⑧ 계류 부두
   ═════════════════════════════════════════════════════════════════════════════ */
function buildLockGearGroup(ctx, radius, teeth) {
  const B = createBatch(ctx.mats, 'lockGear');
  B.add('wood', torusG(radius, 0.09, TAU, 8, 20), { ry: Math.PI / 2 });
  B.add('iron', torusG(radius - 0.11, 0.035, TAU, 6, 20), { ry: Math.PI / 2 });
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * TAU;
    const rho = radius + 0.1;
    B.add('wood', boxG(0.14, 0.2, 0.16), { x: 0, y: Math.cos(a) * rho, z: Math.sin(a) * rho, rx: a });
  }
  B.add('wood', boxG(0.09, radius * 1.9, 0.11), { rx: 0 });
  B.add('wood', boxG(0.09, radius * 1.9, 0.11), { rx: Math.PI / 2 });
  B.add('iron', cylG(0.12, 0.12, 0.3, 10), { rz: Math.PI / 2 });
  return B.finalize('LockGear');
}

function buildLockLeafGroup(ctx, zdir) {
  const L = CANAL_STANDARD.lock;
  const len = L.doorWidth;                        // 6.5 — 한쪽 문짝 폭 (= 수로 반폭 − 교각 돌출 0.5)
  const B = createBatch(ctx.mats, 'lockLeaf');
  const n = Math.round(len / 0.2708), pw = len / n;
  // 세로 판재 n장 (두께 X 0.1, 폭 Z pw, 높이 doorHeight)
  for (let i = 0; i < n; i++) {
    const zc = zdir * (pw * (i + 0.5));
    const xo = (i % 2 === 0) ? 0.013 : -0.013;
    addBox(B, 'plank', 0.1, L.doorHeight, pw - 0.014, xo, L.doorBottom, zc);
  }
  // 가로 장대 3줄 + 사선 버팀대 (하류 쪽 +X 면)
  for (const yc of [L.doorTop - 0.3, L.doorTop - 1.35, L.doorBottom + 0.5]) addBox(B, 'wood', 0.16, 0.3, len - 0.12, 0.125, yc - 0.15, zdir * len / 2);
  addBeam(B, 'wood', 0.125, L.doorBottom + 0.35, zdir * 0.4, 0.125, L.doorTop - 0.4, zdir * (len - 0.4), 0.18, 0.11);
  // 쇠 띠 2줄 (상류 쪽 -X 면) + 못머리
  for (const yc of [L.doorTop - 0.22, L.doorBottom + 0.6]) {
    addBox(B, 'iron', 0.06, 0.2, len - 0.08, -0.11, yc - 0.1, zdir * len / 2);
    for (let i = 0; i < 8; i++) B.add('iron', cylG(0.05, 0.05, 0.1, 6), { x: -0.145, y: yc, z: zdir * (0.45 + i * (len - 0.9) / 7), rz: Math.PI / 2 });
  }
  // 상단 캡 + 힌지 기둥
  addBox(B, 'wood', 0.24, 0.14, len + 0.06, 0, L.doorTop, zdir * len / 2);
  addBox(B, 'iron', 0.22, L.doorHeight + 0.55, 0.24, 0, L.doorBottom - 0.28, 0);
  addTorusFlat(B, 'iron', 0.15, 0.05, 0.22, L.doorTop - 0.75, 0, { rx: 0 });
  return B.finalize(zdir > 0 ? 'LockLeafA' : 'LockLeafB');
}

/** 수문 개폐 컨트롤러 — 문짝 2짝 · 톱니 윈치 2기 · 하류 포말을 t(0 닫힘↔1 열림) 하나로 구동 */
export function createLockController({ leafPos, leafNeg, gears = [], foam = null, initialT = 1, openAngle = CANAL_STANDARD.lock.openAngle, animSpeed = CANAL_STANDARD.lock.animSpeed } = {}) {
  const L = CANAL_STANDARD.lock;
  const st = { t: clamp(initialT, 0, 1), target: clamp(initialT, 0, 1) };
  function apply(t) {
    st.t = clamp(t, 0, 1);
    const a = st.t * openAngle;
    if (leafPos) leafPos.rotation.y = a;
    if (leafNeg) leafNeg.rotation.y = -a;
    for (const g of gears) g.rotation.x = st.t * 4.2 * Math.PI;
    if (foam) {
      const co = foam.userData.closedOpacity ?? L.foamOpacityClosed;
      foam.material.opacity = co * (1 - st.t) * (1 - st.t);
      foam.visible = st.t < 0.985;
    }
    return st.t;
  }
  function setTarget(level, o = {}) {
    st.target = clamp(level, 0, 1);
    if (o.immediate) apply(st.target);
    return getState();
  }
  function update(dt = 0.016) {
    const d = clamp(dt, 0, 0.1);
    const diff = st.target - st.t;
    if (Math.abs(diff) > 1e-4) {
      const step = animSpeed * d;
      st.t = Math.abs(diff) <= step ? st.target : st.t + Math.sign(diff) * step;
    }
    return apply(st.t);
  }
  function getState() {
    const t = st.t;
    return {
      t, target: st.target,
      open: t >= 0.99, closed: t <= 0.01, moving: Math.abs(st.target - t) > 1e-3,
      doorAngle: t * openAngle, doorAngleDeg: t * openAngle * 180 / Math.PI,
      passable: t >= L.passableT, colliderBlocking: t < L.passableT
    };
  }
  apply(st.t);
  return {
    setTarget, update, getState,
    open: (o) => setTarget(1, o), close: (o) => setTarget(0, o),
    toggle: (o) => setTarget(st.target > 0.5 ? 0 : 1, o),
    get t() { return st.t; }, get target() { return st.target; },
    openAngle, animSpeed
  };
}

function buildLockGate(B, ctx, opts) {
  const G = CANAL_GRID, L = CANAL_STANDARD.lock;
  const extras = [];
  addBox(B, 'base', G.tile, 0.4, G.waterWidth + 0.2, 0, G.bedY - 0.1, 0);
  for (const side of [1, -1]) {
    const zi = side * L.pierInner;                       // 교각 수로 쪽 면 z = ±6.5
    const z0 = side > 0 ? zi : -10, z1 = side > 0 ? 10 : zi;
    // 교각 (수로 안쪽으로 0.5m 돌출 — 통로 폭 13m) · X 폭 2.8m
    addQuayBlock(B, { x0: -1.4, x1: 1.4, z0, z1, top: L.pierTopY, bed: G.bedY - 0.2, curbs: [], paving: true });
    addBox(B, 'trim', 3.2, 0.26, z1 - z0 + 0.18, 0, L.pierTopY, (z0 + z1) / 2);
    addBox(B, 'trim', 3.52, 0.14, z1 - z0 + 0.46, 0, L.pierTopY + 0.26, (z0 + z1) / 2);
    // 좌우 호안 (수문 불록 옆)
    const wingCurbs = side > 0 ? ['nz'] : ['pz'];
    addQuayBlock(B, { x0: 1.4, x1: 10, z0: side > 0 ? 7 : -10, z1: side > 0 ? 10 : -7, curbs: wingCurbs });
    addQuayBlock(B, { x0: -10, x1: -1.4, z0: side > 0 ? 7 : -10, z1: side > 0 ? 10 : -7, curbs: wingCurbs });
    // 교각 수로 면 물때 돌 + 쇠고리
    for (let i = 0; i < 4; i++) addBox(B, 'trim', 1.3, 0.36, 0.16, 0, 0.2 + i * 0.66, side * (L.pierInner - 0.06));
    addTorusFlat(B, 'iron', 0.24, 0.06, 0, 1.15, side * (L.pierInner - 0.1), { rx: 0 });
    // 교각 위 윈치 받침 나무 2 + 축(iron, X 방향) + 크랭크
    for (const xo of [-0.42, 0.42]) addBox(B, 'wood', 0.24, 0.86, 0.36, xo, L.pierTopY + 0.4, side * 8.3);
    addRod(B, 'iron', -0.62, L.pierTopY + 1.2, side * 8.3, 0.62, L.pierTopY + 1.2, side * 8.3, 0.065, 8);
    addRod(B, 'iron', 0.62, L.pierTopY + 1.2, side * 8.3, 0.82, L.pierTopY + 1.02, side * 8.3, 0.045);
    // 교각 쇠사슬 (윈치 → 문짝 상단, 좌우 2줄씩 = 4줄)
    addRod(B, 'iron', 0.28, L.pierTopY + 0.95, side * 7.9, 0.16, L.doorTop + 0.2, side * (L.pierInner - 0.28), 0.05, 5);
    addRod(B, 'iron', -0.28, L.pierTopY + 0.95, side * 7.9, -0.16, L.doorTop + 0.2, side * (L.pierInner - 0.28), 0.05, 5);
    addTorusFlat(B, 'iron', 0.14, 0.045, 0.16, L.doorTop + 0.18, side * (L.pierInner - 0.3), { rx: 0 });
    // 교각 위 램프등 2기
    B.add('iron', cylG(0.05, 0.065, 1.5, 6), { x: side * 1.1, y: L.pierTopY + 0.4 + 0.75, z: side * 9.4 });
  }
  // 호안 위 난간 (교각 양옆 8m)
  for (const side of [1, -1]) for (const sx of [1, -1]) {
    for (let i = 0; i < 4; i++) B.add('trim', cylG(0.14, 0.18, 0.8, 8), { x: sx * (2.4 + i * 2.3), y: G.quayY + 0.4, z: side * 9.86 });
    addBox(B, 'trim', 7.4, 0.14, 0.22, sx * 5.8, G.quayY + 0.7, side * 9.86);
  }
  if (opts.water !== false) addWaterPlane(B, G.tile + 0.02, G.waterWidth + 0.06, 0, 0);

  // 동적: 톱니 윈치 2기 + 문짝 2짝 + 하류 포말
  const gears = [];
  for (const side of [1, -1]) {
    const gear = buildLockGearGroup(ctx, L.gearRadius, L.gearTeeth);
    gear.position.set(0, L.pierTopY + 1.2, side * 8.3);
    gear.name = 'LockGear' + (side > 0 ? 'A' : 'B');
    extras.push(gear); gears.push(gear);
  }
  const leafPos = buildLockLeafGroup(ctx, -1);   // hinge z=+6.5, leaf extends -Z
  leafPos.position.set(0, 0, L.pierInner); leafPos.name = 'LockLeafPos';
  const leafNeg = buildLockLeafGroup(ctx, 1);    // hinge z=-6.5, leaf extends +Z
  leafNeg.position.set(0, 0, -L.pierInner); leafNeg.name = 'LockLeafNeg';
  extras.push(leafPos, leafNeg);
  // 하류 포말 (x > 0 쪽) — 닫혔을 때만 보이는 흰 물살
  let foam = null;
  if (opts.foam !== false) {
    const fm = ctx.mats.foam.clone(); fm.name = 'canal_foam_lock';
    const fg = new THREE.PlaneGeometry(3.0, G.waterWidth - 0.3, 8, 10);
    const fp = fg.attributes.position;
    for (let i = 0; i < fp.count; i++) fp.setZ(i, Math.sin(fp.getX(i) * 5.0) * 0.06 + Math.sin(fp.getY(i) * 1.6) * 0.05);
    foam = new THREE.Mesh(fg, fm);
    foam.rotation.x = -Math.PI / 2 + 0.34;
    foam.position.set(1.9, 0.36, 0);
    foam.name = 'LockFoam';
    foam.renderOrder = 3;
    foam.userData.closedOpacity = L.foamOpacityClosed;
    extras.push(foam);
  }
  const lock = createLockController({ leafPos, leafNeg, gears, foam, initialT: opts.initialT ?? 1 });
  return { extras, lock, anchors: { gate: { x: 0, y: 0.2, z: 0 }, gearL: { x: 0, y: L.pierTopY + 1.2, z: 8.3 }, gearR: { x: 0, y: L.pierTopY + 1.2, z: -8.3 } } };
}

/** 아치교 혹등 교면 높이 — 타일 양끝(z ±10)은 호안 높이, 정점(z 0)은 quayY + deckRise */
function bridgeDeckY(z, rise = CANAL_GRID.deckRise) {
  const G = CANAL_GRID, half = G.tile / 2;
  const zz = clamp(z, -half, half);
  return G.quayY + rise * Math.pow(Math.max(0, Math.cos(Math.PI * zz / G.tile)), 1.15);
}
/** 타원 아치 링(쐐기돌 띠) — zy 평면 타원 호를 따라 튜브, x=xs 위치 */
function addArchRing(B, xs, cy, rx, ry, tube = 0.3) {
  const pts = [];
  for (let i = 0; i <= 26; i++) { const a = Math.PI * (i / 26); pts.push(new THREE.Vector3(xs, cy + (ry + 0.08) * Math.sin(a), (rx + 0.08) * Math.cos(a))); }
  const curve = new THREE.CatmullRomCurve3(pts);
  B.addRaw('trim', new THREE.TubeGeometry(curve, 30, tube, 6, false));
}
function bridgeCommonTop(B, ctx, opts, rise) {
  const G = CANAL_GRID, half = G.tile / 2, bw = G.bridgeWidth;
  // 교면 판석 20단 (혹등)
  const segs = 20, segD = G.tile / segs;
  for (let i = 0; i < segs; i++) {
    const zc = -half + (i + 0.5) * segD;
    const top = bridgeDeckY(zc, rise);
    addBox(B, 'paving', bw - 0.5, 0.42, segD + 0.03, 0, top - 0.42, zc);
    // 난간 (양쪽) + 상단 갓돌
    for (const xs of [1, -1]) {
      addBox(B, 'stone', 0.42, 0.86, segD + 0.03, xs * (bw / 2 - 0.2), top - 0.02, zc);
      addBox(B, 'trim', 0.54, 0.12, segD + 0.03, xs * (bw / 2 - 0.2), top + 0.84, zc);
    }
  }
  // 네 모서리 난간 기둥 + 꼭지
  for (const xs of [1, -1]) for (const zs of [1, -1]) {
    const zc = zs * 9.3, top = bridgeDeckY(zc, rise);
    addBox(B, 'trim', 0.72, 1.5, 0.72, xs * (bw / 2 - 0.2), top - 0.1, zc);
    addBox(B, 'trim', 0.86, 0.14, 0.86, xs * (bw / 2 - 0.2), top + 1.4, zc);
    addSphere(B, 'trim', 0.22, xs * (bw / 2 - 0.2), top + 1.72, zc, 1, 1.2, 1, 0, 0, 0, 10, 8);
  }
  // 교면 램프등 4기 (난간 위 기둥 + 등불)
  for (const xs of [1, -1]) for (const zc of [-5.4, 5.4]) {
    const top = bridgeDeckY(zc, rise), px = xs * (bw / 2 - 0.2);
    B.add('iron', cylG(0.06, 0.085, 2.1, 8), { x: px, y: top + 0.95 + 1.05, z: zc });
    addBox(B, 'iron', 0.5, 0.07, 0.07, px - xs * 0.12, top + 3.02, zc);
    addLantern(B, px, top + 3.0, zc, 1.5);
  }
  // 타일 네 모서리 호안 블록 (수로 밖 양둑)
  for (const xs of [1, -1]) for (const zs of [1, -1]) {
    const x0 = xs > 0 ? bw / 2 : -half, x1 = xs > 0 ? half : -bw / 2;
    const z0 = zs > 0 ? G.waterHalf : -half, z1 = zs > 0 ? half : -G.waterHalf;
    addQuayBlock(B, { x0, x1, z0, z1, curbs: [zs > 0 ? 'nz' : 'pz'], paving: true });
  }
  if (opts.water !== false) addWaterPlane(B, G.tile + 0.02, G.waterWidth + 0.06, 0, 0);
}

function buildBridgeSingle(B, ctx, opts) {
  const G = CANAL_GRID, half = G.tile / 2, bw = G.bridgeWidth;
  const rx = G.archRadius, cy = G.archSpring, ry = G.archRise - G.archSpring;
  const sh = new THREE.Shape();
  sh.moveTo(-half, G.bedY - 0.5); sh.lineTo(half, G.bedY - 0.5); sh.lineTo(half, bridgeDeckY(-half));
  for (let i = 1; i <= 28; i++) { const z = -half + (i / 28) * G.tile; sh.lineTo(-z, bridgeDeckY(z)); }
  sh.lineTo(-half, G.bedY - 0.5); sh.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-rx, G.bedY - 0.2); hole.lineTo(-rx, cy);
  hole.absellipse(0, cy, rx, ry, Math.PI, 0, true);
  hole.lineTo(rx, G.bedY - 0.2); hole.closePath();
  sh.holes.push(hole);
  addExtrudeCS(B, extrudeZY(sh, bw, 0), 0, 'stone', 'stone');
  for (const xs of [1, -1]) addArchRing(B, xs * (bw / 2 + 0.02), cy, rx, ry, 0.3);
  // 아치 종석(키스톤) 2면
  for (const xs of [1, -1]) addBox(B, 'trim', 0.34, 0.9, 0.7, xs * (bw / 2 + 0.05), G.archRise - 0.35, 0);
  bridgeCommonTop(B, ctx, opts, G.deckRise);
}

/** 2연 아치 돌다리 — 15m 메인 아치 + 둑 옆 작은 보행 아치 (시안의 교대 옆 아치) */
function buildBridgeDouble(B, ctx, opts) {
  const G = CANAL_GRID, half = G.tile / 2, bw = G.bridgeWidth;
  const rx = G.archRadius, cy = G.archSpring, ry = G.archRise - G.archSpring;
  const sh = new THREE.Shape();
  sh.moveTo(-half, G.bedY - 0.5); sh.lineTo(half, G.bedY - 0.5); sh.lineTo(half, bridgeDeckY(-half));
  for (let i = 1; i <= 28; i++) { const z = -half + (i / 28) * G.tile; sh.lineTo(-z, bridgeDeckY(z)); }
  sh.lineTo(-half, G.bedY - 0.5); sh.closePath();
  const mainHole = new THREE.Path();
  mainHole.moveTo(-rx, G.bedY - 0.2); mainHole.lineTo(-rx, cy);
  mainHole.absellipse(0, cy, rx, ry, Math.PI, 0, true);
  mainHole.lineTo(rx, G.bedY - 0.2); mainHole.closePath();
  sh.holes.push(mainHole);
  // 작은 둑 옆 아치 (z = +8.6, shape x = -8.6) — span 2.6m · crown 2.7m
  const srx = 1.3, sry = 2.3, scz = 8.6;
  const side = new THREE.Path();
  side.moveTo(-scz - srx, G.bedY - 0.2); side.lineTo(-scz - srx, cy);
  side.absellipse(-scz, cy, srx, sry, Math.PI, 0, true);
  side.lineTo(-scz + srx, G.bedY - 0.2); side.closePath();
  sh.holes.push(side);
  addExtrudeCS(B, extrudeZY(sh, bw, 0), 0, 'stone', 'stone');
  for (const xs of [1, -1]) {
    addArchRing(B, xs * (bw / 2 + 0.02), cy, rx, ry, 0.3);
  }
  // 작은 아치 링 (z = +8.6 평면)
  for (const xs of [1, -1]) {
    const pts = [];
    for (let i = 0; i <= 16; i++) { const a = Math.PI * (i / 16); pts.push(new THREE.Vector3(xs * (bw / 2 + 0.02), cy + (sry + 0.06) * Math.sin(a), scz + (srx + 0.06) * Math.cos(a))); }
    B.addRaw('trim', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.16, 6, false));
  }
  bridgeCommonTop(B, ctx, opts, G.deckRise);
}

function buildMooringQuay(B, ctx, opts) {
  const G = CANAL_GRID;
  addBox(B, 'base', G.tile, 0.4, G.waterWidth + 0.2, 0, G.bedY - 0.1, 0);
  // 부두 플랫폼 (타일보다 깊게 +Z 13.5m)
  addQuayBlock(B, { x0: -10, x1: 10, z0: 7, z1: 13.5, curbs: ['nz', 'px', 'nx', 'pz'], paving: true });
  // 물가 벽면 돌기
  for (let i = 0; i < 9; i++) addBox(B, 'trim', 0.7, 0.3, 0.12, -8.6 + i * 2.15, 0.2 + (i % 2) * 0.5, 6.94);
  // 계류 말뚝 6기 (물가 쪽)
  const postXs = [-8.0, -4.8, -1.6, 1.6, 4.8, 8.0];
  for (const x of postXs) {
    B.add('wood', cylG(0.2, 0.25, 1.7, 10), { x, y: G.quayY + 0.85, z: 7.42 });
    B.add('wood', cylG(0.27, 0.27, 0.14, 10), { x, y: G.quayY + 1.74, z: 7.42 });
    addTorusFlat(B, 'rope', 0.26, 0.055, x, G.quayY + 1.2, 7.42);
    addTorusFlat(B, 'rope', 0.26, 0.055, x, G.quayY + 1.3, 7.42);
  }
  for (let i = 0; i < postXs.length - 1; i++) addCatenary(B, 'rope', postXs[i], G.quayY + 1.28, 7.42, postXs[i + 1], G.quayY + 1.28, 7.42, 0.42, 0.055);
  // 안쪽 말뚝 4기 + 밧줄
  for (const x of [-8.4, -3.0, 3.0, 8.4]) {
    B.add('wood', cylG(0.18, 0.22, 1.4, 10), { x, y: G.quayY + 0.7, z: 13.0 });
    addTorusFlat(B, 'rope', 0.23, 0.055, x, G.quayY + 1.05, 13.0);
  }
  addCatenary(B, 'rope', -8.4, G.quayY + 1.02, 13.0, -3.0, G.quayY + 1.02, 13.0, 0.5, 0.055);
  addCatenary(B, 'rope', 3.0, G.quayY + 1.02, 13.0, 8.4, G.quayY + 1.02, 13.0, 0.5, 0.055);
  // 벽면 쇠고리 3개
  for (const x of [-6.0, 0, 6.0]) {
    B.add('iron', torusG(0.36, 0.075, TAU, 8, 18), { x, y: 0.72, z: 6.93 });
    addBox(B, 'iron', 0.22, 0.22, 0.1, x, 1.0, 6.98);
  }
  // 감아 놓은 밧줄 더미 · 화물 · 그레이트
  for (const [r, y] of [[0.52, 0.1], [0.45, 0.19], [0.38, 0.28], [0.3, 0.36]]) addTorusFlat(B, 'rope', r, 0.075, -5.6, G.quayY + 0.08 + y, 9.4);
  addRod(B, 'rope', -4.9, G.quayY + 0.18, 9.5, -3.4, G.quayY + 0.14, 10.1, 0.065);
  addCrate(B, 1.0, 5.0, G.quayY, 10.4); addCrate(B, 0.8, 6.4, G.quayY, 11.4); addBarrel(B, 0.42, 1.0, 4.0, G.quayY, 11.8);
  addGrateZ(B, 6.4, 0.9, 7, -1, 0.9, 0.72);
  addGrateZ(B, -6.4, 0.9, 7, -1, 0.9, 0.72);
  if (opts.water !== false) addWaterPlane(B, G.tile + 0.02, G.waterWidth + 0.06, 0, 0);
  return { anchors: { mooring: { x: 0, y: G.quayY, z: 7.4 } } };
}

/* ═════════════════════════════════════════════════════════════════════════════
   6. 키트 ⑨ 선착장 · ⑩ 계단 선착장 · ⑪ 목조 크레인 · ⑫ 등대 (+ 공용 화물·등불 부품)
   ═════════════════════════════════════════════════════════════════════════════ */
function barrelGeo(r, h, seg = 14) {
  const prof = [[0.0, 0], [0.8, 0], [0.92, 0.16], [1.0, 0.35], [1.03, 0.5], [1.0, 0.65], [0.92, 0.84], [0.8, 1.0], [0.0, 1.0]];
  const pts = prof.map(([rr, yy]) => new THREE.Vector2(Math.max(0.002, rr * r), yy * h));
  const g = new THREE.LatheGeometry(pts, seg);
  return scaleLatheUV(g, r, h);
}
function addBarrel(B, r, h, x, yBottom, z, ry = 0) {
  B.add('wood', barrelGeo(r, h), { x, y: yBottom, z });
  for (const fy of [0.2, 0.8]) B.add('iron', torusG(r * 1.0, 0.032, TAU, 6, 16), { x, y: yBottom + h * fy, z, rx: Math.PI / 2 });
  B.add('wood', cylG(r * 0.78, r * 0.78, 0.035, 12), { x, y: yBottom + h + 0.014, z });
}
function addCrate(B, s, x, yBottom, z) {
  addBox(B, 'plank', s * 0.94, s * 0.94, s * 0.94, x, yBottom, z);
  const t = Math.max(0.055, s * 0.1), e = s / 2 - t / 2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(B, 'wood', t, s, t, x + sx * e, yBottom, z + sz * e);
  for (const yy of [0, s - t]) {
    for (const sz of [-1, 1]) addBox(B, 'wood', s, t, t, x, yBottom + yy, z + sz * e);
    for (const sx of [-1, 1]) addBox(B, 'wood', t, t, s, x + sx * e, yBottom + yy, z);
  }
  addBeam(B, 'wood', x - s * 0.38, yBottom + t, z + s / 2, x + s * 0.38, yBottom + s - t, z + s / 2, t * 0.8, 0.03);
  addBeam(B, 'wood', x - s * 0.38, yBottom + s - t, z - s / 2, x + s * 0.38, yBottom + t, z - s / 2, t * 0.8, 0.03);
}
function addSack(B, x, yBottom, z, s = 1, ry = 0, key = 'straw') {
  addSphere(B, key, 0.3 * s, x, yBottom + 0.13 * s, z, 1.45, 0.62, 0.88, ry, 0, 0, 9, 6);
  addSphere(B, 'rope', 0.08 * s, x + Math.cos(ry) * 0.02 * s, yBottom + 0.25 * s, z, 0.9, 0.5, 0.9, ry, 0, 0, 6, 4);
}
function addLantern(B, x, y, z, s = 1) {
  // 유리 등실 + 쇠 테두리 + 지붕 + 고리
  addBox(B, 'glass', 0.2 * s, 0.3 * s, 0.2 * s, x, y + 0.06 * s, z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(B, 'iron', 0.035 * s, 0.34 * s, 0.035 * s, x + sx * 0.1 * s, y + 0.04 * s, z + sz * 0.1 * s);
  addBox(B, 'iron', 0.27 * s, 0.055 * s, 0.27 * s, x, y, z);
  addBox(B, 'iron', 0.27 * s, 0.04 * s, 0.27 * s, x, y + 0.39 * s, z);
  B.add('iron', coneG(0.21 * s, 0.17 * s, 8), { x, y: y + 0.51 * s, z });
  B.add('iron', torusG(0.05 * s, 0.016 * s, TAU, 5, 10), { x, y: y + 0.63 * s, z });
}
function addCatenary(B, key, ax, ay, az, bx, by, bz, sag, r = 0.04) {
  const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz);
  const m = a.clone().lerp(b, 0.5); m.y -= sag;
  B.addRaw(key, new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, m, b), 12, r, 5, false));
}

function buildWoodenDock(B, ctx, opts) {
  const G = CANAL_GRID, T = G.quayY;
  addBox(B, 'base', G.tile, 0.4, G.waterWidth + 0.2, 0, G.bedY - 0.1, 0);
  // 석조 기저 (z 7..13.2) — 윗면은 나무 판재 데크로 덮는다
  addQuayBlock(B, { x0: -5.2, x1: 5.2, z0: 7, z1: 13.2, curbs: [], paving: false });
  // 판재 데크 16장 (X 폭 0.62 · Z 길이 8.2: z 5.0..13.2), 윗면 T+0.07
  const deckTop = T + 0.07, th = 0.13;
  for (let i = 0; i < 16; i++) {
    const x = -4.65 + i * 0.62;
    addBox(B, 'plank', 0.58, th, 8.2, x, deckTop - th, 9.1);
  }
  // 잔교 밑 받침 빔 + 물가 말뚝 4기
  for (const x of [-4.55, 0, 4.55]) addBox(B, 'wood', 0.26, 0.26, 8.0, x, deckTop - th - 0.26, 9.15);
  for (const sx of [-4.4, -1.6, 1.6, 4.4]) for (const z of [5.35, 6.8]) {
    B.add('wood', cylG(0.19, 0.24, deckTop + 0.42 - G.bedY, 10), { x: sx, y: (deckTop + 0.42 + G.bedY) / 2, z });
    addTorusFlat(B, 'rope', 0.24, 0.05, sx, deckTop + 0.26, z);
  }
  for (const sx of [-4.4, 4.4]) addRod(B, 'wood', sx, 0.2, 5.35, sx, deckTop - 0.2, 7.4, 0.09);
  // 사다리 (물가 z 5.0 앞, x 0.4..1.3)
  for (const xo of [0.4, 1.3]) addRod(B, 'wood', xo, deckTop + 0.06, 5.0, xo, -0.7, 4.82, 0.06);
  for (let i = 0; i < 7; i++) addRod(B, 'wood', 0.4, deckTop - 0.4 - i * 0.5, 4.98 - i * 0.012, 1.3, deckTop - 0.4 - i * 0.5, 4.98 - i * 0.012, 0.044);
  // 등불 기둥 (x -4.0, z 9.2) + 팔 + 등불
  B.add('wood', cylG(0.12, 0.16, 3.6, 10), { x: -4.0, y: deckTop + 1.8, z: 9.2 });
  addBox(B, 'wood', 1.1, 0.17, 0.17, -3.45, deckTop + 3.3, 9.2);
  addRod(B, 'wood', -4.0, deckTop + 2.75, 9.2, -3.55, deckTop + 3.28, 9.2, 0.07);
  addRod(B, 'iron', -2.92, deckTop + 3.3, 9.2, -2.92, deckTop + 3.05, 9.2, 0.035);
  addLantern(B, -2.92, deckTop + 2.55, 9.2, 1.9);
  // 화물: 상자 2 · 통 2 · 자루 2
  addCrate(B, 1.1, 3.0, deckTop, 11.2); addCrate(B, 0.8, 1.9, deckTop, 11.9);
  addBarrel(B, 0.42, 1.0, 3.9, deckTop, 10.3); addBarrel(B, 0.38, 0.9, 0.5, deckTop, 12.2);
  addSack(B, 2.4, deckTop, 10.2, 1.3, 0.3); addSack(B, 1.2, deckTop, 10.9, 1.1, -0.4);
  addGrateZ(B, 2.4, 0.9, 7, -1, 0.9, 0.72);
  if (opts.water !== false) addWaterPlane(B, G.tile + 0.02, G.waterWidth + 0.06, 0, 0);
  return { anchors: { lantern: { x: -2.92, y: deckTop + 2.8, z: 9.2 }, deck: { x: 0, y: deckTop, z: 7.4 } } };
}

function buildStoneStairLanding(B, ctx, opts) {
  const G = CANAL_GRID, T = G.quayY;
  addBox(B, 'base', G.tile, 0.4, G.waterWidth + 0.2, 0, G.bedY - 0.1, 0);
  // 플랫폼 (z 8.2..13.5) + 계단 양옆 날개벽 (x ±3.5..±4.4, z 5.4..8.2)
  addQuayBlock(B, { x0: -8.5, x1: 8.5, z0: 8.2, z1: 13.5, curbs: ['pz', 'nx', 'px'], paving: true });
  for (const sx of [-1, 1]) {
    addQuayBlock(B, { x0: sx > 0 ? 3.5 : -8.5, x1: sx > 0 ? 8.5 : -3.5, z0: 7, z1: 8.2, curbs: ['nz', sx > 0 ? 'px' : 'nx'], paving: true });
    addQuayBlock(B, { x0: sx > 0 ? 3.5 : -4.4, x1: sx > 0 ? 4.4 : -3.5, z0: 5.4, z1: 7, top: T, curbs: ['nz', sx > 0 ? 'px' : 'nx'], paving: true });
  }
  // 물가로 내려가는 넓은 계단 9단 (x -3.5..3.5, z 8.2 → 4.96, 마지막 단 물속)
  for (let i = 0; i < 9; i++) {
    const top = T - (i + 1) * 0.34;
    const zFar = 8.2 - i * 0.36, zNear = zFar - 0.36;
    addBox(B, 'trim', 7.0, top - G.bedY, 0.36, 0, G.bedY, (zFar + zNear) / 2);
  }
  // 성곽 흉벽(메를론) — 뒤쪽 z 13.2 · 좌우 x ±8.2 · 날개벽 x ±4.1
  const merl = (x, y, z, w, d) => { addBox(B, 'stone', w, 0.62, d, x, y, z); addBox(B, 'trim', w + 0.1, 0.11, d + 0.1, x, y + 0.62, z); };
  for (let i = 0; i < 7; i++) merl(-7.2 + i * 2.4, T, 13.36, 1.3, 0.52);
  for (const sx of [1, -1]) {
    for (let i = 0; i < 2; i++) merl(sx * 8.3, T, 9.6 + i * 2.4, 0.5, 1.3);
    for (let i = 0; i < 2; i++) merl(sx * 4.05, T, 5.8 + i * 1.1, 0.52, 0.6);
  }
  // 물가 벽면 쇠고리 · 물때 돌기
  for (const sx of [1, -1]) B.add('iron', torusG(0.34, 0.07, TAU, 8, 18), { x: sx * 5.6, y: 0.8, z: 6.93 });
  for (let i = 0; i < 5; i++) addBox(B, 'trim', 0.7, 0.3, 0.12, -7.0 + i * 3.5, 0.15 + (i % 2) * 0.45, 6.94);
  // 바닥 밧줄 더미 · 나무 말뚝
  for (const [r, y] of [[0.46, 0], [0.4, 0.09], [0.33, 0.18]]) addTorusFlat(B, 'rope', r, 0.07, 1.0, T + 0.1 + y, 10.2);
  addTorusFlat(B, 'rope', 0.42, 0.07, -1.6, T + 0.1, 10.4);
  addTorusFlat(B, 'rope', 0.35, 0.07, -1.6, T + 0.19, 10.4);
  addGrateZ(B, -6.4, 0.9, 7, -1, 0.9, 0.72);
  if (opts.water !== false) addWaterPlane(B, G.tile + 0.02, G.waterWidth + 0.06, 0, 0);
  return { anchors: { landing: { x: 0, y: 0.4, z: 5.2 } } };
}

function buildWoodenCraneDock(B, ctx, opts) {
  const G = CANAL_GRID, T = G.quayY;
  addBox(B, 'base', G.tile, 0.4, G.waterWidth + 0.2, 0, G.bedY - 0.1, 0);
  // 플랫폼 (z 7..13.5) — 앞 왼쪽 x -10..-5.6 구간은 z 8.4부터 (계단 recess)
  addQuayBlock(B, { x0: -10, x1: -5.6, z0: 8.4, z1: 13.5, curbs: ['pz', 'nx'], paving: true });
  addQuayBlock(B, { x0: -5.6, x1: 10, z0: 7, z1: 13.5, curbs: ['nz', 'px', 'pz'], paving: true });
  // 앞 왼쪽 계단 4단 (z 8.4 → 7.1)
  for (let i = 0; i < 4; i++) {
    const top = T - (i + 1) * 0.32;
    const zFar = 8.4 - i * 0.32, zNear = zFar - 0.32;
    addBox(B, 'trim', 4.4, top - G.bedY, 0.32, -7.8, G.bedY, (zFar + zNear) / 2);
  }
  // ── 목조 크레인 (기준 cx 0.5, z 9.6) — 1.6배 스케일 ──
  const cx = 0.5;
  for (const z of [9.1, 10.05]) addBox(B, 'wood', 4.0, 0.32, 0.38, cx, T, z);                        // 스키드 빔 2
  for (const x of [cx - 1.25, cx + 1.25]) addBox(B, 'wood', 0.36, 0.26, 3.7, x, T + 0.32, 9.6);    // 가로 침목 2
  // A 프레임 다리 2 + 뒷 버팀 2 + 킹 포스트
  for (const sx of [-1, 1]) {
    addRod(B, 'wood', cx + sx * 0.92, T + 0.52, 9.05, cx, T + 4.05, 8.95, 0.16);
    addRod(B, 'wood', cx, T + 4.05, 8.95, cx + sx * 0.76, T + 0.55, 11.7, 0.135);
  }
  addRod(B, 'wood', cx, T + 0.5, 9.7, cx, T + 3.98, 8.98, 0.16);
  // 지브 붐 (물 위 -Z 쪽으로 길게) + 받침
  addRod(B, 'wood', cx, T + 0.9, 8.55, cx, T + 4.62, 5.4, 0.2);
  addRod(B, 'wood', cx, T + 2.2, 8.95, cx, T + 3.3, 6.7, 0.115);
  // 도르래 2기 (축 X) + 쐐기 판
  for (const [py, pz, pr] of [[T + 4.05, 8.95, 0.36], [T + 4.66, 5.45, 0.28]]) {
    B.add('wood', torusG(pr, 0.1, TAU, 8, 16), { x: cx, y: py, z: pz, ry: Math.PI / 2 });
    B.add('iron', cylG(0.09, 0.09, 0.3, 8), { x: cx, y: py, z: pz, rz: Math.PI / 2 });
    for (const sx of [-1, 1]) addBox(B, 'wood', 0.1, pr * 1.9, 0.16, cx + sx * 0.2, py - pr * 0.95, pz);
  }
  // 윈치 드럼 + 크랭크
  B.add('wood', cylG(0.34, 0.34, 0.9, 12), { x: cx, y: T + 1.06, z: 11.1, rz: Math.PI / 2 });
  for (const sx of [-1, 1]) addBox(B, 'wood', 0.15, 1.06, 0.8, cx + sx * 0.54, T + 0.45, 11.1);
  addRod(B, 'iron', cx + 0.64, T + 1.06, 11.1, cx + 1.12, T + 1.58, 11.1, 0.056);
  addRod(B, 'wood', cx + 1.12, T + 1.58, 10.84, cx + 1.12, T + 1.58, 11.36, 0.065);
  // 밧줄: 윈치 → 꼭대기 도르래 → 지브 끝 도르래 → 갈고리
  addRod(B, 'rope', cx, T + 1.34, 10.84, cx, T + 4.02, 9.08, 0.056);
  addRod(B, 'rope', cx, T + 4.12, 8.86, cx, T + 4.72, 5.55, 0.056);
  addRod(B, 'rope', cx, T + 4.56, 5.35, cx, T + 1.55, 5.4, 0.056);
  addBox(B, 'wood', 0.32, 0.5, 0.3, cx, T + 1.05, 5.4);
  B.add('iron', torusG(0.26, 0.07, Math.PI * 1.55, 6, 14), { x: cx, y: T + 0.78, z: 5.4, rz: 0.5 });
  // 화물: 통 3 · 상자 4
  addBarrel(B, 0.52, 1.25, -4.4, T, 11.3); addBarrel(B, 0.46, 1.1, -5.4, T, 10.5); addBarrel(B, 0.46, 1.1, -3.6, T, 12.6);
  addCrate(B, 1.3, 3.6, T, 11.4); addCrate(B, 1.0, 2.9, T, 12.6); addCrate(B, 0.95, 4.7, T, 12.7); addCrate(B, 1.1, 1.7, T, 12.5);
  // 물가 나무 받침대 (앞쪽) + 밧줄
  for (const x of [-0.6, 2.6]) {
    B.add('wood', cylG(0.18, 0.22, 1.5, 10), { x, y: T + 0.75, z: 7.45 });
    addTorusFlat(B, 'rope', 0.235, 0.05, x, T + 1.15, 7.45);
  }
  addCatenary(B, 'rope', -0.6, T + 1.1, 7.45, 2.6, T + 1.1, 7.45, 0.42, 0.06);
  addGrateZ(B, 7.0, 0.9, 7, -1, 0.9, 0.72);
  if (opts.water !== false) addWaterPlane(B, G.tile + 0.02, G.waterWidth + 0.06, 0, 0);
  return { anchors: { hook: { x: cx, y: T + 0.78, z: 5.4 }, crane: { x: cx, y: T, z: 9.6 } } };
}

function buildLighthouse(B, ctx, opts) {
  const G = CANAL_GRID, T = G.quayY, tx = 0.0, tz = 10.2;
  addBox(B, 'base', G.tile, 0.4, G.waterWidth + 0.2, 0, G.bedY - 0.1, 0);
  // 기단 플랫폼 (x -8.5..8.5, z 7..13.5)
  addQuayBlock(B, { x0: -8.5, x1: 8.5, z0: 7, z1: 13.5, curbs: ['nz', 'nx', 'px', 'pz'], paving: true });
  // 앞쪽 물가 계단 4단
  for (let i = 0; i < 4; i++) {
    const top = T - (i + 1) * 0.32, zFar = 7.0 - i * 0.32, zNear = zFar - 0.32;
    addBox(B, 'trim', 3.4, top - G.bedY, 0.32, 0.0, G.bedY, (zFar + zNear) / 2);
  }
  // 원형 석탑 (라테) T..T+7.6 (v1 5.1m × 1.5)
  const towerPts = [[2.0, 0], [1.95, 0.75], [1.82, 2.55], [1.65, 4.8], [1.48, 6.6], [1.38, 7.6]].map(([r, y]) => new THREE.Vector2(r, y));
  const towerGeo = new THREE.LatheGeometry(towerPts, 24);
  scaleLatheUV(towerGeo, 1.6, 7.6);
  B.add('stone', towerGeo, { x: tx, y: T, z: tz });
  B.add('base', cylG(2.0, 2.28, 0.62, 24), { x: tx, y: T + 0.31, z: tz });
  B.add('trim', cylG(2.06, 2.24, 0.27, 24), { x: tx, y: T + 7.74, z: tz });
  B.add('trim', cylG(2.16, 2.16, 0.12, 24), { x: tx, y: T + 7.93, z: tz });
  // 갤러리 난간 (기둥 14 + 상·중 링)
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU;
    B.add('iron', cylG(0.05, 0.05, 1.05, 6), { x: tx + Math.cos(a) * 2.0, y: T + 7.99 + 0.525, z: tz + Math.sin(a) * 2.0 });
  }
  for (const yy of [0.96, 0.5]) B.add('iron', torusG(2.0, 0.065, TAU, 6, 24), { x: tx, y: T + 7.99 + yy, z: tz, rx: Math.PI / 2 });
  // 등실: 쇠테 원반 + 유리 원통 + 황동 멀리언 8 + 처마 + 황동 돔 + 꼭지
  B.add('trim', cylG(1.28, 1.4, 0.3, 18), { x: tx, y: T + 7.99 + 0.15, z: tz });
  B.add('iron', cylG(1.28, 1.28, 0.07, 18), { x: tx, y: T + 7.99 + 0.33, z: tz });
  const glassY = T + 7.99 + 0.33;
  B.add('glass', cylG(1.08, 1.08, 1.58, 8, true), { x: tx, y: glassY + 0.82, z: tz });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + Math.PI / 8;
    B.add('gold', cylG(0.07, 0.07, 1.62, 6), { x: tx + Math.cos(a) * 1.12, y: glassY + 0.82, z: tz + Math.sin(a) * 1.12 });
  }
  B.add('gold', torusG(1.13, 0.05, TAU, 6, 18), { x: tx, y: glassY + 1.62, z: tz, rx: Math.PI / 2 });
  B.add('trim', cylG(1.4, 1.2, 0.27, 18), { x: tx, y: glassY + 1.76, z: tz });
  const dome = new THREE.SphereGeometry(1.22, 20, 10, 0, TAU, 0, Math.PI / 2);
  dome.scale(1, 1.1, 1);
  B.add('gold', dome, { x: tx, y: glassY + 1.9, z: tz });
  B.add('gold', cylG(0.05, 0.075, 0.54, 6), { x: tx, y: glassY + 1.9 + 1.22, z: tz });
  B.add('gold', sphereG(0.15, 10, 8), { x: tx, y: glassY + 1.9 + 1.55, z: tz });
  addRod(B, 'gold', tx - 0.33, glassY + 1.9 + 1.28, tz, tx + 0.33, glassY + 1.9 + 1.28, tz, 0.036);
  // 문 (+X 쪽) + 문틀
  addBox(B, 'dark', 0.16, 1.8, 0.82, tx + 1.95, T + 1.5, tz);
  addBox(B, 'trim', 0.26, 0.22, 1.05, tx + 1.95, T + 3.3, tz);
  for (const sz of [-1, 1]) addBox(B, 'trim', 0.26, 1.8, 0.15, tx + 1.95, T + 1.5, tz + sz * 0.48);
  // 둘레 외돌계단 8단 (문 쪽 +X 반원호)
  for (let i = 0; i < 8; i++) {
    const th = -0.98 + i * 0.28;
    const top = T + (i + 1) * 0.22, rr = 2.62;
    addBox(B, 'trim', 1.15, top - T + 0.02, 0.66, tx + Math.cos(th) * rr, T, tz + Math.sin(th) * rr, { ry: -th });
    addBox(B, 'stone', 0.28, 0.62, 0.68, tx + Math.cos(th) * (rr + 0.7), T + (i + 1) * 0.22, tz + Math.sin(th) * (rr + 0.7), { ry: -th });
  }
  // 작은 창 3개
  for (const [ang, wy] of [[-2.5, 4.3], [0.9, 5.5], [2.6, 6.6]]) {
    const rr = 1.72 - (wy - 3.7) * 0.06;
    addBox(B, 'dark', 0.14, 0.66, 0.34, tx + Math.cos(ang) * rr, T + wy, tz + Math.sin(ang) * rr, { ry: -ang + Math.PI / 2 });
    addBox(B, 'trim', 0.22, 0.13, 0.5, tx + Math.cos(ang) * (rr + 0.04), T + wy - 0.13, tz + Math.sin(ang) * (rr + 0.04), { ry: -ang + Math.PI / 2 });
  }
  // 뒤쪽 낮은 방파제 벽
  addBox(B, 'stone', 2.2, 1.35, 0.85, 4.6, T, 7.5);
  addBox(B, 'trim', 2.36, 0.2, 1.0, 4.6, T + 1.35, 7.5);
  if (opts.water !== false) addWaterPlane(B, G.tile + 0.02, G.waterWidth + 0.06, 0, 0);
  return { anchors: { lamp: { x: tx, y: glassY + 0.82, z: tz }, door: { x: tx + 1.95, y: T + 2.4, z: tz } } };
}

/* ═════════════════════════════════════════════════════════════════════════════
   6b. 지선 키트 — ⑬ 지선 직선 수로 6.5m · ⑭ 지선 나무다리 (나룻배 통과)
   ═════════════════════════════════════════════════════════════════════════════ */
function buildBranchStraight(B, ctx, opts) {
  const G = CANAL_GRID, bh = G.branchWaterHalf, T = G.quayY;
  addBox(B, 'base', G.branchWaterWidth + 0.2, 0.4, G.tile, 0, G.bedY - 0.1, 0);
  // 좌우 호안 (x ±3.25..±6.0 — 폭 2.75m) · 그 바깥은 지형 잔디
  addQuayBlock(B, { x0: bh, x1: bh + 2.75, z0: -10, z1: 10, curbs: ['nx'], paving: true });
  addQuayBlock(B, { x0: -(bh + 2.75), x1: -bh, z0: -10, z1: 10, curbs: ['px'], paving: true });
  // 물때 돌기 · 배수 그레이트
  for (let i = 0; i < 6; i++) addBox(B, 'trim', 0.14, 0.3, 0.7, bh - 0.06, 0.18 + (i % 2) * 0.5, -8.2 + i * 3.1);
  for (let i = 0; i < 6; i++) addBox(B, 'trim', 0.14, 0.3, 0.7, -bh + 0.06, 0.15 + (i % 2) * 0.5, -8.5 + i * 3.1);
  addGrateX(B, 6.4, 0.9, -bh, 1, 0.9, 0.72);
  addGrateX(B, -6.0, 0.9, bh, -1, 0.9, 0.72);
  // 계류 말뚝 2기
  for (const z of [-7.4, 7.8]) {
    B.add('wood', cylG(0.13, 0.16, 1.0, 8), { x: -bh + 0.36, y: 0.16, z });
    addTorusFlat(B, 'rope', 0.155, 0.04, -bh + 0.36, 0.6, z);
  }
  if (opts.water !== false) addWaterPlane(B, G.branchWaterWidth + 0.04, G.tile + 0.02, 0, 0);
}

function buildBranchBridgeWood(B, ctx, opts) {
  const G = CANAL_GRID, bh = G.branchWaterHalf, T = G.quayY;
  const BB = CANAL_STANDARD.branchBridge;
  const hx = BB.halfSpanX, hw = BB.halfWidthZ;
  addBox(B, 'base', G.branchWaterWidth + 0.2, 0.4, G.tile, 0, G.bedY - 0.1, 0);
  addQuayBlock(B, { x0: bh, x1: bh + 2.75, z0: -10, z1: 10, curbs: ['nx'], paving: true });
  addQuayBlock(B, { x0: -(bh + 2.75), x1: -bh, z0: -10, z1: 10, curbs: ['px'], paving: true });
  const deckY = (x) => T + BB.deckRise * Math.pow(Math.max(0, Math.cos(Math.PI * x / (hx * 2))), 1.3);
  // 데크 판재 22장 (Z 길이 2.8)
  for (let i = 0; i < 22; i++) {
    const xc = -hx + (i + 0.5) * (hx * 2 / 22);
    addBox(B, 'plank', 0.64, 0.12, hw * 2, xc, deckY(xc) - 0.12, 0);
  }
  // 받침 빔 2줄 (z ±0.95) — 아치를 따라 조각
  for (let i = 0; i < 11; i++) {
    const xc = -hx + (i + 0.5) * (hx * 2 / 11);
    for (const sz of [-0.95, 0.95]) addBox(B, 'wood', hx * 2 / 11 + 0.04, 0.24, 0.26, xc, deckY(xc) - 0.36, sz);
  }
  // 난간: 말뚝 7쌍 + 상단 레일
  for (const sgn of [1, -1]) {
    let prev = null;
    for (let i = 0; i <= 6; i++) {
      const x = -hx + 0.28 + i * (hx * 2 - 0.56) / 6;
      const y0 = deckY(x);
      B.add('wood', cylG(0.08, 0.095, 1.1, 6), { x, y: y0 + 0.55, z: sgn * (hw - 0.08) });
      const cur = [x, y0 + 1.06, sgn * (hw - 0.08)];
      if (prev) addRod(B, 'wood', prev[0], prev[1], prev[2], cur[0], cur[1], cur[2], 0.065, 5);
      prev = cur;
    }
  }
  // 물가 트레슬 말뚝 2쌍 (x ±3.0 · 수로 한가운데 기둥 0 → 나룻배·노 통행 폭 5.5m+) + 가로보 + 사선 버팀대
  for (const tx of [-3.0, 3.0]) {
    for (const sz of [-1.15, 1.15]) {
      B.add('wood', cylG(0.17, 0.21, T + 0.42 - G.bedY + 0.3, 10), { x: tx, y: (T + 0.42 + G.bedY - 0.3) / 2, z: sz });
    }
    addBox(B, 'wood', 0.28, 0.3, 2.8, tx, T + 0.12, 0);
    addBeam(B, 'wood', tx, T - 1.3, -1.15, tx, T + 0.15, 1.15, 0.15, 0.1);
    addBeam(B, 'wood', tx, T - 1.3, 1.15, tx, T + 0.15, -1.15, 0.15, 0.1);
  }
  // 동서 호안 끝 말뚝 받침 (x ±3.6..±hx)
  for (const sz of [-1.15, 1.15]) {
    addBox(B, 'wood', hx - bh - 0.2, 0.3, 0.3, (bh + hx) / 2, T, sz);
    addBox(B, 'wood', hx - bh - 0.2, 0.3, 0.3, -(bh + hx) / 2, T, sz);
  }
  addGrateX(B, 6.2, 0.9, -bh, 1, 0.9, 0.72);
  if (opts.water !== false) addWaterPlane(B, G.branchWaterWidth + 0.04, G.tile + 0.02, 0, 0);
  return { anchors: { bridge: { x: 0, y: T + BB.deckRise, z: 0 } } };
}

/* ═════════════════════════════════════════════════════════════════════════════
   7. 선박 3종 — 로프트 선체(Loft Hull) · 운하 나룻배 · 물자 수송 바지선 · 대형 범선 캐랙
   ═════════════════════════════════════════════════════════════════════════════ */
function makeHullProfile({ length, beam, depth, sheer, bowRise, sternRise, bowK = 0.42, sternK = 0.16, sectionPow = 1.5 }) {
  function halfBeam(s) {
    const sc = clamp(s, 0, 1);
    let f;
    if (sc < sternK) f = 0.56 + 0.44 * Math.sqrt(sc / sternK);
    else if (sc > 1 - bowK) f = Math.pow(Math.max(0.0001, Math.cos(((sc - (1 - bowK)) / bowK) * Math.PI * 0.5)), 0.72);
    else f = 1 - 0.05 * Math.pow(Math.abs((sc - 0.45) / 0.55), 2);
    return (beam / 2) * Math.max(0.022, f);
  }
  function topY(s) {
    const sc = clamp(s, 0, 1);
    return sheer + bowRise * smoothstep01((sc - 0.66) / 0.34) + sternRise * smoothstep01((0.24 - sc) / 0.24);
  }
  function bottomY(s) {
    const sc = clamp(s, 0, 1);
    const bs = smoothstep01((sc - 0.6) / 0.4), ss = smoothstep01((0.22 - sc) / 0.22);
    return sheer - depth * (1 - 0.62 * bs - 0.36 * ss);
  }
  return { length, beam, depth, sheer, halfBeam, topY, bottomY, sectionPow };
}
function buildHullGeometry(P, stations = 24, girth = 10) {
  const pos = [], uv = [], idx = [];
  const nGi = girth + 1;
  for (let i = 0; i <= stations; i++) {
    const s = i / stations, x = (s - 0.5) * P.length;
    const w = P.halfBeam(s), t = P.topY(s), b = P.bottomY(s);
    for (let j = 0; j <= girth; j++) {
      const u = j / girth, phi = u * Math.PI;
      const c = Math.cos(phi);
      const z = -w * Math.sign(c) * Math.pow(Math.abs(c), 0.82);
      const y = b + (t - b) * Math.pow(Math.abs(c), P.sectionPow);
      pos.push(x, y, z);
      uv.push(s * P.length * 0.5, u * (P.depth * 2.2 + 0.8));
    }
  }
  for (let i = 0; i < stations; i++) for (let j = 0; j < girth; j++) {
    const a = i * nGi + j, b = a + 1, c = a + nGi, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** 현측(舷側) 난간 — 말뚝 + 상단 레일 */
function addBulwarkRail(B, P, { x0, x1, step = 1.1, h = 0.7, yOffset = 0.0, sideFrac = 0.93, both = true, r = 0.05, key = 'wood' }) {
  const n = Math.max(2, Math.round((x1 - x0) / step));
  for (const sgn of (both ? [1, -1] : [1])) {
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const x = x0 + (i / n) * (x1 - x0);
      const s = clamp(x / P.length + 0.5, 0, 1);
      const y0 = P.topY(s) + yOffset;
      const z = sgn * P.halfBeam(s) * sideFrac;
      B.add(key, cylG(r, r * 1.15, h, 6), { x, y: y0 + h / 2, z });
      const cur = [x, y0 + h, z];
      if (prev) addRod(B, key, prev[0], prev[1], prev[2], cur[0], cur[1], cur[2], r * 0.85, 5);
      prev = cur;
    }
  }
}

function buildRowboat(ctx) {
  const V = VESSELS['canal-rowboat'];
  const { length: L, beam, depth, sheer } = V;
  const P = makeHullProfile({ length: L, beam, depth, sheer, bowRise: 0.34, sternRise: 0.18, bowK: 0.4, sternK: 0.17, sectionPow: 1.35 });
  const B = createBatch(ctx.mats, 'Vessel:canal-rowboat');
  B.addRaw('woodDouble', buildHullGeometry(P, 24, 10));
  // 트랜섬(선미판) + 쇠띠
  const sb = P.bottomY(0), st = P.topY(0), sw = P.halfBeam(0);
  addBox(B, 'wood', 0.07, st - sb, sw * 1.86, -L / 2 + 0.03, sb, 0);
  for (const fy of [0.25, 0.72]) addBox(B, 'iron', 0.1, 0.09, sw * 1.9, -L / 2 + 0.02, sb + (st - sb) * fy, 0);
  // 현측 캡 레일 (튜브 2줄)
  for (const sgn of [1, -1]) {
    const pts = [];
    for (let i = 0; i <= 14; i++) { const s = i / 14; pts.push(new THREE.Vector3((s - 0.5) * L, P.topY(s) + 0.035, sgn * P.halfBeam(s))); }
    B.addRaw('wood', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.055, 5, false));
  }
  // 선수 기둥
  addRod(B, 'wood', L / 2 - 0.12, P.bottomY(0.97) + 0.1, 0, L / 2 + 0.14, P.topY(1) + 0.16, 0, 0.075);
  addBox(B, 'iron', 0.16, 0.5, 0.09, L / 2 - 0.03, P.topY(0.9) + 0.02, 0);
  // 바닥 판재 3줄
  addBox(B, 'plank', 2.5, 0.05, 0.28, -0.1, 0.12, 0); addBox(B, 'plank', 2.0, 0.05, 0.26, 0.35, 0.12, 0.31); addBox(B, 'plank', 2.0, 0.05, 0.26, 0.35, 0.12, -0.31);
  // 좌판(스롤) 3개
  for (const s of [0.3, 0.52, 0.74]) {
    const w = P.halfBeam(s), x = (s - 0.5) * L, ty = P.topY(s) - 0.24;
    addBox(B, 'plank', 0.34, 0.06, w * 2 - 0.14, x, ty, 0);
    addBox(B, 'wood', 0.08, 0.06, w * 2 - 0.16, x - 0.1, ty - 0.06, 0);
  }
  // 노 2자루 + 노걸이
  for (const sgn of [1, -1]) {
    const ox = 0.22, oy = P.topY(0.56) + 0.05, oz = sgn * (P.halfBeam(0.56) + 0.02);
    addRod(B, 'wood', -1.25, 0.74, sgn * 0.22, 1.5, 0.5, sgn * 1.68, 0.035);
    addBeam(B, 'plank', 1.42, 0.51, sgn * 1.58, 2.05, 0.44, sgn * 2.34, 0.17, 0.03);
    // 노걸이 U자
    addRod(B, 'iron', ox, oy - 0.04, oz, ox, oy + 0.14, oz, 0.022); addRod(B, 'iron', ox - 0.07, oy + 0.13, oz, ox + 0.07, oy + 0.13, oz, 0.022);
  }
  // 뱃머리 등불 팔 + 등불
  {
    const a = new THREE.Vector3(1.78, P.topY(0.92) + 0.04, 0.04), m = new THREE.Vector3(1.95, 1.52, 0.04), b = new THREE.Vector3(2.42, 1.46, 0.04);
    B.addRaw('iron', new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, m, b), 12, 0.032, 5, false));
    addRod(B, 'iron', 2.42, 1.46, 0.04, 2.42, 1.3, 0.04, 0.022);
    addLantern(B, 2.42, 0.94, 0.04, 1.0);
  }
  // 뱃머리 밧줄 사리 + 선미 천막 꾸러미
  for (const [r, y] of [[0.2, 0], [0.165, 0.07], [0.13, 0.14]]) addTorusFlat(B, 'rope', r, 0.042, 1.18, 0.2 + y, -0.24);
  addSphere(B, 'cloth', 0.3, -1.42, P.topY(0.18) - 0.04, 0, 1.4, 0.56, 0.92, 0, 0, 0, 10, 7);
  for (const xo of [-1.62, -1.22]) addTorusFlat(B, 'rope', 0.3, 0.03, xo, P.topY(0.18) - 0.04, 0, { ry: 0, rx: Math.PI / 2, rz: 0 });
  // 현측 쇠고리 · 철판
  for (const sgn of [1, -1]) {
    B.add('iron', torusG(0.085, 0.028, TAU, 6, 14), { x: 0.35, y: 0.16, z: sgn * (P.halfBeam(0.58) + 0.03) });
    addBox(B, 'iron', 0.42, 0.1, 0.05, -0.4, P.topY(0.41) - 0.16, sgn * (P.halfBeam(0.41) + 0.01));
  }
  const group = B.finalize('Vessel:canal-rowboat');
  group.userData.tris = group.userData.tris || 0;
  return { group, P, anchors: { lantern: { x: 2.42, y: 1.1, z: 0.04 }, cabin: { x: 0, y: 0.3, z: 0 } } };
}

function buildBarge(ctx) {
  const V = VESSELS['cargo-barge'];
  const { length: L, beam, depth, sheer } = V;
  const P = makeHullProfile({ length: L, beam, depth, sheer, bowRise: 0.66, sternRise: 0.7, bowK: 0.44, sternK: 0.15, sectionPow: 2.0 });
  const B = createBatch(ctx.mats, 'Vessel:cargo-barge');
  B.addRaw('woodDouble', buildHullGeometry(P, 28, 12));
  // 트랜섬 + 높은 선미 기둥
  const sb = P.bottomY(0), st = P.topY(0), sw = P.halfBeam(0);
  addBox(B, 'wood', 0.1, st - sb, sw * 1.86, -L / 2 + 0.05, sb, 0);
  addBox(B, 'wood', 0.2, 1.5, 0.24, -L / 2 + 0.02, st - 0.3, 0);
  addBox(B, 'trim', 0.26, 0.12, 0.32, -L / 2 + 0.02, st + 1.2, 0);
  // 현측 캡 레일
  for (const sgn of [1, -1]) {
    const pts = [];
    for (let i = 0; i <= 16; i++) { const s = i / 16; pts.push(new THREE.Vector3((s - 0.5) * L, P.topY(s) + 0.04, sgn * P.halfBeam(s))); }
    B.addRaw('wood', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, 0.075, 5, false));
  }
  // 선수 기둥
  addRod(B, 'wood', L / 2 - 0.15, P.bottomY(0.96) + 0.12, 0, L / 2 + 0.16, P.topY(1) + 0.18, 0, 0.1);
  // 갑판 (중앙 0.78) + 선수·선미 갑판
  addBox(B, 'plank', 7.3, 0.07, 1.62, 0.15, 0.72, 0);
  addBox(B, 'plank', 1.9, 0.07, 1.1, 3.75, 1.28, 0);
  addBox(B, 'plank', 1.7, 0.07, 1.3, -3.7, 1.42, 0);
  // ── 화물: 나무 상자 · 자루 · 통 ──
  addCrate(B, 0.74, -2.35, 0.79, -0.34); addCrate(B, 0.62, -2.3, 1.53, -0.3);
  addCrate(B, 0.66, -1.55, 0.79, 0.28); addCrate(B, 0.7, -0.86, 0.79, -0.32);
  addCrate(B, 0.58, -2.65, 0.79, 0.42); addCrate(B, 0.6, 0.05, 0.79, 0.38);
  addSack(B, -1.9, 0.79, -0.4, 1.05, 0.25); addSack(B, -1.15, 0.79, 0.3, 0.95, -0.4); addSack(B, -2.75, 0.79, -0.42, 0.9, 0.1); addSack(B, 0.78, 0.79, -0.4, 1.0, 1.2);
  addBarrel(B, 0.3, 0.66, 1.62, 0.79, 0.42); addBarrel(B, 0.28, 0.62, 1.95, 0.79, -0.15);
  addBarrel(B, 0.3, 0.66, 2.45, 0.79, 0.38); addBarrel(B, 0.27, 0.6, 1.25, 0.79, -0.46);
  // ── 천막 지붕 (4기둥 + 처진 천) ──
  for (const px of [-0.78, 0.78]) for (const pz of [-0.66, 0.66]) B.add('wood', cylG(0.042, 0.05, 0.98, 6), { x: px, y: 0.79 + 0.49, z: pz });
  addRod(B, 'wood', -0.78, 1.77, 0.66, 0.78, 1.77, 0.66, 0.045); addRod(B, 'wood', -0.78, 1.77, -0.66, 0.78, 1.77, -0.66, 0.045);
  {
    const cg = new THREE.PlaneGeometry(1.7, 1.5, 8, 6);
    const cp = cg.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      const px = cp.getX(i), py = cp.getY(i);
      cp.setZ(i, -0.1 * (1 - Math.pow(px / 0.85, 2)) - 0.05 * (1 - Math.pow(py / 0.75, 2)) + Math.sin(px * 9) * 0.012);
    }
    cg.computeVertexNormals();
    cg.rotateX(-Math.PI / 2);
    B.add('cloth', cg, { x: 0, y: 1.82, z: 0 });
  }
  // ── 낮은 돛대 + 활대 + 걷어 올린 돛 ──
  const mx = 1.15;
  B.add('wood', cylG(0.065, 0.095, 2.55, 10), { x: mx, y: 0.79 + 1.275, z: 0 });
  addRod(B, 'wood', mx, 3.0, -1.68, mx, 2.95, 1.68, 0.078);
  addRod(B, 'cloth', mx, 2.78, -1.35, mx, 2.78, 1.35, 0.155, 10);
  for (const tz of [-1.05, -0.35, 0.35, 1.05]) B.add('rope', torusG(0.17, 0.03, TAU, 5, 12), { x: mx, y: 2.78, z: tz });
  // 사장(rigging): 앞뒤 스테이 + 양현 슈라우드
  addRod(B, 'rope', mx, 3.24, 0, 4.35, 1.72, 0, 0.03); addRod(B, 'rope', mx, 3.24, 0, -4.55, 2.55, 0, 0.03);
  for (const sgn of [1, -1]) {
    addRod(B, 'rope', mx, 3.1, 0, mx - 0.32, 0.96, sgn * 0.92, 0.026); addRod(B, 'rope', mx, 3.1, 0, mx + 0.32, 0.96, sgn * 0.92, 0.026);
    addRod(B, 'rope', mx, 2.5, 0, mx - 0.3, 0.96, sgn * 0.95, 0.026); addRod(B, 'rope', mx, 2.5, 0, mx + 0.3, 0.96, sgn * 0.95, 0.026);
  }
  // 선수 돌대(보우스프릿) + 걷은 작은 돛
  addRod(B, 'wood', 4.4, 1.48, 0, 5.35, 1.82, 0, 0.065);
  addRod(B, 'cloth', 4.85, 1.5, 0, 5.25, 1.64, 0, 0.1, 8);
  // 키 + 키 손잡이
  addBox(B, 'wood', 0.1, 0.98, 0.5, -L / 2 - 0.05, 0.12, 0);
  addRod(B, 'wood', -L / 2 + 0.05, 1.28, 0, -L / 2 + 0.75, 1.42, 0, 0.05);
  // 뱃머리 등불 · 밧줄 사리 · 철띠
  addRod(B, 'iron', 4.3, 1.7, 0.32, 4.3, 1.42, 0.32, 0.025); addLantern(B, 4.3, 1.06, 0.32, 1.15);
  for (const [r, y] of [[0.24, 0], [0.2, 0.08], [0.16, 0.16]]) addTorusFlat(B, 'rope', r, 0.048, 3.55, 1.36 + y, -0.28);
  for (const sgn of [1, -1]) for (const s of [0.28, 0.52, 0.76]) {
    const x = (s - 0.5) * L; addBox(B, 'iron', 0.16, 0.62, 0.06, x, P.topY(s) - 0.72, sgn * (P.halfBeam(s) * 0.995));
  }
  B.add('wood', cylG(0.07, 0.09, 0.62, 8), { x: 3.35, y: 0.79 + 0.31, z: 0.52 }); // 뱃머리 말뚝
  const group = B.finalize('Vessel:cargo-barge');
  return { group, P, anchors: { lantern: { x: 4.3, y: 1.25, z: 0.32 }, cabin: { x: 1.15, y: 2.8, z: 0 } } };
}

function buildCarrack(ctx) {
  const V = VESSELS['large-carrack'];
  const { length: L, beam, depth, sheer } = V;
  const P = makeHullProfile({ length: L, beam, depth, sheer, bowRise: 1.9, sternRise: 2.45, bowK: 0.34, sternK: 0.13, sectionPow: 1.65 });
  const B = createBatch(ctx.mats, 'Vessel:large-carrack');
  B.addRaw('woodDouble', buildHullGeometry(P, 32, 14));
  // 트랜섬
  const sb = P.bottomY(0), st = P.topY(0), sw = P.halfBeam(0);
  addBox(B, 'wood', 0.16, st - sb, sw * 1.86, -L / 2 + 0.08, sb, 0);
  // 현측 캡 레일
  for (const sgn of [1, -1]) {
    const pts = [];
    for (let i = 0; i <= 22; i++) { const s = i / 22; pts.push(new THREE.Vector3((s - 0.5) * L, P.topY(s) + 0.06, sgn * P.halfBeam(s))); }
    B.addRaw('wood', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 44, 0.17, 6, false));
  }
  // 선수 돌대(보우스프릿)
  addRod(B, 'wood', 10.2, 4.35, 0, 14.6, 6.15, 0, 0.16);
  addRod(B, 'wood', 10.0, 3.9, 0, 13.4, 5.5, 0, 0.085);
  addRod(B, 'cloth', 11.5, 4.95, 0, 13.1, 5.5, 0, 0.14, 8);
  // ── 갑판 3단: 주갑판 2.15 · 선미 성루 3.85 · 선수 성루 3.6 ──
  addBox(B, 'plank', 10.8, 0.14, 4.5, 0.25, 2.08, 0);
  addBox(B, 'plank', 5.2, 0.14, 4.3, -7.75, 3.78, 0);
  addBox(B, 'plank', 3.6, 0.14, 2.9, 7.55, 3.53, 0);
  // 성루 앞 격벽 + 계단
  addBox(B, 'plank', 0.16, 1.66, 4.3, -5.2, 2.2, 0);
  addBox(B, 'plank', 0.16, 1.4, 2.9, 5.72, 2.2, 0);
  for (let i = 0; i < 4; i++) {
    addBox(B, 'plank', 0.32, 0.1, 1.3, -5.62 + i * 0.3, 2.2 + i * 0.42, 0.5);
    addBox(B, 'plank', 0.3, 0.1, 1.1, 5.3 - i * 0.28, 2.2 + i * 0.36, -0.5);
  }
  // 난간: 주갑판 양현 · 선미 성루 · 선수 성루
  addBulwarkRail(B, P, { x0: -4.8, x1: 5.4, step: 1.05, h: 0.72, yOffset: -0.12, sideFrac: 0.9, r: 0.055 });
  for (const sgn of [1, -1]) {
    for (let i = 0; i <= 4; i++) { const x = -9.9 + i * 1.18; B.add('wood', cylG(0.055, 0.065, 0.74, 6), { x, y: 3.85 + 0.37, z: sgn * 2.05 }); }
    addRod(B, 'wood', -9.9, 4.57, sgn * 2.05, -5.0, 4.57, sgn * 2.05, 0.05);
    addRod(B, 'wood', -9.9, 4.57, sgn * 2.05, -10.1, 4.57, sgn * 0.9, 0.05);
  }
  addRod(B, 'wood', -10.1, 4.57, 0, -10.1, 4.57, 0, 0.05);
  addRod(B, 'wood', -10.1, 4.57, -1.6, -10.1, 4.57, 1.6, 0.05);
  for (const sgn of [1, -1]) {
    for (let i = 0; i <= 3; i++) { const x = 5.85 + i * 1.05; B.add('wood', cylG(0.05, 0.06, 0.66, 6), { x, y: 3.6 + 0.33, z: sgn * 1.3 }); }
    addRod(B, 'wood', 5.85, 4.26, sgn * 1.3, 9.0, 4.26, sgn * 1.05, 0.045);
  }
  // ── 선미 선실(캐빈) + 창 + 등불 ──
  addBox(B, 'plank', 2.7, 1.42, 3.5, -8.72, 3.85, 0);
  addBox(B, 'trim', 3.0, 0.14, 3.8, -8.72, 5.27, 0);
  for (const sgn of [1, -1]) for (const wx of [-9.5, -8.72, -7.95]) {
    addBox(B, 'glass', 0.46, 0.52, 0.07, wx, 4.42, sgn * 1.76);
    addBox(B, 'trim', 0.58, 0.09, 0.1, wx, 4.32, sgn * 1.78);
    addBox(B, 'trim', 0.58, 0.09, 0.1, wx, 4.95, sgn * 1.78);
  }
  addBox(B, 'dark', 0.09, 1.15, 0.72, -10.07, 3.9, 0);
  addBox(B, 'trim', 0.14, 0.14, 0.9, -10.07, 5.05, 0);
  for (const sgn of [1, -1]) for (const wx of [-9.2, -8.2]) {
    addBox(B, 'glass', 0.62, 0.56, 0.08, wx, 4.0, sgn * 2.55);
    addBox(B, 'trim', 0.76, 0.1, 0.12, wx, 3.9, sgn * 2.57);
  }
  // 선루 위 추가 난간 + 선미 등불 3기 + 황동 거치대
  for (const [lx, lz, ls] of [[-10.2, -1.35, 1.5], [-10.2, 0, 1.7], [-10.2, 1.35, 1.5]]) {
    addRod(B, 'gold', -9.9, 5.34, lz, -10.25, 5.75, lz, 0.05);
    addLantern(B, -10.28, 5.24, lz, ls);
  }
  // ── 돛대 3본: 전장(6.4) · 주장(0.8) · 후장(-4.4) ──
  const masts = [
    { x: 6.4, h: 11.45, base: 2.15, name: 'fore', yard: [[0.8, 3.6], [0.93, 2.5]], nest: 0.64 },
    { x: 0.8, h: 13.45, base: 2.15, name: 'main', yard: [[0.8, 4.25], [0.93, 2.95]], nest: 0.64 },
    { x: -4.4, h: 9.45, base: 2.15, name: 'mizzen', yard: [[0.8, 2.95], [0.93, 2.05]], nest: 0.62 }
  ];
  const tops = {};
  for (const m of masts) {
    const topY = m.base + m.h;
    tops[m.name] = topY;
    B.add('wood', cylG(0.13, 0.25, m.h, 10), { x: m.x, y: m.base + m.h / 2, z: 0 });
    // 까마귀 둥지 (전망대)
    const ny = m.base + m.h * m.nest;
    B.add('wood', cylG(0.82, 0.72, 0.14, 12), { x: m.x, y: ny, z: 0 });
    B.add('wood', cylG(0.84, 0.84, 0.44, 12, true), { x: m.x, y: ny + 0.29, z: 0 });
    B.add('trim', torusG(0.84, 0.06, TAU, 6, 16), { x: m.x, y: ny + 0.51, z: 0, rx: Math.PI / 2 });
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      B.add('wood', cylG(0.04, 0.04, 0.46, 5), { x: m.x + Math.cos(a) * 0.8, y: ny + 0.29, z: Math.sin(a) * 0.8 });
    }
    // 활대 2단 + 걷어 올린 돛 + 뱃대끈
    for (const [f, half] of m.yard) {
      const yy = m.base + m.h * f;
      addRod(B, 'wood', m.x, yy, -half, m.x, yy + 0.06, half, 0.1);
      addRod(B, 'cloth', m.x, yy - 0.2, -half * 0.86, m.x, yy - 0.2, half * 0.86, 0.19, 10);
      for (let k = 0; k < 5; k++) B.add('rope', torusG(0.205, 0.032, TAU, 5, 12), { x: m.x, y: yy - 0.2, z: -half * 0.7 + k * half * 0.35 });
      // 활대 고삐 줄
      addRod(B, 'rope', m.x - half * 0.75, yy, 0.0, m.x, yy + 0.5, 0, 0.02); addRod(B, 'rope', m.x + half * 0.75, yy, 0.0, m.x, yy + 0.5, 0, 0.02);
    }
    // 깃대 꼭대기 장식
    B.add('gold', sphereG(0.1, 8, 6), { x: m.x, y: topY + 0.08, z: 0 });
  }
  // 사장(rigging): 스테이 · 백스테이 · 슈라우드
  const T = tops;
  addRod(B, 'rope', 0.8, T.main, 0, 6.4, T.fore - 1.4, 0, 0.035);
  addRod(B, 'rope', 6.4, T.fore - 0.2, 0, 14.2, 6.08, 0, 0.035);
  addRod(B, 'rope', -4.4, T.mizzen, 0, 0.8, T.main - 1.6, 0, 0.035);
  addRod(B, 'rope', 0.8, T.main, 0, -10.0, 4.4, 0, 0.035);
  for (const sgn of [1, -1]) {
    addRod(B, 'rope', 0.8, T.main, 0, -10.2, 4.5, sgn * 1.9, 0.032);
    addRod(B, 'rope', 6.4, T.fore, 0, -5.0, 4.5, sgn * 2.0, 0.03);
  }
  for (const m of masts) {
    const s = clamp(m.x / L + 0.5, 0, 1);
    const gy = P.topY(s), gz = P.halfBeam(s) * 0.9;
    for (const sgn of [1, -1]) for (const off of [-0.55, 0, 0.55]) {
      addRod(B, 'rope', m.x, m.base + m.h * 0.66, 0, m.x + off, gy, sgn * gz, 0.028);
    }
  }
  // ── 현측 포문 7쌍 ──
  for (let i = 0; i < 7; i++) {
    const x = -4.2 + i * 1.4, s = clamp(x / L + 0.5, 0, 1), hb = P.halfBeam(s);
    for (const sgn of [1, -1]) {
      addBox(B, 'dark', 0.54, 0.5, 0.08, x, 1.35, sgn * (hb * 0.985));
      addBox(B, 'iron', 0.66, 0.1, 0.07, x, 1.9, sgn * (hb * 0.975));
      addBox(B, 'iron', 0.66, 0.1, 0.07, x, 1.3, sgn * (hb * 0.975));
    }
  }
  // ── 갑판 소품: 해치 · 갑판통 · 자루 · 케이프스턴 · 밧줄 · 사다리 ──
  addBox(B, 'wood', 2.6, 0.2, 2.1, 0.6, 2.22, 0); addBox(B, 'plank', 2.3, 0.06, 1.8, 0.6, 2.42, 0);
  for (const xo of [-0.9, 0, 0.9]) addBox(B, 'wood', 0.1, 0.05, 2.0, 0.6 + xo, 2.48, 0);
  B.add('wood', cylG(0.42, 0.5, 0.72, 12), { x: -2.7, y: 2.15 + 0.36, z: 0 });
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4; addRod(B, 'wood', -2.7 - Math.cos(a) * 1.0, 2.95, -Math.sin(a) * 1.0, -2.7 + Math.cos(a) * 1.0, 2.95, Math.sin(a) * 1.0, 0.05); }
  addBarrel(B, 0.34, 0.76, -3.9, 2.15, 1.4); addBarrel(B, 0.32, 0.72, -4.3, 2.15, 0.75); addBarrel(B, 0.34, 0.76, 3.3, 2.15, -1.5);
  addCrate(B, 0.8, 3.9, 2.15, 1.35); addCrate(B, 0.66, 3.4, 2.15, 1.65);
  for (const [r, y] of [[0.4, 0], [0.34, 0.09], [0.28, 0.18]]) addTorusFlat(B, 'rope', r, 0.06, -1.5, 2.16 + y, -1.3);
  for (const sgn of [1, -1]) {
    addRod(B, 'wood', -5.62, 2.3, sgn * 0.5, -4.35, 3.86, sgn * 0.5, 0.055);
    for (let k = 0; k < 4; k++) { const f = (k + 0.5) / 4; addRod(B, 'wood', -5.62 + f * 1.27, 2.3 + f * 1.56, sgn * 0.28, -5.62 + f * 1.27, 2.3 + f * 1.56, sgn * 0.72, 0.035); }
  }
  // ── 닻 (현측 선수) ──
  addRod(B, 'iron', 9.2, 2.85, 2.05, 9.2, 1.05, 2.05, 0.075);
  addRod(B, 'iron', 9.2, 2.75, 1.35, 9.2, 2.75, 2.75, 0.055);
  B.add('iron', torusG(0.56, 0.075, Math.PI, 8, 18), { x: 9.2, y: 1.1, z: 2.05, ry: Math.PI / 2, rz: Math.PI });
  B.add('iron', torusG(0.13, 0.04, TAU, 6, 12), { x: 9.2, y: 2.95, z: 2.05 });
  const group = B.finalize('Vessel:large-carrack');
  return { group, P, anchors: { lantern: { x: -10.28, y: 5.6, z: 0 }, cabin: { x: -8.7, y: 4.6, z: 0 }, stern: { x: -11, y: 3.0, z: 0 } } };
}

/** 선박 3종 팩토리 — 부력(피치·롤·보브) update 포함 */
export function createVessel(id, opts = {}) {
  if (!VESSELS[id]) throw new Error('unknown vessel: ' + id);
  const ownStyle = opts.materials ? null : createCanalStyle({ seed: (opts.seed ?? DEFAULT_SEED) >>> 0, textureSize: opts.textureSize });
  const mats = opts.materials || ownStyle.materials;
  const ctx = { seed: opts.seed ?? DEFAULT_SEED, mats };
  const meta = VESSELS[id];
  const built = id === 'canal-rowboat' ? buildRowboat(ctx) : id === 'cargo-barge' ? buildBarge(ctx) : buildCarrack(ctx);
  const group = built.group;
  group.name = 'Vessel:' + id;
  group.userData.vesselId = id;
  const V = CANAL_STANDARD.vessel;
  const phase = opts.phase ?? (id === 'canal-rowboat' ? 0.4 : id === 'cargo-barge' ? 1.9 : 3.1);
  const k = opts.buoyancyScale ?? (id === 'large-carrack' ? 0.55 : id === 'cargo-barge' ? 0.8 : 1.0);
  const st = { t: 0, x: 0, y: 0, z: 0, yaw: 0, roll: 0, pitch: 0, bob: 0 };
  const apis = {
    moduleId: MODULE_ID, version: MODULE_VERSION, id, meta, group, P: built.P, anchors: built.anchors, state: st,
    stylePack: ownStyle,
    setPose(x, y, z, yaw = 0) { st.x = x; st.y = y; st.z = z; st.yaw = yaw; return api; },
    update(dt = 0.016, t = null) {
      st.t = t == null ? st.t + clamp(dt, 0, 0.1) : t;
      const tt = st.t + phase;
      const roll = (Math.sin(tt * 0.95) * V.buoyancyRollAmp + Math.sin(tt * 1.9 + 1.3) * V.buoyancyRollAmp * 0.35) * k;
      const pitch = (Math.sin(tt * 1.25 + 0.7) * V.buoyancyPitchAmp + Math.sin(tt * 0.6) * V.buoyancyPitchAmp * 0.4) * k;
      const bob = Math.sin(tt * 1.55 + 0.4) * V.bobAmp * k;
      st.roll = roll; st.pitch = pitch; st.bob = bob;
      group.position.set(st.x, st.y + bob, st.z);
      group.rotation.order = 'YXZ';
      group.rotation.set(roll, st.yaw, pitch);
      return { roll, pitch, bob };
    },
    getStats() {
      return { id, label: meta.label, tris: group.userData.tris || 0, meshes: group.userData.meshes || 0, length: meta.length, beam: meta.beam, masts: meta.masts, oars: meta.oars, pose: { x: st.x, y: st.y, z: st.z, yaw: st.yaw, roll: st.roll, pitch: st.pitch, bob: st.bob } };
    },
    dispose() { group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); if (ownStyle) ownStyle.dispose(); }
  };
  const api = apis;
  return api;
}

/* ═════════════════════════════════════════════════════════════════════════════
   8. 운하 키트 빌더(createCanalKit) · 지형 높이 함수 · 표준 컴포지션(createCanalComposition)
   ═════════════════════════════════════════════════════════════════════════════ */
/** 모듈형 20m 그리드 운하 키트 빌더 — 개별 모듈 build(id) / 14종 나란히 buildAll() */
export function createCanalKit(opts = {}) {
  const seed = (opts.seed ?? DEFAULT_SEED) >>> 0;
  const ownStyle = opts.materials ? null : createCanalStyle({ seed, textureSize: opts.textureSize });
  const mats = opts.materials || ownStyle.materials;
  const ctx = { seed, mats };
  const metaById = Object.fromEntries(MODULE_CATALOG.map((m) => [m.id, m]));
  function build(id, o = {}) {
    const meta = metaById[id];
    if (!meta) throw new Error('unknown canal module: ' + id);
    const B = createBatch(mats, 'canal:' + id);
    let res = {};
    switch (id) {
      case 'canal-straight': buildCanalStraight(B, ctx, o); break;
      case 'canal-curve': buildCanalCurve(B, ctx, o); break;
      case 'canal-t-junction': buildCanalTJunction(B, ctx, o); break;
      case 'canal-embankment': buildCanalEmbankment(B, ctx, o); break;
      case 'lock-gate': res = buildLockGate(B, ctx, o); break;
      case 'bridge-arch-single': buildBridgeSingle(B, ctx, o); break;
      case 'bridge-arch-double': buildBridgeDouble(B, ctx, o); break;
      case 'mooring-quay': res = buildMooringQuay(B, ctx, o); break;
      case 'wooden-dock': res = buildWoodenDock(B, ctx, o); break;
      case 'stone-stair-landing': res = buildStoneStairLanding(B, ctx, o); break;
      case 'wooden-crane-dock': res = buildWoodenCraneDock(B, ctx, o); break;
      case 'lighthouse': res = buildLighthouse(B, ctx, o); break;
      case 'branch-straight': buildBranchStraight(B, ctx, o); break;
      case 'branch-bridge-wood': res = buildBranchBridgeWood(B, ctx, o); break;
      default: throw new Error('canal kit: unhandled module ' + id);
    }
    const group = B.finalize(meta.label);
    if (res.extras) for (const e of res.extras) group.add(e);
    group.userData.moduleId = MODULE_ID;
    group.userData.moduleKey = id;
    group.userData.index = meta.index;
    group.userData.label = meta.label;
    group.userData.stage = meta.stage;
    if (res.lock) { group.userData.lock = res.lock; group.userData.lockController = res.lock; }
    group.userData.anchors = res.anchors || {};
    return group;
  }
  /** 14종 진열 — 4열 × 4행 (20m 타일 간격 26m) */
  function buildAll(o = {}) {
    const wrap = new THREE.Group();
    wrap.name = 'CanalKitAll14';
    const cols = 4, sx = 28, sz = 28;
    MODULE_CATALOG.forEach((m, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const g = build(m.id, o);
      g.position.set((col - (cols - 1) / 2) * sx, 0, (row - 1.5) * sz);
      g.name = 'Tile' + String(i + 1).padStart(2, '0') + ':' + m.id;
      wrap.add(g);
    });
    return wrap;
  }
  return {
    moduleId: MODULE_ID, version: MODULE_VERSION, seed, materials: mats, ctx, stylePack: ownStyle,
    grid: CANAL_GRID, standard: CANAL_STANDARD, catalog: MODULE_CATALOG, metaById,
    build, buildAll,
    dispose() { if (ownStyle) ownStyle.dispose(); }
  };
}

/* ── 항구 · 지선 · 지형 높이 함수 ── */
const HARBOR = Object.freeze({ cx: 157, cz: -10, halfW: 39, halfD: 26, r: 12, floor: -2.4 });
const CANAL_X0 = -160, CANAL_X1 = 120;        // 메인 수로 리본 양끝 (타일 x -150..110)
const BRANCH_X = 30, BRANCH_ZEND = 70;        // 지선 중심 x · 바깥쪽 끝 (+Z · 마을 쪽)
const LOCK_X = 10;
export function harborSDF(x, z) {
  const dx = Math.abs(x - HARBOR.cx) - (HARBOR.halfW - HARBOR.r);
  const dz = Math.abs(z - HARBOR.cz) - (HARBOR.halfD - HARBOR.r);
  const ox = Math.max(dx, 0), oz = Math.max(dz, 0);
  return Math.hypot(ox, oz) + Math.min(Math.max(dx, dz), 0) - HARBOR.r;
}
/** 운하·지선·항구 지형 높이 (m) — 메인 수로 바닥 -2.9 · 지선 -2.9 · 항구 바닥 -2.4 · 둑 위 3.0 + 완만한 언덕 */
export function canalTerrainHeight(x, z) {
  const G = CANAL_GRID;
  const hs = harborSDF(x, z);
  const hills = (fbm2(x * 0.018 + 3.1, z * 0.022 + 7.7, 0x51a7, 3) - 0.52) * 4.4 + (fbm2(x * 0.06 + 1.1, z * 0.06 + 4.4, 0x61b, 2) - 0.5) * 1.2;
  const farCanal = smoothstep01((Math.abs(z) - (G.waterHalf + 2.0)) / 30);
  const farBranch = z > -8 ? smoothstep01((Math.abs(x - BRANCH_X) - (G.branchWaterHalf + 2.0)) / 20) : 1;
  const farHarbor = smoothstep01((hs - 4) / 22);
  const far = Math.min(farCanal, farBranch, farHarbor);
  const bank = G.quayY - 0.05 + hills * far * (0.3 + 0.7 * farHarbor);
  if (hs < 1.4) {
    const k = smoothstep01((hs + 0.4) / 1.8);
    return lerp(HARBOR.floor, bank, k);
  }
  if (x > CANAL_X0 - 2 && x < CANAL_X1 + 2 && Math.abs(z) < G.waterHalf + 2.2) {
    const k = smoothstep01((Math.abs(z) - G.waterHalf) / 2.2);
    return lerp(G.bedY - 0.3, bank, k);
  }
  if (Math.abs(x - BRANCH_X) < G.branchWaterHalf + 2.2 && z > -G.waterHalf - 2 && z < BRANCH_ZEND + 2) {
    const k = smoothstep01((Math.abs(x - BRANCH_X) - G.branchWaterHalf) / 2.2);
    return lerp(G.bedY - 0.3, bank, k);
  }
  return bank;
}
function makeGlowTexture(size = 64) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = ((x + 0.5) / size) * 2 - 1, dy = ((y + 0.5) / size) * 2 - 1;
    const rr = Math.hypot(dx, dy);
    const a = Math.max(0, 1 - rr), g = a * a * a;
    const i = (y * size + x) * 4;
    data[i] = 255; data[i + 1] = Math.round(206 + 34 * g); data[i + 2] = Math.round(128 + 70 * g); data[i + 3] = Math.round(g * 255);
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/** 상류(수문 위쪽) 수위 — 수문이 닫힐수록(lockT→0) 최대 0.42m 상승, 26m에 걸쳐 완만한 배수 곡선 */
export function canalWaterSurfaceAt(x, lockT) {
  const raised = CANAL_STANDARD.lock.upstreamRiseClosed * (1 - clamp(lockT, 0, 1));
  if (raised <= 1e-5 || x >= LOCK_X) return 0;
  return raised * smoothstep01((x - (LOCK_X - 26)) / 26);
}

/** 통과 폭/높이 · 교행 간격 계산 (기준선 수치 — QA 가 실제 지오메트리 레이캐스트 실측과 대조한다) */
export function canalPassageMetrics() {
  const G = CANAL_GRID, S = CANAL_STANDARD, P = S.passage;
  const rx = G.archRadius, cy = G.archSpring, ry = G.archRise - G.archSpring;
  const clearAt = (y) => 2 * rx * Math.sqrt(Math.max(0, 1 - Math.pow((y - cy) / ry, 2)));
  const bargeH = VESSELS['cargo-barge'].height, bargeB = VESSELS['cargo-barge'].beam;
  const rowH = VESSELS['canal-rowboat'].height;
  return {
    main: { waterWidth: G.waterWidth, waterHalf: G.waterHalf },
    branch: { waterWidth: G.branchWaterWidth, waterHalf: G.branchWaterHalf },
    bridge: { clearWidthWater: 2 * rx, clearHeight: G.archRise, clearWidthAtBargeHeight: clearAt(bargeH), bargeHeight: bargeH, clearWidthAtHull: clearAt(1.9) },
    lock: { clearWidth: 2 * S.lock.pierInner, clearHeight: S.lock.pierTopY, doorWidth: S.lock.doorWidth, leafCount: S.lock.leafCount, bargeHeight: bargeH },
    branchBridge: { clearWidthWater: G.branchWaterWidth, clearHeight: S.branchBridge.underClearance, rowboatHeight: rowH },
    passing: { laneZ: P.passingLaneZ, hullGap: 2 * P.passingLaneZ - bargeB, bankClearance: G.waterHalf - P.passingLaneZ - bargeB / 2, bargeBeam: bargeB }
  };
}

/** 마을 반목조 가옥 1채 — 석조 1층 + 반목조 2층 + 박공지붕 (절차 지오메트리, 타일 밖 지형에 배치) */
function buildTownHouse(ctx, o = {}) {
  const w = o.w ?? 7.2, d = o.d ?? 5.6, h1 = o.h1 ?? 2.4, h2 = o.h2 ?? 2.3, roofH = o.roofH ?? 2.6;
  const B = createBatch(ctx.mats, 'TownHouse');
  const rnd = (i) => { const s = Math.sin((o.seed ?? 1) * 12.9898 + i * 78.233) * 43758.5453; return s - Math.floor(s); };
  // 석조 1층
  addBox(B, 'stone', w, h1, d, 0, 0, 0);
  addBox(B, 'trim', w + 0.16, 0.18, d + 0.16, 0, h1 - 0.18, 0);
  // 반목조 2층 (살짝 내민)
  const w2 = w + 0.3, d2 = d + 0.3, y2 = h1;
  addBox(B, 'plaster', w2, h2, d2, 0, y2, 0);
  // 목재 골조 (모서리 기둥 + 가로 들보 + 사선 버팀대) — 앞뒤(z ±d2/2) · 옆(x ±w2/2)
  for (const sz of [1, -1]) for (const sx of [1, -1]) addBox(B, 'wood', 0.22, h2, 0.22, sx * (w2 / 2 - 0.05), y2, sz * (d2 / 2 - 0.05));
  for (const sz of [1, -1]) {
    addBox(B, 'wood', w2, 0.2, 0.14, 0, y2, sz * (d2 / 2 + 0.02));
    addBox(B, 'wood', w2, 0.2, 0.14, 0, y2 + h2 - 0.2, sz * (d2 / 2 + 0.02));
    addBox(B, 'wood', 0.18, h2, 0.14, 0, y2, sz * (d2 / 2 + 0.02));
    addBox(B, 'wood', 0.16, h2, 0.14, -w2 / 4, y2, sz * (d2 / 2 + 0.02));
    addBox(B, 'wood', 0.16, h2, 0.14, w2 / 4, y2, sz * (d2 / 2 + 0.02));
  }
  for (const sx of [1, -1]) {
    addBox(B, 'wood', 0.14, 0.2, d2, sx * (w2 / 2 + 0.02), y2, 0);
    addBox(B, 'wood', 0.14, 0.2, d2, sx * (w2 / 2 + 0.02), y2 + h2 - 0.2, 0);
    addBeam(B, 'wood', sx * (w2 / 2 + 0.03), y2 + 0.25, -d2 / 4, sx * (w2 / 2 + 0.03), y2 + h2 - 0.3, d2 / 4, 0.16, 0.12);
  }
  // 박공(삼각) 벽 — Shape 삼각형 extrude, z 방향 두께 w2 + 지붕 2면
  const tri = new THREE.Shape();
  tri.moveTo(-d2 / 2, 0); tri.lineTo(d2 / 2, 0); tri.lineTo(0, roofH); tri.closePath();
  const gable = new THREE.ExtrudeGeometry(tri, { depth: w2 - 0.02, bevelEnabled: false });
  gable.rotateY(Math.PI / 2); gable.translate(-(w2 - 0.02) / 2, y2 + h2, 0);
  B.addRaw('plaster', gable);
  const slope = Math.atan2(roofH, d2 / 2), rl = Math.hypot(roofH, d2 / 2) + 0.5;
  for (const sz of [1, -1]) {
    addBox(B, 'roof', w2 + 0.9, 0.22, rl, 0, y2 + h2 + roofH / 2 - 0.11, sz * (d2 / 4 + 0.06), { rx: sz * slope });
  }
  addBox(B, 'roof', w2 + 1.0, 0.2, 0.3, 0, y2 + h2 + roofH - 0.1, 0);
  // 굴뚝
  const cx = (rnd(1) - 0.5) * w * 0.5, cz = (rnd(2) - 0.5) * d * 0.4;
  addBox(B, 'stone', 0.7, roofH + 1.0, 0.7, cx, y2 + h2 + 0.3, cz);
  addBox(B, 'trim', 0.86, 0.16, 0.86, cx, y2 + h2 + roofH + 1.25, cz);
  // 창문·문 (앞면 z = +d/2 · 1층 석조 / 2층 반목조)
  const doorX = (rnd(3) - 0.5) * (w - 2.4);
  addBox(B, 'wood', 1.0, 1.7, 0.16, doorX, 0, d / 2 + 0.02);
  addBox(B, 'trim', 1.26, 0.16, 0.22, doorX, 1.7, d / 2 + 0.03);
  for (const wx of [-w / 3, w / 3]) {
    addBox(B, 'dark', 0.82, 0.82, 0.1, wx, 1.0, d / 2 + 0.02);
    addBox(B, 'glass', 0.62, 0.62, 0.08, wx, 1.1, d / 2 + 0.05);
    addBox(B, 'wood', 0.96, 0.1, 0.16, wx, 1.86, d / 2 + 0.04);
  }
  for (const wx of [-w2 / 3.2, 0, w2 / 3.2]) {
    addBox(B, 'dark', 0.72, 0.72, 0.1, wx, y2 + 0.75, d2 / 2 + 0.04);
    addBox(B, 'glass', 0.54, 0.54, 0.08, wx, y2 + 0.84, d2 / 2 + 0.07);
  }
  // 뒤쪽 창 2 · 옆면 창 2
  for (const wx of [-w / 3.5, w / 3.5]) {
    addBox(B, 'dark', 0.78, 0.78, 0.1, wx, 1.05, -d / 2 - 0.02);
    addBox(B, 'dark', 0.68, 0.68, 0.1, wx, y2 + 0.78, -d2 / 2 - 0.04);
  }
  for (const sx of [1, -1]) for (const wz of [-d / 5, d / 5]) addBox(B, 'dark', 0.1, 0.8, 0.72, sx * (w / 2 + 0.02), 1.05, wz);
  const group = B.finalize('TownHouse');
  group.userData.tw = w2 + 0.9; group.userData.td = d2 + 1.6;
  return group;
}

/** 운하 표준 컴포지션 v2 — 지선 합류 · 메인 14m 수로 · 바지선 2척 교행 · 가동식 수문 · 아치교 · 외해 항구(캐랙 정박) + 강변 조경·마을 */
export function createCanalComposition(opts = {}) {
  const seed = (opts.seed ?? DEFAULT_SEED) >>> 0;
  const style = createCanalStyle({ seed, textureSize: opts.textureSize });
  const mats = style.materials;
  const kit = createCanalKit({ seed, materials: mats });
  const root = new THREE.Group();
  root.name = 'CanalKitCompositionV2';
  const V = CANAL_STANDARD.vessel;
  const LANE_Z = CANAL_STANDARD.passage.passingLaneZ;   // 2.5 — 바지선 교행 차로 반간격
  const state = { time: 0, lockT: 1, lockTarget: 1, bargeAX: -25.0, bargeBX: -17.2, rowboatZ: 28.0 };

  /* ── ① 지형 (620 × 360 m — 외곽 완만한 구릉까지) ── */
  const TW = 620, TD = 360, TX = 20, TZ = -2;
  const tgeo = new THREE.PlaneGeometry(TW, TD, 130, 76);
  tgeo.rotateX(-Math.PI / 2);
  const tp = tgeo.attributes.position;
  const tcol = new Float32Array(tp.count * 3);
  const cGrassA = [0.24, 0.35, 0.15], cGrassB = [0.38, 0.47, 0.21], cDry = [0.55, 0.49, 0.28];
  const cDirt = [0.47, 0.37, 0.25], cMud = [0.30, 0.27, 0.20], cSand = [0.42, 0.37, 0.28], cBed = [0.20, 0.24, 0.22];
  const sRGB = (a) => { const c = new THREE.Color(); c.setRGB(a[0], a[1], a[2], THREE.SRGBColorSpace); return c; };
  const COL = { grassA: sRGB(cGrassA), grassB: sRGB(cGrassB), dry: sRGB(cDry), dirt: sRGB(cDirt), mud: sRGB(cMud), sand: sRGB(cSand), bed: sRGB(cBed), rock: sRGB([0.47, 0.46, 0.40]) };
  const _c = new THREE.Color();
  for (let i = 0; i < tp.count; i++) {
    const lx = tp.getX(i), lz = tp.getZ(i);
    const x = lx + TX, z = lz + TZ;
    const h = canalTerrainHeight(x, z);
    tp.setY(i, h);
    const hs = harborSDF(x, z);
    const n1 = fbm2(x * 0.09 + 1.7, z * 0.09 + 5.9, 0x71, 3), n2 = fbm2(x * 0.36 + 7.3, z * 0.36 + 2.2, 0x83, 2);
    _c.copy(COL.grassA).lerp(COL.grassB, n1).lerp(COL.dry, Math.max(0, n2 - 0.55) * 1.1);
    const nearCanal = (x > CANAL_X0 && x < CANAL_X1) ? Math.abs(z) : 99;
    const nearBranch = (Math.abs(x - BRANCH_X) < 9 && z < 9 && z > BRANCH_ZEND) ? Math.abs(x - BRANCH_X) : 99;
    const near = Math.min(nearCanal, nearBranch);
    if (near < 12) _c.lerp(COL.dirt, (1 - smoothstep01((near - 6.5) / 5.5)) * 0.7);
    if (hs < 6.5) _c.lerp(COL.sand, (1 - smoothstep01((hs - 1.0) / 5)) * 0.6);
    if (h < 0.25) _c.lerp(COL.mud, smoothstep01((0.25 - h) / 1.2) * 0.85);
    if (h < -0.9) _c.lerp(COL.bed, smoothstep01((-0.9 - h) / 0.8));
    const hx = canalTerrainHeight(x + 1.8, z) - canalTerrainHeight(x - 1.8, z), hz = canalTerrainHeight(x, z + 1.8) - canalTerrainHeight(x, z - 1.8);
    const slope = Math.hypot(hx, hz) / 3.6;
    if (slope > 0.16) _c.lerp(COL.rock, Math.min(1, (slope - 0.16) * 2.0) * 0.65);
    _c.multiplyScalar(0.86 + 0.26 * n2);
    tcol[i * 3] = _c.r; tcol[i * 3 + 1] = _c.g; tcol[i * 3 + 2] = _c.b;
  }
  tgeo.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
  tgeo.computeVertexNormals(); tgeo.computeBoundingSphere();
  const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  terrainMat.name = 'canal_terrain';
  const terrain = new THREE.Mesh(tgeo, terrainMat);
  terrain.position.set(TX, 0, TZ); terrain.receiveShadow = true; terrain.name = 'CanalTerrain';
  root.add(terrain);

  /* ── ② 운하 타일 배치 (정적 병합) ── */
  const tilePlan = [
    ['canal-embankment', -150, 0, 0],
    ['canal-embankment', -130, 0, 0],
    ['canal-straight', -110, 0, 0],
    ['canal-straight', -90, 0, 0],
    ['canal-straight', -70, 0, 0],
    ['canal-straight', -50, 0, 0],
    ['canal-straight', -30, 0, 0],
    ['bridge-arch-single', -10, 0, 0],
    ['canal-t-junction', 30, 0, 0],            // 지선이 +Z(마을 쪽 · 카메라 기준 오른쪽)로 갈라짐
    ['mooring-quay', 50, 0, 0],
    ['wooden-crane-dock', 70, 0, 0],
    ['stone-stair-landing', 90, 0, Math.PI],
    ['wooden-dock', 110, 0, Math.PI],
    ['branch-straight', 30, 20, 0],
    ['branch-bridge-wood', 30, 40, 0],
    ['branch-straight', 30, 60, 0],
    ['wooden-crane-dock', 148, 9, 0],          // 항구 북쪽 부두 크레인 (부두면 z=16)
    ['lighthouse', 172, 16, Math.PI / 2]       // 항구 동쪽 끝 등대
  ];
  const canalBatch = createBatch(mats, 'CanalTiles');
  for (const [id, x, z, ry] of tilePlan) {
    const g = kit.build(id, { water: false });
    placeGroupIntoBatch(canalBatch, g, x, 0, z, ry);
    g.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  }
  // 고정 타일 앵커 (등불·크레인 등) — world 좌표
  const rot2 = (lx, lz, x0, z0, ry) => [x0 + lx * Math.cos(ry) + lz * Math.sin(ry), z0 - lx * Math.sin(ry) + lz * Math.cos(ry)];
  const craneHookLocal = [0.5, CANAL_GRID.quayY + 0.78, 5.4];
  const craneWorld = rot2(craneHookLocal[0], craneHookLocal[2], 70, 0, 0);
  const harborCraneWorld = rot2(craneHookLocal[0], craneHookLocal[2], 148, 9, 0);
  const lhLampLocal = [0.0, CANAL_GRID.quayY + 7.99 + 0.33 + 0.82, 10.2];
  const lhLampW = rot2(lhLampLocal[0], lhLampLocal[2], 172, 16, Math.PI / 2);
  // 선착장 등불 (타일 x=110, ry=π: 로컬 (-2.92, ·, 9.2) → world (110 + 2.92, ·, -9.2))
  const dockLampW = rot2(-2.92, 9.2, 110, 0, Math.PI);
  const tilesGroup = canalBatch.finalize('CanalTiles');
  root.add(tilesGroup);

  /* ── ③ 가동식 수문 (동적) ── */
  const lockGroup = kit.build('lock-gate', { water: false, initialT: 1 });
  lockGroup.position.set(LOCK_X, 0, 0);
  root.add(lockGroup);
  const lock = lockGroup.userData.lock;

  /* ── ④ 물 — 상류(수위 변동) · 하류 · 지선 · 항구 (흐름 셰이더) ── */
  const waterMatCanal = createCanalWaterMaterial({ flow: CANAL_STANDARD.water.flowSpeed, scale: 0.85, foam: 0.2, glint: 0.7, color: 0x3b6470, roughness: 0.24 });
  const waterMatHarbor = createCanalWaterMaterial({ flow: CANAL_STANDARD.water.harborFlowSpeed, scale: 0.85, foam: 0.05, glint: 0.18, color: 0x3a6272, opacity: 0.9, roughness: 0.22 });
  function ribbonGeometry(x0, x1, halfW, segs) {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const x = x0 + (i / segs) * (x1 - x0);
      pos.push(x, 0, -halfW, x, 0, halfW); uv.push(0, x * 0.3, 1, x * 0.3);
      if (i < segs) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  const WATER_HALF = CANAL_GRID.waterHalf;   // 7.0
  const upGeo = ribbonGeometry(CANAL_X0, LOCK_X, WATER_HALF, 64);
  const upWater = new THREE.Mesh(upGeo, waterMatCanal);
  upWater.name = 'WaterUpstream'; upWater.renderOrder = 2; upWater.receiveShadow = false;
  root.add(upWater);
  const downGeo = ribbonGeometry(LOCK_X, CANAL_X1 + 2, WATER_HALF, 40);
  downGeo.translate(0, 0.012, 0);
  const downWater = new THREE.Mesh(downGeo, waterMatCanal);
  downWater.name = 'WaterDownstream'; downWater.renderOrder = 2; downWater.receiveShadow = false;
  root.add(downWater);
  const harborGeo = new THREE.PlaneGeometry(80, 56, 1, 1); harborGeo.rotateX(-Math.PI / 2);
  const harborWater = new THREE.Mesh(harborGeo, waterMatHarbor);
  harborWater.position.set(HARBOR.cx, 0.012, HARBOR.cz); harborWater.name = 'WaterHarbor'; harborWater.renderOrder = 2; harborWater.receiveShadow = false;
  root.add(harborWater);
  const branchGeo = new THREE.PlaneGeometry(CANAL_GRID.branchWaterWidth + 0.08, 66, 1, 1); branchGeo.rotateX(-Math.PI / 2);
  branchGeo.translate(0, 0.012, 0);
  const branchWater = new THREE.Mesh(branchGeo, waterMatCanal);
  branchWater.position.set(BRANCH_X, 0, 39); branchWater.name = 'WaterBranch'; branchWater.renderOrder = 2; branchWater.receiveShadow = false;
  root.add(branchWater);
  function updateUpstreamWater(lockT) {
    const p = upGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      p.setY(i, 0.012 + canalWaterSurfaceAt(x, lockT));
    }
    p.needsUpdate = true;
    upGeo.computeVertexNormals();
  }

  /* ── ⑤ 강변 조경 — PR #798 nature_darkengine.js 연동 ── */
  const library = createTreeLibrary({ seed });
  const rockPool = createFracturedRockPool({ count: 24, seed: (seed ^ 0x0c0c) >>> 0 });
  // 물가 버드나무 직접 식재 좌표 — 메인 양둑 바깥(±11.4~11.8) · 지선 둑 · 항구 남서
  const willowSpots = [
    [-118, 11.6], [-76, -11.8], [-56, -11.8], [-34, 11.6], [-14, -11.8], [10, -11.9],
    [48, -11.9], [70, -11.9], [92, -11.9], [112, -11.9], [126, 11.6], [130, -11.6],
    [40.5, 17.5], [19.0, 22.5], [41.0, 47.0], [19.5, 52.0]
  ];
  const townSpots = [
    [15.5, 20], [15.0, 32], [16.5, 44], [14.8, 56],
    [44.0, 17], [45.5, 29], [43.5, 41], [46.0, 53],
    [58, 21], [70, 21], [84, 21], [98, 21],
    [26.5, 66], [34.5, 66],
    [-34, -17], [-52, -17], [-72, -17], [-92, -17],
    [134, 30], [156, 30], [176, 30], [126, 22]
  ];
  const scatter = scatterLandscape({
    library, rockPool, seed,
    bounds: { minX: -168, maxX: 210, minZ: -72, maxZ: 68 },
    heightAt: (x, z) => canalTerrainHeight(x, z),
    stream: { pts: [[CANAL_X0, 0], [CANAL_X1, 0]], width: CANAL_GRID.waterWidth, clear: 4.0 },
    exclusions: [
      (x, z) => harborSDF(x, z) < 2.6,
      (x, z) => Math.abs(x - BRANCH_X) < CANAL_GRID.branchWaterHalf + 2.4 && z > -10 && z < BRANCH_ZEND + 3,
      (x, z) => x > 10 && x < 104 && z > 8 && z < 68,
      (x, z) => x > 126 && x < 200 && z > 3 && z < 36,
      (x, z) => x > -102 && x < 16 && z < -8 && z > -24,
      (x, z) => x > -36 && x < 16 && Math.abs(z) < 15
    ],
    clearings: [
      ...willowSpots.map(([x, z]) => ({ x, z, r: 2.2 })),
      ...townSpots.map(([x, z]) => ({ x, z, r: 5.2 })),
      { x: 50, z: 11, r: 3.5 }, { x: 70, z: 11, r: 3.5 }, { x: 90, z: -11, r: 3.5 }, { x: 110, z: -11, r: 3.5 },
      { x: 30, z: 0, r: 4.0 }
    ],
    treeCount: opts.treeCount ?? 96, rockCount: opts.rockCount ?? 24,
    shadowCenter: [20, -2], shadowDistance: 70, understory: opts.understory !== false, windTime: 0
  });
  scatter.group.name = 'CanalBankNature';
  root.add(scatter.group);
  const bankWillows = new THREE.Group(); bankWillows.name = 'BankWillows';
  const willowBase = library.species.willow;
  willowSpots.forEach(([x, z], i) => {
    const scale = 0.85 + ((i * 7) % 10) / 10 * 0.28;
    const wy = canalTerrainHeight(x, z) - 0.05;
    const lean = 0.1 + ((i * 3) % 5) / 5 * 0.06;
    const tree = library.build('willow', {
      position: [x, wy, z], height: willowBase.height * scale, yaw: i * 1.37,
      tiltX: -Math.sign(z) * lean, tiltZ: 0.02 * ((i % 3) - 1)
    });
    tree.name = 'BankWillow' + String(i + 1).padStart(2, '0');
    bankWillows.add(tree);
  });
  root.add(bankWillows);
  const bankWillowCount = willowSpots.length;

  /* ── ⑤b 마을 반목조 가옥 (지선 둑 · 메인 남둑 · 항구 창고) ── */
  const town = new THREE.Group(); town.name = 'CanalTown';
  const houseDefs = [
    // [x, z, ry, w, d, h2, roofH]
    [15.2, 20, Math.PI / 2, 7.4, 5.6, 2.3, 2.6], [15.0, 32, Math.PI / 2, 6.6, 5.2, 2.2, 2.4], [16.2, 44, Math.PI / 2, 7.8, 5.8, 2.4, 2.7], [14.9, 56, Math.PI / 2, 6.8, 5.4, 2.2, 2.5],
    [44.2, 17, -Math.PI / 2, 7.2, 5.6, 2.3, 2.6], [45.4, 29, -Math.PI / 2, 8.0, 5.8, 2.4, 2.8], [43.6, 41, -Math.PI / 2, 6.8, 5.2, 2.2, 2.4], [45.8, 53, -Math.PI / 2, 7.4, 5.6, 2.3, 2.6],
    [58, 21, Math.PI, 7.6, 5.6, 2.3, 2.6], [70, 21, Math.PI, 8.2, 6.0, 2.4, 2.8], [84, 21, Math.PI, 7.0, 5.4, 2.2, 2.5], [98, 21, Math.PI, 7.8, 5.8, 2.4, 2.7],
    [26, 68, 0, 7.4, 5.6, 2.3, 2.6], [34, 68, 0, 7.0, 5.4, 2.2, 2.5],
    [-34, -17, 0, 7.6, 5.6, 2.3, 2.6], [-52, -17, 0, 8.2, 6.0, 2.4, 2.8], [-72, -17, 0, 7.0, 5.4, 2.2, 2.5], [-92, -17, 0, 7.4, 5.6, 2.3, 2.6],
    [134, 30, 0, 12.0, 7.5, 2.6, 3.2], [156, 31.5, 0, 12.5, 7.5, 2.6, 3.2], [176, 30, 0, 10.0, 7.0, 2.5, 3.0], [126, 22, Math.PI, 8.0, 6.0, 2.4, 2.8]
  ];
  houseDefs.forEach(([x, z, ry, w, d, h2, roofH], i) => {
    const h = buildTownHouse({ mats }, { w, d, h1: 2.4, h2, roofH, seed: seed + i * 7 });
    h.position.set(x, canalTerrainHeight(x, z) - 0.15, z); h.rotation.y = ry;
    h.name = 'TownHouse' + String(i + 1).padStart(2, '0');
    town.add(h);
  });
  root.add(town);

  /* ── ⑤c 항구 석조 부두 (북쪽 부두면 z=16 · 크레인 타일 앞) ── */
  {
    const HB = createBatch(mats, 'HarborQuay');
    addBox(HB, 'stone', 54, CANAL_GRID.quayY - (HARBOR.floor - 0.6), 1.6, 158, HARBOR.floor - 0.6, 15.2);
    addBox(HB, 'base', 54.4, 0.6, 1.9, 158, HARBOR.floor - 0.6, 15.15);
    addBox(HB, 'trim', 54.2, 0.22, 1.9, 158, CANAL_GRID.quayY, 15.15);
    addBox(HB, 'paving', 54, 0.08, 7.0, 158, CANAL_GRID.quayY - 0.08 + 0.08, 19.4);
    for (let i = 0; i < 7; i++) { // 계류 말뚝 7기
      HB.add('wood', cylG(0.24, 0.3, 2.0, 10), { x: 133 + i * 8.4, y: CANAL_GRID.quayY + 1.0, z: 14.55 });
      addTorusFlat(HB, 'rope', 0.31, 0.065, 133 + i * 8.4, CANAL_GRID.quayY + 1.4, 14.55);
    }
    for (let i = 0; i < 6; i++) addCatenary(HB, 'rope', 133 + i * 8.4, CANAL_GRID.quayY + 1.5, 14.55, 133 + (i + 1) * 8.4, CANAL_GRID.quayY + 1.5, 14.55, 0.55, 0.06);
    for (const x of [140, 150, 160, 170]) { HB.add('iron', torusG(0.42, 0.085, TAU, 8, 18), { x, y: 1.2, z: 14.36 }); addBox(HB, 'iron', 0.26, 0.26, 0.1, x, 1.55, 14.42); }
    for (let i = 0; i < 9; i++) addBox(HB, 'trim', 1.1, 0.4, 0.16, 133.5 + i * 6.1, 0.3 + (i % 2) * 0.6, 14.36);
    addCrate(HB, 1.3, 150, CANAL_GRID.quayY, 15.5 + 0.6); addCrate(HB, 1.0, 151.6, CANAL_GRID.quayY, 15.5 + 0.4);
    addBarrel(HB, 0.5, 1.2, 146, CANAL_GRID.quayY, 16.0); addBarrel(HB, 0.46, 1.1, 145, CANAL_GRID.quayY, 15.4);
    const hq = HB.finalize('HarborQuay');
    root.add(hq);
  }

  /* ── ⑥ 선박 3종 — 바지선 2척 메인 수로 좌우 교행 · 나룻배 지선 항해 · 캐랙 항구 정박 ── */
  const rowboat = createVessel('canal-rowboat', { materials: mats });
  const bargeA = createVessel('cargo-barge', { materials: mats, phase: 1.9 });   // +X 방향 (z=+2.5)
  const bargeB = createVessel('cargo-barge', { materials: mats, phase: 2.7 });   // −X 방향 (z=−2.5)
  const carrack = createVessel('large-carrack', { materials: mats });
  root.add(rowboat.group, bargeA.group, bargeB.group, carrack.group);
  state.bargeAX = opts.bargeAX ?? -25.0;
  state.bargeBX = opts.bargeBX ?? -17.2;
  state.rowboatZ = opts.rowboatZ ?? 28.0;
  const CARRACK_POSE = { x: 156, y: 0, z: 9.8, yaw: 0.03 };
  carrack.setPose(CARRACK_POSE.x, CARRACK_POSE.y, CARRACK_POSE.z, CARRACK_POSE.yaw);
  function placeBarges() {
    bargeA.setPose(state.bargeAX, 0, LANE_Z, 0);
    bargeB.setPose(state.bargeBX, 0, -LANE_Z, Math.PI);
  }
  placeBarges();
  function placeRowboat() {
    rowboat.setPose(BRANCH_X, 0, state.rowboatZ, Math.PI / 2);   // 뱃머리 −Z (지선 바깥 → 합류부)
  }
  placeRowboat();

  /* ── ⑦ 등불 빛 — 등대 · 선착장 등불 · 캐랙 선미 등불 (Sprite 글로우 + PointLight) ── */
  const glowTex = makeGlowTexture(64);
  const lights = new THREE.Group(); lights.name = 'CanalLights';
  function addGlow(worldPos, size, color) {
    const m = new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.85 });
    const s = new THREE.Sprite(m); s.position.set(worldPos.x, worldPos.y, worldPos.z); s.scale.set(size, size, 1); s.name = 'Glow';
    lights.add(s); return s;
  }
  const lhLampWorld = new THREE.Vector3(lhLampW[0], lhLampLocal[1], lhLampW[1]);
  const lhGlow = addGlow(lhLampWorld, 11, 0xffd28a);
  const beacon = new THREE.PointLight(0xffc878, 120, 110, 1.6); beacon.position.copy(lhLampWorld); beacon.name = 'LighthouseBeacon';
  lights.add(beacon);
  const dockLampWorld = new THREE.Vector3(dockLampW[0], CANAL_GRID.quayY + 0.07 + 2.8, dockLampW[1]);
  const dockGlow = addGlow(dockLampWorld, 3.4, 0xffb866);
  const dockLight = new THREE.PointLight(0xffb066, 18, 20, 2); dockLight.position.copy(dockLampWorld); dockLight.name = 'DockLantern';
  lights.add(dockLight);
  const sternWorld = new THREE.Vector3(-10.28, 5.7, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), CARRACK_POSE.yaw).add(new THREE.Vector3(CARRACK_POSE.x, 0, CARRACK_POSE.z));
  const sternGlow = addGlow(sternWorld, 4.6, 0xffc27a);
  const sternLight = new THREE.PointLight(0xffb066, 22, 28, 2); sternLight.position.copy(sternWorld); sternLight.name = 'CarrackSternLantern';
  lights.add(sternLight);
  root.add(lights);

  /* ── 상태 API ── */
  function setLock(level, o = {}) {
    state.lockTarget = clamp(level, 0, 1);
    lock.setTarget(state.lockTarget, o);
    state.lockT = lock.t;
    if (o.immediate) updateUpstreamWater(state.lockT);
    return getLockState();
  }
  function getLockState() {
    const s = lock.getState();
    const upstreamRise = CANAL_STANDARD.lock.upstreamRiseClosed * (1 - s.t);
    return { ...s, target: state.lockTarget, upstreamRise, upstreamLevel: upstreamRise, waterFall: 1 - s.t, gateX: LOCK_X, gateCollider: { x: LOCK_X, halfW: 0.4, halfD: CANAL_GRID.waterHalf, blocking: s.colliderBlocking, passable: s.passable } };
  }
  function setBarges(aX, bX) {
    state.bargeAX = aX; state.bargeBX = bX;
    placeBarges();
    return { a: state.bargeAX, b: state.bargeBX };
  }
  function update(dt = 0.016) {
    const d = clamp(dt, 0, 0.1);
    state.time += d;
    waterMatCanal.userData.waterUniforms.uTime.value = state.time;
    waterMatHarbor.userData.waterUniforms.uTime.value = state.time;
    // 수문
    lock.update(d);
    state.lockT = lock.t;
    updateUpstreamWater(state.lockT);
    // 바람
    scatter.setWindTime(state.time);
    // 바지선 2척 — 메인 수로 좌우 교행 (서로 반대 방향 · z = ±2.5 고정 차로)
    state.bargeAX += 1.05 * d;
    if (state.bargeAX > 4) state.bargeAX = -78;
    state.bargeBX -= 1.05 * d;
    if (state.bargeBX < -78) state.bargeBX = 4;
    placeBarges(); bargeA.update(d, state.time); bargeB.update(d, state.time);
    // 나룻배 — 지선 수로 항해 (+Z 끝 → 합류부 방향 −Z)
    state.rowboatZ -= 0.9 * d;
    if (state.rowboatZ < 12.5) state.rowboatZ = 66;
    placeRowboat(); rowboat.update(d, state.time);
    // 캐랙 — 항구 정박 부력
    carrack.update(d, state.time);
    // 등불 일렁임
    const fl = 0.86 + 0.14 * Math.sin(state.time * 7.3) * Math.sin(state.time * 2.9 + 1.1);
    beacon.intensity = 120 * fl; dockLight.intensity = 18 * (0.9 + 0.1 * Math.sin(state.time * 9.1));
    sternLight.intensity = 22 * (0.9 + 0.1 * Math.sin(state.time * 8.3 + 0.7));
    lhGlow.scale.setScalar(11 * (0.92 + 0.08 * fl));
    return state;
  }
  function countTris() { let t = 0; root.traverse((o) => { if (o.isMesh && o.geometry) { const g = o.geometry; t += (g.index ? g.index.count : g.attributes.position.count) / 3; } }); return Math.round(t); }
  function getStats() {
    const vessels = [rowboat, bargeA, bargeB, carrack].map((v) => v.getStats());
    return {
      moduleId: MODULE_ID, version: MODULE_VERSION, seed,
      catalogCount: MODULE_CATALOG.length, tileCount: tilePlan.length, tiles: tilePlan.map((t) => t[0]),
      tris: countTris(), vessels, houses: town.children.length,
      lock: getLockState(),
      water: { materials: 2, flowSpeed: CANAL_STANDARD.water.flowSpeed, harborFlowSpeed: CANAL_STANDARD.water.harborFlowSpeed, upstreamSegs: 64, width: WATER_HALF * 2, branchWidth: CANAL_GRID.branchWaterWidth, meshes: ['upstream', 'downstream', 'harbor', 'branch'] },
      terrain: { width: TW, depth: TD, tris: tgeo.index.count / 3 },
      nature: { ...scatter.stats, bankWillows: bankWillowCount, totalWillows: bankWillowCount + scatter.stats.trees.bySpecies.willow },
      bankWillowCount,
      lights: { count: lights.children.length, beacon: beacon.intensity > 0 },
      state: { ...state },
      styleStats: style.stats
    };
  }
  function getAnchors() {
    return {
      lock: { x: LOCK_X, y: 0.2, z: 0 },
      lighthouse: { x: lhLampWorld.x, y: lhLampWorld.y, z: lhLampWorld.z },
      dockLantern: { x: dockLampWorld.x, y: dockLampWorld.y, z: dockLampWorld.z },
      mooring: { x: 50, y: CANAL_GRID.quayY, z: 7.4 },
      craneHook: { x: craneWorld[0], y: CANAL_GRID.quayY + 0.78, z: craneWorld[1] },
      harborCraneHook: { x: harborCraneWorld[0], y: CANAL_GRID.quayY + 0.78, z: harborCraneWorld[1] },
      carrack: { ...CARRACK_POSE },
      harbor: { ...HARBOR }
    };
  }
  function dispose() {
    terrain.geometry.dispose(); terrainMat.dispose();
    upWater.geometry.dispose(); downWater.geometry.dispose(); harborWater.geometry.dispose(); branchWater.geometry.dispose();
    waterMatCanal.dispose(); waterMatHarbor.dispose();
    tilesGroup.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    lockGroup.traverse((o) => {
      if (o.isMesh) { o.geometry.dispose(); if (o.material && o.material.name === 'canal_foam_lock') o.material.dispose(); }
    });
    bankWillows.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    town.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    scatter.dispose(); library.dispose(); rockPool.dispose();
    for (const v of [rowboat, bargeA, bargeB, carrack]) v.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    lights.traverse((o) => { if (o.isSprite) o.material.dispose(); if (o.isLight) o.dispose(); });
    glowTex.dispose();
    style.dispose();
  }

  // 초기 상태
  updateUpstreamWater(state.lockT);
  bargeA.setPose(state.bargeAX, 0, LANE_Z, 0); bargeA.update(0, 0);
  bargeB.setPose(state.bargeBX, 0, -LANE_Z, Math.PI); bargeB.update(0, 0);
  rowboat.update(0, 0); carrack.update(0, 0);

  return {
    moduleId: MODULE_ID, version: MODULE_VERSION, seed,
    group: root, style, kit, lock, lockGroup, tilesGroup, terrain, terrainMat, town,
    water: { upstream: upWater, downstream: downWater, harbor: harborWater, branch: branchWater, canalMat: waterMatCanal, harborMat: waterMatHarbor },
    nature: scatter, library, rockPool, bankWillows, bankWillowCount, willowSpots,
    vessels: { rowboat, barge: bargeA, bargeA, bargeB, carrack, list: [rowboat, bargeA, bargeB, carrack] },
    lights: { group: lights, beacon, dockLight, sternLight, glowTex },
    standard: CANAL_STANDARD, catalog: MODULE_CATALOG, tilePlan,
    get state() { return { ...state }; },
    setLock, openLock: (o) => setLock(1, o), closeLock: (o) => setLock(0, o), toggleLock: (o) => setLock(state.lockTarget > 0.5 ? 0 : 1, o), getLockState,
    setBarges, setRowboatZ(z) { state.rowboatZ = z; placeRowboat(); return state.rowboatZ; },
    update, getStats, getAnchors, dispose
  };
}

export default Object.freeze({
  MODULE_ID, MODULE_VERSION, DEFAULT_SEED, TAU, CANAL_GRID, MODULE_IDS, MODULE_CATALOG, VESSEL_IDS, VESSELS, CANAL_STANDARD,
  createCanalStyle, createCanalWaterMaterial, createCanalKit, createVessel, createLockController, createCanalComposition,
  canalTerrainHeight, canalWaterSurfaceAt, canalPassageMetrics, harborSDF
});
