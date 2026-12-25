// Dark Muse Engine v3.3.1 — combat intelligence layer (v49 naming per
// DarkChoco integration spec). Adaptive enemy AI planning, boss pattern
// learning guards, party role coordination, and combat telegraph
// readability checks. Pure logic plans only: no rendering, no payout,
// no main-game wiring. Adaptation is capped so difficulty can never
// rubber-band beyond the approved band, and telegraphs that a player
// cannot read in time are rejected fail-closed.
// Pure logic, no DOM, no Math.random, import 0: merging changes no game
// behavior until staged wiring.
export const ENGINE_VERSION = '3.3.1';
export const MODULE_ID = 'dark_muse_combat';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const LIMITS = Object.freeze({
  enemies: 128, party: 8, patterns: 256, observations: 4096, elements: 4096,
  adaptBandPct: 15, adaptStepPct: 5,
  minTelegraphMs: 600, maxTelegraphMs: 5000, reactionMs: 250,
  minContrastRatio: 3, maxSimultaneousTelegraphs: 3,
  bossLearnMinSamples: 5, bossCounterCapPct: 30,
});
export const ROLES = Object.freeze(['tank', 'damage', 'healer', 'support']);
export const STANCES = Object.freeze(['aggressive', 'balanced', 'defensive', 'retreat']);

const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_./-]{0,255}$/;
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });
const round4 = (n) => Math.round(n * 10000) / 10000;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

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
      return Object.freeze(out);
    }
    const keys = Object.keys(value);
    if (keys.length > LIMITS.elements) return undefined;
    const out = {};
    for (const k of keys) {
      if (BAD_KEYS.has(k)) return undefined;
      const d = Object.getOwnPropertyDescriptor(value, k);
      if (!d || !('value' in d)) return undefined;
      const v = snapshot(d.value, depth + 1, seen);
      if (v === undefined && d.value !== undefined) return undefined;
      out[k] = v;
    }
    return Object.freeze(out);
  } catch { return undefined; } finally { seen.delete(value); }
}
const isId = (v) => typeof v === 'string' && ID_RE.test(v);
const isPct = (v) => typeof v === 'number' && v >= 0 && v <= 100;

// ---------------------------------------------------------------------------
// 1. Adaptive enemy AI: stance + aggression adjustment from observed
// player performance. Adjustment is step-capped and band-capped
// (±15%) so adaptation can never become unfair rubber-banding.
// Zero observations = no adaptation (evidence required).
// ---------------------------------------------------------------------------
export function planAdaptiveEnemy(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { enemyId, baseAggressionPct, observations } = s;
  if (!isId(enemyId)) return fail('invalid-enemy-id');
  if (!isPct(baseAggressionPct)) return fail('invalid-base-aggression');
  if (!Array.isArray(observations) || observations.length > LIMITS.observations) return fail('invalid-observations');
  if (observations.length === 0) {
    return ok({ enemyId, stance: 'balanced', aggressionPct: baseAggressionPct, adjustmentPct: 0, adapted: false, reason: 'no-observations' });
  }
  let playerWins = 0; let playerLosses = 0; let playerHpLeftSum = 0;
  for (const o of observations) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return fail('invalid-observation');
    if (o.outcome !== 'player-win' && o.outcome !== 'player-loss') return fail('invalid-outcome');
    if (!isPct(o.playerHpLeftPct)) return fail('invalid-player-hp');
    if (o.outcome === 'player-win') playerWins++; else playerLosses++;
    playerHpLeftSum += o.playerHpLeftPct;
  }
  const total = playerWins + playerLosses;
  const winRatePct = (playerWins / total) * 100;
  const avgHpLeftPct = playerHpLeftSum / total;
  // Player dominating (high win rate + high HP left) -> raise aggression;
  // player struggling -> lower it. One step per plan, band-capped total.
  let step = 0;
  if (winRatePct >= 70 && avgHpLeftPct >= 50) step = LIMITS.adaptStepPct;
  else if (winRatePct <= 30 || avgHpLeftPct <= 15) step = -LIMITS.adaptStepPct;
  const currentAdj = typeof s.currentAdjustmentPct === 'number' ? s.currentAdjustmentPct : 0;
  if (!Number.isFinite(currentAdj) || Math.abs(currentAdj) > LIMITS.adaptBandPct) return fail('invalid-current-adjustment');
  const adjustmentPct = clamp(currentAdj + step, -LIMITS.adaptBandPct, LIMITS.adaptBandPct);
  const aggressionPct = round4(clamp(baseAggressionPct * (1 + adjustmentPct / 100), 0, 100));
  const stance = adjustmentPct >= 10 ? 'aggressive' : adjustmentPct <= -10 ? 'defensive' : 'balanced';
  return ok({
    enemyId, stance, aggressionPct, adjustmentPct,
    adapted: step !== 0, winRatePct: round4(winRatePct), avgHpLeftPct: round4(avgHpLeftPct),
    samples: total,
  });
}

