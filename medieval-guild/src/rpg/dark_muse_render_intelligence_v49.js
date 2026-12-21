// Dark Muse Engine v2.4.1 — rendering intelligence layer (v49 naming per
// DarkChoco integration spec). Adaptive quality scaling from frame time,
// VRAM and battery; visibility/occlusion culling plans; shader variant
// budgets; texture streaming priorities; and an ordered shadow/postfx
// degradation ladder. Aligned with DarkChoco v4.9.12+ BLOCK_META /
// BUDGET_META: auditBudgetMeta validates that contract so DarkChoco
// modules declaring budgets can be planned against the same caps
// (mobile-lite 96MB / mobile 128MB VRAM). Pure logic, no DOM, no
// Math.random, import 0: every output is a plan object; applying it to
// a renderer stays with the caller. Merging changes no game behavior.
export const ENGINE_VERSION = '2.4.1';
export const MODULE_ID = 'dark_muse_render_intelligence';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const BUDGET_META = Object.freeze({
  vramMB: 0, drawCalls: 0, triangles: 0, planOnly: true,
});
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const LIMITS = Object.freeze({
  objects: 4096, variants: 512, textures: 1024, elements: 4096,
  vramCapMB: 4096, frameMsMax: 1000, budgetMax: 1000000,
});
export const QUALITY_TIERS = Object.freeze(['minimal', 'low', 'medium', 'high', 'ultra']);
export const VRAM_CAPS_MB = Object.freeze({ mobileLite: 96, mobile: 128, desktop: 1024 });
// Degradation ladder: cheapest visual loss first. Gameplay-critical
// readability (telegraphs, hit feedback) is never in the ladder.
export const DEGRADATION_LADDER = Object.freeze([
  Object.freeze({ step: 'postfx-bloom-half', saves: 'fill', visualLoss: 1 }),
  Object.freeze({ step: 'shadow-map-half', saves: 'vram+fill', visualLoss: 1 }),
  Object.freeze({ step: 'fxaa-off', saves: 'fill', visualLoss: 2 }),
  Object.freeze({ step: 'particle-cap-half', saves: 'cpu+fill', visualLoss: 2 }),
  Object.freeze({ step: 'shadow-cascades-minus-one', saves: 'draw', visualLoss: 3 }),
  Object.freeze({ step: 'reflection-off', saves: 'fill+vram', visualLoss: 3 }),
  Object.freeze({ step: 'dpr-step-down', saves: 'fill', visualLoss: 4 }),
  Object.freeze({ step: 'lod-bias-up', saves: 'triangles', visualLoss: 4 }),
  Object.freeze({ step: 'shadow-off', saves: 'draw+vram', visualLoss: 6 }),
  Object.freeze({ step: 'postfx-off', saves: 'fill', visualLoss: 6 }),
]);

const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_./-]{0,255}$/;
const SEMVER_RE = /^\d+\.\d+\.\d+$/;
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round4 = (v) => Math.round(v * 10000) / 10000;

function snapshot(value, depth = 0, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER ? value : undefined;
  if (typeof value !== 'object' || depth > 32 || seen.has(value)) return undefined;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > LIMITS.elements) return undefined;
      const out = [];
      for (let i = 0; i < value.length; i++) {
        const d = Object.getOwnPropertyDescriptor(value, String(i));
        if (!d || !('value' in d)) return undefined;
        const v = snapshot(d.value, depth + 1, seen);
        if (v === undefined && d.value !== undefined) return undefined;
        out.push(v);
      }
      seen.delete(value);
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
    seen.delete(value);
    return Object.freeze(out);
  } catch { return undefined; }
}
const snapInput = (input) => {
  const s = snapshot(input);
  return s && typeof s === 'object' && !Array.isArray(s) ? s : undefined;
};
const isId = (v) => typeof v === 'string' && ID_RE.test(v) && !BAD_KEYS.has(v);
const isScore = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
const isNonNeg = (v, max) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;

