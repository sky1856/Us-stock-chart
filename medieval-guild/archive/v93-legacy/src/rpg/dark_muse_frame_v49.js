// Dark Muse Engine v1.2.0 — realtime performance & frame stabilization layer
// (v49 naming per DarkChoco integration spec, PR #1 comment 7915776003).
// Pure deterministic planning for frame-time budgets, dynamic resolution /
// DPR hysteresis control (PID-ready), LOD anti-thrashing, texture/geometry
// streaming budgets, GC-spike avoidance pooling, thermal degradation steps,
// and 390px mobile / iPhone Safari budget guards.
// No DOM, no WebGL, no Math.random, no imports. This layer plans; the
// DarkChoco renderer executes. Tier numbers align with DarkChoco #377
// mobile-lite (VRAM cap 96MB) / mobile (128MB) and the #378 pipeline stages.
// Numbers are test hypotheses until integrated and measured on a real device.
export const ENGINE_VERSION = '1.2.0';
export const MODULE_ID = 'dark_muse_frame';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa', integration: 'not-verified', device: 'not-verified', fps: 'not-verified',
});
const MB = 1024 * 1024;
export const TIERS = Object.freeze({
  'mobile-lite': Object.freeze({ vramBytes: 96 * MB, drawCalls: 80, triangles: 900000, maxDpr: 2, maxBackingPixels: 1600000, uploadBytesPerFrame: 2 * MB }),
  mobile: Object.freeze({ vramBytes: 128 * MB, drawCalls: 120, triangles: 1500000, maxDpr: 3, maxBackingPixels: 2800000, uploadBytesPerFrame: 4 * MB }),
  desktop: Object.freeze({ vramBytes: 512 * MB, drawCalls: 400, triangles: 8000000, maxDpr: 3, maxBackingPixels: 9000000, uploadBytesPerFrame: 16 * MB }),
});
export const LIMITS = Object.freeze({
  stages: 64, samples: 4096, items: 2048, pools: 256, lodLevels: 16,
  poolItemsTotal: 65536, frameMsMax: 1000, bytesMax: 4 * 1024 * MB,
});
const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,127}$/;
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const finite = v => typeof v === 'number' && Number.isFinite(v);
const inRange = (v, lo, hi) => finite(v) && v >= lo && v <= hi;
const round4 = v => Math.round(v * 10000) / 10000;

// Descriptor-only snapshot: never invokes getters, rejects sparse arrays,
// accessor properties, prototype keys, cycles, and non-plain objects.
function snapshot(value, depth = 0, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'object' || depth > 16 || seen.has(value)) return undefined;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > LIMITS.samples) return undefined;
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
const snapObj = v => {
  const s = snapshot(v);
  return (s && typeof s === 'object' && !Array.isArray(s)) ? s : null;
};
const tierOf = name => (typeof name === 'string' && Object.hasOwn(TIERS, name)) ? TIERS[name] : null;

/* ---------------- frame-time budget ---------------- */
// Allocate a frame budget across pipeline stages (DarkChoco #378 stages).
// Keeps a headroom reserve; when over budget, sheds optional stages from
// lowest priority up (deterministic tie-break by id) instead of failing.
export function planFrameBudget(input) {
  const s = snapObj(input);
  if (!s) return fail('input-shape');
  const targetFps = s.targetFps ?? 60;
  if (!inRange(targetFps, 10, 240)) return fail('fps-shape');
  const headroomRatio = s.headroomRatio ?? 0.15;
  if (!inRange(headroomRatio, 0, 0.5)) return fail('headroom-shape');
  if (!Array.isArray(s.stages) || s.stages.length === 0 || s.stages.length > LIMITS.stages) return fail('stages-shape');
  const seen = new Set();
  for (const st of s.stages) {
    if (!st || typeof st !== 'object' || typeof st.id !== 'string' || !ID_RE.test(st.id) || seen.has(st.id)) return fail('stage-shape');
    if (!inRange(st.ms, 0, LIMITS.frameMsMax)) return fail('stage-ms-shape');
    if (st.priority !== undefined && !inRange(st.priority, 0, 1000)) return fail('stage-priority-shape');
    if (st.optional !== undefined && typeof st.optional !== 'boolean') return fail('stage-optional-shape');
    seen.add(st.id);
  }
  const frameMs = 1000 / targetFps;
  const usableMs = frameMs * (1 - headroomRatio);
  const totalMs = s.stages.reduce((a, st) => a + st.ms, 0);
  const shedOrder = s.stages.filter(st => st.optional)
    .slice().sort((a, b) => ((a.priority ?? 0) - (b.priority ?? 0)) || (a.id < b.id ? -1 : 1));
  const shed = new Set();
  let keptMs = totalMs;
  for (const st of shedOrder) {
    if (keptMs <= usableMs) break;
    shed.add(st.id); keptMs -= st.ms;
  }
  const withinBudget = keptMs <= usableMs;
  return ok({
    targetFps, frameMs: round4(frameMs), usableMs: round4(usableMs),
    headroomMs: round4(frameMs - keptMs), totalMs: round4(totalMs), keptMs: round4(keptMs),
    withinBudget,
    kept: Object.freeze(s.stages.filter(st => !shed.has(st.id)).map(st => st.id)),
    shed: Object.freeze([...shed]),
    // Required stages alone busting the budget is a hard signal to degrade
    // resolution/LOD, not something shedding can fix.
    degradeRequired: !withinBudget,
  });
}

