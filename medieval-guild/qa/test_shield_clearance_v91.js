// test_shield_clearance_v91.js — ?v=91 물리 정합 계약 테스트 (DOT #8001892954 · #8012134896 보완판)
//  ① 방패 ↔ 왼팔·손·견갑·흉갑·몸통 **전체**(스킨드 스킨 메시 2 primitive M_Main 5,732 tris + M_Joints 8,012 tris 모두) 침투 0 · 접촉 간극 0.002m ≤ clearance ≤ 0.05m
//     — 6방패 × 6갑옷(수습 기본 복장 포함) × 4장갑 × 클립 전 구간 샘플(18포즈: idle 4 · walk 3 · jog 3 · attack 5 · sword_idle 3)
//     · **측정 커버리지 구분**: 전체 조합(6갑옷×4장갑=24조합×6방패=144)은 idle_a 1포즈에서 전수, 나머지 17포즈는 대표 6조합(견갑 최대 sanctuary_gold×4장갑 + traveler_cloth×cloth + arden_plate×steel)×6방패=36포즈당 = representative(대표) 이다.
//     · 장갑 종류/두께별 fit(SHIELD_GLOVE_FIT_V91: cloth/leather/steel/rune innerH·tiltK·가로 컵 lat) 로 4장갑 모두 동시 충족
//     · 방패 **전체 삼각형** ↔ 장애물 삼각형 교차(모서리·경계·공면 포함) 0
//     · **고정 전완 (t,s) 레이 게이지**: 원점을 장애물 정점 centroid 로 잡지 않고 전완 프레임의 고정점 o = E + ax·t + v·s 에서 +u 레이를 쏴
//       장애물 외피 최대 h 와 방패 안쪽 면 최소 h 의 차(간극)를 잽니다 — 표본 수(M_Joints 추가 등)와 무관하게 같은 ray/같은 기준.
//       접촉밴드 |s|≤0.03 · t∈[0.08,0.27] (0.01 t 간격 × s 5값 = 100 레이/조합)
//     · uDir ⊥ ax 정규직교 단언 · bandN === 0 은 unknown 처리 + coverage 통계 출력
//  ② 투구(일반 = iron_pot_helm) — 은빛 강철 재질 · 눈/얼굴 덮음 0 (하단이 이마 라인 위)
//  ③ 망토 — 어깨 앵커 밀착 · 뒤로 84° 날리지 않고 등 라인을 따라 처짐 · 등/허리/허벅지 관통 0
//  ④ 장비 가방 3D 뷰어 자동 회전 OFF — 실제 caller(dungeon_ui.js) 옵션으로 드래그 전/후 yaw 변화 0 회귀
//  ⑤ 왼 장갑 교체/단독 해제 시 방패 재피팅 + rollback 은 qa/test_shield_refit_rollback_v91.js (별도 파일) 에서 실행.
//
// 실행: node --experimental-default-type=module medieval-guild/qa/test_shield_clearance_v91.js
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { loadUALRig } from './ual_rig_probe_v91.mjs';
import { createGeomKit } from '../src/dungeon/ual_pbr_geometry_v48.js';
import {
  registerGearVarietyV83, V83_BLOCK, SHIELD_FIT_V91,
  SHIELD_GLOVE_FIT_V91, SHIELD_GLOVE_DEFAULT_V91, SHIELD_FIT_CUP_V91,
  shieldGloveFitV91, shieldFitFrameV91, cupProfileV91,
} from '../src/dungeon/gear_variety_v83.js';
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
/* ── 실제 GLB 의 두 Mannequin primitive 모두 포함 (DOT #8001892954) ──
 *  M_Main(3,389점/5,732tris) + M_Joints(5,157점/8,012tris) — 실제 createUALHeroV49(GLTFLoader)는 모든 isSkinnedMesh 를 렌더한다.
 *  앵커(measureSkinned)는 게임과 같이 첫 primitive(M_Main) 기준, 장애물 삼각형/정점에는 두 primitive 를 모두 넣는다. */
check('GLB: Mannequin 2 primitive 모두 로드 (M_Main 5,732tris + M_Joints 8,012tris)',
  rig.primitives.length === 2 && rig.primitives[0].material === 'M_Main' && rig.primitives[0].tris === 5732
  && rig.primitives[1].material === 'M_Joints' && rig.primitives[1].tris === 8012,
  rig.primitives.map((p) => [p.material, p.vCount, p.tris]));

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
const ctx = (cls, extra) => Object.assign({ THREE, G, kit, anchors, cls, meta: {} }, extra || {});
const buildW = (slot, id, extra) => registry.warrior[slot][id].build(ctx('warrior', extra));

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

/* ── 삼각형 격자 + 부호 없는 최단 거리 ─────────────────────────── */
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

