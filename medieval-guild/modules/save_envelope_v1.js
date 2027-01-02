// save_envelope_v1 — versioned save envelope with checksum and migration.
//
// Contract:
// - Deterministic: canonical JSON (object keys sorted, arrays in order) is
//   hashed with FNV-1a 64-bit. No randomness, no clock reads, no browser
//   globals, no I/O. Identical payloads always yield identical envelopes.
// - The checksum is an integrity check against corruption and casual
//   tampering. It is NOT a cryptographic signature: anyone who knows this
//   format can recompute it, so it must not be treated as anti-cheat proof.
// - Fail-closed: schema, version, or checksum problems return
//   { ok:false, error:{code,message} } and never leak the payload.
// - Create vs restore are distinct operations:
//     createEnvelope  — mints a brand-new v3 envelope (revision 1,
//                       origin "create", previousChecksum null). Wrapping an
//                       existing envelope as a payload is refused.
//     updateEnvelope  — next revision of a valid v3 envelope, chained via
//                       previousChecksum. Slot identity cannot change.
//     migrateEnvelope — upgrades a valid legacy (v1/v2) envelope to v3
//                       (origin "migration"); payload preserved exactly.
//     restoreEnvelope — validates (and migrates in memory when legacy) and
//                       returns a frozen payload copy. It never mints a new
//                       revision and never mutates its input. Its options
//                       argument is REQUIRED: exactly { minRevision }, the
//                       newest revision the host knows for the slot (pass 1
//                       only when the host knows no newer revision exists).
//     verifyEnvelope  — integrity check only; returns no payload.
//
// Envelope schemas (exact field sets, anything else is rejected):
//   v1: { format, version:1, slot, data, checksum }
//   v2: { format, version:2, slotId, revision, payload, checksum }
//   v3: { format, version:3, slotId, revision, origin, previousChecksum,
//         payload, checksum }   origin: "create" | "update" | "migration"
// In every version, checksum = fnv1a64Hex(canonical(unsignedEnvelope))
// where unsignedEnvelope is the envelope without its checksum field.
//
// Hardening (fail-closed, applies at every nesting level):
// - Dangerous keys (__proto__, constructor, prototype) are refused anywhere
//   in a value/payload, so a restored payload can never pollute prototypes
//   when the host merges it into live state.
// - Negative numbers are refused anywhere in a value/payload (save fields
//   are counts/amounts/levels; a negative means corruption or tampering).
//   -0 was already refused. Hosts must offset signed data before saving.
// - Stale revisions: restoreEnvelope REQUIRES { minRevision }; omitting
//   it (or passing anything but exactly that field, a positive safe
//   integer) is refused with INVALID_OPTIONS and no payload leaked, so a
//   host can never silently restore without stating the newest revision
//   it knows for the slot. verify/migrate/update still accept the same
//   option optionally, and hosts should pass it there too. Any envelope
//   older than minRevision is refused with STALE_REVISION, so an old save
//   cannot roll back progress or fork the update chain. An "update"
//   origin must also carry revision >= 2, and previousChecksum may not
//   equal the envelope's own
//   checksum (self-chaining forgery).

export const FORMAT = 'darksalt-save-envelope';
export const CURRENT_VERSION = 3;
export const SUPPORTED_VERSIONS = Object.freeze([1, 2, 3]);
export const MAX_PAYLOAD_CHARS = 1048576;
export const MAX_DEPTH = 32;
export const MAX_NODES = 10000;

const SLOT_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const CHECKSUM_PATTERN = /^[0-9a-f]{16}$/;
const ORIGINS = Object.freeze(['create', 'update', 'migration']);
const DANGEROUS_KEYS = Object.freeze(['__proto__', 'constructor', 'prototype']);

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasExactKeys(value, keys) {
  const actual = Object.keys(value);
  if (actual.length !== keys.length) return false;
  return keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}

function fail(code, message) {
  return deepFreeze({ ok: false, error: { code, message } });
}

function succeed(fields) {
  return deepFreeze({ ok: true, ...fields });
}

// ---------------------------------------------------------------------------
// JSON-safety validation, canonical form, checksum
// ---------------------------------------------------------------------------