/* ---------------- frame-time analysis ---------------- */
export function analyzeFrameTimes(input) {
  const s = snapObj(input);
  if (!s || !Array.isArray(s.samplesMs) || s.samplesMs.length === 0 || s.samplesMs.length > LIMITS.samples) return fail('samples-shape');
  for (const v of s.samplesMs) if (!inRange(v, 0, LIMITS.frameMsMax)) return fail('sample-shape');
  const targetFps = s.targetFps ?? 60;
  if (!inRange(targetFps, 10, 240)) return fail('fps-shape');
  const sorted = s.samplesMs.slice().sort((a, b) => a - b);
  const pct = p => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  const mean = sorted.reduce((a, v) => a + v, 0) / sorted.length;
  const budgetMs = 1000 / targetFps;
  const jank = sorted.filter(v => v > budgetMs * 2).length;
  const over = sorted.filter(v => v > budgetMs).length;
  const p95 = pct(0.95);
  return ok({
    count: sorted.length, meanMs: round4(mean), p50Ms: round4(pct(0.5)),
    p95Ms: round4(p95), p99Ms: round4(pct(0.99)), maxMs: round4(sorted[sorted.length - 1]),
    budgetMs: round4(budgetMs), overBudgetRatio: round4(over / sorted.length),
    jankRatio: round4(jank / sorted.length),
    stable: p95 <= budgetMs && jank === 0,
    verdict: p95 <= budgetMs ? 'stable' : (p95 <= budgetMs * 1.5 ? 'degrade-slight' : 'degrade-strong'),
  });
}

/* ---------------- dynamic resolution (hysteresis + PID) ---------------- */
// Deadband prevents oscillation; down-steps are larger/faster than up-steps;
// up-scaling is blocked during cooldown. PID state is carried in/out purely,
// integral clamped (anti-windup) so a long overload cannot overshoot later.
export function planDynamicResolution(input) {
  const s = snapObj(input);
  if (!s) return fail('input-shape');
  const minScale = s.minScale ?? 0.5, maxScale = s.maxScale ?? 1;
  if (!inRange(minScale, 0.25, 1) || !inRange(maxScale, minScale, 1.5)) return fail('scale-range-shape');
  if (!inRange(s.currentScale, minScale, maxScale)) return fail('current-scale-shape');
  if (!inRange(s.frameMsAvg, 0, LIMITS.frameMsMax)) return fail('frame-ms-shape');
  const targetMs = s.targetMs ?? 1000 / 60;
  if (!inRange(targetMs, 1, 100)) return fail('target-ms-shape');
  const deadband = s.deadbandRatio ?? 0.05;
  if (!inRange(deadband, 0, 0.3)) return fail('deadband-shape');
  const cooldownFrames = s.cooldownFrames ?? 30;
  const framesSinceChange = s.framesSinceChange ?? cooldownFrames;
  if (!inRange(cooldownFrames, 0, 100000) || !inRange(framesSinceChange, 0, 1000000)) return fail('cooldown-shape');
  const pid = s.pid ?? {};
  if (typeof pid !== 'object' || Array.isArray(pid)) return fail('pid-shape');
  const kp = pid.kp ?? 0.6, ki = pid.ki ?? 0.05, kd = pid.kd ?? 0.1;
  const integralIn = pid.integral ?? 0, prevError = pid.prevError ?? 0;
  if (![kp, ki, kd].every(v => inRange(v, 0, 10)) || !inRange(integralIn, -10, 10) || !inRange(prevError, -10, 10)) return fail('pid-shape');

  const error = (targetMs - s.frameMsAvg) / targetMs; // >0 headroom, <0 overload
  const integral = clamp(integralIn + error, -2, 2);
  const derivative = error - prevError;
  const control = kp * error + ki * integral + kd * derivative;
  let nextScale = s.currentScale, action = 'hold';
  if (Math.abs(error) <= deadband) {
    action = 'hold-deadband';
  } else if (error < 0) {
    const step = clamp(Math.abs(control) * 0.25, 0.02, 0.15);
    nextScale = clamp(s.currentScale - step, minScale, maxScale);
    action = nextScale < s.currentScale ? 'scale-down' : 'hold-floor';
  } else if (framesSinceChange < cooldownFrames) {
    action = 'hold-cooldown';
  } else {
    const step = clamp(control * 0.1, 0.01, 0.05);
    nextScale = clamp(s.currentScale + step, minScale, maxScale);
    action = nextScale > s.currentScale ? 'scale-up' : 'hold-ceiling';
  }
  return ok({
    action, currentScale: s.currentScale, nextScale: round4(nextScale),
    error: round4(error), control: round4(control),
    pid: Object.freeze({ kp, ki, kd, integral: round4(integral), prevError: round4(error) }),
    pixelRatioChange: round4((nextScale * nextScale) / (s.currentScale * s.currentScale)),
  });
}

