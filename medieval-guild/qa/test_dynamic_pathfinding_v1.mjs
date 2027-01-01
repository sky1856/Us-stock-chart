'use strict';
import assert from 'node:assert';
import { createPathfinder, restorePathfinder } from '../modules/dynamic_pathfinding_v1.js';
let pass = 0, fail = 0; const results = [];
function t(name, fn) {
  try { fn(); pass++; results.push({ name, status: 'pass' }); }
  catch (e) { fail++; results.push({ name, status: 'fail', error: String(e && e.message || e) }); }
}
const wall = (x, y0, y1) => { const a = []; for (let y = y0; y <= y1; y++) a.push({ x, y }); return a; };
const onPath = (path, x, y) => path.some(p => p.x === x && p.y === y);

// --- basic / obstacle bypass ---
t('straight-line optimal cost', () => {
  const pf = createPathfinder({ width: 10, height: 10 });
  const r = pf.findPath({ x: 0, y: 0 }, { x: 9, y: 0 });
  assert(r.ok && Math.abs(r.cost - 9) < 1e-9 && r.path.length === 10);
});
t('diagonal optimal cost', () => {
  const pf = createPathfinder({ width: 10, height: 10 });
  const r = pf.findPath({ x: 0, y: 0 }, { x: 9, y: 9 });
  assert(r.ok && Math.abs(r.cost - 9 * Math.SQRT2) < 1e-9);
});
t('obstacle wall bypass through gap', () => {
  const pf = createPathfinder({ width: 11, height: 11 });
  pf.setObstacles(wall(5, 0, 9)); // gap at y=10
  const r = pf.findPath({ x: 0, y: 5 }, { x: 10, y: 5 });
  assert(r.ok && onPath(r.path, 5, 10));
  assert(pf.validatePath(r.path).valid);
});
t('full wall -> no-path', () => {
  const pf = createPathfinder({ width: 11, height: 11 });
  pf.setObstacles(wall(5, 0, 10));
  assert.strictEqual(pf.findPath({ x: 0, y: 5 }, { x: 10, y: 5 }).error, 'no-path');
});
t('no corner cutting', () => {
  const pf = createPathfinder({ width: 3, height: 3 });
  pf.setObstacles([{ x: 1, y: 0 }, { x: 0, y: 1 }]);
  assert.strictEqual(pf.findPath({ x: 0, y: 0 }, { x: 1, y: 1 }).error, 'no-path');
});
t('start==goal zero cost', () => {
  const pf = createPathfinder({ width: 5, height: 5 });
  const r = pf.findPath({ x: 2, y: 2 }, { x: 2, y: 2 });
  assert(r.ok && r.cost === 0 && r.path.length === 1);
});
t('blocked start/goal typed errors', () => {
  const pf = createPathfinder({ width: 5, height: 5 });
  pf.setObstacles([{ x: 0, y: 0 }, { x: 4, y: 4 }]);
  assert.strictEqual(pf.findPath({ x: 0, y: 0 }, { x: 4, y: 0 }).error, 'start-blocked');
  assert.strictEqual(pf.findPath({ x: 1, y: 0 }, { x: 4, y: 4 }).error, 'goal-blocked');
});
t('4-dir mode has no diagonals', () => {
  const pf = createPathfinder({ width: 5, height: 5, allowDiagonal: false });
  const r = pf.findPath({ x: 0, y: 0 }, { x: 4, y: 4 });
  assert(r.ok && r.cost === 8);
  for (let i = 1; i < r.path.length; i++)
    assert(Math.abs(r.path[i].x - r.path[i-1].x) + Math.abs(r.path[i].y - r.path[i-1].y) === 1);
});

