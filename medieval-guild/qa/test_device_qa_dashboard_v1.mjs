// Node QA for device_qa_dashboard_v1. Run: node qa/test_device_qa_dashboard_v1.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MODULE_ID, UNKNOWN_DISPLAY, buildDeviceQaReport, createDeviceQaDashboard,
  createJsonExport, formatMeasurementValue, measurementsFromFrameStats,
  measurementsFromMemoryEvidence, measurementsFromTimingRows, serializeDeviceQaReport,
} from '../src/dungeon/device_qa_dashboard_v1.mjs';

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.equal(a, b, msg); checks++; };

const criteria = {
  id: 'iphone safari / dungeon-60s', scenario: 'dungeon-60s', device: 'iphone', renderer: 'webgl2',
  minDurationMs: 60000, minSamples: 3000, minCoverage: 0.9,
  metrics: [
    { id: 'frame.meanFps', label: 'Mean FPS', unit: 'fps', direction: 'min', limit: 50, required: true },
    { id: 'frame.p95Ms', label: 'p95 frame', unit: 'ms', direction: 'max', limit: 20, required: true },
    { id: 'timing.gpuMeanMs', label: 'GPU mean', unit: 'ms', direction: 'max', limit: 12, required: false },
    { id: 'memory.suspect', label: 'Memory suspect cycles', unit: 'count', direction: 'max', limit: 0, required: true },
  ],
};
const good = {
  source: 'physical-device', durationMs: 61000, samples: 3600, coverage: 0.98,
  measurements: [
    { id: 'frame.meanFps', value: 59.5, unit: 'fps' },
    { id: 'frame.p95Ms', value: 18.2, unit: 'ms' },
    { id: 'memory.suspect', value: 0, unit: 'count' },
  ],
};

// No evidence yet: everything unknown, never 0/pass.
{
  const dash = createDeviceQaDashboard({ criteria });
  const snap = dash.snapshot();
  eq(snap.status, 'incomplete', 'no evidence incomplete');
  eq(snap.source, 'unknown', 'source unknown');
  eq(snap.unknown, 3, 'required unknown count');
  eq(snap.optionalUnknown, 1, 'optional unknown count');
  ok(snap.rows.every(r => r.value === null && r.display === UNKNOWN_DISPLAY && r.status === 'unknown'), 'unknown display');
  ok(Object.isFrozen(snap) && Object.isFrozen(snap.rows), 'snapshot frozen');
}

// Reported pass on a physical device; optional unknown does not block, attested stays false.
{
  const report = buildDeviceQaReport(criteria, good);
  eq(report.result.status, 'reported-pass', 'physical pass');
  eq(report.result.attested, false, 'never attested');
  eq(report.rows.find(r => r.id === 'timing.gpuMeanMs').display, 'unknown', 'optional unknown shown');
  ok(report.rows.find(r => r.id === 'frame.meanFps').margin > 0, 'margin sign min');
}

// Fail beats incomplete; synthetic/emulated can never pass.
{
  const fail = buildDeviceQaReport(criteria, { ...good, source: 'synthetic', measurements: good.measurements.map(m => m.id === 'frame.p95Ms' ? { ...m, value: 25 } : m) });
  eq(fail.result.status, 'fail', 'metric fail');
  ok(fail.result.reasons.includes('metric-fail') && fail.result.reasons.includes('source-not-physical-device'), 'fail reasons');
  eq(buildDeviceQaReport(criteria, { ...good, source: 'synthetic' }).result.status, 'incomplete', 'synthetic incomplete');
  eq(buildDeviceQaReport(criteria, { ...good, durationMs: 1000 }).result.reasons.includes('duration-below-minimum'), true, 'duration gate');
  eq(buildDeviceQaReport(criteria, { ...good, coverage: 0.5 }).result.reasons.includes('coverage-below-minimum'), true, 'coverage gate');
  eq(buildDeviceQaReport(criteria, { ...good, samples: 10 }).result.reasons.includes('samples-below-minimum'), true, 'samples gate');
}