// Validate a DarkChoco-style BLOCK_META + BUDGET_META pair (v4.9.12+
// contract). Raw numeric versions and missing budget fields fail closed
// so the planner never budgets against an undeclared module.
export function auditBudgetMeta(input) {
  const s = snapInput(input);
  if (!s || !s.blockMeta || typeof s.blockMeta !== 'object') return fail('block-meta-shape');
  const b = s.blockMeta;
  if (!isId(b.id)) return fail('block-id');
  if (typeof b.version !== 'string' || !SEMVER_RE.test(b.version)) return fail('block-version');
  if (b.kind !== 'pure' && b.kind !== 'lifecycle') return fail('block-kind');
  if (!Array.isArray(b.deps) || b.deps.some((d) => !isId(d))) return fail('block-deps');
  if (s.budgetMeta === undefined) return ok({ id: b.id, version: b.version, budgetDeclared: false, findings: Object.freeze(['budget-meta-missing']) });
  const m = s.budgetMeta;
  if (!m || typeof m !== 'object' || Array.isArray(m)) return fail('budget-meta-shape');
  for (const k of ['vramMB', 'drawCalls', 'triangles']) {
    if (!isNonNeg(m[k], LIMITS.budgetMax)) return fail(`budget-${k}`);
  }
  const findings = [];
  if (m.vramMB > VRAM_CAPS_MB.mobile) findings.push('vram-over-mobile-cap');
  if (m.drawCalls > 500) findings.push('draw-calls-high');
  return ok({
    id: b.id, version: b.version, budgetDeclared: true,
    vramMB: m.vramMB, drawCalls: m.drawCalls, triangles: m.triangles,
    findings: Object.freeze(findings),
  });
}

// Adaptive quality: pressure from frame p95 vs target, VRAM headroom,
// battery and thermal state. Downgrade is immediate under pressure;
// upgrade requires sustained headroom (stableFrames) to avoid oscillation.
export function planAdaptiveQuality(input) {
  const s = snapInput(input);
  if (!s) return fail('input-shape');
  if (!isNonNeg(s.frameP95Ms, LIMITS.frameMsMax) || s.frameP95Ms === 0) return fail('frame-shape');
  const target = s.targetFrameMs === undefined ? 16.7 : s.targetFrameMs;
  if (!isNonNeg(target, LIMITS.frameMsMax) || target === 0) return fail('target-shape');
  if (!isNonNeg(s.vramUsedMB, LIMITS.vramCapMB)) return fail('vram-shape');
  const cap = s.vramCapMB === undefined ? VRAM_CAPS_MB.mobileLite : s.vramCapMB;
  if (!isNonNeg(cap, LIMITS.vramCapMB) || cap === 0) return fail('vram-cap-shape');
  const battery = s.batteryLevel === undefined ? 1 : s.batteryLevel;
  const thermal = s.thermal === undefined ? 0 : s.thermal;
  if (!isScore(battery) || !isScore(thermal)) return fail('device-shape');
  const current = s.currentTier === undefined ? 'medium' : s.currentTier;
  const curIdx = QUALITY_TIERS.indexOf(current);
  if (curIdx < 0) return fail('tier-shape');
  const stableFrames = s.stableFrames === undefined ? 0 : s.stableFrames;
  if (!Number.isSafeInteger(stableFrames) || stableFrames < 0 || stableFrames > 100000) return fail('stable-shape');

  const framePressure = s.frameP95Ms / target; // >1 over budget
  const vramRatio = s.vramUsedMB / cap;
  let pressure = Math.max(framePressure, vramRatio);
  if (battery < 0.2) pressure = Math.max(pressure, 1.15);
  if (thermal > 0.8) pressure = Math.max(pressure, 1.3);
  else if (thermal > 0.6) pressure = Math.max(pressure, 1.1);

  let nextIdx = curIdx;
  let action = 'hold';
  if (pressure > 1.25) { nextIdx = Math.max(0, curIdx - 2); action = 'downgrade-fast'; }
  else if (pressure > 1.0) { nextIdx = Math.max(0, curIdx - 1); action = 'downgrade'; }
  else if (pressure < 0.7 && stableFrames >= 120 && battery >= 0.2 && thermal <= 0.6) {
    nextIdx = Math.min(QUALITY_TIERS.length - 1, curIdx + 1); action = 'upgrade';
  }
  if (nextIdx === curIdx) action = 'hold';
  return ok({
    currentTier: current, nextTier: QUALITY_TIERS[nextIdx], action,
    pressure: round4(pressure), framePressure: round4(framePressure),
    vramRatio: round4(vramRatio),
    degradeSteps: action.startsWith('downgrade')
      ? Object.freeze(DEGRADATION_LADDER.slice(0, action === 'downgrade-fast' ? 4 : 2).map((d) => d.step))
      : Object.freeze([]),
  });
}

