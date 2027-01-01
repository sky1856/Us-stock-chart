import test from "node:test";
import assert from "node:assert";
import {
  createRitual, createRitualSystem, RITUALS,
  MAX_ADVANCE_TICKS, MAX_EVENTS, SNAPSHOT_BUDGET_BYTES,
} from "../arka-ritual-sequence-v1.js";
import { createResonance, MAX_REST_TICKS } from "../arka-resonance-sync-v1.js";

// Host-bound ritual at a given resonance rate (tier1>=30, tier2>=60, tier3>=85).
const bound = (rate = 90, defs = RITUALS) => createRitual(defs, createResonance(rate));
const clone = (d, patch = {}) => ({ ...d, ...patch });

// ---- original behaviour, now through the host contract ----
test("15 rituals", () => assert.equal(RITUALS.length, 15));
test("names", () => assert.equal(RITUALS[0].name, "황혼의 서곡"));
test("tiers are per-machine trio position", () => {
  assert.deepEqual(RITUALS.map((d) => d.tier), [1, 2, 3, 1, 2, 3, 1, 2, 3, 1, 2, 3, 1, 2, 3]);
});
test("flow", () => {
  const r = bound();
  assert.equal(r.start("ritual-1", {}).ok, true);
  let s = r.advance(30); assert.equal(s.state, "active");
  s = r.advance(40); assert.equal(s.state, "recovery");
  s = r.advance(50); assert.equal(s.state, "idle");
  assert.deepEqual(s.events.map((e) => e.type), ["windup", "active", "recovery", "done"]);
});
test("cooldown", () => {
  const r = bound();
  r.start("ritual-1", {}); r.advance(120);
  assert.equal(r.start("ritual-1", {}).reason, "cooldown");
});
test("energy capped", () => {
  const r = bound();
  r.start("ritual-3", {}); r.advance(200);
  assert.ok(r.snapshot().energy <= 100);
});
test("hostile request getter", () =>
  assert.throws(() => bound().start("ritual-1", { get x() { return 1; } })));
test("resonance awaken", () => assert.equal(createResonance(80).apply({ delta: 10 }).awakened, true));
test("unlock", () => assert.ok(createResonance(90).snapshot().unlocked.includes("ritual-tier3")));
test("rest", () => assert.ok(createResonance(10).rest(10).rate > 10));
test("clamp", () => {
  // Crossing into overload clamps at 100; already-overloaded positive
  // deltas are rejected instead (see overload tests).
  const s = createResonance(94).apply({ delta: 99 });
  assert.equal(s.rate, 100);
  assert.equal(s.overloaded, true);
  assert.equal(createResonance(10).apply({ delta: -99 }).rate, 0);
});

// ---- DOT HOLD: external definition schema/range/duplicate ----
test("HOLD external energy=-10 rejected (was ok, energy 110)", () => {
  assert.throws(() => createRitual([clone(RITUALS[0], { energy: -10 })], createResonance(90)), /range:energy/);
});
test("definition ranges rejected", () => {
  const bad = [
    { energy: 101 }, { energy: 1.5 }, { energy: NaN }, { heat: -1 }, { heat: 101 },
    { windup: 0 }, { active: -5 }, { recovery: 3601 }, { haloStage: 7 }, { haloStage: -1 },
    { tier: 0 }, { tier: 4 }, { cooldown: -1 }, { cooldown: 10001 },
    { id: "" }, { id: "Ritual 1" }, { machine: "" }, { name: "" }, { name: "x".repeat(65) },
  ];
  for (const patch of bad) {
    assert.throws(() => bound(90, [clone(RITUALS[0], patch)]), Error, JSON.stringify(patch));
  }
});
test("definition schema: missing/extra/getter/proto keys rejected", () => {
  const missing = clone(RITUALS[0]); delete missing.tier;
  assert.throws(() => bound(90, [missing]), /schema/);
  assert.throws(() => bound(90, [clone(RITUALS[0], { bonus: 1 })]), /schema/);
  assert.throws(() => bound(90, [{ ...RITUALS[0], get energy() { return -10; } }]), /getter|schema/);
  assert.throws(() => bound(90, "nope"), /schema/);
  assert.throws(() => bound(90, []), /schema/);
  assert.throws(() => bound(90, Array.from({ length: 65 }, (_, i) => clone(RITUALS[0], { id: `r-${i}` }))), /schema/);
});
test("duplicate definition ids rejected", () => {
  assert.throws(() => bound(90, [clone(RITUALS[0]), clone(RITUALS[0])]), /duplicate:ritual-1/);
});

