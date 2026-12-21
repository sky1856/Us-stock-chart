// Dark Muse Engine v3.2.1 — world simulation layer (v49 naming per
// DarkChoco integration spec). Deterministic living-world planning:
// weather/season/time ecology, NPC economy circulation, rumor spread
// (grade-based 55/80/100%), and faction relation drift. Pure logic,
// no DOM, no Math.random, import 0, fail-closed, payout 0 everywhere:
// simulation plans never pay rewards or mutate save data by themselves.
export const ENGINE_VERSION = '3.2.1';
export const MODULE_ID = 'dark_muse_world';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const SEASONS = Object.freeze(['spring', 'summer', 'autumn', 'winter']);
export const WEATHERS = Object.freeze(['clear', 'cloudy', 'rain', 'storm', 'snow', 'fog']);
export const RUMOR_GRADE_PCT = Object.freeze({ low: 55, mid: 80, high: 100 });
export const LIMITS = Object.freeze({
  elements: 4096, regions: 256, npcs: 1024, factions: 128, rumors: 512,
  daysPerSeason: 30, hoursPerDay: 24, relationMin: -100, relationMax: 100,
  priceDriftMaxPct: 30, stockCap: 100000,
});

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
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
// Deterministic hash -> [0,1). No Math.random anywhere.
function hash01(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}

// 1. Weather/season/time ecology. Same seed+day+region -> same weather.
const SEASON_WEATHER = Object.freeze({
  spring: Object.freeze([['clear', 40], ['cloudy', 25], ['rain', 25], ['fog', 10]]),
  summer: Object.freeze([['clear', 55], ['cloudy', 15], ['rain', 20], ['storm', 10]]),
  autumn: Object.freeze([['clear', 35], ['cloudy', 30], ['rain', 20], ['fog', 15]]),
  winter: Object.freeze([['clear', 30], ['cloudy', 25], ['snow', 35], ['fog', 10]]),
});
export function planWorldClock(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { seed, day, hour, regionId } = s;
  if (!isId(seed) || !isInt(day, 0, 1000000) || !isInt(hour, 0, 23) || !isId(regionId)) return fail('invalid-clock');
  const season = SEASONS[Math.floor(day / LIMITS.daysPerSeason) % 4];
  const dayOfSeason = day % LIMITS.daysPerSeason;
  const table = SEASON_WEATHER[season];
  const roll = hash01(`${seed}|${regionId}|${day}`) * 100;
  let acc = 0; let weather = table[table.length - 1][0];
  for (const [w, pct] of table) { acc += pct; if (roll < acc) { weather = w; break; } }
  const phase = hour < 5 ? 'night' : hour < 8 ? 'dawn' : hour < 17 ? 'day' : hour < 20 ? 'dusk' : 'night';
  const tempBase = { spring: 14, summer: 27, autumn: 13, winter: -2 }[season];
  const weatherDelta = { clear: 2, cloudy: 0, rain: -3, storm: -4, snow: -5, fog: -1 }[weather];
  const hourDelta = phase === 'day' ? 3 : phase === 'night' ? -4 : 0;
  return ok({ season, dayOfSeason, weather, phase, temperatureC: tempBase + weatherDelta + hourDelta,
    travelRiskPct: weather === 'storm' ? 30 : weather === 'snow' ? 20 : weather === 'rain' || weather === 'fog' ? 10 : 0 });
}

