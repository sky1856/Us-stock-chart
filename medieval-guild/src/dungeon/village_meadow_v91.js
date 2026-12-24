// village_meadow_v91.js — 《다크 솔트》 아르덴 성 거점(마을) '따뜻한 휴식 공간' 초지·입체 풀 배선 v91 (ES 모듈 · 순수 계산)
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 아트 디렉션(2026-12-24): 「던전은 다크판타지, 마을은 휴식공간 따뜻한 느낌」
//   · 던전(전투 공간): 기존 다크 판타지 톤·조명·안개 그대로 유지(무변경). 이 모듈은 마을에서만 쓴다.
//   · 마을(아르덴 성 거점, 안심하고 돌아오는 Safe Haven): 던전에서 돌아왔을 때 한숨 돌리는 따뜻한 휴식 공간.
//       - 잔디·입체 풀: 따뜻한 올리브·골든 그린 + 군데군데 따뜻한 황금빛/마른 풀잎 변주(형광 초록 금지, 자연스러운 채도).
//       - 마을 전용 톤 미세 보정: 차가운 회청색 안개·조명을 살짝 따뜻한 노을·황혼/모닥불 호박빛 쪽으로 가볍게 기운다.
//         (hemisphere / ambient / moon / floorFill / fog / sky palette 만 마을 테마에서 수정 · 던전 테마 값은 손대지 않는다)
//
// 이 파일은 순수 데이터·결정론 계산만 담는다(THREE · DOM · Math.random · Date 없음 → Node 단위 테스트 가능).
//   · VILLAGE_WARM_THEME          — 마을 전용 따뜻한 톤(조명·안개·하늘) 수치 한곳 기준표
//   · VILLAGE_SPLAT_TINT          — 마을 4레이어 스플랫(흙길·잔디·판석·웅덩이) 따뜻한 색 보정
//   · VILLAGE_GRASS_BLADE_PALETTE — 입체 풀 포기 풀잎(블레이드) 따뜻한 색 팔레트 11장
//   · VILLAGE_GRASS_TINTS         — 인스턴스별 색조 변주(올리브·골든·마른 풀잎)
//   · villageGrassMaskWeight()    — 스플랫 잔디 마스크(광장 밖 초지 · 판석 테두리 · 흙길 가장자리만)
//   · buildVillageGrassScatter()  — 입체 풀 포기 · 이끼 바위 결정론 배치(비울 곳은 정확히 비운다)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'village_meadow_v91';
export const MODULE_VERSION = '91.0.0';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* ── 마을 배치 기준(TOWN_V45_LAYOUT · Rules.VILLAGE 와 같은 수치) ───────────── */
export const VILLAGE_BOUNDS = Object.freeze({ x: 27.0, z: 21.0 });
export const VILLAGE_PLAZA = Object.freeze({ cx: 0.4, cz: 0.4, rx: 21.0, rz: 15.0 }); // 고대 석판 광장 타원(스플랫 마스크와 동일)
export const VILLAGE_CLEAR = Object.freeze({
  shrine: 4.8,      // 초코 여신 성소 원형 플랫폼 + 상호작용 링 중심
  campfire: 2.7,    // 모닥불 주변
  playerStart: 1.7, // 플레이어 시작 지점(발밑 링)
  npc: 1.0,         // NPC 발밑
  obstaclePad: 0.5, // 건물·시설·장애물 상호작용 반경 여유
  roadEdge: 0.30,   // 흙길 안쪽(가장자리 페더 밖으로만)
  puddlePad: 1.02,  // 물웅덩이 안쪽 금지(테두리 바깥만)
  wallPad: 0.32,    // 건물 외벽 footprint 여유
});

/* ── ① 마을 전용 따뜻한 톤 기준표 (던전 테마 무변경) ────────────────────────
   기존 마을(쿨 블루 달빛 + 회청색 안개)을 '따뜻한 노을·황혼 + 모닥불 호박빛'으로 가볍게 기운다.
   ※ 마을은 town_v45.update() 의 syncTristramLighting()/syncAtmosphere() 가 매 프레임 씬 조명·안개를 잡으므로,
      town_v45.js 도 이 기준표를 그대로 읽어 쓴다(한곳 기준표 · 던전 테마는 무변경). */
