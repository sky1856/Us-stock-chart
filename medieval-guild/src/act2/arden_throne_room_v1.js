/* ═════════════════════════════════════════════════════════════════════════════
   《다크 솔트 : 꺼져가는 등불의 순례》 2막 — 아덴 왕성 알현실 (Throne Hall) 전용 3D 씬
   src/act2/arden_throne_room_v1.js  (2026-12-29 · 신규 격리 모듈 · act2_arden.html / act1_* 0줄 수정)

   기준 시안: downloads/arden-throne-3-honest-webgl.png (3안 · 다크엔진 WebGL 실구현 기준)
     · 밝은 백회암 열주(5쌍) + 아치 측랑 + 리브 천장 볼트 + 고딕 스테인드글라스 창 3개(뒷벽)
     · 아이보리-그레이 대리석 격자 타일 + 로열 블루/금 카펫 러너 + 4단 단상 + 왕좌 GLB
     · 보유 .glb 재사용 (절차 도형 신규 생성 0):
         왕좌   assets/models/batch24/b24-arden-royal-throne-sf3d.glb
         화로   assets/models/batch24/b24-arden-brazier-tall-sf3d.glb  (단상 앞 좌·우 2기)
         근위   assets/models/batch16/b16-npc-castle-guard-sf3d.glb    (은·청·금 · 양옆 2명)
         인장함 assets/models/batch24/b24-arden-royal-crest-seal-sf3d.glb (단상 옆 왕실 봉랍함)
         공주   princess-arden-v6-body/head (HTML 에서 3파츠 조립 · 이 모듈은 앵커 좌표 제공)
   반환 API: group · ready(Promise) · update(dt) · blocked(x,z) · groundHeight(x,z) · pois · anchors · getStats() · getGroundContact() · dispose()
   좌표: X 좌우 · Z 깊이(입구 +Z → 왕좌 −Z) · Y 위. 바닥 y=0, 단상 top y=0.72.

   ── v2 (2026-12-29 · 2차 디테일 패스 · PR #972 후속) ──
     ① 바닥 밀착 수정(P0): normalizeProp 이 정규화 오프셋(off=[−c.x, −bb.min.y, −c.z])을 반환하고
        placeProp(p, x, surfaceY, z) 가 surfaceY+off[1] 로 배치 — 근위 2·왕좌·화로 2·인장함의 파묻힘(−0.25~−1.56m) 제거.
        groundChecks 로 전 소품 bbox.min.y − surfaceY 실측(getGroundContact). 왕좌 height 3.42 · xz 1.12 · z −22.72 로 확대.
     ② 아덴성 v3.3.0 백색성: paintAshlar 를 맑은 쿨 화이트 팔레트 · 얇은(0.007→0.027m) 쿨그레이 줄눈 · 낮은 bump(1.05→0.62)로.
        트림·대리석 바닥도 쿨 화이트로 정리, 볼트는 전용 vault 재질(약간 어둡게).
     ③ 간접 AO 데칼(1메시 · 1드로우콜 · 64쿼드): 열주 발치 방사형 접지 · 벽-바닥 접지 · 벽 상단(천장 밑) ·
        볼트 스프링잉 · 측랑 천장 · 단상 계단/플랫폼 모서리 · 단상 소품 접지 (makeAOTexture 2×2 아틀라스, opacity 0.72).
     ④ 조명: 벽·기둥·조각·문·금속·벨벳이 그림자를 드리우게(shadowKeys cast) + 그림자 카메라 홀 전체(±27/33)로 확대 ·
        하늘광 0.60→0.46 · 햇빛 2.65→2.95 로 명암 대비 강화.
   ═════════════════════════════════════════════════════════════════════════════ */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const MODULE_ID = 'arden_throne_room_v1';
export const MODULE_VERSION = '1.2.0';

/* ── 단일 배치 기준표 (QA·충돌·미니맵·앵커가 같은 표를 읽는다) ── */
export const THRONE_LAYOUT = Object.freeze({
  floorY: 0,
  naveHalf: 6.4,          // 열주 중심선 x
  wallIn: 6.1,            // 아케이드 벽 안쪽 면 x
  aisleOuterX: 12.0,      // 측랑 외벽 안쪽 면 x
  zBack: -24.0,           // 뒷벽 안쪽 면 z
  zFront: 22.0,           // 입구벽 안쪽 면 z
  wallTop: 12.6,          // 아케이드 벽 상단(= 네이브 볼트 시점)
  vaultApex: 15.4,        // 네이브 볼트 정점
  aisleCeil: 11.2,        // 측랑 천장
  colZ: Object.freeze([17.5, 11.0, 4.5, -2.0, -8.5]),   // 열주 5쌍
  colR: 0.62,
  colH: 9.2,              // 기둥 머리(아바쿠스) 상단 = 아치 시점
  springY: 9.2,
  archApexY: 12.0,
  archPairs: Object.freeze([[-15.0, -8.5], [-8.5, -2.0], [-2.0, 4.5], [4.5, 11.0], [11.0, 17.5]]),
  dais: Object.freeze({ z0: -24.0, z1: -16.2, topY: 0.72, stepCount: 4, stepRise: 0.18, stepRun: 0.64, stepHalfW: 6.0, platHalfW: 5.7 }),
  throne: Object.freeze({ x: 0, z: -22.95, height: 2.28, xz: 1.0, rotY: 0 }),
  princess: Object.freeze({ x: 0, z: -20.5, standY: 0.72 }),
  guards: Object.freeze([{ x: -2.82, z: -19.35 }, { x: 2.82, z: -19.35 }]),
  braziers: Object.freeze([{ x: -5.15, z: -12.75 }, { x: 5.15, z: -12.75 }]),
  crest: Object.freeze({ x: 4.35, z: -20.15 }),
  spawn: Object.freeze({ x: 0, z: 2.5, yaw: Math.PI }),
  carpet: Object.freeze({ halfW: 1.68, frontZ: 18.6, backZ: -21.7 }),
  sun: Object.freeze({ pos: [-11.0, 30.0, 15.5], target: [2.2, 0.0, -5.0] })
});

const L = THRONE_LAYOUT;
const DAIS = L.dais;
const STEP_FRONT_Z = DAIS.z1 + DAIS.stepCount * DAIS.stepRun;   // −13.64

/* ═════════════════════════════════════════════════════════════════════════════
   1. 결정론 노이즈 · 절차 PBR 텍스처 페인터 (Math.random 0 · 외부 이미지 0)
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

/* 512/256 절차 텍스처 굽기 — [r,g,b,height,roughness?] → map · bumpMap · roughnessMap */
function makeTex(size, fn, tileM, name) {
  const rgba = new Uint8Array(size * size * 4), hgt = new Uint8Array(size * size * 4), rgh = new Uint8Array(size * size * 4);
  let hasRough = false, sumR = 0, sumG = 0, sumB = 0, sumRough = 0, minRough = 9, maxRough = -9;
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const c = fn((x + 0.5) / size, v), i = (y * size + x) * 4;
      rgba[i] = c8(c[0]); rgba[i + 1] = c8(c[1]); rgba[i + 2] = c8(c[2]); rgba[i + 3] = 255;
      sumR += c[0]; sumG += c[1]; sumB += c[2];
      const hh = c8(c[3]); hgt[i] = hgt[i + 1] = hgt[i + 2] = hh; hgt[i + 3] = 255;
      if (c.length > 4) hasRough = true;
      const rv = c.length > 4 ? c[4] : 0.9; sumRough += rv; if (rv < minRough) minRough = rv; if (rv > maxRough) maxRough = rv;
      const rr = c8(rv); rgh[i] = rgh[i + 1] = rgh[i + 2] = rr; rgh[i + 3] = 255;
    }
  }
  const toCv = (buf) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    const ctx = cv.getContext('2d'); const img = ctx.createImageData(size, size); img.data.set(buf); ctx.putImageData(img, 0, 0);
    return cv;
  };
  const mk = (cv, srgb, suffix = '') => {
    const t = new THREE.CanvasTexture(cv);
    t.name = name + (srgb ? '_map' : '_bump') + suffix;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / tileM, 1 / tileM);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.anisotropy = 4; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true;
    return t;
  };
  const res = { map: mk(toCv(rgba), true), bumpMap: mk(toCv(hgt), false) };
  if (hasRough) res.roughnessMap = mk(toCv(rgh), false, '_rough');
  const np = size * size;
  res.meanRGB = [+(sumR / np).toFixed(4), +(sumG / np).toFixed(4), +(sumB / np).toFixed(4)];
  res.roughMean = +(sumRough / np).toFixed(4); res.roughMin = +minRough.toFixed(4); res.roughMax = +maxRough.toFixed(4);
  return res;
}

/* ① 맑은 백회암 애쉴러 — 3m 타일 · 6단 (아덴성 v3.3.0 백색 팔레트 · 얇은 쿨그레이 줄눈 · 거칠기맵) */
const ASHLAR_ROWS = [0.168, 0.150, 0.184, 0.158, 0.176, 0.164];
const ASHLAR_ROWCOLS = [4, 5, 4, 3, 5, 4];
const ASHLAR_ROWOFF = [0.00, 0.37, 0.55, 0.12, 0.64, 0.30];
function paintAshlar(u, v, seed = 311) {
  let row = 0, ry0 = 0, ry1 = ASHLAR_ROWS[0];
  while (row < 5 && v >= ry1) { row++; ry0 = ry1; ry1 += ASHLAR_ROWS[row]; }
  const fy = clamp01((v - ry0) / (ry1 - ry0));
  const cols = ASHLAR_ROWCOLS[row];
  const cu = u * cols + ASHLAR_ROWOFF[row], col = Math.floor(cu), fx = cu - col;
  const rc = row, cc = mod(col, cols);
  const bw = 3 / cols, bh = 3 * ASHLAR_ROWS[row];
  const dx = Math.min(fx, 1 - fx) * bw, dy = Math.min(fy, 1 - fy) * bh;
  const edge = Math.min(dx, dy);
  // v2 — 아덴성 v3.3.0 완전 백색성: 줄눈을 더 얇고(0.007→0.028m) 연한 쿨그레이 모르타르로 · 갈색기 제거
  // v3 — 벽돌 격자감 완화: 줄눈을 더 가늘고(3~15mm) 모르타르 대비를 낮춘 회반죽/대리석 벽면
  const jt = 1 - smoothT(0.003, 0.015, edge);
  const r1 = hash2i(cc, rc, seed + 5), r2 = hash2i(cc, rc, seed + 17), r3 = hash2i(cc, rc, seed + 23), r4 = hash2i(cc, rc, seed + 41);
  const nMac = tileFbm(u, v, 3, seed + 31, 3), nMid = tileFbm(u, v, 11, seed + 43, 2), nFin = tileFbm(u, v, 46, seed + 57, 2);
  // 맑은 백회암·대리석 화이트 — 쿨그레이·푸른 기운의 미세 블록 편차 (아덴성 v3.3.0 과 동일 팔레트)
  const pal = [
    [0.940, 0.946, 0.952], [0.955, 0.958, 0.960], [0.922, 0.930, 0.940], [0.966, 0.964, 0.958],
    [0.906, 0.918, 0.936], [0.884, 0.898, 0.920], [0.950, 0.944, 0.930]
  ];
  const pa = pal[Math.floor(r1 * pal.length) % pal.length], pb = pal[Math.floor(r2 * pal.length) % pal.length];
  const mx = 0.25 + 0.5 * r3;
  let r = pa[0] + (pb[0] - pa[0]) * mx, g = pa[1] + (pb[1] - pa[1]) * mx, b = pa[2] + (pb[2] - pa[2]) * mx;
  const bv = 0.955 + 0.07 * r4, warm = (hash2i(cc, rc, seed + 59) - 0.5) * 0.012;
  r = (r + warm) * bv; g = g * bv; b = (b - warm * 0.8) * bv;
  // 베벨은 은은하게(줄눈 둘레가 어두워 굵어 보이지 않도록) · 상단 하이라이트 · 블록 아래 먼지 그늘
  const bevel = smoothT(0.0, 0.10, edge);
  const topHi = 1 - smoothT(0.0, 0.18, fy), botAO = smoothT(0.60, 1.0, fy);
  // v3 — 회반죽/대리석 결: 블록 대비는 은은하게, 구름·세로 결·미세 입자를 더해 단단한 격자 느낌을 없앤다
  const plaster = tileFbm(u, v, 5, seed + 201, 4);
  const cloud = tileFbm(u, v, 3, seed + 217, 3);
  const shade = (0.965 + 0.035 * bevel) * (0.94 + 0.10 * nMac) * (0.968 + 0.064 * nMid) * (0.978 + 0.044 * nFin) * (1 + 0.014 * topHi - 0.028 * botAO) * (0.958 + 0.055 * plaster + 0.04 * (cloud - 0.5));
  r *= shade; g *= shade; b *= shade;
  const streak = tileFbm(u, v, 7, seed + 71, 3);
  const st = clamp01((streak - 0.55) * 1.7) * 0.045;
  r *= 1 - st * 0.97; g *= 1 - st * 0.97; b *= 1 - st * 0.95;
  const lich = tileFbm(u, v, 5, seed + 103, 3);
  const lichM = clamp01((lich - 0.64) * 3.2) * (0.55 + 0.45 * nFin) * (1 - jt);
  r += (0.87 - r) * lichM * 0.12; g += (0.873 - g) * lichM * 0.12; b += (0.86 - b) * lichM * 0.12;
  // 줄눈 — 가늘고 부드러운 회백색 모르타르 (대비 최소 · 거의 이음새처럼만 보이게)
  const jn = 0.945 + 0.10 * nMid;
  const jr = 0.836 * jn, jg = 0.850 * jn, jb = 0.872 * jn;
  const outR = r + (jr - r) * jt, outG = g + (jg - g) * jt, outB = b + (jb - b) * jt;
  const hs = 0.56 + 0.16 * bevel + 0.10 * (nMid - 0.5) + 0.08 * (nFin - 0.5) + 0.07 * (r2 - 0.5);
  const hj = 0.32 + 0.07 * nMid + 0.05 * nFin;
  const rough = clamp01(0.84 - 0.08 * r2 + 0.06 * (nFin - 0.5) + lichM * 0.06 + jt * 0.05);
  return [clamp01(outR), clamp01(outG), clamp01(outB), clamp01(hs + (hj - hs) * jt), rough];
}

/* ② 조각 백석(트림) — 매끈한 아이보리 석재 (기둥 머리·아치 리브·계단·트레이서리·주두) : 1.5m 타일 */
function paintTrim(u, v, seed = 4409) {
  const n1 = tileFbm(u, v, 4, seed, 3), n2 = tileFbm(u, v, 12, seed + 13, 2), n3 = tileFbm(u, v, 40, seed + 29, 2);
  let r = 0.888, g = 0.878, b = 0.852;
  const sh = 0.95 + 0.08 * n1 + 0.045 * n2 + 0.03 * n3;
  r *= sh; g *= sh; b *= (sh + 0.012 * (n2 - 0.5));
  const st = tileFbm(u, v, 9, seed + 41, 2);
  const line = Math.pow(clamp01(1 - Math.abs(st - 0.5) * 13), 3) * 0.06;
  r -= line * 0.9; g -= line * 0.95; b -= line * 1.0;
  const sp = hash2i(Math.floor(u * 96), Math.floor(v * 96), seed + 7);
  const spk = (sp > 0.985 ? -0.03 : 0) + (sp < 0.012 ? 0.015 : 0);
  r += spk; g += spk; b += spk;
  const h = 0.5 + 0.2 * (n2 - 0.5) + 0.15 * (n3 - 0.5) + 0.1 * (n1 - 0.5);
  const rough = 0.68 + 0.10 * n2 + 0.05 * n3;
  return [clamp01(r), clamp01(g), clamp01(b), clamp01(h), clamp01(rough)];
}

/* ③ 알현실 폴리시드 대리석 — 4.8m 타일 · 3×3 큰 판(1.6m) · 아이보리/펄 화이트 + 회색·금빛 마블 베인
   roughness 0.16~0.30 (반광 폴리시드) · 얇은 줄눈 · 미세한 결 물결 — 촛불·창빛이 바닥에 맺히도록 */
function paintFloorMarble(u, v, seed = 2207) {
  const N = 3, gx = u * N, gy = v * N;
  const tx = Math.floor(gx), ty = Math.floor(gy), fx = gx - tx, fy = gy - ty;
  const bw = 4.8 / N;
  const du = Math.min(fx, 1 - fx) * bw, dv = Math.min(fy, 1 - fy) * bw;
  const edge = Math.min(du, dv);
  // 줄눈은 가늘고 부드럽게 — 대리석 판 사이 1cm 이음새
  const jt = 1 - smoothT(0.002, 0.010, edge);
  const r1 = hash2i(tx, ty, seed + 5), r2 = hash2i(tx, ty, seed + 17), r3 = hash2i(tx, ty, seed + 29);
  const check = (tx + ty) & 1;
  // 펄 화이트·아이보리 대리석 판 — 판마다 아주 은은한 온도/명도 편차 (체커 격자 강조 없음)
  const warmR = 0.902 + 0.034 * r1, warmG = 0.886 + 0.032 * r1, warmB = 0.848 + 0.030 * r1;
  const coolR = 0.862 + 0.036 * r1, coolG = 0.872 + 0.034 * r1, coolB = 0.884 + 0.030 * r1;
  const coolMix = clamp01(0.12 + 0.18 * r2 + (check ? 0.09 : 0.0));
  let r = warmR + (coolR - warmR) * coolMix, g = warmG + (coolG - warmG) * coolMix, b = warmB + (coolB - warmB) * coolMix;
  // 마블 베인 — 도메인 워프한 흐르는 결 (회색 주맥 + 금빛·은은한 옅은 맥)
  const w1 = tileFbm(u, v, 3, seed + 41, 3), w2 = tileFbm(u, v, 5, seed + 47, 3);
  const wu = mod(u + 0.14 * (w1 - 0.5), 1), wv = mod(v + 0.14 * (w2 - 0.5), 1);
  const cl1 = tileFbm(wu, wv, 3, seed + 53, 4), cl2 = tileFbm(wu, wv, 7, seed + 67, 3), cl3 = tileFbm(wu, wv, 19, seed + 79, 2);
  const veinDark = Math.pow(clamp01(1 - Math.abs(cl1 - 0.5) * 5.2), 2.5) * (0.55 + 0.45 * r3);
  const veinFine = Math.pow(clamp01(1 - Math.abs(cl2 - 0.5) * 8.5), 2.8);
  const veinGold = Math.pow(clamp01(1 - Math.abs(cl2 + cl3 * 0.18 - 0.52) * 6.5), 3.0) * 0.80;
  const cloud = 0.962 + 0.08 * (w1 - 0.5) + 0.055 * (cl1 - 0.5) + 0.028 * (cl3 - 0.5);
  r *= cloud; g *= cloud; b *= cloud;
  // 회색 주맥 (대리석 특유의 깊은 결)
  const vd = Math.min(0.32, veinDark * 0.26 + veinFine * 0.075);
  r += (0.42 - r) * vd; g += (0.45 - g) * vd; b += (0.51 - b) * vd;
  // 금빛·샴페인 보조 맥 — 아주 옅게
  const vg = veinGold * (0.11 + 0.06 * r2);
  r += (0.80 - r) * vg; g += (0.69 - g) * vg; b += (0.49 - b) * vg;
  // 결 위 미세한 반사광 (폴리시드 표면의 밝은 물결)
  const glint = Math.pow(clamp01(tileFbm(wu, wv, 6, seed + 83, 2) - 0.60), 1.5) * 0.07;
  r += glint; g += glint; b += glint * 0.96;
  // 폴리시드 대리석 거칠기 0.16~0.30 — 결을 따라 미세하게 달라진다
  let rough = 0.168 + 0.070 * cl2 + 0.042 * (r2 - 0.5) + 0.055 * veinDark + 0.035 * (1 - cloud) + 0.02 * (cl3 - 0.5);
  rough = Math.max(0.16, Math.min(0.275, rough));
  const hs = 0.50 + 0.035 * (cl3 - 0.5) + 0.03 * (r1 - 0.5) - 0.045 * veinDark - 0.02 * veinGold;
  const hj = 0.12 + 0.04 * cl2;
  // 얇은 미색 줄눈
  const jn = 0.91 + 0.15 * cl3;
  const jr = 0.705 * jn, jg = 0.695 * jn, jb = 0.680 * jn;
  r += (jr - r) * jt; g += (jg - g) * jt; b += (jb - b) * jt;
  rough = rough + (0.30 - rough) * jt;
  return [clamp01(r), clamp01(g), clamp01(b), clamp01(hs + (hj - hs) * jt), clamp01(rough)];
}

