// test_device_qa_consolidated_v1.mjs — 실행: node medieval-guild/qa/test_device_qa_consolidated_v1.mjs
// #638 DOT HOLD 4건 검증: ①#635 export mapper e2e ②timing disjoint/unresolved·cap·단위
// ③#611 정본 단일 판정 ④깊이/노드 상한·입력 변경 폐기·정직한 UI 문구.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MODULE_ID, BLOCK_META, MAX_JSON_CHARS, MAX_TIMING_ROWS, UNKNOWN_DISPLAY,
  normalizePolicy, normalizeEvidence, buildDeviceQaReport, mapDevQaReport,
  formatMeasurementValue, measurementsFromFrameStats, measurementsFromMemoryEvidence,
  measurementsFromTimingRows, serializeDeviceQaReport, createJsonExport, parseInputText,
} from '../src/dungeon/device_qa_report_v1.mjs';
import { previewDeviceQaJson, previewDeviceQaText, toUiDto, STATUS_LABEL, ROW_LABEL }
  from '../src/dungeon/device_qa_web_preview_v1.mjs';
import { normalizeAutoplay, mergeAutoplayWithCapture, previewAutoplayText,
  captureIdentityFromProvenance, AUTOPLAY_SCHEMA } from '../src/dungeon/device_qa_autoplay_v1.mjs';
import { createDeviceQaPolicy as createCanonicalPolicy }
  from '../src/dungeon/astra_device_qa_policy_v1.mjs';

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.equal(a, b, msg); checks++; };
const J = (x) => JSON.stringify(x);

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
const preview = (p, e) => previewDeviceQaJson(J(p), J(e));

// 계약 상수 / 정본 의존
eq(MODULE_ID, 'device_qa_report_v1', 'module id');
ok(Object.isFrozen(BLOCK_META) && BLOCK_META.deps.includes('astra_device_qa_policy_v1'), 'deps canonical #611');
eq(MAX_JSON_CHARS, 262144, 'bound matches #634');
eq(MAX_TIMING_ROWS, 4096, 'timing row cap separate from metric cap 64');

// ③ 단일 판정: build status == 정본 evaluate status (행렬)
{
  const variants = [
    full,
    { ...full, source: 'synthetic' },
    { ...full, device: 'android' },
    { ...full, device: null },
    { ...full, durationMs: null },
    { ...full, durationMs: 1000 },
    { ...full, metrics: [] },
    { ...full, metrics: full.metrics.map((m) => (m.id === 'frame.p95Ms' ? { ...m, value: 25 } : m)) },
    { ...full, metrics: full.metrics.map((m) => (m.id === 'frame.meanFps' ? { ...m, value: null } : m)) },
    { ...full, metrics: [...full.metrics, { id: 'mystery', unit: 'x', value: 1 }] },
    { ...full, metrics: full.metrics.map((m) => (m.id === 'frame.p95Ms' ? { ...m, unit: 'fps' } : m)) },
  ];
  for (const [i, e] of variants.entries()) {
    const canonical = createCanonicalPolicy(policy).evaluate(e);
    eq(buildDeviceQaReport(policy, e).status, canonical.status, 'single verdict #' + i);
  }
  const r = buildDeviceQaReport(policy, full);
  eq(r.status, 'reported-pass', 'trusted reported-pass');
  ok(r.attested === false && r.finalPass === false && r.mergeAllowed === false
    && r.authorized === false && r.preview === false, 'never attested/final');
  eq(r.canonical, 'astra_device_qa_policy_v1', 'canonical named');
  eq(r.rows.find((x) => x.id === 'timing.gpuMeanMs').display, UNKNOWN_DISPLAY, 'optional unknown shown');
  eq(r.rows.find((x) => x.id === 'frame.meanFps').status, 'met', 'row DTO met (not pass)');
  ok(Object.isFrozen(r) && Object.isFrozen(r.rows), 'report frozen');
  // 정본 계약: 누락(null)은 로컬 incomplete로 바꾸지 않고 invalid
  eq(buildDeviceQaReport(policy, { ...full, durationMs: null }).status, 'invalid', 'canonical null invalid');
  ok(buildDeviceQaReport(policy, { ...full, durationMs: null }).reasons.includes('duration-unknown'), 'diagnostic reason kept');
  eq(buildDeviceQaReport({ id: 'x' }, full).status, 'invalid', 'bad policy invalid (no throw)');
}

