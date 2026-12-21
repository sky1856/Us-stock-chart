// Dark Muse Engine v2.6.1 — integration rehearsal / contract test layer
// (v49 naming per DarkChoco integration spec). Purpose: shrink the known
// weakness "main-game integration not verified" before any merge or wiring.
// This layer only PLANS and EVALUATES rehearsals: layer-to-layer contract
// tests, DarkChoco bridge registration rehearsal, save -> reconnect ->
// duplicate-payout-0 E2E scenario definition, failure-injection recovery
// plans (429 / approval denial / corrupt save), and an auto-generated
// integration checklist with hard gates. It never registers, merges, pays,
// or touches the main game. Pure logic, no DOM, no Math.random, import 0,
// fail-closed { ok:false, reason }. An empty or unrun rehearsal is a HOLD,
// never a pass — mirroring the v1.9.0 audit rule.
export const ENGINE_VERSION = '2.6.1';
export const MODULE_ID = 'dark_muse_integration_rehearsal';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa', integration: 'not-verified', device: 'not-verified',
});
export const LIMITS = Object.freeze({
  layers: 64, contracts: 512, exportsPerLayer: 256, modules: 128,
  cases: 128, results: 512, stringMax: 256, saveMaxChars: 100000,
  ledgerMaxEntries: 1000,
});
// Canonical layer chain the contract plan knows about; callers may pass any
// layers, but these ids get their expected dependency direction checked.
export const KNOWN_LAYERS = Object.freeze([
  'common_module_core', 'block_assembly_engine', 'block_factory_generator',
  'dark_muse_autoreview', 'dark_muse_intelligence', 'dark_muse_unified',
]);
export const FAILURE_KINDS = Object.freeze([
  'http-429', 'approval-denied', 'approval-expired', 'corrupt-save',
  'bridge-reject', 'duplicate-replay', 'partial-delta',
]);
const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_./-]{0,255}$/;
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const COMMIT_RE = /^[0-9a-f]{7,40}$/;
const isCommit = (v) => typeof v === 'string' && COMMIT_RE.test(v);
const DECIMAL_RE = /^(0|[1-9]\d*)(\.\d{1,8})?$/;
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });

// Descriptor-only snapshot: throwing getters are never executed, sparse
// arrays / prototype keys / non-finite or huge numbers are rejected.
function snapshot(value, depth = 0, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return typeof value === 'string' && value.length > 4096 ? undefined : value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER ? value : undefined;
  }
  if (typeof value !== 'object' || depth > 32 || seen.has(value)) return undefined;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > LIMITS.results) return undefined;
      const out = [];
      for (let i = 0; i < value.length; i += 1) {
        const d = Object.getOwnPropertyDescriptor(value, String(i));
        if (!d || !('value' in d)) return undefined;
        const s = snapshot(d.value, depth + 1, seen);
        if (s === undefined && d.value !== undefined) return undefined;
        out.push(s);
      }
      return out;
    }
    const out = {};
    for (const key of Object.keys(value)) {
      if (BAD_KEYS.has(key)) return undefined;
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) return undefined;
      const s = snapshot(d.value, depth + 1, seen);
      if (s === undefined && d.value !== undefined) return undefined;
      out[key] = s;
    }
    return out;
  } catch {
    return undefined;
  }
}
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isId = (v) => typeof v === 'string' && ID_RE.test(v);
const isSemver = (v) => typeof v === 'string' && SEMVER_RE.test(v);

