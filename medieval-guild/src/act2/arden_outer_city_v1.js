/* ═════════════════════════════════════════════════════════════════════════════
   《다크 솔트 : 꺼져가는 등불의 순례》 2막 — 아덴성 외곽 대도시 1단계 (중세도시학)
   arden_outer_city_v1.js  (2026-12-29 · 격리 모듈 · 기존 act1.html 0줄 충돌)

   설계 기준
     · notes/medieval-urbanism-and-quadruped-rig.md (카르카손·로텐부르크 중세 도시학)
     · src/shared/dark_salt_arden_urbanism_data_v1.js (제미나이 Batch 13 배치·경로 데이터)
     · downloads/arden-outer-city-honest-webgl-full.png (확정 WebGL 목표 기준선 구도)

   구성
     지형   : 도시 대지(+0.45) · 습식 해자(74~84m) · 구불구불 강 12구간 · 절벽 위 내성 대지(+8.5m)
     방어   : 외성벽(r=68 · 기단 경사면 · 총안) + 내성벽(r=50) + 츠빙거(완충 회랑)
              원형 탑 8+12기 (원뿔 슬레이트 지붕) · 바비칸 쌍탑 성문 · 도개교 2기 · 문루 아치 4기
     내성   : 절벽 바위 기단 위 성채 성벽(r=15) + 망루 4기 + 4모서리 소탑 사각 천수각 · 석조 계단
     광장   : 2단 석조 분수 · 고딕 대성당(종탑 첨탑 최고점) · 길드홀 · 시장 노점 4 · 우물
     시가   : 부르가주 필지 28채(1층 석조 + 2·3층 목조 제티 돌출 + 슬레이트/점토 기와 + 호박빛 창문)
              + 내부 중정 4곳 + 골목 담장
     포부르 : 강변 부두 · 하역 크레인 · 창고 · 마구간 · 회전 풍차 2기 · 노란 밀밭 3곳 · 민가 클러스터
     대기   : 황혼 역광 DirectionalLight · FogExp2 · ACES tone mapping · 절차 PBR 텍스처 512/256
   ═════════════════════════════════════════════════════════════════════════════ */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  ARDEN_URBANISM_DATA, getLotCorners, createSeededRng,
  MODULE_ID as URBANISM_MODULE_ID, MODULE_VERSION as URBANISM_MODULE_VERSION
} from '../shared/dark_salt_arden_urbanism_data_v1.js';

export const MODULE_ID = 'arden_outer_city_v1';
export const MODULE_VERSION = '1.0.0';
export const URBANISM_DATA = ARDEN_URBANISM_DATA;
export { URBANISM_MODULE_ID, URBANISM_MODULE_VERSION };

const D = ARDEN_URBANISM_DATA;
const G = 0.45;                 // 도시 대지 높이
const WATER_Y = D.moat.waterSurfaceY; // -1.1
const BED_Y = -3.5;
const R_OUT = D.outerWall.radiusM;      // 68
const R_IN = D.innerWall.radiusM;       // 50
const T_OUT = D.outerWall.thicknessM;   // 2.8
const T_IN = D.innerWall.thicknessM;    // 3.2
const H_OUT = D.outerWall.heightM;      // 9.8
const H_IN = D.innerWall.heightM;       // 14.5
const MOAT_IN = D.moat.innerRadiusM;    // 74
const MOAT_OUT = D.moat.outerRadiusM;   // 84
const CIT = D.citadel;                  // center [0,-34] · elevationM 8.5 · wallRadiusM 15
const CIT_X = CIT.center[0], CIT_Z = CIT.center[1], CIT_Y = G + CIT.elevationM; // 8.95? → 8.5 상단
const CIT_TOP = 8.5;
const PLAZA = D.marketSquare;
const WORLD_R = 118;                    // 플레이어 이동 반경 상한

/* 강 12구간 (ax, az, bx, bz, 반폭 m) — JS 지형·GLSL 물 셰이더가 같은 표를 읽는다 */
const RIVER = Object.freeze([
  [-8, -230, -12, -170, 15],
  [-12, -170, -30, -122, 14],
  [-30, -122, -50, -68, 13],
  [116, -150, 114, -70, 13],
  [114, -70, 114, -20, 12],
  [114, -20, 114, 24, 12],
  [114, 24, 124, 74, 13],
  [124, 74, 150, 130, 14],
  [150, 130, 196, 190, 15],
  [54, 64.4, 68, 92, 11],
  [68, 92, 86, 124, 11.5],
  [86, 124, 108, 164, 12.5]
]);

/* ═════════════════════════════════════════════════════════════════════════════
   0. 절차 노이즈 · 결정론 (Math.random 0)
   ═════════════════════════════════════════════════════════════════════════════ */
function mod(a, n) { return ((a % n) + n) % n; }
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function c8(v) { return Math.max(0, Math.min(255, Math.round(v * 255))); }
function smoothT(a, b, x) { const t = clamp01((x - a) / (b - a || 1)); return t * t * (3 - 2 * t); }
function hash2i(x, y, seed) {
  let h = Math.imul((x | 0) + 1013, 374761393) ^ Math.imul((y | 0) + 7919, 668265263) ^ Math.imul((seed | 0) + 17, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16;
  return ((h >>> 0) % 100003) / 100003;
}
function tileNoise(u, v, period, seed) {
  const x = u * period, y = v * period, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const xa = mod(x0, period), xb = mod(x0 + 1, period), ya = mod(y0, period), yb = mod(y0 + 1, period);
  const a = hash2i(xa, ya, seed), b = hash2i(xb, ya, seed), c = hash2i(xa, yb, seed), d = hash2i(xb, yb, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function tileFbm(u, v, period, seed, oct = 3) {
  let s = 0, amp = 1, norm = 0, p = period;
  for (let o = 0; o < oct; o++) { s += amp * tileNoise(u, v, p, seed + o * 131); norm += amp; amp *= 0.5; p *= 2; }
  return s / norm;
}
function rnd(seed) { const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); }

/* ═════════════════════════════════════════════════════════════════════════════
   1. 지형 · 수심 함수 (메시 · 충돌 · GLSL 셰이더 공용)
   ═════════════════════════════════════════════════════════════════════════════ */
function segDist(px, pz, s) {
  const ax = s[0], az = s[1], bx = s[2], bz = s[3];
  const dx = bx - ax, dz = bz - az;
  const t = clamp01(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
/** 수면 아래 정도 0..1 (해자 환상 + 강 12구간) — terrain 과 GLSL 이 같은 곡선을 쓴다 */
function waterDepth(x, z) {
  const r = Math.hypot(x, z);
  let f = smoothT(MOAT_IN - 1.6, MOAT_IN + 1.6, r) * (1 - smoothT(MOAT_OUT - 1.6, MOAT_OUT + 1.6, r));
  for (const s of RIVER) {
    const d = segDist(x, z, s);
    const k = 1 - smoothT(s[4] - 2.2, s[4] + 1.0, d);
    if (k > f) f = k;
  }
  return clamp01(f);
}
function landHeight(x, z) {
  const r = Math.hypot(x, z);
  if (r < MOAT_IN) return G;
  const n = tileFbm((x + 400) / 420, (z + 400) / 420, 9, 811, 3);
  const slope = Math.min(7.5, Math.max(0, r - 86) * 0.042);
  return 0.62 + 1.25 * (n - 0.42) + slope * (0.35 + 0.95 * n);
}
function citadelFactor(x, z) {
  const dc = Math.hypot(x - CIT_X, z - CIT_Z);
  return 1 - smoothT(14.4, 21.5, dc);
}
function terrainHeight(x, z) {
  let h = (Math.hypot(x, z) < MOAT_IN) ? G : landHeight(x, z);
  const cf = citadelFactor(x, z);
  if (cf > 0) h += (CIT_TOP - h) * cf;
  const wd = waterDepth(x, z);
  if (wd > 0) h += (BED_Y - h) * wd;
  return h;
}
/** 석조 계단(내성 남문 → 시가지) 높이 */
function stairHeight(x, z) {
  if (Math.abs(x) > 2.3 || z < -19.8 || z > -10.4) return null;
  const t = clamp01((z + 10.4) / (-19.8 + 10.4));
  return G + (CIT_TOP - G) * t;
}
/** 플레이어 지면 높이 (도개교 · 계단 포함) */
function groundHeight(x, z) {
  if (Math.abs(x) <= 3.2 && z > 72.4 && z < 85.6) return 0.68;      // 남쪽 도개교
  if (Math.abs(z) <= 2.8 && x > 72.4 && x < 85.6) return 0.68;      // 동쪽 도개교
  const sh = stairHeight(x, z);
  if (sh !== null) return sh;
  return terrainHeight(x, z);
}

/* ═════════════════════════════════════════════════════════════════════════════
   2. 절차 PBR 텍스처 페인터 (외부 이미지 0 · 결정론 · 512/256)
   ═════════════════════════════════════════════════════════════════════════════ */
function makeTex(size, fn, tileM, name) {
  const rgba = new Uint8Array(size * size * 4), hgt = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const c = fn((x + 0.5) / size, v), i = (y * size + x) * 4;
      rgba[i] = c8(c[0]); rgba[i + 1] = c8(c[1]); rgba[i + 2] = c8(c[2]); rgba[i + 3] = 255;
      const hh = c8(c[3]); hgt[i] = hgt[i + 1] = hgt[i + 2] = hh; hgt[i + 3] = 255;
    }
  }
  const toCv = (buf) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    const ctx = cv.getContext('2d'); const img = ctx.createImageData(size, size); img.data.set(buf); ctx.putImageData(img, 0, 0);
    return cv;
  };
  const mk = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    t.name = name + (srgb ? '_map' : '_bump');
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / tileM, 1 / tileM);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.anisotropy = 4; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true;
    return t;
  };
  return { map: mk(toCv(rgba), true), bumpMap: mk(toCv(hgt), false) };
}

/* ① 아덴 석재 벽돌 — 3m 타일 · 4열×6행 애쉴러 (1.0×0.5m) */
function paintAshlar(u, v, seed = 311) {
  const rows = 6, cols = 4;
  const rv = v * rows, row = Math.floor(rv), fy = rv - row;
  const off = (row % 2) * 0.5 + (mod(row, 3)) * 0.13;
  const cu = u * cols + off, col = Math.floor(cu), fx = cu - col;
  const rc = mod(row, rows), cc = mod(col, cols);
  const dx = Math.min(fx, 1 - fx) * (3 / cols), dy = Math.min(fy, 1 - fy) * (3 / rows);
  const edge = Math.min(dx, dy);
  const jt = 1 - smoothT(0.012, 0.05, edge);
  const r1 = hash2i(cc, rc, seed + 5), r2 = hash2i(cc, rc, seed + 17), r3 = hash2i(cc, rc, seed + 23);
  const nMac = tileFbm(u, v, 3, seed + 31, 3), nMid = tileFbm(u, v, 11, seed + 43, 2), nFin = tileFbm(u, v, 40, seed + 57, 2);
  const pal = [[0.605, 0.585, 0.545], [0.535, 0.525, 0.495], [0.640, 0.610, 0.555], [0.500, 0.490, 0.465], [0.575, 0.550, 0.500]];
  const pa = pal[Math.floor(r1 * pal.length) % pal.length], pb = pal[Math.floor(r2 * pal.length) % pal.length];
  const mx = 0.4 * r3;
  const bevel = smoothT(0.0, 0.085, edge);
  const shade = (0.80 + 0.20 * bevel) * (0.88 + 0.24 * nMac) * (0.92 + 0.16 * nMid) * (0.95 + 0.10 * nFin) * (0.88 + 0.24 * r2);
  let r = (pa[0] + (pb[0] - pa[0]) * mx) * shade, g = (pa[1] + (pb[1] - pa[1]) * mx) * shade, b = (pa[2] + (pb[2] - pa[2]) * mx) * shade;
  // 세로 빗물 얼룩
  const streak = tileFbm(u * 2.0, v * 0.5, 6, seed + 71, 2);
  const st = clamp01((streak - 0.55) * 2.2) * 0.16;
  r *= 1 - st; g *= 1 - st; b *= 1 - st;
  // 줄눈 — 어두운 회색 모르타르 + 이끼
  const jn = 0.72 + 0.3 * nMid;
  let jr = 0.30 * jn, jg = 0.285 * jn, jb = 0.26 * jn;
  const moss = clamp01((tileFbm(u, v, 4, seed + 83, 2) - 0.56) * 2.4) * (0.4 + 0.6 * nFin);
  jr += (0.21 - jr) * moss * 0.7; jg += (0.27 - jg) * moss * 0.7; jb += (0.15 - jb) * moss * 0.7;
  const outR = r + (jr - r) * jt, outG = g + (jg - g) * jt, outB = b + (jb - b) * jt;
  const hs = 0.50 + 0.30 * bevel + 0.10 * (nMid - 0.5) + 0.06 * (nFin - 0.5);
  const hj = 0.16 + 0.08 * nMid;
  return [clamp01(outR), clamp01(outG), clamp01(outB), clamp01(hs + (hj - hs) * jt)];
}

/* ② 부정형 판석/코블스톤 — 4m 타일 (act1-west-village 판석 PBR 계열) */
function paintFlagstone(u, v, seed = 7411) {
  const Gg = 6, gx = u * Gg, gy = v * Gg, cx = Math.floor(gx), cy = Math.floor(gy);
  let f1 = 9, f2 = 9, cid = 0, ox1 = 0, oy1 = 0;
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
    const nx = cx + ox, ny = cy + oy, wxn = mod(nx, Gg), wyn = mod(ny, Gg);
    const jx = 0.16 + 0.68 * hash2i(wxn, wyn, seed + 3), jy = 0.16 + 0.68 * hash2i(wxn, wyn, seed + 17);
    const dx = gx - (nx + jx), dy = gy - (ny + jy), d = Math.hypot(dx, dy);
    if (d < f1) { f2 = f1; f1 = d; cid = wxn + wyn * Gg + 1; ox1 = dx; oy1 = dy; }
    else if (d < f2) f2 = d;
  }
  const edge = f2 - f1;
  const nMacro = tileFbm(u, v, 4, seed + 21, 2), nMid = tileFbm(u, v, 12, seed + 33, 2), nFine = tileFbm(u, v, 44, seed + 45, 2);
  const jointW = 0.030 + 0.030 * nMid + 0.016 * nMacro;
  const jointT = 1 - smoothT(jointW, jointW + 0.046, edge);
  const pal = [[0.60, 0.565, 0.505], [0.535, 0.515, 0.475], [0.635, 0.585, 0.495], [0.49, 0.475, 0.445], [0.58, 0.54, 0.46], [0.56, 0.53, 0.50]];
  const r1 = hash2i(cid, 11, seed + 5), r2 = hash2i(cid, 23, seed + 9), r3 = hash2i(cid, 37, seed + 13);
  const pa = pal[Math.floor(r1 * pal.length) % pal.length], pb = pal[Math.floor(r2 * pal.length) % pal.length];
  const mixv = 0.35 * r3;
  const baseR = pa[0] + (pb[0] - pa[0]) * mixv, baseG = pa[1] + (pb[1] - pa[1]) * mixv, baseB = pa[2] + (pb[2] - pa[2]) * mixv;
  const bevel = smoothT(0.0, 0.17, edge);
  const tilt = 1 + (ox1 * 0.06 + oy1 * 0.09) * 0.6;
  const shade = (0.83 + 0.17 * bevel) * (0.90 + 0.2 * nMacro) * (0.93 + 0.14 * nMid) * (0.96 + 0.08 * nFine) * (0.87 + 0.26 * r2) * tilt;
  let sr = baseR * shade + (nFine - 0.5) * 0.055, sg = baseG * shade + (nFine - 0.5) * 0.05, sb = baseB * shade + (nFine - 0.5) * 0.04;
  const dustT = (1 - bevel) * clamp01((tileFbm(u, v, 7, seed + 55, 2) - 0.42) * 1.8) * 0.55;
  sr += (0.40 - sr) * dustT; sg += (0.35 - sg) * dustT; sb += (0.27 - sb) * dustT;
  const jn = 0.86 + 0.32 * nMid;
  let jr = 0.30 * jn, jg = 0.265 * jn, jb = 0.21 * jn;
  const mossT = clamp01((tileFbm(u, v, 5, seed + 77, 2) - 0.56) * 2.6) * (0.55 + 0.45 * nFine);
  jr += (0.20 - jr) * mossT * 0.7; jg += (0.255 - jg) * mossT * 0.7; jb += (0.125 - jb) * mossT * 0.7;
  const r = sr + (jr - sr) * jointT, g = sg + (jg - sg) * jointT, b = sb + (jb - sb) * jointT;
  const hs = 0.34 + 0.5 * bevel + 0.09 * (nMid - 0.5) + 0.05 * (nFine - 0.5), hj = 0.10 + 0.08 * nMid + 0.05 * nFine;
  return [clamp01(r), clamp01(g), clamp01(b), clamp01(hs + (hj - hs) * jointT)];
}

/* ③ 슬레이트(짙은 청회) 기와 — 2m 타일 */
function paintSlate(u, v, seed = 515) {
  const rows = 10, cols = 7;
  const rv = v * rows, row = Math.floor(rv), fy = rv - row;
  const cu = u * cols + (row % 2) * 0.5, col = Math.floor(cu), fx = cu - col;
  const rc = mod(row, rows), cc = mod(col, cols);
  const r1 = hash2i(cc, rc, seed + 3), r2 = hash2i(cc, rc, seed + 11);
  const n = tileFbm(u, v, 14, seed + 27, 2);
  const gapX = 1 - smoothT(0.0, 0.07, Math.min(fx, 1 - fx));
  const edgeY = 1 - smoothT(0.0, 0.14, 1 - fy); // 아래 처마 끝 어두운 겹침
  let r = 0.285 + 0.085 * r1 + 0.035 * (n - 0.5), g = 0.325 + 0.085 * r1 + 0.035 * (n - 0.5), b = 0.385 + 0.095 * r1 + 0.04 * (n - 0.5);
  // 처마 끝 하이라이트 (아래로 갈수록 밝은 판 끝)
  const hi = smoothT(0.72, 0.96, fy) * 0.10;
  r += hi; g += hi; b += hi * 1.05;
  r *= 1 - gapX * 0.45 - edgeY * 0.35; g *= 1 - gapX * 0.45 - edgeY * 0.35; b *= 1 - gapX * 0.45 - edgeY * 0.35;
  const h = 0.30 + 0.35 * fy + 0.15 * r2 - gapX * 0.2;
  return [clamp01(r), clamp01(g), clamp01(b), clamp01(h)];
}

