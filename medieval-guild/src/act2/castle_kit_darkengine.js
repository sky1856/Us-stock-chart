// castle_kit_darkengine.js — 《다크 솔트: 꺼져가는 등불의 순례》 다크엔진 공식 성채 표준 키트 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 확정(2026-12-26): "성은 다크엔진이 좋던데" · "대신 성관련 종류를 늘려" · "많이만들어"
//   · "성도 단계별 자동진화가 기본이고 유저한테 자유도를 조금주는걸로" → 플레이어 선택 성채 양식 3종 확정 시안
//     ① 왕실 고딕·백석 성채(concept-castle-style-1-royal.png)
//     ② 북부 철벽·화강암 요새(concept-castle-style-2-ironclad.png)
//     ③ 변경 적벽돌·목조 회랑 성채(concept-castle-style-3-frontier.png)
//   를 nature_darkengine.js(PR #798)와 같은 표준 모듈 + 쇼케이스 방식으로 구축한다.
//
//   ① CASTLE_STYLES — 양식 3종 팔레트·하늘·조명·지붕/탑 형태 메타(동결)
//   ② createCastleStyle(styleId, { seed }) — 절차 PBR 텍스처(외부 이미지 0) + 공용 타일 머티리얼 세트
//      · 석재(사암/화강암/적벽돌) · 다듬은 돌 · 기단석 · 슬레이트/기와 · 목재/판재 · 철 · 금 · 회벽 · 조약돌
//      · 월드 공간 하단 이끼·오염 셰이더 훅(onBeforeCompile) · 장미창 스테인드글라스 · 문장 깃발 · 불꽃
//   ③ 모듈형 4m 그리드 키트(createCastleKit) — 30종+ 모듈(MODULE_CATALOG):
//      성벽(직선·부벽·화살구멍·파손·모서리·목조회랑·계단) · 탑(원형/사각·흉벽·원뿔/사각지붕·코벨 포탑·화로)
//      · 가동식 성문(여닫이 이중 문짝 + 승강 쇠살문 Portcullis + 쇠사슬 도개교 Drawbridge — 열림↔닫힘 애니메이션)
//      · 성채/안뜰(본성 Keep · 장미창 대성당/예배당 · 병사 막사 Barracks · 창고 · 우물 · 훈련장 · 방어 말뚝 · 목책)
//   ④ createCastleComposition({ style, seed }) — 양식 3종 원클릭 전환 · 성문 개폐 · 병사 막사 증설(병력 1:1 계산)
//      · 장미창 SpotLight 투사(decay=1) · PR #798 nature_darkengine.js 연동(성 주변 바위·소나무·참나무 조경)
//
// · 외부 이미지 0 · 외부 URL 0 · 순수 Three.js r169 로컬 벤더 · Math.random 금지(시드 mulberry32)
// · 미리보기: medieval-guild/castle-showcase.html · QA: qa/test_castle_kit_darkengine.mjs
// · 기존 게임 파일(act1.html · act1_hometown_darkengine.js · act1_east_field_darkengine.js) 무수정
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from '../../vendor/three/three.module.min.js';
import {
  createFracturedRockPool, createTreeLibrary, fbm2,
  mulberry32, hashSeed, clamp, lerp, smoothstep01
} from '../act1/nature_darkengine.js';

export const MODULE_ID = 'castle_kit_darkengine';
export const MODULE_VERSION = '1.0.0';
export const DEFAULT_SEED = 0xca57e1;
export const TAU = Math.PI * 2;

/* ═════════════════════════════════════════════════════════════════════════════
   0. 4m 그리드 · 양식 3종 메타 · 기준선(CASTLE_STANDARD)
   ═════════════════════════════════════════════════════════════════════════════ */
export const GRID = Object.freeze({
  module: 4,          // 성벽 1모듈 길이 (m)
  storey: 3,          // 층고 (m)
  wallThickness: 2,   // 성벽 두께 (m)
  wallHeight: 7,      // 성벽 상단 통행로 높이 (m)
  parapetHeight: 1.25,// 흉벽(메를론) 높이 (m)
  towerRadius: 4.2,   // 모서리 원형 탑 반지름 (m)
  gateWidth: 4.4,     // 성문 통로 폭 (m)
  archTop: 6.6,       // 아치 통로 정점 높이 (m)
  moatWidth: 10,      // 해자 폭 (m)
  moatDepth: 2.4,     // 해자 수심 (m)
  baileyHalfW: 26,    // 외성벽 바깥면 ±X (m)
  baileyHalfD: 20     // 외성벽 바깥면 ±Z (m)
});

export const STYLE_IDS = Object.freeze(['royal', 'ironclad', 'frontier']);

export const CASTLE_STYLES = Object.freeze({
  royal: Object.freeze({
    id: 'royal', index: 1, icon: '👑', label: '왕실 고딕·백석 성채', en: 'ROYAL GOTHIC', short: '왕실 고딕',
    tag: '밝은 사암·백석 · 청회색 슬레이트 원뿔 첨탑 · 장미창 대성당 · 진홍/금장 깃발',
    concept: 'downloads/concept-castle-style-1-royal.png',
    towerShape: 'round', roofShape: 'cone', hoarding: false, brazierTop: false, palisade: false, stakes: false,
    colors: Object.freeze({
      stone: 0xd9cdb3, trim: 0xeae1cd, base: 0x9e9888, roof: 0x4a5c72, roofDark: 0x33445a,
      wood: 0x5b412a, plank: 0x86633e, iron: 0x2b2d33, gold: 0xd9a94a, plaster: 0xd8cbb0, cobble: 0xa89f8c,
      banner: 0x9b1b20, bannerAccent: 0xf2c25a, glass: 0xffc06a, moss: 0x5d6b3c
    }),
    sky: Object.freeze({ top: 0x223357, mid: 0x6078a2, horizon: 0xecc690, low: 0x3a3931 }),
    fog: 0x9aa5b8, fogDensity: 0.0023,
    sun: Object.freeze({ color: 0xffd6a6, intensity: 4.5, dir: [-0.58, 0.44, 0.68] }),
    hemi: Object.freeze({ sky: 0xa9c0e2, ground: 0x5c5140, intensity: 2.0 }),
    fill: Object.freeze({ color: 0x8fa6d2, intensity: 0.9 }),
    weather: Object.freeze({ mossStrength: 0.62, scale: 0.075 }),
    grassTint: 0xffffff, waterColor: 0x24525f,
    roseIntensity: 95, warmIntensity: 1.0, exposure: 1.34
  }),
  ironclad: Object.freeze({
    id: 'ironclad', index: 2, icon: '🛡️', label: '북부 철벽·화강암 요새', en: 'NORTHERN IRONCLAD', short: '북부 철벽',
    tag: '묵직한 암회색 화강암 · 사각 흉벽 탑 · 불타는 화로 · 쇠살문 · 해자 앞 방어 말뚝',
    concept: 'downloads/concept-castle-style-2-ironclad.png',
    towerShape: 'square', roofShape: 'crenel', hoarding: false, brazierTop: true, palisade: false, stakes: true,
    colors: Object.freeze({
      stone: 0x6c6c6f, trim: 0x84848a, base: 0x4a4c50, roof: 0x2f3339, roofDark: 0x22262b,
      wood: 0x473626, plank: 0x5f4b34, iron: 0x1b1c1f, gold: 0x9aa0a8, plaster: 0x8a8880, cobble: 0x7a7770,
      banner: 0x24262b, bannerAccent: 0xd0d4dc, glass: 0xff9a52, moss: 0x3d4534
    }),
    sky: Object.freeze({ top: 0x1c2430, mid: 0x45525f, horizon: 0x9a9a94, low: 0x2c2e2c }),
    fog: 0x7e8892, fogDensity: 0.0030,
    sun: Object.freeze({ color: 0xdfe4ec, intensity: 3.5, dir: [-0.52, 0.40, 0.62] }),
    hemi: Object.freeze({ sky: 0x9aa8bc, ground: 0x3c3b36, intensity: 1.85 }),
    fill: Object.freeze({ color: 0x7f93b2, intensity: 0.8 }),
    weather: Object.freeze({ mossStrength: 0.34, scale: 0.085 }),
    grassTint: 0xa6adaa, waterColor: 0x1b3038,
    roseIntensity: 55, warmIntensity: 1.55, exposure: 1.22
  }),
  frontier: Object.freeze({
    id: 'frontier', index: 3, icon: '🧱', label: '변경 적벽돌·목조 회랑 성채', en: 'FRONTIER BRICK', short: '변경 적벽돌',
    tag: '따뜻한 적벽돌 · 오크 목조 회랑 · 갈색 기와 지붕 · 반목조 본성 · 실사 PBR 톤 통일',
    concept: 'downloads/concept-castle-style-3-frontier.png',
    towerShape: 'square', roofShape: 'pyramid', hoarding: true, brazierTop: false, palisade: true, stakes: false,
    colors: Object.freeze({
      stone: 0xa8553c, trim: 0xc9b89a, base: 0x77705f, roof: 0x7d4c2d, roofDark: 0x5c3520,
      wood: 0x4a3320, plank: 0x8a6238, iron: 0x2c2a27, gold: 0xcf9a48, plaster: 0xdccbaa, cobble: 0xa3927a,
      banner: 0x8a5a22, bannerAccent: 0xf0cf78, glass: 0xffb45c, moss: 0x5c5a32
    }),
    sky: Object.freeze({ top: 0x1d2b46, mid: 0x566890, horizon: 0xf0ae6a, low: 0x3a3129 }),
    fog: 0x9c98a0, fogDensity: 0.0026,
    sun: Object.freeze({ color: 0xffc78a, intensity: 4.6, dir: [-0.62, 0.40, 0.66] }),
    hemi: Object.freeze({ sky: 0xa9b4d0, ground: 0x5a4a38, intensity: 1.95 }),
    fill: Object.freeze({ color: 0x8fa0c8, intensity: 0.85 }),
    weather: Object.freeze({ mossStrength: 0.5, scale: 0.08 }),
    grassTint: 0xffe2b8, waterColor: 0x2c4a50,
    roseIntensity: 70, warmIntensity: 1.35, exposure: 1.32
  })
});

export const STYLE_CATALOG = Object.freeze(STYLE_IDS.map((id) => Object.freeze({
  id, index: CASTLE_STYLES[id].index, icon: CASTLE_STYLES[id].icon,
  label: CASTLE_STYLES[id].label, en: CASTLE_STYLES[id].en, tag: CASTLE_STYLES[id].tag
})));

/** 모듈 카탈로그 — 4m 그리드 표준 키트 30종+ (QA가 개수·범주를 검증) */
export const MODULE_CATALOG = Object.freeze([
  Object.freeze({ id: 'wall-straight', group: 'wall', label: '성벽 직선(4m)' }),
  Object.freeze({ id: 'wall-buttress', group: 'wall', label: '성벽 부벽' }),
  Object.freeze({ id: 'wall-arrowslit', group: 'wall', label: '성벽 화살구멍' }),
  Object.freeze({ id: 'wall-broken', group: 'wall', label: '성벽 파손 변형' }),
  Object.freeze({ id: 'wall-corner', group: 'wall', label: '성벽 모서리' }),
  Object.freeze({ id: 'wall-hoarding', group: 'wall', label: '성벽 목조회랑(변경)' }),
  Object.freeze({ id: 'wall-stairs', group: 'wall', label: '성벽 계단' }),
  Object.freeze({ id: 'tower-round', group: 'tower', label: '원형 탑' }),
  Object.freeze({ id: 'tower-square', group: 'tower', label: '사각 탑' }),
  Object.freeze({ id: 'tower-bartizan', group: 'tower', label: '코벨 포탑(Bartizan)' }),
  Object.freeze({ id: 'tower-cone-roof', group: 'tower', label: '원뿔 슬레이트 지붕' }),
  Object.freeze({ id: 'tower-pyramid-roof', group: 'tower', label: '사각 기와 지붕' }),
  Object.freeze({ id: 'tower-brazier', group: 'tower', label: '탑 화로(Brazier)' }),
  Object.freeze({ id: 'gatehouse', group: 'gate', label: '쌍탑 성문(Gatehouse)' }),
  Object.freeze({ id: 'gate-door', group: 'gate', label: '여닫이 이중 문짝' }),
  Object.freeze({ id: 'portcullis', group: 'gate', label: '승강 쇠살문(Portcullis)' }),
  Object.freeze({ id: 'drawbridge', group: 'gate', label: '쇠사슬 도개교(Drawbridge)' }),
  Object.freeze({ id: 'postern', group: 'gate', label: '쪽문(Postern)' }),
  Object.freeze({ id: 'keep-gothic', group: 'keep', label: '고딕 본성(Keep)' }),
  Object.freeze({ id: 'keep-granite', group: 'keep', label: '화강암 본성(Keep)' }),
  Object.freeze({ id: 'keep-halftimber', group: 'keep', label: '반목조 본성(Keep)' }),
  Object.freeze({ id: 'cathedral', group: 'church', label: '장미창 대성당' }),
  Object.freeze({ id: 'chapel', group: 'church', label: '예배당' }),
  Object.freeze({ id: 'bell-tower', group: 'church', label: '종탑·첨탑' }),
  Object.freeze({ id: 'rose-window', group: 'church', label: '스테인드글라스 장미창 투사' }),
  Object.freeze({ id: 'barracks', group: 'yard', label: '병사 막사(Barracks)' }),
  Object.freeze({ id: 'well', group: 'yard', label: '안뜰 우물' }),
  Object.freeze({ id: 'warehouse', group: 'yard', label: '창고·부속 shed' }),
  Object.freeze({ id: 'stairs', group: 'yard', label: '층계·단상' }),
  Object.freeze({ id: 'training-yard', group: 'yard', label: '훈련장·무기거치대' }),
  Object.freeze({ id: 'stake-barricade', group: 'defense', label: '해자 앞 방어 말뚝' }),
  Object.freeze({ id: 'palisade', group: 'defense', label: '나무 목책' }),
  Object.freeze({ id: 'banner', group: 'decor', label: '문장 깃발' }),
  Object.freeze({ id: 'brazier', group: 'decor', label: '횃불·화로' }),
  Object.freeze({ id: 'cart-crates', group: 'decor', label: '수레·상자·통' }),
  Object.freeze({ id: 'courtyard', group: 'yard', label: '안뜰 조약돌 광장' }),
  Object.freeze({ id: 'moat-bridge', group: 'defense', label: '해자·도개교·호안' }),
  Object.freeze({ id: 'curtain-line', group: 'wall', label: '외성벽 성곽선(4면)' }),
  Object.freeze({ id: 'watch-platform', group: 'tower', label: '성벽 위 망루 계단·참호' })
]);

/** 다크엔진 성채 표준 기준선 — QA(test_castle_kit_darkengine.mjs)가 이 수치로 통과/실패를 판정한다. */
export const CASTLE_STANDARD = Object.freeze({
  version: '1.0.0',
  styleCount: 3,
  moduleCountMin: 30,
  grid: Object.freeze({
    module: 4, storey: 3, wallThickness: 2, wallHeight: 7, parapetHeight: 1.25,
    towerRadius: 4.2, gateWidth: 4.4, archTop: 6.6, moatWidth: 10, moatDepth: 2.4
  }),
  texture: Object.freeze({ size: 256, minStd: 0.02, tileMetersStone: 4, tileMetersRoof: 2, tileMetersWood: 2 }),
  gate: Object.freeze({
    doorOpenAngle: 1.75,          // rad — 문짝 최대 개방각
    portcullisLift: 5.4,          // m — 쇠살문 상승 높이
    bridgeRaiseAngle: 1.15,       // rad — 도개교 상승각
    bridgeLength: 12.8,           // m — 도개교 길이
    portcullisLiftMeters: 5.3,
    animSpeed: 0.85,              // 1/s — 0↔1 전환 속도
    passableT: 0.88,              // 문이 통행 가능해지는 열림 비율
    phases: Object.freeze({       // 열림(t=0→1) 순서: 도개교 내림 → 쇠살문 상승 → 문짝 열림
      bridge: Object.freeze([0, 0.35]),
      portcullis: Object.freeze([0.3, 0.65]),
      doors: Object.freeze([0.55, 0.95])
    }),
    chainRadius: 0.06
  }),
  barracks: Object.freeze({
    min: 1, max: 4, default: 2,
    troopsPerBarracks: Object.freeze({ 1: 24, 2: 40, 3: 60 }),
    defaultTier: 1,
    perBarracksDelta: 24
  }),
  rose: Object.freeze({
    decay: 1,
    angle: 0.44,
    intensity: Object.freeze({ royal: 95, ironclad: 55, frontier: 70 }),
    radiusMeters: 2.3
  }),
  boundary: Object.freeze({
    baileyHalfW: 26, baileyHalfD: 20,
    wallModulesSouth: 10, wallModulesSide: 16, wallModulesNorth: 10,
    cornerTowers: 4, midTowers: 3
  }),
  nature: Object.freeze({ rocksMin: 24, treesMin: 18, species: Object.freeze(['pine', 'oak', 'birch', 'willow']) })
});

/* ═════════════════════════════════════════════════════════════════════════════
   1. 결정적 난수 · 타일 노이즈 · 절차 텍스처 유틸 (Math.random 금지)
   ═════════════════════════════════════════════════════════════════════════════ */
