// bench_darkchoco_physics_v46.js — darkchoco_physics_v46 실측 벤치 (Node 20, 단일 스레드)
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/bench_darkchoco_physics_v46.js
//
// 측정 항목 (60Hz 1프레임 기준, 워밍업 후 반복 평균):
//   A. 액터 64명 이동+슬라이딩 (콜라이더 80개: 원 40 · AABB 30 · OBB 10) — 그리드 ON/OFF
//   B. 넉백 바디 64개 (applyImpulse + stepBodyImpulse + 충돌)
//   C. 전리품 SoA 풀 256개 — 전체 비행 구간 + 전부 sleep 후 유휴 프레임 비용
//   D. Verlet 망토 16개 · 스프링 스웨이 64개
//   E. 클로드 원본(darksalt-physics.js)과 동일 부하 비교 (파일이 있으면)
//   메모리: 모듈이 쓰는 typed array 총 바이트
import { performance } from 'node:perf_hooks';
import { existsSync, writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as PH from '../src/dungeon/darkchoco_physics_v46.js';

function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
function bench(name, iters, fn) {
  fn(); fn(); // warmup
  const t0 = performance.now();
  for (let i = 0; i < iters; i += 1) fn(i);
  const ms = performance.now() - t0;
  return { name, ms, perIterMs: ms / iters };
}

/* ── 월드: 60×60 arena, 콜라이더 80개 ── */
const rnd = lcg(20261220);
const obstacles = [];
const aabbs = [];
for (let i = 0; i < 40; i += 1) {
  obstacles.push({ x: Math.round((rnd() * 48 - 24) * 10) / 10, z: Math.round((rnd() * 48 - 24) * 10) / 10, r: Math.round((0.4 + rnd() * 0.9) * 10) / 10 });
}
for (let i = 0; i < 30; i += 1) {
  aabbs.push({ x: Math.round((rnd() * 48 - 24) * 10) / 10, z: Math.round((rnd() * 48 - 24) * 10) / 10, hx: Math.round((0.6 + rnd() * 1.8) * 10) / 10, hz: Math.round((0.6 + rnd() * 1.8) * 10) / 10 });
}
for (let i = 0; i < 10; i += 1) {
  aabbs.push({ x: Math.round((rnd() * 48 - 24) * 10) / 10, z: Math.round((rnd() * 48 - 24) * 10) / 10, hx: 1.2 + rnd(), hz: 0.9 + rnd() * 0.6, rot: rnd() * 3.1 - 1.55 });
}
const WORLD = Object.freeze({ bounds: { x: 30, z: 30 }, obstacles: Object.freeze(obstacles), aabbs: Object.freeze(aabbs) });
const N_ACT = 64;
const N_FRAMES = 600;
const startActors = [];
for (let i = 0; i < N_ACT; i += 1) {
  startActors.push({ x: ((i * 7) % 40) - 20 + (i % 3) * 0.13, z: ((i * 13) % 40) - 20 + (i % 5) * 0.11, vx: 0, vz: 0, yaw: 0, radius: 0.45 });
}

/* ── A. 액터 64명 이동+슬라이딩 ── */
function runActors(world, opts) {
  const actors = startActors.map((a) => ({ ...a }));
  let hits = 0;
  const t0 = performance.now();
  for (let f = 0; f < N_FRAMES; f += 1) {
    for (let i = 0; i < N_ACT; i += 1) {
      const ang = (f * 0.031 + i * 0.77) % (Math.PI * 2);
      let a = actors[i];
      a = PH.stepCharacterMotion(a, { dirX: Math.cos(ang), dirZ: Math.sin(ang), speed: 4.5 }, 1 / 60);
      a = PH.resolveSlideCollision(a, world, opts);
      actors[i] = a;
      if (a.hit) hits += 1;
    }
  }
  const ms = performance.now() - t0;
  return { ms, perFrameMs: ms / N_FRAMES, frames: N_FRAMES * N_ACT, hits, actors };
}
const grid = PH.buildStaticGrid(WORLD);
const actorsGrid = runActors(WORLD, { dt: 1 / 60 });
const actorsGridNoSub = runActors(WORLD, {});
const actorsBrute = runActors(WORLD, { dt: 1 / 60, useGrid: false });

/* ── B. 넉백 바디 64개 ── */
function runBodies() {
  const bodies = [];
  for (let i = 0; i < N_ACT; i += 1) {
    bodies.push(PH.applyImpulse({ ...startActors[i], mass: PH.MASS_PRESETS[PH.MASS_PRESET_KEYS[i % 4]] }, Math.cos(i), Math.sin(i), 12));
  }
  const t0 = performance.now();
  for (let f = 0; f < N_FRAMES; f += 1) {
    for (let i = 0; i < N_ACT; i += 1) {
      let b = bodies[i];
      if (!b.rest) b = PH.stepBodyImpulse(b, 1 / 60, WORLD, { restitution: PH.IMPULSE_DEFAULTS.restitution });
      bodies[i] = b;
    }
  }
  const ms = performance.now() - t0;
  return { ms, perFrameMs: ms / N_FRAMES, frames: N_FRAMES * N_ACT };
}
const bodiesRes = runBodies();

/* ── C. 전리품 SoA 풀 256 (총 256개: 비행→sleep) ── */
function makePoolSpawns(pool, n, spawnFn) {
  const r2 = lcg(777);
  for (let i = 0; i < n; i += 1) {
    const x = (r2() * 16 - 8); const z = (r2() * 16 - 8);
    spawnFn(pool, x, 0.9, z, (r2() - 0.5) * 3.0, 4.4 + r2() * 2.0, (r2() - 0.5) * 3.0, i);
  }
}
function runPool(empty) {
  const pool = PH.createDropPool(256);
  makePoolSpawns(pool, 256, (p, x, y, z, vx, vy, vz) => p.spawn(x, y, z, vx, vy, vz));
  let movedSum = 0;
  const t0 = performance.now();
  for (let f = 0; f < N_FRAMES; f += 1) movedSum += pool.step(1 / 60);
  const ms = performance.now() - t0;
  // sleep 후 유휴 600프레임
  const t1 = performance.now();
  let idleMoved = 0;
  for (let f = 0; f < N_FRAMES; f += 1) idleMoved += pool.step(1 / 60);
  const idleMs = performance.now() - t1;
  return { ms, perFrameMs: ms / N_FRAMES, idleMs, idlePerFrameMs: idleMs / N_FRAMES, sleeping: pool.sleepingCount, movedSum, idleMoved, empty };
}
const poolRes = runPool(false);
// 0개(빈 풀) 비용
const poolEmpty = PH.createDropPool(256);
const tEmpty = performance.now();
for (let f = 0; f < N_FRAMES; f += 1) poolEmpty.step(1 / 60);
const poolEmptyPerFrameMs = (performance.now() - tEmpty) / N_FRAMES;

/* ── D. 망토 16개 · 스웨이 64개 ── */
function runCapes() {
  const capes = [];
  for (let i = 0; i < 16; i += 1) capes.push(PH.createCapeVerlet({ x: (i % 4) * 2 - 3, y: 1.35, z: Math.floor(i / 4) * 2 - 3 }));
  const anc = { x: 0, y: 1.35, z: 0 };
  const mot = { vx: 4, vz: 1, windX: 0.6, windZ: 0.2, rightX: 0, rightZ: 1 };
  const t0 = performance.now();
  for (let f = 0; f < N_FRAMES; f += 1) {
    for (let i = 0; i < 16; i += 1) {
      anc.x = (i % 4) * 2 - 3 + Math.sin(f * 0.02) * 0.5;
      anc.z = Math.floor(i / 4) * 2 - 3;
      PH.stepCapeVerlet(capes[i], 1 / 60, anc, mot);
    }
  }
  const ms = performance.now() - t0;
  return { ms, perFrameMs: ms / N_FRAMES, frames: N_FRAMES * 16 };
}
const capesRes = runCapes();
function runSway() {
  const states = [];
  for (let i = 0; i < 64; i += 1) states.push({ angle: 0, omega: 0, time: 0 });
  const t0 = performance.now();
  for (let f = 0; f < N_FRAMES; f += 1) {
    for (let i = 0; i < 64; i += 1) states[i] = PH.stepPendulumSway(states[i], 1 / 60, { moveSpeed: 4, wind: 0.6 + (i % 5) * 0.1 });
  }
  const ms = performance.now() - t0;
  return { ms, perFrameMs: ms / N_FRAMES, frames: N_FRAMES * 64 };
}
const swayRes = runSway();

/* ── E. 클로드 원본(darksalt-physics.js) 동일 부하 비교 ── */
let claudeRes = null;
const CLAUDE_PATH = '/workspace/work/darksalt-physics/darksalt-physics.js';
if (existsSync(CLAUDE_PATH)) {
  try {
    const raw = await import('node:fs').then((m) => m.readFileSync(CLAUDE_PATH, 'utf8'));
    const cut = raw.indexOf('// =====');
    const code = raw.slice(cut >= 0 ? cut : 0);
    const tmp = join(tmpdir(), `darksalt_bench_${process.pid}.mjs`);
    writeFileSync(tmp, code, 'utf8');
    const CR = await import(pathToFileURL(tmp).href);
    unlinkSync(tmp);
    const r = {};
    // 셋업: 그리드 + 액터 64 + 망토 16 + 전리품 256
    CR.setWorld(-35, -35, 70, 70);
    for (const o of obstacles) CR.addCircle(o.x, o.z, o.r);
    for (const b of aabbs) CR.addBox(b.x, b.z, b.hx, b.hz, b.rot || 0);
    CR.buildGrid();
    const actIds = [];
    for (let i = 0; i < N_ACT; i += 1) actIds.push(CR.spawnActor(startActors[i].x, startActors[i].z, 0.45));
    for (let i = 0; i < 16; i += 1) CR.initCape(i, (i % 4) * 2 - 3, 1.35, Math.floor(i / 4) * 2 - 3);
    const r2 = lcg(777);
    for (let i = 0; i < 256; i += 1) {
      const x = (r2() * 16 - 8); const z = (r2() * 16 - 8);
      CR.spawnLoot(x, 0.9, z, (r2() - 0.5) * 3.0, 4.4 + r2() * 2.0, (r2() - 0.5) * 3.0);
    }
    let now = 0;
    const anc = { x: 0, y: 1.35, z: 0 };
    // warmup 30 frames (소비: advance)
    for (let f = 0; f < 30; f += 1) {
      for (let i = 0; i < N_ACT; i += 1) { const ang = (f * 0.031 + i * 0.77) % 6.2832; CR.setActorVel(actIds[i], Math.cos(ang) * 4.5, Math.sin(ang) * 4.5); }
      for (let c = 0; c < 16; c += 1) { anc.x = (c % 4) * 2 - 3 + Math.sin(f * 0.02) * 0.5; CR.setCapeAnchor(c, anc.x, 1.35, Math.floor(c / 4) * 2 - 3, -1, 0, 0, 1); }
      now += 1000 / 60; CR.advance(now);
    }
    // 측정: 액터+망토+전리품 동일 프레임 수 (advance 1회 = 내부 step 전체)
    const t0 = performance.now();
    for (let f = 0; f < N_FRAMES; f += 1) {
      for (let i = 0; i < N_ACT; i += 1) { const ang = (f * 0.031 + i * 0.77) % 6.2832; CR.setActorVel(actIds[i], Math.cos(ang) * 4.5, Math.sin(ang) * 4.5); }
      for (let c = 0; c < 16; c += 1) { anc.x = (c % 4) * 2 - 3 + Math.sin(f * 0.02) * 0.5; CR.setCapeAnchor(c, anc.x, 1.35, Math.floor(c / 4) * 2 - 3, -1, 0, 0, 1); }
      now += 1000 / 60; CR.advance(now);
    }
    const msTotal = performance.now() - t0;
    r.combinedFrameMs = msTotal / N_FRAMES; // 액터64 + 망토16 + 전리품256(대부분 sleep) + advance
    claudeRes = r;
  } catch (e) {
    claudeRes = { error: String(e && e.message ? e.message : e) };
  }
}

/* ── F. 콜라이더 600개: CSR 그리드 vs 브루트포스 ── */
const denseRes = (() => {
  const r2 = lcg(12345);
  const obs = []; const box = [];
  for (let i = 0; i < 300; i += 1) obs.push({ x: r2() * 58 - 29, z: r2() * 58 - 29, r: 0.4 + r2() * 0.8 });
  for (let i = 0; i < 300; i += 1) box.push({ x: r2() * 58 - 29, z: r2() * 58 - 29, hx: 0.6 + r2() * 1.5, hz: 0.6 + r2() * 1.5 });
  const denseWorld = Object.freeze({ bounds: { x: 30, z: 30 }, obstacles: obs, aabbs: box });
  const dg = PH.buildStaticGrid(denseWorld);
  const run = (useGrid) => {
    const actors = [];
    for (let i = 0; i < N_ACT; i += 1) actors.push({ x: ((i * 0.7) % 50) - 25, z: ((i * 1.3) % 50) - 25, vx: 0, vz: 0, yaw: 0, radius: 0.45 });
    const frames = 300;
    const t0 = performance.now();
    for (let f = 0; f < frames; f += 1) {
      for (let i = 0; i < N_ACT; i += 1) {
        const ang = (f * 0.031 + i * 0.77) % 6.2832;
        let a = actors[i];
        a = PH.stepCharacterMotion(a, { dirX: Math.cos(ang), dirZ: Math.sin(ang), speed: 4.5 }, 1 / 60);
        a = PH.resolveSlideCollision(a, denseWorld, { dt: 1 / 60, useGrid });
        actors[i] = a;
      }
    }
    return (performance.now() - t0) / frames;
  };
  run(true); run(false);
  const gridMs = run(true); const bruteMs = run(false);
  return { colliders: 600, cols: dg.cols, rows: dg.rows, cells: dg.cols * dg.rows, items: dg.items.length, gridMs, bruteMs, speedup: bruteMs / gridMs };
})();

/* ── 메모리: typed array 바이트 ── */
const mem = {
  gridDataBytes: grid.data.byteLength + grid.offsets.byteLength + grid.items.byteLength + grid.seen.byteLength,
  gridCells: grid.cols * grid.rows,
  gridColliders: grid.colliderCount,
  pool256Bytes: (() => { const p = PH.createDropPool(256); let b = 0; for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'time', 'spin', 'spinV', 'bounces', 'flags']) b += p[k].byteLength; return b; })(),
  capeBytes: (() => { const c = PH.createCapeVerlet({ x: 0, y: 1.35, z: 0 }); return c.pos.byteLength + c.prev.byteLength + c.verts.byteLength; })(),
};

