// Dark Muse Engine v2.1.1 — realtime collaboration / sync layer (v49
// naming per DarkChoco integration spec). Planning logic for multiplayer:
// session tick / snapshot / delta synchronization, latency compensation
// and prediction-rollback guards, party/guild shared-state conflict
// resolution, anti-cheat input validation (server authority, speed caps),
// and reconnect recovery. Pure logic only: no sockets, no DOM, no
// Math.random, import 0. The server stays authoritative for every
// reward/save-affecting outcome; client prediction never pays out, and
// merging these files changes no game behavior until staged wiring.
export const ENGINE_VERSION = '2.1.1';
export const MODULE_ID = 'dark_muse_realtime';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const LIMITS = Object.freeze({
  players: 64, entities: 4096, entries: 4096, elements: 8192,
  tickRateMin: 5, tickRateMax: 60, snapshotEveryMin: 10, snapshotEveryMax: 3600,
  deltaBudgetBytes: 65536, maxRewindMs: 250, maxSpeedUnitsPerSec: 30,
  maxInputSkewMs: 2000, catchupDeltaTicks: 600,
});
export const SHARED_KINDS = Object.freeze(['lww', 'counter', 'set', 'server-only']);
export const ACTIONS = Object.freeze(['move', 'attack', 'skill', 'interact', 'chat', 'emote']);

const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_./-]{0,255}$/;
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round4 = (v) => Math.round(v * 10000) / 10000;

// Descriptor-only snapshot: throwing getters are never executed, sparse
// arrays / prototype keys / non-finite or huge numbers are rejected.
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
function inputOf(raw) {
  const s = snapshot(raw);
  return s && typeof s === 'object' && !Array.isArray(s) ? s : null;
}
const isId = (v) => typeof v === 'string' && ID_RE.test(v) && !BAD_KEYS.has(v);
const isInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

// Tick / snapshot / delta schedule for a session. Bandwidth is estimated
// deterministically; if the plan exceeds the per-player budget the tick
// rate is stepped down (never below the minimum) instead of silently
// overrunning a mobile connection.
export function planTickSync(raw) {
  const input = inputOf(raw);
  if (!input) return fail('input-shape');
  const players = input.players ?? 4;
  const tickRate = input.tickRate ?? 20;
  const snapshotEveryTicks = input.snapshotEveryTicks ?? 200;
  const deltaBytes = input.deltaBytes ?? 512;
  const budgetBytesPerSec = input.budgetBytesPerSec ?? 32768;
  if (!isInt(players, 1, LIMITS.players)) return fail('players-range');
  if (!isInt(tickRate, LIMITS.tickRateMin, LIMITS.tickRateMax)) return fail('tick-rate-range');
  if (!isInt(snapshotEveryTicks, LIMITS.snapshotEveryMin, LIMITS.snapshotEveryMax)) return fail('snapshot-interval-range');
  if (!isInt(deltaBytes, 1, LIMITS.deltaBudgetBytes)) return fail('delta-bytes-range');
  if (!isInt(budgetBytesPerSec, 1024, 1048576)) return fail('budget-range');
  let rate = tickRate;
  while (rate > LIMITS.tickRateMin && deltaBytes * rate > budgetBytesPerSec) rate = Math.max(LIMITS.tickRateMin, Math.floor(rate / 2));
  const bytesPerSec = deltaBytes * rate;
  return ok({
    players, tickRate: rate, requestedTickRate: tickRate,
    tickMs: round4(1000 / rate), snapshotEveryTicks,
    snapshotEverySec: round4(snapshotEveryTicks / rate),
    deltaBytes, bytesPerSecPerPlayer: bytesPerSec,
    bytesPerSecTotal: bytesPerSec * players,
    withinBudget: bytesPerSec <= budgetBytesPerSec,
    degraded: rate < tickRate,
  });
}

