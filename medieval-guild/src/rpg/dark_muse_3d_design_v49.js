// Dark Muse Engine v1.0.0 — 3D & design layer (v49 naming per DarkChoco integration spec)
// Pure deterministic planning/validation for rendering and visual design:
// color science, PBR materials, lighting rigs, cameras, LOD, instancing,
// texture/atlas budgets, post-processing chains, scene-graph transforms,
// frustum culling, easing, design tokens, and a DarkChoco adapter contract.
// No DOM, no WebGL, no Math.random. This layer plans and validates; the
// actual renderer (DarkChoco engine) executes. Numbers are test hypotheses
// until integrated and verified on a real device.
export const ENGINE_VERSION = '1.0.0';
export const MODULE_ID = 'dark_muse_3d_design';
export const MODULE_VERSION = ENGINE_VERSION;
// DarkChoco integration spec (PR #1 comment 7915776003): pure block,
// deps injected by caller, no direct imports (THREE included).
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const DESIGN_SOURCES = Object.freeze([
  'https://www.w3.org/TR/WCAG21/#contrast-minimum',
  'https://google.github.io/filament/Filament.html',
  'https://learnopengl.com/PBR/Theory',
  'https://en.wikipedia.org/wiki/ACES',
]);
export const LIMITS = Object.freeze({
  nodes: 4096, instances: 65536, textures: 1024, atlasItems: 2048,
  drawCallsMobile: 120, drawCallsDesktop: 400,
  textureBytesMobile: 128 * 1024 * 1024, textureBytesDesktop: 512 * 1024 * 1024,
  trianglesMobile: 1500000, trianglesDesktop: 8000000,
});
const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,127}$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const finite = v => typeof v === 'number' && Number.isFinite(v);
const inRange = (v, lo, hi) => finite(v) && v >= lo && v <= hi;

function snapshot(value, depth = 0, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'object' || depth > 32 || seen.has(value)) return undefined;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > LIMITS.instances) return undefined;
      const out = [];
      for (let i = 0; i < value.length; i++) {
        const d = Object.getOwnPropertyDescriptor(value, String(i));
        if (!d || !('value' in d)) return undefined;
        const v = snapshot(d.value, depth + 1, seen);
        if (v === undefined && d.value !== undefined) return undefined;
        out.push(v);
      }
      return Object.freeze(out);
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return undefined;
    const out = {};
    for (const key of Object.keys(value)) {
      if (BAD_KEYS.has(key)) return undefined;
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) return undefined;
      const v = snapshot(d.value, depth + 1, seen);
      if (v === undefined && d.value !== undefined) return undefined;
      out[key] = v;
    }
    return Object.freeze(out);
  } finally { seen.delete(value); }
}
const snap = v => snapshot(v);

