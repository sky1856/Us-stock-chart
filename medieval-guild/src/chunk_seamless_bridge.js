// chunk_seamless_bridge.js — EE1 심리스 청크 스트리밍 규격 (순수 모듈)
//
// 마을 <-> 야외 사냥 필드 <-> 다음 성 블록을 로딩 화면 없이 잇는 판정 모듈.
// 실제 씬 로드/언로드, 렌더, 이동 물리는 호출자 몫이다. 이 모듈은 입력만으로
// "지금 활성 청크 1개 + 인접 preload 최대 2개(총 최대 3개)"와
// "지나온 뒤쪽 청크 언로드", "성문/다리 connectorGate 통과 전이"를 결정한다.
//
// 규칙:
// - 순수 ES module. 외부 환경/난수/시계 접근 없음. 입력 무변경, 반환은 새 객체.
// - 결정론: 같은 입력이면 항상 같은 출력 (동점 해소까지 명시적 정렬).
// - 오염 입력은 예외 없이 fail-closed: ok:false + 원본 상태 복제본 반환,
//   load/unload 지시 없음 (호출자가 전부 언로드하는 사고 방지).
// - 멱등/재전송 안전: 전이 ID가 결정적이고, 적용된 전이 ID 재전송은 duplicate no-op.
// - 소수 은화(state.silver)는 값 그대로 보존만 한다. 이 모듈은 은화를 더하거나
//   반올림하지 않는다.

export const CHUNK_KINDS = Object.freeze(['village', 'field', 'castle']);
export const GATE_KINDS = Object.freeze(['gate', 'bridge']);
export const MAX_ACTIVE_CHUNKS = 3; // active 1 + preload 최대 2
export const STATE_VERSION = 1;

export const INTEGRATION_PROPOSAL = Object.freeze([
  '호출자는 이동 프레임마다 planChunkStreaming(world, state, player) 를 호출하고, loadChunks/unloadChunks 만 실제 씬에 반영한다.',
  'transition.seamless === true 일 때만 로딩 화면 없이 전이한다. false(사전 preload 없이 게이트 도달)면 호출자가 로딩 처리를 결정한다.',
  'blocked === gate_required 이면 벽/성문 밖 우회로 간주해 이동을 되돌리거나 막는다. 활성 청크는 바뀌지 않는다.',
  'act/zoneId 는 항상 activeChunk 기준으로 동기화되므로 호출자는 반환 state 의 값을 그대로 HUD/퀘스트에 쓴다.',
]);

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const DECIMAL_RE = /^(0|[1-9]\d*)(\.\d+)?$/;

function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}
function clone(v, seen) {
  if (v === null || typeof v !== 'object') return v;
  const memo = seen || new WeakMap();
  if (memo.has(v)) return memo.get(v);
  const out = Array.isArray(v) ? [] : {};
  memo.set(v, out);
  for (const k of Object.keys(v)) out[k] = clone(v[k], memo);
  return out;
}
function validId(v) {
  return typeof v === 'string' && ID_RE.test(v);
}
function validBounds(b) {
  return isPlainObject(b)
    && isFiniteNumber(b.minX) && isFiniteNumber(b.maxX)
    && isFiniteNumber(b.minZ) && isFiniteNumber(b.maxZ)
    && b.minX < b.maxX && b.minZ < b.maxZ;
}
function boundsIntersect(a, b) {
  return a.minX <= b.maxX && b.minX <= a.maxX && a.minZ <= b.maxZ && b.minZ <= a.maxZ;
}
function contains(b, x, z) {
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
}
function center(b) {
  return { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 };
}
function distanceToBounds(b, x, z) {
  const dx = x < b.minX ? b.minX - x : (x > b.maxX ? x - b.maxX : 0);
  const dz = z < b.minZ ? b.minZ - z : (z > b.maxZ ? z - b.maxZ : 0);
  return Math.sqrt(dx * dx + dz * dz);
}
function area(b) {
  return (b.maxX - b.minX) * (b.maxZ - b.minZ);
}

// 은화: 십진 문자열 또는 유한한 0 이상 숫자만 허용. 값은 문자열 그대로 보존.
function normalizeSilver(v) {
  if (v === undefined) return { ok: true, value: undefined };
  if (typeof v === 'string' && DECIMAL_RE.test(v)) return { ok: true, value: v };
  if (isFiniteNumber(v) && v >= 0) return { ok: true, value: String(v) };
  return { ok: false, value: undefined };
}