export const VILLAGE_WARM_THEME = Object.freeze({
  ambient: Object.freeze({ color: 0x8f7f7c, intensity: 1.00 }),        // 쿨 블루 0x5e6b92/0x6f79a4 → 따뜻한 회색-로즈
  hemi: Object.freeze({ sky: 0xd6bc9c, ground: 0x584330, intensity: 0.88 }), // 하늘빛 노을 크림 · 땅빛 따뜻한 흙
  moon: Object.freeze({ color: 0xd8c2a6, intensity: 0.75 }),           // 푸른 달빛 0xa8b8ea → 따뜻한 황혼빛
  floorFill: Object.freeze({ color: 0xffc98e, intensity: 0.55 }),      // 바닥 호박빛 보조광(모닥불 온기 · 기존 0.28)
  keySun: Object.freeze({ color: 0xffbe7a, intensity: 1.8, target: Object.freeze([0, 1.2, 0]), dir: Object.freeze([-0.58, 0.34, -0.74]) }), // v4.9 낮은 노을 키라이트 유지
  sceneFog: Object.freeze({ color: 0xcfa37a, density: 0.0026 }),       // 안개색 푸른 #9fd0ec → 노을빛(진하기는 거의 유지)
  sceneBackground: 0xb98b66,                                            // #7fc0ec → 따뜻한 황혼 배경
  weatherFog: Object.freeze({ fogColor: '#d8b28a', fogDensity: 0.10, fogHeight: 1.6 }), // 높이안개: 회청색 → 따뜻한 황혼 안개
  sky: Object.freeze({ zenith: 0x2e3760, mid: 0x6f5068, horizon: 0xd9996a, ground: 0x6b5a4e,
    sun: 0xffb36b, sunDir: Object.freeze([-0.58, 0.30, -0.74]), glow: 0.45, cloud: 0.47, cloudOpacity: 0.90,
    cloudLit: 0xf0c9a0, cloudShade: 0x8a7078 }),
  puddles: Object.freeze({ shallow: 0x3a2f22, deep: 0x120c08, skyH: 0x8a6a50, skyZ: 0x3a2c2a, skyG: 0x1a120e }), // 웅덩이 반사도 따뜻하게
});

/* ── ② 마을 스플랫 따뜻한 색 보정 ────────────────────────────────────────── */
// 기존 [0.55, 0.52, 0.48] 는 바닥 전체를 차갑고 어둡게 눌렀다 → 따뜻한 올리브·호박빛으로 살짝 올린다.
export const VILLAGE_SPLAT_TINT = Object.freeze([0.80, 0.71, 0.56]);
// 잔디 레이어 색조(splat `grassTint`, 기본 [0.74,0.90,0.72]) — leafy_grass 텍스처가 마른 잎색이라
// 따뜻한 splatTint 만 곱하면 베이지·갈색이 된다 → 잔디 레이어만 초록을 살려 따뜻한 올리브·골든 그린으로.
// 최종: ah(151,131,89 sRGB) × tint × splatTint ≈ sRGB(106,119,44) — 어두운 이끼·올리브 잔디(형광 초록 아님).
export const VILLAGE_SPLAT_GRASS_TINT = Object.freeze([0.56, 1.14, 0.40]);

/* ── ③ 입체 풀 포기 풀잎 색 팔레트 (형광 초록 금지 · 올리브·골든·마른 풀잎) ─
   base = 뿌리쪽 짙은 색, tip = 끝쪽 밝은 색(sRGB 0..255). 다크초코 기본 풀잎 팔레트의 따뜻한 변주. */
const BLADE_OLIVE = Object.freeze({ base: Object.freeze([30, 40, 22]), tip: Object.freeze([116, 126, 60]) });
const BLADE_GOLDGREEN = Object.freeze({ base: Object.freeze([36, 42, 22]), tip: Object.freeze([142, 132, 62]) });
const BLADE_GOLDSTRAW = Object.freeze({ base: Object.freeze([46, 42, 24]), tip: Object.freeze([166, 140, 78]) });
const BLADE_DRYSTRAW = Object.freeze({ base: Object.freeze([56, 48, 28]), tip: Object.freeze([182, 160, 104]) });
const BLADE_MOSS = Object.freeze({ base: Object.freeze([24, 34, 20]), tip: Object.freeze([92, 104, 54]) });

