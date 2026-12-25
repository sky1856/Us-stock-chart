'use strict';
/**
 * world_map_routes_v1 — 월드맵 노드/경로 탐색·이동 순수 로직.
 * 고정 그래프에서 결정론 Dijkstra(동점 시 경로 사전순)로 경로를 계산한다.
 * 보급품/골드 원장은 소유하지 않는다: 필요량은 파생 추정치로만 반환하고
 * 차감하지 않는다(입력에 원장 키가 있으면 거부).
 * 이동 모드(v1.1.0): mode 'foot'(기본, 거리1=2틱) / 'mounted'(기마, 속도 x2,
 * 거리1=1틱). 속도는 travelTicks에만 반영하고 비용/위험/보급 추정치는 불변.
 * 미리보기/실행 분리: findRoute·previewRoute는 preview:true·executed:false로
 * state를 바꾸지 않고, moveTo·executeRoute만 executed:true로 state를 전진시킨다.
 * executeRoute는 경로를 내부 재계산하며 expectedPath(미리보기 경로)를 주면
 * 재계산 경로와 다를 때 'route-preview-stale'로 무변경 거부한다.
 * fail-closed·입력 무변형·반환 동결. 손상 state면 state:null.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WorldMapRoutesV1 = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MODULE_ID = 'world_map_routes_v1';
  const VERSION = '1.1.0';
  const BLOCK_META = Object.freeze({
    id: MODULE_ID, version: VERSION, kind: 'pure-logic', deterministic: true,
    failClosed: true, dependencies: Object.freeze([]), ownsSupplyLedger: false,
    modes: Object.freeze(['foot', 'mounted']), mountedSpeedMultiplier: 2,
    previewExecutionSeparated: true,
  });
  const NODES = Object.freeze([
    node('hometown', '고향 마을', 'town'), node('ash_village', '잿빛 마을', 'town'),
    node('ember_forest', '잔불 숲', 'wild'), node('salt_mine', '소금 광산', 'dungeon'),
    node('drowned_chapel', '침수 예배당', 'dungeon'), node('pilgrim_shrine', '순례자 사당', 'shrine'),
    node('fortress_gate', '요새 관문', 'fortress'), node('abyss_mouth', '심연 입구', 'dungeon'),
    node('frost_pass', '서리 고개', 'wild'), node('harbor_ruins', '항구 폐허', 'wild'),
  ]);
  function node(id, labelKo, kind) { return Object.freeze({ id, labelKo, kind }); }
  const NODE_BY_ID = new Map(NODES.map((n) => [n.id, n]));
  // 무방향 간선: distance(칸), terrain, danger(0..10). 비용 = distance*terrainBp/100 + danger*10
  const TERRAIN_BP = Object.freeze({ road: 100, plain: 120, forest: 150, mountain: 200, swamp: 180, snow: 170 });
  const EDGES = Object.freeze([
    edge('hometown', 'ash_village', 3, 'road', 1),
    edge('hometown', 'ember_forest', 4, 'forest', 3),
    edge('ash_village', 'salt_mine', 5, 'plain', 4),
    edge('ash_village', 'pilgrim_shrine', 4, 'road', 2),
    edge('ember_forest', 'drowned_chapel', 6, 'swamp', 6),
    edge('ember_forest', 'pilgrim_shrine', 5, 'forest', 4),
    edge('salt_mine', 'fortress_gate', 6, 'mountain', 5),
    edge('pilgrim_shrine', 'fortress_gate', 7, 'road', 3),
    edge('drowned_chapel', 'harbor_ruins', 5, 'swamp', 5),
    edge('harbor_ruins', 'fortress_gate', 8, 'plain', 4),
    edge('fortress_gate', 'frost_pass', 6, 'snow', 7),
    edge('fortress_gate', 'abyss_mouth', 9, 'mountain', 9),
    edge('frost_pass', 'abyss_mouth', 7, 'snow', 8),
  ]);
  function edge(a, b, distance, terrain, danger) {
    return Object.freeze({ a, b, distance, terrain, danger, cost: Math.floor((distance * TERRAIN_BP[terrain]) / 100) + danger * 10 });
  }
  const ADJ = new Map(NODES.map((n) => [n.id, []]));
  for (const e of EDGES) {
    ADJ.get(e.a).push({ to: e.b, edge: e });
    ADJ.get(e.b).push({ to: e.a, edge: e });
  }
  for (const list of ADJ.values()) list.sort((x, y) => (x.to < y.to ? -1 : 1));
  const LEDGER_KEYS = Object.freeze(['resources', 'gold', 'supplies', 'food', 'inventory']);
  // 속도 배율: foot x1(거리1=2틱), mounted x2(거리1=1틱)
  const MODES = Object.freeze(['foot', 'mounted']);
  const SPEED_MULTIPLIER = Object.freeze({ foot: 1, mounted: 2 });
  const ticksFor = (distance, mode) => (distance * 2) / SPEED_MULTIPLIER[mode];
  const parseMode = (input) => {
    const mode = Object.hasOwn(input, 'mode') ? input.mode : 'foot';
    return MODES.includes(mode) ? mode : null;
  };

  const isInt = (v) => typeof v === 'number' && Number.isSafeInteger(v);
  function deepFreeze(v) {
    if (v && typeof v === 'object' && !Object.isFrozen(v)) {
      for (const k of Object.keys(v)) deepFreeze(v[k]);
      Object.freeze(v);
    }
    return v;
  }
  function isPlain(v) {
    try {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
      const p = Object.getPrototypeOf(v);
      if (p !== Object.prototype && p !== null) return false;
      for (const k of Object.keys(v)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') return false;
        const d = Object.getOwnPropertyDescriptor(v, k);
        if (!d || !('value' in d)) return false;
      }
      return true;
    } catch { return false; }
  }
  const exactKeys = (v, keys) => isPlain(v) && Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
  const subsetKeys = (v, keys) => isPlain(v) && Object.keys(v).every((k) => keys.includes(k));
  const hasLedgerKey = (v) => isPlain(v) && Object.keys(v).some((k) => LEDGER_KEYS.includes(k));
  function fail(state, reason, info) { return deepFreeze({ ok: false, reason, state, ...(info ? { info } : {}) }); }
  function succeed(state, info) { return deepFreeze({ ok: true, reason: null, state, ...(info ? { info } : {}) }); }
  // 문자열 배열(중복/미지/getter/구멍 거부) -> Set 또는 null
  function nodeIdSet(v, knownOnly) {
    try {
      if (!Array.isArray(v) || v.length > NODES.length) return null;
      if (Object.getPrototypeOf(v) !== Array.prototype) return null;
      if (Object.keys(v).length !== v.length) return null;
      const out = new Set();
      for (let i = 0; i < v.length; i += 1) {
        const d = Object.getOwnPropertyDescriptor(v, String(i));
        if (!d || !('value' in d) || typeof d.value !== 'string') return null;
        if (knownOnly && !NODE_BY_ID.has(d.value)) return null;
        if (out.has(d.value)) return null;
        out.add(d.value);
      }
      return out;
    } catch { return null; }
  }
  function terrainSet(v) {
    try {
      if (!Array.isArray(v) || v.length > Object.keys(TERRAIN_BP).length) return null;
      if (Object.keys(v).length !== v.length) return null;
      const out = new Set();
      for (let i = 0; i < v.length; i += 1) {
        const d = Object.getOwnPropertyDescriptor(v, String(i));
        if (!d || !('value' in d) || !Object.hasOwn(TERRAIN_BP, d.value) || out.has(d.value)) return null;
        out.add(d.value);
      }
      return out;
    } catch { return null; }
  }

  const STATE_KEYS = ['schema', 'version', 'currentNodeId', 'visitedNodeIds', 'moveCount'];
  function isValidState(s) {
    try {
      if (!exactKeys(s, STATE_KEYS) || s.schema !== MODULE_ID || s.version !== VERSION) return false;
      if (!NODE_BY_ID.has(s.currentNodeId)) return false;
      if (!Array.isArray(s.visitedNodeIds) || s.visitedNodeIds.length < 1 || s.visitedNodeIds.length > NODES.length) return false;
      let prev = '';
      for (const id of s.visitedNodeIds) {
        if (!NODE_BY_ID.has(id) || id <= prev) return false; // 정렬+중복금지
        prev = id;
      }
      if (!s.visitedNodeIds.includes(s.currentNodeId)) return false;
      if (!isInt(s.moveCount) || s.moveCount < 0 || s.moveCount > 1000000) return false;
      // 방문지 수-1 <= 이동 횟수 (한 번 이동으로 새 방문지는 최대 1곳)
      if (s.moveCount < s.visitedNodeIds.length - 1) return false;
      return true;
    } catch { return false; }
  }
  const guard = (s) => (isValidState(s) ? s : null);
  function clone(s) {
    return {
      schema: MODULE_ID, version: VERSION, currentNodeId: s.currentNodeId,
      visitedNodeIds: s.visitedNodeIds.slice(), moveCount: s.moveCount,
    };
  }
  const make = (s) => deepFreeze(clone(s));

  function createState(input = {}) {
    if (hasLedgerKey(input)) return fail(null, 'supply-ledger-forbidden');
    if (!subsetKeys(input, ['startNodeId'])) return fail(null, 'invalid-input');
    const start = Object.hasOwn(input, 'startNodeId') ? input.startNodeId : 'hometown';
    if (!NODE_BY_ID.has(start)) return fail(null, 'unknown-node');
    return succeed(make({ currentNodeId: start, visitedNodeIds: [start], moveCount: 0 }));
  }
  function listNodes() { return deepFreeze(NODES.map((n) => ({ ...n }))); }
  function listEdges() { return deepFreeze(EDGES.map((e) => ({ ...e }))); }
  function neighbors(nodeId, mode = 'foot') {
    if (!NODE_BY_ID.has(nodeId) || !MODES.includes(mode)) return null;
    return deepFreeze(ADJ.get(nodeId).map(({ to, edge: e }) => ({
      to, distance: e.distance, terrain: e.terrain, danger: e.danger, cost: e.cost,
      mode, travelTicks: ticksFor(e.distance, mode),
    })));
  }

  // 경로 탐색(순수). unlockedNodeIds 생략 = 전 노드 해금. 출발/목적은 해금 여부와
  // 무관하게 허용하되 중간 노드는 해금된 것만 통과한다.
  function findRoute(input) {
    if (hasLedgerKey(input)) return deepFreeze({ ok: false, reason: 'supply-ledger-forbidden' });
    if (!subsetKeys(input, ['from', 'to', 'unlockedNodeIds', 'maxDanger', 'avoidTerrains', 'mode'])) {
      return deepFreeze({ ok: false, reason: 'invalid-input' });
    }
    if (!NODE_BY_ID.has(input.from) || !NODE_BY_ID.has(input.to)) {
      return deepFreeze({ ok: false, reason: 'unknown-node' });
    }
    const unlocked = Object.hasOwn(input, 'unlockedNodeIds')
      ? nodeIdSet(input.unlockedNodeIds, true) : new Set(NODES.map((n) => n.id));
    if (!unlocked) return deepFreeze({ ok: false, reason: 'invalid-unlocked' });
    const maxDanger = Object.hasOwn(input, 'maxDanger') ? input.maxDanger : 10;
    if (!isInt(maxDanger) || maxDanger < 0 || maxDanger > 10) return deepFreeze({ ok: false, reason: 'invalid-max-danger' });
    const avoid = Object.hasOwn(input, 'avoidTerrains') ? terrainSet(input.avoidTerrains) : new Set();
    if (!avoid) return deepFreeze({ ok: false, reason: 'invalid-avoid-terrains' });
    const mode = parseMode(input);
    if (!mode) return deepFreeze({ ok: false, reason: 'invalid-mode' });
    if (input.from === input.to) {
      return deepFreeze({
        ok: true, reason: null, preview: true, executed: false, mode,
        speedMultiplier: SPEED_MULTIPLIER[mode],
        path: [input.from], legs: [], totalCost: 0,
        totalDistance: 0, totalDanger: 0, maxLegDanger: 0, travelTicks: 0, suppliesEstimate: 0,
      });
    }
    // Dijkstra + 동점 시 경로 문자열 사전순(결정론)
    const best = new Map([[input.from, { cost: 0, path: [input.from] }]]);
    const settled = new Set();
    for (;;) {
      let cur = null; let curBest = null;
      for (const [id, v] of best) {
        if (settled.has(id)) continue;
        if (!curBest || v.cost < curBest.cost
          || (v.cost === curBest.cost && v.path.join('>') < curBest.path.join('>'))) {
          cur = id; curBest = v;
        }
      }
      if (cur === null) break;
      settled.add(cur);
      if (cur === input.to) break;
      for (const { to, edge: e } of ADJ.get(cur)) {
        if (e.danger > maxDanger || avoid.has(e.terrain)) continue;
        if (to !== input.to && !unlocked.has(to)) continue;
        const cost = curBest.cost + e.cost;
        const path = [...curBest.path, to];
        const prev = best.get(to);
        if (!prev || cost < prev.cost || (cost === prev.cost && path.join('>') < prev.path.join('>'))) {
          best.set(to, { cost, path });
        }
      }
    }
    const found = best.get(input.to);
    if (!found) return deepFreeze({ ok: false, reason: 'no-route' });
    const legs = [];
    let totalDistance = 0; let totalDanger = 0; let maxLegDanger = 0;
    for (let i = 0; i + 1 < found.path.length; i += 1) {
      const step = ADJ.get(found.path[i]).find((x) => x.to === found.path[i + 1]);
      legs.push({
        from: found.path[i], to: found.path[i + 1], distance: step.edge.distance,
        terrain: step.edge.terrain, danger: step.edge.danger, cost: step.edge.cost,
        travelTicks: ticksFor(step.edge.distance, mode),
      });
      totalDistance += step.edge.distance;
      totalDanger += step.edge.danger;
      maxLegDanger = Math.max(maxLegDanger, step.edge.danger);
    }
    return deepFreeze({
      ok: true, reason: null, preview: true, executed: false, mode,
      speedMultiplier: SPEED_MULTIPLIER[mode],
      path: found.path, legs, totalCost: found.cost,
      totalDistance, totalDanger, maxLegDanger,
      travelTicks: ticksFor(totalDistance, mode), // foot 거리1=2틱, mounted x2 속도=1틱
      suppliesEstimate: Math.ceil(totalDistance / 3), // 추정치일 뿐 차감 아님
    });
  }

  // 미리보기: 현재 위치 기준 경로만 계산하고 state는 동일 참조로 무변경 반환.
  // 실행 가능성과 어긋나지 않도록 목적지 잠금도 미리보기에서 거부한다.
  function previewRoute(state, input) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (hasLedgerKey(input)) return fail(state, 'supply-ledger-forbidden');
    if (!subsetKeys(input, ['to', 'unlockedNodeIds', 'maxDanger', 'avoidTerrains', 'mode'])
      || !Object.hasOwn(input, 'to')) return fail(state, 'invalid-input');
    if (!NODE_BY_ID.has(input.to)) return fail(state, 'unknown-node');
    if (Object.hasOwn(input, 'unlockedNodeIds')) {
      const unlocked = nodeIdSet(input.unlockedNodeIds, true);
      if (!unlocked) return fail(state, 'invalid-unlocked');
      if (input.to !== state.currentNodeId && !unlocked.has(input.to)) return fail(state, 'node-locked', { to: input.to });
    }
    const route = findRoute({ from: state.currentNodeId, ...input });
    if (!route.ok) return fail(state, route.reason);
    return succeed(state, { ...route, from: state.currentNodeId, to: input.to });
  }
  // 실행: 경로를 내부 재계산해 원자적으로 전 구간 이동. 미리보기 결과를
  // 그대로 신뢰하지 않으며, expectedPath가 재계산과 다르면 무변경 거부.
  function executeRoute(state, input) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (hasLedgerKey(input)) return fail(state, 'supply-ledger-forbidden');
    if (!subsetKeys(input, ['to', 'unlockedNodeIds', 'maxDanger', 'avoidTerrains', 'mode', 'expectedPath'])
      || !Object.hasOwn(input, 'to')) return fail(state, 'invalid-input');
    if (!NODE_BY_ID.has(input.to)) return fail(state, 'unknown-node');
    if (input.to === state.currentNodeId) return fail(state, 'already-there');
    const { expectedPath, ...routeInput } = input;
    const preview = previewRoute(state, routeInput);
    if (!preview.ok) return preview;
    const route = preview.info;
    if (Object.hasOwn(input, 'expectedPath')) {
      const expected = nodeIdSet(expectedPath, true);
      if (!expected || expectedPath.length !== route.path.length
        || expectedPath.some((id, i) => id !== route.path[i])) {
        return fail(state, 'route-preview-stale', { path: route.path.slice() });
      }
    }
    if (state.moveCount + route.legs.length > 1000000) return fail(state, 'move-count-overflow');
    const next = clone(state);
    const newlyVisited = [];
    for (const id of route.path.slice(1)) {
      if (!next.visitedNodeIds.includes(id)) { next.visitedNodeIds.push(id); newlyVisited.push(id); }
    }
    next.visitedNodeIds.sort();
    next.currentNodeId = input.to;
    next.moveCount += route.legs.length;
    return succeed(make(next), {
      preview: false, executed: true, mode: route.mode, speedMultiplier: route.speedMultiplier,
      from: state.currentNodeId, to: input.to, path: route.path.slice(), legs: route.legs,
      totalCost: route.totalCost, totalDistance: route.totalDistance,
      totalDanger: route.totalDanger, maxLegDanger: route.maxLegDanger,
      travelTicks: route.travelTicks, suppliesEstimate: route.suppliesEstimate,
      newlyVisited,
    });
  }

  // 인접 노드로만 1칸 이동(실행). 장거리 이동은 executeRoute 또는 한 칸씩.
  function moveTo(state, input) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (hasLedgerKey(input)) return fail(state, 'supply-ledger-forbidden');
    if (!subsetKeys(input, ['to', 'unlockedNodeIds', 'mode']) || !Object.hasOwn(input, 'to')) return fail(state, 'invalid-input');
    const mode = parseMode(input);
    if (!mode) return fail(state, 'invalid-mode');
    if (!NODE_BY_ID.has(input.to)) return fail(state, 'unknown-node');
    if (input.to === state.currentNodeId) return fail(state, 'already-there');
    const unlocked = Object.hasOwn(input, 'unlockedNodeIds')
      ? nodeIdSet(input.unlockedNodeIds, true) : new Set(NODES.map((n) => n.id));
    if (!unlocked) return fail(state, 'invalid-unlocked');
    if (!unlocked.has(input.to)) return fail(state, 'node-locked', { to: input.to });
    const step = ADJ.get(state.currentNodeId).find((x) => x.to === input.to);
    if (!step) return fail(state, 'not-adjacent', { from: state.currentNodeId, to: input.to });
    if (state.moveCount >= 1000000) return fail(state, 'move-count-overflow');
    const next = clone(state);
    const firstVisit = !next.visitedNodeIds.includes(input.to);
    next.currentNodeId = input.to;
    if (firstVisit) { next.visitedNodeIds.push(input.to); next.visitedNodeIds.sort(); }
    next.moveCount += 1;
    return succeed(make(next), {
      preview: false, executed: true, mode, speedMultiplier: SPEED_MULTIPLIER[mode],
      from: state.currentNodeId, to: input.to, firstVisit,
      distance: step.edge.distance, terrain: step.edge.terrain,
      danger: step.edge.danger, cost: step.edge.cost, travelTicks: ticksFor(step.edge.distance, mode),
    });
  }
  function getSummary(state) {
    if (!guard(state)) return deepFreeze({ ok: false, reason: 'invalid-state' });
    return deepFreeze({
      ok: true, currentNodeId: state.currentNodeId,
      visitedCount: state.visitedNodeIds.length, totalNodes: NODES.length,
      explorationBasisPoints: Math.floor((state.visitedNodeIds.length * 10000) / NODES.length),
      moveCount: state.moveCount,
      neighborIds: ADJ.get(state.currentNodeId).map((x) => x.to),
    });
  }
  function snapshotState(state) {
    if (!guard(state)) return deepFreeze({ ok: false, reason: 'invalid-state', snapshot: null });
    return deepFreeze({ ok: true, reason: null, snapshot: { kind: 'snapshot', ...clone(state) } });
  }
  function restoreState(snapshot) {
    try {
      if (!exactKeys(snapshot, ['kind', ...STATE_KEYS]) || snapshot.kind !== 'snapshot') return fail(null, 'invalid-snapshot');
      const candidate = {
        schema: snapshot.schema, version: snapshot.version, currentNodeId: snapshot.currentNodeId,
        visitedNodeIds: snapshot.visitedNodeIds, moveCount: snapshot.moveCount,
      };
      if (!isValidState(candidate)) return fail(null, 'invalid-snapshot');
      return succeed(make(candidate));
    } catch { return fail(null, 'invalid-snapshot'); }
  }

  return Object.freeze({
    MODULE_ID, VERSION, BLOCK_META, NODES, EDGES, TERRAIN_BP,
    MODES, SPEED_MULTIPLIER, createState, listNodes, listEdges, neighbors,
    findRoute, previewRoute, executeRoute, moveTo,
    getSummary, snapshotState, restoreState,
  });
});
