export const MODULE_ID = 'ai_village_safe_zone_leash_v1';
export const VERSION = '1.1.0';

export const SAFE_ZONE_ID = 'VILLAGE_SAFE_ZONE';
export const VILLAGE_SAFE_RADIUS = 18.0;
export const REGEN_RATIO_PER_SEC = 0.25;
export const SPAWN_REGEN_RADIUS = 2.5;
export const SEGMENT_SAMPLE_STEP = 0.01;

// Canonical village safe zone (#782). The palisade is an ellipse centred at
// (cx, cz) with an angular bulge; each gate adds an outward corridor.
// contains(x, z, r): distance from centre <= palisadeRadius(phi) + r, OR the
// point lies in a gate corridor u in [-0.5, gateDepth + r], |v| <= halfW + r,
// where u/v are coordinates along/across the gate's outward direction.
export const VILLAGE_SAFE_ZONE = Object.freeze({
  id: SAFE_ZONE_ID,
  cx: 0,
  cz: -0.5,
  rx: 19.5,
  rz: 18.5,
  bulge: Object.freeze({ phi: 0.58, half: 0.26, amount: 4.6 }),
  gateDepth: 2.6,
  gates: Object.freeze([
    Object.freeze({ id: 'east', x: 19.2302, z: 2.567, halfW: 2.15, dirX: 0.9875, dirZ: 0.1575 }),
    Object.freeze({ id: 'cabin', x: -15.3914, z: 10.859, halfW: 1.45, dirX: -0.8046, dirZ: 0.5938 }),
    Object.freeze({ id: 'north', x: 2.8958, z: -18.7949, halfW: 1.55, dirX: 0.1563, dirZ: -0.9877 }),
    Object.freeze({ id: 'south', x: -1.6922, z: 17.9302, halfW: 1.55, dirX: -0.0914, dirZ: 0.9958 }),
  ]),
});
export const VILLAGE_GATES = VILLAGE_SAFE_ZONE.gates;

// Expansion stages scale the ellipse (and gate-centre offsets / bulge) by
// radius / 18. Gate corridor depth and half-width are physical widths and
// stay unscaled.
export const EXPANSION_TIER_RADII = Object.freeze([18, 24, 32, 42]);

const FSM_STATES = Object.freeze(['Idle', 'Chase', 'Leashing']);
const MAX_COORD = 100000;
const STATE_KEYS = Object.freeze([
  'fsm', 'spawnX', 'spawnZ', 'x', 'z', 'hp', 'maxHp',
  'safeZoneId', 'safeRadius', 'expansionTierIndex',
]);
const INPUT_KEYS = Object.freeze(['nextX', 'nextZ', 'dt', 'hp', 'hostReceipt', 'expansionTierIndex']);

function isFiniteCoord(v) {
  return Number.isFinite(v) && Math.abs(v) <= MAX_COORD;
}

function isValidTierIndex(v) {
  return Number.isInteger(v) && v >= 0 && v < EXPANSION_TIER_RADII.length;
}

function tierScale(tierIndex) {
  return EXPANSION_TIER_RADII[tierIndex] / EXPANSION_TIER_RADII[0];
}

// Descriptor snapshot: read own data properties only. Accessors are never
// invoked and throwing Proxy traps fail closed.
function readOwnValue(obj, key) {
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

function snapshotFields(obj, keys) {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, reason: 'INVALID_OBJECT' };
  }
  try {
    Object.getPrototypeOf(obj);
  } catch {
    return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  }
  const values = {};
  const present = {};
  for (let i = 0; i < keys.length; i += 1) {
    const r = readOwnValue(obj, keys[i]);
    if (!r.ok) return { ok: false, reason: r.reason };
    values[keys[i]] = r.value;
    present[keys[i]] = r.exists;
  }
  return { ok: true, values, present };
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

function fail(reason) {
  return deepFreeze({ ok: false, moduleId: MODULE_ID, version: VERSION, reason });
}

