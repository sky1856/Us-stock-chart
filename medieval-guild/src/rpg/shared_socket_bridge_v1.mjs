// shared_socket_bridge_v1 — pure socket bridge (no DOM, no randomness, no clock).
//
// Coordinate contracts (right-handed):
//   Character / rig bone frame : +X right, +Y up, +Z back  (forward = -Z)
//   Equipment local frame      : +X right, +Y tip, +Z front (front face normal)
// A socket transform is composed ONLY from the bone position/quaternion and the
// slot's fixed offset/quaternion. Matrices and scale are rejected (fail-closed);
// in particular mirror scale -1 is forbidden. Left/right mirroring is done on
// the quaternion (conjugate-based mirror, see mirrorQuaternion) plus negating
// the offset X. Note: a bare quaternion conjugate is the inverse rotation, not
// a mirror; mirrorQuaternion(q) = (x, -y, -z, w) is the YZ-plane mirror of the
// rotation and is derived from the conjugate below. DOT to confirm (#684).
//
// Known constraints — the actual 9 DOT HOLD counterexamples on #684 were not
// available when this module was written, so the following 9 general
// counterexamples are handled explicitly and fail closed (see KNOWN_CONSTRAINTS):
//   1. getter properties on rig / bone / arrays  -> rejected, never invoked
//   2. non-finite numbers (NaN / Infinity)       -> rejected
//   3. non-normalized quaternion (norm off >1e-3)-> rejected, not silently fixed
//   4. determinant -1 (scale -1 / any scale / matrix input) -> rejected
//   5. duplicate slot ids in a slot table        -> validateSlotTable rejects
//   6. missing rig / missing bone                -> rejected, no partial output
//   7. left/right mirror                         -> quaternion mirror, no scale -1
//   8. offset / position out of range            -> |bone position| <= 10 m,
//                                                   |slot offset| <= 0.5 m
//   9. frozen input / output                     -> input never mutated,
//                                                   output deep-frozen
// Additional assumptions: rig is in character-local space (metres), bone frames
// follow the character convention above, forearm bone axis is local +Y.

export const MODULE_ID = 'shared_socket_bridge_v1';
export const VERSION = '1.0.0';

export const CHARACTER_AXES = Object.freeze({
  right: Object.freeze([1, 0, 0]),
  up: Object.freeze([0, 1, 0]),
  back: Object.freeze([0, 0, 1]),
  forward: Object.freeze([0, 0, -1]),
});

export const EQUIPMENT_AXES = Object.freeze({
  right: Object.freeze([1, 0, 0]),
  tip: Object.freeze([0, 1, 0]),
  front: Object.freeze([0, 0, 1]),
});

export const KNOWN_CONSTRAINTS = Object.freeze([
  'getter-properties-rejected-never-invoked-including-scale-array-elements-descriptor-first',
  'non-finite-numbers-rejected',
  'non-normalized-quaternion-rejected-norm-tolerance-1e-3',
  'determinant-minus-1-scale-and-matrix-input-rejected',
  'duplicate-slot-ids-rejected-by-validateSlotTable',
  'missing-rig-or-bone-rejected-no-partial-output',
  'left-right-mirror-by-quaternion-never-scale-minus-1',
  'position-range-10m-slot-offset-range-0.5m',
  'frozen-input-accepted-never-mutated-output-deep-frozen',
  // DOT 반례: forearm is a FINITE segment (default length 0.28 m centred on the
  // bone origin), not an infinite cylinder; shield shape (half-height/width,
  // tip parallel to forearm axis, axial span overlap) is checked too.
  'shield-contact-finite-forearm-segment-and-shield-shape-checked-not-infinite-cylinder',
  // 관통 0 인증 금지: gap/penetration are centre/shape approximations only.
  // ok=true must never be read as a certified zero-penetration guarantee.
  'zero-penetration-not-certified-gap-is-approximation-only',
  // #684/#730 SHIELD_MOUNT 상이: the two mount definitions differ and no
  // authoritative fixture was available; a fixture from #684/#730 is required
  // before integration. This module does not certify mount compatibility.
  'shield-mount-differs-between-684-and-730-authoritative-fixture-required-before-integration',
]);

