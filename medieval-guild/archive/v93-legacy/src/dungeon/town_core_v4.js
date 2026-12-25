// town_core_v4.js — 《다크 솔트》 마을 3D v4.1 풀 리모델링 공용 코어 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────
// 다크초코 3D 엔진 v4.1(work/ds-v4)의 자체 제작 기술을 마을용으로 이식:
//   · 시드 PRNG / 타일러블 fbm 노이즈 / Canvas2D 절차 PBR(Albedo·Normal·ORM)
//   · 프로시저럴 지오메트리 툴킷 (Loft/Lathe/Patch/Sheet/Extrude/Tube/Taper/Box/Cyl…)
//   · PBR 머티리얼 팩토리 (MeshStandardMaterial + map/normalMap/ao·rough·metal)
//   · 스프라이트/이펙트 캔버스 텍스처 (글로우·불씨·연기·안개·불꽃)
// 게임 편입: `import * as THREE from 'three'` (r169 importmap) 만 쓰는 순수 ES 모듈.
//   import { ensureTownTextures, createTownMaterials } from './town_core_v4.js';
// 전역 상태 없음(Math.random 금지, 시드 PRNG만 사용) · DOM 캔버스만 사용.
// ─────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

/* ─────────── math helpers ─────────── */
export function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smooth(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
export function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
export function easeInOut(t) { t = clamp(t, 0, 1); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
export function easeOutCubic(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
export function fract(x) { return x - Math.floor(x); }
export function pulse(t, a, b, c, d) {
  if (t <= a || t >= d) return 0;
  if (t < b) return (t - a) / (b - a);
  if (t <= c) return 1;
  return 1 - (t - c) / (d - c);
}
export function hash2(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + (seed || 0) * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177 | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/* seeded rng (mulberry32) */
export function rng32(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* tileable value-noise fbm field → Float32Array(size*size) ~[0,1] */
export function fbmField(size, opt) {
  const cellsX = opt.cellsX || opt.cells || 4;
  const cellsY = opt.cellsY || opt.cells || cellsX;
  const oct = opt.oct || 4;
  const gain = opt.gain === undefined ? 0.5 : opt.gain;
  const seed = opt.seed || 1;
  const out = new Float32Array(size * size);
  let ampSum = 0;
  const rnd = rng32(seed * 7919 + 13);
  for (let o = 0; o < oct; o++) {
    const cx = Math.min(size, Math.round(cellsX * Math.pow(2, o)));
    const cy = Math.min(size, Math.round(cellsY * Math.pow(2, o)));
    const lat = new Float32Array(cx * cy);
    for (let i = 0; i < lat.length; i++) lat[i] = rnd();
    const amp = Math.pow(gain, o);
    ampSum += amp;
    const sx = cx / size, sy = cy / size;
    for (let y = 0; y < size; y++) {
      const fy = y * sy, iy = Math.floor(fy), ty0 = fy - iy;
      const ty = ty0 * ty0 * (3 - 2 * ty0);
      const y0 = (iy % cy) * cx, y1 = ((iy + 1) % cy) * cx;
      for (let x = 0; x < size; x++) {
        const fx = x * sx, ix = Math.floor(fx), tx0 = fx - ix;
        const tx = tx0 * tx0 * (3 - 2 * tx0);
        const x0 = ix % cx, x1 = (ix + 1) % cx;
        const a = lat[y0 + x0], b = lat[y0 + x1], c = lat[y1 + x0], d = lat[y1 + x1];
        const top = a + (b - a) * tx, bot = c + (d - c) * tx;
        out[y * size + x] += amp * (top + (bot - top) * ty);
      }
    }
  }
  const inv = 1 / ampSum;
  for (let i = 0; i < out.length; i++) out[i] *= inv;
  return out;
}

export function mkCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h || w;
  return c;
}

/* rasterize a 2D drawing into a Float32Array luminance layer (tileable via 3×3 wrap) */
export function drawLayer(size, drawFn, wrap) {
  const c = mkCanvas(size, size);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, size, size);
  if (wrap === false) { drawFn(ctx, size); } else {
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        ctx.save(); ctx.translate(ox * size, oy * size); drawFn(ctx, size); ctx.restore();
      }
    }
  }
  const d = ctx.getImageData(0, 0, size, size).data;
  const out = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) out[i] = d[i * 4] / 255;
  return out;
}

/* height field → tangent-space normal map canvas (OpenGL / three.js) */
export function normalCanvas(height, size, strength, opt) {
  opt = opt || {};
  const c = mkCanvas(size, size);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const h = height, S = size, s = strength * (opt.scale || 1);
  let i = 0;
  for (let y = 0; y < S; y++) {
    const ym = ((y - 1 + S) % S) * S, yp = ((y + 1) % S) * S, yc = y * S;
    for (let x = 0; x < S; x++) {
      const xm = (x - 1 + S) % S, xp = (x + 1) % S;
      const dx = (h[yc + xp] - h[yc + xm]) * s;
      const dy = (h[yp + x] - h[ym + x]) * s;
      let nx = -dx, ny = dy, nz = 1;
      const il = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= il; ny *= il; nz *= il;
      d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
      i += 4;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* pack ORM (R=AO, G=Roughness, B=Metalness) */
export function ormCanvas(ao, rough, metal, size) {
  const c = mkCanvas(size, size);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const N = size * size;
  for (let i = 0; i < N; i++) {
    d[i * 4] = clamp(ao[i], 0, 1) * 255;
    d[i * 4 + 1] = clamp(rough[i], 0, 1) * 255;
    d[i * 4 + 2] = clamp(metal[i], 0, 1) * 255;
    d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* ═══════════════════════════════════════════════════════════════
   GEOMETRY TOOLKIT — town quality multiplier TQ
   ═══════════════════════════════════════════════════════════════ */
export const TQ = { seg: 1, patch: 1, rad: 1 };
export function setQuality(q) { TQ.seg = q.seg === undefined ? 1 : q.seg; TQ.patch = q.patch === undefined ? 1 : q.patch; TQ.rad = q.rad === undefined ? 1 : q.rad; }
export function resetQuality() { TQ.seg = 1; TQ.patch = 1; TQ.rad = 1; }

export function emptyGeo() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(0), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(0), 2));
  g.setIndex([]);
  return g;
}
export function vsub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
export function vcross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
export function vnorm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
export function vadd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
export function vscale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }

function qseg(seg, opt) { return Math.max(5, Math.round(seg * ((opt && opt.keepRes) ? 1 : TQ.seg))); }
function qpatch(n) { return Math.max(2, Math.round(n * TQ.patch)); }
function qrad(r) { return Math.max(3, Math.round(r * TQ.rad)); }

/* Loft along Y with superellipse rings: rings bottom→top {y,x?,z?,rx,rz,n?,keel?,fn?} */
export function G_loft(rings, seg, opt) {
  opt = opt || {};
  seg = qseg(seg || 22, opt);
  const nR = rings.length;
  const uT = opt.uTile || 1, vT = opt.vTile || 1, uO = opt.uOff || 0, vO = opt.vOff || 0;
  const lens = [0];
  for (let j = 1; j < nR; j++) {
    const a = rings[j - 1], b = rings[j];
    lens.push(lens[j - 1] + Math.hypot((b.x || 0) - (a.x || 0), b.y - a.y, (b.z || 0) - (a.z || 0)));
  }
  const total = lens[nR - 1] || 1;
  const pos = [], uv = [], idx = [];
  for (let j = 0; j < nR; j++) {
    const R = rings[j];
    const n = R.n || 2, e = 2 / n;
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const ex = Math.sign(ca) * Math.pow(Math.abs(ca), e);
      const ez = Math.sign(sa) * Math.pow(Math.abs(sa), e);
      let x = (R.x || 0) + ex * R.rx;
      let z = (R.z || 0) + ez * R.rz;
      if (R.keel && sa > 0) z += R.keel * Math.pow(sa, 10);
      if (R.fn) { const m = R.fn(a); x = (R.x || 0) + (x - (R.x || 0)) * m; z = (R.z || 0) + (z - (R.z || 0)) * m; }
      pos.push(x, R.y, z);
      uv.push((i / seg) * uT + uO, (lens[j] / total) * vT + vO);
    }
  }
  const st = seg + 1;
  for (let j = 0; j < nR - 1; j++) {
    for (let i = 0; i < seg; i++) {
      const A = j * st + i, B = j * st + i + 1, C = (j + 1) * st + i, D = (j + 1) * st + i + 1;
      idx.push(A, C, B, B, C, D);
    }
  }
  function addCap(jRing, up) {
    const R = rings[jRing];
    const c = pos.length / 3;
    pos.push(R.x || 0, R.y, R.z || 0);
    uv.push(0.5 * uT, 0.5 * vT);
    for (let i = 0; i < seg; i++) {
      const A = jRing * st + i, B = jRing * st + i + 1;
      if (up) idx.push(A, c, B); else idx.push(A, B, c);
    }
  }
  if (opt.capTop) addCap(nR - 1, true);
  if (opt.capBot) addCap(0, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nrm = g.attributes.normal;
  for (let j = 0; j < nR; j++) { const a = j * st, b = j * st + seg; nrm.setXYZ(b, nrm.getX(a), nrm.getY(a), nrm.getZ(a)); }
  if (opt.capTop) { const c = nR * st; nrm.setXYZ(c, 0, 1, 0); }
  if (opt.capBot) { const c = nR * st + (opt.capTop ? 1 : 0); nrm.setXYZ(c, 0, -1, 0); }
  nrm.needsUpdate = true;
  return g;
}

/* lathe-style profile [[r,y],...] bottom→top */
export function G_lathe(profile, seg, opt) {
  opt = opt || {};
  const ax = opt.ax === undefined ? 1 : opt.ax, az = opt.az === undefined ? 1 : opt.az;
  const rings = profile.map(function (p) {
    return { y: p[1], rx: p[0] * ax, rz: p[0] * az, n: opt.n || 2, x: opt.x || 0, z: opt.z || 0 };
  });
  return G_loft(rings, seg || 20, opt);
}

/* sweep along Z with superellipse XY sections {z, y, rx, ry, x?, n?} */
export function G_loftZ(secs, seg, opt) {
  opt = opt || {};
  seg = qseg(seg || 16, opt);
  const nS = secs.length;
  const uT = opt.uTile || 1, vT = opt.vTile || 1;
  const pos = [], uv = [], idx = [];
  for (let j = 0; j < nS; j++) {
    const S = secs[j];
    const n = S.n || 2.4, e = 2 / n;
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const ex = Math.sign(ca) * Math.pow(Math.abs(ca), e);
      const ey = Math.sign(sa) * Math.pow(Math.abs(sa), e);
      pos.push((S.x || 0) + ex * S.rx, S.y + ey * S.ry, S.z);
      uv.push((i / seg) * uT, (j / (nS - 1)) * vT);
    }
  }
  const st = seg + 1;
  for (let j = 0; j < nS - 1; j++) {
    for (let i = 0; i < seg; i++) {
      const A = j * st + i, B = A + 1, C = A + st, D = C + 1;
      idx.push(A, B, D, A, D, C);
    }
  }
  function addCap(j, nz) {
    const S = secs[j]; const base = pos.length / 3;
    const n = S.n || 2.4, e = 2 / n;
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * TAU; const ca = Math.cos(a), sa = Math.sin(a);
      const ex = Math.sign(ca) * Math.pow(Math.abs(ca), e), ey = Math.sign(sa) * Math.pow(Math.abs(sa), e);
      pos.push((S.x || 0) + ex * (S.rx + 0.001), S.y + ey * (S.ry + 0.001), S.z + nz * 0.0015);
      uv.push((i / seg) * uT, 0.5);
    }
    const c = pos.length / 3;
    pos.push(S.x || 0, S.y, S.z + nz * 0.003); uv.push(0.5 * uT, 0.5);
    for (let i = 0; i < seg; i++) { if (nz > 0) idx.push(base + i, base + i + 1, c); else idx.push(base + i, c, base + i + 1); }
  }
  if (opt.capStart) addCap(0, -1);
  if (opt.capEnd) addCap(nS - 1, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* thick sculpted surface patch: fn(u,v) -> [x,y,z]; outer+inner+walls (single shell if opt.single) */
export function G_patch(fn, nu, nv, opt) {
  opt = opt || {};
  const single = !!opt.single;
  if (!opt.keepRes) { nu = qpatch(nu); nv = qpatch(nv); }
  const thick = opt.thick === undefined ? 0.012 : opt.thick;
  const thickFn = opt.thickFn || null;
  const uT = opt.uTile || 1, vT = opt.vTile || 1, uO = opt.uOff || 0, vO = opt.vOff || 0;
  const P = [], N = [], H = [];
  const e = 0.002;
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const p = fn(u, v);
      const du = vsub(fn(Math.min(1, u + e), v), fn(Math.max(0, u - e), v));
      const dv = vsub(fn(u, Math.min(1, v + e)), fn(u, Math.max(0, v - e)));
      let n = vnorm(vcross(du, dv));
      if (opt.flip) n = vscale(n, -1);
      P.push(p); N.push(n);
      H.push((thickFn ? thick * thickFn(u, v) : thick) / 2);
    }
  }
  const st = nu + 1;
  const pos = [], nrm = [], uv = [], idx = [];
  const nShell = single ? 1 : 2;
  for (let s = 0; s < nShell; s++) {
    const sign = s === 0 ? 1 : -1;
    const base = pos.length / 3;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const k = j * st + i, p = P[k], n = N[k];
        pos.push(p[0] + n[0] * H[k] * sign, p[1] + n[1] * H[k] * sign, p[2] + n[2] * H[k] * sign);
        nrm.push(n[0] * sign, n[1] * sign, n[2] * sign);
        uv.push((i / nu) * uT + uO, (j / nv) * vT + vO);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const A = base + j * st + i, B = A + 1, C = A + st, D = C + 1;
        if (s === 0) idx.push(A, B, D, A, D, C); else idx.push(A, D, B, A, C, D);
      }
    }
  }
  if (!single) {
    for (let w = 0; w < 4; w++) {
      let list;
      if (w === 0) { list = []; for (let i = 0; i <= nu; i++) list.push(i); }
      else if (w === 1) { list = []; for (let i = 0; i <= nu; i++) list.push(nv * st + i); }
      else if (w === 2) { list = []; for (let j = 0; j <= nv; j++) list.push(j * st); }
      else { list = []; for (let j = 0; j <= nv; j++) list.push(j * st + nu); }
      const base = pos.length / 3;
      for (let q = 0; q < list.length; q++) {
        const k = list[q], p = P[k], n = N[k], hk = H[k];
        const q0 = list[Math.max(0, q - 1)], q1 = list[Math.min(list.length - 1, q + 1)];
        const tan = vsub(P[q1], P[q0]);
        let en = vnorm(vcross(tan, n));
        const center = P[Math.floor(nv / 2) * st + Math.floor(nu / 2)];
        if ((p[0] - center[0]) * en[0] + (p[1] - center[1]) * en[1] + (p[2] - center[2]) * en[2] < 0) en = vscale(en, -1);
        pos.push(p[0] + n[0] * hk, p[1] + n[1] * hk, p[2] + n[2] * hk); nrm.push(en[0], en[1], en[2]);
        uv.push((q / (list.length - 1)) * uT + uO, vO);
        pos.push(p[0] - n[0] * hk, p[1] - n[1] * hk, p[2] - n[2] * hk); nrm.push(en[0], en[1], en[2]);
        uv.push((q / (list.length - 1)) * uT + uO, vT * 0.05 + vO);
      }
      for (let q = 0; q < list.length - 1; q++) {
        const A = base + q * 2, B = A + 1, C = A + 2, D = A + 3;
        idx.push(A, C, B, B, C, D);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/* single-surface sheet with optional quad skip (tears) */
export function G_sheet(fn, nu, nv, opt) {
  opt = opt || {};
  if (!opt.keepRes) { nu = qpatch(nu); nv = qpatch(nv); }
  const pos = [], uv = [], idx = [];
  const uT = opt.uTile || 1, vT = opt.vTile || 1, uO = opt.uOff || 0, vO = opt.vOff || 0;
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const p = fn(i / nu, j / nv);
      pos.push(p[0], p[1], p[2]);
      uv.push((i / nu) * uT + uO, (j / nv) * vT + vO);
    }
  }
  const st = nu + 1;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      if (opt.skip && opt.skip((i + 0.5) / nu, (j + 0.5) / nv)) continue;
      const A = j * st + i, B = A + 1, C = A + st, D = C + 1;
      idx.push(A, B, D, A, D, C);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* thick curved band wrapped around Y axis. angle a: 0=front(+Z), +a → +X */
export function G_band(o) {
  const a0 = o.a0 === undefined ? 0 : o.a0, a1 = o.a1 === undefined ? TAU : o.a1;
  const cx = o.cx || 0, cz = o.cz || 0;
  const fn = function (u, v) {
    const a = lerp(a0, a1, u);
    const yT = o.yTopFn ? o.yTopFn(a) : o.yTop;
    const yB = o.yBotFn ? o.yBotFn(a) : o.yBot;
    const y = lerp(yT, yB, v);
    let rx = lerp(o.rxTop, o.rxBot, v), rz = lerp(o.rzTop, o.rzBot, v);
    if (o.rFn) { const m = o.rFn(a, v); rx *= m; rz *= m; }
    return [cx + Math.sin(a) * rx, y, cz + Math.cos(a) * rz];
  };
  return G_patch(fn, o.nu || 24, o.nv || 6, {
    thick: o.thick === undefined ? 0.012 : o.thick, uTile: o.uTile || 1, vTile: o.vTile || 1,
    uOff: o.uOff || 0, vOff: o.vOff || 0, flip: o.flip === undefined ? true : o.flip, keepRes: o.keepRes, single: o.single
  });
}

export function roundRectPath(p, x, y, w, h, r, move) {
  const fn = move ? 'moveTo' : 'lineTo';
  p[fn](x + r, y);
  p.lineTo(x + w - r, y); p.quadraticCurveTo(x + w, y, x + w, y + r);
  p.lineTo(x + w, y + h - r); p.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  p.lineTo(x + r, y + h); p.quadraticCurveTo(x, y + h, x, y + h - r);
  p.lineTo(x, y + r); p.quadraticCurveTo(x, y, x + r, y);
  return p;
}

/* Extrude 2D outline with bevel; UV scaled by tile (world meters per texture tile) */
export function G_extrude(pts, opt) {
  opt = opt || {};
  const depth = opt.depth === undefined ? 0.02 : opt.depth;
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  if (opt.holes) {
    for (let h = 0; h < opt.holes.length; h++) {
      const hp = opt.holes[h]; const path = new THREE.Path();
      path.moveTo(hp[0][0], hp[0][1]);
      for (let i = 1; i < hp.length; i++) path.lineTo(hp[i][0], hp[i][1]);
      path.closePath(); shape.holes.push(path);
    }
  }
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth, steps: 1, curveSegments: Math.max(2, Math.round((opt.curveSeg || 8) * TQ.seg)),
    bevelEnabled: opt.bevel !== false,
    bevelThickness: opt.bevelT === undefined ? 0.006 : opt.bevelT,
    bevelSize: opt.bevelS === undefined ? 0.006 : opt.bevelS,
    bevelSegments: Math.max(1, Math.round((opt.bevelSeg || 2) * TQ.patch))
  });
  g.translate(0, 0, -depth / 2);
  const tile = opt.tile || 1;
  const p = g.attributes.position, uv = g.attributes.uv;
  if (uv) for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / tile + 0.37, p.getY(i) / tile + 0.13);
  return g;
}