/* ---------------- DPR / backing-store guard ---------------- */
export function planDpr(input) {
  const s = snapObj(input);
  if (!s) return fail('input-shape');
  const tierName = s.tier ?? 'mobile';
  const tier = tierOf(tierName);
  if (!tier) return fail('tier-shape');
  if (!inRange(s.cssWidth, 1, 10000) || !inRange(s.cssHeight, 1, 10000)) return fail('css-size-shape');
  if (!inRange(s.deviceDpr, 0.5, 5)) return fail('device-dpr-shape');
  const scale = s.scale ?? 1;
  if (!inRange(scale, 0.25, 1.5)) return fail('scale-shape');
  let dpr = Math.min(s.deviceDpr, tier.maxDpr) * scale;
  const pixelsAt = d => s.cssWidth * s.cssHeight * d * d;
  let cappedByPixels = false;
  if (pixelsAt(dpr) > tier.maxBackingPixels) {
    dpr = Math.sqrt(tier.maxBackingPixels / (s.cssWidth * s.cssHeight));
    cappedByPixels = true;
  }
  dpr = clamp(dpr, 0.5, tier.maxDpr);
  let backingWidth = Math.max(1, Math.round(s.cssWidth * dpr));
  let backingHeight = Math.max(1, Math.round(s.cssHeight * dpr));
  // Rounding can push integer pixels past the cap (390x854@DPR3 mobile:
  // 2,800,356 > 2,800,000). Re-check after integer conversion and shrink
  // the larger dimension until the cap holds exactly.
  while (backingWidth * backingHeight > tier.maxBackingPixels) {
    if (backingWidth >= backingHeight && backingWidth > 1) backingWidth -= 1;
    else if (backingHeight > 1) backingHeight -= 1;
    else break;
    cappedByPixels = true;
  }
  const backingPixels = backingWidth * backingHeight;
  return ok({
    tier: tierName, effectiveDpr: round4(dpr), backingWidth, backingHeight,
    backingPixels, cappedByPixels,
    // Double-buffered RGBA8 estimate; counts against the tier VRAM cap.
    backingBytes: backingPixels * 4 * 2,
    withinVram: backingPixels * 4 * 2 <= tier.vramBytes,
  });
}

