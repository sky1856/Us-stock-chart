// Dark Muse Engine v4.2.3 — runtime wiring candidate (본편 배선 후보).
// Local draft only. Base main: a016d47 (anchor unverified in this draft).
//
// Contract:
// - import 0: this module imports nothing. Every runtime dependency is
//   injected by the single dynamic-import point in src/main.js.
// - fail-closed: malformed / unknown / mismatched input disables the
//   wiring (or rejects the operation) with zero side effects; the game
//   must keep running without Dark Muse. Nothing is inferred.
// - getters never executed: untrusted objects are read only through
//   Object.getOwnPropertyDescriptor data descriptors. Accessor
//   properties reject the whole input instead of being invoked.
// - finalPass / mergeAllowed are false in every return value. Wiring
//   readiness is not merge approval (DOT + AstraGPT explicit records).
// - #671 zero-cap: capacity 0 means zero allowance, never "unlimited"
//   or "use default". Falsy caps are not coerced.
// - #672 full UUID + mip chain unknown preserved: resource identity
//   must be a full canonical UUID (truncated prefixes reject); a mip
//   chain reported as 'unknown' stays 'unknown' in every output and
//   can never be upgraded to a level count or "complete".
// - #673 owner identity: ownership is object identity (===) of an
//   owner token, never label/name string equality.
// - #674 instance needsUpdate contract: needsUpdate is only an upload
//   *request* flag. It may be requested once, by the owning identity,
//   for a validated dirty range within capacity; it never proves a
//   GPU upload happened (uploadVerified stays false).
export const ENGINE_VERSION = '4.2.3';
export const MODULE_ID = 'dark_muse_runtime_wiring';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure',
  deps: Object.freeze([]), // import 0 — deps are injected, not imported
});
export const WIRING_CONTRACT = Object.freeze({
  id: 'dark-muse-runtime-wiring', version: ENGINE_VERSION,
  baseMain: 'a016d47',
  entryPoint: 'medieval-guild/src/main.js (single dynamic import)',
  defaultEnabled: false,
  finalPass: false, mergeAllowed: false,
  rules: Object.freeze([
    'import-zero-deps-injected',
    'fail-closed-game-continues-without-dark-muse',
    'getters-never-executed-descriptor-snapshot-only',
    'zero-cap-means-zero-allowance-never-unlimited',
    'full-uuid-required-truncated-prefix-rejects',
    'mip-chain-unknown-preserved-never-upgraded',
    'owner-identity-by-reference-never-by-label',
    'needs-update-is-upload-request-never-upload-proof',
    'readiness-never-final-pass-or-merge-allowed',
  ]),
});

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const fail = (reason, extra) => Object.freeze({
  ok: false, reason, finalPass: false, mergeAllowed: false, ...(extra || {}),
});
const pass = (extra) => Object.freeze({
  ok: true, finalPass: false, mergeAllowed: false, ...(extra || {}),
});

// Descriptor-only snapshot of a plain object. Returns null on any
// accessor property (getter/setter), non-plain prototype, or trap.
// Reading obj[key] directly is forbidden here: it would run getters.
function snapshot(obj, keys) {
  try {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    const proto = Object.getPrototypeOf(obj);
    if (proto !== Object.prototype && proto !== null) return null;
    const out = {};
    for (const k of keys) {
      const d = Object.getOwnPropertyDescriptor(obj, k);
      if (!d) { out[k] = undefined; continue; }
      if (!('value' in d)) return null; // accessor: reject, never invoke
      out[k] = d.value;
    }
    return out;
  } catch { return null; }
}
const okText = (v, max = 200) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const okCap = (v) => Number.isSafeInteger(v) && v >= 0; // 0 is a real cap

// #671 — capacity gate. cap must be a safe integer >= 0 supplied
// explicitly; undefined/null/NaN/float/string/negative all reject.
// cap === 0 rejects every positive request (zero allowance) and is
// reported as cap:0, never rewritten to Infinity or a default.
export function evaluateCapacity(cap, requested) {
  if (!okCap(cap)) return fail('capacity-invalid-fail-closed', { cap: null, requested: null });
  if (!Number.isSafeInteger(requested) || requested < 0) {
    return fail('capacity-request-invalid-fail-closed', { cap, requested: null });
  }
  if (requested > cap) {
    return fail(cap === 0 ? 'zero-cap-zero-allowance' : 'capacity-exceeded', { cap, requested });
  }
  return pass({ cap, requested, remaining: cap - requested });
}

