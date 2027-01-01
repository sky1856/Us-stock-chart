// B07 time-sync — pure JS, zero dependencies, no DOM / Date / Math.random.
// Host supplies monotonic local time (integer microseconds). All core math is
// integer (BigInt only inside the hash), so fixed-tick stepping and replay are
// bit-identical on every engine.
//
// Guarantees:
//  - fixed tick: advance() consumes whole ticks only, remainder -> alpha
//  - spiral-of-death clamp: excess frame time is dropped and reported
//  - NTP-style offset/RTT from 4-timestamp samples, min-RTT window selection,
//    drift (ppm) estimate, slew-limited offset so synced time never rewinds
//  - replay log: per-tick inputs, hash-chained; exact duplicate = idempotent,
//    variant under same (tick,seq) = conflict, regression/gap handled typed
//  - hostile input fails closed: accessors/Proxies/cycles/__proto__/non-finite
//    are rejected with typed errors, never invoked; rejected calls mutate nothing
//  - snapshot/restore validated fully before commit; revision never decreases

export const VERSION = '1.0.0';
export const SNAPSHOT_VERSION = 1;

const MAX_TICK = 2 ** 48;              // headroom: tick*tickUs stays safe-ish, checked per op
const MAX_US = Number.MAX_SAFE_INTEGER - 2 ** 32;
const MAX_SAMPLES = 64;
const MAX_LOG_ENTRIES = 100000;
const MAX_PAYLOAD_DEPTH = 16;
const MAX_PAYLOAD_NODES = 4096;
const MAX_STRING = 4096;

export class TimeSyncError extends Error {
  constructor(code, message) { super(message); this.name = 'TimeSyncError'; this.code = code; }
}
const fail = (code, msg) => { throw new TimeSyncError(code, msg); };

// ---------- hostile-input-safe plain-data snapshot ----------
function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}
// Deep-copy plain JSON-like data via descriptors; getters are never invoked.
function snapshotPlain(value, depth = 0, budget = { n: MAX_PAYLOAD_NODES }, seen = new Set()) {
  if (depth > MAX_PAYLOAD_DEPTH) fail('PAYLOAD_TOO_DEEP', 'payload depth exceeded');
  if (--budget.n < 0) fail('PAYLOAD_TOO_LARGE', 'payload node budget exceeded');
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) fail('BAD_NUMBER', 'non-finite number in payload');
    return value === 0 ? 0 : value; // normalize -0
  }
  if (typeof value === 'string') {
    if (value.length > MAX_STRING) fail('PAYLOAD_TOO_LARGE', 'string too long');
    return value;
  }
  if (typeof value !== 'object') fail('BAD_PAYLOAD', `unsupported type ${typeof value}`);
  if (seen.has(value)) fail('BAD_PAYLOAD', 'cycle in payload');
  seen.add(value);
  try {
    let descs;
    try { descs = Object.getOwnPropertyDescriptors(value); }
    catch { fail('BAD_PAYLOAD', 'unreadable object (proxy?)'); }
    if (Array.isArray(value)) {
      const lenDesc = descs.length;
      if (!lenDesc || !('value' in lenDesc)) fail('BAD_PAYLOAD', 'bad array');
      const len = lenDesc.value;
      if (!Number.isSafeInteger(len) || len < 0 || len > MAX_PAYLOAD_NODES) fail('PAYLOAD_TOO_LARGE', 'array too large');
      const out = new Array(len);
      for (let i = 0; i < len; i++) {
        const d = descs[String(i)];
        if (!d) fail('BAD_PAYLOAD', 'sparse array');
        if (!('value' in d)) fail('BAD_PAYLOAD', 'accessor element rejected');
        out[i] = snapshotPlain(d.value, depth + 1, budget, seen);
      }
      for (const k of Object.keys(descs)) {
        if (k !== 'length' && !/^(0|[1-9]\d*)$/.test(k)) fail('BAD_PAYLOAD', 'array with extra keys rejected');
      }
      return out;
    }
    if (!isPlainObject(value)) fail('BAD_PAYLOAD', 'only plain objects allowed');
    const out = {};
    for (const k of Object.keys(descs).sort()) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') fail('BAD_PAYLOAD', `forbidden key ${k}`);
      const d = descs[k];
      if (!('value' in d)) fail('BAD_PAYLOAD', 'accessor property rejected');
      if (!d.enumerable) fail('BAD_PAYLOAD', 'non-enumerable property rejected');
      out[k] = snapshotPlain(d.value, depth + 1, budget, seen);
    }
    if (Object.getOwnPropertySymbols(value).length) fail('BAD_PAYLOAD', 'symbol keys rejected');
    return out;
  } finally { seen.delete(value); }
}
function deepFreeze(v) {
  if (v && typeof v === 'object') { for (const k of Object.keys(v)) deepFreeze(v[k]); Object.freeze(v); }
  return v;
}
// Canonical string: snapshotPlain already sorts keys, so JSON.stringify is stable.
const canonical = (v) => JSON.stringify(snapshotPlain(v));