/* ④ 점토 기와(테라코타) — 2.4m 타일 */
function paintTerracotta(u, v, seed = 627) {
  const rows = 8, cols = 7;
  const rv = v * rows, row = Math.floor(rv), fy = rv - row;
  const cu = u * cols + (row % 2) * 0.5, col = Math.floor(cu), fx = cu - col;
  const rc = mod(row, rows), cc = mod(col, cols);
  const r1 = hash2i(cc, rc, seed + 3), r2 = hash2i(cc, rc, seed + 19);
  const n = tileFbm(u, v, 12, seed + 31, 2);
  const gapX = 1 - smoothT(0.0, 0.08, Math.min(fx, 1 - fx));
  const edgeY = 1 - smoothT(0.0, 0.16, 1 - fy);
  const bulge = 0.5 + 0.5 * Math.sin(fx * Math.PI);
  let r = 0.575 + 0.11 * r1 + 0.04 * (n - 0.5), g = 0.315 + 0.075 * r1 + 0.03 * (n - 0.5), b = 0.19 + 0.05 * r1 + 0.02 * (n - 0.5);
  const hi = smoothT(0.70, 0.95, fy) * 0.09 + bulge * 0.05;
  r += hi; g += hi * 0.8; b += hi * 0.6;
  r *= 1 - gapX * 0.45 - edgeY * 0.30; g *= 1 - gapX * 0.45 - edgeY * 0.30; b *= 1 - gapX * 0.45 - edgeY * 0.30;
  const h = 0.28 + 0.35 * fy + 0.22 * bulge + 0.1 * r2 - gapX * 0.2;
  return [clamp01(r), clamp01(g), clamp01(b), clamp01(h)];
}

/* ⑤ 회반죽 — 3m 타일 */
function paintPlaster(u, v, seed = 733) {
  const n1 = tileFbm(u, v, 3, seed, 3), n2 = tileFbm(u, v, 9, seed + 13, 2), nf = tileFbm(u, v, 40, seed + 29, 2);
  const shade = 0.86 + 0.20 * n1 + 0.10 * (n2 - 0.5) + 0.05 * (nf - 0.5);
  let r = 0.845 * shade, g = 0.785 * shade, b = 0.665 * shade;
  const damp = smoothT(0.54, 0.72, tileFbm(u, v, 2, seed + 41, 2)) * 0.34;
  r += (0.55 - r) * damp; g += (0.50 - g) * damp; b += (0.40 - b) * damp;
  const crack = smoothT(0.0, 0.010, 0.010 - Math.abs(tileFbm(u, v, 9, seed + 53, 2) - 0.5)) * 0.20;
  r *= 1 - crack; g *= 1 - crack; b *= 1 - crack;
  return [clamp01(r), clamp01(g), clamp01(b), clamp01(0.42 + 0.34 * n1 + 0.12 * nf - crack * 0.3)];
}

/* ⑥ 목재 판자(세로결) — 2m 타일 */
function paintWood(u, v, seed = 839) {
  const cols = 8, cu = u * cols, col = Math.floor(cu), fx = cu - col, cc = mod(col, cols);
  const r1 = hash2i(cc, 7, seed + 3), r2 = hash2i(cc, 13, seed + 11);
  const gap = 1 - smoothT(0.0, 0.10, Math.min(fx, 1 - fx));
  const grain = tileFbm(u * 3.0, v * 0.5, 18, seed + 23, 3);
  const shade = 0.80 + 0.25 * grain + 0.10 * r1;
  let r = 0.335 * shade, g = 0.235 * shade, b = 0.145 * shade;
  r *= 1 - gap * 0.55; g *= 1 - gap * 0.55; b *= 1 - gap * 0.55;
  return [clamp01(r), clamp01(g), clamp01(b), clamp01(0.4 + 0.3 * grain + 0.2 * r2 - gap * 0.25)];
}

/* ⑦ 잔디 — 8m 타일 */
function paintGrass(u, v, seed = 947) {
  const n1 = tileFbm(u, v, 4, seed, 3), n2 = tileFbm(u, v, 14, seed + 17, 3), n3 = tileFbm(u, v, 48, seed + 37, 2);
  const dry = smoothT(0.52, 0.70, tileFbm(u, v, 3, seed + 51, 2));
  let r = 0.33 + 0.12 * n2 + 0.05 * (n3 - 0.5), g = 0.455 + 0.11 * n2 + 0.05 * (n3 - 0.5), b = 0.20 + 0.06 * n2;
  r += (0.56 - r) * dry * 0.45; g += (0.52 - g) * dry * 0.45; b += (0.30 - b) * dry * 0.45;
  const s = 0.86 + 0.30 * n1;
  return [clamp01(r * s), clamp01(g * s), clamp01(b * s), clamp01(0.4 + 0.3 * n2 + 0.3 * n3)];
}

/* ⑧ 밀밭 — 4m 타일 */
function paintWheat(u, v, seed = 1051) {
  const n1 = tileFbm(u, v, 5, seed, 3), n2 = tileFbm(u, v, 22, seed + 13, 2);
  const row = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 16 + n1 * 3.0);
  const s = 0.80 + 0.30 * n1 + 0.14 * (row - 0.5) + 0.08 * (n2 - 0.5);
  return [clamp01(0.80 * s), clamp01(0.655 * s), clamp01(0.30 * s), clamp01(0.35 + 0.4 * row + 0.2 * n2)];
}

/* ⑨ 절벽 바위 — 6m 타일 */
function paintRock(u, v, seed = 1153) {
  const strata = tileFbm(u * 0.6, v * 2.4, 6, seed, 3), n1 = tileFbm(u, v, 5, seed + 19, 3), n2 = tileFbm(u, v, 20, seed + 41, 2);
  const band = 0.5 + 0.5 * Math.sin((v * 7 + strata * 2.2) * Math.PI * 2);
  const s = 0.72 + 0.34 * n1 + 0.22 * (band - 0.5) + 0.10 * (n2 - 0.5);
  const moss = smoothT(0.60, 0.76, tileFbm(u, v, 4, seed + 61, 2)) * 0.22;
  let r = 0.475 * s, g = 0.435 * s, b = 0.385 * s;
  r += (0.24 - r) * moss; g += (0.30 - g) * moss; b += (0.17 - b) * moss;
  return [clamp01(r), clamp01(g), clamp01(b), clamp01(0.35 + 0.35 * n1 + 0.3 * band)];
}

/* ⑩ 초가 — 3m 타일 */
function paintThatch(u, v, seed = 1259) {
  const cols = 10, rv = v * 4, row = Math.floor(rv), fy = rv - row;
  const grain = tileFbm(u * 6.0, v * 0.6, 14, seed, 3), n = tileFbm(u, v, 6, seed + 23, 2);
  const edge = 1 - smoothT(0.0, 0.2, 1 - fy);
  const s = (0.78 + 0.34 * grain + 0.12 * n) * (1 - edge * 0.35);
  return [clamp01(0.63 * s), clamp01(0.50 * s), clamp01(0.28 * s), clamp01(0.3 + 0.4 * grain + 0.25 * fy)];
}

/* ⑪ 흙길 — 5m 타일 */
function paintDirt(u, v, seed = 1361) {
  const n1 = tileFbm(u, v, 4, seed, 3), n2 = tileFbm(u, v, 16, seed + 17, 3), nf = tileFbm(u, v, 48, seed + 31, 2);
  const s = 0.80 + 0.30 * n1 + 0.14 * (n2 - 0.5) + 0.10 * (nf - 0.5);
  const peb = smoothT(0.66, 0.80, nf);
  let r = 0.505 * s, g = 0.415 * s, b = 0.295 * s;
  r += (0.56 - r) * peb * 0.6; g += (0.52 - g) * peb * 0.6; b += (0.44 - b) * peb * 0.6;
  return [clamp01(r), clamp01(g), clamp01(b), clamp01(0.35 + 0.3 * n1 + 0.3 * n2)];
}

/* ⑫ 아덴 왕실 청금 문장 배너 (128×256) */
function makeBannerTexture() {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256;
  const x = cv.getContext('2d');
  const grd = x.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#22386a'); grd.addColorStop(0.55, '#1b2e59'); grd.addColorStop(1, '#152449');
  x.fillStyle = grd; x.fillRect(0, 0, 128, 236);
  x.beginPath(); x.moveTo(0, 236); x.lineTo(128, 236); x.lineTo(128, 256);
  for (let i = 0; i < 5; i++) { x.lineTo(128 - (i + 0.5) * 25.6, 244); x.lineTo(128 - (i + 1) * 25.6, 256); }
  x.closePath(); x.fillStyle = '#152449'; x.fill();
  x.strokeStyle = '#e2b453'; x.lineWidth = 7; x.strokeRect(5, 5, 118, 226);
  x.strokeStyle = 'rgba(226,180,83,0.55)'; x.lineWidth = 2; x.strokeRect(14, 14, 100, 208);
  x.fillStyle = '#e9bd5c'; x.strokeStyle = '#e9bd5c';
  x.beginPath(); x.moveTo(40, 78); x.lineTo(46, 52); x.lineTo(56, 68); x.lineTo(64, 44); x.lineTo(72, 68); x.lineTo(82, 52); x.lineTo(88, 78); x.closePath(); x.fill();
  x.fillRect(42, 80, 44, 8);
  x.lineWidth = 5; x.beginPath(); x.moveTo(64, 96); x.lineTo(64, 186); x.stroke();
  x.lineWidth = 4; x.beginPath(); x.moveTo(46, 108); x.lineTo(64, 122); x.lineTo(82, 108); x.stroke();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
function makeSmokeTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const x = cv.getContext('2d'); const g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(240,236,228,0.85)'); g.addColorStop(0.45, 'rgba(226,220,208,0.42)'); g.addColorStop(1, 'rgba(210,205,196,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}
function makeGlowTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const x = cv.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,236,190,1)'); g.addColorStop(0.35, 'rgba(255,196,110,0.55)'); g.addColorStop(1, 'rgba(255,160,70,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}

/* ═════════════════════════════════════════════════════════════════════════════
   3. 지오메트리 헬퍼 (미터 UV · 병합 배처)
   ═════════════════════════════════════════════════════════════════════════════ */
function scaleBoxUV(g, w, h, d) {
  const uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) { const f = Math.floor(i / 4); uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]); }
  return g;
}
function boxG(w, h, d) { return scaleBoxUV(new THREE.BoxGeometry(w, h, d), w, h, d); }
function scaleCylUV(g, r, h) {
  const uv = g.attributes.uv, circ = Math.PI * 2 * r;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * h);
  return g;
}
function cylG(rt, rb, h, seg = 12) { return scaleCylUV(new THREE.CylinderGeometry(rt, rb, h, seg, 1), Math.max(rt, rb), h); }
function openCylG(rt, rb, h, seg = 14) { return scaleCylUV(new THREE.CylinderGeometry(rt, rb, h, seg, 1, true), Math.max(rt, rb), h); }
function coneG(r, h, seg = 12) { return scaleCylUV(new THREE.ConeGeometry(r, h, seg), r, Math.hypot(r, h)); }
function circleG(r, seg = 48) {
  const g = new THREE.CircleGeometry(r, seg); g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * r, uv.getY(i) * 2 * r);
  return g;
}
function discWaterG(r, seg = 32) { return circleG(r, seg); }

/** 환형 성벽 링(속 찬 기둥 없음 — 외벽면·내벽면·상단면·양 끝 캡) — uv 미터 */
function ringWallG(rIn, rOut, y0, y1, th0, th1, seg = 96) {
  const P = [], N = [], U = [];
  const push = (x, y, z, nx, ny, nz, u, v) => { P.push(x, y, z); N.push(nx, ny, nz); U.push(u, v); };
  const rM = (rIn + rOut) / 2;
  for (let i = 0; i < seg; i++) {
    const a0 = th0 + (th1 - th0) * i / seg, a1 = th0 + (th1 - th0) * (i + 1) / seg;
    const s0 = Math.sin(a0), c0 = Math.cos(a0), s1 = Math.sin(a1), c1 = Math.cos(a1);
    const u0 = a0 * rM, u1 = a1 * rM;
    // 외벽면
    push(rOut * s0, y0, rOut * c0, s0, 0, c0, u0, y0); push(rOut * s1, y0, rOut * c1, s1, 0, c1, u1, y0); push(rOut * s1, y1, rOut * c1, s1, 0, c1, u1, y1);
    push(rOut * s0, y0, rOut * c0, s0, 0, c0, u0, y0); push(rOut * s1, y1, rOut * c1, s1, 0, c1, u1, y1); push(rOut * s0, y1, rOut * c0, s0, 0, c0, u0, y1);
    // 내벽면
    push(rIn * s0, y0, rIn * c0, -s0, 0, -c0, u0, y0); push(rIn * s1, y1, rIn * c1, -s1, 0, -c1, u1, y1); push(rIn * s1, y0, rIn * c1, -s1, 0, -c1, u1, y0);
    push(rIn * s0, y0, rIn * c0, -s0, 0, -c0, u0, y0); push(rIn * s0, y1, rIn * c0, -s0, 0, -c0, u0, y1); push(rIn * s1, y1, rIn * c1, -s1, 0, -c1, u1, y1);
    // 상단 통로면
    const x00 = rIn * s0, z00 = rIn * c0, x01 = rOut * s0, z01 = rOut * c0, x10 = rIn * s1, z10 = rIn * c1, x11 = rOut * s1, z11 = rOut * c1;
    push(x00, y1, z00, 0, 1, 0, x00, z00); push(x01, y1, z01, 0, 1, 0, x01, z01); push(x11, y1, z11, 0, 1, 0, x11, z11);
    push(x00, y1, z00, 0, 1, 0, x00, z00); push(x11, y1, z11, 0, 1, 0, x11, z11); push(x10, y1, z10, 0, 1, 0, x10, z10);
  }
  // 양 끝 수직 캡
  const cap = (th, sign) => {
    const s = Math.sin(th), c = Math.cos(th), nx = sign * c, nz = sign * -s;
    const x0i = rIn * s, z0i = rIn * c, x0o = rOut * s, z0o = rOut * c;
    push(x0i, y0, z0i, nx, 0, nz, 0, y0); push(x0o, y0, z0o, nx, 0, nz, rOut - rIn, y0); push(x0o, y1, z0o, nx, 0, nz, rOut - rIn, y1);
    push(x0i, y0, z0i, nx, 0, nz, 0, y0); push(x0o, y1, z0o, nx, 0, nz, rOut - rIn, y1); push(x0i, y1, z0i, nx, 0, nz, 0, y1);
  };
  cap(th0, 1); cap(th1, -1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  return g;
}

/** 성벽 기단 경사면(Glacis/Battered base) — 바깥면만 */
function slopeBandG(rBot, rTop, yBot, yTop, th0, th1, seg = 96, warp = null) {
  const P = [], N = [], U = [];
  const L = Math.hypot(rBot - rTop, yTop - yBot);
  const nR = (yTop - yBot) / L, nY = (rBot - rTop) / L;
  const push = (x, y, z, nx, ny, nz, u, v) => { P.push(x, y, z); N.push(nx, ny, nz); U.push(u, v); };
  const rM = (rBot + rTop) / 2;
  const wB = (a) => warp ? warp(a, 0) : 1, wT = (a) => warp ? warp(a, 1) : 1;
  for (let i = 0; i < seg; i++) {
    const a0 = th0 + (th1 - th0) * i / seg, a1 = th0 + (th1 - th0) * (i + 1) / seg;
    const s0 = Math.sin(a0), c0 = Math.cos(a0), s1 = Math.sin(a1), c1 = Math.cos(a1);
    const u0 = a0 * rM, u1 = a1 * rM;
    const rb0 = rBot * wB(a0), rb1 = rBot * wB(a1), rt0 = rTop * wT(a0), rt1 = rTop * wT(a1);
    push(rb0 * s0, yBot, rb0 * c0, nR * s0, nY, nR * c0, u0, 0); push(rb1 * s1, yBot, rb1 * c1, nR * s1, nY, nR * c1, u1, 0); push(rt1 * s1, yTop, rt1 * c1, nR * s1, nY, nR * c1, u1, L);
    push(rb0 * s0, yBot, rb0 * c0, nR * s0, nY, nR * c0, u0, 0); push(rt1 * s1, yTop, rt1 * c1, nR * s1, nY, nR * c1, u1, L); push(rt0 * s0, yTop, rt0 * c0, nR * s0, nY, nR * c0, u0, L);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  return g;
}

/** 아치 문루 패널 — 바깥 사각형에서 반원 아치 개구부를 뚫은 압출 (로컬: X 폭, Y 0..H, Z 두께) */
function archPanelG(W, H, openW, springY, depth) {
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2, -1.0); shape.lineTo(W / 2, -1.0); shape.lineTo(W / 2, H); shape.lineTo(-W / 2, H); shape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-openW / 2, -0.6); hole.lineTo(-openW / 2, springY); hole.absarc(0, springY, openW / 2, Math.PI, 0, true); hole.lineTo(openW / 2, -0.6); hole.closePath();
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 });
  g.translate(0, 0, -depth / 2);
  return g;
}

/** 박공 지붕(용마루 = 로컬 Z) — 지붕 경사면 2장 + 용마루 + 박공 삼각 벽 프리즘 */
function addGable(B, roofKey, wallKey, Mh, span, ridgeLen, yEave, roofH, overhang = 0.45) {
  const slope = Math.atan2(roofH, span / 2);
  const run = span / 2 + overhang, len = Math.hypot(run, roofH + overhang * Math.tan(slope));
  for (const sx of [-1, 1]) {
    const g = boxG(len, 0.24, ridgeLen + overhang * 2);
    const M = new THREE.Matrix4().multiplyMatrices(Mh, trsM(sx * run / 2, yEave + roofH - (roofH + overhang * Math.tan(slope)) / 2, 0, 0, 0, -sx * slope));
    B.push(roofKey, g, M);
  }
  B.push(roofKey, boxG(0.36, 0.28, ridgeLen + overhang * 2), new THREE.Matrix4().multiplyMatrices(Mh, trsM(0, yEave + roofH + 0.04, 0)));
  if (wallKey) {
    const tri = new THREE.Shape();
    tri.moveTo(-span / 2, 0); tri.lineTo(span / 2, 0); tri.lineTo(0, roofH); tri.closePath();
    const g = new THREE.ExtrudeGeometry(tri, { depth: ridgeLen, bevelEnabled: false, curveSegments: 1 });
    g.translate(0, 0, -ridgeLen / 2);
    B.push(wallKey, g, new THREE.Matrix4().multiplyMatrices(Mh, trsM(0, yEave, 0)));
  }
}

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s1 = new THREE.Vector3(1, 1, 1);
function trsM(x, y, z, rx = 0, ry = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _v.set(x, y, z);
  return new THREE.Matrix4().compose(_v, _q, _s1);
}
function mulM(a, b) { return new THREE.Matrix4().multiplyMatrices(a, b); }
/** 두 점 사이 목재/쇠 빔 지오메트리 매트릭스 */
function beamM(a, b, w, h) {
  const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = dir.length(); dir.normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  const p = new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return { m: new THREE.Matrix4().compose(p, q, _s1), len, w, h };
}
function addBeam(B, key, a, b, w, h) {
  const bm = beamM(a, b, w, h);
  B.push(key, boxG(w, h, bm.len), bm.m);
}

