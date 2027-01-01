// performance_budget_v1.js — Dark Muse Engine performance budget (pure logic)
// Frame / memory / draw-call / triangle budgets per tier, over-budget
// degradation planning, and evidence binding. No rendering, no host access:
// every result is an unverified candidate (verified/applied stay false)
// until a real host measures, applies, and confirms on device.
export const VERSION = '1.0.0';
export const MODULE_ID = 'performance_budget_v1';

const TIERS = Object.freeze(['ultra', 'high', 'medium', 'low', 'minimal']);
// Hard module caps: a caller-supplied budget above these never raises them.
const BUDGETS = Object.freeze({
  ultra:   Object.freeze({ frameMsP95: 16.7, memoryMB: 1536, drawCalls: 1200, triangles: 4000000 }),
  high:    Object.freeze({ frameMsP95: 16.7, memoryMB: 1024, drawCalls: 800,  triangles: 2500000 }),
  medium:  Object.freeze({ frameMsP95: 20.0, memoryMB: 768,  drawCalls: 500,  triangles: 1500000 }),
  low:     Object.freeze({ frameMsP95: 33.3, memoryMB: 512,  drawCalls: 300,  triangles: 800000 }),
  minimal: Object.freeze({ frameMsP95: 33.3, memoryMB: 384,  drawCalls: 180,  triangles: 400000 }),
});
const METRICS = Object.freeze(['frameMsP95', 'memoryMB', 'drawCalls', 'triangles']);
const CAPS = Object.freeze({ frameMsP95: 1000, memoryMB: 65536, drawCalls: 1000000, triangles: 100000000 });
const MIN_SAMPLES = 30, MIN_WINDOW_MS = 1000, WARN_RATIO = 0.85;
const MAX_REVISION = Number.MAX_SAFE_INTEGER - 1;
// Ordered degradation steps; host applies them, module only plans.
const STEPS = Object.freeze([
  Object.freeze({ id: 'reduce-pixel-ratio', targets: Object.freeze(['frameMsP95']), saving: 0.25 }),
  Object.freeze({ id: 'shadow-map-down', targets: Object.freeze(['frameMsP95', 'memoryMB']), saving: 0.15 }),
  Object.freeze({ id: 'lod-bias-up', targets: Object.freeze(['triangles', 'drawCalls']), saving: 0.30 }),
  Object.freeze({ id: 'cull-distance-down', targets: Object.freeze(['drawCalls', 'triangles']), saving: 0.20 }),
  Object.freeze({ id: 'particle-cap-down', targets: Object.freeze(['frameMsP95', 'drawCalls']), saving: 0.10 }),
  Object.freeze({ id: 'texture-mip-down', targets: Object.freeze(['memoryMB']), saving: 0.25 }),
  Object.freeze({ id: 'post-fx-off', targets: Object.freeze(['frameMsP95', 'memoryMB']), saving: 0.20 }),
]);

function fail(code) { return Object.freeze({ ok: false, code, verified: false, applied: false }); }
function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    for (const k of Object.keys(o)) deepFreeze(o[k]);
    Object.freeze(o);
  }
  return o;
}
// Snapshot plain data via descriptors: never invoke getters/toString/then.
function snapshot(value, allowedKeys) {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return null;
    const descs = Object.getOwnPropertyDescriptors(value);
    const out = {};
    for (const key of Reflect.ownKeys(descs)) {
      if (typeof key !== 'string' || !allowedKeys.includes(key)) return null;
      const d = descs[key];
      if (!('value' in d) || !d.enumerable) return null;
      out[key] = d.value;
    }
    return out;
  } catch { return null; } // proxy traps / revoked proxies fail closed
}
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
function validId(v) { return typeof v === 'string' && ID_RE.test(v); }
function digestOf(str) { // FNV-1a 64-bit-ish (two 32-bit lanes), tamper-evidence only
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}
function canonical(ev) {
  return [MODULE_ID, VERSION, ev.evidenceId, ev.sceneId, ev.revision, ev.tier,
    ev.source, ev.sampleCount, ev.windowMs,
    ...METRICS.map(m => ev.measurements[m] === undefined ? 'missing' : String(ev.measurements[m]))].join('|');
}