function hash2i(x, y, seed) {
  let h = (seed >>> 0) ^ Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const fract = (x) => x - Math.floor(x);
const mod = (a, n) => ((a % n) + n) % n;
function tileNoise(u, v, period, seed) {
  const x = u * period, y = v * period;
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
  const a = hash2i(mod(xi, period), mod(yi, period), seed);
  const b = hash2i(mod(xi + 1, period), mod(yi, period), seed);
  const c = hash2i(mod(xi, period), mod(yi + 1, period), seed);
  const d = hash2i(mod(xi + 1, period), mod(yi + 1, period), seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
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

/** painter(u,v) → [r,g,b,height?] (0..1, 타일링 가능) → { map, bumpMap, stats } */
function makeTexturePair(size, painter, opts = {}) {
  const rgba = new Uint8Array(size * size * 4);
  let hbuf = null;
  if (opts.withHeight) hbuf = new Uint8Array(size * size * 4);
  let sum = 0, sum2 = 0, n = 0, min = 1, max = 0;
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const c = painter(u, v);
      const i = (y * size + x) * 4;
      const r = clamp(c[0], 0, 1), g = clamp(c[1], 0, 1), b = clamp(c[2], 0, 1);
      rgba[i] = Math.round(r * 255); rgba[i + 1] = Math.round(g * 255); rgba[i + 2] = Math.round(b * 255); rgba[i + 3] = 255;
      if (hbuf) {
        const h = Math.round(clamp(c[3] ?? 0.5, 0, 1) * 255);
        hbuf[i] = hbuf[i + 1] = hbuf[i + 2] = h; hbuf[i + 3] = 255;
      }
      const lum = (r + g + b) / 3;
      sum += lum; sum2 += lum * lum; n++;
      if (lum < min) min = lum; if (lum > max) max = lum;
    }
  }
  const mean = sum / n;
  const std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
  const map = bufferTexture(rgba, size, { srgb: true, repeat: opts.repeat || [1, 1] });
  const bumpMap = hbuf ? bufferTexture(hbuf, size, { srgb: false, repeat: opts.repeat || [1, 1] }) : null;
  return { map, bumpMap, stats: { size, mean, std, min, max, bytes: rgba.length } };
}

/* ── 절차 페인터: 석재·벽돌·지붕·목재·회벽·조약돌 ── */
function paintMasonry({ cols, rows, base, mortar, variance = 0.12, seed = 1, mortarW = 0.05, mortarH = 0.09, bevel = 0.07, streak = 0.10, tone = 0.03, round = false }) {
  return (u, v) => {
    const row = Math.floor(v * rows);
    const off = (mod(row, 2)) * 0.5;
    const cu = u * cols + off;
    const col = Math.floor(cu);
    const fx = cu - col, fy = v * rows - row;
    const rnd = hash2i(mod(col, cols), row, seed);
    const n1 = tileFbm(u, v, 24, seed + 7, 3);
    const n2 = tileFbm(u, v, 5, seed + 19, 3);
    const st = tileFbm(u, v, 6, seed + 31, 3);
    let isMortar, edge = 0;
    if (round) {
      const dx = (fx - 0.5) / 0.44, dy = (fy - 0.5) / 0.40;
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      isMortar = d > 0.86;
      edge = d;
    } else {
      isMortar = fx < mortarW || fy < mortarH;
    }
    let r, g, b, h;
    if (isMortar) {
      const m = 1 + (n1 - 0.5) * 0.25;
      r = mortar[0] * m; g = mortar[1] * m; b = mortar[2] * m;
      h = 0.14;
    } else {
      let shade = 1 + (rnd - 0.5) * variance * 2 + (n1 - 0.5) * tone * 2;
      const top = fy < mortarH + 0.075 ? 1 : 0;
      const left = fx < mortarW + 0.04 ? 1 : 0;
      const bottom = fy > 1 - 0.085 ? 1 : 0;
      const right = fx > 1 - 0.055 ? 1 : 0;
      shade += (top + left) * bevel - (bottom + right) * bevel * 1.35;
      // large-scale block mottling
      shade *= 0.9 + 0.2 * n2;
      r = base[0] * shade; g = base[1] * shade; b = base[2] * shade;
      // mineral speckle
      const sp = (n1 - 0.5) * 0.06;
      r += sp; g += sp * 0.9; b += sp * 0.7;
      h = 0.72 + (rnd - 0.5) * 0.26 + (n2 - 0.5) * 0.12;
    }
    const k = 0.88 + 0.24 * st;
    return [r * k, g * k, b * k, h];
  };
}
function paintPlanks({ cols = 5, base, seed = 3, variance = 0.1, nail = true }) {
  return (u, v) => {
    const cu = u * cols;
    const col = Math.floor(cu), fx = cu - col;
    const rnd = hash2i(mod(col, cols), 0, seed);
    const grain = tileFbm(u * 0.5, v, 8, seed + 5, 3);
    const fine = tileFbm(u, v, 32, seed + 11, 2);
    const gap = fx < 0.045 || fx > 0.965;
    const isNail = nail && Math.abs(v - 0.1) < 0.012 && Math.abs(fx - 0.5) < 0.035;
    let shade = 1 + (rnd - 0.5) * variance * 2 + (grain - 0.5) * 0.22 + (fine - 0.5) * 0.06;
    if (gap) shade *= 0.42;
    if (isNail) shade *= 0.3;
    const h = gap ? 0.1 : 0.55 + (grain - 0.5) * 0.3 + (rnd - 0.5) * 0.15;
    return [base[0] * shade, base[1] * shade, base[2] * shade, h];
  };
}
function paintPlaster({ base, seed = 5 }) {
  return (u, v) => {
    const n = tileFbm(u, v, 6, seed, 4);
    const f = tileFbm(u, v, 20, seed + 9, 2);
    const crack = Math.abs(tileFbm(u, v, 3, seed + 17, 3) - 0.5) < 0.006 ? 0.62 : 1;
    const shade = (0.84 + 0.3 * n) * (0.93 + 0.14 * f) * crack;
    return [base[0] * shade, base[1] * shade, base[2] * shade, 0.5 + (n - 0.5) * 0.25];
  };
}
function paintRoof({ cols, rows, base, seed = 7, slate = true }) {
  return (u, v) => {
    const row = Math.floor(v * rows);
    const off = (mod(row, 2)) * 0.5;
    const cu = u * cols + off;
    const col = Math.floor(cu);
    const fx = cu - col, fy = v * rows - row;
    const rnd = hash2i(mod(col, cols), row, seed);
    const n = tileFbm(u, v, 10, seed + 3, 3);
    const gapU = fx < 0.035 || fx > 0.965;
    const gapV = fy < 0.07;
    // tile bottom edge shadow (slate) or rounded lip (shingle)
    const lip = slate ? (fy > 0.9 ? 0.72 : 1) : (fy > 0.82 ? 0.68 + (fy - 0.82) * 1.1 : 1);
    let shade = (1 + (rnd - 0.5) * 0.26) * (0.9 + 0.2 * n) * lip;
    if (gapU || gapV) shade *= 0.45;
    // round shingles: cut corners
    if (!slate) {
      const cx = (fx - 0.5) / 0.5, cy = (fy - 0.42) / 0.58;
      if (cx * cx + cy * cy > 1.02 && fy > 0.25) shade *= 0.5;
    }
    const h = (gapU || gapV) ? 0.1 : (0.5 + 0.42 * fy + (rnd - 0.5) * 0.14);
    return [base[0] * shade, base[1] * shade, base[2] * shade, h];
  };
}
function paintCobble({ base, mortar, seed = 11 }) {
  return (u, v) => {
    const cols = 7, rows = 7;
    const row = Math.floor(v * rows);
    const off = mod(row, 2) * 0.5;
    const cu = u * cols + off;
    const col = Math.floor(cu);
    const fx = cu - col, fy = v * rows - row;
    const rnd = hash2i(mod(col, cols), row, seed);
    const dx = (fx - 0.5) / 0.47, dy = (fy - 0.5) / 0.45;
    const d = Math.hypot(dx, dy);
    const n = tileFbm(u, v, 18, seed + 5, 3);
    if (d > 0.86) {
      const m = 1 + (n - 0.5) * 0.3;
      return [mortar[0] * m, mortar[1] * m, mortar[2] * m, 0.12];
    }
    const dome = 1 - Math.max(0, d - 0.45) * 0.55;
    const shade = (1 + (rnd - 0.5) * 0.34) * (0.86 + 0.26 * n) * dome;
    return [base[0] * shade, base[1] * shade, base[2] * shade, 0.45 + dome * 0.45];
  };
}
function paintStained({ seed = 13 }) {
  const palette = [[0.16, 0.3, 0.82], [0.78, 0.14, 0.2], [0.95, 0.72, 0.22], [0.1, 0.56, 0.34], [0.46, 0.24, 0.72], [0.92, 0.46, 0.12]];
  return (u, v) => {
    const cols = 3, rows = 8;
    const cu = u * cols, cv = v * rows;
    const col = Math.floor(cu), row = Math.floor(cv);
    const fx = cu - col, fy = cv - row;
    const lead = fx < 0.07 || fx > 0.93 || fy < 0.06 || fy > 0.94 || Math.abs(fx - fy) < 0.035 || Math.abs(fx + fy - 1) < 0.035;
    if (lead) return [0.05, 0.05, 0.06, 0.2];
    const idx = Math.floor(hash2i(mod(col, cols), row, seed) * palette.length) % palette.length;
    const c = palette[idx];
    const glow = 0.72 + 0.5 * Math.sin(fx * Math.PI) * Math.sin(fy * Math.PI);
    return [c[0] * glow + 0.08, c[1] * glow + 0.06, c[2] * glow + 0.04, 0.6];
  };
}
function paintRose({ seed = 17 }) {
  const petalCols = [
    [0.16, 0.32, 0.9], [0.86, 0.16, 0.22], [0.98, 0.76, 0.24], [0.14, 0.62, 0.38],
    [0.52, 0.28, 0.82], [0.96, 0.5, 0.14], [0.2, 0.62, 0.88], [0.9, 0.3, 0.42]
  ];
  return (u, v) => {
    const dx = (u - 0.5) * 2, dy = (v - 0.5) * 2;
    const r = Math.hypot(dx, dy);
    if (r > 0.97) return [0.16, 0.14, 0.12, 0.3];
    const ang = Math.atan2(dy, dx);
    const lead = 0.05;
    if (r < 0.14) { // 중심 메달리온
      const g = 0.86 + 0.14 * Math.sin(ang * 6);
      return [0.98 * g, 0.8 * g, 0.34 * g, 0.9];
    }
    if (Math.abs(r - 0.14) < lead * 0.7 || Math.abs(r - 0.52) < lead * 0.6 || Math.abs(r - 0.93) < lead * 0.6) return [0.06, 0.05, 0.05, 0.2];
    if (r < 0.52) { // 12 큰 꽃잎
      const n = 12;
      const a = (ang / TAU + 0.5) * n;
      const pa = Math.floor(a) % n;
      const pf = fract(a);
      const petalEdge = Math.abs(pf - 0.5) < 0.5 - 0.14 * (0.7 + 0.3 * (r - 0.14) / 0.38);
      if (!petalEdge || Math.abs(pf) < 0.055) return [0.06, 0.05, 0.05, 0.2];
      const c = petalCols[pa % petalCols.length];
      const glow = 0.62 + 0.55 * (1 - Math.abs((r - 0.14) / 0.38 - 0.5) * 1.3) + 0.18 * Math.sin(pf * Math.PI);
      const rr = Math.min(1.25, glow);
      return [c[0] * rr + 0.1, c[1] * rr + 0.08, c[2] * rr + 0.06, 0.7];
    }
    // 바깥 24 잔꽃잎
    const n = 24;
    const a = (ang / TAU + 0.5) * n;
    const pa = Math.floor(a) % n;
    const pf = fract(a);
    if (Math.abs(pf - 0.5) > 0.36) return [0.06, 0.05, 0.05, 0.2];
    const c = petalCols[(pa + 3) % petalCols.length];
    const glow = 0.55 + 0.55 * (1 - Math.abs((r - 0.52) / 0.41 - 0.5) * 1.4);
    const rr = Math.min(1.2, glow);
    return [c[0] * rr + 0.08, c[1] * rr + 0.07, c[2] * rr + 0.05, 0.6];
  };
}

/* ── 문장 깃발 페인터(양식별) ── */
function paintBanner(styleId, w = 128, h = 256) {
  const S = CASTLE_STYLES[styleId];
  const base = hexToRgb01(S.colors.banner), acc = hexToRgb01(S.colors.bannerAccent);
  return (u, v) => {
    // 아래 끝 제비꼬리 컷 (alpha 0)
    const tail = v < 0.14 ? Math.abs(u - 0.5) * (0.14 - v) / 0.14 : 0;
    const cut = v < 0.14 && tail < 0.28;
    let r, g, b, a = cut ? 0 : 1;
    const fold = 0.86 + 0.14 * Math.sin(u * Math.PI * 5 + 0.4) + 0.05 * Math.sin(u * 17.3);
    const border = u < 0.075 || u > 0.925 || v > 0.925 || (v < 0.14 + Math.abs(u - 0.5) * 0.28);
    let c = border ? acc : base;
    const cx = u - 0.5, cy = v - 0.62;
    let em = false;
    if (styleId === 'royal') {
      // 왕관 + 십자
      if (cy > 0.0 && cy < 0.05 && Math.abs(cx) < 0.2) em = true;
      if (cy > 0.05 && cy < 0.16) {
        const spike = Math.abs(fract(cx * 5 + 0.5) - 0.5) < 0.3 + (cy - 0.05) * 1.2;
        if (Math.abs(cx) < 0.18 && spike) em = true;
      }
      if (Math.abs(cx) < 0.022 && cy > 0.2 && cy < 0.33) em = true;
      if (Math.abs(cy - 0.275) < 0.02 && Math.abs(cx) < 0.1) em = true;
    } else if (styleId === 'ironclad') {
      // 가로 세로 십자 + 방패 테두리
      if (Math.abs(cx) < 0.035 && Math.abs(cy) < 0.17) em = true;
      if (Math.abs(cy) < 0.035 && Math.abs(cx) < 0.15) em = true;
      const dd = Math.hypot(cx * 1.3, cy);
      if (Math.abs(dd - 0.17) < 0.018) em = true;
    } else {
      // 밀 이삭(세로줄 + 잎)
      if (Math.abs(cx) < 0.024 && Math.abs(cy) < 0.19) em = true;
      const leaf = Math.abs(Math.abs(cx) - (0.06 + (cy + 0.19) * 0.25)) < 0.02 && Math.abs(cy) < 0.1;
      if (leaf) em = true;
      if (Math.hypot(cx, cy - 0.13) < 0.045) em = true;
    }
    if (em) c = acc;
    r = c[0] * fold; g = c[1] * fold; b = c[2] * fold;
    if (border && em) { r = acc[0]; g = acc[1]; b = acc[2]; }
    // cloth weave noise
    const n = tileFbm(u, v, 8, 91, 2) - 0.5;
    r += n * 0.05; g += n * 0.05; b += n * 0.05;
    return [r, g, b, a];
  };
}
function makeBannerTexture(styleId) {
  const W = 128, H = 256;
  const rgba = new Uint8Array(W * H * 4);
  const p = paintBanner(styleId);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = p((x + 0.5) / W, (y + 0.5) / H);
    const i = (y * W + x) * 4;
    rgba[i] = Math.round(clamp(c[0], 0, 1) * 255); rgba[i + 1] = Math.round(clamp(c[1], 0, 1) * 255);
    rgba[i + 2] = Math.round(clamp(c[2], 0, 1) * 255); rgba[i + 3] = Math.round(clamp(c[3], 0, 1) * 255);
  }
  let tex;
  const hasDoc = typeof document !== 'undefined' && typeof document.createElement === 'function';
  if (hasDoc) {
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d'); const img = ctx.createImageData(W, H); img.data.set(rgba); ctx.putImageData(img, 0, 0);
    tex = new THREE.CanvasTexture(canvas);
  } else tex = new THREE.DataTexture(rgba, W, H, THREE.RGBAFormat);
  tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  if (tex.isDataTexture) tex.needsUpdate = true;
  return tex;
}
function makeFlameTexture() {
  const S = 64; const rgba = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x + 0.5) / S * 2 - 1, v = (y + 0.5) / S * 2 - 1;
    const d = Math.hypot(u * 1.35, (v + 0.15) * 1.05);
    const a = clamp(1 - d, 0, 1);
    const i = (y * S + x) * 4;
    rgba[i] = 255; rgba[i + 1] = Math.round(120 + 130 * Math.pow(a, 1.5)); rgba[i + 2] = Math.round(30 + 120 * Math.pow(a, 3));
    rgba[i + 3] = Math.round(clamp(a * 1.6, 0, 1) * 255);
  }
  const tex = new THREE.DataTexture(rgba, S, S, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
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

/* ── 월드 공간 하단 이끼·오염 셰이더 훅 ── */
const WEATHER_VERT_HEAD = 'varying vec3 vWeatherWorld;';
const WEATHER_VERT_BLOCK = 'vWeatherWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;';
const WEATHER_FRAG_HEAD = `
uniform sampler2D uWeatherNoise;
uniform vec3 uMossColor;
uniform float uMossStrength;
uniform float uWeatherScale;
varying vec3 vWeatherWorld;
float ckWeatherMoss(vec3 wp) {
  float n = texture2D(uWeatherNoise, wp.xz * uWeatherScale).r;
  float band = smoothstep(2.4, 0.15, wp.y + (n - 0.5) * 1.9);
  return band;
}
`;
const WEATHER_COLOR_BLOCK = `
{
  vec2 wuv = vec2(vWeatherWorld.x + vWeatherWorld.z, vWeatherWorld.y * 0.4) * uWeatherScale;
  float wn = texture2D(uWeatherNoise, vWeatherWorld.xz * uWeatherScale).r;
  float wg = texture2D(uWeatherNoise, wuv).g;
  float wm = ckWeatherMoss(vWeatherWorld) * uMossStrength * (0.5 + 0.5 * wn);
  diffuseColor.rgb = mix(diffuseColor.rgb, uMossColor, clamp(wm, 0.0, 1.0));
  diffuseColor.rgb *= 0.84 + 0.26 * wg;
}
`;
function attachWeathering(material, { noiseTex, mossColor, mossStrength, scale }) {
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
  material.customProgramCacheKey = () => 'castleKitWeatherV1';
  return material;
}

/* ═════════════════════════════════════════════════════════════════════════════
   2. ② createCastleStyle — 양식별 절차 PBR 머티리얼 세트
   ═════════════════════════════════════════════════════════════════════════════ */
export function createCastleStyle(styleId, opts = {}) {
  const S = CASTLE_STYLES[styleId];
  if (!S) throw new Error('unknown castle style: ' + styleId);
  const seed = ((opts.seed ?? DEFAULT_SEED) ^ hashSeed('castle-style:' + styleId)) >>> 0;
  const size = opts.textureSize ?? CASTLE_STANDARD.texture.size;
  const c = S.colors;
  const stone = hexToRgb01(c.stone), trim = hexToRgb01(c.trim), baseC = hexToRgb01(c.base);
  const roof = hexToRgb01(c.roof), wood = hexToRgb01(c.wood), plank = hexToRgb01(c.plank);
  const plaster = hexToRgb01(c.plaster), cobble = hexToRgb01(c.cobble);
  const textures = {};
  const texStats = {};

  const isBrick = styleId === 'frontier';
  // 석재(사암/화강암) 4m 타일 · 적벽돌 2m 타일
  const stoneSpec = isBrick
    ? { cols: 8, rows: 16, variance: 0.13, mortarW: 0.07, mortarH: 0.16, bevel: 0.05, streak: 0.12, tone: 0.04, mortarMul: 1.28 }
    : { cols: 4, rows: 8, variance: styleId === 'ironclad' ? 0.12 : 0.09, mortarW: 0.05, mortarH: 0.085, bevel: 0.07, streak: 0.11, tone: 0.035, mortarMul: 0.74 };
  const stoneTile = isBrick ? 2 : 4;
  const mortarStone = baseC.map((v) => v * stoneSpec.mortarMul);
  textures.stone = makeTexturePair(size, paintMasonry({ ...stoneSpec, base: stone, mortar: mortarStone, seed: seed ^ 1 }), { withHeight: true, repeat: [1 / stoneTile, 1 / stoneTile] });
  textures.trim = makeTexturePair(size, paintMasonry({ cols: 3, rows: 6, base: trim, mortar: trim.map((v) => v * 0.8), variance: 0.06, mortarW: 0.035, mortarH: 0.06, bevel: 0.08, streak: 0.06, tone: 0.025, seed: seed ^ 2 }), { withHeight: true, repeat: [1 / 3, 1 / 3] });
  textures.base = makeTexturePair(size, paintMasonry({ cols: 3, rows: 6, base: baseC, mortar: baseC.map((v) => v * 0.62), variance: 0.16, mortarW: 0.06, mortarH: 0.1, bevel: 0.06, streak: 0.16, tone: 0.05, seed: seed ^ 3 }), { withHeight: true, repeat: [1 / 3, 1 / 3] });
  textures.roof = makeTexturePair(size, paintRoof({ cols: 8, rows: styleId === 'frontier' ? 10 : 12, base: roof, slate: styleId !== 'frontier', seed: seed ^ 4 }), { withHeight: true, repeat: [1 / 2, 1 / 2] });
  textures.wood = makeTexturePair(size, paintPlanks({ cols: 4, base: wood, seed: seed ^ 5, variance: 0.12 }), { withHeight: true, repeat: [1 / 2, 1 / 2] });
  textures.plank = makeTexturePair(size, paintPlanks({ cols: 5, base: plank, seed: seed ^ 6, variance: 0.13 }), { withHeight: true, repeat: [1 / 2, 1 / 2] });
  textures.plaster = makeTexturePair(size, paintPlaster({ base: plaster, seed: seed ^ 7 }), { withHeight: true, repeat: [1 / 3, 1 / 3] });
  textures.cobble = makeTexturePair(size, paintCobble({ base: cobble, mortar: cobble.map((v) => v * 0.52), seed: seed ^ 8 }), { withHeight: true, repeat: [1 / 4, 1 / 4] });
  textures.stained = makeTexturePair(size, paintStained({ seed: seed ^ 9 }), { withHeight: false });
  textures.rose = makeTexturePair(size, paintRose({ seed: seed ^ 10 }), { withHeight: false });
  textures.rose.map.wrapS = textures.rose.map.wrapT = THREE.ClampToEdgeWrapping;
  for (const k of ['stained', 'rose']) textures[k].map.repeat.set(1, 1);

  const noiseTex = makeWeatherNoiseTexture(seed ^ 0x77);
  const weatherCfg = { noiseTex, mossColor: c.moss, mossStrength: S.weather.mossStrength, scale: S.weather.scale };

  const mats = {};
  const std = (name, o) => { const m = new THREE.MeshStandardMaterial(o); m.name = 'castle_' + styleId + '_' + name; mats[name] = m; return m; };
  std('stone', { map: textures.stone.map, bumpMap: textures.stone.bumpMap, bumpScale: 2.4, roughness: 0.9, metalness: 0.0 });
  std('trim', { map: textures.trim.map, bumpMap: textures.trim.bumpMap, bumpScale: 1.6, roughness: 0.84, metalness: 0.0 });
  std('base', { map: textures.base.map, bumpMap: textures.base.bumpMap, bumpScale: 3.0, roughness: 0.95, metalness: 0.0 });
  std('roof', { map: textures.roof.map, bumpMap: textures.roof.bumpMap, bumpScale: 2.2, roughness: styleId === 'ironclad' ? 0.62 : 0.74, metalness: 0.04 });
  std('wood', { map: textures.wood.map, bumpMap: textures.wood.bumpMap, bumpScale: 1.4, roughness: 0.86, metalness: 0.0 });
  std('plank', { map: textures.plank.map, bumpMap: textures.plank.bumpMap, bumpScale: 1.8, roughness: 0.84, metalness: 0.0 });
  std('plaster', { map: textures.plaster.map, bumpMap: textures.plaster.bumpMap, bumpScale: 1.0, roughness: 0.94, metalness: 0.0 });
  std('cobble', { map: textures.cobble.map, bumpMap: textures.cobble.bumpMap, bumpScale: 2.2, roughness: 0.92, metalness: 0.0 });
  std('iron', { color: c.iron, roughness: 0.46, metalness: 0.78 });
  std('gold', { color: c.gold, roughness: 0.32, metalness: 0.86 });
  std('dark', { color: 0x0f0e0d, roughness: 0.95, metalness: 0.0 });
  std('glass', { color: new THREE.Color(c.glass).multiplyScalar(0.32), emissive: c.glass, emissiveIntensity: styleId === 'ironclad' ? 1.15 : 1.35, roughness: 0.35, metalness: 0.0 });
  std('stained', { map: textures.stained.map, emissiveMap: textures.stained.map, emissive: 0xffffff, emissiveIntensity: 1.15, roughness: 0.4, metalness: 0.0 });
  std('rose', { map: textures.rose.map, emissiveMap: textures.rose.map, emissive: 0xffffff, emissiveIntensity: 1.65, roughness: 0.35, metalness: 0.0, side: THREE.DoubleSide });
  const bannerTex = makeBannerTexture(styleId);
  textures.banner = { map: bannerTex, bumpMap: null, stats: { size: 128, mean: 0.3, std: 0.16, min: 0, max: 1, bytes: 128 * 256 * 4 } };
  std('banner', { map: bannerTex, alphaTest: 0.5, transparent: false, side: THREE.DoubleSide, roughness: 0.92, metalness: 0.0 });
  std('rope', { color: 0x4a3a26, roughness: 0.95, metalness: 0.0 });
  std('straw', { color: 0xb7974f, roughness: 0.95, metalness: 0.0 });

  for (const k of ['stone', 'trim', 'base', 'roof', 'wood', 'plank', 'plaster', 'cobble', 'iron', 'gold']) {
    attachWeathering(mats[k], weatherCfg);
  }
  mats.iron.userData.weatherUniforms = mats.iron.userData.weatherUniforms;

  const flameTex = opts.sharedFlameTex || makeFlameTexture();

  const stats = {
    styleId, seed, textureSize: size,
    textureKeys: Object.keys(textures),
    textureStats: Object.fromEntries(Object.entries(textures).map(([k, v]) => [k, v.stats])),
    minStd: Math.min(...Object.values(textures).map((t) => t.stats.std)),
    materialKeys: Object.keys(mats),
    materialCount: Object.keys(mats).length,
    weatheringHookCount: Object.values(mats).filter((m) => !!m.userData.weatherUniforms).length
  };
  return {
    id: styleId, meta: S, seed,
    materials: mats, textures, noiseTex, flameTex, stats,
    dispose() {
      for (const t of Object.values(textures)) { t.map?.dispose(); t.bumpMap?.dispose(); }
      for (const m of Object.values(mats)) m.dispose();
      noiseTex.dispose();
    }
  };
}

/* ═════════════════════════════════════════════════════════════════════════════
   3. 지오메트리 헬퍼 · 미터 단위 UV · 배치/병합 배처
   ═════════════════════════════════════════════════════════════════════════════ */
function scaleBoxUV(g, w, h, d) {
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) {
    const f = Math.floor(i / 4);
    uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]);
  }
  return g;
}
function scaleCylUV(g, r, h) {
  const uv = g.attributes.uv;
  const circ = TAU * r;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * h);
  return g;
}
function boxG(w, h, d) { return scaleBoxUV(new THREE.BoxGeometry(w, h, d), w, h, d); }
function cylG(rt, rb, h, seg = 16, open = false) { const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open); return scaleCylUV(g, Math.max(rt, rb), h); }
function coneG(r, h, seg = 16) { const g = new THREE.ConeGeometry(r, h, seg); return scaleCylUV(g, r, Math.hypot(r, h)); }
function sphereG(r, ws = 10, hs = 8) { const g = new THREE.SphereGeometry(r, ws, hs); return scaleCylUV(g, r, r * 2); }
function planeG(w, h, ws = 1, hs = 1) { return new THREE.PlaneGeometry(w, h, ws, hs); }
/** 가우시안 기둥(삼각 프리즘) — 지붕 박공 벽·창문 돌출에 사용. shape 좌표 (z,y), X축으로 두께 t 돌출 */
function gablePrismG(depth, h, t) {
  const sh = new THREE.Shape();
  sh.moveTo(-depth / 2, 0); sh.lineTo(depth / 2, 0); sh.lineTo(0, h); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 1 });
  g.rotateY(Math.PI / 2); g.translate(-t / 2, 0, 0);
  g.computeVertexNormals();
  return g;
}
/** 아치 통로가 뚫린 사각 벽체(성문) — shape 좌표 (x,y), Z축으로 depth 돌출 */
function archBlockG(w, h, depth, gateW, springY) {
  const sh = new THREE.Shape();
  sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h); sh.lineTo(-w / 2, h); sh.closePath();
  const hole = new THREE.Path();
  const hr = gateW / 2;
  hole.moveTo(-hr, 0); hole.lineTo(-hr, springY);
  hole.absarc(0, springY, hr, Math.PI, 0, true);
  hole.lineTo(hr, 0); hole.closePath();
  sh.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 14 });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}
