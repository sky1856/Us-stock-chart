// town_v48_arden_kit.js — 《다크 솔트》 아르덴 성 v4.8 실사 마을 보조 키트 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────
// town_v45.js(아르덴 성 큰 실사 마을) 전용 보조 모듈 — 기존 dungeon3d.js·town_core_v4.js 는 건드리지 않는다.
//   · CC0 실사 PBR 팩(src/dungeon/tex-v46/ · 512 WebP) 지연 로더 — 재질은 마을 소유(ownMaterial),
//     텍스처는 모듈 캐시 공유(해제 대상 아님). 로드가 끝나면 map/normal/roughness 를 바인딩한다.
//   · 절차 알파 잎 클러스터 DataTexture(참나무 넓은 잎 / 소나무 바늘) — 마을 인스턴스 소유(ownTexture).
//   · 비대칭 분기 줄기(원뿔대 머지 1지오메트리) + 교차 알파 카드 InstancedMesh 실사 참나무·소나무 생성기.
//      (darkchoco_v48_visuals.js 의 골격·잎 패턴을 마을 전용으로 이식 — Math.random 금지·시드 결정론)
// ─────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { TAU, clamp, lerp, rng32 } from './town_core_v4.js';

/* ═══════════════════════════════════════════════════════════════
   1) CC0 PBR 팩 지연 로더 (tex-v46 = pbr-pack-v45)
   ═══════════════════════════════════════════════════════════════ */
export const ARDEN_PBR_INFO = Object.freeze({
  stone_slab_wet: Object.freeze({ maps: ['diff', 'nor', 'rough'], tile: 2.6 }),
  rock_wall_broken: Object.freeze({ maps: ['diff', 'nor', 'rough'], tile: 2.4 }),
  cobble_moss_ruin: Object.freeze({ maps: ['diff', 'nor', 'rough'], tile: 2.0 }),
  ground_mud_gravel: Object.freeze({ maps: ['diff', 'nor', 'rough'], tile: 2.4 }),
  forest_floor_leaves: Object.freeze({ maps: ['diff', 'nor', 'rough'], tile: 3.2 }),
  dark_rock_volcanic: Object.freeze({ maps: ['diff', 'nor', 'rough'], tile: 2.6 }),
  planks_old_oak: Object.freeze({ maps: ['diff', 'nor', 'rough'], tile: 1.5 }),
  bark_oak_rough: Object.freeze({ maps: ['diff', 'nor', 'rough'], tile: 1.25 }),
  roof_slate_medieval: Object.freeze({ maps: ['diff', 'nor', 'rough'], tile: 1.5 }),
  metal_iron_rusty: Object.freeze({ maps: ['diff', 'nor', 'rough', 'metal'], tile: 1.2 }),
  metal_gold_hammered: Object.freeze({ maps: ['diff', 'nor', 'rough', 'metal'], tile: 1.0 }),
  leather_brown: Object.freeze({ maps: ['diff', 'nor', 'rough'], tile: 0.9 })
});
export const ARDEN_PBR_IDS = Object.freeze(Object.keys(ARDEN_PBR_INFO));

let _pbrPromise = null;
const _pbrSets = {};

function _baseUrl() {
  try { return new URL('./tex-v46/', import.meta.url).href; } catch (e) { return './tex-v46/'; }
}

/** 모듈 캐시 공유 PBR 세트 로드(1회). 실패한 맵은 조용히 건너뛴다. */
export function loadArdenPBR() {
  if (_pbrPromise) return _pbrPromise;
  _pbrPromise = new Promise(function (resolve) {
    const loader = new THREE.TextureLoader();
    const base = _baseUrl();
    const jobs = [];
    let left = 0, done = false;
    function finish() { if (done) return; done = true; resolve(_pbrSets); }
    for (const id of ARDEN_PBR_IDS) {
      const info = ARDEN_PBR_INFO[id];
      const set = _pbrSets[id] = _pbrSets[id] || {};
      for (const kind of info.maps) {
        left += 1;
        const url = base + id + '/' + id + '_' + kind + '.webp';
        jobs.push(url);
        try {
          loader.load(url, function (tex) {
            try {
              tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
              tex.anisotropy = 4;
              tex.colorSpace = kind === 'diff' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
              tex.needsUpdate = true;
            } catch (e) { /* noop */ }
            set[kind] = tex;
            left -= 1; if (left <= 0) finish();
          }, undefined, function () {
            set[kind] = null;
            left -= 1; if (left <= 0) finish();
          });
        } catch (e) { left -= 1; set[kind] = null; if (left <= 0) finish(); }
      }
    }
    if (left <= 0) finish();
    // 안전 타임아웃 — 네트워크가 막혀도 마을 생성은 진행(절차 텍스처만으로 렌더)
    setTimeout(finish, 12000);
  });
  return _pbrPromise;
}

