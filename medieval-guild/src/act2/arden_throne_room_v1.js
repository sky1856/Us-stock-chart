/* ═════════════════════════════════════════════════════════════════════════════
   《다크 솔트 : 꺼져가는 등불의 순례》 2막 — 아덴 왕성 알현실 (Throne Hall) 전용 3D 씬
   src/act2/arden_throne_room_v1.js  (2026-12-29 · 신규 격리 모듈 · act2_arden.html / act1_* 0줄 수정)

   기준 시안: downloads/arden-throne-3-honest-webgl.png (3안 · 다크엔진 WebGL 실구현 기준) + v3.5 시안
     · downloads/throne-option-1-royal-blue-gold.png (백석+금장+로열 블루 벨벳 새 왕좌)
     · downloads/crown-option-1-sapphire-tiara.png (사파이어 슬림 골드 티아라)
     · 사용자 지시 "그리고 알현실은 그냥 유리창으로해" · "교회도 아니고" → 스테인드글라스 제거 · 맑은 투명 고딕 유리창
     · 밝은 백회암 열주(5쌍) + 아치 측랑 + 리브 천장 볼트 + 고딕 창 3개(뒷벽)
     · 아이보리-그레이 대리석 격자 타일 + 로열 블루/금 카펫 러너 + 4단 단상 + 새 왕좌 GLB (v3.5)
     · 보유 .glb 재사용 (절차 도형 신규 생성 0):
         왕좌   assets/models/batch24/b24-arden-royal-throne-royalblue-sf3d.glb (v3.5 시안 1안)
         화로   assets/models/batch24/b24-arden-brazier-tall-sf3d.glb  (단상 앞 좌·우 2기)
         근위   assets/models/batch16/b16-npc-castle-guard-sf3d.glb    (은·청·금 · 양옆 2명)
         인장함 assets/models/batch24/b24-arden-royal-crest-seal-sf3d.glb (단상 옆 왕실 봉랍함)
         공주   princess-arden-v6-body/head (HTML 에서 3파츠 조립 · 이 모듈은 앵커 좌표 제공)
   반환 API: group · ready(Promise) · update(dt) · blocked(x,z) · groundHeight(x,z) · pois · anchors · getStats() · getGroundContact() · dispose()
   좌표: X 좌우 · Z 깊이(입구 +Z → 왕좌 −Z) · Y 위. 바닥 y=0, 단상 top y=0.72.

   ── v3.7 (2026-12-30 · 사용자 "실내도 깃발통일" · PR #990 왕실 문장 통일 · MODULE_VERSION 1.5.0) ──
     ① 깃발 전면 교체: 구형 256×512 단순 문양(금 왕관 + 등불) → PR #990(머지 d73446c6 · 외곽 act2_arden.html)과
        100% 동일한 512×768 고해상도 왕실 고급 문장(4분할 고딕 방패·사자/백합·음영 왕관·월계수·LUX IN TENEBRIS 리본·제비꼬리 금술).
        공유 헬퍼 src/act2/arden_royal_heraldry.js?v=1 (paintRoyalBanner · makeRoyalBannerTexture · applyRoyalBannerCloth) —
        act2_arden.html / arden_outer_city_v1.js 0줄 수정.
     ② 대상 12기 전부: 뒷벽 대형 2(±2.45 · 1.52×2.28) · 열주 배너 4(1.15×1.73) · 측랑 외벽 배너/태피스트리 6(1.95×2.93) ·
        단상 좌우 배너 스탠드 2(0.78×1.17 · 크로스바 0.86 · 술 장식 재배치). 천은 8×9 세그먼트(144 tris) + 정적 주름 + 금 크로스바/구슬.
     ③ 실내 바람: PR #990 버텍스 셰이더를 그대로 쓰되 amplitude 0.16 · speed 0.55 — 아주 미세한 공기 흔들림 + 정적 주름 음영.
     ④ 성능: 공유 'banner' 머티리얼 1장(드로우콜 +0) · 텍스처 1회 생성 재사용 · VRAM +1.4MB(≤50MB 예산) · stats.bannerHeraldry.
   ── v3.6 (2026-12-30 · 3.6차 패스 · PR #981 후속 · MODULE_VERSION 1.4.0) ──
     ① 왕좌: SF3D GLB(b24-arden-royal-throne-royalblue · 내부 yaw 20~30° 틀어짐 · 18,888 tris) 로드 제거 →
        다크엔진(절차 Three.js PBR) 좌우 100% 대칭 정면(0.000°) 왕좌로 신규 제작 (~3,000 tris · x=0 · rotY=0 · 2.28m ·
        폭 ~1.40m · 깊이 ~1.15m · 바닥 밀착 0.000m). 백석/아이보리 고딕 프레임(사각 플루팅 기둥·첨두 피니얼·첨두 아치 박공·
        크라운 금장 피니얼) + 로열 블루 매트 벨벳(다이아몬드 터프팅 텍스처 + 금 단추 · MeshPhysical roughness 0.93 · sheen 0.72 ·
        metalness 0.02) + 브러시드 앤티크 골드(아치 몰딩·기둥 밴드·사자머리·볼류트·프리즈 · metalness 0.85 · roughness 0.30).
     ② 창문: 검은 다이아몬드 납창(감옥 창살) 100% 제거. 하부/중부는 장애물 없는 맑은 통유리(MeshPhysical transparent ·
        opacity 0.16 · clearcoat 1.0) + 얇은 샴페인 골드 세로 멀리언·가로 트랜섬 1줄, 상부 첨두 아치에만 섬세한 고딕 트레이서리
        (2 서브 아치 + 로제트 링 + 쿼트레포일). 유리 뒤 야외 파노라마 백드롭(1024×512): 코발트→연하늘 아침 하늘 + 적운 구름 +
        푸른 능선 3겹 + 아덴성 흰 성곽·푸른 첨탑 + 초록 숲. 바닥 아치 햇살 패치의 다이아 격자 그림자도 제거(멀리언 2 + 트랜섬 1).
     ③ 알현실 풍성함(사용자 "궁안이 좀 썰렁해") — 절차 PBR + 기존 머티리얼 공유 병합(Instanced 대신 재질별 1 드로우콜):
        천장 금장 2단 대형 샹들리에 2기(z −9 · −15 · 체인·촛불 팁 앰버 글로우) · 대리석 기둥 옆 왕실 화분 6기(백석 플루티드 화병 +
        짙은 초록 잎 + 로열 블루·화이트 꽃다발) · 단상 좌우 왕실 배너 스탠드 2기(절차 로열 블루+골드) · 측벽 대형 태피스트리 배너 2장 ·
        카펫 좌우 금장 스탠천 10기 + 로열 블루 벨벳 로프 8스와그(이동·시야 방해 0 · 충돌 원 추가).
   ── v3.5 (2026-12-30 · 3.5차 패스 · PR #980 후속 · MODULE_VERSION 1.3.0) ──
     ① 새 왕좌: b24-arden-royal-throne-royalblue-sf3d.glb (시안 1안 SF3D 변환 · 백석+금장+로열 블루 벨벳)로 완전 교체.
        높이 2.28m · x=0 · rotY=0 · 바닥 밀착 0.000m. applyThroneMatte 를 3분류(로열 블루 벨벳 0.93/0.02 ·
        금장 0.36/0.82 · 백석 0.58/0.02)로 확장 — 벨벳 weave 재채색 · 백석/금장 과노출 0.
     ② 맑은 투명 고딕 유리창: 스테인드글라스(색유리·인물·모자이크) 완전 제거 → 낮 하늘 그라데이션 + 먼 구름 + 햇빛이
        보이는 투명 다이아몬드 납창(quarry glazing) + 얇은 흑철 납선. 프레임은 백회암 아치 몰딩 + 얇은 흑철 멀리언/트랜섬/로제.
     ③ 바닥: 무지개 컬러 반사 패치 제거 → 골든-화이트 아치형 창살 햇살 패치(첨두 아치 실루엣 + 멀리언·격자 그림자) 8장.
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
import { makeRoyalBannerTexture, applyRoyalBannerCloth, ROYAL_HERALDRY_VERSION } from './arden_royal_heraldry.js?v=1';

export const MODULE_ID = 'arden_throne_room_v1';
export const MODULE_VERSION = '1.6.0';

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

/* ⑤ 창밖 풍경 아틀라스 1024×512 — 맑은 아침 하늘 + 구름 + 푸른 능선 + 아덴성 흰 성곽·첨탑 + 초록 숲 (v3.6 통유리 뒤 백드롭)
   v3.6 — 검은 다이아몬드 납창(감옥 창살) 100% 제거. 창 너머 '실제 바깥 풍경'이 맑은 통유리 뒤로 선명하게 비치는 고해상도 야외 파노라마.
   레이아웃: 상단 54% = 코발트→연하늘 아침 하늘 + 햇빛 헤이즈 + 부드러운 적운 구름.
            하단 46% = 푸른 능선 3겹 + 초록 숲 언덕 + 아덴성 흰 성곽(크레넬)·푸른 슬레이트 첨탑 + 전경 수관.
   뒷벽 3창 = 이 아틀라스 전체(파노라마) / 측랑 8창 = 4분할 셀(256×512) 각각. */