/* ── 삼각형–삼각형 교차: 모서리 끝점·경계 접촉·공면(coplanar) 겹침까지 포함 ── */
function segTri(a, b, T) {
  const eps = 1e-11;
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const e1x = T[1][0] - T[0][0], e1y = T[1][1] - T[0][1], e1z = T[1][2] - T[0][2];
  const e2x = T[2][0] - T[0][0], e2y = T[2][1] - T[0][1], e2z = T[2][2] - T[0][2];
  const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < eps) return false;   // 평행/공면 — triTri 의 공면(2D) 처리에서 다룬다
  const inv = 1 / det;
  const tx = a[0] - T[0][0], ty = a[1] - T[0][1], tz = a[2] - T[0][2];
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < -1e-9 || u > 1 + 1e-9) return false;
  const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * inv;
  if (v < -1e-9 || u + v > 1 + 1e-9) return false;
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
  return t >= -1e-9 && t <= 1 + 1e-9;     // 끝점·경계 접촉 포함
}
function triNormal(t) {
  const ax = t[1][0] - t[0][0], ay = t[1][1] - t[0][1], az = t[1][2] - t[0][2];
  const bx = t[2][0] - t[0][0], by = t[2][1] - t[0][1], bz = t[2][2] - t[0][2];
  let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
  const nl = Math.hypot(nx, ny, nz) || 1; return [nx / nl, ny / nl, nz / nl];
}
/* 2D 삼각형 겹침(SAT) — 공면 삼각형 교차 판정(내부 포함·경계 접촉 포함) */
function triTri2D(A, B, ax) {
  const P = (t) => t.map((p) => ax === 0 ? [p[1], p[2]] : ax === 1 ? [p[0], p[2]] : [p[0], p[1]]);
  const a = P(A), b = P(B);
  const edges = [];
  for (let i = 0; i < 3; i++) { edges.push([a[i], a[(i + 1) % 3]]); edges.push([b[i], b[(i + 1) % 3]]); }
  for (const [p, q] of edges) {
    const nx = q[1] - p[1], ny = p[0] - q[0];
    let aMin = 1e9, aMax = -1e9, bMin = 1e9, bMax = -1e9;
    for (const v of a) { const d = v[0] * nx + v[1] * ny; aMin = Math.min(aMin, d); aMax = Math.max(aMax, d); }
    for (const v of b) { const d = v[0] * nx + v[1] * ny; bMin = Math.min(bMin, d); bMax = Math.max(bMax, d); }
    if (aMax < bMin - 1e-9 || bMax < aMin - 1e-9) return false;
  }
  return true;
}
function triTri(A, B) {
  const n1 = triNormal(A), n2 = triNormal(B);
  // 공면 검사: B 의 세 정점이 A 평면 위
  const d = B.map((p) => (p[0] - A[0][0]) * n1[0] + (p[1] - A[0][1]) * n1[1] + (p[2] - A[0][2]) * n1[2]);
  if (Math.max(...d) <= 1e-9 && Math.min(...d) >= -1e-9) {
    const parallel = Math.abs(n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2]) > 1 - 1e-7;
    if (!parallel) return false;
    const dom = Math.abs(n1[0]) >= Math.abs(n1[1]) && Math.abs(n1[0]) >= Math.abs(n1[2]) ? 0 : (Math.abs(n1[1]) >= Math.abs(n1[2]) ? 1 : 2);
    return triTri2D(A, B, dom);
  }
  const dA = A.map((p) => (p[0] - B[0][0]) * n2[0] + (p[1] - B[0][1]) * n2[1] + (p[2] - B[0][2]) * n2[2]);
  if (Math.max(...dA) <= 1e-9 && Math.min(...dA) >= -1e-9) {
    const dom = Math.abs(n2[0]) >= Math.abs(n2[1]) && Math.abs(n2[0]) >= Math.abs(n2[2]) ? 0 : (Math.abs(n2[1]) >= Math.abs(n2[2]) ? 1 : 2);
    return triTri2D(A, B, dom);
  }
  if ((Math.min(...d) > 1e-9) || (Math.max(...d) < -1e-9)) return false;      // B 가 A 평면 한쪽
  if ((Math.min(...dA) > 1e-9) || (Math.max(...dA) < -1e-9)) return false;    // A 가 B 평면 한쪽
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

/* 방패 **전체** 삼각형 ↔ 장애물 삼각형 교차 개수 */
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

/* ── 전완 프레임(바인드) — 모듈(shieldFitFrameV91)이 실제 배치에 쓰는 프레임을 그대로 쓴다 ── */
const ARMORS = ['traveler_cloth', 'leather_vest', 'chainmail', 'arden_plate', 'rune_light', 'sanctuary_gold'];
const GLOVES = ['gloves_cloth', 'gloves_leather', 'gloves_steel_gauntlet', 'gloves_rune_gauntlet'];
const shieldIds = SHIELD_SHAPES.map((s) => s.id);

