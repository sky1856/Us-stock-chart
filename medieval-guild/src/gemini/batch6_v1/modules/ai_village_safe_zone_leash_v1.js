// ai_village_safe_zone_leash_v1 — v1.2.0
//
// v1.2.0 (닷 반례 보완):
// - HP 변경은 자칭 receipt로 불가: hostReceipt는 {kind:'mob_hp', eventId,
//   accountId, mobId, hp} 구조로 state의 계정/몹/목표 HP에 묶여야 하고,
//   호스트가 주입한 소비 원장 포트(hostPort.consumeHpReceipt(event)가
//   정확히 true 반환)를 통과해야만 적용된다. eventId는
//   state.consumedHpEventIds에 기록되어 같은 계보에서 재사용이 거부된다
//   (포트 원장의 1회 소비와 이중 방어). {}, true, 'fake' 같은 receipt,
//   포트 없는 receipt, 바인딩 불일치, 재사용은 모두 {ok:false}.
//   포트는 호스트 전용 의존성이다: 호스트는 몹이 제어하는 receipt/port를
//   그대로 전달하면 안 된다.
// - 경계 접선: 0.01 간격 샘플링을 제거하고, 몹 반경(mobRadius, 기본
//   0.5m) + 경계 여유를 적용한 구역과의 구간 교차를 Lipschitz 구간
//   경계 부분분할로 판정한다. 접선 슬리버(z=-18.999999999,
//   x=-1.001 -> 0.102)처럼 샘플 사이로 빠져나가는 이동도 차단되며,
//   최종 위치는 반환 전에 재검증된다. spawn/현재 위치가 몹 반경만큼
//   구역에 겹치면 생성/상태 검증에서 거부된다.
// - revoked Proxy 등 외부 입력 예외는 try 경계에서 fail-closed
//   { ok:false }로 변환한다 (Array.isArray 자체가 던지는 경우 포함).

export const MODULE_ID = 'ai_village_safe_zone_leash_v1';
export const VERSION = '1.2.0';

export const SAFE_ZONE_ID = 'VILLAGE_SAFE_ZONE';
export const VILLAGE_SAFE_RADIUS = 18.0;
export const REGEN_RATIO_PER_SEC = 0.25;
export const SPAWN_REGEN_RADIUS = 2.5;
export const DEFAULT_MOB_RADIUS = 0.5;
export const MAX_MOB_RADIUS = 5;
export const BOUNDARY_EPSILON = 1e-6;
export const HP_RECEIPT_KIND = 'mob_hp';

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
const MAX_CONSUMED_HP_EVENTS = 4096;
const MAX_SCAN_NODES = 100000;
const STATE_KEYS = Object.freeze([
  'fsm', 'spawnX', 'spawnZ', 'x', 'z', 'hp', 'maxHp',
  'safeZoneId', 'safeRadius', 'expansionTierIndex',
  'accountId', 'mobId', 'mobRadius', 'consumedHpEventIds',
]);
const INPUT_KEYS = Object.freeze([
  'nextX', 'nextZ', 'dt', 'hp', 'hostReceipt', 'hostPort', 'expansionTierIndex',
]);
const CREATE_OPTION_KEYS = Object.freeze([
  'expansionTierIndex', 'accountId', 'mobId', 'mobRadius',
]);
const HP_RECEIPT_KEYS = Object.freeze(['kind', 'eventId', 'accountId', 'mobId', 'hp']);

function isFiniteCoord(v) {
  return Number.isFinite(v) && Math.abs(v) <= MAX_COORD;
}

function isValidTierIndex(v) {
  return Number.isInteger(v) && v >= 0 && v < EXPANSION_TIER_RADII.length;
}

function isValidMobRadius(v) {
  return Number.isFinite(v) && v >= 0 && v <= MAX_MOB_RADIUS;
}

function isValidIdentityId(v) {
  return typeof v === 'string' && v.trim().length > 0 && v === v.trim() && v.length <= 128;
}