// Returns an error message string, or null when the value is strict JSON data:
// plain objects/arrays/strings/booleans/null/finite numbers only. Accessors,
// symbol keys, sparse arrays, extra array properties, -0, and cycles are all
// rejected so canonicalization can never be ambiguous.
function jsonProblem(value, depth, budget, seen) {
  if (depth > MAX_DEPTH) return 'nesting deeper than maximum depth';
  budget.nodes += 1;
  if (budget.nodes > MAX_NODES) return 'more nodes than maximum';
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    if (typeof value === 'string') {
      for (let i = 0; i < value.length; i += 1) {
        const code = value.charCodeAt(i);
        if (code >= 0xd800 && code <= 0xdbff) {
          const next = value.charCodeAt(i + 1);
          if (!(next >= 0xdc00 && next <= 0xdfff)) return 'lone surrogate in string';
          i += 1;
        } else if (code >= 0xdc00 && code <= 0xdfff) {
          return 'lone surrogate in string';
        }
      }
    }
    return null;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 'non-finite number';
    if (Object.is(value, -0)) return 'negative zero is not allowed';
    if (value < 0) return 'negative numbers are not allowed';
    return null;
  }
  if (typeof value !== 'object') return `unsupported type: ${typeof value}`;
  if (seen.has(value)) return 'cyclic structure';
  if (Object.getOwnPropertySymbols(value).length > 0) return 'symbol keys are not allowed';
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (Object.keys(value).length !== value.length) return 'sparse or decorated array';
      for (let i = 0; i < value.length; i += 1) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
        if (!descriptor || !('value' in descriptor) || !descriptor.enumerable) {
          return 'array element must be an enumerable data property';
        }
        const problem = jsonProblem(value[i], depth + 1, budget, seen);
        if (problem) return problem;
      }
      return null;
    }
    if (!isPlainObject(value)) return 'only plain objects are allowed';
    for (const key of Object.keys(value)) {
      if (DANGEROUS_KEYS.includes(key)) return `dangerous key is not allowed: ${key}`;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !('value' in descriptor) || !descriptor.enumerable) {
        return 'object field must be an enumerable data property';
      }
      const problem = jsonProblem(value[key], depth + 1, budget, seen);
      if (problem) return problem;
    }
    return null;
  } finally {
    seen.delete(value);
  }
}

function validateJsonValue(value) {
  return jsonProblem(value, 0, { nodes: 0 }, new Set());
}

function canonicalOf(value) {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalOf).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalOf(value[key])}`).join(',')}}`;
}

export function canonicalize(value) {
  const problem = validateJsonValue(value);
  if (problem) return fail('INVALID_VALUE', problem);
  const canonical = canonicalOf(value);
  if (canonical.length > MAX_PAYLOAD_CHARS) return fail('VALUE_TOO_LARGE', 'canonical form exceeds size limit');
  return succeed({ canonical });
}

// Manual UTF-8 encoding so the module depends on no host globals.
function utf8Bytes(text) {
  const bytes = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp < 0x80) {
      bytes.push(cp);
    } else if (cp < 0x800) {
      bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    }
  }
  return bytes;
}

const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const MASK_64 = (1n << 64n) - 1n;

export function fnv1a64Hex(text) {
  if (typeof text !== 'string') return fail('INVALID_VALUE', 'text must be a string');
  const problem = validateJsonValue(text);
  if (problem) return fail('INVALID_VALUE', problem);
  let hash = FNV_OFFSET;
  for (const byte of utf8Bytes(text)) {
    hash ^= BigInt(byte);
    hash = (hash * FNV_PRIME) & MASK_64;
  }
  return succeed({ checksum: hash.toString(16).padStart(16, '0') });
}

export function computeChecksum(value) {
  const canonical = canonicalize(value);
  if (!canonical.ok) return canonical;
  return fnv1a64Hex(canonical.canonical);
}

function deepCopyJson(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(deepCopyJson);
  const copy = {};
  for (const key of Object.keys(value)) {
    // defineProperty (not assignment) so even a key that slipped past
    // validation could never invoke the __proto__ setter. Dangerous keys
    // are rejected in jsonProblem before this ever runs.
    Object.defineProperty(copy, key, {
      value: deepCopyJson(value[key]), enumerable: true, writable: true, configurable: true,
    });
  }
  return copy;
}

// ---------------------------------------------------------------------------
// Payload and envelope validation
// ---------------------------------------------------------------------------

function payloadProblem(payload) {
  if (!isPlainObject(payload)) return 'payload must be a plain object';
  const problem = validateJsonValue(payload);
  if (problem) return problem;
  if (canonicalOf(payload).length > MAX_PAYLOAD_CHARS) return 'payload exceeds size limit';
  return null;
}

