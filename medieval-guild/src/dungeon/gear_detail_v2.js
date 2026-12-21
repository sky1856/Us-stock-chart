// gear_detail_v2.js — 《다크 솔트》 고급 3D 장비 리모델링 시안 v2 (곡면·금테·엠블럼 · 7등신 UAL 전용)
// 'use strict';
// ── 왜 만든 것인가 ─────────────────────────────────────────────────────────────
//  · 피드백: "장비들 디테일좀 업데이트 못하나 / 레고같어"
//  · 기존 bag_hero_gear_3d.js(박스 프리미티브: 육각 판자 방패·박스 칼날·구형 캡 투구·Lathe 흉갑)와
//    v48 기본 장비(평면 라메·단순 투구)를 대체하는 **고급 3D 장비 파츠 시안**.
//  · 곡면 스무딩(shellGeo/loftY/tube/extrude + Bevel)으로 재구성:
//      ① 방패  — 곡면 카이트 실드 + 두꺼운 금테 베벨 + 중앙 사자/십자 엠블럼 + 리벳
//      ② 투구  — 바이저 슬릿 · 코가리개 · 곡선 뿔 · 금빛 크레스트(볏) · 목 보호 판금(고르제)
//      ③ 갑옷  — 다층 곡면 흉갑(흉판·복판·폴드 3겹) + 4겹 겹침 견갑(폴드런) + 벨트/태셋 + 천 물리 망토
//      ④ 대검  — 양면 베벨(다이아 단면) · 중앙 룬 홈(발광) · 정교한 십자 코등이 · 가죽 감긴 손잡이 · 포멜
//  · 재질은 PBR(metalness/roughness + v49 고해상도 맵 공유) + 모서리 베벨 하이라이트 톤.
//  · 좌표계: ual_pbr_gear_v48.js 와 동일 — 바인드 포즈 모델 좌표(정면 +Z, 좌측 +X, 위 +Y).
//  · THREE·G(지오메트리 키트)·kit 는 ctx 로 주입(순수 모듈) · Math.random 없음 · DOM 없음 · 결정론.
//
// 사용(시안/통합):
//   import { registerGearDetailV2, attachGearDetailV2, GEAR_DETAIL_V2_BLOCKS } from './gear_detail_v2.js';
//   registerGearDetailV2({ THREE, G, kit, registry: kit.__gearRegistry });
//   hero.attachBlock('helm', 'warrior_helm_gd2'); ...  // 또는 attachGearDetailV2(THREE, hero)

import { createGeomKit } from './ual_pbr_geometry_v48.js';

export const GEAR_DETAIL_V2_SOURCE = 'gear_detail_v2';
export const GEAR_DETAIL_V2_VERSION = '2.0.0';

/** v2 고급 장비 블록 id — warrior 전용 시안(궁수·마법사는 기존 v48/v49 블록 유지) */
export const GEAR_DETAIL_V2_BLOCKS = Object.freeze({
  warrior: Object.freeze({
    helm: 'warrior_helm_gd2',
    chest: 'warrior_cuirass_gd2',
    belt: 'warrior_belt_gd2',
    shoulderL: 'warrior_pauldron_gd2_L',
    shoulderR: 'warrior_pauldron_gd2_R',
    offhandL: 'warrior_shield_gd2',
    weaponR: 'warrior_greatsword_gd2',
  }),
});

export const GEAR_DETAIL_V2_LABELS = Object.freeze({
  helm: '고급 투구 v2 — 바이저 슬릿·코가리개·곡선 뿔·금빛 크레스트·고르제',
  chest: '고급 흉갑 v2 — 다층 곡면 흉판·복판·폴드 + 사자/십자 메달리온',
  belt: '고급 벨트/태셋 v2 — 금장 버클·겹침 태셋 2단',
  shoulderL: '고급 견갑 v2(좌) — 4겹 겹침 폴드런 + 금빛 날개 크레스트',
  shoulderR: '고급 견갑 v2(우) — 4겹 겹침 폴드런 + 금빛 날개 크레스트',
  offhandL: '고급 방패 v2 — 곡면 카이트 실드·금테 베벨·사자/십자 엠블럼·리벳',
  weaponR: '고급 대검 v2 — 양면 베벨·룬 홈(발광)·십자 코등이·가죽 감긴 손잡이·포멜',
});

const D = Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;

/* 토르소 단면 프로파일 (ual_pbr_gear_v48.js 실측과 동일) */
const TX = [[1.16, 0.132], [1.20, 0.140], [1.26, 0.150], [1.32, 0.158], [1.38, 0.170], [1.44, 0.176], [1.48, 0.172], [1.51, 0.158], [1.54, 0.118]];
const TZ = [[1.16, 0.098], [1.20, 0.104], [1.26, 0.110], [1.32, 0.118], [1.38, 0.124], [1.44, 0.121], [1.48, 0.111], [1.51, 0.100], [1.54, 0.078]];
const TCZ = [[1.16, 0.006], [1.26, 0.004], [1.38, 0.000], [1.48, -0.008], [1.54, -0.012]];

function torsoPt(G, y, thetaDeg, out, e) {
  const rx = G.curve1(TX, y) + (out || 0), rz = G.curve1(TZ, y) + (out || 0), cz = G.curve1(TCZ, y);
  const th = thetaDeg * D, ex = e === undefined ? 0.86 : e;
  const s = Math.sin(th), c = Math.cos(th);
  return [rx * Math.sign(s) * Math.pow(Math.abs(s), ex), y, cz + rz * Math.sign(c) * Math.pow(Math.abs(c), ex)];
}

/* ═══════════════════════ 재질 — PBR 금속·금테·룬 발광·가죽 (베벨 하이라이트 톤) ═══════════════════════ */
export function createGearDetailMaterialsV2(THREE, kit) {
  const K = (kit && kit.mats) || {};
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const nrm = (m, s) => (m && m.normalMap ? { normalMap: m.normalMap, normalScale: new THREE.Vector2(s || 1, s || 1) } : {});
  const goldN = nrm(K.brass, 0.55);
  const ironN = nrm(K.steel, 0.9);
  const leatherN = nrm(K.leatherDark, 1.1);

  const steelDark = std(Object.assign({
    color: 0x252d38, metalness: 0.9, roughness: 0.5, envMapIntensity: 0.72, emissive: 0x030405, emissiveIntensity: 0.2,
  }, ironN));
  steelDark.name = 'gd2_steel_dark';

  const steelLight = std(Object.assign({
    color: 0x8d99aa, metalness: 1.0, roughness: 0.26, envMapIntensity: 1.0, emissive: 0x070a0e, emissiveIntensity: 0.25,
  }, ironN));
  steelLight.name = 'gd2_steel_highlight';

  const gold = std(Object.assign({
    color: 0x8f6519, metalness: 1.0, roughness: 0.38, envMapIntensity: 0.9, emissive: 0x1a0f03, emissiveIntensity: 0.3,
  }, goldN));
  gold.name = 'gd2_gold';

  const goldBright = std(Object.assign({
    color: 0xb98a30, metalness: 1.0, roughness: 0.28, envMapIntensity: 1.1, emissive: 0x2a1904, emissiveIntensity: 0.4,
  }, goldN));
  goldBright.name = 'gd2_gold_bright';

  const steelFace = std(Object.assign({
    color: 0x1e252e, metalness: 0.88, roughness: 0.56, envMapIntensity: 0.55, emissive: 0x030405, emissiveIntensity: 0.2,
  }, ironN));
  steelFace.name = 'gd2_steel_face';

  const rune = std({ color: 0xe0a245, emissive: 0x9a5510, emissiveIntensity: 2.0, roughness: 0.3, metalness: 0.3 });

  const groove = std({ color: 0x0b0e13, metalness: 0.75, roughness: 0.55, envMapIntensity: 0.25, emissive: 0x010203, emissiveIntensity: 0.2 });
  groove.name = 'gd2_groove_dark';
  rune.name = 'gd2_rune';

  const gem = std({ color: 0xc7461a, emissive: 0x6e2408, emissiveIntensity: 1.6, roughness: 0.1, metalness: 0.15 });
  gem.name = 'gd2_gem';

  const horn = std(Object.assign({
    color: 0x14151a, metalness: 0.5, roughness: 0.42, envMapIntensity: 0.75, emissive: 0x020304, emissiveIntensity: 0.3,
  }, ironN));
  horn.name = 'gd2_horn';

  const leather = std(Object.assign({ color: 0x3a2718, roughness: 0.9, metalness: 0.02, envMapIntensity: 0.35 }, leatherN));
  leather.name = 'gd2_leather';

  const leatherDark = std(Object.assign({ color: 0x1d140d, roughness: 0.95, metalness: 0.02, envMapIntensity: 0.3 }, leatherN));
  leatherDark.name = 'gd2_leather_dark';

  const crimson = std({ color: 0x2c0a0c, roughness: 0.62, metalness: 0.05, envMapIntensity: 0.3, emissive: 0x0a0102, emissiveIntensity: 0.3 });
  crimson.name = 'gd2_crimson_enamel';

  const dark = std({ color: 0x040506, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.05, side: THREE.DoubleSide });
  dark.name = 'gd2_interior_dark';

  const all = { steelDark, steelFace, steelLight, gold, goldBright, rune, groove, gem, horn, leather, leatherDark, crimson, dark };
  return Object.assign({}, all, {
    dispose() { for (const m of Object.values(all)) { try { m.dispose(); } catch (e) { /* noop */ } } },
  });
}

export function ensureGearDetailMatsV2(THREE, kit) {
  if (!kit.__gd2Mats) kit.__gd2Mats = createGearDetailMaterialsV2(THREE, kit);
  return kit.__gd2Mats;
}

/* ═══════════════════════ 공용 유틸 ═══════════════════════ */
function packItemsV2(ctx, items) {
  const { THREE, G } = ctx;
  const byMat = new Map();
  for (const it of items) {
    if (!it || !it.geo) continue;
    if (!byMat.has(it.mat)) byMat.set(it.mat, []);
    byMat.get(it.mat).push(it.geo);
  }
  const group = new THREE.Group();
  let tris = 0;
  for (const [mat, geos] of byMat) {
    const merged = geos.length === 1 ? geos[0] : G.merge(geos);
    if (geos.length > 1) for (const g of geos) if (g !== merged && g.dispose) g.dispose();
    if (merged.index) { const ni = merged.toNonIndexed(); merged.dispose(); const mesh = new THREE.Mesh(ni, mat); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); tris += Math.round(ni.attributes.position.count / 3); continue; }
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
    tris += Math.round((merged.attributes.position ? merged.attributes.position.count : 0) / 3);
  }
  group.userData.gd2Tris = tris;
  return group;
}

