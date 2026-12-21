// Dark Muse Engine v2.7.0 benchmark layer QA. Run: node test_dark_muse_benchmark_v49.js
import {
  BLOCK_META, ENGINE_VERSION, planModuleBudget, detectHotPaths,
  simulateCache, checkMobileBudget, compareBenchmarks, planBenchmarkRun,
} from '../src/rpg/dark_muse_benchmark_v49.js';

let pass = 0; let failCount = 0;
const eq = (name, cond) => { if (cond) { pass += 1; } else { failCount += 1; console.log('FAIL', name); } };

eq('meta', ENGINE_VERSION === '2.7.1' && BLOCK_META.kind === 'pure' && Object.isFrozen(BLOCK_META));

// Module budget: ops estimate + explicit ms, exact totals, sorted desc.
const budget = planModuleBudget({ modules: [
  { id: 'render', opsPerCall: 500000, callsPerFrame: 1, bytesPerCall: 2048 },
  { id: 'ai', msPerCall: 2, callsPerFrame: 3, bytesPerCall: 512 },
  { id: 'idle', msPerCall: 0 },
], opsPerMs: 100000 });
eq('budget-total', budget.ok && budget.totalMs === 11 && budget.level === 'ok' && budget.estimate === true);
eq('budget-bytes', budget.totalBytesPerFrame === 2048 + 1536);
eq('budget-order', budget.modules[0].id === 'ai' && budget.modules[0].sharePct > 54);
const over = planModuleBudget({ modules: [{ id: 'heavy', msPerCall: 20 }] });
eq('budget-over', over.ok && over.overBudget && over.level === 'over' && over.headroomMs === -3.4);
const warn = planModuleBudget({ modules: [{ id: 'warm', msPerCall: 15 }] });
eq('budget-warn', warn.ok && warn.level === 'warn' && !warn.overBudget);
eq('budget-duplicate', !planModuleBudget({ modules: [{ id: 'a', msPerCall: 1 }, { id: 'a', msPerCall: 1 }] }).ok);
eq('budget-no-cost', !planModuleBudget({ modules: [{ id: 'a' }] }).ok);

// Hot paths: pareto set + individual threshold, duplicate samples merge.
const hot = detectHotPaths({ samples: [
  { id: 'render', totalMs: 50, calls: 10 },
  { id: 'render', totalMs: 30, calls: 10 },
  { id: 'ai', totalMs: 15, calls: 5 },
  { id: 'audio', totalMs: 5, calls: 5 },
] });
eq('hot-grand', hot.ok && hot.grandTotalMs === 100);
eq('hot-pareto', hot.paretoSet.join(',') === 'render');
eq('hot-list', hot.hotPaths.length === 2 && hot.hotPaths[0].msPerCall === 4 && hot.hotPaths[0].sharePct === 80);
eq('hot-zero', detectHotPaths({ samples: [{ id: 'a', totalMs: 0 }] }).hotPaths.length === 0);

// Cache LRU simulation.
const cache = simulateCache({ capacity: 2, accesses: ['a', 'b', 'a', 'c', 'a', 'b'] });
eq('cache-lru', cache.ok && cache.hits === 2 && cache.misses === 4 && cache.evictions === 2 && cache.hitRatePct === 33.3333);
eq('cache-zero-cap', simulateCache({ capacity: 0, accesses: ['a', 'a'] }).hits === 0);
eq('cache-empty', simulateCache({ capacity: 4, accesses: [] }).hitRatePct === 0);
eq('cache-bad-cap', !simulateCache({ capacity: -1, accesses: [] }).ok);

// Mobile budget tiers and alert levels.
const mob = checkMobileBudget({ frameMs: 12, vramMb: 80 });
eq('mobile-ok', mob.ok && mob.level === 'ok' && mob.vramCapMb === 96 && mob.fpsEstimate === 83.3333);
eq('mobile-warn', checkMobileBudget({ frameMs: 15, vramMb: 10 }).alerts.join() === 'frame-warn');
eq('mobile-over', checkMobileBudget({ frameMs: 20, vramMb: 200, tier: 'mobile' }).level === 'over');
eq('mobile-tier-cap', checkMobileBudget({ frameMs: 10, vramMb: 120, tier: 'mobile' }).level === 'warn');
eq('mobile-unknown-tier', !checkMobileBudget({ frameMs: 10, vramMb: 10, tier: 'desktop' }).ok);

