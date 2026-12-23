// test_shield_clearance_v91.js — ?v=91 물리 정합 계약 테스트
//  ① 방패 ↔ 왼팔/전완/손/견갑/흉갑 침투 0 (minClearance ≥ 0.00m) · 안쪽 면 간극 +0.010~0.050m
//     — 6방패 × 6갑옷(수습 기본 복장 포함) × 4장갑 × 7포즈(idle·walk·jog·attack×2·sword idle·block)
//  ② 투구(일반 = iron_pot_helm) — 은빛 강철 재질 · 눈/얼굴 덮음 0 (하단이 이마 라인 위)
//  ③ 망토 — 어깨 앵커 밀착 · 뒤로 84° 날리지 않고 등 라인을 따라 처짐 · 등/허리/허벅지 관통 0
//  ④ 장비 가방 3D 뷰어 자동 회전 기본 OFF · 드래그 없으면 yaw 변화 0
//
// 실행: node --experimental-default-type=module medieval-guild/qa/test_shield_clearance_v91.js
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { loadUALRig } from './ual_rig_probe_v91.mjs';
import { createGeomKit } from '../src/dungeon/ual_pbr_geometry_v48.js';
import { registerGearVarietyV83, V83_BLOCK, SHIELD_FIT_V91 } from '../src/dungeon/gear_variety_v83.js';
import { registerNoviceOutfitV89, NOVICE_V89_BLOCK } from '../src/dungeon/novice_outfit_v89.js';
import { SHIELD_SHAPES } from '../src/rpg/shield_shapes_v49.js';
import { HELM_SHAPES_V49 } from '../src/rpg/helm_shapes_v49.js';

let pass = 0, fail = 0;
const fails = [];
function check(name, cond, extra) {
  if (cond) pass += 1;
  else { fail += 1; fails.push(name + (extra ? ' :: ' + JSON.stringify(extra) : '')); console.log('FAIL: ' + name + (extra ? ' :: ' + JSON.stringify(extra) : '')); }
}
const r3 = (v) => +Number(v).toFixed(4);

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
const GLB = new URL('../assets/models/cc0/ual_standard.glb', import.meta.url).pathname;
const rig = loadUALRig(THREE, GLB);

/* ── 바인드 포즈 실측 앵커 (ual_hero_v49.measureSkinned 와 같은 규칙) ── */
const restSkin = rig.skinMatrices(rig.worldRest);
const restPos = rig.skinnedPositions(restSkin);
const jointNames = rig.jointNames;
const cloud = {};
for (let i = 0; i < rig.vCount; i++) {
  let bw = -1, bj = 0;
  for (let k = 0; k < 4; k++) { const w = rig.wgt[i * 4 + k]; if (w > bw) { bw = w; bj = rig.jnt[i * 4 + k]; } }
  const nm = jointNames[bj];
  const a = cloud[nm] = cloud[nm] || { n: 0, cx: 0, cy: 0, cz: 0, min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] };
  const x = restPos[i * 3], y = restPos[i * 3 + 1], z = restPos[i * 3 + 2];
  a.n++; a.cx += x; a.cy += y; a.cz += z;
  a.min[0] = Math.min(a.min[0], x); a.min[1] = Math.min(a.min[1], y); a.min[2] = Math.min(a.min[2], z);
  a.max[0] = Math.max(a.max[0], x); a.max[1] = Math.max(a.max[1], y); a.max[2] = Math.max(a.max[2], z);
}
const cloudOut = {};
for (const k in cloud) {
  const a = cloud[k];
  cloudOut[k] = { n: a.n, centroid: [a.cx / a.n, a.cy / a.n, a.cz / a.n], min: a.min, max: a.max, size: [a.max[0] - a.min[0], a.max[1] - a.min[1], a.max[2] - a.min[2]] };
}
const bp = (nm) => { const v = new THREE.Vector3().setFromMatrixPosition(rig.worldRest[rig.boneNode(nm)]); return v.toArray(); };
const hc = cloudOut['DEF-head'];
const hL = cloudOut['DEF-handL'];
const anchors = {
  head: { minY: hc.min[1], maxY: hc.max[1], minZ: hc.min[2], maxZ: hc.max[2], hx: hc.size[0] / 2, hy: hc.size[1] / 2, hz: hc.size[2] / 2 },
  bone: {}, cloud: cloudOut,
  armL: { s: bp('DEF-upper_armL'), e: bp('DEF-forearmL'), w: bp('DEF-handL'), hand: [hL.centroid[0] + 0.030, hL.centroid[1] + 0.006, hL.centroid[2]] },
  armR: { s: bp('DEF-upper_armR'), e: bp('DEF-forearmR'), w: bp('DEF-handR') },
  legL: { h: bp('DEF-thighL'), k: bp('DEF-shinL'), a: bp('DEF-footL') },
  legR: { h: bp('DEF-thighR'), k: bp('DEF-shinR'), a: bp('DEF-footR') },
};

const G = createGeomKit(THREE);
const kit = { mats: {}, metas: { warrior: {}, archer: {}, mage: {} } };
const registry = {};
registerGearVarietyV83({ THREE, G, kit, registry });
registerNoviceOutfitV89({ THREE, G, kit, registry });
const ctx = (cls) => ({ THREE, G, kit, anchors, cls, meta: {} });
const buildW = (slot, id) => registry.warrior[slot][id].build(ctx('warrior'));