export function ardenPBRLoaded() { return Object.keys(_pbrSets).length > 0; }
export function ardenPBRTexture(id, kind) { const s = _pbrSets[id]; return s ? (s[kind] || null) : null; }

/** 마을 소유 PBR 재질 생성 — 로드 완료 시 맵을 바인딩. (ownMaterial → disposeObject 가 1회 해제) */
export function makeArdenPBRMat(name, pbrId, params, pending) {
  const m = new THREE.MeshStandardMaterial(Object.assign({ name: name, metalness: 0.0, roughness: 1.0 }, params || {}));
  m.userData.ownMaterial = true;
  m.userData.pbrId = pbrId;
  const ns = (params && params.normalScale !== undefined) ? params.normalScale : 1.0;
  m.normalScale = new THREE.Vector2(ns, ns);
  const p = loadArdenPBR().then(function (sets) {
    const s = sets[pbrId];
    if (!s || !m || (m.userData && m.userData.ownDisposed)) return;
    if (s.diff) { m.map = s.diff; }
    if (s.nor) { m.normalMap = s.nor; m.normalScale = new THREE.Vector2(ns, ns); }
    if (s.rough) { m.roughnessMap = s.rough; }
    if (s.metal) { m.metalnessMap = s.metal; }
    m.needsUpdate = true;
  });
  if (pending) pending.push(p);
  return m;
}

export function ardenTile(id) { const i = ARDEN_PBR_INFO[id]; return i ? i.tile : 2.0; }

/* ═══════════════════════════════════════════════════════════════
   2) 절차 알파 잎 클러스터 DataTexture (참나무 · 소나무)
   ═══════════════════════════════════════════════════════════════ */
function leafTextureSeed(species) {
  if (species === 'oak') return 0x0a4b51;
  if (species === 'pine') return 0x0b1e7c;
  return 0;
}

