// bench_darkchoco_core_v46.js — darkchoco_core_v46 실측 벤치 (Node 20, 단일 스레드)
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/bench_darkchoco_core_v46.js
//
// 측정 항목:
//   A. 10,000프레임 통합 엔진 루프 — 시계(step) + 전투 틱(풀 3종: 데미지숫자·파티클·투사체) + 렌더 예산(sample)
//      · 실측 CPU 프레임 시간 p50/p95/p99 (performance.now, 10,000표본 · 워밍업 후 측정)
//      · 가상 기기 프레임 시간 패턴(정상 16.6ms → 과부하 27/34ms → 회복 12ms)에 대한 예산 강등/복구 추이
//   B. 클록 step 단독 10,000프레임 p50/p95/p99 (고정 스텝 콜백 포함)
//   C. 렌더 예산 sample 단독 10,000프레임 p50/p95/p99 (윈도우 120 백분위 계산 매 프레임 포함)
//   D. 풀 vs 신규 할당(GC) 비교 — 10,000프레임 × 16개 = 160,000객체
//      · 풀: 선할당 64 재사용(할당 0 · factory 호출 0) / 신규: 매 틱 객체 리터럴 생성
//      · 시간(ms·ns/객체) · heapUsed 변화 · PerformanceObserver 'gc' 이벤트 횟수·총 GC 시간
//      · 주의: V8 young-gen 할당 자체는 수십 ns 로 매우 저렴하므로 순수 ns 는 풀이 느릴 수 있다.
//        풀의 목적은 루프 중 할당 0(GC 압력·힙 증가 0)과 상한 있는 메모리 재사용이다(둘 다 실측 보고).
//   E. 리소스 추적기 1,000리소스 track + disposeOwned 정확히 1회 해제 실측
import { performance, PerformanceObserver } from 'node:perf_hooks';
import {
  MODULE_ID, MODULE_VERSION,
  createEngineClock, createRenderBudget, createObjectPool, createResourceTracker,
} from '../src/dungeon/darkchoco_core_v46.js';

function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
const round = (v, d = 3) => Number.isFinite(v) ? Math.round(v * (10 ** d)) / (10 ** d) : v;

const scratch = new Float64Array(20000);
function summarize(times, n) {
  if (n <= 0) return { n: 0, avg: 0, p50: 0, p95: 0, p99: 0, max: 0, total: 0 };
  let total = 0;
  let max = 0;
  for (let i = 0; i < n; i += 1) {
    const v = times[i];
    scratch[i] = v;
    total += v;
    if (v > max) max = v;
  }
  const view = scratch.subarray(0, n);
  view.sort();
  const pct = (q) => {
    const pos = (n - 1) * q;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return view[lo] + (view[hi] - view[lo]) * (pos - lo);
  };
  return { n, avg: total / n, p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), max, total };
}

function createGCTracker() {
  const events = [];
  let obs = null;
  try {
    obs = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) events.push({ start: e.startTime, duration: e.duration });
    });
    obs.observe({ entryTypes: ['gc'] });
  } catch (e) { obs = null; }
  return {
    events,
    reset() { events.length = 0; },
    countIn(t0, t1) {
      let count = 0;
      let ms = 0;
      for (let i = 0; i < events.length; i += 1) {
        const e = events[i];
        if (e.start >= t0 - 0.01 && e.start <= t1 + 0.01) { count += 1; ms += e.duration; }
      }
      return { count, ms };
    },
    disconnect() { try { if (obs) obs.disconnect(); } catch (e) { /* */ } },
  };
}

const out = [];
function line(s) { out.push(s); console.log(s); }

const FRAMES = 10000;
const results = { module: MODULE_ID, version: MODULE_VERSION, frames: FRAMES };

/* ════════════════════════════════════════════════════════════════════════════
   A. 통합 엔진 루프 (워밍업 → 10,000프레임 실측)
   ════════════════════════════════════════════════════════════════════════════ */