// ---------------------------------------------------------------------------
// 월드 검증/정규화
// spec: {
//   chunks: [{ id, kind:'village'|'field'|'castle', act:int>=1, zoneId,
//              bounds:{minX,maxX,minZ,maxZ}, neighbors:[chunkId...] }],
//   gates:  [{ id, kind:'gate'|'bridge', fromChunkId, toChunkId,
//              bounds, bidirectional?:boolean(기본 true) }]
// }
// chunks 배열 순서가 루트 순서(마을 -> 필드 -> 성)이며 동점 해소에 쓴다.
// ---------------------------------------------------------------------------
export function validateChunkWorld(spec) {
  const errors = [];
  if (!isPlainObject(spec)) return { ok: false, errors: ['world_not_object'], world: null };
  if (!Array.isArray(spec.chunks) || spec.chunks.length === 0) {
    return { ok: false, errors: ['chunks_missing'], world: null };
  }
  if (spec.gates !== undefined && !Array.isArray(spec.gates)) {
    return { ok: false, errors: ['gates_not_array'], world: null };
  }

  const chunks = [];
  const byId = new Map();
  spec.chunks.forEach((c, i) => {
    if (!isPlainObject(c)) { errors.push(`chunk_${i}_not_object`); return; }
    if (!validId(c.id)) { errors.push(`chunk_${i}_bad_id`); return; }
    if (byId.has(c.id)) { errors.push(`chunk_duplicate:${c.id}`); return; }
    if (!CHUNK_KINDS.includes(c.kind)) errors.push(`chunk_bad_kind:${c.id}`);
    if (!Number.isInteger(c.act) || c.act < 1) errors.push(`chunk_bad_act:${c.id}`);
    if (!validId(c.zoneId)) errors.push(`chunk_bad_zone:${c.id}`);
    if (!validBounds(c.bounds)) errors.push(`chunk_bad_bounds:${c.id}`);
    if (!Array.isArray(c.neighbors)) errors.push(`chunk_bad_neighbors:${c.id}`);
    const chunk = {
      id: c.id, kind: c.kind, act: c.act, zoneId: c.zoneId,
      bounds: validBounds(c.bounds)
        ? { minX: c.bounds.minX, maxX: c.bounds.maxX, minZ: c.bounds.minZ, maxZ: c.bounds.maxZ }
        : null,
      neighbors: Array.isArray(c.neighbors) ? c.neighbors.slice() : [],
      routeIndex: i,
    };
    chunks.push(chunk);
    byId.set(c.id, chunk);
  });
  if (errors.length) return { ok: false, errors, world: null };

  // 이웃 관계: 존재, 자기참조 금지, 중복 금지, 대칭 필수.
  for (const c of chunks) {
    const seen = new Set();
    for (const n of c.neighbors) {
      if (!validId(n) || !byId.has(n)) errors.push(`neighbor_unknown:${c.id}->${String(n)}`);
      else if (n === c.id) errors.push(`neighbor_self:${c.id}`);
      else if (seen.has(n)) errors.push(`neighbor_duplicate:${c.id}->${n}`);
      else if (!byId.get(n).neighbors.includes(c.id)) errors.push(`neighbor_asymmetric:${c.id}->${n}`);
      seen.add(n);
    }
  }
  // 고립 청크 금지 (단일 청크 월드는 예외).
  if (chunks.length > 1) {
    for (const c of chunks) if (c.neighbors.length === 0) errors.push(`chunk_isolated:${c.id}`);
  }
  if (errors.length) return { ok: false, errors, world: null };

  const gates = [];
  const gateIds = new Set();
  (spec.gates || []).forEach((g, i) => {
    if (!isPlainObject(g)) { errors.push(`gate_${i}_not_object`); return; }
    if (!validId(g.id)) { errors.push(`gate_${i}_bad_id`); return; }
    if (gateIds.has(g.id)) { errors.push(`gate_duplicate:${g.id}`); return; }
    gateIds.add(g.id);
    if (!GATE_KINDS.includes(g.kind)) errors.push(`gate_bad_kind:${g.id}`);
    const from = byId.get(g.fromChunkId);
    const to = byId.get(g.toChunkId);
    if (!from || !to || g.fromChunkId === g.toChunkId) {
      errors.push(`gate_bad_endpoints:${g.id}`); return;
    }
    if (!from.neighbors.includes(to.id)) errors.push(`gate_not_neighbors:${g.id}`);
    if (!validBounds(g.bounds)) { errors.push(`gate_bad_bounds:${g.id}`); return; }
    // 게이트 영역은 양쪽 청크 모두와 닿아야 통과 판정이 가능하다.
    if (!boundsIntersect(g.bounds, from.bounds) || !boundsIntersect(g.bounds, to.bounds)) {
      errors.push(`gate_detached:${g.id}`);
    }
    if (g.bidirectional !== undefined && typeof g.bidirectional !== 'boolean') {
      errors.push(`gate_bad_bidirectional:${g.id}`);
    }
    gates.push({
      id: g.id, kind: g.kind, fromChunkId: g.fromChunkId, toChunkId: g.toChunkId,
      bounds: { minX: g.bounds.minX, maxX: g.bounds.maxX, minZ: g.bounds.minZ, maxZ: g.bounds.maxZ },
      bidirectional: g.bidirectional !== false,
    });
  });
  if (errors.length) return { ok: false, errors, world: null };

  return { ok: true, errors: [], world: { chunks, gates } };
}

