// device_qa_autoplay_v1.mjs — 자동플레이 step 결과 + raw capture 병합 표시 DTO (v1.1)
// DOT 7998490291: buildId='v90'+buildExact:true 같은 버전 문자열 주장은 연결 근거가
// 아니다 — 양쪽 build가 실제 40 lowercase hex SHA이고 일치할 때만 linked-unverified.
// #644 autoplayReport의 summary/rawCaptureRef는 bounded 사본으로 보존한다.
// DOT 7997490773: MUSE 몫은 #638 단일 대시보드에 step 결과와 raw capture 합치기.
// CHOCO harness(실제 action/save 격리)와 ASTRA #643(실패/취소 증거 rehearsal)는
// 이 모듈이 구현하지 않는다 — 여기는 표시·병합 계약만이다.
// 원칙: 붙여넣은 JSON은 미검증이다. step pass 주장은 receipt 없으면 unknown 강등,
// 동일 run 연결은 ID 일관성일 뿐 진위 증명이 아니므로 최대 linked-unverified,
// attested/finalPass/mergeAllowed/authorized 항상 false, 전체 pass 표기 없음.
import {
  assertBounded, assertTextDepth, boundedCopy, isExactBuildSha, MAX_JSON_CHARS,
  AUTOPLAY_STEP_OUTCOMES, MAX_AUTOPLAY_STEPS,
} from './device_qa_report_v1.mjs';

export const MODULE_ID = 'device_qa_autoplay_v1';
export const MODULE_VERSION = '1.1.0';
export { isExactBuildSha };
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure',
  deps: Object.freeze(['device_qa_report_v1']),
});
export const AUTOPLAY_SCHEMA = 'darksalt.autoplay.report.v1';
export const MAX_STEPS = MAX_AUTOPLAY_STEPS;
export const STEP_OUTCOMES = AUTOPLAY_STEP_OUTCOMES;
export const STEP_LABEL = Object.freeze({
  pass: '미검증 step 완료 (통과·승인 아님)',
  fail: 'step 실패',
  unknown: 'unknown',
  timeout: 'timeout (blocked)',
  cancelled: 'cancelled',
  blocked: 'blocked',
});
export const LINK_LABEL = Object.freeze({
  'linked-unverified': 'run/build ID만 일치 · 미검증 병합 (동일 run 증명 아님)',
  unlinked: '연결 ID 부족 · unknown (추정 병합 안 함)',
  'identity-mismatch': 'ID 불일치 · 병합 차단 (분리 표시)',
  'no-capture': 'raw capture 없음 · unknown',
  invalid: '입력 오류',
  absent: '자동플레이 입력 없음 · unknown',
});

const str = (x) => typeof x === 'string' && x.length > 0 && x.length <= 128;
const optStr = (x) => (str(x) ? x : null);
const ms = (x) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null);
function own(o, k) {
  if (!o || typeof o !== 'object') throw Error('object');
  const d = Object.getOwnPropertyDescriptor(o, k);
  if (!d || !Object.hasOwn(d, 'value')) throw Error('field:' + k);
  return d.value;
}
function opt(o, k) {
  if (!o || typeof o !== 'object') return undefined;
  const d = Object.getOwnPropertyDescriptor(o, k);
  if (!d) return undefined;
  if (!Object.hasOwn(d, 'value')) throw Error('field:' + k);
  return d.value;
}
const freeze = (o) => Object.freeze(o);

const base = (link, reasons) => ({
  schema: 'device-qa-autoplay-display/v1', module: MODULE_ID, version: MODULE_VERSION,
  link, linkLabel: LINK_LABEL[link] || link,
  attested: false, finalPass: false, mergeAllowed: false, authorized: false,
  preview: true, identity: null, captureIdentity: null,
  claimedSummary: null, rawCaptureRef: null, embedded: false,
  rows: freeze([]),
  summary: freeze({ steps: 0, pass: 0, fail: 0, unknown: 0, timeout: 0,
    cancelled: 0, blocked: 0, conflicts: 0, gaps: 0, late: 0 }),
  reasons: freeze(reasons),
});