function makeOutdoorAtlas() {
  const W = 1024, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  const HZ = H * 0.54;                                   // 지평선 y ≈ 276

  // ── ① 맑은 아침 하늘: 코발트 → 연하늘 → 지평 백광 ──
  const sky = x.createLinearGradient(0, 0, 0, HZ + 34);
  sky.addColorStop(0.00, '#2c6bc6');
  sky.addColorStop(0.16, '#3b7fd6');
  sky.addColorStop(0.38, '#63a0e4');
  sky.addColorStop(0.62, '#9ac4ee');
  sky.addColorStop(0.84, '#d4e7f7');
  sky.addColorStop(1.00, '#f7f9f3');
  x.fillStyle = sky; x.fillRect(0, 0, W, HZ + 40);

  // ── ② 아침 햇빛 헤이즈 (지평 중앙 부근 부드러운 백광) ──
  {
    const sg = x.createRadialGradient(W * 0.46, H * 0.34, 4, W * 0.46, H * 0.34, W * 0.50);
    sg.addColorStop(0.00, 'rgba(255,252,238,0.62)');
    sg.addColorStop(0.34, 'rgba(255,248,226,0.28)');
    sg.addColorStop(1.00, 'rgba(255,246,220,0)');
    x.fillStyle = sg; x.fillRect(0, 0, W, HZ + 40);
  }

  // ── ③ 부드러운 흰 적운 구름 — 겹겹의 원형 퍼프(위 밝고 아래 푸른 그늘) ──
  const cloud = (cx, cy, s, seed) => {
    const n = 7 + Math.floor(hash2i(seed, 1, 91) * 5);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) {
        const px = cx + (hash2i(i, seed, 11) - 0.5) * s * 2.9 + (pass ? s * 0.10 : 0);
        const py = cy + (hash2i(i, seed, 17) - 0.5) * s * 0.55 + (pass ? s * 0.16 : -s * 0.06);
        const r = s * (0.40 + 0.42 * hash2i(i, seed, 23)) * (pass ? 0.82 : 1);
        const rg = x.createRadialGradient(px - r * 0.18, py - r * 0.28, r * 0.08, px, py, r);
        if (pass === 0) {
          rg.addColorStop(0.00, 'rgba(255,255,255,0.96)');
          rg.addColorStop(0.52, 'rgba(252,254,255,0.76)');
          rg.addColorStop(0.84, 'rgba(228,240,252,0.34)');
          rg.addColorStop(1.00, 'rgba(220,235,250,0)');
        } else {
          rg.addColorStop(0.00, 'rgba(198,217,240,0.34)');
          rg.addColorStop(0.70, 'rgba(204,222,244,0.20)');
          rg.addColorStop(1.00, 'rgba(210,226,246,0)');
        }
        x.fillStyle = rg; x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
      }
    }
  };
  const clouds = [[110, 96, 62, 3], [322, 76, 48, 7], [552, 108, 66, 13], [790, 82, 54, 19], [936, 132, 42, 23],
    [212, 170, 34, 29], [648, 178, 36, 31], [52, 152, 30, 37], [468, 196, 28, 41], [864, 206, 26, 43], [380, 148, 26, 47]];
  for (const [cx, cy, s, seed] of clouds) cloud(cx, cy, s, seed);

  // ── ④ 멀리 푸른 능선 3겹 (대기 원근: 멀수록 연하고 푸르게) ──
  const ridge = (baseY, amp, top, bot, seed, phase) => {
    x.beginPath(); x.moveTo(0, H);
    let y0 = baseY;
    for (let px = 0; px <= W; px += 6) {
      const u = px / W;
      const n = tileFbm(mod(u + phase, 1), 0.37, 5, seed, 3) * 0.68 + tileFbm(mod(u + phase * 1.7, 1), 0.61, 11, seed + 7, 2) * 0.32;
      const peak = Math.pow(Math.abs(n - 0.5) * 2, 0.82);         // 뾰족한 산줄기
      const y = baseY - peak * amp + Math.sin(u * Math.PI * 3 + seed) * amp * 0.10;
      if (px === 0) { x.lineTo(0, y); } else x.lineTo(px, y);
      if (px === 0) y0 = y;
    }
    x.lineTo(W, H); x.closePath();
    const g = x.createLinearGradient(0, baseY - amp, 0, baseY + 30);
    g.addColorStop(0, top); g.addColorStop(1, bot);
    x.fillStyle = g; x.fill();
    void y0;
  };
  ridge(HZ + 2, 30, '#9dbcdd', '#86a8cf', 101, 0.13);     // 최원경 — 옅은 하늘빛 능선
  ridge(HZ + 16, 26, '#7ba1cb', '#678dbb', 211, 0.41);    // 원경 — 푸른 능선
  ridge(HZ + 34, 24, '#6a98b8', '#527f95', 307, 0.72);    // 중경 — 청록 능선
  // 지평선 부근 대기 헤이즈
  {
    const hg = x.createLinearGradient(0, HZ - 26, 0, HZ + 56);
    hg.addColorStop(0, 'rgba(238,246,252,0)'); hg.addColorStop(0.5, 'rgba(238,246,252,0.30)'); hg.addColorStop(1, 'rgba(238,246,252,0)');
    x.fillStyle = hg; x.fillRect(0, HZ - 26, W, 82);
  }

  // ── ⑤ 초록 숲 언덕 (구릉 + 수관 블롭) ──
  const hillTop = (px) => HZ + 62 - 16 * Math.sin(px * 0.011 + 0.8) - 8 * Math.sin(px * 0.027 + 2.1);
  {
    x.beginPath(); x.moveTo(0, H);
    for (let px = 0; px <= W; px += 8) x.lineTo(px, hillTop(px));
    x.lineTo(W, H); x.closePath();
    const g = x.createLinearGradient(0, HZ + 30, 0, H);
    g.addColorStop(0.00, '#86ad62');
    g.addColorStop(0.22, '#628f4e');
    g.addColorStop(0.55, '#3d6b3c');
    g.addColorStop(1.00, '#264a2d');
    x.fillStyle = g; x.fill();
    // 수관 블롭 — 밝은 햇빛 잎과 짙은 그늘 잎 (결정론)
    for (let i = 0; i < 900; i++) {
      const px = hash2i(i, 5, 521) * W;
      const top = hillTop(px);
      const d = Math.pow(hash2i(i, 7, 523), 1.25);
      const py = top + 2 + d * (H - top);
      const r = 2.2 + hash2i(i, 11, 527) * 6.5;
      const lit = hash2i(i, 13, 531);
      const a = 0.30 + 0.42 * hash2i(i, 17, 533);
      if (lit > 0.56) {
        x.fillStyle = `rgba(${96 + Math.floor(lit * 46)},${142 + Math.floor(lit * 34)},${74 + Math.floor(lit * 22)},${a.toFixed(3)})`;
      } else {
        x.fillStyle = `rgba(${26 + Math.floor(lit * 26)},${56 + Math.floor(lit * 30)},${34 + Math.floor(lit * 18)},${a.toFixed(3)})`;
      }
      x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
    }
    // 햇빛 받는 능선 초입 풀밭 하이라이트
    for (let i = 0; i < 120; i++) {
      const px = hash2i(i, 19, 541) * W, top = hillTop(px);
      x.fillStyle = `rgba(196,214,128,${(0.10 + 0.16 * hash2i(i, 23, 547)).toFixed(3)})`;
      x.beginPath(); x.ellipse(px, top + 5 + hash2i(i, 29, 549) * 16, 14 + hash2i(i, 31, 551) * 22, 3.2, 0, 0, Math.PI * 2); x.fill();
    }
  }

  // ── ⑥ 아덴성 — 흰 성곽(크레넬) + 푸른 슬레이트 첨탑 + 금장 피니얼 (중앙 창 뒤 · x 360~664) ──
  const stoneWall = (x0, x1, yTop, yBot, crenel = true) => {
    const w = x1 - x0;
    const g = x.createLinearGradient(x0, yTop, x0 + w, yTop);
    g.addColorStop(0.00, '#f6f1e6'); g.addColorStop(0.42, '#ece6d8'); g.addColorStop(0.78, '#d4ccbb'); g.addColorStop(1.00, '#bdb4a2');
    x.fillStyle = g; x.fillRect(x0, yTop, w, yBot - yTop);
    // 둥근 석재 블록 줄눈
    x.strokeStyle = 'rgba(120,112,98,0.22)'; x.lineWidth = 1;
    for (let yy = yTop + 6; yy < yBot; yy += 6) { x.beginPath(); x.moveTo(x0, yy); x.lineTo(x1, yy); x.stroke(); }
    if (crenel) {
      const n = Math.max(2, Math.round(w / 7));
      const bw = w / n;
      for (let i = 0; i < n; i += 2) {
        const bx = x0 + i * bw;
        x.fillStyle = '#f1ece0'; x.fillRect(bx, yTop - 5, bw * 0.62, 5);
        x.fillStyle = 'rgba(130,122,106,0.30)'; x.fillRect(bx + bw * 0.62, yTop - 5, 1, 5);
      }
    }
  };
  const slateRoof = (cx, yBase, hw, h, tipGold = true) => {
    // 푸른 슬레이트 삼각/첨두 지붕 (좌 밝음·우 그늘)
    const g = x.createLinearGradient(cx - hw, yBase - h, cx + hw, yBase);
    g.addColorStop(0.00, '#8fb0d8'); g.addColorStop(0.40, '#5d80b0'); g.addColorStop(0.78, '#3d5c88'); g.addColorStop(1.00, '#2c456b');
    x.fillStyle = g;
    x.beginPath(); x.moveTo(cx - hw, yBase); x.quadraticCurveTo(cx - hw * 0.34, yBase - h * 0.62, cx, yBase - h); x.quadraticCurveTo(cx + hw * 0.34, yBase - h * 0.62, cx + hw, yBase); x.closePath(); x.fill();
    x.strokeStyle = 'rgba(24,38,62,0.42)'; x.lineWidth = 1;
    for (let k = 1; k <= 3; k++) { const yy = yBase - h * k * 0.24; x.beginPath(); x.moveTo(cx - hw * (1 - k * 0.22), yy); x.lineTo(cx + hw * (1 - k * 0.22), yy); x.stroke(); }
    if (tipGold) { x.fillStyle = '#e8c267'; x.beginPath(); x.arc(cx, yBase - h - 2.5, 2.4, 0, Math.PI * 2); x.fill(); x.fillStyle = '#b8893a'; x.fillRect(cx - 0.7, yBase - h - 8, 1.4, 7); }
  };
  const tower = (cx, w, yTop, roofH, flag = false) => {
    stoneWall(cx - w / 2, cx + w / 2, yTop, yTop + 60, true);
    // 창(슬릿)
    x.fillStyle = 'rgba(38,52,78,0.78)';
    for (let k = 0; k < 2; k++) x.fillRect(cx - 1.4, yTop + 10 + k * 16, 2.8, 8);
    slateRoof(cx, yTop - 2, w * 0.66, roofH, true);
    if (flag) { x.fillStyle = '#2c4a8e'; x.beginPath(); x.moveTo(cx + 0.7, yTop - roofH - 9); x.lineTo(cx + 11, yTop - roofH - 6); x.lineTo(cx + 0.7, yTop - roofH - 3); x.closePath(); x.fill(); }
  };
  // 성곽 본체 (원경 서쪽 성채) — 중앙 창 뒤로 보이도록 x 392~636
  stoneWall(388, 640, 318, 372, true);                    // 커튼 월
  stoneWall(430, 598, 304, 340, true);                    // 안쪽 성채 상부
  // 측면 탑 2기 + 중앙 천수각(첨탑) + 소탑 2기
  tower(408, 26, 286, 26, false);
  tower(622, 28, 282, 30, true);
  tower(452, 20, 300, 20, false);
  tower(578, 20, 298, 22, false);
  // 중앙 천수각 — 원통형 백석 탑 + 푸른 첨탑 + 금 피니얼 (아덴성의 상징)
  {
    const cx = 515, w = 44, yTop = 258;
    stoneWall(cx - w / 2, cx + w / 2, yTop, yTop + 78, true);
    x.fillStyle = 'rgba(38,52,78,0.80)';
    for (const wx of [cx - 11, cx, cx + 11]) { x.beginPath(); x.arc(wx, yTop + 24, 2.0, 0, Math.PI * 2); x.fill(); }
    slateRoof(cx, yTop - 2, w * 0.62, 56, true);
    // 작은 종루 링
    x.strokeStyle = '#e8c267'; x.lineWidth = 1.6; x.beginPath(); x.arc(cx, yTop + 8, 7, 0, Math.PI * 2); x.stroke();
  }
  // 멀리 외성 소탑 (좌·우 셀용) — 작고 옅게
  tower(148, 18, 292, 20, false);
  tower(906, 20, 288, 22, true);
  // 안개 원근 — 성곽 위로 옅은 하늘빛 워시
  x.fillStyle = 'rgba(214,232,248,0.16)'; x.fillRect(0, HZ - 20, W, 130);

  // ── ⑦ 전경 수관 밴드(짙은 초록) — 창 하단을 자연스럽게 채움 ──
  {
    const fg = x.createLinearGradient(0, 432, 0, H);
    fg.addColorStop(0, 'rgba(34,66,40,0)'); fg.addColorStop(0.45, 'rgba(30,60,38,0.78)'); fg.addColorStop(1, 'rgba(20,44,30,1)');
    x.fillStyle = fg; x.fillRect(0, 432, W, H - 432);
    for (let i = 0; i < 260; i++) {
      const px = hash2i(i, 3, 561) * W, py = 448 + hash2i(i, 5, 563) * (H - 448);
      const r = 9 + hash2i(i, 7, 567) * 20;
      const lit = hash2i(i, 9, 569);
      x.fillStyle = lit > 0.6 ? `rgba(${58 + Math.floor(lit * 26)},${96 + Math.floor(lit * 26)},${56 + Math.floor(lit * 16)},0.75)` : `rgba(${18 + Math.floor(lit * 16)},${44 + Math.floor(lit * 20)},${30 + Math.floor(lit * 12)},0.86)`;
      x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
    }
  }

  // 톤 통계 — QA: '맑은 아침 하늘·초록 숲·흰 성곽' 검증
  let sr = 0, sg2 = 0, sb = 0, ssat = 0, npx = 0, greenPx = 0, bluePx = 0, whitePx = 0;
  const data = x.getImageData(0, 0, W, H).data;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    sr += r; sg2 += g; sb += b; ssat += mx > 0.001 ? (mx - mn) / mx : 0; npx += 1;
    if (g > r + 0.04 && g > b + 0.04) greenPx += 1;
    if (b > r + 0.05 && b >= g) bluePx += 1;
    if (mn > 0.72 && mx - mn < 0.12) whitePx += 1;
  }
  const t = new THREE.CanvasTexture(cv);
  t.name = 'throne_outdoor_atlas'; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
  t.userData.outdoor = {
    style: 'clear-morning-sky-aden-castle-forest', width: W, height: H, horizonY: +HZ.toFixed(1),
    clouds: clouds.length, ridges: 3, castle: true, forest: true, castleTowers: 6,
    meanRGB: [+(sr / npx).toFixed(4), +(sg2 / npx).toFixed(4), +(sb / npx).toFixed(4)],
    meanSat: +(ssat / npx).toFixed(4), greenPct: +((greenPx / npx) * 100).toFixed(1), bluePct: +((bluePx / npx) * 100).toFixed(1), whitePct: +((whitePx / npx) * 100).toFixed(1)
  };
  return t;
}