export const BLOCK_META = Object.freeze({
  id: MODULE_ID,
  version: VERSION,
  block: 'shared_socket_bridge_v1',
  kind: 'pure-module',
  characterAxes: '+X right / +Y up / +Z back (forward=-Z)',
  equipmentAxes: '+X right / +Y tip / +Z front',
  composition: 'bone quaternion/offset only; matrix and scale rejected',
  mirror: 'quaternion mirror (x,-y,-z,w) + offset X negation; scale -1 forbidden',
  slotCount: 15,
  knownConstraints: KNOWN_CONSTRAINTS,
  dotHold684: 'actual 9 counterexamples unavailable; 9 general counterexamples handled, DOT re-review required',
  shieldMount: 'SHIELD_MOUNT differs between #684 and #730; authoritative fixture required before integration; mount compatibility not certified',
  shieldContact: 'finite forearm segment + shield shape proximity approximation; zero penetration is NOT certified',
});

const SQRT1_2 = Math.SQRT1_2;
// Equipment front (+Z) facing character forward (-Z), tip up: rotate Y by 180.
const Q_FACE_FORWARD = [0, 1, 0, 0];
const Q_FACE_FORWARD_MIRRORED = [0, -1, 0, 0]; // mirrorQuaternion(Q_FACE_FORWARD)
// Tip down, front facing forward: rotate X by 180.
const Q_TIP_DOWN = [1, 0, 0, 0];
// Tip toward character forward (-Z), front facing up: rotate X by -90.
const Q_TIP_FORWARD = [-SQRT1_2, 0, 0, SQRT1_2];
// Identity: tip up, equipment front toward character back (+Z). Back slot only.
const Q_IDENTITY = [0, 0, 0, 1];

function slot(id, bone, side, mirrorOf, offset, quaternion) {
  return Object.freeze({
    id,
    bone,
    side, // 'center' | 'left' | 'right'  (left = -X, right = +X)
    mirrorOf,
    offset: Object.freeze(offset.slice()),
    quaternion: Object.freeze(quaternion.slice()),
  });
}

// Standard 15-slot table. Offsets are in the bone frame (metres).
// Paired slots: right offset X = -left offset X, right quaternion =
// mirrorQuaternion(left quaternion). Forearm offset Z = -0.060 m places a
// shield (half-thickness 0.010 m) 0.005 m clear of a 0.045 m-radius forearm:
// inside the contact band, zero penetration (see evaluateShieldContact).
export const SLOT_TABLE = Object.freeze([
  slot('head', 'head', 'center', null, [0, 0.12, 0], Q_FACE_FORWARD),
  slot('neck', 'neck', 'center', null, [0, 0.02, -0.06], Q_FACE_FORWARD),
  slot('shoulder_left', 'shoulder_l', 'left', 'shoulder_right', [-0.05, 0.03, 0], Q_FACE_FORWARD),
  slot('shoulder_right', 'shoulder_r', 'right', 'shoulder_left', [0.05, 0.03, 0], Q_FACE_FORWARD_MIRRORED),
  slot('chest', 'chest', 'center', null, [0, 0.05, -0.14], Q_FACE_FORWARD),
  slot('back', 'chest', 'center', null, [0, 0.05, 0.16], Q_IDENTITY),
  slot('waist', 'pelvis', 'center', null, [0, 0, -0.13], Q_FACE_FORWARD),
  slot('hip_left', 'thigh_l', 'left', 'hip_right', [-0.16, -0.05, 0], Q_TIP_DOWN),
  slot('hip_right', 'thigh_r', 'right', 'hip_left', [0.16, -0.05, 0], Q_TIP_DOWN),
  slot('hand_left', 'hand_l', 'left', 'hand_right', [0, 0.02, 0], Q_FACE_FORWARD),
  slot('hand_right', 'hand_r', 'right', 'hand_left', [0, 0.02, 0], Q_FACE_FORWARD_MIRRORED),
  slot('forearm_left', 'forearm_l', 'left', 'forearm_right', [0, 0, -0.06], Q_FACE_FORWARD),
  slot('forearm_right', 'forearm_r', 'right', 'forearm_left', [0, 0, -0.06], Q_FACE_FORWARD_MIRRORED),
  slot('foot_left', 'foot_l', 'left', 'foot_right', [0, -0.03, -0.05], Q_TIP_FORWARD),
  slot('foot_right', 'foot_r', 'right', 'foot_left', [0, -0.03, -0.05], Q_TIP_FORWARD),
]);

export const SLOT_IDS = Object.freeze(SLOT_TABLE.map((s) => s.id));

const SLOT_BY_ID = new Map(SLOT_TABLE.map((s) => [s.id, s]));