/* rounded box via extrude, centered, origin at center */
export function G_roundBox(w, h, depth, r, opt) {
  opt = opt || {};
  const shape = new THREE.Shape();
  roundRectPath(shape, -w / 2, -h / 2, w, h, Math.min(r, w / 2 - 0.001, h / 2 - 0.001), true);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth, steps: 1, curveSegments: Math.max(2, Math.round(6 * TQ.seg)),
    bevelEnabled: true, bevelThickness: opt.bevel === undefined ? 0.006 : opt.bevel,
    bevelSize: opt.bevel === undefined ? 0.006 : opt.bevel, bevelSegments: Math.max(1, Math.round(2 * TQ.patch))
  });
  g.translate(0, 0, -depth / 2);
  const tile = opt.tile || 1;
  const p = g.attributes.position, uv = g.attributes.uv;
  if (uv) for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / tile + 0.2, p.getY(i) / tile + 0.1);
  return g;
}

/* frame ring via extrude (buckles, window frames) */
export function G_frame(w, h, bar, depth, r, opt) {
  opt = opt || {};
  const rr = r === undefined ? 0.012 : r;
  const shape = new THREE.Shape();
  roundRectPath(shape, -w / 2, -h / 2, w, h, rr, true);
  const hole = new THREE.Path();
  roundRectPath(hole, -w / 2 + bar, -h / 2 + bar, w - 2 * bar, h - 2 * bar, Math.max(0.003, rr - bar * 0.7), true);
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth, steps: 1, curveSegments: Math.max(2, Math.round(6 * TQ.seg)), bevelEnabled: true,
    bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: Math.max(1, Math.round(2 * TQ.patch))
  });
  g.translate(0, 0, -depth / 2);
  const tile = opt.tile || 1;
  const p = g.attributes.position, uv = g.attributes.uv;
  if (uv) for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / tile, p.getY(i) / tile);
  return g;
}

/* Tube along points */
export function G_tube(pts, radius, opt) {
  opt = opt || {};
  const v3 = pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); });
  const curve = new THREE.CatmullRomCurve3(v3, !!opt.closed, 'catmullrom', 0.35);
  const g = new THREE.TubeGeometry(curve, qseg(opt.seg || 24, opt), radius, qrad(opt.rad || 7), !!opt.closed);
  const uT = opt.uTile || 1, vT = opt.vTile || 1;
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uT, uv.getY(i) * vT);
  return g;
}

/* Tapered tube along points: rFn(t 0..1) → radius */
export function G_taper(pts, rFn, opt) {
  opt = opt || {};
  const v3 = pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); });
  const closed = !!opt.closed;
  const curve = new THREE.CatmullRomCurve3(v3, closed, 'catmullrom', opt.tension === undefined ? 0.4 : opt.tension);
  const seg = Math.max(3, Math.round((opt.seg || 16) * TQ.seg));
  const rad = qrad(opt.rad || 7);
  const frames = curve.computeFrenetFrames(seg, closed);
  const uT = opt.uTile || 1, vT = opt.vTile || 1;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const c = curve.getPointAt(Math.min(1, t));
    const Nn = frames.normals[i], Bb = frames.binormals[i];
    const r = typeof rFn === 'function' ? rFn(t) : (opt.r || 0.01);
    for (let k = 0; k <= rad; k++) {
      const a = k / rad * TAU; const ca = Math.cos(a), sa = Math.sin(a);
      pos.push(c.x + (Nn.x * ca + Bb.x * sa) * r, c.y + (Nn.y * ca + Bb.y * sa) * r, c.z + (Nn.z * ca + Bb.z * sa) * r);
      uv.push((k / rad) * uT, t * vT);
    }
  }
  const st = rad + 1;
  for (let i = 0; i < seg; i++) {
    for (let k = 0; k < rad; k++) {
      const A = i * st + k, B = A + 1, C = A + st, D = C + 1;
      idx.push(A, C, B, B, C, D);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nrm = g.attributes.normal;
  for (let i = 0; i <= seg; i++) { const a = i * st, b = i * st + rad; nrm.setXYZ(b, nrm.getX(a), nrm.getY(a), nrm.getZ(a)); }
  nrm.needsUpdate = true;
  return g;
}

export function G_sphere(r, ws, hs, opt) {
  opt = opt || {};
  const g = new THREE.SphereGeometry(r, qseg(ws || 14, opt), Math.max(4, Math.round((hs || 10) * ((opt && opt.keepRes) ? 1 : TQ.seg))), opt.phiStart || 0, opt.phiLen || TAU, opt.thetaStart || 0, opt.thetaLen || Math.PI);
  if (opt.uTile || opt.vTile) scaleUV(g, opt.uTile || 1, opt.vTile || 1, 0, 0);
  return g;
}

export function G_rivet(r) {
  const g = new THREE.SphereGeometry(r, 6, 3, 0, TAU, 0, Math.PI / 2);
  g.scale(1, 0.72, 1);
  return g;
}

export function G_torus(R, tube, rs, ts, arc, opt) {
  opt = opt || {};
  const g = new THREE.TorusGeometry(R, tube, qrad(rs || 8), qseg(ts || 28, opt), arc === undefined ? TAU : arc);
  return g;
}

export function G_ico(r, detail) {
  return new THREE.IcosahedronGeometry(r, detail === undefined ? 0 : detail);
}

export function G_plane(w, h, su, sv) {
  const g = new THREE.PlaneGeometry(w, h, su || 1, sv || 1);
  return g;
}

export function G_disc(r, seg, rIn) {
  const g = rIn === undefined ? new THREE.CircleGeometry(r, seg || 24) : new THREE.RingGeometry(rIn, r, seg || 24);
  return g;
}

/* world-scaled box: UV = world meters / tile on each face (tile = meters per texture repeat) */
export function G_box(w, h, d, opt) {
  opt = opt || {};
  const tile = opt.tile || 1;
  const g = new THREE.BoxGeometry(w, h, d, opt.sx || 1, opt.sy || 1, opt.sz || 1);
  if (!opt.rawUV) {
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
      let u, v;
      if (nx >= ny && nx >= nz) { u = p.getZ(i); v = p.getY(i); }
      else if (ny >= nx && ny >= nz) { u = p.getX(i); v = p.getZ(i); }
      else { u = p.getX(i); v = p.getY(i); }
      uv.setXY(i, u / tile + (opt.uOff || 0), v / tile + (opt.vOff || 0));
    }
  }
  return g;
}

/* capped cylinder with world-scaled side UV (tile = meters per repeat) */
export function G_cyl(rTop, rBot, h, seg, opt) {
  opt = opt || {};
  const tile = opt.tile || 1;
  const g = new THREE.CylinderGeometry(rTop, rBot, h, qseg(seg || 16, opt), opt.hSeg || 1, !!opt.open);
  const uv = g.attributes.uv;
  if (uv && !opt.rawUV) {
    const circ = Math.PI * (rTop + rBot);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (circ / tile), uv.getY(i) * (h / tile));
  }
  return g;
}

export function scaleUV(g, su, sv, ou, ov) {
  const uv = g.attributes.uv;
  if (!uv) return g;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su + (ou || 0), uv.getY(i) * sv + (ov || 0));
  uv.needsUpdate = true;
  return g;
}

/* place(geo, x,y,z, rx,ry,rz, sx,sy,sz) — mutate & return */
export function place(g, x, y, z, rx, ry, rz, sx, sy, sz) {
  if (sx !== undefined) g.scale(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  if (x || y || z) g.translate(x || 0, y || 0, z || 0);
  return g;
}

export function orientRivet(g, px, py, pz, nx, ny, nz) {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, ny, nz).normalize());
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q));
  g.translate(px, py, pz);
  return g;
}

/* mirror across X (fixes winding) */
export function mirrorGeoX(geo) {
  const g = geo.clone();
  g.scale(-1, 1, 1);
  if (g.index) {
    const a = g.index.array;
    for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; }
    g.index.needsUpdate = true;
  } else {
    for (const name in g.attributes) {
      const at = g.attributes[name], n = at.itemSize, arr = at.array;
      for (let i = 0; i < at.count; i += 3) {
        for (let c = 0; c < n; c++) {
          const i1 = (i + 1) * n + c, i2 = (i + 2) * n + c, t = arr[i1];
          arr[i1] = arr[i2]; arr[i2] = t;
        }
      }
      at.needsUpdate = true;
    }
  }
  return g;
}

/* merge BufferGeometries → indexed (position/normal/uv) */
export function mergeGeos(geos) {
  let vCount = 0, iCount = 0;
  const prepped = [];
  for (let k = 0; k < geos.length; k++) {
    const g = geos[k];
    if (!g) continue;
    const pc0 = g.attributes.position ? g.attributes.position.count : 0;
    if (pc0 === 0) continue;
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pc0 * 2), 2));
    vCount += pc0; iCount += g.index ? g.index.count : pc0;
    prepped.push(g);
  }
  if (vCount === 0) return emptyGeo();
  const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), uv = new Float32Array(vCount * 2);
  const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint32Array(iCount);
  let vo = 0, io = 0;
  for (let k = 0; k < prepped.length; k++) {
    const g = prepped[k];
    const pc = g.attributes.position.count;
    pos.set(g.attributes.position.array.subarray(0, pc * 3), vo * 3);
    nor.set(g.attributes.normal.array.subarray(0, pc * 3), vo * 3);
    uv.set(g.attributes.uv.array.subarray(0, pc * 2), vo * 2);
    if (g.index) {
      const a = g.index.array;
      for (let i = 0; i < a.length; i++) idx[io + i] = a[i] + vo;
      io += a.length;
    } else {
      for (let i = 0; i < pc; i++) idx[io + i] = vo + i;
      io += pc;
    }
    vo += pc;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, vo * 3), 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor.subarray(0, vo * 3), 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv.subarray(0, vo * 2), 2));
  out.setIndex(new THREE.BufferAttribute(idx.subarray(0, io), 1));
  return out;
}

export function geoStats(g) {
  const pc = g.attributes.position ? g.attributes.position.count : 0;
  const tris = g.index ? g.index.count / 3 : pc / 3;
  return { tris: tris, verts: pc };
}

/* total triangles under an Object3D */
export function triStats(root) {
  let tris = 0, meshes = 0, verts = 0;
  root.traverse(function (o) {
    if (o.isMesh) {
      const g = o.geometry;
      const pc = g.attributes.position ? g.attributes.position.count : 0;
      const t = g.index ? g.index.count / 3 : pc / 3;
      const inst = o.isInstancedMesh ? o.count : 1;
      tris += t * inst; verts += pc * inst; meshes++;
    }
  });
  return { tris: Math.round(tris), verts: verts, meshes: meshes };
}

export function ellipsePts(cx, cy, cz, rx, rz, n, a0, a1) {
  const pts = [];
  a0 = a0 || 0; a1 = a1 === undefined ? TAU : a1;
  for (let i = 0; i < n; i++) {
    const a = lerp(a0, a1, i / n);
    pts.push([cx + Math.sin(a) * rx, cy, cz + Math.cos(a) * rz]);
  }
  return pts;
}

export function bandRimPts(a0, a1, yFn, rxFn, rzFn, n, cx, cz) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n);
    const y = typeof yFn === 'function' ? yFn(a) : yFn;
    const rx = typeof rxFn === 'function' ? rxFn(a) : rxFn;
    const rz = typeof rzFn === 'function' ? rzFn(a) : rzFn;
    pts.push([(cx || 0) + Math.sin(a) * rx, y, (cz || 0) + Math.cos(a) * rz]);
  }
  return pts;
}

/* gothic pointed arch outline points (centered X, base y=0, apex at y=h) */
export function gothicArchPts(w, h, n) {
  n = n || 10;
  const pts = [];
  const half = w / 2;
  const spring = h * 0.56;                 // spring line height
  const rad = w * 0.86;                    // arc radius
  const cx = half - rad;                   // left arc center X (negative)
  // right side going up: from (half,0) → (half,spring) → arc to apex (0,h)
  pts.push([half, 0]); pts.push([half, spring]);
  const a0 = 0;                            // angle from center (cx,spring) to (half,spring)
  const aTop = Math.acos((0 - cx) / rad);  // angle to apex x=0
  for (let i = 1; i <= n; i++) {
    const a = lerp(a0, aTop, i / n);
    pts.push([cx + Math.cos(a) * rad, spring + Math.sin(a) * rad]);
  }
  // left side mirrored back down
  for (let i = n - 1; i >= 0; i--) {
    const a = lerp(a0, aTop, i / n);
    pts.push([-(cx + Math.cos(a) * rad), spring + Math.sin(a) * rad]);
  }
  pts.push([-half, spring]); pts.push([-half, 0]);
  return pts;
}

/* ═══════════════════════════════════════════════════════════════
   PROCEDURAL PBR TEXTURE LAB (Albedo + Normal + ORM, canvas 2D)
   ═══════════════════════════════════════════════════════════════ */
export const TownTex = {};

