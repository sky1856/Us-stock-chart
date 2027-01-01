'use strict';
/**
 * B05 Dynamic Pathfinding — pure JS, no DOM / no I/O / deterministic.
 * Grid A* (8-dir, no corner cutting) + dynamic obstacles + congestion field.
 *
 * Cost model (enter-cell):
 *   stepCost = baseStep * (1 + congestionWeight * congestion[cell])
 *   baseStep = 1 (orthogonal) | sqrt(2) (diagonal)
 * Heuristic = octile distance (admissible: congestion term >= 0).
 * Tie-breaking is fully deterministic: (f, h, insertionSeq).
 *
 * All public entry points fail closed with {ok:false,error} on hostile /
 * out-of-bounds input; they never throw for caller input and never invoke
 * caller getters (inputs are snapshotted via own-property descriptors).
 */
const VERSION = '1.0.0';
const MAX_DIM = 256;
const MAX_CELLS = 65536;
const MAX_CONGESTION = 100;
const MAX_WEIGHT = 100;
const SQRT2 = Math.SQRT2;

function isPlainDataObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  try {
    const p = Object.getPrototypeOf(v);
    return p === Object.prototype || p === null;
  } catch { return false; }
}
/** Snapshot own data properties only; reject accessors / proxies. */
function snapshot(obj, keys) {
  try {
    if (!isPlainDataObject(obj)) return null;
    const out = {};
    for (const k of keys) {
      const d = Object.getOwnPropertyDescriptor(obj, k);
      if (!d) { out[k] = undefined; continue; }
      if (!('value' in d)) return null; // getter/setter -> hostile
      out[k] = d.value;
    }
    return out;
  } catch { return null; }
}
function isInt(v) { return typeof v === 'number' && Number.isSafeInteger(v); }
function isFiniteNum(v) { return typeof v === 'number' && Number.isFinite(v); }
const fail = (error) => Object.freeze({ ok: false, error });

