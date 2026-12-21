// Dark Muse Engine v1.4.0 — NPC / monster AI behavior layer (v49 naming)
// Pure deterministic decision logic: utility AI scoring, behavior-tree
// evaluation, aggro/threat decay, flock steering decisions, boss phase
// guards, dynamic difficulty caps, seeded action choice, NPC schedules,
// perception states, and AI tick budgeting. This layer decides; movement
// execution and collision avoidance (DarkChoco ORCA, PR #368) stay in the
// DarkChoco engine. No DOM, no Math.random. Numbers are test hypotheses
// until integrated and verified on a real device.
export const ENGINE_VERSION = '1.4.0';
export const MODULE_ID = 'dark_muse_ai';
export const MODULE_VERSION = ENGINE_VERSION;
// DarkChoco integration spec (PR #1 comment 7915776003): pure block,
// deps injected by caller, no direct imports (THREE included).
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const LIMITS = Object.freeze({
  actions: 64, considerations: 16, treeNodes: 512, treeDepth: 32,
  aggroEntries: 128, neighbors: 128, phases: 16, scheduleBlocks: 48,
  agents: 4096, threatMax: 1e9, coordMax: 1e6,
  difficultyCapPct: 15, difficultyStepPct: 5,
});
const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,127}$/;
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const finite = v => typeof v === 'number' && Number.isFinite(v);
const inRange = (v, lo, hi) => finite(v) && v >= lo && v <= hi;
const isId = v => typeof v === 'string' && ID_RE.test(v);
const round6 = v => Math.round(v * 1e6) / 1e6;

// Descriptor-only snapshot: never executes getters, rejects sparse arrays,
// accessor properties, prototype keys, cycles, and non-finite numbers.
function snapshot(value, depth = 0, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'object' || depth > LIMITS.treeDepth + 8 || seen.has(value)) return undefined;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > LIMITS.agents) return undefined;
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
const snapInput = input => {
  const s = snapshot(input);
  return (s && typeof s === 'object' && !Array.isArray(s)) ? s : null;
};

// --- Utility AI -----------------------------------------------------------
// Each action scores as the weighted geometric mean of its consideration
// curves, so one zero consideration vetoes the action. Ties break by id,
// keeping the choice deterministic for identical inputs.
const CURVES = Object.freeze({
  linear: v => v,
  inverse: v => 1 - v,
  quadratic: v => v * v,
  sqrt: v => Math.sqrt(v),
  sigmoid: v => 1 / (1 + Math.exp(-10 * (v - 0.5))),
});
export function scoreUtility(input) {
  const s = snapInput(input); if (!s) return fail('input-shape');
  const actions = s.actions;
  if (!Array.isArray(actions) || actions.length === 0 || actions.length > LIMITS.actions) return fail('actions-shape');
  const seen = new Set(); const scored = [];
  for (const a of actions) {
    if (!a || typeof a !== 'object' || !isId(a.id) || seen.has(a.id)) return fail('action-id');
    seen.add(a.id);
    const cons = a.considerations;
    if (!Array.isArray(cons) || cons.length === 0 || cons.length > LIMITS.considerations) return fail('considerations-shape');
    let logSum = 0; let weightSum = 0; let veto = false;
    for (const c of cons) {
      if (!c || typeof c !== 'object' || !inRange(c.value, 0, 1)) return fail('consideration-value');
      const weight = c.weight === undefined ? 1 : c.weight;
      if (!inRange(weight, 0, 100) || weight === 0) return fail('consideration-weight');
      const curve = c.curve === undefined ? 'linear' : c.curve;
      if (typeof curve !== 'string' || !Object.prototype.hasOwnProperty.call(CURVES, curve)) return fail('consideration-curve');
      const v = clamp(CURVES[curve](c.value), 0, 1);
      if (v === 0) veto = true;
      logSum += weight * Math.log(Math.max(v, 1e-12));
      weightSum += weight;
    }
    const score = veto ? 0 : Math.exp(logSum / weightSum);
    scored.push(Object.freeze({ id: a.id, score: round6(score) }));
  }
  scored.sort((x, y) => (y.score - x.score) || (x.id < y.id ? -1 : 1));
  return ok({ ranked: Object.freeze(scored), chosen: scored[0].id, chosenScore: scored[0].score });
}