// Visibility/occlusion culling plan under a draw-call budget. Occluded
// and zero-coverage objects are culled first; the rest rank by priority
// and screen coverage per draw call. Transparent objects sort last
// within the kept set (back-to-front handled by caller via distance).
export function planVisibilityCulling(input) {
  const s = snapInput(input);
  if (!s || !Array.isArray(s.objects) || s.objects.length > LIMITS.objects) return fail('objects-shape');
  if (!Number.isSafeInteger(s.drawBudget) || s.drawBudget < 0 || s.drawBudget > LIMITS.budgetMax) return fail('budget-shape');
  const seen = new Set();
  const items = [];
  for (const o of s.objects) {
    if (!o || typeof o !== 'object' || !isId(o.id) || seen.has(o.id)) return fail('object-shape');
    seen.add(o.id);
    if (!isNonNeg(o.distance, 1e6) || !isScore(o.screenCoverage)) return fail('object-metrics');
    const priority = o.priority === undefined ? 0.5 : o.priority;
    if (!isScore(priority)) return fail('object-priority');
    const draws = o.drawCalls === undefined ? 1 : o.drawCalls;
    if (!Number.isSafeInteger(draws) || draws < 1 || draws > 1000) return fail('object-draws');
    items.push({
      id: o.id, distance: o.distance, coverage: o.screenCoverage, priority,
      draws, occluded: o.occluded === true, transparent: o.transparent === true,
      critical: o.critical === true,
    });
  }
  const culled = [];
  const candidates = [];
  for (const it of items) {
    if (!it.critical && (it.occluded || it.coverage === 0)) culled.push(Object.freeze({ id: it.id, reason: it.occluded ? 'occluded' : 'zero-coverage' }));
    else candidates.push(it);
  }
  candidates.sort((a, b) => {
    if (a.critical !== b.critical) return a.critical ? -1 : 1;
    const sa = (a.priority * 2 + a.coverage) / a.draws;
    const sb = (b.priority * 2 + b.coverage) / b.draws;
    return sb - sa || (a.id < b.id ? -1 : 1);
  });
  const kept = [];
  let used = 0;
  for (const it of candidates) {
    if (it.critical || used + it.draws <= s.drawBudget) {
      kept.push(it); used += it.draws;
    } else culled.push(Object.freeze({ id: it.id, reason: 'draw-budget' }));
  }
  const opaque = kept.filter((k) => !k.transparent).map((k) => k.id);
  const transparent = kept.filter((k) => k.transparent)
    .sort((a, b) => b.distance - a.distance).map((k) => k.id);
  return ok({
    drawOrder: Object.freeze([...opaque, ...transparent]),
    culled: Object.freeze(culled),
    drawCallsUsed: used, drawBudget: s.drawBudget,
    overBudget: used > s.drawBudget, // only via critical objects
  });
}

