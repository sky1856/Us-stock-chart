// rigid_body_physics_v1.js — Dark Muse Engine rigid-body pure logic.
// Version 1.0.0. verified/applied=false: module QA is not host wiring,
// render, merge, or real-device approval. Host (CHOCO) owns narrowphase
// contact generation, rendering, and scene integration; this module only
// integrates state and solves supplied contacts deterministically.
// No DOM, no imports, no randomness, no clocks. Hostile input fails closed:
// inputs are snapshotted through own descriptors, getters/iterators are
// never invoked, and every state is fully revalidated (derived mass /
// inertia / digest recomputed) before any transition. Tick CAS
// (expectedTick) makes a replayed step/impulse reject instead of applying
// twice. The digest is a tamper-evident identifier, not authentication.
export const MODULE_ID = 'rigid_body_physics_v1';
export const VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({ id: MODULE_ID, version: VERSION, kind: 'pure', deps: Object.freeze([]) });

export const LIMITS = Object.freeze({
  maxBodies: 256, maxContacts: 1024, maxDt: 0.05, maxSubstepDt: 1 / 120,
  maxPosition: 1e6, maxVelocity: 1e4, maxAngularVelocity: 1e3,
  maxMass: 1e6, minMass: 1e-3, maxExtent: 1e3, maxPenetration: 10,
  sleepLinearSpeed: 0.05, sleepAngularSpeed: 0.05, sleepTime: 0.5,
  restitutionVelocityThreshold: 1.0, positionSlop: 0.001, positionPercent: 0.8,
});

const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const BODY_FIELDS = ['id', 'shape', 'position', 'velocity', 'orientation', 'angularVelocity',
  'mass', 'invMass', 'inertia', 'invInertia', 'restitution', 'friction',
  'linearDamping', 'angularDamping', 'sleeping', 'sleepTimer', 'isStatic'];
const SPEC_FIELDS = ['id', 'shape', 'position', 'velocity', 'orientation', 'angularVelocity',
  'mass', 'restitution', 'friction', 'linearDamping', 'angularDamping', 'sleeping'];
const STATE_FIELDS = ['tick', 'bodies', 'digest', 'verified', 'applied'];

function fail(error) { return Object.freeze({ ok: false, error, verified: false, applied: false }); }
function deepFreeze(v) {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}
const nz = (n) => (n === 0 ? 0 : n); // normalize -0

// Snapshot plain object: allowed fields only, required present, enumerable
// data descriptors only. Getters, symbols, extra/missing, class instances,
// arrays and revoked proxies are rejected without invoking anything.
function snap(o, allowed, required) {
  if (!o || typeof o !== 'object') return null;
  let proto, descs, isArr;
  try { isArr = Array.isArray(o); proto = Object.getPrototypeOf(o); descs = Object.getOwnPropertyDescriptors(o); }
  catch { return null; }
  if (isArr) return null;
  if (proto !== Object.prototype && proto !== null) return null;
  const out = {};
  for (const k of Reflect.ownKeys(descs)) {
    if (typeof k !== 'string' || !allowed.includes(k)) return null;
    const d = descs[k];
    if (!d.enumerable || !('value' in d)) return null;
    out[k] = d.value;
  }
  for (const k of required) if (!(k in out)) return null;
  return out;
}
// Snapshot a fixed-length numeric vector through descriptors only.
function vec(v, len, bound) {
  let proto, descs;
  try {
    if (!Array.isArray(v)) return null;
    proto = Object.getPrototypeOf(v);
    descs = Object.getOwnPropertyDescriptors(v);
  } catch { return null; }
  if (proto !== Array.prototype) return null;
  const ld = descs.length;
  if (!ld || !('value' in ld) || ld.value !== len) return null;
  if (Reflect.ownKeys(descs).length !== len + 1) return null;
  const out = [];
  for (let i = 0; i < len; i++) {
    const d = descs[String(i)];
    if (!d || !d.enumerable || !('value' in d)) return null;
    const n = d.value;
    if (typeof n !== 'number' || !Number.isFinite(n) || Math.abs(n) > bound) return null;
    out.push(nz(n));
  }
  return out;
}
// Snapshot an array of items (descriptor-only, no iterator/getter calls).
function arr(v, max, allowEmpty) {
  let proto, descs;
  try {
    if (!Array.isArray(v)) return null;
    proto = Object.getPrototypeOf(v);
    descs = Object.getOwnPropertyDescriptors(v);
  } catch { return null; }
  if (proto !== Array.prototype) return null;
  const ld = descs.length;
  if (!ld || !('value' in ld) || !Number.isSafeInteger(ld.value)) return null;
  const len = ld.value;
  if (len > max || (!allowEmpty && len === 0)) return null;
  if (Reflect.ownKeys(descs).length !== len + 1) return null;
  const out = [];
  for (let i = 0; i < len; i++) {
    const d = descs[String(i)];
    if (!d || !d.enumerable || !('value' in d)) return null;
    out.push(d.value);
  }
  return out;
}
function num(v, lo, hi) {
  return (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi) ? nz(v) : null;
}