// --- Behavior tree evaluation ---------------------------------------------
// Node kinds: selector (first success/running wins), sequence (first
// failure/running stops), condition (leaf from status map), action (leaf).
// Evaluation is pure: leaf outcomes come from the caller's status map.
export function planBehaviorTree(input) {
  const s = snapInput(input); if (!s) return fail('input-shape');
  const statuses = s.statuses === undefined ? {} : s.statuses;
  if (!statuses || typeof statuses !== 'object' || Array.isArray(statuses)) return fail('statuses-shape');
  for (const k of Object.keys(statuses)) {
    if (!['success', 'failure', 'running'].includes(statuses[k])) return fail('status-value');
  }
  const budget = s.budget === undefined ? LIMITS.treeNodes : s.budget;
  if (!Number.isInteger(budget) || budget < 1 || budget > LIMITS.treeNodes) return fail('budget-shape');
  const ids = new Set(); let visited = 0;
  const evaluate = (node, depth) => {
    if (depth > LIMITS.treeDepth) return { error: 'tree-depth' };
    if (!node || typeof node !== 'object' || Array.isArray(node) || !isId(node.id) || ids.has(node.id)) return { error: 'node-id' };
    ids.add(node.id);
    visited += 1;
    if (visited > budget) return { error: 'budget-exceeded' };
    if (node.kind === 'condition' || node.kind === 'action') {
      const st = statuses[node.id];
      if (st === undefined) return { error: 'status-missing' };
      return { status: st, leaf: node.id };
    }
    if (node.kind !== 'selector' && node.kind !== 'sequence') return { error: 'node-kind' };
    const children = node.children;
    if (!Array.isArray(children) || children.length === 0 || children.length > LIMITS.actions) return { error: 'children-shape' };
    let lastLeaf = null;
    for (const child of children) {
      const r = evaluate(child, depth + 1);
      if (r.error) return r;
      lastLeaf = r.leaf;
      if (node.kind === 'selector' && r.status !== 'failure') return { status: r.status, leaf: r.leaf };
      if (node.kind === 'sequence' && r.status !== 'success') return { status: r.status, leaf: r.leaf };
    }
    return { status: node.kind === 'selector' ? 'failure' : 'success', leaf: lastLeaf };
  };
  const r = evaluate(s.tree, 0);
  if (r.error) return fail(r.error, { visited });
  return ok({ status: r.status, activeLeaf: r.leaf, visited });
}

// --- Aggro / threat table ---------------------------------------------------
// Threat decays with a half-life; a challenger must beat the current
// target by the hysteresis margin to steal aggro (no flip-flopping).
// No positive effective threat means no hostile target: return
// targetId null with state 'idle' instead of picking a zero-threat entry.
export function planAggro(input) {
  const s = snapInput(input); if (!s) return fail('input-shape');
  const entries = s.entries;
  if (!Array.isArray(entries) || entries.length === 0 || entries.length > LIMITS.aggroEntries) return fail('entries-shape');
  const halfLife = s.halfLifeSec === undefined ? 10 : s.halfLifeSec;
  if (!inRange(halfLife, 0.1, 3600)) return fail('half-life-shape');
  const margin = s.hysteresisPct === undefined ? 10 : s.hysteresisPct;
  if (!inRange(margin, 0, 100)) return fail('hysteresis-shape');
  const current = s.currentTargetId === undefined ? null : s.currentTargetId;
  if (current !== null && !isId(current)) return fail('current-shape');
  const seen = new Set(); const table = [];
  for (const e of entries) {
    if (!e || typeof e !== 'object' || !isId(e.targetId) || seen.has(e.targetId)) return fail('entry-id');
    seen.add(e.targetId);
    if (!inRange(e.threat, 0, LIMITS.threatMax)) return fail('threat-shape');
    const ago = e.lastHitAgoSec === undefined ? 0 : e.lastHitAgoSec;
    if (!inRange(ago, 0, 86400)) return fail('ago-shape');
    const taunt = e.tauntMultiplier === undefined ? 1 : e.tauntMultiplier;
    if (!inRange(taunt, 1, 10)) return fail('taunt-shape');
    const decayed = e.threat * Math.pow(0.5, ago / halfLife) * taunt;
    table.push(Object.freeze({ targetId: e.targetId, effectiveThreat: round6(Math.min(decayed, LIMITS.threatMax)) }));
  }
  table.sort((x, y) => (y.effectiveThreat - x.effectiveThreat) || (x.targetId < y.targetId ? -1 : 1));
  if (table[0].effectiveThreat <= 0) {
    return ok({ targetId: null, state: 'idle', table: Object.freeze(table), switched: current !== null });
  }
  let target = table[0];
  if (current !== null && target.targetId !== current) {
    const cur = table.find(t => t.targetId === current);
    if (cur && target.effectiveThreat <= cur.effectiveThreat * (1 + margin / 100)) target = cur;
  }
  return ok({ targetId: target.targetId, state: 'combat', table: Object.freeze(table), switched: current !== null && target.targetId !== current });
}