const out = {
  node: process.version,
  workload: { actors: N_ACT, frames: N_FRAMES, colliders: obstacles.length + aabbs.length, gridCells: grid.cols * grid.rows },
  A_actors_grid_substep: { perFrameMs: actorsGrid.perFrameMs, actorFramesPerSec: Math.round((N_FRAMES * N_ACT) / (actorsGrid.ms / 1000)), hits: actorsGrid.hits },
  A_actors_grid_nosub: { perFrameMs: actorsGridNoSub.perFrameMs, actorFramesPerSec: Math.round((N_FRAMES * N_ACT) / (actorsGridNoSub.ms / 1000)), hits: actorsGridNoSub.hits },
  A_actors_brute_substep: { perFrameMs: actorsBrute.perFrameMs, actorFramesPerSec: Math.round((N_FRAMES * N_ACT) / (actorsBrute.ms / 1000)), hits: actorsBrute.hits },
  B_bodies64: { perFrameMs: bodiesRes.perFrameMs, bodyFramesPerSec: Math.round((N_FRAMES * N_ACT) / (bodiesRes.ms / 1000)) },
  C_pool256: { perFrameMs: poolRes.perFrameMs, idlePerFrameMs: poolRes.idlePerFrameMs, emptyPerFrameMs: poolEmptyPerFrameMs, sleeping: poolRes.sleeping, idleMoved: poolRes.idleMoved },
  D_capes16: { perFrameMs: capesRes.perFrameMs, capeFramesPerSec: Math.round((N_FRAMES * 16) / (capesRes.ms / 1000)) },
  D_sway64: { perFrameMs: swayRes.perFrameMs, swayFramesPerSec: Math.round((N_FRAMES * 64) / (swayRes.ms / 1000)) },
  E_claude_original: claudeRes,
  F_dense600_gridVsBrute: denseRes,
  memory: mem,
};
console.log(JSON.stringify(out, null, 1));
console.log('---');
console.log(`액터 64 (그리드+서브스텝)   : ${out.A_actors_grid_substep.perFrameMs.toFixed(3)} ms/frame  (${out.A_actors_grid_substep.actorFramesPerSec.toLocaleString()} actor-frames/s)`);
console.log(`액터 64 (그리드, 서브스텝 X): ${out.A_actors_grid_nosub.perFrameMs.toFixed(3)} ms/frame`);
console.log(`액터 64 (브루트포스)        : ${out.A_actors_brute_substep.perFrameMs.toFixed(3)} ms/frame  (그리드 ${(out.A_actors_brute_substep.perFrameMs / out.A_actors_grid_substep.perFrameMs).toFixed(2)}× 빠름)`);
console.log(`넉백 바디 64                : ${out.B_bodies64.perFrameMs.toFixed(3)} ms/frame`);
console.log(`전리품 풀 256 (비행→sleep)  : ${out.C_pool256.perFrameMs.toFixed(3)} ms/frame · sleep 후 유휴 ${(out.C_pool256.idlePerFrameMs * 1000).toFixed(1)} µs/frame · 빈 풀 ${(out.C_pool256.emptyPerFrameMs * 1000).toFixed(1)} µs/frame`);
console.log(`망토 16개                   : ${out.D_capes16.perFrameMs.toFixed(3)} ms/frame`);
console.log(`스웨이 64개                 : ${out.D_sway64.perFrameMs.toFixed(3)} ms/frame`);
console.log(`콜라이더 600개 그리드/브루트: ${denseRes.gridMs.toFixed(3)} / ${denseRes.bruteMs.toFixed(3)} ms/frame · 그리드 ${denseRes.speedup.toFixed(2)}× 빠름 (${denseRes.cells}셀, CSR items ${denseRes.items})`);
if (claudeRes && !claudeRes.error) console.log(`클로드 원본 동일 통합 부하  : ${claudeRes.combinedFrameMs.toFixed(3)} ms/frame (액터64+망토16+전리품256+advance)`);
else if (claudeRes) console.log('클로드 원본 로드 실패:', claudeRes.error);
console.log('메모리:', JSON.stringify(mem));