// 경계 검증: 증거 limit/인증 주장/맵/중복/위험 id/getter 거부
{
  eq(buildDeviceQaReport(policy, { ...full, metrics: [{ id: 'frame.p95Ms', unit: 'ms', value: 99, limit: 999 }] }).status,
    'invalid', 'evidence limit rejected');
  for (const claim of ['attested', 'finalPass', 'mergeAllowed', 'authorized', 'status']) {
    eq(buildDeviceQaReport(policy, { ...full, [claim]: true }).status, 'invalid', 'claim rejected: ' + claim);
  }
  ok(!normalizeEvidence({ metrics: { 'frame.meanFps': 59 } }).ok, 'map metrics rejected');
  ok(!normalizePolicy({ ...policy, metrics: [policy.metrics[0], policy.metrics[0]] }).ok, 'duplicate invalid');
  ok(!normalizeEvidence(JSON.parse('{"metrics":[{"id":"__proto__","unit":"x","value":1}]}')).ok, 'proto id invalid');
  const evil = {}; Object.defineProperty(evil, 'source', { get: () => 'physical-device' });
  ok(!normalizeEvidence(evil).ok, 'getter rejected');
}

// preview 강등 + 정직한 문구 (④)
{
  const r = preview(policy, full);
  eq(r.status, 'unverified-preview', 'pasted pass downgraded');
  eq(r.statusLabel, '미검증 기준 충족 (통과·승인 아님)', 'honest status label');
  eq(r.rows.find((x) => x.id === 'frame.meanFps').statusLabel, '미검증 기준 충족', 'honest row label');
  ok(!J(r).includes('reported-pass'), 'no reported-pass token in preview');
  ok(r.attested === false && r.finalPass === false && r.preview === true, 'preview flags');
  eq(r.claimedSource, 'physical-device', 'claimed source separate');
  const dto = toUiDto(r);
  ok(dto.summaryText.includes('기준 충족(미검증)'), 'summary honest wording');
  ok(!/(^|\s)pass\s/.test(dto.summaryText), 'summary no bare pass');
  eq(STATUS_LABEL['unverified-preview'], '미검증 기준 충족 (통과·승인 아님)', 'label const');
  eq(ROW_LABEL.met, '미검증 기준 충족', 'row label const');
  eq(preview(policy, { ...full, metrics: full.metrics.map((m) => (m.id === 'frame.p95Ms' ? { ...m, value: 99 } : m)) }).status,
    'fail', 'preview fail preserved');
  eq(previewDeviceQaJson('{', J(full)).status, 'invalid', 'malformed invalid');
  eq(previewDeviceQaJson(' '.repeat(MAX_JSON_CHARS + 1), J(full)).status, 'invalid', 'oversized invalid');
  eq(previewDeviceQaJson(null, J(full)).status, 'invalid', 'non-string invalid');
}