function torusArcG(r, tube, arc, radial = 8, tubular = 18) { return new THREE.TorusGeometry(r, tube, radial, tubular, arc); }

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

const NO_CAST_KEYS = new Set(['glass', 'stained', 'rose', 'banner']);
const NO_RECEIVE_KEYS = new Set(['rose', 'banner']);

/** 모듈/조립용 배처 — 같은 머티리얼 키의 지오메트리를 모아 병합 메시 1개로 만든다 */
function createBatch(mats, tag = 'castle') {
  const buckets = new Map();
  const api = {
    add(key, geo, o = {}) {
      if (!mats[key]) throw new Error('castle kit: unknown material key ' + key);
      let g = geo;
      if (g.index) { const g2 = g.toNonIndexed(); g.dispose(); g = g2; }
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) { const n = g.attributes.position.count; g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); }
      const m = placeMatrix(o.x ?? 0, o.y ?? 0, o.z ?? 0, o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);
      g.applyMatrix4(m);
      let arr = buckets.get(key);
      if (!arr) { arr = []; buckets.set(key, arr); }
      arr.push(g);
      return api;
    },
    addRaw(key, geo) {
      let arr = buckets.get(key);
      if (!arr) { arr = []; buckets.set(key, arr); }
      arr.push(geo);
      return api;
    },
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

/** 완성된 모듈 그룹을 배치 행렬로 변환해 대상 배처에 병합 */
function placeModule(batch, moduleGroup, x, y, z, yaw = 0, scale = 1) {
  const M = placeMatrix(x, y, z, 0, yaw, 0, scale, scale, scale);
  const children = moduleGroup.children.slice();
  for (const ch of children) {
    if (!ch.isMesh) continue;
    const key = ch.userData.matKey;
    let g = ch.geometry.clone();
    g.applyMatrix4(M);
    batch.addRaw(key, g);
  }
  moduleGroup.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  return batch;
}

/* ── 공용 세부 부품 ── */
/** 원뿔/선형 메를론(성곽 톱니) 배치 — yaw 0이면 X축 라인 */
function addMerlons(B, key, { cx = 0, cz = 0, y, len, yaw = 0, period = 1.6, widthFrac = 0.58, h = 1.25, d = 0.5 }) {
  const n = Math.max(2, Math.round(len / period));
  const p = len / n;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (let i = 0; i < n; i++) {
    const lx = -len / 2 + p * (i + 0.5);
    B.add(key, boxG(p * widthFrac, h, d), { x: cx + lx * c, y, z: cz - lx * s, ry: yaw });
  }
}
/** 원형 둘레 메를론 */
function addRingMerlons(B, key, { r, y, count = 18, w = 0.95, h = 1.0, d = 0.5 }) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU;
    B.add(key, boxG(w, h, d), { x: Math.sin(a) * r, y, z: Math.cos(a) * r, ry: a });
  }
}
/** 벽면 화살구멍(세로 홈 + 상하 돌 창틀) — face: '+z' | '-z' | '+x' | '-x' */
function addSlit(B, { face = '+z', x = 0, y = 3.5, z = 0, w = 0.26, h = 1.5, depth = 0.2, frame = true, trimKey = 'trim', darkKey = 'dark' }) {
  const dims = (face === '+z' || face === '-z') ? [w, h, depth] : [depth, h, w];
  const off = 0.04;
  const px = x + (face === '+x' ? off : face === '-x' ? -off : 0);
  const pz = z + (face === '+z' ? off : face === '-z' ? -off : 0);
  B.add(darkKey, boxG(dims[0], dims[1], dims[2]), { x: px, y, z: pz });
  if (frame) {
    for (const sgn of [-1, 1]) {
      const fy = y + sgn * (h / 2 + 0.12);
      const fd = (face === '+z' || face === '-z') ? [w + 0.5, 0.2, depth + 0.16] : [depth + 0.16, 0.2, w + 0.5];
      B.add(trimKey, boxG(fd[0], fd[1], fd[2]), { x: px, y: fy, z: pz });
    }
    const sd = (face === '+z' || face === '-z') ? [0.16, h + 0.44, depth + 0.12] : [depth + 0.12, h + 0.44, 0.16];
    for (const sgn of [-1, 1]) {
      const sx = x + (face === '+x' ? off : face === '-x' ? -off : sgn * (w / 2 + 0.1));
      const sz = z + (face === '+z' ? off : face === '-z' ? -off : sgn * (w / 2 + 0.1));
      B.add(trimKey, boxG(sd[0], sd[1], sd[2]), { x: sx, y, z: sz });
    }
  }
}
/** 뾰족 아치 창(고딕/반목조) — 돌 창틀 + 스테인드/발광 유리 + 멀리언 */
function addLancet(B, { face = '+z', x = 0, y = 5, z = 0, w = 1.1, h = 2.6, glassKey = 'glass', trimKey = 'trim', frame = true, pointed = true, archKey = null }) {
  const isZ = face === '+z' || face === '-z';
  const nz = face === '+z' ? 1 : face === '-z' ? -1 : 0;
  const nx = face === '+x' ? 1 : face === '-x' ? -1 : 0;
  const off = 0.05;
  const px = x + nx * off, pz = z + nz * off;
  B.add(glassKey, boxG(isZ ? w : 0.16, h, isZ ? 0.16 : w), { x: px, y, z: pz });
  if (frame) {
    // 좌우 창틀
    for (const sgn of [-1, 1]) {
      const q = sgn * (w / 2 + 0.09);
      B.add(trimKey, boxG(isZ ? 0.18 : 0.34, h + 0.36, isZ ? 0.34 : 0.18), { x: px + (isZ ? q : 0), y, z: pz + (isZ ? 0 : q) });
    }
    // 창대
    B.add(trimKey, boxG(isZ ? w + 0.55 : 0.42, 0.2, isZ ? 0.42 : w + 0.55), { x: px, y: y - h / 2 - 0.1, z: pz });
    // 상단 아치/박공 모자
    if (pointed) {
      B.add(archKey || trimKey, coneG(w * 0.78, w * 0.95, 4), { x: px, y: y + h / 2 + w * 0.3, z: pz, ry: Math.PI / 4, rz: isZ ? 0 : Math.PI / 2 });
    } else {
      B.add(archKey || trimKey, boxG(isZ ? w + 0.5 : 0.4, 0.26, isZ ? 0.4 : w + 0.5), { x: px, y: y + h / 2 + 0.12, z: pz });
    }
  }
  // 세로 멀리언(창살)
  B.add('dark', boxG(0.07, h, 0.1), { x: px, y, z: pz + nz * 0.07 });
}
/** 문장 깃발 — 수직 깃대 + 깃발 판(UV 0..1) */
function addFlag(B, { x = 0, y = 0, z = 0, w = 1.0, h = 1.7, poleH = 2.0, ry = 0, dir = 1 }) {
  if (poleH > 0) B.add('wood', cylG(0.055, 0.075, poleH, 6), { x, y: y + poleH / 2, z });
  const cx = Math.cos(ry) * dir * (w / 2 + 0.05), cz = -Math.sin(ry) * dir * (w / 2 + 0.05);
  B.add('banner', planeG(w, h, 4, 2), { x: x + cx, y: y + poleH - h / 2 - 0.08, z: z + cz, ry });
}
/** 매단 문장 배너 — 벽면 +z 기준 */
function addHangingBanner(B, { x = 0, y = 6, z = 0, w = 1.5, h = 3.0, ry = 0 }) {
  B.add('wood', cylG(0.06, 0.06, w + 0.4, 6), { x, y: y + h / 2 + 0.12, z, rz: Math.PI / 2, ry });
  B.add('banner', planeG(w, h, 4, 3), { x, y, z: z + 0.06, ry });
}
/** 화로 받침(불꽃 자체는 Sprite — 조명 리그에서 제어) — 로컬 y 기준 */
function addBrazierGeom(B, { x = 0, y = 0, z = 0, s = 1 }) {
  B.add('trim', cylG(0.26 * s, 0.36 * s, 0.9 * s, 10), { x, y: y + 0.45 * s, z });
  B.add('iron', cylG(0.62 * s, 0.34 * s, 0.42 * s, 12), { x, y: y + 1.08 * s, z });
  B.add('iron', cylG(0.66 * s, 0.66 * s, 0.1 * s, 12), { x, y: y + 1.3 * s, z });
  // 숯/불씨
  B.add('glass', cylG(0.5 * s, 0.4 * s, 0.16 * s, 10), { x, y: y + 1.32 * s, z });
}
/** 발코니/계단 돌출 참호(코벨) 줄 */
function addCorbelRow(B, key, { cx = 0, cz = 0, y, len, yaw = 0, count = 8, w = 0.42, h = 0.5, d = 0.55 }) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (let i = 0; i < count; i++) {
    const lx = -len / 2 + (len / count) * (i + 0.5);
    B.add(key, boxG(w, h, d), { x: cx + lx * c, y, z: cz - lx * s, ry: yaw });
  }
}
/** 박공 지붕 두 경사면(능선 = 로컬 X축) */
function addGableRoof(B, key, { w, d, h, baseY, overhang = 0.55, thick = 0.3, cx = 0, cz = 0 }) {
  const slope = Math.hypot(d / 2, h);
  const ang = Math.atan2(h, d / 2);
  const len = slope + overhang * 2;
  for (const sgn of [1, -1]) {
    B.add(key, boxG(w + overhang * 2, thick, len), {
      x: cx, y: baseY + h / 2 + thick * 0.4, z: cz + sgn * d / 4,
      rx: sgn * ang
    });
  }
  // 용마루 덮개
  B.add(key, boxG(w + overhang * 2 + 0.1, thick * 0.8, 0.5), { x: cx, y: baseY + h + thick * 0.5, z: cz });
}

/* ═════════════════════════════════════════════════════════════════════════════
   4. ③ 모듈 빌더 — 성벽 · 탑 (로컬 좌표계: 외곽면 +Z · 바닥 y=0)
   ═════════════════════════════════════════════════════════════════════════════ */
const WALL_H = GRID.wallHeight, WALL_T = GRID.wallThickness;

function addHoardingLocal(B, { len, y, z }) {
  for (const lx of [-len / 2 + 0.35, 0, len / 2 - 0.35]) {
    B.add('wood', boxG(0.3, 0.32, 1.8), { x: lx, y: y + 0.16, z: z + 0.8 });
    B.add('wood', boxG(0.2, 1.35, 0.2), { x: lx, y: y - 0.58, z: z + 0.42, rx: -0.72 });
  }
  B.add('plank', boxG(len, 0.2, 1.95), { y: y + 0.44, z: z + 0.95 });
  B.add('plank', boxG(len, 1.28, 0.16), { y: y + 1.2, z: z + 1.86 });
  B.add('dark', boxG(len - 0.4, 0.18, 0.1), { y: y + 1.62, z: z + 1.95 });
  for (const lx of [-len / 2 + 0.14, 0, len / 2 - 0.14]) B.add('wood', boxG(0.26, 2.0, 0.26), { x: lx, y: y + 1.34, z: z + 1.86 });
  B.add('wood', boxG(len, 0.22, 0.24), { y: y + 1.82, z: z + 1.86 });
  B.add('roof', boxG(len + 0.25, 0.17, 2.45), { y: y + 2.3, z: z + 0.98, rx: 0.3 });
}

/** ① 성벽 모듈 — 직선 · 부벽 · 화살구멍 · 파손 · 목조회랑 */
function buildWallModule(ctx, o = {}) {
  const { mats, styleId, meta, seed } = ctx;
  const B = createBatch(mats);
  const L = o.length || GRID.module;
  const kind = o.kind || 'straight';
  const broken = kind === 'broken';
  const hoarding = meta.hoarding && !broken;
  if (!broken) {
    B.add('stone', boxG(L, WALL_H, WALL_T), { y: WALL_H / 2 });
    B.add('base', boxG(L, 1.7, WALL_T + 0.7), { y: 0.85, z: 0.1 });
    B.add('trim', boxG(L, 0.34, WALL_T + 0.5), { y: WALL_H - 0.12 });
    B.add('stone', boxG(L, 0.55, 0.5), { y: WALL_H + 0.22, z: WALL_T / 2 - 0.25 });
    addMerlons(B, 'stone', { cz: WALL_T / 2 - 0.25, y: WALL_H + 0.55 + 0.62, len: L, period: 1.6, widthFrac: 0.58, h: 1.25, d: 0.5 });
    B.add('stone', boxG(L, 0.38, 0.34), { y: WALL_H + 0.17, z: -WALL_T / 2 + 0.17 });
  } else {
    B.add('stone', boxG(L, 4.5, WALL_T), { y: 2.25 });
    B.add('base', boxG(L, 1.7, WALL_T + 0.7), { y: 0.85, z: 0.1 });
    B.add('stone', boxG(1.5, 1.9, WALL_T), { x: -1.15, y: 5.4 });
    B.add('stone', boxG(0.9, 1.0, WALL_T), { x: 0.95, y: 4.95 });
    B.add('stone', boxG(0.75, 2.3, WALL_T), { x: 1.6, y: 5.6 });
    B.add('trim', boxG(1.7, 0.3, WALL_T + 3.4), { x: -1.05, y: 6.4 });
    B.add('stone', boxG(0.95, 0.95, 0.5), { x: -1.3, y: 7.02, z: WALL_T / 2 - 0.25 });
    // 무너진 잔해
    const rr = mulberry32((seed ^ 0x51) >>> 0);
    for (let i = 0; i < 7; i++) {
      const s = 0.45 + rr() * 0.55;
      B.add(i % 2 ? 'base' : 'stone', boxG(s, s * 0.7, s), { x: -1.8 + rr() * 3.6, y: s * 0.32, z: WALL_T / 2 + 0.35 + rr() * 1.1, ry: rr() * 3.1, rx: (rr() - 0.5) * 0.5, rz: (rr() - 0.5) * 0.5 });
    }
  }
  const idx = o.index ?? 0;
  const hasButtress = !broken && !meta.hoarding && (kind === 'buttress' || hash2i(idx, 7, seed) > 0.42);
  if (hasButtress) {
    B.add('stone', boxG(1.15, 4.9, 0.9), { y: 2.45, z: WALL_T / 2 + 0.42 });
    B.add('base', boxG(1.4, 1.65, 1.1), { y: 0.82, z: WALL_T / 2 + 0.46 });
    B.add('trim', boxG(1.28, 0.3, 1.02), { y: 5.0, z: WALL_T / 2 + 0.46 });
    B.add('trim', coneG(0.68, 0.8, 4), { y: 5.55, z: WALL_T / 2 + 0.45, ry: Math.PI / 4 });
  }
  const hasSlit = !broken && (kind === 'arrowslit' || hash2i(idx, 3, seed) > 0.34);
  if (hasSlit) {
    const sx = (hash2i(idx, 5, seed) - 0.5) * 1.1;
    addSlit(B, { face: '+z', x: sx, y: 4.05, z: WALL_T / 2, w: 0.26, h: 1.45 });
  }
  if (hoarding) addHoardingLocal(B, { len: L, y: WALL_H, z: WALL_T / 2 });
  const g = B.finalize('wall');
  g.userData.kind = kind;
  return g;
}

/** ② 성벽 모서리 모듈 — L자 코너(두 방향 성벽 연결부) */
function buildWallCorner(ctx) {
  const { mats, meta } = ctx;
  const B = createBatch(mats);
  B.add('stone', boxG(WALL_T, WALL_H, WALL_T), { x: -WALL_T / 2, z: -WALL_T / 2, y: WALL_H / 2 });
  B.add('base', boxG(WALL_T + 0.6, 1.7, WALL_T + 0.6), { x: -WALL_T / 2, z: -WALL_T / 2, y: 0.85 });
  B.add('trim', boxG(WALL_T + 0.5, 0.34, WALL_T + 0.5), { x: -WALL_T / 2, z: -WALL_T / 2, y: WALL_H - 0.12 });
  B.add('stone', boxG(1.5, 0.55, 1.5), { x: -WALL_T / 2 + 0.55, z: -WALL_T / 2 + 0.55, y: WALL_H + 0.22 });
  B.add('stone', boxG(1.0, 1.25, 0.5), { x: -WALL_T / 2 + 0.55, z: -WALL_T / 2 + 1.15, y: WALL_H + 1.17 });
  B.add('stone', boxG(0.5, 1.25, 1.0), { x: -WALL_T / 2 + 1.15, z: -WALL_T / 2 + 0.55, y: WALL_H + 1.17 });
  return B.finalize('wallCorner');
}

/** ③ 원형 탑 — 왕실 고딕(원뿔 슬레이트 지붕 + 금장 첨탑 + 깃발) */
function buildRoundTower(ctx, o = {}) {
  const { mats, meta, styleId } = ctx;
  const r = o.r ?? GRID.towerRadius;
  const h = o.h ?? 15;
  const roofH = o.roofH ?? 6.6;
  const B = createBatch(mats);
  B.add('base', cylG(r + 0.5, r + 0.95, 1.9, 24), { y: 0.95 });
  B.add('stone', cylG(r, r + 0.08, h - 1.9, 24), { y: 1.9 + (h - 1.9) / 2 });
  B.add('trim', cylG(r + 0.16, r + 0.16, 0.32, 24), { y: h * 0.5 });
  B.add('trim', cylG(r + 0.24, r + 0.24, 0.36, 24), { y: h - 1.55 });
  // 코벨 받침 + 돌출 흉벽 링
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU;
    B.add('trim', boxG(0.44, 0.6, 0.66), { x: Math.sin(a) * (r + 0.26), y: h - 0.5, z: Math.cos(a) * (r + 0.26), ry: a });
  }
  B.add('stone', cylG(r + 0.66, r + 0.62, 1.95, 24), { y: h + 0.5 });
  B.add('trim', cylG(r + 0.78, r + 0.78, 0.28, 24), { y: h + 1.5 });
  addRingMerlons(B, 'stone', { r: r + 0.58, y: h + 1.98, count: 20, w: 0.92, h: 0.95, d: 0.5 });
  // 원뿔 슬레이트 지붕
  const eave = r + 0.78;
  B.add('trim', cylG(eave + 0.14, eave + 0.14, 0.22, 24), { y: h + 1.86 });
  B.add('roof', coneG(eave + 0.06, roofH, 24), { y: h + 1.95 + roofH / 2 });
  B.add('gold', sphereG(0.28, 10, 8), { y: h + 1.95 + roofH + 0.12 });
  B.add('gold', cylG(0.05, 0.07, 1.6, 6), { y: h + 1.95 + roofH + 1.0 });
  if (o.flag !== false) addFlag(B, { x: 0, y: h + 1.95 + roofH + 0.55, z: 0, w: o.flagW ?? 1.05, h: o.flagH ?? 1.75, poleH: 1.9, ry: o.flagYaw ?? 0.15, dir: 1 });
  // 창 — 원형 둘레 방사
  const wins = o.windows ?? [0.15, 1.35, -1.05];
  wins.forEach((a, i) => {
    const wy = h * (0.58 + (i % 2) * 0.16);
    addRadialSlit(B, { r, a, y: wy, w: 0.3, h: 1.5 });
  });
  if (o.lancet) {
    const a = o.lancet.a ?? 0.3;
    const wy = o.lancet.y ?? h * 0.68;
    addRadialLancet(B, { r, a, y: wy, w: 1.05, h: 2.4 });
  }
  if (o.banner) {
    const a = o.banner.a ?? 0.0;
    addRadialBanner(B, { r, a, y: o.banner.y ?? h - 3.6, w: o.banner.w ?? 1.3, h: o.banner.h ?? 3.2 });
  }
  return B.finalize('roundTower');
}
function addRadialSlit(B, { r, a, y, w = 0.3, h = 1.5 }) {
  B.add('dark', boxG(w, h, 0.18), { x: Math.sin(a) * (r + 0.02), y, z: Math.cos(a) * (r + 0.02), ry: a });
  for (const sgn of [-1, 1]) {
    B.add('trim', boxG(w + 0.42, 0.2, 0.34), { x: Math.sin(a) * (r + 0.06), y: y + sgn * (h / 2 + 0.12), z: Math.cos(a) * (r + 0.06), ry: a });
  }
}
function addRadialLancet(B, { r, a, y, w = 1.0, h = 2.4 }) {
  const px = Math.sin(a) * (r + 0.03), pz = Math.cos(a) * (r + 0.03);
  B.add('glass', boxG(w, h, 0.16), { x: px, y, z: pz, ry: a });
  B.add('dark', boxG(0.07, h, 0.14), { x: Math.sin(a) * (r + 0.1), y, z: Math.cos(a) * (r + 0.1), ry: a });
  for (const sgn of [-1, 1]) {
    const sa = a + sgn * (w / 2 + 0.12) / r;
    B.add('trim', boxG(0.2, h + 0.4, 0.36), { x: Math.sin(sa) * (r + 0.06), y, z: Math.cos(sa) * (r + 0.06), ry: a });
  }
  B.add('trim', boxG(w + 0.5, 0.22, 0.42), { x: px, y: y - h / 2 - 0.11, z: pz, ry: a });
  B.add('trim', boxG(w + 0.46, 0.24, 0.4), { x: px, y: y + h / 2 + 0.14, z: pz, ry: a });
}
function addRadialBanner(B, { r, a, y, w = 1.3, h = 3.2 }) {
  const px = Math.sin(a) * (r + 0.16), pz = Math.cos(a) * (r + 0.16);
  B.add('wood', cylG(0.05, 0.05, w + 0.3, 6), { x: px, y: y + h / 2 + 0.1, z: pz, ry: a, rz: Math.PI / 2 });
  B.add('banner', planeG(w, h, 3, 3), { x: px, y, z: pz, ry: a });
}