/* ---------------- LOD anti-thrashing ---------------- */
// Downgrade (to coarser LOD) is immediate once clearly past a threshold;
// upgrade requires being inside threshold*(1-hysteresis) AND dwell elapsed,
// so an object hovering at a boundary cannot flip every frame.
export function planLodSwitch(input) {
  const s = snapObj(input);
  if (!s) return fail('input-shape');
  if (!Array.isArray(s.thresholds) || s.thresholds.length === 0 || s.thresholds.length > LIMITS.lodLevels) return fail('thresholds-shape');
  for (let i = 0; i < s.thresholds.length; i++) {
    if (!inRange(s.thresholds[i], 0.01, 100000)) return fail('threshold-shape');
    if (i > 0 && s.thresholds[i] <= s.thresholds[i - 1]) return fail('threshold-order');
  }
  if (!inRange(s.distance, 0, 1000000)) return fail('distance-shape');
  const maxLod = s.thresholds.length;
  if (!Number.isInteger(s.currentLod) || s.currentLod < 0 || s.currentLod > maxLod) return fail('current-lod-shape');
  const hysteresis = s.hysteresisRatio ?? 0.15;
  if (!inRange(hysteresis, 0, 0.9)) return fail('hysteresis-shape');
  const dwellMs = s.dwellMs ?? 250, msSinceSwitch = s.msSinceSwitch ?? dwellMs;
  if (!inRange(dwellMs, 0, 60000) || !inRange(msSinceSwitch, 0, 3600000)) return fail('dwell-shape');
  let ideal = 0;
  while (ideal < maxLod && s.distance > s.thresholds[ideal]) ideal++;
  let nextLod = s.currentLod, action = 'hold';
  if (ideal > s.currentLod) {
    nextLod = ideal; action = 'downgrade';
  } else if (ideal < s.currentLod) {
    const boundary = s.thresholds[s.currentLod - 1];
    if (s.distance > boundary * (1 - hysteresis)) action = 'hold-hysteresis';
    else if (msSinceSwitch < dwellMs) action = 'hold-dwell';
    else { nextLod = ideal; action = 'upgrade'; }
  }
  return ok({ action, currentLod: s.currentLod, nextLod, idealLod: ideal, switched: nextLod !== s.currentLod });
}

/* ---------------- streaming budget ---------------- */
// Select texture/geometry uploads within both the tier VRAM cap (#377:
// 96MB mobile-lite / 128MB mobile) and a per-frame upload budget, so a
// burst of new assets cannot hitch one frame. Deterministic order:
// priority desc, distance asc, id asc.
export function planStreamingBudget(input) {
  const s = snapObj(input);
  if (!s) return fail('input-shape');
  const tierName = s.tier ?? 'mobile';
  const tier = tierOf(tierName);
  if (!tier) return fail('tier-shape');
  const residentBytes = s.residentBytes ?? 0;
  if (!inRange(residentBytes, 0, LIMITS.bytesMax)) return fail('resident-shape');
  const frameBudget = s.frameUploadBudgetBytes ?? tier.uploadBytesPerFrame;
  if (!inRange(frameBudget, 0, LIMITS.bytesMax)) return fail('frame-budget-shape');
  if (!Array.isArray(s.items) || s.items.length > LIMITS.items) return fail('items-shape');
  const seen = new Set();
  for (const it of s.items) {
    if (!it || typeof it !== 'object' || typeof it.id !== 'string' || !ID_RE.test(it.id) || seen.has(it.id)) return fail('item-shape');
    if (it.kind !== 'texture' && it.kind !== 'geometry') return fail('item-kind-shape');
    if (!inRange(it.bytes, 1, LIMITS.bytesMax)) return fail('item-bytes-shape');
    if (it.priority !== undefined && !inRange(it.priority, 0, 1000)) return fail('item-priority-shape');
    if (it.distance !== undefined && !inRange(it.distance, 0, 1000000)) return fail('item-distance-shape');
    seen.add(it.id);
  }
  const sorted = s.items.slice().sort((a, b) =>
    ((b.priority ?? 0) - (a.priority ?? 0)) ||
    ((a.distance ?? 0) - (b.distance ?? 0)) ||
    (a.id < b.id ? -1 : 1));
  const vramRoom = Math.max(0, tier.vramBytes - residentBytes);
  const upload = [], deferred = [];
  let uploadBytes = 0;
  for (const it of sorted) {
    if (it.bytes > vramRoom) { deferred.push(Object.freeze({ id: it.id, reason: 'vram-cap' })); continue; }
    if (uploadBytes + it.bytes > frameBudget) { deferred.push(Object.freeze({ id: it.id, reason: 'frame-budget' })); continue; }
    if (uploadBytes + it.bytes > vramRoom) { deferred.push(Object.freeze({ id: it.id, reason: 'vram-cap' })); continue; }
    upload.push(it.id); uploadBytes += it.bytes;
  }
  return ok({
    tier: tierName, vramCapBytes: tier.vramBytes, residentBytes,
    vramRoomBytes: vramRoom, frameUploadBudgetBytes: frameBudget,
    upload: Object.freeze(upload), uploadBytes,
    deferred: Object.freeze(deferred),
    residentAfterBytes: residentBytes + uploadBytes,
    withinVram: residentBytes + uploadBytes <= tier.vramBytes,
  });
}