/* ⑤c 유리 광택 시트 256×256 (v3.6 통유리 전용 — 얇은 대각선 소프트 화이트 광택 2줄 + 가장자리 두께 하이라이트 + 하단 냉광 반사) */
function makeGlassSheenTexture() {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const x = cv.getContext('2d'); x.clearRect(0, 0, S, S);
  for (const [off, w, a] of [[-6, 56, 0.42], [84, 20, 0.26]]) {
    x.save(); x.translate(S / 2, S / 2); x.rotate(-0.42); x.translate(-S / 2, -S / 2);
    const lg = x.createLinearGradient(off, 0, off + w, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, `rgba(255,255,255,${a})`); lg.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = lg; x.fillRect(off, -S, w, S * 3);
    x.restore();
  }
  x.strokeStyle = 'rgba(255,255,255,0.28)'; x.lineWidth = 5; x.strokeRect(5, 5, S - 10, S - 10);
  const bg = x.createLinearGradient(0, S * 0.55, 0, S);
  bg.addColorStop(0, 'rgba(210,232,255,0)'); bg.addColorStop(1, 'rgba(210,232,255,0.20)');
  x.fillStyle = bg; x.fillRect(0, S * 0.55, S, S * 0.45);
  const t = new THREE.CanvasTexture(cv); t.name = 'throne_glass_sheen'; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/* ⑤b 로열 블루 벨벳 다이아몬드 터프팅 텍스처 256×256 (타일 0.5m — 다이아 쿠션 4 + 금 단추 · v3.6 다크엔진 왕좌 전용)
   map 겸 bumpMap 공용(추가 VRAM 0). 터프팅 볼록 음영(중앙 밝음 → 모서리 짙음) + 45° 주름선 + 금 단추. */
function makeThroneVelvetTexture() {
  const S = 256, P = 128, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const x = cv.getContext('2d');
  x.fillStyle = '#122a5e'; x.fillRect(0, 0, S, S);
  // 다이아몬드 쿠션 4개 (타일 랩 포함 3×3 반복)
  for (let gy = -1; gy <= 2; gy++) for (let gx = -1; gx <= 2; gx++) {
    const cx = gx * P + P / 2, cy = gy * P + P / 2;
    x.save();
    x.beginPath(); x.moveTo(cx, cy - P / 2); x.lineTo(cx + P / 2, cy); x.lineTo(cx, cy + P / 2); x.lineTo(cx - P / 2, cy); x.closePath(); x.clip();
    const g = x.createRadialGradient(cx - 9, cy - 11, 2, cx, cy, P * 0.54);
    g.addColorStop(0.00, '#3d6cc4');
    g.addColorStop(0.36, '#2c55a6');
    g.addColorStop(0.72, '#1b3979');
    g.addColorStop(0.92, '#122a60');
    g.addColorStop(1.00, '#0a1c47');
    x.fillStyle = g; x.fillRect(cx - P / 2, cy - P / 2, P, P);
    // 벨벳 결 (미세 대각 직조)
    x.globalAlpha = 0.06;
    for (let k = -P; k < P; k += 3) { x.strokeStyle = (k % 6 === 0) ? '#8fb2ff' : '#050f2c'; x.lineWidth = 1; x.beginPath(); x.moveTo(cx + k, cy - P / 2); x.lineTo(cx + k + P / 2, cy); x.stroke(); }
    x.restore();
  }
  // 45° 주름선 (다이아 경계: x+y = kP · x−y = kP) — 어두운 골 + 얇은 하이라이트
  x.save(); x.lineCap = 'round';
  for (let k = -3; k <= 5; k++) {
    for (const dir of [1, -1]) {
      const c = k * P;
      // dir=1: y = x + c ... 두 계열 모두 45°
      x.strokeStyle = 'rgba(6,16,44,0.72)'; x.lineWidth = 5;
      x.beginPath();
      if (dir === 1) { x.moveTo(-P, c - P); x.lineTo(2 * P, c + 2 * P); } else { x.moveTo(-P, c + P); x.lineTo(2 * P, c - 2 * P); }
      x.stroke();
      x.strokeStyle = 'rgba(150,182,255,0.16)'; x.lineWidth = 1.4;
      x.beginPath();
      if (dir === 1) { x.moveTo(-P + 4, c - P); x.lineTo(2 * P + 4, c + 2 * P); } else { x.moveTo(-P + 4, c + P); x.lineTo(2 * P + 4, c - 2 * P); }
      x.stroke();
    }
  }
  x.restore();
  // 금 단추 — 격자점 (i·P, j·P) 마다 (랩 포함)
  for (let gy = -1; gy <= 2; gy++) for (let gx = -1; gx <= 2; gx++) {
    const bx = gx * P, by = gy * P;
    const sh = x.createRadialGradient(bx, by, 1, bx, by, 11);
    sh.addColorStop(0, 'rgba(4,10,30,0.80)'); sh.addColorStop(0.6, 'rgba(6,14,38,0.42)'); sh.addColorStop(1, 'rgba(6,14,38,0)');
    x.fillStyle = sh; x.beginPath(); x.arc(bx, by, 11, 0, Math.PI * 2); x.fill();
    const bg = x.createRadialGradient(bx - 2, by - 2.4, 0.6, bx, by, 6.4);
    bg.addColorStop(0.00, '#fff3c4'); bg.addColorStop(0.42, '#e6b85a'); bg.addColorStop(0.84, '#a8762c'); bg.addColorStop(1.00, '#6f4a17');
    x.fillStyle = bg; x.beginPath(); x.arc(bx, by, 6.2, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(70,44,12,0.85)'; x.lineWidth = 1; x.beginPath(); x.arc(bx, by, 6.2, 0, Math.PI * 2); x.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.name = 'throne_velvet_tufted_map'; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2.0, 2.0);            // 0.5m 타일 (UV 미터 기준)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
  t.userData.velvet = { style: 'diamond-tufted-gold-buttons', tileM: 0.5, buttonsPerTile: 4 };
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
/* 바닥 아치형 창살 햇살 패치 (256×256) — 고딕 첨두 아치 창 실루엣 + 샴페인 멀리언 2본·트랜섬 1줄 그림자
   v3.5 — 무지개 스테인드 컬러 패치 제거 → 맑은 따뜻한 자연 햇살(골든-화이트 소프트 광선). 가산 발광.
   v3.6 — 다이아몬드 격자(감옥 창살) 그림자 100% 제거 → 부드럽고 맑은 아치 창살 햇살 패치(멀리언 2 + 트랜섬 1만). */
function makeArchSunPatchTexture() {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const x = cv.getContext('2d'); const img = x.createImageData(S, S); const d = img.data;
  const SPRING = 0.56;                         // sill v=0 .. spring v=0.56 .. apex v=1.0
  const archHalf = (v) => {                    // 높이 v 에서 창의 반폭 (0..0.5) — 고딕 첨두(2차 베지어, control (0.30,1.0))
    if (v <= SPRING) return 0.5;
    const t = 1 - Math.sqrt(Math.max(0, (1 - v) / (1 - SPRING)));
    const xb = 2 * (1 - t) * t * 0.30 + t * t * 0.5;
    return 0.5 - xb;
  };
  for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
    const v = 1 - (py + 0.5) / S, u = (px + 0.5) / S;
    const hw = archHalf(v);
    const edgeIn = (hw - Math.abs(u - 0.5)) * S;               // 아치 윤곽까지 px
    let a = smoothT(0, 12, edgeIn) * smoothT(0, 8, v * S);      // 부드러운 아치 윤곽 · 하단 sill
    // 샴페인 멀리언 2본 (중앙 대창) + 가로 트랜섬 1줄 (spring 높이) — 부드러운 그림자
    const mull = 1 - smoothT(1.6, 5.2, Math.abs(Math.abs(u - 0.5) - 0.17) * S);
    const tr = 1 - smoothT(1.4, 5.0, Math.abs(v - SPRING) * S);
    const bar = Math.max(mull * 0.86, tr * 0.80);
    a *= 1 - 0.84 * bar;
    // 골든-화이트 (위쪽이 살짝 더 따뜻)
    const warm = 0.90 + 0.10 * v;
    const i = (py * S + px) * 4;
    d[i] = 255; d[i + 1] = Math.min(255, Math.round(230 + 14 * warm)); d[i + 2] = Math.min(255, Math.round(184 + 18 * warm));
    d[i + 3] = Math.round(clamp01(a) * 255);
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.name = 'throne_sunpatch_arch'; t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  t.userData.archPatch = { spring: SPRING, mullions: 2, transoms: 1, lattice: 0, warm: 'golden-white' };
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

/* 고딕 아치 창 형상(ShapeGeometry) — 통유리(무맵 · uv 미터) · qa 용 셀 인자 없음 */
function archWindowGeom(W, H, springH) {
  const pts = pointedArchPts(-W / 2, W / 2, springH, H, 8);
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2, 0); shape.lineTo(-W / 2, springH);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.lineTo(W / 2, 0); shape.closePath();
  const g = new THREE.ShapeGeometry(shape, 4);
  const uv = g.attributes.uv, pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / W, pos.getY(i) / H);
  return g;
}

/* 고딕 아치 창 형상 + 사용자 UV 매핑 (야외 백드롭 — 창 모양 그대로 파노라마 잘라 매핑) */
function archWindowGeomUV(W, H, springH, mapUV) {
  const pts = pointedArchPts(-W / 2, W / 2, springH, H, 8);
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2, 0); shape.lineTo(-W / 2, springH);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.lineTo(W / 2, 0); shape.closePath();
  const g = new THREE.ShapeGeometry(shape, 4);
  const uv = g.attributes.uv, pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) { const m = mapUV(pos.getX(i), pos.getY(i)); uv.setXY(i, m[0], m[1]); }
  return g;
}

/* 고딕 원호 첨두 아치 (2원호 · rise 로 첨두 높이 지정) — 트레이서리 서브 아치용 */
function pointedArcPts(a, b, springY, rise, n = 5) {
  const s = b - a, mid = (a + b) / 2, c = 0.75 * s - (rise * rise) / s, R = s - c;
  const cxL = b - c, cxR = a + c, thA = Math.atan2(rise, mid - cxL), out = [];
  for (let i = 0; i <= n; i++) { const t = i / n, th = Math.PI + (thA - Math.PI) * t; out.push([cxL + R * Math.cos(th), springY + R * Math.sin(th)]); }
  const thR = Math.PI - thA;
  for (let i = 1; i <= n; i++) { const t = i / n, th = thR + (0 - thR) * t; out.push([cxR + R * Math.cos(th), springY + R * Math.sin(th)]); }
  return out;
}

/* 사각 쿼드 + 명시 UV 서브렉트 (야외 파노라마 백드롭) */
function quadUV(w, h, u0, v0, u1, v1) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
  return g;
}

/* 지오메트리 최저 y (바닥 밀착 실측용 — 배치 후 월드 좌표 기준) */
function geoMinY(g) {
  const p = g.attributes.position; let m = Infinity;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < m) m = y; }
  return m;
}

/* ═════════════════════════════════════════════════════════════════════════════
   2b. (v3.6) 다크엔진 절차 왕좌 — 좌우 100% 대칭 · 0.000° 정면 · 2.28m · ~3,000 tris
   시안: downloads/throne-option-1-royal-blue-gold.png (백석/아이보리 고딕 프레임 + 금장 + 로열 블루 터프팅 벨벳)
   로컬 좌표: x 좌우(대칭) · y 위(0 = 바닥) · z 깊이(+Z = 정면/카메라). 앵커 (0, DAIS.topY, L.throne.z), rotY = 0.
   ═════════════════════════════════════════════════════════════════════════════ */
function buildDarkEngineThrone(mats) {
  const TB = new Batch('ThroneDarkEngine');
  const add = (k, g, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => TB.add(k, g, x, y, z, rx, ry, rz, sx, sy, sz);
  const push = (k, g, M) => TB.push(k, g, M);
  const box = (k, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => add(k, boxG(w, h, d), x, y, z, rx, ry, rz);

  /* ── 1) 기단(플린스) — 백석 2단 + 금장 테두리 밴드 + 금 프리즈 다이아 5 ── */
  box('ivory', 1.26, 0.070, 1.10, 0, 0.035, 0);                        // 최하단 슬래브 (y 0..0.070) → 바닥 밀착 0.000
  box('ivory', 1.06, 0.090, 0.92, 0, 0.115, 0);                        // 2단 (0.070..0.160)
  box('gold', 1.27, 0.018, 1.11, 0, 0.072, 0);                         // 슬래브 상단 금 밴드
  // 2단 상면 가장자리 금장 테두리 4줄 (전판이 아니라 테두리만 — 백석 상판이 보이게)
  for (const s of [-1, 1]) {
    box('gold', 1.06, 0.020, 0.040, 0, 0.168, s * 0.44);
    box('gold', 0.040, 0.020, 0.84, s * 0.51, 0.168, 0);
  }
  for (let i = -2; i <= 2; i++) add('gold', boxG(0.045, 0.045, 0.016), i * 0.18, 0.115, 0.462, 0, 0, Math.PI / 4);   // 프리즈 다이아 5

  /* ── 2) 앞 기둥(사자머리 받침 기둥) 2기 — 백석 사각 플루팅 + 금 밴드 + 발톱 발 + 금장 사자머리 ── */
  for (const s of [-1, 1]) {
    const px = s * 0.60, pz = 0.32;
    box('ivory', 0.130, 0.680, 0.130, px, 0.17 + 0.34, pz);            // 0.17..0.85
    box('gold', 0.148, 0.034, 0.148, px, 0.235, pz);                    // 하단 금 밴드
    box('gold', 0.148, 0.034, 0.148, px, 0.815, pz);                    // 상단 금 밴드
    for (const fx of [-0.036, 0, 0.036]) box('ivory', 0.016, 0.50, 0.014, px + fx, 0.53, pz + 0.068);   // 플루팅 리브
    // 발톱 발 (구체 + 앞 발가락 콘 3)
    add('ivory', new THREE.SphereGeometry(0.086, 6, 5), px, 0.225, pz + 0.03, 0, 0, 0, 1.0, 0.66, 1.28);
    for (const tx of [-0.045, 0, 0.045]) add('ivory', coneG(0.026, 0.075, 4), px + tx, 0.195, pz + 0.135, Math.PI / 2.15, 0, 0);
    // 금장 사자머리 — 구체 두상 + 주둥이 + 귀 2 + 갈기 링 (짝수 분할 = 좌우 정확 대칭)
    const ly = 0.955, lz = pz + 0.02;
    add('gold', new THREE.SphereGeometry(0.082, 8, 5), px, ly, lz, 0, 0, 0, 0.96, 1.0, 1.04);
    add('gold', new THREE.SphereGeometry(0.036, 6, 4), px, ly - 0.028, lz + 0.075, 0, 0, 0, 1.0, 0.82, 1.0);   // 주둥이
    for (const ex of [-0.052, 0.052]) add('gold', coneG(0.022, 0.048, 4), px + ex, ly + 0.082, lz - 0.005, 0, 0, -ex * 5);
    add('gold', new THREE.TorusGeometry(0.080, 0.020, 4, 10), px, ly + 0.005, lz - 0.035);   // 갈기 링 (XY 평면 · +Z)
  }

  /* ── 3) 뒤 기둥(등받이 측주) 2기 — 백석 사각 플루팅 기둥 + 금 밴드 + 주두 + 첨두 피니얼 ── */
  for (const s of [-1, 1]) {
    const px = s * 0.50, pz = -0.42;
    box('ivory', 0.140, 1.450, 0.140, px, 0.17 + 0.725, pz);            // 0.17..1.62
    for (const by of [0.31, 0.95, 1.545]) box('gold', 0.158, 0.034, 0.158, px, by, pz);
    for (const fx of [-0.038, 0, 0.038]) box('ivory', 0.016, 1.10, 0.014, px + fx, 0.93, pz + 0.073);
    box('ivory', 0.205, 0.060, 0.205, px, 1.675, pz);                   // 아바쿠스 주두 (1.645..1.705)
    box('ivory', 0.130, 0.095, 0.130, px, 1.75, pz);                    // 피니얼 기단 (1.705..1.80)
    add('ivory', coneG(0.092, 0.29, 4), px, 1.80 + 0.145, pz, 0, Math.PI / 4, 0);   // 4각 첨탑 (1.80..2.09)
    add('gold', new THREE.SphereGeometry(0.026, 6, 4), px, 2.092, pz);  // 금 보주 (top ≈ 2.112)
  }

  /* ── 4) 좌석 방석 (로열 블루 매트 벨벳 · 다이아 터프팅 텍스처) ── */
  box('velvet', 0.98, 0.170, 0.66, 0, 0.695, 0.015);                   // 0.61..0.78
  box('velvet', 0.92, 0.038, 0.60, 0, 0.795, 0.005);                   // 도톰한 상판 (top 0.814)
  /* ── 5) 좌석 하부 아프론 + 금 프리즈 + 측면 아프론 ── */
  box('ivory', 1.06, 0.110, 0.80, 0, 0.555, 0.0);                     // 0.50..0.61
  box('gold', 1.00, 0.030, 0.018, 0, 0.555, 0.406);
  for (let i = -2; i <= 2; i++) add('gold', boxG(0.040, 0.040, 0.014), i * 0.19, 0.555, 0.410, 0, 0, Math.PI / 4);
  for (const s of [-1, 1]) box('ivory', 0.060, 0.100, 0.70, s * 0.50, 0.555, 0.0);

  /* ── 6) 등받이 쿠션 (높은 첨두 아치형 · 벨벳 터프팅) — ExtrudeGeometry + 베벨 ── */
  {
    const shape = new THREE.Shape();
    const sp = 1.46, ap = 1.90, hw = 0.40, bot = 0.80;
    shape.moveTo(-hw, bot); shape.lineTo(-hw, sp);
    const pts = pointedArchPts(-hw, hw, sp, ap, 6);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
    shape.lineTo(hw, bot); shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1, curveSegments: 3 });
    push('velvet', g, trsM(0, 0, -0.505));
    // 금 단추 10개 — 터프팅 텍스처 다이아 격자점(0.25m 모듈)에 정확히 정렬 (쿠션 앞면 z ≈ −0.362 · 짝수 분할 대칭)
    const btn = new THREE.SphereGeometry(0.021, 6, 4);
    const rows = [
      [1.00, [-0.25, 0, 0.25]],
      [1.25, [-0.25, 0, 0.25]],
      [1.50, [-0.25, 0, 0.25]],
      [1.75, [0]]
    ];
    for (const [by, xs] of rows) for (const bx of xs) add('gold', btn.clone(), bx, by, -0.362, 0, 0, 0, 1, 1, 0.6);
  }

  /* ── 7) 등받이 아치 프레임 — 백회암 외곽 아치 밴드 + 금장 내곽 필렛 + 수직 프레임 ── */
  {
    const outer = pointedArchPts(-0.47, 0.47, 1.46, 1.965, 6);
    const band = sweepRib(outer, 'xy', -0.548, 0.058, 0.030, 0.5);
    if (band) push('ivory', band);
    const inner = pointedArchPts(-0.412, 0.412, 1.46, 1.875, 6);
    const fillet = sweepRib(inner, 'xy', -0.505, 0.022, 0.022, 0.5);
    if (fillet) push('gold', fillet);
    for (const s of [-1, 1]) {
      box('ivory', 0.080, 0.660, 0.085, s * 0.47, 1.13, -0.548);        // 수직 프레임 (0.80..1.46)
      box('ivory', 0.110, 0.070, 0.115, s * 0.47, 0.825, -0.548);       // 프레임 기단 블록
      box('gold', 0.022, 0.66, 0.020, s * 0.432, 1.13, -0.512);         // 금 필렛 수직 띠
    }
  }

  /* ── 8) 첨두 아치 박공(gable) + 로제트 링 + 크로켓 + 크라운 금장 피니얼 (꼭대기 2.280m) ── */
  {
    const gs = new THREE.Shape();
    gs.moveTo(-0.56, 1.60); gs.lineTo(0, 2.06); gs.lineTo(0.56, 1.60); gs.closePath();
    const hole = new THREE.Path(); hole.absarc(0, 1.775, 0.105, 0, Math.PI * 2, true); gs.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(gs, { depth: 0.050, bevelEnabled: false, curveSegments: 8 });
    push('ivory', g, trsM(0, 0, -0.560));
    add('gold', new THREE.TorusGeometry(0.105, 0.020, 4, 12), 0, 1.775, -0.498);
    // 크로켓 (박공 사면 금 봉오리 3×2)
    for (const s of [-1, 1]) for (const [cx, cy] of [[0.15, 1.937], [0.29, 1.822], [0.43, 1.707]]) add('gold', new THREE.SphereGeometry(0.023, 4, 3), s * cx, cy, -0.548);
    // 크라운 금장 피니얼: 줄기 + 구체 + 중앙 잎(꼭대기 2.280) + 좌우 잎
    add('gold', cylG(0.022, 0.028, 0.070, 6), 0, 2.095, -0.535);
    add('gold', new THREE.SphereGeometry(0.042, 6, 5), 0, 2.150, -0.535);
    add('gold', coneG(0.034, 0.112, 6), 0, 2.224, -0.535);               // 2.168..2.280
    for (const s of [-1, 1]) {
      const an = Math.atan2(s * 0.048, 0.074);
      add('gold', coneG(0.024, 0.088, 6), s * 0.048, 2.19, -0.535, 0, 0, -an);
    }
  }

  /* ── 9) 팔걸이 — 좌우 대칭 곡선 백석 레일 + 벨벳 패드 + 금장 볼류트 스크롤 ── */
  for (const s of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.50, 1.10, -0.40),
      new THREE.Vector3(s * 0.55, 1.03, -0.16),
      new THREE.Vector3(s * 0.59, 0.94, 0.08),
      new THREE.Vector3(s * 0.60, 0.885, 0.28)
    ]);
    add('ivory', new THREE.TubeGeometry(curve, 8, 0.052, 6, false), 0, 0, 0);
    add('velvet', boxG(0.110, 0.030, 0.28), s * 0.575, 1.055, -0.04, 0.36, 0, 0);   // 팔걸이 위 벨벳 패드 (레일 경사를 따라)
    add('gold', new THREE.TorusGeometry(0.050, 0.024, 4, 10), s * 0.675, 0.89, 0.30, 0, Math.PI / 2, 0);   // 금장 볼류트 스크롤
    add('gold', new THREE.SphereGeometry(0.030, 6, 4), s * 0.675, 0.89, 0.30);
  }

  const grp = TB.finalize(
    { ivory: mats.throneIvory, gold: mats.throneGold, velvet: mats.throneVelvet },
    { shadowKeys: { ivory: { cast: true, receive: true }, gold: { cast: true, receive: true }, velvet: { cast: true, receive: true } } }
  );
  grp.name = 'ThroneDarkEngine';
  return grp;
}

