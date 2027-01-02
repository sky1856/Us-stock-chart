export const MODULE_ID = 'ai_village_signpost_proximity_v1';
export const VERSION = '1.1.0';

export const SIGNPOST_MAX_DISTANCE = 5.0;
export const SIGNPOST_FULL_DISTANCE = 2.0;
export const MAX_HOST_SIGNPOSTS = 64;

// Preview fixture ONLY. These coordinates are not the real village LAYOUT
// door coordinates and must never be applied to the live village. The host
// must inject the real LAYOUT door coordinates and standard names via
// input.hostSignposts: [{ id, labelKo, x, z }, ...].
// Without that injection every result is previewOnly:true / applied:false.
export const PREVIEW_SIGNPOSTS = Object.freeze([
  Object.freeze({ id: 'inn', labelKo: '여관 「잿빛 멧돼지」', x: -8, z: 4 }),
  Object.freeze({ id: 'blacksmith', labelKo: '대장간 「브란의 화덕」', x: 7, z: 2 }),
  Object.freeze({ id: 'store', labelKo: '잡화점 「만물상」', x: 6, z: -6 }),
  Object.freeze({ id: 'chief_house', labelKo: '촌장집', x: -6, z: -7 }),
]);

// Deprecated alias kept for import compatibility; still preview-only data.
export const VILLAGE_SIGNPOSTS = PREVIEW_SIGNPOSTS;

