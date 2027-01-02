// Multi-View Color harmonization (pure JS, no dependencies).
// Host supplies RGBA pixel buffers; PNG decode/encode is the host's job
// (the Python CLI in this folder handles PNG files directly).
// Two classes: porcelain body / metal trim, separated in CIELAB.

const MAX_PIXELS = 16777216;
export const VIEW_DIRS = { front: [0, 0, 1], side: [1, 0, 0], back: [0, 0, -1] };

function assertPlainObject(v, name) {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new TypeError(`${name} must be a plain object`);
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) throw new TypeError(`${name} must be a plain object`);
  for (const k of Object.keys(v)) {
    if (k === "__proto__" || k === "constructor" || k === "prototype") throw new TypeError(`forbidden key ${k}`);
    const d = Object.getOwnPropertyDescriptor(v, k);
    if (d && (d.get || d.set)) throw new TypeError(`${name}.${k} must be a data property`);
  }
}
function finite(v, name) {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`${name} must be finite`);
  return v;
}

const srgbToLinear = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const linearToSrgb = (c) => {
  c = Math.min(1, Math.max(0, c));
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, v)) * 255);
};

export function rgbToLab(r, g, b) {
  const R = srgbToLinear(r), G = srgbToLinear(g), B = srgbToLinear(b);
  const X = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const Y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const Z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(X), fy = f(Y), fz = f(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
export function labToRgb(L, a, b) {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const inv = (t) => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787);
  const X = inv(fx) * 0.95047, Y = inv(fy), Z = inv(fz) * 1.08883;
  return [
    linearToSrgb(X * 3.2406 + Y * -1.5372 + Z * -0.4986),
    linearToSrgb(X * -0.9689 + Y * 1.8758 + Z * 0.0415),
    linearToSrgb(X * 0.0557 + Y * -0.2040 + Z * 1.0570),
  ];
}
export function deltaE2000(l1, l2) {
  const [L1, a1, b1] = l1, [L2, a2, b2] = l2;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cb = (C1 + C2) / 2;
  const G = Cb ? 0.5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7))) : 0;
  const ap1 = a1 * (1 + G), ap2 = a2 * (1 + G);
  const Cp1 = Math.hypot(ap1, b1), Cp2 = Math.hypot(ap2, b2);
  const hp = (ap, b) => {
    if (ap === 0 && b === 0) return 0;
    const h = (Math.atan2(b, ap) * 180) / Math.PI;
    return h < 0 ? h + 360 : h;
  };
  const hp1 = hp(ap1, b1), hp2 = hp(ap2, b2);
  const dLp = L2 - L1, dCp = Cp2 - Cp1;
  let dhp = 0;
  if (Cp1 * Cp2 !== 0) {
    if (Math.abs(hp2 - hp1) <= 180) dhp = hp2 - hp1;
    else if (hp2 - hp1 > 180) dhp = hp2 - hp1 - 360;
    else dhp = hp2 - hp1 + 360;
  }
  const dHp = 2 * Math.sqrt(Cp1 * Cp2) * Math.sin((dhp * Math.PI) / 360);
  const Lbp = (L1 + L2) / 2, Cbp = (Cp1 + Cp2) / 2;
  let hbp;
  if (Cp1 * Cp2 === 0) hbp = hp1 + hp2;
  else if (Math.abs(hp1 - hp2) <= 180) hbp = (hp1 + hp2) / 2;
  else if (hp1 + hp2 < 360) hbp = (hp1 + hp2 + 360) / 2;
  else hbp = (hp1 + hp2 - 360) / 2;
  const rad = (d) => (d * Math.PI) / 180;
  const T = 1 - 0.17 * Math.cos(rad(hbp - 30)) + 0.24 * Math.cos(rad(2 * hbp))
    + 0.32 * Math.cos(rad(3 * hbp + 6)) - 0.20 * Math.cos(rad(4 * hbp - 63));
  const dt = 30 * Math.exp(-(((hbp - 275) / 25) ** 2));
  const Rc = Cbp ? 2 * Math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7)) : 0;
  const Sl = 1 + (0.015 * (Lbp - 50) ** 2) / Math.sqrt(20 + (Lbp - 50) ** 2);
  const Sc = 1 + 0.045 * Cbp, Sh = 1 + 0.015 * Cbp * T;
  const Rt = -Math.sin(rad(2 * dt)) * Rc;
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh));
}

