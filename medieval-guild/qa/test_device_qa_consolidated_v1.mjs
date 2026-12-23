// test_device_qa_consolidated_v1.mjs — 실행: node medieval-guild/qa/test_device_qa_consolidated_v1.mjs
// #623/#625 QA를 통합하고 #634 preview 원칙(붙여넣은 JSON은 통과 노출 불가)을 검증한다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MODULE_ID, BLOCK_META, MAX_JSON_CHARS, UNKNOWN_DISPLAY,
  normalizePolicy, normalizeEvidence, buildDeviceQaReport, createDeviceQaPolicy,
  formatMeasurementValue, measurementsFromFrameStats, measurementsFromMemoryEvidence,
  measurementsFromTimingRows, serializeDeviceQaReport, createJsonExport, parseInputText,
} from '../src/dungeon/device_qa_report_v1.mjs';
import { previewDeviceQaJson } from '../src/dungeon/device_qa_web_preview_v1.mjs';

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.equal(a, b, msg); checks++; };

const policy = {
  id: 'iphone safari / dungeon-60s', scenario: 'dungeon-60s', device: 'iphone', renderer: 'webgl2',
  minDurationMs: 60000, minSamples: 3000, minCoverage: 0.9,
  metrics: [
    { id: 'frame.meanFps', label: 'Mean FPS', unit: 'fps', direction: 'min', limit: 50, required: true },
    { id: 'frame.p95Ms', label: 'p95 frame', unit: 'ms', direction: 'max', limit: 20, required: true },
    { id: 'timing.gpuMeanMs', label: 'GPU mean', unit: 'ms', direction: 'max', limit: 12, required: false },
    { id: 'memory.suspect', label: 'Memory suspect cycles', unit: 'count', direction: 'max', limit: 0, required: true },
  ],
};
const full = {
  policyId: policy.id, scenario: 'dungeon-60s', device: 'iphone', renderer: 'webgl2',
  source: 'physical-device', durationMs: 61000, samples: 3600, coverage: 0.98,
  metrics: [
    { id: 'frame.meanFps', unit: 'fps', value: 59.5 },
    { id: 'frame.p95Ms', unit: 'ms', value: 18.2 },
    { id: 'memory.suspect', unit: 'count', value: 0 },
  ],
};
const J = (x) => JSON.stringify(x);
const preview = (p, e) => previewDeviceQaJson(J(p), J(e));

// 계약 상수
eq(MODULE_ID, 'device_qa_report_v1', 'module id');
ok(Object.isFrozen(BLOCK_META) && BLOCK_META.kind === 'pure' && BLOCK_META.deps.length === 0, 'BLOCK_META pure');
eq(MAX_JSON_CHARS, 262144, 'bound matches #634');

// 신뢰 경로(코드 직접 입력): reported-pass여도 인증 필드는 false 고정, 기준/측정 분리
{
  const r = buildDeviceQaReport(policy, full);
  eq(r.status, 'reported-pass', 'trusted reported-pass');
  ok(r.attested === false && r.finalPass === false && r.mergeAllowed === false
    && r.authorized === false && r.preview === false, 'never attested/final');
  eq(r.criteria.id, policy.id, 'criteria separate');
  eq(r.measurements.source, 'physical-device', 'measurements separate');
  eq(r.rows.find((x) => x.id === 'timing.gpuMeanMs').display, UNKNOWN_DISPLAY, 'optional unknown shown');
  eq(r.summary.optionalMissing, 1, 'optional unknown counted');
  ok(Object.isFrozen(r) && Object.isFrozen(r.rows) && Object.isFrozen(r.criteria), 'report frozen');
  eq(createDeviceQaPolicy(policy).evaluate(full).status, 'reported-pass', 'canonical-shaped evaluate');
  assert.throws(() => createDeviceQaPolicy({ id: 'x' }), TypeError); checks++;
}

// 미측정=unknown: 빈 증거/ null 값은 0·통과로 위조되지 않는다
{
  const r = buildDeviceQaReport(policy, {});
  eq(r.status, 'incomplete', 'empty evidence incomplete');
  eq(r.measurements.source, 'unknown', 'source unknown preserved');
  ok(r.rows.every((x) => x.value === null && x.status === 'unknown' && x.display === 'unknown'), 'unknown rows');
  eq(r.summary.missing, 3, 'required missing counted');
  const nul = buildDeviceQaReport(policy, {
    ...full, metrics: full.metrics.map((m) => (m.id === 'frame.meanFps' ? { ...m, value: null } : m)),
  });
  eq(nul.status, 'incomplete', 'null value incomplete not 0');
}