/** 자동플레이 보고서 정규화. 실패 시 link:'invalid' DTO (throw 없음). */
export function normalizeAutoplay(raw) {
  try {
    assertBounded(raw);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('report');
    if (own(raw, 'schema') !== AUTOPLAY_SCHEMA) throw Error('schema');
    for (const k of ['attested', 'finalPass', 'mergeAllowed', 'authorized']) {
      if (opt(raw, k) !== undefined && opt(raw, k) !== false) throw Error('claim:' + k);
    }
    const rawCaptureRefRaw = opt(raw, 'rawCaptureRef');
    if (!(rawCaptureRefRaw === undefined || rawCaptureRefRaw === null
      || typeof rawCaptureRefRaw === 'string'
      || (typeof rawCaptureRefRaw === 'object' && !Array.isArray(rawCaptureRefRaw)))) {
      throw Error('rawCaptureRef');
    }
    const summaryRaw = opt(raw, 'summary');
    if (!(summaryRaw === undefined || summaryRaw === null
      || (typeof summaryRaw === 'object' && !Array.isArray(summaryRaw)))) throw Error('summary');
    // identity는 top-level 우선, 없으면 rawCaptureRef 객체의 주장값을 쓴다(둘 다 미검증).
    const ref = rawCaptureRefRaw && typeof rawCaptureRefRaw === 'object' ? rawCaptureRefRaw : null;
    const idField = (k) => optStr(opt(raw, k)) ?? (ref ? optStr(opt(ref, k)) : null);
    const identity = freeze({
      runId: idField('runId'), attemptId: idField('attemptId'),
      buildId: idField('buildId'), deviceId: idField('deviceId'),
      scenarioId: idField('scenarioId'),
    });
    const rawSteps = own(raw, 'steps');
    if (!Array.isArray(rawSteps)) throw Error('steps');
    const n = own(rawSteps, 'length');
    if (!Number.isSafeInteger(n) || n > MAX_STEPS) throw Error('steps-length');
    const reasons = [];
    const seen = new Map();
    let conflicts = 0;
    const rows = [];
    for (let i = 0; i < n; i++) {
      const s = own(rawSteps, String(i));
      if (!s || typeof s !== 'object' || Array.isArray(s)) throw Error('step:' + i);
      const id = own(s, 'id');
      const index = own(s, 'index');
      const claimed = own(s, 'outcome');
      if (!str(id) || !Number.isSafeInteger(index) || index < 0 || index >= MAX_STEPS
        || !STEP_OUTCOMES.includes(claimed)) throw Error('step-fields:' + i);
      const receiptId = optStr(opt(s, 'receiptId'));
      let outcome = claimed;
      const rowReasons = [];
      if (claimed === 'pass' && !receiptId) {
        outcome = 'unknown'; rowReasons.push('pass-without-receipt');
      }
      const prev = seen.get(id);
      if (prev) {
        conflicts++;
        prev.outcome = 'blocked'; prev.reasons.push('duplicate-step');
        outcome = 'blocked'; rowReasons.push('duplicate-step');
      }
      const row = {
        id, index, outcome, claimedOutcome: claimed, receiptId,
        required: opt(s, 'required') !== false,
        startedAtMs: ms(opt(s, 'startedAtMs')), endedAtMs: ms(opt(s, 'endedAtMs')),
        reason: optStr(opt(s, 'reason')), late: false, reasons: rowReasons,
      };
      if (row.startedAtMs !== null && row.endedAtMs !== null
        && row.endedAtMs < row.startedAtMs) {
        row.outcome = 'blocked'; row.reasons.push('time-reversed');
      }
      if (!prev) seen.set(id, row);
      rows.push(row);
    }
    rows.sort((a, b) => a.index - b.index || (a.id < b.id ? -1 : 1));
    { const byIndex=new Map(), byReceipt=new Map();
      for(const r of rows){
        for(const [map,key] of [[byIndex,r.index],[byReceipt,r.receiptId]]){
          if(key===null||key===undefined) continue;
          const prev=map.get(key);
          if(prev){ conflicts++; prev.outcome='blocked'; prev.reasons.push('duplicate-index-or-receipt');
            r.outcome='blocked'; r.reasons.push('duplicate-index-or-receipt'); }
          else map.set(key,r); } } }
    // index gap: 선행 누락이면 후행 완료 주장은 blocked로 보류한다.
    let gaps = 0;
    const present = new Set(rows.map((r) => r.index));
    const maxIndex = rows.length ? rows[rows.length - 1].index : -1;
    for (let i = 0; i <= maxIndex; i++) if (!present.has(i)) gaps++;
    if (gaps > 0) {
      reasons.push('step-index-gap');
      for (const r of rows) if (r.outcome === 'pass') {
        r.outcome = 'blocked'; r.reasons.push('preceding-step-missing');
      }
    }
    // 종단 실패 뒤 도착한 완료 주장은 late로 격리, 판정을 뒤집지 않는다.
    let terminal = false; let late = 0;
    for (const r of rows) {
      if (terminal && r.outcome === 'pass') {
        r.late = true; r.outcome = 'blocked'; r.reasons.push('late-after-terminal'); late++;
      }
      if (['fail', 'timeout', 'cancelled', 'blocked'].includes(r.outcome) || (r.required && r.outcome==='unknown')) terminal = true;
    }
    const summary = { steps: rows.length, pass: 0, fail: 0, unknown: 0, timeout: 0,
      cancelled: 0, blocked: 0, conflicts, gaps, late };
    for (const r of rows) summary[r.outcome]++;
    return freeze({
      ...base('unlinked', reasons), identity,
      claimedSummary: summaryRaw ? boundedCopy(summaryRaw) : null,
      rawCaptureRef: rawCaptureRefRaw === undefined || rawCaptureRefRaw === null
        ? null : boundedCopy(rawCaptureRefRaw),
      rows: freeze(rows.map((r) => freeze({
        ...r, outcomeLabel: STEP_LABEL[r.outcome], reasons: freeze(r.reasons),
      }))),
      summary: freeze(summary),
    });
  } catch (e) {
    return freeze(base('invalid', ['invalid-autoplay:' + String((e && e.message) || e)]));
  }
}