// #672 — resource identity. uuid must be the full canonical UUID;
// prefixes/truncations reject even if they "look unique". mipChain
// is either a safe integer >= 1 (known level count) or the literal
// 'unknown', which is preserved verbatim and yields complete:false.
// 'unknown' is never coerced to 0, 1, or a guessed level count.
export function validateResourceIdentity(record) {
  const r = snapshot(record, ['uuid', 'mipChain']);
  if (!r) return fail('malformed-resource-record');
  if (typeof r.uuid !== 'string' || !UUID_RE.test(r.uuid)) {
    return fail('full-uuid-required-truncated-or-malformed', { uuid: null, mipChain: null, complete: false });
  }
  if (r.mipChain === 'unknown') {
    return pass({ uuid: r.uuid, mipChain: 'unknown', complete: false, reason: 'mip-chain-unknown-preserved' });
  }
  if (!Number.isSafeInteger(r.mipChain) || r.mipChain < 1) {
    return fail('mip-chain-invalid-fail-closed', { uuid: r.uuid, mipChain: null, complete: false });
  }
  return pass({ uuid: r.uuid, mipChain: r.mipChain, complete: true });
}

// #673 — owner identity. A token is an opaque frozen object; the
// label is diagnostics only. Two tokens with the same label are
// different owners. Plain look-alike objects are not tokens.
const ownerTokens = new WeakSet();
export function createOwnerToken(label) {
  if (!okText(label)) return fail('owner-label-invalid', { token: null });
  const token = Object.freeze({ label });
  ownerTokens.add(token);
  return pass({ token });
}
export function checkOwnerIdentity(expectedOwner, presentedOwner) {
  if (!expectedOwner || typeof expectedOwner !== 'object' || !ownerTokens.has(expectedOwner)) {
    return fail('expected-owner-not-a-token-fail-closed');
  }
  // Identity, not label equality: same-label impostor rejects.
  if (presentedOwner !== expectedOwner) return fail('owner-identity-mismatch');
  return pass({ reason: 'owner-identity-match' });
}

// #674 — instance needsUpdate contract, planning half (pure).
// input: { count, cap, dirtyStart, dirtyCount }
// A plan is issued only when the dirty range is non-empty, inside
// count, and count fits cap (#671: cap 0 admits nothing). The plan
// authorizes exactly one needsUpdate request; uploadVerified is
// false in the plan and stays false after applying — the flag is a
// request to the renderer, not evidence of a completed GPU upload.
export function planInstanceNeedsUpdate(input) {
  const r = snapshot(input, ['count', 'cap', 'dirtyStart', 'dirtyCount']);
  if (!r) return fail('malformed-instance-update');
  const capGate = evaluateCapacity(r.cap, r.count);
  if (!capGate.ok) return capGate;
  if (!Number.isSafeInteger(r.dirtyStart) || r.dirtyStart < 0
      || !Number.isSafeInteger(r.dirtyCount) || r.dirtyCount < 1
      || r.dirtyStart + r.dirtyCount > r.count) {
    return fail('instance-dirty-range-invalid-fail-closed', { cap: r.cap, count: r.count });
  }
  return pass({
    setNeedsUpdate: true, uploadVerified: false,
    count: r.count, cap: r.cap,
    dirtyStart: r.dirtyStart, dirtyCount: r.dirtyCount,
  });
}

// #674 — applying half. deps.markInstanceNeedsUpdate(handle, plan)
// is injected (the renderer adapter owns the real attribute); this
// module never touches renderer objects itself. Owner identity is
// checked first (#673). The injected marker is called at most once;
// if it throws, the result is fail-closed with no retry and
// uploadVerified remains false either way.
export function applyInstanceNeedsUpdate(deps, owner, presentedOwner, handle, plan) {
  const ownerGate = checkOwnerIdentity(owner, presentedOwner);
  if (!ownerGate.ok) return ownerGate;
  const d = snapshot(deps, ['markInstanceNeedsUpdate']);
  if (!d || typeof d.markInstanceNeedsUpdate !== 'function') {
    return fail('needs-update-marker-not-injected-fail-closed', { uploadVerified: false });
  }
  const p = snapshot(plan, ['ok', 'setNeedsUpdate', 'count', 'cap', 'dirtyStart', 'dirtyCount']);
  if (!p || p.ok !== true || p.setNeedsUpdate !== true) {
    return fail('needs-update-plan-invalid-fail-closed', { uploadVerified: false });
  }
  // Re-validate the range against cap at apply time: a stale or
  // hand-forged plan must not widen what was planned.
  const replan = planInstanceNeedsUpdate(p);
  if (!replan.ok) return fail(replan.reason, { uploadVerified: false });
  if (!handle || (typeof handle !== 'object' && typeof handle !== 'function')) {
    return fail('instance-handle-invalid-fail-closed', { uploadVerified: false });
  }
  try {
    d.markInstanceNeedsUpdate(handle, replan);
  } catch {
    return fail('needs-update-marker-threw-no-retry', { uploadVerified: false });
  }
  return pass({ needsUpdateRequested: true, uploadVerified: false, reason: 'upload-requested-not-verified' });
}