// FNV-1a 64-bit over UTF-8-ish code units (deterministic, unkeyed: tamper-evidence only).
const FNV_OFFSET = 14695981039346656037n, FNV_PRIME = 1099511628211n, MASK64 = (1n << 64n) - 1n;
export function hashString(str) {
  if (typeof str !== 'string') fail('BAD_INPUT', 'hashString expects string');
  let h = FNV_OFFSET;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h = ((h ^ BigInt(c & 0xff)) * FNV_PRIME) & MASK64;
    h = ((h ^ BigInt(c >> 8)) * FNV_PRIME) & MASK64;
  }
  return h.toString(16).padStart(16, '0');
}
export const hashPlain = (v) => hashString(canonical(v));

// ---------- scalar validators ----------
function intIn(v, lo, hi, name, code = 'BAD_INPUT') {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < lo || v > hi)
    fail(code, `${name} must be a safe integer in [${lo}, ${hi}]`);
  return v;
}
const us = (v, name) => intIn(v, -MAX_US, MAX_US, name);

// ---------- NTP-style sample ----------
export function computeSample(sample) {
  const s = snapshotPlain(sample);
  if (!isPlainObject(s)) fail('BAD_SAMPLE', 'sample must be a plain object');
  const keys = Object.keys(s).sort().join(',');
  if (keys !== 'clientRecvUs,clientSendUs,serverRecvUs,serverSendUs')
    fail('BAD_SAMPLE', 'sample needs exactly clientSendUs, serverRecvUs, serverSendUs, clientRecvUs');
  const t0 = us(s.clientSendUs, 'clientSendUs'), t1 = us(s.serverRecvUs, 'serverRecvUs');
  const t2 = us(s.serverSendUs, 'serverSendUs'), t3 = us(s.clientRecvUs, 'clientRecvUs');
  if (t3 < t0) fail('BAD_SAMPLE', 'clientRecvUs before clientSendUs');
  if (t2 < t1) fail('BAD_SAMPLE', 'serverSendUs before serverRecvUs');
  const rttUs = (t3 - t0) - (t2 - t1);
  if (rttUs < 0) fail('BAD_SAMPLE', 'negative RTT (server processing exceeds round trip)');
  // offset = ((t1-t0)+(t2-t3))/2, integer, round-half-away-from-zero, overflow-safe via BigInt
  const num = (BigInt(t1) - BigInt(t0)) + (BigInt(t2) - BigInt(t3));
  const offsetUs = Number(num >= 0n ? (num + 1n) / 2n : -((-num + 1n) / 2n));
  if (!Number.isSafeInteger(offsetUs)) fail('BAD_SAMPLE', 'offset out of range');
  return deepFreeze({ clientMidUs: t0 + Math.floor((t3 - t0) / 2), offsetUs, rttUs });
}