// ---------------------------------------------------------------------------
// 2. Boss pattern learning guard: the boss may counter a repeated player
// tactic only with enough samples, and the counter strength is capped.
// Learning never reads inputs the player has not actually used, and a
// single observation can never trigger a counter (no mind-reading).
// ---------------------------------------------------------------------------
export function planBossCounter(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { bossId, tacticCounts } = s;
  if (!isId(bossId)) return fail('invalid-boss-id');
  if (!tacticCounts || typeof tacticCounts !== 'object' || Array.isArray(tacticCounts)) return fail('invalid-tactic-counts');
  const entries = Object.entries(tacticCounts);
  if (entries.length === 0 || entries.length > LIMITS.patterns) return fail('invalid-tactic-counts');
  let total = 0; let topTactic = null; let topCount = 0;
  for (const [tactic, count] of entries) {
    if (!isId(tactic)) return fail('invalid-tactic-id');
    if (!Number.isSafeInteger(count) || count < 0) return fail('invalid-tactic-count');
    total += count;
    if (count > topCount) { topCount = count; topTactic = tactic; }
  }
  if (total < LIMITS.bossLearnMinSamples) {
    return ok({ bossId, counter: null, reason: 'insufficient-samples', samples: total, minSamples: LIMITS.bossLearnMinSamples });
  }
  const dominancePct = (topCount / total) * 100;
  if (dominancePct < 50) {
    return ok({ bossId, counter: null, reason: 'no-dominant-tactic', samples: total, dominancePct: round4(dominancePct) });
  }
  const counterStrengthPct = round4(clamp((dominancePct - 50) * 1.2, 0, LIMITS.bossCounterCapPct));
  return ok({
    bossId,
    counter: Object.freeze({ tactic: topTactic, strengthPct: counterStrengthPct, capped: counterStrengthPct >= LIMITS.bossCounterCapPct }),
    samples: total, dominancePct: round4(dominancePct),
  });
}

