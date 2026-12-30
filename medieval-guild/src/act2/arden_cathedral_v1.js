/* ═════════════════════════════════════════════════════════════════════════════
   《다크 솔트 : 꺼져가는 등불의 순례》 2막 — 아덴성 대성당 (Arden Cathedral) 전용 3D 씬
   src/act2/arden_cathedral_v1.js  (2026-12-30 · 신규 격리 모듈 · act1_* / act2_arden* / act2_throne_room* 0줄 수정)

   기준 시안: downloads/arden-cathedral-2-honest-webgl.png (2안 · 다크엔진 WebGL 실구현 기준 · 알현실 3안과 동일 표준 톤)
     · 맑은 백회암 고딕 신랑 — 클러스터드 열주 5쌍 + 첨두 아케이드 아치 + 4분 리브 그로인 볼트(6 베이) + 측랑
     · 다크 오크 성당 긴 의자(신랑 좌/우 10줄 + 측랑 좌/우 8줄 = 36기 · 절차 PBR)
     · 뒤쪽 4단 단상: 석제 제단(GLb) + 빛나는 황금 성물 등불(GLB) + 양옆 5구 금 촛대 + 독서대(암보)
     · 뒷벽 원형 장미창 + 쌍둥이 스테인드글라스 랜싯창 + 측랑 창 8 + 고창(클레리스터리) 8
     · 따뜻한 대각 햇살 광선 볼륨 메쉬 · 바닥 햇살 패치 · 간접 AO 그라데이션 데칼(1메시)
     · 보유 .glb 재사용 (절차 신규 제작 0):
         석제 제단  assets/models/batch16/b16-prop-stone-altar-sf3d.glb
         황금 등불  assets/models/relics/relic-lantern-stage3-sf3d.glb
         대사제 NPC  assets/glb/merc-healer-priest.glb
         보조 화로  assets/models/batch24/b24-arden-brazier-tall-sf3d.glb (2기)
   반환 API: group · ready(Promise) · update(dt) · blocked(x,z) · groundHeight(x,z) · pois · anchors · getStats() · getGroundContact() · getObjectHeights() · dispose()
   좌표: X 좌우 · Z 깊이(입구 +Z → 제단 −Z) · Y 위. 바닥 y=0, 단상 top y=0.72.

   ── v1.2.0 (2026-12-30 · 사용자 "실내도 깃발통일" · PR #990 왕실 문장 통일 · MODULE_VERSION 1.2.0) ──
     · 깃발 신규 26기 — 알현실 v3.7 과 100% 동일한 PR #990(머지 d73446c6) 512×768 왕실 고급 문장(4분할 고딕 방패·사자/백합·
       음영 골드 왕관·등불 피니얼·월계수·'LUX IN TENEBRIS' 리본·제비꼬리 금술)을 공유 헬퍼 src/act2/arden_royal_heraldry.js?v=1 로 적용.
       뒷벽 제단 양옆 2(±3.62 · 1.30×1.95) · 신랑 열주 10(1.10×1.65 · sconce 위) · 측랑 외벽 필라스터 6(1.70×2.55) ·
       아케이드 스팬드럴(아치 위 네이브 면) 8(1.20×1.80) = 26기. 천 8×9 세그먼트(144 tris) + 정적 주름 + 금 크로스바/구슬 피니얼.
     · 실내 바람: PR #990 버텍스 셰이더 amplitude 0.16 · speed 0.55 (미세한 공기 흔들림 · 정적 주름 음영).
     · 성당 고유 요소(제단·황금 등불·십자가·장미창·쌍둥이 랜싯·스테인드글라스 19창·의자 36) 그대로 유지.
     · 성능: 공유 'banner' 머티리얼 1장(드로우콜 +1) · 텍스처 1회 생성 재사용 · VRAM +1.4MB(≤50MB 예산) · stats.bannerHeraldry.
   ── v1.1.0 (2차 리마스터 · 알현실 v3 실내 표준 적용 · 2026-12-30) ──
     · 벽면 ashlar v3 — 얇은 쿨그레이 줄눈(3~15mm) + 회반죽·대리석 결 · 장식 필라스터 20 · 다도 패널 53 · 코니스 몰딩 · 스콘스 벽면 광원 풀 16
     · 스테인드글라스 v3 — 깊은 사파이어·루비·에메랄드·앰버 보석 톤 + 두꺼운 흑철 납선 + 역광 그라데이션 + 유리 물결 · MeshPhysical clearcoat
       + 역광 헤일로 19 + 부드러운 소프트 햇살 + 바닥 스테인드글라스 컬러 빛 패치 9
     · 폴리시드 대리석 바닥 — 4.8m 타일 3×3 판 · 회색·금빛 마블 베인 · roughnessMap 0.16~0.30 · clearcoat 0.38 · 로열 다이아몬드 인레이(중앙 통로 2열 레일 + 체인 + 단상 앞 띠)
     · 실척 비율 — 영웅 1.80m · 대사제 1.75m · 석제 제단 1.22m · 황금 등불 0.84m · 다크 오크 긴 의자 0.95m · 금 촛대 1.70m
     · (HTML) 영웅 붉은 망토 벨벳/직조 PBR(직조 map·bumpMap·roughness 0.90~0.95·sheen·금/암적 트리밍) + 어깨·팔·장화 브러시드 메탈 PBR
   ═════════════════════════════════════════════════════════════════════════════ */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRoyalBannerTexture, applyRoyalBannerCloth, ROYAL_HERALDRY_VERSION } from './arden_royal_heraldry.js?v=1';

export const MODULE_ID = 'arden_cathedral_v1';
export const MODULE_VERSION = '1.3.0';

/* ── 단일 배치 기준표 (QA·충돌·앵커가 같은 표를 읽는다) ── */
export const CATHEDRAL_LAYOUT = Object.freeze({
  floorY: 0,
  naveHalf: 5.9,           // 열주 중심선 x
  wallIn: 5.6,             // 아케이드 벽 안쪽 면 x
  aisleOuterX: 10.6,       // 측랑 외벽 안쪽 면 x
  zBack: -20.5,            // 뒷벽 안쪽 면 z
  zFront: 22.0,            // 입구벽 안쪽 면 z
  wallTop: 13.6,           // 아케이드 벽 상단(= 네이브 볼트 시점)
  vaultApex: 16.8,         // 네이브 볼트 정점
  aisleCeil: 10.4,         // 측랑 천장
  colZ: Object.freeze([16.5, 9.5, 2.5, -4.5, -11.5]),   // 열주 5쌍
  colR: 0.72,
  colH: 8.6,               // 기둥 머리(아바쿠스) 상단 = 아치 시점
  springY: 8.6,
  archApexY: 11.2,
  archPairs: Object.freeze([[-11.5, -4.5], [-4.5, 2.5], [2.5, 9.5], [9.5, 16.5]]),
  dais: Object.freeze({ z0: -20.5, z1: -14.6, topY: 0.72, stepCount: 4, stepRise: 0.18, stepRun: 0.64, stepHalfW: 5.1, platHalfW: 4.8 }),
  altar: Object.freeze({ x: 0, z: -17.35, height: 1.22, xz: 1.30 }),
  lantern: Object.freeze({ x: 0, z: -17.35, height: 0.84 }),
  priest: Object.freeze({ x: -2.15, z: -15.55, standY: 0.72, height: 1.75, yaw: 0.22 }),
  candelabras: Object.freeze([{ x: -3.0, z: -17.0 }, { x: 3.0, z: -17.0 }]),
  braziers: Object.freeze([{ x: -4.55, z: -11.7 }, { x: 4.55, z: -11.7 }]),
  lectern: Object.freeze({ x: 2.45, z: -15.75 }),
  rose: Object.freeze({ cy: 10.55, r: 1.42 }),
  lancets: Object.freeze([
    { cx: -1.72, W: 1.5, sill: 4.25, springH: 2.75, H: 4.55, u0: 0.5, u1: 0.75 },
    { cx: 1.72, W: 1.5, sill: 4.25, springH: 2.75, H: 4.55, u0: 0.75, u1: 1.0 }
  ]),
  aisleWinZ: Object.freeze([13.0, 6.0, -1.0, -8.0]),
  clereWinZ: Object.freeze([13.0, 6.0, -1.0, -8.0]),
  pew: Object.freeze({
    naveRowsZ: Object.freeze([11.1, 9.0, 6.9, 4.8, 2.7, 0.6, -1.5, -3.6, -5.7, -7.8]),
    aisleRowsZ: Object.freeze([10.0, 7.9, 5.8, 3.7, 1.6, -0.5, -2.6, -4.7]),
    naveX: Object.freeze([1.42, 4.62]),
    aisleX: Object.freeze([6.95, 9.45])
  }),
  spawn: Object.freeze({ x: 0, z: 5.6, yaw: Math.PI }),
  sun: Object.freeze({ pos: [14.5, 27.0, 9.5], target: [-2.5, 0.0, -6.5] })
});