/** ④ 사각 탑 — 북부 철벽(흉벽+화로) / 변경(목조 회랑+기와 피라미드 지붕) */
function buildSquareTower(ctx, o = {}) {
  const { mats, meta, styleId } = ctx;
  const w = o.w ?? 7.6, d = o.d ?? 7.6, h = o.h ?? 15;
  const B = createBatch(mats);
  const frontierGallery = meta.hoarding; // 변경 양식: 탑 상부 목조 회랑 + 기와 지붕
  const roofKind = o.roof || (frontierGallery ? 'pyramid' : 'crenel');
  const bodyH = frontierGallery ? h - 2.4 : h;
  B.add('base', boxG(w + 1.1, 1.9, d + 1.1), { y: 0.95 });
  B.add('stone', boxG(w, bodyH - 1.9, d), { y: 1.9 + (bodyH - 1.9) / 2 });
  // 모서리 기둥(쿼인)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    B.add('trim', boxG(0.95, bodyH - 1.9, 0.95), { x: sx * (w / 2 - 0.06), z: sz * (d / 2 - 0.06), y: 1.9 + (bodyH - 1.9) / 2 });
  }
  B.add('trim', boxG(w + 0.44, 0.32, d + 0.44), { y: bodyH - 1.5 });
  B.add('trim', boxG(w + 0.3, 0.24, d + 0.3), { y: bodyH * 0.52 });
  if (frontierGallery) {
    // 목조 회랑 갤러리
    const gw = w + 1.6, gd = d + 1.6;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      B.add('wood', boxG(0.34, 2.3, 0.34), { x: sx * (gw / 2 - 0.17), z: sz * (gd / 2 - 0.17), y: bodyH + 0.9 });
    }
    B.add('plank', boxG(gw, 1.65, gd), { y: bodyH + 0.72 });
    B.add('wood', boxG(gw + 0.2, 0.26, gd + 0.2), { y: bodyH + 1.62 });
    B.add('wood', boxG(gw + 0.16, 0.26, gd + 0.16), { y: bodyH - 0.12 });
    // 회랑 소총안(어두운 슬릿)
    for (const sx of [-1, 1]) {
      B.add('dark', boxG(0.2, 0.6, 1.3), { x: sx * (gw / 2 + 0.01), y: bodyH + 0.95, z: 0 });
      B.add('dark', boxG(1.3, 0.6, 0.2), { x: 0, y: bodyH + 0.95, z: sx * (gd / 2 + 0.01) });
    }
    if (roofKind === 'pyramid') {
      const roofH = o.roofH ?? 4.9;
      const half = (w + 1.8) / 2;
      B.add('trim', boxG(gw + 0.3, 0.24, gd + 0.3), { y: bodyH + 1.85 });
      B.add('roof', coneG(half * Math.SQRT2, roofH, 4), { y: bodyH + 1.95 + roofH / 2, ry: Math.PI / 4 });
      B.add('gold', sphereG(0.2, 8, 6), { y: bodyH + 1.95 + roofH + 0.05 });
      B.add('gold', cylG(0.04, 0.055, 1.3, 6), { y: bodyH + 1.95 + roofH + 0.72 });
    }
  } else {
    // 코벨 줄 + 돌출 흉벽 링
    B.add('trim', boxG(w + 1.0, 0.36, d + 1.0), { y: h - 0.82 });
    addCorbelRow(B, 'trim', { cz: d / 2 + 0.22, y: h - 1.22, len: w + 0.4, yaw: 0, count: Math.round(w / 0.95), d: 0.5 });
    addCorbelRow(B, 'trim', { cz: -(d / 2 + 0.22), y: h - 1.22, len: w + 0.4, yaw: Math.PI, count: Math.round(w / 0.95), d: 0.5 });
    addCorbelRow(B, 'trim', { cx: w / 2 + 0.22, y: h - 1.22, len: d + 0.4, yaw: Math.PI / 2, count: Math.round(d / 0.95), d: 0.5 });
    addCorbelRow(B, 'trim', { cx: -(w / 2 + 0.22), y: h - 1.22, len: d + 0.4, yaw: -Math.PI / 2, count: Math.round(d / 0.95), d: 0.5 });
    const pw = w + 1.0, pd = d + 1.0, pt = 0.58, ph = 1.9;
    B.add('stone', boxG(pw, ph, pt), { y: h + 0.98, z: pd / 2 - pt / 2 });
    B.add('stone', boxG(pw, ph, pt), { y: h + 0.98, z: -(pd / 2 - pt / 2) });
    B.add('stone', boxG(pt, ph, pd - pt * 2), { x: pw / 2 - pt / 2, y: h + 0.98 });
    B.add('stone', boxG(pt, ph, pd - pt * 2), { x: -(pw / 2 - pt / 2), y: h + 0.98 });
    addMerlons(B, 'stone', { cz: pd / 2 - pt / 2, y: h + ph + 0.44, len: pw, period: 1.55, widthFrac: 0.58, h: 0.95, d: pt });
    addMerlons(B, 'stone', { cz: -(pd / 2 - pt / 2), y: h + ph + 0.44, len: pw, period: 1.55, widthFrac: 0.58, h: 0.95, d: pt });
    addMerlons(B, 'stone', { cx: pw / 2 - pt / 2, y: h + ph + 0.44, len: pd - pt * 2, yaw: Math.PI / 2, period: 1.55, widthFrac: 0.58, h: 0.95, d: pt });
    addMerlons(B, 'stone', { cx: -(pw / 2 - pt / 2), y: h + ph + 0.44, len: pd - pt * 2, yaw: Math.PI / 2, period: 1.55, widthFrac: 0.58, h: 0.95, d: pt });
    // 내부 통행로 바닥
    B.add('base', boxG(w - 1.0, 0.22, d - 1.0), { y: h + 0.28 });
    if (roofKind === 'hip' || roofKind === 'slate') {
      const roofH = o.roofH ?? 4.4;
      const half = (w - 0.6) / 2;
      B.add('roof', coneG(half * Math.SQRT2, roofH, 4), { y: h + 0.6 + roofH / 2, ry: Math.PI / 4 });
    }
    // 화로(북부 철벽) — 탑 상단 앞·뒤 중앙
    if (o.brazier || meta.brazierTop) {
      addBrazierGeom(B, { x: 0, y: h + 1.5, z: d / 2 - 1.05, s: 1.0 });
      addBrazierGeom(B, { x: 0, y: h + 1.5, z: -(d / 2 - 1.05), s: 1.0 });
    }
    if (o.flag) addFlag(B, { x: 0, y: h + 1.4, z: -d / 2 + 0.7, w: 1.0, h: 1.6, poleH: 3.0, ry: 0.1 });
  }
  // 창 — 4면 슬릿
  const slitY = [h * 0.42, h * 0.62];
  slitY.forEach((y, i) => {
    addSlit(B, { face: '+z', x: (i ? -1 : 1) * w * 0.22, y, z: d / 2, w: 0.3, h: 1.5 });
    addSlit(B, { face: '-z', x: (i ? 1 : -1) * w * 0.22, y, z: -d / 2, w: 0.3, h: 1.5 });
    addSlit(B, { face: '+x', x: w / 2, z: (i ? 1 : -1) * d * 0.22, y, w: 0.3, h: 1.5 });
    addSlit(B, { face: '-x', x: -w / 2, z: (i ? -1 : 1) * d * 0.22, y, w: 0.3, h: 1.5 });
  });
  if (o.lancet) {
    addLancet(B, { face: '+z', x: 0, y: h * 0.55, z: d / 2, w: 1.05, h: 2.5 });
  }
  return B.finalize('squareTower');
}

/** ⑤ 코벨 포탑(Bartizan) — 사각 탑 모서리에 매단 돌출 소탑 */
function buildBartizan(ctx, o = {}) {
  const { mats } = ctx;
  const r = o.r ?? 1.45, h = o.h ?? 5.2;
  const B = createBatch(mats);
  B.add('trim', coneG(r + 0.12, 1.4, 12), { y: -0.7, rx: Math.PI });
  B.add('stone', cylG(r, r, h, 12), { y: h / 2 });
  B.add('trim', cylG(r + 0.14, r + 0.14, 0.24, 12), { y: h - 0.3 });
  addRingMerlons(B, 'stone', { r: r - 0.02, y: h + 0.32, count: 8, w: 0.62, h: 0.6, d: 0.34 });
  B.add('roof', coneG(r + 0.1, o.roofH ?? 2.9, 12), { y: h + 0.5 + (o.roofH ?? 2.9) / 2 });
  if (o.windows !== false) addRadialSlit(B, { r, a: o.a ?? 0, y: h * 0.56, w: 0.24, h: 1.1 });
  return B.finalize('bartizan');
}

/* ═════════════════════════════════════════════════════════════════════════════
   5. ⑥ 가동식 성문 모듈 — 쌍탑 성문 · 여닫이 문짝 · 승강 쇠살문 · 쇠사슬 도개교
   ═════════════════════════════════════════════════════════════════════════════ */
const GATE = CASTLE_STANDARD.gate;

/** 삼각 박공 벽체(Z축 두께) — 성당/예배당 정면 */
function triangleWallG(baseW, h, thick) {
  const sh = new THREE.Shape();
  sh.moveTo(-baseW / 2, 0); sh.lineTo(baseW / 2, 0); sh.lineTo(0, h); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false });
  g.translate(0, 0, -thick / 2);
  return g;
}
/** 박공 지붕(능선 = 로컬 Z축) */
function addGableRoofZ(B, key, { len, d, h, baseY, cx = 0, cz = 0, overhang = 0.55, thick = 0.3 }) {
  const slope = Math.hypot(d / 2, h);
  const ang = Math.atan2(h, d / 2);
  const L = slope + overhang * 2;
  for (const sgn of [1, -1]) {
    B.add(key, boxG(L, thick, len + overhang * 2), { x: cx + sgn * d / 4, y: baseY + h / 2 + thick * 0.4, z: cz, rz: -sgn * ang });
  }
  B.add(key, boxG(0.5, thick * 0.8, len + overhang * 2 + 0.1), { x: cx, y: baseY + h + thick * 0.5, z: cz });
}

function buildGatehouse(ctx, o = {}) {
  const { mats, meta, styleId } = ctx;
  const B = createBatch(mats);
  const GW = 12, GH = 12.6, GD = 6.4;
  const gateW = GRID.gateWidth, springY = 4.4, holeTop = springY + gateW / 2;
  // 아치 통로가 뚫린 성문 몸체
  B.add('stone', archBlockG(GW, GH, GD, gateW, springY), { y: 0 });
  // 통로 바닥 조약돌
  B.add('cobble', boxG(gateW + 0.4, 0.26, GD + 0.6), { y: 0.13 });
  // 아치 보강 돌(앞뒤)
  for (const zs of [1, -1]) {
    B.add('trim', torusArcG(gateW / 2 + 0.34, 0.34, Math.PI, 8, 20), { y: springY, z: zs * (GD / 2 + 0.04), rx: 0, ry: zs > 0 ? 0 : Math.PI });
    for (const sx of [-1, 1]) {
      B.add('trim', boxG(0.52, springY, 0.5), { x: sx * (gateW / 2 + 0.3), y: springY / 2, z: zs * (GD / 2 + 0.02) });
      B.add('base', boxG(0.78, 1.3, 0.7), { x: sx * (gateW / 2 + 0.32), y: 0.65, z: zs * (GD / 2 + 0.02) });
    }
    // 문 양옆 부벽 기둥
    for (const sx of [-1, 1]) B.add('stone', boxG(0.95, GH - 1.2, 0.8), { x: sx * (GW / 2 - 0.15), y: (GH - 1.2) / 2, z: zs * (GD / 2 + 0.12) });
  }
  // 상단 처마 · 코벨 참호 · 흉벽
  B.add('trim', boxG(GW + 0.8, 0.42, GD + 0.8), { y: GH + 0.15 });
  addCorbelRow(B, 'trim', { cz: GD / 2 + 0.36, y: GH - 0.42, len: GW, yaw: 0, count: 13, w: 0.44, h: 0.55, d: 0.6 });
  addCorbelRow(B, 'trim', { cz: -(GD / 2 + 0.36), y: GH - 0.42, len: GW, yaw: Math.PI, count: 13, w: 0.44, h: 0.55, d: 0.6 });
  B.add('stone', boxG(GW + 0.7, 0.58, 0.52), { y: GH + 0.62, z: GD / 2 - 0.2 });
  B.add('stone', boxG(GW + 0.7, 0.58, 0.52), { y: GH + 0.62, z: -(GD / 2 - 0.2) });
  B.add('stone', boxG(0.52, 0.58, GD - 0.9), { x: GW / 2 + 0.1, y: GH + 0.62 });
  B.add('stone', boxG(0.52, 0.58, GD - 0.9), { x: -(GW / 2 + 0.1), y: GH + 0.62 });
  addMerlons(B, 'stone', { cz: GD / 2 - 0.2, y: GH + 1.56, len: GW + 0.7, period: 1.55, widthFrac: 0.58, h: 1.25, d: 0.52 });
  addMerlons(B, 'stone', { cz: -(GD / 2 - 0.2), y: GH + 1.56, len: GW + 0.7, period: 1.55, widthFrac: 0.58, h: 1.25, d: 0.52 });
  addMerlons(B, 'stone', { cx: GW / 2 + 0.1, y: GH + 1.56, len: GD - 1.3, yaw: Math.PI / 2, period: 1.55, widthFrac: 0.58, h: 1.25, d: 0.52 });
  addMerlons(B, 'stone', { cx: -(GW / 2 + 0.1), y: GH + 1.56, len: GD - 1.3, yaw: Math.PI / 2, period: 1.55, widthFrac: 0.58, h: 1.25, d: 0.52 });
  B.add('base', boxG(GW - 1.4, 0.24, GD - 1.3), { y: GH + 0.46 });
  // 정면 창 · 방패 · 현수 깃발
  addLancet(B, { face: '+z', x: -1.5, y: 10.1, z: GD / 2, w: 0.9, h: 2.1 });
  addLancet(B, { face: '+z', x: 1.5, y: 10.1, z: GD / 2, w: 0.9, h: 2.1 });
  addSlit(B, { face: '+z', x: 0, y: 8.1, z: GD / 2, w: 0.28, h: 1.3 });
  addHangingBanner(B, { x: -4.1, y: 8.5, z: GD / 2 + 0.08, w: 1.5, h: 3.2 });
  addHangingBanner(B, { x: 4.1, y: 8.5, z: GD / 2 + 0.08, w: 1.5, h: 3.2 });
  // 방패 문장
  for (const sx of [-1, 1]) {
    B.add('iron', boxG(1.05, 1.25, 0.14), { x: sx * 2.25, y: 9.3, z: GD / 2 + 0.08 });
    B.add('gold', boxG(0.72, 0.22, 0.12), { x: sx * 2.25, y: 9.45, z: GD / 2 + 0.17 });
    B.add('gold', boxG(0.22, 0.72, 0.12), { x: sx * 2.25, y: 9.3, z: GD / 2 + 0.17 });
  }
  // 뒷면(안뜰) 창
  addLancet(B, { face: '-z', x: 0, y: 9.3, z: -GD / 2, w: 1.0, h: 2.2 });
  // 안뜰 쪽 계단은 addStairs 모듈로 별도 배치(성벽 통행로 상승)
  // 좌우 협탑
  const towerX = 6.95, towerZ = 0.3;
  if (meta.towerShape === 'round') {
    const tw = buildRoundTower(ctx, { r: 3.2, h: 15.6, roofH: 6.4, windows: [0.05, -0.5], flagYaw: 0.1 });
    placeModule(B, tw, -towerX, 0, towerZ);
    const tw2 = buildRoundTower(ctx, { r: 3.2, h: 15.6, roofH: 6.4, windows: [-0.05, 0.5], flagYaw: -0.1 });
    placeModule(B, tw2, towerX, 0, towerZ);
  } else if (meta.hoarding) {
    const tw = buildSquareTower(ctx, { w: 6.2, d: 6.6, h: 15.4, roof: 'pyramid', roofH: 4.9, lancet: false });
    placeModule(B, tw, -towerX, 0, towerZ);
    const tw2 = buildSquareTower(ctx, { w: 6.2, d: 6.6, h: 15.4, roof: 'pyramid', roofH: 4.9, lancet: false });
    placeModule(B, tw2, towerX, 0, towerZ);
  } else {
    const tw = buildSquareTower(ctx, { w: 6.2, d: 6.6, h: 16.4, roof: 'crenel', brazier: true });
    placeModule(B, tw, -towerX, 0, towerZ);
    const tw2 = buildSquareTower(ctx, { w: 6.2, d: 6.6, h: 16.4, roof: 'crenel', brazier: true });
    placeModule(B, tw2, towerX, 0, towerZ);
  }
  const group = B.finalize('gatehouse');
  group.userData.tris = group.userData.tris;

  /* ── 가동부 ① 여닫이 이중 문짝 ── */
  const leafGeo = (side) => {
    const LB = createBatch(mats, 'gateDoor');
    const s = side === 'L' ? 1 : -1;
    LB.add('plank', boxG(2.16, 4.35, 0.22), { x: s * 1.09, y: 2.175 });
    for (let i = 0; i < 3; i++) LB.add('iron', boxG(2.2, 0.17, 0.27), { x: s * 1.09, y: 0.75 + i * 1.42 });
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) LB.add('iron', boxG(0.12, 0.12, 0.3), { x: s * (0.35 + i * 0.5), y: 1.2 + j * 1.6 });
    LB.add('gold', torusArcG(0.16, 0.045, Math.PI * 2, 6, 12), { x: s * 1.82, y: 2.05, z: 0.16 });
    return LB.finalize('gateDoor');
  };
  const doorL = new THREE.Group(); doorL.name = 'GateDoorL'; doorL.add(leafGeo('L'));
  const doorR = new THREE.Group(); doorR.name = 'GateDoorR'; doorR.add(leafGeo('R'));
  doorL.position.set(-2.18, 0.2, -0.95); doorR.position.set(2.18, 0.2, -0.95);
  group.add(doorL); group.add(doorR);

  /* ── 가동부 ② 승강 쇠살문(Portcullis) ── */
  const PB = createBatch(mats, 'portcullis');
  for (let i = 0; i < 7; i++) {
    const bx = -1.95 + i * 0.65;
    PB.add('iron', boxG(0.15, 6.3, 0.15), { x: bx, y: 3.15 });
    PB.add('iron', coneG(0.13, 0.4, 4), { x: bx, y: -0.2, rx: Math.PI });
  }
  for (let j = 0; j < 5; j++) PB.add('iron', boxG(4.35, 0.15, 0.14), { y: 0.65 + j * 1.28 });
  PB.add('iron', boxG(4.5, 0.24, 0.24), { y: 6.3 });
  const portcullis = PB.finalize('portcullis');
  portcullis.position.set(0, 0.14, 2.15);
  group.add(portcullis);

  /* ── 가동부 ③ 쇠사슬 도개교(Drawbridge) ── */
  const L = GATE.bridgeLength;
  const DB = createBatch(mats, 'drawbridge');
  DB.add('plank', boxG(4.6, 0.3, L), { y: -0.15, z: L / 2 });
  for (const sx of [-1, 1]) DB.add('wood', boxG(0.32, 0.5, L), { x: sx * 2.32, y: -0.02, z: L / 2 });
  for (let i = 0; i < 5; i++) DB.add('iron', boxG(4.72, 0.1, 0.32), { y: 0.03, z: 1.1 + i * 2.3 });
  DB.add('iron', boxG(4.82, 0.36, 0.28), { y: -0.12, z: L - 0.18 });
  DB.add('iron', cylG(0.17, 0.17, 5.0, 8), { y: 0, z: 0.05, rz: Math.PI / 2 });
  for (const sx of [-1, 1]) DB.add('iron', torusArcG(0.2, 0.055, Math.PI * 2, 6, 12), { x: sx * 1.95, y: 0.12, z: L - 0.45 });
  const bridge = DB.finalize('drawbridge');
  bridge.position.set(0, 0.34, 2.9);
  group.add(bridge);

  /* ── 쇠사슬 2줄 ── */
  const chainGeo = cylG(GATE.chainRadius, GATE.chainRadius, 1, 6);
  chainGeo.translate(0, 0.5, 0);
  const chains = [-1, 1].map((sx) => {
    const m = new THREE.Mesh(chainGeo.clone(), mats.iron);
    m.name = 'GateChain' + (sx < 0 ? 'L' : 'R');
    m.castShadow = true; m.receiveShadow = true;
    m.userData.isChain = true;
    group.add(m);
    return m;
  });
  chainGeo.dispose();
  const _anchor = new THREE.Vector3(), _tip = new THREE.Vector3(), _dir = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  const _q = new THREE.Quaternion();
  const CHAIN_ANCHOR = { x: 2.0, y: 12.05, z: GD / 2 + 0.12 };
  const TIP_L = L - 0.45;

  const gate = {
    t: 1, target: 1, callCount: 0,
    group, doorL, doorR, portcullis, bridge, chains,
    doorAngle: 0, portcullisLiftMeters: 0, bridgeAngle: 0,
    phases: { eb: 1, ep: 1, ed: 1 },
    apply(t) {
      const tt = clamp(t, 0, 1);
      const ph = GATE.phases;
      const eb = smoothstep01(clamp((tt - ph.bridge[0]) / (ph.bridge[1] - ph.bridge[0]), 0, 1));
      const ep = smoothstep01(clamp((tt - ph.portcullis[0]) / (ph.portcullis[1] - ph.portcullis[0]), 0, 1));
      const ed = smoothstep01(clamp((tt - ph.doors[0]) / (ph.doors[1] - ph.doors[0]), 0, 1));
      gate.t = tt;
      gate.phases = { eb, ep, ed };
      gate.doorAngle = GATE.doorOpenAngle * ed;
      gate.portcullisLiftMeters = GATE.portcullisLiftMeters * ep;
      gate.bridgeAngle = -GATE.bridgeRaiseAngle * (1 - eb);
      doorL.rotation.y = gate.doorAngle;
      doorR.rotation.y = -gate.doorAngle;
      portcullis.position.y = 0.14 + gate.portcullisLiftMeters;
      bridge.rotation.x = gate.bridgeAngle;
      // 쇠사슬: 성문 상단 고정점 ↔ 도개교 끝 고리 (로컬 좌표)
      const th = GATE.bridgeRaiseAngle * (1 - eb);
      const tipY = 0.34 + TIP_L * Math.sin(th);
      const tipZ = 2.9 + TIP_L * Math.cos(th);
      chains.forEach((m, i) => {
        const sx = i === 0 ? -1 : 1;
        _anchor.set(sx * CHAIN_ANCHOR.x, CHAIN_ANCHOR.y, CHAIN_ANCHOR.z);
        _tip.set(sx * 1.95, tipY + 0.1, tipZ);
        _dir.subVectors(_tip, _anchor);
        const len = Math.max(0.05, _dir.length());
        m.position.copy(_anchor);
        m.quaternion.copy(_q.setFromUnitVectors(_up, _dir.normalize()));
        m.scale.set(1, len, 1);
      });
      gate.callCount += 1;
      return gate;
    },
    setTarget(t, immediate = false) {
      gate.target = clamp(t, 0, 1);
      if (immediate) gate.apply(gate.target);
      return gate;
    },
    update(dt, speed = GATE.animSpeed) {
      const step = clamp(dt, 0, 0.1) * speed;
      if (gate.t < gate.target) gate.t = Math.min(gate.target, gate.t + step);
      else if (gate.t > gate.target) gate.t = Math.max(gate.target, gate.t - step);
      gate.apply(gate.t);
      return gate;
    },
    getState() {
      return {
        t: gate.t, target: gate.target, phases: { ...gate.phases },
        doorAngle: gate.doorAngle, portcullisLift: gate.portcullisLiftMeters, bridgeAngle: gate.bridgeAngle,
        doorsClosed: gate.doorAngle <= 0.02, portcullisDown: gate.portcullisLiftMeters <= 0.05,
        bridgeRaised: gate.bridgeAngle <= -GATE.bridgeRaiseAngle + 0.05,
        closed: gate.t <= 0.02, open: gate.t >= 0.98,
        passable: gate.t >= GATE.passableT,
        colliderBlocking: gate.t < GATE.passableT
      };
    }
  };
  gate.apply(o.initialT ?? 1);
  gate.target = gate.t;
  return { group, gate, dims: { width: GW, height: GH, depth: GD, gateWidth: gateW, archTop: holeTop } };
}

