// performance_budget_v1.js — Dark Muse Engine performance budget (pure logic)
// Frame / memory / draw-call / triangle budgets per tier, over-budget
// degradation planning, and evidence binding. No rendering, no host access:
// every result is an unverified candidate (verified/applied stay false)
// until a real host measures, applies, and confirms on device.
export const VERSION = '1.1.0';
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
  return [MODULE_ID, VERSION, ev.evidenceId, ev.sceneId, ev.generation, ev.revision, ev.tier,
    ev.source, ev.sampleCount, ev.windowMs, ev.windowStartMs, ev.windowEndMs,
    ...METRICS.map(m => ev.measurements[m] === undefined ? 'missing' : String(ev.measurements[m]))].join('|');
}

function parseEvidence(raw) {
  const ev = snapshot(raw, ['evidenceId', 'sceneId', 'generation', 'revision', 'tier', 'source',
    'sampleCount', 'windowMs', 'windowStartMs', 'windowEndMs', 'measurements', 'verified', 'applied']);
  if (!ev) return null;
  // Self-claimed verified/applied are claims, never proof: reject true claims.
  if (ev.verified === true || ev.applied === true) return null;
  if (!validId(ev.evidenceId) || !validId(ev.sceneId)) return null;
  if (!Number.isSafeInteger(ev.generation) || ev.generation < 0 || ev.generation > MAX_REVISION) return null;
  // Measurement window identity is mandatory: an omitted window is unknown
  // evidence, never a window that can join a streak. Duration must agree
  // with the stated bounds so a window cannot be relabelled after the fact.
  for (const k of ['windowStartMs', 'windowEndMs'])
    if (typeof ev[k] !== 'number' || !Number.isFinite(ev[k]) || ev[k] < 0 || ev[k] > 86400000) return null;
  if (ev.windowEndMs <= ev.windowStartMs) return null;
  if (Math.abs(ev.windowMs - (ev.windowEndMs - ev.windowStartMs)) > 1) return null;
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
    sceneId: ev.sceneId, generation: ev.generation, revision: ev.revision, tier: ev.tier, source: ev.source,
    sampleCount: ev.sampleCount, windowMs: ev.windowMs,
    windowStartMs: ev.windowStartMs, windowEndMs: ev.windowEndMs,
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
  const cand = pickFields(rawCandidate, ['evidenceId', 'sceneId', 'generation', 'revision', 'tier',
    'windowStartMs', 'windowEndMs', 'digest', 'status']);
  const host = snapshot(rawHost, ['evidenceId', 'sceneId', 'generation', 'revision', 'tier',
    'windowStartMs', 'windowEndMs', 'digest', 'authority']);
  if (!cand || !host) return fail('invalid-binding-input');
  if (host.authority !== 'host-ledger') return fail('untrusted-authority');
  for (const k of ['evidenceId', 'sceneId', 'generation', 'revision', 'tier',
    'windowStartMs', 'windowEndMs', 'digest']) {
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
    let prevRevision = -1, prevWindowEnd = null, bound = null;
    const counts = {}; const worst = {};
    for (const row of rows) {
      const r = evaluateBudget(row);
      if (!r.ok) return fail('invalid-series-row');
      if (r.revision <= prevRevision) return fail('series-revision-order');
      // One series, one decision scope: mixing scenes, generations or tiers
      // (or overlapping windows) would let unrelated measurements confirm
      // each other, so the whole series fails instead of summarising.
      if (!bound) bound = { sceneId: r.sceneId, generation: r.generation, tier: r.tier };
      else if (r.sceneId !== bound.sceneId || r.generation !== bound.generation || r.tier !== bound.tier)
        return fail('series-binding-mismatch');
      if (prevWindowEnd !== null && r.windowStartMs < prevWindowEnd)
        return fail('series-window-overlap');
      prevRevision = r.revision; prevWindowEnd = r.windowEndMs;
      counts[r.status] = (counts[r.status] || 0) + 1;
      for (const k of METRICS) if (r.ratios[k] !== undefined)
        worst[k] = Math.max(worst[k] ?? 0, r.ratios[k]);
    }
    return deepFreeze({ ok: true, count: rows.length, counts, worstRatios: worst,
      sceneId: bound.sceneId, generation: bound.generation, tier: bound.tier,
      lastRevision: prevRevision, verified: false, applied: false });
  } catch { return fail('invalid-series'); }
}

