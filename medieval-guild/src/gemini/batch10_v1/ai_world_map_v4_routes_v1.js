// ai_world_map_v4_routes_v1.js
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// World map v4 bidirectional route graph:
// hometown <-> east_watchtower <-> arden_castle <-> underground_dungeon / canal_port
// Distance, travel ETA, lock/unlock conditions, unreachable verification
//
// Hardening (DOT #839):
// - Finite minimum travel speed + ETA cap: speed=Number.MIN_VALUE can no
//   longer produce travelMinutes=Infinity.
// - Start-node lock is checked explicitly (including self-moves); a
//   self-asserted current location is NOT trusted as evidence (candidate
//   only, applied=false) because this pure module cannot verify it.
// - Canonical main-game node ids: village/east_field are mapped aliases;
//   unregistered act-2 routes are reported with applied=false.
// - unlockedFlags is read via an own-property-descriptor snapshot only:
//   element getters, holes, custom iterators, extra own properties and
//   type-coercible values fail closed without executing caller code.

export const MODULE_ID = 'ai_world_map_v4_routes_v1';
export const MODULE_VERSION = '1.1.0';
export const DEFAULT_TRAVEL_SPEED_M_PER_MIN = 120;
export const MIN_TRAVEL_SPEED_M_PER_MIN = 1;
export const MAX_TRAVEL_SPEED_M_PER_MIN = 10000;
export const MAX_TRAVEL_MINUTES = 10080; // 7 days, hard ETA cap
export const MAX_UNLOCKED_FLAGS = 128;

export const MAP_NODES = Object.freeze({
  hometown: Object.freeze({ id: 'hometown', label: '고향 마을', requiredFlags: Object.freeze([]) }),
  east_watchtower: Object.freeze({ id: 'east_watchtower', label: '동쪽 망루', requiredFlags: Object.freeze([]) }),
  arden_castle: Object.freeze({ id: 'arden_castle', label: '아르덴 성', requiredFlags: Object.freeze(['act1_complete']) }),
  underground_dungeon: Object.freeze({ id: 'underground_dungeon', label: '지하 던전', requiredFlags: Object.freeze(['dungeon_key']) }),
  canal_port: Object.freeze({ id: 'canal_port', label: '운하 항구', requiredFlags: Object.freeze(['canal_stage_2']) }),
});

// Bidirectional edges
export const MAP_EDGES = Object.freeze([
  Object.freeze({ from: 'hometown', to: 'east_watchtower', distanceM: 360, requiredFlags: Object.freeze([]) }),
  Object.freeze({ from: 'east_watchtower', to: 'arden_castle', distanceM: 720, requiredFlags: Object.freeze(['act1_complete']) }),
  Object.freeze({ from: 'arden_castle', to: 'underground_dungeon', distanceM: 480, requiredFlags: Object.freeze(['dungeon_key']) }),
  Object.freeze({ from: 'arden_castle', to: 'canal_port', distanceM: 600, requiredFlags: Object.freeze(['canal_stage_2']) }),
]);

// Canonical main-game node id mapping. Only village/east_field are
// registered in the main game; the act-2 nodes below have no registered
// main-game counterpart yet, so their routes are applied=false (pure
// route logic still runs, but the result must not be treated as wired
// into the main game).
export const CANONICAL_NODE_ID_MAP = Object.freeze({
  hometown: Object.freeze({ canonicalId: 'village', applied: true }),
  east_watchtower: Object.freeze({ canonicalId: 'east_field', applied: true }),
  arden_castle: Object.freeze({ canonicalId: null, applied: false, reason: 'UNREGISTERED_ACT2_ROUTE' }),
  underground_dungeon: Object.freeze({ canonicalId: null, applied: false, reason: 'UNREGISTERED_ACT2_ROUTE' }),
  canal_port: Object.freeze({ canonicalId: null, applied: false, reason: 'UNREGISTERED_ACT2_ROUTE' }),
});

// Accepted canonical aliases -> internal node id.
export const NODE_ID_ALIASES = Object.freeze({
  village: 'hometown',
  east_field: 'east_watchtower',
});

// Candidate only, NOT applied: letting a caller self-assert "I am already
// at the locked start node" would trivially bypass the start-node lock,
// and this pure module has no host/save-state signature to verify such a
// claim against. A future host contract would need to supply verified
// evidence (e.g. host-checked current node id + save revision) before
// any start-lock exemption can be enabled.
export const CURRENT_LOCATION_EVIDENCE_CANDIDATE = Object.freeze({
  applied: false,
  status: 'CANDIDATE_NOT_APPLIED',
  candidateFields: Object.freeze(['hostVerifiedCurrentNodeId', 'saveRevision']),
  selfAssertedEvidenceTrusted: false,
});