class Batch {
  constructor(mats, name) { this.mats = mats; this.name = name; this.geos = {}; this.count = 0; }
  push(key, geo, M) {
    if (!this.mats[key]) key = 'stone';
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (M) g.applyMatrix4(M);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    (this.geos[key] || (this.geos[key] = [])).push(g);
    this.count += 1;
    return g;
  }
  add(key, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { return this.push(key, geo, trsM(x, y, z, rx, ry, rz)); }
  finalize() {
    const group = new THREE.Group(); group.name = this.name;
    let tris = 0;
    for (const key of Object.keys(this.geos)) {
      const list = this.geos[key];
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, this.mats[key]);
      mesh.name = this.name + ':' + key;
      mesh.castShadow = true; mesh.receiveShadow = true;
      tris += merged.index ? merged.index.count / 3 : merged.attributes.position.count / 3;
      group.add(mesh);
    }
    this.geos = {};
    group.userData.tris = Math.round(tris);
    group.userData.parts = group.children.length;
    return group;
  }
}

/* ═════════════════════════════════════════════════════════════════════════════
   4. 물 GLSL 셰이더 — 해자 환상 + 강 12구간 (stylized 청록 · 은은한 잔물결·스페큘러)
   ═════════════════════════════════════════════════════════════════════════════ */
const RIVER_GLSL = RIVER.map((s) => `vec4(${s[0].toFixed(1)},${s[1].toFixed(1)},${s[2].toFixed(1)},${s[3].toFixed(1)})`).join(',');
const RIVER_R_GLSL = RIVER.map((s) => s[4].toFixed(1)).join(',');

const WATER_VERT = /* glsl */`
#include <fog_pars_vertex>
varying vec3 vWatWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWatWorld = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;
const WATER_FRAG = /* glsl */`
uniform float uTime;
uniform sampler2D uNoise;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uShallow;
uniform vec3 uMid;
uniform vec3 uDeep;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyZenith;
uniform vec3 uFoam;
uniform float uWave;
varying vec3 vWatWorld;
#include <fog_pars_fragment>

const vec4 RV[12] = vec4[12](${RIVER_GLSL});
const float RR[12] = float[12](${RIVER_R_GLSL});

float segDist(vec2 p, vec4 s) {
  vec2 d = s.zw - s.xy;
  float t = clamp(dot(p - s.xy, d) / dot(d, d), 0.0, 1.0);
  return length(p - (s.xy + d * t));
}
float watDepth01(vec2 p) {
  float r = length(p);
  float moat = smoothstep(${(MOAT_IN - 1.6).toFixed(1)}, ${(MOAT_IN + 1.6).toFixed(1)}, r) * (1.0 - smoothstep(${(MOAT_OUT - 1.6).toFixed(1)}, ${(MOAT_OUT + 1.6).toFixed(1)}, r));
  float f = moat;
  for (int i = 0; i < 12; i++) {
    float d = segDist(p, RV[i]);
    f = max(f, 1.0 - smoothstep(RR[i] - 2.2, RR[i] + 1.0, d));
  }
  return clamp(f, 0.0, 1.0);
}
void main() {
  vec2 p = vWatWorld.xz;
  float depth = watDepth01(p);
  vec2 fl = vec2(0.0, 1.0);
  vec3 nA = texture2D(uNoise, vec2(p.x * 0.200, p.y * 0.095) + fl * uTime * 0.050).rgb;
  vec3 nB = texture2D(uNoise, p * 0.42 + vec2(0.50, 0.30) * uTime * 0.040).rgb;
  vec3 nC = texture2D(uNoise, p * 0.85 + fl * uTime * 0.120).rgb;
  vec2 g = (nA.rg * 2.0 - 1.0) * 0.52 + (nB.rg * 2.0 - 1.0) * 0.40 + (nC.rg * 2.0 - 1.0) * 0.20;
  float rough = mix(0.45, 1.0, depth);
  vec3 N = normalize(vec3(g.x * uWave * rough, 1.0, g.y * uWave * rough));

  vec3 V = normalize(cameraPosition - vWatWorld);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 5.0);

  vec3 body = mix(uShallow, uMid, smoothstep(0.02, 0.32, depth));
  body = mix(body, uDeep, smoothstep(0.34, 0.95, depth));
  body *= 0.88 + 0.20 * nA.b + 0.07 * (nC.b - 0.5);
  body += uMid * 0.20 * smoothstep(0.55, 0.82, nA.b) * depth;

  vec3 R = reflect(-V, N);
  float up = clamp(R.y, 0.0, 1.0);
  vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(up, 0.45)) * 0.9;
  float sunGlow = pow(max(dot(R, uSunDir), 0.0), 5.0);
  sky += uSunColor * sunGlow * 0.14;
  float fk = clamp(0.03 + 0.97 * fres, 0.0, 0.36);
  vec3 col = mix(body, sky, fk);

  vec3 Hh = normalize(uSunDir + V);
  float ndh = max(dot(N, Hh), 0.0);
  float spec = pow(ndh, 220.0) * 0.80 + pow(ndh, 42.0) * 0.05;
  float sparkle = smoothstep(0.80, 0.97, texture2D(uNoise, p * 1.1 + vec2(uTime * 0.042, uTime * 0.018)).a);
  col += uSunColor * (spec + ndh * ndh * sparkle * 0.18 * rough);

  // 호안·기슭 얇은 물거품
  float band = 1.0 - smoothstep(0.015, 0.17, depth);
  float fnA = texture2D(uNoise, vec2(p.x * 0.62, p.y * 0.36) + fl * uTime * vec2(0.045, 0.200) + vec2(0.31, 0.17)).b;
  float fnB = texture2D(uNoise, p * 1.55 - fl * uTime * 0.105).a;
  float foam = smoothstep(0.44, 0.95, band * (0.40 + 1.08 * fnA)) * (0.42 + 0.58 * fnB) * 0.80;
  col = mix(col, uFoam, clamp(foam, 0.0, 1.0) * 0.55);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;
function makeWaterNoiseTexture(size = 256) {
  const data = new Uint8Array(size * size * 4), H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) H[y * size + x] = tileFbm((x + 0.5) / size, (y + 0.5) / size, 6, 4711, 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const xm = (x - 1 + size) % size, xp = (x + 1) % size, ym = (y - 1 + size) % size, yp = (y + 1) % size;
    const dx = (H[y * size + xp] - H[y * size + xm]) * 7.0, dy = (H[yp * size + x] - H[ym * size + x]) * 7.0;
    const i = (y * size + x) * 4, u = (x + 0.5) / size, v = (y + 0.5) / size;
    data[i] = Math.round(clamp01(0.5 + dx) * 255); data[i + 1] = Math.round(clamp01(0.5 + dy) * 255);
    data[i + 2] = Math.round(clamp01(H[y * size + x]) * 255); data[i + 3] = Math.round(clamp01(tileFbm(u, v, 24, 9137, 2)) * 255);
  }
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const ctx = cv.getContext('2d'); const img = ctx.createImageData(size, size); img.data.set(data); ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 2; tex.needsUpdate = true;
  return tex;
}
function createWaterMaterial(noiseTex) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-86, 82, 102).normalize() },
    uSunColor: { value: new THREE.Color(0xffd2a0).multiplyScalar(1.45) },
    uShallow: { value: new THREE.Color(0x4fb0a6) },
    uMid: { value: new THREE.Color(0x2b8694) },
    uDeep: { value: new THREE.Color(0x19546c) },
    uSkyHorizon: { value: new THREE.Color(0xd9c3a4) },
    uSkyZenith: { value: new THREE.Color(0x6f8fb2) },
    uFoam: { value: new THREE.Color(0xd2e6e2) },
    uWave: { value: 0.26 }
  }]);
  uniforms.uNoise = { value: noiseTex };
  const mat = new THREE.ShaderMaterial({
    name: 'ArdenOuterWaterGLSL', uniforms, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG,
    fog: true, transparent: false, depthWrite: true, side: THREE.FrontSide
  });
  mat.extensions = { derivatives: true };
  return mat;
}

/* ═════════════════════════════════════════════════════════════════════════════
   5. 대기 — 하늘 돔 그라데이션 · 먼 능선 · 황혼 지평선
   ═════════════════════════════════════════════════════════════════════════════ */
function buildAtmosphere(scene) {
  const R = 760;
  const geo = new THREE.SphereGeometry(R, 36, 20);
  const pos = geo.attributes.position, colors = new Float32Array(pos.count * 3);
  const cTop = new THREE.Color(0x506d97), cMid = new THREE.Color(0x9fb0c2), cHor = new THREE.Color(0xf0cf9e), cLow = new THREE.Color(0x57493a);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / R;
    if (y < 0) c.copy(cHor).lerp(cLow, Math.min(1, -y * 4.0));
    else if (y < 0.22) c.copy(cHor).lerp(cMid, y / 0.22);
    else c.copy(cMid).lerp(cTop, Math.min(1, (y - 0.22) / 0.5));
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.name = 'ArdenOuterSkyDome'; sky.renderOrder = -10; scene.add(sky);

  const seg = 96, RR = 460; const rpos = [], rcol = [], ridx = [];
  const cLo = new THREE.Color(0x6a6e78), cHi = new THREE.Color(0x9aa0b4);
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const cx = Math.cos(a) * RR, cz = Math.sin(a) * RR - 10;
    const h = 30 + 24 * Math.abs(Math.sin(i * 0.37)) + 14 * Math.sin(a * 3.1 + 0.8) + 8 * Math.sin(a * 7.3 + 0.2);
    rpos.push(cx, -26, cz, cx, h, cz);
    rcol.push(cLo.r, cLo.g, cLo.b, cHi.r, cHi.g, cHi.b);
    if (i < seg) { const p = i * 2; ridx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3); }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rpos, 3));
  rg.setAttribute('color', new THREE.Float32BufferAttribute(rcol, 3));
  rg.setIndex(ridx); rg.computeVertexNormals();
  const ridge = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ vertexColors: true, fog: true, side: THREE.DoubleSide }));
  ridge.name = 'ArdenOuterDistantRidge'; scene.add(ridge);

  const far = new THREE.Mesh(new THREE.CircleGeometry(940, 48), new THREE.MeshBasicMaterial({ color: 0x56653f, fog: true }));
  far.rotation.x = -Math.PI / 2; far.position.set(0, -3.6, 20); far.name = 'ArdenOuterFarGround'; scene.add(far);
}

/* ═════════════════════════════════════════════════════════════════════════════
   6. 지형 · 물 · 도시 바닥
   ═════════════════════════════════════════════════════════════════════════════ */
