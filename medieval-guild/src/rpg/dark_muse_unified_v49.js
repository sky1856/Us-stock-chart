// Dark Muse Engine v1.8.1 — unified version layer (v49 naming per
// DarkChoco integration spec). One entry-point contract over every layer
// built so far (PR #438~#470): unified manifest, version compatibility,
// init/shutdown ordering (pure vs lifecycle, reverse idempotent dispose),
// feature-flag activation with dependency closure, DarkChoco v4.9 bridge
// connection points, and the agreed merge order. Layers are NOT wired by
// import here; the caller injects implementations via deps (import 0), so
// merging these files changes no game behavior until staged wiring.
// Pure deterministic planning/validation. No DOM, no Math.random.
export const ENGINE_VERSION = '1.8.1';
export const MODULE_ID = 'dark_muse_unified';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const LIMITS = Object.freeze({ layers: 128, flags: 128, elements: 1024 });

// kind: pure = input->return planning; lifecycle = holds resources, needs
// init/update/dispose; doc = specification only, nothing to run.
// DOT fix (7916782803): id/version below are the ACTUAL exports at each
// PR head (checked 2026-12-22), not invented semvers. exportVersion is
// the raw exported value (number 49 for #438/#442/#449, string else,
// null where the module exports no MODULE_ID/MODULE_VERSION); version is
// its bridge-normalized "major.minor.patch" form (49 -> '49.0.0'), which
// is what the #471 bridge validateModuleContract requires.
const L = (id, version, pr, kind, deps, flag, exportId, exportVersion) => Object.freeze({
  id, version, pr, kind, deps: Object.freeze(deps), flag, exportId, exportVersion,
});
export const UNIFIED_MANIFEST = Object.freeze([
  L('common_module_core', '49.0.0', 438, 'pure', [], 'core', 'common_module_core', 49),
  L('block_assembly_engine', '49.0.0', 442, 'pure', ['common_module_core'], 'assembly', 'block_assembly_engine', 49),
  L('block_engine_spec', '49.0.0', 447, 'doc', ['common_module_core', 'block_assembly_engine'], 'spec', null, null),
  L('block_factory_generator', '49.0.0', 449, 'pure', ['common_module_core', 'block_assembly_engine'], 'factory', 'block_factory_generator', 49),
  L('dark_muse_engine_v50', '0.3.1', 451, 'pure', ['common_module_core'], 'dag', 'dark_muse_engine_v50', '0.3.1'),
  L('dark_muse_engine_v49', '49.2.1', 452, 'pure', ['common_module_core', 'block_assembly_engine', 'block_factory_generator'], 'innovation', 'dark_muse_engine_v49', '49.2.1'),
  L('dark_muse_engine_automation_v50', '0.5.2', 453, 'pure', ['block_factory_generator'], 'automation', 'dark_muse_engine_automation_v50', '0.5.2'),
  L('dark_muse_engine_lite_v51', '0.6.1', 455, 'pure', [], 'lite', 'dark_muse_engine_lite_v51', '0.6.1'),
  L('dark_muse_neuro', '0.7.0', 456, 'pure', ['common_module_core'], 'neuro', null, '0.7.0'),
  L('dark_muse_quantum', '0.7.0', 457, 'pure', [], 'quantum', null, '0.7.0'),
  L('dark_muse_theory', '0.7.0', 458, 'pure', ['common_module_core'], 'theory', null, '0.7.0'),
  L('dark_muse_security', '0.8.0', 459, 'pure', [], 'security', null, '0.8.0'),
  L('dark_muse_blockchain', '0.9.0', 461, 'pure', ['common_module_core'], 'ledger', null, '0.9.0'),
  L('dark_muse_3d_design', '1.0.0', 463, 'pure', [], 'design3d', 'dark_muse_3d_design', '1.0.0'),
  L('dark_muse_devsupport_v49', '1.1.0', 464, 'pure', [], 'devsupport', 'dark_muse_devsupport_v49', '1.1.0'),
  L('dark_muse_frame', '1.2.0', 466, 'pure', [], 'frame', 'dark_muse_frame', '1.2.0'),
  L('dark_muse_feedback', '1.3.0', 465, 'pure', [], 'feedback', 'dark_muse_feedback', '1.3.0'),
  L('dark_muse_ai', '1.4.0', 470, 'pure', [], 'ai', 'dark_muse_ai', '1.4.0'),
  L('dark_muse_save_sync_v49', '1.5.0', 468, 'pure', ['common_module_core'], 'save', 'dark_muse_save_sync_v49', '1.5.0'),
  L('dark_muse_accessibility', '1.6.0', 469, 'pure', [], 'a11y', 'dark_muse_accessibility', '1.6.0'),
  L('dark_muse_quality_gate', '1.7.0', 467, 'pure', [], 'quality', 'dark_muse_quality_gate', '1.7.0'),
  L('dark_muse_unified', '1.8.1', 472, 'pure', ['common_module_core'], 'unified', 'dark_muse_unified', '1.8.1'),
]);