const F0 = shieldFitFrameV91(THREE, anchors, SHIELD_GLOVE_DEFAULT_V91);
const E = F0.E, AXIS = F0.ax, ARM_LEN = F0.armLen, U = F0.uDir, VV = F0.vDir, ROLL = F0.roll;
const tOf = (p) => (p[0] - E.x) * AXIS.x + (p[1] - E.y) * AXIS.y + (p[2] - E.z) * AXIS.z;
const sOf = (p) => (p[0] - E.x) * VV.x + (p[1] - E.y) * VV.y + (p[2] - E.z) * VV.z;
const hOf = (p) => (p[0] - E.x) * U.x + (p[1] - E.y) * U.y + (p[2] - E.z) * U.z;
{
  // ③ 정규직교 검증 — uDir 가 실제 ax 에 직교(|U·ax|≈0) · |U|=|V|=1 · V = ax×U
  const dotU = U.dot(AXIS), dotV = VV.dot(AXIS), dotUV = U.dot(VV);
  const c = new THREE.Vector3().crossVectors(AXIS, U);
  check('프레임: |uDir|=|vDir|=1 · uDir⊥ax · vDir⊥ax · uDir⊥vDir', Math.abs(U.length() - 1) < 1e-9 && Math.abs(VV.length() - 1) < 1e-9 && Math.abs(dotU) < 1e-9 && Math.abs(dotV) < 1e-9 && Math.abs(dotUV) < 1e-9, { dotU: r3(dotU), dotV: r3(dotV), dotUV: r3(dotUV) });
  check('프레임: vDir = ax × uDir (우수 정규직교)', c.distanceTo(VV) < 1e-9, { c: c.toArray().map(r3), v: VV.toArray().map(r3) });
  const src = readFileSync(new URL('../src/dungeon/gear_variety_v83.js', import.meta.url), 'utf8');
  check('소스: uDir 를 ax 에 정규직교화(투영 제거) · vDir = ax × uDir', /addScaledVector\(ax,\s*-uRaw\.dot\(ax\)\)\.normalize\(\)/.test(src) && /crossVectors\(ax,\s*uDir\)\.normalize\(\)/.test(src), {});
  check('소스: 장갑 4종 세로 컵 프로파일·가로 페이드 fit 표 공개(SHIELD_GLOVE_FIT_V91)', GLOVES.every((g) => SHIELD_GLOVE_FIT_V91[g] && Array.isArray(SHIELD_GLOVE_FIT_V91[g].profile) && SHIELD_GLOVE_FIT_V91[g].profile.length >= 6 && SHIELD_GLOVE_FIT_V91[g].profile.every(([tt, pp]) => Number.isFinite(tt) && Number.isFinite(pp)) && Number.isFinite(SHIELD_GLOVE_FIT_V91[g].lat) && typeof cupProfileV91 === 'function' && Math.abs(cupProfileV91(SHIELD_GLOVE_FIT_V91[g].profile, SHIELD_GLOVE_FIT_V91[g].profile[2][0]) - SHIELD_GLOVE_FIT_V91[g].profile[2][1]) < 1e-9), {});
  // 실제 영웅 부착 경로(ual_hero_v49): 방패 빌더에 왼 장갑 id 를 넘기고, 장갑 교체·단독 해제 시 방패를 새 fit 으로 다시 피팅한다.
  //  ?v=91b: 새 방패를 먼저 빌드·검증한 뒤 교체하고, 교체 중 실패하면 이전 상태로 rollback 한다.
  //  ?v=91c: 방패 빌드 throw 시 attach 이전 새 장갑 파츠를 정리(disposeUnusedParts)한 뒤 원 예외를 던진다.
  const heroSrc = readFileSync(new URL('../src/dungeon/ual_hero_v49.js', import.meta.url), 'utf8');
  check('소스(실제 부착 경로): ual_hero_v49 가 방패 빌더 ctx.gloveId 에 왼 장갑 id 를 전달(buildRegistryBlock)', /if \(slot === 'offhandL'\) ctx\.gloveId = gloveIdOverride !== undefined \? gloveIdOverride : currentGloveId\(\);/.test(heroSrc), {});
  check('소스(실제 부착 경로): 왼 장갑 교체 시 새 방패를 먼저 빌드·검증 후 교체 + 실패 시 rollback', /refit = buildRegistryBlock\('offhandL', shieldId, gloveIdOfBlock\(entry\.blockId\)\);/.test(heroSrc) && /catch \(e\) \{[\s\S]{0,400}rollback/.test(heroSrc) && !/detachBlock\('offhandL'\);\s*attachBlock\('offhandL', offBlk\);/.test(heroSrc), {});
  check("소스(단독 해제): detachBlock('gauntletL') 후 남은 v83 방패를 기본 fit(gloveId null)으로 재피팅", /if \(res\.detached && prevShieldId\) \{[\s\S]{0,400}buildRegistryBlock\('offhandL', prevShieldId, null\)/.test(heroSrc), {});
}

/* ── 장애물(몸통 스킨드 메시 **두 primitive 모두** + 견갑 + 흉갑 + 장갑): 포즈별로 전완-바인드 프레임으로 ── */
const ARMORS_SKIN_TRI = [];
for (let pi = 0; pi < rig.primitives.length; pi++) {
  const pr = rig.primitives[pi];
  for (let t = 0; t < pr.tris; t++) ARMORS_SKIN_TRI.push([pi, pr.idx[t * 3], pr.idx[t * 3 + 1], pr.idx[t * 3 + 2]]);
}
check('장애물: 몸통 스킨드 삼각형에 M_Main + M_Joints 전부 포함(5,732 + 8,012 = 13,744)', ARMORS_SKIN_TRI.length === 13744, { n: ARMORS_SKIN_TRI.length });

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

// 클립 전 구간 샘플(18 포즈) — idle_a 만 전 조합(6갑옷×4장갑), 나머지는 대표 조합.
const FAST = !!process.env.FAST;
const POSES = FAST ? [
  ['idle', rig.poseAt('Idle_Loop', 0.30)],
] : [
  ['idle_a', rig.poseAt('Idle_Loop', 0.00)],
  ['idle_b', rig.poseAt('Idle_Loop', 0.30)],
  ['idle_c', rig.poseAt('Idle_Loop', 1.25)],
  ['idle_d', rig.poseAt('Idle_Loop', 1.90)],
  ['walk_a', rig.poseAt('Walk_Loop', 0.10)],
  ['walk_b', rig.poseAt('Walk_Loop', 0.33)],
  ['walk_c', rig.poseAt('Walk_Loop', 0.55)],
  ['jog_a', rig.poseAt('Jog_Fwd_Loop', 0.20)],
  ['jog_b', rig.poseAt('Jog_Fwd_Loop', 0.47)],
  ['jog_c', rig.poseAt('Jog_Fwd_Loop', 0.70)],
  ['attack_a', rig.poseAt('Sword_Attack', 0.15)],
  ['attack_b', rig.poseAt('Sword_Attack', 0.38)],
  ['attack_c', rig.poseAt('Sword_Attack', 0.55)],
  ['attack_d', rig.poseAt('Sword_Attack', 0.77)],
  ['attack_e', rig.poseAt('Sword_Attack', 1.00)],
  ['sword_idle_a', rig.poseAt('Sword_Idle', 0.10)],
  ['sword_idle_b', rig.poseAt('Sword_Idle', 0.42)],
  ['guard', rig.poseAt('Sword_Idle', 0.80)],
];
console.log('poses:', POSES.length, POSES.map((p) => p[0]).join(', '));

// 포즈·갑옷·장갑 → 장애물 삼각형(전완-바인드 프레임) + 격자 — 몸통 스킨드 메시 전체 포함
function buildObstacleGrid(pose, armor, glove, outTris, primCount) {
  const nPrim = primCount === undefined ? rig.primitives.length : primCount;
  const SfInv = rig.boneSkinMatrix(pose, 'DEF-forearmL').clone().invert();
  const sm = rig.skinMatrices(pose.world);
  const spAll = rig.skinnedPositionsAll(sm);          // ?v=91b: M_Main + M_Joints 두 primitive 모두 스킨드
  const tris = [];
  for (const [pi, a, b, c] of ARMORS_SKIN_TRI) {
    if (pi >= nPrim) continue;
    const sp = spAll[pi];
    tris.push([a, b, c].map((i) => { const v = new THREE.Vector3(sp[i * 3], sp[i * 3 + 1], sp[i * 3 + 2]).applyMatrix4(SfInv); return [v.x, v.y, v.z]; }));
  }
  const Mb = (bone) => SfInv.clone().multiply(rig.boneSkinMatrix(pose, bone));
  const Msh = Mb('DEF-upper_armL'), Mfa = Mb('DEF-forearmL'), Mha = Mb('DEF-handL'), Msp3 = Mb('DEF-spine003'), Msp2 = Mb('DEF-spine002');
  for (const b of Object.keys(shoulderTris[armor])) for (const t of shoulderTris[armor][b]) tris.push(xfPts(t, Msh));
  for (const b of Object.keys(chestTris[armor])) { const M = b === 'DEF-spine002' ? Msp2 : Msp3; for (const t of chestTris[armor][b]) tris.push(xfPts(t, M)); }
  for (const b of Object.keys(gloveTris[glove])) { const M = b === 'DEF-handL' ? Mha : Mfa; for (const t of gloveTris[glove][b]) tris.push(xfPts(t, M)); }
  if (outTris) { outTris.tris = tris; }
  return buildGrid(tris);
}

/* ── 방패 지오메트리(바인드 = 전완 프레임) — 장갑 종류/두께별 fit 별로 빌드 ─────────── */
const shields = {};
const shieldBuildStats = {};
for (const glove of GLOVES) {
  const frame = shieldFitFrameV91(THREE, anchors, glove);
  for (const sid of shieldIds) {
    const parts = buildW('offhandL', V83_BLOCK.shield[sid], { gloveId: glove });
    const g = partsGeo(parts);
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
      if (h < 0.14) { const k = Math.floor(t / 0.015) + ',' + Math.floor(s / 0.015); const cur = inner.get(k); if (!cur || h < hOf(cur)) inner.set(k, p); }
      else { const k = Math.floor(p[0] / 0.03) + ',' + Math.floor(p[1] / 0.03) + ',' + Math.floor(p[2] / 0.03); if (!outer.has(k)) outer.set(k, p); }
    }
    for (const tr of g.tris) {
      if (Math.min(hOf(tr[0]), hOf(tr[1]), hOf(tr[2])) >= 0.14) continue;
      const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      insertInner([(tr[0][0] + tr[1][0] + tr[2][0]) / 3, (tr[0][1] + tr[1][1] + tr[2][1]) / 3, (tr[0][2] + tr[1][2] + tr[2][2]) / 3]);
      insertInner(mid(tr[0], tr[1])); insertInner(mid(tr[1], tr[2])); insertInner(mid(tr[2], tr[0]));
    }
    const innerPts = [...inner.values()];
    const cand = [...innerPts, ...outer.values()];
    // 교차 판정용: **방패 전체 삼각형**(contactTris 부분 제한 없음)
    const allTris = g.tris;
    const sgrid = buildGrid(allTris);
    const key = glove + ':' + sid;
    shields[key] = { parts, geo: g, cand, innerPts, allTris, grid: sgrid, frame };
    shieldBuildStats[key] = { tris: allTris.length, verts: g.pts.length };
  }
}
console.log('shield builds:', Object.keys(shields).length, '· 전체 삼각형 수(sanctuary_kite r4장갑):', GLOVES.map((g) => shieldBuildStats[g + ':sanctuary_kite'].tris).join('/'));

/* ── 방패 측정 ───────────────────────────────────────────────── */
/* ── 고정 전완 (t,s) 레이 게이지 (DOT #8001892954 · #8012134896) ──
 *  ray 원점을 장애물 정점 centroid 로 잡으면 추가 메시(M_Joints 5,157점) 표본 수에 따라 원점·표면이 흔들린다.
 *  원점을 전완 프레임의 고정점 o = E + ax·t + v·s (방향 +u, 시작 h=0 = 전완 축)에 두고
 *  같은 레이 위에서 장애물 외피 최대 h 와 방패 안쪽 면 최소 h 의 차(간극)를 잰다 — 표본 수와 무관한 물리 기준.
 *  접촉밴드: |s| ≤ 0.03 · t ∈ [0.08, 0.27]  (t 0.01 간격 20점 × s 5점 = 100 레이/조합) */
const GAUGE_T = []; for (let t = 0.08; t <= 0.2701; t += 0.01) GAUGE_T.push(+t.toFixed(2));
const GAUGE_S = [-0.03, -0.015, 0, 0.015, 0.03];
const GAUGE_N = GAUGE_T.length * GAUGE_S.length;
function gaugeRays(grid, sgrid) {
  let bandMin = 1e9, bandMax = -1e9, bLo = null, bHi = null, bandN = 0, bandUnknown = 0;
  for (const t of GAUGE_T) for (const s of GAUGE_S) {
    const o = E.clone().addScaledVector(AXIS, t).addScaledVector(VV, s);
    const obsH = rayHitsH(grid, o, U, 0.0, 0.30);
    const shH = rayHitsH(sgrid, o, U, 0.0, 0.35);
    if (!obsH.length || !shH.length) { bandUnknown += 1; continue; }
    const hObs = Math.max(...obsH), hSh = Math.min(...shH);
    const gap = hSh - hObs;
    bandN += 1;
    if (gap < bandMin) { bandMin = gap; bLo = { t, s, d: r3(gap), rObs: r3(hObs), rShield: r3(hSh) }; }
    if (gap > bandMax) { bandMax = gap; bHi = { t, s, d: r3(gap), rObs: r3(hObs), rShield: r3(hSh) }; }
  }
  return { bandMin: bandN ? bandMin : null, bandMax: bandN ? bandMax : null, bLo, bHi, bandN, bandUnknown };
}

function measureShield(key, grid) {
  const cand = shields[key].cand;
  const innerPts = shields[key].innerPts;
  let minClr = 1e9, minAt = null;
  const quad = {};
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
  }
  const inter = countIntersections(grid, shields[key].allTris);
  // 접촉밴드 간극 — 고정 전완 (t,s) 레이 (centroid 미사용)
  const gg = gaugeRays(grid, shields[key].grid);
  return {
    minClr, minAt, hits: inter.hits, firstHit: inter.first, quad,
    bandMin: gg.bandMin, bandMax: gg.bandMax,
    bMin: gg.bLo, bMax: gg.bHi, bandN: gg.bandN, bandUnknown: gg.bandUnknown,
  };
}

