// dashboard_result_schema_v1.mjs — #692 엔진 결과 + 자동플레이 관측 → 대시보드 DTO 계약 v1
// 순수 로직/메타데이터만. 자동플레이 실행·GPU 측정·본편 배선은 구현하지 않는다.
// 원칙: 붙여넣은 결과는 미검증. attested/finalPass/mergeAllowed/authorized/
// productionApplied는 항상 false. 미측정은 null/unknown이며 0으로 채우지 않는다.
// 연결은 양쪽 build가 실제 40 lowercase hex SHA로 일치할 때만 build-match-unverified
// (동일 run 증명 아님). build 불일치/버전 문자열은 병합 차단·분리 표시.
export const MODULE_ID = 'dashboard_result_schema_v1';
export const MODULE_VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const DASHBOARD_RESULT_SCHEMA = 'darksalt.dashboard.result.v1';
export const ENGINE_ROW_STATUSES = Object.freeze([
  'candidate', 'already-applied', 'not-requested', 'hold',
  'applied-isolated', 'failed-rolled-back', 'failed-quarantined',
]);
export const STEP_OUTCOMES = Object.freeze([
  'pass', 'fail', 'unknown', 'timeout', 'cancelled', 'blocked',
]);
// #670 skill + 마을 이동 관측 blocker. timeout 하나로 뭉개지 않는다.
export const STEP_BLOCKERS = Object.freeze([
  'debug', 'frozen', 'no-target', 'out-of-range', 'cast-rejected',
  'cast-throws', 'receipt-unchanged', 'input-no-ack', 'coord-unchanged',
  'tick-starved', 'unknown',
]);
export const MAX_ENGINE_ROWS = 256;
export const MAX_STEPS = 64;

const idOk = (x) => typeof x === 'string' && /^[a-z][a-z0-9_]{1,63}$/.test(x)
  && !['constructor', 'prototype', '__proto__'].includes(x);
const strOk = (x, max = 128) => typeof x === 'string' && x.length > 0 && x.length <= max;
const shaOk = (x) => typeof x === 'string' && /^[0-9a-f]{40}$/.test(x);
const verOk = (x) => typeof x === 'string' && /^[0-9]+\.[0-9]+\.[0-9]+$/.test(x) && x.length <= 32;
const numOk = (x, max = 1e9) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= max;
const freeze = (o) => Object.freeze(o);

function own(o, k) {
  if (!o || typeof o !== 'object') throw Error('object');
  const d = Object.getOwnPropertyDescriptor(o, k);
  if (!d || !Object.hasOwn(d, 'value')) throw Error('field:' + k);
  return d.value;
}
function opt(o, k) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return undefined;
  const d = Object.getOwnPropertyDescriptor(o, k);
  if (!d) return undefined;
  if (!Object.hasOwn(d, 'value')) throw Error('field:' + k);
  return d.value;
}
function list(a, max, name) {
  if (!Array.isArray(a)) throw Error(name);
  const n = own(a, 'length');
  if (!Number.isSafeInteger(n) || n > max) throw Error(name + '-length');
  return Array.from({ length: n }, (_, i) => own(a, String(i)));
}
function noTrueClaims(raw) {
  for (const k of ['attested', 'finalPass', 'mergeAllowed', 'authorized', 'productionApplied']) {
    const v = opt(raw, k);
    if (v !== undefined && v !== false) throw Error('claim:' + k);
  }
}
const optNum = (v) => (numOk(v) ? v : null);
const optStr = (v, max = 128) => (strOk(v, max) ? v : null);