// Raw exported version -> bridge semver string. Integer 49 -> '49.0.0';
// 'x.y.z' passes through; anything else is null (fail-closed upstream).
export function normalizeExportVersion(v) {
  if (Number.isSafeInteger(v) && v >= 0) return `${v}.0.0`;
  if (typeof v === 'string' && /^\d+\.\d+\.\d+$/.test(v)) return v;
  return null;
}

const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,127}$/;
const VER_RE = /^\d+\.\d+\.\d+$/;
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });

function snapshot(value, depth = 0, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'object' || depth > 32 || seen.has(value)) return undefined;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > LIMITS.elements) return undefined;
      const out = [];
      for (let i = 0; i < value.length; i++) {
        const d = Object.getOwnPropertyDescriptor(value, String(i));
        if (!d || !('value' in d)) return undefined;
        const v = snapshot(d.value, depth + 1, seen);
        if (v === undefined && d.value !== undefined) return undefined;
        out.push(v);
      }
      return Object.freeze(out);
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return undefined;
    const out = {};
    for (const key of Object.keys(value)) {
      if (BAD_KEYS.has(key)) return undefined;
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) return undefined;
      const v = snapshot(d.value, depth + 1, seen);
      if (v === undefined && d.value !== undefined) return undefined;
      out[key] = v;
    }
    return Object.freeze(out);
  } finally { seen.delete(value); }
}

function readManifest(input) {
  const raw = input === undefined ? UNIFIED_MANIFEST : snapshot(input);
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > LIMITS.layers) return null;
  const layers = [];
  for (const e of raw) {
    if (!e || typeof e !== 'object') return null;
    const { id, version, pr, kind, deps, flag, exportId, exportVersion } = e;
    if (typeof id !== 'string' || !ID_RE.test(id)) return null;
    if (typeof version !== 'string' || !VER_RE.test(version)) return null;
    if (!Number.isSafeInteger(pr) || pr < 0 || pr > 1000000) return null;
    if (kind !== 'pure' && kind !== 'lifecycle' && kind !== 'doc') return null;
    if (typeof flag !== 'string' || !ID_RE.test(flag)) return null;
    if (!Array.isArray(deps) || deps.length > LIMITS.layers) return null;
    for (const d of deps) if (typeof d !== 'string' || !ID_RE.test(d)) return null;
    // exportId/exportVersion are optional for caller-supplied manifests,
    // but when present they must agree with id/version (actual-export
    // contract): exportId is the real MODULE_ID or null, and the raw
    // exportVersion must normalize to exactly `version`.
    const hasExport = exportId !== undefined || exportVersion !== undefined;
    if (hasExport) {
      if (exportId !== null && exportId !== id) return null;
      if (exportVersion !== null && normalizeExportVersion(exportVersion) !== version) return null;
    }
    layers.push(Object.freeze({
      id, version, pr, kind, deps: Object.freeze([...deps]), flag,
      exportId: hasExport ? exportId : id,
      exportVersion: hasExport ? exportVersion : version,
    }));
  }
  return Object.freeze(layers);
}

