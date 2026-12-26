// ai_world_map_v4_routes_v1.js
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// World map v4 bidirectional route graph:
// hometown <-> east_watchtower <-> arden_castle <-> underground_dungeon / canal_port
// Distance, travel ETA, lock/unlock conditions, unreachable verification

export const MODULE_ID = 'ai_world_map_v4_routes_v1';
export const MODULE_VERSION = '1.0.0';
export const DEFAULT_TRAVEL_SPEED_M_PER_MIN = 120;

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

export function findRoute(request) {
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
  if (!isSafeString(fromR.value) || !Object.prototype.hasOwnProperty.call(MAP_NODES, fromR.value)) {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_START_NODE' });
  }
  if (!isSafeString(toR.value) || !Object.prototype.hasOwnProperty.call(MAP_NODES, toR.value)) {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_TARGET_NODE' });
  }

  let unlocked = new Set();
  if (flagsR.exists && flagsR.value !== undefined) {
    if (!Array.isArray(flagsR.value)) {
      return deepFreeze({ ok: false, reason: 'INVALID_FLAGS_LIST' });
    }
    for (const f of flagsR.value) {
      if (!isSafeString(f)) return deepFreeze({ ok: false, reason: 'INVALID_FLAG_VALUE' });
      unlocked.add(f);
    }
  }

  let speed = DEFAULT_TRAVEL_SPEED_M_PER_MIN;
  if (speedR.exists && speedR.value !== undefined) {
    if (typeof speedR.value !== 'number' || !Number.isFinite(speedR.value) || speedR.value <= 0 || speedR.value > 10000) {
      return deepFreeze({ ok: false, reason: 'INVALID_SPEED' });
    }
    speed = speedR.value;
  }

  if (fromR.value === toR.value) {
    return deepFreeze({
      ok: true,
      reachable: true,
      path: [fromR.value],
      totalDistanceM: 0,
      travelMinutes: 0,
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
  dist[fromR.value] = 0;

  while (true) {
    let best = null;
    let bestD = Infinity;
    for (const id of Object.keys(MAP_NODES)) {
      if (!visited.has(id) && dist[id] < bestD) {
        best = id;
        bestD = dist[id];
      }
    }
    if (best === null || best === toR.value) break;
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

  if (!Number.isFinite(dist[toR.value])) {
    return deepFreeze({
      ok: false,
      reachable: false,
      reason: 'ROUTE_LOCKED_OR_UNREACHABLE',
      from: fromR.value,
      to: toR.value,
    });
  }

  const path = [];
  let cur = toR.value;
  while (cur !== null) {
    path.unshift(cur);
    cur = prev[cur];
  }

  const travelMinutes = Math.round((dist[toR.value] / speed) * 100) / 100;
  return deepFreeze({
    ok: true,
    reachable: true,
    path,
    totalDistanceM: dist[toR.value],
    travelMinutes,
  });
}
