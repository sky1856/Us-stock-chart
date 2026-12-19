// EE2 — material_code_registry
// Standard material-code registry: one code -> one set of default PBR
// properties, shared by every zone and equipment piece. An engine upgrade
// raises the code's values in exactly one place (an override layer) and
// every consumer resolving through the new registry sees the new values.
//
// Pure ES module: no DOM, no randomness, no clock, no I/O. Every function is
// input -> return value, deterministic, and fail-closed on polluted input:
// unknown codes, wrong types, accessor/proxy traps, prototype-pollution keys
// and out-of-range numbers are rejected, never guessed at.
//
// Range policy (explicit): out-of-range property values are REJECTED by
// validation, overrides and resolution. Nothing is silently clamped.
// Callers that truly want clamping must call clampMaterialProperties()
// themselves; it reports exactly which fields it changed.
//
// Immutability: registries and every returned object are deeply frozen
// copies. Applying an override returns a NEW registry; the base registry
// and any earlier registry are never mutated, so an upgrade layer cannot
// pollute the originals other consumers still hold.
//
// This module only defines/resolves values. It does not render anything;
// actual in-engine rendering of these materials is not verified here.

export const REGISTRY_VERSION = 1;
export const BASE_ENGINE_VERSION = '1.0.0';

// Canonical property order. Every material carries exactly these five.
export const MATERIAL_PROPERTY_NAMES = Object.freeze([
  'roughness',
  'metalness',
  'wetMask',
  'aoStrength',
  'rimPower',
]);

// Inclusive [min, max] per property. roughness/metalness/wetMask/aoStrength
// are unit-interval PBR factors; rimPower is a fresnel exponent.
export const MATERIAL_PROPERTY_RANGES = Object.freeze({
  roughness: Object.freeze([0, 1]),
  metalness: Object.freeze([0, 1]),
  wetMask: Object.freeze([0, 1]),
  aoStrength: Object.freeze([0, 1]),
  rimPower: Object.freeze([0, 8]),
});

// The eight standard codes, in registry order.
export const MATERIAL_CODES = Object.freeze([
  'STEEL_BLADE',
  'WET_COBBLE',
  'ANCIENT_STONE',
  'PINE_WOOD',
  'DARK_IRON',
  'GOLD_TRIM',
  'RUNE_GLOW',
  'LEATHER_WORN',
]);

const BASE_PROPERTIES = {
  STEEL_BLADE:   { roughness: 0.32, metalness: 0.90, wetMask: 0.15, aoStrength: 0.35, rimPower: 2.4 },
  WET_COBBLE:    { roughness: 0.48, metalness: 0.00, wetMask: 0.95, aoStrength: 0.75, rimPower: 1.2 },
  ANCIENT_STONE: { roughness: 0.92, metalness: 0.00, wetMask: 0.25, aoStrength: 0.90, rimPower: 0.8 },
  PINE_WOOD:     { roughness: 0.78, metalness: 0.00, wetMask: 0.10, aoStrength: 0.55, rimPower: 1.0 },
  DARK_IRON:     { roughness: 0.55, metalness: 0.85, wetMask: 0.20, aoStrength: 0.60, rimPower: 1.6 },
  GOLD_TRIM:     { roughness: 0.28, metalness: 1.00, wetMask: 0.05, aoStrength: 0.30, rimPower: 3.0 },
  RUNE_GLOW:     { roughness: 0.40, metalness: 0.10, wetMask: 0.00, aoStrength: 0.20, rimPower: 4.5 },
  LEATHER_WORN:  { roughness: 0.85, metalness: 0.00, wetMask: 0.15, aoStrength: 0.65, rimPower: 0.9 },
};

// New codes introduced by an engine upgrade must look like standard codes:
// uppercase ASCII, digits and underscores, 3-64 chars, starting with a
// letter. This also excludes '__proto__', 'constructor' style keys and any
// whitespace/case variant — codes are exact, never normalized.
const CODE_PATTERN = /^[A-Z][A-Z0-9_]{2,63}$/;
const ENGINE_VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