function quatFromZTo(THREE, dir) {
  const q = new THREE.Quaternion();
  q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(dir[0], dir[1], dir[2]).normalize());
  return q;
}

/* ═══════════════════════ ① 대검 (weaponR · DEF-handR) ═══════════════════════
 *  손잡이 중심 = R.hand, 칼끝 = +Y (바인드 포즈), 날 너비 = X, 날 두께 = Z.
 *  · 다이아(양면 베벨) 단면 loftY + 모서리(절삭날) 베벨 하이라이트 튜브
 *  · 중앙 룬 홈(발광): 양면 풀러 + 룬 글리프 + 발광 라인
 *  · 정교한 십자 코등이: 중심 블록 + S자 곡선 퀼리언 + 카운터 퀼리언 + 보석
 *  · 가죽 감긴 손잡이(나선 랩) + 황동 페룰 + 다면체 포멜
 */
function buildGreatswordV2(ctx) {
  const { THREE, G, anchors } = ctx;
  const M = ctx.matsV2;
  const V = G.V3;
  const R = anchors.armR;
  const O = [R.hand[0], R.hand[1] + 0.006, R.hand[2]];
  const items = [];
  const add = (geo, mat) => { G.trs(geo, O); items.push({ geo, mat }); };

  /* ── 날(블레이드): 다이아 단면(양면 베벨) ── */
  const BLADE = [
    { y: 0.146, rx: 0.050, rz: 0.0155, p: 1.12 },
    { y: 0.200, rx: 0.055, rz: 0.0150, p: 1.12 },
    { y: 0.420, rx: 0.052, rz: 0.0135, p: 1.12 },
    { y: 0.700, rx: 0.046, rz: 0.0118, p: 1.12 },
    { y: 0.930, rx: 0.038, rz: 0.0098, p: 1.12 },
    { y: 1.070, rx: 0.026, rz: 0.0076, p: 1.12 },
    { y: 1.140, rx: 0.010, rz: 0.0044, p: 1.12 },
    { y: 1.162, rx: 0.0012, rz: 0.0012, p: 1.12 },
  ];
  const blade = G.loftY(BLADE, 8, { rot: 0, tileU: 1, tileV: 4 });
  add(blade, M.steelDark);

  const bRx = (y) => G.curve1(BLADE.map((r) => [r.y, r.rx]), y);
  const bRz = (y) => G.curve1(BLADE.map((r) => [r.y, r.rz]), y);

  /* ── 절삭날 모서리 베벨 하이라이트 (양쪽 ±X) ── */
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const y = lerp(0.165, 1.158, i / 16);
      pts.push(V(s * bRx(y) * 0.985, y, 0));
    }
    add(G.tube(pts, (t) => 0.0034 * (1 - 0.55 * t), 30, 5), M.steelLight);
  }
  /* ── 중앙 능선(ridge) 하이라이트: 앞·뒤 정중선 ── */
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const y = lerp(0.165, 1.150, i / 16);
      pts.push(V(0, y, s * bRz(y) * 0.99));
    }
    add(G.tube(pts, (t) => 0.0026 * (1 - 0.6 * t), 30, 5), M.steelLight);
  }

  /* ── 중앙 룬 홈(풀러) — 양면: 어두운 홈 + 발광 룬 라인 + 룬 글리프 ── */
  for (const s of [-1, 1]) {
    // 어두운 홈 패널 (날 표면에 얇게 얹은 인레이)
    const groove = G.gridGeo(4, 18, (u, v) => {
      const y = lerp(0.235, 0.925, v);
      const w = lerp(0.015, 0.007, v);
      const x = (u - 0.5) * 2 * w;
      return [x, y, s * (bRz(y) * 0.985 + 0.0012)];
    }, (u, v) => [u, v * 4], { flip: s < 0 });
    add(groove, M.groove); // 어두운 풀러 홈 안쪽(발광 룬 대비)
    // 발광 룬 라인
    const line = [];
    for (let i = 0; i <= 20; i++) { const y = lerp(0.25, 0.915, i / 20); line.push(V(0, y, s * (bRz(y) + 0.0022))); }
    add(G.tube(line, (t) => 0.0024 * (0.65 + 0.55 * Math.sin(t * Math.PI)), 30, 5), M.rune);
    // 룬 글리프: 마름모 노드 + 가로 획
    for (let k = 0; k < 6; k++) {
      const y = 0.30 + k * 0.108;
      const z = s * (bRz(y) + 0.0026);
      const dia = G.sphere(1, 4, 2); // 팔면체
      G.trs(dia, [0, y, z], [0, 0, Math.PI / 4], [0.0075, 0.017, 0.0032]);
      add(dia, M.rune);
      if (k < 5) {
        const yb = y + 0.054;
        const bar = G.box(0.022, 0.0032, 0.0032); G.trs(bar, [0, yb, s * (bRz(yb) + 0.0026)]);
        add(bar, M.rune);
      }
    }
  }

  /* ── 날 밑동 금장 칼라(리카소) ── */
  {
    const collar = G.loftY([
      { y: 0.140, rx: 0.058, rz: 0.0225, p: 2.4 }, { y: 0.156, rx: 0.061, rz: 0.0235, p: 2.4 },
      { y: 0.176, rx: 0.058, rz: 0.0215, p: 2.4 }, { y: 0.190, rx: 0.053, rz: 0.0185, p: 2.1 },
    ], 12, { tileU: 1.5, tileV: 1 });
    add(collar, M.gold);
    for (const s of [-1, 1]) {
      const g = G.sphere(1, 4, 2); G.trs(g, [0, 0.163, s * 0.0235], [0, 0, Math.PI / 4], [0.011, 0.014, 0.006]);
      add(g, M.gem);
    }
  }

  /* ── 십자 코등이(가드): 중앙 블록 + 곡선 퀼리언 + 카운터 퀼리언 + 보석 ── */
  {
    const core = G.loftY([
      { y: 0.078, rx: 0.052, rz: 0.020, p: 2.5 }, { y: 0.092, rx: 0.074, rz: 0.026, p: 2.6 },
      { y: 0.110, rx: 0.082, rz: 0.0275, p: 2.6 }, { y: 0.128, rx: 0.074, rz: 0.026, p: 2.6 },
      { y: 0.143, rx: 0.054, rz: 0.020, p: 2.5 },
    ], 14, { tileU: 2, tileV: 1 });
    add(core, M.gold);
    // 중심 보석 (앞·뒤) + 금테
    for (const s of [-1, 1]) {
      const ring = G.torus(0.019, 0.0055, 6, 16); G.trs(ring, [0, 0.110, s * 0.0275], [0, 0, 0]);
      add(ring, M.goldBright);
      const gem = G.sphere(1, 4, 2); G.trs(gem, [0, 0.110, s * 0.0305], [0, 0, Math.PI / 4], [0.013, 0.017, 0.008]);
      add(gem, M.gem);
    }
    // 곡선 퀼리언 (위로 살짝 휘는 S자) + 끝 보석
    for (const s of [-1, 1]) {
      const q = [V(s * 0.055, 0.110, 0.004), V(s * 0.105, 0.112, 0.008), V(s * 0.150, 0.120, 0.010), V(s * 0.188, 0.136, 0.006), V(s * 0.212, 0.156, 0.000)];
      add(G.tube(q, (t) => lerp(0.0165, 0.0038, Math.pow(t, 0.85)), 22, 7), M.goldBright);
      const tip = G.sphere(1, 4, 2); G.trs(tip, [s * 0.213, 0.158, 0.0], [0, 0, Math.PI / 4], [0.009, 0.012, 0.006]);
      add(tip, M.gem);
      // 카운터 퀼리언 (아래로 갈고리)
      const cq = [V(s * 0.075, 0.096, 0.002), V(s * 0.104, 0.072, 0.002), V(s * 0.118, 0.042, 0.000)];
      add(G.tube(cq, (t) => lerp(0.0115, 0.0034, t), 14, 6), M.gold);
      // 퀼리언 베이스 장식 고리
      const ring = G.torus(0.0175, 0.0048, 5, 14); G.trs(ring, [s * 0.060, 0.110, 0.004], [0, Math.PI / 2, 0]);
      add(ring, M.gold);
    }
  }

  /* ── 가죽 감긴 손잡이 + 황동 페룰 ── */
  {
    const grip = G.cyl(0.0188, 0.0202, 0.215, 14);
    G.trs(grip, [0, -0.028, 0]);
    add(grip, M.leatherDark);
    // 나선 감개(가죽 랩) — 원통을 5.5바퀴 감는 튜브
    const helix = [];
    const turns = 5.5, y0 = -0.122, y1 = 0.070;
    for (let i = 0; i <= 120; i++) {
      const t = i / 120, a = t * Math.PI * 2 * turns;
      helix.push(V(Math.sin(a) * 0.0208, lerp(y0, y1, t), Math.cos(a) * 0.0208));
    }
    add(G.tube(helix, 0.0042, 160, 5, { tileV: 8 }), M.leather);
    for (const yy of [-0.130, 0.076]) {
      const f = G.torus(0.0222, 0.0052, 6, 18); G.trs(f, [0, yy, 0], [Math.PI / 2, 0, 0]);
      add(f, M.goldBright);
    }
  }

  /* ── 포멜: 다면체 금빛 + 보석 ── */
  {
    const prof = [[0.0, -0.200], [0.010, -0.197], [0.024, -0.178], [0.031, -0.154], [0.023, -0.136], [0.020, -0.126]];
    add(G.lathe(prof, 14), M.gold);
    for (const s of [-1, 1]) {
      const g = G.sphere(1, 4, 2); G.trs(g, [0, -0.158, s * 0.019], [0, 0, Math.PI / 4], [0.011, 0.016, 0.007]);
      add(g, M.gem);
    }
    const ring = G.torus(0.013, 0.004, 5, 14); G.trs(ring, [0, -0.200, 0], [Math.PI / 2, 0, 0]);
    add(ring, M.goldBright);
  }

  const group = packItemsV2(ctx, items);
  group.name = 'GD2_greatsword_v2';
  return [{ bone: 'DEF-handR', group }];
}

