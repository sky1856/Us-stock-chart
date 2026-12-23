// test_device_qa_report_v90.mjs — 실행: node medieval-guild/qa/test_device_qa_report_v90.mjs
import { readFileSync } from 'node:fs';
import {
  MODULE_ID, MODULE_VERSION, BLOCK_META, SOURCES,
  normalizePolicy, normalizeEvidence, buildReport, serializeReport, parseInputText,
} from '../src/rpg/device_qa_report_v90.js';

let pass = 0, fail = 0; const failures = [];
const check = (name, cond) => { if (cond) pass++; else { fail++; failures.push(name); } };

const policy = {
  id: 'qa1', scenario: 'dungeon', device: 'iphone', renderer: 'webgl2',
  minDurationMs: 60000, minSamples: 300, minCoverage: 0.9,
  metrics: [
    { id: 'fps_p5', unit: 'fps', direction: 'min', limit: 30, required: true },
    { id: 'frame_p95', unit: 'ms', direction: 'max', limit: 33.3, required: true },
    { id: 'mem_mb', unit: 'MB', direction: 'max', limit: 512, required: false },
  ],
};
const full = {
  policyId: 'qa1', scenario: 'dungeon', device: 'iphone', renderer: 'webgl2',
  source: 'physical-device', durationMs: 90000, samples: 1000, coverage: 0.98,
  metrics: [
    { id: 'fps_p5', unit: 'fps', value: 45 },
    { id: 'frame_p95', unit: 'ms', value: 20 },
  ],
};

// BLOCK_META / 계약 상수
check('module id/version', MODULE_ID === 'device_qa_report_v90' && MODULE_VERSION === '90.0.0');
check('BLOCK_META frozen pure', Object.isFrozen(BLOCK_META) && BLOCK_META.kind === 'pure'
  && BLOCK_META.id === MODULE_ID && Object.isFrozen(BLOCK_META.deps) && BLOCK_META.deps.length === 0);
check('sources include unknown', SOURCES.includes('unknown') && SOURCES.includes('physical-device'));

// reported-pass여도 finalPass/attested 금지, 기준·측정 분리
const r1 = buildReport(policy, full);
check('reported-pass', r1.status === 'reported-pass');
check('finalPass never true', r1.finalPass === false && r1.attested === false && r1.mergeAllowed === false);
check('criteria/measurements separated', r1.criteria.id === 'qa1' && r1.measurements.source === 'physical-device'
  && r1.rows.length === 3 && r1.rows[0].limit === 30 && r1.rows[0].value === 45);
check('optional missing ok', r1.summary.optionalMissing === 1 && r1.rows[2].state === 'unknown' && r1.rows[2].value === null);
check('report frozen', Object.isFrozen(r1) && Object.isFrozen(r1.rows));
check('serialize keeps finalPass false', JSON.parse(serializeReport({ ...r1, finalPass: true })).finalPass === false);

// unknown 보존: 빈 증거는 위조 없이 incomplete, 값은 null
const r2 = buildReport(policy, {});
check('empty evidence incomplete', r2.status === 'incomplete' && r2.finalPass === false);
check('unknown source preserved', r2.measurements.source === 'unknown');
check('unmeasured stays null', r2.rows.every((r) => r.value === null && r.state === 'unknown'));
check('missing counted', r2.summary.missing === 2 && r2.reasons.includes('missing:fps_p5'));
const r2b = buildReport(policy, { ...full, metrics: [{ id: 'fps_p5', unit: 'fps', value: null }, full.metrics[1]] });
check('null value = unknown not 0', r2b.status === 'incomplete' && r2b.rows[0].value === null);

// fail 우선, 경계값 통과
const r3 = buildReport(policy, { ...full, source: 'unknown', metrics: [{ id: 'fps_p5', unit: 'fps', value: 10 }] });
check('fail beats incomplete', r3.status === 'fail' && r3.summary.failed === 1);
const r3b = buildReport(policy, { ...full, metrics: [
  { id: 'fps_p5', unit: 'fps', value: 30 }, { id: 'frame_p95', unit: 'ms', value: 33.3 }] });
check('boundary passes', r3b.status === 'reported-pass');