// Shader variant budget: keep required variants, then fill by value per
// compile cost. Variants sharing a feature signature dedupe to the
// cheapest. Exceeding the cap with required variants fails closed.
export function planShaderVariantBudget(input) {
  const s = snapInput(input);
  if (!s || !Array.isArray(s.variants) || s.variants.length > LIMITS.variants) return fail('variants-shape');
  if (!Number.isSafeInteger(s.cap) || s.cap < 0 || s.cap > LIMITS.variants) return fail('cap-shape');
  const seen = new Set();
  const bySig = new Map();
  const deduped = [];
  for (const v of s.variants) {
    if (!v || typeof v !== 'object' || !isId(v.id) || seen.has(v.id)) return fail('variant-shape');
    seen.add(v.id);
    if (!Array.isArray(v.features) || v.features.length > 64 || v.features.some((f) => !isId(f))) return fail('variant-features');
    const cost = v.compileCost === undefined ? 1 : v.compileCost;
    const value = v.value === undefined ? 0.5 : v.value;
    if (!isNonNeg(cost, 1000) || cost === 0 || !isScore(value)) return fail('variant-metrics');
    const sig = [...new Set(v.features)].sort().join('+');
    const item = { id: v.id, sig, cost, value, required: v.required === true };
    const prev = bySig.get(sig);
    if (prev) {
      const keep = item.required && !prev.required ? item
        : prev.required && !item.required ? prev
        : item.cost < prev.cost ? item : prev;
      deduped.push(Object.freeze({ id: keep === item ? prev.id : item.id, reason: 'duplicate-signature', keptId: keep.id }));
      bySig.set(sig, keep);
    } else bySig.set(sig, item);
  }
  const unique = [...bySig.values()];
  const required = unique.filter((v) => v.required);
  if (required.length > s.cap) return fail('required-over-cap', { required: required.length, cap: s.cap });
  const optional = unique.filter((v) => !v.required)
    .sort((a, b) => (b.value / b.cost) - (a.value / a.cost) || (a.id < b.id ? -1 : 1));
  const kept = [...required];
  const dropped = [];
  for (const v of optional) {
    if (kept.length < s.cap) kept.push(v);
    else dropped.push(Object.freeze({ id: v.id, reason: 'variant-cap' }));
  }
  return ok({
    compileOrder: Object.freeze(kept.map((v) => v.id)),
    dropped: Object.freeze([...deduped, ...dropped]),
    variantCount: kept.length, cap: s.cap,
    totalCompileCost: round4(kept.reduce((a, v) => a + v.cost, 0)),
  });
}

// Texture streaming priority under a VRAM budget: rank by priority and
// proximity, assign mip levels so the kept set fits. Textures that do
// not fit even at the lowest mip are deferred, never silently dropped.
export function planTextureStreaming(input) {
  const s = snapInput(input);
  if (!s || !Array.isArray(s.textures) || s.textures.length > LIMITS.textures) return fail('textures-shape');
  const budget = s.budgetMB === undefined ? VRAM_CAPS_MB.mobileLite : s.budgetMB;
  if (!isNonNeg(budget, LIMITS.vramCapMB) || budget === 0) return fail('budget-shape');
  const seen = new Set();
  const items = [];
  for (const t of s.textures) {
    if (!t || typeof t !== 'object' || !isId(t.id) || seen.has(t.id)) return fail('texture-shape');
    seen.add(t.id);
    if (!isNonNeg(t.sizeMB, LIMITS.vramCapMB) || t.sizeMB === 0) return fail('texture-size');
    const priority = t.priority === undefined ? 0.5 : t.priority;
    const distance = t.distance === undefined ? 0 : t.distance;
    if (!isScore(priority) || !isNonNeg(distance, 1e6)) return fail('texture-metrics');
    const fallbackSizeMB = t.fallbackSizeMB === undefined ? undefined : t.fallbackSizeMB;
    if (fallbackSizeMB !== undefined && (!isNonNeg(fallbackSizeMB, LIMITS.vramCapMB) || fallbackSizeMB === 0 || fallbackSizeMB >= t.sizeMB)) return fail('texture-fallback');
    items.push({ id: t.id, sizeMB: t.sizeMB, priority, distance, critical: t.critical === true,
      fallbackSizeMB, fallbackApproved: t.fallbackApproved === true });
  }
  items.sort((a, b) => {
    if (a.critical !== b.critical) return a.critical ? -1 : 1;
    const sa = a.priority / (1 + a.distance / 100);
    const sb = b.priority / (1 + b.distance / 100);
    return sb - sa || (a.id < b.id ? -1 : 1);
  });
  const stream = [];
  const deferred = [];
  let used = 0;
  for (const t of items) {
    // 'critical' is priority only, never a hard-cap exemption (DOT
    // 7917612651): over the cap, use an approved low-res substitute or
    // hold the load. usedMB therefore never exceeds budgetMB.
    let placed = false;
    for (let mip = 0; mip <= 3; mip++) {
      const size = t.sizeMB / (4 ** mip);
      if (used + size <= budget) {
        stream.push(Object.freeze({ id: t.id, mipDrop: mip, sizeMB: round4(size),
          substitute: mip > 0, loadHold: false }));
        used += size; placed = true; break;
      }
    }
    if (!placed && t.fallbackApproved && t.fallbackSizeMB !== undefined
        && used + t.fallbackSizeMB <= budget) {
      stream.push(Object.freeze({ id: t.id, mipDrop: null, sizeMB: round4(t.fallbackSizeMB),
        substitute: true, loadHold: false }));
      used += t.fallbackSizeMB; placed = true;
    }
    if (!placed) deferred.push(Object.freeze({ id: t.id,
      reason: t.critical ? 'critical-load-hold' : 'vram-hard-cap', loadHold: true }));
  }
  return ok({
    stream: Object.freeze(stream), deferred: Object.freeze(deferred),
    usedMB: round4(used), budgetMB: budget, overBudget: used > budget,
  });
}