function buildTerrain(tex) {
  const SIZE = 470, SEG = 124;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, uv = geo.attributes.uv, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, terrainHeight(x, z));
    uv.setXY(i, x, z);
    const r = Math.hypot(x, z), wd = waterDepth(x, z), cf = citadelFactor(x, z);
    const n = tileFbm((x + 400) / 300, (z + 400) / 300, 7, 4409, 2);
    let cr = 0.80 + 0.30 * n, cg = 0.86 + 0.26 * n, cb = 0.70 + 0.20 * n;
    if (r < MOAT_IN) { cr = 1.42; cg = 1.12; cb = 0.72; }                             // 도시 바닥 밑 흙(판석 디스크 아래)
    if (wd > 0.01) { const k = smoothT(0.0, 0.35, wd); cr += (1.42 - cr) * k; cg += (1.10 - cg) * k; cb += (0.72 - cb) * k; } // 물가 진흙 둔덕
    if (cf > 0.04) { const k = smoothT(0.05, 0.45, cf); cr += (1.34 - cr) * k; cg += (1.04 - cg) * k; cb += (0.70 - cb) * k; } // 내성 흙·바위 기슭
    col[i * 3] = cr; col[i * 3 + 1] = cg; col[i * 3 + 2] = cb;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals(); geo.computeBoundingSphere();
  const mat = new THREE.MeshStandardMaterial({
    name: 'ArdenOuterTerrain', map: tex.grass.map, bumpMap: tex.grass.bumpMap, bumpScale: 1.0,
    roughness: 1.0, metalness: 0, vertexColors: true, color: 0xffffff
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.name = 'ArdenOuterTerrain'; mesh.receiveShadow = true; mesh.castShadow = false;
  return { mesh, mat, tris: Math.round(geo.index.count / 3) };
}

function buildWater(noiseTex) {
  const geo = new THREE.PlaneGeometry(470, 470, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = createWaterMaterial(noiseTex);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ArdenOuterWater'; mesh.position.y = WATER_Y; mesh.renderOrder = 2; mesh.receiveShadow = false;
  return { mesh, mat };
}

/* ═════════════════════════════════════════════════════════════════════════════
   7. 성벽 · 탑 · 성문 · 도개교 · 바비칸
   ═════════════════════════════════════════════════════════════════════════════ */
function addCrenels(B, r, y, th0, th1, opts = {}) {
  const w = opts.w ?? 1.0, h = opts.h ?? 0.85, d = opts.d ?? 0.55, gap = opts.gap ?? 1.15;
  const arc = (th1 - th0) * r, n = Math.max(1, Math.floor(arc / (w + gap)));
  const cx = opts.cx || 0, cz = opts.cz || 0;
  for (let i = 0; i < n; i++) {
    const th = th0 + (th1 - th0) * (i + 0.5) / n;
    B.add(opts.mat || 'stone', boxG(w, h, d), cx + Math.sin(th) * r, y + h / 2, cz + Math.cos(th) * r, 0, th, 0);
  }
}

function addRoundTower(B, o) {
  const { x, z, baseY, r, h, roofH, flag, cols } = o;
  B.add('base', cylG(r + 0.42, r + 0.62, 1.3, 14), x, baseY + 0.65, z);
  B.add('stone', cylG(r * 0.97, r, h, 14), x, baseY + h / 2, z);
  B.add('trim', cylG(r + 0.5, r + 0.05, 0.85, 14), x, baseY + h - 0.55, z);
  B.add('stone', cylG(r + 0.5, r + 0.5, 1.0, 14), x, baseY + h + 0.4, z);
  const nMt = Math.max(6, Math.round(2 * Math.PI * (r + 0.5) / 2.1));
  for (let i = 0; i < nMt; i++) {
    const a = (i / nMt) * Math.PI * 2 + 0.3;
    B.add('stone', boxG(0.95, 0.8, 0.5), x + Math.sin(a) * (r + 0.32), baseY + h + 1.25, z + Math.cos(a) * (r + 0.32), 0, a, 0);
  }
  B.add('slate', coneG(r + 0.4, roofH, 14), x, baseY + h + 0.9 + roofH / 2, z);
  B.add('gold', coneG(0.15, 0.7, 6), x, baseY + h + 0.9 + roofH + 0.32, z);
  // 석궁 구멍 + 따뜻한 창
  const a1 = o.winAngle ?? 0.9;
  B.add('dark', boxG(0.3, 1.1, 0.16), x + Math.sin(a1) * (r * 0.93), baseY + h * 0.6, z + Math.cos(a1) * (r * 0.93), 0, a1, 0);
  B.add('glass', boxG(0.36, 0.8, 0.16), x + Math.sin(a1 + 2.4) * (r * 0.92), baseY + h * 0.78, z + Math.cos(a1 + 2.4) * (r * 0.92), 0, a1 + 2.4, 0);
  if (flag) {
    B.add('wood', cylG(0.07, 0.09, 3.6, 5), x, baseY + h + 0.9 + roofH + 1.6, z);
    B.add('banner', new THREE.PlaneGeometry(1.35, 2.3), x + 0.72, baseY + h + 0.9 + roofH + 2.3, z, 0, 0, 0);
  }
  if (cols) cols.push({ x, z, r: r + 0.55 });
}

function addGatehouse(B, o, cols) {
  const { x, z, ry = 0, y0 = G, panelW, panelH, openW, springY, depth } = o;
  const Mh = trsM(x, y0, z, 0, ry, 0);
  B.push('stone', archPanelG(panelW, panelH, openW, springY, depth), Mh);
  B.push('trim', boxG(panelW + 0.5, 0.34, depth + 0.42), mulM(Mh, trsM(0, panelH + 0.17, 0)));
  const nM = Math.max(3, Math.floor(panelW / 2.1));
  for (let i = 0; i < nM; i++) {
    const lx = -panelW / 2 + (i + 0.5) * panelW / nM;
    for (const sz of [-1, 1]) B.push('stone', boxG(0.95, 0.82, 0.5), mulM(Mh, trsM(lx, panelH + 0.78, sz * (depth / 2 - 0.3))));
  }
  // 아치 쐐기돌(voussoir)
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * (i + 0.5) / 7, rr = openW / 2 + 0.24;
    B.push('trim', boxG(0.46, 0.52, depth + 0.2), mulM(Mh, trsM(Math.cos(a) * rr, springY + Math.sin(a) * rr, 0, 0, 0, a - Math.PI / 2)));
  }
  // 아치 안쪽 좌우 기둥 띠
  for (const sx of [-1, 1]) B.push('trim', boxG(0.34, springY + 0.1, depth + 0.16), mulM(Mh, trsM(sx * (openW / 2 + 0.12), springY / 2 - 0.1, 0)));
  // 올려진 쇠창살(portcullis) — 아치 상단 그리드
  if (o.portcullis) {
    const topY = springY + 2.0;
    for (let i = -2; i <= 2; i++) B.push('iron', boxG(0.11, 2.5, 0.11), mulM(Mh, trsM(i * 0.95, springY + 0.65, 0)));
    for (const hy of [springY + 0.55, springY + 1.55]) B.push('iron', boxG(4.4, 0.12, 0.14), mulM(Mh, trsM(0, hy, 0)));
  }
  // 문루 위 깃대 + 배너
  if (o.banner) {
    B.push('wood', cylG(0.07, 0.09, 3.6, 5), mulM(Mh, trsM(0, panelH + 2.6, 0)));
    B.push('banner', new THREE.PlaneGeometry(1.5, 2.5), mulM(Mh, trsM(0.8, panelH + 3.2, 0)));
  }
  // 쌍탑
  for (const t of (o.towers || [])) {
    const lx = t.lx ?? 0, lz = t.lz ?? 0;
    const wx = x + lx * Math.cos(ry) + lz * Math.sin(ry);
    const wz = z - lx * Math.sin(ry) + lz * Math.cos(ry);
    addRoundTower(B, { x: wx, z: wz, baseY: y0, r: t.r, h: t.h, roofH: t.roofH, flag: t.flag, cols, winAngle: t.winAngle ?? (ry + 0.6) });
  }
}

function addDrawbridge(B, o) {
  const { cx, cz, ry, width, length, posts } = o;
  const Mh = trsM(cx, 0, cz, 0, ry, 0);
  const yD = 0.68;
  B.push('wood', boxG(width, 0.26, length), mulM(Mh, trsM(0, yD, 0)));
  for (const sx of [-1, 1]) B.push('wood', boxG(0.32, 0.5, length), mulM(Mh, trsM(sx * (width / 2 - 0.16), yD - 0.16, 0)));
  const nPl = Math.round(length / 1.6);
  for (let i = 0; i < nPl; i++) B.push('wood', boxG(width + 0.1, 0.1, 0.26), mulM(Mh, trsM(0, yD + 0.16, -length / 2 + (i + 0.5) * length / nPl)));
  // 양쪽 교두 쇠사슬 권양기
  for (const sx of posts) {
    B.push('stone', boxG(0.6, 1.0, 0.6), mulM(Mh, trsM(sx, 0.5, -length / 2 - 1.4)));
    B.push('wood', boxG(0.34, 2.6, 0.34), mulM(Mh, trsM(sx, 2.1, -length / 2 - 1.4)));
    B.push('iron', boxG(0.42, 0.2, 0.42), mulM(Mh, trsM(sx, 3.45, -length / 2 - 1.4)));
    const a = mulM(Mh, trsM(sx, 3.3, -length / 2 - 1.4)).elements;
    const b = mulM(Mh, trsM(sx * 0.82, 1.1, -length / 2 + 0.7)).elements;
    addBeam(B, 'iron', [a[12], a[13], a[14]], [b[12], b[13], b[14]], 0.09, 0.09);
  }
}

function buildFortifications(B, circles, boxColliders) {
  const halfS_out = Math.asin(3.0 / R_OUT), halfE_out = Math.asin(2.5 / R_OUT);
  const halfS_in = Math.asin(3.0 / R_IN), halfE_in = Math.asin(2.5 / R_IN);
  const arcsOut = [[halfS_out, Math.PI / 2 - halfE_out], [Math.PI / 2 + halfE_out, Math.PI * 2 - halfS_out]];
  const arcsIn = [[halfS_in, Math.PI / 2 - halfE_in], [Math.PI / 2 + halfE_in, Math.PI * 2 - halfS_in]];

  // ① 외성벽 (낮음 · 기단 경사면 · 총안)
  const oOut = R_OUT + T_OUT / 2, oIn = R_OUT - T_OUT / 2, yOut = G + H_OUT;
  // ② 내성벽 (더 높음 · 조밀한 탑)
  const iOut = R_IN + T_IN / 2, iIn = R_IN - T_IN / 2, yIn = G + H_IN;
  for (const [A, set] of [
    [arcsOut, { rIn: oIn, rOut: oOut, y0: G, y1: yOut, glacis: true }],
    [arcsIn, { rIn: iIn, rOut: iOut, y0: G, y1: yIn, glacis: false }]
  ]) {
    for (const [a0, a1] of A) {
      B.push('stone', ringWallG(set.rIn, set.rOut, set.y0, set.y1, a0, a1, 88));
      B.push('trim', ringWallG(set.rIn - 0.06, set.rOut + 0.1, set.y1 - 0.42, set.y1 - 0.12, a0, a1, 88));
      addCrenels(B, set.rOut - 0.32, set.y1, a0, a1);
      if (set.glacis) {
        B.push('base', slopeBandG(set.rOut + D.outerWall.glacis.baseOffsetM + 0.4, set.rOut + 0.02, G - 1.7, G + D.outerWall.glacis.heightM, a0, a1, 88));
      }
    }
  }
  // ③ 탑 — 데이터 좌표 그대로 (외성 8기 · 내성 12기)
  for (const t of D.outerWall.towers) {
    addRoundTower(B, { x: t.pos[0], z: t.pos[1], baseY: G, r: t.radiusM, h: t.heightM, roofH: 5.2, flag: (Math.abs(t.angleDeg - 90) < 1 || Math.abs(t.angleDeg - 270) < 1), cols: circles, winAngle: (t.angleDeg * Math.PI / 180) });
  }
  for (const t of D.innerWall.towers) {
    addRoundTower(B, { x: t.pos[0], z: t.pos[1], baseY: G, r: t.radiusM, h: t.heightM, roofH: 6.2, flag: false, cols: circles, winAngle: (t.angleDeg * Math.PI / 180) });
  }

  // ④ 문루 4기 (남 · 동 외성/내성)
  addGatehouse(B, { x: 0, z: R_OUT, ry: 0, y0: G, panelW: 12.0, panelH: 11.0, openW: 6.0, springY: 5.8, depth: 4.4, portcullis: true, banner: true,
    towers: [{ lx: -7.2, r: 3.4, h: 14.5, roofH: 4.8 }, { lx: 7.2, r: 3.4, h: 14.5, roofH: 4.8, flag: true }] }, circles);
  addGatehouse(B, { x: 0, z: R_IN, ry: 0, y0: G, panelW: 13.6, panelH: 13.0, openW: 6.0, springY: 6.4, depth: 4.8, portcullis: true, banner: true,
    towers: [{ lx: -8.1, r: 3.8, h: 18.0, roofH: 5.6, flag: true }, { lx: 8.1, r: 3.8, h: 18.0, roofH: 5.6 }] }, circles);
  addGatehouse(B, { x: R_OUT, z: 0, ry: Math.PI / 2, y0: G, panelW: 11.0, panelH: 10.5, openW: 5.0, springY: 5.2, depth: 4.0, portcullis: true,
    towers: [{ lx: -6.5, r: 3.3, h: 13.8, roofH: 4.6 }, { lx: 6.5, r: 3.3, h: 13.8, roofH: 4.6, flag: true }] }, circles);
  addGatehouse(B, { x: R_IN, z: 0, ry: Math.PI / 2, y0: G, panelW: 12.0, panelH: 12.5, openW: 5.0, springY: 5.8, depth: 4.4,
    towers: [{ lx: -7.2, r: 3.6, h: 17.0, roofH: 5.4 }, { lx: 7.2, r: 3.6, h: 17.0, roofH: 5.4 }] }, circles);

  // ⑤ 바비칸(성문 앞 전초 쌍탑 요새) — 해자 바깥 남쪽 (0, 89.5)
  const bc = D.moat.barbican;
  addGatehouse(B, { x: bc.pos[0], z: bc.pos[1], ry: 0, y0: G, panelW: 11.0, panelH: 9.4, openW: bc.gatePassageWidthM, springY: 5.6, depth: 3.0, portcullis: true, banner: true,
    towers: bc.twinTowers.map((t, i) => ({ lx: t.pos[0], r: t.radiusM, h: t.heightM, roofH: 4.4, flag: i === 1 })) }, circles);
  // 바비칸 앞 전초 낮은 방벽 (양 옆 전개)
  for (const sx of [-1, 1]) {
    B.add('stone', boxG(5.0, 3.4, 1.2), sx * 9.6, G + 1.7, bc.pos[1] + 0.4, 0, sx * 0.22, 0);
    B.add('trim', boxG(5.2, 0.3, 1.5), sx * 9.6, G + 3.5, bc.pos[1] + 0.4, 0, sx * 0.22, 0);
    for (let i = 0; i < 2; i++) B.add('stone', boxG(0.9, 0.75, 0.5), sx * (8.0 + i * 1.6), G + 4.0, bc.pos[1] + 0.4 - sx * (i * 0.35), 0, sx * 0.22, 0);
  }

  // ⑥ 도개교 2기 (남 · 동) — 해자(74..84) 가로지름 + 12.6m
  addDrawbridge(B, { cx: 0, cz: 79.0, ry: 0, width: 6.0, length: 12.6, posts: [-3.5, 3.5] });
  addDrawbridge(B, { cx: 79.0, cz: 0, ry: Math.PI / 2, width: 5.0, length: 12.6, posts: [-2.9, 2.9] });

  // ⑦ 츠빙거 회랑 — 잔디 완충 회랑 (내성벽~외성벽 사이 · 가운데 순찰 포석로는 도로 리본이 담당)
  B.push('grassPatch', ringWallG(iOut + 0.1, oIn - 0.1, G + 0.005, G + 0.05, 0.02, Math.PI * 2 - 0.02, 60));
}

/* ═════════════════════════════════════════════════════════════════════════════
   8. 절벽 위 내성 성채 (바위 기단 + 성벽 + 망루 4기 + 천수각 + 석조 계단)
   ═════════════════════════════════════════════════════════════════════════════ */
function buildCitadelSkirt(B) {
  // 절벽 기슭 석조 옹벽(경사면) — 내성 흙·바위 언덕(dc 14.4~21.5)을 감싸는 큰 석축 기단. 남쪽(θ=0 ±0.26rad)은 석조 계단 통로.
  const gap = 0.19;
  const arcs = [[gap, Math.PI * 2 - gap]];
  const MC = trsM(CIT_X, 0, CIT_Z);
  const warp = (th, t) => 1 + (0.10 + 0.09 * Math.sin(th * 3 + 0.7) + 0.06 * Math.sin(th * 7 + 2.1) + 0.03 * Math.sin(th * 11 + 4.0)) * (1 - t) * (1 - t);
  for (const [a0, a1] of arcs) {
    B.push('rock', slopeBandG(22.4, 16.25, G - 0.4, CIT_TOP - 0.02, a0, a1, 88, warp), MC);
    B.push('trim', ringWallG(16.0, 16.7, CIT_TOP - 0.55, CIT_TOP - 0.05, a0, a1, 72), MC);
  }
  // 기슭 바위 덩어리 (절차 이코사헤드론) — 옹벽 밖 둘레에 자연 암반
  const rocks = [
    [-19.5, -21.0, 2.3, 1.5], [-20.5, -27.0, 1.8, 1.2], [-17.0, -14.5, 1.6, 1.1], [18.8, -19.5, 2.1, 1.4],
    [20.5, -28.5, 2.5, 1.6], [16.5, -12.5, 1.5, 1.0], [-13.0, -50.5, 2.0, 1.3], [13.5, -51.0, 2.2, 1.4],
    [-24.5, -34.0, 1.9, 1.2], [24.0, -35.5, 2.0, 1.3], [-9.5, -12.5, 1.2, 0.8], [9.8, -12.8, 1.3, 0.9]
  ];
  for (const [rx, rz, rr, rh] of rocks) {
    const g = new THREE.IcosahedronGeometry(rr, 1);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const n = 0.78 + 0.42 * hash2i(Math.round(x * 13), Math.round(z * 13 + y * 7), 991);
      pos.setXYZ(i, x * n, y * n * rh / rr, z * n);
    }
    g.computeVertexNormals();
    const y = terrainHeight(rx, rz);
    B.push('rock', g, trsM(rx, Math.max(y, 0.4) + rh * 0.35, rz));
  }
}

function buildCitadel(B, circles, boxColliders, out) {
  buildCitadelSkirt(B);
  B.push('paving', circleG(14.3, 36), trsM(CIT_X, CIT_TOP + 0.03, CIT_Z)); // 내성 상단 포석 마당
  const baseY = CIT_TOP - 0.15; // 8.35
  const wallR = CIT.wallRadiusM;  // 15
  const halfGate = Math.asin(2.4 / wallR);
  const arcs = [[halfGate, Math.PI * 2 - halfGate]];
  const y1 = baseY + CIT.wallHeightM; // 24.35
  const MC = trsM(CIT_X, 0, CIT_Z);
  for (const [a0, a1] of arcs) {
    B.push('stone', ringWallG(wallR - 1.3, wallR + 1.3, baseY, y1, a0, a1, 56), MC);
    B.push('trim', ringWallG(wallR - 1.36, wallR + 1.38, y1 - 0.42, y1 - 0.12, a0, a1, 56), MC);
    addCrenels(B, wallR + 1.0, y1, a0, a1, { w: 0.85, h: 0.8, d: 0.5, gap: 1.0, cx: CIT_X, cz: CIT_Z });
  }
  // 망루 4기 (데이터 좌표)
  for (const t of CIT.watchtowers) {
    addRoundTower(B, { x: t.pos[0], z: t.pos[1], baseY, r: t.radiusM, h: t.heightM, roofH: 5.4, flag: t.id.endsWith('nw') || t.id.endsWith('ne'), cols: circles, winAngle: 0.4 });
  }
  // 성채 문루 (남쪽 · 계단 꼭대기)
  addGatehouse(B, { x: 0, z: CIT.gatePos[1], ry: 0, y0: baseY, panelW: 7.4, panelH: 10.5, openW: 4.2, springY: 5.0, depth: 2.9, banner: true,
    towers: [{ lx: -4.6, r: 1.7, h: 13.5, roofH: 3.2 }, { lx: 4.6, r: 1.7, h: 13.5, roofH: 3.2 }] }, circles);
  // 천수각 (Keep) — 성채 중심 북쪽 (0,-37)
  const kx = CIT.keepPos[0], kz = CIT.keepPos[1];
  const kw = CIT.keepFootprintM[0], kd = CIT.keepFootprintM[1];
  const kb = baseY, kh = 25.0, kTop = kb + kh;
  B.push('base', boxG(kw + 0.9, 1.8, kd + 0.9), trsM(kx, kb + 0.9, kz));
  B.push('stone', boxG(kw, kh, kd), trsM(kx, kb + kh / 2, kz));
  B.push('trim', boxG(kw + 0.4, 0.42, kd + 0.4), trsM(kx, kb + 11.4, kz));
  B.push('trim', boxG(kw + 0.5, 0.46, kd + 0.5), trsM(kx, kTop + 0.3, kz));
  // 상단 총안 (4면)
  for (const sz of [-1, 1]) for (let i = 0; i < 6; i++) B.push('stone', boxG(1.0, 0.85, 0.5), trsM(kx - kw / 2 + 0.7 + i * (kw - 1.4) / 5, kTop + 0.95, kz + sz * (kd / 2 - 0.3)));
  for (const sx of [-1, 1]) for (let i = 0; i < 5; i++) B.push('stone', boxG(0.5, 0.85, 1.0), trsM(kx + sx * (kw / 2 - 0.3), kTop + 0.95, kz - kd / 2 + 0.7 + i * (kd - 1.4) / 4));
  // 4모서리 소탑 + 원뿔 지붕
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const tx = kx + sx * (kw / 2 - 0.3), tz = kz + sz * (kd / 2 - 0.3);
    B.add('stone', cylG(1.3, 1.5, kh + 3.0, 10), tx, kb + (kh + 3.0) / 2, tz);
    B.add('trim', cylG(1.62, 1.5, 0.5, 10), tx, kb + kh + 2.9, tz);
    B.add('slate', coneG(1.85, 4.4, 10), tx, kb + kh + 3.2 + 2.2, tz);
    B.add('gold', coneG(0.12, 0.6, 6), tx, kb + kh + 3.2 + 4.4 + 0.2, tz);
  }
  // 창 (앞·옆면 호박빛) + 배너
  for (const [fy, n] of [[6.5, 2], [13.5, 3], [19.5, 2]]) {
    for (let i = 0; i < n; i++) {
      const lx = (i - (n - 1) / 2) * (kw * 0.55);
      B.push('dark', boxG(0.86, 1.6, 0.12), trsM(kx + lx, kb + fy, kz + kd / 2 + 0.03));
      B.push('glass', boxG(0.66, 1.4, 0.12), trsM(kx + lx, kb + fy, kz + kd / 2 + 0.05));
      B.push('dark', boxG(0.12, 1.6, 0.86), trsM(kx + kw / 2 + 0.03, kb + fy, kz + (i - (n - 1) / 2) * (kd * 0.5)));
      B.push('glass', boxG(0.12, 1.4, 0.66), trsM(kx + kw / 2 + 0.05, kb + fy, kz + (i - (n - 1) / 2) * (kd * 0.5)));
    }
  }
  B.push('banner', new THREE.PlaneGeometry(3.0, 5.4), trsM(kx, kb + 15.2, kz + kd / 2 + 0.16));
  B.push('wood', cylG(0.09, 0.11, 5.6, 5), trsM(kx + 2.0, kb + 15.6, kz + kd / 2 + 0.1));
  // 성채 문 위 배너
  boxColliders.push({ x1: kx - kw / 2 - 0.5, x2: kx + kw / 2 + 0.5, z1: kz - kd / 2 - 0.5, z2: kz + kd / 2 + 0.5 });
  out.keepTop = kTop + 7.8;

  // 석조 계단 — 문루(8.5) → 시가지(0.45), z −19.6 … −10.4
  const NSTEP = 15, z0 = -19.6, z1 = -10.4, dz = (z1 - z0) / NSTEP, dh = (CIT_TOP - G) / NSTEP;
  addBeam(B, 'base', [0, CIT_TOP - 1.0, z0 - 0.25], [0, G - 0.95, z1 + 0.25], 11.2, 1.5); // 계단 밑 석조 경사로(옹벽 빈틈 덮개)
  for (let i = 0; i < NSTEP; i++) {
    const yTop = CIT_TOP - i * dh, zc = z0 + (i + 0.5) * dz;
    B.add('trim', boxG(3.5, 0.62, Math.abs(dz) + 0.06), 0, yTop - 0.31, zc);
  }
  // 계단 양쪽 낮은 난간 + 경사 측벽(옹벽 빈틈 덮개)
  for (const sx of [-1, 1]) {
    addBeam(B, 'trim', [sx * 2.0, CIT_TOP + 0.45, z0], [sx * 2.0, G + 0.6, z1], 0.5, 1.0);
    B.add('trim', boxG(0.62, 1.25, 0.62), sx * 2.0, CIT_TOP + 0.4, z0);
    B.add('trim', boxG(0.62, 1.25, 0.62), sx * 2.0, G + 0.55, z1);
    addBeam(B, 'base', [sx * 3.5, CIT_TOP - 0.55, z0], [sx * 3.5, G - 0.55, z1], 3.5, 1.3);
  }
}

/* ═════════════════════════════════════════════════════════════════════════════
   9. 도로 리본 · 시장 광장 · 대성당 · 길드홀 · 분수 · 노점 · 우물 · 가로등
   ═════════════════════════════════════════════════════════════════════════════ */