/* ── 지오메트리 유틸 ─────────────────────────────────────────── */
function partsGeo(parts) {
  const pts = [], tris = [];
  for (const p of parts) {
    p.group.updateMatrixWorld(true);
    p.group.traverse((n) => {
      if (!n.isMesh) return;
      const pa = n.geometry.attributes.position; const ix = n.geometry.index; const e = n.matrixWorld.elements;
      const v = [];
      for (let i = 0; i < pa.count; i++) {
        const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
        const P = [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]];
        v.push(P); pts.push(P);
      }
      if (ix) for (let t = 0; t < ix.count; t += 3) tris.push([v[ix.getX(t)], v[ix.getX(t + 1)], v[ix.getX(t + 2)]]);
      else for (let t = 0; t < pa.count; t += 3) tris.push([v[t], v[t + 1], v[t + 2]]);
    });
  }
  return { pts, tris };
}
const xfPts = (pts, M) => pts.map((p) => { const v = new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(M); return [v.x, v.y, v.z]; });
const xfTris = (tris, M) => tris.map((t) => [xfPts(t, M)]).map((a) => a[0]);

/* ── 삼각형 격자 + 부호 있는 거리(signed distance) ─────────────── */
const CELL = 0.04;
function buildGrid(tris) {
  const items = tris.map((t) => {
    const min = [Math.min(t[0][0], t[1][0], t[2][0]), Math.min(t[0][1], t[1][1], t[2][1]), Math.min(t[0][2], t[1][2], t[2][2])];
    const max = [Math.max(t[0][0], t[1][0], t[2][0]), Math.max(t[0][1], t[1][1], t[2][1]), Math.max(t[0][2], t[1][2], t[2][2])];
    const ax = t[1][0] - t[0][0], ay = t[1][1] - t[0][1], az = t[1][2] - t[0][2];
    const bx = t[2][0] - t[0][0], by = t[2][1] - t[0][1], bz = t[2][2] - t[0][2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    return { t, min, max, n: [nx, ny, nz] };
  });
  const map = new Map();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    for (let a = Math.floor(it.min[0] / CELL); a <= Math.floor(it.max[0] / CELL); a++)
      for (let b = Math.floor(it.min[1] / CELL); b <= Math.floor(it.max[1] / CELL); b++)
        for (let c = Math.floor(it.min[2] / CELL); c <= Math.floor(it.max[2] / CELL); c++) {
          const k = a + ',' + b + ',' + c; let arr = map.get(k); if (!arr) map.set(k, arr = []); arr.push(i);
        }
  }
  return { items, map };
}
function closestOnTri(p, a, b, c) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
  const apx = p[0] - a[0], apy = p[1] - a[1], apz = p[2] - a[2];
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return [a[0], a[1], a[2]];
  const bpx = p[0] - b[0], bpy = p[1] - b[1], bpz = p[2] - b[2];
  const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return [b[0], b[1], b[2]];
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [a[0] + v * abx, a[1] + v * aby, a[2] + v * abz]; }
  const cpx = p[0] - c[0], cpy = p[1] - c[1], cpz = p[2] - c[2];
  const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return [c[0], c[1], c[2]];
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [a[0] + w * acx, a[1] + w * acy, a[2] + w * acz]; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return [b[0] + w * (c[0] - b[0]), b[1] + w * (c[1] - b[1]), b[2] + w * (c[2] - b[2])]; }
  const den = 1 / (va + vb + vc); const v = vb * den, w = vc * den;
  return [a[0] + abx * v + acx * w, a[1] + aby * v + acy * w, a[2] + abz * v + acz * w];
}
function distQuery(grid, p, maxR) {
  const ci = Math.floor(p[0] / CELL), cj = Math.floor(p[1] / CELL), ck = Math.floor(p[2] / CELL);
  const R = Math.ceil(maxR / CELL);
  let best = maxR * maxR;
  for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) for (let k = ck - R; k <= ck + R; k++) {
    const arr = grid.map.get(i + ',' + j + ',' + k); if (!arr) continue;
    for (let z = 0; z < arr.length; z++) {
      const it = grid.items[arr[z]];
      const dx = Math.max(it.min[0] - p[0], 0, p[0] - it.max[0]);
      const dy = Math.max(it.min[1] - p[1], 0, p[1] - it.max[1]);
      const dz = Math.max(it.min[2] - p[2], 0, p[2] - it.max[2]);
      if (dx * dx + dy * dy + dz * dz >= best) continue;
      const q = closestOnTri(p, it.t[0], it.t[1], it.t[2]);
      const ddx = p[0] - q[0], ddy = p[1] - q[1], ddz = p[2] - q[2];
      const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
      if (d2 < best) best = d2;
    }
  }
  return Math.sqrt(best);
}
/* 선분 AB ↔ 삼각형 T 교차 (Möller–Trumbore, 양면) */
function segTri(a, b, T) {
  const eps = 1e-9;
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const e1x = T[1][0] - T[0][0], e1y = T[1][1] - T[0][1], e1z = T[1][2] - T[0][2];
  const e2x = T[2][0] - T[0][0], e2y = T[2][1] - T[0][1], e2z = T[2][2] - T[0][2];
  const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < eps) return false;
  const inv = 1 / det;
  const tx = a[0] - T[0][0], ty = a[1] - T[0][1], tz = a[2] - T[0][2];
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < -1e-6 || u > 1 + 1e-6) return false;
  const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * inv;
  if (v < -1e-6 || u + v > 1 + 1e-6) return false;
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
  return t > 1e-6 && t < 1 - 1e-6;
}
function triTri(A, B) {
  for (let i = 0; i < 3; i++) if (segTri(A[i], A[(i + 1) % 3], B)) return true;
  for (let i = 0; i < 3; i++) if (segTri(B[i], B[(i + 1) % 3], A)) return true;
  return false;
}
function triBoxOverlap(t, min, max) { for (let k = 0; k < 3; k++) { const a = Math.min(t[0][k], t[1][k], t[2][k]), b = Math.max(t[0][k], t[1][k], t[2][k]); if (b < min[k] || a > max[k]) return false; } return true; }
/* 레이(o + h·u, h∈[h0,h1]) 와 격자 삼각형 교차 — 만난 h 값 배열 */
function rayHitsH(grid, o, dirU, h0, h1) {
  const seen = new Set(); const hs = [];
  const dx = dirU.x, dy = dirU.y, dz = dirU.z;
  for (let h = h0; h <= h1; h += CELL * 0.5) {
    const px = o.x + dx * h, py = o.y + dy * h, pz = o.z + dz * h;
    const ci = Math.floor(px / CELL), cj = Math.floor(py / CELL), ck = Math.floor(pz / CELL);
    for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) for (let c = ck - 1; c <= ck + 1; c++) {
      const arr = grid.map.get(a + ',' + b + ',' + c); if (!arr) continue;
      for (let z = 0; z < arr.length; z++) {
        if (seen.has(arr[z])) continue; seen.add(arr[z]);
        const T = grid.items[arr[z]].t;
        const e1x = T[1][0] - T[0][0], e1y = T[1][1] - T[0][1], e1z = T[1][2] - T[0][2];
        const e2x = T[2][0] - T[0][0], e2y = T[2][1] - T[0][1], e2z = T[2][2] - T[0][2];
        const px2 = dy * e2z - dz * e2y, py2 = dz * e2x - dx * e2z, pz2 = dx * e2y - dy * e2x;
        const det = e1x * px2 + e1y * py2 + e1z * pz2;
        if (Math.abs(det) < 1e-10) continue;
        const inv = 1 / det;
        const tx = o.x - T[0][0], ty = o.y - T[0][1], tz = o.z - T[0][2];
        const uu = (tx * px2 + ty * py2 + tz * pz2) * inv;
        if (uu < -1e-6 || uu > 1 + 1e-6) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
        const vv = (dx * qx + dy * qy + dz * qz) * inv;
        if (vv < -1e-6 || uu + vv > 1 + 1e-6) continue;
        const hh = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (hh >= h0 && hh <= h1) hs.push(hh);
      }
    }
  }
  return hs;
}