/* ④ 로열 블루 + 금 카펫 러너 (256×512 = 폭 3.36m × 길이 2.4m · V 타일) */
function makeCarpetTexture() {
  const W = 256, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  const g = x.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#27478c'); g.addColorStop(0.14, '#2d56a6'); g.addColorStop(0.5, '#315cb0'); g.addColorStop(0.86, '#2d56a6'); g.addColorStop(1, '#27478c');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // 직조 결 (가로 실)
  for (let y = 0; y < H; y += 2) { x.fillStyle = `rgba(${y % 4 ? '255,255,255' : '10,20,50'},${y % 4 ? 0.035 : 0.05})`; x.fillRect(0, y, W, 1); }
  // 양방향 모티프 함수 (y 를 타일 경계 넘어 반복)
  const drawMotifs = (fn) => { for (let ty = -1; ty <= 1; ty++) fn(ty * H); };
  // 바깥 가는 금선
  for (const xx of [10, W - 10]) { x.fillStyle = '#d7a94c'; x.fillRect(xx - 2, 0, 4, H); }
  // 장식 밴드 — 양쪽 2겹 금 레일 + 안쪽 스크롤 체인
  for (const s of [0, 1]) {
    const bx = s === 0 ? 26 : W - 26 - 36;   // 밴드 좌표 (폭 36px)
    const bc = bx + 18;
    // 밴드 배경 (짙은 블루)
    x.fillStyle = 'rgba(16,34,74,0.72)'; x.fillRect(bx, 0, 36, H);
    // 레일 2겹
    x.fillStyle = '#d9aa4e';
    x.fillRect(bx, 0, 4, H); x.fillRect(bx + 32, 0, 4, H);
    x.fillStyle = 'rgba(255,225,150,0.55)';
    x.fillRect(bx + 1, 0, 1.2, H); x.fillRect(bx + 33, 0, 1.2, H);
    // 스크롤 체인 — 64px 주기 타원 고리 2개 + 잎 장식
    drawMotifs((oy) => {
      for (let k = 0; k < H / 64; k++) {
        const cy = oy + k * 64 + 32;
        x.strokeStyle = '#e2b453'; x.lineWidth = 4.2; x.lineCap = 'round';
        // 위아래 고리 (S자 체인)
        x.beginPath(); x.ellipse(bc - 4, cy, 9.5, 13.5, 0.42, 0, Math.PI * 2); x.stroke();
        x.beginPath(); x.ellipse(bc + 5, cy + 32, 9.5, 13.5, -0.42, 0, Math.PI * 2); x.stroke();
        // 작은 잎·점
        x.fillStyle = '#f2cc72';
        x.beginPath(); x.arc(bc + 10, cy - 11, 3.4, 0, Math.PI * 2); x.fill();
        x.beginPath(); x.arc(bc - 10, cy + 43, 3.4, 0, Math.PI * 2); x.fill();
        x.beginPath(); x.moveTo(bc - 12, cy + 26); x.quadraticCurveTo(bc, cy + 20, bc + 12, cy + 26); x.quadraticCurveTo(bc, cy + 30, bc - 12, cy + 26); x.fill();
      }
    });
  }
  // 중앙 미세 음영 (캐릭터 그림자 없이도 깊이감)
  const cg = x.createLinearGradient(0, 0, 0, H);
  cg.addColorStop(0, 'rgba(0,0,0,0.05)'); cg.addColorStop(0.5, 'rgba(255,255,255,0.045)'); cg.addColorStop(1, 'rgba(0,0,0,0.05)');
  x.fillStyle = cg; x.fillRect(56, 0, W - 112, H);
  const t = new THREE.CanvasTexture(cv);
  t.name = 'throne_carpet'; t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
  return t;
}

/* ⑤ 고딕 스테인드글라스 아틀라스 768×512 — 3칸: [0] 측창A [1] 중앙 대창 [2] 측창B
   v3 — 깊은 사파이어·루비·에메랄드·앰버 보석 톤 + 두꺼운 흑철 납선 + 역광 그라데이션(중앙 밝고 가장자리 진함)
        + 유리 물결/파편 하이라이트. 창 형상은 고딕 아치 지오메트리가 자른다. */
function makeGlassAtlas() {
  const CW = 256, CH = 512, cv = document.createElement('canvas'); cv.width = CW * 3; cv.height = CH;
  const x = cv.getContext('2d');
  const LEAD = '#07080d';
  const JEWEL = [
    [22, 54, 142], [30, 84, 188], [36, 104, 208], [148, 24, 42], [190, 48, 58], [104, 18, 32],
    [14, 104, 70], [26, 138, 92], [186, 110, 24], [228, 168, 56], [252, 224, 150], [74, 40, 132],
    [112, 62, 158], [20, 104, 126], [228, 188, 86], [248, 238, 206]
  ];
  const pickJewel = (px, py, h) => {
    let pool;
    if (py < 165) pool = [0, 1, 2, 12, 10, 11, 8, 9, 13];             // 아치 머리 — 사파이어·바이올렛·금
    else if (py < 365) pool = [3, 4, 6, 7, 8, 1, 10, 2, 13, 12, 14];   // 중앙 — 루비·에메랄드·사파이어·앰버
    else pool = [0, 2, 3, 4, 6, 8, 10, 11, 13, 14];                   // 아래 — 깊은 파랑·루비·에메랄드
    const idx = pool[Math.floor(h * pool.length) % pool.length];
    return JEWEL[idx];
  };
  const cells = [
    { seed: 47, kind: 'saintA' }, { seed: 11, kind: 'crown' }, { seed: 83, kind: 'saintB' }
  ];
  cells.forEach((cell, ci) => {
    const ox = ci * CW;
    x.save(); x.beginPath(); x.rect(ox, 0, CW, CH); x.clip(); x.translate(ox, 0);
    x.fillStyle = LEAD; x.fillRect(0, 0, CW, CH);
    // ── 불규칙 파편 유리 모자이크 + 두꺼운 납선(납 캐임) ──
    let y = 0, row = 0;
    while (y < CH) {
      const rh = Math.max(15, Math.min(29, 19 + Math.round(hash2i(row, ci, cell.seed + 3) * 11)));
      let x0 = 0, col = 0;
      while (x0 < CW) {
        let cw = 18 + Math.round(hash2i(col, row, cell.seed + 5) * 19);
        if (CW - x0 - cw < 12) cw = CW - x0;
        const h1 = hash2i(col, row, cell.seed + 11), h2 = hash2i(col, row, cell.seed + 23), h3 = hash2i(col, row, cell.seed + 37);
        const jc = pickJewel(x0, y, h1);
        const light = 0.78 + 0.42 * h2;
        const cA = `rgb(${Math.min(255, jc[0] * light * 1.16) | 0},${Math.min(255, jc[1] * light * 1.16) | 0},${Math.min(255, jc[2] * light * 1.16) | 0})`;
        const cB = `rgb(${jc[0] * light * 0.92 | 0},${jc[1] * light * 0.92 | 0},${jc[2] * light * 0.92 | 0})`;
        const cC = `rgb(${jc[0] * light * 0.58 | 0},${jc[1] * light * 0.58 | 0},${jc[2] * light * 0.58 | 0})`;
        const gr = x.createLinearGradient(x0, y, x0 + cw, y + rh);
        gr.addColorStop(0, cA); gr.addColorStop(0.52, cB); gr.addColorStop(1, cC);
        x.fillStyle = gr; x.fillRect(x0 + 2, y + 2, Math.max(1, cw - 4), Math.max(1, rh - 4));
        // 파편 경사면 하이라이트
        if (h3 > 0.28) {
          x.beginPath(); x.moveTo(x0 + 3, y + 3); x.lineTo(x0 + cw * 0.56, y + 3); x.lineTo(x0 + 3, y + rh * 0.64); x.closePath();
          x.fillStyle = `rgba(255,246,224,${(0.07 + 0.11 * h3).toFixed(3)})`; x.fill();
        }
        // 유리 물결 미세 노이즈 (파편 안쪽)
        if (h3 < 0.34) { x.beginPath(); x.arc(x0 + cw * 0.68, y + rh * 0.62, Math.max(1.2, rh * 0.12), 0, 7); x.fillStyle = 'rgba(255,255,255,0.10)'; x.fill(); }
        x.strokeStyle = LEAD; x.lineWidth = 3.8; x.strokeRect(x0 + 1.9, y + 1.9, Math.max(1, cw - 3.8), Math.max(1, rh - 3.8));
        x0 += cw; col++;
      }
      y += rh; row++;
    }
    // ── 유리 물결 빛줄기 (투명감) ──
    x.save(); x.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 5; k++) {
      const sx = 18 + hash2i(k, ci, cell.seed + 51) * 214;
      const lg = x.createLinearGradient(sx, 0, sx + 46, CH);
      lg.addColorStop(0, 'rgba(255,250,232,0)'); lg.addColorStop(0.5, 'rgba(255,250,232,0.065)'); lg.addColorStop(1, 'rgba(255,250,232,0)');
      x.fillStyle = lg; x.save(); x.transform(1, 0.12, 0, 1, 0, 0); x.fillRect(sx - 22, -30, 90, CH + 60); x.restore();
    }
    // ── 역광: 중앙은 밝게 빛나고 가장자리는 진하게 감싼다 ──
    const bg = x.createRadialGradient(CW * 0.50, CH * 0.43, 14, CW * 0.50, CH * 0.42, CH * 0.70);
    bg.addColorStop(0, 'rgba(255,246,220,0.38)'); bg.addColorStop(0.32, 'rgba(255,236,196,0.17)'); bg.addColorStop(0.68, 'rgba(190,212,255,0.05)'); bg.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = bg; x.fillRect(0, 0, CW, CH);
    x.restore();
    const ed = x.createRadialGradient(CW * 0.50, CH * 0.44, CH * 0.26, CW * 0.50, CH * 0.44, CH * 0.74);
    ed.addColorStop(0, 'rgba(4,8,22,0)'); ed.addColorStop(0.68, 'rgba(4,8,22,0.20)'); ed.addColorStop(1, 'rgba(4,8,22,0.68)');
    x.fillStyle = ed; x.fillRect(0, 0, CW, CH);
    // ── 고딕 캐노피(석조 트레이서리) — 납선 안쪽 석회색 하이라이트 ──
    x.lineCap = 'round'; x.lineJoin = 'round';
    x.lineWidth = 8; x.strokeStyle = LEAD; x.beginPath(); x.moveTo(32, 436); x.quadraticCurveTo(32, 112, CW / 2, 54); x.quadraticCurveTo(CW - 32, 112, CW - 32, 436); x.stroke();
    x.lineWidth = 2.2; x.strokeStyle = 'rgba(250,228,170,0.55)'; x.beginPath(); x.moveTo(35, 430); x.quadraticCurveTo(35, 116, CW / 2, 60); x.quadraticCurveTo(CW - 35, 116, CW - 35, 430); x.stroke();
    for (const sx of [19, CW - 19]) {
      x.lineWidth = 6; x.strokeStyle = LEAD; x.beginPath(); x.moveTo(sx, 430); x.lineTo(sx, 128); x.stroke();
      x.lineWidth = 1.8; x.strokeStyle = 'rgba(248,214,140,.52)'; x.beginPath(); x.moveTo(sx - 2, 426); x.lineTo(sx - 2, 132); x.stroke();
      for (let yy = 158; yy < 430; yy += 43) { x.fillStyle = 'rgba(232,180,82,.85)'; x.beginPath(); x.arc(sx, yy, 3.8, 0, 7); x.fill(); x.lineWidth = 2; x.strokeStyle = LEAD; x.stroke(); }
    }
    // 캐노피 첨두 소아치 장식
    x.lineWidth = 4.5; x.strokeStyle = LEAD; x.beginPath(); x.moveTo(76, 150); x.quadraticCurveTo(104, 104, 128, 88); x.quadraticCurveTo(152, 104, 180, 150); x.stroke();
    x.lineWidth = 1.8; x.strokeStyle = 'rgba(255,236,184,.6)'; x.beginPath(); x.moveTo(80, 148); x.quadraticCurveTo(106, 108, 128, 93); x.quadraticCurveTo(150, 108, 176, 148); x.stroke();

    // ── 인물 — 로브 입은 왕실 인물 + 후광 + 등불/홀 ──
    const figure = (fx, baseY, h, topC, midC, botC, flip, haloCol, royal) => {
      x.save(); x.translate(fx, baseY); if (flip) x.scale(-1, 1);
      // 후광
      const hg = x.createRadialGradient(0, -h * 0.86, 2, 0, -h * 0.86, h * 0.18);
      hg.addColorStop(0, '#fff6cc'); hg.addColorStop(0.55, haloCol); hg.addColorStop(1, 'rgba(190,126,42,0.35)');
      x.beginPath(); x.arc(0, -h * 0.86, h * 0.16, 0, 7); x.fillStyle = hg; x.fill(); x.lineWidth = 6; x.strokeStyle = LEAD; x.stroke();
      x.beginPath(); x.arc(0, -h * 0.86, h * 0.16, 0, 7); x.lineWidth = 1.5; x.strokeStyle = 'rgba(255,232,158,.8)'; x.stroke();
      // 로브
      x.beginPath(); x.moveTo(-h * 0.06, -h * 0.75); x.bezierCurveTo(-h * 0.16, -h * 0.71, -h * 0.20, -h * 0.48, -h * 0.245, -h * 0.02); x.lineTo(-h * 0.255, 0);
      x.quadraticCurveTo(0, h * 0.035, h * 0.265, 0); x.lineTo(h * 0.245, -h * 0.02); x.bezierCurveTo(h * 0.20, -h * 0.48, h * 0.16, -h * 0.71, h * 0.06, -h * 0.75); x.closePath();
      const rg = x.createLinearGradient(-h * 0.25, 0, h * 0.25, 0);
      rg.addColorStop(0, botC); rg.addColorStop(0.26, midC); rg.addColorStop(0.50, topC); rg.addColorStop(0.74, midC); rg.addColorStop(1, botC);
      x.fillStyle = rg; x.fill(); x.lineWidth = 6; x.strokeStyle = LEAD; x.stroke();
      // 로브 주름
      x.lineWidth = 3.2; x.strokeStyle = 'rgba(4,8,20,0.58)';
      for (const u of [-0.14, -0.04, 0.07, 0.16]) { x.beginPath(); x.moveTo(u * h, -h * 0.63); x.quadraticCurveTo(u * h * 1.25, -h * 0.33, u * h * 1.42, -h * 0.02); x.stroke(); }
      x.lineWidth = 2.1; x.strokeStyle = 'rgba(255,238,196,0.22)';
      for (const u of [-0.09, 0.02, 0.11]) { x.beginPath(); x.moveTo(u * h, -h * 0.60); x.quadraticCurveTo(u * h * 1.22, -h * 0.32, u * h * 1.36, -h * 0.03); x.stroke(); }
      // 금 장식 깃 / 허리띠
      x.lineWidth = 4.6; x.strokeStyle = '#d9a84a'; x.beginPath(); x.moveTo(-h * 0.125, -h * 0.60); x.quadraticCurveTo(0, -h * 0.53, h * 0.13, -h * 0.60); x.stroke();
      x.lineWidth = 1.6; x.strokeStyle = 'rgba(255,236,170,.9)'; x.beginPath(); x.moveTo(-h * 0.12, -h * 0.595); x.quadraticCurveTo(0, -h * 0.535, h * 0.125, -h * 0.595); x.stroke();
      x.lineWidth = 3.8; x.strokeStyle = '#c9963e'; x.beginPath(); x.moveTo(-h * 0.15, -h * 0.36); x.quadraticCurveTo(0, -h * 0.33, h * 0.15, -h * 0.36); x.stroke();
      // 얼굴
      x.beginPath(); x.ellipse(0, -h * 0.835, h * 0.07, h * 0.084, 0, 0, 7); x.fillStyle = '#f1d3b4'; x.fill(); x.lineWidth = 3.2; x.strokeStyle = LEAD; x.stroke();
      // 머리카락/베일
      if (royal) {
        x.beginPath(); x.arc(0, -h * 0.865, h * 0.085, Math.PI * 1.02, Math.PI * 1.98); x.lineWidth = 8; x.strokeStyle = royal === 'king' ? '#4a3524' : '#3a2028'; x.stroke();
        // 왕관
        x.beginPath(); x.moveTo(-h * 0.085, -h * 0.89); x.lineTo(-h * 0.075, -h * 0.975); x.lineTo(-h * 0.025, -h * 0.925); x.lineTo(0, -h * 0.995);
        x.lineTo(h * 0.025, -h * 0.925); x.lineTo(h * 0.075, -h * 0.975); x.lineTo(h * 0.085, -h * 0.89); x.closePath();
        const cg = x.createLinearGradient(0, -h, 0, -h * 0.88); cg.addColorStop(0, '#fff0b2'); cg.addColorStop(1, '#c28a2c');
        x.fillStyle = cg; x.fill(); x.lineWidth = 2.6; x.strokeStyle = LEAD; x.stroke();
      } else {
        // 베일/두건
        x.beginPath(); x.arc(0, -h * 0.86, h * 0.086, Math.PI * 0.98, Math.PI * 2.02); x.lineWidth = 9; x.strokeStyle = '#3f2e56'; x.stroke();
        x.beginPath(); x.arc(0, -h * 0.86, h * 0.086, Math.PI * 0.98, Math.PI * 2.02); x.lineWidth = 2; x.strokeStyle = 'rgba(255,220,150,.55)'; x.stroke();
      }
      // 팔 + 손
      x.lineWidth = 5.5; x.strokeStyle = LEAD; x.beginPath(); x.moveTo(h * 0.07, -h * 0.60); x.quadraticCurveTo(h * 0.19, -h * 0.54, h * 0.245, -h * 0.455); x.stroke();
      // 등불/홀 (손 위 오브젝트 + 발광)
      const lgx = h * 0.26, lgy = -h * 0.44;
      const lg = x.createRadialGradient(lgx, lgy - h * 0.04, 1, lgx, lgy - h * 0.04, h * 0.11);
      lg.addColorStop(0, 'rgba(255,246,196,0.95)'); lg.addColorStop(0.45, 'rgba(255,196,92,0.55)'); lg.addColorStop(1, 'rgba(255,170,60,0)');
      x.fillStyle = lg; x.beginPath(); x.arc(lgx, lgy - h * 0.04, h * 0.11, 0, 7); x.fill();
      x.lineWidth = 3.2; x.strokeStyle = LEAD; x.strokeRect(lgx - h * 0.038, lgy - h * 0.085, h * 0.076, h * 0.10);
      x.fillStyle = '#fff0b0'; x.fillRect(lgx - h * 0.026, lgy - h * 0.070, h * 0.052, h * 0.070);
      x.lineWidth = 2.4; x.strokeStyle = '#d9a84a'; x.beginPath(); x.moveTo(lgx, lgy + h * 0.02); x.lineTo(lgx, lgy + h * 0.18); x.stroke();
      x.restore();
    };
    const baseY = 414;
    if (cell.kind === 'crown') {
      figure(82, baseY, 218, '#4a78e2', '#2749a8', '#14276e', false, '#f6d988', 'king');
      figure(174, baseY, 214, '#e35762', '#a52238', '#641224', true, '#f6d988', 'queen');
    } else if (cell.kind === 'saintA') {
      figure(128, baseY, 226, '#43ad7a', '#1f7d5b', '#0d4a37', false, '#f1d483', null);
    } else {
      figure(128, baseY, 226, '#9b74d8', '#5c3ba0', '#33206a', false, '#f1d483', null);
    }
    // ── 아치 머리 원형 로제트 메달리온 (보석 꽃잎 + 납 테두리) ──
    const medY = 66, medR = 26;
    x.beginPath(); x.arc(CW / 2, medY, medR + 6, 0, 7); x.fillStyle = LEAD; x.fill();
    const mg = x.createRadialGradient(CW / 2 - 5, medY - 6, 2, CW / 2, medY, medR); mg.addColorStop(0, '#fff8d8'); mg.addColorStop(0.55, '#edc86c'); mg.addColorStop(1, '#9d6a24');
    x.beginPath(); x.arc(CW / 2, medY, medR, 0, 7); x.fillStyle = mg; x.fill();
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2 + 0.25;
      const jc = JEWEL[(k * 5 + cell.seed) % JEWEL.length];
      x.beginPath(); x.ellipse(CW / 2 + Math.cos(a) * medR * 0.60, medY + Math.sin(a) * medR * 0.60, medR * 0.24, medR * 0.14, a, 0, 7);
      x.fillStyle = `rgb(${jc[0]},${jc[1]},${jc[2]})`; x.fill(); x.lineWidth = 2.4; x.strokeStyle = LEAD; x.stroke();
    }
    x.beginPath(); x.arc(CW / 2, medY, medR * 0.24, 0, 7); x.fillStyle = '#fff0ae'; x.fill(); x.lineWidth = 2.6; x.strokeStyle = LEAD; x.stroke();
    // ── 하단 유리 띠 — 금·보석 다이아몬드 인레이 ──
    x.fillStyle = 'rgba(8,10,18,0.55)'; x.fillRect(0, 442, CW, 46);
    x.lineWidth = 5; x.strokeStyle = LEAD; x.beginPath(); x.moveTo(0, 442); x.lineTo(CW, 442); x.moveTo(0, 486); x.lineTo(CW, 486); x.stroke();
    for (let k = 0; k < 7; k++) {
      const cx2 = 22 + k * 35, jc = JEWEL[(k * 3 + cell.seed + 2) % JEWEL.length];
      x.beginPath(); x.moveTo(cx2, 451); x.lineTo(cx2 + 13, 464); x.lineTo(cx2, 477); x.lineTo(cx2 - 13, 464); x.closePath();
      x.fillStyle = `rgb(${jc[0]},${jc[1]},${jc[2]})`; x.fill(); x.lineWidth = 2.6; x.strokeStyle = LEAD; x.stroke();
      x.fillStyle = 'rgba(255,246,220,.35)'; x.beginPath(); x.moveTo(cx2, 453); x.lineTo(cx2 + 6, 460); x.lineTo(cx2 - 5, 460); x.closePath(); x.fill();
    }
    // ── 셀 경계 납 테두리 ──
    x.lineWidth = 9; x.strokeStyle = LEAD; x.strokeRect(0, 0, CW, CH);
    x.restore();
  });
  const t = new THREE.CanvasTexture(cv);
  t.name = 'throne_glass_atlas'; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
  return t;
}