// ① #635 실제 export fixture (device_qa_hook_v1 buildReport 모양) e2e
function devqaReport(patch = {}) {
  const base = {
    schema: 'darksalt.devqa.report.v1',
    generatedAt: '2026-12-24T00:00:00.000Z',
    hook: { id: 'darksalt_device_qa_hook_v1', version: '1.3.0', modules: { policy: 'astra_device_qa_policy_v1' } },
    hostReported: true, attested: false,
    session: { epoch: 1, sessionSeq: 1, durationMs: 20000, samples: 1200, coverage: 0.95,
      sessionSamples: 1200, droppedFromRing: 0 },
    device: { source: 'physical-device', basis: 'host-reported', attested: false,
      deviceClass: 'iphone', renderer: 'Apple GPU', rendererId: 'apple-gpu' },
    policy: { id: 'darksalt-devqa-policy-v1', scenario: 'darksalt-play', device: 'iphone',
      renderer: 'apple-gpu', minDurationMs: 15000, minSamples: 240, minCoverage: 0.8,
      trustedSource: 'hook-source-frozen-manifest', attested: false,
      metrics: [
        { id: 'meanFps', unit: 'fps', direction: 'min', limit: 30, required: true },
        { id: 'p95FrameMs', unit: 'ms', direction: 'max', limit: 50, required: true },
        { id: 'p99FrameMs', unit: 'ms', direction: 'max', limit: 100, required: false },
        { id: 'overBudgetRatio', unit: 'ratio', direction: 'max', limit: 0.1, required: false },
        { id: 'gpuMeanMs', unit: 'ms', direction: 'max', limit: 33.4, required: false },
        { id: 'memorySuspectBlocks', unit: 'count', direction: 'max', limit: 0, required: false },
      ] },
    render: { scenario: 'darksalt-dungeon', activeRender: true, activeRenderFrames: 1200,
      runId: 'darksalt-run-e1-s1', build: 'v90' },
    buildMeta: { value: 'v90', basis: 'host-reported', exact: false },
    classification: { status: 'reported-pass', reason: null, reasons: [], attested: false },
    metrics: [
      { id: 'meanFps', unit: 'fps', direction: 'min', limit: 30, required: true, value: 59.5, pass: true },
      { id: 'p95FrameMs', unit: 'ms', direction: 'max', limit: 50, required: true, value: 18.2, pass: true },
      { id: 'p99FrameMs', unit: 'ms', direction: 'max', limit: 100, required: false, value: 22, pass: true },
      { id: 'overBudgetRatio', unit: 'ratio', direction: 'max', limit: 0.1, required: false, value: 0.01, pass: true },
      { id: 'gpuMeanMs', unit: 'ms', direction: 'max', limit: 33.4, required: false, value: 8, pass: true },
      { id: 'memorySuspectBlocks', unit: 'count', direction: 'max', limit: 0, required: false, value: null, pass: null },
    ],
    gpuTiming: { supported: true, resolved: 100, disjointResults: 0, meanMs: 8 },
    memory: { supported: false, unit: 'bytes', leakFreeCertified: false },
    gaps: { gpuDisjoint: 0 }, notes: ['host-reported'],
  };
  return { ...base, ...patch };
}
{
  const report = devqaReport();
  // parseInputText(JSON.stringify(report)) 그대로 불러와진다 (evidence=null/claim:attested 없음)
  const parsed = parseInputText(J(report));
  ok(parsed.ok && parsed.combined && parsed.kind === 'darksalt.devqa.report.v1', 'devqa parse ok');
  ok(parsed.policy && parsed.evidence, 'policy+evidence separated, not null');
  eq(parsed.evidence.metrics.length, 6, 'evidence metrics mapped');
  ok(parsed.evidence.metrics.every((m) => !('limit' in m) && !('pass' in m) && !('attested' in m)),
    'criteria/claims stripped from evidence');
  eq(parsed.provenance.claimedClassification.claimedStatus, 'reported-pass', 'claimed classification in provenance');
  eq(parsed.provenance.build.value, 'v90', 'build provenance');
  eq(parsed.provenance.render.runId, 'darksalt-run-e1-s1', 'runId provenance');
  // e2e: preview는 미검증 기준 충족으로 강등, provenance 보존·export 포함
  const r = previewDeviceQaText(J(report));
  eq(r.status, 'unverified-preview', 'devqa e2e downgraded');
  eq(r.statusLabel, '미검증 기준 충족 (통과·승인 아님)', 'devqa e2e label');
  eq(r.provenance.claimedClassification.claimedStatus, 'reported-pass', 'provenance preserved in preview');
  ok(!J(r).includes('"status":"reported-pass"'), 'claimed status not verdict');
  const exported = JSON.parse(createJsonExport(r).content);
  eq(exported.status, 'unverified-preview', 'export downgraded');
  eq(exported.provenance.build.value, 'v90', 'export provenance preserved');
  eq(exported.attested, false, 'export attested false');
  // 주장된 분류가 reported-pass여도 실제 값이 미달이면 fail (주장 불신)
  const lying = devqaReport();
  lying.metrics = lying.metrics.map((m) => (m.id === 'meanFps' ? { ...m, value: 10, pass: true } : m));
  eq(previewDeviceQaText(J(lying)).status, 'fail', 'claimed pass ignored, canonical fail');
  // 필수 null → incomplete, source unknown → incomplete
  const missing = devqaReport();
  missing.metrics = missing.metrics.map((m) => (m.id === 'p95FrameMs' ? { ...m, value: null, pass: null } : m));
  eq(previewDeviceQaText(J(missing)).status, 'incomplete', 'devqa missing incomplete');
  const unknownSrc = devqaReport();
  unknownSrc.device = { ...unknownSrc.device, source: 'unknown' };
  eq(previewDeviceQaText(J(unknownSrc)).status, 'incomplete', 'devqa unknown source incomplete');
  // 엄격 schema: attested 주장 / limit 변조 / metric 누락·추가 / 단위 변조 거부
  eq(parseInputText(J(devqaReport({ attested: true }))).ok, false, 'attested:true rejected');
  const tampered = devqaReport();
  tampered.policy = { ...tampered.policy, metrics: tampered.policy.metrics.map(
    (m) => (m.id === 'meanFps' ? { ...m, limit: 1 } : m)) };
  eq(parseInputText(J(tampered)).ok, false, 'tampered policy limit rejected');
  const tampered2 = devqaReport();
  tampered2.metrics = tampered2.metrics.map((m) => (m.id === 'meanFps' ? { ...m, limit: 1 } : m));
  eq(parseInputText(J(tampered2)).ok, false, 'tampered metric limit rejected');
  const dropped = devqaReport(); dropped.metrics = dropped.metrics.slice(0, 5);
  eq(parseInputText(J(dropped)).ok, false, 'missing metric rejected');
  const wrongUnit = devqaReport();
  wrongUnit.metrics = wrongUnit.metrics.map((m) => (m.id === 'meanFps' ? { ...m, unit: 'ms' } : m));
  eq(parseInputText(J(wrongUnit)).ok, false, 'wrong unit rejected');
  eq(mapDevQaReport(null).ok, false, 'mapper null no throw');
  eq(mapDevQaReport({ schema: 'other' }).ok, false, 'mapper schema no throw');
}