/* 1. dark gothic ashlar masonry (1024) — tile 2.0 m (block 1.0 × 0.5 m) */
TownTex.ashlar = function () {
  const S = 1024, ROWS = 4, COLS = 2;
  const bh = S / ROWS, bw = S / COLS;
  const big = fbmField(S, { cells: 3, oct: 5, gain: 0.55, seed: 101 });
  const med = fbmField(S, { cells: 12, oct: 4, gain: 0.5, seed: 102 });
  const fine = fbmField(S, { cells: 64, oct: 3, gain: 0.55, seed: 103 });
  const mossF = fbmField(S, { cells: 5, oct: 4, gain: 0.55, seed: 104 });
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    const row = Math.floor(y / bh), ly = y - row * bh;
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const off = (row & 1) ? bw * 0.5 : 0;
      const xs = (x + off) % S, col = Math.floor(xs / bw), lx = xs - col * bw;
      const tone = hash2(col + row * 7, row, 55);
      // distance to block edge (px)
      const ex = Math.min(lx, bw - lx), ey = Math.min(ly, bh - ly);
      const ed = Math.min(ex, ey);
      const mortar = 1 - smooth(2.5, 11, ed);                       // 1 = mortar joint
      const bevel = smooth(4, 30, ed);                              // 0 at joint → 1 face
      const tilt = (hash2(col, row, 71) - 0.5) * 0.22;
      const face = 0.55 + 0.45 * bevel;
      const bigN = big[k], medN = med[k], fineN = fine[k];
      // chipped corners
      const chip = smooth(0.72, 0.86, medN + (1 - bevel) * 0.25 + tilt * 0.4) * (1 - smooth(0, 34, ed));
      const h = face * 0.72 + (medN - 0.5) * 0.24 + (fineN - 0.5) * 0.08 + bigN * 0.10 - mortar * 0.9 - chip * 0.18;
      height[k] = h;
      // albedo — cool blue-grey gothic stone with warm/cool block variation
      let v = clamp(0.30 + 0.40 * face + 0.24 * (medN - 0.5) + 0.10 * (fineN - 0.5) + (tone - 0.5) * 0.30 + (bigN - 0.5) * 0.16, 0, 1);
      let colr = mix3([46, 50, 62], [134, 138, 150], v);
      // cool slate tint & warm sandstone fleck per block
      colr = mix3(colr, [58, 66, 92], 0.18 * (tone > 0.6 ? 1 : 0.2));
      colr = mix3(colr, [140, 122, 102], 0.14 * (tone < 0.32 ? 1 : 0.15));
      // mineral streaks
      const streak = smooth(0.62, 0.86, big[k] * 0.7 + fineN * 0.3);
      colr = mix3(colr, [158, 164, 176], streak * 0.16 * face);
      // moss + grime in joints and damp low spots
      const moss = smooth(0.52, 0.80, mossF[k] * 0.75 + mortar * 0.45 + (1 - face) * 0.25) * (0.35 + 0.6 * mortar);
      colr = mix3(colr, [44, 66, 46], moss * 0.55);
      colr = mix3(colr, [16, 18, 22], mortar * 0.86);
      colr = mix3(colr, [26, 28, 34], chip * 0.45);
      ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
      ao[k] = clamp(1 - mortar * 0.78 - chip * 0.25 - (1 - face) * 0.22 - moss * 0.08, 0, 1);
      rough[k] = clamp(0.78 + 0.12 * (medN - 0.5) + 0.12 * mortar + 0.05 * moss, 0.55, 0.98);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  return { key: 'ashlar', label: 'Gothic Ashlar', size: S, tile: 2.0, albedo: albedo, normal: normalCanvas(height, S, 14), orm: ormCanvas(ao, rough, metal, S) };
};

/* 1b. v4.5 — dark slate roof shingles (512) — 겹쳐진 슬레이트 판석 지붕. tile 1.6 m */
TownTex.slate = function () {
  const S = 512, ROWS = 9, COLS = 6;
  const rh = S / ROWS, cw = S / COLS;
  const n1 = fbmField(S, { cells: 4, oct: 4, gain: 0.55, seed: 151 });
  const n2 = fbmField(S, { cells: 22, oct: 3, gain: 0.5, seed: 152 });
  const mossF = fbmField(S, { cells: 5, oct: 4, gain: 0.56, seed: 153 });
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    const row = Math.floor(y / rh), ly = y - row * rh;
    const rowOff = ((row & 1) ? cw * 0.5 : 0) + (hash2(row, 5, 157) - 0.5) * cw * 0.18;
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const xs = (((x + rowOff) % S) + S) % S;
      const col = Math.floor(xs / cw), lx = xs - col * cw;
      const tone = hash2(col + row * 13, row, 158);
      // 겹침: 아래 행이 위 행 밑으로 들어간다 — ly 위쪽(위 행 끝)은 그늘, 아래쪽은 판석의 두꺼운 앞면
      const edgeX = Math.min(lx, cw - lx);
      const edgeY = Math.min(ly, rh - ly);
      const joint = Math.max(1 - smooth(1.0, 5.0, edgeX), 1 - smooth(1.0, 4.0, ly));
      const lip = smooth(rh - 14, rh - 2, ly);               // 판석 앞면 하이라이트
      const n1k = n1[k], n2k = n2[k];
      height[k] = (1 - joint) * 0.62 + lip * 0.20 + (n2k - 0.5) * 0.12 - joint * 0.7;
      let v = clamp(0.24 + 0.36 * (tone - 0.5) + 0.30 * (n2k - 0.5) + 0.18 * (n1k - 0.5) + lip * 0.16, 0, 1);
      let colr = mix3([26, 30, 40], [86, 94, 110], v);
      // 판석마다 살짝 다른 청회/자회 계열
      if (tone > 0.72) colr = mix3(colr, [70, 62, 78], 0.35);
      else if (tone < 0.28) colr = mix3(colr, [36, 44, 42], 0.35);
      const moss = smooth(0.55, 0.84, mossF[k] * 0.8 + joint * 0.42) * (0.30 + 0.6 * joint);
      colr = mix3(colr, [44, 64, 42], clamp(moss, 0, 1) * 0.55);
      colr = mix3(colr, [10, 12, 16], clamp(joint * 0.86, 0, 1));
      colr = mix3(colr, [120, 130, 148], lip * 0.16);
      ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
      ao[k] = clamp(1 - joint * 0.72 - (1 - lip) * 0.08, 0, 1);
      rough[k] = clamp(0.62 + 0.14 * (n2k - 0.5) + 0.14 * joint - 0.16 * lip, 0.30, 0.95);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  return { key: 'slate', label: 'Slate Roof Shingle', size: S, tile: 1.6, albedo: albedo, normal: normalCanvas(height, S, 13), orm: ormCanvas(ao, rough, metal, S) };
};

/* 1c. v4.5 — aged plaster / daub wall infill (512) — 회백색 회벽 + 얼룩·균열. tile 2.0 m */
TownTex.plaster = function () {
  const S = 512;
  const big = fbmField(S, { cells: 3, oct: 4, gain: 0.55, seed: 161 });
  const med = fbmField(S, { cells: 10, oct: 4, gain: 0.5, seed: 162 });
  const fine = fbmField(S, { cells: 48, oct: 3, gain: 0.55, seed: 163 });
  const rnd = rng32(1641);
  const cracks = drawLayer(S, function (ctx) {
    ctx.lineCap = 'round';
    for (let c = 0; c < 10; c++) {
      let x = rnd() * S, y = rnd() * S; ctx.strokeStyle = 'rgba(30,26,22,' + (0.35 + rnd() * 0.35).toFixed(3) + ')'; ctx.lineWidth = 0.7 + rnd() * 0.9;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let s = 0; s < 6; s++) { x += (rnd() - 0.5) * 38; y += 12 + rnd() * 26; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    // 벗겨진 회벽 틈으로 드러난 흙벽
    for (let c = 0; c < 14; c++) {
      const x = rnd() * S, y = rnd() * S, r = 4 + rnd() * 14;
      ctx.fillStyle = 'rgba(96,80,62,' + (0.16 + rnd() * 0.14).toFixed(3) + ')';
      ctx.beginPath(); ctx.ellipse(x, y, r, r * (0.4 + rnd() * 0.4), rnd() * 3, 0, TAU); ctx.fill();
    }
  });
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const b = big[k], m = med[k], f = fine[k], ck = cracks[k];
      const stain = smooth(0.52, 0.82, b * 0.72 + m * 0.35);
      let v = clamp(0.62 + 0.28 * (m - 0.5) + 0.16 * (f - 0.5) + 0.20 * (b - 0.5), 0, 1);
      let colr = mix3([116, 108, 96], [206, 196, 178], v);
      colr = mix3(colr, [104, 96, 84], stain * 0.42);
      colr = mix3(colr, [62, 56, 48], clamp((b - 0.62) * 2.4, 0, 1) * 0.30);
      colr = mix3(colr, [36, 32, 28], clamp(ck * 0.85, 0, 1));
      ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
      height[k] = m * 0.42 + f * 0.16 + b * 0.20 - ck * 0.55;
      ao[k] = clamp(0.86 + 0.14 * m - stain * 0.12 - ck * 0.3, 0, 1);
      rough[k] = clamp(0.90 + 0.08 * (f - 0.5) + 0.05 * stain, 0.72, 0.99);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  return { key: 'plaster', label: 'Aged Plaster', size: S, tile: 2.0, albedo: albedo, normal: normalCanvas(height, S, 8), orm: ormCanvas(ao, rough, metal, S) };
};

/* 2. wet medieval cobblestone paving (1024) — running-bond 6×5 stones over 2.0 m (~0.33×0.4 m).
      Slate/warm-sandstone/basalt families, deep dark joints, worn edges, moss in the joints,
      damp sheen (low roughness in wet pools) — 원화풍 젖은 중세 돌바닥. tile 2.0 m */
TownTex.cobble = function () {
  const S = 1024, ROWS = 6, COLS = 5;
  const rh = S / ROWS, cw = S / COLS;
  const n1 = fbmField(S, { cells: 3, oct: 5, gain: 0.55, seed: 201 });   // big tonal clouds
  const n2 = fbmField(S, { cells: 14, oct: 4, gain: 0.52, seed: 202 });  // stone mottling
  const n3 = fbmField(S, { cells: 70, oct: 2, gain: 0.5, seed: 203 });   // fine grain
  const wob = fbmField(S, { cells: 18, oct: 3, gain: 0.5, seed: 204 });  // wobbly stone edges
  const mossF = fbmField(S, { cells: 5, oct: 5, gain: 0.56, seed: 205 }); // moss patches
  const wetF = fbmField(S, { cells: 3, oct: 4, gain: 0.55, seed: 206 });  // damp pools
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    const row = Math.floor(y / rh), ly = y - row * rh;
    const rowOff = ((row & 1) ? cw * 0.5 : 0) + (hash2(row, 3, 231) - 0.5) * cw * 0.20;
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const xs = (((x + rowOff) % S) + S) % S;
      const col = Math.floor(xs / cw), lx = xs - col * cw;
      const tone = hash2(col + row * 7, row, 233);
      const fam = hash2(col + row * 11, row, 237);
      // 스톤 가장자리 흔들림(모서리 둥글게)
      const w = (wob[k] - 0.5) * 26;
      const ed = Math.min(lx, cw - lx, ly, rh - ly) + w;
      const mortar = 1 - smooth(1.5, 7.5, ed);        // 1 = joint
      const bevel = smooth(2.5, 24, ed);              // 0 at joint → 1 stone face
      const chip = smooth(0.70, 0.90, n2[k] + (1 - bevel) * 0.30) * (1 - smooth(0, 28, ed));
      const n1k = n1[k], n2k = n2[k], n3k = n3[k];
      // height
      height[k] = bevel * 0.58 + (n2k - 0.5) * 0.22 + (n3k - 0.5) * 0.10 + n1k * 0.10 - mortar * 0.86 - chip * 0.16;
      // albedo — dark slate base, per-stone family tint, worn light edges, damp darkening
      let v = clamp(0.14 + 0.50 * bevel + 0.34 * (tone - 0.5) + 0.30 * (n2k - 0.5) + 0.12 * (n3k - 0.5) + 0.16 * (n1k - 0.5), 0, 1);
      let colr = mix3([30, 31, 35], [116, 112, 106], v);               // 중성 charcoal-grey 돌 (푸른 캐스트 제거)
      if (fam < 0.22) colr = mix3(colr, [112, 94, 72], 0.55);        // warm sandstone block
      else if (fam > 0.80) colr = mix3(colr, [24, 25, 29], 0.45);    // dark basalt block
      else if (fam > 0.58) colr = mix3(colr, [70, 78, 92], 0.30);    // cool slate block (desaturated)
      // worn stone faces (lighter, slightly polished)
      colr = mix3(colr, [168, 164, 156], clamp((bevel - 0.55) * 1.25, 0, 1) * (0.18 + 0.34 * tone));
      // damp pools: darken & cool
      const wet = smooth(0.50, 0.74, wetF[k] * 0.82 + mortar * 0.22);
      colr = mix3(colr, [14, 17, 22], wet * 0.42 * bevel);
      // moss growing in joints & damp stone
      const moss = smooth(0.52, 0.82, mossF[k] * 0.78 + mortar * 0.5 + wet * 0.18) * (0.30 + 0.64 * mortar + 0.12 * (1 - bevel));
      colr = mix3(colr, [44, 60, 36], clamp(moss, 0, 1) * 0.62);
      // joints & chips
      colr = mix3(colr, [12, 13, 17], clamp(mortar * 0.92 + chip * 0.38, 0, 1));
      ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
      ao[k] = clamp(1 - mortar * 0.80 - (1 - bevel) * 0.18 - chip * 0.22 - moss * 0.10, 0, 1);
      rough[k] = clamp(0.66 + 0.10 * (n2k - 0.5) + 0.22 * mortar + 0.12 * moss - 0.36 * wet - 0.10 * bevel, 0.14, 0.96);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  return { key: 'cobble', label: 'Wet Medieval Cobble', size: S, tile: 2.0, albedo: albedo, normal: normalCanvas(height, S, 20), orm: ormCanvas(ao, rough, metal, S) };
};

/* 3. forged dark iron (512) — tile 0.8 m */
TownTex.iron = function () {
  const S = 512;
  const dent = fbmField(S, { cells: 4, oct: 5, gain: 0.55, seed: 301 });
  const ham = fbmField(S, { cells: 11, oct: 4, gain: 0.5, seed: 302 });
  const fine = fbmField(S, { cells: 56, oct: 3, gain: 0.55, seed: 303 });
  const patch = fbmField(S, { cells: 5, oct: 4, gain: 0.55, seed: 304 });
  const rnd = rng32(3033);
  const scratch = drawLayer(S, function (ctx) {
    ctx.lineCap = 'round';
    for (let i = 0; i < 90; i++) {
      const x = rnd() * S, y = rnd() * S, len = 10 + rnd() * rnd() * 120, ang = rnd() * TAU;
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.15 + rnd() * 0.4).toFixed(3) + ')';
      ctx.lineWidth = 0.5 + rnd() * 1.1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); ctx.stroke();
    }
  });
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const d = dent[k], hm = ham[k], fn = fine[k], pt = patch[k], sc = scratch[k];
      const rust = smooth(0.66, 0.86, pt * 0.84 + hm * 0.22 + 0.01);
      let v = clamp(0.34 + 0.42 * hm + 0.22 * (d - 0.5) + 0.12 * (fn - 0.5), 0, 1);
      let colr = mix3([30, 32, 38], [112, 116, 124], v);
      colr = mix3(colr, [74, 72, 78], pt * 0.22);
      colr = mix3(colr, [104, 64, 40], rust * 0.58);
      colr = mix3(colr, [176, 182, 190], clamp(sc * 0.6, 0, 1));
      ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
      height[k] = d * 0.55 + hm * 0.34 + fn * 0.06 - sc * 0.22 - rust * 0.04;
      ao[k] = clamp(0.78 + 0.22 * smooth(0.2, 0.8, d * 0.5 + hm * 0.5), 0, 1);
      rough[k] = clamp(0.40 + 0.24 * pt + 0.34 * rust + 0.10 * (fn - 0.5) - 0.12 * Math.min(1, sc), 0.22, 0.95);
      metal[k] = clamp(0.94 - 0.55 * rust, 0, 1);
    }
  }
  ac.putImageData(ai, 0, 0);
  return { key: 'iron', label: 'Forged Iron', size: S, tile: 0.8, albedo: albedo, normal: normalCanvas(height, S, 11), orm: ormCanvas(ao, rough, metal, S) };
};

/* 4. aged oak planks, vertical grain/planks (512) — tile 1.0 m */
TownTex.oak = function () {
  const S = 512;
  const grainF = fbmField(S, { cellsX: 46, cellsY: 3, oct: 4, gain: 0.55, seed: 401 });
  const fineF = fbmField(S, { cellsX: 150, cellsY: 6, oct: 2, gain: 0.5, seed: 402 });
  const patch = fbmField(S, { cells: 4, oct: 5, gain: 0.55, seed: 403 });
  const rnd = rng32(4044);
  const cracks = drawLayer(S, function (ctx) {
    ctx.lineCap = 'round';
    for (let c = 0; c < 26; c++) {
      let x = rnd() * S, y = rnd() * S, ang = Math.PI * 0.5 + (rnd() - 0.5) * 0.16;
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.35 + rnd() * 0.45).toFixed(3) + ')';
      ctx.lineWidth = 0.7 + rnd() * 1.4;
      ctx.beginPath(); ctx.moveTo(x, y);
      const len = 30 + rnd() * 160;
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); ctx.stroke();
    }
    // knots
    for (let c = 0; c < 5; c++) {
      const x = rnd() * S, y = rnd() * S, r = 4 + rnd() * 6;
      const g = ctx.createRadialGradient(x, y, 1, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
  });
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  const tone = [0.0, 0.30, -0.16, 0.15];
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const plank = Math.floor(x / 128), lx = x % 128;
      const seam = 1 - smooth(0.5, 2.6, Math.min(lx, 128 - lx));
      const warp = 5 * Math.sin(y * 0.02 + plank * 1.9) + 3 * Math.sin(y * 0.06 + plank * 0.7);
      const gx = ((x + warp) % S + S) % S | 0;
      const grain = grainF[y * S + gx], fn = fineF[y * S + gx];
      const pt = patch[k], ck = cracks[k];
      const tw = tone[plank];
      let v = clamp(0.32 + 0.46 * grain + 0.26 * tw + 0.12 * (fn - 0.5), 0, 1);
      let colr = mix3([34, 22, 13], [118, 82, 46], v);
      // grey weathering
      const wx = smooth(0.52, 0.86, pt * 0.8 + grain * 0.24) * 0.42;
      colr = mix3(colr, [106, 96, 82], wx * (0.7 + 0.4 * grain));
      // grime
      const dirt = smooth(0.62, 0.92, pt * 0.6 + grain * 0.4) * 0.46;
      colr = mix3(colr, [18, 13, 9], dirt);
      colr = mix3(colr, [60, 40, 20], clamp(ck * 0.75, 0, 1));
      colr = mix3(colr, [10, 7, 5], seam * 0.9);
      ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
      height[k] = grain * 0.34 + fn * 0.06 - ck * 0.34 + pt * 0.08 - seam * 0.55;
      ao[k] = clamp(1 - seam * 0.7 - dirt * 0.26 - ck * 0.3, 0, 1);
      rough[k] = clamp(0.70 + 0.18 * pt + 0.08 * (grain - 0.5) + 0.06 * dirt, 0.48, 0.97);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  return { key: 'oak', label: 'Aged Oak', size: S, tile: 1.0, albedo: albedo, normal: normalCanvas(height, S, 10), orm: ormCanvas(ao, rough, metal, S) };
};