/* ═════════════════════════════════════════════════════════════════════════════
   6. ⑦ 교회·대성당(장미창 스테인드글라스) · ⑧ 병사 막사 · ⑨ 본성(Keep)
   ═════════════════════════════════════════════════════════════════════════════ */
function addRoseWindow(B, { x = 0, y = 9, z = 0, r = 2.25 }) {
  const disc = new THREE.CircleGeometry(r, 40);
  // 정면 박공 벽면(로컬 z)과 겹치지 않도록 스테인드글라스 원반을 0.16m 앞에 띄운다(z-fighting 방지)
  B.add('rose', disc, { x, y, z: z + 0.17 });
  B.add('trim', torusArcG(r + 0.2, 0.28, TAU, 8, 36), { x, y, z: z + 0.24 });
  B.add('trim', torusArcG(r + 0.62, 0.16, TAU, 6, 36), { x, y, z: z + 0.2 });
  // 방사상 돌 살대
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + Math.PI / 8;
    B.add('trim', boxG(0.12, r * 2 + 0.36, 0.2), { x, y, z: z + 0.27, rz: a });
  }
  // 창대
  B.add('trim', boxG(r * 2 + 1.6, 0.34, 0.7), { x, y: y - r - 0.42, z: z + 0.32 });
}

/** ⑦ 교회/대성당 — 양식별 형태 + 장미창(로컬 정면 +z) */
function buildChurch(ctx) {
  const { mats, styleId } = ctx;
  const B = createBatch(mats);
  let rose = { x: 0, y: 9.4, z: 7.2, r: 2.25 };
  if (styleId === 'royal') {
    // ── 왕실 고딕 대성당 ──
    B.add('trim', boxG(12.6, 0.9, 20.6), { y: 0.45, z: -1 });
    B.add('stone', boxG(8.4, 9.0, 16), { y: 5.4, z: -1 });
    B.add('trim', boxG(8.9, 0.4, 16.5), { y: 9.85, z: -1 });
    // 정면 박공 벽
    B.add('stone', triangleWallG(8.4, 6.1, 0.95), { y: 9.9, z: 6.65 });
    B.add('trim', boxG(0.5, 6.3, 1.25), { x: -4.2, y: 12.9, z: 6.65 });
    B.add('trim', boxG(0.5, 6.3, 1.25), { x: 4.2, y: 12.9, z: 6.65 });
    // 네이브 지붕(능선 Z)
    addGableRoofZ(B, 'roof', { len: 16, d: 8.9, h: 5.4, baseY: 9.95, cz: -1, overhang: 0.55, thick: 0.3 });
    // 정면 포탈(뾰족 아치 + 나무 문 + 박공 덮개)
    B.add('plank', boxG(2.5, 3.5, 0.24), { y: 2.9, z: 7.08 });
    B.add('iron', boxG(0.12, 3.5, 0.3), { y: 2.9, z: 7.12 });
    B.add('trim', torusArcG(1.5, 0.3, Math.PI, 8, 18), { y: 4.6, z: 7.14 });
    for (const sx of [-1, 1]) B.add('trim', boxG(0.55, 3.7, 0.55), { x: sx * 1.5, y: 2.75, z: 7.12 });
    B.add('trim', triangleWallG(3.9, 1.5, 0.5), { y: 5.9, z: 7.16 });
    // 장미창 + 주변 뾰족 창
    rose = { x: 0, y: 9.55, z: 7.12, r: 2.25 };
    addRoseWindow(B, { x: 0, y: 9.55, z: 7.05, r: 2.25 });
    addLancet(B, { face: '+z', x: -2.7, y: 5.6, z: 7.08, w: 1.05, h: 3.2 });
    addLancet(B, { face: '+z', x: 2.7, y: 5.6, z: 7.08, w: 1.05, h: 3.2 });
    addLancet(B, { face: '+z', x: 0, y: 13.5, z: 7.08, w: 0.85, h: 2.1 });
    // 측면 부벽·플라잉 버트레스·스테인드글라스 창
    for (const sx of [-1, 1]) {
      for (const z of [-7.5, -4.5, -1.5, 1.5, 4.5]) {
        B.add('base', boxG(1.5, 1.9, 1.5), { x: sx * 4.85, y: 0.95, z });
        B.add('stone', boxG(1.1, 9.4, 1.1), { x: sx * 4.8, y: 5.9, z });
        B.add('trim', boxG(1.35, 0.34, 1.35), { x: sx * 4.8, y: 7.3, z });
        B.add('trim', coneG(0.76, 2.9, 4), { x: sx * 4.8, y: 12.1, z, ry: Math.PI / 4 });
      }
      for (const z of [-6.0, -3.0, 0.0, 3.0]) {
        addLancet(B, { face: sx > 0 ? '+x' : '-x', x: sx * 4.2, y: 5.7, z, w: 1.4, h: 4.4, glassKey: 'stained' });
        B.add('stone', boxG(1.7, 0.42, 0.55), { x: sx * 4.55, y: 10.95, z, rz: sx * -0.8 });
      }
    }
    // 교차부 종탑 + 8각 첨탑
    B.add('stone', boxG(4.6, 9.5, 4.6), { y: 14.65, z: -5.5 });
    B.add('trim', boxG(5.0, 0.42, 5.0), { y: 13.2, z: -5.5 });
    B.add('trim', boxG(5.3, 0.5, 5.3), { y: 19.2, z: -5.5 });
    for (const f of ['+z', '-z', '+x', '-x']) {
      const o = f === '+z' ? { x: 0, z: -3.2 } : f === '-z' ? { x: 0, z: -7.8 } : f === '+x' ? { x: 2.3, z: -5.5 } : { x: -2.3, z: -5.5 };
      addLancet(B, { face: f, x: o.x, y: 16.6, z: o.z, w: 1.25, h: 3.2, glassKey: 'stained' });
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      B.add('trim', coneG(0.52, 2.4, 4), { x: sx * 2.05, y: 20.5, z: -5.5 + sz * 2.05, ry: Math.PI / 4 });
    }
    B.add('roof', coneG(3.3, 11.2, 8), { y: 19.45 + 5.6, z: -5.5 });
    B.add('gold', sphereG(0.26, 8, 6), { y: 30.85, z: -5.5 });
    B.add('gold', cylG(0.06, 0.06, 2.1, 6), { y: 31.8, z: -5.5 });
    B.add('gold', boxG(0.95, 0.14, 0.14), { y: 32.25, z: -5.5 });
    // 정면 모서리 피나클
    for (const sx of [-1, 1]) B.add('trim', coneG(0.58, 3.0, 4), { x: sx * 4.15, y: 11.5, z: 6.9, ry: Math.PI / 4 });
  } else if (styleId === 'ironclad') {
    // ── 북부 화강암 예배당 ──
    B.add('trim', boxG(9.4, 0.8, 14.2), { y: 0.4, z: -1 });
    B.add('stone', boxG(7.4, 7.4, 11), { y: 4.5, z: -2.5 });
    B.add('trim', boxG(7.9, 0.36, 11.5), { y: 8.25, z: -2.5 });
    addGableRoofZ(B, 'roof', { len: 11, d: 7.9, h: 3.6, baseY: 8.3, cz: -2.5, overhang: 0.5, thick: 0.3 });
    B.add('stone', triangleWallG(7.4, 3.3, 0.7), { y: 8.3, z: 3.05 });
    for (const sx of [-1, 1]) {
      for (const z of [-6.2, -3.0, 0.2]) {
        B.add('base', boxG(1.4, 1.8, 1.4), { x: sx * 4.25, y: 0.9, z });
        B.add('stone', boxG(1.0, 7.8, 1.0), { x: sx * 4.2, y: 4.7, z });
        B.add('trim', coneG(0.68, 2.4, 4), { x: sx * 4.2, y: 9.6, z, ry: Math.PI / 4 });
      }
      for (const z of [-4.6, -1.4, 1.4]) addLancet(B, { face: sx > 0 ? '+x' : '-x', x: sx * 3.7, y: 4.7, z, w: 1.1, h: 3.2, glassKey: 'glass' });
    }
    // 정면 종탑
    B.add('base', boxG(4.6, 1.5, 4.6), { y: 0.75, z: 4.1 });
    B.add('stone', boxG(3.9, 12.4, 3.9), { y: 6.2, z: 4.1 });
    B.add('trim', boxG(4.3, 0.35, 4.3), { y: 8.9, z: 4.1 });
    B.add('trim', boxG(4.5, 0.38, 4.5), { y: 12.4, z: 4.1 });
    addMerlons(B, 'stone', { cz: 4.1 + 1.68, y: 12.95, len: 4.3, period: 1.45, widthFrac: 0.56, h: 0.8, d: 0.48 });
    addMerlons(B, 'stone', { cz: 4.1 - 1.68, y: 12.95, len: 4.3, period: 1.45, widthFrac: 0.56, h: 0.8, d: 0.48 });
    addMerlons(B, 'stone', { cx: 2.0, cz: 4.1, y: 12.95, len: 3.0, yaw: Math.PI / 2, period: 1.45, widthFrac: 0.56, h: 0.8, d: 0.48 });
    addMerlons(B, 'stone', { cx: -2.0, cz: 4.1, y: 12.95, len: 3.0, yaw: Math.PI / 2, period: 1.45, widthFrac: 0.56, h: 0.8, d: 0.48 });
    B.add('roof', coneG(3.1, 4.4, 4), { y: 12.7 + 2.2, z: 4.1, ry: Math.PI / 4 });
    B.add('gold', cylG(0.06, 0.06, 1.6, 6), { y: 17.5, z: 4.1 });
    B.add('gold', boxG(0.8, 0.12, 0.12), { y: 17.75, z: 4.1 });
    rose = { x: 0, y: 9.9, z: 6.06, r: 1.25 };
    addRoseWindow(B, { x: 0, y: 9.9, z: 6.0, r: 1.25 });
    B.add('plank', boxG(2.3, 3.3, 0.24), { y: 2.65, z: 6.08 });
    B.add('trim', torusArcG(1.3, 0.28, Math.PI, 8, 16), { y: 4.3, z: 6.12 });
    for (const sx of [-1, 1]) B.add('trim', boxG(0.5, 3.4, 0.5), { x: sx * 1.3, y: 2.6, z: 6.1 });
    addLancet(B, { face: '+z', x: -1.0, y: 11.4, z: 6.05, w: 0.7, h: 1.5, glassKey: 'dark', frame: false });
    addLancet(B, { face: '+z', x: 1.0, y: 11.4, z: 6.05, w: 0.7, h: 1.5, glassKey: 'dark', frame: false });
  } else {
    // ── 변경 적벽돌 예배당 + 목조 종루 ──
    B.add('base', boxG(8.0, 0.65, 13.2), { y: 0.32, z: -1.5 });
    B.add('stone', boxG(6.8, 6.6, 10.5), { y: 3.9, z: -2.25 });
    B.add('trim', boxG(7.2, 0.34, 10.9), { y: 7.15, z: -2.25 });
    addGableRoofZ(B, 'roof', { len: 10.8, d: 7.4, h: 4.7, baseY: 7.2, cz: -2.25, overhang: 0.5, thick: 0.32 });
    B.add('stone', triangleWallG(6.8, 4.2, 0.65), { y: 7.2, z: 2.72 });
    // 목조 현관 포챠
    for (const sx of [-1, 1]) B.add('wood', boxG(0.3, 3.0, 0.3), { x: sx * 1.7, y: 1.5, z: 3.7 });
    B.add('wood', boxG(3.7, 0.3, 0.3), { y: 2.95, z: 3.7 });
    addGableRoof(B, 'roof', { w: 4.2, d: 2.5, h: 1.1, baseY: 3.0, cx: 0, cz: 3.6, overhang: 0.3, thick: 0.24 });
    B.add('plank', boxG(2.2, 3.0, 0.22), { y: 2.0, z: 2.82 });
    B.add('wood', boxG(3.4, 0.24, 0.34), { y: 3.15, z: 3.55 });
    rose = { x: 0, y: 8.55, z: 3.1, r: 1.15 };
    addRoseWindow(B, { x: 0, y: 8.55, z: 3.04, r: 1.15 });
    for (const sx of [-1, 1]) for (const z of [-5.8, -2.8, 0.2]) {
      B.add('base', boxG(1.2, 1.4, 1.2), { x: sx * 3.85, y: 0.7, z });
      B.add('trim', boxG(0.85, 6.6, 0.85), { x: sx * 3.82, y: 4.0, z });
    }
    for (const sx of [-1, 1]) for (const z of [-4.3, -1.3, 1.1]) addLancet(B, { face: sx > 0 ? '+x' : '-x', x: sx * 3.4, y: 4.4, z, w: 1.0, h: 2.8, glassKey: 'glass' });
    // 목조 종루(우측 전면)
    B.add('base', boxG(2.5, 2.6, 2.5), { x: 3.65, y: 1.3, z: 2.0 });
    B.add('wood', boxG(2.05, 8.0, 2.05), { x: 3.65, y: 6.6, z: 2.0 });
    B.add('plank', boxG(2.15, 3.2, 2.15), { x: 3.65, y: 6.2, z: 2.0 });
    B.add('dark', boxG(0.9, 1.1, 0.14), { x: 3.65, y: 7.6, z: 3.07 });
    B.add('roof', coneG(2.15, 5.4, 4), { x: 3.65, y: 10.6 + 2.7, z: 2.0, ry: Math.PI / 4 });
    B.add('gold', cylG(0.05, 0.05, 1.5, 6), { x: 3.65, y: 16.2, z: 2.0 });
    B.add('gold', boxG(0.75, 0.12, 0.12), { x: 3.65, y: 16.45, z: 2.0 });
  }
  const group = B.finalize('church');
  return { group, rose };
}

/** ⑧ 병사 막사(Barracks) — 앞마당 무기거치대·방패·깃발·보급 상자 */
function buildBarracks(ctx, level = 1) {
  const { mats, meta, styleId } = ctx;
  const B = createBatch(mats);
  // 기단 + 벽
  B.add('base', boxG(7.2, 0.7, 5.2), { y: 0.35 });
  if (styleId === 'frontier') {
    B.add('plaster', boxG(6.7, 2.7, 4.7), { y: 2.05 });
    for (const x of [-3.2, -1.6, 0, 1.6, 3.2]) B.add('wood', boxG(0.26, 2.75, 0.22), { x, y: 2.05, z: 2.38 });
    B.add('wood', boxG(6.8, 0.26, 0.26), { y: 3.32, z: 2.38 });
    B.add('wood', boxG(6.8, 0.24, 0.26), { y: 0.78, z: 2.38 });
    B.add('wood', boxG(6.7, 0.24, 0.26), { y: 3.3, z: -2.38 });
    for (const sx of [-1, 1]) B.add('wood', boxG(0.26, 2.7, 4.7), { x: sx * 3.32, y: 2.05 });
  } else {
    B.add('stone', boxG(6.8, 2.7, 4.8), { y: 2.05 });
    B.add('trim', boxG(7.0, 0.28, 5.0), { y: 3.32 });
  }
  addGableRoof(B, 'roof', { w: 7.3, d: 5.6, h: 1.85, baseY: 3.4, overhang: 0.42, thick: 0.26 });
  // 박공 벽
  for (const sx of [-1, 1]) {
    const tg = triangleWallG(4.8, 1.75, 0.5);
    B.add(styleId === 'frontier' ? 'plaster' : 'stone', tg, { x: sx * 3.15, y: 3.4, ry: Math.PI / 2 });
    B.add('wood', boxG(0.24, 1.8, 0.24), { x: sx * 3.36, y: 4.1, z: 2.36 });
  }
  B.add('wood', boxG(0.26, 2.6, 0.26), { x: 0, y: 1.95, z: 2.52 });
  // 문 + 창
  B.add('plank', boxG(1.7, 2.2, 0.2), { x: -0.6, y: 1.85, z: 2.46 });
  B.add('iron', boxG(1.72, 0.14, 0.24), { x: -0.6, y: 2.5, z: 2.48 });
  B.add('trim', boxG(1.98, 0.22, 0.28), { x: -0.6, y: 3.0, z: 2.46 });
  addSlit(B, { face: '+z', x: 1.9, y: 2.2, z: 2.42, w: 0.3, h: 1.0 });
  // 앞마당 무기거치대
  const rx = 2.45, rz = 3.55;
  for (const sx of [-1, 1]) B.add('wood', boxG(0.16, 1.6, 0.16), { x: rx + sx * 0.8, y: 0.8, z: rz });
  B.add('wood', boxG(1.85, 0.14, 0.14), { x: rx, y: 1.45, z: rz });
  B.add('wood', boxG(1.85, 0.14, 0.14), { x: rx, y: 0.55, z: rz });
  for (let i = 0; i < 4; i++) {
    const px = rx - 0.62 + i * 0.42;
    B.add('wood', cylG(0.035, 0.04, 2.5, 5), { x: px, y: 1.32, z: rz + 0.12, rz: 0.12 });
    B.add('iron', coneG(0.075, 0.3, 4), { x: px - 0.15, y: 2.66, z: rz + 0.12 });
  }
  // 방패 2장
  for (let i = 0; i < 2; i++) B.add('iron', boxG(0.48, 0.62, 0.08), { x: rx - 1.25 - i * 0.42, y: 0.95, z: rz + 0.06, rz: 0.24, ry: 0.3 });
  // 깃발 깃대
  addFlag(B, { x: 3.1, y: 3.3, z: 2.1, w: 0.95, h: 1.55, poleH: 2.6, ry: 0.2 });
  // 보급 상자·통
  B.add('wood', boxG(0.7, 0.62, 0.7), { x: -2.6, y: 0.31, z: 3.3, ry: 0.3 });
  B.add('wood', boxG(0.55, 0.5, 0.55), { x: -3.15, y: 0.25, z: 2.85, ry: -0.4 });
  B.add('plank', cylG(0.34, 0.38, 0.85, 10), { x: -1.9, y: 0.42, z: 3.45 });
  B.add('iron', cylG(0.36, 0.36, 0.07, 10), { x: -1.9, y: 0.68, z: 3.45 });
  // 굴뚝
  if (styleId === 'frontier') B.add('stone', boxG(0.62, 1.9, 0.62), { x: -2.2, y: 4.95, z: -1.0 });
  else B.add('trim', boxG(0.56, 1.5, 0.56), { x: 2.2, y: 4.7, z: -1.1 });
  // 등급 표식(레벨 2 이상: 화로·금장 명판 추가)
  if (level >= 2) {
    addBrazierGeom(B, { x: -3.25, y: 0, z: 3.35, s: 0.6 });
    B.add('gold', boxG(0.5, 0.12, 0.08), { x: -0.6, y: 2.75, z: 2.56 });
  }
  const g = B.finalize('barracks');
  g.userData.level = level;
  return g;
}