// ---------------------------------------------------------------------------
// 3. Party role coordination: assign focus target and role duties.
// Exactly one focus target (lowest HP hostile unless taunted), healer
// duty switches to emergency heal below HP threshold, duplicate member
// ids and unknown roles are rejected.
// ---------------------------------------------------------------------------
export function planPartyCoordination(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { members, hostiles } = s;
  if (!Array.isArray(members) || members.length === 0 || members.length > LIMITS.party) return fail('invalid-members');
  if (!Array.isArray(hostiles) || hostiles.length > LIMITS.enemies) return fail('invalid-hostiles');
  const memberIds = new Set();
  for (const m of members) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return fail('invalid-member');
    if (!isId(m.id) || memberIds.has(m.id)) return fail('invalid-member-id');
    memberIds.add(m.id);
    if (!ROLES.includes(m.role)) return fail('invalid-role');
    if (!isPct(m.hpPct)) return fail('invalid-member-hp');
  }
  const hostileIds = new Set();
  let focus = null;
  for (const h of hostiles) {
    if (!h || typeof h !== 'object' || Array.isArray(h)) return fail('invalid-hostile');
    if (!isId(h.id) || hostileIds.has(h.id)) return fail('invalid-hostile-id');
    hostileIds.add(h.id);
    if (!isPct(h.hpPct)) return fail('invalid-hostile-hp');
    if (h.tauntedBy !== undefined && !memberIds.has(h.tauntedBy)) return fail('invalid-taunt');
    if (h.hpPct > 0 && (focus === null || h.hpPct < focus.hpPct)) focus = h;
  }
  const lowestMember = members.reduce((a, b) => (b.hpPct < a.hpPct ? b : a));
  const duties = members.map((m) => {
    let duty = 'hold';
    if (m.role === 'tank') duty = focus ? 'taunt-focus' : 'guard';
    else if (m.role === 'damage') duty = focus ? 'attack-focus' : 'hold';
    else if (m.role === 'healer') duty = lowestMember.hpPct < 35 ? 'emergency-heal' : 'sustain';
    else if (m.role === 'support') duty = focus ? 'debuff-focus' : 'buff-party';
    return Object.freeze({ memberId: m.id, role: m.role, duty, targetId: duty === 'emergency-heal' ? lowestMember.id : (focus ? focus.id : null) });
  });
  return ok({ focusTargetId: focus ? focus.id : null, duties: Object.freeze(duties) });
}