// ---- DOT HOLD: immutable copy at creation ----
test("HOLD mutating definition after creation is inert (was energy 199)", () => {
  const def = clone(RITUALS[0]); // energy 20
  const defs = [def];
  const r = createRitual(defs, createResonance(90));
  def.energy = -99; def.heat = -99; def.windup = 1;
  defs.push(clone(RITUALS[1])); defs.length = 0;
  assert.equal(r.start("ritual-1", {}).ok, true);
  assert.equal(r.snapshot().energy, 80); // 100 - 20, not 199
  assert.equal(r.advance(29).state, "windup"); // original windup 30 kept
  assert.throws(() => r.start("ritual-2", {}), /unknown/); // pushed def not added
});
test("list() copies are inert and RITUALS is frozen", () => {
  const r = bound();
  r.list()[0].energy = -99;
  r.start("ritual-1", {});
  assert.equal(r.snapshot().energy, 80);
  assert.ok(Object.isFrozen(RITUALS) && RITUALS.every((d) => Object.isFrozen(d)));
});

// ---- DOT HOLD: resonance unlock enforced in host contract ----
test("HOLD resonance 0 unlocked=[] cannot execute ritual-15", () => {
  const res = createResonance(0);
  assert.deepEqual(res.snapshot().unlocked, []);
  const r = createRitual(RITUALS, res);
  const before = JSON.stringify(r.snapshot());
  assert.deepEqual(r.start("ritual-15", {}), { ok: false, reason: "locked", tier: 3, rate: 0 });
  assert.equal(JSON.stringify(r.snapshot()), before); // rejected start is atomic
});
test("tier boundaries 29/30, 59/60, 84/85", () => {
  assert.equal(bound(29).start("ritual-1", {}).reason, "locked");
  assert.equal(bound(30).start("ritual-1", {}).ok, true);
  assert.equal(bound(59).start("ritual-2", {}).reason, "locked");
  assert.equal(bound(60).start("ritual-2", {}).ok, true);
  assert.equal(bound(84).start("ritual-3", {}).reason, "locked");
  assert.equal(bound(85).start("ritual-3", {}).ok, true);
});
test("no host bound fails closed", () => {
  assert.deepEqual(createRitual().start("ritual-1", {}), { ok: false, reason: "resonance-required" });
  assert.equal(createRitual(RITUALS, null).start("ritual-15", {}).reason, "resonance-required");
});
test("per-call unlock claim is not authority", () => {
  const r = createRitual(RITUALS, createResonance(0));
  assert.throws(() => r.start("ritual-15", { unlocked: ["ritual-tier3"] }), /schema:request/);
  assert.throws(() => r.start("ritual-15", { rate: 100 }), /schema:request/);
});
test("inconsistent host snapshot rejected (rate 0 claiming tier3)", () => {
  const forged = () => ({ rate: 0, unlocked: ["ritual-tier1", "ritual-tier2", "ritual-tier3", "awakening"], overloaded: false });
  assert.equal(createRitual(RITUALS, forged).start("ritual-15", {}).reason, "resonance-invalid");
  const lying = () => ({ rate: 90, unlocked: [], overloaded: false });
  assert.equal(createRitual(RITUALS, lying).start("ritual-1", {}).reason, "resonance-invalid");
  const boom = () => { throw Error("host down"); };
  assert.equal(createRitual(RITUALS, boom).start("ritual-1", {}).reason, "resonance-unavailable");
});
test("live resonance changes are re-read on every start", () => {
  const { ritual, resonance } = createRitualSystem({ resonanceInit: 0 });
  assert.equal(ritual.start("ritual-1", {}).reason, "locked");
  resonance.apply({ delta: 30 });
  assert.equal(ritual.start("ritual-1", {}).ok, true);
});
test("host forms: {resonance} wrapper and frozen plain snapshot", () => {
  const res = createResonance(90);
  assert.equal(createRitual(RITUALS, { resonance: res }).start("ritual-15", {}).ok, true);
  const snap = createResonance(90).snapshot();
  const r = createRitual(RITUALS, snap);
  snap.rate = 0; snap.unlocked.length = 0; // mutating source after bind is inert
  assert.equal(r.start("ritual-15", {}).ok, true);
  assert.throws(() => createRitual(RITUALS, { rate: 0, unlocked: ["ritual-tier3"], overloaded: false }), /host-resonance/);
});