// ② timing disjoint/unresolved 분리·cap 분리·memory 단위
{
  const t = measurementsFromTimingRows([
    { cpuMs: 4, gpuMs: 8 },                    // resolved
    { cpuMs: 6, gpuMs: 100, disjoint: true }, // disjoint 숫자: 평균 배제
    { cpuMs: 5, gpuMs: null },                 // unresolved
    { cpuMs: 5, gpuMs: null, disjoint: true },// disjoint
    { cpuMs: 5, gpuMs: 12, disjoint: false },  // resolved
  ]);
  const get = (id) => t.find((m) => m.id === id).value;
  eq(get('timing.gpuMeanMs'), 10, 'gpu mean excludes disjoint numeric');
  eq(get('timing.gpuMaxMs'), 12, 'gpu max excludes disjoint numeric');
  eq(get('timing.disjoint'), 2, 'disjoint counted separately');
  eq(get('timing.unresolved'), 1, 'unresolved counted separately');
  eq(get('timing.resolved'), 2, 'resolved counted');
  eq(get('timing.samples'), 5, 'samples');
  ok(measurementsFromTimingRows([]).every((m) => m.value === null), 'empty timing unknown');
  // 64 metric cap과 분리: 65행·4096행 허용, 4097행 거부
  eq(measurementsFromTimingRows(Array.from({ length: 65 }, () => ({ cpuMs: 1, gpuMs: 2 })))
    .find((m) => m.id === 'timing.samples').value, 65, 'timing rows >64 allowed');
  eq(measurementsFromTimingRows(Array.from({ length: MAX_TIMING_ROWS }, () => ({ cpuMs: 1, gpuMs: null })))
    .find((m) => m.id === 'timing.unresolved').value, MAX_TIMING_ROWS, 'timing rows at cap');
  assert.throws(() => measurementsFromTimingRows(
    Array.from({ length: MAX_TIMING_ROWS + 1 }, () => ({ cpuMs: 1, gpuMs: 2 }))), Error); checks++;
  assert.throws(() => measurementsFromTimingRows([{ cpuMs: 1, gpuMs: 2, disjoint: 'yes' }]), TypeError); checks++;
  // memory.peak 실제 단위
  eq(measurementsFromMemoryEvidence({ known: 8, peak: 12345, unit: 'bytes' })
    .find((m) => m.id === 'memory.peak').unit, 'bytes', 'peak bytes when declared');
  eq(measurementsFromMemoryEvidence({ known: 8, peakBytes: 999 })
    .find((m) => m.id === 'memory.peak').unit, 'bytes', 'peakBytes is bytes');
  eq(measurementsFromMemoryEvidence({ known: 8, peakBytes: 999 })
    .find((m) => m.id === 'memory.peak').value, 999, 'peakBytes value');
  const unknownPeak = measurementsFromMemoryEvidence({ known: 8, peak: 12345 })
    .find((m) => m.id === 'memory.peak');
  eq(unknownPeak.unit, 'unknown', 'peak unit unknown when undeclared (not fabricated bytes)');
  eq(unknownPeak.value, 12345, 'peak value preserved');
  eq(measurementsFromMemoryEvidence({ known: 0, coverage: 0 })
    .find((m) => m.id === 'memory.coverage').value, null, 'memory no known coverage unknown');
  const frame = measurementsFromFrameStats({ count: 3600, meanFps: 59.5, low1Fps: 48, p95Ms: 18.2, p99Ms: 22, maxMs: 40, overBudget: 12 });
  eq(frame.find((m) => m.id === 'frame.meanFps').value, 59.5, 'frame adapter');
}