/**
 * step DTO + raw capture identity 병합 판정(표시 전용).
 * capture: { runId, buildId, buildExact, deviceId, scenarioId } | null
 * (#635 provenance에서는 render.runId / build.value·exact만 얻을 수 있다.)
 * runId 일치 + 양쪽 build가 실제 40 lowercase hex SHA로 일치하고 capture가
 * exact일 때만 linked-unverified('v90' 같은 버전 문자열은 exact 주장이 있어도
 * 연결 불가). 하나라도 어긋나면 identity-mismatch로 분리 표시하고,
 * 부족하면 unlinked(추정 병합 금지).
 */
export function mergeAutoplayWithCapture(autoplayRaw, capture) {
  try { return mergeInner(autoplayRaw, capture); }
  catch { return freeze(base('invalid', ['invalid-capture-identity'])); }
}
function mergeInner(autoplayRaw, capture) {
  const dto = normalizeAutoplay(autoplayRaw);
  if (dto.link === 'invalid') return dto;
  if (!capture || typeof capture !== 'object') {
    return freeze({ ...dto, link: 'no-capture', linkLabel: LINK_LABEL['no-capture'] });
  }
  const cap = freeze({
    runId: optStr(opt(capture, 'runId')), buildId: optStr(opt(capture, 'buildId')),
    buildExact: opt(capture, 'buildExact') === true,
    deviceId: optStr(opt(capture, 'deviceId')),
    scenarioId: optStr(opt(capture, 'scenarioId')),
    attemptId: optStr(opt(capture, 'attemptId')),
  });
  const id = dto.identity;
  const pairs = [['runId', id.runId, cap.runId], ['buildId', id.buildId, cap.buildId],
    ['deviceId', id.deviceId, cap.deviceId], ['scenarioId', id.scenarioId, cap.scenarioId],
    ['attemptId', id.attemptId, cap.attemptId]];
  const reasons = [...dto.reasons];
  const captureMismatch = opt(capture, 'mismatchReasons');
  if (Array.isArray(captureMismatch)) {
    for (const m of captureMismatch.slice(0, 16)) {
      if (typeof m === 'string' && m.length <= 128) reasons.push('capture-identity-mismatch:' + m);
    }
  }
  let link;
  if (reasons.some((r) => r.startsWith('capture-identity-mismatch:'))
    || pairs.some(([, a, b]) => a && b && a !== b)) {
    link = 'identity-mismatch'; reasons.push('capture-identity-mismatch');
  } else if (dto.summary.steps > 0
    && !(id.deviceId && !cap.deviceId) && !(id.scenarioId && !cap.scenarioId) && !(id.attemptId && !cap.attemptId)
    && id.runId && cap.runId && id.runId === cap.runId
    && isExactBuildSha(id.buildId) && isExactBuildSha(cap.buildId)
    && id.buildId === cap.buildId && cap.buildExact) {
    link = 'linked-unverified';
  } else {
    link = 'unlinked';
    if (cap.buildId && !cap.buildExact) reasons.push('capture-build-not-exact');
    if ((id.buildId && !isExactBuildSha(id.buildId))
      || (cap.buildId && !isExactBuildSha(cap.buildId))) reasons.push('build-id-not-exact-sha');
    if (!id.buildId || !cap.buildId) reasons.push('build-id-missing');
    if (!id.runId || !cap.runId) reasons.push('run-id-missing');
    if (dto.summary.steps === 0) reasons.push('no-steps');
    if ((id.deviceId && !cap.deviceId) || (id.scenarioId && !cap.scenarioId) || (id.attemptId && !cap.attemptId))
      reasons.push('unverifiable-identity-claim');
  }
  return freeze({ ...dto, link, linkLabel: LINK_LABEL[link],
    captureIdentity: cap, reasons: freeze(reasons) });
}