// --- congestion bypass (core B05) ---
t('congestion bypass: detours around hot corridor', () => {
  const pf = createPathfinder({ width: 11, height: 11, congestionWeight: 2 });
  const hot = []; for (let x = 1; x <= 9; x++) hot.push({ x, y: 5 });
  pf.addCongestion(hot, 5); // straight cost >> detour
  const r = pf.findPath({ x: 0, y: 5 }, { x: 10, y: 5 });
  assert(r.ok);
  assert(!r.path.some(p => p.y === 5 && p.x >= 1 && p.x <= 9), 'must avoid hot cells');
  const straightCost = pf.pathCost(Array.from({ length: 11 }, (_, x) => ({ x, y: 5 }))).cost;
  assert(r.cost < straightCost, `detour ${r.cost} < straight ${straightCost}`);
});
t('mild congestion: stays on short route', () => {
  const pf = createPathfinder({ width: 11, height: 11, congestionWeight: 1 });
  pf.addCongestion([{ x: 5, y: 5 }], 0.1);
  const r = pf.findPath({ x: 0, y: 5 }, { x: 10, y: 5 });
  assert(r.ok && r.cost < 10.2);
});
t('ignoreCongestion returns geometric optimum', () => {
  const pf = createPathfinder({ width: 11, height: 11, congestionWeight: 5 });
  pf.addCongestion([{ x: 5, y: 5 }], 10);
  const r = pf.findPath({ x: 0, y: 5 }, { x: 10, y: 5 }, { ignoreCongestion: true });
  assert(r.ok && Math.abs(r.cost - 10) < 1e-9);
});
t('reportAgents spreads + decay restores short route', () => {
  const pf = createPathfinder({ width: 11, height: 11, congestionWeight: 2 });
  pf.reportAgents(Array.from({ length: 9 }, (_, i) => ({ x: i + 1, y: 5 })), 3);
  assert(pf.congestionAt(5, 5) > 3);
  const hot = pf.findPath({ x: 0, y: 5 }, { x: 10, y: 5 });
  pf.decayCongestion(0);
  const cool = pf.findPath({ x: 0, y: 5 }, { x: 10, y: 5 });
  assert(Math.abs(cool.cost - 10) < 1e-9 && hot.cost > cool.cost);
});
t('congestion capped, never Infinity cost', () => {
  const pf = createPathfinder({ width: 5, height: 5 });
  for (let i = 0; i < 50; i++) pf.addCongestion([{ x: 2, y: 2 }], 100);
  assert(pf.congestionAt(2, 2) === 100);
  assert(Number.isFinite(pf.findPath({ x: 0, y: 0 }, { x: 4, y: 4 }).cost));
});

// --- dynamic replan ---
t('dynamic obstacle on path -> needsReplan blocked + replan succeeds', () => {
  const pf = createPathfinder({ width: 11, height: 11 });
  const r1 = pf.findPath({ x: 0, y: 5 }, { x: 10, y: 5 });
  pf.setObstacles([{ x: 5, y: 5 }]);
  const nr = pf.needsReplan(r1.path, r1.cost);
  assert(nr.ok && nr.replan && nr.reason === 'blocked');
  const r2 = pf.findPath({ x: 0, y: 5 }, { x: 10, y: 5 });
  assert(r2.ok && !onPath(r2.path, 5, 5) && pf.validatePath(r2.path).valid);
});
t('congestion spike -> needsReplan congestion; small rise -> none', () => {
  const pf = createPathfinder({ width: 11, height: 11, congestionWeight: 2 });
  const r1 = pf.findPath({ x: 0, y: 5 }, { x: 10, y: 5 });
  pf.addCongestion([{ x: 5, y: 5 }], 0.05);
  assert.strictEqual(pf.needsReplan(r1.path, r1.cost, 0.25).replan, false);
  pf.addCongestion([{ x: 5, y: 5 }], 10);
  const nr = pf.needsReplan(r1.path, r1.cost, 0.25);
  assert(nr.replan && nr.reason === 'congestion');
});
t('clearing obstacle reopens shortcut', () => {
  const pf = createPathfinder({ width: 11, height: 11 });
  pf.setObstacles(wall(5, 0, 9));
  const long = pf.findPath({ x: 0, y: 5 }, { x: 10, y: 5 });
  pf.clearObstacles(wall(5, 0, 9));
  const short = pf.findPath({ x: 0, y: 5 }, { x: 10, y: 5 });
  assert(short.cost < long.cost && Math.abs(short.cost - 10) < 1e-9);
});
t('revision bumps only on real mutation', () => {
  const pf = createPathfinder({ width: 5, height: 5 });
  const r0 = pf.revision;
  pf.setObstacles([{ x: 1, y: 1 }]); assert(pf.revision === r0 + 1);
  pf.setObstacles([{ x: 1, y: 1 }]); assert(pf.revision === r0 + 1);
});

