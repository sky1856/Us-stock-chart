// bench_darkchoco_ai_v46.js — darkchoco_ai_v46 실측 벤치 (Node 20, 단일 스레드)
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/bench_darkchoco_ai_v46.js
//
// 목표: 적 40마리 + 장애물 80개(원 40 · AABB 30 · OBB 10) 기준 프레임당 AI 연산 < 0.3 ms/f.
// 측정 항목 (60Hz 1프레임 · 워밍업 후):
//   A. 통합 프레임: assignSurroundSlots(40, 0.1s=6프레임마다 갱신) + stepEnemySteering(40, 분리 40×40, A* 예산 2/프레임) — avg/p50/p95/p99
//   B. assignSurroundSlots 단독 (40마리 · 장애물 80)
//   C. computeSeparation 단독 (40마리 × 40이웃)
//   D. stepEnemySteering 단독 (분리 포함 · 격자 없음 = 직선 추적만)
//   E. findPath 단독 (장애물 80 · 장거리 경로) — 마이크로초
//   F. A* 예산 0(경로 없음) vs 예산 4 비교 — 경로 탐색 몫 분리
//   가드: A 평균 < 0.3 ms/f 이면 PASS(아니면 exit 1)
import { performance } from 'node:perf_hooks';
import * as AI from '../src/dungeon/darkchoco_ai_v46.js';

function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)))];
function stats(arr) {
  const s = arr.slice().sort((a, b) => a - b);
  let sum = 0;
  for (const v of arr) sum += v;
  return { avg: sum / arr.length, p50: pct(s, 0.5), p95: pct(s, 0.95), p99: pct(s, 0.99), max: s[s.length - 1] };
}

/* ── 월드: 60×60 아레나, 장애물 80개 (원 40 · AABB 30 · OBB 10) ── */
const rnd = lcg(20261220);
const obstacles = [];
const aabbs = [];
for (let i = 0; i < 40; i += 1) {
  obstacles.push({ x: Math.round((rnd() * 48 - 24) * 10) / 10, z: Math.round((rnd() * 48 - 24) * 10) / 10, r: Math.round((0.4 + rnd() * 0.8) * 10) / 10 });
}
for (let i = 0; i < 30; i += 1) {
  aabbs.push({ x: Math.round((rnd() * 48 - 24) * 10) / 10, z: Math.round((rnd() * 48 - 24) * 10) / 10, hx: Math.round((0.5 + rnd() * 1.4) * 10) / 10, hz: Math.round((0.5 + rnd() * 1.4) * 10) / 10 });
}
for (let i = 0; i < 10; i += 1) {
  aabbs.push({ x: Math.round((rnd() * 48 - 24) * 10) / 10, z: Math.round((rnd() * 48 - 24) * 10) / 10, hx: 1.1 + rnd(), hz: 0.8 + rnd() * 0.6, rot: rnd() * 3.1 - 1.55 });
}
const WORLD = Object.freeze({ bounds: Object.freeze({ x: 30, z: 30 }), obstacles: Object.freeze(obstacles), aabbs: Object.freeze(aabbs) });
const grid = AI.buildNavGrid(WORLD, { cellSize: 1.5, agentRadius: 0.5 });
const N_ENEMY = 40;
const N_FRAMES = 600;
const WARMUP = 60;
const DT = 1 / 60;

/* 적 40마리: melee 12 · ranged 24 · charger 3 · boss 1, 홈은 링 위로 분산 */
const ROLE_MIX = [];
for (let i = 0; i < 12; i += 1) ROLE_MIX.push('melee');
for (let i = 0; i < 24; i += 1) ROLE_MIX.push('ranged');
for (let i = 0; i < 3; i += 1) ROLE_MIX.push('charger');
ROLE_MIX.push('boss');
const startEnemies = [];
for (let i = 0; i < N_ENEMY; i += 1) {
  const a = (i / N_ENEMY) * Math.PI * 2;
  const r = 6 + (i % 7) * 2.2;
  const x = Math.sin(a) * r;
  const z = Math.cos(a) * r;
  startEnemies.push({
    id: 'e' + i, x, z, yaw: 0, radius: 0.45, role: ROLE_MIX[i],
    homeX: x, homeZ: z, hp: 20, maxHp: 20, alive: true, aiState: 'idle', aiTime: 0,
    repathT: (i % 12) * 0.05, // 초기 재탐색 분산(프레임 스파이크 방지)
  });
}
function heroAt(frame) {
  const t = frame / 60;
  const ang = t * 0.55;
  const rad = 7 + Math.sin(t * 0.31) * 2.5;
  return { x: Math.sin(ang) * rad, z: Math.cos(ang) * rad, alive: true };
}

