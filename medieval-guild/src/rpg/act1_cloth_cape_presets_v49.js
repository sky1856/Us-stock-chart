// HHH3 — Act I cloth cape/dress/sleeve spring-damper presets (v4.9 linkage).
// Pure data + pure logic: no DOM, no Math.random, no rendering.
// All numeric values are test hypotheses until main-game integration and
// real-device verification. Cape remains cosmetic-only (not a saved slot).

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa',
  integration: 'unverified',
  device: 'unverified',
});

export const CLOTH_OWNERS = Object.freeze(['hero', 'corvan', 'ria', 'asel', 'goddess']);
export const CLOTH_GARMENTS = Object.freeze(['cape', 'dress', 'sleeve']);
export const CLOTH_QUALITIES = Object.freeze(['desktop', 'mobile']);

export const CLOTH_BUDGET_CAPS = Object.freeze({
  desktop: Object.freeze({ particles: 4000, constraintSolves: 24000 }),
  mobile: Object.freeze({ particles: 2000, constraintSolves: 8000 }),
});

const PRESET_KEYS = Object.freeze([
  'id', 'labelKo', 'owner', 'ownerLabelKo', 'garment', 'anchorJoint',
  'segmentRows', 'segmentCols', 'particleCount',
  'constraintIterationsDesktop', 'constraintIterationsMobile',
  'substepsDesktop', 'substepsMobile',
  'stiffness', 'dampingRatio', 'massKg', 'gravityScale', 'windResponse',
  'restPitchDeg', 'maxPitchDeg', 'maxYawDeg', 'maxRollDeg',
  'maxStretchRatio', 'collisionRadiusM', 'material', 'palette',
]);

function preset(p) {
  return Object.freeze({ ...p, palette: Object.freeze([...p.palette]) });
}