/* ═══════════════════════ ② 곡면 카이트 실드 (offhandL · DEF-handL) ═══════════════════════
 *  로컬 프레임: XY 평면 · +Y 위 · +Z 정면(바깥). v48 카이트 실드와 같은 행렬로 왼팔에 부착.
 *  · 곡면(가로·세로 굴곡) 히터/카이트 형상 셸
 *  · 진홍 에나멜 필드 + 두꺼운 금테 베벨(바깥 굵은 금테 + 안쪽 얇은 금테) + 리벳 16개
 *  · 중앙 십자 + 사자 얼굴 보스(갈기 10갈래) 엠블럼 + 보석
 *  · 뒷면: 가죽 패드 · 팔 스트랩 · 철제 손잡이
 */
function buildShieldV2(ctx) {
  const { THREE, G, anchors } = ctx;
  const M = ctx.matsV2;
  const V = G.V3;
  const L = anchors.armL;
  const items = [];
  const add = (geo, mat) => items.push({ geo, mat });

  const Y_BOT = -0.415, Y_TOP = 0.300, W = 0.245;
  const WH = [[0.0, 0.012], [0.08, 0.072], [0.18, 0.130], [0.32, 0.186], [0.48, 0.222], [0.64, 0.238], [0.82, 0.246], [1.0, 0.238]];
  const halfW = (v) => G.curve1(WH, v);
  const surfZ = (x, v) => 0.062 * (1 - Math.pow(Math.abs(x) / W, 2.0)) + 0.010 * Math.sin(v * Math.PI) - 0.030;
  const midY = (v) => lerp(Y_BOT, Y_TOP, v);
  const surf = (u, v, off) => {
    const x = (u - 0.5) * 2 * halfW(v);
    const y = midY(v) - 0.040 * Math.pow((u - 0.5) * 2, 2) * Math.pow(v, 4);
    return [x, y, surfZ(x, v) + (off || 0)];
  };

  /* 곡면 법선(해석적 유한차분) — 셸 앞뒤 뒤집힘(밴드) 방지 */
  const surfNormal = (u, v) => {
    const e = 1e-3;
    const p0 = surf(u, v, 0);
    const pu = surf(Math.min(1, u + e), v, 0), pv = surf(u, Math.min(1, v + e), 0);
    const ax = [pu[0] - p0[0], pu[1] - p0[1], pu[2] - p0[2]], ay = [pv[0] - p0[0], pv[1] - p0[1], pv[2] - p0[2]];
    return [ax[1] * ay[2] - ax[2] * ay[1], ax[2] * ay[0] - ax[0] * ay[2], ax[0] * ay[1] - ax[1] * ay[0]];
  };
  const surfNormalInner = (u, v) => surfNormal(0.5 + (u - 0.5) * 0.88, 0.045 + v * 0.91);

  /* 본체 셸 (곡면 · 두께 16mm) */
  add(G.shellGeo(32, 18, (u, v) => surf(u, v, 0), 0.016, { normalFn: surfNormal, uvFn: (a, b) => [a * 2.2, b * 2.2] }), M.steelDark);

  /* 진홍 에나멜 필드 (외곽에서 6% 안쪽, 표면 +4mm) */
  add(G.shellGeo(26, 14, (u, v) => {
    const uu = 0.5 + (u - 0.5) * 0.88, vv = 0.045 + v * 0.91;
    return surf(uu, vv, 0.006);
  }, 0.006, { normalFn: surfNormalInner, uvFn: (a, b) => [a * 2, b * 2] }), M.crimson);

  /* 외곽 경로 샘플 (시계 방향) — 금테·리벳 배치용 */
  const outline = [];
  const tb = 0.02; // bottom tip → left edge up
  for (let i = 0; i <= 16; i++) outline.push(surf(0.5 - 0.5 * Math.sin((i / 16) * Math.PI / 2), lerp(0.0, 0.02, i / 16), 0));
  for (let i = 1; i <= 20; i++) outline.push(surf(0.0, lerp(0.02, 1.0, i / 20), 0));
  for (let i = 1; i <= 16; i++) outline.push(surf(lerp(0.0, 1.0, i / 16), 1.0, 0));
  for (let i = 1; i <= 20; i++) outline.push(surf(1.0, lerp(1.0, 0.02, i / 20), 0));
  for (let i = 1; i <= 16; i++) outline.push(surf(0.5 + 0.5 * Math.sin((i / 16) * Math.PI / 2), lerp(0.02, 0.0, i / 16), 0));
  // 경로 점을 Vector3 로
  const pathPts = outline.map((p) => V(p[0], p[1], p[2] + 0.004));

  /* 두꺼운 금테 베벨(바깥 굵은 금테) */
  add(G.tube(pathPts, 0.0155, 140, 8, { closed: true, tileU: 1, tileV: 14 }), M.goldBright);

  /* 안쪽 얇은 금테 (베벨 2단) */
  const innerPath = outline.map((p) => {
    const t = (p[1] - Y_BOT) / (Y_TOP - Y_BOT);
    const vv = clamp(0.52 + (clamp(t, 0.02, 0.98) - 0.52) * 0.86, 0.04, 0.96);
    const uu = 0.5 + ((p[0] / Math.max(1e-6, halfW(clamp(t, 0.02, 0.98)))) * 0.5) * 0.84;
    const q = surf(clamp(uu, 0.06, 0.94), vv, 0.010);
    return V(q[0], q[1], q[2]);
  });
  add(G.tube(innerPath, 0.0050, 140, 6, { closed: true }), M.gold);

  /* 리벳 — 외곽 금테 안쪽 16개 */
  for (let i = 0; i < 16; i++) {
    const t = i / 16;
    const u = 0.5 + 0.42 * Math.cos(t * Math.PI * 2 + Math.PI * 0.10);
    const v = clamp(0.52 + 0.42 * Math.sin(t * Math.PI * 2 + Math.PI * 0.10), 0.06, 0.94);
    const p = surf(u, v, 0.014);
    const rg = G.sphere(0.0075, 8, 6); G.trs(rg, p, null, [1, 1, 0.62]);
    add(rg, M.goldBright);
  }

  /* ── 중앙 엠블럼: 십자 + 사자 얼굴 보스 ── */
  // 세로 기둥 (y -0.20 .. +0.185), 가로 기둥 (x -0.15 .. +0.15, y 0.048..0.108) — 곡면 따라 올린 금판
  const barV = (u, v) => {
    const y = lerp(-0.205, 0.190, v);
    const hw = 0.030 + 0.020 * Math.pow(Math.abs(v - 0.42) / 0.60, 2.0);
    const x = (u - 0.5) * 2 * hw;
    const vv = clamp((y - Y_BOT) / (Y_TOP - Y_BOT), 0.02, 0.99);
    return [x, y, surfZ(x, vv) + 0.016];
  };
  add(G.shellGeo(8, 22, barV, 0.011, { center: [0, -0.05, -0.04], uvFn: (a, b) => [a, b * 3] }), M.goldBright);
  const barH = (u, v) => {
    const x = lerp(-0.155, 0.155, u);
    const hw = 0.028 + 0.014 * Math.pow(Math.abs(u - 0.5) * 2, 2.2);
    const y = 0.078 + (v - 0.5) * 2 * hw;
    const vv = clamp((y - Y_BOT) / (Y_TOP - Y_BOT), 0.02, 0.99);
    return [x, y, surfZ(x, vv) + 0.017];
  };
  add(G.shellGeo(20, 6, barH, 0.011, { center: [0, 0.08, -0.04], uvFn: (a, b) => [a * 3, b] }), M.goldBright);
  // 십자 끝 장식 (금 구슬 4개)
  for (const [cx, cy] of [[0, 0.185], [0, -0.200], [-0.152, 0.078], [0.152, 0.078]]) {
    const vv = clamp((cy - Y_BOT) / (Y_TOP - Y_BOT), 0.02, 0.99);
    const g = G.sphere(0.0135, 10, 8); G.trs(g, [cx, cy, surfZ(cx, vv) + 0.020], null, [1, 1, 0.65]);
    add(g, M.goldBright);
  }
  // 십자 룬 인레이 (발광 얇은 선)
  {
    const pts = [];
    for (let i = 0; i <= 14; i++) { const y = lerp(-0.19, 0.175, i / 14); const vv = clamp((y - Y_BOT) / (Y_TOP - Y_BOT), 0.02, 0.99); if (Math.abs(y - 0.078) < 0.032) continue; pts.push(V(0, y, surfZ(0, vv) + 0.0225)); }
    if (pts.length > 2) add(G.tube(pts, 0.0026, 20, 5), M.rune);
  }

  // 사자 얼굴 보스 (십자 중심 y=0.078)
  {
    const c = [0, 0.078, surfZ(0, (0.078 - Y_BOT) / (Y_TOP - Y_BOT)) + 0.020];
    // 받침 금 원판 + 갈기 10갈래
    const disc = G.cyl(0.062, 0.070, 0.016, 26); G.trs(disc, [c[0], c[1], c[2] + 0.006], [Math.PI / 2, 0, 0]);
    add(disc, M.gold);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 + Math.PI / 10;
      const r0 = 0.060, r1 = 0.105;
      const p0 = V(c[0] + Math.cos(a) * r0, c[1] + Math.sin(a) * r0, c[2] + 0.008);
      const pm = V(c[0] + Math.cos(a + 0.16) * (r0 + 0.024), c[1] + Math.sin(a + 0.16) * (r0 + 0.024), c[2] + 0.012);
      const p1 = V(c[0] + Math.cos(a + 0.30) * r1, c[1] + Math.sin(a + 0.30) * r1, c[2] + 0.006);
      add(G.tube([p0, pm, p1], (t) => lerp(0.0125, 0.0022, t), 10, 5), M.goldBright);
    }
    // 얼굴: 이마·콧등·눈·턱
    const face = G.sphere(0.052, 16, 12); G.trs(face, [c[0], c[1] + 0.004, c[2] + 0.020], null, [1.0, 1.12, 0.55]);
    add(face, M.gold);
    const mane = G.torus(0.061, 0.011, 6, 22); G.trs(mane, [c[0], c[1], c[2] + 0.012], [0, 0, 0]);
    add(mane, M.goldBright);
    // 눈 (붉은 보석 2개) + 눈썹 + 주둥이
    for (const s of [-1, 1]) {
      const eye = G.sphere(0.008, 8, 6); G.trs(eye, [c[0] + s * 0.021, c[1] + 0.014, c[2] + 0.045], null, [1.3, 0.8, 0.5]);
      add(eye, M.gem);
      const brow = G.box(0.027, 0.007, 0.006); G.trs(brow, [c[0] + s * 0.021, c[1] + 0.030, c[2] + 0.040], [0, 0, s * -0.42]);
      add(brow, M.goldBright);
    }
    const snout = G.sphere(0.020, 10, 8); G.trs(snout, [c[0], c[1] - 0.016, c[2] + 0.044], null, [1.15, 0.78, 0.7]);
    add(snout, M.goldBright);
    const nose = G.sphere(0.008, 8, 6); G.trs(nose, [c[0], c[1] - 0.008, c[2] + 0.056], null, [1.2, 0.8, 0.7]);
    add(nose, M.gem);
    const jaw = G.sphere(0.022, 10, 8); G.trs(jaw, [c[0], c[1] - 0.038, c[2] + 0.034], null, [1.4, 0.6, 0.55]);
    add(jaw, M.gold);
    // 왕관 뾰족 3개 (이마 위)
    for (const k of [-1, 0, 1]) {
      const sp = G.tube([V(c[0] + k * 0.020, c[1] + 0.046, c[2] + 0.020), V(c[0] + k * 0.026, c[1] + 0.082, c[2] + 0.012)], (t) => 0.0075 * (1 - 0.8 * t), 8, 5);
      add(sp, M.goldBright);
    }
  }

  /* ── 뒷면: 가죽 패드 · 팔 스트랩 · 철제 손잡이 ── */
  {
    const pad = G.shellGeo(16, 10, (u, v) => { const p = surf(0.5 + (u - 0.5) * 0.62, 0.16 + v * 0.60, -0.014); return p; }, 0.007, { center: [0, -0.05, 0.06], uvFn: (a, b) => [a, b] });
    add(pad, M.leatherDark);
    for (const yy of [0.065, -0.060]) {
      const vv = clamp((yy - Y_BOT) / (Y_TOP - Y_BOT), 0.05, 0.95);
      const pts = [];
      for (let i = 0; i <= 8; i++) { const x = lerp(-0.115, 0.115, i / 8); pts.push(V(x, yy, surfZ(x, vv) - 0.026 - 0.022 * Math.sin((i / 8) * Math.PI))); }
      add(G.tube(pts, 0.0135, 14, 6), M.leather);
    }
    const handle = [];
    for (let i = 0; i <= 6; i++) { const x = lerp(-0.075, 0.075, i / 6); handle.push(V(x, -0.105, surfZ(x, 0.36) - 0.045)); }
    add(G.tube(handle, 0.0115, 12, 6), M.steelDark);
    for (const s of [-1, 1]) {
      const cap = G.sphere(0.017, 8, 6); G.trs(cap, [s * 0.082, -0.105, surfZ(s * 0.082, 0.36) - 0.045], null, [1, 1, 0.8]);
      add(cap, M.goldBright);
    }
  }

  /* 왼팔(전완 중앙)에 부착 — 상하 반전 보정(180° in-plane).
   *  · 바인드 포즈(T포즈)에서 왼팔은 +X 로 뻗어 있고, 팔을 내린 Idle 포즈에서는 +X 가 아래(-Y)로 회전한다.
   *  · v48 카이트 실드와 같은 행렬(로컬 +Y → 모델 +X)을 그대로 쓰면 방패의 윗변(넓은 쪽)이 아래로,
   *    뾰족한 끝이 위로 뒤집혀 선다 → 로컬 X·Y 축을 180° 반전(로컬 X→모델 -Z, 로컬 Y→모델 -X, 로컬 Z(정면)→모델 +Y 유지)
   *    해서 Idle 포즈에서 뾰족한 끝은 아래, 넓고 둥근 윗변은 위를 향하고 정면은 바깥(+X)을 보게 한다. */
  const Mx = new THREE.Matrix4().makeBasis(V(0, 0, -1), V(-1, 0, 0), V(0, 1, 0));
  Mx.setPosition(0.585, L.e[1] + 0.082, L.e[2] - 0.02);
  for (const it of items) it.geo.applyMatrix4(Mx);

  const group = packItemsV2(ctx, items);
  group.name = 'GD2_shield_v2';
  return [{ bone: 'DEF-handL', group }];
}

