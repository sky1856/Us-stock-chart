// B09 Predictive Streaming — pure JS, zero dependencies, no I/O.
// Local-only module: no network, no filesystem, no GitHub interaction.
// Features: Markov next-key prediction, bounded LRU (entries + bytes + TTL + pins),
// in-flight dedupe, priority prefetch queue, refcounted cancellation with
// generation fencing so stale loader results can never enter the cache.

export const VERSION = '1.0.0';

const MAX_KEY_LENGTH = 256;
const MAX_CAPACITY = 100000;

export class CancelledError extends Error {
  constructor(message = 'cancelled') {
    super(message);
    this.name = 'CancelledError';
    this.code = 'ERR_CANCELLED';
  }
}

function isPlainObject(v) {
  if (v === null || typeof v !== 'object') return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

// Snapshot own data properties only; never invoke getters / toString / then.
function snapshotOptions(input, allowed) {
  if (input === undefined) return {};
  if (!isPlainObject(input)) throw new TypeError('options must be a plain object');
  const out = {};
  for (const key of allowed) {
    const desc = Object.getOwnPropertyDescriptor(input, key);
    if (!desc) continue;
    if (!('value' in desc)) throw new TypeError(`options.${key} must be a data property`);
    out[key] = desc.value;
  }
  return out;
}

function validateKey(key) {
  if (typeof key !== 'string' || key.length === 0 || key.length > MAX_KEY_LENGTH) {
    throw new TypeError(`key must be a non-empty string <= ${MAX_KEY_LENGTH} chars`);
  }
  return key;
}

function validateInt(value, name, min, max, fallback) {
  if (value === undefined) return fallback;
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be a safe integer in [${min}, ${max}]`);
  }
  return value;
}

function validateNumber(value, name, min, max, fallback) {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${name} must be a finite number in [${min}, ${max}]`);
  }
  return value;
}

function deepFreeze(v) {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}

// ---------------------------------------------------------------------------
// Cancellation source (AbortController-shaped, dependency-free)
// ---------------------------------------------------------------------------
export function createCancellationSource() {
  let aborted = false;
  let reason = null;
  const listeners = new Set();
  const signal = {
    get aborted() { return aborted; },
    get reason() { return reason; },
    throwIfAborted() { if (aborted) throw reason || new CancelledError(); },
    addEventListener(type, fn) {
      if (type !== 'abort' || typeof fn !== 'function') return;
      if (aborted) { queueMicrotask(() => { try { fn(); } catch { /* listener errors isolated */ } }); return; }
      listeners.add(fn);
    },
    removeEventListener(type, fn) { if (type === 'abort') listeners.delete(fn); },
  };
  return {
    signal,
    get aborted() { return aborted; },
    cancel(why) {
      if (aborted) return false; // exactly-once
      aborted = true;
      reason = why instanceof Error ? why : new CancelledError(typeof why === 'string' ? why : 'cancelled');
      const fns = [...listeners];
      listeners.clear();
      for (const fn of fns) { try { fn(); } catch { /* isolated */ } }
      return true;
    },
  };
}

function isSignalLike(s) {
  return s !== null && typeof s === 'object'
    && typeof s.aborted === 'boolean'
    && typeof s.addEventListener === 'function'
    && typeof s.removeEventListener === 'function';
}