export const SHIELD_CONTACT_BAND = Object.freeze({
  forearmRadius: 0.045,
  shieldHalfThickness: 0.01,
  minGap: 0.002, // closer than this counts as not-clear / penetration risk
  maxGap: 0.012, // farther than this is visibly floating
  targetGap: 0.005,
  // Finite forearm segment along local +Y, centred on the bone origin.
  forearmLength: 0.28,
  // Shield shape extents (tip direction / right direction).
  shieldHalfHeight: 0.15,
  shieldHalfWidth: 0.11,
  // Shield axial span must overlap the forearm segment by at least this much.
  minAxialOverlap: 0.02,
  // |shield tip . forearm axis| must exceed this (tip parallel to forearm).
  minTipAlignment: 0.99,
});

const MAX_BONE_POSITION = 10;
const MAX_SLOT_OFFSET = 0.5;
const QUAT_NORM_TOLERANCE = 1e-3;

// ---------- quaternion helpers ([x, y, z, w], Hamilton) ----------

const noNegZero = (n) => (n === 0 ? 0 : n);

export function quaternionConjugate(q) {
  return Object.freeze([-q[0], -q[1], -q[2], q[3]].map(noNegZero));
}

// Mirror of a rotation across the YZ plane (X -> -X), derived from the
// conjugate: mirror(q) = (-conj.x, conj.y, conj.z, conj.w) = (x, -y, -z, w).
// Never use scale -1 for mirroring (determinant -1 flips winding/normals).
export function mirrorQuaternion(q) {
  const c = quaternionConjugate(q);
  return Object.freeze([-c[0], c[1], c[2], c[3]].map(noNegZero));
}

