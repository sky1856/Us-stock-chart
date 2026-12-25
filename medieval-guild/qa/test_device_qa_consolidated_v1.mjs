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
  negativeEvidenceFromProvenance, isExactBuildSha, DEVQA_COMBINED_SCHEMA,
} from '../src/dungeon/device_qa_report_v1.mjs';
import { previewDeviceQaJson, previewDeviceQaText, parseDeviceQaImportText,
  validateEmbeddedAutoplayReport, createProvenanceBinding, resolveProvenanceBinding,
  toUiDto, STATUS_LABEL, ROW_LABEL }
  from '../src/dungeon/device_qa_web_preview_v1.mjs';
import { normalizeAutoplay, mergeAutoplayWithCapture, previewAutoplayText,
  captureIdentityFromProvenance, AUTOPLAY_SCHEMA } from '../src/dungeon/device_qa_autoplay_v1.mjs';
const SHA = '0123456789abcdef0123456789abcdef01234567'; // 실제 40 lowercase hex
const SHA2 = '89abcdef0123456789abcdef0123456789abcdef';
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
  eq(parsed.provenance.claimedClassification.claimedStatus, 'claimed-reported-pass', 'claimed classification in provenance');
  eq(parsed.provenance.build.value, 'v90', 'build provenance');
  eq(parsed.provenance.render.runId, 'darksalt-run-e1-s1', 'runId provenance');
  // e2e: preview는 미검증 기준 충족으로 강등, provenance 보존·export 포함
  const r = previewDeviceQaText(J(report));
  eq(r.status, 'unverified-preview', 'devqa e2e downgraded');
  eq(r.statusLabel, '미검증 기준 충족 (통과·승인 아님)', 'devqa e2e label');
  eq(r.provenance.claimedClassification.claimedStatus, 'claimed-reported-pass', 'provenance preserved in preview');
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
  ok(html.includes("import('../src/dungeon/device_qa_web_preview_v1.mjs')"), 'html imports preview');
  ok(html.includes('모듈 로드 실패'), 'html import failure fallback');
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
    buildId: SHA, deviceId: 'dev-1', scenarioId: 'act1',
    steps: [
      { id: 'enter', index: 0, outcome: 'pass', receiptId: 'r0' },
      { id: 'combat', index: 1, outcome: 'pass', receiptId: 'r1' },
      { id: 'loot', index: 2, outcome: 'unknown' },
    ] };
  const cap = { runId: 'run-1', buildId: SHA, buildExact: true,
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
    { render: { runId: 'run-1' }, build: { value: SHA, exact: false } });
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
  const mk = (steps, extra={}) => ({ schema: AUTOPLAY_SCHEMA, runId:'r1', buildId:SHA, steps, ...extra });
  const cap = { runId:'r1', buildId:SHA, buildExact:true, deviceId:null, scenarioId:null };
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
  ok(html2.includes("for (const id of ['policy', 'evidence', 'autoplay']) {"),
    'split recognizes combined in any box incl autoplay');
  ok(html2.includes('parseDeviceQaImportText(') && html2.includes('resolveProvenanceBinding('),
    'html strict import + provenance binding');
  ok(html2.includes('darksalt.devqa.combined.v1') && html2.includes('원본 아님'),
    'html mentions combined wrapper + reimport not-original');
  ok(html2.includes('autoplayFile'), 'html autoplay file input bounded like others');
}

// --- DOT 7998490291 (1) build 연결은 양쪽 실제 40 lowercase hex SHA만 ---
{
  ok(isExactBuildSha(SHA) && !isExactBuildSha('v90') && !isExactBuildSha(SHA.toUpperCase())
    && !isExactBuildSha(SHA.slice(1)) && !isExactBuildSha(SHA + '0'), 'sha shape strict');
  const steps = [{ id: 'enter', index: 0, outcome: 'pass', receiptId: 'r0' }];
  const v90 = { schema: AUTOPLAY_SCHEMA, runId: 'run-1', buildId: 'v90', steps };
  const v90Cap = { runId: 'run-1', buildId: 'v90', buildExact: true };
  const unlinked = mergeAutoplayWithCapture(v90, v90Cap);
  eq(unlinked.link, 'unlinked', "buildId='v90' + exact:true still unlinked");
  ok(unlinked.reasons.includes('build-id-not-exact-sha'), 'v90 unlinked reason');
  eq(mergeAutoplayWithCapture({ ...v90, buildId: SHA },
    { runId: 'run-1', buildId: SHA, buildExact: true }).link,
    'linked-unverified', 'both SHA equal + exact links');
  eq(mergeAutoplayWithCapture({ ...v90, buildId: SHA.toUpperCase() },
    { runId: 'run-1', buildId: SHA.toUpperCase(), buildExact: true }).link,
    'unlinked', 'uppercase SHA not linked');
  eq(mergeAutoplayWithCapture({ ...v90, buildId: SHA },
    { runId: 'run-1', buildId: SHA2, buildExact: true }).link,
    'identity-mismatch', 'different SHA mismatch');
  eq(mergeAutoplayWithCapture({ ...v90, buildId: SHA },
    { runId: 'run-1', buildId: SHA, buildExact: false }).link,
    'unlinked', 'SHA but not exact unlinked');
}

