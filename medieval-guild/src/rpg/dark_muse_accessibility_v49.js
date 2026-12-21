// Dark Muse Engine v1.6.0 — accessibility & mobile UX layer (v49 naming
// per DarkChoco integration spec). Pure deterministic planning/validation:
// touch-target size/spacing on a 390px portrait screen, color-vision
// simulation + WCAG contrast gates, text scaling / wrap guards, reduced-
// motion planning, one-hand reach scoring, and screen-reader label
// contracts. Design principle: simple and clean — few, large, well-spaced
// controls beat dense decoration. No DOM, no Math.random. This layer plans
// and validates; the actual UI executes. Numbers are test hypotheses until
// integrated and verified on a real device.
export const ENGINE_VERSION = '1.6.0';
export const MODULE_ID = 'dark_muse_accessibility';
export const MODULE_VERSION = ENGINE_VERSION;
// DarkChoco integration spec (PR #1 comment 7915776003): pure block,
// deps injected by caller, no direct imports (THREE included).
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const A11Y_SOURCES = Object.freeze([
  'https://www.w3.org/TR/WCAG21/#target-size',
  'https://www.w3.org/TR/WCAG21/#contrast-minimum',
  'https://www.w3.org/TR/WCAG21/#three-flashes-or-below-threshold',
  'https://developer.apple.com/design/human-interface-guidelines/accessibility',
]);
export const LIMITS = Object.freeze({
  targets: 512, palette: 256, pairs: 512, effects: 512, elements: 1024,
  viewportMinPx: 240, viewportMaxPx: 4096,
  touchMinPx: 44, touchGapMinPx: 8, touchComfortPx: 48,
  contrastNormal: 4.5, contrastLarge: 3,
  fontMinPx: 12, fontScaleMin: 0.85, fontScaleMax: 2,
  flashesPerSecondMax: 3,
});
const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,127}$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const finite = v => typeof v === 'number' && Number.isFinite(v);
const round2 = v => Math.round(v * 100) / 100;

function snapshot(value, depth = 0, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'object' || depth > 32 || seen.has(value)) return undefined;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > LIMITS.elements) return undefined;
      const out = [];
      for (let i = 0; i < value.length; i++) {
        const d = Object.getOwnPropertyDescriptor(value, String(i));
        if (!d || !('value' in d)) return undefined; // hole or accessor: reject, never invoke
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
      if (!d || !('value' in d)) return undefined; // throwing getter never runs
      const v = snapshot(d.value, depth + 1, seen);
      if (v === undefined && d.value !== undefined) return undefined;
      out[key] = v;
    }
    return Object.freeze(out);
  } finally { seen.delete(value); }
}
const snap = v => snapshot(v);
const isId = v => typeof v === 'string' && ID_RE.test(v);

function readViewport(vp) {
  if (!vp || typeof vp !== 'object') return null;
  const { width, height } = vp;
  if (!finite(width) || !finite(height)) return null;
  if (width < LIMITS.viewportMinPx || width > LIMITS.viewportMaxPx) return null;
  if (height < LIMITS.viewportMinPx || height > LIMITS.viewportMaxPx) return null;
  return { width, height, portrait: height >= width, is390Portrait: width === 390 && height > width };
}
function readTargets(list) {
  if (!Array.isArray(list) || list.length === 0 || list.length > LIMITS.targets) return null;
  const seen = new Set();
  const out = [];
  for (const t of list) {
    if (!t || typeof t !== 'object' || !isId(t.id) || seen.has(t.id)) return null;
    seen.add(t.id);
    if (![t.x, t.y, t.w, t.h].every(finite)) return null;
    if (t.w <= 0 || t.h <= 0 || t.w > LIMITS.viewportMaxPx || t.h > LIMITS.viewportMaxPx) return null;
    if (t.primary !== undefined && typeof t.primary !== 'boolean') return null;
    out.push({ id: t.id, x: t.x, y: t.y, w: t.w, h: t.h, primary: t.primary === true });
  }
  return out;
}