function runEngineLoop(frames, seed, measure) {
  const rand = lcg(seed);
  const clock = createEngineClock({ fixedStep: 1 / 60, maxFrame: 0.05, maxSteps: 3 });
  const budget = createRenderBudget();

  const dmgPool = createObjectPool(() => ({ x: 0, y: 0, z: 0, ttl: 0, value: 0, crit: false }),
    (o) => { o.x = 0; o.y = 0; o.z = 0; o.ttl = 0; o.value = 0; o.crit = false; }, 48, 64);
  const partPool = createObjectPool(() => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ttl: 0, size: 0 }),
    (o) => { o.x = 0; o.y = 0; o.z = 0; o.vx = 0; o.vy = 0; o.vz = 0; o.ttl = 0; o.size = 0; }, 160, 192);
  const projPool = createObjectPool(() => ({ x: 0, y: 0, z: 0, vx: 0, vz: 0, ttl: 0, dmg: 0 }),
    (o) => { o.x = 0; o.y = 0; o.z = 0; o.vx = 0; o.vz = 0; o.ttl = 0; o.dmg = 0; }, 24, 32);

  const dmgActive = []; let dmgN = 0;
  const partActive = []; let partN = 0;
  const projActive = []; let projN = 0;

  const frameTimes = measure ? new Float64Array(frames) : null;
  const budgetLevels = measure ? new Int16Array(frames) : null;
  let now = 0;
  let fixedSteps = 0;
  let hitstopCount = 0;
  clock.step(now);
  budget.sample(16);

  const overload1 = Math.floor(frames * 0.30);
  const overload2 = Math.floor(frames * 0.33);
  const recoverStart = Math.floor(frames * 0.36);

  for (let i = 0; i < frames; i += 1) {
    // 가상 기기 프레임 시간(ms): 정상 → 과부하(27ms) → 극한(34ms) → 회복(12ms)
    let simMs;
    if (i >= overload1 && i < overload2) simMs = 27 + rand() * 2;
    else if (i >= overload2 && i < recoverStart) simMs = 33 + rand() * 2;
    else if (i >= recoverStart) simMs = 11.5 + rand() * 0.6;
    else simMs = 16.1 + rand() * 1.1;

    const t0 = measure ? performance.now() : 0;
    now += simMs;

    if (i % 60 === 30) { clock.hitstop(46); hitstopCount += 1; }

    const alpha = clock.step(now, () => { fixedSteps += 1; });

    // ── 전투 틱(고정 스텝 프레임만) ──
    if (clock.frame.fixedSteps > 0) {
      if (i % 3 === 0) {
        const o = dmgPool.acquire();
        if (o) {
          o.x = (rand() - 0.5) * 8; o.y = 1.2; o.z = (rand() - 0.5) * 8;
          o.ttl = 0.45; o.value = 40 + ((rand() * 90) | 0); o.crit = rand() < 0.2;
          dmgActive[dmgN] = o; dmgN += 1;
        }
      }
      if (i % 6 === 0) {
        for (let k = 0; k < 4; k += 1) {
          const o = partPool.acquire();
          if (o) {
            const a = rand() * Math.PI * 2;
            o.x = 0; o.y = 1.0; o.z = 0;
            o.vx = Math.cos(a) * 3; o.vy = 2 + rand() * 2; o.vz = Math.sin(a) * 3;
            o.ttl = 0.35 + rand() * 0.3; o.size = 0.12 + rand() * 0.1;
            partActive[partN] = o; partN += 1;
          }
        }
      }
      if (i % 10 === 0) {
        const o = projPool.acquire();
        if (o) {
          o.x = 0; o.y = 1.1; o.z = 0;
          o.vx = (rand() - 0.5) * 6; o.vz = (rand() - 0.5) * 6; o.ttl = 1.2; o.dmg = 25;
          projActive[projN] = o; projN += 1;
        }
      }
      const dt = clock.config.fixedStep;
      for (let k = dmgN - 1; k >= 0; k -= 1) {
        const o = dmgActive[k];
        o.ttl -= dt; o.y += dt * 0.8;
        if (o.ttl <= 0) { dmgPool.release(o); dmgN -= 1; dmgActive[k] = dmgActive[dmgN]; dmgActive[dmgN] = null; }
      }
      for (let k = partN - 1; k >= 0; k -= 1) {
        const o = partActive[k];
        o.vy -= 9.8 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; o.ttl -= dt;
        if (o.ttl <= 0) { partPool.release(o); partN -= 1; partActive[k] = partActive[partN]; partActive[partN] = null; }
      }
      for (let k = projN - 1; k >= 0; k -= 1) {
        const o = projActive[k];
        o.x += o.vx * dt; o.z += o.vz * dt; o.ttl -= dt;
        if (o.ttl <= 0) { projPool.release(o); projN -= 1; projActive[k] = projActive[projN]; projActive[projN] = null; }
      }
    }
    if (alpha < 0 || alpha > 1) throw new Error('alpha out of range');

    budget.sample(simMs);
    if (measure) {
      budgetLevels[i] = budget.level;
      frameTimes[i] = performance.now() - t0;
    }
  }

  return {
    frameTimes, budgetLevels, clock, budget, clock2: null,
    fixedSteps, hitstopCount,
    dmgStats: dmgPool.stats(), partStats: partPool.stats(), projStats: projPool.stats(),
  };
}