// --- determinism / optimality vs Dijkstra oracle ---
t('deterministic: identical repeat paths', () => {
  const mk = () => { const pf = createPathfinder({ width: 20, height: 20 });
    pf.setObstacles(wall(10, 0, 15)); pf.addCongestion([{ x: 5, y: 10 }, { x: 15, y: 10 }], 3); return pf; };
  const a = mk().findPath({ x: 0, y: 0 }, { x: 19, y: 19 });
  const b = mk().findPath({ x: 0, y: 0 }, { x: 19, y: 19 });
  assert.deepStrictEqual(a.path, b.path); assert.strictEqual(a.cost, b.cost);
});
t('optimal vs brute Dijkstra oracle (random worlds, seeded)', () => {
  let seed = 42; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let trial = 0; trial < 30; trial++) {
    const W = 14, H = 14, pf = createPathfinder({ width: W, height: H, congestionWeight: 1.5 });
    const obs = [], cong = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if ((x === 0 && y === 0) || (x === W - 1 && y === H - 1)) continue;
      if (rnd() < 0.2) obs.push({ x, y }); else if (rnd() < 0.3) cong.push({ x, y });
    }
    pf.setObstacles(obs); pf.addCongestion(cong, 2);
    // Oracle: plain Dijkstra over same cost model via public queries.
    const dist = new Map([['0,0', 0]]); const pq = [[0, 0, 0]]; let oracle = Infinity;
    while (pq.length) {
      pq.sort((a, b) => a[0] - b[0]); const [d, x, y] = pq.shift();
      if (d > (dist.get(x + ',' + y) ?? Infinity)) continue;
      if (x === W - 1 && y === H - 1) { oracle = d; break; }
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || pf.isBlocked(nx, ny)) continue;
        if (dx && dy && (pf.isBlocked(x + dx, y) || pf.isBlocked(x, y + dy))) continue;
        const nd = d + Math.hypot(dx, dy) * (1 + 1.5 * pf.congestionAt(nx, ny));
        if (nd < (dist.get(nx + ',' + ny) ?? Infinity)) { dist.set(nx + ',' + ny, nd); pq.push([nd, nx, ny]); }
      }
    }
    const r = pf.findPath({ x: 0, y: 0 }, { x: W - 1, y: H - 1 });
    if (oracle === Infinity) assert.strictEqual(r.error, 'no-path', `trial ${trial}`);
    else { assert(r.ok && Math.abs(r.cost - oracle) < 1e-9, `trial ${trial}: ${r.cost} vs ${oracle}`);
      assert(pf.validatePath(r.path).valid); }
  }
});