const ALIAS_TO_NODE = new Map([
  ['village', 'hometown'],
  ['east_field', 'east_watchtower'],
]);

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function readOwnData(obj, key) {
  if (!isPlainObject(obj)) return { ok: false, exists: false, value: undefined };
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (!desc) return { ok: true, exists: false, value: undefined };
  if ('get' in desc || 'set' in desc) return { ok: false, exists: true, value: undefined };
  return { ok: true, exists: true, value: desc.value };
}

function isSafeString(v, maxLen = 64) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen;
}

function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Object.isFrozen(obj)) return obj;
  for (const key of Object.keys(obj)) {
    deepFreeze(obj[key]);
  }
  return Object.freeze(obj);
}

// Resolve an internal node id or a canonical alias to the internal id.
// Primitive strings only; no coercion of caller objects.
function resolveNodeId(v) {
  if (!isSafeString(v)) return null;
  if (Object.prototype.hasOwnProperty.call(MAP_NODES, v)) return v;
  const aliased = ALIAS_TO_NODE.get(v);
  return aliased === undefined ? null : aliased;
}

function canonicalOf(nodeId) {
  return CANONICAL_NODE_ID_MAP[nodeId];
}

// Snapshot unlockedFlags from own property descriptors only.
// - Never reads elements via index access or iteration, so element
//   getters and custom iterators are never executed.
// - Holes (missing index descriptor), accessor descriptors, extra own
//   properties (including an own Symbol.iterator), non-Array.prototype
//   prototypes (subclasses / custom iterator prototypes), and
//   non-primitive-string values (no toString/valueOf coercion) all fail
//   closed.
// - A Proxy cannot be detected portably; instead only the validated
//   descriptor snapshot is used afterwards, so get/iterator traps are
//   never invoked and later trap answers cannot change the result
//   (no TOCTOU). Any trap that throws also fails closed.
// Returns a Set of flag strings, or null when invalid.
function snapshotUnlockedFlags(value) {
  try {
    if (!Array.isArray(value)) return null;
    if (Object.getPrototypeOf(value) !== Array.prototype) return null;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const keys = Reflect.ownKeys(descriptors);
    const lengthDesc = descriptors.length;
    if (!lengthDesc || !('value' in lengthDesc) || 'get' in lengthDesc || 'set' in lengthDesc) return null;
    if (lengthDesc.enumerable !== false) return null;
    const length = lengthDesc.value;
    if (typeof length !== 'number' || !Number.isInteger(length) || length < 0 || length > MAX_UNLOCKED_FLAGS) return null;
    // Exactly `length` index properties plus `length` itself: anything
    // else is an extra own property (custom iterator, named props, ...).
    if (keys.length !== length + 1) return null;
    const unlocked = new Set();
    for (let i = 0; i < length; i += 1) {
      const desc = descriptors[String(i)];
      // Missing descriptor = hole; accessor descriptor = getter. Both
      // fail closed without invoking anything.
      if (!desc || !('value' in desc) || 'get' in desc || 'set' in desc) return null;
      if (desc.enumerable !== true) return null;
      if (!isSafeString(desc.value)) return null;
      unlocked.add(desc.value);
    }
    return unlocked;
  } catch {
    return null;
  }
}

function buildAdjacency() {
  const adj = {};
  for (const id of Object.keys(MAP_NODES)) {
    adj[id] = [];
  }
  for (const e of MAP_EDGES) {
    adj[e.from].push({ to: e.to, distanceM: e.distanceM, requiredFlags: e.requiredFlags });
    adj[e.to].push({ to: e.from, distanceM: e.distanceM, requiredFlags: e.requiredFlags });
  }
  return adj;
}

const ADJACENCY = buildAdjacency();

function routeMeta(from, to, path) {
  const nodes = path || [from, to];
  return {
    from,
    to,
    canonicalFrom: canonicalOf(from).canonicalId,
    canonicalTo: canonicalOf(to).canonicalId,
    canonicalPath: nodes.map((id) => canonicalOf(id).canonicalId),
    // applied=false when any node on the route is an unregistered
    // act-2 node with no main-game counterpart yet.
    applied: nodes.every((id) => canonicalOf(id).applied),
  };
}