// --- Layer-to-layer contract test plan ------------------------------------
// layers: [{ id, version, kind:'pure'|'lifecycle', exports:[names], deps:[ids] }]
// contracts: [{ from, to, export }] meaning `from` consumes `to`'s export.
// Rejects duplicate layers, raw/non-semver versions, unknown deps, missing
// exports, self-contracts and dependency cycles. Returns topological waves
// (deps first) plus one contract test case per contract, deterministically
// ordered. Planning only: no layer code is executed here.
export function planContractTests(input) {
  const s = snapshot(input);
  if (!isObj(s) || !Array.isArray(s.layers) || s.layers.length === 0
    || s.layers.length > LIMITS.layers || !Array.isArray(s.contracts)
    || s.contracts.length > LIMITS.contracts) {
    return fail('invalid-contract-input');
  }
  const byId = new Map();
  for (const layer of s.layers) {
    if (!isObj(layer) || !isId(layer.id) || !isSemver(layer.version)
      || (layer.kind !== 'pure' && layer.kind !== 'lifecycle')
      || !Array.isArray(layer.exports) || layer.exports.length > LIMITS.exportsPerLayer
      || !Array.isArray(layer.deps)) {
      return fail('invalid-layer', { layer: isObj(layer) ? String(layer.id) : null });
    }
    if (byId.has(layer.id)) return fail('duplicate-layer', { layer: layer.id });
    const exportsSet = new Set();
    for (const name of layer.exports) {
      if (!isId(name) || exportsSet.has(name)) return fail('invalid-export', { layer: layer.id });
      exportsSet.add(name);
    }
    for (const dep of layer.deps) {
      if (!isId(dep) || dep === layer.id) return fail('invalid-dep', { layer: layer.id });
    }
    byId.set(layer.id, { ...layer, exportsSet });
  }
  for (const layer of byId.values()) {
    for (const dep of layer.deps) {
      if (!byId.has(dep)) return fail('unknown-dep', { layer: layer.id, dep });
    }
  }
  const cases = [];
  const seenCase = new Set();
  for (const c of s.contracts) {
    if (!isObj(c) || !byId.has(c.from) || !byId.has(c.to) || c.from === c.to || !isId(c.export)) {
      return fail('invalid-contract');
    }
    if (!byId.get(c.to).exportsSet.has(c.export)) {
      return fail('missing-export', { from: c.from, to: c.to, export: c.export });
    }
    if (!byId.get(c.from).deps.includes(c.to)) {
      return fail('undeclared-dep', { from: c.from, to: c.to });
    }
    const key = `${c.from}->${c.to}:${c.export}`;
    if (seenCase.has(key)) return fail('duplicate-contract', { contract: key });
    seenCase.add(key);
    cases.push(Object.freeze({
      id: `contract:${key}`, from: c.from, to: c.to, export: c.export,
      checks: Object.freeze(['export-exists', 'fail-closed-shape', 'payout-zero-on-query',
        'getter-not-executed', 'deterministic-repeat']),
    }));
  }
  // Topological waves over deps; leftover nodes mean a cycle.
  const remaining = new Map([...byId.values()].map((l) => [l.id, new Set(l.deps)]));
  const waves = [];
  while (remaining.size > 0) {
    const ready = [...remaining.entries()].filter(([, d]) => d.size === 0)
      .map(([id]) => id).sort();
    if (ready.length === 0) return fail('dependency-cycle', { layers: Object.freeze([...remaining.keys()].sort()) });
    waves.push(Object.freeze(ready));
    for (const id of ready) remaining.delete(id);
    for (const deps of remaining.values()) for (const id of ready) deps.delete(id);
  }
  cases.sort((a, b) => (a.id < b.id ? -1 : 1));
  return ok({
    waves: Object.freeze(waves),
    cases: Object.freeze(cases),
    caseCount: cases.length,
    executesCode: false,
    note: 'plan-only; run cases against real layer exports before merge',
  });
}