/* 5. worn leather (512) — tile 0.5 m */
TownTex.leather = function () {
  const S = 512;
  const grain = fbmField(S, { cells: 44, oct: 4, gain: 0.56, seed: 501 });
  const patch = fbmField(S, { cells: 4, oct: 4, gain: 0.55, seed: 502 });
  const rnd = rng32(5052);
  const crease = drawLayer(S, function (ctx) {
    ctx.lineCap = 'round';
    for (let i = 0; i < 60; i++) {
      let x = rnd() * S, y = rnd() * S; const ang = rnd() * TAU, len = 16 + rnd() * 70;
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.25 + rnd() * 0.45).toFixed(3) + ')';
      ctx.lineWidth = 0.7 + rnd() * 1.4;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let s = 1; s <= 6; s++) { x += Math.cos(ang + (rnd() - 0.5) * 1.1) * len / 6; y += Math.sin(ang + (rnd() - 0.5) * 1.1) * len / 6; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  });
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x, g = grain[k], pt = patch[k], cr = crease[k];
    let v = clamp(0.26 + 0.56 * g + 0.30 * (pt - 0.5), 0, 1);
    let colr = mix3([34, 22, 13], [110, 74, 44], v);
    colr = mix3(colr, [138, 102, 66], smooth(0.62, 0.90, pt) * 0.42);
    colr = mix3(colr, [18, 11, 7], clamp(cr * 0.8, 0, 1));
    ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
    height[k] = g * 0.5 + pt * 0.14 - cr * 0.5;
    ao[k] = clamp(0.82 + 0.18 * g - cr * 0.3, 0, 1);
    rough[k] = clamp(0.62 + 0.22 * pt + 0.1 * (g - 0.5), 0.45, 0.95);
    metal[k] = 0.02;
  }
  ac.putImageData(ai, 0, 0);
  return { key: 'leather', label: 'Worn Leather', size: S, tile: 0.5, albedo: albedo, normal: normalCanvas(height, S, 11), orm: ormCanvas(ao, rough, metal, S) };
};

/* 6. aged brass / gilded gold trim (512) — tile 0.5 m */
TownTex.brass = function () {
  const S = 512;
  const mott = fbmField(S, { cells: 5, oct: 4, gain: 0.55, seed: 601 });
  const fine = fbmField(S, { cells: 40, oct: 3, gain: 0.55, seed: 602 });
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x, m = mott[k], fn = fine[k];
    const tarn = smooth(0.56, 0.86, m * 0.72 + fn * 0.34);
    let colr = mix3([92, 66, 28], [226, 184, 96], clamp(m * 0.8 + fn * 0.35, 0, 1));
    colr = mix3(colr, [70, 58, 34], tarn * 0.55);
    colr = mix3(colr, [255, 232, 160], smooth(0.70, 0.95, fn) * 0.45 * (1 - tarn));
    ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
    height[k] = m * 0.4 + fn * 0.14 - tarn * 0.08;
    ao[k] = clamp(0.84 + 0.16 * m - tarn * 0.12, 0, 1);
    rough[k] = clamp(0.24 + 0.38 * tarn + 0.10 * (fn - 0.5), 0.16, 0.78);
    metal[k] = clamp(1.0 - 0.35 * tarn, 0, 1);
  }
  ac.putImageData(ai, 0, 0);
  return { key: 'brass', label: 'Aged Brass', size: S, tile: 0.5, albedo: albedo, normal: normalCanvas(height, S, 7), orm: ormCanvas(ao, rough, metal, S) };
};

/* 7. guild crimson banner with golden emblem (512) — tile 1.0 m */
TownTex.banner = function () {
  const S = 512;
  const fold = fbmField(S, { cellsX: 5, cellsY: 2, oct: 4, gain: 0.55, seed: 701 });
  const fine = fbmField(S, { cells: 90, oct: 2, gain: 0.5, seed: 702 });
  const wear = fbmField(S, { cells: 4, oct: 5, gain: 0.55, seed: 703 });
  const emblem = drawLayer(S, function (ctx) {
    ctx.strokeStyle = '#fff'; ctx.fillStyle = '#fff'; ctx.lineCap = 'square';
    // outer frame
    ctx.lineWidth = 14; ctx.strokeRect(34, 34, S - 68, S - 68);
    ctx.lineWidth = 4; ctx.strokeRect(56, 56, S - 112, S - 112);
    // emblem: circle ring + 8-point star + diamond core + crossed swords
    const cx = S / 2, cy = S / 2;
    ctx.lineWidth = 16; ctx.beginPath(); ctx.arc(cx, cy, 148, 0, TAU); ctx.stroke();
    ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(cx, cy, 124, 0, TAU); ctx.stroke();
    for (let s = 0; s < 8; s++) {
      const a = s / 8 * TAU, r0 = s % 2 === 0 ? 118 : 76, r1 = 36;
      ctx.lineWidth = s % 2 === 0 ? 13 : 7;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.lineTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(cx, cy - 44); ctx.lineTo(cx + 44, cy); ctx.lineTo(cx, cy + 44); ctx.lineTo(cx - 44, cy); ctx.closePath(); ctx.fill();
    // corner flourishes
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      ctx.lineWidth = 9; ctx.beginPath();
      ctx.arc(cx + sx * 150, cy + sy * 150, 34, 0, TAU); ctx.stroke();
    }
  }, false);
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x;
    const cx = Math.floor(x / 3), cy = Math.floor(y / 3);
    const wx = ((x % 3) + 0.5) / 3, wy = ((y % 3) + 0.5) / 3;
    let wv = ((cx + cy) & 1) === 0 ? Math.sin(wx * Math.PI) : Math.sin(wy * Math.PI);
    wv = Math.pow(wv, 0.6);
    const f = fold[k], fn = fine[k], wr = wear[k], em = emblem[k];
    const shade = (0.62 + 0.44 * wv) * (0.56 + 0.72 * f);
    let colr = [Math.min(255, 112 * shade), Math.min(255, 22 * shade + 4), Math.min(255, 26 * shade + 4)];
    const fade = smooth(0.56, 0.88, wr * 0.72 + fn * 0.3) * 0.5;
    colr = mix3(colr, [124 * (0.8 + 0.3 * wv), 56 * (0.8 + 0.3 * wv), 48 * (0.8 + 0.3 * wv)], fade);
    const grime = smooth(0.6, 0.94, wr * 0.6 + fn * 0.45) * 0.55;
    colr = mix3(colr, [24, 9, 10], grime);
    // gold emblem embroidery
    if (em > 0.04) {
      const gold = mix3([132, 100, 46], [244, 206, 122], clamp(em * 0.8 + fn * 0.3, 0, 1));
      colr = mix3(colr, gold, smooth(0.08, 0.5, em));
    }
    ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
    height[k] = f * 0.6 + wv * 0.2 + fn * 0.05 + em * 0.18 + wr * 0.05;
    ao[k] = clamp(0.72 + 0.28 * smooth(0.18, 0.82, f) - grime * 0.08, 0, 1);
    rough[k] = clamp(0.86 + 0.08 * (fn - 0.5) - em * 0.42, 0.36, 0.98);
    metal[k] = clamp(em * 0.85, 0, 1);
  }
  ac.putImageData(ai, 0, 0);
  return { key: 'banner', label: 'Guild Banner', size: S, tile: 1.0, albedo: albedo, normal: normalCanvas(height, S, 18), orm: ormCanvas(ao, rough, metal, S) };
};

/* 8. goddess rose-ivory silk with gold thread (512) — tile 0.5 m */
TownTex.clothIvory = function () {
  const S = 512;
  const fold = fbmField(S, { cellsX: 6, cellsY: 3, oct: 4, gain: 0.55, seed: 801 });
  const fine = fbmField(S, { cells: 70, oct: 3, gain: 0.5, seed: 802 });
  const sheen = fbmField(S, { cells: 3, oct: 4, gain: 0.55, seed: 803 });
  const threads = drawLayer(S, function (ctx) {
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4;
    for (let d = -S; d < S * 2; d += 42) { ctx.beginPath(); ctx.moveTo(d, 0); ctx.lineTo(d + S, S); ctx.stroke(); }
    ctx.lineWidth = 1.0;
    for (let d = -S; d < S * 2; d += 42) { ctx.beginPath(); ctx.moveTo(d + S, 0); ctx.lineTo(d, S); ctx.stroke(); }
  });
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x, f = fold[k], fn = fine[k], sh = sheen[k], th = threads[k];
    const roseMix = clamp(0.30 + 0.55 * f + 0.3 * (sh - 0.5), 0, 1);
    let colr = mix3([248, 226, 216], [226, 154, 160], roseMix);
    colr = mix3(colr, [255, 246, 236], smooth(0.55, 0.9, f * 0.6 + fn * 0.5) * 0.45);
    colr = mix3(colr, [212, 168, 92], clamp(th, 0, 1) * 0.62);
    colr = mix3(colr, [178, 112, 124], smooth(0.62, 0.95, 1 - f * 0.7 - fn * 0.4) * 0.35);
    ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
    height[k] = f * 0.62 + th * 0.22 + fn * 0.06;
    ao[k] = clamp(0.78 + 0.22 * smooth(0.2, 0.82, f), 0, 1);
    rough[k] = clamp(0.46 + 0.16 * (fn - 0.5) - th * 0.30 + 0.08 * (1 - sh), 0.2, 0.8);
    metal[k] = clamp(th * 0.75, 0, 1);
  }
  ac.putImageData(ai, 0, 0);
  return { key: 'clothIvory', label: 'Goddess Silk', size: S, tile: 0.5, albedo: albedo, normal: normalCanvas(height, S, 9), orm: ormCanvas(ao, rough, metal, S) };
};

/* 9. soft skin (256) — tile 0.35 m */
TownTex.skin = function () {
  const S = 256;
  const n = fbmField(S, { cells: 6, oct: 4, gain: 0.55, seed: 901 });
  const f = fbmField(S, { cells: 48, oct: 2, gain: 0.5, seed: 902 });
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x, a = n[k], b = f[k];
    let colr = mix3([204, 150, 122], [238, 190, 162], clamp(0.4 + 0.5 * a + 0.22 * (b - 0.5), 0, 1));
    colr = mix3(colr, [214, 132, 118], smooth(0.6, 0.9, a * 0.6 + b * 0.4) * 0.16);
    ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
    height[k] = a * 0.25 + b * 0.06;
    ao[k] = clamp(0.9 + 0.1 * a, 0, 1);
    rough[k] = clamp(0.52 + 0.12 * (b - 0.5), 0.38, 0.72);
    metal[k] = 0;
  }
  ac.putImageData(ai, 0, 0);
  return { key: 'skin', label: 'Skin', size: S, tile: 0.35, albedo: albedo, normal: normalCanvas(height, S, 4), orm: ormCanvas(ao, rough, metal, S) };
};

/* 10. dark chocolate-brown hair strands (512) — tile 0.35 m */
TownTex.hair = function () {
  const S = 512;
  const s1 = fbmField(S, { cellsX: 42, cellsY: 2, oct: 3, gain: 0.55, seed: 1001 });
  const s2 = fbmField(S, { cellsX: 110, cellsY: 3, oct: 2, gain: 0.5, seed: 1002 });
  const s3 = fbmField(S, { cellsX: 6, cellsY: 2, oct: 3, gain: 0.5, seed: 1003 });
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x, a = s1[k], b = s2[k], c = s3[k];
    const strand = clamp(a * 0.58 + b * 0.32 + c * 0.16, 0, 1);
    let colr = mix3([22, 13, 10], [86, 52, 36], smooth(0.24, 0.8, strand));
    colr = mix3(colr, [148, 92, 62], smooth(0.72, 0.95, strand * 0.72 + b * 0.34) * 0.55);
    if (strand < 0.27) colr = mix3(colr, [10, 6, 5], 0.5);
    ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
    height[k] = strand * 0.8;
    ao[k] = clamp(0.64 + 0.36 * strand, 0, 1);
    rough[k] = clamp(0.42 + 0.2 * (1 - strand), 0.3, 0.82);
    metal[k] = 0;
  }
  ac.putImageData(ai, 0, 0);
  return { key: 'hair', label: 'Dark Hair', size: S, tile: 0.35, albedo: albedo, normal: normalCanvas(height, S, 10), orm: ormCanvas(ao, rough, metal, S) };
};

/* 11. grizzled silver-grey hair (512) — tile 0.35 m */
TownTex.hairGrey = function () {
  const S = 512;
  const s1 = fbmField(S, { cellsX: 42, cellsY: 2, oct: 3, gain: 0.55, seed: 1101 });
  const s2 = fbmField(S, { cellsX: 110, cellsY: 3, oct: 2, gain: 0.5, seed: 1102 });
  const s3 = fbmField(S, { cellsX: 6, cellsY: 2, oct: 3, gain: 0.5, seed: 1103 });
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x, a = s1[k], b = s2[k], c = s3[k];
    const strand = clamp(a * 0.58 + b * 0.32 + c * 0.16, 0, 1);
    let colr = mix3([48, 46, 44], [150, 146, 138], smooth(0.24, 0.8, strand));
    colr = mix3(colr, [212, 208, 198], smooth(0.7, 0.94, strand * 0.72 + b * 0.34) * 0.6);
    if (strand < 0.27) colr = mix3(colr, [24, 22, 20], 0.5);
    ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
    height[k] = strand * 0.8;
    ao[k] = clamp(0.64 + 0.36 * strand, 0, 1);
    rough[k] = clamp(0.46 + 0.2 * (1 - strand), 0.34, 0.86);
    metal[k] = 0;
  }
  ac.putImageData(ai, 0, 0);
  return { key: 'hairGrey', label: 'Grey Hair', size: S, tile: 0.35, albedo: albedo, normal: normalCanvas(height, S, 10), orm: ormCanvas(ao, rough, metal, S) };
};

/* 12. glowing rune band stone (512) — dark stone + gold runes, optional emissive canvas; tile 1.0 m */
TownTex.rune = function () {
  const S = 512;
  const n1 = fbmField(S, { cells: 8, oct: 4, gain: 0.55, seed: 1201 });
  const n2 = fbmField(S, { cells: 48, oct: 3, gain: 0.5, seed: 1202 });
  const rnd = rng32(12120);
  // angular rune glyphs inside two horizontal bands (y 0.30-0.44 and 0.56-0.70)
  const glyphs = drawLayer(S, function (ctx) {
    ctx.strokeStyle = '#fff'; ctx.lineCap = 'square'; ctx.lineJoin = 'miter';
    const bands = [[S * 0.30, S * 0.44], [S * 0.56, S * 0.70]];
    for (let b = 0; b < bands.length; b++) {
      const y0 = bands[b][0], y1 = bands[b][1], hm = y1 - y0;
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(0, y0 - 8); ctx.lineTo(S, y0 - 8); ctx.moveTo(0, y1 + 8); ctx.lineTo(S, y1 + 8); ctx.stroke();
      ctx.lineWidth = 9;
      for (let c = 0; c < 8; c++) {
        const cx = c * (S / 8) + S / 16, cy = (y0 + y1) / 2;
        // random angular rune: 3-4 strokes on a 3×4 lattice
        const gx = function (k) { return cx + (k - 1) * 12; };
        const gy = function (k) { return cy + (k - 1.5) * (hm * 0.30); };
        ctx.beginPath();
        let px = gx(1 + Math.floor(rnd() * 1)), py = gy(0 + Math.floor(rnd() * 4));
        ctx.moveTo(px, py);
        const strokes = 3 + Math.floor(rnd() * 2);
        for (let s = 0; s < strokes; s++) {
          const nx = gx(Math.floor(rnd() * 3)), ny = gy(Math.floor(rnd() * 4));
          ctx.lineTo(nx, ny);
        }
        ctx.stroke();
      }
    }
    // center focal sigil
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(S / 2, S / 2, 22, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(S / 2, S / 2 - 34); ctx.lineTo(S / 2 + 18, S / 2 + 10); ctx.lineTo(S / 2 - 18, S / 2 + 10); ctx.closePath(); ctx.stroke();
  });
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const emissive = mkCanvas(S, S), ec = emissive.getContext('2d', { willReadFrequently: true }), ei = ec.createImageData(S, S), ed = ei.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x, a = n1[k], b = n2[k], g = glyphs[k];
    let v = clamp(0.32 + 0.34 * a + 0.2 * (b - 0.5), 0, 1);
    let colr = mix3([26, 28, 38], [86, 86, 100], v);
    colr = mix3(colr, [60, 66, 92], 0.2 * a);
    // glyph gold
    const gm = smooth(0.1, 0.45, g);
    colr = mix3(colr, [250, 206, 112], gm);
    ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
    const eg = clamp(gm * (0.75 + 0.35 * b), 0, 1);
    ed[i] = 255 * eg; ed[i + 1] = 196 * eg * eg; ed[i + 2] = 84 * eg * eg; ed[i + 3] = 255; i += 4;
    height[k] = a * 0.3 + b * 0.1 - gm * 0.35 + g * 0.2;
    ao[k] = clamp(0.86 + 0.14 * a, 0, 1);
    rough[k] = clamp(0.76 - 0.3 * gm, 0.3, 0.95);
    metal[k] = clamp(gm * 0.8, 0, 1);
  }
  ac.putImageData(ai, 0, 0); ec.putImageData(ei, 0, 0);
  return { key: 'rune', label: 'Rune Band', size: S, tile: 1.0, albedo: albedo, normal: normalCanvas(height, S, 11), orm: ormCanvas(ao, rough, metal, S), emissive: emissive };
};