function coord(raw) {
  if (raw === undefined || raw === null) return null;
  const x = optNum(opt(raw, 'x')); const y = optNum(opt(raw, 'y'));
  const z = optNum(opt(raw, 'z'));
  if (x === null && y === null && z === null) return null;
  return freeze({ x, y, z });
}
function diagnostics(raw, rowReasons) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) throw Error('diagnostics');
  const blockerRaw = opt(raw, 'blocker');
  const blocker = STEP_BLOCKERS.includes(blockerRaw) ? blockerRaw : null;
  if (blockerRaw !== undefined && blockerRaw !== null && blocker === null) {
    rowReasons.push('blocker-unrecognized');
  }
  const before = coord(opt(raw, 'coordBefore'));
  const after = coord(opt(raw, 'coordAfter'));
  let delta = null;
  if (before && after) {
    const d = (a, b) => (a === null || b === null ? null : b - a);
    delta = freeze({ x: d(before.x, after.x), y: d(before.y, after.y), z: d(before.z, after.z) });
    const claimed = coord(opt(raw, 'coordDelta'));
    if (claimed) {
      for (const k of ['x', 'y', 'z']) {
        if (claimed[k] !== null && delta[k] !== null
          && Math.abs(claimed[k] - delta[k]) > 1e-6) rowReasons.push('coord-delta-mismatch');
      }
    }
  }
  const inputRaw = opt(raw, 'input');
  const input = inputRaw && typeof inputRaw === 'object' && !Array.isArray(inputRaw)
    ? freeze({
      kind: optStr(opt(inputRaw, 'kind'), 64),
      ack: opt(inputRaw, 'ack') === true ? true
        : opt(inputRaw, 'ack') === false ? false : null,
      receiptId: optStr(opt(inputRaw, 'receiptId')),
    }) : null;
  const simRaw = opt(raw, 'sim');
  const sim = simRaw && typeof simRaw === 'object' && !Array.isArray(simRaw)
    ? freeze({
      tickBefore: optNum(opt(simRaw, 'tickBefore')),
      tickAfter: optNum(opt(simRaw, 'tickAfter')),
      frozen: opt(simRaw, 'frozen') === true ? true
        : opt(simRaw, 'frozen') === false ? false : null,
    }) : null;
  return freeze({
    blocker, coordBefore: before, coordAfter: after, coordDelta: delta,
    input, sim,
    wallMs: optNum(opt(raw, 'wallMs')), simMs: optNum(opt(raw, 'simMs')),
    distance: optNum(opt(raw, 'distance')),
    mp: optNum(opt(raw, 'mp')), cooldownMs: optNum(opt(raw, 'cooldownMs')),
    attempts: Number.isSafeInteger(opt(raw, 'attempts')) && opt(raw, 'attempts') >= 0
      ? opt(raw, 'attempts') : null,
    lastObservedAtMs: optNum(opt(raw, 'lastObservedAtMs')),
  });
}

function engineSection(raw) {
  if (raw === undefined || raw === null) return null;
  noTrueClaims(raw);
  const build = own(raw, 'build');
  const manifestId = own(raw, 'manifestId');
  if (!strOk(build, 128) || !idOk(manifestId)) throw Error('engine-identity');
  if (opt(raw, 'scope') !== undefined && opt(raw, 'scope') !== 'isolated') {
    throw Error('engine-scope');
  }
  const seen = new Set();
  const rows = list(own(raw, 'rows'), MAX_ENGINE_ROWS, 'engine-rows').map((r) => {
    const id = own(r, 'id'); const version = own(r, 'version');
    const layer = own(r, 'layer'); const status = own(r, 'status');
    if (!idOk(id) || seen.has(id) || !verOk(version)
      || !Number.isInteger(layer) || layer < 1 || layer > 5
      || !ENGINE_ROW_STATUSES.includes(status)) throw Error('engine-row');
    seen.add(id);
    const failureRaw = opt(r, 'failure');
    const failure = failureRaw && typeof failureRaw === 'object' && !Array.isArray(failureRaw)
      ? freeze({
        key: optStr(opt(failureRaw, 'key'), 256),
        stage: optStr(opt(failureRaw, 'stage'), 64),
        reason: optStr(opt(failureRaw, 'reason'), 256),
        rollbackOk: opt(failureRaw, 'rollbackOk') === true ? true
          : opt(failureRaw, 'rollbackOk') === false ? false : null,
      }) : null;
    return freeze({
      id, version, layer, status,
      reason: optStr(opt(r, 'reason'), 128), failure,
    });
  });
  const summary = { rows: rows.length };
  for (const s of ENGINE_ROW_STATUSES) summary[s] = rows.filter((r) => r.status === s).length;
  // 보수 상태: 격리 실패 > 롤백 실패 > hold > 후보 > 격리 적용 주장 > 없음.
  // applied-isolated는 본편 적용·승인이 아니다.
  const status = summary['failed-quarantined'] > 0 ? 'failed-quarantined'
    : summary['failed-rolled-back'] > 0 ? 'failed-rolled-back'
      : summary.hold > 0 ? 'hold'
        : summary.candidate > 0 ? 'candidate'
          : rows.length > 0 ? 'reported-isolated' : 'unknown';
  return freeze({
    build, buildExact: shaOk(build), manifestId, scope: 'isolated',
    status, rows: freeze(rows), summary: freeze(summary),
  });
}