// Criteria/evidence separation: evidence cannot carry its own limit or unknown ids/units.
{
  const cheat = { ...good, measurements: [{ id: 'frame.p95Ms', value: 99, unit: 'ms', limit: 999 }] };
  eq(buildDeviceQaReport(criteria, cheat).result.status, 'invalid', 'evidence limit rejected');
  eq(buildDeviceQaReport(criteria, { ...good, measurements: [{ id: 'nope', value: 1 }] }).result.status, 'invalid', 'unknown metric id invalid');
  eq(buildDeviceQaReport(criteria, { ...good, measurements: [{ id: 'frame.p95Ms', value: 1, unit: 'fps' }] }).result.status, 'invalid', 'unit mismatch invalid');
  eq(buildDeviceQaReport(criteria, { ...good, measurements: [{ id: 'frame.p95Ms', value: -1 }] }).result.status, 'invalid', 'negative invalid');
  assert.throws(() => buildDeviceQaReport({ ...criteria, metrics: [] }, good), TypeError); checks++;
  const dash = createDeviceQaDashboard({ criteria });
  eq(dash.record(good), true, 'record good');
  eq(dash.record(cheat), false, 'record invalid rejected');
  eq(dash.snapshot().status, 'reported-pass', 'previous report kept after invalid');
  dash.reset();
  eq(dash.snapshot().status, 'incomplete', 'reset back to unknown');
}

// Adapters: astra_device_* snapshot shapes, unknowns preserved.
{
  const empty = measurementsFromFrameStats({ count: 0, lastFrame: null, meanFps: null, low1Fps: null, p95Ms: null, p99Ms: null, maxMs: null, overBudget: 0, observedMs: 0 });
  ok(empty.every(m => m.value === null), 'empty frame stats all unknown (overBudget 0 not trusted)');
  const frame = measurementsFromFrameStats({ count: 3600, lastFrame: 3599, meanFps: 59.5, low1Fps: 48, p95Ms: 18.2, p99Ms: 22, maxMs: 40, overBudget: 12, observedMs: 60504 });
  eq(frame.find(m => m.id === 'frame.meanFps').value, 59.5, 'frame adapter');
  const mem = measurementsFromMemoryEvidence({ metric: 'heap', context: 'dungeon', lastCycle: 9, known: 8, unknown: 1, gaps: 1, suspect: 0, peak: 12345, firstSuspect: null, lastSuspect: null, coverage: 0.8, status: 'incomplete' });
  eq(mem.find(m => m.id === 'memory.suspect').value, 0, 'memory adapter');
  const memEmpty = measurementsFromMemoryEvidence({ known: 0, unknown: 2, gaps: 0, suspect: 0, peak: null, coverage: 0 });
  eq(memEmpty.find(m => m.id === 'memory.coverage').value, null, 'memory no known -> coverage unknown');
  const timing = measurementsFromTimingRows([
    { frame: 1, cpuMs: 4, gpuMs: 8, disjoint: false },
    { frame: 2, cpuMs: 6, gpuMs: null, disjoint: true },
  ]);
  eq(timing.find(m => m.id === 'timing.cpuMeanMs').value, 5, 'cpu mean');
  eq(timing.find(m => m.id === 'timing.gpuMeanMs').value, 8, 'gpu mean over resolved only');
  eq(timing.find(m => m.id === 'timing.disjoint').value, 1, 'disjoint count');
  ok(measurementsFromTimingRows([]).every(m => m.value === null), 'empty timing unknown');
}

// Display + JSON report/export pure functions.
{
  eq(formatMeasurementValue(null, 'ms'), 'unknown', 'format null');
  eq(formatMeasurementValue(18.23456, 'ms'), '18.235 ms', 'format rounds');
  const report = buildDeviceQaReport(criteria, good);
  const parsed = JSON.parse(serializeDeviceQaReport(report));
  eq(parsed.schema, MODULE_ID, 'json schema');
  eq(parsed.criteria.metrics.length, 4, 'criteria embedded separately');
  eq(parsed.evidence.source, 'physical-device', 'evidence embedded separately');
  const exp = createJsonExport(report);
  eq(exp.filename, 'device-qa-iphone-safari-dungeon-60s.json', 'export filename sanitized');
  eq(exp.mimeType, 'application/json', 'export mime');
  eq(JSON.parse(exp.content).result.status, 'reported-pass', 'export content roundtrip');
  assert.throws(() => serializeDeviceQaReport({ schema: 'other' }), TypeError); checks++;
}

// Static HTML: no external CDN / network references, imports the local module.
{
  const html = readFileSync(new URL('../tools/device_qa_dashboard_v1.html', import.meta.url), 'utf8');
  ok(!/https?:\/\//.test(html), 'html has no external URL');
  ok(!/<script[^>]+src=/.test(html.replace(/<script type="module">/, '')), 'html has no external script');
  ok(html.includes('../src/dungeon/device_qa_dashboard_v1.mjs'), 'html imports local module');
  ok(html.includes('unknown'), 'html shows unknown state');
}

console.log(`device_qa_dashboard_v1 QA: ${checks}/${checks} passed`);