/* 13. fountain water ripples (512) — tile 1.0 m */
TownTex.water = function () {
  const S = 512;
  const w1 = fbmField(S, { cellsX: 8, cellsY: 5, oct: 4, gain: 0.55, seed: 1301 });
  const w2 = fbmField(S, { cells: 22, oct: 3, gain: 0.5, seed: 1302 });
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x, a = w1[k], b = w2[k];
    let colr = mix3([12, 34, 52], [56, 116, 140], clamp(0.35 + 0.5 * a + 0.2 * (b - 0.5), 0, 1));
    colr = mix3(colr, [150, 214, 220], smooth(0.66, 0.9, a * 0.7 + b * 0.4) * 0.5);
    ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
    height[k] = a * 0.7 + b * 0.3;
    ao[k] = 1;
    rough[k] = clamp(0.06 + 0.12 * (1 - a), 0.04, 0.3);
    metal[k] = 0.08;
  }
  ac.putImageData(ai, 0, 0);
  return { key: 'water', label: 'Rune Water', size: S, tile: 1.0, albedo: albedo, normal: normalCanvas(height, S, 9), orm: ormCanvas(ao, rough, metal, S) };
};

/* 14. tavern sign board (512) — oak board with gilded tankard emblem & lettering */
TownTex.signboard = function () {
  const S = 512;
  const n = fbmField(S, { cellsX: 30, cellsY: 3, oct: 4, gain: 0.55, seed: 1401 });
  const f = fbmField(S, { cells: 40, oct: 3, gain: 0.5, seed: 1402 });
  // emblem & lettering mask (drawn with 2D ops, non-tileable)
  const c0 = mkCanvas(S, S), ctx0 = c0.getContext('2d', { willReadFrequently: true });
  ctx0.fillStyle = '#000'; ctx0.fillRect(0, 0, S, S);
  ctx0.strokeStyle = '#fff'; ctx0.fillStyle = '#fff'; ctx0.lineCap = 'round'; ctx0.lineJoin = 'round';
  ctx0.lineWidth = 16; ctx0.strokeRect(26, 26, S - 52, S - 52);
  ctx0.lineWidth = 5; ctx0.strokeRect(46, 46, S - 92, S - 92);
  // tankard
  ctx0.lineWidth = 20;
  ctx0.strokeRect(196, 190, 120, 140);                         // body
  ctx0.beginPath(); ctx0.arc(332, 260, 40, -Math.PI / 2, Math.PI / 2); ctx0.stroke(); // handle
  ctx0.beginPath(); ctx0.moveTo(186, 190); ctx0.lineTo(326, 190); ctx0.stroke();     // rim
  ctx0.beginPath(); ctx0.moveTo(210, 176); ctx0.quadraticCurveTo(226, 132, 256, 168); ctx0.lineTo(256, 176); ctx0.lineTo(280, 168); ctx0.quadraticCurveTo(300, 136, 306, 176); ctx0.closePath(); ctx0.fill(); // foam
  ctx0.lineWidth = 10; ctx0.beginPath(); ctx0.moveTo(216, 230); ctx0.lineTo(296, 230); ctx0.moveTo(216, 280); ctx0.lineTo(296, 280); ctx0.stroke();
  // lettering: abstract carved bars (no font dependency) — top row of diamonds + bottom "TANKARD" bars
  ctx0.lineWidth = 9; ctx0.lineCap = 'round';
  for (let d = 0; d < 5; d++) {
    const dx0 = 196 + d * 30;
    ctx0.beginPath(); ctx0.moveTo(dx0, 100); ctx0.lineTo(dx0 + 10, 114); ctx0.lineTo(dx0, 128); ctx0.lineTo(dx0 - 10, 114); ctx0.closePath(); ctx0.fill();
  }
  const bars = [[0, 1, 0, 1], [1, 0, 1, 0], [1, 1, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1], [1, 0, 1, 0], [1, 1, 1, 1]];
  for (let c = 0; c < bars.length; c++) {
    const bx0 = 142 + c * 33, by0 = 376, bh0 = 62, bw0 = 22;
    ctx0.lineWidth = 8;
    ctx0.strokeRect(bx0, by0, bw0, bh0);
    if (bars[c][2]) { ctx0.beginPath(); ctx0.moveTo(bx0, by0 + bh0 * 0.5); ctx0.lineTo(bx0 + bw0, by0 + bh0 * 0.5); ctx0.stroke(); }
  }
  ctx0.beginPath(); ctx0.moveTo(128, 448); ctx0.lineTo(384, 448); ctx0.stroke();
  const d0 = ctx0.getImageData(0, 0, S, S).data;
  const emblem = new Float32Array(S * S);
  for (let k = 0; k < S * S; k++) emblem[k] = d0[k * 4] / 255;
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x, g = n[k], fn = f[k], em = emblem[k];
    const plank = Math.floor(y / 128), ly = y % 128;
    const seam = 1 - smooth(0.5, 3, Math.min(ly, 128 - ly));
    let v = clamp(0.34 + 0.44 * g + 0.1 * (fn - 0.5) + (plank % 2 ? 0.08 : -0.04), 0, 1);
    let colr = mix3([30, 20, 12], [92, 64, 38], v);
    colr = mix3(colr, [12, 8, 5], seam * 0.8);
    const gm = smooth(0.08, 0.4, em);
    colr = mix3(colr, mix3([140, 104, 44], [250, 212, 120], clamp(g * 0.7 + fn * 0.4, 0, 1)), gm);
    ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
    height[k] = g * 0.3 + gm * 0.35 - seam * 0.45;
    ao[k] = clamp(1 - seam * 0.6, 0, 1);
    rough[k] = clamp(0.74 - 0.36 * gm + 0.1 * (g - 0.5), 0.3, 0.95);
    metal[k] = clamp(gm * 0.8, 0, 1);
  }
  ac.putImageData(ai, 0, 0);
  return { key: 'signboard', label: 'Tavern Sign', size: S, tile: 0.7, albedo: albedo, normal: normalCanvas(height, S, 9), orm: ormCanvas(ao, rough, metal, S) };
};

/* 15. coarse linen / homespun (512) — tile 0.5 m */
TownTex.linen = function () {
  const S = 512;
  const fold = fbmField(S, { cellsX: 5, cellsY: 2, oct: 4, gain: 0.55, seed: 1501 });
  const fine = fbmField(S, { cells: 80, oct: 2, gain: 0.5, seed: 1502 });
  const wear = fbmField(S, { cells: 4, oct: 5, gain: 0.55, seed: 1503 });
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x, f = fold[k], fn = fine[k], wr = wear[k];
    const cx = Math.floor(x / 4), cy = Math.floor(y / 4);
    const wx = ((x % 4) + 0.5) / 4, wy = ((y % 4) + 0.5) / 4;
    let wv = ((cx + cy) & 1) === 0 ? Math.sin(wx * Math.PI) : Math.sin(wy * Math.PI);
    wv = Math.pow(wv, 0.6);
    const shade = (0.68 + 0.34 * wv) * (0.6 + 0.62 * f);
    let colr = [Math.min(255, 206 * shade), Math.min(255, 188 * shade), Math.min(255, 154 * shade)];
    const dirt = smooth(0.58, 0.9, wr * 0.7 + fn * 0.3) * 0.42;
    colr = mix3(colr, [96, 80, 60], dirt);
    colr = mix3(colr, [236, 224, 198], smooth(0.55, 0.85, f) * 0.24);
    ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
    height[k] = f * 0.55 + wv * 0.26 + fn * 0.05;
    ao[k] = clamp(0.72 + 0.28 * smooth(0.2, 0.82, f), 0, 1);
    rough[k] = clamp(0.88 + 0.06 * (fn - 0.5), 0.72, 0.98);
    metal[k] = 0;
  }
  ac.putImageData(ai, 0, 0);
  return { key: 'linen', label: 'Homespun Linen', size: S, tile: 0.5, albedo: albedo, normal: normalCanvas(height, S, 15), orm: ormCanvas(ao, rough, metal, S) };
};

/* 16. deep crimson wool cloth (512) — tile 0.5 m */
TownTex.clothCrimson = function () {
  const S = 512;
  const fold = fbmField(S, { cellsX: 5, cellsY: 2, oct: 4, gain: 0.55, seed: 1601 });
  const fine = fbmField(S, { cells: 90, oct: 2, gain: 0.5, seed: 1602 });
  const wear = fbmField(S, { cells: 4, oct: 5, gain: 0.55, seed: 1603 });
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x, f = fold[k], fn = fine[k], wr = wear[k];
    const cx = Math.floor(x / 4), cy = Math.floor(y / 4);
    const wx = ((x % 4) + 0.5) / 4, wy = ((y % 4) + 0.5) / 4;
    let wv = ((cx + cy) & 1) === 0 ? Math.sin(wx * Math.PI) : Math.sin(wy * Math.PI);
    wv = Math.pow(wv, 0.6);
    const shade = (0.62 + 0.42 * wv) * (0.54 + 0.72 * f);
    let colr = [Math.min(255, 118 * shade), Math.min(255, 24 * shade + 6), Math.min(255, 34 * shade + 6)];
    colr = mix3(colr, [150 * (0.8 + 0.3 * wv), 66 * (0.8 + 0.3 * wv), 56 * (0.8 + 0.3 * wv)], smooth(0.58, 0.9, wr * 0.7 + fn * 0.3) * 0.42);
    colr = mix3(colr, [30, 10, 14], smooth(0.62, 0.94, wr * 0.62 + fn * 0.44) * 0.5);
    if (fn > 0.84) colr = mix3(colr, [176, 128, 108], 0.16);
    ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
    height[k] = f * 0.6 + wv * 0.22 + fn * 0.05 + wr * 0.05;
    ao[k] = clamp(0.70 + 0.30 * smooth(0.18, 0.82, f), 0, 1);
    rough[k] = clamp(0.86 + 0.08 * (fn - 0.5), 0.7, 0.98);
    metal[k] = 0;
  }
  ac.putImageData(ai, 0, 0);
  return { key: 'clothCrimson', label: 'Crimson Wool', size: S, tile: 0.5, albedo: albedo, normal: normalCanvas(height, S, 18), orm: ormCanvas(ao, rough, metal, S) };
};

/* 17. charcoal-black wool cloth (512) — tile 0.5 m */
TownTex.clothBlack = function () {
  const S = 512;
  const fold = fbmField(S, { cellsX: 5, cellsY: 2, oct: 4, gain: 0.55, seed: 1701 });
  const fine = fbmField(S, { cells: 90, oct: 2, gain: 0.5, seed: 1702 });
  const wear = fbmField(S, { cells: 4, oct: 5, gain: 0.55, seed: 1703 });
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x, f = fold[k], fn = fine[k], wr = wear[k];
    const cx = Math.floor(x / 4), cy = Math.floor(y / 4);
    const wx = ((x % 4) + 0.5) / 4, wy = ((y % 4) + 0.5) / 4;
    let wv = ((cx + cy) & 1) === 0 ? Math.sin(wx * Math.PI) : Math.sin(wy * Math.PI);
    wv = Math.pow(wv, 0.6);
    const shade = (0.56 + 0.46 * wv) * (0.55 + 0.7 * f);
    let colr = [Math.min(255, 46 * shade + 4), Math.min(255, 44 * shade + 4), Math.min(255, 50 * shade + 5)];
    colr = mix3(colr, [92, 86, 84], smooth(0.6, 0.92, wr * 0.7 + fn * 0.3) * 0.44);
    colr = mix3(colr, [10, 10, 12], smooth(0.6, 0.94, wr * 0.6 + fn * 0.44) * 0.5);
    ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
    height[k] = f * 0.6 + wv * 0.22 + fn * 0.05 + wr * 0.05;
    ao[k] = clamp(0.70 + 0.30 * smooth(0.18, 0.82, f), 0, 1);
    rough[k] = clamp(0.84 + 0.1 * (fn - 0.5), 0.66, 0.98);
    metal[k] = 0;
  }
  ac.putImageData(ai, 0, 0);
  return { key: 'clothBlack', label: 'Black Wool', size: S, tile: 0.5, albedo: albedo, normal: normalCanvas(height, S, 18), orm: ormCanvas(ao, rough, metal, S) };
};

/* 18. grizzled fur pelt (512) — tile 0.4 m */
TownTex.fur = function () {
  const S = 512;
  const s1 = fbmField(S, { cellsX: 60, cellsY: 6, oct: 3, gain: 0.55, seed: 1801 });
  const s2 = fbmField(S, { cellsX: 140, cellsY: 10, oct: 2, gain: 0.5, seed: 1802 });
  const patch = fbmField(S, { cells: 6, oct: 4, gain: 0.55, seed: 1803 });
  const albedo = mkCanvas(S, S), ac = albedo.getContext('2d', { willReadFrequently: true }), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x, a = s1[k], b = s2[k], pt = patch[k];
    const strand = clamp(a * 0.56 + b * 0.36 + 0.16, 0, 1);
    let v = smooth(0.22, 0.82, strand);
    let colr = mix3([30, 24, 20], [128, 108, 86], v);
    colr = mix3(colr, [206, 192, 168], smooth(0.68, 0.94, strand * 0.7 + b * 0.36) * 0.55);
    colr = mix3(colr, [58, 44, 34], smooth(0.55, 0.9, pt * 0.8 + (1 - strand) * 0.3) * 0.45);
    ad[i] = colr[0]; ad[i + 1] = colr[1]; ad[i + 2] = colr[2]; ad[i + 3] = 255; i += 4;
    height[k] = strand * 0.85;
    ao[k] = clamp(0.6 + 0.4 * strand, 0, 1);
    rough[k] = clamp(0.82 + 0.12 * (1 - strand), 0.7, 0.98);
    metal[k] = 0;
  }
  ac.putImageData(ai, 0, 0);
  return { key: 'fur', label: 'Grizzled Fur', size: S, tile: 0.4, albedo: albedo, normal: normalCanvas(height, S, 16), orm: ormCanvas(ao, rough, metal, S) };
};

export const TOWN_TEX_ORDER = ['ashlar', 'cobble', 'iron', 'oak', 'leather', 'brass', 'banner', 'clothIvory', 'skin', 'hair', 'hairGrey', 'rune', 'water', 'signboard', 'linen', 'clothCrimson', 'clothBlack', 'fur', 'slate', 'plaster'];

/* texture record cache */
const _texCache = {};
export function getTownTexRecord(key) {
  if (!_texCache[key]) _texCache[key] = TownTex[key]();
  return _texCache[key];
}
export function dropTownTexRecord(key) { delete _texCache[key]; }
export function ensureTownTextures(keys) {
  keys = keys || TOWN_TEX_ORDER;
  for (let i = 0; i < keys.length; i++) getTownTexRecord(keys[i]);
  return true;
}

/* ─────────── PBR material factory ─────────── */
const _matCache = new Map();
let _maxAniso = 8;
export function setMaxAnisotropy(v) { _maxAniso = v || 8; }

function _canvasTex(canvas, srgb) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = _maxAniso;
  if ('colorSpace' in t) t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  else t.encoding = srgb ? 3001 : 3000;
  t.needsUpdate = true;
  return t;
}

const _txCache = {};
function textureSet(key) {
  if (_txCache[key]) return _txCache[key];
  const rec = getTownTexRecord(key);
  const set = {
    rec: rec,
    map: _canvasTex(rec.albedo, true),
    normalMap: _canvasTex(rec.normal, false),
    orm: _canvasTex(rec.orm, false),
    emissiveMap: rec.emissive ? _canvasTex(rec.emissive, true) : null
  };
  _txCache[key] = set;
  return set;
}