function isValidEventId(v) {
  return typeof v === 'string' && v.length >= 1 && v.length <= 128 && !/\s/.test(v);
}

function tierScale(tierIndex) {
  return EXPANSION_TIER_RADII[tierIndex] / EXPANSION_TIER_RADII[0];
}

// Array.isArray throws on a revoked Proxy; never call it unguarded on
// external input.
function safeIsArray(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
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
  if (obj === null || typeof obj !== 'object' || safeIsArray(obj)) {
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

// Exact own-key set check (state/receipt shapes). Symbol keys, extra or
// missing fields and throwing Proxy traps all fail closed.
function hasExactKeys(obj, keys) {
  let ownKeys;
  try {
    ownKeys = Reflect.ownKeys(obj);
  } catch {
    return false;
  }
  if (ownKeys.length !== keys.length) return false;
  for (let i = 0; i < ownKeys.length; i += 1) {
    if (typeof ownKeys[i] !== 'string' || keys.indexOf(ownKeys[i]) === -1) return false;
  }
  return true;
}

function hasOnlyKeys(obj, keys) {
  let ownKeys;
  try {
    ownKeys = Reflect.ownKeys(obj);
  } catch {
    return false;
  }
  for (let i = 0; i < ownKeys.length; i += 1) {
    if (typeof ownKeys[i] !== 'string' || keys.indexOf(ownKeys[i]) === -1) return false;
  }
  return true;
}

// Descriptor snapshot of a string-id array (holes/accessors/Proxy fail).
function snapshotIdArray(arr, maxLength) {
  if (!safeIsArray(arr)) return { ok: false };
  const rLen = readOwnValue(arr, 'length');
  if (!rLen.ok || !rLen.exists || !Number.isInteger(rLen.value)
      || rLen.value < 0 || rLen.value > maxLength) {
    return { ok: false };
  }
  const values = [];
  const seen = new Set();
  for (let i = 0; i < rLen.value; i += 1) {
    const r = readOwnValue(arr, String(i));
    if (!r.ok || !r.exists || !isValidEventId(r.value) || seen.has(r.value)) {
      return { ok: false };
    }
    seen.add(r.value);
    values.push(r.value);
  }
  return { ok: true, values };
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
function palisadeRadiusImpl(phi, expansionTierIndex = 0) {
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
  if (d <= palisadeRadiusImpl(Math.atan2(dz, dx), tierIndex) + margin) return true;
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
function isInsideSafeZoneImpl(x, z, margin = 0, expansionTierIndex = 0) {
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

// Signed radial gap to the palisade (ellipse + bulge): <= margin means the
// mob centre is within mobRadius of the boundary along its ray.
function palisadeGap(x, z, tierIndex) {
  const dx = x - VILLAGE_SAFE_ZONE.cx;
  const dz = z - VILLAGE_SAFE_ZONE.cz;
  return Math.hypot(dx, dz) - palisadeRadiusImpl(Math.atan2(dz, dx), tierIndex);
}

// Earliest segment parameter entering any gate corridor (exact slab clip
// in gate u/v coordinates), or null. Corridor shape matches
// containsCanonical with the same margin.
function gateEntryT(fromX, fromZ, segX, segZ, tierIndex, margin) {
  const zone = VILLAGE_SAFE_ZONE;
  const scale = tierScale(tierIndex);
  let earliest = null;
  for (let i = 0; i < zone.gates.length; i += 1) {
    const gate = zone.gates[i];
    const gx = zone.cx + (gate.x - zone.cx) * scale;
    const gz = zone.cz + (gate.z - zone.cz) * scale;
    const dirLen = Math.hypot(gate.dirX, gate.dirZ) || 1;
    const dirX = gate.dirX / dirLen;
    const dirZ = gate.dirZ / dirLen;
    const relX = fromX - gx;
    const relZ = fromZ - gz;
    const u0 = relX * dirX + relZ * dirZ;
    const v0 = relX * -dirZ + relZ * dirX;
    const du = segX * dirX + segZ * dirZ;
    const dv = segX * -dirZ + segZ * dirX;
    let tMin = 0;
    let tMax = 1;
    let ok = true;
    const slabs = [
      [u0, du, -0.5, zone.gateDepth + margin],
      [v0, dv, -(gate.halfW + margin), gate.halfW + margin],
    ];
    for (let j = 0; j < slabs.length && ok; j += 1) {
      const [p0, dp, lo, hi] = slabs[j];
      if (dp === 0) {
        if (p0 < lo || p0 > hi) ok = false;
      } else {
        let ta = (lo - p0) / dp;
        let tb = (hi - p0) / dp;
        if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
        if (ta > tMin) tMin = ta;
        if (tb < tMax) tMax = tb;
        if (tMin > tMax) ok = false;
      }
    }
    if (ok && (earliest === null || tMin < earliest)) earliest = tMin;
  }
  return earliest;
}

// dR/dphi of the palisade radius (ellipse part + bulge part).
function palisadeRadiusDerivative(phi, tierIndex) {
  const scale = tierScale(tierIndex);
  const rx = VILLAGE_SAFE_ZONE.rx * scale;
  const rz = VILLAGE_SAFE_ZONE.rz * scale;
  const c = Math.cos(phi);
  const sn = Math.sin(phi);
  const q = (c / rx) * (c / rx) + (sn / rz) * (sn / rz);
  const qPrime = Math.sin(2 * phi) * (1 / (rz * rz) - 1 / (rx * rx));
  let derivative = -0.5 * Math.pow(q, -1.5) * qPrime;
  const bulge = VILLAGE_SAFE_ZONE.bulge;
  const diff = angleDiff(phi, bulge.phi);
  if (Math.abs(diff) < bulge.half) {
    derivative += -bulge.amount * scale * 0.5 * (Math.PI / bulge.half)
      * Math.sin((Math.PI * diff) / bulge.half);
  }
  return derivative;
}

// Exact-enough segment vs safe-zone intersection with mob radius.
// The palisade part is decided by interval subdivision on
// gap(p) = |p-c| - R(phi(p)). A subsegment is pruned only when a proven
// lower bound of gap over the whole subsegment exceeds the margin:
// the better of a Lipschitz bound (gap(mid) - L*halfLength, L bounding
// |grad gap|) and a second-order Taylor bound along the segment
// (gap(mid) - |gap'(mid)|*halfLength - M*halfLength^2/2, M bounding
// |gap''|). Derivative bounds: |R'| <= 2*scale and |R''| <= 4*scale
// outside the bulge sector (ellipse only, actual maxima ~1.01/~2.18
// per scale), |R'| <= 40*scale and |R''| <= 400*scale inside it
// (actual maxima ~28.8/~336.5 per scale). The Taylor bound is what lets
// a mob standing exactly on the margin boundary move away from the
// palisade without being conservatively stuck. Tangent slivers narrower
// than any fixed sampling step still block; subdivision that cannot
// resolve (node cap / sub-nanometre remainder) blocks conservatively.
// Gate corridors are clipped exactly. The held point is bisected to just
// outside the margin zone and re-verified before returning.
function scanSegment(fromX, fromZ, toX, toZ, tierIndex, mobRadius) {
  const margin = mobRadius + BOUNDARY_EPSILON;
  const segX = toX - fromX;
  const segZ = toZ - fromZ;
  const segLen = Math.hypot(segX, segZ);
  const pointAt = (t) => ({ x: fromX + segX * t, z: fromZ + segZ * t });

  if (containsCanonical(fromX, fromZ, margin, tierIndex)) {
    return { blocked: true, x: fromX, z: fromZ };
  }
  if (segLen === 0) {
    return containsCanonical(toX, toZ, margin, tierIndex)
      ? { blocked: true, x: fromX, z: fromZ }
      : { blocked: false, x: toX, z: toZ };
  }

  const gateT = gateEntryT(fromX, fromZ, segX, segZ, tierIndex, margin);
  const limitT = gateT === null ? 1 : gateT;
  const scale = tierScale(tierIndex);
  const bulge = VILLAGE_SAFE_ZONE.bulge;

  let entryT = null;
  const stack = [[0, limitT]];
  let nodes = 0;
  while (stack.length > 0) {
    const [t0, t1] = stack.pop();
    nodes += 1;
    if (nodes > MAX_SCAN_NODES) {
      entryT = t0; // unresolved grazing: block conservatively
      break;
    }
    const tm = (t0 + t1) / 2;
    const pm = pointAt(tm);
    const gap = palisadeGap(pm.x, pm.z, tierIndex);
    if (gap <= margin) {
      entryT = tm;
      break;
    }
    const halfLen = ((t1 - t0) * segLen) / 2;
    const relMidX = pm.x - VILLAGE_SAFE_ZONE.cx;
    const relMidZ = pm.z - VILLAGE_SAFE_ZONE.cz;
    const dMid = Math.hypot(relMidX, relMidZ);
    const dMin = dMid - halfLen;
    let pruned = false;
    if (dMin > 0 && dMid > 0) {
      // Angular half-width of the subsegment as seen from the centre;
      // the bulge derivative bounds apply only if the subsegment can
      // reach the bulge sector.
      const ratio = halfLen / dMin;
      const angularHalf = ratio >= 1 ? Math.PI : Math.asin(ratio);
      const phiMid = Math.atan2(relMidZ, relMidX);
      const nearBulge = Math.abs(angleDiff(phiMid, bulge.phi)) <= bulge.half + angularHalf;
      const rPrimeBound = (nearBulge ? 40 : 2) * scale;
      const rSecondBound = (nearBulge ? 400 : 4) * scale;
      const lipschitz = 1 + rPrimeBound / dMin;
      // gap'(mid) along the segment direction, and a bound on |gap''|
      // over the subsegment: d'' <= 1/d, |phi'| <= 1/d, |phi''| <= 2/d^2.
      const ux = segX / segLen;
      const uz = segZ / segLen;
      const dPrime = (relMidX * ux + relMidZ * uz) / dMid;
      const phiPrime = (relMidX * uz - relMidZ * ux) / (dMid * dMid);
      const gapPrime = dPrime - palisadeRadiusDerivative(phiMid, tierIndex) * phiPrime;
      const secondBound = 1 / dMin
        + rSecondBound / (dMin * dMin)
        + (2 * rPrimeBound) / (dMin * dMin);
      const lowerBound = Math.max(
        gap - lipschitz * halfLen,
        gap - Math.abs(gapPrime) * halfLen - 0.5 * secondBound * halfLen * halfLen,
      );
      pruned = lowerBound > margin;
    }
    if (pruned) continue;
    if ((t1 - t0) * segLen <= 1e-9) {
      entryT = t1; // tangent remainder: block conservatively
      break;
    }
    stack.push([tm, t1]);
    stack.push([t0, tm]);
  }

  if (entryT === null && gateT === null) {
    // Whole segment proven outside the palisade margin and no gate entry.
    // Final-position revalidation as a defensive check.
    if (!containsCanonical(toX, toZ, margin, tierIndex)) {
      return { blocked: false, x: toX, z: toZ };
    }
    entryT = 1;
  }
  if (entryT === null) entryT = gateT;

  // Bisect between the start (verified outside) and the entry point for
  // the held position; the invariant is lo = outside.
  let lo = 0;
  let hi = Math.max(entryT, 0);
  for (let i = 0; i < 80; i += 1) {
    const mid = (lo + hi) / 2;
    const p = pointAt(mid);
    if (containsCanonical(p.x, p.z, margin, tierIndex)) hi = mid;
    else lo = mid;
  }
  const held = pointAt(lo);
  if (containsCanonical(held.x, held.z, margin, tierIndex)) {
    return { blocked: true, x: fromX, z: fromZ };
  }
  return { blocked: true, x: held.x, z: held.z };
}

function roundOutside(x, z, tierIndex, mobRadius) {
  const margin = mobRadius + BOUNDARY_EPSILON;
  const rx = Number(x.toFixed(6));
  const rz = Number(z.toFixed(6));
  return containsCanonical(rx, rz, margin, tierIndex) ? { x, z } : { x: rx, z: rz };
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
    accountId: fields.accountId,
    mobId: fields.mobId,
    mobRadius: fields.mobRadius,
    consumedHpEventIds: fields.consumedHpEventIds.slice(),
  };
}

// createMobLeashState(spawnX, spawnZ, maxHp?, options?)
// options is either a legacy expansionTierIndex number or
// { expansionTierIndex, accountId, mobId, mobRadius }. accountId/mobId
// must be supplied together; without them the mob can move/leash but no
// HP receipt can ever be bound, so HP changes are impossible.
function createMobLeashStateImpl(spawnX, spawnZ, maxHp = 200, options = 0) {
  let tier = 0;
  let accountId = null;
  let mobId = null;
  let mobRadius = DEFAULT_MOB_RADIUS;
  if (typeof options === 'number') {
    tier = options;
  } else if (options !== null && typeof options === 'object') {
    if (!hasOnlyKeys(options, CREATE_OPTION_KEYS)) return fail('INVALID_OPTIONS');
    const snap = snapshotFields(options, CREATE_OPTION_KEYS);
    if (!snap.ok) return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
    if (snap.present.expansionTierIndex) tier = snap.values.expansionTierIndex;
    if (snap.present.mobRadius) mobRadius = snap.values.mobRadius;
    const hasAccount = snap.present.accountId && snap.values.accountId !== null;
    const hasMob = snap.present.mobId && snap.values.mobId !== null;
    if (hasAccount !== hasMob) return fail('INVALID_IDENTITY');
    if (hasAccount) {
      if (!isValidIdentityId(snap.values.accountId) || !isValidIdentityId(snap.values.mobId)) {
        return fail('INVALID_IDENTITY');
      }
      accountId = snap.values.accountId;
      mobId = snap.values.mobId;
    }
  } else if (options !== undefined) {
    return fail('INVALID_OPTIONS');
  }
  if (!isFiniteCoord(spawnX) || !isFiniteCoord(spawnZ)
      || !Number.isFinite(maxHp) || maxHp <= 0) {
    return fail('INVALID_SPAWN');
  }
  if (!isValidTierIndex(tier)) return fail('INVALID_EXPANSION_TIER');
  if (!isValidMobRadius(mobRadius)) return fail('INVALID_MOB_RADIUS');
  if (containsCanonical(spawnX, spawnZ, mobRadius + BOUNDARY_EPSILON, tier)) {
    return fail('SPAWN_INSIDE_SAFE_ZONE');
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: makeState({
      fsm: 'Idle', spawnX, spawnZ, x: spawnX, z: spawnZ,
      hp: maxHp, maxHp, expansionTierIndex: tier,
      accountId, mobId, mobRadius, consumedHpEventIds: [],
    }),
  });
}

// Full state consistency check on a descriptor snapshot. Any tampering with
// the safe-zone identity/radius/tier, spawn, position, hp range, fsm,
// identity, mob radius, or consumed-event ledger fails closed. Spawn and
// current position must clear the zone by the mob radius.
function validateState(state) {
  if (state === null || typeof state !== 'object' || safeIsArray(state)) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (!hasExactKeys(state, STATE_KEYS)) return { ok: false, reason: 'INVALID_STATE' };
  const snap = snapshotFields(state, STATE_KEYS);
  if (!snap.ok) return { ok: false, reason: 'STATE_ACCESSOR_OR_PROXY_FORBIDDEN' };
  const s = snap.values;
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
  const hasIdentity = s.accountId !== null || s.mobId !== null;
  if (hasIdentity && (!isValidIdentityId(s.accountId) || !isValidIdentityId(s.mobId))) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (!isValidMobRadius(s.mobRadius)) return { ok: false, reason: 'INVALID_STATE' };
  const consumed = snapshotIdArray(s.consumedHpEventIds, MAX_CONSUMED_HP_EVENTS);
  if (!consumed.ok) return { ok: false, reason: 'INVALID_STATE' };
  const margin = s.mobRadius + BOUNDARY_EPSILON;
  if (containsCanonical(s.spawnX, s.spawnZ, margin, s.expansionTierIndex)) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (containsCanonical(s.x, s.z, margin, s.expansionTierIndex)) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  return { ok: true, state: { ...s, consumedHpEventIds: consumed.values } };
}

// Structural snapshot of an HP receipt. Returns the plain receipt copy or
// null; binding to state/input and one-time consumption are checked by
// the caller. A self-claimed receipt without the host port never applies.
function snapshotHpReceipt(receipt) {
  if (receipt === null || typeof receipt !== 'object' || safeIsArray(receipt)) return null;
  if (!hasExactKeys(receipt, HP_RECEIPT_KEYS)) return null;
  const snap = snapshotFields(receipt, HP_RECEIPT_KEYS);
  if (!snap.ok) return null;
  const r = snap.values;
  if (r.kind !== HP_RECEIPT_KIND) return null;
  if (!isValidEventId(r.eventId)) return null;
  if (!isValidIdentityId(r.accountId) || !isValidIdentityId(r.mobId)) return null;
  if (!Number.isFinite(r.hp)) return null;
  return {
    kind: r.kind, eventId: r.eventId, accountId: r.accountId, mobId: r.mobId, hp: r.hp,
  };
}

// Host consumption-ledger port: either a function, or a plain object with
// an own data property consumeHpReceipt(event) returning exactly true
// when the event is consumed for the first time.
function resolveHostPort(port) {
  if (typeof port === 'function') return port;
  if (port === null || typeof port !== 'object' || safeIsArray(port)) return null;
  const snap = snapshotFields(port, ['consumeHpReceipt']);
  if (!snap.ok || !snap.present.consumeHpReceipt) return null;
  return typeof snap.values.consumeHpReceipt === 'function'
    ? snap.values.consumeHpReceipt
    : null;
}

function stepMobLeashImpl(state, input) {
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
  if (snap.present.hp && !Number.isFinite(inp.hp)) return fail('INVALID_PARAMS');
  if (snap.present.expansionTierIndex) {
    if (!isValidTierIndex(inp.expansionTierIndex)) return fail('INVALID_EXPANSION_TIER');
    if (inp.expansionTierIndex !== tier) return fail('EXPANSION_TIER_MISMATCH');
  }

  const events = [];
  let fsm = s.fsm;
  let x = s.x;
  let z = s.z;

  if (fsm === 'Leashing') {
    const direct = scanSegment(s.x, s.z, s.spawnX, s.spawnZ, tier, s.mobRadius);
    if (!direct.blocked) {
      // Straight path home is clear of the safe zone: return to spawn.
      x = s.spawnX;
      z = s.spawnZ;
    } else {
      // Never cross the safe zone to get home. Follow the host-supplied
      // waypoint instead (still segment-checked); without a usable
      // waypoint the mob holds position outside the zone.
      events.push('LEASH_PATH_BLOCKED');
      const waypoint = scanSegment(s.x, s.z, inp.nextX, inp.nextZ, tier, s.mobRadius);
      const held = roundOutside(waypoint.x, waypoint.z, tier, s.mobRadius);
      x = held.x;
      z = held.z;
      if (waypoint.blocked) events.push('SAFE_ZONE_BLOCKED');
    }
  } else {
    const move = scanSegment(s.x, s.z, inp.nextX, inp.nextZ, tier, s.mobRadius);
    if (move.blocked) {
      const held = roundOutside(move.x, move.z, tier, s.mobRadius);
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

  // Final-position revalidation (mob radius included) before any HP
  // receipt is consumed: the returned position is never inside the zone.
  if (containsCanonical(x, z, s.mobRadius + BOUNDARY_EPSILON, tier)) {
    x = s.x;
    z = s.z;
    fsm = 'Leashing';
    if (events.indexOf('SAFE_ZONE_BLOCKED') === -1) events.push('SAFE_ZONE_BLOCKED');
  }

  // HP from input is honoured only through a bound receipt + host
  // consumption port. Presenting a receipt at all requires the full
  // structure, identity/HP binding, and the port; a bare hp value with
  // no receipt is ignored so mob-side input cannot heal or damage itself.
  let hp = s.hp;
  const consumedHpEventIds = s.consumedHpEventIds.slice();
  if (snap.present.hostReceipt) {
    if (!snap.present.hp) return fail('INVALID_HOST_RECEIPT');
    const receipt = snapshotHpReceipt(inp.hostReceipt);
    if (!receipt) return fail('INVALID_HOST_RECEIPT');
    if (s.accountId === null || s.mobId === null) return fail('HOST_IDENTITY_REQUIRED');
    if (receipt.accountId !== s.accountId || receipt.mobId !== s.mobId) {
      return fail('RECEIPT_IDENTITY_MISMATCH');
    }
    if (receipt.hp !== inp.hp || inp.hp < 0 || inp.hp > s.maxHp
        || Number(inp.hp.toFixed(4)) !== inp.hp) {
      return fail('RECEIPT_HP_MISMATCH');
    }
    if (consumedHpEventIds.indexOf(receipt.eventId) !== -1) {
      return fail('RECEIPT_EVENT_DUPLICATE');
    }
    if (!snap.present.hostPort || inp.hostPort === null || inp.hostPort === undefined) {
      return fail('HOST_PORT_REQUIRED');
    }
    const consume = resolveHostPort(inp.hostPort);
    if (!consume) return fail('HOST_PORT_INVALID');
    if (inp.hp !== s.hp) {
      let consumed;
      try {
        consumed = consume(deepFreeze({
          kind: receipt.kind,
          eventId: receipt.eventId,
          accountId: receipt.accountId,
          mobId: receipt.mobId,
          hp: receipt.hp,
          previousHp: s.hp,
          maxHp: s.maxHp,
        }));
      } catch {
        return fail('HOST_PORT_ERROR');
      }
      if (consumed !== true) return fail('HOST_RECEIPT_NOT_CONSUMED');
      hp = inp.hp;
      consumedHpEventIds.push(receipt.eventId);
      events.push('HOST_HP_APPLIED');
    } else {
      // No change: the event is not consumed and stays usable.
      events.push('HOST_HP_UNCHANGED');
    }
  } else if (snap.present.hp && inp.hp !== s.hp) {
    events.push('HP_INPUT_IGNORED_NO_HOST_RECEIPT');
  }

  // Regeneration only near spawn while leashing home, never while held
  // at the palisade or on the step that first triggers the leash.
  if (s.fsm === 'Leashing' && fsm === 'Leashing'
      && Math.hypot(x - s.spawnX, z - s.spawnZ) <= SPAWN_REGEN_RADIUS) {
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

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: makeState({
      fsm, spawnX: s.spawnX, spawnZ: s.spawnZ, x, z,
      hp, maxHp: s.maxHp, expansionTierIndex: tier,
      accountId: s.accountId, mobId: s.mobId, mobRadius: s.mobRadius,
      consumedHpEventIds,
    }),
  });
}

// Try boundary: hostile input (revoked Proxy, throwing traps) fails
// closed instead of propagating an exception to the host.
export function palisadeRadius(phi, expansionTierIndex = 0) {
  try {
    return palisadeRadiusImpl(phi, expansionTierIndex);
  } catch {
    return NaN;
  }
}

export function isInsideSafeZone(x, z, margin = 0, expansionTierIndex = 0) {
  try {
    return isInsideSafeZoneImpl(x, z, margin, expansionTierIndex);
  } catch {
    return true;
  }
}

export function createMobLeashState(spawnX, spawnZ, maxHp = 200, options = 0) {
  try {
    return createMobLeashStateImpl(spawnX, spawnZ, maxHp, options);
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}

export function stepMobLeash(state, input) {
  try {
    return stepMobLeashImpl(state, input);
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}