/** 붙여넣은 자동플레이 JSON 텍스트 → 병합 DTO. captureIdentity는 선택. */
export function previewAutoplayText(text, captureIdentity = null) {
  try {
    if (typeof text !== 'string' || !text.trim()) {
      return freeze(base('absent', []));
    }
    if (text.length > MAX_JSON_CHARS) return freeze(base('invalid', ['too-large']));
    assertTextDepth(text);
    let data;
    try { data = JSON.parse(text); } catch { return freeze(base('invalid', ['json-parse'])); }
    return mergeAutoplayWithCapture(data, captureIdentity);
  } catch {
    return freeze(base('invalid', ['invalid-autoplay']));
  }
}

/** #635 provenance → capture identity (주장값, 판정 근거 아님). */
export function captureIdentityFromProvenance(provenance) {
  try { return captureIdentityInner(provenance); } catch { return null; }
}
function captureIdentityInner(provenance) {
  if (!provenance || typeof provenance !== 'object') return null;
  const render = opt(provenance, 'render');
  const build = opt(provenance, 'build');
  const devRun = render && typeof render === 'object' ? optStr(opt(render, 'runId')) : null;
  const devBuild = build && typeof build === 'object' ? optStr(opt(build, 'value')) : null;
  const devExact = build && typeof build === 'object' ? opt(build, 'exact') === true : null;
  // #644 combined wrapper provenance가 devqa provenance와 다르면 연결을 차단한다.
  const mismatchReasons = [];
  const combined = opt(provenance, 'combined');
  const wrapper = combined && typeof combined === 'object'
    ? opt(combined, 'wrapperProvenance') : null;
  let wrapRun = null; let wrapBuild = null; let wrapExact = null;
  if (wrapper && typeof wrapper === 'object') {
    const wRender = opt(wrapper, 'render'); const wBuild = opt(wrapper, 'build');
    wrapRun = wRender && typeof wRender === 'object' ? optStr(opt(wRender, 'runId')) : null;
    wrapBuild = wBuild && typeof wBuild === 'object' ? optStr(opt(wBuild, 'value')) : null;
    wrapExact = wBuild && typeof wBuild === 'object' ? opt(wBuild, 'exact') === true : null;
    if (devRun && wrapRun && devRun !== wrapRun) mismatchReasons.push('wrapper-runId');
    if (devBuild && wrapBuild && devBuild !== wrapBuild) mismatchReasons.push('wrapper-build');
  }
  if (combined && typeof combined === 'object' && Array.isArray(opt(combined, 'identityMismatches'))) {
    for (const m of opt(combined, 'identityMismatches').slice(0, 16)) {
      if (typeof m === 'string' && !mismatchReasons.includes(m)) mismatchReasons.push(m);
    }
  }
  // exact는 있는 쪽 주장이 모두 exact일 때만 인정한다(한쪽이라도 아니면 보수적).
  const exactClaims = [devExact, wrapExact].filter((x) => x !== null);
  return freeze({
    runId: devRun ?? wrapRun,
    buildId: devBuild ?? wrapBuild,
    buildExact: exactClaims.length > 0 && exactClaims.every(Boolean),
    deviceId: null, scenarioId: null,
    mismatchReasons: freeze(mismatchReasons),
  });
}