/* getTownMaterial(key, opt) — cached MeshStandardMaterial
   opt: { name, color, ns(normalScale), ao, env, rough, metal, side, transparent, opacity, emissive(0xrrggbb), emissiveBoost, depthWrite, tiling(t) }
   tiling repeats the UV (texture.repeat) — geometry already carries world/tile UVs. */
export function getTownMaterial(key, opt) {
  opt = opt || {};
  const ck = key + '|' + JSON.stringify(opt);
  if (_matCache.has(ck)) return _matCache.get(ck);
  const ts = textureSet(key);
  const params = {
    name: key + (opt.name ? '_' + opt.name : ''),
    map: ts.map,
    normalMap: ts.normalMap,
    aoMap: ts.orm, roughnessMap: ts.orm, metalnessMap: ts.orm,
    roughness: opt.rough === undefined ? 1.0 : opt.rough,
    metalness: opt.metal === undefined ? 1.0 : opt.metal,
    normalScale: new THREE.Vector2(opt.ns === undefined ? 1.0 : opt.ns, opt.ns === undefined ? 1.0 : opt.ns),
    aoMapIntensity: opt.ao === undefined ? 0.9 : opt.ao,
    envMapIntensity: opt.env === undefined ? 0.85 : opt.env,
    color: opt.color === undefined ? 0xffffff : opt.color,
    side: opt.side === undefined ? THREE.FrontSide : opt.side
  };
  if (opt.transparent) { params.transparent = true; params.opacity = opt.opacity === undefined ? 0.85 : opt.opacity; }
  if (opt.depthWrite === false) params.depthWrite = false;
  const m = new THREE.MeshStandardMaterial(params);
  if (ts.emissiveMap) {
    m.emissiveMap = ts.emissiveMap;
    m.emissive = new THREE.Color(opt.emissive === undefined ? 0xffffff : opt.emissive);
    m.emissiveIntensity = opt.emissiveBoost === undefined ? 1.6 : opt.emissiveBoost;
  } else if (opt.emissive !== undefined) {
    m.emissive = new THREE.Color(opt.emissive);
    m.emissiveIntensity = opt.emissiveBoost === undefined ? 1.0 : opt.emissiveBoost;
  }
  _matCache.set(ck, m);
  return m;
}

/* ═══════════════════════════════════════════════════════════════
   CANVAS FX TEXTURES (sprites, fog, flame) — plain THREE.CanvasTexture
   ═══════════════════════════════════════════════════════════════ */
export function radialGlowCanvas(size, stops) {
  const c = mkCanvas(size), ctx = c.getContext('2d', { willReadFrequently: true });
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  const st = stops || [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,220,150,0.6)'], [0.7, 'rgba(255,140,40,0.18)'], [1, 'rgba(255,80,0,0)']];
  for (let i = 0; i < st.length; i++) g.addColorStop(st[i][0], st[i][1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  return c;
}

export function softSparkCanvas(size) {
  const c = mkCanvas(size), ctx = c.getContext('2d', { willReadFrequently: true });
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,236,180,0.95)');
  g.addColorStop(0.55, 'rgba(255,150,50,0.45)');
  g.addColorStop(1, 'rgba(255,90,10,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  return c;
}

export function smokePuffCanvas(size, seed) {
  const c = mkCanvas(size), ctx = c.getContext('2d', { willReadFrequently: true });
  const rnd = rng32(seed || 77);
  ctx.clearRect(0, 0, size, size);
  for (let i = 0; i < 14; i++) {
    const cx = size * (0.30 + rnd() * 0.40), cy = size * (0.32 + rnd() * 0.36), rad = size * (0.14 + rnd() * 0.20);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    g.addColorStop(0, 'rgba(210,216,230,0.20)'); g.addColorStop(0.6, 'rgba(190,198,215,0.09)'); g.addColorStop(1, 'rgba(180,188,205,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, rad, 0, TAU); ctx.fill();
  }
  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.5);
  mask.addColorStop(0, 'rgba(0,0,0,1)'); mask.addColorStop(0.62, 'rgba(0,0,0,0.8)'); mask.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = mask; ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

/* tileable ground fog alpha texture (512) — white smoke, alpha = density */
export function fogTileCanvas(size) {
  const S = size || 512;
  const a1 = fbmField(S, { cellsX: 4, cellsY: 4, oct: 5, gain: 0.55, seed: 2101 });
  const a2 = fbmField(S, { cellsX: 10, cellsY: 10, oct: 3, gain: 0.5, seed: 2102 });
  const c = mkCanvas(S, S), ctx = c.getContext('2d', { willReadFrequently: true }), img = ctx.createImageData(S, S), d = img.data;
  let i = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x;
    const n = smooth(0.36, 0.82, a1[k] * 0.72 + a2[k] * 0.34);
    d[i] = 196; d[i + 1] = 206; d[i + 2] = 226; d[i + 3] = Math.round(n * 200); i += 4;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* puddle blob mask (256) — irregular soft-edged white blob; alpha = water mask */
export function puddleBlobCanvas(size, seed) {
  const S = size || 256, c = mkCanvas(S, S), ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, S, S);
  const rnd = rng32(seed || 4242);
  const src = mkCanvas(S, S), sc = src.getContext('2d', { willReadFrequently: true });
  sc.fillStyle = '#fff';
  sc.beginPath();
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + (rnd() - 0.5) * 0.35;
    const rr = S * (0.13 + rnd() * 0.11);
    const cx = S / 2 + Math.cos(a) * S * (0.08 + rnd() * 0.10);
    const cy = S / 2 + Math.sin(a) * S * (0.08 + rnd() * 0.10);
    sc.moveTo(cx + rr, cy); sc.arc(cx, cy, rr, 0, TAU);
  }
  sc.arc(S / 2, S / 2, S * 0.20, 0, TAU);
  sc.fill();
  let blurred = false;
  try {
    ctx.filter = 'blur(' + Math.max(2, Math.round(S * 0.022)) + 'px)';
    ctx.drawImage(src, 0, 0);
    ctx.filter = 'none';
    blurred = true;
  } catch (e) { blurred = false; }
  if (!blurred) ctx.drawImage(src, 0, 0);
  // inner mask: keep the rim translucent & centre denser (wet rim → deeper centre)
  ctx.globalCompositeOperation = 'destination-in';
  const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.12, S / 2, S / 2, S * 0.5);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.72, 'rgba(0,0,0,0.86)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

/* ═══════════════════════════════════════════════════════════════
   v4.3 — 원화풍 그림 물웅덩이(512) · 미세 하이라이트 글린트(128) · 성벽 안개 띠(512×160)
   실시간 평면 반사(Planar Reflection) 대신 하늘·성곽·횃불이 은은하게 비치는
   수채/원화풍 물웅덩이를 알파 블렌딩 텍스처 한 장으로 그려 얹는다(가볍고 예쁜 눈속임).
   ═══════════════════════════════════════════════════════════════ */
function _blobMaskCanvas(S, seed) {
  const rnd = rng32(seed || 4242);
  const src = mkCanvas(S, S), sc = src.getContext('2d', { willReadFrequently: true });
  sc.fillStyle = '#fff';
  sc.beginPath();
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + (rnd() - 0.5) * 0.35;
    const rr = S * (0.13 + rnd() * 0.11);
    const cx = S / 2 + Math.cos(a) * S * (0.08 + rnd() * 0.10);
    const cy = S / 2 + Math.sin(a) * S * (0.08 + rnd() * 0.10);
    sc.moveTo(cx + rr, cy); sc.arc(cx, cy, rr, 0, TAU);
  }
  sc.arc(S / 2, S / 2, S * 0.20, 0, TAU);
  sc.fill();
  const m = mkCanvas(S, S), mc = m.getContext('2d', { willReadFrequently: true });
  mc.clearRect(0, 0, S, S);
  let blurred = false;
  try {
    mc.filter = 'blur(' + Math.max(2, Math.round(S * 0.018)) + 'px)';
    mc.drawImage(src, 0, 0); mc.filter = 'none'; blurred = true;
  } catch (e) { blurred = false; }
  if (!blurred) mc.drawImage(src, 0, 0);
  return m;
}

/* 수채/원화풍 물웅덩이 그림 텍스처 — 바깥은 투명(알파), 안쪽은 하늘·성곽·횃불 반사 + 젖은 테두리 + 물결 하이라이트.
   variant 0/1 로 블롭 모양·반사 구도를 조금씩 달리해 16개 웅덩이가 서로 달라 보이게 한다. */
export function puddleArtCanvas(size, seed, variant) {
  const S = size || 512, sd = (seed || 4242) | 0, vr = (variant | 0) ? 1 : 0;
  const c = mkCanvas(S, S), ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, S, S);
  const mask = _blobMaskCanvas(S, sd + vr * 977);

  /* ① 수면 바탕 — 위(먼 하늘)에서 아래(가까운 그늘)로 시원한 저녁 하늘 그라데이션 */
  const sky = ctx.createLinearGradient(0, S * 0.06, 0, S * 0.94);
  if (vr === 0) {
    sky.addColorStop(0.00, 'rgba(150,190,228,0.96)');
    sky.addColorStop(0.22, 'rgba(104,150,196,0.94)');
    sky.addColorStop(0.52, 'rgba(62,102,142,0.92)');
    sky.addColorStop(0.80, 'rgba(38,70,102,0.92)');
    sky.addColorStop(1.00, 'rgba(26,48,74,0.94)');
  } else {
    sky.addColorStop(0.00, 'rgba(166,198,232,0.96)');
    sky.addColorStop(0.24, 'rgba(112,156,200,0.94)');
    sky.addColorStop(0.55, 'rgba(70,108,146,0.92)');
    sky.addColorStop(0.82, 'rgba(42,74,106,0.92)');
    sky.addColorStop(1.00, 'rgba(28,50,76,0.94)');
  }
  ctx.fillStyle = sky; ctx.fillRect(0, 0, S, S);

  /* ② 반사된 성곽 실루엣 — 위쪽에 흉벽·탑의 어두운 남색 그림자(물결에 따라 일렁이게) */
  const drawWallReflection = function () {
    const wallY = S * (vr ? 0.30 : 0.27);
    ctx.save();
    ctx.fillStyle = 'rgba(18,32,52,0.72)';
    // 흉벽(크레넬) — 사각 톱니
    for (let x = -10; x < S + 10; x += S * 0.085) {
      const hh = S * (0.030 + 0.016 * Math.sin(x * 0.045 + sd));
      ctx.fillRect(x, wallY - hh, S * 0.050, hh + S * 0.020);
    }
    ctx.fillRect(0, wallY, S, S * 0.055);
    // 탑 2기(높이·위치를 variant 로 이동)
    const towers = vr === 0 ? [[0.24, 0.20], [0.70, 0.16]] : [[0.32, 0.19], [0.66, 0.22]];
    for (const tw of towers) {
      const tx = S * tw[0], th = S * tw[1], twW = S * 0.085;
      ctx.fillRect(tx, wallY - th, twW, th + S * 0.03);
      ctx.beginPath(); ctx.moveTo(tx - S * 0.012, wallY - th); ctx.lineTo(tx + twW * 0.5, wallY - th - S * 0.085); ctx.lineTo(tx + twW + S * 0.012, wallY - th); ctx.closePath(); ctx.fill();
    }
    // 물결 일렁임 — 아래로 갈수록 흐려지는 물결 띠
    const rnd = rng32(sd + 351 + vr * 17);
    for (let i = 0; i < 7; i++) {
      const k = i / 6;
      ctx.strokeStyle = 'rgba(18,34,56,' + (0.42 * (1 - k * 0.82)).toFixed(3) + ')';
      ctx.lineWidth = S * (0.016 + 0.012 * k);
      ctx.beginPath();
      const yy = wallY + S * 0.045 + k * S * 0.17;
      for (let x = 0; x <= S; x += 14) {
        const wy = yy + Math.sin(x * 0.06 + i * 1.7 + rnd() * 2) * S * (0.008 + 0.018 * k);
        if (x === 0) ctx.moveTo(x, wy); else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
    ctx.restore();
  };
  drawWallReflection();

  /* ③ 반사된 따뜻한 횃불·랜턴 빛 — 아래쪽에 길게 번지는 호박빛 물결 */
  const warmSpot = function (x, y, rx, ry, col, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, 1);
    g.addColorStop(0, 'rgba(' + col + ',' + a + ')');
    g.addColorStop(0.45, 'rgba(' + col + ',' + (a * 0.55).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(' + col + ',0)');
    ctx.save(); ctx.translate(x, y); ctx.scale(rx, ry); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU); ctx.fill(); ctx.restore();
  };
  if (vr === 0) {
    warmSpot(S * 0.66, S * 0.72, S * 0.10, S * 0.22, '255,186,110', 0.62);
    warmSpot(S * 0.30, S * 0.78, S * 0.075, S * 0.16, '255,150,84', 0.42);
    warmSpot(S * 0.50, S * 0.60, S * 0.055, S * 0.12, '255,214,150', 0.34);
    warmSpot(S * 0.14, S * 0.50, S * 0.07, S * 0.15, '214,170,255', 0.22);
  } else {
    warmSpot(S * 0.36, S * 0.70, S * 0.10, S * 0.21, '255,190,116', 0.60);
    warmSpot(S * 0.70, S * 0.76, S * 0.08, S * 0.17, '255,148,84', 0.44);
    warmSpot(S * 0.52, S * 0.58, S * 0.06, S * 0.12, '255,220,160', 0.32);
    warmSpot(S * 0.84, S * 0.48, S * 0.07, S * 0.15, '190,160,255', 0.20);
  }

  /* ④ 잔잔한 물결·반짝임 — 시원한 수채 붓터치와 작은 별빛 */
  const rnd2 = rng32(sd + 733 + vr * 41);
  ctx.save(); ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const yy = S * (0.22 + rnd2() * 0.60), x0 = S * (0.10 + rnd2() * 0.35), ww = S * (0.12 + rnd2() * 0.28);
    const warm = rnd2() < 0.35;
    ctx.strokeStyle = warm ? 'rgba(255,226,176,' + (0.22 + rnd2() * 0.2).toFixed(3) + ')' : 'rgba(214,236,255,' + (0.20 + rnd2() * 0.24).toFixed(3) + ')';
    ctx.lineWidth = S * (0.005 + rnd2() * 0.008);
    ctx.beginPath();
    ctx.moveTo(x0, yy);
    ctx.quadraticCurveTo(x0 + ww * 0.5, yy - S * (0.012 + rnd2() * 0.02), x0 + ww, yy + S * (rnd2() - 0.5) * 0.02);
    ctx.stroke();
  }
  for (let i = 0; i < 12; i++) {
    const x = S * (0.16 + rnd2() * 0.68), y = S * (0.18 + rnd2() * 0.62), rr = S * (0.004 + rnd2() * 0.007);
    ctx.fillStyle = rnd2() < 0.4 ? 'rgba(255,240,206,0.85)' : 'rgba(230,244,255,0.8)';
    ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fill();
  }
  ctx.restore();

  /* ⑤ 은은한 물그늘 — 아래쪽을 살짝 더 짙은 청록으로(깊이감) */
  const shade = ctx.createLinearGradient(0, S * 0.55, 0, S);
  shade.addColorStop(0, 'rgba(10,24,40,0)');
  shade.addColorStop(1, 'rgba(10,24,40,0.36)');
  ctx.fillStyle = shade; ctx.fillRect(0, 0, S, S);

  /* ⑥ 블롭 마스크로 오려내기 — 바깥은 완전 투명 */
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(mask, 0, 0);
  // 안쪽 알파 프로필(가장자리로 갈수록 살짝 옅게 → 바닥 돌결이 비쳐 보임)
  const prof = ctx.createRadialGradient(S / 2, S / 2, S * 0.16, S / 2, S / 2, S * 0.50);
  prof.addColorStop(0, 'rgba(0,0,0,1)'); prof.addColorStop(0.72, 'rgba(0,0,0,0.93)'); prof.addColorStop(1, 'rgba(0,0,0,0.80)');
  ctx.fillStyle = prof; ctx.fillRect(0, 0, S, S);
  ctx.globalCompositeOperation = 'source-over';

  /* ⑦ 축축한 젖은 테두리 — 블롭 안쪽 가장자리를 따라 짙은 남색 띠 + 위쪽 모서리 미세 하이라이트 */
  const ring = mkCanvas(S, S), rc = ring.getContext('2d', { willReadFrequently: true });
  rc.drawImage(mask, 0, 0);
  rc.globalCompositeOperation = 'destination-out';
  rc.drawImage(mask, S * 0.045, S * 0.045, S * 0.91, S * 0.91);
  rc.globalCompositeOperation = 'source-in';
  const rimG = rc.createLinearGradient(0, 0, 0, S);
  rimG.addColorStop(0, 'rgba(10,16,28,0.72)'); rimG.addColorStop(0.5, 'rgba(8,13,22,0.62)'); rimG.addColorStop(1, 'rgba(6,10,18,0.78)');
  rc.fillStyle = rimG; rc.fillRect(0, 0, S, S);
  ctx.drawImage(ring, 0, 0);
  // 하이라이트 — 테두리 위쪽(빛 받는 쪽)에 시원한 반짝임 한 줄
  const hl = mkCanvas(S, S), hc = hl.getContext('2d', { willReadFrequently: true });
  hc.drawImage(ring, 0, 0);
  hc.globalCompositeOperation = 'source-in';
  const hlG = hc.createLinearGradient(0, 0, 0, S);
  hlG.addColorStop(0, 'rgba(226,242,255,0.95)'); hlG.addColorStop(0.42, 'rgba(190,220,250,0.35)'); hlG.addColorStop(0.7, 'rgba(190,220,250,0)');
  hc.fillStyle = hlG; hc.fillRect(0, 0, S, S);
  ctx.globalAlpha = 0.85; ctx.drawImage(hl, 0, 0); ctx.globalAlpha = 1;
  return c;
}