export function generateLeafTextureData(species, size) {
  const S = size || 128;
  const rng = rng32((leafTextureSeed(species) ^ ((S * 2654435761) >>> 0)) >>> 0);
  const data = new Uint8Array(S * S * 4);
  const prims = [];
  const addEllipse = function (cx, cy, rx, ry, rot, r, g, b) { prims.push({ kind: 'ellipse', cx: cx, cy: cy, rx: rx, ry: ry, rot: rot, r: r, g: g, b: b }); };
  const addLine = function (x0, y0, x1, y1, hw, r, g, b) { prims.push({ kind: 'line', x0: x0, y0: y0, x1: x1, y1: y1, hw: hw, r: r, g: g, b: b }); };

  if (species === 'oak') {
    // 참나무 — 넓은 잎 클러스터 카드: 8개 잎 뭉치가 겹쳐 빽빽한 수관 덩어리
    const clumpN = 8;
    const clumps = [];
    for (let c = 0; c < clumpN; c += 1) {
      const a = (c / clumpN) * TAU + rng() * 0.7;
      const rr = c === 0 ? 0.05 : 0.16 + rng() * 0.21;
      const cx = clamp(0.5 + Math.cos(a) * rr, 0.14, 0.86);
      const cy = clamp(0.5 + Math.sin(a) * rr * 0.9, 0.14, 0.86);
      clumps.push([cx, cy]);
      addLine(0.5, 0.5, cx, cy, 0.007, 0.05, 0.038, 0.022);
    }
    for (let c = 0; c < clumps.length; c += 1) {
      const ccx = clumps[c][0], ccy = clumps[c][1];
      const leaves = 17 + Math.floor(rng() * 5);
      for (let i = 0; i < leaves; i += 1) {
        const a = rng() * TAU, rad = Math.sqrt(rng()) * 0.150;
        const cx = clamp(ccx + Math.cos(a) * rad, 0.06, 0.94);
        const cy = clamp(ccy + Math.sin(a) * rad * 0.92, 0.06, 0.94);
        const rx = 0.050 + rng() * 0.040;
        const ry = 0.025 + rng() * 0.022;
        const rot = rng() * Math.PI;
        const shade = 0.60 + rng() * 0.62;
        addEllipse(cx, cy, rx, ry, rot, 0.045 * shade + rng() * 0.02, 0.140 * shade + rng() * 0.045, 0.024 * shade);
      }
    }
  } else {
    // 소나무 — 바늘 가지 카드: 아래 중심에서 6개 가지가 부채꼴로 뻗고 바늘쌍이 빽빽하다
    const branchN = 6;
    for (let b = 0; b < branchN; b += 1) {
      const ang = Math.PI / 2 + (b - (branchN - 1) / 2) * 0.42 + (rng() - 0.5) * 0.18;
      const len = 0.56 + rng() * 0.24;
      const bx0 = 0.5, by0 = 0.05;
      const bx1 = clamp(bx0 + Math.cos(ang) * len, 0.05, 0.95);
      const by1 = clamp(by0 + Math.sin(ang) * len, 0.04, 0.96);
      addLine(bx0, by0, bx1, by1, 0.008, 0.085, 0.055, 0.03);
      const dx = bx1 - bx0, dy = by1 - by0;
      const L = Math.hypot(dx, dy) || 1e-6;
      const ux = dx / L, uy = dy / L;
      const px = -uy, py = ux;
      const pairN = 26 + Math.floor(rng() * 8);
      for (let i = 0; i < pairN; i += 1) {
        const f = 0.10 + (i / pairN) * 0.90;
        const ox = bx0 + dx * f, oy = by0 + dy * f;
        const spread = (0.5 + rng() * 0.25) * (1.05 - 0.45 * f);
        for (const side of [-1, 1]) {
          const sl = 0.085 + rng() * 0.07;
          const aa = spread * side * (0.7 + rng() * 0.5);
          const nx = ux * Math.cos(aa) + px * Math.sin(aa) * side;
          const ny = uy * Math.cos(aa) + py * Math.sin(aa);
          const shade = 0.62 + rng() * 0.55;
          addLine(ox, oy, clamp(ox + nx * sl, 0.03, 0.97), clamp(oy + ny * sl, 0.03, 0.97),
            0.0095 + rng() * 0.0042,
            0.024 * shade + rng() * 0.012, 0.102 * shade + rng() * 0.036, 0.052 * shade);
        }
      }
    }
    for (let i = 0; i < 26; i += 1) {
      const a = Math.PI / 2 + (rng() - 0.5) * 1.5;
      const sl = 0.10 + rng() * 0.10;
      const shade = 0.65 + rng() * 0.5;
      addLine(0.5, 0.08, clamp(0.5 + Math.cos(a) * sl, 0.04, 0.96), clamp(0.08 + Math.sin(a) * sl, 0.04, 0.96),
        0.0095 + rng() * 0.0040, 0.024 * shade, 0.105 * shade + rng() * 0.03, 0.055 * shade);
    }
  }

  let covered = 0;
  for (let py = 0; py < S; py += 1) {
    const v = (py + 0.5) / S;
    for (let px = 0; px < S; px += 1) {
      const u = (px + 0.5) / S;
      let alpha = 0, cr = 0, cg = 0, cb = 0;
      for (let k = 0; k < prims.length; k += 1) {
        const p = prims[k];
        let cov = 0;
        if (p.kind === 'ellipse') {
          const dx = u - p.cx, dy = v - p.cy;
          const cosR = Math.cos(p.rot), sinR = Math.sin(p.rot);
          const lx = dx * cosR + dy * sinR;
          const ly = -dx * sinR + dy * cosR;
          const q = Math.sqrt((lx / p.rx) * (lx / p.rx) + (ly / p.ry) * (ly / p.ry));
          const edgePx = Math.min(p.rx, p.ry) * S;
          cov = clamp((1 - q) * edgePx + 0.5, 0, 1);
        } else {
          const vx = p.x1 - p.x0, vy = p.y1 - p.y0;
          const len2 = vx * vx + vy * vy || 1e-9;
          const tt = clamp(((u - p.x0) * vx + (v - p.y0) * vy) / len2, 0, 1);
          const dx = u - (p.x0 + vx * tt), dy = v - (p.y0 + vy * tt);
          const dist = Math.hypot(dx, dy);
          cov = clamp((p.hw - dist) * S + 0.5, 0, 1);
        }
        if (cov > 0) {
          const newAlpha = alpha + cov * (1 - alpha);
          if (newAlpha > 1e-6) {
            const wOld = (alpha * (1 - cov)) / newAlpha;
            const wNew = cov / newAlpha;
            cr = cr * wOld + p.r * wNew;
            cg = cg * wOld + p.g * wNew;
            cb = cb * wOld + p.b * wNew;
          }
          alpha = newAlpha;
        }
      }
      const idx = (py * S + px) * 4;
      const a8 = Math.round(clamp(alpha, 0, 1) * 255);
      data[idx] = Math.round(clamp(Math.pow(clamp(cr, 0, 1), 1 / 2.2), 0, 1) * 255);
      data[idx + 1] = Math.round(clamp(Math.pow(clamp(cg, 0, 1), 1 / 2.2), 0, 1) * 255);
      data[idx + 2] = Math.round(clamp(Math.pow(clamp(cb, 0, 1), 1 / 2.2), 0, 1) * 255);
      data[idx + 3] = a8;
      if (a8 > 127) covered += 1;
    }
  }
  return { species: species, size: S, data: data, covered: covered };
}