/* ⑥ 아덴 왕실 문장 배너 (256×512 · 알파 제비꼬리 · 로열 블루 + 금 왕관 + 등불 문장) */
function makeBannerTexture() {
  const W = 256, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  x.clearRect(0, 0, W, H);
  const body = () => {
    x.beginPath(); x.moveTo(0, 0); x.lineTo(W, 0); x.lineTo(W, 462); x.lineTo(W / 2, 414); x.lineTo(0, 462); x.closePath();
  };
  body();
  const grd = x.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, '#2a4a8c'); grd.addColorStop(0.45, '#24417e'); grd.addColorStop(1, '#1a3266');
  x.fillStyle = grd; x.fill();
  // 직물 결
  x.save(); body(); x.clip();
  for (let y = 0; y < H; y += 3) { x.fillStyle = `rgba(255,255,255,${0.022 + 0.018 * Math.sin(y * 0.31)})`; x.fillRect(0, y, W, 1); }
  for (let k = 0; k < 7; k++) { x.fillStyle = 'rgba(8,16,40,0.10)'; x.fillRect(0, 0, W, 1); x.fillRect(k * 38 + 8, 0, 12, H); }
  x.restore();
  // 금 테두리
  x.lineJoin = 'miter';
  x.strokeStyle = '#e0b152'; x.lineWidth = 9;
  x.beginPath(); x.moveTo(9, 12); x.lineTo(W - 9, 12); x.lineTo(W - 9, 452); x.lineTo(W / 2, 408); x.lineTo(9, 452); x.closePath(); x.stroke();
  x.strokeStyle = 'rgba(240,205,130,0.6)'; x.lineWidth = 2.4;
  x.beginPath(); x.moveTo(22, 24); x.lineTo(W - 22, 24); x.lineTo(W - 22, 438); x.lineTo(W / 2, 396); x.lineTo(22, 438); x.closePath(); x.stroke();
  // 금 왕관
  const cy = 170;
  const gold = x.createLinearGradient(0, cy - 70, 0, cy + 40);
  gold.addColorStop(0, '#ffe7a6'); gold.addColorStop(0.45, '#e8b95a'); gold.addColorStop(1, '#b8822f');
  x.fillStyle = gold; x.strokeStyle = '#7a5518'; x.lineWidth = 3;
  x.beginPath();
  x.moveTo(78, cy + 44); x.lineTo(72, cy - 18); x.lineTo(98, cy + 6); x.lineTo(112, cy - 46); x.lineTo(128, cy + 2);
  x.lineTo(144, cy - 46); x.lineTo(158, cy + 6); x.lineTo(184, cy - 18); x.lineTo(178, cy + 44); x.closePath(); x.fill(); x.stroke();
  x.fillRect(74, cy + 44, 108, 18); x.strokeRect(74, cy + 44, 108, 18);
  // 보석
  for (const [jx, jy, jc] of [[128, cy + 53, '#c8323a'], [98, cy + 53, '#3a6ad0'], [158, cy + 53, '#3a6ad0']]) {
    x.beginPath(); x.arc(jx, jy, 5.5, 0, Math.PI * 2); x.fillStyle = jc; x.fill(); x.strokeStyle = '#5a3a10'; x.lineWidth = 2; x.stroke();
  }
  for (const [jx, jy] of [[112, cy - 48], [144, cy - 48], [72, cy - 20], [184, cy - 20]]) { x.beginPath(); x.arc(jx, jy, 4.6, 0, Math.PI * 2); x.fillStyle = '#fff0c0'; x.fill(); }
  // 등불 문장 (왕관 아래) — 아덴의 꺼져가는 등불
  const ly = 300;
  const fg = x.createRadialGradient(128, ly - 4, 2, 128, ly, 34);
  fg.addColorStop(0, 'rgba(255,236,170,0.95)'); fg.addColorStop(0.5, 'rgba(255,186,80,0.55)'); fg.addColorStop(1, 'rgba(255,150,50,0)');
  x.fillStyle = fg; x.beginPath(); x.arc(128, ly, 38, 0, Math.PI * 2); x.fill();
  x.strokeStyle = '#e6b85a'; x.lineWidth = 4.5; x.lineJoin = 'round';
  x.beginPath(); x.moveTo(104, ly + 26); x.lineTo(104, ly - 2); x.quadraticCurveTo(104, ly - 28, 128, ly - 34); x.quadraticCurveTo(152, ly - 28, 152, ly - 2); x.lineTo(152, ly + 26); x.closePath(); x.stroke();
  x.beginPath(); x.moveTo(98, ly + 26); x.lineTo(158, ly + 26); x.stroke();
  x.beginPath(); x.moveTo(128, ly - 34); x.lineTo(128, ly - 46); x.stroke();
  x.beginPath(); x.arc(128, ly - 48, 5, 0, Math.PI * 2); x.stroke();
  // 불꽃
  x.fillStyle = '#ffd77a';
  x.beginPath(); x.moveTo(128, ly - 14); x.quadraticCurveTo(140, ly + 4, 128, ly + 18); x.quadraticCurveTo(116, ly + 4, 128, ly - 14); x.fill();
  x.fillStyle = '#fff3cf';
  x.beginPath(); x.moveTo(128, ly + 0); x.quadraticCurveTo(134, ly + 8, 128, ly + 17); x.quadraticCurveTo(122, ly + 8, 128, ly + 0); x.fill();
  // 아래 세로 금선 장식
  x.strokeStyle = 'rgba(224,177,82,0.85)'; x.lineWidth = 3.5;
  x.beginPath(); x.moveTo(128, 360); x.lineTo(128, 404); x.moveTo(112, 372); x.lineTo(128, 388); x.lineTo(144, 372); x.stroke();
  const t = new THREE.CanvasTexture(cv);
  t.name = 'throne_banner'; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

function makeFlameTexture() {
  const s = 128, cv = document.createElement('canvas'); cv.width = cv.height = s;
  const x = cv.getContext('2d');
  const shape = (cx, cy, rx, ry, stops) => {
    x.save(); x.translate(cx, cy); x.scale(1, ry / rx);
    const g = x.createRadialGradient(0, 0, 1, 0, 0, rx);
    for (const [o, c] of stops) g.addColorStop(o, c);
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, rx, 0, Math.PI * 2); x.fill(); x.restore();
  };
  // 외염 (주황) — 위로 길게
  shape(64, 86, 34, 76, [[0, 'rgba(255,160,50,0.88)'], [0.55, 'rgba(255,124,30,0.50)'], [1, 'rgba(255,110,20,0)']]);
  shape(64, 74, 22, 58, [[0, 'rgba(255,200,84,0.96)'], [0.6, 'rgba(255,150,46,0.5)'], [1, 'rgba(255,120,30,0)']]);
  shape(64, 92, 14, 34, [[0, 'rgba(255,248,220,1)'], [0.55, 'rgba(255,216,120,0.7)'], [1, 'rgba(255,180,80,0)']]);
  const t = new THREE.CanvasTexture(cv); t.name = 'throne_flame'; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}
function makeGlowTexture() {
  const s = 64, cv = document.createElement('canvas'); cv.width = cv.height = s; const x = cv.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,238,196,1)'); g.addColorStop(0.35, 'rgba(255,190,100,0.55)'); g.addColorStop(1, 'rgba(255,150,60,0)');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(cv); t.name = 'throne_glow'; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}
/* 광선 빔 — 가로 소프트 · 세로 위→아래 페이드 */
function makeBeamTexture() {
  const W = 64, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d');
  const img = x.createImageData(W, H); const d = img.data;
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const u = (px + 0.5) / W, v = py / H;
    const across = Math.pow(Math.sin(Math.PI * u), 1.6);
    const along = clamp01(v * 9) * Math.pow(1 - v, 1.15);
    const i = (py * W + px) * 4;
    d[i] = 255; d[i + 1] = 240; d[i + 2] = 212; d[i + 3] = clamp01(across * along) * 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.name = 'throne_beam'; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}
/* 바닥 햇살 패치 — 부드러운 사각 광반 */
function makePatchTexture() {
  const s = 128, cv = document.createElement('canvas'); cv.width = cv.height = s; const x = cv.getContext('2d');
  const img = x.createImageData(s, s); const d = img.data;
  for (let py = 0; py < s; py++) for (let px = 0; px < s; px++) {
    const u = (px + 0.5) / s, v = (py + 0.5) / s;
    const a = smoothT(0, 0.26, u) * smoothT(0, 0.26, 1 - u) * smoothT(0, 0.26, v) * smoothT(0, 0.26, 1 - v);
    const i = (py * s + px) * 4;
    d[i] = 255; d[i + 1] = 236; d[i + 2] = 196; d[i + 3] = a * 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.name = 'throne_patch'; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}
/* 스테인드글라스 바닥 반사 패치 — 사파이어·루비·앰버 빛이 부드럽게 번지는 색 유리 (128×128) */
function makeStainedPatchTexture() {
  const s = 128, cv = document.createElement('canvas'); cv.width = cv.height = s; const x = cv.getContext('2d');
  const img = x.createImageData(s, s); const d = img.data;
  for (let py = 0; py < s; py++) for (let px = 0; px < s; px++) {
    const u = (px + 0.5) / s, v = (py + 0.5) / s;
    const edge = smoothT(0, 0.24, u) * smoothT(0, 0.24, 1 - u) * smoothT(0, 0.24, v) * smoothT(0, 0.24, 1 - v);
    const b1 = Math.exp(-Math.pow((u - 0.24 - 0.16 * Math.sin(v * Math.PI)) / 0.17, 2));
    const b2 = Math.exp(-Math.pow((u - 0.52 + 0.10 * Math.sin(v * Math.PI * 1.3)) / 0.14, 2));
    const b3 = Math.exp(-Math.pow((u - 0.78 - 0.06 * Math.cos(v * Math.PI)) / 0.16, 2));
    const sum = b1 + b2 + b3 + 0.001;
    const r = (88 * b1 + 246 * b2 + 252 * b3) / sum, g = (140 * b1 + 86 * b2 + 214 * b3) / sum, b = (255 * b1 + 84 * b2 + 118 * b3) / sum;
    const streak = 0.72 + 0.28 * Math.sin(v * Math.PI * 5 + u * 2.4);
    const a = clamp01(edge * (b1 + b2 + b3) * 0.92 * streak);
    const i = (py * s + px) * 4; d[i] = clamp01(r / 255) * 255; d[i + 1] = clamp01(g / 255) * 255; d[i + 2] = clamp01(b / 255) * 255; d[i + 3] = a * 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.name = 'throne_glass_patch'; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return t;
}

/* 환경맵(IBL) — 밝은 대리석 홀 + 창밖 햇살 (PMREM 용 에퀴렉트 256×128) */
function makeEnvTexture() {
  const W = 256, H = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#f2ede4'); g.addColorStop(0.30, '#efe7d8'); g.addColorStop(0.52, '#d9cdb8'); g.addColorStop(0.72, '#b9ae9a'); g.addColorStop(1, '#8a8172');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // 창밖 햇살 (따뜻한 흰 덩어리 두 곳)
  for (const [cx, cy, r, col] of [[58, 42, 34, 'rgba(255,246,222,0.95)'], [178, 46, 30, 'rgba(255,240,208,0.85)'], [128, 20, 46, 'rgba(236,238,244,0.6)']]) {
    const rg = x.createRadialGradient(cx, cy, 2, cx, cy, r); rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(255,246,222,0)');
    x.fillStyle = rg; x.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  // 바닥 반사 (아래쪽 밝은 아이보리 띠)
  x.fillStyle = 'rgba(232,222,204,0.35)'; x.fillRect(0, 84, W, 20);
  const t = new THREE.CanvasTexture(cv); t.name = 'throne_env'; t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}

/* ⑦ 간접 AO 그라데이션 아틀라스 256×256 (2×2 타일) — 검정에 가까운 따뜻한 흑, 알파만 그라데이션
   [좌상] 방사형 접지(기단 아래 꽉 참 → 바깥으로 감쇠) · [우상] 아래가 진한 수직 · [좌하] 양 끝이 진한 수평 · [우하] 위가 진한 수직 */
function makeAOTexture() {
  const S = 256, H = S / 2, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const x = cv.getContext('2d'); const img = x.createImageData(S, S); const d = img.data;
  for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
    const i = (py * S + px) * 4; const top = py < H, left = px < H;
    const lx = (px % H + 0.5) / H, ly = (py % H + 0.5) / H;
    let a;
    if (top && left) {           // 방사형 접지 — r 0.42 안쪽은 꽉 참(기단 아래 가려짐), 바깥으로 부드럽게 감쇠
      const rr = Math.min(1, Math.hypot(lx * 2 - 1, ly * 2 - 1));
      a = rr < 0.42 ? 0.92 : 0.92 * Math.pow(clamp01((1 - rr) / 0.58), 1.55);
    } else if (top && !left) {   // 아래(캔버스 아래 = UV lv 0)가 진한 수직
      a = Math.pow(ly, 1.7);
    } else if (!top && left) {   // 양 끝이 진한 수평
      a = Math.pow(Math.abs(lx * 2 - 1), 1.8);
    } else {                     // 위(캔버스 위 = UV lv 0)가 진한 수직
      a = Math.pow(1 - ly, 1.7);
    }
    d[i] = 18; d[i + 1] = 15; d[i + 2] = 12; d[i + 3] = Math.round(clamp01(a) * 255);
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.name = 'throne_ao'; t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

/* ═════════════════════════════════════════════════════════════════════════════
   2. 지오메트리 헬퍼 · 배치(Batch) 머지
   ═════════════════════════════════════════════════════════════════════════════ */
function scaleBoxUV(g, w, h, d) {
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) { const f = Math.floor(i / 4); uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]); }
  return g;
}
function boxG(w, h, d) { return scaleBoxUV(new THREE.BoxGeometry(w, h, d), w, h, d); }
function scaleCylUV(g, r, h) {
  const uv = g.attributes.uv, circ = Math.PI * 2 * r;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * h);
  return g;
}
function cylG(rt, rb, h, seg = 14, open = false) { return scaleCylUV(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), Math.max(rt, rb), h); }
function coneG(r, h, seg = 10) { return scaleCylUV(new THREE.ConeGeometry(r, h, seg), r, Math.hypot(r, h)); }
function sphG(r, seg = 10) { return new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2)); }

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
function trsM(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _v.set(x, y, z); _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_v, _q, _s);
}
function mat4(arr16) { return new THREE.Matrix4().set(...arr16); }