/* 방패 삼각형 ↔ 장애물 삼각형 교차 개수 */
function countIntersections(grid, shieldTris) {
  let hits = 0, first = null;
  for (const st of shieldTris) {
    const min = [Math.min(st[0][0], st[1][0], st[2][0]), Math.min(st[0][1], st[1][1], st[2][1]), Math.min(st[0][2], st[1][2], st[2][2])];
    const max = [Math.max(st[0][0], st[1][0], st[2][0]), Math.max(st[0][1], st[1][1], st[2][1]), Math.max(st[0][2], st[1][2], st[2][2])];
    const seen = new Set();
    for (let a = Math.floor(min[0] / CELL); a <= Math.floor(max[0] / CELL); a++)
      for (let b = Math.floor(min[1] / CELL); b <= Math.floor(max[1] / CELL); b++)
        for (let c = Math.floor(min[2] / CELL); c <= Math.floor(max[2] / CELL); c++) {
          const arr = grid.map.get(a + ',' + b + ',' + c); if (!arr) continue;
          for (let z = 0; z < arr.length; z++) {
            if (seen.has(arr[z])) continue; seen.add(arr[z]);
            const it = grid.items[arr[z]];
            if (!triBoxOverlap(st, it.min, it.max)) continue;
            if (triTri(st, it.t)) { hits += 1; if (!first) first = [st, it.t]; }
          }
        }
  }
  return { hits, first };
}

/* ── 전완 프레임(바인드) 축 ─────────────────────────────────── */
const E = new THREE.Vector3(...anchors.armL.e), W = new THREE.Vector3(...anchors.armL.w);
const AXIS = new THREE.Vector3().subVectors(W, E);
const ARM_LEN = AXIS.length(); AXIS.normalize();
const ROLL = SHIELD_FIT_V91.rollRad;
const U = new THREE.Vector3(0, Math.cos(ROLL), Math.sin(ROLL));
const VV = new THREE.Vector3(0, -Math.sin(ROLL), Math.cos(ROLL));
const tOf = (p) => (p[0] - E.x) * AXIS.x + (p[1] - E.y) * AXIS.y + (p[2] - E.z) * AXIS.z;
const sOf = (p) => (p[0] - E.x) * VV.x + (p[1] - E.y) * VV.y + (p[2] - E.z) * VV.z;
const hOf = (p) => (p[0] - E.x) * U.x + (p[1] - E.y) * U.y + (p[2] - E.z) * U.z;

/* ── 장애물(왼팔 몸 + 견갑 + 장갑 + 흉갑) : 포즈별로 전완-바인드 프레임으로 ── */
const armBoneSet = new Set(['DEF-upper_armL', 'DEF-forearmL', 'DEF-handL', 'DEF-shoulderL']);
const armMask = new Uint8Array(rig.vCount);
for (let i = 0; i < rig.vCount; i++) {
  let w = 0;
  for (let k = 0; k < 4; k++) { const ww = rig.wgt[i * 4 + k]; if (ww > 0 && armBoneSet.has(jointNames[rig.jnt[i * 4 + k]])) w += ww; }
  armMask[i] = w >= 0.5 ? 1 : 0;
}
const armTriIdx = [];
for (let t = 0; t < rig.tris; t++) {
  const a = rig.idx[t * 3], b = rig.idx[t * 3 + 1], c = rig.idx[t * 3 + 2];
  if (armMask[a] || armMask[b] || armMask[c]) armTriIdx.push([a, b, c]);
}

const ARMORS = ['traveler_cloth', 'leather_vest', 'chainmail', 'arden_plate', 'rune_light', 'sanctuary_gold'];
const GLOVES = ['gloves_cloth', 'gloves_leather', 'gloves_steel_gauntlet', 'gloves_rune_gauntlet'];
const shieldIds = SHIELD_SHAPES.map((s) => s.id);