/** ⑨ 본성(Keep) — 양식별 3형태 */
function buildKeep(ctx) {
  const { mats, meta, styleId } = ctx;
  const B = createBatch(mats);
  if (styleId === 'royal') {
    // ── 고딕 본성: 석조 궁전 + 슬레이트 힙 지붕 + 쌍둥이 원뿔 첨탑 + 계단 첨탑 ──
    B.add('trim', boxG(15, 1.05, 13), { y: 0.52 });
    B.add('base', boxG(13.4, 1.05, 11.6), { y: 0.52 });
    B.add('stone', boxG(12, 15, 11), { y: 8.5 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.add('trim', boxG(1.05, 15, 1.05), { x: sx * 5.7, y: 8.5, z: sz * 5.2 });
    B.add('trim', boxG(12.6, 0.42, 11.6), { y: 15.75 });
    B.add('stone', boxG(10.2, 5.4, 9.2), { y: 18.7 });
    B.add('trim', boxG(10.9, 0.42, 9.9), { y: 21.5 });
    B.add('roof', coneG(8.25, 7.0, 4), { y: 21.7 + 3.5, ry: Math.PI / 4 });
    B.add('gold', sphereG(0.36, 10, 8), { y: 28.9 });
    B.add('gold', cylG(0.06, 0.08, 2.4, 6), { y: 30.0 });
    addFlag(B, { x: 0, y: 29.6, z: 0, w: 1.25, h: 2.1, poleH: 0.6, ry: 0.12 });
    // 지붕 돌출 창문(도머)
    for (const sx of [-1, 1]) {
      B.add('stone', boxG(1.7, 1.9, 1.6), { x: sx * 2.5, y: 23.3, z: 4.15 });
      addGableRoof(B, 'roof', { w: 2.1, d: 1.9, h: 1.35, baseY: 1.3, cx: sx * 2.5, cz: 4.15, overhang: 0.12, thick: 0.18 });
      B.add('glass', boxG(0.8, 1.1, 0.16), { x: sx * 2.5, y: 23.2, z: 4.98 });
    }
    // 정면 창 — 2개 층 뾰족 창 + 측면
    for (const x of [-3.0, 0, 3.0]) {
      addLancet(B, { face: '+z', x, y: 12.3, z: 5.5, w: 1.2, h: 4.4 });
      addLancet(B, { face: '+z', x: x * 0.88, y: 18.8, z: 4.6, w: 1.0, h: 2.9 });
    }
    for (const sx of [-1, 1]) for (const z of [-2.6, 2.6]) {
      addLancet(B, { face: sx > 0 ? '+x' : '-x', x: sx * 6.0, y: 12.3, z, w: 1.05, h: 4.0 });
      addLancet(B, { face: sx > 0 ? '+x' : '-x', x: sx * 5.1, y: 18.8, z: z * 0.8, w: 0.9, h: 2.8 });
    }
    // 정면 포탈(아치 + 계단)
    B.add('plank', boxG(2.4, 3.9, 0.3), { y: 3.1, z: 5.56 });
    B.add('iron', boxG(0.12, 3.9, 0.36), { y: 3.1, z: 5.6 });
    B.add('trim', torusArcG(1.5, 0.32, Math.PI, 8, 18), { y: 5.0, z: 5.62 });
    for (const sx of [-1, 1]) B.add('trim', boxG(0.56, 4.2, 0.56), { x: sx * 1.5, y: 2.9, z: 5.6 });
    for (let i = 0; i < 4; i++) B.add('trim', boxG(4.6 + i * 0.5, 0.3, 0.9), { y: 0.85 - i * 0.26, z: 6.9 + i * 0.75 });
    // 현수 깃발
    addHangingBanner(B, { x: -4.3, y: 17.4, z: 5.58, w: 1.15, h: 2.9 });
    addHangingBanner(B, { x: 4.3, y: 17.4, z: 5.58, w: 1.15, h: 2.9 });
    // 굴뚝
    for (const sx of [-1, 1]) B.add('trim', boxG(0.85, 3.0, 0.85), { x: sx * 2.9, y: 27.0, z: -1.8 });
  } else if (styleId === 'ironclad') {
    // ── 화강암 요새 본성: 거대 사각 블록 + 코벨 흉벽 + 4 모서리 코벨 포탑 + 낮은 슬레이트 지붕 ──
    B.add('base', boxG(14.8, 1.6, 13.2), { y: 0.8 });
    B.add('stone', boxG(12.6, 17.6, 11.4), { y: 10.4 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.add('trim', boxG(1.15, 17.6, 1.15), { x: sx * 6.0, y: 10.4, z: sz * 5.4 });
    B.add('trim', boxG(13.2, 0.4, 12.0), { y: 17.25 });
    B.add('trim', boxG(13.8, 0.42, 12.6), { y: 18.95 });
    addCorbelRow(B, 'trim', { cz: 5.7 + 0.42, y: 18.5, len: 12.8, yaw: 0, count: 13, w: 0.44, h: 0.55, d: 0.6 });
    addCorbelRow(B, 'trim', { cz: -(5.7 + 0.42), y: 18.5, len: 12.8, yaw: Math.PI, count: 13, w: 0.44, h: 0.55, d: 0.6 });
    addCorbelRow(B, 'trim', { cx: 6.3 + 0.42, y: 18.5, len: 11.6, yaw: Math.PI / 2, count: 12, w: 0.44, h: 0.55, d: 0.6 });
    addCorbelRow(B, 'trim', { cx: -(6.3 + 0.42), y: 18.5, len: 11.6, yaw: -Math.PI / 2, count: 12, w: 0.44, h: 0.55, d: 0.6 });
    const pw = 13.7, pd = 12.5, pt = 0.66, ph = 2.0;
    B.add('stone', boxG(pw, ph, pt), { y: 20.2, z: pd / 2 - pt / 2 });
    B.add('stone', boxG(pw, ph, pt), { y: 20.2, z: -(pd / 2 - pt / 2) });
    B.add('stone', boxG(pt, ph, pd - pt * 2), { x: pw / 2 - pt / 2, y: 20.2 });
    B.add('stone', boxG(pt, ph, pd - pt * 2), { x: -(pw / 2 - pt / 2), y: 20.2 });
    addMerlons(B, 'stone', { cz: pd / 2 - pt / 2, y: 21.65, len: pw, period: 1.55, widthFrac: 0.58, h: 0.95, d: pt });
    addMerlons(B, 'stone', { cz: -(pd / 2 - pt / 2), y: 21.65, len: pw, period: 1.55, widthFrac: 0.58, h: 0.95, d: pt });
    addMerlons(B, 'stone', { cx: pw / 2 - pt / 2, y: 21.65, len: pd - pt * 2, yaw: Math.PI / 2, period: 1.55, widthFrac: 0.58, h: 0.95, d: pt });
    addMerlons(B, 'stone', { cx: -(pw / 2 - pt / 2), y: 21.65, len: pd - pt * 2, yaw: Math.PI / 2, period: 1.55, widthFrac: 0.58, h: 0.95, d: pt });
    B.add('roof', coneG(9.0, 4.8, 4), { y: 21.35 + 2.4, ry: Math.PI / 4 });
    // 4 모서리 코벨 포탑
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const bz = buildBartizan(ctx, { r: 1.5, h: 5.0, roofH: 3.2, a: Math.atan2(sx, sz) });
      placeModule(B, bz, sx * 6.35, 21.0, sz * 5.75);
    }
    // 창 — 2개 층 그리드
    for (const y of [8.6, 13.6]) for (const x of [-3.7, 0, 3.7]) addLancet(B, { face: '+z', x, y, z: 5.7, w: 1.05, h: 3.2 });
    for (const sx of [-1, 1]) for (const y of [8.6, 13.6]) for (const z of [-2.7, 2.7]) addLancet(B, { face: sx > 0 ? '+x' : '-x', x: sx * 6.3, y, z, w: 1.0, h: 3.1 });
    // 정면 대문(아치 + 계단)
    B.add('dark', boxG(3.0, 4.6, 0.4), { y: 4.2, z: 5.75 });
    B.add('trim', torusArcG(1.7, 0.34, Math.PI, 8, 18), { y: 5.25, z: 5.85 });
    for (const sx of [-1, 1]) B.add('trim', boxG(0.6, 5.25, 0.6), { x: sx * 1.7, y: 2.63, z: 5.85 });
    B.add('plank', boxG(2.5, 4.0, 0.24), { y: 3.1, z: 5.72 });
    for (let i = 0; i < 4; i++) B.add('base', boxG(5.4 + i * 0.5, 0.34, 1.0), { y: 1.32 - i * 0.3, z: 7.2 + i * 0.8 });
    addHangingBanner(B, { x: -5.1, y: 15.6, z: 5.76, w: 1.2, h: 3.1 });
    addHangingBanner(B, { x: 5.1, y: 15.6, z: 5.76, w: 1.2, h: 3.1 });
    // 정상 화로 2기
    addBrazierGeom(B, { x: -4.4, y: 21.2, z: 3.6, s: 1.0 });
    addBrazierGeom(B, { x: 4.4, y: 21.2, z: 3.6, s: 1.0 });
  } else {
    // ── 변경 반목조 본성: 석축 + 적벽돌 아래층 + 돌출 반목조 위층 + 갈색 기와 박공지붕 + 도머/굴뚝 ──
    B.add('base', boxG(12.8, 2.0, 10.8), { y: 1.0 });
    B.add('stone', boxG(11.2, 6.0, 9.4), { y: 5.0 });
    B.add('trim', boxG(11.7, 0.36, 9.9), { y: 7.95 });
    B.add('plaster', boxG(12.6, 5.7, 10.8), { y: 10.75 });
    // 목조 골조 — 수평 빔·수직 기둥·대각 버팀목
    for (const y of [8.2, 10.85, 13.45]) {
      B.add('wood', boxG(12.9, 0.34, 0.28), { y, z: 5.42 });
      B.add('wood', boxG(12.9, 0.34, 0.28), { y, z: -5.42 });
      for (const sx of [-1, 1]) B.add('wood', boxG(0.3, 0.34, 11.1), { x: sx * 6.32, y });
    }
    for (const x of [-6.2, -4.1, -2.05, 0, 2.05, 4.1, 6.2]) B.add('wood', boxG(0.32, 5.7, 0.26), { x, y: 10.8, z: 5.42 });
    for (const x of [-6.2, -3.1, 0, 3.1, 6.2]) {
      B.add('wood', boxG(0.32, 5.7, 0.26), { x, y: 10.8, z: -5.42 });
      for (const sx of [-1, 1]) B.add('wood', boxG(0.26, 5.7, 0.32), { x: sx * 6.32, y: 10.8, z: x * 0.85 });
    }
    for (const x of [-3.05, -1.0, 1.0, 3.05, 5.15]) for (const s of [-1, 1]) B.add('wood', boxG(0.26, 2.6, 0.22), { x, y: 9.55, z: 5.46, rz: s * 0.55 });
    // 위층 창 — 따뜻한 유리 + 나무 창틀
    for (const x of [-4.5, -1.5, 1.5, 4.5]) addLancet(B, { face: '+z', x, y: 11.55, z: 5.4, w: 1.1, h: 1.9, glassKey: 'glass', trimKey: 'wood', pointed: false });
    for (const sx of [-1, 1]) for (const z of [-2.6, 2.6]) addLancet(B, { face: sx > 0 ? '+x' : '-x', x: sx * 6.3, y: 11.55, z, w: 1.0, h: 1.8, glassKey: 'glass', trimKey: 'wood', pointed: false });
    // 아래층 창
    for (const x of [-3.5, 0, 3.5]) addSlit(B, { face: '+z', x, y: 5.4, z: 4.7, w: 0.34, h: 1.7 });
    // 정면 문(참나무 두짝 + 벽돌 아치)
    B.add('plank', boxG(2.5, 3.5, 0.26), { y: 3.35, z: 4.76 });
    B.add('iron', boxG(0.12, 3.5, 0.32), { y: 3.35, z: 4.8 });
    B.add('trim', torusArcG(1.5, 0.32, Math.PI, 8, 18), { y: 5.05, z: 4.82 });
    for (const sx of [-1, 1]) B.add('trim', boxG(0.56, 4.1, 0.56), { x: sx * 1.5, y: 3.05, z: 4.8 });
    // 박공지붕(능선 X) + 박공 벽
    addGableRoof(B, 'roof', { w: 13.9, d: 11.9, h: 6.5, baseY: 13.6, overhang: 0.7, thick: 0.36 });
    for (const sx of [-1, 1]) B.add('plaster', triangleWallG(10.8, 6.25, 0.5), { x: sx * 6.25, y: 13.6, ry: Math.PI / 2 });
    B.add('wood', boxG(0.3, 6.3, 0.3), { x: 6.55, y: 16.7, z: 0 });
    // 도머 창 2기
    for (const sx of [-1, 1]) {
      B.add('plaster', boxG(2.0, 1.8, 1.8), { x: sx * 2.7, y: 16.3, z: 4.0 });
      addGableRoof(B, 'roof', { w: 2.3, d: 2.3, h: 1.4, baseY: 1.35, cx: sx * 2.7, cz: 4.0, overhang: 0.14, thick: 0.2 });
      B.add('glass', boxG(0.85, 1.1, 0.16), { x: sx * 2.7, y: 16.2, z: 4.93 });
    }
    // 굴뚝 2기
    for (const sx of [-1, 1]) {
      B.add('stone', boxG(1.15, 5.2, 1.15), { x: sx * 4.6, y: 19.6, z: -1.6 });
      B.add('trim', boxG(1.35, 0.3, 1.35), { x: sx * 4.6, y: 22.2, z: -1.6 });
    }
    addHangingBanner(B, { x: -5.6, y: 11.2, z: 5.5, w: 1.1, h: 2.7 });
    addHangingBanner(B, { x: 5.6, y: 11.2, z: 5.5, w: 1.1, h: 2.7 });
  }
  return B.finalize('keep');
}

/* ═════════════════════════════════════════════════════════════════════════════
   7. ⑩ 안뜰·방어 소품 모듈 — 우물 · 창고 · 수레 · 훈련장 · 방어 말뚝 · 목책 · 횃불 · 성벽 계단
   ═════════════════════════════════════════════════════════════════════════════ */
function buildWell(ctx) {
  const { mats } = ctx;
  const B = createBatch(mats);
  B.add('base', cylG(1.6, 1.75, 0.24, 8), { y: 0.12 });
  B.add('stone', cylG(1.45, 1.6, 1.1, 8), { y: 0.75 });
  B.add('trim', cylG(1.6, 1.6, 0.22, 8), { y: 1.36 });
  B.add('dark', cylG(1.12, 1.12, 0.12, 8), { y: 1.16 });
  for (const sx of [-1, 1]) B.add('wood', boxG(0.24, 2.7, 0.24), { x: sx * 1.5, y: 2.6 });
  B.add('wood', boxG(3.5, 0.22, 0.24), { y: 3.86 });
  B.add('wood', cylG(0.13, 0.13, 2.7, 8), { y: 2.95, rz: Math.PI / 2 });
  B.add('iron', boxG(0.08, 0.5, 0.08), { x: 1.5, y: 2.95, z: 0.28 });
  addGableRoof(B, 'roof', { w: 3.9, d: 3.0, h: 1.15, baseY: 3.98, overhang: 0.16, thick: 0.22 });
  B.add('rope', cylG(0.03, 0.03, 1.4, 5), { x: 0.3, y: 2.3, z: 0.1 });
  B.add('plank', cylG(0.24, 0.2, 0.42, 8), { x: 0.3, y: 1.55, z: 0.1 });
  B.add('iron', cylG(0.26, 0.26, 0.06, 8), { x: 0.3, y: 1.74, z: 0.1 });
  return B.finalize('well');
}

function buildShed(ctx) {
  const { mats } = ctx;
  const B = createBatch(mats);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.add('wood', boxG(0.3, 3.5, 0.3), { x: sx * 2.7, y: 1.75, z: sz * 1.6 });
  B.add('stone', boxG(5.6, 3.0, 0.55), { y: 1.5, z: -1.85 });
  for (const sx of [-1, 1]) B.add('stone', boxG(0.55, 2.2, 3.3), { x: sx * 2.72, y: 1.1 });
  B.add('trim', boxG(6.7, 0.24, 4.7), { y: 3.82, rx: 0.22 });
  for (const x of [-2.4, -0.8, 0.8, 2.4]) B.add('wood', boxG(0.2, 0.24, 4.7), { x, y: 3.62, rx: 0.22 });
  // 작업대·장작·곡물 자루·상자·통
  B.add('wood', boxG(2.6, 0.18, 0.9), { x: -1.0, y: 1.02, z: 0.8 });
  for (const sx of [-1, 1]) B.add('wood', boxG(0.16, 0.95, 0.8), { x: -1.0 + sx * 1.1, y: 0.5, z: 0.8 });
  B.add('wood', boxG(0.8, 0.68, 0.8), { x: 1.6, y: 0.34, z: 1.2, ry: 0.2 });
  B.add('wood', boxG(0.66, 0.55, 0.66), { x: 1.9, y: 0.96, z: 0.9, ry: -0.3 });
  B.add('wood', boxG(0.6, 0.5, 0.6), { x: 2.2, y: 0.25, z: 1.5, ry: 0.6 });
  B.add('plank', cylG(0.4, 0.44, 0.98, 10), { x: 0.5, y: 0.49, z: 1.5 });
  B.add('iron', cylG(0.42, 0.42, 0.08, 10), { x: 0.5, y: 0.78, z: 1.5 });
  B.add('straw', boxG(1.5, 0.55, 0.9), { x: -2.1, y: 1.42, z: 0.2, ry: 0.15 });
  for (let i = 0; i < 4; i++) B.add('wood', cylG(0.14, 0.15, 1.6, 6), { x: -1.6 + i * 0.24, y: 0.36, z: 1.5, rz: Math.PI / 2 });
  return B.finalize('shed');
}

function buildCart(ctx) {
  const { mats } = ctx;
  const B = createBatch(mats);
  B.add('plank', boxG(2.6, 0.2, 1.4), { y: 1.0 });
  for (const sz of [-1, 1]) B.add('plank', boxG(2.6, 0.46, 0.1), { y: 1.3, z: sz * 0.68 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.add('plank', cylG(0.56, 0.56, 0.16, 14), { x: sx * 0.7, y: 0.56, z: sz * 0.82, rx: Math.PI / 2 });
  for (const sz of [-1, 1]) B.add('wood', boxG(1.5, 0.11, 0.11), { x: 1.95, y: 0.92, z: sz * 0.45, rz: -0.14 });
  B.add('straw', boxG(2.0, 0.72, 1.1), { y: 1.48, ry: 0.03 });
  B.add('rope', boxG(0.1, 0.8, 1.16), { x: -0.4, y: 1.42 });
  B.add('rope', boxG(0.1, 0.8, 1.16), { x: 0.4, y: 1.42 });
  return B.finalize('cart');
}

function buildTrainingDummy(ctx) {
  const { mats } = ctx;
  const B = createBatch(mats);
  B.add('wood', boxG(0.7, 0.22, 0.7), { y: 0.11 });
  B.add('wood', cylG(0.09, 0.11, 2.2, 7), { y: 1.2 });
  B.add('wood', boxG(1.55, 0.14, 0.14), { y: 2.02 });
  B.add('straw', cylG(0.3, 0.36, 0.95, 10), { y: 1.72 });
  B.add('straw', sphereG(0.25, 10, 8), { y: 2.46 });
  B.add('iron', cylG(0.42, 0.42, 0.1, 12), { x: 0.42, y: 1.72, z: 0.24, rx: Math.PI / 2 });
  B.add('gold', cylG(0.12, 0.12, 0.12, 8), { x: 0.42, y: 1.72, z: 0.27, rx: Math.PI / 2 });
  B.add('wood', boxG(0.08, 1.0, 0.08), { x: -0.74, y: 1.86, z: 0.1, rz: 0.42 });
  return B.finalize('dummy');
}

function buildWeaponRack(ctx) {
  const { mats } = ctx;
  const B = createBatch(mats);
  for (const sx of [-1, 1]) {
    B.add('wood', boxG(0.14, 1.7, 0.14), { x: sx * 0.95, y: 0.85 });
    B.add('wood', boxG(0.14, 0.14, 1.3), { x: sx * 0.95, y: 0.06 });
  }
  for (const y of [1.55, 0.6]) B.add('wood', boxG(2.1, 0.14, 0.14), { y });
  for (let i = 0; i < 5; i++) {
    const px = -0.72 + i * 0.36;
    B.add('wood', cylG(0.035, 0.04, 2.6, 5), { x: px, y: 1.4, z: 0.14, rz: 0.1 });
    B.add('iron', coneG(0.08, 0.32, 4), { x: px - 0.13, y: 2.82, z: 0.14 });
  }
  for (let i = 0; i < 3; i++) B.add('iron', boxG(0.46, 0.6, 0.08), { x: -1.3, y: 0.95 + i * 0.02, z: 0.1, rz: 0.2, ry: 0.2 + i * 0.1 });
  return B.finalize('weaponRack');
}

function buildStakeBarricade(ctx, len = 6) {
  const { mats } = ctx;
  const B = createBatch(mats);
  const n = Math.max(3, Math.round(len / 0.95));
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + (len / n) * (i + 0.5);
    for (const s of [-1, 1]) {
      const th = s * 1.02;
      B.add('wood', cylG(0.1, 0.14, 3.0, 6), { x, y: 0.72, z: s * 0.16, rz: th });
      const tx = x + Math.sin(th) * -1.5, ty = 0.72 + Math.cos(th) * 1.5;
      B.add('wood', coneG(0.15, 0.5, 5), { x: tx, y: ty + 0.1, z: s * 0.16, rz: th });
    }
  }
  for (const y of [0.7, 1.25]) B.add('wood', boxG(len, 0.14, 0.14), { y, z: 0.0 });
  return B.finalize('stakes');
}

function buildPalisade(ctx, len = 6) {
  const { mats, seed } = ctx;
  const B = createBatch(mats);
  const n = Math.max(4, Math.round(len / 0.56));
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + (len / n) * (i + 0.5);
    const jh = hash2i(i, 7, seed) * 0.35;
    const jx = (hash2i(i, 11, seed) - 0.5) * 0.08;
    B.add('wood', cylG(0.13, 0.17, 2.6 + jh, 6), { x: x + jx, y: (2.6 + jh) / 2, z: (hash2i(i, 13, seed) - 0.5) * 0.1 });
    B.add('wood', coneG(0.15, 0.46, 6), { x: x + jx, y: 2.6 + jh + 0.2, z: 0 });
  }
  for (const y of [1.05, 2.05]) B.add('plank', boxG(len, 0.16, 0.12), { y, z: 0.16 });
  return B.finalize('palisade');
}

function buildTorchStand(ctx) {
  const { mats } = ctx;
  const B = createBatch(mats);
  B.add('trim', cylG(0.28, 0.42, 0.5, 8), { y: 0.25 });
  B.add('iron', cylG(0.07, 0.09, 2.0, 7), { y: 1.25 });
  B.add('iron', cylG(0.34, 0.18, 0.3, 9), { y: 2.3 });
  B.add('glass', cylG(0.26, 0.2, 0.12, 8), { y: 2.42 });
  return B.finalize('torchStand');
}

function buildWallStairs(ctx) {
  const { mats } = ctx;
  const B = createBatch(mats);
  const steps = 14, rise = 0.5, run = 0.5;
  for (let i = 0; i < steps; i++) {
    const h = rise * (i + 1);
    B.add('stone', boxG(1.9, h, run + 0.04), { y: h / 2, z: 3.4 - i * run });
  }
  for (const sx of [-1, 1]) B.add('trim', boxG(0.28, 0.8, 7.4), { x: sx * 1.06, y: 3.6, rz: 0, rx: -0.0 });
  B.add('trim', boxG(2.4, 0.8, 0.6), { y: 6.6, z: -3.7 });
  return B.finalize('wallStairs');
}

/* ═════════════════════════════════════════════════════════════════════════════
   8. ④ 성채 조립 — 양식별 3D 성채 전체(외성벽 36모듈 · 탑 9기 · 성문 · 본성 · 교회 · 막사 4슬롯 · 안뜰)
   ═════════════════════════════════════════════════════════════════════════════ */
const KEEP_POS = Object.freeze({ x: -9.5, z: -8.0 });
const CHURCH_POS = Object.freeze({ x: 4.5, z: -3.5 });
const GATE_Z = 20.2;
const BARRACKS_SLOTS = Object.freeze([
  Object.freeze({ x: 19.4, z: 12.0 }), Object.freeze({ x: 19.4, z: 4.6 }),
  Object.freeze({ x: 19.4, z: -2.8 }), Object.freeze({ x: 19.4, z: -10.2 })
]);
const ROSE_SPOT = Object.freeze({ x: 4.5, y: 10.1, z: 5.1, tx: 4.5, ty: 0.1, tz: 12.6 });

function addStairsTo(B, { x, z, yaw = 0, w = 5, d = 2.4, h = 0.9, steps = 4 }) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const dep = d / steps;
  for (let i = 0; i < steps; i++) {
    const sh = h * (steps - i) / steps;
    const lz = -d / 2 + dep * (i + 0.5);
    B.add('trim', boxG(w, sh, dep + 0.02), { x: x + lz * s, y: sh / 2, z: z + lz * c, ry: yaw });
  }
}

function buildAssembly(ctx) {
  const { styleId, meta, seed, flameSpriteMat } = ctx;
  const includeStakes = ctx.stakes !== false;   // 2막 아덴 외성 등 외부 도시와 겹칠 때 해자 앞 말뚝 생략(옵션 · 기본 true = 기존 동작 동일)
  const B = createBatch(ctx.mats, 'castle_' + styleId);
  const fires = [];
  const counts = { wall: 0, tower: 0, gatehouse: 1, keep: 1, church: 1, keepTurrets: 0, barracksSlots: BARRACKS_SLOTS.length, props: 0 };
  const HW = GRID.baileyHalfW, HD = GRID.baileyHalfD;

  /* ── ① 외성벽 36모듈 ── */
  const southX = [-24, -20, -16, -12, -8, 8, 12, 16, 20, 24];
  let mi = 0;
  for (const x of southX) { placeModule(B, buildWallModule(ctx, { index: mi++, kind: 'straight' }), x, 0, HD - 1); counts.wall++; }
  for (const x of southX) { placeModule(B, buildWallModule(ctx, { index: mi++, kind: x === -20 ? 'broken' : 'straight' }), x, 0, -(HD - 1), Math.PI); counts.wall++; }
  const sideZ = [-18, -14, -10, -6, 6, 10, 14, 18];
  for (const z of sideZ) {
    placeModule(B, buildWallModule(ctx, { index: mi++, kind: z === -10 ? 'broken' : 'straight' }), HW - 1, 0, z, Math.PI / 2); counts.wall++;
    placeModule(B, buildWallModule(ctx, { index: mi++, kind: 'straight' }), -(HW - 1), 0, z, -Math.PI / 2); counts.wall++;
  }

  /* ── ② 모서리·중간 탑 ── */
  const addTower = (x, z, isCorner, idx) => {
    if (meta.towerShape === 'round') {
      const r = isCorner ? 4.55 : 4.2;
      const h = isCorner ? 16.6 : 15.4;
      const tg = buildRoundTower(ctx, {
        r, h, roofH: isCorner ? 7.1 : 6.4,
        windows: [0.12 + idx * 0.31, -0.5 + idx * 0.22, 1.4 + idx * 0.17],
        lancet: isCorner ? { a: 0.22, y: h * 0.66 } : null,
        banner: isCorner ? { a: 0.0, y: h - 4.4, w: 1.35, h: 3.3 } : null
      });
      placeModule(B, tg, x, 0, z, 0);
    } else {
      const w = isCorner ? 8.6 : 8.0;
      const h = isCorner ? (styleId === 'ironclad' ? 17.6 : 15.4) : (styleId === 'ironclad' ? 16.2 : 14.6);
      const tg = buildSquareTower(ctx, {
        w, d: w, h,
        roof: styleId === 'ironclad' ? 'crenel' : 'pyramid',
        roofH: isCorner ? 5.3 : 4.7,
        brazier: styleId === 'ironclad',
        lancet: false, flag: isCorner && styleId !== 'ironclad'
      });
      placeModule(B, tg, x, 0, z, 0);
      if (styleId === 'ironclad') {
        fires.push([x, h + 3.1, z + w / 2 - 1.05, 1.3]);
        fires.push([x, h + 3.1, z - (w / 2 - 1.05), 1.0]);
      }
    }
    counts.tower++;
  };
  addTower(-HW + 1, HD - 1, true, 0); addTower(HW - 1, HD - 1, true, 1);
  addTower(-HW + 1, -(HD - 1), true, 2); addTower(HW - 1, -(HD - 1), true, 3);
  addTower(HW - 1, 0, false, 4); addTower(-(HW - 1), 0, false, 5); addTower(0, -(HD - 1), false, 6);

  /* ── ③ 가동식 성문 ── */
  const gatePack = buildGatehouse(ctx, { initialT: 1 });
  gatePack.group.position.set(0, 0, GATE_Z);
  if (styleId === 'ironclad') {
    for (const sx of [-1, 1]) fires.push([sx * 6.95, 16.4 + 3.1, GATE_Z + 0.3 + 6.6 / 2 - 1.05, 1.15]);
  }
  // 성문 양옆 횃불 거치대(전 양식)
  for (const sx of [-1, 1]) {
    B.add('iron', boxG(0.16, 0.5, 0.5), { x: sx * 3.45, y: 4.75, z: GATE_Z + 3.25 });
    B.add('iron', cylG(0.28, 0.16, 0.3, 8), { x: sx * 3.45, y: 5.1, z: GATE_Z + 3.5 });
    B.add('glass', cylG(0.22, 0.16, 0.12, 8), { x: sx * 3.45, y: 5.22, z: GATE_Z + 3.5 });
    fires.push([sx * 3.45, 5.55, GATE_Z + 3.5, 0.72]);
  }

  /* ── ④ 본성 · 교회 ── */
  placeModule(B, buildKeep(ctx), KEEP_POS.x, 0, KEEP_POS.z);
  if (styleId === 'royal') {
    const turretSpecs = [
      [-4.95, 5.0, 1.85, 21.8, 5.9], [4.95, 5.0, 1.85, 21.8, 5.9], [-5.7, -4.5, 1.7, 24.8, 6.8]
    ];
    turretSpecs.forEach(([dx, dz, r, h, roofH], i) => {
      const tg = buildRoundTower(ctx, { r, h, roofH, flag: true, windows: [0.1 + i * 0.5, -0.4], flagYaw: 0.12, flagW: 1.0, flagH: 1.65 });
      placeModule(B, tg, KEEP_POS.x + dx, 0, KEEP_POS.z + dz, 0);
      counts.keepTurrets++;
    });
  }
  const churchPack = buildChurch(ctx);
  placeModule(B, churchPack.group, CHURCH_POS.x, 0, CHURCH_POS.z);
  const roseWorld = [CHURCH_POS.x + churchPack.rose.x, churchPack.rose.y, CHURCH_POS.z + churchPack.rose.z];
  const churchStepSpec = styleId === 'royal' ? { dz: 10.4, w: 7.6, d: 2.4, h: 0.9 } : styleId === 'ironclad' ? { dz: 7.3, w: 5.6, d: 2.0, h: 0.8 } : { dz: 5.3, w: 5.4, d: 1.9, h: 0.65 };
  addStairsTo(B, { x: CHURCH_POS.x, z: CHURCH_POS.z + churchStepSpec.dz, w: churchStepSpec.w, d: churchStepSpec.d, h: churchStepSpec.h, steps: 4 });
  if (styleId === 'ironclad') {
    fires.push([KEEP_POS.x - 4.4, 24.0, KEEP_POS.z + 3.6, 1.2]);
    fires.push([KEEP_POS.x + 4.4, 24.0, KEEP_POS.z + 3.6, 1.2]);
  }

  /* ── ⑤ 병사 막사 4슬롯(증설 버튼으로 표시) ── */
  const barracksGroups = [];
  for (let i = 0; i < BARRACKS_SLOTS.length; i++) {
    const bg = buildBarracks(ctx, 1);
    bg.position.set(BARRACKS_SLOTS[i].x, 0.13, BARRACKS_SLOTS[i].z);
    bg.rotation.y = -Math.PI / 2;
    bg.name = 'BarracksSlot' + i;
    barracksGroups.push(bg);
  }

  /* ── ⑥ 안뜰 조약돌 광장 · 우물 · 창고 · 훈련장 · 소품 ── */
  B.add('cobble', boxG(47.6, 0.14, 35.6), { y: 0.07, z: 0 });
  // 성문 → 본성·교회로 이어지는 넓은 판석 길
  B.add('trim', boxG(4.2, 0.05, 12.5), { y: 0.15, z: 11.2 });
  B.add('trim', boxG(4.2, 0.05, 9.6), { y: 0.15, x: -6.8, z: 0.2 });
  placeModule(B, buildWell(ctx), 10.8, 0.13, 10.6, 0.5);
  placeModule(B, buildShed(ctx), -17.9, 0.13, 11.8, Math.PI / 2);
  placeModule(B, buildCart(ctx), -11.4, 0.13, 8.4, 0.55);
  placeModule(B, buildCart(ctx), 10.6, 0.13, 5.0, -1.75);
  placeModule(B, buildTrainingDummy(ctx), 12.3, 0.13, 2.2, 0.3);
  placeModule(B, buildTrainingDummy(ctx), 13.1, 0.13, -0.9, -0.5);
  placeModule(B, buildWeaponRack(ctx), 11.7, 0.13, -4.0, 0.25);
  placeModule(B, buildWallStairs(ctx), -22.6, 0.13, 13.6, 0);
  placeModule(B, buildWallStairs(ctx), 22.6, 0.13, -13.2, Math.PI);
  counts.props += 10;
  // 횃불 스탠드 3기
  for (const [tx, tz] of [[-7.2, 15.0], [8.4, 14.6], [14.2, 9.0], [-2.4, 12.2]]) {
    placeModule(B, buildTorchStand(ctx), tx, 0.13, tz, 0);
    fires.push([tx, 2.72, tz, 0.78]);
  }
  // 성벽 위 대형 문장 깃발 4기
  for (const [fx, fz, fy] of [[-12, 19.3, 8.0], [12, 19.3, 8.0], [-18, 19.3, 8.0], [18, 19.3, 8.0]]) {
    B.add('wood', cylG(0.06, 0.085, 3.6, 6), { x: fx, y: fy + 1.8, z: fz });
    B.add('banner', planeG(1.5, 2.6, 4, 3), { x: fx + 0.82, y: fy + 2.15, z: fz });
  }
  // 광장 상자·통 무리
  for (const [bx, bz, br] of [[-8.8, 14.2, 0.3], [-9.5, 13.4, -0.4], [15.4, 12.8, 0.5], [-15.5, 13.8, 0.2]]) {
    B.add('wood', boxG(0.78, 0.68, 0.78), { x: bx, y: 0.5, z: bz, ry: br });
  }
  for (const [bx, bz] of [[-8.1, 13.6], [15.0, 11.9], [-16.4, 12.9]]) {
    B.add('plank', cylG(0.36, 0.4, 0.9, 10), { x: bx, y: 0.6, z: bz });
    B.add('iron', cylG(0.38, 0.38, 0.07, 10), { x: bx, y: 0.86, z: bz });
  }

  /* ── ⑦ 성 밖 방어물(양식별) ── */
  if (meta.stakes && includeStakes) {
    for (const sx of [-1, 1]) {
      placeModule(B, buildStakeBarricade(ctx, 8), sx * 10.0, 0.16, 37.6, 0.05 * sx);
      placeModule(B, buildStakeBarricade(ctx, 8), sx * 11.0, 0.3, 40.1, -0.05 * sx);
      placeModule(B, buildStakeBarricade(ctx, 6), sx * 21.5, 0.45, 34.4, 0.32 * sx);
      placeModule(B, buildStakeBarricade(ctx, 6), sx * 43.0, 0.35, 14.0, 1.45 * sx);
    }
    counts.props += 8;
  }
  if (meta.palisade) {
    placeModule(B, buildPalisade(ctx, 8), 12.6, 0, 25.9, 0.03);
    placeModule(B, buildPalisade(ctx, 8), -12.6, 0, 25.9, -0.03);
    placeModule(B, buildPalisade(ctx, 8), 30.9, 0, 8.0, Math.PI / 2);
    placeModule(B, buildPalisade(ctx, 8), 30.9, 0, -4.0, Math.PI / 2);
    placeModule(B, buildPalisade(ctx, 7), -30.9, 0, 5.0, Math.PI / 2);
    placeModule(B, buildPalisade(ctx, 7), 30.9, 0, 19.0, Math.PI / 2);
    counts.props += 6;
  }

  const staticGroup = B.finalize('castleStatic:' + styleId);
  const group = new THREE.Group();
  group.name = 'CastleAssembly:' + styleId;
  group.add(staticGroup);
  group.add(gatePack.group);
  for (const bg of barracksGroups) group.add(bg);

  // 불꽃 스프라이트(조명 리그와 별개로 가산 혼합 스프라이트)
  const sprites = [];
  if (flameSpriteMat) {
    for (let i = 0; i < fires.length; i++) {
      const s = new THREE.Sprite(flameSpriteMat);
      s.name = 'CastleFlame' + i;
      s.position.set(fires[i][0], fires[i][1], fires[i][2]);
      const sc = fires[i][3];
      s.scale.set(sc * 1.55, sc * 2.15, 1);
      s.userData.baseScale = sc;
      s.userData.phase = (i * 1.37) % TAU;
      group.add(s);
      sprites.push(s);
    }
  }

  // 통계
  let tris = 0, meshes = 0, barracksTris = 0;
  group.traverse((o) => { if (o.isMesh) { meshes += 1; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } });
  for (const bg of barracksGroups) barracksTris += (bg.userData.tris || 0);
  const anchors = {
    gate: { x: 0, y: 0.15, z: GATE_Z }, gateOutside: { x: 0, y: 0.2, z: 35.2, yaw: Math.PI },
    courtyard: { x: 8.0, z: 9.0 }, keep: { x: KEEP_POS.x, z: KEEP_POS.z + 7.6 },
    church: { x: CHURCH_POS.x, z: CHURCH_POS.z + 10.5 }, rose: { x: roseWorld[0], y: roseWorld[1], z: roseWorld[2] },
    well: { x: 10.8, z: 10.6 }, spawn: { x: 0, y: 0.2, z: 37.0, yaw: Math.PI },
    barracksSlots: BARRACKS_SLOTS.map((s) => ({ x: s.x, z: s.z }))
  };
  return {
    styleId, group, gate: gatePack.gate, gateGroup: gatePack.group, barracksGroups, sprites, fires,
    roseWorld, anchors, counts,
    stats: { tris: Math.round(tris), meshes, barracksTris: Math.round(barracksTris), fires: fires.length, walls: counts.wall, towers: counts.tower }
  };
}

/* ═════════════════════════════════════════════════════════════════════════════
   9. 해자·섬 지형 · 조경(PR #798 nature_darkengine 연동: 바위·소나무·참나무·자작나무·버드나무)
   ═════════════════════════════════════════════════════════════════════════════ */
const ISLAND = Object.freeze({ halfW: 30.5, halfD: 25.5, r: 7.0 });
const MOAT_W = GRID.moatWidth;
const WATER_Y = -1.25;
const ROAD_PTS = Object.freeze([[0, 34.6], [0, 40], [2.4, 46], [7, 54], [4.5, 63], [-3, 72]]);

function rectSD(x, z, hw, hd, r) {
  const qx = Math.abs(x) - (hw - r), qz = Math.abs(z) - (hd - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
}
function distToPolyline(pts, x, z) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
    const dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < best) best = d;
  }
  return best;
}
/** 해자·섬·외곽 지형 높이(m) — 순수 함수(시드 고정) */
export function castleTerrainHeight(x, z) {
  const sd = rectSD(x, z, ISLAND.halfW, ISLAND.halfD, ISLAND.r);
  if (sd <= 0) {
    const edge = clamp(-sd / 3.5, 0, 1);
    return (fbm2(x * 0.12 + 3.1, z * 0.12 + 7.7, 0x51, 3) - 0.5) * 0.34 * edge;
  }
  if (sd < MOAT_W) {
    const t = sd / MOAT_W;
    const carve = GRID.moatDepth * Math.pow(Math.sin(Math.PI * clamp(t, 0, 1)), 0.85);
    const rough = (fbm2(x * 0.3 + 1.1, z * 0.3 + 4.4, 0x77, 2) - 0.5) * 0.42 * Math.sin(Math.PI * t);
    return -carve + rough;
  }
  const d2 = sd - MOAT_W;
  let y = 0.12 + smoothstep01(clamp(d2 / 9, 0, 1)) * (
    0.35 + fbm2(x * 0.026 + 3.3, z * 0.026 + 8.8, 0x91, 3) * 2.1
    + 0.75 * Math.sin(x * 0.043 + 0.6) * Math.cos(z * 0.038 + 1.1)
  );
  // 도로 평탄화
  const dRoad = distToPolyline(ROAD_PTS, x, z);
  if (dRoad < 4.6) y = lerp(0.16, y, smoothstep01(clamp((dRoad - 1.6) / 3.0, 0, 1)));
  return y;
}