// ④ 깊이/노드 상한 + try/catch (RangeError 방지)
{
  const deep = '['.repeat(10000) + ']'.repeat(10000);
  const r1 = parseInputText(deep);
  ok(!r1.ok && r1.errors.includes('too-deep'), '10000 nested array rejected, no RangeError');
  eq(previewDeviceQaText(deep).status, 'invalid', 'preview deep invalid');
  eq(previewDeviceQaJson(deep, J(full)).status, 'invalid', 'preview deep policy invalid');
  let nested = { a: 1 }; for (let i = 0; i < 10000; i++) nested = { a: nested };
  eq(buildDeviceQaReport(policy, nested).status, 'invalid', 'programmatic deep evidence invalid');
  eq(mapDevQaReport(nested).ok, false, 'mapper deep no throw');
  const manyNodes = '[' + '0,'.repeat(20000) + '0]';
  const r2 = parseInputText(manyNodes);
  ok(!r2.ok && r2.errors.includes('too-many-nodes'), 'node cap enforced');
  const cyclic = {}; cyclic.self = cyclic;
  eq(buildDeviceQaReport(cyclic, full).status, 'invalid', 'cycle invalid no hang');
  // 문자열 안 괄호는 깊이로 세지 않는다
  ok(parseInputText(J({ note: '[[[[[[[[[[', policy, evidence: full })).ok, 'brackets in string ok');
  ok(!parseInputText('{nope').ok && !parseInputText('').ok, 'bad json rejected');
  const combined = parseInputText(J({ policy, evidence: full }));
  ok(combined.ok && combined.combined && combined.policy.id === policy.id, 'combined split');
  eq(previewDeviceQaText(J({ policy, evidence: full })).status, 'unverified-preview', 'combined preview');
}

// 표시/직렬화
{
  eq(formatMeasurementValue(null, 'ms'), 'unknown', 'format null');
  eq(formatMeasurementValue(18.23456, 'ms'), '18.235 ms', 'format rounds');
  const report = buildDeviceQaReport(policy, full);
  eq(JSON.parse(serializeDeviceQaReport({ ...report, finalPass: true })).finalPass, false,
    'serialize forces finalPass false');
  assert.throws(() => serializeDeviceQaReport({ schema: 'other' }), TypeError); checks++;
}