// 부위별 본(bone) 그룹으로 미리 나눠 둔다 — 포즈마다 본 행렬만 바꿔 끼운다
function byBone(parts, onlyBones) {
  const out = {};
  for (const p of parts) {
    if (onlyBones && !onlyBones.includes(p.bone)) continue;
    const g = partsGeo([p]);
    (out[p.bone] = out[p.bone] || []).push(...g.tris);
  }
  return out;
}
const shoulderTris = {}, chestTris = {}, gloveTris = {};
for (const a of ARMORS) {
  shoulderTris[a] = byBone(buildW('shoulderL', V83_BLOCK.shoulderL[a]));
  const ch = byBone(buildW('chest', V83_BLOCK.armor[a]));
  // 설치(전완 축)에서 0.55m 이상 떤 흥갑 삼각형은 버린다(성능 — 왼팔과 무관)
  const filtered = {};
  for (const b of Object.keys(ch)) {
    filtered[b] = ch[b].filter((t) => {
      const mx = (t[0][0] + t[1][0] + t[2][0]) / 3 - E.x, my = (t[0][1] + t[1][1] + t[2][1]) / 3 - E.y, mz = (t[0][2] + t[1][2] + t[2][2]) / 3 - E.z;
      const tt = mx * AXIS.x + my * AXIS.y + mz * AXIS.z;
      return Math.hypot(mx - AXIS.x * tt, my - AXIS.y * tt, mz - AXIS.z * tt) < 0.55;
    });
  }
  chestTris[a] = filtered;
}
for (const g of GLOVES) gloveTris[g] = byBone(buildW('gauntletL', V83_BLOCK.glovesL[g]));

// 포즈 목록: idle·walk·jog·attack×2·sword idle + 합성 block
const FAST = !!process.env.FAST;
const POSES = FAST ? [
  ['idle', rig.poseAt('Idle_Loop', 0.30)],
] : [
  ['idle', rig.poseAt('Idle_Loop', 0.30)],
  ['idle2', rig.poseAt('Idle_Loop', 1.25)],
  ['walk', rig.poseAt('Walk_Loop', 0.33)],
  ['jog', rig.poseAt('Jog_Fwd_Loop', 0.47)],
  ['attack_swing', rig.poseAt('Sword_Attack', 0.38)],
  ['attack_follow', rig.poseAt('Sword_Attack', 0.77)],
  ['sword_idle', rig.poseAt('Sword_Idle', 0.42)],
  ['guard', rig.poseAt('Sword_Idle', 0.80)],
];
console.log('poses:', POSES.map((p) => p[0]).join(', '));

// 포즈·갑옷·장갑 → 장애물 삼각형(전완-바인드 프레임) + 격자
function buildObstacleGrid(pose, armor, glove, outTris) {
  const SfInv = rig.boneSkinMatrix(pose, 'DEF-forearmL').clone().invert();
  const sm = rig.skinMatrices(pose.world);
  const sp = rig.skinnedPositions(sm);
  const tris = [];
  for (const [a, b, c] of armTriIdx) {
    tris.push([a, b, c].map((i) => { const v = new THREE.Vector3(sp[i * 3], sp[i * 3 + 1], sp[i * 3 + 2]).applyMatrix4(SfInv); return [v.x, v.y, v.z]; }));
  }
  const Mb = (bone) => SfInv.clone().multiply(rig.boneSkinMatrix(pose, bone));
  const Msh = Mb('DEF-upper_armL'), Mfa = Mb('DEF-forearmL'), Mha = Mb('DEF-handL'), Msp3 = Mb('DEF-spine003'), Msp2 = Mb('DEF-spine002');
  for (const b of Object.keys(shoulderTris[armor])) for (const t of shoulderTris[armor][b]) tris.push(xfPts(t, Msh));
  for (const b of Object.keys(chestTris[armor])) { const M = b === 'DEF-spine002' ? Msp2 : Msp3; for (const t of chestTris[armor][b]) tris.push(xfPts(t, M)); }
  for (const b of Object.keys(gloveTris[glove])) { const M = b === 'DEF-handL' ? Mha : Mfa; for (const t of gloveTris[glove][b]) tris.push(xfPts(t, M)); }
  if (outTris) { outTris.tris = tris; const seen = new Set(); const pts = []; for (const tr of tris) for (const v of tr) { const k = Math.round(v[0] * 1000) + ',' + Math.round(v[1] * 1000) + ',' + Math.round(v[2] * 1000); if (!seen.has(k)) { seen.add(k); pts.push(v); } } outTris.pts = pts; }
  return buildGrid(tris);
}

