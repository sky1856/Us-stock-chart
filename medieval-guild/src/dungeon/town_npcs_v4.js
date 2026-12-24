// town_npcs_v4.js — 《다크 솔트》 마을 v4.1 NPC 3D화 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────
// 다크초코 3D 엔진 v4.1(work/ds-v4)의 23관절 스켈레톤 + 절차 PBR 파츠 기술을
// 경량화(캐릭터당 4,000~8,000 tris)해 마을 NPC 4종을 풀 3D 파츠로 생성한다.
//   · createChocoGoddess() — ✨ 초코 여신 (장미빛 여신 드레스·금빛 갑옷·태양 고리·금 지팡이·금빛 아우라 / 대기 호흡 + 축복 모션)
//   · createBran()         — 대장장이 브란 (민소매 린넨 셔츠·가죽 앞치마·수염·대형 망치 / 대기 + 망치질)
//   · createKorvan()       — 용병단장 코르반 (진홍 로브·모피 망토·금 사슬 목걸이·강철 견갑·회색 수염·장검 / 지휘 대기)
//   · createRia()          — 도적 리아 (검은 두건·얼굴 가리개·찢긴 망토·가죽 크로스 벨트·열쇠·단검·동전 / 경계 대기)
// 23관절 이름은 v4 엔진과 동일(Root…Cape_2) → 애니메이션 리타게팅 호환.
// 편입: `import { createChocoGoddess } from './town_npcs_v4.js';`
//   const g = createChocoGoddess(); scene.add(g.group);  g.update(t, dt);  g.dispose();
// 규칙: Math.random 금지 · 전역 상태 없음 · 라이트/이펙트는 핸들 내부에만.
// ─────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  TAU, clamp, lerp, smooth, pulse, easeInOut, hash2, rng32, PartAssembler,
  G_loft, G_lathe, G_patch, G_sheet, G_band, G_extrude, G_roundBox, G_frame, G_tube, G_taper,
  G_sphere, G_torus, G_ico, G_disc, G_box, G_cyl, place, mirrorGeoX, mergeGeos, geoStats, triStats,
  getTownMaterial, radialGlowCanvas, softSparkCanvas, canvasTexture, ownedCanvasTexture, disposeObject,
  setQuality, resetQuality, TQ
} from './town_core_v4.js';

/* ─────────── 공용 23관절 스켈레톤 (v4 엔진과 동일) ─────────── */
export const NPC_JOINTS = [
  ['Root', null, [0, 0, 0], null],
  ['Pelvis', 'Root', [0, 0.955, 0], null],
  ['Spine', 'Pelvis', [0, 0.135, 0], null],
  ['Chest', 'Spine', [0, 0.17, 0.005], null],
  ['Neck', 'Chest', [0, 0.325, 0], null],
  ['Head', 'Neck', [0, 0.07, 0.007], null],
  ['L_Shoulder', 'Chest', [0.115, 0.295, -0.005], null],
  ['L_UpperArm', 'L_Shoulder', [0.10, -0.055, 0.005], [-0.05, 0, 0.12]],
  ['L_Forearm', 'L_UpperArm', [0, -0.30, 0], [-0.24, 0, 0.05]],
  ['L_Hand', 'L_Forearm', [0, -0.275, 0], null],
  ['R_Shoulder', 'Chest', [-0.115, 0.295, -0.005], null],
  ['R_UpperArm', 'R_Shoulder', [-0.10, -0.055, 0.005], [-0.05, 0, -0.12]],
  ['R_Forearm', 'R_UpperArm', [0, -0.30, 0], [-0.24, 0, -0.05]],
  ['R_Hand', 'R_Forearm', [0, -0.275, 0], null],
  ['L_Thigh', 'Pelvis', [0.105, -0.015, 0], null],
  ['L_Shin', 'L_Thigh', [0, -0.44, 0], null],
  ['L_Foot', 'L_Shin', [0, -0.385, 0], null],
  ['R_Thigh', 'R_Thigh_placeholder', [0, 0, 0], null], // replaced below
  ['R_Shin', 'R_Thigh', [0, -0.44, 0], null],
  ['R_Foot', 'R_Shin', [0, -0.385, 0], null],
  ['Cape_0', 'Chest', [0, 0.27, -0.165], [0.035, 0, 0]],
  ['Cape_1', 'Cape_0', [0, -0.34, 0], [0.02, 0, 0]],
  ['Cape_2', 'Cape_1', [0, -0.34, 0], [0, 0, 0]]
];
NPC_JOINTS[17] = ['R_Thigh', 'Pelvis', [-0.105, -0.015, 0], null];

export function buildNpcRig(rootName) {
  const nodes = {}, restEuler = {};
  const root = new THREE.Group();
  root.name = rootName || 'TownV4_NPC';
  for (let i = 0; i < NPC_JOINTS.length; i++) {
    const d = NPC_JOINTS[i];
    const b = new THREE.Bone();
    b.name = d[0];
    b.position.set(d[2][0], d[2][1], d[2][2]);
    if (d[3]) b.rotation.set(d[3][0], d[3][1], d[3][2]);
    nodes[d[0]] = b;
    restEuler[d[0]] = d[3] ? d[3].slice() : [0, 0, 0];
    if (d[1]) nodes[d[1]].add(b); else root.add(b);
  }
  root.updateMatrixWorld(true);
  const JW = {};
  for (let i = 0; i < NPC_JOINTS.length; i++) {
    const v = new THREE.Vector3();
    nodes[NPC_JOINTS[i][0]].getWorldPosition(v);
    JW[NPC_JOINTS[i][0]] = v;
  }
  return { root, nodes, restEuler, JW, rootName: root.name };
}

/* ─────────── NPC 머티리얼 키트 (코어 PBR 캐시 + 얼굴/발광 소재) ─────────── */
let _npcMats = null;
function npcMats() {
  if (_npcMats) return _npcMats;
  const m = {
    skin: getTownMaterial('skin', { name: 'npc', env: 0.22, ns: 0.8 }),
    skinTan: getTownMaterial('skin', { name: 'npcTan', env: 0.22, ns: 0.85, color: 0xdcb89c }),
    skinCool: getTownMaterial('skin', { name: 'npcCool', env: 0.22, ns: 0.8, color: 0xf0d8cc }),
    hair: getTownMaterial('hair', { name: 'npc', env: 0.24, ns: 1.0 }),
    hairDS: getTownMaterial('hair', { name: 'npcDS', env: 0.24, ns: 1.0, side: THREE.DoubleSide }),
    hairGrey: getTownMaterial('hairGrey', { name: 'npc', env: 0.24, ns: 1.0 }),
    hairGreyDS: getTownMaterial('hairGrey', { name: 'npcDS', env: 0.24, ns: 1.0, side: THREE.DoubleSide }),
    leather: getTownMaterial('leather', { name: 'npc', env: 0.28, ns: 1.0 }),
    leatherDark: getTownMaterial('leather', { name: 'npcDark', env: 0.24, ns: 1.0, color: 0x8a8078 }),
    iron: getTownMaterial('iron', { name: 'npc', env: 0.85, ns: 1.1 }),
    ironDark: getTownMaterial('iron', { name: 'npcDark', env: 0.6, ns: 1.0, color: 0x70747a }),
    steel: getTownMaterial('iron', { name: 'npcSteel', env: 1.15, ns: 0.75, color: 0xd0d8e4 }),
    brass: getTownMaterial('brass', { name: 'npc', env: 1.15, ns: 1.0 }),
    oak: getTownMaterial('oak', { name: 'npc', env: 0.26, ns: 1.0 }),
    clothIvory: getTownMaterial('clothIvory', { name: 'npcDS', env: 0.32, ns: 1.0, side: THREE.DoubleSide }),
    clothCrimson: getTownMaterial('clothCrimson', { name: 'npcDS', env: 0.18, ns: 1.0, side: THREE.DoubleSide }),
    clothBlack: getTownMaterial('clothBlack', { name: 'npcDS', env: 0.14, ns: 1.0, side: THREE.DoubleSide, color: 0xb9c2d8 }),
    skinFair: getTownMaterial('skin', { name: 'npcFair', env: 0.22, ns: 0.8, color: 0xf6d2bc }),
    skinBran: getTownMaterial('skin', { name: 'npcBran', env: 0.22, ns: 0.85, color: 0xe6c0a2 }),
    skinKorv: getTownMaterial('skin', { name: 'npcKorv', env: 0.22, ns: 0.85, color: 0xdcc0a6 }),
    linen: getTownMaterial('linen', { name: 'npc', env: 0.15, ns: 1.0 }),
    linenDS: getTownMaterial('linen', { name: 'npcDS', env: 0.15, ns: 1.0, side: THREE.DoubleSide }),
    fur: getTownMaterial('fur', { name: 'npc', env: 0.2, ns: 1.15 }),
    rune: getTownMaterial('rune', { name: 'npc', env: 0.5, emissiveBoost: 2.0 }),
    eyeWhite: new THREE.MeshStandardMaterial({ name: 'npc_eyeWhite', color: 0xcfc6b6, roughness: 0.5, metalness: 0.0 }),
    eyeDark: new THREE.MeshStandardMaterial({ name: 'npc_eyeDark', color: 0x1a120e, roughness: 0.25, metalness: 0.0 }),
    eyeBrown: new THREE.MeshStandardMaterial({ name: 'npc_eyeBrown', color: 0x4a2c14, roughness: 0.22, metalness: 0.0 }),
    lip: new THREE.MeshStandardMaterial({ name: 'npc_lip', color: 0xa8544e, roughness: 0.5, metalness: 0.0 }),
    browDark: new THREE.MeshStandardMaterial({ name: 'npc_brow', color: 0x1c120c, roughness: 0.8, metalness: 0.0 }),
    gemPink: new THREE.MeshStandardMaterial({ name: 'npc_gemPink', color: 0xffb4cc, emissive: 0xff5a92, emissiveIntensity: 1.9, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.94 }),
    haloGold: new THREE.MeshBasicMaterial({ name: 'npc_haloGold', color: 0xffd27a, toneMapped: false })
  };
  // _npcMats 는 모듈 공유 캐시(4 NPC가 같은 얼굴/발광 재질을 공유)이므로 인스턴스 소유(ownMaterial)로 표시하지 않는다.
  // 표시하면 NPC 하나가 dispose 될 때마다 같은 재질이 다시 해제되어 중복 dispose가 난다. PBR 캐시처럼 앱 수명 동안 유지.
  _npcMats = m;
  return m;
}

/* ─────────── build helpers ─────────── */
function makeKit(rig) {
  const parts = [];
  const JW = rig.JW;
  function add(node, mat, geo, name) { parts.push({ node, mat, geo, name: name || mat }); return geo; }
  function addW(node, mat, geo, name) {
    const w = JW[node];
    if (w) geo.translate(-w.x, -w.y, -w.z);
    return add(node, mat, geo, name);
  }
  function addL(nodeL, nodeR, mat, geo, name) {   // left local geo → left + mirrored right
    add(nodeL, mat, geo.clone(), name);
    add(nodeR, mat, mirrorGeoX(geo), name);
    return geo;
  }
  function addLW(nodeL, nodeR, mat, geo, name) {  // world-rest geo → nodeL + mirrored nodeR
    const wl = JW[nodeL], wr = JW[nodeR];
    const gl = geo.clone(); gl.translate(-wl.x, -wl.y, -wl.z);
    const gr = mirrorGeoX(geo); gr.translate(-wr.x, -wr.y, -wr.z);
    add(nodeL, mat, gl, name); add(nodeR, mat, gr, name);
    return geo;
  }
  return { parts, add, addW, addL, addLW, JW };
}

function assembleNpc(rig, parts, materials, rootName) {
  const groups = new Map();
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p.geo) continue;
    const k = p.node + '|' + p.mat;
    let g = groups.get(k);
    if (!g) { g = { node: p.node, mat: p.mat, geos: [], names: [] }; groups.set(k, g); }
    g.geos.push(p.geo); g.names.push(p.name);
  }
  const stats = { tris: 0, verts: 0, meshes: 0, byNode: {}, byMat: {} };
  for (const g of groups.values()) {
    const node = rig.nodes[g.node];
    if (!node) throw new Error('NPC missing node ' + g.node);
    let geo;
    if (g.geos.length === 1) {
      geo = g.geos[0];
      if (!geo.attributes.normal) geo.computeVertexNormals();
      if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
      if (!geo.index) { const n = geo.attributes.position.count; const idx = new Uint32Array(n); for (let q = 0; q < n; q++) idx[q] = q; geo.setIndex(new THREE.BufferAttribute(idx, 1)); }
    } else geo = mergeGeos(g.geos);
    const mat = materials[g.mat];
    if (!mat) throw new Error('NPC missing material ' + g.mat);
    const st = geoStats(geo);
    if (st.tris === 0) continue;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'M_' + g.node + '_' + g.mat;
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.parts = g.names; mesh.userData.ownMaterial = !!(mat.userData && mat.userData.ownMaterial);
    node.add(mesh);
    stats.tris += st.tris; stats.verts += st.verts; stats.meshes++;
    stats.byNode[g.node] = Math.round((stats.byNode[g.node] || 0) + st.tris);
    stats.byMat[g.mat] = Math.round((stats.byMat[g.mat] || 0) + st.tris);
  }
  stats.tris = Math.round(stats.tris);
  return stats;
}

/* head builder — skull+face; returns nothing (adds to kit)
   o: { w: face width scale, eyeMat, browMat, lipMat, browTilt, lips, ears } */
function addHead(K, o) {
  const w = o.w || 1;
  // skull loft (Head-local; Head joint world y=1.655)
  K.add('Head', 'skin' in o ? o.skin : 'skin', G_loft([
    { y: 0.010, rx: 0.044 * w, rz: 0.052, z: 0.032 },
    { y: 0.034, rx: 0.072 * w, rz: 0.080, z: 0.024 },
    { y: 0.074, rx: 0.090 * w, rz: 0.098, z: 0.015 },
    { y: 0.120, rx: 0.100 * w, rz: 0.108, z: 0.008 },
    { y: 0.165, rx: 0.100 * w, rz: 0.106, z: 0.004 },
    { y: 0.205, rx: 0.082 * w, rz: 0.090, z: 0.0 },
    { y: 0.232, rx: 0.040 * w, rz: 0.048, z: 0.0 }
  ], 14, { uTile: 1.5, vTile: 2.2, capTop: true, capBot: true, keepRes: true }), '머리');
  // ears
  if (o.ears !== false) {
    const ear = place(G_sphere(0.021, 8, 6, { keepRes: true }), 0.100 * w, 0.100, 0.010, 0, 0, 0, 0.42, 1.0, 0.72);
    K.addL('Head', 'Head', o.skin || 'skin', ear, '귀');
  }
  // eyes: whites + iris + lash line + brow
  const ex = 0.0375 * w;
  const white = place(G_sphere(0.0185, 10, 8, { keepRes: true }), ex, 0.118, 0.0900, 0, 0, 0, 1.08, 0.66, 0.55);
  K.addL('Head', 'Head', 'eyeWhite', white, '눈 흰자');
  K.addL('Head', 'Head', o.eyeMat || 'eyeDark', place(G_sphere(0.0112, 8, 6, { keepRes: true }), ex, 0.118, 0.1022, 0, 0, 0, 1.0, 1.0, 0.55), '홍채');
  K.addL('Head', 'Head', 'browDark', place(G_sphere(0.0048, 6, 5), ex - 0.002, 0.118, 0.1078), '눈동자 하이라이트');
  // upper lash line (eyelid) + brow
  const lash = G_taper([[ex - 0.021 * w, 0.1245, 0.0975], [ex, 0.1295, 0.1055], [ex + 0.021 * w, 0.1245, 0.0975]], function (t) { return 0.0034; }, { seg: 6, rad: 4 });
  K.addL('Head', 'Head', 'browDark', lash, '윗눈꺼풀 라인');
  const brow = G_box(0.042, 0.0062, 0.012, { tile: 0.2 }); brow.rotateZ((o.browTilt || -0.14)); place(brow, ex, 0.1465, 0.1030);
  K.addL('Head', 'Head', o.browMat || 'browDark', brow, '눈썹');
  // nose
  K.add('Head', o.skin || 'skin', G_taper([[0, 0.118, 0.098], [0, 0.092, 0.111], [0, 0.068, 0.124]], function (t) { return 0.008 + 0.013 * t; }, { seg: 8, rad: 6 }), '코');
  // lips (optional)
  if (o.lips !== false) {
    const lip = place(G_sphere(0.017, 8, 6), 0, 0.042, 0.0975, 0, 0, 0, 1.35, 0.46, 0.62);
    K.add('Head', o.lipMat || 'lip', lip, '입술');
  }
}

/* neck */
function addNeck(K, r0, r1) {
  K.add('Neck', 'skin', place(G_cyl(r0 || 0.046, r1 || 0.056, 0.115, 10, { tile: 0.3 }), 0, 0.030, 0), '목');
}

/* simple hand (local to Hand bone: wrist at origin, palm along -Y) */
function handGeo(w, thick, len, fist) {
  const g = [];
  const palm = G_roundBox(0.072 * w, len, 0.034 * thick, 0.016); palm.translate(0, -len / 2 - 0.008, 0); g.push(palm);
  if (fist) {
    const knuck = G_roundBox(0.070 * w, 0.052, 0.056 * thick, 0.02); knuck.translate(0, -len - 0.028, 0.006); g.push(knuck);
  } else {
    const fingers = G_roundBox(0.066 * w, 0.062, 0.026 * thick, 0.012); fingers.translate(0, -len - 0.028, 0.004); g.push(fingers);
  }
  const thumb = G_roundBox(0.024, 0.055, 0.026, 0.01); thumb.rotateZ(0.5); thumb.translate(-0.040 * w, -len * 0.52, 0.016); g.push(thumb);
  return mergeGeos(g);
}

/* ═══════════════════════════════════════════════════════════════
   ① ✨ 초코 여신 — Choco Goddess
   ═══════════════════════════════════════════════════════════════ */
export const CHOKO_SPEC = Object.freeze({
  id: 'npc_choco_goddess', name: '초코 여신', en: 'CHOCO GODDESS', rig: 'TownV4_ChocoGoddess',
  tag: '360° 방향 아틀라스 빌보드(6×6 · 36방향 · 곡면 아치) · 접지 그림자 · 금빛 오라 링 · 부유/숨쉬기(로드 전 절차 여신 폴백)',
  anims: ['idle (대기 호흡·머리카락/베일 흔들림·아우라)', 'bless (축복: 지팡이 들어올려 룬진 확산)']
});