/* 미세 하이라이트 글린트(128) — 웅덩이 위에 additive 로 얹는 작은 반짝임 */
export function puddleGlintCanvas(size) {
  const S = size || 128, c = mkCanvas(S, S), ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.18, 'rgba(224,240,255,0.55)'); g.addColorStop(0.5, 'rgba(170,210,255,0.16)'); g.addColorStop(1, 'rgba(150,200,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  // 가로·세로 십자 반짝임
  const cross = ctx.createLinearGradient(0, 0, S, 0);
  cross.addColorStop(0, 'rgba(255,255,255,0)'); cross.addColorStop(0.5, 'rgba(255,255,255,0.85)'); cross.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = cross; ctx.fillRect(S * 0.14, S / 2 - S * 0.012, S * 0.72, S * 0.024);
  const crossV = ctx.createLinearGradient(0, 0, 0, S);
  crossV.addColorStop(0, 'rgba(255,255,255,0)'); crossV.addColorStop(0.5, 'rgba(255,255,255,0.65)'); crossV.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = crossV; ctx.fillRect(S / 2 - S * 0.010, S * 0.20, S * 0.020, S * 0.60);
  return c;
}

/* 성벽 안개 띠(512×160) — 원경 성벽 쪽에만 층지어 깔리는 가로 물안개. 사방 가장자리가 투명하게 페이드된다. */
export function mistBandCanvas(w, h, seed) {
  const W = w || 512, H = h || 160, sd = (seed || 91) | 0;
  const n1 = fbmField(256, { cellsX: 5, cellsY: 2, oct: 4, gain: 0.55, seed: sd * 7 + 3 });
  const n2 = fbmField(256, { cellsX: 12, cellsY: 4, oct: 3, gain: 0.5, seed: sd * 7 + 5 });
  const c = mkCanvas(W, H), ctx = c.getContext('2d', { willReadFrequently: true }), img = ctx.createImageData(W, H), d = img.data;
  let i = 0;
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1);
    const band = Math.pow(Math.sin(Math.PI * v), 1.25);
    const ny = Math.min(255, Math.floor(v * 255)) * 256;
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1);
      const ex = smooth(0.0, 0.14, u) * (1 - smooth(0.80, 1.0, u));
      const nx = Math.min(255, Math.floor(u * 255));
      const k = ny + nx;
      const wisp = smooth(0.30, 0.86, n1[k] * 0.72 + n2[k] * 0.36);
      const a = clamp(band * ex * (0.20 + 0.80 * wisp), 0, 1);
      d[i] = 182; d[i + 1] = 200; d[i + 2] = 230; d[i + 3] = Math.round(a * 255); i += 4;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* whole-plaza ground paint overlay (512) — large-scale damp stains, moss patches & worn pale dust.
   mapped once across the plaza (non-repeating) so the 2 m tile grid never reads as a checkerboard. */
export function groundOverlayCanvas(size, seed) {
  const S = size || 512, sd = (seed || 7) | 0;
  const wetF = fbmField(S, { cells: 4, oct: 5, gain: 0.55, seed: sd * 31 + 1 });
  const mossF = fbmField(S, { cells: 6, oct: 5, gain: 0.56, seed: sd * 31 + 2 });
  const dustF = fbmField(S, { cells: 3, oct: 4, gain: 0.55, seed: sd * 31 + 3 });
  const c = mkCanvas(S, S), ctx = c.getContext('2d', { willReadFrequently: true }), img = ctx.createImageData(S, S), d = img.data;
  let i = 0;
  for (let y = 0; y < S; y++) {
    const v = y / (S - 1) * 2 - 1;
    for (let x = 0; x < S; x++) {
      const u = x / (S - 1) * 2 - 1;
      const k = y * S + x;
      const edge = smooth(0.55, 1.0, Math.max(Math.abs(u), Math.abs(v)));
      const wet = smooth(0.50, 0.76, wetF[k]);
      const moss = smooth(0.54, 0.86, mossF[k] + edge * 0.30) * (0.30 + 0.70 * edge);
      const dust = smooth(0.55, 0.84, dustF[k]) * (1 - edge * 0.5);
      let r = 0, g = 0, b = 0, a = 0;
      const over = function (cr, cg, cb, ca) { if (ca <= 0) return; const na = ca + a * (1 - ca); r = (cr * ca + r * a * (1 - ca)) / (na || 1); g = (cg * ca + g * a * (1 - ca)) / (na || 1); b = (cb * ca + b * a * (1 - ca)) / (na || 1); a = na; };
      over(14, 18, 26, wet * 0.46);
      over(56, 78, 44, moss * 0.52);
      over(152, 148, 134, dust * 0.14);
      d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = Math.round(clamp(a, 0, 1) * 255); i += 4;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* flame tongue gradient texture (128×160) — additive flame card */
export function flameCardCanvas() {
  const w = 128, h = 160, c = mkCanvas(w, h), ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(w / 2, h * 0.03);
  ctx.bezierCurveTo(w * 0.86, h * 0.42, w * 0.88, h * 0.74, w / 2, h * 0.97);
  ctx.bezierCurveTo(w * 0.12, h * 0.74, w * 0.14, h * 0.42, w / 2, h * 0.03);
  ctx.closePath(); ctx.clip();
  const g = ctx.createRadialGradient(w / 2, h * 0.72, 2, w / 2, h * 0.55, w * 0.62);
  // v4.8.2 — 불꽃 심지 과노출(흰 뭉개짐) 제거: 따뜻한 금빛→주황 심지로 형상이 또렷하게 보이도록 낮춘 코어.
  g.addColorStop(0, 'rgba(255,212,118,0.96)');
  g.addColorStop(0.22, 'rgba(255,172,60,0.90)');
  g.addColorStop(0.52, 'rgba(255,110,24,0.62)');
  g.addColorStop(1, 'rgba(184,42,4,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.restore();
  return c;
}

/* ═══════════════════════════════════════════════════════════════
   v4.5 — 큰 실사 마을(아르덴 성) 바닥·지형 캔버스
   · townGroundCanvas    : 마을 전체 숲바닥(어두운 이끼 잔디·흙 패치) — 한 장 비반복 매핑
   · dirtRoadCanvas      : 젖은 흙길 S자 리본용 텍스처(RGBA — 양쪽 가장자리 페이드, 위아래 타일링)
   · ancientSlabCanvas   : 이끼 낀 고대 석판 광장(불규칙 판석 · 가장자리 페더) — 한 장 비반복
   · wetPuddleCanvas     : 자연스럽게 스며든 어두운 물웅덩이(하늘·호박빛 반사) — 파란 젤리 원반 대체
   · windowLitCanvas     : 따뜻한 노란 불빛이 새는 창문 유리(창틀·멀리언 내장)
   ═══════════════════════════════════════════════════════════════ */
export function townGroundCanvas(w, h, seed) {
  const W = w || 1024, H = h || 768, sd = (seed || 4501) | 0, S = 1024;
  const gBig = fbmField(S, { cells: 4, oct: 5, gain: 0.56, seed: sd + 1 });
  const gMed = fbmField(S, { cells: 12, oct: 4, gain: 0.52, seed: sd + 2 });
  const gFine = fbmField(S, { cells: 64, oct: 3, gain: 0.55, seed: sd + 3 });
  const dirtF = fbmField(S, { cells: 5, oct: 5, gain: 0.56, seed: sd + 4 });
  const mossF = fbmField(S, { cells: 8, oct: 4, gain: 0.54, seed: sd + 5 });
  const c = mkCanvas(W, H), ctx = c.getContext('2d', { willReadFrequently: true }), img = ctx.createImageData(W, H), d = img.data;
  let i = 0;
  for (let y = 0; y < H; y++) {
    const sy = Math.min(S - 1, Math.floor(y * S / H));
    for (let x = 0; x < W; x++) {
      const sx = Math.min(S - 1, Math.floor(x * S / W));
      const k = sy * S + sx;
      const big = gBig[k], med = gMed[k], fine = gFine[k], df = dirtF[k], mf = mossF[k];
      // 어두운 숲바닥 이끼 잔디 — 밤 톤에 맞게 차분하게(푸른기 있는 딥 그린)
      let v = clamp(0.20 + 0.42 * big + 0.24 * (med - 0.5) + 0.10 * (fine - 0.5), 0, 1);
      let colr = mix3([14, 24, 18], [42, 62, 38], v);
      // 이끼·풀숲 밝은 패치
      colr = mix3(colr, [58, 80, 46], smooth(0.54, 0.86, mf * 0.75 + med * 0.3) * 0.45);
      // 마른 흙 · 밟혀 드러난 흙 패치
      const dirt = smooth(0.50, 0.78, df * 0.8 + big * 0.22);
      const soil = mix3([34, 26, 18], [66, 52, 36], clamp(0.30 + 0.5 * med + 0.2 * (fine - 0.5), 0, 1));
      colr = mix3(colr, soil, dirt * 0.80);
      // 자갈·나뭇잎 점점이
      if (fine > 0.78) colr = mix3(colr, [102, 92, 74], (fine - 0.78) * 1.3);
      adSet(d, i, colr[0], colr[1], colr[2], 255); i += 4;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
function adSet(d, i, r, g, b, a) { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a; }

/* 젖은 흙길 리본 텍스처 (256) — u(가로) 양쪽 가장자리 페이드 · v(세로) 타일링. RGBA */
export function dirtRoadCanvas(seed) {
  const S = 256, sd = (seed || 4601) | 0;
  const big = fbmField(S, { cells: 4, oct: 4, gain: 0.55, seed: sd + 1 });
  const med = fbmField(S, { cells: 10, oct: 4, gain: 0.52, seed: sd + 2 });
  const fine = fbmField(S, { cells: 40, oct: 3, gain: 0.55, seed: sd + 3 });
  const wetF = fbmField(S, { cells: 3, oct: 4, gain: 0.55, seed: sd + 4 });
  const c = mkCanvas(S, S), ctx = c.getContext('2d', { willReadFrequently: true }), img = ctx.createImageData(S, S), d = img.data;
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x, u = x / (S - 1);
      const big1 = big[k], med1 = med[k], fine1 = fine[k], wf = wetF[k];
      const ac = Math.abs(u - 0.5);
      const edge = 1 - smooth(0.28, 0.495, ac + (med1 - 0.5) * 0.10 + (fine1 - 0.5) * 0.05);
      // 젖은 흙 바탕 — 차가운 갈색·짙은 이끼 섞임
      let v = clamp(0.30 + 0.46 * med1 + 0.24 * (big1 - 0.5) + 0.12 * (fine1 - 0.5), 0, 1);
      let colr = mix3([26, 20, 14], [82, 64, 44], v);
      // 수레바퀴 자국 — 양쪽으로 어두운 두 줄
      const rut = Math.exp(-Math.pow((ac - 0.20) / 0.045, 2)) * 0.5;
      colr = mix3(colr, [22, 20, 20], clamp(rut, 0, 1));
      // 젖은 어두운 얼룩(비 온 뒤)
      const wet = smooth(0.50, 0.78, wf * 0.82 + med1 * 0.2);
      colr = mix3(colr, [18, 22, 28], wet * 0.52);
      // 가장자리 이끼·풀 스미기
      colr = mix3(colr, [40, 58, 36], (1 - smooth(0.42, 0.80, edge)) * 0.62);
      // 자갈 점점이
      if (fine1 > 0.80) colr = mix3(colr, [120, 110, 92], (fine1 - 0.80) * 1.5);
      adSet(d, i, colr[0], colr[1], colr[2], Math.round(clamp(edge, 0, 1) * 255)); i += 4;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* 이끼 낀 고대 석판 광장 캔버스 — 불규칙 판석(Voronoi, 1.4m급 잔돌 판석) + 이끼 줄눈 + 균열 + 젖은 얼룩 + 가장자리 페더(알파). 비반복(1장) */
export function ancientSlabCanvas(w, h, seed) {
  const W = w || 896, H = h || 672, sd = (seed || 4701) | 0;
  const NX = 34, NY = 26, rnd = rng32(sd);
  // 지터드 그리드 사이트 — 픽셀마다 3×3 이웃 셀만 검사해 빠르게 최근접 두 판석을 찾는다
  const sites = new Float32Array(NX * NY * 5);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const k = (j * NX + i) * 5;
    sites[k] = i + 0.5 + (rnd() - 0.5) * 0.74;
    sites[k + 1] = j + 0.5 + (rnd() - 0.5) * 0.74;
    sites[k + 2] = rnd(); // tone
    sites[k + 3] = rnd(); // hue
    sites[k + 4] = rnd(); // crack
  }
  const S = 1024;
  const big = fbmField(S, { cells: 4, oct: 5, gain: 0.55, seed: sd + 1 });
  const med = fbmField(S, { cells: 14, oct: 4, gain: 0.52, seed: sd + 2 });
  const fine = fbmField(S, { cells: 56, oct: 3, gain: 0.55, seed: sd + 3 });
  const mossF = fbmField(S, { cells: 8, oct: 4, gain: 0.55, seed: sd + 4 });
  const wetF = fbmField(S, { cells: 3, oct: 4, gain: 0.55, seed: sd + 5 });
  const c = mkCanvas(W, H), ctx = c.getContext('2d', { willReadFrequently: true }), img = ctx.createImageData(W, H), d = img.data;
  const AX = 0.50, AY = 0.48; // 판석 광장 타원 반지름(캔버스 비율) — 모서리는 잔디로 페더
  let i = 0;
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1), sy = Math.min(S - 1, Math.floor(v * S));
    const gfy = v * NY, cj = Math.floor(gfy);
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1), sx = Math.min(S - 1, Math.floor(u * S));
      const kf = sy * S + sx;
      const gfx = u * NX, ci = Math.floor(gfx);
      // 3×3 이웃 사이트에서 최근접(d1)·차근접(d2) — 판석 단위 거리
      let d1 = 1e9, d2 = 1e9, s1 = 0;
      for (let dj = -1; dj <= 1; dj++) {
        const jj = cj + dj; if (jj < 0 || jj >= NY) continue;
        for (let di = -1; di <= 1; di++) {
          const ii = ci + di; if (ii < 0 || ii >= NX) continue;
          const b = (jj * NX + ii) * 5;
          const dx = gfx - sites[b], dy = gfy - sites[b + 1], dd = dx * dx + dy * dy;
          if (dd < d1) { d2 = d1; d1 = dd; s1 = b; } else if (dd < d2) d2 = dd;
        }
      }
      const ed = Math.sqrt(d2) - Math.sqrt(d1); // 0 = 이음매, 클수록 판석 안쪽
      const tone = sites[s1 + 2], hue = sites[s1 + 3], crk = sites[s1 + 4];
      const sx0 = sites[s1], sy0 = sites[s1 + 1];
      const joint = 1 - smooth(0.030, 0.115, ed + (med[kf] - 0.5) * 0.035);
      const bevel = smooth(0.035, 0.30, ed);
      const big1 = big[kf], med1 = med[kf], fine1 = fine[kf], mossN = mossF[kf], wetN = wetF[kf];
      const chip = smooth(0.74, 0.92, med1 + (1 - bevel) * 0.3) * (1 - smooth(0.02, 0.20, ed));
      // 판석 색 — 젖은 고대 청회색 슬레이트 · 드문 따뜻한 사암 · 짙은 현무암 (전체적으로 어둡게: 밤 톤)
      let vv = clamp(0.16 + 0.34 * bevel + 0.40 * (tone - 0.5) + 0.34 * (med1 - 0.5) + 0.16 * (fine1 - 0.5) + 0.18 * (big1 - 0.5), 0, 1);
      let colr = mix3([5, 7, 11], [36, 40, 46], vv);
      if (hue < 0.20) colr = mix3(colr, [44, 34, 22], 0.46);
      else if (hue > 0.78) colr = mix3(colr, [10, 16, 24], 0.44);
      // 판석 윗면 밝은 모서리(긁힘·광택) — 이음매 쪽으로 둥근 베벨 하이라이트
      colr = mix3(colr, [92, 94, 94], clamp((bevel - 0.55) * 1.4, 0, 1) * 0.20);
      // 자갈·긁힘 점점이(판석 표면 거친 질감)
      colr = mix3(colr, [54, 56, 58], smooth(0.62, 0.86, fine1 * 0.7 + med1 * 0.4) * 0.26 * bevel);
      // 판석별 균열 — 사이트 방향 기준 한 줄
      const ang = crk * 6.283, cu = (gfx - sx0) * Math.cos(ang) + (gfy - sy0) * Math.sin(ang);
      const cr = (1 - smooth(0.0, 0.055, Math.abs(cu) + (med1 - 0.5) * 0.05)) * (crk > 0.45 ? 1 : 0);
      colr = mix3(colr, [2, 3, 5], clamp(cr * 0.6 + joint * 0.94 + chip * 0.36, 0, 1));
      // 젖은 어두운 얼룩(큰 스케일) — 비 온 뒤 판석이 물기를 머금은 듯 어둡고 푸르게
      const wet = smooth(0.44, 0.76, wetN * 0.84 + med1 * 0.22) * bevel;
      colr = mix3(colr, [2, 4, 8], wet * 0.60);
      // 이끼 — 줄눈 사이와 외곽 가장자리로 스며든다
      const rr = Math.sqrt(Math.pow((u - 0.5) / AX, 2) + Math.pow((v - 0.5) / AY, 2));
      const edgeMoss = smooth(0.70, 1.0, rr) * 0.55;
      const moss = smooth(0.44, 0.78, mossN * 0.80 + joint * 0.44 + edgeMoss) * (0.36 + 0.64 * joint + edgeMoss * 0.62);
      colr = mix3(colr, [16, 30, 14], clamp(moss, 0, 1) * 0.88);
      // 알파 — 타원 경계 + 자연스러운 페더(잔디가 스며든다)
      const edgeN = (med1 - 0.5) * 0.22 + (fine1 - 0.5) * 0.08;
      const alpha = (1 - smooth(0.84, 1.0, rr + edgeN)) * (0.90 + 0.10 * mossN);
      adSet(d, i, colr[0], colr[1], colr[2], Math.round(clamp(alpha, 0, 1) * 255)); i += 4;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* 자연스럽게 스며든 어두운 물웅덩이(256) — 파란 젤리 원반 대신 젖은 흙빛 가장자리 + 어두운 수면 + 흐릿한 반사 */
export function wetPuddleCanvas(size, seed, variant) {
  const S = size || 256, sd = (seed || 4801) | 0, vr2 = (variant | 0) ? 1 : 0;
  const c = mkCanvas(S, S), ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, S, S);
  const mask = _blobMaskCanvas(S, sd + vr2 * 811);
  const g = ctx.createLinearGradient(0, S * 0.08, 0, S * 0.94);
  g.addColorStop(0.00, 'rgba(30,38,50,0.90)'); g.addColorStop(0.45, 'rgba(18,24,32,0.92)'); g.addColorStop(1.00, 'rgba(10,13,18,0.94)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  // 흐릿한 하늘·호박빛 반사 반점(매우 은은)
  const spot = function (x, y, rx, ry, col, a) {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, 1);
    rg.addColorStop(0, 'rgba(' + col + ',' + a + ')'); rg.addColorStop(1, 'rgba(' + col + ',0)');
    ctx.save(); ctx.translate(x, y); ctx.scale(rx, ry); ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU); ctx.fill(); ctx.restore();
  };
  if (vr2 === 0) { spot(S * 0.58, S * 0.66, S * 0.12, S * 0.20, '255,196,120', 0.22); spot(S * 0.34, S * 0.42, S * 0.16, S * 0.14, '150,180,214', 0.20); }
  else { spot(S * 0.40, S * 0.64, S * 0.12, S * 0.19, '255,190,116', 0.20); spot(S * 0.66, S * 0.40, S * 0.15, S * 0.13, '150,180,214', 0.18); }
  const rnd = rng32(sd + 97 + vr2 * 13);
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const yy = S * (0.30 + rnd() * 0.42), x0 = S * (0.22 + rnd() * 0.28), ww = S * (0.16 + rnd() * 0.24);
    ctx.strokeStyle = 'rgba(190,214,236,' + (0.10 + rnd() * 0.10).toFixed(3) + ')'; ctx.lineWidth = S * (0.006 + rnd() * 0.006);
    ctx.beginPath(); ctx.moveTo(x0, yy); ctx.quadraticCurveTo(x0 + ww * 0.5, yy - S * 0.014, x0 + ww, yy + S * 0.006); ctx.stroke();
  }
  // 거품 마스크로 오려내기 — 바깥은 투명
  ctx.globalCompositeOperation = 'destination-in'; ctx.drawImage(mask, 0, 0);
  const prof = ctx.createRadialGradient(S / 2, S / 2, S * 0.10, S / 2, S / 2, S * 0.5);
  prof.addColorStop(0, 'rgba(0,0,0,1)'); prof.addColorStop(0.66, 'rgba(0,0,0,0.92)'); prof.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = prof; ctx.fillRect(0, 0, S, S);
  ctx.globalCompositeOperation = 'source-over';
  // 젖은 가장자리 — 어두운 흙빛 테두리(네이비 아님)
  const ring = mkCanvas(S, S), rc = ring.getContext('2d', { willReadFrequently: true });
  rc.drawImage(mask, 0, 0); rc.globalCompositeOperation = 'destination-out'; rc.drawImage(mask, S * 0.05, S * 0.05, S * 0.90, S * 0.90);
  rc.globalCompositeOperation = 'source-in'; rc.fillStyle = 'rgba(12,10,8,0.55)'; rc.fillRect(0, 0, S, S);
  ctx.drawImage(ring, 0, 0);
  return c;
}

/* 따뜻한 창문 불빛 유리 (64×96) — 바깥 나무틀 + 멀리언 십자 + 촛불빛 그라데이션 */
export function windowLitCanvas(variant) {
  const W = 64, H = 96, c = mkCanvas(W, H), ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, W, H);
  const vr2 = (variant | 0) % 3;
  const inner = ctx.createRadialGradient(W * 0.5, H * 0.62, 4, W * 0.5, H * 0.5, H * 0.62);
  if (vr2 === 0) { inner.addColorStop(0, '#fff0b8'); inner.addColorStop(0.42, '#ffc062'); inner.addColorStop(0.82, '#d87a24'); inner.addColorStop(1, '#8a4412'); }
  else if (vr2 === 1) { inner.addColorStop(0, '#ffe6a0'); inner.addColorStop(0.48, '#f2a84a'); inner.addColorStop(0.86, '#b8641c'); inner.addColorStop(1, '#6a3410'); }
  else { inner.addColorStop(0, '#ffd890'); inner.addColorStop(0.50, '#e89a44'); inner.addColorStop(0.88, '#9c5418'); inner.addColorStop(1, '#5a2c0c'); }
  ctx.fillStyle = inner; ctx.fillRect(0, 0, W, H);
  // 커튼·그림자 얼룩
  ctx.fillStyle = 'rgba(70,30,8,0.22)'; ctx.fillRect(0, 0, W * 0.16, H); ctx.fillRect(W * 0.84, 0, W * 0.16, H);
  ctx.fillStyle = 'rgba(40,18,6,0.35)'; ctx.fillRect(0, H * 0.86, W, H * 0.14);
  // 바깥 나무틀 + 십자 멀리언
  ctx.fillStyle = '#1c130c'; ctx.fillRect(0, 0, W, 6); ctx.fillRect(0, H - 6, W, 6); ctx.fillRect(0, 0, 6, H); ctx.fillRect(W - 6, 0, 6, H);
  ctx.fillRect(W / 2 - 2, 0, 4, H); ctx.fillRect(0, H * 0.46, W, 4);
  ctx.fillStyle = 'rgba(255,220,150,0.28)'; ctx.fillRect(6, 6, 2, H - 12);
  return c;
}

/* v4.5 — 잎사귀 클러스터 카드(256, RGBA) — 뻗은 가지 끝에 겹쳐 놓는 자연 잎 클러스터(뭉친 구형 덩어리 대체).
   바탕은 투명, 작은 잎사귀 수십 장을 겹치고 잎맥·하이라이트를 그린다. alphaTest 컷아웃으로 쓴다. */
export function leafClumpCanvas(size, seed, variant) {
  const S = size || 256, sd = (seed || 5201) | 0, vr2 = (variant | 0) ? 1 : 0;
  const c = mkCanvas(S, S), ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, S, S);
  const rnd = rng32(sd + vr2 * 613);
  // 가지 골격 — 아래 중앙(잘린 가지 끝)에서 세 갈래로 퍼지고 끝마다 잎 더미
  const clusters = [];
  const nCl = 5;
  for (let i = 0; i < nCl; i++) {
    const a = -Math.PI * 0.5 + (i - (nCl - 1) / 2) * 0.82 + (rnd() - 0.5) * 0.25;
    const dist = S * (0.20 + rnd() * 0.13);
    clusters.push({ x: S * 0.5 + Math.cos(a) * dist, y: S * 0.56 + Math.sin(a) * dist * 0.95, r: S * (0.15 + rnd() * 0.07) });
  }
  clusters.push({ x: S * 0.5, y: S * 0.42, r: S * 0.17 });
  // 잔가지
  ctx.strokeStyle = 'rgba(46,34,24,0.95)'; ctx.lineCap = 'round';
  for (const cl of clusters) {
    ctx.lineWidth = 2 + rnd() * 2.2;
    ctx.beginPath(); ctx.moveTo(S * 0.5, S * 0.84); ctx.quadraticCurveTo(S * 0.5 + (cl.x - S * 0.5) * 0.4, S * 0.66, cl.x, cl.y); ctx.stroke();
  }
  // 잎사귀 — 클러스터마다 겹겹이
  const pal = vr2 === 0
    ? [[26, 46, 30], [36, 62, 38], [48, 78, 46], [20, 36, 26], [64, 94, 54], [30, 54, 38]]
    : [[22, 40, 32], [32, 56, 44], [44, 70, 52], [18, 32, 26], [58, 86, 60], [28, 48, 40]];
  for (const cl of clusters) {
    const n = 22 + Math.floor(rnd() * 8);
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, rr = Math.sqrt(rnd()) * cl.r;
      const lx = cl.x + Math.cos(a) * rr, ly = cl.y + Math.sin(a) * rr * 0.86;
      const lw = S * (0.030 + rnd() * 0.030), lh = lw * (0.42 + rnd() * 0.25);
      const col = pal[Math.floor(rnd() * pal.length) % pal.length];
      // 위쪽 잎은 밝은 하이라이트
      const up = clamp((cl.y - ly) / (cl.r * 1.4) + 0.5, 0, 1);
      const k = 0.82 + 0.38 * up * rnd();
      ctx.save(); ctx.translate(lx, ly); ctx.rotate(rnd() * TAU);
      ctx.fillStyle = 'rgb(' + Math.round(col[0] * k) + ',' + Math.round(col[1] * k) + ',' + Math.round(col[2] * k) + ')';
      ctx.beginPath(); ctx.ellipse(0, 0, lw, lh, 0, 0, TAU); ctx.fill();
      // 잎맥 한 줄
      ctx.strokeStyle = 'rgba(18,28,18,0.45)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-lw * 0.8, 0); ctx.lineTo(lw * 0.8, 0); ctx.stroke();
      ctx.restore();
    }
  }
  return c;
}

