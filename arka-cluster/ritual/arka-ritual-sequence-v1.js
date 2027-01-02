// arka_ritual_sequence_v1 pure logic, no render. verified/applied stay
// false until a real host wires and proves this module.
//
// Host contract (DOT HOLD #1051 fix):
//   createRitual(defs, host) — `host` binds the resonance authority at
//   creation time. Accepted forms:
//     - a createResonance() instance (anything with snapshot()),
//     - a function returning a resonance snapshot,
//     - { resonance: <either of the above> },
//     - a plain resonance snapshot object (copied + frozen at creation;
//       later external mutation has no effect, and it never updates —
//       prefer a live instance/function).
//   With no host bound, start() fails closed: { ok:false,
//   reason:"resonance-required" }. Per-call claims in start(id, req) are
//   NOT authority: req must be an empty plain object, so injecting
//   { unlocked:[...] } or { rate:100 } is rejected, not honoured.
//   Every start() re-reads the host snapshot and validates it: rate must
//   be 0..100 and `unlocked` must exactly equal
//   resonanceUnlocksForRate(rate) (shared contract from the resonance
//   module). An inconsistent snapshot (e.g. rate 0 claiming ritual-tier3)
//   is rejected as "resonance-invalid". A ritual of tier T starts only if
//   "ritual-tierT" is unlocked, and never while resonance is overloaded.
//   The host must supply resonance from its own createResonance() state,
//   never from client/player input — that is the trust boundary.
//
// Definition schema (validated + immutably copied at creation):
//   defs: array of 1..MAX_DEFINITIONS plain objects, exact keys only:
//     id        string /^[a-z0-9][a-z0-9-]{0,63}$/, unique (duplicates throw)
//     machine   string /^[a-z0-9][a-z0-9-]{0,31}$/
//     name      non-empty string, <= 64 chars, no control characters
//     windup/active/recovery  safe integer 1..3600 (ticks)
//     energy    safe integer 0..100   (negative energy can never mint energy)
//     heat      safe integer 0..100
//     haloStage safe integer 0..6
//     tier      safe integer 1..3     (resonance tier required to start)
//     cooldown  safe integer 0..10000 (ticks)
//   Getters, extra/missing keys, __proto__/constructor keys and symbol keys
//   throw. Only validated primitives are copied into frozen internal
//   records, so mutating the caller's definitions (or the defs array, or a
//   list() result) after creation cannot change behaviour.
//
// Budgets:
//   advance(n): safe integer 0..MAX_ADVANCE_TICKS, else throws and state is
//   unchanged. Advancement is analytic (O(phases), not O(n)), so the
//   maximum legal advance is fast and exact.
//   Events: only the last MAX_EVENTS are retained (ring); snapshot carries
//   eventsDropped + total seq so truncation is explicit, and the JSON
//   snapshot stays within SNAPSHOT_BUDGET_BYTES at full cap.

import {
  createResonance,
  resonanceUnlocksForRate,
  OVERLOAD_ENTER,
  OVERLOAD_EXIT,
} from "./arka-resonance-sync-v1.js";

export const MAX_DEFINITIONS = 64;
export const MAX_ADVANCE_TICKS = 1_000_000;
export const MAX_EVENTS = 256;
export const SNAPSHOT_BUDGET_BYTES = 65_536;

// [machine, name, windup, active, recovery, energy, heat, haloStage, tier]
// Tier = position within the machine's trio (1st/2nd/3rd ritual).
const CANONICAL = [
  ["machine1", "황혼의 서곡", 30, 40, 50, 20, 10, 1, 1],
  ["machine1", "성관의 공명", 40, 60, 60, 35, 18, 3, 2],
  ["machine1", "침묵의 장막", 50, 80, 70, 55, 28, 6, 3],
  ["machine2", "월광의 도약", 20, 30, 40, 15, 8, 1, 1],
  ["machine2", "은하의 잔상", 30, 50, 50, 28, 14, 2, 2],
  ["machine2", "빙청의 베일", 40, 70, 60, 45, 22, 4, 3],
  ["machine3", "수직의 성광", 35, 45, 55, 22, 12, 1, 1],
  ["machine3", "성전의 울림", 45, 65, 65, 38, 20, 3, 2],
  ["machine3", "진홍의 장막", 55, 85, 75, 58, 30, 5, 3],
  ["machine4", "황동의 회랑", 25, 35, 45, 18, 9, 1, 1],
  ["machine4", "성좌의 보정", 35, 55, 55, 30, 16, 2, 2],
  ["machine4", "구리빛 육각 장막", 45, 75, 65, 48, 24, 4, 3],
  ["machine5", "심연의 공명곡", 40, 50, 80, 25, 6, 1, 1],
  ["machine5", "잊힌 서고의 해독", 50, 70, 90, 40, 10, 3, 2],
  ["machine5", "보라빛 정적", 60, 90, 100, 60, 14, 6, 3],
];