// Hysteresis tier controller: downgrade only after `downAfter` consecutive
// over-budget evaluations, upgrade only after `upAfter` consecutive passes
// with headroom (all ratios <=0.7). Every observation that counts toward a
// streak must bind to the SAME decision scope: the controller's sceneId,
// generation, current applied tier, and a contiguous measurement window
// (next window starts at/after the previous end, gap no larger than the
// window itself). Evidence from another scene/generation/tier, or a stale
// or overlapping window, resets the streak and never counts — two ultra
// measurements from scenes a/b cannot promote a low controller.
// A reached threshold only creates a pending decision; the current tier
// does NOT change until the host acknowledges actual application with an
// acknowledgement bound to that exact decision (acknowledgeApplied).
// While a decision is pending, observations accumulate nothing. The ack is
// a host claim: verified/applied stay false in-module.
export function createTierController(raw) {
  const c = snapshot(raw ?? {}, ['tier', 'sceneId', 'generation', 'downAfter', 'upAfter']);
  if (!c) return fail('invalid-controller-config');
  const tier0 = c.tier ?? 'high', downAfter = c.downAfter ?? 3, upAfter = c.upAfter ?? 10;
  if (!TIERS.includes(tier0) || !validId(c.sceneId) ||
      !Number.isSafeInteger(c.generation) || c.generation < 0 || c.generation > MAX_REVISION ||
      !Number.isSafeInteger(downAfter) || downAfter < 1 || downAfter > 100 ||
      !Number.isSafeInteger(upAfter) || upAfter < 1 || upAfter > 1000) return fail('invalid-controller-config');
  let appliedTier = tier0, sceneId = c.sceneId, generation = c.generation;
  let overStreak = 0, headroomStreak = 0, disposed = false, busy = false;
  let pending = null, lastWindowEnd = null, streakStart = null;
  const ledger = createPerformanceBudget();
  const resetStreaks = () => { overStreak = 0; headroomStreak = 0; streakStart = null; };
  const view = extra => deepFreeze({ ok: true, tier: appliedTier, appliedTier,
    sceneId, generation, overStreak, headroomStreak,
    pending: pending ? { ...pending } : null, verified: false, applied: false, ...extra });
  function makeDecision(direction, toTier, r) {
    const tuple = [MODULE_ID, VERSION, 'tier-decision', sceneId, generation,
      appliedTier, toTier, direction, streakStart.evidenceId, streakStart.revision,
      streakStart.windowStartMs, r.evidenceId, r.revision, r.windowEndMs, r.digest].join('|');
    return Object.freeze({ decisionId: digestOf(tuple), direction, sceneId, generation,
      fromTier: appliedTier, toTier, firstEvidenceId: streakStart.evidenceId,
      firstRevision: streakStart.revision, windowStartMs: streakStart.windowStartMs,
      lastEvidenceId: r.evidenceId, lastRevision: r.revision, windowEndMs: r.windowEndMs,
      evidenceDigest: r.digest, status: 'pending-host-apply', verified: false, applied: false });
  }
  // Shared ack/cancel binding: every scope field must be present and equal
  // the pending decision; an omitted field is a mismatch, never a skip.
  function checkDecisionClaim(rawClaim) {
    const a = snapshot(rawClaim, ['decisionId', 'sceneId', 'generation', 'fromTier', 'toTier', 'authority']);
    if (!a) return 'invalid-acknowledgement';
    if (!pending) return 'no-pending-decision';
    if (a.authority !== 'host-applied') return 'untrusted-authority';
    for (const k of ['decisionId', 'sceneId', 'generation', 'fromTier', 'toTier'])
      if (a[k] === undefined || a[k] !== pending[k]) return 'acknowledgement-mismatch';
    return null;
  }
  const api = {
    observe(rawEv) {
      if (disposed) return fail('disposed');
      if (busy) return fail('reentry');
      busy = true;
      let r;
      try { r = ledger.evaluate(rawEv); } finally { busy = false; }
      if (!r.ok) return r;
      if (r.replay) return view({ status: 'replay-no-change', action: 'keep',
        digest: r.digest, revision: r.revision });
      const bound = r.sceneId === sceneId && r.generation === generation && r.tier === appliedTier;
      if (!bound) {
        resetStreaks(); // window floor never rewinds on mismatched evidence
        return view({ status: 'hold-binding-mismatch', action: 'keep', plan: null,
          observed: { sceneId: r.sceneId, generation: r.generation, tier: r.tier },
          digest: r.digest, revision: r.revision });
      }
      if (lastWindowEnd !== null &&
          (r.windowStartMs < lastWindowEnd || r.windowStartMs - lastWindowEnd > r.windowMs)) {
        resetStreaks(); lastWindowEnd = r.windowEndMs;
        return view({ status: 'hold-window-discontinuity', action: 'keep', plan: null,
          digest: r.digest, revision: r.revision });
      }
      lastWindowEnd = r.windowEndMs;
      if (pending) return view({ status: 'hold-pending-apply', action: 'keep', plan: null,
        digest: r.digest, revision: r.revision });
      let action = 'keep', plan = null;
      if (r.status === 'over-budget') {
        if (overStreak === 0) streakStart = r;
        overStreak++; headroomStreak = 0;
        if (overStreak >= downAfter && TIERS.indexOf(appliedTier) < TIERS.length - 1) {
          const toTier = TIERS[Math.max(TIERS.indexOf(appliedTier) + 1, TIERS.indexOf(r.plan.targetTier))];
          pending = makeDecision('downgrade', toTier, r);
          plan = r.plan; action = 'downgrade-plan'; resetStreaks();
        }
      } else if (r.status === 'pass' && METRICS.every(k => r.ratios[k] <= 0.7)) {
        if (headroomStreak === 0) streakStart = r;
        headroomStreak++; overStreak = 0;
        if (headroomStreak >= upAfter && TIERS.indexOf(appliedTier) > 0) {
          const toTier = TIERS[TIERS.indexOf(appliedTier) - 1];
          pending = makeDecision('upgrade', toTier, r);
          plan = deepFreeze({ fromTier: appliedTier, targetTier: toTier, steps: [],
            requiresHostApply: true, verified: false, applied: false });
          action = 'upgrade-plan'; resetStreaks();
        }
      } else resetStreaks();
      return view({ status: r.status, action, plan, digest: r.digest, revision: r.revision });
    },
    // Host acknowledgement that the pending tier was actually applied.
    // Only this moves the current tier, exactly once per decision.
    acknowledgeApplied(rawAck) {
      if (disposed) return fail('disposed');
      if (busy) return fail('reentry');
      busy = true;
      let err;
      try { err = checkDecisionClaim(rawAck); } finally { busy = false; }
      if (err) return fail(err);
      const done = pending;
      appliedTier = done.toTier; pending = null; resetStreaks();
      lastWindowEnd = Math.max(lastWindowEnd ?? 0, done.windowEndMs); // post-apply windows follow the decision window
      return view({ status: 'apply-acknowledged', decisionId: done.decisionId,
        acknowledgement: 'host-claimed' });
    },
    // Host reports the pending plan could not be applied: clear it without
    // moving the tier, so the controller is never stuck behind a dead plan.
    cancelPending(rawClaim) {
      if (disposed) return fail('disposed');
      if (busy) return fail('reentry');
      busy = true;
      let err;
      try { err = checkDecisionClaim(rawClaim); } finally { busy = false; }
      if (err) return fail(err);
      const done = pending;
      pending = null; resetStreaks(); lastWindowEnd = Math.max(lastWindowEnd ?? 0, done.windowEndMs);
      return view({ status: 'pending-cancelled', decisionId: done.decisionId });
    },
    // Scene (re)load: bind to a strictly newer generation. The tier itself
    // cannot change here — only an applied acknowledgement moves it.
    resetForScene(rawReset) {
      if (disposed) return fail('disposed');
      if (busy) return fail('reentry');
      busy = true;
      let a;
      try { a = snapshot(rawReset, ['sceneId', 'generation']); } finally { busy = false; }
      if (!a || !validId(a.sceneId) || !Number.isSafeInteger(a.generation) ||
          a.generation < 0 || a.generation > MAX_REVISION) return fail('invalid-scene-reset');
      if (pending) return fail('pending-decision-open');
      if (a.generation <= generation) return fail('generation-regression');
      sceneId = a.sceneId; generation = a.generation;
      resetStreaks(); lastWindowEnd = null;
      return view({ status: 'scene-rebound' });
    },
    state() { return view({ downAfter, upAfter }); },
    dispose() { disposed = true; ledger.dispose();
      return deepFreeze({ ok: true, status: 'disposed' }); },
  };
  return Object.freeze(api);
}
export const TIERS_LIST = TIERS;
export const BUDGET_TABLE = BUDGETS;