const L = CATHEDRAL_LAYOUT;
const DAIS = L.dais;
const STEP_FRONT_Z = DAIS.z1 + DAIS.stepCount * DAIS.stepRun;   // −12.04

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
/* 비등방(이방성) 타일 노이즈 — 가는 결(나뭇결)용 */
function noise2p(u, v, pu, pv, seed) {
  const x = u * pu, y = v * pv, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const xa = mod(x0, pu), xb = mod(x0 + 1, pu), ya = mod(y0, pv), yb = mod(y0 + 1, pv);
  const a = hash2i(xa, ya, seed), b = hash2i(xb, ya, seed), c = hash2i(xa, yb, seed), d = hash2i(xb, yb, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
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
  // v2(1.1.0) — 벽돌 격자감 완화: 줄눈을 더 가늘고(3~15mm) 모르타르 대비를 낮춘 회반죽/대리석 벽면 (알현실 v3 표준)
  const jt = 1 - smoothT(0.003, 0.015, edge);
  const r1 = hash2i(cc, rc, seed + 5), r2 = hash2i(cc, rc, seed + 17), r3 = hash2i(cc, rc, seed + 23), r4 = hash2i(cc, rc, seed + 41);
  const nMac = tileFbm(u, v, 3, seed + 31, 3), nMid = tileFbm(u, v, 11, seed + 43, 2), nFin = tileFbm(u, v, 46, seed + 57, 2);
  const pal = [
    [0.940, 0.945, 0.950], [0.965, 0.965, 0.960], [0.905, 0.915, 0.930], [0.985, 0.980, 0.970],
    [0.880, 0.895, 0.920], [0.845, 0.865, 0.900], [0.955, 0.948, 0.930]
  ];
  const pa = pal[Math.floor(r1 * pal.length) % pal.length], pb = pal[Math.floor(r2 * pal.length) % pal.length];
  const mx = 0.25 + 0.5 * r3;
  let r = pa[0] + (pb[0] - pa[0]) * mx, g = pa[1] + (pb[1] - pa[1]) * mx, b = pa[2] + (pb[2] - pa[2]) * mx;
  const bv = 0.93 + 0.14 * r4, warm = (hash2i(cc, rc, seed + 59) - 0.5) * 0.018;
  r = (r + warm) * bv; g = g * bv; b = (b - warm * 0.8) * bv;
  const bevel = smoothT(0.0, 0.10, edge);
  const topHi = 1 - smoothT(0.0, 0.18, fy), botAO = smoothT(0.60, 1.0, fy);
  // v3 — 회반죽/대리석 결: 블록 대비는 은은하게, 구름·세로 결·미세 입자를 더해 단단한 격자 느낌을 없앤다
  const plaster = tileFbm(u, v, 5, seed + 201, 4);
  const cloud = tileFbm(u, v, 3, seed + 217, 3);
  const shade = (0.935 + 0.065 * bevel) * (0.935 + 0.11 * nMac) * (0.962 + 0.076 * nMid) * (0.975 + 0.05 * nFin) * (1 + 0.022 * topHi - 0.045 * botAO) * (0.958 + 0.055 * plaster + 0.04 * (cloud - 0.5));
  r *= shade; g *= shade; b *= shade;
  const streak = tileFbm(u, v, 7, seed + 71, 3);
  const st = clamp01((streak - 0.55) * 1.7) * 0.045;
  r *= 1 - st * 0.97; g *= 1 - st * 0.97; b *= 1 - st * 0.95;
  const lich = tileFbm(u, v, 5, seed + 103, 3);
  const lichM = clamp01((lich - 0.64) * 3.2) * (0.55 + 0.45 * nFin) * (1 - jt);
  r += (0.87 - r) * lichM * 0.12; g += (0.873 - g) * lichM * 0.12; b += (0.86 - b) * lichM * 0.12;
  // 줄눈 — 가늘고 부드러운 회백색 모르타르 (대비 최소 · 쿨 화이트 유지)
  const jn = 0.88 + 0.17 * nMid;
  const jr = 0.742 * jn, jg = 0.766 * jn, jb = 0.800 * jn;
  const outR = r + (jr - r) * jt, outG = g + (jg - g) * jt, outB = b + (jb - b) * jt;
  const hs = 0.56 + 0.16 * bevel + 0.10 * (nMid - 0.5) + 0.08 * (nFin - 0.5) + 0.07 * (r2 - 0.5);
  const hj = 0.32 + 0.07 * nMid + 0.05 * nFin;
  const rough = clamp01(0.84 - 0.08 * r2 + 0.06 * (nFin - 0.5) + lichM * 0.06 + jt * 0.05);
  return [clamp01(outR), clamp01(outG), clamp01(outB), clamp01(hs + (hj - hs) * jt), rough];
}

/* ② 조각 백석(트림) — 매끈한 아이보리 석재 (기둥·주두·아치 리브·계단·트레이서리) : 1.5m 타일 */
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

/* ③ 대성당 폴리시드 대리석 — 4.8m 타일 · 3×3 큰 판(1.6m) · 아이보리/펄 화이트 + 회색·금빛 마블 베인
   roughness 0.16~0.30 (반광 폴리시드) · 얇은 줄눈 · 미세한 결 물결 — 알현실 v3 표준
   창 빛·촛불·장미창 그림자가 바닥에 고급스럽게 맺히도록 */
function paintFloorMarble(u, v, seed = 2711) {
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
  const vd = Math.min(0.24, veinDark * 0.20 + veinFine * 0.055);
  r += (0.49 - r) * vd; g += (0.52 - g) * vd; b += (0.57 - b) * vd;
  // 금빛·샴페인 보조 맥 — 아주 옅게
  const vg = veinGold * (0.10 + 0.05 * r2);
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

/* ④ 다크 오크 (성당 긴 의자 · 독서대) — 1.2m 타일 · 가는 나뭇결 + 판 이음 + 반광 */
function paintOak(u, v, seed = 8123) {
  const warp = (tileFbm(u, v, 3, seed + 3, 2) - 0.5) * 0.08;
  const vv = mod(v + warp, 1);
  const g1 = noise2p(u, vv, 3, 42, seed + 9), g2 = noise2p(u, vv, 5, 96, seed + 21), g3 = noise2p(u, vv, 2, 16, seed + 33);
  const plank = Math.floor(v * 4), pf = v * 4 - plank;
  const seam = 1 - smoothT(0.006, 0.022, Math.min(pf, 1 - pf) / 4);
  const pr = hash2i(plank, 3, seed + 55);
  let grain = 0.80 + 0.34 * g1 + 0.16 * (g2 - 0.5) + 0.10 * (g3 - 0.5);
  let r = 0.385 * grain, g = 0.252 * grain, b = 0.152 * grain;
  const tint = 0.86 + 0.26 * pr;
  r *= tint; g *= tint * (0.97 + 0.06 * pr); b *= tint;
  const ring = Math.pow(clamp01(1 - Math.abs(g2 - 0.5) * 9), 2) * 0.10;
  r *= 1 - ring * 0.7; g *= 1 - ring * 0.72; b *= 1 - ring * 0.7;
  r *= 1 - seam * 0.38; g *= 1 - seam * 0.38; b *= 1 - seam * 0.38;
  const h = 0.55 + 0.30 * (g1 - 0.5) + 0.18 * (g2 - 0.5) - seam * 0.30;
  const rough = clamp01(0.56 + 0.22 * (1 - g1) + 0.10 * g2 + seam * 0.18);
  return [clamp01(r), clamp01(g), clamp01(b), clamp01(h), rough];
}

/* ⑤ 고딕 스테인드글라스 아틀라스 1024×512 — [0..512] 원형 장미창 · [512..768] 랜싯 A · [768..1024] 랜싯 B
   v2(1.1.0) — 알현실 v3 표준: 깊은 사파이어·루비·에메랄드·앰버 보석 톤 + 두꺼운 흑철 납선(lead cames)
        + 중앙 역광 투과 그라데이션 + 미세 유리 물결/파편 하이라이트 (크레파스 블록 느낌 0) */
function makeGlassAtlas() {
  const W = 1024, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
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

  /* ── 원형 장미창 (0..512) — 12겹 꽃잎 + 6겹 내화 + 중심 태양, 흑철 납선 + 역광 ── */
  {
    const S = 512, img = x.createImageData(S, S), d = img.data;
    const CX = 256, CY = 256, R = 244;
    const petalCol = [[30, 84, 188], [190, 48, 58], [228, 168, 56], [26, 138, 92], [112, 62, 158], [228, 188, 86], [36, 104, 208], [148, 24, 42]];
    const innerCol = [[36, 104, 208], [228, 168, 56], [190, 48, 58], [26, 138, 92], [112, 62, 158], [252, 224, 150]];
    const bgCol = [[22, 54, 142], [20, 104, 126], [74, 40, 132], [30, 84, 188], [104, 18, 32], [14, 104, 70]];
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
      const i = (py * S + px) * 4;
      const dx = (px + 0.5 - CX) / R, dy = (py + 0.5 - CY) / R;   // 캔버스 y는 아래로 +, uv 도 동일(flipY)
      const rr = Math.hypot(dx, dy);
      let cr = 7, cg = 8, cb = 13, a = 255;
      if (rr <= 1.0) {
        const ang = Math.atan2(dy, dx);
        const turn = (ang / (Math.PI * 2) + 1) % 1;          // 0..1
        // 납선: 외곽 링 · 중간 링 · 내부 링 + 12 스포크 (두꺼운 흑철 납선)
        let lead = rr > 0.942 || (rr > 0.538 && rr < 0.596) || (rr > 0.218 && rr < 0.276);
        const sp12 = turn * 12; const sd = Math.abs(sp12 - Math.round(sp12)) / 12 * (Math.PI * 2) * rr * R;
        if (sd < 4.4) lead = true;
        // 바탕 유리 (6 섹터) — 깊은 보석 톤 + 파편 편차 + 미세 유리 결
        const sec = Math.floor(turn * 12) % bgCol.length; const bc = bgCol[sec];
        const hsec = hash2i(Math.floor(turn * 24), Math.floor(rr * 9), 71);
        const micro = hash2i(px >> 1, py >> 1, 113);
        const grain = tileNoise(px / S * 6, py / S * 6, 6, 131);
        let k = (0.64 + 0.36 * hsec) * (0.88 + 0.24 * micro) * (0.90 + 0.20 * grain) * (1.0 + 0.42 * Math.exp(-rr * rr * 2.6));
        cr = bc[0] * k; cg = bc[1] * k; cb = bc[2] * k;
        // 12 바깥 꽃잎 (r 0.77 · 반지름 0.196)
        {
          const kp = Math.round(turn * 12 - 0.5); const a2 = (kp + 0.5) / 12 * Math.PI * 2;
          const pdx = dx - Math.cos(a2) * 0.77, pdy = dy - Math.sin(a2) * 0.77; const pd = Math.hypot(pdx, pdy) * R;
          if (pd < 0.196 * R) {
            const pc = petalCol[mod(kp, petalCol.length)];
            const facet = hash2i(px >> 2, py >> 2, 197);
            const pk = (0.70 + 0.36 * (1 - pd / (0.196 * R)) + 0.22 * facet) * (1.0 + 0.30 * Math.exp(-rr * rr * 2.2));
            cr = pc[0] * pk; cg = pc[1] * pk; cb = pc[2] * pk;
            if (pd > 0.196 * R - 4.8) lead = true;
            if (pd < 4.4) lead = true;
          }
        }
        // 6 안쪽 꽃잎 (r 0.40 · 반지름 0.128)
        {
          const kp = Math.round(turn * 6 - 0.5); const a2 = (kp + 0.5) / 6 * Math.PI * 2;
          const pdx = dx - Math.cos(a2) * 0.40, pdy = dy - Math.sin(a2) * 0.40; const pd = Math.hypot(pdx, pdy) * R;
          if (pd < 0.128 * R) {
            const pc = innerCol[mod(kp, innerCol.length)];
            const facet = hash2i(px >> 2, py >> 2, 211);
            const pk = (0.86 + 0.30 * (1 - pd / (0.128 * R)) + 0.18 * facet) * (1.0 + 0.24 * Math.exp(-rr * rr * 2.4));
            cr = pc[0] * pk; cg = pc[1] * pk; cb = pc[2] * pk;
            if (pd > 0.128 * R - 4.2) lead = true;
          }
        }
        // 중심 태양 (r < 0.218) — 밝은 앰버빛 역광 심지
        if (rr < 0.218) {
          const sun = hash2i(px >> 1, py >> 1, 229);
          const kk = 0.92 + 0.36 * (1 - rr / 0.218) + 0.10 * sun;
          cr = 250 * kk; cg = 214 * kk; cb = 128 * kk;
          if (rr < 0.085) { cr = 255; cg = 242; cb = 196; }
        }
        // 유리 표면 하이라이트 (파편 광택)
        const hl = clamp01((micro - 0.78) * 4.2) * 0.18;
        cr += 255 * hl; cg += 240 * hl; cb += 205 * hl;
        // 가장자리 비네트 (역광 감쇠)
        if (rr > 0.80) { const e = 1 - (rr - 0.80) / 0.20 * 0.52; cr *= e; cg *= e; cb *= e; }
        if (lead) { cr = 7; cg = 8; cb = 13; }
      }
      d[i] = Math.min(255, cr); d[i + 1] = Math.min(255, cg); d[i + 2] = Math.min(255, cb); d[i + 3] = a;
    }
    x.putImageData(img, 0, 0);
    // ── 중앙 역광 글로우 (바깥 빛 투과) ──
    const bg = x.createRadialGradient(CX, CY, 8, CX, CY, R * 1.02);
    bg.addColorStop(0, 'rgba(255,244,214,0.34)'); bg.addColorStop(0.34, 'rgba(255,230,186,0.15)'); bg.addColorStop(0.72, 'rgba(190,212,255,0.04)'); bg.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = bg; x.beginPath(); x.arc(CX, CY, R, 0, 7); x.fill();
    // 중앙 태양 광선 (은은한 투과 빛살)
    x.save(); x.globalCompositeOperation = 'lighter'; x.lineCap = 'round';
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2 + 0.13;
      x.strokeStyle = k % 2 ? 'rgba(255,238,196,0.10)' : 'rgba(255,236,190,0.16)'; x.lineWidth = k % 2 ? 5 : 8;
      x.beginPath(); x.moveTo(CX + Math.cos(a) * 46, CY + Math.sin(a) * 46); x.lineTo(CX + Math.cos(a) * 214, CY + Math.sin(a) * 214); x.stroke();
    }
    x.restore();
  }

  /* ── 랜싯 2칸 (512..768 · 768..1024) — 불규칙 파편 유리 모자이크 + 흑철 납선 + 역광 + 성인 입상 ── */
  const CW = 256, CH = 512;
  const cells = [{ ox: 512, seed: 47, kind: 'saintA' }, { ox: 768, seed: 83, kind: 'saintB' }];
  cells.forEach((cell, ci) => {
    const ox = cell.ox;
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

    // ── 인물 — 로브 입은 성인 + 후광 + 등불 ──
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
      // 베일/두건
      x.beginPath(); x.arc(0, -h * 0.86, h * 0.086, Math.PI * 0.98, Math.PI * 2.02); x.lineWidth = 9; x.strokeStyle = '#3f2e56'; x.stroke();
      x.beginPath(); x.arc(0, -h * 0.86, h * 0.086, Math.PI * 0.98, Math.PI * 2.02); x.lineWidth = 2; x.strokeStyle = 'rgba(255,220,150,.55)'; x.stroke();
      // 팔 + 손
      x.lineWidth = 5.5; x.strokeStyle = LEAD; x.beginPath(); x.moveTo(h * 0.07, -h * 0.60); x.quadraticCurveTo(h * 0.19, -h * 0.54, h * 0.245, -h * 0.455); x.stroke();
      // 등불 (손 위 오브젝트 + 발광)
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
    if (cell.kind === 'saintA') figure(128, baseY, 226, '#43ad7a', '#1f7d5b', '#0d4a37', false, '#f1d483', null);
    else figure(128, baseY, 226, '#9b74d8', '#5c3ba0', '#33206a', false, '#f1d483', null);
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
  t.name = 'cathedral_glass_atlas'; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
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
  const t = new THREE.CanvasTexture(cv); t.name = 'cathedral_glass_patch'; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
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
  shape(64, 86, 34, 76, [[0, 'rgba(255,160,50,0.88)'], [0.55, 'rgba(255,124,30,0.50)'], [1, 'rgba(255,110,20,0)']]);
  shape(64, 74, 22, 58, [[0, 'rgba(255,200,84,0.96)'], [0.6, 'rgba(255,150,46,0.5)'], [1, 'rgba(255,120,30,0)']]);
  shape(64, 92, 14, 34, [[0, 'rgba(255,248,220,1)'], [0.55, 'rgba(255,216,120,0.7)'], [1, 'rgba(255,180,80,0)']]);
  const t = new THREE.CanvasTexture(cv); t.name = 'cathedral_flame'; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}
function makeGlowTexture() {
  const s = 64, cv = document.createElement('canvas'); cv.width = cv.height = s; const x = cv.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,238,196,1)'); g.addColorStop(0.35, 'rgba(255,190,100,0.55)'); g.addColorStop(1, 'rgba(255,150,60,0)');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(cv); t.name = 'cathedral_glow'; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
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
  const t = new THREE.CanvasTexture(cv); t.name = 'cathedral_beam'; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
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
  const t = new THREE.CanvasTexture(cv); t.name = 'cathedral_patch'; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}
/* 간접 AO 그라데이션 아틀라스 256×256 (2×2 타일) — 알현실 표준과 동일 */
function makeAOTexture() {
  const S = 256, H = S / 2, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const x = cv.getContext('2d'); const img = x.createImageData(S, S); const d = img.data;
  for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
    const i = (py * S + px) * 4; const top = py < H, left = px < H;
    const lx = (px % H + 0.5) / H, ly = (py % H + 0.5) / H;
    let a;
    if (top && left) {
      const rr = Math.min(1, Math.hypot(lx * 2 - 1, ly * 2 - 1));
      a = rr < 0.42 ? 0.92 : 0.92 * Math.pow(clamp01((1 - rr) / 0.58), 1.55);
    } else if (top && !left) {
      a = Math.pow(ly, 1.7);
    } else if (!top && left) {
      a = Math.pow(Math.abs(lx * 2 - 1), 1.8);
    } else {
      a = Math.pow(1 - ly, 1.7);
    }
    d[i] = 18; d[i + 1] = 15; d[i + 2] = 12; d[i + 3] = Math.round(clamp01(a) * 255);
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.name = 'cathedral_ao'; t.colorSpace = THREE.NoColorSpace;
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
  push(key, geo, M, tracker = null) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (M) g.applyMatrix4(M);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (tracker) { g.computeBoundingBox(); tracker.union(g.boundingBox); }
    let arr = this.geos.get(key); if (!arr) { arr = []; this.geos.set(key, arr); }
    arr.push(g); this.count += 1;
    return g;
  }
  add(key, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, tracker = null) { return this.push(key, geo, trsM(x, y, z, rx, ry, rz, sx, sy, sz), tracker); }
  finalize(mats, opts = {}) {
    const group = new THREE.Group(); group.name = this.name;
    let tris = 0; const perKey = {};
    for (const [key, list] of this.geos) {
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) { console.warn('[cathedral] merge fail', key); continue; }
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

/* 2D 곡선(pts2)을 직사각 단면(halfW=곡선 법선 방향 · halfD=축 방향)으로 스윕 — 아치 몰딩·볼트 리브 */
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

/* 고딕 아치 창 형상(ShapeGeometry) + 아틀라스 UV 범위 [u0,u1] */
function archWindowGeom(W, H, springH, u0, u1) {
  const pts = pointedArchPts(-W / 2, W / 2, springH, H, 8);
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2, 0); shape.lineTo(-W / 2, springH);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.lineTo(W / 2, 0); shape.closePath();
  const g = new THREE.ShapeGeometry(shape, 4);
  const uv = g.attributes.uv, pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (pos.getX(i) + W / 2) / W * (u1 - u0), pos.getY(i) / H);
  return g;
}

/* ═════════════════════════════════════════════════════════════════════════════
   3. 씬 구축
   ═════════════════════════════════════════════════════════════════════════════ */