function addRibbon(B, key, ax, az, bx, bz, width, yOff, sub, useTerrain) {
  const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
  if (len < 0.01) return;
  const nx = -dz / len, nz = dx / len, hw = width / 2;
  const P = [], N = [], U = [];
  const V = (cx, cz, side, v) => {
    const x = cx + nx * hw * side, z = cz + nz * hw * side;
    return { x, z, y: (useTerrain ? terrainHeight(x, z) : G) + yOff, u: side > 0 ? 0 : width, v };
  };
  for (let i = 0; i < sub; i++) {
    const t0 = i / sub, t1 = (i + 1) / sub;
    const cxa = ax + dx * t0, cza = az + dz * t0, cxb = ax + dx * t1, czb = az + dz * t1;
    const L0 = V(cxa, cza, 1, t0 * len), R0 = V(cxa, cza, -1, t0 * len);
    const L1 = V(cxb, czb, 1, t1 * len), R1 = V(cxb, czb, -1, t1 * len);
    const cy = (L1.z - L0.z) * (R0.x - L0.x) - (L1.x - L0.x) * (R0.z - L0.z);
    const q = cy > 0 ? [L0, L1, R1, R0] : [L0, R0, R1, L1];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const t = q[k]; P.push(t.x, t.y, t.z); N.push(0, 1, 0); U.push(t.u, t.v);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  B.push(key, g);
}

function buildRoads(B) {
  const widthByClass = {
    high_street: 5.8, east_street: 4.6, west_lane: 3.4, narrow_alley: 2.4, approach: 6.0, gate: 5.6,
    zwinger_ring: 3.2, bridge: 0, plaza: 0, dock: 0, citadel: 0,
    faubourg_road: 4.6, country_road: 3.6, mill_hill: 2.8, field_track: 2.6
  };
  const nodeById = new Map(D.streetGraph.nodes.map((n) => [n.id, n]));
  for (const e of D.streetGraph.edges) {
    const w = widthByClass[e.roadClass]; if (!w) continue;
    const a = nodeById.get(e.from).pos, b = nodeById.get(e.to).pos;
    const rMid = Math.hypot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    // 해자·성문·도개교 구간은 성벽/다리가 담당 → 건너뜀
    if (rMid > MOAT_IN - 4 && !(Math.hypot(a[0], a[1]) > MOAT_OUT + 1 && Math.hypot(b[0], b[1]) > MOAT_OUT + 1)) continue;
    if (rMid < MOAT_IN - 4) addRibbon(B, 'paving', a[0], a[1], b[0], b[1], w, 0.045, 4, false);
    else addRibbon(B, 'dirt', a[0], a[1], b[0], b[1], w, 0.12, 8, true);
  }
  // 바비칸 앞 광장 흙길 (forecourt 원형)
  addRibbon(B, 'dirt', -10, 95.5, 10, 95.5, 7.0, 0.12, 4, true);
  addRibbon(B, 'dirt', 0, 96, 0, 118, 6.4, 0.12, 6, true);
}

function addLantern(B, x, z, baseY, glowList) {
  B.add('stone', boxG(0.44, 0.5, 0.44), x, baseY + 0.25, z);
  B.add('wood', cylG(0.08, 0.11, 3.4, 6), x, baseY + 2.2, z);
  B.add('iron', boxG(0.06, 0.06, 0.62), x, baseY + 3.82, z + 0.26);
  B.add('iron', boxG(0.3, 0.06, 0.3), x, baseY + 3.72, z + 0.56);
  B.add('glass', boxG(0.24, 0.34, 0.24), x, baseY + 3.5, z + 0.56);
  B.add('iron', coneG(0.24, 0.22, 4), x, baseY + 3.78, z + 0.56);
  if (glowList) glowList.push([x, baseY + 3.5, z + 0.56, 1.9]);
}

function addFountain(B, x, z) {
  B.add('trim', cylG(2.6, 2.78, 0.9, 20), x, G + 0.45, z);
  B.add('trim', cylG(2.86, 2.86, 0.18, 20), x, G + 0.95, z);
  B.add('waterBlue', discWaterG(2.3, 20), x, G + 0.9, z);
  B.add('trim', cylG(0.42, 0.6, 2.2, 10), x, G + 1.55, z);
  B.add('trim', cylG(1.2, 0.55, 0.5, 16), x, G + 2.72, z);
  B.add('waterBlue', discWaterG(1.06, 16), x, G + 2.98, z);
  B.add('trim', cylG(0.12, 0.24, 1.3, 8), x, G + 3.55, z);
  B.add('gold', coneG(0.22, 0.6, 8), x, G + 4.5, z);
}

function buildCathedral(B, boxColliders) {
  const cx = PLAZA.cathedral.pos[0], cz = PLAZA.cathedral.pos[1];
  const W = PLAZA.cathedral.widthM, Dp = PLAZA.cathedral.depthM;
  const x0 = cx - Dp / 2, x1 = cx + Dp / 2, zc = cz;
  const HN = 13.0, RIDGE = 5.6;
  B.push('base', boxG(Dp + 0.5, 1.6, W + 0.5), trsM(cx, G + 0.8, zc));
  B.push('stone', boxG(Dp, HN, W), trsM(cx, G + HN / 2, zc));
  B.push('trim', boxG(Dp + 0.3, 0.42, W + 0.3), trsM(cx, G + HN - 0.3, zc));
  // 박공 지붕 (용마루 = X축)
  addGable(B, 'slate', null, trsM(cx, 0, zc, 0, Math.PI / 2, 0), W, Dp, G + HN, RIDGE, 0.55);
  // 동서 박공 삼각벽
  const tri = new THREE.Shape(); tri.moveTo(-W / 2, 0); tri.lineTo(W / 2, 0); tri.lineTo(0, RIDGE); tri.closePath();
  for (const [gx, gry] of [[x0, -Math.PI / 2], [x1, Math.PI / 2]]) {
    const gg = new THREE.ExtrudeGeometry(tri, { depth: 0.5, bevelEnabled: false, curveSegments: 1 });
    gg.translate(0, 0, -0.25);
    B.push('stone', gg, trsM(gx, G + HN, zc, 0, gry, 0));
  }
  // 부벽(buttress) — 남북 벽
  for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) {
    const bx = x0 + 1.8 + i * 3.4;
    B.push('stone', boxG(1.1, 10.6, 1.5), trsM(bx, G + 5.3, zc + sx * (W / 2 + 0.72)));
    B.push('trim', boxG(1.1, 1.3, 1.1), trsM(bx, G + 11.1, zc + sx * (W / 2 + 0.72)));
  }
  // 신랑 첨두 창 (남·북)
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
    const bx = x0 + 3.0 + i * 3.1;
    B.push('dark', boxG(0.95, 3.9, 0.12), trsM(bx, G + 7.8, zc + sx * (W / 2 + 0.03)));
    B.push('glass', boxG(0.68, 3.4, 0.12), trsM(bx, G + 7.8, zc + sx * (W / 2 + 0.05)));
  }
  // 고딕 종탑 (동샘 — 광장 쪽 정면 · 최고점)
  const tx = x1 - 1.7, TW = 4.8;
  B.push('base', boxG(TW + 0.6, 2.2, TW + 0.6), trsM(tx, G + 1.1, zc));
  B.push('stone', boxG(TW, 24.4, TW), trsM(tx, G + 12.2, zc));
  for (const sy of [8.6, 16.4]) B.push('trim', boxG(TW + 0.36, 0.4, TW + 0.36), trsM(tx, G + sy, zc));
  B.push('trim', boxG(TW + 0.6, 0.5, TW + 0.6), trsM(tx, G + 24.55, zc));
  // 종루 사방 첨두 개구부
  for (const s of [-1, 1]) {
    B.push('dark', boxG(0.12, 4.0, 1.7), trsM(tx + s * (TW / 2 + 0.03), G + 20.4, zc));
    B.push('dark', boxG(1.7, 4.0, 0.12), trsM(tx, G + 20.4, zc + s * (TW / 2 + 0.03)));
  }
  // 첨탑 (4각 추형) + 모서리 피나클 + 꼭대기 십자
  B.add('slate', coneG(3.75, 17.0, 4), tx, G + 24.8 + 8.5, zc, 0, Math.PI / 4, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    B.add('stone', coneG(0.55, 3.4, 4), tx + sx * 2.15, G + 24.8 + 1.7, zc + sz * 2.15, 0, Math.PI / 4, 0);
  }
  B.add('gold', coneG(0.12, 1.6, 4), tx, G + 24.8 + 17.0 + 0.8, zc);
  B.add('gold', boxG(0.9, 0.12, 0.12), tx, G + 24.8 + 17.0 + 1.1, zc);
  // 장미 창 + 포탈 아치 (동쪽 광장 정면)
  B.push('dark', circleG(1.2, 20), trsM(tx + TW / 2 + 0.04, G + 15.2, zc, 0, Math.PI / 2, 0));
  B.push('glass', circleG(0.98, 20), trsM(tx + TW / 2 + 0.07, G + 15.2, zc, 0, Math.PI / 2, 0));
  B.push('trim', archPanelG(TW + 0.2, 6.6, 2.3, 3.4, 0.8), trsM(tx + TW / 2 + 0.1, G, zc, 0, Math.PI / 2, 0));
  B.push('dark', boxG(0.2, 3.5, 2.1), trsM(tx + TW / 2 + 0.24, G + 1.75, zc));
  // 종탑 동·서 첨두 창
  for (const s of [-1, 1]) for (const sz of [-1, 1]) {
    B.push('glass', boxG(0.12, 3.2, 0.72), trsM(tx + s * (TW / 2 + 0.04), G + 12.2, zc + sz * 1.1));
  }
  boxColliders.push({ x1: x0 - 0.9, x2: tx + TW / 2 + 0.5, z1: zc - W / 2 - 1.5, z2: zc + W / 2 + 1.5 });
}

function buildGuildhall(B, boxColliders) {
  const cx = PLAZA.guildhall.pos[0], cz = PLAZA.guildhall.pos[1];
  const W = PLAZA.guildhall.widthM, Dp = PLAZA.guildhall.depthM; // 9 × 12 · x 13..22
  const x0 = cx - W / 2, x1 = cx + W / 2, z0 = cz - Dp / 2, z1 = cz + Dp / 2;
  const h1 = 4.0, h2 = 3.0, h3 = 2.8, jet = 0.45;
  B.push('base', boxG(W + 0.36, 1.2, Dp + 0.36), trsM(cx, G + 0.6, cz));
  B.push('stone', boxG(W, h1, Dp), trsM(cx, G + h1 / 2, cz));
  for (const sz of [-1, 1]) for (let i = 0; i < 5; i++) B.push('trim', boxG(0.34, h1, 0.34), trsM(x0 + 0.3 + i * (W - 0.6) / 4, G + h1 / 2, cz + sz * (Dp / 2 - 0.16)));
  // 2층 · 3층 제티 (서쪽 정면으로 돌출)
  const w2 = W + jet, d2 = Dp + 2 * jet, xc2 = cx - jet / 2, y2 = G + h1;
  B.push('wood', boxG(w2 + 0.06, 0.3, d2 + 0.06), trsM(xc2, y2 + 0.15, cz));
  B.push('plaster', boxG(w2, h2, d2), trsM(xc2, y2 + 0.3 + h2 / 2, cz));
  const w3 = w2 + 0.42, d3 = d2 + 0.42, xc3 = xc2 - 0.21, y3 = y2 + 0.3 + h2;
  B.push('wood', boxG(w3 + 0.06, 0.28, d3 + 0.06), trsM(xc3, y3 + 0.14, cz));
  B.push('plaster', boxG(w3, h3, d3), trsM(xc3, y3 + 0.28 + h3 / 2, cz));
  const yEave = y3 + 0.28 + h3;
  // 목조 골조 — 서쪽 정면 (x = xc3 - w3/2) & 남북 옆면
  const fx = xc3 - w3 / 2 - 0.02;
  for (const [yb, hh] of [[y2 + 0.3, h2], [y3 + 0.28, h3]]) {
    B.push('wood', boxG(0.14, 0.2, d3), trsM(fx, yb + 0.12, cz));
    B.push('wood', boxG(0.14, 0.2, d3), trsM(fx, yb + hh - 0.12, cz));
    for (const t of [-0.5, -0.17, 0.17, 0.5]) B.push('wood', boxG(0.14, hh, 0.2), trsM(fx, yb + hh / 2, cz + t * d3));
    for (const sz of [-1, 1]) {
      B.push('wood', boxG(w3, 0.2, 0.14), trsM(xc3, yb + 0.12, cz + sz * (d3 / 2 + 0.02)));
      B.push('wood', boxG(w3, 0.2, 0.14), trsM(xc3, yb + hh - 0.12, cz + sz * (d3 / 2 + 0.02)));
      for (const t of [-0.5, 0, 0.5]) B.push('wood', boxG(0.2, hh, 0.14), trsM(xc3 + t * w3, yb + hh / 2, cz + sz * (d3 / 2 + 0.02)));
    }
  }
  // 지붕 (용마루 = X · 서쪽이 박공 정면)
  addGable(B, 'tile', 'plaster', trsM(xc3, 0, cz, 0, Math.PI / 2, 0), d3, w3, yEave, 4.9, 0.5);
  const slope = Math.atan2(4.9, d3 / 2);
  for (const sz of [-3.4, 0, 3.4]) {
    const dxp = xc3 + 0.6;
    B.push('plaster', boxG(1.5, 1.5, 1.3), trsM(dxp + 0.6, yEave + 1.6, cz + sz));
    B.push('tile', boxG(1.9, 0.14, 0.95), trsM(dxp + 0.6 - 0.38, yEave + 2.62, cz + sz, 0, 0, -slope + 0.25));
    B.push('tile', boxG(1.9, 0.14, 0.95), trsM(dxp + 0.6 + 0.38, yEave + 2.62, cz + sz, 0, 0, slope - 0.25));
    B.push('glass', boxG(0.1, 0.8, 0.7), trsM(dxp - 0.16, yEave + 1.7, cz + sz));
  }
  // 종루(bell-cote) + 금빛 종
  B.push('stone', boxG(0.9, 2.0, 1.0), trsM(xc3 - w3 / 2 + 0.5, yEave + 5.7, cz));
  B.add('tile', coneG(0.95, 1.5, 4), xc3 - w3 / 2 + 0.5, yEave + 7.45, cz, 0, Math.PI / 4, 0);
  B.add('gold', coneG(0.26, 0.5, 6), xc3 - w3 / 2 + 0.5, yEave + 6.3, cz);
  // 정면 계단 · 현관 · 창 · 배너
  for (let i = 0; i < 4; i++) B.push('trim', boxG(0.62, 0.36, 5.2), trsM(x0 - 0.28 - i * 0.55, G + 0.42 - i * 0.12, cz));
  B.push('dark', boxG(0.2, 3.0, 2.5), trsM(x0 - 0.02, G + 1.5, cz));
  B.push('trim', boxG(0.3, 3.5, 3.1), trsM(x0 - 0.04, G + 1.75, cz));
  B.push('dark', boxG(0.24, 3.0, 2.3), trsM(x0 - 0.12, G + 1.5, cz));
  const gwinX = (ly, lz, key, ww = 0.72, wh = 1.05) => {
    B.push('dark', boxG(0.12, wh + 0.2, ww + 0.2), trsM(fx - 0.08, ly, lz));
    B.push(key, boxG(0.14, wh, ww), trsM(fx - 0.1, ly, lz));
    B.push('wood', boxG(0.16, wh, 0.07), trsM(fx - 0.12, ly, lz));
    B.push('wood', boxG(0.16, 0.07, ww), trsM(fx - 0.12, ly, lz));
  };
  for (const lz of [cz - 3.8, cz, cz + 3.8]) { gwinX(G + 1.95, lz, 'glass'); gwinX(y2 + 0.3 + h2 * 0.52, lz, 'glass'); gwinX(y3 + 0.28 + h3 * 0.52, lz, 'glass'); }
  for (const sx of [-4.3, 4.3]) B.push('banner', new THREE.PlaneGeometry(1.2, 2.4), trsM(fx - 0.16, y2 + 1.6, cz + sx, 0, -Math.PI / 2, 0));
  boxColliders.push({ x1: x0 - 1.9, x2: x1 + 0.5, z1: z0 - 0.7, z2: z1 + 0.7 });
}

function addStall(B, o) {
  const { x, z, rot = 0, cloth = 'clothRed' } = o;
  const M = trsM(x, G, z, 0, rot, 0);
  const P = (key, geo, lx, ly, lz, rx = 0, ry = 0, rz = 0) => B.push(key, geo, mulM(M, trsM(lx, ly, lz, rx, ry, rz)));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P('wood', cylG(0.07, 0.09, 2.5, 6), sx * 1.5, 1.25, sz * 1.0);
  const slope = 0.52, rl = Math.hypot(1.05, 0.7);
  for (const sz of [-1, 1]) P(cloth, boxG(3.5, 0.08, rl), 0, 2.55, sz * 0.52, sz * slope, 0, 0);
  P('wood', boxG(3.5, 0.1, 0.12), 0, 3.12, 0);
  P('wood', boxG(3.0, 0.85, 0.8), 0, 0.42, 0.55);
  P('wood', boxG(3.2, 0.1, 1.0), 0, 0.9, 0.55);
  for (let i = 0; i < 3; i++) P(i % 2 ? 'clothCream' : 'wheat', boxG(0.62, 0.28, 0.52), -0.9 + i * 0.9, 1.08, 0.55);
  P('wood', cylG(0.3, 0.34, 0.62, 8), -1.55, 0.31, -0.85); P('wood', cylG(0.3, 0.34, 0.62, 8), 1.55, 0.31, -0.7);
  P('wood', boxG(0.72, 0.62, 0.72), 1.05, 0.31, -1.15);
}

function addWell(B, x, z) {
  B.add('trim', cylG(1.15, 1.32, 1.0, 14), x, G + 0.5, z);
  B.add('waterBlue', discWaterG(0.95, 14), x, G + 0.86, z);
  for (const sx of [-1, 1]) B.add('wood', boxG(0.16, 2.6, 0.16), x + sx * 0.95, G + 1.75, z);
  B.add('wood', cylG(0.08, 0.08, 2.1, 6), x, G + 2.55, z, 0, 0, Math.PI / 2);
  addGable(B, 'slate', null, trsM(x, 0, z), 2.6, 2.2, G + 3.0, 0.8, 0.2);
  B.add('wood', boxG(0.34, 0.36, 0.34), x + 0.5, G + 1.7, z);
}

/* ═════════════════════════════════════════════════════════════════════════════
   10. 부르가주 필지 가옥 (1층 석조 + 2·3층 목조 제티 돌출 + 박공 지붕 + 호박빛 창)
   ═════════════════════════════════════════════════════════════════════════════ */