function sampleLabs(img, cap = 20000) {
  const n = img.width * img.height, step = Math.max(1, Math.floor(n / cap)), labs = [];
  for (let i = 0; i < n; i += step) {
    if (img.data[i * 4 + 3] < 8) continue;
    labs.push(rgbToLab(img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]));
  }
  return labs;
}
export function twoClassCenters(labs) {
  if (!labs.length) throw new Error("no opaque pixels");
  const score = (c) => c[0] - 2 * Math.hypot(c[1], c[2]);
  let centers = [
    labs.reduce((m, x) => (score(x) > score(m) ? x : m)),
    labs.reduce((m, x) => (Math.hypot(x[1], x[2]) - 0.3 * x[0] > Math.hypot(m[1], m[2]) - 0.3 * m[0] ? x : m)),
  ];
  for (let iter = 0; iter < 30; iter++) {
    const groups = [[], []];
    for (const lab of labs) {
      const d = centers.map((c) => lab.reduce((s, v, i) => s + (v - c[i]) ** 2, 0));
      groups[d[0] <= d[1] ? 0 : 1].push(lab);
    }
    const next = groups.map((g, gi) => (g.length
      ? [0, 1, 2].map((i) => g.reduce((s, x) => s + x[i], 0) / g.length)
      : centers[gi]));
    if (JSON.stringify(next) === JSON.stringify(centers)) break;
    centers = next;
  }
  if (score(centers[0]) < score(centers[1])) centers.reverse();
  return centers; // [porcelain, metal]
}
const classOf = (lab, centers) => {
  const d = centers.map((c) => lab.reduce((s, v, i) => s + (v - c[i]) ** 2, 0));
  return d[0] <= d[1] ? 0 : 1;
};
const median = (vals) => {
  const s = [...vals].sort((a, b) => a - b), n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};
const labMedian = (labs) => [0, 1, 2].map((i) => median(labs.map((x) => x[i])));

export function angleWeights(bake, width, height, kind = "normal") {
  if (!bake) return null;
  if (bake.width !== width || bake.height !== height) throw new Error("bake must match basecolor size");
  const out = [];
  for (let i = 0; i < width * height; i++) {
    const [r, g, b] = [bake.data[i * 4], bake.data[i * 4 + 1], bake.data[i * 4 + 2]];
    if (kind === "bucket") {
      const idx = r < 64 ? 0 : r < 192 ? 1 : 2;
      out.push([0, 1, 2].map((j) => (j === idx ? 1 : 0.05)));
      continue;
    }
    if (kind !== "normal" && kind !== "position") throw new Error(`unknown bake kind ${kind}`);
    let vec = [r / 127.5 - 1, g / 127.5 - 1, b / 127.5 - 1];
    const norm = Math.hypot(...vec) || 1;
    vec = vec.map((x) => x / norm);
    out.push(["front", "side", "back"].map((name) => {
      const d = VIEW_DIRS[name];
      const dot = vec.reduce((s, v, j) => s + v * d[j], 0);
      return Math.max(0, dot) ** 2 + 0.02;
    }));
  }
  return out;
}

function checkImage(img, name) {
  assertPlainObject(img, name);
  const { width, height, data } = img;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0
      || width * height > MAX_PIXELS) throw new Error(`${name} size out of bounds`);
  if (!data || data.length !== width * height * 4) throw new Error(`${name} data size mismatch`);
  return img;
}