{
  runEngineLoop(1500, 20261220, false); // 워밍업(JIT)
  const r = runEngineLoop(FRAMES, 20261220, true);
  const s = summarize(r.frameTimes, FRAMES);
  const dmg = r.dmgStats; const part = r.partStats; const proj = r.projStats;
  let peakLevel = 0;
  for (let i = 0; i < FRAMES; i += 1) if (r.budgetLevels[i] > peakLevel) peakLevel = r.budgetLevels[i];
  const b = r.budget.snapshot();
  results.integration = {
    totalMs: round(s.total, 2), avgMs: round(s.avg, 5), p50: round(s.p50, 4), p95: round(s.p95, 4), p99: round(s.p99, 4), max: round(s.max, 4),
    fixedSteps: r.fixedSteps, hitstopCount: r.hitstopCount,
    simTime: round(r.clock.simTime, 3), battleTime: round(r.clock.battleTime, 3), realTime: round(r.clock.realTime, 3),
    dmg, part, proj, peakLevel, budget: b,
  };
  line(`\n════════ ${MODULE_ID} v${MODULE_VERSION} 실측 벤치 (Node ${process.version}, ${FRAMES.toLocaleString()}프레임) ════════`);
  line('\n── A. 10,000프레임 통합 루프(시계 + 전투 틱 + 풀 3종 + 렌더 예산 · 워밍업 후) ──');
  line(`  실측 CPU 프레임: avg ${round(s.avg, 4)}ms · p50 ${round(s.p50, 4)}ms · p95 ${round(s.p95, 4)}ms · p99 ${round(s.p99, 4)}ms · max ${round(s.max, 4)}ms (총 ${round(s.total, 1)}ms)`);
  line(`  시계: 고정 스텝 ${r.fixedSteps}회 · 히트스탑 ${r.hitstopCount}회 · sim ${round(r.clock.simTime, 2)}s / battle ${round(r.clock.battleTime, 2)}s / real ${round(r.clock.realTime, 2)}s`);
  line(`  풀: 데미지 ${dmg.created}개(성장 ${dmg.growths}·미스 ${dmg.misses}·최대 ${dmg.highWater}) · 파티클 ${part.created}개(성장 ${part.growths}·미스 ${part.misses}·최대 ${part.highWater}) · 투사체 ${proj.created}개(성장 ${proj.growths}·미스 ${proj.misses}·최대 ${proj.highWater})`);
  line(`  예산: 과부하 최고 Lv${peakLevel}/${b.maxLevel} → 최종 Lv${b.level} · 강등 ${b.degradeCount}회 · 복구 ${b.recoverCount}회 · 최종 DPR ${b.quality.dpr} · 블룸 ${b.quality.bloom} · 파티클 ${b.quality.particleBudget}`);
}