/** 교차 알파 카드 3장(수직 60° 간격 + 살짝 기울임) — InstancedMesh 공용 지오메트리 */
function createLeafCardGeometry() {
  const positions = [], normals = [], uvs = [], indices = [];
  const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];
  const tilts = [0.0, 0.2, -0.18];
  const corners = [[-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0]];
  for (let c = 0; c < angles.length; c += 1) {
    const a = angles[c], ca = Math.cos(a), sa = Math.sin(a);
    const tx = tilts[c], ct = Math.cos(tx), st = Math.sin(tx);
    const base = c * 4;
    for (let k = 0; k < 4; k += 1) {
      const lx = corners[k][0], ly = corners[k][1], lz = corners[k][2];
      const y1 = ly * ct - lz * st;
      const z1 = ly * st + lz * ct;
      const x2 = lx * ca + z1 * sa;
      const z2 = -lx * sa + z1 * ca;
      positions.push(x2, y1 + 0.5, z2);
      normals.push(ct * sa, -st, ct * ca);
    }
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/* ── 나무 골격용 순수 벡터 헬퍼 (THREE 할당 없이 결정론 생성) ── */
const pv = function (x, y, z) { return { x: x, y: y, z: z }; };
const pAdd = function (a, b) { return pv(a.x + b.x, a.y + b.y, a.z + b.z); };
const pScale = function (a, s) { return pv(a.x * s, a.y * s, a.z * s); };
const pLen = function (a) { return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z) || 1e-9; };
const pNorm = function (a) { const l = pLen(a); return pv(a.x / l, a.y / l, a.z / l); };
const pDir = function (az, elev) { return pv(Math.cos(az) * Math.cos(elev), Math.sin(elev), Math.sin(az) * Math.cos(elev)); };
function jitterDir(rng, dir, amount) {
  return pNorm(pv(dir.x + (rng() - 0.5) * amount, dir.y + (rng() - 0.5) * amount * 0.7, dir.z + (rng() - 0.5) * amount));
}
function trunkPointAt(nodes, t) {
  const total = nodes.length;
  const f = clamp(t, 0, 1) * total;
  const i = Math.min(total - 1, Math.floor(f));
  const lf = f - i;
  const n = nodes[i];
  return { p: pAdd(n.a, pScale(pv(n.b.x - n.a.x, n.b.y - n.a.y, n.b.z - n.a.z), lf)), r: lerp(n.ra, n.rb, lf) };
}
function addSeg(list, a, b, ra, rb, radial, hSeg) { list.push({ a: a, b: b, ra: Math.max(0.012, ra), rb: Math.max(0.008, rb), radial: radial, hSeg: hSeg }); }
function addCluster(list, pos, rng, cardMin, cardMax, height) {
  const yNorm = clamp(pos.y / Math.max(0.001, height), 0, 1);
  list.push({
    x: pos.x, y: pos.y, z: pos.z,
    yaw: rng() * TAU, tiltX: (rng() - 0.5) * 0.62, tiltZ: (rng() - 0.5) * 0.62,
    scale: lerp(cardMin, cardMax, rng()), phase: rng() * TAU,
    weight: 0.35 + 0.65 * yNorm * yNorm, shade: rng()
  });
}

export const ARDEN_TREE_SPECS = Object.freeze({
  oak: Object.freeze({
    heightM: Object.freeze([5.8, 7.8]), trunkRadiusM: Object.freeze([0.26, 0.38]), trunkRatio: Object.freeze([0.40, 0.50]),
    limbs: Object.freeze([4, 6]), leafClusters: Object.freeze([18, 48]), leafCardM: Object.freeze([1.7, 2.5]),
    tint: Object.freeze({ base: Object.freeze([0.52, 0.66, 0.46]), spread: Object.freeze([0.10, 0.09, 0.07]) })
  }),
  pine: Object.freeze({
    heightM: Object.freeze([8.2, 11.6]), trunkRadiusM: Object.freeze([0.20, 0.28]), trunkRatio: Object.freeze([0.95, 1.0]),
    limbs: Object.freeze([8, 10]), leafClusters: Object.freeze([20, 64]), leafCardM: Object.freeze([1.15, 1.65]),
    tint: Object.freeze({ base: Object.freeze([0.46, 0.62, 0.54]), spread: Object.freeze([0.08, 0.08, 0.06]) })
  })
});