// --- DOT 7998490291 (2) raw 실패/identity 불일치/회복 실패 보수 표시·export ---
{
  const injected = devqaReport();
  injected.device = { ...injected.device, deviceClass: 'desktop' };
  injected.policy = { ...injected.policy, device: 'android' };
  injected.classification = { status: 'fail', reason: 'recovery-timeout',
    reasons: ['recovery-timeout'], attested: false };
  injected.recovery = { timedOut: 1, attempts: 2, recovered: false };
  const parsed = parseInputText(J(injected));
  ok(parsed.ok, 'injected devqa still parses (evidence preserved, not dropped)');
  eq(parsed.evidence.device, 'desktop', 'evidence device is raw deviceClass, not policy claim');
  eq(parsed.provenance.recovery.timedOut, 1, 'recovery original preserved in provenance');
  ok(parsed.provenance.identity.mismatches.includes('deviceClass'), 'identity mismatch recorded');
  const r = previewDeviceQaText(J(injected));
  ok(r.status !== 'unverified-preview', 'injected mock never unverified-preview');
  eq(r.status, 'invalid', 'identity mismatch canonical invalid');
  ok(r.reasons.includes('identity-mismatch:deviceClass'), 'reason identity mismatch');
  ok(r.reasons.includes('raw-classification-fail'), 'reason raw classification fail');
  ok(r.reasons.includes('raw-classification-reason:recovery-timeout'),
    'raw classification reason preserved');
  ok(r.reasons.includes('recovery-failure'), 'reason recovery failure');
  eq(r.negativeEvidence.recovery.timedOut, 1, 'negativeEvidence recovery preserved');
  eq(r.negativeEvidence.rawClassificationStatus, 'fail', 'negativeEvidence raw status');
  const exported = JSON.parse(createJsonExport(r).content);
  ok(exported.status !== 'unverified-preview' && exported.status !== 'reported-pass',
    'export status conservative');
  eq(exported.provenance.recovery.timedOut, 1, 'export recovery preserved');
  eq(exported.negativeEvidence.recoveryFailure, true, 'export negative evidence preserved');
  ok(toUiDto(r).statusLabel.includes('identity'), 'ui label explains conservative downgrade');

  // 각각 단독으로도 강등된다
  const onlyClass = devqaReport({ classification: { status: 'fail', reason: null,
    reasons: ['recovery-timeout'], attested: false } });
  eq(previewDeviceQaText(J(onlyClass)).status, 'fail', 'raw classification fail alone -> fail');
  const onlyRecovery = devqaReport({ recovery: { timedOut: 1 } });
  const rr = previewDeviceQaText(J(onlyRecovery));
  eq(rr.status, 'fail', 'recovery timedOut alone -> fail');
  ok(rr.statusLabel.includes('회복 실패'), 'recovery label honest');
  const onlyIdentity = devqaReport();
  onlyIdentity.device = { ...onlyIdentity.device, deviceClass: 'desktop' };
  onlyIdentity.policy = { ...onlyIdentity.policy, device: 'android' };
  eq(previewDeviceQaText(J(onlyIdentity)).status, 'invalid', 'identity mismatch alone -> invalid');
  const incompleteClass = devqaReport({ classification: { status: 'incomplete',
    reason: null, reasons: [], attested: false } });
  eq(previewDeviceQaText(J(incompleteClass)).status, 'incomplete',
    'raw incomplete classification -> incomplete');
  // 음성 증거 없는 정상 fixture는 그대로 미검증 기준 충족
  eq(previewDeviceQaText(J(devqaReport())).status, 'unverified-preview',
    'clean devqa unchanged');
  eq(negativeEvidenceFromProvenance(null).recoveryFailure, false, 'negative helper null safe');
}

// --- #644 autoplayReport fixture ---
function autoplayReport(patch = {}) {
  return {
    schema: AUTOPLAY_SCHEMA, runId: 'darksalt-run-e1-s1', buildId: SHA,
    attested: false, finalPass: false, mergeAllowed: false, authorized: false,
    steps: [
      { id: 'enter', index: 0, outcome: 'pass', receiptId: 'r0', required: true,
        startedAtMs: 0, endedAtMs: 100, reason: null },
      { id: 'combat', index: 1, outcome: 'pass', receiptId: 'r1', required: true,
        startedAtMs: 100, endedAtMs: 900, reason: null },
    ],
    summary: { total: 2, passed: 2, failed: 0 },
    rawCaptureRef: { runId: 'darksalt-run-e1-s1', buildId: SHA, ref: 'capture-1' },
    ...patch,
  };
}
function devqaSha(patch = {}) {
  const r = devqaReport(patch);
  r.buildMeta = { value: SHA, basis: 'host-reported', exact: true };
  r.render = { ...r.render, build: SHA };
  return r;
}

// --- DOT 7998786044 (a) standalone #635 + autoplayReport 첨부형 ---
{
  const standalone = { ...devqaSha(), autoplayReport: autoplayReport() };
  const parsed = parseDeviceQaImportText(J(standalone));
  ok(parsed.ok && parsed.kind === 'darksalt.devqa.report.v1', 'standalone+autoplay recognized');
  eq(parsed.autoplay.link, 'linked-unverified', 'embedded autoplay SHA linked');
  eq(parsed.autoplay.embedded, true, 'embedded flag');
  eq(parsed.autoplay.claimedSummary.passed, 2, 'autoplay summary preserved');
  eq(parsed.autoplay.rawCaptureRef.ref, 'capture-1', 'rawCaptureRef preserved');
  const r = previewDeviceQaText(J(standalone));
  eq(r.status, 'unverified-preview', 'standalone+autoplay pass preview');
  eq(r.autoplay.link, 'linked-unverified', 'preview carries autoplay DTO');
  const exported = JSON.parse(createJsonExport(r).content);
  eq(exported.autoplay.claimedSummary.passed, 2, 'export autoplay summary preserved');
  eq(exported.autoplay.rawCaptureRef.ref, 'capture-1', 'export rawCaptureRef preserved');

  // 연결된 step 실패는 전체를 보수 강등, 음성 증거 보존
  const failing = { ...devqaSha(), autoplayReport: autoplayReport({
    summary: { total: 1, passed: 0, failed: 1 }, steps: [
    { id: 'enter', index: 0, outcome: 'fail', receiptId: 'r0', required: true,
      startedAtMs: 0, endedAtMs: 50, reason: 'recovery-timeout' }] }) };
  const fr = previewDeviceQaText(J(failing));
  eq(fr.status, 'fail', 'linked autoplay step failure downgrades preview');
  ok(fr.reasons.includes('autoplay-step-failure'), 'autoplay failure reason');
  eq(fr.autoplay.rows[0].reason, 'recovery-timeout', 'step failure reason preserved');

  // embedded strict: claim 주장/깨진 step은 전체 invalid로 드러난다
  const claimed = { ...devqaSha(), autoplayReport: autoplayReport({ attested: true }) };
  eq(parseDeviceQaImportText(J(claimed)).ok, false, 'embedded attested:true rejected');
  eq(previewDeviceQaText(J(claimed)).status, 'invalid', 'embedded claim preview invalid');
  const noClaims = autoplayReport(); delete noClaims.finalPass;
  eq(validateEmbeddedAutoplayReport(noClaims).ok, false,
    'embedded missing false-claim rejected (strict)');
  const badStep = { ...devqaSha(), autoplayReport: autoplayReport({ steps: [
    { id: 'x', index: 0, outcome: 'great', receiptId: 'r', required: true }] }) };
  eq(parseDeviceQaImportText(J(badStep)).ok, false, 'embedded bad outcome rejected');
  // identity 없는 embedded는 invalid가 아니라 unlinked (추정 병합 금지)
  const anon = autoplayReport(); delete anon.runId; delete anon.buildId;
  anon.rawCaptureRef = 'capture-1';
  const anonParsed = parseDeviceQaImportText(J({ ...devqaSha(), autoplayReport: anon }));
  ok(anonParsed.ok, 'anonymous embedded parses');
  eq(anonParsed.autoplay.link, 'unlinked', 'anonymous embedded unlinked');
  // build v90 embedded는 exact 주장 있어도 unlinked
  const v90Standalone = devqaReport();
  v90Standalone.buildMeta = { value: 'v90', basis: 'host-reported', exact: true };
  v90Standalone.autoplayReport = autoplayReport({ buildId: 'v90' });
  eq(parseDeviceQaImportText(J(v90Standalone)).autoplay.link, 'unlinked',
    "embedded buildId='v90' exact:true unlinked");
}