// --- Flock steering decision ------------------------------------------------
// Separation/alignment/cohesion weights only; collision-free execution is
// DarkChoco ORCA (#368). Output vector magnitude is capped.
export function planFlockDecision(input) {
  const s = snapInput(input); if (!s) return fail('input-shape');
  const self = s.self; const neighbors = s.neighbors;
  if (!self || typeof self !== 'object' || !inRange(self.x, -LIMITS.coordMax, LIMITS.coordMax) || !inRange(self.y, -LIMITS.coordMax, LIMITS.coordMax)) return fail('self-shape');
  if (!Array.isArray(neighbors) || neighbors.length > LIMITS.neighbors) return fail('neighbors-shape');
  const radius = s.radius === undefined ? 3 : s.radius;
  if (!inRange(radius, 0.1, 1000)) return fail('radius-shape');
  const maxForce = s.maxForce === undefined ? 1 : s.maxForce;
  if (!inRange(maxForce, 0.01, 1000)) return fail('max-force-shape');
  const w = { separation: 1.5, alignment: 1, cohesion: 1 };
  if (s.weights !== undefined) {
    if (!s.weights || typeof s.weights !== 'object') return fail('weights-shape');
    for (const k of Object.keys(w)) {
      if (s.weights[k] !== undefined) {
        if (!inRange(s.weights[k], 0, 10)) return fail('weights-value');
        w[k] = s.weights[k];
      }
    }
  }
  let sepX = 0; let sepY = 0; let aliX = 0; let aliY = 0; let cohX = 0; let cohY = 0; let count = 0;
  for (const n of neighbors) {
    if (!n || typeof n !== 'object' || !inRange(n.x, -LIMITS.coordMax, LIMITS.coordMax) || !inRange(n.y, -LIMITS.coordMax, LIMITS.coordMax)) return fail('neighbor-shape');
    const vx = n.vx === undefined ? 0 : n.vx; const vy = n.vy === undefined ? 0 : n.vy;
    if (!inRange(vx, -1000, 1000) || !inRange(vy, -1000, 1000)) return fail('neighbor-velocity');
    const dx = self.x - n.x; const dy = self.y - n.y;
    const dist = Math.hypot(dx, dy);
    if (dist === 0 || dist > radius) continue;
    count += 1;
    sepX += (dx / dist) * (1 - dist / radius);
    sepY += (dy / dist) * (1 - dist / radius);
    aliX += vx; aliY += vy; cohX += n.x; cohY += n.y;
  }
  if (count === 0) return ok({ steerX: 0, steerY: 0, neighborsInRadius: 0 });
  let x = w.separation * sepX + w.alignment * (aliX / count) + w.cohesion * ((cohX / count - self.x) / radius);
  let y = w.separation * sepY + w.alignment * (aliY / count) + w.cohesion * ((cohY / count - self.y) / radius);
  const mag = Math.hypot(x, y);
  if (mag > maxForce) { x = x / mag * maxForce; y = y / mag * maxForce; }
  return ok({ steerX: round6(x), steerY: round6(y), neighborsInRadius: count });
}