// ---------- config ----------
function parseConfig(config) {
  const c = config === undefined ? {} : snapshotPlain(config);
  if (!isPlainObject(c)) fail('BAD_CONFIG', 'config must be a plain object');
  const allowed = new Set(['tickUs', 'maxFrameUs', 'maxStepsPerAdvance', 'maxRttUs',
    'sampleWindow', 'maxSlewUsPerTick', 'snapOnFirstSync', 'startTick', 'epochServerUs']);
  for (const k of Object.keys(c)) if (!allowed.has(k)) fail('BAD_CONFIG', `unknown config key ${k}`);
  const tickUs = c.tickUs === undefined ? 16667 : intIn(c.tickUs, 1, 10_000_000, 'tickUs', 'BAD_CONFIG');
  const cfg = {
    tickUs,
    maxFrameUs: c.maxFrameUs === undefined ? tickUs * 8 : intIn(c.maxFrameUs, tickUs, 60_000_000, 'maxFrameUs', 'BAD_CONFIG'),
    maxStepsPerAdvance: c.maxStepsPerAdvance === undefined ? 8 : intIn(c.maxStepsPerAdvance, 1, 10000, 'maxStepsPerAdvance', 'BAD_CONFIG'),
    maxRttUs: c.maxRttUs === undefined ? 1_000_000 : intIn(c.maxRttUs, 0, 60_000_000, 'maxRttUs', 'BAD_CONFIG'),
    sampleWindow: c.sampleWindow === undefined ? 16 : intIn(c.sampleWindow, 1, MAX_SAMPLES, 'sampleWindow', 'BAD_CONFIG'),
    maxSlewUsPerTick: c.maxSlewUsPerTick === undefined ? Math.max(1, Math.floor(tickUs / 4))
      : intIn(c.maxSlewUsPerTick, 0, tickUs, 'maxSlewUsPerTick', 'BAD_CONFIG'),
    snapOnFirstSync: c.snapOnFirstSync === undefined ? true : c.snapOnFirstSync,
    startTick: c.startTick === undefined ? 0 : intIn(c.startTick, 0, MAX_TICK, 'startTick', 'BAD_CONFIG'),
    epochServerUs: c.epochServerUs === undefined ? 0 : intIn(c.epochServerUs, -MAX_US, MAX_US, 'epochServerUs', 'BAD_CONFIG'),
  };
  if (typeof cfg.snapOnFirstSync !== 'boolean') fail('BAD_CONFIG', 'snapOnFirstSync must be boolean');
  // A frame clamp that can never be consumed in one advance would silently
  // accumulate; require the step budget to cover the clamp.
  if (cfg.maxStepsPerAdvance * tickUs < cfg.maxFrameUs)
    fail('BAD_CONFIG', 'maxStepsPerAdvance*tickUs must cover maxFrameUs');
  return deepFreeze(cfg);
}

// ---------- replay log (standalone, usable without a clock) ----------
function validateEntry(raw) {
  const e = snapshotPlain(raw);
  if (!isPlainObject(e)) fail('BAD_ENTRY', 'entry must be a plain object');
  const keys = Object.keys(e).sort().join(',');
  if (keys !== 'payload,seq,tick') fail('BAD_ENTRY', 'entry needs exactly tick, seq, payload');
  intIn(e.tick, 0, MAX_TICK, 'tick'); intIn(e.seq, 0, 2 ** 31 - 1, 'seq');
  return e; // payload already snapshotted plain data
}
const entryHash = (prevHash, e) => hashString(`${prevHash}|${e.tick}|${e.seq}|${canonical(e.payload)}`);