function angleDiff(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

// Polar radius of the (scaled) palisade ellipse at angle phi, including the
// raised-cosine bulge centred on bulge.phi.
export function palisadeRadius(phi, expansionTierIndex = 0) {
  if (!Number.isFinite(phi) || !isValidTierIndex(expansionTierIndex)) return NaN;
  const scale = tierScale(expansionTierIndex);
  const rx = VILLAGE_SAFE_ZONE.rx * scale;
  const rz = VILLAGE_SAFE_ZONE.rz * scale;
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  let radius = 1 / Math.sqrt((c / rx) * (c / rx) + (s / rz) * (s / rz));
  const bulge = VILLAGE_SAFE_ZONE.bulge;
  const diff = angleDiff(phi, bulge.phi);
  if (Math.abs(diff) < bulge.half) {
    radius += bulge.amount * scale * 0.5 * (1 + Math.cos((Math.PI * diff) / bulge.half));
  }
  return radius;
}

function containsCanonical(x, z, margin, tierIndex) {
  const zone = VILLAGE_SAFE_ZONE;
  const scale = tierScale(tierIndex);
  const dx = x - zone.cx;
  const dz = z - zone.cz;
  const d = Math.hypot(dx, dz);
  if (d <= palisadeRadius(Math.atan2(dz, dx), tierIndex) + margin) return true;
  for (let i = 0; i < zone.gates.length; i += 1) {
    const gate = zone.gates[i];
    const gx = zone.cx + (gate.x - zone.cx) * scale;
    const gz = zone.cz + (gate.z - zone.cz) * scale;
    const dirLen = Math.hypot(gate.dirX, gate.dirZ) || 1;
    const dirX = gate.dirX / dirLen;
    const dirZ = gate.dirZ / dirLen;
    const relX = x - gx;
    const relZ = z - gz;
    const u = relX * dirX + relZ * dirZ;
    const v = relX * -dirZ + relZ * dirX;
    if (u >= -0.5 && u <= zone.gateDepth + margin && Math.abs(v) <= gate.halfW + margin) {
      return true;
    }
  }
  return false;
}

// Fail-closed: invalid coordinates, a negative/non-finite margin, or an
// invalid expansion tier all report "inside" (blocked).
export function isInsideSafeZone(x, z, margin = 0, expansionTierIndex = 0) {
  let m = margin;
  let tier = expansionTierIndex;
  if (margin !== null && typeof margin === 'object') {
    const snap = snapshotFields(margin, ['margin', 'expansionTierIndex']);
    if (!snap.ok) return true;
    m = snap.present.margin ? snap.values.margin : 0;
    tier = snap.present.expansionTierIndex ? snap.values.expansionTierIndex : 0;
  }
  if (!isFiniteCoord(x) || !isFiniteCoord(z)) return true;
  if (!Number.isFinite(m) || m < 0) return true;
  if (!isValidTierIndex(tier)) return true;
  return containsCanonical(x, z, m, tier);
}

// Radius of a disk around the zone centre that fully contains the safe zone
// at this tier; used to bound segment sampling.
function boundingRadius(tierIndex) {
  const zone = VILLAGE_SAFE_ZONE;
  const scale = tierScale(tierIndex);
  let bound = (Math.max(zone.rx, zone.rz) + zone.bulge.amount) * scale;
  for (let i = 0; i < zone.gates.length; i += 1) {
    const gate = zone.gates[i];
    const centreDist = Math.hypot(gate.x - zone.cx, gate.z - zone.cz) * scale;
    const corridorReach = Math.hypot(zone.gateDepth, gate.halfW);
    bound = Math.max(bound, centreDist + corridorReach);
  }
  return bound + 1;
}

// Sample the whole movement segment; if it enters the safe zone, report the
// last sampled point still outside, just before entry. Sampling is confined
// to the part of the segment inside the zone's bounding disk, so arbitrarily
// long teleports cannot jump over the zone or a gate corridor.
function scanSegment(fromX, fromZ, toX, toZ, tierIndex) {
  const zone = VILLAGE_SAFE_ZONE;
  const bound = boundingRadius(tierIndex);
  const segX = toX - fromX;
  const segZ = toZ - fromZ;
  const segLen = Math.hypot(segX, segZ);
  if (segLen === 0) {
    return containsCanonical(fromX, fromZ, 0, tierIndex)
      ? { blocked: true, x: fromX, z: fromZ }
      : { blocked: false, x: toX, z: toZ };
  }
  // Intersect segment parameter t in [0, 1] with the bounding disk.
  const relX = fromX - zone.cx;
  const relZ = fromZ - zone.cz;
  const a = segX * segX + segZ * segZ;
  const b = 2 * (relX * segX + relZ * segZ);
  const c = relX * relX + relZ * relZ - bound * bound;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return { blocked: false, x: toX, z: toZ };
  const root = Math.sqrt(disc);
  const t0 = Math.max(0, (-b - root) / (2 * a));
  const t1 = Math.min(1, (-b + root) / (2 * a));
  if (t1 < t0) return { blocked: false, x: toX, z: toZ };

  const subLen = (t1 - t0) * segLen;
  const steps = Math.max(1, Math.ceil(subLen / SEGMENT_SAMPLE_STEP));
  let lastOutsideX = fromX + segX * t0;
  let lastOutsideZ = fromZ + segZ * t0;
  // The start point is validated outside before this scan; if t0 > 0 the
  // point sits on the bounding circle, also outside the zone.
  for (let i = 0; i <= steps; i += 1) {
    const t = t0 + ((t1 - t0) * i) / steps;
    const px = fromX + segX * t;
    const pz = fromZ + segZ * t;
    if (containsCanonical(px, pz, 0, tierIndex)) {
      return { blocked: true, x: lastOutsideX, z: lastOutsideZ };
    }
    lastOutsideX = px;
    lastOutsideZ = pz;
  }
  // Endpoint beyond the bounding disk is outside by construction; an
  // endpoint inside the disk was covered by the final sample (t1 = 1).
  return { blocked: false, x: toX, z: toZ };
}

function roundOutside(x, z, tierIndex) {
  const rx = Number(x.toFixed(6));
  const rz = Number(z.toFixed(6));
  return containsCanonical(rx, rz, 0, tierIndex) ? { x, z } : { x: rx, z: rz };
}

function makeState(fields) {
  return {
    fsm: fields.fsm,
    spawnX: fields.spawnX,
    spawnZ: fields.spawnZ,
    x: fields.x,
    z: fields.z,
    hp: Number(fields.hp.toFixed(4)),
    maxHp: fields.maxHp,
    safeZoneId: SAFE_ZONE_ID,
    safeRadius: EXPANSION_TIER_RADII[fields.expansionTierIndex],
    expansionTierIndex: fields.expansionTierIndex,
  };
}

export function createMobLeashState(spawnX, spawnZ, maxHp = 200, expansionTierIndex = 0) {
  let tier = expansionTierIndex;
  if (expansionTierIndex !== null && typeof expansionTierIndex === 'object') {
    const snap = snapshotFields(expansionTierIndex, ['expansionTierIndex']);
    if (!snap.ok) return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
    tier = snap.present.expansionTierIndex ? snap.values.expansionTierIndex : 0;
  }
  if (!isFiniteCoord(spawnX) || !isFiniteCoord(spawnZ)
      || !Number.isFinite(maxHp) || maxHp <= 0) {
    return fail('INVALID_SPAWN');
  }
  if (!isValidTierIndex(tier)) return fail('INVALID_EXPANSION_TIER');
  if (containsCanonical(spawnX, spawnZ, 0, tier)) {
    return fail('SPAWN_INSIDE_SAFE_ZONE');
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: makeState({
      fsm: 'Idle', spawnX, spawnZ, x: spawnX, z: spawnZ,
      hp: maxHp, maxHp, expansionTierIndex: tier,
    }),
  });
}