/* ---------------- touch targets (390px portrait first) ---------------- */
export function checkTouchTargets(input) {
  const s = snap(input);
  if (!s || typeof s !== 'object') return fail('input-shape');
  const vp = readViewport(s.viewport);
  const targets = readTargets(s.targets);
  if (!vp) return fail('viewport-shape');
  if (!targets) return fail('targets-shape');
  const violations = [];
  for (const t of targets) {
    if (t.w < LIMITS.touchMinPx || t.h < LIMITS.touchMinPx)
      violations.push(Object.freeze({ id: t.id, kind: 'too-small', w: t.w, h: t.h, minPx: LIMITS.touchMinPx }));
    if (t.x < 0 || t.y < 0 || t.x + t.w > vp.width || t.y + t.h > vp.height)
      violations.push(Object.freeze({ id: t.id, kind: 'off-screen' }));
  }
  for (let i = 0; i < targets.length; i++) {
    for (let j = i + 1; j < targets.length; j++) {
      const a = targets[i], b = targets[j];
      const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (overlapX > 0 && overlapY > 0) {
        violations.push(Object.freeze({ id: a.id, other: b.id, kind: 'overlap' }));
        continue;
      }
      const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
      const gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
      const gap = Math.max(gapX, gapY);
      if (gap < LIMITS.touchGapMinPx)
        violations.push(Object.freeze({ id: a.id, other: b.id, kind: 'gap-too-small', gapPx: round2(gap), minPx: LIMITS.touchGapMinPx }));
    }
  }
  return ok({
    pass: violations.length === 0,
    violations: Object.freeze(violations),
    targetCount: targets.length,
    portrait: vp.portrait, is390Portrait: vp.is390Portrait,
    comfortCount: targets.filter(t => t.w >= LIMITS.touchComfortPx && t.h >= LIMITS.touchComfortPx).length,
  });
}