// Replay a log through a reducer. Deterministic: same log+initial => same hashes.
// reducer(state, tick, inputs[]) must return new plain-data state (not mutate-return same ref is allowed but snapshotted).
export function replayLog(log, reducer, initialState, options) {
  const l = snapshotPlain(log);
  if (!isPlainObject(l) || l.version !== SNAPSHOT_VERSION || !Array.isArray(l.entries))
    fail('BAD_LOG', 'log must be {version:1, entries:[...], ...}');
  if (l.entries.length > MAX_LOG_ENTRIES) fail('BAD_LOG', 'log too large');
  if (typeof reducer !== 'function') fail('BAD_INPUT', 'reducer must be a function');
  const opts = options === undefined ? {} : snapshotPlain(options);
  const fromTick = opts.fromTick === undefined ? null : intIn(opts.fromTick, 0, MAX_TICK, 'fromTick');
  const toTick = opts.toTick === undefined ? null : intIn(opts.toTick, 0, MAX_TICK, 'toTick');
  if (fromTick !== null && toTick !== null && toTick < fromTick) fail('BAD_INPUT', 'toTick < fromTick');

  // Validate whole log first (order, duplicates, chain) before running anything.
  const entries = l.entries.map(validateEntry);
  let prevHash = '0'.repeat(16), prevTick = -1, prevSeq = -1;
  const seen = new Map();
  for (const e of entries) {
    const key = `${e.tick}:${e.seq}`;
    const h = entryHash(prevHash, e);
    if (seen.has(key)) fail('REPLAY_CONFLICT', `duplicate (tick,seq) ${key} in log`);
    seen.set(key, h);
    if (e.tick < prevTick || (e.tick === prevTick && e.seq <= prevSeq))
      fail('REPLAY_REGRESSION', 'entries must be strictly increasing in (tick,seq)');
    prevTick = e.tick; prevSeq = e.seq; prevHash = h;
  }
  if (l.chainHash !== undefined && l.chainHash !== prevHash)
    fail('REPLAY_TAMPERED', 'chainHash mismatch');
  if (l.entryCount !== undefined && l.entryCount !== entries.length)
    fail('REPLAY_TAMPERED', 'entryCount mismatch');

  let state = snapshotPlain(initialState === undefined ? null : initialState);
  const start = fromTick ?? (entries.length ? entries[0].tick : 0);
  const end = toTick ?? (entries.length ? entries[entries.length - 1].tick : start - 1);
  if (end - start > 10_000_000) fail('BAD_LOG', 'replay tick span too large');
  const byTick = new Map();
  for (const e of entries) {
    if (e.tick < start || e.tick > end) continue;
    if (!byTick.has(e.tick)) byTick.set(e.tick, []);
    byTick.get(e.tick).push(deepFreeze({ seq: e.seq, payload: e.payload }));
  }
  const tickHashes = [];
  for (let t = start; t <= end; t++) {
    const inputs = deepFreeze(byTick.get(t) ?? []);
    let next;
    try { next = reducer(deepFreeze(snapshotPlain(state)), t, inputs); }
    catch (err) {
      if (err instanceof TimeSyncError) throw err;
      fail('REDUCER_ERROR', `reducer threw at tick ${t}: ${err && err.message ? err.message : 'unknown'}`);
    }
    state = snapshotPlain(next === undefined ? null : next);
    tickHashes.push(hashPlain(state));
  }
  const finalHash = hashPlain(state);
  if (l.finalStateHash !== undefined && fromTick === null && toTick === null && l.finalStateHash !== finalHash)
    fail('REPLAY_DIVERGED', 'final state hash mismatch');
  return deepFreeze({ state, finalHash, chainHash: prevHash, ticksRun: Math.max(0, end - start + 1), tickHashes });
}