// 대시보드 HTML: preview 전용·입력 변경 폐기·green 없음·정직 문구·bounded
{
  const html = readFileSync(new URL('../tools/device-qa-dashboard.html', import.meta.url), 'utf8');
  ok(html.includes("from '../src/dungeon/device_qa_web_preview_v1.mjs'"), 'html imports preview');
  ok(html.includes('previewDeviceQaJson('), 'html judges only via preview');
  ok(!html.includes('reported-pass'), 'html never renders reported-pass');
  ok(!html.includes('buildDeviceQaReport'), 'html does not call trusted path');
  ok(!/https?:\/\//.test(html), 'html no external URL');
  ok(!html.includes('innerHTML'), 'html textContent only');
  ok(html.includes('maxlength="262144"') && html.includes('file.size > MAX_JSON_CHARS * 4'), 'html bounded');
  ok(html.includes("addEventListener('input'") && html.includes('invalidateResult'),
    'input change invalidates previous result/export');
  ok(html.includes("$('export').disabled = true") && html.includes('lastReport = null'),
    'export disabled + report discarded on input change');
  ok(html.includes('미검증 기준 충족'), 'html honest wording');
  ok(!html.includes('--ok') && !html.includes('.pass{'), 'html no green pass styling');
  ok(html.includes('darksalt.devqa.report.v1'), 'html mentions #635 export paste');
  ok(html.includes('provenance'), 'html shows provenance');
  ok(html.includes("source: 'unknown'") && html.includes('value: null'), 'template fabricates no measurements');
}

// --- 자동플레이 step + raw capture 병합 표시 (DOT 7997490773) ---
{
  const run = { schema: AUTOPLAY_SCHEMA, runId: 'run-1', attemptId: 'a1',
    buildId: 'build-1', deviceId: 'dev-1', scenarioId: 'act1',
    steps: [
      { id: 'enter', index: 0, outcome: 'pass', receiptId: 'r0' },
      { id: 'combat', index: 1, outcome: 'pass', receiptId: 'r1' },
      { id: 'loot', index: 2, outcome: 'unknown' },
    ] };
  const cap = { runId: 'run-1', buildId: 'build-1', buildExact: true,
    deviceId: 'dev-1', scenarioId: 'act1', attemptId: 'a1' };
  const linked = mergeAutoplayWithCapture(run, cap);
  eq(linked.link, 'linked-unverified', 'id match links unverified only');
  ok(linked.attested === false && linked.finalPass === false
    && linked.mergeAllowed === false, 'autoplay never attests');
  eq(linked.summary.pass, 2, 'receipt pass counted as unverified complete');
  eq(linked.rows[0].outcomeLabel.includes('통과·승인 아님'), true, 'honest step label');
  eq(mergeAutoplayWithCapture(run, { ...cap, runId: 'run-2' }).link,
    'identity-mismatch', 'run mismatch blocks merge');
  eq(mergeAutoplayWithCapture(run, { ...cap, buildExact: false }).link,
    'unlinked', 'non-exact build not linked');
  eq(mergeAutoplayWithCapture(run, null).link, 'no-capture', 'no capture unknown');
  const noReceipt = normalizeAutoplay({ ...run, steps: [
    { id: 'enter', index: 0, outcome: 'pass' }] });
  eq(noReceipt.rows[0].outcome, 'unknown', 'pass without receipt downgraded');
  const gap = normalizeAutoplay({ ...run, steps: [
    { id: 'loot', index: 2, outcome: 'pass', receiptId: 'r2' }] });
  eq(gap.rows[0].outcome, 'blocked', 'index gap blocks later pass');
  eq(gap.summary.gaps, 2, 'gap counted');
  const conflict = normalizeAutoplay({ ...run, steps: [
    { id: 'enter', index: 0, outcome: 'pass', receiptId: 'r0' },
    { id: 'enter', index: 0, outcome: 'fail', receiptId: 'r0b' }] });
  ok(conflict.rows.every((r) => r.outcome === 'blocked'), 'conflicting duplicate blocked');
  const late = normalizeAutoplay({ ...run, steps: [
    { id: 'enter', index: 0, outcome: 'fail', receiptId: 'r0' },
    { id: 'combat', index: 1, outcome: 'pass', receiptId: 'r1' }] });
  eq(late.rows[1].late, true, 'late pass after terminal isolated');
  eq(late.summary.pass, 0, 'late pass not counted');
  eq(normalizeAutoplay({ ...run, attested: true }).link, 'invalid', 'attested claim rejected');
  eq(normalizeAutoplay({ ...run, steps: Array.from({ length: 129 },
    (_, i) => ({ id: 's' + i, index: i % 128, outcome: 'unknown' })) }).link,
    'invalid', 'step cap enforced, no truncation');
  eq(previewAutoplayText('').link, 'absent', 'empty autoplay absent unknown');
  eq(previewAutoplayText('{bad').link, 'invalid', 'bad json invalid');
  eq(previewAutoplayText(JSON.stringify(run), cap).link, 'linked-unverified',
    'text preview merges');
  const provCap = captureIdentityFromProvenance(
    { render: { runId: 'run-1' }, build: { value: 'build-1', exact: false } });
  eq(mergeAutoplayWithCapture(run, provCap).link, 'unlinked',
    'provenance non-exact build stays unlinked');
  const html = readFileSync(new URL('../tools/device-qa-dashboard.html', import.meta.url), 'utf8');
  ok(html.includes('device_qa_autoplay_v1.mjs') && html.includes('previewAutoplayText('),
    'html renders autoplay via DTO');
  ok(html.includes("'policy', 'evidence', 'autoplay'"),
    'autoplay input change invalidates result');
}

// 최종 대조 반례 회귀
{
  const prov = previewDeviceQaJson(J(policy), J(full),
    { provenance: { attested: true, finalPass: true, status: 'reported-pass' } });
  ok(prov.provenance.attested === false && prov.provenance.finalPass === false
    && prov.provenance.status === 'claimed-reported-pass', 'provenance claim stripped');
  const dto = toUiDto({ status: 'reported-pass', rows: [{ status: 'pass' }], summary: {} });
  eq(dto.status, 'unverified-preview', 'toUiDto downgrades bare reported-pass');
  eq(dto.rows[0].status, 'unknown', 'toUiDto unknown row status');
  const ser = serializeDeviceQaReport(buildDeviceQaReport(policy, full));
  ok(!ser.includes('"status": "reported-pass"'), 'serialize never reported-pass');
  const mk = (steps, extra={}) => ({ schema: AUTOPLAY_SCHEMA, runId:'r1', buildId:'b1', steps, ...extra });
  const cap = { runId:'r1', buildId:'b1', buildExact:true, deviceId:null, scenarioId:null };
  eq(mergeAutoplayWithCapture(mk([]), cap).link, 'unlinked', 'empty steps unlinked');
  eq(mergeAutoplayWithCapture(mk([{id:'a',index:0,outcome:'pass',receiptId:'x'}],{deviceId:'other'}), cap).link,
    'unlinked', 'unverifiable device claim unlinked');
  const dup = normalizeAutoplay(mk([
    {id:'a',index:0,outcome:'pass',receiptId:'x'},
    {id:'b',index:0,outcome:'pass',receiptId:'x'}]));
  eq(dup.summary.pass, 0, 'duplicate index/receipt no pass');
  const unk = normalizeAutoplay(mk([
    {id:'a',index:0,outcome:'pass'},
    {id:'b',index:1,outcome:'pass',receiptId:'y'}]));
  eq(unk.summary.pass, 0, 'required unknown blocks later pass');
  const html2 = readFileSync(new URL('../tools/device-qa-dashboard.html', import.meta.url), 'utf8');
  ok(html2.includes('min-height:44px') && html2.includes('durationMs: null'), '44px + template null');
  ok(html2.includes("for (const id of ['policy', 'evidence']) {"), 'split excludes autoplay');
}
console.log(`device_qa_consolidated_v1 QA: ${checks}/${checks} passed`);