function addTownhouse(B, o) {
  const { x, z, ry = 0, w, d, h1 = 3.0, h2 = 2.45, h3 = 2.2, stories = 2, jetty = 0.4, roofH = 3.2,
    roofKey = 'slate', seed = 1, face = 1, baseY = G } = o;
  const Mh = trsM(x, baseY, z, 0, ry + (face < 0 ? Math.PI : 0), 0);
  const P = (key, geo, lx, ly, lz, rx = 0, ry2 = 0, rz = 0) => B.push(key, geo, mulM(Mh, trsM(lx, ly, lz, rx, ry2, rz)));
  const winZ = (ly, lx, lz, key, ww = 0.6, wh = 0.84) => {
    P('dark', boxG(ww + 0.18, wh + 0.18, 0.1), lx, ly, lz);
    P(key, boxG(ww, wh, 0.12), lx, ly, lz);
    P('wood', boxG(0.06, wh, 0.15), lx, ly, lz);
    P('wood', boxG(ww, 0.06, 0.15), lx, ly, lz);
    P('wood', boxG(ww + 0.3, 0.1, 0.2), lx, ly - wh / 2 - 0.12, lz + 0.03);
  };
  const winX = (ly, lx, lz, key, ww = 0.56, wh = 0.78) => {
    P('dark', boxG(0.1, wh + 0.18, ww + 0.18), lx, ly, lz);
    P(key, boxG(0.12, wh, ww), lx, ly, lz);
    P('wood', boxG(0.15, wh, 0.06), lx, ly, lz);
    P('wood', boxG(0.15, 0.06, ww), lx, ly, lz);
  };
  // 기단 + 석조 1층
  P('trim', boxG(w + 0.16, 0.55, d + 0.16), 0, 0.27, 0);
  P('stone', boxG(w, h1, d), 0, h1 / 2, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P('trim', boxG(0.32, h1, 0.32), sx * (w / 2 - 0.04), h1 / 2, sz * (d / 2 - 0.04));
  // 문 + 1층 창
  const doorX = (rnd(seed + 3) - 0.5) * Math.max(0.3, w - 2.9);
  P('wood', boxG(1.05, 2.05, 0.16), doorX, 1.05, d / 2 + 0.03);
  P('trim', boxG(1.45, 0.22, 0.3), doorX, 2.2, d / 2 + 0.06);
  P('trim', boxG(1.5, 0.18, 0.6), doorX, 0.09, d / 2 + 0.3);
  for (const lx of [-w * 0.31, w * 0.31]) if (Math.abs(lx - doorX) > 0.95) winZ(1.62, lx, d / 2 + 0.03, rnd(seed + lx * 3) > 0.25 ? 'glass' : 'glassDim');
  // 뒤·옆 1층 창
  winZ(1.62, (rnd(seed + 5) - 0.5) * w * 0.4, -d / 2 - 0.03, 'glassDim');
  winX(1.6, -(w / 2 + 0.03), (rnd(seed + 6) - 0.5) * d * 0.5, 'glassDim');
  winX(1.6, (w / 2 + 0.03), (rnd(seed + 7) - 0.5) * d * 0.5, 'glass');

  let yCur = h1, wCur = w, dCur = d, zOff = 0;
  if (stories >= 2) {
    const j = jetty, w2 = w + 2 * j, d2 = d + j, z2 = j / 2;
    P('wood', boxG(w2 + 0.06, 0.28, d2 + 0.06), 0, h1 + 0.14, z2);
    P('plaster', boxG(w2, h2, d2), 0, h1 + 0.28 + h2 / 2, z2);
    const fz = z2 + d2 / 2 + 0.02, yb = h1 + 0.28;
    P('wood', boxG(w2, 0.2, 0.14), 0, yb + 0.12, fz);
    P('wood', boxG(w2, 0.2, 0.14), 0, yb + h2 - 0.12, fz);
    for (const t of [-1, -0.36, 0.36, 1]) P('wood', boxG(0.18, h2, 0.14), t * (w2 / 2 - 0.09), yb + h2 / 2, fz);
    for (const sx of [-1, 1]) P('wood', boxG(0.12, h2 * 1.05, 0.12), sx * (w2 / 2 - 0.78), yb + h2 / 2, fz + 0.04, 0, 0, sx * 0.62);
    for (const sx of [-1, 1]) {
      const fx2 = sx * (w2 / 2 + 0.02);
      P('wood', boxG(0.14, 0.2, d2), fx2, yb + 0.12, z2);
      P('wood', boxG(0.14, 0.2, d2), fx2, yb + h2 - 0.12, z2);
      for (const t of [-0.5, 0.5]) P('wood', boxG(0.14, h2, 0.18), fx2, yb + h2 / 2, z2 + t * d2);
    }
    winZ(yb + h2 * 0.53, -w2 * 0.24, fz + 0.02, 'glass');
    winZ(yb + h2 * 0.53, w2 * 0.24, fz + 0.02, rnd(seed + 9) > 0.3 ? 'glass' : 'glassDim');
    winX(yb + h2 * 0.5, -(w2 / 2 + 0.06), z2, rnd(seed + 11) > 0.45 ? 'glass' : 'glassDim');
    winX(yb + h2 * 0.5, (w2 / 2 + 0.06), z2, rnd(seed + 12) > 0.45 ? 'glass' : 'glassDim');
    yCur = yb + h2; wCur = w2; dCur = d2; zOff = z2;
  }
  if (stories >= 3) {
    const j = 0.3, yb = yCur, w3 = wCur + 2 * j, d3 = dCur + j, z3 = zOff + j / 2;
    P('wood', boxG(w3 + 0.06, 0.26, d3 + 0.06), 0, yb + 0.13, z3);
    P('plaster', boxG(w3, h3, d3), 0, yb + 0.26 + h3 / 2, z3);
    const fz = z3 + d3 / 2 + 0.02, yy = yb + 0.26;
    P('wood', boxG(w3, 0.18, 0.14), 0, yy + 0.11, fz);
    P('wood', boxG(w3, 0.18, 0.14), 0, yy + h3 - 0.11, fz);
    for (const t of [-1, -0.34, 0.34, 1]) P('wood', boxG(0.18, h3, 0.14), t * (w3 / 2 - 0.09), yy + h3 / 2, fz);
    winZ(yy + h3 * 0.53, -w3 * 0.24, fz + 0.02, rnd(seed + 21) > 0.35 ? 'glass' : 'glassDim');
    winZ(yy + h3 * 0.53, w3 * 0.24, fz + 0.02, 'glass');
    yCur = yy + h3; wCur = w3; dCur = d3; zOff = z3;
  }
  // 박공 지붕 (용마루 = Z · 정면이 박공)
  const Mroof = mulM(Mh, trsM(0, 0, zOff));
  addGable(B, roofKey, 'plaster', Mroof, wCur, dCur, yCur, roofH, 0.42);
  // 박공 앞면 목조
  const fzg = zOff + dCur / 2 + 0.02, slp = Math.atan2(roofH, wCur / 2), lsl = Math.hypot(wCur / 2, roofH) - 0.25;
  P('wood', boxG(0.16, roofH - 0.2, 0.13), 0, yCur + (roofH - 0.2) / 2, fzg);
  for (const sx of [-1, 1]) P('wood', boxG(0.14, lsl, 0.13), sx * wCur / 4, yCur + roofH / 2 - 0.3, fzg, 0, 0, -sx * slp);
  P('glass', boxG(0.44, 0.56, 0.12), 0, yCur + roofH * 0.36, fzg + 0.02);
  P('dark', boxG(0.6, 0.72, 0.1), 0, yCur + roofH * 0.36, fzg - 0.02);
  // 굴뚝
  const cxL = (rnd(seed + 1) - 0.5) * wCur * 0.5, czL = zOff - dCur * 0.18;
  P('stone', boxG(0.56, roofH + 1.5, 0.56), cxL, yCur + roofH * 0.5 + 0.55, czL);
  P('trim', boxG(0.76, 0.18, 0.76), cxL, yCur + roofH + 1.3, czL);
  const sp = new THREE.Vector3(cxL, yCur + roofH + 1.5, czL).applyMatrix4(Mh);
  return { smoke: [sp.x, sp.y, sp.z] };
}

/* ═════════════════════════════════════════════════════════════════════════════
   11. 성밖 포부르 — 부두 · 크레인 · 창고 · 마구간 · 풍차 · 밀밭 · 민가
   ═════════════════════════════════════════════════════════════════════════════ */
function addBarn(B, o) {
  const { x, z, ry = 0, w, d, h = 5.2, roofH = 3.6, roofKey = 'slate' } = o;
  const Mh = trsM(x, G, z, 0, ry, 0);
  const P = (key, geo, lx, ly, lz, rx = 0, ry2 = 0, rz = 0) => B.push(key, geo, mulM(Mh, trsM(lx, ly, lz, rx, ry2, rz)));
  P('base', boxG(w + 0.2, 1.0, d + 0.2), 0, 0.5, 0);
  P('wood', boxG(w, h, d), 0, 1.0 + (h - 1.0) / 2, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P('trim', boxG(0.34, h, 0.34), sx * (w / 2 - 0.05), 1.0 + (h - 1.0) / 2, sz * (d / 2 - 0.05));
  addGable(B, roofKey, 'wood', Mh, w, d, 1.0 + (h - 1.0), roofH, 0.5);
  // 큰 문 (앞 +Z)
  P('dark', boxG(2.6, 3.0, 0.14), 0, 2.2, d / 2 + 0.02);
  P('wood', boxG(0.14, 3.0, 0.18), 0, 2.2, d / 2 + 0.05);
  P('trim', boxG(3.1, 0.24, 0.3), 0, 3.78, d / 2 + 0.05);
  return null;
}

function addWindmillTower(B, o) {
  const { x, z, ry = 0 } = o;
  const baseY = terrainHeight(x, z);
  B.add('base', cylG(2.9, 3.3, 1.0, 14), x, baseY + 0.5, z);
  B.add('stone', cylG(2.0, 2.75, 8.0, 14), x, baseY + 4.6, z);
  B.add('plaster', cylG(1.75, 2.05, 2.2, 14), x, baseY + 9.7, z);
  // 목조 회랑(gallery)
  B.add('wood', cylG(3.3, 3.3, 0.22, 14), x, baseY + 5.4, z);
  B.add('wood', openCylG(3.25, 3.25, 0.6, 14), x, baseY + 5.8, z);
  // 원뿔 슬레이트 지붕
  B.add('slate', coneG(2.5, 2.8, 14), x, baseY + 10.8 + 1.4, z);
  B.add('gold', coneG(0.12, 0.6, 6), x, baseY + 10.8 + 2.8 + 0.25, z);
  // 문 + 창
  B.add('wood', boxG(0.9, 1.9, 0.2), x + Math.sin(ry) * 2.7, baseY + 0.95, z + Math.cos(ry) * 2.7, 0, ry, 0);
  B.add('glass', boxG(0.44, 0.7, 0.2), x + Math.sin(ry + 1.5) * 2.7, baseY + 3.6, z + Math.cos(ry + 1.5) * 2.7, 0, ry + 1.5, 0);
  const hub = new THREE.Vector3(x + Math.sin(ry) * 2.2, baseY + 10.0, z + Math.cos(ry) * 2.2);
  return { hub, baseY };
}

function buildFaubourg(B, boxColliders, circles, smokeList, out) {
  const F = D.faubourg;
  // ① 강변 부두 (102, 0) · 하역 크레인 (106, 7.5)
  {
    const px = F.dock.pos[0], pz = F.dock.pos[1];
    B.add('wood', boxG(13, 0.3, 7.4), px + 4.2, 0.82, pz);
    for (let i = 0; i < 4; i++) for (const sz of [-1, 1]) {
      B.add('wood', cylG(0.24, 0.28, 4.6, 7), px - 1.6 + i * 3.9, -1.1, pz + sz * 3.3);
    }
    for (let i = 0; i < 5; i++) B.add('wood', boxG(0.3, 0.34, 7.6), px - 1.9 + i * 3.0, 0.64, pz);
    // 화물 더미
    for (const [cx, cz, s] of [[px + 1.5, pz - 2.2, 0.9], [px + 2.7, pz - 2.1, 0.7], [px + 1.9, pz + 2.4, 0.8]]) B.add('wood', boxG(s, s, s), cx, 0.97 + s / 2, cz);
    for (const [cx, cz] of [[px + 5.6, pz + 2.2], [px + 6.4, pz - 1.6]]) B.add('wood', cylG(0.4, 0.44, 0.8, 9), cx, 1.37, cz);
    boxColliders.push({ x1: px - 2.6, x2: px + 10.2, z1: pz - 3.7, z2: pz + 3.7 });
    // 크레인 부두
    const jx = F.jettyCrane.pos[0], jz = F.jettyCrane.pos[1];
    B.add('wood', boxG(8.4, 0.28, 6.6), jx - 0.6, 0.8, jz);
    for (let i = 0; i < 3; i++) for (const sz of [-1, 1]) B.add('wood', cylG(0.22, 0.26, 4.4, 7), jx - 3.8 + i * 3.5, -1.1, jz + sz * 2.9);
    for (let i = 0; i < 4; i++) B.add('wood', boxG(0.28, 0.32, 6.9), jx - 4.0 + i * 2.8, 0.62, jz);
    // 하역 크레인 — 수직 기둥 + 경사 붐 + 역추 + 밧줄 + 화물
    const cy = 0.94;
    B.add('wood', boxG(0.5, 6.4, 0.5), jx - 0.4, cy + 3.2, jz);
    B.add('wood', boxG(0.34, 0.34, 6.6), jx + 1.9, cy + 5.6, jz, 0, 0, 0);
    addBeam(B, 'wood', [jx - 0.4, cy + 6.3, jz], [jx + 4.6, cy + 8.2, jz], 0.3, 0.3);
    addBeam(B, 'wood', [jx - 0.4, cy + 5.0, jz], [jx + 4.0, cy + 7.9, jz], 0.18, 0.18);
    B.add('stone', boxG(1.1, 1.0, 1.1), jx - 1.5, cy + 6.6, jz);
    B.add('iron', cylG(0.06, 0.06, 8.0, 5), jx + 4.55, cy + 4.2, jz);
    B.add('wood', boxG(0.9, 0.8, 0.9), jx + 4.55, cy + 0.9, jz);
    boxColliders.push({ x1: jx - 4.8, x2: jx + 3.6, z1: jz - 3.3, z2: jz + 3.3 });
    out.cranePos = [jx, jz];
    // 정박 범선 2척 (절차)
    for (const [bx, bz, brot] of [[jx + 6.6, jz - 4.0, 0.12], [px + 7.0, pz + 6.6, -0.18]]) {
      const Mb = trsM(bx, WATER_Y + 0.28, bz, 0, brot, 0);
      B.push('wood', boxG(1.9, 0.75, 5.4), mb(Mb, 0, 0.35, 0));
      B.push('wood', boxG(1.5, 0.5, 1.2), mb(Mb, 0, 0.45, 3.15));
      B.push('trim', boxG(1.6, 0.14, 5.0), mb(Mb, 0, 0.78, 0));
      B.push('wood', cylG(0.09, 0.12, 4.6, 6), mb(Mb, 0, 2.9, 0.3));
      B.push('clothCream', boxG(0.08, 2.8, 2.0), mb(Mb, 0.1, 3.2, 0.1));
    }
  }
  // ② 창고 (98, -14) · 마구간 (96, 18)
  {
    const w = F.warehouse;
    addBarn(B, { x: w.pos[0], z: w.pos[1], ry: Math.PI / 2, w: w.depthM, d: w.widthM, h: 5.0, roofH: 3.4, roofKey: 'slate' });
    boxColliders.push({ x1: w.pos[0] - w.widthM / 2 - 0.4, x2: w.pos[0] + w.widthM / 2 + 0.4, z1: w.pos[1] - w.depthM / 2 - 0.4, z2: w.pos[1] + w.depthM / 2 + 0.4 });
    const s = F.stable;
    const sx = s.pos[0], sz = s.pos[1], shy = terrainHeight(sx, sz);
    // 열린 헛간 (기둥 6 + 지붕 + 안쪽 칸막이 + 여물)
    for (const szz of [-1, 1]) for (const sxx of [-1, 0, 1]) B.add('wood', boxG(0.24, 3.1, 0.24), sx + sxx * 4.6, shy + 1.55, sz + szz * 2.7);
    B.add('wood', boxG(10.4, 0.24, 0.3), sx, shy + 2.6, sz - 2.7);
    addGable(B, 'thatch', 'wood', trsM(sx, shy, sz), 6.2, 10.2, shy + 3.1, 2.2, 0.45);
    B.add('wood', boxG(0.18, 2.2, 5.2), sx - 1.6, shy + 1.1, sz);
    B.add('wood', boxG(0.18, 2.2, 5.2), sx + 1.6, shy + 1.1, sz);
    B.add('wheat', boxG(2.4, 0.7, 3.0), sx + 3.2, shy + 0.35, sz + 0.8);
    boxColliders.push({ x1: sx - 5.4, x2: sx + 5.4, z1: sz - 3.3, z2: sz + 3.3 });
  }
  // ③ 회전 풍차 2기
  out.windmills = [];
  for (const wm of F.windmills) {
    const ry = -2.2; // 남서풍 맞이
    const info = addWindmillTower(B, { x: wm.pos[0], z: wm.pos[1], ry });
    out.windmills.push({ x: wm.pos[0], z: wm.pos[1], ry, hub: info.hub });
    circles.push({ x: wm.pos[0], z: wm.pos[1], r: 3.6 });
  }
  // ④ 노란 밀밭 3곳 (지형에 붙는 그리드)
  for (const f of F.wheatFields) {
    const gx = 10, gz = 8, gw = f.widthM, gd = f.depthM;
    const geo = new THREE.PlaneGeometry(gw, gd, gx, gz); geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const wx = f.pos[0] + pos.getX(i), wz = f.pos[1] + pos.getZ(i);
      pos.setY(i, terrainHeight(wx, wz) + 0.16);
      uv.setXY(i, wx, wz);
    }
    geo.computeVertexNormals();
    B.push('wheat', geo, trsM(f.pos[0], 0, f.pos[1]));
  }
  // ⑤ 포부르 민가 (데이터 5 + 확장 14) — 도로를 향해 약간씩 다른 방향
  const cottageDefs = [
    ...F.cottages.map((c) => ({ x: c.pos[0], z: c.pos[1], w: c.widthM, d: c.depthM, ry: 0.15 })),
    // 남쪽 바비칸 가도 양쪽
    { x: -12.5, z: 104.5, w: 5.2, d: 4.4, ry: -0.25 }, { x: 12.0, z: 105.5, w: 5.0, d: 4.2, ry: 0.3 },
    { x: -19.0, z: 116.0, w: 4.8, d: 4.0, ry: 0.1 }, { x: 19.0, z: 117.5, w: 5.0, d: 4.2, ry: -0.15 },
    { x: 52.0, z: 102.0, w: 5.0, d: 4.2, ry: 0.6 }, { x: -48.0, z: 98.0, w: 5.0, d: 4.2, ry: -0.4 },
    // 동쪽 부두·창고 주변
    { x: 91.5, z: -34.0, w: 5.2, d: 4.4, ry: 0.35 }, { x: 96.0, z: -43.0, w: 4.8, d: 4.0, ry: -0.2 },
    { x: 88.5, z: 30.0, w: 5.0, d: 4.2, ry: 1.2 }, { x: 93.0, z: 40.0, w: 4.8, d: 4.0, ry: 0.9 },
    { x: 88.0, z: 50.0, w: 5.0, d: 4.2, ry: 0.5 },
    // 서쪽 풍차 가도
    { x: -72.0, z: 92.0, w: 5.0, d: 4.2, ry: -0.5 }, { x: -80.5, z: 100.0, w: 4.8, d: 4.0, ry: 0.25 },
    { x: -64.0, z: 80.0, w: 5.0, d: 4.2, ry: 0.4 }
  ];
  const cottageSmoke = [];
  cottageDefs.forEach((c, i) => {
    const baseY = terrainHeight(c.x, c.z) - 0.12;
    const seed = 4200 + i * 13.7;
    const roofKey = i % 3 === 0 ? 'thatch' : (i % 3 === 1 ? 'tile' : 'slate');
    const r = addTownhouse(B, { x: c.x, z: c.z, ry: c.ry, w: c.w, d: c.d, stories: 2, h1: 2.6, h2: 2.0, jetty: 0.18, roofH: 2.5, roofKey, seed, baseY });
    if (r && r.smoke) cottageSmoke.push(r.smoke);
    boxColliders.push({ x1: c.x - c.d / 2 - 0.5, x2: c.x + c.d / 2 + 0.5, z1: c.z - c.w / 2 - 0.5, z2: c.z + c.w / 2 + 0.5 });
    out.houses.push({ x: c.x, z: c.z, w: c.w, d: c.d, ry: c.ry, kind: 'cottage' });
  });
  for (const s of cottageSmoke) smokeList.push(s);
  out.houses.push({ x: F.warehouse.pos[0], z: F.warehouse.pos[1], w: 10, d: 7, ry: Math.PI / 2, kind: 'barn' });
  out.houses.push({ x: F.stable.pos[0], z: F.stable.pos[1], w: 10, d: 6.5, ry: 0, kind: 'stable' });
}
function mb(Mh, x, y, z) { return mulM(Mh, trsM(x, y, z)); }

/* ═════════════════════════════════════════════════════════════════════════════
   12. 부르가주 필지 28채 배치 · 중정 · 나무(InstancedMesh) · 풍차 날개 · 연기 · 글로우
   ═════════════════════════════════════════════════════════════════════════════ */
function buildCityHouses(B, circles, obbs, boxColliders, smokeList, out) {
  const lots = D.burgageLots;
  const byWard = new Map();
  lots.forEach((lot, i) => {
    const a = lot.angleDeg * Math.PI / 180;
    const ry = Math.PI / 2 - a;
    const w = lot.widthM - 0.08, d = lot.depthM - 0.12;
    const over = lot.overhangUpperFloor;
    const seed = 1300 + i * 17.31;
    const roofKey = (i % 5 === 1 || i % 5 === 3) ? 'tile' : 'slate';
    const r = addTownhouse(B, {
      x: lot.pos[0], z: lot.pos[1], ry, w, d, stories: lot.stories,
      jetty: over ? 0.42 : 0.04, h1: 3.05, h2: 2.45, h3: 2.2,
      roofH: 3.0 + rnd(seed) * 0.9, roofKey, seed
    });
    if (r && r.smoke && (i % 3 === 0)) smokeList.push(r.smoke);
    obbs.push({ x: lot.pos[0], z: lot.pos[1], ca: Math.cos(a), sa: Math.sin(a), hw: w / 2 + 0.14, hd: d / 2 + 0.32, front: 0.62 });
    out.houses.push({ x: lot.pos[0], z: lot.pos[1], w, d, ry, kind: 'burgage', ward: lot.ward });
    if (!byWard.has(lot.ward)) byWard.set(lot.ward, []);
    byWard.get(lot.ward).push({ a: lot.angleDeg, id: lot.id });
  });
  // 연속 가로벽 — 같은 구역 이웃 필지 사이 돌담 + 나무 대문
  for (const [, arr] of byWard) {
    arr.sort((p, q) => p.a - q.a);
    for (let i = 0; i < arr.length - 1; i++) {
      const am = ((arr[i].a + arr[i + 1].a) / 2) * Math.PI / 180;
      const rr = 40.3, x = Math.cos(am) * rr, z = Math.sin(am) * rr;
      const arc = ((arr[i + 1].a - arr[i].a) * Math.PI / 180) * rr;
      const gapLen = arc - (D.burgageLots[0].widthM - 0.08) - 0.16;
      if (gapLen < 0.5) continue;
      const ry = Math.PI / 2 - am;
      B.add('stone', boxG(gapLen, 2.3, 0.42), x, G + 1.15, z, 0, ry, 0);
      B.add('trim', boxG(gapLen + 0.14, 0.2, 0.58), x, G + 2.38, z, 0, ry, 0);
      B.add('wood', boxG(Math.min(1.25, gapLen - 0.35), 1.78, 0.3), x, G + 0.89, z, 0, ry, 0);
    }
  }
  // 내부 중정 4곳 — 잔디 원 + 울타리 + 우물
  for (const c of D.innerCourtyards) {
    B.add('grassPatch', circleG(c.radiusM, 20), c.pos[0], G + 0.06, c.pos[1]);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.3;
      B.add('wood', boxG(0.18, 0.9, 0.18), c.pos[0] + Math.sin(a) * (c.radiusM - 0.4), G + 0.45, c.pos[1] + Math.cos(a) * (c.radiusM - 0.4));
    }
  }
  addWell(B, D.innerCourtyards[0].pos[0] + 0.7, D.innerCourtyards[0].pos[1] - 0.5);
  out.courtyardTrees = D.innerCourtyards.map((c) => [c.pos[0] - 0.8, c.pos[1] + 0.9]);
}