function buildTreeSkeleton(species, rng) {
  const spec = ARDEN_TREE_SPECS[species];
  const segments = [], clusters = [];
  const H = lerp(spec.heightM[0], spec.heightM[1], rng());
  const R = lerp(spec.trunkRadiusM[0], spec.trunkRadiusM[1], rng());
  const cardMin = spec.leafCardM[0], cardMax = spec.leafCardM[1];

  if (species === 'oak') {
    const leanAz = rng() * TAU;
    const lean = lerp(0.05, 0.13, rng());
    let p = pv(0, 0, 0);
    let dir = pNorm(pv(Math.cos(leanAz) * lean, 1, Math.sin(leanAz) * lean));
    const trunkH = H * lerp(spec.trunkRatio[0], spec.trunkRatio[1], rng());
    const nodes = [];
    let r = R;
    const segCount = 4;
    for (let i = 0; i < segCount; i += 1) {
      const segLen = trunkH / segCount;
      const q = pAdd(p, pScale(dir, segLen));
      nodes.push({ a: p, b: q, ra: r, rb: r * 0.87 });
      addSeg(segments, p, q, r, r * 0.87, i < 2 ? 9 : 7, i < 2 ? 2 : 1);
      r *= 0.87;
      dir = pNorm(pv(dir.x + (rng() - 0.5) * 0.46 + Math.cos(leanAz) * 0.10, 1, dir.z + (rng() - 0.5) * 0.46 + Math.sin(leanAz) * 0.10));
      p = q;
    }
    const limbN = spec.limbs[0] + Math.floor(rng() * (spec.limbs[1] - spec.limbs[0] + 1));
    for (let i = 0; i < limbN; i += 1) {
      const tAt = clamp(lerp(0.5, 0.99, (i + 0.5) / limbN) + (rng() - 0.5) * 0.1, 0.42, 1);
      const at = trunkPointAt(nodes, tAt);
      const az = leanAz + i * 2.399963 + (rng() - 0.5) * 0.9;
      const elev = lerp(0.5, 1.0, rng());
      const len = H * lerp(0.25, 0.4, rng()) * (1 - 0.22 * tAt);
      const ldir = pDir(az, elev);
      const mid = pAdd(at.p, pScale(ldir, len * 0.55));
      mid.y += len * 0.07;
      const end = pAdd(mid, pScale(pNorm(pv(ldir.x + (rng() - 0.5) * 0.3, ldir.y + 0.42, ldir.z + (rng() - 0.5) * 0.3)), len * 0.45));
      const r0 = at.r * 0.62;
      addSeg(segments, at.p, mid, r0, r0 * 0.64, 6, 1);
      addSeg(segments, mid, end, r0 * 0.64, r0 * 0.34, 5, 1);
      addCluster(clusters, pAdd(end, pv((rng() - 0.5) * 0.8, 0.35 + rng() * 0.5, (rng() - 0.5) * 0.8)), rng, cardMin, cardMax, H);
      addCluster(clusters, pAdd(mid, pv((rng() - 0.5) * 0.7, 0.3 + rng() * 0.5, (rng() - 0.5) * 0.7)), rng, cardMin * 0.9, cardMax * 0.95, H);
      addCluster(clusters, pAdd(at.p, pScale(pv(mid.x - at.p.x, mid.y - at.p.y, mid.z - at.p.z), 0.45)), rng, cardMin * 0.78, cardMax * 0.85, H);
      const subN = 1 + (rng() < 0.55 ? 1 : 0);
      for (let s = 0; s < subN; s += 1) {
        const sb = pAdd(mid, pScale(pv(end.x - mid.x, end.y - mid.y, end.z - mid.z), 0.25 + rng() * 0.4));
        const sdir = jitterDir(rng, pNorm(pv(ldir.x, ldir.y + 0.5, ldir.z)), 1.3);
        const send = pAdd(sb, pScale(sdir, len * lerp(0.34, 0.5, rng())));
        addSeg(segments, sb, send, r0 * 0.34, r0 * 0.16, 4, 1);
        addCluster(clusters, pAdd(send, pv((rng() - 0.5) * 0.6, 0.2 + rng() * 0.4, (rng() - 0.5) * 0.6)), rng, cardMin * 0.85, cardMax, H);
      }
    }
    const top = trunkPointAt(nodes, 1).p;
    for (let k = 0; k < 3; k += 1) addCluster(clusters, pAdd(top, pv((rng() - 0.5) * 1.5, 0.4 + rng() * 0.6, (rng() - 0.5) * 1.5)), rng, cardMin, cardMax, H);
  } else {
    const bendAz = rng() * TAU;
    let p = pv(0, 0, 0);
    let dir = pNorm(pv(Math.cos(bendAz) * 0.06, 1, Math.sin(bendAz) * 0.06));
    const trunkH = H * lerp(spec.trunkRatio[0], spec.trunkRatio[1], rng());
    const nodes = [];
    let r = R;
    const segCount = 5;
    for (let i = 0; i < segCount; i += 1) {
      const segLen = trunkH / segCount;
      const q = pAdd(p, pScale(dir, segLen));
      nodes.push({ a: p, b: q, ra: r, rb: r * 0.82 });
      addSeg(segments, p, q, r, r * 0.82, i < 2 ? 8 : 7, 2);
      r *= 0.82;
      const wob = (i % 2 === 0 ? 1 : -1) * (0.10 + rng() * 0.12);
      dir = pNorm(pv(dir.x + Math.cos(bendAz + i) * wob, 1, dir.z + Math.sin(bendAz + i) * wob));
      p = q;
    }
    const levels = spec.limbs[0] + Math.floor(rng() * (spec.limbs[1] - spec.limbs[0] + 1));
    for (let lv = 0; lv < levels; lv += 1) {
      const tAt = lerp(0.18, 0.93, lv / Math.max(1, levels - 1)) + (rng() - 0.5) * 0.03;
      const at = trunkPointAt(nodes, clamp(tAt, 0.12, 0.97));
      const cnt = (tAt < 0.45 ? 3 : 2) + (rng() < 0.35 ? 1 : 0);
      for (let k = 0; k < cnt; k += 1) {
        const az = lv * 2.399963 + (k / cnt) * TAU + (rng() - 0.5) * 0.55;
        const len = (1 - tAt * 0.72) * lerp(1.5, 2.45, rng());
        const elev = lerp(0.10, 0.36, rng()) + tAt * 0.22;
        const bdir = pDir(az, elev);
        const mid = pAdd(at.p, pScale(bdir, len * 0.55));
        mid.y += len * 0.06;
        const end = pAdd(mid, pScale(pNorm(pv(bdir.x + (rng() - 0.5) * 0.25, bdir.y + 0.3, bdir.z + (rng() - 0.5) * 0.25)), len * 0.45));
        const r0 = Math.max(0.016, at.r * 0.34);
        addSeg(segments, at.p, mid, r0, r0 * 0.55, 5, 1);
        addSeg(segments, mid, end, r0 * 0.55, Math.max(0.008, r0 * 0.2), 4, 1);
        addCluster(clusters, pAdd(end, pv((rng() - 0.5) * 0.5, 0.12 + rng() * 0.3, (rng() - 0.5) * 0.5)), rng, cardMin, cardMax, H);
        if (rng() < 0.75) addCluster(clusters, pAdd(mid, pv((rng() - 0.5) * 0.45, 0.1 + rng() * 0.25, (rng() - 0.5) * 0.45)), rng, cardMin * 0.85, cardMax * 0.95, H);
      }
    }
    const top = trunkPointAt(nodes, 1).p;
    for (let k = 0; k < 3; k += 1) addCluster(clusters, pAdd(top, pv((rng() - 0.5) * 0.7, -0.25 + rng() * 0.35, (rng() - 0.5) * 0.7)), rng, cardMin * 0.9, cardMax, H);
  }
  const maxC = spec.leafClusters[1];
  if (clusters.length > maxC) clusters.length = maxC;
  return { height: H, radius: R, segments: segments, clusters: clusters };
}

