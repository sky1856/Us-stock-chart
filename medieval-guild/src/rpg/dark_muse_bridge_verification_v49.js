// Dark Muse Engine v4.2.3 — bridge verification layer.
// Astra direction (2026-12-22): stop adding layers, verify real
// connection. This module defines the evidence contract Muse checks
// before any merge judgement routes through common verification
// v4.1.3: (1) real GitHub/CI records bound to PR + head SHA +
// reviewer account + required test ids, (2) DarkChoco bridge #471
// parent-failure child isolation, (3) dependency/dispose order,
// (4) mobile long-run stability criteria. Pure logic, import 0,
// fail-closed, no Math.random, getters never executed. It never
// grants finalPass/mergeAllowed: evidence completeness only, final
// approval stays with DOT + AstraGPT explicit records.
export const ENGINE_VERSION = '4.2.3';
export const MODULE_ID = 'dark_muse_bridge_verification';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure',
  deps: Object.freeze(['dark_muse_verification']),
});
export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa', integration: 'not-verified', device: 'not-verified',
});

export const BRIDGE_VERIFICATION_PLAN = Object.freeze({
  id: 'dark-muse-bridge-verification', version: ENGINE_VERSION,
  commonVerification: '4.1.3',
  stages: Object.freeze([
    Object.freeze({ id: 'github-ci-records', scope: 'integration',
      requires: Object.freeze(['pr', 'headSha', 'reviewerAccountId', 'requiredTestIds', 'sourceRef']) }),
    Object.freeze({ id: 'bridge-parent-isolation', scope: 'bridge',
      requires: Object.freeze(['parentInitFailChildBlocked', 'independentModuleRuns', 'throwConverted']) }),
    Object.freeze({ id: 'dependency-dispose', scope: 'bridge',
      requires: Object.freeze(['reverseDisposeOrder', 'disposeIdempotent', 'sharedResourceReleased']) }),
    Object.freeze({ id: 'mobile-long-run', scope: 'device',
      requires: Object.freeze(['deviceRecord', 'frameBudgetHeld', 'vramCapHeld', 'leakZero']) }),
  ]),
  rules: Object.freeze([
    'self-reported-evidence-without-source-ref-holds',
    'evidence-bound-to-exact-head-sha',
    'parent-failure-blocks-dependents-not-independents',
    'dispose-child-before-parent-idempotent',
    'device-stage-needs-real-device-record',
    'completeness-never-final-pass',
  ]),
});

const SHA_RE = /^[0-9a-f]{40}$/;
const fail = (reason, stageId) => Object.freeze(stageId === undefined
  ? { ok: false, reason, complete: false, finalPass: false, mergeAllowed: false }
  : { ok: false, reason, stageId, complete: false, finalPass: false, mergeAllowed: false });