/* 다크엔진 왕좌 좌우 대칭 실측 — 앵커 로컬 좌표계에서 x → −x 미러 정점 매칭(2.5cm 허용) + bbox/무게중심 대칭 */
function measureThroneSymmetry(anchor) {
  anchor.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(anchor.matrixWorld).invert();
  const pts = []; const v = new THREE.Vector3();
  anchor.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position; const M = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(M); pts.push(v.x, v.y, v.z); }
  });
  const n = pts.length / 3; let sx = 0, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const cell = 0.025; const grid = new Map();
  const key = (ix, iy, iz) => ix + ',' + iy + ',' + iz;
  for (let i = 0; i < n; i++) {
    const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
    sx += x; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    const k = key(Math.round(x / cell), Math.round(y / cell), Math.round(z / cell));
    let a = grid.get(k); if (!a) { a = []; grid.set(k, a); } a.push(i);
  }
  let matched = 0;
  for (let i = 0; i < n; i++) {
    const mx = -pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
    const ix = Math.round(mx / cell), iy = Math.round(y / cell), iz = Math.round(z / cell);
    let ok = false;
    for (let dx = -1; dx <= 1 && !ok; dx++) for (let dy = -1; dy <= 1 && !ok; dy++) for (let dz = -1; dz <= 1 && !ok; dz++) {
      const a = grid.get(key(ix + dx, iy + dy, iz + dz)); if (!a) continue;
      for (const j of a) { const ex = pts[j * 3] - mx, ey = pts[j * 3 + 1] - y, ez = pts[j * 3 + 2] - z; if (ex * ex + ey * ey + ez * ez <= cell * cell) { ok = true; break; } }
    }
    if (ok) matched += 1;
  }
  return {
    verts: n, mirrorRatio: +(matched / Math.max(1, n)).toFixed(4), centroidX: +(sx / Math.max(1, n)).toFixed(5),
    minX: +minX.toFixed(4), maxX: +maxX.toFixed(4), bboxSymX: +Math.abs(minX + maxX).toFixed(4),
    width: +(maxX - minX).toFixed(3), height: +(maxY - minY).toFixed(3), depth: +(maxZ - minZ).toFixed(3),
    minY: +minY.toFixed(4), maxY: +maxY.toFixed(4)
  };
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
    pilasters: 0, niches: 0, dadoPanels: 0, wallShields: 0, sconceGlowPools: 0, floorInlay: 0, rainbowPatches: 0, sunArchPatches: 0,
    chandeliers: 0, planters: 0, bannerStands: 0, tapestries: 0, stanchions: 0, ropes: 0, traceryMullions: 0, traceryRings: 0, tracerySubArches: 0
  };
  const ownedTextures = [];
  const timeRef = { t: 0 };
  const bannerWave = { value: 0 };   // v3.7 왕실 깃발 미세 공기 흔들림 uBannerTime (update() 가 매 프레임 갱신)
  const dyn = { flames: [], lights: [], glowMats: [], beams: [], dust: null, dustBase: null, pedestals: [] };
  const groundChecks = [];   // 바닥 밀착 실측(QA) — 모든 소품·인형의 min.y - surfaceY 를 잰다

  /* ── 텍스처 · 재질 ── */
  const texAshlar = makeTex(512, (u, v) => paintAshlar(u, v, 311), 3.0, 'throne_ashlar');
  const texTrim = makeTex(256, (u, v) => paintTrim(u, v, 4409), 1.5, 'throne_trim');
  const texFloor = makeTex(512, (u, v) => paintFloorMarble(u, v, 2207), 4.8, 'throne_floor');
  const texCarpet = makeCarpetTexture();
  const texOutdoor = makeOutdoorAtlas();
  const texThroneVelvet = makeThroneVelvetTexture();
  const texGlassSheen = makeGlassSheenTexture();
  // v3.7 PR #990 동일 왕실 고급 문장 (512×768 RGBA · 알파 컷아웃) — 공유 헬퍼 1회 생성 후 12기 배너 전부 재사용
  const texBanner = makeRoyalBannerTexture({ name: 'throne_banner_royal_heraldry', anisotropy: 4, indoor: true, scene: 'throne_room' });
  const texFlame = makeFlameTexture();
  const texGlow = makeGlowTexture();
  const texBeam = makeBeamTexture();
  const texPatch = makeArchSunPatchTexture();
  const texEnv = makeEnvTexture();
  ownedTextures.push(texAshlar.map, texAshlar.bumpMap, texAshlar.roughnessMap, texTrim.map, texTrim.bumpMap, texTrim.roughnessMap,
    texFloor.map, texFloor.bumpMap, texFloor.roughnessMap, texCarpet, texOutdoor, texThroneVelvet, texGlassSheen, texBanner, texFlame, texGlow, texBeam, texPatch, texEnv);

  const mats = {
    wall: new THREE.MeshStandardMaterial({ name: 'throne_white_ashlar_plaster', map: texAshlar.map, bumpMap: texAshlar.bumpMap, bumpScale: 0.14, roughnessMap: texAshlar.roughnessMap, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.32, side: THREE.DoubleSide }),
    vault: new THREE.MeshStandardMaterial({ name: 'throne_vault_ashlar', map: texAshlar.map, bumpMap: texAshlar.bumpMap, bumpScale: 0.12, roughnessMap: texAshlar.roughnessMap, roughness: 1.0, metalness: 0.0, color: 0xdcdde2, envMapIntensity: 0.24, side: THREE.DoubleSide }),
    carved: new THREE.MeshStandardMaterial({ name: 'throne_carved_marble', map: texTrim.map, bumpMap: texTrim.bumpMap, bumpScale: 0.28, roughnessMap: texTrim.roughnessMap, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.32, side: THREE.DoubleSide }),
    // v3 — 폴리시드 대리석: roughnessMap 0.16~0.30 + clearcoat + PMREM 환경반사
    floor: new THREE.MeshPhysicalMaterial({ name: 'throne_floor_marble_polished', map: texFloor.map, bumpMap: texFloor.bumpMap, bumpScale: 0.065, roughnessMap: texFloor.roughnessMap, roughness: 1.0, metalness: 0.02, clearcoat: 0.36, clearcoatRoughness: 0.14, envMapIntensity: 0.96, reflectivity: 0.62 }),
    inlay: new THREE.MeshStandardMaterial({ name: 'throne_floor_inlay_darkgold', color: 0x9e7b45, roughness: 0.36, metalness: 0.72, envMapIntensity: 0.85, side: THREE.DoubleSide }),
    carpet: new THREE.MeshStandardMaterial({ name: 'throne_carpet_royal', map: texCarpet, roughness: 0.94, metalness: 0.0, envMapIntensity: 0.12, side: THREE.DoubleSide }),
    // v3.6 — 맑은 '통유리' (다이아 납창 0): 투명 알파 유리 + clearcoat·환경 반사만. 그 뒤로 야외 파노라마 백드롭이 비친다.
    glass: new THREE.MeshPhysicalMaterial({ name: 'throne_clear_open_glass', color: 0xdfeefc, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.15, reflectivity: 0.55, specularIntensity: 1.0, depthWrite: false, side: THREE.DoubleSide }),
    // v3.6 — 창 너머 맑은 아침 하늘·구름·능선·아덴성 성곽·숲 파노라마 (무광 기본재질 — 밝고 선명하게)
    backdrop: new THREE.MeshBasicMaterial({ name: 'throne_outdoor_clear_sky', map: texOutdoor, color: 0xffffff, toneMapped: true, side: THREE.DoubleSide, fog: false }),
    // v3.6 — 통유리 광택 시트(얇은 대각선 반짝임 · 유리 질감)
    glassSheen: new THREE.MeshBasicMaterial({ name: 'throne_glass_sheen', map: texGlassSheen, color: 0xffffff, transparent: true, opacity: 0.36, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide, toneMapped: true }),
    // v3.6 — 창 트레이서리·멀리언: 얇은 샴페인 골드 (백회암 아치 몰딩과 어우러지는 섬세한 금속)
    champagne: new THREE.MeshStandardMaterial({ name: 'throne_champagne_gold_tracery', color: 0xd9c08a, roughness: 0.34, metalness: 0.62, envMapIntensity: 1.05, side: THREE.DoubleSide }),
    // v3.6 — 왕실 화분 잎사귀: 짙은 초록 (무광)
    leaf: new THREE.MeshStandardMaterial({ name: 'throne_planter_leaf_deepgreen', color: 0x2f5a33, roughness: 0.86, metalness: 0.0, envMapIntensity: 0.18, side: THREE.DoubleSide }),
    // v3.6 — 다크엔진 왕좌 3재질: 백석/아이보리 고딕 프레임 · 브러시드 앤티크 골드 · 로열 블루 매트 벨벳(sheen)
    throneIvory: new THREE.MeshStandardMaterial({ name: 'throne_darkengine_ivory_marble', map: texTrim.map, bumpMap: texTrim.bumpMap, bumpScale: 0.22, roughnessMap: texTrim.roughnessMap, roughness: 0.56, metalness: 0.02, color: 0xf1ebde, envMapIntensity: 0.55 }),
    throneGold: new THREE.MeshStandardMaterial({ name: 'throne_darkengine_antique_gold', color: 0xd3a44e, roughness: 0.30, metalness: 0.85, envMapIntensity: 1.18 }),
    throneVelvet: new THREE.MeshPhysicalMaterial({ name: 'throne_darkengine_royal_velvet', map: texThroneVelvet, bumpMap: texThroneVelvet, bumpScale: 0.16, color: 0xffffff, roughness: 0.93, metalness: 0.02, sheen: 0.72, sheenRoughness: 0.55, sheenColor: new THREE.Color(0x5a86e8), envMapIntensity: 0.35 }),
    // v3 — 밝은 백회암 벽 위에서도 하얗게 타지 않도록 가산(Additive) 대신 일반 알파 혼합의 은은한 워시
    glassGlow: new THREE.MeshBasicMaterial({ name: 'throne_glass_halo', map: texGlow, color: 0xfff8ea, transparent: true, opacity: 0.06, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide, toneMapped: true }),
    sconceGlow: new THREE.MeshBasicMaterial({ name: 'throne_sconce_wall_pool', map: texGlow, color: 0xff9a48, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide, toneMapped: true }),
    // v3 — 벽감·다도 패널: 벽돌 무늬가 없는 매끈한 석회/대리석 회반죽
    recess: new THREE.MeshStandardMaterial({ name: 'throne_niche_plaster_recess', map: texTrim.map, bumpMap: texTrim.bumpMap, bumpScale: 0.12, roughnessMap: texTrim.roughnessMap, roughness: 1.0, metalness: 0.0, color: 0xc8c1b6, envMapIntensity: 0.16, side: THREE.DoubleSide }),
    panel: new THREE.MeshStandardMaterial({ name: 'throne_dado_wainscot_panel', map: texTrim.map, bumpMap: texTrim.bumpMap, bumpScale: 0.09, roughnessMap: texTrim.roughnessMap, roughness: 1.0, metalness: 0.0, color: 0xeee7dc, envMapIntensity: 0.24, side: THREE.DoubleSide }),
    gold: new THREE.MeshStandardMaterial({ name: 'throne_gold', color: 0xd9ab54, roughness: 0.34, metalness: 0.86, envMapIntensity: 1.15, side: THREE.DoubleSide }),
    iron: new THREE.MeshStandardMaterial({ name: 'throne_iron', color: 0x2a2a2e, roughness: 0.58, metalness: 0.62, envMapIntensity: 0.55 }),
    velvet: new THREE.MeshStandardMaterial({ name: 'throne_royal_velvet', color: 0x1f3f86, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.14, side: THREE.DoubleSide }),
    // v3.7 왕실 고급 문장 배너 — PR #990 텍스처 + 버텍스 셰이더 미세 실내 흔들림(amplitude 0.16 · speed 0.55 · 공유 1장 · 드로우콜 +0)
    banner: applyRoyalBannerCloth(new THREE.MeshStandardMaterial({ name: 'throne_banner', map: texBanner, roughness: 0.9, metalness: 0.0, envMapIntensity: 0.14, transparent: false, alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0x0a1530, emissiveIntensity: 0.30 }), bannerWave, { amplitude: 0.16, speed: 0.55, cacheKey: 'indoor-v1' }),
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

  /* ── 3.7 뒷벽 + 맑은 투명 고딕 유리창 3개(v3.5) + 백회암 아치 몰딩 + 얇은 흑철 멀리언/트랜섬/로제 + 필레스터 ── */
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
    { cx: 0, W: 3.05, sill: 4.9, springH: 4.05, H: 6.65, mullions: 2, rose: 0.60 },
    { cx: -4.42, W: 2.05, sill: 5.55, springH: 3.05, H: 5.30, mullions: 1, rose: 0.46 },
    { cx: 4.42, W: 2.05, sill: 5.55, springH: 3.05, H: 5.30, mullions: 1, rose: 0.46 }
  ];
  for (const bw of backWindows) {
    const gGlass = archWindowGeom(bw.W, bw.H, bw.springH);
    B.push('glass', gGlass, trsM(bw.cx, bw.sill, L.zBack + 0.045));
    const pts = pointedArchPts(bw.cx - bw.W / 2, bw.cx + bw.W / 2, bw.sill + bw.springH, bw.sill + bw.H, 10);
    const fr = sweepRib(pts, 'xy', L.zBack + 0.09, 0.14, 0.14, 0.5);
    if (fr) B.push('carved', fr);
    for (const s of [-1, 1]) B.add('carved', boxG(0.19, bw.springH, 0.17), bw.cx + s * (bw.W / 2 + 0.02), bw.sill + bw.springH / 2, L.zBack + 0.09);
    B.add('carved', boxG(bw.W + 0.58, 0.20, 0.28), bw.cx, bw.sill - 0.10, L.zBack + 0.14);
    const zT = L.zBack + 0.10;
    const springYAbs = bw.sill + bw.springH;
    const archH = bw.H - bw.springH;
    // v3.6 — 하부/중부는 장애물 없는 맑은 통유리: 검은 다이아 납창 0. 아주 얇은 샴페인 골드 세로 멀리언(1~2줄) + 가로 트랜섬 1줄만
    const mW = 0.045, mD = 0.06;
    if (bw.mullions === 2) {
      for (const s of [-1, 1]) B.add('champagne', boxG(mW, bw.springH, mD), bw.cx + s * bw.W * 0.17, bw.sill + bw.springH / 2, zT);
      stats.traceryMullions += 2;
    } else {
      B.add('champagne', boxG(mW, bw.springH, mD), bw.cx, bw.sill + bw.springH / 2, zT);
      stats.traceryMullions += 1;
    }
    B.add('champagne', boxG(bw.W, 0.05, mD), bw.cx, springYAbs, zT);
    // 상부 첨두 아치 전용 고딕 트레이서리 — 원호 2 서브 아치 + 로제트 링 + 쿼트레포일 4엽 (섬세한 샴페인 골드)
    const sSub = bw.W / 2 - 0.06, subRise = sSub * 0.84, subApex = springYAbs + subRise;
    const roseY = subApex + bw.rose + 0.02;
    for (const s of [-1, 1]) {
      const a = bw.cx + (s < 0 ? -bw.W / 2 + 0.03 : 0.03), b = bw.cx + (s < 0 ? -0.03 : bw.W / 2 - 0.03);
      const sp = pointedArcPts(a, b, springYAbs, subRise, 5);
      const sfr = sweepRib(sp, 'xy', zT, 0.022, 0.030, 0.5);
      if (sfr) { B.push('champagne', sfr); stats.tracerySubArches += 1; }
    }
    B.push('champagne', new THREE.TorusGeometry(bw.rose, 0.030, 5, 18), trsM(bw.cx, roseY, zT));
    stats.traceryRings += 1;
    for (let q = 0; q < 4; q++) {
      const an = q * Math.PI / 2;
      B.push('champagne', new THREE.TorusGeometry(bw.rose * 0.32, 0.020, 4, 10), trsM(bw.cx + Math.cos(an) * bw.rose * 0.42, roseY + Math.sin(an) * bw.rose * 0.42, zT));
      stats.traceryRings += 1;
    }
    // 창 앞 은은한 낮빛 헤일로(부드러운 엣지 · 1드로우콜에 병합) — 유리 앞쪽
    B.push('glassGlow', new THREE.PlaneGeometry(bw.W * 1.9, bw.H * 1.35), trsM(bw.cx, bw.sill + bw.H * 0.47, L.zBack + 0.075));
    // 유리 광택 시트 — 유리 7mm 앞(통유리 질감 — 얇은 대각선 반짝임)
    B.push('glassSheen', archWindowGeom(bw.W, bw.H, bw.springH), trsM(bw.cx, bw.sill, L.zBack + 0.052));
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

  /* ── 3.8 측랑 외벽 맑은 투명 고딕 유리창 4개씩 (좌/우) + 백회암 아치 몰딩 + 샴페인 골드 고딕 트레이서리 ── */
  const aisleWinZ = [-14.6, -4.6, 5.4, 15.4];
  for (const side of [-1, 1]) {
    let wi = 0;
    for (const z of aisleWinZ) {
      const W = 1.60, sill = 3.95, springH = 1.95, H = 3.50;
      const gGlass = archWindowGeom(W, H, springH);
      // 로컬 x → 월드 z (부호 무관 · 대칭 창), 로컬 y → 월드 y. 좌벽은 +X 법선(Ry +90°), 우벽은 −X 법선(Ry −90°)
      const M2 = new THREE.Matrix4().makeRotationY(side < 0 ? Math.PI / 2 : -Math.PI / 2).setPosition(side * (L.aisleOuterX - 0.045), sill, z);
      B.push('glass', gGlass, M2);
      // 프레임 — 스윕 plane 'zy' 의 offset=x
      const pts = pointedArchPts(z - W / 2 * (side < 0 ? 1 : -1), z + W / 2 * (side < 0 ? 1 : -1), sill + springH, sill + H, 8);
      const ptsSorted = side < 0 ? pts : pts.slice().reverse();
      const fr = sweepRib(ptsSorted, 'zy', side * (L.aisleOuterX - 0.09), 0.12, 0.12, 0.45);
      if (fr) B.push('carved', fr);
      for (const s of [-1, 1]) B.add('carved', boxG(0.14, springH, 0.16), side * (L.aisleOuterX - 0.08), sill + springH / 2, z + s * (W / 2 + 0.02));
      B.add('carved', boxG(0.22, 0.16, W + 0.5), side * (L.aisleOuterX - 0.12), sill - 0.08, z);
      // v3.6 — 얇은 샴페인 골드 멀리언 1줄 + 트랜섬 1줄 + 상부 아치 트레이서리(로제트 링 + 쿼트레포일 4엽). 검은 다이아 납창 0
      const xT = side * (L.aisleOuterX - 0.095);
      B.add('champagne', boxG(0.045, springH, 0.055), xT, sill + springH / 2, z);
      B.add('champagne', boxG(0.045, 0.05, W), xT, sill + springH, z);
      stats.traceryMullions += 1;
      const springYAbs = sill + springH, archH = H - springH;
      const roseY = springYAbs + archH * 0.64, rr = 0.30;
      const Mrot = new THREE.Matrix4().makeRotationY(side < 0 ? Math.PI / 2 : -Math.PI / 2);
      const ring = new THREE.TorusGeometry(rr, 0.026, 5, 12); ring.applyMatrix4(Mrot); ring.translate(xT, roseY, z);
      B.push('champagne', ring); stats.traceryRings += 1;
      for (let q = 0; q < 4; q++) {
        const an = q * Math.PI / 2;
        const lobe = new THREE.TorusGeometry(rr * 0.34, 0.018, 4, 8);
        lobe.applyMatrix4(Mrot); lobe.translate(xT, roseY + Math.cos(an) * rr * 0.44, z + Math.sin(an) * rr * 0.44);
        B.push('champagne', lobe); stats.traceryRings += 1;
      }
      // 측랑 창 앞 은은한 낮빛 헤일로 (유리 앞쪽)
      B.push('glassGlow', new THREE.PlaneGeometry(W * 1.9, H * 1.4), new THREE.Matrix4().makeRotationY(side < 0 ? Math.PI / 2 : -Math.PI / 2).setPosition(side * (L.aisleOuterX - 0.115), sill + H * 0.46, z));
      // 유리 광택 시트 — 유리 7mm 앞
      B.push('glassSheen', archWindowGeom(W, H, springH), new THREE.Matrix4().makeRotationY(side < 0 ? Math.PI / 2 : -Math.PI / 2).setPosition(side * (L.aisleOuterX - 0.052), sill, z));
      stats.windows += 1; wi += 1;
    }
  }

  /* ── 3.8b 야외 파노라마 백드롭 (v3.6) — 통유리 뒤로 맑은 아침 하늘·구름·능선·아덴성 성곽·숲이 선명하게 비친다
       창 모양(아치) 그대로의 백드롭 판을 유리 2.3cm 뒤 · 벽면 앞에 두어 벽에는 새지 않고 창 안으로만 풍경이 보인다 ── */
  {
    let quads = 0;
    // 뒷벽 3창 — 하나의 연속 파노라마(11.9m × 6.9m · x −5.95..5.95 · y 4.75..11.65)를 창별로 잘라 매핑
    for (const bw of backWindows) {
      const Wb = bw.W + 0.10, Hb = bw.H + 0.10, spb = bw.springH + 0.03;
      const g = archWindowGeomUV(Wb, Hb, spb, (lx, ly) => [
        (bw.cx + lx + 5.95) / 11.9,
        (bw.sill - 0.05 + ly - 4.75) / 6.9
      ]);
      B.push('backdrop', g, trsM(bw.cx, bw.sill - 0.05, L.zBack + 0.022));
      quads += 1;
    }
    // 측랑 8창 — 아틀라스 4분할 셀(256×512) 중 창마다 다른 셀
    for (const side of [-1, 1]) {
      let wi = 0;
      for (const z of aisleWinZ) {
        const cell = (wi + (side > 0 ? 1 : 0)) % 4;
        const u0 = cell * 0.25, u1 = u0 + 0.25;
        const Wb = 1.60 + 0.10, Hb = 3.50 + 0.10, spb = 1.95 + 0.03;
        const g = archWindowGeomUV(Wb, Hb, spb, (lx, ly) => {
          const uu = (lx + Wb / 2) / Wb;
          return [side < 0 ? u0 + (u1 - u0) * uu : u1 - (u1 - u0) * uu, ly / Hb];
        });
        const Mb = new THREE.Matrix4().makeRotationY(side < 0 ? Math.PI / 2 : -Math.PI / 2).setPosition(side * (L.aisleOuterX - 0.022), 3.95 - 0.05, z);
        B.push('backdrop', g, Mb);
        quads += 1; wi += 1;
      }
    }
    stats.outdoorQuads = quads;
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

  /* ── 3.10 배너 12기 (뒷벽 2 · 열주 4 · 측랑 외벽 3+3) + 단상 배너 스탠드 2 — v3.7 PR #990 동일 왕실 고급 문장
        천 = 8×9 세그먼트(144 tris) · 2:3 문장 비율 · 정적 주름 + 셰이더 미세 공기 흔들림 + 금 크로스바/구슬 ── */
  function addBanner(x, y, z, w, h, ry, bend = 0.05) {
    const g = new THREE.PlaneGeometry(w, h, 8, 9);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / w + 0.5, v = p.getY(i) / h + 0.5;   // v: 0 아래 ~ 1 위
      p.setZ(i, Math.sin(v * Math.PI) * bend + Math.sin(u * Math.PI * 2) * 0.018 * (1 - v));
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
  // 뒷벽 — 중앙 대창(±1.53)과 좌우 측창(3.40~) 사이 슬롯의 대형 배너 2장 (v3.7: 512×768 문장 비율 2:3 · 1.52×2.28)
  addBanner(-2.45, 11.02, L.zBack + 0.10, 1.52, 2.28, 0);
  addBanner(2.45, 11.02, L.zBack + 0.10, 1.52, 2.28, 0);
  // 열주 배너 — 단상과 가까운 두 쌍의 기둥 네이브 쪽 면(중앙을 향함 · sconce 위 · 1.15×1.73)
  for (const side of [-1, 1]) {
    const ry = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    for (const z of [-8.5, -2.0]) addBanner(side * (L.naveHalf - 0.70), 6.55, z, 1.15, 1.73, ry, 0.03);
  }
  // 측랑 외벽 배너/태피스트리 — 카메라 앞쪽으로 보이게 (창 사이 빈 구간 z 0.4 · −2.1 · −9.6 · 1.95×2.93)
  for (const side of [-1, 1]) {
    const rx = side < 0 ? Math.PI / 2 : -Math.PI / 2;   // 벽면 법선(네이브 쪽) 향함
    const bx = side * (L.aisleOuterX - 0.12);
    addBanner(bx, 8.0, 0.4, 1.95, 2.93, rx);
    addBanner(bx, 8.0, -9.6, 1.95, 2.93, rx);
    // v3.6 — 측벽 빈 구간(z −2.1 · 기존 배너 0.4 ↔ 창 −4.6 사이 · overview·aisle에서 보임)에 좌우 대칭 대형 왕실 태피스트리 배너 2장
    addBanner(bx, 8.0, -2.1, 1.95, 2.93, rx);
    stats.tapestries += 1;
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

  /* ── 3.10b (v3.6) 알현실 풍성함 — 천장 금장 샹들리에 2기 · 왕실 화분 6기 · 단상 배너 스탠드 2기 · 대리석 스탠천 10기 + 벨벳 로프 8 ──
       전부 절차 Three.js PBR · 공유 머티리얼(gold/carved/velvet/champagne/leaf) 병합 → 재질별 1 드로우콜 · 이동/시야 방해 0 ── */
  {
    const mkTrack = () => {
      const st = { minY: Infinity };
      st.add = (key, geo, ...a) => { const g = B.add(key, geo, ...a); const my = geoMinY(g); if (my < st.minY) st.minY = my; return g; };
      st.push = (key, geo, M) => { const g = B.push(key, geo, M); const my = geoMinY(g); if (my < st.minY) st.minY = my; return g; };
      return st;
    };

    /* ① 천장 금장 2단 대형 샹들리에 2기 — 신랑 천장 중앙 축 (z −9 · −15). 체인 + 2단 링 + 촛불 팁 앰버 글로우 */
    const CHAND_Z = [-2.0, -11.0];
    const CHAIN_TOP = 15.36;                       // 볼트 정점(15.4)에 닻을 내린 체인 상단
    const CH_ROT = new THREE.Matrix4().makeRotationX(Math.PI / 2);
    let chCandles = 0;
    for (const zc of CHAND_Z) {
      const ch = mkTrack();
      const X0 = 0, Z0 = zc;
      // 체인 (볼트 → 크라운)
      ch.add('gold', cylG(0.018, 0.018, CHAIN_TOP - 10.62, 6), X0, (CHAIN_TOP + 10.62) / 2, Z0);
      // 크라운 + 중앙 기둥 + 바닥 피니얼
      ch.add('gold', coneG(0.11, 0.24, 6), X0, 10.72, Z0);
      ch.add('gold', sphG(0.065, 6), X0, 10.60, Z0);
      ch.add('gold', cylG(0.034, 0.050, 1.50, 8), X0, 9.85, Z0);
      ch.add('gold', sphG(0.10, 6), X0, 9.85, Z0, 0, 0, 0, 1, 1.25, 1);
      ch.add('gold', sphG(0.085, 6), X0, 9.09, Z0);
      ch.add('gold', coneG(0.056, 0.20, 6), X0, 8.99, Z0, Math.PI, 0, 0);   // 아래로 향한 피니얼 (최저점 8.89)
      // 2단 링 (위 R 1.05 @ 10.45 · 아래 R 0.62 @ 9.55)
      ch.add('gold', new THREE.TorusGeometry(1.05, 0.045, 5, 16), X0, 10.45, Z0, Math.PI / 2, 0, 0);
      ch.add('gold', new THREE.TorusGeometry(0.62, 0.040, 5, 14), X0, 9.55, Z0, Math.PI / 2, 0, 0);
      // 스포크 4 + 하단 연결 로드 4
      for (const s of [-1, 1]) {
        ch.add('gold', boxG(1.00, 0.036, 0.036), X0 + s * 0.52, 10.45, Z0);
        ch.add('gold', boxG(0.036, 0.036, 1.00), X0, 10.45, Z0 + s * 0.52);
        ch.add('gold', boxG(0.56, 0.030, 0.030), X0 + s * 0.31, 9.55, Z0);
        ch.add('gold', boxG(0.030, 0.030, 0.56), X0, 9.55, Z0 + s * 0.31);
      }
      // 촛불 10개 (상단 링 6 + 하단 링 4) — 금 촛받침 + 아이보리 초 + 앰버 글로우 포인트
      const candles = [];
      for (let k = 0; k < 6; k++) { const a = (k + 0.5) * Math.PI * 2 / 6; candles.push([Math.cos(a) * 1.05, 10.50, Math.sin(a) * 1.05]); }
      for (let k = 0; k < 4; k++) { const a = (k + 0.5) * Math.PI / 2; candles.push([Math.cos(a) * 0.62, 9.60, Math.sin(a) * 0.62]); }
      for (const [cx, cy, cz] of candles) {
        ch.add('gold', cylG(0.055, 0.042, 0.026, 6), X0 + cx, cy, Z0 + cz);
        ch.add('carved', cylG(0.022, 0.028, 0.15, 5), X0 + cx, cy + 0.095, Z0 + cz);
        glowPoints.small.push([X0 + cx, cy + 0.22, Z0 + cz]);
        chCandles += 1;
      }
      stats.chandeliers += 1;
    }

    /* ② 대리석 기둥 옆 왕실 화분/화병 6기 (좌우 대칭) — 백석 플루티드 화병 + 금장 밴드 + 짙은 초록 잎 + 로열 블루/화이트 꽃다발 */
    const PLANTER_Z = [6.0, -0.5, -7.0];
    const PLANTER_X = 5.35;
    const urnProfile = [
      new THREE.Vector2(0.185, 0.000), new THREE.Vector2(0.205, 0.030), new THREE.Vector2(0.130, 0.095),
      new THREE.Vector2(0.100, 0.300), new THREE.Vector2(0.145, 0.500), new THREE.Vector2(0.220, 0.650),
      new THREE.Vector2(0.240, 0.720), new THREE.Vector2(0.215, 0.745)
    ];
    const urnGeo = new THREE.LatheGeometry(urnProfile, 10);
    const bloomBlue = new THREE.SphereGeometry(0.064, 4, 3);
    const bloomWhite = new THREE.SphereGeometry(0.050, 4, 3);
    const leafGeo = new THREE.ConeGeometry(0.058, 0.34, 4);
    let plIdx = 0;
    for (const side of [-1, 1]) {
      for (const pz of PLANTER_Z) {
        const px = side * PLANTER_X;
        const pl = mkTrack();
        pl.add('carved', urnGeo.clone(), px, 0, pz);
        pl.add('gold', cylG(0.250, 0.236, 0.036, 10), px, 0.730, pz);       // 금장 림
        pl.add('gold', cylG(0.200, 0.212, 0.036, 10), px, 0.026, pz);       // 금장 기단 밴드
        // 잎사귀 6장 (화병 림에서 사방으로 부챗살)
        for (let k = 0; k < 6; k++) {
          const a = k * Math.PI / 3 + (side > 0 ? 0.26 : -0.26);
          pl.add('leaf', leafGeo.clone(), px + Math.cos(a) * 0.14, 0.86 + (k % 2) * 0.04, pz + Math.sin(a) * 0.14,
            Math.sin(a) * 0.62, 0, -Math.cos(a) * 0.62);
        }
        pl.add('leaf', leafGeo.clone(), px, 0.98, pz, 0, 0, 0, 1.0, 1.15, 1.0);  // 중앙 잎
        // 꽃다발 — 로열 블루 5 + 화이트 3 (둥근 부케)
        for (let k = 0; k < 5; k++) {
          const a = k * Math.PI * 2 / 5 + 0.4;
          pl.add('velvet', bloomBlue.clone(), px + Math.cos(a) * 0.115, 1.01 + (k % 2) * 0.035, pz + Math.sin(a) * 0.115);
        }
        pl.add('velvet', bloomBlue.clone(), px, 1.08, pz, 0, 0, 0, 1.15, 1.15, 1.15);
        for (let k = 0; k < 3; k++) {
          const a = k * Math.PI * 2 / 3 + 1.1;
          pl.add('champagne', bloomWhite.clone(), px + Math.cos(a) * 0.075, 1.055 + (k % 2) * 0.03, pz + Math.sin(a) * 0.075);
        }
        groundChecks.push({ id: 'planter-' + (side < 0 ? 'L' : 'R') + (1 + PLANTER_Z.indexOf(pz)), label: '왕실 화분 ' + (side < 0 ? '좌' : '우') + ' (백석 화병·초록 잎·로열블루 꽃)', surfaceY: 0, fixedMinY: +pl.minY.toFixed(4) });
        stats.planters += 1; plIdx += 1;
      }
    }

    /* ③ 단상 좌우 왕실 배너 스탠드 2기 — 절차 로열 블루 + 골드 (GLB 8,744 tris 대신 ~250 tris · 대칭 · 바닥 밀착) */
    for (const side of [-1, 1]) {
      const bx = side * 4.30, bz = -17.30, baseY = DAIS.topY;
      const bs = mkTrack();
      bs.add('gold', cylG(0.20, 0.26, 0.06, 8), bx, baseY + 0.03, bz);
      bs.add('gold', cylG(0.13, 0.18, 0.055, 8), bx, baseY + 0.0875, bz);
      bs.add('gold', cylG(0.030, 0.042, 2.33, 6), bx, baseY + 0.115 + 1.165, bz);
      bs.add('gold', sphG(0.052, 6), bx, baseY + 1.25, bz);
      bs.add('gold', cylG(0.022, 0.022, 0.86, 6), bx, baseY + 2.40, bz, 0, 0, Math.PI / 2);   // 가로 막대 (v3.7 0.78m 문장 폭)
      for (const s of [-1, 1]) bs.add('gold', sphG(0.045, 5), bx + s * 0.44, baseY + 2.40, bz);
      // 배너 천 (v3.7 PR #990 왕실 고급 문장 512×768 · 2:3 비율 0.78×1.17 · 제비꼬리 알파) — 정적 주름 + 미세 흔들림
      {
        const bw = 0.78, bh = 1.17;
        const g = new THREE.PlaneGeometry(bw, bh, 6, 9);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const u = p.getX(i) / bw + 0.5, v = p.getY(i) / bh + 0.5;
          p.setZ(i, Math.sin(v * Math.PI) * 0.030 + Math.sin(u * Math.PI * 2) * 0.014 * (1 - v));
        }
        g.computeVertexNormals();
        bs.push('banner', g, trsM(bx, baseY + 2.40 - 0.06 - bh / 2, bz + 0.02, 0, 0, 0));
      }
      // 금 피니얼 + 술 장식 (v3.7 술 장식은 짧아진 문장 제비꼬리 양끝에 맞춤)
      bs.add('gold', sphG(0.055, 5), bx, baseY + 2.46, bz);
      bs.add('gold', coneG(0.030, 0.15, 4), bx, baseY + 2.56, bz);
      for (const s of [-1, 1]) bs.add('gold', coneG(0.030, 0.12, 4), bx + s * 0.36, baseY + 1.13, bz + 0.03, Math.PI, 0, 0);
      groundChecks.push({ id: 'banner-stand-' + (side < 0 ? 'L' : 'R'), label: '왕실 배너 스탠드 ' + (side < 0 ? '좌' : '우') + ' (절차 로열 블루+골드)', surfaceY: baseY, fixedMinY: +bs.minY.toFixed(4) });
      stats.bannerStands += 1;
    }

    /* ④ 중앙 통로 좌우 낮은 금장 스탠천 10기 + 로열 블루 벨벳 로프 8 스와그 (카펫 바깥 대리석 경계 · 대칭 · 이동/시야 방해 0) */
    const STAN_X = 1.92;
    const STAN_Z = [15.5, 9.0, 2.5, -4.0, -10.5];
    const ropeCurveGeo = (x, y0, z0, z1) => {
      const c = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(x, y0, z0),
        new THREE.Vector3(x, 0.24, (z0 + z1) / 2),
        new THREE.Vector3(x, y0, z1)
      );
      return new THREE.TubeGeometry(c, 8, 0.036, 4, false);
    };
    for (const side of [-1, 1]) {
      const sx = side * STAN_X;
      for (let i = 0; i < STAN_Z.length; i++) {
        const sz = STAN_Z[i];
        const st = mkTrack();
        st.add('gold', cylG(0.17, 0.20, 0.045, 8), sx, 0.0225, sz);
        st.add('gold', cylG(0.030, 0.048, 0.735, 6), sx, 0.4125, sz);
        st.add('gold', cylG(0.060, 0.060, 0.030, 6), sx, 0.700, sz);
        st.add('gold', sphG(0.068, 6), sx, 0.825, sz);
        groundChecks.push({ id: 'stanchion-' + (side < 0 ? 'L' : 'R') + (i + 1), label: '금장 스탠천 ' + (side < 0 ? '좌' : '우') + (i + 1), surfaceY: 0, fixedMinY: +st.minY.toFixed(4) });
        stats.stanchions += 1;
      }
      for (let i = 0; i < STAN_Z.length - 1; i++) {
        B.push('velvet', ropeCurveGeo(sx, 0.80, STAN_Z[i], STAN_Z[i + 1]));
        stats.ropes += 1;
      }
    }
    stats.chandelierCandles = chCandles;
    stats.chandelierInfo = { count: CHAND_Z.length, z: CHAND_Z.slice(), chainTopY: CHAIN_TOP, bottomY: 8.89, ringRadii: [1.05, 0.62], candles: chCandles, glow: 'amber-points' };
    stats.decor = { chandeliers: stats.chandeliers, chandelierCandles: chCandles, planters: stats.planters, bannerStands: stats.bannerStands, stanchions: stats.stanchions, ropes: stats.ropes };
  }

  /* ── 3.12 (v3) 바닥 단독 방패 제거 — 왕실 방패 2면은 3.7a 뒷벽 아치 벽감 안 3D 벽부 거치로 이동 ── */

  /* ── 3.13 광원 FX: 창 광선 빔 1메시 · 바닥 햇살 패치 1메시 (병합 → 각 1 드로우콜) ── */
  const shaftMat = new THREE.MeshBasicMaterial({ name: 'throne_shaft', map: texBeam, color: 0xfff5e0, transparent: true, opacity: 0.080, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: true });
  // v3.5 — 골든-화이트 아치형 창살 햇살 패치 (무지개 컬러 패치 제거)
  const patchMat = new THREE.MeshBasicMaterial({ name: 'throne_sunpatch_arch', map: texPatch, color: 0xfff1d6, transparent: true, opacity: 0.30, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: true });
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
    // v3.5 — 바닥 아치형 창살 햇살 패치 8장 (첨두 아치 실루엣 + 흑철 멀리언·격자 그림자 · 골든-화이트) → 1 메시
    //        전부 평지(z > STEP_FRONT_Z)에만 배치 — 계단·단상 단차에 잘리지 않게. 아치 정점(−Z)이 창 쪽을 향한다.
    const patches = [
      { x: 3.45, z: -10.2, w: 2.75, d: 5.4, ry: 0.30 },   // 중앙 대창 빛 — 가장 큰 아치
      { x: 4.95, z: -3.4, w: 2.45, d: 4.9, ry: 0.30 },    // 중앙 대창 빛 (앞쪽 바닥)
      { x: -3.9, z: -11.0, w: 1.95, d: 4.3, ry: 0.30 },   // 좌 측창 빛
      { x: 8.3, z: -10.2, w: 1.85, d: 4.1, ry: 0.30 },    // 우 측창 빛
      { x: -8.3, z: -11.6, w: 1.75, d: 3.9, ry: 0.30 },   // 좌 측랑 외곽
      { x: -7.0, z: 4.0, w: 1.60, d: 3.5, ry: 0.30 },     // 측랑 고창 빛 (좌)
      { x: 7.4, z: 4.9, w: 1.60, d: 3.5, ry: 0.30 },      // 측랑 고창 빛 (우)
      { x: -3.2, z: 9.0, w: 1.95, d: 4.2, ry: 0.30 }      // 입구 쪽 바닥 (좌 중앙)
    ];
    const list = [];
    for (const p of patches) {
      const g = new THREE.PlaneGeometry(p.w, p.d);
      g.applyMatrix4(trsM(p.x, L.floorY + 0.045, p.z, -Math.PI / 2, p.ry, 0));
      list.push(g.toNonIndexed());
    }
    const merged = mergeGeometries(list, false);
    const patchMesh = new THREE.Mesh(merged, patchMat); patchMesh.name = 'ThroneSunArchPatches'; patchMesh.renderOrder = 3; patchMesh.frustumCulled = false;
    group.add(patchMesh);
    stats.sunArchPatches = patches.length;
    stats.rainbowPatches = 0;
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
      inlay: { cast: false, receive: true }, panel: { cast: false, receive: true }, sconceGlow: { cast: false, receive: false }, glassGlow: { cast: false, receive: false },
      champagne: { cast: false, receive: true }, backdrop: { cast: false, receive: false }, leaf: { cast: true, receive: true }, glassSheen: { cast: false, receive: false }
    }
  });
  group.add(hall);
  stats.tris += hall.userData.tris; Object.assign(stats.perKey, hall.userData.perKey);
  // glass · banner · flame 은 라이트 FX 로 그림자 받지 않게
  hall.traverse((o) => { if (o.isMesh && (o.name.endsWith(':glass') || o.name.endsWith(':banner') || o.name.endsWith(':flame') || o.name.endsWith(':glassGlow'))) { o.renderOrder = 2; } if (o.isMesh && (o.name.endsWith(':sconceGlow') || o.name.endsWith(':inlay') || o.name.endsWith(':glassSheen'))) o.renderOrder = 3; });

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

  /* ── 3.17 보유 .glb 로드·배치 (화로 2 · 근위 2 · 왕실 인장함) + 다크엔진 절차 왕좌 (v3.6) ──
   * DOT 04:30 P0 — 필수/선택 자산 dependency · 절차 대체(fallback) · degraded/retry · async 취소/세대 가드:
   *  · 필수: brazier(화로 2) · guard(근위 2) — 실패 시 절차 대체 모델로 높이 그대로 채움 / 선택: crest(인장함)
   *  · 실패 시 ok=false · degraded=true (정상 통과 가장 금지) · retryAssets() 로 실패 키만 재시도·대체 교체
   *  · dispose() 뒤 도착한 늦은 GLB 는 씬에 재부착하지 않고 즉시 정리 */
  const GLB = {
    brazier: './assets/models/batch24/b24-arden-brazier-tall-sf3d.glb',
    guard: './assets/models/batch16/b16-npc-castle-guard-sf3d.glb',
    crest: './assets/models/batch24/b24-arden-royal-crest-seal-sf3d.glb'
  };
  const GLB_CAP = { default: 512 };   // 텍스처 상한 (VRAM ≤50MB) · v3.6: SF3D 왕좌 GLB 미로드
  const ASSET_DEPS = {
    brazier: { required: true, label: '화로' }, guard: { required: true, label: '근위 기사' }, crest: { required: false, label: '왕실 인장함' }
  };
  const glbStats = { loaded: {}, failed: {}, fallback: {}, missing: {}, texDownscaled: 0, capMB: 0 };
  let sceneDisposed = false, loadGen = 0, retryCount = 0;
  const fallbackGroups = {}; const fallbackTris = {};
  const assetStatus = { ok: false, degraded: false, state: 'pending', loaded: [], failed: {}, fallback: [], missing: [], requiredMissing: [], requiredFallback: [], perAsset: {}, gens: 0, retries: 0, disposed: false, at: 0 };
  let brazierFxBuilt = false, throneBuilt = false;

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
        m.userData = m.userData || {}; m.userData.touchupSkip = true;   // v1.1 — 손으로 맞춘 GLB 소품 색감은 DarkEngine 터치업 엔진이 건드리지 않는다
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

  const propsGroup = new THREE.Group(); propsGroup.name = 'ThronePropsGLB'; group.add(propsGroup);

  function buildBrazierFallback(b, idx) {
    const BH = 2.32;
    const fb = new Batch('ThroneBrazierFallback' + idx);
    fb.add('iron', boxG(0.62, 0.09, 0.62), b.x, 0.045, b.z);
    fb.add('iron', cylG(0.12, 0.22, BH - 0.52, 10), b.x, 0.09 + (BH - 0.52) / 2, b.z);
    fb.add('iron', cylG(0.46, 0.27, 0.43, 12), b.x, BH - 0.215, b.z);
    fb.add('coal', cylG(0.36, 0.36, 0.06, 12), b.x, BH - 0.03, b.z);
    const mesh = fb.finalize({ iron: mats.iron, coal: mats.coal }, { shadowKeys: { iron: { cast: true, receive: true }, coal: { cast: false, receive: false } } });
    mesh.name = 'ThroneBrazierFallback-' + (b.x < 0 ? 'L' : 'R'); mesh.userData.fallback = 'brazier';
    propsGroup.add(mesh);
    registerFallback('brazier', mesh, mesh.userData.tris);
    groundChecks.push({ id: 'brazier-' + (b.x < 0 ? 'L' : 'R'), label: '화로 ' + (b.x < 0 ? '좌' : '우') + ' (대체 모델 · b24-arden-brazier-tall 실패)', surfaceY: 0, obj: mesh, _key: 'brazier', fallback: true });
    return mesh;
  }
  function buildGuardFallback(gd, i) {
    const H = 1.82;
    const fb = new Batch('ThroneGuardFallback' + i);
    const y0 = DAIS.topY;
    for (const sx of [-1, 1]) fb.add('iron', boxG(0.20, H * 0.46, 0.24), gd.x + sx * 0.14, y0 + H * 0.23, gd.z);
    fb.add('iron', boxG(0.58, H * 0.34, 0.30), gd.x, y0 + H * 0.46 + H * 0.17, gd.z);
    fb.add('gold', boxG(0.60, 0.06, 0.34), gd.x, y0 + H * 0.80, gd.z);
    fb.add('iron', sphG(0.15, 10), gd.x, y0 + H * 0.92, gd.z);
    fb.add('iron', cylG(0.035, 0.045, H, 8), gd.x + 0.44, y0 + H * 0.5, gd.z + 0.02);   // 창
    fb.add('gold', boxG(0.14, 0.22, 0.05), gd.x + 0.44, y0 + H - 0.11, gd.z + 0.02);
    const mesh = fb.finalize({ iron: mats.iron, gold: mats.gold }, { shadowKeys: { iron: { cast: true, receive: true }, gold: { cast: false, receive: true } } });
    mesh.name = 'ThroneGuardFallback-' + (i === 0 ? 'L' : 'R'); mesh.userData.fallback = 'guard';
    propsGroup.add(mesh);
    registerFallback('guard', mesh, mesh.userData.tris);
    groundChecks.push({ id: 'guard-' + (i === 0 ? 'L' : 'R'), label: '왕실 근위 기사 ' + (i === 0 ? '좌' : '우') + ' (대체 모델 · b16-npc-castle-guard 실패)', surfaceY: DAIS.topY, obj: mesh, _key: 'guard', fallback: true });
    return mesh;
  }

  function buildThroneProcedural() {
    if (throneBuilt) return;
    throneBuilt = true;
    /* ① 다크엔진 절차 왕좌 (v3.6 · SF3D GLB 로드 제거) — 좌우 100% 대칭 · x=0 · rotY=0.000° 정면 · 2.28m · 폭 ~1.40m · 깊이 ~1.15m · 바닥 밀착 0.000m */
    const throneMesh = buildDarkEngineThrone(mats);
    const anchor = new THREE.Group(); anchor.name = 'ThroneAnchor';
    anchor.position.set(L.throne.x, DAIS.topY, L.throne.z); anchor.rotation.set(0, L.throne.rotY, 0);
    anchor.add(throneMesh); anchor.updateMatrixWorld(true);
    propsGroup.add(anchor);
    const tbb = new THREE.Box3().setFromObject(anchor); const tsz = tbb.getSize(new THREE.Vector3());
    const sym = measureThroneSymmetry(anchor);
    const vt = mats.throneVelvet, gt = mats.throneGold, it = mats.throneIvory;
    stats.thronePlacement = {
      x: L.throne.x, z: L.throne.z, rotY: L.throne.rotY, anchorRotY: +anchor.rotation.y.toFixed(4), anchorRotX: +anchor.rotation.x.toFixed(4), anchorRotZ: +anchor.rotation.z.toFixed(4),
      height: +tsz.y.toFixed(3), width: +tsz.x.toFixed(3), depth: +tsz.z.toFixed(3), centerX: +((tbb.min.x + tbb.max.x) / 2).toFixed(4),
      bottomY: +tbb.min.y.toFixed(4), topY: +tbb.max.y.toFixed(4),
      velvetRoughness: vt.roughness, velvetMetalness: vt.metalness, velvetSheen: vt.sheen, velvetSheenRoughness: vt.sheenRoughness, velvetHasMap: !!vt.map, velvetTexName: vt.map ? vt.map.name : null, velvetColor: 'royal_blue',
      goldRoughness: gt.roughness, goldMetalness: gt.metalness, stoneRoughness: it.roughness, stoneMetalness: it.metalness,
      tris: throneMesh.userData.tris, perKey: throneMesh.userData.perKey, symmetry: sym,
      engine: 'darkengine-procedural', glb: 'darkengine-procedural (SF3D GLB 미로드)'
    };
    groundChecks.push({ id: 'throne', label: '왕좌 (다크엔진 절차 · 2.28m · 백석+금장+로열 블루 터프팅 벨벳)', surfaceY: DAIS.topY, obj: anchor, _key: 'throne' });
    stats.tris += throneMesh.userData.tris;
    stats.perKey['throneIvory'] = throneMesh.userData.perKey.ivory || 0;
    stats.perKey['throneGold'] = throneMesh.userData.perKey.gold || 0;
    stats.perKey['throneVelvet'] = throneMesh.userData.perKey.velvet || 0;
    stats.throneDarkEngineTris = throneMesh.userData.tris;
  }
  function placeBrazierAsset(src) {
    const BH = 2.32;
    removeFallbackFor('brazier');
    if (src) {
      capSceneTextures(src, GLB_CAP.default);
      for (const b of L.braziers) {
        const p = normalizeProp(src, { height: BH, tone: 'slight' });
        p.obj.rotation.y = Math.PI + (b.x > 0 ? 0.5 : -0.45);
        placeProp(p, b.x, 0, b.z);
        propsGroup.add(p.obj);
        addShadowProxy(b.x, BH * 0.5, b.z, 0.95, BH, 0.95);
        groundChecks.push({ id: 'brazier-' + (b.x < 0 ? 'L' : 'R'), label: '화로 ' + (b.x < 0 ? '좌' : '우') + ' (b24-arden-brazier-tall)', surfaceY: 0, obj: p.obj, _key: 'brazier' });
        stats.glbs += 1; stats.glbTris += countGlbTris(p.obj);
        stats.braziers += 1;
      }
      stats.fallbackCount = Math.max(0, (stats.fallbackCount || 0) - 1);
    } else {
      L.braziers.forEach((b, i) => buildBrazierFallback(b, i));
      stats.braziers += L.braziers.length;
      stats.fallbackCount = (stats.fallbackCount || 0) + 1;
    }
    if (!brazierFxBuilt) {
      brazierFxBuilt = true;
      const fb = new Batch('ThroneBrazierFx');
      for (const b of L.braziers) {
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
      stats.tris += fx.userData.tris;
      if (glowPoints.big.length) {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(glowPoints.big.flat(), 3));
        const m = new THREE.PointsMaterial({ map: texGlow, color: 0xffa650, size: 4.4, transparent: true, opacity: 0.58, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
        glowBigPts = new THREE.Points(g, m); glowBigPts.frustumCulled = false; glowBigPts.renderOrder = 5; group.add(glowBigPts); dyn.glowMats.push(m);
      }
    }
    return src ? 'glb' : 'fallback';
  }
  function placeGuardAsset(src) {
    removeFallbackFor('guard');
    if (src) {
      capSceneTextures(src, GLB_CAP.default);
      for (let i = 0; i < 2; i++) {
        const gd = L.guards[i];
        const p = normalizeProp(src, { height: 1.82, tone: 'silver' });
        p.obj.rotation.y = Math.PI + (i === 0 ? 0.14 : -0.14);   // 정면(+Z)에서 살짝 중앙(공주)으로 모은 자세
        placeProp(p, gd.x, DAIS.topY, gd.z);
        propsGroup.add(p.obj);
        addShadowProxy(gd.x, DAIS.topY + 0.91, gd.z, 0.78, 1.82, 0.62);
        stats.guardHeight = 1.82;
        groundChecks.push({ id: 'guard-' + (i === 0 ? 'L' : 'R'), label: '왕실 근위 기사 ' + (i === 0 ? '좌' : '우') + ' (b16-npc-castle-guard · 창 포함)', surfaceY: DAIS.topY, obj: p.obj, _key: 'guard' });
        stats.glbs += 1; stats.glbTris += countGlbTris(p.obj);
        stats.guards += 1;
      }
      stats.fallbackCount = Math.max(0, (stats.fallbackCount || 0) - 1);
    } else {
      for (let i = 0; i < 2; i++) buildGuardFallback(L.guards[i], i);
      stats.guards += 2; stats.guardHeight = 1.82;
      stats.fallbackCount = (stats.fallbackCount || 0) + 1;
    }
    return src ? 'glb' : 'fallback';
  }
  function placeCrestAsset(src) {
    capSceneTextures(src, GLB_CAP.default);
    const tx = L.crest.x, tz = L.crest.z, tableH = 0.86;
    // 탁자 (정적 배치 — 벽돌·나무 재질 재사용, 1드로우콜에 못 넣으므로 소형 그룹)
    const tB = new Batch('ThroneCrestTable');
    tB.add('wood', boxG(1.0, 0.10, 0.74), tx, DAIS.topY + tableH - 0.05, tz);
    for (const sx of [-0.42, 0.42]) for (const sz of [-0.29, 0.29]) tB.add('wood', boxG(0.09, tableH - 0.10, 0.09), tx + sx, DAIS.topY + (tableH - 0.10) / 2, tz + sz);
    tB.add('velvet', boxG(1.04, 0.03, 0.78), tx, DAIS.topY + tableH + 0.015, tz);
    tB.add('gold', boxG(1.06, 0.025, 0.80), tx, DAIS.topY + tableH - 0.02, tz);
    const tbl = tB.finalize({ wood: mats.wood, velvet: mats.velvet, gold: mats.gold }, { shadowKeys: { wood: { cast: true, receive: true }, velvet: { cast: false, receive: true }, gold: { cast: false, receive: true } } });
    group.add(tbl); stats.tris += tbl.userData.tris;
    groundChecks.push({ id: 'crest-table', label: '인장함 탁자', surfaceY: DAIS.topY, obj: tbl, _key: 'crest' });
    const p = normalizeProp(src, { height: 0.52, tone: 'slight' });
    p.obj.rotation.y = Math.PI - 0.35;
    placeProp(p, tx, DAIS.topY + tableH + 0.03, tz);
    propsGroup.add(p.obj);
    addShadowProxy(tx, DAIS.topY + tableH + 0.26, tz, 0.72, 0.52, 0.55);
    groundChecks.push({ id: 'crest', label: '왕실 문장 인장함 (b24-arden-royal-crest-seal)', surfaceY: DAIS.topY + tableH + 0.03, obj: p.obj, _key: 'crest' });
    stats.glbs += 1; stats.glbTris += countGlbTris(p.obj);
    return 'glb';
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
    assetStatus.ok = failedCount === 0 && assetStatus.requiredMissing.length === 0;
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
    let done = 0;
    const res = {};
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
    /* async 취소/세대 가드 — 로드 중 dispose 되었거나 새 세대면 부착 0 */
    if (sceneDisposed || gen !== loadGen) {
      for (const k of Object.keys(res)) { try { disposeObjectTree(res[k]); } catch (e) { /* noop */ } }
      return finalizeAssetStatus();
    }

    buildThroneProcedural();
    /* ② 화로 2기 — 실패 시 절차 대체(2.32m 동일) + 절차 불꽃 */
    if (res.brazier || !glbStats.loaded.brazier) {
      const st = placeBrazierAsset(res.brazier || null);
      if (st === 'fallback') glbStats.fallback.brazier = 'procedural-brazier';
    }
    /* ③ 왕실 근위 기사 2명 — 실패 시 절차 대체(1.82m 동일) */
    if (res.guard || !glbStats.loaded.guard) {
      const st = placeGuardAsset(res.guard || null);
      if (st === 'fallback') glbStats.fallback.guard = 'procedural-guard';
    }
    /* ④ 왕실 문장 인장함 (선택) — 실패 시 생략(missing) */
    if (res.crest) { placeCrestAsset(res.crest); }
    else if (!glbStats.loaded.crest) { glbStats.missing.crest = true; }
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
  // v3.6 — 풍성함 소품 충돌: 왕실 화분 6(반경 0.42) · 배너 스탠드 2(0.40) · 스탠천 10(0.26)
  for (const side of [-1, 1]) for (const pz of [6.0, -0.5, -7.0]) circles.push({ x: side * 5.35, z: pz, r: 0.42 });
  for (const side of [-1, 1]) circles.push({ x: side * 4.30, z: -17.30, r: 0.40 });
  for (const side of [-1, 1]) for (const sz of [15.5, 9.0, 2.5, -4.0, -10.5]) circles.push({ x: side * 1.92, z: sz, r: 0.26 });
  const boxes = [
    { x0: -1.30, x1: 1.30, z0: L.zBack, z1: -21.55 },   // 왕좌
    { x0: 1.84, x1: 2.00, z0: -10.6, z1: 15.6 },         // v3.6 — 우측 스탠천 로프 선
    { x0: -2.00, x1: -1.84, z0: -10.6, z1: 15.6 }        // v3.6 — 좌측 스탠천 로프 선
  ];
  stats.colliders = circles.length + boxes.length;

  function blocked(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return true;   /* DOT 04:30 P0 — NaN/Infinity 좌표는 항상 차단 */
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
    /* DOT 04:30 P0 — 유효 dt/좌표 guard: NaN·Infinity·음수 dt 는 영구 오염(PointsMaterial.opacity NaN)을 막기 위해 무시 */
    if (typeof dt !== 'number' || !Number.isFinite(dt) || dt < 0) return;
    if (dt > 0.25) dt = 0.25;
    if (!Number.isFinite(timeRef.t)) timeRef.t = 0;
    const t0 = timeRef.t + dt;
    if (!Number.isFinite(t0)) { timeRef.t = 0; return; }
    timeRef.t = t0;
    const t = timeRef.t;
    // 화로 라이트 플리커
    for (const l of dyn.lights) {
      const f = 0.86 + 0.09 * Math.sin(t * l.speed + l.phase) + 0.05 * Math.sin(t * l.speed * 2.3 + l.phase * 1.7);
      l.light.intensity = l.base * f;
    }
    // 불꽃 재질 미세 맥동
    mats.flame.opacity = 0.90 + 0.07 * Math.sin(t * 11.0) + 0.03 * Math.sin(t * 17.3);
    for (const m of dyn.glowMats) {
      if (!m || m.opacity === undefined) continue;
      /* userData={} truthy / base undefined 반례 수정 — 유한한 base 를 반드시 확보 */
      if (!m.userData || typeof m.userData !== 'object') m.userData = {};
      if (!Number.isFinite(m.userData.base)) m.userData.base = Number.isFinite(m.opacity) ? m.opacity : 0.5;
      const v = m.userData.base * (0.92 + 0.08 * Math.sin(t * 9.0 + 1.3));
      m.opacity = Number.isFinite(v) ? v : m.userData.base;
    }
    shaftMat.opacity = 0.074 + 0.012 * Math.sin(t * 0.55);
    bannerWave.value = t;   // v3.7 왕실 깃발 미세 공기 흔들림
    // 먼지 부유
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
      glbFallback: stats.glbFallback || [], glbMissing: stats.glbMissing || [], fallbackCount: stats.fallbackCount || 0,
      assetStatus: stats.assetStatus || assetStatus, degraded: !!stats.degraded, readyState: stats.readyState || assetStatus.state,
      tris: Math.round(stats.tris), perKey: stats.perKey, aoQuads: stats.aoQuads || 0,
      pilasters: stats.pilasters, niches: stats.niches, dadoPanels: stats.dadoPanels, wallShields: stats.wallShields,
      sconceGlowPools: stats.sconceGlowPools, floorInlay: stats.floorInlay, rainbowPatches: stats.rainbowPatches, sunArchPatches: stats.sunArchPatches,
      glassStyle: 'clear-transparent-open-view',
      glassAtlas: null,
      outdoor: texOutdoor.userData.outdoor || null, outdoorQuads: stats.outdoorQuads || 0,
      tracery: { style: 'champagne-gold-gothic-tracery', mullions: stats.traceryMullions, rings: stats.traceryRings, subArches: stats.tracerySubArches, windowIronBars: 0, diamondLattice: 0 },
      decor: { chandeliers: stats.chandeliers, chandelierCandles: stats.chandelierCandles, planters: stats.planters, bannerStands: stats.bannerStands, tapestries: stats.tapestries, stanchions: stats.stanchions, ropes: stats.ropes },
      chandelier: stats.chandelierInfo || null,
      bannerHeraldry: {
        source: 'PR #990 d73446c6', helper: 'arden_royal_heraldry@' + ROYAL_HERALDRY_VERSION,
        texture: texBanner.name, w: texBanner.image ? texBanner.image.width : 0, h: texBanner.image ? texBanner.image.height : 0,
        alphaCutout: !!mats.banner.alphaTest, alphaTest: mats.banner.alphaTest, anisotropy: texBanner.anisotropy,
        material: mats.banner.name, materialType: mats.banner.type, emissive: mats.banner.emissiveIntensity,
        shared: { materialCount: 1, textureCount: 1, drawCallsAdded: 0 },
        banners: stats.banners, bannerStands: stats.bannerStands, tapestries: stats.tapestries,
        panels: { backWall: 2, naveColumns: 4, aisleWalls: 6, stands: 2 },
        geometry: { clothSegX: 8, clothSegY: 9, clothTrisPerPanel: 144, standSegX: 6, standSegY: 9, aspect: '2:3', bannerTris: stats.perKey.banner || 0 },
        indoor: { waveShader: typeof mats.banner.onBeforeCompile === 'function', cacheKey: mats.banner.customProgramCacheKey ? mats.banner.customProgramCacheKey() : '', uniform: 'uBannerTime', value: +bannerWave.value.toFixed(3), amplitude: 0.16, speed: 0.55, style: 'subtle-indoor-air-drift' }
      },
      sunPatchTex: texPatch.userData.archPatch || null,
      thronePlacement: stats.thronePlacement || null, guardHeight: stats.guardHeight || null,
      ground: getGroundContact(),
      ashlarMeanRGB: texAshlar.meanRGB, floorMeanRGB: texFloor.meanRGB,
      floorRough: { mean: texFloor.roughMean, min: texFloor.roughMin, max: texFloor.roughMax },
      ashlarRough: { mean: texAshlar.roughMean, min: texAshlar.roughMin, max: texAshlar.roughMax },
      glassMat: { type: mats.glass.type, name: mats.glass.name, transparent: mats.glass.transparent, opacity: mats.glass.opacity, roughness: mats.glass.roughness, clearcoat: mats.glass.clearcoat, clearcoatRoughness: mats.glass.clearcoatRoughness, envMapIntensity: mats.glass.envMapIntensity, hasMap: !!mats.glass.map, emissiveMap: !!mats.glass.emissiveMap, emissiveIntensity: 0 },
      backdropMat: { type: mats.backdrop.type, name: mats.backdrop.name, mapName: mats.backdrop.map ? mats.backdrop.map.name : null },
      glassSheenMat: { type: mats.glassSheen.type, name: mats.glassSheen.name, opacity: mats.glassSheen.opacity, hasMap: !!mats.glassSheen.map, mapName: mats.glassSheen.map ? mats.glassSheen.map.name : null },
      floorMat: { type: mats.floor.type, roughness: mats.floor.roughness, clearcoat: mats.floor.clearcoat, clearcoatRoughness: mats.floor.clearcoatRoughness, envMapIntensity: mats.floor.envMapIntensity },
      env: { hemi: hemi.intensity, sun: sun.intensity, sunPos: sun.position.toArray().map((v) => +v.toFixed(2)) },
      roof: { wallTop: L.wallTop, vaultApex: L.vaultApex, aisleCeil: L.aisleCeil },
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
    getStats, getGroundContact, groundChecks, dispose, retryAssets, assetStatus: () => finalizeAssetStatus(), readyState: () => finalizeAssetStatus(),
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

export default Object.freeze({ MODULE_ID, MODULE_VERSION, THRONE_LAYOUT, createArdenThroneRoom, estimateTextureVramMB });