function looksLikeEnvelope(value) {
  return isPlainObject(value) && value.format === FORMAT && SUPPORTED_VERSIONS.includes(value.version);
}

// Validates structure and checksum for any supported version.
// On success returns { ok:true, version, slotId, revision, origin,
// previousChecksum, payload (reference into input), checksum }.
// On failure returns a fail() result; payload is never included.
function minRevisionProblem(options, required = false) {
  if (options === undefined) {
    return required ? 'options with exactly minRevision is required' : null;
  }
  if (!isPlainObject(options) || !hasExactKeys(options, ['minRevision'])) {
    return 'options must have exactly minRevision';
  }
  if (!Number.isSafeInteger(options.minRevision) || options.minRevision < 1) {
    return 'minRevision must be a positive safe integer';
  }
  return null;
}

function inspectEnvelope(envelope, options, minRevisionRequired = false) {
  const optionsProblem = minRevisionProblem(options, minRevisionRequired);
  if (optionsProblem) return fail('INVALID_OPTIONS', optionsProblem);
  if (!isPlainObject(envelope)) return fail('INVALID_ENVELOPE', 'envelope must be a plain object');
  if (envelope.format !== FORMAT) return fail('INVALID_ENVELOPE', 'unrecognized envelope format');
  if (!SUPPORTED_VERSIONS.includes(envelope.version)) {
    return fail('UNSUPPORTED_VERSION', `unsupported envelope version: ${String(envelope.version)}`);
  }
  const version = envelope.version;
  const expectedKeys =
    version === 1
      ? ['format', 'version', 'slot', 'data', 'checksum']
      : version === 2
        ? ['format', 'version', 'slotId', 'revision', 'payload', 'checksum']
        : ['format', 'version', 'slotId', 'revision', 'origin', 'previousChecksum', 'payload', 'checksum'];
  if (!hasExactKeys(envelope, expectedKeys)) {
    return fail('SCHEMA_MISMATCH', `v${version} envelope has missing or unknown fields`);
  }
  if (typeof envelope.checksum !== 'string' || !CHECKSUM_PATTERN.test(envelope.checksum)) {
    return fail('SCHEMA_MISMATCH', 'checksum must be 16 lowercase hex characters');
  }

  const slotId = version === 1 ? envelope.slot : envelope.slotId;
  if (typeof slotId !== 'string' || !SLOT_PATTERN.test(slotId)) {
    return fail('SCHEMA_MISMATCH', 'invalid slot id');
  }
  const revision = version === 1 ? 1 : envelope.revision;
  if (!Number.isSafeInteger(revision) || revision < 1) {
    return fail('SCHEMA_MISMATCH', 'revision must be a positive safe integer');
  }
  let origin = null;
  let previousChecksum = null;
  if (version === 3) {
    if (!ORIGINS.includes(envelope.origin)) return fail('SCHEMA_MISMATCH', 'unknown origin');
    origin = envelope.origin;
    previousChecksum = envelope.previousChecksum;
    if (origin === 'create') {
      if (previousChecksum !== null) return fail('SCHEMA_MISMATCH', 'create origin must have null previousChecksum');
      if (revision !== 1) return fail('SCHEMA_MISMATCH', 'create origin must have revision 1');
    } else if (typeof previousChecksum !== 'string' || !CHECKSUM_PATTERN.test(previousChecksum)) {
      return fail('SCHEMA_MISMATCH', 'update/migration origin must chain a previousChecksum');
    }
    if (origin === 'update' && revision < 2) {
      return fail('SCHEMA_MISMATCH', 'update origin must have revision at least 2');
    }
  }

  const payload = version === 1 ? envelope.data : envelope.payload;
  const problem = payloadProblem(payload);
  if (problem) return fail('INVALID_PAYLOAD', problem);

  const unsigned = { ...envelope };
  delete unsigned.checksum;
  const computed = computeChecksum(unsigned);
  if (!computed.ok) return computed;
  if (computed.checksum !== envelope.checksum) {
    return fail('CHECKSUM_MISMATCH', 'envelope contents do not match its checksum');
  }
  if (previousChecksum !== null && previousChecksum === envelope.checksum) {
    return fail('SCHEMA_MISMATCH', 'previousChecksum must not equal the envelope checksum');
  }
  if (options !== undefined && revision < options.minRevision) {
    return fail(
      'STALE_REVISION',
      `envelope revision ${revision} is older than known revision ${options.minRevision}`,
    );
  }
  return {
    ok: true, version, slotId, revision, origin, previousChecksum,
    payload, checksum: envelope.checksum,
  };
}