function parseEvidence(raw) {
  const ev = snapshot(raw, ['evidenceId', 'sceneId', 'revision', 'tier', 'source',
    'sampleCount', 'windowMs', 'measurements', 'verified', 'applied']);
  if (!ev) return null;
  // Self-claimed verified/applied are claims, never proof: reject true claims.
  if (ev.verified === true || ev.applied === true) return null;
  if (!validId(ev.evidenceId) || !validId(ev.sceneId)) return null;
  if (!Number.isSafeInteger(ev.revision) || ev.revision < 0 || ev.revision > MAX_REVISION) return null;
  if (!TIERS.includes(ev.tier)) return null;
  if (ev.source !== 'host-measured' && ev.source !== 'estimate') return null;
  if (!Number.isSafeInteger(ev.sampleCount) || ev.sampleCount < 0 || ev.sampleCount > 10000000) return null;
  if (typeof ev.windowMs !== 'number' || !Number.isFinite(ev.windowMs) || ev.windowMs < 0 || ev.windowMs > 3600000) return null;
  const m = snapshot(ev.measurements, [...METRICS]);
  if (!m) return null;
  for (const k of METRICS) {
    if (m[k] === undefined) continue; // missing stays missing (unknown), never zero
    if (typeof m[k] !== 'number' || !Number.isFinite(m[k]) || m[k] < 0 || m[k] > CAPS[k]) return null;
    if ((k === 'drawCalls' || k === 'triangles') && !Number.isSafeInteger(m[k])) return null;
  }
  return { ...ev, measurements: m };
}

export function evaluateBudget(raw) {
  const ev = parseEvidence(raw);
  if (!ev) return fail('invalid-evidence');
  const budget = BUDGETS[ev.tier];
  const ratios = {}, over = [], missing = [];
  for (const k of METRICS) {
    if (ev.measurements[k] === undefined) { missing.push(k); continue; }
    ratios[k] = ev.measurements[k] / budget[k];
    if (ratios[k] > 1) over.push(k);
  }
  const digest = digestOf(canonical(ev));
  const base = { ok: true, module: MODULE_ID, version: VERSION, evidenceId: ev.evidenceId,
    sceneId: ev.sceneId, revision: ev.revision, tier: ev.tier, source: ev.source,
    budget: { ...budget }, ratios, missing, over, digest, verified: false, applied: false };
  // Unknown / insufficient evidence holds; it never passes.
  if (missing.length) return deepFreeze({ ...base, status: 'hold-unknown', plan: null });
  if (ev.sampleCount < MIN_SAMPLES || ev.windowMs < MIN_WINDOW_MS)
    return deepFreeze({ ...base, status: 'hold-insufficient-evidence', plan: null });
  if (ev.source === 'estimate')
    return deepFreeze({ ...base, status: over.length ? 'estimate-over' : 'estimate-within',
      plan: over.length ? planFor(ev.tier, over, ratios) : null });
  if (!over.length) {
    const warn = METRICS.some(k => ratios[k] > WARN_RATIO);
    return deepFreeze({ ...base, status: warn ? 'pass-warn' : 'pass', plan: null });
  }
  return deepFreeze({ ...base, status: 'over-budget', plan: planFor(ev.tier, over, ratios) });
}

function planFor(tier, over, ratios) {
  const maxRatio = Math.max(...over.map(k => ratios[k]));
  const idx = TIERS.indexOf(tier);
  const drop = maxRatio <= 1.25 ? 1 : maxRatio <= 2 ? 2 : TIERS.length;
  const targetTier = TIERS[Math.min(idx + drop, TIERS.length - 1)];
  const steps = STEPS.filter(s => s.targets.some(t => over.includes(t)))
    .map(s => ({ id: s.id, targets: [...s.targets], expectedSaving: s.saving, applied: false }));
  return deepFreeze({ fromTier: tier, targetTier, maxRatio, steps,
    requiresHostApply: true, verified: false, applied: false });
}