/* ---------------- color science ---------------- */
export function parseHexColor(hex) {
  if (typeof hex !== 'string' || !HEX_RE.test(hex)) return fail('color-shape');
  const n = parseInt(hex.slice(1), 16);
  return ok({ r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 });
}
const toHex = (r, g, b) => '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
export function srgbToLinear(channel) {
  if (!inRange(channel, 0, 1)) return fail('channel-shape');
  return ok({ linear: channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4) });
}
export function relativeLuminance(hex) {
  const c = parseHexColor(hex);
  if (!c.ok) return c;
  const lin = v => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  return ok({ luminance: 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b) });
}
export function contrastRatio(fgHex, bgHex) {
  const a = relativeLuminance(fgHex), b = relativeLuminance(bgHex);
  if (!a.ok || !b.ok) return fail('color-shape');
  const [hi, lo] = a.luminance >= b.luminance ? [a.luminance, b.luminance] : [b.luminance, a.luminance];
  const ratio = (hi + 0.05) / (lo + 0.05);
  return ok({ ratio, aaText: ratio >= 4.5, aaLarge: ratio >= 3, aaaText: ratio >= 7 });
}
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return [h, s, l];
}
function hslToHex(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = t => {
    t = ((t % 1) + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return s === 0 ? toHex(l * 255, l * 255, l * 255) : toHex(f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255);
}
export function planPalette(hex, scheme = 'analogous') {
  const c = parseHexColor(hex);
  if (!c.ok) return c;
  const offsets = { complementary: [0, 180], analogous: [-30, 0, 30], triadic: [0, 120, 240], split: [0, 150, 210], tetradic: [0, 90, 180, 270] }[scheme];
  if (!offsets) return fail('scheme-unknown');
  const [h, s, l] = rgbToHsl(c.r, c.g, c.b);
  const colors = offsets.map(o => hslToHex(h + o, s, l));
  return ok({ scheme, colors: Object.freeze(colors) });
}
export function kelvinToRgb(kelvin) {
  if (!inRange(kelvin, 1000, 12000)) return fail('kelvin-shape');
  const t = kelvin / 100;
  const r = t <= 66 ? 255 : clamp(329.698727446 * Math.pow(t - 60, -0.1332047592), 0, 255);
  const g = t <= 66 ? clamp(99.4708025861 * Math.log(t) - 161.1195681661, 0, 255)
    : clamp(288.1221695283 * Math.pow(t - 60, -0.0755148492), 0, 255);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : clamp(138.5177312231 * Math.log(t - 10) - 305.0447927307, 0, 255);
  return ok({ hex: toHex(r, g, b), r: Math.round(r), g: Math.round(g), b: Math.round(b) });
}

/* ---------------- PBR materials & lighting ---------------- */
export function planMaterial(input) {
  const m = snap(input);
  if (!m || typeof m !== 'object' || Array.isArray(m)) return fail('material-shape');
  if (!HEX_RE.test(m.baseColor || '')) return fail('material-color');
  if (!inRange(m.roughness, 0.03, 1) || !inRange(m.metalness, 0, 1)) return fail('material-pbr-range');
  const emissive = m.emissive ?? 0;
  if (!inRange(emissive, 0, 100)) return fail('material-emissive');
  // Dielectric F0 is ~0.04; metals tint F0 by base color (Filament model).
  const c = parseHexColor(m.baseColor);
  const lin = v => srgbToLinear(v / 255).linear;
  const f0 = [lin(c.r), lin(c.g), lin(c.b)].map(v => 0.04 * (1 - m.metalness) + v * m.metalness);
  const warnings = [];
  if (m.metalness > 0.9 && m.roughness < 0.05) warnings.push('mirror-metal-needs-envmap');
  if (m.metalness > 0 && m.metalness < 1 && m.metalness !== 0.5) warnings.push('partial-metalness-usually-wrong');
  return ok({
    material: Object.freeze({ baseColor: m.baseColor.toLowerCase(), roughness: m.roughness, metalness: m.metalness, emissive }),
    f0: Object.freeze(f0), warnings: Object.freeze(warnings),
  });
}
export function planLightingRig(input) {
  const r = snap(input);
  if (!r || typeof r !== 'object' || Array.isArray(r)) return fail('rig-shape');
  const quality = r.quality ?? 'mobile';
  if (!['mobile', 'desktop'].includes(quality)) return fail('rig-quality');
  const keyKelvin = r.keyKelvin ?? 4500, keyIntensity = r.keyIntensity ?? 3;
  if (!inRange(keyKelvin, 1000, 12000) || !inRange(keyIntensity, 0.1, 20)) return fail('rig-key');
  const shadowMapSize = r.shadowMapSize ?? (quality === 'mobile' ? 1024 : 2048);
  const shadowCap = quality === 'mobile' ? 2048 : 4096;
  if (![512, 1024, 2048, 4096].includes(shadowMapSize) || shadowMapSize > shadowCap) return fail('rig-shadow-budget');
  const shadowCasters = r.shadowCasters ?? 1;
  if (!Number.isSafeInteger(shadowCasters) || shadowCasters < 0 || shadowCasters > (quality === 'mobile' ? 2 : 4)) return fail('rig-shadow-casters');
  // Classic 3-point ratios: fill = key/2, rim = key*1.5 for silhouette pop.
  return ok({
    quality,
    key: Object.freeze({ kelvin: keyKelvin, hex: kelvinToRgb(keyKelvin).hex, intensity: keyIntensity }),
    fill: Object.freeze({ kelvin: Math.min(12000, keyKelvin + 1500), intensity: keyIntensity / 2 }),
    rim: Object.freeze({ kelvin: Math.max(1000, keyKelvin - 1000), intensity: keyIntensity * 1.5 }),
    shadow: Object.freeze({ mapSize: shadowMapSize, casters: shadowCasters, bytes: shadowMapSize * shadowMapSize * 4 * Math.max(1, shadowCasters) }),
  });
}

/* ---------------- camera ---------------- */
export function planCamera(input) {
  const c = snap(input);
  if (!c || typeof c !== 'object' || Array.isArray(c)) return fail('camera-shape');
  const fovY = c.fovY ?? 55, near = c.near ?? 0.1, far = c.far ?? 300;
  const aspect = c.aspect ?? 16 / 9;
  if (!inRange(fovY, 20, 110) || !inRange(near, 0.01, 10) || !inRange(far, near + 1, 5000) || !inRange(aspect, 0.3, 4)) return fail('camera-range');
  // Depth precision guard: far/near ratio beyond ~10000 z-fights on 24-bit depth.
  if (far / near > 10000) return fail('camera-depth-precision', { ratio: far / near });
  const fovX = 2 * Math.atan(Math.tan(fovY * Math.PI / 360) * aspect) * 180 / Math.PI;
  // Portrait phones (aspect<1) need wider vertical FOV to keep horizontal view.
  const portraitFovY = aspect < 1
    ? clamp(2 * Math.atan(Math.tan(fovY * Math.PI / 360) / aspect) * 180 / Math.PI, fovY, 100)
    : fovY;
  return ok({ fovY, fovX, portraitFovY, near, far, aspect, depthRatio: far / near });
}
export function planOrbit(input) {
  const o = snap(input);
  if (!o || typeof o !== 'object' || Array.isArray(o)) return fail('orbit-shape');
  const { yaw = 0, pitch = 0.4, distance = 8 } = o;
  if (!finite(yaw) || !finite(pitch) || !inRange(distance, 1.5, 60)) return fail('orbit-range');
  const clampedPitch = clamp(pitch, -0.15, 1.35); // never under the floor, never top-down flip
  const cp = Math.cos(clampedPitch);
  return ok({
    yaw, pitch: clampedPitch, distance,
    position: Object.freeze([
      distance * cp * Math.sin(yaw),
      distance * Math.sin(clampedPitch),
      distance * cp * Math.cos(yaw),
    ]),
    pitchClamped: clampedPitch !== pitch,
  });
}

/* ---------------- LOD, batching, budgets ---------------- */
export function planLod(input) {
  const l = snap(input);
  if (!l || typeof l !== 'object' || Array.isArray(l)) return fail('lod-shape');
  const quality = l.quality ?? 'mobile';
  if (!['mobile', 'desktop'].includes(quality)) return fail('lod-quality');
  if (!Array.isArray(l.tiers) || l.tiers.length < 1 || l.tiers.length > 8) return fail('lod-tiers');
  let prevDist = -1, prevTris = Infinity;
  for (const t of l.tiers) {
    if (!t || !inRange(t.distance, 0, 2000) || !Number.isSafeInteger(t.triangles) || t.triangles < 0) return fail('lod-tier-shape');
    if (t.distance <= prevDist) return fail('lod-distance-order');
    if (t.triangles > prevTris) return fail('lod-triangles-increase');
    prevDist = t.distance; prevTris = t.triangles;
  }
  const cap = quality === 'mobile' ? LIMITS.trianglesMobile : LIMITS.trianglesDesktop;
  if (l.tiers[0].triangles > cap) return fail('lod-triangle-budget', { cap });
  // Hysteresis band prevents LOD popping when hovering at a boundary.
  const tiers = l.tiers.map((t, i) => Object.freeze({
    distance: t.distance, triangles: t.triangles,
    switchIn: t.distance, switchOut: i === 0 ? 0 : Math.max(0, t.distance * 0.9),
  }));
  return ok({ quality, tiers: Object.freeze(tiers) });
}
export function pickLodTier(plan, distance, currentTier = 0) {
  if (!plan || plan.ok !== true || !Array.isArray(plan.tiers) || !inRange(distance, 0, 5000)
    || !Number.isSafeInteger(currentTier) || currentTier < 0 || currentTier >= plan.tiers.length) return fail('lod-pick-shape');
  let tier = plan.tiers.length - 1;
  for (let i = 0; i < plan.tiers.length; i++) {
    const limit = i < currentTier ? plan.tiers[i + 1]?.switchOut ?? plan.tiers[i].distance : plan.tiers[i + 1]?.switchIn ?? Infinity;
    if (distance < limit) { tier = i; break; }
  }
  return ok({ tier, triangles: plan.tiers[tier].triangles });
}
export function planBatching(input) {
  const items = snap(input);
  if (!Array.isArray(items) || items.length < 1 || items.length > LIMITS.instances) return fail('batch-shape');
  const groups = new Map();
  for (const it of items) {
    if (!it || !ID_RE.test(it.geometryId || '') || !ID_RE.test(it.materialId || '')
      || !Number.isSafeInteger(it.count) || it.count < 1) return fail('batch-item-shape');
    const key = `${it.geometryId}|${it.materialId}`;
    const g = groups.get(key) || { geometryId: it.geometryId, materialId: it.materialId, instances: 0 };
    g.instances += it.count;
    if (g.instances > LIMITS.instances) return fail('batch-instance-cap');
    groups.set(key, g);
  }
  const batches = [...groups.values()].sort((a, b) => b.instances - a.instances)
    .map(g => Object.freeze({ ...g, instanced: g.instances > 1 }));
  const totalInstances = batches.reduce((s, b) => s + b.instances, 0);
  return ok({
    batches: Object.freeze(batches), drawCalls: batches.length,
    naiveDrawCalls: totalInstances, savedDrawCalls: totalInstances - batches.length,
    withinMobileBudget: batches.length <= LIMITS.drawCallsMobile,
    withinDesktopBudget: batches.length <= LIMITS.drawCallsDesktop,
  });
}

/* ---------------- textures & atlas ---------------- */
/* Block-compressed formats allocate whole blocks: a 5x5 ASTC 8x8 texture
   still costs one 16B block, and every mip level costs at least one block.
   Uncompressed formats are 1x1 blocks, so the same formula covers them. */
const FORMAT_BLOCK = Object.freeze({
  rgba8: Object.freeze({ blockWidth: 1, blockHeight: 1, blockBytes: 4 }),
  rgb565: Object.freeze({ blockWidth: 1, blockHeight: 1, blockBytes: 2 }),
  bc7: Object.freeze({ blockWidth: 4, blockHeight: 4, blockBytes: 16 }),
  bc1: Object.freeze({ blockWidth: 4, blockHeight: 4, blockBytes: 8 }),
  astc4x4: Object.freeze({ blockWidth: 4, blockHeight: 4, blockBytes: 16 }),
  astc8x8: Object.freeze({ blockWidth: 8, blockHeight: 8, blockBytes: 16 }),
  etc2: Object.freeze({ blockWidth: 4, blockHeight: 4, blockBytes: 16 }),
});
export function planTexture(input) {
  const t = snap(input);
  if (!t || typeof t !== 'object' || Array.isArray(t)) return fail('texture-shape');
  const { width, height, format = 'astc4x4', mipmaps = true } = t;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height)
    || width < 1 || height < 1 || width > 8192 || height > 8192) return fail('texture-size');
  if (!Object.prototype.hasOwnProperty.call(FORMAT_BLOCK, format)) return fail('texture-format');
  const pot = n => (n & (n - 1)) === 0;
  const { blockWidth, blockHeight, blockBytes } = FORMAT_BLOCK[format];
  const levelBytes = (w, h) => Math.ceil(w / blockWidth) * Math.ceil(h / blockHeight) * blockBytes;
  const levels = mipmaps ? Math.floor(Math.log2(Math.max(width, height))) + 1 : 1;
  let bytes = 0;
  for (let level = 0; level < levels; level++) {
    bytes += levelBytes(Math.max(1, width >> level), Math.max(1, height >> level));
  }
  return ok({
    width, height, format, mipmaps: !!mipmaps, bytes, mipLevels: levels,
    blockWidth, blockHeight, blockBytes, baseBytes: levelBytes(width, height),
    powerOfTwo: pot(width) && pot(height),
  });
}
export function planTextureBudget(input, quality = 'mobile') {
  const list = snap(input);
  if (!Array.isArray(list) || list.length > LIMITS.textures || !['mobile', 'desktop'].includes(quality)) return fail('texture-budget-shape');
  let total = 0;
  for (const t of list) {
    const p = planTexture(t);
    if (!p.ok) return p;
    total += p.bytes;
  }
  const cap = quality === 'mobile' ? LIMITS.textureBytesMobile : LIMITS.textureBytesDesktop;
  return total <= cap ? ok({ quality, totalBytes: total, cap, headroom: cap - total })
    : fail('texture-budget-exceeded', { quality, totalBytes: total, cap });
}
export function planAtlas(input, atlasSize = 2048) {
  const items = snap(input);
  if (!Array.isArray(items) || items.length < 1 || items.length > LIMITS.atlasItems
    || ![512, 1024, 2048, 4096].includes(atlasSize)) return fail('atlas-shape');
  const seen = new Set();
  for (const it of items) {
    if (!it || !ID_RE.test(it.id || '') || seen.has(it.id)
      || !Number.isSafeInteger(it.width) || !Number.isSafeInteger(it.height)
      || it.width < 1 || it.height < 1 || it.width > atlasSize || it.height > atlasSize) return fail('atlas-item-shape');
    seen.add(it.id);
  }
  // Deterministic shelf packing: tallest first, id tiebreak, 2px padding (bleed guard).
  const sorted = [...items].sort((a, b) => b.height - a.height || (a.id < b.id ? -1 : 1));
  const pad = 2, placed = [];
  let x = 0, y = 0, shelfH = 0;
  for (const it of sorted) {
    if (x + it.width > atlasSize) { x = 0; y += shelfH + pad; shelfH = 0; }
    if (y + it.height > atlasSize) return fail('atlas-overflow', { placed: placed.length });
    placed.push(Object.freeze({ id: it.id, x, y, width: it.width, height: it.height,
      u0: x / atlasSize, v0: y / atlasSize, u1: (x + it.width) / atlasSize, v1: (y + it.height) / atlasSize }));
    x += it.width + pad; shelfH = Math.max(shelfH, it.height);
  }
  const used = items.reduce((s, i) => s + i.width * i.height, 0);
  return ok({ atlasSize, placed: Object.freeze(placed), occupancy: used / (atlasSize * atlasSize) });
}