export function createChocoGoddess(opts = {}) {
  const M = npcMats();
  const rig = buildNpcRig('TownV4_ChocoGoddess');
  const root = rig.root;
  const K = makeKit(rig);
  const parts = K.parts;
  setQuality({ seg: 0.46, patch: 0.44, rad: 0.46 });

  /* ── 얼굴·목 ── */
  addHead(K, { w: 0.93, eyeMat: 'eyeDark', browMat: 'browDark', lips: true, browTilt: -0.10 });
  addNeck(K, 0.040, 0.049);

  /* ── 몸 베이스 (피부) — 어깨·가슴 위·허리·등 ── */
  // Chest skin (upper torso)
  K.add('Chest', 'skin', G_loft([
    { y: -0.10, rx: 0.118, rz: 0.088 },
    { y: 0.00, rx: 0.130, rz: 0.096, z: 0.004 },
    { y: 0.10, rx: 0.146, rz: 0.104, z: 0.006 },
    { y: 0.22, rx: 0.150, rz: 0.096, z: 0.0 },
    { y: 0.30, rx: 0.100, rz: 0.076, z: -0.004 },
    { y: 0.335, rx: 0.052, rz: 0.050, z: -0.004 }
  ], 16, { uTile: 1.6, vTile: 1.8, keepRes: true }), '가슴 피부');
  // Spine midriff (bare waist)
  K.add('Spine', 'skin', G_loft([
    { y: -0.10, rx: 0.122, rz: 0.090 },
    { y: -0.03, rx: 0.110, rz: 0.083 },
    { y: 0.05, rx: 0.108, rz: 0.082 },
    { y: 0.15, rx: 0.124, rz: 0.091 }
  ], 16, { uTile: 1.5, vTile: 1.4, keepRes: true }), '허리 피부');
  // Pelvis hips
  K.add('Pelvis', 'skin', G_loft([
    { y: -0.13, rx: 0.140, rz: 0.102 },
    { y: -0.02, rx: 0.148, rz: 0.106 },
    { y: 0.08, rx: 0.128, rz: 0.094 }
  ], 16, { uTile: 1.6, vTile: 1.0, keepRes: true }), '골반 피부');
  // shoulders (skin caps at shoulder joints)
  const shCap = place(G_sphere(0.062, 10, 8), 0.128, 0.292, 0.0, 0, 0, 0, 1.0, 0.95, 1.0);
  K.addLW('L_Shoulder', 'R_Shoulder', 'skin', shCap, '어깨 피부');

  /* ── 금빛 흉갑 (brass) — 가슴 컵 2 + 언더바스트 띠 + 목걸이 깃 + 등판 + 어깨끈 ── */
  {
    const cup = G_sphere(0.076, 12, 8, { phiStart: 0, phiLen: TAU, thetaStart: 0, thetaLen: Math.PI * 0.58, keepRes: true });
    cup.scale(1.0, 0.94, 0.78);
    const cupL = place(cup.clone(), 0.068, 0.108, 0.070, 0.28, 0.20, 0.02);
    K.addL('Chest', 'Chest', 'brass', cupL, '금빛 흉갑 컵');
    // cup rim + center gem
    K.add('Chest', 'brass', place(G_torus(0.050, 0.010, 5, 14, Math.PI * 2), 0.068, 0.128, 0.116, 1.05, 0.2, 0), '흉갑 컵 테두리');
    K.add('Chest', 'gemPink', place(G_ico(0.024, 0), 0, 0.112, 0.114, 0, 0, 0, 1, 1, 0.6), '흉갑 중앙 보석');
    K.add('Chest', 'brass', place(G_torus(0.030, 0.007, 5, 14), 0, 0.112, 0.112), '보석 베젤');
    // underbust band
    K.add('Chest', 'brass', G_band({ a0: 0, a1: TAU, yTop: 0.052, yBot: -0.006, rxTop: 0.152, rxBot: 0.136, rzTop: 0.108, rzBot: 0.100, nu: 22, nv: 3, thick: 0.016, keepRes: true, uTile: 3, vTile: 0.4 }), '언더바스트 금띠');
    // gorget / collar
    K.add('Chest', 'brass', G_band({ a0: 0, a1: TAU, yTop: 0.326, yBot: 0.276, rxTop: 0.084, rxBot: 0.118, rzTop: 0.068, rzBot: 0.086, nu: 20, nv: 3, thick: 0.016, keepRes: true, uTile: 3, vTile: 0.3 }), '금빛 목걸이 깃');
    K.add('Chest', 'gemPink', place(G_ico(0.024, 0), 0, 0.296, 0.086, 0, 0, 0, 1, 1.2, 0.6), '깃 보석');
    // V straps from collar to bust band
    K.addL('Chest', 'Chest', 'brass', G_taper([[0.034, 0.300, 0.080], [0.050, 0.230, 0.100], [0.072, 0.150, 0.112], [0.070, 0.060, 0.112]], function (t) { return 0.011 - 0.003 * t; }, { seg: 10, rad: 6 }), '흉갑 V 끈');
    // back plate band
    K.add('Chest', 'brass', G_band({ a0: Math.PI * 0.62, a1: Math.PI * 1.38, yTop: 0.255, yBot: 0.020, rxTop: 0.140, rxBot: 0.128, rzTop: 0.094, rzBot: 0.094, nu: 12, nv: 4, thick: 0.014, keepRes: true, uTile: 2, vTile: 0.8, flip: false }), '등판 금갑');
    // waist chain connecting bust to girdle
    K.add('Spine', 'brass', G_band({ a0: 0, a1: TAU, yTop: 0.10, yBot: 0.060, rxTop: 0.112, rxBot: 0.110, rzTop: 0.085, rzBot: 0.084, nu: 20, nv: 2, thick: 0.010, keepRes: true }), '허리 금사슬 1');
    K.add('Spine', 'brass', G_band({ a0: 0, a1: TAU, yTop: 0.00, yBot: -0.035, rxTop: 0.112, rxBot: 0.115, rzTop: 0.085, rzBot: 0.086, nu: 20, nv: 2, thick: 0.010, keepRes: true }), '허리 금사슬 2');
    // navel gem
    K.add('Spine', 'gemPink', place(G_ico(0.012, 0), 0, 0.032, 0.086), '배꼽 보석');
  }

  /* ── 골반 금 장식 (V자 힙 벨트 + 보석 + 처지는 사슬) ── */
  {
    K.add('Pelvis', 'brass', G_band({
      a0: 0, a1: TAU, yTopFn: function (a) { return 0.105 - 0.085 * Math.pow(Math.max(0, Math.cos(a)), 2.2); },
      yBotFn: function (a) { return 0.02 - 0.115 * Math.pow(Math.max(0, Math.cos(a)), 2.0); },
      rxTop: 0.134, rxBot: 0.146, rzTop: 0.099, rzBot: 0.106, nu: 24, nv: 4, thick: 0.018, keepRes: true, uTile: 3, vTile: 0.5
    }), 'V자 힙 벨트');
    K.add('Pelvis', 'gemPink', place(G_ico(0.032, 0), 0, -0.012, 0.116, 0, 0, 0, 1, 1.25, 0.55), '힙 벨트 중앙 보석');
    K.add('Pelvis', 'brass', place(G_torus(0.040, 0.008, 5, 16), 0, -0.012, 0.112, 0.25), '힙 벨트 보석 베젤');
    // hip chains (left/right)
    const chain = G_taper([[0.082, 0.012, 0.108], [0.104, -0.07, 0.108], [0.128, -0.15, 0.088], [0.142, -0.20, 0.070]], function (t) { return 0.0075 - 0.002 * t; }, { seg: 10, rad: 5 });
    K.addL('Pelvis', 'Pelvis', 'brass', chain, '힙 사슬');
    const drop = place(G_ico(0.016, 0), 0.145, -0.205, 0.066, 0, 0, 0, 0.8, 1.5, 0.8);
    K.addL('Pelvis', 'Pelvis', 'brass', drop, '사슬 방울');
  }

  /* ── 여신 드레스 (clothIvory, DoubleSide): 긴 트레인 스커트 + 속 스커트 ── */
  {
    // outer skirt: open at front (a from 0.24 → TAU-0.24), hem lower at back
    const SK = 28, SV = 12;
    const fn = function (u, v) {
      const a = lerp(0.24, TAU - 0.24, u);
      const back = 0.5 - 0.5 * Math.cos(a);                 // 0 front → 1 back
      const L = 0.80 + 0.20 * back;                          // longer train at back
      const y = 0.055 - v * L;
      const fl = Math.pow(v, 1.12);
      const rx = 0.150 + 0.25 * fl + 0.022 * v * Math.sin(a * 7 + v * 5.2) + 0.03 * v * (0.4 + 0.6 * back);
      const rz = 0.110 + 0.25 * fl + 0.022 * v * Math.sin(a * 7 + v * 5.2 + 1.1) + 0.04 * v * back;
      return [Math.sin(a) * rx, y, Math.cos(a) * rz];
    };
    K.add('Pelvis', 'clothIvory', G_sheet(fn, SK, SV, { uTile: 3.0, vTile: 2.6, keepRes: false }), '여신 드레스 트레인 스커트');
    // hem gold border tube along bottom edge
    const hem = [];
    for (let i = 0; i <= 20; i++) { const p = fn(i / 20, 1); hem.push([p[0] * 1.005, p[1] + 0.01, p[2] * 1.005]); }
    K.add('Pelvis', 'brass', G_tube(hem, 0.011, { seg: 40, rad: 5, tile: 0.5, uTile: 10 }), '드레스 밑단 금테');
    // inner front slit layer (shorter, between legs to knees)
    const fn2 = function (u, v) {
      const a = lerp(0.10, TAU - 0.10, u);
      const y = 0.05 - v * 0.50;
      const fl = Math.pow(v, 1.1);
      const rx = 0.146 + 0.085 * fl + 0.012 * v * Math.sin(a * 9 + v * 4);
      const rz = 0.108 + 0.085 * fl + 0.012 * v * Math.sin(a * 9 + v * 4 + 1);
      return [Math.sin(a) * rx, y, Math.cos(a) * rz];
    };
    K.add('Pelvis', 'clothIvory', G_sheet(fn2, 20, 7, { uTile: 2.2, vTile: 1.6 }), '드레스 속 스커트');
  }

  /* ── 뒷베일 (Cape_0..2 본에 붙어 흔들림) ── */
  {
    // Cape_0 local: y 0.02 → -0.34 ; Cape_1: -0.34 → -0.68 ; Cape_2: -0.68 → -1.0
    function veilSeg(seg, yTop, yBot, wTop, wBot, zTop, zBot) {
      const fn = function (u, v) {
        const wv = lerp(wTop, wBot, v);
        const x = (u - 0.5) * wv;
        const y = lerp(yTop, yBot, v);
        const z = lerp(zTop, zBot, v) - 0.030 * Math.sin(v * Math.PI) * (0.5 + 0.5 * Math.sin(u * 7 + v * 3));
        return [x, y, z];
      };
      K.add(seg, 'clothIvory', G_sheet(fn, 10, 5, { uTile: 1.6, vTile: 1.3 }), '뒷베일 ' + seg);
    }
    veilSeg('Cape_0', 0.03, -0.34, 0.34, 0.44, 0.0, -0.05);
    veilSeg('Cape_1', 0.0, -0.34, 0.44, 0.56, -0.05, -0.10);
    veilSeg('Cape_2', 0.0, -0.34, 0.56, 0.64, -0.10, -0.14);
    // shoulder ribbons (sheer sashes) on upper arms
    const rib = G_sheet(function (u, v) { return [(u - 0.5) * 0.10, -0.02 - v * 0.52, -0.05 - 0.08 * v - 0.03 * Math.sin(v * 4 + u * 4)]; }, 3, 8, { uTile: 0.5, vTile: 1.4 });
    K.addL('L_UpperArm', 'R_UpperArm', 'clothIvory', rib, '소매 리본');
  }

  /* ── 팔 (피부 + 금 팔찌/팔보호대) ── */
  {
    const ua = G_loft([{ y: 0.030, rx: 0.049, rz: 0.051 }, { y: -0.06, rx: 0.048, rz: 0.050 }, { y: -0.20, rx: 0.041, rz: 0.043 }, { y: -0.295, rx: 0.038, rz: 0.040 }], 12, { uTile: 1.2, vTile: 1.8 });
    K.addL('L_UpperArm', 'R_UpperArm', 'skin', ua, '상완 피부');
    // gold armlet
    const armlet = G_torus(0.045, 0.009, 5, 14); armlet.rotateX(Math.PI / 2); armlet.translate(0, -0.125, 0);
    const armlet2 = G_torus(0.043, 0.007, 5, 14); armlet2.rotateX(Math.PI / 2); armlet2.translate(0, -0.150, 0);
    K.addL('L_UpperArm', 'R_UpperArm', 'brass', armlet, '금 팔찌');
    K.addL('L_UpperArm', 'R_UpperArm', 'brass', armlet2, '금 팔찌 2');
    // forearm: skin upper + gold vambrace
    const fa = G_loft([{ y: 0.015, rx: 0.039, rz: 0.041 }, { y: -0.10, rx: 0.036, rz: 0.038 }], 10, { uTile: 1.0, vTile: 0.8 });
    K.addL('L_Forearm', 'R_Forearm', 'skin', fa, '전완 피부');
    const vb = G_loft([{ y: -0.095, rx: 0.045, rz: 0.047 }, { y: -0.14, rx: 0.043, rz: 0.045 }, { y: -0.22, rx: 0.038, rz: 0.040 }, { y: -0.272, rx: 0.036, rz: 0.038 }], 12, { uTile: 1.4, vTile: 1.2 });
    K.addL('L_Forearm', 'R_Forearm', 'brass', vb, '금 팔보호대');
    const vbRim = G_torus(0.045, 0.007, 5, 14); vbRim.rotateX(Math.PI / 2); vbRim.translate(0, -0.098, 0);
    K.addL('L_Forearm', 'R_Forearm', 'brass', vbRim, '팔보호대 테두리');
    const vbRim2 = G_torus(0.037, 0.006, 5, 14); vbRim2.rotateX(Math.PI / 2); vbRim2.translate(0, -0.270, 0);
    K.addL('L_Forearm', 'R_Forearm', 'brass', vbRim2, '팔보호대 끝 테두리');
    // hands (skin)
    const hd = handGeo(0.92, 0.85, 0.085, false);
    K.addL('L_Hand', 'R_Hand', 'skin', hd, '손');
    const brac = G_torus(0.036, 0.006, 5, 12); brac.rotateX(Math.PI / 2); brac.translate(0, 0.0, 0.0);
    K.addL('L_Hand', 'R_Hand', 'brass', brac, '손목 금테');
  }

  /* ── 다리 (피부 허벅지 + 금 그리브/샌들 부츠) ── */
  {
    const thigh = G_loft([{ y: 0.02, rx: 0.082, rz: 0.086 }, { y: -0.12, rx: 0.076, rz: 0.080 }, { y: -0.30, rx: 0.062, rz: 0.066 }, { y: -0.43, rx: 0.050, rz: 0.053 }], 14, { uTile: 1.5, vTile: 2.2, keepRes: true });
    K.addL('L_Thigh', 'R_Thigh', 'skin', thigh, '허벅지 피부');
    // gold thigh band (left only, asymmetric right-left garter) -> both simpler
    const thBand = G_torus(0.064, 0.008, 5, 16); thBand.rotateX(Math.PI / 2); thBand.translate(0, -0.28, 0);
    K.addL('L_Thigh', 'R_Thigh', 'brass', thBand, '허벅지 금띠');
    // greave + knee cop
    const shin = G_loft([{ y: 0.03, rx: 0.058, rz: 0.062 }, { y: -0.06, rx: 0.060, rz: 0.066 }, { y: -0.18, rx: 0.050, rz: 0.054 }, { y: -0.32, rx: 0.042, rz: 0.045 }, { y: -0.385, rx: 0.040, rz: 0.043 }], 14, { uTile: 1.4, vTile: 1.8, keepRes: true });
    K.addL('L_Shin', 'R_Shin', 'brass', shin, '금 그리브');
    const knee = place(G_sphere(0.058, 10, 8), 0, 0.020, 0.034, 0, 0, 0, 0.95, 0.95, 0.8);
    K.addL('L_Shin', 'R_Shin', 'brass', knee, '금 무릎 갑옷');
    const kRim = G_torus(0.060, 0.008, 5, 16); kRim.rotateX(Math.PI / 2 - 0.25); kRim.translate(0, 0.01, 0.01);
    K.addL('L_Shin', 'R_Shin', 'brass', kRim, '무릎 갑옷 테두리');
    // gold sandal boot
    const boot = G_loft([
      { y: -0.02, rx: 0.046, rz: 0.062, z: 0.015 }, { y: -0.055, rx: 0.048, rz: 0.085, z: 0.032 },
      { y: -0.085, rx: 0.046, rz: 0.112, z: 0.052 }, { y: -0.112, rx: 0.040, rz: 0.110, z: 0.052 }
    ], 12, { uTile: 1.2, vTile: 0.8, capTop: true, capBot: true, keepRes: true });
    K.addL('L_Foot', 'R_Foot', 'brass', boot, '금 샌들 부츠');
    const toe = place(G_sphere(0.036, 8, 6), 0, -0.088, 0.148, 0, 0, 0, 0.95, 0.72, 1.15);
    K.addL('L_Foot', 'R_Foot', 'brass', toe, '부츠 앞코');
    const ank = G_torus(0.046, 0.008, 5, 14); ank.rotateX(Math.PI / 2); ank.translate(0, -0.018, 0.012);
    K.addL('L_Foot', 'R_Foot', 'brass', ank, '발목 금테');
  }

  /* ── 머리카락 (짙은 초콜릿 브라운) ── */
  {
    // crown cap
    const cap = G_sphere(0.108, 16, 10, { thetaLen: Math.PI * 0.44, keepRes: true });
    cap.scale(1.02, 1.16, 1.12); place(cap, 0, 0.152, 0.004);
    K.add('Head', 'hair', cap, '머리 윗덮개');
    // back/side hair mass wrapping head, open at face
    const bm = G_band({ a0: 1.00, a1: TAU - 1.00, yTop: 0.225, yBotFn: function (a) { return -0.02 - 0.05 * Math.pow(Math.sin(Math.min(Math.PI, Math.abs(a - Math.PI))), 0.8); }, rxTop: 0.104, rxBot: 0.120, rzTop: 0.106, rzBot: 0.122, nu: 18, nv: 5, thick: 0.030, keepRes: true, uTile: 3, vTile: 1.6 });
    K.add('Head', 'hair', bm, '옆·뒷머리 덩어리');
    // long back hair sheet down to mid-back (Head-local)
    const bh = G_sheet(function (u, v) {
      const w = lerp(0.22, 0.34, Math.pow(v, 0.7));
      const x = (u - 0.5) * w + 0.015 * Math.sin(v * 6 + u * 5);
      const y = 0.0 - v * 0.50;
      const z = -0.098 - 0.06 * v - 0.03 * Math.sin(v * Math.PI) + 0.022 * Math.sin(u * 14 + v * 7);
      return [x, y, z];
    }, 12, 9, { uTile: 2.2, vTile: 2.4 });
    K.add('Head', 'hairDS', bh, '긴 뒷머리');
    // side locks (front, waving)
    const lock = G_taper([[0.086, 0.175, 0.045], [0.100, 0.11, 0.068], [0.104, 0.00, 0.078], [0.094, -0.13, 0.070], [0.080, -0.26, 0.052]], function (t) { return 0.021 - 0.014 * t; }, { seg: 12, rad: 6 });
    K.addL('Head', 'Head', 'hair', lock, '앞머리 옆 가닥');
    const lock2 = G_taper([[0.060, 0.205, 0.085], [0.082, 0.165, 0.100], [0.092, 0.12, 0.090]], function (t) { return 0.014 - 0.008 * t; }, { seg: 8, rad: 5 });
    K.addL('Head', 'Head', 'hair', lock2, '가르마 옆머리');
    const bang = G_taper([[0.012, 0.215, 0.095], [0.048, 0.19, 0.108], [0.080, 0.155, 0.096]], function (t) { return 0.012 - 0.006 * t; }, { seg: 8, rad: 5 });
    K.addL('Head', 'Head', 'hair', bang, '앞머리');
    const lock3 = G_taper([[0.092, 0.19, 0.010], [0.112, 0.10, 0.020], [0.118, -0.02, 0.010], [0.104, -0.18, -0.01], [0.092, -0.32, -0.03]], function (t) { return 0.026 - 0.018 * t; }, { seg: 12, rad: 6 });
    K.addL('Head', 'Head', 'hair', lock3, '옆 긴 가닥');
    // crown braid/tiara band
    const diadem = G_torus(0.104, 0.0075, 5, 18, Math.PI * 1.05); diadem.rotateX(Math.PI / 2); diadem.rotateY(Math.PI * 1.475); diadem.translate(0, 0.196, 0.005);
    K.add('Head', 'brass', diadem, '금 머리띠 (디아뎀)');
    K.add('Head', 'gemPink', place(G_ico(0.019, 0), 0, 0.202, 0.112, 0, 0, 0, 0.85, 1.25, 0.55), '이마 보석');
    K.add('Head', 'brass', place(G_torus(0.024, 0.006, 5, 12), 0, 0.202, 0.108), '이마 보석 베젤');
    // earrings
    const earring = place(G_torus(0.016, 0.004, 4, 10), 0.102, 0.066, 0.014, 0, Math.PI / 2, 0);
    K.addL('Head', 'Head', 'brass', earring, '귀걸이');
  }

  /* ── 금 지팡이 (world-rest 배치 → R_Hand 로컬로 역변환) ── */
  resetQuality();
  const grip = new THREE.Vector3();
  rig.nodes.R_Hand.getWorldPosition(grip);
  const SX = grip.x - 0.035, SZ = grip.z + 0.055;
  const staffA = new PartAssembler(M);
  {
    // shaft (ivory-gold): use brass
    staffA.add('brass', place(G_cyl(0.019, 0.027, 1.86, 10, { tile: 0.7, keepRes: true }), SX, 0.99, SZ), '지팡이 자루');
    staffA.add('brass', place(G_cyl(0.030, 0.012, 0.14, 8, { tile: 0.5 }), SX, 0.10, SZ), '지팡이 바닥 촉');
    for (const yy of [0.34, 0.98, 1.58, 1.86]) staffA.add('brass', place(G_torus(0.030, 0.008, 5, 14), SX, yy, SZ, Math.PI / 2), '지팡이 금테');
    // head scrolls (flame-like gold swirls flanking the crystal)
    const swirl = function (sgn) {
      return G_taper([[SX + sgn * 0.012, 1.90, SZ], [SX + sgn * 0.085, 1.96, SZ], [SX + sgn * 0.135, 2.08, SZ], [SX + sgn * 0.105, 2.21, SZ], [SX + sgn * 0.030, 2.26, SZ], [SX + sgn * 0.005, 2.20, SZ]], function (t) { return 0.022 - 0.012 * t; }, { seg: 16, rad: 6, keepRes: true });
    };
    staffA.add('brass', swirl(1), '지팡이 머리 소용돌이 R');
    staffA.add('brass', swirl(-1), '지팡이 머리 소용돌이 L');
    staffA.add('brass', G_taper([[SX, 1.92, SZ], [SX + 0.02, 2.10, SZ], [SX, 2.32, SZ], [SX - 0.05, 2.42, SZ], [SX - 0.09, 2.36, SZ]], function (t) { return 0.02 - 0.013 * t; }, { seg: 14, rad: 6, keepRes: true }), '지팡이 머리 상단 불꽃');
    staffA.add('brass', place(G_torus(0.075, 0.012, 6, 20), SX, 2.085, SZ), '지팡이 수정 고리');
    staffA.add('brass', place(G_torus(0.052, 0.007, 5, 18), SX, 2.085, SZ + 0.01), '지팡이 수정 내고리');
    // 3 small rays
    for (let k = 0; k < 3; k++) {
      const a = 0.5 + k * 0.85;
      staffA.add('brass', place(G_sphere(0.016, 6, 5), SX + Math.cos(a) * 0.11, 2.085 + Math.sin(a) * 0.11, SZ, 0, 0, 0, 1, 1.8, 0.8), '지팡이 광선');
    }
    // crystal (pink) + inner glow core
    staffA.add('gemPink', place(G_ico(0.058, 0), SX, 2.085, SZ, 0, 0, 0, 0.78, 1.55, 0.78), '지팡이 수정');
  }
  // bake staff meshes into R_Hand local frame
  const invHand = new THREE.Matrix4().copy(rig.nodes.R_Hand.matrixWorld).invert();
  const staffTmp = new THREE.Group(); staffTmp.name = '_staffTmp';
  staffA.build(staffTmp, { prefix: 'ChocoStaff' });
  for (let i = staffTmp.children.length - 1; i >= 0; i--) {
    const m = staffTmp.children[i];
    m.geometry.applyMatrix4(invHand);
    m.name = m.name + '_baked';
    rig.nodes.R_Hand.add(m);
  }

  /* ── 파츠 병합 → 본에 부착 ── */
  const MC = Object.assign({}, M, { skin: M.skinFair });
  const stats = assembleNpc(rig, parts, MC, rig.rootName);
  parts.length = 0;

  /* ── 애니메이션 전용 오브젝트: 태양 고리(할로), 아우라, 모트 파티클, 축복 빛기둥 ── */
  const fx = {};
  {
    // halo (Head child) — brass sun ring behind head
    const halo = new THREE.Group(); halo.name = 'Choco_Halo'; halo.position.set(0, 0.175, -0.115); rig.nodes.Head.add(halo);
    const hMats = { brass: M.brass, haloGold: M.haloGold, gemPink: M.gemPink };
    const HA = new PartAssembler(hMats);
    HA.add('brass', G_torus(0.185, 0.011, 6, 30), '태양 고리 주환');
    HA.add('brass', G_torus(0.135, 0.006, 5, 24), '태양 고리 내환');
    HA.add('haloGold', G_torus(0.214, 0.0045, 4, 30), '태양 고리 외광');
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * TAU, long = (i % 2 === 0);
      const r0 = 0.205, r1 = r0 + (long ? 0.115 : 0.060);
      HA.add('brass', G_taper([[Math.cos(a) * r0, Math.sin(a) * r0, 0], [Math.cos(a) * (r0 + 0.04), Math.sin(a) * (r0 + 0.04), 0], [Math.cos(a) * r1, Math.sin(a) * r1, 0]], function (t) { return (long ? 0.012 : 0.008) * (1 - 0.85 * t); }, { seg: 6, rad: 5 }), '태양 광선');
      if (long) HA.add('gemPink', place(G_ico(0.013, 0), Math.cos(a) * (r1 + 0.018), Math.sin(a) * (r1 + 0.018), 0, 0, 0, 0, 1, 1, 0.6), '광선 끝 보석');
    }
    // upward flame finial on halo top
    HA.add('brass', G_taper([[0, 0.20, 0], [0.02, 0.27, 0], [0, 0.36, 0], [-0.03, 0.30, 0]], function (t) { return 0.014 * (1 - 0.8 * t); }, { seg: 8, rad: 5 }), '태양 고리 화염 장식');
    HA.build(halo, { prefix: 'ChocoHalo' });
    for (const c of halo.children) { c.castShadow = false; }
    const haloGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: ownedCanvasTexture(radialGlowCanvas(128, [[0, 'rgba(255,246,220,0.95)'], [0.3, 'rgba(255,196,130,0.55)'], [0.68, 'rgba(255,120,150,0.16)'], [1, 'rgba(255,90,120,0)']])), color: 0xffd9a0, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    haloGlow.position.set(0, 0, -0.02); haloGlow.scale.set(1.05, 1.05, 1); haloGlow.name = 'Choco_HaloGlow'; halo.add(haloGlow);
    fx.halo = halo; fx.haloGlow = haloGlow;

    // staff crystal glow (child of R_Hand at baked local point)
    const crystalWorld = new THREE.Vector3(SX, 2.085, SZ);
    rig.nodes.R_Hand.updateWorldMatrix(true, false);
    const crystalLocal = crystalWorld.clone().applyMatrix4(invHand);
    const staffGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: ownedCanvasTexture(radialGlowCanvas(128, [[0, 'rgba(255,240,248,1)'], [0.28, 'rgba(255,150,190,0.7)'], [0.62, 'rgba(255,90,140,0.22)'], [1, 'rgba(255,60,120,0)']])), color: 0xffc0d8, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    staffGlow.position.copy(crystalLocal); staffGlow.scale.set(0.62, 0.62, 1); staffGlow.name = 'Choco_StaffGlow';
    rig.nodes.R_Hand.add(staffGlow);
    fx.staffGlow = staffGlow;

    // ground rune ring (root child, at feet)
    const ringG = new THREE.Group(); ringG.name = 'Choco_AuraGround'; root.add(ringG);
    const ringR = (function () {
      const g = new THREE.RingGeometry(0.40, 0.74, 48, 1);
      const p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); const r = Math.hypot(x, y), a = Math.atan2(y, x); uv.setXY(i, (a / TAU + 0.5) * 3.0, 0.31 + clamp((r - 0.40) / 0.34, 0, 1) * 0.38); }
      g.rotateX(-Math.PI / 2); return g;
    })();
    const ringMesh = new THREE.Mesh(ringR, M.rune); ringMesh.position.y = 0.022; ringMesh.name = 'Choco_AuraRuneRing'; ringMesh.receiveShadow = false; ringG.add(ringMesh);
    const thinMat = new THREE.MeshBasicMaterial({ color: 0xffd692, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    thinMat.userData.ownMaterial = true;
    const ringThin = new THREE.Mesh(new THREE.RingGeometry(0.78, 0.80, 48), thinMat); ringThin.rotation.x = -Math.PI / 2; ringThin.position.y = 0.024; ringThin.name = 'Choco_AuraRingThin'; ringG.add(ringThin);
    const ringThin2 = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.355, 40), thinMat); ringThin2.rotation.x = -Math.PI / 2; ringThin2.position.y = 0.024; ringThin2.name = 'Choco_AuraRingThin2'; ringG.add(ringThin2);
    fx.auraGround = ringG; fx.ringMesh = ringMesh; fx.thinMat = thinMat; fx.ringThin = ringThin; fx.ringThin2 = ringThin2;

    // aura glow sprites around body
    const mkAura = function (color, x, y, z, sc, op) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: ownedCanvasTexture(radialGlowCanvas(128, [[0, 'rgba(255,244,226,0.9)'], [0.35, 'rgba(255,200,140,0.45)'], [0.7, 'rgba(255,140,170,0.14)'], [1, 'rgba(255,110,150,0)']])), color: color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      sp.position.set(x, y, z); sp.scale.set(sc, sc, 1); sp.name = 'Choco_AuraGlow'; root.add(sp); return sp;
    };
    fx.aura1 = mkAura(0xffd6a0, 0, 1.35, -0.34, 2.7, 0.20);
    fx.aura2 = mkAura(0xffb0c8, 0, 2.25, -0.18, 1.95, 0.16);
    fx.aura3 = mkAura(0xffe0b0, 0, 0.72, 0.0, 2.1, 0.12);

    // blessing beam (additive open cylinder)
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    beamMat.userData.ownMaterial = true;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 1.02, 4.4, 24, 1, true), beamMat);
    beam.position.y = 2.24; beam.name = 'Choco_BlessBeam'; beam.visible = false; root.add(beam);
    fx.beam = beam; fx.beamMat = beamMat;

    // golden motes (44 particles orbiting/rising around her) — deterministic by t
    const NM = 44;
    const pos = new Float32Array(NM * 3), col = new Float32Array(NM * 3), size = new Float32Array(NM), alpha = new Float32Array(NM);
    const md = [];
    for (let i = 0; i < NM; i++) md.push({ a: hash2(i, 1, 501) * TAU, r: 0.28 + hash2(i, 2, 503) * 0.55, y0: hash2(i, 3, 505) * 2.0, sp: 0.25 + hash2(i, 4, 507) * 0.5, ph: hash2(i, 5, 509) * TAU, sz: 0.06 + hash2(i, 6, 511) * 0.07 });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: ownedCanvasTexture(softSparkCanvas(64)) } },
      vertexShader: ['attribute float aSize; attribute float aAlpha; attribute vec3 aColor;', 'varying float vAlpha; varying vec3 vColor;', 'void main(){ vColor = aColor; vAlpha = aAlpha;', '  vec4 mv = modelViewMatrix * vec4(position, 1.0);', '  gl_PointSize = aSize * (300.0 / max(0.1, -mv.z));', '  gl_Position = projectionMatrix * mv; }'].join('\n'),
      fragmentShader: ['uniform sampler2D uMap; varying float vAlpha; varying vec3 vColor;', 'void main(){ vec4 t = texture2D(uMap, gl_PointCoord); if (t.a < 0.01) discard;', '  gl_FragColor = vec4(vColor * t.rgb * t.a * vAlpha, t.a * vAlpha); }'].join('\n'),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    });
    mat.userData.ownMaterial = true;
    const motes = new THREE.Points(geo, mat); motes.frustumCulled = false; motes.name = 'Choco_AuraMotes'; root.add(motes);
    fx.motes = { points: motes, geo, md, NM };
  }

  /* ── 포즈/애니메이션 ── */
  const B = rig.nodes, RE = rig.restEuler;
  const rootRef = root;
  const qTmp = new THREE.Quaternion(), qTmp2 = new THREE.Quaternion(), eTmp = new THREE.Euler();
  function resetPose() {
    for (let i = 0; i < NPC_JOINTS.length; i++) { const n = NPC_JOINTS[i][0]; const e = RE[n]; B[n].rotation.set(e[0], e[1], e[2]); }
    B.Pelvis.position.set(0, 0.955, 0);
  }
  function setRot(name, ex, ey, ez) { const e = RE[name]; B[name].rotation.set(e[0] + (ex || 0), e[1] + (ey || 0), e[2] + (ez || 0)); }
  // keep staff upright: set R_Hand world rotation ≈ rest world orientation × sway
  // (staff geometry is vertical in the REST world frame, so restoring rest world rotation keeps it vertical)
  const qHandRest = new THREE.Quaternion();
  rig.root.updateMatrixWorld(true);
  B.R_Hand.getWorldQuaternion(qHandRest);
  function holdStaffUpright(tx, tz, ty) {
    eTmp.set(tx || 0, ty || 0, tz || 0, 'XYZ'); qTmp.setFromEuler(eTmp); qTmp.premultiply(qHandRest);
    B.R_Forearm.getWorldQuaternion(qTmp2);
    B.R_Hand.quaternion.copy(qTmp2.invert()).multiply(qTmp);
  }
  const state = { anim: 'idle', t0: 0, bless: 0 };

  function poseIdle(t) {
    resetPose();
    const w = TAU / 4.4;
    const b = Math.sin(w * t);                    // breath
    const s2 = Math.sin(w * t * 0.5 + 0.4);       // slow sway
    B.Pelvis.position.set(0.008 * s2, 0.955 - 0.004 + 0.005 * b, 0);
    setRot('Pelvis', 0.006 * b, 0.03 * s2, 0.012 * s2);
    setRot('Spine', 0.010 * b, -0.02 * s2, -0.010 * s2);
    setRot('Chest', 0.022 * b, 0.022 * s2, 0.006 * s2);
    setRot('Neck', -0.012 * b, -0.02 * s2, 0);
    setRot('Head', -0.014 * b + 0.03, 0.10 * Math.sin(w * t * 0.5 - 0.5), 0.03 * s2);
    // left arm: graceful floating gesture out to the side
    setRot('L_Shoulder', 0, 0, 0.04 + 0.02 * b);
    setRot('L_UpperArm', -0.14 - 0.04 * b, 0.05 * s2, 0.40 + 0.05 * Math.sin(w * t * 0.5 + 0.7));
    setRot('L_Forearm', -0.30 - 0.08 * b, 0.06 * s2, 0.40 + 0.06 * Math.sin(w * t * 0.5 + 1.2));
    setRot('L_Hand', 0.05 * Math.sin(w * t * 0.5 + 1.6), 0.05 * s2, 0.10 + 0.05 * Math.sin(w * t * 0.5 + 0.3));
    // right arm: holds the staff, elbow bent; wrist compensated so staff stays upright
    setRot('R_Shoulder', -0.04, 0, 0.0);
    setRot('R_UpperArm', -0.46 - 0.03 * b, 0.04 * s2, -0.24);
    setRot('R_Forearm', -1.02 - 0.03 * b, 0.05, -0.10);
    holdStaffUpright(0.012 * b, 0.016 * s2 + 0.02, 0);
    // legs: contrapposto weight shift
    setRot('L_Thigh', 0.015 * s2, 0, 0.020 + 0.012 * s2);
    setRot('R_Thigh', -0.010 * s2, 0, -0.030 - 0.012 * s2);
    setRot('L_Shin', -0.012 * s2 + 0.02, 0, 0);
    setRot('R_Shin', 0.020 - 0.010 * s2, 0, 0);
    setRot('L_Foot', -0.008 * s2, 0, -0.02);
    setRot('R_Foot', -0.015, 0, 0.03);
    // cape / veil billow
    setRot('Cape_0', 0.06 * Math.sin(w * t) + 0.03 * Math.sin(w * 2.1 * t + 0.4) + 0.03, 0, 0.02 * Math.sin(w * 0.5 * t));
    setRot('Cape_1', 0.09 * Math.sin(w * t - 0.55) + 0.045 * Math.sin(w * 2.3 * t + 1.1) + 0.03, 0, 0.03 * Math.sin(w * 0.5 * t - 0.3));
    setRot('Cape_2', 0.13 * Math.sin(w * t - 1.15) + 0.07 * Math.sin(w * 2.6 * t + 1.7) + 0.03, 0, 0.045 * Math.sin(w * 0.5 * t - 0.7));
    return { burst: 0, aura: 1 };
  }

  function poseBless(t) {
    // 6.0s loop: 0–1.1 raise, 1.1–1.5 release flash, 1.5–4.4 hold blessing, 4.4–6.0 return
    const T = ((t % 6.0) + 6.0) % 6.0;
    resetPose();
    const e = pulse(T, 0.0, 1.15, 4.35, 5.9);
    const es = easeInOut(e);
    const burst = pulse(T, 0.95, 1.35, 3.9, 4.8);
    const strike = pulse(T, 0.95, 1.08, 1.12, 1.5);    // quick staff-raise accent
    const w = TAU / 4.4;
    const b = Math.sin(w * t);
    B.Pelvis.position.set(0, 0.955 - 0.02 * es + 0.004 * b, 0);
    setRot('Pelvis', 0.01 * es, 0, 0);
    setRot('Spine', 0.02 * b - 0.03 * es, 0, 0);
    setRot('Chest', 0.02 * b - 0.07 * es, 0, 0);
    setRot('Neck', -0.03 * es, 0, 0);
    setRot('Head', -0.10 * es + 0.02, 0.05 * Math.sin(w * t * 0.5), 0.02 * es);
    // left hand raised forward-up, palm out
    setRot('L_Shoulder', 0, 0, 0.05 + 0.10 * es);
    setRot('L_UpperArm', -0.14 - 1.62 * es, 0.22 * es, 0.20 - 0.30 * es + 0.04 * Math.sin(t * 2.2) * es);
    setRot('L_Forearm', -0.30 - 0.35 * es + 0.06 * b, 0.08 * es, 0.18 - 0.42 * es);
    setRot('L_Hand', -0.35 * es, 0.1 * es, 0.15 * es);
    // right arm lifts staff high
    setRot('R_Shoulder', -0.06 * es, 0, 0.0);
    setRot('R_UpperArm', -0.46 - 0.86 * es, 0.06 * es, -0.24 - 0.16 * es);
    setRot('R_Forearm', -1.02 - 0.36 * es + 0.20 * strike, 0, -0.10);
    holdStaffUpright(0.012 * b + 0.05 * es + 0.10 * strike, 0.02 + 0.03 * es, 0);
    setRot('L_Thigh', 0, 0, 0.022);
    setRot('R_Thigh', 0, 0, -0.032);
    setRot('L_Shin', 0.02, 0, 0); setRot('R_Shin', 0.02, 0, 0);
    setRot('L_Foot', 0, 0, -0.02); setRot('R_Foot', 0, 0, 0.03);
    setRot('Cape_0', 0.05 + 0.15 * burst + 0.04 * Math.sin(w * t), 0, 0);
    setRot('Cape_1', 0.05 + 0.24 * burst + 0.06 * Math.sin(w * t - 0.5), 0, 0);
    setRot('Cape_2', 0.05 + 0.32 * burst + 0.08 * Math.sin(w * t - 1.0), 0, 0);
    return { burst, aura: 1 + 0.6 * es };
  }

  function updateFx(t, dt, r) {
    const burst = r.burst, aura = r.aura;
    // halo spin & glow
    fx.halo.rotation.z = t * (0.25 + 0.9 * burst);
    const hp = 0.85 + 0.15 * Math.sin(t * 1.8) + 0.5 * burst;
    fx.haloGlow.scale.setScalar(1.05 * hp); fx.haloGlow.material.opacity = Math.min(1, 0.42 * hp);
    // staff glow pulse
    fx.staffGlow.scale.setScalar(0.55 + 0.10 * Math.sin(t * 3.1) + 0.55 * burst);
    fx.staffGlow.material.opacity = Math.min(1, 0.5 + 0.14 * Math.sin(t * 3.1) + 0.45 * burst);
    // aura ground ring: rotate + expand on burst
    fx.auraGround.rotation.y = t * 0.32;
    const gs = 1.32 * (1 + 0.06 * Math.sin(t * 1.5) + 0.42 * burst);
    fx.auraGround.scale.set(gs, 1, gs);
    fx.thinMat.opacity = (0.32 + 0.16 * Math.sin(t * 2.0) + 0.45 * burst);
    fx.ringThin.scale.setScalar(1 + 0.03 * Math.sin(t * 1.1));
    // glows
    fx.aura1.material.opacity = 0.16 + 0.05 * Math.sin(t * 1.3) + 0.18 * burst;
    fx.aura2.material.opacity = 0.13 + 0.04 * Math.sin(t * 1.7 + 1) + 0.2 * burst;
    fx.aura3.material.opacity = 0.10 + 0.04 * Math.sin(t * 1.1 + 2) + 0.12 * burst;
    fx.aura1.scale.setScalar(2.7 * (1 + 0.05 * Math.sin(t * 1.1)) + 0.55 * burst);
    // blessing beam
    if (burst > 0.01) { fx.beam.visible = true; fx.beamMat.opacity = 0.26 * burst; fx.beam.scale.set(1 + 0.3 * (1 - burst) * 0.2, 1, 1 + 0.3 * (1 - burst) * 0.2); fx.beam.rotation.y = t * 0.6; }
    else fx.beam.visible = false;
    // motes: deterministic orbit/rise
    const mo = fx.motes, md = mo.md, pos = mo.geo.attributes.position.array, col = mo.geo.attributes.aColor.array, size = mo.geo.attributes.aSize.array, alpha = mo.geo.attributes.aAlpha.array;
    const spd = 1 + 1.6 * burst, rad = 1 + 0.45 * burst;
    for (let i = 0; i < mo.NM; i++) {
      const d = md[i];
      const yy = ((d.y0 + t * d.sp * 0.35 * spd) % 2.25) + 0.10;
      const cyc = yy / 2.35;
      const a = d.a + t * d.sp * 0.9 * spd;
      const rr = d.r * rad * (0.72 + 0.28 * Math.sin(t * 0.8 + d.ph));
      pos[i * 3] = Math.cos(a) * rr; pos[i * 3 + 1] = yy; pos[i * 3 + 2] = Math.sin(a) * rr * 0.8;
      const fade = smooth(0.0, 0.15, cyc) * (1 - smooth(0.78, 1.0, cyc));
      alpha[i] = fade * (0.55 + 0.35 * Math.sin(t * 5 + d.ph)) * (0.65 + 0.35 * Math.min(1, aura)) + 0.25 * fade * burst;
      col[i * 3] = 1.0; col[i * 3 + 1] = 0.80 + 0.1 * Math.sin(d.ph); col[i * 3 + 2] = 0.52 + 0.2 * Math.cos(d.ph);
      size[i] = d.sz * (0.8 + 0.4 * fade);
    }
    mo.geo.attributes.position.needsUpdate = true; mo.geo.attributes.aColor.needsUpdate = true; mo.geo.attributes.aSize.needsUpdate = true; mo.geo.attributes.aAlpha.needsUpdate = true;
  }

  /* ── v4.3 — 360° 방향 아틀라스 빌보드 초코 여신 (기본) ──
     6×6 그리드 · 36방향 10° 간격 · 셀 512×512(전체 3072² WebP 알파 · 1.49MB).
     · 가로로 살짝 말린 곡면 아치(CylinderGeometry 앞면 호 ≈ 50°) — 쿼터뷰에서도 종이 판때기가 아닌 둥근 볼륨감.
     · v89b — 빌보드 홀더 회전과 방향 셀 선택을 분리한다. 여신의 월드 정면은 GODDESS_FIXED_DEG(34°)로 고정하고,
       · 홀더(50° 곡면 아치 · FrontSide)는 항상 카메라를 향하도록 회전시켜 정면/±90°/180° 어디서도 절단(사라짐)이 없다.
       · 방향 셀 k 만 고정 월드 정면 기준 상대 카메라 방위각(camYaw − GODDESS_FIXED_DEG)으로 고른다(0°=정면·90°=좌측면·180°=후면·270°=우측면).
       · 그래서 카메라를 돌려도 여신이 제자리에서 빙빙 도는 느낌 없이 그 방향의 모습을 보여 주고, 단순 DoubleSide(뒷면에 앞얼굴 뒤집힘)는 쓰지 않는다.
     · 진한 발밑 접지 그림자 + 금빛 오라 링 + 미세 부유/숨쉬기 + 주변광 톤 맞춤(버텍스 셰이드 + 따뜻한 틴트).
     · opts.glbUrl 을 명시한 레거시 경로(qa/town_goddess_glb_test.html)만 예전 GLB 로더를 그대로 쓴다. */
  const ATLAS_URL = opts.atlasUrl || new URL('../../assets/choko_goddess_atlas36.webp', import.meta.url).href;
  const ATLAS_GRID = 6;
  const ATLAS_STEP = 10;                       // 방향 간격(도) — 상대 방위 0°=정면(k=0), 90°=좌측면(k=9), 180°=후면(k=18), 270°=우측면(k=27)
  const ATLAS_W = 2.76, ATLAS_H = 2.76;        // v4.3c — 지훈님 지시로 1.35배 확대(셀 512px 정사각 → 약 2.76m, 발바닥 기준선 503/512)
  const ATLAS_ARC = Math.PI * 0.28;            // 앞면 호 ≈ 50°
  const ATLAS_R = ATLAS_W / ATLAS_ARC;
  const GODDESS_FIXED_DEG = 34.0;              // 여신의 고정 월드 정면 방위(도) — 카메라 방위가 이 각도일 때 정면 셀 k=0 을 보여 준다
  const atlasHolder = new THREE.Group(); atlasHolder.name = 'Choco_Atlas_Holder'; root.add(atlasHolder);
  // v92 — 앞면 호(≈50°)를 12분할 → 24분할로: 원통 곡면 아치가 저해상도 실루엣으로 보이지 않게 스무스
  const atlasArcGeo = new THREE.CylinderGeometry(ATLAS_R, ATLAS_R, ATLAS_H, 24, 1, true, -ATLAS_ARC / 2, ATLAS_ARC);
  {
    // 원통 곡면 음영(중앙 밝음 → 가장자리 어두움) + 상단 약간 밝게·하단 살짝 가라앉게를 버텍스 컬러로 구워 '종이 스티커' 느낌을 없앤다
    const ap = atlasArcGeo.attributes.position, auv = atlasArcGeo.attributes.uv, acnt = ap.count;
    const colArr = new Float32Array(acnt * 3);
    for (let i = 0; i < acnt; i++) {
      const u = auv.getX(i), v = auv.getY(i);            // v: 0 바닥 → 1 정수리
      const edge = Math.abs(u - 0.5) * 2;
      const shade = (1.02 - 0.24 * edge * edge) * (0.84 + 0.16 * v);
      colArr[i * 3] = shade * 1.03; colArr[i * 3 + 1] = shade * 0.985; colArr[i * 3 + 2] = shade * 0.93; // 가장자리는 살짝 쿨하게
    }
    atlasArcGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    atlasArcGeo.translate(0, ATLAS_H / 2 - 0.035, 0);   // 셀 하단 여백(512-503px)을 보정해 발바닥을 y≈0 에
  }
  const atlasMat = new THREE.MeshBasicMaterial({ name: 'choco_atlas_arc', transparent: true, alphaTest: 0.05, depthWrite: true, side: THREE.FrontSide, vertexColors: true, color: 0xf3e2d4, opacity: 1.0 });
  atlasMat.userData.ownMaterial = true;
  const atlas = { loaded: false, failed: false, disposed: false, url: ATLAS_URL, tex: null, texSize: 0, mesh: null, geo: atlasArcGeo, mat: atlasMat, k: -1, deg: 0, targetDeg: 0, smoothDeg: 0, relDeg: 0, camAzDeg: GODDESS_FIXED_DEG, cells: 36, grid: ATLAS_GRID, step: ATLAS_STEP, tris: 48, arcDeg: Math.round(ATLAS_ARC * 180 / Math.PI), height: ATLAS_H };

  // ── 발밑 진한 접지 그림자(Contact Shadow) + 은은한 금빛·연분홍 바닥 오라(기존 룬 아우라 링과 함께) ──
  const contactTex = ownedCanvasTexture(radialGlowCanvas(128, [[0, 'rgba(0,0,0,0.95)'], [0.40, 'rgba(0,0,0,0.66)'], [0.76, 'rgba(0,0,0,0.20)'], [1, 'rgba(0,0,0,0)']]), true);
  const contactMat = new THREE.MeshBasicMaterial({ name: 'choco_contact_shadow', map: contactTex, color: 0x04050a, transparent: true, opacity: 0.9, depthWrite: false });
  contactMat.userData.ownMaterial = true;
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(2.06, 1.06), contactMat);
  contact.rotation.x = -Math.PI / 2; contact.position.set(0, 0.016, 0.02); contact.renderOrder = 2; contact.name = 'Choco_ContactShadow'; root.add(contact);
  const auraSoftMat = new THREE.MeshBasicMaterial({ name: 'choco_aura_soft', map: ownedCanvasTexture(radialGlowCanvas(128, [[0, 'rgba(255,240,214,0.85)'], [0.34, 'rgba(255,198,152,0.44)'], [0.68, 'rgba(255,144,174,0.15)'], [1, 'rgba(255,110,150,0)']]), true), color: 0xffd8b0, transparent: true, opacity: 0.30, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  auraSoftMat.userData.ownMaterial = true;
  const auraSoft = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), auraSoftMat);
  auraSoft.rotation.x = -Math.PI / 2; auraSoft.position.y = 0.028; auraSoft.renderOrder = 3; auraSoft.name = 'Choco_AuraSoft'; root.add(auraSoft);
  fx.contact = contact; fx.contactMat = contactMat; fx.auraSoft = auraSoft; fx.auraSoftMat = auraSoftMat;

  // ── (레거시) opts.glbUrl 명시 시에만 쓰는 v4.2 멀티뷰 GLB 경로 — 상단 GLB QA 스텁 호환 ──
  const GLB_URL = opts.glbUrl || null;
  const GLB_YAW = opts.glbYaw === undefined ? 0.16 : opts.glbYaw;          // 원본 정면(+Z) 기준 추가 요 — 부모(마을) 회전 0.42와 합쳐 약 0.58rad로 카메라를 향한다
  const GLB_SCALE = opts.glbScale === undefined ? 0.97 : opts.glbScale;   // 원본 높이 1.99m → 약 1.93m
  const GLB_FOOT_Y = 1.0;                                                 // bounds y[-0.998..0.989] → 발을 y=0에
  const glbHolder = new THREE.Group(); glbHolder.name = 'Choco_GLB_Holder'; root.add(glbHolder);
  const chocoLight = new THREE.PointLight(0xffc98a, 5.2, 8.2, 1.8); chocoLight.position.set(0.3, 2.8, 0.55); chocoLight.name = 'Choco_WarmLight'; root.add(chocoLight);
  const glb = { loaded: false, failed: false, disposed: false, inner: null, scene: null, tris: 0, light: chocoLight, url: GLB_URL || '' };
  // 모델(아틀라스/GLB) 교체 시 절차 본체·할로·지팡이 글로우는 감추고, 발밑 룬 아우라·접지 그림자·글로우·광선·모트만 남긴다
  const fxKeep = [fx.auraGround, fx.aura1, fx.aura2, fx.aura3, fx.beam, fx.motes.points, fx.contact, fx.auraSoft];
  function hideProceduralBody() {
    root.traverse(function (o) {
      if (!(o.isMesh || o.isPoints || o.isSprite)) return;
      let p = o, keep = false;
      while (p && p !== root) { if (p === glbHolder || p === atlasHolder || fxKeep.indexOf(p) >= 0) { keep = true; break; } p = p.parent; }
      if (!keep) o.visible = false;
    });
  }
  function disposeGlbScene(sceneRoot) {
    if (!sceneRoot) return;
    const seenG = new Set(), seenM = new Set(), seenT = new Set();
    sceneRoot.traverse(function (o) {
      if (!o.isMesh) return;
      if (o.geometry && !seenG.has(o.geometry)) { seenG.add(o.geometry); try { o.geometry.dispose(); } catch (e) { /* */ } }
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) {
        if (!m || seenM.has(m)) continue; seenM.add(m);
        for (const k of ['map', 'alphaMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'bumpMap', 'displacementMap', 'specularMap']) {
          const t = m[k]; if (t && t.isTexture && !seenT.has(t)) { seenT.add(t); try { t.dispose(); } catch (e) { /* */ } }
        }
        try { m.dispose(); } catch (e) { /* */ }
      }
    });
  }
  function disposeGlb() {
    if (glb.disposed) return;
    glb.disposed = true;
    if (glb.scene) { try { disposeGlbScene(glb.scene); } catch (e) { /* */ } glb.scene = null; }
    if (glb.inner && glb.inner.parent) glb.inner.parent.remove(glb.inner);
    glb.inner = null; glb.loaded = false;
  }
  function disposeAtlas() {
    // 재호출(퇴장 두 번·늦은 콜백 뒤 재퇴장 등)은 disposed 가드로 차단해 각 자원을 정확히 1회만 해제한다.
    if (atlas.disposed) return;
    atlas.disposed = true;
    if (atlas.mesh && atlas.mesh.parent) atlas.mesh.parent.remove(atlas.mesh);
    if (atlas.tex) { try { atlas.tex.dispose(); } catch (e) { /* */ } }
    const geo = atlas.geo || (atlas.mesh && atlas.mesh.geometry);
    if (geo) { try { geo.dispose(); } catch (e) { /* */ } }
    // 메시를 부모에서 떼면 이후 disposeObject(root)가 그 메시의 전용 atlasMat 에 닿지 못한다.
    // 아틀라스 소유권은 이 함수가 쥐고 있으므로 전용 재질도 여기서 1회 확실히 해제한다.
    const mat = atlas.mat;
    if (mat) {
      try { mat.map = null; } catch (e) { /* */ }
      try { mat.dispose(); } catch (e) { /* */ }
    }
    atlas.mesh = null; atlas.geo = null; atlas.mat = null; atlas.tex = null; atlas.loaded = false;
  }
  let resolveReady = null;
  const readyPromise = new Promise(function (res) { resolveReady = res; });
  let readyDone = false;
  function finishReady() { if (!readyDone) { readyDone = true; try { resolveReady(handle); } catch (e) { /* */ } } }
  const readyTimer = setTimeout(finishReady, 8000); // 안전 타임아웃 — 아틀라스가 느리거나 실패해도 ready는 진행
  if (GLB_URL) {
    /* 레거시 GLB 경로 (QA 스텁 호환) */
    try {
      const gltfLoader = new GLTFLoader();
      gltfLoader.load(GLB_URL, function (gltf) {
        try { clearTimeout(readyTimer); } catch (e) { /* */ }
        const sceneRoot = gltf.scene || (gltf.scenes && gltf.scenes[0]) || null;
        if (glb.disposed) { try { disposeGlbScene(sceneRoot); } catch (e) { /* */ } finishReady(); return; }
        if (!sceneRoot) { glb.failed = true; finishReady(); return; }
        sceneRoot.position.set(0, GLB_FOOT_Y, 0);
        sceneRoot.traverse(function (o) {
          if (!o.isMesh) return;
          o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false;
          try { glb.tris += geoStats(o.geometry).tris; } catch (e) { /* */ }
        });
        hideProceduralBody();
        const inner = new THREE.Group(); inner.name = 'Choco_GLB_Root';
        inner.add(sceneRoot);
        inner.scale.setScalar(GLB_SCALE);
        inner.rotation.y = GLB_YAW;
        glbHolder.add(inner);
        glb.inner = inner; glb.scene = sceneRoot; glb.loaded = true;
        try { stats.tris = Math.round((stats.tris || 0) + glb.tris); handle.tris = stats.tris; } catch (e) { /* */ }
        finishReady();
      }, undefined, function () { if (!glb.disposed) glb.failed = true; finishReady(); });
    } catch (e) { glb.failed = true; finishReady(); }
  } else {
    /* 기본: 360° 아틀라스 텍스처 로드 → 곡면 아치 메시에 매핑하고 절차 본체를 숨긴다(로드 전·실패 시 절차 여신 폴백 유지) */
    try {
      const atlasLoader = new THREE.TextureLoader();
      atlasLoader.load(ATLAS_URL, function (tex) {
        try { clearTimeout(readyTimer); } catch (e) { /* */ }
        if (atlas.disposed) { try { tex.dispose(); } catch (e) { /* */ } finishReady(); return; }
        // 3072² 원본(37.7M px)은 모바일·저사양 GPU 메모리에 부담 → 1536²(셀 256px)로 다운스케일해 올린다(화면상 여신 ≈ 300px 이하)
        let gpuTex = tex, texSize = (tex.image && tex.image.width) || 0;
        try {
          const DS = 1536;
          if (tex.image && tex.image.width > DS) {
            const cv = document.createElement('canvas'); cv.width = DS; cv.height = DS;
            const c2 = cv.getContext('2d'); c2.imageSmoothingEnabled = true; c2.imageSmoothingQuality = 'high';
            c2.drawImage(tex.image, 0, 0, DS, DS);
            gpuTex = new THREE.CanvasTexture(cv); texSize = DS;
          }
        } catch (e) { gpuTex = tex; }
        gpuTex.flipY = true;
        gpuTex.colorSpace = THREE.SRGBColorSpace;
        gpuTex.wrapS = gpuTex.wrapT = THREE.ClampToEdgeWrapping;
        gpuTex.repeat.set(1 / ATLAS_GRID, 1 / ATLAS_GRID);
        gpuTex.offset.set(0, 1 - 1 / ATLAS_GRID);       // k=0 → 좌상단 셀 (flipY 기준 v0 = 1 - (row+1)/6)
        gpuTex.minFilter = THREE.LinearMipmapLinearFilter; gpuTex.magFilter = THREE.LinearFilter;
        gpuTex.generateMipmaps = true; gpuTex.anisotropy = 4; gpuTex.needsUpdate = true;
        atlas.texSize = texSize;
        atlasMat.map = gpuTex;
        const mesh = new THREE.Mesh(atlasArcGeo, atlasMat);
        mesh.name = 'Choco_Atlas_Arc'; mesh.frustumCulled = false; mesh.renderOrder = 4;
        atlasHolder.add(mesh);
        hideProceduralBody();
        atlas.tex = gpuTex; atlas.mesh = mesh; atlas.loaded = true;
        atlas.k = 0; atlas.deg = 0; atlas.targetDeg = 0; atlas.smoothDeg = 0; atlas.relDeg = 0; atlas.camAzDeg = GODDESS_FIXED_DEG;
        try { stats.tris = Math.round((stats.tris || 0) + atlas.tris); handle.tris = stats.tris; } catch (e) { /* */ }
        finishReady();
      }, undefined, function () { if (!atlas.disposed) atlas.failed = true; finishReady(); });
    } catch (e) { atlas.failed = true; finishReady(); }
  }

  let lastBurst = 0;
  // ?v=89 — 실플레이 제보("여신은 이동할때마다 왜 같이 빙빙도나")로 카메라 추적을 끄면서 셀과 홀더를 34°(k=3)에 둘 다 고정했다.
  //  그러자 50° FrontSide 곡면 아치가 124°/214°/304° 시점에서 뒤를 보여 절단 → 여신이 사라지는 회귀(DOT HOLD).
  // ?v=89b — 홀더(빌보드)와 방향 셀을 분리: 월드 정면은 GODDESS_FIXED_DEG(34°)에 고정, 홀더는 항상 카메라를 향하고,
  //  셀 k 만 고정 월드 정면 기준 상대 카메라 방위각(camAz − GODDESS_FIXED_DEG)으로 계산한다.
  const _atlasWorld = new THREE.Vector3();
  function update(t, dt, camera) {
    let r;
    if (state.anim === 'bless') r = poseBless(t - state.t0);
    else r = poseIdle(t);
    lastBurst = r.burst;
    updateFx(t, dt || 0.016, r);
    if (atlas.loaded && atlas.tex) {
      // 360° 아틀라스 — 두 회전을 분리한다.
      //  ① 홀더(빌보드)는 항상 카메라를 바라보게 → FrontSide 곡면이 어느 시점에서도 절단되지 않는다.
      //  ② 방향 셀 k 는 고정 월드 정면(GODDESS_FIXED_DEG) 기준 상대 카메라 방위각으로 → 여신의 월드 방향은 제자리 고정.
      let camAz = atlas.camAzDeg;
      if (camera && camera.position) {
        try {
          root.updateWorldMatrix(true, false);
          root.getWorldPosition(_atlasWorld);
          camAz = Math.atan2(camera.position.x - _atlasWorld.x, camera.position.z - _atlasWorld.z) * 180 / Math.PI;
          camAz = ((camAz % 360) + 360) % 360;
          atlas.camAzDeg = camAz;
        } catch (e) { camAz = atlas.camAzDeg; }
      }
      const relDeg = (((camAz - GODDESS_FIXED_DEG) % 360) + 360) % 360;
      atlas.targetDeg = relDeg;
      atlas.smoothDeg = relDeg;
      atlas.deg = relDeg;
      atlas.relDeg = relDeg;
      const k = ((Math.round(relDeg / ATLAS_STEP) % 36) + 36) % 36;
      if (k !== atlas.k) {
        atlas.k = k;
        const col = k % ATLAS_GRID, row = Math.floor(k / ATLAS_GRID);
        atlas.tex.offset.set(col / ATLAS_GRID, 1 - (row + 1) / ATLAS_GRID);   // flipY 기준 셀 UV
      }
      // 빌보드 홀더 — 곡면 아치의 볼록한 이미지 앞면(+Z)이 항상 카메라를 향하도록(루트 월드 요 보정 — FrontSide 절단 방지)
      let rootYaw = 0; let pp = root;
      while (pp) { if (pp.rotation) rootYaw += pp.rotation.y; pp = pp.parent; }
      atlasHolder.rotation.y = (camAz * Math.PI / 180) - rootYaw;
      // 미세 부유·숨쉬기(+축복 시 솟구침)
      const float = 0.035 * (1 - Math.cos(t * 1.15)) * 0.5 + 0.14 * r.burst;
      atlasHolder.position.y = 0.02 + float;
      atlasHolder.scale.set(1 + 0.006 * Math.sin(t * 1.7), 1 + 0.011 * Math.sin(t * 1.7) + 0.025 * r.burst, 1);
      // 접지 그림자는 부유와 반대로 살짝 옅어지며 바닥에 묵직하게 남는다
      const csh = clamp(1 - float * 2.2, 0.85, 1.06);
      contact.scale.set(csh, csh, 1);
      contactMat.opacity = clamp(0.90 - float * 2.6 + 0.05 * r.burst, 0.55, 0.95);
      auraSoftMat.opacity = 0.27 + 0.06 * Math.sin(t * 1.5) + 0.22 * r.burst;
      // 주변광(따뜻한 횃불·달빛) 톤에 맞춘 미세 틴트 — 시간에 따라 아주 약하게 숨쉰다
      atlasMat.color.setRGB(0.965 + 0.025 * Math.sin(t * 0.9), 0.895 + 0.025 * Math.sin(t * 0.9), 0.845 + 0.02 * Math.sin(t * 0.9));
      chocoLight.intensity = (5.0 + 1.2 * Math.sin(t * 1.3)) * (1 + 0.8 * r.burst);
    } else if (glb.loaded && glb.inner) {
      // (레거시) GLB 여신 — 고정 포즈라 가벼운 상하 부유·숨쉬기·미세 좌우 흔들림 + 따뜻한 포인트광
      glbHolder.position.y = 0.05 * (1 - Math.cos(t * 1.15)) * 0.5 + 0.17 * r.burst;
      glbHolder.scale.set(1, 1 + 0.011 * Math.sin(t * 1.7) + 0.03 * r.burst, 1);
      glbHolder.rotation.y = 0.055 * Math.sin(t * 0.45);
      chocoLight.intensity = (5.2 + 1.2 * Math.sin(t * 1.3)) * (1 + 0.8 * r.burst);
    } else {
      chocoLight.intensity = 4.0 + 1.0 * Math.sin(t * 1.3);
    }
  }
  update(0, 1 / 60);

  let rootDisposed = false;
  const handle = {
    group: root, root, rig, name: 'npc_choko_goddess', spec: CHOKO_SPEC, stats, tris: stats.tris,
    state, glb, atlas,
    update: function (t, dt, camera) { update(t, dt, camera); },
    setAnim: function (name, startT) { state.anim = name === 'bless' ? 'bless' : 'idle'; state.t0 = startT || 0; },
    setNight: function () {},
    dispose: function () {
      if (rootDisposed) return;
      rootDisposed = true;
      // 로더 콜백 전에 퇴장해도 ready 대기를 한 번만 종료한다(8초 타이머 제거 + finishReady).
      // 늦게 도착한 성공 콜백은 disposed 가드를 보고 붙이지 않고 그 자리에서 1회 해제한다.
      try { disposeAtlas(); } catch (e) { /* */ }
      try { disposeGlb(); } catch (e) { /* */ }
      try { clearTimeout(readyTimer); } catch (e) { /* */ }
      finishReady();
      disposeObject(root);
    }
  };
  handle.ready = readyPromise;
  return handle;
}