// --- DOT 7998786044 (b) combined wrapper ---
function combinedWrapper(patch = {}) {
  return {
    schema: DEVQA_COMBINED_SCHEMA, module: 'darksalt_devqa_exporter', version: '1.0.0',
    generatedAt: '2026-12-24T00:00:00.000Z',
    attested: false, finalPass: false, mergeAllowed: false, authorized: false,
    autoplayReport: autoplayReport(), devqaReport: devqaSha(),
    provenance: { render: { runId: 'darksalt-run-e1-s1' },
      build: { value: SHA, exact: true } },
    ...patch,
  };
}
{
  const parsed = parseDeviceQaImportText(J(combinedWrapper()));
  ok(parsed.ok && parsed.kind === DEVQA_COMBINED_SCHEMA, 'combined wrapper recognized');
  ok(parsed.policy && parsed.evidence, 'combined split policy/evidence');
  eq(parsed.autoplay.link, 'linked-unverified', 'combined autoplay linked by SHA');
  eq(parsed.provenance.combined.module, 'darksalt_devqa_exporter', 'wrapper provenance preserved');
  eq(parsed.provenance.device.source, 'physical-device', 'raw source preserved');
  const r = previewDeviceQaText(J(combinedWrapper()));
  eq(r.status, 'unverified-preview', 'combined preview downgraded honest');
  ok(r.attested === false && r.finalPass === false && r.mergeAllowed === false
    && r.authorized === false, 'combined never attests');

  eq(parseDeviceQaImportText(J(combinedWrapper({ attested: true }))).ok, false,
    'wrapper attested:true rejected');
  const tamperedDevqa = devqaSha();
  tamperedDevqa.policy = { ...tamperedDevqa.policy, metrics: tamperedDevqa.policy.metrics.map(
    (m) => (m.id === 'meanFps' ? { ...m, limit: 1 } : m)) };
  eq(parseDeviceQaImportText(J(combinedWrapper({ devqaReport: tamperedDevqa }))).ok, false,
    'combined embedded devqa tamper rejected');
  eq(parseDeviceQaImportText(J(combinedWrapper({
    autoplayReport: autoplayReport({ mergeAllowed: true }) }))).ok, false,
    'combined embedded autoplay claim rejected');
  // wrapper provenance runId 불일치: invalid + identity-mismatch 유지
  const mismatch = combinedWrapper({ provenance: { render: { runId: 'other-run' },
    build: { value: SHA, exact: true } } });
  const mp = parseDeviceQaImportText(J(mismatch));
  ok(mp.ok, 'wrapper mismatch still parses for display');
  eq(mp.autoplay.link, 'identity-mismatch', 'wrapper run mismatch blocks link');
  const mr = previewDeviceQaText(J(mismatch));
  eq(mr.status, 'invalid', 'wrapper identity mismatch preview invalid');
  ok(mr.reasons.some((x) => x.includes('wrapper-runId')), 'wrapper mismatch reason kept');
  // devqa 안 autoplay와 wrapper autoplay가 다르면 거부
  const dual = combinedWrapper();
  dual.devqaReport = { ...devqaSha(), autoplayReport: autoplayReport({ runId: 'other' }) };
  eq(parseDeviceQaImportText(J(dual)).ok, false, 'dual autoplay source mismatch rejected');
  // combined 안 음성 증거도 보존·강등
  const negDevqa = devqaSha({ recovery: { timedOut: 2 },
    classification: { status: 'fail', reason: null, reasons: ['recovery-timeout'],
      attested: false } });
  const nr = previewDeviceQaText(J(combinedWrapper({ devqaReport: negDevqa })));
  eq(nr.status, 'fail', 'combined raw failure downgrades');
  eq(nr.negativeEvidence.recovery.timedOut, 2, 'combined recovery preserved');
}

// --- 자체 export -> 재import: preview provenance 보존, 원본 아님, unlinked 유지 ---
{
  const first = previewDeviceQaText(J(combinedWrapper()));
  const exportedText = createJsonExport(first).content;
  const re = parseDeviceQaImportText(exportedText);
  ok(re.ok && re.kind === 'preview-export', 'own export reimport recognized');
  eq(re.provenance.previewExport.isOriginal, false, 'reimport marked not original');
  eq(re.provenance.combined.module, 'darksalt_devqa_exporter',
    'reimport preserves combined provenance');
  eq(re.autoplay.link, 'unlinked', 'reimported autoplay display unlinked (not raw)');
  ok(re.autoplay.linkLabel.includes('연결 ID 부족'), 'reimport link label not stale linked');
  ok(re.autoplay.reasons.includes('reimported-preview-not-original'),
    'reimport autoplay reason');
  const second = previewDeviceQaText(exportedText);
  eq(second.status, 'unverified-preview', 'reimport status recomputed conservative');
  eq(second.provenance.previewExport.reimportedPreview, true, 'reimport flag in preview');
  ok(!J(second).includes('"status":"reported-pass"'), 'reimport never reported-pass');
  // export 상태 위조(reported-pass)는 거부
  const forged = JSON.parse(exportedText); forged.status = 'reported-pass';
  eq(parseDeviceQaImportText(J(forged)).ok, false, 'forged reported-pass export rejected');
  // 음성 증거 export 재import도 강등 유지
  const negFirst = previewDeviceQaText(J(devqaReport({ recovery: { timedOut: 1 } })));
  eq(negFirst.status, 'fail', 'negative first fail');
  const negSecond = previewDeviceQaText(createJsonExport(negFirst).content);
  eq(negSecond.status, 'fail', 'negative reimport stays fail');
  eq(negSecond.negativeEvidence.recovery.timedOut, 1, 'negative reimport recovery kept');
}