// ---------------------------------------------------------------- helpers

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

// Read an object's own enumerable string keys without invoking accessors.
// Returns null for anything polluted: non-plain objects, symbol keys,
// non-enumerable own keys, accessor properties, or traps that throw.
function readPlainEntries(value) {
  if (!isPlainObject(value)) return null;
  try {
    if (Object.getOwnPropertySymbols(value).length > 0) return null;
    const names = Object.getOwnPropertyNames(value);
    const keys = Object.keys(value);
    if (names.length !== keys.length) return null;
    const entries = new Map();
    for (const key of keys) {
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc || !('value' in desc)) return null;
      entries.set(key, desc.value);
    }
    return entries;
  } catch {
    return null;
  }
}

function normalizeZero(n) {
  return n === 0 ? 0 : n;
}

function freezeProperties(props) {
  const out = {};
  for (const name of MATERIAL_PROPERTY_NAMES) out[name] = normalizeZero(props[name]);
  return Object.freeze(out);
}

function fail(error, details) {
  return Object.freeze({
    ok: false,
    error,
    details: Object.freeze(details ? [...details] : []),
  });
}

// Validate a property bag. partial=true allows a non-empty subset (override
// of a known code); partial=false requires exactly all five (new code).
// Returns { ok:true, value } with a frozen copy, or { ok:false, details }.
function validateProperties(input, partial, path) {
  const entries = readPlainEntries(input);
  if (!entries) return { ok: false, details: [`${path}: not a plain object`] };
  const details = [];
  for (const key of [...entries.keys()].sort()) {
    if (!MATERIAL_PROPERTY_NAMES.includes(key)) details.push(`${path}.${key}: unknown property`);
  }
  if (partial && entries.size === 0) details.push(`${path}: empty override`);
  const value = {};
  for (const name of MATERIAL_PROPERTY_NAMES) {
    if (!entries.has(name)) {
      if (!partial) details.push(`${path}.${name}: missing`);
      continue;
    }
    const v = entries.get(name);
    const [min, max] = MATERIAL_PROPERTY_RANGES[name];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      details.push(`${path}.${name}: not a finite number`);
    } else if (v < min || v > max) {
      details.push(`${path}.${name}: out of range [${min}, ${max}]`);
    } else {
      value[name] = normalizeZero(v);
    }
  }
  if (details.length > 0) return { ok: false, details };
  return { ok: true, value: Object.freeze(value) };
}

export function isMaterialCodeFormat(code) {
  return typeof code === 'string' && CODE_PATTERN.test(code);
}

export function isValidEngineVersion(version) {
  return typeof version === 'string' && ENGINE_VERSION_PATTERN.test(version);
}

// -1 / 0 / 1, or null when either side is not a valid engine version.
export function compareEngineVersions(a, b) {
  if (!isValidEngineVersion(a) || !isValidEngineVersion(b)) return null;
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  }
  return 0;
}

// ------------------------------------------------------------- registries

function buildRegistry(engineVersion, materialsMap) {
  const materials = Object.create(null);
  for (const [code, props] of materialsMap) materials[code] = freezeProperties(props);
  return Object.freeze({
    registryVersion: REGISTRY_VERSION,
    engineVersion,
    materials: Object.freeze(materials),
  });
}

function baseMaterialsMap() {
  const map = new Map();
  for (const code of MATERIAL_CODES) map.set(code, { ...BASE_PROPERTIES[code] });
  return map;
}

export const BASE_REGISTRY = buildRegistry(BASE_ENGINE_VERSION, baseMaterialsMap());