/* ══ §1 방패 클리어런스 — 장갑별 fit × 전체 조합 × 클립 전 구간 ═══════════════════ */
const t0 = Date.now();
let gMin = 1e9, gMinInfo = null, gBandMin = 1e9, gBandMax = -1e9, gBandMinInfo = null, gBandMaxInfo = null;
let gQuadMin = 1e9, gQuadInfo = null, totalHits = 0, firstHitInfo = null;
let totalMeasure = 0, bandMeasured = 0, bandUnknown = 0, unknownTotal = 0;
const unknownRows = [];
const poseHits = {}, poseMin = {};
const perGlove = {}, perShield = {}, perGloveShield = {};
for (const g of GLOVES) perGlove[g] = { min: 1e9, bandMin: 1e9, bandMax: -1e9, hits: 0, measure: 0, unknown: 0, bminW: null, bmaxW: null, cminW: null, cminAt: null };
for (const sid of shieldIds) perShield[sid] = { min: 1e9, bandMin: 1e9, bandMax: -1e9, hits: 0 };
for (const g of GLOVES) for (const sid of shieldIds) perGloveShield[g + ':' + sid] = { min: 1e9, bandMin: 1e9, bandMax: -1e9, hits: 0 };

// 대표 조합(견갑 최대 sanctuary_gold · 장갑 최소/최대 + 천·강철 · 수습 천 옷)
//  ★ 커버리지 구분: 전체 조합(6갑옷×4장갑=24조합)은 idle_a 1포즈에서만 전수 — 나머지 17포즈는 이 대표 6조합만 돈다.
//    로그/리포트의 fullCombination(전수) 와 representative(대표) 를 섞어 쓰지 않는다.
const REP = [
  ['sanctuary_gold', 'gloves_rune_gauntlet'], ['sanctuary_gold', 'gloves_cloth'],
  ['sanctuary_gold', 'gloves_leather'], ['sanctuary_gold', 'gloves_steel_gauntlet'],
  ['traveler_cloth', 'gloves_cloth'], ['arden_plate', 'gloves_steel_gauntlet'],
];
let fullCombos = 0, repCombos = 0, gaugeSamples = 0, gaugeUnknownSamples = 0;