/* ════════════════════════════════════════════════════════════════════════════
   B. 클록 step 단독
   ════════════════════════════════════════════════════════════════════════════ */
{
  function runClock(frames, measure) {
    const clock = createEngineClock();
    let now = 0;
    let steps = 0;
    const times = measure ? new Float64Array(frames) : null;
    clock.step(now);
    for (let i = 0; i < frames; i += 1) {
      now += (i % 60 === 0) ? 22 : 16.6667;
      if (i % 300 === 100) clock.hitstop(45);
      const t0 = measure ? performance.now() : 0;
      clock.step(now, () => { steps += 1; });
      if (measure) times[i] = performance.now() - t0;
    }
    return { times, steps };
  }
  runClock(2000, false); // 워밍업
  const r = runClock(FRAMES, true);
  const s = summarize(r.times, FRAMES);
  results.clockOnly = { avgMs: round(s.avg, 6), p50: round(s.p50, 6), p95: round(s.p95, 6), p99: round(s.p99, 6), max: round(s.max, 5), steps: r.steps };
  line('\n── B. 클록 step 단독 (10,000프레임 + 고정 스텝 콜백 · 워밍업 후) ──');
  line(`  avg ${round(s.avg * 1000, 3)}µs · p50 ${round(s.p50 * 1000, 3)}µs · p95 ${round(s.p95 * 1000, 3)}µs · p99 ${round(s.p99 * 1000, 3)}µs · max ${round(s.max * 1000, 3)}µs · 고정 스텝 ${r.steps}회 (max 이상치는 OS 스케줄링·GC 노이즈 포함)`);
}

/* ════════════════════════════════════════════════════════════════════════════
   C. 렌더 예산 sample 단독
   ════════════════════════════════════════════════════════════════════════════ */
{
  function runBudget(frames, measure) {
    const budget = createRenderBudget();
    const rand = lcg(77);
    const times = measure ? new Float64Array(frames) : null;
    let degradeAt = -1;
    let recoverAt = -1;
    let peakLevel = 0;
    for (let i = 0; i < frames; i += 1) {
      const ms = (i >= 2000 && i < 3000) ? 29 : (i >= 3000 ? 12 : 16 + rand() * 1.5);
      const t0 = measure ? performance.now() : 0;
      budget.sample(ms);
      if (measure) times[i] = performance.now() - t0;
      if (budget.level > peakLevel) peakLevel = budget.level;
      if (degradeAt < 0 && budget.level > 0) degradeAt = i;
      if (degradeAt >= 0 && recoverAt < 0 && i > 3000 && budget.level === 0) recoverAt = i;
    }
    return { times, budget, degradeAt, recoverAt, peakLevel };
  }
  // 워밍업은 같은 분기(과부하·회복)를 타도록 부분 실행
  runBudget(1200, false);
  const r = runBudget(FRAMES, true);
  const s = summarize(r.times, FRAMES);
  const b = r.budget.snapshot();
  results.budgetOnly = {
    avgMs: round(s.avg, 6), p50: round(s.p50, 6), p95: round(s.p95, 6), p99: round(s.p99, 6), max: round(s.max, 5),
    degradeAt: r.degradeAt, recoverAt: r.recoverAt, peakLevel: r.peakLevel,
    degradeCount: b.degradeCount, recoverCount: b.recoverCount, level: b.level,
  };
  line('\n── C. 렌더 예산 sample 단독 (윈도우 120 · p50/p95/p99 매 프레임 계산 · 워밍업 후) ──');
  line(`  avg ${round(s.avg * 1000, 3)}µs · p50 ${round(s.p50 * 1000, 3)}µs · p95 ${round(s.p95 * 1000, 3)}µs · p99 ${round(s.p99 * 1000, 3)}µs · max ${round(s.max * 1000, 3)}µs`);
  line(`  반응: 과부하(2000~2999) 첫 강등 프레임 ${r.degradeAt} · 최고 Lv${r.peakLevel} · 회복 완료 프레임 ${r.recoverAt} · 강등 ${b.degradeCount}회 · 복구 ${b.recoverCount}회 · 최종 Lv${b.level}`);
}

