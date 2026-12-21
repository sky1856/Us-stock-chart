// Dark Muse Engine v1.2.0 frame stabilization QA — independent Node test.
// Run: node medieval-guild/qa/test_dark_muse_frame_v49.js
import assert from 'node:assert/strict';
import {
  ENGINE_VERSION, MODULE_ID, BLOCK_META, TIERS,
  planFrameBudget, analyzeFrameTimes, planDynamicResolution, planDpr,
  planLodSwitch, planStreamingBudget, planPool, planThermalDegrade,
  planMobileGuard, planFramePacing, planStabilizer,
} from '../src/rpg/dark_muse_frame_v49.js';

let passed = 0, failed = 0;
const t = (name, fn) => {
  try { fn(); passed++; } catch (e) { failed++; console.error('FAIL', name, '-', e.message); }
};
const MB = 1024 * 1024;

t('meta: version/id/kind/deps frozen', () => {
  assert.equal(ENGINE_VERSION, '1.2.0');
  assert.equal(MODULE_ID, 'dark_muse_frame');
  assert.equal(BLOCK_META.kind, 'pure');
  assert.deepEqual([...BLOCK_META.deps], []);
  assert.ok(Object.isFrozen(BLOCK_META));
});
t('tiers align with DarkChoco #377 caps 96/128MB', () => {
  assert.equal(TIERS['mobile-lite'].vramBytes, 96 * MB);
  assert.equal(TIERS.mobile.vramBytes, 128 * MB);
});
t('frame budget: within budget keeps all', () => {
  const r = planFrameBudget({ targetFps: 60, stages: [{ id: 'sim', ms: 3 }, { id: 'render', ms: 8 }] });
  assert.ok(r.ok && r.withinBudget && r.shed.length === 0 && !r.degradeRequired);
});
t('frame budget: sheds lowest-priority optional first', () => {
  const r = planFrameBudget({ targetFps: 60, headroomRatio: 0, stages: [
    { id: 'render', ms: 12 }, { id: 'particles', ms: 4, optional: true, priority: 1 },
    { id: 'decals', ms: 3, optional: true, priority: 5 }] });
  assert.ok(r.ok && r.withinBudget);
  assert.deepEqual([...r.shed], ['particles']);
});
t('frame budget: required stages alone over -> degradeRequired', () => {
  const r = planFrameBudget({ targetFps: 60, stages: [{ id: 'render', ms: 20 }] });
  assert.ok(r.ok && !r.withinBudget && r.degradeRequired);
});
t('frame budget: duplicate stage id rejected', () => {
  assert.equal(planFrameBudget({ stages: [{ id: 'a', ms: 1 }, { id: 'a', ms: 1 }] }).ok, false);
});
t('analyze: stable 60fps samples', () => {
  const r = analyzeFrameTimes({ samplesMs: Array(100).fill(16), targetFps: 60 });
  assert.ok(r.ok && r.stable && r.verdict === 'stable' && r.jankRatio === 0);
});
t('analyze: jank detected, degrade-strong', () => {
  const r = analyzeFrameTimes({ samplesMs: [...Array(90).fill(16), ...Array(10).fill(50)], targetFps: 60 });
  assert.ok(r.ok && !r.stable && r.jankRatio > 0 && r.p99Ms === 50);
});
t('analyze: empty/huge sample rejected', () => {
  assert.equal(analyzeFrameTimes({ samplesMs: [] }).ok, false);
  assert.equal(analyzeFrameTimes({ samplesMs: [Number.MAX_VALUE] }).ok, false);
});
t('dynres: overload scales down, step bounded', () => {
  const r = planDynamicResolution({ currentScale: 1, frameMsAvg: 25, targetMs: 16.67 });
  assert.ok(r.ok && r.action === 'scale-down' && r.nextScale < 1 && r.nextScale >= 0.85);
});
t('dynres: deadband holds (no oscillation)', () => {
  const r = planDynamicResolution({ currentScale: 0.9, frameMsAvg: 16.9, targetMs: 16.67 });
  assert.ok(r.ok && r.action === 'hold-deadband' && r.nextScale === 0.9);
});
t('dynres: headroom scales up slowly, cooldown blocks up', () => {
  const up = planDynamicResolution({ currentScale: 0.8, frameMsAvg: 10, targetMs: 16.67, framesSinceChange: 60 });
  assert.ok(up.ok && up.action === 'scale-up' && up.nextScale <= 0.85);
  const cool = planDynamicResolution({ currentScale: 0.8, frameMsAvg: 10, targetMs: 16.67, framesSinceChange: 5, cooldownFrames: 30 });
  assert.ok(cool.ok && cool.action === 'hold-cooldown' && cool.nextScale === 0.8);
});
t('dynres: floor held at minScale', () => {
  const r = planDynamicResolution({ currentScale: 0.5, minScale: 0.5, frameMsAvg: 40, targetMs: 16.67 });
  assert.ok(r.ok && r.action === 'hold-floor' && r.nextScale === 0.5);
});
t('dynres: PID integral anti-windup clamp', () => {
  let pid;
  for (let i = 0; i < 50; i++) {
    const r = planDynamicResolution({ currentScale: 0.5, frameMsAvg: 40, targetMs: 16.67, pid });
    assert.ok(r.ok); pid = r.pid;
  }
  assert.ok(Math.abs(pid.integral) <= 2);
});
t('dynres: alternating load does not thrash scale up/down each step', () => {
  let scale = 0.9, pid, changes = 0, since = 100;
  for (let i = 0; i < 40; i++) {
    const frameMsAvg = i % 2 === 0 ? 17.2 : 16.2; // inside/near deadband
    const r = planDynamicResolution({ currentScale: scale, frameMsAvg, targetMs: 16.67, pid, framesSinceChange: since });
    assert.ok(r.ok);
    if (r.nextScale !== scale) { changes++; since = 0; } else since++;
    scale = r.nextScale; pid = r.pid;
  }
  assert.ok(changes <= 2, `changes=${changes}`);
});
t('dpr: 390px iPhone capped by tier maxDpr', () => {
  const r = planDpr({ tier: 'mobile', cssWidth: 390, cssHeight: 844, deviceDpr: 3 });
  assert.ok(r.ok && r.effectiveDpr <= 3 && r.withinVram);
});
t('dpr: pixel budget caps huge backing store', () => {
  const r = planDpr({ tier: 'mobile-lite', cssWidth: 1024, cssHeight: 768, deviceDpr: 3 });
  assert.ok(r.ok && r.cappedByPixels && r.backingPixels <= TIERS['mobile-lite'].maxBackingPixels);
});
t('dpr: integer rounding rechecked against cap (DOT 390x854)', () => {
  const r = planDpr({ tier: 'mobile', cssWidth: 390, cssHeight: 854, deviceDpr: 3 });
  assert.ok(r.ok && r.backingPixels <= 2800000, `backingPixels=${r.backingPixels}`);
  assert.equal(r.backingPixels, r.backingWidth * r.backingHeight);
});
t('lod: downgrade immediate past threshold', () => {
  const r = planLodSwitch({ thresholds: [10, 25, 60], distance: 30, currentLod: 0 });
  assert.ok(r.ok && r.action === 'downgrade' && r.nextLod === 2);
});
t('lod: hysteresis holds near boundary (anti-thrash)', () => {
  // current LOD1 boundary 10; distance 9 is inside 15% hysteresis band.
  const r = planLodSwitch({ thresholds: [10, 25, 60], distance: 9, currentLod: 1, msSinceSwitch: 10000 });
  assert.ok(r.ok && r.action === 'hold-hysteresis' && r.nextLod === 1);
});
t('lod: dwell blocks upgrade, then upgrade allowed', () => {
  const early = planLodSwitch({ thresholds: [10, 25, 60], distance: 5, currentLod: 1, msSinceSwitch: 100, dwellMs: 250 });
  assert.ok(early.ok && early.action === 'hold-dwell');
  const late = planLodSwitch({ thresholds: [10, 25, 60], distance: 5, currentLod: 1, msSinceSwitch: 300, dwellMs: 250 });
  assert.ok(late.ok && late.action === 'upgrade' && late.nextLod === 0);
});
t('lod: boundary oscillation sequence switches at most once', () => {
  let lod = 0, since = 10000, switches = 0;
  for (const d of [10.4, 9.8, 10.3, 9.9, 10.2, 9.7, 10.1, 9.9]) {
    const r = planLodSwitch({ thresholds: [10, 25], distance: d, currentLod: lod, msSinceSwitch: since });
    assert.ok(r.ok);
    if (r.switched) { switches++; lod = r.nextLod; since = 0; } else since += 16;
  }
  assert.ok(switches <= 1, `switches=${switches}`);
});
t('lod: non-ascending thresholds rejected', () => {
  assert.equal(planLodSwitch({ thresholds: [25, 10], distance: 5, currentLod: 0 }).ok, false);
});
t('streaming: frame budget defers overflow, priority order', () => {
  const r = planStreamingBudget({ tier: 'mobile', frameUploadBudgetBytes: 3 * MB, items: [
    { id: 'tex-a', kind: 'texture', bytes: 2 * MB, priority: 1 },
    { id: 'tex-b', kind: 'texture', bytes: 2 * MB, priority: 9 }] });
  assert.ok(r.ok);
  assert.deepEqual([...r.upload], ['tex-b']);
  assert.equal(r.deferred[0].reason, 'frame-budget');
});
t('streaming: VRAM cap 96MB mobile-lite enforced exactly', () => {
  const r = planStreamingBudget({ tier: 'mobile-lite', residentBytes: 95 * MB, frameUploadBudgetBytes: 64 * MB, items: [
    { id: 'geo-a', kind: 'geometry', bytes: 1 * MB, priority: 5 },
    { id: 'geo-b', kind: 'geometry', bytes: 1 * MB, priority: 4 }] });
  assert.ok(r.ok && r.withinVram && r.residentAfterBytes === 96 * MB);
  assert.equal(r.deferred[0].reason, 'vram-cap');
});
t('streaming: deterministic tie-break by id', () => {
  const mk = () => planStreamingBudget({ tier: 'mobile', frameUploadBudgetBytes: 1 * MB, items: [
    { id: 'b-item', kind: 'texture', bytes: MB, priority: 1, distance: 5 },
    { id: 'a-item', kind: 'texture', bytes: MB, priority: 1, distance: 5 }] });
  assert.deepEqual([...mk().upload], ['a-item']);
  assert.deepEqual([...mk().upload], [...mk().upload]);
});
t('pool: capacity with headroom, zero hot-loop allocation', () => {
  const r = planPool({ tier: 'mobile', pools: [{ id: 'vec3', itemBytes: 32, peakPerFrame: 1000 }] });
  assert.ok(r.ok && r.plans[0].capacity === 1250 && r.allocationsPerFrameAfterWarmup === 0 && r.withinCap);
});
t('pool: total capacity cap fail-closed', () => {
  const r = planPool({ pools: [{ id: 'big', itemBytes: 16, peakPerFrame: 60000, headroomRatio: 0.5 }] });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'pool-capacity-exceeded');
});
t('thermal: monotonic degradation steps', () => {
  const levels = ['nominal', 'fair', 'serious', 'critical'].map(s => planThermalDegrade({ thermalState: s }));
  assert.ok(levels.every(r => r.ok));
  for (let i = 1; i < 4; i++) {
    assert.ok(levels[i].scaleFactor < levels[i - 1].scaleFactor);
    assert.ok(levels[i].lodBias >= levels[i - 1].lodBias);
    assert.ok(levels[i].targetFps <= levels[i - 1].targetFps);
  }
});
t('thermal: low battery unplugged forces serious', () => {
  const r = planThermalDegrade({ thermalState: 'nominal', batteryPct: 10, charging: false });
  assert.ok(r.ok && r.batteryForced && r.level === 2);
  const plugged = planThermalDegrade({ thermalState: 'nominal', batteryPct: 10, charging: true });
  assert.ok(plugged.ok && !plugged.batteryForced && plugged.level === 0);
});
t('mobile guard: 390px within budget', () => {
  const r = planMobileGuard({ tier: 'mobile', cssWidth: 390, cssHeight: 844, deviceDpr: 3, drawCalls: 90, triangles: 800000, textureBytes: 40 * MB });
  assert.ok(r.ok && r.withinBudget && r.narrowViewport);
});
t('mobile guard: violations listed, desktop tier rejected', () => {
  const r = planMobileGuard({ tier: 'mobile-lite', cssWidth: 390, cssHeight: 844, deviceDpr: 3, drawCalls: 200, triangles: 2000000, textureBytes: 95 * MB });
  assert.ok(r.ok && !r.withinBudget && r.violations.includes('draw-calls') && r.violations.includes('vram'));
  assert.equal(planMobileGuard({ tier: 'desktop', cssWidth: 390, cssHeight: 844, deviceDpr: 2 }).ok, false);
});
t('pacing: 30fps on 60Hz is exact divisor 2', () => {
  const r = planFramePacing({ refreshHz: 60, targetFps: 30 });
  assert.ok(r.ok && r.vsyncDivisor === 2 && r.exact && r.frameIntervalMs === 33.3333);
});
t('pacing: 45fps on 120Hz snaps to even cadence', () => {
  const r = planFramePacing({ refreshHz: 120, targetFps: 45 });
  assert.ok(r.ok && r.vsyncDivisor === 3 && r.presentedFps === 40);
});
t('stabilizer: thermal cap composes with dynamic scale', () => {
  const r = planStabilizer({ tier: 'mobile', thermalState: 'serious', currentScale: 1, frameMsAvg: 20 });
  assert.ok(r.ok && r.targetFps === 30 && r.effectiveScale <= 0.75 && r.postfx === 'off');
});
t('input safety: throwing getter never executed', () => {
  let calls = 0;
  const evil = {};
  Object.defineProperty(evil, 'currentScale', { enumerable: true, get() { calls++; throw new Error('boom'); } });
  const r = planDynamicResolution(evil);
  assert.equal(r.ok, false);
  assert.equal(calls, 0);
});
t('input safety: sparse array and prototype key rejected', () => {
  const sparse = [16, , 16];
  assert.equal(analyzeFrameTimes({ samplesMs: sparse }).ok, false);
  const proto = JSON.parse('{"__proto__":{"x":1},"samplesMs":[16]}');
  assert.equal(analyzeFrameTimes(proto).ok, false);
});
t('input safety: huge numbers and wrong types fail closed', () => {
  assert.equal(planDpr({ cssWidth: 390, cssHeight: 844, deviceDpr: Number.MAX_VALUE }).ok, false);
  assert.equal(planFrameBudget({ stages: [{ id: 'a', ms: 'fast' }] }).ok, false);
  assert.equal(planStreamingBudget({ items: [{ id: 'x', kind: 'audio', bytes: 10 }] }).ok, false);
  assert.equal(planThermalDegrade({ thermalState: 'melting' }).ok, false);
});
t('determinism: same input same output', () => {
  const input = { currentScale: 0.9, frameMsAvg: 21, targetMs: 16.67 };
  assert.deepEqual(planDynamicResolution(input), planDynamicResolution(input));
});

console.log(`dark_muse_frame_v49 QA: ${passed}/${passed + failed} PASS`);
if (failed > 0) process.exit(1);