// --- small vector/quaternion helpers (plain arrays) ---
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len3 = (a) => Math.sqrt(dot(a, a));

function quatNormalize(q) {
  const l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
  if (!(l > 0) || !Number.isFinite(l)) return null;
  return q.map((n) => nz(n / l));
}
// Rotation matrix columns from quaternion (body -> world).
function quatColumns(q) {
  const [x, y, z, w] = q;
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
    [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
    [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)],
  ];
}
// World-space inverse inertia applied to a vector: R * diag(invI) * R^T * v.
function applyInvInertiaWorld(body, v) {
  if (body.invMass === 0) return [0, 0, 0];
  const c = quatColumns(body.orientation);
  const local = [dot(c[0], v) * body.invInertia[0], dot(c[1], v) * body.invInertia[1], dot(c[2], v) * body.invInertia[2]];
  return add(add(scale(c[0], local[0]), scale(c[1], local[1])), scale(c[2], local[2]));
}

function shapeOf(raw) {
  const s = snap(raw, ['kind', 'radius', 'halfExtents'], ['kind']);
  if (!s) return null;
  if (s.kind === 'sphere') {
    if (!('radius' in s) || 'halfExtents' in s) return null;
    const r = num(s.radius, 1e-4, LIMITS.maxExtent);
    return r === null ? null : { kind: 'sphere', radius: r };
  }
  if (s.kind === 'box') {
    if (!('halfExtents' in s) || 'radius' in s) return null;
    const h = vec(s.halfExtents, 3, LIMITS.maxExtent);
    if (!h || h.some((n) => n < 1e-4)) return null;
    return { kind: 'box', halfExtents: h };
  }
  return null;
}
function inertiaOf(shape, mass) {
  if (mass === 0) return { inertia: [0, 0, 0], invInertia: [0, 0, 0] };
  let inertia;
  if (shape.kind === 'sphere') {
    const i = 0.4 * mass * shape.radius * shape.radius;
    inertia = [i, i, i];
  } else {
    const [hx, hy, hz] = shape.halfExtents;
    inertia = [
      (mass / 3) * (hy * hy + hz * hz),
      (mass / 3) * (hx * hx + hz * hz),
      (mass / 3) * (hx * hx + hy * hy),
    ];
  }
  if (inertia.some((n) => !(n > 0) || !Number.isFinite(n))) return null;
  return { inertia: inertia.map(nz), invInertia: inertia.map((n) => nz(1 / n)) };
}