// --- 분리 입력 변경·재판정 E2E (대시보드 split/binding 흐름을 순수 함수로 재현) ---
{
  const parsed = parseDeviceQaImportText(J(combinedWrapper()));
  const inputs = {
    policy: J(parsed.policy), evidence: J(parsed.evidence),
    autoplay: J(parsed.autoplayReport),
  };
  const binding = createProvenanceBinding(parsed.provenance, inputs, null);
  // 단순 재판정: provenance 보존, 연결 유지
  const again = resolveProvenanceBinding(binding, inputs);
  ok(again.preserved && again.provenance.combined, 're-judge preserves provenance trace');
  const cap = captureIdentityFromProvenance(again.provenance);
  eq(previewAutoplayText(inputs.autoplay, cap).link, 'linked-unverified',
    're-judge autoplay still linked');
  eq(previewDeviceQaJson(inputs.policy, inputs.evidence,
    { provenance: again.provenance }).status, 'unverified-preview',
    're-judge preview with preserved provenance');
  // autoplay만 수정: devqa provenance는 남고 combined 연결은 폐기, 새 입력은 mismatch
  const changedAutoplay = J({ ...parsed.autoplayReport, runId: 'other-run' });
  const afterAutoplayEdit = resolveProvenanceBinding(binding,
    { ...inputs, autoplay: changedAutoplay });
  ok(afterAutoplayEdit.preserved && afterAutoplayEdit.provenance
    && !afterAutoplayEdit.provenance.combined, 'autoplay edit strips combined linkage only');
  ok(afterAutoplayEdit.discarded.includes('combined-linkage'), 'discard recorded');
  eq(previewAutoplayText(changedAutoplay,
    captureIdentityFromProvenance(afterAutoplayEdit.provenance)).link,
    'identity-mismatch', 'edited autoplay judged as separate input: mismatch');
  // evidence 수정: provenance 전체 폐기
  const changedEvidence = J({ ...parsed.evidence, samples: 1 });
  const afterEvidenceEdit = resolveProvenanceBinding(binding,
    { ...inputs, evidence: changedEvidence });
  ok(!afterEvidenceEdit.preserved && afterEvidenceEdit.provenance === null,
    'evidence edit discards provenance');
  eq(previewDeviceQaJson(inputs.policy, changedEvidence,
    { provenance: afterEvidenceEdit.provenance }).provenance, null,
    'edited input preview has no stale provenance');
  // policy 수정도 폐기
  ok(!resolveProvenanceBinding(binding,
    { ...inputs, policy: inputs.policy + ' ' }).preserved,
    'policy edit discards provenance');
}


// --- 적대 검토 회귀: parser 자체 검증·embedded 음성 증거·행 보존 ---
{
  eq(parseInputText(J({ ...devqaSha(), autoplayReport: autoplayReport({ attested: true }) })).ok,
    false, 'parseInputText itself rejects embedded claim');
  eq(parseInputText(J(combinedWrapper({
    autoplayReport: autoplayReport({ authorized: true }) }))).ok,
    false, 'parseInputText itself rejects combined embedded claim');
  const anonFail = autoplayReport({ summary: { total: 1, passed: 0, failed: 0, timeout: 1 }, steps: [
    { id: 'enter', index: 0, outcome: 'timeout', receiptId: 'r0', required: true,
      startedAtMs: 0, endedAtMs: 10, reason: 'recovery-timeout' }] });
  delete anonFail.runId; delete anonFail.buildId; anonFail.rawCaptureRef = 'capture-1';
  const af = previewDeviceQaText(J({ ...devqaSha(), autoplayReport: anonFail }));
  eq(af.autoplay.link, 'unlinked', 'anonymous embedded failure unlinked');
  eq(af.status, 'fail', 'embedded failure not hidden behind unverified-preview');
  const reasoned = devqaReport({ classification: { status: 'reported-pass', reason: null,
    reasons: ['recovery-timeout'], attested: false } });
  eq(previewDeviceQaText(J(reasoned)).status, 'incomplete',
    'raw classification reasons downgrade claimed pass to incomplete');
  const manySteps = autoplayReport({ summary: { total: 100, passed: 100, failed: 0 }, steps: Array.from({ length: 100 }, (_, i) => ({
    id: 's' + i, index: i, outcome: 'pass', receiptId: 'r' + i, required: true,
    startedAtMs: i * 10, endedAtMs: i * 10 + 5, reason: null })) });
  const many = previewDeviceQaText(J({ ...devqaSha(), autoplayReport: manySteps }));
  eq(many.autoplay.rows.length, 100, 'autoplay rows beyond 64 preserved');
  const manyRe = parseDeviceQaImportText(createJsonExport(many).content);
  eq(manyRe.autoplay.rows.length, 100, 'reimport autoplay rows preserved');
  eq(manyRe.autoplay.link, 'unlinked', 'reimport many rows still unlinked');
}