// Ordered degradation plan for a requested number of steps, skipping
// steps already applied. Recovery is the exact reverse order.
export function planDegradation(input) {
  const s = snapInput(input);
  if (!s || !Number.isSafeInteger(s.steps) || s.steps < 0 || s.steps > DEGRADATION_LADDER.length) return fail('steps-shape');
  const applied = s.applied === undefined ? [] : s.applied;
  if (!Array.isArray(applied) || applied.some((a) => !DEGRADATION_LADDER.some((d) => d.step === a))) return fail('applied-shape');
  if (new Set(applied).size !== applied.length) return fail('applied-duplicate');
  const remaining = DEGRADATION_LADDER.filter((d) => !applied.includes(d.step));
  const take = remaining.slice(0, s.steps);
  return ok({
    degrade: Object.freeze(take.map((d) => d.step)),
    visualLoss: take.reduce((a, d) => a + d.visualLoss, 0),
    recoverOrder: Object.freeze([...applied, ...take.map((d) => d.step)].reverse()),
    exhausted: take.length < s.steps,
  });
}

// Combined plan: quality tier drives degradation steps; culling, shader
// and texture plans run under the tier-scaled budgets. Any sub-plan
// failure fails the whole plan closed with its reason.
export function planRenderIntelligence(input) {
  const s = snapInput(input);
  if (!s) return fail('input-shape');
  const quality = planAdaptiveQuality(s.quality ?? {});
  if (!quality.ok) return fail(`quality:${quality.reason}`);
  const tierIdx = QUALITY_TIERS.indexOf(quality.nextTier);
  const scale = [0.4, 0.6, 0.8, 1, 1.25][tierIdx];
  const out = { quality };
  if (s.culling !== undefined) {
    const c = planVisibilityCulling({
      objects: s.culling.objects,
      drawBudget: Math.floor((s.culling.drawBudget ?? 0) * scale),
    });
    if (!c.ok) return fail(`culling:${c.reason}`);
    out.culling = c;
  }
  if (s.shaders !== undefined) {
    const sh = planShaderVariantBudget({
      variants: s.shaders.variants,
      cap: Math.floor((s.shaders.cap ?? 0) * scale),
    });
    if (!sh.ok) return fail(`shaders:${sh.reason}`);
    out.shaders = sh;
  }
  if (s.textures !== undefined) {
    const tx = planTextureStreaming({
      textures: s.textures.textures,
      budgetMB: round4((s.textures.budgetMB ?? VRAM_CAPS_MB.mobileLite) * Math.min(scale, 1)),
    });
    if (!tx.ok) return fail(`textures:${tx.reason}`);
    out.textures = tx;
  }
  return ok({ tier: quality.nextTier, budgetScale: scale, ...out });
}