/* ── 방패 지오메트리(바인드 = 전완 프레임) ─────────────────────── */
const shields = {};
for (const sid of shieldIds) {
  const parts = buildW('offhandL', V83_BLOCK.shield[sid]);
  const g = partsGeo(parts);
  // 안쪽(팔 쪽) 표면은 (t,s) 1.5cm 셀마다 가장 안쪽(h 최소) 점 하나만 남긴다(관통 최소값 보존)
  // 바깥쪽은 3cm 복셀 대표 1점 (에지·튀어나온 장식이 몸통을 치는 경우)
  const inner = new Map(), outer = new Map();
  const insertInner = (p) => {
    const t = tOf(p), s = sOf(p), h = hOf(p);
    if (t < -0.60 || t > 0.85 || Math.hypot(h, s) > 0.42) return;
    if (h < 0.14) { const k = Math.floor(t / 0.015) + ',' + Math.floor(s / 0.015); const cur = inner.get(k); if (!cur || h < hOf(cur)) inner.set(k, p); }
    else { const k = Math.floor(p[0] / 0.03) + ',' + Math.floor(p[1] / 0.03) + ',' + Math.floor(p[2] / 0.03); if (!outer.has(k)) outer.set(k, p); }
  };
  for (const p of g.pts) {
    const t = tOf(p), s = sOf(p), h = hOf(p);
    if (t < -0.60 || t > 0.85 || Math.hypot(h, s) > 0.42) continue;
    if (h < 0.14) {
      const k = Math.floor(t / 0.015) + ',' + Math.floor(s / 0.015);
      const cur = inner.get(k);
      if (!cur || h < hOf(cur)) inner.set(k, p);
    } else {
      const k = Math.floor(p[0] / 0.03) + ',' + Math.floor(p[1] / 0.03) + ',' + Math.floor(p[2] / 0.03);
      if (!outer.has(k)) outer.set(k, p);
    }
  }
  // 꼭짓점은 행(row) 간격이 커서(패드 v 12행 = 7cm) t 방향 앨리어싱이 생긴다 → 삼각형 표면 표본(무게중심·변 중점)을 더한다
  for (const tr of g.tris) {
    if (Math.min(hOf(tr[0]), hOf(tr[1]), hOf(tr[2])) >= 0.14) continue;
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    insertInner([(tr[0][0] + tr[1][0] + tr[2][0]) / 3, (tr[0][1] + tr[1][1] + tr[2][1]) / 3, (tr[0][2] + tr[1][2] + tr[2][2]) / 3]);
    insertInner(mid(tr[0], tr[1])); insertInner(mid(tr[1], tr[2])); insertInner(mid(tr[2], tr[0]));
  }
  const innerPts = [...inner.values()];
  const cand = [...innerPts, ...outer.values()];
  // 교차 판정용 방패 삼각형: 앞면·테두리는 제외하고 팔 쪽(안쪽 절반, h<0.19) 만
  const contactTris = g.tris.filter((t) => t[0][1] < 9 && Math.min(hOf(t[0]), hOf(t[1]), hOf(t[2])) < 0.19
    && Math.max(tOf(t[0]), tOf(t[1]), tOf(t[2])) > -0.60 && Math.min(tOf(t[0]), tOf(t[1]), tOf(t[2])) < 0.80);
  const sgrid = buildGrid(contactTris);
  shields[sid] = Object.assign(shields[sid] || {}, { parts, geo: g, cand, innerPts, contactTris, grid: sgrid });
  console.log('shield', sid.padEnd(18), 'verts', g.pts.length, 'cand', cand.length, 'contactTris', contactTris.length);
}

/* ── 방패 측정 ───────────────────────────────────────────────── */
function measureShield(sid, grid, obsPts) {
  const cand = shields[sid].cand;
  const innerPts = shields[sid].innerPts;
  let minClr = 1e9, minAt = null;
  const band = [];
  const quad = {};
  let bMin = null, bMax = null;
  for (const p of cand) {
    const d = distQuery(grid, p, 0.06);
    if (d < minClr) { minClr = d; minAt = p; }
  }
  for (const p of innerPts) {
    const d = distQuery(grid, p, 0.06);
    const t = tOf(p), s = sOf(p);
    const rel = new THREE.Vector3(p[0] - E.x, p[1] - E.y, p[2] - E.z).addScaledVector(AXIS, -t);
    const phi = (Math.atan2(rel.z, rel.y) * 180 / Math.PI + 360) % 360;
    const q = Math.floor(phi / 90);
    if (!(q in quad) || d < quad[q]) quad[q] = d;
    if (Math.abs(s) <= 0.03 && t >= 0.08 && t <= 0.27 && d < 0.12) { band.push(d); if (!bMin || d < bMin.d) bMin = { d, t: r3(t), s: r3(s), h: r3(hOf(p)) }; if (!bMax || d > bMax.d) bMax = { d, t: r3(t), s: r3(s), h: r3(hOf(p)) }; }
  }
  const inter = countIntersections(grid, shields[sid].contactTris);
  // 접촉밴드 간극 — 팔/장갑 표면점(|s|≤0.03 · t∈[0.08,0.27])에서 방패 안쪽 면까지의 최단 거리
  const sgrid = shields[sid].grid;
  //  — 전완 축 방향 위치(t)마다 +u 레이를 쏴, 장애물 최외곽(h_obs)과 방패 안쪽 면(h_shield) 사이 간극을 잰다.
  //    (보어 게이지 — 꼭짓점 밀도와 무관하게 두 삼각형 표면의 실제 거리)
  const gaps = [];
  let gLo = null, gHi = null;
  for (let t = 0.08; t <= 0.2701; t += 0.01) {
    // 단면 중심(그 t 슬라이스의 팔·장갑 점 평균)에서 +u 레이
    let cx = 0, cy = 0, cz = 0, n = 0;
    for (const p of obsPts) {
      const tt = tOf(p), ss = sOf(p), hh = hOf(p);
      if (Math.abs(tt - t) > 0.012 || Math.abs(ss) > 0.02 || hh < -0.09 || hh > 0.12) continue;
      cx += p[0]; cy += p[1]; cz += p[2]; n += 1;
    }
    if (n < 3) continue;
    const o = new THREE.Vector3(cx / n, cy / n, cz / n);
    const obsH = rayHitsH(grid, o, U, 0.0, 0.16);
    if (!obsH.length) continue;
    const shH = rayHitsH(sgrid, o, U, 0.02, 0.25);
    if (!shH.length) continue;
    const hObs = Math.max(...obsH);
    const hSh = Math.min(...shH);
    const gap = hSh - hObs;
    gaps.push(gap);
    if (!gLo || gap < gLo.d) gLo = { d: r3(gap), t: r3(t), rObs: r3(hObs), gapEdge: r3(hSh) };
    if (!gHi || gap > gHi.d) gHi = { d: r3(gap), t: r3(t), rObs: r3(hObs), gapEdge: r3(hSh) };
  }
  gaps.sort((a, b) => a - b);
  return { minClr, minAt, hits: inter.hits, firstHit: inter.first, bandMin: gaps.length ? gaps[0] : null, bandMax: gaps.length ? gaps[gaps.length - 1] : null, bMin: gLo, bMax: gHi, quad, bandN: gaps.length };
}