// ---------- clock ----------
export function createTimeSync(config) {
  const cfg = parseConfig(config);
  let disposed = false, busy = false, revision = 0;
  let tick = cfg.startTick, accumulatorUs = 0, droppedUsTotal = 0, localUsTotal = 0;
  let samples = [];              // {offsetUs, rttUs, clientMidUs}
  let appliedOffsetUs = 0, targetOffsetUs = 0, synced = false, lastSyncedUs = null;
  let logEntries = [], logIndex = new Map(), chainHash = '0'.repeat(16), lastRecorded = null;

  const guard = () => { if (disposed) fail('DISPOSED', 'time-sync disposed'); if (busy) fail('REENTRANT', 'reentrant call rejected'); };
  const driftPpm = () => {
    if (samples.length < 2) return 0;
    const a = samples[0], b = samples[samples.length - 1];
    const dt = b.clientMidUs - a.clientMidUs;
    if (dt <= 0) return 0;
    const ppm = Math.round(((b.offsetUs - a.offsetUs) * 1_000_000) / dt);
    return Math.max(-500, Math.min(500, ppm));
  };
  const bestSample = () => samples.reduce((m, s) => (s.rttUs < m.rttUs ? s : m), samples[0]);

  const api = {
    version: VERSION,
    config: cfg,

    // Advance by host-measured elapsed local time. Returns whole ticks stepped.
    advance(elapsedUs) {
      guard(); busy = true;
      try {
        intIn(elapsedUs, 0, MAX_US, 'elapsedUs');
        let frame = elapsedUs, droppedUs = 0;
        if (frame > cfg.maxFrameUs) { droppedUs = frame - cfg.maxFrameUs; frame = cfg.maxFrameUs; }
        const total = accumulatorUs + frame;
        let steps = Math.floor(total / cfg.tickUs);
        if (steps > cfg.maxStepsPerAdvance) { // unreachable given config check, kept as fence
          droppedUs += (steps - cfg.maxStepsPerAdvance) * cfg.tickUs;
          steps = cfg.maxStepsPerAdvance;
        }
        if (tick + steps > MAX_TICK) fail('TICK_OVERFLOW', 'tick would overflow');
        // commit
        accumulatorUs = total - steps * cfg.tickUs;
        tick += steps; localUsTotal += elapsedUs; droppedUsTotal += droppedUs;
        // slew applied offset toward target, bounded per tick stepped;
        // slew <= tickUs and lastSyncedUs clamp below guarantee monotonicity
        if (synced && appliedOffsetUs !== targetOffsetUs) {
          const budget = cfg.maxSlewUsPerTick * steps; // 0 steps => no slew; advance(0) cannot fast-forward sync
          const diff = targetOffsetUs - appliedOffsetUs;
          appliedOffsetUs += Math.max(-budget, Math.min(budget, diff));
        }
        revision++;
        return deepFreeze({
          tick, steps, droppedUs, accumulatorUs,
          alphaPermille: Math.floor((accumulatorUs * 1000) / cfg.tickUs),
          alpha: accumulatorUs / cfg.tickUs,
        });
      } finally { busy = false; }
    },

    addSample(sample) {
      guard(); busy = true;
      try {
        const s = computeSample(sample);
        if (s.rttUs > cfg.maxRttUs) fail('SAMPLE_RTT_TOO_HIGH', `rtt ${s.rttUs}us exceeds maxRttUs`);
        if (samples.length && s.clientMidUs < samples[samples.length - 1].clientMidUs)
          fail('SAMPLE_REGRESSION', 'sample client time went backwards');
        const first = !synced;
        samples.push(s);
        if (samples.length > cfg.sampleWindow) samples = samples.slice(-cfg.sampleWindow);
        targetOffsetUs = bestSample().offsetUs;
        if (first && cfg.snapOnFirstSync) appliedOffsetUs = targetOffsetUs;
        synced = true; revision++;
        return deepFreeze({ offsetUs: s.offsetUs, rttUs: s.rttUs, targetOffsetUs, appliedOffsetUs, driftPpm: driftPpm(), synced });
      } finally { busy = false; }
    },

    // Synced (server-estimate) time for a host local timestamp; monotonic non-decreasing.
    syncedNowUs(localUs) {
      guard();
      us(localUs, 'localUs');
      let v = localUs + appliedOffsetUs;
      if (!Number.isSafeInteger(v)) fail('BAD_INPUT', 'synced time out of range');
      if (lastSyncedUs !== null && v < lastSyncedUs) v = lastSyncedUs;
      lastSyncedUs = v;
      return v;
    },

    serverUsAtTick(t) {
      guard(); intIn(t, 0, MAX_TICK, 'tick');
      const v = cfg.epochServerUs + t * cfg.tickUs;
      if (!Number.isSafeInteger(v)) fail('TICK_OVERFLOW', 'server time out of range');
      return v;
    },
    tickAtServerUs(serverUs) {
      guard(); us(serverUs, 'serverUs');
      const d = serverUs - cfg.epochServerUs;
      const t = Math.floor(d / cfg.tickUs);
      if (t < 0 || t > MAX_TICK) fail('BAD_INPUT', 'server time maps outside tick range');
      return t;
    },

    // Record an input for replay. Exact re-record is idempotent; a different
    // payload under the same (tick,seq) conflicts; going backwards regresses.
    record(tickIn, seq, payload) {
      guard(); busy = true;
      try {
        const e = validateEntry({ tick: tickIn, seq, payload });
        const key = `${e.tick}:${e.seq}`;
        const existing = logIndex.get(key);
        if (existing) {
          if (canonical(existing.payload) === canonical(e.payload))
            return deepFreeze({ recorded: false, duplicate: true, chainHash });
          fail('REPLAY_CONFLICT', `different payload already recorded at ${key}`);
        }
        if (lastRecorded && (e.tick < lastRecorded.tick ||
            (e.tick === lastRecorded.tick && e.seq < lastRecorded.seq)))
          fail('REPLAY_REGRESSION', 'record (tick,seq) went backwards');
        if (logEntries.length >= MAX_LOG_ENTRIES) fail('LOG_FULL', 'replay log full');
        chainHash = entryHash(chainHash, e);
        const stored = deepFreeze(e);
        logEntries.push(stored); logIndex.set(key, stored);
        lastRecorded = { tick: e.tick, seq: e.seq };
        revision++;
        return deepFreeze({ recorded: true, duplicate: false, chainHash });
      } finally { busy = false; }
    },

    exportReplay(finalState) {
      guard();
      const log = {
        version: SNAPSHOT_VERSION, tickUs: cfg.tickUs,
        entryCount: logEntries.length, chainHash,
        entries: logEntries.map((e) => ({ tick: e.tick, seq: e.seq, payload: snapshotPlain(e.payload) })),
      };
      if (finalState !== undefined) log.finalStateHash = hashPlain(finalState);
      return deepFreeze(log);
    },

    replay(log, reducer, initialState, options) {
      guard(); busy = true; // reducer reentering this clock is rejected
      try {
        const peek = snapshotPlain(log);
        if (isPlainObject(peek) && peek.tickUs !== undefined && peek.tickUs !== cfg.tickUs)
          fail('BAD_LOG', 'log tickUs does not match clock tickUs');
        return replayLog(log, reducer, initialState, options);
      }
      finally { busy = false; }
    },

    snapshot() {
      guard();
      const body = {
        version: SNAPSHOT_VERSION, revision, tick, accumulatorUs,
        droppedUsTotal, localUsTotal, appliedOffsetUs, targetOffsetUs, synced,
        lastSyncedUs, samples: samples.map((s) => ({ ...s })),
        chainHash, entries: logEntries.map((e) => ({ tick: e.tick, seq: e.seq, payload: snapshotPlain(e.payload) })),
        config: { ...cfg },
      };
      return deepFreeze({ ...body, checksum: hashPlain(body) });
    },

    // Full validation before any mutation; a failed restore changes nothing.
    restore(snap) {
      guard(); busy = true;
      try {
        const s = snapshotPlain(snap);
        if (!isPlainObject(s) || s.version !== SNAPSHOT_VERSION) fail('BAD_SNAPSHOT', 'bad snapshot version');
        const { checksum, ...body } = s;
        if (typeof checksum !== 'string' || hashPlain(body) !== checksum) fail('BAD_SNAPSHOT', 'checksum mismatch');
        if (canonical(body.config) !== canonical({ ...cfg })) fail('BAD_SNAPSHOT', 'config mismatch');
        intIn(body.revision, 0, MAX_TICK, 'revision');
        if (body.revision < revision) fail('SNAPSHOT_STALE', 'snapshot revision older than current');
        intIn(body.tick, 0, MAX_TICK, 'tick');
        intIn(body.accumulatorUs, 0, cfg.tickUs - 1, 'accumulatorUs');
        intIn(body.droppedUsTotal, 0, MAX_US, 'droppedUsTotal');
        intIn(body.localUsTotal, 0, MAX_US, 'localUsTotal');
        us(body.appliedOffsetUs, 'appliedOffsetUs'); us(body.targetOffsetUs, 'targetOffsetUs');
        if (typeof body.synced !== 'boolean') fail('BAD_SNAPSHOT', 'synced must be boolean');
        if (body.lastSyncedUs !== null) us(body.lastSyncedUs, 'lastSyncedUs');
        if (!Array.isArray(body.samples) || body.samples.length > cfg.sampleWindow) fail('BAD_SNAPSHOT', 'bad samples');
        const bodyKeys = Object.keys(body).sort().join(',');
        if (bodyKeys !== 'accumulatorUs,appliedOffsetUs,chainHash,config,droppedUsTotal,entries,lastSyncedUs,localUsTotal,revision,samples,synced,targetOffsetUs,tick,version')
          fail('BAD_SNAPSHOT', 'snapshot fields mismatch');
        for (const sm of body.samples) {
          if (!isPlainObject(sm) || Object.keys(sm).sort().join(',') !== 'clientMidUs,offsetUs,rttUs')
            fail('BAD_SNAPSHOT', 'bad sample row');
          us(sm.offsetUs, 'sample.offsetUs'); intIn(sm.rttUs, 0, cfg.maxRttUs, 'sample.rttUs'); us(sm.clientMidUs, 'sample.clientMidUs');
        }
        if (body.synced !== (body.samples.length > 0)) fail('BAD_SNAPSHOT', 'synced/samples inconsistent');
        if (!Array.isArray(body.entries) || body.entries.length > MAX_LOG_ENTRIES) fail('BAD_SNAPSHOT', 'bad entries');
        const entries = body.entries.map(validateEntry);
        let h = '0'.repeat(16), pt = -1, ps = -1; const idx = new Map();
        for (const e of entries) {
          const key = `${e.tick}:${e.seq}`;
          if (idx.has(key)) fail('BAD_SNAPSHOT', 'duplicate entry');
          if (e.tick < pt || (e.tick === pt && e.seq <= ps)) fail('BAD_SNAPSHOT', 'entries out of order');
          pt = e.tick; ps = e.seq; h = entryHash(h, e); idx.set(key, deepFreeze(e));
        }
        if (h !== body.chainHash) fail('BAD_SNAPSHOT', 'chainHash mismatch');
        // commit once
        revision = body.revision; tick = body.tick; accumulatorUs = body.accumulatorUs;
        droppedUsTotal = body.droppedUsTotal; localUsTotal = body.localUsTotal;
        appliedOffsetUs = body.appliedOffsetUs; targetOffsetUs = body.targetOffsetUs;
        synced = body.synced; lastSyncedUs = body.lastSyncedUs;
        samples = body.samples.map((sm) => deepFreeze({ ...sm }));
        logEntries = entries.map((e) => idx.get(`${e.tick}:${e.seq}`));
        logIndex = idx; chainHash = h;
        lastRecorded = entries.length ? { tick: entries[entries.length - 1].tick, seq: entries[entries.length - 1].seq } : null;
        return deepFreeze({ restored: true, revision, tick });
      } finally { busy = false; }
    },

    now() {
      guard();
      return deepFreeze({
        tick, accumulatorUs, alphaPermille: Math.floor((accumulatorUs * 1000) / cfg.tickUs),
        synced, appliedOffsetUs, targetOffsetUs,
        rttUs: samples.length ? bestSample().rttUs : null,
        driftPpm: driftPpm(), sampleCount: samples.length,
        droppedUsTotal, localUsTotal, revision, logEntries: logEntries.length, chainHash,
      });
    },

    dispose() { if (busy) fail('REENTRANT', 'dispose during operation rejected'); disposed = true; },
  };
  return Object.freeze(api);
}

export default createTimeSync;