// ---- overload state ----
test("overload enters at 95, blocks positive delta and ritual start", () => {
  const res = createResonance(94);
  assert.equal(res.snapshot().overloaded, false);
  const s = res.apply({ delta: 1 });
  assert.equal(s.rate, 95);
  assert.equal(s.overloaded, true);
  assert.equal(s.status, "overloaded");
  assert.deepEqual(res.apply({ delta: 1 }), { ok: false, reason: "overloaded" });
  const r = createRitual(RITUALS, res);
  assert.equal(r.start("ritual-15", {}).reason, "overloaded"); // tier3 unlocked but overloaded
});
test("overload hysteresis: clears only below 85", () => {
  const res = createResonance(100);
  assert.equal(res.snapshot().overloaded, true);
  assert.equal(res.apply({ delta: -10 }).overloaded, true); // 90, still overloaded
  assert.equal(res.apply({ delta: -5 }).overloaded, true); // 85, not below exit
  const s = res.apply({ delta: -1 }); // 84
  assert.equal(s.overloaded, false);
  assert.equal(s.awakened, false);
});
test("rest vents overload and never rests into overload", () => {
  const res = createResonance(100);
  const s = res.rest(10); // vent 6 ticks 100->82 (clears), then +1 x4 recovery
  assert.equal(s.rate, 86);
  assert.equal(s.overloaded, false);
  assert.equal(createResonance(90).rest(MAX_REST_TICKS).rate, 94); // REST_CEILING
  assert.equal(createResonance(90).rest(100).overloaded, false);
});
test("resonance input schema", () => {
  const res = createResonance(50);
  assert.throws(() => res.apply({ delta: 1, bonus: 1 }), /schema/);
  assert.throws(() => res.apply({ delta: Infinity }), /delta/);
  assert.throws(() => createResonance(101), /init/);
});

// ---- large time advance / event save budget boundaries ----
test("advance budget: max legal is exact and analytic, over-budget atomic throw", () => {
  const r = bound();
  r.start("ritual-1", {});
  const s = r.advance(MAX_ADVANCE_TICKS);
  assert.equal(s.tick, MAX_ADVANCE_TICKS);
  assert.equal(s.state, "idle");
  assert.equal(s.energy, 100);
  assert.equal(s.heat, 0);
  assert.deepEqual(s.events.map((e) => e.type), ["windup", "active", "recovery", "done"]);
  const before = JSON.stringify(r.snapshot());
  for (const n of [MAX_ADVANCE_TICKS + 1, 1e9, -1, 1.5, NaN, Infinity]) {
    assert.throws(() => r.advance(n), /advance-budget/, String(n));
  }
  assert.equal(JSON.stringify(r.snapshot()), before);
});
test("advance equivalence at phase boundaries", () => {
  const a = bound(); a.start("ritual-3", {});
  const b = bound(); b.start("ritual-3", {});
  for (let i = 0; i < 200; i++) a.advance(1);
  b.advance(200);
  assert.deepEqual(b.snapshot(), a.snapshot());
});
test("rest budget boundary", () => {
  assert.throws(() => createResonance(10).rest(MAX_REST_TICKS + 1), /rest-budget/);
  assert.throws(() => createResonance(10).rest(-1), /rest-budget/);
  assert.equal(createResonance(10).rest(MAX_REST_TICKS).tick, MAX_REST_TICKS);
});
test("event save budget: ring cap, dropped count, snapshot bytes", () => {
  const r = bound(90, [clone(RITUALS[3], { cooldown: 0, energy: 0, heat: 0 })]); // ritual-4 tier1
  const cycles = Math.ceil(MAX_EVENTS / 4) + 25; // 4 events per cycle, past cap
  for (let i = 0; i < cycles; i++) {
    assert.equal(r.start("ritual-4", {}).ok, true);
    r.advance(20 + 30 + 40);
  }
  const s = r.snapshot();
  assert.equal(s.events.length, MAX_EVENTS);
  assert.equal(s.seq, cycles * 4);
  assert.equal(s.eventsDropped, cycles * 4 - MAX_EVENTS);
  assert.equal(s.events[0].seq, s.eventsDropped + 1); // retained tail is contiguous
  assert.equal(s.events.at(-1).seq, s.seq);
  const bytes = Buffer.byteLength(JSON.stringify(s), "utf8");
  assert.ok(bytes <= SNAPSHOT_BUDGET_BYTES, `snapshot ${bytes}B > budget`);
});
test("rest(n) equals n rest(1) calls, incl. overload venting", () => {
  for (const rate of [0, 10, 49, 50, 90, 94, 95, 100]) {
    const a = createResonance(rate); a.rest(37);
    const b = createResonance(rate);
    for (let i = 0; i < 37; i++) b.rest(1);
    assert.deepEqual(a.snapshot(), b.snapshot(), `rate ${rate}`);
  }
});
test("verified/applied stay false", () => {
  assert.equal(bound().snapshot().verified, false);
  assert.equal(createResonance(50).snapshot().applied, false);
  const sys = createRitualSystem({ resonanceInit: 90 });
  assert.equal(sys.verified, false);
  assert.equal(sys.ritual.start("ritual-15", {}).ok, true);
});