function buildEnvironment(seed) {
  const group = new THREE.Group();
  group.name = 'CastleEnvironment';
  const cA = [0.25, 0.38, 0.15], cB = [0.41, 0.51, 0.21], cDry = [0.6, 0.52, 0.28], cDirt = [0.48, 0.37, 0.25];
  const cRock = [0.46, 0.45, 0.42], cSand = [0.52, 0.47, 0.37], cBed = [0.2, 0.22, 0.17];
  const TW = 200, TD = 180, SX = 150, SZ = 132;
  const tgeo = new THREE.PlaneGeometry(TW, TD, SX, SZ);
  tgeo.rotateX(-Math.PI / 2);
  tgeo.translate(0, 0, 14);
  const tp = tgeo.attributes.position;
  const tcol = new Float32Array(tp.count * 3);
  const c = new THREE.Color(), ca = new THREE.Color(), cb = new THREE.Color();
  const setC = (arr, col, t) => { ca.setRGB(arr[0], arr[1], arr[2], THREE.SRGBColorSpace); cb.setRGB(col[0], col[1], col[2], THREE.SRGBColorSpace); c.copy(ca).lerp(cb, t); };
  const colArr = (a) => { c.setRGB(a[0], a[1], a[2], THREE.SRGBColorSpace); return [c.r, c.g, c.b]; };
  const A = { grassA: colArr(cA), grassB: colArr(cB), dry: colArr(cDry), dirt: colArr(cDirt), rock: colArr(cRock), sand: colArr(cSand), bed: colArr(cBed) };
  const mix3 = (out, other, t) => { out[0] += (other[0] - out[0]) * t; out[1] += (other[1] - out[1]) * t; out[2] += (other[2] - out[2]) * t; };
  const out = [0, 0, 0];
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i), z = tp.getZ(i);
    const h = castleTerrainHeight(x, z);
    tp.setY(i, h);
    const n1 = fbm2(x * 0.11 + 1.7, z * 0.11 + 5.9, 0x71, 3);
    const n2 = fbm2(x * 0.4 + 7.3, z * 0.4 + 2.2, 0x83, 2);
    const n3 = fbm2(x * 0.04 + 3.3, z * 0.04 + 8.8, 0x91, 2);
    out[0] = lerp(A.grassA[0], A.grassB[0], n1); out[1] = lerp(A.grassA[1], A.grassB[1], n1); out[2] = lerp(A.grassA[2], A.grassB[2], n1);
    mix3(out, A.dry, Math.max(0, n3 - 0.52) * 1.5);
    const sd = rectSD(x, z, ISLAND.halfW, ISLAND.halfD, ISLAND.r);
    // 경사 암반
    const hx = castleTerrainHeight(x + 1.1, z) - castleTerrainHeight(x - 1.1, z);
    const hz = castleTerrainHeight(x, z + 1.1) - castleTerrainHeight(x, z - 1.1);
    const slope = Math.hypot(hx, hz) / 2.2;
    if (slope > 0.26) mix3(out, A.rock, Math.min(1, (slope - 0.26) * 1.8));
    // 해자 호안: 모래·자갈·물속 바닥
    if (sd > -1.4 && sd < MOAT_W + 1.6) {
      const edgeT = sd < 1.4 ? 1 - sd / 1.4 : Math.min(1, (MOAT_W + 1.6 - sd) / 2.2);
      mix3(out, A.sand, clamp(edgeT, 0, 1) * 0.72);
    }
    if (h < WATER_Y + 0.25) mix3(out, A.bed, clamp((WATER_Y + 0.25 - h) / 0.9, 0, 1) * 0.88);
    // 도로 흙길
    const dRoad = distToPolyline(ROAD_PTS, x, z);
    if (dRoad < 3.0) mix3(out, A.dirt, Math.max(0, 1 - dRoad / 3.0) * 0.88);
    // 섬 가장자리 흙먼지
    if (sd < 0 && sd > -2.2) mix3(out, A.dirt, Math.max(0, 1 - (-sd) / 2.2) * 0.45);
    const k = 0.86 + 0.26 * n2;
    tcol[i * 3] = out[0] * k; tcol[i * 3 + 1] = out[1] * k; tcol[i * 3 + 2] = out[2] * k;
  }
  tgeo.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
  tgeo.computeVertexNormals();
  tgeo.computeBoundingSphere();
  const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, color: 0xffffff });
  terrainMat.name = 'castle_terrain';
  const terrain = new THREE.Mesh(tgeo, terrainMat);
  terrain.name = 'CastleTerrain'; terrain.receiveShadow = true; terrain.castShadow = false;
  group.add(terrain);

  /* 해자 물 — 흐르는 하이라이트 셰이더 */
  const waterUniforms = { uTime: { value: 0 } };
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x2f6072, transparent: true, opacity: 0.9, roughness: 0.12, metalness: 0.32, depthWrite: false });
  waterMat.name = 'castle_moat_water';
  waterMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = waterUniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWatPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vWatPos = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec3 vWatPos;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  float wFlow = sin(vWatPos.x * 0.55 + vWatPos.z * 0.72 + sin(vWatPos.z * 0.31 + uTime * 0.35) * 2.1 - uTime * 0.7);
  float wStripe = smoothstep(0.3, 0.78, wFlow);
  diffuseColor.rgb *= 0.82 + 0.24 * wStripe;
  float wGlint = smoothstep(0.88, 0.995, wFlow);
  diffuseColor.rgb += vec3(0.055, 0.065, 0.065) * wGlint;