// ---------------------------------------------------------------------------
// 4. Telegraph readability: a telegraph must give the player reaction
// time plus a readable window, enough contrast, and the screen may not
// stack more simultaneous telegraphs than a player can track.
// Unreadable telegraphs are rejected, never silently shipped.
//
// Zero telegraphs is NOT readable by default: an empty list is
// indistinguishable from a required telegraph that was dropped before
// display. It passes only when the caller explicitly declares the
// pattern needs no telegraph (noTelegraphNeeded: true, equivalently
// telegraphRequired: false). Callers may also name the patterns that
// must be telegraphed via requiredPatternIds; each must be covered by
// a telegraph whose patternId (or id, when patternId is absent)
// matches, otherwise that pattern is reported missing even when other
// telegraphs are present. An empty requiredPatternIds list alone is
// not an exemption. Contradictory or non-boolean declarations fail
// closed instead of being guessed at.
// ---------------------------------------------------------------------------
export function auditTelegraphs(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { telegraphs, noTelegraphNeeded, telegraphRequired, requiredPatternIds } = s;
  if (!Array.isArray(telegraphs) || telegraphs.length > LIMITS.patterns) return fail('invalid-telegraphs');
  if (noTelegraphNeeded !== undefined && typeof noTelegraphNeeded !== 'boolean') return fail('invalid-no-telegraph-needed');
  if (telegraphRequired !== undefined && typeof telegraphRequired !== 'boolean') return fail('invalid-telegraph-required');
  if (noTelegraphNeeded !== undefined && telegraphRequired !== undefined
    && noTelegraphNeeded === telegraphRequired) return fail('conflicting-telegraph-requirement');
  if (requiredPatternIds !== undefined
    && (!Array.isArray(requiredPatternIds) || requiredPatternIds.length > LIMITS.patterns)) return fail('invalid-required-pattern-ids');
  const requiredIds = requiredPatternIds === undefined ? [] : requiredPatternIds;
  const requiredSet = new Set();
  for (const pid of requiredIds) {
    if (!isId(pid) || requiredSet.has(pid)) return fail('invalid-required-pattern-id');
    requiredSet.add(pid);
  }
  const explicitlyNoTelegraphNeeded = noTelegraphNeeded === true || telegraphRequired === false;
  if (explicitlyNoTelegraphNeeded && requiredSet.size > 0) return fail('conflicting-telegraph-requirement');
  const findings = [];
  const ids = new Set();
  const coveredPatternIds = new Set();
  let simultaneous = 0;
  for (const t of telegraphs) {
    if (!t || typeof t !== 'object' || Array.isArray(t)) return fail('invalid-telegraph');
    if (!isId(t.id) || ids.has(t.id)) return fail('invalid-telegraph-id');
    ids.add(t.id);
    if (t.patternId !== undefined && !isId(t.patternId)) return fail('invalid-pattern-id');
    coveredPatternIds.add(t.patternId === undefined ? t.id : t.patternId);
    if (typeof t.durationMs !== 'number' || !Number.isFinite(t.durationMs) || t.durationMs < 0) return fail('invalid-duration');
    if (typeof t.contrastRatio !== 'number' || !Number.isFinite(t.contrastRatio) || t.contrastRatio < 1) return fail('invalid-contrast');
    if (t.simultaneous === true) simultaneous++;
    if (t.durationMs < LIMITS.minTelegraphMs) findings.push(Object.freeze({ id: t.id, code: 'telegraph-too-short', durationMs: t.durationMs, minMs: LIMITS.minTelegraphMs }));
    if (t.durationMs > LIMITS.maxTelegraphMs) findings.push(Object.freeze({ id: t.id, code: 'telegraph-too-long', durationMs: t.durationMs, maxMs: LIMITS.maxTelegraphMs }));
    if (t.durationMs - LIMITS.reactionMs < 300) findings.push(Object.freeze({ id: t.id, code: 'reaction-window-too-small', windowMs: t.durationMs - LIMITS.reactionMs }));
    if (t.contrastRatio < LIMITS.minContrastRatio) findings.push(Object.freeze({ id: t.id, code: 'contrast-too-low', contrastRatio: t.contrastRatio, minRatio: LIMITS.minContrastRatio }));
    if (t.hasIcon !== true && t.hasTextCue !== true) findings.push(Object.freeze({ id: t.id, code: 'color-only-cue' }));
  }
  if (simultaneous > LIMITS.maxSimultaneousTelegraphs) {
    findings.push(Object.freeze({ id: null, code: 'too-many-simultaneous', count: simultaneous, max: LIMITS.maxSimultaneousTelegraphs }));
  }
  const missingRequiredPatternIds = requiredIds.filter((pid) => !coveredPatternIds.has(pid));
  for (const pid of missingRequiredPatternIds) {
    findings.push(Object.freeze({ id: pid, code: 'missing-required-telegraph', patternId: pid }));
  }
  if (telegraphs.length === 0 && requiredSet.size === 0 && !explicitlyNoTelegraphNeeded) {
    findings.push(Object.freeze({ id: null, code: 'missing-required-telegraph', patternId: null, checked: 0 }));
  }
  return ok({
    readable: findings.length === 0,
    findings: Object.freeze(findings),
    checked: telegraphs.length,
    noTelegraphNeeded: explicitlyNoTelegraphNeeded,
    telegraphRequired: !explicitlyNoTelegraphNeeded,
    missingRequiredPatternIds: Object.freeze(missingRequiredPatternIds),
  });
}

// ---------------------------------------------------------------------------
// 5. Integrated combat plan: combine adaptation, boss counter, party
// duties and telegraph audit. Any unreadable telegraph holds the whole
// plan (hold, not pass) so combat never ships unfair.
// ---------------------------------------------------------------------------
export function planCombat(input, deps = {}) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const adapt = (deps.planAdaptiveEnemy || planAdaptiveEnemy)(s.enemy);
  if (!adapt.ok) return fail('enemy-plan-failed', { cause: adapt.reason });
  const boss = (deps.planBossCounter || planBossCounter)(s.boss);
  if (!boss.ok) return fail('boss-plan-failed', { cause: boss.reason });
  const party = (deps.planPartyCoordination || planPartyCoordination)(s.party);
  if (!party.ok) return fail('party-plan-failed', { cause: party.reason });
  const tele = (deps.auditTelegraphs || auditTelegraphs)(s.telegraphs);
  if (!tele.ok) return fail('telegraph-audit-failed', { cause: tele.reason });
  if (!tele.readable) {
    return ok({ status: 'hold', reason: 'unreadable-telegraph', enemy: adapt, boss, party, telegraphs: tele });
  }
  return ok({ status: 'ready', enemy: adapt, boss, party, telegraphs: tele });
}