/* ═══════════════════════ ③ 투구 (helm · DEF-head) ═══════════════════════
 *  · 곡면 돔 + 사지갑 융기 + 금빛 눈썹 띠/보석
 *  · 바이저 슬릿(가로 눈 틈) + 어두운 내피
 *  · 코가리개(내살 바) + 볼/턱 가리개(비버)
 *  · 곡선 뿔 2개(흑요석 + 금 고리) + 금빛 크레스트(볏)
 *  · 목 보호 판금(고르제 2겹 + 뒷목 플레어) + 리벳
 */
function buildHelmetV2(ctx) {
  const { THREE, G, anchors } = ctx;
  const M = ctx.matsV2;
  const V = G.V3;
  const H = anchors.head;
  const hc0 = [0, H.minY + H.hy, (H.minZ + H.maxZ) * 0.5];
  const HC = [0, hc0[1] + 0.016, hc0[2] - 0.004];
  const RX = H.hx + 0.026, RY = H.hy + 0.034, RZ = H.hz + 0.026;
  const items = [];
  const add = (geo, mat) => items.push({ geo, mat });

  const ell = (lonDeg, latDeg, off) => {
    const la = lonDeg * D, ph = latDeg * D, cp = Math.cos(ph), o = off || 0;
    return [(RX + o) * cp * Math.sin(la), HC[1] + (RY + o) * Math.sin(ph), HC[2] + (RZ + o) * cp * Math.cos(la)];
  };
  const lin = (pts, x) => {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 0; i < pts.length - 1; i++) if (x <= pts[i + 1][0]) { const t = (x - pts[i][0]) / (pts[i + 1][0] - pts[i][0]); return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t; }
    return pts[pts.length - 1][1];
  };
  const wrapDeg = (lonDeg) => Math.abs(((lonDeg + 540) % 360) - 180); // 0..180

  /* 내피(어두운 라이닝) — 슬릿·개구부 안쪽이 검게 보이도록 */
  {
    const lining = G.sphere(1, 20, 14); G.trs(lining, [HC[0], HC[1] + 0.004, HC[2]], null, [RX - 0.012, RY - 0.012, RZ - 0.012]);
    add(lining, M.dark);
  }

  /* ── 돔(크라운): 앞은 눈썹선(lat≈21°), 뒤는 목덜미(lat≈-34°)까지 ── */
  const latMinPts = [[0, 21], [22, 21], [40, 17], [55, 8], [66, -4], [80, -16], [105, -24], [140, -30], [180, -34]];
  const latMinAt = (lonDeg) => lin(latMinPts, wrapDeg(lonDeg)) * D;
  const ell2 = (lon, lat, off) => [(RX + off) * Math.cos(lat) * Math.sin(lon), HC[1] + (RY + off) * Math.sin(lat), HC[2] + (RZ + off) * Math.cos(lat) * Math.cos(lon)];
  const domeFn = (a, b) => {
    const lonDeg = -180 + a * 360;
    const lon = lonDeg * D, lmin = latMinAt(lonDeg);
    const lat = lmin + (86 * D - lmin) * b;
    const dl = Math.min(Math.abs(lonDeg), 360 - Math.abs(lonDeg));
    const crest = 0.011 * Math.exp(-Math.pow(dl / 11, 2)) * G.smoothstep(18 * D, 46 * D, lat);
    return ell2(lon, lat, crest + 0.002);
  };
  const domeNorm = (u, v) => {
    const lonDeg = -180 + u * 360;
    const lon = lonDeg * D, lmin = latMinAt(lonDeg);
    const lat = lmin + (86 * D - lmin) * v;
    const cp = Math.cos(lat);
    return [Math.sin(lon) * cp / RX, Math.sin(lat) / RY, Math.cos(lon) * cp / RZ];
  };
  add(G.shellGeo(64, 18, domeFn, 0.0095, { normalFn: domeNorm, uvFn: (a, b) => [a * 4, b * 2.2], wrapU: true }), M.steelDark);

  /* ── 금빛 눈썹 띠(서클릿) + 리벳 + 이마 보석 ── */
  {
    const band = [];
    for (let i = 0; i <= 64; i++) {
      const lonDeg = lerp(-124, 124, i / 64);
      const p = ell(lonDeg, lin(latMinPts, Math.abs(lonDeg)) + 4.5, 0.008);
      band.push(V(p[0], p[1], p[2]));
    }
    add(G.tube(band, 0.0082, 90, 7), M.goldBright);
    for (const lonDeg of [-112, -90, -68, -46, -23, 23, 46, 68, 90, 112]) {
      const p = ell(lonDeg, lin(latMinPts, Math.abs(lonDeg)) + 9.5, 0.006);
      const rg = G.sphere(0.0056, 8, 6); G.trs(rg, p, null, [1, 1, 0.72]);
      add(rg, M.goldBright);
    }
    // 이마 보석 (금테 + 적보석)
    const latG = lin(latMinPts, 0) + 13;
    const p = ell(0, latG, 0.008);
    const ring = G.torus(0.021, 0.0065, 6, 18); G.trs(ring, p, [-latG * D, 0, 0]);
    add(ring, M.goldBright);
    const gem = G.sphere(0.0155, 14, 10); G.trs(gem, p, [-latG * D, 0, 0], [1, 1.25, 0.55]);
    add(gem, M.gem);
    // 이마 위 장식 쐐기 5개
    for (const lonDeg of [-19, 0, 19]) {
      const pb = ell(lonDeg, lin(latMinPts, Math.abs(lonDeg)) + 15, 0.007);
      const ph = ell(lonDeg, lin(latMinPts, Math.abs(lonDeg)) + 15 + (lonDeg === 0 ? 9 : 6.0), 0.009);
      add(G.tube([V(pb[0], pb[1], pb[2]), V(ph[0], ph[1], ph[2])], (t) => 0.0068 * (1 - 0.78 * t), 8, 5), M.goldBright);
    }
  }

  /* ── 바이저 상단 띠 (눈썹~슬릿 위) ── */
  const slitTop = (lonDeg) => 13.2 + 2.4 * Math.cos(lonDeg * D * 1.5);
  const slitBot = (lonDeg) => slitTop(lonDeg) - 10.6 * (1 - G.smoothstep(38, 62, Math.abs(lonDeg)));
  {
    const fn = (u, v) => {
      const lonDeg = lerp(-72, 72, u);
      const lt = lin(latMinPts, Math.abs(lonDeg)) - 1.0;
      const lb = slitTop(lonDeg);
      const lat = lerp(lb, lt, v) * D;
      // 챠피 포인트(이마 앞으로 살짝 돌출되는 바이저 챙) — 알 모양 실루엣을 깬다
      const peak = 0.024 * Math.exp(-Math.pow(lonDeg / 20, 2)) * Math.pow(v, 2.2);
      return ell2(lonDeg * D, lat, 0.0065 + 0.0035 * Math.sin(Math.PI * v) + peak);
    };
    add(G.shellGeo(26, 6, fn, 0.008, { center: [0, HC[1] + 0.06, HC[2]] }), M.steelFace);
    const pts = [];
    for (let i = 0; i <= 26; i++) { const lonDeg = lerp(-72, 72, i / 26); const p = fn(i / 26, 0.02); pts.push(V(p[0], p[1] - 0.002, p[2] + 0.002)); }
    add(G.tube(pts, 0.0052, 40, 6), M.goldBright);
    // 금빛 눈썹 아치 (슬릿 바로 위 — 안쪽이 살짝 내려오는 사나운 각도)
    for (const s of [-1, 1]) {
      const brow = [];
      for (let i = 0; i <= 6; i++) {
        const lonDeg = s * lerp(7, 31, i / 6);
        const latDeg = lerp(slitTop(lonDeg) + 4.4, lin(latMinPts, Math.abs(lonDeg)) - 1.0, i / 6);
        const p = ell(lonDeg, latDeg, 0.0105);
        brow.push(V(p[0], p[1], p[2]));
      }
      add(G.tube(brow, (t) => lerp(0.0058, 0.0030, t), 12, 6), M.goldBright);
    }
  }

  /* ── 비버(볼·턱·코 가리개) + 코가리개(내살) ── */
  {
    const latBot = (lonDeg) => -50 + 27 * Math.pow(Math.abs(lonDeg) / 80, 1.5);
    const fn = (u, v) => {
      const lonDeg = lerp(-80, 80, u);
      const lt = slitBot(lonDeg);
      const lb = latBot(lonDeg);
      const lat = lerp(lb, lt, v) * D;
      const bulge = 0.006 + 0.0045 * Math.sin(Math.PI * v);
      return ell2(lonDeg * D, lat, bulge);
    };
    add(G.shellGeo(28, 10, fn, 0.008, { center: [0, HC[1] - 0.02, HC[2]] }), M.steelFace);
    // 슬릿 아래 금테 (윗변)
    const top = [];
    for (let i = 0; i <= 28; i++) { const p = fn(i / 28, 0.985); top.push(V(p[0] * 1.01, p[1] + 0.001, p[2] * 1.01 + 0.001)); }
    add(G.tube(top, 0.0052, 40, 6), M.goldBright);
    // 턱 밑단 금테
    const bot = [];
    for (let i = 0; i <= 28; i++) { const p = fn(i / 28, 0.01); bot.push(V(p[0] * 1.012, p[1] + 0.001, p[2] * 1.012)); }
    add(G.tube(bot, 0.0062, 40, 6), M.goldBright);
    // 코가리개 (내살 바) — 이마에서 코끝까지 솟은 베벨 리지
    const nasal = [];
    for (let i = 0; i <= 14; i++) {
      const latDeg = lerp(20, -17, i / 14);
      const p = ell(0, latDeg, 0.013 + 0.006 * Math.sin(Math.PI * (i / 14) * 0.9));
      nasal.push(V(p[0], p[1], p[2]));
    }
    add(G.tube(nasal, (t) => lerp(0.0125, 0.0072, t), 20, 7), M.steelLight);
    const nt = ell(0, -18.5, 0.0165); const tip = G.sphere(0.0088, 8, 6); G.trs(tip, [nt[0], nt[1], nt[2]], null, [1, 1.1, 0.85]); add(tip, M.goldBright);
    // 호흡구 (오른쪽 볼 3개)
    for (const [lo, la] of [[-30, -14], [-39, -20], [-48, -26]]) {
      const p = ell(lo, la, 0.0105);
      const hole = G.sphere(0.0068, 8, 6); G.trs(hole, p, null, [1.15, 1, 0.35]); add(hole, M.dark);
    }
    // 슬릿 안쪽 눈의 잔불 (어둠 속에서 은은하게)
    for (const s of [-1, 1]) {
      const p = ell(s * 11.6, 9.2, -0.011);
      const eye = G.sphere(0.0108, 10, 8); G.trs(eye, [p[0], p[1], p[2]], null, [1.1, 0.5, 0.42]);
      add(eye, M.gem);
    }
    // 바이저 힌지 로제트 (좌우)
    for (const s of [-1, 1]) {
      const lonDeg = s * 74, latDeg = 7;
      const p = ell(lonDeg, latDeg, 0.012);
      const lo = lonDeg * D, la = latDeg * D;
      const dir = [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dir[0], dir[1], dir[2]));
      const disc = G.cyl(0.019, 0.021, 0.012, 18); G.trs(disc, p, q); add(disc, M.goldBright);
      const gem = G.sphere(0.0085, 8, 6); G.trs(gem, [p[0] + dir[0] * 0.007, p[1] + dir[1] * 0.007, p[2] + dir[2] * 0.007], q, [1, 0.55, 1]); add(gem, M.rune);
    }
  }

  /* ── 곡선 뿔 2개 (흑요석 + 금 고리) ── */
  for (const s of [-1, 1]) {
    const b = V(...ell(s * 56, 44, -0.004));
    const pts = [b,
      V(HC[0] + s * 0.148, HC[1] + 0.112, HC[2] - 0.022),
      V(HC[0] + s * 0.194, HC[1] + 0.196, HC[2] - 0.072),
      V(HC[0] + s * 0.202, HC[1] + 0.286, HC[2] - 0.136),
      V(HC[0] + s * 0.152, HC[1] + 0.352, HC[2] - 0.206)];
    const curve = new THREE.CatmullRomCurve3(pts);
    add(G.tube(pts, (t) => 0.0235 * (1 - 0.86 * t) + 0.0022, 26, 8), M.horn);
    // 뿔 밑동 금 캡 + 중간 금 고리 2개
    for (const tt of [0.03, 0.40, 0.68]) {
      const cp = curve.getPointAt(tt), tn = curve.getTangentAt(tt).normalize();
      const rr = (0.0235 * (1 - 0.86 * tt) + 0.0022) + 0.0032;
      const ring = G.torus(rr, tt === 0.03 ? 0.008 : 0.0052, 6, 16);
      G.trs(ring, [cp.x, cp.y, cp.z], quatFromZTo(THREE, [tn.x, tn.y, tn.z]));
      add(ring, tt === 0.03 ? M.goldBright : M.gold);
    }
    const tipP = curve.getPointAt(0.995);
    const tp = G.sphere(0.0062, 8, 6); G.trs(tp, [tipP.x, tipP.y, tipP.z]); add(tp, M.rune);
  }

  /* ── 금빛 크레스트(볏): 이마 → 정수리 → 뒤통수 ── */
  {
    const finBase = (t) => {
      const phi = lerp(34, 146, t) * D;             // 이마쪽 34° → 정수리 90° → 뒤통수 146°
      return { phi, y: HC[1] + (RY + 0.010) * Math.sin(phi), z: HC[2] + (RZ + 0.010) * Math.cos(phi) };
    };
    const finH = (t) => 0.016 + 0.056 * Math.pow(Math.sin(Math.PI * clamp(t, 0, 1)), 0.8);
    // 진행(u) × 높이(v) 곡면을 만들고, 두께(thickness)는 셸 두께(x 방향 법선)로 처리한다.
    const surfFn = (u, v) => {
      const t = u;                       // 0..1 진행
      const q = finBase(t), h = finH(t) * v;
      const ny = Math.sin(q.phi), nz = Math.cos(q.phi);
      // 살짝 바깥으로 기울며 솟는다
      return [0, q.y + ny * h + 0.006 * v, q.z + nz * h + 0.004 * v];
    };
    add(G.shellGeo(30, 6, surfFn, 0.011, { center: [0, HC[1], HC[2]], uvFn: (a, b) => [a * 3, b] }), M.goldBright);
    // 볏 꼭대기 룬 라인
    const topLine = [];
    for (let i = 0; i <= 24; i++) { const t = i / 24; const p = surfFn(t, 1.0); topLine.push(V(0, p[1], p[2])); }
    add(G.tube(topLine, 0.0034, 40, 5), M.rune);
    // 볏 밑동 금 띠 (돔에 얹히는 선)
    const baseLine = [];
    for (let i = 0; i <= 24; i++) { const t = i / 24; const p = surfFn(t, 0.0); baseLine.push(V(0, p[1], p[2])); }
    add(G.tube(baseLine, 0.0052, 40, 6), M.gold);
  }

  /* ── 목 보호 판금(고르제 2겹) + 뒷목 플레어 ── */
  {
    // 뒷목 플레어 (돔 뒤 → 아래로 펼쳐지는 목덜미 판)
    const fn = (a, b) => {
      const lonDeg = 104 + a * 152;
      const latDeg = -26 - b * 30;
      const off = 0.010 + 0.050 * b;
      return ell(lonDeg, latDeg, off);
    };
    add(G.shellGeo(24, 5, fn, 0.0075, { center: [0, HC[1] - 0.02, HC[2]] }), M.steelDark);
    const pts = [];
    for (let i = 0; i <= 20; i++) { const p = fn(i / 20, 0.98); pts.push(V(p[0], p[1], p[2])); }
    add(G.tube(pts, 0.0056, 30, 6), M.goldBright);

    // 고르제 1겹 (목 상단) — loftY 링
    const r1 = [
      { y: 1.470, rx: 0.132, rz: 0.118, cz: -0.006, p: 2.3 },
      { y: 1.502, rx: 0.120, rz: 0.106, cz: -0.004, p: 2.3 },
      { y: 1.534, rx: 0.106, rz: 0.094, cz: -0.005, p: 2.25 },
      { y: 1.566, rx: 0.090, rz: 0.080, cz: -0.008, p: 2.2 },
    ];
    add(G.loftY(r1, 26, { tileU: 3, tileV: 1.2 }), M.steelDark);
    // 목 안쪽 어두운 라이닝 (고르제와 턱 사이로 맨 목이 비치지 않게)
    const rl = [
      { y: 1.440, rx: 0.104, rz: 0.096, cz: -0.008, p: 2.2 },
      { y: 1.500, rx: 0.096, rz: 0.088, cz: -0.008, p: 2.2 },
      { y: 1.575, rx: 0.078, rz: 0.070, cz: -0.010, p: 2.2 },
    ];
    add(G.loftY(rl, 22, { tileU: 3, tileV: 1 }), M.dark);
    // 고르제 2겹 (아래로 펼친 겹판)
    const r2 = [
      { y: 1.408, rx: 0.158, rz: 0.138, cz: -0.004, p: 2.35 },
      { y: 1.440, rx: 0.148, rz: 0.130, cz: -0.005, p: 2.3 },
      { y: 1.478, rx: 0.134, rz: 0.118, cz: -0.006, p: 2.3 },
    ];
    add(G.loftY(r2, 26, { tileU: 3, tileV: 1 }), M.steelDark);
    for (const [yy, rx, rz] of [[1.566, 0.096, 0.086], [1.408, 0.163, 0.143]]) {
      const pts = [];
      for (let i = 0; i <= 30; i++) { const a = (i / 30) * Math.PI * 2; pts.push(V(rx * Math.sin(a), yy, -0.006 + rz * Math.cos(a))); }
      add(G.tube(pts, 0.0058, 40, 6, { closed: true }), M.goldBright);
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.3;
      const rg = G.sphere(0.005, 8, 6); G.trs(rg, [0.132 * Math.sin(a), 1.446, -0.005 + 0.116 * Math.cos(a)], null, [1, 1, 0.7]);
      add(rg, M.goldBright);
    }
  }

  const group = packItemsV2(ctx, items);
  group.name = 'GD2_helmet_v2';
  return [{ bone: 'DEF-head', group }];
}