// --- Boss phase guard ---------------------------------------------------------
// Phases advance forward only, one transition per call unless allowSkip;
// enrage is a separate timed flag, never a phase regression.
export function planBossPhase(input) {
  const s = snapInput(input); if (!s) return fail('input-shape');
  if (!inRange(s.hpPct, 0, 100)) return fail('hp-shape');
  const thresholds = s.thresholds;
  if (!Array.isArray(thresholds) || thresholds.length === 0 || thresholds.length > LIMITS.phases) return fail('thresholds-shape');
  for (let i = 0; i < thresholds.length; i++) {
    if (!inRange(thresholds[i], 0, 100)) return fail('threshold-value');
    if (i > 0 && thresholds[i] >= thresholds[i - 1]) return fail('threshold-order');
  }
  const current = s.currentPhase === undefined ? 0 : s.currentPhase;
  if (!Number.isInteger(current) || current < 0 || current > thresholds.length) return fail('phase-shape');
  const allowSkip = s.allowSkip === undefined ? false : s.allowSkip;
  if (typeof allowSkip !== 'boolean') return fail('skip-shape');
  const elapsed = s.elapsedSec === undefined ? 0 : s.elapsedSec;
  const enrageAt = s.enrageAtSec === undefined ? null : s.enrageAtSec;
  if (!inRange(elapsed, 0, 86400) || (enrageAt !== null && !inRange(enrageAt, 1, 86400))) return fail('timer-shape');
  let desired = 0;
  for (const t of thresholds) if (s.hpPct <= t) desired += 1;
  let next = current;
  if (desired > current) next = allowSkip ? desired : current + 1;
  return ok({
    phase: next, transitioned: next !== current, desiredPhase: desired,
    enraged: enrageAt !== null && elapsed >= enrageAt,
    invulnerableDuringTransition: next !== current,
  });
}

// --- Dynamic difficulty (rubber-banding with hard caps) ---------------------
export function planDynamicDifficulty(input) {
  const s = snapInput(input); if (!s) return fail('input-shape');
  if (!Number.isInteger(s.recentDeaths) || s.recentDeaths < 0 || s.recentDeaths > 1000) return fail('deaths-shape');
  if (!inRange(s.clearTimeRatio, 0.1, 10)) return fail('clear-ratio-shape');
  const currentAdj = s.currentAdjPct === undefined ? 0 : s.currentAdjPct;
  if (!inRange(currentAdj, -LIMITS.difficultyCapPct, LIMITS.difficultyCapPct)) return fail('current-adj-shape');
  // Struggling (deaths, slow clears) eases off; cruising tightens slightly.
  let target = 0;
  target -= Math.min(s.recentDeaths, 5) * 2;
  if (s.clearTimeRatio > 1.5) target -= 5;
  else if (s.clearTimeRatio < 0.7 && s.recentDeaths === 0) target += 5;
  target = clamp(target, -LIMITS.difficultyCapPct, LIMITS.difficultyCapPct);
  const stepped = clamp(target, currentAdj - LIMITS.difficultyStepPct, currentAdj + LIMITS.difficultyStepPct);
  return ok({ adjPct: round6(stepped), targetPct: target, capped: stepped !== target });
}

// --- Deterministic seeded choice (xorshift32) --------------------------------
export function pickSeededAction(input) {
  const s = snapInput(input); if (!s) return fail('input-shape');
  if (!Number.isInteger(s.seed) || s.seed < 0 || s.seed > 0xFFFFFFFF) return fail('seed-shape');
  const actions = s.actions;
  if (!Array.isArray(actions) || actions.length === 0 || actions.length > LIMITS.actions) return fail('actions-shape');
  const seen = new Set(); let total = 0;
  for (const a of actions) {
    if (!a || typeof a !== 'object' || !isId(a.id) || seen.has(a.id)) return fail('action-id');
    seen.add(a.id);
    if (!inRange(a.weight, 0, 1e6) || a.weight === 0) return fail('weight-shape');
    total += a.weight;
  }
  let x = (s.seed === 0 ? 0x9E3779B9 : s.seed) >>> 0;
  x ^= (x << 13) >>> 0; x >>>= 0;
  x ^= x >>> 17;
  x ^= (x << 5) >>> 0; x >>>= 0;
  const roll = (x / 0x100000000) * total;
  let acc = 0; let chosen = actions[actions.length - 1].id;
  for (const a of actions) { acc += a.weight; if (roll < acc) { chosen = a.id; break; } }
  return ok({ chosen, nextSeed: x, roll: round6(roll / total) });
}