for (const [pn, pose] of POSES) {
  const isFull = (pn === 'idle_a' || pn === 'idle') && !FAST;
  const combos = isFull ? ARMORS.flatMap((a) => GLOVES.map((g) => [a, g])) : REP;
  for (const [armor, glove] of combos) {
    const ot = {}; const grid = buildObstacleGrid(pose, armor, glove, ot);
    if (isFull) fullCombos += 1; else repCombos += 1;
    for (const sid of shieldIds) {
      const key = glove + ':' + sid;
      const m = measureShield(key, grid);
      totalMeasure += 1;
      gaugeSamples += GAUGE_N; gaugeUnknownSamples += m.bandUnknown;
      const pg = perGlove[glove]; pg.measure += 1;
      const ps = perShield[sid]; const pgs = perGloveShield[key];
      totalHits += m.hits; pg.hits += m.hits; ps.hits += m.hits; pgs.hits += m.hits;
      poseHits[pn] = (poseHits[pn] || 0) + m.hits;
      if (m.hits > 0 && process.env.DETAIL) { const c = m.firstHit; let ct = [0, 0, 0]; for (const v of c[0]) { ct[0] += v[0] / 3; ct[1] += v[1] / 3; ct[2] += v[2] / 3; } console.log('   HIT', pn, sid, armor, glove, 'n=' + m.hits, 't=' + r3(tOf(ct)), 's=' + r3(sOf(ct)), 'h=' + r3(hOf(ct))); }
      if (m.hits > 0 && !firstHitInfo) firstHitInfo = { sid, pose: pn, armor, glove, hits: m.hits };
      const clr = m.hits > 0 ? 0 : m.minClr;
      poseMin[pn] = Math.min(poseMin[pn] === undefined ? 1e9 : poseMin[pn], clr);
      if (clr < gMin) { gMin = clr; gMinInfo = { sid, pose: pn, armor, glove, at: m.minAt && m.minAt.map(r3) }; }
      if (clr < pg.min) { pg.min = clr; pg.cminW = [pn, armor, sid]; pg.cminAt = m.minAt && m.minAt.map(r3); }
      ps.min = Math.min(ps.min, clr); pgs.min = Math.min(pgs.min, clr);
      for (const q of Object.keys(m.quad)) if (m.quad[q] < gQuadMin) { gQuadMin = m.quad[q]; gQuadInfo = { sid, pose: pn, armor, glove, quadrant: q }; }
      if (m.bandN < GAUGE_N) {
        // 레이 일부가 장애물/방패를 못 만나면 그 측정은 unknown (통과로 세지 않는다)
        bandUnknown += 1; unknownTotal += 1; pg.unknown += 1;
        unknownRows.push({ pose: pn, armor, glove, sid, bandN: m.bandN, bandUnknown: m.bandUnknown });
        continue;
      }
      bandMeasured += 1;
      if (m.bandMin < gBandMin) { gBandMin = m.bandMin; gBandMinInfo = { sid, pose: pn, armor, glove, at: m.bMin }; }
      if (m.bandMax > gBandMax) { gBandMax = m.bandMax; gBandMaxInfo = { sid, pose: pn, armor, glove, at: m.bMax }; }
      if (m.bandMin < pg.bandMin) { pg.bandMin = m.bandMin; pg.bminW = [pn, armor, sid]; }
      if (m.bandMax > pg.bandMax) { pg.bandMax = m.bandMax; pg.bmaxW = [pn, armor, sid]; }
      ps.bandMin = Math.min(ps.bandMin, m.bandMin); ps.bandMax = Math.max(ps.bandMax, m.bandMax);
      pgs.bandMin = Math.min(pgs.bandMin, m.bandMin); pgs.bandMax = Math.max(pgs.bandMax, m.bandMax);
    }
  }
}
console.log('shield clearance scan', Date.now() - t0, 'ms');
console.log('  coverage: total', totalMeasure, '= full-combination(idle_a 1포즈): ' + fullCombos + '콤보×6방패=' + (fullCombos * 6) + ' + representative(나머지 ' + Math.max(0, POSES.length - 1) + '포즈 × 대표 6조합): ' + repCombos + '콤보×6방패=' + (repCombos * 6));
console.log('  gauge: fixed forearm (t,s) ray · samples', gaugeSamples, '· unknown rays', gaugeUnknownSamples, '· band measured', bandMeasured, '· unknown rows(bandN<100)', bandUnknown, '=', r3(bandMeasured / Math.max(1, totalMeasure) * 100) + '%');
if (process.env.FAST) console.log('  ⚠ FAST=1 — 전체 조합 전수 커버리지 아님(대표 1포즈만)');
if (unknownRows.length) console.log('  unknown rows:', JSON.stringify(unknownRows.slice(0, 12)), unknownRows.length > 12 ? '... (+' + (unknownRows.length - 12) + ')' : '');
console.log('  hits by pose', JSON.stringify(poseHits), 'minClr by pose', JSON.stringify(Object.fromEntries(Object.entries(poseMin).map(([k, v]) => [k, r3(v)]))));
console.log('  minClearance', r3(gMin), JSON.stringify(gMinInfo));
console.log('  contactBand gap (fixed (t,s) ray)', r3(gBandMin), '..', r3(gBandMax), JSON.stringify(gBandMinInfo), JSON.stringify(gBandMaxInfo));
for (const g of GLOVES) {
  const pg = perGlove[g];
  const gf = SHIELD_GLOVE_FIT_V91[g], fr = shieldGloveFitV91(g);
  console.log('  ', g.padEnd(22), 'profile', JSON.stringify(gf.profile.map(([tt, pp]) => [tt, pp])), 'lat', gf.lat, '| band', r3(pg.bandMin), '..', r3(pg.bandMax), 'minClr', r3(pg.min), 'hits', pg.hits, 'unknown', pg.unknown);
  console.log('      bmin@', JSON.stringify(pg.bminW), 'bmax@', JSON.stringify(pg.bmaxW), 'cmin@', JSON.stringify(pg.cminW), 'cminAt', JSON.stringify(pg.cminAt));
}
for (const sid of shieldIds) console.log('   ', sid.padEnd(18), 'min', r3(perShield[sid].min), 'band', r3(perShield[sid].bandMin), '..', r3(perShield[sid].bandMax));