// particleCount === segmentRows * segmentCols for every entry (checked in QA).
export const CLOTH_PRESETS = Object.freeze([
  preset({
    id: 'hero_cape', labelKo: '영웅 망토', owner: 'hero', ownerLabelKo: '영웅',
    garment: 'cape', anchorJoint: 'neck',
    segmentRows: 12, segmentCols: 10, particleCount: 120,
    constraintIterationsDesktop: 4, constraintIterationsMobile: 2,
    substepsDesktop: 4, substepsMobile: 2,
    stiffness: 42, dampingRatio: 0.32, massKg: 1.4, gravityScale: 1,
    windResponse: 1.1, restPitchDeg: 8, maxPitchDeg: 78, maxYawDeg: 42, maxRollDeg: 30,
    maxStretchRatio: 1.08, collisionRadiusM: 0.06, material: 'wool',
    palette: ['#3a2e4a', '#c8a44a'],
  }),
  preset({
    id: 'hero_sleeve', labelKo: '영웅 소매', owner: 'hero', ownerLabelKo: '영웅',
    garment: 'sleeve', anchorJoint: 'shoulder_pair',
    segmentRows: 6, segmentCols: 5, particleCount: 30,
    constraintIterationsDesktop: 3, constraintIterationsMobile: 2,
    substepsDesktop: 3, substepsMobile: 2,
    stiffness: 68, dampingRatio: 0.4, massKg: 0.35, gravityScale: 1,
    windResponse: 0.7, restPitchDeg: 4, maxPitchDeg: 55, maxYawDeg: 35, maxRollDeg: 40,
    maxStretchRatio: 1.05, collisionRadiusM: 0.04, material: 'linen',
    palette: ['#4a4038', '#8a7a5a'],
  }),
  preset({
    id: 'corvan_cape', labelKo: '코르반 망토', owner: 'corvan', ownerLabelKo: '코르반',
    garment: 'cape', anchorJoint: 'neck',
    segmentRows: 11, segmentCols: 10, particleCount: 110,
    constraintIterationsDesktop: 4, constraintIterationsMobile: 2,
    substepsDesktop: 4, substepsMobile: 2,
    stiffness: 38, dampingRatio: 0.36, massKg: 1.7, gravityScale: 1.05,
    windResponse: 0.9, restPitchDeg: 7, maxPitchDeg: 70, maxYawDeg: 38, maxRollDeg: 26,
    maxStretchRatio: 1.06, collisionRadiusM: 0.07, material: 'wool',
    palette: ['#5a2e2e', '#2e2e2e'],
  }),
  preset({
    id: 'ria_cape', labelKo: '리아 망토', owner: 'ria', ownerLabelKo: '리아',
    garment: 'cape', anchorJoint: 'neck',
    segmentRows: 12, segmentCols: 9, particleCount: 108,
    constraintIterationsDesktop: 4, constraintIterationsMobile: 2,
    substepsDesktop: 4, substepsMobile: 2,
    stiffness: 48, dampingRatio: 0.28, massKg: 0.9, gravityScale: 0.95,
    windResponse: 1.3, restPitchDeg: 9, maxPitchDeg: 84, maxYawDeg: 48, maxRollDeg: 34,
    maxStretchRatio: 1.1, collisionRadiusM: 0.05, material: 'linen',
    palette: ['#2e4a3a', '#c8b88a'],
  }),
  preset({
    id: 'ria_sleeve', labelKo: '리아 소매', owner: 'ria', ownerLabelKo: '리아',
    garment: 'sleeve', anchorJoint: 'shoulder_pair',
    segmentRows: 6, segmentCols: 5, particleCount: 30,
    constraintIterationsDesktop: 3, constraintIterationsMobile: 2,
    substepsDesktop: 3, substepsMobile: 2,
    stiffness: 72, dampingRatio: 0.38, massKg: 0.28, gravityScale: 0.95,
    windResponse: 0.8, restPitchDeg: 4, maxPitchDeg: 58, maxYawDeg: 38, maxRollDeg: 42,
    maxStretchRatio: 1.05, collisionRadiusM: 0.04, material: 'linen',
    palette: ['#2e4a3a', '#e8dcc0'],
  }),
  preset({
    id: 'asel_cape', labelKo: '아셀 망토', owner: 'asel', ownerLabelKo: '아셀',
    garment: 'cape', anchorJoint: 'neck',
    segmentRows: 13, segmentCols: 10, particleCount: 130,
    constraintIterationsDesktop: 5, constraintIterationsMobile: 2,
    substepsDesktop: 4, substepsMobile: 2,
    stiffness: 36, dampingRatio: 0.3, massKg: 1.1, gravityScale: 0.9,
    windResponse: 1.25, restPitchDeg: 10, maxPitchDeg: 86, maxYawDeg: 50, maxRollDeg: 36,
    maxStretchRatio: 1.12, collisionRadiusM: 0.05, material: 'silk',
    palette: ['#2e3a5a', '#aab8e8'],
  }),
  preset({
    id: 'asel_sleeve', labelKo: '아셀 소매', owner: 'asel', ownerLabelKo: '아셀',
    garment: 'sleeve', anchorJoint: 'shoulder_pair',
    segmentRows: 8, segmentCols: 5, particleCount: 40,
    constraintIterationsDesktop: 3, constraintIterationsMobile: 2,
    substepsDesktop: 3, substepsMobile: 2,
    stiffness: 52, dampingRatio: 0.34, massKg: 0.4, gravityScale: 0.9,
    windResponse: 0.95, restPitchDeg: 5, maxPitchDeg: 66, maxYawDeg: 44, maxRollDeg: 48,
    maxStretchRatio: 1.08, collisionRadiusM: 0.04, material: 'silk',
    palette: ['#2e3a5a', '#d8e0f8'],
  }),
  preset({
    id: 'goddess_dress', labelKo: '여신 드레스', owner: 'goddess', ownerLabelKo: '여신',
    garment: 'dress', anchorJoint: 'waist',
    segmentRows: 16, segmentCols: 14, particleCount: 224,
    constraintIterationsDesktop: 5, constraintIterationsMobile: 3,
    substepsDesktop: 4, substepsMobile: 2,
    stiffness: 26, dampingRatio: 0.42, massKg: 1.2, gravityScale: 0.55,
    windResponse: 1.4, restPitchDeg: 6, maxPitchDeg: 64, maxYawDeg: 40, maxRollDeg: 28,
    maxStretchRatio: 1.1, collisionRadiusM: 0.08, material: 'divine_silk',
    palette: ['#f0e8d8', '#c8a44a'],
  }),
  preset({
    id: 'goddess_sleeve', labelKo: '여신 소매', owner: 'goddess', ownerLabelKo: '여신',
    garment: 'sleeve', anchorJoint: 'shoulder_pair',
    segmentRows: 10, segmentCols: 5, particleCount: 50,
    constraintIterationsDesktop: 3, constraintIterationsMobile: 2,
    substepsDesktop: 3, substepsMobile: 2,
    stiffness: 40, dampingRatio: 0.38, massKg: 0.3, gravityScale: 0.55,
    windResponse: 1.1, restPitchDeg: 5, maxPitchDeg: 72, maxYawDeg: 48, maxRollDeg: 52,
    maxStretchRatio: 1.1, collisionRadiusM: 0.04, material: 'divine_silk',
    palette: ['#f0e8d8', '#e8d8a8'],
  }),
  preset({
    id: 'goddess_veil_cape', labelKo: '여신 베일 망토', owner: 'goddess', ownerLabelKo: '여신',
    garment: 'cape', anchorJoint: 'neck',
    segmentRows: 14, segmentCols: 12, particleCount: 168,
    constraintIterationsDesktop: 5, constraintIterationsMobile: 3,
    substepsDesktop: 4, substepsMobile: 2,
    stiffness: 30, dampingRatio: 0.4, massKg: 0.7, gravityScale: 0.5,
    windResponse: 1.5, restPitchDeg: 11, maxPitchDeg: 88, maxYawDeg: 54, maxRollDeg: 38,
    maxStretchRatio: 1.12, collisionRadiusM: 0.05, material: 'divine_silk',
    palette: ['#e8e0f0', '#c8a44a'],
  }),
]);