export function canvasTexture(canvas, srgb) {
  const t = new THREE.CanvasTexture(canvas);
  if ('colorSpace' in t) t.colorSpace = srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/* instance-owned canvas texture: same as canvasTexture but flagged so disposeObject releases its GPU texture */
export function ownedCanvasTexture(canvas, srgb) {
  const t = canvasTexture(canvas, srgb);
  t.userData = t.userData || {};
  t.userData.ownTexture = true;
  return t;
}

/* dispose helper: release geometries & instance-owned materials/textures under a group.
   · shared PBR cache(getTownMaterial)·module fx caches are kept (materials without userData.ownMaterial, textures without userData.ownTexture)
   · per-instance materials (material/object userData.ownMaterial) and ALL SpriteMaterials are released exactly once
   · textures are released only when flagged userData.ownTexture (fresh canvas per build) — Sprite static geometry is never touched */
const _OWN_TEX_SLOTS = ['map', 'alphaMap', 'aoMap', 'bumpMap', 'displacementMap', 'emissiveMap', 'envMap', 'lightMap', 'metalnessMap', 'normalMap', 'roughnessMap', 'specularMap', 'clearcoatMap', 'sheenColorMap', 'transmissionMap', 'thicknessMap'];
export function disposeObject(root) {
  const seenMat = new Set();
  const seenTex = new Set();
  const seenGeo = new Set();
  function releaseTex(t) {
    if (!t || !t.isTexture || seenTex.has(t)) return;
    if (!(t.userData && t.userData.ownTexture)) return;
    seenTex.add(t);
    if (t.dispose) t.dispose();
  }
  function releaseMat(mat, obj) {
    if (!mat || seenMat.has(mat)) return;
    seenMat.add(mat);
    const own = !!(mat.isSpriteMaterial) || !!(mat.userData && mat.userData.ownMaterial) || !!(obj && obj.userData && obj.userData.ownMaterial);
    if (!own) return;
    for (let i = 0; i < _OWN_TEX_SLOTS.length; i++) releaseTex(mat[_OWN_TEX_SLOTS[i]]);
    if (mat.uniforms) for (const k in mat.uniforms) { const v = mat.uniforms[k] && mat.uniforms[k].value; if (v && v.isTexture) releaseTex(v); }
    if (mat.dispose) mat.dispose();
  }
  root.traverse(function (o) {
    if (o.isSprite) { releaseMat(o.material, o); return; }
    if (o.isMesh || o.isPoints || o.isLine) {
      const g = o.geometry;
      if (g && !seenGeo.has(g)) {
        seenGeo.add(g);
        const shared = !!((o.userData && o.userData.keepGeo) || (g.userData && g.userData.keepGeo));
        if (!shared && g.dispose) g.dispose();
      }
      const m = o.material;
      if (Array.isArray(m)) { for (let i = 0; i < m.length; i++) releaseMat(m[i], o); }
      else releaseMat(m, o);
    }
  });
}

/* ─────────── PartAssembler — merge geometry buckets per material key ─────────── */
export class PartAssembler {
  constructor(mats) { this.mats = mats || {}; this.buckets = new Map(); this.names = []; }
  mat(key) { return this.mats[key] || getTownMaterial(key); }
  add(key, geo, name) {
    if (!geo) return geo;
    let b = this.buckets.get(key);
    if (!b) { b = { geos: [], names: [] }; this.buckets.set(key, b); }
    b.geos.push(geo);
    if (name) { b.names.push(name); this.names.push(key + ':' + name); }
    return geo;
  }
  build(group, opt) {
    opt = opt || {};
    let tris = 0, meshes = 0, verts = 0;
    for (const [key, b] of this.buckets) {
      let geo;
      if (b.geos.length === 1) {
        geo = b.geos[0];
        const pc = geo.attributes.position.count;
        if (!geo.attributes.normal) geo.computeVertexNormals();
        if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pc * 2), 2));
        if (!geo.index) {
          const idx = new Uint32Array(pc);
          for (let q = 0; q < pc; q++) idx[q] = q;
          geo.setIndex(new THREE.BufferAttribute(idx, 1));
        }
      } else geo = mergeGeos(b.geos);
      const mat = this.mat(key);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = (opt.prefix || 'P') + '_' + key;
      mesh.castShadow = opt.castShadow !== false;
      mesh.receiveShadow = opt.receiveShadow !== false;
      mesh.userData.parts = b.names;
      mesh.userData.matKey = key;
      group.add(mesh);
      const st = geoStats(geo);
      tris += st.tris; verts += st.verts; meshes++;
    }
    this.buckets.clear();
    return { tris: Math.round(tris), verts: verts, meshes: meshes };
  }
}

export default {
  TAU, DEG, clamp, lerp, smooth, mix3, easeInOut, easeOutCubic, fract, pulse, hash2, rng32, fbmField, mkCanvas, drawLayer, normalCanvas, ormCanvas, PartAssembler,
  TQ, setQuality, resetQuality, G_loft, G_lathe, G_loftZ, G_patch, G_sheet, G_band, G_extrude, G_roundBox, G_frame, G_tube, G_taper, G_sphere, G_rivet, G_torus, G_ico, G_plane, G_disc, G_box, G_cyl, scaleUV, place, orientRivet, mirrorGeoX, mergeGeos, geoStats, triStats, ellipsePts, bandRimPts, gothicArchPts,
  TownTex, TOWN_TEX_ORDER, getTownTexRecord, ensureTownTextures, getTownMaterial, setMaxAnisotropy,
  radialGlowCanvas, softSparkCanvas, smokePuffCanvas, fogTileCanvas, puddleBlobCanvas, puddleArtCanvas, puddleGlintCanvas, mistBandCanvas, groundOverlayCanvas, flameCardCanvas,
  townGroundCanvas, dirtRoadCanvas, ancientSlabCanvas, wetPuddleCanvas, windowLitCanvas, leafClumpCanvas, canvasTexture, ownedCanvasTexture, disposeObject
};