class Batch {
  constructor(name) { this.name = name; this.geos = new Map(); this.count = 0; }
  push(key, geo, M) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (M) g.applyMatrix4(M);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    let arr = this.geos.get(key); if (!arr) { arr = []; this.geos.set(key, arr); }
    arr.push(g); this.count += 1;
    return g;
  }
  add(key, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) { return this.push(key, geo, trsM(x, y, z, rx, ry, rz, sx, sy, sz)); }
  finalize(mats, opts = {}) {
    const group = new THREE.Group(); group.name = this.name;
    let tris = 0; const perKey = {};
    for (const [key, list] of this.geos) {
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) { console.warn('[throne] merge fail', key); continue; }
      merged.computeBoundingSphere();
      const mat = mats[key] || mats.carved;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = this.name + ':' + key;
      const o = (opts.shadowKeys && key in opts.shadowKeys) ? opts.shadowKeys[key] : { cast: true, receive: true };
      mesh.castShadow = !!o.cast; mesh.receiveShadow = !!o.receive;
      const t = merged.attributes.position.count / 3;
      tris += t; perKey[key] = Math.round(t);
      group.add(mesh);
    }
    this.geos.clear();
    group.userData.tris = Math.round(tris); group.userData.perKey = perKey;
    return group;
  }
}

/* 고딕 첨두 아치 곡선 (a→b 스팬 · springY 시점 · apexY 정점) */
function pointedArchPts(a, b, springY, apexY, nHalf = 8) {
  const span = b - a, rise = apexY - springY, out = [];
  const cL = [a + 0.30 * span, springY + 1.02 * rise], apex = [(a + b) / 2, apexY];
  for (let i = 0; i <= nHalf; i++) { const t = i / nHalf, mt = 1 - t; out.push([mt * mt * a + 2 * mt * t * cL[0] + t * t * apex[0], mt * mt * springY + 2 * mt * t * cL[1] + t * t * apex[1]]); }
  const cR = [b - 0.30 * span, springY + 1.02 * rise];
  for (let i = 1; i <= nHalf; i++) { const t = i / nHalf, mt = 1 - t; out.push([mt * mt * apex[0] + 2 * mt * t * cR[0] + t * t * b, mt * mt * apex[1] + 2 * mt * t * cR[1] + t * t * springY]); }
  return out;
}