// Regression comparison incl. zero-baseline new cost and add/remove.
const cmp = compareBenchmarks({
  baseline: [{ id: 'a', ms: 10 }, { id: 'b', ms: 10 }, { id: 'c', ms: 0 }, { id: 'gone', ms: 3 }],
  current: [{ id: 'a', ms: 12 }, { id: 'b', ms: 8 }, { id: 'c', ms: 1 }, { id: 'new', ms: 2 }],
  tolerancePct: 5,
});
eq('cmp-regression', cmp.ok && cmp.hasRegression && cmp.regressions.length === 2 && cmp.regressions[0].id === 'c' && cmp.regressions[0].newCost && cmp.regressions[0].deltaPct === null);
eq('cmp-improvement', cmp.improvements.length === 1 && cmp.improvements[0].deltaPct === -20);
eq('cmp-add-remove', cmp.added.join() === 'new' && cmp.removed.join() === 'gone');
eq('cmp-within-tolerance', compareBenchmarks({ baseline: [{ id: 'a', ms: 100 }], current: [{ id: 'a', ms: 104 }] }).unchanged.join() === 'a');
eq('cmp-duplicate', !compareBenchmarks({ baseline: [{ id: 'a', ms: 1 }, { id: 'a', ms: 2 }], current: [] }).ok);

// DOT 7917760685: required missing = hold, identical conditions only.
const gap = compareBenchmarks({ baseline: [{ id: 'render', ms: 18, required: true }], current: [] });
eq('cmp-required-gap-hold', gap.ok && gap.verdict === 'hold' && gap.measurementGap && gap.missingRequired.join() === 'render' && gap.removed.join() === 'render');
const gap2 = compareBenchmarks({ baseline: [{ id: 'render', ms: 18 }], current: [], requiredIds: ['render'] });
eq('cmp-required-ids-gap', gap2.verdict === 'hold' && gap2.missingRequired.join() === 'render');
const cond = { device: 'iphone16', scene: 'town', quality: 'mobile-lite' };
const same = compareBenchmarks({ baseline: [{ id: 'render', ms: 18, required: true }], current: [{ id: 'render', ms: 18 }], baselineConditions: cond, currentConditions: { ...cond } });
eq('cmp-same-conditions-pass', same.ok && same.comparable && same.verdict === 'pass');
const diff = compareBenchmarks({ baseline: [{ id: 'render', ms: 18 }], current: [{ id: 'render', ms: 10 }], baselineConditions: cond, currentConditions: { ...cond, device: 'desktop' } });
eq('cmp-diff-conditions-hold', diff.ok && !diff.comparable && diff.verdict === 'hold' && diff.conditionMismatches.join() === 'device');
eq('cmp-conditions-incomplete', !compareBenchmarks({ baseline: [], current: [], baselineConditions: cond }).ok);
eq('cmp-required-invalid', !compareBenchmarks({ baseline: [], current: [], requiredIds: ['a', 'a'] }).ok);

// Benchmark run plan fits / does not fit.
const plan = planBenchmarkRun({ msPerIteration: 2, timeBudgetMs: 1000 });
eq('plan-fits', plan.ok && plan.fits && plan.measuredIterations === 490 && plan.estimatedMs === 1000);
const tight = planBenchmarkRun({ msPerIteration: 100, timeBudgetMs: 1000 });
eq('plan-tight', tight.ok && !tight.fits && tight.neededMs === 4000);

// Input safety: throwing getter never executes, sparse, prototype, huge.
let getterRan = false;
const evil = { modules: [{ id: 'a', msPerCall: 1 }] };
Object.defineProperty(evil, 'frameMs', { enumerable: true, get() { getterRan = true; return 16.6; } });
eq('getter-not-run', !planModuleBudget(evil).ok && !getterRan);
const sparse = ['a', , 'b'];
eq('sparse-rejected', !simulateCache({ capacity: 2, accesses: sparse }).ok);
eq('proto-rejected', !checkMobileBudget(JSON.parse('{"frameMs":1,"vramMb":1,"__proto__":{}}')).ok);
eq('huge-rejected', !planModuleBudget({ modules: [{ id: 'a', msPerCall: Number.MAX_VALUE }] }).ok);
eq('nan-rejected', !checkMobileBudget({ frameMs: NaN, vramMb: 1 }).ok);

console.log(`dark_muse_benchmark v${ENGINE_VERSION} QA ${pass}/${pass + failCount}`);
if (failCount) process.exit(1);
