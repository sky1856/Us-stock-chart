// test_cinema_integration_qa_v1.mjs — cinema 통합 QA 하니스 자체 테스트
// 실행: node qa/test_cinema_integration_qa_v1.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BLOCK_META, QA_BUDGETS, QA_CUTSCENE, QA_MANIFEST,
  activeCueAt, checkAspect21x9, createMockAssetRuntime, createMockHostAdapter,
  createMockMedia, createVirtualClock, formatTimecode,
  runCinemaIntegrationQa, validateSubtitleTimecodes,
} from '../modules/cinema_integration_qa_v1.js';

let checks = 0;
const ok = (cond, msg) => { checks += 1; assert.ok(cond, msg); };
const eq = (a, b, msg) => { checks += 1; assert.equal(a, b, msg); };

// 메타 / 예산 계약
eq(BLOCK_META.id, 'cinema_integration_qa_v1');
eq(BLOCK_META.deterministic, true);
eq(QA_BUDGETS.targetFps, 60);
eq(QA_BUDGETS.watchdogMs, 60000);
eq(QA_BUDGETS.aspect, '21:9');
ok(Object.isFrozen(QA_BUDGETS) && Object.isFrozen(QA_CUTSCENE), 'frozen contracts');

// 금지 토큰: DOM 전역 / 난수 / 실제 시계 (소스 검사)
{
  const src = readFileSync(new URL('../modules/cinema_integration_qa_v1.js', import.meta.url), 'utf8');
  for (const token of ['Math.' + 'random', 'docu' + 'ment.', 'win' + 'dow.', 'Date.' + 'now', 'performance.' + 'now']) {
    ok(!src.includes(token), 'forbidden token absent: ' + token);
  }
  ok(src.includes("import('./cinema_host_adapter_v1.js')") || src.includes('cinema_host_adapter_v1.js'),
    'dynamic import target host');
  ok(src.includes('cinema_asset_runtime_v1.js'), 'dynamic import target asset');
}

// 가상 clock / mock media 결정성
{
  const clock = createVirtualClock(100);
  eq(clock.now(), 100);
  eq(clock.advance(50), 150);
  eq(clock.set(10), 150, 'clock never regresses');
  const media = createMockMedia({ durationMs: 1000 });
  media.play(); media.advance(400);
  eq(media.positionMs, 400);
  media.setStalled(true); media.advance(400);
  eq(media.positionMs, 400, 'stalled media does not advance');
  media.setStalled(false); media.injectError('decode_error'); media.advance(400);
  eq(media.positionMs, 400, 'errored media does not advance');
}

// 자막 / 가로비 순수 검사
eq(formatTimecode(0), '00:00:00.000');
eq(formatTimecode(65432), '00:01:05.432');
eq(formatTimecode(-1), null);
ok(validateSubtitleTimecodes(QA_CUTSCENE.subtitles, QA_CUTSCENE.durationMs).ok, 'fixture cues valid');
ok(!validateSubtitleTimecodes([{ cueId: 'a', startMs: 5, endMs: 5, textKo: 'x' }], 100).ok, 'empty cue rejected');
ok(!validateSubtitleTimecodes('nope', 100).ok, 'non-array cues rejected');
ok(!validateSubtitleTimecodes([{ cueId: 'a', startMs: 0, endMs: 10, textKo: '' }], 100).ok, 'empty text rejected');
eq(activeCueAt(QA_CUTSCENE.subtitles, 4000), 'cue_mid');
eq(activeCueAt(QA_CUTSCENE.subtitles, 12000), null);
ok(checkAspect21x9({ width: 2520, height: 1080 }).ok, '2520x1080 is 21:9');
ok(!checkAspect21x9({ width: 1920, height: 1080 }).ok, '16:9 rejected');
ok(!checkAspect21x9({ width: 0, height: 1080 }).ok, 'zero width rejected');
ok(!checkAspect21x9(null).ok, 'null rejected without throw');
{
  const fit = checkAspect21x9({ width: 2520, height: 1080, viewportWidth: 390, viewportHeight: 844 });
  eq(fit.fit.width, 390);
  eq(fit.fit.cropped, false);
}

// 매니페스트 픽스처: 승인 마스터 길이와 21:9 tier 치수
eq(QA_MANIFEST.manifestVersion, '1.0.0');
{
  const standard = QA_MANIFEST.assets.find((a) => a.assetId === 'father_flashback_standard_h264');
  ok(standard && standard.width === 1680 && standard.height === 720, 'standard tier 1680x720');
  eq(standard.durationSec, 20.02, 'father master duration, not template effective 22');
  const goddess = QA_MANIFEST.assets.find((a) => a.templateId === 'goddess_descent');
  eq(goddess.durationSec, 13.5, 'goddess master duration, not template effective 16');
}

// 전체 QA 실행 (어댑터 부재 시 mock-contract, 존재 시 실제 import 경로)
const report = await runCinemaIntegrationQa();
console.log('mode=' + report.mode + ' checks=' + report.checks
  + ' passed=' + report.passed + ' failed=' + report.failed);
for (const r of report.results) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.id + ' — ' + r.detail);

eq(report.checks, 28, '28 integration checks');
eq(report.passed, 28, '28/28 pass');
eq(report.passed + report.failed, report.checks, 'passed+failed=checks');
ok(report.mode !== 'mixed-real-mock' && report.mode !== 'real-api-mismatch'
  && report.mode !== 'mock-after-import-error', 'not mixed/mismatch mode: ' + report.mode);