/* ---------------- post-processing & tonemapping ---------------- */
const POST_ORDER = Object.freeze({ ssao: 10, bloom: 20, dof: 30, motionBlur: 40, tonemap: 50, fxaa: 60, vignette: 70, grain: 80 });
const POST_COST = Object.freeze({ ssao: 3, bloom: 2, dof: 3, motionBlur: 2, tonemap: 1, fxaa: 1, vignette: 0.2, grain: 0.2 });
export function planPostChain(input, quality = 'mobile') {
  const chain = snap(input);
  if (!Array.isArray(chain) || chain.length > 8 || !['mobile', 'desktop'].includes(quality)) return fail('post-shape');
  const seen = new Set(); let cost = 0;
  for (const step of chain) {
    if (typeof step !== 'string' || !(step in POST_ORDER) || seen.has(step)) return fail('post-step-shape');
    seen.add(step); cost += POST_COST[step];
  }
  const ordered = [...chain].sort((a, b) => POST_ORDER[a] - POST_ORDER[b]);
  const budget = quality === 'mobile' ? 6 : 12;
  if (cost > budget) return fail('post-budget-exceeded', { cost, budget, ordered: Object.freeze(ordered) });
  if (seen.has('fxaa') && seen.has('tonemap') && ordered.indexOf('fxaa') < ordered.indexOf('tonemap')) return fail('post-order');
  return ok({ quality, ordered: Object.freeze(ordered), cost, budget });
}
export function acesTonemap(x) {
  if (!inRange(x, 0, 1000)) return fail('tonemap-shape');
  // Narkowicz ACES fitted curve.
  const y = clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0, 1);
  return ok({ input: x, output: y });
}
export function planExposure(input) {
  const e = snap(input);
  if (!e || typeof e !== 'object' || Array.isArray(e)) return fail('exposure-shape');
  const ev = e.ev ?? 0;
  if (!inRange(ev, -6, 6)) return fail('exposure-range');
  return ok({ ev, multiplier: Math.pow(2, ev) });
}

