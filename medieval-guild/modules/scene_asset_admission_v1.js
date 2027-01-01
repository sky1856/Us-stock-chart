// scene_asset_admission_v1.js — pure logic, verified/applied=false
// Binds catalog caution gate (#1022) -> prop placement (#1021) -> asset
// load contract (#1016) for ONE scene attempt. Every stage report must
// carry the same sceneId, host sceneToken, planId/planDigest, generation,
// catalogDigest and attemptId as the top-level request, so a report from
// another scene (even at the same generation), an older attempt, or a
// different plan can never be reused here. Tokens/digests are identifiers
// for binding only, not authentication; the host must issue sceneToken /
// attemptId / load receiptId and verify them against its own ledger
// (#1016 retry claim/result is still HOLD, so no ready claim is trusted
// beyond this binding check).
// Preflight (load.phase='plan') is NOT admission: admit=true only with an
// actual load readback (phase ready/ready_degraded) whose receiptId,
// required-loaded set and fallback set match the plan exactly.
// Host wiring/render/device are separate (CHOCO scope).
export const VERSION = '1.1.0';
const ID_RE = /^[a-z0-9][a-z0-9_-]{0,127}$/;
const DIGEST_RE = /^[0-9a-f]{8,64}$/;
const MAX_IDS = 1024;

function bad(msg) {
  return { ok: false, admit: false, preflight: false, ready: false, error: msg, digest: null, verified: false, applied: false };
}

// Snapshot a plain data object through own descriptors with an EXACT field
// set: getters, symbols, non-enumerable, inherited, missing and extra
// fields are rejected, never invoked.
function snap(o, allowed) {
  if (!o || typeof o !== 'object') return null;
  let proto, descs, isArr;
  try { isArr = Array.isArray(o); proto = Object.getPrototypeOf(o); descs = Object.getOwnPropertyDescriptors(o); }
  catch { return null; }
  if (isArr) return null;
  if (proto !== Object.prototype && proto !== null) return null;
  const keys = Reflect.ownKeys(descs);
  if (keys.length !== allowed.length) return null;
  const out = {};
  for (const k of keys) {
    if (typeof k !== 'string' || !allowed.includes(k)) return null;
    const d = descs[k];
    if (!d.enumerable || !('value' in d)) return null;
    out[k] = d.value;
  }
  for (const k of allowed) if (!(k in out)) return null;
  return out;
}

// Snapshot an ID array through own descriptors only. Index getters,
// sparse holes, extra/symbol keys (incl. a custom Symbol.iterator),
// non-enumerable elements and non-Array prototypes are rejected without
// invoking any getter or iterator trap.
function idSet(v, { allowEmpty = false } = {}) {
  let proto, descs;
  try {
    if (!Array.isArray(v)) return null;
    proto = Object.getPrototypeOf(v);
    descs = Object.getOwnPropertyDescriptors(v);
  } catch { return null; }
  if (proto !== Array.prototype) return null;
  const lenDesc = descs.length;
  if (!lenDesc || !('value' in lenDesc) || !Number.isSafeInteger(lenDesc.value)) return null;
  const len = lenDesc.value;
  if (len > MAX_IDS || (!allowEmpty && len === 0)) return null;
  const keys = Reflect.ownKeys(descs);
  if (keys.length !== len + 1) return null; // indices + length, nothing else
  const s = new Set();
  for (let i = 0; i < len; i++) {
    const d = descs[String(i)];
    if (!d || !d.enumerable || !('value' in d)) return null;
    const id = d.value;
    if (typeof id !== 'string' || !ID_RE.test(id) || s.has(id)) return null;
    s.add(id);
  }
  return s;
}