// input: {base, views:{front?,side?,back?}, bake?, bakeKind?, strength?, baseWeight?}
// Each image: {width, height, data:Uint8ClampedArray RGBA}
export function harmonize(input) {
  assertPlainObject(input, "input");
  const base = checkImage(input.base, "base");
  assertPlainObject(input.views, "views");
  const names = ["front", "side", "back"].filter((n) => input.views[n]);
  if (!names.length) throw new Error("at least one view required");
  const views = {};
  for (const n of names) views[n] = checkImage(input.views[n], `views.${n}`);
  const strength = input.strength === undefined ? 0.85 : finite(input.strength, "strength");
  const baseWeight = input.baseWeight === undefined ? 0.25 : finite(input.baseWeight, "baseWeight");
  if (strength < 0 || strength > 1 || baseWeight < 0 || baseWeight > 1) {
    throw new Error("strength/baseWeight must be in [0,1]");
  }
  const bake = input.bake ? checkImage(input.bake, "bake") : null;
  const bakeKind = input.bakeKind || "normal";

  const viewLabs = {}, allLabs = sampleLabs(base);
  for (const n of names) { viewLabs[n] = sampleLabs(views[n]); allLabs.push(...viewLabs[n]); }
  const centers = twoClassCenters(allLabs);
  const viewMedians = {}, target = [];
  for (let ci = 0; ci < 2; ci++) {
    const meds = [];
    for (const n of names) {
      const group = viewLabs[n].filter((x) => classOf(x, centers) === ci);
      const med = group.length ? labMedian(group) : centers[ci];
      (viewMedians[n] ||= []).push(med);
      meds.push(med);
    }
    target.push([0, 1, 2].map((i) => meds.reduce((s, m) => s + m[i], 0) / meds.length));
  }
  const texelMode = names.every((n) => views[n].width === base.width && views[n].height === base.height);
  const weights = texelMode ? angleWeights(bake, base.width, base.height, bakeKind) : null;
  const out = new Uint8ClampedArray(base.data);
  const before = [[], []], after = [[], []];
  const nameIndex = { front: 0, side: 1, back: 2 };
  for (let i = 0; i < base.width * base.height; i++) {
    if (base.data[i * 4 + 3] < 8) continue;
    const lab = rgbToLab(base.data[i * 4], base.data[i * 4 + 1], base.data[i * 4 + 2]);
    const ci = classOf(lab, centers);
    let newLab;
    let keepBase = false;
    if (texelMode) {
      const tw = names.map((n) => (weights ? weights[i][nameIndex[n]] : 1));
      const tgt = [0, 0, 0];
      // Only observed (alpha >= 8) views enter the weight sum.
      // A transparent view contributes neither color nor denominator
      // weight; counting it would darken the texel toward black.
      let validWeight = 0;
      names.forEach((n, k) => {
        const vd = views[n].data;
        if (vd[i * 4 + 3] < 8) return;
        validWeight += tw[k];
        const vlab = rgbToLab(vd[i * 4], vd[i * 4 + 1], vd[i * 4 + 2]);
        for (let j = 0; j < 3; j++) tgt[j] += tw[k] * vlab[j];
      });
      if (validWeight > 0) {
        for (let j = 0; j < 3; j++) {
          tgt[j] = (tgt[j] + baseWeight * validWeight * lab[j]) / (validWeight + baseWeight * validWeight);
        }
        newLab = lab.map((v, j) => v + strength * (tgt[j] - v));
      } else {
        // No view observes this texel: keep the base texel as-is.
        keepBase = true;
        newLab = lab;
      }
    } else {
      newLab = lab.map((v, j) => v + strength * (target[ci][j] - centers[ci][j]));
    }
    const [r, g, b] = keepBase
      ? [base.data[i * 4], base.data[i * 4 + 1], base.data[i * 4 + 2]]
      : labToRgb(...newLab);
    out[i * 4] = r; out[i * 4 + 1] = g; out[i * 4 + 2] = b;
    if (i % Math.max(1, Math.floor((base.width * base.height) / 2000)) === 0) {
      before[ci].push(deltaE2000(lab, target[ci]));
      after[ci].push(deltaE2000(rgbToLab(r, g, b), target[ci]));
    }
  }
  const stats = (vals) => ({
    mean: vals.length ? Math.round((vals.reduce((s, x) => s + x, 0) / vals.length) * 10000) / 10000 : null,
    max: vals.length ? Math.round(Math.max(...vals) * 10000) / 10000 : null,
    samples: vals.length,
  });
  const pairwise = {};
  for (let a = 0; a < names.length; a++) for (let b = a + 1; b < names.length; b++) {
    pairwise[`${names[a]}-${names[b]}`] = [0, 1].map((ci) =>
      Math.round(deltaE2000(viewMedians[names[a]][ci], viewMedians[names[b]][ci]) * 10000) / 10000);
  }
  return {
    image: { width: base.width, height: base.height, data: out },
    report: {
      version: "1.0.1", mode: texelMode ? "texel" : "global",
      classes: ["porcelain", "metal"], centersLab: centers, targetLab: target,
      viewMediansLab: viewMedians, viewPairwiseDeltaE00: pairwise,
      baseVsTargetBefore: before.map(stats), baseVsTargetAfter: after.map(stats),
      strength, baseWeight, verified: false, applied: false,
    },
  };
}