/* ═══════════════════════════════════════════════════════════════
   3) createArdenTrees — 실사 참나무·소나무 숲
   defs: [{ x, z, scale, species:'oak'|'pine', seed, rotY }]
   반환: { group, update(t), trees, clusters, tris }  (group 은 마을 group 에 붙는다 — disposeObject 가 해제)
   ═══════════════════════════════════════════════════════════════ */
export function createArdenTrees(defs, pending) {
  const group = new THREE.Group();
  group.name = 'TownV48_ArdenTrees';

  const leafTextures = {}, leafMaterials = {};
  for (const sp of ['oak', 'pine']) {
    const info = generateLeafTextureData(sp, 128);
    const tex = new THREE.DataTexture(info.data, info.size, info.size, THREE.RGBAFormat);
    tex.name = 'arden_leaf_' + sp;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    tex.userData = tex.userData || {};
    tex.userData.ownTexture = true;
    leafTextures[sp] = tex;
    const mat = new THREE.MeshStandardMaterial({
      name: 'arden_leafMat_' + sp, map: tex, alphaTest: 0.42, transparent: false,
      side: THREE.DoubleSide, roughness: 0.86, metalness: 0.0, color: 0xffffff, depthWrite: true
    });
    mat.userData.ownMaterial = true;
    leafMaterials[sp] = mat;
  }
  const cardGeo = createLeafCardGeometry();
  cardGeo.name = 'arden_leafCardGeo';

  // 줄기 재질 — CC0 bark_oak_rough PBR (공유 텍스처, 재질은 소유)
  const trunkMat = makeArdenPBRMat('arden_treeBark', 'bark_oak_rough', { color: 0xb9a898, roughness: 0.96, metalness: 0.0, normalScale: 1.15 }, pending);
  const trunkTile = ardenTile('bark_oak_rough');

  const trunkPos = [], trunkNor = [], trunkUv = [], trunkCol = [];
  const speciesInstances = { oak: [], pine: [] };
  let segmentCount = 0;

  const _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _dir = new THREE.Vector3(), _mid = new THREE.Vector3();
  const _m4 = new THREE.Matrix4(), _euler = new THREE.Euler(), _one = new THREE.Vector3(1, 1, 1);

  for (let ti = 0; ti < defs.length; ti += 1) {
    const tree = defs[ti];
    const species = tree.species === 'pine' ? 'pine' : 'oak';
    const spec = ARDEN_TREE_SPECS[species];
    const rng = rng32((tree.seed >>> 0) || (0x51e0 + ti * 977));
    const skel = buildTreeSkeleton(species, rng);
    const s = tree.scale || 1.0;
    const rotY = tree.rotY || 0;
    const cosR = Math.cos(rotY), sinR = Math.sin(rotY);

    for (let si = 0; si < skel.segments.length; si += 1) {
      const seg = skel.segments[si];
      const a = pv(tree.x + (seg.a.x * cosR + seg.a.z * sinR) * s, seg.a.y * s, tree.z + (-seg.a.x * sinR + seg.a.z * cosR) * s);
      const b = pv(tree.x + (seg.b.x * cosR + seg.b.z * sinR) * s, seg.b.y * s, tree.z + (-seg.b.x * sinR + seg.b.z * cosR) * s);
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (!(len > 1e-5)) continue;
      const geo = new THREE.CylinderGeometry(seg.rb * s, seg.ra * s, len, seg.radial, seg.hSeg, true);
      _dir.set(dx / len, dy / len, dz / len);
      _q.setFromUnitVectors(_up, _dir);
      _mid.set((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5);
      _m4.compose(_mid, _q, _one);
      geo.applyMatrix4(_m4);
      // 원뿔대 UV — 둘레/높이를 텍스처 타일(m)로 환산해 껍질 결이 자연스럽게 이어진다
      const uvA = geo.attributes.uv;
      const circ = Math.PI * (seg.ra + seg.rb) * s;
      for (let k = 0; k < uvA.count; k += 1) uvA.setXY(k, uvA.getX(k) * (circ / trunkTile), uvA.getY(k) * (len / trunkTile));
      const flat = geo.index ? geo.toNonIndexed() : geo;
      const pA = flat.attributes.position, nA = flat.attributes.normal, uA = flat.attributes.uv;
      for (let k = 0; k < pA.count; k += 1) {
        trunkPos.push(pA.getX(k), pA.getY(k), pA.getZ(k));
        trunkNor.push(nA.getX(k), nA.getY(k), nA.getZ(k));
        trunkUv.push(uA ? uA.getX(k) : 0, uA ? uA.getY(k) : 0);
        // 껍질 명암(높이·방위 결정론 사인) — 텍스처와 곱해질 밝기 0.72~1.12
        const hN = clamp(pA.getY(k) / Math.max(0.001, skel.height * s), 0, 1);
        const ang = Math.atan2(pA.getX(k) - tree.x, pA.getZ(k) - tree.z);
        const shade = 0.86 + 0.16 * Math.sin(hN * 19.0 + ang * 2.6 + ti * 1.7) - 0.14 * (hN < 0.07 ? 1 : 0);
        trunkCol.push(clamp(shade, 0.65, 1.15), clamp(shade * 0.98, 0.65, 1.15), clamp(shade * 0.94, 0.65, 1.15));
      }
      if (flat !== geo) flat.dispose();
      geo.dispose();
      segmentCount += 1;
    }

    const tint = spec.tint;
    for (let ci = 0; ci < skel.clusters.length; ci += 1) {
      const cl = skel.clusters[ci];
      const wx = tree.x + (cl.x * cosR + cl.z * sinR) * s;
      const wy = cl.y * s;
      const wz = tree.z + (-cl.x * sinR + cl.z * cosR) * s;
      _euler.set(cl.tiltX, rotY + cl.yaw, cl.tiltZ, 'YXZ');
      _q.setFromEuler(_euler);
      speciesInstances[species].push({
        px: wx, py: wy, pz: wz, qx: _q.x, qy: _q.y, qz: _q.z, qw: _q.w,
        scale: cl.scale * s, phase: cl.phase + wx * 0.13 + wz * 0.11, weight: cl.weight,
        tr: clamp(tint.base[0] + (cl.shade - 0.5) * 2 * tint.spread[0], 0.35, 1.3),
        tg: clamp(tint.base[1] + (cl.shade - 0.5) * 2 * tint.spread[1], 0.35, 1.3),
        tb: clamp(tint.base[2] + (cl.shade - 0.5) * 2 * tint.spread[2], 0.35, 1.3)
      });
    }
  }

  let trunkTriangles = 0, trunkVertices = 0;
  if (trunkPos.length > 0) {
    const merged = new THREE.BufferGeometry();
    merged.name = 'arden_treeTrunks';
    merged.setAttribute('position', new THREE.Float32BufferAttribute(trunkPos, 3));
    merged.setAttribute('normal', new THREE.Float32BufferAttribute(trunkNor, 3));
    merged.setAttribute('uv', new THREE.Float32BufferAttribute(trunkUv, 2));
    merged.setAttribute('color', new THREE.Float32BufferAttribute(trunkCol, 3));
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    trunkMat.vertexColors = true;
    const tm = new THREE.Mesh(merged, trunkMat);
    tm.name = 'arden_treeTrunkMesh';
    tm.castShadow = false; tm.receiveShadow = true;
    group.add(tm);
    trunkVertices = trunkPos.length / 3;
    trunkTriangles = Math.floor(trunkVertices / 3);
  }

  const instMeshes = [];
  let totalClusters = 0;
  const _color = new THREE.Color();
  for (const sp of ['oak', 'pine']) {
    const list = speciesInstances[sp];
    if (list.length === 0) continue;
    const inst = new THREE.InstancedMesh(cardGeo, leafMaterials[sp], list.length);
    inst.name = 'arden_treeLeaves_' + sp;
    inst.castShadow = false; inst.receiveShadow = false;
    inst.frustumCulled = false;
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < list.length; i += 1) {
      const it = list[i];
      _mid.set(it.px, it.py, it.pz);
      _q.set(it.qx, it.qy, it.qz, it.qw);
      _dir.set(it.scale, it.scale, it.scale);
      _m4.compose(_mid, _q, _dir);
      inst.setMatrixAt(i, _m4);
      _color.setRGB(it.tr, it.tg, it.tb);
      inst.setColorAt(i, _color);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.userData.ardenInstances = list;
    inst.userData.ardenSpecies = sp;
    group.add(inst);
    instMeshes.push(inst);
    totalClusters += list.length;
  }

  // 바람 흔들림 — 상단 잎 클러스터가 바람 방향으로 은은하게
  const _p = new THREE.Vector3(), _qq = new THREE.Quaternion(), _sc = new THREE.Vector3(), _mm = new THREE.Matrix4();
  const WIND_STRENGTH = 0.17, WIND_HZ = 0.34, WDX = 0.94, WDZ = 0.34;
  let lastT = -1;
  function update(t) {
    if (!(typeof t === 'number' && isFinite(t))) return;
    if (t === lastT) return;
    lastT = t;
    const w = WIND_HZ * TAU * t;
    for (let mi = 0; mi < instMeshes.length; mi += 1) {
      const mesh = instMeshes[mi];
      const list = mesh.userData.ardenInstances;
      if (!list) continue;
      for (let i = 0; i < list.length; i += 1) {
        const it = list[i];
        const sway = it.weight * WIND_STRENGTH;
        const wave = Math.sin(w + it.phase) + 0.42 * Math.sin(w * 2.17 + it.phase * 1.71 + 1.3);
        _p.set(it.px + sway * wave * WDX, it.py + sway * 0.2 * Math.sin(w * 1.31 + it.phase * 0.7), it.pz + sway * wave * WDZ);
        _qq.set(it.qx, it.qy, it.qz, it.qw);
        _sc.set(it.scale, it.scale, it.scale);
        _mm.compose(_p, _qq, _sc);
        mesh.setMatrixAt(i, _mm);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  return {
    group: group, update: update,
    stats: {
      trees: defs.length, oak: speciesInstances.oak.length > 0 ? defs.filter(function (d) { return d.species !== 'pine'; }).length : 0,
      clusters: totalClusters, segments: segmentCount, trunkVertices: trunkVertices, trunkTriangles: trunkTriangles
    }
  };
}

export default { ARDEN_PBR_INFO, ARDEN_PBR_IDS, loadArdenPBR, ardenPBRLoaded, ardenPBRTexture, makeArdenPBRMat, ardenTile, generateLeafTextureData, createArdenTrees, ARDEN_TREE_SPECS };