export function createChunkWorld(spec) {
  return validateChunkWorld(spec);
}

// 정규화된 월드인지 가볍게 확인하고, 아니면 spec 으로 보고 검증한다.
function resolveWorld(worldOrSpec) {
  if (isPlainObject(worldOrSpec) && Array.isArray(worldOrSpec.chunks)
      && worldOrSpec.chunks.every((c) => isPlainObject(c) && Number.isInteger(c.routeIndex))) {
    // 이미 정규화된 형태라도 재검증해 오염된 routeIndex/관계에 속지 않는다.
    return validateChunkWorld(worldOrSpec);
  }
  return validateChunkWorld(worldOrSpec);
}

function chunkMap(world) {
  const m = new Map();
  for (const c of world.chunks) m.set(c.id, c);
  return m;
}

function validPlayer(player) {
  return isPlainObject(player) && isFiniteNumber(player.x) && isFiniteNumber(player.z);
}

// 상태 검증. 오염이면 null. act/zone 불일치는 여기서 막지 않고 동기화로 고친다.
function validateState(state, byId) {
  if (state === null || state === undefined) return { fresh: true };
  if (!isPlainObject(state)) return null;
  if (state.version !== undefined && state.version !== STATE_VERSION) return null;
  if (!validId(state.activeChunkId) || !byId.has(state.activeChunkId)) return null;
  if (!Array.isArray(state.loadedChunkIds)) return null;
  if (state.loadedChunkIds.length > MAX_ACTIVE_CHUNKS) return null;
  const seen = new Set();
  for (const id of state.loadedChunkIds) {
    if (!validId(id) || !byId.has(id) || seen.has(id)) return null;
    seen.add(id);
  }
  if (state.loadedChunkIds.length > 0 && !seen.has(state.activeChunkId)) return null;
  if (state.transitionSeq !== undefined
      && (!Number.isInteger(state.transitionSeq) || state.transitionSeq < 0)) return null;
  if (state.appliedTransitionIds !== undefined) {
    if (!Array.isArray(state.appliedTransitionIds)) return null;
    for (const id of state.appliedTransitionIds) if (typeof id !== 'string' || !id) return null;
  }
  if (state.lastGateId !== undefined && state.lastGateId !== null && !validId(state.lastGateId)) return null;
  if (state.playerPos !== undefined && state.playerPos !== null && !validPlayer(state.playerPos)) return null;
  const silver = normalizeSilver(state.silver);
  if (!silver.ok) return null;
  return {
    fresh: false,
    activeChunkId: state.activeChunkId,
    loadedChunkIds: state.loadedChunkIds.slice(),
    transitionSeq: state.transitionSeq || 0,
    appliedTransitionIds: (state.appliedTransitionIds || []).slice(),
    lastGateId: state.lastGateId || null,
    playerPos: state.playerPos ? { x: state.playerPos.x, z: state.playerPos.z } : null,
    silver: silver.value,
  };
}