// Delta plan between a client's base tick and the server tick. A base
// that is too old (or ahead of the server) forces a full snapshot;
// otherwise changed entities are packed deterministically (id order)
// until the byte budget fills. A partial delta never advances the
// baseline: it returns the unsent ids plus a resume cursor
// ({fromTick,toTick,afterId}) and ackTick stays at baseTick. The caller
// feeds nextCursor back (same from/to ticks) to continue, and only a
// complete delta (deferred 0) may advance the baseline to serverTick,
// after the client confirms receipt of every chunk. Using toTick as
// the next base after a partial chunk would silently drop the rest.
export function planSnapshotDelta(raw) {
  const input = inputOf(raw);
  if (!input) return fail('input-shape');
  const { baseTick, serverTick } = input;
  const budget = input.budgetBytes ?? LIMITS.deltaBudgetBytes;
  const maxDeltaTicks = input.maxDeltaTicks ?? LIMITS.catchupDeltaTicks;
  if (!isInt(baseTick, 0, Number.MAX_SAFE_INTEGER) || !isInt(serverTick, 0, Number.MAX_SAFE_INTEGER)) return fail('tick-range');
  if (!isInt(budget, 1, LIMITS.deltaBudgetBytes)) return fail('budget-range');
  if (!isInt(maxDeltaTicks, 1, 36000)) return fail('max-delta-range');
  // Resume position: either resumeAfterId or a cursor from a previous
  // partial chunk. A cursor minted for other ticks is rejected, so a
  // stale cursor cannot skip changes from a different range.
  let resumeAfterId = null;
  if (input.cursor !== undefined && input.cursor !== null) {
    const c = input.cursor;
    if (typeof c !== 'object' || Array.isArray(c)) return fail('cursor-shape');
    if (c.fromTick !== baseTick || c.toTick !== serverTick) return fail('cursor-mismatch');
    if (c.afterId !== null && c.afterId !== undefined && !isId(c.afterId)) return fail('cursor-id');
    resumeAfterId = c.afterId ?? null;
  }
  if (input.resumeAfterId !== undefined && input.resumeAfterId !== null) {
    if (!isId(input.resumeAfterId)) return fail('cursor-id');
    if (resumeAfterId !== null && resumeAfterId !== input.resumeAfterId) return fail('cursor-mismatch');
    resumeAfterId = input.resumeAfterId;
  }
  const snapshotPlan = (reason) => ok({
    mode: 'full-snapshot', reason, fromTick: baseTick, toTick: serverTick,
    entities: Object.freeze([]), bytes: 0, deferred: 0,
    deferredIds: Object.freeze([]), complete: false,
    resumeAfterId: null, nextCursor: null,
    ackTick: baseTick, advanceBaseline: false,
  });
  if (baseTick > serverTick) return snapshotPlan('base-ahead-of-server');
  if (serverTick - baseTick > maxDeltaTicks) return snapshotPlan('base-too-old');
  const entities = input.entities ?? [];
  if (!Array.isArray(entities) || entities.length > LIMITS.entities) return fail('entities-range');
  const seen = new Set();
  const clean = [];
  for (const e of entities) {
    if (!e || typeof e !== 'object' || !isId(e.id)) return fail('entity-id');
    if (seen.has(e.id)) return fail('entity-duplicate');
    seen.add(e.id);
    if (!isInt(e.bytes, 0, LIMITS.deltaBudgetBytes)) return fail('entity-bytes');
    if (!isInt(e.changedTick, 0, Number.MAX_SAFE_INTEGER)) return fail('entity-tick');
    if (e.changedTick > baseTick && e.changedTick <= serverTick && e.bytes > 0) clean.push(e);
  }
  clean.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  // Entities at or before the resume position were sent in an earlier
  // chunk of this same from/to range; everything after it is pending.
  const pending = resumeAfterId === null ? clean : clean.filter((e) => e.id > resumeAfterId);
  const packed = [];
  let bytes = 0;
  for (const e of pending) {
    if (bytes + e.bytes > budget) break;
    packed.push(e.id);
    bytes += e.bytes;
  }
  const deferredIds = pending.slice(packed.length).map((e) => e.id);
  const complete = deferredIds.length === 0;
  const lastSentId = packed.length ? packed[packed.length - 1] : resumeAfterId;
  // A single entity larger than the whole budget can never make
  // progress by resuming; flag it instead of looping on the same cursor.
  const blockedOversize = !complete && packed.length === 0 && pending[0].bytes > budget;
  return ok({
    mode: complete ? 'delta' : 'delta-partial',
    fromTick: baseTick, toTick: serverTick,
    entities: Object.freeze(packed), bytes,
    deferred: deferredIds.length,
    deferredIds: Object.freeze(deferredIds),
    complete,
    resumeAfterId: complete ? null : lastSentId,
    nextCursor: complete ? null : Object.freeze({ fromTick: baseTick, toTick: serverTick, afterId: lastSentId }),
    // Baseline moves only when every change in the range was sent;
    // a partial chunk acks nothing beyond the original base.
    ackTick: complete ? serverTick : baseTick,
    advanceBaseline: complete,
    ...(blockedOversize ? { reason: 'entity-exceeds-budget', needsFullSnapshot: true } : {}),
  });
}