// 2. NPC economy circulation: production/consumption/stock per region,
// price drift clamped, shortage/surplus flagged. Silver stays exact
// decimal string in, integer display out; no payout from planning.
// No-demand policy (v3.2.1, DOT 7918890009): a day with zero demand
// (consumption === 0) is a no-trade day — the price is HELD at the base
// price exactly (driftPct 0, never raised, never cut) regardless of
// stock/production, flagged status 'no-demand' /
// pricePolicy 'no-demand-hold'. Stock still accrues production.
// Market drift applies only when demand > 0.
function parseSilver(v) {
  if (typeof v !== 'string' || !/^\d+(\.\d{1,8})?$/.test(v)) return null;
  const [i, f = ''] = v.split('.');
  return BigInt(i) * 100000000n + BigInt((f + '00000000').slice(0, 8));
}
function formatSilver(units) {
  const i = units / 100000000n; const f = (units % 100000000n).toString().padStart(8, '0').replace(/0+$/, '');
  return f ? `${i}.${f}` : `${i}`;
}
export function planEconomyTick(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { goods } = s;
  if (!Array.isArray(goods) || goods.length === 0 || goods.length > LIMITS.regions) return fail('invalid-goods');
  const seen = new Set(); const out = [];
  for (const g of goods) {
    if (!g || typeof g !== 'object' || Array.isArray(g)) return fail('invalid-good');
    const { id, stock, production, consumption, basePriceSilver } = g;
    if (!isId(id) || seen.has(id)) return fail('invalid-good-id');
    seen.add(id);
    if (!isInt(stock, 0, LIMITS.stockCap) || !isInt(production, 0, LIMITS.stockCap) || !isInt(consumption, 0, LIMITS.stockCap)) return fail('invalid-quantity');
    const base = parseSilver(basePriceSilver);
    if (base === null || base <= 0n) return fail('invalid-price');
    const nextStock = clamp(stock + production - consumption, 0, LIMITS.stockCap);
    const unmet = Math.max(0, consumption - stock - production);
    const noDemand = consumption === 0;
    const ratio = noDemand ? null : (stock + production) / consumption;
    // No-demand hold: drift forced to 0 so price === basePriceSilver
    // exactly (BigInt units, no rounding). Previously ratio 0 produced
    // drift +20% (demand 0, stock 10, base 100 -> 120).
    const driftPct = noDemand ? 0
      : clamp(Math.round((1 - ratio) * 20), -LIMITS.priceDriftMaxPct, LIMITS.priceDriftMaxPct);
    const priceUnits = (base * BigInt(100 + driftPct)) / 100n;
    out.push(Object.freeze({ id, nextStock, unmetDemand: unmet, driftPct,
      priceSilver: formatSilver(priceUnits), displayPrice: Number(priceUnits / 100000000n),
      noDemand, pricePolicy: noDemand ? 'no-demand-hold' : 'market',
      status: noDemand ? 'no-demand' : unmet > 0 ? 'shortage' : ratio > 2 ? 'surplus' : 'balanced' }));
  }
  return ok({ goods: Object.freeze(out) });
}

// 3. Rumor spread: grade hit-rate 55/80/100, deterministic per rumor+
// listener, decay with hops, duplicate listeners counted once.
export function planRumorSpread(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { rumorId, grade, listeners, hops } = s;
  if (!isId(rumorId) || !(grade in RUMOR_GRADE_PCT)) return fail('invalid-rumor');
  if (!Array.isArray(listeners) || listeners.length > LIMITS.npcs) return fail('invalid-listeners');
  if (!isInt(hops, 0, 10)) return fail('invalid-hops');
  const basePct = RUMOR_GRADE_PCT[grade];
  const effectivePct = Math.max(0, basePct - hops * 10);
  const seen = new Set(); const heard = []; const missed = [];
  for (const id of listeners) {
    if (!isId(id)) return fail('invalid-listener-id');
    if (seen.has(id)) continue;
    seen.add(id);
    (hash01(`${rumorId}|${id}|${hops}`) * 100 < effectivePct ? heard : missed).push(id);
  }
  return ok({ grade, basePct, effectivePct, heard: Object.freeze(heard), missed: Object.freeze(missed),
    heardCount: heard.length, listenerCount: seen.size });
}