function buildV3({ slotId, revision, origin, previousChecksum, payload }) {
  const unsigned = {
    format: FORMAT,
    version: CURRENT_VERSION,
    slotId,
    revision,
    origin,
    previousChecksum,
    payload: deepCopyJson(payload),
  };
  const computed = computeChecksum(unsigned);
  // Callers validate payload/slot beforehand, so this cannot fail in practice;
  // stay fail-closed anyway rather than minting an unverifiable envelope.
  if (!computed.ok) return computed;
  return succeed({ envelope: deepFreeze({ ...unsigned, checksum: computed.checksum }) });
}

// ---------------------------------------------------------------------------
// Public operations
// ---------------------------------------------------------------------------

export function createEnvelope(payload, options) {
  if (!isPlainObject(options) || !hasExactKeys(options, ['slotId'])) {
    return fail('INVALID_OPTIONS', 'options must have exactly slotId');
  }
  if (typeof options.slotId !== 'string' || !SLOT_PATTERN.test(options.slotId)) {
    return fail('INVALID_SLOT', 'slotId must match [a-z0-9][a-z0-9_-]{0,31}');
  }
  if (looksLikeEnvelope(payload)) {
    return fail('DOUBLE_WRAP', 'payload is already an envelope; restore or update it instead of wrapping it');
  }
  const problem = payloadProblem(payload);
  if (problem) return fail('INVALID_PAYLOAD', problem);
  return buildV3({
    slotId: options.slotId, revision: 1, origin: 'create', previousChecksum: null, payload,
  });
}

export function updateEnvelope(previousEnvelope, payload, options) {
  const inspected = inspectEnvelope(previousEnvelope, options);
  if (!inspected.ok) return inspected;
  if (inspected.version !== CURRENT_VERSION) {
    return fail('MIGRATION_REQUIRED', 'migrate the legacy envelope to the current version before updating');
  }
  if (inspected.revision >= Number.MAX_SAFE_INTEGER) {
    return fail('REVISION_OVERFLOW', 'revision counter exhausted');
  }
  if (looksLikeEnvelope(payload)) {
    return fail('DOUBLE_WRAP', 'payload is already an envelope; restore or update it instead of wrapping it');
  }
  const problem = payloadProblem(payload);
  if (problem) return fail('INVALID_PAYLOAD', problem);
  return buildV3({
    slotId: inspected.slotId,
    revision: inspected.revision + 1,
    origin: 'update',
    previousChecksum: inspected.checksum,
    payload,
  });
}

export function migrateEnvelope(envelope, options) {
  const inspected = inspectEnvelope(envelope, options);
  if (!inspected.ok) return inspected;
  if (inspected.version === CURRENT_VERSION) {
    // Already current: hand back a frozen copy, byte-identical contents.
    return succeed({
      migrated: false,
      sourceVersion: inspected.version,
      envelope: deepFreeze(deepCopyJson(envelope)),
    });
  }
  const built = buildV3({
    slotId: inspected.slotId,
    revision: inspected.revision,
    origin: 'migration',
    previousChecksum: inspected.checksum,
    payload: inspected.payload,
  });
  if (!built.ok) return built;
  return succeed({ migrated: true, sourceVersion: inspected.version, envelope: built.envelope });
}

export function restoreEnvelope(envelope, options) {
  // minRevision is mandatory here (unlike verify/migrate/update): restoring
  // is the rollback surface, so the host must always state the newest
  // revision it knows for the slot. Missing/malformed options fail closed
  // with INVALID_OPTIONS before any payload is examined or leaked.
  const inspected = inspectEnvelope(envelope, options, true);
  if (!inspected.ok) return inspected;
  const migrated = migrateEnvelope(envelope, options);
  if (!migrated.ok) return migrated;
  return succeed({
    payload: deepFreeze(deepCopyJson(inspected.payload)),
    slotId: inspected.slotId,
    revision: inspected.revision,
    sourceVersion: inspected.version,
    migrated: migrated.migrated,
    envelope: migrated.envelope,
  });
}

export function verifyEnvelope(envelope, options) {
  const inspected = inspectEnvelope(envelope, options);
  if (!inspected.ok) return inspected;
  return succeed({
    version: inspected.version,
    slotId: inspected.slotId,
    revision: inspected.revision,
    origin: inspected.origin,
    checksum: inspected.checksum,
  });
}