/* ═══════════════════════ ④ 다층 곡면 흉갑 (chest · DEF-spine003 + DEF-spine002) ═══════════════════════ */
function buildCuirassV2(ctx) {
  const { THREE, G } = ctx;
  const M = ctx.matsV2;
  const V = G.V3;
  const main = [], lower = [];
  const tp = (y, th, out, e) => torsoPt(G, y, th, out, e);
  const tfn = (u, v, half, botFn, topFn, out, ridgeFn) => {
    const theta = (u - 0.5) * 2 * half;
    const y = lerp(botFn(u), topFn(u), v);
    const o = out + (ridgeFn ? ridgeFn(u, v) : 0);
    return tp(y, theta, o);
  };
  const edgeTube = (list, fn, vv, r, mat, n) => {
    const pts = [];
    const N = n || 34;
    for (let i = 0; i <= N; i++) { const p = fn(i / N, vv); pts.push(V(p[0] * 1.012, p[1], p[2] * 1.012 + 0.002)); }
    list.push({ geo: G.tube(pts, r, 48, 6), mat });
  };

  /* ── 1) 상단 흉판 (breastplate) ── */
  const bpTop = (u) => 1.508 - 0.086 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.32), 1.65);
  const bpBot = (u) => 1.350 - 0.058 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.12), 1.25);
  const bpRidge = (u) => 0.0090 * Math.exp(-Math.pow((u - 0.5) / 0.055, 2));
  const bpFn = (u, v) => tfn(u, v, 74, bpBot, bpTop, 0.017, bpRidge);
  main.push({ geo: G.shellGeo(40, 18, bpFn, 0.0085, { center: [0, 1.42, 0], uvFn: (a, b) => [a * 2.6, b * 2] }), mat: M.steelDark });
  edgeTube(main, bpFn, 0.985, 0.0062, M.goldBright);
  edgeTube(main, bpFn, 0.015, 0.0044, M.gold);
  // 리벳 (윗변)
  for (const uu of [0.06, 0.17, 0.28, 0.40, 0.60, 0.72, 0.83, 0.94]) {
    const p = bpFn(uu, 0.90);
    const rg = G.sphere(0.0058, 8, 6); G.trs(rg, [p[0] * 1.035, p[1], p[2] * 1.035 + 0.002], null, [1, 1, 0.7]);
    main.push({ geo: rg, mat: M.goldBright });
  }
  // 룬 인레이 2줄 (가슴 메달리온 → 어깨)
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12; const u = 0.5 + s * (0.055 + t * 0.28); const v = 0.55 + t * 0.32; const p = bpFn(u, v); pts.push(V(p[0] * 1.02, p[1], p[2] * 1.02 + 0.004)); }
    main.push({ geo: G.tube(pts, 0.0032, 20, 5), mat: M.rune });
    for (let k = 0; k < 3; k++) {
      const t = 0.25 + k * 0.26; const u = 0.5 + s * (0.055 + t * 0.28); const v = 0.55 + t * 0.32 + 0.06; const p = bpFn(u, v);
      const d = G.sphere(1, 4, 2); G.trs(d, [p[0] * 1.022, p[1], p[2] * 1.022 + 0.002], [0, 0, Math.PI / 4], [0.008, 0.013, 0.003]);
      main.push({ geo: d, mat: M.rune });
    }
  }
  // 가슴 에지 스트랩 (양어깨 가죽 멜리 + 금 버클)
  for (const s of [-1, 1]) {
    const pts = [V(s * 0.120, 1.492, 0.086), V(s * 0.132, 1.522, 0.020), V(s * 0.128, 1.516, -0.045), V(s * 0.112, 1.478, -0.098)];
    main.push({ geo: G.tube(pts, 0.0155, 14, 6), mat: M.leatherDark });
    const bk = G.cyl(0.020, 0.022, 0.011, 14); G.trs(bk, [s * 0.122, 1.470, 0.106], [Math.PI / 2, 0, s * -0.3]);
    main.push({ geo: bk, mat: M.goldBright });
    const bg = G.sphere(0.008, 8, 6); G.trs(bg, [s * 0.122, 1.470, 0.114], null, [1, 1, 0.6]);
    main.push({ geo: bg, mat: M.gem });
  }

  /* ── 가슴 중앙 메달리온: 후광(사자 갈기) + 십자 + 보석 ── */
  {
    const pe = bpFn(0.5, 0.55);
    const ec = [pe[0], pe[1], pe[2] + 0.013];
    const tilt = -0.12; // 위를 살짝 향하게
    const disc = G.cyl(0.060, 0.067, 0.016, 26); G.trs(disc, ec, [Math.PI / 2 + tilt, 0, 0]);
    main.push({ geo: disc, mat: M.gold });
    const ring = G.torus(0.049, 0.0075, 6, 24); G.trs(ring, [ec[0], ec[1], ec[2] + 0.009], [tilt, 0, 0]);
    main.push({ geo: ring, mat: M.goldBright });
    const ring2 = G.torus(0.033, 0.0042, 5, 20); G.trs(ring2, [ec[0], ec[1], ec[2] + 0.011], [tilt, 0, 0]);
    main.push({ geo: ring2, mat: M.rune });
    // 십자 기둥 (금)
    const cv = G.box(0.016, 0.108, 0.010); G.trs(cv, [ec[0], ec[1], ec[2] + 0.013], [tilt, 0, 0]); main.push({ geo: cv, mat: M.goldBright });
    const ch = G.box(0.090, 0.014, 0.010); G.trs(ch, [ec[0], ec[1] + 0.010, ec[2] + 0.013], [tilt, 0, 0]); main.push({ geo: ch, mat: M.goldBright });
    // 중심 보석
    const gem = G.sphere(1, 4, 2); G.trs(gem, [ec[0], ec[1] + 0.006, ec[2] + 0.019], [tilt, 0.785, 0], [0.022, 0.024, 0.014]);
    main.push({ geo: gem, mat: M.gem });
    // 갈기/후광 10갈래
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 + Math.PI / 10;
      const r0 = 0.058, r1 = 0.096;
      const p0 = V(ec[0] + Math.cos(a) * r0, ec[1] + Math.sin(a) * r0 + 0.002, ec[2] + 0.006);
      const p1 = V(ec[0] + Math.cos(a + 0.20) * r1, ec[1] + Math.sin(a + 0.20) * r1 + 0.002, ec[2] + 0.001);
      main.push({ geo: G.tube([p0, p1], (t) => lerp(0.0072, 0.002, t), 8, 5), mat: M.goldBright });
    }
  }

  /* ── 2) 복판(plackart) — 흉판 아래로 겹쳐지는 중간 판 (out 0.026) ── */
  {
    const pkTop = (u) => 1.398 - 0.022 * Math.pow(Math.abs(u - 0.5) * 2, 1.6);
    const pkBot = (u) => 1.284 - 0.052 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.1), 1.2);
    const fn = (u, v) => tfn(u, v, 80, pkBot, pkTop, 0.024, (uu) => 0.006 * Math.exp(-Math.pow((uu - 0.5) / 0.07, 2)));
    main.push({ geo: G.shellGeo(40, 12, fn, 0.008, { center: [0, 1.34, 0], uvFn: (a, b) => [a * 2.4, b * 1.5] }), mat: M.steelDark });
    edgeTube(main, fn, 0.975, 0.0060, M.goldBright);
    edgeTube(main, fn, 0.02, 0.0044, M.gold);
    for (const uu of [0.10, 0.26, 0.42, 0.58, 0.74, 0.90]) {
      const p = fn(uu, 0.82); const rg = G.sphere(0.0056, 8, 6); G.trs(rg, [p[0] * 1.03, p[1], p[2] * 1.03 + 0.002], null, [1, 1, 0.7]);
      main.push({ geo: rg, mat: M.goldBright });
    }
    // 복판 중앙 룬 쐐기 (아래를 향한 V자 발광선)
    for (const s of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 8; i++) { const t = i / 8; const u = 0.5 + s * (0.012 + 0.10 * t); const v = 0.86 - 0.62 * t; const p = fn(u, v); pts.push(V(p[0] * 1.025, p[1], p[2] * 1.025 + 0.004)); }
      main.push({ geo: G.tube(pts, 0.003, 14, 5), mat: M.rune });
    }
  }

  /* ── 3) 폴드(복부 겹판) 3겹 — DEF-spine002 ── */
  for (let k = 0; k < 3; k++) {
    const y1 = 1.292 - k * 0.056;
    const y0 = y1 - 0.066;
    const fn = (u, v) => {
      const theta = (u - 0.5) * 2 * 86;
      const y = lerp(y0 + 0.020 * Math.pow(Math.abs(u - 0.5) * 2, 1.5), y1, v);
      return tp(y, theta, 0.0245 - 0.0018 * k + 0.0035 * Math.sin(Math.PI * v));
    };
    lower.push({ geo: G.shellGeo(34, 5, fn, 0.0078, { center: [0, (y0 + y1) / 2, 0], uvFn: (a, b) => [a * 2.2, b * 0.8] }), mat: M.steelDark });
    edgeTube(lower, fn, 0.04, 0.0052, M.goldBright, 28);
    for (const uu of [0.08, 0.24, 0.40, 0.60, 0.76, 0.92]) {
      const p = fn(uu, 0.55); const rg = G.sphere(0.0052, 8, 6); G.trs(rg, [p[0] * 1.03, p[1], p[2] * 1.03 + 0.002], null, [1, 1, 0.7]);
      lower.push({ geo: rg, mat: M.goldBright });
    }
  }

  /* ── 4) 뒷판(backplate) + 척추 리지 + 등 문장 ── */
  {
    const bkTop = (u) => 1.506 - 0.070 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.4), 1.8);
    const bkBot = (u) => 1.262 + 0.018 * Math.pow(Math.abs(u - 0.5) * 2, 1.6);
    const fn = (u, v) => {
      const theta = 180 + (u - 0.5) * 2 * 78;
      const y = lerp(bkBot(u), bkTop(u), v);
      const o = 0.017 + 0.009 * Math.exp(-Math.pow((u - 0.5) / 0.05, 2));
      return tp(y, theta, o);
    };
    main.push({ geo: G.shellGeo(40, 16, fn, 0.0082, { center: [0, 1.38, 0], uvFn: (a, b) => [a * 2.4, b * 1.8] }), mat: M.steelDark });
    edgeTube(main, fn, 0.985, 0.0062, M.goldBright);
    edgeTube(main, fn, 0.014, 0.0062, M.goldBright);
    for (const uu of [0.08, 0.22, 0.36, 0.64, 0.78, 0.92]) {
      const p = fn(uu, 0.90); const rg = G.sphere(0.0056, 8, 6); G.trs(rg, [p[0] * 1.03, p[1], p[2] * 1.03 - 0.002], null, [1, 1, 0.7]);
      main.push({ geo: rg, mat: M.goldBright });
    }
    // 등 중앙 메달리온
    const pe = fn(0.5, 0.56);
    const ec = [pe[0], pe[1], pe[2] - 0.012];
    const disc = G.cyl(0.046, 0.051, 0.014, 24); G.trs(disc, ec, [Math.PI / 2 + 0.1, 0, 0]);
    main.push({ geo: disc, mat: M.gold });
    const ring = G.torus(0.036, 0.0062, 6, 22); G.trs(ring, [ec[0], ec[1], ec[2] - 0.008], [0.1, 0, 0]);
    main.push({ geo: ring, mat: M.goldBright });
    const ring2 = G.torus(0.022, 0.0036, 5, 18); G.trs(ring2, [ec[0], ec[1], ec[2] - 0.010], [0.1, 0, 0]);
    main.push({ geo: ring2, mat: M.rune });
    const gem = G.sphere(1, 4, 2); G.trs(gem, [ec[0], ec[1], ec[2] - 0.016], [0.1, 0.785, 0], [0.016, 0.018, 0.010]);
    main.push({ geo: gem, mat: M.gem });
    // 등 룬 라인 (등 문장 위아래로 흐르는 발광선)
    for (const s of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const u = 0.5 + s * 0.055 * Math.sin(Math.PI * t);
        const v = 0.56 + (s > 0 ? 0.34 * t : -0.34 * t);
        const p = fn(u, clamp(v, 0.06, 0.94));
        pts.push(V(p[0], p[1], p[2] - 0.006));
      }
      main.push({ geo: G.tube(pts, 0.0030, 16, 5), mat: M.rune });
    }
  }

  /* ── 5) 어깨 멜리 스트랩(뒤) ── */
  for (const s of [-1, 1]) {
    const pts = [V(s * 0.118, 1.492, 0.086), V(s * 0.132, 1.522, 0.020), V(s * 0.128, 1.516, -0.045), V(s * 0.108, 1.470, -0.104)];
    main.push({ geo: G.tube(pts, 0.014, 14, 6), mat: M.leatherDark });
  }

  const gMain = packItemsV2(ctx, main); gMain.name = 'GD2_cuirass_v2_spine3';
  const gLow = packItemsV2(ctx, lower); gLow.name = 'GD2_fauld_v2_spine2';
  return [
    { bone: 'DEF-spine003', group: gMain },
    { bone: 'DEF-spine002', group: gLow },
  ];
}