// --- DOT 7999151656 ① 정상 회복 오판 금지 / 미해결·실패 구분 ---
{
  const recovered = devqaReport({ recovery: {
    status: 'recovery-observed', completed: 1, timedOut: 0,
    contextLostEvents: 1, contextRestoredEvents: 1, active: 0,
    incidents: [{ outcome: 'recovered', phase: 'render-resumed' }],
    lostFrames: 999,
  } });
  const rr = previewDeviceQaText(J(recovered));
  eq(rr.status, 'unverified-preview', 'normal recovery not fail');
  eq(rr.negativeEvidence.recoveryFailure, false, 'contextLostEvents alone not failure');
  eq(rr.negativeEvidence.recoveryUnresolved, false, 'normal recovery resolved');
  ok(!rr.reasons.includes('recovery-failure'), 'no recovery-failure reason');
  eq(previewDeviceQaText(createJsonExport(rr).content).status,
    'unverified-preview', 'normal recovery export reimport stable');

  const unresolved = devqaReport({ recovery: {
    status: 'recovery-observed', completed: 0, timedOut: 0,
    contextLostEvents: 1, contextRestoredEvents: 0, active: 1,
    incidents: [{ outcome: 'pending', phase: 'restoring' }],
  } });
  const ur = previewDeviceQaText(J(unresolved));
  eq(ur.status, 'incomplete', 'unresolved recovery incomplete not fail');
  eq(ur.negativeEvidence.recoveryUnresolved, true, 'unresolved flag');
  ok(ur.reasons.includes('recovery-unresolved'), 'unresolved reason');

  for (const k of ['timedOut', 'interrupted', 'overBudget']) {
    const bad = devqaReport({ recovery: {
      status: 'recovery-observed', completed: 1, timedOut: 0,
      contextLostEvents: 1, contextRestoredEvents: 1, active: 0,
      incidents: [{ outcome: 'recovered', phase: 'render-resumed' }], [k]: 1,
    } });
    eq(previewDeviceQaText(J(bad)).status, 'fail', k + ' still fail');
  }
  const failedIncident = devqaReport({ recovery: {
    completed: 0, timedOut: 0, contextLostEvents: 1,
    contextRestoredEvents: 0, active: 0,
    incidents: [{ outcome: 'failed', phase: 'restoring' }],
  } });
  eq(previewDeviceQaText(J(failedIncident)).status, 'fail', 'failed incident fail');
  const badCounter = devqaReport({ recovery: { contextLostEvents: '1' } });
  eq(previewDeviceQaText(J(badCounter)).status, 'incomplete',
    'non-numeric recovery counter unresolved');
  const recIdentity = devqaReport({ recovery: { runId: 'other-run', completed: 0 } });
  eq(previewDeviceQaText(J(recIdentity)).status, 'invalid',
    'recovery runId mismatch invalid');
}

// --- DOT 7999151656 ② 실행 중 combined: rawCaptureRef 차이만으로 거부 금지 ---
{
  const finished = combinedWrapper();
  finished.devqaReport = { ...devqaSha(), autoplayReport: autoplayReport() };
  ok(parseDeviceQaImportText(J(finished)).ok, 'finished combined identical autoplay ok');

  // 실행 중: wrapper(getReport)는 rawCaptureRef 있음, 내장 첨부본은 null.
  const running = combinedWrapper();
  const attached = autoplayReport({ rawCaptureRef: null,
    summary: { steps: 2, pass: 2, fail: 0, unknown: 0, timeout: 0, cancelled: 0 } });
  running.devqaReport = { ...devqaSha(), autoplayReport: attached };
  const rp = parseDeviceQaImportText(J(running));
  ok(rp.ok, 'running combined rawCaptureRef/summary diff allowed');
  eq(rp.autoplay.link, 'linked-unverified', 'running combined still linked');
  eq(previewDeviceQaText(J(running)).status, 'unverified-preview',
    'running combined preview ok');

  // 계약 필드가 다르면 여전히 거부
  for (const patch of [{ runId: 'other' }, { attemptId: 'a2' },
    { buildId: SHA2 }, { deviceId: 'dev-2' }, { scenarioId: 'act2' }]) {
    const dual = combinedWrapper();
    dual.autoplayReport = autoplayReport({ attemptId: 'a1', deviceId: 'dev-1',
      scenarioId: 'act1' });
    dual.devqaReport = { ...devqaSha(),
      autoplayReport: { ...dual.autoplayReport, ...patch, rawCaptureRef: null } };
    eq(parseDeviceQaImportText(J(dual)).ok, false,
      'contract mismatch rejected: ' + Object.keys(patch)[0]);
  }
  const stepDual = combinedWrapper();
  stepDual.devqaReport = { ...devqaSha(), autoplayReport: autoplayReport({
    rawCaptureRef: null, steps: [
      { id: 'enter', index: 0, outcome: 'fail', receiptId: 'r0', required: true,
        startedAtMs: 0, endedAtMs: 100, reason: null }] }) };
  eq(parseDeviceQaImportText(J(stepDual)).ok, false, 'steps mismatch rejected');
  const refDual = combinedWrapper();
  refDual.devqaReport = { ...devqaSha(), autoplayReport: autoplayReport({
    rawCaptureRef: { runId: 'darksalt-run-e1-s1', buildId: SHA, ref: 'other' } }) };
  eq(parseDeviceQaImportText(J(refDual)).ok, false,
    'both rawCaptureRef present but different rejected');
  const claimDual = combinedWrapper();
  claimDual.devqaReport = { ...devqaSha(),
    autoplayReport: autoplayReport({ rawCaptureRef: null, attested: true }) };
  eq(parseDeviceQaImportText(J(claimDual)).ok, false,
    'inner autoplay claim rejected even if contract equal');
}

// --- 완성 보완: 절단·미지 상태·단일 incident·identity 누락·summary 모순 ---
{
  const manyIncidents = devqaReport({ recovery: {
    status: 'recovery-observed', completed: 65, timedOut: 0, active: 0,
    contextLostEvents: 1, contextRestoredEvents: 1,
    incidents: [...Array.from({length:64},()=>({outcome:'recovered'})),
      { outcome: 'failed' }],
  } });
  eq(previewDeviceQaText(J(manyIncidents)).status, 'fail',
    '65th failed incident not hidden by truncation');
  const singleBad = devqaReport({ recovery: {
    incident: { outcome: 'recovered', timedOut: 1 } } });
  eq(previewDeviceQaText(J(singleBad)).status, 'fail',
    'single incident counter judged');
  const unknownState = devqaReport({ recovery: {
    status: 'recovery-failed', completed: 1 } });
  eq(previewDeviceQaText(J(unknownState)).status, 'incomplete',
    'unknown recovery status unresolved not pass');
  const upperFail = devqaReport({ recovery: {
    incidents: [{ outcome: 'Failed' }] } });
  eq(previewDeviceQaText(J(upperFail)).status, 'fail',
    'uppercase failed incident fail');

  const noIdentity = combinedWrapper();
  const bare = autoplayReport({ rawCaptureRef: { runId: 'darksalt-run-e1-s1',
    buildId: SHA, ref: 'capture-1' } });
  delete bare.runId; delete bare.buildId;
  noIdentity.autoplayReport = bare;
  noIdentity.devqaReport = { ...devqaSha(),
    autoplayReport: { ...bare, rawCaptureRef: null } };
  eq(parseDeviceQaImportText(J(noIdentity)).ok, false,
    'dual-source without run/build identity rejected');
  const sumBad = combinedWrapper();
  sumBad.devqaReport = { ...devqaSha(), autoplayReport: autoplayReport({
    rawCaptureRef: null, summary: { total: 2, passed: 0, failed: 2 } }) };
  eq(parseDeviceQaImportText(J(sumBad)).ok, false,
    'inner summary contradicting steps rejected');
  const reverseRef = combinedWrapper();
  reverseRef.autoplayReport = autoplayReport({ rawCaptureRef: null });
  reverseRef.devqaReport = { ...devqaSha(), autoplayReport: autoplayReport() };
  eq(parseDeviceQaImportText(J(reverseRef)).ok, false,
    'reverse rawCaptureRef asymmetry rejected');
}