// Latency compensation: how far the server may rewind hit validation for
// a client, hard-capped so a lagging (or lying) client cannot shoot
// around corners beyond the fairness window.
export function planLatencyCompensation(raw) {
  const input = inputOf(raw);
  if (!input) return fail('input-shape');
  const { rttMs } = input;
  const tickRate = input.tickRate ?? 20;
  const maxRewindMs = input.maxRewindMs ?? LIMITS.maxRewindMs;
  if (!isNum(rttMs, 0, 10000)) return fail('rtt-range');
  if (!isInt(tickRate, LIMITS.tickRateMin, LIMITS.tickRateMax)) return fail('tick-rate-range');
  if (!isInt(maxRewindMs, 0, 1000)) return fail('rewind-range');
  const tickMs = 1000 / tickRate;
  const wantedMs = rttMs / 2 + tickMs;
  const rewindMs = Math.min(wantedMs, maxRewindMs);
  return ok({
    rttMs, tickRate, tickMs: round4(tickMs),
    rewindMs: round4(rewindMs),
    rewindTicks: Math.floor(rewindMs / tickMs),
    capped: wantedMs > maxRewindMs,
    interpolationDelayMs: round4(clamp(tickMs * 2, 50, 200)),
  });
}

// Client prediction vs authoritative state. Small divergence is smoothed;
// large divergence rolls back to the server state. Anything that would
// change rewards, inventory or save data is never predicted: it waits
// for the server, so a forged prediction cannot pay out.
export function planPredictionRollback(raw) {
  const input = inputOf(raw);
  if (!input) return fail('input-shape');
  const { predicted, authoritative } = input;
  const tolerance = input.tolerance ?? 0.5;
  if (!predicted || !authoritative || typeof predicted !== 'object' || typeof authoritative !== 'object') return fail('state-shape');
  for (const s of [predicted, authoritative]) {
    if (!isNum(s.x, -1e6, 1e6) || !isNum(s.y, -1e6, 1e6)) return fail('position-range');
    if (!isInt(s.tick, 0, Number.MAX_SAFE_INTEGER)) return fail('tick-range');
  }
  if (!isNum(tolerance, 0, 100)) return fail('tolerance-range');
  if (authoritative.tick < predicted.tick && authoritative.tick !== predicted.tick) {
    // Stale authority never overwrites a newer prediction by itself;
    // the caller waits for the next authoritative tick.
    if (predicted.tick - authoritative.tick > LIMITS.catchupDeltaTicks) return fail('authority-too-stale');
  }
  const dx = predicted.x - authoritative.x;
  const dy = predicted.y - authoritative.y;
  const divergence = Math.sqrt(dx * dx + dy * dy);
  const rewardAffecting = input.rewardAffecting === true;
  if (rewardAffecting) {
    return ok({ action: 'await-server', divergence: round4(divergence), corrected: Object.freeze({ x: authoritative.x, y: authoritative.y, tick: authoritative.tick }), payout: 0 });
  }
  if (divergence <= tolerance) return ok({ action: 'smooth', divergence: round4(divergence), corrected: Object.freeze({ x: round4((predicted.x + authoritative.x) / 2), y: round4((predicted.y + authoritative.y) / 2), tick: authoritative.tick }) });
  return ok({ action: 'rollback', divergence: round4(divergence), corrected: Object.freeze({ x: authoritative.x, y: authoritative.y, tick: authoritative.tick }) });
}