function buildTrees(group, out, boxColliders, circles) {
  const rng = createSeededRng(20261229);
  const broad = [], conif = [];
  const nodeById = new Map(D.streetGraph.nodes.map((n) => [n.id, n]));
  const segs = D.streetGraph.edges.map((e) => {
    const A = nodeById.get(e.from).pos, Bn = nodeById.get(e.to).pos;
    return [A[0], A[1], Bn[0], Bn[1]];
  });
  const nearRoad = (x, z) => { for (const s of segs) if (segDist(x, z, s) < 4.6) return true; return false; };
  const nearThing = (x, z) => {
    for (const c of circles) if (Math.hypot(x - c.x, z - c.z) < c.r + 3.2) return true;
    for (const b of boxColliders) if (x > b.x1 - 3 && x < b.x2 + 3 && z > b.z1 - 3 && z < b.z2 + 3) return true;
    for (const w of out.wheatFields) if (Math.abs(x - w.x) < w.w / 2 + 2.5 && Math.abs(z - w.z) < w.d / 2 + 2.5) return true;
    return false;
  };
  const isFree = (x, z) => {
    const r = Math.hypot(x, z);
    if (r < MOAT_OUT + 5 || r > 190) return false;
    if (waterDepth(x, z) > 0.01) return false;
    if (nearRoad(x, z) || nearThing(x, z)) return false;
    if (x < -66 && z > -44 && z < 78) return false;   // 서쪽 밀밭·풍차 들판
    if (x > 78 && Math.abs(z) < 62) return false;      // 동쪽 부두 평지
    return true;
  };
  // 숲 군락 14곳 — 중심 주변에 몰아 심고, 나머지는 산발적으로
  for (let c = 0; c < 60 && broad.length + conif.length < 360; c++) {
    const cx = (rng() * 2 - 1) * 176, cz = (rng() * 2 - 1) * 176;
    if (!isFree(cx, cz)) continue;
    const rad = 14 + rng() * 22, n = 5 + Math.floor(rng() * 7);
    for (let i = 0; i < n && broad.length + conif.length < 380; i++) {
      const a = rng() * 6.28, d = Math.sqrt(rng()) * rad;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (!isFree(x, z)) continue;
      const sc = 1.15 + rng() * 0.95;
      if (rng() < 0.72) broad.push([x, z, sc]); else conif.push([x, z, sc]);
    }
  }
  for (let i = 0; i < 2600 && (broad.length < 300 || conif.length < 150); i++) {
    const x = (rng() * 2 - 1) * 186, z = (rng() * 2 - 1) * 186;
    if (!isFree(x, z)) continue;
    const sc = 1.1 + rng() * 0.9;
    if (rng() < 0.7) { if (broad.length < 300) broad.push([x, z, sc]); }
    else if (conif.length < 150) conif.push([x, z, sc]);
  }
  // 츠빙거 완충 회랑 가로수 (성벽 사이 잔디 회랑 — 8그루)
  for (let i = 0; i < 10; i++) {
    const ang = (i + 0.5) * (Math.PI * 2 / 10) + 0.2;
    if (Math.abs(Math.sin(ang)) > 0.93 || Math.abs(Math.cos(ang)) > 0.93) continue; // 성문 통로 비움
    broad.push([Math.sin(ang) * 62.6, Math.cos(ang) * 62.6, 0.72 + (i % 3) * 0.07]);
  }
  // 도시 내부 나무 — 중정 4 + 광장 북서 1
  let k = 0;
  for (const sp of out.courtyardTrees) broad.push([sp[0], sp[1], 0.74 + (k++ % 2) * 0.08]);
  broad.push([-12.6, -1.4, 0.7]); broad.push([12.6, -1.4, 0.7]);

  const trunkGeo = new THREE.CylinderGeometry(0.17, 0.26, 2.0, 5, 1); trunkGeo.translate(0, 1.0, 0);
  const icoGeo = new THREE.IcosahedronGeometry(1.55, 0);
  const coneGeo = new THREE.ConeGeometry(1.4, 4.2, 6, 1); coneGeo.translate(0, 2.1, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ name: 'arden_trunk', color: 0x5b4331, roughness: 1.0 });
  const broadMat = new THREE.MeshStandardMaterial({ name: 'arden_leaf', color: 0x4f7c36, roughness: 0.95, flatShading: true });
  const conifMat = new THREE.MeshStandardMaterial({ name: 'arden_leaf_dark', color: 0x2f5837, roughness: 0.95, flatShading: true });
  const total = broad.length + conif.length;
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, total);
  const leavesB = new THREE.InstancedMesh(icoGeo, broadMat, broad.length);
  const leavesC = new THREE.InstancedMesh(coneGeo, conifMat, conif.length);
  trunks.name = 'ArdenTreesTrunks'; leavesB.name = 'ArdenTreesBroad'; leavesC.name = 'ArdenTreesConifer';
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Pv = new THREE.Vector3(), Sv = new THREE.Vector3();
  let ti = 0;
  const place = (x, z, sc, isConif, idx) => {
    const y = terrainHeight(x, z);
    Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (x * 0.7 + z * 1.3) % 6.28);
    M.compose(Pv.set(x, y, z), Q, Sv.set(sc, sc, sc)); trunks.setMatrixAt(ti++, M);
    if (isConif) { M.compose(Pv.set(x, y + 1.4 * sc, z), Q, Sv.set(sc, sc, sc)); leavesC.setMatrixAt(idx, M); }
    else { M.compose(Pv.set(x, y + 1.7 * sc + 1.15 * sc, z), Q, Sv.set(sc * 1.05, sc * 0.95, sc * 1.05)); leavesB.setMatrixAt(idx, M); }
  };
  broad.forEach((t, i) => place(t[0], t[1], t[2], false, i));
  conif.forEach((t, i) => place(t[0], t[1], t[2], true, i));
  for (const m of [trunks, leavesB, leavesC]) { m.castShadow = true; m.receiveShadow = false; m.instanceMatrix.needsUpdate = true; m.frustumCulled = false; group.add(m); }
  out.trees = { broad: broad.length, conif: conif.length, total };
}

function buildWindmills(group, out, mats) {
  const blades = [];
  for (let k = 0; k < 4; k++) {
    const g1 = boxG(0.22, 5.6, 0.18); g1.translate(0, 2.8, 0);
    const g2 = boxG(1.0, 3.4, 0.09); g2.translate(0.56, 3.7, 0.06);
    const g3 = boxG(1.24, 0.11, 0.14); g3.translate(0.56, 1.95, 0.08);
    const merged = mergeGeometries([g1.toNonIndexed(), g2.toNonIndexed(), g3.toNonIndexed()], false);
    g1.dispose(); g2.dispose(); g3.dispose();
    merged.rotateZ(k * Math.PI / 2);
    blades.push(merged);
  }
  const bladeGeo = mergeGeometries(blades, false);
  for (const b of blades) b.dispose();
  const spinners = [];
  for (const wm of out.windmills) {
    const sp = new THREE.Mesh(bladeGeo, mats.wood);
    sp.name = 'WindmillSails'; sp.position.copy(wm.hub);
    sp.rotation.order = 'YXZ'; sp.rotation.y = wm.ry;
    sp.castShadow = true; sp.receiveShadow = false; sp.frustumCulled = false;
    group.add(sp); spinners.push(sp);
  }
  return spinners;
}

function buildSmoke(group, smokeList) {
  const tex = makeSmokeTexture();
  const sprites = [];
  const n = Math.min(smokeList.length, 10);
  for (let i = 0; i < n; i++) {
    const mat = new THREE.SpriteMaterial({ map: tex, color: 0xe9e3d7, transparent: true, opacity: 0.30, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    sp.position.set(smokeList[i][0], smokeList[i][1], smokeList[i][2]);
    sp.userData = { base: smokeList[i], phase: i * 1.37, speed: 0.42 + (i % 3) * 0.08 };
    group.add(sp); sprites.push(sp);
  }
  return sprites;
}

function buildGlows(group, glowSpots) {
  const tex = makeGlowTexture();
  const mat = new THREE.SpriteMaterial({ map: tex, color: 0xffffff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.85 });
  const list = [];
  for (const [x, y, z, sc] of glowSpots) {
    const sp = new THREE.Sprite(mat); sp.position.set(x, y, z); sp.scale.set(sc, sc, 1);
    sp.userData = { base: sc, phase: (x * 1.7 + z * 0.9) % 6.28 };
    group.add(sp); list.push(sp);
  }
  return list;
}

/* ═════════════════════════════════════════════════════════════════════════════
   13. 재질 세트
   ═════════════════════════════════════════════════════════════════════════════ */
function buildMaterials(tex) {
  const mk = (name, o) => { const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o }); m.name = name; return m; };
  const bannerTex = makeBannerTexture();
  const mats = {
    stone: mk('arden_stone', { map: tex.ashlar.map, bumpMap: tex.ashlar.bumpMap, bumpScale: 1.7, roughness: 0.94, color: 0xf4eee2 }),
    base: mk('arden_base', { map: tex.ashlar.map, bumpMap: tex.ashlar.bumpMap, bumpScale: 2.2, roughness: 0.97, color: 0xd6cbb4 }),
    trim: mk('arden_trim', { map: tex.ashlar.map, bumpMap: tex.ashlar.bumpMap, bumpScale: 1.0, roughness: 0.88, color: 0xfff7e6 }),
    cobble: mk('arden_cobble', { map: tex.flag.map, bumpMap: tex.flag.bumpMap, bumpScale: 1.8, roughness: 0.95, color: 0xece2d0 }),
    paving: mk('arden_paving', { map: tex.flag.map, bumpMap: tex.flag.bumpMap, bumpScale: 1.5, roughness: 0.92, color: 0xfff0d8 }),
    dirt: mk('arden_dirt', { map: tex.dirt.map, bumpMap: tex.dirt.bumpMap, bumpScale: 1.4, roughness: 1.0, color: 0xd8c4a4 }),
    slate: mk('arden_slate', { map: tex.slate.map, bumpMap: tex.slate.bumpMap, bumpScale: 1.6, roughness: 0.74, color: 0xd8dfe8 }),
    tile: mk('arden_tile', { map: tex.tile.map, bumpMap: tex.tile.bumpMap, bumpScale: 1.6, roughness: 0.84, color: 0xf2dccb }),
    thatch: mk('arden_thatch', { map: tex.thatch.map, bumpMap: tex.thatch.bumpMap, bumpScale: 1.6, roughness: 0.98, color: 0xf0e0b8 }),
    plaster: mk('arden_plaster', { map: tex.plaster.map, bumpMap: tex.plaster.bumpMap, bumpScale: 1.1, roughness: 0.92, color: 0xfbf2de }),
    wood: mk('arden_wood', { map: tex.wood.map, bumpMap: tex.wood.bumpMap, bumpScale: 1.3, roughness: 0.88, color: 0xe6d1b4 }),
    dark: mk('arden_dark', { color: 0x2c1f14, roughness: 0.9 }),
    glass: mk('arden_glass_lit', { color: 0xf3b269, emissive: 0xff9438, emissiveIntensity: 1.15, roughness: 0.5 }),
    glassDim: mk('arden_glass_dim', { color: 0x36485c, roughness: 0.35, metalness: 0.2 }),
    iron: mk('arden_iron', { color: 0x2e3138, roughness: 0.5, metalness: 0.65 }),
    gold: mk('arden_gold', { color: 0xd9a94e, roughness: 0.38, metalness: 0.7 }),
    rock: mk('arden_rock', { map: tex.rock.map, bumpMap: tex.rock.bumpMap, bumpScale: 2.1, roughness: 0.98, color: 0xdcd3c4 }),
    grassPatch: mk('arden_grass_patch', { map: tex.grass.map, bumpMap: tex.grass.bumpMap, bumpScale: 0.9, roughness: 1.0, color: 0xa8b890 }),
    wheat: mk('arden_wheat', { map: tex.wheat.map, bumpMap: tex.wheat.bumpMap, bumpScale: 1.2, roughness: 0.92, color: 0xfff0c0 }),
    clothRed: mk('arden_cloth_red', { color: 0x8e2f2a, roughness: 0.95 }),
    clothBlue: mk('arden_cloth_blue', { color: 0x2a4272, roughness: 0.95 }),
    clothCream: mk('arden_cloth_cream', { color: 0xd8c7a2, roughness: 0.95 }),
    banner: mk('arden_banner', { map: bannerTex, roughness: 0.85, side: THREE.DoubleSide, emissive: 0x0c1630, emissiveIntensity: 0.5 }),
    waterBlue: mk('arden_fountain_water', { color: 0x4aa3b0, roughness: 0.16, metalness: 0.05, emissive: 0x1d5a68, emissiveIntensity: 0.35 })
  };
  return { mats, bannerTex };
}

/* ═════════════════════════════════════════════════════════════════════════════
   14. createArdenOuterCity — 2막 아덴성 외곽 대도시 1단계 월드
   ═════════════════════════════════════════════════════════════════════════════ */