export const RITUALS = Object.freeze(
  CANONICAL.map((a, i) =>
    Object.freeze({
      id: `ritual-${i + 1}`,
      machine: a[0],
      name: a[1],
      windup: a[2],
      active: a[3],
      recovery: a[4],
      energy: a[5],
      heat: a[6],
      haloStage: a[7],
      tier: a[8],
      cooldown: a[4] * 2,
    }),
  ),
);

const DEF_KEYS = [
  "id", "machine", "name", "windup", "active", "recovery",
  "energy", "heat", "haloStage", "tier", "cooldown",
];
const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MACHINE_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;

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

function intIn(value, lo, hi, label) {
  if (!Number.isSafeInteger(value) || value < lo || value > hi) {
    throw Error(`range:${label}`);
  }
  return value;
}

// Validate one definition through its own descriptors (never invoking
// getters) and return a frozen copy holding only validated primitives.
function copyDefinition(raw) {
  plain(raw);
  const keys = Object.keys(raw);
  if (keys.length !== DEF_KEYS.length || !DEF_KEYS.every((k) => keys.includes(k))) {
    throw Error("schema:definition-keys");
  }
  const v = {};
  for (const k of DEF_KEYS) v[k] = Object.getOwnPropertyDescriptor(raw, k).value;
  if (typeof v.id !== "string" || !ID_RE.test(v.id)) throw Error("schema:id");
  if (typeof v.machine !== "string" || !MACHINE_RE.test(v.machine)) throw Error("schema:machine");
  if (
    typeof v.name !== "string" || v.name.length === 0 || v.name.length > 64 ||
    /[\u0000-\u001f\u007f]/.test(v.name)
  ) throw Error("schema:name");
  return Object.freeze({
    id: v.id,
    machine: v.machine,
    name: v.name,
    windup: intIn(v.windup, 1, 3600, "windup"),
    active: intIn(v.active, 1, 3600, "active"),
    recovery: intIn(v.recovery, 1, 3600, "recovery"),
    energy: intIn(v.energy, 0, 100, "energy"),
    heat: intIn(v.heat, 0, 100, "heat"),
    haloStage: intIn(v.haloStage, 0, 6, "haloStage"),
    tier: intIn(v.tier, 1, 3, "tier"),
    cooldown: intIn(v.cooldown, 0, 10000, "cooldown"),
  });
}

function copyDefinitions(defs) {
  if (!Array.isArray(defs)) throw Error("schema:definitions");
  if (defs.length < 1 || defs.length > MAX_DEFINITIONS) throw Error("schema:definitions-count");
  const byId = new Map();
  for (let i = 0; i < defs.length; i++) {
    const d = Object.getOwnPropertyDescriptor(defs, i);
    if (!d || d.get || d.set) throw Error("getter:definitions");
    const copy = copyDefinition(d.value);
    if (byId.has(copy.id)) throw Error(`duplicate:${copy.id}`);
    byId.set(copy.id, copy);
  }
  return byId;
}

// Validate a resonance snapshot against the shared contract. Returns a
// normalized { rate, unlocked, overloaded } or null if inconsistent.
function validateResonanceSnapshot(snap) {
  try {
    plain(snap);
  } catch {
    return null;
  }
  const { rate, unlocked, overloaded, awakened } = snap;
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0 || rate > 100) return null;
  if (!Array.isArray(unlocked)) return null;
  const expected = resonanceUnlocksForRate(rate);
  if (unlocked.length !== expected.length) return null;
  for (let i = 0; i < expected.length; i++) {
    const d = Object.getOwnPropertyDescriptor(unlocked, i);
    if (!d || d.get || d.set || d.value !== expected[i]) return null;
  }
  if (awakened !== undefined && awakened !== (rate >= 85)) return null;
  // Overload has hysteresis, so both states are legitimate between
  // OVERLOAD_EXIT and OVERLOAD_ENTER; outside that band it is determined.
  if (typeof overloaded !== "boolean") return null;
  if (rate >= OVERLOAD_ENTER && !overloaded) return null;
  if (rate < OVERLOAD_EXIT && overloaded) return null;
  return { rate, unlocked: expected, overloaded };
}