// fail > incomplete, 경계값 통과, source/기간/샘플/커버리지 게이트
{
  const fail = buildDeviceQaReport(policy, {
    ...full, source: 'synthetic',
    metrics: full.metrics.map((m) => (m.id === 'frame.p95Ms' ? { ...m, value: 25 } : m)),
  });
  eq(fail.status, 'fail', 'fail beats incomplete');
  const boundary = buildDeviceQaReport(policy, {
    ...full, metrics: [
      { id: 'frame.meanFps', unit: 'fps', value: 50 },
      { id: 'frame.p95Ms', unit: 'ms', value: 20 },
      { id: 'memory.suspect', unit: 'count', value: 0 }],
  });
  eq(boundary.status, 'reported-pass', 'boundary passes');
  for (const [name, patch] of [['emulated', { source: 'emulated' }], ['synthetic', { source: 'synthetic' }],
    ['short duration', { durationMs: 1000 }], ['few samples', { samples: 10 }],
    ['low coverage', { coverage: 0.5 }], ['null coverage', { coverage: null }]]) {
    eq(buildDeviceQaReport(policy, { ...full, ...patch }).status, 'incomplete', name + ' incomplete');
  }
}

// 엄격 identity/unit: 불일치 invalid, 신원 누락 incomplete, 단위 누락/불일치 invalid
{
  eq(buildDeviceQaReport(policy, { ...full, device: 'android' }).status, 'invalid', 'identity mismatch invalid');
  eq(buildDeviceQaReport(policy, { ...full, device: null }).status, 'incomplete', 'identity missing incomplete');
  eq(buildDeviceQaReport(policy, { ...full, policyId: 'other' }).status, 'invalid', 'policyId mismatch invalid');
  const noUnit = { ...full, metrics: full.metrics.map(({ unit, ...m }) => m) };
  eq(buildDeviceQaReport(policy, noUnit).status, 'invalid', 'missing unit invalid (#634)');
  const wrongUnit = { ...full, metrics: full.metrics.map((m) => (m.id === 'frame.p95Ms' ? { ...m, unit: 'fps' } : m)) };
  eq(buildDeviceQaReport(policy, wrongUnit).status, 'invalid', 'unit mismatch invalid');
  const extra = { ...full, metrics: [...full.metrics, { id: 'mystery', unit: 'x', value: 1 }] };
  const extraReport = buildDeviceQaReport(policy, extra);
  eq(extraReport.status, 'invalid', 'unknown metric invalid, cannot pass (#625 구멍 봉합)');
  eq(extraReport.unknownMetrics[0].id, 'mystery', 'unknown metric preserved');
}

// 기준/증거 분리: 증거의 limit·인증 주장, 맵 형태, 중복, 위험 id, getter 거부
{
  const cheat = { ...full, metrics: [{ id: 'frame.p95Ms', unit: 'ms', value: 99, limit: 999 }] };
  eq(buildDeviceQaReport(policy, cheat).status, 'invalid', 'evidence limit rejected');
  for (const claim of ['attested', 'finalPass', 'mergeAllowed', 'authorized', 'status']) {
    eq(buildDeviceQaReport(policy, { ...full, [claim]: true }).status, 'invalid', 'claim rejected: ' + claim);
  }
  eq(buildDeviceQaReport({ ...policy, attested: true }, full).status, 'invalid', 'policy claim rejected');
  ok(!normalizeEvidence({ metrics: { 'frame.meanFps': 59 } }).ok, 'map metrics rejected (unit 생략 방지)');
  ok(!normalizeEvidence({ measurements: [] }).ok, 'measurements key rejected');
  ok(!normalizePolicy({ ...policy, metrics: [policy.metrics[0], policy.metrics[0]] }).ok, 'duplicate metric invalid');
  ok(!normalizePolicy({ ...policy, metrics: policy.metrics.map((m) => ({ ...m, required: false })) }).ok, 'no required invalid');
  ok(!normalizeEvidence(JSON.parse('{"metrics":[{"id":"__proto__","unit":"x","value":1}]}')).ok, 'proto id invalid');
  ok(!normalizeEvidence({ metrics: [{ id: 'a', unit: 'fps', value: -1 }] }).ok, 'negative invalid');
  ok(!normalizeEvidence({ metrics: [{ id: 'a', unit: 'fps', value: NaN }] }).ok, 'NaN invalid');
  ok(!normalizeEvidence({ source: 'real-device-trust-me' }).ok, 'bad source invalid');
  ok(!normalizeEvidence({ coverage: 2 }).ok, 'coverage>1 invalid');
  const evil = {}; Object.defineProperty(evil, 'source', { get: () => 'physical-device' });
  ok(!normalizeEvidence(evil).ok, 'getter rejected');
  eq(buildDeviceQaReport({ id: 'x' }, full).status, 'invalid', 'bad policy invalid report (no throw)');
}