/* ── A. 통합 프레임 ── */
function runIntegrated(budgetPerFrame, slotRefreshEvery = 6) {
  let enemies = startEnemies.map((e) => ({ ...e }));
  const frameMs = [];
  const cpuMs = [];
  let astarCalls = 0;
  let astarExpanded = 0;
  let slotAssigned = 0;
  let slotCalls = 0;
  let framesTotal = N_FRAMES + WARMUP;
  let maxSpeedViolation = 0;
  let nonFinite = 0;
  let assign = null;
  for (let f = 0; f < framesTotal; f += 1) {
    const measure = f >= WARMUP;
    const t0 = performance.now();
    const c0 = measure ? process.cpuUsage() : null;
    const hero = heroAt(f);
    // 슬롯 재배정은 10Hz(0.1s = 6프레임) — 그 사이엔 직전 배정 재사용(히어로 이동 3m/s → 0.3m 오차)
    if (!assign || slotRefreshEvery <= 1 || f % slotRefreshEvery === 0) {
      assign = AI.assignSurroundSlots(hero, enemies, grid);
      if (measure) slotCalls += 1;
    }
    if (measure) slotAssigned += assign.assignedCount;
    const budget = { left: budgetPerFrame };
    const next = new Array(N_ENEMY);
    for (let i = 0; i < N_ENEMY; i += 1) {
      const slot = assign.slots[i].assigned ? assign.slots[i] : null;
      const out = AI.stepEnemySteering(enemies[i], { hero, slot, neighbors: enemies, grid, budget }, DT);
      if (measure) {
        if (out.pathExpanded > 0) { astarCalls += 1; astarExpanded += out.pathExpanded; }
        if (out.desiredSpeed > out.maxSpeed + 1e-9) maxSpeedViolation += 1;
        if (!Number.isFinite(out.desiredVx) || !Number.isFinite(out.desiredVz)) nonFinite += 1;
      }
      // 반환된 새 상태 객체를 그대로 다음 프레임 입력으로 사용(의도 속도만 적분 — 물리 대체)
      out.x += out.desiredVx * DT;
      out.z += out.desiredVz * DT;
      next[i] = out;
    }
    enemies = next;
    const ms = performance.now() - t0;
    if (measure) {
      frameMs.push(ms);
      const cu = process.cpuUsage(c0);
      cpuMs.push((cu.user + cu.system) / 1000);
    }
  }
  const st = stats(frameMs);
  const cpu = stats(cpuMs);
  return {
    ...st, cpuAvg: cpu.avg, cpuP50: cpu.p50, cpuP95: cpu.p95, cpuP99: cpu.p99,
    budgetPerFrame, slotRefreshEvery, astarCalls, astarExpanded,
    astarPerFrame: astarCalls / N_FRAMES, expandedPerFrame: astarExpanded / N_FRAMES,
    avgAssigned: slotAssigned / N_FRAMES, slotRefreshes: slotCalls, maxSpeedViolation, nonFinite,
  };
}
// 워밍업(무측정 2회) 후 실측 — 권장: A* 예산 2/프레임 · 슬롯 10Hz(6프레임) 갱신
const warmA = runIntegrated(4);
const warmB = runIntegrated(2);
const integ2 = runIntegrated(2);
const integ4 = runIntegrated(4, 1);
const integ0 = runIntegrated(0);