// Evidence binding: host record must carry EVERY scope field and match the
// candidate exactly. An omitted field is a mismatch, not a skip. Even a
// match only yields a host-record-matched candidate; verified stays false
// in-module (only a real host/device run can set it, outside this module).
function pickFields(value, keys) { // descriptor-only pick; extra keys ignored, getters rejected
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return null;
    const out = {};
    for (const k of keys) {
      const d = Object.getOwnPropertyDescriptor(value, k);
      if (!d) continue;
      if (!('value' in d) || !d.enumerable) return null;
      out[k] = d.value;
    }
    return out;
  } catch { return null; }
}
export function bindEvidence(rawCandidate, rawHost) {
  const cand = pickFields(rawCandidate, ['evidenceId', 'sceneId', 'revision', 'tier', 'digest', 'status']);
  const host = snapshot(rawHost, ['evidenceId', 'sceneId', 'revision', 'tier', 'digest', 'authority']);
  if (!cand || !host) return fail('invalid-binding-input');
  if (host.authority !== 'host-ledger') return fail('untrusted-authority');
  for (const k of ['evidenceId', 'sceneId', 'revision', 'tier', 'digest']) {
    if (cand[k] === undefined || host[k] === undefined || cand[k] !== host[k])
      return fail('evidence-mismatch');
  }
  if (!validId(cand.evidenceId) || typeof cand.digest !== 'string' || !/^[0-9a-f]{16}$/.test(cand.digest))
    return fail('evidence-mismatch');
  return deepFreeze({ ok: true, status: 'host-record-matched', evidenceId: cand.evidenceId,
    digest: cand.digest, verified: false, applied: false });
}

// Stateful ledger: monotonic revision CAS + exact-replay / conflict split.
export function createPerformanceBudget() {
  let lastRevision = -1, lastDigest = null, lastEvidenceId = null, disposed = false, busy = false;
  const api = {
    evaluate(raw) {
      if (disposed) return fail('disposed');
      if (busy) return fail('reentry');
      busy = true;
      let result;
      try { result = evaluateBudget(raw); } finally { busy = false; }
      if (!result.ok) return result;
      if (result.revision < lastRevision) return fail('revision-regression');
      if (result.revision === lastRevision) {
        return (result.digest === lastDigest && result.evidenceId === lastEvidenceId)
          ? deepFreeze({ ...result, replay: true }) : fail('revision-conflict');
      }
      lastRevision = result.revision; lastDigest = result.digest; lastEvidenceId = result.evidenceId;
      return deepFreeze({ ...result, replay: false });
    },
    serialize() {
      if (disposed) return fail('disposed');
      return deepFreeze({ ok: true, module: MODULE_ID, version: VERSION,
        lastRevision, lastDigest, lastEvidenceId, verified: false, applied: false });
    },
    restore(raw) {
      if (disposed) return fail('disposed');
      if (busy) return fail('reentry');
      busy = true;
      let s;
      try { s = pickFields(raw, ['module', 'version', 'lastRevision', 'lastDigest', 'lastEvidenceId']); }
      finally { busy = false; }
      if (!s || s.module !== MODULE_ID || s.version !== VERSION) return fail('invalid-snapshot');
      if (!Number.isSafeInteger(s.lastRevision) || s.lastRevision < -1 || s.lastRevision > MAX_REVISION)
        return fail('invalid-snapshot');
      if (s.lastRevision === -1) {
        if (s.lastDigest !== null || s.lastEvidenceId !== null) return fail('invalid-snapshot');
      } else if (typeof s.lastDigest !== 'string' || !/^[0-9a-f]{16}$/.test(s.lastDigest) || !validId(s.lastEvidenceId)) {
        return fail('invalid-snapshot');
      }
      if (s.lastRevision < lastRevision) return fail('restore-regression'); // never rewind
      lastRevision = s.lastRevision; lastDigest = s.lastDigest; lastEvidenceId = s.lastEvidenceId;
      return deepFreeze({ ok: true, status: 'restored', verified: false, applied: false });
    },
    dispose() { disposed = true; return deepFreeze({ ok: true, status: 'disposed' }); },
  };
  return Object.freeze(api);
}
// Frame sub-budget allocation: shares must be finite, non-negative and sum
// to <=100% of the tier frame budget; over-allocation fails closed.
const FRAME_PARTS = Object.freeze(['simulation', 'animation', 'render', 'ui', 'reserve']);
export function allocateFrameBudget(raw) {
  const a = snapshot(raw, ['tier', 'shares']);
  if (!a || !TIERS.includes(a.tier)) return fail('invalid-allocation');
  const s = snapshot(a.shares, [...FRAME_PARTS]);
  if (!s) return fail('invalid-allocation');
  let total = 0; const parts = {};
  for (const k of FRAME_PARTS) {
    if (s[k] === undefined) return fail('invalid-allocation'); // omitted part is not zero
    if (typeof s[k] !== 'number' || !Number.isFinite(s[k]) || s[k] < 0 || s[k] > 1) return fail('invalid-allocation');
    total += s[k]; parts[k] = +(BUDGETS[a.tier].frameMsP95 * s[k]).toFixed(4);
  }
  if (total > 1 + 1e-9) return fail('frame-over-allocated');
  return deepFreeze({ ok: true, tier: a.tier, frameMsP95: BUDGETS[a.tier].frameMsP95,
    allocatedShare: +total.toFixed(6), headroomShare: +(1 - total).toFixed(6), parts,
    verified: false, applied: false });
}