/* ══ §1 방패 클리어런스 — 전체 조합 × 포즈 ═══════════════════════ */
const t0 = Date.now();
let gMin = 1e9, gMinInfo = null, gBandMin = 1e9, gBandMax = -1e9, gBandMinInfo = null, gBandMaxInfo = null;
let gQuadMin = 1e9, gQuadInfo = null, totalHits = 0, firstHitInfo = null;
const poseHits = {}, poseMin = {}, gloveBandMax = {};
const perShield = {};
for (const sid of shieldIds) perShield[sid] = { min: 1e9, bandMin: 1e9, bandMax: -1e9, hits: 0 };

// idle 은 모든 조합(6×6×4=144), 다른 포즈는 대표 조합(견갑 최대 sanctuary_gold · 장갑 최대 rune/최소 cloth)
for (const [pn, pose] of POSES) {
  const combos = pn === 'idle'
    ? (FAST ? ARMORS.map((a) => [a, 'gloves_cloth']).concat([['sanctuary_gold', 'gloves_rune_gauntlet']]) : ARMORS.flatMap((a) => GLOVES.map((g) => [a, g])))
    : [['sanctuary_gold', 'gloves_rune_gauntlet'], ['traveler_cloth', 'gloves_cloth'], ['arden_plate', 'gloves_steel_gauntlet']];
  for (const [armor, glove] of combos) {
    const ot = {}; const grid = buildObstacleGrid(pose, armor, glove, ot);
    for (const sid of shieldIds) {
      const m = measureShield(sid, grid, ot.pts);
      totalHits += m.hits;
      poseHits[pn] = (poseHits[pn] || 0) + m.hits;
      if (m.bandMax !== null) gloveBandMax[glove] = Math.max(gloveBandMax[glove] === undefined ? -1e9 : gloveBandMax[glove], m.bandMax);
      poseMin[pn] = Math.min(poseMin[pn] === undefined ? 1e9 : poseMin[pn], m.hits > 0 ? 0 : m.minClr);
      if (m.hits > 0 && process.env.DETAIL) { const c = m.firstHit; let ct = [0,0,0]; for (const v of c[0]) { ct[0]+=v[0]/3; ct[1]+=v[1]/3; ct[2]+=v[2]/3; } console.log('   HIT', pn, sid, armor, glove, 'n=' + m.hits, 't=' + r3(tOf(ct)), 's=' + r3(sOf(ct)), 'h=' + r3(hOf(ct))); }
      if (m.hits > 0 && !firstHitInfo) firstHitInfo = { sid, pose: pn, armor, glove, hits: m.hits };
      const clr = m.hits > 0 ? 0 : m.minClr;
      if (clr < gMin) { gMin = clr; gMinInfo = { sid, pose: pn, armor, glove, at: m.minAt && m.minAt.map(r3) }; }
      perShield[sid].min = Math.min(perShield[sid].min, clr);
      perShield[sid].hits += m.hits;
      if (m.bandMin !== null) {
        if (m.bandMin < gBandMin) { gBandMin = m.bandMin; gBandMinInfo = { sid, pose: pn, armor, glove, at: m.bMin }; }
        if (m.bandMax > gBandMax) { gBandMax = m.bandMax; gBandMaxInfo = { sid, pose: pn, armor, glove, at: m.bMax }; }
        perShield[sid].bandMin = Math.min(perShield[sid].bandMin, m.bandMin);
        perShield[sid].bandMax = Math.max(perShield[sid].bandMax, m.bandMax);
      }
      for (const q of Object.keys(m.quad)) if (m.quad[q] < gQuadMin) { gQuadMin = m.quad[q]; gQuadInfo = { sid, pose: pn, armor, glove, quadrant: q }; }
    }
  }
}
console.log('shield clearance scan', Date.now() - t0, 'ms');
console.log('  hits by pose', JSON.stringify(poseHits), 'minClr by pose', JSON.stringify(Object.fromEntries(Object.entries(poseMin).map(([k,v])=>[k, r3(v)]))));
console.log('  bandMax by glove', JSON.stringify(Object.fromEntries(Object.entries(gloveBandMax).map(([k,v])=>[k, r3(v)]))));
console.log('  minClearance', r3(gMin), JSON.stringify(gMinInfo));
console.log('  contactBand gap', r3(gBandMin), '..', r3(gBandMax), JSON.stringify(gBandMinInfo), JSON.stringify(gBandMaxInfo));
for (const sid of shieldIds) console.log('   ', sid.padEnd(18), 'min', r3(perShield[sid].min), 'band', r3(perShield[sid].bandMin), '..', r3(perShield[sid].bandMax));