function autoplaySection(raw) {
  if (raw === undefined || raw === null) return null;
  noTrueClaims(raw);
  if (opt(raw, 'schema') !== undefined
    && opt(raw, 'schema') !== 'darksalt.autoplay.report.v1') throw Error('autoplay-schema');
  const build = optStr(opt(raw, 'buildId') ?? opt(raw, 'build'), 128);
  const seen = new Set();
  const rows = list(own(raw, 'steps'), MAX_STEPS, 'steps').map((s) => {
    const id = own(s, 'id'); const index = own(s, 'index');
    const claimed = own(s, 'outcome');
    if (!strOk(id) || seen.has(id) || !Number.isSafeInteger(index)
      || index < 0 || index >= MAX_STEPS || !STEP_OUTCOMES.includes(claimed)) {
      throw Error('step-fields');
    }
    seen.add(id);
    const reasons = [];
    const receiptId = optStr(opt(s, 'receiptId'));
    const diag = diagnostics(opt(s, 'diagnostics'), reasons);
    let outcome = claimed;
    if (claimed === 'pass' && !receiptId) { outcome = 'unknown'; reasons.push('pass-without-receipt'); }
    if (claimed === 'pass' && diag) {
      if (diag.input && diag.input.ack !== true) { outcome = 'unknown'; reasons.push('pass-without-input-ack'); }
      if (diag.sim && (diag.sim.frozen === true
        || (diag.sim.tickBefore !== null && diag.sim.tickAfter !== null
          && diag.sim.tickAfter <= diag.sim.tickBefore))) {
        outcome = 'blocked'; reasons.push('pass-but-sim-not-advanced');
      }
      if (diag.coordDelta && ['x', 'y', 'z'].every(
        (k) => diag.coordDelta[k] === null || diag.coordDelta[k] === 0)
        && diag.blocker === 'coord-unchanged') {
        outcome = 'blocked'; reasons.push('pass-but-coord-unchanged');
      }
    }
    if (['fail', 'timeout', 'blocked'].includes(claimed) && (!diag || !diag.blocker)) {
      reasons.push('failure-blocker-unknown');
    }
    return freeze({
      id, index, outcome, claimedOutcome: claimed, receiptId,
      required: opt(s, 'required') !== false,
      reason: optStr(opt(s, 'reason'), 256),
      diagnostics: diag, reasons: freeze(reasons),
    });
  }).sort((a, b) => a.index - b.index);
  const gpuRaw = opt(raw, 'gpuTimer');
  const gpuTimer = gpuRaw && typeof gpuRaw === 'object' && !Array.isArray(gpuRaw)
    ? freeze({
      status: ['ok', 'unknown', 'error'].includes(opt(gpuRaw, 'status'))
        ? opt(gpuRaw, 'status') : 'unknown',
      invalidEnumCount: Number.isSafeInteger(opt(gpuRaw, 'invalidEnumCount'))
        && opt(gpuRaw, 'invalidEnumCount') >= 0 ? opt(gpuRaw, 'invalidEnumCount') : null,
      samples: Number.isSafeInteger(opt(gpuRaw, 'samples')) && opt(gpuRaw, 'samples') >= 0
        ? opt(gpuRaw, 'samples') : null,
    }) : null;
  const gpuUnknown = !gpuTimer || gpuTimer.status !== 'ok'
    || (gpuTimer.invalidEnumCount ?? 0) > 0 || !gpuTimer.samples;
  const summary = { steps: rows.length };
  for (const o of STEP_OUTCOMES) summary[o] = rows.filter((r) => r.outcome === o).length;
  const status = summary.fail > 0 ? 'failed'
    : summary.timeout > 0 ? 'timeout'
      : summary.cancelled > 0 ? 'cancelled'
        : summary.blocked > 0 ? 'blocked'
          : summary.unknown > 0 || rows.length === 0 ? 'unknown'
            : 'unverified-preview';
  return freeze({
    runId: optStr(opt(raw, 'runId')), build, buildExact: shaOk(build),
    deviceId: optStr(opt(raw, 'deviceId')), scenarioId: optStr(opt(raw, 'scenarioId')),
    status, rows: freeze(rows), summary: freeze(summary),
    gpuTimer, gpuPerformance: gpuUnknown ? 'unknown' : 'reported-unverified',
  });
}