// Structural validation of a registry handed back to us. A registry is only
// trusted if it carries every standard code with exactly the five in-range
// properties; anything else (missing codes, extra fields, polluted entries)
// fails closed instead of resolving partial data.
function readRegistry(registry) {
  const entries = readPlainEntries(registry);
  if (!entries) return null;
  const keys = [...entries.keys()].sort();
  if (keys.join(',') !== 'engineVersion,materials,registryVersion') return null;
  if (entries.get('registryVersion') !== REGISTRY_VERSION) return null;
  if (!isValidEngineVersion(entries.get('engineVersion'))) return null;
  const materialEntries = readPlainEntries(entries.get('materials'));
  if (!materialEntries) return null;
  for (const code of MATERIAL_CODES) {
    if (!materialEntries.has(code)) return null;
  }
  const map = new Map();
  // Standard codes first (registry order), then upgrade codes sorted, so
  // listing order is deterministic regardless of input key order.
  const extra = [...materialEntries.keys()].filter((c) => !MATERIAL_CODES.includes(c)).sort();
  for (const code of [...MATERIAL_CODES, ...extra]) {
    if (!isMaterialCodeFormat(code)) return null;
    const checked = validateProperties(materialEntries.get(code), false, `materials.${code}`);
    if (!checked.ok) return null;
    map.set(code, { ...checked.value });
  }
  return { engineVersion: entries.get('engineVersion'), materials: map };
}

// Apply one override layer on top of a materials map. Known codes take a
// partial property bag; a brand-new code must define all five properties.
// Returns { ok:true, materials } (a fresh map) or { ok:false, details }.
// The input map is never mutated.
function applyOverrides(materials, overrides) {
  const entries = readPlainEntries(overrides);
  if (!entries) return { ok: false, details: ['overrides: not a plain object'] };
  const details = [];
  const next = new Map();
  for (const [code, props] of materials) next.set(code, { ...props });
  const newCodes = [];
  for (const code of [...entries.keys()].sort()) {
    if (!isMaterialCodeFormat(code)) {
      details.push(`overrides.${code}: invalid material code`);
      continue;
    }
    const known = next.has(code);
    const checked = validateProperties(entries.get(code), known, `overrides.${code}`);
    if (!checked.ok) {
      details.push(...checked.details);
      continue;
    }
    if (known) {
      next.set(code, { ...next.get(code), ...checked.value });
    } else {
      next.set(code, { ...checked.value });
      newCodes.push(code);
    }
  }
  if (details.length > 0) return { ok: false, details };
  // Rebuild in deterministic order: existing order, then new codes sorted.
  const ordered = new Map();
  for (const code of materials.keys()) ordered.set(code, next.get(code));
  for (const code of newCodes.sort()) ordered.set(code, next.get(code));
  return { ok: true, materials: ordered };
}

function readOptions(options, allowedKeys) {
  if (options === undefined) return new Map();
  const entries = readPlainEntries(options);
  if (!entries) return null;
  for (const key of entries.keys()) {
    if (!allowedKeys.includes(key)) return null;
  }
  return entries;
}

// Create a registry for an engine version, optionally with an override
// layer. This is the engine-upgrade hook: bump engineVersion, pass the
// changed codes, hand the returned registry to every consumer.
//   createMaterialRegistry()
//   createMaterialRegistry({ engineVersion: '4.2.0',
//     overrides: { STEEL_BLADE: { roughness: 0.25 } } })
// Downgrading below the base engine version is rejected.
export function createMaterialRegistry(options) {
  const opts = readOptions(options, ['engineVersion', 'overrides']);
  if (!opts) return fail('invalid_options');
  const engineVersion = opts.has('engineVersion') ? opts.get('engineVersion') : BASE_ENGINE_VERSION;
  if (!isValidEngineVersion(engineVersion)) return fail('invalid_engine_version');
  if (compareEngineVersions(engineVersion, BASE_ENGINE_VERSION) < 0) {
    return fail('engine_version_below_base');
  }
  const overrides = opts.has('overrides') ? opts.get('overrides') : {};
  const applied = applyOverrides(baseMaterialsMap(), overrides);
  if (!applied.ok) return fail('invalid_overrides', applied.details);
  return Object.freeze({
    ok: true,
    registry: buildRegistry(engineVersion, applied.materials),
  });
}