function createPathfinder(config) {
  const cfg = snapshot(config ?? {}, ['width', 'height', 'congestionWeight', 'allowDiagonal']);
  if (!cfg) return fail('invalid-config');
  const width = cfg.width, height = cfg.height;
  if (!isInt(width) || !isInt(height) || width < 1 || height < 1 ||
      width > MAX_DIM || height > MAX_DIM || width * height > MAX_CELLS) {
    return fail('invalid-dimensions');
  }
  const congestionWeight = cfg.congestionWeight === undefined ? 1 : cfg.congestionWeight;
  if (!isFiniteNum(congestionWeight) || congestionWeight < 0 || congestionWeight > MAX_WEIGHT) {
    return fail('invalid-congestion-weight');
  }
  const allowDiagonal = cfg.allowDiagonal === undefined ? true : cfg.allowDiagonal;
  if (typeof allowDiagonal !== 'boolean') return fail('invalid-allow-diagonal');

  const n = width * height;
  const blocked = new Uint8Array(n);
  const congestion = new Float64Array(n);
  // Reusable A* scratch (generation-stamped) — no per-query grid allocation.
  const _g = new Float64Array(n), _from = new Int32Array(n);
  const _gStamp = new Int32Array(n), _closedStamp = new Int32Array(n);
  let _gen = 0; const _heap = [];
  let revision = 0; // bumps on every world mutation; paths carry it

  const idx = (x, y) => y * width + x;
  const inBounds = (x, y) => isInt(x) && isInt(y) && x >= 0 && y >= 0 && x < width && y < height;

  function parsePoint(p) {
    const s = snapshot(p, ['x', 'y']);
    if (!s || !inBounds(s.x, s.y)) return null;
    return s;
  }
  function parseCellList(list) {
    try {
      if (!Array.isArray(list) || list.length > MAX_CELLS) return null;
      // Reject accessor elements / holes-as-getters via descriptors.
      const out = [];
      for (let i = 0; i < list.length; i++) {
        const d = Object.getOwnPropertyDescriptor(list, String(i));
        if (!d || !('value' in d)) return null;
        const pt = parsePoint(d.value);
        if (!pt) return null;
        out.push(pt);
      }
      return out;
    } catch { return null; }
  }

  // --- dynamic obstacles -------------------------------------------------
  function setObstacles(cells, value) {
    const pts = parseCellList(cells);
    if (!pts || typeof value !== 'boolean') return fail('invalid-cells');
    // Preflight done above; commit atomically.
    let changed = 0;
    for (const p of pts) {
      const i = idx(p.x, p.y);
      const v = value ? 1 : 0;
      if (blocked[i] !== v) { blocked[i] = v; changed++; }
    }
    if (changed) revision++;
    return Object.freeze({ ok: true, changed, revision });
  }

  // --- congestion field --------------------------------------------------
  function addCongestion(cells, amount) {
    const pts = parseCellList(cells);
    if (!pts || !isFiniteNum(amount) || amount < 0 || amount > MAX_CONGESTION) {
      return fail('invalid-congestion');
    }
    for (const p of pts) {
      const i = idx(p.x, p.y);
      congestion[i] = Math.min(MAX_CONGESTION, congestion[i] + amount);
    }
    if (pts.length && amount > 0) revision++;
    return Object.freeze({ ok: true, revision });
  }
  /** Spread congestion around agent positions (radius 1 falloff 0.5). */
  function reportAgents(positions, amountPerAgent) {
    const pts = parseCellList(positions);
    const amt = amountPerAgent === undefined ? 1 : amountPerAgent;
    if (!pts || !isFiniteNum(amt) || amt < 0 || amt > MAX_CONGESTION) return fail('invalid-agents');
    for (const p of pts) {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = p.x + dx, y = p.y + dy;
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const w = (dx === 0 && dy === 0) ? 1 : 0.5;
        const i = idx(x, y);
        congestion[i] = Math.min(MAX_CONGESTION, congestion[i] + amt * w);
      }
    }
    if (pts.length && amt > 0) revision++;
    return Object.freeze({ ok: true, revision });
  }
  function decayCongestion(factor) {
    if (!isFiniteNum(factor) || factor < 0 || factor > 1) return fail('invalid-decay');
    let any = false;
    for (let i = 0; i < n; i++) {
      if (congestion[i] !== 0) { congestion[i] *= factor; if (congestion[i] < 1e-9) congestion[i] = 0; any = true; }
    }
    if (any) revision++;
    return Object.freeze({ ok: true, revision });
  }
  function clearCongestion() {
    congestion.fill(0); revision++;
    return Object.freeze({ ok: true, revision });
  }

  // --- A* ----------------------------------------------------------------
  const DIRS = allowDiagonal
    ? [[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,SQRT2],[1,-1,SQRT2],[-1,1,SQRT2],[-1,-1,SQRT2]]
    : [[1,0,1],[-1,0,1],[0,1,1],[0,-1,1]];
  function heuristic(x, y, gx, gy) {
    const dx = Math.abs(x - gx), dy = Math.abs(y - gy);
    return allowDiagonal ? Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy) : dx + dy;
  }

  function findPath(start, goal, options) {
    const s = parsePoint(start), g = parsePoint(goal);
    if (!s || !g) return fail('invalid-endpoint');
    let maxExpansions = n;
    if (options !== undefined) {
      const o = snapshot(options, ['maxExpansions', 'ignoreCongestion']);
      if (!o) return fail('invalid-options');
      if (o.maxExpansions !== undefined) {
        if (!isInt(o.maxExpansions) || o.maxExpansions < 1 || o.maxExpansions > MAX_CELLS) return fail('invalid-max-expansions');
        maxExpansions = o.maxExpansions;
      }
      var ignoreCongestion = o.ignoreCongestion === true;
      if (o.ignoreCongestion !== undefined && typeof o.ignoreCongestion !== 'boolean') return fail('invalid-options');
    }
    const si = idx(s.x, s.y), gi = idx(g.x, g.y);
    if (blocked[si]) return fail('start-blocked');
    if (blocked[gi]) return fail('goal-blocked');
    if (si === gi) {
      return Object.freeze({ ok: true, path: Object.freeze([Object.freeze({ x: s.x, y: s.y })]),
        cost: 0, expansions: 0, revision });
    }
    if (++_gen === 0x7fffffff) { _gStamp.fill(0); _closedStamp.fill(0); _gen = 1; }
    const gen = _gen;
    const gOf = (i) => _gStamp[i] === gen ? _g[i] : Infinity;
    const isClosed = (i) => _closedStamp[i] === gen;
    // Binary heap ordered by (f, h, seq) — deterministic.
    const heap = _heap; heap.length = 0; let seq = 0;
    const less = (a, b) => a.f !== b.f ? a.f < b.f : (a.h !== b.h ? a.h < b.h : a.seq < b.seq);
    const push = (node) => { heap.push(node); let i = heap.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break;
        [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop();
      if (heap.length) { heap[0] = last; let i = 0;
        for (;;) { const l = 2*i+1, r = l+1; let m = i;
          if (l < heap.length && less(heap[l], heap[m])) m = l;
          if (r < heap.length && less(heap[r], heap[m])) m = r;
          if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } }
      return top; };

    _gStamp[si] = gen; _g[si] = 0; _from[si] = -1;
    const h0 = heuristic(s.x, s.y, g.x, g.y);
    push({ i: si, f: h0, h: h0, seq: seq++ });
    let expansions = 0, found = false;

    while (heap.length) {
      const cur = pop();
      if (isClosed(cur.i)) continue;
      _closedStamp[cur.i] = gen;
      expansions++;
      if (cur.i === gi) { found = true; break; }
      if (expansions >= maxExpansions) return fail('expansion-budget-exceeded');
      const cx = cur.i % width, cy = (cur.i / width) | 0;
      for (const [dx, dy, base] of DIRS) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const ni = idx(nx, ny);
        if (blocked[ni] || isClosed(ni)) continue;
        if (dx !== 0 && dy !== 0) {
          // No corner cutting through either orthogonal neighbour.
          if (blocked[idx(cx + dx, cy)] || blocked[idx(cx, cy + dy)]) continue;
        }
        const cong = ignoreCongestion ? 0 : congestion[ni];
        const tentative = _g[cur.i] + base * (1 + congestionWeight * cong);
        if (tentative < gOf(ni) - 1e-12) {
          _gStamp[ni] = gen; _g[ni] = tentative;
          _from[ni] = cur.i;
          const h = heuristic(nx, ny, g.x, g.y);
          push({ i: ni, f: tentative + h, h, seq: seq++ });
        }
      }
    }
    heap.length = 0;
    if (!found) return fail('no-path');
    const rev = [];
    for (let i = gi; i !== -1; i = _from[i]) rev.push(i);
    rev.reverse();
    const path = rev.map((i) => Object.freeze({ x: i % width, y: (i / width) | 0 }));
    return Object.freeze({ ok: true, path: Object.freeze(path), cost: _g[gi], expansions, revision });
  }

  /** Is a previously returned path still traversable in the current world? */
  function validatePath(path) {
    const pts = parseCellList(path);
    if (!pts || pts.length === 0) return fail('invalid-path');
    for (let k = 0; k < pts.length; k++) {
      if (blocked[idx(pts[k].x, pts[k].y)]) {
        return Object.freeze({ ok: true, valid: false, reason: 'blocked', at: k, revision });
      }
      if (k > 0) {
        const dx = pts[k].x - pts[k-1].x, dy = pts[k].y - pts[k-1].y;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1 || (dx === 0 && dy === 0)) {
          return Object.freeze({ ok: true, valid: false, reason: 'non-adjacent', at: k, revision });
        }
        if (!allowDiagonal && dx !== 0 && dy !== 0) {
          return Object.freeze({ ok: true, valid: false, reason: 'diagonal-disabled', at: k, revision });
        }
        if (dx !== 0 && dy !== 0 &&
            (blocked[idx(pts[k-1].x + dx, pts[k-1].y)] || blocked[idx(pts[k-1].x, pts[k-1].y + dy)])) {
          return Object.freeze({ ok: true, valid: false, reason: 'corner-cut', at: k, revision });
        }
      }
    }
    return Object.freeze({ ok: true, valid: true, revision });
  }

  /** Current cost of a path under today's congestion (Infinity if blocked). */
  function pathCost(path) {
    const pts = parseCellList(path);
    if (!pts || pts.length === 0) return fail('invalid-path');
    let cost = 0;
    for (let k = 0; k < pts.length; k++) {
      if (blocked[idx(pts[k].x, pts[k].y)]) return Object.freeze({ ok: true, cost: Infinity, revision });
      if (k > 0) {
        const dx = Math.abs(pts[k].x - pts[k-1].x), dy = Math.abs(pts[k].y - pts[k-1].y);
        if (dx > 1 || dy > 1 || (dx === 0 && dy === 0)) return fail('invalid-path');
        const base = (dx && dy) ? SQRT2 : 1;
        cost += base * (1 + congestionWeight * congestion[idx(pts[k].x, pts[k].y)]);
      }
    }
    return Object.freeze({ ok: true, cost, revision });
  }

  /**
   * Dynamic replan decision: replan if path invalid, or if congestion has
   * raised its cost by more than `threshold` (relative) vs. planned cost.
   */
  function needsReplan(path, plannedCost, threshold) {
    if (!isFiniteNum(plannedCost) || plannedCost < 0) return fail('invalid-planned-cost');
    const t = threshold === undefined ? 0.25 : threshold;
    if (!isFiniteNum(t) || t < 0 || t > 100) return fail('invalid-threshold');
    const v = validatePath(path);
    if (!v.ok) return v;
    if (!v.valid) return Object.freeze({ ok: true, replan: true, reason: v.reason, revision });
    const c = pathCost(path);
    if (!c.ok) return c;
    const limit = plannedCost === 0 ? 0 : plannedCost * (1 + t);
    return Object.freeze({ ok: true, replan: c.cost > limit + 1e-12,
      reason: c.cost > limit + 1e-12 ? 'congestion' : 'none', currentCost: c.cost, revision });
  }

  function serialize() {
    const obs = [], cong = [];
    for (let i = 0; i < n; i++) {
      if (blocked[i]) obs.push(i);
      if (congestion[i] !== 0) cong.push([i, congestion[i]]);
    }
    return Object.freeze({ ok: true, version: VERSION, width, height, congestionWeight,
      allowDiagonal, revision, obstacles: Object.freeze(obs),
      congestion: Object.freeze(cong.map((e) => Object.freeze(e))) });
  }

  const api = {
    ok: true, version: VERSION, width, height,
    get revision() { return revision; },
    setObstacles: (cells) => setObstacles(cells, true),
    clearObstacles: (cells) => setObstacles(cells, false),
    addCongestion, reportAgents, decayCongestion, clearCongestion,
    findPath, validatePath, pathCost, needsReplan, serialize,
    isBlocked: (x, y) => inBounds(x, y) ? blocked[idx(x, y)] === 1 : null,
    congestionAt: (x, y) => inBounds(x, y) ? congestion[idx(x, y)] : null,
    // Internal restore hook used only by restorePathfinder (validated there).
    _restore(obsIdx, congEntries, rev) {
      blocked.fill(0); congestion.fill(0);
      for (const i of obsIdx) blocked[i] = 1;
      for (const [i, v] of congEntries) congestion[i] = v;
      revision = rev;
    },
  };
  return Object.freeze(api);
}