// Build one validated body from a host spec. mass=0 means static.
export function createBody(spec) {
  const s = snap(spec, SPEC_FIELDS, ['id', 'shape', 'position', 'mass']);
  if (!s) return fail('invalid_body_spec');
  if (typeof s.id !== 'string' || !ID_RE.test(s.id)) return fail('invalid_body_id');
  const shape = shapeOf(s.shape);
  if (!shape) return fail('invalid_shape');
  const position = vec(s.position, 3, LIMITS.maxPosition);
  const velocity = 'velocity' in s ? vec(s.velocity, 3, LIMITS.maxVelocity) : [0, 0, 0];
  const angularVelocity = 'angularVelocity' in s ? vec(s.angularVelocity, 3, LIMITS.maxAngularVelocity) : [0, 0, 0];
  const orientationRaw = 'orientation' in s ? vec(s.orientation, 4, 1e6) : [0, 0, 0, 1];
  if (!position || !velocity || !angularVelocity || !orientationRaw) return fail('invalid_body_vector');
  const orientation = quatNormalize(orientationRaw);
  if (!orientation) return fail('invalid_orientation');
  const mass = num(s.mass, 0, LIMITS.maxMass);
  if (mass === null || (mass > 0 && mass < LIMITS.minMass)) return fail('invalid_mass');
  const restitution = 'restitution' in s ? num(s.restitution, 0, 1) : 0;
  const friction = 'friction' in s ? num(s.friction, 0, 10) : 0.5;
  const linearDamping = 'linearDamping' in s ? num(s.linearDamping, 0, 10) : 0;
  const angularDamping = 'angularDamping' in s ? num(s.angularDamping, 0, 10) : 0;
  if (restitution === null || friction === null || linearDamping === null || angularDamping === null) {
    return fail('invalid_body_material');
  }
  if ('sleeping' in s && typeof s.sleeping !== 'boolean') return fail('invalid_sleeping');
  const isStatic = mass === 0;
  const sleeping = isStatic ? true : s.sleeping === true;
  const inert = inertiaOf(shape, mass);
  if (!inert) return fail('invalid_inertia');
  const body = {
    id: s.id, shape, position,
    velocity: (isStatic || sleeping) ? [0, 0, 0] : velocity,
    orientation,
    angularVelocity: (isStatic || sleeping) ? [0, 0, 0] : angularVelocity,
    mass, invMass: isStatic ? 0 : nz(1 / mass),
    inertia: inert.inertia, invInertia: inert.invInertia,
    restitution, friction, linearDamping, angularDamping,
    sleeping, sleepTimer: 0, isStatic,
  };
  return deepFreeze({ ok: true, body, verified: false, applied: false });
}

// Revalidate a full body record (state entry): exact fields, derived
// invMass/inertia/isStatic recomputed, static/sleeping velocities zero.
function bodyOf(raw) {
  const b = snap(raw, BODY_FIELDS, BODY_FIELDS);
  if (!b) return null;
  if (typeof b.id !== 'string' || !ID_RE.test(b.id)) return null;
  const shape = shapeOf(b.shape);
  const position = vec(b.position, 3, LIMITS.maxPosition);
  const velocity = vec(b.velocity, 3, LIMITS.maxVelocity);
  const angularVelocity = vec(b.angularVelocity, 3, LIMITS.maxAngularVelocity);
  const orientationRaw = vec(b.orientation, 4, 1e6);
  const inertia = vec(b.inertia, 3, Number.MAX_VALUE / 4);
  const invInertia = vec(b.invInertia, 3, Number.MAX_VALUE / 4);
  if (!shape || !position || !velocity || !angularVelocity || !orientationRaw || !inertia || !invInertia) return null;
  // Orientation must already be unit (within fp tolerance): a scaled
  // quaternion in state is forged, not something to silently renormalize.
  // Keep the exact stored values so digest roundtrips byte-identically.
  const qNorm = Math.hypot(...orientationRaw);
  if (!Number.isFinite(qNorm) || Math.abs(qNorm - 1) > 1e-9) return null;
  const orientation = orientationRaw;
  const mass = num(b.mass, 0, LIMITS.maxMass);
  const invMass = num(b.invMass, 0, 1 / LIMITS.minMass);
  const restitution = num(b.restitution, 0, 1);
  const friction = num(b.friction, 0, 10);
  const linearDamping = num(b.linearDamping, 0, 10);
  const angularDamping = num(b.angularDamping, 0, 10);
  const sleepTimer = num(b.sleepTimer, 0, 3600);
  if ([mass, invMass, restitution, friction, linearDamping, angularDamping, sleepTimer].includes(null)) return null;
  if (mass > 0 && mass < LIMITS.minMass) return null;
  if (typeof b.sleeping !== 'boolean' || typeof b.isStatic !== 'boolean') return null;
  const isStatic = mass === 0;
  if (b.isStatic !== isStatic) return null;
  const expectInvMass = isStatic ? 0 : 1 / mass;
  if (Math.abs(invMass - expectInvMass) > 1e-12 * Math.max(1, expectInvMass)) return null;
  const inert = inertiaOf(shape, mass);
  if (!inert) return null;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(inertia[i] - inert.inertia[i]) > 1e-9 * Math.max(1, inert.inertia[i])) return null;
    if (Math.abs(invInertia[i] - inert.invInertia[i]) > 1e-9 * Math.max(1, inert.invInertia[i])) return null;
  }
  if ((isStatic || b.sleeping) && (velocity.some((n) => n !== 0) || angularVelocity.some((n) => n !== 0))) return null;
  if (isStatic && !b.sleeping) return null;
  return {
    id: b.id, shape, position, velocity, orientation, angularVelocity,
    mass, invMass: nz(invMass), inertia, invInertia,
    restitution, friction, linearDamping, angularDamping,
    sleeping: b.sleeping, sleepTimer, isStatic,
  };
}