/* ---------------- scene graph & culling ---------------- */
const matIdentity = () => [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
function matMul(a, b) { // row-major 4x4
  const out = new Array(16).fill(0);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++)
    for (let k = 0; k < 4; k++) out[r * 4 + c] += a[r * 4 + k] * b[k * 4 + c];
  return out;
}
function matTRS(p, rotY, s) {
  const c = Math.cos(rotY), sn = Math.sin(rotY);
  return [
    c * s[0], 0, sn * s[2], p[0],
    0, s[1], 0, p[1],
    -sn * s[0], 0, c * s[2], p[2],
    0, 0, 0, 1,
  ];
}
export function planSceneGraph(input) {
  const nodes = snap(input);
  if (!Array.isArray(nodes) || nodes.length < 1 || nodes.length > LIMITS.nodes) return fail('scene-shape');
  const byId = new Map();
  for (const n of nodes) {
    if (!n || !ID_RE.test(n.id || '') || byId.has(n.id)) return fail('scene-node-shape');
    const p = n.position ?? [0, 0, 0], s = n.scale ?? [1, 1, 1], rotY = n.rotationY ?? 0;
    if (!Array.isArray(p) || p.length !== 3 || !p.every(v => inRange(v, -10000, 10000))) return fail('scene-position');
    if (!Array.isArray(s) || s.length !== 3 || !s.every(v => inRange(v, 0.001, 1000))) return fail('scene-scale');
    if (!finite(rotY)) return fail('scene-rotation');
    if (n.parent !== undefined && n.parent !== null && !ID_RE.test(n.parent)) return fail('scene-parent-shape');
    byId.set(n.id, { id: n.id, parent: n.parent ?? null, p, s, rotY });
  }
  const world = new Map(), visiting = new Set();
  const resolve = id => {
    if (world.has(id)) return world.get(id);
    if (visiting.has(id)) return null; // cycle
    const n = byId.get(id);
    if (!n) return null;
    visiting.add(id);
    let parentMat = matIdentity();
    if (n.parent !== null) {
      if (!byId.has(n.parent)) { visiting.delete(id); return null; }
      parentMat = resolve(n.parent);
      if (!parentMat) { visiting.delete(id); return null; }
    }
    visiting.delete(id);
    const m = matMul(parentMat, matTRS(n.p, n.rotY, n.s));
    world.set(id, m);
    return m;
  };
  const out = [];
  for (const id of byId.keys()) {
    const m = resolve(id);
    if (!m) return fail('scene-cycle-or-orphan', { nodeId: id });
    out.push(Object.freeze({ id, worldPosition: Object.freeze([m[3], m[7], m[11]]), matrix: Object.freeze(m) }));
  }
  return ok({ nodes: Object.freeze(out) });
}
export function planFrustumCull(viewProj, aabb) {
  const vp = snap(viewProj), box = snap(aabb);
  if (!Array.isArray(vp) || vp.length !== 16 || !vp.every(finite)) return fail('frustum-matrix');
  if (!box || !Array.isArray(box.min) || !Array.isArray(box.max) || box.min.length !== 3 || box.max.length !== 3
    || !box.min.every(finite) || !box.max.every(finite)
    || box.min.some((v, i) => v > box.max[i])) return fail('frustum-aabb');
  // Gribb–Hartmann plane extraction, row-major VP.
  const row = i => vp.slice(i * 4, i * 4 + 4);
  const planes = [];
  for (const [sign, axis] of [[1, 0], [-1, 0], [1, 1], [-1, 1], [1, 2], [-1, 2]]) {
    const r3 = row(3), ra = row(axis);
    const p = r3.map((v, i) => v + sign * ra[i]);
    const len = Math.hypot(p[0], p[1], p[2]);
    if (len === 0) return fail('frustum-degenerate');
    planes.push(p.map(v => v / len));
  }
  for (const [a, b, c, d] of planes) {
    // Positive vertex: farthest corner along plane normal.
    const px = a >= 0 ? box.max[0] : box.min[0];
    const py = b >= 0 ? box.max[1] : box.min[1];
    const pz = c >= 0 ? box.max[2] : box.min[2];
    if (a * px + b * py + c * pz + d < 0) return ok({ visible: false });
  }
  return ok({ visible: true });
}