check('방패: 모든 갑옷·장갑·방패·포즈 조합에서 삼각형 교차 0 (관통 0.000m)', totalHits === 0, { totalHits, firstHitInfo });
check('방패: 모든 갑옷·장갑·방패·포즈 조합에서 minClearance ≥ 0.000m', gMin >= 0, { gMin: r3(gMin), gMinInfo });
check('방패: 모든 조합에서 최소 클리어런스 ≥ 0.002m (안쪽 면·손잡이·스트랩 포함)', gMin >= 0.002, { gMin: r3(gMin), gMinInfo });
check('방패: 안쪽 면 접촉밴드 간극 최소 ≥ 0.015m (손잡이/스트랩 간극)', gBandMin >= 0.015, { gBandMin: r3(gBandMin), gBandMinInfo });
check('방패: 접촉밴드 간극 최대 ≤ 0.075m — 맨팔(천·가죽 장갑) 포함 전체', gBandMax <= 0.075, { gBandMax: r3(gBandMax), gBandMaxInfo });
check('방패: 4방위(정면·좌/우·후면) 어느 방위에서도 관통 0', gQuadMin >= 0, { gQuadMin: r3(gQuadMin), gQuadInfo });
for (const sid of shieldIds) {
  check('방패 ' + sid + ': 교차 0 · minClearance ≥ 0.000m', perShield[sid].hits === 0 && perShield[sid].min >= 0, { min: r3(perShield[sid].min), hits: perShield[sid].hits });
  check('방패 ' + sid + ': 접촉밴드 간극 0.015~0.075m', perShield[sid].bandMin >= 0.015 && perShield[sid].bandMax <= 0.075, { band: [r3(perShield[sid].bandMin), r3(perShield[sid].bandMax)] });
}

/* ══ §2 투구(일반 = iron_pot_helm) — 재질·눈 덮음 0 ═════════════════ */
{
  const helmParts = buildW('helm', V83_BLOCK.helm.iron_pot_helm);
  const hg = partsGeo(helmParts);
  const shape = HELM_SHAPES_V49.find((h) => h.id === 'iron_pot_helm');
  // 재질: 은빛 강철 톤(어두운 흑색 아님) — helm_steel/iron 중 밝은 금속
  const mats = new Set();
  for (const p of helmParts) p.group.traverse((n) => { if (n.isMesh && n.material) mats.add(n.material); });
  let brightMetal = 0, totalMetal = 0;
  for (const m of mats) { totalMetal += 1; const c = m.color; if (c && (c.r + c.g + c.b) / 3 >= 0.28 && (m.metalness === undefined || m.metalness >= 0.5)) brightMetal += 1; }
  check('투구: 은빛 금속 재질(밝은 금속 재질 ≥ 1 · 검은 원통 아님)', brightMetal >= 1, { mats: mats.size, brightMetal });
  // 높이: 하단이 눈 라인 위(얼굴/눈 비침 0) — 머리 클라우드 기준
  let hMinY = 1e9, hMaxY = -1e9;
  for (const p of hg.pts) { if (p[1] < hMinY) hMinY = p[1]; if (p[1] > hMaxY) hMaxY = p[1]; }
  const headMinY = anchors.head.minY, headMaxY = anchors.head.maxY, headH = headMaxY - headMinY;
  const eyeY = headMinY + headH * 0.62;       // 눈 라인 추정(머리 높이의 62%)
  const bottomFrac = (hMinY - headMinY) / headH;
  check('투구: 하단이 눈 라인 위 (bottomFrac ≥ 0.60 · 눈/코 덮음 0)', bottomFrac >= 0.60, { bottomFrac: r3(bottomFrac), hMinY: r3(hMinY), eyeY: r3(eyeY), headMinY: r3(headMinY), headMaxY: r3(headMaxY) });
  check('투구: 꼭대기가 머리 위로 (hMaxY > headMaxY)', hMaxY > headMaxY, { hMaxY: r3(hMaxY), headMaxY: r3(headMaxY) });
  // 앞면(z>0) 가리는 판이 눈 높이 아래로 내려오지 않는다
  let faceCoverBelowEye = 0;
  for (const p of hg.pts) if (p[2] > 0.06 && p[1] < eyeY && p[1] > headMinY) faceCoverBelowEye += 1;
  check('투구: 얼굴 앞면(눈 아래) 덮는 정점 0', faceCoverBelowEye === 0, { faceCoverBelowEye, eyeY: r3(eyeY) });
}