// ---------------------------------------------------------------------------
// LRU cache: entry cap + byte cap + TTL + pins. Map order = LRU -> MRU.
// ---------------------------------------------------------------------------
export function createLRUCache(options) {
  const opts = snapshotOptions(options, ['capacity', 'maxBytes', 'ttlMs', 'now', 'onEvict']);
  const capacity = validateInt(opts.capacity, 'capacity', 1, MAX_CAPACITY, 128);
  const maxBytes = validateInt(opts.maxBytes, 'maxBytes', 1, Number.MAX_SAFE_INTEGER, 16 * 1024 * 1024);
  const ttlMs = validateNumber(opts.ttlMs, 'ttlMs', 0, Number.MAX_SAFE_INTEGER, 0); // 0 = no expiry
  const now = opts.now === undefined ? Date.now : opts.now;
  if (typeof now !== 'function') throw new TypeError('now must be a function');
  const onEvict = opts.onEvict;
  if (onEvict !== undefined && typeof onEvict !== 'function') throw new TypeError('onEvict must be a function');

  const entries = new Map(); // key -> {value, bytes, expiresAt, pinned}
  let totalBytes = 0;
  const stats = { hits: 0, misses: 0, evictions: 0, expirations: 0, bypassed: 0, sets: 0 };

  function clock() {
    const t = now();
    if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError('now() must return a finite number');
    return t;
  }
  function expired(e, t) { return e.expiresAt !== null && t >= e.expiresAt; }
  function remove(key, cause) {
    const e = entries.get(key);
    if (!e) return false;
    entries.delete(key);
    totalBytes -= e.bytes;
    if (cause === 'evict') stats.evictions += 1;
    if (cause === 'expire') stats.expirations += 1;
    if (onEvict && (cause === 'evict' || cause === 'expire')) {
      try { onEvict(key, e.value, cause); } catch { /* callback isolated */ }
    }
    return true;
  }
  function pruneExpired(t) {
    for (const [k, e] of [...entries]) if (expired(e, t)) remove(k, 'expire');
  }

  return {
    get capacity() { return capacity; },
    get maxBytes() { return maxBytes; },
    get size() { pruneExpired(clock()); return entries.size; },
    get bytes() { pruneExpired(clock()); return totalBytes; },

    get(key) {
      validateKey(key);
      const t = clock();
      const e = entries.get(key);
      if (!e) { stats.misses += 1; return undefined; }
      if (expired(e, t)) { remove(key, 'expire'); stats.misses += 1; return undefined; }
      entries.delete(key); entries.set(key, e); // promote to MRU
      stats.hits += 1;
      return e.value;
    },
    peek(key) { // no promotion, no hit/miss accounting
      validateKey(key);
      const e = entries.get(key);
      if (!e) return undefined;
      if (expired(e, clock())) { remove(key, 'expire'); return undefined; }
      return e.value;
    },
    has(key) {
      validateKey(key);
      const e = entries.get(key);
      if (!e) return false;
      if (expired(e, clock())) { remove(key, 'expire'); return false; }
      return true;
    },
    // Returns true if stored, false if bypassed (oversize / all pinned).
    set(key, value, bytes = 1) {
      validateKey(key);
      if (!Number.isSafeInteger(bytes) || bytes < 0) throw new RangeError('bytes must be a non-negative safe integer');
      const t = clock();
      pruneExpired(t);
      if (bytes > maxBytes) { stats.bypassed += 1; return false; }
      const existing = entries.get(key);
      const pinned = existing ? existing.pinned : false;
      if (existing) { entries.delete(key); totalBytes -= existing.bytes; }
      // Evict LRU-first, skipping pinned, until the new entry fits both caps.
      while (entries.size + 1 > capacity || totalBytes + bytes > maxBytes) {
        let victim = null;
        for (const [k, e] of entries) { if (!e.pinned) { victim = k; break; } }
        if (victim === null) { // everything pinned: bypass, restore nothing
          if (existing) { entries.set(key, existing); totalBytes += existing.bytes; }
          stats.bypassed += 1;
          return false;
        }
        remove(victim, 'evict');
      }
      entries.set(key, { value, bytes, expiresAt: ttlMs > 0 ? t + ttlMs : null, pinned });
      totalBytes += bytes;
      stats.sets += 1;
      return true;
    },
    delete(key) { validateKey(key); return remove(key, 'delete'); },
    pin(key) {
      validateKey(key);
      const e = entries.get(key);
      if (!e || expired(e, clock())) { if (e) remove(key, 'expire'); return false; }
      e.pinned = true; return true;
    },
    unpin(key) {
      validateKey(key);
      const e = entries.get(key);
      if (!e) return false;
      e.pinned = false; return true;
    },
    isPinned(key) { validateKey(key); const e = entries.get(key); return !!e && e.pinned; },
    clear() { entries.clear(); totalBytes = 0; },
    keys() { pruneExpired(clock()); return [...entries.keys()]; }, // LRU -> MRU
    stats() { return deepFreeze({ ...stats, size: entries.size, bytes: totalBytes, capacity, maxBytes }); },
  };
}