function findRouteInner(request) {
  if (!isPlainObject(request)) {
    return deepFreeze({ ok: false, reason: 'INVALID_REQUEST_OBJECT' });
  }
  const fromR = readOwnData(request, 'from');
  const toR = readOwnData(request, 'to');
  const flagsR = readOwnData(request, 'unlockedFlags');
  const speedR = readOwnData(request, 'speedMPerMin');

  if (!fromR.ok || !toR.ok || !flagsR.ok || !speedR.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' });
  }
  const from = resolveNodeId(fromR.value);
  if (from === null) {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_START_NODE' });
  }
  const to = resolveNodeId(toR.value);
  if (to === null) {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_TARGET_NODE' });
  }

  let unlocked = new Set();
  if (flagsR.exists && flagsR.value !== undefined) {
    const snapshot = snapshotUnlockedFlags(flagsR.value);
    if (snapshot === null) {
      return deepFreeze({ ok: false, reason: 'INVALID_FLAGS_LIST' });
    }
    unlocked = snapshot;
  }

  let speed = DEFAULT_TRAVEL_SPEED_M_PER_MIN;
  if (speedR.exists && speedR.value !== undefined) {
    // Primitive finite number within [MIN, MAX] only. The finite
    // minimum rejects Number.MIN_VALUE-style speeds that would make
    // distance / speed overflow to Infinity; objects are never coerced.
    if (
      typeof speedR.value !== 'number'
      || !Number.isFinite(speedR.value)
      || speedR.value < MIN_TRAVEL_SPEED_M_PER_MIN
      || speedR.value > MAX_TRAVEL_SPEED_M_PER_MIN
    ) {
      return deepFreeze({ ok: false, reason: 'INVALID_SPEED' });
    }
    speed = speedR.value;
  }

  // Start-node lock: the traveller must satisfy the start node's own
  // required flags. This also governs self-moves (from === to): staying
  // at / "moving to" a locked node is not a free reachable result.
  // Self-asserted current-location fields in the request are ignored
  // (see CURRENT_LOCATION_EVIDENCE_CANDIDATE, applied=false).
  const missingStartFlags = MAP_NODES[from].requiredFlags.filter((f) => !unlocked.has(f));
  if (missingStartFlags.length > 0) {
    return deepFreeze({
      ok: false,
      reachable: false,
      reason: 'START_NODE_LOCKED',
      selfMove: from === to,
      missingFlags: missingStartFlags,
      currentLocationEvidenceApplied: false,
      ...routeMeta(from, to, null),
    });
  }

  if (from === to) {
    return deepFreeze({
      ok: true,
      reachable: true,
      path: [from],
      totalDistanceM: 0,
      travelMinutes: 0,
      ...routeMeta(from, to, [from]),
    });
  }

  // Dijkstra over unlocked nodes/edges
  const dist = {};
  const prev = {};
  const visited = new Set();
  for (const id of Object.keys(MAP_NODES)) {
    dist[id] = Infinity;
    prev[id] = null;
  }
  dist[from] = 0;

  while (true) {
    let best = null;
    let bestD = Infinity;
    for (const id of Object.keys(MAP_NODES)) {
      if (!visited.has(id) && dist[id] < bestD) {
        best = id;
        bestD = dist[id];
      }
    }
    if (best === null || best === to) break;
    visited.add(best);

    for (const edge of ADJACENCY[best]) {
      if (visited.has(edge.to)) continue;
      const targetNode = MAP_NODES[edge.to];
      const edgeOk = edge.requiredFlags.every((f) => unlocked.has(f));
      const nodeOk = targetNode.requiredFlags.every((f) => unlocked.has(f));
      if (!edgeOk || !nodeOk) continue;
      const nd = dist[best] + edge.distanceM;
      if (nd < dist[edge.to]) {
        dist[edge.to] = nd;
        prev[edge.to] = best;
      }
    }
  }

  if (!Number.isFinite(dist[to])) {
    return deepFreeze({
      ok: false,
      reachable: false,
      reason: 'ROUTE_LOCKED_OR_UNREACHABLE',
      ...routeMeta(from, to, null),
    });
  }

  const path = [];
  let cur = to;
  while (cur !== null) {
    path.unshift(cur);
    cur = prev[cur];
  }

  const rawTravelMinutes = dist[to] / speed;
  if (!Number.isFinite(rawTravelMinutes) || rawTravelMinutes > MAX_TRAVEL_MINUTES) {
    return deepFreeze({
      ok: false,
      reachable: false,
      reason: 'TRAVEL_TIME_EXCEEDS_LIMIT',
      ...routeMeta(from, to, path),
    });
  }
  const travelMinutes = Math.round(rawTravelMinutes * 100) / 100;
  if (!Number.isFinite(travelMinutes) || travelMinutes > MAX_TRAVEL_MINUTES) {
    return deepFreeze({
      ok: false,
      reachable: false,
      reason: 'TRAVEL_TIME_EXCEEDS_LIMIT',
      ...routeMeta(from, to, path),
    });
  }
  return deepFreeze({
    ok: true,
    reachable: true,
    path,
    totalDistanceM: dist[to],
    travelMinutes,
    ...routeMeta(from, to, path),
  });
}

export function findRoute(request) {
  try {
    return findRouteInner(request);
  } catch {
    // Hostile inputs (e.g. throwing Proxy traps on the request object)
    // fail closed instead of propagating caller exceptions.
    return deepFreeze({ ok: false, reason: 'INVALID_REQUEST_OBJECT' });
  }
}