// 4. Faction relations: event deltas clamped to [-100,100], symmetric
// pairs required, hostile/allied bands, unknown faction fail-closed.
export function planFactionRelations(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { factions, relations, events } = s;
  if (!Array.isArray(factions) || factions.length === 0 || factions.length > LIMITS.factions) return fail('invalid-factions');
  const known = new Set();
  for (const f of factions) { if (!isId(f) || known.has(f)) return fail('invalid-faction-id'); known.add(f); }
  if (!Array.isArray(relations) || relations.length > LIMITS.elements) return fail('invalid-relations');
  if (!Array.isArray(events) || events.length > LIMITS.elements) return fail('invalid-events');
  const map = new Map();
  const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  for (const r of relations) {
    if (!r || typeof r !== 'object' || !known.has(r.a) || !known.has(r.b) || r.a === r.b) return fail('invalid-relation');
    if (!isInt(r.value, LIMITS.relationMin, LIMITS.relationMax)) return fail('invalid-relation-value');
    if (map.has(key(r.a, r.b))) return fail('duplicate-relation');
    map.set(key(r.a, r.b), r.value);
  }
  const applied = new Set();
  for (const e of events) {
    if (!e || typeof e !== 'object' || !isId(e.eventId) || !known.has(e.a) || !known.has(e.b) || e.a === e.b) return fail('invalid-event');
    if (!isInt(e.delta, -50, 50)) return fail('invalid-event-delta');
    if (applied.has(e.eventId)) continue; // idempotent retransmission
    applied.add(e.eventId);
    const k = key(e.a, e.b);
    map.set(k, clamp((map.get(k) ?? 0) + e.delta, LIMITS.relationMin, LIMITS.relationMax));
  }
  const out = [...map.entries()].sort().map(([k, value]) => {
    const [a, b] = k.split('|');
    return Object.freeze({ a, b, value, band: value <= -50 ? 'hostile' : value < 0 ? 'tense' : value >= 50 ? 'allied' : 'neutral' });
  });
  return ok({ relations: Object.freeze(out), appliedEvents: applied.size });
}

// 5. Integrated world tick: clock + economy + rumor(s) + factions in
// one deterministic plan. Any sub-plan failure fails the whole tick
// closed. Rumor wiring (v3.2.1, DOT 7918890009): pass `rumor` (single
// planRumorSpread input) and/or `rumors` (array of them, unique
// rumorIds); their spread results are connected into the tick result
// as `rumor` (the single/first result, or null when the tick carries
// no rumor) and `rumors` (frozen array of every rumor result, empty
// when none). An invalid rumor fails the whole tick closed — a tick
// that claims to include a rumor never silently drops it.
export function planWorldTick(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const clock = planWorldClock(s.clock);
  if (!clock.ok) return fail('clock-failed', { cause: clock.reason });
  const economy = planEconomyTick(s.economy);
  if (!economy.ok) return fail('economy-failed', { cause: economy.reason });
  const rumorInputs = [];
  if (s.rumor !== undefined) rumorInputs.push(s.rumor);
  if (s.rumors !== undefined) {
    if (!Array.isArray(s.rumors) || s.rumors.length > LIMITS.rumors) return fail('rumor-failed', { cause: 'invalid-rumors' });
    rumorInputs.push(...s.rumors);
  }
  if (rumorInputs.length > LIMITS.rumors) return fail('rumor-failed', { cause: 'invalid-rumors' });
  const rumors = []; const seenRumors = new Set();
  for (const r of rumorInputs) {
    const spread = planRumorSpread(r);
    if (!spread.ok) return fail('rumor-failed', { cause: spread.reason });
    if (seenRumors.has(r.rumorId)) return fail('rumor-failed', { cause: 'duplicate-rumor' });
    seenRumors.add(r.rumorId);
    rumors.push(Object.freeze({ rumorId: r.rumorId, ...spread }));
  }
  const factions = planFactionRelations(s.factions);
  if (!factions.ok) return fail('factions-failed', { cause: factions.reason });
  return ok({ clock, economy, rumor: rumors.length ? rumors[0] : null,
    rumors: Object.freeze(rumors), factions, verification: VERIFICATION_LEVELS });
}