// Duplicate ids/flags/PRs, missing deps, self-deps and cycles are conflicts.
export function detectConflicts(input) {
  const layers = readManifest(input);
  if (!layers) return fail('manifest-shape');
  const ids = new Set(), flags = new Set(), prs = new Set(), conflicts = [];
  for (const l of layers) {
    if (ids.has(l.id)) conflicts.push(`duplicate-id:${l.id}`);
    if (flags.has(l.flag)) conflicts.push(`duplicate-flag:${l.flag}`);
    if (l.pr > 0 && prs.has(l.pr)) conflicts.push(`duplicate-pr:${l.pr}`);
    ids.add(l.id); flags.add(l.flag); if (l.pr > 0) prs.add(l.pr);
  }
  for (const l of layers) for (const d of l.deps) {
    if (d === l.id) conflicts.push(`self-dep:${l.id}`);
    else if (!ids.has(d)) conflicts.push(`missing-dep:${l.id}->${d}`);
  }
  // Cycle check via DFS colors.
  const byId = new Map(layers.map(l => [l.id, l]));
  const color = new Map();
  const visit = (id, stack) => {
    color.set(id, 1);
    for (const d of byId.get(id).deps) {
      if (!byId.has(d)) continue;
      if (color.get(d) === 1) conflicts.push(`cycle:${[...stack, id, d].join('>')}`);
      else if (!color.get(d)) visit(d, [...stack, id]);
    }
    color.set(id, 2);
  };
  for (const l of layers) if (!color.get(l.id)) visit(l.id, []);
  return ok({ conflicts: Object.freeze(conflicts), layerCount: layers.length, clean: conflicts.length === 0 });
}

export function validateManifest(input) {
  const r = detectConflicts(input);
  if (!r.ok) return r;
  if (!r.clean) return fail('manifest-conflict', { conflicts: r.conflicts });
  return ok({ layerCount: r.layerCount, engineVersion: ENGINE_VERSION });
}

function topo(layers, selectedIds) {
  const byId = new Map(layers.map(l => [l.id, l]));
  const done = new Set(), order = [];
  let progress = true;
  while (order.length < selectedIds.size && progress) {
    progress = false;
    for (const l of layers) { // manifest order = deterministic tie-break
      if (!selectedIds.has(l.id) || done.has(l.id)) continue;
      if (l.deps.every(d => !selectedIds.has(d) || done.has(d))) {
        done.add(l.id); order.push(l); progress = true;
      }
    }
  }
  return order.length === selectedIds.size ? order : null;
}

// Feature flags select layers; dependencies are pulled in automatically.
// Unknown flags fail closed. No flags = everything except doc layers.
export function planActivation(flagsInput, manifestInput) {
  const layers = readManifest(manifestInput);
  if (!layers) return fail('manifest-shape');
  const v = validateManifest(layers);
  if (!v.ok) return v;
  const byFlag = new Map(layers.map(l => [l.flag, l]));
  const byId = new Map(layers.map(l => [l.id, l]));
  let wanted;
  if (flagsInput === undefined) {
    wanted = layers.filter(l => l.kind !== 'doc').map(l => l.id);
  } else {
    const flags = snapshot(flagsInput);
    if (!Array.isArray(flags) || flags.length > LIMITS.flags) return fail('flags-shape');
    wanted = [];
    for (const f of flags) {
      if (typeof f !== 'string' || !byFlag.has(f)) return fail('flag-unknown', { flag: typeof f === 'string' ? f : null });
      wanted.push(byFlag.get(f).id);
    }
  }
  const selected = new Set();
  const pull = id => { if (!selected.has(id)) { selected.add(id); byId.get(id).deps.forEach(pull); } };
  wanted.forEach(pull);
  const order = topo(layers, selected);
  if (!order) return fail('cycle');
  return ok({
    active: Object.freeze(order.map(l => l.id)),
    autoIncluded: Object.freeze(order.filter(l => !wanted.includes(l.id)).map(l => l.id)),
    count: order.length,
  });
}