// Layer a further upgrade on an existing registry. The new engine version
// must be >= the registry's current version; the original registry is
// returned untouched (a brand-new frozen registry is produced).
export function withEngineOverrides(registry, options) {
  const current = readRegistry(registry);
  if (!current) return fail('invalid_registry');
  const opts = readOptions(options, ['engineVersion', 'overrides']);
  if (!opts || !opts.has('engineVersion')) return fail('invalid_options');
  const engineVersion = opts.get('engineVersion');
  if (!isValidEngineVersion(engineVersion)) return fail('invalid_engine_version');
  if (compareEngineVersions(engineVersion, current.engineVersion) < 0) {
    return fail('engine_version_downgrade');
  }
  const overrides = opts.has('overrides') ? opts.get('overrides') : {};
  const applied = applyOverrides(current.materials, overrides);
  if (!applied.ok) return fail('invalid_overrides', applied.details);
  return Object.freeze({
    ok: true,
    registry: buildRegistry(engineVersion, applied.materials),
  });
}

// -------------------------------------------------------------- resolution

export function listMaterialCodes(registry) {
  const target = registry === undefined ? readRegistry(BASE_REGISTRY) : readRegistry(registry);
  if (!target) return fail('invalid_registry');
  return Object.freeze({ ok: true, codes: Object.freeze([...target.materials.keys()]) });
}

export function hasMaterial(registry, code) {
  const target = readRegistry(registry);
  if (!target || typeof code !== 'string') return false;
  return target.materials.has(code);
}

// Resolve one code against a registry. Unknown or malformed codes fail
// closed — there is no default/fallback material.
export function resolveMaterial(registry, code) {
  const target = readRegistry(registry);
  if (!target) return fail('invalid_registry');
  if (typeof code !== 'string' || !target.materials.has(code)) {
    return fail('unknown_material_code');
  }
  return Object.freeze({
    ok: true,
    code,
    engineVersion: target.engineVersion,
    properties: freezeProperties(target.materials.get(code)),
  });
}

// Convenience: resolve against the base registry.
export function getMaterial(code) {
  return resolveMaterial(BASE_REGISTRY, code);
}

// One-shot upgrade resolution without holding a registry:
// resolve with an override layer applied for a single lookup.
export function resolveMaterialWithOverrides(code, options) {
  const created = createMaterialRegistry(options);
  if (!created.ok) return created;
  return resolveMaterial(created.registry, code);
}

// ------------------------------------------------- explicit clamp (opt-in)

// The ONLY clamping path, and it is explicit: finite out-of-range values
// are clamped and reported in `clamped`; non-finite / wrong-type / unknown
// or missing properties are still rejected. Validation elsewhere rejects
// out-of-range values outright.
export function clampMaterialProperties(input) {
  const entries = readPlainEntries(input);
  if (!entries) return fail('invalid_properties', ['properties: not a plain object']);
  const details = [];
  for (const key of [...entries.keys()].sort()) {
    if (!MATERIAL_PROPERTY_NAMES.includes(key)) details.push(`properties.${key}: unknown property`);
  }
  const value = {};
  const clamped = [];
  for (const name of MATERIAL_PROPERTY_NAMES) {
    if (!entries.has(name)) {
      details.push(`properties.${name}: missing`);
      continue;
    }
    const v = entries.get(name);
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      details.push(`properties.${name}: not a finite number`);
      continue;
    }
    const [min, max] = MATERIAL_PROPERTY_RANGES[name];
    const c = Math.min(max, Math.max(min, v));
    if (c !== v) clamped.push(name);
    value[name] = normalizeZero(c);
  }
  if (details.length > 0) return fail('invalid_properties', details);
  return Object.freeze({
    ok: true,
    properties: freezeProperties(value),
    clamped: Object.freeze(clamped),
  });
}

// Validate a full property bag without clamping (reject policy).
export function validateMaterialProperties(input) {
  const checked = validateProperties(input, false, 'properties');
  if (!checked.ok) return fail('invalid_properties', checked.details);
  return Object.freeze({ ok: true, properties: freezeProperties(checked.value) });
}