// Full state consistency check on a descriptor snapshot. Any tampering with
// the safe-zone identity/radius/tier, spawn, position, hp range, or fsm
// fails closed instead of being trusted.
function validateState(state) {
  const snap = snapshotFields(state, STATE_KEYS);
  if (!snap.ok) return { ok: false, reason: 'STATE_ACCESSOR_OR_PROXY_FORBIDDEN' };
  let ownKeys;
  try {
    ownKeys = Reflect.ownKeys(state);
  } catch {
    return { ok: false, reason: 'STATE_ACCESSOR_OR_PROXY_FORBIDDEN' };
  }
  for (let i = 0; i < ownKeys.length; i += 1) {
    if (typeof ownKeys[i] !== 'string' || STATE_KEYS.indexOf(ownKeys[i]) === -1) {
      return { ok: false, reason: 'INVALID_STATE' };
    }
  }
  const s = snap.values;
  for (let i = 0; i < STATE_KEYS.length; i += 1) {
    if (!snap.present[STATE_KEYS[i]]) return { ok: false, reason: 'INVALID_STATE' };
  }
  if (s.safeZoneId !== SAFE_ZONE_ID) return { ok: false, reason: 'INVALID_STATE' };
  if (!isValidTierIndex(s.expansionTierIndex)) return { ok: false, reason: 'INVALID_STATE' };
  if (s.safeRadius !== EXPANSION_TIER_RADII[s.expansionTierIndex]) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (FSM_STATES.indexOf(s.fsm) === -1) return { ok: false, reason: 'INVALID_STATE' };
  if (!isFiniteCoord(s.spawnX) || !isFiniteCoord(s.spawnZ)
      || !isFiniteCoord(s.x) || !isFiniteCoord(s.z)) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (!Number.isFinite(s.maxHp) || s.maxHp <= 0
      || !Number.isFinite(s.hp) || s.hp < 0 || s.hp > s.maxHp) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (containsCanonical(s.spawnX, s.spawnZ, 0, s.expansionTierIndex)) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (containsCanonical(s.x, s.z, 0, s.expansionTierIndex)) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  return { ok: true, state: s };
}