// Normalize the host binding into a () => validated snapshot | null reader.
// Plain snapshot objects are validated and frozen-copied once, here.
function bindHost(host) {
  if (host === undefined || host === null) return null;
  if (typeof host === "function") {
    return () => validateResonanceSnapshot(host());
  }
  if (typeof host === "object") {
    if (typeof host.snapshot === "function") {
      return () => validateResonanceSnapshot(host.snapshot());
    }
    if ("resonance" in host) return bindHost(host.resonance);
    const frozen = validateResonanceSnapshot(host);
    if (!frozen) throw Error("schema:host-resonance");
    const copy = Object.freeze({ ...frozen, unlocked: Object.freeze([...frozen.unlocked]) });
    return () => copy;
  }
  throw Error("schema:host");
}

export function createRitual(defs = RITUALS, host = null) {
  const byId = copyDefinitions(defs);
  const readResonance = bindHost(host);
  const s = {
    tick: 0, energy: 100, heat: 0, state: "idle", current: null,
    phaseTick: 0, cooldowns: {}, seq: 0, events: [], eventsDropped: 0,
  };

  function pushEvent(type, d, haloStage) {
    if (s.seq >= Number.MAX_SAFE_INTEGER) throw Error("seq-budget");
    s.seq++;
    s.events.push({ seq: s.seq, tick: s.tick, type, id: d.id, haloStage });
    if (s.events.length > MAX_EVENTS) {
      s.events.shift();
      s.eventsDropped++;
    }
  }

  function start(id, req = {}) {
    plain(req);
    if (Object.keys(req).length !== 0) throw Error("schema:request");
    if (typeof id !== "string") throw Error("schema:id");
    const d = byId.get(id);
    if (!d) throw Error("unknown");
    if (s.state !== "idle") return { ok: false, reason: "busy" };
    // Resonance unlock is enforced here, in the host contract, on every
    // start — not left to the caller to check beforehand.
    if (!readResonance) return { ok: false, reason: "resonance-required" };
    let resonance;
    try {
      resonance = readResonance();
    } catch {
      return { ok: false, reason: "resonance-unavailable" };
    }
    if (!resonance) return { ok: false, reason: "resonance-invalid" };
    if (resonance.overloaded) return { ok: false, reason: "overloaded" };
    if (!resonance.unlocked.includes(`ritual-tier${d.tier}`)) {
      return { ok: false, reason: "locked", tier: d.tier, rate: resonance.rate };
    }
    if ((s.cooldowns[id] || 0) > s.tick) return { ok: false, reason: "cooldown" };
    if (s.energy < d.energy) return { ok: false, reason: "energy" };
    if (s.heat + d.heat > 100) return { ok: false, reason: "heat" };
    s.energy -= d.energy;
    s.heat += d.heat;
    s.state = "windup";
    s.current = id;
    s.phaseTick = 0;
    pushEvent("windup", d, 0);
    return { ok: true, seq: s.seq };
  }

  function advance(n = 1) {
    if (!Number.isSafeInteger(n) || n < 0 || n > MAX_ADVANCE_TICKS) {
      throw Error("advance-budget");
    }
    if (s.tick + n > Number.MAX_SAFE_INTEGER - 10000) throw Error("advance-budget");
    let remaining = n;
    while (remaining > 0) {
      if (s.state === "idle") {
        s.tick += remaining;
        s.energy = Math.min(100, s.energy + remaining);
        s.heat = Math.max(0, s.heat - remaining);
        remaining = 0;
        break;
      }
      const d = byId.get(s.current);
      const dur = s.state === "windup" ? d.windup : s.state === "active" ? d.active : d.recovery;
      const step = Math.min(remaining, dur - s.phaseTick);
      s.tick += step;
      s.heat = Math.max(0, s.heat - step);
      s.phaseTick += step;
      remaining -= step;
      if (s.phaseTick >= dur) {
        s.phaseTick = 0;
        if (s.state === "windup") {
          s.state = "active";
          pushEvent("active", d, d.haloStage);
        } else if (s.state === "active") {
          s.state = "recovery";
          pushEvent("recovery", d, Math.max(0, d.haloStage - 1));
        } else {
          s.state = "idle";
          s.cooldowns[d.id] = s.tick + d.cooldown;
          pushEvent("done", d, 0);
          s.current = null;
        }
      }
    }
    return snapshot();
  }

  function snapshot() {
    return JSON.parse(JSON.stringify({ ...s, verified: false, applied: false }));
  }

  return {
    start,
    advance,
    snapshot,
    // Copies of the immutable internal definitions; mutating them is inert.
    list: () => [...byId.values()].map((d) => ({ ...d })),
  };
}

// Convenience wiring: one resonance instance bound into the ritual host
// contract, so the two modules cannot drift apart in host code.
export function createRitualSystem({ defs = RITUALS, resonanceInit = 50, resonance = null } = {}) {
  const res = resonance ?? createResonance(resonanceInit);
  const ritual = createRitual(defs, res);
  return { ritual, resonance: res, verified: false, applied: false };
}