// ---------------------------------------------------------------------------
// Predictive streamer
// ---------------------------------------------------------------------------
export function createPredictiveStreamer(options) {
  const opts = snapshotOptions(options, [
    'loader', 'capacity', 'maxBytes', 'ttlMs', 'now', 'onEvict',
    'concurrency', 'maxQueue', 'maxPredictions', 'maxTrackedKeys',
    'estimateSize', 'autoPrefetch',
  ]);
  if (typeof opts.loader !== 'function') throw new TypeError('loader must be a function');
  const loader = opts.loader;
  const concurrency = validateInt(opts.concurrency, 'concurrency', 1, 64, 2);
  const maxQueue = validateInt(opts.maxQueue, 'maxQueue', 0, MAX_CAPACITY, 64);
  const maxPredictions = validateInt(opts.maxPredictions, 'maxPredictions', 0, 64, 4);
  const maxTrackedKeys = validateInt(opts.maxTrackedKeys, 'maxTrackedKeys', 1, MAX_CAPACITY, 1024);
  const estimateSize = opts.estimateSize;
  if (estimateSize !== undefined && typeof estimateSize !== 'function') throw new TypeError('estimateSize must be a function');
  const autoPrefetch = opts.autoPrefetch === undefined ? true : opts.autoPrefetch;
  if (typeof autoPrefetch !== 'boolean') throw new TypeError('autoPrefetch must be a boolean');

  const cache = createLRUCache({
    capacity: opts.capacity, maxBytes: opts.maxBytes, ttlMs: opts.ttlMs,
    now: opts.now, onEvict: opts.onEvict,
  });

  let disposed = false;
  let generation = 0;
  let lastObserved = null;
  const transitions = new Map(); // from -> Map(to -> count)
  const jobs = new Map();        // key -> job (queued or running)
  const queue = [];              // queued jobs, re-sorted on insert
  let running = 0;
  const stats = {
    demandLoads: 0, prefetchLoads: 0, deduped: 0, cancelled: 0,
    queueDropped: 0, loadErrors: 0, sizeErrors: 0, predictionsServed: 0,
  };

  function assertAlive() { if (disposed) throw new CancelledError('streamer disposed'); }

  // --- prediction model ---------------------------------------------------
  function observe(key) {
    validateKey(key);
    assertAlive();
    if (lastObserved !== null && lastObserved !== key) {
      let row = transitions.get(lastObserved);
      if (!row) {
        if (transitions.size >= maxTrackedKeys) {
          // Drop the least-tracked source row to stay bounded.
          let victim = null; let victimTotal = Infinity;
          for (const [k, r] of transitions) {
            let total = 0; for (const c of r.values()) total += c;
            if (total < victimTotal) { victimTotal = total; victim = k; }
          }
          if (victim !== null) transitions.delete(victim);
        }
        row = new Map();
        transitions.set(lastObserved, row);
      }
      row.set(key, Math.min((row.get(key) || 0) + 1, Number.MAX_SAFE_INTEGER));
      if (row.size > 64) { // prune weakest transition in this row
        let victim = null; let min = Infinity;
        for (const [k, c] of row) if (c < min) { min = c; victim = k; }
        if (victim !== null && victim !== key) row.delete(victim);
      }
    }
    lastObserved = key;
  }

  function predict(key, limit) {
    validateKey(key);
    const lim = validateInt(limit, 'limit', 0, 64, maxPredictions);
    const row = transitions.get(key);
    if (!row || lim === 0) return deepFreeze([]);
    const total = [...row.values()].reduce((a, b) => a + b, 0);
    const ranked = [...row.entries()]
      .filter(([to]) => to !== key)
      .sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : 1))
      .slice(0, lim)
      .map(([to, count]) => ({ key: to, count, score: total > 0 ? count / total : 0 }));
    return deepFreeze(ranked);
  }

  // --- job engine ---------------------------------------------------------
  function settleWaiter(job, waiter, ok, payload) {
    if (waiter.settled) return; // exactly-once
    waiter.settled = true;
    job.waiters.delete(waiter);
    if (waiter.signal && waiter.onAbort) {
      try { waiter.signal.removeEventListener('abort', waiter.onAbort); } catch { /* ignore */ }
    }
    if (ok) waiter.resolve(payload); else waiter.reject(payload);
  }

  function finishJob(job) {
    if (jobs.get(job.key) === job) jobs.delete(job.key);
    const qi = queue.indexOf(job);
    if (qi >= 0) queue.splice(qi, 1);
    if (job.state === 'running') running -= 1;
    job.state = 'done';
  }

  function cancelJob(job, why) {
    if (job.state === 'done' || job.cancelled) return false;
    job.cancelled = true;
    stats.cancelled += 1;
    const err = why instanceof Error ? why : new CancelledError(typeof why === 'string' ? why : 'cancelled');
    job.source.cancel(err);
    for (const waiter of [...job.waiters]) settleWaiter(job, waiter, false, err);
    finishJob(job);
    pump();
    return true;
  }

  function maybeCancelOrphan(job) {
    // Last waiter left (external abort): cancel the shared load.
    if (job.state !== 'done' && job.waiters.size === 0 && !job.keepAlive) {
      cancelJob(job, 'all waiters cancelled');
    }
  }

  function sizeOf(key, value) {
    if (!estimateSize) return 1;
    try {
      const n = estimateSize(value, key);
      if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) throw new RangeError('bad size');
      return Math.ceil(n);
    } catch {
      stats.sizeErrors += 1;
      return null; // bypass cache, still deliver value
    }
  }

  function startJob(job) {
    job.state = 'running';
    running += 1;
    if (job.demand) stats.demandLoads += 1; else stats.prefetchLoads += 1;
    const jobGeneration = generation;
    let result;
    try {
      result = loader(job.key, job.source.signal);
    } catch (err) {
      completeJob(job, jobGeneration, false, err);
      return;
    }
    // Promise.resolve assimilates thenables; a hostile then that throws
    // becomes a rejection instead of escaping synchronously.
    Promise.resolve(result).then(
      (value) => completeJob(job, jobGeneration, true, value),
      (err) => completeJob(job, jobGeneration, false, err),
    );
  }

  function completeJob(job, jobGeneration, ok, payload) {
    // Generation / cancellation fence: stale results never cache, never settle.
    if (job.state === 'done' || job.cancelled || disposed || jobGeneration !== generation) return;
    if (jobs.get(job.key) !== job) return;
    const waiters = [...job.waiters];
    finishJob(job);
    if (ok) {
      const bytes = sizeOf(job.key, payload);
      if (bytes !== null) cache.set(job.key, payload, bytes);
      for (const w of waiters) settleWaiter(job, w, true, payload);
    } else {
      stats.loadErrors += 1;
      const err = payload instanceof Error ? payload : new Error(String(payload));
      for (const w of waiters) settleWaiter(job, w, false, err);
    }
    pump();
  }

  function pump() {
    if (disposed) return;
    while (running < concurrency && queue.length > 0) {
      // Highest priority first; demand (priority 2) > prefetch score (0..1).
      queue.sort((a, b) => (b.priority - a.priority) || (a.seq - b.seq));
      const job = queue.shift();
      if (job.state !== 'queued' || job.cancelled) continue;
      startJob(job);
    }
  }

  let seq = 0;
  function enqueue(key, { demand, priority, keepAlive, deferPump }) {
    let job = jobs.get(key);
    if (job) {
      if (demand && job.priority < 2) { job.priority = 2; job.demand = true; }
      if (keepAlive) job.keepAlive = true;
      return { job, created: false };
    }
    job = {
      key, demand, priority, keepAlive: !!keepAlive,
      state: 'queued', cancelled: false, seq: seq++,
      waiters: new Set(), source: createCancellationSource(),
    };
    jobs.set(key, job);
    queue.push(job);
    // Bounded queue: drop lowest-priority queued prefetch jobs beyond cap.
    // Demand jobs are never dropped; they may exceed maxQueue.
    const queuedPrefetch = queue.filter((j) => !j.demand);
    if (queuedPrefetch.length > maxQueue) {
      queuedPrefetch.sort((a, b) => (a.priority - b.priority) || (b.seq - a.seq));
      for (const victim of queuedPrefetch.slice(0, queuedPrefetch.length - maxQueue)) {
        if (victim.waiters.size === 0) { stats.queueDropped += 1; cancelJob(victim, 'queue overflow'); }
      }
    }
    if (!deferPump) pump();
    return { job, created: true };
  }

  function attachWaiter(job, signal) {
    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject, settled: false, signal: signal || null, onAbort: null };
      job.waiters.add(waiter);
      if (signal) {
        waiter.onAbort = () => {
          const err = signal.reason instanceof Error ? signal.reason : new CancelledError('aborted by caller');
          settleWaiter(job, waiter, false, err);
          maybeCancelOrphan(job);
        };
        signal.addEventListener('abort', waiter.onAbort);
        if (signal.aborted) waiter.onAbort();
      }
    });
  }

  function maybePrefetch(fromKey) {
    if (!autoPrefetch || disposed || maxPredictions === 0) return;
    for (const p of predict(fromKey)) {
      if (cache.has(p.key) || jobs.has(p.key)) continue;
      enqueue(p.key, { demand: false, priority: p.score, keepAlive: true });
    }
  }

  // --- public API ---------------------------------------------------------
  async function get(key, options) {
    validateKey(key);
    assertAlive();
    const o = snapshotOptions(options, ['signal', 'observe']);
    if (o.signal !== undefined && !isSignalLike(o.signal)) throw new TypeError('signal must be AbortSignal-like');
    if (o.signal && o.signal.aborted) {
      throw o.signal.reason instanceof Error ? o.signal.reason : new CancelledError('aborted by caller');
    }
    const cached = cache.get(key);
    if (cached !== undefined) {
      if (o.observe !== false) { observe(key); maybePrefetch(key); }
      return cached;
    }
    const existing = jobs.get(key);
    if (existing) stats.deduped += 1;
    const { job } = enqueue(key, { demand: true, priority: 2, keepAlive: false, deferPump: true });
    if (o.observe !== false) observe(key);
    // Attach the waiter BEFORE pumping: a synchronously-throwing loader
    // completes inside pump(), and must find its waiter already registered.
    const pending = attachWaiter(job, o.signal);
    pump();
    const value = await pending;
    maybePrefetch(key);
    return value;
  }

  // Fire-and-forget warm-up. Returns keys actually scheduled (not cached/running).
  function prefetch(keys) {
    assertAlive();
    if (!Array.isArray(keys)) throw new TypeError('keys must be an array');
    if (keys.length > MAX_CAPACITY) throw new RangeError('too many keys');
    const scheduled = [];
    for (const key of keys) {
      validateKey(key);
      if (cache.has(key) || jobs.has(key)) continue;
      enqueue(key, { demand: false, priority: 1, keepAlive: true });
      scheduled.push(key);
    }
    return deepFreeze(scheduled);
  }

  function cancel(key, why) {
    validateKey(key);
    const job = jobs.get(key);
    if (!job) return false;
    return cancelJob(job, why);
  }

  function cancelAll(why) {
    let n = 0;
    for (const job of [...jobs.values()]) if (cancelJob(job, why)) n += 1;
    return n;
  }

  function dispose() {
    if (disposed) return false;
    disposed = true;
    generation += 1; // fence every in-flight completion
    cancelAll('streamer disposed');
    cache.clear();
    transitions.clear();
    lastObserved = null;
    return true;
  }

  return {
    version: VERSION,
    get,
    prefetch,
    observe,
    predict,
    cancel,
    cancelAll,
    dispose,
    get disposed() { return disposed; },
    has(key) { validateKey(key); return cache.has(key); },
    peek(key) { validateKey(key); return cache.peek(key); },
    delete(key) { validateKey(key); return cache.delete(key); },
    pin(key) { validateKey(key); return cache.pin(key); },
    unpin(key) { validateKey(key); return cache.unpin(key); },
    clearCache() { cache.clear(); },
    inFlight(key) { validateKey(key); return jobs.has(key); },
    stats() {
      return deepFreeze({
        ...stats,
        cache: cache.stats(),
        queued: queue.length,
        running,
        trackedKeys: transitions.size,
        disposed,
      });
    },
    snapshot() {
      return deepFreeze({
        version: VERSION,
        disposed,
        lastObserved,
        cachedKeys: cache.keys(),
        inFlightKeys: [...jobs.keys()],
        queuedKeys: queue.map((j) => j.key),
        stats: { ...stats },
      });
    },
  };
}

export default createPredictiveStreamer;