/* ═══════════════════════ ⑤ 겹침 견갑 4겹 (shoulderL/R · DEF-upper_armL/R) ═══════════════════════ */
function buildPauldronV2(ctx, side) {
  const { THREE, G, anchors } = ctx;
  const M = ctx.matsV2;
  const V = G.V3;
  const S = side === 'L' ? anchors.armL.s : anchors.armR.s;
  const topSign = side === 'L' ? 1 : -1;
  const armM = new THREE.Matrix4().makeRotationZ(side === 'L' ? -Math.PI / 2 : Math.PI / 2);
  armM.setPosition(S[0], S[1], S[2]);
  const items = [];
  const addArm = (geo, mat) => { geo.applyMatrix4(armM); items.push({ geo, mat }); };

  /* 겹침 라메 4겹 (어깨 관절 → 상박으로 내려가며 겹침) */
  const lames = [
    { y0: -0.034, y1: 0.052, r: 0.102, psi: 124, ridge: 0.0075 },
    { y0: 0.032, y1: 0.108, r: 0.110, psi: 118, ridge: 0.0085 },
    { y0: 0.090, y1: 0.162, r: 0.117, psi: 110, ridge: 0.0095 },
    { y0: 0.146, y1: 0.216, r: 0.118, psi: 102, ridge: 0.0095 },
  ];
  lames.forEach((Lm, li) => {
    const fn = (a, b) => {
      const psi = (a - 0.5) * 2 * Lm.psi * D;
      const y = lerp(Lm.y0, Lm.y1, b) + 0.012 * (1 - Math.cos(psi));
      const r = Lm.r * (0.90 + 0.13 * b) + Lm.ridge * Math.cos(psi) * 0.85;
      return [-topSign * r * Math.cos(psi), y, r * Math.sin(psi) * 1.05];
    };
    addArm(G.shellGeo(20, 7, fn, 0.0085, { center: [0, (Lm.y0 + Lm.y1) / 2, 0], uvFn: (a, b) => [a * 2.4, b * 1.4] }), M.steelDark);
    // 아래 자유단 금테 (겹침 경계)
    const edge = [];
    for (let i = 0; i <= 20; i++) { const p = fn(i / 20, 1); edge.push(V(p[0] * 1.025, p[1] + 0.002, p[2] * 1.025)); }
    addArm(G.tube(edge, 0.0070, 34, 6), M.goldBright);
    // 위 경계 얇은 금선
    const edgeTop = [];
    for (let i = 0; i <= 18; i++) { const p = fn(i / 18, 0.02); edgeTop.push(V(p[0] * 1.02, p[1], p[2] * 1.02)); }
    if (li === 0) addArm(G.tube(edgeTop, 0.0048, 30, 5), M.gold);
    // 중심 융기 금선
    const ridge = [];
    for (let i = 0; i <= 8; i++) { const p = fn(0.5, i / 8); ridge.push(V(p[0] * 1.04, p[1], p[2] * 1.04)); }
    addArm(G.tube(ridge, 0.0052, 14, 5), M.gold);
    // 리벳 4개
    for (const uu of [0.12, 0.30, 0.70, 0.88]) {
      const p = fn(uu, 0.80); const rg = G.sphere(0.0056, 8, 6); G.trs(rg, [p[0] * 1.055, p[1], p[2] * 1.055], null, [1, 1, 0.7]);
      addArm(rg, M.goldBright);
    }
  });

  /* 상단 돔 캡 (어깨 관절 덮개) + 금테 + 능선 */
  {
    const capR = 0.098;
    const fn = (a, b) => {
      const az = (a - 0.5) * 2 * 118 * D, po = b * 84 * D;
      const rr = capR * (1.05 - 0.12 * b);
      return [-topSign * rr * Math.cos(po) * Math.cos(az) * 1.03, -0.020 + rr * Math.sin(po) * 0.95 + 0.015 * Math.cos(po), rr * Math.cos(po) * Math.sin(az) * 1.07];
    };
    addArm(G.shellGeo(24, 10, fn, 0.009, { center: [0, 0.02, 0], uvFn: (a, b) => [a * 2.4, b * 1.3] }), M.steelDark);
    const rim = [];
    for (let i = 0; i <= 26; i++) { const p = fn(i / 26, 0.96); rim.push(V(p[0] * 1.035, p[1] + 0.002, p[2] * 1.035)); }
    addArm(G.tube(rim, 0.0076, 36, 6), M.goldBright);
    // 어깨 관절 금 고리
    const collar = G.torus(0.106, 0.0085, 6, 26); G.trs(collar, [0, -0.016, 0], [Math.PI / 2, 0, 0]);
    addArm(collar, M.gold);
  }

  /* 금빛 날개 크레스트 (어깨 위 앞→뒤로 솟은 볏) */
  {
    const finFn = (a, b) => {
      const zn = (a - 0.5) * 2;
      const z = zn * 0.100;
      const h = 0.140 * Math.sin(Math.PI * clamp(0.16 + a * 0.84, 0, 1)) * (0.72 + 0.28 * Math.cos(zn * 1.15));
      const bx = -topSign * 0.080;
      const x = bx - topSign * b * h;
      const y = 0.052 + 0.016 * (1 - b) - 0.014 * b;
      return [x, y, z];
    };
    addArm(G.shellGeo(16, 8, finFn, 0.0105, { center: [-topSign * 0.05, 0.05, 0], uvFn: (a, b) => [a * 2, b] }), M.goldBright);
    const topLine = [];
    for (let i = 0; i <= 14; i++) { const p = finFn(i / 14, 1.0); topLine.push(V(p[0] - topSign * 0.001, p[1], p[2])); }
    addArm(G.tube(topLine, 0.0034, 20, 5), M.rune);
    // 날개 밑동 깃털 3장 (뒤쪽으로 꺾인 작은 깃)
    for (let k = 0; k < 3; k++) {
      const b0 = V(-topSign * 0.090, 0.060 + k * 0.022, 0.050 + k * 0.018);
      const tip = V(-topSign * (0.128 + k * 0.012), 0.020 + k * 0.010, 0.128 + k * 0.022);
      const mid = b0.clone().lerp(tip, 0.5).add(V(-topSign * 0.020, 0.012, 0));
      addArm(G.tube([b0, mid, tip], (t) => lerp(0.014, 0.002, t), 10, 5), k % 2 ? M.gold : M.goldBright);
    }
  }

  /* 견갑 문장 (작은 사자/십자 메달리온) + 보석 */
  {
    const p = V(-topSign * 0.108, 0.070, 0.0);
    const ring = G.torus(0.022, 0.0058, 6, 16); G.trs(ring, [p.x, p.y, p.z], [0, Math.PI / 2, 0]);
    addArm(ring, M.goldBright);
    const cv = G.box(0.008, 0.034, 0.008); G.trs(cv, [p.x - topSign * 0.004, p.y, p.z]); addArm(cv, M.goldBright);
    const ch = G.box(0.008, 0.008, 0.034); G.trs(ch, [p.x - topSign * 0.004, p.y, p.z]); addArm(ch, M.goldBright);
    const gem = G.sphere(0.0125, 12, 8); G.trs(gem, [p.x - topSign * 0.006, p.y, p.z], null, [0.55, 1, 1]);
    addArm(gem, M.gem);
  }

  const group = packItemsV2(ctx, items);
  group.name = 'GD2_pauldron_v2_' + side;
  return [{ bone: side === 'L' ? 'DEF-upper_armL' : 'DEF-upper_armR', group }];
}