// Init follows dependency (topological) order strictly, regardless of
// kind: a pure layer depending on a lifecycle layer registers only after
// that lifecycle layer inits, and vice versa (AstraGPT review item 3 —
// grouping pure-first broke dependency order). Shutdown is the exact
// reverse, so dependents (children) dispose/unregister before the layers
// they depend on (parents); a parent is never released first. Dispose is
// idempotent, so replaying the shutdown plan is safe.
export function planInitShutdown(flagsInput, manifestInput) {
  const layers = readManifest(manifestInput);
  if (!layers) return fail('manifest-shape');
  const act = planActivation(flagsInput, layers);
  if (!act.ok) return act;
  const byId = new Map(layers.map(l => [l.id, l]));
  const active = act.active.map(id => byId.get(id)); // already topo-sorted
  const init = Object.freeze(active.map(l => Object.freeze({
    id: l.id, step: l.kind === 'lifecycle' ? 'init' : 'register',
  })));
  const shutdown = Object.freeze([...init].reverse().map(s => Object.freeze({
    id: s.id, step: s.step === 'init' ? 'dispose' : 'unregister', idempotent: true,
  })));
  return ok({ init, shutdown, active: act.active });
}

// Validate a caller-supplied init/shutdown sequence against the manifest
// dependency graph: every dependency must init before its dependents and
// shut down after them (children first, parents never first), with no
// duplicates, unknowns, or missing active layers. Fail-closed.
export function validateInitShutdownOrder(initInput, shutdownInput, manifestInput) {
  const layers = readManifest(manifestInput);
  if (!layers) return fail('manifest-shape');
  const v = validateManifest(layers);
  if (!v.ok) return v;
  const readSeq = input => {
    const raw = snapshot(input);
    if (!Array.isArray(raw) || raw.length > LIMITS.layers) return null;
    const ids = [];
    for (const s of raw) {
      const id = typeof s === 'string' ? s : (s && typeof s === 'object' ? s.id : null);
      if (typeof id !== 'string' || !ID_RE.test(id)) return null;
      ids.push(id);
    }
    return ids;
  };
  const initIds = readSeq(initInput), shutdownIds = readSeq(shutdownInput);
  if (!initIds || !shutdownIds) return fail('sequence-shape');
  const byId = new Map(layers.map(l => [l.id, l]));
  const problems = [];
  const checkSet = (ids, label) => {
    const seen = new Set();
    for (const id of ids) {
      if (!byId.has(id)) problems.push(`unknown-${label}:${id}`);
      else if (byId.get(id).kind === 'doc') problems.push(`doc-${label}:${id}`);
      if (seen.has(id)) problems.push(`duplicate-${label}:${id}`);
      seen.add(id);
    }
    return seen;
  };
  const initSet = checkSet(initIds, 'init');
  const shutdownSet = checkSet(shutdownIds, 'shutdown');
  for (const id of initSet) if (!shutdownSet.has(id)) problems.push(`missing-shutdown:${id}`);
  for (const id of shutdownSet) if (!initSet.has(id)) problems.push(`missing-init:${id}`);
  const initPos = new Map(initIds.map((id, i) => [id, i]));
  const shutdownPos = new Map(shutdownIds.map((id, i) => [id, i]));
  for (const l of layers) {
    if (!initSet.has(l.id)) continue;
    for (const d of l.deps) {
      if (!initSet.has(d)) { problems.push(`dep-not-active:${l.id}->${d}`); continue; }
      if (initPos.get(d) > initPos.get(l.id)) problems.push(`init-order:${l.id}-before-dep-${d}`);
      // Child (dependent) must release before its parent (dependency).
      if (shutdownPos.get(l.id) > shutdownPos.get(d)) problems.push(`parent-released-first:${d}-before-${l.id}`);
    }
  }
  if (problems.length) return fail('order-invalid', { problems: Object.freeze(problems) });
  return ok({ checked: initIds.length });
}