export function createArdenOuterCity(opts = {}) {
  const group = new THREE.Group(); group.name = 'ArdenOuterCity';
  buildAtmosphere(opts.scene || group);

  /* ① 절차 PBR 텍스처 (512/256 · 결정론) */
  const tex = {
    ashlar: makeTex(512, paintAshlar, 3, 'arden_ashlar'),
    flag: makeTex(512, paintFlagstone, 4, 'arden_flag'),
    slate: makeTex(256, paintSlate, 2.0, 'arden_slate'),
    tile: makeTex(256, paintTerracotta, 2.4, 'arden_tile'),
    plaster: makeTex(256, paintPlaster, 3, 'arden_plaster'),
    wood: makeTex(256, paintWood, 2, 'arden_wood'),
    grass: makeTex(512, paintGrass, 8, 'arden_grass'),
    wheat: makeTex(256, paintWheat, 4, 'arden_wheat'),
    rock: makeTex(512, paintRock, 6, 'arden_rock'),
    thatch: makeTex(256, paintThatch, 3, 'arden_thatch'),
    dirt: makeTex(256, paintDirt, 5, 'arden_dirt')
  };
  const { mats, bannerTex } = buildMaterials(tex);

  /* ② 지형 · 물 · 절벽 기단 */
  const terrain = buildTerrain(tex); group.add(terrain.mesh);
  const waterNoise = makeWaterNoiseTexture(256);
  const water = buildWater(waterNoise); group.add(water.mesh);

  /* ③ 도시 · 포부르 병합 배치 */
  const B = new Batch(mats, 'ArdenOuterCityMesh');
  const circles = [], obbs = [], boxColliders = [], smokeList = [], glowSpots = [];
  const out = { houses: [], windmills: [], wheatFields: [], cranePos: null, keepTop: 0, courtyardTrees: [] };
  for (const f of D.faubourg.wheatFields) out.wheatFields.push({ x: f.pos[0], z: f.pos[1], w: f.widthM, d: f.depthM });

  // 도시 바닥 판석 디스크 (r 72.7) + 광장 포석 + 연석
  B.push('cobble', circleG(72.7, 72), trsM(0, G + 0.03, 0));
  B.push('paving', boxG(PLAZA.widthM, 0.09, PLAZA.depthM), trsM(PLAZA.center[0], G + 0.05, PLAZA.center[1]));
  for (const [px, pz, pw, pd] of [
    [PLAZA.center[0], PLAZA.center[1] - PLAZA.depthM / 2, PLAZA.widthM + 0.5, 0.42],
    [PLAZA.center[0], PLAZA.center[1] + PLAZA.depthM / 2, PLAZA.widthM + 0.5, 0.42],
    [PLAZA.center[0] - PLAZA.widthM / 2, PLAZA.center[1], 0.42, PLAZA.depthM + 0.5],
    [PLAZA.center[0] + PLAZA.widthM / 2, PLAZA.center[1], 0.42, PLAZA.depthM + 0.5]
  ]) B.add('base', boxG(pw, 0.16, pd), px, G + 0.08, pz);

  // 광장 — 분수 · 노점 4 · 우물
  addFountain(B, PLAZA.fountain.pos[0], PLAZA.fountain.pos[1]);
  circles.push({ x: PLAZA.fountain.pos[0], z: PLAZA.fountain.pos[1], r: 2.95 });
  for (const s of PLAZA.stallSlots) {
    addStall(B, { x: s.pos[0], z: s.pos[1], rot: s.rotationRad, cloth: /cloth/.test(s.propRef) ? 'clothRed' : 'clothBlue' });
    boxColliders.push({ x1: s.pos[0] - 1.95, x2: s.pos[0] + 1.95, z1: s.pos[1] - 1.35, z2: s.pos[1] + 1.35 });
  }
  addWell(B, PLAZA.wellPos[0], PLAZA.wellPos[1]);
  circles.push({ x: PLAZA.wellPos[0], z: PLAZA.wellPos[1], r: 1.55 });

  // 가로등 — 대가로 · 광장 · 츠빙거 · 바비칸 앞
  const lanterns = [
    [-3.9, 22, G], [3.9, 22, G], [-3.9, 33, G], [3.9, 33, G], [-3.9, 44, G], [3.9, 44, G],
    [-11.0, 0.4, G], [11.0, 0.4, G], [-11.0, 16.0, G], [11.0, 16.0, G],
    [-4.4, 59.1, G], [4.4, 59.1, G], [-4.6, 94.2, G], [4.6, 94.2, G]
  ];
  for (const [lx, lz, ly] of lanterns) { addLantern(B, lx, lz, ly, glowSpots); circles.push({ x: lx, z: lz, r: 0.3 }); }

  buildFortifications(B, circles, boxColliders);
  buildCitadel(B, circles, boxColliders, out);
  buildCathedral(B, boxColliders);
  buildGuildhall(B, boxColliders);
  buildCityHouses(B, circles, obbs, boxColliders, smokeList, out);
  buildFaubourg(B, boxColliders, circles, smokeList, out);
  buildRoads(B);

  // 성문 통행구 주변 충돌 (문루 좌우 벽체 + 바비칸) — 성벽 고리는 blocked() 가 담당
  const cityGroup = B.finalize(); group.add(cityGroup);

  /* ④ 나무(InstancedMesh) · 풍차 날개 · 연기 · 글로우 */
  buildTrees(group, out, boxColliders, circles);
  const windmillSpinners = buildWindmills(group, out, mats);
  const smoke = buildSmoke(group, smokeList);
  const glows = buildGlows(group, glowSpots);

  /* ⑤ GLB NPC 4종 (Batch 24 · 512 다운스케일) — 바비칸 경비대장·석궁병 2·학자 */
  const B24 = './assets/models/batch24/';
  const glbDefs = {
    captain: { url: B24 + 'b24-arden-captain-sf3d.glb', tris: 20728, texCap: 512 },
    guard: { url: B24 + 'b24-arden-crossbow-guard-sf3d.glb', tris: 15100, texCap: 512 },
    scholar: { url: B24 + 'b24-arden-scholar-sf3d.glb', tris: 15744, texCap: 512 }
  };
  const instances = [
    { key: 'captain', x: 3.3, z: 86.6, face: 0.1, name: 'BarbicanCaptain', collide: 0.45 },
    { key: 'guard', x: -3.1, z: 86.2, face: -0.1, name: 'BarbicanGuardL', collide: 0.42 },
    { key: 'guard', x: 3.3, z: 51.6, face: 0.15, name: 'InnerGateGuard', collide: 0.42 },
    { key: 'scholar', x: -7.4, z: 13.0, face: 2.1, name: 'ArdenScholar', collide: 0.42 }
  ];
  const GLB_TEX_SLOTS = ['map', 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap'];
  const loaded = {}; let glbTris = 0; const glbTexStat = { source: 0, downscaled: 0, srcMB: 0, capMB: 0 };
  function downscaleTex(t, cap) {
    const img = t.image; const w = img.width || 0, h = img.height || 0;
    const s = Math.min(1, cap / Math.max(w, h));
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * s)); cv.height = Math.max(1, Math.round(h * s));
    const ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    const nt = new THREE.CanvasTexture(cv); nt.flipY = t.flipY; nt.wrapS = t.wrapS; nt.wrapT = t.wrapT;
    nt.colorSpace = t.colorSpace; nt.anisotropy = 2; nt.generateMipmaps = true; nt.needsUpdate = true;
    return nt;
  }
  function loadGLB(key) {
    return new Promise((resolve) => {
      const def = glbDefs[key];
      new GLTFLoader(opts.manager).load(def.url, (gltf) => {
        const src = gltf.scene; src.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(src);
        const size = box.getSize(new THREE.Vector3());
        const cap = def.texCap || 512; const seen = new Set();
        src.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = true; o.receiveShadow = true;
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of ms) {
            if (!m) continue; m.side = THREE.FrontSide;
            for (const slot of GLB_TEX_SLOTS) {
              const t = m[slot]; if (!t || seen.has(t.uuid)) continue; seen.add(t.uuid);
              const img = t.image, w = (img && img.width) || 0, h = (img && img.height) || 0;
              if (w && h) {
                glbTexStat.source += 1; glbTexStat.srcMB += w * h * 4 * 1.334 / 1048576;
                if (Math.max(w, h) > cap) { m[slot] = downscaleTex(t, cap); t.dispose(); glbTexStat.downscaled += 1; glbTexStat.capMB += cap * cap * 4 * 1.334 / 1048576; }
                else { t.anisotropy = 2; glbTexStat.capMB += w * h * 4 * 1.334 / 1048576; }
              }
            }
            m.needsUpdate = true;
          }
        });
        loaded[key] = { scene: src, size, min: box.min.clone(), max: box.max.clone() };
        resolve(key);
      }, undefined, () => { loaded[key] = null; resolve(key); });
    });
  }
  function instantiate(def, idx) {
    const src = loaded[def.key]; if (!src) return null;
    const wrap = new THREE.Group(); wrap.name = def.name || ('GLB_' + def.key + '_' + idx);
    const inst = src.scene.clone(true);
    const s = 1.86 / src.size.y;
    inst.scale.setScalar(s);
    inst.position.set(-(src.min.x + src.max.x) / 2 * s, -src.min.y * s, -(src.min.z + src.max.z) / 2 * s);
    wrap.add(inst);
    wrap.position.set(def.x, G, def.z);
    wrap.rotation.y = (def.face ?? 0) + Math.PI;
    group.add(wrap); glbTris += glbDefs[def.key].tris;
    if (def.collide) circles.push({ x: def.x, z: def.z, r: def.collide });
    return wrap;
  }

  /* ⑥ 충돌 판정 · 지면 */
  const CIT_RING = CIT.wallRadiusM, CIT_TH = CIT.wallThicknessM;
  function blocked(x, z) {
    const PR = 0.42;
    const r = Math.hypot(x, z);
    if (r > WORLD_R) return true;
    if (r > MOAT_IN - 0.8 && r < MOAT_OUT + 0.8) {
      const south = Math.abs(x) <= 2.7 && z > 0, east = Math.abs(z) <= 2.35 && x > 0;
      if (!south && !east) return true;
    }
    for (const [R, T, hwS, hwE] of [[R_OUT, T_OUT, 2.5, 2.1], [R_IN, T_IN, 2.5, 2.1]]) {
      if (Math.abs(r - R) < T / 2 + 0.55) {
        const south = Math.abs(x) <= hwS && z > 0, east = Math.abs(z) <= hwE && x > 0;
        if (!south && !east) return true;
      }
    }
    // 바비칸 문루 벽 + 옆 방벽
    const bz = D.moat.barbican.pos[1];
    if (z > bz - 1.9 && z < bz + 1.9 && Math.abs(x) > 2.35 && Math.abs(x) < 7.4) return true;
    if (z > 88.4 && z < 95.2 && Math.abs(x) > 7.2 && Math.abs(x) < 12.8) return true;
    // 내성 성벽 고리 (남문 통로 제외)
    const dc = Math.hypot(x - CIT_X, z - CIT_Z);
    if (Math.abs(dc - CIT_RING) < CIT_TH / 2 + 0.6) {
      const gate = Math.abs(x) <= 1.75 && z > CIT_Z;
      if (!gate) return true;
    }
    // 계단 난간 통로 제한
    if (z > -20.2 && z < -10.0 && Math.abs(x) > 1.62 && dc < 26) return true;
    for (let i = 0; i < circles.length; i++) {
      const c = circles[i], dx = x - c.x, dz = z - c.z, rr = c.r + PR;
      if (dx * dx + dz * dz < rr * rr) return true;
    }
    for (let i = 0; i < boxColliders.length; i++) {
      const b = boxColliders[i];
      if (x > b.x1 - PR && x < b.x2 + PR && z > b.z1 - PR && z < b.z2 + PR) return true;
    }
    for (let i = 0; i < obbs.length; i++) {
      const o = obbs[i], dx = x - o.x, dz = z - o.z;
      const tz = dx * o.ca + dz * o.sa, tx = dx * o.sa - dz * o.ca;
      if (Math.abs(tx) < o.hw + PR && tz > -o.hd - PR && tz < o.hd + o.front + PR) return true;
    }
    return false;
  }
  function zoneAt(x, z) {
    const dc = Math.hypot(x - CIT_X, z - CIT_Z);
    if (dc < 23.5 && z < -10.2) return 'citadel';
    if (Math.hypot(x, z) < R_OUT + 1.5) return 'city';
    return 'faubourg';
  }

  /* ⑦ 상호작용 POI — 중세도시학 랜드마크 9곳 */
  const pois = [
    { id: 'gate', name: '바비칸 성문 경비병', x: 2.2, z: 86.2, r: 3.6,
      text: '「성문은 통제 중이다. 공주의 명령서 없이는 누구도 들일 수 없소.」\n— 바비칸 쌍탑과 도개교. 2막 본편에서 《공주의 명령서》를 손에 넣어야 열린다.' },
    { id: 'drawbridge', name: '남쪽 도개교', x: 3.6, z: 75.2, r: 2.8,
      text: '쇠사슬로 들어 올리는 목조 도개교. 아래로 해자 물길이 성벽을 감싸 돈다.' },
    { id: 'fountain', name: '중앙 시장 광장 분수', x: 3.2, z: 8.0, r: 3.0,
      text: '2단 석조 분수. 시장 광장 한가운데서 물줄기가 황혼 빛을 받는다.\n— 광장을 둘러 대성당·길드홀·노점이 모여 있다.' },
    { id: 'cathedral', name: '아덴 대성당', x: -9.2, z: 6.0, r: 3.0,
      text: '첨탑이 도시에서 가장 높은 고딕 대성당. 종소리가 골목 깊이까지 퍼진다.' },
    { id: 'guildhall', name: '아덴 길드홀', x: 10.6, z: 6.0, r: 3.0,
      text: '길드홀. 아덴 상인 길드가 시장 세와 성벽 보수를 관장한다.' },
    { id: 'stall', name: '시장 노점', x: -4.4, z: 3.4, r: 2.6,
      text: '천막 아래 과일과 빵이 가지런하다.\n「아덴 시장에 온 걸 환영하오, 순례자.」' },
    { id: 'scholar', name: '아덴 학자', x: -8.0, z: 13.6, r: 2.4,
      text: '「왕이 사라진 뒤로 내성 문은 굳게 닫혔소. 공주님조차 명령서 없이는 성에 들지 못하지…」' },
    { id: 'citadel', name: '내성 성채 문', x: 0.0, z: -16.6, r: 3.2,
      text: '절벽 위 내성 성채의 문. 석조 계단을 오르면 왕실 천수각이 눈앞에 선다.' },
    { id: 'windmill', name: '풍차 언덕', x: -88.4, z: 59.2, r: 4.2,
      text: '바람을 받은 풍차 두 기가 밀가루를 빻는다. 밀밭 너머로 성벽이 병풍처럼 둘러 있다.' },
    { id: 'dock', name: '강변 부두', x: 98.4, z: -1.2, r: 3.8,
      text: '강변 부두. 크레인이 화물을 내리고 창고와 마구간으로 실어 나른다.' }
  ];

  /* ⑧ 비동기 GLB 로드 */
  let readyResolve; const ready = new Promise((res) => { readyResolve = res; });
  (async () => {
    const keys = Object.keys(glbDefs); let done = 0;
    await Promise.all(keys.map((k) => loadGLB(k).then(() => { done += 1; if (opts.onProgress) opts.onProgress(done / keys.length); })));
    instances.forEach((def, i) => instantiate(def, i));
    readyResolve(world);
  })();

  /* ⑨ 업데이트 — 물 시간 · 풍차 회전 · 연기 · 글로우 일렁임 */
  const state = { time: 0 };
  function update(dt = 0.016) {
    const d = Math.min(0.1, Math.max(0, dt));
    state.time += d; const t = state.time;
    water.mat.uniforms.uTime.value = t;
    for (let i = 0; i < windmillSpinners.length; i++) windmillSpinners[i].rotation.z = t * (0.55 + i * 0.08);
    for (const sp of smoke) {
      const u = sp.userData, k = ((t * u.speed + u.phase) % 1 + 1) % 1;
      sp.position.set(u.base[0] + Math.sin(t * 0.7 + u.phase) * 0.5 * k, u.base[1] + k * 4.2, u.base[2] + Math.cos(t * 0.5 + u.phase) * 0.3 * k);
      const sc = 0.7 + k * 2.6;
      sp.scale.set(sc, sc, 1);
      sp.material.opacity = 0.30 * (1 - k) * Math.min(1, k * 6 + 0.2);
    }
    for (const sp of glows) {
      const k = 1 + 0.09 * Math.sin(t * 9.2 + sp.userData.phase) + 0.05 * Math.sin(t * 21.3 + sp.userData.phase * 1.7);
      sp.scale.set(sp.userData.base * k, sp.userData.base * k, 1);
    }
  }

  function countTris(obj) {
    let t = 0; obj.traverse((o) => { if (o.isMesh && o.geometry) { const g = o.geometry; t += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
    return Math.round(t);
  }
  function textureVramMB() {
    const seen = new Set(); let bytes = 0, count = 0;
    group.traverse((o) => {
      if (!o.isMesh) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) {
        if (!m) continue;
        for (const slot of GLB_TEX_SLOTS) {
          const t = m[slot]; if (!t || seen.has(t.uuid)) continue; seen.add(t.uuid);
          const img = t.image, w = img ? (img.width || 0) : 0, h = img ? (img.height || 0) : 0;
          if (w && h) { bytes += w * h * 4 * 1.334; count += 1; }
        }
      }
    });
    return { textures: count, mb: +(bytes / 1048576).toFixed(1) };
  }
  function getStats() {
    return {
      moduleId: MODULE_ID, version: MODULE_VERSION,
      urbanismModule: URBANISM_MODULE_ID, urbanismVersion: URBANISM_MODULE_VERSION,
      tris: countTris(group), cityTris: cityGroup.userData.tris, cityParts: cityGroup.userData.parts,
      houses: out.houses.length, burgageLots: D.burgageLots.length, glbs: instances.length, glbTris,
      towers: D.outerWall.towers.length + D.innerWall.towers.length + CIT.watchtowers.length,
      pois: pois.length, colliders: circles.length + boxColliders.length + obbs.length,
      windmills: out.windmills.length, wheatFields: out.wheatFields.length, trees: out.trees,
      terrain: { tris: terrain.tris, segments: [124, 124] },
      water: { shader: 'ArdenOuterWaterGLSL', riverSegments: RIVER.length, moat: [MOAT_IN, MOAT_OUT] },
      perf: {
        glbTexSource: glbTexStat.source, glbTexDownscaled: glbTexStat.downscaled,
        glbTexSrcMB: +glbTexStat.srcMB.toFixed(1), glbTexCapMB: +glbTexStat.capMB.toFixed(1),
        textureVram: textureVramMB()
      }
    };
  }
  function dispose() {
    group.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
    for (const k of Object.keys(tex)) { tex[k].map.dispose(); tex[k].bumpMap.dispose(); }
    bannerTex.dispose(); water.mat.dispose(); waterNoise.dispose();
  }

  const world = {
    moduleId: MODULE_ID, version: MODULE_VERSION,
    group, terrain: terrain.mesh, water: water.mesh, waterMat: water.mat, waterUniforms: water.mat.uniforms,
    mats, textures: tex, houses: out.houses, pois, ready, update, getStats, dispose, blocked, zoneAt, groundHeight,
    windmills: out.windmills, windmillSpinners, smoke, glows, state,
    colliders: { circles, obbs, boxes: boxColliders }, circles, obbs, boxColliders,
    anchors: { spawn: { x: 0, z: 97.5, yaw: Math.PI }, barbican: [0, 89.5], moat: [MOAT_IN, MOAT_OUT], plaza: PLAZA.center, citadel: [CIT_X, CIT_Z] }
  };
  world.layout = { G, WATER_Y, R_OUT, R_IN, MOAT_IN, MOAT_OUT, CIT: [CIT_X, CIT_Z], CIT_TOP, PLAZA, WORLD_R, river: RIVER };
  update(0);
  return world;
}

export default Object.freeze({ MODULE_ID, MODULE_VERSION, ARDEN_URBANISM_DATA, createArdenOuterCity });