// Series summary over bounded evidence list: worst ratio per metric, counts
// by status. Any invalid row fails the whole series (no partial pass).
export function summarizeSeries(raw) {
  try {
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > 512) return fail('invalid-series');
    const descs = Object.getOwnPropertyDescriptors(raw);
    const rows = [];
    for (let i = 0; i < raw.length; i++) {
      const d = descs[String(i)];
      if (!d || !('value' in d)) return fail('invalid-series'); // holes/getters rejected
      rows.push(d.value);
    }
    let prevRevision = -1; const counts = {}; const worst = {};
    for (const row of rows) {
      const r = evaluateBudget(row);
      if (!r.ok) return fail('invalid-series-row');
      if (r.revision <= prevRevision) return fail('series-revision-order');
      prevRevision = r.revision;
      counts[r.status] = (counts[r.status] || 0) + 1;
      for (const k of METRICS) if (r.ratios[k] !== undefined)
        worst[k] = Math.max(worst[k] ?? 0, r.ratios[k]);
    }
    return deepFreeze({ ok: true, count: rows.length, counts, worstRatios: worst,
      lastRevision: prevRevision, verified: false, applied: false });
  } catch { return fail('invalid-series'); }
}

// Hysteresis tier controller: downgrade only after `downAfter` consecutive
// over-budget evaluations, upgrade only after `upAfter` consecutive passes
// with headroom (all ratios <=0.7). Holds/estimates reset neither counter
// toward a change; they break consecutiveness. Prevents tier flapping.
export function createTierController(raw) {
  const c = snapshot(raw ?? {}, ['tier', 'downAfter', 'upAfter']);
  if (!c) return fail('invalid-controller-config');
  const tier0 = c.tier ?? 'high', downAfter = c.downAfter ?? 3, upAfter = c.upAfter ?? 10;
  if (!TIERS.includes(tier0) || !Number.isSafeInteger(downAfter) || downAfter < 1 || downAfter > 100 ||
      !Number.isSafeInteger(upAfter) || upAfter < 1 || upAfter > 1000) return fail('invalid-controller-config');
  let tier = tier0, overStreak = 0, headroomStreak = 0, disposed = false, busy = false;
  const ledger = createPerformanceBudget();
  const api = {
    observe(rawEv) {
      if (disposed) return fail('disposed');
      if (busy) return fail('reentry');
      busy = true;
      let r;
      try { r = ledger.evaluate(rawEv); } finally { busy = false; }
      if (!r.ok) return r;
      if (r.replay) return deepFreeze({ ok: true, status: 'replay-no-change', tier,
        overStreak, headroomStreak, verified: false, applied: false });
      let action = 'keep';
      if (r.status === 'over-budget') {
        overStreak++; headroomStreak = 0;
        if (overStreak >= downAfter && TIERS.indexOf(tier) < TIERS.length - 1) {
          tier = TIERS[Math.max(TIERS.indexOf(tier) + 1, TIERS.indexOf(r.plan.targetTier))];
          overStreak = 0; action = 'downgrade-plan';
        }
      } else if (r.status === 'pass' && METRICS.every(k => r.ratios[k] <= 0.7)) {
        headroomStreak++; overStreak = 0;
        if (headroomStreak >= upAfter && TIERS.indexOf(tier) > 0) {
          tier = TIERS[TIERS.indexOf(tier) - 1]; headroomStreak = 0; action = 'upgrade-plan';
        }
      } else { overStreak = 0; headroomStreak = 0; }
      return deepFreeze({ ok: true, status: r.status, action, tier, overStreak,
        headroomStreak, plan: action === 'keep' ? null : (r.plan ?? null),
        digest: r.digest, revision: r.revision, verified: false, applied: false });
    },
    state() { return deepFreeze({ ok: true, tier, overStreak, headroomStreak,
      downAfter, upAfter, verified: false, applied: false }); },
    dispose() { disposed = true; ledger.dispose();
      return deepFreeze({ ok: true, status: 'disposed' }); },
  };
  return Object.freeze(api);
}
export const TIERS_LIST = TIERS;
export const BUDGET_TABLE = BUDGETS;