/* 2D 곡선(pts2=[a,b])을 직사각 단면(halfW=곡선 법선 방향 · halfD=축 방향)으로 스윕 — 아치 몰딩·볼트 리브 */
function sweepRib(pts2, plane, offset, halfW, halfD, uvScale = 0.45) {
  const n = pts2.length; if (n < 2) return null;
  const pos = [], uv = [];
  const ring = (i, sgnW, sgnD) => {
    const p = pts2[i], pa = pts2[Math.max(0, i - 1)], pb = pts2[Math.min(n - 1, i + 1)];
    let ta = pb[0] - pa[0], tb = pb[1] - pa[1]; const tl = Math.hypot(ta, tb) || 1; ta /= tl; tb /= tl;
    const na = -tb, nb = ta;
    const A = p[0] + na * halfW * sgnW, B = p[1] + nb * halfW * sgnW, D = offset + halfD * sgnD;
    return plane === 'zy' ? [D, B, A] : [A, B, D];
  };
  const sides = [[1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1], [-1, 1, 1, 1]];
  for (const [w0, d0, w1, d1] of sides) {
    for (let i = 0; i < n - 1; i++) {
      const a = ring(i, w0, d0), b = ring(i, w1, d1), c = ring(i + 1, w1, d1), d = ring(i + 1, w0, d0);
      pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
      const u0 = i * uvScale, u1 = (i + 1) * uvScale;
      uv.push(u0, 0, u0, 1, u1, 1, u0, 0, u1, 1, u1, 0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/* 스윕 리본(카펫) — (z,y) 프로파일을 따라 폭 2*halfW 수평 리본, u 0..1 · v = 누적길이/2.4 */
function ribbonGeom(profile, halfW, y0Sign = 0) {
  const pos = [], uv = []; let dist = 0;
  for (let i = 0; i < profile.length - 1; i++) {
    const [z0, y0] = profile[i], [z1, y1] = profile[i + 1];
    const segL = Math.hypot(z1 - z0, y1 - y0);
    const v0 = dist / 2.4, v1 = (dist + segL) / 2.4;
    const a = [-halfW, y0, z0], b = [halfW, y0, z0], c = [halfW, y1, z1], d = [-halfW, y1, z1];
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    uv.push(0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1);
    dist += segL;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/* 고딕 아치 창 형상(ShapeGeometry) + 아틀라스 셀 UV */
function archWindowGeom(W, H, springH, cell) {
  const pts = pointedArchPts(-W / 2, W / 2, springH, H, 8);
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2, 0); shape.lineTo(-W / 2, springH);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.lineTo(W / 2, 0); shape.closePath();
  const g = new THREE.ShapeGeometry(shape, 4);
  const uv = g.attributes.uv, pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (cell + (pos.getX(i) + W / 2) / W) / 3, pos.getY(i) / H);
  return g;
}

/* ═════════════════════════════════════════════════════════════════════════════
   3. 씬 구축
   ═════════════════════════════════════════════════════════════════════════════ */
export function createArdenThroneRoom(opts = {}) {
  const group = new THREE.Group(); group.name = 'ArdenThroneRoom';
  const stats = {
    module: MODULE_ID, version: MODULE_VERSION,
    columns: 0, arches: 0, banners: 0, windows: 0, sconces: 0, braziers: 0, guards: 0, steps: 0,
    glbs: 0, glbTris: 0, glbTexDownscaled: 0, glbTexCapMB: 0, glbTexCap: 0,
    tris: 0, perKey: {}, pois: 0, colliders: 0, aoQuads: 0,
    pilasters: 0, niches: 0, dadoPanels: 0, wallShields: 0, sconceGlowPools: 0, floorInlay: 0, rainbowPatches: 0
  };
  const ownedTextures = [];
  const timeRef = { t: 0 };
  const dyn = { flames: [], lights: [], glowMats: [], beams: [], dust: null, dustBase: null, pedestals: [] };
  const groundChecks = [];   // 바닥 밀착 실측(QA) — 모든 소품·인형의 min.y - surfaceY 를 잰다

  /* ── 텍스처 · 재질 ── */
  const texAshlar = makeTex(512, (u, v) => paintAshlar(u, v, 311), 3.0, 'throne_ashlar');
  const texTrim = makeTex(256, (u, v) => paintTrim(u, v, 4409), 1.5, 'throne_trim');
  const texFloor = makeTex(512, (u, v) => paintFloorMarble(u, v, 2207), 4.8, 'throne_floor');
  const texCarpet = makeCarpetTexture();
  const texGlass = makeGlassAtlas();
  const texBanner = makeBannerTexture();
  const texFlame = makeFlameTexture();
  const texGlow = makeGlowTexture();
  const texBeam = makeBeamTexture();
  const texPatch = makePatchTexture();
  const texGlassPatch = makeStainedPatchTexture();
  const texEnv = makeEnvTexture();
  ownedTextures.push(texAshlar.map, texAshlar.bumpMap, texAshlar.roughnessMap, texTrim.map, texTrim.bumpMap, texTrim.roughnessMap,
    texFloor.map, texFloor.bumpMap, texFloor.roughnessMap, texCarpet, texGlass, texBanner, texFlame, texGlow, texBeam, texPatch, texGlassPatch, texEnv);

  const mats = {
    wall: new THREE.MeshStandardMaterial({ name: 'throne_white_ashlar_plaster', map: texAshlar.map, bumpMap: texAshlar.bumpMap, bumpScale: 0.14, roughnessMap: texAshlar.roughnessMap, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.32, side: THREE.DoubleSide }),
    vault: new THREE.MeshStandardMaterial({ name: 'throne_vault_ashlar', map: texAshlar.map, bumpMap: texAshlar.bumpMap, bumpScale: 0.12, roughnessMap: texAshlar.roughnessMap, roughness: 1.0, metalness: 0.0, color: 0xdcdde2, envMapIntensity: 0.24, side: THREE.DoubleSide }),
    carved: new THREE.MeshStandardMaterial({ name: 'throne_carved_marble', map: texTrim.map, bumpMap: texTrim.bumpMap, bumpScale: 0.28, roughnessMap: texTrim.roughnessMap, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.32, side: THREE.DoubleSide }),
    // v3 — 폴리시드 대리석: roughnessMap 0.16~0.30 + clearcoat + PMREM 환경반사
    floor: new THREE.MeshPhysicalMaterial({ name: 'throne_floor_marble_polished', map: texFloor.map, bumpMap: texFloor.bumpMap, bumpScale: 0.065, roughnessMap: texFloor.roughnessMap, roughness: 1.0, metalness: 0.02, clearcoat: 0.36, clearcoatRoughness: 0.14, envMapIntensity: 0.96, reflectivity: 0.62 }),
    inlay: new THREE.MeshStandardMaterial({ name: 'throne_floor_inlay_darkgold', color: 0x9e7b45, roughness: 0.36, metalness: 0.72, envMapIntensity: 0.85, side: THREE.DoubleSide }),
    carpet: new THREE.MeshStandardMaterial({ name: 'throne_carpet_royal', map: texCarpet, roughness: 0.94, metalness: 0.0, envMapIntensity: 0.12, side: THREE.DoubleSide }),
    // v3 — 깊은 보석 톤 + 역광 그라데이션 유리 (납선·물결은 아틀라스에 구움)
    glass: new THREE.MeshPhysicalMaterial({ name: 'throne_stained_glass_jewel', map: texGlass, emissiveMap: texGlass, emissive: 0xffffff, emissiveIntensity: 0.98, color: 0xd9dcec, roughness: 0.22, metalness: 0.02, clearcoat: 0.55, clearcoatRoughness: 0.10, envMapIntensity: 0.72, side: THREE.DoubleSide }),
    // v3 — 밝은 백회암 벽 위에서도 하얗게 타지 않도록 가산(Additive) 대신 일반 알파 혼합의 은은한 워시
    glassGlow: new THREE.MeshBasicMaterial({ name: 'throne_glass_halo', map: texGlow, color: 0xfff2d2, transparent: true, opacity: 0.11, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide, toneMapped: true }),
    sconceGlow: new THREE.MeshBasicMaterial({ name: 'throne_sconce_wall_pool', map: texGlow, color: 0xff9a48, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide, toneMapped: true }),
    // v3 — 벽감·다도 패널: 벽돌 무늬가 없는 매끈한 석회/대리석 회반죽
    recess: new THREE.MeshStandardMaterial({ name: 'throne_niche_plaster_recess', map: texTrim.map, bumpMap: texTrim.bumpMap, bumpScale: 0.12, roughnessMap: texTrim.roughnessMap, roughness: 1.0, metalness: 0.0, color: 0xc8c1b6, envMapIntensity: 0.16, side: THREE.DoubleSide }),
    panel: new THREE.MeshStandardMaterial({ name: 'throne_dado_wainscot_panel', map: texTrim.map, bumpMap: texTrim.bumpMap, bumpScale: 0.09, roughnessMap: texTrim.roughnessMap, roughness: 1.0, metalness: 0.0, color: 0xeee7dc, envMapIntensity: 0.24, side: THREE.DoubleSide }),
    gold: new THREE.MeshStandardMaterial({ name: 'throne_gold', color: 0xd9ab54, roughness: 0.34, metalness: 0.86, envMapIntensity: 1.15, side: THREE.DoubleSide }),
    iron: new THREE.MeshStandardMaterial({ name: 'throne_iron', color: 0x2a2a2e, roughness: 0.58, metalness: 0.62, envMapIntensity: 0.55 }),
    velvet: new THREE.MeshStandardMaterial({ name: 'throne_royal_velvet', color: 0x1f3f86, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.14, side: THREE.DoubleSide }),
    banner: new THREE.MeshStandardMaterial({ name: 'throne_banner', map: texBanner, roughness: 0.9, metalness: 0.0, envMapIntensity: 0.14, transparent: false, alphaTest: 0.5, side: THREE.DoubleSide }),
    coal: new THREE.MeshStandardMaterial({ name: 'throne_coal', color: 0x331106, emissive: 0xff6a1c, emissiveIntensity: 1.5, roughness: 0.9, metalness: 0.0 }),
    wood: new THREE.MeshStandardMaterial({ name: 'throne_door_wood', color: 0x452c1b, roughness: 0.82, metalness: 0.02, envMapIntensity: 0.22 }),
    flame: new THREE.MeshBasicMaterial({ name: 'throne_flame', map: texFlame, color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: true })
  };

  const B = new Batch('ThroneHall');
  const zMid = (L.zBack + L.zFront) / 2;           // −1
  const lenZ = L.zFront - L.zBack;                  // 46

  /* ── 3.1 바닥 대리석 (24 × 46 · uv 미터) ── */
  {
    const g = new THREE.PlaneGeometry(L.aisleOuterX * 2, lenZ);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L.aisleOuterX * 2, uv.getY(i) * lenZ);
    const mesh = new THREE.Mesh(g, mats.floor);
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(0, L.floorY, zMid); mesh.receiveShadow = true; mesh.name = 'ThroneFloor';
    group.add(mesh);
  }

  /* ── 3.1b 로열 다이아몬드 인레이 보더 — 폴리시드 대리석 바닥에 얇은 흑금(黑金) 상감
        카펫 양옆 2열 레일 + 다이아몬드 체인 · 1 드로우콜(1 메시) · 그림자 캐스터 제외 ── */
  {
    let pieces = 0;
    const yIn = L.floorY + 0.012;
    const seg = (x1, z1, x2, z2, thick = 0.032, yy = yIn) => {
      const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
      B.add('inlay', boxG(thick, 0.008, len), (x1 + x2) / 2, yy, (z1 + z2) / 2, 0, Math.atan2(dx, dz), 0);
      pieces += 1;
    };
    const zTop = L.carpet.frontZ - 0.15, zBot = STEP_FRONT_Z + 0.55;
    for (const side of [-1, 1]) {
      const xc = side * (L.carpet.halfW + 0.72);
      // 2열 평행 레일
      for (const dx of [-0.22, 0.22]) {
        B.add('inlay', boxG(0.032, 0.008, zTop - zBot), xc + dx, yIn, (zTop + zBot) / 2);
        pieces += 1;
      }
      // 다이아몬드 체인 — 1.25m 간격
      const hw = 0.21, hl = 0.40;
      for (let z = zTop - 0.72; z > zBot + 0.5; z -= 1.25) {
        seg(xc, z - hl, xc + hw, z); seg(xc + hw, z, xc, z + hl); seg(xc, z + hl, xc - hw, z); seg(xc - hw, z, xc, z - hl);
        // 가운데 작은 금빛 점
        B.add('inlay', sphG(0.035, 6), xc, yIn + 0.004, z, 0, 0, 0, 1, 0.35, 1); pieces += 1;
      }
    }
    // 단상 앞 띠 — 플랫폼 위 1줄 다이아몬드
    const yTopIn = DAIS.topY + 0.012;
    for (let x = -4.8; x <= 4.81; x += 1.6) {
      if (Math.abs(x) < 1.9) continue;
      seg(x, -16.42, x + 0.26, -16.72, 0.032, yTopIn); seg(x + 0.26, -16.72, x, -17.02, 0.032, yTopIn);
      seg(x, -17.02, x - 0.26, -16.72, 0.032, yTopIn); seg(x - 0.26, -16.72, x, -16.42, 0.032, yTopIn);
    }
    stats.floorInlay = pieces;
  }

  /* ── 3.2 카펫 러너 — 평지 → 4단 계단 → 단상 (연속 리본) ── */
  {
    const y0 = 0.03;
    const prof = [[L.carpet.frontZ, y0], [STEP_FRONT_Z, y0]];
    for (let s = 0; s < DAIS.stepCount; s++) {
      const zLow = DAIS.z1 + (DAIS.stepCount - 1 - s) * DAIS.stepRun;   // 이 단의 앞쪽 가장자리에서 위로
      const yRise = (s + 1) * DAIS.stepRise + 0.03;
      const zHi = zLow - DAIS.stepRun;
      prof.push([zLow, yRise]);
      prof.push([zHi, yRise]);
    }
    prof.push([DAIS.z0 + 0.6, DAIS.topY + 0.03]);
    prof.push([L.carpet.backZ, DAIS.topY + 0.03]);
    const g = ribbonGeom(prof, L.carpet.halfW);
    const mesh = new THREE.Mesh(g, mats.carpet);
    mesh.receiveShadow = true; mesh.name = 'ThroneCarpet'; mesh.renderOrder = 1;
    group.add(mesh);
  }

  /* ── 3.3 아케이드 벽 (좌/우 · 아치 개구부 5 · 아치 몰딩 밴드) ── */
  function buildArcadeWall(side) {
    const lx = (z) => (side > 0 ? -z : z);
    const l0 = Math.min(lx(L.zBack), lx(L.zFront)), l1 = Math.max(lx(L.zBack), lx(L.zFront));
    const shape = new THREE.Shape();
    shape.moveTo(l0, 0); shape.lineTo(l1, 0); shape.lineTo(l1, L.wallTop); shape.lineTo(l0, L.wallTop); shape.closePath();
    for (const [za, zb] of L.archPairs) {
      const a = za + 0.45, b = zb - 0.45;
      let la = lx(a), lb = lx(b); if (la > lb) { const t = la; la = lb; lb = t; }
      const pts = pointedArchPts(la, lb, L.springY, L.archApexY, 8);
      const hole = new THREE.Path();
      hole.moveTo(la, 0); hole.lineTo(la, L.springY);
      for (let i = 1; i < pts.length; i++) hole.lineTo(pts[i][0], pts[i][1]);
      hole.lineTo(lb, 0); hole.closePath();
      shape.holes.push(hole);
    }
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.6, bevelEnabled: false, curveSegments: 4, steps: 1 });
    const m = side > 0
      ? mat4([0, 0, 1, L.wallIn, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1])
      : mat4([0, 0, -1, -L.wallIn, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1]);
    B.push('wall', geo, m);
    // 아치 몰딩 밴드 (네이브 쪽으로 0.17m 돌출)
    for (const [za, zb] of L.archPairs) {
      const pts = pointedArchPts(za + 0.45, zb - 0.45, L.springY, L.archApexY, 10);
      const band = sweepRib(pts, 'zy', side * (L.wallIn - 0.07), 0.16, 0.12, 0.4);
      if (band) B.push('carved', band);
      stats.arches += 1;
    }
  }
  buildArcadeWall(1); buildArcadeWall(-1);

  /* ── 3.4 열주 5쌍 (받침 판석 → 원형 기단 → 기둥 → 주두 · 아바쿠스) ── */
  for (const side of [-1, 1]) {
    for (const z of L.colZ) {
      const x = side * L.naveHalf;
      B.add('wall', new THREE.CylinderGeometry(1.16, 1.26, 0.42, 8), x, 0.21, z, 0, Math.PI / 8, 0);
      B.add('carved', new THREE.CylinderGeometry(1.00, 1.10, 0.26, 8), x, 0.55, z, 0, Math.PI / 8, 0);
      B.add('carved', cylG(0.88, 0.98, 0.22, 18), x, 0.79, z);
      B.add('carved', cylG(0.76, 0.84, 0.16, 18), x, 0.98, z);
      // 기둥 몸통 (살짝 배흘림) — 1.06 → 8.62
      B.add('wall', cylG(0.585, 0.640, 7.56, 16), x, 4.84, z);
      // 주두 (에키누스 → 아바쿠스)
      B.add('carved', cylG(0.62, 0.60, 0.10, 16), x, 8.67, z);
      B.add('carved', cylG(0.86, 0.62, 0.38, 16), x, 8.81, z);
      B.add('carved', boxG(1.78, 0.20, 1.78), x, 9.10, z);
      stats.columns += 1;
    }
  }

  /* ── 3.5 네이브 포인티드 배럴 볼트 + 가로 리브 + 대각 리브 + 측랑 천장 · 측랑 아치 리브 ── */
  {
    // 볼트 곡면
    const NX = 14, xs = [];
    for (let i = 0; i <= NX; i++) xs.push(-L.wallIn + (2 * L.wallIn) * i / NX);
    const yOf = (x) => L.wallTop + (L.vaultApex - L.wallTop) * (1 - Math.pow(Math.abs(x) / L.wallIn, 1.7));
    const pos = [], uv = [];
    const z0 = L.zBack - 0.0, z1 = L.zFront + 0.0;
    for (let i = 0; i < NX; i++) {
      const xa = xs[i], xb = xs[i + 1], ya = yOf(xa), yb = yOf(xb);
      // 두 z열 (z0, z1) 사각형 2개
      pos.push(xa, ya, z0, xb, yb, z0, xb, yb, z1, xa, ya, z0, xb, yb, z1, xa, ya, z1);
      uv.push(z0, xa + L.wallIn, z0, xb + L.wallIn, z1, xb + L.wallIn, z0, xa + L.wallIn, z1, xb + L.wallIn, z1, xa + L.wallIn);
    }
    const vg = new THREE.BufferGeometry();
    vg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    vg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    vg.computeVertexNormals();
    B.push('vault', vg);

    // 가로 리브 (열주 z 5기 + 후방 1) — 볼트 단면을 따라
    const ribZ = L.colZ.concat([-15.0]);
    for (const z of ribZ) {
      const pts = []; for (let i = 0; i <= 16; i++) { const x = -L.wallIn + 2 * L.wallIn * i / 16; pts.push([x, yOf(x) - 0.22]); }
      const rib = sweepRib(pts, 'xy', z, 0.17, 0.15, 0.5);
      if (rib) B.push('carved', rib);
    }
    // 대각 리브 (5 베이) — CatmullRom 튜브
    const bays = [[-15.0, -8.5], [-8.5, -2.0], [-2.0, 4.5], [4.5, 11.0], [11.0, 17.5]];
    for (const [za, zb] of bays) {
      const zm = (za + zb) / 2;
      for (const s of [1, -1]) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(s * L.wallIn, L.wallTop - 0.12, s > 0 ? za : zb),
          new THREE.Vector3(s * 3.2, L.wallTop + (L.vaultApex - L.wallTop) * 0.60 - 0.2, s > 0 ? za + (zb - za) * 0.25 : zb - (zb - za) * 0.25),
          new THREE.Vector3(0, L.vaultApex - 0.22, zm),
          new THREE.Vector3(-s * 3.2, L.wallTop + (L.vaultApex - L.wallTop) * 0.60 - 0.2, s > 0 ? zb - (zb - za) * 0.25 : za + (zb - za) * 0.25),
          new THREE.Vector3(-s * L.wallIn, L.wallTop - 0.12, s > 0 ? zb : za)
        ]);
        const tube = new THREE.TubeGeometry(curve, 14, 0.12, 4, false);
        B.push('carved', tube);
      }
    }
    // 측랑 천장 (평면) + 측랑 가로 아치 리브 (기둥 → 외벽)
    for (const side of [-1, 1]) {
      B.add('wall', boxG(5.9, 0.2, lenZ), side * (L.wallIn + 2.95), L.aisleCeil + 0.1, zMid);
      for (const z of L.colZ) {
        const pts = pointedArchPts(side * (L.wallIn - 0.15), side * (L.aisleOuterX - 0.05), L.springY, 10.85, 6);
        const rib = sweepRib(pts, 'xy', z, 0.15, 0.13, 0.45);
        if (rib) B.push('carved', rib);
      }
    }
  }

  /* ── 3.6 외벽 (측랑 좌/우) · 입구벽 · 문 ── */
  const outerWallH = 11.5;
  for (const side of [-1, 1]) {
    B.add('wall', boxG(0.6, outerWallH, lenZ), side * (L.aisleOuterX + 0.3), outerWallH / 2, zMid);
    // 하단 걸레받이 + 중간 띠 몰딩
    B.add('carved', boxG(0.08, 0.42, lenZ), side * (L.aisleOuterX - 0.03), 0.21, zMid);
    B.add('carved', boxG(0.10, 0.14, lenZ), side * (L.aisleOuterX - 0.04), 2.72, zMid);
  }
  // 입구벽 + 나무 문 + 아치 프레임
  B.add('wall', boxG(L.aisleOuterX * 2 + 0.6, 16.0, 0.6), 0, 8.0, L.zFront + 0.3);
  B.add('carved', boxG(L.aisleOuterX * 2, 0.42, 0.08), 0, 0.21, L.zFront - 0.03);
  B.add('carved', boxG(L.aisleOuterX * 2, 0.14, 0.10), 0, 2.72, L.zFront - 0.04);
  for (const s of [-1, 1]) {
    B.add('wood', boxG(1.42, 5.3, 0.12), s * 0.74, 2.65, L.zFront - 0.07);
    for (const by of [0.9, 2.6, 4.3]) B.add('iron', boxG(1.42, 0.10, 0.04), s * 0.74, by, L.zFront - 0.145);
    B.add('gold', sphG(0.07, 8), s * 0.16, 2.5, L.zFront - 0.16);
  }
  {
    const pts = pointedArchPts(-1.75, 1.75, 4.9, 7.4, 8);
    const fr = sweepRib(pts, 'xy', L.zFront - 0.10, 0.22, 0.16, 0.5);
    if (fr) B.push('carved', fr);
    for (const s of [-1, 1]) B.add('carved', boxG(0.34, 4.9, 0.22), s * 1.86, 2.45, L.zFront - 0.10);
  }

  /* ── 3.7 뒷벽 + 스테인드글라스 창 3개 + 트레이서리 + 필레스터 ── */
  B.add('wall', boxG(L.aisleOuterX * 2 + 0.6, 16.0, 0.6), 0, 8.0, L.zBack - 0.3);
  B.add('carved', boxG(L.aisleOuterX * 2, 0.42, 0.08), 0, 0.21, L.zBack + 0.03);
  B.add('carved', boxG(L.aisleOuterX * 2, 0.14, 0.10), 0, 2.72, L.zBack + 0.04);
  // 필레스터 (뒷벽 수직 부벽) — 창 사이 · 모서리
  for (const px of [-11.1, 11.1]) {
    B.add('wall', boxG(0.62, L.wallTop + 1.0, 0.30), px, (L.wallTop + 1.0) / 2, L.zBack + 0.15);
    B.add('carved', boxG(0.80, 0.26, 0.42), px, 0.55, L.zBack + 0.21);
    B.add('carved', boxG(0.74, 0.20, 0.38), px, L.wallTop + 0.85, L.zBack + 0.19);
    B.add('carved', cylG(0.66, 0.54, 0.30, 10), px, L.wallTop + 0.58, L.zBack + 0.18);
  }
  // 3대 고딕 창문: [중앙 · 좌 · 우] — 압축된 홀 높이에 맞춘 실루엣
  const backWindows = [
    { cx: 0, W: 3.05, sill: 4.9, springH: 4.05, H: 6.65, cell: 1, mullions: 2, rose: 0.64 },
    { cx: -4.42, W: 2.05, sill: 5.55, springH: 3.05, H: 5.30, cell: 0, mullions: 1, rose: 0.42 },
    { cx: 4.42, W: 2.05, sill: 5.55, springH: 3.05, H: 5.30, cell: 2, mullions: 1, rose: 0.42 }
  ];
  for (const bw of backWindows) {
    const gGlass = archWindowGeom(bw.W, bw.H, bw.springH, bw.cell);
    B.push('glass', gGlass, trsM(bw.cx, bw.sill, L.zBack + 0.045));
    const pts = pointedArchPts(bw.cx - bw.W / 2, bw.cx + bw.W / 2, bw.sill + bw.springH, bw.sill + bw.H, 10);
    const fr = sweepRib(pts, 'xy', L.zBack + 0.09, 0.14, 0.14, 0.5);
    if (fr) B.push('carved', fr);
    for (const s of [-1, 1]) B.add('carved', boxG(0.19, bw.springH, 0.17), bw.cx + s * (bw.W / 2 + 0.02), bw.sill + bw.springH / 2, L.zBack + 0.09);
    B.add('carved', boxG(bw.W + 0.58, 0.20, 0.28), bw.cx, bw.sill - 0.10, L.zBack + 0.14);
    const zT = L.zBack + 0.11;
    const springYAbs = bw.sill + bw.springH;
    if (bw.mullions === 2) {
      for (const s of [-1, 1]) B.add('carved', boxG(0.12, bw.springH, 0.11), bw.cx + s * bw.W * 0.17, bw.sill + bw.springH / 2, zT);
      B.add('carved', boxG(bw.W, 0.12, 0.11), bw.cx, bw.sill + bw.springH * 0.66, zT);
      B.add('carved', boxG(bw.W, 0.10, 0.11), bw.cx, bw.sill + bw.springH * 0.30, zT);
    } else {
      B.add('carved', boxG(0.11, bw.springH, 0.11), bw.cx, bw.sill + bw.springH / 2, zT);
      B.add('carved', boxG(bw.W, 0.11, 0.11), bw.cx, bw.sill + bw.springH * 0.64, zT);
      B.add('carved', boxG(bw.W, 0.09, 0.11), bw.cx, bw.sill + bw.springH * 0.30, zT);
    }
    const roseY = springYAbs + (bw.H - bw.springH) * 0.42;
    B.add('carved', new THREE.TorusGeometry(bw.rose, 0.052, 5, 20), bw.cx, roseY, zT);
    B.add('carved', boxG(bw.rose * 2.1, 0.055, 0.065), bw.cx, roseY, zT);
    B.add('carved', boxG(0.055, bw.rose * 2.1, 0.065), bw.cx, roseY, zT);
    for (const s of [-1, 1]) B.add('carved', boxG(0.065, 0.60, 0.075), bw.cx + s * bw.W * 0.30, springYAbs + 0.30, zT);
    // v3 — 창 뒤 은은한 역광 헤일로(부드러운 엣지, 가산 발광 · 1드로우콜에 병합)
    B.push('glassGlow', new THREE.PlaneGeometry(bw.W * 2.25, bw.H * 1.55), trsM(bw.cx, bw.sill + bw.H * 0.47, L.zBack + 0.028));
    stats.windows += 1;
  }

  /* ── 3.7a 벽면 완화 — 장식 필레스터 · 허리/코니스 몰딩 · 아치형 벽감 · 벽부 방패 · 다도 패널 ── */
  {
    // ① 뒷벽 장식 필레스터 2기 (±5.95 · 측창 바깥) — 세로 홈(플루팅)과 주두·기단
    for (const px of [-5.95, 5.95]) {
      B.add('detail', boxG(0.44, 11.35, 0.30), px, 6.62, L.zBack + 0.15);
      B.add('detail', boxG(0.62, 0.28, 0.42), px, 0.72, L.zBack + 0.21);
      B.add('detail', boxG(0.58, 0.22, 0.40), px, 12.28, L.zBack + 0.20);
      B.add('detail', cylG(0.31, 0.43, 0.34, 8), px, 11.96, L.zBack + 0.19);
      for (const fx of [-0.11, 0, 0.11]) B.add('detail', boxG(0.032, 10.4, 0.032), px + fx, 6.45, L.zBack + 0.315);
      stats.pilasters += 1;
    }
    // ② 허리 몰딩(창 아래) · 상단 코니스 — 수평 리듬으로 딱딱한 격자를 분할 (돌출은 얇게)
    B.add('detail', boxG(L.aisleOuterX * 2, 0.14, 0.20), 0, 4.42, L.zBack + 0.10);
    B.add('detail', boxG(L.aisleOuterX * 2, 0.10, 0.17), 0, 4.56, L.zBack + 0.085);
    B.add('detail', boxG(L.aisleOuterX * 2, 0.22, 0.36), 0, 12.44, L.zBack + 0.18);
    B.add('detail', boxG(L.aisleOuterX * 2, 0.13, 0.28), 0, 12.62, L.zBack + 0.14);

    // ③ 아치형 음각 벽감 2곳 (±8.58) + 벽부 거치 왕실 방패(3D 두께·금 테두리·그림자) — 바닥 단독 방패 제거
    const wallShieldShape = (w, h) => {
      const s = new THREE.Shape();
      s.moveTo(-w / 2, h); s.lineTo(w / 2, h); s.lineTo(w / 2, h * 0.42);
      s.quadraticCurveTo(w / 2, h * 0.08, 0, 0); s.quadraticCurveTo(-w / 2, h * 0.08, -w / 2, h * 0.42); s.closePath();
      return s;
    };
    for (const sx of [-8.58, 8.58]) {
      const W = 2.05, sill = 4.72, spring = 2.55, H = 4.55;
      const shape = new THREE.Shape();
      shape.moveTo(-W / 2, 0); shape.lineTo(-W / 2, spring);
      const pts = pointedArchPts(-W / 2, W / 2, spring, H, 8);
      for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
      shape.lineTo(W / 2, 0); shape.closePath();
      B.push('recess', new THREE.ShapeGeometry(shape, 3), trsM(sx, sill, L.zBack + 0.036));
      const pAbs = pointedArchPts(sx - W / 2, sx + W / 2, sill + spring, sill + H, 10);
      const fr = sweepRib(pAbs, 'xy', L.zBack + 0.10, 0.11, 0.11, 0.5);
      if (fr) B.push('detail', fr);
      for (const s of [-1, 1]) B.add('detail', boxG(0.16, spring, 0.18), sx + s * (W / 2 + 0.02), sill + spring / 2, L.zBack + 0.10);
      B.add('detail', boxG(W + 0.42, 0.16, 0.24), sx, sill - 0.08, L.zBack + 0.12);
      // 벽감 안 벽부 방패 — 3D 엠보스(금 테두리 0.06m + 로열블루 벨벳 + 금 왕관)
      B.push('gold', new THREE.ExtrudeGeometry(wallShieldShape(0.86, 1.08), { depth: 0.062, bevelEnabled: false, curveSegments: 4 }), trsM(sx, 5.94, L.zBack + 0.118));
      B.push('velvet', new THREE.ExtrudeGeometry(wallShieldShape(0.72, 0.92), { depth: 0.028, bevelEnabled: false, curveSegments: 4 }), trsM(sx, 6.02, L.zBack + 0.188));
      B.add('gold', boxG(0.34, 0.062, 0.030), sx, 6.40, L.zBack + 0.228);
      for (const cxx of [-0.12, 0, 0.12]) B.add('gold', coneG(0.052, 0.125, 4), sx + cxx, 6.49, L.zBack + 0.228);
      B.add('gold', sphG(0.038, 8), sx, 6.80, L.zBack + 0.222);
      stats.wallShields += 1; stats.niches += 1;
    }

    // ④ 다도(허리 벽패널) — 뒷벽·측랑 외벽·입구벽 하단에 얕은 부조 패널 (대비 은은 · 그림자 캐스터 제외)
    const panelY = 1.58, panelH = 1.65;
    for (let px = -10.2; px <= 10.21; px += 1.7) {
      B.add('panel', boxG(1.42, panelH, 0.032), px, panelY, L.zBack + 0.030); stats.dadoPanels += 1;
    }
    for (const side of [-1, 1]) {
      for (let pz = -20.2; pz <= 20.21; pz += 2.6) {
        B.add('panel', boxG(0.032, panelH, 2.14), side * (L.aisleOuterX - 0.016), panelY, pz); stats.dadoPanels += 1;
      }
    }
    for (let px = -10.2; px <= 10.21; px += 1.7) {
      if (Math.abs(px) < 2.3) continue;
      B.add('panel', boxG(1.42, panelH, 0.032), px, panelY, L.zFront - 0.030); stats.dadoPanels += 1;
    }
    // 측랑 외벽 허리 몰딩·코니스 띠 (기존 2.72 띠 위) — 수평선으로 벽을 부드럽게
    for (const side of [-1, 1]) {
      B.add('detail', boxG(0.10, 0.13, lenZ), side * (L.aisleOuterX - 0.065), 4.42, zMid);
      B.add('detail', boxG(0.12, 0.18, lenZ), side * (L.aisleOuterX - 0.075), 10.78, zMid);
    }
  }

  /* ── 3.8 측랑 외벽 스테인드글라스 창 4개씩 (좌/우) + 창 프레임 ── */
  const aisleWinZ = [-14.6, -4.6, 5.4, 15.4];
  for (const side of [-1, 1]) {
    let wi = 0;
    for (const z of aisleWinZ) {
      const W = 1.60, sill = 3.95, springH = 1.95, H = 3.50, cell = wi % 2 === 0 ? 0 : 2;
      const gGlass = archWindowGeom(W, H, springH, cell);
      // 평면(XY, +Z 법선) → 좌벽은 +X 법선(Ry +90°), 우벽은 −X 법선(Ry −90°)
      const M = side < 0
        ? mat4([0, 0, 1, side * (L.aisleOuterX - 0.045), 0, 1, 0, 0, -1, 0, 0, z, 0, 0, 0, 1])
        : mat4([0, 0, -1, side * (L.aisleOuterX - 0.045), 0, 1, 0, 0, 1, 0, 0, z, 0, 0, 0, 1]);
      // 로컬 x → 월드 z (부호 무관 · 대칭 창), 로컬 y → 월드 y
      const M2 = new THREE.Matrix4().makeRotationY(side < 0 ? Math.PI / 2 : -Math.PI / 2).setPosition(side * (L.aisleOuterX - 0.045), sill, z);
      B.push('glass', gGlass, M2);
      // 프레임 (평면 'zy' 스윕? 여기선 아치를 z-y 평면에: 스윕 plane 'zy' 의 offset=x)
      const pts = pointedArchPts(z - W / 2 * (side < 0 ? 1 : -1), z + W / 2 * (side < 0 ? 1 : -1), sill + springH, sill + H, 8);
      const ptsSorted = side < 0 ? pts : pts.slice().reverse();
      const fr = sweepRib(ptsSorted, 'zy', side * (L.aisleOuterX - 0.09), 0.12, 0.12, 0.45);
      if (fr) B.push('carved', fr);
      for (const s of [-1, 1]) B.add('carved', boxG(0.14, springH, 0.16), side * (L.aisleOuterX - 0.08), sill + springH / 2, z + s * (W / 2 + 0.02));
      B.add('carved', boxG(0.22, 0.16, W + 0.5), side * (L.aisleOuterX - 0.12), sill - 0.08, z);
      // 멀리언 + 창살 + 원형 로제트
      B.add('carved', boxG(0.10, springH, 0.10), side * (L.aisleOuterX - 0.10), sill + springH / 2, z);
      B.add('carved', boxG(0.10, 0.10, W), side * (L.aisleOuterX - 0.10), sill + springH * 0.62, z);
      B.add('carved', new THREE.TorusGeometry(0.30, 0.038, 5, 16), side * (L.aisleOuterX - 0.10), sill + springH + (H - springH) * 0.42, z, 0, Math.PI / 2, 0);
      // v3 — 측랑 창 역광 헤일로
      B.push('glassGlow', new THREE.PlaneGeometry(W * 2.3, H * 1.65), new THREE.Matrix4().makeRotationY(side < 0 ? Math.PI / 2 : -Math.PI / 2).setPosition(side * (L.aisleOuterX - 0.028), sill + H * 0.46, z));
      stats.windows += 1; wi += 1;
    }
  }

  /* ── 3.9 단상: 4단 계단 + 플랫폼 + 금 장식 테두리 ── */
  for (let s = 0; s < DAIS.stepCount; s++) {
    const h = (s + 1) * DAIS.stepRise;
    const zc = DAIS.z1 + (DAIS.stepCount - 1 - s) * DAIS.stepRun + DAIS.stepRun / 2;
    B.add('carved', boxG(DAIS.stepHalfW * 2, h, DAIS.stepRun + (s === 3 ? 0.02 : 0.02)), 0, h / 2, zc);
    stats.steps = DAIS.stepCount;
  }
  {
    const platD = DAIS.z1 - DAIS.z0;   // 7.8
    B.add('carved', boxG(DAIS.platHalfW * 2, DAIS.topY, platD), 0, DAIS.topY / 2, (DAIS.z0 + DAIS.z1) / 2);
    // 플랫폼 앞 모서리 금 테두리
    B.add('gold', boxG(DAIS.platHalfW * 2, 0.045, 0.05), 0, DAIS.topY - 0.02, DAIS.z1 + 0.012);
    // 좌우 날개 계단 난간? (단순 측면 받침)
    for (const s of [-1, 1]) B.add('carved', boxG(0.24, DAIS.topY + 0.32, 1.0), s * (DAIS.platHalfW + 0.02), (DAIS.topY + 0.32) / 2, DAIS.z1 - 0.45);
  }

  /* ── 3.10 배너 8장 (뒷벽 2 고창 · 측랑 외벽 3+3) + 막대 ── */
  function addBanner(x, y, z, w, h, ry, bend = 0.05) {
    const g = new THREE.PlaneGeometry(w, h, 6, 8);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / w + 0.5, v = p.getY(i) / h + 0.5;   // v: 0 아래 ~ 1 위
      p.setZ(i, Math.sin(v * Math.PI) * bend + Math.sin(u * Math.PI * 2) * 0.02 * (1 - v));
    }
    g.computeVertexNormals();
    B.push('banner', g, trsM(x, y, z, 0, ry, 0));
    // 막대 (금) + 양끝 구슬
    const rodL = w + 0.36;
    B.push('gold', cylG(0.028, 0.028, rodL, 8), trsM(x, y + h / 2 + 0.04, z - 0.01, 0, ry, Math.PI / 2));
    B.push('gold', sphG(0.065, 8), trsM(x + Math.cos(ry) * rodL / 2, y + h / 2 + 0.04, z - Math.sin(ry) * rodL / 2));
    B.push('gold', sphG(0.065, 8), trsM(x - Math.cos(ry) * rodL / 2, y + h / 2 + 0.04, z + Math.sin(ry) * rodL / 2));
    stats.banners += 1;
  }
  // 뒷벽 — 중앙 대창과 좌우 측창 사이 슬롯의 큰 배너 2장 (시안처럼 창 좌우를 프레임)
  addBanner(-2.52, 10.15, L.zBack + 0.10, 1.40, 4.30, 0);
  addBanner(2.52, 10.15, L.zBack + 0.10, 1.40, 4.30, 0);
  // 열주 배너 — 단상과 가까운 두 쌍의 기둥 네이브 쪽 면(중앙을 향함)
  for (const side of [-1, 1]) {
    const ry = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    for (const z of [-8.5, -2.0]) addBanner(side * (L.naveHalf - 0.70), 6.55, z, 1.15, 3.30, ry, 0.03);
  }
  // 측랑 외벽 배너 — 카메라 앞쪽으로 보이게
  for (const side of [-1, 1]) {
    const rx = side < 0 ? Math.PI / 2 : -Math.PI / 2;   // 벽면 법선(네이브 쪽) 향함
    const bx = side * (L.aisleOuterX - 0.12);
    addBanner(bx, 8.25, 0.4, 1.60, 4.20, rx);
    addBanner(bx, 8.25, -9.6, 1.60, 4.20, rx);
  }

  /* ── 3.11 벽부 횃불/스콘스 (뒷벽 2 · 마지막 열주 2 · 측랑 외벽 6) ── */
  const glowPoints = { big: [], small: [] };
  function addSconce(x, y, z, ry, scale = 1) {
    // ry: 벽면 법선 방향(토치가 뻗는 방향) — 로컬 +Z 가 바깥
    const M = trsM(x, y, z, 0, ry, 0);
    const P = (key, geo, lx, ly, lz, rx = 0, ryy = 0, rz = 0) => {
      const m = trsM(lx * scale, ly * scale, lz * scale, rx, ryy, rz, scale, scale, scale);
      B.push(key, geo, M.clone().multiply(m));
    };
    P('iron', boxG(0.12, 0.55, 0.05), 0, -0.12, 0.03);
    P('iron', boxG(0.07, 0.07, 0.30), 0, -0.05, 0.17);
    P('iron', cylG(0.13, 0.05, 0.16, 8), 0, 0.08, 0.30);
    P('gold', new THREE.TorusGeometry(0.13, 0.022, 5, 12), 0, 0.16, 0.30, Math.PI / 2, 0, 0);
    // 불꽃 크로스 쿼드
    for (const a of [0, Math.PI / 2]) {
      const fg = new THREE.PlaneGeometry(0.30, 0.56);
      const fm = M.clone().multiply(trsM(0, 0.42, 0.30, 0, a, 0, scale, scale, scale));
      B.push('flame', fg, fm);
    }
    // v3 — 벽면 주황빛 광원 풀: 스콘스 뒤 벽에 부드러운 가산 글로우 쿼드 (원근·벽 법선 정합)
    B.push('sconceGlow', new THREE.PlaneGeometry(2.35 * scale, 2.35 * scale), M.clone().multiply(trsM(0, 0.10, 0.016)));
    stats.sconceGlowPools += 1;
    const wp = new THREE.Vector3(0, 0.44, 0.32).applyMatrix4(M);
    glowPoints.small.push([wp.x, wp.y, wp.z]);
    stats.sconces += 1;
  }
  addSconce(-3.0, 4.3, L.zBack + 0.06, 0);
  addSconce(3.0, 4.3, L.zBack + 0.06, 0);
  addSconce(-(L.naveHalf - 0.68), 4.5, -8.5, -Math.PI / 2, 1.05);
  addSconce(L.naveHalf - 0.68, 4.5, -8.5, Math.PI / 2, 1.05);
  for (const side of [-1, 1]) {
    const wallX = side * (L.aisleOuterX - 0.08);
    const ry = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    for (const z of [-12.6, 4.0, 12.2]) addSconce(wallX, 4.4, z, ry, 0.95);
  }

  /* ── 3.12 (v3) 바닥 단독 방패 제거 — 왕실 방패 2면은 3.7a 뒷벽 아치 벽감 안 3D 벽부 거치로 이동 ── */

  /* ── 3.13 광원 FX: 창 광선 빔 1메시 · 바닥 햇살 패치 1메시 (병합 → 각 1 드로우콜) ── */
  const shaftMat = new THREE.MeshBasicMaterial({ name: 'throne_shaft', map: texBeam, color: 0xfff3dc, transparent: true, opacity: 0.072, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: true });
  const patchMat = new THREE.MeshBasicMaterial({ name: 'throne_sunpatch', map: texPatch, color: 0xffecc2, transparent: true, opacity: 0.105, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: true });
  {
    // 창(뒷벽)에서 단상 방향으로 내리쬐는 soft 엣지 광선 빔 — 창당 2~3줄, 십자 2장 쿼드 = 1 메시
    const pos = [], uv = [];
    const dir = new THREE.Vector3(0.288, -0.750, 0.596);
    for (const [cx, cy, w] of [[0.0, 7.8, 1.25], [-0.66, 7.3, 0.95], [0.66, 7.3, 0.95], [-4.42, 7.25, 0.90], [4.42, 7.25, 0.90]]) {
      const T = new THREE.Vector3(cx, cy, L.zBack + 0.35);
      const LEN = cy / 0.750;
      const B = T.clone().addScaledVector(dir, LEN);
      const axis = dir.clone().normalize();
      const perpA = new THREE.Vector3().crossVectors(axis, new THREE.Vector3(0, 0, 1)).normalize();
      const perpB = new THREE.Vector3().crossVectors(axis, perpA).normalize();
      for (const pv of [perpA, perpB]) {
        const c1 = T.clone().addScaledVector(pv, w / 2), c2 = T.clone().addScaledVector(pv, -w / 2);
        const c3 = B.clone().addScaledVector(pv, -w * 0.64), c4 = B.clone().addScaledVector(pv, w * 0.64);
        for (const v of [c1, c2, c3, c1, c3, c4]) pos.push(v.x, v.y, v.z);
        uv.push(0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const beamMesh = new THREE.Mesh(g, shaftMat); beamMesh.name = 'ThroneSunShafts'; beamMesh.renderOrder = 4; beamMesh.frustumCulled = false;
    group.add(beamMesh); dyn.beams.push(beamMesh);
  }
  {
    // 바닥 햇살 패치 (평면 8장 → 1 메시)
    const patches = [
      { x: 3.25, z: -11.0, w: 2.4, d: 4.4, ry: 0.32 },
      { x: -3.9, z: -11.6, w: 2.0, d: 3.8, ry: 0.32 },
      { x: 8.4, z: -10.2, w: 2.0, d: 4.6, ry: 0.32 },
      { x: -8.2, z: -12.4, w: 1.8, d: 4.4, ry: 0.32 },
      { x: 3.3, z: -2.0, w: 2.1, d: 4.2, ry: 0.32 },
      { x: -6.6, z: 3.8, w: 1.9, d: 4.0, ry: 0.32 },
      { x: 7.6, z: 5.0, w: 1.9, d: 4.0, ry: 0.32 },
      { x: -3.3, z: 9.4, w: 2.1, d: 4.2, ry: 0.32 }
    ];
    const list = [];
    for (const p of patches) {
      const g = new THREE.PlaneGeometry(p.w, p.d);
      const onDais = p.z < DAIS.z1 ? DAIS.topY + 0.03 : (p.z < STEP_FRONT_Z ? 0.2 : 0.045);
      g.applyMatrix4(trsM(p.x, onDais, p.z, -Math.PI / 2, p.ry, 0));
      list.push(g.toNonIndexed());
    }
    const merged = mergeGeometries(list, false);
    const patchMesh = new THREE.Mesh(merged, patchMat); patchMesh.name = 'ThroneSunPatches'; patchMesh.renderOrder = 3; patchMesh.frustumCulled = false;
    group.add(patchMesh);
  }
  {
    // v3 — 스테인드글라스 컬러 빛 반사 패치 (사파이어·루비·앰버) · 1 메시 · 가산 발광 · 과노출 0
    const stainedMat = new THREE.MeshBasicMaterial({ name: 'throne_glass_reflection', map: texGlassPatch, color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: true });
    const list = [];
    const defs = [
      { x: 2.95, z: -10.3, w: 2.5, d: 4.7, ry: 0.34 }, { x: -2.7, z: -11.1, w: 2.1, d: 4.3, ry: 0.34 },
      { x: 7.6, z: -9.9, w: 1.8, d: 4.2, ry: 0.34 }, { x: -7.2, z: -11.5, w: 1.7, d: 4.0, ry: 0.34 },
      { x: 3.2, z: -1.2, w: 2.0, d: 4.0, ry: 0.34 }, { x: -5.7, z: 4.4, w: 1.8, d: 3.8, ry: 0.34 }, { x: 6.2, z: 5.8, w: 1.7, d: 3.8, ry: 0.34 }
    ];
    for (const p of defs) {
      const g = new THREE.PlaneGeometry(p.w, p.d);
      g.applyMatrix4(trsM(p.x, 0.052, p.z, -Math.PI / 2, p.ry, 0));
      list.push(g.toNonIndexed());
    }
    const merged = mergeGeometries(list, false);
    const sm = new THREE.Mesh(merged, stainedMat); sm.name = 'ThroneStainedReflections'; sm.renderOrder = 3; sm.frustumCulled = false;
    group.add(sm);
    stats.rainbowPatches = defs.length;
  }

  /* ── 3.13b 간접 AO 그라데이션 데칼 — 열주·벽 발치 · 볼트 스프링잉 · 측랑 천장 · 단상 계단 모서리 (1메시 · 1드로우콜) ── */
  const aoTex = makeAOTexture(); ownedTextures.push(aoTex);
  const aoMat = new THREE.MeshBasicMaterial({ name: 'throne_ao_decal', map: aoTex, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide, toneMapped: true });
  {
    const apos = [], auv = [];
    // 아틀라스 타일 UV 범위 [u0,u1,v0,v1] · lv=0 이 진한 끝
    const TILE = { radial: [0.0, 0.5, 0.5, 1.0], vBot: [0.5, 1.0, 0.5, 1.0], hEdge: [0.0, 0.5, 0.0, 0.5], vTop: [0.5, 1.0, 0.0, 0.5] };
    const PAD = 0.014;
    const put = (tile, q, uv) => {
      const [u0, u1, v0, v1] = TILE[tile];
      const map = ([lu, lv]) => [u0 + PAD + (u1 - u0 - 2 * PAD) * lu, v0 + PAD + (v1 - v0 - 2 * PAD) * lv];
      const m = uv.map(map);
      apos.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
      auv.push(...m[0], ...m[1], ...m[2], ...m[0], ...m[2], ...m[3]);
    };
    // 바닥 방사형 접지 블롭 (cx,cz 중심 · half 반폭)
    const blob = (cx, cz, half, y) => put('radial', [[cx - half, y, cz + half], [cx + half, y, cz + half], [cx + half, y, cz - half], [cx - half, y, cz - half]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    // 벽면(X 고정 · ZY 평면): darkTop=false → 바닥이 진함 · true → 위가 진함
    const wallZ = (x, z0, z1, y0, y1, darkTop = false) => put(darkTop ? 'vTop' : 'vBot',
      [[x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]],
      darkTop ? [[0, 1], [1, 1], [1, 0], [0, 0]] : [[0, 0], [1, 0], [1, 1], [0, 1]]);
    // 벽면(Z 고정 · XY 평면)
    const wallX = (z, x0, x1, y0, y1, darkTop = false) => put(darkTop ? 'vTop' : 'vBot',
      [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]],
      darkTop ? [[0, 1], [1, 1], [1, 0], [0, 0]] : [[0, 0], [1, 0], [1, 1], [0, 1]]);
    // 수평 스트립 — lv=0 이 z=z0 쪽(또는 x=x0 쪽) 진한 끝
    const stripX = (x0, x1, z0, z1, y, tile = 'vBot') => put(tile, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    const stripZ = (x0, x1, z0, z1, y, tile = 'vBot') => put(tile, [[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]], [[0, 0], [1, 0], [1, 1], [0, 1]]);

    /* ① 열주 발치 접지 (10기) */
    for (const side of [-1, 1]) for (const z of L.colZ) blob(side * L.naveHalf, z, 3.05, 0.026);
    /* ② 벽-바닥 접지 — 측랑 외벽 · 뒷벽 · 입구벽 · 아케이드 벽(뒷구간·교각) · 벽 상단(천장 밑) */
    for (const side of [-1, 1]) {
      wallZ(side * (L.aisleOuterX - 0.045), L.zBack, L.zFront, 0, 3.1);
      wallZ(side * (L.aisleOuterX - 0.045), L.zBack, L.zFront, 7.6, L.aisleCeil, true);   // 측랑 천장 밑
      wallZ(side * (L.wallIn - 0.035), L.zBack, -14.55, 0, 3.1);
      const piers = [[-8.95, -8.05], [-2.45, -1.55], [4.05, 4.95], [10.55, 11.45], [17.05, L.zFront]];
      for (const [pz0, pz1] of piers) wallZ(side * (L.wallIn - 0.035), pz0, pz1, 0, 3.1);
      wallZ(side * (L.wallIn - 0.035), L.zBack, -14.55, 8.8, L.wallTop, true);
    }
    wallX(L.zBack + 0.045, -L.aisleOuterX, L.aisleOuterX, 0, 3.1);
    wallX(L.zBack + 0.045, -L.aisleOuterX, L.aisleOuterX, 8.8, L.wallTop, true);
    wallX(L.zFront - 0.045, -L.aisleOuterX, L.aisleOuterX, 0, 3.1);
    wallX(L.zFront - 0.045, -L.aisleOuterX, L.aisleOuterX, 8.8, L.wallTop, true);
    /* ③ 볼트 스프링잉 — 볼트 곡면 양끝(벽과 닿는 곳)에서 정점으로 사라지는 AO */
    {
      const NX = 14, yOf = (x) => L.wallTop + (L.vaultApex - L.wallTop) * (1 - Math.pow(Math.abs(x) / L.wallIn, 1.7));
      for (let i = 0; i < NX; i++) {
        const xa = -L.wallIn + 2 * L.wallIn * i / NX, xb = -L.wallIn + 2 * L.wallIn * (i + 1) / NX;
        const ya = yOf(xa) - 0.05, yb = yOf(xb) - 0.05;
        put('hEdge', [[xa, ya, L.zBack], [xb, yb, L.zBack], [xb, yb, L.zFront], [xa, ya, L.zFront]],
          [[i / NX, 0], [(i + 1) / NX, 0], [(i + 1) / NX, 1], [i / NX, 1]]);
      }
    }
    /* ④ 측랑 천장 — 양쪽 벽에 닿는 곳이 어두움 */
    for (const side of [-1, 1]) {
      const x0 = Math.min(side * L.wallIn, side * L.aisleOuterX), x1 = Math.max(side * L.wallIn, side * L.aisleOuterX);
      stripZ(x0, x1, L.zBack, L.zFront, L.aisleCeil - 0.02, 'hEdge');
    }
    /* ⑤ 단상 계단 모서리 · 플랫폼 가장자리 · 단상 위 소품 접지 */
    {
      const yFloorAO = L.floorY + 0.022;
      stripX(-DAIS.stepHalfW, DAIS.stepHalfW, STEP_FRONT_Z, STEP_FRONT_Z + 1.15, yFloorAO);   // 계단 앞 바닥
      for (let s = 0; s < DAIS.stepCount; s++) {
        const zLow = STEP_FRONT_Z - s * DAIS.stepRun;   // s=0 → −13.64
        const yLo = s * DAIS.stepRise, yHi = (s + 1) * DAIS.stepRise;
        wallX(zLow + 0.012, -DAIS.stepHalfW, DAIS.stepHalfW, yLo, yHi);                       // 디딤면(라이저) 아래가 진함
        const zNext = zLow - DAIS.stepRun;
        stripX(-DAIS.stepHalfW, DAIS.stepHalfW, zNext, zNext + 0.30, yHi + 0.012);            // 다음 단 발치 트레드 그림자
      }
      const yTopAO = DAIS.topY + 0.012;
      stripX(-DAIS.platHalfW, DAIS.platHalfW, DAIS.z1, DAIS.z1 - 0.30, yTopAO);               // 플랫폼 앞 모서리
      stripX(-DAIS.platHalfW, DAIS.platHalfW, DAIS.z0, DAIS.z0 + 0.45, yTopAO);               // 뒷벽 접지
      blob(L.throne.x, L.throne.z, 2.05, yTopAO + 0.006);
      blob(L.princess.x, L.princess.z, 1.15, yTopAO + 0.008);
      for (const gd of L.guards) blob(gd.x, gd.z, 0.95, yTopAO + 0.010);
      blob(L.crest.x, L.crest.z, 1.05, yTopAO + 0.008);
    }
    const aoGeo = new THREE.BufferGeometry();
    aoGeo.setAttribute('position', new THREE.Float32BufferAttribute(apos, 3));
    aoGeo.setAttribute('uv', new THREE.Float32BufferAttribute(auv, 2));
    const aoMesh = new THREE.Mesh(aoGeo, aoMat); aoMesh.name = 'ThroneAO'; aoMesh.renderOrder = 1; aoMesh.frustumCulled = false;
    group.add(aoMesh);
    stats.tris += apos.length / 9; stats.perKey.ao = Math.round(apos.length / 9); stats.aoQuads = apos.length / 18;
  }

  /* ── 3.14 정적 배치 머지 (재질별 1 드로우콜) ── */
  const hall = B.finalize(mats, {
    shadowKeys: {
      wall: { cast: true, receive: true }, vault: { cast: false, receive: true }, carved: { cast: true, receive: true }, gold: { cast: true, receive: true },
      iron: { cast: true, receive: true }, velvet: { cast: true, receive: true }, banner: { cast: false, receive: false },
      coal: { cast: false, receive: false }, wood: { cast: true, receive: true }, glass: { cast: false, receive: false },
      flame: { cast: false, receive: false }, detail: { cast: false, receive: true }, recess: { cast: false, receive: true },
      inlay: { cast: false, receive: true }, panel: { cast: false, receive: true }, sconceGlow: { cast: false, receive: false }, glassGlow: { cast: false, receive: false }
    }
  });
  group.add(hall);
  stats.tris += hall.userData.tris; Object.assign(stats.perKey, hall.userData.perKey);
  // glass · banner · flame 은 라이트 FX 로 그림자 받지 않게
  hall.traverse((o) => { if (o.isMesh && (o.name.endsWith(':glass') || o.name.endsWith(':banner') || o.name.endsWith(':flame') || o.name.endsWith(':glassGlow'))) { o.renderOrder = 2; } if (o.isMesh && (o.name.endsWith(':sconceGlow') || o.name.endsWith(':inlay'))) o.renderOrder = 3; });

  /* ── 3.15 불티(잔불)·글로우 포인트(Points 1드로우콜) · 공중 먼지 ── */
  let glowBigPts = null, glowSmallPts = null, dustPts = null;
  {
    const mkPoints = (arr, size, opacity, color) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(arr.flat(), 3));
      const m = new THREE.PointsMaterial({ map: texGlow, color, size, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
      const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 5;
      return p;
    };
    glowSmallPts = mkPoints(glowPoints.small.filter(Boolean), 1.5, 0.55, 0xffb45e);
    group.add(glowSmallPts); dyn.glowMats.push(glowSmallPts.material);
    // 공중 먼지 (빛줄기 근처 140개)
    const n = 140, arr = new Float32Array(n * 3); const base = [];
    for (let i = 0; i < n; i++) {
      const x = -5 + 12 * hash2i(i, 7, 91), y = 0.8 + 9.5 * hash2i(i, 13, 37), z = -20 + 26 * hash2i(i, 19, 53);
      arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z; base.push([x, y, z, hash2i(i, 3, 71) * 6.28, 0.15 + 0.3 * hash2i(i, 5, 23)]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const m = new THREE.PointsMaterial({ map: texGlow, color: 0xfff0cc, size: 0.075, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    dustPts = new THREE.Points(g, m); dustPts.frustumCulled = false; dustPts.renderOrder = 5; group.add(dustPts);
    dyn.dust = dustPts; dyn.dustBase = base;
  }

  /* ── 3.16 조명 ── */
  const hemi = new THREE.HemisphereLight(0xf2ecdf, 0xb9b2a4, 0.44); group.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe4b4, 2.52);
  sun.position.set(...L.sun.pos); sun.target.position.set(...L.sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 4; sun.shadow.camera.far = 96;
  sun.shadow.camera.left = -27; sun.shadow.camera.right = 27; sun.shadow.camera.top = 33; sun.shadow.camera.bottom = -29;
  sun.shadow.bias = -0.0009; sun.shadow.normalBias = 0.075; sun.shadow.radius = 3;
  group.add(sun); group.add(sun.target);
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.22); fill.position.set(9, 14, 20); fill.target.position.set(0, 2, -8);
  group.add(fill); group.add(fill.target);
  // 화로 포인트라이트 (GLB 배치 후 위치 확정)
  const brazierLights = [];
  for (const b of L.braziers) {
    const pl = new THREE.PointLight(0xff9a44, 44, 16, 2.0);
    pl.position.set(b.x, 3.5, b.z + 0.15);
    group.add(pl); brazierLights.push({ light: pl, base: 44, phase: b.x * 0.7 + b.z, speed: 7.3 });
  }
  // v3 — 뒷벽 스콘스의 주황빛 벽면 풀은 3.11 의 가산 글로우 쿼드(sconceGlow)로 처리
  //      (벽 0.8m 앞 포인트라이트는 확산광이 과노출을 만들어 제거 — 과노출 0)
  dyn.lights = brazierLights;

  /* ── 3.17 보유 .glb 로드·배치 (왕좌 · 화로 2 · 근위 2 · 왕실 인장함) ── */
  const GLB = {
    throne: './assets/models/batch24/b24-arden-royal-throne-sf3d.glb',
    brazier: './assets/models/batch24/b24-arden-brazier-tall-sf3d.glb',
    guard: './assets/models/batch16/b16-npc-castle-guard-sf3d.glb',
    crest: './assets/models/batch24/b24-arden-royal-crest-seal-sf3d.glb'
  };
  const GLB_CAP = { default: 512, throne: 512 };   // 텍스처 상한 (VRAM ≤50MB)
  const glbStats = { loaded: {}, failed: {}, texDownscaled: 0, capMB: 0 };

  function capTexture(tex, maxSize) {
    try {
      if (!tex || !tex.image) return tex;
      const im = tex.image; const w = im.width || 0, h = im.height || 0;
      if (!w || !h || (w <= maxSize && h <= maxSize)) return tex;
      const s = Math.min(1, maxSize / Math.max(w, h));
      const cw = Math.max(1, Math.round(w * s)), ch = Math.max(1, Math.round(h * s));
      const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
      const cx = cv.getContext('2d'); cx.drawImage(im, 0, 0, cw, ch);
      tex.image = cv; tex.needsUpdate = true;
      tex.userData = tex.userData || {}; tex.userData.cappedFrom = [w, h]; tex.userData.cappedTo = [cw, ch];
      glbStats.texDownscaled += 1;
      return tex;
    } catch (e) { return tex; }
  }
  function capSceneTextures(root, maxSize) {
    const seen = new Set();
    root.traverse((o) => {
      if (!o.isMesh) return;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of list) {
        if (!m) continue;
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap']) {
          const tex = m[k]; if (!tex || seen.has(tex.uuid)) continue; seen.add(tex.uuid);
          const before = tex.userData && tex.userData.cappedFrom ? 1 : 0;
          capTexture(tex, maxSize);
          if (!before && tex.userData && tex.userData.cappedFrom) {
            glbStats.capMB += (tex.userData.cappedTo[0] * tex.userData.cappedTo[1] * 4 * 1.3333) / 1048576;
          }
        }
      }
    });
  }
  /* v3 — 왕좌 GLB 단일 재질(금속 0.85 · 거칠기 0.26)을 픽셀 단위로 분리:
     진홍 벨벳(붉은 채도 높은 픽셀)은 roughness 0.95 · metalness 0.02 매트 벨벳, 금장/목재는 0.33 / 0.86 유지. */
  function applyThroneMatte(root) {
    const info = { velvetRoughness: 0.95, velvetMetalness: 0.02, goldRoughness: 0.33, goldMetalness: 0.86, coverage: 0, textures: 0 };
    root.traverse((o) => {
      if (!o.isMesh) return;
      const ml = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ml) {
        if (!m || m.userData.throneMatteApplied || !m.map || !m.map.image) continue;
        try {
          const img = m.map.image; const W = Math.min(512, img.width || 512), H = Math.min(512, img.height || 512);
          // ① roughness/metalness 맵 캔버스
          const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0, W, H);
          const src = cx.getImageData(0, 0, W, H), d = src.data;
          const out = cx.createImageData(W, H), od = out.data;
          // ② baseColor 재채색 캔버스 — SF3D 베이크에 박힌 분홍빛 광택 하이라이트를 죽이고 진홍 벨벳 결로 정리
          const cvc = document.createElement('canvas'); cvc.width = W; cvc.height = H; const cxc = cvc.getContext('2d'); cxc.drawImage(img, 0, 0, W, H);
          const colImg = cxc.getImageData(0, 0, W, H), cd = colImg.data; let redPx = 0;
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const i = (y * W + x) * 4;
            const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
            const redness = (r - Math.max(g, b)) / (r + 0.001);          // 진홍: 0.65~0.85 · 금/목재: 0.15~0.38
            const mask = clamp01((redness - 0.44) / 0.16) * clamp01((r - 0.10) / 0.12);
            if (mask > 0.5) redPx += 1;
            const rough = 0.33 + (0.95 - 0.33) * mask;
            const metal = 0.86 + (0.02 - 0.86) * mask;
            od[i] = 255; od[i + 1] = c8(rough); od[i + 2] = c8(metal); od[i + 3] = 255;
            if (mask > 0.01) {
              const lum = 0.55 * r + 0.32 * g + 0.13 * b;
              const weave = 1 + 0.032 * Math.sin((x + y) * 2.1) + 0.015 * Math.sin(x * 3.7 - y * 2.3);
              const nr = Math.min(0.70, (0.30 + 0.52 * lum) * weave), ng = Math.min(0.135, (0.028 + 0.085 * lum) * weave), nb = Math.min(0.155, (0.038 + 0.100 * lum) * weave);
              cd[i] = c8(r + (nr - r) * mask); cd[i + 1] = c8(g + (ng - g) * mask); cd[i + 2] = c8(b + (nb - b) * mask);
            }
          }
          cx.putImageData(out, 0, 0); cxc.putImageData(colImg, 0, 0);
          const tex = new THREE.CanvasTexture(cv); tex.name = 'throne_velvet_matte_rm';
          tex.colorSpace = THREE.NoColorSpace; tex.wrapS = m.map.wrapS; tex.wrapT = m.map.wrapT; tex.flipY = m.map.flipY; tex.needsUpdate = true;
          const colTex = new THREE.CanvasTexture(cvc); colTex.name = 'throne_velvet_crimson_map';
          colTex.colorSpace = THREE.SRGBColorSpace; colTex.wrapS = m.map.wrapS; colTex.wrapT = m.map.wrapT; colTex.flipY = m.map.flipY; colTex.anisotropy = m.map.anisotropy || 4; colTex.needsUpdate = true;
          ownedTextures.push(tex, colTex);
          m.map = colTex; m.roughnessMap = tex; m.metalnessMap = tex; m.roughness = 1.0; m.metalness = 1.0; m.envMapIntensity = 0.60; m.needsUpdate = true;
          m.userData.throneMatteApplied = true; m.userData.throneMatte = info;
          info.coverage = +((redPx / (W * H)) * 100).toFixed(1); info.textures += 1; info.recolor = true;
        } catch (e) { /* 캔버스 실패 시 기본 재질 유지 */ }
      }
    });
    return info;
  }
  function normalizeProp(srcScene, { height, castShadow = false, receiveShadow = true, tone = null, xz = 1 }) {
    const obj = srcScene.clone(true);
    obj.rotation.y = Math.PI;      // SF3D 정면(−Z) → 게임 +Z 정면
    obj.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(obj); const size = bb.getSize(new THREE.Vector3());
    const s = height ? height / size.y : 1;
    obj.scale.multiplyScalar(s); if (xz !== 1) { obj.scale.x *= xz; obj.scale.z *= xz; }
    obj.updateMatrixWorld(true);
    bb.setFromObject(obj); const c = bb.getCenter(new THREE.Vector3());
    // 정규화 오프셋: X·Z 중심을 원점에, 최저점(min.y)을 y=0 에 — 배치 시 이 오프셋을 반드시 더해야 발이 바닥에 닿는다
    obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= bb.min.y;
    obj.updateMatrixWorld(true);
    bb.setFromObject(obj); const sz = bb.getSize(new THREE.Vector3());
    const off = [obj.position.x, obj.position.y, obj.position.z];
    obj.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = castShadow; o.receiveShadow = receiveShadow;
      const ml = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ml) {
        if (!m) continue; m.envMapIntensity = 0.55;
        if (tone === 'silver') { m.color.setRGB(1.16, 1.24, 1.38); m.metalness = Math.min(0.5, (m.metalness || 0) * 0.55); m.roughness = Math.min(0.85, (m.roughness || 0.5) * 1.15 + 0.12); m.envMapIntensity = 0.8; }
        else if (tone === 'slight') { m.color.setRGB(1.12, 1.10, 1.05); m.metalness = Math.min(0.85, (m.metalness || 0) * 0.8); m.envMapIntensity = 0.75; }
      }
      if (o.frustumCulled === false) o.frustumCulled = true;
    });
    return { obj, size: sz, center: c, scale: s, off };
  }
  // 배치 헬퍼 — surfaceY + 정규화 오프셋(off[1]=−bb.min.y) 을 더해 최저점이 정확히 surfaceY 에 닿는다 (v2 파묻힘 수정)
  function placeProp(p, x, surfaceY, z) { p.obj.position.set(x + p.off[0], surfaceY + p.off[1], z + p.off[2]); p.obj.updateMatrixWorld(true); return p; }
  // 프록시 그림자 (고삼각형 GLB 는 그림자 패스에서 제외하고 저폴리 프록시만 캐스팅)
  const proxyGeos = [];
  function addShadowProxy(cx, cy, cz, sx, sy, sz, ry = 0) {
    const g = boxG(sx, sy, sz); g.applyMatrix4(trsM(cx, cy, cz, 0, ry, 0)); proxyGeos.push(g);
  }
  function countGlbTris(root) {
    let t = 0; root.traverse((o) => { if (o.isMesh && o.geometry) { const g = o.geometry; t += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
    return Math.round(t);
  }

  const flushProxy = () => {
    if (!proxyGeos.length) return;
    const merged = mergeGeometries(proxyGeos.map((g) => (g.index ? g.toNonIndexed() : g)), false);
    const mat = new THREE.MeshBasicMaterial({ name: 'throne_shadow_proxy', colorWrite: false, depthWrite: false });
    const mesh = new THREE.Mesh(merged, mat); mesh.castShadow = true; mesh.receiveShadow = false; mesh.name = 'ThroneShadowProxy';
    mesh.frustumCulled = false; group.add(mesh);
    stats.tris += merged.attributes.position.count / 3;
    stats.perKey.shadowProxy = Math.round(merged.attributes.position.count / 3);
  };

  const propsGroup = new THREE.Group(); propsGroup.name = 'ThronePropsGLB'; group.add(propsGroup);

  async function loadProps(onProgress = () => {}) {
    const loader = new GLTFLoader();
    const keys = Object.keys(GLB);
    let done = 0;
    const res = {};
    await Promise.all(keys.map(async (k) => {
      try {
        const gltf = await loader.loadAsync(GLB[k]);
        glbStats.loaded[k] = true;
        res[k] = gltf.scene;
      } catch (e) {
        glbStats.failed[k] = String(e && e.message || e).slice(0, 160);
      }
      done += 1; try { onProgress(done / keys.length); } catch (e) { /* noop */ }
    }));

    /* ① 왕좌 (b24-arden-royal-throne-sf3d) — x=0 정중앙 · rotY=0 정면 수직 · 높이 2.28m · 매트 벨벳 */
    if (res.throne) {
      capSceneTextures(res.throne, GLB_CAP.throne);
      const p = normalizeProp(res.throne, { height: L.throne.height, tone: 'slight', xz: L.throne.xz });
      const matte = applyThroneMatte(p.obj);
      // 정렬 앵커(회전 0) 안에 GLB 정면(+Z) 배치 — 위치·회전을 정확히 x=0, rotY=0 으로 고정
      const anchor = new THREE.Group(); anchor.name = 'ThroneAnchor';
      anchor.position.set(L.throne.x, DAIS.topY, L.throne.z); anchor.rotation.set(0, L.throne.rotY, 0);
      p.obj.position.set(p.off[0], p.off[1], p.off[2]); p.obj.updateMatrixWorld(true);
      anchor.add(p.obj); anchor.updateMatrixWorld(true);
      propsGroup.add(anchor);
      const tbb = new THREE.Box3().setFromObject(anchor); const tsz = tbb.getSize(new THREE.Vector3());
      stats.thronePlacement = { x: L.throne.x, z: L.throne.z, rotY: L.throne.rotY, anchorRotY: +anchor.rotation.y.toFixed(4),
        height: +tsz.y.toFixed(3), width: +tsz.x.toFixed(3), depth: +tsz.z.toFixed(3), centerX: +((tbb.min.x + tbb.max.x) / 2).toFixed(4),
        velvetRoughness: matte.velvetRoughness, velvetMetalness: matte.velvetMetalness, velvetCoverage: matte.coverage, matteTextures: matte.textures };
      addShadowProxy(L.throne.x, DAIS.topY + L.throne.height * 0.5, L.throne.z, 1.28, L.throne.height, 1.02);
      groundChecks.push({ id: 'throne', label: '왕좌 (b24-arden-royal-throne · 2.28m · 매트 벨벳)', surfaceY: DAIS.topY, obj: p.obj });
      stats.glbs += 1; stats.glbTris += countGlbTris(p.obj);
    }
    /* ② 화로 2기 (b24-arden-brazier-tall-sf3d) + 절차 불꽃·장작·포인트라이트 */
    if (res.brazier) {
      capSceneTextures(res.brazier, GLB_CAP.default);
      const BH = 2.32;
      const fb = new Batch('ThroneBrazierFx');
      for (const b of L.braziers) {
        const p = normalizeProp(res.brazier, { height: BH, tone: 'slight' });
        p.obj.rotation.y = Math.PI + (b.x > 0 ? 0.5 : -0.45);
        placeProp(p, b.x, 0, b.z);
        propsGroup.add(p.obj);
        addShadowProxy(b.x, BH * 0.5, b.z, 0.95, BH, 0.95);
        groundChecks.push({ id: 'brazier-' + (b.x < 0 ? 'L' : 'R'), label: '화로 ' + (b.x < 0 ? '좌' : '우') + ' (b24-arden-brazier-tall)', surfaceY: 0, obj: p.obj });
        stats.glbs += 1; stats.glbTris += countGlbTris(p.obj);
        stats.braziers += 1;
        // 숯 · 불꽃 크로스 쿼드 · 글로우
        const topY = BH - 0.36;
        for (const [a, w, h, oy, ox, oz] of [[0, 1.30, 1.42, 0.56, 0, 0], [Math.PI / 2, 1.30, 1.42, 0.56, 0, 0], [0.7, 0.74, 0.98, 0.38, 0.16, 0.10], [1.9, 0.74, 1.02, 0.40, -0.15, -0.09]]) {
          const fg = new THREE.PlaneGeometry(w, h);
          fb.push('flame', fg, trsM(b.x + ox, topY + oy, b.z + oz, 0, a, 0));
        }
        glowPoints.big.push([b.x, topY + 0.55, b.z]);
      }
      const fx = fb.finalize({ flame: mats.flame }, { shadowKeys: {} });
      fx.name = 'ThroneBrazierFlames'; fx.renderOrder = 4;
      fx.traverse((o) => { o.castShadow = false; o.receiveShadow = false; });
      group.add(fx);
      stats.tris += fx.userData.tris; Object.assign(stats.perKey, { [`brazier:${k => k}`]: 0 });
      if (glowPoints.big.length) {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(glowPoints.big.flat(), 3));
        const m = new THREE.PointsMaterial({ map: texGlow, color: 0xffa650, size: 4.4, transparent: true, opacity: 0.58, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
        glowBigPts = new THREE.Points(g, m); glowBigPts.frustumCulled = false; glowBigPts.renderOrder = 5; group.add(glowBigPts); dyn.glowMats.push(m);
      }
    }
    /* ③ 왕실 근위 기사 2명 (b16-npc-castle-guard-sf3d · 창) — 단상 앞 좌·우 */
    if (res.guard) {
      capSceneTextures(res.guard, GLB_CAP.default);
      for (let i = 0; i < 2; i++) {
        const gd = L.guards[i];
        const p = normalizeProp(res.guard, { height: 1.82, tone: 'silver' });
        p.obj.rotation.y = Math.PI + (i === 0 ? 0.14 : -0.14);   // 정면(+Z)에서 살짝 중앙(공주)으로 모은 자세
        placeProp(p, gd.x, DAIS.topY, gd.z);
        propsGroup.add(p.obj);
        addShadowProxy(gd.x, DAIS.topY + 0.91, gd.z, 0.78, 1.82, 0.62);
        stats.guardHeight = 1.82;
        groundChecks.push({ id: 'guard-' + (i === 0 ? 'L' : 'R'), label: '왕실 근위 기사 ' + (i === 0 ? '좌' : '우') + ' (b16-npc-castle-guard · 창 포함)', surfaceY: DAIS.topY, obj: p.obj });
        stats.glbs += 1; stats.glbTris += countGlbTris(p.obj);
        stats.guards += 1;
      }
    }
    /* ④ 왕실 문장 인장함 (b24-arden-royal-crest-seal-sf3d) — 단상 오른쪽 나무 탁자 위 */
    if (res.crest) {
      capSceneTextures(res.crest, GLB_CAP.default);
      const tx = L.crest.x, tz = L.crest.z, tableH = 0.86;
      // 탁자 (정적 배치 — 벽돌·나무 재질 재사용, 1드로우콜에 못 넣으므로 소형 그룹)
      const tB = new Batch('ThroneCrestTable');
      tB.add('wood', boxG(1.0, 0.10, 0.74), tx, DAIS.topY + tableH - 0.05, tz);
      for (const sx of [-0.42, 0.42]) for (const sz of [-0.29, 0.29]) tB.add('wood', boxG(0.09, tableH - 0.10, 0.09), tx + sx, DAIS.topY + (tableH - 0.10) / 2, tz + sz);
      tB.add('velvet', boxG(1.04, 0.03, 0.78), tx, DAIS.topY + tableH + 0.015, tz);
      tB.add('gold', boxG(1.06, 0.025, 0.80), tx, DAIS.topY + tableH - 0.02, tz);
      const tbl = tB.finalize({ wood: mats.wood, velvet: mats.velvet, gold: mats.gold }, { shadowKeys: { wood: { cast: true, receive: true }, velvet: { cast: false, receive: true }, gold: { cast: false, receive: true } } });
      group.add(tbl); stats.tris += tbl.userData.tris;
      groundChecks.push({ id: 'crest-table', label: '인장함 탁자', surfaceY: DAIS.topY, obj: tbl });
      const p = normalizeProp(res.crest, { height: 0.52, tone: 'slight' });
      p.obj.rotation.y = Math.PI - 0.35;
      placeProp(p, tx, DAIS.topY + tableH + 0.03, tz);
      propsGroup.add(p.obj);
      addShadowProxy(tx, DAIS.topY + tableH + 0.26, tz, 0.72, 0.52, 0.55);
      groundChecks.push({ id: 'crest', label: '왕실 문장 인장함 (b24-arden-royal-crest-seal)', surfaceY: DAIS.topY + tableH + 0.03, obj: p.obj });
      stats.glbs += 1; stats.glbTris += countGlbTris(p.obj);
    }
    flushProxy();
    stats.glbTexDownscaled = glbStats.texDownscaled; stats.glbTexCapMB = +glbStats.capMB.toFixed(2); stats.glbTexCap = GLB_CAP.default;
    stats.glbLoaded = Object.keys(glbStats.loaded); stats.glbFailed = glbStats.failed;
  }

  /* ── 3.18 POI · 충돌 · 지면 ── */
  const pois = [
    { id: 'princess', name: '아덴의 공주', x: L.princess.x, z: L.princess.z, r: 3.45,
      lines: [
        '왕성의 알현실에 온 순례 기사를 환영하오, 아덴의 등불을 이어 온 이여.\n아버지의 문장을 지닌 그대의 명령서 — 나는 이미 검증했소.',
        '왕께서는 떠난 것이 아니라 사라지셨소.\n그 밤의 기록은 누군가 뜯어냈고, 성벽은 지금 흔들리고 있지.',
        '성을 지키는 것은 왕좌가 아니라 사람이오.\n지하수로의 봉인과 폐광산의 인장을 조사해 주시오 — 아덴의 남은 불씨는 그대의 손에 있소.'
      ] },
    { id: 'crest', name: '왕실 문장 인장함', x: L.crest.x, z: L.crest.z, r: 1.85,
      text: '왕실 봉랍이 든 상자.\n뜯긴 기록의 가장자리에도 이 문장이 남아 있었다 — 누군가 왕의 인장을 빌려 쓴 흔적이다.' },
    { id: 'brazier', name: '알현실의 화로', x: L.braziers[1].x, z: L.braziers[1].z, r: 2.0,
      text: '단상 앞을 밝히는 높은 화로.\n아덴의 등불은 왕이 사라진 밤에도 이 자리에서 꺼지지 않았다.' }
  ];
  stats.pois = pois.length;

  const circles = [];
  for (const side of [-1, 1]) for (const z of L.colZ) circles.push({ x: side * L.naveHalf, z, r: 1.08 });
  for (const gd of L.guards) circles.push({ x: gd.x, z: gd.z, r: 0.56 });
  for (const b of L.braziers) circles.push({ x: b.x, z: b.z, r: 0.78 });
  circles.push({ x: L.princess.x, z: L.princess.z, r: 0.62 });
  circles.push({ x: L.crest.x, z: L.crest.z, r: 0.72 });
  const boxes = [
    { x0: -1.30, x1: 1.30, z0: L.zBack, z1: -21.55 }   // 왕좌
  ];
  stats.colliders = circles.length + boxes.length;

  function blocked(x, z) {
    if (x < -(L.aisleOuterX - 0.72) || x > (L.aisleOuterX - 0.72)) return true;
    if (z < L.zBack + 0.85 || z > L.zFront - 0.72) return true;
    if (z < -15.05 && Math.abs(x) > L.wallIn - 0.58) return true;   // 뒷벽 구간: 아케이드 벽(측랑 없음)
    for (let i = 0; i < circles.length; i++) {
      const c = circles[i]; const dx = x - c.x, dz = z - c.z;
      if (dx * dx + dz * dz < c.r * c.r) return true;
    }
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i]; if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return true;
    }
    return false;
  }
  function groundHeight(x, z) {
    if (z <= DAIS.z1 && Math.abs(x) <= DAIS.platHalfW + 0.35) return DAIS.topY;
    if (z <= STEP_FRONT_Z && Math.abs(x) <= DAIS.stepHalfW) {
      const s = Math.max(0, Math.min(DAIS.stepCount - 1, Math.floor((STEP_FRONT_Z - z) / DAIS.stepRun)));
      return (s + 1) * DAIS.stepRise;
    }
    return L.floorY;
  }

  /* ── 3.19 업데이트 (불꽃 일렁임 · 먼지 부유 · 광선 숨쉬기 · 화로 라이트) ── */
  function update(dt) {
    timeRef.t += dt;
    const t = timeRef.t;
    // 화로 라이트 플리커
    for (const l of dyn.lights) {
      const f = 0.86 + 0.09 * Math.sin(t * l.speed + l.phase) + 0.05 * Math.sin(t * l.speed * 2.3 + l.phase * 1.7);
      l.light.intensity = l.base * f;
    }
    // 불꽃 재질 미세 맥동
    mats.flame.opacity = 0.90 + 0.07 * Math.sin(t * 11.0) + 0.03 * Math.sin(t * 17.3);
    for (const m of dyn.glowMats) if (m && m.opacity !== undefined) m.opacity = (m.userData ? m.userData.base : (m.userData = { base: m.opacity }).base) * (0.92 + 0.08 * Math.sin(t * 9.0 + 1.3));
    shaftMat.opacity = 0.066 + 0.012 * Math.sin(t * 0.55);
    // 먼지 부유
    if (dyn.dust) {
      const p = dyn.dust.geometry.attributes.position, base = dyn.dustBase;
      for (let i = 0; i < base.length; i++) {
        const b = base[i]; const s = b[4];
        p.setXYZ(i, b[0] + Math.sin(t * s + b[3]) * 0.55, b[1] + Math.sin(t * s * 0.6 + b[3] * 1.7) * 0.42, b[2] + Math.cos(t * s * 0.8 + b[3]) * 0.5);
      }
      p.needsUpdate = true;
    }
  }

  /* ── 3.19b 바닥 밀착 실측 — 모든 소품의 world bbox.min.y − surfaceY ── */
  function getGroundContact() {
    const out = [];
    for (const it of groundChecks) {
      let minY = it.fixedMinY;
      if (it.obj) { it.obj.updateMatrixWorld(true); minY = +new THREE.Box3().setFromObject(it.obj).min.y.toFixed(4); }
      out.push({ id: it.id, label: it.label, minY, surfaceY: +it.surfaceY.toFixed(3), delta: +(minY - it.surfaceY).toFixed(4) });
    }
    return out;
  }

  /* ── 3.20 반환 API ── */
  const anchors = {
    spawn: L.spawn, princess: L.princess, throne: L.throne, guards: L.guards, braziers: L.braziers, crest: L.crest,
    dais: { x: 0, z: DAIS.z1, topY: DAIS.topY }, stepFrontZ: STEP_FRONT_Z
  };
  function getStats() {
    return {
      module: stats.module, version: stats.version,
      columns: stats.columns, arches: stats.arches, banners: stats.banners, windows: stats.windows, sconces: stats.sconces,
      braziers: stats.braziers, guards: stats.guards, steps: stats.steps, pois: stats.pois, colliders: stats.colliders,
      glbs: stats.glbs, glbTris: stats.glbTris, glbLoaded: stats.glbLoaded || [], glbFailed: stats.glbFailed || {},
      tris: Math.round(stats.tris), perKey: stats.perKey, aoQuads: stats.aoQuads || 0,
      pilasters: stats.pilasters, niches: stats.niches, dadoPanels: stats.dadoPanels, wallShields: stats.wallShields,
      sconceGlowPools: stats.sconceGlowPools, floorInlay: stats.floorInlay, rainbowPatches: stats.rainbowPatches,
      thronePlacement: stats.thronePlacement || null, guardHeight: stats.guardHeight || null,
      ground: getGroundContact(),
      ashlarMeanRGB: texAshlar.meanRGB, floorMeanRGB: texFloor.meanRGB,
      floorRough: { mean: texFloor.roughMean, min: texFloor.roughMin, max: texFloor.roughMax },
      ashlarRough: { mean: texAshlar.roughMean, min: texAshlar.roughMin, max: texAshlar.roughMax },
      glassMat: { type: mats.glass.type, emissiveIntensity: mats.glass.emissiveIntensity, roughness: mats.glass.roughness, clearcoat: mats.glass.clearcoat, envMapIntensity: mats.glass.envMapIntensity },
      floorMat: { type: mats.floor.type, roughness: mats.floor.roughness, clearcoat: mats.floor.clearcoat, clearcoatRoughness: mats.floor.clearcoatRoughness, envMapIntensity: mats.floor.envMapIntensity },
      env: { hemi: hemi.intensity, sun: sun.intensity, sunPos: sun.position.toArray().map((v) => +v.toFixed(2)) },
      roof: { wallTop: L.wallTop, vaultApex: L.vaultApex, aisleCeil: L.aisleCeil },
      perf: { glbTexDownscaled: stats.glbTexDownscaled, glbTexCapMB: stats.glbTexCapMB, glbTexCap: stats.glbTexCap }
    };
  }
  function dispose() {
    group.traverse((o) => { if (o.isMesh) { if (o.geometry) o.geometry.dispose(); } });
    for (const k of Object.keys(mats)) mats[k].dispose && mats[k].dispose();
    for (const t of ownedTextures) t && t.dispose && t.dispose();
  }

  const ready = loadProps(opts.onProgress || (() => {}));

  return {
    group, ready, update, blocked, groundHeight, pois, anchors, circles, boxes, mats, sun, hemi, fill,
    getStats, getGroundContact, groundChecks, dispose, version: MODULE_VERSION, moduleId: MODULE_ID,
    get time() { return timeRef.t; }
  };
}

/* 텍스처 VRAM 추정 (씬 전체 머티리얼 순회 · 4바이트/px · 밉맵 1.33배) */
export function estimateTextureVramMB(scene) {
  const seen = new Set(); let bytes = 0; const list = [];
  scene.traverse((o) => {
    if (!o.isMesh && !o.isPoints) return;
    const ml = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ml) {
      if (!m) continue;
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap']) {
        const t = m[k]; if (!t || seen.has(t.uuid)) continue; seen.add(t.uuid);
        const im = t.image; if (!im) continue;
        const w = im.width || im.videoWidth || 0, h = im.height || im.videoHeight || 0;
        if (!w || !h) continue;
        const b = w * h * 4 * 1.3333; bytes += b; list.push({ name: t.name || '(glb)', w, h, mb: +(b / 1048576).toFixed(2) });
      }
    }
  });
  return { mb: +(bytes / 1048576).toFixed(2), count: list.length, list };
}

export default Object.freeze({ MODULE_ID, MODULE_VERSION, THRONE_LAYOUT, createArdenThroneRoom, estimateTextureVramMB });
