/* 다크초코 3D 엔진 v4.3 히어로 런타임 — 자동 생성 파일 (직접 수정 금지)
   원본: medieval-guild/tools/darkchoco-v4/{00_util..43_slash_vfx,60_hero_runtime}.js
   생성: python3 medieval-guild/tools/darkchoco-v4/build_hero_module.py
   본편(src/dungeon3d.js · three r169)용: `import * as THREE from 'three'` · LOD 리그 · 5소켓 · 3D 검기 VFX */
import * as THREE from 'three';

/* ══════════ 00_util.js ══════════ */
/* 다크초코 3D 엔진 v4 — utilities: math, seeded noise, canvas helpers */
'use strict';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
/* v4.2/v5.0 — device tier (mobile gets lighter DPR / shadows / lights / texture sizes) */
/* 본편 이식: Device Tier는 createDungeon의 DEVICE_TIER(mobile)를 setHeroTier로 받는다 */
let MOBILE_TIER = false;
function setHeroTier(mobile) { MOBILE_TIER = !!mobile; }
const DPR = { max: MOBILE_TIER ? 1.5 : 2, min: 0.75, cur: Math.min(window.devicePixelRatio || 1, MOBILE_TIER ? 1.5 : 2) };
const TQ = function (n) { return n; };   // v4.8.3 (?v=79) — 모바일에서도 히어로 1024² 텍스처 유지(512² 반감 → 캐릭터 픽셀레이션 제거 · LinearFilter+밉맵)
const V4 = { ready: true, error: null, progress: 100, version: '4.3', tier: MOBILE_TIER ? 'mobile' : 'desktop' };

function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smooth(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
function easeInOut(t) { t = clamp(t, 0, 1); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
function easeOutCubic(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
function easeInCubic(t) { t = clamp(t, 0, 1); return t * t * t; }
function fract(x) { return x - Math.floor(x); }
function pulse(t, a, b, c, d) { // 0 before a, ramp a..b, 1 b..c, ramp down c..d
  if (t <= a || t >= d) return 0;
  if (t < b) return (t - a) / (b - a);
  if (t <= c) return 1;
  return 1 - (t - c) / (d - c);
}

/* seeded rng (mulberry32) */
function rng32(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* tileable value-noise fbm field, optionally anisotropic cells
   returns Float32Array(size*size) (row-major, y down) normalized to ~[0,1] */
function fbmField(size, opt) {
  const cellsX = opt.cellsX || opt.cells || 4;
  const cellsY = opt.cellsY || opt.cells || cellsX;
  const oct = opt.oct || 4;
  const gain = opt.gain === undefined ? 0.5 : opt.gain;
  const seed = opt.seed || 1;
  const out = new Float32Array(size * size);
  let ampSum = 0;
  const maxCells = Math.max(cellsX, cellsY) * Math.pow(2, oct - 1);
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

/* ridged / billow variant: 1-|2n-1| style from existing field is done inline per texture */

function mkCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h || w;
  return c;
}

/* write RGBA pixels via callback fn(x,y) -> [r,g,b,(a)] */
function fillCanvas(canvas, fn) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  const img = ctx.createImageData(w, h);
  const d = img.data;
  let i = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = fn(x, y);
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c.length > 3 ? c[3] : 255;
      i += 4;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/* rasterize a 2D drawing into a Float32Array luminance layer (tileable via 3x3 wrap) */
function drawLayer(size, drawFn) {
  const c = mkCanvas(size, size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, size, size);
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      ctx.save();
      ctx.translate(ox * size, oy * size);
      drawFn(ctx, size);
      ctx.restore();
    }
  }
  const d = ctx.getImageData(0, 0, size, size).data;
  const out = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) out[i] = d[i * 4] / 255;
  return out;
}

/* height field -> tangent-space normal map canvas (OpenGL / three.js convention) */
function normalCanvas(height, size, strength, opt) {
  opt = opt || {};
  const scale = opt.scale || 1; // height units → pixels gradient gain
  const c = mkCanvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const h = height, S = size;
  const s = strength * scale;
  let i = 0;
  for (let y = 0; y < S; y++) {
    const ym = ((y - 1 + S) % S) * S, yp = ((y + 1) % S) * S, yc = y * S;
    for (let x = 0; x < S; x++) {
      const xm = (x - 1 + S) % S, xp = (x + 1) % S;
      const dx = (h[yc + xp] - h[yc + xm]) * s;
      const dy = (h[yp + x] - h[ym + x]) * s;
      // nx = -dH/du, ny = +dH/dy_canvas (v up = -y canvas → -dH/dv = +dH/dy)
      let nx = -dx, ny = dy, nz = 1;
      const il = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= il; ny *= il; nz *= il;
      d[i] = (nx * 0.5 + 0.5) * 255;
      d[i + 1] = (ny * 0.5 + 0.5) * 255;
      d[i + 2] = (nz * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
      i += 4;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* pack ORM (R=AO, G=Roughness, B=Metalness) from three Float32Array fields */
function ormCanvas(ao, rough, metal, size) {
  const c = mkCanvas(size, size);
  const ctx = c.getContext('2d');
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

/* small thumbnail helper (for UI texture panel) */
function copyScaled(src, w, h) {
  const c = mkCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, w, h);
  return c;
}

/* ══════════ 10_textures.js ══════════ */
/* 다크초코 3D 엔진 v4 — procedural PBR texture lab (Canvas 2D → Albedo · Normal · ORM) */
'use strict';

const TexLib = {};

/* ─────────── forged worn steel (1024) ─────────── */
TexLib.steel = function () {
  const S = TQ(1024);
  const hDent = fbmField(S, { cells: 3, oct: 5, gain: 0.55, seed: 11 });
  const hHam = fbmField(S, { cells: 9, oct: 4, gain: 0.5, seed: 12 });
  const hFine = fbmField(S, { cells: 72, oct: 3, gain: 0.55, seed: 13 });
  const patch = fbmField(S, { cells: 5, oct: 4, gain: 0.55, seed: 14 });
  const rnd = rng32(777);
  const scratch = drawLayer(S, function (ctx) {
    ctx.lineCap = 'round';
    for (let i = 0; i < 300; i++) {
      const x = rnd() * S, y = rnd() * S, len = 16 + rnd() * rnd() * 240, ang = rnd() * TAU;
      const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.12 + rnd() * 0.42).toFixed(3) + ')';
      ctx.lineWidth = 0.5 + rnd() * 1.2;
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.quadraticCurveTo((x + x2) / 2 + (rnd() - 0.5) * 8, (y + y2) / 2 + (rnd() - 0.5) * 8, x2, y2);
      ctx.stroke();
    }
    for (let i = 0; i < 70; i++) {
      const x = rnd() * S, y = rnd() * S, r = 1 + rnd() * 2.4;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.42)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
  });

  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const dent = hDent[k], ham = hHam[k], fine = hFine[k], pt = patch[k], sc = scratch[k];
      const rust = smooth(0.64, 0.84, pt * 0.84 + ham * 0.22 + 0.01);   // old rust patches
      const pit = fine < 0.26 ? 1 : 0;
      let v = 0.42 + 0.42 * ham + 0.22 * (dent - 0.5) + 0.12 * (fine - 0.5);
      v = clamp(v, 0, 1);
      let col = mix3([58, 60, 64], [156, 157, 156], v);
      // warm forge patina, subtle
      col = mix3(col, [134, 124, 108], pt * 0.30);
      // old rust: desaturated brown
      const rc = mix3([74, 52, 38], [132, 96, 68], clamp(fine * 1.1, 0, 1));
      col = mix3(col, rc, rust * 0.62);
      // scratches expose brighter metal
      col = mix3(col, [196, 200, 206], clamp(sc * 0.55, 0, 1));
      if (pit) col = [col[0] * 0.90, col[1] * 0.90, col[2] * 0.90];

      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;

      height[k] = dent * 0.62 + ham * 0.28 + fine * 0.05 - sc * 0.24 - rust * 0.03;
      ao[k] = 0.76 + 0.24 * smooth(0.22, 0.78, dent * 0.5 + ham * 0.5) - pit * 0.06;
      rough[k] = clamp(0.33 + 0.22 * pt + 0.36 * rust + 0.10 * (fine - 0.5) - 0.10 * Math.min(1, sc), 0.20, 0.94);
      metal[k] = clamp(0.96 - 0.60 * rust - pit * 0.10 + 0.02, 0, 1);
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 12);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'steel', label: 'Steel', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ─────────── tattered crimson cloth (1024) ─────────── */
TexLib.clothRed = function () {
  const S = TQ(1024);
  const fold = fbmField(S, { cellsX: 5, cellsY: 2, oct: 4, gain: 0.55, seed: 31 });
  const fine = fbmField(S, { cells: 96, oct: 2, gain: 0.5, seed: 32 });
  const wear = fbmField(S, { cells: 4, oct: 5, gain: 0.55, seed: 33 });
  const streak = fbmField(S, { cellsX: 22, cellsY: 2, oct: 3, gain: 0.5, seed: 34 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const cx = Math.floor(x / 4), cy = Math.floor(y / 4);
      const fx = ((x % 4) + 0.5) / 4, fy = ((y % 4) + 0.5) / 4;
      let wv = ((cx + cy) & 1) === 0 ? Math.sin(fx * Math.PI) : Math.sin(fy * Math.PI);
      wv = Math.pow(wv, 0.65);
      const f = fold[k], fn = fine[k], wr = wear[k], st = streak[k];
      const shade = (0.62 + 0.46 * wv) * (0.56 + 0.74 * f);
      let col = [Math.min(255, 96 * shade), Math.min(255, 23 * shade + 4), Math.min(255, 21 * shade + 3)];
      // dusty faded patches
      const fade = smooth(0.56, 0.88, wr * 0.72 + st * 0.30) * 0.55;
      col = mix3(col, [116 * (0.8 + 0.3 * wv), 60 * (0.8 + 0.3 * wv), 48 * (0.8 + 0.3 * wv)], fade);
      // deep grime and old blood
      const grime = smooth(0.58, 0.92, st * 0.62 + wr * 0.44) * 0.62;
      col = mix3(col, [24, 9, 8], grime);
      if (fn > 0.82) col = mix3(col, [150, 112, 94], 0.20);
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = f * 0.62 + wv * 0.22 + fn * 0.05 + wr * 0.05;
      ao[k] = clamp(0.70 + 0.30 * smooth(0.18, 0.82, f) - grime * 0.08, 0, 1);
      rough[k] = clamp(0.86 + 0.08 * (fn - 0.5) + 0.05 * wr, 0.7, 0.98);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 21);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'clothRed', label: 'Crimson Cloth', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ─────────── weathered shield wood (1024) ─────────── */
TexLib.wood = function () {
  const S = TQ(1024);
  const grainF = fbmField(S, { cellsX: 56, cellsY: 4, oct: 3, gain: 0.55, seed: 41 });
  const fineF = fbmField(S, { cellsX: 180, cellsY: 8, oct: 2, gain: 0.5, seed: 42 });
  const patch = fbmField(S, { cells: 4, oct: 5, gain: 0.55, seed: 43 });
  const rnd = rng32(4242);
  const scars = drawLayer(S, function (ctx) {
    ctx.lineCap = 'round';
    for (let i = 0; i < 95; i++) {
      const x = rnd() * S, y = rnd() * S, len = 20 + rnd() * rnd() * 220, ang = Math.PI * 0.5 + (rnd() - 0.5) * 1.2 + (rnd() < 0.16 ? rnd() * 2 : 0);
      const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.16 + rnd() * 0.5).toFixed(3) + ')';
      ctx.lineWidth = 0.7 + rnd() * 1.8;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke();
    }
    for (let i = 0; i < 60; i++) {
      const x = rnd() * S, y = rnd() * S, r = 1.5 + rnd() * 3.5;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
  });
  const tone = [0.0, 0.30, -0.18, 0.14];
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const plank = Math.floor(x / 256), lx = x % 256;
      const seam = 1 - smooth(0.5, 3.0, Math.min(lx, 256 - lx));
      const warp = 6 * Math.sin(y * 0.022 + plank * 1.9) + 3 * Math.sin(y * 0.065 + plank * 0.7);
      const gx = ((x + warp) % S + S) % S | 0;
      const grain = grainF[y * S + gx], fn = fineF[y * S + ((x + warp * 1.6) % S + S) % S | 0];
      const pt = patch[k], sc = scars[k];
      const tw = tone[plank];
      let v = clamp(0.34 + 0.48 * grain + 0.30 * tw + 0.10 * (fn - 0.5), 0, 1);
      let col = mix3([40, 31, 24], [96, 78, 60], v);
      // silver-grey weathering
      const wx = smooth(0.50, 0.86, pt * 0.8 + grain * 0.25) * 0.52;
      col = mix3(col, [96 * (0.75 + 0.4 * grain), 92 * (0.75 + 0.4 * grain), 86 * (0.75 + 0.4 * grain)], wx);
      // dark grime and water stains
      const dirt = smooth(0.60, 0.92, pt * 0.6 + grain * 0.4) * 0.55;
      col = mix3(col, [22, 16, 11], dirt);
      // seams
      col = mix3(col, [14, 10, 7], seam * 0.94);
      // scratches
      col = mix3(col, [156, 136, 108], clamp(sc * 0.50, 0, 1));
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = grain * 0.36 + fn * 0.07 - sc * 0.24 + pt * 0.10 - seam * 0.50;
      ao[k] = clamp(1 - seam * 0.64 - dirt * 0.28 - sc * 0.08, 0, 1);
      rough[k] = clamp(0.72 + 0.18 * pt + 0.08 * (grain - 0.5) + 0.06 * dirt, 0.5, 0.98);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 11);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'wood', label: 'Shield Wood', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ─────────── worn leather (512) ─────────── */
TexLib.leather = function () {
  const S = 512;
  const grain = fbmField(S, { cells: 44, oct: 4, gain: 0.56, seed: 51 });
  const patch = fbmField(S, { cells: 4, oct: 4, gain: 0.55, seed: 52 });
  const rnd = rng32(5252);
  const crease = drawLayer(S, function (ctx) {
    ctx.lineCap = 'round';
    for (let i = 0; i < 70; i++) {
      let x = rnd() * S, y = rnd() * S;
      const ang = rnd() * TAU, len = 20 + rnd() * 90;
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.25 + rnd() * 0.45).toFixed(3) + ')';
      ctx.lineWidth = 0.7 + rnd() * 1.4;
      ctx.beginPath(); ctx.moveTo(x, y);
      const seg = 6;
      for (let s = 1; s <= seg; s++) {
        x += Math.cos(ang + (rnd() - 0.5) * 1.1) * len / seg;
        y += Math.sin(ang + (rnd() - 0.5) * 1.1) * len / seg;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const g = grain[k], pt = patch[k], cr = crease[k];
      let v = clamp(0.26 + 0.58 * g + 0.30 * (pt - 0.5), 0, 1);
      let col = mix3([40, 26, 15], [106, 72, 42], v);
      const worn = smooth(0.62, 0.90, pt) * 0.45;
      col = mix3(col, [136, 102, 66], worn);
      col = mix3(col, [20, 12, 7], clamp(cr * 0.8, 0, 1));
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = g * 0.50 + pt * 0.14 - cr * 0.50;
      ao[k] = clamp(0.82 + 0.18 * g - cr * 0.3, 0, 1);
      rough[k] = clamp(0.62 + 0.22 * pt + 0.10 * (g - 0.5), 0.45, 0.95);
      metal[k] = 0.02;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 11);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'leather', label: 'Leather', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ─────────── aged brass trim (512) ─────────── */
TexLib.brass = function () {
  const S = 512;
  const mott = fbmField(S, { cells: 5, oct: 4, gain: 0.55, seed: 61 });
  const fine = fbmField(S, { cells: 40, oct: 3, gain: 0.55, seed: 62 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const m = mott[k], fn = fine[k];
      const tarn = smooth(0.56, 0.86, m * 0.72 + fn * 0.34);
      let col = mix3([98, 72, 34], [196, 156, 86], clamp(m * 0.8 + fn * 0.35, 0, 1));
      col = mix3(col, [60, 46, 26], tarn * 0.85);
      if (fn > 0.74 && m > 0.58) col = mix3(col, [72, 94, 78], 0.30);
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = m * 0.45 + fn * 0.22;
      ao[k] = clamp(0.84 + 0.16 * m - tarn * 0.12, 0, 1);
      rough[k] = clamp(0.26 + 0.16 * m + 0.38 * tarn + 0.06 * (fn - 0.5), 0.15, 0.9);
      metal[k] = clamp(1.0 - 0.25 * tarn, 0, 1);
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 8);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'brass', label: 'Brass', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ─────────── riveted chainmail (512) ─────────── */
TexLib.mail = function () {
  const S = 512;
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  const SP = 24, R = 9.2, W = 3.3;
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      let best = 0, bestAng = 0;
      const rowBase = Math.floor(y / SP);
      for (let dr = -1; dr <= 1; dr++) {
        const row = rowBase + dr;
        const cyc = row * SP + SP / 2;
        const off = (((row % 2) + 2) % 2) ? SP / 2 : 0;
        const cxc = Math.round((x - off - SP / 2) / SP) * SP + off + SP / 2;
        const dx = x - cxc, dy = y - cyc;
        const d = Math.sqrt(dx * dx + dy * dy);
        const rr = d - R;
        if (Math.abs(rr) < W) {
          const hh = Math.sqrt(1 - (rr / W) * (rr / W));
          if (hh > best) { best = hh; bestAng = Math.atan2(dy, dx); }
        }
      }
      if (best > 0.01) {
        const hl = 0.5 + 0.5 * Math.cos(bestAng - (-2.25));
        const lum = 0.32 + 0.56 * best * (0.58 + 0.44 * hl);
        ad[i] = Math.min(255, 86 * lum + 14);
        ad[i + 1] = Math.min(255, 90 * lum + 16);
        ad[i + 2] = Math.min(255, 98 * lum + 18);
        ad[i + 3] = 255;
        ao[k] = 0.52 + 0.48 * best; rough[k] = 0.42 + 0.24 * (1 - best); metal[k] = 0.94;
      } else {
        ad[i] = 8; ad[i + 1] = 9; ad[i + 2] = 12; ad[i + 3] = 255;
        ao[k] = 0.26; rough[k] = 0.85; metal[k] = 0.30;
      }
      height[k] = best * 0.9;
      i += 4;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 15);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'mail', label: 'Chainmail', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ─────────── weathered skin (512) ─────────── */
TexLib.skin = function () {
  const S = 512;
  const mott = fbmField(S, { cells: 6, oct: 4, gain: 0.55, seed: 71 });
  const fine = fbmField(S, { cells: 64, oct: 3, gain: 0.55, seed: 72 });
  const wrinkle = fbmField(S, { cellsX: 5, cellsY: 20, oct: 3, gain: 0.5, seed: 73 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const m = mott[k], fn = fine[k], wr = wrinkle[k];
      let col = mix3([138, 94, 74], [184, 138, 110], clamp(m * 0.78 + fn * 0.28, 0, 1));
      col = mix3(col, [152, 92, 76], smooth(0.58, 0.86, m) * 0.40);
      col = mix3(col, [104, 70, 56], smooth(0.62, 0.9, wr) * 0.34);
      col = [col[0] * (0.94 + 0.12 * fn), col[1] * (0.94 + 0.12 * fn), col[2] * (0.94 + 0.12 * fn)];
      ad[i] = clamp(col[0], 0, 255); ad[i + 1] = clamp(col[1], 0, 255); ad[i + 2] = clamp(col[2], 0, 255); ad[i + 3] = 255;
      i += 4;
      height[k] = m * 0.20 + fn * 0.12 + wr * 0.28;
      ao[k] = clamp(0.86 + 0.14 * m - smooth(0.7, 0.95, wr) * 0.14, 0, 1);
      rough[k] = clamp(0.56 + 0.20 * m + 0.10 * wr, 0.4, 0.9);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 8);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'skin', label: 'Skin', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ─────────── grizzled hair / beard (512) ─────────── */
TexLib.hair = function () {
  const S = 512;
  const s1 = fbmField(S, { cellsX: 44, cellsY: 2, oct: 3, gain: 0.55, seed: 81 });
  const s2 = fbmField(S, { cellsX: 110, cellsY: 3, oct: 2, gain: 0.5, seed: 82 });
  const s3 = fbmField(S, { cellsX: 6, cellsY: 2, oct: 3, gain: 0.5, seed: 83 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const a = s1[k], b = s2[k], c = s3[k];
      const strand = clamp(a * 0.58 + b * 0.32 + c * 0.16, 0, 1);
      let col = mix3([28, 22, 17], [88, 74, 60], smooth(0.26, 0.80, strand));
      const grey = smooth(0.70, 0.94, strand * 0.72 + b * 0.34);
      col = mix3(col, [136, 126, 112], grey * 0.55);
      if (strand < 0.28) col = mix3(col, [14, 11, 9], 0.6);
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = strand * 0.8;
      ao[k] = clamp(0.62 + 0.38 * strand, 0, 1);
      rough[k] = clamp(0.56 + 0.18 * (1 - strand), 0.4, 0.9);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 10);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'hair', label: 'Hair', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ─────────── dark navy cloth (512) ─────────── */
TexLib.clothNavy = function () {
  const S = 512;
  const fold = fbmField(S, { cellsX: 5, cellsY: 2, oct: 4, gain: 0.55, seed: 131 });
  const fine = fbmField(S, { cells: 88, oct: 2, gain: 0.5, seed: 132 });
  const wear = fbmField(S, { cells: 4, oct: 4, gain: 0.55, seed: 133 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const cx = Math.floor(x / 4), cy = Math.floor(y / 4);
      const fx = ((x % 4) + 0.5) / 4, fy = ((y % 4) + 0.5) / 4;
      let wv = ((cx + cy) & 1) === 0 ? Math.sin(fx * Math.PI) : Math.sin(fy * Math.PI);
      wv = Math.pow(wv, 0.65);
      const f = fold[k], fn = fine[k], wr = wear[k];
      const shade = (0.66 + 0.42 * wv) * (0.68 + 0.56 * f);
      let col = [Math.min(255, 40 * shade), Math.min(255, 52 * shade + 3), Math.min(255, 78 * shade + 5)];
      const fade = smooth(0.55, 0.86, wr) * 0.45;
      col = mix3(col, [82, 94, 118], fade);
      const grime = smooth(0.62, 0.94, wr * 0.6 + fn * 0.45) * 0.55;
      col = mix3(col, [10, 13, 20], grime);
      if (fn > 0.82) col = mix3(col, [120, 122, 134], 0.16);
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = f * 0.62 + wv * 0.22 + fn * 0.05 + wr * 0.05;
      ao[k] = clamp(0.70 + 0.30 * smooth(0.18, 0.82, f) - grime * 0.08, 0, 1);
      rough[k] = clamp(0.86 + 0.08 * (fn - 0.5) + 0.05 * wr, 0.7, 0.98);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 15);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'clothNavy', label: 'Navy Cloth', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ═══════════ v4.1 — 4-class material library (clothGreen · clothArcane · clothBlack · linen · leatherDark · steelDark · yew · hairWhite · arcane) ═══════════ */

function mkClothTex(cfg) {
  const S = TQ(cfg.size || 512);
  const fold = fbmField(S, { cellsX: 5, cellsY: 2, oct: 4, gain: 0.55, seed: cfg.seed });
  const fine = fbmField(S, { cells: 88, oct: 2, gain: 0.5, seed: cfg.seed + 1 });
  const wear = fbmField(S, { cells: 4, oct: 4, gain: 0.55, seed: cfg.seed + 2 });
  const streak = fbmField(S, { cellsX: 20, cellsY: 2, oct: 3, gain: 0.5, seed: cfg.seed + 3 });
  const weaveP = cfg.weave || 4;
  let thread = null;
  if (cfg.thread) {
    thread = drawLayer(S, function (ctx) {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = Math.max(1.5, S / 300);
      const step = S / 16;
      for (let j = 0; j < 32; j++) {
        for (let i = 0; i < 16; i++) {
          const off = (j % 2) * step * 0.5;
          const cx = i * step + off + step * 0.25, cy = j * step * 0.5 + step * 0.25;
          // small embroidered diamonds + dot
          ctx.beginPath();
          ctx.moveTo(cx, cy - step * 0.24); ctx.lineTo(cx + step * 0.24, cy); ctx.lineTo(cx, cy + step * 0.24); ctx.lineTo(cx - step * 0.24, cy); ctx.closePath();
          ctx.stroke();
        }
      }
    });
  }
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const cx = Math.floor(x / weaveP), cy = Math.floor(y / weaveP);
      const fx = ((x % weaveP) + 0.5) / weaveP, fy = ((y % weaveP) + 0.5) / weaveP;
      let wv = ((cx + cy) & 1) === 0 ? Math.sin(fx * Math.PI) : Math.sin(fy * Math.PI);
      wv = Math.pow(wv, 0.65);
      const f = fold[k], fn = fine[k], wr = wear[k], st = streak[k];
      const shade = (0.60 + 0.46 * wv) * (cfg.flat ? (0.82 + 0.34 * f) : (0.56 + 0.74 * f));
      let col = [Math.min(255, cfg.dark[0] * shade), Math.min(255, cfg.dark[1] * shade), Math.min(255, cfg.dark[2] * shade)];
      const fade = smooth(0.56, 0.88, wr * 0.72 + st * 0.30) * (cfg.fadeAmt === undefined ? 0.5 : cfg.fadeAmt);
      const fm = 0.8 + 0.3 * wv;
      col = mix3(col, [cfg.fade[0] * fm, cfg.fade[1] * fm, cfg.fade[2] * fm], fade);
      const grime = smooth(0.58, 0.92, st * 0.62 + wr * 0.44) * 0.58;
      col = mix3(col, cfg.grime, grime);
      let th = 0;
      if (thread) {
        th = smooth(0.18, 0.65, thread[k]);
        col = mix3(col, cfg.threadCol || [188, 158, 96], th * 0.86);
      }
      if (fn > 0.82) col = mix3(col, cfg.fuzz || [140, 132, 116], 0.18);
      ad[i] = clamp(col[0], 0, 255); ad[i + 1] = clamp(col[1], 0, 255); ad[i + 2] = clamp(col[2], 0, 255); ad[i + 3] = 255;
      i += 4;
      height[k] = f * 0.60 + wv * 0.20 + fn * 0.05 + wr * 0.05 + th * 0.30;
      ao[k] = clamp(0.70 + 0.30 * smooth(0.18, 0.82, f) - grime * 0.08, 0, 1);
      rough[k] = clamp((cfg.rough || 0.86) + 0.08 * (fn - 0.5) + 0.05 * wr - th * 0.28, 0.3, 0.98);
      metal[k] = th * (cfg.threadMetal === undefined ? 0.55 : cfg.threadMetal);
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, cfg.ns || 16);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: cfg.key, label: cfg.label, size: S, albedo: albedo, normal: normal, orm: orm };
}

/* forest ranger cloth (1024) */
TexLib.clothGreen = function () {
  return mkClothTex({ key: 'clothGreen', label: 'Ranger Cloth', size: 1024, seed: 211, weave: 4,
    dark: [30, 46, 30], fade: [104, 112, 78], grime: [10, 16, 11], fuzz: [128, 130, 104], ns: 22, rough: 0.88 });
};
/* deep violet arcane robe with woven gold thread (1024) */
TexLib.clothArcane = function () {
  return mkClothTex({ key: 'clothArcane', label: 'Arcane Robe', size: 1024, seed: 231, weave: 4,
    dark: [40, 22, 74], fade: [100, 70, 150], grime: [13, 7, 24], fuzz: [130, 112, 170], ns: 20, rough: 0.84,
    thread: true, threadCol: [196, 162, 92], threadMetal: 0.72 });
};
/* charcoal assassin cloth (512) */
TexLib.clothBlack = function () {
  return mkClothTex({ key: 'clothBlack', label: 'Shadow Cloth', size: 512, seed: 251, weave: 4,
    dark: [28, 30, 38], fade: [78, 84, 100], grime: [8, 8, 12], fuzz: [104, 108, 124], ns: 16, rough: 0.88, fadeAmt: 0.48 });
};
/* coarse off-white linen tunic / fletching (512) */
TexLib.linen = function () {
  return mkClothTex({ key: 'linen', label: 'Linen', size: 512, seed: 271, weave: 3,
    dark: [138, 126, 102], fade: [192, 182, 156], grime: [78, 66, 48], fuzz: [214, 206, 186], ns: 13, rough: 0.90, fadeAmt: 0.30 });
};

/* dark oiled leather (512) */
TexLib.leatherDark = function () {
  const S = 512;
  const grain = fbmField(S, { cells: 44, oct: 4, gain: 0.56, seed: 311 });
  const patch = fbmField(S, { cells: 4, oct: 4, gain: 0.55, seed: 312 });
  const rnd = rng32(5252);
  const crease = drawLayer(S, function (ctx) {
    ctx.lineCap = 'round';
    for (let i = 0; i < 70; i++) {
      let x = rnd() * S, y = rnd() * S;
      const ang = rnd() * TAU, len = 20 + rnd() * 90;
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.25 + rnd() * 0.45).toFixed(3) + ')';
      ctx.lineWidth = 0.7 + rnd() * 1.4;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let s = 1; s <= 6; s++) { x += Math.cos(ang + (rnd() - 0.5) * 1.1) * len / 6; y += Math.sin(ang + (rnd() - 0.5) * 1.1) * len / 6; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const g = grain[k], pt = patch[k], cr = crease[k];
      const v = clamp(0.22 + 0.56 * g + 0.30 * (pt - 0.5), 0, 1);
      let col = mix3([18, 14, 12], [62, 48, 38], v);
      col = mix3(col, [92, 74, 56], smooth(0.62, 0.90, pt) * 0.36);
      col = mix3(col, [8, 6, 5], clamp(cr * 0.8, 0, 1));
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = g * 0.50 + pt * 0.14 - cr * 0.50;
      ao[k] = clamp(0.82 + 0.18 * g - cr * 0.3, 0, 1);
      rough[k] = clamp(0.46 + 0.24 * pt + 0.10 * (g - 0.5), 0.30, 0.9);
      metal[k] = 0.02;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 11);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'leatherDark', label: 'Dark Leather', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* blackened / blued steel (512) */
TexLib.steelDark = function () {
  const S = 512;
  const hDent = fbmField(S, { cells: 3, oct: 5, gain: 0.55, seed: 411 });
  const hHam = fbmField(S, { cells: 9, oct: 4, gain: 0.5, seed: 412 });
  const hFine = fbmField(S, { cells: 60, oct: 3, gain: 0.55, seed: 413 });
  const patch = fbmField(S, { cells: 5, oct: 4, gain: 0.55, seed: 414 });
  const rnd = rng32(4777);
  const scratch = drawLayer(S, function (ctx) {
    ctx.lineCap = 'round';
    for (let i = 0; i < 170; i++) {
      const x = rnd() * S, y = rnd() * S, len = 10 + rnd() * rnd() * 150, ang = rnd() * TAU;
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.12 + rnd() * 0.42).toFixed(3) + ')';
      ctx.lineWidth = 0.5 + rnd() * 1.1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); ctx.stroke();
    }
  });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const dent = hDent[k], ham = hHam[k], fine = hFine[k], pt = patch[k], sc = scratch[k];
      const blue = smooth(0.50, 0.84, pt * 0.7 + ham * 0.3);
      let v = clamp(0.38 + 0.40 * ham + 0.22 * (dent - 0.5) + 0.12 * (fine - 0.5), 0, 1);
      let col = mix3([22, 24, 30], [78, 84, 98], v);
      col = mix3(col, [34, 46, 78], blue * 0.55);
      col = mix3(col, [150, 160, 178], clamp(sc * 0.5, 0, 1));
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = dent * 0.62 + ham * 0.28 + fine * 0.05 - sc * 0.24;
      ao[k] = 0.76 + 0.24 * smooth(0.22, 0.78, dent * 0.5 + ham * 0.5);
      rough[k] = clamp(0.26 + 0.20 * pt + 0.10 * (fine - 0.5) - 0.10 * Math.min(1, sc), 0.16, 0.8);
      metal[k] = clamp(0.96 - 0.25 * blue, 0, 1);
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 11);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'steelDark', label: 'Dark Steel', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* yew bow / staff wood — seamless grain, no plank seams (512) */
TexLib.yew = function () {
  const S = 512;
  const grain = fbmField(S, { cellsX: 44, cellsY: 3, oct: 3, gain: 0.55, seed: 511 });
  const fine = fbmField(S, { cellsX: 150, cellsY: 6, oct: 2, gain: 0.5, seed: 512 });
  const knot = fbmField(S, { cells: 4, oct: 4, gain: 0.55, seed: 513 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const warp = 5 * Math.sin(y * 0.018 + 0.4) + 2.5 * Math.sin(y * 0.052 + 1.7);
      const gx = ((x + warp) % S + S) % S | 0;
      const g = grain[y * S + gx], fn = fine[y * S + gx], kn = knot[k];
      let v = clamp(0.30 + 0.55 * g + 0.16 * (fn - 0.5), 0, 1);
      let col = mix3([34, 23, 13], [112, 80, 46], v);
      col = mix3(col, [146, 112, 68], smooth(0.60, 0.90, kn) * 0.40);
      col = mix3(col, [18, 12, 7], smooth(0.62, 0.92, 1 - g * 0.8 - fn * 0.2) * 0.5);
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = g * 0.46 + fn * 0.10 + kn * 0.08;
      ao[k] = clamp(0.80 + 0.20 * g, 0, 1);
      rough[k] = clamp(0.44 + 0.22 * kn + 0.10 * (g - 0.5), 0.3, 0.85);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 10);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'yew', label: 'Yew Wood', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* silver-white elder beard / hair (512) */
TexLib.hairWhite = function () {
  const S = 512;
  const s1 = fbmField(S, { cellsX: 44, cellsY: 2, oct: 3, gain: 0.55, seed: 611 });
  const s2 = fbmField(S, { cellsX: 110, cellsY: 3, oct: 2, gain: 0.5, seed: 612 });
  const s3 = fbmField(S, { cellsX: 6, cellsY: 2, oct: 3, gain: 0.5, seed: 613 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const a = s1[k], b = s2[k], c = s3[k];
      const strand = clamp(a * 0.58 + b * 0.32 + c * 0.16, 0, 1);
      let col = mix3([104, 102, 98], [226, 222, 212], smooth(0.24, 0.80, strand));
      col = mix3(col, [244, 242, 236], smooth(0.72, 0.95, strand * 0.72 + b * 0.34) * 0.5);
      if (strand < 0.27) col = mix3(col, [58, 56, 54], 0.55);
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = strand * 0.8;
      ao[k] = clamp(0.64 + 0.36 * strand, 0, 1);
      rough[k] = clamp(0.52 + 0.18 * (1 - strand), 0.36, 0.88);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 10);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'hairWhite', label: 'White Hair', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* grizzled steel-grey beard hair (512) */
TexLib.hairGrey = function () {
  const S = 512;
  const s1 = fbmField(S, { cellsX: 44, cellsY: 2, oct: 3, gain: 0.55, seed: 811 });
  const s2 = fbmField(S, { cellsX: 110, cellsY: 3, oct: 2, gain: 0.5, seed: 812 });
  const s3 = fbmField(S, { cellsX: 6, cellsY: 2, oct: 3, gain: 0.5, seed: 813 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const a = s1[k], b = s2[k], c = s3[k];
      const strand = clamp(a * 0.58 + b * 0.32 + c * 0.16, 0, 1);
      let col = mix3([62, 55, 47], [152, 140, 122], smooth(0.24, 0.80, strand));
      col = mix3(col, [204, 196, 180], smooth(0.68, 0.94, strand * 0.72 + b * 0.34) * 0.6);
      if (strand < 0.27) col = mix3(col, [30, 25, 20], 0.55);
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = strand * 0.8;
      ao[k] = clamp(0.64 + 0.36 * strand, 0, 1);
      rough[k] = clamp(0.54 + 0.18 * (1 - strand), 0.38, 0.9);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 10);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'hairGrey', label: 'Grey Hair', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* arcane orb crystal energy (256) — swirl emissive texture */
TexLib.arcane = function () {
  const S = 256;
  const n1 = fbmField(S, { cells: 5, oct: 4, gain: 0.55, seed: 711 });
  const n2 = fbmField(S, { cells: 12, oct: 3, gain: 0.5, seed: 712 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  const cx = S / 2, cy = S / 2;
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const dx = (x - cx) / cx, dy = (y - cy) / cy;
      const rr = Math.sqrt(dx * dx + dy * dy);
      const ang = Math.atan2(dy, dx);
      const sw = Math.sin(ang * 3.0 + rr * 9.0 + n1[k] * 6.5);
      const sw2 = Math.sin(ang * 5.0 - rr * 13.0 + n2[k] * 5.0);
      const vein = Math.pow(clamp(sw * 0.55 + sw2 * 0.45, 0, 1), 2.6);
      const core = Math.pow(clamp(1 - rr, 0, 1), 1.6);
      let col = mix3([16, 34, 86], [70, 168, 255], clamp(vein * 0.9 + core * 0.7, 0, 1));
      col = mix3(col, [206, 244, 255], clamp(core * core * 1.1 + vein * 0.45, 0, 1));
      col = mix3(col, [168, 116, 255], clamp(1 - core - vein * 0.4, 0, 1) * 0.6);
      ad[i] = clamp(col[0], 0, 255); ad[i + 1] = clamp(col[1], 0, 255); ad[i + 2] = clamp(col[2], 0, 255); ad[i + 3] = 255;
      i += 4;
      height[k] = vein * 0.7 + core * 0.3 + n2[k] * 0.2;
      ao[k] = 1; rough[k] = clamp(0.10 + 0.18 * (1 - vein), 0.05, 0.4); metal[k] = 0.15;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 12);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'arcane', label: 'Arcane Orb', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ═══════════════ v4.3 — standard kit PBR textures (WET_COBBLE · ANCIENT_STONE · PINE_WOOD · RUNE_GLOW · MOSS) ═══════════════ */

/* wet cobblestone road — jittered stone cells, mortar grooves, puddle sheen */
TexLib.wetCobble = function () {
  const S = TQ(512);
  const n1 = fbmField(S, { cells: 5, oct: 4, gain: 0.55, seed: 431 });
  const n2 = fbmField(S, { cells: 30, oct: 3, gain: 0.5, seed: 432 });
  const n3 = fbmField(S, { cells: 3, oct: 4, gain: 0.5, seed: 433 });
  const G = 6;
  const rnd = rng32(439);
  const cx = new Float32Array(G * G), cy = new Float32Array(G * G), ch = new Float32Array(G * G), ct = new Float32Array(G * G);
  for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) {
    const k = gy * G + gx;
    cx[k] = gx + 0.18 + rnd() * 0.64; cy[k] = gy + 0.18 + rnd() * 0.64;
    ch[k] = 0.45 + rnd() * 0.55; ct[k] = rnd();
  }
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const fx = x / S * G, fy = y / S * G;
      const ix = Math.floor(fx), iy = Math.floor(fy);
      let d1 = 9, d2 = 9, id = 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const gx = ((ix + ox) % G + G) % G, gy = ((iy + oy) % G + G) % G;
        const kk = gy * G + gx;
        const px = cx[kk] + (ix + ox - gx), py = cy[kk] + (iy + oy - gy);
        const d = Math.hypot(fx - px, fy - py);
        if (d < d1) { d2 = d1; d1 = d; id = kk; } else if (d < d2) d2 = d;
      }
      const edge = clamp((d2 - d1) * 7.5, 0, 1);
      const dome = Math.sqrt(clamp(1 - d1 * d1 * 0.85, 0, 1));
      const grain = n2[k] * 0.5 + n1[k] * 0.5;
      const wet = smooth(0.35, 0.70, n3[k]);
      const stH = ch[id] * (0.55 + 0.35 * dome) + grain * 0.22;
      const h = lerp(0.12 + grain * 0.08, stH, smooth(0.0, 0.35, edge));
      const tone = 0.34 + 0.34 * ct[id] + 0.16 * (grain - 0.5);
      let col = mix3([34, 40, 48], [118, 124, 132], clamp(tone * edge + 0.10 * grain, 0, 1));
      col = mix3(col, [18, 20, 24], (1 - edge) * 0.72);
      col = mix3(col, [58, 78, 88], wet * (0.30 + 0.20 * (1 - edge)));
      col = mix3(col, [170, 176, 184], smooth(0.72, 0.98, grain * edge) * 0.35);
      const mossy = smooth(0.58, 0.82, n1[k] * 0.7 + (1 - edge) * 0.55) * (1 - wet * 0.6);
      col = mix3(col, [52, 78, 44], mossy * 0.55);
      ad[i] = clamp(col[0], 0, 255); ad[i + 1] = clamp(col[1], 0, 255); ad[i + 2] = clamp(col[2], 0, 255); ad[i + 3] = 255;
      i += 4;
      height[k] = h;
      ao[k] = clamp(0.42 + 0.58 * edge * (0.75 + 0.25 * dome), 0, 1);
      rough[k] = clamp(lerp(0.34, 0.58 + 0.26 * grain, edge) * (1 - wet * 0.72), 0.06, 0.95);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 16);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'wetCobble', label: 'Wet Cobble', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ancient ashlar stone — weathered blocks, hairline cracks, lichen */
TexLib.ancientStone = function () {
  const S = TQ(512);
  const n1 = fbmField(S, { cells: 4, oct: 5, gain: 0.55, seed: 441 });
  const n2 = fbmField(S, { cells: 14, oct: 4, gain: 0.5, seed: 442 });
  const n3 = fbmField(S, { cells: 40, oct: 3, gain: 0.5, seed: 443 });
  const rnd = rng32(447);
  const cracks = drawLayer(S, function (ctx) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      let x = rnd() * S, y = rnd() * S, a = rnd() * TAU;
      ctx.lineWidth = 0.7 + rnd() * 1.6;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let s = 0; s < 7; s++) { a += (rnd() - 0.5) * 0.9; x += Math.cos(a) * (10 + rnd() * 22); y += Math.sin(a) * (10 + rnd() * 22); ctx.lineTo(x, y); }
      ctx.stroke();
    }
  });
  const joints = drawLayer(S, function (ctx) {
    ctx.fillStyle = '#fff';
    [0.333, 0.667].forEach(function (f) { ctx.fillRect(0, f * S - 1.5, S, 3); });
    for (let k = 0; k < 3; k++) { const x = ((k % 2) * 0.5 + 0.25 + k * 0.11) * S; ctx.fillRect(x, k * S / 3, 3, S / 3); }
  });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const a = n1[k], b = n2[k], c = n3[k], cr = cracks[k], jn = joints[k];
      const chip = smooth(0.62, 0.84, b * 0.6 + a * 0.4);
      let v = 0.40 + 0.34 * a + 0.20 * (b - 0.5) + 0.10 * (c - 0.5) - cr * 0.30 - jn * 0.45;
      let col = mix3([66, 68, 72], [150, 148, 140], clamp(v, 0, 1));
      col = mix3(col, [126, 114, 94], a * 0.32);
      // ochre / grey-green lichen blooms
      const lich = smooth(0.62, 0.86, b * 0.55 + c * 0.35 + a * 0.2) * (1 - cr) * (1 - jn);
      col = mix3(col, [118, 124, 82], lich * 0.38);
      col = mix3(col, [34, 34, 36], clamp(cr * 0.55 + jn * 0.80, 0, 1));
      ad[i] = clamp(col[0], 0, 255); ad[i + 1] = clamp(col[1], 0, 255); ad[i + 2] = clamp(col[2], 0, 255); ad[i + 3] = 255;
      i += 4;
      height[k] = a * 0.55 + b * 0.30 + c * 0.08 - cr * 0.42 - jn * 0.8 + chip * 0.06;
      ao[k] = clamp(0.55 + 0.45 * (1 - Math.max(cr * 0.5, jn * 0.85)) * (0.68 + 0.32 * a), 0, 1);
      rough[k] = clamp(0.66 + 0.22 * b + 0.12 * c - lich * 0.14, 0.42, 0.98);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 15);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'ancientStone', label: 'Ancient Stone', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* pine bark / weathered pine timber — vertical plates, resin streaks */
TexLib.pineWood = function () {
  const S = TQ(512);
  const f1 = fbmField(S, { cellsX: 24, cellsY: 3, oct: 4, gain: 0.55, seed: 451 });
  const f2 = fbmField(S, { cellsX: 64, cellsY: 5, oct: 3, gain: 0.5, seed: 452 });
  const blob = fbmField(S, { cells: 7, oct: 4, gain: 0.5, seed: 453 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const a = f1[k], b = f2[k], c = blob[k];
      const ridge = Math.pow(1 - Math.abs(a * 2 - 1), 2.0) * 0.62 + b * 0.34;
      const plate = smooth(0.30, 0.72, ridge);
      const resin = smooth(0.70, 0.92, c * 0.6 + b * 0.45);
      let v = clamp(0.18 + plate * 0.62 + (b - 0.5) * 0.16, 0, 1);
      let col = mix3([26, 19, 14], [124, 88, 60], v);
      col = mix3(col, [172, 134, 94], smooth(0.74, 0.96, v) * 0.55);
      col = mix3(col, [96, 94, 82], smooth(0.66, 0.9, c * 0.55 + a * 0.3) * 0.30);   // pine lichen grey
      col = mix3(col, [148, 86, 30], resin * 0.55);                                    // amber resin
      ad[i] = clamp(col[0], 0, 255); ad[i + 1] = clamp(col[1], 0, 255); ad[i + 2] = clamp(col[2], 0, 255); ad[i + 3] = 255;
      i += 4;
      height[k] = plate * 0.75 + b * 0.18 + c * 0.10;
      ao[k] = clamp(0.48 + 0.52 * plate, 0, 1);
      rough[k] = clamp(0.72 + 0.18 * (1 - plate) - resin * 0.32, 0.34, 0.97);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 14);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'pineWood', label: 'Pine Wood', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* rune glow — engraved sigil on dark stone/iron (albedo doubles as emissive map) */
TexLib.runeGlow = function () {
  const S = 512;
  const n1 = fbmField(S, { cells: 6, oct: 4, gain: 0.55, seed: 461 });
  const n2 = fbmField(S, { cells: 26, oct: 3, gain: 0.5, seed: 462 });
  const rune = drawLayer(S, function (ctx) {
    ctx.strokeStyle = '#fff'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(S / 2, S / 2, S * 0.30, 0, TAU); ctx.stroke();
    ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(S / 2, S / 2, S * 0.40, 0, TAU); ctx.stroke();
    for (let k = 0; k < 16; k++) {
      const a = k / 16 * TAU, r0 = S * 0.33, r1 = S * 0.38;
      const x0 = S / 2 + Math.cos(a) * r0, y0 = S / 2 + Math.sin(a) * r0;
      const x1 = S / 2 + Math.cos(a) * r1, y1 = S / 2 + Math.sin(a) * r1;
      ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      if (k % 2 === 0) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(S / 2 + Math.cos(a + 0.12) * S * 0.35, S / 2 + Math.sin(a + 0.12) * S * 0.35); ctx.stroke(); }
    }
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(S / 2, S * 0.36); ctx.lineTo(S / 2, S * 0.64);
    ctx.moveTo(S / 2, S * 0.40); ctx.lineTo(S * 0.60, S * 0.46); ctx.moveTo(S / 2, S * 0.48); ctx.lineTo(S * 0.60, S * 0.54);
    ctx.moveTo(S / 2, S * 0.44); ctx.lineTo(S * 0.40, S * 0.50); ctx.moveTo(S / 2, S * 0.54); ctx.lineTo(S * 0.40, S * 0.60); ctx.stroke();
  });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const a = n1[k], b = n2[k], r = rune[k];
      const glow = Math.pow(clamp(r, 0, 1), 0.85);
      const halo = Math.pow(clamp(r, 0, 1), 0.35) * 0.30;
      const base = mix3([18, 20, 26], [58, 62, 72], 0.25 + 0.5 * a + 0.25 * b);
      let col = mix3(base, [40, 96, 150], halo);
      col = mix3(col, [168, 226, 255], glow);
      ad[i] = clamp(col[0], 0, 255); ad[i + 1] = clamp(col[1], 0, 255); ad[i + 2] = clamp(col[2], 0, 255); ad[i + 3] = 255;
      i += 4;
      height[k] = 0.5 + 0.2 * a + 0.08 * b - glow * 0.38;
      ao[k] = clamp(1 - glow * 0.35, 0, 1);
      rough[k] = clamp(0.42 + 0.30 * a - glow * 0.26, 0.14, 0.9);
      metal[k] = clamp(0.35 + glow * 0.35, 0, 1);
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 10);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'runeGlow', label: 'Rune Glow', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* forest moss / pine needles clumps */
TexLib.moss = function () {
  const S = 256;
  const m1 = fbmField(S, { cells: 5, oct: 4, gain: 0.55, seed: 471 });
  const m2 = fbmField(S, { cells: 22, oct: 3, gain: 0.55, seed: 472 });
  const m3 = fbmField(S, { cells: 70, oct: 2, gain: 0.5, seed: 473 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const a = m1[k], b = m2[k], c = m3[k];
      const clump = clamp(a * 0.55 + b * 0.32 + c * 0.22, 0, 1);
      const soil = smooth(0.58, 0.80, 1 - a * 0.7 - b * 0.35);
      let col = mix3([22, 34, 16], [72, 102, 44], smooth(0.25, 0.78, clump));
      col = mix3(col, [124, 146, 70], smooth(0.68, 0.94, b * 0.6 + c * 0.5) * 0.55);
      col = mix3(col, [42, 34, 24], soil * 0.60);
      ad[i] = clamp(col[0], 0, 255); ad[i + 1] = clamp(col[1], 0, 255); ad[i + 2] = clamp(col[2], 0, 255); ad[i + 3] = 255;
      i += 4;
      height[k] = clump * 0.85 + c * 0.15;
      ao[k] = clamp(0.55 + 0.45 * clump, 0, 1);
      rough[k] = clamp(0.86 + 0.10 * (1 - clump), 0.72, 0.99);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 12);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'moss', label: 'Moss', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* registry order */
TexLib.order = ['steel', 'clothRed', 'wood', 'leather', 'brass', 'mail', 'skin', 'hair', 'clothNavy',
  'clothGreen', 'clothArcane', 'clothBlack', 'linen', 'leatherDark', 'steelDark', 'yew', 'hairWhite', 'hairGrey', 'arcane',
  'wetCobble', 'ancientStone', 'pineWood', 'runeGlow', 'moss'];

/* ═══════════════════════════════════════════════════════════════════════════
   v4.3 — STANDARD MATERIAL CODE REGISTRY (single source of truth)
   재질 코드 한 곳(STD.codes[CODE])을 바꾸면 → 이 코드에 바인딩된 캐릭터·장비·건축/자연물 키트
   머티리얼이 전부 일괄 갱신된다. STD.bind(key, mat, code, mult) 는 app / kit 빌더가 호출.
   ═══════════════════════════════════════════════════════════════════════════ */
const STD = { codes: {}, bindings: {}, version: 0, log: [] };
STD.codes = {
  STEEL_BLADE:  { ko: '강철 검날',   tex: 'steel',       color: 0xdce7f6, env: 1.18, ns: 1.40, roughMul: 0.84, metalMul: 1.0, aniso: 1.25, anisoPow: 46, rim: 0.75, tint: [0.80, 0.92, 1.00], emissive: 0x000000, emissiveIntensity: 0 },
  DARK_IRON:    { ko: '흑철 단조',   tex: 'steelDark',   color: 0xc2c8d6, env: 1.02, ns: 1.35, roughMul: 0.94, metalMul: 1.0, aniso: 0.78, anisoPow: 36, rim: 0.50, tint: [0.74, 0.82, 0.98], emissive: 0x000000, emissiveIntensity: 0 },
  GOLD_TRIM:    { ko: '황금 장식',   tex: 'brass',       color: 0xffd794, env: 1.55, ns: 1.00, roughMul: 0.78, metalMul: 1.0, aniso: 1.00, anisoPow: 42, rim: 0.60, tint: [1.00, 0.86, 0.52], emissive: 0x000000, emissiveIntensity: 0 },
  WET_COBBLE:   { ko: '젖은 자갈길', tex: 'wetCobble',   color: 0xb6c1cc, env: 0.72, ns: 1.35, roughMul: 1.00, metalMul: 1.0, aniso: 0.00, anisoPow: 12, rim: 0.06, tint: [0.72, 0.82, 0.95], emissive: 0x000000, emissiveIntensity: 0 },
  ANCIENT_STONE:{ ko: '고대 석재',   tex: 'ancientStone', color: 0x8f97a6, env: 0.46, ns: 1.28, roughMul: 1.00, metalMul: 1.0, aniso: 0.00, anisoPow: 12, rim: 0.05, tint: [0.85, 0.88, 0.95], emissive: 0x000000, emissiveIntensity: 0 },
  PINE_WOOD:    { ko: '소나무 목재', tex: 'pineWood',    color: 0xffffff, env: 0.18, ns: 1.18, roughMul: 1.00, metalMul: 1.0, aniso: 0.00, anisoPow: 12, rim: 0.03, tint: [1.00, 0.86, 0.68], emissive: 0x000000, emissiveIntensity: 0 },
  RUNE_GLOW:    { ko: '룬 발광',     tex: 'runeGlow',    color: 0xa8dcff, env: 0.85, ns: 0.80, roughMul: 0.80, metalMul: 1.0, aniso: 0.00, anisoPow: 12, rim: 0.30, tint: [0.55, 0.82, 1.00], emissive: 0x58b8ff, emissiveIntensity: 2.6 },
  MOSS:         { ko: '이끼',        tex: 'moss',        color: 0xffffff, env: 0.08, ns: 1.32, roughMul: 1.00, metalMul: 1.0, aniso: 0.00, anisoPow: 12, rim: 0.02, tint: [0.70, 0.86, 0.55], emissive: 0x000000, emissiveIntensity: 0 }
};
STD.CODE_ORDER = ['STEEL_BLADE', 'DARK_IRON', 'GOLD_TRIM', 'WET_COBBLE', 'ANCIENT_STONE', 'PINE_WOOD', 'RUNE_GLOW', 'MOSS'];
STD.bindings = {};   /* key → { mat, code, mult:[r,g,b] } */
/* v4.3 — per-profile shader uniform blocks (r147 shares a WebGLProgram by customProgramCacheKey;
   materials that share a program must also share the uniform objects, so every profile key gets ONE U object) */
STD.makeProfileU = function () {
  return {
    uAniso: { value: 0 }, uAnisoPow: { value: 18 }, uAnisoRim: { value: 0 }, uAnisoShift: { value: 0.18 },
    uAnisoTint: { value: new THREE.Color(0.8, 0.9, 1.0) },
    uMossY0: { value: 0 }, uMossY1: { value: 1 }, uMossAmt: { value: 0 }, uMossWet: { value: 0 },
    uMossColor: { value: new THREE.Color(0.065, 0.12, 0.032) }
  };
};
STD.profileU = {};
STD.cloneProfile = function (baseKey, newKey) {
  const src = STD.profileU[baseKey];
  const dst = STD.makeProfileU();
  if (src) {
    for (const k in src) {
      if (dst[k] && dst[k].value && dst[k].value.copy) dst[k].value.copy(src[k].value);
      else if (dst[k]) dst[k].value = src[k].value;
    }
  }
  STD.profileU[newKey] = dst;
  return dst;
};
STD.assignProfile = function (mat, key) {
  if (!STD.profileU[key]) STD.profileU[key] = STD.makeProfileU();
  mat.userData.U = STD.profileU[key];
  mat.userData._profileKey = key;
  mat.needsUpdate = true;
  return STD.profileU[key];
};
STD.bind = function (key, mat, code, mult) {
  if (!mat || !STD.codes[code]) return mat;
  const m = mult === undefined ? [1, 1, 1] : (typeof mult === 'number' ? [((mult >> 16) & 255) / 255, ((mult >> 8) & 255) / 255, (mult & 255) / 255] : mult);
  STD.bindings[key] = { mat: mat, code: code, mult: m };
  STD.assignProfile(mat, 'std:' + code);
  STD.apply(code, key);
  return mat;
};
STD.apply = function (code, onlyKey) {
  const cfg = STD.codes[code];
  if (!cfg) return 0;
  const anisoOn = !/[?&]aniso=0/.test(location.search);
  const col = new THREE.Color(cfg.color);
  const tint = cfg.tint || [1, 1, 1];
  let n = 0;
  for (const key in STD.bindings) {
    if (onlyKey && key !== onlyKey) continue;
    const b = STD.bindings[key];
    if (b.code !== code) continue;
    const mat = b.mat;
    if (mat.color) mat.color.setRGB(col.r * b.mult[0], col.g * b.mult[1], col.b * b.mult[2]);
    if (mat.envMapIntensity !== undefined) mat.envMapIntensity = cfg.env;
    if (mat.normalScale) mat.normalScale.set(cfg.ns, cfg.ns);
    if (mat.roughness !== undefined && !mat.userData.noRoughSync) mat.roughness = cfg.roughMul;
    if (mat.metalness !== undefined && !mat.userData.noMetalSync) mat.metalness = cfg.metalMul;
    if (mat.emissive) {
      if (cfg.emissive !== undefined && cfg.emissive !== null) {
        mat.emissive.setHex(cfg.emissive);
        mat.emissiveIntensity = cfg.emissiveIntensity || 0;
      }
    }
    const U = mat.userData && mat.userData.U;
    if (U) {
      if (U.uAniso) U.uAniso.value = anisoOn ? cfg.aniso : 0;
      if (U.uAnisoPow) U.uAnisoPow.value = cfg.anisoPow;
      if (U.uAnisoRim) U.uAnisoRim.value = anisoOn ? cfg.rim : 0;
      if (U.uAnisoTint) U.uAnisoTint.value.setRGB(tint[0], tint[1], tint[2]);
    }
    mat.needsUpdate = true;
    n++;
  }
  STD.version++;
  return n;
};
STD.set = function (code, patch) {
  const cfg = STD.codes[code];
  if (!cfg) return { ok: false, error: 'unknown code ' + code };
  for (const k in patch) {
    if (k === 'color' || k === 'emissive') cfg[k] = typeof patch[k] === 'string' ? parseInt(patch[k].replace('#', ''), 16) : patch[k];
    else cfg[k] = patch[k];
  }
  const n = STD.apply(code);
  STD.log.push({ code: code, patch: JSON.parse(JSON.stringify(patch)), updated: n, v: STD.version });
  return { ok: true, code: code, updated: n, version: STD.version, cfg: JSON.parse(JSON.stringify(cfg)) };
};
STD.ORIG = JSON.parse(JSON.stringify(STD.codes));
STD.restore = function (code) {
  if (!STD.ORIG[code]) return 0;
  STD.codes[code] = JSON.parse(JSON.stringify(STD.ORIG[code]));
  return STD.apply(code);
};
STD.info = function () {
  const out = {};
  for (let i = 0; i < STD.CODE_ORDER.length; i++) {
    const code = STD.CODE_ORDER[i];
    const keys = [];
    for (const k in STD.bindings) if (STD.bindings[k].code === code) keys.push(k);
    const cfg = STD.codes[code];
    out[code] = { ko: cfg.ko, tex: cfg.tex, color: '#' + ('000000' + cfg.color.toString(16)).slice(-6), env: cfg.env, roughMul: cfg.roughMul, aniso: cfg.aniso, anisoPow: cfg.anisoPow, rim: cfg.rim, emissive: cfg.emissive, emissiveIntensity: cfg.emissiveIntensity, bound: keys };
  }
  return out;
};

/* ══════════ 20_geom.js ══════════ */
/* 다크초코 3D 엔진 v4 — self-built geometry toolkit
   G_loft (multi-profile superellipse loft / lathe), G_patch (thick sculpted plate),
   G_extrude, G_tube, G_taper, G_sphere, G_rivet, mergeGeos, mirrorGeoX ...
   GEO_Q: global detail quality switch (full / LOD lightweight 8-15k tris per character) */
'use strict';

const GEO_Q = { lod: false, single: false, skipRivets: false, seg: 1, patch: 1, rad: 1 };
function geoqReset() { GEO_Q.lod = false; GEO_Q.single = false; GEO_Q.skipRivets = false; GEO_Q.seg = 1; GEO_Q.patch = 1; GEO_Q.rad = 1; }
function geoqLod(opts) {
  opts = opts || {};
  GEO_Q.lod = true; GEO_Q.single = true; GEO_Q.skipRivets = true;
  GEO_Q.seg = opts.seg || 0.52; GEO_Q.patch = opts.patch || 0.50; GEO_Q.rad = opts.rad || 0.55;
}
function emptyGeo() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(0), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(0), 2));
  g.setIndex([]);
  return g;
}

/* small array vector helpers */
function vsub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function vcross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function vnorm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
function vadd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function vscale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }

/* ───────── Loft along Y with superellipse rings ─────────
   rings (bottom→top): {y, x?, z?, rx, rz, n?, keel?, keelBack?, fn?}
   opt: {uTile, vTile, uOff, vOff, capTop, capBot, seg} */
function G_loft(rings, seg, opt) {
  opt = opt || {};
  seg = Math.max(6, Math.round((seg || 22) * GEO_Q.seg));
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
      let ex = Math.sign(ca) * Math.pow(Math.abs(ca), e);
      let ez = Math.sign(sa) * Math.pow(Math.abs(sa), e);
      let x = (R.x || 0) + ex * R.rx;
      let z = (R.z || 0) + ez * R.rz;
      if (R.keel && sa > 0) z += R.keel * Math.pow(sa, 10);
      if (R.keelBack && sa < 0) z -= R.keelBack * Math.pow(-sa, 8);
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
  // caps
  function addCap(jRing, up) {
    const R = rings[jRing];
    const c = pos.length / 3;
    pos.push(R.x || 0, R.y, (R.z || 0));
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
  // weld the seam normals (i=0 and i=seg are coincident)
  const nrm = g.attributes.normal;
  for (let j = 0; j < nR; j++) {
    const a = j * st, b = j * st + seg;
    nrm.setXYZ(b, nrm.getX(a), nrm.getY(a), nrm.getZ(a));
  }
  if (opt.capTop) { const c = nR * st; nrm.setXYZ(c, 0, 1, 0); }
  if (opt.capBot) { const c = nR * st + (opt.capTop ? 1 : 0); nrm.setXYZ(c, 0, -1, 0); }
  nrm.needsUpdate = true;
  return g;
}

/* convenience: lathe-style profile [[r,y],...] bottom→top → G_loft rings */
function G_lathe(profile, seg, opt) {
  opt = opt || {};
  const ax = opt.ax === undefined ? 1 : opt.ax, az = opt.az === undefined ? 1 : opt.az;
  const rings = profile.map(function (p) {
    const r = p[0];
    return { y: p[1], rx: r * ax, rz: r * az, n: opt.n || 2, x: opt.x || 0, z: opt.z || 0, keel: opt.keel || 0 };
  });
  return G_loft(rings, seg || 20, opt);
}

/* ───────── Thick sculpted surface patch ─────────
   fn(u,v) -> [x,y,z]; builds outer + inner + side walls (watertight shell).
   thickFn(u,v) optionally scales thickness (feathered edges → organic hair/cloth).
   In LOD (GEO_Q.single) the inner shell + walls are omitted (DoubleSide materials). */
function G_patch(fn, nu, nv, opt) {
  opt = opt || {};
  const single = !!(GEO_Q.single && opt.singleOk !== false);
  if (!opt.keepRes) {
    nu = Math.max(2, Math.round(nu * GEO_Q.patch));
    nv = Math.max(2, Math.round(nv * GEO_Q.patch));
  }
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
        const k = j * st + i;
        const p = P[k], n = N[k];
        pos.push(p[0] + n[0] * H[k] * sign, p[1] + n[1] * H[k] * sign, p[2] + n[2] * H[k] * sign);
        nrm.push(n[0] * sign, n[1] * sign, n[2] * sign);
        uv.push((i / nu) * uT + uO, (j / nv) * vT + vO);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const A = base + j * st + i, B = A + 1, C = A + st, D = C + 1;
        if (s === 0) idx.push(A, B, D, A, D, C);
        else idx.push(A, D, B, A, C, D);
      }
    }
  }
  // side walls
  if (!single) {
    for (let w = 0; w < 4; w++) {
      let list;
      if (w === 0) { list = []; for (let i = 0; i <= nu; i++) list.push(i); } // bottom v=0
      else if (w === 1) { list = []; for (let i = 0; i <= nu; i++) list.push(nv * st + i); } // top v=1
      else if (w === 2) { list = []; for (let j = 0; j <= nv; j++) list.push(j * st); } // left u=0
      else { list = []; for (let j = 0; j <= nv; j++) list.push(j * st + nu); } // right u=1
      const base = pos.length / 3;
      for (let q = 0; q < list.length; q++) {
        const k = list[q], p = P[k], n = N[k], hk = H[k];
        const q0 = list[Math.max(0, q - 1)], q1 = list[Math.min(list.length - 1, q + 1)];
        const tan = vsub(P[q1], P[q0]);
        let en = vnorm(vcross(tan, n));
        const center = P[Math.floor(nv / 2) * st + Math.floor(nu / 2)];
        if ((p[0] - center[0]) * en[0] + (p[1] - center[1]) * en[1] + (p[2] - center[2]) * en[2] < 0) en = vscale(en, -1);
        pos.push(p[0] + n[0] * hk, p[1] + n[1] * hk, p[2] + n[2] * hk);
        nrm.push(en[0], en[1], en[2]);
        uv.push((q / (list.length - 1)) * uT + uO, vO);
        pos.push(p[0] - n[0] * hk, p[1] - n[1] * hk, p[2] - n[2] * hk);
        nrm.push(en[0], en[1], en[2]);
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

/* ───────── Extrude 2D outline with bevel ───────── */
function G_extrude(pts, opt) {
  opt = opt || {};
  const depth = opt.depth === undefined ? 0.02 : opt.depth;
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth, steps: 1, curveSegments: Math.max(2, Math.round((opt.curveSeg || 8) * GEO_Q.seg)),
    bevelEnabled: opt.bevel !== false,
    bevelThickness: opt.bevelT === undefined ? 0.004 : opt.bevelT,
    bevelSize: opt.bevelS === undefined ? 0.004 : opt.bevelS,
    bevelSegments: GEO_Q.lod ? 1 : (opt.bevelSeg || 2)
  });
  g.translate(0, 0, -depth / 2);
  // world-unit UVs → tile
  const tile = opt.tile || 4;
  const p = g.attributes.position, uv = g.attributes.uv;
  if (uv) for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * tile + 0.37, p.getY(i) * tile + 0.13);
  return g;
}

/* ───────── Tube along points ───────── */
function G_tube(pts, radius, opt) {
  opt = opt || {};
  const v3 = pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); });
  const curve = new THREE.CatmullRomCurve3(v3, !!opt.closed, 'catmullrom', 0.35);
  const g = new THREE.TubeGeometry(curve, Math.max(4, Math.round((opt.seg || 24) * GEO_Q.seg)), radius, Math.max(3, Math.round((opt.rad || 7) * GEO_Q.rad)), !!opt.closed);
  const uT = opt.uTile || 1, vT = opt.vTile || 1;
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uT, uv.getY(i) * vT);
  return g;
}

/* ───────── Tapered tube along points: rFn(t 0..1) → radius (horns, tails, strands, bow limbs) ───────── */
function G_taper(pts, rFn, opt) {
  opt = opt || {};
  const v3 = pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); });
  const closed = !!opt.closed;
  const curve = new THREE.CatmullRomCurve3(v3, closed, 'catmullrom', opt.tension === undefined ? 0.4 : opt.tension);
  const seg = Math.max(3, Math.round((opt.seg || 16) * GEO_Q.seg));
  const rad = Math.max(3, Math.round((opt.rad || 7) * GEO_Q.rad));
  const frames = curve.computeFrenetFrames(seg, closed);
  const uT = opt.uTile || 1, vT = opt.vTile || 1;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const c = curve.getPointAt(Math.min(1, t));
    const Nn = frames.normals[i], Bb = frames.binormals[i];
    const r = typeof rFn === 'function' ? rFn(t) : (opt.r || 0.01);
    for (let k = 0; k <= rad; k++) {
      const a = k / rad * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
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
  if (opt.capStart || opt.capEnd) {
    function cap(ring, atStart) {
      const c = pos.length / 3;
      const t = atStart ? 0 : 1;
      const p0 = curve.getPointAt(t);
      pos.push(p0.x, p0.y, p0.z);
      uv.push(0.5 * uT, t * vT);
      for (let k = 0; k < rad; k++) {
        const A = ring * st + k, B = ring * st + k + 1;
        if (atStart) idx.push(A, c, B); else idx.push(A, B, c);
      }
    }
    if (opt.capStart) cap(0, true);
    if (opt.capEnd) cap(seg, false);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nrm = g.attributes.normal;
  for (let i = 0; i <= seg; i++) { const a = i * st, b = i * st + rad; nrm.setXYZ(b, nrm.getX(a), nrm.getY(a), nrm.getZ(a)); }
  if (opt.capStart) nrm.setXYZ(seg * st + rad + 1 + (opt.capEnd ? 0 : 0), 0, 0, 0);
  nrm.needsUpdate = true;
  return g;
}

function G_sphere(r, ws, hs, opt) {
  opt = opt || {};
  const g = new THREE.SphereGeometry(r, Math.max(5, Math.round((ws || 14) * GEO_Q.seg)), Math.max(4, Math.round((hs || 10) * GEO_Q.seg)), opt.phiStart || 0, opt.phiLen || TAU, opt.thetaStart || 0, opt.thetaLen || Math.PI);
  if (opt.uTile || opt.vTile) scaleUV(g, opt.uTile || 1, opt.vTile || 1, 0, 0);
  return g;
}

/* rivet dome (points +Y, base at y=0) — skipped entirely in LOD */
function G_rivet(r) {
  if (GEO_Q.skipRivets) return emptyGeo();
  const g = new THREE.SphereGeometry(r, 8, 4, 0, TAU, 0, Math.PI / 2);
  g.scale(1, 0.72, 1);
  return g;
}

/* torus (three's TorusGeometry lies in XY plane, hole along Z) */
function G_torus(R, tube, rs, ts, arc) {
  const g = new THREE.TorusGeometry(R, tube, Math.max(3, Math.round((rs || 8) * GEO_Q.rad)), Math.max(8, Math.round((ts || 28) * GEO_Q.seg)), arc === undefined ? TAU : arc);
  return g;
}

/* scale UV coordinates */
function scaleUV(g, su, sv, ou, ov) {
  const uv = g.attributes.uv;
  if (!uv) return g;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su + (ou || 0), uv.getY(i) * sv + (ov || 0));
  uv.needsUpdate = true;
  return g;
}

/* transform helper: place(geo, x,y,z, rx,ry,rz, sx,sy,sz) — mutates & returns */
function place(g, x, y, z, rx, ry, rz, sx, sy, sz) {
  if (sx !== undefined) g.scale(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  if (x || y || z) g.translate(x || 0, y || 0, z || 0);
  return g;
}

/* orient a +Y-pointing geometry along a normal (nx,ny,nz) then move to p */
function orientRivet(g, px, py, pz, nx, ny, nz) {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, ny, nz).normalize());
  const m = new THREE.Matrix4().makeRotationFromQuaternion(q);
  g.applyMatrix4(m);
  g.translate(px, py, pz);
  return g;
}

/* mirror across X (fixes winding) */
function mirrorGeoX(geo) {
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

/* merge list of BufferGeometries into one indexed geometry (position/normal/uv) */
function mergeGeos(geos) {
  let vCount = 0, iCount = 0;
  const prepped = [];
  for (let k = 0; k < geos.length; k++) {
    const g = geos[k];
    if (!g) continue;
    const pc0 = g.attributes.position ? g.attributes.position.count : 0;
    if (pc0 === 0) continue;
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pc0 * 2), 2));
    }
    const pc = g.attributes.position.count;
    const ic = g.index ? g.index.count : pc;
    vCount += pc; iCount += ic;
    prepped.push(g);
  }
  const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), uv = new Float32Array(vCount * 2);
  const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
  /* v5.0 — carry SkinnedMesh skin attributes through the merge (one SkinnedMesh per material) */
  const hasSkin = prepped.length > 0 && prepped.every(function (g) { return g.attributes.skinIndex && g.attributes.skinWeight; });
  const skI = hasSkin ? new Uint16Array(vCount * 4) : null, skW = hasSkin ? new Float32Array(vCount * 4) : null;
  let vo = 0, io = 0;
  for (let k = 0; k < prepped.length; k++) {
    const g = prepped[k];
    const pc = g.attributes.position.count;
    if (hasSkin) { skI.set(g.attributes.skinIndex.array.subarray(0, pc * 4), vo * 4); skW.set(g.attributes.skinWeight.array.subarray(0, pc * 4), vo * 4); }
    pos.set(g.attributes.position.array.subarray ? g.attributes.position.array.subarray(0, pc * 3) : g.attributes.position.array, vo * 3);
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
    if (g !== geos[k]) g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  if (hasSkin) {
    out.setAttribute('skinIndex', new THREE.BufferAttribute(skI, 4));
    out.setAttribute('skinWeight', new THREE.BufferAttribute(skW, 4));
  }
  out.normalizeNormals();
  return out;
}

function geoStats(g) {
  const pc = g.attributes.position.count;
  const tris = g.index ? g.index.count / 3 : pc / 3;
  return { tris: tris, verts: pc };
}

/* a small helper to make a ring of rivets around a vertical-axis circle and collect geometries */
function rivetRing(list, cx, cy, cz, rx, rz, count, angFrom, angTo, r, opt) {
  opt = opt || {};
  if (GEO_Q.skipRivets) return;
  for (let i = 0; i < count; i++) {
    const f = count === 1 ? 0.5 : i / (count - 1);
    const a = lerp(angFrom, angTo, f);
    const nx = Math.cos(a) / Math.max(rx, 1e-4), nz = Math.sin(a) / Math.max(rz, 1e-4);
    const nl = Math.hypot(nx, nz) || 1;
    const g = G_rivet(r);
    orientRivet(g, cx + Math.cos(a) * rx, cy, cz + Math.sin(a) * rz, nx / nl, opt.ny || 0.15, nz / nl);
    list.push(g);
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   v4.3 — SELECTIVE CURVED-SURFACE SMOOTHING + CREASE-AWARE HARD-EDGE NORMALS
   smoothCurvedGeometry(geo, { angleThresholdDeg=38, passes=2, preserveSharp=true, method='taubin', tag })
     · only vertices living entirely inside gentle curved regions (dihedral ≤ threshold) move —
       Taubin λ/μ passes (volume-preserving) or plain Laplacian (method:'laplacian')
     · edges whose dihedral angle exceeds the threshold (blade edges, wall bevels, shield rims,
       cap seams, open boundaries, non-manifold edges) stay pinned and become crease-split hard normals
     · topology is preserved: triangle count never changes (LOD budget safe)
       — only vertices along sharp creases are duplicated so the crease shades crisp
     · ?smooth=0 in the URL disables it (used for the Before/After verification sheet)
   ═══════════════════════════════════════════════════════════════════════════ */
const SMOOTH = {
  enabled: !/[?&]smooth=0/.test(location.search),
  angleThresholdDeg: 38, passes: 2,
  calls: [], movedVerts: 0, splitVerts: 0, sharpEdges: 0, smoothEdges: 0, totalTris: 0
};

function smoothCurvedGeometry(geo, opt) {
  opt = opt || {};
  const tag = opt.tag || opt.name || '';
  if (!geo || !geo.attributes || !geo.attributes.position) return geo;
  const t0 = (window.performance && performance.now) ? performance.now() : 0;
  const posAttr = geo.attributes.position;
  const nV = posAttr.count;
  if (nV < 4) return geo;
  const idxAttr = geo.index;
  let idxArr;
  if (idxAttr) { idxArr = new Array(idxAttr.count); for (let i = 0; i < idxAttr.count; i++) idxArr[i] = idxAttr.getX(i); }
  else { idxArr = new Array(nV); for (let i = 0; i < nV; i++) idxArr[i] = i; }
  const nTri = Math.floor(idxArr.length / 3);
  if (nTri === 0) return geo;

  /* 1) position-welded canonical vertex ids (loft/tube seams are duplicated → weld for topology) */
  const P = new Float32Array(nV * 3);
  for (let i = 0; i < nV; i++) { P[i * 3] = posAttr.getX(i); P[i * 3 + 1] = posAttr.getY(i); P[i * 3 + 2] = posAttr.getZ(i); }
  const invTol = 1 / (opt.weldTol === undefined ? 1e-5 : opt.weldTol);
  const canonMap = new Map();
  const canonOf = new Int32Array(nV);
  const canonVerts = [];
  for (let i = 0; i < nV; i++) {
    const k = Math.round(P[i * 3] * invTol) + '_' + Math.round(P[i * 3 + 1] * invTol) + '_' + Math.round(P[i * 3 + 2] * invTol);
    let c = canonMap.get(k);
    if (c === undefined) { c = canonVerts.length; canonMap.set(k, c); canonVerts.push([]); }
    canonOf[i] = c; canonVerts[c].push(i);
  }
  const nC = canonVerts.length;
  const CP = new Float32Array(nC * 3);
  for (let c = 0; c < nC; c++) {
    const l = canonVerts[c]; let x = 0, y = 0, z = 0;
    for (let j = 0; j < l.length; j++) { const v = l[j]; x += P[v * 3]; y += P[v * 3 + 1]; z += P[v * 3 + 2]; }
    CP[c * 3] = x / l.length; CP[c * 3 + 1] = y / l.length; CP[c * 3 + 2] = z / l.length;
  }
  /* canonical triangles + area-weighted face normals */
  const T = new Int32Array(nTri * 3);
  const FN = new Float32Array(nTri * 3);
  function faceNormals() {
    for (let f = 0; f < nTri; f++) {
      const ca = T[f * 3], cb = T[f * 3 + 1], cc = T[f * 3 + 2];
      const ax = CP[cb * 3] - CP[ca * 3], ay = CP[cb * 3 + 1] - CP[ca * 3 + 1], az = CP[cb * 3 + 2] - CP[ca * 3 + 2];
      const bx = CP[cc * 3] - CP[ca * 3], by = CP[cc * 3 + 1] - CP[ca * 3 + 1], bz = CP[cc * 3 + 2] - CP[ca * 3 + 2];
      FN[f * 3] = ay * bz - az * by; FN[f * 3 + 1] = az * bx - ax * bz; FN[f * 3 + 2] = ax * by - ay * bx;
    }
  }
  for (let f = 0; f < nTri; f++) {
    T[f * 3] = canonOf[idxArr[f * 3]]; T[f * 3 + 1] = canonOf[idxArr[f * 3 + 1]]; T[f * 3 + 2] = canonOf[idxArr[f * 3 + 2]];
  }
  faceNormals();

  /* 2) edge map → dihedral classification (≤ threshold = smooth, > threshold = sharp/feature) */
  function ekey(a, b) { return a < b ? a * 100003 + b : b * 100003 + a; }
  const edgeMap = new Map();
  for (let f = 0; f < nTri; f++) {
    for (let k = 0; k < 3; k++) {
      const a = T[f * 3 + k], b = T[f * 3 + (k + 1) % 3];
      if (a === b) continue;
      const key = ekey(a, b);
      let e = edgeMap.get(key);
      if (!e) { e = { a: a, b: b, f: [f] }; edgeMap.set(key, e); } else if (e.f.length < 4) e.f.push(f);
    }
  }
  const sharpEdgeKey = new Set();
  const sharpCount = new Uint16Array(nC), boundaryCount = new Uint16Array(nC);
  const nbr = new Array(nC); for (let c = 0; c < nC; c++) nbr[c] = [];
  const edgeLen = new Float32Array(nC), edgeCnt = new Uint16Array(nC);
  const thr = (opt.angleThresholdDeg === undefined ? SMOOTH.angleThresholdDeg : opt.angleThresholdDeg) * DEG;
  const cosT = Math.cos(thr);
  let sharpN = 0, smoothN = 0;
  edgeMap.forEach(function (e) {
    const dx = CP[e.a * 3] - CP[e.b * 3], dy = CP[e.a * 3 + 1] - CP[e.b * 3 + 1], dz = CP[e.a * 3 + 2] - CP[e.b * 3 + 2];
    const len = Math.hypot(dx, dy, dz);
    edgeLen[e.a] += len; edgeCnt[e.a]++; edgeLen[e.b] += len; edgeCnt[e.b]++;
    nbr[e.a].push(e.b); nbr[e.b].push(e.a);
    const key = ekey(e.a, e.b);
    if (e.f.length !== 2) { /* boundary or non-manifold → feature edge, pinned */
      if (e.f.length === 1) { boundaryCount[e.a]++; boundaryCount[e.b]++; }
      else { sharpCount[e.a]++; sharpCount[e.b]++; }
      sharpEdgeKey.add(key); sharpN++; return;
    }
    const f1 = e.f[0], f2 = e.f[1];
    const l1 = Math.hypot(FN[f1 * 3], FN[f1 * 3 + 1], FN[f1 * 3 + 2]) || 1;
    const l2 = Math.hypot(FN[f2 * 3], FN[f2 * 3 + 1], FN[f2 * 3 + 2]) || 1;
    const dot = (FN[f1 * 3] * FN[f2 * 3] + FN[f1 * 3 + 1] * FN[f2 * 3 + 1] + FN[f1 * 3 + 2] * FN[f2 * 3 + 2]) / (l1 * l2);
    if (dot < cosT) { sharpCount[e.a]++; sharpCount[e.b]++; sharpEdgeKey.add(key); sharpN++; }
    else smoothN++;
  });
  for (let c = 0; c < nC; c++) {
    const a = nbr[c]; if (a.length > 1) { nbr[c] = Array.from(new Set(a)); }
    if (edgeCnt[c]) edgeLen[c] /= edgeCnt[c];
  }

  /* 3) Taubin (λ/μ) or Laplacian smoothing — smooth-region interior vertices only */
  const preserveSharp = opt.preserveSharp !== false;
  const movable = new Uint8Array(nC);
  let movableN = 0;
  for (let c = 0; c < nC; c++) {
    const locked = boundaryCount[c] > 0 || (preserveSharp && sharpCount[c] > 0);
    if (!locked && nbr[c].length >= 2) { movable[c] = 1; movableN++; }
  }
  const passes = opt.passes === undefined ? SMOOTH.passes : opt.passes;
  const method = opt.method || 'taubin';
  const lambda = opt.lambda === undefined ? 0.5 : opt.lambda;
  const mu = opt.mu === undefined ? -0.53 : opt.mu;
  const maxStepK = opt.maxStep === undefined ? 0.32 : opt.maxStep;
  const Q = new Float32Array(CP);
  function smoothStep(factor) {
    const tmp = new Float32Array(Q);
    for (let c = 0; c < nC; c++) {
      if (!movable[c]) continue;
      const nb = nbr[c]; if (!nb.length) continue;
      let ax = 0, ay = 0, az = 0;
      for (let k = 0; k < nb.length; k++) { const o = nb[k]; ax += Q[o * 3]; ay += Q[o * 3 + 1]; az += Q[o * 3 + 2]; }
      const inv = 1 / nb.length;
      let dx = (ax * inv - Q[c * 3]) * factor, dy = (ay * inv - Q[c * 3 + 1]) * factor, dz = (az * inv - Q[c * 3 + 2]) * factor;
      const dl = Math.hypot(dx, dy, dz);
      const ms = edgeLen[c] * maxStepK;
      if (dl > ms && dl > 1e-9) { const s = ms / dl; dx *= s; dy *= s; dz *= s; }
      tmp[c * 3] = Q[c * 3] + dx; tmp[c * 3 + 1] = Q[c * 3 + 1] + dy; tmp[c * 3 + 2] = Q[c * 3 + 2] + dz;
    }
    Q.set(tmp);
  }
  let movedN = 0;
  if (SMOOTH.enabled && movableN > 0) {
    for (let p = 0; p < passes; p++) {
      smoothStep(lambda);
      if (method === 'taubin') smoothStep(mu);
    }
    for (let c = 0; c < nC; c++) {
      if (!movable[c]) continue;
      const dx = Q[c * 3] - CP[c * 3], dy = Q[c * 3 + 1] - CP[c * 3 + 1], dz = Q[c * 3 + 2] - CP[c * 3 + 2];
      if (dx * dx + dy * dy + dz * dz < 1e-14) continue;
      movedN++;
      const l = canonVerts[c];
      for (let j = 0; j < l.length; j++) {
        const v = l[j];
        P[v * 3] += dx; P[v * 3 + 1] += dy; P[v * 3 + 2] += dz;
      }
      CP[c * 3] = Q[c * 3]; CP[c * 3 + 1] = Q[c * 3 + 1]; CP[c * 3 + 2] = Q[c * 3 + 2];
    }
    faceNormals();
  }

  /* 4) crease-aware normals — smoothing fans around each vertex are split across sharp edges */
  const inc = new Array(nC); for (let c = 0; c < nC; c++) inc[c] = [];
  for (let f = 0; f < nTri; f++) {
    const a = T[f * 3], b = T[f * 3 + 1], c = T[f * 3 + 2];
    if (a !== b && b !== c && a !== c) { inc[a].push(f); inc[b].push(f); inc[c].push(f); }
  }
  const faceComp = new Array(nC);
  const compNormals = new Array(nC);
  for (let c = 0; c < nC; c++) {
    const fl = inc[c];
    compNormals[c] = [];
    if (!fl.length) { faceComp[c] = null; continue; }
    const local = new Map(); for (let i = 0; i < fl.length; i++) local.set(fl[i], i);
    const parent = new Int32Array(fl.length); for (let i = 0; i < fl.length; i++) parent[i] = i;
    const find = function (x) { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
    for (let i = 0; i < fl.length; i++) {
      const f = fl[i];
      for (let k = 0; k < 3; k++) {
        if (T[f * 3 + k] !== c) continue;
        const o1 = T[f * 3 + ((k + 1) % 3)], o2 = T[f * 3 + ((k + 2) % 3)];
        for (let q = 0; q < 2; q++) {
          const o = q === 0 ? o1 : o2;
          if (o === c) continue;
          const key = ekey(c, o);
          if (sharpEdgeKey.has(key)) continue;          /* crease stops the smoothing fan */
          const e = edgeMap.get(key);
          if (!e) continue;
          for (let m = 0; m < e.f.length; m++) {
            const j = local.get(e.f[m]);
            if (j !== undefined && j !== i) {
              let ra = find(i), rb = find(j);
              if (ra !== rb) parent[rb] = ra;
            }
          }
        }
      }
    }
    const roots = new Map();
    const map = new Map();
    for (let i = 0; i < fl.length; i++) {
      const r = find(i);
      let ci = roots.get(r);
      if (ci === undefined) { ci = compNormals[c].length; roots.set(r, ci); compNormals[c].push([0, 0, 0]); }
      map.set(fl[i], ci);
      const f = fl[i];
      const n = compNormals[c][ci];
      n[0] += FN[f * 3]; n[1] += FN[f * 3 + 1]; n[2] += FN[f * 3 + 2];
    }
    for (let i = 0; i < compNormals[c].length; i++) {
      const n = compNormals[c][i];
      let l = Math.hypot(n[0], n[1], n[2]);
      if (l < 1e-9) { n[0] = 0; n[1] = 1; n[2] = 0; } else { n[0] /= l; n[1] /= l; n[2] /= l; }
    }
    faceComp[c] = map;
  }

  /* 5) rebuild buffers: duplicate only vertices that sit on a crease between smoothing fans */
  const newIndex = new Uint32Array(nTri * 3);
  const keyMap = new Map();
  const srcV = [], srcC = [], srcCi = [];
  for (let f = 0; f < nTri; f++) {
    for (let k = 0; k < 3; k++) {
      const v = idxArr[f * 3 + k]; const c = canonOf[v];
      const m = faceComp[c];
      const ci = m ? (m.get(f) || 0) : 0;
      const key = v * 4096 + ci;
      let nv = keyMap.get(key);
      if (nv === undefined) { nv = srcV.length; keyMap.set(key, nv); srcV.push(v); srcC.push(c); srcCi.push(ci); }
      newIndex[f * 3 + k] = nv;
    }
  }
  const nNew = srcV.length;
  const posNew = new Float32Array(nNew * 3), nrmNew = new Float32Array(nNew * 3);
  const uvOld = geo.attributes.uv;
  const uvNew = uvOld ? new Float32Array(nNew * 2) : null;
  const others = [];
  for (const name in geo.attributes) {
    if (name === 'position' || name === 'normal' || name === 'uv') continue;
    const a = geo.attributes[name];
    others.push({ name: name, itemSize: a.itemSize, arr: new Float32Array(nNew * a.itemSize), old: a });
  }
  for (let i = 0; i < nNew; i++) {
    const v = srcV[i];
    posNew[i * 3] = P[v * 3]; posNew[i * 3 + 1] = P[v * 3 + 1]; posNew[i * 3 + 2] = P[v * 3 + 2];
    const cn = compNormals[srcC[i]][srcCi[i]] || [0, 1, 0];
    nrmNew[i * 3] = cn[0]; nrmNew[i * 3 + 1] = cn[1]; nrmNew[i * 3 + 2] = cn[2];
    if (uvNew) { uvNew[i * 2] = uvOld.getX(v); uvNew[i * 2 + 1] = uvOld.getY(v); }
    for (let q = 0; q < others.length; q++) {
      const o = others[q];
      for (let w = 0; w < o.itemSize; w++) o.arr[i * o.itemSize + w] = o.old.array[v * o.itemSize + w];
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(posNew, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrmNew, 3));
  if (uvNew) geo.setAttribute('uv', new THREE.BufferAttribute(uvNew, 2));
  const use32 = nNew > 65535;
  geo.setIndex(new THREE.BufferAttribute(use32 ? newIndex : new Uint16Array(newIndex), 1));
  geo.computeBoundingSphere(); geo.computeBoundingBox();

  const splitN = Math.max(0, nNew - nV);
  SMOOTH.calls.push({
    tag: tag, verts: nV, newVerts: nNew, tris: nTri, moved: movedN, split: splitN,
    sharpEdges: sharpN, smoothEdges: smoothN, movable: movableN,
    ms: Math.round((((window.performance && performance.now) ? performance.now() : 0) - t0) * 100) / 100
  });
  SMOOTH.movedVerts += movedN; SMOOTH.splitVerts += splitN; SMOOTH.sharpEdges += sharpN; SMOOTH.smoothEdges += smoothN; SMOOTH.totalTris += nTri;
  return geo;
}

/* convenience wrapper used by the class builders */
function G_smooth(geo, opt) {
  return smoothCurvedGeometry(geo, opt || {});
}
function smoothSummary() {
  const byTag = {};
  for (let i = 0; i < SMOOTH.calls.length; i++) {
    const c = SMOOTH.calls[i];
    const e = byTag[c.tag] || (byTag[c.tag] = { calls: 0, verts: 0, moved: 0, split: 0, tris: 0, sharpEdges: 0 });
    e.calls++; e.verts += c.newVerts; e.moved += c.moved; e.split += c.split; e.tris += c.tris; e.sharpEdges += c.sharpEdges;
  }
  return { enabled: SMOOTH.enabled, angleThresholdDeg: SMOOTH.angleThresholdDeg, passes: SMOOTH.passes, calls: SMOOTH.calls.length, movedVerts: SMOOTH.movedVerts, splitVerts: SMOOTH.splitVerts, sharpEdges: SMOOTH.sharpEdges, smoothEdges: SMOOTH.smoothEdges, totalTris: SMOOTH.totalTris, byTag: byTag };
}

/* ══════════ 30_character.js ══════════ */

/* 다크초코 3D 엔진 v4 — shared character system: class registry, 23-joint rig + 5 sockets (per class), sculpt helpers, dispatcher, assembler */
'use strict';

const CHAR = {};

CHAR.CLASSES = {
  warrior: { key: 'warrior', kr: '전사', en: 'WARRIOR', root: 'DarkChoco_v4_Warrior', tag: '대검 · 카이트 실드 · 판금', tagEn: 'GREATSWORD · KITE SHIELD · PLATE' },
  archer: { key: 'archer', kr: '궁수', en: 'ARCHER', root: 'DarkChoco_v4_Archer', tag: '가죽 · 망토 · 활 · 화살통', tagEn: 'LEATHER · CLOAK · BOW · QUIVER' },
  mage: { key: 'mage', kr: '마법사', en: 'MAGE', root: 'DarkChoco_v4_Mage', tag: '로브 · 후드 · 스태프 · 오브', tagEn: 'ROBE · HOOD · STAFF · ORB' },
  assassin: { key: 'assassin', kr: '암살자', en: 'ASSASSIN', root: 'DarkChoco_v4_Assassin', tag: '경갑 · 두건 · 쌍단검', tagEn: 'LIGHT ARMOR · HOOD · TWIN DAGGERS' }
};
CHAR.CLASS_ORDER = ['warrior', 'archer', 'mage', 'assassin'];

/* ─────────── shared 23-joint skeleton (identical for all 4 classes → animation retargeting) ─────────── */
CHAR.JOINTS = [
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
  ['R_Thigh', 'Pelvis', [-0.105, -0.015, 0], null],
  ['R_Shin', 'R_Thigh', [0, -0.44, 0], null],
  ['R_Foot', 'R_Shin', [0, -0.385, 0], null],
  ['Cape_0', 'Chest', [0, 0.27, -0.165], [0.035, 0, 0]],
  ['Cape_1', 'Cape_0', [0, -0.34, 0], [0.02, 0, 0]],
  ['Cape_2', 'Cape_1', [0, -0.34, 0], [0, 0, 0]]
];

/* ─────────── 5 sockets per class (same socket NAMES → shared rig contract) ─────────── */
CHAR.SOCKETS_BY_CLASS = {
  warrior: [
    { name: 'HelmetSocket', kr: '투구 소켓', joint: 'Head', pos: [0, 0.135, 0.004] },
    { name: 'L_PauldronSocket', kr: '좌 폴드론 소켓', joint: 'L_Shoulder', pos: [0.09, 0, -0.003] },
    { name: 'R_PauldronSocket', kr: '우 폴드론 소켓', joint: 'R_Shoulder', pos: [-0.09, 0, -0.003] },
    { name: 'R_SwordSocket', kr: '대검 소켓', joint: 'R_Hand', pos: [0.024, -0.072, 0.012], worldQuat: 'sword' },
    { name: 'L_ShieldSocket', kr: '카이트 쉴드 소켓', joint: 'L_Hand', pos: [0.072, 0.022, 0.03], worldQuat: 'shield' }
  ],
  archer: [
    { name: 'HelmetSocket', kr: '후드 소켓', joint: 'Head', pos: [0, 0.135, 0.004] },
    { name: 'L_PauldronSocket', kr: '좌 견갑 소켓', joint: 'L_Shoulder', pos: [0.09, 0, -0.003] },
    { name: 'R_PauldronSocket', kr: '우 견갑 소켓', joint: 'R_Shoulder', pos: [-0.09, 0, -0.003] },
    { name: 'R_SwordSocket', kr: '화살 소켓', joint: 'R_Hand', pos: [0.010, -0.066, 0.022], worldQuat: 'arrow' },
    { name: 'L_ShieldSocket', kr: '활 소켓', joint: 'L_Hand', pos: [0.058, -0.010, 0.022], worldQuat: 'bow' }
  ],
  mage: [
    { name: 'HelmetSocket', kr: '후드 소켓', joint: 'Head', pos: [0, 0.135, 0.004] },
    { name: 'L_PauldronSocket', kr: '좌 망토 견장 소켓', joint: 'L_Shoulder', pos: [0.09, 0, -0.003] },
    { name: 'R_PauldronSocket', kr: '우 망토 견장 소켓', joint: 'R_Shoulder', pos: [-0.09, 0, -0.003] },
    { name: 'R_SwordSocket', kr: '스태프 소켓', joint: 'R_Hand', pos: [0.020, -0.072, 0.016], worldQuat: 'staff' },
    { name: 'L_ShieldSocket', kr: '오브 소켓', joint: 'L_Hand', pos: [0.022, -0.118, 0.036], worldQuat: 'orb' }
  ],
  assassin: [
    { name: 'HelmetSocket', kr: '두건 소켓', joint: 'Head', pos: [0, 0.135, 0.004] },
    { name: 'L_PauldronSocket', kr: '좌 어깨보호대 소켓', joint: 'L_Shoulder', pos: [0.09, 0, -0.003] },
    { name: 'R_PauldronSocket', kr: '우 어깨보호대 소켓', joint: 'R_Shoulder', pos: [-0.09, 0, -0.003] },
    { name: 'R_SwordSocket', kr: '우 단검 소켓', joint: 'R_Hand', pos: [0.024, -0.072, 0.012], worldQuat: 'daggerR' },
    { name: 'L_ShieldSocket', kr: '좌 단검 소켓', joint: 'L_Hand', pos: [0.072, 0.022, 0.03], worldQuat: 'daggerL' }
  ]
};
CHAR.SOCKETS = CHAR.SOCKETS_BY_CLASS.warrior;

/* socket world orientation at rest, by kind */
CHAR.worldQuatFor = function (kind) {
  const E = function (x, y, z) { return new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ')); };
  const aim = function (d, roll) { // local +Y points along -d (blade points along d when d = blade dir)
    const v = new THREE.Vector3(d[0], d[1], d[2]).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().negate());
    if (roll) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), roll));
    return q;
  };
  if (kind === 'sword') return aim([0.46, -0.80, 0.38], 0.62);
  if (kind === 'shield') return E(0.02, 0.34, -0.05);
  if (kind === 'bow') return E(0.10, 0.30, 0.16);        // limbs ±Y (vertical), belly +Z
  if (kind === 'arrow') return E(0.06, -0.10, 0.02);      // fletching → head along +Z
  if (kind === 'staff') return E(0.04, 0.0, 0.055);       // staff +Y up, slight outward lean
  if (kind === 'orb') return E(0, 0, 0);
  if (kind === 'daggerR') return aim([0.26, -0.88, 0.40], 0.55);
  if (kind === 'daggerL') return aim([-0.26, -0.88, 0.40], -0.55);
  return new THREE.Quaternion();
};

CHAR.buildRig = function (cls) {
  cls = cls || 'warrior';
  const C = CHAR.CLASSES[cls] || CHAR.CLASSES.warrior;
  const sockDefs = CHAR.SOCKETS_BY_CLASS[cls] || CHAR.SOCKETS_BY_CLASS.warrior;
  const nodes = {};
  const restEuler = {};
  const root = new THREE.Group();
  root.name = C.root;
  for (let i = 0; i < CHAR.JOINTS.length; i++) {
    const d = CHAR.JOINTS[i];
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
  for (let i = 0; i < CHAR.JOINTS.length; i++) {
    const v = new THREE.Vector3();
    nodes[CHAR.JOINTS[i][0]].getWorldPosition(v);
    JW[CHAR.JOINTS[i][0]] = v;
  }
  for (let i = 0; i < sockDefs.length; i++) {
    const s = sockDefs[i];
    const o = new THREE.Object3D();
    o.name = 'SOCKET_' + s.name;
    o.userData.isSocket = true;
    o.userData.kr = s.kr;
    o.position.set(s.pos[0], s.pos[1], s.pos[2]);
    if (s.worldQuat) {
      const pw = new THREE.Quaternion();
      nodes[s.joint].getWorldQuaternion(pw);
      const target = CHAR.worldQuatFor(s.worldQuat, cls);
      o.quaternion.copy(pw.invert()).multiply(target);
    } else if (s.rot) {
      o.rotation.set(s.rot[0], s.rot[1], s.rot[2]);
    }
    nodes[s.joint].add(o);
    nodes['SOCKET_' + s.name] = o;
    nodes[s.name] = o;
  }
  root.updateMatrixWorld(true);
  for (let i = 0; i < sockDefs.length; i++) {
    const n = 'SOCKET_' + sockDefs[i].name;
    const v = new THREE.Vector3();
    nodes[n].getWorldPosition(v);
    JW[n] = v;
    JW[sockDefs[i].name] = v;
  }
  return { root: root, nodes: nodes, JW: JW, restEuler: restEuler, cls: cls, sockets: sockDefs };
};


/* single-surface cloth sheet with optional quad skip (tears / holes) */
function G_sheet(fn, nu, nv, opt) {
  opt = opt || {};
  nu = Math.max(2, Math.round(nu * GEO_Q.patch)); nv = Math.max(2, Math.round(nv * GEO_Q.patch));
  const pos = [], uv = [], idx = [];
  const uT = opt.uTile || 1, vT = opt.vTile || 1;
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const p = fn(i / nu, j / nv);
      pos.push(p[0], p[1], p[2]);
      uv.push((i / nu) * uT, (j / nv) * vT);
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

/* thick curved band wrapped around Y axis. angle a: 0 = front(+Z), +a → +X */
function G_band(o) {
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
    thick: o.thick === undefined ? 0.012 : o.thick,
    uTile: o.uTile || 1, vTile: o.vTile || 1,
    uOff: o.uOff || 0, vOff: o.vOff || 0,
    flip: o.flip === undefined ? true : o.flip
  });
}

/* sweep along Z with superellipse XY sections: {z, y(center), rx, ry, x?, n?} */
function G_loftZ(secs, seg, opt) {
  opt = opt || {};
  seg = Math.max(5, Math.round((seg || 16) * GEO_Q.seg));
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
  // caps as separate vertices (flat normals ±Z)
  const capRanges = [];
  function addCap(j, nz) {
    const S = secs[j];
    const base = pos.length / 3;
    const n = S.n || 2.4, e = 2 / n;
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const ex = Math.sign(ca) * Math.pow(Math.abs(ca), e);
      const ey = Math.sign(sa) * Math.pow(Math.abs(sa), e);
      pos.push((S.x || 0) + ex * (S.rx + 0.001), S.y + ey * (S.ry + 0.001), S.z + nz * 0.0015);
      uv.push((i / seg) * uT, 0.5);
    }
    const c = pos.length / 3;
    pos.push(S.x || 0, S.y, S.z + nz * 0.003);
    uv.push(0.5 * uT, 0.5);
    for (let i = 0; i < seg; i++) {
      if (nz > 0) idx.push(base + i, base + i + 1, c); else idx.push(base + i, c, base + i + 1);
    }
    capRanges.push([base, pos.length / 3, nz]);
  }
  if (opt.capStart) addCap(0, -1);
  if (opt.capEnd) addCap(nS - 1, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nrm = g.attributes.normal;
  for (let j = 0; j < nS; j++) { const a = j * st, b = j * st + seg; nrm.setXYZ(b, nrm.getX(a), nrm.getY(a), nrm.getZ(a)); }
  for (let k = 0; k < capRanges.length; k++) {
    const r = capRanges[k];
    for (let v = r[0]; v < r[1]; v++) nrm.setXYZ(v, 0, 0, r[2]);
  }
  nrm.needsUpdate = true;
  return g;
}

function roundRectPath(p, x, y, w, h, r, move) {
  const fn = move ? 'moveTo' : 'lineTo';
  p[fn](x + r, y);
  p.lineTo(x + w - r, y); p.quadraticCurveTo(x + w, y, x + w, y + r);
  p.lineTo(x + w, y + h - r); p.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  p.lineTo(x + r, y + h); p.quadraticCurveTo(x, y + h, x, y + h - r);
  p.lineTo(x, y + r); p.quadraticCurveTo(x, y, x + r, y);
  return p;
}

/* rounded box via extrude, centered in z, origin at center */
function G_roundBox(w, h, depth, r, opt) {
  opt = opt || {};
  const shape = new THREE.Shape();
  roundRectPath(shape, -w / 2, -h / 2, w, h, Math.min(r, w / 2 - 0.001, h / 2 - 0.001), true);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth, steps: 1, curveSegments: Math.max(2, Math.round(6 * GEO_Q.seg)),
    bevelEnabled: true, bevelThickness: opt.bevel === undefined ? 0.006 : opt.bevel,
    bevelSize: opt.bevel === undefined ? 0.006 : opt.bevel, bevelSegments: GEO_Q.lod ? 1 : 2
  });
  g.translate(0, 0, -depth / 2);
  const tile = opt.tile || 5;
  const p = g.attributes.position, uv = g.attributes.uv;
  if (uv) for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * tile + 0.2, p.getY(i) * tile + 0.1);
  return g;
}

/* brass buckle frame (rounded rect ring) */
function G_frame(w, h, bar, depth, r, opt) {
  opt = opt || {};
  const rr = r === undefined ? 0.012 : r;
  const shape = new THREE.Shape();
  roundRectPath(shape, -w / 2, -h / 2, w, h, rr, true);
  const hole = new THREE.Path();
  roundRectPath(hole, -w / 2 + bar, -h / 2 + bar, w - 2 * bar, h - 2 * bar, Math.max(0.003, rr - bar * 0.7), true);
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth, steps: 1, curveSegments: Math.max(2, Math.round(6 * GEO_Q.seg)), bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: GEO_Q.lod ? 1 : 2
  });
  g.translate(0, 0, -depth / 2);
  const tile = opt.tile || 9;
  const p = g.attributes.position, uv = g.attributes.uv;
  if (uv) for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * tile, p.getY(i) * tile);
  return g;
}

/* points along an ellipse arc (x = sin a * rx, z = cos a * rz) for rim tubes */
function bandRimPts(a0, a1, yFn, rxFn, rzFn, n, cx, cz) {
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
function ellipsePts(cx, cy, cz, rx, rz, n, a0, a1) {
  const pts = [];
  a0 = a0 || 0; a1 = a1 === undefined ? TAU : a1;
  for (let i = 0; i < n; i++) {
    const a = lerp(a0, a1, i / n);
    pts.push([cx + Math.sin(a) * rx, cy, cz + Math.cos(a) * rz]);
  }
  return pts;
}

/* loft rings → surface point helper */
function interpRing(rings, y) {
  if (y <= rings[0].y) return rings[0];
  for (let j = 1; j < rings.length; j++) {
    if (y <= rings[j].y) {
      const a = rings[j - 1], b = rings[j];
      const t = (y - a.y) / (b.y - a.y);
      return {
        y: y, x: lerp(a.x || 0, b.x || 0, t), z: lerp(a.z || 0, b.z || 0, t),
        rx: lerp(a.rx, b.rx, t), rz: lerp(a.rz, b.rz, t),
        n: lerp(a.n || 2, b.n || 2, t), keel: lerp(a.keel || 0, b.keel || 0, t)
      };
    }
  }
  return rings[rings.length - 1];
}
function loftPoint(rings, y, a, out) {
  const R = interpRing(rings, y);
  const e = 2 / (R.n || 2);
  const ca = Math.cos(a), sa = Math.sin(a);
  const ex = Math.sign(ca) * Math.pow(Math.abs(ca), e);
  const ez = Math.sign(sa) * Math.pow(Math.abs(sa), e);
  let x = (R.x || 0) + ex * R.rx;
  let z = (R.z || 0) + ez * R.rz + ((R.keel && sa > 0) ? R.keel * Math.pow(sa, 10) : 0);
  if (out) {
    const nx = ex / Math.max(R.rx, 1e-4), nz = ez / Math.max(R.rz, 1e-4);
    const l = Math.hypot(nx, nz) || 1;
    x += nx / l * out; z += nz / l * out;
  }
  return [x, y, z];
}

/* ═══════════════════════════════════════════════════════════════
   BUILD ALL PARTS — dispatcher to per-class builder
   ═══════════════════════════════════════════════════════════════ */
CHAR.buildParts = function (rig, cls) {
  cls = cls || (rig && rig.cls) || 'warrior';
  const parts = [];
  const JW = rig.JW;
  function add(nodeName, mat, geo, partName) {
    parts.push({ node: nodeName, mat: mat, geo: geo, name: partName || mat });
    return geo;
  }
  function addW(nodeName, mat, geo, partName) {
    const w = JW[nodeName];
    if (w) geo.translate(-w.x, -w.y, -w.z);
    return add(nodeName, mat, geo, partName);
  }
  const fn = CHAR['build_' + cls];
  if (!fn) throw new Error('unknown class ' + cls);
  fn(rig, add, addW, parts);
  CHAR.parts = parts;
  return parts;
};

/* ═══════════════════════════════════════════════════════════════
   FINALIZE: merge geometries → body parts baked into ONE SkinnedMesh per material
   (v5.0 — rigid 1-bone skinning; the Cape chain is smooth-blended across its 3 bones).
   Socket gear (helmet / pauldrons / weapons / shield) stays rigid on its socket node so it remains swappable at runtime. */
CHAR.SKIN_BAKE = true;
function _sstep(a, b, x) { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }
function _skinAttrs(g, boneIdx, nodeName, rig) {
  const n = g.attributes.position.count;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const cm = /^Cape_(\d)$/.exec(nodeName);
  if (cm) {
    const k = +cm[1];
    const A = rig.JW['Cape_' + k], Bn = rig.JW['Cape_' + (k + 1)], Pv = rig.JW['Cape_' + (k - 1)];
    const hasNext = !!Bn, hasPrev = !!Pv;
    const B = Bn || (Pv ? new THREE.Vector3().subVectors(A, Pv).add(A) : new THREE.Vector3(A.x, A.y - 0.34, A.z));
    const ax = B.x - A.x, ay = B.y - A.y, az = B.z - A.z, L2 = ax * ax + ay * ay + az * az || 1;
    const nextI = hasNext ? rig._boneIndex['Cape_' + (k + 1)] : 0, prevI = hasPrev ? rig._boneIndex['Cape_' + (k - 1)] : 0;
    const pos = g.attributes.position;
    for (let i = 0; i < n; i++) {
      const t = ((pos.getX(i) - A.x) * ax + (pos.getY(i) - A.y) * ay + (pos.getZ(i) - A.z) * az) / L2;
      const wn = hasNext ? _sstep(0.5, 1.0, t) * 0.5 : 0;
      const wp = hasPrev ? (1 - _sstep(0.0, 0.5, t)) * 0.5 : 0;
      si[i * 4] = boneIdx; si[i * 4 + 1] = nextI; si[i * 4 + 2] = prevI;
      sw[i * 4] = 1 - wn - wp; sw[i * 4 + 1] = wn; sw[i * 4 + 2] = wp;
    }
  } else {
    for (let i = 0; i < n; i++) { si[i * 4] = boneIdx; sw[i * 4] = 1; }
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
}

CHAR.assemble = function (rig, parts, materials) {
  const groups = {}, skinGeos = {}, skinNames = {}, skinAgg = {};
  const bones = CHAR.JOINTS.map(function (d) { return rig.nodes[d[0]]; });
  rig._boneIndex = {};
  for (let i = 0; i < bones.length; i++) rig._boneIndex[bones[i].name] = i;
  rig.bones = bones;
  rig.root.updateMatrixWorld(true);
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const node = rig.nodes[p.node];
    if (!node) throw new Error('missing node ' + p.node);
    if (CHAR.SKIN_BAKE && node.isBone && p.geo && p.geo.attributes.position && p.geo.attributes.position.count) {
      const g = p.geo.clone();
      if (!g.attributes.normal) g.computeVertexNormals();
      g.applyMatrix4(node.matrixWorld);
      _skinAttrs(g, rig._boneIndex[p.node], p.node, rig);
      (skinGeos[p.mat] = skinGeos[p.mat] || []).push(g);
      (skinNames[p.mat] = skinNames[p.mat] || []).push(p.name);
      const k2 = p.node + '|' + p.mat;
      const e = skinAgg[k2] || (skinAgg[k2] = { node: p.node, mat: p.mat, names: [], tris: 0 });
      e.names.push(p.name);
      e.tris += geoStats(g).tris;
      continue;
    }
    const k = p.node + '|' + p.mat;
    if (!groups[k]) groups[k] = { node: p.node, mat: p.mat, geos: [], names: [] };
    groups[k].geos.push(p.geo);
    groups[k].names.push(p.name);
  }
  const stats = { tris: 0, verts: 0, meshes: 0, partGeoms: parts.length, skinned: 0, byMat: {}, byNode: {} };
  CHAR.meshList = [];
  /* ---- skinned bodies: 1 draw call per material ---- */
  const skMats = Object.keys(skinGeos);
  if (skMats.length) {
    const skeleton = new THREE.Skeleton(bones);
    for (let i = 0; i < skMats.length; i++) {
      const mk = skMats[i];
      const mat = materials[mk];
      if (!mat) throw new Error('missing material ' + mk);
      const geo = mergeGeos(skinGeos[mk]);
      const st = geoStats(geo);
      if (st.tris === 0) continue;
      geo.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array(geo.attributes.uv.array), 2));
      geo.computeBoundingSphere();
      geo.boundingSphere.radius += 0.55;      /* animated pose can leave the bind-pose sphere */
      const sm = new THREE.SkinnedMesh(geo, mat);
      sm.name = 'S_' + mk;
      sm.userData.parts = skinNames[mk];
      sm.castShadow = true; sm.receiveShadow = true;
      rig.root.add(sm);
      sm.bind(skeleton);
      stats.tris += st.tris; stats.verts += st.verts; stats.meshes++; stats.skinned++;
      stats.byMat[mk] = (stats.byMat[mk] || 0) + st.tris;
    }
    const ak = Object.keys(skinAgg);
    for (let i = 0; i < ak.length; i++) {
      const e = skinAgg[ak[i]];
      stats.byNode[e.node] = (stats.byNode[e.node] || 0) + e.tris;
      CHAR.meshList.push({ name: 'M_' + e.node + '_' + e.mat, node: e.node, mat: e.mat, tris: e.tris, parts: e.names.slice() });
    }
    rig.skeleton = skeleton;
  }
  /* ---- rigid groups (sockets — always rigid so gear can be swapped) ---- */
  const keys = Object.keys(groups);
  for (let i = 0; i < keys.length; i++) {
    const G = groups[keys[i]];
    const node = rig.nodes[G.node];
    if (!node) throw new Error('missing node ' + G.node);
    let geo;
    if (G.geos.length === 1) {
      geo = G.geos[0];
      if (!geo.attributes.normal) geo.computeVertexNormals();
      if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
      if (!geo.index) {
        const n = geo.attributes.position.count;
        const idx = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
        for (let q = 0; q < n; q++) idx[q] = q;
        geo.setIndex(new THREE.BufferAttribute(idx, 1));
      }
      if (geo.attributes.normal) geo.normalizeNormals();
    } else {
      geo = mergeGeos(G.geos);
    }
    const st = geoStats(geo);
    if (st.tris === 0) continue;
    // uv2 for aoMap
    geo.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array(geo.attributes.uv.array), 2));
    const mat = materials[G.mat];
    if (!mat) throw new Error('missing material ' + G.mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'M_' + G.node + '_' + G.mat;
    mesh.userData.parts = G.names;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    node.add(mesh);
    stats.tris += st.tris; stats.verts += st.verts; stats.meshes++;
    stats.byMat[G.mat] = (stats.byMat[G.mat] || 0) + st.tris;
    stats.byNode[G.node] = (stats.byNode[G.node] || 0) + st.tris;
    CHAR.meshList.push({ name: mesh.name, node: G.node, mat: G.mat, tris: st.tris, parts: G.names.slice() });
  }
  CHAR.stats = stats;
  return stats;
};

/* ══════════ 36_face.js ══════════ */
/* 다크초코 3D 엔진 v4 — shared sculpted face (v4.1 refine): almond eyes with layered lids,
   shorter sculpted nose with nostril wings, stern brows, volumetric beard (feathered thick-patch + strand tufts) */
'use strict';

/* spherical cap pointing +Z (for iris / pupil that hug the eyeball surface without z-fight) */
function G_capZ(r, ws, hs, thetaLen) {
  const g = new THREE.SphereGeometry(r, ws, hs, 0, TAU, 0, thetaLen);
  g.rotateX(Math.PI / 2); // +Y pole → +Z
  return g;
}

CHAR.buildFace = function (addW, opt) {
  opt = opt || {};
  const skinMat = opt.skin || 'skin';
  const hairMat = opt.hairMat || 'hair';
  const browMat = opt.browMat || hairMat;
  const irisMat = opt.irisMat || 'iris';
  const beard = opt.beard || 'none';       // none | stubble | full | long
  const eyeShadow = opt.eyeShadow || false; // darkened eye sockets (assassin / hood)

  /* ── skull / face volume ── */
  addW('Head', skinMat, G_smooth(G_loft([
    { y: 1.648, rx: 0.036, rz: 0.044, z: 0.034, n: 2.2 },
    { y: 1.672, rx: 0.055, rz: 0.066, z: 0.027, n: 2.3 },
    { y: 1.700, rx: 0.068, rz: 0.082, z: 0.022, n: 2.4 },
    { y: 1.730, rx: 0.076, rz: 0.091, z: 0.019, n: 2.5 },
    { y: 1.762, rx: 0.0795, rz: 0.0955, z: 0.016, n: 2.55 },
    { y: 1.795, rx: 0.079, rz: 0.094, z: 0.014, n: 2.6 },
    { y: 1.826, rx: 0.073, rz: 0.089, z: 0.012, n: 2.4 },
    { y: 1.852, rx: 0.054, rz: 0.070, z: 0.010, n: 2.2 }
  ], 26, { uTile: 2, vTile: 2, capTop: true }), { tag: 'face' }), '머리 · 얼굴');

  /* ── cheekbones (subtle widening under the eyes) ── */
  [-1, 1].forEach(function (sgn) {
    const ck = G_sphere(0.020, 10, 8);
    ck.scale(0.92, 0.70, 0.55);
    ck.translate(sgn * 0.047, 1.752, 0.083);
    addW('Head', skinMat, ck, '광대뼈');
  });

  /* ── nose: shorter bridge, defined tip, nostril wings ── */
  addW('Head', skinMat, G_loft([
    { y: 1.7385, rx: 0.0100, rz: 0.0080, z: 0.1055, n: 1.8 },
    { y: 1.7445, rx: 0.0158, rz: 0.0130, z: 0.1075, n: 1.9 },
    { y: 1.7520, rx: 0.0172, rz: 0.0162, z: 0.1080, n: 2.0 },
    { y: 1.7655, rx: 0.0132, rz: 0.0136, z: 0.1060, n: 1.9 },
    { y: 1.7815, rx: 0.0110, rz: 0.0110, z: 0.1032, n: 1.9 },
    { y: 1.7995, rx: 0.0094, rz: 0.0090, z: 0.1016, n: 1.85 }
  ], 14, { uTile: 0.6, vTile: 0.5, capTop: true, capBot: true }), '코 (콧등·콧망울)');
  [-1, 1].forEach(function (sgn) {
    const w = G_sphere(0.0076, 10, 8);
    w.scale(0.95, 0.82, 0.95);
    w.translate(sgn * 0.0122, 1.7468, 0.1052);
    addW('Head', skinMat, w, '콧방울');
  });

  /* ── glabella + soft supraorbital fullness (skin), hair brows sit in front ── */
  {
    const gl = G_sphere(0.0125, 8, 6); gl.scale(0.90, 0.72, 0.50); gl.translate(0, 1.7980, 0.1052);
    addW('Head', skinMat, gl, '미간');
  }
  [-1, 1].forEach(function (sgn) {
    const so = G_sphere(0.0225, 10, 7); so.scale(1.0, 0.52, 0.42); so.translate(sgn * 0.031, 1.7935, 0.0995);
    addW('Head', skinMat, so, '눈두덩 위 (안와 상연)');
  });

  /* ── eyes: hooded almond — eyeball + concentric iris cap + heavy upper lid (stern glare) ── */
  [-1, 1].forEach(function (sgn) {
    const ex = sgn * 0.0335, ey = 1.7800, ez = 0.0986;
    const eye = G_sphere(0.0102, 16, 12);
    eye.scale(1.0, 0.90, 0.82);
    eye.translate(ex, ey, ez);
    addW('Head', 'eyeWhite', eye, '안구');
    // iris (cap hugging eyeball, gaze slightly toward camera & down = stern focus)
    const iris = G_capZ(0.01042, 16, 7, 0.88);
    iris.scale(1.0, 0.90, 0.82);
    iris.translate(ex - sgn * 0.0004, ey - 0.0006, ez);
    addW('Head', irisMat, iris, '홍채');
    // pupil
    const pup = G_capZ(0.01064, 14, 6, 0.36);
    pup.scale(1.0, 0.90, 0.82);
    pup.translate(ex - sgn * 0.0004, ey - 0.0006, ez);
    addW('Head', 'dark', pup, '동공');
    // catchlight
    const cl = G_sphere(0.00095, 6, 5);
    cl.translate(ex - sgn * 0.0026, ey + 0.0022, 0.1063);
    addW('Head', 'glint', cl, '눈 반사광');
    if (eyeShadow) {
      const sh = G_sphere(0.0158, 10, 8); sh.scale(1.12, 0.78, 0.34); sh.translate(ex, ey, 0.1000);
      addW('Head', 'darkSoft', sh, '눈 그늘');
    }
    // upper eyelid: heavy hooded lid covering the top third of the iris
    addW('Head', skinMat, G_taper([[sgn * 0.0200, 1.7772, 0.1044], [sgn * 0.0262, 1.7858, 0.1086], [sgn * 0.0340, 1.7880, 0.1096], [sgn * 0.0418, 1.7858, 0.1084], [sgn * 0.0476, 1.7780, 0.1036]], function (t) {
      return 0.0036 * (0.68 + 0.46 * Math.sin(t * Math.PI));
    }, { seg: 14, rad: 7, uTile: 0.8, vTile: 0.3, capStart: true, capEnd: true }), '윗눈꺼풀');
    // lower eyelid (thin, tucked)
    addW('Head', skinMat, G_taper([[sgn * 0.0212, 1.7730, 0.1044], [sgn * 0.0276, 1.7708, 0.1074], [sgn * 0.0344, 1.7702, 0.1082], [sgn * 0.0412, 1.7714, 0.1074], [sgn * 0.0472, 1.7748, 0.1038]], function (t) {
      return 0.0022 * (0.68 + 0.40 * Math.sin(t * Math.PI));
    }, { seg: 12, rad: 6, uTile: 0.8, vTile: 0.3, capStart: true, capEnd: true }), '아랫눈꺼풀');
  });

  /* ── eyebrows: thick, low inner end → arched, tapering outer tail (stern) ── */
  [-1, 1].forEach(function (sgn) {
    const pts = [[0.0105, 1.7918, 0.1118], [0.0235, 1.7978, 0.1118], [0.0380, 1.7992, 0.1088], [0.0525, 1.7945, 0.1000], [0.0620, 1.7880, 0.0888]];
    addW('Head', browMat, G_taper(pts.map(function (p) { return [sgn * p[0], p[1], p[2]]; }), function (t) {
      return 0.0085 * Math.pow(1 - t * 0.60, 0.9) * (0.74 + 0.34 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.8));
    }, { seg: 14, rad: 6, uTile: 0.9, vTile: 0.3, capStart: true, capEnd: true }), '눈썹');
  });

  /* ── mouth: thin stern line + lower lip ── */
  addW('Head', 'dark', G_taper([[-0.0170, 1.7168, 0.1036], [-0.0080, 1.7152, 0.1080], [0, 1.7146, 0.1090], [0.0080, 1.7152, 0.1080], [0.0170, 1.7168, 0.1036]], function (t) {
    return 0.0020 * (0.55 + 0.50 * Math.sin(t * Math.PI));
  }, { seg: 10, rad: 5, uTile: 0.5, vTile: 0.2, capStart: true, capEnd: true }), '입술 틈');
  {
    const lip = G_sphere(0.0085, 10, 7); lip.scale(1.9, 0.42, 0.52); lip.translate(0, 1.7102, 0.1058);
    addW('Head', skinMat, lip, '아랫입술');
  }

  /* ── beard variants ── */
  if (beard === 'full' || beard === 'long') {
    const long = beard === 'long';
    const bMat = long ? (opt.beardMat || 'hairWhite') : (opt.beardMat || 'hairGrey');
    const bLen = long ? 0.128 : 0;
    addW('Head', bMat, G_patch(function (u, v) {
      const phi = (u - 0.5) * 2.5;          // -1.25 .. 1.25
      const ap = Math.abs(phi);
      // top edge: lower lip centre, rising over the cheeks to the sideburn
      const yTop = 1.7055 + 0.070 * smooth(0.12, 1.02, ap) - 0.0035 * Math.cos(ap * 6.0);
      // bottom edge: pointed at the chin, sweeping up to the jaw corners
      const yBot = (1.600 - bLen) + (0.118 + bLen * 0.92) * Math.pow(smooth(0.0, 1.18, ap), 1.35) - (long ? 0.020 : 0.014) * Math.exp(-phi * phi * (long ? 13 : 18));
      const y = lerp(yTop, yBot, v);
      // jaw-hugging volume: bulge at mid-length, curl inward toward the tip
      const bulge = Math.sin(Math.min(1, v * 1.15) * Math.PI * 0.62);
      let rz = lerp(0.100, 0.129, bulge) - (long ? 0.042 : 0.034) * smooth(0.52, 1.0, v);
      let rx = lerp(0.079, 0.089, bulge) - (long ? 0.044 : 0.036) * smooth(0.48, 1.0, v);
      if (long) rz += 0.018 * Math.sin(v * Math.PI) * (1 - ap * 0.35);
      const wave = 0.0038 * Math.sin(phi * 10 + v * 4.2) * (0.25 + 0.75 * v);
      return [Math.sin(phi) * (rx + wave * 0.6), y + 0.004 * Math.cos(phi * 9 + 1) * v, 0.014 + Math.cos(phi) * (rz + wave)];
    }, 26, 13, {
      thick: long ? 0.019 : 0.018,
      thickFn: function (u, v) {
        const edge = Math.pow(Math.max(0.0001, Math.sin(Math.min(1, Math.max(0, u)) * Math.PI)), 0.42);
        return (0.32 + 0.68 * edge) * (0.62 + 0.38 * smooth(0, 0.28, v));
      },
      uTile: 1.05, vTile: long ? 1.55 : 1.05, flip: false
    }), long ? '긴 흰 수염' : '수염 (턱·볼)');

    // moustache: full, drooping into the beard
    [-1, 1].forEach(function (sgn) {
      addW('Head', bMat, G_taper([[sgn * 0.0032, 1.7348, 0.1178], [sgn * 0.0138, 1.7305, 0.1170], [sgn * 0.0258, 1.7202, 0.1122], [sgn * 0.0368, 1.7072, 0.1034], [sgn * 0.0425, 1.6958, 0.0946]], function (t) {
        return 0.0080 * (0.60 + 0.55 * Math.sin(Math.min(1, t * 1.08) * Math.PI * 0.92)) * (1 - 0.35 * t * t);
      }, { seg: 14, rad: 7, uTile: 0.34, vTile: 0.42, capStart: true, capEnd: true }), '콧수염');
    });
    // under-lip tuft bridging moustache → beard
    {
      const sp = G_sphere(0.0110, 10, 7); sp.scale(1.05, 0.72, 0.55); sp.translate(0, 1.7078, 0.1122);
      addW('Head', bMat, sp, '입술 아래 턱수염');
    }
    // sideburn link (cheek beard → temple hair)
    [-1, 1].forEach(function (sgn) {
      addW('Head', bMat, G_taper([[sgn * 0.0772, 1.784, 0.030], [sgn * 0.0790, 1.754, 0.041], [sgn * 0.0762, 1.732, 0.051], [sgn * 0.0695, 1.713, 0.058]], function (t) {
        return 0.0102 * (0.72 + 0.28 * Math.sin(t * Math.PI));
      }, { seg: 8, rad: 6, uTile: 0.3, vTile: 0.4, capStart: true, capEnd: true }), '구레나룻');
    });
    if (long) {
      // layered lock tufts for the long beard silhouette
      [[-0.027, 0.030], [0.027, 0.030], [0.0, 0.060]].forEach(function (d) {
        const bx = d[0], ext = d[1];
        addW('Head', bMat, G_taper([[bx, 1.640, 0.102], [bx * 1.14, 1.590, 0.120], [bx * 0.86, 1.535, 0.119], [bx * 0.52, 1.485 - ext, 0.106]], function (t) {
          return (0.020 - 3.4 * Math.abs(bx)) * (0.85 + 0.20 * Math.sin(t * Math.PI)) * Math.pow(1 - t, 0.72);
        }, { seg: 12, rad: 7, uTile: 0.6, vTile: 0.9, capStart: true, capEnd: true }), '수염 결 (긴 층)');
      });
    }
  } else if (beard === 'stubble') {
    // short trimmed beard hugging the jaw
    const stMat = opt.beardMat || 'hairGrey';
    addW('Head', stMat, G_patch(function (u, v) {
      const phi = (u - 0.5) * 2.6, ap = Math.abs(phi);
      const yTop = 1.708 + 0.075 * smooth(0.05, 1.1, ap);
      const yBot = 1.650 + 0.108 * Math.pow(smooth(0.0, 1.2, ap), 1.3);
      const y = lerp(yTop, yBot, v);
      const bulge = Math.sin(v * Math.PI);
      const rx = 0.0790 + 0.0045 * bulge - 0.012 * smooth(0.55, 1, v);
      const rz = 0.0940 + 0.0065 * bulge - 0.014 * smooth(0.55, 1, v);
      return [Math.sin(phi) * rx, y, 0.016 + Math.cos(phi) * rz];
    }, 20, 8, {
      thick: 0.0075,
      thickFn: function (u, v) { return (0.4 + 0.6 * Math.pow(Math.max(0.001, Math.sin(u * Math.PI)), 0.5)) * (0.62 + 0.38 * v); },
      uTile: 1.0, vTile: 0.8, flip: false
    }), '짧은 수염 (다듬음)');
    // light moustache
    [-1, 1].forEach(function (sgn) {
      addW('Head', stMat, G_taper([[sgn * 0.003, 1.7318, 0.1140], [sgn * 0.0155, 1.7276, 0.1128], [sgn * 0.0285, 1.7178, 0.1070]], function (t) {
        return 0.0048 * (0.62 + 0.48 * Math.sin(t * Math.PI));
      }, { seg: 8, rad: 6, uTile: 0.3, vTile: 0.3, capStart: true, capEnd: true }), '콧수염 (옅음)');
    });
  }
};

/* ══════════ 31_limbs.js ══════════ */
/* 다크초코 3D 엔진 v4 — limbs: pauldrons, arms, gauntlets, legs, sabatons (left built, right mirrored) */
'use strict';

CHAR._limbs = function (add, addW) {

  /* ═══════════════ PAULDRONS (world-rest coords, left => right mirrored) ═══════════════ */
  function buildPauldron() {
    const out = [];
    const push = function (mat, geo, name) { out.push({ mat: mat, geo: geo, name: name }); };

    // main cap dome (asymmetric: long outer skirt, short inner)
    {
      const cx = 0.196, cy = 1.540, cz = 0.004, rx = 0.122, ry = 0.090, rz = 0.136;
      const capFn = function (u, v) {
        const a = u * TAU; // a=0 outward (+X)
        const lamMax = 0.96 + 1.12 * smooth(-0.35, 0.80, Math.cos(a));
        const lam = v * lamMax;
        const tilt = 0.060 * Math.pow(Math.sin(lam), 1.15) * Math.max(0, Math.cos(a));
        return [cx + rx * Math.sin(lam) * Math.cos(a), cy + ry * Math.cos(lam) - tilt, cz + rz * Math.sin(lam) * Math.sin(a)];
      };
      push('steel', G_patch(capFn, 26, 9, { thick: 0.014, uTile: 2.4, vTile: 1.5, flip: true }), '폴드론 캡');
      // rim around cap edge
      const rim = [];
      for (let i = 0; i < 26; i++) rim.push(capFn(i / 26, 1));
      push('steel', G_tube(rim, 0.0062, { closed: true, seg: 44, rad: 6, uTile: 8, vTile: 1 }), '폴드론 캡 테두리');
      // crest ridge over the top
      push('steel', G_tube([[0.088, 1.580, 0.004], [0.128, 1.606, 0.004], [0.182, 1.620, 0.004], [0.236, 1.606, 0.004], [0.282, 1.564, 0.004], [0.312, 1.500, 0.004]], 0.0095, { seg: 22, rad: 7, uTile: 4, vTile: 1 }), '폴드론 크레스트');
      // rivets around cap rim
      const rv = [];
      for (let i = 0; i < 9; i++) {
        const u = i / 9 + 0.06;
        const p = capFn(u, 0.88);
        const c = [cx, cy, cz];
        const g = G_rivet(0.0082);
        orientRivet(g, p[0], p[1], p[2], p[0] - c[0], p[1] - c[1], p[2] - c[2]);
        rv.push(g);
      }
      push('brass', mergeGeos(rv), '폴드론 캡 리벳');
    }

    // lame 1 (hangs below cap around the outer arm)
    {
      const lameFn = function (u, v) {
        const psi = lerp(-1.30, 1.30, u);
        const r = lerp(0.094, 0.107, v);
        const rz = lerp(0.104, 0.118, v);
        const y = lerp(1.478, 1.414 + 0.018 * Math.pow(psi / 1.30, 2), v);
        return [0.214 + r * Math.cos(psi), y, 0.004 + rz * Math.sin(psi)];
      };
      push('steel', G_patch(lameFn, 18, 4, { thick: 0.012, uTile: 1.8, vTile: 0.9, flip: true }), '폴드론 라메 1');
      const rim = []; for (let i = 0; i <= 16; i++) rim.push(lameFn(i / 16, 1));
      push('steel', G_tube(rim, 0.0055, { seg: 24, rad: 6, uTile: 8, vTile: 1 }), '폴드론 라메 1 테두리');
      const rv = [];
      [0.14, 0.5, 0.86].forEach(function (f) {
        const p = lameFn(f, 0.82);
        const g = G_rivet(0.0078);
        orientRivet(g, p[0], p[1], p[2], p[0] - 0.214, 0.1, p[2] - 0.004);
        rv.push(g);
      });
      push('brass', mergeGeos(rv), '폴드론 라메 1 리벳');
    }
    return out;
  }

  /* ═══════════════ ARM (local frames) ═══════════════ */
  function buildArmLocal() {
    const UA = [], FA = [], HD = [];
    function u(mat, geo, name) { UA.push({ mat: mat, geo: geo, name: name }); }
    function f(mat, geo, name) { FA.push({ mat: mat, geo: geo, name: name }); }
    function h(mat, geo, name) { HD.push({ mat: mat, geo: geo, name: name }); }

    /*── UpperArm local: origin shoulder pivot, arm along -Y ──*/
    // mail sleeve (armpit fill)
    u('mail', G_loft([
      { y: 0.030, rx: 0.062, rz: 0.066, n: 2.2 },
      { y: -0.040, rx: 0.068, rz: 0.072, n: 2.2 },
      { y: -0.120, rx: 0.060, rz: 0.064, n: 2.2 }
    ], 18, { uTile: 1.7, vTile: 0.8 }), '체인 소매');
    // rerebrace
    u('steel', G_loft([
      { y: -0.012, rx: 0.076, rz: 0.079, n: 2.2 },
      { y: -0.070, rx: 0.071, rz: 0.075, n: 2.3 },
      { y: -0.160, rx: 0.064, rz: 0.068, n: 2.4 },
      { y: -0.240, rx: 0.058, rz: 0.061, n: 2.3 },
      { y: -0.292, rx: 0.055, rz: 0.058, n: 2.2 }
    ], 20, { uTile: 2, vTile: 3 }), '상완 갑옷 (Rerebrace)');
    // rims
    u('steel', G_tube(ellipsePts(0, -0.014, 0, 0.076, 0.079, 18), 0.0052, { closed: true, seg: 30, rad: 6, uTile: 6, vTile: 1 }), '상완 상단 테두리');
    u('steel', G_tube(ellipsePts(0, -0.290, 0, 0.055, 0.058, 18), 0.0050, { closed: true, seg: 28, rad: 6, uTile: 6, vTile: 1 }), '상완 하단 테두리');
    // leather strap + buckle
    u('leather', G_loft([
      { y: -0.140, rx: 0.070, rz: 0.074, n: 2.3 },
      { y: -0.176, rx: 0.068, rz: 0.072, n: 2.3 }
    ], 18, { uTile: 2.4, vTile: 0.2 }), '상완 가죽 스트랩');
    {
      const bk = G_frame(0.032, 0.026, 0.008, 0.010, 0.006);
      place(bk, 0.062, -0.158, 0.032, 0, 1.05, 0);
      u('brass', bk, '상완 버클');
    }
    // pauldron lames 2 & 3 riding on the arm
    [0, 1].forEach(function (k) {
      const y0 = k === 0 ? -0.018 : -0.076, y1 = k === 0 ? -0.090 : -0.150;
      const r0 = k === 0 ? 0.088 : 0.096, r1 = k === 0 ? 0.099 : 0.104;
      const z0 = k === 0 ? 0.095 : 0.103, z1 = k === 0 ? 0.106 : 0.111;
      const lameFn = function (u2, v) {
        const psi = lerp(-1.36, 1.36, u2);
        const r = lerp(r0, r1, v), rz = lerp(z0, z1, v);
        const y = lerp(y0, y1 + 0.012 * Math.pow(psi / 1.36, 2), v);
        return [r * Math.cos(psi), y, rz * Math.sin(psi)];
      };
      u('steel', G_patch(lameFn, 18, 3, { thick: 0.012, uTile: 1.8, vTile: 0.8, flip: true }), '폴드론 라메 ' + (k + 2));
      const rim = []; for (let i = 0; i <= 14; i++) rim.push(lameFn(i / 14, 1));
      u('steel', G_tube(rim, 0.0053, { seg: 22, rad: 6, uTile: 8, vTile: 1 }), '라메 ' + (k + 2) + ' 테두리');
      const rv = [];
      [0.18, 0.5, 0.82].forEach(function (fr) {
        const p = lameFn(fr, 0.78);
        const g = G_rivet(0.0075);
        orientRivet(g, p[0], p[1], p[2], p[0], 0.1, p[2]);
        rv.push(g);
      });
      u('brass', mergeGeos(rv), '라메 ' + (k + 2) + ' 리벳');
    });

    /*── Forearm local: elbow at origin, wrist at -0.275 ──*/
    // elbow joint mail
    f('mail', G_loft([
      { y: 0.025, rx: 0.054, rz: 0.057, n: 2.2 },
      { y: -0.050, rx: 0.056, rz: 0.060, n: 2.2 }
    ], 16, { uTile: 2, vTile: 0.4 }), '팔꿈치 체인');
    // elbow cop (poleyn) with outer fan
    {
      const rx = 0.064, ry = 0.076, rz = 0.062;
      const copFn = function (u, v) {
        const a = u * TAU; // a=0 → +X (outer)
        const lamMax = 1.12 + 0.62 * smooth(-0.15, 0.85, Math.cos(a));
        const lam = v * lamMax * TAU / 4 * 0.62; // keep in rad: v * lamMax * (π/2)*0.4? simplified below
        const L = v * lamMax * 1.25;
        return [Math.sin(L) * Math.cos(a) * rx, Math.sin(L) * Math.sin(a) * ry, 0.004 - Math.cos(L) * rz];
      };
      f('steel', G_patch(copFn, 22, 7, { thick: 0.012, uTile: 1.2, vTile: 1.0, flip: true }), '엘보 코프 (팔꿈치 갑옷)');
      const rim = []; for (let i = 0; i < 22; i++) rim.push(copFn(i / 22, 1));
      f('steel', G_tube(rim, 0.0055, { closed: true, seg: 34, rad: 6, uTile: 6, vTile: 1 }), '엘보 코프 테두리');
      const rv = [];
      [0.0, 0.5].forEach(function (fr) {
        const p = copFn(fr, 0.82);
        const g = G_rivet(0.0078);
        orientRivet(g, p[0], p[1], p[2], p[0] * 0.4, p[1] * 0.4, -1);
        rv.push(g);
      });
      f('brass', mergeGeos(rv), '엘보 코프 리벳');
    }
    // vambrace
    f('steel', G_loft([
      { y: -0.035, rx: 0.062, rz: 0.066, n: 2.3 },
      { y: -0.075, rx: 0.059, rz: 0.063, n: 2.4 },
      { y: -0.150, rx: 0.054, rz: 0.058, n: 2.4 },
      { y: -0.220, rx: 0.048, rz: 0.052, n: 2.4 },
      { y: -0.262, rx: 0.047, rz: 0.051, n: 2.3 }
    ], 20, { uTile: 2, vTile: 3 }), '전완 갑옷 (Vambrace)');
    f('steel', G_tube(ellipsePts(0, -0.037, 0, 0.062, 0.066, 18), 0.0052, { closed: true, seg: 30, rad: 6, uTile: 6, vTile: 1 }), '전완 상단 테두리');
    f('steel', G_tube(ellipsePts(0, -0.260, 0, 0.047, 0.051, 18), 0.0052, { closed: true, seg: 28, rad: 6, uTile: 6, vTile: 1 }), '전완 손목 테두리');
    [[-0.118, 0.058, 0.062], [-0.200, 0.051, 0.055]].forEach(function (sd) {
      f('leather', G_loft([
        { y: sd[0] + 0.016, rx: sd[1] + 0.003, rz: sd[2] + 0.003, n: 2.3 },
        { y: sd[0] - 0.016, rx: sd[1] + 0.003, rz: sd[2] + 0.003, n: 2.3 }
      ], 16, { uTile: 2.2, vTile: 0.2 }), '전완 가죽 스트랩');
      const bk = G_frame(0.026, 0.022, 0.007, 0.008, 0.005);
      place(bk, (sd[1] + 0.006) * 0.92, sd[0], (sd[2] + 0.006) * 0.38, 0, 1.15, 0);
      f('brass', bk, '전완 버클');
    });

    /*── Hand local: wrist at origin, palm faces -X (left hand) ──*/
    // cuff
    h('steel', G_loft([
      { y: 0.038, rx: 0.052, rz: 0.056, z: 0.004, n: 2.3 },
      { y: 0.000, rx: 0.048, rz: 0.052, z: 0.004, n: 2.4 },
      { y: -0.036, rx: 0.044, rz: 0.048, z: 0.005, n: 2.5 }
    ], 18, { uTile: 1.4, vTile: 0.8 }), '건틀릿 커프');
    h('steel', G_tube(ellipsePts(0, 0.037, 0.004, 0.052, 0.056, 16), 0.005, { closed: true, seg: 26, rad: 6, uTile: 5, vTile: 1 }), '커프 테두리');
    // palm / back-of-hand block
    h('steel', G_loft([
      { y: -0.026, rx: 0.025, rz: 0.044, z: 0.006, n: 2.8 },
      { y: -0.058, rx: 0.028, rz: 0.048, z: 0.008, n: 3.0 },
      { y: -0.090, rx: 0.025, rz: 0.045, z: 0.008, n: 3.0 }
    ], 16, { uTile: 1.4, vTile: 0.8, capBot: true }), '건틀릿 손등 판');
    // leather inner palm strip
    {
      const lp = G_roundBox(0.012, 0.060, 0.070, 0.005, { bevel: 0.003, tile: 8 });
      lp.translate(-0.022, -0.058, 0.008);
      h('leather', lp, '건틀릿 가죽 손바닥');
    }
    // knuckle guard ridge + studs
    h('steel', G_tube([[-0.008, -0.090, -0.038], [-0.012, -0.095, -0.014], [-0.012, -0.097, 0.012], [-0.009, -0.092, 0.042]], 0.0115, { seg: 14, rad: 7, uTile: 2, vTile: 1 }), '너클 가드');
    {
      const rv = [];
      [-0.026, -0.008, 0.010, 0.028].forEach(function (z) {
        const g = G_rivet(0.0068);
        orientRivet(g, -0.022, -0.097, z + 0.008, -1, 0.12, 0);
        rv.push(g);
      });
      h('brass', mergeGeos(rv), '너클 황동 스터드');
    }
    // fingers curled (4)
    for (let i = 0; i < 4; i++) {
      const z = -0.028 + i * 0.0185;
      const len = i === 3 ? 0.92 : 1.0;
      const pts = [
        [-0.008, -0.088, z],
        [-0.028, -0.110 * len - 0.004, z],
        [-0.047, -0.101 * len, z],
        [-0.050, -0.075, z + 0.001],
        [-0.034, -0.059, z + 0.001]
      ];
      h('steel', G_tube(pts, 0.0096, { seg: 14, rad: 6, uTile: 1.5, vTile: 0.5 }), '건틀릿 손가락 ' + (i + 1));
    }
    // thumb
    h('steel', G_tube([[0.004, -0.042, 0.040], [-0.018, -0.058, 0.052], [-0.036, -0.072, 0.044], [-0.041, -0.084, 0.028]], 0.0105, { seg: 14, rad: 6, uTile: 1.5, vTile: 0.5 }), '건틀릿 엄지');
    // back-of-hand ridge
    h('steel', G_tube([[0.024, -0.032, 0.010], [0.030, -0.060, 0.008], [0.027, -0.087, 0.008]], 0.008, { seg: 10, rad: 6, uTile: 2, vTile: 0.5 }), '손등 능선');

    return { UpperArm: UA, Forearm: FA, Hand: HD };
  }

  /* ═══════════════ LEG (local frames, left built) ═══════════════ */
  function buildLegLocal() {
    const TH = [], SH = [], FT = [];
    function th(mat, geo, name) { TH.push({ mat: mat, geo: geo, name: name }); }
    function sh(mat, geo, name) { SH.push({ mat: mat, geo: geo, name: name }); }
    function ft(mat, geo, name) { FT.push({ mat: mat, geo: geo, name: name }); }

    /*── Thigh local: hip at origin, knee at -0.44 ──*/
    th('mail', G_loft([
      { y: 0.010, rx: 0.090, rz: 0.100, n: 2.2 },
      { y: -0.140, rx: 0.085, rz: 0.095, n: 2.2 },
      { y: -0.300, rx: 0.070, rz: 0.078, n: 2.2 },
      { y: -0.435, rx: 0.060, rz: 0.064, n: 2.2 }
    ], 22, { uTile: 2.4, vTile: 1.3 }), '허벅지 체인');
    // cuisse plate (front + sides)
    {
      const yBotFn = function (a) { return -0.335 - 0.030 * Math.pow(Math.max(0, Math.cos(a * 0.55)), 2); };
      th('steel', G_band({
        a0: -1.95, a1: 1.95, yTop: -0.012, yBotFn: yBotFn, rxTop: 0.098, rzTop: 0.110, rxBot: 0.079, rzBot: 0.087,
        thick: 0.012, nu: 22, nv: 6, uTile: 2.2, vTile: 1.6
      }), '허벅지 갑옷 (Cuisse)');
      th('steel', G_tube(bandRimPts(-1.95, 1.95, yBotFn, 0.079, 0.087, 18, 0, 0), 0.0058, { seg: 26, rad: 6, uTile: 8, vTile: 1 }), '허벅지 갑옷 하단 테두리');
      const rv = [];
      [-1.2, -0.6, 0, 0.6, 1.2].forEach(function (a) {
        const g = G_rivet(0.0080);
        orientRivet(g, Math.sin(a) * 0.096, -0.036, Math.cos(a) * 0.107, Math.sin(a), 0.1, Math.cos(a));
        rv.push(g);
      });
      [-0.7, -0.25, 0.25, 0.7].forEach(function (a) {
        const g = G_rivet(0.0078);
        const yb = yBotFn(a) + 0.03;
        orientRivet(g, Math.sin(a) * 0.081, yb, Math.cos(a) * 0.089, Math.sin(a), 0.1, Math.cos(a));
        rv.push(g);
      });
      th('brass', mergeGeos(rv), '허벅지 갑옷 리벳');
    }
    // back thigh leather strap
    th('leather', G_loft([
      { y: -0.175, rx: 0.080, rz: 0.090, n: 2.2 },
      { y: -0.205, rx: 0.078, rz: 0.088, n: 2.2 }
    ], 18, { uTile: 2.6, vTile: 0.2 }), '허벅지 가죽 스트랩');
    // knee bridging lame (on thigh bottom)
    th('steel', G_band({
      a0: -1.05, a1: 1.05, yTop: -0.350, yBot: -0.438, rxTop: 0.073, rzTop: 0.080, rxBot: 0.066, rzBot: 0.072,
      thick: 0.011, nu: 14, nv: 3, uTile: 1.4, vTile: 0.8
    }), '무릎 브리징 라메');
    th('steel', G_tube(bandRimPts(-1.05, 1.05, -0.438, 0.066, 0.072, 12, 0, 0), 0.0052, { seg: 20, rad: 6, uTile: 6, vTile: 1 }), '브리징 라메 테두리');

    /*── Shin local: knee at origin, ankle at -0.385 ──*/
    sh('mail', G_loft([
      { y: 0.030, rx: 0.056, rz: 0.060, n: 2.2 },
      { y: -0.070, rx: 0.058, rz: 0.063, n: 2.2 }
    ], 16, { uTile: 2.2, vTile: 0.4 }), '무릎 체인');
    // knee cop with outer fan wing
    {
      const rx = 0.066, ry = 0.076, rz = 0.070;
      const copFn = function (u, v) {
        const a = u * TAU; // a=0 top(+Y), PI/2 → +X outer
        const lamMax = 1.02 + 0.55 * smooth(-0.4, 1.0, Math.cos(a - Math.PI * 0.5));
        const L = v * lamMax;
        return [Math.sin(L) * Math.sin(a) * rx, Math.sin(L) * Math.cos(a) * ry, 0.004 + Math.cos(L) * rz];
      };
      sh('steel', G_patch(copFn, 24, 7, { thick: 0.013, uTile: 1.3, vTile: 1.0, flip: true }), '니 코프 (무릎 보호대)');
      const rim = []; for (let i = 0; i < 24; i++) rim.push(copFn(i / 24, 1));
      sh('steel', G_tube(rim, 0.0058, { closed: true, seg: 36, rad: 6, uTile: 6, vTile: 1 }), '니 코프 테두리');
      const rv = [];
      [-0.35, 0.0, 0.35].forEach(function (fr) {
        const p = copFn((fr + 1) * 0.25, 0.80);
        const g = G_rivet(0.0080);
        orientRivet(g, p[0], p[1], p[2], p[0] * 0.3, p[1] * 0.3, 1);
        rv.push(g);
      });
      sh('brass', mergeGeos(rv), '니 코프 리벳');
    }
    // greave
    sh('steel', G_loft([
      { y: -0.045, rx: 0.062, rz: 0.068, z: 0.002, n: 2.3, keel: 0.004 },
      { y: -0.120, rx: 0.065, rz: 0.078, z: -0.008, n: 2.4, keel: 0.006 },
      { y: -0.210, rx: 0.060, rz: 0.071, z: -0.007, n: 2.4, keel: 0.006 },
      { y: -0.300, rx: 0.050, rz: 0.056, z: -0.002, n: 2.3, keel: 0.005 },
      { y: -0.378, rx: 0.045, rz: 0.050, z: 0.000, n: 2.3, keel: 0.003 }
    ], 22, { uTile: 2.2, vTile: 3.2 }), '정강이 갑옷 (Greave)');
    sh('steel', G_tube(ellipsePts(0, -0.047, 0.002, 0.062, 0.068, 18), 0.0052, { closed: true, seg: 30, rad: 6, uTile: 6, vTile: 1 }), '정강이 상단 테두리');
    sh('steel', G_tube(ellipsePts(0, -0.376, 0, 0.045, 0.050, 18), 0.0052, { closed: true, seg: 28, rad: 6, uTile: 6, vTile: 1 }), '정강이 하단 테두리');
    // leather straps + buckles on the greave (outer-front)
    [[-0.150, 0.066, 0.074, -0.005], [-0.285, 0.053, 0.060, -0.001]].forEach(function (sd) {
      sh('leather', G_loft([
        { y: sd[0] + 0.017, rx: sd[1] + 0.004, rz: sd[2] + 0.004, z: sd[3], n: 2.35 },
        { y: sd[0] - 0.017, rx: sd[1] + 0.004, rz: sd[2] + 0.004, z: sd[3], n: 2.35 }
      ], 18, { uTile: 2.4, vTile: 0.2 }), '정강이 가죽 스트랩');
      const ang = 1.05;
      const bk = G_frame(0.034, 0.026, 0.008, 0.010, 0.006);
      place(bk, Math.sin(ang) * (sd[1] + 0.010), sd[0], sd[3] + Math.cos(ang) * (sd[2] + 0.010), 0, ang, 0);
      sh('brass', bk, '정강이 버클');
    });

    /*── Foot local: ankle at origin, sole at y=-0.115, toe +Z ──*/
    const FOOT = [
      { z: -0.090, y: -0.088, rx: 0.034, ry: 0.030, n: 2.2 },
      { z: -0.060, y: -0.076, rx: 0.046, ry: 0.041, n: 2.4 },
      { z: -0.015, y: -0.066, rx: 0.052, ry: 0.051, n: 2.5 },
      { z: 0.030, y: -0.080, rx: 0.052, ry: 0.038, n: 2.6 },
      { z: 0.075, y: -0.088, rx: 0.050, ry: 0.030, n: 2.6 },
      { z: 0.120, y: -0.091, rx: 0.044, ry: 0.026, n: 2.5 },
      { z: 0.160, y: -0.095, rx: 0.034, ry: 0.021, n: 2.3 },
      { z: 0.190, y: -0.102, rx: 0.016, ry: 0.012, n: 2.0 }
    ];
    function footAt(z) {
      if (z <= FOOT[0].z) return FOOT[0];
      for (let i = 1; i < FOOT.length; i++) {
        if (z <= FOOT[i].z) {
          const a = FOOT[i - 1], b = FOOT[i], t = (z - a.z) / (b.z - a.z);
          return { z: z, y: lerp(a.y, b.y, t), rx: lerp(a.rx, b.rx, t), ry: lerp(a.ry, b.ry, t), n: lerp(a.n, b.n, t) };
        }
      }
      return FOOT[FOOT.length - 1];
    }
    ft('steel', G_loftZ(FOOT, 18, { uTile: 1.6, vTile: 2.4, capStart: true, capEnd: true }), '사바톤 (강철 발)');
    // ankle cuff
    ft('steel', G_loft([
      { y: 0.032, rx: 0.048, rz: 0.050, z: -0.004, n: 2.3 },
      { y: -0.010, rx: 0.052, rz: 0.058, z: -0.004, n: 2.4 },
      { y: -0.055, rx: 0.055, rz: 0.068, z: 0.000, n: 2.5 }
    ], 18, { uTile: 1.5, vTile: 0.8 }), '발목 커프');
    ft('steel', G_tube(ellipsePts(0, 0.031, -0.004, 0.048, 0.050, 16), 0.0048, { closed: true, seg: 26, rad: 6, uTile: 5, vTile: 1 }), '발목 커프 테두리');
    // instep lames (3 overlapping plates over the top of the foot)
    [[0.012, 0.066], [0.058, 0.112], [0.104, 0.156]].forEach(function (zz, k) {
      const lameFn = function (u, v) {
        const s = (u - 0.5) * 2;
        const z = lerp(zz[0], zz[1], v);
        const S = footAt(z);
        const ang = s * 1.28;
        return [Math.sin(ang) * (S.rx + 0.004), S.y + Math.cos(ang) * (S.ry + 0.004), z];
      };
      ft('steel', G_patch(lameFn, 12, 3, { thick: 0.009, uTile: 1.0, vTile: 0.4, flip: true }), '인스텝 라메 ' + (k + 1));
      const rv = [];
      [-0.72, 0.72].forEach(function (s) {
        const p = lameFn(0.5 + s * 0.5, 0.8);
        const g = G_rivet(0.0068);
        orientRivet(g, p[0], p[1], p[2], p[0], p[1] + 0.1, 0.15);
        rv.push(g);
      });
      ft('brass', mergeGeos(rv), '인스텝 라메 리벳');
    });
    // toe-out rest stance (left +, right mirrored → -)
    for (let i = 0; i < FT.length; i++) FT[i].geo.rotateY(0.115);

    return { Thigh: TH, Shin: SH, Foot: FT };
  }

  /* ═══════════════ assemble both sides ═══════════════ */
  const SIDES = [{ s: 'L', mir: false }, { s: 'R', mir: true }];
  const armL = buildArmLocal();
  const legL = buildLegLocal();
  const paulL = buildPauldron();

  SIDES.forEach(function (sd) {
    // pauldron parts (world-rest coords for L; mirrored & addW for R)
    const pn = sd.s + '_PauldronSocket';
    paulL.forEach(function (p) {
      // keep the source geometry pristine: L also works on a clone so R can mirror it cleanly
      const g = sd.mir ? mirrorGeoX(p.geo) : p.geo.clone();
      addW(pn, p.mat, g, p.name);
    });
    // arm
    ['UpperArm', 'Forearm', 'Hand'].forEach(function (seg) {
      armL[seg].forEach(function (p) {
        const g = sd.mir ? mirrorGeoX(p.geo) : p.geo;
        add(sd.s + '_' + seg, p.mat, g, p.name);
      });
    });
    // leg
    ['Thigh', 'Shin', 'Foot'].forEach(function (seg) {
      legL[seg].forEach(function (p) {
        const g = sd.mir ? mirrorGeoX(p.geo) : p.geo;
        add(sd.s + '_' + seg, p.mat, g, p.name);
      });
    });
  });
};

/* ══════════ 32_warrior.js ══════════ */
/* 다크초코 3D 엔진 v4 — WARRIOR (전사): 판금 갑옷 · 대검 · 카이트 실드 (23관절 + 5소켓) */
'use strict';

CHAR.build_warrior = function (rig, add, addW) {
  const JW = rig.JW;
  /* ─────────────────────── CUIRASS (Chest) ─────────────────────── */
  const cuirassRings = [
    { y: 1.055, rx: 0.166, rz: 0.125, z: 0.000, n: 2.4, keel: 0.008 },
    { y: 1.100, rx: 0.172, rz: 0.130, z: 0.000, n: 2.4, keel: 0.012 },
    { y: 1.180, rx: 0.182, rz: 0.140, z: 0.004, n: 2.5, keel: 0.016 },
    { y: 1.280, rx: 0.198, rz: 0.154, z: 0.008, n: 2.55, keel: 0.020 },
    { y: 1.380, rx: 0.212, rz: 0.165, z: 0.010, n: 2.55, keel: 0.022 },
    { y: 1.470, rx: 0.212, rz: 0.160, z: 0.008, n: 2.5, keel: 0.020 },
    { y: 1.540, rx: 0.190, rz: 0.146, z: 0.004, n: 2.35, keel: 0.013 },
    { y: 1.585, rx: 0.142, rz: 0.114, z: 0.000, n: 2.15, keel: 0.006 },
    { y: 1.612, rx: 0.110, rz: 0.096, z: 0.000, n: 2.0, keel: 0.000 }
  ];
  addW('Chest', 'steel', G_loft(cuirassRings, 30, { uTile: 3, vTile: 5 }), '흉갑 · Cuirass');

  // rolled collar rim + armhole rims
  addW('Chest', 'steel', G_tube(ellipsePts(0, 1.610, 0, 0.112, 0.098, 26), 0.009, { closed: true, seg: 44, rad: 7, uTile: 6, vTile: 1 }), '칼라 테두리');
  [-1, 1].forEach(function (sgn) {
    const pts = [];
    for (let i = 0; i < 22; i++) {
      const a = i / 22 * TAU;
      pts.push([sgn * 0.200, 1.506 + Math.cos(a) * 0.094, 0.010 + Math.sin(a) * 0.106]);
    }
    addW('Chest', 'steel', G_tube(pts, 0.0095, { closed: true, seg: 40, rad: 7, uTile: 6, vTile: 1 }), '암홀 테두리');
  });

  // chest horizontal seam tube & waist seam
  [[1.452, 0.36, 0.0055, 0.004], [1.128, 0.30, 0.0050, 0.004]].forEach(function (sd) {
    const pts = [];
    for (let i = 0; i <= 20; i++) {
      const a = lerp(sd[1], Math.PI - sd[1], i / 20);
      pts.push(loftPoint(cuirassRings, sd[0], a, sd[3]));
    }
    addW('Chest', 'steel', G_tube(pts, sd[2], { seg: 30, rad: 6, uTile: 6, vTile: 1 }), '흉갑 이음선');
  });
  // keel ridge strip down the breastplate center (a = PI/2)
  {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const y = lerp(1.10, 1.585, i / 10);
      pts.push(loftPoint(cuirassRings, y, Math.PI / 2, 0.002));
    }
    addW('Chest', 'steel', G_tube(pts, 0.0075, { seg: 26, rad: 6, uTile: 6, vTile: 1 }), '흉갑 중앙 능선');
  }
  // brass rivets along the upper chest seam + side seams + collar
  {
    const rv = [];
    [0.42, 0.72, 1.02, 1.32, 1.62, 1.92, 2.22, 2.52].forEach(function (a) {
      // front arc centered on PI/2
      const ang = a + 0.0; // a from 0.42..2.52 already centered around PI/2=1.57
      const p = loftPoint(cuirassRings, 1.470, ang, 0.004);
      const R = interpRing(cuirassRings, 1.470);
      const nx = Math.cos(ang) / R.rx, nz = Math.sin(ang) / R.rz;
      const nl = Math.hypot(nx, nz) || 1;
      const g = G_rivet(0.0085);
      orientRivet(g, p[0], p[1], p[2], nx / nl, 0.12, nz / nl);
      rv.push(g);
    });
    // rivets near collar bone line
    [0.62, 1.0, 1.57, 2.14, 2.52].forEach(function (ang) {
      const p = loftPoint(cuirassRings, 1.560, ang, 0.004);
      const R = interpRing(cuirassRings, 1.560);
      const nx = Math.cos(ang) / R.rx, nz = Math.sin(ang) / R.rz;
      const nl = Math.hypot(nx, nz) || 1;
      const g = G_rivet(0.0080);
      orientRivet(g, p[0], p[1], p[2], nx / nl, 0.3, nz / nl);
      rv.push(g);
    });
    // back seam rivets
    [0.3, 0.75, 1.2, -0.3, -0.75, -1.2].forEach(function (ang) {
      const p = loftPoint(cuirassRings, 1.452, ang, 0.004);
      const R = interpRing(cuirassRings, 1.452);
      const nx = Math.cos(ang) / R.rx, nz = Math.sin(ang) / R.rz;
      const nl = Math.hypot(nx, nz) || 1;
      const g = G_rivet(0.0080);
      orientRivet(g, p[0], p[1], p[2], nx / nl, 0.12, nz / nl);
      rv.push(g);
    });
    addW('Chest', 'brass', mergeGeos(rv), '흉갑 황동 리벳');
  }

  /* ─────────────────────── FAULD + BELT + TASSETS + SKIRT ─────────────────────── */
  // upper fauld lame (Spine)
  {
    const fr = [
      { y: 1.030, rx: 0.196, rz: 0.150, z: 0, n: 2.5 },
      { y: 1.062, rx: 0.189, rz: 0.143, z: 0, n: 2.5 },
      { y: 1.094, rx: 0.181, rz: 0.137, z: 0, n: 2.45 }
    ];
    addW('Spine', 'steel', G_loft(fr, 28, { uTile: 3, vTile: 0.9 }), '상부 파울드 라메');
    addW('Spine', 'steel', G_tube(ellipsePts(0, 1.031, 0, 0.197, 0.151, 30), 0.006, { closed: true, seg: 44, rad: 6, uTile: 8, vTile: 1 }), '파울드 테두리');
  }
  // belt (Pelvis)
  addW('Pelvis', 'leather', G_band({ a0: 0, a1: TAU, yTop: 1.098, yBot: 1.046, rxTop: 0.192, rzTop: 0.145, rxBot: 0.198, rzBot: 0.151, thick: 0.013, nu: 34, nv: 3, uTile: 7, vTile: 0.35 }), '가죽 벨트');
  // buckle + keeper + prong
  {
    const bk = G_frame(0.072, 0.056, 0.013, 0.016, 0.014);
    place(bk, -0.030, 1.072, 0.160, 0, -0.12, 0);
    addW('Pelvis', 'brass', bk, '벨트 버클');
    const pr = G_tube([[-0.044, 1.072, 0.168], [-0.028, 1.074, 0.174], [-0.012, 1.072, 0.168]], 0.0045, { seg: 8, rad: 5, uTile: 2, vTile: 1 });
    addW('Pelvis', 'brass', pr, '버클 꼬챙이');
    addW('Pelvis', 'leather', G_roundBox(0.030, 0.075, 0.012, 0.008, { bevel: 0.004, tile: 8 }).translate(0.048, 1.073, 0.152), '버클 고정 끈');
    // hanging belt tail
    addW('Pelvis', 'leather', G_sheet(function (u, v) {
      const x = -0.010 + (u - 0.5) * 0.040 - 0.045 * v;
      const y = 1.050 - v * 0.165;
      const z = 0.156 - 0.018 * v + 0.006 * Math.sin(u * 6);
      return [x, y + 0.01 * Math.sin(u * 5) * v, z];
    }, 4, 6, { uTile: 0.4, vTile: 1.2 }), '벨트 꼬리');
  }
  // diagonal hip strap (leather)
  addW('Pelvis', 'leather', G_tube([
    [0.142, 1.100, 0.100], [0.100, 1.072, 0.130], [0.042, 1.036, 0.147], [-0.020, 1.000, 0.152],
    [-0.080, 0.974, 0.140], [-0.132, 0.958, 0.114]
  ], 0.0105, { seg: 26, rad: 6, uTile: 5, vTile: 1 }), '사선 가죽 벨트');
  // pouches on his right hip (world x negative → viewer's left)
  function pouch(cx, cy, cz, yaw, w, h, d, label) {
    const body = G_roundBox(w, h, d, 0.014, { bevel: 0.008, tile: 7 });
    place(body, cx, cy, cz, 0, yaw, 0);
    addW('Pelvis', 'leather', body, label);
    // flap
    const flap = G_roundBox(w + 0.008, h * 0.46, 0.012, 0.010, { bevel: 0.005, tile: 8 });
    place(flap, 0, 0, 0);
    flap.translate(0, h * 0.30, d / 2 + 0.008);
    flap.rotateX(0.14);
    flap.rotateY(yaw);
    flap.translate(cx, cy, cz);
    addW('Pelvis', 'leather', flap, label + ' 덮개');
    // stud
    const st = G_rivet(0.009);
    st.translate(0, h * 0.10, d / 2 + 0.020);
    st.rotateY(yaw);
    st.translate(cx, cy, cz);
    addW('Pelvis', 'brass', st, label + ' 황동 단추');
  }
  pouch(-0.112, 0.995, 0.138, -0.55, 0.084, 0.098, 0.044, '가죽 주머니 (대)');
  pouch(-0.166, 0.984, 0.084, -0.95, 0.060, 0.078, 0.036, '가죽 주머니 (소)');

  // chainmail skirt
  addW('Pelvis', 'mail', G_loft([
    { y: 0.855, rx: 0.196, rz: 0.154, z: 0, n: 2.3 },
    { y: 0.920, rx: 0.192, rz: 0.150, z: 0, n: 2.3 },
    { y: 1.000, rx: 0.184, rz: 0.143, z: 0, n: 2.3 },
    { y: 1.060, rx: 0.176, rz: 0.137, z: 0, n: 2.3 }
  ], 28, { uTile: 3.4, vTile: 1.3 }), '체인메일 스커트');

  // tabard cloth panels (red center-left, navy to his left) — tattered
  function tabard(phiC, phiHalf, yTop, yBase, rxT, rzT, rxB, rzB, foldAmp, foldN, jag, label, mat, seed) {
    const g = G_sheet(function (u, v) {
      const phi = phiC + (u - 0.5) * 2 * phiHalf;
      const rx = lerp(rxT, rxB, v), rz = lerp(rzT, rzB, v);
      const jg = jag(u);
      const y = lerp(yTop, yBase + jg, v);
      const fold = foldAmp * (0.25 + 0.75 * v) * Math.sin(u * Math.PI * foldN + seed) * (0.65 + 0.35 * Math.sin(u * 19 + seed * 2));
      return [Math.sin(phi) * (rx + fold), y, Math.cos(phi) * (rz + fold)];
    }, 18, 9, {
      uTile: 1.5, vTile: 1.7,
      skip: function (u, v) { // ragged holes near the hem
        if (v < 0.72) return false;
        const h = Math.sin(u * 37 + seed * 3) * Math.sin(v * 21 + seed);
        return h > 0.78;
      }
    });
    addW('Pelvis', mat, g, label);
  }
  tabard(-0.14, 0.56, 1.052, 0.565, 0.186, 0.140, 0.202, 0.158, 0.015, 4.2, function (u) {
    return 0.018 + 0.045 * Math.pow(Math.abs(Math.sin(u * Math.PI * 4.6 + 0.5)), 3.0) + 0.010 * Math.sin(u * 29);
  }, '붉은 천 타바드 (찢어짐)', 'clothRed', 0.7);
  tabard(0.46, 0.38, 1.050, 0.655, 0.187, 0.141, 0.200, 0.157, 0.012, 3.4, function (u) {
    return 0.018 + 0.042 * Math.pow(Math.abs(Math.sin(u * Math.PI * 3.8 + 1.7)), 3.0) + 0.010 * Math.sin(u * 25 + 1);
  }, '남색 천 랩 (아래)', 'clothNavy', 1.9);
  // right side dark cloth strip
  tabard(-0.86, 0.30, 1.045, 0.70, 0.189, 0.143, 0.200, 0.157, 0.011, 3.0, function (u) {
    return 0.02 + 0.045 * Math.pow(Math.abs(Math.sin(u * Math.PI * 2.6 + 0.3)), 3.0);
  }, '암색 천 랩 (우측)', 'clothNavy', 3.1);

  // tassets: front pair + side pair (two lames each) with rims & rivets
  function tasset(a0, a1, label) {
    const mid = (a0 + a1) / 2, half = Math.abs(a1 - a0) / 2;
    // upper lame
    addW('Pelvis', 'steel', G_band({
      a0: a0, a1: a1, yTop: 1.050, yBot: 0.928, rxTop: 0.191, rzTop: 0.145, rxBot: 0.203, rzBot: 0.157,
      thick: 0.012, nu: 12, nv: 4, uTile: 1.3, vTile: 1.1
    }), label + ' 상단 라메');
    addW('Pelvis', 'steel', G_tube(bandRimPts(a0, a1, 0.928, 0.203, 0.157, 10, 0, 0), 0.0058, { seg: 20, rad: 6, uTile: 6, vTile: 1 }), label + ' 상단 테두리');
    // lower lame with pointed bottom
    const yBotFn = function (a) {
      const f = (a - mid) / half;
      return 0.806 + 0.026 * f * f;
    };
    addW('Pelvis', 'steel', G_band({
      a0: a0 + 0.05, a1: a1 - 0.05, yTop: 0.948, yBotFn: yBotFn, rxTop: 0.205, rzTop: 0.159, rxBot: 0.212, rzBot: 0.167,
      thick: 0.012, nu: 12, nv: 4, uTile: 1.3, vTile: 1.1
    }), label + ' 하단 라메');
    addW('Pelvis', 'steel', G_tube(bandRimPts(a0 + 0.05, a1 - 0.05, yBotFn, 0.212, 0.167, 10, 0, 0), 0.0058, { seg: 20, rad: 6, uTile: 6, vTile: 1 }), label + ' 하단 테두리');
    // rivets
    const rv = [];
    [0.2, 0.5, 0.8].forEach(function (f) {
      const a = lerp(a0, a1, f);
      const g = G_rivet(0.0075);
      orientRivet(g, Math.sin(a) * 0.203, 0.940, Math.cos(a) * 0.157, Math.sin(a), 0.08, Math.cos(a));
      rv.push(g);
      const g2 = G_rivet(0.0075);
      orientRivet(g2, Math.sin(a) * 0.212, 0.820 + 0.02 * Math.pow((a - mid) / half, 2), Math.cos(a) * 0.167, Math.sin(a), 0.08, Math.cos(a));
      rv.push(g2);
    });
    addW('Pelvis', 'brass', mergeGeos(rv), label + ' 리벳');
  }
  tasset(-0.66, -0.10, '우측 전방 태셋');
  tasset(0.10, 0.66, '좌측 전방 태셋');
  tasset(-1.42, -0.76, '우측 측면 태셋');
  tasset(0.76, 1.42, '좌측 측면 태셋');

  /* ─────────────────────── GORGET + SCARF (Chest) ─────────────────────── */
  addW('Chest', 'steel', G_loft([
    { y: 1.585, rx: 0.112, rz: 0.102, z: 0.002, n: 2.2 },
    { y: 1.625, rx: 0.104, rz: 0.098, z: 0.002, n: 2.1 },
    { y: 1.660, rx: 0.090, rz: 0.086, z: 0.002, n: 2.0 }
  ], 22, { uTile: 2.2, vTile: 0.7 }), '고르제 (목 갑옷)');
  addW('Chest', 'steel', G_tube(ellipsePts(0, 1.660, 0.002, 0.090, 0.086, 22), 0.0065, { closed: true, seg: 34, rad: 6, uTile: 6, vTile: 1 }), '고르제 테두리');

  // red scarf wrap around the neck
  addW('Chest', 'clothRed', G_loft([
    { y: 1.586, rx: 0.110, rz: 0.102, z: 0.004, n: 2.0, fn: function (a) { return 1 + 0.025 * Math.sin(a * 5 + 0.4); } },
    { y: 1.614, rx: 0.120, rz: 0.112, z: 0.003, n: 2.0, fn: function (a) { return 1 + 0.045 * Math.sin(a * 5 + 0.9); } },
    { y: 1.642, rx: 0.114, rz: 0.103, z: 0.002, n: 2.0, fn: function (a) { return 1 + 0.035 * Math.sin(a * 5 + 2.2); } },
    { y: 1.664, rx: 0.100, rz: 0.088, z: 0.002, n: 2.0 }
  ], 26, { uTile: 3, vTile: 0.9 }), '붉은 스카프 감김');
  // red scarf drape on breastplate
  addW('Chest', 'clothRed', G_sheet(function (u, v) {
    const w = lerp(0.155, 0.018, Math.pow(v, 1.5));
    const cx = lerp(-0.040, -0.062, v);
    const x = cx + (u - 0.5) * w;
    const y = lerp(1.612, 1.448, v);
    const R = interpRing(cuirassRings, y);
    const k = clamp(1 - Math.pow(x / R.rx, 2), 0, 1);
    let z = R.z + R.rz * Math.sqrt(k) + 0.014;
    z += 0.012 * Math.sin(u * Math.PI * 3 + v * 2.2) * (0.4 + 0.6 * v);
    return [x, y, z];
  }, 12, 7, { uTile: 0.9, vTile: 0.8 }), '붉은 스카프 드레이프');
  // navy scarf drape peeking to his left
  addW('Chest', 'clothNavy', G_sheet(function (u, v) {
    const w = lerp(0.095, 0.022, Math.pow(v, 1.4));
    const cx = lerp(0.050, 0.070, v);
    const x = cx + (u - 0.5) * w;
    const y = lerp(1.602, 1.498, v);
    const R = interpRing(cuirassRings, y);
    const k = clamp(1 - Math.pow(x / R.rx, 2), 0, 1);
    let z = R.z + R.rz * Math.sqrt(k) + 0.009;
    z += 0.010 * Math.sin(u * Math.PI * 2.6 + 1 + v * 2) * (0.4 + 0.6 * v);
    return [x, y, z];
  }, 10, 6, { uTile: 0.8, vTile: 0.7 }), '남색 스카프 드레이프');

  /* ─────────────────────── NECK + HEAD + FACE (v4.1 refined sculpt) ─────────────────────── */
  addW('Neck', 'skin', G_loft([
    { y: 1.560, rx: 0.064, rz: 0.062, z: 0.006, n: 2.2 },
    { y: 1.620, rx: 0.057, rz: 0.058, z: 0.008, n: 2.2 },
    { y: 1.680, rx: 0.060, rz: 0.064, z: 0.010, n: 2.2 }
  ], 18, { uTile: 1.4, vTile: 1.0 }), '목');
  CHAR.buildFace(addW, { beard: 'full', hairMat: 'hair', browMat: 'hair', irisMat: 'iris' });

  /* ─────────────────────── HELMET (on HelmetSocket) — refined visor slit ratio ─────────────────────── */
  addW('HelmetSocket', 'steel', G_smooth(G_loft([
    { y: 1.790, rx: 0.095, rz: 0.110, z: 0.004, n: 2.2 },
    { y: 1.822, rx: 0.100, rz: 0.115, z: 0.004, n: 2.25 },
    { y: 1.855, rx: 0.094, rz: 0.108, z: 0.003, n: 2.2 },
    { y: 1.885, rx: 0.076, rz: 0.090, z: 0.002, n: 2.1 },
    { y: 1.908, rx: 0.050, rz: 0.060, z: 0.001, n: 2.0 },
    { y: 1.922, rx: 0.016, rz: 0.020, z: 0.000, n: 2.0 }
  ], 26, { uTile: 2.2, vTile: 1.6, capTop: true }), { tag: 'helmetDome' }), '투구 돔');
  // crest / comb ridge
  addW('HelmetSocket', 'steel', G_tube([[0, 1.798, 0.112], [0, 1.848, 0.114], [0, 1.888, 0.090], [0, 1.925, 0.030], [0, 1.920, -0.038], [0, 1.878, -0.092], [0, 1.798, -0.098]], 0.0095, { seg: 26, rad: 7, uTile: 4, vTile: 1 }), '투구 능선 크레스트');
  // brim roll
  addW('HelmetSocket', 'steel', G_tube(ellipsePts(0, 1.792, 0.004, 0.096, 0.110, 26), 0.0045, { closed: true, seg: 40, rad: 6, uTile: 6, vTile: 1 }), '투구 챙 롤');
  // raised slotted visor band across the brow (peaked brim) — v4.1: taller 0.056 band, refined taper
  addW('HelmetSocket', 'steel', G_band({
    a0: -1.24, a1: 1.24, yTop: 1.860, yBot: 1.804, rxTop: 0.092, rzTop: 0.106, rxBot: 0.109, rzBot: 0.124,
    cz: 0.004, thick: 0.012, nu: 20, nv: 4, uTile: 1.6, vTile: 0.7
  }), '투구 바이저 밴드');
  // visor edges
  addW('HelmetSocket', 'steel', G_tube(bandRimPts(-1.24, 1.24, 1.804, 0.109, 0.124, 16, 0, 0.004), 0.0052, { seg: 26, rad: 6, uTile: 6, vTile: 1 }), '바이저 하단 테두리');
  addW('HelmetSocket', 'steel', G_tube(bandRimPts(-1.24, 1.24, 1.860, 0.092, 0.106, 16, 0, 0.004), 0.0044, { seg: 26, rad: 6, uTile: 6, vTile: 1 }), '바이저 상단 테두리');
  // brass eyebrow lip just above the slit row (elegant visor proportion)
  addW('HelmetSocket', 'brass', G_tube(bandRimPts(-0.66, 0.66, 1.8515, 0.0995, 0.1140, 14, 0, 0.004), 0.0034, { seg: 22, rad: 6, uTile: 6, vTile: 1 }), '바이저 황동 눈썹선');
  // central nasal ridge on the visor (splits the slit row into left/right breathing slots)
  addW('HelmetSocket', 'steel', G_taper([[0, 1.866, 0.106], [0, 1.856, 0.112], [0, 1.826, 0.1245], [0, 1.802, 0.1305]], function (t) {
    return 0.0068 * (0.72 + 0.36 * Math.sin(t * Math.PI));
  }, { seg: 10, rad: 6, uTile: 2, vTile: 0.6, capStart: true, capEnd: true }), '바이저 콧등 능선');
  // vertical slits: 5 slim tapered capsules, graduated heights (centre tallest), recessed dark
  {
    const slits = [];
    const aList = [-0.44, -0.22, 0.0, 0.22, 0.44];
    const hList = [0.026, 0.031, 0.035, 0.031, 0.026];
    aList.forEach(function (ang, k) {
      const h = hList[k];
      const g = G_taper([[0, -h / 2, 0], [0, -h * 0.12, 0], [0, h * 0.12, 0], [0, h / 2, 0]], function (t) {
        return 0.0029 * (0.42 + 0.66 * Math.sin(t * Math.PI));
      }, { seg: 6, rad: 5, capStart: true, capEnd: true });
      g.rotateY(ang);
      g.translate(Math.sin(ang) * 0.1078, 1.830, 0.004 + Math.cos(ang) * 0.1228);
      slits.push(g);
    });
    addW('HelmetSocket', 'dark', mergeGeos(slits), '바이저 슬릿 5 (슬림 캡슐)');
  }
  // cheek + neck guard wrap (open face)
  {
    const yBotFn = function (a) {
      const aa = Math.min(a, TAU - a); // distance from front
      const back = smooth(0.95, 2.2, aa);
      return 1.688 - 0.058 * back;
    };
    addW('HelmetSocket', 'steel', G_band({
      a0: 0.82, a1: TAU - 0.82, yTop: 1.796, yBotFn: yBotFn, rxTop: 0.096, rzTop: 0.111, rxBot: 0.090, rzBot: 0.106,
      cz: 0.003, thick: 0.012, nu: 26, nv: 5, uTile: 3.0, vTile: 0.9
    }), '볼가드 · 목가리개');
    addW('HelmetSocket', 'steel', G_tube(bandRimPts(0.82, TAU - 0.82, yBotFn, 0.090, 0.106, 22, 0, 0.003), 0.0052, { seg: 34, rad: 6, uTile: 8, vTile: 1 }), '볼가드 하단 테두리');
  }
  // temple pivot rivets + cheek rivets
  {
    const rv = [];
    [-1, 1].forEach(function (sgn) {
      const a = sgn * 1.12;
      const g = G_rivet(0.012);
      orientRivet(g, Math.sin(a) * 0.104, 1.836, 0.004 + Math.cos(a) * 0.119, Math.sin(a), 0.15, Math.cos(a));
      rv.push(g);
      [0.86, 1.18].forEach(function (aa) {
        const g2 = G_rivet(0.0075);
        orientRivet(g2, Math.sin(sgn * aa) * 0.096, 1.724, 0.003 + Math.cos(aa) * 0.111, Math.sin(sgn * aa), 0.05, Math.cos(aa));
        rv.push(g2);
      });
    });
    addW('HelmetSocket', 'brass', mergeGeos(rv), '투구 황동 리벳');
  }

  /* ─────────────────────── CAPE (3 joints, torn red) ─────────────────────── */
  function capePoint(t, u) {
    const s = (u - 0.5) * 2;
    const w = 0.250 + 0.085 * t + 0.02 * Math.sin(t * 5.0);
    let x = s * w;
    // pleats pinch the width a little
    x *= 1 - 0.045 * (0.3 + 0.7 * t) * (0.5 + 0.5 * Math.sin(s * 4.6 + 0.7 + t * 1.5));
    let y = -t * 1.12;
    let z = -0.006 - 0.022 * t - 0.058 * t * t;
    z += 0.042 * Math.sin(t * Math.PI * 1.25 + 0.25) * (0.25 + 0.75 * t);
    const amp = 0.019 + 0.024 * t;
    z += amp * (Math.sin(s * 4.6 + 0.7 + t * 1.5) + 0.45 * Math.sin(s * 8.9 + 2.1 - t * 1.2));
    z -= 0.016 * Math.pow(Math.abs(s), 3) * t;
    // top gathers/wraps over the shoulders
    const topK = Math.max(0, 1 - t * 6);
    y += 0.055 * Math.pow(Math.abs(s), 1.4) * topK;
    z += 0.040 * Math.pow(Math.abs(s), 2.6) * topK;
    // bottom edge wave
    y += 0.012 * Math.sin(u * Math.PI * 3.1) * Math.min(1, t);
    return [x, y, z];
  }
  // section 0 (Cape_0 local, offset 0)
  add('Cape_0', 'clothRed', G_sheet(function (u, v) {
    const t = lerp(0.0, 0.365, v);
    const p = capePoint(t, u);
    // ragged side edges near hem
    p[0] *= 1 - 0.05 * v * v * Math.abs(Math.sin(u * Math.PI * 2.5 + 0.3)) * Math.abs(2 * u - 1);
    return p;
  }, 26, 12, { uTile: 2.2, vTile: 1.5 }), '망토 상단 (Cape_0)');
  // section 1 (Cape_1 local y offset +0.34)
  add('Cape_1', 'clothRed', G_sheet(function (u, v) {
    const t = lerp(0.325, 0.70, v);
    const p = capePoint(t, u);
    p[1] += 0.34;
    p[0] *= 1 - 0.06 * v * Math.abs(Math.sin(u * Math.PI * 3.3 + 1.1)) * Math.abs(2 * u - 1);
    return p;
  }, 26, 12, { uTile: 2.2, vTile: 1.5, skip: function (u, v) {
    if (v < 0.55) return false;
    return Math.sin(u * 43 + 1.3) * Math.sin(v * 25) > 0.86 && v > 0.72;
  } }), '망토 중단 (Cape_1)');
  // section 2 (Cape_2 local y offset +0.68) — torn hem
  add('Cape_2', 'clothRed', G_sheet(function (u, v) {
    const tear = 0.05 + 0.14 * Math.pow(Math.abs(Math.sin(u * Math.PI * 4.4 + 0.8)), 0.8) + 0.055 * Math.abs(Math.sin(u * Math.PI * 9.5 + 2.0));
    const tend = 1.0 - tear;
    const t = lerp(0.66, tend, v);
    const p = capePoint(t, u);
    p[1] += 0.68;
    p[0] *= 1 - 0.09 * v * Math.abs(Math.sin(u * Math.PI * 4.1 + 0.2)) * Math.abs(2 * u - 1);
    return p;
  }, 30, 14, { uTile: 2.2, vTile: 1.7, skip: function (u, v) {
    if (v < 0.50) return false;
    return (Math.sin(u * 46 + 0.7) * Math.sin(v * 31 + 0.4) > 0.78 && v > 0.64) || (Math.sin(u * 21 + 2.4) * Math.sin(v * 17) > 0.85 && v > 0.8);
  } }), '망토 하단 · 찢어진 끝단 (Cape_2)');
  // collar roll across the shoulders (Cape_0)
  add('Cape_0', 'clothRed', G_tube([[-0.235, 0.044, 0.040], [-0.145, 0.058, 0.006], [-0.05, 0.050, -0.010], [0.05, 0.050, -0.010], [0.145, 0.058, 0.006], [0.235, 0.044, 0.040]], 0.020, { seg: 30, rad: 8, uTile: 3, vTile: 0.5 }), '망토 어깨 롤');

  /* ─────────────────────── SWORD (on R_SwordSocket) ─────────────────────── */
  {
    // grip (wrapped leather)
    const gripR = [];
    for (let i = 0; i <= 14; i++) {
      const y = lerp(0.102, -0.098, i / 14);
      const r = (i % 2 === 0) ? 0.0195 : 0.0175;
      gripR.push({ y: y, rx: r, rz: r * 1.24, n: 2.0 });
    }
    add('R_SwordSocket', 'leather', G_loft(gripR, 12, { uTile: 1.2, vTile: 1.6 }), '검 손잡이 (가죽 감김)');
    // pommel
    const pp = [[0.004, -0.038], [0.022, -0.034], [0.034, -0.020], [0.039, 0.0], [0.035, 0.020], [0.021, 0.032], [0.006, 0.038]];
    add('R_SwordSocket', 'steel', G_lathe(pp.map(function (p) { return [p[0], p[1] + 0.134]; }), 16, { uTile: 0.8, vTile: 0.5, az: 0.84, capTop: true, capBot: true }), '폼멜 (원반)');
    add('R_SwordSocket', 'brass', G_tube(ellipsePts(0, 0.102, 0, 0.021, 0.026, 12), 0.0055, { closed: true, seg: 20, rad: 5, uTile: 4, vTile: 1 }), '폼멜 황동 링');
    // crossguard (curved quillons)
    const gp = [
      [-0.152, -0.140], [-0.142, -0.116], [-0.078, -0.096], [-0.024, -0.090], [0.0, -0.084], [0.024, -0.090], [0.078, -0.096],
      [0.142, -0.116], [0.152, -0.140], [0.166, -0.126], [0.154, -0.094], [0.084, -0.074], [0.0, -0.068], [-0.084, -0.074],
      [-0.154, -0.094], [-0.166, -0.126]
    ];
    add('R_SwordSocket', 'steel', G_extrude(gp, { depth: 0.028, bevelT: 0.006, bevelS: 0.005, bevelSeg: 2, tile: 5 }), '크로스가드 (곡선 퀼런)');
    [-1, 1].forEach(function (sgn) {
      const s = G_sphere(0.017, 10, 8);
      s.translate(sgn * 0.156, -0.132, 0);
      add('R_SwordSocket', 'brass', s, '가드 볼 피니얼');
    });
    const collar = G_roundBox(0.056, 0.040, 0.036, 0.012, { bevel: 0.005, tile: 9 });
    collar.translate(0, -0.086, 0);
    add('R_SwordSocket', 'brass', collar, '가드 칼라');
    // blade with fuller
    const bdefs = [
      [-0.118, 0.047, 0.0130, 0.0],
      [-0.160, 0.044, 0.0125, 0.30],
      [-0.300, 0.039, 0.0115, 0.42],
      [-0.520, 0.034, 0.0100, 0.42],
      [-0.740, 0.028, 0.0088, 0.42],
      [-0.880, 0.021, 0.0074, 0.30],
      [-0.980, 0.014, 0.0055, 0.0],
      [-1.058, 0.0030, 0.0014, 0.0]
    ];
    const bladeR = bdefs.map(function (d) {
      const R = { y: d[0], rx: d[1], rz: d[2], n: 1.22 };
      if (d[3] > 0) {
        const fu = d[3];
        R.fn = function (a) {
          const s = Math.abs(Math.sin(a));
          const g = Math.max(0, (s - 0.78) / 0.22);
          return 1 - fu * g * g;
        };
      }
      return R;
    });
    add('R_SwordSocket', 'steel', G_loft(bladeR, 18, { uTile: 1, vTile: 4 }), '대검 검신 (풀러 홈)');
  }

  /* ─────────────────────── KITE SHIELD (on L_ShieldSocket) ─────────────────────── */
  {
    const shFn = function (u, v) {
      const s = (u - 0.5) * 2;
      const yc = lerp(0.370, -0.370, v);
      let wv;
      if (v < 0.36) wv = 0.230 * (0.93 + 0.07 * smooth(0, 0.36, v));
      else { const k = (v - 0.36) / 0.64; wv = 0.230 * Math.pow(Math.max(0, 1 - k * k), 0.88); }
      const x = s * wv;
      let y = yc - 0.036 * s * s * Math.pow(Math.max(0, 1 - v * 2.5), 2);
      let z = 0.028 - 0.046 * Math.pow(x / 0.23, 2) - 0.016 * Math.pow(v, 1.6);
      return [x, y, z];
    };
    // wooden face (thick patch)
    add('L_ShieldSocket', 'wood', G_patch(function (u, v) { return shFn(u, v); }, 20, 26, { thick: 0.024, uTile: 1.0, vTile: 1.5 }), '카이트 쉴드 목판');
    // steel rim following the outline (closed loop)
    const rim = [];
    for (let i = 0; i <= 10; i++) rim.push(shFn(0.015, i / 10 * 0.995));       // left edge top→tip
    for (let i = 10; i >= 0; i--) rim.push(shFn(0.985, i / 10 * 0.995));       // right edge tip→top
    for (let i = 1; i <= 8; i++) rim.push(shFn(1 - i / 9, 0.012));              // top edge right→left
    const rimPts = rim.map(function (p) { return [p[0], p[1], p[2] + 0.002]; });
    add('L_ShieldSocket', 'steel', G_tube(rimPts, 0.0145, { closed: true, seg: 70, rad: 8, uTile: 12, vTile: 1 }), '쉴드 철제 테두리');
    // rim rivets
    {
      const rv = [];
      const sample = [[0.08, 0.08], [0.08, 0.24], [0.08, 0.40], [0.10, 0.56], [0.15, 0.72], [0.28, 0.84], [0.45, 0.93],
        [0.92, 0.08], [0.92, 0.24], [0.92, 0.40], [0.90, 0.56], [0.85, 0.72], [0.72, 0.84], [0.55, 0.93],
        [0.30, 0.035], [0.52, 0.02], [0.74, 0.035]];
      sample.forEach(function (uv) {
        const p = shFn(uv[0], uv[1]);
        // push slightly inward from the edge & out of face
        const p2 = shFn(lerp(0.5, uv[0], 0.90), lerp(0.45, uv[1], 0.93));
        const g = G_rivet(0.0095);
        orientRivet(g, p2[0], p2[1], p2[2] + 0.013, p2[0] * 0.4, 0, 1);
        rv.push(g);
      });
      add('L_ShieldSocket', 'brass', mergeGeos(rv), '쉴드 테두리 리벳');
    }
    // central steel boss (dome) + ring
    {
      const bp = [[0.070, 0], [0.070, 0.009], [0.061, 0.026], [0.044, 0.041], [0.021, 0.048], [0.002, 0.050]];
      const boss = G_lathe(bp, 20, { uTile: 1.2, vTile: 0.8, capTop: true });
      boss.rotateX(Math.PI / 2); // +Y → +Z
      boss.translate(0, 0.035, 0.056);
      add('L_ShieldSocket', 'steel', boss, '쉴드 중앙 보스');
      const ring = G_torus(0.083, 0.011, 7, 26);
      ring.translate(0, 0.035, 0.054);
      add('L_ShieldSocket', 'steel', ring, '보스 링');
      const rv = [];
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU + 0.3;
        const g = G_rivet(0.008);
        orientRivet(g, Math.sin(a) * 0.102, 0.035 + Math.cos(a) * 0.102, 0.054, 0, 0, 1);
        rv.push(g);
      }
      add('L_ShieldSocket', 'brass', mergeGeos(rv), '보스 황동 리벳');
    }
    // back straps (leather) + face bolts
    {
      add('L_ShieldSocket', 'leather', G_tube([[-0.175, 0.075, 0.004], [-0.09, 0.085, -0.006], [0, 0.060, 0.004], [0.09, 0.085, -0.006], [0.175, 0.075, 0.004]], 0.013, { seg: 22, rad: 6, uTile: 5, vTile: 1 }), '쉴드 팔 스트랩 (뒤)');
      add('L_ShieldSocket', 'leather', G_tube([[0.010, -0.030, 0.000], [0.055, -0.010, -0.032], [0.060, 0.050, -0.030], [0.030, 0.085, -0.008], [0.000, 0.040, 0.004]], 0.011, { seg: 18, rad: 6, uTile: 4, vTile: 1 }), '쉴드 손잡이 스트랩');
      const bolts = [];
      [[-0.165, 0.80], [-0.118, 0.80], [0.118, 0.80], [0.165, 0.80]].forEach(function (uv) {
        const p = shFn((uv[0] / 0.5) + 0.5, uv[1]);
        const g = G_rivet(0.0088);
        orientRivet(g, p[0], p[1], p[2] + 0.012, p[0] * 0.6, 0, 1);
        bolts.push(g);
      });
      add('L_ShieldSocket', 'brass', mergeGeos(bolts), '스트랩 고정 볼트');
    }
  }

  /* limbs (arms, pauldrons, legs, feet) — built left, mirrored right */
  CHAR._limbs(add, addW);
};

/* ══════════ 37_soft.js ══════════ */
/* 다크초코 3D 엔진 v4.1 — shared soft-parts builders: cloth/leather arms, hands, legs, boots, pouch, straps */
'use strict';

/* pouch (leather box + flap + stud) mounted in world-rest coords on a node */
CHAR._pouch = function (addW, node, cx, cy, cz, yaw, w, h, d, matL, matStud, label) {
  matL = matL || 'leather'; matStud = matStud || 'brass';
  const body = G_roundBox(w, h, d, 0.014, { bevel: 0.008, tile: 7 });
  place(body, cx, cy, cz, 0, yaw, 0);
  addW(node, matL, body, label);
  const flap = G_roundBox(w + 0.008, h * 0.46, 0.012, 0.010, { bevel: 0.005, tile: 8 });
  flap.translate(0, h * 0.30, d / 2 + 0.008);
  flap.rotateX(0.14);
  flap.rotateY(yaw);
  flap.translate(cx, cy, cz);
  addW(node, matL, flap, label + ' 덮개');
  const st = G_rivet(0.009);
  st.translate(0, h * 0.10, d / 2 + 0.020);
  st.rotateY(yaw);
  st.translate(cx, cy, cz);
  addW(node, matStud, st, label + ' 단추');
};

/* belt buckle + prong + keeper in world-rest coords (front, yaw around Y) */
CHAR._buckle = function (addW, node, cx, cy, cz, yaw, w, h, mat, matProng, label) {
  mat = mat || 'brass';
  const bk = G_frame(w, h, Math.min(w, h) * 0.2, 0.016, Math.min(w, h) * 0.22);
  place(bk, cx, cy, cz, 0, yaw || 0, 0);
  addW(node, mat, bk, label);
  const pr = G_tube([[cx - w * 0.2, cy, cz + 0.012], [cx, cy + 0.002, cz + 0.020], [cx + w * 0.22, cy, cz + 0.012]], 0.0045, { seg: 8, rad: 5, uTile: 2, vTile: 1 });
  addW(node, matProng || mat, pr, label + ' 꼬챙이');
};

/* ═══════════════ soft arm: cloth sleeve, leather/cloth forearm, glove or bare hand ═══════════════
   opt: { sleeveMat, foreMat, bracerMat, strapMat, handMat, sleeveEnd (upper-arm local y),
          shortSleeve(bool), bracer(bool), bell(bool: robe flared sleeve), trimMat, handCurl (0..1) } */
CHAR.buildSoftArm = function (add, addW, o) {
  o = o || {};
  const sleeveMat = o.sleeveMat || 'linen';
  const foreMat = o.foreMat || 'leather';
  const bracerMat = o.bracerMat || 'leather';
  const strapMat = o.strapMat || 'leatherDark';
  const handMat = o.handMat || 'leatherDark';
  const sleeveEnd = o.sleeveEnd === undefined ? -0.26 : o.sleeveEnd;
  const UA = [], FA = [], HD = [];
  function u(mat, geo, name) { UA.push({ mat: mat, geo: geo, name: name }); }
  function f(mat, geo, name) { FA.push({ mat: mat, geo: geo, name: name }); }
  function h(mat, geo, name) { HD.push({ mat: mat, geo: geo, name: name }); }

  /* UpperArm local: origin shoulder pivot, arm along -Y */
  u(sleeveMat, G_loft([
    { y: 0.038, rx: 0.070, rz: 0.074, n: 2.2 },
    { y: -0.015, rx: 0.073, rz: 0.077, n: 2.2 },
    { y: -0.095, rx: 0.066, rz: 0.070, n: 2.25 },
    { y: -0.190, rx: 0.060, rz: 0.064, n: 2.25 },
    { y: sleeveEnd, rx: 0.056, rz: 0.060, n: 2.25 }
  ], 18, { uTile: 1.8, vTile: 1.5 }), o.shortSleeve ? '반소매 (상완)' : '소매 (상완)');
  if (o.shortSleeve) {
    const cuff = G_loft([
      { y: sleeveEnd + 0.022, rx: 0.062, rz: 0.066, n: 2.3 },
      { y: sleeveEnd + 0.004, rx: 0.068, rz: 0.072, n: 2.3 },
      { y: sleeveEnd - 0.014, rx: 0.062, rz: 0.066, n: 2.3 }
    ], 18, { uTile: 1.8, vTile: 0.5 });
    u(sleeveMat, cuff, '소매 접은 단');
  }
  if (o.shortSleeve) {
    u(o.skinMat || 'skin', G_loft([
      { y: -0.100, rx: 0.054, rz: 0.058, n: 2.2 },
      { y: -0.200, rx: 0.050, rz: 0.054, n: 2.2 },
      { y: -0.305, rx: 0.046, rz: 0.050, n: 2.2 }
    ], 16, { uTile: 1.6, vTile: 1.2 }), '맨팔 (상완)');
  }
  if (o.armBand) {
    u(strapMat, G_loft([
      { y: -0.150, rx: 0.064, rz: 0.068, n: 2.3 },
      { y: -0.182, rx: 0.062, rz: 0.066, n: 2.3 }
    ], 16, { uTile: 2.2, vTile: 0.2 }), '상완 가죽 밴드');
  }

  /* Forearm local: elbow at origin, wrist at -0.275 */
  if (o.bell) {
    // flared robe sleeve
    f(sleeveMat, G_loft([
      { y: 0.028, rx: 0.060, rz: 0.064, n: 2.2 },
      { y: -0.06, rx: 0.064, rz: 0.068, n: 2.2 },
      { y: -0.16, rx: 0.076, rz: 0.080, n: 2.25 },
      { y: -0.255, rx: 0.098, rz: 0.102, n: 2.3 },
      { y: -0.295, rx: 0.104, rz: 0.108, n: 2.3 }
    ], 20, { uTile: 2.0, vTile: 1.8 }), '로브 넓은 소매 (전완)');
    f(o.trimMat || 'brass', G_torus(0.103, 0.0065, 6, 26).rotateX(Math.PI / 2).translate(0, -0.291, 0), '로브 소매 금테');
    f(sleeveMat, G_sheet(function (uu, vv) { // hanging sleeve drape under the arm
      const a = (uu - 0.5) * 2.4;
      const rr = 0.086 + 0.022 * vv;
      return [Math.sin(a) * rr * 0.92, -0.10 - vv * 0.25, -Math.abs(Math.cos(a)) * 0.03 + Math.cos(a) * 0.055 * 0.3 - 0.01 - 0.02 * vv];
    }, 10, 6, { uTile: 1.4, vTile: 1.0 }), '소매 늘어짐');
  } else {
    f(foreMat, G_loft([
      { y: 0.028, rx: 0.056, rz: 0.060, n: 2.2 },
      { y: -0.045, rx: 0.054, rz: 0.058, n: 2.25 },
      { y: -0.160, rx: 0.047, rz: 0.051, n: 2.3 },
      { y: -0.275, rx: 0.040, rz: 0.043, n: 2.3 }
    ], 18, { uTile: 1.8, vTile: 1.8 }), '전완 소매');
    if (o.bracer !== false) {
      f(bracerMat, G_loft([
        { y: -0.048, rx: 0.062, rz: 0.066, n: 2.4 },
        { y: -0.092, rx: 0.058, rz: 0.062, n: 2.45 },
        { y: -0.190, rx: 0.050, rz: 0.054, n: 2.45 },
        { y: -0.248, rx: 0.046, rz: 0.050, n: 2.4 }
      ], 18, { uTile: 1.6, vTile: 1.4 }), '팔보호대 (브레이서)');
      f(bracerMat, G_tube(ellipsePts(0, -0.049, 0, 0.0625, 0.0665, 16), 0.0052, { closed: true, seg: 24, rad: 6, uTile: 5, vTile: 1 }), '브레이서 상단 테두리');
      f(bracerMat, G_tube(ellipsePts(0, -0.247, 0, 0.0465, 0.0505, 16), 0.0052, { closed: true, seg: 24, rad: 6, uTile: 5, vTile: 1 }), '브레이서 손목 테두리');
      [[-0.104, 0.058, 0.062], [-0.196, 0.050, 0.054]].forEach(function (sd) {
        f(strapMat, G_loft([
          { y: sd[0] + 0.012, rx: sd[1] + 0.005, rz: sd[2] + 0.005, n: 2.4 },
          { y: sd[0] - 0.012, rx: sd[1] + 0.005, rz: sd[2] + 0.005, n: 2.4 }
        ], 14, { uTile: 2.0, vTile: 0.2 }), '브레이서 가죽 끈');
        const bk = G_frame(0.026, 0.020, 0.006, 0.008, 0.005);
        place(bk, (sd[1] + 0.008) * 0.90, sd[0], (sd[2] + 0.008) * 0.36, 0, 1.15, 0);
        f('brass', bk, '브레이서 버클');
      });
      if (o.bracerRivets !== false) {
        const rv = [];
        [-0.070, -0.132, -0.168, -0.226].forEach(function (yy) {
          const rr = yy > -0.15 ? 0.059 : 0.051;
          const g = G_rivet(0.0062);
          orientRivet(g, 0, yy, rr + 0.004, 0, 0.1, 1);
          rv.push(g);
        });
        f('brass', mergeGeos(rv), '브레이서 리벳');
      }
    } else if (o.wristWrap) {
      f(o.wristWrap, G_loft([
        { y: -0.200, rx: 0.050, rz: 0.054, n: 2.35 },
        { y: -0.240, rx: 0.046, rz: 0.050, n: 2.35 },
        { y: -0.272, rx: 0.044, rz: 0.047, n: 2.35 }
      ], 16, { uTile: 2.0, vTile: 0.8 }), '손목 감개');
    }
  }

  /* Hand local: wrist at origin, palm faces -X (left) */
  const curl = o.handCurl === undefined ? 1.0 : o.handCurl;
  if (o.cuff) {
    h(o.cuff, G_loft([
      { y: 0.030, rx: 0.044, rz: 0.048, z: 0.004, n: 2.4 },
      { y: -0.006, rx: 0.040, rz: 0.044, z: 0.004, n: 2.5 },
      { y: -0.030, rx: 0.036, rz: 0.040, z: 0.005, n: 2.5 }
    ], 16, { uTile: 1.4, vTile: 0.6 }), '손목 커프');
  }
  h(handMat, G_loft([
    { y: 0.020, rx: 0.034, rz: 0.038, z: 0.004, n: 2.4 },
    { y: -0.010, rx: 0.033, rz: 0.043, z: 0.005, n: 2.6 },
    { y: -0.046, rx: 0.028, rz: 0.045, z: 0.006, n: 2.8 },
    { y: -0.078, rx: 0.024, rz: 0.043, z: 0.006, n: 3.0 }
  ], 16, { uTile: 1.4, vTile: 0.9, capBot: true }), o.handLabel || '손 (손등)');
  for (let i = 0; i < 4; i++) {
    const z = -0.028 + i * 0.018;
    const len = i === 3 ? 0.86 : 1.0;
    const c = curl;
    const pts = [
      [-0.004, -0.076, z],
      [-0.010 - 0.020 * c, -0.076 - 0.030 * len * (0.4 + 0.6 * c), z],
      [-0.010 - 0.040 * c, -0.076 - 0.018 * len * c, z + 0.001],
      [-0.010 - 0.034 * c, -0.076 + 0.004 * c, z + 0.001]
    ];
    if (c < 0.4) {
      // open / relaxed fingers extended
      h(handMat, G_taper([[-0.004, -0.076, z], [-0.008, -0.108 * len - 0.004, z], [-0.010, -0.134 * len, z], [-0.011, -0.152 * len, z]], function (t) { return 0.0092 * (1 - 0.34 * t); }, { seg: 8, rad: 5, uTile: 1.0, vTile: 0.4, capEnd: true }), '손가락 ' + (i + 1));
    } else {
      h(handMat, G_tube(pts, 0.0090, { seg: 10, rad: 5, uTile: 1.2, vTile: 0.4 }), '손가락 ' + (i + 1));
    }
  }
  if (curl < 0.4) {
    h(handMat, G_taper([[0.008, -0.036, 0.038], [0.004, -0.060, 0.056], [-0.002, -0.080, 0.062], [-0.006, -0.096, 0.060]], function (t) { return 0.0100 * (1 - 0.28 * t); }, { seg: 8, rad: 5, uTile: 1.0, vTile: 0.4, capEnd: true }), '엄지');
  } else {
    h(handMat, G_tube([[0.006, -0.036, 0.036], [-0.012, -0.050, 0.049], [-0.028, -0.064, 0.042], [-0.033, -0.074, 0.026]], 0.0098, { seg: 10, rad: 5, uTile: 1.2, vTile: 0.4 }), '엄지');
  }

  const SIDES = [{ s: 'L', mir: false }, { s: 'R', mir: true }];
  SIDES.forEach(function (sd) {
    [['UpperArm', UA], ['Forearm', FA], ['Hand', HD]].forEach(function (pair) {
      pair[1].forEach(function (p) {
        const g = sd.mir ? mirrorGeoX(p.geo) : p.geo;
        add(sd.s + '_' + pair[0], p.mat, g, p.name);
      });
    });
  });
};

/* ═══════════════ soft leg: trousers + tall/short boots (leather) ═══════════════
   opt: { pantsMat, bootMat, strapMat, soleMat, tallBoot(bool), kneePad(bool), kneeMat, bootCuff(bool),
          shinWrap(bool), foldTop(bool)(pirate-style fold), ankleBoot(bool) } */
CHAR.buildSoftLeg = function (add, addW, o) {
  o = o || {};
  const pantsMat = o.pantsMat || 'leatherDark';
  const bootMat = o.bootMat || 'leather';
  const strapMat = o.strapMat || 'leatherDark';
  const soleMat = o.soleMat || 'leatherDark';
  const TH = [], SH = [], FT = [];
  function th(mat, geo, name) { TH.push({ mat: mat, geo: geo, name: name }); }
  function sh(mat, geo, name) { SH.push({ mat: mat, geo: geo, name: name }); }
  function ft(mat, geo, name) { FT.push({ mat: mat, geo: geo, name: name }); }

  /* Thigh local: hip at origin, knee at -0.44 */
  th(pantsMat, G_loft([
    { y: 0.020, rx: 0.094, rz: 0.104, n: 2.25 },
    { y: -0.120, rx: 0.088, rz: 0.097, n: 2.25 },
    { y: -0.280, rx: 0.074, rz: 0.081, n: 2.25 },
    { y: -0.440, rx: 0.061, rz: 0.066, n: 2.2 }
  ], 20, { uTile: 2.0, vTile: 2.0 }), '바지 (허벅지)');
  if (o.thighStrap) {
    th(strapMat, G_loft([
      { y: -0.195, rx: 0.086, rz: 0.094, n: 2.25 },
      { y: -0.228, rx: 0.083, rz: 0.091, n: 2.25 }
    ], 18, { uTile: 2.2, vTile: 0.2 }), '허벅지 가죽 끈');
    const bk = G_frame(0.028, 0.022, 0.007, 0.009, 0.005);
    place(bk, 0, -0.211, 0.094, 0, 0, 0);
    th('brass', bk, '허벅지 버클');
  }
  if (o.sideKnife) {
    // dagger sheath on outer thigh
    const sc = G_roundBox(0.030, 0.150, 0.022, 0.008, { bevel: 0.004, tile: 8 });
    place(sc, 0.098, -0.170, 0.020, 0, 0, 0.06);
    th(strapMat, sc, '허벅지 칼집');
    const hd = G_roundBox(0.020, 0.040, 0.016, 0.006, { bevel: 0.003, tile: 8 });
    place(hd, 0.104, -0.085, 0.020, 0, 0, 0.08);
    th(o.sideKnifeMat || 'yew', hd, '칼집 손잡이');
  }

  /* Shin local: knee at origin, ankle at -0.385 */
  if (o.tallBoot !== false) {
    // boot shaft (knee → ankle)
    sh(bootMat, G_loft([
      { y: 0.020, rx: 0.070, rz: 0.074, n: 2.3 },
      { y: -0.060, rx: 0.068, rz: 0.075, n: 2.3 },
      { y: -0.160, rx: 0.064, rz: 0.075, n: 2.3 },
      { y: -0.280, rx: 0.054, rz: 0.060, n: 2.3 },
      { y: -0.388, rx: 0.047, rz: 0.052, n: 2.3 }
    ], 20, { uTile: 1.8, vTile: 2.4 }), '부츠 통 (정강이)');
    if (o.bootCuff !== false) {
      sh(bootMat, G_loft([
        { y: 0.058, rx: 0.078, rz: 0.082, n: 2.35 },
        { y: 0.020, rx: 0.082, rz: 0.086, n: 2.35 },
        { y: -0.022, rx: 0.074, rz: 0.078, n: 2.35 }
      ], 20, { uTile: 1.8, vTile: 0.6 }), '부츠 접힌 커프');
      sh(bootMat, G_tube(ellipsePts(0, 0.056, 0, 0.078, 0.082, 18), 0.0058, { closed: true, seg: 26, rad: 6, uTile: 6, vTile: 1 }), '커프 테두리');
    }
    [[-0.135, 0.066, 0.074], [-0.285, 0.055, 0.061]].forEach(function (sd) {
      sh(strapMat, G_loft([
        { y: sd[0] + 0.016, rx: sd[1] + 0.004, rz: sd[2] + 0.004, n: 2.3 },
        { y: sd[0] - 0.016, rx: sd[1] + 0.004, rz: sd[2] + 0.004, n: 2.3 }
      ], 18, { uTile: 2.2, vTile: 0.2 }), '부츠 가죽 끈');
      const bk = G_frame(0.030, 0.024, 0.007, 0.009, 0.005);
      place(bk, Math.sin(1.02) * (sd[1] + 0.010), sd[0], Math.cos(1.02) * (sd[2] + 0.010), 0, 1.02, 0);
      sh('brass', bk, '부츠 버클');
    });
  } else {
    // ankle boots: cloth trousers continue down the shin
    sh(pantsMat, G_loft([
      { y: 0.020, rx: 0.066, rz: 0.070, n: 2.25 },
      { y: -0.080, rx: 0.064, rz: 0.072, n: 2.25 },
      { y: -0.190, rx: 0.056, rz: 0.063, n: 2.25 },
      { y: -0.280, rx: 0.049, rz: 0.054, n: 2.25 }
    ], 18, { uTile: 2.0, vTile: 1.8 }), '바지 (정강이)');
    sh(bootMat, G_loft([
      { y: -0.215, rx: 0.056, rz: 0.061, n: 2.35 },
      { y: -0.235, rx: 0.058, rz: 0.064, n: 2.35 },
      { y: -0.290, rx: 0.052, rz: 0.058, n: 2.35 },
      { y: -0.388, rx: 0.047, rz: 0.052, n: 2.3 }
    ], 18, { uTile: 1.8, vTile: 1.2 }), '발목 부츠 통');
    sh(strapMat, G_loft([
      { y: -0.246, rx: 0.061, rz: 0.067, n: 2.35 },
      { y: -0.272, rx: 0.057, rz: 0.063, n: 2.35 }
    ], 16, { uTile: 2.0, vTile: 0.2 }), '발목 부츠 끈');
    const bk = G_frame(0.026, 0.020, 0.006, 0.008, 0.005);
    place(bk, Math.sin(1.0) * 0.066, -0.259, Math.cos(1.0) * 0.070, 0, 1.0, 0);
    sh('brass', bk, '발목 버클');
  }
  if (o.kneePad) {
    const kp = G_sphere(0.058, 12, 9);
    kp.scale(1.0, 1.05, 0.62);
    kp.translate(0, 0.004, 0.040);
    sh(o.kneeMat || 'leather', kp, '무릎 보호대');
    const rim = G_torus(0.050, 0.007, 6, 20);
    rim.translate(0, 0.004, 0.058);
    sh(o.kneeMat || 'leather', rim, '무릎 보호대 테두리');
  }

  /* Foot local: ankle at origin, sole at -0.115, toe +Z */
  const FOOT = [
    { z: -0.094, y: -0.086, rx: 0.036, ry: 0.032, n: 2.2 },
    { z: -0.062, y: -0.074, rx: 0.048, ry: 0.043, n: 2.4 },
    { z: -0.015, y: -0.064, rx: 0.054, ry: 0.053, n: 2.5 },
    { z: 0.032, y: -0.078, rx: 0.054, ry: 0.040, n: 2.6 },
    { z: 0.078, y: -0.086, rx: 0.052, ry: 0.032, n: 2.6 },
    { z: 0.124, y: -0.089, rx: 0.046, ry: 0.028, n: 2.5 },
    { z: 0.166, y: -0.093, rx: 0.036, ry: 0.023, n: 2.3 },
    { z: 0.196, y: -0.100, rx: 0.017, ry: 0.013, n: 2.0 }
  ];
  ft(bootMat, G_loftZ(FOOT, 18, { uTile: 1.6, vTile: 2.2, capStart: true, capEnd: true }), '부츠 발');
  ft(bootMat, G_loft([
    { y: 0.032, rx: 0.050, rz: 0.053, z: -0.004, n: 2.3 },
    { y: -0.010, rx: 0.054, rz: 0.060, z: -0.004, n: 2.4 },
    { y: -0.052, rx: 0.056, rz: 0.069, z: 0.000, n: 2.5 }
  ], 18, { uTile: 1.5, vTile: 0.8 }), '부츠 발목 커프');
  ft(bootMat, G_tube(ellipsePts(0, 0.031, -0.004, 0.050, 0.053, 16), 0.0050, { closed: true, seg: 24, rad: 6, uTile: 5, vTile: 1 }), '발목 커프 테두리');
  // sole slab
  const sole = G_roundBox(0.104, 0.026, 0.290, 0.030, { bevel: 0.006, tile: 6 });
  sole.translate(0, -0.106, 0.050);
  ft(soleMat, sole, '부츠 밑창');
  // heel block
  const heel = G_roundBox(0.090, 0.030, 0.070, 0.018, { bevel: 0.005, tile: 6 });
  heel.translate(0, -0.108, -0.058);
  ft(soleMat, heel, '굽');
  if (o.toeCap) {
    const tc = G_sphere(0.040, 10, 8); tc.scale(1.02, 0.62, 1.05); tc.translate(0, -0.090, 0.150);
    ft(o.toeCap, tc, '코 캡');
  }
  for (let i = 0; i < FT.length; i++) FT[i].geo.rotateY(0.115);

  const SIDES = [{ s: 'L', mir: false }, { s: 'R', mir: true }];
  SIDES.forEach(function (sd) {
    [['Thigh', TH], ['Shin', SH], ['Foot', FT]].forEach(function (pair) {
      pair[1].forEach(function (p) {
        const g = sd.mir ? mirrorGeoX(p.geo) : p.geo;
        add(sd.s + '_' + pair[0], p.mat, g, p.name);
      });
    });
  });
};

/* ═══════════════ simple leather shoulder cap (archer / assassin) ═══════════════ */
CHAR.buildLeatherPauldron = function (add, addW, o) {
  o = o || {};
  const mat = o.mat || 'leather';
  const trim = o.trim || 'brass';
  const L = [];
  function p(m, g, n) { L.push({ mat: m, geo: g, name: n }); }
  // dome cap centered at left shoulder
  {
    const cx = 0.196, cy = 1.545, cz = 0.004, rx = 0.118, ry = 0.082, rz = 0.128;
    const capFn = function (u, v) {
      const a = u * TAU;
      const lamMax = 0.94 + 1.02 * smooth(-0.35, 0.80, Math.cos(a));
      const lam = v * lamMax;
      const tilt = 0.055 * Math.pow(Math.sin(lam), 1.15) * Math.max(0, Math.cos(a));
      return [cx + rx * Math.sin(lam) * Math.cos(a), cy + ry * Math.cos(lam) - tilt, cz + rz * Math.sin(lam) * Math.sin(a)];
    };
    p(mat, G_smooth(G_patch(capFn, 24, 8, { thick: 0.016, uTile: 2.2, vTile: 1.4, flip: true }), { tag: 'pauldron' }), o.label || '가죽 견갑');
    const rim = []; for (let i = 0; i < 24; i++) rim.push(capFn(i / 24, 1));
    p(mat, G_tube(rim, 0.0068, { closed: true, seg: 40, rad: 6, uTile: 8, vTile: 1 }), '견갑 테두리');
    // stitched ridge across the top
    p(mat, G_taper([[0.096, 1.578, 0.004], [0.140, 1.606, 0.004], [0.196, 1.622, 0.004], [0.250, 1.604, 0.004], [0.300, 1.556, 0.004]], function (t) { return 0.0095 * (0.7 + 0.5 * Math.sin(t * Math.PI)); }, { seg: 18, rad: 6, uTile: 3, vTile: 0.8, capStart: true, capEnd: true }), '견갑 능선 스트랩');
    const rv = [];
    for (let i = 0; i < 8; i++) {
      const u = i / 8 + 0.06;
      const q = capFn(u, 0.86);
      const g = G_rivet(0.0085);
      orientRivet(g, q[0], q[1], q[2], q[0] - cx, q[1] - cy, q[2] - cz);
      rv.push(g);
    }
    p(trim, mergeGeos(rv), '견갑 황동 리벳');
  }
  // one lower lame
  {
    const lameFn = function (u, v) {
      const psi = lerp(-1.30, 1.30, u);
      const r = lerp(0.096, 0.109, v), rz = lerp(0.106, 0.120, v);
      const y = lerp(1.480, 1.418 + 0.018 * Math.pow(psi / 1.30, 2), v);
      return [0.214 + r * Math.cos(psi), y, 0.004 + rz * Math.sin(psi)];
    };
    p(mat, G_smooth(G_patch(lameFn, 16, 3, { thick: 0.014, uTile: 1.8, vTile: 0.8, flip: true }), { tag: 'pauldron' }), '견갑 라메');
    const rim = []; for (let i = 0; i <= 14; i++) rim.push(lameFn(i / 14, 1));
    p(mat, G_tube(rim, 0.0060, { seg: 22, rad: 6, uTile: 8, vTile: 1 }), '견갑 라메 테두리');
    const rv = [];
    [0.2, 0.5, 0.8].forEach(function (f) {
      const q = lameFn(f, 0.78); const g = G_rivet(0.0078);
      orientRivet(g, q[0], q[1], q[2], q[0] - 0.214, 0.1, q[2] - 0.004); rv.push(g);
    });
    p(trim, mergeGeos(rv), '견갑 라메 리벳');
  }
  const SIDES = [{ s: 'L', mir: false }, { s: 'R', mir: true }];
  SIDES.forEach(function (sd) {
    L.forEach(function (q) {
      const g = sd.mir ? mirrorGeoX(q.geo) : q.geo.clone();
      addW(sd.s + '_PauldronSocket', q.mat, g, q.name);
    });
  });
};

/* place geometry with a quaternion: scale → rotate(quat) → translate */
function G_quat(g, q, x, y, z, sx, sy, sz) {
  if (sx !== undefined) g.scale(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz);
  if (q) g.applyQuaternion(q);
  if (x || y || z) g.translate(x || 0, y || 0, z || 0);
  return g;
}

/* ══════════ 33_archer.js ══════════ */
/* 다크초코 3D 엔진 v4.1 — ARCHER (궁수): 가죽 저킨 · 초록 망토와 후드 · 재귀활 · 화살통 (23관절 + 5소켓 공통 리그) */
'use strict';

CHAR.build_archer = function (rig, add, addW) {
  const JW = rig.JW;

  /* ═══════════════════════ TORSO — linen shirt + leather jerkin ═══════════════════════ */
  addW('Chest', 'linen', G_loft([
    { y: 1.050, rx: 0.162, rz: 0.125, n: 2.4 },
    { y: 1.180, rx: 0.174, rz: 0.135, n: 2.45 },
    { y: 1.380, rx: 0.194, rz: 0.151, n: 2.5 },
    { y: 1.500, rx: 0.186, rz: 0.142, n: 2.4 },
    { y: 1.580, rx: 0.128, rz: 0.104, n: 2.15 },
    { y: 1.612, rx: 0.096, rz: 0.086, n: 2.0 }
  ], 26, { uTile: 2.4, vTile: 2.4 }), '리넨 속셔츠 (상체)');

  const jerkinRings = [
    { y: 1.060, rx: 0.168, rz: 0.130, z: 0.000, n: 2.4 },
    { y: 1.100, rx: 0.172, rz: 0.133, z: 0.000, n: 2.4 },
    { y: 1.180, rx: 0.180, rz: 0.140, z: 0.003, n: 2.45 },
    { y: 1.280, rx: 0.192, rz: 0.150, z: 0.006, n: 2.5 },
    { y: 1.380, rx: 0.202, rz: 0.158, z: 0.008, n: 2.5 },
    { y: 1.470, rx: 0.202, rz: 0.153, z: 0.006, n: 2.45 },
    { y: 1.540, rx: 0.184, rz: 0.140, z: 0.003, n: 2.35 },
    { y: 1.588, rx: 0.136, rz: 0.108, z: 0.000, n: 2.15 },
    { y: 1.606, rx: 0.104, rz: 0.088, z: 0.000, n: 2.0 }
  ];
  addW('Chest', 'leather', G_loft(jerkinRings, 28, { uTile: 3, vTile: 4.2 }), '가죽 저킨 (흉갑)');
  // jerkin hem + front placket rims
  addW('Chest', 'leather', G_tube(ellipsePts(0, 1.061, 0, 0.169, 0.131, 24), 0.0060, { closed: true, seg: 40, rad: 6, uTile: 8, vTile: 1 }), '저킨 밑단 테두리');
  // front lacing: brass eyelets bow-tie + leather cord crosses
  {
    const rv = [];
    const cords = [];
    const ys = [1.13, 1.19, 1.25, 1.31];
    ys.forEach(function (y, i) {
      [-1, 1].forEach(function (sgn) {
        const p = loftPoint(jerkinRings, y, Math.PI / 2 + sgn * 0.105, 0.008);
        const g = G_rivet(0.0072);
        orientRivet(g, p[0], p[1], p[2], sgn * 0.35, 0.1, 1);
        rv.push(g);
      });
      if (i < ys.length - 1) {
        const a0 = loftPoint(jerkinRings, y, Math.PI / 2 - 0.105, 0.012);
        const a1 = loftPoint(jerkinRings, y + 0.06, Math.PI / 2 + 0.105, 0.012);
        const b0 = loftPoint(jerkinRings, y, Math.PI / 2 + 0.105, 0.012);
        const b1 = loftPoint(jerkinRings, y + 0.06, Math.PI / 2 - 0.105, 0.012);
        const mid1 = [(a0[0] + a1[0]) / 2, (a0[1] + a1[1]) / 2, (a0[2] + a1[2]) / 2 + 0.006];
        const mid2 = [(b0[0] + b1[0]) / 2, (b0[1] + b1[1]) / 2, (b0[2] + b1[2]) / 2 - 0.004];
        cords.push(G_tube([a0, mid1, a1], 0.0034, { seg: 10, rad: 5, uTile: 2, vTile: 0.4 }));
        cords.push(G_tube([b0, mid2, b1], 0.0034, { seg: 10, rad: 5, uTile: 2, vTile: 0.4 }));
      }
    });
    addW('Chest', 'brass', mergeGeos(rv), '저킨 앞 여밈 아일렛');
    addW('Chest', 'leatherDark', mergeGeos(cords), '저킨 앞 가죽 끈 교차');
  }
  // leather shoulder yoke straps over the shoulders (front → back)
  [-1, 1].forEach(function (sgn) {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const v = i / 10;
      const a = lerp(Math.PI / 2 - sgn * 0.42, Math.PI / 2 + sgn * 0.42, v);
      const y = 1.556 + 0.060 * Math.sin(v * Math.PI);
      const R = interpRing(jerkinRings, Math.min(1.588, y));
      pts.push([Math.sin(a) * (R.rx + 0.008), Math.min(1.615, y + 0.005), R.z + Math.cos(a) * (R.rz + 0.008)]);
    }
    addW('Chest', 'leatherDark', G_taper(pts, function (t) { return 0.014 * (0.85 + 0.3 * Math.sin(t * Math.PI)); }, { seg: 14, rad: 7, uTile: 3, vTile: 0.8, capStart: true, capEnd: true }), '어깨 가죽 멜빵');
  });

  /* ═══════════════════════ GREEN COWL · CLASP · BALDRIC STRAP (Chest) ═══════════════════════ */
  addW('Chest', 'clothGreen', G_loft([
    { y: 1.520, rx: 0.198, rz: 0.152, z: 0.004, n: 2.4, fn: function (a) { return 1 + 0.030 * Math.sin(a * 7 + 0.4); } },
    { y: 1.560, rx: 0.172, rz: 0.132, z: 0.004, n: 2.3, fn: function (a) { return 1 + 0.042 * Math.sin(a * 6 + 1.1); } },
    { y: 1.602, rx: 0.132, rz: 0.110, z: 0.006, n: 2.2, fn: function (a) { return 1 + 0.052 * Math.sin(a * 5 + 0.5); } },
    { y: 1.642, rx: 0.112, rz: 0.102, z: 0.010, n: 2.1, fn: function (a) { return 1 + 0.060 * Math.sin(a * 4 + 1.3); } },
    { y: 1.674, rx: 0.102, rz: 0.096, z: 0.012, n: 2.0 }
  ], 26, { uTile: 2.6, vTile: 1.1 }), '초록 카울 (망토 칼라)');
  addW('Chest', 'clothGreen', G_tube(ellipsePts(0, 1.672, 0.012, 0.102, 0.096, 24), 0.0085, { closed: true, seg: 40, rad: 7, uTile: 7, vTile: 1 }), '카울 목 테두리');
  // brass clasp at the collar
  {
    const cl = G_roundBox(0.052, 0.040, 0.018, 0.012, { bevel: 0.005, tile: 9 });
    cl.translate(0, 1.600, 0.118);
    addW('Chest', 'brass', cl, '카울 황동 잠금쇠');
    const gem = G_sphere(0.0105, 10, 8); gem.scale(1, 1, 0.55); gem.translate(0, 1.600, 0.130);
    addW('Chest', 'steelDark', gem, '잠금쇠 보석');
  }
  // quiver baldric: diagonal leather strap across the chest (right shoulder → left hip)
  addW('Chest', 'leatherDark', G_patch(function (u, v) {
    const a = lerp(-0.62, 1.18, v) + (u - 0.5) * 0.115;
    const y = lerp(1.560, 1.060, v);
    const p = loftPoint(jerkinRings, Math.min(1.59, y), a, 0.016);
    return [p[0], y, p[2]];
  }, 8, 18, { thick: 0.013, uTile: 1.2, vTile: 3.2, flip: false }), '화살통 사선 가죽 멜빵');
  {
    const yb = 1.34, ab = 0.35;
    const pb = loftPoint(jerkinRings, yb, ab, 0.026);
    const bk = G_frame(0.040, 0.034, 0.008, 0.012, 0.007);
    place(bk, pb[0], pb[1], pb[2], 0.12, -ab * 0.95, 0);
    addW('Chest', 'brass', bk, '멜빵 버클');
  }

  /* ═══════════════════════ WAIST — sash · belt · pouches · flask (Pelvis/Spine) ═══════════════════════ */
  addW('Spine', 'leather', G_loft([
    { y: 1.022, rx: 0.180, rz: 0.140, n: 2.4 },
    { y: 1.060, rx: 0.176, rz: 0.136, n: 2.4 },
    { y: 1.098, rx: 0.172, rz: 0.133, n: 2.4 }
  ], 26, { uTile: 3, vTile: 0.8 }), '저킨 허리 (Spine)');
  addW('Pelvis', 'clothGreen', G_band({
    a0: 0, a1: TAU, yTop: 1.094, yBot: 1.030, rxTop: 0.180, rzTop: 0.140, rxBot: 0.190, rzBot: 0.148,
    thick: 0.014, nu: 30, nv: 3, uTile: 6, vTile: 0.4
  }), '허리 초록 천 띠 (사시)');
  addW('Pelvis', 'leatherDark', G_band({
    a0: 0, a1: TAU, yTop: 1.082, yBot: 1.044, rxTop: 0.188, rzTop: 0.147, rxBot: 0.193, rzBot: 0.151,
    thick: 0.012, nu: 32, nv: 3, uTile: 7, vTile: 0.3
  }), '허리 가죽 벨트');
  CHAR._buckle(addW, 'Pelvis', 0.020, 1.062, 0.160, -0.06, 0.070, 0.054, 'brass', 'brass', '벨트 버클');
  // belt tail
  addW('Pelvis', 'leatherDark', G_sheet(function (u, v) {
    const x = 0.064 + (u - 0.5) * 0.036 + 0.03 * v;
    const y = 1.046 - v * 0.150;
    const z = 0.158 - 0.014 * v + 0.005 * Math.sin(u * 6);
    return [x, y, z];
  }, 4, 6, { uTile: 0.4, vTile: 1.1 }), '벨트 꼬리');
  // pouches: left-front big, right-front small
  CHAR._pouch(addW, 'Pelvis', 0.128, 0.996, 0.126, 0.62, 0.080, 0.094, 0.044, 'leather', 'brass', '가죽 주머니 (대)');
  CHAR._pouch(addW, 'Pelvis', -0.104, 0.988, 0.136, -0.42, 0.058, 0.074, 0.036, 'leather', 'brass', '가죽 주머니 (소)');
  // water flask on right hip
  {
    const fl = G_lathe([[0.020, 0.0], [0.042, 0.018], [0.050, 0.050], [0.044, 0.082], [0.022, 0.104], [0.016, 0.120], [0.018, 0.128]], 16, { uTile: 1.6, vTile: 1.2, capTop: true, capBot: true });
    fl.rotateZ(-0.28);
    fl.translate(-0.178, 0.930, 0.040);
    addW('Pelvis', 'leather', fl, '물통 (가죽 부대)');
    const cork = G_loft([{ y: 0.128, rx: 0.013, rz: 0.013, n: 2.0 }, { y: 0.150, rx: 0.015, rz: 0.015, n: 2.0 }], 10, { uTile: 1, vTile: 0.4, capTop: true });
    cork.rotateZ(-0.28); cork.translate(-0.178, 0.930, 0.040);
    addW('Pelvis', 'yew', cork, '물통 마개');
    const band = G_torus(0.050, 0.0065, 6, 18); band.rotateX(Math.PI / 2); band.rotateZ(-0.28); band.translate(-0.178 - 0.066, 0.930 + 0.018, 0.040);
    addW('Pelvis', 'leatherDark', band, '물통 가죽 끈');
  }

  /* ═══════════════════════ TUNIC SKIRT (green, ragged) + linen under-hem ═══════════════════════ */
  addW('Pelvis', 'linen', G_band({
    a0: 0, a1: TAU, yTop: 1.040, yBotFn: function (a) { return 0.795 + 0.014 * Math.sin(a * 9 + 0.8); },
    rxTop: 0.180, rzTop: 0.140, rxBot: 0.196, rzBot: 0.156, thick: 0.008, nu: 32, nv: 5, uTile: 5, vTile: 1.2
  }), '리넨 속옷단 (밑단)');
  addW('Pelvis', 'clothGreen', G_band({
    a0: 0, a1: TAU, yTop: 1.040, yBotFn: function (a) { return 0.842 + 0.030 * Math.pow(Math.abs(Math.sin(a * 3.5 + 0.6)), 2.0) + 0.012 * Math.sin(a * 11); },
    rxTop: 0.186, rzTop: 0.146, rxBot: 0.204, rzBot: 0.164, thick: 0.013, nu: 34, nv: 5, uTile: 6, vTile: 1.1
  }), '초록 튜닉 스커트 (찢긴 밑단)');

  /* ═══════════════════════ QUIVER + ARROWS on the back (Chest) ═══════════════════════ */
  {
    const Ptop = [-0.088, 1.575, -0.172];
    const d = [0.195, -0.545, 0.012];
    const dl = Math.hypot(d[0], d[1], d[2]);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(d[0] / dl, d[1] / dl, d[2] / dl));
    function qa(g) { g.applyQuaternion(q); g.translate(Ptop[0], Ptop[1], Ptop[2]); return g; }
    // quiver body (local: top at y=0, bottom at y=-0.56)
    const body = G_loft([
      { y: -0.560, rx: 0.040, rz: 0.044, n: 2.2 },
      { y: -0.520, rx: 0.048, rz: 0.052, n: 2.3 },
      { y: -0.300, rx: 0.052, rz: 0.056, n: 2.3 },
      { y: -0.080, rx: 0.054, rz: 0.058, n: 2.3 },
      { y: 0.000, rx: 0.056, rz: 0.060, n: 2.3 }
    ], 20, { uTile: 1.6, vTile: 2.4, capBot: true });
    addW('Chest', 'leather', qa(body), '화살통 몸체');
    addW('Chest', 'leatherDark', qa(G_torus(0.056, 0.0075, 6, 22).rotateX(Math.PI / 2).translate(0, -0.004, 0)), '화살통 입구 테');
    addW('Chest', 'brass', qa(G_torus(0.050, 0.0075, 6, 22).rotateX(Math.PI / 2).translate(0, -0.522, 0)), '화살통 바닥 황동 테');
    addW('Chest', 'leatherDark', qa(G_torus(0.055, 0.0060, 6, 22).rotateX(Math.PI / 2).translate(0, -0.20, 0)), '화살통 중간 끈');
    addW('Chest', 'leatherDark', qa(G_torus(0.056, 0.0060, 6, 22).rotateX(Math.PI / 2).translate(0, -0.40, 0)), '화살통 하단 끈');
    {
      const rv = [];
      [-0.10, -0.30, -0.47].forEach(function (yy, k) {
        [0.0, Math.PI].forEach(function (aa) {
          const rr = k === 2 ? 0.050 : 0.055;
          const g = G_rivet(0.0068);
          orientRivet(g, Math.sin(aa) * rr, yy, Math.cos(aa) * rr * 1.06, 0, 0.1, 1);
          rv.push(g);
        });
      });
      addW('Chest', 'brass', qa(mergeGeos(rv)), '화살통 황동 스터드');
    }
    // arrows protruding from the quiver mouth
    const offs = [[-0.020, 0.014], [0.016, 0.020], [-0.004, -0.022], [0.022, -0.010], [-0.024, -0.012]];
    const heights = [0.165, 0.145, 0.175, 0.135, 0.155];
    const shafts = [], fins = [], nocks = [];
    offs.forEach(function (of, i) {
      const ox = of[0], oz = of[1], h = heights[i];
      const tiltX = (of[1] / 0.024) * 0.06, tiltZ = -(of[0] / 0.024) * 0.06;
      function arrowG(g) {
        g.rotateX(tiltX); g.rotateZ(tiltZ); g.translate(ox, 0, oz);
        return g;
      }
      shafts.push(arrowG(G_tube([[0, -0.16, 0], [0, h * 0.5, 0], [0, h, 0]], 0.0042, { seg: 6, rad: 5, uTile: 0.6, vTile: 1.2 })));
      nocks.push(arrowG(G_loft([{ y: h - 0.004, rx: 0.006, rz: 0.006, n: 2 }, { y: h + 0.012, rx: 0.0045, rz: 0.0045, n: 2 }], 8, { uTile: 0.6, vTile: 0.3, capTop: true })));
      for (let k = 0; k < 3; k++) {
        const ang = k * TAU / 3 + i * 0.5;
        const fin = G_roundBox(0.0018, 0.070, 0.022, 0.004, { bevel: 0.0008, tile: 6 });
        fin.translate(0, 0, 0.016);
        fin.rotateY(ang);
        fin.translate(ox, h - 0.055, oz);
        fins.push(fin);
      }
    });
    addW('Chest', 'yew', qa(mergeGeos(shafts)), '화살대 5');
    addW('Chest', 'feather', qa(mergeGeos(fins)), '화살 깃털 15');
    addW('Chest', 'leatherDark', qa(mergeGeos(nocks)), '화살 오늬 5');
  }

  /* ═══════════════════════ NECK + HEAD + HOOD ═══════════════════════ */
  addW('Neck', 'skin', G_loft([
    { y: 1.560, rx: 0.062, rz: 0.060, z: 0.006, n: 2.2 },
    { y: 1.620, rx: 0.056, rz: 0.057, z: 0.008, n: 2.2 },
    { y: 1.680, rx: 0.059, rz: 0.062, z: 0.010, n: 2.2 }
  ], 18, { uTile: 1.4, vTile: 1.0 }), '목');
  CHAR.buildFace(addW, { beard: 'stubble', hairMat: 'hair', browMat: 'hair', irisMat: 'irisGreen', beardMat: 'hair' });
  // short brown fringe peeking out under the hood brow
  [[-0.030, 0.008], [-0.010, 0.003], [0.012, 0.002], [0.031, 0.009]].forEach(function (f, i) {
    const x = f[0], sw = f[1];
    addW('Head', 'hair', G_taper([[x, 1.848, 0.108], [x + sw, 1.838, 0.112], [x + sw * 1.5 - 0.003, 1.822, 0.111], [x + sw * 1.3 - 0.006, 1.808 + 0.005 * (i % 2), 0.108]], function (t) {
      return 0.0072 * (0.82 + 0.22 * Math.sin(t * Math.PI)) * Math.pow(1 - t * 0.85, 0.8);
    }, { seg: 8, rad: 6, uTile: 0.30, vTile: 0.3, capStart: true, capEnd: true }), '갈색 앞머리 가닥');
  });

  /* ── green hood (HelmetSocket): arched face opening, soft crown, drooping peak ── */
  {
    const aOpen = 1.02; // front opening half angle at the jaw (rad)
    // side & back band wrapping the head; the opening narrows toward the top → arched hood rim
    const hoodFn = function (u, v) {
      const k = 1 - smooth(0.0, 0.62, v);          // 1 at top → 0 at jaw
      const aS = aOpen - 0.44 * k;                 // opening narrows at top → arched brow rim
      const a = lerp(aS, TAU - aS, u);             // right rim → back → left rim
      const edge = Math.pow(Math.abs(2 * u - 1), 1.5);
      const yTop = 1.834;
      const yBot = 1.515 + 0.100 * edge;           // shoulders at back, tucked under the jaw at the rim
      const y = lerp(yTop, yBot, v);
      const flare = 1 + 0.045 * edge * (0.3 + 0.7 * v);
      const vv = Math.pow(v, 0.8);
      const topRound = 0.90 + 0.10 * smooth(0.0, 0.16, v);   /* v4.2 — hood rim rounding (3/4 view) */
      const rx = lerp(0.092, lerp(0.122, 0.119, smooth(0.60, 1.0, v)), vv) * flare * topRound;
      const rz = lerp(0.106, lerp(0.134, 0.130, smooth(0.60, 1.0, v)), vv) * flare * topRound;
      const fwd = 0.028 * edge * Math.pow(v, 1.2);
      return [Math.sin(a) * rx, y, 0.016 + Math.cos(a) * (rz + fwd)];
    };
    addW('HelmetSocket', 'clothGreen', G_patch(hoodFn, 32, 10, {
      thick: 0.016, thickFn: function (u, v) { return 0.55 + 0.45 * smooth(0, 0.10, Math.min(u, 1 - u)) * (0.5 + 0.5 * v); },
      uTile: 2.8, vTile: 2.0, flip: true
    }), '초록 후드 (옆·뒤)');
    // rolled rim around the face opening (right rim ↓ chin → left rim ↑)
    const rimPts = [];
    for (let i = 0; i <= 18; i++) { const p = hoodFn(0, i / 18); rimPts.push([p[0], p[1], p[2] + 0.005]); }
    for (let i = 1; i <= 18; i++) { const p = hoodFn(1, 1 - i / 18); rimPts.push([p[0], p[1], p[2] + 0.005]); }
    addW('HelmetSocket', 'clothGreen', G_taper(rimPts, function (t) { return 0.0130 * (0.8 + 0.35 * Math.sin(t * Math.PI)); }, { seg: 40, rad: 7, uTile: 7, vTile: 1.4, capStart: true, capEnd: true }), '후드 얼굴 테두리 롤');
    // soft crown cap overlapping the band — v4.2 rounded cosine dome (pure-ellipse sections, 10 rings)
    addW('HelmetSocket', 'clothGreen', G_smooth(G_loft(CHAR.hoodCrownRings(1.820, 1.946, 0.101, 0.116, 0.016, -0.052, 10), 30, { uTile: 2.4, vTile: 1.5, capTop: true }), { tag: 'hood' }), '후드 정수리 캡 (라운딩)');
    // soft drooping peak at the back
    addW('HelmetSocket', 'clothGreen', G_taper([[0, 1.912, -0.052], [0, 1.920, -0.125], [0, 1.898, -0.196], [0, 1.852, -0.242]], function (t) {
      return 0.040 * (1 - 0.86 * Math.pow(t, 1.15)) + 0.005;
    }, { seg: 12, rad: 8, uTile: 2.2, vTile: 1.2, capStart: true, capEnd: true }), '후드 꼬리 (드롭 피크)');
    // brass hood pin
    const pin = G_sphere(0.010, 8, 6); pin.scale(1, 1, 0.55); pin.translate(0, 1.842, 0.130);
    addW('HelmetSocket', 'brass', pin, '후드 황동 핀');
  }

  /* ═══════════════════════ GREEN CLOAK (Cape_0 → Cape_1 → Cape_2) ═══════════════════════ */
  function cloakPoint(t, u) {
    const s = (u - 0.5) * 2;
    const w = 0.232 + 0.076 * t + 0.018 * Math.sin(t * 5.0);
    let x = s * w;
    x *= 1 - 0.050 * (0.3 + 0.7 * t) * (0.5 + 0.5 * Math.sin(s * 4.2 + 0.4 + t * 1.4));
    let y = -t * 0.96;
    let z = -0.012 - 0.020 * t - 0.075 * t * t;
    z += 0.034 * Math.sin(t * Math.PI * 1.2 + 0.2) * (0.3 + 0.7 * t);
    const amp = 0.016 + 0.024 * t;
    z += amp * (Math.sin(s * 4.4 + 0.4 + t * 1.4) + 0.42 * Math.sin(s * 8.6 + 1.9 - t * 1.1));
    z -= 0.012 * Math.pow(Math.abs(s), 3) * t;
    const topK = Math.max(0, 1 - t * 7);
    y += 0.050 * Math.pow(Math.abs(s), 1.4) * topK;
    z += 0.038 * Math.pow(Math.abs(s), 2.6) * topK;
    return [x, y, z];
  }
  add('Cape_0', 'clothGreen', G_sheet(function (u, v) {
    const t = lerp(0.0, 0.37, v);
    const p = cloakPoint(t, u);
    p[0] *= 1 - 0.045 * v * v * Math.abs(Math.sin(u * Math.PI * 2.4 + 0.3)) * Math.abs(2 * u - 1);
    return p;
  }, 24, 11, { uTile: 2.2, vTile: 1.4 }), '초록 망토 상단 (Cape_0)');
  add('Cape_1', 'clothGreen', G_sheet(function (u, v) {
    const t = lerp(0.335, 0.705, v);
    const p = cloakPoint(t, u);
    p[1] += 0.34;
    p[0] *= 1 - 0.06 * v * Math.abs(Math.sin(u * Math.PI * 3.1 + 1.0)) * Math.abs(2 * u - 1);
    return p;
  }, 24, 11, { uTile: 2.2, vTile: 1.4, skip: function (u, v) {
    if (v < 0.6) return false;
    return Math.sin(u * 41 + 1.2) * Math.sin(v * 24) > 0.87 && v > 0.74;
  } }), '초록 망토 중단 (Cape_1)');
  add('Cape_2', 'clothGreen', G_sheet(function (u, v) {
    const tear = 0.06 + 0.14 * Math.pow(Math.abs(Math.sin(u * Math.PI * 4.1 + 0.6)), 0.85) + 0.045 * Math.abs(Math.sin(u * Math.PI * 9.2 + 1.7));
    const tend = 1.0 - tear;
    const t = lerp(0.665, tend, v);
    const p = cloakPoint(t, u);
    p[1] += 0.68;
    p[0] *= 1 - 0.085 * v * Math.abs(Math.sin(u * Math.PI * 3.9 + 0.2)) * Math.abs(2 * u - 1);
    return p;
  }, 28, 13, { uTile: 2.2, vTile: 1.6, skip: function (u, v) {
    if (v < 0.52) return false;
    return (Math.sin(u * 44 + 0.8) * Math.sin(v * 30 + 0.5) > 0.80 && v > 0.66) || (Math.sin(u * 19 + 2.2) * Math.sin(v * 16) > 0.86 && v > 0.82);
  } }), '초록 망토 하단 (찢긴 끝단, Cape_2)');
  // cloak shoulder roll + leather cloak clasps
  add('Cape_0', 'clothGreen', G_tube([[-0.228, 0.046, 0.030], [-0.140, 0.058, 0.000], [-0.05, 0.052, -0.014], [0.05, 0.052, -0.014], [0.140, 0.058, 0.000], [0.228, 0.046, 0.030]], 0.019, { seg: 28, rad: 8, uTile: 3, vTile: 0.5 }), '망토 어깨 롤');

  /* ═══════════════════════ SHOULDERS · ARMS · LEGS ═══════════════════════ */
  CHAR.buildLeatherPauldron(add, addW, { mat: 'leather', trim: 'brass', label: '가죽 견갑' });
  CHAR.buildSoftArm(add, addW, {
    sleeveMat: 'linen', skinMat: 'skin', foreMat: 'leather', bracerMat: 'leather', strapMat: 'leatherDark',
    handMat: 'leatherDark', shortSleeve: true, sleeveEnd: -0.150, bracer: true, handCurl: 1.0, handLabel: '가죽 장갑 손등'
  });
  CHAR.buildSoftLeg(add, addW, {
    pantsMat: 'leatherDark', bootMat: 'leather', strapMat: 'leatherDark', soleMat: 'leatherDark',
    tallBoot: true, bootCuff: true, kneePad: true, kneeMat: 'leather', toeCap: 'leatherDark'
  });

  /* ═══════════════════════ RECURVE LONGBOW (on L_ShieldSocket) ═══════════════════════ */
  {
    const yewL = [];
    // riser (grip) — wrapped leather
    add('L_ShieldSocket', 'leatherDark', G_loft([
      { y: -0.080, rx: 0.0150, rz: 0.0190, n: 2.4 },
      { y: -0.030, rx: 0.0165, rz: 0.0215, n: 2.5 },
      { y: 0.030, rx: 0.0165, rz: 0.0215, n: 2.5 },
      { y: 0.082, rx: 0.0150, rz: 0.0190, n: 2.4 }
    ], 14, { uTile: 1.4, vTile: 1.2 }), '활 그립 (가죽 감김)');
    // riser core showing above/below the grip + arrow shelf
    add('L_ShieldSocket', 'yew', G_loft([
      { y: 0.075, rx: 0.0130, rz: 0.0170, n: 2.3 },
      { y: 0.115, rx: 0.0155, rz: 0.0220, n: 2.3 },
      { y: 0.150, rx: 0.0140, rz: 0.0200, n: 2.3 }
    ], 12, { uTile: 1.0, vTile: 0.8 }), '활 리저 (상)');
    add('L_ShieldSocket', 'yew', G_loft([
      { y: -0.150, rx: 0.0140, rz: 0.0200, n: 2.3 },
      { y: -0.115, rx: 0.0155, rz: 0.0220, n: 2.3 },
      { y: -0.075, rx: 0.0130, rz: 0.0170, n: 2.3 }
    ], 12, { uTile: 1.0, vTile: 0.8 }), '활 리저 (하)');
    // upper & lower limbs (recurve: belly +Z)
    const limbPts = function (sg) {
      return [[0, sg * 0.140, 0.002], [0, sg * 0.235, 0.046], [0, sg * 0.345, 0.056], [0, sg * 0.465, 0.016], [0, sg * 0.560, -0.052], [0, sg * 0.612, -0.105]];
    };
    [1, -1].forEach(function (sg) {
      add('L_ShieldSocket', 'yew', G_taper(limbPts(sg), function (t) { return 0.0158 * (1 - 0.62 * Math.pow(t, 0.9)) + 0.002; }, { seg: 22, rad: 8, uTile: 1.4, vTile: 2.2, capStart: true, capEnd: true }), sg > 0 ? '활 윗활대 (재귀)' : '활 아랫활대 (재귀)');
      // horn nock
      add('L_ShieldSocket', 'darkSoft', G_taper([[0, sg * 0.600, -0.094], [0, sg * 0.628, -0.118], [0, sg * 0.640, -0.130]], function (t) { return 0.0088 * (1 - 0.45 * t); }, { seg: 8, rad: 6, uTile: 0.8, vTile: 0.5, capStart: true, capEnd: true }), '활 끝 뿔 (오늬)');
      // brass limb ring
      const ring = G_torus(0.0165, 0.0042, 6, 16); ring.rotateX(Math.PI / 2); ring.translate(0, sg * 0.152, 0.004);
      add('L_ShieldSocket', 'brass', ring, '활대 황동 장식 테');
      // leather limb wrap near the tip
      const wrap = G_loft([
        { y: sg * 0.020, rx: 0.0090, rz: 0.0090, n: 2.0 },
        { y: 0, rx: 0.0108, rz: 0.0108, n: 2.0 },
        { y: -sg * 0.020, rx: 0.0112, rz: 0.0112, n: 2.0 }
      ], 10, { uTile: 1.2, vTile: 0.4 });
      wrap.rotateX(sg * -0.34);
      wrap.translate(0, sg * 0.492, 0.022);
      add('L_ShieldSocket', 'leatherDark', wrap, '활대 끝 가죽 감개');
    });
    // brass arrow shelf + riser accents
    const shelf = G_roundBox(0.026, 0.010, 0.036, 0.004, { bevel: 0.002, tile: 8 });
    shelf.translate(0.004, 0.088, 0.018);
    add('L_ShieldSocket', 'brass', shelf, '화살 걸이 (황동)');
    // bowstring (taut, slightly behind the riser)
    add('L_ShieldSocket', 'string', G_tube([[0, 0.618, -0.118], [0, 0.30, -0.108], [0, 0.0, -0.104], [0, -0.30, -0.108], [0, -0.618, -0.118]], 0.0021, { seg: 26, rad: 5, uTile: 1, vTile: 3 }), '활시위');
  }

  /* ═══════════════════════ ARROW nocked in right hand (on R_SwordSocket) ═══════════════════════ */
  {
    // shaft along +Z (fletching tail at −Z, head at +Z)
    add('R_SwordSocket', 'yew', G_tube([[0, 0, -0.110], [0, 0, 0.0], [0, 0, 0.120]], 0.0052, { seg: 12, rad: 6, uTile: 1, vTile: 2 }), '화살대 (손)');
    // broadhead: leaf-shaped steel point
    const head = G_taper([[0, 0, 0.112], [0, 0, 0.136], [0, 0, 0.170], [0, 0, 0.196]], function (t) { return 0.0170 * Math.sin(Math.pow(t, 0.72) * Math.PI * 0.92) + 0.0012; }, { seg: 10, rad: 6, uTile: 0.8, vTile: 0.8, capStart: true, capEnd: true });
    head.scale(1, 0.40, 1);
    add('R_SwordSocket', 'steelDark', head, '화살 촉 (브로드헤드)');
    // fletching (3 feather vanes)
    for (let k = 0; k < 3; k++) {
      const fin = G_roundBox(0.0020, 0.078, 0.026, 0.005, { bevel: 0.0008, tile: 7 });
      fin.translate(0, 0, 0.018);
      fin.rotateZ(k * TAU / 3);
      fin.translate(0, 0, -0.062);
      add('R_SwordSocket', 'feather', fin, '화살 깃 ' + (k + 1));
    }
    // nock
    const nock = G_loft([{ y: -0.005, rx: 0.007, rz: 0.007, n: 2.0 }, { y: 0.005, rx: 0.005, rz: 0.005, n: 2.0 }], 8, { uTile: 0.5, vTile: 0.3, capStart: true, capEnd: true });
    nock.rotateX(Math.PI / 2); nock.translate(0, 0, -0.110);
    add('R_SwordSocket', 'darkSoft', nock, '화살 오늬');
  }

  /* ═══════════════════════ leather bracer thumb-ring/arm guard trims done in limbs ═══════════════════════ */
};

/* ══════════ 34_mage.js ══════════ */
/* 다크초코 3D 엔진 v4.1 — MAGE (마법사): 보랏빛 로브 · 뾰족 후드 · 흰 수염 · 룬 스태프 · 오브 (23관절 + 5소켓 공통 리그) */
'use strict';

CHAR.build_mage = function (rig, add, addW) {
  const JW = rig.JW;

  /* ═══════════════════════ ROBE UPPER (Chest) ═══════════════════════ */
  const robeUpper = [
    { y: 1.050, rx: 0.176, rz: 0.136, z: 0.000, n: 2.4 },
    { y: 1.120, rx: 0.180, rz: 0.139, z: 0.000, n: 2.4 },
    { y: 1.200, rx: 0.188, rz: 0.146, z: 0.003, n: 2.45 },
    { y: 1.300, rx: 0.200, rz: 0.156, z: 0.006, n: 2.5 },
    { y: 1.390, rx: 0.208, rz: 0.162, z: 0.008, n: 2.5 },
    { y: 1.470, rx: 0.206, rz: 0.157, z: 0.006, n: 2.45 },
    { y: 1.540, rx: 0.188, rz: 0.144, z: 0.003, n: 2.35 },
    { y: 1.590, rx: 0.140, rz: 0.112, z: 0.000, n: 2.15 },
    { y: 1.614, rx: 0.106, rz: 0.092, z: 0.000, n: 2.0 }
  ];
  addW('Chest', 'clothArcane', G_smooth(G_loft(robeUpper, 28, { uTile: 3.0, vTile: 4.2 }), { tag: 'robe' }), '로브 상의 (흉부)');
  // dark under-robe collar visible at the neckline
  addW('Chest', 'clothBlack', G_loft([
    { y: 1.585, rx: 0.118, rz: 0.100, z: 0.002, n: 2.15 },
    { y: 1.625, rx: 0.104, rz: 0.092, z: 0.004, n: 2.05 },
    { y: 1.662, rx: 0.092, rz: 0.086, z: 0.006, n: 2.0 }
  ], 22, { uTile: 2.2, vTile: 0.8 }), '속 로브 깃 (검정)');
  // front stole: two gold-bordered arcane bands running from collar to hem (Chest part)
  [-1, 1].forEach(function (sgn) {
    const off = sgn * 0.105;
    addW('Chest', 'clothArcane', G_patch(function (u, v) {
      const a = Math.PI / 2 + off + (u - 0.5) * 0.085;
      const y = lerp(1.600, 1.062, v);
      const p = loftPoint(robeUpper, Math.min(1.60, Math.max(1.06, y)), a, 0.012);
      return [p[0], y, p[2]];
    }, 4, 14, { thick: 0.012, uTile: 0.5, vTile: 2.6, flip: false }), '로브 앞 스톨 (상)');
    addW('Chest', 'brass', G_tube(function () {
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const y = lerp(1.596, 1.066, i / 12);
        const a = Math.PI / 2 + off + sgn * 0.052;
        pts.push(loftPoint(robeUpper, y, a, 0.020));
      }
      return pts;
    }(), 0.0042, { seg: 22, rad: 5, uTile: 4, vTile: 1 }), '스톨 금테 (상)');
  });
  // brass rune clasps across the chest (3 small diamond studs on the stole edges)
  {
    const rv = [];
    [1.52, 1.40, 1.28, 1.16].forEach(function (y) {
      const p = loftPoint(robeUpper, y, Math.PI / 2, 0.012);
      const g = G_rivet(0.0085);
      orientRivet(g, p[0], p[1], p[2], 0, 0.1, 1);
      rv.push(g);
    });
    addW('Chest', 'brass', mergeGeos(rv), '로브 앞 황동 단추');
  }

  /* ═══════════════════════ SHOULDER MANTLE / CAPELET (Chest) ═══════════════════════ */
  addW('Chest', 'clothArcane', G_band({
    a0: 0, a1: TAU, yTop: 1.606, yBotFn: function (a) { return 1.432 + 0.026 * Math.sin(a * 5 + 0.4) + 0.010 * Math.sin(a * 11); },
    rxTop: 0.126, rzTop: 0.106, rxBot: 0.240, rzBot: 0.188, thick: 0.016, nu: 40, nv: 7, uTile: 4.2, vTile: 1.2
  }), '어깨 망토 (케이프릿)');
  addW('Chest', 'brass', G_tube(bandRimPts(0, TAU, function (a) { return 1.436 + 0.026 * Math.sin(a * 5 + 0.4) + 0.010 * Math.sin(a * 11); }, 0.241, 0.189, 44, 0, 0), 0.0062, { closed: true, seg: 60, rad: 6, uTile: 12, vTile: 1 }), '케이프릿 금테');
  // collar crescent + arcane gem clasp
  addW('Chest', 'brass', G_torus(0.095, 0.0085, 7, 30, Math.PI * 1.2).rotateX(Math.PI / 2).rotateY(-Math.PI * 0.1).translate(0, 1.648, 0.010), '깃 금테 크레센트');
  {
    const cls = G_frame(0.070, 0.058, 0.010, 0.014, 0.016);
    place(cls, 0, 1.612, 0.106, -0.25, 0, 0);
    addW('Chest', 'brass', cls, '망토 잠금쇠 (황동)');
    const gem = G_sphere(0.0165, 12, 10); gem.scale(1.0, 1.25, 0.55); gem.translate(0, 1.606, 0.118);
    addW('Chest', 'arcane', gem, '잠금쇠 룬 보석');
    const gemCore = G_sphere(0.0075, 8, 6); gemCore.scale(1, 1.2, 0.6); gemCore.translate(0, 1.606, 0.124);
    addW('Chest', 'arcaneCore', gemCore, '보석 코어');
  }

  /* ═══════════════════════ WAIST — sash · gold cord · tome · scroll case (Pelvis/Spine) ═══════════════════════ */
  addW('Spine', 'clothArcane', G_loft([
    { y: 1.020, rx: 0.184, rz: 0.143, n: 2.4 },
    { y: 1.060, rx: 0.180, rz: 0.139, n: 2.4 },
    { y: 1.100, rx: 0.176, rz: 0.136, n: 2.4 }
  ], 26, { uTile: 3.0, vTile: 0.8 }), '로브 허리 (Spine)');
  addW('Pelvis', 'clothBlack', G_band({
    a0: 0, a1: TAU, yTop: 1.098, yBot: 1.036, rxTop: 0.180, rzTop: 0.140, rxBot: 0.188, rzBot: 0.147,
    thick: 0.014, nu: 32, nv: 3, uTile: 6, vTile: 0.4
  }), '허리 끈 띠 (검정 천)');
  // twisted gold cord (two brass tubes wrapping the waist)
  [1.078, 1.058].forEach(function (y, i) {
    addW('Pelvis', 'brass', G_tube(ellipsePts(0, y, 0, 0.190 + i * 0.002, 0.148 + i * 0.002, 30), 0.0082, { closed: true, seg: 48, rad: 6, uTile: 10, vTile: 1 }), '금실 벨트 코드');
  });
  {
    const knot = G_sphere(0.022, 10, 8); knot.scale(1.1, 0.9, 0.7); knot.translate(0.052, 1.066, 0.156);
    addW('Pelvis', 'brass', knot, '금실 매듭');
    [-1, 1].forEach(function (sg) {
      addW('Pelvis', 'brass', G_taper([[0.052 + sg * 0.012, 1.055, 0.158], [0.060 + sg * 0.022, 0.990, 0.160], [0.064 + sg * 0.026, 0.920, 0.152], [0.062 + sg * 0.028, 0.868, 0.142]], function (t) { return 0.0075 * (1 - 0.25 * t) * (0.8 + 0.3 * Math.sin(t * 9)); }, { seg: 14, rad: 6, uTile: 2, vTile: 1.4, capStart: true, capEnd: true }), '금실 술 장식');
    });
  }
  // spell tome hanging at the left hip
  {
    const yaw = 0.72;
    const cover = G_roundBox(0.118, 0.156, 0.040, 0.010, { bevel: 0.006, tile: 6 });
    place(cover, 0.162, 0.930, 0.062, 0.08, yaw, 0.10);
    addW('Pelvis', 'leatherDark', cover, '마법서 표지 (가죽)');
    const pages = G_roundBox(0.106, 0.144, 0.032, 0.006, { bevel: 0.003, tile: 6 });
    place(pages, 0.162, 0.928, 0.062, 0.08, yaw, 0.10);
    pages.translate(Math.sin(yaw) * 0.008, 0, Math.cos(yaw) * 0.008);
    addW('Pelvis', 'linen', pages, '마법서 책장');
    // brass book corners
    [[-0.048, 0.064], [0.048, 0.064], [-0.048, -0.064], [0.048, -0.064]].forEach(function (c) {
      const cn = G_rivet(0.012);
      cn.translate(c[0], c[1], 0.022);
      cn.rotateY(yaw);
      cn.translate(0.162, 0.930, 0.062);
      addW('Pelvis', 'brass', cn, '마법서 금장 못');
    });
    const clasp = G_roundBox(0.030, 0.052, 0.014, 0.006, { bevel: 0.003, tile: 9 });
    clasp.rotateY(yaw);
    clasp.translate(0.162 + Math.sin(yaw + Math.PI / 2) * 0.0 - 0.0, 0.938, 0.062 + 0.040);
    clasp.rotateX(0); clasp.translate(Math.sin(yaw) * 0.026, 0, Math.cos(yaw) * 0.026);
    addW('Pelvis', 'brass', clasp, '마법서 잠금쇠');
    // strap to belt
    addW('Pelvis', 'leatherDark', G_tube([[0.150, 1.050, 0.110], [0.156, 1.000, 0.090], [0.162, 0.985, 0.070]], 0.0090, { seg: 10, rad: 6, uTile: 3, vTile: 0.6 }), '마법서 걸이끈');
  }
  // scroll case on right back hip
  {
    const sc = G_lathe([[0.026, 0.0], [0.032, 0.014], [0.032, 0.190], [0.026, 0.204]], 14, { uTile: 1.4, vTile: 1.4, capTop: true, capBot: true });
    sc.rotateZ(0.42); sc.rotateY(0.35); sc.translate(-0.176, 0.955, -0.090);
    addW('Pelvis', 'leather', sc, '주문서 통 (가죽 원통)');
    const cap1 = G_torus(0.032, 0.0055, 6, 16); cap1.rotateX(Math.PI / 2); cap1.rotateZ(0.42); cap1.rotateY(0.35); cap1.translate(-0.176 + 0.021, 0.955 + 0.196, -0.090 - 0.014);
    addW('Pelvis', 'brass', cap1, '주문서 통 뚜껑 테');
    const cap2 = G_torus(0.032, 0.0055, 6, 16); cap2.rotateX(Math.PI / 2); cap2.rotateZ(0.42); cap2.rotateY(0.35); cap2.translate(-0.176 + 0.021, 0.955 + 0.196, -0.090 - 0.014);
    addW('Pelvis', 'brass', cap2, '주문서 통 뚜껑 테 2');
  }

  /* ═══════════════════════ ROBE SKIRT — split front, flared, gold hem (Pelvis) ═══════════════════════ */
  const skirtYBot = function (a) { return 0.412 + 0.022 * Math.sin(a * 6 + 0.5) + 0.008 * Math.sin(a * 13); };
  addW('Pelvis', 'clothArcane', G_smooth(G_band({
    a0: 0.17, a1: TAU - 0.17, yTopFn: function (a) { return 1.052; }, yBotFn: skirtYBot,
    rxTop: 0.186, rzTop: 0.146, rxBot: 0.282, rzBot: 0.238, thick: 0.015, nu: 44, nv: 10,
    rFn: function (a, v) { return 1 + 0.020 * Math.sin(a * 7 + v * 2.5) * (0.3 + 0.7 * v); },
    uTile: 5.2, vTile: 2.6
  }), { tag: 'robe' }), '로브 스커트 (앞 트임 · 긴 자락)');
  addW('Pelvis', 'brass', G_tube(bandRimPts(0.17, TAU - 0.17, skirtYBot, 0.284, 0.240, 46, 0, 0), 0.0075, { seg: 70, rad: 6, uTile: 14, vTile: 1 }), '스커트 밑단 금테');
  // front stole continues down the skirt edges (left/right of the split)
  [0.17, TAU - 0.17].forEach(function (a0) {
    addW('Pelvis', 'clothArcane', G_patch(function (u, v) {
      const a = a0 + (a0 < 1 ? 1 : -1) * (0.02 + (u - 0.5) * 0.10);
      const y = lerp(1.046, skirtYBot(a) + 0.012, v);
      const rr = lerp(0.190, 0.286, Math.pow(v, 1.05));
      const rzr = lerp(0.150, 0.242, Math.pow(v, 1.05));
      const m = 1 + 0.020 * Math.sin(a * 7 + v * 2.5) * (0.3 + 0.7 * v);
      return [Math.sin(a) * rr * m, y, Math.cos(a) * rzr * m];
    }, 4, 10, { thick: 0.013, uTile: 0.5, vTile: 2.2, flip: true }), '스톨 자락 (스커트 앞)');
  });
  // under-skirt dark lining glimpsed in the front split
  addW('Pelvis', 'clothBlack', G_band({
    a0: -0.55, a1: 0.55, yTop: 1.030, yBot: 0.560,
    rxTop: 0.168, rzTop: 0.132, rxBot: 0.214, rzBot: 0.170, thick: 0.010, nu: 14, nv: 5, uTile: 2.4, vTile: 1.6
  }), '속 로브 앞자락 (검정)');

  /* ═══════════════════════ NECK + HEAD + LONG WHITE BEARD + TALL HOOD ═══════════════════════ */
  addW('Neck', 'skin', G_loft([
    { y: 1.560, rx: 0.062, rz: 0.060, z: 0.006, n: 2.2 },
    { y: 1.620, rx: 0.056, rz: 0.057, z: 0.008, n: 2.2 },
    { y: 1.680, rx: 0.058, rz: 0.062, z: 0.010, n: 2.2 }
  ], 18, { uTile: 1.4, vTile: 1.0 }), '목');
  CHAR.buildFace(addW, { beard: 'long', hairMat: 'hairWhite', browMat: 'hairWhite', irisMat: 'irisArcane', beardMat: 'hairWhite', eyeShadow: true });
  // white temple locks peeking from the hood
  [-1, 1].forEach(function (sgn) {
    addW('Head', 'hairWhite', G_taper([[sgn * 0.070, 1.842, 0.062], [sgn * 0.082, 1.800, 0.062], [sgn * 0.086, 1.760, 0.052], [sgn * 0.080, 1.722, 0.046]], function (t) {
      return 0.013 * (0.75 + 0.3 * Math.sin(t * Math.PI)) * Math.pow(1 - t * 0.55, 0.8);
    }, { seg: 10, rad: 6, uTile: 0.3, vTile: 0.5, capStart: true, capEnd: true }), '흰 관자머리 가닥');
  });

  /* ── tall pointed arcane hood (HelmetSocket) ── */
  {
    const aOpen = 1.15;
    const hoodFn = function (u, v) {
      const k = 1 - smooth(0.0, 0.48, v);
      const aS = aOpen - 0.28 * k;
      const a = lerp(aS, TAU - aS, u);
      const edge = Math.pow(Math.abs(2 * u - 1), 1.5);
      const yTop = 1.838;
      const yBot = 1.500 + 0.112 * edge;
      const y = lerp(yTop, yBot, v);
      const flare = 1 + 0.050 * edge * (0.3 + 0.7 * v);
      const vv = Math.pow(v, 0.8);
      const topRound = 0.90 + 0.10 * smooth(0.0, 0.16, v);   /* v4.2 — hood rim rounding (3/4 view) */
      const rx = lerp(0.094, lerp(0.128, 0.124, smooth(0.60, 1.0, v)), vv) * flare * topRound;
      const rz = lerp(0.108, lerp(0.140, 0.136, smooth(0.60, 1.0, v)), vv) * flare * topRound;
      const fwd = 0.026 * edge * Math.pow(v, 1.2);
      return [Math.sin(a) * rx, y, 0.016 + Math.cos(a) * (rz + fwd)];
    };
    addW('HelmetSocket', 'clothArcane', G_patch(hoodFn, 32, 10, {
      thick: 0.017, thickFn: function (u, v) { return 0.55 + 0.45 * smooth(0, 0.10, Math.min(u, 1 - u)) * (0.5 + 0.5 * v); },
      uTile: 3.0, vTile: 2.0, flip: true
    }), '마법사 후드 (옆·뒤)');
    // inner hood shadow veil behind the head
    addW('HelmetSocket', 'darkSoft', G_sphere(0.098, 12, 10).scale(1.02, 1.08, 0.55).translate(0, 1.77, -0.020), '후드 안쪽 그늘');
    // gold-trimmed rim around the face opening
    const rimPts = [];
    for (let i = 0; i <= 18; i++) { const p = hoodFn(0, i / 18); rimPts.push([p[0], p[1], p[2] + 0.005]); }
    for (let i = 1; i <= 18; i++) { const p = hoodFn(1, 1 - i / 18); rimPts.push([p[0], p[1], p[2] + 0.005]); }
    addW('HelmetSocket', 'brass', G_taper(rimPts, function (t) { return 0.0105 * (0.8 + 0.3 * Math.sin(t * Math.PI)); }, { seg: 40, rad: 7, uTile: 8, vTile: 1.4, capStart: true, capEnd: true }), '후드 얼굴 금테');
    // tall crown — v4.2 rounded cosine dome (pure-ellipse sections, 10 rings)
    addW('HelmetSocket', 'clothArcane', G_smooth(G_loft(CHAR.hoodCrownRings(1.824, 1.978, 0.103, 0.118, 0.016, -0.078, 10, 0.032, 0.042), 30, { uTile: 2.6, vTile: 1.6, capTop: true }), { tag: 'hood' }), '후드 높은 정수리 (라운딩)');
    // long drooping wizard peak
    addW('HelmetSocket', 'clothArcane', G_taper([[0, 1.956, -0.066], [0, 1.978, -0.150], [0, 1.958, -0.248], [0, 1.902, -0.330], [0, 1.830, -0.372]], function (t) {
      return 0.034 * (1 - 0.88 * Math.pow(t, 1.05)) + 0.005;
    }, { seg: 16, rad: 8, uTile: 2.4, vTile: 1.6, capStart: true, capEnd: true }), '후드 뾰족 꼬리 (위저드 피크)');
    // brass peak band + rune gem on the brow of the hood
    const band = G_torus(0.036, 0.0055, 6, 18); band.rotateX(Math.PI / 2); band.translate(0, 1.945, -0.120);
    addW('HelmetSocket', 'brass', band, '후드 꼬리 금테');
    const pin = G_sphere(0.0115, 10, 8); pin.scale(1.0, 1.3, 0.55); pin.translate(0, 1.842, 0.118);
    addW('HelmetSocket', 'brass', pin, '후드 이마 금장식');
    const pinGem = G_sphere(0.0062, 8, 6); pinGem.scale(1, 1.2, 0.6); pinGem.translate(0, 1.842, 0.125);
    addW('HelmetSocket', 'arcaneCore', pinGem, '후드 이마 룬');
  }

  /* ═══════════════════════ LONG ARCANE CAPE (Cape_0 → Cape_1 → Cape_2) with gold hem ═══════════════════════ */
  function mageCapePoint(t, u) {
    const s = (u - 0.5) * 2;
    const w = 0.240 + 0.090 * t + 0.018 * Math.sin(t * 5.0);
    let x = s * w;
    x *= 1 - 0.050 * (0.3 + 0.7 * t) * (0.5 + 0.5 * Math.sin(s * 4.4 + 0.5 + t * 1.5));
    let y = -t * 1.14;
    let z = -0.008 - 0.020 * t - 0.070 * t * t;
    z += 0.038 * Math.sin(t * Math.PI * 1.25 + 0.25) * (0.25 + 0.75 * t);
    const amp = 0.018 + 0.026 * t;
    z += amp * (Math.sin(s * 4.5 + 0.5 + t * 1.5) + 0.44 * Math.sin(s * 8.8 + 2.0 - t * 1.2));
    z -= 0.014 * Math.pow(Math.abs(s), 3) * t;
    const topK = Math.max(0, 1 - t * 6);
    y += 0.052 * Math.pow(Math.abs(s), 1.4) * topK;
    z += 0.040 * Math.pow(Math.abs(s), 2.6) * topK;
    return [x, y, z];
  }
  add('Cape_0', 'clothArcane', G_sheet(function (u, v) { return mageCapePoint(lerp(0.0, 0.365, v), u); }, 26, 12, { uTile: 2.4, vTile: 1.6 }), '마법 망토 상단 (Cape_0)');
  add('Cape_1', 'clothArcane', G_sheet(function (u, v) { const p = mageCapePoint(lerp(0.325, 0.70, v), u); p[1] += 0.34; return p; }, 26, 12, { uTile: 2.4, vTile: 1.6 }), '마법 망토 중단 (Cape_1)');
  add('Cape_2', 'clothArcane', G_sheet(function (u, v) { const t = lerp(0.66, 1.0 + 0.03 * Math.sin(u * Math.PI * 3), v); const p = mageCapePoint(t, u); p[1] += 0.68; return p; }, 30, 12, { uTile: 2.4, vTile: 1.8 }), '마법 망토 하단 (Cape_2)');
  // gold hem trim along the bottom edge (Cape_2 local)
  {
    const pts = [];
    for (let i = 0; i <= 26; i++) {
      const u = i / 26;
      const p = mageCapePoint(1.0 + 0.03 * Math.sin(u * Math.PI * 3), u);
      pts.push([p[0], p[1] + 0.68 - 0.004, p[2] + 0.006]);
    }
    add('Cape_2', 'brass', G_taper(pts, function (t) { return 0.0085 * (0.8 + 0.25 * Math.sin(t * Math.PI)); }, { seg: 34, rad: 6, uTile: 12, vTile: 1, capStart: true, capEnd: true }), '마법 망토 금테');
    // rune medallion rows just above the hem
    const rv = [];
    for (let i = 0; i < 9; i++) {
      const u = (i + 0.5) / 9;
      const p = mageCapePoint(0.93 + 0.02 * Math.sin(u * Math.PI * 3), u);
      const g = G_rivet(0.0078);
      orientRivet(g, p[0], p[1] + 0.68, p[2] - 0.006, 0, 0.15, -1);
      rv.push(g);
    }
    add('Cape_2', 'brass', mergeGeos(rv), '마법 망토 룬 장식');
  }
  add('Cape_0', 'clothArcane', G_tube([[-0.235, 0.050, 0.030], [-0.145, 0.062, 0.000], [-0.05, 0.056, -0.014], [0.05, 0.056, -0.014], [0.145, 0.062, 0.000], [0.235, 0.050, 0.030]], 0.020, { seg: 28, rad: 8, uTile: 3, vTile: 0.5 }), '망토 어깨 롤');

  /* ═══════════════════════ SHOULDERS · ARMS · LEGS ═══════════════════════ */
  CHAR.buildLeatherPauldron(add, addW, { mat: 'clothArcane', trim: 'brass', label: '로브 어깨 가드' });
  CHAR.buildSoftArm(add, addW, {
    sleeveMat: 'clothArcane', foreMat: 'clothArcane', bell: true, trimMat: 'brass',
    handMat: 'skin', handCurl: 0.42, handLabel: '손 (손등)'
  });
  CHAR.buildSoftLeg(add, addW, {
    pantsMat: 'clothBlack', bootMat: 'leatherDark', strapMat: 'leatherDark', soleMat: 'leatherDark',
    tallBoot: true, bootCuff: true, kneePad: false, toeCap: 'brass'
  });
  // brass rune anklets over the boot cuffs
  [-1, 1].forEach(function (sgn) {
    const g = G_torus(0.084, 0.0065, 6, 22); g.rotateX(Math.PI / 2); g.translate(sgn * 0.105, 0.0, 0);
    // attach to shin node in its local frame (knee origin): place at y=+0.02
    g.translate(0, 0.004, 0);
  });

  /* ═══════════════════════ RUNE STAFF (on R_SwordSocket) ═══════════════════════ */
  {
    // gnarled yew shaft from −0.78 (ferrule) to +0.92 (crown)
    add('R_SwordSocket', 'yew', G_taper([[0, -0.78, 0], [0, -0.52, 0.010], [0, -0.22, -0.012], [0, 0.12, 0.010], [0, 0.46, -0.010], [0, 0.72, 0.012], [0, 0.92, 0.000]], function (t) {
      return 0.0185 - 0.0035 * t + 0.0032 * Math.sin(t * 17.0) + 0.0020 * Math.sin(t * 41.0);
    }, { seg: 40, rad: 8, uTile: 1.4, vTile: 5.0, capStart: true, capEnd: true }), '룬 스태프 자루 (고목)');
    // leather grip wrap
    add('R_SwordSocket', 'leatherDark', G_loft([
      { y: -0.105, rx: 0.0215, rz: 0.0215, n: 2.0 },
      { y: -0.020, rx: 0.0225, rz: 0.0225, n: 2.0 },
      { y: 0.090, rx: 0.0220, rz: 0.0220, n: 2.0 },
      { y: 0.128, rx: 0.0210, rz: 0.0210, n: 2.0 }
    ], 14, { uTile: 1.4, vTile: 1.6 }), '스태프 가죽 그립');
    // brass bands
    [-0.560, -0.210, 0.300, 0.760].forEach(function (y, i) {
      const rr = 0.0215 - 0.0012 * (y + 0.78) * 0.6;
      const b = G_torus(0.0235 + 0.002 * (i % 2), 0.0052, 6, 18); b.rotateX(Math.PI / 2); b.translate(0, y, 0.0);
      add('R_SwordSocket', 'brass', b, '스태프 황동 테');
    });
    // ferrule spike
    add('R_SwordSocket', 'brass', G_taper([[0, -0.775, 0], [0, -0.820, 0], [0, -0.875, 0]], function (t) { return 0.0185 * (1 - 0.75 * t); }, { seg: 8, rad: 8, uTile: 1.2, vTile: 0.6, capStart: true, capEnd: true }), '스태프 끝 황동 촉');
    // crown collar
    add('R_SwordSocket', 'brass', G_loft([
      { y: 0.900, rx: 0.026, rz: 0.026, n: 2.2 },
      { y: 0.928, rx: 0.036, rz: 0.036, n: 2.3 },
      { y: 0.952, rx: 0.032, rz: 0.032, n: 2.2 }
    ], 16, { uTile: 1.4, vTile: 0.8 }), '스태프 오브 받침 (황동)');
    // 4 brass talons cradling the orb
    for (let k = 0; k < 4; k++) {
      const ang = k * TAU / 4 + 0.4;
      const pts = [[0.026, 0.945, 0], [0.056, 0.990, 0], [0.058, 1.040, 0], [0.034, 1.078, 0], [0.014, 1.090, 0]];
      const g = G_taper(pts, function (t) { return 0.0085 * (1 - 0.62 * t) + 0.0015; }, { seg: 14, rad: 6, uTile: 1.4, vTile: 0.8, capStart: true, capEnd: true });
      g.rotateY(ang);
      add('R_SwordSocket', 'brass', g, '오브 발톱 장식 ' + (k + 1));
    }
    // the orb: emissive textured crystal + bright core + additive halo
    const orb = G_sphere(0.058, 20, 16);
    orb.translate(0, 1.010, 0);
    add('R_SwordSocket', 'arcane', orb, '스태프 오브 (룬 수정)');
    const core = G_sphere(0.030, 12, 10);
    core.translate(0, 1.010, 0);
    add('R_SwordSocket', 'arcaneCore', core, '오브 코어');
    const halo = G_sphere(0.088, 16, 12);
    halo.translate(0, 1.010, 0);
    add('R_SwordSocket', 'arcaneHalo', halo, '오브 후광');
    // orbiting brass rune ring
    const ring = G_torus(0.074, 0.0048, 6, 26);
    ring.rotateX(0.9); ring.rotateZ(0.3); ring.translate(0, 1.010, 0);
    add('R_SwordSocket', 'brass', ring, '오브 궤도 룬링');
  }

  /* ═══════════════════════ FLOATING ORB above left palm (on L_ShieldSocket) ═══════════════════════ */
  {
    const orb = G_sphere(0.040, 16, 12);
    add('L_ShieldSocket', 'arcane', orb, '왼손 오브 (룬 수정)');
    const core = G_sphere(0.020, 10, 8);
    add('L_ShieldSocket', 'arcaneCore', core, '왼손 오브 코어');
    const halo = G_sphere(0.062, 14, 10);
    add('L_ShieldSocket', 'arcaneHalo', halo, '왼손 오브 후광');
    const ring = G_torus(0.052, 0.0038, 6, 22);
    ring.rotateX(1.05); ring.rotateY(0.4);
    add('L_ShieldSocket', 'brass', ring, '왼손 오브 룬링');
    // small brass cage brackets under the orb
    for (let k = 0; k < 3; k++) {
      const ang = k * TAU / 3 + 0.5;
      const g = G_taper([[0.020, -0.040, 0], [0.038, -0.026, 0], [0.044, -0.004, 0]], function (t) { return 0.0058 * (1 - 0.4 * t); }, { seg: 8, rad: 6, uTile: 1, vTile: 0.5, capStart: true, capEnd: true });
      g.rotateY(ang);
      add('L_ShieldSocket', 'brass', g, '오브 받침 발톱 ' + (k + 1));
    }
  }
};

/* ══════════ 35_assassin.js ══════════ */
/* 다크초코 3D 엔진 v4.1 — ASSASSIN (암살자): 흑철 경갑 · 두건과 얼굴 가리개 · 찢긴 어둠 망토 · 쌍단검 (23관절 + 5소켓 공통 리그) */
'use strict';

CHAR.build_assassin = function (rig, add, addW) {
  const JW = rig.JW;

  /* ═══════════════════════ TORSO — fitted dark leather cuirass + dark-steel chest plate ═══════════════════════ */
  const bodyRings = [
    { y: 1.050, rx: 0.160, rz: 0.124, z: 0.000, n: 2.4 },
    { y: 1.100, rx: 0.164, rz: 0.127, z: 0.000, n: 2.4 },
    { y: 1.180, rx: 0.172, rz: 0.134, z: 0.003, n: 2.45 },
    { y: 1.280, rx: 0.184, rz: 0.144, z: 0.006, n: 2.5 },
    { y: 1.380, rx: 0.194, rz: 0.151, z: 0.008, n: 2.5 },
    { y: 1.470, rx: 0.194, rz: 0.147, z: 0.006, n: 2.45 },
    { y: 1.540, rx: 0.176, rz: 0.134, z: 0.003, n: 2.35 },
    { y: 1.588, rx: 0.130, rz: 0.104, z: 0.000, n: 2.15 },
    { y: 1.612, rx: 0.100, rz: 0.086, z: 0.000, n: 2.0 }
  ];
  addW('Chest', 'leatherDark', G_loft(bodyRings, 28, { uTile: 3.0, vTile: 4.2 }), '흑가죽 몸통 갑옷');
  // dark-steel chest plate (V-neck cut)
  addW('Chest', 'steelDark', G_band({
    a0: -0.94, a1: 0.94, yTopFn: function (a) { return 1.530 - 0.070 * Math.exp(-a * a * 3.2) + 0.014 * Math.pow(Math.abs(a) / 0.94, 2);
    },
    yBotFn: function (a) { return 1.215 + 0.045 * Math.pow(Math.abs(a) / 0.94, 1.8); },
    rxTop: 0.190, rzTop: 0.149, rxBot: 0.178, rzBot: 0.138, thick: 0.013, nu: 24, nv: 6, uTile: 2.4, vTile: 1.6
  }), '흑철 흉판 (브이넥)');
  addW('Chest', 'steelDark', G_tube(function () {
    const pts = [];
    for (let i = 0; i <= 18; i++) {
      const a = lerp(-0.94, 0.94, i / 18);
      const yT = 1.530 - 0.070 * Math.exp(-a * a * 3.2) + 0.014 * Math.pow(Math.abs(a) / 0.94, 2);
      pts.push([Math.sin(a) * 0.191, yT, 0.004 + Math.cos(a) * 0.150]);
    }
    return pts;
  }(), 0.0058, { seg: 24, rad: 6, uTile: 6, vTile: 1 }), '흉판 상단 테두리');
  addW('Chest', 'steelDark', G_tube(bandRimPts(-0.94, 0.94, function (a) { return 1.215 + 0.045 * Math.pow(Math.abs(a) / 0.94, 1.8); }, 0.179, 0.139, 16, 0, 0.004), 0.0058, { seg: 24, rad: 6, uTile: 6, vTile: 1 }), '흉판 하단 테두리');
  // brass accent rivets on the chest plate corners
  {
    const rv = [];
    [-0.72, 0.72].forEach(function (a) {
      [[1.50, 0.189, 0.148], [1.25, 0.181, 0.141]].forEach(function (d) {
        const g = G_rivet(0.0078);
        orientRivet(g, Math.sin(a) * d[1], d[0], 0.004 + Math.cos(a) * d[2], Math.sin(a), 0.1, Math.cos(a));
        rv.push(g);
      });
    });
    addW('Chest', 'brass', mergeGeos(rv), '흉판 황동 리벳');
  }
  // shoulder harness straps (leather) over the upper chest to the back
  [-1, 1].forEach(function (sgn) {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const v = i / 10;
      const a = lerp(-0.52, 0.52, v) + (sgn < 0 ? Math.PI : 0);
      const y = 1.556 + 0.050 * Math.sin(v * Math.PI);
      const R = interpRing(bodyRings, Math.min(1.588, y));
      pts.push([Math.sin(a) * (R.rx + 0.010), Math.min(1.606, y + 0.004), (R.z || 0) + Math.cos(a) * (R.rz + 0.010)]);
    }
    addW('Chest', 'leatherDark', G_taper(pts, function (t) { return 0.014 * (0.85 + 0.3 * Math.sin(t * Math.PI)); }, { seg: 14, rad: 7, uTile: 3, vTile: 0.8, capStart: true, capEnd: true }), '어깨 하네스 가죽 끈');
    // strap buckles on the front
    const pb = [sgn * 0.112, 1.545, 0.126];
    const bk = G_frame(0.032, 0.028, 0.007, 0.010, 0.006);
    place(bk, pb[0], pb[1], pb[2], 0.32, sgn * 0.6, 0);
    addW('Chest', 'brass', bk, '하네스 버클');
  });

  /* ═══════════════════════ NECK SCARF (clothBlack) + collar ═══════════════════════ */
  addW('Chest', 'clothBlack', G_loft([
    { y: 1.565, rx: 0.114, rz: 0.104, z: 0.004, n: 2.05, fn: function (a) { return 1 + 0.030 * Math.sin(a * 5 + 0.4); } },
    { y: 1.600, rx: 0.124, rz: 0.114, z: 0.003, n: 2.05, fn: function (a) { return 1 + 0.050 * Math.sin(a * 5 + 0.9); } },
    { y: 1.636, rx: 0.118, rz: 0.106, z: 0.002, n: 2.0, fn: function (a) { return 1 + 0.040 * Math.sin(a * 4 + 2.2); } },
    { y: 1.662, rx: 0.100, rz: 0.090, z: 0.002, n: 2.0 }
  ], 26, { uTile: 3.0, vTile: 0.9 }), '어둠 스카프 감김');
  // dangling scarf tail over the left shoulder
  addW('Chest', 'clothBlack', G_sheet(function (u, v) {
    const w = lerp(0.070, 0.030, v);
    const cx = 0.115 + 0.020 * v;
    const x = cx + (u - 0.5) * w;
    const y = lerp(1.640, 1.330, v);
    const R = interpRing(bodyRings, Math.max(1.07, Math.min(1.50, y)));
    const k = clamp(1 - Math.pow((x - 0.06) / (R.rx + 0.06), 2), 0.2, 1);
    return [x, y, (R.z || 0) + R.rz * Math.sqrt(k) + 0.022 + 0.010 * Math.sin(u * 5 + v * 6)];
  }, 6, 8, { uTile: 0.8, vTile: 1.2 }), '스카프 자락 (왼 어깨)');

  /* ═══════════════════════ WAIST — leather band · belt · pouches · throwing knives (Spine/Pelvis) ═══════════════════════ */
  addW('Spine', 'leatherDark', G_loft([
    { y: 1.010, rx: 0.172, rz: 0.134, n: 2.4 },
    { y: 1.055, rx: 0.168, rz: 0.130, n: 2.4 },
    { y: 1.098, rx: 0.164, rz: 0.127, n: 2.4 }
  ], 26, { uTile: 3.0, vTile: 0.9 }), '복부 가죽 갑옷 (Spine)');
  // layered leather lame rings on the abdomen
  [1.048, 1.016].forEach(function (y, i) {
    addW('Spine', 'leatherDark', G_tube(ellipsePts(0, y, 0, 0.176 + i * 0.004, 0.137 + i * 0.004, 24), 0.0055, { closed: true, seg: 36, rad: 6, uTile: 8, vTile: 1 }), '복부 가죽 라메 테');
  });
  addW('Pelvis', 'leatherDark', G_band({
    a0: 0, a1: TAU, yTop: 1.086, yBot: 1.040, rxTop: 0.176, rzTop: 0.137, rxBot: 0.181, rzBot: 0.141,
    thick: 0.013, nu: 32, nv: 3, uTile: 7, vTile: 0.3
  }), '허리 가죽 벨트');
  CHAR._buckle(addW, 'Pelvis', 0.0, 1.062, 0.150, 0, 0.062, 0.050, 'steelDark', 'steelDark', '벨트 버클');
  // belt studs
  {
    const rv = [];
    [-0.55, -0.30, 0.30, 0.55, 1.1, -1.1, 2.2, -2.2].forEach(function (a) {
      const g = G_rivet(0.0072);
      orientRivet(g, Math.sin(a) * 0.179, 1.063, Math.cos(a) * 0.139, Math.sin(a), 0.1, Math.cos(a));
      rv.push(g);
    });
    addW('Pelvis', 'brass', mergeGeos(rv), '벨트 황동 스터드');
  }
  CHAR._pouch(addW, 'Pelvis', -0.128, 0.996, 0.108, -0.72, 0.070, 0.084, 0.040, 'leatherDark', 'steelDark', '가죽 주머니 (우)');
  CHAR._pouch(addW, 'Pelvis', 0.132, 0.998, 0.100, 0.78, 0.054, 0.070, 0.034, 'leatherDark', 'steelDark', '가죽 주머니 (좌)');
  // two throwing knives tucked at the back of the belt
  [-0.16, 0.16].forEach(function (x) {
    const hilt = G_taper([[x * 0.6, 1.080, -0.146], [x * 0.8, 1.125, -0.150], [x, 1.165, -0.148]], function (t) { return 0.011 * (0.8 + 0.3 * t); }, { seg: 8, rad: 6, uTile: 1.2, vTile: 0.4, capStart: true, capEnd: true });
    addW('Pelvis', 'leatherDark', hilt, '투척 나이프 손잡이');
    const pom = G_sphere(0.0115, 8, 6); pom.translate(x, 1.170, -0.148);
    addW('Pelvis', 'brass', pom, '투척 나이프 폼멜');
    void hilt; void pom;
  });

  /* ═══════════════════════ TABARD + TASSETS ═══════════════════════ */
  // front & back dark cloth tabard with pointed hem
  addW('Pelvis', 'clothBlack', G_sheet(function (u, v) {
    const phi = (u - 0.5) * 1.15;
    const rx = lerp(0.176, 0.198, v), rz = lerp(0.137, 0.156, v);
    const y = lerp(1.046, 0.640 + 0.085 * Math.pow(Math.abs(2 * u - 1), 1.6) + 0.014 * Math.sin(u * 13), v);
    const fold = 0.010 * (0.3 + 0.7 * v) * Math.sin(u * 11 + v * 2);
    return [Math.sin(phi) * (rx + fold), y, Math.cos(phi) * (rz + fold)];
  }, 14, 8, { uTile: 1.4, vTile: 1.5, skip: function (u, v) { if (v < 0.78) return false; return Math.sin(u * 37 + 0.8) * Math.sin(v * 22) > 0.80; } }), '앞 어둠 천 타바드 (찢김)');
  addW('Pelvis', 'clothBlack', G_sheet(function (u, v) {
    const phi = Math.PI + (u - 0.5) * 1.15;
    const rx = lerp(0.176, 0.198, v), rz = lerp(0.137, 0.156, v);
    const y = lerp(1.046, 0.660 + 0.075 * Math.pow(Math.abs(2 * u - 1), 1.6) + 0.012 * Math.sin(u * 12), v);
    const fold = 0.010 * (0.3 + 0.7 * v) * Math.sin(u * 10 + v * 2);
    return [Math.sin(phi) * (rx + fold), y, Math.cos(phi) * (rz + fold)];
  }, 14, 8, { uTile: 1.4, vTile: 1.5, skip: function (u, v) { if (v < 0.74) return false; return Math.sin(u * 31 + 1.8) * Math.sin(v * 20) > 0.78; } }), '뒤 어둠 천 타바드 (찢김)');
  // leather tassets at the sides (two lames)
  [1, -1].forEach(function (sgn) {
    const a0 = sgn > 0 ? 0.95 : -1.95, a1 = sgn > 0 ? 1.95 : -0.95;
    addW('Pelvis', 'leatherDark', G_band({
      a0: a0, a1: a1, yTop: 1.044, yBot: 0.912, rxTop: 0.178, rzTop: 0.139, rxBot: 0.192, rzBot: 0.152,
      thick: 0.012, nu: 14, nv: 4, uTile: 1.5, vTile: 1.0
    }), '측면 가죽 태셋 (상)');
    const mid = (a0 + a1) / 2, half = Math.abs(a1 - a0) / 2;
    const yBotFn = function (a) { const f = (a - mid) / half; return 0.790 + 0.030 * f * f; };
    addW('Pelvis', 'leatherDark', G_band({
      a0: a0 + 0.06, a1: a1 - 0.06, yTop: 0.934, yBotFn: yBotFn, rxTop: 0.194, rzTop: 0.154, rxBot: 0.202, rzBot: 0.162,
      thick: 0.012, nu: 14, nv: 4, uTile: 1.5, vTile: 1.0
    }), '측면 가죽 태셋 (하)');
    addW('Pelvis', 'steelDark', G_tube(bandRimPts(a0 + 0.06, a1 - 0.06, yBotFn, 0.203, 0.163, 12, 0, 0), 0.0058, { seg: 22, rad: 6, uTile: 6, vTile: 1 }), '태셋 흑철 테두리');
    const rv = [];
    [0.25, 0.5, 0.75].forEach(function (f) {
      const a = lerp(a0, a1, f);
      const g = G_rivet(0.0072);
      orientRivet(g, Math.sin(a) * 0.194, 0.928, Math.cos(a) * 0.154, Math.sin(a), 0.08, Math.cos(a));
      rv.push(g);
    });
    addW('Pelvis', 'brass', mergeGeos(rv), '태셋 리벳');
  });

  /* ═══════════════════════ NECK + HEAD + MASK + HOOD (HelmetSocket) ═══════════════════════ */
  addW('Neck', 'skin', G_loft([
    { y: 1.560, rx: 0.060, rz: 0.058, z: 0.006, n: 2.2 },
    { y: 1.620, rx: 0.055, rz: 0.056, z: 0.008, n: 2.2 },
    { y: 1.680, rx: 0.057, rz: 0.061, z: 0.010, n: 2.2 }
  ], 18, { uTile: 1.4, vTile: 1.0 }), '목');
  CHAR.buildFace(addW, { beard: 'none', hairMat: 'hair', browMat: 'hair', irisMat: 'iris', eyeShadow: false });
  // cloth face mask (nose bridge → neck), wrapping the lower face
  addW('Head', 'clothBlack', G_patch(function (u, v) {
    const phi = (u - 0.5) * 2.9;
    const ap = Math.abs(phi);
    const yTop = 1.7625 + 0.014 * Math.pow(ap / 1.45, 2) - 0.004 * Math.cos(ap * 7.5);
    const yBot = 1.620 - 0.006 * ap;
    const y = lerp(yTop, yBot, v);
    const nose = 0.024 * Math.exp(-phi * phi * 15) * smooth(0.0, 0.20, v) * (1 - smooth(0.42, 0.72, v));
    const bulge = Math.sin(Math.min(1, v * 1.1) * Math.PI * 0.6);
    const rx = 0.0805 + 0.0075 * bulge * 0.5 + 0.009 * smooth(0.30, 0.85, v) - 0.014 * smooth(0.80, 1.0, v);
    const rz = 0.0960 + 0.010 * bulge * 0.5 + 0.010 * smooth(0.25, 0.8, v) - 0.012 * smooth(0.82, 1.0, v);
    const wave = 0.0028 * Math.sin(v * 16 + phi * 3) * (0.3 + 0.7 * v);
    return [Math.sin(phi) * (rx + wave), y, 0.016 + Math.cos(phi) * (rz + nose + wave)];
  }, 24, 10, {
    thick: 0.008,
    thickFn: function (u, v) { return (0.45 + 0.55 * Math.pow(Math.max(0.001, Math.sin(u * Math.PI)), 0.38)) * (0.7 + 0.3 * v); },
    uTile: 1.5, vTile: 1.1, flip: false
  }), '얼굴 가리개 (마스크)');
  // top rim of the mask (leather cord at the nose bridge)
  addW('Head', 'leatherDark', G_taper([[-0.070, 1.784, 0.062], [-0.045, 1.767, 0.092], [-0.018, 1.760, 0.106], [0, 1.759, 0.110], [0.018, 1.760, 0.106], [0.045, 1.767, 0.092], [0.070, 1.784, 0.062]], function (t) { return 0.0040 * (0.8 + 0.3 * Math.sin(t * Math.PI)); }, { seg: 14, rad: 6, uTile: 2, vTile: 0.4, capStart: true, capEnd: true }), '마스크 윗 끈');
  // dark brow wrap / eye shadow band across the brow (assassin's glare)
  addW('Head', 'darkSoft', G_sphere(0.016, 10, 8).scale(1.75, 0.50, 0.50).translate(0, 1.8005, 0.0995), '눈두덩 그늘 띠');

  // hood (clothBlack), low over the brow, sleek crown, short drooping peak
  {
    const aOpen = 1.02;
    const hoodFn = function (u, v) {
      const k = 1 - smooth(0.0, 0.60, v);
      const aS = aOpen - 0.42 * k;
      const a = lerp(aS, TAU - aS, u);
      const edge = Math.pow(Math.abs(2 * u - 1), 1.5);
      const yTop = 1.824;
      const yBot = 1.515 + 0.100 * edge;
      const y = lerp(yTop, yBot, v);
      const flare = 1 + 0.042 * edge * (0.3 + 0.7 * v);
      const vv = Math.pow(v, 0.8);
      const topRound = 0.90 + 0.10 * smooth(0.0, 0.16, v);   /* v4.2 — hood rim rounding (3/4 view) */
      const rx = lerp(0.090, lerp(0.118, 0.115, smooth(0.60, 1.0, v)), vv) * flare * topRound;
      const rz = lerp(0.104, lerp(0.130, 0.126, smooth(0.60, 1.0, v)), vv) * flare * topRound;
      const fwd = 0.026 * edge * Math.pow(v, 1.2);
      return [Math.sin(a) * rx, y, 0.016 + Math.cos(a) * (rz + fwd)];
    };
    addW('HelmetSocket', 'clothBlack', G_patch(hoodFn, 32, 10, {
      thick: 0.015, thickFn: function (u, v) { return 0.55 + 0.45 * smooth(0, 0.10, Math.min(u, 1 - u)) * (0.5 + 0.5 * v); },
      uTile: 2.8, vTile: 2.0, flip: true
    }), '두건 (옆·뒤)');
    // inner hood shadow
    addW('HelmetSocket', 'darkSoft', G_sphere(0.094, 12, 10).scale(1.02, 1.06, 0.50).translate(0, 1.77, -0.018), '두건 안쪽 그늘');
    const rimPts = [];
    for (let i = 0; i <= 18; i++) { const p = hoodFn(0, i / 18); rimPts.push([p[0], p[1], p[2] + 0.005]); }
    for (let i = 1; i <= 18; i++) { const p = hoodFn(1, 1 - i / 18); rimPts.push([p[0], p[1], p[2] + 0.005]); }
    addW('HelmetSocket', 'clothBlack', G_taper(rimPts, function (t) { return 0.0115 * (0.8 + 0.32 * Math.sin(t * Math.PI)); }, { seg: 40, rad: 7, uTile: 7, vTile: 1.4, capStart: true, capEnd: true }), '두건 얼굴 테두리 롤');
    // sleek crown — v4.2 rounded cosine dome (pure-ellipse sections, 10 rings)
    addW('HelmetSocket', 'clothBlack', G_smooth(G_loft(CHAR.hoodCrownRings(1.812, 1.940, 0.098, 0.112, 0.016, -0.062, 10), 30, { uTile: 2.4, vTile: 1.5, capTop: true }), { tag: 'hood' }), '두건 정수리 (라운딩)');
    // short drooping hood tail
    addW('HelmetSocket', 'clothBlack', G_taper([[0, 1.908, -0.058], [0, 1.916, -0.128], [0, 1.892, -0.190], [0, 1.846, -0.226]], function (t) {
      return 0.036 * (1 - 0.85 * Math.pow(t, 1.15)) + 0.005;
    }, { seg: 12, rad: 8, uTile: 2.2, vTile: 1.2, capStart: true, capEnd: true }), '두건 꼬리');
    // dark-steel brow band + brass assassin sigil
    addW('HelmetSocket', 'steelDark', G_torus(0.096, 0.0062, 6, 26).rotateX(Math.PI / 2).scale(1.0, 1.0, 1.12).translate(0, 1.826, 0.010), '두건 흑철 이마 띠');
    const sig = G_sphere(0.0105, 8, 6); sig.scale(1.0, 1.3, 0.5); sig.translate(0, 1.828, 0.121);
    addW('HelmetSocket', 'brass', sig, '암살자 문장 (이마)');
  }

  /* ═══════════════════════ TATTERED SHADOW CLOAK (Cape_0 → Cape_1 → Cape_2) ═══════════════════════ */
  function shCapePoint(t, u) {
    const s = (u - 0.5) * 2;
    const w = 0.205 + 0.072 * t + 0.016 * Math.sin(t * 5.0);
    let x = s * w;
    x *= 1 - 0.055 * (0.3 + 0.7 * t) * (0.5 + 0.5 * Math.sin(s * 4.2 + 0.4 + t * 1.4));
    let y = -t * 0.90;
    let z = -0.010 - 0.020 * t - 0.070 * t * t;
    z += 0.032 * Math.sin(t * Math.PI * 1.2 + 0.2) * (0.3 + 0.7 * t);
    const amp = 0.014 + 0.022 * t;
    z += amp * (Math.sin(s * 4.4 + 0.4 + t * 1.4) + 0.42 * Math.sin(s * 8.6 + 1.9 - t * 1.1));
    z -= 0.012 * Math.pow(Math.abs(s), 3) * t;
    const topK = Math.max(0, 1 - t * 7);
    y += 0.048 * Math.pow(Math.abs(s), 1.4) * topK;
    z += 0.036 * Math.pow(Math.abs(s), 2.6) * topK;
    return [x, y, z];
  }
  add('Cape_0', 'clothBlack', G_sheet(function (u, v) {
    const t = lerp(0.0, 0.37, v);
    const p = shCapePoint(t, u);
    p[0] *= 1 - 0.048 * v * v * Math.abs(Math.sin(u * Math.PI * 2.4 + 0.3)) * Math.abs(2 * u - 1);
    return p;
  }, 24, 10, { uTile: 2.0, vTile: 1.3 }), '어둠 망토 상단 (Cape_0)');
  add('Cape_1', 'clothBlack', G_sheet(function (u, v) {
    const t = lerp(0.335, 0.705, v);
    const p = shCapePoint(t, u);
    p[1] += 0.34;
    p[0] *= 1 - 0.065 * v * Math.abs(Math.sin(u * Math.PI * 3.1 + 1.0)) * Math.abs(2 * u - 1);
    return p;
  }, 24, 10, { uTile: 2.0, vTile: 1.3, skip: function (u, v) {
    if (v < 0.55) return false;
    return Math.sin(u * 41 + 1.2) * Math.sin(v * 24) > 0.84 && v > 0.7;
  } }), '어둠 망토 중단 (Cape_1)');
  add('Cape_2', 'clothBlack', G_sheet(function (u, v) {
    const tear = 0.10 + 0.20 * Math.pow(Math.abs(Math.sin(u * Math.PI * 3.6 + 0.4)), 0.8) + 0.06 * Math.abs(Math.sin(u * Math.PI * 8.4 + 1.3));
    const tend = 1.0 - tear;
    const t = lerp(0.665, tend, v);
    const p = shCapePoint(t, u);
    p[1] += 0.68;
    p[0] *= 1 - 0.10 * v * Math.abs(Math.sin(u * Math.PI * 3.8 + 0.2)) * Math.abs(2 * u - 1);
    return p;
  }, 28, 12, { uTile: 2.0, vTile: 1.5, skip: function (u, v) {
    if (v < 0.42) return false;
    return (Math.sin(u * 44 + 0.8) * Math.sin(v * 30 + 0.5) > 0.72 && v > 0.55) || (Math.sin(u * 19 + 2.2) * Math.sin(v * 16) > 0.80 && v > 0.72);
  } }), '어둠 망토 하단 (찢긴 끝단, Cape_2)');
  add('Cape_0', 'clothBlack', G_tube([[-0.215, 0.044, 0.030], [-0.135, 0.056, 0.000], [-0.05, 0.050, -0.014], [0.05, 0.050, -0.014], [0.135, 0.056, 0.000], [0.215, 0.044, 0.030]], 0.018, { seg: 28, rad: 8, uTile: 3, vTile: 0.5 }), '망토 어깨 롤');

  /* ═══════════════════════ SHOULDERS · ARMS · LEGS ═══════════════════════ */
  CHAR.buildLeatherPauldron(add, addW, { mat: 'leatherDark', trim: 'steelDark', label: '암살자 가죽 견갑' });
  // small dark-steel shoulder blades on top of the leather caps
  [-1, 1].forEach(function (sgn) {
    const cx = sgn * 0.212, cy = 1.566, cz = 0.004;
    const capFn = function (u, v) {
      const a = u * TAU;
      const lamMax = 0.55 + 0.62 * smooth(-0.35, 0.85, Math.cos(a));
      const lam = v * lamMax;
      return [cx + 0.085 * Math.sin(lam) * Math.cos(a) * sgn, cy + 0.060 * Math.cos(lam), cz + 0.092 * Math.sin(lam) * Math.sin(a)];
    };
    const g = G_smooth(G_patch(capFn, 18, 6, { thick: 0.010, uTile: 1.3, vTile: 0.9, flip: sgn < 0 }), { tag: 'pauldron' });
    addW(sgn > 0 ? 'L_PauldronSocket' : 'R_PauldronSocket', 'steelDark', g, '흑철 어깨 판');
  });
  CHAR.buildSoftArm(add, addW, {
    sleeveMat: 'leatherDark', foreMat: 'leatherDark', bracerMat: 'steelDark', strapMat: 'clothBlack',
    handMat: 'leatherDark', sleeveEnd: -0.24, bracer: true, handCurl: 1.0, handLabel: '가죽 장갑 손등', armBand: true
  });
  CHAR.buildSoftLeg(add, addW, {
    pantsMat: 'clothBlack', bootMat: 'leatherDark', strapMat: 'leatherDark', soleMat: 'leatherDark',
    tallBoot: true, bootCuff: true, kneePad: true, kneeMat: 'steelDark', toeCap: 'steelDark', thighStrap: true
  });

  /* ═══════════════════════ TWIN CURVED DAGGERS (R_SwordSocket · L_ShieldSocket) ═══════════════════════ */
  function buildDagger(mirror) {
    function put(mat, geo, name) {
      const g = mirror ? mirrorGeoX(geo) : geo;
      add(mirror ? 'L_ShieldSocket' : 'R_SwordSocket', mat, g, name);
    }
    // grip (wrapped leather) — +Y pommel direction, blade along −Y curving toward +Z
    put('leatherDark', G_loft([
      { y: -0.088, rx: 0.0140, rz: 0.0190, n: 2.3 },
      { y: -0.050, rx: 0.0152, rz: 0.0212, n: 2.4 },
      { y: 0.010, rx: 0.0152, rz: 0.0212, n: 2.4 },
      { y: 0.058, rx: 0.0145, rz: 0.0200, n: 2.3 },
      { y: 0.086, rx: 0.0130, rz: 0.0180, n: 2.2 }
    ], 14, { uTile: 1.4, vTile: 1.3 }), '단검 손잡이 (가죽 감김)');
    // grip wrap rings
    [-0.060, -0.022, 0.016, 0.052].forEach(function (y) {
      put('clothBlack', G_torus(0.0160, 0.0032, 5, 14).rotateX(Math.PI / 2).scale(1.0, 1.0, 1.25).translate(0, y, 0), '손잡이 감개 링');
    });
    // pommel (brass teardrop)
    put('brass', G_taper([[0, 0.082, 0], [0, 0.112, 0], [0, 0.138, 0]], function (t) { return 0.0165 * Math.sin(Math.pow(t, 0.6) * Math.PI * 0.9) + 0.004; }, { seg: 10, rad: 8, uTile: 1.0, vTile: 0.6, capStart: true, capEnd: true }), '단검 폼멜 (황동)');
    // crossguard (curved, dark steel)
    put('steelDark', G_roundBox(0.096, 0.024, 0.030, 0.008, { bevel: 0.004, tile: 8 }).rotateZ(0).translate(0, -0.096, 0.002), '단검 가드 (흑철)');
    put('brass', G_sphere(0.011, 8, 6).scale(1.0, 1.0, 0.9).translate(0.050, -0.096, 0.002), '가드 끝 장식 (우)');
    put('brass', G_sphere(0.011, 8, 6).scale(1.0, 1.0, 0.9).translate(-0.050, -0.096, 0.002), '가드 끝 장식 (좌)');
    // curved kukri-style blade — lenticular cross-section, sweeping forward (+Z)
    put('steelDark', G_loft([
      { y: -0.104, rx: 0.0078, rz: 0.0180, n: 1.55, z: 0.002 },
      { y: -0.150, rx: 0.0074, rz: 0.0250, n: 1.55, z: 0.006 },
      { y: -0.230, rx: 0.0066, rz: 0.0290, n: 1.55, z: 0.012 },
      { y: -0.310, rx: 0.0055, rz: 0.0240, n: 1.50, z: 0.004 },
      { y: -0.375, rx: 0.0040, rz: 0.0140, n: 1.45, z: -0.014 },
      { y: -0.415, rx: 0.0012, rz: 0.0022, n: 1.35, z: -0.034 }
    ], 16, { uTile: 0.8, vTile: 1.8 }), '곡선 단검 검신 (쿠크리형)');
    // fuller groove line (brass inlay) along the blade spine
    put('brass', G_taper([[0, -0.112, -0.012], [0, -0.170, -0.014], [0, -0.245, -0.008], [0, -0.310, -0.014]], function (t) { return 0.0026 * (0.7 + 0.4 * Math.sin(t * Math.PI)); }, { seg: 10, rad: 5, uTile: 0.5, vTile: 1.2, capStart: true, capEnd: true }), '검신 황동 상감선');
  }
  buildDagger(false);
  buildDagger(true);
};

/* ══════════ 38_female.js ══════════ */
/* 다크초코 3D 엔진 v4.2 — 여성 4직업 체형 프리셋 (여전사·여궁수·여법사·여암살자)
   - same 23-joint + 5-socket contract as the male presets (identical joint / socket names)
   - slim waist / narrower shoulders / fuller hips / slimmer limbs via a per-vertex female morph of the class parts
   - female face (soft jawline, larger lash-lined eyes, fuller lips), hair styles (ponytail / braid / long / knot)
   - class-exclusive outfit parts (corset & bust trim, laced bodice, sash & stole, chest harness)
   - hood crown curvature rounding helper (used by archer / mage / assassin hoods, both genders) */
'use strict';

/* ─────────── registry: female presets share the base class motion grammar ─────────── */
CHAR.FEMALE_DEFS = {
  fwarrior: { base: 'warrior', kr: '여전사', en: 'F.WARRIOR', root: 'DarkChoco_v4_FWarrior', tag: '피팅 판금 · 대검 · 실드', tagEn: 'FITTED PLATE · GREATSWORD · SHIELD' },
  farcher: { base: 'archer', kr: '여궁수', en: 'F.ARCHER', root: 'DarkChoco_v4_FArcher', tag: '피팅 가죽 · 망토 · 활 · 땋은 머리', tagEn: 'FITTED LEATHER · CLOAK · BOW · BRAID' },
  fmage: { base: 'mage', kr: '여법사', en: 'F.MAGE', root: 'DarkChoco_v4_FMage', tag: '피팅 로브 · 후드 · 스태프 · 오브', tagEn: 'FITTED ROBE · HOOD · STAFF · ORB' },
  fassassin: { base: 'assassin', kr: '여암살자', en: 'F.ASSASSIN', root: 'DarkChoco_v4_FAssassin', tag: '밀착 경갑 · 두건 · 쌍단검', tagEn: 'SLEEK LIGHT ARMOR · HOOD · TWIN DAGGERS' }
};
CHAR.FEMALE_ORDER = ['fwarrior', 'farcher', 'fmage', 'fassassin'];
CHAR.ALL_CLASSES = null;   /* filled after the definitions below */
(function () {
  const F = CHAR.FEMALE_DEFS;
  CHAR.FEMALE_ORDER.forEach(function (k) {
    const d = F[k];
    CHAR.CLASSES[k] = { key: k, kr: d.kr, en: d.en, root: d.root, tag: d.tag, tagEn: d.tagEn, female: true, base: d.base };
    CHAR.SOCKETS_BY_CLASS[k] = CHAR.SOCKETS_BY_CLASS[d.base].map(function (s) { return Object.assign({}, s); });
  });
  CHAR.ALL_CLASSES = CHAR.CLASS_ORDER.concat(CHAR.FEMALE_ORDER);
})();

/* parts produced by the shared male face builder (36_face.js) + class face extras — replaced by the female face / hair */
CHAR.FACE_SKIP = {};
['머리 · 얼굴', '광대뼈', '코 (콧등·콧망울)', '콧방울', '미간', '눈두덩 위 (안와 상연)', '안구', '홍채', '동공', '눈 반사광', '눈 그늘',
  '윗눈꺼풀', '아랫눈꺼풀', '눈썹', '입술 틈', '아랫입술', '긴 흰 수염', '수염 (턱·볼)', '콧수염', '입술 아래 턱수염', '구레나룻',
  '수염 결 (긴 층)', '짧은 수염 (다듬음)', '콧수염 (옅음)', '갈색 앞머리 가닥', '흰 관자머리 가닥'].forEach(function (n) { CHAR.FACE_SKIP[n] = 1; });

/* ─────────── hood curvature rounding helper (v4.2) — smooth cosine dome profile with pure-ellipse sections ─────────── */
CHAR.hoodCrownRings = function (yBase, yTop, rxBase, rzBase, zBase, zTop, nR, endRx, endRz) {
  const out = [];
  nR = nR || 10;
  endRx = endRx === undefined ? 0.014 : endRx;
  endRz = endRz === undefined ? 0.018 : endRz;
  for (let i = 0; i <= nR; i++) {
    const t = i / nR, ang = t * Math.PI * 0.5;
    const k = Math.cos(ang), s = Math.sin(ang);
    const zt = t * t * (3 - 2 * t);
    out.push({
      y: yBase + (yTop - yBase) * s,
      rx: endRx + (rxBase - endRx) * Math.pow(k, 0.94),
      rz: endRz + (rzBase - endRz) * Math.pow(k, 0.94),
      z: zBase + (zTop - zBase) * zt,
      n: 2.0
    });
  }
  return out;
};

/* ─────────── female body morph (per-vertex, rest-pose world coordinates) ─────────── */
function _femBell(x, c, s) { const t = (x - c) / s; return Math.exp(-t * t); }
CHAR._femPoint = function (x, y, z, node, wx, wy, wz) {
  if (/_UpperArm$/.test(node) || /_Forearm$/.test(node) || /_Hand$/.test(node)) {
    const s = /_Hand$/.test(node) ? 0.90 : 0.86;
    return [wx + (x - wx) * s, y, wz + (z - wz) * s];
  }
  if (/_Thigh$/.test(node) || /_Shin$/.test(node) || /_Foot$/.test(node)) {
    const s = /_Foot$/.test(node) ? 0.90 : 0.86;
    return [wx + (x - wx) * s, y, wz + (z - wz) * s];
  }
  if (node === 'Head') return [x * 0.95, y, 0.014 + (z - 0.014) * 0.95];
  if (node === 'Neck') return [x * 0.84, y, 0.012 + (z - 0.012) * 0.84];
  if (node === 'Chest' || node === 'Spine' || node === 'Pelvis') {
    const waist = _femBell(y, 1.135, 0.085);
    const hip = _femBell(y, 0.975, 0.075);
    const chest = _femBell(y, 1.40, 0.10);
    const shoulder = smooth(1.50, 1.62, y);
    const sx = 0.885 - 0.095 * waist + 0.020 * hip - 0.018 * shoulder;
    const sz = 0.905 - 0.065 * waist + 0.020 * hip - 0.015 * chest;
    let nx = x * sx;
    let nz = 0.012 + (z - 0.012) * sz;
    /* bust contour — front-facing torso vertices only */
    if (z > 0.035 && y > 1.22 && y < 1.58) {
      const fy = _femBell(y, 1.405, 0.062);
      const g1 = _femBell(x, 0.056, 0.042), g2 = _femBell(x, -0.056, 0.042);
      const front = smooth(0.03, 0.11, z - 0.012);
      nz += 0.034 * fy * (g1 + g2) * front;
    }
    return [nx, y, nz];
  }
  if (node === 'Cape_0' || node === 'Cape_1' || node === 'Cape_2') return [x * 0.91, y, z];
  if (node === 'L_PauldronSocket' || node === 'R_PauldronSocket') {
    const px = (x >= 0 ? 1 : -1) * 0.118;
    return [px + (x - px) * 0.88, y, 0.004 + (z - 0.004) * 0.90];
  }
  if (node === 'HelmetSocket') {
    const s = 0.93;
    return [x * s, wy + (y - wy) * s, wz + (z - wz) * s];
  }
  return [x, y, z];
};
CHAR._femMorphGeo = function (geo, node, JW) {
  const w = JW[node];
  if (!w) return geo;
  const wx = w.x || 0, wy = w.y || 0, wz = w.z || 0;
  const pos = geo.attributes.position;
  if (!pos) return geo;
  const arr = pos.array;
  for (let i = 0; i < arr.length; i += 3) {
    const q = CHAR._femPoint(arr[i] + wx, arr[i + 1] + wy, arr[i + 2] + wz, node, wx, wy, wz);
    arr[i] = q[0] - wx; arr[i + 1] = q[1] - wy; arr[i + 2] = q[2] - wz;
  }
  pos.needsUpdate = true;
  return geo;
};

/* ─────────── female face (soft jawline · larger lash-lined eyes · fuller rose lips) ─────────── */
CHAR.buildFaceFemale = function (addW, opt) {
  opt = opt || {};
  const skinMat = opt.skin || 'skin';
  const hairMat = opt.hairMat || 'hair';
  const browMat = opt.browMat || hairMat;
  const irisMat = opt.irisMat || 'iris';
  const lipMat = opt.lipMat || 'lip';
  const eyeWhite = opt.eyeWhite || 'eyeWhiteF';
  const lashMat = opt.lashMat || 'dark';

  /* oval skull — narrow chin, softer jaw corner */
  addW('Head', skinMat, G_smooth(G_loft([
    { y: 1.650, rx: 0.026, rz: 0.034, z: 0.036, n: 2.05 },
    { y: 1.668, rx: 0.044, rz: 0.056, z: 0.031, n: 2.15 },
    { y: 1.692, rx: 0.058, rz: 0.074, z: 0.025, n: 2.25 },
    { y: 1.722, rx: 0.067, rz: 0.084, z: 0.021, n: 2.35 },
    { y: 1.756, rx: 0.072, rz: 0.090, z: 0.017, n: 2.4 },
    { y: 1.792, rx: 0.0725, rz: 0.090, z: 0.015, n: 2.45 },
    { y: 1.824, rx: 0.068, rz: 0.085, z: 0.012, n: 2.3 },
    { y: 1.850, rx: 0.050, rz: 0.066, z: 0.010, n: 2.2 }
  ], 28, { uTile: 2, vTile: 2, capTop: true }), { tag: 'faceF' }), '여성 얼굴 (부드러운 턱선)');

  [-1, 1].forEach(function (sgn) {
    const ck = G_sphere(0.020, 10, 8); ck.scale(0.95, 0.78, 0.55); ck.translate(sgn * 0.043, 1.748, 0.083);
    addW('Head', skinMat, ck, '여성 볼');
  });

  /* small nose */
  addW('Head', skinMat, G_loft([
    { y: 1.7420, rx: 0.0080, rz: 0.0070, z: 0.1035, n: 1.8 },
    { y: 1.7470, rx: 0.0125, rz: 0.0112, z: 0.1055, n: 1.9 },
    { y: 1.7535, rx: 0.0138, rz: 0.0135, z: 0.1060, n: 2.0 },
    { y: 1.7660, rx: 0.0104, rz: 0.0110, z: 0.1040, n: 1.9 },
    { y: 1.7820, rx: 0.0088, rz: 0.0090, z: 0.1014, n: 1.85 },
    { y: 1.7990, rx: 0.0078, rz: 0.0078, z: 0.1000, n: 1.8 }
  ], 14, { uTile: 0.6, vTile: 0.5, capTop: true, capBot: true }), '여성 코');
  [-1, 1].forEach(function (sgn) {
    const w = G_sphere(0.0058, 8, 6); w.scale(0.95, 0.8, 0.95); w.translate(sgn * 0.0102, 1.7492, 0.1040);
    addW('Head', skinMat, w, '여성 콧방울');
  });

  [-1, 1].forEach(function (sgn) {
    const so = G_sphere(0.019, 10, 7); so.scale(1.0, 0.45, 0.40); so.translate(sgn * 0.029, 1.7935, 0.0978);
    addW('Head', skinMat, so, '여성 눈두덩 위');
  });

  /* eyes — larger almond, lash line with winged flick + outer lashes */
  [-1, 1].forEach(function (sgn) {
    const ex = sgn * 0.0315, ey = 1.7812, ez = 0.0958;
    const eye = G_sphere(0.0118, 16, 12); eye.scale(1.0, 0.92, 0.82); eye.translate(ex, ey, ez);
    addW('Head', eyeWhite, eye, '여성 안구');
    const iris = G_capZ(0.01205, 16, 7, 0.92); iris.scale(1.0, 0.92, 0.82); iris.translate(ex - sgn * 0.0004, ey - 0.0006, ez);
    addW('Head', irisMat, iris, '여성 홍채');
    const pup = G_capZ(0.01232, 14, 6, 0.38); pup.scale(1.0, 0.92, 0.82); pup.translate(ex - sgn * 0.0004, ey - 0.0006, ez);
    addW('Head', 'dark', pup, '여성 동공');
    const cl = G_sphere(0.0013, 6, 5); cl.translate(ex - sgn * 0.0030, ey + 0.0028, 0.1052);
    addW('Head', 'glint', cl, '여성 눈 반사광');
    const cl2 = G_sphere(0.0007, 6, 5); cl2.translate(ex + sgn * 0.0022, ey - 0.0026, 0.1046);
    addW('Head', 'glint', cl2, '여성 눈 반사광 (소)');
    addW('Head', skinMat, G_taper([[sgn * 0.0172, 1.7800, 0.1030], [sgn * 0.0248, 1.7890, 0.1088], [sgn * 0.0330, 1.7920, 0.1102], [sgn * 0.0412, 1.7892, 0.1086], [sgn * 0.0482, 1.7804, 0.1030]], function (t) {
      return 0.0036 * (0.66 + 0.44 * Math.sin(t * Math.PI));
    }, { seg: 14, rad: 7, uTile: 0.8, vTile: 0.3, capStart: true, capEnd: true }), '여성 윗눈꺼풀');
    addW('Head', skinMat, G_taper([[sgn * 0.0184, 1.7738, 0.1032], [sgn * 0.0260, 1.7712, 0.1072], [sgn * 0.0338, 1.7706, 0.1082], [sgn * 0.0414, 1.7720, 0.1070], [sgn * 0.0480, 1.7762, 0.1028]], function (t) {
      return 0.0020 * (0.66 + 0.4 * Math.sin(t * Math.PI));
    }, { seg: 12, rad: 6, uTile: 0.8, vTile: 0.3, capStart: true, capEnd: true }), '여성 아랫눈꺼풀');
    addW('Head', lashMat, G_taper([[sgn * 0.0180, 1.7778, 0.1046], [sgn * 0.0256, 1.7862, 0.1100], [sgn * 0.0332, 1.7888, 0.1118], [sgn * 0.0416, 1.7862, 0.1104], [sgn * 0.0492, 1.7790, 0.1044], [sgn * 0.0548, 1.7834, 0.1008]], function (t) {
      return 0.0028 * (0.42 + 0.72 * Math.sin(Math.min(1, t * 1.1) * Math.PI)) * (1 - 0.25 * t);
    }, { seg: 16, rad: 6, uTile: 0.8, vTile: 0.3, capStart: true, capEnd: true }), '여성 속눈썹 라인 (윙)');
    [0.58, 0.72, 0.86].forEach(function (tt, k) {
      const bx = lerp(0.020, 0.049, tt) * sgn, by = 1.7862 + 0.0045 * Math.sin(tt * Math.PI) + 0.001, bz = 0.1095 - Math.abs(tt - 0.5) * 0.016;
      addW('Head', lashMat, G_taper([[bx, by, bz], [bx + sgn * 0.0042, by + 0.0040 + k * 0.0006, bz + 0.0012], [bx + sgn * 0.0072, by + 0.0068 + k * 0.001, bz + 0.0006]], function (t) { return 0.0013 * (1 - 0.7 * t) + 0.0003; }, { seg: 6, rad: 5, uTile: 0.5, vTile: 0.3, capStart: true, capEnd: true }), '여성 속눈썹 ' + (k + 1));
    });
  });

  /* arched slim brows */
  [-1, 1].forEach(function (sgn) {
    const pts = [[0.0098, 1.7920, 0.1104], [0.0222, 1.7982, 0.1108], [0.0362, 1.8000, 0.1082], [0.0502, 1.7952, 0.1002], [0.0602, 1.7878, 0.0888]];
    addW('Head', browMat, G_taper(pts.map(function (p) { return [sgn * p[0], p[1], p[2]]; }), function (t) {
      return 0.0052 * Math.pow(1 - t * 0.62, 0.9) * (0.72 + 0.36 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.8));
    }, { seg: 14, rad: 6, uTile: 0.9, vTile: 0.3, capStart: true, capEnd: true }), '여성 눈썹');
  });

  /* fuller rose lips */
  addW('Head', lipMat, G_sphere(0.0100, 12, 8).scale(1.75, 0.34, 0.55).translate(0, 1.7165, 0.1058), '여성 윗입술');
  addW('Head', lipMat, G_sphere(0.0102, 12, 8).scale(1.85, 0.52, 0.60).translate(0, 1.7110, 0.1062), '여성 아랫입술');
  addW('Head', 'dark', G_taper([[-0.0148, 1.7138, 0.1070], [-0.0072, 1.7124, 0.1100], [0, 1.7120, 0.1108], [0.0072, 1.7124, 0.1100], [0.0148, 1.7138, 0.1070]], function (t) {
    return 0.0013 * (0.55 + 0.5 * Math.sin(t * Math.PI));
  }, { seg: 10, rad: 5, uTile: 0.5, vTile: 0.2, capStart: true, capEnd: true }), '여성 입술 틈');
  const chin = G_sphere(0.012, 8, 6); chin.scale(1.0, 0.72, 0.5); chin.translate(0, 1.690, 0.1055);
  addW('Head', skinMat, chin, '여성 턱끝');
};

/* ─────────── female hair styles: 'pony' | 'braid' | 'long' | 'knot' ─────────── */
CHAR.HEAD_RINGS_F = [
  { y: 1.650, rx: 0.026, rz: 0.034, z: 0.036 },
  { y: 1.700, rx: 0.060, rz: 0.078, z: 0.024 },
  { y: 1.730, rx: 0.068, rz: 0.086, z: 0.020 },
  { y: 1.760, rx: 0.072, rz: 0.090, z: 0.017 },
  { y: 1.800, rx: 0.0728, rz: 0.090, z: 0.014 },
  { y: 1.830, rx: 0.067, rz: 0.084, z: 0.012 },
  { y: 1.856, rx: 0.046, rz: 0.060, z: 0.010 }
];
function _headRingF(y) {
  const R = CHAR.HEAD_RINGS_F;
  if (y <= R[0].y) return R[0];
  for (let j = 1; j < R.length; j++) {
    if (y <= R[j].y) {
      const a = R[j - 1], b = R[j], t = (y - a.y) / (b.y - a.y);
      return { y: y, rx: lerp(a.rx, b.rx, t), rz: lerp(a.rz, b.rz, t), z: lerp(a.z, b.z, t) };
    }
  }
  return R[R.length - 1];
}
CHAR.buildHairFemale = function (addW, style, opt) {
  opt = opt || {};
  const HM = opt.hairMat || 'hair';
  const trim = opt.trim || 'brass';
  /* cap: apex crown → hairline, wrapping temples → back → nape */
  addW('Head', HM, G_patch(function (u, v) {
    const phi = lerp(1.00, TAU - 1.00, u);
    const backness = (1 - Math.cos(phi)) / 2;
    const yBot = lerp(1.836, 1.700, smooth(0.0, 0.86, backness));
    const yTop = 1.882;
    const y = lerp(yTop, yBot, v);
    const base = _headRingF(Math.min(1.856, y));
    const off = 0.0085 * (0.65 + 0.35 * smooth(0, 0.25, v));
    let kx = 1, kz = 1;
    if (y > 1.856) { const tt = clamp((y - 1.856) / (yTop - 1.856), 0, 1); const kk = Math.sqrt(Math.max(0, 1 - tt * tt)); kx = kz = kk; }
    return [Math.sin(phi) * (base.rx * 1.0 + off) * kx, y, base.z + Math.cos(phi) * (base.rz + off) * kz];
  }, 30, 12, {
    thick: 0.013,
    thickFn: function (u, v) { return 0.50 + 0.50 * smooth(0, 0.16, v) * (0.6 + 0.4 * Math.sin(u * Math.PI)); },
    uTile: 2.2, vTile: 1.6, flip: true
  }), '머리카락 캡');

  /* soft parted bangs — tapered strands across the forehead */
  const bangs = [[-0.036, -0.012, 0.010], [-0.018, 0.006, 0.014], [0.002, 0.010, 0.012], [0.021, -0.004, 0.014], [0.038, 0.010, 0.008]];
  bangs.forEach(function (b, i) {
    const x0 = b[0], sw = b[1], ln = b[2];
    addW('Head', HM, G_taper([[x0, 1.852, 0.070], [x0 + sw * 0.4, 1.840, 0.090], [x0 + sw, 1.822, 0.100], [x0 + sw * 1.25, 1.808 - ln * 0.6, 0.101]], function (t) {
      return 0.0072 * (0.85 + 0.2 * Math.sin(t * Math.PI)) * Math.pow(1 - t * 0.82, 0.85);
    }, { seg: 8, rad: 6, uTile: 0.3, vTile: 0.3, capStart: true, capEnd: true }), '앞머리 가닥 ' + (i + 1));
  });
  /* face-framing side locks */
  [-1, 1].forEach(function (sgn) {
    addW('Head', HM, G_taper([[sgn * 0.060, 1.842, 0.048], [sgn * 0.072, 1.800, 0.056], [sgn * 0.074, 1.750, 0.056], [sgn * 0.070, 1.700, 0.050], [sgn * 0.066, 1.664, 0.046]], function (t) {
      return 0.0125 * (0.8 + 0.25 * Math.sin(t * Math.PI)) * Math.pow(1 - t * 0.62, 0.85);
    }, { seg: 10, rad: 6, uTile: 0.3, vTile: 0.5, capStart: true, capEnd: true }), '옆머리 가닥');
  });

  if (style === 'pony') {
    /* high voluminous ponytail with a gold tie */
    const tie = G_torus(0.030, 0.0075, 6, 18); tie.translate(0, 1.862, -0.060);
    addW('Head', trim, tie, '포니테일 금링');
    addW('Head', HM, G_taper([[0, 1.860, -0.058], [0.004, 1.905, -0.100], [0.010, 1.900, -0.152], [0.014, 1.836, -0.192], [0.012, 1.710, -0.204], [0.006, 1.560, -0.192]], function (t) {
      return 0.037 * (0.62 + 0.42 * Math.sin(t * Math.PI)) * (1 - 0.56 * Math.pow(t, 1.5)) + 0.004;
    }, { seg: 18, rad: 8, uTile: 1.4, vTile: 1.8, capStart: true, capEnd: true }), '포니테일 (하이)');
    addW('Head', HM, G_taper([[0.010, 1.870, -0.060], [0.030, 1.898, -0.106], [0.040, 1.860, -0.152], [0.036, 1.760, -0.168]], function (t) {
      return 0.020 * (0.7 + 0.3 * Math.sin(t * Math.PI)) * (1 - 0.55 * t);
    }, { seg: 12, rad: 6, uTile: 0.8, vTile: 0.9, capStart: true, capEnd: true }), '포니테일 곁가닥');
  } else if (style === 'braid') {
    /* side braid draped over the shoulder to the chest */
    const pts = [[0.056, 1.812, 0.022], [0.072, 1.760, 0.048], [0.084, 1.690, 0.076], [0.092, 1.600, 0.100], [0.096, 1.500, 0.116], [0.090, 1.400, 0.126], [0.078, 1.320, 0.130]];
    const curve = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }));
    for (let k = 0; k < 11; k++) {
      const t = k / 10;
      const c = curve.getPointAt(t);
      const r = 0.030 * (1 - 0.42 * t) + 0.004;
      const seg = G_sphere(r, 10, 8); seg.scale(0.92, 1.28, 0.86); seg.rotateZ((k % 2 === 0 ? 1 : -1) * 0.42); seg.rotateX(0.18);
      seg.translate(c.x + (k % 2 === 0 ? -0.004 : 0.004), c.y, c.z);
      addW('Head', HM, seg, '땋은 머리 마디 ' + (k + 1));
    }
    const end = curve.getPointAt(1);
    const tie = G_torus(0.020, 0.006, 6, 16); tie.rotateX(Math.PI / 2); tie.translate(end.x, end.y - 0.012, end.z);
    addW('Head', trim, tie, '땋은 머리 금링');
    addW('Head', HM, G_taper([[end.x, end.y - 0.016, end.z], [end.x - 0.004, end.y - 0.050, end.z + 0.004], [end.x - 0.006, end.y - 0.095, end.z + 0.002]], function (t) { return 0.018 * (1 - 0.72 * t); }, { seg: 8, rad: 6, uTile: 0.5, vTile: 0.5, capStart: true, capEnd: true }), '땋은 머리 끝 묶음');
  } else if (style === 'long') {
    /* long flowing hair — two front locks over the shoulders + back sheet */
    [-1, 1].forEach(function (sgn) {
      addW('Head', HM, G_taper([[sgn * 0.062, 1.836, 0.040], [sgn * 0.076, 1.780, 0.052], [sgn * 0.080, 1.700, 0.062], [sgn * 0.082, 1.600, 0.078], [sgn * 0.080, 1.490, 0.092], [sgn * 0.070, 1.400, 0.098]], function (t) {
        return 0.020 * (0.72 + 0.30 * Math.sin(t * Math.PI)) * Math.pow(1 - t * 0.70, 0.9) + 0.002;
      }, { seg: 16, rad: 7, uTile: 0.6, vTile: 1.2, capStart: true, capEnd: true }), '긴 앞머리 갈래');
    });
    addW('Head', HM, G_sheet(function (u, v) {
      const s = (u - 0.5) * 2;
      const w = 0.078 + 0.030 * v;
      const y = lerp(1.760, 1.400, v);
      const z = -0.062 - 0.030 * v - 0.020 * Math.pow(Math.abs(s), 2.2) + 0.010 * Math.sin(u * Math.PI * 4 + v * 2) * (0.3 + 0.7 * v);
      return [s * w, y + 0.010 * Math.sin(u * Math.PI * 3) * v, z + 0.012 * Math.cos(s * 3.1)];
    }, 16, 10, { thick: 0.014, thickFn: function (u, v) { return 0.55 + 0.45 * Math.pow(Math.max(0.001, Math.sin(u * Math.PI)), 0.5) * (0.5 + 0.5 * v); }, uTile: 1.6, vTile: 1.4, flip: true }), '긴 뒷머리 (시트)');
  } else if (style === 'knot') {
    /* sleek high tail — emerges behind the hood tail */
    const tie = G_torus(0.026, 0.0065, 6, 16); tie.translate(0, 1.860, -0.060);
    addW('Head', trim, tie, '하이 테일 링');
    addW('Head', HM, G_taper([[0, 1.858, -0.058], [0.004, 1.902, -0.104], [0.008, 1.886, -0.156], [0.010, 1.800, -0.186], [0.006, 1.696, -0.186]], function (t) {
      return 0.030 * (0.65 + 0.4 * Math.sin(t * Math.PI)) * (1 - 0.55 * Math.pow(t, 1.4)) + 0.003;
    }, { seg: 14, rad: 8, uTile: 1.2, vTile: 1.4, capStart: true, capEnd: true }), '슬릭 하이 테일');
  }
};

/* ─────────── class-exclusive female outfit parts (world-rest coords) ─────────── */
CHAR.femaleOutfit = function (base, addW) {
  if (base === 'warrior') {
    /* bust plate trim (gold V ridge) */
    addW('Chest', 'brass', G_taper([[0, 1.512, 0.138], [0, 1.470, 0.170], [0, 1.430, 0.184], [0, 1.380, 0.182], [0, 1.330, 0.170]], function (t) { return 0.0072 * (0.65 + 0.5 * Math.sin(t * Math.PI)); }, { seg: 14, rad: 6, uTile: 3, vTile: 0.5, capStart: true, capEnd: true }), '흉갑 금 V 트림');
    [-1, 1].forEach(function (sgn) {
      addW('Chest', 'brass', G_tube([[sgn * 0.118, 1.520, 0.090], [sgn * 0.104, 1.470, 0.132], [sgn * 0.072, 1.425, 0.168], [sgn * 0.022, 1.392, 0.182]], 0.0052, { seg: 16, rad: 6, uTile: 5, vTile: 1 }), '버스트 플레이트 금 테');
    });
    addW('Chest', 'gemRed', G_sphere(0.014, 10, 8).scale(1.0, 1.2, 0.6).translate(0, 1.468, 0.176), '가슴 보석');
    /* leather corset */
    addW('Spine', 'leatherDark', G_band({ a0: 0, a1: TAU, yTop: 1.238, yBot: 1.088, rxTop: 0.146, rzTop: 0.113, rxBot: 0.156, rzBot: 0.121, thick: 0.013, nu: 34, nv: 3, uTile: 7, vTile: 0.35 }), '허리 코르셋 (가죽)');
    addW('Spine', 'brass', G_tube(ellipsePts(0, 1.236, 0, 0.146, 0.113, 26), 0.0046, { closed: true, seg: 40, rad: 6, uTile: 8, vTile: 1 }), '코르셋 상단 금테');
    addW('Spine', 'brass', G_tube(ellipsePts(0, 1.090, 0, 0.156, 0.121, 26), 0.0046, { closed: true, seg: 40, rad: 6, uTile: 8, vTile: 1 }), '코르셋 하단 금테');
    [0, 1, 2, 3].forEach(function (k) {
      const y = 1.222 - k * 0.036;
      const sgn = k % 2 === 0 ? 1 : -1;
      addW('Spine', 'brass', G_tube([[-0.020, y, 0.132], [0.0, y - 0.012, 0.136], [0.020, y - 0.024, 0.130]], 0.0034, { seg: 8, rad: 5, uTile: 2, vTile: 0.5 }), '코르셋 레이스 ' + (k + 1));
    });
    /* split battle skirt panels (clothRed) */
    function skirt(phiC, phiHalf, yTop, yBase, rxT, rzT, rxB, rzB, foldAmp, foldN, jag, label, mat, seed) {
      const g = G_sheet(function (u, v) {
        const phi = phiC + (u - 0.5) * 2 * phiHalf;
        const rx = lerp(rxT, rxB, v), rz = lerp(rzT, rzB, v);
        const jg = jag(u);
        const y = lerp(yTop, yBase + jg, v);
        const fold = foldAmp * (0.25 + 0.75 * v) * Math.sin(u * Math.PI * foldN + seed);
        return [Math.sin(phi) * (rx + fold), y, 0.010 + Math.cos(phi) * (rz + fold)];
      }, 16, 8, { uTile: 1.4, vTile: 1.6 });
      addW('Pelvis', mat, g, label);
    }
    skirt(-0.24, 0.30, 1.020, 0.500, 0.150, 0.118, 0.168, 0.132, 0.014, 3.6, function (u) { return 0.014 + 0.050 * Math.pow(Math.abs(Math.sin(u * Math.PI * 3.1 + 0.4)), 3.0); }, '전투 스커트 (좌)', 'clothRed', 0.6);
    skirt(0.24, 0.30, 1.020, 0.500, 0.150, 0.118, 0.168, 0.132, 0.014, 3.6, function (u) { return 0.014 + 0.050 * Math.pow(Math.abs(Math.sin(u * Math.PI * 3.4 + 1.3)), 3.0); }, '전투 스커트 (우)', 'clothRed', 2.1);
    /* hip belt with loop */
    addW('Pelvis', 'leather', G_band({ a0: 0, a1: TAU, yTop: 1.045, yBot: 1.000, rxTop: 0.160, rzTop: 0.124, rxBot: 0.164, rzBot: 0.128, thick: 0.012, nu: 30, nv: 2, uTile: 3, vTile: 0.3 }), '히프 벨트');
    addW('Pelvis', 'brass', G_frame(0.052, 0.044, 0.010, 0.014, 0.010).translate(0, 1.022, 0.132), '히프 벨트 버클');
  } else if (base === 'archer') {
    /* laced leather bodice front */
    addW('Chest', 'leather', G_patch(function (u, v) {
      const phi = (u - 0.5) * 1.30;
      const y = lerp(1.320, 1.070, v);
      const rx = lerp(0.152, 0.148, v), rz = lerp(0.118, 0.114, v);
      return [Math.sin(phi) * rx, y, 0.012 + Math.cos(phi) * rz];
    }, 14, 8, { thick: 0.010, uTile: 1.4, vTile: 1.3, flip: false }), '레이스 코르셋 판 (가죽)');
    addW('Chest', 'linen', G_patch(function (u, v) {
      const phi = (u - 0.5) * 1.30;
      const y = lerp(1.320, 1.070, v);
      const rx = lerp(0.152, 0.148, v) + 0.004, rz = lerp(0.118, 0.114, v) + 0.004;
      return [Math.sin(phi) * rx, y, 0.012 + Math.cos(phi) * rz];
    }, 10, 8, { thick: 0.006, uTile: 1.0, vTile: 1.0, flip: false, skip: function (u, v) { return Math.abs(u - 0.5) > 0.24; } }), '레이스 앞판 (린넨)');
    for (let k = 0; k < 5; k++) {
      const y = 1.285 - k * 0.044;
      const sgn = k % 2 === 0 ? 1 : -1;
      addW('Chest', 'leatherDark', G_tube([[-0.026, y, 0.132 - 0.008], [0, y - 0.014, 0.136 - 0.008], [0.026, y - 0.030, 0.130 - 0.008]], 0.0034, { seg: 8, rad: 5, uTile: 2, vTile: 0.5 }), '보디스 크로스 레이스 ' + (k + 1));
    }
    addW('Spine', 'leatherDark', G_band({ a0: 0, a1: TAU, yTop: 1.082, yBot: 1.040, rxTop: 0.154, rzTop: 0.119, rxBot: 0.158, rzBot: 0.123, thick: 0.013, nu: 30, nv: 2, uTile: 4, vTile: 0.3 }), '허리 벨트 (가죽)');
    addW('Spine', 'brass', G_frame(0.050, 0.042, 0.010, 0.014, 0.010).translate(0, 1.061, 0.128), '허리 벨트 버클');
    /* hip drape (ranger green) */
    addW('Pelvis', 'clothGreen', G_sheet(function (u, v) {
      const phi = 0.42 + (u - 0.5) * 0.78;
      const rx = lerp(0.152, 0.176, v), rz = lerp(0.120, 0.140, v);
      const fold = 0.012 * (0.3 + 0.7 * v) * Math.sin(u * Math.PI * 3.2 + 0.8);
      const y = lerp(1.032, 0.700 + 0.030 * Math.pow(Math.abs(Math.sin(u * Math.PI * 3)), 2.4), v);
      return [Math.sin(phi) * (rx + fold), y, 0.010 + Math.cos(phi) * (rz + fold)];
    }, 12, 7, { uTile: 1.2, vTile: 1.3 }), '레인저 힙 드레이프');
    /* quiver-side cross belt */
    addW('Chest', 'leatherDark', G_tube([[0.130, 1.500, 0.060], [0.080, 1.400, 0.120], [0.010, 1.300, 0.140], [-0.070, 1.180, 0.122], [-0.120, 1.080, 0.086]], 0.0095, { seg: 18, rad: 6, uTile: 4, vTile: 1 }), '사선 가슴 벨트');
  } else if (base === 'mage') {
    /* waist sash with gem */
    addW('Spine', 'clothArcane', G_band({ a0: 0, a1: TAU, yTop: 1.130, yBot: 1.030, rxTop: 0.150, rzTop: 0.116, rxBot: 0.158, rzBot: 0.122, thick: 0.015, nu: 32, nv: 3, uTile: 5, vTile: 0.4 }), '마법 허리 사시');
    addW('Spine', 'brass', G_tube(ellipsePts(0, 1.129, 0, 0.150, 0.116, 24), 0.0050, { closed: true, seg: 40, rad: 6, uTile: 8, vTile: 1 }), '사시 금테 (상)');
    addW('Spine', 'brass', G_tube(ellipsePts(0, 1.031, 0, 0.158, 0.122, 24), 0.0050, { closed: true, seg: 40, rad: 6, uTile: 8, vTile: 1 }), '사시 금테 (하)');
    addW('Spine', 'brass', G_frame(0.056, 0.048, 0.011, 0.014, 0.012).translate(0, 1.080, 0.130), '사시 금 브로치');
    addW('Spine', 'arcaneCore', G_sphere(0.015, 10, 8).scale(1, 1.2, 0.6).translate(0, 1.080, 0.138), '사시 룬 보석');
    /* front tabard panel with gold hem */
    addW('Pelvis', 'clothArcane', G_sheet(function (u, v) {
      const s = (u - 0.5) * 2;
      const w = 0.088 + 0.045 * v;
      const fold = 0.012 * (0.3 + 0.7 * v) * Math.sin(s * 3.4 + 0.5);
      return [s * (w + fold), lerp(1.035, 0.460, v), 0.012 + 0.128 + 0.022 * v - 0.030 * s * s + fold * 0.4];
    }, 12, 9, { uTile: 1.4, vTile: 1.6 }), '앞 로브 판넬 (자수)');
    addW('Pelvis', 'brass', G_tube([[-0.134, 0.470, 0.140], [-0.070, 0.462, 0.160], [0, 0.458, 0.166], [0.070, 0.462, 0.160], [0.134, 0.470, 0.140]], 0.0058, { seg: 18, rad: 6, uTile: 6, vTile: 1 }), '로브 판넬 금테');
    /* off-shoulder arcane collar wrap */
    addW('Chest', 'clothArcane', G_band({ a0: -1.5, a1: 1.5, yTop: 1.585, yBot: 1.470, rxTop: 0.148, rzTop: 0.112, rxBot: 0.168, rzBot: 0.130, thick: 0.015, nu: 26, nv: 4, uTile: 2.4, vTile: 0.7 }), '오프숄더 마법 칼라');
    addW('Chest', 'brass', G_tube(bandRimPts(-1.5, 1.5, 1.470, 0.168, 0.130, 18, 0, 0), 0.0054, { seg: 30, rad: 6, uTile: 8, vTile: 1 }), '칼라 금테');
    /* side slit overskirt panels (dark) */
    [-1, 1].forEach(function (sgn) {
      addW('Pelvis', 'clothBlack', G_sheet(function (u, v) {
        const phi = sgn * (1.25 + (u - 0.5) * 0.9);
        const rx = lerp(0.152, 0.190, v), rz = lerp(0.120, 0.152, v);
        const fold = 0.014 * (0.3 + 0.7 * v) * Math.sin(u * Math.PI * 3.0 + 1.0);
        return [Math.sin(phi) * (rx + fold), lerp(1.030, 0.600, v), 0.010 + Math.cos(phi) * (rz + fold)];
      }, 10, 6, { uTile: 1.2, vTile: 1.3 }), '사이드 슬릿 스커트');
    });
  } else if (base === 'assassin') {
    /* crossed chest harness straps */
    [-1, 1].forEach(function (sgn) {
      addW('Chest', 'leatherDark', G_tube([[sgn * 0.108, 1.545, 0.088], [sgn * 0.070, 1.470, 0.132], [0.0, 1.395, 0.150], [-sgn * 0.070, 1.300, 0.136], [-sgn * 0.118, 1.170, 0.104], [-sgn * 0.142, 1.080, 0.070]], 0.0115, { seg: 22, rad: 6, uTile: 5, vTile: 1 }), '가슴 크로스 하네스');
    });
    addW('Chest', 'steelDark', G_frame(0.052, 0.052, 0.011, 0.014, 0.012).rotateZ(Math.PI / 4).translate(0, 1.395, 0.156), '하네스 중앙 버클');
    addW('Chest', 'gemPurple', G_sphere(0.012, 8, 6).scale(1, 1.2, 0.6).translate(0, 1.395, 0.164), '하네스 자수정');
    /* waist sash + clasp */
    addW('Spine', 'clothBlack', G_band({ a0: 0, a1: TAU, yTop: 1.092, yBot: 1.020, rxTop: 0.152, rzTop: 0.118, rxBot: 0.158, rzBot: 0.122, thick: 0.014, nu: 30, nv: 3, uTile: 4, vTile: 0.4 }), '암살자 허리 사시');
    addW('Spine', 'steelDark', G_frame(0.044, 0.036, 0.009, 0.012, 0.008).translate(0.040, 1.058, 0.128), '사시 흑철 버클');
    addW('Spine', 'steelDark', G_tube([[-0.060, 1.058, 0.128], [-0.010, 1.056, 0.134], [0.0, 1.056, 0.134]], 0.0058, { seg: 10, rad: 5, uTile: 3, vTile: 1 }), '사시 스트랩');
    /* slim high collar */
    addW('Chest', 'clothBlack', G_band({ a0: 0.35, a1: TAU - 0.35, yTop: 1.640, yBot: 1.570, rxTop: 0.118, rzTop: 0.104, rxBot: 0.132, rzBot: 0.116, thick: 0.014, nu: 24, nv: 3, uTile: 2.4, vTile: 0.5 }), '하이 칼라 (천)');
    /* short split waist tails (back/side) */
    [-1, 1].forEach(function (sgn) {
      addW('Pelvis', 'clothBlack', G_sheet(function (u, v) {
        const phi = sgn * (1.75 + (u - 0.5) * 0.7);
        const rx = lerp(0.150, 0.176, v), rz = lerp(0.120, 0.144, v);
        const fold = 0.010 * (0.3 + 0.7 * v) * Math.sin(u * Math.PI * 2.6 + 0.4);
        return [Math.sin(phi) * (rx + fold), lerp(1.030, 0.690, v), 0.010 + Math.cos(phi) * (rz + fold)];
      }, 10, 5, { uTile: 1.2, vTile: 1.2 }), '암살자 웨이스트 테일');
    });
  }
};

/* ─────────── per-class female face / hair configuration & builders ─────────── */
CHAR.FEMALE_CFG = {
  warrior: { hair: 'pony', hairMat: 'hair', iris: 'iris', sssLip: true },
  archer: { hair: 'braid', hairMat: 'hair', iris: 'irisGreen' },
  mage: { hair: 'long', hairMat: 'hairWhite', browMat: 'hairWhite', iris: 'irisArcane' },
  assassin: { hair: 'knot', hairMat: 'hair', iris: 'iris' }
};

CHAR._buildFemale = function (rig, add, addW, parts, base) {
  const JW = rig.JW;
  const raw = [];
  function addM(nodeName, mat, geo, partName) {
    if (CHAR.FACE_SKIP[partName]) { return geo; }
    raw.push({ node: nodeName, mat: mat, geo: geo, name: partName || mat });
    return geo;
  }
  function addWM(nodeName, mat, geo, partName) {
    const w = JW[nodeName];
    if (w) geo.translate(-w.x, -w.y, -w.z);
    return addM(nodeName, mat, geo, partName);
  }
  CHAR['build_' + base](rig, addM, addWM, parts);
  /* morph every base part and push it to the real parts list */
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i];
    CHAR._femMorphGeo(p.geo, p.node, JW);
    add(p.node, p.mat, p.geo, p.name);
  }
  /* female face + hair (authored at the female proportions — not morphed) */
  const cfg = CHAR.FEMALE_CFG[base] || CHAR.FEMALE_CFG.warrior;
  CHAR.buildFaceFemale(addW, { hairMat: cfg.hairMat, browMat: cfg.browMat || cfg.hairMat, irisMat: cfg.iris || 'iris' });
  CHAR.buildHairFemale(addW, cfg.hair, { hairMat: cfg.hairMat, trim: base === 'mage' ? 'brass' : 'brass' });
  /* class-exclusive outfit parts */
  CHAR.femaleOutfit(base, addW);
};
CHAR.build_fwarrior = function (rig, add, addW, parts) { CHAR._buildFemale(rig, add, addW, parts, 'warrior'); };
CHAR.build_farcher = function (rig, add, addW, parts) { CHAR._buildFemale(rig, add, addW, parts, 'archer'); };
CHAR.build_fmage = function (rig, add, addW, parts) { CHAR._buildFemale(rig, add, addW, parts, 'mage'); };
CHAR.build_fassassin = function (rig, add, addW, parts) { CHAR._buildFemale(rig, add, addW, parts, 'assassin'); };

/* ══════════ 39_items.js ══════════ */
/* 다크초코 3D 엔진 v4.2 — 3D drop-item presets (13종) for the 5 equipment sockets + v4 PBR materials & auras.
   Each item is authored in its socket's canonical frame and built on demand as a separate group parented to the socket node:
     - R_SwordSocket weapons : sword canonical frame (grip at origin, blade toward -Y)  | bow frame (limbs ±Y, belly +Z) | staff frame (+Y up)
     - L_ShieldSocket shields : shield frame (XY plane facing +Z, top +Y)
     - HelmetSocket helmets   : world-rest coordinates around the head → translated into socket space
     - L/R_PauldronSocket     : world-rest coordinates around the left shoulder (mirrored for R) → socket space */
'use strict';

const ITEMS = { list: [], byId: {}, order: [], SOCKETS: ['HelmetSocket', 'L_PauldronSocket', 'R_PauldronSocket', 'R_SwordSocket', 'L_ShieldSocket'] };

ITEMS.define = function (def) {
  ITEMS.byId[def.id] = def;
  ITEMS.list.push(def);
  ITEMS.order.push(def.id);
};

ITEMS.slotsFor = function (socketName) {
  const out = [];
  for (let i = 0; i < ITEMS.list.length; i++) {
    if (ITEMS.list[i].slots.indexOf(socketName) >= 0) out.push(ITEMS.list[i]);
  }
  return out;
};

ITEMS.rarityColor = function (r) { return r === '전설' ? '#ffb347' : '#6fb6ff'; };

/* ── helpers ── */
function octaGeo(r, sx, sy, sz, x, y, z, rz) {
  const g = new THREE.OctahedronGeometry(r, 0);
  g.scale(sx || 1, sy || 1, sz || 1);
  if (rz) g.rotateZ(rz);
  g.translate(x || 0, y || 0, z || 0);
  return g;
}

/* ════════════════════════════════════════════════════════════════════════════
   WEAPONS — R_SwordSocket
   ════════════════════════════════════════════════════════════════════════════ */

/* 1. 화염 대검 — FLAME GREATSWORD (전설) */
ITEMS.define({
  id: 'flame_sword', kr: '화염 대검', en: 'FLAME GREATSWORD', rarity: '전설', slotKind: 'weapon',
  slots: ['R_SwordSocket'], frame: 'sword', aura: '#ff7a2a',
  build: function (add, ctx) {
    // grip
    const gripR = [];
    for (let i = 0; i <= 12; i++) { const y = lerp(0.105, -0.100, i / 12); const r = (i % 2 === 0) ? 0.0205 : 0.0182; gripR.push({ y: y, rx: r, rz: r * 1.24, n: 2.0 }); }
    add('R_SwordSocket', 'leatherDark', G_loft(gripR, 12, { uTile: 1.2, vTile: 1.6 }), '화염검 손잡이');
    // pommel — golden flame finial with molten core
    add('R_SwordSocket', 'gold', G_loft([
      { y: 0.104, rx: 0.020, rz: 0.024, n: 2.0 }, { y: 0.132, rx: 0.036, rz: 0.034, n: 2.1 },
      { y: 0.156, rx: 0.024, rz: 0.024, n: 2.0 }, { y: 0.186, rx: 0.008, rz: 0.008, n: 2.0 }
    ], 14, { uTile: 1, vTile: 0.6, capTop: true }), '화염검 폼멜 (금)');
    add('R_SwordSocket', 'flameCore', G_sphere(0.016, 10, 8).scale(1, 1.35, 1).translate(0, 0.140, 0), '폼멜 화염 핵');
    // crossguard — swept flame-wing quillons
    const gp = [[-0.192, -0.152], [-0.168, -0.108], [-0.086, -0.088], [-0.026, -0.080], [0, -0.072], [0.026, -0.080], [0.086, -0.088],
      [0.168, -0.108], [0.192, -0.152], [0.208, -0.120], [0.176, -0.078], [0.090, -0.060], [0, -0.050], [-0.090, -0.060], [-0.176, -0.078], [-0.208, -0.120]];
    add('R_SwordSocket', 'gold', G_extrude(gp, { depth: 0.036, bevelT: 0.006, bevelS: 0.005, tile: 5 }), '화염검 크로스가드');
    [-1, 1].forEach(function (sgn) {
      const s = G_sphere(0.019, 10, 8); s.translate(sgn * 0.200, -0.128, 0);
      add('R_SwordSocket', 'flameCore', s, '가드 화염 보석');
    });
    // broad blade with fuller
    const bd = [[-0.112, 0.058, 0.016, 0], [-0.16, 0.068, 0.015, 0.30], [-0.34, 0.062, 0.014, 0.45], [-0.62, 0.054, 0.0125, 0.45],
      [-0.86, 0.043, 0.0105, 0.45], [-1.02, 0.029, 0.008, 0.30], [-1.12, 0.014, 0.005, 0], [-1.18, 0.003, 0.0015, 0]];
    const mkBlade = function (k, zmul, nPow) {
      return bd.map(function (d) {
        const R = { y: d[0], rx: d[1] * k, rz: d[2] * (zmul || 1), n: nPow || 1.2 };
        if (d[3] > 0) {
          const fu = d[3];
          R.fn = function (a) { const s = Math.abs(Math.sin(a)); const g = Math.max(0, (s - 0.78) / 0.22); return 1 - fu * g * g; };
        }
        return R;
      });
    };
    add('R_SwordSocket', 'steelDark', G_loft(mkBlade(1, 1), 20, { uTile: 1, vTile: 4 }), '화염검 검신');
    // molten fuller — thin lens poking out of both faces
    add('R_SwordSocket', 'flameCore', G_loft(mkBlade(0.13, 1.14, 1.05), 12, { uTile: 1, vTile: 3 }), '화염검 풀러 (용융 핵)');
    // flame tongues licking along the edges
    [-1, 1].forEach(function (sgn) {
      for (let k = 0; k < 4; k++) {
        const y0 = -0.20 - k * 0.205;
        const w = 0.056 - k * 0.009;
        const h = 0.150 - k * 0.018;
        const pts = [[sgn * (w - 0.006), y0 - 0.055, 0], [sgn * (w + 0.030), y0 - 0.005, 0.004], [sgn * (w + 0.036), y0 + h * 0.55, 0.002], [sgn * (w + 0.014), y0 + h, 0]];
        add('R_SwordSocket', 'flameCore', G_taper(pts, function (t) { return 0.0135 * (0.55 + 0.65 * Math.sin(t * Math.PI)) * Math.pow(1 - t * 0.72, 0.9); }, { seg: 12, rad: 5, uTile: 1, vTile: 0.5, capStart: true, capEnd: true }), '화염 설화 (혀) ' + (k + 1));
      }
    });
    // ember wisps floating off the blade
    [[0.045, -0.30, 0.030], [-0.052, -0.56, 0.028], [0.036, -0.82, 0.026], [-0.03, -1.04, 0.024]].forEach(function (p, i) {
      add('R_SwordSocket', 'flameCore', octaGeo(0.010, 1, 1.5, 1, p[0], p[1], p[2], 0.4 * i), '불티 ' + (i + 1));
    });
    // aura shell around the blade (additive, BackSide)
    add('R_SwordSocket', 'flameHalo', G_loft(mkBlade(1.34, 3.4, 1.15), 14, { uTile: 1, vTile: 2 }), '화염 오라 (블레이드)');
  }
});

/* 2. 서리 장궁 — FROST LONGBOW (전설) */
ITEMS.define({
  id: 'frost_bow', kr: '서리 장궁', en: 'FROST LONGBOW', rarity: '전설', slotKind: 'weapon',
  slots: ['R_SwordSocket'], frame: 'bow', aura: '#6fd4ff',
  build: function (add, ctx) {
    // wrapped grip around origin
    add('R_SwordSocket', 'leatherDark', G_loft([
      { y: -0.115, rx: 0.022, rz: 0.028, n: 2.1 }, { y: -0.060, rx: 0.027, rz: 0.033, n: 2.2 },
      { y: 0.030, rx: 0.028, rz: 0.034, n: 2.2 }, { y: 0.095, rx: 0.024, rz: 0.030, n: 2.1 }, { y: 0.125, rx: 0.020, rz: 0.025, n: 2.0 }
    ], 16, { uTile: 1.4, vTile: 1.4 }), '서리궁 손잡이');
    [-1, 1].forEach(function (sgn) {
      // limb: recurve sweep — limbs along ±Y, belly +Z
      const pts = [[0, sgn * 0.10, 0.028], [0, sgn * 0.25, 0.066], [0, sgn * 0.42, 0.078], [0, sgn * 0.58, 0.050], [0, sgn * 0.72, 0.004], [0, sgn * 0.80, -0.036]];
      add('R_SwordSocket', 'frostSteel', G_taper(pts, function (t) { return 0.026 * (1 - 0.62 * Math.pow(t, 0.9)) + 0.002; }, { seg: 26, rad: 8, uTile: 1.4, vTile: 2.4, capStart: true, capEnd: true }), sgn > 0 ? '서리궁 윗활대' : '서리궁 아랫활대');
      // ice crystal fin along the outer limb
      add('R_SwordSocket', 'frostCore', G_taper([[0, sgn * 0.30, 0.086], [0, sgn * 0.40, 0.104], [0, sgn * 0.52, 0.088], [0, sgn * 0.60, 0.056]], function (t) { return 0.010 * (0.4 + 0.75 * Math.sin(t * Math.PI)); }, { seg: 10, rad: 5, uTile: 1, vTile: 0.6, capStart: true, capEnd: true }), '빙결 결정 가시');
      // frost shards jutting outwards
      for (let k = 0; k < 3; k++) {
        const yy = sgn * (0.24 + k * 0.17);
        add('R_SwordSocket', 'frostCore', G_taper([[0, yy, 0.062 + k * 0.004], [0, yy + sgn * 0.045, 0.112 + k * 0.006], [0, yy + sgn * 0.02, 0.15 + k * 0.006]], function (t) { return 0.009 * (1 - 0.85 * t); }, { seg: 8, rad: 5, uTile: 0.8, vTile: 0.5, capStart: true, capEnd: true }), '서리 파편');
      }
      // horn tip
      add('R_SwordSocket', 'frostSteel', G_taper([[0, sgn * 0.78, -0.028], [0, sgn * 0.835, -0.056], [0, sgn * 0.865, -0.074]], function (t) { return 0.012 * (1 - 0.7 * t); }, { seg: 8, rad: 6, uTile: 0.8, vTile: 0.5, capStart: true, capEnd: true }), '활 끝 뿔');
      // golden wraps
      [0.16, 0.46].forEach(function (yy) {
        const r = G_torus(0.024, 0.0045, 5, 14); r.rotateX(Math.PI / 2); r.translate(0, sgn * yy, yy < 0.3 ? 0.048 : 0.074);
        add('R_SwordSocket', 'brass', r, '활대 금테');
      });
      // aura along the limb
      add('R_SwordSocket', 'frostHalo', G_taper(pts.map(function (p) { return [0, p[1], p[2] + 0.004]; }), function (t) { return 0.050 * (1 - 0.5 * t); }, { seg: 16, rad: 8, uTile: 1, vTile: 1 }), '서리 오라');
    });
    // bowstring
    add('R_SwordSocket', 'string', G_tube([[0, 0.80, -0.050], [0, 0.40, -0.030], [0, 0.0, -0.022], [0, -0.40, -0.030], [0, -0.80, -0.050]], 0.0024, { seg: 22, rad: 5, uTile: 1, vTile: 3 }), '서리궁 시위');
    // grip crystal
    add('R_SwordSocket', 'frostCore', octaGeo(0.022, 0.8, 1.6, 0.7, 0, 0.010, 0.044), '손잡이 서리 결정');
    add('R_SwordSocket', 'brass', G_torus(0.030, 0.005, 5, 16).rotateX(Math.PI / 2).translate(0, 0.128, 0.0), '손잡이 금테');
  }
});

/* 3. 룬 오브 스태프 — RUNE ORB STAFF (전설) */
ITEMS.define({
  id: 'rune_staff', kr: '룬 오브 스태프', en: 'RUNE ORB STAFF', rarity: '전설', slotKind: 'weapon',
  slots: ['R_SwordSocket'], frame: 'staff', aura: '#7fc8ff', spin: { runeRing: 1.5 },
  build: function (add, ctx) {
    // twisted shaft (+Y up)
    add('R_SwordSocket', 'leatherDark', G_taper([[0, -0.80, 0], [0, -0.52, 0.008], [0, -0.24, -0.008], [0, 0.10, 0.006], [0, 0.46, -0.008], [0, 0.70, 0.006]], function (t) { return 0.021 * (1 - 0.16 * t) + 0.002 * Math.sin(t * 22); }, { seg: 22, rad: 8, uTile: 1.2, vTile: 3, capStart: true, capEnd: true }), '스태프 자루');
    // grip wrap
    add('R_SwordSocket', 'leather', G_loft([{ y: -0.11, rx: 0.0245, rz: 0.0245, n: 2.0 }, { y: 0.11, rx: 0.0235, rz: 0.0235, n: 2.0 }], 14, { uTile: 1.6, vTile: 1.2 }), '스태프 손잡이 감개');
    // brass bands
    [-0.42, -0.16, 0.20, 0.50].forEach(function (yy) {
      const b = G_torus(0.0255, 0.0052, 6, 16); b.rotateX(Math.PI / 2); b.translate(0, yy, 0);
      add('R_SwordSocket', 'brass', b, '스태프 황동 테');
    });
    // butt spike
    add('R_SwordSocket', 'brass', G_taper([[0, -0.79, 0], [0, -0.85, 0], [0, -0.90, 0]], function (t) { return 0.018 * (1 - 0.8 * t); }, { seg: 8, rad: 8, uTile: 1, vTile: 0.6, capStart: true, capEnd: true }), '스태프 끝 촉');
    // claw cradle
    for (let k = 0; k < 4; k++) {
      const a = k / 4 * TAU + 0.4;
      const sa = Math.sin(a), ca = Math.cos(a);
      add('R_SwordSocket', 'brass', G_taper([[sa * 0.022, 0.70, ca * 0.022], [sa * 0.098, 0.765, ca * 0.098], [sa * 0.108, 0.865, ca * 0.108], [sa * 0.060, 0.965, ca * 0.060]], function (t) { return 0.0135 * (0.75 + 0.4 * Math.sin(t * Math.PI)) * (1 - 0.35 * t); }, { seg: 12, rad: 6, uTile: 1.4, vTile: 0.8, capStart: true, capEnd: true }), '오브 발톱 ' + (k + 1));
    }
    // rune orb — large emissive sphere + hot core + halo
    add('R_SwordSocket', 'runeOrb', G_sphere(0.084, 22, 16).translate(0, 0.872, 0), '룬 오브');
    add('R_SwordSocket', 'arcaneCore', G_sphere(0.046, 16, 12).translate(0, 0.872, 0), '룬 오브 코어');
    add('R_SwordSocket', 'arcaneHalo', G_sphere(0.150, 16, 12).translate(0, 0.872, 0), '룬 오브 후광');
    // orbiting rune ring (spins in the app loop)
    {
      const ring = G_torus(0.132, 0.0075, 6, 34);
      ring.rotateX(1.15); ring.translate(0, 0.872, 0);
      add('R_SwordSocket', 'runeRing', ring, '룬 궤도 링');
    }
    // floating crystal shards
    [[0.105, 1.02, 0.04, 0.018], [-0.10, 0.73, 0.06, 0.015], [0.02, 0.71, -0.11, 0.014], [-0.09, 1.00, -0.05, 0.012]].forEach(function (p, i) {
      add('R_SwordSocket', 'runeCrystal', octaGeo(p[3], 0.8, 1.6, 0.8, p[0], p[1], p[2], 0.5 * i), '부유 룬 결정 ' + (i + 1));
    });
  }
});

/* 4. 암흑 쌍단검 — SHADOW TWIN DAGGERS (전설) — main hand + off-hand twin */
ITEMS.define({
  id: 'shadow_daggers', kr: '암흑 쌍단검', en: 'SHADOW TWIN DAGGERS', rarity: '전설', slotKind: 'weapon',
  slots: ['R_SwordSocket', 'L_ShieldSocket'],
  frames: { R_SwordSocket: 'daggerR', L_ShieldSocket: 'daggerL' }, aura: '#b06bff',
  build: function (add, ctx) {
    const sock = ctx.socketName;
    const mir = sock === 'L_ShieldSocket';
    const raw = [];
    const A = function (mat, geo, name) { raw.push({ mat: mat, geo: geo, name: name }); };
    // grip
    const gripR = [];
    for (let i = 0; i <= 8; i++) { const y = lerp(0.082, -0.050, i / 8); const r = (i % 2 === 0) ? 0.0165 : 0.0145; gripR.push({ y: y, rx: r, rz: r * 1.16, n: 2.0 }); }
    A('leatherDark', G_loft(gripR, 10, { uTile: 1, vTile: 1.4 }), '쌍단검 손잡이');
    // pommel ring
    const pr = G_torus(0.021, 0.0052, 6, 16); pr.translate(0, 0.102, 0);
    A('steelDark', pr, '폼멜 링');
    A('shadowCore', G_sphere(0.0085, 8, 6).translate(0, 0.102, 0), '폼멜 암흑 핵');
    // guard
    const gd = G_roundBox(0.082, 0.018, 0.026, 0.007, { bevel: 0.004, tile: 8 }); gd.translate(0, -0.056, 0);
    A('steelDark', gd, '단검 가드');
    // curved kukri blade (curve toward +X, tip -Y)
    const bd = [
      { y: -0.052, x: 0.000, rx: 0.024, rz: 0.0090, n: 1.3 },
      { y: -0.130, x: 0.006, rx: 0.031, rz: 0.0085, n: 1.3 },
      { y: -0.230, x: 0.016, rx: 0.034, rz: 0.0078, n: 1.3 },
      { y: -0.330, x: 0.030, rx: 0.030, rz: 0.0066, n: 1.3 },
      { y: -0.430, x: 0.044, rx: 0.020, rz: 0.0050, n: 1.25 },
      { y: -0.510, x: 0.058, rx: 0.008, rz: 0.0030, n: 1.2 },
      { y: -0.548, x: 0.068, rx: 0.002, rz: 0.0010, n: 1.2 }
    ];
    A('obsidian', G_loft(bd, 16, { uTile: 1, vTile: 3 }), '암흑 단검 검신');
    // shadow edge glow along the belly curve
    const edge = [[0.028, -0.075, 0], [0.046, -0.160, 0], [0.052, -0.260, 0], [0.062, -0.360, 0], [0.072, -0.450, 0], [0.082, -0.540, 0]];
    A('shadowCore', G_taper(edge, function (t) { return 0.0062 * (1 - 0.62 * t); }, { seg: 14, rad: 5, uTile: 1, vTile: 1, capStart: true, capEnd: true }), '암흑 칼날 발광선');
    // venomed guard gem
    A('shadowCore', G_sphere(0.012, 10, 8).scale(1.5, 0.7, 0.7).translate(0, -0.056, 0.016), '가드 암흑 보석');
    // aura shell around the blade
    A('shadowHalo', G_loft(bd.map(function (R) { return { y: R.y, x: R.x, rx: R.rx * 1.42, rz: R.rz * 3.4, n: 1.3 }; }), 12, { uTile: 1, vTile: 2 }), '암흑 오라');
    raw.forEach(function (q) {
      add(sock, q.mat, mir ? mirrorGeoX(q.geo) : q.geo, q.name);
    });
  }
});

/* 5. 뇌전 워스피어 — STORM SPEAR (희귀) */
ITEMS.define({
  id: 'storm_spear', kr: '뇌전 스피어', en: 'STORM SPEAR', rarity: '희귀', slotKind: 'weapon',
  slots: ['R_SwordSocket'], frame: 'sword', aura: '#5aa8ff',
  build: function (add, ctx) {
    // grip + shaft (blade toward -Y)
    add('R_SwordSocket', 'leatherDark', G_loft([
      { y: 0.14, rx: 0.018, rz: 0.018, n: 2.0 }, { y: 0.06, rx: 0.020, rz: 0.020, n: 2.0 },
      { y: -0.06, rx: 0.020, rz: 0.020, n: 2.0 }, { y: -0.14, rx: 0.018, rz: 0.018, n: 2.0 }
    ], 12, { uTile: 1.2, vTile: 1.6 }), '스피어 손잡이');
    add('R_SwordSocket', 'stormSteel', G_loft([
      { y: -0.10, rx: 0.019, rz: 0.019, n: 2.4 }, { y: -0.36, rx: 0.018, rz: 0.018, n: 2.4 }, { y: -0.62, rx: 0.020, rz: 0.020, n: 2.4 }
    ], 14, { uTile: 1.2, vTile: 2.4 }), '스피어 자루');
    // counterweight spike (top)
    add('R_SwordSocket', 'stormSteel', G_taper([[0, 0.14, 0], [0, 0.20, 0], [0, 0.26, 0]], function (t) { return 0.018 * (1 - 0.82 * t); }, { seg: 8, rad: 8, uTile: 1, vTile: 0.6, capStart: true, capEnd: true }), '스피어 카운터 촉');
    // brass fittings
    [-0.12, -0.60].forEach(function (yy) {
      const b = G_torus(0.0235, 0.0055, 6, 16); b.rotateX(Math.PI / 2); b.translate(0, yy, 0);
      add('R_SwordSocket', 'brass', b, '스피어 황동 테');
    });
    // leaf-shaped head
    const hd = [
      { y: -0.600, rx: 0.020, rz: 0.014, n: 1.6 }, { y: -0.680, rx: 0.052, rz: 0.014, n: 1.45 },
      { y: -0.790, rx: 0.064, rz: 0.012, n: 1.4 }, { y: -0.940, rx: 0.048, rz: 0.009, n: 1.35 },
      { y: -1.080, rx: 0.026, rz: 0.006, n: 1.3 }, { y: -1.200, rx: 0.008, rz: 0.003, n: 1.2 }, { y: -1.260, rx: 0.002, rz: 0.001, n: 1.2 }
    ];
    add('R_SwordSocket', 'stormSteel', G_loft(hd, 18, { uTile: 1, vTile: 3 }), '뇌전 창날');
    // lightning zigzag core
    const zz = [[0.0, -0.63, 0.011], [0.020, -0.72, 0.011], [-0.018, -0.84, 0.010], [0.016, -0.97, 0.008], [-0.010, -1.08, 0.007], [0.0, -1.20, 0.005]];
    add('R_SwordSocket', 'stormCore', G_tube(zz, 0.0075, { seg: 26, rad: 5, uTile: 1, vTile: 2 }), '뇌전 문양 (번개)');
    // wing prongs at the base of the head
    [-1, 1].forEach(function (sgn) {
      add('R_SwordSocket', 'stormSteel', G_taper([[sgn * 0.018, -0.615, 0], [sgn * 0.070, -0.660, 0], [sgn * 0.110, -0.720, 0], [sgn * 0.120, -0.800, 0]], function (t) { return 0.015 * (1 - 0.8 * t); }, { seg: 10, rad: 6, uTile: 1, vTile: 0.8, capStart: true, capEnd: true }), '창날 측면 갈퀴');
      add('R_SwordSocket', 'stormCore', G_sphere(0.011, 8, 6).translate(sgn * 0.020, -0.612, 0.010), '창날 뇌전 보석');
    });
    // sparks
    [[0.06, -0.84, 0.035], [-0.07, -0.98, -0.03], [0.03, -1.10, 0.04]].forEach(function (p, i) {
      add('R_SwordSocket', 'stormCore', octaGeo(0.009, 1, 1.5, 1, p[0], p[1], p[2], 0.6 * i), '번개 불꽃 ' + (i + 1));
    });
    // aura around the head
    add('R_SwordSocket', 'stormHalo', G_loft(hd.map(function (R) { return { y: R.y, rx: R.rx * 1.34, rz: R.rz * 4.0, n: 1.4 }; }), 14, { uTile: 1, vTile: 2 }), '뇌전 오라');
  }
});

/* ════════════════════════════════════════════════════════════════════════════
   SHIELDS — L_ShieldSocket
   ════════════════════════════════════════════════════════════════════════════ */

/* 6. 황금 카이트 실드 — GOLDEN KITE SHIELD (전설) */
ITEMS.define({
  id: 'gold_kite_shield', kr: '황금 카이트 실드', en: 'GOLDEN KITE SHIELD', rarity: '전설', slotKind: 'shield',
  slots: ['L_ShieldSocket'], frame: 'shield', aura: '#ffc75a',
  build: function (add, ctx) {
    const shFn = function (u, v) {
      const s = (u - 0.5) * 2;
      const yc = lerp(0.392, -0.400, v);
      let wv;
      if (v < 0.34) wv = 0.246 * (0.94 + 0.06 * smooth(0, 0.34, v));
      else { const k = (v - 0.34) / 0.66; wv = 0.246 * Math.pow(Math.max(0, 1 - k * k), 0.88); }
      const x = s * wv;
      const y = yc - 0.036 * s * s * Math.pow(Math.max(0, 1 - v * 2.5), 2);
      const z = 0.030 - 0.050 * Math.pow(x / 0.246, 2) - 0.014 * Math.pow(v, 1.6);
      return [x, y, z];
    };
    add('L_ShieldSocket', 'gold', G_patch(function (u, v) { return shFn(u, v); }, 22, 26, { thick: 0.026, uTile: 1.0, vTile: 1.5 }), '황금 카이트 실드 판');
    // rim
    const rim = [];
    for (let i = 0; i <= 10; i++) rim.push(shFn(0.015, i / 10 * 0.995));
    for (let i = 10; i >= 0; i--) rim.push(shFn(0.985, i / 10 * 0.995));
    for (let i = 1; i <= 8; i++) rim.push(shFn(1 - i / 9, 0.012));
    add('L_ShieldSocket', 'gold', G_tube(rim.map(function (p) { return [p[0], p[1], p[2] + 0.002]; }), 0.0155, { closed: true, seg: 70, rad: 8, uTile: 12, vTile: 1 }), '황금 실드 테두리');
    // inner engraved border
    const inner = [];
    for (let i = 0; i <= 16; i++) inner.push(shFn(lerp(0.14, 0.86, i / 16), 0.07));
    for (let i = 1; i <= 16; i++) inner.push(shFn(0.86, lerp(0.07, 0.72, i / 16)));
    for (let i = 1; i <= 16; i++) inner.push(shFn(lerp(0.86, 0.14, i / 16), 0.72));
    for (let i = 1; i <= 16; i++) inner.push(shFn(0.14, lerp(0.72, 0.07, i / 16)));
    add('L_ShieldSocket', 'brass', G_tube(inner.map(function (p) { return [p[0], p[1], p[2] + 0.014]; }), 0.0058, { closed: true, seg: 70, rad: 6, uTile: 14, vTile: 1 }), '황금 실드 내부 음각선');
    // central sun emblem: dome + rays + ruby
    {
      const bp = [[0.078, 0], [0.078, 0.010], [0.068, 0.028], [0.050, 0.043], [0.024, 0.050], [0.002, 0.052]];
      const boss = G_lathe(bp, 22, { uTile: 1.2, vTile: 0.8, capTop: true });
      boss.rotateX(Math.PI / 2); boss.translate(0, 0.045, 0.062);
      add('L_ShieldSocket', 'gold', boss, '태양 보스');
      for (let k = 0; k < 12; k++) {
        const a = k / 12 * TAU + 0.26;
        const r0 = 0.088, r1 = k % 2 === 0 ? 0.176 : 0.140;
        const c0 = Math.cos(a), s0 = Math.sin(a);
        const p0 = [c0 * r0, 0.045 + s0 * r0, 0.030], p1 = [c0 * (r0 + r1) / 2, 0.045 + s0 * (r0 + r1) / 2, 0.026], p2 = [c0 * r1, 0.045 + s0 * r1, 0.020];
        add('L_ShieldSocket', 'gold', G_taper([p0, p1, p2], function (t) { return 0.0125 * (1 - 0.86 * t); }, { seg: 8, rad: 5, uTile: 0.8, vTile: 0.4, capStart: true, capEnd: true }), '태양 광선 ' + (k + 1));
      }
      add('L_ShieldSocket', 'gemRed', G_sphere(0.032, 14, 10).scale(1, 1, 0.6).translate(0, 0.045, 0.082), '태양 루비');
      add('L_ShieldSocket', 'goldHalo', G_sphere(0.056, 12, 10).scale(1, 1, 0.35).translate(0, 0.045, 0.078), '태양 후광');
    }
    // top crest crown
    [-1, 1].forEach(function (sgn) {
      add('L_ShieldSocket', 'gold', G_taper([[sgn * 0.035, 0.335, 0.032], [sgn * 0.070, 0.395, 0.030], [sgn * 0.098, 0.430, 0.022]], function (t) { return 0.013 * (1 - 0.82 * t); }, { seg: 8, rad: 6, uTile: 0.8, vTile: 0.4, capStart: true, capEnd: true }), '실드 크레스트 뿔');
    });
    add('L_ShieldSocket', 'gemGreen', G_sphere(0.016, 10, 8).scale(1, 1.3, 0.6).translate(0, 0.352, 0.044), '크레스트 에메랄드');
    // rivets
    {
      const rv = [];
      [[0.10, 0.10], [0.10, 0.30], [0.12, 0.50], [0.18, 0.68], [0.32, 0.83], [0.5, 0.93], [0.90, 0.10], [0.90, 0.30], [0.88, 0.50], [0.82, 0.68], [0.68, 0.83],
        [0.30, 0.20], [0.70, 0.20], [0.25, 0.42], [0.75, 0.42], [0.5, 0.84]].forEach(function (uv) {
        const p = shFn(uv[0], uv[1]);
        const g = G_rivet(0.010);
        orientRivet(g, p[0], p[1], p[2] + 0.017, p[0] * 0.4, 0, 1);
        rv.push(g);
      });
      add('L_ShieldSocket', 'brass', mergeGeos(rv), '황금 실드 리벳');
    }
    // back straps
    add('L_ShieldSocket', 'leather', G_tube([[-0.175, 0.075, 0.000], [-0.09, 0.085, -0.010], [0, 0.060, 0.000], [0.09, 0.085, -0.010], [0.175, 0.075, 0.000]], 0.013, { seg: 22, rad: 6, uTile: 5, vTile: 1 }), '실드 팔 스트랩');
    add('L_ShieldSocket', 'leather', G_tube([[0.010, -0.030, -0.004], [0.055, -0.010, -0.036], [0.060, 0.050, -0.034], [0.030, 0.085, -0.012], [0.000, 0.040, 0.000]], 0.011, { seg: 18, rad: 6, uTile: 4, vTile: 1 }), '실드 손잡이 스트랩');
    // golden aura veil in front of the face
    add('L_ShieldSocket', 'goldHalo', G_patch(function (u, v) { const p = shFn(u, v); return [p[0] * 1.08, p[1] * 1.05, p[2] + 0.050]; }, 16, 18, { thick: 0.004, uTile: 1, vTile: 1 }), '황금 오라 장막');
  }
});

/* 7. 가시 원형 방패 — THORN ROUND SHIELD (희귀) */
ITEMS.define({
  id: 'thorn_round_shield', kr: '가시 원형 방패', en: 'THORN ROUND SHIELD', rarity: '희귀', slotKind: 'shield',
  slots: ['L_ShieldSocket'], frame: 'shield', aura: '#7dff8a',
  build: function (add, ctx) {
    const PROF = [[0.000, 0.064], [0.10, 0.060], [0.20, 0.050], [0.27, 0.036], [0.315, 0.020]];
    const zFace = function (r) {
      if (r <= 0) return PROF[0][1];
      for (let j = 1; j < PROF.length; j++) {
        if (r <= PROF[j][0]) { const a = PROF[j - 1], b = PROF[j]; const t = (r - a[0]) / (b[0] - a[0]); return lerp(a[1], b[1], t); }
      }
      return PROF[PROF.length - 1][1];
    };
    // wooden disc (lathe around Y → rotate to face +Z)
    const disc = G_lathe(PROF.map(function (p) { return [p[0], p[1]]; }), 30, { uTile: 2.2, vTile: 2.2, capTop: true });
    disc.rotateX(Math.PI / 2);
    add('L_ShieldSocket', 'thornWood', disc, '원형 방패 목판');
    // plank seams (3 raised battens across the face)
    [-0.16, 0.0, 0.16].forEach(function (xx) {
      const pts = [];
      for (let i = 0; i <= 10; i++) { const yy = lerp(-0.27, 0.27, i / 10); const r = Math.hypot(xx, yy); if (r > 0.305) continue; pts.push([xx, yy, zFace(r) + 0.006]); }
      if (pts.length > 2) add('L_ShieldSocket', 'leatherDark', G_tube(pts, 0.011, { seg: 20, rad: 6, uTile: 3, vTile: 1 }), '판자 이음 띠');
    });
    // iron rim
    const rim = G_torus(0.316, 0.017, 8, 48); rim.translate(0, 0, 0.020);
    add('L_ShieldSocket', 'steelDark', rim, '철제 테두리');
    // central iron boss + spike
    {
      const bp = [[0.090, 0.0], [0.088, 0.020], [0.074, 0.046], [0.046, 0.066], [0.016, 0.075], [0.002, 0.078]];
      const boss = G_lathe(bp, 22, { uTile: 1.2, vTile: 0.8, capTop: true });
      boss.rotateX(Math.PI / 2); boss.translate(0, 0, 0.040);
      add('L_ShieldSocket', 'steelDark', boss, '중앙 철 보스');
      add('L_ShieldSocket', 'steelDark', G_taper([[0, 0, 0.110], [0, 0, 0.155], [0, 0, 0.205]], function (t) { return 0.020 * (1 - 0.88 * t); }, { seg: 8, rad: 8, uTile: 1, vTile: 0.5, capStart: true, capEnd: true }), '중앙 가시');
      add('L_ShieldSocket', 'thornCore', G_sphere(0.013, 8, 6).translate(0, 0, 0.118), '보스 독액 핵');
    }
    // ring of thorns around the rim
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const p0 = [ca * 0.304, sa * 0.304, 0.020], p1 = [ca * 0.360, sa * 0.360, 0.026], p2 = [ca * 0.418, sa * 0.418, 0.030];
      add('L_ShieldSocket', 'steelDark', G_taper([p0, p1, p2], function (t) { return 0.017 * (1 - 0.92 * Math.pow(t, 0.85)); + 0.001; }, { seg: 8, rad: 6, uTile: 1, vTile: 0.5, capStart: true, capEnd: true }), '가시 ' + (k + 1));
      add('L_ShieldSocket', 'thornCore', G_sphere(0.0085, 8, 6).translate(ca * 0.372, sa * 0.372, 0.028), '가시 독 끝');
    }
    // glowing thorn marks on the face
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * TAU + 0.52;
      const ca = Math.cos(a), sa = Math.sin(a);
      const p0 = [ca * 0.125, sa * 0.125, zFace(0.125) + 0.010], p1 = [ca * 0.235, sa * 0.235, zFace(0.235) + 0.008];
      add('L_ShieldSocket', 'thornCore', G_taper([p0, [(p0[0] + p1[0]) / 2 + sa * 0.018, (p0[1] + p1[1]) / 2 - ca * 0.018, p1[2] + 0.004], p1], function (t) { return 0.007 * (0.5 + 0.7 * Math.sin(t * Math.PI)); }, { seg: 8, rad: 5, uTile: 0.8, vTile: 0.5, capStart: true, capEnd: true }), '가시 문양 ' + (k + 1));
    }
    // aura ring + back straps
    const halo = G_torus(0.352, 0.012, 6, 44); halo.translate(0, 0, 0.012);
    add('L_ShieldSocket', 'thornHalo', halo, '가시 오라 링');
    add('L_ShieldSocket', 'leather', G_tube([[-0.175, 0.075, -0.006], [-0.09, 0.085, -0.016], [0, 0.060, -0.006], [0.09, 0.085, -0.016], [0.175, 0.075, -0.006]], 0.013, { seg: 22, rad: 6, uTile: 5, vTile: 1 }), '실드 팔 스트랩');
  }
});

/* ════════════════════════════════════════════════════════════════════════════
   HELMETS — HelmetSocket (authored in world-rest coords around the head → ctx.W)
   ════════════════════════════════════════════════════════════════════════════ */

/* 8. 왕관 투구 — CROWN HELM (전설) */
ITEMS.define({
  id: 'crown_helm', kr: '왕관 투구', en: 'CROWN HELM', rarity: '전설', slotKind: 'helmet',
  slots: ['HelmetSocket'], frame: null, aura: '#ffd166', spin: { goldHalo: 0.9 },
  build: function (add, ctx) {
    const W = ctx.W;
    // rounded dome
    add('HelmetSocket', 'steel', W(G_loft([
      { y: 1.788, rx: 0.099, rz: 0.112, z: 0.016, n: 2.0 }, { y: 1.812, rx: 0.103, rz: 0.116, z: 0.015, n: 2.0 },
      { y: 1.840, rx: 0.102, rz: 0.115, z: 0.014, n: 2.0 }, { y: 1.868, rx: 0.094, rz: 0.107, z: 0.011, n: 2.0 },
      { y: 1.894, rx: 0.078, rz: 0.090, z: 0.006, n: 2.0 }, { y: 1.916, rx: 0.054, rz: 0.064, z: 0.000, n: 2.0 },
      { y: 1.932, rx: 0.024, rz: 0.030, z: -0.006, n: 2.0 }, { y: 1.940, rx: 0.006, rz: 0.008, z: -0.010, n: 2.0 }
    ], 28, { uTile: 2.2, vTile: 1.6, capTop: true })), '왕관 투구 돔');
    // crown band (gold) around the brow
    add('HelmetSocket', 'gold', W(G_band({ a0: 0, a1: TAU, yTop: 1.858, yBot: 1.812, rxTop: 0.105, rzTop: 0.118, rxBot: 0.107, rzBot: 0.120, cz: 0.014, thick: 0.013, nu: 34, nv: 3, uTile: 8, vTile: 0.5 })), '왕관 띠 (금)');
    add('HelmetSocket', 'gold', W(G_tube(ellipsePts(0, 1.858, 0.014, 0.105, 0.118, 30), 0.0055, { closed: true, seg: 44, rad: 6, uTile: 8, vTile: 1 })), '왕관 상단 테두리');
    // crown points — 8 gold spikes (front pair taller, with orb finials)
    const nPts = 8;
    for (let k = 0; k < nPts; k++) {
      const a = k / nPts * TAU + Math.PI / 8;
      const sa = Math.sin(a), ca = Math.cos(a);
      const tall = Math.abs(sa) < 0.45 ? 0.088 : (Math.abs(sa) < 0.9 ? 0.066 : 0.052);
      const r0 = 0.106, r1 = 0.116;
      const x0 = sa * r0, z0 = 0.014 + ca * r0 * 1.12;
      const x1 = sa * r1, z1 = 0.014 + ca * r1 * 1.12;
      add('HelmetSocket', 'gold', W(G_taper([[x0, 1.852, z0], [x1, 1.852 + tall * 0.55, z1], [x1 * 0.98, 1.852 + tall, z1 * 0.995]], function (t) { return 0.0175 * (1 - 0.74 * t) + 0.002; }, { seg: 8, rad: 6, uTile: 1, vTile: 0.6, capStart: true, capEnd: true })), '왕관 봉 ' + (k + 1));
      add('HelmetSocket', 'gold', W(G_sphere(0.0085, 8, 6).translate(x1 * 0.98, 1.855 + tall, z1 * 0.995)), '왕관 진주 ' + (k + 1));
    }
    // front center crest: ruby + gold mounting
    add('HelmetSocket', 'gemRed', W(G_sphere(0.020, 12, 9).scale(1, 1.25, 0.6).translate(0, 1.836, 0.138)), '이마 루비');
    add('HelmetSocket', 'gold', W(G_frame(0.058, 0.070, 0.010, 0.014, 0.024).translate(0, 1.836, 0.130)), '이마 금 장식 테');
    // nasal guard
    add('HelmetSocket', 'steel', W(G_taper([[0, 1.880, 0.124], [0, 1.850, 0.132], [0, 1.812, 0.134], [0, 1.790, 0.132]], function (t) { return 0.011 * (0.7 + 0.5 * Math.sin(t * Math.PI)); }, { seg: 10, rad: 6, uTile: 2, vTile: 0.6, capStart: true, capEnd: true })), '코등 가드');
    // cheek / neck guard
    const cheekFn = function (a) { const aa = Math.min(a, TAU - a); return 1.700 - 0.060 * smooth(0.95, 2.2, aa); };
    add('HelmetSocket', 'steel', W(G_band({ a0: 0.86, a1: TAU - 0.86, yTop: 1.804, yBotFn: cheekFn, rxTop: 0.101, rzTop: 0.114, rxBot: 0.094, rzBot: 0.108, cz: 0.014, thick: 0.012, nu: 26, nv: 5, uTile: 3.0, vTile: 0.9 })), '볼가드 · 목가리개');
    add('HelmetSocket', 'gold', W(G_tube(bandRimPts(0.86, TAU - 0.86, cheekFn, 0.094, 0.108, 22, 0, 0.014), 0.0052, { seg: 34, rad: 6, uTile: 8, vTile: 1 })), '볼가드 금 테두리');
    // hovering golden halo ring (spins)
    const halo = G_torus(0.092, 0.0055, 6, 30); halo.rotateX(Math.PI / 2); halo.translate(0, 1.962, -0.004);
    add('HelmetSocket', 'goldHalo', W(halo), '왕관 오라 링');
  }
});

/* 9. 후드 마스크 — HOOD MASK (희귀) */
ITEMS.define({
  id: 'hood_mask', kr: '후드 마스크', en: 'HOOD MASK', rarity: '희귀', slotKind: 'helmet',
  slots: ['HelmetSocket'], frame: null, aura: '#a56bff', spin: { shadowHalo: 0.7 },
  build: function (add, ctx) {
    const W = ctx.W;
    // rounded cowl hood
    const aOpen = 1.05;
    const hoodFn = function (u, v) {
      const k = 1 - smooth(0.0, 0.60, v);
      const aS = aOpen - 0.42 * k;
      const a = lerp(aS, TAU - aS, u);
      const edge = Math.pow(Math.abs(2 * u - 1), 1.5);
      const yTop = 1.828;
      const yBot = 1.512 + 0.100 * edge;
      const y = lerp(yTop, yBot, v);
      const flare = 1 + 0.042 * edge * (0.3 + 0.7 * v);
      const vv = Math.pow(v, 0.8);
      const topRound = 0.90 + 0.10 * smooth(0.0, 0.16, v);
      const rx = lerp(0.090, lerp(0.118, 0.115, smooth(0.60, 1.0, v)), vv) * flare * topRound;
      const rz = lerp(0.104, lerp(0.130, 0.126, smooth(0.60, 1.0, v)), vv) * flare * topRound;
      const fwd = 0.026 * edge * Math.pow(v, 1.2);
      return [Math.sin(a) * rx, y, 0.016 + Math.cos(a) * (rz + fwd)];
    };
    add('HelmetSocket', 'clothBlack', W(G_patch(hoodFn, 32, 10, { thick: 0.015, thickFn: function (u, v) { return 0.55 + 0.45 * smooth(0, 0.10, Math.min(u, 1 - u)) * (0.5 + 0.5 * v); }, uTile: 2.8, vTile: 2.0, flip: true })), '후드 (옆·뒤)');
    add('HelmetSocket', 'darkSoft', W(G_sphere(0.094, 12, 10).scale(1.02, 1.06, 0.50).translate(0, 1.77, -0.018)), '후드 안쪽 그늘');
    const rimPts = [];
    for (let i = 0; i <= 18; i++) { const p = hoodFn(0, i / 18); rimPts.push([p[0], p[1], p[2] + 0.005]); }
    for (let i = 1; i <= 18; i++) { const p = hoodFn(1, 1 - i / 18); rimPts.push([p[0], p[1], p[2] + 0.005]); }
    add('HelmetSocket', 'clothBlack', W(G_taper(rimPts, function (t) { return 0.0115 * (0.8 + 0.32 * Math.sin(t * Math.PI)); }, { seg: 40, rad: 7, uTile: 7, vTile: 1.4, capStart: true, capEnd: true })), '후드 얼굴 테두리 롤');
    // rounded crown (smooth cosine dome)
    const crownRings = [];
    for (let i = 0; i <= 9; i++) {
      const t = i / 9, ang = t * Math.PI * 0.5;
      crownRings.push({ y: 1.808 + 0.128 * Math.sin(ang), rx: 0.018 + 0.082 * Math.cos(ang), rz: 0.024 + 0.090 * Math.cos(ang), z: 0.012 - 0.070 * t * t, n: 2.0 });
    }
    add('HelmetSocket', 'clothBlack', W(G_loft(crownRings, 28, { uTile: 2.6, vTile: 1.5, capTop: true })), '후드 정수리 (라운딩)');
    // short soft tail
    add('HelmetSocket', 'clothBlack', W(G_taper([[0, 1.918, -0.058], [0, 1.922, -0.124], [0, 1.898, -0.186], [0, 1.850, -0.222]], function (t) { return 0.034 * (1 - 0.85 * Math.pow(t, 1.15)) + 0.005; }, { seg: 12, rad: 8, uTile: 2.2, vTile: 1.2, capStart: true, capEnd: true })), '후드 꼬리');
    // leather half-mask over the lower face (nose bridge → chin)
    add('Head', 'leatherDark', G_patch(function (u, v) {
      const phi = (u - 0.5) * 2.9;
      const ap = Math.abs(phi);
      const yTop = 1.7625 + 0.014 * Math.pow(ap / 1.45, 2) - 0.004 * Math.cos(ap * 7.5);
      const yBot = 1.620 - 0.006 * ap;
      const y = lerp(yTop, yBot, v);
      const nose = 0.024 * Math.exp(-phi * phi * 15) * smooth(0.0, 0.20, v) * (1 - smooth(0.42, 0.72, v));
      const bulge = Math.sin(Math.min(1, v * 1.1) * Math.PI * 0.6);
      const rx = 0.0805 + 0.0075 * bulge * 0.5 + 0.009 * smooth(0.30, 0.85, v) - 0.014 * smooth(0.80, 1.0, v);
      const rz = 0.0960 + 0.010 * bulge * 0.5 + 0.010 * smooth(0.25, 0.8, v) - 0.012 * smooth(0.82, 1.0, v);
      return [Math.sin(phi) * rx, y, 0.016 + Math.cos(phi) * (rz + nose)];
    }, 24, 10, { thick: 0.008, thickFn: function (u, v) { return (0.45 + 0.55 * Math.pow(Math.max(0.001, Math.sin(u * Math.PI)), 0.38)) * (0.7 + 0.3 * v); }, uTile: 1.5, vTile: 1.1, flip: false }), '가죽 반가면');
    add('Head', 'brass', G_taper([[-0.070, 1.784, 0.062], [-0.045, 1.767, 0.092], [-0.018, 1.760, 0.106], [0, 1.759, 0.110], [0.018, 1.760, 0.106], [0.045, 1.767, 0.092], [0.070, 1.784, 0.062]], function (t) { return 0.0040 * (0.8 + 0.3 * Math.sin(t * Math.PI)); }, { seg: 14, rad: 6, uTile: 2, vTile: 0.4, capStart: true, capEnd: true }), '가면 윗 테 (황동)');
    // stitched seams + buckle
    [-0.030, 0.0, 0.030].forEach(function (xx) {
      add('Head', 'darkSoft', G_tube([[xx * 1.2, 1.752, 0.1105 - Math.abs(xx) * 0.16], [xx, 1.705, 0.1185 - Math.abs(xx) * 0.12], [xx * 1.1, 1.650, 0.104 - Math.abs(xx) * 0.10]], 0.0028, { seg: 10, rad: 5, uTile: 1, vTile: 0.5 }), '가면 박음질');
    });
    // eye slit shadow + glowing eyes
    add('Head', 'darkSoft', G_sphere(0.016, 10, 8).scale(1.75, 0.50, 0.50).translate(0, 1.8005, 0.0995), '눈두덩 그늘 띠');
    [-1, 1].forEach(function (sgn) {
      const e = G_sphere(0.0068, 8, 6); e.scale(1.25, 0.8, 0.5); e.translate(sgn * 0.031, 1.781, 0.1085);
      add('Head', 'shadowCore', e, '발광 눈동자');
    });
    // shadow aura ring around the shoulders
    const halo = G_torus(0.155, 0.008, 6, 34); halo.rotateX(Math.PI / 2); halo.translate(0, 1.560, 0.004);
    add('HelmetSocket', 'shadowHalo', W(halo), '그림자 오라 링');
  }
});

/* 10. 서리 서클릿 — FROST CIRCLET (희귀) */
ITEMS.define({
  id: 'frost_circlet', kr: '서리 서클릿', en: 'FROST CIRCLET', rarity: '희귀', slotKind: 'helmet',
  slots: ['HelmetSocket'], frame: null, aura: '#7fd8ff', spin: { frostHalo: 1.0 },
  build: function (add, ctx) {
    const W = ctx.W;
    // twin silver bands
    [-1, 0].forEach(function (k) {
      const t = G_torus(0.078, 0.0062, 8, 40); t.rotateX(Math.PI / 2); t.scale(1, 1, 1.12);
      t.translate(0, 1.846 + k * -0.014, 0.014);
      add('HelmetSocket', 'frostSteel', W(t), k === 0 ? '서클릿 상단 은띠' : '서클릿 하단 은띠');
    });
    // center ice crystal (tall octahedron)
    add('HelmetSocket', 'frostCore', W(octaGeo(0.026, 0.72, 1.65, 0.45, 0, 1.866, 0.104, 0)), '이마 빙결 결정');
    add('HelmetSocket', 'frostSteel', W(G_torus(0.020, 0.0038, 6, 16).translate(0, 1.858, 0.100)), '결정 좌대');
    // side crystals
    [-1.25, -0.72, -0.36, 0.36, 0.72, 1.25].forEach(function (a, i) {
      const r = 0.086, y = 1.852 + (i === 1 || i === 4 ? 0.008 : 0);
      add('HelmetSocket', 'frostCore', W(octaGeo(0.011 + (Math.abs(a) < 0.8 ? 0.005 : 0), 0.8, 1.7, 0.6, Math.sin(a) * r, y, 0.014 + Math.cos(a) * r * 1.12, 0)), '얼음 파편 ' + (i + 1));
      add('HelmetSocket', 'frostSteel', W(G_sphere(0.0085, 8, 6).translate(Math.sin(a) * r, 1.846, 0.014 + Math.cos(a) * r * 1.12)), '은 장식구');
    });
    // back clasp
    const cl = G_roundBox(0.030, 0.022, 0.012, 0.006, { bevel: 0.003, tile: 8 }); cl.translate(0, 1.848, 0.014 - 0.088);
    add('HelmetSocket', 'frostSteel', W(cl), '서클릿 뒷 잠금쇠');
    // frost halo ring
    const halo = G_torus(0.086, 0.0065, 6, 32); halo.rotateX(Math.PI / 2); halo.scale(1, 1, 1.12); halo.translate(0, 1.902, 0.008);
    add('HelmetSocket', 'frostHalo', W(halo), '서리 오라 링');
  }
});

/* ════════════════════════════════════════════════════════════════════════════
   PAULDRONS — L/R_PauldronSocket (world-rest left shoulder → ctx.W mirrors for R)
   ════════════════════════════════════════════════════════════════════════════ */

/* 11. 용비늘 폴드론 — DRAGONSCALE PAULDRON (전설) */
ITEMS.define({
  id: 'dragon_pauldron', kr: '용비늘 폴드론', en: 'DRAGONSCALE PAULDRON', rarity: '전설', slotKind: 'pauldron',
  slots: ['L_PauldronSocket', 'R_PauldronSocket'], frame: null, aura: '#4dffa0',
  build: function (add, ctx) {
    const W = ctx.W;
    const sock = ctx.socketName;
    const A = function (mat, geo, name) { add(sock, mat, W(geo), name); };
    // main scale cap
    const cx = 0.196, cy = 1.545, cz = 0.004, rx = 0.119, ry = 0.083, rz = 0.129;
    const capFn = function (u, v) {
      const a = u * TAU;
      const lamMax = 0.94 + 1.02 * smooth(-0.35, 0.80, Math.cos(a));
      const lam = v * lamMax;
      const tilt = 0.056 * Math.pow(Math.sin(lam), 1.15) * Math.max(0, Math.cos(a));
      return [cx + rx * Math.sin(lam) * Math.cos(a), cy + ry * Math.cos(lam) - tilt, cz + rz * Math.sin(lam) * Math.sin(a)];
    };
    A('dragonScale', G_patch(capFn, 26, 9, { thick: 0.015, uTile: 2.4, vTile: 1.5, flip: true }), '용비늘 캡');
    // gold rim
    const rim = []; for (let i = 0; i < 26; i++) rim.push(capFn(i / 26, 1));
    A('gold', G_tube(rim, 0.0068, { closed: true, seg: 44, rad: 6, uTile: 8, vTile: 1 }), '용비늘 테두리 (금)');
    // two hanging scale lames (below the cap, matching the leather-pauldron silhouette)
    [0, 1].forEach(function (k) {
      const lameFn = function (u, v) {
        const psi = lerp(-1.32, 1.32, u);
        const r = lerp(0.098 + 0.010 * k, 0.114 + 0.010 * k, v);
        const rz2 = lerp(0.108 + 0.010 * k, 0.126 + 0.010 * k, v);
        const y = lerp(1.462 - k * 0.062, 1.396 - k * 0.058 + 0.018 * Math.pow(psi / 1.32, 2), v);
        return [0.214 + 0.007 * k + r * Math.cos(psi), y, 0.004 + rz2 * Math.sin(psi)];
      };
      A('dragonScale', G_patch(lameFn, 20, 4, { thick: 0.013, uTile: 2.0, vTile: 0.9, flip: true }), '용비늘 겹판 ' + (k + 1));
      const rr = []; for (let i = 0; i <= 18; i++) rr.push(lameFn(i / 18, 1));
      A('gold', G_tube(rr, 0.0058, { seg: 28, rad: 6, uTile: 8, vTile: 1 }), '비늘 겹판 금테 ' + (k + 1));
      const rv = [];
      [0.16, 0.5, 0.84].forEach(function (f) { const q = lameFn(f, 0.72); const g = G_rivet(0.0082); orientRivet(g, q[0], q[1], q[2], q[0] - 0.22, 0.1, q[2] - 0.004); rv.push(g); });
      A('gold', mergeGeos(rv), '비늘 겹판 금 리벳 ' + (k + 1));
    });
    // big horn crest sweeping back-up over the cap
    A('steelDark', G_taper([[0.092, 1.612, 0.004], [0.146, 1.652, 0.004], [0.208, 1.672, 0.002], [0.276, 1.658, -0.006], [0.326, 1.612, -0.022]], function (t) { return 0.024 * (1 - 0.76 * Math.pow(t, 1.1)) + 0.002; }, { seg: 18, rad: 7, uTile: 3, vTile: 1.4, capStart: true, capEnd: true }), '용 뿔 크레스트');
    // dorsal spikes along the ridge (rising above the crest)
    [[0.128, 1.632, 0.046], [0.196, 1.662, 0.058], [0.262, 1.652, 0.050], [0.310, 1.606, 0.038]].forEach(function (p, k) {
      A('steelDark', G_taper([[p[0], p[1], 0.004], [p[0] + 0.008, p[1] + p[2] * 0.6, 0.004], [p[0] + 0.022, p[1] + p[2], 0.004]], function (t) { return 0.014 * (1 - 0.86 * t); }, { seg: 8, rad: 6, uTile: 1, vTile: 0.5, capStart: true, capEnd: true }), '등가시 ' + (k + 1));
    });
    // glowing rune line riding on the crest
    const rune = [[0.100, 1.640, 0.004], [0.150, 1.676, 0.004], [0.208, 1.696, 0.004], [0.268, 1.680, -0.002], [0.316, 1.630, -0.010]];
    A('dragonCore', G_tube(rune, 0.0058, { seg: 22, rad: 5, uTile: 8, vTile: 1 }), '용비늘 발광 문양');
    // gold rivets around the cap rim + dragon-eye gem on the front of the cap
    const rv = [];
    for (let i = 0; i < 10; i++) { const q = capFn(i / 10 + 0.03, 0.90); const g = G_rivet(0.0088); orientRivet(g, q[0], q[1], q[2], q[0] - cx, q[1] - cy, q[2] - cz); rv.push(g); }
    A('gold', mergeGeos(rv), '용비늘 금 리벳');
    A('gemGreen', G_sphere(0.016, 10, 8).scale(1.1, 1.15, 0.7).translate(0.258, 1.566, 0.086), '용의 눈 보석');
    A('gold', G_torus(0.022, 0.0048, 6, 16).rotateY(0.9).translate(0.256, 1.566, 0.082), '용의 눈 금 좌대');
    // green aura shell
    A('dragonHalo', G_patch(function (u, v) { const p = capFn(u, v); return [cx + (p[0] - cx) * 1.15, cy + (p[1] - cy) * 1.2, cz + (p[2] - cz) * 1.15]; }, 18, 6, { thick: 0.004, uTile: 2, vTile: 1, flip: true }), '용비늘 오라');
  }
});

/* 12. 황금 견갑 — GOLDEN PAULDRON (전설) */
ITEMS.define({
  id: 'gold_pauldron', kr: '황금 견갑', en: 'GOLDEN PAULDRON', rarity: '전설', slotKind: 'pauldron',
  slots: ['L_PauldronSocket', 'R_PauldronSocket'], frame: null, aura: '#ffc95a',
  build: function (add, ctx) {
    const W = ctx.W;
    const sock = ctx.socketName;
    const A = function (mat, geo, name) { add(sock, mat, W(geo), name); };
    const cx = 0.196, cy = 1.548, cz = 0.004, rx = 0.128, ry = 0.094, rz = 0.138;
    const capFn = function (u, v) {
      const a = u * TAU;
      const lamMax = 0.94 + 1.08 * smooth(-0.35, 0.80, Math.cos(a));
      const lam = v * lamMax;
      const tilt = 0.058 * Math.pow(Math.sin(lam), 1.15) * Math.max(0, Math.cos(a));
      return [cx + rx * Math.sin(lam) * Math.cos(a), cy + ry * Math.cos(lam) - tilt, cz + rz * Math.sin(lam) * Math.sin(a)];
    };
    A('gold', G_patch(capFn, 28, 10, { thick: 0.015, uTile: 2.6, vTile: 1.5, flip: true }), '황금 폴드론 캡');
    const rim = []; for (let i = 0; i < 28; i++) rim.push(capFn(i / 28, 1));
    A('brass', G_tube(rim, 0.0072, { closed: true, seg: 46, rad: 6, uTile: 8, vTile: 1 }), '황금 캡 테두리');
    // layered lames
    [0, 1].forEach(function (k) {
      const lameFn = function (u, v) {
        const psi = lerp(-1.34, 1.34, u);
        const r = lerp(0.100 + k * 0.012, 0.118 + k * 0.012, v);
        const rz2 = lerp(0.110 + k * 0.012, 0.126 + k * 0.012, v);
        const y = lerp(1.482 - k * 0.064, 1.408 - k * 0.060 + 0.018 * Math.pow(psi / 1.34, 2), v);
        return [0.216 + k * 0.008 + r * Math.cos(psi), y, 0.004 + rz2 * Math.sin(psi)];
      };
      A('gold', G_patch(lameFn, 20, 4, { thick: 0.013, uTile: 2.0, vTile: 0.9, flip: true }), '황금 라메 ' + (k + 1));
      const rr = []; for (let i = 0; i <= 18; i++) rr.push(lameFn(i / 18, 1));
      A('brass', G_tube(rr, 0.0058, { seg: 28, rad: 6, uTile: 8, vTile: 1 }), '황금 라메 테두리 ' + (k + 1));
      const rv = [];
      [0.16, 0.5, 0.84].forEach(function (f) { const q = lameFn(f, 0.78); const g = G_rivet(0.0082); orientRivet(g, q[0], q[1], q[2], q[0] - 0.22, 0.1, q[2] - 0.004); rv.push(g); });
      A('gemRed', mergeGeos(rv.map(function (g) { g.scale(0.85, 0.85, 0.85); return g; })), '황금 라메 보석 박 ' + (k + 1));
    });
    // grand crest ridge
    A('gold', G_tube([[0.090, 1.582, 0.004], [0.132, 1.612, 0.004], [0.190, 1.634, 0.004], [0.250, 1.616, 0.004], [0.300, 1.570, 0.004], [0.328, 1.510, 0.004]], 0.0115, { seg: 26, rad: 8, uTile: 4, vTile: 1 }), '황금 크레스트');
    // filigree swirls
    [-1, 1].forEach(function (sgn) {
      A('brass', G_tube([[0.170, 1.600, sgn * 0.040], [0.205, 1.612, sgn * 0.074], [0.245, 1.596, sgn * 0.086], [0.268, 1.560, sgn * 0.072]], 0.0048, { seg: 16, rad: 5, uTile: 4, vTile: 1 }), '황금 세공 문양');
    });
    // ruby centerpiece
    A('gemRed', G_sphere(0.024, 12, 9).scale(1.0, 1.2, 0.62).translate(0.212, 1.602, 0.118), '홍옥 보석');
    A('brass', G_torus(0.030, 0.0052, 6, 18).translate(0.212, 1.602, 0.112), '홍옥 좌대');
    // gold halo shell
    A('goldHalo', G_patch(function (u, v) { const p = capFn(u, v); return [cx + (p[0] - cx) * 1.15, cy + (p[1] - cy) * 1.2, cz + (p[2] - cz) * 1.15]; }, 18, 6, { thick: 0.004, uTile: 2, vTile: 1, flip: true }), '황금 오라');
  }
});

/* 13. 흑요석 견갑 — OBSIDIAN PAULDRON (희귀) */
ITEMS.define({
  id: 'obsidian_pauldron', kr: '흑요석 견갑', en: 'OBSIDIAN PAULDRON', rarity: '희귀', slotKind: 'pauldron',
  slots: ['L_PauldronSocket', 'R_PauldronSocket'], frame: null, aura: '#a25bff',
  build: function (add, ctx) {
    const W = ctx.W;
    const sock = ctx.socketName;
    const A = function (mat, geo, name) { add(sock, mat, W(geo), name); };
    const cx = 0.196, cy = 1.548, cz = 0.004, rx = 0.115, ry = 0.084, rz = 0.124;
    const capFn = function (u, v) {
      const a = u * TAU;
      const lamMax = 0.92 + 1.0 * smooth(-0.35, 0.80, Math.cos(a));
      const lam = v * lamMax;
      const tilt = 0.050 * Math.pow(Math.sin(lam), 1.15) * Math.max(0, Math.cos(a));
      return [cx + rx * Math.sin(lam) * Math.cos(a), cy + ry * Math.cos(lam) - tilt, cz + rz * Math.sin(lam) * Math.sin(a)];
    };
    A('obsidian', G_patch(capFn, 24, 8, { thick: 0.014, uTile: 2.2, vTile: 1.4, flip: true }), '흑요석 캡');
    const rim = []; for (let i = 0; i < 24; i++) rim.push(capFn(i / 24, 1));
    A('steelDark', G_tube(rim, 0.0062, { closed: true, seg: 40, rad: 6, uTile: 8, vTile: 1 }), '흑요석 테두리');
    // jagged crystal spires
    [[0.130, 1.606, 0.086, 2.2], [0.196, 1.630, 0.112, 2.6], [0.262, 1.608, 0.094, 2.3], [0.302, 1.556, 0.060, 1.9], [0.168, 1.590, -0.052, 1.7]].forEach(function (p, k) {
      const g = new THREE.OctahedronGeometry(0.030, 0);
      g.scale(0.78, p[3], 0.70);
      g.rotateZ(-0.30 + k * 0.05);
      g.translate(p[0], p[1] + p[2] * 0.40, p[3] > 0 ? 0.004 : p[2]);
      A('obsidian', g, '흑요석 결정 ' + (k + 1));
      A('shadowCore', G_taper([[p[0], p[1] + p[2] * 0.10, 0.004], [p[0], p[1] + p[2] * 0.55, 0.004], [p[0], p[1] + p[2] * 1.0, 0.004]], function (t) { return 0.0042 * (1 - 0.6 * t); }, { seg: 8, rad: 5, uTile: 0.8, vTile: 0.5, capStart: true, capEnd: true }), '결정 균열 발광');
    });
    // dark rim spikes
    for (let k = 0; k < 5; k++) {
      const a = lerp(-0.9, 0.9, k / 4);
      const p0 = capFn(0.5 + a / TAU, 0.96);
      A('steelDark', G_taper([p0, [p0[0] + Math.sin(a) * 0.03 + 0.02, p0[1] - 0.030, p0[2] + Math.sin(a) * 0.02 - 0.02], [p0[0] + Math.sin(a) * 0.05 + 0.038, p0[1] - 0.052, p0[2] + Math.sin(a) * 0.03 - 0.03]], function (t) { return 0.0095 * (1 - 0.85 * t); }, { seg: 8, rad: 5, uTile: 0.8, vTile: 0.5, capStart: true, capEnd: true }), '가시 못 ' + (k + 1));
    }
    // purple aura
    A('shadowHalo', G_patch(function (u, v) { const p = capFn(u, v); return [cx + (p[0] - cx) * 1.16, cy + (p[1] - cy) * 1.22, cz + (p[2] - cz) * 1.16]; }, 16, 6, { thick: 0.004, uTile: 2, vTile: 1, flip: true }), '흑요석 오라');
    A('gemPurple', G_sphere(0.013, 10, 8).translate(0.196, 1.596, 0.110), '심연 보석');
  }
});

/* ════════════════════════════════════════════════════════════════════════════
   build a drop-item Group in its socket space (merged per material)
   ════════════════════════════════════════════════════════════════════════════ */
ITEMS.buildGroup = function (def, socketName, cls, M, JW) {
  const jw = JW[socketName] || JW['SOCKET_' + socketName] || { x: 0, y: 0, z: 0 };
  const jwv = new THREE.Vector3(jw.x || 0, jw.y || 0, jw.z || 0);
  const mirror = (def.slotKind === 'pauldron') && socketName.charAt(0) === 'R';
  const ctx = {
    socketName: socketName, cls: cls, mirror: mirror, def: def,
    W: function (g) { if (mirror) g = mirrorGeoX(g); g.translate(-jwv.x, -jwv.y, -jwv.z); return g; }
  };
  const parts = [];
  const add = function (_node, mat, geo, name) { if (geo && geo.attributes && geo.attributes.position && geo.attributes.position.count > 0) parts.push({ mat: mat, geo: geo, name: name || mat }); return geo; };
  def.build(add, ctx);

  const group = new THREE.Group();
  group.name = 'ITEM_' + def.id + '_' + socketName;
  group.userData.itemId = def.id; group.userData.itemGroup = true; group.userData.socket = socketName;

  const byMat = {};
  for (let i = 0; i < parts.length; i++) { const p = parts[i]; (byMat[p.mat] = byMat[p.mat] || []).push(p); }
  let tris = 0, verts = 0, meshes = 0;
  const spinners = [];
  Object.keys(byMat).forEach(function (matName) {
    const list = byMat[matName];
    let geo = list.length === 1 ? list[0].geo : mergeGeos(list.map(function (p) { return p.geo; }));
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    if (!geo.index) {
      const n = geo.attributes.position.count;
      const idx = new Uint32Array(n);
      for (let q = 0; q < n; q++) idx[q] = q;
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
    }
    geo.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array(geo.attributes.uv.array), 2));
    const mat = M[matName];
    if (!mat) throw new Error('item material missing: ' + matName);
    const st = geoStats(geo);
    tris += st.tris; verts += st.verts; meshes++;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'I_' + def.id + '_' + matName;
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.parts = list.map(function (p) { return p.name; });
    mesh.userData.itemId = def.id;
    if (mat.blending === THREE.AdditiveBlending) mesh.userData.aura = true;
    group.add(mesh);
    if (def.spin && def.spin[matName]) spinners.push({ mesh: mesh, speed: def.spin[matName] });
  });
  group.userData.spinners = spinners;
  group.userData.stats = { tris: tris, verts: verts, meshes: meshes, parts: parts.length };
  return { group: group, tris: tris, verts: verts, meshes: meshes, parts: parts.length };
};

ITEMS.get = function (id) { return ITEMS.byId[id] || null; };
ITEMS.manifest = function () {
  return ITEMS.list.map(function (d) { return { id: d.id, kr: d.kr, en: d.en, rarity: d.rarity, slots: d.slots, slotKind: d.slotKind, aura: d.aura }; });
};

/* ══════════ 40_anim.js ══════════ */
/* 다크초코 3D 엔진 v4 — self-built 3D motion: Idle / Run / Attack + 3D slash VFX controller */
'use strict';

const ANIM = {
  durations: { idle: 4.0, run: 0.62, attack: 1.05 }
};
ANIM.DUR = {
  warrior: { idle: 4.0, run: 0.62, attack: 1.05 },
  archer: { idle: 4.0, run: 0.62, attack: 1.36 },
  mage: { idle: 4.0, run: 0.62, attack: 1.28 },
  assassin: { idle: 4.0, run: 0.62, attack: 0.82 },
  fwarrior: { idle: 4.0, run: 0.62, attack: 1.05 },
  farcher: { idle: 4.0, run: 0.62, attack: 1.36 },
  fmage: { idle: 4.0, run: 0.62, attack: 1.28 },
  fassassin: { idle: 4.0, run: 0.62, attack: 0.82 }
};
/* female presets ('f'+base) share the base class motion grammar */
ANIM.baseClass = function (cls) {
  return (cls && cls.charAt(0) === 'f' && ANIM.DUR[cls.slice(1)]) ? cls.slice(1) : (cls || 'warrior');
};
ANIM.durFor = function (cls) { return ANIM.DUR[cls] || ANIM.DUR[ANIM.baseClass(cls)] || ANIM.DUR.warrior; };

/* piecewise track with smooth easing: pts = [[t,v],...] ascending t */
function track(t, pts) {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) {
      const a = pts[i - 1], b = pts[i];
      const f = (t - a[0]) / (b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * (f * f * (3 - 2 * f));
    }
  }
  return pts[pts.length - 1][1];
}

ANIM.apply = function (rig, name, t, cls) {
  const B = rig.nodes, RE = rig.restEuler;
  cls = cls || (rig && rig.cls) || 'warrior';
  // reset every joint to rest
  for (let i = 0; i < CHAR.JOINTS.length; i++) {
    const n = CHAR.JOINTS[i][0];
    const e = RE[n];
    B[n].rotation.set(e[0], e[1], e[2]);
  }
  B.Pelvis.position.set(0, 0.955, 0);
  if (name === 'idle') { ANIM.poseIdle(B, RE, t); if (ANIM.tweak) ANIM.tweak(cls, B, RE, 'idle', t); }
  else if (name === 'run') { ANIM.poseRun(B, RE, t); if (ANIM.tweak) ANIM.tweak(cls, B, RE, 'run', t); }
  else if (name === 'attack') {
    const base = ANIM.baseClass(cls);
    const fn = ANIM['poseAttack_' + base] || ANIM.poseAttack;
    /* attack timelines are authored over the normalized 0..1 window scaled to the class attack duration */
    const dur = ANIM.durFor(cls).attack || 1.0;
    fn(B, RE, clamp(t / dur, 0, 1));
  }
};

ANIM.poseIdle = function (B, RE, t) {
  const w = TAU / 4.0;
  const b = Math.sin(w * t);                    // breath
  const s2 = Math.sin(w * t * 0.5 + 0.4);      // slow sway
  function set(name, dx, dy, dz) {
    const e = RE[name];
    B[name].rotation.set(e[0] + (dx || 0), e[1] + (dy || 0), e[2] + (dz || 0));
  }
  B.Pelvis.position.set(0.004 * s2, 0.955 - 0.004 + 0.004 * b, 0);
  set('Pelvis', 0.006 * b, 0.015 * s2, 0.008 * s2);
  set('Spine', 0.010 * b, -0.010 * s2, -0.006 * s2);
  set('Chest', 0.020 * b, 0.012 * s2, 0.004 * s2);
  set('Neck', -0.010 * b, -0.010 * s2, 0);
  set('Head', -0.012 * b + 0.02, 0.055 * Math.sin(w * t * 0.5 - 0.5), 0.012 * s2);
  // right arm (sword) breathing + micro swing
  set('R_Shoulder', 0, 0.015 * b, 0.010 * b);
  set('R_UpperArm', -0.020 - 0.022 * b, 0.015 * s2, -0.025 * b);
  set('R_Forearm', -0.030 * b - 0.02 * s2, 0.02 * s2, 0);
  set('R_Hand', 0.045 * Math.sin(w * t * 0.5 + 0.9), 0.03 * s2, 0.035 * Math.sin(w * t * 0.5 + 0.2));
  // left arm (shield) micro hold
  set('L_Shoulder', 0, -0.012 * b, -0.008 * b);
  set('L_UpperArm', -0.018 * b, -0.012 * s2, 0.022 * b);
  set('L_Forearm', -0.028 * b, -0.015 * s2, 0);
  set('L_Hand', 0.02 * Math.sin(w * t * 0.5 + 1.4), -0.02 * s2, 0);
  // legs: weight shift
  set('L_Thigh', 0.012 * s2, 0, 0.010 * s2);
  set('R_Thigh', -0.010 * s2, 0, -0.012 * s2);
  set('L_Shin', 0.016 * b, 0, 0);
  set('R_Shin', 0.010 * b, 0, 0);
  set('L_Foot', -0.010 * b, 0, 0);
  set('R_Foot', -0.006 * b, 0, 0);
  // cape gentle billow
  set('Cape_0', 0.030 * Math.sin(w * t) + 0.018 * Math.sin(w * 2.1 * t + 0.4), 0, 0.018 * Math.sin(w * 0.5 * t));
  set('Cape_1', 0.055 * Math.sin(w * t - 0.55) + 0.028 * Math.sin(w * 2.3 * t + 1.1), 0, 0.026 * Math.sin(w * 0.5 * t - 0.3));
  set('Cape_2', 0.085 * Math.sin(w * t - 1.15) + 0.048 * Math.sin(w * 2.6 * t + 1.7), 0, 0.04 * Math.sin(w * 0.5 * t - 0.7));
};

ANIM.poseRun = function (B, RE, t) {
  const p = TAU * t / 0.62;
  const sin = Math.sin, cos = Math.cos;
  function set(name, dx, dy, dz) {
    const e = RE[name];
    B[name].rotation.set(e[0] + (dx || 0), e[1] + (dy || 0), e[2] + (dz || 0));
  }
  // bob + forward lean
  B.Pelvis.position.set(0, 0.955 - 0.030 + 0.030 * Math.abs(Math.sin(p + 0.35)), 0);
  set('Pelvis', 0.16, 0.14 * sin(p), 0.030 * sin(p));
  set('Spine', 0.19, -0.10 * sin(p), -0.02 * sin(p));
  set('Chest', 0.09, -0.17 * sin(p), -0.03 * sin(p));
  set('Neck', -0.13, 0.02 * sin(p), 0);
  set('Head', -0.17, 0.09 * sin(p), 0);

  // legs (opposite phase)
  function leg(side, ph) {
    const th = -0.18 - 0.82 * sin(ph);
    const kn = 0.20 + 1.45 * Math.pow(Math.max(0, sin(ph - 4.712 + 0.55)), 1.15);
    const ft = -(th + kn) * 0.42 + 0.10;
    set(side + '_Thigh', th, 0, 0);
    set(side + '_Shin', kn, 0, 0);
    set(side + '_Foot', ft, 0, 0);
  }
  leg('L', p);
  leg('R', p + Math.PI);

  // arms: right arm (sword) swings with left leg; left arm (shield) in a modest guard
  set('R_Shoulder', 0.03 * sin(p), 0.05 * sin(p), 0);
  set('R_UpperArm', -0.18 - 0.48 * sin(p), 0.02, -0.10);
  set('R_Forearm', -0.38 - 0.20 * sin(p + 0.5), 0, 0);
  set('R_Hand', 0.08 + 0.08 * sin(p + 1.0), 0, 0.04 * sin(p));
  set('L_Shoulder', 0, -0.04 * sin(p), 0);
  set('L_UpperArm', -0.20 + 0.14 * sin(p), 0, 0.14);
  set('L_Forearm', -0.34 + 0.06 * sin(p + 0.4), 0, 0);
  set('L_Hand', 0.26 - 0.05 * sin(p + 0.4), 0.06, -0.03);
  // cape streaming back + flutter
  set('Cape_0', 0.46 + 0.08 * sin(2 * p + 0.3), 0, 0.04 * sin(p + 0.8));
  set('Cape_1', 0.20 + 0.14 * sin(2 * p - 0.5), 0, 0.05 * sin(p + 0.2));
  set('Cape_2', 0.16 + 0.18 * sin(2 * p - 1.3), 0, 0.06 * sin(p - 0.4));
};

ANIM.poseAttack = function (B, RE, t) {
  t = clamp(t, 0, 1);
  function set(name, dx, dy, dz) {
    const e = RE[name];
    B[name].rotation.set(e[0] + (dx || 0), e[1] + (dy || 0), e[2] + (dz || 0));
  }
  // keys: windup 0→0.26, hold 0.26→0.36, strike 0.36→0.50, follow 0.50→0.68, recover →1
  set('R_UpperArm',
    track(t, [[0, 0], [0.24, -2.32], [0.34, -2.55], [0.50, -0.95], [0.58, -0.72], [0.76, -0.62], [1, 0]]),
    0,
    track(t, [[0, 0], [0.24, -0.28], [0.34, -0.30], [0.50, -0.06], [0.60, -0.02], [1, 0]]));
  set('R_Forearm',
    track(t, [[0, 0], [0.24, -0.72], [0.34, -0.88], [0.50, -0.10], [0.58, 0.02], [0.76, -0.02], [1, 0]]),
    0, 0);
  set('R_Hand',
    track(t, [[0, 0], [0.24, -0.25], [0.34, -0.42], [0.46, 0.05], [0.52, 0.32], [0.64, 0.24], [1, 0]]),
    0,
    track(t, [[0, 0], [0.34, -0.12], [0.52, 0.18], [0.64, 0.12], [1, 0]]));
  set('R_Shoulder', 0, 0, track(t, [[0, 0], [0.24, -0.16], [0.34, -0.18], [0.50, 0.06], [1, 0]]));
  set('L_Shoulder', 0, 0, track(t, [[0, 0], [0.24, 0.07], [0.52, 0.05], [1, 0]]));
  set('L_UpperArm',
    track(t, [[0, 0], [0.24, -0.28], [0.34, -0.34], [0.52, -0.30], [0.64, -0.26], [1, -0.04]]),
    0,
    track(t, [[0, 0], [0.24, 0.22], [0.34, 0.27], [0.52, 0.24], [0.64, 0.20], [1, 0]]));
  set('L_Forearm',
    track(t, [[0, 0], [0.24, -0.45], [0.34, -0.56], [0.52, -0.58], [0.64, -0.52], [1, -0.04]]),
    0, 0);
  set('L_Hand',
    track(t, [[0, 0], [0.24, 0.58], [0.34, 0.72], [0.52, 0.74], [0.64, 0.66], [1, 0.02]]),
    track(t, [[0, 0], [0.34, 0.10], [0.52, 0.06], [1, 0]]),
    track(t, [[0, 0], [0.34, -0.06], [0.52, -0.04], [1, 0]]));
  set('Spine',
    track(t, [[0, 0], [0.24, -0.10], [0.34, -0.12], [0.50, 0.22], [0.58, 0.26], [0.76, 0.14], [1, 0]]),
    track(t, [[0, 0], [0.24, -0.16], [0.34, -0.18], [0.50, 0.10], [0.58, 0.12], [0.76, 0.06], [1, 0]]),
    0);
  set('Chest',
    track(t, [[0, 0], [0.24, -0.04], [0.50, 0.16], [0.58, 0.18], [0.76, 0.09], [1, 0]]),
    track(t, [[0, 0], [0.24, -0.22], [0.34, -0.24], [0.50, 0.12], [0.58, 0.14], [0.76, 0.07], [1, 0]]),
    track(t, [[0, 0], [0.34, -0.04], [0.52, 0.04], [1, 0]]));
  set('Pelvis',
    0,
    track(t, [[0, 0], [0.24, -0.10], [0.34, -0.11], [0.52, 0.08], [0.62, 0.09], [0.8, 0.03], [1, 0]]),
    track(t, [[0, 0], [0.34, 0.02], [0.52, -0.03], [1, 0]]));
  B.Pelvis.position.set(0,
    0.955 + track(t, [[0, 0], [0.24, 0.012], [0.38, 0.0], [0.52, -0.058], [0.64, -0.060], [0.82, -0.02], [1, 0]]),
    track(t, [[0, 0], [0.36, 0.01], [0.52, 0.07], [0.64, 0.075], [0.84, 0.02], [1, 0]]));
  set('Neck', track(t, [[0, 0], [0.50, 0.06], [1, 0]]), track(t, [[0, 0], [0.24, 0.08], [0.52, -0.04], [1, 0]]), 0);
  set('Head',
    track(t, [[0, 0], [0.24, -0.03], [0.52, 0.14], [0.64, 0.14], [1, 0]]),
    track(t, [[0, 0], [0.24, 0.16], [0.34, 0.18], [0.52, -0.06], [0.64, -0.06], [1, 0]]),
    0);

  // legs: forward left step, right leg braces back
  set('L_Thigh', track(t, [[0, 0], [0.34, -0.08], [0.52, -0.40], [0.64, -0.42], [0.84, -0.16], [1, 0]]), 0, track(t, [[0, 0], [0.52, 0.04], [1, 0]]));
  set('L_Shin', track(t, [[0, 0], [0.34, 0.10], [0.52, 0.40], [0.64, 0.42], [0.84, 0.18], [1, 0]]), 0, 0);
  set('L_Foot', track(t, [[0, 0], [0.34, -0.04], [0.52, -0.06], [0.84, -0.02], [1, 0]]), 0, 0);
  set('R_Thigh', track(t, [[0, 0], [0.34, 0.10], [0.52, 0.26], [0.64, 0.28], [0.84, 0.10], [1, 0]]), 0, track(t, [[0, 0], [0.52, -0.04], [1, 0]]));
  set('R_Shin', track(t, [[0, 0], [0.34, 0.10], [0.52, 0.42], [0.64, 0.44], [0.84, 0.18], [1, 0]]), 0, 0);
  set('R_Foot', track(t, [[0, 0], [0.52, 0.22], [0.64, 0.23], [0.84, 0.08], [1, 0]]), 0, 0);

  // cape whips with the strike
  set('Cape_0', track(t, [[0, 0.02], [0.24, 0.10], [0.42, -0.10], [0.52, 0.34], [0.70, 0.18], [1, 0.02]]), 0,
    track(t, [[0, 0], [0.52, -0.05], [0.7, 0.03], [1, 0]]));
  set('Cape_1', track(t, [[0, 0.02], [0.24, 0.12], [0.45, -0.14], [0.56, 0.40], [0.72, 0.16], [1, 0.02]]), 0,
    track(t, [[0, 0], [0.56, -0.06], [0.74, 0.04], [1, 0]]));
  set('Cape_2', track(t, [[0, 0.02], [0.24, 0.15], [0.48, -0.18], [0.60, 0.44], [0.78, 0.12], [1, 0.02]]), 0,
    track(t, [[0, 0], [0.60, -0.08], [0.78, 0.05], [1, 0]]));
};

/* attack VFX window (0..1 of the attack timeline) */
ANIM.slashWindow = [0.355, 0.745];
ANIM.slashFor = function (cls) {
  cls = ANIM.baseClass(cls);
  if (cls === 'assassin') return { win: [0.205, 0.545], pos: [0.02, 1.06, 0.40], scale: 0.78 };
  if (cls === 'mage') return null;
  if (cls === 'archer') return null;
  return { win: [0.355, 0.745], pos: [0.05, 1.14, 0.44], scale: 1.0 };
};

/* ── 3D slash ribbon (arc sweep, rebuilt per frame) ── */
ANIM.SLASH = { rIn: 0.62, rOut: 0.90, aStart: 2.28, aEnd: -0.66, arc: 0.84, segs: 48 };

ANIM.makeSlash = function () {
  const group = new THREE.Group();
  group.name = 'VFX_Slash';
  group.visible = false;
  const S = ANIM.SLASH;
  const pos = new Float32Array((S.segs + 1) * 2 * 3);
  const uv = new Float32Array((S.segs + 1) * 2 * 2);
  const idx = [];
  for (let i = 0; i <= S.segs; i++) {
    const f = i / S.segs;
    uv[i * 4] = f; uv[i * 4 + 1] = 0;
    uv[i * 4 + 2] = f; uv[i * 4 + 3] = 1;
    if (i < S.segs) {
      const A = i * 2, B = A + 1, C = A + 2, D = A + 3;
      idx.push(A, B, D, A, D, C);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  // comet texture: u 0 (tail) → 1 (bright head)
  const W = 512, H = 64;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1);
    const across = Math.pow(Math.max(0, Math.sin(v * Math.PI)), 0.72);
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1);
      const outer = 0.30 + 0.70 * smooth(0.30, 0.96, v);
      const a = Math.pow(u, 2.2) * across * outer * (1 - smooth(0.965, 1.0, u)) * 0.92;
      const core = Math.pow(u, 4.6) * Math.pow(Math.max(0, Math.sin(v * Math.PI)), 4.0) * smooth(0.55, 0.88, v) * (1 - smooth(0.93, 1.0, u));
      const i = (y * W + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = Math.min(255, 140 + 115 * core);
      img.data[i + 2] = Math.min(255, 56 + 170 * core);
      img.data[i + 3] = Math.min(255, 255 * a);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  if (THREE.SRGBColorSpace !== undefined) tex.colorSpace = THREE.SRGBColorSpace; else tex.encoding = THREE.sRGBEncoding;
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    side: THREE.DoubleSide, toneMapped: false, opacity: 1.0
  });
  const ribbon = new THREE.Mesh(geo, mat);
  ribbon.frustumCulled = false;
  group.add(ribbon);
  const ribbon2 = new THREE.Mesh(geo, mat.clone());
  ribbon2.position.z = 0.014;
  group.add(ribbon2);
  group.userData = { ribbon: ribbon, ribbon2: ribbon2, tex: tex };
  return group;
};

ANIM.setSlashSweep = function (slash, aTail, aHead) {
  const S = ANIM.SLASH;
  const rb = slash.userData.ribbon;
  const p = rb.geometry.attributes.position;
  for (let i = 0; i <= S.segs; i++) {
    const f = i / S.segs;
    const a = lerp(aTail, aHead, f);
    // widen towards the head
    const taper = 0.15 + 0.85 * Math.sin(Math.min(1, f * 1.02 + 0.04) * Math.PI * 0.5);
    const ro = lerp(S.rIn + 0.02, S.rOut, taper);
    p.setXYZ(i * 2, Math.cos(a) * S.rIn, Math.sin(a) * S.rIn, 0);
    p.setXYZ(i * 2 + 1, Math.cos(a) * ro, Math.sin(a) * ro, 0);
  }
  p.needsUpdate = true;
  rb.geometry.computeBoundingSphere();
};

ANIM.updateSlash = function (slash, attackT, playing, cls) {
  const cfg = ANIM.slashFor(cls || 'warrior');
  const t = clamp(attackT, 0, 1);
  if (!cfg || !playing || t < cfg.win[0] || t > cfg.win[1]) {
    slash.visible = false;
    return;
  }
  const win = cfg.win;
  slash.visible = true;
  const S = ANIM.SLASH;
  const s = (t - win[0]) / (win[1] - win[0]); // 0..1
  const head = lerp(S.aStart, S.aEnd, easeInOut(Math.min(1, s * 1.35)));
  const tail = Math.max(S.aEnd - 0.4, head - S.arc);
  ANIM.setSlashSweep(slash, tail, head);
  const fade = 1 - smooth(0.62, 1.0, s);
  slash.userData.ribbon.material.opacity = 0.9 * fade;
  slash.userData.ribbon2.material.opacity = 0.42 * fade * smooth(0.0, 0.25, s);
  if (cls === 'assassin') {
    slash.rotation.set(-0.18, 0.10, 0.10 - 0.32 * s);
    slash.position.set(cfg.pos[0], cfg.pos[1] - 0.04 * s, cfg.pos[2] + 0.03 * s);
  } else {
    slash.rotation.set(-0.16, 0.08, -0.06);
    slash.position.set(cfg.pos[0], cfg.pos[1] - 0.10 * s, cfg.pos[2] + 0.03 * s);
  }
  const sc = (cfg.scale || 1) * (0.96 + 0.12 * s);
  slash.scale.set(sc, sc, sc);
};

/* ─────────── class-specific idle / run tweaks (staff hold, orb hand, crouch) ─────────── */
ANIM.tweak = function (cls, B, RE, name, t) {
  cls = ANIM.baseClass(cls);
  function add(name, dx, dy, dz) {
    const e = RE[name];
    B[name].rotation.set(e[0] + (dx || 0), e[1] + (dy || 0), e[2] + (dz || 0));
  }
  function addCur(name, dx, dy, dz) {
    B[name].rotation.x += dx || 0; B[name].rotation.y += dy || 0; B[name].rotation.z += dz || 0;
  }
  if (cls === 'mage') {
    if (name === 'idle') {
      // staff hand steady at the side, orb palm raised in front-left
      addCur('R_UpperArm', -0.06, 0, 0.06);
      addCur('R_Forearm', -0.28, 0, 0.05);
      addCur('L_UpperArm', -0.34, 0.10, 0.14);
      addCur('L_Forearm', -1.02, 0.15, 0.0);
      addCur('L_Hand', 0.12, 0.0, 0.10);
    } else if (name === 'run') {
      addCur('R_UpperArm', -0.10, 0, 0.10);
      addCur('R_Forearm', -0.45, 0, 0.05);
      addCur('L_UpperArm', -0.42, 0.05, 0.10);
      addCur('L_Forearm', -0.95, 0.10, 0);
      addCur('L_Hand', 0.10, 0, 0.08);
      // long robe cape hangs closer to the back (no stiff board)
      addCur('Cape_0', -0.42, 0, 0);
      addCur('Cape_1', -0.15, 0, 0);
      addCur('Cape_2', -0.12, 0, 0);
    }
  } else if (cls === 'assassin') {
    if (name === 'idle') {
      B.Pelvis.position.y -= 0.030;
      addCur('Pelvis', 0.05, 0.05, 0);
      addCur('Spine', 0.10, -0.03, 0);
      addCur('Chest', 0.05, -0.04, 0);
      addCur('Head', -0.12, 0.02, 0);
      addCur('L_Thigh', -0.10, 0, 0.04);
      addCur('R_Thigh', -0.06, 0, -0.04);
      addCur('L_Shin', 0.18, 0, 0); addCur('R_Shin', 0.14, 0, 0);
      addCur('L_Foot', -0.08, 0, 0); addCur('R_Foot', -0.08, 0, 0);
      addCur('R_UpperArm', -0.18, 0, -0.10);
      addCur('R_Forearm', -0.42, 0, 0);
      addCur('L_UpperArm', -0.20, 0, 0.12);
      addCur('L_Forearm', -0.48, 0, 0);
      addCur('R_Hand', 0.10, 0, 0);
      addCur('L_Hand', 0.10, 0, 0);
    } else if (name === 'run') {
      B.Pelvis.position.y -= 0.045;
      addCur('Spine', 0.10, 0, 0);
      addCur('Chest', 0.06, 0, 0);
      addCur('R_Forearm', -0.30, 0, 0);
      addCur('L_Forearm', -0.30, 0, 0);
    }
  } else if (cls === 'archer') {
    if (name === 'idle') {
      addCur('L_UpperArm', -0.06, 0, 0.08);
      addCur('L_Forearm', -0.16, 0, 0);
      addCur('R_UpperArm', -0.05, 0, -0.05);
      addCur('R_Forearm', -0.22, 0, 0);
    } else if (name === 'run') {
      addCur('L_UpperArm', 0.06, 0, 0.06);
      addCur('L_Forearm', -0.20, 0, 0);
    }
  }
};

/* ─────────── ARCHER attack: draw & loose (1.36s) ─────────── */
ANIM.poseAttack_archer = function (B, RE, t) {
  t = clamp(t, 0, 1);
  function set(name, dx, dy, dz) {
    const e = RE[name];
    B[name].rotation.set(e[0] + (dx || 0), e[1] + (dy || 0), e[2] + (dz || 0));
  }
  // raise bow arm (L) 0→0.22, hold aiming through draw 0.22→0.46, recoil 0.52→0.64, relax →1
  const aim = track(t, [[0, 0], [0.20, 1], [0.56, 1], [0.72, 0.86], [1, 0]]);
  set('L_UpperArm', -1.42 * aim, 0.18 * aim, 0.16 * aim);
  set('L_Forearm', -0.10 * aim, 0.06 * aim, 0.04 * aim);
  set('L_Hand', 0.10 * aim + track(t, [[0.50, 0], [0.56, -0.22], [0.66, 0.12], [0.82, 0], [1, 0]]), 0, 0);
  set('L_Shoulder', 0, 0, 0.10 * aim);
  // right hand draws string to cheek 0.08→0.24, holds 0.24→0.46, release snap 0.46→0.56, relax 0.66→1
  const draw = track(t, [[0, 0], [0.10, 0.55], [0.26, 1], [0.455, 1], [0.56, 0.18], [0.74, 0.10], [1, 0]]);
  set('R_UpperArm', -1.02 * draw, 0.26 * draw, 0.34 * draw);
  set('R_Forearm', -2.10 * draw, 0.20 * draw, 0);
  set('R_Hand', -0.15 * draw + track(t, [[0.455, 0], [0.52, 0.55], [0.62, 0.10], [1, 0]]), 0, 0.10 * draw);
  set('R_Shoulder', 0, -0.10 * draw, 0.08 * draw);
  // torso twists right shoulder back (negative Y), slight lean; snap open on release
  set('Spine', -0.05 * aim + track(t, [[0, 0], [0.26, -0.07], [0.455, -0.08], [0.56, 0.05], [0.8, 0.01], [1, 0]]),
    -0.14 * draw + track(t, [[0.455, 0], [0.56, 0.10], [0.8, 0.02], [1, 0]]), 0);
  set('Chest', -0.04 * aim, -0.26 * draw + track(t, [[0.455, 0], [0.56, 0.14], [0.8, 0.03], [1, 0]]), 0);
  set('Head', -0.03 * aim, 0.26 * draw, 0);
  set('Neck', 0, 0.08 * draw, 0);
  B.Pelvis.position.set(0.006 * aim,
    0.955 + track(t, [[0, 0], [0.24, -0.022], [0.455, -0.026], [0.56, -0.014], [0.8, -0.006], [1, 0]]),
    track(t, [[0, 0], [0.22, -0.012], [0.455, -0.016], [0.56, 0.030], [0.72, 0.026], [1, 0]]));
  set('Pelvis', 0, -0.10 * draw + track(t, [[0.455, 0], [0.56, 0.07], [0.8, 0.01], [1, 0]]), 0);
  // stance: left foot forward, right braced
  set('L_Thigh', -0.16 * aim, 0, 0.06 * aim);
  set('L_Shin', 0.16 * aim, 0, 0);
  set('L_Foot', -0.02 * aim, 0, 0);
  set('R_Thigh', 0.10 * aim, 0, -0.06 * aim);
  set('R_Shin', 0.16 * aim, 0, 0);
  set('R_Foot', -0.06 * aim, 0, 0);
  // cape streams out with the draw, flares on release
  set('Cape_0', 0.05 * aim + track(t, [[0.46, 0], [0.60, 0.14], [0.8, 0.04], [1, 0]]), 0, 0.03 * Math.sin(t * 12) * aim);
  set('Cape_1', 0.08 * aim + track(t, [[0.46, 0], [0.64, 0.18], [0.84, 0.05], [1, 0]]), 0, 0);
  set('Cape_2', 0.10 * aim + track(t, [[0.46, 0], [0.68, 0.20], [0.88, 0.05], [1, 0]]), 0, 0);
};

/* ─────────── MAGE attack: charge · thrust cast · burst (1.28s) ─────────── */
ANIM.poseAttack_mage = function (B, RE, t) {
  t = clamp(t, 0, 1);
  function set(name, dx, dy, dz) {
    const e = RE[name];
    B[name].rotation.set(e[0] + (dx || 0), e[1] + (dy || 0), e[2] + (dz || 0));
  }
  const rise = track(t, [[0, 0], [0.26, 1], [0.44, 1], [0.52, 1.10], [0.72, 1.04], [1, 0]]);
  const tremble = Math.sin(t * 70) * 0.012 * pulse(t, 0.28, 0.34, 0.44, 0.50);
  // staff arm (R): lift → thrust forward at 0.46–0.56 → hold → lower
  set('R_UpperArm', -1.52 * rise + track(t, [[0.44, 0], [0.54, -0.34], [0.74, -0.26], [1, 0]]) + tremble, 0.10 * rise, 0.22 * rise);
  set('R_Forearm', -0.62 * rise + track(t, [[0.44, 0], [0.54, 0.46], [0.74, 0.34], [1, 0]]), 0.08 * rise, 0);
  set('R_Hand', 0.24 * rise, 0, 0.10 * rise);
  set('R_Shoulder', 0, 0.06 * rise, 0.16 * rise);
  // orb hand (L): palm forward, pushes at the cast
  set('L_UpperArm', -1.22 * rise + track(t, [[0.44, 0], [0.54, -0.26], [0.74, -0.18], [1, 0]]) - tremble, 0.14 * rise, 0.34 * rise);
  set('L_Forearm', -0.78 * rise + track(t, [[0.44, 0], [0.54, 0.52], [0.74, 0.38], [1, 0]]), 0.20 * rise, 0.10 * rise);
  set('L_Hand', 0.18 * rise - track(t, [[0.44, 0], [0.54, -0.45], [0.74, -0.30], [1, 0]]), 0, 0.14 * rise);
  set('L_Shoulder', 0, 0.08 * rise, 0.12 * rise);
  // torso: lean back gathering, then whip forward on the cast
  set('Spine', track(t, [[0, 0], [0.26, -0.10], [0.44, -0.12], [0.54, 0.17], [0.74, 0.13], [1, 0]]),
    track(t, [[0, 0], [0.26, 0.14], [0.44, 0.16], [0.54, -0.06], [0.74, -0.04], [1, 0]]), 0);
  set('Chest', track(t, [[0, 0], [0.26, -0.06], [0.44, -0.08], [0.54, 0.12], [0.74, 0.09], [1, 0]]),
    track(t, [[0, 0], [0.26, 0.18], [0.44, 0.20], [0.54, -0.08], [0.74, -0.05], [1, 0]]), 0);
  set('Head', track(t, [[0, 0], [0.26, 0.08], [0.44, 0.10], [0.54, -0.10], [0.74, -0.07], [1, 0]]),
    track(t, [[0, 0], [0.26, -0.16], [0.44, -0.18], [0.54, 0.05], [1, 0]]), 0);
  B.Pelvis.position.set(0,
    0.955 + track(t, [[0, 0], [0.26, 0.012], [0.44, 0.016], [0.54, -0.052], [0.74, -0.046], [1, 0]]),
    track(t, [[0, 0], [0.26, -0.020], [0.44, -0.026], [0.54, 0.060], [0.74, 0.052], [1, 0]]));
  set('Pelvis', 0, track(t, [[0, 0], [0.26, 0.06], [0.44, 0.07], [0.54, -0.04], [0.74, -0.03], [1, 0]]), 0);
  // stance
  set('L_Thigh', track(t, [[0, 0], [0.30, -0.10], [0.54, -0.30], [0.74, -0.26], [1, 0]]), 0, track(t, [[0, 0], [0.54, 0.06], [1, 0]]));
  set('L_Shin', track(t, [[0, 0], [0.30, 0.10], [0.54, 0.30], [0.74, 0.26], [1, 0]]), 0, 0);
  set('L_Foot', track(t, [[0, 0], [0.54, -0.06], [1, 0]]), 0, 0);
  set('R_Thigh', track(t, [[0, 0], [0.30, 0.06], [0.54, 0.20], [0.74, 0.18], [1, 0]]), 0, track(t, [[0, 0], [0.54, -0.05], [1, 0]]));
  set('R_Shin', track(t, [[0, 0], [0.30, 0.12], [0.54, 0.30], [0.74, 0.26], [1, 0]]), 0, 0);
  set('R_Foot', track(t, [[0, 0], [0.54, 0.14], [0.74, 0.12], [1, 0]]), 0, 0);
  // cape billows with the surge
  set('Cape_0', track(t, [[0, 0.01], [0.26, -0.07], [0.44, -0.10], [0.56, 0.30], [0.76, 0.14], [1, 0.01]]), 0, track(t, [[0, 0], [0.56, -0.05], [0.76, 0.03], [1, 0]]));
  set('Cape_1', track(t, [[0, 0.01], [0.26, -0.08], [0.46, -0.12], [0.60, 0.36], [0.78, 0.14], [1, 0.01]]), 0, track(t, [[0, 0], [0.60, -0.06], [0.78, 0.04], [1, 0]]));
  set('Cape_2', track(t, [[0, 0.01], [0.26, -0.10], [0.48, -0.15], [0.64, 0.40], [0.82, 0.12], [1, 0.01]]), 0, track(t, [[0, 0], [0.64, -0.08], [0.82, 0.05], [1, 0]]));
};

/* ─────────── ASSASSIN attack: cross slash → backhand stab (0.82s) ─────────── */
ANIM.poseAttack_assassin = function (B, RE, t) {
  t = clamp(t, 0, 1);
  function set(name, dx, dy, dz) {
    const e = RE[name];
    B[name].rotation.set(e[0] + (dx || 0), e[1] + (dy || 0), e[2] + (dz || 0));
  }
  // R arm: windup (0→0.20), slash across (0.20→0.36), hold low (0.36→0.55), recover →1
  set('R_UpperArm',
    track(t, [[0, 0], [0.18, -1.28], [0.24, -1.42], [0.36, -0.42], [0.52, -0.25], [0.75, -0.18], [1, 0]]),
    track(t, [[0, 0], [0.18, 0.42], [0.36, -0.30], [0.52, -0.22], [1, 0]]),
    track(t, [[0, 0], [0.18, -0.62], [0.24, -0.66], [0.36, 0.34], [0.52, 0.22], [0.75, 0.16], [1, 0]]));
  set('R_Forearm',
    track(t, [[0, 0], [0.18, -1.05], [0.24, -1.15], [0.36, -0.22], [0.52, -0.30], [0.75, -0.42], [1, 0]]),
    0, 0);
  set('R_Hand', track(t, [[0, 0], [0.18, -0.30], [0.24, -0.40], [0.36, 0.22], [0.52, 0.10], [1, 0]]),
    0, track(t, [[0, 0], [0.18, -0.25], [0.36, 0.30], [0.52, 0.16], [1, 0]]));
  set('R_Shoulder', 0, track(t, [[0, 0], [0.18, -0.16], [0.36, 0.12], [1, 0]]), track(t, [[0, 0], [0.18, 0.10], [0.36, -0.08], [1, 0]]));
  // L arm: coiled (0→0.30), backhand stab forward (0.34→0.48), hold, recover →1
  set('L_UpperArm',
    track(t, [[0, 0], [0.20, -0.72], [0.34, -1.25], [0.48, -1.58], [0.62, -1.48], [0.82, -0.80], [1, 0]]),
    track(t, [[0, 0], [0.20, 0.20], [0.48, -0.16], [1, 0]]),
    track(t, [[0, 0], [0.20, 0.56], [0.34, 0.42], [0.48, 0.04], [0.62, 0.08], [1, 0]]));
  set('L_Forearm',
    track(t, [[0, 0], [0.20, -1.22], [0.34, -1.05], [0.48, -0.14], [0.62, -0.20], [0.82, -0.62], [1, 0]]),
    0, 0);
  set('L_Hand', track(t, [[0, 0], [0.20, -0.26], [0.48, 0.16], [0.62, 0.08], [1, 0]]),
    0, track(t, [[0, 0], [0.20, 0.22], [0.48, -0.12], [1, 0]]));
  set('L_Shoulder', 0, 0, track(t, [[0, 0], [0.20, -0.10], [0.48, 0.08], [1, 0]]));
  // torso twist: right → left on slash, snap back, lunge forward on stab
  set('Spine',
    track(t, [[0, 0], [0.18, -0.10], [0.34, 0.14], [0.48, 0.22], [0.66, 0.12], [1, 0]]),
    track(t, [[0, 0], [0.18, -0.26], [0.36, 0.20], [0.48, 0.16], [0.66, 0.06], [1, 0]]), 0);
  set('Chest',
    track(t, [[0, 0], [0.18, -0.06], [0.36, 0.12], [0.48, 0.16], [0.66, 0.08], [1, 0]]),
    track(t, [[0, 0], [0.18, -0.34], [0.36, 0.30], [0.48, 0.22], [0.66, 0.08], [1, 0]]),
    track(t, [[0, 0], [0.18, -0.08], [0.40, 0.10], [0.52, 0.12], [1, 0]]));
  set('Head', track(t, [[0, 0], [0.18, 0.06], [0.40, -0.06], [0.52, -0.10], [0.7, -0.06], [1, 0]]),
    track(t, [[0, 0], [0.18, 0.32], [0.36, -0.14], [0.48, -0.10], [0.66, -0.04], [1, 0]]), 0);
  B.Pelvis.position.set(0,
    0.955 + track(t, [[0, 0], [0.18, -0.020], [0.36, -0.058], [0.50, -0.070], [0.68, -0.052], [0.86, -0.020], [1, 0]]),
    track(t, [[0, 0], [0.18, -0.01], [0.36, 0.07], [0.50, 0.10], [0.68, 0.07], [0.86, 0.02], [1, 0]]));
  set('Pelvis', 0,
    track(t, [[0, 0], [0.18, -0.18], [0.36, 0.12], [0.48, 0.10], [0.66, 0.03], [1, 0]]),
    track(t, [[0, 0], [0.18, -0.04], [0.40, 0.04], [1, 0]]));
  // lunge step & braced back leg
  set('L_Thigh', track(t, [[0, 0], [0.18, -0.14], [0.36, -0.44], [0.50, -0.50], [0.68, -0.36], [0.86, -0.14], [1, 0]]), 0, track(t, [[0, 0], [0.36, 0.06], [1, 0]]));
  set('L_Shin', track(t, [[0, 0], [0.18, 0.14], [0.36, 0.44], [0.50, 0.50], [0.68, 0.34], [0.86, 0.12], [1, 0]]), 0, 0);
  set('L_Foot', track(t, [[0, 0], [0.36, -0.08], [0.68, -0.04], [1, 0]]), 0, 0);
  set('R_Thigh', track(t, [[0, 0], [0.18, 0.10], [0.36, 0.24], [0.50, 0.30], [0.68, 0.22], [0.86, 0.08], [1, 0]]), 0, track(t, [[0, 0], [0.36, -0.06], [1, 0]]));
  set('R_Shin', track(t, [[0, 0], [0.18, 0.14], [0.36, 0.40], [0.50, 0.46], [0.68, 0.32], [0.86, 0.12], [1, 0]]), 0, 0);
  set('R_Foot', track(t, [[0, 0], [0.36, 0.22], [0.50, 0.26], [0.68, 0.16], [1, 0]]), 0, 0);
  // cloak whips through both cuts
  set('Cape_0', track(t, [[0, 0], [0.18, 0.10], [0.34, -0.08], [0.44, 0.30], [0.56, 0.34], [0.74, 0.14], [1, 0]]), 0, track(t, [[0, 0], [0.36, -0.06], [0.6, 0.04], [1, 0]]));
  set('Cape_1', track(t, [[0, 0], [0.18, 0.12], [0.38, -0.10], [0.48, 0.34], [0.60, 0.36], [0.78, 0.12], [1, 0]]), 0, track(t, [[0, 0], [0.40, -0.07], [0.64, 0.05], [1, 0]]));
  set('Cape_2', track(t, [[0, 0], [0.18, 0.15], [0.42, -0.12], [0.52, 0.38], [0.64, 0.36], [0.82, 0.10], [1, 0]]), 0, track(t, [[0, 0], [0.44, -0.08], [0.68, 0.05], [1, 0]]));
};

/* ─────────── MAGE cast burst VFX (additive ring + flash, positioned at the orb sockets) ─────────── */
ANIM.makeBurst = function () {
  const group = new THREE.Group();
  group.name = 'VFX_ArcaneBurst';
  group.visible = false;
  // radial glow sprite-like disc texture
  const S = 128, c = document.createElement('canvas'); c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  const grd = ctx.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(230,248,255,0.95)');
  grd.addColorStop(0.22, 'rgba(120,205,255,0.78)');
  grd.addColorStop(0.55, 'rgba(70,140,255,0.30)');
  grd.addColorStop(1, 'rgba(40,80,255,0)');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, S, S);
  // ring texture
  const c2 = document.createElement('canvas'); c2.width = S; c2.height = S;
  const x2 = c2.getContext('2d');
  const rg = x2.createRadialGradient(S / 2, S / 2, S * 0.20, S / 2, S / 2, S * 0.5);
  rg.addColorStop(0, 'rgba(120,200,255,0)');
  rg.addColorStop(0.62, 'rgba(150,220,255,0.85)');
  rg.addColorStop(0.80, 'rgba(210,240,255,0.95)');
  rg.addColorStop(1, 'rgba(90,150,255,0)');
  x2.fillStyle = rg; x2.fillRect(0, 0, S, S);
  const mkMat = function (cv) {
    const tx = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace !== undefined) tx.colorSpace = THREE.SRGBColorSpace; else tx.encoding = THREE.sRGBEncoding;
    return new THREE.MeshBasicMaterial({ map: tx, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, opacity: 1 });
  };
  const rings = [], glows = [];
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mkMat(c2));
    g.renderOrder = 997; g.frustumCulled = false;
    group.add(g); rings.push(g);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mkMat(c));
    fl.renderOrder = 996; fl.frustumCulled = false;
    group.add(fl); glows.push(fl);
  }
  group.userData = { rings: rings, glows: glows };
  return group;
};

ANIM.updateBurst = function (burst, rig, attackT, playing) {
  if (!burst) return;
  const t = clamp(attackT, 0, 1);
  const win = [0.44, 0.98];
  if (!playing || t < win[0] || t > win[1]) { burst.visible = false; return; }
  burst.visible = true;
  const s = (t - win[0]) / (win[1] - win[0]);
  const cam = burst.userData.cam; // camera ref (set by app each frame)
  rig.root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  // anchors: left-hand orb (main burst) + staff orb (secondary)
  const anchors = [['L_ShieldSocket', 1.0, 0.0], ['R_SwordSocket', 0.62, 0.12]];
  for (let a = 0; a < anchors.length; a++) {
    const node = rig.nodes[anchors[a][0]];
    node.getWorldPosition(v);
    if (a === 1) v.y += 0.30; // staff orb sits above the hand
    const k = anchors[a][1], delay = anchors[a][2];
    const ss = clamp((s - delay) / (1 - delay), 0, 1);
    for (let i = 0; i < 3; i++) {
      const ring = burst.userData.rings[a * 3 + i], glow = burst.userData.glows[a * 3 + i];
      const f = clamp((ss - i * 0.16) / 0.52, 0, 1);
      const vis = ss > i * 0.16;
      ring.visible = vis; glow.visible = vis;
      if (!vis) continue;
      ring.position.set(v.x, v.y + (i - 1) * 0.04, v.z + 0.02);
      const sc = (0.10 + 0.86 * easeOutCubic(f)) * (0.95 + 0.22 * i) * (a === 1 ? 0.85 : 1.0);
      ring.scale.set(sc, sc, sc);
      ring.material.opacity = (1 - smooth(0.55, 1.0, f)) * (0.85 - i * 0.18);
      if (cam) ring.quaternion.copy(cam.quaternion);
      ring.rotateZ(0.3 * i + ss * 1.4);
      glow.position.set(v.x, v.y, v.z + 0.03);
      const gs = (0.20 + 0.72 * easeOutCubic(f)) * k;
      glow.scale.set(gs, gs, gs);
      glow.material.opacity = (1 - smooth(0.35, 0.95, f)) * 0.95;
      if (cam) glow.quaternion.copy(cam.quaternion);
    }
  }
};

/* ══════════ 43_slash_vfx.js ══════════ */
/* 다크초코 3D 엔진 v4.3 — 고퀄리티 3D 검기 이펙트
   ① Weapon Trail  : 무기 소켓(R_SwordSocket) 칼날 끝·밑 월드 좌표를 과거 N시점에서 샘플 → CatmullRom 스플라인 재샘플 → 끝이 뾰족하게 사라지는 반투명 리본 (커스텀 GLSL: 노이즈 스트리크·화이트코어)
   ② Slash Wave    : 3D 트위스트 초승달 메쉬(72×10) 3겹(외곽 파동·화이트 코어·잔상 에코) + 커스텀 GLSL 애디티브(중심 백열광 → 속성색 → 어두운 심층, 노이즈 디졸브·엠버 엣지·프레넬)
   ③ Hit Sparks    : 궤적을 따라 튀는 발광 스파크 파티클 110개 (elongated sprite, 중력·감쇠·속성색→백열)
   ④ Lightweight Bloom : 장면 → 임계 추출(1/4 해상도) → 가우시안 H/V 블러 2회 → 합성 (모바일은 1/6 해상도·1회 블러)
   전부 저부하: 메쉬 ~2k tris, 셰이더 3종, 블룸은 VFX 활성(공격 순간)에만 가동 */
'use strict';

const VFX = { CLASS_CFG: {}, viewportH: null };

/* 속성색 (core = 백열 중심, attr = 속성색, deep = 외곽 심층) */
VFX.CLASS_CFG = {
  warrior:  { core: [1.00, 0.97, 0.88], attr: [1.00, 0.36, 0.10], deep: [0.45, 0.040, 0.008], trailCore: [1.00, 0.95, 0.84], trailAttr: [1.00, 0.46, 0.14], intensity: 2.05, scale: 1.00, span: 2.30 },
  archer:   { core: [0.92, 0.99, 1.00], attr: [0.28, 0.72, 1.00], deep: [0.05, 0.15, 0.55], trailCore: [0.90, 0.98, 1.00], trailAttr: [0.42, 0.80, 1.00], intensity: 2.05, scale: 0.96, span: 2.15 },
  mage:     { core: [0.94, 0.92, 1.00], attr: [0.44, 0.46, 1.00], deep: [0.24, 0.08, 0.62], trailCore: [0.92, 0.90, 1.00], trailAttr: [0.55, 0.55, 1.00], intensity: 2.05, scale: 0.96, span: 2.15 },
  assassin: { core: [0.96, 0.88, 1.00], attr: [0.62, 0.24, 1.00], deep: [0.21, 0.03, 0.44], trailCore: [0.93, 0.86, 1.00], trailAttr: [0.70, 0.38, 1.00], intensity: 2.20, scale: 0.80, span: 2.02 }
};

/* ─────────── shared GLSL noise ─────────── */
const VFX_NOISE_GLSL = [
  'float vfxHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  'float vfxNoise(vec2 p){',
  '  vec2 i = floor(p), f = fract(p);',
  '  f = f * f * (3.0 - 2.0 * f);',
  '  float a = vfxHash(i), b = vfxHash(i + vec2(1.0, 0.0)), c = vfxHash(i + vec2(0.0, 1.0)), d = vfxHash(i + vec2(1.0, 1.0));',
  '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
  '}',
  'float vfxFbm(vec2 p){',
  '  float v = 0.0, a = 0.55;',
  '  for (int i = 0; i < 4; i++) { v += a * vfxNoise(p); p = p * 2.07 + vec2(13.1, 7.7); a *= 0.5; }',
  '  return v;',
  '}'
].join('\n');

/* ─────────── crescent wave shader ─────────── */
const WAVE_VS = [
  'varying vec2 vUv; varying vec3 vN; varying vec3 vV;',
  'void main(){',
  '  vUv = uv;',
  '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
  '  vN = normalize(normalMatrix * normal);',
  '  vV = normalize(-mv.xyz);',
  '  gl_Position = projectionMatrix * mv;',
  '}'
].join('\n');

const WAVE_FS = [
  'uniform float uTime, uProgress, uFade, uIntensity, uSeed, uCoreBoost, uEdge, uAlpha;',
  'uniform vec3 uCore, uAttr, uDeep;',
  'varying vec2 vUv; varying vec3 vN; varying vec3 vV;',
  VFX_NOISE_GLSL,
  'void main(){',
  '  float u = vUv.x;            // 0 tail → 1 head along arc',
  '  float v = vUv.y;            // 0 inner edge → 1 outer rim',
  '  float ac = (u - 0.5) * 2.0;',
  '  float tipMask = smoothstep(0.0, 0.085, u) * smoothstep(1.0, 0.915, u);',
  '  float arcPow = pow(max(0.0, 1.0 - ac * ac), 0.52);',
  '  float body = smoothstep(0.02, 0.42, v) * smoothstep(1.0, 0.90, v);',
  '  float rim = smoothstep(0.66 - uCoreBoost * 0.16, 0.985, v) * smoothstep(1.0, 0.93, v);',
  '  float streak = 0.62 + 0.38 * vfxFbm(vec2(u * 24.0 + uSeed * 7.0, v * 6.0 - uTime * 2.4));',
  '  float n = vfxFbm(vec2(u * 6.5 + uSeed * 3.1, v * 3.8 + uSeed * 1.7) + vec2(uTime * 0.55, 0.0));',
  '  float n2 = vfxNoise(vec2(u * 30.0, v * 15.0) + vec2(uSeed * 2.0, uTime * 3.0));',
  '  float field = n * 0.76 + n2 * 0.24 + (1.0 - u) * 0.46 - 0.23;',
  '  float cut = uProgress * 1.42 - 0.14;',
  '  float dissolve = smoothstep(cut, cut + 0.10, field);',
  '  float burn = smoothstep(cut - 0.11, cut + 0.005, field) * (1.0 - smoothstep(cut + 0.005, cut + 0.11, field));',
  '  float hotStart = 0.845 - uCoreBoost * 0.075;',
  '  float hotLine = smoothstep(hotStart, 0.995, v) * (0.52 + 0.48 * arcPow);',
  '  vec3 col = mix(uDeep * 0.85, uAttr, smoothstep(0.04, 0.64, v));',
  '  col = mix(col, uAttr, smoothstep(0.42, 0.84, v) * 0.55);',
  '  col = mix(col, uCore, clamp(hotLine * (1.12 + uCoreBoost * 0.52), 0.0, 1.0));',
  '  col += uAttr * burn * 2.0 + uCore * burn * burn * 0.45;',
  '  float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.3);',
  '  col += mix(uAttr, uCore, 0.30) * fres * (0.42 + uCoreBoost * 0.25);',
  '  float a = (body * (0.72 - uCoreBoost * 0.58) + rim * (1.38 + uCoreBoost * 0.55)) * tipMask * arcPow * dissolve * streak;',
  '  a += burn * 0.50 * tipMask * arcPow;',
  '  a *= uFade * uAlpha * smoothstep(0.0, 0.07, uProgress);',
  '  if (a < 0.004) discard;',
  '  gl_FragColor = vec4(col * uIntensity, clamp(a, 0.0, 1.0));',
  '}'
].join('\n');

/* ─────────── weapon trail shader ─────────── */
const TRAIL_VS = [
  'varying vec2 vUv;',
  'void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
].join('\n');
const TRAIL_FS = [
  'uniform float uTime, uFade, uIntensity, uSeed;',
  'uniform vec3 uCore, uAttr;',
  'varying vec2 vUv;',
  VFX_NOISE_GLSL,
  'void main(){',
  '  float s = vUv.x;      // 0 tail → 1 head (current blade)',
  '  float v = vUv.y;      // 0 inner blade root → 1 tip edge',
  '  float edge = smoothstep(0.10, 0.52, v) * smoothstep(1.0, 0.88, v);',
  '  float streak = vfxFbm(vec2(s * 26.0 - uTime * 7.0, v * 4.0 + uSeed));',
  '  float streak2 = vfxNoise(vec2(s * 70.0 - uTime * 12.0, v * 9.0 + uSeed * 2.0));',
  '  float dissolve = smoothstep(0.20, 0.62, streak * 0.75 + streak2 * 0.25 + s * 0.58 - 0.08);',
  '  float headHot = smoothstep(0.82, 1.0, v);',
  '  vec3 col = mix(uAttr, uCore, headHot * 0.95);',
  '  float a = pow(s, 2.75) * edge * (0.35 + 0.85 * dissolve) * uFade;',
  '  float alpha = clamp(a * (0.58 + 0.60 * smoothstep(0.80, 1.0, s)), 0.0, 1.0);',
  '  if (alpha < 0.004) discard;',
  '  gl_FragColor = vec4(col * uIntensity, alpha);',
  '}'
].join('\n');

/* ─────────── spark points shader ─────────── */
const SPARK_VS = [
  'attribute float aSize, aAlpha, aAngle, aStretch;',
  'attribute vec3 aColor;',
  'uniform float uScale;',
  'varying float vAlpha; varying vec3 vColor; varying float vAngle; varying float vStretch;',
  'void main(){',
  '  vAlpha = aAlpha; vColor = aColor; vAngle = aAngle; vStretch = aStretch;',
  '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
  '  gl_PointSize = aSize * uScale / max(0.12, -mv.z);',
  '  gl_Position = projectionMatrix * mv;',
  '}'
].join('\n');
const SPARK_FS = [
  'uniform float uIntensity;',
  'varying float vAlpha; varying vec3 vColor; varying float vAngle; varying float vStretch;',
  'void main(){',
  '  vec2 p = (gl_PointCoord - 0.5) * 2.0;',
  '  float ca = cos(vAngle), sa = sin(vAngle);',
  '  vec2 q = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);',
  '  q.y /= vStretch;',
  '  float d = length(q);',
  '  float core = smoothstep(1.0, 0.0, d);',
  '  float hot = pow(core, 9.0) * 1.5 + pow(core, 20.0) * 1.8 + pow(core, 2.6) * 0.22;',
  '  float a = clamp(hot * vAlpha, 0.0, 1.0);',
  '  if (a < 0.004) discard;',
  '  vec3 col = mix(vColor, vec3(1.0, 0.98, 0.94), pow(core, 6.0) * 0.9);',
  '  gl_FragColor = vec4(col * uIntensity, a);',
  '}'
].join('\n');

/* ─────────── crescent wave geometry (3D twisted, pointed tips) ─────────── */
function vfxCrescentGeometry() {
  const na = 72, nb = 10;
  const span = 2.30, rMid = 0.86, hMax = 0.235, zBulge = 0.17, twist = 0.85;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= na; i++) {
    const u = i / na;
    const a = (u - 0.5) * span;
    const taper = Math.pow(Math.max(0.0, Math.cos((u - 0.5) * Math.PI)), 0.72);
    const h = hMax * taper + 0.004;
    const rIn = rMid - h, rOut = rMid + h;
    const tw = twist * (u - 0.5) * 2.0;
    for (let j = 0; j <= nb; j++) {
      const v = j / nb;
      const r = lerp(rIn, rOut, v);
      const rad = r - rMid;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      const z = zBulge * Math.sin(v * Math.PI) * (0.35 + 0.65 * taper)
              + Math.sin(tw) * rad * 1.15
              + 0.085 * Math.cos((u - 0.5) * Math.PI) * (0.45 + 0.55 * v);
      pos.push(x, y, z);
      uv.push(u, v);
    }
  }
  const st = nb + 1;
  for (let i = 0; i < na; i++) {
    for (let j = 0; j < nb; j++) {
      const A = i * st + j, B = A + 1, C = A + st, D = C + 1;
      idx.push(A, B, D, A, D, C);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

function vfxWaveMaterial(isCore, seed) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uProgress: { value: 0 }, uFade: { value: 1 }, uIntensity: { value: 2.1 }, uSeed: { value: seed },
      uCoreBoost: { value: isCore ? 1.0 : 0.0 }, uEdge: { value: 1.0 }, uAlpha: { value: isCore ? 1.30 : 1.0 },
      uCore: { value: new THREE.Color(1, 0.97, 0.88) }, uAttr: { value: new THREE.Color(1, 0.44, 0.13) }, uDeep: { value: new THREE.Color(0.56, 0.055, 0.012) }
    },
    vertexShader: WAVE_VS, fragmentShader: WAVE_FS,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false
  });
  return mat;
}

/* ─────────── weapon axis in socket-local space (from visible weapon meshes) ─────────── */
function vfxIsVisibleUp(o, stop) {
  let n = o;
  while (n && n !== stop) { if (!n.visible) return false; n = n.parent; }
  return true;
}
function vfxWeaponAxis(rig) {
  const sock = rig.nodes['R_SwordSocket'];
  const fb = { tip: new THREE.Vector3(0, -0.95, 0), base: new THREE.Vector3(0, -0.28, 0) };
  if (!sock) return fb;
  sock.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(sock.matrixWorld).invert();
  const m = new THREE.Matrix4(), v = new THREE.Vector3();
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9, any = false;
  const meshes = [];
  sock.traverse(function (o) { if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) meshes.push(o); });
  for (let q = 0; q < meshes.length; q++) {
    const o = meshes[q];
    if (!vfxIsVisibleUp(o, sock)) continue;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    m.multiplyMatrices(inv, o.matrixWorld);
    const bb = o.geometry.boundingBox;
    for (let c = 0; c < 8; c++) {
      v.set(c & 1 ? bb.max.x : bb.min.x, c & 2 ? bb.max.y : bb.min.y, c & 4 ? bb.max.z : bb.min.z);
      v.applyMatrix4(m);
      if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
      if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
      if (v.z < minZ) minZ = v.z; if (v.z > maxZ) maxZ = v.z;
    }
    any = true;
  }
  if (!any) return fb;
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2;
  const ex = maxX - minX, ey = maxY - minY, ez = maxZ - minZ;
  const p1 = new THREE.Vector3(cx, cy, cz), p2 = new THREE.Vector3(cx, cy, cz);
  if (ey >= ex && ey >= ez) { p1.y = maxY; p2.y = minY; }
  else if (ex >= ey && ex >= ez) { p1.x = maxX; p2.x = minX; }
  else { p1.z = maxZ; p2.z = minZ; }
  const tip = p1.lengthSq() >= p2.lengthSq() ? p1 : p2;
  const base = tip.clone().multiplyScalar(0.20);
  return { tip: tip, base: base };
}

/* ─────────── build VFX group ─────────── */
VFX.makeSlash = function () {
  const group = new THREE.Group();
  group.name = 'VFX_SlashV43';
  group.visible = false;
  const geo = vfxCrescentGeometry();  const waveG = new THREE.Group();
  waveG.name = 'VFX_Wave';
  group.add(waveG);
  const mats = [vfxWaveMaterial(false, 1.7), vfxWaveMaterial(true, 4.3), vfxWaveMaterial(false, 9.1)];
  const wave = new THREE.Mesh(geo, mats[0]); wave.renderOrder = 990; wave.frustumCulled = false;
  const coreWave = new THREE.Mesh(geo, mats[1]); coreWave.renderOrder = 991; coreWave.frustumCulled = false;
  coreWave.scale.set(0.965, 1.0, 1.0); coreWave.position.z = 0.018;
  const ghostWave = new THREE.Mesh(geo, mats[2]); ghostWave.renderOrder = 989; ghostWave.frustumCulled = false;
  ghostWave.scale.set(1.055, 1.04, 1.0); ghostWave.position.z = -0.035;
  waveG.add(ghostWave); waveG.add(wave); waveG.add(coreWave);

  /* weapon trail ribbon (world space) */
  const M = 44;
  const tPos = new Float32Array((M + 1) * 2 * 3);
  const tUv = new Float32Array((M + 1) * 2 * 2);
  const tIdx = [];
  for (let i = 0; i <= M; i++) {
    const s = i / M;
    tUv[i * 4] = s; tUv[i * 4 + 1] = 0;
    tUv[i * 4 + 2] = s; tUv[i * 4 + 3] = 1;
    if (i < M) { const A = i * 2, B = A + 1, C = A + 2, D = A + 3; tIdx.push(A, B, D, A, D, C); }
  }
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3).setUsage(THREE.DynamicDrawUsage));
  tGeo.setAttribute('uv', new THREE.BufferAttribute(tUv, 2));
  tGeo.setIndex(tIdx);
  const trailMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFade: { value: 0 }, uIntensity: { value: 1.9 }, uSeed: { value: 2.3 }, uCore: { value: new THREE.Color(1, 0.95, 0.84) }, uAttr: { value: new THREE.Color(1, 0.52, 0.20) } },
    vertexShader: TRAIL_VS, fragmentShader: TRAIL_FS,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false
  });
  const trail = new THREE.Mesh(tGeo, trailMat);
  trail.renderOrder = 992; trail.frustumCulled = false; trail.visible = false;
  group.add(trail);

  /* sparks (Points) */
  const SPN = 128;
  const sPos = new Float32Array(SPN * 3), sCol = new Float32Array(SPN * 3), sSize = new Float32Array(SPN), sAlpha = new Float32Array(SPN), sAng = new Float32Array(SPN), sStr = new Float32Array(SPN);
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3).setUsage(THREE.DynamicDrawUsage));
  sGeo.setAttribute('aColor', new THREE.BufferAttribute(sCol, 3).setUsage(THREE.DynamicDrawUsage));
  sGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1).setUsage(THREE.DynamicDrawUsage));
  sGeo.setAttribute('aAlpha', new THREE.BufferAttribute(sAlpha, 1).setUsage(THREE.DynamicDrawUsage));
  sGeo.setAttribute('aAngle', new THREE.BufferAttribute(sAng, 1).setUsage(THREE.DynamicDrawUsage));
  sGeo.setAttribute('aStretch', new THREE.BufferAttribute(sStr, 1).setUsage(THREE.DynamicDrawUsage));
  const sparkMat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 1400 }, uIntensity: { value: 2.2 } },
    vertexShader: SPARK_VS, fragmentShader: SPARK_FS,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false
  });
  const sparks = new THREE.Points(sGeo, sparkMat);
  sparks.renderOrder = 995; sparks.frustumCulled = false; sparks.visible = false;
  group.add(sparks);

  /* deterministic spark params */
  const rnd = rng32(4242);
  const params = [];
  for (let i = 0; i < SPN; i++) {
    const big = i < 16;
    params.push({
      spawnS: 0.06 + rnd() * 0.80,
      aOff: (rnd() - 0.5) * 0.30,
      rFrac: 0.86 + rnd() * 0.28,
      vTan: 0.55 + rnd() * 1.9,
      vRad: (rnd() - 0.35) * 0.95,
      vZ: 0.25 + rnd() * 1.15,
      up: (rnd() - 0.25) * 1.25,
      life: 0.085 + rnd() * 0.155,
      size: (big ? 0.052 : 0.020) + rnd() * (big ? 0.036 : 0.028),
      stretch: 2.0 + rnd() * 2.2,
      hot: 0.35 + rnd() * 0.65,
      ang0: rnd() * TAU
    });
  }
  group.userData = {
    active: false, waveG: waveG, wave: wave, coreWave: coreWave, ghostWave: ghostWave, waveMats: mats,
    trail: trail, trailMat: trailMat, trailM: M,
    sparks: sparks, sparkMat: sparkMat, sparkParams: params, sparkN: SPN
  };
  return group;
};

VFX.hide = function (vfx) {
  if (!vfx) return;
  vfx.visible = false;
  vfx.userData.active = false;
};

/* ─────────── blade tip trajectory → wave plane basis (cached per class+weapon) ─────────── */
function vfxWeaponSig(rig) {
  const sock = rig.nodes['R_SwordSocket'];
  if (!sock) return 'none';
  let sig = '';
  sock.traverse(function (o) {
    if (o.isMesh && o.geometry && vfxIsVisibleUp(o, sock)) {
      const bb = o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox);
      sig += o.name + ':' + (o.geometry.attributes.position ? o.geometry.attributes.position.count : 0) + ':' + bb.max.x.toFixed(2) + ',' + bb.max.y.toFixed(2) + ',' + bb.max.z.toFixed(2) + ';';
    }
  });
  return sig || 'none';
}

function vfxComputeTraj(rig, o, sf, camera) {
  const win = sf.win, dur = o.dur;
  const sock = rig.nodes['R_SwordSocket'];
  const ax = vfxWeaponAxis(rig);
  const NS = 11;
  const P = [];
  for (let i = 0; i < NS; i++) {
    const tt = lerp(win[0], win[1], i / (NS - 1));
    ANIM.apply(rig, 'attack', tt * dur, o.cls);
    sock.updateWorldMatrix(true, false);
    P.push(sock.localToWorld(ax.tip.clone()));
  }
  ANIM.apply(rig, 'attack', o.attackT * dur, o.cls);
  const C = new THREE.Vector3();
  for (let i = 0; i < NS; i++) C.add(P[i]);
  C.multiplyScalar(1 / NS);
  const midP = P[Math.floor(NS / 2)];
  /* plane normal from the sweep chord & mid point */
  const n = new THREE.Vector3().subVectors(P[NS - 1], P[0]).cross(new THREE.Vector3().subVectors(midP, P[0]));
  if (n.lengthSq() < 1e-7) n.copy(camera ? camera.position : new THREE.Vector3(0, 1.2, 4)).sub(C);
  n.normalize();
  if (camera && n.dot(new THREE.Vector3().subVectors(camera.position, C)) < 0) n.negate();
  let e1 = midP.clone().sub(C);
  e1.addScaledVector(n, -e1.dot(n));
  if (e1.lengthSq() < 1e-7) e1.set(1, 0, 0);
  e1.normalize();
  const e2 = new THREE.Vector3().crossVectors(n, e1).normalize();
  const angs = [];
  let rSum = 0;
  for (let i = 0; i < NS; i++) {
    const d = P[i].clone().sub(C);
    rSum += d.length();
    angs.push(Math.atan2(d.dot(e2), d.dot(e1)));
  }
  let a0 = angs[0], a1 = angs[NS - 1];
  /* unwrap if crossing ±π */
  if (a1 - a0 > Math.PI) a1 -= TAU; else if (a1 - a0 < -Math.PI) a1 += TAU;
  const sy = (a1 >= a0) ? 1 : -1;
  const rMid = rSum / NS;
  return {
    C: C, n: n, e1: e1, e2: e2, a0: a0, a1: a1, sy: sy, rMid: rMid,
    q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(e1, e2, n)),
    key: (o.cls || '') + '|' + win[0] + '|' + win[1] + '|' + vfxWeaponSig(rig) + '|' + rMid.toFixed(3) + '|' + n.x.toFixed(2) + ',' + n.y.toFixed(2) + ',' + n.z.toFixed(2) + '|' + (camera ? Math.round(camera.position.x) + ',' + Math.round(camera.position.y) + ',' + Math.round(camera.position.z) : '')
  };
}

/* ─────────── per-frame update (deterministic from attackT — no frame history needed) ─────────── */
const _vfxV1 = new THREE.Vector3(), _vfxV2 = new THREE.Vector3(), _vfxV3 = new THREE.Vector3(), _vfxV4 = new THREE.Vector3();
const _vfxE = new THREE.Euler(), _vfxQ = new THREE.Quaternion(), _vfxM4 = new THREE.Matrix4();
const _vfxPtsTip = [], _vfxPtsBase = [], _vfxPtsTraj = [];
VFX.update = function (vfx, o) {
  if (!vfx || !o.rig) return;
  const U = vfx.userData;
  const sf = ANIM.slashFor(o.cls || 'warrior');
  if (!sf) { VFX.hide(vfx); return; }
  const baseCls = ANIM.baseClass(o.cls || 'warrior');
  const cfg = VFX.CLASS_CFG[baseCls] || VFX.CLASS_CFG.warrior;
  const win = sf.win;
  const t = clamp(o.attackT, 0, 1);
  const dur = o.dur || ANIM.durFor(o.cls).attack || 1.0;
  const tailEnd = win[1] + 0.20;
  if (o.playing === false || t < win[0] - 0.001 || t > tailEnd) { VFX.hide(vfx); return; }
  vfx.visible = true; U.active = true;
  const rig = o.rig;
  const sRaw = (t - win[0]) / (win[1] - win[0]);
  const sm = clamp(sRaw, 0, 1);
  const timeSec = t * dur;

  /* blade tip trajectory / wave plane (cached) */
  let traj = U.traj;
  if (!traj || traj.key.indexOf((o.cls || '') + '|' + win[0] + '|' + win[1] + '|' + vfxWeaponSig(rig) + '|') !== 0 || (o.camera && traj.key.indexOf('|' + Math.round(o.camera.position.x) + ',' + Math.round(o.camera.position.y) + ',' + Math.round(o.camera.position.z)) < 0)) {
    traj = U.traj = vfxComputeTraj(rig, { cls: o.cls, attackT: t, dur: dur }, sf, o.camera);
  }
  const spanHalf = 1.15;

  /* ── ① Slash Wave — crescent lying on the real blade sweep arc ── */
  const waveG = U.waveG;
  const sE = easeInOut(clamp(sm * 1.35, 0, 1));
  const headA = lerp(traj.a0, traj.a1, sE);
  const rotZ = headA - traj.sy * spanHalf;
  waveG.position.copy(traj.C);
  _vfxQ.setFromEuler(_vfxE.set(0, 0, rotZ));
  waveG.quaternion.copy(traj.q).multiply(_vfxQ);
  const sc = (traj.rMid / 0.86) * 0.72 * (0.94 + 0.12 * sm);
  waveG.scale.set(sc, sc * traj.sy, sc);
  const waveOn = t <= win[1] + 0.03;
  waveG.visible = waveOn;
  if (waveOn) {
    const prog = clamp((sm - 0.10) / 0.90, 0, 1);
    const fade = smooth(0.0, 0.10, sm) * (1 - smooth(0.80, 1.02, sm));
    const setCols = function (m, coreBias) {
      const u = m.uniforms;
      u.uTime.value = timeSec;
      u.uCore.value.setRGB(cfg.core[0], cfg.core[1], cfg.core[2]);
      u.uAttr.value.setRGB(lerp(cfg.attr[0], cfg.core[0], coreBias * 0.35), lerp(cfg.attr[1], cfg.core[1], coreBias * 0.35), lerp(cfg.attr[2], cfg.core[2], coreBias * 0.35));
      u.uDeep.value.setRGB(cfg.deep[0], cfg.deep[1], cfg.deep[2]);
    };
    // outer flame wave
    const m0 = U.waveMats[0].uniforms;
    setCols(U.waveMats[0], 0);
    m0.uProgress.value = prog; m0.uFade.value = fade; m0.uIntensity.value = cfg.intensity * 0.74;
    // white-hot core wave (leads, thinner, hotter)
    const m1 = U.waveMats[1].uniforms;
    setCols(U.waveMats[1], 1);
    m1.uProgress.value = clamp(prog * 1.10, 0, 1); m1.uFade.value = fade * (0.82 + 0.18 * Math.sin(sm * Math.PI)); m1.uIntensity.value = cfg.intensity * 0.98; m1.uAlpha.value = 1.22;
    // trailing echo ghost (delayed dissolve, dimmer, expanded)
    const m2 = U.waveMats[2].uniforms;
    setCols(U.waveMats[2], 0);
    m2.uProgress.value = clamp((sm - 0.30) / 0.80, 0, 1); m2.uFade.value = fade * 0.36; m2.uIntensity.value = cfg.intensity * 0.34; m2.uAlpha.value = 0.85;
    U.ghostWave.scale.set(1.07 + 0.04 * sm, 1.05 + 0.04 * sm, 1.0);
    U.wave.scale.set(1.0, 1.0, 1.0);
    U.coreWave.scale.set(0.975 - 0.015 * sm, 1.0, 1.0);
  }

  /* ── ② Weapon Trail (spline resampled from sampled past poses) ── */
  const M = U.trailM;
  const histT = 0.088;
  const K = 16;
  _vfxPtsTip.length = 0; _vfxPtsBase.length = 0;
  rig.root.updateMatrixWorld(true);
  const ax = vfxWeaponAxis(rig);
  const sock = rig.nodes['R_SwordSocket'];
  for (let k = K - 1; k >= 0; k--) {
    const tt = clamp(t - (k / (K - 1)) * histT, win[0], t);   /* trail starts exactly at slash start → follows the blade arc */
    ANIM.apply(rig, 'attack', tt * dur, o.cls);
    sock.updateWorldMatrix(true, false);
    _vfxPtsTip.push(sock.localToWorld(ax.tip.clone()));
    _vfxPtsBase.push(sock.localToWorld(ax.base.clone()));
  }
  // restore current pose
  ANIM.apply(rig, 'attack', t * dur, o.cls);
  sock.updateWorldMatrix(true, false);
  const tipCurve = new THREE.CatmullRomCurve3(_vfxPtsTip, false, 'catmullrom', 0.5);
  const baseCurve = new THREE.CatmullRomCurve3(_vfxPtsBase, false, 'catmullrom', 0.5);
  const pAttr = U.trail.geometry.attributes.position;
  const pa = pAttr.array;
  for (let j = 0; j <= M; j++) {
    const s = j / M;
    tipCurve.getPoint(s, _vfxV1);
    baseCurve.getPoint(s, _vfxV2);
    // tapered: tail (s=0) collapses to a point along the tip line, head (s=1) spans the full blade width
    const w = Math.pow(s, 2.15);
    _vfxV3.copy(_vfxV2).lerp(_vfxV1, 1 - w);
    pa[(j * 2) * 3] = _vfxV3.x; pa[(j * 2) * 3 + 1] = _vfxV3.y; pa[(j * 2) * 3 + 2] = _vfxV3.z;
    pa[(j * 2 + 1) * 3] = _vfxV1.x; pa[(j * 2 + 1) * 3 + 1] = _vfxV1.y; pa[(j * 2 + 1) * 3 + 2] = _vfxV1.z;
  }
  pAttr.needsUpdate = true;
  const trailFade = smooth(0.0, 0.07, sRaw) * (1 - smooth(0.90, 1.14, sRaw));
  U.trail.visible = trailFade > 0.01;
  const tu = U.trailMat.uniforms;
  tu.uTime.value = timeSec; tu.uFade.value = trailFade; tu.uIntensity.value = cfg.intensity * 0.86;
  tu.uCore.value.setRGB(cfg.trailCore[0], cfg.trailCore[1], cfg.trailCore[2]);
  tu.uAttr.value.setRGB(cfg.trailAttr[0], cfg.trailAttr[1], cfg.trailAttr[2]);

  /* ── ③ Hit Sparks (analytic, deterministic, on the real crescent plane) ── */
  const SP = U.sparkParams, spN = U.sparkN;
  const spGeo = U.sparks.geometry;
  const aP = spGeo.attributes.position.array, aC = spGeo.attributes.aColor.array, aS = spGeo.attributes.aSize.array, aA = spGeo.attributes.aAlpha.array, aAng = spGeo.attributes.aAngle.array, aStr = spGeo.attributes.aStretch.array;
  let alive = 0;
  for (let i = 0; i < spN; i++) {
    const p = SP[i];
    const spawnT = win[0] + (win[1] - win[0]) * p.spawnS * 0.96;
    const age = t - spawnT;
    if (age < 0 || age >= p.life) { aA[i] = 0; aS[i] = 0; aP[i * 3 + 1] = -50; continue; }
    alive++;
    const smS = clamp((spawnT - win[0]) / (win[1] - win[0]), 0, 1);
    const sES = easeInOut(clamp(smS * 1.35, 0, 1));
    const headS = lerp(traj.a0, traj.a1, sES);
    const a = headS + p.aOff * 0.5 * traj.sy;
    const r = traj.rMid * (0.80 + 0.25 * p.rFrac);
    const ca = Math.cos(a), sa = Math.sin(a);
    // world spawn position in the crescent plane (slightly toward camera side = +n)
    _vfxV1.set(traj.e1.x * ca + traj.e2.x * sa, traj.e1.y * ca + traj.e2.y * sa, traj.e1.z * ca + traj.e2.z * sa);
    const gx = traj.C.x + _vfxV1.x * r + traj.n.x * 0.14, gy = traj.C.y + _vfxV1.y * r + traj.n.y * 0.14, gz = traj.C.z + _vfxV1.z * r + traj.n.z * 0.14;
    // velocity: sweep tangent (sign = traj.sy) + radial + toward camera (+n)
    _vfxV2.set((-traj.e1.x * sa + traj.e2.x * ca) * traj.sy, (-traj.e1.y * sa + traj.e2.y * ca) * traj.sy, (-traj.e1.z * sa + traj.e2.z * ca) * traj.sy);
    const k = age / p.life;
    const damp = 1 - 0.42 * k;
    const spd = Math.max(0.5, traj.rMid);
    const vx = (_vfxV2.x * p.vTan * 1.35 + _vfxV1.x * p.vRad) * spd + traj.n.x * p.vZ * spd + 0;
    const vy = (_vfxV2.y * p.vTan * 1.35 + _vfxV1.y * p.vRad + p.up) * spd + traj.n.y * p.vZ * spd;
    const vz = (_vfxV2.z * p.vTan * 1.35 + _vfxV1.z * p.vRad) * spd + traj.n.z * p.vZ * spd;
    const x = gx + vx * age * damp;
    const y = gy + vy * age * damp - 1.25 * age * age;
    const z = gz + vz * age * damp;
    aP[i * 3] = x; aP[i * 3 + 1] = y; aP[i * 3 + 2] = z;
    aAng[i] = Math.atan2(vy, vx); aStr[i] = p.stretch * (0.85 + 0.35 * (1 - k));
    const fadeK = Math.pow(1 - k, 1.55);
    aA[i] = clamp(fadeK * (0.75 + 0.45 * p.hot), 0, 1.4);
    aS[i] = p.size * spd * (0.60 + 0.80 * (1 - k * 0.5));
    const hot = clamp(0.18 + p.hot * 0.62 * (1 - k * 0.55), 0, 1);
    aC[i * 3] = lerp(cfg.attr[0], cfg.core[0], hot); aC[i * 3 + 1] = lerp(cfg.attr[1], cfg.core[1], hot); aC[i * 3 + 2] = lerp(cfg.attr[2], cfg.core[2], hot);
  }
  spGeo.attributes.position.needsUpdate = true; spGeo.attributes.aColor.needsUpdate = true;
  spGeo.attributes.aSize.needsUpdate = true; spGeo.attributes.aAlpha.needsUpdate = true;
  spGeo.attributes.aAngle.needsUpdate = true; spGeo.attributes.aStretch.needsUpdate = true;
  U.sparks.visible = alive > 0;
  const vh = VFX.viewportH || 900;
  const fov = (o.camera && o.camera.fov) ? o.camera.fov : 30;
  U.sparkMat.uniforms.uScale.value = vh / (2 * Math.tan(fov * DEG / 2));
  U.sparkMat.uniforms.uIntensity.value = 2.15;
};

VFX.isActive = function (vfx) { return !!(vfx && vfx.visible && vfx.userData && vfx.userData.active); };

/* ═══════════════════════════════════════════════════════════════════════════
   Lightweight Bloom post-process (no external passes — three r147 core only)
   sceneRT (MSAA, HalfFloat if HDR) → bright extract @1/4 → gaussian H/V ×2 → additive composite
   ═══════════════════════════════════════════════════════════════════════════ */
VFX.Bloom = (function () {
  let fsScene = null, fsCam = null, quad = null, fsGeo = null;
  const RT = { scene: null, bright: null, blurA: null, blurB: null, out: null };
  const sizes = {};
  let hdr = null;

  const QUAD_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const BRIGHT_FS = [
    'uniform sampler2D tSrc; uniform float uThreshold; uniform float uKnee; varying vec2 vUv;',
    'void main(){',
    '  vec3 c = texture2D(tSrc, vUv).rgb;',
    '  float l = max(c.r, max(c.g, c.b));',
    '  float soft = clamp(l - uThreshold + uKnee, 0.0, 2.0 * uKnee);',
    '  soft = soft * soft / (4.0 * uKnee + 1e-4);',
    '  float contrib = max(soft, l - uThreshold) / max(l, 1e-4);',
    '  gl_FragColor = vec4(c * max(contrib, 0.0), 1.0);',
    '}'
  ].join('\n');
  const BLUR_FS = [
    'uniform sampler2D tSrc; uniform vec2 uTexel; uniform vec2 uDir; varying vec2 vUv;',
    'void main(){',
    '  vec2 off = uDir * uTexel;',
    '  vec3 s = texture2D(tSrc, vUv).rgb * 0.227027;',
    '  s += (texture2D(tSrc, vUv + off * 1.384615).rgb + texture2D(tSrc, vUv - off * 1.384615).rgb) * 0.316216;',
    '  s += (texture2D(tSrc, vUv + off * 3.230769).rgb + texture2D(tSrc, vUv - off * 3.230769).rgb) * 0.070270;',
    '  gl_FragColor = vec4(s, 1.0);',
    '}'
  ].join('\n');
  const COMP_FS = [
    'uniform sampler2D tScene; uniform sampler2D tBloom; uniform float uStrength; uniform float uEncode; varying vec2 vUv;',
    'vec3 lin2srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }',
    'void main(){',
    '  vec3 c = texture2D(tScene, vUv).rgb;',
    '  vec3 b = texture2D(tBloom, vUv).rgb;',
    '  c += b * uStrength;',
    '  if (uEncode > 0.5) c = lin2srgb(clamp(c, 0.0, 1.0));',
    '  gl_FragColor = vec4(c, 1.0);',
    '}'
  ].join('\n');

  let brightMat, blurMat, compMat;

  function init(renderer) {
    if (fsScene) return;
    fsScene = new THREE.Scene();
    fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    fsGeo = new THREE.PlaneGeometry(2, 2);
    brightMat = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: null }, uThreshold: { value: 0.80 }, uKnee: { value: 0.22 } }, vertexShader: QUAD_VS, fragmentShader: BRIGHT_FS, depthTest: false, depthWrite: false });
    blurMat = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uDir: { value: new THREE.Vector2(1, 0) } }, vertexShader: QUAD_VS, fragmentShader: BLUR_FS, depthTest: false, depthWrite: false });
    compMat = new THREE.ShaderMaterial({ uniforms: { tScene: { value: null }, tBloom: { value: null }, uStrength: { value: 1.05 }, uEncode: { value: 0 } }, vertexShader: QUAD_VS, fragmentShader: COMP_FS, depthTest: false, depthWrite: false });
    try {
      hdr = renderer.capabilities.isWebGL2 && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
    } catch (e) { hdr = false; }
    if (!hdr) { brightMat.uniforms.uThreshold.value = 0.62; blurMat.uniforms.uTexel.value.set(1, 1); }
  }

  function mkRT(key, w, h, opts) {
    const cur = RT[key];
    if (cur && sizes[key] && sizes[key][0] === w && sizes[key][1] === h && sizes[key][2] === opts.samples && sizes[key][3] === (opts.type || 0)) return cur;
    if (cur) cur.dispose();
    const rt = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat,
      type: opts.type || (hdr ? THREE.HalfFloatType : THREE.UnsignedByteType),
      stencilBuffer: false, depthBuffer: !!opts.depth
    });
    if (opts.samples && renderer_isWebGL2) rt.samples = opts.samples;
    RT[key] = rt; sizes[key] = [w, h, opts.samples, opts.type || 0];
    return rt;
  }
  let renderer_isWebGL2 = true;

  function pass(renderer, mat, target) {
    if (!quad) { quad = new THREE.Mesh(fsGeo, mat); quad.frustumCulled = false; fsScene.add(quad); }
    quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(fsScene, fsCam);
  }

  function render(renderer, scene, camera, dest, w, h, encode) {
    init(renderer);
    renderer_isWebGL2 = !!renderer.capabilities.isWebGL2;
    const div = MOBILE_TIER ? 6 : 4;
    const bw = Math.max(8, Math.round(w / div)), bh = Math.max(8, Math.round(h / div));
    const sceneRT = mkRT('scene', w, h, { depth: true, samples: (renderer_isWebGL2 && !MOBILE_TIER) ? 4 : 0 });
    const brightRT = mkRT('bright', bw, bh, { depth: false, samples: 0 });
    const blurA = mkRT('blurA', bw, bh, { depth: false, samples: 0 });
    const blurB = mkRT('blurB', bw, bh, { depth: false, samples: 0 });
    const prevAutoClear = renderer.autoClear;
    renderer.setRenderTarget(sceneRT);
    renderer.clear();
    renderer.render(scene, camera);
    // bright extract
    brightMat.uniforms.tSrc.value = sceneRT.texture;
    pass(renderer, brightMat, brightRT);
    // blur H → V (×2 for wider soft glow on desktop)
    blurMat.uniforms.uTexel.value.set(1 / bw, 1 / bh);
    blurMat.uniforms.tSrc.value = brightRT.texture; blurMat.uniforms.uDir.value.set(1, 0);
    pass(renderer, blurMat, blurA);
    blurMat.uniforms.tSrc.value = blurA.texture; blurMat.uniforms.uDir.value.set(0, 1);
    pass(renderer, blurMat, blurB);
    if (!MOBILE_TIER) {
      blurMat.uniforms.tSrc.value = blurB.texture; blurMat.uniforms.uDir.value.set(1.6, 0);
      pass(renderer, blurMat, blurA);
      blurMat.uniforms.tSrc.value = blurA.texture; blurMat.uniforms.uDir.value.set(0, 1.6);
      pass(renderer, blurMat, blurB);
    }
    // composite
    compMat.uniforms.tScene.value = sceneRT.texture;
    compMat.uniforms.tBloom.value = blurB.texture;
    compMat.uniforms.uStrength.value = MOBILE_TIER ? 0.85 : 0.95;
    compMat.uniforms.uEncode.value = encode ? 1 : 0;
    pass(renderer, compMat, dest);
    renderer.setRenderTarget(null);
    renderer.autoClear = prevAutoClear;
    return null;
  }

  function renderToScreen(renderer, scene, camera) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const w = Math.max(2, Math.floor(size.x)), h = Math.max(2, Math.floor(size.y));
    render(renderer, scene, camera, null, w, h, true);
  }
  function renderToRT(renderer, scene, camera, w, h) {
    init(renderer);
    renderer_isWebGL2 = !!renderer.capabilities.isWebGL2;
    /* capture readback needs an 8-bit linear target (readRenderTargetPixels → Uint8Array), like the regular capture path */
    const out = mkRT('out', w, h, { depth: false, samples: 0, type: THREE.UnsignedByteType });
    // reuse render() but it creates its own sceneRT; composite into out
    render(renderer, scene, camera, out, w, h, false);
    return RT.out;
  }
  return { renderToScreen: renderToScreen, renderToRT: renderToRT, get hdr() { return hdr; } };
})();

/* ══════════ 60_hero_runtime.js ══════════ */
/* ══════════ 60_hero_runtime ══════════ */
/* 다크초코 3D 엔진 v4.3 히어로 런타임 — 《다크 솔트》 본편(src/dungeon3d.js · three r169 ES 모듈)용.
   엔진 50_app.js의 재질(patchORM)·PMREM 환경·리그 조립·5소켓 장비·검기 VFX 구동부를
   r169 셰이더 청크(lights_fragment_begin의 RE_Direct 시그니처, v*MapUv)에 맞춰 이식했다.
   · 텍스처(TexLib 19세트)는 실제로 쓰는 재질만 지연 생성한다 (heroTex).
   · Device Tier: 본편 DEVICE_TIER(mobile)를 setHeroTier()로 받아 TQ(1024→512)·블룸 경량에 반영.
   · 모든 GPU 자원은 소유 단위(리그 지오메트리·장비 그룹·검기 VFX·전역 재질/텍스처/PMREM)로
     추적되어 클래스 교체·엔진 dispose()에서 정확히 1회 해제된다. */

/* per-class LOD quality tuning — v4.3 경량 LOD(8,000–15,000 tris/캐릭터) */
const HERO_GEO_LOD = {
  warrior: { seg: 0.41, patch: 0.37, rad: 0.46 },
  archer: { seg: 0.45, patch: 0.38, rad: 0.46 },
  mage: { seg: 0.50, patch: 0.46, rad: 0.50 },
  assassin: { seg: 0.50, patch: 0.46, rad: 0.50 },
  fwarrior: { seg: 0.37, patch: 0.33, rad: 0.43 },
  farcher: { seg: 0.41, patch: 0.34, rad: 0.42 },
  fmage: { seg: 0.47, patch: 0.43, rad: 0.47 },
  fassassin: { seg: 0.46, patch: 0.41, rad: 0.46 }
};
if (CHAR.FEMALE_ORDER) CHAR.FEMALE_ORDER.forEach(function (fk) { if (!HERO_GEO_LOD[fk]) HERO_GEO_LOD[fk] = HERO_GEO_LOD[CHAR.FEMALE_DEFS[fk].base]; });

/* ─────────── 전역 GPU 자원 캐시(프로세스 1회 생성 · disposeHeroAssets에서 전부 해제) ─────────── */
const HERO_T = {};          /* TexLib 캔버스 세트 key → { albedo, normal, orm } (CPU 캔버스) */
const HERO_TEX = {};        /* texKey → { map, normalMap, orm } THREE.CanvasTexture */
const HERO_MAT = {};        /* 재질 key → THREE.Material */
let HERO_MAX_ANISO = 4;
let HERO_ENV = null;        /* PMREM 환경 텍스처 (금속 반사용) */
let HERO_ENV_RT = null;
let HERO_ENV_FAILED = false;
let HERO_DISPOSED_COUNT = 0;

/* ─────────── 지연 텍스처 ─────────── */
function heroTex(key) {
  if (!HERO_T[key]) {
    if (typeof TexLib[key] !== 'function') throw new Error('hero tex missing: ' + key);
    HERO_T[key] = TexLib[key]();
  }
  return HERO_T[key];
}

function heroTexFromCanvas(c, srgb) {
  const tx = new THREE.CanvasTexture(c);
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
  tx.anisotropy = HERO_MAX_ANISO;
  if (THREE.SRGBColorSpace !== undefined) tx.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  else tx.encoding = srgb ? THREE.sRGBEncoding : THREE.LinearEncoding;
  tx.userData.mimeType = 'image/jpeg';
  tx.needsUpdate = true;
  return tx;
}

function heroMaps(texKey) {
  if (HERO_TEX[texKey]) return HERO_TEX[texKey];
  const t = heroTex(texKey);
  HERO_TEX[texKey] = {
    map: heroTexFromCanvas(t.albedo, true),
    normalMap: heroTexFromCanvas(t.normal, false),
    orm: heroTexFromCanvas(t.orm, false)
  };
  return HERO_TEX[texKey];
}

/* ─────────── PMREM 환경 (엔진 buildEnv 스튜디오 패널 → 금속 이방성 반사) ─────────── */
function heroEnsureEnv(renderer) {
  if (HERO_ENV || HERO_ENV_FAILED) return HERO_ENV;
  try {
    const prevTarget = renderer.getRenderTarget ? renderer.getRenderTarget() : null;
    const pm = new THREE.PMREMGenerator(renderer);
    pm.compileEquirectangularShader();
    const es = new THREE.Scene();
    es.background = new THREE.Color(0x0a0c12);
    const panel = function (color, intensity, w, h, pos, look) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide
      }));
      m.position.set(pos[0], pos[1], pos[2]);
      m.lookAt(look ? look[0] : 0, look ? look[1] : 0, look ? look[2] : 0);
      es.add(m);
      return m;
    };
    panel(0xfff0e0, 2.6, 3.4, 3.4, [-3.0, 4.4, 3.4]);
    panel(0xc8d6ee, 1.15, 2.0, 3.4, [4.6, 1.6, 1.8]);
    panel(0xff8a55, 1.35, 1.0, 2.6, [-2.6, 2.4, -4.4]);
    panel(0xc8d8f4, 1.30, 1.3, 2.8, [3.2, 2.6, -4.0]);
    panel(0xffffff, 1.05, 3.6, 0.9, [0, 6.2, 0.4]);
    panel(0x3a2a1c, 0.6, 6.0, 6.0, [0, -1.4, 0], [0, 0, 0]);
    HERO_ENV_RT = pm.fromScene(es, 0.035);
    HERO_ENV = HERO_ENV_RT.texture;
    pm.dispose();
    es.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    if (renderer.setRenderTarget) renderer.setRenderTarget(prevTarget || null);
  } catch (e) {
    HERO_ENV_FAILED = true;
    HERO_ENV = null;
  }
  return HERO_ENV;
}

/* ─────────── v4.3 patchORM — r169 청크 어댑터 (이방성 금속 밴드 · 프레넬 림 · 피부 SSS · 이끼/습기) ─────────── */
const HERO_RIMU = { value: 0.10 };
const HERO_AO_CHUNK = [
  'float ambientOcclusion = ( ormT.r - 1.0 ) * aoMapIntensity + 1.0;',
  'reflectedLight.indirectDiffuse *= ambientOcclusion;',
  '#if defined( USE_ENVMAP ) && defined( STANDARD )',
  '  float dotNVao = saturate( dot( geometryNormal, geometryViewDir ) );',
  '  reflectedLight.indirectSpecular *= computeSpecularOcclusion( dotNVao, ambientOcclusion, material.roughness );',
  '#endif'].join('\n');
const HERO_RIM_CHUNK = 'totalEmissiveRadiance += vec3( 0.55, 0.70, 1.0 ) * uRim * pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 3.0 );';
const HERO_MOSS_COLOR_CHUNK = [
  'float kitMossMask = 0.0; float kitWetMask = 0.0;',
  '{',
  '  vec3 mp = vKitPosW;',
  '  float mn = fract( sin( dot( floor( mp * 9.0 ), vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );',
  '  float mn2 = fract( sin( dot( floor( mp * 2.6 ), vec3( 39.346, 11.135, 83.155 ) ) ) * 24634.6345 );',
  '  float mn3 = fract( sin( dot( floor( mp * vec3( 1.6, 0.6, 1.6 ) + 3.7 ), vec3( 17.13, 91.7, 51.3 ) ) ) * 17531.77 );',
  '  float mNoise = clamp( mn * 0.40 + mn2 * 0.45 + mn3 * 0.35, 0.0, 1.0 );',
  '  float mY = mp.y + ( mNoise - 0.5 ) * 0.70;',
  '  float span = max( 0.05, uMossY1 - uMossY0 );',
  '  float fall = 1.0 - smoothstep( uMossY0, uMossY0 + span, mY );',
  '  float mPatch = smoothstep( 0.18, 0.62, mn3 * 0.62 + mn2 * 0.50 );',
  '  kitMossMask = saturate( fall * ( 0.30 + 0.70 * mPatch ) * uMossAmt * ( 0.45 + 0.90 * mNoise ) );',
  '  kitWetMask = saturate( ( 1.0 - smoothstep( uMossY0, uMossY0 + span * 0.78, mY ) ) * uMossWet * ( 0.55 + 0.45 * mn ) );',
  '}',
  '#include <color_fragment>',
  '{',
  '  vec3 mossBase = uMossColor * ( 0.34 + 1.15 * dot( diffuseColor.rgb, vec3( 0.3333 ) ) );',
  '  diffuseColor.rgb = mix( diffuseColor.rgb, mossBase, clamp( kitMossMask * 0.92, 0.0, 1.0 ) );',
  '  diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.50, 0.58, 0.64 ), kitWetMask * 0.85 );',
  '}'
].join('\n');
const HERO_ORM_CHUNK = [
  'vec4 ormT = vec4( 1.0 );',
  '#ifdef USE_ROUGHNESSMAP',
  '  ormT = texture2D( roughnessMap, vRoughnessMapUv );',
  '#endif',
  'float roughnessFactor = roughness * ormT.g;',
  'roughnessFactor = mix( roughnessFactor, 0.16, kitWetMask * 0.85 );',
  'roughnessFactor = mix( roughnessFactor, 0.97, kitMossMask * 0.85 );'
].join('\n');
const HERO_METAL_CHUNK = [
  '#ifdef USE_METALNESSMAP',
  '  ormT.b *= texture2D( metalnessMap, vMetalnessMapUv ).b;',
  '#endif',
  'float metalnessFactor = metalness * ormT.b * ( 1.0 - kitMossMask * 0.92 );'
].join('\n');
const HERO_FRAG_UNIFORMS = 'uniform float uRim; uniform float uAniso; uniform float uAnisoPow; uniform float uAnisoRim; uniform float uAnisoShift; uniform vec3 uAnisoTint; uniform float uMossY0; uniform float uMossY1; uniform float uMossAmt; uniform float uMossWet; uniform vec3 uMossColor; varying vec3 vKitPosW;\n';

/* r169 directional loop (geometryPosition / geometryNormal / geometryViewDir / geometryClearcoatNormal 시그니처) */
function heroApplyAniso(f) {
  const tag = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )';
  const i0 = f.indexOf(tag);
  if (i0 < 0) return f;
  const iEnd = f.indexOf('#pragma unroll_loop_end', i0);
  if (iEnd < 0) return f;
  const block = f.slice(i0, iEnd);
  const call169 = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const pos = block.indexOf(call169);
  if (pos < 0) return f;
  const EXTRA = [
    call169,
    '{',
    '  vec3 aN = normalize( geometryNormal );',
    '  vec3 aV = geometryViewDir;',
    '  vec3 aL = directLight.direction;',
    '  vec3 aH = normalize( aL + aV );',
    '  vec3 aUp = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );',
    '  vec3 aT = cross( aUp, aN );',
    '  float aTl = length( aT );',
    '  aT = aTl > 0.06 ? aT / aTl : normalize( cross( vec3( 1.0, 0.0, 0.0 ), aN ) );',
    '  aT = normalize( aT + aN * uAnisoShift );',
    '  float aTH = dot( aT, aH );',
    '  float aSin = sqrt( max( 0.0, 1.0 - aTH * aTH ) );',
    '  float aBand = pow( aSin, max( 2.0, uAnisoPow ) );',
    '  float aFres = pow( 1.0 - saturate( dot( aN, aV ) ), 3.0 );',
    '  float aMetal = smoothstep( 0.30, 0.85, metalnessFactor );',
    '  float aFace = smoothstep( -0.08, 0.22, dot( aN, aL ) );',
    '  vec3 aCol = directLight.color * uAnisoTint * ( aBand * uAniso * 0.095 + aFres * uAnisoRim * 0.05 ) * aMetal * aFace;',
    '  reflectedLight.directSpecular += aCol;',
    '}'
  ].join('\n');
  const nb = block.slice(0, pos) + EXTRA + block.slice(pos + call169.length);
  return f.slice(0, i0) + nb + f.slice(iEnd);
}
const HERO_LIGHTS_BEGIN = heroApplyAniso(THREE.ShaderChunk.lights_fragment_begin || '');
const HERO_ANISO_OK = HERO_LIGHTS_BEGIN !== (THREE.ShaderChunk.lights_fragment_begin || '');

function heroSssChunk() {
  const src = THREE.ShaderChunk.lights_physical_pars_fragment || '';
  const key = 'vec3 irradiance = dotNL * directLight.color;';
  if (src.indexOf(key) < 0) return src;
  return src.replace(key, key + '\n  float wrapNL = saturate( ( dot( geometryNormal, directLight.direction ) + 0.5 ) / 1.5 );' +
    '\n  reflectedLight.directDiffuse += ( wrapNL - dotNL ) * directLight.color * vec3( 1.0, 0.30, 0.18 ) * BRDF_Lambert( material.diffuseColor );');
}

function heroPatchORM(mat) {
  if (!mat.userData._profileKey) {
    mat.userData._profileKey = 'base';
    mat.userData.U = STD.profileU['base'] || (STD.profileU['base'] = STD.makeProfileU());
  }
  mat.onBeforeCompile = function (sh) {
    const U = mat.userData.U;
    sh.uniforms.uRim = HERO_RIMU;
    for (const k in U) sh.uniforms[k] = U[k];
    sh.vertexShader = 'varying vec3 vKitPosW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvKitPosW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    let f = sh.fragmentShader
      .replace('#include <color_fragment>', HERO_MOSS_COLOR_CHUNK)
      .replace('#include <roughnessmap_fragment>', HERO_ORM_CHUNK)
      .replace('#include <metalnessmap_fragment>', HERO_METAL_CHUNK)
      .replace('#include <aomap_fragment>', HERO_AO_CHUNK)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + HERO_RIM_CHUNK);
    if (mat.userData.sss) f = f.replace('#include <lights_physical_pars_fragment>', heroSssChunk());
    if (HERO_ANISO_OK) f = f.replace('#include <lights_fragment_begin>', HERO_LIGHTS_BEGIN);
    sh.fragmentShader = HERO_FRAG_UNIFORMS + f;
  };
  mat.customProgramCacheKey = function () { return 'dc43h-' + (mat.userData._profileKey || 'base') + (mat.userData.sss ? '-sss' : ''); };
  return mat;
}

/* ─────────── 재질 (50_app.buildMaterials 이식 — 지연 생성) ─────────── */
function heroPbr(texKey, opt) {
  opt = opt || {};
  const mp = heroMaps(texKey);
  return heroPatchORM(new THREE.MeshStandardMaterial({
    name: texKey + (opt.name ? '_' + opt.name : ''),
    map: mp.map,
    normalMap: mp.normalMap,
    aoMap: mp.orm, roughnessMap: mp.orm, metalnessMap: mp.orm,
    roughness: 1.0, metalness: 1.0,
    normalScale: new THREE.Vector2(opt.ns === undefined ? 1.0 : opt.ns, opt.ns === undefined ? 1.0 : opt.ns),
    aoMapIntensity: opt.ao === undefined ? 0.9 : opt.ao,
    envMapIntensity: opt.env === undefined ? 1.0 : opt.env,
    envMap: HERO_ENV || null,
    color: opt.color === undefined ? 0xffffff : opt.color,
    side: opt.side === undefined ? THREE.DoubleSide : opt.side
  }));
}
function heroGlowMat(color) { return new THREE.MeshBasicMaterial({ name: 'glow', color: color, toneMapped: false }); }
function heroHaloMat(color, op) {
  const m = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide, toneMapped: false });
  m.userData.baseOpacity = op;
  return m;
}
function heroBasicMat(o) { return new THREE.MeshStandardMaterial(o); }

/* PBR 재질 정의 — [texKey, options, STD code, STD mult] */
const HERO_PBR_DEFS = {
  steel: ['steel', { env: 0.92, ns: 1.4 }, 'STEEL_BLADE'],
  brass: ['brass', { env: 1.1, ns: 1.0 }, 'GOLD_TRIM'],
  leather: ['leather', { env: 0.28, ns: 1.0 }],
  clothRed: ['clothRed', { env: 0.12, ns: 1.0 }],
  clothNavy: ['clothNavy', { env: 0.15, ns: 1.0 }],
  wood: ['wood', { env: 0.15, ns: 1.0 }, 'PINE_WOOD'],
  mail: ['mail', { env: 0.8, ns: 1.05 }, 'DARK_IRON', 0xc8ccd4],
  skin: ['skin', { env: 0.20, ns: 0.85 }],
  hair: ['hair', { env: 0.20, ns: 1.0 }],
  sole: ['leather', { env: 0.2, color: 0x5a544e, name: 'sole' }],
  clothGreen: ['clothGreen', { env: 0.14, ns: 1.05 }],
  clothArcane: ['clothArcane', { env: 0.20, ns: 1.0 }],
  clothBlack: ['clothBlack', { env: 0.10, ns: 1.0 }],
  linen: ['linen', { env: 0.10, ns: 1.0 }],
  leatherDark: ['leatherDark', { env: 0.30, ns: 1.0 }],
  steelDark: ['steelDark', { env: 0.95, ns: 1.35 }, 'DARK_IRON'],
  yew: ['yew', { env: 0.16, ns: 1.0 }, 'PINE_WOOD', 0xc8b48c],
  hairWhite: ['hairWhite', { env: 0.20, ns: 1.0 }],
  hairGrey: ['hairGrey', { env: 0.20, ns: 1.0 }],
  feather: ['linen', { env: 0.02, ns: 0.2, color: 0xf4eddc, name: 'fletch' }],
  gold: ['brass', { env: 1.45, ns: 1.0, color: 0xffd88a, name: 'gold' }, 'GOLD_TRIM'],
  obsidian: ['steelDark', { env: 1.0, ns: 1.25, color: 0x51447a, name: 'obsidian' }, 'DARK_IRON', 0x8a78c8],
  dragonScale: ['mail', { env: 0.72, ns: 1.15, color: 0x3f9c68, name: 'dragonScale' }],
  thornWood: ['wood', { env: 0.2, ns: 1.0, color: 0x93a574, name: 'thornWood' }, 'PINE_WOOD', 0x93a574],
  frostSteel: ['steel', { env: 1.15, ns: 1.25, color: 0xc6e8ff, name: 'frostSteel' }, 'STEEL_BLADE', 0xc6e8ff],
  stormSteel: ['steelDark', { env: 1.05, ns: 1.3, color: 0x9cc4f2, name: 'stormSteel' }, 'STEEL_BLADE', 0x9cc4f2]
};

function heroMaterial(key) {
  if (HERO_MAT[key]) return HERO_MAT[key];
  let m = null;
  const pdef = HERO_PBR_DEFS[key];
  if (pdef) {
    m = heroPbr(pdef[0], pdef[1]);
    if (pdef[2] && STD && STD.codes[pdef[2]]) STD.bind('M.' + key, m, pdef[2], pdef[3]);
    if (key === 'skin') m.userData.sss = true;
    HERO_MAT[key] = m;
    return m;
  }
  switch (key) {
    case 'dark': m = heroBasicMat({ name: 'dark', color: 0x08080a, roughness: 0.85, metalness: 0.15, side: THREE.DoubleSide }); break;
    case 'eyeWhite': m = heroBasicMat({ name: 'eyeWhite', color: 0x746a5c, roughness: 0.55, metalness: 0.0 }); break;
    case 'iris': m = heroBasicMat({ name: 'iris', color: 0x2a1b11, roughness: 0.22, metalness: 0.0 }); break;
    case 'string': m = heroBasicMat({ name: 'string', color: 0xc9bda2, roughness: 0.82, metalness: 0.0 }); break;
    case 'glint': m = new THREE.MeshBasicMaterial({ name: 'glint', color: 0xdfe6ee, toneMapped: false }); break;
    case 'darkSoft': m = heroBasicMat({ name: 'darkSoft', color: 0x15110e, roughness: 0.85, metalness: 0.0 }); break;
    case 'irisArcane': m = heroBasicMat({ name: 'irisArcane', color: 0x1a5f9c, emissive: 0x2aa0ff, emissiveIntensity: 0.62, roughness: 0.18, metalness: 0.0 }); break;
    case 'irisGreen': m = heroBasicMat({ name: 'irisGreen', color: 0x2c4a28, roughness: 0.20, metalness: 0.0 }); break;
    case 'arcaneCore': m = new THREE.MeshBasicMaterial({ name: 'arcaneCore', color: 0xd9f4ff, toneMapped: false }); break;
    case 'arcaneHalo': m = new THREE.MeshBasicMaterial({ name: 'arcaneHalo', color: 0x54b8ff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide, toneMapped: false }); m.userData.baseOpacity = 0.16; break;
    case 'arcane': {
      m = heroPbr('arcane', { env: 1.2, ns: 0.5 });
      m.emissive = new THREE.Color(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = 2.3;
      break;
    }
    case 'flameCore': m = heroGlowMat(0xff7a26); break;
    case 'flameHalo': m = heroHaloMat(0xff5416, 0.17); break;
    case 'frostCore': m = heroGlowMat(0xcff4ff); break;
    case 'frostHalo': m = heroHaloMat(0x5cc8ff, 0.16); break;
    case 'shadowCore': m = heroGlowMat(0xc07bff); break;
    case 'shadowHalo': m = heroHaloMat(0x7a2cff, 0.18); break;
    case 'stormCore': m = heroGlowMat(0xd6efff); break;
    case 'stormHalo': m = heroHaloMat(0x4a9dff, 0.18); break;
    case 'thornCore': m = heroGlowMat(0xa4ff70); break;
    case 'thornHalo': m = heroHaloMat(0x46e060, 0.16); break;
    case 'dragonCore': m = heroGlowMat(0x84ffb8); break;
    case 'dragonHalo': m = heroHaloMat(0x2ee58a, 0.15); break;
    case 'goldHalo': m = heroHaloMat(0xffc85a, 0.14); break;
    case 'runeOrb': m = heroBasicMat({ name: 'runeOrb', color: 0x2f6fd0, emissive: 0x56b8ff, emissiveIntensity: 1.25, roughness: 0.14, metalness: 0.1 }); break;
    case 'runeRing': m = heroBasicMat({ name: 'runeRing', color: 0x2a6c9c, emissive: 0x86dcff, emissiveIntensity: 1.6, roughness: 0.25, metalness: 0.55 }); break;
    case 'runeCrystal': m = heroGlowMat(0xaee8ff); break;
    case 'gemRed': m = heroBasicMat({ name: 'gemRed', color: 0x9c1a26, emissive: 0xff2d40, emissiveIntensity: 1.25, roughness: 0.15, metalness: 0.2 }); break;
    case 'gemGreen': m = heroBasicMat({ name: 'gemGreen', color: 0x1e8a4c, emissive: 0x2ad878, emissiveIntensity: 0.85, roughness: 0.15, metalness: 0.2 }); break;
    case 'gemPurple': m = heroBasicMat({ name: 'gemPurple', color: 0x5a2a9c, emissive: 0xb45cff, emissiveIntensity: 1.2, roughness: 0.15, metalness: 0.2 }); break;
    case 'lip': m = heroBasicMat({ name: 'lip', color: 0xb45a5c, roughness: 0.42, metalness: 0.0 }); m.userData.sss = true; break;
    case 'eyeWhiteF': m = heroBasicMat({ name: 'eyeWhiteF', color: 0xd6cfc3, roughness: 0.50, metalness: 0.0 }); break;
    default: m = null;
  }
  HERO_MAT[key] = m;
  return m;
}

/* 리그 조립이 재질을 key로 조회하는 지연 프록시 (CHAR.assemble · ITEMS.buildGroup 공용) */
const HERO_MAT_PROXY = new Proxy({}, {
  get: function (t, k) {
    if (typeof k !== 'string') return undefined;
    if (k in HERO_MAT) return HERO_MAT[k];
    if (!(k in HERO_PBR_DEFS) && ['dark', 'eyeWhite', 'iris', 'string', 'glint', 'darkSoft', 'irisArcane', 'irisGreen', 'arcaneCore', 'arcaneHalo', 'arcane', 'flameCore', 'flameHalo', 'frostCore', 'frostHalo', 'shadowCore', 'shadowHalo', 'stormCore', 'stormHalo', 'thornCore', 'thornHalo', 'dragonCore', 'dragonHalo', 'goldHalo', 'runeOrb', 'runeRing', 'runeCrystal', 'gemRed', 'gemGreen', 'gemPurple', 'lip', 'eyeWhiteF'].indexOf(k) < 0) return undefined;
    return heroMaterial(k);
  }
});

/* ─────────── 장비 소켓 장착 (50_app.attachItem / applyEquip 이식) ─────────── */
function heroAttachItem(rig, cls, sockName, itemId) {
  const key = sockName + '|' + itemId;
  if (!rig._items) rig._items = {};
  if (rig._items[key]) return rig._items[key];
  const def = ITEMS.byId[itemId];
  if (!def || def.slots.indexOf(sockName) < 0) return null;
  const sockDef = (rig.sockets || CHAR.SOCKETS_BY_CLASS[cls] || []).filter(function (s) { return s.name === sockName; })[0] || { name: sockName };
  const res = ITEMS.buildGroup(def, sockName, cls, HERO_MAT_PROXY, rig.JW);
  const g = res.group;
  const base = ANIM.baseClass(cls);
  const restW = sockDef.worldQuat ? CHAR.worldQuatFor(sockDef.worldQuat, base) : new THREE.Quaternion();
  const itemFrame = (def.frames && def.frames[sockName]) || def.frame || null;
  const target = itemFrame ? CHAR.worldQuatFor(itemFrame, base) : new THREE.Quaternion();
  g.quaternion.copy(restW.clone().invert()).multiply(target);
  if (cls.charAt(0) === 'f') g.scale.setScalar(def.slotKind === 'helmet' ? 0.94 : (def.slotKind === 'pauldron' ? 0.90 : 0.97));
  rig.nodes[sockName].add(g);
  rig._items[key] = g;
  heroSanitizeNormals(g);
  return g;
}
function heroApplyEquip(rig, cls, equip) {
  if (!rig || !rig.nodes) return;
  equip = equip || {};
  if (!rig._items) rig._items = {};
  for (let i = 0; i < ITEMS.SOCKETS.length; i++) {
    const sockName = ITEMS.SOCKETS[i];
    const node = rig.nodes[sockName];
    if (!node) continue;
    const choice = equip[sockName] || '';
    for (let c = 0; c < node.children.length; c++) {
      const ch = node.children[c];
      if (ch.isMesh && ch.name.indexOf('M_') === 0) ch.visible = (choice === '');
      else if (ch.userData && ch.userData.itemGroup) ch.visible = false;
    }
    if (choice && choice !== 'none') {
      const g = heroAttachItem(rig, cls, sockName, choice);
      if (g) g.visible = true;
    }
  }
}

/* ─────────── 길이 0 노멀 정리 (v4.3 지오메트리 85개) ───────────
 * 스무딩·병합 과정에서 생긴 0길이 노멀 정점은 프래그먼트 normalize(0)=NaN → HDR 반사광 RT에서
 * NaN 픽셀을 만들고, 본편 UnrealBloomPass 블러가 NaN을 화면 전체로 퍼뜨려 장면을 검게 만든다.
 * 해당 정점만 삼각형 면 노멀(또는 동일 위치 정상 노멀)로 메운다. 정점·삼각형 수는 변하지 않는다. */
function heroSanitizeNormals(root) {
  let fixed = 0;
  root.traverse(function (o) {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes) return;
    const g = o.geometry;
    const n = g.attributes.normal, p = g.attributes.position;
    if (!n || !p) return;
    const a = n.array, pa = p.array;
    const count = n.count;
    const idx = g.index ? g.index.array : null;
    const badIdx = [];
    for (let i = 0; i < count; i++) {
      const x = a[i * 3], y = a[i * 3 + 1], z = a[i * 3 + 2];
      if (!isFinite(x) || !isFinite(y) || !isFinite(z) || (x * x + y * y + z * z) < 0.04) badIdx.push(i);
    }
    if (!badIdx.length) return;
    const isBad = new Set(badIdx);
    const acc = new Map();
    const tryAcc = function (i0, i1, i2) {
      const ax = pa[i0 * 3], ay = pa[i0 * 3 + 1], az = pa[i0 * 3 + 2];
      const ux = pa[i1 * 3] - ax, uy = pa[i1 * 3 + 1] - ay, uz = pa[i1 * 3 + 2] - az;
      const vx = pa[i2 * 3] - ax, vy = pa[i2 * 3 + 1] - ay, vz = pa[i2 * 3 + 2] - az;
      const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
      const l = Math.hypot(fx, fy, fz);
      if (l < 1e-10) return;
      for (const vi of [i0, i1, i2]) {
        if (!isBad.has(vi)) continue;
        const e = acc.get(vi) || [0, 0, 0];
        e[0] += fx / l; e[1] += fy / l; e[2] += fz / l;
        acc.set(vi, e);
      }
    };
    if (idx) {
      for (let t = 0; t + 2 < idx.length; t += 3) {
        const i0 = idx[t], i1 = idx[t + 1], i2 = idx[t + 2];
        if (isBad.has(i0) || isBad.has(i1) || isBad.has(i2)) tryAcc(i0, i1, i2);
      }
    } else {
      for (let t = 0; t + 2 < count; t += 3) {
        if (isBad.has(t) || isBad.has(t + 1) || isBad.has(t + 2)) tryAcc(t, t + 1, t + 2);
      }
    }
    for (const vi of badIdx) {
      let e = acc.get(vi);
      if (!e || (e[0] * e[0] + e[1] * e[1] + e[2] * e[2]) < 1e-8) {
        e = null;
        const px = pa[vi * 3], py = pa[vi * 3 + 1], pz = pa[vi * 3 + 2];
        for (let j = 0; j < count; j++) {
          if (isBad.has(j)) continue;
          const dx = pa[j * 3] - px, dy = pa[j * 3 + 1] - py, dz = pa[j * 3 + 2] - pz;
          if (dx * dx + dy * dy + dz * dz < 1e-8) { e = [a[j * 3], a[j * 3 + 1], a[j * 3 + 2]]; break; }
        }
      }
      if (!e) e = [0, 1, 0];
      const l = Math.hypot(e[0], e[1], e[2]) || 1;
      a[vi * 3] = e[0] / l; a[vi * 3 + 1] = e[1] / l; a[vi * 3 + 2] = e[2] / l;
      fixed++;
    }
    n.needsUpdate = true;
  });
  return fixed;
}

function heroDisposeRig(rig) {
  if (!rig || !rig.root) return;
  const geos = new Set();
  rig.root.traverse(function (o) {
    if (o.isMesh && o.geometry) geos.add(o.geometry);
  });
  geos.forEach(function (g) { try { g.dispose(); } catch (e) { /* noop */ } });
  if (rig.root.parent) rig.root.parent.remove(rig.root);
  rig._items = {};
}

/* ─────────── 검기 VFX · 마법 버스트 (인스턴스 소유) ─────────── */
function heroDisposeVfx(group) {
  if (!group) return;
  const geos = new Set(), mats = new Set(), texs = new Set();
  group.traverse(function (o) {
    if (o.geometry) geos.add(o.geometry);
    const ms = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    for (const m of ms) {
      if (!m) continue;
      mats.add(m);
      for (const k of ['map', 'alphaMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) { const t = m[k]; if (t && t.isTexture) texs.add(t); }
    }
  });
  geos.forEach(function (g) { try { g.dispose(); } catch (e) { /* noop */ } });
  mats.forEach(function (m) { try { m.dispose(); } catch (e) { /* noop */ } });
  texs.forEach(function (t) { try { t.dispose(); } catch (e) { /* noop */ } });
  if (group.parent) group.parent.remove(group);
}

/* ─────────── 생성자: createHero3D(opts) ───────────
   opts: { renderer, scene, tier: 'mobile'|'desktop', camera? } */
function createHero3D(opts) {
  opts = opts || {};
  const renderer = opts.renderer || null;
  const scene = opts.scene || null;
  setHeroTier(opts.tier === 'mobile' || (opts.tier === undefined && MOBILE_TIER));
  if (renderer) {
    try { HERO_MAX_ANISO = renderer.capabilities && renderer.capabilities.getMaxAnisotropy ? Math.min(MOBILE_TIER ? 4 : 8, renderer.capabilities.getMaxAnisotropy()) : 4; } catch (e) { HERO_MAX_ANISO = 4; }
    heroEnsureEnv(renderer);
  }

  const group = new THREE.Group();
  group.name = 'Hero3D_v43';

  const inst = {
    group: group,
    active: false,           /* 3D 리그가 붙어 있는지 */
    cls: null, gender: 'M', baseCls: 'warrior',
    rig: null, stats: null,
    anim: 'idle', animT: 0,
    attackOn: false, attackT: 0, attackDur: 0.60, attackClipDur: 1.05, attackKind: 'attack',
    equip: {},
    slash: null, burst: null,
    time: 0, texturesBuilt: [], buildMs: 0,
    lastMoving: false
  };

  function ensureVfx() {
    if (!inst.slash) {
      inst.slash = VFX.makeSlash();
      inst.slash.visible = false;
      if (scene) scene.add(inst.slash);
    }
    if (!inst.burst) {
      inst.burst = ANIM.makeBurst();
      inst.burst.visible = false;
      if (scene) scene.add(inst.burst);
    }
  }

  /* 현재 클래스·성별의 LOD 리그를 조립한다(이전 리그는 지오메트리까지 해제). */
  function setHeroClass(engineCls, gender) {
    engineCls = engineCls || 'warrior';
    if (gender === 'M' || gender === 'F') inst.gender = gender;
    const cls = (inst.gender === 'F' && CHAR.CLASSES['f' + engineCls]) || CHAR.CLASSES[engineCls] ? ((inst.gender === 'F' && CHAR.FEMALE_DEFS && CHAR.FEMALE_DEFS['f' + engineCls]) ? 'f' + engineCls : engineCls) : 'warrior';
    if (inst.rig && inst.cls === cls) return inst;
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : 0;
    if (inst.rig) {
      heroDisposeRig(inst.rig);
      inst.rig = null; inst.stats = null;
    }
    inst.cls = cls; inst.baseCls = ANIM.baseClass(cls);
    geoqReset();
    geoqLod(HERO_GEO_LOD[cls] || HERO_GEO_LOD.warrior);
    const rig = CHAR.buildRig(cls);
    const parts = CHAR.buildParts(rig, cls);
    geoqReset();
    const stats = CHAR.assemble(rig, parts, HERO_MAT_PROXY);
    rig.root.visible = true;
    rig._items = {};
    CHAR.SOCKETS = CHAR.SOCKETS_BY_CLASS[cls] || CHAR.SOCKETS_BY_CLASS[ANIM.baseClass(cls)];
    inst.rig = rig; inst.stats = stats;
    inst.active = true;
    inst.normalsFixed = heroSanitizeNormals(rig.root);
    group.add(rig.root);
    /* 클래스별 공격 클립 길이(v4.3 ANIM.DUR) */
    inst.attackClipDur = (ANIM.durFor(cls) && ANIM.durFor(cls).attack) || 1.05;
    inst.anim = 'idle'; inst.animT = 0; inst.attackOn = false; inst.attackT = 0;
    heroApplyEquip(rig, cls, inst.equip);
    ensureVfx();
    inst.buildMs = Math.round((((typeof performance !== 'undefined' && performance.now) ? performance.now() : 0) - t0) * 100) / 100;
    return inst;
  }

  /* 게임 장비(무기 종류·등급·투구 종류·전설) → v4.3 5소켓 장비 프리셋 매핑 */
  function equipMapFor(spec) {
    spec = spec || {};
    const cls = inst.baseCls;
    const weaponKind = spec.weaponKind || 'sword';
    const armorGrade = spec.armorGrade || 'common';
    const legendary = !!spec.legendary;
    const rare = armorGrade === 'rare';
    const map = { HelmetSocket: '', L_PauldronSocket: '', R_PauldronSocket: '', R_SwordSocket: '', L_ShieldSocket: '' };
    if (legendary) {
      if (cls === 'warrior') map.R_SwordSocket = 'flame_sword';
      else if (cls === 'archer') map.R_SwordSocket = 'frost_bow';
      else if (cls === 'mage') map.R_SwordSocket = 'rune_staff';
      else if (cls === 'assassin') { map.R_SwordSocket = 'shadow_daggers'; map.L_ShieldSocket = 'shadow_daggers'; }
    } else if (rare) {
      if (cls === 'warrior' && weaponKind === 'greatsword') map.R_SwordSocket = 'storm_spear';
    }
    if (cls === 'warrior') {
      if (legendary) { map.L_ShieldSocket = 'gold_kite_shield'; map.HelmetSocket = 'crown_helm'; }
      else if (rare) { map.L_ShieldSocket = 'thorn_round_shield'; }
    } else if (cls === 'assassin') {
      if (rare || legendary) map.HelmetSocket = 'hood_mask';
    } else if (cls === 'mage') {
      if (rare) map.HelmetSocket = 'frost_circlet';
    }
    if (legendary) {
      const pd = (cls === 'warrior' || cls === 'assassin') ? 'dragon_pauldron' : 'gold_pauldron';
      map.L_PauldronSocket = pd; map.R_PauldronSocket = pd;
    } else if (rare) {
      map.L_PauldronSocket = 'obsidian_pauldron'; map.R_PauldronSocket = 'obsidian_pauldron';
    }
    if (weaponKind === 'bow' && cls !== 'archer') map.R_SwordSocket = legendary ? 'frost_bow' : map.R_SwordSocket;
    if (weaponKind === 'staff' && cls !== 'mage') map.R_SwordSocket = legendary ? 'rune_staff' : map.R_SwordSocket;
    if (weaponKind === 'daggers' && cls !== 'assassin') { map.R_SwordSocket = legendary ? 'shadow_daggers' : map.R_SwordSocket; map.L_ShieldSocket = legendary ? 'shadow_daggers' : map.L_ShieldSocket; }
    return map;
  }

  function setEquip(spec) {
    const map = equipMapFor(spec);
    inst.equip = map;
    if (inst.rig) heroApplyEquip(inst.rig, inst.cls, map);
    return map;
  }

  /* 공격 모션 + 3D 검기 VFX 시작 (kind: attack|smash|whirl|dash|shot) */
  function triggerAttack(durSec, kind) {
    if (!inst.rig) return;
    ensureVfx();
    inst.attackOn = true;
    inst.attackT = 0;
    inst.attackKind = kind || 'attack';
    inst.attackDur = Math.max(0.28, Math.min(1.1, durSec || 0.58));
    inst.anim = 'attack';
  }

  /* 매 프레임 호출: 이동 여부·시간 진행·포즈(Idle/Run/Attack)·검기 VFX·망토 스프링 */
  const HERO_CAPE = { on: true, rig: null, prev: new THREE.Vector3(), has: false, a: [0, 0, 0], av: [0, 0, 0], b: [0, 0, 0], bv: [0, 0, 0], dt: 0, tmp: new THREE.Vector3(), q: new THREE.Quaternion(), e: new THREE.Euler() };
  function capeReset() { HERO_CAPE.has = false; for (let i = 0; i < 3; i++) HERO_CAPE.a[i] = HERO_CAPE.av[i] = HERO_CAPE.b[i] = HERO_CAPE.bv[i] = 0; }
  function capeStep(rig, dt) {
    if (!HERO_CAPE.on || !rig || !rig.nodes.Cape_0) return;
    if (HERO_CAPE.rig !== rig) { HERO_CAPE.rig = rig; capeReset(); }
    const d = Math.min(dt, 0.05);
    if (d > 0) {
      rig.nodes.Chest.getWorldPosition(HERO_CAPE.tmp);
      // 순간이동(setPlayerPos)·씬 전환으로 위치가 크게 점프하면 망토 스프링을 리셋한다
      if (HERO_CAPE.has) {
        const jx = HERO_CAPE.tmp.x - HERO_CAPE.prev.x, jz = HERO_CAPE.tmp.z - HERO_CAPE.prev.z;
        if (jx * jx + jz * jz > 2.25) capeReset();
      }
      if (HERO_CAPE.has) {
        const vx = (HERO_CAPE.tmp.x - HERO_CAPE.prev.x) / d, vy = (HERO_CAPE.tmp.y - HERO_CAPE.prev.y) / d, vz = (HERO_CAPE.tmp.z - HERO_CAPE.prev.z) / d;
        const sp = Math.hypot(vx, vz);
        for (let i = 0; i < 3; i++) {
          const w = 1 + i * 0.55;
          const tp = Math.max(-0.5, Math.min(0.8, vz * 0.30 * w - vy * 0.10 * w)) + Math.sin(inst.time * 1.9 + i * 0.8) * 0.02 * (1 + sp);
          const tr = Math.max(-0.4, Math.min(0.4, -vx * 0.22 * w));
          HERO_CAPE.av[i] += ((tp - HERO_CAPE.a[i]) * 70 - HERO_CAPE.av[i] * 7.5) * d; HERO_CAPE.a[i] += HERO_CAPE.av[i] * d;
          HERO_CAPE.bv[i] += ((tr - HERO_CAPE.b[i]) * 70 - HERO_CAPE.bv[i] * 7.5) * d; HERO_CAPE.b[i] += HERO_CAPE.bv[i] * d;
        }
      }
      HERO_CAPE.prev.copy(HERO_CAPE.tmp); HERO_CAPE.has = true;
    }
    for (let i = 0; i < 3; i++) {
      const bn = rig.nodes['Cape_' + i];
      HERO_CAPE.e.set(HERO_CAPE.a[i], 0, HERO_CAPE.b[i]);
      bn.quaternion.multiply(HERO_CAPE.q.setFromEuler(HERO_CAPE.e));
    }
  }

  function update(dt, o) {
    o = o || {};
    dt = Math.max(0, Math.min(0.1, +dt || 0));
    inst.time += dt;
    const rig = inst.rig;
    if (!rig) return;
    const moving = !!o.moving;
    inst.lastMoving = moving;
    const camera = o.camera || null;
    if (renderer && renderer.domElement) VFX.viewportH = renderer.domElement.height || VFX.viewportH;
    const dur = inst.attackClipDur;
    if (inst.attackOn) {
      inst.attackT += dt / inst.attackDur;
      if (inst.attackT >= 1) { inst.attackOn = false; inst.attackT = 0; inst.anim = moving ? 'run' : 'idle'; }
    }
    if (!inst.attackOn) {
      inst.anim = moving ? 'run' : 'idle';
      const ad = ANIM.durFor(inst.cls)[inst.anim] || 1;
      inst.animT = (inst.animT + dt) % ad;
    }
    if (inst.attackOn) {
      const t = Math.min(1, inst.attackT);
      ANIM.apply(rig, 'attack', t * dur, inst.cls);
      capeStep(rig, dt);
      if (inst.slash) {
        if (ANIM.slashFor(inst.cls)) VFX.update(inst.slash, { rig: rig, cls: inst.cls, attackT: t, dur: dur, camera: camera, playing: true });
        else VFX.hide(inst.slash);
      }
      if (inst.burst) {
        if (inst.baseCls === 'mage') { inst.burst.userData.cam = camera; ANIM.updateBurst(inst.burst, rig, t, true); }
        else inst.burst.visible = false;
      }
    } else {
      ANIM.apply(rig, inst.anim, inst.animT, inst.cls);
      capeStep(rig, dt);
      if (inst.slash) VFX.hide(inst.slash);
      if (inst.burst) inst.burst.visible = false;
    }
  }

  function dispose() {
    if (inst.rig) { heroDisposeRig(inst.rig); inst.rig = null; }
    inst.active = false;
    if (inst.slash) { heroDisposeVfx(inst.slash); inst.slash = null; }
    if (inst.burst) { heroDisposeVfx(inst.burst); inst.burst = null; }
    inst.stats = null;
    if (group.parent) group.parent.remove(group);
  }

  function debug() {
    let wp = [0, 0, 0], ws = 0;
    try { const v = new THREE.Vector3(); group.getWorldPosition(v); wp = [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)]; ws = +group.getWorldScale(new THREE.Vector3()).x.toFixed(3); } catch (e) { /* noop */ }
    return {
      active: !!inst.rig, cls: inst.cls, baseCls: inst.baseCls, gender: inst.gender, lod: true,
      world: wp, worldScale: ws, visible: !!(group.visible && inst.rig && inst.rig.root.visible),
      anim: inst.anim, moving: inst.lastMoving, attackOn: inst.attackOn, attackT: +inst.attackT.toFixed(3),
      tris: inst.stats ? inst.stats.tris : 0, verts: inst.stats ? inst.stats.verts : 0, meshes: inst.stats ? inst.stats.meshes : 0, skinned: inst.stats ? inst.stats.skinned : 0,
      buildMs: inst.buildMs, normalsFixed: inst.normalsFixed || 0, equip: Object.assign({}, inst.equip),
      items: inst.rig && inst.rig._items ? Object.keys(inst.rig._items) : [],
      slashVisible: !!(inst.slash && inst.slash.visible), burstVisible: !!(inst.burst && inst.burst.visible),
      textures: Object.keys(HERO_TEX), aniso: HERO_ANISO_OK, env: !!HERO_ENV, tier: MOBILE_TIER ? 'mobile' : 'desktop'
    };
  }

  return { group: group, inst: inst, setHeroClass: setHeroClass, setEquip: setEquip, triggerAttack: triggerAttack, update: update, dispose: dispose, debug: debug };
}

/* 전역 캐시 해제 — createDungeon.dispose()(엔진 종료)에서 호출. 재생성 시 캐시가 다시 채워진다. */
function disposeHeroAssets() {
  let n = 0;
  for (const k in HERO_MAT) { const m = HERO_MAT[k]; try { if (m && m.dispose) { m.dispose(); n++; } } catch (e) { /* noop */ } delete HERO_MAT[k]; }
  for (const k in HERO_TEX) { const t = HERO_TEX[k]; for (const c of ['map', 'normalMap', 'orm']) { try { if (t[c] && t[c].dispose) { t[c].dispose(); n++; } } catch (e) { /* noop */ } } delete HERO_TEX[k]; }
  for (const k in HERO_T) delete HERO_T[k];
  try { if (HERO_ENV_RT) { HERO_ENV_RT.dispose(); n++; } } catch (e) { /* noop */ }
  HERO_ENV_RT = null; HERO_ENV = null; HERO_ENV_FAILED = false;
  for (const k in STD.profileU) delete STD.profileU[k];
  STD.bindings = {};
  HERO_DISPOSED_COUNT++;
  return n;
}

/* QA: 전역 캐시 상태(미해제 자원 확인용) */
function heroDebugAssets() {
  return { mats: Object.keys(HERO_MAT), texs: Object.keys(HERO_TEX), canvasSets: Object.keys(HERO_T), env: !!HERO_ENV, disposedCount: HERO_DISPOSED_COUNT, anisoOk: HERO_ANISO_OK };
}

/* ══════════ module exports ══════════ */
export { createHero3D, disposeHeroAssets, heroDebugAssets };