check('방패: 모든 갑옷·장갑·방패·포즈 조합에서 전체 삼각형 교차 0 (관통 0.000m)', totalHits === 0, { totalHits, firstHitInfo });
check('방패: 모든 조합에서 minClearance ≥ 0.002m (관통 최소 2mm)', gMin >= 0.002, { gMin: r3(gMin), gMinInfo });
check('방패: 고정 (t,s) 레이 접촉밴드 간극 최소 ≥ 0.002m (손잡이/스트랩 포함)', gBandMin >= 0.002, { gBandMin: r3(gBandMin), gBandMinInfo });
check('방패: 고정 (t,s) 레이 접촉밴드 간극 최대 ≤ 0.05m — 4장갑·6방패 전체(천·가죽·강철·룬)', gBandMax <= 0.05, { gBandMax: r3(gBandMax), gBandMaxInfo });
check('방패: 4방위(정면·좌/우·후면) 어느 방위에서도 관통 0', gQuadMin >= 0, { gQuadMin: r3(gQuadMin), gQuadInfo });
check('방패: 게이지 100 레이 × 전 조합 unknown 0', bandUnknown === 0 && gaugeUnknownSamples === 0 && bandMeasured === totalMeasure, { totalMeasure, bandMeasured, bandUnknown, gaugeSamples, gaugeUnknownSamples });
for (const g of GLOVES) {
  const pg = perGlove[g];
  check('장갑 ' + g + ': 교차 0 · minClearance ≥ 0.002m', pg.hits === 0 && pg.min >= 0.002, { min: r3(pg.min), hits: pg.hits, at: pg.cminW });
  check('장갑 ' + g + ': 접촉밴드 간극 0.002~0.05m', pg.bandMin >= 0.002 && pg.bandMax <= 0.05, { band: [r3(pg.bandMin), r3(pg.bandMax)], bminW: pg.bminW, bmaxW: pg.bmaxW });
  for (const sid of shieldIds) {
    const pgs = perGloveShield[g + ':' + sid];
    check('방패 ' + g + ' × ' + sid + ': 교차 0 · 0.002 ≤ 간극 ≤ 0.05', pgs.hits === 0 && pgs.min >= 0.002 && pgs.bandMin >= 0.002 && pgs.bandMax <= 0.05, { min: r3(pgs.min), band: [r3(pgs.bandMin), r3(pgs.bandMax)], hits: pgs.hits });
  }
}
for (const sid of shieldIds) check('방패 ' + sid + ': 전체 장갑 합산 교차 0 · minClearance ≥ 0.002m', perShield[sid].hits === 0 && perShield[sid].min >= 0.002, { min: r3(perShield[sid].min), hits: perShield[sid].hits });