/* ---------------- color vision + contrast ---------------- */
const VISION_MATRICES = Object.freeze({
  protanopia: Object.freeze([0.567, 0.433, 0, 0.558, 0.442, 0, 0, 0.242, 0.758]),
  deuteranopia: Object.freeze([0.625, 0.375, 0, 0.7, 0.3, 0, 0, 0.3, 0.7]),
  tritanopia: Object.freeze([0.95, 0.05, 0, 0, 0.433, 0.567, 0, 0.475, 0.525]),
  achromatopsia: Object.freeze([0.299, 0.587, 0.114, 0.299, 0.587, 0.114, 0.299, 0.587, 0.114]),
});
export const COLOR_VISION_TYPES = Object.freeze(Object.keys(VISION_MATRICES));
const parseHex = hex => {
  if (typeof hex !== 'string' || !HEX_RE.test(hex)) return null;
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
};
const toHex = (r, g, b) => '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
function simulateRgb(rgb, type) {
  const m = VISION_MATRICES[type];
  return {
    r: clamp(m[0] * rgb.r + m[1] * rgb.g + m[2] * rgb.b, 0, 255),
    g: clamp(m[3] * rgb.r + m[4] * rgb.g + m[5] * rgb.b, 0, 255),
    b: clamp(m[6] * rgb.r + m[7] * rgb.g + m[8] * rgb.b, 0, 255),
  };
}
export function simulateColorVision(input) {
  const s = snap(input);
  if (!s || typeof s !== 'object') return fail('input-shape');
  if (!COLOR_VISION_TYPES.includes(s.type)) return fail('vision-type');
  if (!Array.isArray(s.palette) || s.palette.length === 0 || s.palette.length > LIMITS.palette) return fail('palette-shape');
  const seen = new Set();
  const simulated = [];
  for (const entry of s.palette) {
    if (!entry || typeof entry !== 'object' || !isId(entry.id) || seen.has(entry.id)) return fail('palette-shape');
    seen.add(entry.id);
    const rgb = parseHex(entry.hex);
    if (!rgb) return fail('color-shape');
    const sim = simulateRgb(rgb, s.type);
    simulated.push(Object.freeze({ id: entry.id, from: entry.hex.toLowerCase(), to: toHex(sim.r, sim.g, sim.b) }));
  }
  // Pairs that collapse to (nearly) the same simulated color must not carry
  // meaning by color alone — flag them so UI adds icon/text redundancy.
  const collisions = [];
  for (let i = 0; i < simulated.length; i++) {
    for (let j = i + 1; j < simulated.length; j++) {
      if (simulated[i].from === simulated[j].from) continue;
      const a = parseHex(simulated[i].to), b = parseHex(simulated[j].to);
      const dist = Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
      if (dist < 24) collisions.push(Object.freeze({ a: simulated[i].id, b: simulated[j].id, distance: round2(dist) }));
    }
  }
  return ok({ type: s.type, simulated: Object.freeze(simulated), collisions: Object.freeze(collisions), colorAloneSafe: collisions.length === 0 });
}
const luminance = ({ r, g, b }) => {
  const f = c => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrastRatio = (a, b) => {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};
export function checkPaletteContrast(input) {
  const s = snap(input);
  if (!s || typeof s !== 'object') return fail('input-shape');
  if (s.colorVision !== undefined && !COLOR_VISION_TYPES.includes(s.colorVision)) return fail('vision-type');
  if (!Array.isArray(s.pairs) || s.pairs.length === 0 || s.pairs.length > LIMITS.pairs) return fail('pairs-shape');
  const seen = new Set();
  const results = [];
  for (const p of s.pairs) {
    if (!p || typeof p !== 'object' || !isId(p.id) || seen.has(p.id)) return fail('pairs-shape');
    seen.add(p.id);
    const fg = parseHex(p.fg), bg = parseHex(p.bg);
    if (!fg || !bg) return fail('color-shape');
    if (p.largeText !== undefined && typeof p.largeText !== 'boolean') return fail('pairs-shape');
    const required = p.largeText ? LIMITS.contrastLarge : LIMITS.contrastNormal;
    const ratio = contrastRatio(fg, bg);
    const entry = { id: p.id, ratio: round2(ratio), required, pass: ratio >= required };
    if (s.colorVision) {
      const simRatio = contrastRatio(simulateRgb(fg, s.colorVision), simulateRgb(bg, s.colorVision));
      entry.simulatedRatio = round2(simRatio);
      entry.simulatedPass = simRatio >= required;
      entry.pass = entry.pass && entry.simulatedPass;
    }
    results.push(Object.freeze(entry));
  }
  return ok({ pass: results.every(r => r.pass), results: Object.freeze(results), colorVision: s.colorVision ?? null });
}

/* ---------------- text scaling + wrap guard ---------------- */
export function planTextScale(input) {
  const s = snap(input);
  if (!s || typeof s !== 'object') return fail('input-shape');
  const { basePx, scale, containerWidthPx } = s;
  if (!finite(basePx) || basePx < 8 || basePx > 64) return fail('base-shape');
  if (!finite(scale) || scale <= 0 || scale > 4) return fail('scale-shape');
  if (!finite(containerWidthPx) || containerWidthPx < 80 || containerWidthPx > LIMITS.viewportMaxPx) return fail('container-shape');
  if (s.longestWordChars !== undefined && (!Number.isInteger(s.longestWordChars) || s.longestWordChars < 1 || s.longestWordChars > 200)) return fail('word-shape');
  const appliedScale = clamp(scale, LIMITS.fontScaleMin, LIMITS.fontScaleMax);
  const fontPx = Math.max(LIMITS.fontMinPx, round2(basePx * appliedScale));
  const lineHeightPx = round2(fontPx * 1.45);
  // Rough average glyph advance: 0.52em Latin, Korean glyphs are wider but
  // break anywhere, so the wrap risk is long unbreakable Latin/number runs.
  const charsPerLine = Math.max(1, Math.floor(containerWidthPx / (fontPx * 0.52)));
  const longest = s.longestWordChars ?? 0;
  const wrapRisk = longest > charsPerLine;
  return ok({
    fontPx, lineHeightPx, appliedScale: round2(appliedScale),
    scaleClamped: appliedScale !== scale,
    charsPerLine, wrapRisk,
    guard: wrapRisk ? 'break-word' : 'normal',
    minFontApplied: basePx * appliedScale < LIMITS.fontMinPx,
  });
}

/* ---------------- reduced motion + flash safety ---------------- */
const MOTION_KINDS = new Set(['shake', 'parallax', 'flash', 'slide', 'scale', 'fade', 'spin']);
export function planMotionReduction(input) {
  const s = snap(input);
  if (!s || typeof s !== 'object') return fail('input-shape');
  if (typeof s.prefersReducedMotion !== 'boolean') return fail('preference-shape');
  if (!Array.isArray(s.effects) || s.effects.length > LIMITS.effects) return fail('effects-shape');
  const seen = new Set();
  const effects = [];
  for (const e of s.effects) {
    if (!e || typeof e !== 'object' || !isId(e.id) || seen.has(e.id)) return fail('effects-shape');
    seen.add(e.id);
    if (!MOTION_KINDS.has(e.kind)) return fail('effect-kind');
    if (!finite(e.durationMs) || e.durationMs < 0 || e.durationMs > 60000) return fail('effect-shape');
    if (e.flashesPerSecond !== undefined && (!finite(e.flashesPerSecond) || e.flashesPerSecond < 0 || e.flashesPerSecond > 60)) return fail('effect-shape');
    // Optional startMs pins an effect on the shared timeline. Absent means
    // the start is unknown — not "starts at 0" (see combined check below).
    if (e.startMs !== undefined && (!finite(e.startMs) || e.startMs < 0 || e.startMs > 3600000)) return fail('effect-shape');
    effects.push(e);
  }
  // WCAG 2.3.1 (three flashes or below threshold): the limit applies to
  // what the viewer sees, so per-effect rates are not enough — two
  // simultaneous 3/s effects are 6/s on screen. Check the summed rate
  // over the whole overlapping timeline, fail-closed:
  //  - a 'flash' effect with no flashesPerSecond, or a positive rate
  //    with zero duration, cannot be verified -> static replacement;
  //  - an effect with unknown startMs may overlap any other, so its
  //    rate is added to the worst known instant (and if that overloads,
  //    every flashing effect is replaced, since none can be proven to
  //    be the non-overlapping one);
  //  - with all starts known, only effects active during an overloaded
  //    interval are replaced; provably sequential effects stay allowed.
  const EPS = 1e-9;
  const rateOf = e => e.flashesPerSecond ?? 0;
  const unverified = new Set(effects.filter(e =>
    (e.kind === 'flash' && e.flashesPerSecond === undefined)
    || (rateOf(e) > 0 && e.durationMs === 0)).map(e => e.id));
  const flashing = effects.filter(e => rateOf(e) > 0 && e.durationMs > 0);
  const known = flashing.filter(e => e.startMs !== undefined);
  const unknownStart = flashing.filter(e => e.startMs === undefined);
  // Sweep known intervals [startMs, startMs+durationMs); an effect ending
  // exactly when another starts does not overlap it.
  const events = [];
  for (const e of known) {
    events.push({ t: e.startMs, delta: rateOf(e), e, start: true });
    events.push({ t: e.startMs + e.durationMs, delta: -rateOf(e), e, start: false });
  }
  events.sort((a, b) => a.t - b.t || (a.start === b.start ? 0 : a.start ? 1 : -1));
  let current = 0, knownPeak = 0;
  const active = new Set();
  const overloadedKnown = new Set();
  for (let i = 0; i < events.length;) {
    const t = events[i].t;
    // Apply all ends and starts at t before measuring the next segment.
    while (i < events.length && events[i].t === t) {
      const ev = events[i++];
      current += ev.delta;
      if (ev.start) active.add(ev.e); else active.delete(ev.e);
    }
    if (current > knownPeak) knownPeak = current;
    if (current > LIMITS.flashesPerSecondMax + EPS)
      for (const e of active) overloadedKnown.add(e.id);
  }
  const unknownRate = unknownStart.reduce((sum, e) => sum + rateOf(e), 0);
  const combinedMax = knownPeak + unknownRate;
  const combinedOverloaded = combinedMax > LIMITS.flashesPerSecondMax + EPS;
  const combinedOffenders = new Set();
  if (combinedOverloaded) {
    if (unknownStart.length > 0) {
      // Worst case alignment cannot be ruled out for any flashing effect.
      for (const e of flashing) combinedOffenders.add(e.id);
    } else {
      for (const id of overloadedKnown) combinedOffenders.add(id);
    }
  }
  const plan = [];
  const blocked = [];
  for (const e of effects) {
    // More than 3 flashes/second is blocked for everyone, regardless of
    // the reduced-motion preference; static display is the replacement.
    if (rateOf(e) > LIMITS.flashesPerSecondMax) {
      blocked.push(Object.freeze({ id: e.id, kind: e.kind, reason: 'flash-rate', recommendation: 'replace-with-static' }));
      plan.push(Object.freeze({ id: e.id, kind: e.kind, action: 'block', durationMs: 0, replacement: 'static' }));
      continue;
    }
    if (unverified.has(e.id)) {
      blocked.push(Object.freeze({ id: e.id, kind: e.kind, reason: 'flash-timeline-unverified', recommendation: 'replace-with-static' }));
      plan.push(Object.freeze({ id: e.id, kind: e.kind, action: 'replace-with-static', durationMs: 0, replacement: 'static' }));
      continue;
    }
    if (combinedOffenders.has(e.id)) {
      blocked.push(Object.freeze({
        id: e.id, kind: e.kind, reason: 'flash-rate-combined',
        combinedFlashesPerSecond: Math.round(combinedMax * 1000) / 1000,
        recommendation: 'replace-with-static',
      }));
      plan.push(Object.freeze({ id: e.id, kind: e.kind, action: 'replace-with-static', durationMs: 0, replacement: 'static' }));
      continue;
    }
    if (!s.prefersReducedMotion) {
      plan.push(Object.freeze({ id: e.id, kind: e.kind, action: 'keep', durationMs: e.durationMs }));
    } else if (e.kind === 'shake' || e.kind === 'parallax' || e.kind === 'spin' || e.kind === 'flash') {
      plan.push(Object.freeze({ id: e.id, kind: e.kind, action: 'disable', durationMs: 0 }));
    } else if (e.kind === 'slide' || e.kind === 'scale') {
      plan.push(Object.freeze({ id: e.id, kind: e.kind, action: 'replace-with-fade', durationMs: Math.min(e.durationMs, 200) }));
    } else {
      plan.push(Object.freeze({ id: e.id, kind: e.kind, action: 'keep', durationMs: Math.min(e.durationMs, 200) }));
    }
  }
  const flashSafe = blocked.length === 0;
  return ok({
    reducedMotion: s.prefersReducedMotion,
    plan: Object.freeze(plan), blocked: Object.freeze(blocked), flashSafe,
    // Worst simultaneous summed rate; null when a flash rate is unknown
    // and the timeline therefore cannot be verified at all.
    combinedFlashesPerSecondMax: unverified.size > 0 ? null : Math.round(combinedMax * 1000) / 1000,
    flashTimelineVerified: unverified.size === 0,
    recommendation: flashSafe ? null : 'replace-with-static',
  });
}

/* ---------------- one-hand reach ---------------- */
export function scoreOneHandReach(input) {
  const s = snap(input);
  if (!s || typeof s !== 'object') return fail('input-shape');
  const vp = readViewport(s.viewport);
  const targets = readTargets(s.targets);
  if (!vp) return fail('viewport-shape');
  if (!targets) return fail('targets-shape');
  const hand = s.hand ?? 'right';
  if (hand !== 'right' && hand !== 'left') return fail('hand-shape');
  // Thumb pivot near the bottom corner; comfortable arc ~55% of height.
  const pivot = { x: hand === 'right' ? vp.width : 0, y: vp.height };
  const comfortRadius = vp.height * 0.55;
  const hardRadius = vp.height * 0.85;
  let weighted = 0, weightSum = 0;
  const unreachable = [];
  const scored = targets.map(t => {
    const cx = t.x + t.w / 2, cy = t.y + t.h / 2;
    const dist = Math.hypot(cx - pivot.x, cy - pivot.y);
    const score = dist <= comfortRadius ? 100 : dist >= hardRadius ? 0
      : round2(100 * (1 - (dist - comfortRadius) / (hardRadius - comfortRadius)));
    const weight = t.primary ? 3 : 1;
    weighted += score * weight; weightSum += weight;
    if (t.primary && score < 50) unreachable.push(t.id);
    return Object.freeze({ id: t.id, primary: t.primary, distancePx: round2(dist), score });
  });
  return ok({
    hand, score: round2(weighted / weightSum),
    scored: Object.freeze(scored),
    primaryUnreachable: Object.freeze(unreachable),
    pass: unreachable.length === 0,
  });
}

/* ---------------- screen-reader label contract ---------------- */
const INTERACTIVE_ROLES = new Set(['button', 'link', 'tab', 'switch', 'slider', 'textbox', 'checkbox', 'menuitem']);
const KNOWN_ROLES = new Set([...INTERACTIVE_ROLES, 'text', 'image', 'heading', 'list', 'listitem', 'dialog', 'alert', 'progressbar']);
export function checkScreenReaderLabels(input) {
  const s = snap(input);
  if (!s || typeof s !== 'object') return fail('input-shape');
  if (!Array.isArray(s.elements) || s.elements.length === 0 || s.elements.length > LIMITS.elements) return fail('elements-shape');
  const seen = new Set();
  const labelOwners = new Map();
  const violations = [];
  for (const el of s.elements) {
    if (!el || typeof el !== 'object' || !isId(el.id) || seen.has(el.id)) return fail('elements-shape');
    seen.add(el.id);
    if (!KNOWN_ROLES.has(el.role)) return fail('role-shape');
    if (el.label !== undefined && typeof el.label !== 'string') return fail('label-shape');
    if (el.decorative !== undefined && typeof el.decorative !== 'boolean') return fail('elements-shape');
    if (el.focusable !== undefined && typeof el.focusable !== 'boolean') return fail('elements-shape');
    const label = (el.label ?? '').trim();
    if (el.decorative) {
      if (el.focusable) violations.push(Object.freeze({ id: el.id, kind: 'decorative-focusable' }));
      if (label) violations.push(Object.freeze({ id: el.id, kind: 'decorative-labeled' }));
      continue;
    }
    if (INTERACTIVE_ROLES.has(el.role) || el.role === 'image') {
      if (!label) violations.push(Object.freeze({ id: el.id, kind: 'missing-label' }));
      else if (label.length > 80) violations.push(Object.freeze({ id: el.id, kind: 'label-too-long', length: label.length }));
    }
    if (label && INTERACTIVE_ROLES.has(el.role)) {
      if (labelOwners.has(label)) violations.push(Object.freeze({ id: el.id, other: labelOwners.get(label), kind: 'duplicate-label' }));
      else labelOwners.set(label, el.id);
    }
  }
  return ok({ pass: violations.length === 0, violations: Object.freeze(violations), elementCount: s.elements.length });
}

/* ---------------- combined profile + audit ---------------- */
export function planAccessibilityProfile(input) {
  const s = snap(input);
  if (!s || typeof s !== 'object') return fail('input-shape');
  if (s.colorVision !== undefined && s.colorVision !== null && !COLOR_VISION_TYPES.includes(s.colorVision)) return fail('vision-type');
  if (s.fontScale !== undefined && (!finite(s.fontScale) || s.fontScale <= 0 || s.fontScale > 4)) return fail('scale-shape');
  for (const key of ['reducedMotion', 'highContrast', 'largeTargets']) {
    if (s[key] !== undefined && typeof s[key] !== 'boolean') return fail('profile-shape');
  }
  // Simple and clean: one profile resolves to a small token set the UI
  // applies everywhere instead of per-screen special cases.
  return ok({
    tokens: Object.freeze({
      minTouchPx: s.largeTargets ? 56 : LIMITS.touchMinPx,
      touchGapPx: s.largeTargets ? 12 : LIMITS.touchGapMinPx,
      fontScale: round2(clamp(s.fontScale ?? 1, LIMITS.fontScaleMin, LIMITS.fontScaleMax)),
      contrastRequired: s.highContrast ? 7 : LIMITS.contrastNormal,
      colorVision: s.colorVision ?? null,
      colorAloneMeaning: false, // always pair color with icon/text
      reducedMotion: s.reducedMotion === true,
      flashesPerSecondMax: LIMITS.flashesPerSecondMax,
    }),
  });
}
export function auditMobileUx(input) {
  const s = snap(input);
  if (!s || typeof s !== 'object') return fail('input-shape');
  const sections = {};
  let ran = 0, passed = 0;
  const run = (name, fn, arg) => {
    if (arg === undefined) return;
    const r = fn(arg);
    sections[name] = r;
    ran++;
    if (r.ok && r.pass !== false && r.flashSafe !== false) passed++;
  };
  run('touch', checkTouchTargets, s.touch);
  run('contrast', checkPaletteContrast, s.contrast);
  run('motion', planMotionReduction, s.motion);
  run('reach', scoreOneHandReach, s.reach);
  run('labels', checkScreenReaderLabels, s.labels);
  if (ran === 0) return fail('audit-empty');
  return ok({ pass: passed === ran, sectionsRun: ran, sectionsPassed: passed, sections: Object.freeze(sections) });
}