/* ── B. assignSurroundSlots 단독 ── */
let enemiesB = startEnemies.map((e) => ({ ...e }));
{
  const t0 = performance.now();
  for (let f = 0; f < 2000; f += 1) AI.assignSurroundSlots(heroAt(f % 600), enemiesB, grid);
  const ms = (performance.now() - t0) / 2000;
  const resB = ms;
  // C. computeSeparation 단독 (40마리 × 40이웃)
  const t1 = performance.now();
  let acc = 0;
  for (let rep = 0; rep < 2000; rep += 1) {
    for (let i = 0; i < N_ENEMY; i += 1) {
      const s = AI.computeSeparation(enemiesB[i], enemiesB, { selfId: enemiesB[i].id, range: 2.2, strength: 3.2, maxSpeed: 2.6 });
      acc += s.x + s.z;
    }
  }
  const msC = (performance.now() - t1) / 2000;
  // D. stepEnemySteering 단독 (격자 없음 · 직선)
  const hero = heroAt(100);
  const assign = AI.assignSurroundSlots(hero, enemiesB, grid);
  const slots = assign.slots.map((s) => (s.assigned ? s : null));
  const t2 = performance.now();
  for (let rep = 0; rep < 1000; rep += 1) {
    for (let i = 0; i < N_ENEMY; i += 1) AI.stepEnemySteering(enemiesB[i], { hero, slot: slots[i], neighbors: enemiesB }, DT);
  }
  const msD = (performance.now() - t2) / 1000;
  // E. findPath 단독 (먼 거리 · 장애물 80)
  const pairs = [];
  const pr = lcg(99);
  for (let i = 0; i < 200; i += 1) pairs.push([{ x: pr() * 44 - 22, z: pr() * 44 - 22 }, { x: pr() * 44 - 22, z: pr() * 44 - 22 }]);
  const pathTimes = [];
  let okPaths = 0; let sumExp = 0; let sumSm = 0;
  for (let i = 0; i < pairs.length; i += 1) {
    const t = performance.now();
    const r = AI.findPath(grid, pairs[i][0], pairs[i][1]);
    pathTimes.push((performance.now() - t) * 1000);
    if (r.ok) { okPaths += 1; sumExp += r.expanded; sumSm += r.smoothed; }
  }
  const stE = stats(pathTimes);
  // F. 별도 미사용 항목 합산
  console.log(JSON.stringify({
    node: process.version,
    workload: { enemies: N_ENEMY, obstacles: obstacles.length + aabbs.length, gridCols: grid.cols, gridRows: grid.rows, gridCells: grid.cellCount, walkable: grid.walkableCount, frames: N_FRAMES, recommendedBudget: 2 },
    A_integrated_budget2: integ2,
    A_integrated_budget2_slotsEveryFrame: integ4,
    A_integrated_budget0: integ0,
    A_warmup_check: { avg: warmA.avg, avg2: warmB.avg },
    B_assignSlots_msPerFrame: resB,
    C_computeSeparation40_msPerFrame: msC,
    D_stepSteering_msPerFrame: msD,
    E_findPath_us: stE,
    E_findPath_stats: { calls: pairs.length, ok: okPaths, avgExpanded: sumExp / pairs.length, avgSmoothed: sumSm / pairs.length },
    F_acc: acc > 0 ? 1 : 0,
  }, null, 1));
  console.log('---');
  console.log(`통합 프레임(적 40 · 장애물 80 · A* 예산 2 = 권장): CPU avg ${integ2.cpuAvg.toFixed(4)} ms · p50 ${integ2.cpuP50.toFixed(4)} · p95 ${integ2.cpuP95.toFixed(4)} ms  ← 목표 < 0.3`);
  console.log(`  벽시계(컨테이너 부하 포함): avg ${integ2.avg.toFixed(4)} · p50 ${integ2.p50.toFixed(4)} · p95 ${integ2.p95.toFixed(4)} · p99 ${integ2.p99.toFixed(4)} · max ${integ2.max.toFixed(3)} ms`);
  console.log(`  A* 호출 ${integ2.astarCalls}회(${(integ2.astarPerFrame).toFixed(2)}/f) · 평균 확장 ${integ2.expandedPerFrame.toFixed(1)} 노드/f · 슬롯 평균 ${integ2.avgAssigned.toFixed(1)}/40`);
  console.log(`통합 프레임(A* 예산 2 + 슬롯 매 프레임 · 최악): CPU avg ${integ4.cpuAvg.toFixed(4)} ms · p50 ${integ4.cpuP50.toFixed(4)} · p95 ${integ4.cpuP95.toFixed(4)} ms (A* ${(integ4.astarPerFrame).toFixed(2)}/f)`);
  console.log(`통합 프레임(A* 예산 0 — 경로 탐색 없음): CPU avg ${integ0.cpuAvg.toFixed(4)} ms · p95 ${integ0.cpuP95.toFixed(4)}`);
  console.log(`assignSurroundSlots 단독: ${resB.toFixed(4)} ms/f · computeSeparation 40×40: ${msC.toFixed(4)} ms/f · stepEnemySteering 40(직선): ${msD.toFixed(4)} ms/f`);
  console.log(`findPath 단독(장애물 80 · 임의 200쌍): avg ${stE.avg.toFixed(1)} µs · p50 ${stE.p50.toFixed(1)} · p95 ${stE.p95.toFixed(1)} µs · 성공 ${okPaths}/200 · 평균 확장 ${(sumExp / pairs.length).toFixed(0)} · 평균 스무딩 ${(sumSm / pairs.length).toFixed(1)}점`);
  const guardOk = integ2.cpuAvg < 0.3 && integ2.maxSpeedViolation === 0 && integ2.nonFinite === 0;
  console.log(guardOk ? 'GUARD PASS — 예산 2 CPU 평균 < 0.3 ms/f, 속도 위반 0, 비유한 0' : `GUARD FAIL — cpuAvg ${integ2.cpuAvg.toFixed(4)} ms/f (목표 < 0.3) · speedViolation ${integ2.maxSpeedViolation} · nonFinite ${integ2.nonFinite}`);
  process.exit(guardOk ? 0 : 1);
}