function digestOf(tick, bodies) {
  const canonical = JSON.stringify([tick, bodies]);
  let h = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    h ^= canonical.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
function stateOf(tick, bodies) {
  return deepFreeze({ tick, bodies, digest: digestOf(tick, bodies), verified: false, applied: false });
}
// Fully revalidate a state handed back by the host.
function validateState(raw) {
  const s = snap(raw, STATE_FIELDS, STATE_FIELDS);
  if (!s) return null;
  if (!Number.isSafeInteger(s.tick) || s.tick < 0 || s.tick >= Number.MAX_SAFE_INTEGER) return null;
  if (s.verified !== false || s.applied !== false) return null;
  if (typeof s.digest !== 'string' || !/^[0-9a-f]{8}$/.test(s.digest)) return null;
  const rawBodies = arr(s.bodies, LIMITS.maxBodies, false);
  if (!rawBodies) return null;
  const bodies = [];
  const seen = new Set();
  for (const rb of rawBodies) {
    const b = bodyOf(rb);
    if (!b || seen.has(b.id)) return null;
    seen.add(b.id);
    if (bodies.length && bodies[bodies.length - 1].id > b.id) return null; // canonical order
    bodies.push(b);
  }
  if (digestOf(s.tick, bodies) !== s.digest) return null;
  return { tick: s.tick, bodies };
}
export function checkState(state) {
  const v = validateState(state);
  return v
    ? deepFreeze({ ok: true, tick: v.tick, bodyCount: v.bodies.length, verified: false, applied: false })
    : fail('invalid_state');
}

// Create a world state from body specs (createBody inputs) or full bodies.
export function createWorld(input) {
  const s = snap(input, ['bodies'], ['bodies']);
  if (!s) return fail('invalid_world_input');
  const rawBodies = arr(s.bodies, LIMITS.maxBodies, false);
  if (!rawBodies) return fail('invalid_bodies');
  const bodies = [];
  const seen = new Set();
  for (const rb of rawBodies) {
    // Accept either a full body record or a spec; a record with derived
    // fields must pass full revalidation, never partial trust.
    let b = bodyOf(rb);
    if (!b) {
      const made = createBody(rb);
      if (!made.ok) return fail('invalid_body');
      b = made.body;
    }
    if (seen.has(b.id)) return fail('duplicate_body_id');
    seen.add(b.id);
    bodies.push(JSON.parse(JSON.stringify(b)));
  }
  bodies.sort((x, y) => (x.id < y.id ? -1 : 1));
  return deepFreeze({ ok: true, state: stateOf(0, bodies), verified: false, applied: false });
}

function contactOf(raw, byId) {
  const c = snap(raw, ['a', 'b', 'normal', 'penetration', 'point'], ['a', 'b', 'normal', 'penetration']);
  if (!c) return null;
  if (typeof c.a !== 'string' || typeof c.b !== 'string' || c.a === c.b) return null;
  if (!byId.has(c.a) || !byId.has(c.b)) return null;
  const normalRaw = vec(c.normal, 3, 1e6);
  const penetration = num(c.penetration, 0, LIMITS.maxPenetration);
  if (!normalRaw || penetration === null) return null;
  const nl = len3(normalRaw);
  if (!(nl > 0.5 && nl < 2)) return null; // must be (near-)unit already
  const normal = normalRaw.map((n) => nz(n / nl));
  let point;
  if ('point' in c) {
    point = vec(c.point, 3, LIMITS.maxPosition);
    if (!point) return null;
  } else {
    point = scale(add(byId.get(c.a).position, byId.get(c.b).position), 0.5);
  }
  return { a: c.a, b: c.b, normal, penetration, point };
}

function pointVelocity(body, r) {
  return add(body.velocity, cross(body.angularVelocity, r));
}
// Effective inverse mass along a direction at contact offsets.
function effInvMass(a, b, ra, rb, dir, invMassOf) {
  const ca = cross(ra, dir);
  const cb = cross(rb, dir);
  return invMassOf(a) + invMassOf(b)
    + dot(dir, cross(applyInvInertiaWorld(a, ca), ra))
    + dot(dir, cross(applyInvInertiaWorld(b, cb), rb));
}
function applyImpulseAt(body, impulse, r, sign) {
  if (body.invMass === 0) return;
  body.velocity = add(body.velocity, scale(impulse, sign * body.invMass));
  body.angularVelocity = add(body.angularVelocity,
    scale(applyInvInertiaWorld(body, cross(r, impulse)), sign));
}

function clampBody(body) {
  const v = len3(body.velocity);
  if (v > LIMITS.maxVelocity) body.velocity = scale(body.velocity, LIMITS.maxVelocity / v);
  const w = len3(body.angularVelocity);
  if (w > LIMITS.maxAngularVelocity) body.angularVelocity = scale(body.angularVelocity, LIMITS.maxAngularVelocity / w);
  body.position = body.position.map((n) => nz(Math.max(-LIMITS.maxPosition, Math.min(LIMITS.maxPosition, n))));
  body.velocity = body.velocity.map(nz);
  body.angularVelocity = body.angularVelocity.map(nz);
}

// Advance one tick. Contacts are host narrowphase output for this tick;
// normal points from body a to body b. Deterministic: bodies and contacts
// are canonically ordered, substeps are fixed, no randomness or clocks.
export function stepWorld(state, input) {
  const v = validateState(state);
  if (!v) return fail('invalid_state');
  const s = snap(input, ['expectedTick', 'dt', 'gravity', 'contacts', 'iterations'],
    ['expectedTick', 'dt']);
  if (!s) return fail('invalid_step_input');
  if (s.expectedTick !== v.tick) return fail('tick_mismatch');
  const dt = num(s.dt, 0, LIMITS.maxDt);
  if (dt === null || dt === 0) return fail('invalid_dt');
  const gravity = 'gravity' in s ? vec(s.gravity, 3, 1e4) : [0, -9.81, 0];
  if (!gravity) return fail('invalid_gravity');
  const iterations = 'iterations' in s ? s.iterations : 8;
  if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > 64) return fail('invalid_iterations');

  const bodies = JSON.parse(JSON.stringify(v.bodies));
  const byId = new Map(bodies.map((b) => [b.id, b]));
  const rawContacts = 'contacts' in s ? arr(s.contacts, LIMITS.maxContacts, true) : [];
  if (!rawContacts) return fail('invalid_contacts');
  const contacts = [];
  const contactKeys = new Set();
  for (const rc of rawContacts) {
    const c = contactOf(rc, byId);
    if (!c) return fail('invalid_contact');
    const pair = [c.a, c.b].sort();
    const key = JSON.stringify([pair, c.point]);
    if (contactKeys.has(key)) return fail('duplicate_contact');
    contactKeys.add(key);
    contacts.push(c);
  }
  contacts.sort((x, y) => {
    const kx = JSON.stringify([x.a, x.b, x.normal, x.point]);
    const ky = JSON.stringify([y.a, y.b, y.normal, y.point]);
    return kx < ky ? -1 : kx > ky ? 1 : 0;
  });

  // Wake sleeping bodies touched by a moving awake body or deep overlap.
  for (const c of contacts) {
    for (const [self, other] of [[byId.get(c.a), byId.get(c.b)], [byId.get(c.b), byId.get(c.a)]]) {
      if (self.sleeping && !self.isStatic
        && ((!other.sleeping && len3(other.velocity) > 0.1) || c.penetration > 0.02)) {
        self.sleeping = false;
        self.sleepTimer = 0;
      }
    }
  }
  const invMassOf = (b) => (b.sleeping ? 0 : b.invMass);

  const substeps = Math.max(1, Math.ceil(dt / LIMITS.maxSubstepDt));
  const h = dt / substeps;
  let totalNormalImpulse = 0;
  for (let step = 0; step < substeps; step++) {
    // Integrate forces (gravity + damping) for awake dynamic bodies.
    for (const b of bodies) {
      if (b.sleeping || b.isStatic) continue;
      b.velocity = add(b.velocity, scale(gravity, h));
      b.velocity = scale(b.velocity, 1 / (1 + b.linearDamping * h));
      b.angularVelocity = scale(b.angularVelocity, 1 / (1 + b.angularDamping * h));
    }
    // Prepare contacts: offsets, restitution target from approach speed.
    const prepared = contacts.map((c) => {
      const a = byId.get(c.a);
      const b = byId.get(c.b);
      const ra = sub(c.point, a.position);
      const rb = sub(c.point, b.position);
      const vn0 = dot(sub(pointVelocity(b, rb), pointVelocity(a, ra)), c.normal);
      const e = Math.max(a.restitution, b.restitution);
      return {
        c, a, b, ra, rb,
        targetVn: vn0 < -LIMITS.restitutionVelocityThreshold ? -e * vn0 : 0,
        mu: Math.sqrt(a.friction * b.friction),
        accNormal: 0, accTangent: [0, 0, 0],
      };
    });
    // Sequential impulses: normal (non-penetration + restitution), then
    // Coulomb friction clamped by mu * accumulated normal impulse.
    for (let it = 0; it < iterations; it++) {
      for (const p of prepared) {
        const { c, a, b, ra, rb } = p;
        if (invMassOf(a) === 0 && invMassOf(b) === 0) continue;
        const rv = sub(pointVelocity(b, rb), pointVelocity(a, ra));
        const vn = dot(rv, c.normal);
        const kn = effInvMass(a, b, ra, rb, c.normal, invMassOf);
        if (!(kn > 0)) continue;
        let lambda = (p.targetVn - vn) / kn;
        const next = Math.max(0, p.accNormal + lambda);
        lambda = next - p.accNormal;
        p.accNormal = next;
        if (lambda !== 0) {
          const impulse = scale(c.normal, lambda);
          if (!a.sleeping) applyImpulseAt(a, impulse, ra, -1);
          if (!b.sleeping) applyImpulseAt(b, impulse, rb, 1);
        }
        // Friction: cancel tangent relative velocity, clamped.
        const rv2 = sub(pointVelocity(b, rb), pointVelocity(a, ra));
        const tangentVel = sub(rv2, scale(c.normal, dot(rv2, c.normal)));
        const ts = len3(tangentVel);
        if (ts > 1e-9 && p.mu > 0) {
          const tangent = scale(tangentVel, 1 / ts);
          const kt = effInvMass(a, b, ra, rb, tangent, invMassOf);
          if (kt > 0) {
            let lt = -ts / kt;
            const maxFriction = p.mu * p.accNormal;
            const acc = add(p.accTangent, scale(tangent, lt));
            const accLen = len3(acc);
            if (accLen > maxFriction) {
              const clamped = scale(acc, maxFriction / accLen);
              const delta = sub(clamped, p.accTangent);
              p.accTangent = clamped;
              if (!a.sleeping) applyImpulseAt(a, delta, ra, -1);
              if (!b.sleeping) applyImpulseAt(b, delta, rb, 1);
            } else {
              p.accTangent = acc;
              const impulse = scale(tangent, lt);
              if (!a.sleeping) applyImpulseAt(a, impulse, ra, -1);
              if (!b.sleeping) applyImpulseAt(b, impulse, rb, 1);
            }
          }
        }
      }
    }
    totalNormalImpulse += prepared.reduce((sum, p) => sum + p.accNormal, 0);
    // Integrate positions/orientations.
    for (const b of bodies) {
      if (b.sleeping || b.isStatic) continue;
      b.position = add(b.position, scale(b.velocity, h));
      const w = b.angularVelocity;
      const q = b.orientation;
      const dq = [
        0.5 * (w[0] * q[3] + w[1] * q[2] - w[2] * q[1]),
        0.5 * (-w[0] * q[2] + w[1] * q[3] + w[2] * q[0]),
        0.5 * (w[0] * q[1] - w[1] * q[0] + w[2] * q[3]),
        0.5 * (-w[0] * q[0] - w[1] * q[1] - w[2] * q[2]),
      ];
      const nq = quatNormalize([q[0] + dq[0] * h, q[1] + dq[1] * h, q[2] + dq[2] * h, q[3] + dq[3] * h]);
      if (nq) b.orientation = nq;
      clampBody(b);
    }
  }

// Positional correction once per tick (not per substep, which would
// over-separate by the substep count), split by inverse mass.
  for (const c of contacts) {
    const a = byId.get(c.a);
    const b = byId.get(c.b);
    const ima = invMassOf(a);
    const imb = invMassOf(b);
    const sum = ima + imb;
    if (!(sum > 0)) continue;
    const corr = Math.max(0, c.penetration - LIMITS.positionSlop) * LIMITS.positionPercent / sum;
    if (!a.sleeping) a.position = sub(a.position, scale(c.normal, corr * ima));
    if (!b.sleeping) b.position = add(b.position, scale(c.normal, corr * imb));
  }

  // Sleep bookkeeping after the tick.
  const events = [];
  for (const b of bodies) {
    clampBody(b);
    if (b.isStatic || b.sleeping) continue;
    if (len3(b.velocity) < LIMITS.sleepLinearSpeed
      && len3(b.angularVelocity) < LIMITS.sleepAngularSpeed) {
      b.sleepTimer = nz(Math.min(3600, b.sleepTimer + dt));
      if (b.sleepTimer >= LIMITS.sleepTime) {
        b.sleeping = true;
        b.velocity = [0, 0, 0];
        b.angularVelocity = [0, 0, 0];
        events.push(Object.freeze({ type: 'slept', bodyId: b.id }));
      }
    } else {
      b.sleepTimer = 0;
    }
  }
  const momentum = bodies.reduce((acc, b) => add(acc, scale(b.velocity, b.mass)), [0, 0, 0]).map(nz);
  const kineticEnergy = nz(bodies.reduce((acc, b) => {
    if (b.isStatic) return acc;
    const lin = 0.5 * b.mass * dot(b.velocity, b.velocity);
    const c = quatColumns(b.orientation);
    const wl = [dot(c[0], b.angularVelocity), dot(c[1], b.angularVelocity), dot(c[2], b.angularVelocity)];
    const rot = 0.5 * (b.inertia[0] * wl[0] * wl[0] + b.inertia[1] * wl[1] * wl[1] + b.inertia[2] * wl[2] * wl[2]);
    return acc + lin + rot;
  }, 0));
  const nextState = stateOf(v.tick + 1, bodies);
  return deepFreeze({
    ok: true, state: nextState, events,
    diagnostics: { substeps, contactCount: contacts.length, totalNormalImpulse: nz(totalNormalImpulse), momentum, kineticEnergy },
    verified: false, applied: false,
  });
}