// --- DarkChoco bridge registration rehearsal ------------------------------
// modules: [{ id, version, kind, hasInit, hasUpdate, hasDispose, adapted }]
// bridge: { acceptsKinds:['lifecycle'], requiresSemver:true }
// Pure modules need an adapter (adapted:true) before registration; lifecycle
// modules must expose init/update/dispose. Duplicate ids and raw numeric
// versions are rejected exactly like the real bridge contract. Returns the
// rehearsal step list; nothing is actually registered.
export function planBridgeRehearsal(input) {
  const s = snapshot(input);
  if (!isObj(s) || !Array.isArray(s.modules) || s.modules.length === 0
    || s.modules.length > LIMITS.modules || !isObj(s.bridge)
    || !Array.isArray(s.bridge.acceptsKinds) || s.bridge.acceptsKinds.length === 0) {
    return fail('invalid-bridge-input');
  }
  const accepts = new Set(s.bridge.acceptsKinds);
  const seen = new Set();
  const steps = [];
  for (const m of s.modules) {
    if (!isObj(m) || !isId(m.id) || (m.kind !== 'pure' && m.kind !== 'lifecycle')) {
      return fail('invalid-module', { module: isObj(m) ? String(m.id) : null });
    }
    if (seen.has(m.id)) return fail('duplicate-module-id', { module: m.id });
    seen.add(m.id);
    if (!isSemver(m.version)) return fail('version-not-semver', { module: m.id });
    if (m.kind === 'pure' && m.adapted !== true && !accepts.has('pure')) {
      return fail('pure-needs-adapter', { module: m.id });
    }
    if (m.kind === 'lifecycle' && (m.hasInit !== true || m.hasUpdate !== true || m.hasDispose !== true)) {
      return fail('lifecycle-incomplete', { module: m.id });
    }
    steps.push(Object.freeze({
      module: m.id, version: m.version,
      via: m.kind === 'pure' && !accepts.has('pure') ? 'adapter' : 'direct',
      sequence: Object.freeze(['register', 'init', 'update-smoke', 'dispose', 'dispose-again-idempotent']),
    }));
  }
  steps.sort((a, b) => (a.module < b.module ? -1 : 1));
  return ok({
    steps: Object.freeze(steps),
    moduleCount: steps.length,
    registersAnything: false,
    note: 'rehearsal plan; real registration waits for final approval + bridge check',
  });
}

// --- Save -> reconnect -> duplicate payout 0 E2E scenario -----------------
// Defines the exact scenario and its invariants; the caller executes it
// against the real save/ledger path. Decimal silver stays a string so
// 287.20896-class balances round-trip exactly; display stays integer-only.
export function defineSaveReconnectE2e(input) {
  const s = snapshot(input);
  if (!isObj(s) || !isId(s.receiptId) || typeof s.rewardSilver !== 'string'
    || !DECIMAL_RE.test(s.rewardSilver) || typeof s.balanceBefore !== 'string'
    || !DECIMAL_RE.test(s.balanceBefore)) {
    return fail('invalid-e2e-input');
  }
  const saveChars = s.saveChars === undefined ? LIMITS.saveMaxChars : s.saveChars;
  const ledgerEntries = s.ledgerEntries === undefined ? 1 : s.ledgerEntries;
  if (!Number.isSafeInteger(saveChars) || saveChars < 0 || saveChars > LIMITS.saveMaxChars) {
    return fail('save-over-capacity');
  }
  if (!Number.isSafeInteger(ledgerEntries) || ledgerEntries < 0
    || ledgerEntries > LIMITS.ledgerMaxEntries) {
    return fail('ledger-over-capacity');
  }
  return ok({
    scenario: 'save-reconnect-duplicate-payout-zero',
    steps: Object.freeze([
      Object.freeze({ step: 'commit-reward-with-receipt-atomically', receiptId: s.receiptId }),
      Object.freeze({ step: 'serialize-save', maxChars: LIMITS.saveMaxChars }),
      Object.freeze({ step: 'disconnect' }),
      Object.freeze({ step: 'restore-save', expectBalance: 'balanceBefore+rewardSilver-exact-decimal' }),
      Object.freeze({ step: 'replay-same-receipt', expectPaid: 0, expectRequested: s.rewardSilver }),
      Object.freeze({ step: 'double-click-replay', expectPaid: 0 }),
      Object.freeze({ step: 'verify-ledger-single-entry', receiptId: s.receiptId }),
    ]),
    invariants: Object.freeze([
      'balance-preserved-exact-decimal', 'duplicate-paid-zero',
      'receipt-and-reward-saved-atomically', 'display-integer-only',
      'serialize-restore-limits-match',
    ]),
    executesAnything: false,
  });
}