const BY_ID = new Map(CLOTH_PRESETS.map((p) => [p.id, p]));

// --- descriptor-only snapshots: accessors are never invoked (fail closed) ---
function snapshotObject(value, allowedKeys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const keys = Reflect.ownKeys(value);
  const out = {};
  for (const key of keys) {
    if (typeof key !== 'string') return null;
    if (allowedKeys && !allowedKeys.includes(key)) return null;
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc || !('value' in desc)) return null;
    out[key] = desc.value;
  }
  return out;
}

function snapshotArray(value, maxLength) {
  if (!Array.isArray(value)) return null;
  const lenDesc = Object.getOwnPropertyDescriptor(value, 'length');
  if (!lenDesc || !('value' in lenDesc)) return null;
  const len = lenDesc.value;
  if (!Number.isSafeInteger(len) || len < 0 || len > maxLength) return null;
  const keys = Reflect.ownKeys(value);
  for (const key of keys) {
    if (key === 'length') continue;
    if (typeof key !== 'string') return null;
    const idx = Number(key);
    if (!Number.isSafeInteger(idx) || idx < 0 || idx >= len || String(idx) !== key) return null;
  }
  const out = new Array(len);
  for (let i = 0; i < len; i += 1) {
    const desc = Object.getOwnPropertyDescriptor(value, String(i));
    if (!desc || !('value' in desc)) return null; // hole or accessor
    out[i] = desc.value;
  }
  return out;
}