function makeState(active, loadedIds, prev, extra) {
  const state = {
    version: STATE_VERSION,
    activeChunkId: active.id,
    loadedChunkIds: loadedIds.slice(),
    act: active.act,
    zoneId: active.zoneId,
    kind: active.kind,
    transitionSeq: prev ? prev.transitionSeq : 0,
    appliedTransitionIds: prev ? prev.appliedTransitionIds.slice() : [],
    lastGateId: prev ? prev.lastGateId : null,
  };
  if (prev && prev.playerPos) state.playerPos = { x: prev.playerPos.x, z: prev.playerPos.z };
  if (prev && prev.silver !== undefined) state.silver = prev.silver;
  if (extra && extra.silver !== undefined && state.silver === undefined) state.silver = extra.silver;
  return state;
}

function fail(reason, state) {
  return {
    ok: false, reason, state: state === undefined ? null : clone(state),
    activeChunkId: null, preloadChunkIds: [], loadChunkIds: [], unloadChunkIds: [],
    keepChunkIds: [], transition: null, blocked: null,
    seamless: false, loadingScreen: false, duplicate: false,
  };
}

// preload 후보 정렬: 진행 방향 정렬도 -> 경계 거리 -> 루트 순서 -> id.
function rankPreload(active, player, heading, byId) {
  const ac = center(active.bounds);
  return active.neighbors
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((c) => {
      const cc = center(c.bounds);
      let align = 0;
      if (heading) {
        const vx = cc.x - ac.x; const vz = cc.z - ac.z;
        const len = Math.sqrt(vx * vx + vz * vz) || 1;
        align = (vx * heading.dx + vz * heading.dz) / len;
      }
      return { chunk: c, align, dist: distanceToBounds(c.bounds, player.x, player.z) };
    })
    .sort((a, b) => (b.align - a.align) || (a.dist - b.dist)
      || (a.chunk.routeIndex - b.chunk.routeIndex)
      || (a.chunk.id < b.chunk.id ? -1 : 1))
    .map((r) => r.chunk);
}

function gatesBetween(world, aId, bId) {
  return world.gates.filter((g) =>
    (g.fromChunkId === aId && g.toChunkId === bId)
    || (g.fromChunkId === bId && g.toChunkId === aId));
}