function restorePathfinder(data) {
  const s = snapshot(data, ['version', 'width', 'height', 'congestionWeight',
    'allowDiagonal', 'revision', 'obstacles', 'congestion']);
  if (!s || s.version !== VERSION) return fail('invalid-snapshot');
  if (!isInt(s.revision) || s.revision < 0 || s.revision > Number.MAX_SAFE_INTEGER - 1) {
    return fail('invalid-snapshot');
  }
  const pf = createPathfinder({ width: s.width, height: s.height,
    congestionWeight: s.congestionWeight, allowDiagonal: s.allowDiagonal });
  if (!pf.ok && pf.error) return pf;
  const n = s.width * s.height;
  // Validate everything before mutating (atomic restore).
  try {
    if (!Array.isArray(s.obstacles) || s.obstacles.length > n) return fail('invalid-snapshot');
    const seen = new Set();
    for (let k = 0; k < s.obstacles.length; k++) {
      const d = Object.getOwnPropertyDescriptor(s.obstacles, String(k));
      if (!d || !('value' in d) || !isInt(d.value) || d.value < 0 || d.value >= n || seen.has(d.value)) {
        return fail('invalid-snapshot');
      }
      seen.add(d.value);
    }
    if (!Array.isArray(s.congestion) || s.congestion.length > n) return fail('invalid-snapshot');
    const congSeen = new Set(); const congEntries = [];
    for (let k = 0; k < s.congestion.length; k++) {
      const d = Object.getOwnPropertyDescriptor(s.congestion, String(k));
      if (!d || !('value' in d) || !Array.isArray(d.value) || d.value.length !== 2) return fail('invalid-snapshot');
      const di = Object.getOwnPropertyDescriptor(d.value, '0');
      const dv = Object.getOwnPropertyDescriptor(d.value, '1');
      if (!di || !('value' in di) || !dv || !('value' in dv)) return fail('invalid-snapshot');
      if (!isInt(di.value) || di.value < 0 || di.value >= n || congSeen.has(di.value)) return fail('invalid-snapshot');
      if (!isFiniteNum(dv.value) || dv.value <= 0 || dv.value > MAX_CONGESTION) return fail('invalid-snapshot');
      congSeen.add(di.value); congEntries.push([di.value, dv.value]);
    }
    pf._restore([...seen], congEntries, s.revision);
    return Object.freeze({ ok: true, pathfinder: pf });
  } catch { return fail('invalid-snapshot'); }
}

export { createPathfinder, restorePathfinder, VERSION, MAX_DIM, MAX_CELLS, MAX_CONGESTION };