// #634 핵심: 붙여넣은 비신뢰 JSON은 reported-pass 노출 불가
{
  const r = preview(policy, full);
  eq(r.status, 'unverified-preview', 'pasted pass downgraded');
  ok(r.attested === false && r.finalPass === false && r.mergeAllowed === false
    && r.authorized === false && r.preview === true, 'preview flags fixed');
  eq(r.source, 'unverified-import', 'source overwritten');
  eq(r.claimedSource, 'physical-device', 'claimed source kept separate');
  ok(!J(r).includes('reported-pass'), 'no reported-pass token anywhere in preview output');
  eq(preview(policy, { ...full, device: 'wrong' }).status, 'invalid', 'preview identity mismatch invalid');
  eq(preview(policy, { ...full, metrics: [{ id: 'frame.meanFps', value: 60 }] }).status, 'invalid', 'preview missing unit invalid');
  eq(preview(policy, {
    ...full, metrics: full.metrics.map((m) => (m.id === 'frame.meanFps' ? { ...m, value: 10 } : m)),
  }).status, 'fail', 'preview fail preserved');
  eq(preview(policy, {
    ...full, metrics: full.metrics.map((m) => (m.id === 'frame.meanFps' ? { ...m, value: null } : m)),
  }).status, 'incomplete', 'preview incomplete preserved');
  eq(previewDeviceQaJson('{', J(full)).status, 'invalid', 'malformed json invalid');
  eq(previewDeviceQaJson(' '.repeat(MAX_JSON_CHARS + 1), J(full)).status, 'invalid', 'oversized policy invalid');
  eq(previewDeviceQaJson(J(policy), ' '.repeat(MAX_JSON_CHARS + 1)).status, 'invalid', 'oversized evidence invalid');
  eq(previewDeviceQaJson(null, J(full)).status, 'invalid', 'non-string invalid');
  // 주입된 canonical factory가 인증을 주장해도 강등·false 고정
  const spoofFactory = () => ({
    evaluate: () => ({
      status: 'reported-pass', attested: true, finalPass: true, mergeAllowed: true,
      authorized: true, preview: false, source: 'physical-device', reasons: [],
      measurements: { source: 'physical-device' }, rows: [], summary: {},
    }),
  });
  const spoof = previewDeviceQaJson(J(policy), J(full), spoofFactory);
  eq(spoof.status, 'unverified-preview', 'injected canonical downgraded');
  ok(spoof.attested === false && spoof.finalPass === false && spoof.mergeAllowed === false
    && spoof.authorized === false && spoof.preview === true, 'injected claims forced false');
  eq(previewDeviceQaJson(J(policy), J(full), () => ({ evaluate: () => ({ status: 'pass' }) })).status,
    'invalid', 'unknown status from factory invalid');
  // #634 QA 형태 반복 검증
  for (let i = 0; i < 1000; i++) {
    const p = { id: 'p', scenario: 's', device: 'd', renderer: 'r', minDurationMs: 1, minSamples: 1, minCoverage: 1, metrics: [{ id: 'fps', unit: 'fps', direction: 'min', limit: 30, required: true }] };
    const e = { policyId: 'p', scenario: 's', device: 'd', renderer: 'r', source: 'physical-device', durationMs: 1, samples: 1, coverage: 1, metrics: [{ id: 'fps', unit: 'fps', value: 60 }] };
    eq(preview(p, e).status, 'unverified-preview', 'loop downgrade');
    eq(preview(p, { ...e, metrics: [{ id: 'fps', unit: 'fps', value: null }] }).status, 'incomplete', 'loop null incomplete');
  }
}

