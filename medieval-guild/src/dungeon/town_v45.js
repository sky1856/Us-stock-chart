// town_v45.js — 《다크 솔트》 아르덴 성 '큰 실사 마을' v4.5 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────
// 지훈님 확정 시안(downloads/arden-town-realistic-large.png) 기반 대규모 리모델링:
//   · 바닥  : S자 젖은 흙길 리본 + 이끼 낀 고대 석판 광장(타원 페더) + 숲바닥 + 자연스럽게 스며든 어두운 물웅덩이(파란 젤리 원반 제거)
//   · 건물  : 반목조·석조 3D 중세 건물 8채(2층 주점/여관 · 대장간 화덕집 · 민가 6채) — 묵직한 벽체·겹슬레이트 지붕·굴뚝 연기·따뜻한 창문 불빛
//   · 소품  : 돌 우물(지붕틀·도르래·물통) · 나무 수레 · 통/상자/자루 · 철제 가로등(포인트 라이트) · 천막+모닥불 · 잿빛 성문/웨이포인트 · 심연 규열 포탈(동쪽 석조 아치)
//   · 외곽  : 북쪽 성벽(아르덴 성벽)+감시탑, 서/남/동은 반목조 상자벽 대신 비대칭 숲·바위·무너진 낡은 석벽·곡선 울타리로 유기적으로 이어지는 경계
// 편입: `import { createLargeTown } from './town_v45.js';`  const town = createLargeTown(); scene.add(town.group);
//   매 프레임 town.update(t, dt);  주야 town.setNight(0..1);  정리 town.dispose();
// ─────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import {
  TAU, clamp, lerp, smooth, rng32, hash2, PartAssembler,
  G_loft, G_lathe, G_patch, G_sheet, G_extrude, G_roundBox, G_tube, G_taper,
  G_sphere, G_torus, G_ico, G_plane, G_disc, G_box, G_cyl, place, mergeGeos, triStats,
  getTownMaterial, ownedCanvasTexture, disposeObject, radialGlowCanvas, flameCardCanvas, smokePuffCanvas,
  townGroundCanvas, dirtRoadCanvas, ancientSlabCanvas, wetPuddleCanvas, windowLitCanvas, leafClumpCanvas
} from './town_core_v4.js';

/* ── 마을 배치 기준표(v4.5) — rules.js VILLAGE_FACILITIES·VILLAGE.obstacles 와 같은 수치 ──
   좌표: x 동(+)/서(−), z 남(+)/북(−). 카메라가 남동에서 북서를 바라보므로
   화면 위쪽 = (−x,−z) · 오른쪽 = (+x,−z) · 왼쪽 = (−x,+z) · 아래쪽 = (+x,+z). */
export const TOWN_V45_LAYOUT = Object.freeze({
  bounds: Object.freeze({ x: 27.0, z: 21.0 }),
  playerStart: Object.freeze({ x: 0, z: 12.3 }),
  shrine: Object.freeze({ x: 0, z: 0 }),
  well: Object.freeze({ x: -6.2, z: 2.8 }),
  buildings: Object.freeze([
    Object.freeze({ id: 'smithy', x: -12.5, z: -8.2, ry: 1.041, w: 8.0, d: 5.4, kind: 'smithy' }),
    Object.freeze({ id: 'tavern', x: 13.0, z: -9.0, ry: -0.965, w: 10.5, d: 7.5, kind: 'tavern' }),
    Object.freeze({ id: 'houseA', x: -8.5, z: -16.4, ry: 0.484, w: 6.4, d: 5.0, floors: 2 }),
    Object.freeze({ id: 'houseB', x: -24.2, z: -17.2, ry: 0.82, w: 5.8, d: 4.8, floors: 1 }),
    Object.freeze({ id: 'houseC', x: 22.6, z: -13.8, ry: -1.022, w: 5.8, d: 4.6, floors: 1 }),
    Object.freeze({ id: 'houseD', x: -22.8, z: 16.2, ry: 2.188, w: 6.6, d: 5.0, floors: 1 }),
    Object.freeze({ id: 'houseE', x: -11.0, z: 17.9, ry: 2.59, w: 6.4, d: 4.8, floors: 1 }),
    Object.freeze({ id: 'houseF', x: 23.8, z: 7.8, ry: -1.888, w: 5.6, d: 4.6, floors: 2 })
  ]),
  lamps: Object.freeze([
    Object.freeze({ x: -4.9, z: 8.6, kind: 'lampCore' }), Object.freeze({ x: 5.4, z: 8.4, kind: 'lampCore' }), Object.freeze({ x: -6.8, z: -3.6, kind: 'lampCore' }),
    Object.freeze({ x: 11.4, z: -4.6, kind: 'lamp' }), Object.freeze({ x: 16.2, z: 12.6, kind: 'lamp' }), Object.freeze({ x: -9.4, z: 12.2, kind: 'lamp' })
  ]),
  camp: Object.freeze({ x: -9.8, z: 4.6 }),
  portal: Object.freeze({ x: 19.5, z: 0.8 }),
  gate: Object.freeze({ x: -25.4, z: 0.8, anchorX: -22.0, anchorZ: 0.8 }),
  roads: Object.freeze([
    // 대로(남서 → 북서 진입, S자): 북서 숲 → 서쪽 대장간 옆 → 광장 남쪽 → 남동 숲 출구
    Object.freeze({ pts: [[-19.5, -26.0], [-18.8, -20.0], [-19.2, -14.5], [-18.3, -8.0], [-17.0, -1.0], [-14.0, 6.5], [-8.5, 10.5], [0, 12.3], [7.0, 11.6], [13.5, 14.8], [19.5, 16.6], [25.0, 21.5], [28.5, 26.5]], width: 4.6, seed: 601 }),
    // 서쪽 지선 — 대로에서 잿빛 성문/웨이포인트로
    Object.freeze({ pts: [[-17.0, -1.0], [-19.5, 0.2], [-23.3, 0.8], [-25.4, 0.8]], width: 3.6, seed: 602 }),
    // 북쪽 지선 — 광장 북쪽 → 아르덴 성벽 성문 앞
    Object.freeze({ pts: [[-5.6, -7.6], [-2.2, -12.2], [0.0, -16.2], [0.0, -19.2]], width: 3.4, seed: 603 }),
    // 동쪽 지선 — 광장 동쪽 → 심연 규열 포탈
    Object.freeze({ pts: [[5.4, -1.0], [10.2, -2.4], [14.6, -1.6], [18.2, 0.4], [19.5, 0.8]], width: 3.4, seed: 604 })
  ]),
  trees: Object.freeze([
    [-24.6, -20.8, 1.25], [-26.2, -5.2, 1.1], [-26.0, 6.8, 1.2], [-21.2, 19.8, 1.15], [-17.6, 19.6, 1.0], [8.6, 20.2, 1.1], [17.6, 19.6, 0.95],
    [25.8, 18.2, 1.05], [26.4, 1.6, 1.2], [24.6, -2.8, 1.0], [9.8, -18.6, 1.1], [5.6, -12.6, 0.95], [-7.0, -11.6, 1.0], [-4.8, 17.3, 0.9],
    [14.6, 18.6, 0.9], [-26.6, 12.6, 1.15], [21.0, -6.4, 0.85]
  ]),
  puddles: Object.freeze([
    [-4.8, 6.4, 3.4, 2.2, 0.4], [5.6, 5.2, 3.0, 2.0, 1.2], [2.4, 8.8, 2.8, 1.8, 2.1], [-8.4, 1.4, 2.6, 1.8, 0.3], [7.6, -1.2, 3.0, 2.0, 1.6],
    [-2.8, -5.6, 3.2, 2.1, 0.9], [10.8, 4.8, 2.6, 1.7, 2.4], [-13.6, 8.8, 3.0, 1.9, 0.6], [11.6, 12.6, 3.2, 2.0, 1.3], [4.2, -10.8, 2.8, 1.8, 0.2],
    [-16.8, 3.4, 2.8, 1.8, 1.8], [15.6, 2.4, 2.6, 1.7, 0.7]
  ])
});

export const TOWN_V45_SPEC = Object.freeze({
  id: 'town_v45_large', title: '아르덴 큰 실사 마을 v4.5',
  parts: ['숲바닥 대지(비반복) · S자 젖은 흙길 4갈래(리본 페더) · 이끼 낀 고대 석판 광장(불규칙 판석 타원 페더)',
    '자연스럽게 스며든 어두운 물웅덩이 12(수채 그림 아님 — 젖은 흙빛 가장자리)',
    '반목조·석조 3D 건물 8채(2층 주점/여관 · 대장간 화덕집 · 민가 6채 — 겹슬레이트 지붕·굴뚝 연기·따뜻한 창문 불빛)',
    '중세 돌 우물(지붕틀·도르래·물통) · 철제 가로등 6(포인트 라이트) · 나무 수레 3 · 통/상자/자루',
    '천막+모닥불 쉼터 · 잿빛 성문/웨이포인트 · 심연 규열 포탈(동쪽 석조 아치)',
    '북쪽 아르덴 성벽+감시탑 · 비대칭 숲 17그루·바위·곡선 울타리·무너진 낡은 석벽(직사각 상자벽 제거)'],
  textures: ['ashlar', 'slate', 'plaster', 'oak', 'iron', 'brass', 'linen', 'clothCrimson', 'water', 'windowLit'],
  buildings: 8, lamps: 6, trees: 17, puddles: 12, roads: 4, well: 1
});

/* ─────────── 작은 헬퍼 ─────────── */
function ownMat(params) { const m = new THREE.MeshStandardMaterial(params); m.userData.ownMaterial = true; return m; }
function ownBasic(params) { const m = new THREE.MeshBasicMaterial(params); m.userData.ownMaterial = true; return m; }
function ownSpriteMat(params) { const m = new THREE.SpriteMaterial(params); m.userData.ownMaterial = true; return m; }

/* 심연 규열 포탈 나선 텍스처(256) */
function portalSwirlCanvas(size, seed) {
  const S = size || 256, c = document.createElement('canvas'); c.width = S; c.height = S;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(225,244,255,1)'); g.addColorStop(0.18, 'rgba(120,198,255,0.95)'); g.addColorStop(0.5, 'rgba(48,104,224,0.82)'); g.addColorStop(0.84, 'rgba(34,36,146,0.5)'); g.addColorStop(1, 'rgba(20,16,80,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2, 0, TAU); ctx.fill();
  const rnd = rng32(seed || 9901);
  ctx.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const a0 = rnd() * TAU, r0 = S * (0.06 + rnd() * 0.30), r1 = r0 + S * (0.08 + rnd() * 0.16);
    ctx.strokeStyle = 'rgba(' + (rnd() < 0.4 ? '190,236,255' : '120,176,255') + ',' + (0.25 + rnd() * 0.4).toFixed(3) + ')';
    ctx.lineWidth = 1.2 + rnd() * 2.6;
    ctx.beginPath();
    for (let s = 0; s <= 12; s++) {
      const k = s / 12, a = a0 + k * 4.2, r = lerp(r0, r1, k);
      const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
      if (s === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return c;
}

/* 평면 리본 — CatmullRom 경로를 따라 폭 w 의 납작한 띠(UV: u 가로 0..1 · v 길이/타일) */
function roadRibbonGeo(pts, width, vTile) {
  const curve = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], 0, p[1]); }), false, 'catmullrom', 0.5);
  const len = curve.getLength();
  const segs = Math.max(12, Math.round(len / 1.1));
  const pos = [], uv = [], idx = [];
  const N = 4; // 가로 분할(가장자리 페더가 부드럽게)
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, p = curve.getPointAt(t), tan = curve.getTangentAt(t);
    const nx = tan.z, nz = -tan.x; // 수직 방향
    for (let k = 0; k <= N; k++) {
      const u = k / N, off = (u - 0.5) * width;
      pos.push(p.x + nx * off, 0, p.z + nz * off);
      uv.push(u, (t * len) / (vTile || 3.4));
    }
  }
  const st = N + 1;
  for (let i = 0; i < segs; i++) for (let k = 0; k < N; k++) {
    const A = i * st + k, B = A + 1, C = A + st, D = C + 1;
    idx.push(A, C, B, B, C, D);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/* 박공 지붕(용마루 X축) — 두 경사면(두께 0.14)을 따로 만든다. 반환: [frontGeo, backGeo] */
function gableRoofGeos(w, d, rise, ov, tile) {
  const hw = w / 2 + ov, hd = d / 2 + ov;
  const fnF = function (u, v) { return [lerp(-hw, hw, u), lerp(0, rise, v), lerp(hd, 0, v)]; };
  const fnB = function (u, v) { return [lerp(-hw, hw, u), lerp(0, rise, v), lerp(-hd, 0, v)]; };
  const uT = (hw * 2) / tile, vT = Math.hypot(hd, rise) / tile;
  const gF = G_patch(fnF, 2, 2, { uTile: uT, vTile: vT, thick: 0.14, keepRes: true });
  const gB = G_patch(fnB, 2, 2, { uTile: uT, vTile: vT, thick: 0.14, keepRes: true });
  return [gF, gB];
}
function gableEndGeo(d, rise, thick) {
  const shape = new THREE.Shape();
  shape.moveTo(-d / 2, 0); shape.lineTo(d / 2, 0); shape.lineTo(0, rise); shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, steps: 1, bevelEnabled: false });
  g.translate(0, 0, -thick / 2);
  g.rotateY(Math.PI / 2); // XY 평면 → ZY 평면(두께는 X)
  const uv = g.attributes.uv;
  if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.5);
  return g;
}