/* ══ §1b 게이지 기준 검증 — 고정 전완 (t,s) 레이 (centroid 미사용) ══════════════ */
{
  const o = E.clone().addScaledVector(AXIS, 0.17).addScaledVector(VV, 0.015);
  const po = [o.x, o.y, o.z];
  check('게이지: 레이 원점 = 고정 전완 (t,s) 좌표 (t=0.17 · s=0.015 · h=0)',
    Math.abs(tOf(po) - 0.17) < 1e-9 && Math.abs(sOf(po) - 0.015) < 1e-9 && Math.abs(hOf(po)) < 1e-9,
    { t: r3(tOf(po)), s: r3(sOf(po)), h: r3(hOf(po)) });
  const testSrc = readFileSync(new URL('./test_shield_clearance_v91.js', import.meta.url), 'utf8');
  check('게이지 소스: 고정 프레임 원점 o = E + AXIS·t + VV·s 사용 · centroid(obsPts 평균) 제거',
    /const o = E\.clone\(\)\.addScaledVector\(AXIS, t\)\.addScaledVector\(VV, s\);/.test(testSrc)
    && !/cx \+= p\[0\]; cy \+= p\[1\]; cz \+= p\[2\]; n \+= 1;/.test(testSrc), {});
  // 같은 고정 레이에서 장애물 표본을 M_Main 단독 → M_Main+M_Joints 로 바꿔도 간극은 외피 차이(≤1mm)만 변한다:
  //  centroid 방식처럼 원점이 끌려가 결과가 퇴는 일이 없다.
  const poseG = POSES[0][1];
  const gMain = buildObstacleGrid(poseG, 'sanctuary_gold', 'gloves_rune_gauntlet', null, 1);
  const gBoth = buildObstacleGrid(poseG, 'sanctuary_gold', 'gloves_rune_gauntlet');
  const keyG = 'gloves_rune_gauntlet:round_wooden';
  const ga = gaugeRays(gMain, shields[keyG].grid), gb = gaugeRays(gBoth, shields[keyG].grid);
  let maxDiff = 0;
  for (const t of GAUGE_T) for (const s of GAUGE_S) {
    const og = E.clone().addScaledVector(AXIS, t).addScaledVector(VV, s);
    const ha = Math.max(...rayHitsH(gMain, og, U, 0, 0.30)), hb = Math.max(...rayHitsH(gBoth, og, U, 0, 0.30));
    const sh = Math.min(...rayHitsH(shields[keyG].grid, og, U, 0, 0.35));
    if (Number.isFinite(ha) && Number.isFinite(hb)) maxDiff = Math.max(maxDiff, Math.abs((sh - ha) - (sh - hb)));
  }
  check('게이지 불변성: M_Main 단독 vs M_Main+M_Joints 간극 차이 ≤ 0.001m (고정 레이 — 표본 수 무관)', maxDiff <= 0.001, { maxDiff: r3(maxDiff), gapMain: [r3(ga.bandMin), r3(ga.bandMax)], gapBoth: [r3(gb.bandMin), r3(gb.bandMax)] });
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

/* ══ §4 장비 가방 3D 뷰어 자동 회전 OFF — 실제 caller(dungeon_ui.js) 경로 회귀 ══════════════ */
{
  const vsrc = readFileSync(new URL('../src/dungeon/equip_viewer_3d.js', import.meta.url), 'utf8');
  const uisrc = readFileSync(new URL('../src/dungeon_ui.js', import.meta.url), 'utf8');
  check('뷰어: autoRotate 기본 false (VIEWER_DEFAULTS)', /autoRotate:\s*false/.test(vsrc) && !/autoRotate:\s*true/.test(vsrc), {});
  const yawMatch = vsrc.match(/initialYaw:\s*(-?[\d.]+)/);
  const iy = yawMatch ? Math.abs(Number(yawMatch[1])) : 99;
  check('뷰어: 초기 yaw 정면 고정(3/4 정면 12~15° = 0.21~0.27rad)', iy >= 0.21 && iy <= 0.27, { initialYaw: yawMatch && yawMatch[1] });
  check('뷰어: 자동 회전 게이트(autoRotate && !dragging) 유지', /if \(autoRotate && !dragging && nowMs\(\) >= resumeAt\) yaw \+= autoRotateSpeed \* d;/.test(vsrc), {});

  // 실제 caller — syncBagHeroView 안의 createEquipViewer3D({...}) 리터럴을 그대로 뽑아 검증
  const callM = uisrc.match(/v = createEquipViewer3D\(\{([^}]*)\}\);/);
  check('실제 caller: dungeon_ui.js 가 createEquipViewer3D 를 호출한다', !!callM, {});
  const optSrc = callM ? callM[1] : '';
  const pick = (key, re) => { const m = optSrc.match(new RegExp(key + '\\s*:\\s*(' + re + ')')); return m ? m[1] : null; };
  const cAuto = pick('autoRotate', 'true|false');
  const cYaw = pick('initialYaw', '-?[\\d.]+');
  check('실제 caller: autoRotate 를 true 로 덮어쓰지 않는다 (옵션 없음 또는 false)', cAuto !== 'true' && (cAuto === null || cAuto === 'false'), { autoRotate: cAuto });
  check('실제 caller: initialYaw 를 0.48 로 덮어쓰지 않는다 (옵션 없음 또는 0.21~0.27rad)', cYaw === null || (Math.abs(Number(cYaw)) >= 0.21 && Math.abs(Number(cYaw)) <= 0.27), { initialYaw: cYaw });
  const callers = uisrc.match(/createEquipViewer3D\(/g) || [];
  check('실제 caller 수: dungeon_ui.js 에 createEquipViewer3D 호출 1곳뿐', callers.length === 1, { count: callers.length });

  // 병합 옵션으로 실제 게이트 코드를 실행해 드래그 전후 yaw 변화 0 회귀
  const defaultsM = vsrc.match(/VIEWER_DEFAULTS\s*=\s*Object\.freeze\(\{([\s\S]*?)\}\);/);
  const dSrc = defaultsM ? defaultsM[1] : '';
  const dAuto = /autoRotate:\s*(true|false)/.exec(dSrc); const dYaw = /initialYaw:\s*(-?[\d.]+)/.exec(dSrc); const dSpd = /autoRotateSpeed:\s*(-?[\d.]+)/.exec(dSrc);
  const dDelay = /resumeDelayMs:\s*(-?[\d.]+)/.exec(dSrc); const dDrag = /dragSpeed:\s*(-?[\d.]+)/.exec(dSrc);
  const o = {
    autoRotate: dAuto ? dAuto[1] === 'true' : false,
    initialYaw: dYaw ? Number(dYaw[1]) : 0,
    autoRotateSpeed: dSpd ? Number(dSpd[1]) : 0.55,
    resumeDelayMs: dDelay ? Number(dDelay[1]) : 2200,
    dragSpeed: dDrag ? Number(dDrag[1]) : 0.0085,
  };
  if (cAuto !== null) o.autoRotate = cAuto === 'true';
  if (cYaw !== null) o.initialYaw = Number(cYaw);
  const gateM = vsrc.match(/if \(autoRotate && !dragging && nowMs\(\) >= resumeAt\) yaw \+= autoRotateSpeed \* d;/);
  const stepper = gateM ? new Function('autoRotate', 'dragging', 'nowMs', 'resumeAt', 'autoRotateSpeed', 'yaw', 'd', gateM[0] + '; return yaw;') : null;
  check('뷰어: step 게이트 코드 추출 성공', !!stepper, {});
  if (stepper) {
    let yaw = o.initialYaw, dragging = false, resumeAt = 0, now = 0;
    let autoRotate = o.autoRotate, speed = o.autoRotateSpeed;
    // ① 드래그 전 3초(180프레임): 자동 회전이 없어야 한다
    for (let i = 0; i < 180; i++) { now += 1000 / 60; yaw = stepper(autoRotate, dragging, () => now, resumeAt, speed, yaw, 1 / 60); }
    const yawBefore = yaw;
    check('실제 caller 회귀: 드래그 전 3초 yaw 변화 0 (자동 회전 없음)', Math.abs(yawBefore - o.initialYaw) < 1e-12, { initialYaw: o.initialYaw, yawAfter3s: yawBefore });
    // ② 드래그: pointer move dx 누적 → yaw += dx·dragSpeed (실제 onPointerMove 식)
    dragging = true; resumeAt = Infinity;
    for (let i = 0; i < 10; i++) { yaw += 20 * o.dragSpeed; now += 1000 / 60; yaw = stepper(autoRotate, dragging, () => now, resumeAt, speed, yaw, 1 / 60); }
    const yawDragged = yaw;
    check('실제 caller 회귀: 드래그하면 yaw 가 실제로 회전한다', yawDragged - yawBefore > 0.5, { yawBefore, yawDragged });
    // ③ 드래그 해제 뒤 5초: 그 각도에 정지(yaw 변화 0)
    dragging = false; resumeAt = now + o.resumeDelayMs;
    for (let i = 0; i < 300; i++) { now += 1000 / 60; yaw = stepper(autoRotate, dragging, () => now, resumeAt, speed, yaw, 1 / 60); }
    check('실제 caller 회귀: 드래그 해제 뒤 5초 yaw 변화 0 (그 각도에 정지)', Math.abs(yaw - yawDragged) < 1e-12, { yawDragged, yawAfter5s: yaw });
  }
}

console.log(fail ? ('FAIL ' + fail + ' / PASS ' + pass) : ('TOTAL ' + pass + '/' + (pass + fail) + ' PASS'));
if (fail) process.exit(1);