/* ═══════════════════════════════════════════════════════════════
   ② ⚒ 대장장이 브란 — Bran the Blacksmith
   ═══════════════════════════════════════════════════════════════ */
export const BRAN_SPEC = Object.freeze({
  id: 'npc_bran_blacksmith', name: '대장장이 브란', en: 'BRAN THE BLACKSMITH', rig: 'TownV4_BranBlacksmith',
  tag: '민소매 린넨 셔츠 · 가죽 앞치마 · 회색 수염 · 대형 망치',
  anims: ['idle (대기 호흡·어깨 으쓱)', 'work (망치질 2회 루프)']
});

export function createBran(opts = {}) {
  const M = npcMats();
  const rig = buildNpcRig('TownV4_BranBlacksmith');
  const root = rig.root;
  const K = makeKit(rig);
  const parts = K.parts;
  setQuality({ seg: 0.46, patch: 0.44, rad: 0.46 });
  const W = 1.16;   // burly width scale

  addHead(K, { w: 1.06, skin: 'skinTan', eyeMat: 'eyeDark', browMat: 'hairGrey', lips: true, browTilt: -0.05, lipMat: 'lip' });
  addNeck(K, 0.060, 0.070);

  /* ── 브란의 머리: 짧은 회색 머리 + 덥수룩 수염·콧수염 + 굵은 눈썹 ── */
  {
    const cap = G_sphere(0.110, 14, 8, { thetaLen: Math.PI * 0.36, keepRes: true });
    cap.scale(1.06, 1.06, 1.08); place(cap, 0, 0.170, 0.004);
    K.add('Head', 'hairGrey', cap, '짧은 머리');
    const back = G_band({ a0: 1.25, a1: TAU - 1.25, yTop: 0.20, yBot: 0.045, rxTop: 0.106, rxBot: 0.112, rzTop: 0.108, rzBot: 0.116, nu: 14, nv: 3, thick: 0.024, keepRes: true });
    K.add('Head', 'hairGrey', back, '옆·뒷머리');
    // big bushy brows
    const brow2 = G_box(0.052, 0.016, 0.020, { tile: 0.2 }); brow2.rotateZ(-0.08); place(brow2, 0.038, 0.146, 0.103);
    K.addL('Head', 'Head', 'hairGrey', brow2, '굵은 눈썹');
    // walrus moustache: two thick curved tubes from below nose
    const mo = G_taper([[0.004, 0.068, 0.108], [0.030, 0.058, 0.110], [0.056, 0.050, 0.100], [0.074, 0.030, 0.086], [0.080, 0.004, 0.074]], function (t) { return 0.020 - 0.012 * t; }, { seg: 10, rad: 6 });
    K.addL('Head', 'Head', 'hairGrey', mo, '콧수염');
    // full beard: thick front wrap from cheeks to below chin, feathered
    const beard = G_band({
      a0: -1.25, a1: 1.25, yTopFn: function (a) { return 0.075 - 0.02 * Math.cos(a); },
      yBotFn: function (a) { return -0.135 + 0.075 * Math.pow(Math.abs(a) / 1.25, 1.6); },
      rxTop: 0.094, rxBot: 0.045, rzTop: 0.104, rzBot: 0.048, cz: 0.030,
      rFn: function (a, v) { return 1 + 0.06 * Math.sin(a * 9 + v * 5); },
      nu: 16, nv: 5, thick: 0.040, thickFn: function (u, v) { return 0.45 + 0.75 * v; }, keepRes: true, uTile: 2.4, vTile: 1.4, flip: true
    });
    K.add('Head', 'hairGrey', beard, '덥수룩 수염');
    // sideburn mutton chops
    const chop = G_patch(function (u, v) { const y = 0.13 - v * 0.17; const z = 0.052 - 0.012 * v; return [0.094 + 0.014 * Math.sin(v * 3), y, z - 0.012 * Math.sin(u * Math.PI)]; }, 3, 4, { thick: 0.032, uTile: 1, vTile: 1 });
    K.addL('Head', 'Head', 'hairGrey', chop, '구레나룻');
  }

  /* ── 몸통: 린넨 셔츠 + 배 + 가죽 앞치마 ── */
  K.add('Chest', 'linen', G_loft([
    { y: -0.10, rx: 0.140 * W, rz: 0.112 * W },
    { y: 0.02, rx: 0.160 * W, rz: 0.128 * W, z: 0.008 },
    { y: 0.14, rx: 0.175 * W, rz: 0.130 * W, z: 0.006 },
    { y: 0.25, rx: 0.180 * W, rz: 0.112 * W },
    { y: 0.31, rx: 0.110 * W, rz: 0.084 * W, z: -0.004 },
    { y: 0.345, rx: 0.066, rz: 0.058, z: -0.004 }
  ], 16, { uTile: 2.2, vTile: 1.8, keepRes: true }), '린넨 셔츠 상체');
  K.add('Spine', 'linen', G_loft([
    { y: -0.10, rx: 0.150 * W, rz: 0.128 * W, z: 0.012 },
    { y: 0.00, rx: 0.158 * W, rz: 0.136 * W, z: 0.016 },
    { y: 0.10, rx: 0.150 * W, rz: 0.124 * W, z: 0.010 },
    { y: 0.16, rx: 0.142 * W, rz: 0.112 * W, z: 0.004 }
  ], 16, { uTile: 2.2, vTile: 1.4, keepRes: true }), '린넨 셔츠 배');
  K.add('Pelvis', 'leatherDark', G_loft([
    { y: -0.13, rx: 0.150 * W, rz: 0.112 * W },
    { y: 0.00, rx: 0.148 * W, rz: 0.112 * W },
    { y: 0.10, rx: 0.140 * W, rz: 0.112 * W }
  ], 14, { uTile: 2.0, vTile: 1.0 }), '바지 허리');
  // leather apron: chest bib (Chest, front) + skirt (Pelvis, front)
  K.add('Chest', 'leather', G_band({
    a0: -0.96, a1: 0.96, yTop: 0.245, yBot: -0.115, rxTop: 0.190 * W, rxBot: 0.172 * W, rzTop: 0.140 * W, rzBot: 0.134 * W, cz: 0.012,
    nu: 12, nv: 4, thick: 0.022, keepRes: true, uTile: 2.2, vTile: 1.2, flip: true
  }), '가죽 앞치마 가슴판');
  K.add('Pelvis', 'leather', G_band({
    a0: -0.98, a1: 0.98, yTop: 0.105, yBotFn: function (a) { return -0.46 + 0.04 * Math.pow(Math.abs(a) / 0.98, 2); },
    rxTop: 0.172 * W, rxBot: 0.196 * W, rzTop: 0.132 * W, rzBot: 0.156 * W, cz: 0.012,
    nu: 14, nv: 5, thick: 0.022, keepRes: true, uTile: 2.4, vTile: 1.6, flip: true
  }), '가죽 앞치마 치마판');
  // apron straps (over shoulders) + brass buckles
  const strap = G_taper([[0.070, 0.235, 0.118], [0.082, 0.305, 0.050], [0.086, 0.320, -0.030], [0.074, 0.230, -0.104]], function (t) { return 0.017 - 0.003 * t; }, { seg: 12, rad: 6 });
  K.addL('Chest', 'Chest', 'leather', strap, '앞치마 어깨끈');
  K.addL('Chest', 'Chest', 'brass', place(G_roundBox(0.044, 0.044, 0.016, 0.008), 0.070, 0.228, 0.126), '앞치마 끈 버클');
  // belt + big brass buckle
  K.add('Pelvis', 'leatherDark', G_band({ a0: 0, a1: TAU, yTop: 0.085, yBot: 0.030, rxTop: 0.150 * W, rxBot: 0.150 * W, rzTop: 0.114 * W, rzBot: 0.114 * W, nu: 20, nv: 2, thick: 0.020, keepRes: true, uTile: 4, vTile: 0.3 }), '가죽 벨트');
  K.add('Pelvis', 'brass', place(G_roundBox(0.085, 0.070, 0.026, 0.012), 0, 0.058, 0.137 * W), '큰 황동 버클');

  /* ── 팔 (민소매: 어깨 소매 끝 + 굵은 맨팔 + 가죽 손목 보호대 + 장갑) ── */
  {
    const shCap = place(G_sphere(0.078, 10, 8), 0.145 * W, 0.288, 0.0, 0, 0, 0, 1.0, 0.92, 1.05);
    K.addLW('L_Shoulder', 'R_Shoulder', 'linen', shCap, '어깨 소매');
    const sleeve = G_loft([{ y: 0.02, rx: 0.074, rz: 0.078 }, { y: -0.07, rx: 0.072, rz: 0.076 }, { y: -0.10, rx: 0.068, rz: 0.072 }], 12, { uTile: 1.4, vTile: 0.6 });
    K.addL('L_UpperArm', 'R_UpperArm', 'linen', sleeve, '반팔 소매');
    const cuffR = G_torus(0.071, 0.010, 5, 16); cuffR.rotateX(Math.PI / 2); cuffR.translate(0, -0.10, 0);
    K.addL('L_UpperArm', 'R_UpperArm', 'linen', cuffR, '소매 끝 주름');
    const ua = G_loft([{ y: -0.07, rx: 0.066, rz: 0.070 }, { y: -0.17, rx: 0.062, rz: 0.066 }, { y: -0.295, rx: 0.050, rz: 0.053 }], 12, { uTile: 1.4, vTile: 1.6 });
    K.addL('L_UpperArm', 'R_UpperArm', 'skin', ua, '굵은 상완');
    const fa = G_loft([{ y: 0.02, rx: 0.056, rz: 0.060 }, { y: -0.08, rx: 0.058, rz: 0.062 }, { y: -0.18, rx: 0.046, rz: 0.050 }, { y: -0.272, rx: 0.040, rz: 0.043 }], 12, { uTile: 1.4, vTile: 1.6 });
    K.addL('L_Forearm', 'R_Forearm', 'skin', fa, '굵은 전완');
    // leather wrist wraps
    const wrap = G_loft([{ y: -0.185, rx: 0.048, rz: 0.051 }, { y: -0.225, rx: 0.046, rz: 0.049 }, { y: -0.272, rx: 0.043, rz: 0.046 }], 10, { uTile: 1.4, vTile: 0.6 });
    K.addL('L_Forearm', 'R_Forearm', 'leather', wrap, '가죽 손목 감개');
    const wrapR = G_torus(0.047, 0.008, 5, 14); wrapR.rotateX(Math.PI / 2); wrapR.translate(0, -0.195, 0);
    K.addL('L_Forearm', 'R_Forearm', 'leather', wrapR, '손목 감개 띠');
    const hd = handGeo(1.08, 1.05, 0.095, true);
    K.addL('L_Hand', 'R_Hand', 'leather', hd, '가죽 장갑 손');
  }

  /* ── 다리 (두꺼운 바지 + 가죽 부츠·무쇠 앞코) ── */
  {
    const thigh = G_loft([{ y: 0.02, rx: 0.098, rz: 0.102 }, { y: -0.15, rx: 0.090, rz: 0.094 }, { y: -0.32, rx: 0.072, rz: 0.075 }, { y: -0.43, rx: 0.058, rz: 0.060 }], 12, { uTile: 1.6, vTile: 1.8 });
    K.addL('L_Thigh', 'R_Thigh', 'leatherDark', thigh, '두꺼운 허벅지');
    const shin = G_loft([{ y: 0.02, rx: 0.062, rz: 0.066 }, { y: -0.10, rx: 0.062, rz: 0.068 }, { y: -0.24, rx: 0.054, rz: 0.060 }, { y: -0.385, rx: 0.050, rz: 0.055 }], 12, { uTile: 1.6, vTile: 1.6 });
    K.addL('L_Shin', 'R_Shin', 'leatherDark', shin, '바지 종아리');
    // boot upper (leather) with folded cuff
    const boot = G_loft([{ y: -0.16, rx: 0.060, rz: 0.066 }, { y: -0.24, rx: 0.058, rz: 0.064 }, { y: -0.36, rx: 0.056, rz: 0.064 }, { y: -0.385, rx: 0.056, rz: 0.066 }], 12, { uTile: 1.4, vTile: 1.0 });
    K.addL('L_Shin', 'R_Shin', 'leather', boot, '가죽 부츠 목');
    const cuff = G_torus(0.062, 0.014, 5, 16); cuff.rotateX(Math.PI / 2); cuff.translate(0, -0.165, 0);
    K.addL('L_Shin', 'R_Shin', 'leather', cuff, '부츠 접은 입');
    const foot = G_loft([{ y: -0.03, rx: 0.058, rz: 0.070, z: 0.010 }, { y: -0.062, rx: 0.060, rz: 0.100, z: 0.036 }, { y: -0.092, rx: 0.058, rz: 0.126, z: 0.058 }, { y: -0.114, rx: 0.050, rz: 0.122, z: 0.056 }], 12, { uTile: 1.4, vTile: 0.8, capTop: true, capBot: true, keepRes: true });
    K.addL('L_Foot', 'R_Foot', 'leather', foot, '가죽 부츠');
    const toe = place(G_sphere(0.044, 8, 6), 0, -0.088, 0.158, 0, 0, 0, 1.0, 0.66, 1.1);
    K.addL('L_Foot', 'R_Foot', 'iron', toe, '무쇠 앞코');
    const sole = G_box(0.10, 0.022, 0.24, { tile: 0.4 }); sole.translate(0, -0.112, 0.058);
    K.addL('L_Foot', 'R_Foot', 'leatherDark', sole, '부츠 밑창');
  }

  /* ── 대형 망치 (R_Hand 로컬: 손에서 아래로 쥐고 있음) ── */
  {
    // handle along -Y from palm, tilted slightly forward
    const handle = G_cyl(0.022, 0.030, 0.62, 10, { tile: 0.6, keepRes: true }); handle.rotateX(0.20); handle.translate(0, -0.30, 0.075);
    K.add('R_Hand', 'oak', handle, '망치 자루');
    const grip = G_cyl(0.026, 0.032, 0.16, 10, { tile: 0.4 }); grip.rotateX(0.20); grip.translate(0, -0.015, 0.015);
    K.add('R_Hand', 'leather', grip, '망치 손잡이 감개');
    // head at far end (local y≈-0.53, z≈0.19), block along X
    const head = G_roundBox(0.27, 0.12, 0.12, 0.022, { tile: 0.5 }); head.translate(0, -0.595, 0.19, 0);
    K.add('R_Hand', 'iron', head, '망치 머리');
    const faceA = G_cyl(0.062, 0.066, 0.03, 8, { tile: 0.4 }); faceA.rotateZ(Math.PI / 2); faceA.translate(0.145, -0.595, 0.19);
    K.add('R_Hand', 'steel', faceA, '망치 타격면');
    const faceB = G_cyl(0.050, 0.058, 0.04, 8, { tile: 0.4 }); faceB.rotateZ(Math.PI / 2); faceB.translate(-0.145, -0.595, 0.19);
    K.add('R_Hand', 'steel', faceB, '망치 꼬리');
    K.add('R_Hand', 'brass', place(G_box(0.024, 0.022, 0.072, { tile: 0.2 }), 0, -0.53, 0.19), '망치 쐐기');
  }

  const MB = Object.assign({}, M, { skin: M.skinBran });
  const stats = assembleNpc(rig, parts, MB, rig.rootName);
  parts.length = 0;

  /* ── 포즈/애니메이션 ── */
  const B = rig.nodes, RE = rig.restEuler;
  function resetPose() { for (let i = 0; i < NPC_JOINTS.length; i++) { const n = NPC_JOINTS[i][0]; const e = RE[n]; B[n].rotation.set(e[0], e[1], e[2]); } B.Pelvis.position.set(0, 0.955, 0); }
  function setRot(name, ex, ey, ez) { const e = RE[name]; B[name].rotation.set(e[0] + (ex || 0), e[1] + (ey || 0), e[2] + (ez || 0)); }
  function poseBase(t) {
    resetPose();
    const w = TAU / 4.2, b = Math.sin(w * t), s2 = Math.sin(w * 0.5 * t + 0.3);
    B.Pelvis.position.set(0.006 * s2, 0.955 - 0.004 + 0.006 * b, 0);
    setRot('Pelvis', 0.006 * b, 0.02 * s2, 0.014 * s2);
    setRot('Spine', 0.012 * b + 0.04, -0.02 * s2, -0.008 * s2);
    setRot('Chest', 0.020 * b + 0.03, 0.03 * s2, 0.008 * s2);
    setRot('Neck', -0.02 * b, -0.02 * s2, 0);
    setRot('Head', -0.05 - 0.014 * b, 0.10 * s2, 0.02 * s2);
    setRot('L_Shoulder', 0, 0, -0.02 * b);
    setRot('L_UpperArm', -0.10 - 0.03 * b, 0.05 * s2, 0.16 + 0.04 * b);
    setRot('L_Forearm', -0.62 - 0.05 * b, -0.18, 0.10);
    setRot('L_Hand', 0.05 * s2, 0, -0.05);
    setRot('L_Thigh', 0.02, 0, 0.06 + 0.01 * s2);
    setRot('R_Thigh', -0.01, 0, -0.06 - 0.01 * s2);
    setRot('L_Shin', 0.02, 0, 0); setRot('R_Shin', 0.02, 0, 0);
    setRot('L_Foot', 0, 0, -0.04); setRot('R_Foot', 0, 0, 0.04);
    setRot('Cape_0', 0.02 * b, 0, 0.01 * s2);
    setRot('Cape_1', 0.03 * Math.sin(w * t - 0.4), 0, 0);
    setRot('Cape_2', 0.04 * Math.sin(w * t - 0.8), 0, 0);
  }
  function poseIdle(t) {
    poseBase(t);
    // hammer held down at the right side, resting
    setRot('R_Shoulder', 0, 0, 0.02 * Math.sin(TAU / 4.2 * t));
    setRot('R_UpperArm', 0.06 - 0.02 * Math.sin(TAU / 4.2 * t), 0, -0.20);
    setRot('R_Forearm', -0.36 - 0.04 * Math.sin(TAU / 4.2 * t), 0.10, -0.06);
    setRot('R_Hand', 0, 0, 0.04 * Math.sin(TAU / 4.2 * t + 0.5));
  }
  function poseWork(t) {
    // 4.8s loop: two hammer strikes (raise → strike → rebound) at 0.6–1.35 and 2.45–3.2
    const T = ((t % 4.8) + 4.8) % 4.8;
    poseBase(t * 0.4);
    const s1 = pulse(T, 0.15, 0.92, 1.02, 1.25);        // raise envelope strike 1
    const hit1 = pulse(T, 0.92, 1.0, 1.03, 1.4);       // impact accent
    const s2 = pulse(T, 1.95, 2.72, 2.82, 3.05);
    const hit2 = pulse(T, 2.72, 2.80, 2.83, 3.2);
    const raise = Math.max(s1, s2), hit = Math.max(hit1, hit2);
    const raiseS = easeInOut(raise);
    // torso winds up and swings down
    setRot('Spine', 0.05 - 0.10 * raiseS + 0.10 * hit, -0.20 * raiseS + 0.22 * hit, 0);
    setRot('Chest', 0.04 - 0.08 * raiseS + 0.14 * hit, -0.18 * raiseS + 0.22 * hit, 0.02);
    setRot('Head', -0.02 + 0.06 * raiseS - 0.10 * hit, 0.16 * raiseS - 0.16 * hit, 0);
    // right arm: raise the hammer up over shoulder then strike down on the anvil
    setRot('R_Shoulder', -0.10 * raiseS, 0, 0);
    setRot('R_UpperArm', -0.20 - 1.62 * raiseS + 0.95 * hit, 0.10 * raiseS, -0.26 - 0.18 * raiseS + 0.06 * hit);
    setRot('R_Forearm', -0.36 - 0.86 * raiseS + 0.35 * hit, 0.10, -0.06);
    setRot('R_Hand', 0.25 * raiseS - 0.20 * hit, 0, 0.05);
    // left hand steadies the work on the anvil (reaches forward)
    setRot('L_UpperArm', -0.42 - 0.30 * raiseS, 0.28, 0.06);
    setRot('L_Forearm', -1.02 - 0.10 * raiseS, -0.10, 0.12);
    setRot('L_Hand', -0.10, 0, -0.06);
    // slight knee dip on impact
    B.Pelvis.position.y = 0.955 - 0.030 * hit - 0.012 * raiseS;
    setRot('L_Shin', 0.03 + 0.10 * hit, 0, 0); setRot('R_Shin', 0.03 + 0.10 * hit, 0, 0);
    setRot('L_Thigh', 0.02 - 0.05 * hit, 0, 0.07); setRot('R_Thigh', -0.01 - 0.05 * hit, 0, -0.07);
  }
  const state = { anim: 'idle', t0: 0 };
  function update(t, dt) {
    if (state.anim === 'work') poseWork(t - state.t0); else poseIdle(t - state.t0);
  }
  update(0, 1 / 60);
  const handle = {
    group: root, root, rig, name: 'npc_bran_blacksmith', spec: BRAN_SPEC, stats, tris: stats.tris, state,
    update: function (t, dt) { update(t, dt); },
    setAnim: function (name, startT) { state.anim = name === 'work' ? 'work' : 'idle'; state.t0 = startT || 0; },
    setNight: function () {},
    dispose: function () { disposeObject(root); }
  };
  handle.ready = Promise.resolve(handle);
  return handle;
}

