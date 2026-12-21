/* 다크초코 3D 엔진 v4 — utilities: math, seeded noise, canvas helpers */
'use strict';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
/* v4.2/v5.0 — device tier (mobile gets lighter DPR / shadows / lights / texture sizes) */
const IS_IOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IS_MOBILE = IS_IOS || /Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && matchMedia('(pointer:coarse)').matches);
const QS = location.search;
const FORCE_MOBILE = /[?&]tier=mobile/.test(QS), FORCE_DESKTOP = /[?&]tier=desktop/.test(QS);
const MOBILE_TIER = FORCE_DESKTOP ? false : (IS_MOBILE || FORCE_MOBILE);
const DPR = { max: MOBILE_TIER ? 1.5 : 2, min: 0.75, cur: Math.min(window.devicePixelRatio || 1, MOBILE_TIER ? 1.5 : 2) };
const TQ = function (n) { return n; };   // v4.8.3 (?v=79) — 모바일에서도 히어로 1024² 텍스처 유지(512² 반감 → 캐릭터 픽셀레이션 제거 · LinearFilter+밉맵)
const V4 = (window.__v4 = { ready: false, error: null, progress: 0, version: '4.3', tier: MOBILE_TIER ? 'mobile' : 'desktop' });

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