/* ═══════════════════════ ⑥ 벨트 + 태셋 v2 (belt · DEF-hips) ═══════════════════════ */
function buildBeltV2(ctx) {
  const { THREE, G } = ctx;
  const M = ctx.matsV2;
  const V = G.V3;
  const items = [];
  const Y = 1.060;
  const beltFn = (u, v) => {
    const a = u * Math.PI * 2;
    const y = Y + (v - 0.5) * 0.072;
    const rx = 0.158, rz = 0.122;
    const s = Math.sin(a), c = Math.cos(a), e = 0.86;
    return [rx * Math.sign(s) * Math.pow(Math.abs(s), e), y, 0.004 + rz * Math.sign(c) * Math.pow(Math.abs(c), e)];
  };
  items.push({ geo: G.shellGeo(40, 4, beltFn, 0.015, { center: [0, Y, 0.004], uvFn: (a, b) => [a * 5, b] }), mat: M.leatherDark });
  // 상·하단 금테
  for (const vv of [0.06, 0.94]) {
    const pts = [];
    for (let i = 0; i <= 40; i++) { const p = beltFn(i / 40, vv); pts.push(V(p[0] * 1.03, p[1], 0.004 + (p[2] - 0.004) * 1.03)); }
    items.push({ geo: G.tube(pts, 0.0048, 50, 5, { closed: true }), mat: M.goldBright });
  }
  // 금장 버클 (사자/십자 엠블럼)
  {
    const bk = G.cyl(0.044, 0.048, 0.020, 22); G.trs(bk, [0, Y, 0.136], [Math.PI / 2, 0, 0]);
    items.push({ geo: bk, mat: M.gold });
    const ring = G.torus(0.032, 0.0062, 6, 20); G.trs(ring, [0, Y, 0.147], [0, 0, 0]);
    items.push({ geo: ring, mat: M.goldBright });
    const gem = G.sphere(1, 4, 2); G.trs(gem, [0, Y, 0.151], [0, 0, Math.PI / 4], [0.016, 0.019, 0.010]);
    items.push({ geo: gem, mat: M.gem });
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4;
      const sp = G.tube([V(Math.cos(a) * 0.034, Y + Math.sin(a) * 0.034, 0.148), V(Math.cos(a) * 0.056, Y + Math.sin(a) * 0.056, 0.142)], (t) => 0.0072 * (1 - 0.72 * t), 8, 5);
      items.push({ geo: sp, mat: M.goldBright });
    }
  }
  // 벨트 스터드
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    if (Math.abs(Math.sin(a)) < 0.12 && Math.cos(a) > 0) continue; // 버클 자리
    const p = beltFn(i / 14, 0.5);
    const rg = G.sphere(0.0062, 8, 6); G.trs(rg, [p[0] * 1.085, p[1], 0.004 + (p[2] - 0.004) * 1.085], null, [1, 1, 0.7]);
    items.push({ geo: rg, mat: M.goldBright });
  }
  // 태셋 (좌우 2단 겹침) — 허벅지 위 판금
  for (const s of [-1, 1]) {
    for (let li = 0; li < 2; li++) {
      const yTop = 1.020 - li * 0.072, yBot = yTop - 0.105;
      const fn = (u, v) => {
        const theta = s * (18 + u * 52) * D;
        const y = lerp(yBot - 0.018 * Math.sin(u * Math.PI) * (li ? 0.6 : 1), yTop, v);
        const rxk = lerp(0.172, 0.196, li * 0.5 + v * 0.22), rzk = lerp(0.140, 0.162, li * 0.5 + v * 0.22);
        const yv = clamp((y - 0.84) / 0.24, 0, 1);
        const rx = lerp(0.162, 0.190, yv), rz = lerp(0.128, 0.158, yv);
        return [rx * Math.sin(theta), y, 0.002 + rz * Math.cos(theta)];
      };
      items.push({ geo: G.shellGeo(12, 8, fn, 0.0072, { center: [0, (yTop + yBot) / 2, 0], uvFn: (a, b) => [a * 1.4, b * 1.2] }), mat: M.steelDark });
      const pts = [];
      for (let i = 0; i <= 12; i++) { const p = fn(i / 12, 0.03); pts.push(V(p[0] * 1.03, p[1] + 0.001, 0.002 + (p[2] - 0.002) * 1.03)); }
      items.push({ geo: G.tube(pts, 0.0058, 18, 5), mat: M.goldBright });
      for (const uu of [0.15, 0.5, 0.85]) {
        const p = fn(uu, 0.78); const rg = G.sphere(0.0052, 8, 6); G.trs(rg, [p[0] * 1.045, p[1], 0.002 + (p[2] - 0.002) * 1.045], null, [1, 1, 0.7]);
        items.push({ geo: rg, mat: M.goldBright });
      }
    }
  }
  // 가운데 앞 폴드 장식 (작은 수호판)
  {
    const fn = (u, v) => {
      const theta = (u - 0.5) * 30 * D;
      const y = lerp(0.955, 1.040, v);
      const rx = 0.160, rz = 0.126;
      return [rx * Math.sin(theta), y, 0.004 + rz * Math.cos(theta) + 0.010];
    };
    items.push({ geo: G.shellGeo(8, 6, fn, 0.007, { center: [0, 0.99, 0], uvFn: (a, b) => [a, b] }), mat: M.steelDark });
    const p = fn(0.5, 0.5);
    const ring = G.torus(0.015, 0.0042, 5, 14); G.trs(ring, [p[0], p[1], p[2] + 0.006], [0, 0, 0]);
    items.push({ geo: ring, mat: M.goldBright });
    const gem = G.sphere(1, 4, 2); G.trs(gem, [p[0], p[1], p[2] + 0.008], [0, 0, Math.PI / 4], [0.009, 0.012, 0.006]);
    items.push({ geo: gem, mat: M.gem });
  }

  const group = packItemsV2(ctx, items);
  group.name = 'GD2_belt_v2';
  return [{ bone: 'DEF-hips', group }];
}

