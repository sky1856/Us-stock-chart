// arka_resonance_sync_v1 pure logic, no render. verified/applied stay false
// until a real host wires and proves this module.
//
// Resonance contract (shared with arka-ritual-sequence-v1.js, which imports
// the thresholds below instead of copying them):
//   rate 0..100. Unlocks are a pure function of rate:
//     >= 30 -> "ritual-tier1", >= 60 -> "ritual-tier2",
//     >= 85 -> "ritual-tier3" + "awakening" (awakened = rate >= 85).
//   Overload: entering rate >= OVERLOAD_ENTER (95) sets overloaded=true.
//   It clears only when rate falls below OVERLOAD_EXIT (85), i.e. below the
//   awakening threshold (hysteresis, so hovering at 90 stays overloaded).
//   While overloaded, positive deltas are rejected and the ritual host
//   contract refuses to start rituals; vent with a negative delta or rest().
//   rest() recovers upward (+2/tick below 50, +1/tick at/above 50) but never
//   past REST_CEILING (94), so resting alone can never cause overload.
//   rest() while overloaded vents first (-3/tick until rate < 85 clears
//   overload), then any remaining ticks recover normally. rest(n) is
//   exactly equivalent to n rest(1) calls.

export const RESONANCE_TIER_THRESHOLDS = Object.freeze({ 1: 30, 2: 60, 3: 85 });
export const AWAKENING_THRESHOLD = 85;
export const OVERLOAD_ENTER = 95;
export const OVERLOAD_EXIT = 85;
export const REST_CEILING = 94;
export const MAX_REST_TICKS = 1_000_000;

// Single source of truth for rate -> unlocks. The ritual module validates
// host-supplied resonance snapshots against this exact function, so a
// snapshot claiming tier3 at rate 0 is inconsistent and rejected.
export function resonanceUnlocksForRate(rate) {
  const unlocked = [];
  if (rate >= RESONANCE_TIER_THRESHOLDS[1]) unlocked.push("ritual-tier1");
  if (rate >= RESONANCE_TIER_THRESHOLDS[2]) unlocked.push("ritual-tier2");
  if (rate >= RESONANCE_TIER_THRESHOLDS[3]) unlocked.push("ritual-tier3", "awakening");
  return unlocked;
}

function plain(o) {
  if (!o || typeof o !== "object" || Array.isArray(o)) throw Error("plain");
  const p = Object.getPrototypeOf(o);
  if (p !== Object.prototype && p !== null) throw Error("plain");
  if (Object.getOwnPropertySymbols(o).length) throw Error("plain");
  for (const k of Object.keys(o)) {
    const d = Object.getOwnPropertyDescriptor(o, k);
    if (!d || d.get || d.set) throw Error("getter");
    if (k === "__proto__" || k === "constructor" || k === "prototype") throw Error("proto");
  }
  return o;
}

export function createResonance(init = 50) {
  if (typeof init !== "number" || !Number.isFinite(init) || init < 0 || init > 100) {
    throw Error("init");
  }
  const s = {
    rate: init,
    awakened: init >= AWAKENING_THRESHOLD,
    overloaded: init >= OVERLOAD_ENTER,
    resting: false,
    tick: 0,
    unlocked: resonanceUnlocksForRate(init),
  };

  function refresh() {
    s.awakened = s.rate >= AWAKENING_THRESHOLD;
    if (s.rate >= OVERLOAD_ENTER) s.overloaded = true;
    else if (s.rate < OVERLOAD_EXIT) s.overloaded = false;
    // Between OVERLOAD_EXIT and OVERLOAD_ENTER the previous overload state
    // is kept (hysteresis).
    s.unlocked = resonanceUnlocksForRate(s.rate);
  }

  function snapshot() {
    return {
      rate: s.rate,
      awakened: s.awakened,
      overloaded: s.overloaded,
      status: s.overloaded ? "overloaded" : s.awakened ? "awakened" : "normal",
      resting: s.resting,
      tick: s.tick,
      unlocked: [...s.unlocked],
      verified: false,
      applied: false,
    };
  }

  function apply(e) {
    plain(e);
    const keys = Object.keys(e);
    if (keys.length !== 1 || keys[0] !== "delta") throw Error("schema");
    if (typeof e.delta !== "number" || !Number.isFinite(e.delta)) throw Error("delta");
    if (s.resting && e.delta > 0) return { ok: false, reason: "resting" };
    if (s.overloaded && e.delta > 0) return { ok: false, reason: "overloaded" };
    s.rate = Math.max(0, Math.min(100, s.rate + e.delta));
    refresh();
    return snapshot();
  }

  function rest(n = 1) {
    if (!Number.isSafeInteger(n) || n < 0 || n > MAX_REST_TICKS) throw Error("rest-budget");
    if (s.tick + n > Number.MAX_SAFE_INTEGER) throw Error("rest-budget");
    // Analytic (O(1)) so a large-but-legal rest cannot hang the host.
    s.resting = true;
    s.tick += n;
    let remaining = n;
    if (s.overloaded) {
      // Vent -3/tick until rate < OVERLOAD_EXIT clears overload, then the
      // remaining ticks fall through to normal recovery below.
      const ventTicks = Math.min(remaining, Math.floor((s.rate - OVERLOAD_EXIT) / 3) + 1);
      s.rate = Math.max(0, s.rate - 3 * ventTicks);
      remaining -= ventTicks;
      if (s.rate < OVERLOAD_EXIT) s.overloaded = false;
    }
    if (!s.overloaded && remaining > 0 && s.rate < REST_CEILING) {
      if (s.rate < 50) {
        // Per-tick +2 while below 50; the crossing tick may overshoot past
        // 50 (e.g. 49 -> 51), matching the original tick loop exactly.
        const toFifty = Math.min(remaining, Math.ceil((50 - s.rate) / 2));
        s.rate += 2 * toFifty;
        remaining -= toFifty;
      }
      s.rate = Math.min(REST_CEILING, s.rate + remaining);
    }
    s.resting = false;
    refresh();
    return snapshot();
  }

  return { apply, rest, snapshot };
}