/* ═══════════════════════════════════════════════════════════════
   ③ ⚔ 용병단장 코르반 — Korvan the Mercenary Captain
   ═══════════════════════════════════════════════════════════════ */
export const KORVAN_SPEC = Object.freeze({
  id: 'npc_korvan_captain', name: '용병단장 코르반', en: 'KORVAN THE MERCENARY CAPTAIN', rig: 'TownV4_KorvanCaptain',
  tag: '진홍 로브 · 털 망토 · 금 사슬 목걸이 · 강철 견갑 · 백발 수염 · 허리 장검',
  anims: ['idle (지휘 대기: 호흡·두리번·망토 흔들림)']
});

export function createKorvan(opts = {}) {
  const M = npcMats();
  const rig = buildNpcRig('TownV4_KorvanCaptain');
  const root = rig.root;
  const K = makeKit(rig);
  const parts = K.parts;
  setQuality({ seg: 0.46, patch: 0.44, rad: 0.46 });
  const W = 1.08;

  addHead(K, { w: 1.02, skin: 'skinTan', eyeMat: 'eyeDark', browMat: 'hairGrey', lips: true, browTilt: -0.10, lipMat: 'lip' });
  addNeck(K, 0.056, 0.066);

  /* ── 머리: 뒤로 넘긴 긴 백발 + 턱수염 + 콧수염 + 굵은 눈썹 ── */
  {
    const cap = G_sphere(0.110, 14, 8, { thetaLen: Math.PI * 0.42, keepRes: true });
    cap.scale(1.03, 1.12, 1.10); place(cap, 0, 0.158, 0.0);
    K.add('Head', 'hairGrey', cap, '백발 윗덮개');
    const back = G_band({ a0: 0.98, a1: TAU - 0.98, yTop: 0.225, yBot: 0.040, rxTop: 0.106, rxBot: 0.118, rzTop: 0.108, rzBot: 0.122, nu: 16, nv: 4, thick: 0.030, keepRes: true });
    K.add('Head', 'hairGrey', back, '옆·뒷머리 덩어리');
    // long swept-back hair to shoulders
    const bh = G_sheet(function (u, v) {
      const w = lerp(0.24, 0.34, Math.pow(v, 0.6));
      const x = (u - 0.5) * w;
      const y = 0.02 - v * 0.34;
      const z = -0.100 - 0.05 * v - 0.02 * Math.sin(v * Math.PI) + 0.015 * Math.sin(u * 11 + v * 5);
      return [x, y, z];
    }, 10, 7, { uTile: 2.0, vTile: 1.8 });
    K.add('Head', 'hairGreyDS', bh, '긴 백발 뒤');
    const lock = G_taper([[0.090, 0.170, 0.040], [0.108, 0.10, 0.048], [0.112, 0.00, 0.040], [0.100, -0.10, 0.030]], function (t) { return 0.022 - 0.012 * t; }, { seg: 10, rad: 6 });
    K.addL('Head', 'Head', 'hairGrey', lock, '관자놀이 백발');
    const brow2 = G_box(0.050, 0.013, 0.018, { tile: 0.2 }); brow2.rotateZ(-0.10); place(brow2, 0.037, 0.145, 0.103);
    K.addL('Head', 'Head', 'hairGrey', brow2, '굵은 눈썹');
    // moustache + beard
    const mo = G_taper([[0.003, 0.066, 0.107], [0.028, 0.056, 0.109], [0.052, 0.044, 0.100], [0.068, 0.022, 0.086]], function (t) { return 0.018 - 0.010 * t; }, { seg: 10, rad: 6 });
    K.addL('Head', 'Head', 'hairGrey', mo, '콧수염');
    const beard = G_band({
      a0: -1.18, a1: 1.18, yTopFn: function (a) { return 0.070 - 0.022 * Math.cos(a); },
      yBotFn: function (a) { return -0.185 + 0.095 * Math.pow(Math.abs(a) / 1.18, 1.5); },
      rxTop: 0.094, rxBot: 0.038, rzTop: 0.104, rzBot: 0.042, cz: 0.028,
      rFn: function (a, v) { return 1 + 0.05 * Math.sin(a * 8 + v * 4); },
      nu: 16, nv: 5, thick: 0.040, thickFn: function (u, v) { return 0.5 + 0.7 * v; }, keepRes: true, uTile: 2.2, vTile: 1.5, flip: true
    });
    K.add('Head', 'hairGrey', beard, '긴 턱수염');
  }

  /* ── 몸: 진홍 로브(상체·배) + 로브 치마(발목까지) + 털 망토 깃 ── */
  K.add('Chest', 'clothCrimson', G_loft([
    { y: -0.10, rx: 0.138 * W, rz: 0.108 * W },
    { y: 0.02, rx: 0.156 * W, rz: 0.122 * W, z: 0.006 },
    { y: 0.14, rx: 0.170 * W, rz: 0.124 * W, z: 0.006 },
    { y: 0.25, rx: 0.176 * W, rz: 0.110 * W },
    { y: 0.31, rx: 0.108 * W, rz: 0.082 * W, z: -0.004 },
    { y: 0.345, rx: 0.066, rz: 0.058, z: -0.004 }
  ], 16, { uTile: 2.2, vTile: 1.8, keepRes: true }), '진홍 로브 상체');
  K.add('Spine', 'clothCrimson', G_loft([
    { y: -0.10, rx: 0.140 * W, rz: 0.108 * W },
    { y: 0.00, rx: 0.146 * W, rz: 0.114 * W, z: 0.006 },
    { y: 0.10, rx: 0.140 * W, rz: 0.112 * W, z: 0.004 },
    { y: 0.16, rx: 0.136 * W, rz: 0.106 * W }
  ], 16, { uTile: 2.2, vTile: 1.4, keepRes: true }), '진홍 로브 배');
  K.add('Pelvis', 'clothCrimson', G_loft([
    { y: -0.11, rx: 0.146 * W, rz: 0.112 * W },
    { y: 0.00, rx: 0.148 * W, rz: 0.112 * W },
    { y: 0.10, rx: 0.136 * W, rz: 0.104 * W }
  ], 14, { uTile: 2.0, vTile: 1.0 }), '로브 허리');
  // long robe skirt to ankles (full wrap, clothCrimson DoubleSide)
  {
    const fn = function (u, v) {
      const a = u * TAU;
      const y = 0.085 - v * 0.86;
      const fl = Math.pow(v, 1.05);
      const rx = lerp(0.148, 0.300, fl) * W + 0.020 * v * Math.sin(a * 9 + v * 4) + 0.03 * v * Math.max(0, Math.cos(a));
      const rz = lerp(0.112, 0.270, fl) * W + 0.020 * v * Math.sin(a * 9 + v * 4 + 1.2);
      return [Math.sin(a) * rx, y, Math.cos(a) * rz];
    };
    K.add('Pelvis', 'clothCrimson', G_sheet(fn, 20, 8, { uTile: 3.0, vTile: 2.6 }), '진홍 로브 치마');
    K.add('Pelvis', 'brass', (function () { const pts = []; for (let i = 0; i <= 18; i++) { const p = fn(i / 18, 1); pts.push([p[0] * 1.004, p[1] + 0.008, p[2] * 1.004]); } return G_tube(pts, 0.012, { seg: 36, rad: 5, tile: 0.5, uTile: 10 }); })(), '로브 밑단 금테');
    // front gold trim strip
    const trim = G_taper([[0.0, 0.085, 0.118 * W], [0.0, -0.20, 0.165 * W], [0.0, -0.50, 0.235 * W], [0.0, -0.775, 0.285 * W]], function (t) { return 0.016 - 0.005 * t; }, { seg: 12, rad: 5 });
    K.add('Pelvis', 'brass', trim, '로브 앞 금장식');
  }
  // fur mantle (Chest): big shaggy collar around shoulders
  {
    const fur = G_band({
      a0: 0, a1: TAU, yTopFn: function (a) { return 0.335 - 0.02 * Math.cos(a); }, yBotFn: function (a) { return 0.135 - 0.055 * Math.pow(Math.cos(a), 2); },
      rxTop: 0.150 * W, rxBot: 0.238 * W, rzTop: 0.118 * W, rzBot: 0.196 * W,
      rFn: function (a, v) { return 1 + 0.05 * Math.sin(a * 11 + v * 6) + 0.03 * Math.sin(a * 17 - v * 4); },
      nu: 26, nv: 5, thick: 0.062, thickFn: function (u, v) { return 0.55 + 0.7 * Math.sin(Math.min(1, v * 1.15) * Math.PI); }, keepRes: true, uTile: 3.4, vTile: 1.4, flip: true
    });
    K.add('Chest', 'fur', fur, '털 망토 깃');
    // shoulder fur lumps
    const lump = place(G_sphere(0.105, 10, 8), 0.172, 0.298, 0.0, 0, 0, 0, 1.05, 0.85, 1.15);
    K.addLW('L_Shoulder', 'R_Shoulder', 'fur', lump, '어깨 털 뭉치');
  }
  // gold chain collar + medallion (Chest)
  {
    const ch = G_taper([[0.150, 0.290, 0.080], [0.110, 0.235, 0.112], [0.050, 0.175, 0.122], [0.0, 0.140, 0.124]], function (t) { return 0.014 - 0.002 * t; }, { seg: 12, rad: 6 });
    K.addL('Chest', 'Chest', 'brass', ch, '금 사슬 목걸이');
    // chain beads
    for (let k = 0; k < 5; k++) {
      const f = (k + 0.5) / 5;
      const bx = lerp(0.150, 0.02, f), by = lerp(0.290, 0.145, f) - 0.012 * Math.sin(f * Math.PI), bz = lerp(0.080, 0.124, f) + 0.006;
      const bead = G_sphere(0.018, 6, 5); place(bead, bx, by, bz);
      K.addLW('Chest', 'Chest', 'brass', bead, '사슬 구슬');
    }
    // medallion disc
    const med = G_cyl(0.060, 0.060, 0.022, 14, { tile: 0.3, keepRes: true }); med.rotateX(Math.PI / 2); med.translate(0, 0.078, 0.132);
    K.add('Chest', 'brass', med, '사슬 메달리온');
    K.add('Chest', 'brass', place(G_torus(0.060, 0.010, 5, 18), 0, 0.078, 0.132), '메달리온 테두리');
    K.add('Chest', 'rune', place(G_ico(0.026, 0), 0, 0.078, 0.142, 0, 0, 0, 1, 1, 0.5), '메달리온 룬 문장');
  }
  // belt + buckle
  K.add('Pelvis', 'leatherDark', G_band({ a0: 0, a1: TAU, yTop: 0.095, yBot: 0.030, rxTop: 0.146 * W, rxBot: 0.146 * W, rzTop: 0.112 * W, rzBot: 0.112 * W, nu: 20, nv: 2, thick: 0.020, keepRes: true, uTile: 4, vTile: 0.3 }), '가죽 벨트');
  K.add('Pelvis', 'brass', place(G_roundBox(0.09, 0.075, 0.026, 0.012), 0, 0.062, 0.128 * W), '황동 버클');
  // steel pauldron (left shoulder) — commander's mark
  {
    const capP = G_sphere(0.118, 14, 8, { thetaLen: Math.PI * 0.52, keepRes: true }); capP.scale(1.08, 0.82, 1.12);
    const cpL = place(capP, 0.196, 1.555 + 0.284 - 1.555, 0.0, 0.10, 0.0, -0.22);
    K.addW('L_Shoulder', 'steel', cpL, '강철 견갑 (좌)');
    const rimP = G_torus(0.122, 0.012, 6, 22); rimP.rotateX(Math.PI / 2 - 0.10); rimP.rotateZ(-0.22); rimP.translate(0.198, 0.268, 0.0);
    K.addW('L_Shoulder', 'brass', rimP, '견갑 금테');
    const ridge = G_box(0.026, 0.10, 0.20, { tile: 0.4 }); ridge.rotateZ(-0.22); ridge.translate(0.215, 0.325, 0.0);
    K.addW('L_Shoulder', 'brass', ridge, '견갑 능선');
    const lame = G_patch(function (u, v) { const a = lerp(-1.25, 1.25, u); const r = lerp(0.108, 0.124, v); const y = lerp(0.232, 0.160, v) + 0.02 * Math.pow(a / 1.25, 2); return [0.205 + r * Math.cos(a), y, 0.006 + r * 1.06 * Math.sin(a)]; }, 12, 3, { thick: 0.014, flip: true, uTile: 1.6, vTile: 0.8 });
    K.addW('L_Shoulder', 'steel', lame, '견갑 라메');
  }
  // back half-cloak on Cape bones (crimson + gold clasp)
  {
    function cloakSeg(seg, yTop, yBot, wTop, wBot, zTop, zBot) {
      const fn = function (u, v) {
        const wv = lerp(wTop, wBot, v);
        const x = (u - 0.5) * wv;
        const y = lerp(yTop, yBot, v);
        const z = lerp(zTop, zBot, v) - 0.035 * Math.sin(v * Math.PI) * (0.6 + 0.4 * Math.sin(u * 8 + v * 3));
        return [x, y, z];
      };
      K.add(seg, 'clothCrimson', G_sheet(fn, 10, 5, { uTile: 1.8, vTile: 1.4 }), '진홍 반망토 ' + seg);
    }
    cloakSeg('Cape_0', 0.03, -0.34, 0.42, 0.50, 0.0, -0.05);
    cloakSeg('Cape_1', 0.0, -0.34, 0.50, 0.58, -0.05, -0.09);
    cloakSeg('Cape_2', 0.0, -0.32, 0.58, 0.60, -0.09, -0.12);
    // gold clasps on cape top corners
    K.add('Cape_0', 'brass', place(G_sphere(0.032, 8, 6), 0.17, 0.01, 0.03), '망토 금걸쇠 L');
    K.add('Cape_0', 'brass', place(G_sphere(0.032, 8, 6), -0.17, 0.01, 0.03), '망토 금걸쇠 R');
  }

  /* ── 팔: 진홍 소매 + 강철 팔보호대 + 가죽 장갑 ── */
  {
    const ua = G_loft([{ y: 0.030, rx: 0.070, rz: 0.074 }, { y: -0.06, rx: 0.068, rz: 0.072 }, { y: -0.20, rx: 0.058, rz: 0.061 }, { y: -0.295, rx: 0.052, rz: 0.055 }], 12, { uTile: 1.6, vTile: 1.8 });
    K.addL('L_UpperArm', 'R_UpperArm', 'clothCrimson', ua, '진홍 소매 상완');
    const fa = G_loft([{ y: 0.02, rx: 0.052, rz: 0.055 }, { y: -0.10, rx: 0.050, rz: 0.053 }], 10, { uTile: 1.2, vTile: 0.9 });
    K.addL('L_Forearm', 'R_Forearm', 'clothCrimson', fa, '진홍 소매 전완');
    const vb = G_loft([{ y: -0.085, rx: 0.058, rz: 0.061 }, { y: -0.13, rx: 0.055, rz: 0.058 }, { y: -0.22, rx: 0.048, rz: 0.051 }, { y: -0.272, rx: 0.045, rz: 0.048 }], 12, { uTile: 1.4, vTile: 1.2 });
    K.addL('L_Forearm', 'R_Forearm', 'steel', vb, '강철 팔보호대');
    const vbRim = G_torus(0.058, 0.009, 5, 14); vbRim.rotateX(Math.PI / 2); vbRim.translate(0, -0.088, 0);
    K.addL('L_Forearm', 'R_Forearm', 'brass', vbRim, '팔보호대 금테');
    const vbRim2 = G_torus(0.047, 0.008, 5, 14); vbRim2.rotateX(Math.PI / 2); vbRim2.translate(0, -0.270, 0);
    K.addL('L_Forearm', 'R_Forearm', 'brass', vbRim2, '팔보호대 끝 금테');
    const hd = handGeo(1.04, 1.0, 0.092, false);
    K.addL('L_Hand', 'R_Hand', 'leatherDark', hd, '가죽 장갑 손');
  }

  /* ── 다리 (가죽 바지 + 강철 무릎·정강이 + 가죽 부츠) ── */
  {
    const thigh = G_loft([{ y: 0.02, rx: 0.090, rz: 0.094 }, { y: -0.15, rx: 0.084, rz: 0.088 }, { y: -0.32, rx: 0.068, rz: 0.072 }, { y: -0.43, rx: 0.056, rz: 0.060 }], 12, { uTile: 1.6, vTile: 1.8 });
    K.addL('L_Thigh', 'R_Thigh', 'leatherDark', thigh, '가죽 바지 허벅지');
    const shin = G_loft([{ y: 0.02, rx: 0.062, rz: 0.066 }, { y: -0.06, rx: 0.064, rz: 0.070 }, { y: -0.20, rx: 0.054, rz: 0.058 }, { y: -0.385, rx: 0.050, rz: 0.055 }], 12, { uTile: 1.4, vTile: 1.8, keepRes: true });
    K.addL('L_Shin', 'R_Shin', 'steel', shin, '강철 정강이 갑옷');
    const knee = place(G_sphere(0.060, 10, 8), 0, 0.018, 0.030, 0, 0, 0, 0.95, 0.95, 0.8);
    K.addL('L_Shin', 'R_Shin', 'brass', knee, '무릎 갑옷');
    const kRim = G_torus(0.062, 0.009, 5, 16); kRim.rotateX(Math.PI / 2 - 0.2); kRim.translate(0, 0.01, 0.01);
    K.addL('L_Shin', 'R_Shin', 'brass', kRim, '무릎 갑옷 테두리');
    const foot = G_loft([{ y: -0.03, rx: 0.056, rz: 0.068, z: 0.010 }, { y: -0.062, rx: 0.058, rz: 0.098, z: 0.034 }, { y: -0.092, rx: 0.056, rz: 0.122, z: 0.056 }, { y: -0.114, rx: 0.048, rz: 0.118, z: 0.054 }], 12, { uTile: 1.4, vTile: 0.8, capTop: true, capBot: true, keepRes: true });
    K.addL('L_Foot', 'R_Foot', 'leather', foot, '가죽 부츠');
    const toe = place(G_sphere(0.042, 8, 6), 0, -0.088, 0.150, 0, 0, 0, 1.0, 0.66, 1.1);
    K.addL('L_Foot', 'R_Foot', 'iron', toe, '부츠 철 앞코');
  }

  /* ── 허리 장검 (왼쪽 허벅지 옆, 칼집에 꽂힌 검 + 손잡이) ── */
  {
    // scabbard hanging from belt on left hip, slanting back
    const sc = G_taper([[0.158, 0.085, 0.028], [0.186, -0.10, 0.02], [0.204, -0.34, -0.06], [0.214, -0.56, -0.14]], function (t) { return 0.040 - 0.016 * t; }, { seg: 12, rad: 7, keepRes: true });
    K.add('Pelvis', 'leatherDark', sc, '장검 칼집');
    K.add('Pelvis', 'brass', place(G_sphere(0.026, 8, 6), 0.215, -0.565, -0.145, 0, 0, 0, 1, 1.6, 1), '칼집 장식 끝 (촉)');
    const locket = G_torus(0.040, 0.010, 5, 14); locket.rotateX(Math.PI / 2 - 0.2); locket.translate(0.160, 0.070, 0.028);
    K.add('Pelvis', 'brass', locket, '칼집 입 금테');
    const band = G_torus(0.034, 0.009, 5, 14); band.rotateX(Math.PI / 2 - 0.16); band.translate(0.196, -0.22, -0.02);
    K.add('Pelvis', 'brass', band, '칼집 중간 금테');
    // hilt: crossguard + grip + pommel rising up/forward from scabbard mouth
    const guard = G_roundBox(0.24, 0.038, 0.05, 0.012, { tile: 0.4 }); guard.rotateZ(-0.10); guard.translate(0.148, 0.138, 0.040);
    K.add('Pelvis', 'brass', guard, '장검 가드');
    const grip = G_cyl(0.019, 0.022, 0.17, 8, { tile: 0.4 }); grip.rotateZ(-0.14); grip.translate(0.138, 0.235, 0.048);
    K.add('Pelvis', 'leather', grip, '장검 손잡이');
    K.add('Pelvis', 'brass', place(G_sphere(0.032, 8, 6), 0.126, 0.328, 0.056), '장검 폼멜');
    const gEnd = place(G_sphere(0.024, 6, 5), 0.26, 0.148, 0.040); K.add('Pelvis', 'brass', gEnd, '가드 끝 장식');
    K.add('Pelvis', 'brass', place(G_sphere(0.024, 6, 5), 0.036, 0.128, 0.040), '가드 안쪽 장식');
  }

  const MK = Object.assign({}, M, { skin: M.skinKorv });
  const stats = assembleNpc(rig, parts, MK, rig.rootName);
  parts.length = 0;

  /* ── 포즈/애니메이션: 위풍당당한 지휘 대기 ── */
  const B = rig.nodes, RE = rig.restEuler;
  function poseIdle(t) {
    for (let i = 0; i < NPC_JOINTS.length; i++) { const n = NPC_JOINTS[i][0]; const e = RE[n]; B[n].rotation.set(e[0], e[1], e[2]); }
    const w = TAU / 5.0, b = Math.sin(w * t), s2 = Math.sin(w * 0.5 * t + 0.2);
    B.Pelvis.position.set(0.008 * s2, 0.955 - 0.004 + 0.006 * b, 0);
    B.Pelvis.rotation.set(0.006 * b, 0.04 * s2, 0.014 * s2);
    B.Spine.rotation.set(0.012 * b - 0.02, -0.03 * s2, -0.012 * s2);
    B.Chest.rotation.set(0.022 * b - 0.03, 0.03 * s2, 0.008 * s2);
    B.Neck.rotation.set(-0.010 * b, 0.06 * Math.sin(w * 0.5 * t + 0.8), 0);
    B.Head.rotation.set(0.05 - 0.014 * b, 0.30 * Math.sin(w * 0.5 * t - 0.3), 0.03 * s2);
    // left hand rests on the sword hilt at hip
    B.L_Shoulder.rotation.set(0, 0, 0.02);
    B.L_UpperArm.rotation.set(-0.12, 0.22, 0.20);
    B.L_Forearm.rotation.set(-0.66, -0.42, 0.16);
    B.L_Hand.rotation.set(0.05, 0.2, 0.25);
    // right arm relaxed behind the back
    B.R_Shoulder.rotation.set(0, 0, 0);
    B.R_UpperArm.rotation.set(0.26 + 0.03 * b, 0.12, -0.16);
    B.R_Forearm.rotation.set(-0.44, 0.15, -0.28);
    B.R_Hand.rotation.set(0.1, 0, 0);
    // legs: planted wide
    B.L_Thigh.rotation.set(0.0, 0.0, 0.10 + 0.01 * s2);
    B.R_Thigh.rotation.set(0.0, 0.0, -0.10 - 0.01 * s2);
    B.L_Shin.rotation.set(0.02, 0, 0); B.R_Shin.rotation.set(0.02, 0, 0);
    B.L_Foot.rotation.set(0, 0, -0.06); B.R_Foot.rotation.set(0, 0, 0.06);
    // crimson cloak sway
    B.Cape_0.rotation.set(0.035 + 0.05 * Math.sin(w * t) + 0.025 * Math.sin(w * 2.2 * t + 0.4), 0, 0.02 * Math.sin(w * 0.5 * t));
    B.Cape_1.rotation.set(0.02 + 0.08 * Math.sin(w * t - 0.55) + 0.035 * Math.sin(w * 2.4 * t + 1.1), 0, 0.03 * Math.sin(w * 0.5 * t - 0.3));
    B.Cape_2.rotation.set(0.02 + 0.11 * Math.sin(w * t - 1.1) + 0.05 * Math.sin(w * 2.6 * t + 1.6), 0, 0.04 * Math.sin(w * 0.5 * t - 0.6));
  }
  const state = { anim: 'idle', t0: 0 };
  function update(t, dt) { poseIdle(t - state.t0); }
  update(0, 1 / 60);
  const handle = {
    group: root, root, rig, name: 'npc_korvan_captain', spec: KORVAN_SPEC, stats, tris: stats.tris, state,
    update: function (t, dt) { update(t); },
    setAnim: function (name, startT) { state.anim = 'idle'; state.t0 = startT || 0; },
    setNight: function () {},
    dispose: function () { disposeObject(root); }
  };
  handle.ready = Promise.resolve(handle);
  return handle;
}