// source/기간/샘플/커버리지 미달 → incomplete (실기기 아님)
for (const [name, patch] of [['emulated', { source: 'emulated' }], ['synthetic', { source: 'synthetic' }],
  ['short duration', { durationMs: 1000 }], ['few samples', { samples: 10 }],
  ['low coverage', { coverage: 0.5 }], ['null coverage', { coverage: null }]]) {
  check(name + ' incomplete', buildReport(policy, { ...full, ...patch }).status === 'incomplete');
}

// 신원: 불일치 invalid, 누락 incomplete
check('identity mismatch invalid', buildReport(policy, { ...full, device: 'android' }).status === 'invalid');
check('identity missing incomplete', buildReport(policy, { ...full, device: null }).status === 'incomplete');

// 단위 불일치·미지 지표 보존
const r4 = buildReport(policy, { ...full, metrics: [
  { id: 'fps_p5', unit: 'ms', value: 45 }, full.metrics[1], { id: 'mystery', unit: 'x', value: 1 }] });
check('unit mismatch unknown', r4.status === 'incomplete' && r4.rows[0].state === 'unknown');
check('unknown metric preserved', r4.unknownMetrics.length === 1 && r4.unknownMetrics[0].id === 'mystery');

// 맵 형태 metrics 허용
const r5 = buildReport(policy, { ...full, metrics: { fps_p5: { unit: 'fps', value: 45 }, frame_p95: 20 } });
check('map metrics', r5.status === 'reported-pass');

// invalid 입력들
check('bad policy invalid', buildReport({ id: 'x' }, full).status === 'invalid');
check('no required metric invalid', !normalizePolicy({ ...policy, metrics: [{ ...policy.metrics[0], required: false }] }).ok);
check('duplicate metric invalid', !normalizePolicy({ ...policy, metrics: [policy.metrics[0], policy.metrics[0]] }).ok);
check('negative value invalid', !normalizeEvidence({ metrics: [{ id: 'a', unit: 'fps', value: -1 }] }).ok);
check('NaN value invalid', !normalizeEvidence({ metrics: [{ id: 'a', unit: 'fps', value: NaN }] }).ok);
check('bad source invalid', !normalizeEvidence({ source: 'real-device-trust-me' }).ok);
check('coverage>1 invalid', !normalizeEvidence({ coverage: 2 }).ok);
check('proto metric invalid', !normalizeEvidence(JSON.parse('{"metrics":[{"id":"__proto__","unit":"x","value":1}]}')).ok);
const evil = {}; Object.defineProperty(evil, 'source', { get: () => 'physical-device' });
check('getter rejected', !normalizeEvidence(evil).ok);
check('evidence defaults unknown', normalizeEvidence({}).evidence.source === 'unknown'
  && normalizeEvidence({}).evidence.durationMs === null);

// parseInputText: 합본 분리 / 단독 / 오류
const combined = parseInputText(JSON.stringify({ policy, evidence: full }));
check('combined split', combined.ok && combined.combined && combined.policy.id === 'qa1' && combined.evidence.source === 'physical-device');
check('single value', parseInputText('{"a":1}').value.a === 1);
check('bad json', !parseInputText('{nope').ok && !parseInputText('').ok);

// 대시보드: 단일 파일, 분리 입력, 미확인, 내보내기, 외부 리소스 없음
const html = readFileSync(new URL('../tools/device-qa-dashboard.html', import.meta.url), 'utf8');
check('dashboard separate panels', html.includes('승인 기준') && html.includes('측정 결과'));
check('dashboard file+paste', html.includes('type="file"') && html.includes('<textarea'));
check('dashboard unknown label', html.includes('미확인'));
check('dashboard export', html.includes('device-qa-report.json') && html.includes('finalPass:false'));
check('dashboard no external resources', !/src\s*=\s*"https?:|href\s*=\s*"https?:/.test(html));
check('dashboard no fabricated template values', html.includes("source:'unknown'") && html.includes('value:null'));

console.log(`device_qa_report_v90: ${pass} passed, ${fail} failed`);
if (failures.length) console.log('FAIL:', failures.join(' | '));
process.exit(fail ? 1 : 0);