// 게이트를 실제로 통과했는가: 게이트 영역 안 + 목적 청크 안 + 게이트 중심을
// 목적 방향으로 넘어섬. 중심선 위(dot=0)에서는 아직 전이하지 않는다(깜빡임 방지).
function segmentIntersectsBounds(a, b, bounds) {
  // Liang-Barsky: 빠른 이동으로 게이트 영역을 한 프레임에 건너뛰어도 통과로 본다.
  let t0 = 0; let t1 = 1;
  const dx = b.x - a.x; const dz = b.z - a.z;
  const edges = [[-dx, a.x - bounds.minX], [dx, bounds.maxX - a.x],
    [-dz, a.z - bounds.minZ], [dz, bounds.maxZ - a.z]];
  for (const [p, q] of edges) {
    if (p === 0) { if (q < 0) return false; }
    else {
      const r = q / p;
      if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
      else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
  }
  return true;
}
function gatePassed(gate, fromChunk, toChunk, player, prevPos) {
  if (!contains(toChunk.bounds, player.x, player.z)) return false;
  const inGate = contains(gate.bounds, player.x, player.z);
  const crossedGate = prevPos && contains(fromChunk.bounds, prevPos.x, prevPos.z)
    && segmentIntersectsBounds(prevPos, player, gate.bounds);
  if (!inGate && !crossedGate) return false;
  if (crossedGate && !inGate) return true; // 게이트를 건너 목적 청크에 착지

  const gc = center(gate.bounds);
  const fc = center(fromChunk.bounds);
  const tc = center(toChunk.bounds);
  const dot = (player.x - gc.x) * (tc.x - fc.x) + (player.z - gc.z) * (tc.z - fc.z);
  return dot > 0;
}

export function createInitialState(worldOrSpec, player, options) {
  const plan = planChunkStreaming(worldOrSpec, null, player, options);
  if (!plan.ok) return plan;
  return plan;
}

// 핵심 판정. state=null 이면 스폰(게이트 검사 없음).
// options: { heading:{dx,dz}, maxActiveChunks:1..3(초과 시 3으로 캡), silver }
export function planChunkStreaming(worldOrSpec, state, player, options) {
  const opts = options === undefined ? {} : options;
  if (!isPlainObject(opts)) return fail('options_not_object', state);

  const resolved = resolveWorld(worldOrSpec);
  if (!resolved.ok) return fail('world_invalid:' + resolved.errors.join(','), state);
  const world = resolved.world;
  const byId = chunkMap(world);

  if (!validPlayer(player)) return fail('player_invalid', state);

  let heading = null;
  if (opts.heading !== undefined && opts.heading !== null) {
    if (!isPlainObject(opts.heading) || !isFiniteNumber(opts.heading.dx) || !isFiniteNumber(opts.heading.dz)) {
      return fail('heading_invalid', state);
    }
    const len = Math.sqrt(opts.heading.dx ** 2 + opts.heading.dz ** 2);
    if (len > 0) heading = { dx: opts.heading.dx / len, dz: opts.heading.dz / len };
  }

  let cap = MAX_ACTIVE_CHUNKS;
  if (opts.maxActiveChunks !== undefined) {
    if (!Number.isInteger(opts.maxActiveChunks) || opts.maxActiveChunks < 1) {
      return fail('max_active_invalid', state);
    }
    cap = Math.min(opts.maxActiveChunks, MAX_ACTIVE_CHUNKS);
  }

  const prev = validateState(state, byId);
  if (!prev) return fail('state_invalid', state);

  let silverOpt;
  if (opts.silver !== undefined) {
    const s = normalizeSilver(opts.silver);
    if (!s.ok) return fail('silver_invalid', state);
    silverOpt = s.value;
  }
  if (!prev.fresh && silverOpt !== undefined && prev.silver !== undefined && silverOpt !== prev.silver) {
    // 은화는 이 모듈이 바꾸지 않는다. 다른 값이 오면 오염으로 보고 막는다.
    return fail('silver_mismatch', state);
  }

  const containing = world.chunks.filter((c) => contains(c.bounds, player.x, player.z));
  if (containing.length === 0) return fail('outside_world', state);

  const prevActive = prev.fresh ? null : byId.get(prev.activeChunkId);
  let active = null;
  let transition = null;
  let blocked = null;

  if (!prevActive) {
    // 스폰: 겹침이면 가장 작은 청크, 동점이면 루트 순서/id.
    active = containing.slice().sort((a, b) => (area(a.bounds) - area(b.bounds))
      || (a.routeIndex - b.routeIndex) || (a.id < b.id ? -1 : 1))[0];
  } else if (containing.some((c) => c.id === prevActive.id) && containing.length === 1) {
    active = prevActive;
  } else {
    // 다른 청크에 들어갔거나 겹침 구간이다. 후보는 prevActive 의 이웃만 허용한다.
    // 이웃이 아닌 청크로의 점프(텔레포트/벽 통과)는 fail-closed 로 막는다.
    const candidates = containing.filter((c) => c.id !== prevActive.id);
    const neighborCandidates = candidates.filter((c) => prevActive.neighbors.includes(c.id));
    if (candidates.length > 0 && neighborCandidates.length === 0
        && !containing.some((c) => c.id === prevActive.id)) {
      return fail('not_adjacent', state);
    }
    // 후보 정렬: 게이트 통과한 것 우선, 그다음 작은 면적/루트/id.
    let chosen = null;
    let chosenGate = null;
    let gateBlockedCandidate = null;
    const sorted = neighborCandidates.slice().sort((a, b) => (area(a.bounds) - area(b.bounds))
      || (a.routeIndex - b.routeIndex) || (a.id < b.id ? -1 : 1));
    for (const cand of sorted) {
      const gates = gatesBetween(world, prevActive.id, cand.id);
      if (gates.length === 0) { chosen = cand; chosenGate = null; break; } // 열린 경계
      const passed = gates.find((g) => {
        const forward = g.fromChunkId === prevActive.id;
        if (!forward && !g.bidirectional) return false;
        return gatePassed(g, prevActive, cand, player, prev.playerPos);
      });
      if (passed) { chosen = cand; chosenGate = passed; break; }
      if (!gateBlockedCandidate) gateBlockedCandidate = cand;
    }
    if (chosen) {
      active = chosen;
      const seq = prev.transitionSeq + 1;
      const wasPreloaded = prev.loadedChunkIds.includes(chosen.id);
      transition = {
        transitionId: `${seq}:${chosenGate ? chosenGate.id : 'open'}:${prevActive.id}->${chosen.id}`,
        seq,
        gateId: chosenGate ? chosenGate.id : null,
        gateKind: chosenGate ? chosenGate.kind : null,
        fromChunkId: prevActive.id,
        toChunkId: chosen.id,
        fromKind: prevActive.kind,
        toKind: chosen.kind,
        direction: chosen.routeIndex > prevActive.routeIndex ? 'forward'
          : (chosen.routeIndex < prevActive.routeIndex ? 'backward' : 'lateral'),
        actFrom: prevActive.act,
        actTo: chosen.act,
        actChanged: prevActive.act !== chosen.act,
        zoneFrom: prevActive.zoneId,
        zoneTo: chosen.zoneId,
        // 사전 preload 돼 있었을 때만 진짜 심리스. 아니면 정직하게 표시한다.
        seamless: wasPreloaded,
        loadingRequired: !wasPreloaded,
      };
    } else if (containing.some((c) => c.id === prevActive.id)) {
      active = prevActive; // 겹침/게이트 중심선: 아직 전이 없음
    } else {
      // 게이트 밖으로 이웃 청크에 들어감: 활성 유지, 전이 차단.
      active = prevActive;
      blocked = {
        reason: 'gate_required',
        fromChunkId: prevActive.id,
        attemptedChunkId: gateBlockedCandidate ? gateBlockedCandidate.id : null,
        gateIds: gateBlockedCandidate
          ? gatesBetween(world, prevActive.id, gateBlockedCandidate.id).map((g) => g.id)
          : [],
      };
    }
  }

  // desired = active + preload(캡 이내). 총량은 어떤 입력에서도 3을 넘지 않는다.
  const preload = rankPreload(active, player, heading, byId).slice(0, cap - 1);
  const desiredIds = [active.id, ...preload.map((c) => c.id)];
  const prevLoaded = prev.fresh ? [] : prev.loadedChunkIds;
  const loadChunkIds = desiredIds.filter((id) => !prevLoaded.includes(id));
  const keepChunkIds = desiredIds.filter((id) => prevLoaded.includes(id));
  const unload = prevLoaded.filter((id) => !desiredIds.includes(id)).map((id) => {
    const c = byId.get(id);
    let reason = 'out_of_range';
    if (heading) {
      const ac = center(active.bounds); const cc = center(c.bounds);
      if ((cc.x - ac.x) * heading.dx + (cc.z - ac.z) * heading.dz < 0) reason = 'behind';
    } else if (transition && transition.direction === 'forward' && c.routeIndex < active.routeIndex) {
      reason = 'behind';
    } else if (transition && transition.direction === 'backward' && c.routeIndex > active.routeIndex) {
      reason = 'behind';
    }
    return { chunkId: id, reason };
  });

  const nextPrev = prev.fresh ? null : prev;
  const newState = makeState(active, desiredIds, nextPrev, { silver: silverOpt });
  newState.playerPos = { x: player.x, z: player.z };
  if (transition) {
    newState.transitionSeq = transition.seq;
    newState.lastGateId = transition.gateId;
    if (!newState.appliedTransitionIds.includes(transition.transitionId)) {
      newState.appliedTransitionIds = [...newState.appliedTransitionIds, transition.transitionId].slice(-32);
    }
  }

  return {
    ok: true,
    reason: blocked ? 'gate_required' : (transition ? 'transition' : 'steady'),
    state: newState,
    activeChunkId: active.id,
    activeChunk: clone(active),
    preloadChunkIds: preload.map((c) => c.id),
    loadedChunkIds: desiredIds.slice(),
    loadChunkIds,
    unloadChunkIds: unload.map((u) => u.chunkId),
    unload,
    keepChunkIds,
    transition,
    blocked,
    seamless: transition ? transition.seamless : true,
    loadingScreen: transition ? transition.loadingRequired : false,
    duplicate: false,
    act: active.act,
    zoneId: active.zoneId,
  };
}

// 전이 재전송 적용: 이미 적용된 transitionId 면 duplicate no-op.
// planChunkStreaming 이 이미 전이를 반영한 state 를 주므로, 이 함수는
// 네트워크/저장 재전송으로 같은 전이가 다시 도착했을 때의 방어선이다.
export function applyGateTransition(worldOrSpec, state, transition) {
  const resolved = resolveWorld(worldOrSpec);
  if (!resolved.ok) return fail('world_invalid:' + resolved.errors.join(','), state);
  const byId = chunkMap(resolved.world);
  const prev = validateState(state, byId);
  if (!prev || prev.fresh) return fail('state_invalid', state);
  if (!isPlainObject(transition) || typeof transition.transitionId !== 'string' || !transition.transitionId
      || !validId(transition.fromChunkId) || !validId(transition.toChunkId)
      || !byId.has(transition.fromChunkId) || !byId.has(transition.toChunkId)
      || !Number.isInteger(transition.seq) || transition.seq < 1) {
    return fail('transition_invalid', state);
  }
  const pairGates = gatesBetween(resolved.world, transition.fromChunkId, transition.toChunkId);
  if (transition.gateId !== null && transition.gateId !== undefined
      && !pairGates.some((g) => g.id === transition.gateId)) {
    return fail('transition_gate_mismatch', state);
  }
  if ((transition.gateId === null || transition.gateId === undefined) && pairGates.length > 0) {
    return fail('transition_gate_required', state);
  }
  const expectedId = `${transition.seq}:${transition.gateId || 'open'}:${transition.fromChunkId}->${transition.toChunkId}`;
  if (transition.transitionId !== expectedId) return fail('transition_id_mismatch', state);
  if (prev.appliedTransitionIds.includes(transition.transitionId)) {
    const active = byId.get(prev.activeChunkId);
    return {
      ok: true, reason: 'duplicate', duplicate: true,
      state: makeState(active, prev.loadedChunkIds, prev),
      activeChunkId: active.id, preloadChunkIds: prev.loadedChunkIds.filter((id) => id !== active.id),
      loadChunkIds: [], unloadChunkIds: [], keepChunkIds: prev.loadedChunkIds.slice(),
      transition: null, blocked: null, seamless: true, loadingScreen: false,
      act: active.act, zoneId: active.zoneId,
    };
  }
  // 아직 적용 안 된 전이는 현재 활성 청크와 출발지가 일치할 때만 받는다.
  if (prev.activeChunkId !== transition.fromChunkId) return fail('transition_stale', state);
  if (!byId.get(transition.fromChunkId).neighbors.includes(transition.toChunkId)) {
    return fail('transition_not_adjacent', state);
  }
  if (transition.seq !== prev.transitionSeq + 1) return fail('transition_seq_gap', state);
  const to = byId.get(transition.toChunkId);
  const wasPreloaded = prev.loadedChunkIds.includes(to.id);
  const desiredIds = [to.id, ...rankPreload(to, center(to.bounds), null, byId)
    .slice(0, MAX_ACTIVE_CHUNKS - 1).map((c) => c.id)];
  const newState = makeState(to, desiredIds, prev);
  newState.transitionSeq = transition.seq;
  newState.lastGateId = validId(transition.gateId) ? transition.gateId : null;
  newState.appliedTransitionIds = [...prev.appliedTransitionIds, transition.transitionId].slice(-32);
  return {
    ok: true, reason: 'transition', duplicate: false, state: newState,
    activeChunkId: to.id,
    preloadChunkIds: desiredIds.slice(1),
    loadChunkIds: desiredIds.filter((id) => !prev.loadedChunkIds.includes(id)),
    unloadChunkIds: prev.loadedChunkIds.filter((id) => !desiredIds.includes(id)),
    keepChunkIds: desiredIds.filter((id) => prev.loadedChunkIds.includes(id)),
    transition: { ...clone(transition), seamless: wasPreloaded, loadingRequired: !wasPreloaded },
    blocked: null, seamless: wasPreloaded, loadingScreen: !wasPreloaded,
    act: to.act, zoneId: to.zoneId,
  };
}