/* ---------------- motion design & tokens ---------------- */
export function cubicBezierEase(x1, y1, x2, y2, t) {
  if (![x1, x2].every(v => inRange(v, 0, 1)) || ![y1, y2].every(v => inRange(v, -2, 2)) || !inRange(t, 0, 1)) return fail('bezier-shape');
  const curve = (a, b, u) => 3 * (1 - u) ** 2 * u * a + 3 * (1 - u) * u ** 2 * b + u ** 3;
  let lo = 0, hi = 1, u = t;
  for (let i = 0; i < 40; i++) {
    u = (lo + hi) / 2;
    if (curve(x1, x2, u) < t) lo = u; else hi = u;
  }
  return ok({ t, eased: curve(y1, y2, u) });
}
export const EASINGS = Object.freeze({
  linear: Object.freeze([0, 0, 1, 1]),
  easeOut: Object.freeze([0, 0, 0.58, 1]),
  easeInOut: Object.freeze([0.42, 0, 0.58, 1]),
  snappy: Object.freeze([0.2, 0.9, 0.25, 1]),
});
export function planDesignTokens(input) {
  const t = snap(input);
  if (!t || typeof t !== 'object' || Array.isArray(t)) return fail('tokens-shape');
  const base = t.baseSpacing ?? 4, ratio = t.typeRatio ?? 1.25;
  if (!inRange(base, 2, 16) || !inRange(ratio, 1.05, 2)) return fail('tokens-range');
  if (!HEX_RE.test(t.textColor || '') || !HEX_RE.test(t.backgroundColor || '')) return fail('tokens-color');
  const contrast = contrastRatio(t.textColor, t.backgroundColor);
  if (!contrast.aaText) return fail('tokens-contrast', { ratio: contrast.ratio });
  const spacing = [0, 1, 2, 3, 4, 6, 8, 12].map(n => n * base);
  const typeScale = [0, 1, 2, 3, 4].map(n => Math.round(16 * Math.pow(ratio, n) * 100) / 100);
  return ok({
    spacing: Object.freeze(spacing), typeScale: Object.freeze(typeScale),
    contrastRatio: contrast.ratio,
    cssVariables: Object.freeze({
      '--dm-text': t.textColor.toLowerCase(), '--dm-bg': t.backgroundColor.toLowerCase(),
      '--dm-space-1': `${spacing[1]}px`, '--dm-space-2': `${spacing[2]}px`,
      '--dm-font-body': `${typeScale[0]}px`, '--dm-font-title': `${typeScale[3]}px`,
    }),
  });
}
export function planSilhouette(input) {
  const s = snap(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('silhouette-shape');
  if (!HEX_RE.test(s.subjectColor || '') || !HEX_RE.test(s.backgroundColor || '')) return fail('silhouette-color');
  const contrast = contrastRatio(s.subjectColor, s.backgroundColor);
  // Readability target 3:1 against background; rim light fills the gap.
  const rimIntensity = contrast.ratio >= 3 ? 0.5 : clamp(0.5 + (3 - contrast.ratio) * 1.5, 0.5, 5);
  return ok({ contrastRatio: contrast.ratio, readable: contrast.ratio >= 3, recommendedRimIntensity: rimIntensity });
}

/* ---------------- DarkChoco adapter contract ---------------- */
export const ADAPTER_CAPABILITIES = Object.freeze([
  'pbr-material', 'shadow-map', 'instancing', 'lod', 'post-chain', 'frustum-cull', 'atlas', 'tonemap-aces',
]);
export function planDarkChocoAdapter(input) {
  const a = snap(input);
  if (!a || typeof a !== 'object' || Array.isArray(a)) return fail('adapter-shape');
  if (typeof a.engineVersion !== 'string' || !/^4\.\d+\.\d+$/.test(a.engineVersion)) return fail('adapter-version');
  if (!Array.isArray(a.capabilities) || a.capabilities.length > 64
    || !a.capabilities.every(c => typeof c === 'string')) return fail('adapter-capabilities');
  const have = new Set(a.capabilities);
  const missing = ADAPTER_CAPABILITIES.filter(c => !have.has(c));
  if (missing.length) return fail('adapter-missing-capabilities', { missing: Object.freeze(missing) });
  const quality = a.quality ?? 'mobile';
  if (!['mobile-lite', 'mobile', 'desktop'].includes(quality)) return fail('adapter-quality');
  return ok({
    engineVersion: a.engineVersion, quality,
    budgets: Object.freeze({
      drawCalls: quality === 'desktop' ? LIMITS.drawCallsDesktop : LIMITS.drawCallsMobile,
      textureBytes: quality === 'mobile-lite' ? 96 * 1024 * 1024
        : quality === 'mobile' ? LIMITS.textureBytesMobile : LIMITS.textureBytesDesktop,
      triangles: quality === 'desktop' ? LIMITS.trianglesDesktop : LIMITS.trianglesMobile,
    }),
    note: 'plan-only; DarkChoco executes rendering, real-device verification separate',
  });
}

/* -------- DarkChoco v4.9 subsystem support (PR #1 7916295322) -------- */
// Catalog of CHOCO's open DarkChoco v4.9 PRs (source list shared 2026-12-21).
// Files live on each branch at medieval-guild/src/dungeon/darkchoco_*_v49.js.
// This layer does not import them (import 0 spec); it plans budgets,
// scheduling, and lifecycle audits around them. CHOCO's v4.9.12 bridge is
// theirs — this is the DarkMuse-side support layer, no overlap.
export const DARKCHOCO_SUBSYSTEMS = Object.freeze([
  { pr: 365, branch: 'choco/v49-terrain-lights-cloth', version: '4.9.0', topics: ['terrain-splat', 'point-light-pool', 'skinned-cloth'] },
  { pr: 364, branch: 'choco/v49-foam-magiccircle-footik', version: '4.9.0', topics: ['foam', 'magic-circle', 'foot-ik'] },
  { pr: 375, branch: 'choco/v49-destructible-ripples-sweep', version: '4.9.0', topics: ['destructible', 'ripples', 'rain', 'lightning', 'sweep'] },
  { pr: 368, branch: 'choco/v49-fogofwar-decals-rvo', version: '4.9.0', topics: ['fog-of-war', 'decals', 'orca'] },
  { pr: 376, branch: 'choco/v49-enchant-ao-cinematic', version: '4.9.0', topics: ['enchant', 'ao', 'cinematic'] },
  { pr: 377, branch: 'choco/v49-mobile-lite-engine', version: '4.9.0', topics: ['vram-cap', 'dpr-scaler', 'lod-3tier'] },
  { pr: 378, branch: 'choco/v49-pipeline-ual-lite', version: '4.9.0', topics: ['pipeline-core', 'ual-atlas'] },
  { pr: 392, branch: 'choco/v49-triplanar-reflection-skills', version: '4.9.5', topics: ['triplanar', 'reflection', 'skills'] },
  { pr: 403, branch: 'choco/v49-cloud-wetness-telegraph', version: '4.9.6', topics: ['cloud', 'wetness', 'telegraph'] },
  { pr: 417, branch: 'choco/v49-trails-shield-plume', version: '4.9.7', topics: ['trails', 'shield', 'plume'] },
  { pr: 419, branch: 'choco/v49-lava-aniso-shockwave', version: '4.9.8', topics: ['lava', 'anisotropy', 'shockwave'] },
  { pr: 422, branch: 'choco/v49-painterly-bevel-fxaa', version: '4.9.9', topics: ['painterly', 'bevel', 'fxaa'] },
  { pr: 423, branch: 'choco/v49-surface-shadow-lod', version: '4.9.10', topics: ['surface', 'shadow', 'lod'] },
  { pr: 460, branch: 'choco/v49-locomotion-puddle-haze', version: '4.9.11', topics: ['locomotion', 'puddle', 'haze'] },
].map(e => Object.freeze({ ...e, topics: Object.freeze(e.topics) })));
export const VRAM_CAPS = Object.freeze({
  'mobile-lite': 96 * 1024 * 1024,   // #377 lite cap
  mobile: 128 * 1024 * 1024,         // #377 standard cap
  desktop: 512 * 1024 * 1024,
});
export function planVramBudget(input, tier = 'mobile') {
  const items = snap(input);
  if (!Array.isArray(items) || items.length > LIMITS.textures || !(tier in VRAM_CAPS)) return fail('vram-shape');
  const byCategory = {}; let total = 0;
  for (const it of items) {
    if (!it || !ID_RE.test(it.id || '') || !ID_RE.test(it.category || '')
      || !Number.isSafeInteger(it.bytes) || it.bytes < 0 || it.bytes > VRAM_CAPS.desktop) return fail('vram-item-shape');
    byCategory[it.category] = (byCategory[it.category] || 0) + it.bytes;
    total += it.bytes;
  }
  const cap = VRAM_CAPS[tier];
  const largest = Object.entries(byCategory).sort((a, b) => b[1] - a[1])[0] || null;
  const result = { tier, totalBytes: total, cap, headroom: cap - total,
    byCategory: Object.freeze(byCategory),
    largestCategory: largest ? Object.freeze({ category: largest[0], bytes: largest[1] }) : null };
  return total <= cap ? ok(result) : fail('vram-cap-exceeded', result);
}
export function planDprScaler(input) {
  const d = snap(input);
  if (!d || typeof d !== 'object' || Array.isArray(d)) return fail('dpr-shape');
  const { fps, targetFps = 60, currentDpr, minDpr = 1, maxDpr = 3 } = d;
  if (!inRange(fps, 1, 240) || !inRange(targetFps, 24, 120)
    || !inRange(currentDpr, 0.5, 4) || !inRange(minDpr, 0.5, 2) || !inRange(maxDpr, minDpr, 4)) return fail('dpr-range');
  // Deadband ±10% prevents oscillation; steps of 0.25 like #377's scaler.
  let next = currentDpr, action = 'hold';
  if (fps < targetFps * 0.9) { next = Math.max(minDpr, currentDpr - 0.25); action = next < currentDpr ? 'down' : 'hold-min'; }
  else if (fps > targetFps * 1.1 && currentDpr < maxDpr) { next = Math.min(maxDpr, currentDpr + 0.25); action = 'up'; }
  return ok({ action, currentDpr, nextDpr: next, pixelRatioScale: (next / currentDpr) ** 2 });
}
export function planPipelineSchedule(input, frameBudgetMs = 16.7) {
  const stages = snap(input);
  if (!Array.isArray(stages) || stages.length < 1 || stages.length > 64 || !inRange(frameBudgetMs, 4, 100)) return fail('pipeline-shape');
  const byId = new Map();
  for (const s of stages) {
    if (!s || !ID_RE.test(s.id || '') || byId.has(s.id) || !inRange(s.costMs, 0, 100)
      || !Array.isArray(s.deps) || s.deps.length > 32 || !s.deps.every(x => ID_RE.test(x))) return fail('pipeline-stage-shape');
    byId.set(s.id, s);
  }
  for (const s of stages) for (const dep of s.deps) if (!byId.has(dep)) return fail('pipeline-dep-missing', { stage: s.id, dep });
  // Topological waves: stages in one wave may run in parallel.
  const done = new Set(), waves = [], crit = new Map();
  while (done.size < stages.length) {
    const wave = stages.filter(s => !done.has(s.id) && s.deps.every(dep => done.has(dep)));
    if (!wave.length) return fail('pipeline-cycle');
    for (const s of wave) {
      crit.set(s.id, s.costMs + Math.max(0, ...s.deps.map(dep => crit.get(dep) || 0)));
      done.add(s.id);
    }
    waves.push(Object.freeze(wave.map(s => s.id)));
  }
  const totalMs = stages.reduce((sum, s) => sum + s.costMs, 0);
  const criticalPathMs = Math.max(...crit.values());
  return ok({ waves: Object.freeze(waves), totalMs, criticalPathMs,
    frameBudgetMs, withinBudget: criticalPathMs <= frameBudgetMs });
}
export function planDisposeAudit(input) {
  const events = snap(input);
  if (!Array.isArray(events) || events.length > LIMITS.instances) return fail('dispose-shape');
  const live = new Set(), disposed = new Set();
  let doubleDispose = 0;
  for (const e of events) {
    if (!e || !ID_RE.test(e.id || '') || !['acquire', 'dispose', 'use'].includes(e.type)) return fail('dispose-event-shape');
    if (e.type === 'acquire') {
      if (live.has(e.id)) return fail('dispose-double-acquire', { id: e.id });
      live.add(e.id); disposed.delete(e.id);
    } else if (e.type === 'dispose') {
      if (live.has(e.id)) { live.delete(e.id); disposed.add(e.id); }
      else if (disposed.has(e.id)) doubleDispose++; // idempotent dispose: safe, counted
      else return fail('dispose-unknown', { id: e.id });
    } else if (!live.has(e.id)) return fail('use-after-dispose', { id: e.id });
  }
  const leaks = [...live].sort();
  return leaks.length
    ? fail('dispose-leak', { leaks: Object.freeze(leaks), doubleDispose })
    : ok({ leaks: Object.freeze([]), doubleDispose, leakFree: true });
}
export function planLifecycleContract(input) {
  const m = snap(input);
  if (!m || typeof m !== 'object' || Array.isArray(m)) return fail('lifecycle-shape');
  if (!ID_RE.test(m.id || '') || typeof m.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(m.version)) return fail('lifecycle-meta');
  if (m.kind === 'pure') return ok({ id: m.id, kind: 'pure', requirements: Object.freeze(['input-to-return', 'no-side-effects']) });
  if (m.kind !== 'lifecycle') return fail('lifecycle-kind');
  const missing = ['init', 'update', 'dispose'].filter(k => m[k] !== true);
  if (missing.length) return fail('lifecycle-missing', { missing: Object.freeze(missing) });
  if (m.disposeIdempotent !== true) return fail('lifecycle-dispose-not-idempotent');
  return ok({ id: m.id, kind: 'lifecycle', requirements: Object.freeze(['init(ctx)', 'update(dt,state)', 'dispose() idempotent']) });
}