/* ════════════════════════════════════════════════════════════════════════════
   D. 풀 vs 신규 할당 GC 비교 (10,000프레임 × 16객체 = 160,000)
   ════════════════════════════════════════════════════════════════════════════ */
{
  const ITER = 10000;
  const PER = 16;
  const gcTrack = createGCTracker();

  // ── 풀: 선할당 64, max 64 ──
  let factoryCalls = 0;
  const pool = createObjectPool(() => { factoryCalls += 1; return { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ttl: 0, value: 0, kind: 0 }; }, (o) => {
    o.x = 0; o.y = 0; o.z = 0; o.vx = 0; o.vy = 0; o.vz = 0; o.ttl = 0; o.value = 0; o.kind = 0;
  }, 64, 64);
  // 워밍업(JIT) — factory 호출 수는 측정 전 기준으로 고정
  let sink = 0;
  for (let i = 0; i < 2000; i += 1) {
    for (let k = 0; k < PER; k += 1) { const o = pool.acquire(); if (o) { o.x = k; o.value = k + i; sink += o.value; } }
    pool.releaseAll();
  }
  const beforePool = factoryCalls;
  const heap0 = process.memoryUsage().heapUsed;
  gcTrack.reset();
  const tp0 = performance.now();
  for (let i = 0; i < ITER; i += 1) {
    for (let k = 0; k < PER; k += 1) {
      const o = pool.acquire();
      if (o) { o.x = k; o.y = i; o.ttl = 0.2; o.value = k + i; sink += o.value; }
    }
    pool.releaseAll(); // 다음 틱 전 전부 반납(재사용)
  }
  const tp1 = performance.now();
  const heap1 = process.memoryUsage().heapUsed;

  // ── 신규 할당: 매 틱 객체 리터럴 16개 생성 후 폐기 ──
  for (let i = 0; i < 2000; i += 1) {
    const arr = [];
    for (let k = 0; k < PER; k += 1) arr.push({ x: k, y: i, z: 0, vx: 0, vy: 0, vz: 0, ttl: 0.2, value: k, kind: 0 });
    sink += arr[0].value;
  }
  const heap2 = process.memoryUsage().heapUsed;
  gcTrack.reset();
  const tn0 = performance.now();
  for (let i = 0; i < ITER; i += 1) {
    const arr = [];
    for (let k = 0; k < PER; k += 1) {
      const o = { x: k, y: i, z: 0, vx: 0, vy: 0, vz: 0, ttl: 0.2, value: k, kind: 0 };
      sink += o.value;
      arr.push(o);
    }
    // arr 는 이번 틱 끝에 폐기(GC 대상)
  }
  const tn1 = performance.now();
  const heap3 = process.memoryUsage().heapUsed;

  await new Promise((r) => setTimeout(r, 60)); // GC PerformanceEntry 비동기 전달 flush
  const gcPool = gcTrack.countIn(tp0, tp1);
  const gcNew = gcTrack.countIn(tn0, tn1);
  gcTrack.disconnect();

  const poolStats = pool.stats();
  results.gcCompare = {
    iterations: ITER, objectsPerIter: PER, totalObjects: ITER * PER,
    pooled: {
      ms: round(tp1 - tp0, 3), nsPerObject: round((tp1 - tp0) * 1e6 / (ITER * PER), 1),
      heapDeltaMB: round((heap1 - heap0) / 1048576, 3), factoryCallsDuring: factoryCalls - beforePool,
      gcCount: gcPool.count, gcMs: round(gcPool.ms, 3), misses: poolStats.misses, growths: poolStats.growths,
    },
    fresh: {
      ms: round(tn1 - tn0, 3), nsPerObject: round((tn1 - tn0) * 1e6 / (ITER * PER), 1),
      heapDeltaMB: round((heap3 - heap2) / 1048576, 3),
      gcCount: gcNew.count, gcMs: round(gcNew.ms, 3),
    },
  };

  line('\n── D. 풀 vs 신규 할당 GC 비교 (10,000프레임 × 16객체 = 160,000객체 · 워밍업 후) ──');
  line(`  풀   : ${round(tp1 - tp0, 2)}ms (${round((tp1 - tp0) * 1e6 / (ITER * PER), 1)}ns/객체) · 루프 중 factory 호출 ${factoryCalls - beforePool}회(할당 0) · 미스 ${poolStats.misses} · GC ${gcPool.count}회/${round(gcPool.ms, 2)}ms · heapΔ ${round((heap1 - heap0) / 1048576, 2)}MB`);
  line(`  신규 : ${round(tn1 - tn0, 2)}ms (${round((tn1 - tn0) * 1e6 / (ITER * PER), 1)}ns/객체) · 160,000객체 할당 · GC ${gcNew.count}회/${round(gcNew.ms, 2)}ms · heapΔ ${round((heap3 - heap2) / 1048576, 2)}MB`);
  line(`  해석 : V8 young-gen 할당은 저렴해 순수 ns 는 신규가 빠를 수 있으나, 풀은 루프 중 할당 ${factoryCalls - beforePool}회·GC 압력 최소·힙 상한 고정(64개). (sink ${sink % 997})`);
}