// --- DOT 7999904669 종합 HOLD 4건 ---
{
  // ② top-level failed + steps 11/11 pass → failed, 필드 보존
  const steps11 = Array.from({ length: 11 }, (_, i) => ({
    id: 's' + i, index: i, outcome: 'pass', receiptId: 'r' + i, required: true,
    startedAtMs: i * 100, endedAtMs: i * 100 + 50, reason: null }));
  const isoFail = normalizeAutoplay(autoplayReport({
    status: 'failed', endReason: 'isolation-restore-failed',
    isolationRestoreOk: false, isolationEndError: 'restore boom',
    steps: steps11,
    summary: { steps: 11, pass: 11, fail: 0, unknown: 0, timeout: 0, cancelled: 0 },
  }));
  eq(isoFail.status, 'failed', 'top-level failed not unverified-preview');
  eq(isoFail.endReason, 'isolation-restore-failed', 'endReason preserved');
  eq(isoFail.isolationRestoreOk, false, 'isolationRestoreOk preserved');
  ok(isoFail.topLevel && isoFail.topLevel.isolationEndError === 'restore boom',
    'topLevel bundle preserved');
  const startFail = normalizeAutoplay(autoplayReport({
    status: 'failed', startFailure: true, isolationError: 'no iso',
    steps: [], summary: { steps: 0, pass: 0, fail: 0, unknown: 0, timeout: 0, cancelled: 0 },
  }));
  eq(startFail.status, 'failed', 'start isolation failure 0 steps failed');
  const reqUnknown = normalizeAutoplay(autoplayReport({
    status: 'completed',
    steps: [{ id: 'a', index: 0, outcome: 'unknown', receiptId: null,
      required: true, startedAtMs: 0, endedAtMs: 10, reason: null }],
    summary: { steps: 1, pass: 0, fail: 0, unknown: 1, timeout: 0, cancelled: 0 },
  }));
  eq(reqUnknown.status, 'unknown', 'required unknown classified unknown');
  // ③ summary 실제 키 모순 fail:1 vs 실제 0
  const sumContra = autoplayReport({
    summary: { steps: 2, pass: 2, fail: 1, unknown: 0, timeout: 0, cancelled: 0 } });
  eq(normalizeAutoplay(sumContra).status, 'failed',
    'summary fail:1 contradiction failed');
  eq(parseDeviceQaImportText(J({ ...devqaSha(),
    autoplayReport: sumContra })).ok, false,
    'summary contradiction shape rejected');
  // ③ wrapper inner failed vs outer completed → 실패 우선
  const wrap = combinedWrapper();
  wrap.autoplayReport = autoplayReport({ status: 'completed' });
  wrap.devqaReport = { ...devqaSha(), autoplayReport: autoplayReport({
    rawCaptureRef: null, status: 'failed',
    endReason: 'isolation-restore-failed', isolationRestoreOk: false }) };
  const wrapParsed = parseDeviceQaImportText(J(wrap));
  ok(wrapParsed.ok, 'wrapper terminal mismatch merged not dropped');
  eq(wrapParsed.autoplay.status, 'failed',
    'inner failed wins over outer completed');
  // ① embedded fail step 직접 판정 fail 유지
  const embeddedFail = previewDeviceQaText(J({ ...devqaSha(),
    autoplayReport: autoplayReport({ rawCaptureRef: null,
      summary: { total: 1, passed: 0, failed: 1 }, steps: [
      { id: 'enter', index: 0, outcome: 'fail', receiptId: 'r0',
        required: true, startedAtMs: 0, endedAtMs: 100, reason: 'x' }] }) }));
  eq(embeddedFail.status, 'fail', 'embedded fail step direct fail');
  // ④ dashboard 파일 race 가드 정적 확인
  const html = readFileSync(new URL(
    '../tools/device-qa-dashboard.html', import.meta.url), 'utf8');
  ok(/addEventListener\('input'[\s\S]{0,200}fileGen\+\+/.test(html),
    'textarea input invalidates pending file read');
  ok(/catch[\s\S]{0,200}fileGen/.test(html),
    'file read catch checks generation');
}

// --- 닷 HOLD: render()가 autoplay 전체 상태를 화면에 연결하는지 DOM mock E2E ---
// 대시보드 인라인 모듈을 그대로 실행한다(import 경로만 file URL로 교체).
// 정적 문자열 검사가 아니라 run 클릭 → render → 화면 text를 검증한다.
{
  const html = readFileSync(new URL(
    '../tools/device-qa-dashboard.html', import.meta.url), 'utf8');
  ok(html.includes('id="autoplayStatus"') && html.includes('id="autoplayDetail"'),
    'dashboard markup has autoplay status/detail elements');
  const script = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
  const srcBase = new URL('../src/dungeon/', import.meta.url).href;
  let nonce = 0;
  let exportBlob = null;
  URL.createObjectURL = (blob) => { exportBlob = blob; return 'blob:mock'; };
  URL.revokeObjectURL = () => {};
  class El {
    constructor() {
      this.children = []; this._text = ''; this.listeners = {};
      this.value = ''; this.disabled = false; this.hidden = false;
      this.className = ''; this.files = [];
    }
    get textContent() {
      return this._text + this.children.map((c) => c.textContent).join(' ');
    }
    set textContent(v) { this._text = String(v); this.children = []; }
    append(...kids) { this.children.push(...kids); }
    replaceChildren(...kids) { this.children = [...kids]; this._text = ''; }
    addEventListener(t, f) { (this.listeners[t] ??= []).push(f); }
    dispatch(t) { for (const f of this.listeners[t] || []) f({ target: this }); }
    click() { this.dispatch('click'); }
  }
  async function loadDashboard() {
    const els = new Map();
    const raw = (id) => {
      if (!els.has(id)) els.set(id, new El());
      return els.get(id);
    };
    const doc = { getElementById: raw, createElement: () => new El() };
    // 스크립트 핸들러는 전역 document를 참조하므로, 이 화면을 조작하기 전에
    // 자기 document를 다시 활성화한다(다른 화면 로드가 전역을 바꿔도 안전).
    const $ = (id) => { globalThis.document = doc; return raw(id); };
    globalThis.document = doc;
    const src = script.replaceAll("'../src/dungeon/", `'${srcBase}`)
      + `\n// dom-mock nonce ${nonce++}`;
    await import('data:text/javascript;charset=utf-8,'
      + encodeURIComponent(src));
    const screen = () => ['status', 'autoplayStatus', 'autoplayDetail',
      'summary', 'provenance', 'reasons', 'rows', 'autoplayLink', 'autoplayScope', 'restoreNotice',
      'autoplayRows', 'error'].map((id) => $(id).textContent).join('\n');
    return { $, screen };
  }
  const expectScreen = (h, needles, label) => {
    const text = h.screen();
    for (const n of needles) ok(text.includes(n), `${label}: screen shows ${n}`);
    return text;
  };
  const onePass = [{ id: 'enter', index: 0, outcome: 'pass', receiptId: 'r0',
    required: true, startedAtMs: 0, endedAtMs: 100, reason: null }];
  const sum1 = { steps: 1, pass: 1, fail: 0, unknown: 0, timeout: 0, cancelled: 0 };
  const failedNeedles = ['성능 기준:', '미검증 기준 충족',
    '자동플레이 전체 상태: 실패', 'autoplay 전체 상태: 실패',
    '주장 status: failed', '실패사유 endReason: isolation-restore-failed',
    '격리복구 isolationRestoreOk: false', '단계: teardown', 'scope: isolation'];

  // ① #644 failed + step pass 1/1: 성능 기준충족과 별도로 전체 실패가 보인다
  const h1 = await loadDashboard();
  h1.$('evidence').value = J(combinedWrapper({ autoplayReport: autoplayReport({
    status: 'failed', endReason: 'isolation-restore-failed',
    isolationRestoreOk: false, isolationEndError: 'restore boom',
    stage: 'teardown', scope: 'isolation', steps: onePass, summary: sum1 }) }));
  h1.$('run').click();
  eq(h1.$('result').hidden, false, 'failed-all-pass result visible');
  expectScreen(h1, [...failedNeedles, '격리 종료 오류 isolationEndError: restore boom',
    'startFailure: unknown', 'step 1건', '미검증 step 완료'], 'failed-all-pass');
  ok(!h1.$('autoplayStatus').textContent.includes('미검증 완료 주장'),
    'failed-all-pass overall is not completion claim');
  ok(!h1.$('status').textContent.includes('자동플레이'),
    'performance line separate from autoplay overall');

  // ② 재판정: 입력 그대로 다시 눌러도 실패 표시 유지
  h1.$('run').click();
  expectScreen(h1, failedNeedles, 're-judge');

  // ③ export → 새 화면 재import: 실패/endReason/격리복구/stage/scope 유지
  exportBlob = null;
  h1.$('export').click();
  ok(exportBlob, 'export produced blob');
  const exportedText = await exportBlob.text();
  const h2 = await loadDashboard();
  h2.$('policy').value = exportedText;
  h2.$('run').click();
  expectScreen(h2, [...failedNeedles, '원본 아님'], 'export-reimport');

  // ④ autoplay 입력 수정 후 재판정: 낡은 실패가 남지 않고 완료 주장으로 교체
  h1.$('autoplay').value = J(autoplayReport({
    status: 'completed', steps: onePass, summary: sum1 }));
  h1.$('autoplay').dispatch('input');
  h1.$('run').click();
  expectScreen(h1, ['자동플레이 전체 상태: 미검증 완료 주장',
    '실패사유 endReason: unknown'], 'edited-autoplay');
  ok(!h1.$('autoplayStatus').textContent.includes('실패'),
    'edited-autoplay stale failure cleared');

  // ⑤ 0-step startFailure: step이 없어도 전체 실패·사유·stage/scope 표시
  const h3 = await loadDashboard();
  h3.$('evidence').value = J(combinedWrapper({ autoplayReport: autoplayReport({
    status: 'failed', startFailure: 'iso-start-boom', isolationError: 'no iso',
    stage: 'start', scope: 'isolation', steps: [],
    summary: { steps: 0, pass: 0, fail: 0, unknown: 0, timeout: 0, cancelled: 0 } }) }));
  h3.$('run').click();
  expectScreen(h3, ['자동플레이 전체 상태: 실패',
    'startFailure: iso-start-boom', '격리 오류 isolationError: no iso',
    '단계: start', 'scope: isolation', 'step 0건'], 'zero-step');

  // ⑥ inner failed vs outer completed: 화면에도 inner 실패가 드러난다
  const wrap = combinedWrapper();
  wrap.autoplayReport = autoplayReport({ status: 'completed' });
  wrap.devqaReport = { ...devqaSha(), autoplayReport: autoplayReport({
    rawCaptureRef: null, status: 'failed',
    endReason: 'isolation-restore-failed', isolationRestoreOk: false,
    stage: 'teardown', scope: 'isolation' }) };
  const h4 = await loadDashboard();
  h4.$('autoplay').value = J(wrap);
  h4.$('run').click();
  expectScreen(h4, failedNeedles, 'inner-failed');

  // ⑦ 중단/미완료 분류도 전체 상태 줄에 그대로 표시
  const h5 = await loadDashboard();
  h5.$('evidence').value = J(combinedWrapper({ autoplayReport: autoplayReport({
    status: 'cancelled', cancelled: true, endReason: 'user-cancelled',
    stage: 'combat', scope: 'run', steps: onePass, summary: sum1 }) }));
  h5.$('run').click();
  expectScreen(h5, ['자동플레이 전체 상태: 중단 (취소)',
    '실패사유 endReason: user-cancelled', 'cancelled: true',
    '단계: combat', 'scope: run'], 'cancelled');
  const h6 = await loadDashboard();
  h6.$('evidence').value = J(combinedWrapper({ autoplayReport: autoplayReport({
    status: 'running', stage: 'combat', scope: 'run',
    steps: [{ id: 'enter', index: 0, outcome: 'unknown', receiptId: null,
      required: true, startedAtMs: 0, endedAtMs: 10, reason: null }],
    summary: { steps: 1, pass: 0, fail: 0, unknown: 1, timeout: 0, cancelled: 0 } }) }));
  h6.$('run').click();
  expectScreen(h6, ['자동플레이 전체 상태: 미완료 (unknown)',
    '실패사유 endReason: unknown', '단계: combat'], 'incomplete');
  // ⑧ 실제 #644 수치 stage/구조화 scope/restorePending 화면 표시
  const h7 = await loadDashboard();
  const scopeObj = { stage: 1, id: 'stage-1',
    label: '1단계 — 1층 진입·이동·기본 전투·처치 1회',
    includedSteps: ['enter','combat'], notIncluded: ['loot/equip','multi-floor'] };
  h7.$('evidence').value = J(combinedWrapper({ autoplayReport: autoplayReport({
    stage: 1, stageId: 'stage-1', stageLabel: scopeObj.label, scope: scopeObj,
    status: 'failed', endReason: 'isolation-restore-failed',
    isolationRestoreOk: false, restorePending: true,
    restoreMessage: '복원 재시도 필요',
    isolation: { priorStateRestoreError: 'restore boom' },
    steps: onePass, summary: sum1 }) }));
  h7.$('run').click();
  expectScreen(h7, ['자동플레이 전체 상태: 실패', '1단계 — 1층 진입',
    '(stage 1)', 'stageId stage-1', '포함 범위 includedSteps: enter, combat',
    '제외 범위 notIncluded: loot/equip, multi-floor',
    '저장 복원 대기', '복원 재시도 필요'], 'real-stage-scope');

  // ⑨ 지표 행 DOM 회귀(DOT 8013909176): render()가 만든 tr이 tbody#rows에
  // 실제로 append돼야 한다. dto.rows 수와 화면 행 수가 같아야 하며(6행),
  // 재판정해도 replaceChildren으로 교체돼 중복 누적되지 않는다.
  const dto = toUiDto(previewDeviceQaText(J(combinedWrapper())));
  eq(dto.rows.length, 6, 'metric dto has 6 rows');
  const h8 = await loadDashboard();
  const $ = h8.$;
  $('evidence').value = J(combinedWrapper());
  $('run').click();
  eq($('rows').children.length, dto.rows.length,
    'rendered metric rows == dto.rows.length');
  ok($('rows').children.every((tr) => tr.children.length === 4),
    'each metric row has 4 cells');
  for (const row of dto.rows) {
    ok($('rows').textContent.includes(row.id),
      `rendered metric rows show ${row.id}`);
  }
  $('run').click();
  eq($('rows').children.length, dto.rows.length,
    're-judge replaces metric rows without duplication');
}

// --- DOT 8001030080 실제 #644 stage/scope/restore 형태 ---
{
  const scopeObj = { stage: 1, id: 'stage-1',
    label: '1단계 — 1층 진입·이동·기본 전투·처치 1회',
    includedSteps: ['enter','move','combat','kill','a','b','c','d','e','f','g'],
    notIncluded: ['loot/equip','return-to-town','re-entry','multi-floor'] };
  const real = autoplayReport({ stage: 1, stageId: 'stage-1',
    stageLabel: scopeObj.label, scope: scopeObj, status: 'failed',
    endReason: 'isolation-restore-failed', isolationRestoreOk: false,
    restorePending: true, restoreMessage: '복원 재시도 필요',
    isolation: { priorStateRestoreError: 'restore boom' } });
  const parsed = parseDeviceQaImportText(J(combinedWrapper({ autoplayReport: real })));
  ok(parsed.ok, 'real #644 numeric stage/object scope parses');
  eq(parsed.autoplay.stage, 1, 'numeric stage preserved');
  eq(parsed.autoplay.stageId, 'stage-1', 'stageId preserved');
  eq(J(parsed.autoplay.scope), J(scopeObj), 'structured scope preserved');
  eq(parsed.autoplay.restorePending, true, 'restorePending preserved');
  eq(parsed.autoplay.status, 'failed', 'restorePending failed classification');
  const r = previewDeviceQaText(J(combinedWrapper({ autoplayReport: real })));
  eq(r.status, 'fail', 'restorePending preview fail not pass');
  const exported = JSON.parse(createJsonExport(r).content);
  eq(exported.autoplay.stage, 1, 'export numeric stage');
  eq(J(exported.autoplay.scope), J(scopeObj), 'export structured scope');
  const re = previewDeviceQaText(J(exported));
  eq(re.autoplay.stage, 1, 'reimport numeric stage');
  eq(J(re.autoplay.scope), J(scopeObj), 'reimport structured scope');
  eq(re.status, 'fail', 'reimport restore failure preserved');
  // legacy string 호환 + 과대/미지 거부
  ok(parseDeviceQaImportText(J(combinedWrapper({ autoplayReport:
    autoplayReport({ stage: 'teardown', scope: 'isolation' }) }))).ok,
    'legacy string stage/scope ok');
  eq(parseDeviceQaImportText(J(combinedWrapper({ autoplayReport:
    autoplayReport({ stage: 10000 }) }))).ok, false, 'oversize stage rejected');
  eq(parseDeviceQaImportText(J(combinedWrapper({ autoplayReport:
    autoplayReport({ scope: { stage: 1, evil: 1 } }) }))).ok, false,
    'unknown scope key rejected');
  eq(parseDeviceQaImportText(J(combinedWrapper({ autoplayReport:
    autoplayReport({ restorePending: 'yes' }) }))).ok, false,
    'non-boolean restorePending rejected');
  // 0-step 실제 형태도 표시 경로 통과
  const zero = autoplayReport({ stage: 1, stageId: 'stage-1',
    stageLabel: scopeObj.label, scope: scopeObj, status: 'failed',
    steps: [], summary: { steps: 0, pass: 0, fail: 0, unknown: 0, timeout: 0, cancelled: 0 } });
  ok(parseDeviceQaImportText(J(combinedWrapper({ autoplayReport: zero }))).ok,
    'zero-step real stage/scope ok');
}

console.log(`device_qa_consolidated_v1 QA: ${checks}/${checks} passed`);