// 11장 블레이드 — 한 포기 안에 올리브·골든그린·마른 풀잎이 섞여 자연스럽게 변주된다.
export const VILLAGE_GRASS_BLADE_PALETTE = Object.freeze([
  BLADE_OLIVE, BLADE_GOLDGREEN, BLADE_OLIVE, BLADE_MOSS, BLADE_GOLDGREEN, BLADE_GOLDSTRAW,
  BLADE_OLIVE, BLADE_GOLDGREEN, BLADE_DRYSTRAW, BLADE_GOLDSTRAW, BLADE_MOSS,
]);

// 인스턴스별 색조(곱셈) — 따뜻한 황금빛/마른 풀잎이 군데군데 도드라지게.
export const VILLAGE_GRASS_TINTS = Object.freeze([
  0xf2e6c2, 0xf2e6c2, 0xf2e6c2, // 올리브·골든그린 기본
  0xf6e0b0, 0xffdfa0, 0xffe4a6, // 따뜻한 황금빛
  0xffe9b8, 0xf0dcae,           // 마른 풀잎
  0xe4e6ba, 0xd2d9a6,           // 깊은 이끼 그늘
]);

/* ── 결정론 난수 · 거리 유틸 ─────────────────────────────────────────────── */
function mulberry32(a) {
  let s = (a >>> 0) || 1;
  return function () {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function segDist(px, pz, ax, az, bx, bz) {
  const pax = px - ax, paz = pz - az, bax = bx - ax, baz = bz - az;
  const h = clamp((pax * bax + paz * baz) / Math.max(1e-6, bax * bax + baz * baz), 0, 1);
  return Math.hypot(pax - bax * h, paz - baz * h);
}
/** 흙길 가장자리까지의 거리(음수 = 길 안쪽, 0 = 길 가장자리, 양수 = 길 밖). */
export function villageRoadDist(x, z, roads) {
  let best = Infinity;
  if (!Array.isArray(roads)) return best;
  for (let r = 0; r < roads.length; r += 1) {
    const rd = roads[r];
    if (!rd || !Array.isArray(rd.pts) || rd.pts.length < 2) continue;
    const half = (isNum(rd.width) ? rd.width : 3) * 0.5;
    for (let q = 0; q < rd.pts.length - 1; q += 1) {
      const d = segDist(x, z, rd.pts[q][0], rd.pts[q][1], rd.pts[q + 1][0], rd.pts[q + 1][1]) - half;
      if (d < best) best = d;
    }
  }
  return best;
}
/** 웅덩이 타원 정규화 거리(1 미만 = 물 안쪽, 1 = 가장자리). 스플랫 마스크·실사 물 메시와 같은 0.92/0.93 배율. */
export function villagePuddleFactor(x, z, pz) {
  const dx = x - pz[0], dz = z - pz[1], c = Math.cos(pz[4] || 0), s = Math.sin(pz[4] || 0);
  const ex = dx * c + dz * s, ez = -dx * s + dz * c;
  return Math.hypot(ex / Math.max(1e-3, pz[2] * 0.92), ez / Math.max(1e-3, pz[3] * 0.92));
}
/** 광장 타원 정규화 반경(0 = 성소 중심, 1 = 판석 광장 테두리). */
export function villagePlazaRadius(x, z) {
  return Math.hypot((x - VILLAGE_PLAZA.cx) / VILLAGE_PLAZA.rx, (z - VILLAGE_PLAZA.cz) / VILLAGE_PLAZA.rz);
}

/* ── ④ 지면 잔디 피복(lawn coverage) — 마을 전용 ────────────────────────────
   실제 마을 바닥은 town_v45 의 3중 레이어(v4.9):
     TownV48_Ground(대지) → TownV49_Mud(짓밟힌 흙·진흙 광장) → TownV48_PlazaSlab(성소 판석 고리·앞마당·길).
   v91 은 (a) TownV48_Ground 에 4레이어 스플랫(따뜻한 잔디)을 적용하고,
             (b) TownV49_Mud 마스크에서 잔디 피복 구역을 덜어내 스플랫 잔디를 드러낸다.
   비울 곳: 여신 성소 판석 고리(r 7m)·판석 앞마당/길/우물/게시판/포탈·석판 주 이동로·흙길 리본·
            모닥불 주변·플레이어 링·성문·건물 외벽·웅덩이 물 안. */
// tristramSlabMaskCanvas 의 고정 판석 blobs(성소 고리·대장장/여관 앞마당·연결 길·우물/게시판/포탈) + 페더 여유
export const VILLAGE_SLAB_BLOBS = Object.freeze([
  Object.freeze([0.0, 0.0, 7.4]),     // 성소 판석 고리(단상 3.3m 바깥 ~6.8m)
  Object.freeze([-11.2, -6.0, 5.0]),  // 대장장 앞마당
  Object.freeze([12.4, -7.4, 5.0]),   // 여관 앞마당
  Object.freeze([6.2, -2.2, 3.5]), Object.freeze([-5.8, -1.8, 3.2]), // 성소↔앞마당 판석 길
  Object.freeze([-8.0, 1.4, 2.5]),    // 우물 판석
  Object.freeze([-13.2, 10.6, 2.7]),  // 게시판 앞
  Object.freeze([19.0, 1.2, 3.3]),    // 포탈 앞
]);
// 스플랫 뭄과 톤 정합용 노이즈 (Math.random 금지 · 결정론)
function vlgFract(x) { return x - Math.floor(x); }
function vlgHash2(x, y) { const px = vlgFract(x * 127.1), py = vlgFract(y * 311.7); const d = px * (px + 45.32) + py * (py + 45.32); return vlgFract((px + d) * (py + d)); }
function vlgNoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = vlgHash2(ix, iy), b = vlgHash2(ix + 1, iy), c = vlgHash2(ix, iy + 1), d = vlgHash2(ix + 1, iy + 1);
  const t = a + (b - a) * fx, u = c + (d - c) * fx;
  return t + (u - t) * fy;
}
function vlgFbm(x, y) { let v = 0, a = 0.55; for (let k = 0; k < 3; k += 1) { v += a * vlgNoise(x, y); x = x * 2.07 + 13.1; y = y * 2.07 + 7.7; a *= 0.5; } return v; }
function ss(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

/** 지점(world/local 마을 좌표)의 초지 피복 0..1 — 높으면 잔디, 0 이면 반드시 비우는 곳(판석·흙길·모닥불·물 등). */
export function villageLawnCoverage(wx, wz, layout) {
  if (!isNum(wx) || !isNum(wz)) return 0;
  const lay = layout && typeof layout === 'object' ? layout : null;
  let fade = 1;
  // 1) 판석 고리·앞마당·판석 길(비움) — blob 경계 1.02 → 1.30 페더
  for (let i = 0; i < VILLAGE_SLAB_BLOBS.length; i += 1) {
    const B = VILLAGE_SLAB_BLOBS[i];
    const d = Math.hypot(wx - B[0], wz - B[1]) / B[2];
    if (d < 1.02) return 0;
    if (d < 1.30) fade = Math.min(fade, (d - 1.02) / 0.28);
  }
  if (lay) {
    // 2) 흙길 리본(석판 주 이동로) — 가장자리 0.30 안쪽 비움
    const rd = villageRoadDist(wx, wz, lay.roads);
    if (rd < 0.30) return 0;
    if (rd < 0.95) fade = Math.min(fade, (rd - 0.30) / 0.65);
    // 3) 모닥불 주변
    if (lay.camp) { const d = Math.hypot(wx - lay.camp.x, wz - lay.camp.z); if (d < 2.7) return 0; if (d < 3.5) fade = Math.min(fade, (d - 2.7) / 0.8); }
    // 4) 플레이어 시작·발밑 링
    if (lay.playerStart) { const d = Math.hypot(wx - lay.playerStart.x, wz - lay.playerStart.z); if (d < 1.7) return 0; if (d < 2.4) fade = Math.min(fade, (d - 1.7) / 0.7); }
    // 5) 성문·웨이포인트
    if (lay.gate) {
      const d = Math.hypot(wx - lay.gate.x, wz - lay.gate.z); if (d < 3.0) return 0; if (d < 3.8) fade = Math.min(fade, (d - 3.0) / 0.8);
      const ax = isNum(lay.gate.anchorX) ? lay.gate.anchorX : 22.0, az = isNum(lay.gate.anchorZ) ? lay.gate.anchorZ : 0.8;
      const d2 = Math.hypot(wx - ax, wz - az); if (d2 < 2.5) return 0; if (d2 < 3.2) fade = Math.min(fade, (d2 - 2.5) / 0.7);
    }
    // 6) 건물 외벽(회전 반영) — 벽 안쪽·벽 바로 앞 0.32m 비움, 0.92m 까지 페더
    if (Array.isArray(lay.buildings)) {
      for (let i = 0; i < lay.buildings.length; i += 1) {
        const b = lay.buildings[i]; if (!b) continue;
        const c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0), dx = wx - b.x, dz = wz - b.z;
        const lx = dx * c - dz * s, lz = dx * s + dz * c;
        const qx = Math.abs(lx) - b.w * 0.5, qz = Math.abs(lz) - b.d * 0.5;
        if (qx <= 0 && qz <= 0) return 0;
        const od = Math.hypot(Math.max(qx, 0), Math.max(qz, 0));
        if (od < 0.32) return 0;
        if (od < 0.92) fade = Math.min(fade, (od - 0.32) / 0.6);
      }
    }
    // 7) 물웅덩이 — 물 안(1.02) 비움, 테두리 1.36 까지 페더
    if (Array.isArray(lay.puddles)) {
      for (let i = 0; i < lay.puddles.length; i += 1) {
        const pz = lay.puddles[i]; if (!Array.isArray(pz) || pz.length < 5) continue;
        const f = villagePuddleFactor(wx, wz, pz);
        if (f < 1.02) return 0;
        if (f < 1.36) fade = Math.min(fade, (f - 1.02) / 0.34);
      }
    }
  }
  // 8) 초지·광장 패치 가중치
  const pr = villagePlazaRadius(wx, wz);
  const n1 = vlgFbm(wx * 0.16 + 21.0, wz * 0.16 + 5.0);
  const n2 = vlgFbm(wx * 0.31 + 4.0, wz * 0.31 + 13.0);
  const mix = clamp(n1 * 0.68 + n2 * 0.32, 0, 1);
  const dirt = ss(0.34, 0.64, mix);
  const outerBase = clamp(0.95 - dirt * 0.48, 0.40, 0.96);        // 광장 밖 초지 0.47~0.95 (맨흙 패치 변주)
  const rim = ss(0.46, 0.92, pr);                                // 광장 테두리 띠(성소 고리 밖에서 완만히)
  const patch = ss(0.46, 0.74, mix);                            // 이끼·풀 패치
  const innerPatch = patch * ss(0.26, 0.58, pr) * 0.50;          // 광장 안 이끼 패치(성소 고리 밖)
  const plazaW = Math.max(rim * clamp(0.42 + patch * 0.55, 0, 1), innerPatch);
  const inside = 1 - ss(0.94, 1.16, pr);
  const w = plazaW * inside + outerBase * (1 - inside);
  return clamp(w * fade, 0, 1);
}

/* ── ⑤ 입체 풀 포기 · 이끼 바위 결정론 배치 ───────────────────────────────
   opts = { layout, obstacles, facilities, npcStarts, mobile, seed } */
export function buildVillageGrassScatter(opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const layout = o.layout;
  const empty = { grass: [], rocks: [], stats: { grass: 0, rocks: 0, zones: {} } };
  if (!layout || typeof layout !== 'object') return empty;
  const mobile = !!o.mobile;
  const rng = mulberry32(isNum(o.seed) ? o.seed : 0x91a7);
  const bx = VILLAGE_BOUNDS.x, bz = VILLAGE_BOUNDS.z;
  const obstacles = Array.isArray(o.obstacles) ? o.obstacles : [];
  const facilities = Array.isArray(o.facilities) ? o.facilities : [];
  const npcStarts = Array.isArray(o.npcStarts) ? o.npcStarts : [];
  const buildings = Array.isArray(layout.buildings) ? layout.buildings : [];
  const trees = Array.isArray(layout.trees) ? layout.trees : [];
  const puddles = Array.isArray(layout.puddles) ? layout.puddles : [];
  const roads = Array.isArray(layout.roads) ? layout.roads : [];
  const shrine = layout.shrine || { x: 0, z: 0 };
  const camp = layout.camp || { x: -10.6, z: 5.6 };
  const well = layout.well || { x: -8.0, z: 1.4 };
  const playerStart = layout.playerStart || { x: 0, z: 12.3 };

  // 미시적 중복 방지 격자(0.72m 셀)
  const CELL = 0.72, grid = new Map();
  const keyOf = (ix, iz) => ix + ',' + iz;
  function tooClose(x, z, minDist) {
    const ix = Math.floor(x / CELL), iz = Math.floor(z / CELL);
    for (let a = -1; a <= 1; a += 1) {
      for (let b = -1; b <= 1; b += 1) {
        const arr = grid.get(keyOf(ix + a, iz + b));
        if (!arr) continue;
        for (let k = 0; k < arr.length; k += 1) {
          if (Math.hypot(x - arr[k][0], z - arr[k][1]) < minDist) return true;
        }
      }
    }
    return false;
  }
  function occupy(x, z) {
    const k = keyOf(Math.floor(x / CELL), Math.floor(z / CELL));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push([x, z]);
  }

  // 비울 곳(land 규칙 — 길·경계는 별도 검사)
  function blockedLand(x, z) {
    if (!isNum(x) || !isNum(z)) return true;
    if (Math.abs(x) > bx - 0.5 || Math.abs(z) > bz - 0.5) return true;
    // 여신 성소 원형 플랫폼 + 상호작용 링 중심
    if (Math.hypot(x - shrine.x, z - shrine.z) < VILLAGE_CLEAR.shrine) return true;
    // 모닥불 주변
    if (Math.hypot(x - camp.x, z - camp.z) < VILLAGE_CLEAR.campfire) return true;
    // 플레이어 시작·발밑 링
    if (Math.hypot(x - playerStart.x, z - playerStart.z) < VILLAGE_CLEAR.playerStart) return true;
    // NPC 발밑
    for (let i = 0; i < npcStarts.length; i += 1) {
      const n = npcStarts[i];
      if (n && Math.hypot(x - n.x, z - n.z) < VILLAGE_CLEAR.npc) return true;
    }
    // 시설 상호작용 반경
    for (let i = 0; i < facilities.length; i += 1) {
      const f = facilities[i];
      if (f && Math.hypot(x - f.x, z - f.z) < (isNum(f.r) ? f.r : 1.2) + VILLAGE_CLEAR.obstaclePad) return true;
    }
    // 장애물(우물·건물·포탈·상자·마차 등)
    for (let i = 0; i < obstacles.length; i += 1) {
      const ob = obstacles[i];
      if (ob && Math.hypot(x - ob.x, z - ob.z) < (isNum(ob.r) ? ob.r : 1) + VILLAGE_CLEAR.obstaclePad) return true;
    }
    // 건물 외벽 footprint(회전 반영) + 벽면 여유
    for (let i = 0; i < buildings.length; i += 1) {
      const b = buildings[i];
      if (!b) continue;
      const c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0);
      const dx = x - b.x, dz = z - b.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) < b.w * 0.5 + VILLAGE_CLEAR.wallPad && Math.abs(lz) < b.d * 0.5 + VILLAGE_CLEAR.wallPad) return true;
    }
    // 물웅덩이 안쪽
    for (let i = 0; i < puddles.length; i += 1) {
      if (villagePuddleFactor(x, z, puddles[i]) < VILLAGE_CLEAR.puddlePad) return true;
    }
    return false;
  }
  let lastRoad = Infinity;
  function roadOK(x, z, minD, maxD) {
    const d = villageRoadDist(x, z, roads);
    lastRoad = d;
    if (d < minD) return false;
    if (isNum(maxD) && d > maxD) return false;
    return true;
  }

  const grass = [];
  const rockList = [];
  const zones = {};
  function addGrass(zone, x, z, scale) {
    if (tooClose(x, z, 0.56)) return false;
    occupy(x, z);
    const tint = VILLAGE_GRASS_TINTS[Math.floor(rng() * VILLAGE_GRASS_TINTS.length) % VILLAGE_GRASS_TINTS.length];
    grass.push({ x: +x.toFixed(2), z: +z.toFixed(2), scale: +scale.toFixed(2), rotY: +(rng() * 6.283).toFixed(2), color: tint });
    zones[zone] = (zones[zone] || 0) + 1;
    return true;
  }
  function addRock(x, z, scale) {
    if (tooClose(x, z, 1.25)) return false;
    occupy(x, z);
    rockList.push({ x: +x.toFixed(2), z: +z.toFixed(2), scale: +scale.toFixed(2), rotY: +(rng() * 6.283).toFixed(2) });
    return true;
  }

  const N = mobile
    ? { lawn: 110, rim: 40, base: 5, tree: 2, well: 3, puddle: 1, gate: 3, road: 22, rocks: 12 }
    : { lawn: 270, rim: 105, base: 8, tree: 3, well: 7, puddle: 3, gate: 7, road: 55, rocks: 24 };

  // 1) 광장 밖 초지 — 마을 바깥 띠의 잔디밭
  for (let n = 0, g = 0; g < N.lawn && n < N.lawn * 40; n += 1) {
    const x = -26.4 + rng() * 52.8, z = -20.4 + rng() * 40.8;
    if (villagePlazaRadius(x, z) < 1.02) continue;
    if (blockedLand(x, z)) continue;
    if (!roadOK(x, z, 0.38)) continue;
    if (addGrass('lawn', x, z, 0.50 + rng() * 0.55)) g += 1;
  }
  // 2) 광장 테두리 — 판석이 잔디로 스며드는 경계띠(낮게)
  for (let n = 0, g = 0; g < N.rim && n < N.rim * 40; n += 1) {
    const ang = rng() * Math.PI * 2, pr = 0.82 + rng() * 0.30;
    const x = VILLAGE_PLAZA.cx + Math.cos(ang) * pr * VILLAGE_PLAZA.rx;
    const z = VILLAGE_PLAZA.cz + Math.sin(ang) * pr * VILLAGE_PLAZA.rz;
    if (blockedLand(x, z)) continue;
    if (!roadOK(x, z, 0.42)) continue;
    if (addGrass('rim', x, z, 0.42 + rng() * 0.42)) g += 1;
  }
  // 3) 건물 벽면·기단 주변 — 벽 바로 밖 0.3~0.8m 띠
  for (let i = 0; i < buildings.length; i += 1) {
    const b = buildings[i];
    if (!b) continue;
    const c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0);
    for (let n = 0, g = 0; g < N.base && n < N.base * 30; n += 1) {
      const side = Math.floor(rng() * 4), t = rng() * 2 - 1;
      let lx, lz;
      if (side === 0 || side === 1) {
        lx = t * (b.w * 0.5 + 0.12);
        lz = (side === 0 ? 1 : -1) * (b.d * 0.5 + 0.36 + rng() * 0.42);
      } else {
        lz = t * (b.d * 0.5 + 0.12);
        lx = (side === 2 ? 1 : -1) * (b.w * 0.5 + 0.36 + rng() * 0.42);
      }
      const x = b.x + lx * c + lz * s;
      const z = b.z - lx * s + lz * c;
      if (blockedLand(x, z)) continue;
      if (!roadOK(x, z, 0.28)) continue;
      if (addGrass('base', x, z, 0.45 + rng() * 0.45)) g += 1;
    }
  }
  // 4) 나무 밑 — 뿌리 둘레 고리
  for (let i = 0; i < trees.length; i += 1) {
    const tr = trees[i];
    if (!Array.isArray(tr)) continue;
    const tx = tr[0], tz = tr[1], ts = isNum(tr[2]) ? tr[2] : 1;
    for (let n = 0, g = 0; g < N.tree && n < N.tree * 12; n += 1) {
      const ang = rng() * Math.PI * 2, r = (0.55 + rng() * 0.55) * (0.9 + ts * 0.2);
      const x = tx + Math.cos(ang) * r, z = tz + Math.sin(ang) * r;
      if (blockedLand(x, z)) continue;
      if (!roadOK(x, z, 0.25)) continue;
      if (addGrass('tree', x, z, 0.40 + rng() * 0.40)) g += 1;
    }
  }
  // 5) 우물(분수) 주변 — 둘레 고리(웅덩이 바깥)
  for (let n = 0, g = 0; g < N.well && n < N.well * 30; n += 1) {
    const ang = rng() * Math.PI * 2, r = 2.55 + rng() * 0.75;
    const x = well.x + Math.cos(ang) * r, z = well.z + Math.sin(ang) * r;
    if (blockedLand(x, z)) continue;
    if (!roadOK(x, z, 0.35)) continue;
    if (addGrass('well', x, z, 0.42 + rng() * 0.35)) g += 1;
  }
  // 6) 웅덩이 테두리
  for (let i = 0; i < puddles.length; i += 1) {
    const pz = puddles[i];
    if (!Array.isArray(pz) || pz.length < 5) continue;
    const c = Math.cos(pz[4] || 0), s = Math.sin(pz[4] || 0);
    for (let n = 0, g = 0; g < N.puddle && n < N.puddle * 14; n += 1) {
      const ang = rng() * Math.PI * 2, f = 1.08 + rng() * 0.22;
      const ex = Math.cos(ang) * f * pz[2] * 0.92, ez = Math.sin(ang) * f * pz[3] * 0.92;
      const x = pz[0] + ex * c - ez * s, z = pz[1] + ex * s + ez * c;
      if (blockedLand(x, z)) continue;
      if (!roadOK(x, z, 0.25)) continue;
      if (addGrass('puddle', x, z, 0.40 + rng() * 0.32)) g += 1;
    }
  }
  // 7) 성문 양옆 — 잿빛 성문/웨이포인트 좌우 담장 밑
  for (let n = 0, g = 0; g < N.gate && n < N.gate * 40; n += 1) {
    const x = -25.6 + rng() * 6.4;
    const z = 0.8 + (rng() < 0.5 ? -1 : 1) * (2.0 + rng() * 2.5);
    if (blockedLand(x, z)) continue;
    if (!roadOK(x, z, 0.35)) continue;
    if (addGrass('gate', x, z, 0.45 + rng() * 0.40)) g += 1;
  }
  // 8) 길가 가장자리 — 흙길 가장자리 페더 바깥 띠
  for (let n = 0, g = 0; g < N.road && n < N.road * 50; n += 1) {
    const x = -26.0 + rng() * 52.0, z = -20.0 + rng() * 40.0;
    if (blockedLand(x, z)) continue;
    if (!roadOK(x, z, 0.22, 0.88)) continue;
    if (addGrass('road', x, z, 0.45 + rng() * 0.42)) g += 1;
  }
  // 이끼 바위 — 광장 밖·길 밖에만 드문드문(기존보다 살짝 작게, 시야 방해 금지)
  for (let n = 0, g = 0; g < N.rocks && n < N.rocks * 50; n += 1) {
    const x = -26.2 + rng() * 52.4, z = -20.2 + rng() * 40.4;
    if (villagePlazaRadius(x, z) < 1.03) continue;
    if (blockedLand(x, z)) continue;
    if (!roadOK(x, z, 0.45)) continue;
    if (addRock(x, z, 0.32 + rng() * 0.55)) g += 1;
  }

  return { grass, rocks: rockList, stats: { grass: grass.length, rocks: rockList.length, zones } };
}

export default {
  MODULE_ID, MODULE_VERSION, VILLAGE_BOUNDS, VILLAGE_PLAZA, VILLAGE_CLEAR, VILLAGE_SLAB_BLOBS,
  VILLAGE_WARM_THEME, VILLAGE_SPLAT_TINT, VILLAGE_SPLAT_GRASS_TINT, VILLAGE_GRASS_BLADE_PALETTE, VILLAGE_GRASS_TINTS,
  villageRoadDist, villagePuddleFactor, villagePlazaRadius, villageLawnCoverage, buildVillageGrassScatter,
};