// A hostReceipt is the host's attestation that an hp change is authoritative
// (damage/heal decided by the host, not by mob AI input). This pure module
// cannot authenticate the receipt itself; the host must only attach it to
// hp values it decided and must not forward mob-controlled receipts.
// Returns 'absent' | 'valid' | 'invalid'.
function checkHostReceipt(receipt, hpValue) {
  if (receipt === undefined || receipt === null || receipt === false
      || receipt === 0 || receipt === '') {
    return 'absent';
  }
  if (typeof receipt === 'object') {
    if (Array.isArray(receipt)) return 'invalid';
    try {
      Reflect.ownKeys(receipt);
      Object.getPrototypeOf(receipt);
    } catch {
      return 'invalid';
    }
    const rHp = readOwnValue(receipt, 'hp');
    if (!rHp.ok) return 'invalid';
    if (rHp.exists && rHp.value !== hpValue) return 'invalid';
    return 'valid';
  }
  return 'valid';
}

export function stepMobLeash(state, input) {
  const checked = validateState(state);
  if (!checked.ok) return fail(checked.reason);
  const s = checked.state;
  const tier = s.expansionTierIndex;

  const snap = snapshotFields(input, INPUT_KEYS);
  if (!snap.ok) return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  const inp = snap.values;
  if (!snap.present.nextX || !snap.present.nextZ || !snap.present.dt
      || !isFiniteCoord(inp.nextX) || !isFiniteCoord(inp.nextZ)
      || !Number.isFinite(inp.dt) || inp.dt < 0) {
    return fail('INVALID_PARAMS');
  }
  if (snap.present.expansionTierIndex) {
    if (!isValidTierIndex(inp.expansionTierIndex)) return fail('INVALID_EXPANSION_TIER');
    if (inp.expansionTierIndex !== tier) return fail('EXPANSION_TIER_MISMATCH');
  }

  const events = [];
  // hp from input is honoured only with a host receipt; otherwise the
  // state's hp is kept, so mob-side input cannot heal or damage itself.
  let hp = s.hp;
  if (snap.present.hp) {
    if (!Number.isFinite(inp.hp)) return fail('INVALID_PARAMS');
    const receipt = checkHostReceipt(
      snap.present.hostReceipt ? inp.hostReceipt : undefined, inp.hp,
    );
    if (receipt === 'invalid') return fail('INVALID_HOST_RECEIPT');
    if (receipt === 'valid') {
      hp = Math.max(0, Math.min(s.maxHp, inp.hp));
      events.push('HOST_HP_APPLIED');
    } else {
      events.push('HP_INPUT_IGNORED_NO_HOST_RECEIPT');
    }
  }

  let fsm = s.fsm;
  let x = s.x;
  let z = s.z;

  if (fsm === 'Leashing') {
    const direct = scanSegment(s.x, s.z, s.spawnX, s.spawnZ, tier);
    if (!direct.blocked) {
      // Straight path home is clear of the safe zone: return to spawn.
      x = s.spawnX;
      z = s.spawnZ;
    } else {
      // Never cross the safe zone to get home. Follow the host-supplied
      // waypoint instead (still segment-checked); without a usable
      // waypoint the mob holds position outside the zone.
      events.push('LEASH_PATH_BLOCKED');
      const waypoint = scanSegment(s.x, s.z, inp.nextX, inp.nextZ, tier);
      const held = roundOutside(waypoint.x, waypoint.z, tier);
      x = held.x;
      z = held.z;
      if (waypoint.blocked) events.push('SAFE_ZONE_BLOCKED');
    }
    // Regeneration only near spawn, never while held at the palisade.
    if (Math.hypot(x - s.spawnX, z - s.spawnZ) <= SPAWN_REGEN_RADIUS) {
      if (hp < s.maxHp) {
        hp = Math.min(s.maxHp, hp + s.maxHp * REGEN_RATIO_PER_SEC * inp.dt);
        events.push('LEASH_REGEN');
      }
      if (hp >= s.maxHp) {
        hp = s.maxHp;
        fsm = 'Idle';
        events.push('LEASH_COMPLETE');
      }
    }
  } else {
    const move = scanSegment(s.x, s.z, inp.nextX, inp.nextZ, tier);
    if (move.blocked) {
      const held = roundOutside(move.x, move.z, tier);
      x = held.x;
      z = held.z;
      fsm = 'Leashing';
      events.push('SAFE_ZONE_BLOCKED');
      events.push('LEASH_RESET');
    } else {
      x = inp.nextX;
      z = inp.nextZ;
      fsm = 'Chase';
    }
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: makeState({
      fsm, spawnX: s.spawnX, spawnZ: s.spawnZ, x, z,
      hp, maxHp: s.maxHp, expansionTierIndex: tier,
    }),
  });
}