/* ═══════════════════════════════════════════════════════════════
   ④ 🗡 도적 리아 — Ria the Rogue
   ═══════════════════════════════════════════════════════════════ */
export const RIA_SPEC = Object.freeze({
  id: 'npc_ria_rogue', name: '도적 리아', en: 'RIA THE ROGUE', rig: 'TownV4_RiaRogue',
  tag: '검은 두건 · 얼굴 가리개 · 찢긴 망토 · 가죽 크로스 벨트 · 열쇠 꾸러미 · 단검 · 동전',
  anims: ['idle (경계 대기: 무게중심 이동·두리번·동전 굴리기)']
});

export function createRia(opts = {}) {
  const M = npcMats();
  const rig = buildNpcRig('TownV4_RiaRogue');
  const root = rig.root;
  const K = makeKit(rig);
  const parts = K.parts;
  setQuality({ seg: 0.46, patch: 0.44, rad: 0.46 });
  const W = 0.94;

  addHead(K, { w: 0.92, skin: 'skinCool', eyeMat: 'eyeBrown', browMat: 'browDark', lips: false, browTilt: 0.10 });
  addNeck(K, 0.038, 0.046);

  /* ── 검은 두건 + 얼굴 가리개 + 망토 깃 (천) ── */
  {
    // hood top cover
    const cap = G_sphere(0.112, 14, 9, { thetaLen: Math.PI * 0.50, keepRes: true });
    cap.scale(1.06, 1.16, 1.16); place(cap, 0, 0.150, -0.006);
    K.add('Head', 'clothBlack', cap, '두건 윗덮개');
    // hood sides/back wrapping, open at face (a ±1.02)
    const hood = G_band({
      a0: 1.02, a1: TAU - 1.02, yTopFn: function (a) { return 0.225 - 0.02 * Math.cos(a - Math.PI); }, yBotFn: function (a) { return -0.035 - 0.06 * Math.pow(Math.max(0, Math.cos(a - Math.PI)), 0.8); },
      rxTop: 0.100, rxBot: 0.120, rzTop: 0.100, rzBot: 0.118, cz: -0.006,
      rFn: function (a, v) { return 1 + 0.04 * Math.sin(a * 6 + v * 4); },
      nu: 18, nv: 5, thick: 0.034, keepRes: true, uTile: 2.6, vTile: 1.4, flip: true
    });
    K.add('Head', 'clothBlack', hood, '두건 옆·뒤');
    // pointed hood peak drooping back
    K.add('Head', 'clothBlack', G_taper([[0, 0.235, -0.075], [0, 0.285, -0.155], [0.01, 0.275, -0.245], [0.02, 0.235, -0.30]], function (t) { return 0.055 - 0.049 * t; }, { seg: 10, rad: 7, keepRes: true }), '두건 꼭지');
    // face mask (clothBlack) covering nose/mouth/chin
    const mask = G_band({
      a0: -1.42, a1: 1.42, yTopFn: function (a) { return 0.094 - 0.008 * Math.cos(a); }, yBotFn: function (a) { return 0.002 - 0.012 * Math.abs(a) / 1.42; },
      rxTop: 0.093, rxBot: 0.086, rzTop: 0.100, rzBot: 0.094, cz: 0.014,
      nu: 18, nv: 3, thick: 0.016, keepRes: true, uTile: 2.2, vTile: 0.6, flip: true
    });
    K.add('Head', 'clothBlack', mask, '얼굴 가리개 (마스크)');
    // nose bump under the mask
    const nb = place(G_sphere(0.027, 8, 6), 0, 0.088, 0.106, 0, 0, 0, 0.72, 0.95, 0.72);
    K.add('Head', 'clothBlack', nb, '마스크 코 부분');
    // hood front rim trim (subtle leather edge)
    const rim = G_torus(0.113, 0.012, 5, 18, Math.PI * 1.02); rim.rotateX(Math.PI / 2); rim.rotateY(Math.PI * 1.49); rim.translate(0, 0.168, -0.004);
    K.add('Head', 'leatherDark', rim, '두건 앞 테두리');
  }
  // shoulder cowl / ragged mantle (Chest)
  {
    const cowl = G_band({
      a0: 0, a1: TAU, yTopFn: function (a) { return 0.320 - 0.02 * Math.cos(a); },
      yBotFn: function (a) { return 0.095 - 0.060 * Math.pow(Math.max(0, -Math.cos(a)), 1.4) + 0.025 * Math.sin(a * 6); },
      rxTop: 0.112 * W, rxBot: 0.218 * W, rzTop: 0.088 * W, rzBot: 0.178 * W,
      rFn: function (a, v) { return 1 + 0.045 * Math.sin(a * 12 + v * 5) + 0.03 * Math.sin(a * 19); },
      nu: 24, nv: 4, thick: 0.024, thickFn: function (u, v) { return 0.7 + 0.5 * v; }, keepRes: true, uTile: 3.0, vTile: 1.0, flip: true
    });
    K.add('Chest', 'clothBlack', cowl, '망토 깃 (찢긴 숄)');
  }

  /* ── 가죽 흉갑 + 크로스 벨트 + 벨트/주머니/열쇠 ── */
  K.add('Chest', 'leatherDark', G_loft([
    { y: -0.10, rx: 0.122 * W, rz: 0.094 * W },
    { y: 0.02, rx: 0.134 * W, rz: 0.104 * W, z: 0.006 },
    { y: 0.14, rx: 0.146 * W, rz: 0.104 * W, z: 0.006 },
    { y: 0.25, rx: 0.148 * W, rz: 0.094 * W },
    { y: 0.31, rx: 0.094 * W, rz: 0.074 * W, z: -0.004 },
    { y: 0.345, rx: 0.058, rz: 0.052, z: -0.004 }
  ], 16, { uTile: 2.0, vTile: 1.8, keepRes: true }), '가죽 흉갑 상체');
  K.add('Spine', 'leatherDark', G_loft([
    { y: -0.10, rx: 0.110 * W, rz: 0.086 * W },
    { y: 0.00, rx: 0.112 * W, rz: 0.088 * W, z: 0.004 },
    { y: 0.10, rx: 0.110 * W, rz: 0.086 * W },
    { y: 0.16, rx: 0.118 * W, rz: 0.090 * W }
  ], 14, { uTile: 1.8, vTile: 1.4, keepRes: true }), '가죽 흉갑 배');
  K.add('Pelvis', 'leatherDark', G_loft([
    { y: -0.13, rx: 0.126 * W, rz: 0.096 * W },
    { y: -0.02, rx: 0.140 * W, rz: 0.104 * W },
    { y: 0.08, rx: 0.122 * W, rz: 0.094 * W }
  ], 14, { uTile: 1.8, vTile: 1.0 }), '가죽 바지 허리');
  // cross straps (X) across chest
  {
    const st1 = G_taper([[0.120, 0.300, 0.060], [0.070, 0.220, 0.108], [0.000, 0.130, 0.115], [-0.070, 0.030, 0.104], [-0.118, -0.075, 0.088]], function (t) { return 0.020 - 0.002 * t; }, { seg: 14, rad: 6 });
    const st2 = G_taper([[-0.120, 0.300, 0.060], [-0.070, 0.220, 0.108], [0.000, 0.130, 0.115], [0.070, 0.030, 0.104], [0.118, -0.075, 0.088]], function (t) { return 0.020 - 0.002 * t; }, { seg: 14, rad: 6 });
    K.add('Chest', 'leather', st1, '가죽 크로스 벨트 1');
    K.add('Chest', 'leather', st2, '가죽 크로스 벨트 2');
    K.add('Chest', 'brass', place(G_roundBox(0.05, 0.05, 0.018, 0.01), 0, 0.130, 0.122), '크로스 벨트 버클');
    // back straps
    const sb1 = G_taper([[0.115, 0.295, -0.070], [0.060, 0.200, -0.100], [0, 0.100, -0.104], [-0.065, 0.0, -0.098]], function (t) { return 0.018 - 0.002 * t; }, { seg: 10, rad: 5 });
    const sb2 = G_taper([[-0.115, 0.295, -0.070], [-0.060, 0.200, -0.100], [0, 0.100, -0.104], [0.065, 0.0, -0.098]], function (t) { return 0.018 - 0.002 * t; }, { seg: 10, rad: 5 });
    K.add('Chest', 'leather', sb1, '등 크로스 벨트 1'); K.add('Chest', 'leather', sb2, '등 크로스 벨트 2');
  }
  // belt + pouches + keys (Pelvis)
  K.add('Pelvis', 'leather', G_band({ a0: 0, a1: TAU, yTop: 0.070, yBot: 0.010, rxTop: 0.130 * W, rxBot: 0.134 * W, rzTop: 0.098 * W, rzBot: 0.102 * W, nu: 20, nv: 2, thick: 0.018, keepRes: true, uTile: 4, vTile: 0.3 }), '허리 가죽 벨트');
  K.add('Pelvis', 'brass', place(G_roundBox(0.065, 0.055, 0.022, 0.01), 0, 0.040, 0.104 * W), '허리 벨트 버클');
  {
    const pouch = G_roundBox(0.095, 0.10, 0.05, 0.018); place(pouch, 0.100, -0.012, 0.088, 0.05, 0.5, 0);
    K.add('Pelvis', 'leather', pouch, '가죽 주머니 (오른허리)');
    K.add('Pelvis', 'brass', place(G_sphere(0.014, 6, 5), 0.100, 0.022, 0.116), '주머니 단추');
    const pouch2 = G_roundBox(0.085, 0.095, 0.048, 0.016); place(pouch2, -0.104, -0.02, 0.08, 0.05, -0.55, 0);
    K.add('Pelvis', 'leather', pouch2, '가죽 주머니 (왼허리)');
    // key ring at left hip: brass ring + 3 keys
    K.add('Pelvis', 'brass', place(G_torus(0.030, 0.006, 5, 14), -0.132, -0.012, 0.060, 0.2, 1.0, 0), '열쇠 고리');
    for (let k = 0; k < 3; k++) {
      const kx = -0.132 - 0.010 + k * 0.012, kz = 0.068 + k * 0.006;
      const shaft = G_cyl(0.0055, 0.0055, 0.085 + k * 0.012, 5, { tile: 0.2, keepRes: true }); shaft.translate(kx, -0.070 - k * 0.006, kz);
      K.add('Pelvis', 'brass', shaft, '열쇠 자루');
      const bit = G_box(0.022, 0.022, 0.008, { tile: 0.2 }); bit.translate(kx + 0.010, -0.112 - k * 0.006, kz);
      K.add('Pelvis', 'brass', bit, '열쇠 날');
      const head = G_torus(0.014, 0.005, 4, 10); head.rotateY(Math.PI / 2); head.translate(kx, -0.026 - k * 0.006, kz);
      K.add('Pelvis', 'brass', head, '열쇠 머리');
    }
  }
  // tattered short cloak on Cape_0/1 (black cloth, ragged bottom)
  {
    function tatter(u, v) { return v > 0.74 && Math.sin(u * 37 + v * 13) > 0.15; }
    const fn0 = function (u, v) { const w = lerp(0.40, 0.52, v); return [(u - 0.5) * w + 0.02 * Math.sin(v * 5 + u * 6), 0.03 - v * 0.34, -0.01 - 0.05 * v - 0.03 * Math.sin(v * Math.PI) * Math.sin(u * 7 + v * 3)]; };
    K.add('Cape_0', 'clothBlack', G_sheet(fn0, 10, 8, { uTile: 1.8, vTile: 1.6, skip: function (u, v) { return v > 0.86 && Math.sin(u * 33 + 1) > 0.0; } }), '찢긴 망토 상단');
    const fn1 = function (u, v) { const w = lerp(0.52, 0.58, v); return [(u - 0.5) * w + 0.025 * Math.sin(v * 6 + u * 5), -v * 0.30, -0.06 - 0.04 * v - 0.03 * Math.sin(v * Math.PI) * Math.sin(u * 9 + v * 2)]; };
    K.add('Cape_1', 'clothBlack', G_sheet(fn1, 10, 6, { uTile: 1.8, vTile: 1.4, skip: function (u, v) { return v > 0.66 && Math.sin(u * 29 + v * 8) > 0.05; } }), '찢긴 망토 하단');
    // hood tie cord
    K.add('Chest', 'leather', G_taper([[0.05, 0.315, 0.070], [0.0, 0.270, 0.098], [-0.05, 0.315, 0.070]], function (t) { return 0.010; }, { seg: 8, rad: 5 }), '두건 끈');
  }

  /* ── 팔: 검은 소매 + 가죽 팔보호대 + 가죽 장갑 ── */
  {
    const ua = G_loft([{ y: 0.030, rx: 0.054, rz: 0.057 }, { y: -0.06, rx: 0.052, rz: 0.055 }, { y: -0.20, rx: 0.044, rz: 0.047 }, { y: -0.295, rx: 0.040, rz: 0.042 }], 12, { uTile: 1.4, vTile: 1.8 });
    K.addL('L_UpperArm', 'R_UpperArm', 'clothBlack', ua, '검은 소매 상완');
    const fa = G_loft([{ y: 0.02, rx: 0.040, rz: 0.043 }, { y: -0.09, rx: 0.038, rz: 0.040 }], 10, { uTile: 1.0, vTile: 0.8 });
    K.addL('L_Forearm', 'R_Forearm', 'clothBlack', fa, '검은 소매 전완');
    const vb = G_loft([{ y: -0.075, rx: 0.046, rz: 0.049 }, { y: -0.12, rx: 0.044, rz: 0.047 }, { y: -0.21, rx: 0.038, rz: 0.040 }, { y: -0.272, rx: 0.036, rz: 0.038 }], 12, { uTile: 1.4, vTile: 1.2 });
    K.addL('L_Forearm', 'R_Forearm', 'leather', vb, '가죽 팔보호대');
    const strapA = G_torus(0.046, 0.007, 5, 14); strapA.rotateX(Math.PI / 2); strapA.translate(0, -0.125, 0);
    const strapB = G_torus(0.040, 0.007, 5, 14); strapB.rotateX(Math.PI / 2); strapB.translate(0, -0.215, 0);
    K.addL('L_Forearm', 'R_Forearm', 'leatherDark', strapA, '팔보호대 끈 1');
    K.addL('L_Forearm', 'R_Forearm', 'leatherDark', strapB, '팔보호대 끈 2');
    K.addL('L_Forearm', 'R_Forearm', 'brass', place(G_roundBox(0.022, 0.026, 0.012, 0.006), 0.042, -0.125, 0.0), '팔보호대 버클');
    const hd = handGeo(0.88, 0.82, 0.082, false);
    K.addL('L_Hand', 'R_Hand', 'leatherDark', hd, '가죽 장갑 손');
    // coin held in right hand (brass disc between fingers)
    const coin = G_cyl(0.030, 0.030, 0.008, 14, { tile: 0.2, keepRes: true }); coin.rotateX(Math.PI / 2 - 0.5); coin.translate(0.010, -0.118, 0.060);
    K.add('R_Hand', 'brass', coin, '손에 든 동전');
  }

  /* ── 다리: 가죽 바지 + 가죽 부츠 ── */
  {
    const thigh = G_loft([{ y: 0.02, rx: 0.082, rz: 0.086 }, { y: -0.12, rx: 0.078, rz: 0.082 }, { y: -0.30, rx: 0.062, rz: 0.066 }, { y: -0.43, rx: 0.050, rz: 0.053 }], 12, { uTile: 1.5, vTile: 2.0 });
    K.addL('L_Thigh', 'R_Thigh', 'leatherDark', thigh, '가죽 바지 허벅지');
    const shin = G_loft([{ y: 0.02, rx: 0.058, rz: 0.062 }, { y: -0.08, rx: 0.056, rz: 0.060 }, { y: -0.22, rx: 0.046, rz: 0.050 }, { y: -0.385, rx: 0.042, rz: 0.046 }], 12, { uTile: 1.5, vTile: 1.8 });
    K.addL('L_Shin', 'R_Shin', 'leatherDark', shin, '가죽 바지 종아리');
    const boot = G_loft([{ y: -0.14, rx: 0.055, rz: 0.060 }, { y: -0.22, rx: 0.052, rz: 0.058 }, { y: -0.36, rx: 0.050, rz: 0.056 }, { y: -0.385, rx: 0.050, rz: 0.058 }], 12, { uTile: 1.4, vTile: 1.0 });
    K.addL('L_Shin', 'R_Shin', 'leather', boot, '가죽 부츠 목');
    const cuff = G_torus(0.056, 0.012, 5, 16); cuff.rotateX(Math.PI / 2); cuff.translate(0, -0.148, 0);
    K.addL('L_Shin', 'R_Shin', 'leather', cuff, '부츠 접은 입');
    const bstrap = G_torus(0.050, 0.006, 5, 16); bstrap.rotateX(Math.PI / 2); bstrap.translate(0, -0.30, 0);
    K.addL('L_Shin', 'R_Shin', 'leatherDark', bstrap, '부츠 끈');
    const bBuckle = place(G_roundBox(0.024, 0.026, 0.012, 0.006), 0.048, -0.30, 0.0);
    K.addL('L_Shin', 'R_Shin', 'brass', bBuckle, '부츠 버클');
    const foot = G_loft([{ y: -0.03, rx: 0.054, rz: 0.066, z: 0.010 }, { y: -0.06, rx: 0.054, rz: 0.094, z: 0.032 }, { y: -0.088, rx: 0.052, rz: 0.116, z: 0.052 }, { y: -0.112, rx: 0.044, rz: 0.112, z: 0.050 }], 12, { uTile: 1.4, vTile: 0.8, capTop: true, capBot: true, keepRes: true });
    K.addL('L_Foot', 'R_Foot', 'leather', foot, '가죽 부츠');
    const sole = G_box(0.092, 0.020, 0.225, { tile: 0.4 }); sole.translate(0, -0.110, 0.054);
    K.addL('L_Foot', 'R_Foot', 'leatherDark', sole, '부츠 밑창');
  }

  /* ── 허리 단검 (오른쪽 허리, 칼집에 꽂힘) ── */
  {
    const sc = G_taper([[-0.140, 0.070, 0.030], [-0.160, -0.06, 0.006], [-0.176, -0.22, -0.06]], function (t) { return 0.026 - 0.012 * t; }, { seg: 10, rad: 6 });
    K.add('Pelvis', 'leatherDark', sc, '단검 칼집');
    K.add('Pelvis', 'brass', place(G_sphere(0.018, 6, 5), -0.177, -0.225, -0.065, 0, 0, 0, 1, 1.6, 1), '단검 칼집 끝');
    const locket = G_torus(0.028, 0.007, 5, 12); locket.rotateX(Math.PI / 2 - 0.2); locket.translate(-0.140, 0.068, 0.030);
    K.add('Pelvis', 'brass', locket, '단검 칼집 입 금테');
    const guard = G_roundBox(0.13, 0.026, 0.036, 0.008, { tile: 0.3 }); guard.rotateZ(0.08); guard.translate(-0.136, 0.102, 0.036);
    K.add('Pelvis', 'brass', guard, '단검 가드');
    const grip = G_cyl(0.015, 0.017, 0.105, 8, { tile: 0.3 }); grip.rotateZ(0.10); grip.translate(-0.130, 0.168, 0.040);
    K.add('Pelvis', 'leather', grip, '단검 손잡이');
    K.add('Pelvis', 'steel', place(G_sphere(0.022, 6, 5), -0.124, 0.228, 0.045), '단검 폼멜');
  }

  const MR = Object.assign({}, M, { skin: M.skinFair });
  const stats = assembleNpc(rig, parts, MR, rig.rootName);
  parts.length = 0;

  /* ── 포즈/애니메이션: 경계하는 도적 대기 ── */
  const B = rig.nodes, RE = rig.restEuler;
  function poseIdle(t) {
    for (let i = 0; i < NPC_JOINTS.length; i++) { const n = NPC_JOINTS[i][0]; const e = RE[n]; B[n].rotation.set(e[0], e[1], e[2]); }
    const w = TAU / 5.6, b = Math.sin(w * t * 2.0), s = Math.sin(w * t), s2 = Math.sin(w * t + 0.9);
    // light crouch + weight shift side to side
    B.Pelvis.position.set(0.030 * s, 0.955 - 0.028 + 0.006 * b, 0.006 * s2);
    B.Pelvis.rotation.set(0.045 + 0.010 * b, 0.10 * s2, 0.035 * s);
    B.Spine.rotation.set(0.050 + 0.012 * b, -0.06 * s2, -0.030 * s);
    B.Chest.rotation.set(0.050 + 0.016 * b, 0.05 * s2, 0.02 * s);
    B.Neck.rotation.set(-0.06 + 0.01 * b, 0.10 * s2, 0);
    // wary scanning head movement (looks left, center, right)
    B.Head.rotation.set(-0.05 + 0.015 * b, 0.46 * Math.sin(w * t * 0.5 + 0.4), 0.05 * s2);
    // left arm: loose guard near hip, fingers flexing
    B.L_Shoulder.rotation.set(0, 0, 0.03);
    B.L_UpperArm.rotation.set(-0.16 + 0.03 * b, 0.10, 0.22 + 0.03 * s);
    B.L_Forearm.rotation.set(-0.66 + 0.05 * s2, -0.20, 0.32);
    B.L_Hand.rotation.set(0.10 + 0.05 * s, 0.1, 0.15);
    // right arm: raises the coin near chest, flips it slightly
    const coinLift = 0.5 + 0.5 * Math.sin(w * t * 0.5 + 1.2);
    B.R_Shoulder.rotation.set(0, 0, 0.02);
    B.R_UpperArm.rotation.set(-0.30 - 0.26 * coinLift + 0.03 * b, -0.14, -0.26);
    B.R_Forearm.rotation.set(-0.82 - 0.52 * coinLift + 0.04 * b, 0.34, -0.22);
    B.R_Hand.rotation.set(0.25 * Math.sin(t * 1.8) * coinLift, 1.15 + 0.25 * Math.sin(t * 1.6), 0.35);
    // legs: bent knees, sneaky stance
    B.L_Thigh.rotation.set(-0.20 - 0.04 * s, 0.06, 0.13);
    B.R_Thigh.rotation.set(-0.16 + 0.04 * s, -0.06, -0.14);
    B.L_Shin.rotation.set(0.40 + 0.05 * b, 0, 0);
    B.R_Shin.rotation.set(0.34 - 0.05 * b, 0, 0);
    B.L_Foot.rotation.set(-0.18, 0, -0.06);
    B.R_Foot.rotation.set(-0.14, 0, 0.06);
    // tattered cloak sway
    B.Cape_0.rotation.set(0.06 + 0.07 * Math.sin(w * t * 2.0 + 0.3) + 0.03 * Math.sin(w * t * 4.1), 0, 0.02 * s2);
    B.Cape_1.rotation.set(0.05 + 0.11 * Math.sin(w * t * 2.0 - 0.4) + 0.04 * Math.sin(w * t * 4.3 + 0.6), 0, 0.03 * s2);
    B.Cape_2.rotation.set(0.04 + 0.14 * Math.sin(w * t * 2.0 - 1.0) + 0.05 * Math.sin(w * t * 4.5 + 1.0), 0, 0.04 * s2);
  }
  const state = { anim: 'idle', t0: 0 };
  function update(t, dt) { poseIdle(t - state.t0); }
  update(0, 1 / 60);
  const handle = {
    group: root, root, rig, name: 'npc_ria_rogue', spec: RIA_SPEC, stats, tris: stats.tris, state,
    update: function (t, dt) { update(t); },
    setAnim: function (name, startT) { state.anim = 'idle'; state.t0 = startT || 0; },
    setNight: function () {},
    dispose: function () { disposeObject(root); }
  };
  handle.ready = Promise.resolve(handle);
  return handle;
}

/* ─────────── 디스패처 ─────────── */
export const NPC_KEYS = ['choko', 'bran', 'korvan', 'ria'];
export function createTownNpc(key, opts) {
  if (key === 'choko') return createChocoGoddess(opts);
  if (key === 'bran') return createBran(opts);
  if (key === 'korvan') return createKorvan(opts);
  if (key === 'ria') return createRia(opts);
  throw new Error('unknown town npc ' + key);
}

export default { NPC_JOINTS, buildNpcRig, CHOKO_SPEC, BRAN_SPEC, KORVAN_SPEC, RIA_SPEC, createChocoGoddess, createBran, createKorvan, createRia, createTownNpc };