// --- Failure-injection recovery plan --------------------------------------
// 429 and approval denial/expiry are hard stops: no retry in the same run,
// watermark/state held, resurface next cycle. Corrupt save restores from a
// verified backup and preserves both copies on failure. Unknown kinds fail
// closed instead of inventing a recovery.
const RECOVERY = Object.freeze({
  'http-429': Object.freeze({ action: 'stop-no-retry', retry: false, holdWatermark: true }),
  'approval-denied': Object.freeze({ action: 'stop-no-retry', retry: false, holdWatermark: true }),
  'approval-expired': Object.freeze({ action: 'stop-await-fresh-approval', retry: false, holdWatermark: true }),
  'corrupt-save': Object.freeze({ action: 'restore-verified-backup-preserve-both', retry: false, holdWatermark: false }),
  'bridge-reject': Object.freeze({ action: 'hold-registration-report-reason', retry: false, holdWatermark: false }),
  'duplicate-replay': Object.freeze({ action: 'paid-zero-balance-unchanged', retry: false, holdWatermark: false }),
  'partial-delta': Object.freeze({ action: 'resume-from-cursor-no-baseline-advance', retry: false, holdWatermark: false }),
});
export function planFailureInjection(input) {
  const s = snapshot(input);
  if (!isObj(s) || !Array.isArray(s.cases) || s.cases.length === 0
    || s.cases.length > LIMITS.cases) {
    return fail('invalid-failure-input');
  }
  const seen = new Set();
  const plans = [];
  for (const c of s.cases) {
    if (!isObj(c) || !FAILURE_KINDS.includes(c.kind)) {
      return fail('unknown-failure-kind', { kind: isObj(c) ? String(c.kind) : null });
    }
    if (seen.has(c.kind)) return fail('duplicate-failure-case', { kind: c.kind });
    seen.add(c.kind);
    plans.push(Object.freeze({ kind: c.kind, ...RECOVERY[c.kind] }));
  }
  plans.sort((a, b) => (a.kind < b.kind ? -1 : 1));
  return ok({ plans: Object.freeze(plans), caseCount: plans.length, injectsAnything: false });
}

// --- Integration checklist with hard gates --------------------------------
// Merge order fixed by the user (2026-12-22): DOT + AstraGPT final explicit
// approval -> DarkChoco v4.9.12 bridge check -> common core first, batch ->
// staged adapter wiring. Missing approval means mergeAllowed:false, always.
// Device/main-game verification stays explicitly not-verified until run.
export function generateIntegrationChecklist(input) {
  const s = snapshot(input);
  if (!isObj(s) || typeof s.finalApproval !== 'boolean'
    || typeof s.bridgeChecked !== 'boolean' || !Array.isArray(s.layers)
    || s.layers.length === 0 || s.layers.length > LIMITS.layers) {
    return fail('invalid-checklist-input');
  }
  const seen = new Set();
  for (const id of s.layers) {
    if (!isId(id) || seen.has(id)) return fail('invalid-checklist-layer');
    seen.add(id);
  }
  const items = [
    Object.freeze({ gate: 'dot-astra-final-explicit-approval', done: s.finalApproval, blocksMerge: true }),
    Object.freeze({ gate: 'darkchoco-bridge-checked', done: s.bridgeChecked, blocksMerge: true }),
    Object.freeze({ gate: 'contract-tests-passed', done: s.contractTestsPassed === true, blocksMerge: true }),
    Object.freeze({ gate: 'bridge-rehearsal-passed', done: s.bridgeRehearsalPassed === true, blocksMerge: true }),
    Object.freeze({ gate: 'save-reconnect-e2e-passed', done: s.e2ePassed === true, blocksMerge: true }),
    Object.freeze({ gate: 'fixed-commit-required-evidence', done: isCommit(s.commit) && s.evidenceBound === true, blocksMerge: true }),
    Object.freeze({ gate: 'merge-core-first-batch', done: false, blocksMerge: false }),
    Object.freeze({ gate: 'staged-adapter-wiring', done: false, blocksMerge: false }),
    Object.freeze({ gate: 'real-device-verification', done: false, blocksMerge: false, status: 'not-verified' }),
  ];
  const blockers = items.filter((i) => i.blocksMerge && !i.done).map((i) => i.gate);
  return ok({
    items: Object.freeze(items),
    layers: Object.freeze([...s.layers]),
    mergeAllowed: blockers.length === 0,
    blockers: Object.freeze(blockers),
    verification: VERIFICATION_LEVELS,
  });
}