const BIND = ['sceneId', 'sceneToken', 'planId', 'planDigest', 'attemptId', 'catalogDigest', 'generation', 'digest'];
function stage(v, fields) {
  const s = snap(v, [...BIND, ...fields]);
  if (!s) return null;
  if (typeof s.sceneId !== 'string' || !ID_RE.test(s.sceneId)) return null;
  if (typeof s.sceneToken !== 'string' || !ID_RE.test(s.sceneToken)) return null;
  if (typeof s.planId !== 'string' || !ID_RE.test(s.planId)) return null;
  if (typeof s.attemptId !== 'string' || !ID_RE.test(s.attemptId)) return null;
  for (const k of ['digest', 'catalogDigest', 'planDigest']) {
    if (typeof s[k] !== 'string' || !DIGEST_RE.test(s[k])) return null;
  }
  if (!Number.isSafeInteger(s.generation) || s.generation < 1) return null;
  return s;
}

export function evaluateSceneAssetAdmission(input) {
  const top = snap(input, ['sceneId', 'sceneToken', 'planId', 'planDigest', 'attemptId',
    'generation', 'catalogDigest', 'loadReceiptId', 'caution', 'placement', 'load']);
  if (!top) return bad('input_invalid');
  const { sceneId, sceneToken, planId, planDigest, attemptId, generation, catalogDigest, loadReceiptId } = top;
  if (typeof sceneId !== 'string' || !ID_RE.test(sceneId)) return bad('scene_id_invalid');
  if (typeof sceneToken !== 'string' || !ID_RE.test(sceneToken)) return bad('scene_token_invalid');
  if (typeof planId !== 'string' || !ID_RE.test(planId)) return bad('plan_id_invalid');
  if (typeof attemptId !== 'string' || !ID_RE.test(attemptId)) return bad('attempt_id_invalid');
  if (typeof planDigest !== 'string' || !DIGEST_RE.test(planDigest)) return bad('plan_digest_invalid');
  if (!Number.isSafeInteger(generation) || generation < 1) return bad('generation_invalid');
  if (typeof catalogDigest !== 'string' || !DIGEST_RE.test(catalogDigest)) return bad('catalog_digest_invalid');
  if (loadReceiptId !== null && (typeof loadReceiptId !== 'string' || !ID_RE.test(loadReceiptId))) {
    return bad('load_receipt_invalid');
  }

  const caution = stage(top.caution, ['placeIds', 'quarantinedIds', 'blockedIds']);
  const placement = stage(top.placement, ['placedIds', 'violationCount']);
  const load = stage(top.load, ['phase', 'requiredIds', 'optionalIds',
    'requiredLoadedIds', 'optionalLoadedIds', 'fallbackIds', 'receiptId']);
  if (!caution) return bad('caution_stage_invalid');
  if (!placement) return bad('placement_stage_invalid');
  if (!load) return bad('load_stage_invalid');

  // Every stage must be a report for THIS scene attempt and plan: same
  // scene, token, plan, attempt, catalog and generation. A same-generation
  // report from another scene or a stale attempt never binds.
  const bind = { sceneId, sceneToken, planId, planDigest, attemptId, catalogDigest, generation };
  for (const [name, s] of [['caution', caution], ['placement', placement], ['load', load]]) {
    for (const k of Object.keys(bind)) {
      if (s[k] !== bind[k]) return bad(name + '_' + k + '_mismatch');
    }
  }

  const place = idSet(caution.placeIds);
  const quarantined = idSet(caution.quarantinedIds, { allowEmpty: true });
  const blocked = idSet(caution.blockedIds, { allowEmpty: true });
  const placed = idSet(placement.placedIds);
  const required = idSet(load.requiredIds);
  const optional = idSet(load.optionalIds, { allowEmpty: true });
  const reqLoaded = idSet(load.requiredLoadedIds, { allowEmpty: true });
  const optLoaded = idSet(load.optionalLoadedIds, { allowEmpty: true });
  const fallback = idSet(load.fallbackIds, { allowEmpty: true });
  if (!place) return bad('place_ids_invalid');
  if (!quarantined || !blocked) return bad('quarantine_ids_invalid');
  if (!placed) return bad('placed_ids_invalid');
  if (!required || !optional) return bad('load_ids_invalid');
  if (!reqLoaded || !optLoaded || !fallback) return bad('load_readback_ids_invalid');
  if (!Number.isSafeInteger(placement.violationCount) || placement.violationCount !== 0) {
    return bad('placement_violations_present');
  }

  for (const id of quarantined) if (place.has(id) || blocked.has(id)) return bad('caution_verdict_overlap:' + id);
  for (const id of blocked) if (place.has(id)) return bad('caution_verdict_overlap:' + id);
  for (const id of placed) {
    if (quarantined.has(id) || blocked.has(id)) return bad('quarantined_placed:' + id);
    if (!place.has(id)) return bad('placed_not_gate_approved:' + id);
  }
  for (const id of required) {
    if (optional.has(id)) return bad('load_required_optional_overlap:' + id);
    if (!placed.has(id)) return bad('required_not_placed:' + id);
  }
  for (const id of optional) if (!placed.has(id)) return bad('optional_not_placed:' + id);
  for (const id of placed) if (!required.has(id) && !optional.has(id)) return bad('placed_not_in_load_plan:' + id);

  // Phase separation: a load PLAN is preflight only. Admission requires an
  // actual ready readback bound by receiptId to this attempt.
  const phase = load.phase;
  if (!['plan', 'ready', 'ready_degraded', 'blocked'].includes(phase)) return bad('load_phase_invalid');
  if (phase === 'blocked') return bad('load_blocked');
  if (phase === 'plan') {
    if (load.receiptId !== null || loadReceiptId !== null) return bad('plan_receipt_must_be_null');
    if (reqLoaded.size || optLoaded.size || fallback.size) return bad('plan_readback_must_be_empty');
  } else {
    if (typeof load.receiptId !== 'string' || !ID_RE.test(load.receiptId)) return bad('load_receipt_invalid');
    if (load.receiptId !== loadReceiptId) return bad('load_receipt_mismatch');
    for (const id of reqLoaded) if (!required.has(id)) return bad('required_loaded_not_in_plan:' + id);
    for (const id of required) if (!reqLoaded.has(id)) return bad('required_not_loaded:' + id);
    for (const id of optLoaded) if (!optional.has(id)) return bad('optional_loaded_not_in_plan:' + id);
    for (const id of fallback) {
      if (!optional.has(id)) return bad('fallback_not_optional:' + id);
      if (optLoaded.has(id)) return bad('fallback_also_loaded:' + id);
    }
    const missingOptional = [...optional].filter((id) => !optLoaded.has(id));
    if (phase === 'ready') {
      if (missingOptional.length || fallback.size) return bad('ready_with_missing_optional');
    } else { // ready_degraded: every missing optional has a fallback, exactly
      if (!missingOptional.length) return bad('degraded_without_missing_optional');
      for (const id of missingOptional) if (!fallback.has(id)) return bad('missing_optional_without_fallback:' + id);
      if (fallback.size !== missingOptional.length) return bad('fallback_set_mismatch');
    }
  }

  const admittedIds = [...placed].sort();
  const ready = phase !== 'plan';
  let h = 2166136261;
  const s = [sceneId, sceneToken, planId, planDigest, attemptId, generation, catalogDigest,
    caution.digest, placement.digest, load.digest, phase, load.receiptId || '',
    admittedIds.join(','), [...required].sort().join(','),
    [...reqLoaded].sort().join(','), [...optLoaded].sort().join(','),
    [...fallback].sort().join(',')].join('\n');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return {
    ok: true, admit: ready, preflight: true, ready, phase,
    version: VERSION, verified: false, applied: false,
    sceneId, generation, planId, attemptId, admittedIds: ready ? admittedIds : [],
    summary: {
      placed: placed.size, required: required.size, optional: optional.size,
      requiredLoaded: reqLoaded.size, optionalLoaded: optLoaded.size, fallback: fallback.size,
      quarantined: quarantined.size, blocked: blocked.size,
      gateApprovedNotPlaced: place.size - placed.size,
    },
    digest: h.toString(16).padStart(8, '0'),
  };
}