/* ════════════════════════════════════════════════════════════════════════════
   E. 리소스 추적기 1,000리소스
   ════════════════════════════════════════════════════════════════════════════ */
{
  function makeRes() { return { disposeCount: 0, dispose() { this.disposeCount += 1; } }; }
  for (let w = 0; w < 3; w += 1) { const t = createResourceTracker(); for (let i = 0; i < 1000; i += 1) t.track(makeRes(), 'geometry'); t.disposeOwned(); }
  const tracker = createResourceTracker();
  const owned = [];
  const shared = [];
  for (let i = 0; i < 800; i += 1) { const r = makeRes(); owned.push(r); tracker.track(r, i % 4 === 0 ? 'geometry' : i % 4 === 1 ? 'material' : i % 4 === 2 ? 'texture' : 'renderTarget', false); }
  for (let i = 0; i < 200; i += 1) { const r = makeRes(); shared.push(r); tracker.track(r, 'texture', true); }

  const t0 = performance.now();
  const r1 = tracker.disposeOwned();
  const t1 = performance.now();
  const t2 = performance.now();
  const r2 = tracker.disposeOwned();
  const t3 = performance.now();
  let ownedExact1 = 0;
  for (const r of owned) if (r.disposeCount === 1) ownedExact1 += 1;
  let sharedIntact = 0;
  for (const r of shared) if (r.disposeCount === 0) sharedIntact += 1;

  results.tracker = {
    trackedOwned: owned.length, trackedShared: shared.length,
    firstMs: round(t1 - t0, 4), firstDisposed: r1.disposed, secondMs: round(t3 - t2, 4), secondDisposed: r2.disposed,
    ownedExact1, sharedIntact,
  };
  line('\n── E. 리소스 추적기 1,000리소스(owned 800 · shared 200) ──');
  line(`  1차 disposeOwned ${round(t1 - t0, 3)}ms → 해제 ${r1.disposed}개(정확히 1회 ${ownedExact1}) · 공유 무손상 ${sharedIntact}/200 · 2차 disposeOwned ${round(t3 - t2, 4)}ms → 중복 해제 ${r2.disposed}개`);
}

/* ════════════════════════════════════════════════════════════════════════════
   PASS/FAIL 가드 (결정론적 사실만 — 시간·GC 횟수는 참고 지표)
   ════════════════════════════════════════════════════════════════════════════ */
const guards = [];
function guard(name, cond) { guards.push({ name, ok: !!cond }); }
const I = results.integration;
guard('A 통합 루프 전 값 유한 · p99 < 1ms', Number.isFinite(I.avgMs) && I.avgMs > 0 && I.p99 < 1 && I.p95 < 1);
guard('A 풀 루프 중 추가 생성 0(선할당 내) · 미스 0', I.dmg.growths === 0 && I.part.growths === 0 && I.proj.growths === 0
  && I.dmg.misses === 0 && I.part.misses === 0 && I.proj.misses === 0);
guard('A 예산 과부하 강등(Lv≥8) · 회복 수렴(강등==복구 · 최종 Lv0)', I.peakLevel >= 8 && I.budget.degradeCount === I.budget.recoverCount && I.budget.level === 0);
guard('C 예산 단독 강등 16단계 · 회복 완료(Lv0)', results.budgetOnly.degradeCount === 16 && results.budgetOnly.recoverCount === 16 && results.budgetOnly.level === 0);
guard('D 풀 루프 중 할당 0(factory 호출 0) · 미스 0', results.gcCompare.pooled.factoryCallsDuring === 0 && results.gcCompare.pooled.misses === 0);
guard('E owned 800 정확히 1회 해제 · 2차 중복 0', results.tracker.ownedExact1 === 800 && results.tracker.firstDisposed === 800 && results.tracker.secondDisposed === 0);
guard('E 공유 200 무손상', results.tracker.sharedIntact === 200);

const failed = guards.filter((g) => !g.ok);
line('\n── 가드 ──');
for (const g of guards) line(`  ${g.ok ? '✅' : '❌'} ${g.name}`);
line(`\n${failed.length === 0 ? '✅' : '❌'} bench_darkchoco_core_v46 — 가드 ${guards.length - failed.length}/${guards.length} PASS`);
line(`BENCH_JSON ${JSON.stringify(results)}`);
process.exit(failed.length === 0 ? 0 : 1);