if (report.adapterProbe && report.adapterProbe.host.present
  && report.adapterProbe.asset.present) {
  // 실제 어댑터 파일이 있는 배치(verify)에서는 반드시 real 경로여야 한다.
  eq(report.mode, 'real', 'real adapters present -> mode=real');
  eq(report.hostApi.kind, 'real');
  eq(report.hostApi.serialize, false, 'real host has no serialize');
  eq(report.hostApi.tick, false, 'real host has no tick');
  ok(report.hostApi.methods.includes('start')
    && report.hostApi.methods.includes('notifyVisibility')
    && report.hostApi.methods.includes('getSnapshot'), 'real host API surface');
  eq(report.assetApi.kind, 'real');
  eq(report.assetApi.dispose, true, 'real asset runtime has dispose');
  eq(report.assetApi.load, false, 'real asset runtime has no load');
  ok(report.assetApi.methods.includes('preload')
    && report.assetApi.methods.includes('abort')
    && report.assetApi.methods.includes('dispose'), 'real asset API surface');
} else {
  eq(report.mode, 'mock-contract', 'adapters absent -> mock-contract');
}
eq(report.failed, 0, 'all scenarios pass: ' + JSON.stringify(report.results.filter((r) => !r.ok)));
eq(report.verified, false);
eq(report.applied, false);
ok(report.unverified.includes('GPU'), 'GPU unverified');
ok(report.unverified.includes('iPhone 실기기'), 'iPhone unverified');
ok(report.unverified.some((u) => u.includes('본편 배선')), 'host wiring unverified');
eq(report.observed.framesProcessed, 720, '60fps x 12s');
ok(report.observed.serializedBytes > 0
  && report.observed.serializedBytes <= QA_BUDGETS.maxSerializedBytes, 'serialized within budget');
ok(report.budgets && report.budgets.watchdogMs === 60000, 'budget fields present');
const ids = new Set(report.results.map((r) => r.id));
for (const id of ['playback-60fps-full', 'playback-completed-once', 'subtitle-active-cues',
  'playback-terminal-idempotent', 'error-fallback', 'error-timeline-continues',
  'error-recovery', 'skip', 'skip-terminal-idempotent', 'rapid-recall-no-restart',
  'visibility-freezes-position', 'visibility-resume', 'duplicate-event-once',
  'watchdog-not-before-60s', 'watchdog-fires-at-60s-once', 'watchdog-recovery',
  'save-restore-position', 'save-restore-completes', 'save-restore-invalid-fail-closed',
  'subtitle-timecodes', 'subtitle-boundaries', 'aspect-21x9',
  'asset-load-21x9', 'asset-rapid-recall-dedupe', 'asset-error-then-recovery',
  'asset-teardown-rejects-load', 'budget-frame', 'budget-memory']) {
  ok(ids.has(id), 'scenario present: ' + id);
}

// 결정성: 두 번 실행해 동일 리포트
const again = await runCinemaIntegrationQa();
eq(JSON.stringify(again), JSON.stringify(report), 'deterministic report');

// 음성 대조: 깨진 어댑터(절대 완료 안 됨)는 하니스가 실패로 잡아야 한다
{
  const brokenHost = () => ({
    play: () => ({ ok: true }),
    tick: () => ({ ok: true }),
    skip: () => ({ ok: true }),
    handleVisibility: () => ({ ok: true }),
    dispatch: () => ({ ok: true }),
    getState: () => ({ status: 'playing', positionMs: 0, activeCueId: null }),
    serialize: () => ({ version: 1 }),
    restore: () => ({ ok: true }),
    dispose: () => ({ ok: true }),
  });
  const broken = await runCinemaIntegrationQa({
    hostFactory: brokenHost, assetFactory: createMockAssetRuntime, probe: false,
  });
  eq(broken.mode, 'injected');
  ok(broken.failed > 0, 'broken adapter must fail, got failed=' + broken.failed);
  eq(broken.verified, false);
}

// 주입 경로: 계약 mock을 명시 주입해도 통과
{
  const injected = await runCinemaIntegrationQa({
    hostFactory: createMockHostAdapter, assetFactory: createMockAssetRuntime, probe: false,
  });
  eq(injected.failed, 0, 'injected contract mocks pass');
}

// 어댑터 부재 폴백: probe를 끄면 계약 mock으로 28/28, 실제 어댑터는 unverified
{
  const mockReport = await runCinemaIntegrationQa({ probe: false });
  eq(mockReport.mode, 'mock-contract');
  eq(mockReport.passed, 28, 'mock-contract 28/28');
  eq(mockReport.failed, 0);
  eq(mockReport.verified, false);
  eq(mockReport.applied, false);
  ok(mockReport.unverified.some((u) => u.includes('cinema_host_adapter_v1')),
    'real host unverified in mock mode');
  ok(mockReport.unverified.includes('GPU'), 'GPU unverified in mock mode');
  ok(mockReport.unverified.includes('iPhone 실기기'), 'iPhone unverified in mock mode');
}

console.log('test_cinema_integration_qa_v1: ' + checks + ' checks passed'
  + ' (qa harness: ' + report.passed + '/' + report.checks + ', mode=' + report.mode + ')');