// Wiring factory. deps: { markInstanceNeedsUpdate?, log? } injected
// functions (descriptor-read, never getter-invoked).
// config: { enabled, cap, owner } — enabled must be exactly true;
// anything else (including omitted) leaves the wiring disabled with
// zero dep calls, so the default main.js hook is inert. cap follows
// #671 (explicit, 0 = zero allowance). owner must be a token (#673).
export function createDarkMuseRuntimeWiring(deps, config) {
  const cfg = snapshot(config, ['enabled', 'cap', 'owner']);
  const d = snapshot(deps, ['markInstanceNeedsUpdate', 'log']);
  const inert = (state, reason) => Object.freeze({
    ok: false, state, reason, finalPass: false, mergeAllowed: false,
    registerResource: () => fail('wiring-not-ready-fail-closed'),
    requestInstanceUpdate: () => fail('wiring-not-ready-fail-closed', { uploadVerified: false }),
    dispose: () => pass({ state: 'disposed', reason: 'dispose-idempotent' }),
    snapshot: () => fail('wiring-not-ready-fail-closed', { state }),
  });
  if (!cfg || !d) return inert('held', 'malformed-wiring-input-fail-closed');
  if (cfg.enabled !== true) return inert('disabled', 'wiring-disabled-by-default');
  if (!okCap(cfg.cap)) return inert('held', 'capacity-invalid-fail-closed');
  if (!checkOwnerIdentity(cfg.owner, cfg.owner).ok) return inert('held', 'owner-token-required-fail-closed');
  if (d.markInstanceNeedsUpdate !== undefined && typeof d.markInstanceNeedsUpdate !== 'function') {
    return inert('held', 'injected-dep-not-a-function-fail-closed');
  }
  if (d.log !== undefined && typeof d.log !== 'function') {
    return inert('held', 'injected-dep-not-a-function-fail-closed');
  }

  const owner = cfg.owner;
  const cap = cfg.cap;
  const resources = new Map(); // full uuid -> frozen record (#672)
  let disposed = false;
  const log = (msg) => { try { if (d.log) d.log(msg); } catch { /* log never breaks wiring */ } };

  const api = {
    ok: true, state: 'ready', reason: 'wiring-ready-not-merge-approval',
    finalPass: false, mergeAllowed: false,
    // Register a resource under the wiring owner. Identity rules:
    // full UUID, mip unknown preserved, duplicate UUID rejects
    // (no silent overwrite), registry size bounded by cap (#671).
    registerResource(presentedOwner, record) {
      if (disposed) return fail('wiring-disposed-fail-closed');
      const ownerGate = checkOwnerIdentity(owner, presentedOwner);
      if (!ownerGate.ok) return ownerGate;
      const identity = validateResourceIdentity(record);
      if (!identity.ok) return identity;
      if (resources.has(identity.uuid)) return fail('resource-uuid-duplicate-no-overwrite', { uuid: identity.uuid });
      const capGate = evaluateCapacity(cap, resources.size + 1);
      if (!capGate.ok) return capGate;
      const stored = Object.freeze({
        uuid: identity.uuid, mipChain: identity.mipChain, complete: identity.complete,
      });
      resources.set(identity.uuid, stored);
      return pass({ uuid: stored.uuid, mipChain: stored.mipChain, complete: stored.complete, registered: resources.size });
    },
    requestInstanceUpdate(presentedOwner, handle, input) {
      if (disposed) return fail('wiring-disposed-fail-closed', { uploadVerified: false });
      const plan = planInstanceNeedsUpdate(input);
      if (!plan.ok) return plan;
      // The wiring cap bounds instance counts too: a per-instance cap
      // larger than the wiring cap must not widen the allowance.
      const wiringCapGate = evaluateCapacity(cap, plan.count);
      if (!wiringCapGate.ok) return fail(wiringCapGate.reason, { uploadVerified: false });
      return applyInstanceNeedsUpdate(d, owner, presentedOwner, handle, plan);
    },
    // Idempotent; after dispose every operation fail-closes.
    dispose() {
      if (disposed) return pass({ state: 'disposed', reason: 'dispose-idempotent' });
      disposed = true;
      resources.clear();
      log('dark-muse-wiring-disposed');
      return pass({ state: 'disposed', reason: 'disposed' });
    },
    snapshot() {
      return pass({
        state: disposed ? 'disposed' : 'ready', cap,
        registered: resources.size,
        resources: Object.freeze([...resources.values()]),
      });
    },
  };
  log('dark-muse-wiring-ready');
  return Object.freeze(api);
}