/* ═══════════════════════════════════════════════════════════════
   createLargeTown
   ═══════════════════════════════════════════════════════════════ */
export function createLargeTown(opts = {}) {
  const LAY = TOWN_V45_LAYOUT;
  const group = new THREE.Group(); group.name = 'place_town_v45'; group.userData.assetId = 'town_v45_large';

  /* ── 공유 재질(캐시 PBR + 이번 마을 전용 own 재질) ── */
  const M = {
    ashlar: getTownMaterial('ashlar', { name: 'v45Stone', env: 0.42, ns: 1.15 }),
    ashlarDark: getTownMaterial('ashlar', { name: 'v45StoneDark', env: 0.30, ns: 1.1, color: 0x9aa0b0 }),
    ashlarWarm: getTownMaterial('ashlar', { name: 'v45StoneWarm', env: 0.36, ns: 1.1, color: 0xcdbba2 }),
    plaster: getTownMaterial('plaster', { name: 'v45Plaster', env: 0.30, ns: 1.0 }),
    plasterWarm: getTownMaterial('plaster', { name: 'v45PlasterWarm', env: 0.30, ns: 1.0, color: 0xe9d6b8 }),
    oak: getTownMaterial('oak', { name: 'v45Oak', env: 0.24, ns: 1.0 }),
    oakDark: getTownMaterial('oak', { name: 'v45OakDark', env: 0.20, ns: 1.0, color: 0x7a6858 }),
    iron: getTownMaterial('iron', { name: 'v45Iron', env: 0.9, ns: 1.1 }),
    ironDark: getTownMaterial('iron', { name: 'v45IronDark', env: 0.6, ns: 1.0, color: 0x70747e }),
    brass: getTownMaterial('brass', { name: 'v45Brass', env: 1.1, ns: 1.0 }),
    linen: getTownMaterial('linen', { name: 'v45Linen', env: 0.16, side: THREE.DoubleSide }),
    clothCrimson: getTownMaterial('clothCrimson', { name: 'v45ClothDS', env: 0.18, side: THREE.DoubleSide }),
    roofSlate: getTownMaterial('slate', { name: 'v45RoofSlate', env: 0.34, ns: 1.15, color: 0xbcc6d8 }),
    roofSlateDark: getTownMaterial('slate', { name: 'v45RoofSlateDark', env: 0.30, ns: 1.15, color: 0x8d99ae }),
    roofSlateWarm: getTownMaterial('slate', { name: 'v45RoofSlateWarm', env: 0.30, ns: 1.15, color: 0xb8a690 }),
    roofMoss: getTownMaterial('slate', { name: 'v45RoofMoss', env: 0.28, ns: 1.15, color: 0xa3b291 }),
    water: getTownMaterial('water', { name: 'v45WellWater', env: 1.0, ns: 1.1, transparent: true, opacity: 0.9, color: 0x8fc4e0, emissive: 0x16384a, emissiveBoost: 0.4 }),
    tentCloth: getTownMaterial('linen', { name: 'v45Tent', env: 0.12, side: THREE.DoubleSide, color: 0x9a8a70 }),
    tentDark: ownMat({ name: 'v45_tentDark', color: 0x120e0a, roughness: 1.0, metalness: 0.0 }),
    bark: ownMat({ name: 'v45_bark', color: 0x2a2019, roughness: 0.95, metalness: 0.0 }),
    leaf: ownMat({ name: 'v45_leaf', color: 0x223a20, roughness: 0.96, metalness: 0.0 }),
    leafDark: ownMat({ name: 'v45_leafDark', color: 0x15261a, roughness: 0.97, metalness: 0.0 }),
    leafWarm: ownMat({ name: 'v45_leafWarm', color: 0x2e4424, roughness: 0.95, metalness: 0.0 }),
    rock: ownMat({ name: 'v45_rock', color: 0x333b4c, roughness: 0.96, metalness: 0.0 }),
    coal: ownMat({ name: 'v45_coal', color: 0x2a1206, emissive: 0xff5a12, emissiveIntensity: 2.2, roughness: 0.9 })
  };
  // 창문 불빛 3종 — windowLitCanvas 유리(창틀·멀리언 내장) 를 발광 맵으로
  const winMats = [];
  for (let v = 0; v < 3; v++) {
    const wt = ownedCanvasTexture(windowLitCanvas(v), true);
    wt.wrapS = wt.wrapT = THREE.ClampToEdgeWrapping;
    const wm = ownMat({ name: 'v45_window_' + v, map: wt, emissiveMap: wt, emissive: 0xffffff, emissiveIntensity: [1.75, 1.55, 1.35][v], roughness: 0.5, metalness: 0.0, color: 0xffffff });
    wm.userData.winBase = [1.75, 1.55, 1.35][v];
    winMats.push(wm);
  }
  M.winA = winMats[0]; M.winB = winMats[1]; M.winC = winMats[2];
  // v4.5 — 나뭇잎 클러스터 카드(겹친 잎사귀 텍스처 · alphaTest 컷아웃) — 뭉친 구형 덩어리 대신 뻗은 가지 끝에 자연스럽게 겹치는 수관
  const leafTexA = ownedCanvasTexture(leafClumpCanvas(256, 5201, 0), true); leafTexA.wrapS = leafTexA.wrapT = THREE.ClampToEdgeWrapping;
  const leafMatA = ownMat({ name: 'v45_leafCardA', map: leafTexA, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.92, metalness: 0.0, color: 0xffffff });
  const leafTexB = ownedCanvasTexture(leafClumpCanvas(256, 5207, 1), true); leafTexB.wrapS = leafTexB.wrapT = THREE.ClampToEdgeWrapping;
  const leafMatB = ownMat({ name: 'v45_leafCardB', map: leafTexB, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.92, metalness: 0.0, color: 0xd6dfd0 });
  M.leafCardA = leafMatA; M.leafCardB = leafMatB;
  // 철제 가로등 등갓 유리 · 모닥불/화덕 불꽃 카드
  const lampGlassMat = ownMat({ name: 'v45_lampGlass', color: 0xffd08a, emissive: 0xffb04a, emissiveIntensity: 2.3, roughness: 0.3, metalness: 0.0 });
  M.lampGlass = lampGlassMat;
  const flameTex = ownedCanvasTexture(flameCardCanvas(), true);
  const flameMatA = ownBasic({ name: 'v45_flameA', map: flameTex, color: 0xffb45a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const flameMatB = ownBasic({ name: 'v45_flameB', map: flameTex, color: 0xff8228, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  M.flameA = flameMatA; M.flameB = flameMatB;
  // 하늘/호박빛 글로우 스프라이트(공용 1재질 — disposeObject 가 정확히 1회 해제)
  const glowTex = ownedCanvasTexture(radialGlowCanvas(128), true);
  const glowWarmMat = ownSpriteMat({ name: 'v45_glowWarm', map: glowTex, color: 0xffb45a, transparent: true, opacity: 0.46, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const glowGoldMat = ownSpriteMat({ name: 'v45_glowGold', map: glowTex, color: 0xffca7a, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  // 굴뚝 연기(공용 1재질)
  const smokeTex = ownedCanvasTexture(smokePuffCanvas(128, 133), true);
  const smokeMat = ownSpriteMat({ name: 'v45_smoke', map: smokeTex, color: 0x9aa4b8, transparent: true, opacity: 0.32, depthWrite: false });

  const stat = { tris: 0, verts: 0, meshes: 0 };
  function buildInto(pa, grp, prefix, shadowOff) { const st = pa.build(grp, { prefix: prefix, castShadow: !shadowOff, receiveShadow: !shadowOff }); stat.tris += st.tris; stat.verts += st.verts; stat.meshes += st.meshes; return st; }

  const smokeEmitters = []; // {x,y,z,spd}
  const lampsAnim = [];     // {glass, glow, light, ph, base}
  const windowSprites = []; // {spr, base}
  const flamesAnim = [];    // {grp, def, ph}
  const lights = [];        // {light, base, kind}

  /* ═══ 1. 대지(숲바닥) — 100×80m 비반복 캔버스 ═══ */
  {
    const gTex = ownedCanvasTexture(townGroundCanvas(1024, 768, 4501), true);
    gTex.wrapS = gTex.wrapT = THREE.ClampToEdgeWrapping;
    gTex.anisotropy = 4;
    const gMat = ownMat({ name: 'v45_ground', map: gTex, roughness: 0.96, metalness: 0.0, color: 0xc2ccb8 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(100, 80, 1, 1), gMat);
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(0, 0, 0); mesh.name = 'TownV45_Ground'; mesh.receiveShadow = true; mesh.renderOrder = 0;
    group.add(mesh);
  }

  /* ═══ 2. 고대 석판 광장(타원 페더) — 42×30m 비반복 ═══ */
  {
    const sTex = ownedCanvasTexture(ancientSlabCanvas(896, 672, 4701), true);
    sTex.wrapS = sTex.wrapT = THREE.ClampToEdgeWrapping; sTex.anisotropy = 4;
    // v4.5 — 마을 조명(밤 달빛·가로등)이 강해 낮은 러프니스의 정반사가 판석을 뿌옇게 들뜨게 하므로, 젖은 듯 매트한 러프니스(0.93)·낮은 환경반사·은은한 감쇠 색으로 고대 청회색 판석 톤을 지킨다
    const sMat = ownMat({ name: 'v45_plazaSlab', map: sTex, transparent: true, roughness: 0.93, metalness: 0.0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, envMapIntensity: 0.10, color: 0xa9b2bc });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(42, 30, 1, 1), sMat);
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(0.4, 0.016, 0.4); mesh.name = 'TownV45_PlazaSlab'; mesh.renderOrder = 2; mesh.receiveShadow = true;
    group.add(mesh);
  }

  /* ═══ 3. S자 젖은 흙길 리본 4갈래 ═══ */
  for (let r = 0; r < LAY.roads.length; r++) {
    const rd = LAY.roads[r];
    const rTex = ownedCanvasTexture(dirtRoadCanvas(rd.seed), true);
    rTex.wrapS = THREE.ClampToEdgeWrapping; rTex.wrapT = THREE.RepeatWrapping; rTex.anisotropy = 4;
    const rMat = ownMat({ name: 'v45_road_' + r, map: rTex, transparent: true, roughness: 0.58, metalness: 0.0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3, color: 0xdcd6cc });
    const mesh = new THREE.Mesh(roadRibbonGeo(rd.pts, rd.width, 3.6), rMat);
    mesh.position.y = 0.030 + r * 0.002; mesh.renderOrder = 3; mesh.name = 'TownV45_Road_' + r; mesh.receiveShadow = true;
    group.add(mesh);
  }

  /* ═══ 4. 자연스럽게 스며든 어두운 물웅덩이 12 ═══ */
  {
    const pMats = [];
    for (let v = 0; v < 2; v++) {
      const pTex = ownedCanvasTexture(wetPuddleCanvas(256, 4801 + v * 733, v), true);
      pTex.wrapS = pTex.wrapT = THREE.ClampToEdgeWrapping;
      const pm = ownBasic({ name: 'v45_puddle_' + v, map: pTex, transparent: true, opacity: 0.90, depthWrite: false, toneMapped: false, color: 0xffffff });
      pMats.push(pm);
    }
    const pa = new PartAssembler({ pA: pMats[0], pB: pMats[1] });
    for (let i = 0; i < LAY.puddles.length; i++) {
      const pz = LAY.puddles[i];
      const pg = new THREE.PlaneGeometry(pz[2], pz[3], 1, 1);
      pg.rotateX(-Math.PI / 2); pg.rotateY(pz[4] + (i % 3 === 0 ? Math.PI : 0)); pg.translate(pz[0], 0.046 + (i % 4) * 0.0006, pz[1]);
      pa.add(i % 2 ? 'pB' : 'pA', pg, '젖은 물웅덩이');
    }
    const pg = new THREE.Group(); pg.name = 'TownV45_Puddles'; group.add(pg);
    pa.build(pg, { prefix: 'TownPuddle' });
    pg.children.forEach(function (ch) { ch.renderOrder = 4; ch.receiveShadow = true; });
  }

  /* ═══ 5. 건물 빌더 ═══ */
  function addWin(pa, key, x, y, z, w, h, ry) {
    // 창 한 벌을 로컬 평면(+Z)에서 만든 뒤 통째로 회전·이동 — 옆벽(±90°)도 프레임이 정확히 따라간다
    const t = 0.09, fz = 0.035;
    const rg = ry || 0, cs = Math.cos(rg), sn = Math.sin(rg);
    const ppm = function (g, ox, oy, oz) { g.translate(ox, oy, oz); g.rotateY(rg); g.translate(x, y, z); return g; };
    pa.add(key, ppm(new THREE.PlaneGeometry(w, h), 0, 0, 0), '불빛 창문');
    pa.add('oakDark', ppm(G_box(w + t * 2, t, 0.06, { tile: 0.5 }), 0, h / 2 + t / 2, fz), '창틀 위');
    pa.add('oakDark', ppm(G_box(w + t * 2 + 0.12, t, 0.10, { tile: 0.5 }), 0, -h / 2 - t / 2, fz + 0.02), '창틀 아래(턱)');
    pa.add('oakDark', ppm(G_box(t, h, 0.06, { tile: 0.5 }), -w / 2 - t / 2, 0, fz), '창틀 좌');
    pa.add('oakDark', ppm(G_box(t, h, 0.06, { tile: 0.5 }), w / 2 + t / 2, 0, fz), '창틀 우');
    void cs; void sn;
  }
  function addGlowSprites(grp, worldPts, mat, scale, list, pulse) {
    for (let i = 0; i < worldPts.length; i++) {
      const sp = new THREE.Sprite(mat);
      sp.position.set(worldPts[i][0], worldPts[i][1], worldPts[i][2]);
      sp.scale.set(scale, scale, 1); sp.renderOrder = 8; sp.name = 'TownV45_Glow';
      grp.add(sp);
      if (list) list.push({ spr: sp, baseScale: scale, ph: i * 1.7 + (pulse || 0) });
    }
  }

  function buildHouse(def) {
    const isTavern = def.kind === 'tavern';
    const isSmithy = def.kind === 'smithy';
    const floors = def.floors || (isTavern ? 2 : 1);
    const w = def.w, d = def.d;
    const hg = new THREE.Group(); hg.name = 'TownV45_Bld_' + def.id; hg.position.set(def.x, 0, def.z); hg.rotation.y = def.ry; group.add(hg);
    const pa = new PartAssembler(M);
    const rnd = rng32(0x5100 + def.id.length * 97 + Math.round(Math.abs(def.x) * 13 + Math.abs(def.z) * 7));
    const baseH = 0.62;
    const h1 = isSmithy ? 3.0 : (isTavern ? 3.05 : 2.55);
    const h2 = floors === 2 ? (isTavern ? 2.55 : 2.25) : 0;
    const wallMatKey = (isSmithy || (rnd() < 0.35 && !isTavern)) ? 'ashlarWarm' : (rnd() < 0.5 ? 'plaster' : 'plasterWarm');
    const roofKey = isTavern ? 'roofSlateDark' : (isSmithy ? 'roofSlate' : ['roofSlate', 'roofSlateDark', 'roofSlateWarm', 'roofMoss'][Math.floor(rnd() * 4) % 4]);

    // ① 석조 기단 + 1층 몸체
    pa.add('ashlarDark', place(G_box(w + 0.36, baseH, d + 0.36, { tile: 1.8 }), 0, baseH / 2, 0), '건물 석조 기단');
    pa.add(wallMatKey, place(G_box(w, h1, d, { tile: 2.0 }), 0, baseH + h1 / 2, 0), '1층 벽체');
    // 1층 모서리 기둥 + 상현재(목재)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) pa.add('oakDark', place(G_box(0.24, h1, 0.24, { tile: 0.7 }), sx * (w / 2 - 0.05), baseH + h1 / 2, sz * (d / 2 - 0.05)), '모서리 목주');
    pa.add('oakDark', place(G_box(w + 0.16, 0.20, d + 0.16, { tile: 0.9 }), 0, baseH + h1 - 0.06, 0), '층간 들보');
    // 앞벽 반목조(수직 목재 + 대각 버팀) — 1층
    if (!isSmithy) {
      const nPost = Math.max(2, Math.round(w / 2.2));
      for (let i = 1; i < nPost; i++) {
        const px = -w / 2 + (w * i) / nPost;
        pa.add('oakDark', place(G_box(0.16, h1 - 0.12, 0.10, { tile: 0.6 }), px, baseH + h1 / 2 - 0.03, d / 2 + 0.045), '앞벽 수직 목재');
      }
      // 대각 버팀 2개(앞벽 양 끝)
      for (const sx of [-1, 1]) {
        const bg = G_box(0.13, Math.min(1.5, h1 * 0.62), 0.09, { tile: 0.6 });
        bg.rotateZ(sx * 0.62); bg.translate(sx * (w / 2 - 0.72), baseH + h1 * 0.52, d / 2 + 0.045);
        pa.add('oakDark', bg, '앞벽 대각 버팀');
      }
    }

    // ② 2층(내민 반목조 상층)
    let bodyTop = baseH + h1;
    if (floors === 2) {
      const w2 = w + 0.46, d2 = d + 0.46;
      pa.add(wallMatKey, place(G_box(w2, h2, d2, { tile: 2.0 }), 0, bodyTop + h2 / 2, 0), '2층 내민 벽체');
      // 내민 바닥 들보(하단 띠) + 상단 띠
      pa.add('oakDark', place(G_box(w2 + 0.14, 0.22, d2 + 0.14, { tile: 0.9 }), 0, bodyTop + 0.08, 0), '2층 내민 들보');
      pa.add('oakDark', place(G_box(w2 + 0.12, 0.18, d2 + 0.12, { tile: 0.9 }), 0, bodyTop + h2 - 0.05, 0), '2층 상단 들보');
      const nPost2 = Math.max(3, Math.round(w2 / 1.9));
      for (let i = 0; i <= nPost2; i++) {
        const px = -w2 / 2 + (w2 * i) / nPost2;
        pa.add('oakDark', place(G_box(0.15, h2 - 0.1, 0.10, { tile: 0.6 }), px, bodyTop + h2 / 2, d2 / 2 + 0.045), '2층 앞벽 목재');
        pa.add('oakDark', place(G_box(0.15, h2 - 0.1, 0.10, { tile: 0.6 }), px, bodyTop + h2 / 2, -d2 / 2 - 0.045), '2층 뒷벽 목재');
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) pa.add('oakDark', place(G_box(0.20, h2, 0.20, { tile: 0.7 }), sx * (w2 / 2 - 0.04), bodyTop + h2 / 2, sz * (d2 / 2 - 0.04)), '2층 모서리 목주');
      // 측면 수평 목재
      for (const sx of [-1, 1]) pa.add('oakDark', place(G_box(0.10, 0.16, d2 + 0.08, { tile: 0.7 }), sx * (w2 / 2 + 0.045), bodyTop + h2 * 0.5, 0), '측면 수평 목재');
      bodyTop += h2;
    }

    // ③ 박공지붕 + 처마
    const rise = Math.max(1.9, (floors === 2 ? d + 0.46 : d) * 0.52);
    const rw = floors === 2 ? w + 0.46 : w, rd2 = floors === 2 ? d + 0.46 : d;
    const ov = 0.55;
    const roofY = bodyTop + 0.05;
    const rg = gableRoofGeos(rw, rd2, rise, ov, 1.6);
    pa.add(roofKey, place(rg[0], 0, roofY, 0), '박공 지붕 앞면');
    pa.add(roofKey, place(rg[1], 0, roofY, 0), '박공 지붕 뒷면');
    // 용마루 덮개 + 처마 서까래 끝 목재
    pa.add('oakDark', place(G_cyl(0.11, 0.11, rw + ov * 2 + 0.2, 8, { tile: 0.8, keepRes: true }), 0, roofY + rise + 0.07, 0, 0, 0, Math.PI / 2), '용마루 덮개');
    for (const sz of [-1, 1]) {
      pa.add('oakDark', place(G_box(rw + ov * 2 + 0.1, 0.12, 0.14, { tile: 0.8 }), 0, roofY - 0.10, sz * (rd2 / 2 + ov - 0.12)), '처마 들보');
      // 박공면(삼각 벽) — 앞뒤 양 끝
    }
    for (const sx of [-1, 1]) {
      const eg = gableEndGeo(rd2, rise, 0.16);
      eg.translate(sx * (rw / 2 - 0.05), roofY, 0);
      pa.add(wallMatKey, eg, '박공 삼각벽');
      // 박공 목재 왕대공 + 수평띠
      pa.add('oakDark', place(G_box(0.12, rise * 0.82, 0.14, { tile: 0.6 }), sx * (rw / 2 + 0.03), roofY + rise * 0.42, 0), '박공 왕대공');
      pa.add('oakDark', place(G_box(0.12, 0.12, rd2 * 0.7, { tile: 0.6 }), sx * (rw / 2 + 0.03), roofY + rise * 0.4, 0), '박공 수평띠');
    }

    // ④ 창문(따뜻한 노란 불빛) + 문 + 계단
    const winKeys = ['winA', 'winB', 'winC'];
    const doorX = isTavern ? -w * 0.14 : (isSmithy ? 0 : (rnd() - 0.5) * w * 0.25);
    if (isSmithy) {
      // 대장간: 앞면 큰 아치형 화덕 개구부(용광로 불빛) — createForgeProps 화덕이 정면 앞에 놓인다
      const fw = 3.0, fh = 2.15;
      const fo = new THREE.PlaneGeometry(fw, fh);
      fo.translate(doorX, baseH + 0.35 + fh / 2, d / 2 + 0.035);
      pa.add('winA', fo, '대장간 화덕 개구부 불빛');
      pa.add('oakDark', place(G_box(fw + 0.34, 0.22, 0.18, { tile: 0.7 }), doorX, baseH + 0.35 + fh + 0.1, d / 2 + 0.06), '화덕 아치 상인방');
      for (const sx of [-1, 1]) pa.add('oakDark', place(G_box(0.22, fh + 0.2, 0.18, { tile: 0.7 }), doorX + sx * (fw / 2 + 0.1), baseH + 0.35 + fh / 2, d / 2 + 0.06), '화덕 문설주');
      addWin(pa, 'winB', -w * 0.34, baseH + 1.75, d / 2 + 0.04, 0.86, 1.05, 0);
      addWin(pa, 'winC', w * 0.34, baseH + 1.75, d / 2 + 0.04, 0.86, 1.05, 0);
      addWin(pa, 'winC', w / 2 + 0.04, baseH + 1.8, 0.4, 0.85, 1.0, Math.PI / 2);
    } else {
      // 1층 창문 + 문
      const nWin1 = isTavern ? 3 : Math.max(1, Math.floor(w / 3.0));
      for (let i = 0; i < nWin1; i++) {
        const wx = isTavern ? (-w * 0.33 + i * 1.95) : (-w / 2 + (w * (i + 0.5)) / nWin1);
        if (Math.abs(wx - doorX) < 1.1) continue;
        addWin(pa, winKeys[i % 2], wx, baseH + h1 * 0.62, d / 2 + 0.04, isTavern ? 1.15 : 0.95, isTavern ? 1.25 : 1.1, 0);
      }
      // 2층 창문 1열
      if (floors === 2) {
        const w2 = w + 0.46, d2 = d + 0.46;
        const nWin2 = isTavern ? 4 : Math.max(2, Math.floor(w2 / 2.5));
        for (let i = 0; i < nWin2; i++) {
          const wx = -w2 / 2 + (w2 * (i + 0.5)) / nWin2;
          addWin(pa, winKeys[(i + 1) % 2], wx, bodyTop - h2 * 0.52, d2 / 2 + 0.04, isTavern ? 1.05 : 0.90, isTavern ? 1.2 : 1.0, 0);
        }
        // 측면 2층 창 1개씩
        for (const sx of [-1, 1]) addWin(pa, 'winC', sx * (w2 / 2 + 0.04), bodyTop - h2 * 0.52, -0.2, 0.85, 0.95, sx * Math.PI / 2);
      }
      // 측면 1층 창 1개
      addWin(pa, 'winC', w / 2 + 0.04, baseH + h1 * 0.6, 0.3, 0.85, 1.0, Math.PI / 2);
      addWin(pa, 'winB', -w / 2 - 0.04, baseH + h1 * 0.6, -0.2, 0.85, 1.0, -Math.PI / 2);
      // 문(아치형) + 돌계단 + 문 옆 작은 랜턴
      pa.add('ashlarDark', place(G_box(1.5, 0.28, 1.0, { tile: 1.3 }), doorX, 0.14, d / 2 + 0.62), '문 앞 돌계단');
      pa.add('ashlarDark', place(G_box(1.3, 0.22, 0.55, { tile: 1.3 }), doorX, 0.40, d / 2 + 0.34), '문 앞 2단 계단');
      pa.add('oakDark', place(G_box(1.12, 1.95, 0.14, { tile: 0.8 }), doorX, baseH + 0.95, d / 2 + 0.05), '문');
      pa.add('oak', place(G_box(0.86, 0.72, 0.08, { tile: 0.7 }), doorX, baseH + 1.80, d / 2 + 0.08), '문 상단 아치 패널');
      pa.add('iron', place(G_sphere(0.05, 8, 6), doorX + 0.36, baseH + 1.05, d / 2 + 0.14), '문 손잡이');
      pa.add('oakDark', place(G_box(1.36, 0.16, 0.24, { tile: 0.8 }), doorX, baseH + 2.02, d / 2 + 0.08), '문 상인방');
      // 문 옆 랜턴(철제 아암 + 등갓 유리)
      pa.add('iron', place(G_box(0.06, 0.06, 0.42, { tile: 0.4 }), doorX + 0.95, baseH + 1.92, d / 2 + 0.24), '문 랜턴 아암');
      pa.add('lampGlass', place(G_cyl(0.085, 0.10, 0.22, 6, { tile: 0.3 }), doorX + 0.95, baseH + 1.66, d / 2 + 0.42), '문 랜턴 불빛');
      pa.add('iron', place(G_cyl(0.03, 0.14, 0.10, 6, { tile: 0.3 }), doorX + 0.95, baseH + 1.82, d / 2 + 0.42), '문 랜턴 꼭지');
    }

    // ⑤ 굴뚝(석조) + 연기 위치 기록
    const chimX = isTavern ? -w * 0.26 : (isSmithy ? w * 0.30 : w * 0.26);
    const chimZ = isTavern ? -d * 0.16 : (isSmithy ? -d * 0.20 : -d * 0.18);
    const chimH = bodyTop + rise * (isTavern ? 0.92 : 0.72) + 1.05;
    pa.add(roofKey === 'roofSlateWarm' ? 'ashlarWarm' : 'ashlarDark', place(G_box(0.72, chimH, 0.72, { tile: 1.1 }), chimX, chimH / 2, chimZ), '굴뚝');
    pa.add('ashlarDark', place(G_box(0.92, 0.22, 0.92, { tile: 1.0 }), chimX, chimH + 0.02, chimZ), '굴뚝 상단 띠');
    pa.add('ironDark', place(G_box(0.50, 0.20, 0.50, { tile: 0.6 }), chimX, chimH + 0.22, chimZ), '굴뚝 연도');
    // 꼭대기 월드 좌표(회전 반영)
    const wx = def.x + Math.cos(def.ry) * chimX + Math.sin(def.ry) * chimZ;
    const wz = def.z - Math.sin(def.ry) * chimX + Math.cos(def.ry) * chimZ;
    smokeEmitters.push({ x: wx, y: chimH + 0.5, z: wz, spd: 0.30 + rnd() * 0.14 });
    if (isTavern) {
      // 주점 굴뚝 2번째(뒤쪽)
      const cx2 = w * 0.30, cz2 = -d * 0.10, h2c = bodyTop + rise * 0.80 + 0.85;
      pa.add('ashlarDark', place(G_box(0.64, h2c, 0.64, { tile: 1.1 }), cx2, h2c / 2, cz2), '주점 둘째 굴뚝');
      pa.add('ashlarDark', place(G_box(0.84, 0.20, 0.84, { tile: 1.0 }), cx2, h2c + 0.02, cz2), '둘째 굴뚝 상단 띠');
      const wx2 = def.x + Math.cos(def.ry) * cx2 + Math.sin(def.ry) * cz2;
      const wz2 = def.z - Math.sin(def.ry) * cx2 + Math.cos(def.ry) * cz2;
      smokeEmitters.push({ x: wx2, y: h2c + 0.45, z: wz2, spd: 0.26 + rnd() * 0.1 });
      // 주점 매다는 간판(철제 브래킷 + 널빤지) — 문 오른쪽 앞
      const sx = doorX + 1.9, sy = baseH + 2.35;
      pa.add('iron', place(G_box(0.06, 0.06, 1.0, { tile: 0.4 }), sx, sy, d / 2 + 0.5), '주점 간판 브래킷');
      pa.add('iron', place(G_box(0.05, 0.5, 0.05, { tile: 0.4 }), sx, sy - 0.25, d / 2 + 0.45 + 0.22), '주점 간판 걸이');
      pa.add('oak', place(G_box(0.62, 0.46, 0.06, { tile: 0.5 }), sx, sy - 0.62, d / 2 + 0.70), '주점 간판');
      pa.add('brass', place(G_box(0.66, 0.06, 0.08, { tile: 0.3 }), sx, sy - 0.36, d / 2 + 0.70), '간판 장식 띠');
      // 주점 처마 밑 랜턴
      pa.add('lampGlass', place(G_cyl(0.09, 0.11, 0.26, 6, { tile: 0.3 }), doorX - 1.2, baseH + 2.0, d / 2 + 0.38), '주점 랜턴 불빛');
      pa.add('iron', place(G_cyl(0.04, 0.15, 0.12, 6, { tile: 0.3 }), doorX - 1.2, baseH + 2.18, d / 2 + 0.38), '주점 랜턴 꼭지');
      pa.add('iron', place(G_box(0.05, 0.05, 0.36, { tile: 0.3 }), doorX - 1.2, baseH + 2.26, d / 2 + 0.2), '주점 랜턴 아암');
    }
    if (isTavern) {
      // 주점 정면 차양(작은 경사 지붕) + 지지대 2
      const aw = w * 0.62, ad = 1.25;
      const fn = function (u, v) { return [lerp(aw / 2, -aw / 2, u), baseH + 2.62 - v * 0.42, d / 2 + 0.08 + v * ad]; };
      pa.add('roofSlateDark', G_patch(fn, 2, 1, { uTile: aw / 1.4, vTile: ad / 1.4, thick: 0.10, keepRes: true }), '주점 차양 지붕');
      for (const sx of [-1, 1]) pa.add('oakDark', place(G_box(0.14, 2.3, 0.14, { tile: 0.6 }), sx * aw * 0.44, baseH * 0.5 + 1.15, d / 2 + ad - 0.12), '차양 지지 기둥');
      // 출입구 위 2층 앞 쪽 계단식 처마 받침
      pa.add('oakDark', place(G_box(w + 0.5, 0.14, 0.26, { tile: 0.8 }), 0, baseH + h1 + 0.18, d / 2 + 0.30), '주점 2층 처마 받침');
    }

    buildInto(pa, hg, 'TownBld_' + def.id);

    // 창문 헤일로 스프라이트(앞면) — 부드러운 호박빛
    const glowPts = [];
    if (isSmithy) glowPts.push([def.x + Math.sin(def.ry) * (d / 2 + 0.25), baseH + 1.5, def.z + Math.cos(def.ry) * (d / 2 + 0.25)]);
    else {
      const fx = def.x + Math.sin(def.ry) * (d / 2 + 0.28), fz = def.z + Math.cos(def.ry) * (d / 2 + 0.28);
      glowPts.push([fx, baseH + h1 * 0.62, fz]);
      if (floors === 2) glowPts.push([fx + Math.sin(def.ry + 0.2) * 2.6, bodyTop - h2 * 0.52, fz + Math.cos(def.ry + 0.2) * 2.6]);
    }
    addGlowSprites(hg, glowPts, glowGoldMat, isTavern ? 2.6 : 2.0, windowSprites, 0.4);
    return hg;
  }

  for (const b of TOWN_V45_LAYOUT.buildings) buildHouse(b);

  /* ═══ 6. 중세 돌 우물 (한쪽 — 광장 서쪽 (-6.2, 2.8)) ═══ */
  let wellGroup = null;
  {
    const WX = LAY.well.x, WZ = LAY.well.z;
    const wg = new THREE.Group(); wg.name = 'TownV45_Well'; wg.position.set(WX, 0, WZ); group.add(wg); wellGroup = wg;
    const pa = new PartAssembler(M);
    // 기단 + 둥근 석조 우물테(팔각 고리)
    pa.add('ashlarDark', place(G_cyl(1.32, 1.42, 0.14, 16, { tile: 1.4 }), 0, 0.07, 0), '우물 기단 원판');
    const rimOuter = G_loft([
      { y: 0.14, rx: 1.06, rz: 1.06, n: 16 }, { y: 0.22, rx: 1.02, rz: 1.02, n: 16 }, { y: 0.78, rx: 0.98, rz: 0.98, n: 16 },
      { y: 0.90, rx: 1.04, rz: 1.04, n: 16 }, { y: 0.96, rx: 0.96, rz: 0.96, n: 16 }, { y: 0.96, rx: 0.80, rz: 0.80, n: 16 },
      { y: 0.86, rx: 0.80, rz: 0.80, n: 16 }, { y: 0.30, rx: 0.84, rz: 0.84, n: 16 }, { y: 0.14, rx: 0.86, rz: 0.86, n: 16 }
    ], 16, { uTile: 4.4, vTile: 1.1, keepRes: true });
    pa.add('ashlar', rimOuter, '우물 석조 테두리');
    pa.add('ashlarDark', place(G_torus(1.03, 0.055, 6, 28), 0, 0.92, 0, Math.PI / 2), '우물 테두리 띠');
    // 물표면
    const water = new THREE.Mesh(G_disc(0.82, 28), M.water);
    water.rotation.x = -Math.PI / 2; water.position.y = 0.52; water.name = 'TownV45_WellWater';
    wg.add(water);
    // 두 기둥 + 윗들보 + 도르래 + 작은 박공 지붕
    for (const sx of [-1, 1]) {
      pa.add('oakDark', place(G_box(0.20, 2.5, 0.20, { tile: 0.7 }), sx * 1.08, 1.25, 0), '우물 기둥');
      pa.add('ashlarDark', place(G_box(0.36, 0.24, 0.36, { tile: 0.8 }), sx * 1.08, 0.12, 0), '우물 기둥 주춧돌');
    }
    pa.add('oakDark', place(G_cyl(0.09, 0.09, 2.5, 8, { tile: 0.6, keepRes: true }), 0, 2.36, 0, 0, 0, Math.PI / 2), '우물 도르래 축');
    pa.add('oak', place(G_cyl(0.16, 0.16, 0.56, 10, { tile: 0.5, keepRes: true }), 0, 2.36, 0, 0, 0, Math.PI / 2), '도르래 통');
    // 지붕 두 경사
    const rise = 0.62, hw = 1.5, hd = 0.86;
    const rf = function (u, v) { return [lerp(-hw, hw, u), 2.74 + v * rise, lerp(hd, 0, v)]; };
    const rb = function (u, v) { return [lerp(hw, -hw, u), 2.74 + v * rise, lerp(-hd, 0, v)]; };
    pa.add('roofSlate', G_patch(rf, 1, 1, { uTile: 2.0, vTile: 0.7, thick: 0.10, keepRes: true }), '우물 지붕 앞면');
    pa.add('roofSlate', G_patch(rb, 1, 1, { uTile: 2.0, vTile: 0.7, thick: 0.10, keepRes: true }), '우물 지붕 뒷면');
    pa.add('oakDark', place(G_cyl(0.06, 0.06, hw * 2 + 0.2, 6, { tile: 0.5, keepRes: true }), 0, 2.74 + rise + 0.05, 0, 0, 0, Math.PI / 2), '우물 용마루');
    // 밧줄 + 물통 + 크랭크 손잡이
    pa.add('linen', place(G_cyl(0.022, 0.022, 1.28, 5, { tile: 0.4 }), 0, 1.70, 0), '우물 밧줄');
    pa.add('oak', place(G_lathe([[0.15, 0], [0.19, 0.26], [0.20, 0.34], [0.17, 0.36]], 10, { tile: 0.5 }), 0, 1.02, 0), '우물 물통');
    pa.add('iron', place(G_torus(0.20, 0.018, 5, 14), 0, 1.19, 0, Math.PI / 2), '물통 철테');
    pa.add('iron', place(G_box(0.05, 0.32, 0.05, { tile: 0.3 }), 1.20, 2.36, 0.22), '도르래 크랭크');
    pa.add('oakDark', place(G_box(0.07, 0.07, 0.34, { tile: 0.3 }), 1.26, 2.24, 0.38), '크랭크 손잡이');
    buildInto(pa, wg, 'TownWell');
  }

  /* ═══ 7. 철제 가로등 6 (포인트 라이트) ═══ */
  for (let i = 0; i < LAY.lamps.length; i++) {
    const lp = LAY.lamps[i];
    const lg = new THREE.Group(); lg.name = 'TownV45_Lamp_' + i; lg.position.set(lp.x, 0, lp.z); group.add(lg);
    const pa = new PartAssembler(M);
    pa.add('ashlarDark', place(G_cyl(0.24, 0.32, 0.36, 8, { tile: 1.0 }), 0, 0.18, 0), '가로등 돌 받침');
    pa.add('iron', place(G_cyl(0.055, 0.095, 3.05, 8, { tile: 0.6, keepRes: true }), 0, 1.85, 0), '가로등 철제 기둥');
    pa.add('iron', place(G_torus(0.095, 0.028, 6, 14), 0, 0.72, 0, Math.PI / 2), '가로등 밑 장식 띠');
    pa.add('iron', place(G_torus(0.07, 0.022, 6, 14), 0, 2.45, 0, Math.PI / 2), '가로등 중간 장식 띠');
    pa.add('iron', place(G_box(0.52, 0.055, 0.055, { tile: 0.4 }), 0.26, 3.32, 0), '가로등 가로 암');
    pa.add('iron', place(G_box(0.05, 0.30, 0.05, { tile: 0.3 }), 0.48, 3.22, 0), '가로등 등걸이');
    pa.add('iron', place(G_cyl(0.16, 0.13, 0.10, 6, { tile: 0.3 }), 0.48, 3.10, 0), '가로등 등갓 밑판');
    pa.add('lampGlass', place(G_cyl(0.12, 0.14, 0.30, 6, { tile: 0.3 }), 0.48, 2.92, 0), '가로등 등 유리');
    pa.add('iron', place(G_cyl(0.03, 0.19, 0.16, 6, { tile: 0.3 }), 0.48, 3.19, 0), '가로등 등갓 꼭지');
    pa.add('brass', place(G_sphere(0.045, 8, 6), 0, 3.44, 0), '가로등 꼭대기 구슬');
    buildInto(pa, lg, 'TownLamp' + i);
    const gs = new THREE.Sprite(glowWarmMat); gs.position.set(0.48, 2.96, 0); gs.scale.set(1.9, 1.9, 1); gs.renderOrder = 9; lg.add(gs);
    const light = new THREE.PointLight(0xffb062, 11, 10.5, 1.9);
    light.position.set(0.48, 2.92, 0); light.name = 'TownLampLight_' + i; lg.add(light);
    lights.push({ light: light, base: 11, kind: lp.kind });
    lampsAnim.push({ light: light, base: 11, ph: i * 1.37, glass: lampGlassMat, glow: gs });
  }

  /* ═══ 8. 천막 + 모닥불 쉼터 (anchor: campfire) ═══ */
  {
    const CX = LAY.camp.x, CZ = LAY.camp.z;
    const cg = new THREE.Group(); cg.name = 'TownV45_Camp'; cg.position.set(CX, 0, CZ); group.add(cg);
    const pa = new PartAssembler(M);
    // 모닥불(원점) — 돌 고리·장작·숯
    const rng = rng32(0xca45);
    const stones = [];
    for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + rng() * 0.2; const s = G_ico(0.11 + rng() * 0.05, 0); s.scale(1.35, 0.8, 1.0); place(s, Math.cos(a) * 0.5, 0.08, Math.sin(a) * 0.5, rng(), a, rng()); stones.push(s); }
    pa.add('ashlarDark', mergeGeos(stones), '모닥불 돌 고리');
    pa.add('ironDark', place(G_cyl(0.44, 0.48, 0.04, 12, { tile: 0.8 }), 0, 0.022, 0), '모닥불 재받이');
    for (let k = 0; k < 3; k++) { const lg = G_cyl(0.055, 0.065, 0.72, 9, { tile: 0.5, keepRes: true }); lg.rotateZ(Math.PI / 2 - 0.18); lg.rotateY(k * Math.PI / 3 + 0.3); place(lg, 0, 0.13 + (k === 2 ? 0.07 : 0), 0); pa.add('oakDark', lg, '모닥불 장작'); }
    const coals = [];
    for (let i = 0; i < 12; i++) { const a = rng() * TAU, rr = Math.sqrt(rng()) * 0.30; const s = G_ico(0.045 + rng() * 0.035, 1); s.scale(1.2, 0.72, 1.1); place(s, Math.cos(a) * rr, 0.09 + (1 - rr / 0.30) * 0.10, Math.sin(a) * rr, rng() * 3, rng() * 3, rng() * 3); coals.push(s); }
    pa.add('coal', mergeGeos(coals), '모닥불 숯');
    // 통나무 의자 2
    const b1 = G_cyl(0.19, 0.21, 1.35, 10, { tile: 0.7, keepRes: true }); b1.rotateZ(Math.PI / 2); b1.rotateY(0.28); place(b1, 0.3, 0.19, 1.26); pa.add('oak', b1, '통나무 의자 1');
    const b2 = G_cyl(0.18, 0.2, 1.2, 10, { tile: 0.7, keepRes: true }); b2.rotateZ(Math.PI / 2); b2.rotateY(-0.62); place(b2, 1.15, 0.18, -0.55); pa.add('oak', b2, '통나무 의자 2');
    // 천막(A자형 로지아 천막) — 모닥불 왼편(로컬 TX,TZ). 용마루 장대 + 처진 캔버스 두 경사면 + 뒷벽 + 안쪽 랜턴 불빛
    const TX = -2.55, TZ = -0.25, THW = 1.30, TH = 2.2, TL = 1.45;
    pa.add('oakDark', place(G_cyl(0.045, 0.05, TL * 2 + 0.34, 6, { tile: 0.6 }), TX, TH, TZ, Math.PI / 2), '천막 용마루 장대');
    for (const sz of [-1, 1]) {
      pa.add('oakDark', place(G_cyl(0.04, 0.055, TH, 6, { tile: 0.6, keepRes: true }), TX, TH / 2, TZ + sz * (TL + 0.06)), '천막 끝 기둥');
      for (const sx of [-1, 1]) {
        pa.add('oakDark', place(G_cyl(0.028, 0.034, 0.42, 5, { tile: 0.4 }), TX + sx * THW * 0.9, 0.19, TZ + sz * (TL + 0.5), 0.55, 0, -sx * 0.25), '천막 버팀 말뚝');
        pa.add('linen', place(G_cyl(0.012, 0.012, 1.55, 4, { tile: 0.3 }), TX + sx * THW * 0.52, TH * 0.72, TZ + sz * (TL + 0.24), 0, 0, sx * 0.62), '천막 당김줄');
      }
    }
    const slopeFn = function (side) {
      return function (u, v) {
        const z = TZ + lerp(-TL, TL, u);
        const sag = 0.16 * Math.sin(Math.PI * v) * (0.30 + 0.70 * Math.sin(Math.PI * u)) + 0.03 * Math.sin(u * 17 + side) * v;
        return [TX + side * (v * THW + 0.04 * Math.sin(v * 5 + u * 3)), lerp(TH - 0.02, 0.06, v) - sag, z];
      };
    };
    pa.add('tentCloth', G_patch(slopeFn(1), 3, 2, { uTile: 1.8, vTile: 1.7, thick: 0.03, keepRes: true }), '천막 경사면 동');
    pa.add('tentCloth', G_patch(slopeFn(-1), 3, 2, { uTile: 1.8, vTile: 1.7, thick: 0.03, keepRes: true }), '천막 경사면 서');
    // 뒷벽(삼각 캔버스)
    {
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.Float32BufferAttribute([TX - THW * 0.98, 0.06, TZ - TL, TX + THW * 0.98, 0.06, TZ - TL, TX, TH - 0.03, TZ - TL], 3));
      bg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
      bg.setIndex([0, 1, 2]); bg.computeVertexNormals();
      pa.add('tentCloth', bg, '천막 뒷벽');
    }
    // 개구부 안쪽 — 어두운 내부 + 랜턴 불빛
    pa.add('tentDark', place(new THREE.PlaneGeometry(THW * 2 - 0.12, TH - 0.34), TX, (TH - 0.34) / 2 + 0.09, TZ - TL + 0.10), '천막 내부 어둠');
    pa.add('winB', place(new THREE.PlaneGeometry(0.5, 0.58), TX - 0.32, 1.02, TZ - TL + 0.13), '천막 안쪽 랜턴 불빛');
    // 돌돌말이 침구
    const roll = G_cyl(0.14, 0.14, 0.9, 10, { tile: 0.6, keepRes: true }); roll.rotateX(Math.PI / 2); roll.rotateY(0.5); place(roll, TX + 0.2, 0.17, TZ + 0.85); pa.add('clothCrimson', roll, '돌돌말이 침구');
    buildInto(pa, cg, 'TownCamp');

    // 불꽃 카드 3 + 글로우 + 포인트라이트
    const fdefs = [{ x: 0, y: 0.15, z: 0, w: 0.78, h: 1.25, mat: flameMatA, sp: 6.8 }, { x: -0.2, y: 0.13, z: 0.05, w: 0.48, h: 0.8, mat: flameMatB, sp: 8.6 }, { x: 0.2, y: 0.13, z: -0.04, w: 0.46, h: 0.76, mat: flameMatB, sp: 7.9 }];
    for (let k = 0; k < fdefs.length; k++) {
      const fd = fdefs[k], fg = new THREE.Group(); fg.position.set(fd.x, fd.y, fd.z);
      for (let a = 0; a < 3; a++) { const geo = new THREE.PlaneGeometry(fd.w, fd.h, 1, 2); geo.translate(0, fd.h / 2, 0); fg.add(new THREE.Mesh(geo, fd.mat)); fg.children[a].rotation.y = a * Math.PI / 3; }
      fg.name = 'TownCampFlame_' + k; cg.add(fg); flamesAnim.push({ grp: fg, def: fd, ph: k * 1.8 + 0.4 });
    }
    const cglow = new THREE.Sprite(glowWarmMat); cglow.position.set(0, 0.68, 0); cglow.scale.set(2.4, 2.4, 1); cglow.renderOrder = 9; cglow.name = 'TownCampGlow'; cg.add(cglow);
    const cl = new THREE.PointLight(0xff8a38, 20, 12, 1.8); cl.position.set(0, 1.0, 0.1); cl.name = 'TownCampLight'; cg.add(cl);
    lights.push({ light: cl, base: 20, kind: 'campfire' });
    lampsAnim.push({ light: cl, base: 20, ph: 2.3, glass: null, glow: cglow, fire: true });
    // 천막 입구 랜턴
    const ts = new THREE.Sprite(glowWarmMat); ts.position.set(TX + 0.95, 2.05, TZ); ts.scale.set(1.3, 1.3, 1); ts.renderOrder = 8; cg.add(ts);
  }

  /* ═══ 9. 나무 수레 3 · 통/상자/자루 소품 ═══ */
  function addCart(gx, gz, ry, seed) {
    const cg = new THREE.Group(); cg.name = 'TownV45_Cart'; cg.position.set(gx, 0, gz); cg.rotation.y = ry; group.add(cg);
    const pa = new PartAssembler(M);
    const rnd = rng32(0xca00 + (seed || 1) * 37);
    // 적재함
    pa.add('oak', place(G_box(2.3, 0.14, 1.18, { tile: 0.8 }), 0, 0.82, 0), '수레 바닥판');
    for (const sz of [-1, 1]) pa.add('oak', place(G_box(2.3, 0.42, 0.09, { tile: 0.8 }), 0, 1.08, sz * 0.56), '수레 옆판');
    for (const sx of [-1, 1]) pa.add('oakDark', place(G_box(0.09, 0.46, 1.2, { tile: 0.7 }), sx * 1.12, 1.08, 0), '수레 앞뒤 판');
    // 바퀴 2 (뒤 축)
    for (const sz of [-1, 1]) {
      const wg = G_cyl(0.56, 0.56, 0.13, 14, { tile: 1.0, keepRes: true }); wg.rotateX(Math.PI / 2); wg.translate(-0.35, 0.56, sz * 0.72); pa.add('oakDark', wg, '수레 바퀴');
      const hub = G_cyl(0.12, 0.12, 0.18, 8, { tile: 0.4, keepRes: true }); hub.rotateX(Math.PI / 2); hub.translate(-0.35, 0.56, sz * 0.76); pa.add('iron', hub, '바퀴 축');
    }
    pa.add('ironDark', place(G_cyl(0.05, 0.05, 1.5, 6, { tile: 0.4 }), -0.35, 0.56, 0, Math.PI / 2), '수레 차축');
    // 끌대(손잡이) 2
    for (const sz of [-0.38, 0.38]) { const h = G_box(1.15, 0.07, 0.07, { tile: 0.5 }); h.rotateZ(0.22); h.translate(1.62, 0.72, sz); pa.add('oakDark', h, '수레 끌대'); }
    // 짐 — 상자·자루·통
    pa.add('oak', place(G_box(0.62, 0.5, 0.58, { tile: 0.6 }), -0.5, 1.14, 0.16, 0, 0.2, 0), '수레 상자');
    pa.add('oakDark', place(G_box(0.5, 0.42, 0.46, { tile: 0.6 }), 0.3, 1.1, -0.12, 0, -0.15, 0), '수레 상자 2');
    const sack = G_sphere(0.21, 10, 8); sack.scale(1.1, 0.95, 1.0); place(sack, 0.72, 1.1, 0.2); pa.add('linen', sack, '곡물 자루');
    void rnd;
    buildInto(pa, cg, 'TownCart');
  }
  addCart(6.4, 9.5, 0.55, 1);
  addCart(17.2, -12.2, 1.15, 2);
  addCart(-15.9, 9.8, -0.35, 3);

  function addBarrelCluster(gx, gz, ry, seed) {
    const bg = new THREE.Group(); bg.name = 'TownV45_Barrels'; bg.position.set(gx, 0, gz); bg.rotation.y = ry; group.add(bg);
    const pa = new PartAssembler(M);
    const rnd = rng32(0xb400 + (seed || 1) * 53);
    const barrel = function (x, z, r, h, tilt) {
      const prof = [[r * 0.80, 0], [r * 0.94, 0.12 * h], [r, 0.5 * h], [r * 0.94, 0.88 * h], [r * 0.80, h]];
      const g = G_lathe(prof, 14, { uTile: r * 4, vTile: h / 0.6, keepRes: true });
      if (tilt) { g.rotateZ(tilt); g.translate(x + (tilt > 0 ? h * 0.28 : -h * 0.28), r * 0.94, z); }
      else g.translate(x, 0, z);
      pa.add('oakDark', g, '나무 통');
      for (const k of [0.14, 0.5, 0.86]) {
        const hoop = G_torus((k === 0.5 ? r : r * 0.90) + 0.012, 0.022, 6, 18); hoop.rotateX(Math.PI / 2);
        if (tilt) { hoop.rotateZ(tilt); hoop.translate(x + (tilt > 0 ? h * k * 0.98 + h * 0.28 : -h * k * 0.98 - h * 0.28), r * 0.94 + Math.abs(Math.sin(tilt)) * 0, z); }
        else hoop.translate(x, k * h, z);
        pa.add('iron', hoop, '통 철테');
      }
    };
    barrel(0, 0, 0.36, 0.92, 0);
    barrel(0.78, 0.22, 0.32, 0.84, 0);
    if (rnd() < 0.9) barrel(-0.55, 0.5, 0.30, 0.8, 0);
    // 상자 1~2
    pa.add('oak', place(G_box(0.62, 0.56, 0.62, { tile: 0.6 }), 0.25, 0.28, -0.72, 0, 0.3, 0), '상자');
    pa.add('oakDark', place(G_box(0.50, 0.44, 0.50, { tile: 0.6 }), 0.85, 0.22, -0.66, 0, -0.2, 0), '상자 2');
    buildInto(pa, bg, 'TownBarrels');
  }
  addBarrelCluster(17.3, -3.9, 0.4, 1);
  addBarrelCluster(-7.6, -7.4, -0.5, 2);
  addBarrelCluster(13.1, 10.9, 0.9, 3);
  addBarrelCluster(11.4, 5.2, 0.2, 4);

  /* ═══ 10. 숲(나무 17그루 · 관목) + 바위 ═══ */
  {
    const pa = new PartAssembler(M);
    const rnd = rng32(0x7ee5);
    // 잎 클러스터 카드 한 장 — 크기·기울임·방향을 불규칙하게
    function leafCard(cx, cy, cz, size, key) {
      const w = size * (0.86 + rnd() * 0.5), h = size * (0.8 + rnd() * 0.4);
      const g = new THREE.PlaneGeometry(w, h);
      g.rotateX((rnd() - 0.5) * 1.25); g.rotateY(rnd() * TAU); g.rotateZ((rnd() - 0.5) * 0.9);
      g.translate(cx, cy, cz);
      pa.add(key || (rnd() < 0.5 ? 'leafCardA' : 'leafCardB'), g, '잎 클러스터 카드');
    }
    // 참나무류 — 구부러진 줄기 → 4~5 갈래 굵은 가지 → 잔가지 끝마다 겹친 잎 클러스터
    function broadleaf(x, z, s, h) {
      const lean = (rnd() - 0.5) * 0.55 * s, tilt = (rnd() - 0.5) * 0.55 * s;
      const tx = x + lean, ty = h * 0.40, tz = z + tilt;
      pa.add('bark', place(G_cyl(0.23 * s, 0.34 * s, 0.55, 7, { tile: 0.6 }), x, 0.27, z), '참나무 뿌리 둔덕');
      pa.add('bark', G_taper([[x, 0, z], [x + lean * 0.35 + (rnd() - 0.5) * 0.12, h * 0.19, z + tilt * 0.3 + (rnd() - 0.5) * 0.12], [tx, ty, tz]], function (t) { return lerp(0.25 * s, 0.16 * s, t); }, { seg: 7, rad: 6, keepRes: true }), '참나무 줄기');
      const nLimb = 4 + (rnd() < 0.55 ? 1 : 0);
      for (let i = 0; i < nLimb; i++) {
        const a = (i / nLimb) * TAU + rnd() * 0.8;
        const len = (1.2 + rnd() * 0.55) * s, eh = h * (0.62 + rnd() * 0.22);
        const mid = [tx + Math.cos(a) * len * 0.5, lerp(ty, eh, 0.55) + 0.12 * s, tz + Math.sin(a) * len * 0.5];
        const end = [tx + Math.cos(a) * len, eh, tz + Math.sin(a) * len];
        pa.add('bark', G_taper([[tx, ty, tz], mid, end], function (t) { return lerp(0.125 * s, 0.032 * s, t); }, { seg: 6, rad: 5, keepRes: true }), '참나무 가지');
        // 가지 끝 클러스터(3장) + 가지 중간(1장)
        for (let k = 0; k < 3; k++) leafCard(end[0] + (rnd() - 0.5) * 0.75 * s, end[1] + (rnd() - 0.25) * 0.55 * s, end[2] + (rnd() - 0.5) * 0.75 * s, (1.55 + rnd() * 0.6) * s);
        leafCard(mid[0] + (rnd() - 0.5) * 0.5 * s, mid[1] + 0.2 * s, mid[2] + (rnd() - 0.5) * 0.5 * s, (1.35 + rnd() * 0.5) * s);
        // 잔가지 — 위·옆으로 꺾여 뻗고 끝에 작은 클러스터
        const a2 = a + (rnd() - 0.5) * 1.3, up = (0.35 + rnd() * 0.45) * s;
        const end2 = [mid[0] + Math.cos(a2) * len * 0.42, mid[1] + up, mid[2] + Math.sin(a2) * len * 0.42];
        pa.add('bark', G_taper([mid, end2], function (t) { return lerp(0.065 * s, 0.018 * s, t); }, { seg: 4, rad: 4 }), '참나무 잔가지');
        leafCard(end2[0], end2[1] + 0.05 * s, end2[2], (1.35 + rnd() * 0.5) * s);
      }
      // 꼭대기 수관 — 카드 2장 + 어두운 속살 2개(아래에서 비치는 빈 곳을 가린다)
      leafCard(tx + (rnd() - 0.5) * 0.5 * s, h * 0.86, tz + (rnd() - 0.5) * 0.5 * s, (1.8 + rnd() * 0.5) * s, 'leafCardB');
      leafCard(tx + (rnd() - 0.5) * 0.7 * s, h * 0.74, tz + (rnd() - 0.5) * 0.7 * s, (1.7 + rnd() * 0.5) * s, 'leafCardA');
      for (let k = 0; k < 2; k++) {
        const g = G_ico(0.55 * s, 0); g.scale(1.15, 0.7, 1.05);
        place(g, tx + (k ? 0.36 : -0.3) * s, h * 0.66 + k * 0.14 * s, tz + (k ? -0.22 : 0.26) * s);
        pa.add(k ? 'leafDark' : 'leaf', g, '수관 속 그림자');
      }
    }
    // 소나무류 — 기운 줄기 + 불규칙 6단 처진 가지(잎 카드가 바깥으로 뻗어 내려앉는 수관)
    function pine(x, z, s, h) {
      const lean = (rnd() - 0.5) * 0.3 * s, lean2 = (rnd() - 0.5) * 0.3 * s;
      pa.add('bark', G_taper([[x, 0, z], [x + lean * 0.4, h * 0.3, z + lean2 * 0.4], [x + lean, h * 0.84, z + lean2]], function (t) { return lerp(0.19 * s, 0.04 * s, t); }, { seg: 7, rad: 6, keepRes: true }), '소나무 줄기');
      const tiers = 6;
      for (let l = 0; l < tiers; l++) {
        const f = l / (tiers - 1);
        const bx = x + lean * (0.25 + 0.6 * f), bz = z + lean2 * (0.25 + 0.6 * f), ty = h * (0.27 + 0.63 * f), rad = lerp(1.1, 0.26, f) * s;
        // 속살 원추(작게·불규칙)
        const cone = new THREE.ConeGeometry(rad * 0.62, 0.85 * s * (1 - f * 0.45), 7, 1, false);
        cone.rotateY(rnd() * 3); cone.rotateZ((rnd() - 0.5) * 0.26); cone.translate(bx + (rnd() - 0.5) * 0.16 * s, ty, bz + (rnd() - 0.5) * 0.16 * s);
        pa.add(l % 2 ? 'leafDark' : 'leaf', cone, '소나무 속살');
        // 아래로 처진 가지 잎 카드 5장(위층은 3장) — 바깥으로 뻗어 겹친다
        const nCard = l === tiers - 1 ? 3 : 5;
        for (let k = 0; k < nCard; k++) {
          const a = (k / nCard) * TAU + l * 0.85 + rnd() * 0.55;
          const cw = rad * 2.0 + 0.45 * s, cd = 1.05 * s + rad * 0.55;
          const g = new THREE.PlaneGeometry(cw, cd);
          g.rotateX(-Math.PI / 2 + 0.20 + rnd() * 0.26);      // 처진 가지 평면
          g.rotateY(-a + (rnd() - 0.5) * 0.35);
          g.translate(bx + Math.cos(a) * rad * 0.60, ty - 0.06 * s - rad * 0.10, bz + Math.sin(a) * rad * 0.60);
          pa.add(k % 2 ? 'leafCardB' : 'leafCardA', g, '소나무 가지 잎 카드');
        }
        // 경사진 곁가지 카드 1장(입체감)
        if (l < tiers - 1) {
          const a3 = rnd() * TAU;
          const g2 = new THREE.PlaneGeometry(rad * 1.5 + 0.4 * s, 1.1 * s);
          g2.rotateX(-0.55 - rnd() * 0.3); g2.rotateY(-a3 + (rnd() - 0.5) * 0.5);
          g2.translate(bx + Math.cos(a3) * rad * 0.5, ty + 0.18 * s, bz + Math.sin(a3) * rad * 0.5);
          pa.add('leafCardB', g2, '소나무 곁가지 잎 카드');
        }
      }
      leafCard(x + lean, h * 0.95, z + lean2, 1.25 * s, 'leafCardA');
    }
    for (let i = 0; i < LAY.trees.length; i++) {
      const t = LAY.trees[i];
      if (i % 3 === 0) pine(t[0], t[1], t[2] * 0.9, 6.6 * t[2]);
      else broadleaf(t[0], t[1], t[2], 5.4 * t[2]);
    }
    // 관목(작은 잎 카드 겹침) — 건물·울타리 곁에 비대칭으로
    const shrubs = [[-14.4, -5.6, 0.72], [16.6, -13.2, 0.62], [-1.9, 14.9, 0.56], [-20.6, 13.8, 0.60], [4.9, 15.1, 0.5], [20.5, 3.6, 0.58], [-20.9, -13.6, 0.62], [11.6, -14.8, 0.56], [-25.9, 1.2, 0.54], [22.6, -10.2, 0.52]];
    for (let i = 0; i < shrubs.length; i++) {
      const sh = shrubs[i], sz = sh[2] * 1.5;
      for (let k = 0; k < 3; k++) {
        const g = new THREE.PlaneGeometry(sz, sz * 0.85);
        g.rotateX((rnd() - 0.5) * 1.1); g.rotateY(rnd() * TAU); g.rotateZ((rnd() - 0.5) * 0.6);
        g.translate(sh[0] + (rnd() - 0.5) * 0.4 * sh[2], sz * 0.36 + rnd() * 0.12, sh[1] + (rnd() - 0.5) * 0.4 * sh[2]);
        pa.add(k % 2 ? 'leafCardA' : 'leafCardB', g, '관목 잎 카드');
      }
      const core = G_ico(sh[2] * 0.5, 0); core.scale(1.15, 0.72, 1.0); place(core, sh[0], sh[2] * 0.34, sh[1]);
      pa.add('leafDark', core, '관목 속살');
    }
    // 바위
    const rocks = [[-23.4, 4.4, 0.85], [-17.6, -18.4, 0.7], [11.2, -20.2, 0.8], [20.6, 20.4, 0.75], [-4.4, 20.2, 0.65], [26.2, -9.6, 0.8], [-26.6, 17.4, 0.72], [20.8, -2.8, 0.55]];
    for (const r of rocks) {
      const g = G_ico(r[2], 1); g.scale(1.25, 0.7, 1.05); g.rotateY(rnd() * 3);
      g.translate(r[0], r[2] * 0.42, r[1]); pa.add('rock', g, '바위');
    }
    const tg = new THREE.Group(); tg.name = 'TownV45_Trees'; group.add(tg);
    buildInto(pa, tg, 'TownFoliage');
  }

  /* ═══ 11. 곡선 나무 울타리 + 무너진 낡은 석벽 + 북쪽 아르덴 성벽 ═══ */
  {
    const pa = new PartAssembler(M);
    function fencePath(pts) {
      // 각 구간을 1.5m 간격 기둥 + 가로대 2줄로 잇는 곡선 울타리
      const curve = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], 0, p[1]); }), false, 'catmullrom', 0.4);
      const len = curve.getLength(), n = Math.max(2, Math.round(len / 1.55));
      let prev = null;
      for (let i = 0; i <= n; i++) {
        const p = curve.getPointAt(i / n);
        pa.add('oakDark', place(G_cyl(0.065, 0.085, 1.02, 6, { tile: 0.5, keepRes: true }), p.x, 0.51, p.z), '울타리 기둥');
        if (prev) {
          const dx = p.x - prev.x, dz = p.z - prev.z, dl = Math.hypot(dx, dz), ry = Math.atan2(dx, dz);
          for (const yy of [0.42, 0.82]) {
            const rail = G_box(0.055, 0.075, dl + 0.06, { tile: 0.6 }); rail.rotateY(ry); rail.translate((p.x + prev.x) / 2, yy, (p.z + prev.z) / 2);
            pa.add('oak', rail, '울타리 가로대');
          }
        }
        prev = { x: p.x, z: p.z };
      }
    }
    fencePath([[-20.9, 8.4], [-22.6, 10.4], [-24.2, 12.8], [-24.6, 15.4]]);
    fencePath([[-4.6, 14.9], [-2.4, 14.7], [-0.2, 14.9], [2.1, 14.7], [4.4, 15.1]]);
    fencePath([[21.8, -2.8], [24.2, -4.4], [26.2, -6.6]]);
    fencePath([[-25.8, -20.0], [-23.2, -20.9], [-20.4, -20.7]]);
    fencePath([[13.8, 18.9], [16.4, 17.9], [18.8, 19.1]]);
    // 무너진 낡은 석벽 조각(비대칭 성벽 잔해) — [x, z, 길이, rot, 높이]
    const ruins = [[-28.4, 8.2, 4.4, 0.28, 1.1], [-29.6, 13.0, 3.2, 0.62, 0.75], [-22.2, 24.0, 5.2, 0.16, 0.95], [14.4, 24.8, 4.6, -0.12, 0.85], [29.4, 15.6, 4.0, 1.36, 1.0], [30.2, -6.2, 4.2, 1.52, 0.9], [-30.8, -10.6, 3.6, 1.3, 0.8], [29.8, -19.4, 3.4, 1.2, 0.85]];
    for (const r of ruins) {
      const segs = 4;
      for (let i = 0; i < segs; i++) {
        const k = (i + 0.5) / segs - 0.5, lx = k * r[2], h = r[4] * (0.62 + 0.38 * hash2(i, r[0] * 7, 91));
        const bg = G_box(r[2] / segs - 0.06, h, 0.62, { tile: 1.6 }); bg.rotateY(r[3]); bg.translate(r[0] + Math.cos(r[3]) * lx, h / 2, r[1] - Math.sin(r[3]) * lx);
        pa.add(i % 2 ? 'ashlarDark' : 'ashlar', bg, '무너진 외곽 석벽');
      }
    }
    // 북쪽 아르덴 성벽 — 석조 커튼월(±31) + 흉벽 + 불규칙한 감시탑 4기 (남쪽/서쪽/동쪽은 숲·낡은 석벽으로 유기적 경계)
    const WZ2 = -22.8;
    pa.add('ashlarDark', place(G_box(62, 5.6, 1.1, { tile: 2.0 }), 0, 2.8, WZ2), '아르덴 성벽 몸통');
    pa.add('ashlar', place(G_box(62.6, 0.26, 1.32, { tile: 1.8 }), 0, 5.72, WZ2), '성벽 상단 평단 띠');
    for (let i = 0; i < 38; i++) { const mx = -30.5 + i * 1.65; pa.add('ashlarDark', place(G_box(0.86, 0.72, 0.98, { tile: 1.4 }), mx, 6.2, WZ2), '성벽 흉벽'); }
    // 성벽 안쪽 기단 흙 둔덕(석축)
    pa.add('ashlarDark', place(G_box(62, 0.9, 0.9, { tile: 1.8 }), 0, 0.45, WZ2 + 0.9), '성벽 기단');
    const towers = [[-29.6, -21.6, 8.4, 1.55], [-13.6, -22.6, 7.0, 1.3], [14.2, -22.5, 7.2, 1.35], [29.4, -21.4, 8.6, 1.6]];
    for (const t of towers) {
      const tx = t[0], tz = t[1], th = t[2], tr = t[3];
      pa.add('ashlar', place(G_cyl(tr, tr * 1.16, th, 12, { tile: 1.8 }), tx, th / 2, tz), '감시탑 몸통');
      pa.add('ashlarDark', place(G_cyl(tr * 1.2, tr * 1.2, 0.34, 12, { tile: 1.6 }), tx, th * 0.62, tz), '감시탑 띠');
      pa.add('ashlarDark', place(G_cyl(tr * 1.28, tr * 1.28, 0.42, 12, { tile: 1.6 }), tx, th + 0.2, tz), '감시탑 상단');
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; pa.add('ashlarDark', place(G_box(0.5, 0.58, 0.5, { tile: 1.0 }), tx + Math.cos(a) * tr * 1.05, th + 0.62, tz + Math.sin(a) * tr * 1.05, 0, -a, 0), '감시탑 흉벽'); }
      const roof = new THREE.ConeGeometry(tr * 1.3, tr * 2.1, 12); roof.translate(tx, th + 1.55, tz); pa.add('roofSlateDark', roof, '감시탑 지붕');
      // 탑 창 불빛(남쪽 면)
      pa.add('winB', place(new THREE.PlaneGeometry(0.5, 0.8), tx, th * 0.72, tz + tr * 1.02), '감시탑 창 불빛');
    }
    buildInto(pa, group, 'TownBoundary');
  }

  /* ═══ 12. 잿빛 성문 + 웨이포인트(서쪽)와 심연 규열 포탈(동쪽) — v4.5 내장 ═══ */
  let portalGroup = null;
  let gateWaypointGroup = null;
  {
    // ── 서쪽 잿빛 성문(야외 필드 출정문) + 바닥 룬 웨이포인트
    const GXG = LAY.gate.x, GZG = LAY.gate.z;
    const gg = new THREE.Group(); gg.name = 'TownV45_Gate'; gg.position.set(GXG, 0, GZG); gg.rotation.y = Math.PI / 2; group.add(gg);
    const pa = new PartAssembler(M);
    for (const sx of [-1.9, 1.9]) {
      pa.add('ashlar', place(G_box(1.05, 4.6, 1.0, { tile: 1.8 }), sx, 2.3, 0), '성문 석주');
      pa.add('ashlarDark', place(G_box(1.3, 0.4, 1.25, { tile: 1.5 }), sx, 4.75, 0), '성문 석주 상단');
      pa.add('ashlarDark', place(G_box(1.35, 0.5, 1.3, { tile: 1.5 }), sx, 0.25, 0), '성문 석주 기단');
      pa.add('brass', place(G_ico(0.22, 0), sx, 5.1, 0, 0, 0, 0, 0.9, 1.3, 0.9), '성문 석주 보석');
    }
    // 아치 상인방(반원 튜브) + 문루 지붕
    const archPts = []; for (let i = 0; i <= 14; i++) { const a = Math.PI * (i / 14); archPts.push([Math.cos(a) * 1.9, 4.5 + Math.sin(a) * 1.25, 0]); }
    pa.add('ashlar', G_tube(archPts, 0.34, { closed: false, seg: 22, rad: 7, uTile: 8, vTile: 1.2, keepRes: true }), '성문 아치');
    const fn = function (u, v) { return [lerp(-2.8, 2.8, u), 6.05 - v * 0.75, lerp(0.95, -0.95, v)]; };
    pa.add('roofSlateDark', G_patch(fn, 2, 1, { uTile: 2.6, vTile: 1.1, thick: 0.12, keepRes: true }), '성문 문루 지붕');
    pa.add('oakDark', place(G_box(5.9, 0.2, 0.2, { tile: 0.8 }), 0, 5.95, 0.95), '문루 처마 들보 앞');
    pa.add('oakDark', place(G_box(5.9, 0.2, 0.2, { tile: 0.8 }), 0, 5.95, -0.95), '문루 처마 들보 뒤');
    // 깃발 깃대 2(양 석주 위)
    for (const sx of [-1.9, 1.9]) {
      pa.add('iron', place(G_cyl(0.035, 0.045, 1.3, 6, { tile: 0.4 }), sx, 5.9, 0), '문루 깃대');
      const flag = G_box(0.04, 0.42, 0.78, { tile: 0.5 }); flag.translate(sx + 0.02, 6.25, 0.42); pa.add('clothCrimson', flag, '길드 깃발');
    }
    // 화로 불빛(글로우만)
    buildInto(pa, gg, 'TownGate');
    const gGlow = new THREE.Sprite(glowWarmMat); gGlow.position.set(0, 4.3, 0.2); gGlow.scale.set(3.0, 3.0, 1); gGlow.renderOrder = 9; gg.add(gGlow);
    gateWaypointGroup = gg;

    // 바닥 룬 웨이포인트 — 성문 안쪽(동쪽 +3.4): anchor(-22.0, 0.8) 부근 (-22.6, 0.8)
    const wpg = new THREE.Group(); wpg.name = 'TownV45_Waypoint'; wpg.position.set(LAY.gate.anchorX - 0.6, 0, LAY.gate.anchorZ); group.add(wpg);
    const wp = new PartAssembler(M);
    wp.add('ashlarDark', place(G_cyl(0.98, 1.08, 0.09, 18, { tile: 1.3 }), 0, 0.045, 0), '웨이포인트 기단 1');
    wp.add('ashlar', place(G_cyl(0.80, 0.90, 0.08, 18, { tile: 1.2 }), 0, 0.13, 0), '웨이포인트 기단 2');
    wp.add('rune', place(G_disc(0.72, 28), 0, 0.18, 0, -Math.PI / 2), '웨이포인트 룬 원판');
    wp.add('brass', place(G_torus(0.78, 0.028, 6, 36), 0, 0.185, 0, Math.PI / 2), '웨이포인트 황동 테두리');
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4, mx = Math.cos(a) * 1.22, mz = Math.sin(a) * 1.22;
      wp.add('ashlar', place(G_box(0.20, 0.8, 0.20, { tile: 0.8 }), mx, 0.40, mz, 0, -a, 0), '웨이포인트 모서리 돌기둥');
      wp.add('rune', place(G_box(0.215, 0.20, 0.215, { tile: 0.6 }), mx, 0.48, mz, 0, -a, 0), '웨이포인트 룬 띠');
      wp.add('brass', place(G_sphere(0.07, 8, 6), mx, 0.86, mz), '웨이포인트 황동 구슬');
    }
    buildInto(wp, wpg, 'TownWaypoint');
    const wpGlow = new THREE.Sprite(glowGoldMat); wpGlow.position.set(0, 0.5, 0); wpGlow.scale.set(2.4, 2.4, 1); wpGlow.renderOrder = 8; wpg.add(wpGlow);

    // ── 동쪽 심연 규열 포탈 — 석조 아치 + 푸른 소용돌이(villagePortal 계약 유지: userData.vr1/vr2/core/beam)
    const PX = LAY.portal.x, PZ = LAY.portal.z;
    const pg = new THREE.Group(); pg.name = 'TownV45_Portal'; pg.position.set(PX, 0.04, PZ); pg.rotation.y = -Math.PI / 2; group.add(pg);
    const ppa = new PartAssembler(M);
    ppa.add('ashlarDark', place(G_cyl(2.5, 2.7, 0.16, 20, { tile: 1.6 }), 0, 0.08, 0), '포탈 기단 1');
    ppa.add('ashlar', place(G_cyl(2.1, 2.25, 0.16, 20, { tile: 1.6 }), 0, 0.24, 0), '포탈 기단 2');
    // 석조 아치 블록 12개(원형)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + 0.26;
      if (i === 9 || i === 8) continue; // 아래쪽 바닥 블록은 생략(디딤돌)
      const bx = Math.cos(a) * 2.12, by = 2.25 + Math.sin(a) * 2.12;
      const blk = G_box(0.78, 0.62, 0.72, { tile: 1.3 }); blk.rotateZ(a + Math.PI / 2); blk.translate(bx, by, 0);
      ppa.add(i % 2 ? 'ashlar' : 'ashlarDark', blk, '포탈 석조 아치 블록');
      const runeBand = G_box(0.70, 0.16, 0.76, { tile: 0.6 }); runeBand.rotateZ(a + Math.PI / 2); runeBand.translate(bx, by, 0);
      ppa.add('rune', runeBand, '포탈 아치 룬 띠');
    }
    buildInto(ppa, pg, 'TownPortal');
    // 소용돌이 원반 + 회전 링 2 + 빛기둥
    const swTex = ownedCanvasTexture(portalSwirlCanvas(256, 9901), true); swTex.wrapS = swTex.wrapT = THREE.ClampToEdgeWrapping;
    const swMat = ownBasic({ name: 'v45_portalSwirl', map: swTex, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, color: 0xffffff });
    const core = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 3.5), swMat); core.position.set(0, 2.25, 0.02); core.name = 'TownPortal_Swirl'; pg.add(core);
    const ringMatA = ownBasic({ name: 'v45_portalRingA', color: 0x8fd4ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const vr1 = new THREE.Mesh(new THREE.TorusGeometry(1.86, 0.085, 8, 44), ringMatA); vr1.position.set(0, 2.25, 0.06); vr1.name = 'TownPortal_Ring1'; pg.add(vr1);
    const ringMatB = ownBasic({ name: 'v45_portalRingB', color: 0x6a9bff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const vr2 = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.07, 8, 38), ringMatB); vr2.position.set(0, 2.25, 0.10); vr2.name = 'TownPortal_Ring2'; pg.add(vr2);
    const beamMat = ownBasic({ name: 'v45_portalBeam', color: 0x7fc8ff, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.0, 5.6, 18, 1, true), beamMat); beam.position.set(0, 1.1, 0); beam.name = 'TownPortal_Beam'; pg.add(beam);
    const pGlow = new THREE.Sprite(ownSpriteMat({ name: 'v45_portalGlow', map: glowTex, color: 0x6fb8ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    pGlow.position.set(0, 2.25, 0.25); pGlow.scale.set(5.4, 5.4, 1); pGlow.renderOrder = 9; pg.add(pGlow);
    windowSprites.push({ spr: pGlow, baseScale: 5.4, ph: 1.1 });
    const pLight = new THREE.PointLight(0x5fa8ff, 7, 14, 1.8); pLight.position.set(0, 2.4, 0.8); pLight.name = 'TownPortalLight'; pg.add(pLight);
    lights.push({ light: pLight, base: 7, kind: 'portal' });
    // 포탈 진입 판정(villagePortal)은 기존 계약처럼 userData.vr1/vr2/core/beam 사용(회전은 dungeon3d 가 구동)
    pg.userData.vr1 = vr1; pg.userData.vr2 = vr2; pg.userData.core = core; pg.userData.beam = beam; pg.userData.swirlMat = swMat;
    portalGroup = pg;

    // 포탈 빛 입자 소스용 정보
    portalGroup.userData.light = pLight;
  }

  /* ═══ 13. 굴뚝 연기 스프라이트 — 굴뚝마다 3개 ═══ */
  const smokeSprites = [];
  for (let i = 0; i < smokeEmitters.length; i++) {
    const em = smokeEmitters[i];
    for (let k = 0; k < 3; k++) {
      const sp = new THREE.Sprite(smokeMat);
      sp.position.set(em.x, em.y, em.z); sp.scale.set(0.8, 0.8, 1); sp.renderOrder = 7; sp.name = 'TownV45_Smoke';
      sp.userData = { x: em.x, y: em.y, z: em.z, spd: em.spd, off: k / 3, seed: i * 3.1 + k };
      group.add(sp); smokeSprites.push(sp);
    }
  }

  /* ═══ 14. 애니메이션 & 주야 ═══ */
  const state = { night: 1 };
  let disposed = false;
  function update(t, dt) {
    if (disposed) return;
    const n = state.night;
    // 굴뚝 연기 — 느리게 떠오르며 옅어짐
    smokeMat.opacity = (0.16 + 0.20 * n);
    glowWarmMat.opacity = 0.22 + 0.28 * n; glowGoldMat.opacity = 0.14 + 0.22 * n;
    for (let i = 0; i < smokeSprites.length; i++) {
      const sp = smokeSprites[i], u = sp.userData;
      const k = ((t * u.spd + u.off) % 1 + 1) % 1;
      sp.position.set(u.x + Math.sin(t * 0.7 + u.seed) * 0.34 * k, u.y + k * 3.4, u.z + Math.cos(t * 0.55 + u.seed) * 0.28 * k);
      const sc = 0.7 + k * 2.2; sp.scale.set(sc, sc, 1);
    }
    // 가로등·모닥불 깜빡임
    for (let i = 0; i < lampsAnim.length; i++) {
      const l = lampsAnim[i];
      if (l.fire) {
        const fl = 0.8 + 0.13 * Math.sin(t * 8.5 + 1.1) + 0.07 * Math.sin(t * 14.1) + 0.05 * Math.sin(t * 4.6 + 0.3);
        l.light.intensity = l.base * fl * (0.45 + 0.55 * n);
        if (l.glow) { l.glow.scale.set(2.2 + 0.4 * fl, 2.2 + 0.4 * fl, 1); }
        if (M.coal) M.coal.emissiveIntensity = (1.4 + 0.9 * fl) * (0.55 + 0.45 * n);
      } else {
        const fl = 0.88 + 0.08 * Math.sin(t * 6.3 + l.ph) + 0.04 * Math.sin(t * 13.7 + l.ph * 2);
        l.light.intensity = l.base * fl * (0.55 + 0.45 * n);
        if (l.glow) l.glow.scale.set(1.9 * (0.94 + 0.08 * fl), 1.9 * (0.94 + 0.08 * fl), 1);
      }
    }
    lampGlassMat.emissiveIntensity = (1.5 + 1.1 * n) * (0.88 + 0.12 * Math.sin(t * 7.1));
    // 창문 불빛 미세한 촛불 일렁임
    for (let v = 0; v < winMats.length; v++) {
      const b = winMats[v].userData.winBase;
      winMats[v].emissiveIntensity = b * (0.72 + 0.42 * n) * (0.94 + 0.06 * Math.sin(t * (1.3 + v * 0.4) + v * 2.1));
    }
    // 글로우 스프라이트(창·포탈) — 크기만 은은하게 호흡
    for (let i = 0; i < windowSprites.length; i++) {
      const w = windowSprites[i], sc = w.baseScale * (1 + 0.05 * Math.sin(t * 1.6 + w.ph));
      w.spr.scale.set(sc, sc, 1);
    }
    // 모닥불 불꽃 카드
    for (let i = 0; i < flamesAnim.length; i++) {
      const f = flamesAnim[i], d = f.def;
      const w = 1 + 0.10 * Math.sin(t * d.sp + f.ph) + 0.05 * Math.sin(t * d.sp * 2.2);
      const h = 1 + 0.17 * Math.sin(t * d.sp * 0.82 + f.ph * 1.3) + 0.07 * Math.sin(t * d.sp * 1.9);
      f.grp.scale.set(w, h, w); f.grp.rotation.y = 0.3 * Math.sin(t * 1.25 + f.ph);
    }
  }
  update(0, 1 / 60);

  const handle = {
    group, name: 'town_v45', spec: TOWN_V45_SPEC,
    stats: triStats(group),
    counts: {
      buildings: LAY.buildings.length, lamps: LAY.lamps.length, trees: LAY.trees.length, puddles: LAY.puddles.length, roads: LAY.roads.length,
      well: 1, portal: 1, gate: 1, carts: 3, chimneys: smokeEmitters.length, smokeSprites: smokeSprites.length
    },
    lights: lights,
    parts: { portal: portalGroup, gate: gateWaypointGroup, well: wellGroup },
    smokeSprites: smokeSprites, windowSprites: windowSprites,
    update: function (t, dt) { update(t, dt); },
    setNight: function (v) { state.night = clamp(v, 0, 1); },
    setLightsVisible: function (v) { for (const l of lights) l.light.visible = !!v; },
    dispose: function () {
      if (disposed) return;
      disposed = true;
      disposeObject(group);
    }
  };
  handle.ready = Promise.resolve(handle);
  return handle;
}

export default { TOWN_V45_LAYOUT, TOWN_V45_SPEC, createLargeTown };