export function createArdenCathedral(opts = {}) {
  const group = new THREE.Group(); group.name = 'ArdenCathedral';
  const stats = {
    module: MODULE_ID, version: MODULE_VERSION,
    columns: 0, arches: 0, vaultBays: 0, ribs: 0, windows: 0, rose: 0, lancets: 0, aisleWindows: 0, clereWindows: 0,
    sconces: 0, braziers: 0, candelabras: 0, pews: 0, steps: 0,
    glbs: 0, glbTris: 0, glbTexDownscaled: 0, glbTexCapMB: 0, glbTexCap: 0,
    tris: 0, perKey: {}, pois: 0, colliders: 0, aoQuads: 0,
    pilasters: 0, dadoPanels: 0, sconceGlowPools: 0, floorInlay: 0, glassHalo: 0, glassPatches: 0,
    banners: 0, bannerBackWall: 0, bannerColumns: 0, bannerAisle: 0, bannerSpandrels: 0
  };
  const ownedTextures = [];
  const timeRef = { t: 0 };
  const bannerWave = { value: 0 };   // v1.2 왕실 깃발 미세 공기 흔들림 uBannerTime (update() 가 매 프레임 갱신)
  const dyn = { flames: [], lights: [], glowMats: [], beams: [], dust: null, dustBase: [] };
  const groundChecks = [];

  /* ── 텍스처 · 재질 ── */
  const texAshlar = makeTex(512, (u, v) => paintAshlar(u, v, 311), 4.0, 'cathedral_ashlar');
  const texTrim = makeTex(256, (u, v) => paintTrim(u, v, 4409), 1.5, 'cathedral_trim');
  const texFloor = makeTex(512, (u, v) => paintFloorMarble(u, v, 2711), 4.8, 'cathedral_floor');
  const texOak = makeTex(256, (u, v) => paintOak(u, v, 8123), 1.2, 'cathedral_oak');
  const texGlass = makeGlassAtlas();
  const texFlame = makeFlameTexture();
  const texGlow = makeGlowTexture();
  const texBeam = makeBeamTexture();
  const texPatch = makePatchTexture();
  const texGlassPatch = makeStainedPatchTexture();
  // v1.2 PR #990 동일 왕실 고급 문장 (512×768 RGBA · 알파 컷아웃) — 1회 생성 후 26기 깃발 전부 재사용
  const texBanner = makeRoyalBannerTexture({ name: 'cathedral_banner_royal_heraldry', anisotropy: 8, indoor: true, scene: 'cathedral' });
  ownedTextures.push(texAshlar.map, texAshlar.bumpMap, texAshlar.roughnessMap, texTrim.map, texTrim.bumpMap, texTrim.roughnessMap,
    texFloor.map, texFloor.bumpMap, texFloor.roughnessMap, texOak.map, texOak.bumpMap, texOak.roughnessMap, texGlass, texFlame, texGlow, texBeam, texPatch, texGlassPatch, texBanner);

  const mats = {
    wall: new THREE.MeshStandardMaterial({ name: 'cathedral_white_ashlar', map: texAshlar.map, bumpMap: texAshlar.bumpMap, bumpScale: 0.34, roughnessMap: texAshlar.roughnessMap, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.34, side: THREE.DoubleSide }),
    vault: new THREE.MeshStandardMaterial({ name: 'cathedral_vault_ashlar', map: texAshlar.map, bumpMap: texAshlar.bumpMap, bumpScale: 0.30, roughnessMap: texAshlar.roughnessMap, roughness: 1.0, metalness: 0.0, color: 0xdcdde2, envMapIntensity: 0.24, side: THREE.DoubleSide }),
    carved: new THREE.MeshStandardMaterial({ name: 'cathedral_carved_marble', map: texTrim.map, bumpMap: texTrim.bumpMap, bumpScale: 0.28, roughnessMap: texTrim.roughnessMap, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.32, side: THREE.DoubleSide }),
    // v2 — 폴리시드 대리석: roughnessMap 0.16~0.30 + clearcoat + PMREM 환경반사 (알현실 v3 표준)
    floor: new THREE.MeshPhysicalMaterial({ name: 'cathedral_floor_marble_polished', map: texFloor.map, bumpMap: texFloor.bumpMap, bumpScale: 0.055, roughnessMap: texFloor.roughnessMap, roughness: 1.0, metalness: 0.02, clearcoat: 0.38, clearcoatRoughness: 0.13, envMapIntensity: 1.05, reflectivity: 0.62 }),
    inlay: new THREE.MeshStandardMaterial({ name: 'cathedral_floor_inlay_darkgold', color: 0x9e7b45, roughness: 0.36, metalness: 0.72, envMapIntensity: 0.85, side: THREE.DoubleSide }),
    wood: new THREE.MeshStandardMaterial({ name: 'cathedral_dark_oak', map: texOak.map, bumpMap: texOak.bumpMap, bumpScale: 0.42, roughnessMap: texOak.roughnessMap, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.30, side: THREE.DoubleSide }),
    // v2 — 깊은 보석 톤 + 역광 그라데이션 유리 (납선·물결은 아틀라스에 구움 · 알현실 v3 표준)
    glass: new THREE.MeshPhysicalMaterial({ name: 'cathedral_stained_glass_jewel', map: texGlass, emissiveMap: texGlass, emissive: 0xffffff, emissiveIntensity: 1.02, color: 0xd9dcec, roughness: 0.22, metalness: 0.02, clearcoat: 0.55, clearcoatRoughness: 0.10, envMapIntensity: 0.72, side: THREE.DoubleSide }),
    glassGlow: new THREE.MeshBasicMaterial({ name: 'cathedral_glass_halo', map: texGlow, color: 0xfff0c8, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: true }),
    sconceGlow: new THREE.MeshBasicMaterial({ name: 'cathedral_sconce_wall_pool', map: texGlow, color: 0xffa252, transparent: true, opacity: 0.46, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: true }),
    recess: new THREE.MeshStandardMaterial({ name: 'cathedral_niche_recess', map: texAshlar.map, bumpMap: texAshlar.bumpMap, bumpScale: 0.18, roughnessMap: texAshlar.roughnessMap, roughness: 1.0, metalness: 0.0, color: 0xc8c2b8, envMapIntensity: 0.16, side: THREE.DoubleSide }),
    gold: new THREE.MeshStandardMaterial({ name: 'cathedral_gold', color: 0xd9ab54, roughness: 0.34, metalness: 0.86, envMapIntensity: 1.15, side: THREE.DoubleSide }),
    iron: new THREE.MeshStandardMaterial({ name: 'cathedral_iron', color: 0x2a2a2e, roughness: 0.58, metalness: 0.62, envMapIntensity: 0.55 }),
    wax: new THREE.MeshStandardMaterial({ name: 'cathedral_candle_wax', color: 0xf0e2c2, emissive: 0x6a4a1c, emissiveIntensity: 0.35, roughness: 0.62, metalness: 0.0, envMapIntensity: 0.2 }),
    coal: new THREE.MeshStandardMaterial({ name: 'cathedral_coal', color: 0x331106, emissive: 0xff6a1c, emissiveIntensity: 1.5, roughness: 0.9, metalness: 0.0 }),
    flame: new THREE.MeshBasicMaterial({ name: 'cathedral_flame', map: texFlame, color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: true }),
    // v1.2 왕실 고급 문장 깃발 — PR #990 텍스처 + 버텍스 셰이더 미세 실내 흔들림(amplitude 0.16 · speed 0.55 · 공유 1장 · 드로우콜 +1)
    banner: applyRoyalBannerCloth(new THREE.MeshStandardMaterial({ name: 'cathedral_banner', map: texBanner, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.20, transparent: false, alphaTest: 0.45, side: THREE.DoubleSide, emissive: 0x0a1530, emissiveIntensity: 0.30 }), bannerWave, { amplitude: 0.16, speed: 0.55, cacheKey: 'indoor-v1' })
  };

  const B = new Batch('CathedralHall');
  const zMid = (L.zBack + L.zFront) / 2;           // 0.75
  const lenZ = L.zFront - L.zBack;                  // 42.5
  const VSPRING = L.wallTop;                        // 볼트 시점 13.6 (아치 시점 8.6 과 구분)
  const RISE = L.vaultApex - L.wallTop;             // 3.2

  /* ── 3.1 폴리시드 대리석 바닥 (21.2 × 42.5 · uv 미터 · 4.8m 타일) ── */
  {
    const g = new THREE.PlaneGeometry(L.aisleOuterX * 2, lenZ);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L.aisleOuterX * 2, uv.getY(i) * lenZ);
    const mesh = new THREE.Mesh(g, mats.floor);
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(0, L.floorY, zMid); mesh.receiveShadow = true; mesh.name = 'CathedralFloor';
    group.add(mesh);
  }

  /* ── 3.1b 로열 다이아몬드 인레이 보더 — 폴리시드 대리석 바닥에 얇은 흑금(黑金) 상감
        중앙 통로 2열 레일 + 다이아몬드 체인 · 단상 앞 띠 · 1 드로우콜(1 메시) · 그림자 캐스터 제외 ── */
  {
    let pieces = 0;
    const yIn = L.floorY + 0.012;
    const seg = (x1, z1, x2, z2, thick = 0.032, yy = yIn) => {
      const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
      B.add('inlay', boxG(thick, 0.008, len), (x1 + x2) / 2, yy, (z1 + z2) / 2, 0, Math.atan2(dx, dz), 0);
      pieces += 1;
    };
    const zTop = 14.6, zBot = STEP_FRONT_Z + 0.55;
    for (const side of [-1, 1]) {
      const xc = side * 0.92;
      // 2열 평행 레일 (중앙 통로 가장자리 안쪽)
      for (const dx of [-0.21, 0.21]) {
        B.add('inlay', boxG(0.032, 0.008, zTop - zBot), xc + dx, yIn, (zTop + zBot) / 2);
        pieces += 1;
      }
      // 다이아몬드 체인 — 1.25m 간격
      const hw = 0.20, hl = 0.38;
      for (let z = zTop - 0.72; z > zBot + 0.5; z -= 1.25) {
        seg(xc, z - hl, xc + hw, z); seg(xc + hw, z, xc, z + hl); seg(xc, z + hl, xc - hw, z); seg(xc - hw, z, xc, z - hl);
        B.add('inlay', sphG(0.034, 6), xc, yIn + 0.004, z, 0, 0, 0, 1, 0.35, 1); pieces += 1;
      }
    }
    // 단상 앞 띠 — 플랫폼 위 1줄 다이아몬드
    const yTopIn = DAIS.topY + 0.012;
    for (let x = -4.4; x <= 4.41; x += 1.1) {
      seg(x, -14.88, x + 0.24, -15.14, 0.032, yTopIn); seg(x + 0.24, -15.14, x, -15.40, 0.032, yTopIn);
      seg(x, -15.40, x - 0.24, -15.14, 0.032, yTopIn); seg(x - 0.24, -15.14, x, -14.88, 0.032, yTopIn);
    }
    stats.floorInlay = pieces;
  }

  /* ── 3.2 아케이드 벽 (좌/우 · 첨두 아치 4 베이 · 아치 몰딩 2겹) ── */
  function buildArcadeWall(side) {
    const lx = (z) => (side > 0 ? -z : z);
    const l0 = Math.min(lx(L.zBack), lx(L.zFront)), l1 = Math.max(lx(L.zBack), lx(L.zFront));
    const shape = new THREE.Shape();
    shape.moveTo(l0, 0); shape.lineTo(l1, 0); shape.lineTo(l1, L.wallTop); shape.lineTo(l0, L.wallTop); shape.closePath();
    for (const [za, zb] of L.archPairs) {
      const a = za + 0.46, b = zb - 0.46;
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
    // 아치 몰딩 2겹 (네이브 쪽 1차 · 개구부 안쪽 2차)
    for (const [za, zb] of L.archPairs) {
      const pts = pointedArchPts(za + 0.46, zb - 0.46, L.springY, L.archApexY, 10);
      const band = sweepRib(pts, 'zy', side * (L.wallIn - 0.06), 0.17, 0.12, 0.4);
      if (band) B.push('carved', band);
      const pts2 = pointedArchPts(za + 0.60, zb - 0.60, L.springY, L.archApexY - 0.14, 10);
      const band2 = sweepRib(pts2, 'zy', side * (L.wallIn + 0.16), 0.085, 0.09, 0.4);
      if (band2) B.push('carved', band2);
      // 교각 기둥(아치 시작점 받침 기둥) — 스프링 코벨
      for (const zc of [za + 0.46, zb - 0.46]) {
        B.add('carved', boxG(0.30, 0.26, 0.34), side * (L.wallIn - 0.05), L.springY - 0.10, zc);
      }
      stats.arches += 1;
    }
  }
  buildArcadeWall(1); buildArcadeWall(-1);

  /* ── 3.3 클러스터드 열주 5쌍 (원형 기단 → 코어 + 4 부기둥 → 주두 · 아바쿠스) ── */
  for (const side of [-1, 1]) {
    for (const z of L.colZ) {
      const x = side * L.naveHalf;
      B.add('carved', new THREE.CylinderGeometry(1.02, 1.12, 0.30, 8), x, 0.15, z, 0, Math.PI / 8, 0);
      B.add('carved', cylG(0.90, 1.00, 0.20, 20), x, 0.40, z);
      B.add('carved', cylG(0.80, 0.90, 0.16, 20), x, 0.58, z);
      B.add('carved', cylG(0.55, 0.60, 7.32, 18), x, 4.32, z);        // 코어 0.66 → 7.98
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        B.add('carved', cylG(0.235, 0.265, 7.22, 12), x + sx * 0.44, 4.27, z + sz * 0.44);
      }
      B.add('carved', cylG(0.68, 0.68, 0.16, 20), x, 3.75, z);        // 중간 밴드 링
      B.add('carved', cylG(0.62, 0.58, 0.14, 18), x, 8.03, z);
      B.add('carved', cylG(0.90, 0.62, 0.38, 18), x, 8.29, z);
      B.add('carved', boxG(1.78, 0.22, 1.78), x, 8.52, z);            // 아바쿠스 상단 8.63 ≈ springY
      stats.columns += 1;
    }
  }

  /* ── 3.4 네이브 4분 리브 그로인 볼트 (6 베이) + 횡 리브 + 대각 리브 + 벽 리브 + 보스 ── */
  {
    const zLines = [L.zFront, ...L.colZ, L.zBack];   // 22 → −20.5
    const expo = 1.8;
    const fArc = (t, half) => RISE * (1 - Math.pow(Math.min(1, Math.abs(t) / half), expo));
    const vaultY = (x, zl, hd) => VSPRING + Math.max(fArc(x, L.wallIn), fArc(zl, hd));
    const NX = 12, NZ = 6;
    for (let bi = 0; bi < zLines.length - 1; bi++) {
      const zA = zLines[bi], zB = zLines[bi + 1], zm = (zA + zB) / 2, hd = (zA - zB) / 2;
      // 볼트 곡면 (그로인 = 두 배럴 껍질의 합집합)
      const pos = [], uv = [];
      const gx = [], gz = [];
      for (let i = 0; i <= NX; i++) gx.push(-L.wallIn + 2 * L.wallIn * i / NX);
      for (let j = 0; j <= NZ; j++) gz.push(zA - (zA - zB) * j / NZ);
      for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
        const x0 = gx[i], x1 = gx[i + 1], z0 = gz[j], z1 = gz[j + 1];
        const y00 = vaultY(x0, z0 - zm, hd), y10 = vaultY(x1, z0 - zm, hd), y11 = vaultY(x1, z1 - zm, hd), y01 = vaultY(x0, z1 - zm, hd);
        pos.push(x0, y00, z0, x1, y10, z0, x1, y11, z1, x0, y00, z0, x1, y11, z1, x0, y01, z1);
        uv.push(x0 + L.wallIn, z0 - L.zBack, x1 + L.wallIn, z0 - L.zBack, x1 + L.wallIn, z1 - L.zBack, x0 + L.wallIn, z0 - L.zBack, x1 + L.wallIn, z1 - L.zBack, x0 + L.wallIn, z1 - L.zBack);
      }
      const vg = new THREE.BufferGeometry();
      vg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      vg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      vg.computeVertexNormals();
      B.push('vault', vg);
      stats.vaultBays += 1;

      // 대각 리브 4개 (모서리 → 베이 정점 보스)
      for (const sx of [-1, 1]) for (const sgnZ of [0, 1]) {
        const zEdge = sgnZ === 0 ? zA : zB;
        const pts = [];
        for (let k = 0; k <= 8; k++) {
          const t = k / 8;
          pts.push(new THREE.Vector3(sx * L.wallIn * t, VSPRING + RISE * (1 - Math.pow(t, expo)) - 0.17, zEdge + (zm - zEdge) * t));
        }
        const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.115, 4, false);
        B.push('carved', tube);
        stats.ribs += 1;
      }
      // 벽 리브 (아케이드 벽 · 외벽 위 lunette 아치)
      for (const side of [-1, 1]) {
        const pts = [];
        for (let k = 0; k <= 10; k++) { const t = -1 + 2 * k / 10; const zz = zm + hd * t; pts.push([zz, VSPRING + fArc(hd * t, hd) - 0.16]); }
        const rib = sweepRib(pts, 'zy', side * (L.wallIn - 0.05), 0.13, 0.11, 0.4);
        if (rib) B.push('carved', rib);
        stats.ribs += 1;
      }
      // 보스 (정점)
      B.add('carved', sphG(0.30, 10), 0, L.vaultApex - 0.16, zm);
    }
    // 횡 리브 (각 열주 z + 양 끝벽) — 네이브 단면 아치
    for (const z of zLines) {
      const pts = [];
      for (let i = 0; i <= 16; i++) { const x = -L.wallIn + 2 * L.wallIn * i / 16; pts.push([x, VSPRING + fArc(x, L.wallIn) - 0.17]); }
      const rib = sweepRib(pts, 'xy', z, 0.17, 0.15, 0.5);
      if (rib) { B.push('carved', rib); stats.ribs += 1; }
    }
  }

  /* ── 3.5 측랑 천장 · 측랑 횡 아치 리브 ── */
  for (const side of [-1, 1]) {
    const aisleW = L.aisleOuterX - (L.wallIn + 0.6);
    const aisleCx = (L.wallIn + 0.6 + L.aisleOuterX) / 2;
    B.add('wall', boxG(aisleW, 0.2, lenZ), side * aisleCx, L.aisleCeil + 0.1, zMid);
    for (const z of L.colZ) {
      const pts = pointedArchPts(side * (L.wallIn + 0.02), side * (L.aisleOuterX - 0.04), L.springY, L.aisleCeil - 0.28, 6);
      const rib = sweepRib(pts, 'xy', z, 0.15, 0.13, 0.45);
      if (rib) { B.push('carved', rib); stats.ribs += 1; }
    }
  }

  /* ── 3.6 외벽 (측랑 좌/우) · 입구벽 · 나무 문 ── */
  const outerWallH = 11.6;
  for (const side of [-1, 1]) {
    B.add('wall', boxG(0.6, outerWallH, lenZ), side * (L.aisleOuterX + 0.3), outerWallH / 2, zMid);
    B.add('carved', boxG(0.08, 0.42, lenZ), side * (L.aisleOuterX - 0.03), 0.21, zMid);
    B.add('carved', boxG(0.10, 0.14, lenZ), side * (L.aisleOuterX - 0.04), 2.42, zMid);
  }
  // 입구벽 (앞) + 나무 문 + 첨두 프레임
  const endWallH = L.vaultApex + 2.2;
  B.add('wall', boxG(L.aisleOuterX * 2 + 0.6, endWallH, 0.6), 0, endWallH / 2, L.zFront + 0.3);
  B.add('carved', boxG(L.aisleOuterX * 2, 0.42, 0.08), 0, 0.21, L.zFront - 0.03);
  B.add('carved', boxG(L.aisleOuterX * 2, 0.14, 0.10), 0, 2.42, L.zFront - 0.04);
  for (const s of [-1, 1]) {
    B.add('wood', boxG(1.42, 5.4, 0.12), s * 0.74, 2.7, L.zFront - 0.07);
    for (const by of [0.9, 2.65, 4.4]) B.add('iron', boxG(1.42, 0.10, 0.04), s * 0.74, by, L.zFront - 0.145);
    B.add('gold', sphG(0.07, 8), s * 0.16, 2.55, L.zFront - 0.16);
  }
  {
    const pts = pointedArchPts(-1.78, 1.78, 5.0, 7.6, 8);
    const fr = sweepRib(pts, 'xy', L.zFront - 0.10, 0.22, 0.16, 0.5);
    if (fr) B.push('carved', fr);
    for (const s of [-1, 1]) B.add('carved', boxG(0.34, 5.0, 0.22), s * 1.90, 2.50, L.zFront - 0.10);
  }

  /* ── 3.7 뒷벽 + 원형 장미창 + 쌍둥이 랜싯창 + 트레이서리 · 필레스터 ── */
  B.add('wall', boxG(L.aisleOuterX * 2 + 0.6, endWallH, 0.6), 0, endWallH / 2, L.zBack - 0.3);
  B.add('carved', boxG(L.aisleOuterX * 2, 0.42, 0.08), 0, 0.21, L.zBack + 0.03);
  B.add('carved', boxG(L.aisleOuterX * 2, 0.14, 0.10), 0, 2.42, L.zBack + 0.04);
  for (const px of [-9.9, -5.3, 5.3, 9.9]) {
    B.add('wall', boxG(0.62, L.wallTop + 1.2, 0.30), px, (L.wallTop + 1.2) / 2, L.zBack + 0.15);
    B.add('carved', boxG(0.80, 0.26, 0.42), px, 0.55, L.zBack + 0.21);
    B.add('carved', boxG(0.74, 0.20, 0.38), px, L.wallTop + 1.02, L.zBack + 0.19);
    B.add('carved', cylG(0.66, 0.54, 0.30, 10), px, L.wallTop + 0.74, L.zBack + 0.18);
  }
  // ① 원형 장미창
  {
    const R = L.rose.r, cy = L.rose.cy, zW = L.zBack + 0.05;
    const gGlass = new THREE.CircleGeometry(R, 48);
    const uv = gGlass.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i));
    B.push('glass', gGlass, trsM(0, cy, zW));
    const zT = L.zBack + 0.11;
    // 석제 원형 창틀 (2겹)
    B.add('carved', new THREE.TorusGeometry(R + 0.20, 0.22, 8, 40), 0, cy, L.zBack + 0.10);
    B.add('carved', new THREE.TorusGeometry(R + 0.46, 0.10, 6, 40), 0, cy, L.zBack + 0.07);
    // 허브 + 내부 링 + 스포크 12 + 꽃잎 링 12
    B.add('carved', new THREE.CylinderGeometry(0.24, 0.27, 0.16, 16).rotateX(Math.PI / 2), 0, cy, zT);
    B.add('carved', new THREE.TorusGeometry(R * 0.54, 0.060, 5, 28), 0, cy, zT);
    B.add('carved', new THREE.TorusGeometry(R * 0.78, 0.050, 5, 30), 0, cy, zT);
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2;
      const len = R * 0.955 - R * 0.235;
      const rmid = (R * 0.955 + R * 0.235) / 2;
      B.add('carved', boxG(len, 0.070, 0.10), Math.cos(a) * rmid, cy + Math.sin(a) * rmid, zT, 0, 0, a);
      const a2 = (k + 0.5) / 12 * Math.PI * 2;
      B.add('carved', new THREE.TorusGeometry(R * 0.19, 0.038, 5, 16), Math.cos(a2) * R * 0.78, cy + Math.sin(a2) * R * 0.78, zT);
    }
    // v2 — 장미창 뒤 은은한 역광 헤일로(부드러운 엣지, 가산 발광)
    B.push('glassGlow', new THREE.PlaneGeometry(R * 5.2, R * 5.2), trsM(0, cy, L.zBack + 0.026));
    stats.windows += 1; stats.rose = 1; stats.glassHalo += 1;
  }
  // ② 쌍둥이 랜싯창
  for (const lw of L.lancets) {
    const gGlass = archWindowGeom(lw.W, lw.H, lw.springH, lw.u0, lw.u1);
    B.push('glass', gGlass, trsM(lw.cx, lw.sill, L.zBack + 0.045));
    const pts = pointedArchPts(lw.cx - lw.W / 2, lw.cx + lw.W / 2, lw.sill + lw.springH, lw.sill + lw.H, 10);
    const fr = sweepRib(pts, 'xy', L.zBack + 0.10, 0.15, 0.15, 0.5);
    if (fr) B.push('carved', fr);
    for (const s of [-1, 1]) B.add('carved', boxG(0.20, lw.springH, 0.19), lw.cx + s * (lw.W / 2 + 0.02), lw.sill + lw.springH / 2, L.zBack + 0.10);
    B.add('carved', boxG(lw.W + 0.62, 0.22, 0.30), lw.cx, lw.sill - 0.11, L.zBack + 0.15);
    const zT = L.zBack + 0.12;
    const springYAbs = lw.sill + lw.springH;
    // 중앙 멀리언 · 가로 창살 2 · 아치 머리 원형 트레이서리
    B.add('carved', boxG(0.12, lw.springH, 0.12), lw.cx, lw.sill + lw.springH / 2, zT);
    B.add('carved', boxG(lw.W, 0.10, 0.12), lw.cx, lw.sill + lw.springH * 0.68, zT);
    B.add('carved', boxG(lw.W, 0.09, 0.12), lw.cx, lw.sill + lw.springH * 0.34, zT);
    const roseY = springYAbs + (lw.H - lw.springH) * 0.42;
    B.add('carved', new THREE.TorusGeometry(0.26, 0.048, 5, 20), lw.cx, roseY, zT);
    B.add('carved', boxG(0.26 * 2.0, 0.05, 0.07), lw.cx, roseY, zT);
    B.add('carved', boxG(0.05, 0.26 * 2.0, 0.07), lw.cx, roseY, zT);
    for (const s of [-1, 1]) B.add('carved', boxG(0.06, 0.52, 0.08), lw.cx + s * lw.W * 0.30, springYAbs + 0.28, zT);
    // v2 — 랜싯창 역광 헤일로
    B.push('glassGlow', new THREE.PlaneGeometry(lw.W * 2.35, lw.H * 1.55), trsM(lw.cx, lw.sill + lw.H * 0.47, L.zBack + 0.028));
    stats.windows += 1; stats.lancets += 1; stats.glassHalo += 1;
  }

  /* ── 3.7a 벽면 완화 — 장식 필라스터 · 허리/코니스 몰딩 · 다도 패널 (알현실 v3 표준) ── */
  {
    const pilH = 10.9, pilCY = 6.42;
    // ① 뒷벽 장식 필라스터 (세로 플루팅 + 기단·주두) — 구조 필레스터(±5.3 · ±9.9) 사이사이
    for (const px of [-10.18, -7.6, -3.7, 3.7, 7.6, 10.18]) {
      B.add('detail', boxG(0.44, pilH, 0.28), px, pilCY, L.zBack + 0.15);
      B.add('detail', boxG(0.60, 0.30, 0.40), px, 0.62, L.zBack + 0.20);
      B.add('detail', boxG(0.56, 0.22, 0.38), px, 11.92, L.zBack + 0.19);
      B.add('detail', cylG(0.30, 0.42, 0.32, 8), px, 11.62, L.zBack + 0.18);
      for (const fx of [-0.11, 0, 0.11]) B.add('detail', boxG(0.032, pilH - 0.9, 0.032), px + fx, 6.3, L.zBack + 0.296);
      stats.pilasters += 1;
    }
    // ② 허리 몰딩(dado rail) · 상단 코니스 — 수평 리듬으로 딱딱한 격자 분할
    B.add('detail', boxG(L.aisleOuterX * 2, 0.12, 0.26), 0, 2.70, L.zBack + 0.14);
    B.add('detail', boxG(L.aisleOuterX * 2, 0.22, 0.34), 0, 12.86, L.zBack + 0.17);
    B.add('detail', boxG(L.aisleOuterX * 2, 0.13, 0.28), 0, 13.04, L.zBack + 0.13);
    // ③ 다도(허리 벽패널) — 뒷벽·측랑 외벽·입구벽 하단에 얕은 부조 패널 (대비 은은 · 그림자 캐스터 제외)
    const panelY = 1.45, panelH = 1.55;
    for (let px = -10.0; px <= 10.01; px += 1.7) {
      B.add('recess', boxG(1.40, panelH, 0.032), px, panelY, L.zBack + 0.030); stats.dadoPanels += 1;
    }
    for (const side of [-1, 1]) {
      for (let pz = -20.2; pz <= 20.21; pz += 2.6) {
        B.add('recess', boxG(0.032, panelH, 2.14), side * (L.aisleOuterX - 0.016), panelY, pz); stats.dadoPanels += 1;
      }
      // 측랑 외벽 장식 필라스터 (창 사이 · 세로 부조)
      for (const pz of [17.2, 9.5, 2.5, -4.5, -12.0, -17.5, 20.9]) {
        B.add('detail', boxG(0.28, 7.4, 0.42), side * (L.aisleOuterX - 0.14), 5.9, pz);
        B.add('detail', boxG(0.40, 0.28, 0.58), side * (L.aisleOuterX - 0.20), 2.70, pz);
        B.add('detail', boxG(0.36, 0.22, 0.54), side * (L.aisleOuterX - 0.18), 9.72, pz);
        B.add('detail', cylG(0.25, 0.32, 0.24, 8), side * (L.aisleOuterX - 0.17), 9.48, pz);
        for (const fz of [-0.11, 0, 0.11]) B.add('detail', boxG(0.032, 6.7, 0.032), side * (L.aisleOuterX - 0.292), 5.9, pz + fz);
        stats.pilasters += 1;
      }
      // 측랑 외벽 허리 몰딩·코니스 띠 — 수평선으로 벽을 부드럽게
      B.add('detail', boxG(0.14, 0.20, lenZ), side * (L.aisleOuterX - 0.09), 2.70, zMid);
      B.add('detail', boxG(0.16, 0.22, lenZ), side * (L.aisleOuterX - 0.10), 10.78, zMid);
    }
    for (let px = -10.0; px <= 10.01; px += 1.7) {
      if (Math.abs(px) < 2.3) continue;
      B.add('recess', boxG(1.40, panelH, 0.032), px, panelY, L.zFront - 0.030); stats.dadoPanels += 1;
    }
    B.add('detail', boxG(L.aisleOuterX * 2, 0.12, 0.26), 0, 2.70, L.zFront - 0.14);
  }

  /* ── 3.8 측랑 외벽 스테인드글라스 창 4개씩 (좌/우) ── */
  for (const side of [-1, 1]) {
    let wi = 0;
    for (const z of L.aisleWinZ) {
      const W = 1.72, sill = 2.55, springH = 2.25, H = 4.5;
      const [u0, u1] = wi % 2 === 0 ? [0.5, 0.75] : [0.75, 1.0];
      const gGlass = archWindowGeom(W, H, springH, u0, u1);
      const M2 = new THREE.Matrix4().makeRotationY(side < 0 ? Math.PI / 2 : -Math.PI / 2).setPosition(side * (L.aisleOuterX - 0.045), sill, z);
      B.push('glass', gGlass, M2);
      const pts = pointedArchPts(z - W / 2, z + W / 2, sill + springH, sill + H, 8);
      const ptsSorted = side < 0 ? pts : pts.slice().reverse();
      const fr = sweepRib(ptsSorted, 'zy', side * (L.aisleOuterX - 0.09), 0.13, 0.13, 0.45);
      if (fr) B.push('carved', fr);
      for (const s of [-1, 1]) B.add('carved', boxG(0.15, springH, 0.17), side * (L.aisleOuterX - 0.08), sill + springH / 2, z + s * (W / 2 + 0.02));
      B.add('carved', boxG(0.24, 0.18, W + 0.52), side * (L.aisleOuterX - 0.12), sill - 0.09, z);
      B.add('carved', boxG(0.10, springH, 0.11), side * (L.aisleOuterX - 0.10), sill + springH / 2, z);
      B.add('carved', boxG(0.10, 0.10, W), side * (L.aisleOuterX - 0.10), sill + springH * 0.62, z);
      B.add('carved', boxG(0.10, 0.09, W), side * (L.aisleOuterX - 0.10), sill + springH * 0.30, z);
      B.add('carved', new THREE.TorusGeometry(0.275, 0.042, 5, 16), side * (L.aisleOuterX - 0.10), sill + springH + (H - springH) * 0.42, z, 0, Math.PI / 2, 0);
      // v2 — 측랑 창 역광 헤일로
      B.push('glassGlow', new THREE.PlaneGeometry(W * 2.3, H * 1.55), new THREE.Matrix4().makeRotationY(side < 0 ? Math.PI / 2 : -Math.PI / 2).setPosition(side * (L.aisleOuterX - 0.028), sill + H * 0.46, z));
      stats.windows += 1; stats.aisleWindows += 1; stats.glassHalo += 1; wi += 1;
    }
  }

  /* ── 3.9 고창(클레리스터리) — 아케이드 스팬드럴 위 작은 랜싯 8 ── */
  for (const side of [-1, 1]) {
    for (const z of L.clereWinZ) {
      const W = 1.0, sill = 11.78, springH = 0.62, H = 1.68;
      const gGlass = archWindowGeom(W, H, springH, 0.5, 0.75);
      const M2 = new THREE.Matrix4().makeRotationY(side < 0 ? Math.PI / 2 : -Math.PI / 2).setPosition(side * (L.wallIn - 0.03), sill, z);
      B.push('glass', gGlass, M2);
      const pts = pointedArchPts(z - W / 2, z + W / 2, sill + springH, sill + H, 8);
      const ptsSorted = side < 0 ? pts : pts.slice().reverse();
      const fr = sweepRib(ptsSorted, 'zy', side * (L.wallIn - 0.06), 0.085, 0.09, 0.4);
      if (fr) B.push('carved', fr);
      B.add('carved', boxG(0.16, 0.09, W + 0.30), side * (L.wallIn - 0.07), sill - 0.05, z);
      // v2 — 고창 역광 헤일로
      B.push('glassGlow', new THREE.PlaneGeometry(W * 2.3, H * 1.75), new THREE.Matrix4().makeRotationY(side < 0 ? Math.PI / 2 : -Math.PI / 2).setPosition(side * (L.wallIn - 0.012), sill + H * 0.46, z));
      stats.windows += 1; stats.clereWindows += 1; stats.glassHalo += 1;
    }
  }

  /* ── 3.10 단상: 4단 계단 + 플랫폼 + 제단 앞 소단 ── */
  for (let s = 0; s < DAIS.stepCount; s++) {
    const h = (s + 1) * DAIS.stepRise;
    const zc = DAIS.z1 + (DAIS.stepCount - 1 - s) * DAIS.stepRun + DAIS.stepRun / 2;
    B.add('carved', boxG(DAIS.stepHalfW * 2, h, DAIS.stepRun + 0.02), 0, h / 2, zc);
    stats.steps = DAIS.stepCount;
  }
  {
    const platD = DAIS.z1 - DAIS.z0;
    B.add('carved', boxG(DAIS.platHalfW * 2, DAIS.topY, platD), 0, DAIS.topY / 2, (DAIS.z0 + DAIS.z1) / 2);
    // 제단 앞 2단 소단 (제단 발치)
    B.add('carved', boxG(3.3, 0.14, 1.9), 0, DAIS.topY + 0.07, -17.35);
    B.add('carved', boxG(2.8, 0.14, 1.5), 0, DAIS.topY + 0.21, -17.35);
  }
  const ALTAR_PLINTH_TOP = DAIS.topY + 0.28;

  /* ── 3.11 다크 오크 성당 긴 의자 36기 (신랑 좌/우 10줄 + 측랑 좌/우 8줄)
        v2 실척 비율 — 등받이 상단 ~0.95m · 좌석 0.44m · 무릎대 0.11m (거인의자 느낌 제거) ── */
  function pewShape() {
    // 끝판 프로파일 (로컬 z: −0.46 앞 ~ +0.46 뒤 · y 위) — 뒤 등받이 0.95m · 앞 팔걸이 0.66m
    const s = new THREE.Shape();
    s.moveTo(-0.44, 0); s.lineTo(0.44, 0); s.lineTo(0.44, 0.95);
    s.quadraticCurveTo(0.40, 0.975, 0.30, 0.94); s.lineTo(0.14, 0.80);
    s.lineTo(-0.30, 0.74); s.quadraticCurveTo(-0.40, 0.72, -0.44, 0.66); s.closePath();
    return s;
  }
  function addPew(xc, x0, x1, zc, id) {
    const w = x1 - x0; const tr = new THREE.Box3();
    // 좌·우 끝판 (ExtrudeGeometry: shape XY(x=깊이 → world z · y=높이) · extrude z(두께) → world x · Ry −90° 회전)
    for (const sx of [-1, 1]) {
      const g = new THREE.ExtrudeGeometry(pewShape(), { depth: 0.09, bevelEnabled: false, curveSegments: 5 });
      const cxP = sx < 0 ? xc - w / 2 + 0.09 : xc + w / 2;   // Ry−90°: extrude z(0..0.09) → world x(cxP−0.09..cxP)
      B.push('wood', g, trsM(cxP, 0, zc, 0, -Math.PI / 2, 0), tr);
    }
    // 좌석 판 (y 0.44) · 등받이 (y 0.47~0.93) · 등받이 상단 캡 (상단 0.95) · 무릎대 · 앞 커뮤니언 레일
    B.add('wood', boxG(w - 0.16, 0.065, 0.46), xc, 0.44, zc - 0.02, 0, 0, 0, 1, 1, 1, tr);
    B.add('wood', boxG(w - 0.16, 0.46, 0.075), xc, 0.695, zc + 0.30, 0.10, 0, 0, 1, 1, 1, tr);
    B.add('wood', boxG(w - 0.10, 0.055, 0.12), xc, 0.9225, zc + 0.335, 0.10, 0, 0, 1, 1, 1, tr);
    B.add('wood', boxG(w - 0.16, 0.06, 0.24), xc, 0.11, zc - 0.36, 0, 0, 0, 1, 1, 1, tr);
    B.add('wood', boxG(w - 0.16, 0.045, 0.08), xc, 0.70, zc - 0.415, 0, 0, 0, 1, 1, 1, tr);
    // 좌석 아래 받침 기둥 2개 (y 0~0.41)
    for (const sx of [-1, 1]) B.add('wood', boxG(0.11, 0.41, 0.40), xc + sx * (w / 2 - 0.25), 0.205, zc + 0.02, 0, 0, 0, 1, 1, 1, tr);
    groundChecks.push({ id, label: '성당 긴 의자 ' + id, surfaceY: 0, fixedMinY: +tr.min.y.toFixed(4), fixedMaxY: +tr.max.y.toFixed(4) });
    stats.pews += 1;
  }
  for (const side of [-1, 1]) {
    const [a0, a1] = L.pew.naveX;
    const x0 = side < 0 ? -a1 : a0, x1 = side < 0 ? -a0 : a1, xc = (x0 + x1) / 2;
    L.pew.naveRowsZ.forEach((z, ri) => addPew(xc, x0, x1, z, `pew-nave-${side < 0 ? 'L' : 'R'}-${ri + 1}`));
    const [b0, b1] = L.pew.aisleX;
    const y0 = side < 0 ? -b1 : b0, y1 = side < 0 ? -b0 : b1, yc = (y0 + y1) / 2;
    L.pew.aisleRowsZ.forEach((z, ri) => addPew(yc, y0, y1, z, `pew-aisle-${side < 0 ? 'L' : 'R'}-${ri + 1}`));
  }

  /* ── 3.12 벽부 촛대(스콘스) — 열주 10 · 뒷벽 2 · 측랑 외벽 4 ── */
  const glowPoints = { big: [], small: [] };
  function addSconce(x, y, z, ry, scale = 1) {
    const M = trsM(x, y, z, 0, ry, 0);
    const P = (key, geo, lx, ly, lz, rx = 0, ryy = 0, rz = 0) => {
      const m = trsM(lx * scale, ly * scale, lz * scale, rx, ryy, rz, scale, scale, scale);
      B.push(key, geo, M.clone().multiply(m));
    };
    P('iron', boxG(0.12, 0.55, 0.05), 0, -0.12, 0.03);
    P('iron', boxG(0.07, 0.07, 0.30), 0, -0.05, 0.17);
    P('gold', cylG(0.13, 0.05, 0.16, 8), 0, 0.08, 0.30);
    P('gold', new THREE.TorusGeometry(0.13, 0.022, 5, 12), 0, 0.16, 0.30, Math.PI / 2, 0, 0);
    P('wax', cylG(0.035, 0.04, 0.24, 8), 0, 0.24, 0.30);
    for (const a of [0, Math.PI / 2]) {
      const fg = new THREE.PlaneGeometry(0.26, 0.50);
      const fm = M.clone().multiply(trsM(0, 0.48, 0.30, 0, a, 0, scale, scale, scale));
      B.push('flame', fg, fm);
    }
    // v2 — 벽면 주황빛 광원 풀: 스콘스 뒤 벽·기둥에 부드러운 가산 글로우 쿼드 (원근·법선 정합)
    B.push('sconceGlow', new THREE.PlaneGeometry(2.35 * scale, 2.35 * scale), M.clone().multiply(trsM(0, 0.10, 0.016)));
    stats.sconceGlowPools += 1;
    const wp = new THREE.Vector3(0, 0.48, 0.32).applyMatrix4(M);
    glowPoints.small.push([wp.x, wp.y, wp.z]);
    stats.sconces += 1;
  }
  for (const side of [-1, 1]) {
    const ry = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    for (const z of L.colZ) addSconce(side * (L.naveHalf - 0.69), 4.55, z, ry, 1.0);
    const wallX = side * (L.aisleOuterX - 0.08);
    for (const z of [6.0, -1.0]) addSconce(wallX, 4.6, z, ry, 0.95);
  }
  addSconce(-2.95, 5.05, L.zBack + 0.06, 0, 1.05);
  addSconce(2.95, 5.05, L.zBack + 0.06, 0, 1.05);

  /* ── 3.13 금 촛대 2기 (5구 · 제단 양옆 단상) + 독서대(암보) ── */
  function addCandelabra(cx, surfaceY, cz, id, scale = 1) {
    const tr = new THREE.Box3();
    const S = scale;
    const P = (key, geo, lx, ly, lz, rx = 0, ry = 0, rz = 0) => B.add(key, geo, cx + lx * S, surfaceY + ly * S, cz + lz * S, rx, ry, rz, S, S, S, tr);
    P('gold', cylG(0.30, 0.36, 0.07, 16), 0, 0.035, 0);
    P('gold', cylG(0.14, 0.28, 0.07, 16), 0, 0.105, 0);
    P('gold', cylG(0.10, 0.14, 0.10, 12), 0, 0.19, 0);
    P('gold', sphG(0.085, 10), 0, 0.34, 0);
    P('gold', cylG(0.042, 0.058, 0.86, 10), 0, 0.76, 0);
    P('gold', sphG(0.095, 10), 0, 1.12, 0);
    P('gold', cylG(0.06, 0.045, 0.18, 10), 0, 1.26, 0);
    // 좌우 팔 (튜브) — 2단
    for (const sx of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(cx, surfaceY + 1.27 * S, cz),
        new THREE.Vector3(cx + sx * 0.14 * S, surfaceY + 1.26 * S, cz),
        new THREE.Vector3(cx + sx * 0.34 * S, surfaceY + 1.31 * S, cz),
        new THREE.Vector3(cx + sx * 0.40 * S, surfaceY + 1.40 * S, cz)
      ]);
      B.push('gold', new THREE.TubeGeometry(curve, 8, 0.026 * S, 5, false), null, tr);
      const curve2 = new THREE.CatmullRomCurve3([
        new THREE.Vector3(cx + sx * 0.16 * S, surfaceY + 1.27 * S, cz),
        new THREE.Vector3(cx + sx * 0.17 * S, surfaceY + 1.30 * S, cz),
        new THREE.Vector3(cx + sx * 0.20 * S, surfaceY + 1.36 * S, cz)
      ]);
      B.push('gold', new THREE.TubeGeometry(curve2, 6, 0.024 * S, 5, false), null, tr);
    }
    // 촛대 5구 (중앙 · ±0.20 · ±0.40)
    const cups = [[0, 1.40], [-0.20, 1.36], [0.20, 1.36], [-0.40, 1.40], [0.40, 1.40]];
    for (const [ox, oy] of cups) {
      P('gold', cylG(0.070, 0.036, 0.055, 8), ox, oy + 0.027, 0);
      P('wax', cylG(0.028, 0.032, 0.24, 8), ox, oy + 0.175, 0);
      for (const a of [0, Math.PI / 2]) {
        B.add('flame', new THREE.PlaneGeometry(0.13, 0.26), cx + ox * S, surfaceY + (oy + 0.36) * S, cz, 0, a, 0, 1, 1, 1);
      }
      glowPoints.small.push([cx + ox * S, surfaceY + (oy + 0.36) * S, cz]);
    }
    groundChecks.push({ id, label: '금 촛대 ' + id, surfaceY: +surfaceY.toFixed(3), fixedMinY: +tr.min.y.toFixed(4), fixedMaxY: +tr.max.y.toFixed(4) });
    stats.candelabras += 1;
  }
  // v2 실척 — 촛대 본체(금+밀랍) 상단 ~1.70m (알현실 v3 표준 1.65~1.80m)
  addCandelabra(L.candelabras[0].x, DAIS.topY, L.candelabras[0].z, 'candelabra-L', 1.0);
  addCandelabra(L.candelabras[1].x, DAIS.topY, L.candelabras[1].z, 'candelabra-R', 1.0);

  function addLectern(cx, surfaceY, cz) {
    const tr = new THREE.Box3();
    const P = (key, geo, lx, ly, lz, rx = 0, ry = 0, rz = 0) => B.add(key, geo, cx + lx, surfaceY + ly, cz + lz, rx, ry, rz, 1, 1, 1, tr);
    P('carved', boxG(1.18, 0.14, 1.0), 0, 0.07, 0);
    P('carved', boxG(0.96, 0.14, 0.80), 0, 0.21, 0);
    P('wood', boxG(0.40, 0.92, 0.40), 0, 0.70, 0.04);
    P('gold', boxG(0.44, 0.08, 0.44), 0, 0.32, 0.04);
    P('gold', boxG(0.06, 0.46, 0.03), 0, 0.68, -0.17);
    P('gold', boxG(0.28, 0.06, 0.03), 0, 0.76, -0.17);
    // 경사 독서대 상판 + 펼친 책
    P('wood', boxG(1.02, 0.07, 0.70), 0, 1.20, -0.08, -0.44, 0, 0);
    P('gold', boxG(1.08, 0.04, 0.06), 0, 1.05, -0.40, -0.44, 0, 0);
    P('wax', boxG(0.46, 0.045, 0.36), -0.25, 1.26, -0.10, -0.44, 0, 0.05);
    P('wax', boxG(0.46, 0.045, 0.36), 0.25, 1.26, -0.10, -0.44, 0, -0.05);
    P('wood', boxG(0.03, 0.60, 0.30), 0, 1.23, -0.11, -0.44, 0, 0);
    groundChecks.push({ id: 'lectern', label: '독서대(암보)', surfaceY: +surfaceY.toFixed(3), fixedMinY: +tr.min.y.toFixed(4), fixedMaxY: +tr.max.y.toFixed(4) });
  }
  addLectern(L.lectern.x, DAIS.topY, L.lectern.z);

  /* ── 3.13b (v1.2 · 사용자 "실내도 깃발통일") 왕실 고급 문장 깃발 26기 — PR #990 동일 512×768 문장 (알현실 v3.7 통일)
        천 8×9 세그먼트(144 tris · 2:3 문장 비율) + 정적 주름 + 셰이더 미세 공기 흔들림 · 금 크로스바 + 금 구슬 피니얼
        뒷벽 제단 양옆 2 · 신랑 열주 10 · 측랑 외벽 필라스터 6 · 아케이드 스팬드럴(아치 위 네이브 면) 8 ── */
  function addRoyalBanner(x, y, z, w, h, ry, o = {}) {
    const bend = o.bend ?? 0.035;
    const g = new THREE.PlaneGeometry(w, h, 8, 9);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / w + 0.5, v = p.getY(i) / h + 0.5;   // v: 0 아래 ~ 1 위 (상단 크로스바 고정)
      p.setZ(i, Math.sin(v * Math.PI) * bend + Math.sin(u * Math.PI * 2) * 0.016 * (1 - v));
    }
    g.computeVertexNormals();
    const M = trsM(x, y, z, 0, ry, 0);
    B.push('banner', g, M);
    // 황금 가로 크로스바 + 양끝 금 구슬 피니얼
    const rodL = w + (o.rodPad ?? 0.34);
    B.push('gold', boxG(rodL, 0.075, 0.075), M.clone().multiply(trsM(0, h / 2 + 0.045, 0)));
    for (const s of [-1, 1]) B.push('gold', sphG(0.060, 6), M.clone().multiply(trsM(s * rodL / 2, h / 2 + 0.045, 0)));
    stats.banners += 1;
  }
  // ① 뒷벽 제단 양옆 — 랜싯창(외곽 2.64) ↔ 구조 필레스터(4.99) 슬롯 · 장식 필레스터(±3.7) 앞 1.30×1.95
  for (const sx of [-1, 1]) {
    addRoyalBanner(sx * 3.62, 8.35, L.zBack + 0.42, 1.30, 1.95, 0, { bend: 0.030 });
    stats.bannerBackWall += 1;
  }
  // ② 신랑 열주 5쌍 × 좌우 = 10기 — 기둥 네이브 쪽 면(중앙을 향함) · 촛대(4.55) 위 · 아바쿠스(8.41) 아래 1.10×1.65
  for (const side of [-1, 1]) {
    const ry = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    for (const z of L.colZ) {
      addRoyalBanner(side * (L.naveHalf - 0.80), 6.90, z, 1.10, 1.65, ry, { bend: 0.028, rodPad: 0.30 });
      stats.bannerColumns += 1;
    }
  }
  // ③ 측랑 외벽 필라스터(z 9.5 · 2.5 · −4.5) 앞 3+3 = 6기 — 창(±0.86) 사이 · 1.70×2.55
  for (const side of [-1, 1]) {
    const ry = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    for (const pz of [9.5, 2.5, -4.5]) {
      addRoyalBanner(side * (L.aisleOuterX - 0.40), 6.55, pz, 1.70, 2.55, ry, { bend: 0.034 });
      stats.bannerAisle += 1;
    }
  }
  // ④ 아케이드 스팬드럴 — 아치 정점(11.2·몰딩 11.37) 위 ↔ 볼트 시점(13.6) · 4베이 × 좌우 = 8기 · 1.20×1.80
  for (const side of [-1, 1]) {
    const ry = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    for (const [za, zb] of L.archPairs) {
      const zc = (za + zb) / 2;
      addRoyalBanner(side * (L.wallIn - 0.10), 12.42, zc, 1.20, 1.80, ry, { bend: 0.022, rodPad: 0.30 });
      stats.bannerSpandrels += 1;
    }
  }

  /* ── 3.14 정적 배치 머지 (재질별 1 드로우콜) ── */
  const hall = B.finalize(mats, {
    shadowKeys: {
      wall: { cast: true, receive: true }, vault: { cast: false, receive: true }, carved: { cast: true, receive: true }, gold: { cast: true, receive: true },
      iron: { cast: true, receive: true }, wood: { cast: true, receive: true }, glass: { cast: false, receive: false },
      glassGlow: { cast: false, receive: false }, sconceGlow: { cast: false, receive: false }, recess: { cast: false, receive: true }, inlay: { cast: false, receive: true },
      wax: { cast: false, receive: true }, coal: { cast: false, receive: false }, flame: { cast: false, receive: false },
      banner: { cast: false, receive: false }
    }
  });
  group.add(hall);
  stats.tris += hall.userData.tris; Object.assign(stats.perKey, hall.userData.perKey);
  hall.traverse((o) => { if (o.isMesh && (o.name.endsWith(':glass') || o.name.endsWith(':flame') || o.name.endsWith(':glassGlow') || o.name.endsWith(':sconceGlow') || o.name.endsWith(':banner'))) o.renderOrder = 2; });

  /* ── 3.15 광원 FX: 고창 햇살 빔 1메시 · 바닥 햇살 패치 1메시 · 스테인드글라스 컬러 빛 패치 1메시 ── */
  const shaftMat = new THREE.MeshBasicMaterial({ name: 'cathedral_shaft', map: texBeam, color: 0xfff3dc, transparent: true, opacity: 0.145, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: true });
  const patchMat = new THREE.MeshBasicMaterial({ name: 'cathedral_sunpatch', map: texPatch, color: 0xffecc2, transparent: true, opacity: 0.15, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: true });
  {
    const dir = new THREE.Vector3(-0.55, -0.72, 0.42).normalize();
    const pos = [], uv = [];
    const shafts = [
      { x: 5.30, y: 12.55, z: 13.0, w: 1.15, len: 1.0 }, { x: 5.30, y: 12.55, z: 6.0, w: 1.30, len: 1.0 },
      { x: 5.30, y: 12.55, z: -1.0, w: 1.30, len: 0.85 },
      { x: 10.45, y: 5.7, z: 6.0, w: 1.6, len: 0.36 }
    ];
    for (const sh of shafts) {
      const T = new THREE.Vector3(sh.x, sh.y, sh.z);
      const LEN = (sh.y / -dir.y) * sh.len;
      const Bp = T.clone().addScaledVector(dir, LEN);
      const axis = dir.clone();
      const perpA = new THREE.Vector3().crossVectors(axis, new THREE.Vector3(0, 0, 1)).normalize();
      const perpB = new THREE.Vector3().crossVectors(axis, perpA).normalize();
      for (const pv of [perpA, perpB]) {
        const c1 = T.clone().addScaledVector(pv, sh.w / 2), c2 = T.clone().addScaledVector(pv, -sh.w / 2);
        const c3 = Bp.clone().addScaledVector(pv, -sh.w * 0.68), c4 = Bp.clone().addScaledVector(pv, sh.w * 0.68);
        for (const v of [c1, c2, c3, c1, c3, c4]) pos.push(v.x, v.y, v.z);
        uv.push(0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const beamMesh = new THREE.Mesh(g, shaftMat); beamMesh.name = 'CathedralSunShafts'; beamMesh.renderOrder = 4; beamMesh.frustumCulled = false;
    group.add(beamMesh); dyn.beams.push(beamMesh);
  }
  {
    const patches = [
      { x: -2.6, z: -3.6, w: 2.1, d: 4.4, ry: 0.52 }, { x: -1.0, z: 2.2, w: 2.0, d: 4.2, ry: 0.52 },
      { x: -3.4, z: 8.0, w: 2.2, d: 4.6, ry: 0.52 }, { x: 1.4, z: -8.6, w: 2.4, d: 4.8, ry: 0.52 },
      { x: 0.6, z: 14.0, w: 2.2, d: 4.4, ry: 0.52 }, { x: 3.4, z: 4.2, w: 1.7, d: 3.6, ry: 0.52 },
      { x: -5.6, z: -1.8, w: 1.8, d: 3.8, ry: 0.52 }, { x: 5.4, z: 10.0, w: 1.8, d: 3.8, ry: 0.52 }
    ];
    const list = [];
    for (const p of patches) {
      const g = new THREE.PlaneGeometry(p.w, p.d);
      const y = p.z < DAIS.z1 ? DAIS.topY + 0.025 : (p.z < STEP_FRONT_Z ? 0.2 : 0.035);
      g.applyMatrix4(trsM(p.x, y, p.z, -Math.PI / 2, p.ry, 0));
      list.push(g.toNonIndexed());
    }
    const merged = mergeGeometries(list, false);
    const patchMesh = new THREE.Mesh(merged, patchMat); patchMesh.name = 'CathedralSunPatches'; patchMesh.renderOrder = 3; patchMesh.frustumCulled = false;
    group.add(patchMesh);
  }
  {
    // v2 — 스테인드글라스 컬러 빛 반사 패치 (사파이어·루비·앰버) · 1 메시 · 가산 발광 · 과노출 0
    const stainedMat = new THREE.MeshBasicMaterial({ name: 'cathedral_glass_reflection', map: texGlassPatch, color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: true });
    const list = [];
    const defs = [
      { x: 0.0, z: -9.4, w: 2.3, d: 4.4, ry: 0.30 }, { x: -2.4, z: -2.2, w: 2.0, d: 4.2, ry: 0.30 },
      { x: 2.6, z: 0.8, w: 2.0, d: 4.2, ry: 0.30 }, { x: -0.6, z: 5.4, w: 2.2, d: 4.4, ry: 0.30 },
      { x: 2.4, z: 9.6, w: 2.0, d: 4.0, ry: 0.30 }, { x: -2.8, z: 12.8, w: 1.9, d: 4.0, ry: 0.30 },
      { x: 7.4, z: 3.2, w: 1.8, d: 4.0, ry: 0.30 }, { x: -7.6, z: 8.4, w: 1.8, d: 4.0, ry: 0.30 },
      { x: 0.0, z: -15.4, w: 2.4, d: 4.2, ry: 0.30 }
    ];
    for (const p of defs) {
      const g = new THREE.PlaneGeometry(p.w, p.d);
      const y = p.z < DAIS.z1 ? DAIS.topY + 0.030 : 0.052;
      g.applyMatrix4(trsM(p.x, y, p.z, -Math.PI / 2, p.ry, 0));
      list.push(g.toNonIndexed());
    }
    const merged = mergeGeometries(list, false);
    const sm = new THREE.Mesh(merged, stainedMat); sm.name = 'CathedralStainedReflections'; sm.renderOrder = 3; sm.frustumCulled = false;
    group.add(sm);
    stats.glassPatches = defs.length; stats.tris += merged.attributes.position.count / 3; stats.perKey.stainedPatches = Math.round(merged.attributes.position.count / 3);
  }

  /* ── 3.16 간접 AO 그라데이션 데칼 — 열주 · 벽 · 볼트 스프링잉 · 측랑 천장 · 단상 · 의자 발치 (1메시) ── */
  const aoTex = makeAOTexture(); ownedTextures.push(aoTex);
  const aoMat = new THREE.MeshBasicMaterial({ name: 'cathedral_ao_decal', map: aoTex, transparent: true, opacity: 0.70, depthWrite: false, side: THREE.DoubleSide, toneMapped: true });
  {
    const apos = [], auv = [];
    const TILE = { radial: [0.0, 0.5, 0.5, 1.0], vBot: [0.5, 1.0, 0.5, 1.0], hEdge: [0.0, 0.5, 0.0, 0.5], vTop: [0.5, 1.0, 0.0, 0.5] };
    const PAD = 0.014;
    const put = (tile, q, uv) => {
      const [u0, u1, v0, v1] = TILE[tile];
      const map = ([lu, lv]) => [u0 + PAD + (u1 - u0 - 2 * PAD) * lu, v0 + PAD + (v1 - v0 - 2 * PAD) * lv];
      const m = uv.map(map);
      apos.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
      auv.push(...m[0], ...m[1], ...m[2], ...m[0], ...m[2], ...m[3]);
    };
    const blob = (cx, cz, half, y) => put('radial', [[cx - half, y, cz + half], [cx + half, y, cz + half], [cx + half, y, cz - half], [cx - half, y, cz - half]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    const wallZ = (x, z0, z1, y0, y1, darkTop = false) => put(darkTop ? 'vTop' : 'vBot',
      [[x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]],
      darkTop ? [[0, 1], [1, 1], [1, 0], [0, 0]] : [[0, 0], [1, 0], [1, 1], [0, 1]]);
    const wallX = (z, x0, x1, y0, y1, darkTop = false) => put(darkTop ? 'vTop' : 'vBot',
      [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]],
      darkTop ? [[0, 1], [1, 1], [1, 0], [0, 0]] : [[0, 0], [1, 0], [1, 1], [0, 1]]);
    const stripX = (x0, x1, z0, z1, y, tile = 'vBot') => put(tile, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    const stripZ = (x0, x1, z0, z1, y, tile = 'vBot') => put(tile, [[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]], [[0, 0], [1, 0], [1, 1], [0, 1]]);

    /* ① 열주 발치 접지 (10기) */
    for (const side of [-1, 1]) for (const z of L.colZ) blob(side * L.naveHalf, z, 2.5, 0.024);
    /* ② 벽-바닥 접지 · 벽 상단(천장 밑) */
    for (const side of [-1, 1]) {
      wallZ(side * (L.aisleOuterX - 0.045), L.zBack, L.zFront, 0, 2.8);
      wallZ(side * (L.aisleOuterX - 0.045), L.zBack, L.zFront, 6.9, L.aisleCeil, true);
      wallZ(side * (L.wallIn - 0.035), L.zBack, -11.55, 0, 2.8);
      const piers = [[-11.95, -11.05], [-4.95, -4.05], [2.05, 2.95], [9.05, 9.95], [16.05, 16.95], [21.1, L.zFront]];
      for (const [pz0, pz1] of piers) wallZ(side * (L.wallIn - 0.035), pz0, pz1, 0, 2.8);
      wallZ(side * (L.wallIn - 0.035), L.zBack, -11.55, 9.0, L.wallTop, true);
    }
    wallX(L.zBack + 0.045, -L.aisleOuterX, L.aisleOuterX, 0, 2.8);
    wallX(L.zBack + 0.045, -L.aisleOuterX, L.aisleOuterX, 10.8, L.wallTop, true);
    wallX(L.zFront - 0.045, -L.aisleOuterX, L.aisleOuterX, 0, 2.8);
    wallX(L.zFront - 0.045, -L.aisleOuterX, L.aisleOuterX, 10.8, L.wallTop, true);
    /* ③ 볼트 스프링잉 — 볼트 곡면 양끝(벽과 닿는 곳)에서 정점으로 사라지는 AO */
    {
      const NX = 12, fArc = (t, half) => RISE * (1 - Math.pow(Math.min(1, Math.abs(t) / half), 1.8));
      for (let i = 0; i < NX; i++) {
        const xa = -L.wallIn + 2 * L.wallIn * i / NX, xb = -L.wallIn + 2 * L.wallIn * (i + 1) / NX;
        const ya = VSPRING + fArc(xa, L.wallIn) - 0.06, yb = VSPRING + fArc(xb, L.wallIn) - 0.06;
        put('hEdge', [[xa, ya, L.zBack + 0.02], [xb, yb, L.zBack + 0.02], [xb, yb, L.zFront - 0.02], [xa, ya, L.zFront - 0.02]],
          [[i / NX, 0], [(i + 1) / NX, 0], [(i + 1) / NX, 1], [i / NX, 1]]);
      }
    }
    /* ④ 측랑 천장 — 벽에 닿는 곳이 어두움 */
    for (const side of [-1, 1]) {
      const x0 = Math.min(side * (L.wallIn + 0.6), side * L.aisleOuterX), x1 = Math.max(side * (L.wallIn + 0.6), side * L.aisleOuterX);
      stripZ(x0, x1, L.zBack, L.zFront, L.aisleCeil - 0.02, 'hEdge');
    }
    /* ⑤ 단상 계단 모서리 · 플랫폼 가장자리 · 소품 접지 */
    {
      const yFloorAO = L.floorY + 0.022;
      stripX(-DAIS.stepHalfW, DAIS.stepHalfW, STEP_FRONT_Z, STEP_FRONT_Z + 1.15, yFloorAO);
      for (let s = 0; s < DAIS.stepCount; s++) {
        const zLow = STEP_FRONT_Z - s * DAIS.stepRun;
        const yLo = s * DAIS.stepRise, yHi = (s + 1) * DAIS.stepRise;
        wallX(zLow + 0.012, -DAIS.stepHalfW, DAIS.stepHalfW, yLo, yHi);
        const zNext = zLow - DAIS.stepRun;
        stripX(-DAIS.stepHalfW, DAIS.stepHalfW, zNext, zNext + 0.30, yHi + 0.012);
      }
      const yTopAO = DAIS.topY + 0.012;
      stripX(-DAIS.platHalfW, DAIS.platHalfW, DAIS.z1, DAIS.z1 - 0.30, yTopAO);
      stripX(-DAIS.platHalfW, DAIS.platHalfW, DAIS.z0, DAIS.z0 + 0.45, yTopAO);
      blob(L.altar.x, L.altar.z, 1.9, yTopAO + 0.006);
      blob(L.priest.x, L.priest.z, 0.95, yTopAO + 0.008);
      for (const c of L.candelabras) blob(c.x, c.z, 0.80, yTopAO + 0.008);
      blob(L.lectern.x, L.lectern.z, 0.95, yTopAO + 0.008);
      for (const b of L.braziers) blob(b.x, b.z, 0.9, yFloorAO + 0.006);
      // 의자 발치 AO 스트립 (신랑 · 측랑)
      for (const side of [-1, 1]) {
        const nx0 = side < 0 ? -L.pew.naveX[1] : L.pew.naveX[0], nx1 = side < 0 ? -L.pew.naveX[0] : L.pew.naveX[1];
        for (const z of L.pew.naveRowsZ) stripX(nx0 - 0.15, nx1 + 0.15, z + 0.62, z - 0.62, yFloorAO + 0.004, 'radial');
        const ax0 = side < 0 ? -L.pew.aisleX[1] : L.pew.aisleX[0], ax1 = side < 0 ? -L.pew.aisleX[0] : L.pew.aisleX[1];
        for (const z of L.pew.aisleRowsZ) stripX(ax0 - 0.15, ax1 + 0.15, z + 0.62, z - 0.62, yFloorAO + 0.004, 'radial');
      }
    }
    const aoGeo = new THREE.BufferGeometry();
    aoGeo.setAttribute('position', new THREE.Float32BufferAttribute(apos, 3));
    aoGeo.setAttribute('uv', new THREE.Float32BufferAttribute(auv, 2));
    const aoMesh = new THREE.Mesh(aoGeo, aoMat); aoMesh.name = 'CathedralAO'; aoMesh.renderOrder = 1; aoMesh.frustumCulled = false;
    group.add(aoMesh);
    stats.tris += apos.length / 9; stats.perKey.ao = Math.round(apos.length / 9); stats.aoQuads = apos.length / 18;
  }

  /* ── 3.17 글로우 포인트(Points 1드로우콜) · 공중 먼지 ── */
  let glowBigPts = null, glowSmallPts = null, dustPts = null;
  {
    const mkPoints = (arr, size, opacity, color) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(arr.flat(), 3));
      const m = new THREE.PointsMaterial({ map: texGlow, color, size, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
      const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 5;
      return p;
    };
    glowSmallPts = mkPoints(glowPoints.small.filter(Boolean), 1.05, 0.5, 0xffb45e);
    group.add(glowSmallPts); dyn.glowMats.push(glowSmallPts.material);
    const n = 150, arr = new Float32Array(n * 3); const base = [];
    for (let i = 0; i < n; i++) {
      const x = -6 + 13 * hash2i(i, 7, 91), y = 0.8 + 11.0 * hash2i(i, 13, 37), z = -18 + 34 * hash2i(i, 19, 53);
      arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z; base.push([x, y, z, hash2i(i, 3, 71) * 6.28, 0.15 + 0.3 * hash2i(i, 5, 23)]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const m = new THREE.PointsMaterial({ map: texGlow, color: 0xfff0cc, size: 0.075, transparent: true, opacity: 0.50, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    dustPts = new THREE.Points(g, m); dustPts.frustumCulled = false; dustPts.renderOrder = 5; group.add(dustPts);
    dyn.dust = dustPts; dyn.dustBase = base;
  }

  /* ── 3.18 조명 ── */
  const hemi = new THREE.HemisphereLight(0xf3e8d4, 0xb6ab99, 0.46); group.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd89e, 3.35);
  sun.position.set(...L.sun.pos); sun.target.position.set(...L.sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 4; sun.shadow.camera.far = 100;
  sun.shadow.camera.left = -24; sun.shadow.camera.right = 26; sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -27;
  sun.shadow.bias = -0.0009; sun.shadow.normalBias = 0.075; sun.shadow.radius = 3;
  group.add(sun); group.add(sun.target);
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.22); fill.position.set(9, 15, 18); fill.target.position.set(0, 2, -8);
  group.add(fill); group.add(fill.target);
  // 화로 포인트라이트 2기
  const brazierLights = [];
  for (const b of L.braziers) {
    const pl = new THREE.PointLight(0xff9a44, 26, 14, 2.0);
    pl.position.set(b.x, 2.6, b.z + 0.1);
    group.add(pl); brazierLights.push({ light: pl, base: 26, phase: b.x * 0.7 + b.z, speed: 7.3 });
  }
  // 황금 성물 등불 포인트라이트 (배치 후 위치 확정)
  const lanternLight = new THREE.PointLight(0xffc36a, 16, 11, 2.0);
  lanternLight.position.set(L.lantern.x, DAIS.topY + L.altar.height + 1.1, L.lantern.z + 0.35);
  group.add(lanternLight);
  dyn.lights = brazierLights;

  /* ── 3.19 보유 .glb 로드·배치 (석제 제단 · 황금 등불 · 대사제 · 화로 2) ──
   * DOT 04:30 P0 — 필수/선택 자산 dependency · 대체(fallback) · degraded/retry · async 취소/세대 가드:
   *  · 필수: altar · lantern · brazier(절차 대체 모델 제공) / 선택: priest(실패 시 생략)
   *  · GLB 실패 시 필수 자산은 절차 대체 모델로 자리를 채우고 degraded=true · ok=false(정상 통과 가장 금지)
   *  · retryAssets(): 실패한 키만 다시 불러와 대체 모델을 GLB 로 교체(성공 시 degraded 해소)
   *  · dispose() 뒤에 도착한 늦은 GLB 는 씬에 재부착하지 않고 즉시 정리(async 세대 가드) */
  const GLB = {
    altar: './assets/models/batch16/b16-prop-stone-altar-sf3d.glb',
    lantern: './assets/models/relics/relic-lantern-stage3-sf3d.glb',
    priest: './assets/glb/merc-healer-priest.glb',
    brazier: './assets/models/batch24/b24-arden-brazier-tall-sf3d.glb'
  };
  const GLB_CAP = { default: 512 };
  const ASSET_DEPS = {
    altar: { required: true, label: '석제 제단' }, lantern: { required: true, label: '황금 성물 등불' },
    priest: { required: false, label: '대사제' }, brazier: { required: true, label: '보조 화로' }
  };
  const glbStats = { loaded: {}, failed: {}, fallback: {}, missing: {}, texDownscaled: 0, capMB: 0 };
  let sceneDisposed = false, loadGen = 0, retryCount = 0;
  const fallbackGroups = {};   /* key → 절차 대체 그룹 배열(재시도 성공 시 제거) */
  const fallbackTris = {};     /* key → stats.tris 에 더해진 대체 삼각형 */
  const assetStatus = { ok: false, degraded: false, state: 'pending', loaded: [], failed: {}, fallback: [], missing: [], requiredMissing: [], requiredFallback: [], perAsset: {}, gens: 0, retries: 0, disposed: false, at: 0 };
  let candlesBuilt = false, brazierFxBuilt = false, lanternPlaced = false;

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
  function normalizeProp(srcScene, { height, castShadow = false, receiveShadow = true, tone = null, xz = 1 }) {
    const obj = srcScene.clone(true);
    obj.rotation.y = Math.PI;
    obj.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(obj); const size = bb.getSize(new THREE.Vector3());
    const s = height ? height / size.y : 1;
    obj.scale.multiplyScalar(s); if (xz !== 1) { obj.scale.x *= xz; obj.scale.z *= xz; }
    obj.updateMatrixWorld(true);
    bb.setFromObject(obj); const c = bb.getCenter(new THREE.Vector3());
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
        m.userData = m.userData || {}; m.userData.touchupSkip = true;   // v1.1 — 손으로 맞춘 GLB 소성 색감은 DarkEngine 터치업 엔진이 건드리지 않는다
        if (tone === 'pale') { m.color.setRGB(1.22, 1.20, 1.14); m.metalness = Math.min(0.35, (m.metalness || 0) * 0.5); m.roughness = Math.min(0.92, (m.roughness || 0.5) * 1.05 + 0.08); m.envMapIntensity = 0.6; }
        else if (tone === 'gold') { m.color.setRGB(1.18, 1.10, 0.92); m.roughness = Math.min(0.6, (m.roughness || 0.5) * 0.8); m.envMapIntensity = 1.0; m.emissiveMap = m.map; m.emissive = new THREE.Color(0xffb050); m.emissiveIntensity = 0.68; }
        else if (tone === 'slight') { m.color.setRGB(1.12, 1.10, 1.05); m.metalness = Math.min(0.85, (m.metalness || 0) * 0.8); m.envMapIntensity = 0.75; }
        m.needsUpdate = true;
      }
      if (o.frustumCulled === false) o.frustumCulled = true;
    });
    return { obj, size: sz, center: c, scale: s, off };
  }
  function placeProp(p, x, surfaceY, z) { p.obj.position.set(x + p.off[0], surfaceY + p.off[1], z + p.off[2]); p.obj.updateMatrixWorld(true); return p; }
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
    const mat = new THREE.MeshBasicMaterial({ name: 'cathedral_shadow_proxy', colorWrite: false, depthWrite: false });
    const mesh = new THREE.Mesh(merged, mat); mesh.castShadow = true; mesh.receiveShadow = false; mesh.name = 'CathedralShadowProxy';
    mesh.frustumCulled = false; group.add(mesh);
    stats.tris += merged.attributes.position.count / 3;
    stats.perKey.shadowProxy = Math.round(merged.attributes.position.count / 3);
  };
  function disposeObjectTree(obj) { try { obj.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); }); } catch (e) { /* noop */ } }
  function removeGroundChecksFor(key) { for (let i = groundChecks.length - 1; i >= 0; i--) if (groundChecks[i] && groundChecks[i]._key === key) groundChecks.splice(i, 1); }
  function removeFallbackFor(key) {
    const arr = fallbackGroups[key]; if (!arr) return;
    for (const g of arr) { try { propsGroup.remove(g); disposeObjectTree(g); } catch (e) { /* noop */ } }
    delete fallbackGroups[key];
    if (fallbackTris[key]) { stats.tris = Math.max(0, stats.tris - fallbackTris[key]); fallbackTris[key] = 0; }
    removeGroundChecksFor(key);
  }
  function registerFallback(key, group, tris) {
    (fallbackGroups[key] = fallbackGroups[key] || []).push(group);
    fallbackTris[key] = (fallbackTris[key] || 0) + (tris || 0);
    stats.tris += (tris || 0);
  }

  const propsGroup = new THREE.Group(); propsGroup.name = 'CathedralPropsGLB'; group.add(propsGroup);
  let altarTopY = ALTAR_PLINTH_TOP + L.altar.height;
  let altarBB = null;

  /* ── 절차 대체 모델 — 실패한 필수 자산의 자리를 실제 높이 그대로 채운다 ── */
  function buildAltarFallback() {
    const H = L.altar.height;                 /* 1.22m — GLB 정규화 높이와 동일 */
    const fb = new Batch('CathedralAltarFallback');
    fb.add('carved', boxG(2.56, H - 0.16, 1.42), L.altar.x, ALTAR_PLINTH_TOP + (H - 0.16) / 2, L.altar.z);
    fb.add('carved', boxG(2.78, 0.16, 1.60), L.altar.x, ALTAR_PLINTH_TOP + H - 0.08, L.altar.z);
    fb.add('gold', boxG(2.40, 0.05, 0.06), L.altar.x, ALTAR_PLINTH_TOP + H - 0.26, L.altar.z + 0.75);
    const mesh = fb.finalize({ carved: mats.carved, gold: mats.gold }, { shadowKeys: { carved: { cast: true, receive: true }, gold: { cast: false, receive: true } } });
    mesh.name = 'CathedralAltarFallback'; mesh.userData.fallback = 'altar';
    propsGroup.add(mesh);
    registerFallback('altar', mesh, mesh.userData.tris);
    const bb = new THREE.Box3().setFromObject(mesh);
    groundChecks.push({ id: 'altar', label: '석제 제단 (대체 모델 · b16-prop-stone-altar 실패)', surfaceY: ALTAR_PLINTH_TOP, obj: mesh, _key: 'altar', fallback: true });
    return { obj: mesh, bb };
  }
  function buildLanternFallback() {
    const H = L.lantern.height;               /* 0.84m */
    const x = L.lantern.x, z = L.lantern.z - 0.02, baseY = altarTopY;
    const fb = new Batch('CathedralLanternFallback');
    const r = H * 0.225, orbY = baseY + H - r;
    fb.add('gold', boxG(0.34, H * 0.10, 0.34), x, baseY + H * 0.05, z);
    fb.add('gold', cylG(0.09, 0.14, H * 0.46, 12), x, baseY + H * 0.10 + H * 0.23, z);
    fb.add('gold', sphG(r, 12), x, orbY, z);
    fb.add('wax', sphG(r * 0.45, 10), x, orbY, z);
    const mesh = fb.finalize({ gold: mats.gold, wax: mats.wax }, { shadowKeys: { gold: { cast: false, receive: true }, wax: { cast: false, receive: false } } });
    mesh.name = 'CathedralLanternFallback'; mesh.userData.fallback = 'lantern';
    propsGroup.add(mesh);
    registerFallback('lantern', mesh, mesh.userData.tris);
    groundChecks.push({ id: 'lantern', label: '황금 성물 등불 (대체 모델 · relic-lantern-stage3 실패)', surfaceY: +altarTopY.toFixed(4), obj: mesh, _key: 'lantern', fallback: true });
    return { obj: mesh, height: H };
  }
  function buildBrazierFallback(b, idx) {
    const BH = 2.05;
    const fb = new Batch('CathedralBrazierFallback' + idx);
    fb.add('iron', boxG(0.56, 0.08, 0.56), b.x, 0.04, b.z);
    fb.add('iron', cylG(0.11, 0.20, BH - 0.46, 10), b.x, 0.08 + (BH - 0.46) / 2, b.z);
    fb.add('iron', cylG(0.40, 0.24, 0.38, 12), b.x, BH - 0.19, b.z);
    fb.add('coal', cylG(0.32, 0.32, 0.06, 12), b.x, BH - 0.03, b.z);
    const mesh = fb.finalize({ iron: mats.iron, coal: mats.coal }, { shadowKeys: { iron: { cast: true, receive: true }, coal: { cast: false, receive: false } } });
    mesh.name = 'CathedralBrazierFallback-' + (b.x < 0 ? 'L' : 'R'); mesh.userData.fallback = 'brazier';
    propsGroup.add(mesh);
    registerFallback('brazier', mesh, mesh.userData.tris);
    groundChecks.push({ id: 'brazier-' + (b.x < 0 ? 'L' : 'R'), label: '보조 화로 ' + (b.x < 0 ? '좌' : '우') + ' (대체 모델 · b24-arden-brazier-tall 실패)', surfaceY: 0, obj: mesh, _key: 'brazier', fallback: true });
    return { obj: mesh, height: BH };
  }

  /* ── 자산별 배치 — GLB 성공/대체 모델 어느 쪽이든 같은 자리에 정확히 같은 높이로 ── */
  function placeAltarAsset(src) {
    removeFallbackFor('altar');
    if (src) {
      capSceneTextures(src, GLB_CAP.default);
      const p = normalizeProp(src, { height: L.altar.height, tone: 'pale', xz: L.altar.xz });
      placeProp(p, L.altar.x, ALTAR_PLINTH_TOP, L.altar.z);
      propsGroup.add(p.obj);
      addShadowProxy(L.altar.x, ALTAR_PLINTH_TOP + L.altar.height * 0.5, L.altar.z, 2.35, L.altar.height, 1.05);
      const bb = new THREE.Box3().setFromObject(p.obj);
      altarTopY = bb.max.y; altarBB = bb;
      groundChecks.push({ id: 'altar', label: '석제 제단 (b16-prop-stone-altar)', surfaceY: ALTAR_PLINTH_TOP, obj: p.obj, _key: 'altar' });
      stats.glbs += 1; stats.glbTris += countGlbTris(p.obj);
      stats.fallbackCount = Math.max(0, (stats.fallbackCount || 0) - 1);
      return 'glb';
    }
    const f = buildAltarFallback();
    altarTopY = f.bb.max.y; altarBB = f.bb;
    stats.fallbackCount = (stats.fallbackCount || 0) + 1;
    return 'fallback';
  }
  function placeLanternAsset(src) {
    removeFallbackFor('lantern');
    let obj = null, h = L.lantern.height;
    if (src) {
      capSceneTextures(src, GLB_CAP.default);
      const p = normalizeProp(src, { height: L.lantern.height, tone: 'gold' });
      placeProp(p, L.lantern.x, altarTopY, L.lantern.z - 0.02);
      propsGroup.add(p.obj);
      addShadowProxy(L.lantern.x, altarTopY + L.lantern.height * 0.5, L.lantern.z, 0.5, L.lantern.height, 0.5);
      groundChecks.push({ id: 'lantern', label: '황금 성물 등불 (relic-lantern-stage3)', surfaceY: +altarTopY.toFixed(4), obj: p.obj, _key: 'lantern' });
      stats.glbs += 1; stats.glbTris += countGlbTris(p.obj);
      stats.fallbackCount = Math.max(0, (stats.fallbackCount || 0) - 1);
      obj = p.obj;
    } else {
      obj = buildLanternFallback().obj;
      stats.fallbackCount = (stats.fallbackCount || 0) + 1;
    }
    if (!lanternPlaced) {
      lanternPlaced = true;
      glowPoints.big.push([L.lantern.x, altarTopY + L.lantern.height * 0.52, L.lantern.z + 0.28]);
      lanternLight.position.set(L.lantern.x, altarTopY + L.lantern.height * 0.6 + 0.25, L.lantern.z + 0.55);
    } else {
      lanternLight.position.set(L.lantern.x, altarTopY + L.lantern.height * 0.6 + 0.25, L.lantern.z + 0.55);
    }
    /* 제단 촛대 2구 (등불 좌우 · 절차 금·밀랍·불꽃) — 1회만 */
    if (!candlesBuilt && altarBB) {
      candlesBuilt = true;
      const acB = new Batch('CathedralAltarCandles');
      const acz = altarBB.max.z - 0.36, acy = altarTopY, acx0 = (altarBB.min.x + altarBB.max.x) / 2, acw = (altarBB.max.x - altarBB.min.x) * 0.30;
      for (const sx of [-1, 1]) {
        const acx = acx0 + sx * acw;
        acB.add('gold', cylG(0.075, 0.115, 0.05, 10), acx, acy + 0.025, acz);
        acB.add('gold', cylG(0.035, 0.075, 0.11, 10), acx, acy + 0.105, acz);
        acB.add('wax', cylG(0.028, 0.032, 0.30, 8), acx, acy + 0.31, acz);
        for (const a of [0, Math.PI / 2]) acB.add('flame', new THREE.PlaneGeometry(0.13, 0.26), acx, acy + 0.60, acz, 0, a, 0);
      }
      const acm = acB.finalize({ gold: mats.gold, wax: mats.wax, flame: mats.flame }, { shadowKeys: { gold: { cast: false, receive: true }, wax: { cast: false, receive: true }, flame: { cast: false, receive: false } } });
      acm.name = 'CathedralAltarCandles'; acm.traverse((o) => { o.castShadow = false; });
      group.add(acm); stats.tris += acm.userData.tris;
      acm.updateMatrixWorld(true);
      groundChecks.push({ id: 'altar-candles', label: '제단 촛대 2구', surfaceY: +acy.toFixed(4), fixedMinY: +new THREE.Box3().setFromObject(acm).min.y.toFixed(4), fixedMaxY: +new THREE.Box3().setFromObject(acm).max.y.toFixed(4), _key: 'lantern' });
    }
    return src ? 'glb' : 'fallback';
  }
  function placePriestAsset(src) {
    capSceneTextures(src, GLB_CAP.default);
    const p = normalizeProp(src, { height: L.priest.height, tone: 'slight' });
    p.obj.rotation.y = Math.PI + L.priest.yaw;
    placeProp(p, L.priest.x, L.priest.standY, L.priest.z);
    propsGroup.add(p.obj);
    addShadowProxy(L.priest.x, L.priest.standY + L.priest.height * 0.5, L.priest.z, 0.72, L.priest.height, 0.55);
    groundChecks.push({ id: 'priest', label: '대성당 대사제 (merc-healer-priest)', surfaceY: +L.priest.standY.toFixed(3), obj: p.obj, _key: 'priest' });
    stats.glbs += 1; stats.glbTris += countGlbTris(p.obj);
    return 'glb';
  }
  function placeBrazierAsset(src) {
    const BH = 2.05;
    removeFallbackFor('brazier');
    if (src) {
      capSceneTextures(src, GLB_CAP.default);
      for (const b of L.braziers) {
        const p = normalizeProp(src, { height: BH, tone: 'slight' });
        p.obj.rotation.y = Math.PI + (b.x > 0 ? 0.5 : -0.45);
        placeProp(p, b.x, 0, b.z);
        propsGroup.add(p.obj);
        addShadowProxy(b.x, BH * 0.5, b.z, 0.85, BH, 0.85);
        groundChecks.push({ id: 'brazier-' + (b.x < 0 ? 'L' : 'R'), label: '보조 화로 ' + (b.x < 0 ? '좌' : '우') + ' (b24-arden-brazier-tall)', surfaceY: 0, obj: p.obj, _key: 'brazier' });
        stats.glbs += 1; stats.glbTris += countGlbTris(p.obj);
        stats.braziers += 1;
      }
      stats.fallbackCount = Math.max(0, (stats.fallbackCount || 0) - 1);
    } else {
      L.braziers.forEach((b, i) => buildBrazierFallback(b, i));
      stats.braziers += L.braziers.length;
      stats.fallbackCount = (stats.fallbackCount || 0) + 1;
    }
    /* 절차 불꽃 · 글로우 — 1회만 */
    if (!brazierFxBuilt) {
      brazierFxBuilt = true;
      const fb = new Batch('CathedralBrazierFx');
      for (const b of L.braziers) {
        const topY = BH - 0.34;
        for (const [a, w, h, oy, ox, oz] of [[0, 1.12, 1.24, 0.50, 0, 0], [Math.PI / 2, 1.12, 1.24, 0.50, 0, 0], [0.7, 0.64, 0.86, 0.34, 0.14, 0.09], [1.9, 0.64, 0.88, 0.36, -0.13, -0.08]]) {
          const fg = new THREE.PlaneGeometry(w, h);
          fb.push('flame', fg, trsM(b.x + ox, topY + oy, b.z + oz, 0, a, 0));
        }
        glowPoints.big.push([b.x, topY + 0.48, b.z]);
      }
      const fx = fb.finalize({ flame: mats.flame }, { shadowKeys: { flame: { cast: false, receive: false } } });
      fx.name = 'CathedralBrazierFlames'; fx.renderOrder = 4;
      fx.traverse((o) => { o.castShadow = false; o.receiveShadow = false; });
      group.add(fx);
      stats.tris += fx.userData.tris;
    }
    return src ? 'glb' : 'fallback';
  }

  function finalizeAssetStatus() {
    assetStatus.loaded = Object.keys(glbStats.loaded);
    assetStatus.failed = Object.assign({}, glbStats.failed);
    assetStatus.fallback = Object.keys(glbStats.fallback);
    assetStatus.missing = Object.keys(glbStats.missing);
    const failedCount = Object.keys(assetStatus.failed).length;
    assetStatus.degraded = failedCount > 0 || assetStatus.fallback.length > 0 || assetStatus.missing.length > 0;
    assetStatus.requiredMissing = Object.keys(ASSET_DEPS).filter((k) => ASSET_DEPS[k].required && !glbStats.loaded[k] && !glbStats.fallback[k]);
    assetStatus.requiredFallback = Object.keys(glbStats.fallback).filter((k) => ASSET_DEPS[k].required);
    assetStatus.ok = failedCount === 0 && assetStatus.requiredMissing.length === 0;   /* 정상 통과 = 전 자산 GLB 성공 */
    assetStatus.state = assetStatus.ok ? 'full' : (assetStatus.requiredMissing.length ? 'failed' : 'degraded');
    assetStatus.perAsset = Object.keys(ASSET_DEPS).reduce((o, k) => { o[k] = { required: !!ASSET_DEPS[k].required, status: glbStats.loaded[k] ? 'glb' : (glbStats.fallback[k] ? 'fallback' : (glbStats.missing[k] ? 'missing' : 'pending')) }; return o; }, {});
    assetStatus.gens = loadGen; assetStatus.retries = retryCount; assetStatus.disposed = sceneDisposed; assetStatus.at = Date.now();
    stats.glbLoaded = assetStatus.loaded; stats.glbFailed = assetStatus.failed; stats.glbFallback = assetStatus.fallback; stats.glbMissing = assetStatus.missing;
    stats.assetStatus = assetStatus; stats.degraded = assetStatus.degraded; stats.readyState = assetStatus.state; stats.fallbackCount = stats.fallbackCount || 0;
    return assetStatus;
  }

  async function loadProps(onProgress = () => {}, onlyKeys) {
    if (sceneDisposed) return finalizeAssetStatus();
    const gen = ++loadGen;
    const loader = new GLTFLoader();
    const keys = Array.isArray(onlyKeys) && onlyKeys.length ? onlyKeys : Object.keys(GLB);
    let done = 0; const res = {};
    await Promise.all(keys.map(async (k) => {
      try {
        const gltf = await loader.loadAsync(GLB[k]);
        if (sceneDisposed || gen !== loadGen) { try { disposeObjectTree(gltf.scene); } catch (e) { /* noop */ } }
        else { glbStats.loaded[k] = true; delete glbStats.failed[k]; delete glbStats.fallback[k]; delete glbStats.missing[k]; res[k] = gltf.scene; }
      } catch (e) {
        if (!sceneDisposed && gen === loadGen) { delete glbStats.loaded[k]; glbStats.failed[k] = String(e && e.message || e).slice(0, 160); }
      }
      done += 1; try { onProgress(done / keys.length); } catch (e) { /* noop */ }
    }));
    /* async 취소/세대 가드 — 로드 중 dispose 되었거나 새 세대가 시작되면 씬에 붙이지 않는다 */
    if (sceneDisposed || gen !== loadGen) {
      for (const k of Object.keys(res)) { try { disposeObjectTree(res[k]); } catch (e) { /* noop */ } }
      return finalizeAssetStatus();
    }

    /* ① 석제 제단 — GLB 실패 시 절차 대체(높이 1.22m 동일) */
    if (res.altar || !glbStats.loaded.altar) {
      const st = placeAltarAsset(res.altar || null);
      if (st === 'fallback') { glbStats.fallback.altar = 'procedural-stone-altar'; }
    }
    /* ② 황금 성물 등불 — altarTopY 위(실패 시 대체 제단 상면 2.22m) = 높이 일관 */
    if (res.lantern || !glbStats.loaded.lantern) {
      const st = placeLanternAsset(res.lantern || null);
      if (st === 'fallback') { glbStats.fallback.lantern = 'procedural-relic-lantern'; }
    }
    /* ③ 대사제 (선택) — 실패 시 생략(missing) */
    if (res.priest) { placePriestAsset(res.priest); }
    else if (!glbStats.loaded.priest) { glbStats.missing.priest = true; }
    /* ④ 보조 화로 2기 — 실패 시 절차 대체(2.05m 동일) + 절차 불꽃 */
    if (res.brazier || !glbStats.loaded.brazier) {
      const st = placeBrazierAsset(res.brazier || null);
      if (st === 'fallback') { glbStats.fallback.brazier = 'procedural-brazier'; }
    }
    /* 화로 + 등불 빅 글로우 (1 Points 드로우콜) — 1회만 */
    if (!glowBigPts && glowPoints.big.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(glowPoints.big.flat(), 3));
      const m = new THREE.PointsMaterial({ map: texGlow, color: 0xffb25c, size: 3.4, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
      glowBigPts = new THREE.Points(g, m); glowBigPts.frustumCulled = false; glowBigPts.renderOrder = 5; group.add(glowBigPts); dyn.glowMats.push(m);
    }
    flushProxy();
    stats.glbTexDownscaled = glbStats.texDownscaled; stats.glbTexCapMB = +glbStats.capMB.toFixed(2); stats.glbTexCap = GLB_CAP.default;
    return finalizeAssetStatus();
  }

  /* 실패 자산 재시도 — 대체 모델을 제거하고 GLB 로 교체. 성공 시 degraded 해소 */
  async function retryAssets(onProgress) {
    if (sceneDisposed) return finalizeAssetStatus();
    const failedKeys = Object.keys(GLB).filter((k) => !glbStats.loaded[k]);
    if (!failedKeys.length) return finalizeAssetStatus();
    retryCount += 1;
    return loadProps(onProgress || (() => {}), failedKeys);
  }

  /* ── 3.20 POI · 충돌 · 지면 ── */
  const pois = [
    { id: 'priest', name: '대성당 대사제', x: L.priest.x, z: L.priest.z, r: 2.7,
      lines: [
        '아덴의 등불을 이어 온 순례 기사여, 대성당에 온 것을 환영하오.\n이 성소의 등불은 사라진 왕의 밤에도 꺼지지 않았소.',
        '왕께서 사라진 그 밤, 나는 이 제단 앞에서 마지막 예배를 드렸소.\n기록에 남은 것은 「성벽 아래 봉인이 풀렸다」는 한 줄뿐이오.',
        '성벽은 흔들리고 지하수로의 봉인이 약해졌소.\n이 등불의 축복을 받아 가시오 — 아덴의 남은 불씨는 그대의 손에 있소.'
      ] },
    { id: 'altar', name: '황금 성물 등불 제단', x: L.altar.x, z: L.altar.z + 0.35, r: 3.1,
      text: '빛나는 황금 성물 등불이 석제 제단 위에서 은은히 타오릅니다.\n등불 앞에 손을 모으자, 상처 입은 마음이 잠시 가라앉는 듯합니다.\n— 아덴의 축복이 그대의 길에 함께하기를.' }
  ];
  stats.pois = pois.length;

  const circles = [];
  for (const side of [-1, 1]) for (const z of L.colZ) circles.push({ x: side * L.naveHalf, z, r: 1.16 });
  for (const b of L.braziers) circles.push({ x: b.x, z: b.z, r: 0.72 });
  for (const c of L.candelabras) circles.push({ x: c.x, z: c.z, r: 0.46 });
  circles.push({ x: L.priest.x, z: L.priest.z, r: 0.56 });
  circles.push({ x: L.lectern.x, z: L.lectern.z, r: 0.68 });
  const boxes = [
    { x0: -1.36, x1: 1.36, z0: -18.44, z1: -16.28 }   // 석제 제단 (실측 BB ±1.29 · z −18.39~−16.31)
  ];
  for (const side of [-1, 1]) {
    const [a0, a1] = L.pew.naveX; const x0 = side < 0 ? -a1 : a0, x1 = side < 0 ? -a0 : a1;
    for (const z of L.pew.naveRowsZ) boxes.push({ x0, x1, z0: z - 0.5, z1: z + 0.5 });
    const [b0, b1] = L.pew.aisleX; const y0 = side < 0 ? -b1 : b0, y1 = side < 0 ? -b0 : b1;
    for (const z of L.pew.aisleRowsZ) boxes.push({ x0: y0, x1: y1, z0: z - 0.5, z1: z + 0.5 });
  }
  stats.colliders = circles.length + boxes.length;

  function blocked(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return true;   /* DOT 04:30 P0 — NaN/Infinity 좌표는 항상 차단 */
    if (x < -(L.aisleOuterX - 0.72) || x > (L.aisleOuterX - 0.72)) return true;
    if (z < L.zBack + 0.85 || z > L.zFront - 0.72) return true;
    if (z < -11.55 && Math.abs(x) > L.wallIn - 0.58) return true;   // 뒷벽 구간: 아케이드 벽(측랑 없음)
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

  /* ── 3.21 업데이트 ── */
  function update(dt) {
    /* DOT 04:30 P0 — 유효 dt/좌표 guard: NaN·Infinity·음수 dt 는 영구 오염(PointsMaterial.opacity NaN)을 막기 위해 무시 */
    if (typeof dt !== 'number' || !Number.isFinite(dt) || dt < 0) return;
    if (dt > 0.25) dt = 0.25;
    if (!Number.isFinite(timeRef.t)) timeRef.t = 0;
    const t0 = timeRef.t + dt;
    if (!Number.isFinite(t0)) { timeRef.t = 0; return; }
    timeRef.t = t0;
    const t = timeRef.t;
    for (const l of dyn.lights) {
      const f = 0.86 + 0.09 * Math.sin(t * l.speed + l.phase) + 0.05 * Math.sin(t * l.speed * 2.3 + l.phase * 1.7);
      l.light.intensity = l.base * f;
    }
    lanternLight.intensity = 16 * (0.93 + 0.05 * Math.sin(t * 4.1) + 0.03 * Math.sin(t * 9.7));
    mats.flame.opacity = 0.90 + 0.07 * Math.sin(t * 11.0) + 0.03 * Math.sin(t * 17.3);
    for (const m of dyn.glowMats) {
      if (!m || m.opacity === undefined) continue;
      /* userData={} truthy / base undefined 반례 수정 — 유한한 base 를 반드시 확보 */
      if (!m.userData || typeof m.userData !== 'object') m.userData = {};
      if (!Number.isFinite(m.userData.base)) m.userData.base = Number.isFinite(m.opacity) ? m.opacity : 0.5;
      const v = m.userData.base * (0.92 + 0.08 * Math.sin(t * 9.0 + 1.3));
      m.opacity = Number.isFinite(v) ? v : m.userData.base;
    }
    shaftMat.opacity = 0.15 + 0.02 * Math.sin(t * 0.55);
    bannerWave.value = t;   // v1.2 왕실 깃발 미세 공기 흔들림
    if (dyn.dust) {
      const p = dyn.dust.geometry.attributes.position, base = dyn.dustBase;
      for (let i = 0; i < base.length; i++) {
        const b = base[i]; const s = b[4];
        const nx = b[0] + Math.sin(t * s + b[3]) * 0.55, ny = b[1] + Math.sin(t * s * 0.6 + b[3] * 1.7) * 0.42, nz = b[2] + Math.cos(t * s * 0.8 + b[3]) * 0.5;
        if (Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)) p.setXYZ(i, nx, ny, nz);
      }
      p.needsUpdate = true;
    }
  }

  /* ── 3.22 바닥 밀착 · 실측 높이 ── */
  function getGroundContact() {
    const out = [];
    for (const it of groundChecks) {
      let minY = it.fixedMinY, maxY = it.fixedMaxY;
      if (it.obj) { it.obj.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(it.obj); minY = +bb.min.y.toFixed(4); maxY = +bb.max.y.toFixed(4); }
      out.push({ id: it.id, label: it.label, minY, surfaceY: +it.surfaceY.toFixed(3), delta: +(minY - it.surfaceY).toFixed(4),
        maxY: maxY != null ? +maxY.toFixed(4) : null, height: maxY != null ? +(maxY - it.surfaceY).toFixed(3) : null });
    }
    return out;
  }
  /* 대표 오브젝트 실척 높이 비교표 (알현실 v3 표준) */
  function getObjectHeights() {
    const g = getGroundContact();
    const ids = ['altar', 'lantern', 'priest', 'candelabra-L', 'candelabra-R', 'pew-nave-L-1', 'pew-aisle-L-1', 'brazier-L', 'brazier-R', 'lectern', 'altar-candles'];
    return ids.map((id) => { const x = g.find((v) => v.id === id); return x ? { id, label: x.label, height: x.height, surfaceY: x.surfaceY, maxY: x.maxY } : { id, missing: true }; });
  }

  /* ── 3.23 반환 API ── */
  const anchors = {
    spawn: L.spawn, altar: L.altar, lantern: L.lantern, priest: L.priest, candelabras: L.candelabras, braziers: L.braziers, lectern: L.lectern,
    dais: { x: 0, z: DAIS.z1, topY: DAIS.topY }, stepFrontZ: STEP_FRONT_Z, rose: L.rose, lancets: L.lancets
  };
  function getStats() {
    return {
      module: stats.module, version: stats.version,
      columns: stats.columns, arches: stats.arches, vaultBays: stats.vaultBays, ribs: stats.ribs, windows: stats.windows, rose: stats.rose, lancets: stats.lancets,
      aisleWindows: stats.aisleWindows, clereWindows: stats.clereWindows, sconces: stats.sconces, braziers: stats.braziers, candelabras: stats.candelabras,
      pews: stats.pews, steps: stats.steps, pois: stats.pois, colliders: stats.colliders,
      glbs: stats.glbs, glbTris: stats.glbTris, glbLoaded: stats.glbLoaded || [], glbFailed: stats.glbFailed || {},
      glbFallback: stats.glbFallback || [], glbMissing: stats.glbMissing || [], fallbackCount: stats.fallbackCount || 0,
      assetStatus: stats.assetStatus || assetStatus, degraded: !!stats.degraded, readyState: stats.readyState || assetStatus.state,
      tris: Math.round(stats.tris), perKey: stats.perKey, aoQuads: stats.aoQuads || 0,
      pilasters: stats.pilasters, dadoPanels: stats.dadoPanels, sconceGlowPools: stats.sconceGlowPools, floorInlay: stats.floorInlay,
      glassHalo: stats.glassHalo, glassPatches: stats.glassPatches,
      banners: stats.banners, bannerBackWall: stats.bannerBackWall, bannerColumns: stats.bannerColumns, bannerAisle: stats.bannerAisle, bannerSpandrels: stats.bannerSpandrels,
      bannerHeraldry: {
        source: 'PR #990 d73446c6', helper: 'arden_royal_heraldry@' + ROYAL_HERALDRY_VERSION,
        texture: texBanner.name, w: texBanner.image ? texBanner.image.width : 0, h: texBanner.image ? texBanner.image.height : 0,
        alphaCutout: !!mats.banner.alphaTest, alphaTest: mats.banner.alphaTest, anisotropy: texBanner.anisotropy,
        material: mats.banner.name, materialType: mats.banner.type, emissive: mats.banner.emissiveIntensity,
        shared: { materialCount: 1, textureCount: 1, drawCallsAdded: 1 },
        banners: stats.banners,
        panels: { backWall: stats.bannerBackWall, columns: stats.bannerColumns, aisleWalls: stats.bannerAisle, spandrels: stats.bannerSpandrels },
        geometry: { clothSegX: 8, clothSegY: 9, clothTrisPerPanel: 144, aspect: '2:3', bannerTris: stats.perKey.banner || 0 },
        indoor: { waveShader: typeof mats.banner.onBeforeCompile === 'function', cacheKey: mats.banner.customProgramCacheKey ? mats.banner.customProgramCacheKey() : '', uniform: 'uBannerTime', value: +bannerWave.value.toFixed(3), amplitude: 0.16, speed: 0.55, style: 'subtle-indoor-air-drift' }
      },
      ground: getGroundContact(), heights: getObjectHeights(),
      ashlarMeanRGB: texAshlar.meanRGB, floorMeanRGB: texFloor.meanRGB, oakMeanRGB: texOak.meanRGB,
      texMetrics: {
        ashlar: { roughMean: texAshlar.roughMean, roughMin: texAshlar.roughMin, roughMax: texAshlar.roughMax },
        floor: { roughMean: texFloor.roughMean, roughMin: texFloor.roughMin, roughMax: texFloor.roughMax },
        oak: { roughMean: texOak.roughMean, roughMin: texOak.roughMin, roughMax: texOak.roughMax },
        floorMat: mats.floor.type, floorClearcoat: mats.floor.clearcoat ?? null, glassMat: mats.glass.type, glassEmissive: mats.glass.emissiveIntensity
      },
      env: { hemi: hemi.intensity, sun: sun.intensity, sunPos: sun.position.toArray().map((v) => +v.toFixed(2)) },
      roof: { wallTop: L.wallTop, vaultApex: L.vaultApex, aisleCeil: L.aisleCeil },
      altarBox: altarBB ? { minX: +altarBB.min.x.toFixed(3), maxX: +altarBB.max.x.toFixed(3), minZ: +altarBB.min.z.toFixed(3), maxZ: +altarBB.max.z.toFixed(3), maxY: +altarBB.max.y.toFixed(3) } : null,
      perf: { glbTexDownscaled: stats.glbTexDownscaled, glbTexCapMB: stats.glbTexCapMB, glbTexCap: stats.glbTexCap }
    };
  }
  function dispose() {
    if (sceneDisposed) return;
    sceneDisposed = true; loadGen += 1;   /* 늦게 도착하는 GLB 는 세대 가드로 재부착 0 */
    assetStatus.disposed = true;
    group.traverse((o) => { if (o.isMesh) { if (o.geometry) o.geometry.dispose(); } });
    for (const k of Object.keys(mats)) mats[k].dispose && mats[k].dispose();
    for (const t of ownedTextures) t && t.dispose && t.dispose();
  }

  const ready = loadProps(opts.onProgress || (() => {}));

  return {
    group, ready, update, blocked, groundHeight, pois, anchors, circles, boxes, mats, sun, hemi, fill,
    getStats, getGroundContact, getObjectHeights, groundChecks, dispose, retryAssets, assetStatus: () => finalizeAssetStatus(), readyState: () => finalizeAssetStatus(),
    version: MODULE_VERSION, moduleId: MODULE_ID,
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

export default Object.freeze({ MODULE_ID, MODULE_VERSION, CATHEDRAL_LAYOUT, createArdenCathedral, estimateTextureVramMB });
