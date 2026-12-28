import { normalizeDashboardResult } from '../src/dungeon/dashboard_result_schema_v1.mjs';
const build = 'a'.repeat(40);
let n = 0; const check = (name, v) => { if (!v) throw Error(name); n++; };
const engine = (rows, extra = {}) => ({
  engine: 'Dark Salt Engine', build, manifestId: 'dark_salt_manifest',
  scope: 'isolated', authorized: false, productionApplied: false, rows, ...extra,
});
const row = (id, status = 'applied-isolated', extra = {}) => ({
  id, version: '1.0.0', layer: 1, status, reason: null, ...extra,
});
const autoplay = (steps, extra = {}) => ({
  schema: 'darksalt.autoplay.report.v1', runId: 'run1', buildId: build,
  deviceId: 'pc', scenarioId: 'v92', steps, ...extra,
});
const step = (id, index, outcome, extra = {}) => ({ id, index, outcome, ...extra });

{ const d = normalizeDashboardResult({ engineResult: engine([row('base')]),
  autoplayReport: autoplay([step('enter', 0, 'pass', { receiptId: 'r1',
    diagnostics: { coordBefore: { x: 0, y: 0 }, coordAfter: { x: 1, y: 0 },
      input: { kind: 'move', ack: true, receiptId: 'r1' },
      sim: { tickBefore: 1, tickAfter: 9, frozen: false } } })],
  { gpuTimer: { status: 'ok', invalidEnumCount: 0, samples: 10 } }) });
  check('build match unverified', d.link === 'build-match-unverified' && d.status === 'unverified-preview');
  check('no authority', !d.attested && !d.finalPass && !d.mergeAllowed && !d.authorized && !d.productionApplied);
  check('delta recomputed', d.autoplay.rows[0].diagnostics.coordDelta.x === 1);
  check('gpu reported only', d.autoplay.gpuPerformance === 'reported-unverified'); }
{ const d = normalizeDashboardResult({ engineResult: engine([row('base', 'hold', { reason: 'default-off' })]),
  autoplayReport: autoplay([step('village_move', 3, 'timeout', { reason: 'timeout',
    diagnostics: { blocker: 'tick-starved', coordBefore: { x: 0 }, coordAfter: { x: 0 },
      input: { kind: 'move', ack: false }, sim: { tickBefore: 5, tickAfter: 5, frozen: true },
      wallMs: 54400 } })], { gpuTimer: { status: 'error', invalidEnumCount: 61, samples: 0 } }) });
  check('timeout blocker preserved', d.autoplay.rows[0].diagnostics.blocker === 'tick-starved');
  check('gpu invalid enum unknown', d.autoplay.gpuPerformance === 'unknown');
  check('negative priority', d.status === 'timeout'); }
{ const d = normalizeDashboardResult({ autoplayReport: autoplay([
    step('skill', 6, 'pass'), step('attack', 7, 'pass', { receiptId: 'r2',
      diagnostics: { input: { kind: 'cast', ack: false }, sim: { tickBefore: 2, tickAfter: 2 } } })]) });
  check('receiptless pass unknown', d.autoplay.rows[0].outcome === 'unknown');
  check('frozen pass blocked', d.autoplay.rows[1].outcome === 'blocked');
  check('engine absent unlinked', d.link === 'unlinked'); }
{ const d = normalizeDashboardResult({ engineResult: engine([row('base')], { build: 'v92' }),
  autoplayReport: autoplay([step('enter', 0, 'pass', { receiptId: 'r1' })]) });
  check('version string no link', d.link === 'unlinked' && d.status === 'unknown'); }
{ const d = normalizeDashboardResult({ engineResult: engine([row('base')], { authorized: true }) });
  check('true claim invalid', d.status === 'invalid'); }
{ const evil = {}; Object.defineProperty(evil, 'engineResult', { get() { throw Error('getter'); } });
  check('getter not invoked as data', normalizeDashboardResult(evil).status === 'invalid'); }
{ const d = normalizeDashboardResult({ engineResult: engine([
    row('base', 'failed-quarantined', { failure: { key: 'k', stage: 'commit', reason: 'x', rollbackOk: false } })]) });
  check('quarantine preserved', d.status === 'failed-quarantined'
    && d.engine.rows[0].failure.rollbackOk === false); }
{ const d = normalizeDashboardResult({});
  check('empty unknown', d.status === 'unknown' && d.link === 'absent'); }
console.log('dashboard result schema QA: ' + n + ' PASS');