const base = (status, reasons) => freeze({
  schema: DASHBOARD_RESULT_SCHEMA, module: MODULE_ID, version: MODULE_VERSION,
  status, link: 'absent', engine: null, autoplay: null,
  attested: false, finalPass: false, mergeAllowed: false,
  authorized: false, productionApplied: false, preview: true,
  reasons: freeze(reasons),
});

/**
 * { engineResult?, autoplayReport? } → 대시보드 DTO. throw 없음.
 * 어느 한쪽만 있어도 표시하되 link는 unknown/absent로 남긴다.
 */
export function normalizeDashboardResult(raw) {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('input');
    noTrueClaims(raw);
    const engine = engineSection(opt(raw, 'engineResult'));
    const autoplay = autoplaySection(opt(raw, 'autoplayReport'));
    if (!engine && !autoplay) return base('unknown', ['no-input']);
    const reasons = [];
    let link = 'absent';
    if (engine && autoplay) {
      if (engine.buildExact && autoplay.buildExact && engine.build === autoplay.build) {
        link = 'build-match-unverified';
      } else if (engine.buildExact && autoplay.buildExact) {
        link = 'identity-mismatch'; reasons.push('build-mismatch');
      } else {
        link = 'unlinked'; reasons.push('build-not-exact-sha');
      }
    } else {
      link = 'unlinked'; reasons.push(engine ? 'autoplay-absent' : 'engine-absent');
    }
    const negative = [engine?.status, autoplay?.status];
    const status = negative.includes('failed-quarantined') ? 'failed-quarantined'
      : negative.some((s) => ['failed-rolled-back', 'failed'].includes(s)) ? 'failed'
        : negative.includes('timeout') ? 'timeout'
          : negative.some((s) => ['hold', 'blocked'].includes(s)) || link === 'identity-mismatch'
            ? 'blocked'
            : negative.some((s) => ['candidate', 'unknown', 'cancelled'].includes(s))
              || link !== 'build-match-unverified' ? 'unknown'
              : 'unverified-preview';
    return freeze({
      ...base(status, reasons), link, engine, autoplay,
    });
  } catch (e) {
    return base('invalid', ['invalid:' + String((e && e.message) || e).slice(0, 128)]);
  }
}