/* ---------------- GC-spike avoidance pooling ---------------- */
// Preallocate per-frame transient objects (vectors, matrices, hit results)
// once; reuse instead of allocating in the hot loop. Caps total pooled
// items/bytes so pooling itself cannot blow the mobile memory budget.
export function planPool(input) {
  const s = snapObj(input);
  if (!s || !Array.isArray(s.pools) || s.pools.length === 0 || s.pools.length > LIMITS.pools) return fail('pools-shape');
  const tierName = s.tier ?? 'mobile';
  const tier = tierOf(tierName);
  if (!tier) return fail('tier-shape');
  const seen = new Set();
  let totalItems = 0, totalBytes = 0;
  const plans = [];
  for (const p of s.pools) {
    if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !ID_RE.test(p.id) || seen.has(p.id)) return fail('pool-shape');
    if (!inRange(p.itemBytes, 1, MB)) return fail('pool-item-bytes-shape');
    if (!Number.isInteger(p.peakPerFrame) || p.peakPerFrame < 0 || p.peakPerFrame > LIMITS.poolItemsTotal) return fail('pool-peak-shape');
    const headroom = p.headroomRatio ?? 0.25;
    if (!inRange(headroom, 0, 2)) return fail('pool-headroom-shape');
    seen.add(p.id);
    const capacity = Math.ceil(p.peakPerFrame * (1 + headroom));
    totalItems += capacity; totalBytes += capacity * p.itemBytes;
    plans.push(Object.freeze({ id: p.id, capacity, bytes: capacity * p.itemBytes, peakPerFrame: p.peakPerFrame }));
  }
  if (totalItems > LIMITS.poolItemsTotal) return fail('pool-capacity-exceeded', { totalItems });
  // Pool memory is capped at 1/8 of tier VRAM as a planning hypothesis.
  const poolByteCap = Math.floor(tier.vramBytes / 8);
  return ok({
    tier: tierName, plans: Object.freeze(plans), totalItems, totalBytes,
    poolByteCap, withinCap: totalBytes <= poolByteCap,
    allocationsPerFrameAfterWarmup: 0,
  });
}

/* ---------------- thermal / battery degradation ---------------- */
const THERMAL_STEPS = Object.freeze({
  nominal: Object.freeze({ level: 0, scaleFactor: 1, lodBias: 0, shadow: 'full', postfx: 'full', targetFps: 60 }),
  fair: Object.freeze({ level: 1, scaleFactor: 0.9, lodBias: 0, shadow: 'full', postfx: 'reduced', targetFps: 60 }),
  serious: Object.freeze({ level: 2, scaleFactor: 0.75, lodBias: 1, shadow: 'half', postfx: 'off', targetFps: 30 }),
  critical: Object.freeze({ level: 3, scaleFactor: 0.6, lodBias: 2, shadow: 'off', postfx: 'off', targetFps: 30 }),
});
export function planThermalDegrade(input) {
  const s = snapObj(input);
  if (!s || typeof s.thermalState !== 'string' || !Object.hasOwn(THERMAL_STEPS, s.thermalState)) return fail('thermal-shape');
  const batteryPct = s.batteryPct ?? 100;
  if (!inRange(batteryPct, 0, 100)) return fail('battery-shape');
  if (s.charging !== undefined && typeof s.charging !== 'boolean') return fail('charging-shape');
  let step = THERMAL_STEPS[s.thermalState];
  let batteryForced = false;
  // Low battery while not charging forces at least the 'serious' step.
  if (!s.charging && batteryPct <= 15 && step.level < 2) { step = THERMAL_STEPS.serious; batteryForced = true; }
  return ok({ thermalState: s.thermalState, batteryPct, batteryForced, ...step });
}