function isBoundedNumber(v, min, max) {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

function clonePreset(p) {
  return { ...p, palette: [...p.palette] };
}

export function getPreset(id) {
  if (typeof id !== 'string') return null;
  const found = BY_ID.get(id);
  return found ? clonePreset(found) : null;
}

export function listPresets(filter) {
  let owner = null;
  let garment = null;
  if (filter !== undefined) {
    const snap = snapshotObject(filter, ['owner', 'garment']);
    if (!snap) return null;
    if ('owner' in snap) {
      if (!CLOTH_OWNERS.includes(snap.owner)) return null;
      owner = snap.owner;
    }
    if ('garment' in snap) {
      if (!CLOTH_GARMENTS.includes(snap.garment)) return null;
      garment = snap.garment;
    }
  }
  return CLOTH_PRESETS
    .filter((p) => (owner === null || p.owner === owner)
      && (garment === null || p.garment === garment))
    .map(clonePreset);
}

export function validatePreset(candidate) {
  const errors = [];
  const snap = snapshotObject(candidate, PRESET_KEYS);
  if (!snap) return { ok: false, errors: ['preset-shape'] };
  for (const key of PRESET_KEYS) {
    if (!(key in snap)) errors.push(`missing:${key}`);
  }
  if (errors.length > 0) return { ok: false, errors };
  const canonical = typeof snap.id === 'string' ? BY_ID.get(snap.id) : undefined;
  if (!canonical) return { ok: false, errors: ['preset-unknown'] };
  for (const key of PRESET_KEYS) {
    if (key === 'palette') {
      const pal = snapshotArray(snap.palette, 4);
      if (!pal || pal.length !== canonical.palette.length
        || pal.some((c, i) => c !== canonical.palette[i])) {
        errors.push('field:palette');
      }
    } else if (snap[key] !== canonical[key]) {
      errors.push(`field:${key}`);
    }
  }
  if (canonical.particleCount !== canonical.segmentRows * canonical.segmentCols) {
    errors.push('particle-count');
  }
  if (canonical.constraintIterationsMobile > canonical.constraintIterationsDesktop
    || canonical.substepsMobile > canonical.substepsDesktop) {
    errors.push('mobile-exceeds-desktop');
  }
  if (!(canonical.maxPitchDeg > canonical.restPitchDeg)
    || canonical.maxYawDeg <= 0 || canonical.maxRollDeg <= 0) {
    errors.push('angle-limits');
  }
  return { ok: errors.length === 0, errors };
}

export function validateCatalog(catalog) {
  const errors = [];
  const items = snapshotArray(catalog, 64);
  if (!items) return { ok: false, errors: ['catalog-shape'] };
  if (items.length !== CLOTH_PRESETS.length) errors.push('catalog-length');
  const seen = new Set();
  for (const item of items) {
    const result = validatePreset(item);
    if (!result.ok) {
      errors.push(...result.errors);
      continue;
    }
    const snap = snapshotObject(item, PRESET_KEYS);
    if (seen.has(snap.id)) errors.push(`duplicate:${snap.id}`);
    seen.add(snap.id);
  }
  for (const p of CLOTH_PRESETS) {
    if (!seen.has(p.id)) errors.push(`missing:${p.id}`);
  }
  return { ok: errors.length === 0, errors };
}

const STEP_KEYS = Object.freeze([
  'presetId', 'dtSec', 'windSpeedMps', 'windRelativeDeg', 'characterSpeedMps',
  'pitchDeg', 'pitchVelDegPerSec', 'yawDeg', 'yawVelDegPerSec',
  'quality', 'reducedMotion',
]);

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

// One deterministic spring-damper step for cloth pitch/yaw.
// windRelativeDeg: 0 = headwind (pushes cloth back, +pitch),
// 180 = tailwind (-pitch), +/-90 = side wind (yaw).
export function planClothStep(input) {
  const snap = snapshotObject(input, STEP_KEYS);
  if (!snap) return { ok: false, reason: 'input-shape' };
  for (const key of STEP_KEYS) {
    if (!(key in snap)) return { ok: false, reason: `missing:${key}` };
  }
  const spec = typeof snap.presetId === 'string' ? BY_ID.get(snap.presetId) : undefined;
  if (!spec) return { ok: false, reason: 'preset-unknown' };
  if (!CLOTH_QUALITIES.includes(snap.quality)) return { ok: false, reason: 'quality-unknown' };
  if (typeof snap.reducedMotion !== 'boolean') return { ok: false, reason: 'reduced-motion-shape' };
  if (!isBoundedNumber(snap.dtSec, 0.0001, 0.1)) return { ok: false, reason: 'dt-range' };
  if (!isBoundedNumber(snap.windSpeedMps, 0, 40)) return { ok: false, reason: 'wind-range' };
  if (!isBoundedNumber(snap.windRelativeDeg, -360, 360)) return { ok: false, reason: 'wind-dir-range' };
  if (!isBoundedNumber(snap.characterSpeedMps, 0, 15)) return { ok: false, reason: 'speed-range' };
  if (!isBoundedNumber(snap.pitchDeg, -spec.maxPitchDeg, spec.maxPitchDeg)
    || !isBoundedNumber(snap.yawDeg, -spec.maxYawDeg, spec.maxYawDeg)) {
    return { ok: false, reason: 'state-out-of-range' };
  }
  if (!isBoundedNumber(snap.pitchVelDegPerSec, -720, 720)
    || !isBoundedNumber(snap.yawVelDegPerSec, -720, 720)) {
    return { ok: false, reason: 'velocity-range' };
  }

  const motionScale = snap.reducedMotion ? 0.4 : 1;
  const rad = (snap.windRelativeDeg * Math.PI) / 180;
  const windPitch = spec.windResponse * snap.windSpeedMps * Math.cos(rad) * 2.4;
  const movePitch = snap.characterSpeedMps * 2.2;
  const gravityPitch = spec.restPitchDeg * spec.gravityScale;
  const targetPitch = clamp(
    gravityPitch + (windPitch + movePitch) * motionScale,
    -spec.maxPitchDeg, spec.maxPitchDeg,
  );
  const targetYaw = clamp(
    spec.windResponse * snap.windSpeedMps * Math.sin(rad) * 1.5 * motionScale,
    -spec.maxYawDeg, spec.maxYawDeg,
  );

  const substeps = snap.quality === 'mobile' ? spec.substepsMobile : spec.substepsDesktop;
  const iterations = snap.quality === 'mobile'
    ? spec.constraintIterationsMobile : spec.constraintIterationsDesktop;
  const h = snap.dtSec / substeps;
  const dampingCoeff = 2 * spec.dampingRatio * Math.sqrt(spec.stiffness);

  let pitch = snap.pitchDeg;
  let pitchVel = snap.pitchVelDegPerSec;
  let yaw = snap.yawDeg;
  let yawVel = snap.yawVelDegPerSec;
  const yawStiffness = spec.stiffness * 0.8;

  for (let i = 0; i < substeps; i += 1) {
    const pitchAccel = spec.stiffness * (targetPitch - pitch) - dampingCoeff * pitchVel;
    pitchVel += pitchAccel * h;
    pitch += pitchVel * h;
    const yawAccel = yawStiffness * (targetYaw - yaw) - dampingCoeff * yawVel;
    yawVel += yawAccel * h;
    yaw += yawVel * h;
  }

  let pitchClamped = false;
  let yawClamped = false;
  if (pitch > spec.maxPitchDeg || pitch < -spec.maxPitchDeg) {
    pitch = clamp(pitch, -spec.maxPitchDeg, spec.maxPitchDeg);
    if ((pitch > 0 && pitchVel > 0) || (pitch < 0 && pitchVel < 0)) pitchVel = 0;
    pitchClamped = true;
  }
  if (yaw > spec.maxYawDeg || yaw < -spec.maxYawDeg) {
    yaw = clamp(yaw, -spec.maxYawDeg, spec.maxYawDeg);
    if ((yaw > 0 && yawVel > 0) || (yaw < 0 && yawVel < 0)) yawVel = 0;
    yawClamped = true;
  }
  if (!Number.isFinite(pitch) || !Number.isFinite(yaw)
    || !Number.isFinite(pitchVel) || !Number.isFinite(yawVel)) {
    return { ok: false, reason: 'unstable-step' };
  }

  return {
    ok: true,
    presetId: spec.id,
    quality: snap.quality,
    substeps,
    constraintIterations: iterations,
    particleCount: spec.particleCount,
    targetPitchDeg: targetPitch,
    targetYawDeg: targetYaw,
    pitchDeg: pitch,
    pitchVelDegPerSec: pitchVel,
    yawDeg: yaw,
    yawVelDegPerSec: yawVel,
    pitchClamped,
    yawClamped,
    verification: VERIFICATION_LEVELS.module,
  };
}

export function planQualityBudget(input) {
  const snap = snapshotObject(input, ['presetIds', 'quality']);
  if (!snap || !('presetIds' in snap) || !('quality' in snap)) {
    return { ok: false, reason: 'input-shape' };
  }
  if (!CLOTH_QUALITIES.includes(snap.quality)) return { ok: false, reason: 'quality-unknown' };
  const ids = snapshotArray(snap.presetIds, 64);
  if (!ids) return { ok: false, reason: 'preset-ids-shape' };
  const seen = new Set();
  let particles = 0;
  let constraintSolves = 0;
  for (const id of ids) {
    if (typeof id !== 'string' || !BY_ID.has(id)) return { ok: false, reason: 'preset-unknown' };
    if (seen.has(id)) return { ok: false, reason: 'preset-duplicate' };
    seen.add(id);
    const spec = BY_ID.get(id);
    const iterations = snap.quality === 'mobile'
      ? spec.constraintIterationsMobile : spec.constraintIterationsDesktop;
    const substeps = snap.quality === 'mobile' ? spec.substepsMobile : spec.substepsDesktop;
    particles += spec.particleCount;
    constraintSolves += spec.particleCount * iterations * substeps;
  }
  const cap = CLOTH_BUDGET_CAPS[snap.quality];
  return {
    ok: true,
    quality: snap.quality,
    presetCount: ids.length,
    particles,
    constraintSolves,
    particleCap: cap.particles,
    constraintSolveCap: cap.constraintSolves,
    withinBudget: particles <= cap.particles && constraintSolves <= cap.constraintSolves,
    verification: VERIFICATION_LEVELS.module,
  };
}