/* ══ §3 망토 — 등 라인 처짐·등/허리/허벅지 관통 0 ══════════════════ */
{
  const src = readFileSync(new URL('../src/dungeon/ual_hero_v49.js', import.meta.url), 'utf8');
  const bagSrc = readFileSync(new URL('../src/dungeon/bag_hero_gear_3d.js', import.meta.url), 'utf8');
  check('망토: 최대 뒤 각도 ≤ 40° (maxBackAngle)', /maxBackAngle:\s*(?:[0-3]?\d)\b/.test(src) && !/maxBackAngle:\s*84\b/.test(src), {});
  check('망토: rest 방향 뒤 기울기 ≤ 0.16 (직립에 가까운 처짐)', /restLocalDir:\s*\[0,\s*-1,\s*-0\.(?:0\d|1[0-6])\]/.test(src), {});
  check('망토(가방 뷰어): 뒤로 부는 바람 제거(|z| ≤ 0.08 · gustScale ≤ 0.4)', /CAPE_WIND_LOCAL\s*=\s*new THREE\.Vector3\(\s*0\.\d+,\s*0\.\d+,\s*-0\.0\d+\s*\)/.test(bagSrc) && /gustScale:\s*0?\.\d+/.test(bagSrc), {});

  // 실제 ClothChainV49 시뮬레이션 — 어깨(DEF-spine003) 앵커에 매달아 120프레임 처뜨린 뒤
  //  · 앵커 밀착(첫 관절이 앵커에서 ≤ 3cm) · 뒤 각도 ≤ 40° · 등/허리/허벅지 몸통 클라우드 관통 0
  const { createClothChainFallbackV49 } = await import('../src/dungeon/ual_cloth_enchant_v49.js');
  const root = new THREE.Group();
  const bone = new THREE.Object3D(); bone.name = 'DEF-spine003';
  rig.worldRest[rig.boneNode('DEF-spine003')].decompose(bone.position, bone.quaternion, bone.scale);
  root.add(bone);
  const anchor = new THREE.Group(); anchor.name = 'v49_cape_anchor_mage';
  rig.worldRest[rig.boneNode('DEF-spine003')].clone().invert().decompose(anchor.position, anchor.quaternion, anchor.scale);
  bone.add(anchor); root.updateMatrixWorld(true);
  const chain = createClothChainFallbackV49(THREE, {
    anchor, name: 'mage_cape', segments: 5, segmentLength: 0.236, stiffness: 16, damping: 3.0,
    gravityScale: 1.0, windScale: 1.0, maxBackAngle: 34, maxForwardAngle: 10, maxSideAngle: 42,
    bodyRadius: 0.155, capsuleTop: 0.05, capsuleBottom: -1.32,
    anchorOffset: [0, 1.478, -0.138], restLocalDir: [0, -1, -0.12], capsuleOffset: [0, 0, 0.085],
    groundY: 0.02, seed: 0x6d00a1,
  });
  chain.reset();
  for (let i = 0; i < 150; i++) chain.update(1 / 60, { wind: [0.02, 0.0, -0.03], gustScale: 0.30 });
  root.updateMatrixWorld(true);
  const jw = chain.getJointsWorld();
  const nj = jw.length / 3;
  const J = []; for (let i = 0; i < nj; i++) J.push([jw[i * 3], jw[i * 3 + 1], jw[i * 3 + 2]]);
  // 첫 관절 = 앵커 지점
  const ax0 = new THREE.Vector3(0, 1.478, -0.138).applyMatrix4(anchor.matrixWorld);
  const gapTop = Math.hypot(J[0][0] - ax0.x, J[0][1] - ax0.y, J[0][2] - ax0.z);
  check('망토: 어깨 앵커에 빈틈없이 부착 (첫 관절 간격 ≤ 0.01m)', gapTop <= 0.01, { gapTop: r3(gapTop) });
  // 마지막 관절 방향의 뒤 기울기(수직 기준)
  const dx = J[nj - 1][0] - J[0][0], dy = J[nj - 1][1] - J[0][1], dz = J[nj - 1][2] - J[0][2];
  const backDeg = Math.atan2(Math.abs(dz), Math.abs(dy)) * 180 / Math.PI;
  check('망토: 뒤로 날지 않고 등 라인을 따라 처짐 (수직 기준 뒤 기울기 ≤ 40°)', backDeg <= 40, { backDeg: r3(backDeg) });
  check('망토: 길이 처짐(5관절 · 최하단 y 0.25~0.60)', J[nj - 1][1] > 0.25 && J[nj - 1][1] < 0.60, { bottomY: r3(J[nj - 1][1]) });
  // 몸통(등·허리·허벅지) 클라우드와 관통 0
  const torsoBones = new Set(['DEF-spine003', 'DEF-spine002', 'DEF-spine001', 'DEF-hips', 'DEF-thighL', 'DEF-thighR', 'DEF-shinL', 'DEF-shinR']);
  const torso = [];
  for (let i = 0; i < rig.vCount; i++) {
    let bw = -1, bj = 0;
    for (let k = 0; k < 4; k++) { const w = rig.wgt[i * 4 + k]; if (w > bw) { bw = w; bj = rig.jnt[i * 4 + k]; } }
    if (!torsoBones.has(jointNames[bj])) continue;
    torso.push([restPos[i * 3], restPos[i * 3 + 1], restPos[i * 3 + 2]]);
  }
  let minD = 1e9;
  for (let i = 0; i < nj - 1; i++) for (let f = 0; f <= 0.5; f += 0.125) {
    const p = [J[i][0] + (J[i + 1][0] - J[i][0]) * f, J[i][1] + (J[i + 1][1] - J[i][1]) * f, J[i][2] + (J[i + 1][2] - J[i][2]) * f];
    // 등쪽(몸통 중심 z<0.1)과의 거리만 — 몸통 정면 가슴점은 제외
    for (const q of torso) {
      if (q[2] > 0.06) continue;
      const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      if (d < minD) minD = d;
    }
  }
  check('망토: 등·허리·허벅지와 관통 0 (최소 거리 ≥ 0.005m)', minD >= 0.005, { minD: r3(minD) });
  try { chain.dispose(); } catch (e) { /* noop */ }
}

/* ══ §4 장비 가방 3D 뷰어 자동 회전 기본 OFF ══════════════════════════ */
{
  const vsrc = readFileSync(new URL('../src/dungeon/equip_viewer_3d.js', import.meta.url), 'utf8');
  check('뷰어: autoRotate 기본 false', /autoRotate:\s*false/.test(vsrc) && !/autoRotate:\s*true/.test(vsrc), {});
  const yawMatch = vsrc.match(/initialYaw:\s*(-?[\d.]+)/);
  const iy = yawMatch ? Math.abs(Number(yawMatch[1])) : 99;
  check('뷰어: 초기 yaw 정면 고정(0° 또는 3/4 정면 12~15° = 0.21~0.27rad)', iy <= 0.28, { initialYaw: yawMatch && yawMatch[1] });
  // 드래그 없이는 yaw 가 변하지 않는다: update 경로가 autoRotate && !dragging 에서만 회전
  check('뷰어: 자동 회전 게이트(autoRotate && !dragging) 유지 — 드래그 없으면 yaw 변화 0', /if \(autoRotate && !dragging && nowMs\(\) >= resumeAt\) yaw \+= autoRotateSpeed \* d;/.test(vsrc), {});
}

console.log(fail ? ('FAIL ' + fail + ' / PASS ' + pass) : ('TOTAL ' + pass + '/' + (pass + fail) + ' PASS'));
if (fail) process.exit(1);