// --- NPC daily schedule ---------------------------------------------------------
export function planNpcSchedule(input) {
  const s = snapInput(input); if (!s) return fail('input-shape');
  if (!inRange(s.hour, 0, 24) || s.hour === 24) return fail('hour-shape');
  const blocks = s.blocks;
  if (!Array.isArray(blocks) || blocks.length === 0 || blocks.length > LIMITS.scheduleBlocks) return fail('blocks-shape');
  const seen = new Set();
  for (const b of blocks) {
    if (!b || typeof b !== 'object' || !isId(b.activity) || seen.has(b.activity)) return fail('block-id');
    seen.add(b.activity);
    if (!inRange(b.fromHour, 0, 24) || !inRange(b.toHour, 0, 24) || b.fromHour === b.toHour) return fail('block-hours');
  }
  const inBlock = b => (b.fromHour < b.toHour
    ? (s.hour >= b.fromHour && s.hour < b.toHour)
    : (s.hour >= b.fromHour || s.hour < b.toHour));
  const current = blocks.find(inBlock);
  if (!current) return fail('schedule-gap');
  let nextIn = 24; let nextActivity = null;
  for (const b of blocks) {
    if (b === current) continue;
    const delta = ((b.fromHour - s.hour) % 24 + 24) % 24;
    if (delta > 0 && delta < nextIn) { nextIn = delta; nextActivity = b.activity; }
  }
  return ok({ activity: current.activity, nextActivity, nextInHours: nextActivity === null ? null : round6(nextIn) });
}

// --- Perception state -------------------------------------------------------------
export function planPerception(input) {
  const s = snapInput(input); if (!s) return fail('input-shape');
  if (!inRange(s.distance, 0, 10000)) return fail('distance-shape');
  if (!inRange(s.angleDiffDeg, 0, 180)) return fail('angle-shape');
  const sightRange = s.sightRange === undefined ? 20 : s.sightRange;
  const fovHalf = s.fovHalfDeg === undefined ? 60 : s.fovHalfDeg;
  const alertness = s.alertness === undefined ? 0 : s.alertness;
  if (!inRange(sightRange, 1, 1000) || !inRange(fovHalf, 1, 180) || !inRange(alertness, 0, 1)) return fail('perception-shape');
  const closeRange = sightRange * 0.25;
  let state = 'unaware'; let gain = 0;
  if (s.distance <= closeRange) { state = 'alert'; gain = 1; }
  else if (s.distance <= sightRange && s.angleDiffDeg <= fovHalf) {
    gain = round6((1 - s.distance / sightRange) * (1 - s.angleDiffDeg / (fovHalf * 2)));
    state = (alertness + gain >= 1) ? 'alert' : 'suspicious';
  }
  return ok({ state, alertnessGain: gain, nextAlertness: round6(clamp(alertness + gain, 0, 1)) });
}

// --- AI tick budget (stagger decisions across frames) ------------------------------
export function planAiBudget(input) {
  const s = snapInput(input); if (!s) return fail('input-shape');
  if (!Number.isInteger(s.agentCount) || s.agentCount < 0 || s.agentCount > LIMITS.agents) return fail('agent-shape');
  const tier = s.tier === undefined ? 'mobile' : s.tier;
  if (!['mobile', 'desktop'].includes(tier)) return fail('tier-shape');
  const perFrameCap = tier === 'mobile' ? 32 : 128;
  const groups = Math.max(1, Math.ceil(s.agentCount / perFrameCap));
  return ok({
    perFrameCap, groups,
    decisionsPerFrame: Math.min(s.agentCount, perFrameCap),
    // Agent i decides on frames where frame % groups === i % groups.
    phaseOf: 'index-mod-groups',
    fullCycleFrames: groups,
  });
}