function quatMultiply(a, b) {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

function quatRotate(q, v) {
  const [x, y, z, w] = q;
  const [vx, vy, vz] = v;
  // v' = v + 2 * cross(q.xyz, cross(q.xyz, v) + w * v)
  const cx = y * vz - z * vy + w * vx;
  const cy = z * vx - x * vz + w * vy;
  const cz = x * vy - y * vx + w * vz;
  return [
    vx + 2 * (y * cz - z * cy),
    vy + 2 * (z * cx - x * cz),
    vz + 2 * (x * cy - y * cx),
  ];
}

function normalizeQuat(q) {
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}

// ---------- fail-closed input validation ----------

function fail(slotId, code, message) {
  return Object.freeze({
    ok: false,
    slot: typeof slotId === 'string' ? slotId : null,
    error: Object.freeze({ code, message }),
  });
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// True if any own property is an accessor (getter/setter) or symbol-keyed.
// Descriptors are inspected without invoking getters.
function hasAccessorOrSymbolKeys(obj) {
  if (Object.getOwnPropertySymbols(obj).length > 0) return true;
  for (const desc of Object.values(Object.getOwnPropertyDescriptors(obj))) {
    if (desc.get !== undefined || desc.set !== undefined) return true;
  }
  return false;
}

// Returns a plain number array copy, or null if invalid.
function readVector(value, length, maxAbs) {
  if (!Array.isArray(value) || value.length !== length) return null;
  if (hasAccessorOrSymbolKeys(value)) return null;
  const out = new Array(length);
  for (let i = 0; i < length; i += 1) {
    const n = value[i];
    if (typeof n !== 'number' || !Number.isFinite(n) || Math.abs(n) > maxAbs) return null;
    out[i] = n;
  }
  return out;
}

function readQuaternion(value) {
  const q = readVector(value, 4, 1 + QUAT_NORM_TOLERANCE);
  if (q === null) return null;
  const norm = Math.hypot(q[0], q[1], q[2], q[3]);
  if (!Number.isFinite(norm) || Math.abs(norm - 1) > QUAT_NORM_TOLERANCE) return null;
  return normalizeQuat(q);
}

// ---------- slot table validation ----------

export function validateSlotTable(table) {
  const errors = [];
  if (!Array.isArray(table) || hasAccessorOrSymbolKeys(table)) {
    return Object.freeze({ ok: false, errors: Object.freeze(['table-not-array']) });
  }
  const seen = new Set();
  const byId = new Map();
  for (const entry of table) {
    if (!isPlainObject(entry) || hasAccessorOrSymbolKeys(entry)) {
      errors.push('slot-not-plain-object');
      continue;
    }
    if (typeof entry.id !== 'string' || entry.id.length === 0) {
      errors.push('slot-id-invalid');
      continue;
    }
    if (seen.has(entry.id)) errors.push(`duplicate-slot:${entry.id}`);
    seen.add(entry.id);
    byId.set(entry.id, entry);
    if (typeof entry.bone !== 'string' || entry.bone.length === 0) errors.push(`bone-invalid:${entry.id}`);
    if (!['center', 'left', 'right'].includes(entry.side)) errors.push(`side-invalid:${entry.id}`);
    if (readVector(entry.offset, 3, MAX_SLOT_OFFSET) === null) errors.push(`offset-invalid:${entry.id}`);
    if (readQuaternion(entry.quaternion) === null) errors.push(`quaternion-invalid:${entry.id}`);
  }
  for (const entry of table) {
    if (!isPlainObject(entry) || hasAccessorOrSymbolKeys(entry)
        || typeof entry.id !== 'string') continue;
    if (entry.side === 'center') {
      if (entry.mirrorOf !== null) errors.push(`center-mirrorOf-not-null:${entry.id}`);
    } else {
      const mirror = byId.get(entry.mirrorOf);
      if (!mirror) {
        errors.push(`mirror-missing:${entry.id}`);
      } else if (mirror.side === entry.side || mirror.side === 'center') {
        errors.push(`mirror-side-invalid:${entry.id}`);
      }
    }
  }
  return Object.freeze({ ok: errors.length === 0, errors: Object.freeze(errors) });
}

const SELF_CHECK = validateSlotTable(SLOT_TABLE);
if (!SELF_CHECK.ok || SLOT_TABLE.length !== 15) {
  throw new Error(`${MODULE_ID}: built-in slot table invalid: ${SELF_CHECK.errors.join(',')}`);
}

// ---------- main contract ----------

// getSocketTransform(slotId, rig)
//   rig: plain object mapping bone name -> { position:[x,y,z], quaternion:[x,y,z,w] }
//        (scale, if present, must be exactly 1 or [1,1,1]; matrix is rejected)
//   success: frozen { ok:true, slot, bone, side, mirrored, position, quaternion,
//                     scale:[1,1,1], determinant:1,
//                     equipmentRight, equipmentTip, equipmentFront }
//   failure: frozen { ok:false, slot, error:{ code, message } } — no transform fields.
export function getSocketTransform(slotId, rig) {
  if (typeof slotId !== 'string' || !SLOT_BY_ID.has(slotId)) {
    return fail(slotId, 'UNKNOWN_SLOT', `unknown slot: ${String(slotId)}`);
  }
  const def = SLOT_BY_ID.get(slotId);
  if (!isPlainObject(rig)) return fail(slotId, 'RIG_MISSING', 'rig must be a plain object');
  if (hasAccessorOrSymbolKeys(rig)) return fail(slotId, 'GETTER_FORBIDDEN', 'rig must not use getters');

  const boneDesc = Object.getOwnPropertyDescriptor(rig, def.bone);
  if (!boneDesc || !('value' in boneDesc)) {
    return fail(slotId, 'BONE_MISSING', `rig is missing bone: ${def.bone}`);
  }
  const bone = boneDesc.value;
  if (!isPlainObject(bone)) return fail(slotId, 'BONE_MISSING', `bone is not a plain object: ${def.bone}`);
  if (hasAccessorOrSymbolKeys(bone)) return fail(slotId, 'GETTER_FORBIDDEN', 'bone must not use getters');

  for (const key of Object.keys(bone)) {
    if (key === 'matrix' || key === 'matrixWorld') {
      return fail(slotId, 'MATRIX_FORBIDDEN', 'compose from quaternion/offset only, not a matrix');
    }
    if (!['position', 'quaternion', 'scale'].includes(key)) {
      return fail(slotId, 'UNKNOWN_BONE_FIELD', `unknown bone field: ${key}`);
    }
  }
  if ('scale' in bone) {
    // Descriptor inspection FIRST: reading s[0] before checking descriptors
    // would invoke a getter defined on a scale array element (DOT 반례).
    const scaleDesc = Object.getOwnPropertyDescriptor(bone, 'scale');
    const s = scaleDesc && 'value' in scaleDesc ? scaleDesc.value : undefined;
    let unit = s === 1;
    if (!unit && Array.isArray(s) && s.length === 3 && !hasAccessorOrSymbolKeys(s)) {
      const elements = [0, 1, 2].map((i) => Object.getOwnPropertyDescriptor(s, i));
      unit = elements.every((d) => d && 'value' in d && d.value === 1);
    }
    if (!unit) {
      return fail(slotId, 'SCALE_FORBIDDEN', 'scale must be exactly 1; mirror scale -1 (determinant -1) is forbidden');
    }
  }

  const bonePosition = readVector(bone.position, 3, MAX_BONE_POSITION);
  if (bonePosition === null) {
    return fail(slotId, 'POSITION_INVALID', 'bone position must be 3 finite numbers within +/-10 m');
  }
  const boneQuaternion = readQuaternion(bone.quaternion);
  if (boneQuaternion === null) {
    return fail(slotId, 'QUATERNION_INVALID', 'bone quaternion must be 4 finite numbers with unit norm (tolerance 1e-3)');
  }

  const rotatedOffset = quatRotate(boneQuaternion, def.offset);
  const position = [
    bonePosition[0] + rotatedOffset[0],
    bonePosition[1] + rotatedOffset[1],
    bonePosition[2] + rotatedOffset[2],
  ];
  const quaternion = normalizeQuat(quatMultiply(boneQuaternion, def.quaternion));

  return Object.freeze({
    ok: true,
    slot: def.id,
    bone: def.bone,
    side: def.side,
    mirrored: def.side === 'right',
    position: Object.freeze(position),
    quaternion: Object.freeze(quaternion),
    scale: Object.freeze([1, 1, 1]),
    determinant: 1,
    equipmentRight: Object.freeze(quatRotate(quaternion, EQUIPMENT_AXES.right)),
    equipmentTip: Object.freeze(quatRotate(quaternion, EQUIPMENT_AXES.tip)),
    equipmentFront: Object.freeze(quatRotate(quaternion, EQUIPMENT_AXES.front)),
  });
}

// ---------- shield / forearm contact ----------

// evaluateShieldContact({ forearmPosition, forearmQuaternion,
//                         shieldPosition, shieldQuaternion,
//                         forearmRadius?, shieldHalfThickness?,
//                         forearmLength?, shieldHalfHeight?, shieldHalfWidth? })
// Forearm is a FINITE capsule segment along its local +Y axis (length
// forearmLength, centred on the bone origin) — NOT an infinite cylinder
// (DOT 반례: shieldPosition [0,9,0.06] must not pass). The shield is a
// rectangle (half-height along tip, half-width along right, half-thickness
// along front). Checks: front faces radially outward (alignment > 0.99),
// tip parallel to forearm axis, shield axial span overlaps the forearm
// segment by >= minAxialOverlap, and the shape-proximity gap
//   hypot(radialDistance, axialExcess) - forearmRadius - shieldHalfThickness
// is within [minGap, maxGap]. gap/penetration are approximations only:
// zero penetration is NOT certified (zeroPenetrationCertified is always
// false), and SHIELD_MOUNT compatibility with #684/#730 is NOT certified —
// an authoritative fixture is required before integration.
export function evaluateShieldContact(input) {
  const bad = (code, message) => Object.freeze({
    ok: false,
    gap: null,
    penetration: null,
    penetrationEstimate: null,
    zeroPenetrationCertified: false,
    inBand: false,
    error: Object.freeze({ code, message }),
  });
  if (!isPlainObject(input) || hasAccessorOrSymbolKeys(input)) {
    return bad('INPUT_INVALID', 'input must be a plain object without getters');
  }
  const forearmPosition = readVector(input.forearmPosition, 3, MAX_BONE_POSITION);
  const shieldPosition = readVector(input.shieldPosition, 3, MAX_BONE_POSITION);
  const forearmQuaternion = readQuaternion(input.forearmQuaternion);
  const shieldQuaternion = readQuaternion(input.shieldQuaternion);
  const forearmRadius = input.forearmRadius === undefined
    ? SHIELD_CONTACT_BAND.forearmRadius : input.forearmRadius;
  const shieldHalfThickness = input.shieldHalfThickness === undefined
    ? SHIELD_CONTACT_BAND.shieldHalfThickness : input.shieldHalfThickness;
  const forearmLength = input.forearmLength === undefined
    ? SHIELD_CONTACT_BAND.forearmLength : input.forearmLength;
  const shieldHalfHeight = input.shieldHalfHeight === undefined
    ? SHIELD_CONTACT_BAND.shieldHalfHeight : input.shieldHalfHeight;
  const shieldHalfWidth = input.shieldHalfWidth === undefined
    ? SHIELD_CONTACT_BAND.shieldHalfWidth : input.shieldHalfWidth;
  const positiveInRange = (v, max) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= max;
  if (forearmPosition === null || shieldPosition === null
    || forearmQuaternion === null || shieldQuaternion === null
    || !positiveInRange(forearmRadius, 0.5)
    || typeof shieldHalfThickness !== 'number' || !Number.isFinite(shieldHalfThickness)
    || shieldHalfThickness < 0 || shieldHalfThickness > 0.5
    || !positiveInRange(forearmLength, 1)
    || !positiveInRange(shieldHalfHeight, 0.5)
    || !positiveInRange(shieldHalfWidth, 0.5)) {
    return bad('INPUT_INVALID', 'positions/quaternions/radii/shape must be finite and in range');
  }

  const delta = [
    shieldPosition[0] - forearmPosition[0],
    shieldPosition[1] - forearmPosition[1],
    shieldPosition[2] - forearmPosition[2],
  ];
  const inverse = quaternionConjugate(forearmQuaternion);
  const local = quatRotate(inverse, delta);
  const radialDistance = Math.hypot(local[0], local[2]);
  if (radialDistance < 1e-9) return bad('SHIELD_ON_AXIS', 'shield centre is on the forearm axis');

  const shieldFront = quatRotate(shieldQuaternion, EQUIPMENT_AXES.front);
  const frontLocal = quatRotate(inverse, shieldFront);
  const alignment = (frontLocal[0] * local[0] + frontLocal[2] * local[2]) / radialDistance;

  // Shield shape in forearm frame: tip/right axes and axial (Y) span.
  const tipLocal = quatRotate(inverse, quatRotate(shieldQuaternion, EQUIPMENT_AXES.tip));
  const rightLocal = quatRotate(inverse, quatRotate(shieldQuaternion, EQUIPMENT_AXES.right));
  const tipAlignment = Math.abs(tipLocal[1]);
  const axialHalfExtent = Math.abs(tipLocal[1]) * shieldHalfHeight
    + Math.abs(rightLocal[1]) * shieldHalfWidth;
  const shieldAxialSpan = [local[1] - axialHalfExtent, local[1] + axialHalfExtent];
  const forearmSegment = [-forearmLength / 2, forearmLength / 2];
  const axialOverlap = Math.min(shieldAxialSpan[1], forearmSegment[1])
    - Math.max(shieldAxialSpan[0], forearmSegment[0]);
  const axialExcess = Math.max(0, -axialOverlap);

  const effectiveDistance = Math.hypot(radialDistance, axialExcess);
  const gap = effectiveDistance - forearmRadius - shieldHalfThickness;
  const penetration = Math.max(0, -gap);
  const axialOk = axialOverlap >= SHIELD_CONTACT_BAND.minAxialOverlap;
  const shapeOk = tipAlignment > SHIELD_CONTACT_BAND.minTipAlignment;
  const inBand = alignment > 0.99 && axialOk && shapeOk
    && gap >= SHIELD_CONTACT_BAND.minGap
    && gap <= SHIELD_CONTACT_BAND.maxGap;
  const errorCode = penetration > 0 && axialOk
    ? 'SHIELD_PENETRATION'
    : (!axialOk ? 'SHIELD_AXIAL_OUT_OF_SEGMENT'
      : (!shapeOk ? 'SHIELD_SHAPE_MISALIGNED' : 'SHIELD_OUT_OF_BAND'));
  return Object.freeze({
    ok: inBand && penetration === 0,
    gap,
    // Approximation only — 관통 0 인증 금지: never certified.
    penetration,
    penetrationEstimate: penetration,
    zeroPenetrationCertified: false,
    inBand,
    alignment,
    tipAlignment,
    radialDistance,
    axialPosition: local[1],
    axialOverlap,
    forearmSegment: Object.freeze(forearmSegment),
    shieldAxialSpan: Object.freeze(shieldAxialSpan),
    error: inBand ? null : Object.freeze({
      code: errorCode,
      message: `gap ${gap} m, axialOverlap ${axialOverlap} m, tipAlignment ${tipAlignment}; `
        + `band [${SHIELD_CONTACT_BAND.minGap}, ${SHIELD_CONTACT_BAND.maxGap}], `
        + `minAxialOverlap ${SHIELD_CONTACT_BAND.minAxialOverlap}`,
    }),
  });
}