function readOwnValue(obj, key) {
  if (obj === null || typeof obj !== 'object') return { ok: false, reason: 'INVALID_OBJECT' };
  let desc;
  try {
    desc = Object.getOwnPropertyDescriptor(obj, key);
  } catch {
    return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  }
  if (!desc) return { ok: true, exists: false, value: undefined };
  if (typeof desc.get === 'function' || typeof desc.set === 'function') {
    return { ok: false, reason: 'ACCESSOR_FORBIDDEN' };
  }
  return { ok: true, exists: true, value: desc.value };
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

function fail(reason) {
  // Fail closed: no preview fallback, nothing for the host to apply.
  return deepFreeze({
    ok: false,
    moduleId: MODULE_ID,
    version: VERSION,
    reason,
    previewOnly: true,
    applied: false,
    signpostSource: 'none',
    floatingIconsCount: 0,
    displayLineCount: 0,
    activeSign: null,
    tiedSignIds: [],
    signposts: [],
  });
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isCleanString(value, maxLength) {
  return typeof value === 'string'
    && value.length > 0
    && value.length <= maxLength
    && value.trim() === value;
}

// Snapshot hostSignposts exactly once, field by field, through own data
// descriptors only. Getters are never invoked, the array iterator and
// direct property reads are never used, and only copied primitives are
// kept, so a Proxy that changes its answers (or mutates the original
// objects) after a field was read cannot affect the calculation.
function snapshotHostSignposts(value) {
  let isArray;
  try {
    isArray = Array.isArray(value);
  } catch {
    return { ok: false, reason: 'INVALID_HOST_SIGNPOSTS' };
  }
  if (!isArray) return { ok: false, reason: 'INVALID_HOST_SIGNPOSTS' };

  const rLength = readOwnValue(value, 'length');
  if (!rLength.ok) return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
  if (!rLength.exists
    || !Number.isInteger(rLength.value)
    || rLength.value < 1
    || rLength.value > MAX_HOST_SIGNPOSTS) {
    return { ok: false, reason: 'INVALID_HOST_SIGNPOSTS' };
  }

  const snapshot = [];
  const seenIds = new Set();
  for (let i = 0; i < rLength.value; i += 1) {
    const rEntry = readOwnValue(value, String(i));
    if (!rEntry.ok) return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    if (!rEntry.exists || rEntry.value === null || typeof rEntry.value !== 'object') {
      return { ok: false, reason: 'INVALID_HOST_SIGNPOSTS' };
    }
    let entryIsArray;
    try {
      entryIsArray = Array.isArray(rEntry.value);
    } catch {
      return { ok: false, reason: 'INVALID_HOST_SIGNPOSTS' };
    }
    if (entryIsArray) return { ok: false, reason: 'INVALID_HOST_SIGNPOSTS' };

    const rId = readOwnValue(rEntry.value, 'id');
    const rLabel = readOwnValue(rEntry.value, 'labelKo');
    const rX = readOwnValue(rEntry.value, 'x');
    const rZ = readOwnValue(rEntry.value, 'z');
    if (!rId.ok || !rLabel.ok || !rX.ok || !rZ.ok) {
      return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    }
    if (!rId.exists || !isCleanString(rId.value, 64)
      || !rLabel.exists || !isCleanString(rLabel.value, 80)
      || !rX.exists || !isFiniteNumber(rX.value)
      || !rZ.exists || !isFiniteNumber(rZ.value)) {
      return { ok: false, reason: 'INVALID_HOST_SIGNPOSTS' };
    }
    if (seenIds.has(rId.value)) return { ok: false, reason: 'DUPLICATE_HOST_SIGNPOST_ID' };
    seenIds.add(rId.value);
    // Copy primitives now; later mutation of the host object is irrelevant.
    snapshot.push({ id: rId.value, labelKo: rLabel.value, x: rX.value + 0, z: rZ.value + 0 });
  }
  return { ok: true, signposts: snapshot };
}

export function evaluateSignpostProximity(input) {
  if (!input || typeof input !== 'object') return fail('INVALID_INPUT');

  // Snapshot each input field exactly once before any calculation.
  const rPlayerX = readOwnValue(input, 'playerX');
  const rPlayerZ = readOwnValue(input, 'playerZ');
  const rHost = readOwnValue(input, 'hostSignposts');
  if (!rPlayerX.ok || !rPlayerZ.ok || !rHost.ok) return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  if (!isFiniteNumber(rPlayerX.value) || !isFiniteNumber(rPlayerZ.value)) {
    return fail('INVALID_COORDS');
  }
  const playerX = rPlayerX.value + 0;
  const playerZ = rPlayerZ.value + 0;

  let signposts;
  let previewOnly;
  let signpostSource;
  if (!rHost.exists || rHost.value === undefined) {
    signposts = PREVIEW_SIGNPOSTS;
    previewOnly = true;
    signpostSource = 'preview_default';
  } else {
    // An explicitly supplied host list is authoritative: if it is invalid
    // we fail closed instead of silently falling back to preview data.
    const snapshot = snapshotHostSignposts(rHost.value);
    if (!snapshot.ok) return fail(snapshot.reason);
    signposts = snapshot.signposts;
    previewOnly = false;
    signpostSource = 'host';
  }

  // All decisions (range, full alpha, nearest, tie) use the raw,
  // unrounded distance/alpha. Rounding to 4 decimals is display-only
  // for the `distance` / `alpha` fields.
  const results = [];
  let bestRawDistance = Infinity;
  for (let i = 0; i < signposts.length; i += 1) {
    const sign = signposts[i];
    const rawDistance = Math.hypot(playerX - sign.x, playerZ - sign.z);
    let rawAlpha = 0;
    if (rawDistance <= SIGNPOST_FULL_DISTANCE) {
      rawAlpha = 1;
    } else if (rawDistance < SIGNPOST_MAX_DISTANCE) {
      rawAlpha = (SIGNPOST_MAX_DISTANCE - rawDistance)
        / (SIGNPOST_MAX_DISTANCE - SIGNPOST_FULL_DISTANCE);
    }
    const inRange = rawDistance < SIGNPOST_MAX_DISTANCE;
    if (inRange && rawDistance < bestRawDistance) bestRawDistance = rawDistance;
    results.push({
      id: sign.id,
      labelKo: sign.labelKo,
      x: sign.x,
      z: sign.z,
      rawDistance,
      distance: Number(rawDistance.toFixed(4)),
      rawAlpha,
      alpha: Number(rawAlpha.toFixed(4)),
      inRange,
      visible: rawAlpha > 0,
      isFullAlpha: rawAlpha >= 1,
      isActive: false,
    });
  }

  // One-line policy: the host renders at most one sign line, taken from
  // activeSign only. An exact raw-distance tie for nearest in-range sign
  // is not broken by array order or by rounded values: activeSign stays
  // null and the tied ids are reported in host order.
  const tied = bestRawDistance === Infinity
    ? []
    : results.filter((entry) => entry.inRange && entry.rawDistance === bestRawDistance);
  let activeSign = null;
  let tiedSignIds = [];
  if (tied.length === 1) {
    activeSign = tied[0];
    activeSign.isActive = true;
  } else if (tied.length > 1) {
    tiedSignIds = tied.map((entry) => entry.id);
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    // This pure calculator never applies anything to the village itself;
    // the host applies the result. Preview defaults are never applicable.
    previewOnly,
    applied: false,
    signpostSource,
    floatingIconsCount: 0,
    displayLineCount: activeSign ? 1 : 0,
    activeSign,
    tiedSignIds,
    signposts: results,
  });
}