// Apply an external impulse (host gameplay force) as its own tick, so a
// replay with the same expectedTick rejects. Wakes the body.
export function applyImpulse(state, input) {
  const v = validateState(state);
  if (!v) return fail('invalid_state');
  const s = snap(input, ['expectedTick', 'bodyId', 'impulse', 'pointOffset'],
    ['expectedTick', 'bodyId', 'impulse']);
  if (!s) return fail('invalid_impulse_input');
  if (s.expectedTick !== v.tick) return fail('tick_mismatch');
  if (typeof s.bodyId !== 'string' || !ID_RE.test(s.bodyId)) return fail('invalid_body_id');
  const impulse = vec(s.impulse, 3, 1e9);
  const offset = 'pointOffset' in s ? vec(s.pointOffset, 3, LIMITS.maxExtent) : [0, 0, 0];
  if (!impulse || !offset) return fail('invalid_impulse_vector');
  const bodies = JSON.parse(JSON.stringify(v.bodies));
  const body = bodies.find((b) => b.id === s.bodyId);
  if (!body) return fail('unknown_body');
  if (body.isStatic) return fail('static_body');
  body.sleeping = false;
  body.sleepTimer = 0;
  applyImpulseAt(body, impulse, offset, 1);
  clampBody(body);
  return deepFreeze({ ok: true, state: stateOf(v.tick + 1, bodies), verified: false, applied: false });
}

// Render-facing snapshot: transforms only, no physics internals. The host
// renderer consumes this; it can never feed back into physics state.
export function renderSnapshot(state) {
  const v = validateState(state);
  if (!v) return fail('invalid_state');
  return deepFreeze({
    ok: true, tick: v.tick,
    transforms: v.bodies.map((b) => ({
      id: b.id, position: [...b.position], orientation: [...b.orientation],
      shape: JSON.parse(JSON.stringify(b.shape)), sleeping: b.sleeping,
    })),
    verified: false, applied: false,
  });
}