// --- Rehearsal result evaluation ------------------------------------------
// Empty results, missing required cases, or any not-run/skipped required
// case => HOLD (never pass). Any fail => fail. Pass requires every required
// case present and passing.
export function evaluateRehearsal(input) {
  const s = snapshot(input);
  if (!isObj(s) || !Array.isArray(s.required) || s.required.length === 0
    || s.required.length > LIMITS.results || !Array.isArray(s.results)
    || s.results.length > LIMITS.results
    || (s.reference !== undefined && (!Array.isArray(s.reference) || s.reference.length > LIMITS.results))
    || (s.commit !== undefined && !isCommit(s.commit))) {
    return fail('invalid-evaluation-input');
  }
  const required = new Set();
  for (const id of s.required) {
    if (!isId(id) || required.has(id)) return fail('invalid-required-case');
    required.add(id);
  }
  const reference = new Set();
  for (const id of s.reference || []) {
    if (!isId(id) || reference.has(id) || required.has(id)) return fail('invalid-reference-case');
    reference.add(id);
  }
  if (s.results.length === 0) {
    return ok({ verdict: 'hold', reason: 'no-results-not-a-pass', passed: 0, required: required.size, mergeGateReady: false });
  }
  const byId = new Map();
  for (const r of s.results) {
    if (!isObj(r) || !isId(r.id)
      || !['pass', 'fail', 'skipped', 'not-run'].includes(r.status)
      || (r.evidence !== undefined && !isObj(r.evidence))) {
      return fail('invalid-result', { id: isObj(r) ? String(r.id) : null });
    }
    if (byId.has(r.id)) return fail('duplicate-result', { id: r.id });
    byId.set(r.id, r);
  }
  // Declared reference tests are reported separately; failures outside both
  // required and reference lists are unexpected and must surface, never hide
  // behind a required pass (DOT 7917760685).
  const referenceFailures = [...reference].filter((id) => byId.get(id)?.status === 'fail').sort();
  const unexpectedFailures = [...byId.values()]
    .filter((r) => !required.has(r.id) && !reference.has(r.id) && r.status === 'fail')
    .map((r) => r.id).sort();
  const failed = [...required].filter((id) => byId.get(id)?.status === 'fail').sort();
  if (failed.length > 0 || unexpectedFailures.length > 0) {
    return ok({
      verdict: 'fail', failed: Object.freeze(failed),
      unexpectedFailures: Object.freeze(unexpectedFailures),
      referenceFailures: Object.freeze(referenceFailures),
      required: required.size, mergeGateReady: false,
    });
  }
  const incomplete = [...required]
    .filter((id) => byId.get(id)?.status !== 'pass').sort();
  if (incomplete.length > 0) {
    return ok({
      verdict: 'hold', reason: 'required-cases-incomplete',
      incomplete: Object.freeze(incomplete), required: required.size,
      referenceFailures: Object.freeze(referenceFailures),
      unexpectedFailures: Object.freeze(unexpectedFailures), mergeGateReady: false,
    });
  }
  // Merge gate binds to a fixed commit + required execution traces: every
  // required pass must carry evidence {commit === fixed commit, traceId}.
  const missingEvidence = s.commit === undefined ? [...required].sort()
    : [...required].filter((id) => {
      const e = byId.get(id).evidence;
      return !isObj(e) || e.commit !== s.commit || !isId(e.traceId);
    }).sort();
  const mergeGateReady = missingEvidence.length === 0;
  return ok({
    verdict: 'pass', passed: required.size, required: required.size,
    referenceFailures: Object.freeze(referenceFailures),
    unexpectedFailures: Object.freeze(unexpectedFailures),
    commit: s.commit || null, evidenceBound: mergeGateReady,
    missingEvidence: Object.freeze(missingEvidence), mergeGateReady,
  });
}