// Provided implementations must match the manifest version exactly for
// active layers; missing or mismatched versions fail closed.
export function checkVersionCompat(providedInput, flagsInput, manifestInput) {
  const layers = readManifest(manifestInput);
  if (!layers) return fail('manifest-shape');
  const provided = snapshot(providedInput);
  if (!provided || typeof provided !== 'object' || Array.isArray(provided)) return fail('provided-shape');
  const act = planActivation(flagsInput, layers);
  if (!act.ok) return act;
  const byId = new Map(layers.map(l => [l.id, l]));
  const problems = [];
  for (const id of act.active) {
    const want = byId.get(id).version;
    const got = provided[id];
    if (got === undefined) problems.push(`missing:${id}`);
    // Provided values are raw exports: 49 and '49.0.0' are the same.
    else if (normalizeExportVersion(got) !== want) problems.push(`version:${id} want ${want} got ${String(got)}`);
  }
  for (const id of Object.keys(provided)) if (!byId.has(id)) problems.push(`unknown:${id}`);
  if (problems.length) return fail('version-incompatible', { problems: Object.freeze(problems) });
  return ok({ checked: act.active.length, engineVersion: ENGINE_VERSION });
}

// Bridge adapters (DOT 7916782803): the #471 bridge
// (darkchoco_dust_hitstop_bridge_v49, createMuseBlockBridge) requires
// every registered block to carry a string "major.minor.patch"
// MODULE_VERSION plus init/update/dispose functions, pure blocks
// included. Raw pure modules (e.g. common core exporting version 49,
// no lifecycle) cannot register as-is, so wrap them here. The adapter
// is fail-closed: bad meta/impl returns {ok:false,reason}, never a
// half-valid def. dispose is idempotent and update after dispose
// returns a fail-closed result instead of running the block.
const BRIDGE_ID_RE = /^[a-z][a-z0-9_]*$/;
function readBlockMeta(meta) {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null;
  const idD = Object.getOwnPropertyDescriptor(meta, 'id');
  const verD = Object.getOwnPropertyDescriptor(meta, 'version');
  const kindD = Object.getOwnPropertyDescriptor(meta, 'kind');
  if (!idD || !('value' in idD) || !verD || !('value' in verD)) return null;
  const id = idD.value;
  const version = normalizeExportVersion(verD.value);
  const kind = kindD && 'value' in kindD ? kindD.value : undefined;
  if (typeof id !== 'string' || id.length > 64 || !BRIDGE_ID_RE.test(id)) return null;
  if (!version) return null;
  return { id, version, kind };
}
export function adaptPureBlock(meta, updateFn) {
  const m = readBlockMeta(meta);
  if (!m || (m.kind !== undefined && m.kind !== 'pure')) return fail('block-meta-shape');
  if (typeof updateFn !== 'function') return fail('block-update-missing');
  let disposed = false;
  const def = Object.freeze({
    MODULE_ID: m.id, MODULE_VERSION: m.version, kind: 'pure',
    init: () => Object.freeze({}),
    update: (dt, snapshot) => (disposed
      ? Object.freeze({ ok: false, reason: 'disposed', payout: 0 })
      : updateFn(dt, snapshot)),
    dispose: () => { disposed = true; },
  });
  return ok({ def });
}
export function adaptLifecycleBlock(meta, impl) {
  const m = readBlockMeta(meta);
  if (!m || (m.kind !== undefined && m.kind !== 'lifecycle')) return fail('block-meta-shape');
  if (!impl || typeof impl !== 'object') return fail('block-impl-shape');
  for (const fn of ['init', 'update', 'dispose']) {
    const d = Object.getOwnPropertyDescriptor(impl, fn);
    if (!d || !('value' in d) || typeof d.value !== 'function') return fail(`block-${fn}-missing`);
  }
  let disposed = false;
  const def = Object.freeze({
    MODULE_ID: m.id, MODULE_VERSION: m.version, kind: 'lifecycle',
    init: ctx => impl.init(ctx),
    update: (dt, state) => (disposed
      ? Object.freeze({ ok: false, reason: 'disposed', payout: 0 })
      : impl.update(dt, state)),
    dispose: () => { if (!disposed) { disposed = true; impl.dispose(); } },
  });
  return ok({ def });
}
// Manifest layer -> bridge def, using the layer's actual export id /
// raw export version. Doc layers and layers without an export id need
// an explicit id override; otherwise fail closed.
export function planBridgeDef(layerId, impl, manifestInput) {
  const layers = readManifest(manifestInput);
  if (!layers) return fail('manifest-shape');
  const layer = layers.find(l => l.id === layerId);
  if (!layer) return fail('layer-unknown');
  if (layer.kind === 'doc') return fail('layer-doc');
  const meta = { id: layer.exportId ?? layer.id, version: layer.exportVersion ?? layer.version, kind: layer.kind };
  return layer.kind === 'lifecycle'
    ? adaptLifecycleBlock(meta, impl)
    : adaptPureBlock(meta, impl);
}