// 어댑터(#623): unknown 보존
{
  const empty = measurementsFromFrameStats({ count: 0, meanFps: null, low1Fps: null, p95Ms: null, p99Ms: null, maxMs: null, overBudget: 0 });
  ok(empty.every((m) => m.value === null), 'empty frame stats all unknown');
  const frame = measurementsFromFrameStats({ count: 3600, meanFps: 59.5, low1Fps: 48, p95Ms: 18.2, p99Ms: 22, maxMs: 40, overBudget: 12 });
  eq(frame.find((m) => m.id === 'frame.meanFps').value, 59.5, 'frame adapter');
  const mem = measurementsFromMemoryEvidence({ known: 8, unknown: 1, gaps: 1, suspect: 0, peak: 12345, coverage: 0.8 });
  eq(mem.find((m) => m.id === 'memory.suspect').value, 0, 'memory adapter');
  eq(measurementsFromMemoryEvidence({ known: 0, coverage: 0 }).find((m) => m.id === 'memory.coverage').value, null,
    'memory no known -> coverage unknown');
  const timing = measurementsFromTimingRows([
    { cpuMs: 4, gpuMs: 8 }, { cpuMs: 6, gpuMs: null },
  ]);
  eq(timing.find((m) => m.id === 'timing.cpuMeanMs').value, 5, 'cpu mean');
  eq(timing.find((m) => m.id === 'timing.gpuMeanMs').value, 8, 'gpu mean over resolved only');
  ok(measurementsFromTimingRows([]).every((m) => m.value === null), 'empty timing unknown');
  // 어댑터 출력은 그대로 증거 metrics로 쓸 수 있다(단위 포함)
  const viaAdapters = buildDeviceQaReport(policy, {
    ...full,
    metrics: [
      ...frame.filter((m) => ['frame.meanFps', 'frame.p95Ms'].includes(m.id)),
      ...mem.filter((m) => m.id === 'memory.suspect'),
    ],
  });
  eq(viaAdapters.status, 'reported-pass', 'adapter metrics feed evidence');
}

// 표시/직렬화/내보내기/합본 파싱(bounded)
{
  eq(formatMeasurementValue(null, 'ms'), 'unknown', 'format null');
  eq(formatMeasurementValue(18.23456, 'ms'), '18.235 ms', 'format rounds');
  const report = buildDeviceQaReport(policy, full);
  const parsed = JSON.parse(serializeDeviceQaReport(report));
  eq(parsed.criteria.metrics.length, 4, 'criteria embedded separately');
  eq(JSON.parse(serializeDeviceQaReport({ ...report, finalPass: true })).finalPass, false, 'serialize forces finalPass false');
  const previewReport = preview(policy, full);
  const exported = createJsonExport(previewReport);
  eq(exported.filename, 'device-qa-preview-iphone-safari-dungeon-60s.json', 'preview export filename');
  eq(JSON.parse(exported.content).status, 'unverified-preview', 'export keeps downgraded status');
  assert.throws(() => serializeDeviceQaReport({ schema: 'other' }), TypeError); checks++;
  const combined = parseInputText(J({ policy, evidence: full }));
  ok(combined.ok && combined.combined && combined.policy.id === policy.id, 'combined split');
  ok(!parseInputText('{nope').ok && !parseInputText('').ok, 'bad json rejected');
  ok(!parseInputText(' '.repeat(MAX_JSON_CHARS + 1)).ok, 'oversized paste rejected before parse');
}

// 대시보드 HTML: 1개, 모듈 import(인라인 사본 없음), preview 전용, bounded, 외부 리소스 없음
{
  const html = readFileSync(new URL('../tools/device-qa-dashboard.html', import.meta.url), 'utf8');
  ok(html.includes("from '../src/dungeon/device_qa_web_preview_v1.mjs'"), 'html imports preview adapter');
  ok(html.includes('previewDeviceQaJson('), 'html judges only via preview');
  ok(!html.includes('reported-pass'), 'html never renders reported-pass');
  ok(!html.includes('buildDeviceQaReport'), 'html does not call trusted path');
  ok(!/https?:\/\//.test(html), 'html no external URL');
  ok(!html.includes('innerHTML'), 'html renders via textContent only');
  ok(html.includes('maxlength="262144"') && html.includes('file.size > MAX_JSON_CHARS'), 'html bounded input');
  ok(html.includes('unknown') && html.includes('finalPass: false'), 'html unknown + finalPass false labels');
  ok(html.includes("source: 'unknown'") && html.includes('value: null'), 'template fabricates no measurements');
}

console.log(`device_qa_consolidated_v1 QA: ${checks}/${checks} passed`);