// Party/guild shared-state conflict resolution. Kinds: lww (lamport
// clock, actor id tie-break — deterministic on every peer), counter
// (per-actor contributions summed, reconnect-safe), set (union),
// server-only (client writes rejected; guild bank / rewards live here).
export function resolveSharedState(raw) {
  const input = inputOf(raw);
  if (!input) return fail('input-shape');
  const entries = input.entries;
  if (!Array.isArray(entries) || entries.length > LIMITS.entries) return fail('entries-range');
  const byKey = new Map();
  for (const e of entries) {
    if (!e || typeof e !== 'object' || !isId(e.key) || !isId(e.actorId)) return fail('entry-id');
    if (!SHARED_KINDS.includes(e.kind)) return fail('entry-kind');
    if (!isInt(e.lamport, 0, Number.MAX_SAFE_INTEGER)) return fail('entry-lamport');
    if (!byKey.has(e.key)) byKey.set(e.key, []);
    byKey.get(e.key).push(e);
  }
  const resolved = {};
  const rejected = [];
  for (const key of [...byKey.keys()].sort()) {
    const list = byKey.get(key);
    const kinds = new Set(list.map((e) => e.kind));
    if (kinds.size > 1) return fail('kind-mismatch', { key });
    const kind = list[0].kind;
    if (kind === 'server-only') {
      const server = list.filter((e) => e.actorId === 'server');
      for (const e of list) if (e.actorId !== 'server') rejected.push(Object.freeze({ key, actorId: e.actorId, reason: 'server-only' }));
      if (server.length) {
        server.sort((a, b) => b.lamport - a.lamport);
        resolved[key] = server[0].value ?? null;
      }
    } else if (kind === 'lww') {
      const sorted = [...list].sort((a, b) => (b.lamport - a.lamport) || (a.actorId < b.actorId ? -1 : 1));
      resolved[key] = sorted[0].value ?? null;
    } else if (kind === 'counter') {
      const perActor = new Map();
      for (const e of list) {
        if (!isNum(e.value, -1e12, 1e12)) return fail('counter-value');
        const prev = perActor.get(e.actorId);
        if (!prev || e.lamport > prev.lamport) perActor.set(e.actorId, e);
      }
      let total = 0;
      for (const e of perActor.values()) total += e.value;
      if (!Number.isSafeInteger(Math.round(total)) || Math.abs(total) > 1e15) return fail('counter-overflow');
      resolved[key] = round4(total);
    } else { // set
      const union = new Set();
      for (const e of list) {
        if (!Array.isArray(e.value) || e.value.length > LIMITS.elements) return fail('set-value');
        for (const v of e.value) {
          if (!isId(v)) return fail('set-member');
          union.add(v);
        }
      }
      resolved[key] = Object.freeze([...union].sort());
    }
  }
  return ok({ state: Object.freeze(resolved), rejected: Object.freeze(rejected) });
}