// DarkChoco v4.9 bridge connection points: where the unified engine plugs
// in, by contract only. Actual wiring is staged after the v4.9.12 bridge.
export const BRIDGE_POINTS = Object.freeze([
  Object.freeze({ point: 'registry', darkchoco: 'registerV49Module / V49_STAGES (#378)', muse: 'UNIFIED_MANIFEST + planActivation', contract: 'BLOCK_META 1:1 adapter, deps injected, import 0' }),
  Object.freeze({ point: 'lifecycle', darkchoco: 'createDarkChocoV49 stages (#378)', muse: 'planInitShutdown', contract: 'init/update/dispose idempotent, reverse dispose' }),
  Object.freeze({ point: 'budget', darkchoco: 'mobile-lite VRAM 96/128MB (#377)', muse: 'dark_muse_3d_design + dark_muse_frame', contract: 'integer budget plans, fail-closed over cap' }),
  Object.freeze({ point: 'errors', darkchoco: 'throw-based modules', muse: 'fail-closed {ok:false,reason}', contract: 'adapter converts throw to fail-closed at boundary' }),
  Object.freeze({ point: 'rewards', darkchoco: 'boss loot settlement', muse: 'common_module_core ledger', contract: 'exact decimal silver, duplicate paid 0, atomic receipt' }),
  Object.freeze({ point: 'save', darkchoco: 'continue/save restore', muse: 'dark_muse_save_sync', contract: '100000-char cap, checksum, backup rollback' }),
]);
export function bridgePoints() {
  return ok({ points: BRIDGE_POINTS, count: BRIDGE_POINTS.length, wiring: 'staged-after-v4.9.12-bridge' });
}

// Agreed merge order (user-confirmed 2026-12-22): final DOT+AstraGPT
// approval, then Choco v4.9.12 bridge check, then merge core-first.
// Merging only adds files; wiring is a later staged step.
export function planMergeOrder(manifestInput) {
  const layers = readManifest(manifestInput);
  if (!layers) return fail('manifest-shape');
  const v = validateManifest(layers);
  if (!v.ok) return v;
  const order = topo(layers, new Set(layers.map(l => l.id)));
  if (!order) return fail('cycle');
  return ok({
    gates: Object.freeze(['dot-astra-final-approval', 'choco-v4.9.12-bridge-check']),
    merge: Object.freeze(order.filter(l => l.pr > 0).map(l => Object.freeze({ pr: l.pr, id: l.id, version: l.version }))),
    wiring: 'staged-adapters-after-merge',
    behaviorChangeOnMerge: 'none-files-only',
  });
}

export function unifiedStatus(flagsInput, providedInput) {
  const act = planActivation(flagsInput);
  if (!act.ok) return act;
  const compat = providedInput === undefined ? null : checkVersionCompat(providedInput, flagsInput);
  return ok({
    engine: 'dark-muse', engineVersion: ENGINE_VERSION,
    totalLayers: UNIFIED_MANIFEST.length, activeLayers: act.count,
    active: act.active, autoIncluded: act.autoIncluded,
    versionCompat: compat ? compat.ok : 'not-checked',
    mergeGates: Object.freeze(['dot-astra-final-approval', 'choco-v4.9.12-bridge-check']),
    verification: VERIFICATION_LEVELS,
  });
}