`);
  };
  waterMat.customProgramCacheKey = () => 'castleMoatWaterV1';
  const wgeo = new THREE.PlaneGeometry(TW, TD, 1, 1);
  wgeo.rotateX(-Math.PI / 2); wgeo.translate(0, WATER_Y, 14);
  const water = new THREE.Mesh(wgeo, waterMat);
  water.name = 'CastleMoatWater'; water.renderOrder = 2;
  group.add(water);

  /* PR #798 nature_darkengine 연동 — 바위 풀 20종 + 수목 5종 */
  const rockPool = createFracturedRockPool({ count: 20, seed: (seed ^ 0x0a7c0de) >>> 0 });
  const library = createTreeLibrary({ seed: (seed ^ 0x7ee5) >>> 0 });
  const rng = mulberry32((seed ^ 0xbeef01) >>> 0);
  const rpoints = [];
  const ringPoint = (ang, extraX, extraZ) => {
    const px = Math.cos(ang), pz = Math.sin(ang);
    const ax = ISLAND.halfW + extraX, az = ISLAND.halfD + extraZ;
    const t = 1 / Math.max(Math.abs(px) / ax, Math.abs(pz) / az);
    return [px * t, pz * t];
  };
  // ① 섬 가장자리 바위 16 + ② 해자 속 바위 14 + ③ 외곽 호안 바위 10
  for (let i = 0; i < 40; i++) {
    const ang = (i / 40) * TAU + (rng() - 0.5) * 0.12;
    let x, z, y, sd;
    if (i < 16) {
      const [bx, bz] = ringPoint(ang, 0.5 + rng() * 0.7, 0.5 + rng() * 0.7);
      x = bx; z = bz; sd = rectSD(x, z, ISLAND.halfW, ISLAND.halfD, ISLAND.r); y = castleTerrainHeight(x, z) - 0.15;
    } else if (i < 30) {
      const [bx, bz] = ringPoint(ang, MOAT_W * 0.42 + (rng() - 0.5) * 1.2, MOAT_W * 0.42 + (rng() - 0.5) * 1.2);
      x = bx; z = bz; sd = 0.5; y = -1.75 + rng() * 0.5;
    } else {
      const [bx, bz] = ringPoint(ang, MOAT_W + 1.2 + rng() * 2.2, MOAT_W + 1.2 + rng() * 2.2);
      x = bx; z = bz; sd = 1; y = castleTerrainHeight(x, z) - 0.25;
    }
    if (Math.abs(x) < 4.2 && z > 0) continue; // 성문·도개교·도로 제외
    const sc = 0.65 + rng() * (i < 16 ? 1.15 : 1.35);
    const rock = rockPool.rocks[i % rockPool.count];
    const mesh = new THREE.Mesh(rock.geometry, rockPool.material);
    mesh.name = 'CastleRock' + i;
    mesh.position.set(x, y, z);
    mesh.scale.set(sc * (0.85 + rng() * 0.4), sc * (0.7 + rng() * 0.45), sc * (0.85 + rng() * 0.4));
    mesh.rotation.set((rng() - 0.5) * 0.35, rng() * TAU, (rng() - 0.5) * 0.35);
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
    rpoints.push({ x, z, scale: sc, index: i % rockPool.count });
  }

  // 수목 — 외곽 숲 26그루(소나무·참나무·자작나무·개울가 버드나무)
  const treeList = [];
  const speciesCycle = ['pine', 'oak', 'pine', 'birch', 'oak', 'pine', 'birch', 'willow', 'oak', 'pine'];
  let attempts = 0;
  while (treeList.length < 36 && attempts < 900) {
    attempts++;
    const x = (rng() * 2 - 1) * 80;
    const z = -36 + rng() * 108;
    const sd = rectSD(x, z, ISLAND.halfW, ISLAND.halfD, ISLAND.r);
    if (sd < MOAT_W + 2.2) continue;
    if (distToPolyline(ROAD_PTS, x, z) < 5.2) continue;
    if (Math.abs(x) < 7.5 && z > 26 && z < 46) continue; // 도개교 앞 조망 비움
    if (treeList.some((t) => Math.hypot(t.x - x, t.z - z) < 5.4)) continue;
    const id = speciesCycle[treeList.length % speciesCycle.length];
    const y = castleTerrainHeight(x, z) - 0.12;
    const scale = 0.86 + rng() * 0.46;
    const tree = library.build(id, {
      position: [x, y, z], height: library.species[id].height * scale,
      yaw: rng() * TAU, tiltX: (rng() - 0.5) * 0.04, tiltZ: (rng() - 0.5) * 0.04
    });
    tree.name = 'CastleTree' + treeList.length + ':' + id;
    group.add(tree);
    treeList.push({ x, z, species: id, scale });
  }

  const stats = {
    terrainTris: Math.round(tp.count / 3 * 2), terrainVerts: tp.count,
    rocks: rpoints.length, rockPool: rockPool.count,
    trees: treeList.length,
    treeSpecies: treeList.reduce((m, t) => { m[t.species] = (m[t.species] || 0) + 1; return m; }, {}),
    waterY: WATER_Y, island: { ...ISLAND }, moatWidth: MOAT_W
  };
  return {
    group, terrain, terrainMat, water, waterMat, waterUniforms, rockPool, library, stats, rpoints, treeList,
    update(dt) { waterUniforms.uTime.value += dt; },
    dispose() {
      tgeo.dispose(); wgeo.dispose(); terrainMat.dispose(); waterMat.dispose();
      for (const ch of group.children.slice()) {
        if (ch.isMesh && ch.name.startsWith('CastleRock')) ch.geometry = null;
      }
      rockPool.dispose();
    }
  };
}

/* ═════════════════════════════════════════════════════════════════════════════
   10. ⑤ 병력 계산 API · 모듈 키트 · 성채 컴포지션(양식 전환 · 성문 · 막사 · 조명 리그)
   ═════════════════════════════════════════════════════════════════════════════ */
/** 막사 수·등급 → 상주 병력·성벽 배치 인원 1:1 계산 */
export function computeGarrison(barracksCount = CASTLE_STANDARD.barracks.default, opts = 1) {
  const B = CASTLE_STANDARD.barracks;
  const tier = clamp(Math.round(typeof opts === 'object' && opts ? (opts.tier ?? 1) : opts), 1, 3);
  const n = clamp(Math.round(Number(barracksCount) || 0), B.min, B.max);
  const per = B.troopsPerBarracks[tier];
  const troops = n * per;
  return {
    barracksCount: n, tier,
    tierLabel: tier === 1 ? '견습 민병대' : tier === 2 ? '정규 숙련병' : '정예 왕립 기사단',
    troopsPerBarracks: per, troops, wallPosting: troops,
    squads: Math.ceil(troops / 12), perBarracksDelta: B.troopsPerBarracks[1],
    maxTroops: B.max * per
  };
}

/** 모듈형 4m 그리드 성채 키트 빌더 — 개별 모듈을 직접 조립할 때 사용 */
export function createCastleKit(opts = {}) {
  const styleId = STYLE_IDS.includes(opts.style) ? opts.style : 'royal';
  const meta = CASTLE_STYLES[styleId];
  const seed = (opts.seed ?? DEFAULT_SEED) >>> 0;
  const ownStyle = opts.materials ? null : createCastleStyle(styleId, { seed });
  const mats = opts.materials || ownStyle.materials;
  const ctx = { styleId, meta, mats, seed, flameSpriteMat: opts.flameSpriteMat || null };
  return {
    moduleId: MODULE_ID, version: MODULE_VERSION, style: styleId, meta, ctx,
    grid: GRID, standard: CASTLE_STANDARD, catalog: MODULE_CATALOG,
    materials: mats, stylePack: ownStyle,
    buildWall: (o) => buildWallModule(ctx, o),
    buildWallCorner: () => buildWallCorner(ctx),
    buildRoundTower: (o) => buildRoundTower(ctx, o),
    buildSquareTower: (o) => buildSquareTower(ctx, o),
    buildBartizan: (o) => buildBartizan(ctx, o),
    buildGatehouse: (o) => buildGatehouse(ctx, o),
    buildChurch: () => buildChurch(ctx),
    buildKeep: () => buildKeep(ctx),
    buildBarracks: (lv) => buildBarracks(ctx, lv),
    buildWell: () => buildWell(ctx), buildShed: () => buildShed(ctx), buildCart: () => buildCart(ctx),
    buildTrainingDummy: () => buildTrainingDummy(ctx), buildWeaponRack: () => buildWeaponRack(ctx),
    buildStakeBarricade: (len) => buildStakeBarricade(ctx, len), buildPalisade: (len) => buildPalisade(ctx, len),
    buildTorchStand: () => buildTorchStand(ctx), buildWallStairs: () => buildWallStairs(ctx),
    computeGarrison,
    dispose() { if (ownStyle) ownStyle.dispose(); }
  };
}

/** 성채 표준 컴포지션 — 양식 3종 원클릭 전환 · 성문 개폐 · 막사 증설 · 장미창 투사 · 주변 조경 */
export function createCastleComposition(opts = {}) {
  const seed = (opts.seed ?? DEFAULT_SEED) >>> 0;
  let activeStyle = STYLE_IDS.includes(opts.style) ? opts.style : 'royal';
  const root = new THREE.Group();
  root.name = 'CastleKitComposition';

  // 공용 불꽃 텍스처·스프라이트 머티리얼
  const flameTex = makeFlameTexture();
  const flameSpriteMat = new THREE.SpriteMaterial({ map: flameTex, color: 0xffb45e, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.95 });
  flameSpriteMat.name = 'castle_flame_sprite';

  // ① 양식 3종 스타일 팩 + ② 조립
  const stylePacks = {};
  const assemblies = {};
  for (const id of STYLE_IDS) {
    const pack = createCastleStyle(id, { seed, sharedFlameTex: flameTex, textureSize: opts.textureSize });
    stylePacks[id] = pack;
    const ctx = { styleId: id, meta: CASTLE_STYLES[id], mats: pack.materials, seed: (seed ^ hashSeed('asm:' + id)) >>> 0, flameSpriteMat, stakes: opts.stakes };
    const asm = buildAssembly(ctx);
    asm.group.visible = (activeStyle === id);
    assemblies[id] = asm;
    root.add(asm.group);
  }

  // ③ 환경(지형·해자·바위·수목) — 양식 공통 1회
  const env = buildEnvironment(seed);
  root.add(env.group);

  // ④ 조명 리그 — 라이트 개수 고정(양식 전환 시 intensity만 토글 → 셰이더 재컴파일 0)
  const lightRig = new THREE.Group();
  lightRig.name = 'CastleLightRig';
  const roseSpot = new THREE.SpotLight(0xfff0d8, 0, 46, CASTLE_STANDARD.rose.angle, 0.55, CASTLE_STANDARD.rose.decay);
  roseSpot.name = 'RoseWindowSpot';
  roseSpot.position.set(ROSE_SPOT.x, ROSE_SPOT.y, ROSE_SPOT.z);
  roseSpot.target.position.set(ROSE_SPOT.tx, ROSE_SPOT.ty, ROSE_SPOT.tz);
  roseSpot.castShadow = true;
  roseSpot.shadow.mapSize.set(1024, 1024);
  roseSpot.shadow.camera.near = 1; roseSpot.shadow.camera.far = 46;
  roseSpot.shadow.bias = -0.0007;
  lightRig.add(roseSpot); lightRig.add(roseSpot.target);
  const gateLights = [-1, 1].map((sx, i) => {
    const l = new THREE.PointLight(0xffa258, 0, 15, 2);
    l.name = 'GateTorchLight' + (i ? 'R' : 'L');
    l.position.set(sx * 3.45, 5.7, GATE_Z + 4.3);
    lightRig.add(l); return l;
  });
  const yardLight = new THREE.PointLight(0xffb066, 0, 30, 2);
  yardLight.name = 'YardLight'; yardLight.position.set(8.0, 5.2, 9.0);
  lightRig.add(yardLight);
  const keepLight = new THREE.PointLight(0xffa860, 0, 30, 2);
  keepLight.name = 'KeepLight'; keepLight.position.set(KEEP_POS.x, 15.5, KEEP_POS.z + 10.0);
  lightRig.add(keepLight);
  root.add(lightRig);

  // ⑤ 상태
  const state = {
    style: activeStyle, gateT: 1, gateTarget: 1,
    barracksCount: clamp(opts.barracks ?? CASTLE_STANDARD.barracks.default, CASTLE_STANDARD.barracks.min, CASTLE_STANDARD.barracks.max),
    roseOn: opts.rose !== false, time: 0
  };
  function applyGateToAll(t, immediate = true) {
    state.gateT = clamp(t, 0, 1);
    for (const id of STYLE_IDS) {
      const g = assemblies[id].gate;
      g.setTarget(state.gateTarget, false);
      g.apply(state.gateT);
      g.target = state.gateTarget;
    }
  }
  function applyBarracksVisibility() {
    for (const id of STYLE_IDS) {
      assemblies[id].barracksGroups.forEach((bg, i) => { bg.visible = i < state.barracksCount; });
    }
  }
  function applyStyleSideEffects() {
    const meta = CASTLE_STYLES[state.style];
    env.terrainMat.color.setHex(meta.grassTint);
    env.waterMat.color.setHex(meta.waterColor);
    roseSpot.map = stylePacks[state.style].textures.rose.map;
    roseSpot.intensity = state.roseOn ? meta.roseIntensity : 0;
    const warm = meta.warmIntensity;
    gateLights.forEach((l) => { l.intensity = 12 * warm; });
    yardLight.intensity = 14 * warm;
    keepLight.intensity = (state.style === 'ironclad' ? 20 : 10) * warm;
  }
  function setStyle(id) {
    if (!STYLE_IDS.includes(id)) return state.style;
    state.style = id;
    for (const k of STYLE_IDS) assemblies[k].group.visible = (k === id);
    // 활성 어셈블리의 성문을 현재 상태로 즉시 동기화
    const g = assemblies[id].gate;
    g.t = state.gateT; g.target = state.gateTarget; g.apply(state.gateT);
    g.target = state.gateTarget;
    applyBarracksVisibility();
    applyStyleSideEffects();
    return state.style;
  }
  function setGate(level, o = {}) {
    const t = clamp(level, 0, 1);
    state.gateTarget = t;
    if (o.immediate) {
      applyGateToAll(t, true);
    } else {
      for (const k of STYLE_IDS) { assemblies[k].gate.target = t; }
    }
    if (o.immediate) applyGateToAll(t, true);
    return getGateState();
  }
  function openGate(o = {}) { return setGate(1, o); }
  function closeGate(o = {}) { return setGate(0, o); }
  function toggleGate(o = {}) { return setGate(state.gateTarget > 0.5 ? 0 : 1, o); }
  function getGateState() {
    const g = assemblies[state.style].gate;
    const s = g.getState();
    return { ...s, target: state.gateTarget, style: state.style };
  }
  function setBarracksCount(n) {
    state.barracksCount = clamp(Math.round(Number(n) || 0), CASTLE_STANDARD.barracks.min, CASTLE_STANDARD.barracks.max);
    applyBarracksVisibility();
    return computeGarrison(state.barracksCount);
  }
  function addBarracks(delta = 1) { return setBarracksCount(state.barracksCount + delta); }
  function setRoseProjection(on) {
    state.roseOn = !!on;
    roseSpot.intensity = state.roseOn ? CASTLE_STYLES[state.style].roseIntensity : 0;
    return roseSpot.intensity;
  }
  function update(dt = 0.016) {
    const d = clamp(dt, 0, 0.1);
    state.time += d;
    const g = assemblies[state.style].gate;
    g.target = state.gateTarget;
    g.update(d);
    state.gateT = g.t;
    // 불꽃 일렁임(스프라이트 스케일 + 점광 강도)
    const t = state.time;
    const asm = assemblies[state.style];
    for (const s of asm.sprites) {
      const base = s.userData.baseScale, ph = s.userData.phase || 0;
      const k = 1 + 0.1 * Math.sin(t * 11 + ph) + 0.06 * Math.sin(t * 23.7 + ph * 1.7);
      s.scale.set(base * 1.55 * k, base * 2.15 * k, 1);
    }
    const meta = CASTLE_STYLES[state.style];
    const warm = meta.warmIntensity;
    const fl = 0.9 + 0.1 * Math.sin(t * 9.3);
    gateLights.forEach((l, i) => { l.intensity = 12 * warm * fl * (1 + 0.06 * Math.sin(t * 13 + i)); });
    yardLight.intensity = 14 * warm * fl;
    keepLight.intensity = (state.style === 'ironclad' ? 20 : 10) * warm * fl;
    env.update(d);
    return state;
  }
  function getStats() {
    const meta = CASTLE_STYLES[state.style];
    const asm = assemblies[state.style];
    return {
      moduleId: MODULE_ID, version: MODULE_VERSION, style: state.style, styleIndex: meta.index,
      catalogCount: MODULE_CATALOG.length,
      modules: { ...asm.counts, gatehouse: 1, keep: 1, church: 1, barracks: state.barracksCount, catalog: MODULE_CATALOG.length },
      tris: asm.stats.tris + env.stats.terrainTris, meshes: asm.stats.meshes,
      fires: asm.fires.length, roseSpot: { intensity: roseSpot.intensity, decay: roseSpot.decay, map: !!roseSpot.map, castShadow: roseSpot.castShadow },
      gate: getGateState(), garrison: computeGarrison(state.barracksCount),
      environment: env.stats, styleStats: stylePacks[state.style].stats
    };
  }
  function getAnchors() {
    return { ...assemblies[state.style].anchors, roseSpot: { ...ROSE_SPOT } };
  }
  function gateCollider() {
    const gs = getGateState();
    return { x: 0, y: 0, z: GATE_Z, halfW: GRID.gateWidth / 2, halfD: 3.4, blocking: gs.colliderBlocking, passable: gs.passable };
  }

  // 초기 상태 반영
  applyBarracksVisibility();
  applyStyleSideEffects();
  assemblies[activeStyle].group.visible = true;
  for (const id of STYLE_IDS) { assemblies[id].gate.apply(1); assemblies[id].gate.target = 1; }

  const api = {
    moduleId: MODULE_ID, version: MODULE_VERSION, seed,
    group: root, env, assemblies, stylePacks, lightRig, roseSpot, gateLights, yardLight, keepLight,
    anchors: getAnchors(),
    get style() { return state.style; },
    get state() { return { ...state }; },
    styles: STYLE_IDS, styleMeta: CASTLE_STYLES, standard: CASTLE_STANDARD, catalog: MODULE_CATALOG,
    setStyle, setGate, openGate, closeGate, toggleGate, getGateState,
    setBarracksCount, addBarracks, getGarrison: () => computeGarrison(state.barracksCount),
    setRoseProjection, update, getStats, getAnchors, gateCollider,
    dispose() {
      root.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
      for (const id of STYLE_IDS) stylePacks[id].dispose();
      env.dispose();
      flameSpriteMat.dispose(); flameTex.dispose();
      roseSpot.dispose();
      gateLights.forEach((l) => l.dispose()); yardLight.dispose(); keepLight.dispose();
    }
  };
  return api;
}

export default Object.freeze({
  MODULE_ID, MODULE_VERSION, DEFAULT_SEED, GRID, STYLE_IDS, CASTLE_STYLES, STYLE_CATALOG, MODULE_CATALOG, CASTLE_STANDARD,
  createCastleStyle, createCastleKit, createCastleComposition, computeGarrison, castleTerrainHeight
});