/* ---------------- 390px mobile / iPhone Safari guard ---------------- */
export function planMobileGuard(input) {
  const s = snapObj(input);
  if (!s) return fail('input-shape');
  const tierName = s.tier ?? 'mobile';
  const tier = tierOf(tierName);
  if (!tier || tierName === 'desktop') return fail('tier-shape');
  if (!inRange(s.cssWidth, 1, 10000) || !inRange(s.cssHeight, 1, 10000)) return fail('css-size-shape');
  if (!inRange(s.deviceDpr, 0.5, 5)) return fail('device-dpr-shape');
  const drawCalls = s.drawCalls ?? 0, triangles = s.triangles ?? 0, textureBytes = s.textureBytes ?? 0;
  if (!inRange(drawCalls, 0, 100000) || !inRange(triangles, 0, 100000000) || !inRange(textureBytes, 0, LIMITS.bytesMax)) return fail('scene-shape');
  const dpr = planDpr({ tier: tierName, cssWidth: s.cssWidth, cssHeight: s.cssHeight, deviceDpr: s.deviceDpr, scale: s.scale ?? 1 });
  if (!dpr.ok) return dpr;
  const violations = [];
  if (drawCalls > tier.drawCalls) violations.push('draw-calls');
  if (triangles > tier.triangles) violations.push('triangles');
  if (textureBytes + dpr.backingBytes > tier.vramBytes) violations.push('vram');
  return ok({
    tier: tierName, cssWidth: s.cssWidth, narrowViewport: s.cssWidth <= 430,
    effectiveDpr: dpr.effectiveDpr, backingWidth: dpr.backingWidth, backingHeight: dpr.backingHeight,
    budgets: Object.freeze({ drawCalls: tier.drawCalls, triangles: tier.triangles, vramBytes: tier.vramBytes }),
    usage: Object.freeze({ drawCalls, triangles, vramBytes: textureBytes + dpr.backingBytes }),
    violations: Object.freeze(violations),
    withinBudget: violations.length === 0,
  });
}

/* ---------------- frame pacing ---------------- */
// Present on an integer vsync divisor so frame intervals stay even
// (e.g. 30fps on a 60Hz display = every 2nd refresh, never 1/3 cadence).
export function planFramePacing(input) {
  const s = snapObj(input);
  if (!s) return fail('input-shape');
  if (!inRange(s.refreshHz, 24, 480)) return fail('refresh-shape');
  if (!inRange(s.targetFps, 10, 480)) return fail('fps-shape');
  const divisor = Math.max(1, Math.round(s.refreshHz / s.targetFps));
  const presentedFps = s.refreshHz / divisor;
  return ok({
    refreshHz: s.refreshHz, targetFps: s.targetFps, vsyncDivisor: divisor,
    presentedFps: round4(presentedFps), frameIntervalMs: round4(1000 / presentedFps),
    exact: Math.abs(presentedFps - s.targetFps) < 0.01,
  });
}

/* ---------------- combined stabilizer plan ---------------- */
// One-call plan the renderer can apply per adjustment window: analyze,
// resolve dynamic scale, then DPR + thermal caps compose multiplicatively
// with the most restrictive factor winning.
export function planStabilizer(input) {
  const s = snapObj(input);
  if (!s) return fail('input-shape');
  const tierName = s.tier ?? 'mobile';
  if (!tierOf(tierName)) return fail('tier-shape');
  const thermal = planThermalDegrade({ thermalState: s.thermalState ?? 'nominal', batteryPct: s.batteryPct ?? 100, charging: s.charging ?? false });
  if (!thermal.ok) return thermal;
  const dyn = planDynamicResolution({
    currentScale: s.currentScale ?? 1, frameMsAvg: s.frameMsAvg,
    targetMs: 1000 / thermal.targetFps, minScale: s.minScale, maxScale: s.maxScale,
    cooldownFrames: s.cooldownFrames, framesSinceChange: s.framesSinceChange, pid: s.pid,
  });
  if (!dyn.ok) return dyn;
  const effectiveScale = round4(clamp(dyn.nextScale * thermal.scaleFactor, 0.25, 1.5));
  return ok({
    tier: tierName, action: dyn.action, nextScale: dyn.nextScale,
    thermalLevel: thermal.level, thermalScaleFactor: thermal.scaleFactor,
    effectiveScale, targetFps: thermal.targetFps, lodBias: thermal.lodBias,
    shadow: thermal.shadow, postfx: thermal.postfx, pid: dyn.pid,
  });
}