// --- hostile / bounds ---
t('hostile inputs fail closed, no throw, no getter invocation', () => {
  const pf = createPathfinder({ width: 5, height: 5 });
  let getterCalled = false;
  const evil = {}; Object.defineProperty(evil, 'x', { get() { getterCalled = true; return 0; } });
  evil.y = 0;
  assert.strictEqual(pf.findPath(evil, { x: 4, y: 4 }).ok, false);
  assert.strictEqual(getterCalled, false);
  for (const bad of [null, undefined, 42, 'x', [], { x: NaN, y: 0 }, { x: Infinity, y: 0 },
                     { x: 1.5, y: 0 }, { x: -1, y: 0 }, { x: 5, y: 0 }, { x: 2 ** 60, y: 0 }]) {
    assert.strictEqual(pf.findPath(bad, { x: 4, y: 4 }).ok, false, JSON.stringify(bad));
  }
  const proxy = new Proxy({}, { get() { throw new Error('trap'); }, getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.strictEqual(pf.findPath(proxy, { x: 4, y: 4 }).ok, false);
});
t('invalid configs rejected', () => {
  for (const c of [{ width: 0, height: 5 }, { width: 257, height: 5 }, { width: 256, height: 256, congestionWeight: NaN },
                   { width: 5.5, height: 5 }, { width: 5, height: 5, congestionWeight: -1 },
                   { width: 5, height: 5, allowDiagonal: 'yes' }, null, 42]) {
    // 256x256 = 65536 cells is allowed; only weight makes it invalid above.
    assert.strictEqual(createPathfinder(c).ok, false, JSON.stringify(c));
  }
  assert.strictEqual(createPathfinder({ width: 256, height: 256 }).ok, true);
});
t('batch mutation atomic on invalid element', () => {
  const pf = createPathfinder({ width: 5, height: 5 });
  const r = pf.setObstacles([{ x: 1, y: 1 }, { x: 99, y: 1 }]);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(pf.isBlocked(1, 1), false, 'no partial commit');
});
t('expansion budget enforced', () => {
  const pf = createPathfinder({ width: 50, height: 50 });
  assert.strictEqual(pf.findPath({ x: 0, y: 0 }, { x: 49, y: 49 }, { maxExpansions: 5 }).error,
    'expansion-budget-exceeded');
});
t('returned path frozen / mutation-safe', () => {
  const pf = createPathfinder({ width: 5, height: 5 });
  const r = pf.findPath({ x: 0, y: 0 }, { x: 4, y: 4 });
  assert(Object.isFrozen(r) && Object.isFrozen(r.path) && Object.isFrozen(r.path[0]));
});

// --- serialize / restore ---
t('serialize-restore roundtrip preserves world + paths', () => {
  const pf = createPathfinder({ width: 11, height: 11, congestionWeight: 2 });
  pf.setObstacles(wall(5, 0, 9)); pf.addCongestion([{ x: 3, y: 5 }], 4);
  const snap = JSON.parse(JSON.stringify(pf.serialize()));
  const rr = restorePathfinder(snap);
  assert(rr.ok);
  const a = pf.findPath({ x: 0, y: 5 }, { x: 10, y: 5 });
  const b = rr.pathfinder.findPath({ x: 0, y: 5 }, { x: 10, y: 5 });
  assert.deepStrictEqual(a.path, b.path); assert.strictEqual(a.cost, b.cost);
  assert.strictEqual(rr.pathfinder.revision, pf.revision);
});
t('tampered snapshot rejected', () => {
  const pf = createPathfinder({ width: 5, height: 5 });
  pf.setObstacles([{ x: 1, y: 1 }]);
  const base = JSON.parse(JSON.stringify(pf.serialize()));
  for (const mut of [
    s => { s.obstacles = [9999]; }, s => { s.obstacles = [1, 1]; },
    s => { s.congestion = [[0, -1]]; }, s => { s.congestion = [[0, Infinity]]; },
    s => { s.version = '9.9.9'; }, s => { s.revision = -1; }, s => { s.width = 0; },
  ]) { const s = JSON.parse(JSON.stringify(base)); mut(s);
    assert.strictEqual(restorePathfinder(s).ok, false); }
});

// --- performance smoke (300-agent congestion, village-scale grid) ---
t('perf: 128x128 + 300 agents, 20 queries', () => {
  const pf = createPathfinder({ width: 128, height: 128, congestionWeight: 1 });
  pf.setObstacles(wall(64, 0, 100));
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  pf.reportAgents(Array.from({ length: 300 }, () => ({ x: (rnd() * 128) | 0, y: (rnd() * 128) | 0 })), 1);
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 20; i++) {
    const r = pf.findPath({ x: 0, y: (i * 6) % 128 }, { x: 127, y: 127 - (i * 6) % 128 });
    assert(r.ok && pf.validatePath(r.path).valid);
  }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  console.log(`  perf: 20 queries 128x128 in ${ms.toFixed(1)}ms (${(ms / 20).toFixed(2)}ms/query)`);
  assert(ms < 2000, 'perf budget');
});

console.log(`\nQA ${pass}/${pass + fail} passed`);
if (process.env.QA_JSON) console.log(JSON.stringify({ pass, fail, results }));
process.exit(fail ? 1 : 0);