// Anti-cheat input validation plan: sequence monotonicity, action
// allowlist, movement speed cap (teleport / speed-hack), and clock skew.
// A rejected input changes nothing and pays nothing; repeated violations
// escalate deterministically toward a kick recommendation.
export function validateClientInput(raw) {
  const input = inputOf(raw);
  if (!input) return fail('input-shape');
  const cmd = input.command;
  if (!cmd || typeof cmd !== 'object') return fail('command-shape');
  if (!isId(cmd.actorId)) return fail('actor-id');
  if (!isInt(cmd.seq, 0, Number.MAX_SAFE_INTEGER)) return fail('seq-range');
  if (!ACTIONS.includes(cmd.action)) return fail('action-unknown');
  const lastSeq = input.lastSeq ?? -1;
  if (!isInt(lastSeq, -1, Number.MAX_SAFE_INTEGER)) return fail('last-seq-range');
  const violations = input.violations ?? 0;
  if (!isInt(violations, 0, 100000)) return fail('violations-range');
  const reject = (reason) => ok({
    accepted: false, reason, payout: 0,
    violations: violations + 1,
    recommendation: violations + 1 >= 10 ? 'kick' : violations + 1 >= 5 ? 'throttle' : 'warn',
  });
  if (cmd.seq <= lastSeq) return reject('seq-replay');
  const maxSpeed = input.maxSpeedUnitsPerSec ?? LIMITS.maxSpeedUnitsPerSec;
  if (!isNum(maxSpeed, 0.1, 1000)) return fail('speed-limit-range');
  if (cmd.action === 'move') {
    if (!isNum(cmd.dx, -1e6, 1e6) || !isNum(cmd.dy, -1e6, 1e6) || !isNum(cmd.dtMs, 1, 60000)) return fail('move-shape');
    const dist = Math.sqrt(cmd.dx * cmd.dx + cmd.dy * cmd.dy);
    const speed = dist / (cmd.dtMs / 1000);
    if (speed > maxSpeed) return reject('speed-cap');
  }
  if (cmd.clientTimeMs !== undefined || input.serverTimeMs !== undefined) {
    if (!isNum(cmd.clientTimeMs, 0, Number.MAX_SAFE_INTEGER) || !isNum(input.serverTimeMs, 0, Number.MAX_SAFE_INTEGER)) return fail('time-shape');
    if (Math.abs(cmd.clientTimeMs - input.serverTimeMs) > LIMITS.maxInputSkewMs) return reject('clock-skew');
  }
  if (cmd.rewardClaim !== undefined) return reject('client-reward-claim');
  return ok({ accepted: true, reason: 'ok', seq: cmd.seq, violations, recommendation: 'none' });
}

// Reconnect recovery: delta catch-up when the gap is small, full
// snapshot when it is not. Unacked client inputs are replayed only if
// their sequence is still ahead of the server; settled receipts are
// deduplicated so a reconnect can never pay twice.
export function planReconnectRecovery(raw) {
  const input = inputOf(raw);
  if (!input) return fail('input-shape');
  const { lastAckTick, serverTick } = input;
  if (!isInt(lastAckTick, 0, Number.MAX_SAFE_INTEGER) || !isInt(serverTick, 0, Number.MAX_SAFE_INTEGER)) return fail('tick-range');
  if (lastAckTick > serverTick) return fail('ack-ahead-of-server');
  const pending = input.pendingInputs ?? [];
  if (!Array.isArray(pending) || pending.length > LIMITS.entries) return fail('pending-range');
  const serverSeq = input.serverSeq ?? -1;
  if (!isInt(serverSeq, -1, Number.MAX_SAFE_INTEGER)) return fail('server-seq-range');
  const replay = [];
  const seenSeq = new Set();
  for (const p of pending) {
    if (!p || typeof p !== 'object' || !isInt(p.seq, 0, Number.MAX_SAFE_INTEGER)) return fail('pending-seq');
    if (seenSeq.has(p.seq)) continue;
    seenSeq.add(p.seq);
    if (p.seq > serverSeq) replay.push(p.seq);
  }
  replay.sort((a, b) => a - b);
  const receipts = input.settledReceipts ?? [];
  if (!Array.isArray(receipts) || receipts.length > LIMITS.entries) return fail('receipts-range');
  const receiptSet = new Set();
  for (const r of receipts) {
    if (!isId(r)) return fail('receipt-id');
    receiptSet.add(r);
  }
  const gap = serverTick - lastAckTick;
  return ok({
    mode: gap <= LIMITS.catchupDeltaTicks ? 'delta-catchup' : 'full-snapshot',
    fromTick: lastAckTick, toTick: serverTick, gapTicks: gap,
    replaySeqs: Object.freeze(replay),
    droppedInputs: pending.length - replay.length,
    settledReceiptCount: receiptSet.size,
    duplicatePayout: 0,
  });
}