/* ═══════════════════════ 빌더 디스패치 ═══════════════════════ */
export function buildGearDetailV2(ctx, part) {
  if (!ctx || !ctx.THREE || !ctx.G || !ctx.kit) throw new Error('buildGearDetailV2: ctx(THREE,G,kit) 필요');
  if (!ctx.matsV2) ctx.matsV2 = ensureGearDetailMatsV2(ctx.THREE, ctx.kit);
  switch (part) {
    case 'helm': return buildHelmetV2(ctx);
    case 'chest': return buildCuirassV2(ctx);
    case 'belt': return buildBeltV2(ctx);
    case 'shoulderL': return buildPauldronV2(ctx, 'L');
    case 'shoulderR': return buildPauldronV2(ctx, 'R');
    case 'offhandL': return buildShieldV2(ctx);
    case 'weaponR': return buildGreatswordV2(ctx);
    default: throw new Error('buildGearDetailV2: unknown part ' + part);
  }
}

/** ual_hero_v49 의 블록 레지스트리(kit.__gearRegistry)에 v2 고급 장비 블록 7개를 등록한다. */
export function registerGearDetailV2(ctxKit) {
  const { THREE, G, kit } = ctxKit;
  const registry = ctxKit.registry || kit.__gearRegistry;
  if (!registry) throw new Error('registerGearDetailV2: registry(kit.__gearRegistry) 필요 — createUALHeroV49/registerGear 먼저');
  const matsV2 = ensureGearDetailMatsV2(THREE, kit);
  const reg = (cls, slot, blockId, label, part) => {
    registry[cls] = registry[cls] || {};
    registry[cls][slot] = registry[cls][slot] || {};
    registry[cls][slot][blockId] = { blockId, slot, cls, label, gd2: true, build: (ctx) => buildGearDetailV2(Object.assign({}, ctx, { matsV2 }), part) };
  };
  for (const cls of ['warrior']) {
    const B = GEAR_DETAIL_V2_BLOCKS[cls];
    reg(cls, 'helm', B.helm, GEAR_DETAIL_V2_LABELS.helm, 'helm');
    reg(cls, 'chest', B.chest, GEAR_DETAIL_V2_LABELS.chest, 'chest');
    reg(cls, 'belt', B.belt, GEAR_DETAIL_V2_LABELS.belt, 'belt');
    reg(cls, 'shoulderL', B.shoulderL, GEAR_DETAIL_V2_LABELS.shoulderL, 'shoulderL');
    reg(cls, 'shoulderR', B.shoulderR, GEAR_DETAIL_V2_LABELS.shoulderR, 'shoulderR');
    reg(cls, 'offhandL', B.offhandL, GEAR_DETAIL_V2_LABELS.offhandL, 'offhandL');
    reg(cls, 'weaponR', B.weaponR, GEAR_DETAIL_V2_LABELS.weaponR, 'weaponR');
  }
  return registry;
}

/** 편의: UAL v49 영웅에 v2 고급 장비 세트를 한 번에 장착 (시안/프리뷰용) */
export function attachGearDetailV2(THREE, hero, opts) {
  const o = opts || {};
  const kit = hero.kit;
  const B = GEAR_DETAIL_V2_BLOCKS.warrior;
  const out = { attached: [], removed: [] };
  if (hero.setShowHelm) hero.setShowHelm(true);
  for (const slot of ['helm', 'chest', 'belt', 'shoulderL', 'shoulderR', 'offhandL', 'weaponR']) {
    if (o.skip && o.skip.includes(slot)) continue;
    const r = hero.attachBlock(slot, B[slot]);
    out.attached.push({ slot, blockId: r.blockId, bones: r.bones, meshes: r.meshes });
  }
  return out;
}

export default Object.freeze({
  GEAR_DETAIL_V2_SOURCE, GEAR_DETAIL_V2_VERSION, GEAR_DETAIL_V2_BLOCKS, GEAR_DETAIL_V2_LABELS,
  createGearDetailMaterialsV2, ensureGearDetailMatsV2, buildGearDetailV2, registerGearDetailV2, attachGearDetailV2,
});