function snapshot(obj, keys) {
  try {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    const proto = Object.getPrototypeOf(obj);
    if (proto !== Object.prototype && proto !== null) return null;
    const out = {};
    for (const k of keys) {
      const d = Object.getOwnPropertyDescriptor(obj, k);
      if (!d) { out[k] = undefined; continue; }
      if (!('value' in d)) return null;
      out[k] = d.value;
    }
    return out;
  } catch { return null; }
}
function snapshotArray(arr, max) {
  try {
    if (!Array.isArray(arr) || arr.length > max) return null;
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      const d = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!d || !('value' in d)) return null;
      out.push(d.value);
    }
    return out;
  } catch { return null; }
}
const okText = (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 2000;
const okInt = (v, min) => Number.isSafeInteger(v) && v >= min;

// Evaluate one stage evidence record against the fixed plan.
// evidence: {stageId, pr, headSha, sourceRef, checks:{...true}}
// expected: {pr, headSha} the judgement is bound to.
export function evaluateStageEvidence(evidence, expected) {
  const e = snapshot(evidence, ['stageId', 'pr', 'headSha', 'sourceRef', 'checks']);
  const x = snapshot(expected, ['pr', 'headSha']);
  if (!e || !x) return fail('malformed-input');
  if (!okInt(x.pr, 1) || typeof x.headSha !== 'string' || !SHA_RE.test(x.headSha)) return fail('expected-binding-invalid');
  const stage = BRIDGE_VERIFICATION_PLAN.stages.find((s) => s.id === e.stageId);
  if (!stage) return fail('unknown-stage');
  // Structural validation first, right after stage identification and
  // before any binding comparison (DOT 7988560866): a malformed record
  // (bad pr/headSha format, empty sourceRef, malformed checks) holds
  // regardless of order and of whether pr/headSha also mismatch.
  // Every failure below preserves stageId so the aggregator never
  // drops it into byStage.set(undefined, ...).
  if (!okInt(e.pr, 1)) return fail('malformed-pr', stage.id);
  if (typeof e.headSha !== 'string' || !SHA_RE.test(e.headSha)) return fail('malformed-head-sha', stage.id);
  if (!okText(e.sourceRef)) return fail('malformed-source-ref', stage.id);
  const checks = snapshot(e.checks, [...stage.requires]);
  if (!checks) return fail('malformed-checks', stage.id);
  // Well-formed but bound elsewhere: explicit latest-record policy.
  // As the latest record for its stage it fails that stage (complete
  // false); a later valid record for the same stage supersedes it.
  if (e.pr !== x.pr) return fail('pr-mismatch', stage.id);
  if (e.headSha !== x.headSha) return fail('head-sha-mismatch-stale-evidence', stage.id);
  const missing = stage.requires.filter((k) => checks[k] !== true);
  if (missing.length) return Object.freeze({ ...fail('stage-checks-incomplete', stage.id), missing: Object.freeze(missing) });
  return Object.freeze({ ok: true, stageId: stage.id, scope: stage.scope, complete: true, finalPass: false, mergeAllowed: false });
}

// All four stages, latest evidence per stage supplied by caller from
// trusted records. Missing stage = hold, never inferred.
export function evaluateBridgeVerification(input) {
  const inp = snapshot(input, ['pr', 'headSha', 'evidence']);
  if (!inp) return fail('malformed-input');
  if (!okInt(inp.pr, 1) || typeof inp.headSha !== 'string' || !SHA_RE.test(inp.headSha)) return fail('expected-binding-invalid');
  const list = snapshotArray(inp.evidence, 64);
  if (!list) return fail('malformed-evidence-list');
  const byStage = new Map();
  let invalidRecords = 0;
  // Structural errors hold regardless of stageId or order: a malformed
  // record must not be overwritten by a later valid one, nor overwrite
  // an earlier valid one (DOT 7978752828 malformed-overwrite). Only
  // well-formed records (stale SHA, incomplete checks, ...) may be
  // superseded by a later valid record for the same stage.
  const STRUCTURAL = new Set(['malformed-input', 'malformed-checks', 'unknown-stage',
    'malformed-pr', 'malformed-head-sha', 'malformed-source-ref']);
  for (const ev of list) {
    const r = evaluateStageEvidence(ev, inp);
    if (STRUCTURAL.has(r.reason)) { invalidRecords++; continue; }
    if (r.stageId === undefined) { invalidRecords++; continue; } // never drop silently
    byStage.set(r.stageId, r); // last well-formed supplied wins per stage
  }
  const stages = BRIDGE_VERIFICATION_PLAN.stages.map((s) =>
    byStage.get(s.id) || Object.freeze({ ...fail('stage-evidence-missing'), stageId: s.id }));
  const complete = invalidRecords === 0 && stages.every((s) => s.ok === true);
  return Object.freeze({
    ok: complete, complete, finalPass: false, mergeAllowed: false,
    reason: complete ? 'evidence-complete-awaiting-dot-astra-approval'
      : invalidRecords ? 'abnormal-evidence-record-hold' : 'evidence-incomplete-hold',
    invalidRecords,
    stages: Object.freeze(stages),
  });
}

// Dependency isolation planner: given modules [{id, deps}], a failed
// parent blocks transitive dependents only; independents keep running.
// Dispose order is exact reverse of dependency (topological) order.
export function planIsolation(modules, failedIds) {
  const list = snapshotArray(modules, 512);
  const failed = snapshotArray(failedIds, 512);
  if (!list || !failed) return fail('malformed-input');
  const deps = new Map();
  for (const m of list) {
    const s = snapshot(m, ['id', 'deps']);
    if (!s || !okText(s.id) || deps.has(s.id)) return fail('malformed-module');
    const d = snapshotArray(s.deps, 128);
    if (!d || !d.every(okText)) return fail('malformed-deps');
    deps.set(s.id, d);
  }
  for (const [id, d] of deps) for (const dep of d) if (!deps.has(dep)) return fail('unknown-dependency');
  if (!failed.every((f) => okText(f) && deps.has(f))) return fail('unknown-failed-module');
  // Topological order (deps first), cycle = fail-closed.
  const order = [], state = new Map();
  const visit = (id) => {
    const st = state.get(id);
    if (st === 2) return true;
    if (st === 1) return false;
    state.set(id, 1);
    for (const dep of deps.get(id)) if (!visit(dep)) return false;
    state.set(id, 2); order.push(id); return true;
  };
  for (const id of deps.keys()) if (!visit(id)) return fail('dependency-cycle');
  const blocked = new Set(failed);
  for (const id of order) if (deps.get(id).some((d) => blocked.has(d))) blocked.add(id);
  return Object.freeze({
    ok: true, finalPass: false, mergeAllowed: false,
    initOrder: Object.freeze(order),
    disposeOrder: Object.freeze([...order].reverse()),
    blocked: Object.freeze(order.filter((id) => blocked.has(id))),
    running: Object.freeze(order.filter((id) => !blocked.has(id))),
  });
}
