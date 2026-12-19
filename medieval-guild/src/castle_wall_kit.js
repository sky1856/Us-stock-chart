// castle_wall_kit.js — FF2 성벽 스탠다드 건축 모듈 키트 (순수 모듈)
//
// 성벽(castle_wall) · 고딕 아치(gothic_arch) · 성문(castle_gate) ·
// 기와 지붕(tile_roof) · 성벽 횃불 화로(wall_torch_brazier) 5종의
// 표준 규격 데이터와 배치 검증만 제공한다. 실제 메시 생성/렌더/조명/
// 청크 로딩은 호출자 몫이며 이 모듈에서 검증되지 않았다(아래 UNVERIFIED).
//
// 규격:
// - 4m 격자 스냅: 배치 위치(풋프린트 최소 모서리, x/z)는 4m 배수여야 한다.
//   격자 밖(오프그리드) 위치는 조용히 스냅하지 않고 명시적으로 거부한다.
//   스냅이 필요하면 호출자가 snapValueToGrid/snapPointToGrid 를 먼저 쓴다.
//   셀 인덱스 허용 범위는 -250..250 (가설)이며 그 밖은 거부한다.
// - 바닥 원점: 모든 모듈 로컬 원점은 바닥 y=0, 배치 y 도 0 고정이다.
//   지붕처럼 높은 곳에 얹는 모듈도 로컬 원점은 y=0 이고, 실제 설치
//   고도 오프셋은 호출자가 별도로 적용한다.
// - EE1 연결: castle_gate 는 chunk_seamless_bridge 게이트 소켓을
//   문자열/데이터로만 참조한다(직접 가져오기 금지). 소켓 데이터가 있어도
//   그것은 로드 "계획(preview/plan)"일 뿐 실제 준비 완료가 아니다.
//   이 모듈의 모든 게이트 출력은 status:'preview_plan', seamless:false,
//   ready:false, loadState:'not_loaded' 로 고정되며, 입력이 seamless/ready
//   를 true 로 주장하면 거부한다. preview_plan 은 로딩 완료가 아니며
//   그 자체로는 전환(transition) 근거가 될 수 없다. 전환은
//   evaluateGateTransition 이 실제 렌더 준비 확인과 실제 충돌 준비 확인을
//   둘 다 명시 입력으로 받아 계획의 모든 소켓을 덮을 때만 허용되고,
//   하나라도 없거나 어긋나면 fail-closed 로 차단된다. 확인 입력의 진위는
//   이 순수 모듈이 검증할 수 없으며 호출자가 실제 렌더/충돌 준비 뒤에만
//   만들어야 한다(아래 UNVERIFIED).
// - EE2 재질: 부품 재질은 등록 코드 문자열 참조만 쓴다. PBR 수치는
//   EE2 레지스트리가 소유하며 여기서 복제하지 않는다.
// - 하단 AO: bottomAo { moss, soot, bandHeightM } 파라미터만 검증한다.
//   실제 AO 베이킹/셰이더 적용은 호출자 몫이다.
//
// 규칙:
// - 순수 ES module. DOM/난수/시계/IO 접근 없음, 외부 모듈 가져오기 없음.
// - 오염 입력은 예외 없이 fail-closed: { ok:false, errors:[...] }.
// - 입력 무변경, 반환은 깊은복사 + 동결(freeze).
// - 모든 치수/범위 수치는 테스트 가설이며 실측/실렌더로 확정된 값이 아니다.

export const KIT_VERSION = 1;
export const GRID_SIZE_M = 4;
export const MIN_CELL_INDEX = -250;
export const MAX_CELL_INDEX = 250;
export const NUMBERS_ARE_TEST_HYPOTHESES = true;

export const MODULE_KINDS = Object.freeze([
  'castle_wall',
  'gothic_arch',
  'castle_gate',
  'tile_roof',
  'wall_torch_brazier',
]);

// EE2 material_code_registry 의 등록 코드 문자열 참조만. 값 복제 금지.
export const MATERIAL_CODE_REFS = Object.freeze([
  'STEEL_BLADE',
  'WET_COBBLE',
  'ANCIENT_STONE',
  'PINE_WOOD',
  'DARK_IRON',
  'GOLD_TRIM',
  'RUNE_GLOW',
  'LEATHER_WORN',
]);

export const ROTATIONS_DEG = Object.freeze([0, 90, 180, 270]);
export const GATE_SOCKET_DIRECTIONS = Object.freeze(['north', 'east', 'south', 'west']);

// rotationDeg -> 모듈 정면(facing) 방향. 로컬 정면은 북쪽(-z 가정은 호출자 좌표계 몫,
// 여기서는 방향 이름의 일관성만 검증한다).
export const FACING_BY_ROTATION = Object.freeze({
  0: 'north', 90: 'east', 180: 'south', 270: 'west',
});
export const OPPOSITE_DIRECTION = Object.freeze({
  north: 'south', south: 'north', east: 'west', west: 'east',
});

// EE1 브리지 참조 이름(문자열). 실제 모듈을 가져오지 않는다.
export const EE1_BRIDGE_REF = 'chunk_seamless_bridge';
export const EE1_PLAN_FUNCTION_REF = 'planChunkStreaming';
export const GATE_SOCKET_STATUS = 'preview_plan';
// preview_plan 은 어떤 경우에도 로딩 완료가 아니다.
export const PREVIEW_PLAN_IS_LOAD_COMPLETE = false;
export const RENDER_READY_CONFIRMATION_KIND = 'actual_render_ready';
export const COLLISION_READY_CONFIRMATION_KIND = 'actual_collision_ready';

// 하단 AO 파라미터 허용 범위(가설). bandHeightM 은 모듈 높이도 넘을 수 없다.
export const BOTTOM_AO_RANGES = Object.freeze({
  moss: Object.freeze({ min: 0, max: 1 }),
  soot: Object.freeze({ min: 0, max: 1 }),
  bandHeightM: Object.freeze({ min: 0, max: 2.5 }),
});

export const UNVERIFIED = Object.freeze([
  'actual_render_unverified',
  'actual_chunk_loading_unverified',
  'gate_socket_is_preview_plan_not_ready',
  'preview_plan_is_not_load_complete',
  'actual_render_collision_confirmation_truth_unverified_by_this_module',
  'dimensions_are_test_hypotheses',
  'ao_baking_and_lighting_unverified',
]);

export const INTEGRATION_PROPOSAL = Object.freeze([
  '호출자는 snapPointToGrid 로 후보 위치를 4m 격자에 맞춘 뒤 createModuleInstance 로 배치를 확정한다. 오프그리드 배치는 거부되므로 스냅 여부를 호출자가 명시적으로 결정한다.',
  'castle_gate 의 gateSocket 과 그 preview_plan 은 계획 데이터일 뿐 로딩 완료가 아니다. 전환 전 evaluateGateTransition 에 실제 렌더 준비 확인(actual_render_ready)과 실제 충돌 준비 확인(actual_collision_ready)을 둘 다 명시 입력으로 넣고, allowed 가 true 일 때만 전환한다. 확인이 없거나 하나만 있거나 소켓이 어긋나면 전환하지 않는다.',
  '부품 materialCode 문자열을 EE2 레지스트리에서 조회해 재질을 적용한다. 이 키트에는 PBR 수치가 없다.',
  'bottomAo 는 하단 이끼(moss)/그을음(soot) 강도와 밴드 높이 파라미터다. 셰이더/베이킹 적용 방식은 렌더러가 정한다.',
]);

// ---------------------------------------------------------------------------
// 카탈로그 (치수는 전부 테스트 가설, 단위 m, 로컬 원점 바닥 y=0)
// footprintCells: 4m 격자 셀 단위 점유. sizeM 은 셀 안 실제 외형 치수.
// ---------------------------------------------------------------------------
const CATALOG = {
  castle_wall: {
    kind: 'castle_wall',
    footprintCells: { width: 1, depth: 1 },
    sizeM: { width: 4, depth: 2, height: 8 },
    origin: { x: 0, y: 0, z: 0 },
    opening: null,
    parts: [
      { partId: 'wall_body', materialCode: 'ANCIENT_STONE' },
      { partId: 'battlement', materialCode: 'ANCIENT_STONE' },
      { partId: 'base_plinth', materialCode: 'WET_COBBLE' },
      { partId: 'wall_trim', materialCode: 'GOLD_TRIM' },
      { partId: 'iron_brackets', materialCode: 'DARK_IRON' },
    ],
    defaultBottomAo: { moss: 0.55, soot: 0.15, bandHeightM: 1.6 },
    requiresGateSocket: false,
  },
  gothic_arch: {
    kind: 'gothic_arch',
    footprintCells: { width: 1, depth: 1 },
    sizeM: { width: 4, depth: 2, height: 7 },
    origin: { x: 0, y: 0, z: 0 },
    // 뾰족 아치 개구부(가설): 폭/높이, 정점 곡률 반경은 렌더러 몫.
    opening: { shape: 'pointed_arch', widthM: 2.4, heightM: 5 },
    parts: [
      { partId: 'arch_frame', materialCode: 'ANCIENT_STONE' },
      { partId: 'keystone_inlay', materialCode: 'RUNE_GLOW' },
      { partId: 'arch_trim', materialCode: 'GOLD_TRIM' },
      { partId: 'threshold', materialCode: 'WET_COBBLE' },
    ],
    defaultBottomAo: { moss: 0.45, soot: 0.2, bandHeightM: 1.4 },
    requiresGateSocket: false,
  },
  castle_gate: {
    kind: 'castle_gate',
    footprintCells: { width: 2, depth: 1 },
    sizeM: { width: 8, depth: 4, height: 10 },
    origin: { x: 0, y: 0, z: 0 },
    opening: { shape: 'pointed_arch', widthM: 4, heightM: 6 },
    parts: [
      { partId: 'gatehouse', materialCode: 'ANCIENT_STONE' },
      { partId: 'door_leaves', materialCode: 'PINE_WOOD' },
      { partId: 'door_bands', materialCode: 'DARK_IRON' },
      { partId: 'door_studs', materialCode: 'STEEL_BLADE' },
      { partId: 'portcullis', materialCode: 'DARK_IRON' },
      { partId: 'threshold', materialCode: 'WET_COBBLE' },
      { partId: 'banner', materialCode: 'LEATHER_WORN' },
      { partId: 'gate_runes', materialCode: 'RUNE_GLOW' },
    ],
    defaultBottomAo: { moss: 0.4, soot: 0.3, bandHeightM: 1.8 },
    requiresGateSocket: true,
  },
  tile_roof: {
    kind: 'tile_roof',
    footprintCells: { width: 1, depth: 1 },
    sizeM: { width: 4, depth: 4, height: 3 },
    origin: { x: 0, y: 0, z: 0 },
    opening: null,
    parts: [
      { partId: 'roof_tiles', materialCode: 'ANCIENT_STONE' },
      { partId: 'ridge_trim', materialCode: 'GOLD_TRIM' },
      { partId: 'rafters', materialCode: 'PINE_WOOD' },
      { partId: 'flashing', materialCode: 'DARK_IRON' },
    ],
    defaultBottomAo: { moss: 0.35, soot: 0.1, bandHeightM: 0.8 },
    requiresGateSocket: false,
  },
  wall_torch_brazier: {
    kind: 'wall_torch_brazier',
    footprintCells: { width: 1, depth: 1 },
    sizeM: { width: 1, depth: 1, height: 2.2 },
    origin: { x: 0, y: 0, z: 0 },
    opening: null,
    parts: [
      { partId: 'brazier_bowl', materialCode: 'DARK_IRON' },
      { partId: 'wall_bracket', materialCode: 'STEEL_BLADE' },
      { partId: 'fuel_logs', materialCode: 'PINE_WOOD' },
      { partId: 'grip_wrap', materialCode: 'LEATHER_WORN' },
      { partId: 'ember_runes', materialCode: 'RUNE_GLOW' },
    ],
    defaultBottomAo: { moss: 0.1, soot: 0.7, bandHeightM: 1.2 },
    requiresGateSocket: false,
  },
};

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}
function validId(v) {
  return typeof v === 'string' && ID_RE.test(v);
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
function deepFreeze(v, seen) {
  if (v === null || typeof v !== 'object') return v;
  const memo = seen || new WeakSet();
  if (memo.has(v)) return v;
  memo.add(v);
  for (const k of Object.keys(v)) deepFreeze(v[k], memo);
  return Object.freeze(v);
}
function frozenCopy(v) {
  return deepFreeze(clone(v));
}
function fail(errors, extra) {
  return frozenCopy({ ok: false, errors, ...(extra || {}) });
}
// 오염 입력(getter 예외 등)까지 fail-closed 로 감싼다.
function guarded(fn, extra) {
  try {
    return fn();
  } catch {
    return fail(['polluted_input'], extra);
  }
}
function unknownKeys(obj, allowed, prefix, errors) {
  for (const k of Object.keys(obj)) {
    if (!allowed.includes(k)) errors.push(`${prefix}_unknown_key:${k}`);
  }
}

// ---------------------------------------------------------------------------
// 카탈로그 조회
// ---------------------------------------------------------------------------
export function listModuleKinds() {
  return frozenCopy({ ok: true, errors: [], kinds: [...MODULE_KINDS] });
}

export function getModuleDefinition(kind) {
  return guarded(() => {
    if (typeof kind !== 'string' || !Object.prototype.hasOwnProperty.call(CATALOG, kind)) {
      return fail([`unknown_module_kind:${String(kind)}`], { definition: null });
    }
    return frozenCopy({ ok: true, errors: [], definition: CATALOG[kind] });
  }, { definition: null });
}

export function listModuleDefinitions() {
  return frozenCopy({
    ok: true,
    errors: [],
    definitions: MODULE_KINDS.map((k) => CATALOG[k]),
  });
}

export function isMaterialCodeRef(code) {
  return typeof code === 'string' && MATERIAL_CODE_REFS.includes(code);
}

// ---------------------------------------------------------------------------
// 4m 격자 스냅
// 반올림 규칙: 가장 가까운 4m 배수. 정확히 중간(예: 2, -2, 6, -6)은
// +∞ 방향 셀 쪽으로 간다(Math.round 의미). -0 은 0 으로 정규화한다.
//   snap(2)=4, snap(-2)=0, snap(6)=8, snap(-6)=-4, snap(-1.9)=0, snap(-2.1)=-4
// ---------------------------------------------------------------------------
export function snapValueToGrid(value) {
  return guarded(() => {
    if (!isFiniteNumber(value)) {
      return fail(['snap_value_not_finite_number'], { value: null, cellIndex: null });
    }
    const cellIndex = Math.round(value / GRID_SIZE_M);
    if (cellIndex < MIN_CELL_INDEX || cellIndex > MAX_CELL_INDEX) {
      return fail(['grid_out_of_bounds'], { value: null, cellIndex: null });
    }
    const snapped = cellIndex === 0 ? 0 : cellIndex * GRID_SIZE_M;
    return frozenCopy({
      ok: true,
      errors: [],
      value: snapped,
      cellIndex: cellIndex === 0 ? 0 : cellIndex,
      offsetM: value - snapped,
      wasOnGrid: value === snapped,
    });
  }, { value: null, cellIndex: null });
}

export function snapPointToGrid(point) {
  return guarded(() => {
    if (!isPlainObject(point)) {
      return fail(['snap_point_not_object'], { point: null, cell: null });
    }
    const errors = [];
    unknownKeys(point, ['x', 'z'], 'snap_point', errors);
    if (errors.length) return fail(errors, { point: null, cell: null });
    const sx = snapValueToGrid(point.x);
    const sz = snapValueToGrid(point.z);
    if (!sx.ok) errors.push(...sx.errors.map((e) => `x:${e}`));
    if (!sz.ok) errors.push(...sz.errors.map((e) => `z:${e}`));
    if (errors.length) return fail(errors, { point: null, cell: null });
    return frozenCopy({
      ok: true,
      errors: [],
      point: { x: sx.value, y: 0, z: sz.value },
      cell: { x: sx.cellIndex, z: sz.cellIndex },
      offsetM: { x: sx.offsetM, z: sz.offsetM },
      wasOnGrid: sx.wasOnGrid && sz.wasOnGrid,
    });
  }, { point: null, cell: null });
}

export function isOnGridValue(value) {
  if (!isFiniteNumber(value)) return false;
  const cell = value / GRID_SIZE_M;
  return Number.isInteger(cell) && cell >= MIN_CELL_INDEX && cell <= MAX_CELL_INDEX;
}

// 배치 위치 검증: 오프그리드/범위 밖/y!=0 을 명시적으로 거부한다(자동 스냅 없음).
function validatePosition(position, errors) {
  if (!isPlainObject(position)) {
    errors.push('position_not_object');
    return null;
  }
  unknownKeys(position, ['x', 'y', 'z'], 'position', errors);
  for (const axis of ['x', 'z']) {
    const v = position[axis];
    if (!isFiniteNumber(v)) { errors.push(`position_${axis}_not_finite_number`); continue; }
    const cell = v / GRID_SIZE_M;
    if (!Number.isInteger(cell)) errors.push(`position_off_grid:${axis}`);
    else if (cell < MIN_CELL_INDEX || cell > MAX_CELL_INDEX) {
      errors.push(`position_grid_out_of_bounds:${axis}`);
    }
  }
  if (position.y !== undefined && position.y !== 0) errors.push('position_y_must_be_0');
  if (errors.length) return null;
  return {
    x: position.x === 0 ? 0 : position.x,
    y: 0,
    z: position.z === 0 ? 0 : position.z,
  };
}

// ---------------------------------------------------------------------------
// 하단 AO 검증
// ---------------------------------------------------------------------------
export function validateBottomAo(bottomAo, moduleHeightM) {
  return guarded(() => {
    const errors = [];
    if (!isPlainObject(bottomAo)) {
      return fail(['bottom_ao_not_object'], { bottomAo: null });
    }
    unknownKeys(bottomAo, ['moss', 'soot', 'bandHeightM'], 'bottom_ao', errors);
    for (const key of ['moss', 'soot', 'bandHeightM']) {
      const v = bottomAo[key];
      const range = BOTTOM_AO_RANGES[key];
      if (!isFiniteNumber(v)) { errors.push(`bottom_ao_${key}_not_finite_number`); continue; }
      if (v < range.min || v > range.max) errors.push(`bottom_ao_${key}_out_of_range`);
    }
    if (moduleHeightM !== undefined) {
      if (!isFiniteNumber(moduleHeightM) || moduleHeightM <= 0) {
        errors.push('module_height_invalid');
      } else if (isFiniteNumber(bottomAo.bandHeightM)
        && bottomAo.bandHeightM > moduleHeightM) {
        errors.push('bottom_ao_bandHeightM_exceeds_module_height');
      }
    }
    if (errors.length) return fail(errors, { bottomAo: null });
    return frozenCopy({
      ok: true,
      errors: [],
      bottomAo: {
        moss: bottomAo.moss, soot: bottomAo.soot, bandHeightM: bottomAo.bandHeightM,
      },
    });
  }, { bottomAo: null });
}

// ---------------------------------------------------------------------------
// EE1 게이트 소켓 (데이터 참조만, preview/plan 고정)
// socket spec: { socketId, fromChunkId, toChunkId, direction,
//                bridgeRef?:'chunk_seamless_bridge', gateKind?:'gate' }
// seamless/ready/loadState/status 를 준비 완료로 주장하는 입력은 거부한다.
// ---------------------------------------------------------------------------
function validateGateSocketSpec(socket, facing, errors) {
  if (!isPlainObject(socket)) {
    errors.push('gate_socket_not_object');
    return null;
  }
  unknownKeys(socket, [
    'socketId', 'fromChunkId', 'toChunkId', 'direction',
    'bridgeRef', 'gateKind', 'status', 'seamless', 'ready', 'loadState', 'verifiedBy',
  ], 'gate_socket', errors);
  if (socket.verifiedBy !== undefined && socket.verifiedBy !== null) {
    errors.push('gate_socket_verified_claim_rejected');
  }
  if (!validId(socket.socketId)) errors.push('gate_socket_bad_socket_id');
  if (!validId(socket.fromChunkId)) errors.push('gate_socket_bad_from_chunk_id');
  if (!validId(socket.toChunkId)) errors.push('gate_socket_bad_to_chunk_id');
  if (validId(socket.fromChunkId) && socket.fromChunkId === socket.toChunkId) {
    errors.push('gate_socket_same_chunk');
  }
  if (!GATE_SOCKET_DIRECTIONS.includes(socket.direction)) {
    errors.push('gate_socket_bad_direction');
  } else if (facing && socket.direction !== facing) {
    // 소켓 방향은 성문 정면(facing)과 일치해야 한다.
    errors.push(`gate_socket_direction_mismatch:${socket.direction}!=${facing}`);
  }
  if (socket.bridgeRef !== undefined && socket.bridgeRef !== EE1_BRIDGE_REF) {
    errors.push('gate_socket_bad_bridge_ref');
  }
  if (socket.gateKind !== undefined && socket.gateKind !== 'gate') {
    errors.push('gate_socket_bad_gate_kind');
  }
  // 계획과 준비 완료의 구분(닷 EE1 지적): 완료 주장은 이 모듈이 받지 않는다.
  if (socket.seamless === true) errors.push('gate_socket_seamless_claim_rejected');
  if (socket.ready === true) errors.push('gate_socket_ready_claim_rejected');
  if (socket.loadState !== undefined && socket.loadState !== 'not_loaded') {
    errors.push('gate_socket_load_state_claim_rejected');
  }
  if (socket.status !== undefined
    && socket.status !== 'preview' && socket.status !== 'plan'
    && socket.status !== GATE_SOCKET_STATUS) {
    errors.push('gate_socket_status_claim_rejected');
  }
  if (errors.length) return null;
  return {
    socketId: socket.socketId,
    bridgeRef: EE1_BRIDGE_REF,
    gateKind: 'gate',
    fromChunkId: socket.fromChunkId,
    toChunkId: socket.toChunkId,
    direction: socket.direction,
    status: GATE_SOCKET_STATUS,
    seamless: false,
    ready: false,
    loadState: 'not_loaded',
    verifiedBy: null,
  };
}

export function validateGateSocket(socket, facing) {
  return guarded(() => {
    const errors = [];
    if (facing !== undefined && !GATE_SOCKET_DIRECTIONS.includes(facing)) {
      errors.push('facing_bad_direction');
    }
    const normalized = errors.length ? null : validateGateSocketSpec(socket, facing, errors);
    if (errors.length || !normalized) return fail(errors, { gateSocket: null });
    return frozenCopy({ ok: true, errors: [], gateSocket: normalized });
  }, { gateSocket: null });
}

// ---------------------------------------------------------------------------
// 모듈 인스턴스 생성/검증
// spec: { id, kind, position:{x,z,y?:0}, rotationDeg?:0|90|180|270,
//         materials?:{partId:materialCode}, bottomAo?:{moss?,soot?,bandHeightM?},
//         gateSocket?:{...} }  // castle_gate 필수, 그 외 금지
// ---------------------------------------------------------------------------
export function createModuleInstance(spec) {
  return guarded(() => {
    const errors = [];
    if (!isPlainObject(spec)) return fail(['instance_not_object'], { instance: null });
    unknownKeys(spec, [
      'id', 'kind', 'position', 'rotationDeg', 'materials', 'bottomAo', 'gateSocket',
    ], 'instance', errors);
    if (!validId(spec.id)) errors.push('instance_bad_id');
    const def = typeof spec.kind === 'string'
      && Object.prototype.hasOwnProperty.call(CATALOG, spec.kind)
      ? CATALOG[spec.kind] : null;
    if (!def) errors.push(`unknown_module_kind:${String(spec.kind)}`);

    const position = validatePosition(spec.position, errors);

    const rotationDeg = spec.rotationDeg === undefined ? 0 : spec.rotationDeg;
    if (!ROTATIONS_DEG.includes(rotationDeg)) errors.push('rotation_deg_invalid');
    const facing = ROTATIONS_DEG.includes(rotationDeg)
      ? FACING_BY_ROTATION[rotationDeg] : null;

    // 재질 오버라이드: 등록 코드 문자열만, 존재하는 부품만.
    const materialOverrides = {};
    if (spec.materials !== undefined) {
      if (!isPlainObject(spec.materials)) {
        errors.push('materials_not_object');
      } else if (def) {
        const partIds = def.parts.map((p) => p.partId);
        for (const [partId, code] of Object.entries(spec.materials)) {
          if (!partIds.includes(partId)) {
            errors.push(`materials_unknown_part:${partId}`);
          } else if (!isMaterialCodeRef(code)) {
            errors.push(`materials_unregistered_code:${String(code)}`);
          } else {
            materialOverrides[partId] = code;
          }
        }
      }
    }

    // 하단 AO: 기본값에 부분 오버라이드를 얹고 전체를 범위 검증한다.
    let bottomAo = null;
    if (def) {
      let merged = { ...def.defaultBottomAo };
      if (spec.bottomAo !== undefined) {
        if (!isPlainObject(spec.bottomAo)) {
          errors.push('bottom_ao_not_object');
          merged = null;
        } else {
          const aoErrors = [];
          unknownKeys(spec.bottomAo, ['moss', 'soot', 'bandHeightM'], 'bottom_ao', aoErrors);
          errors.push(...aoErrors);
          merged = { ...merged, ...spec.bottomAo };
        }
      }
      if (merged) {
        const checked = validateBottomAo(merged, def.sizeM.height);
        if (!checked.ok) errors.push(...checked.errors);
        else bottomAo = checked.bottomAo;
      }
    }

    // 게이트 소켓: 성문 필수, 그 외 모듈 금지.
    let gateSocket = null;
    if (def && def.requiresGateSocket) {
      if (spec.gateSocket === undefined) errors.push('gate_socket_required');
      else gateSocket = validateGateSocketSpec(spec.gateSocket, facing, errors);
    } else if (def && spec.gateSocket !== undefined) {
      errors.push('gate_socket_not_allowed_for_kind');
    }

    if (errors.length || !def || !position || !bottomAo) {
      return fail(errors.length ? errors : ['instance_invalid'], { instance: null });
    }

    const rotated = rotationDeg === 90 || rotationDeg === 270;
    const footprintCells = rotated
      ? { width: def.footprintCells.depth, depth: def.footprintCells.width }
      : { ...def.footprintCells };
    // 풋프린트가 격자 허용 범위를 벗어나면 거부(최소 모서리만으로는 부족).
    const cellX = position.x / GRID_SIZE_M;
    const cellZ = position.z / GRID_SIZE_M;
    if (cellX + footprintCells.width - 1 > MAX_CELL_INDEX
      || cellZ + footprintCells.depth - 1 > MAX_CELL_INDEX) {
      return fail(['footprint_grid_out_of_bounds'], { instance: null });
    }
    const occupiedCells = [];
    for (let dz = 0; dz < footprintCells.depth; dz++) {
      for (let dx = 0; dx < footprintCells.width; dx++) {
        occupiedCells.push({ x: cellX + dx, z: cellZ + dz });
      }
    }

    const instance = {
      id: spec.id,
      kind: def.kind,
      position,
      rotationDeg,
      facing,
      footprintCells,
      occupiedCells,
      sizeM: rotated
        ? { width: def.sizeM.depth, depth: def.sizeM.width, height: def.sizeM.height }
        : { ...def.sizeM },
      originY: 0,
      opening: clone(def.opening),
      parts: def.parts.map((p) => ({
        partId: p.partId,
        materialCode: materialOverrides[p.partId] || p.materialCode,
      })),
      bottomAo,
      gateSocket,
    };
    return frozenCopy({ ok: true, errors: [], instance });
  }, { instance: null });
}

// 이미 만들어진 인스턴스(또는 그 복제본)를 다시 검증한다. 정규화 결과가
// 입력의 핵심 필드와 다르면(위조/오염) 거부한다.
export function validateModuleInstance(instance) {
  return guarded(() => {
    if (!isPlainObject(instance)) return fail(['instance_not_object'], { instance: null });
    const rebuilt = createModuleInstance({
      id: instance.id,
      kind: instance.kind,
      position: instance.position,
      rotationDeg: instance.rotationDeg,
      materials: isPlainObject(instance.parts) || Array.isArray(instance.parts)
        ? Object.fromEntries(
          (Array.isArray(instance.parts) ? instance.parts : [])
            .filter((p) => isPlainObject(p))
            .map((p) => [p.partId, p.materialCode]),
        )
        : undefined,
      bottomAo: instance.bottomAo,
      gateSocket: instance.gateSocket === null ? undefined : instance.gateSocket,
    });
    if (!rebuilt.ok) return rebuilt;
    const errors = [];
    const a = rebuilt.instance;
    if (instance.originY !== undefined && instance.originY !== 0) {
      errors.push('origin_y_must_be_0');
    }
    if (instance.facing !== undefined && instance.facing !== a.facing) {
      errors.push('facing_mismatch');
    }
    if (instance.occupiedCells !== undefined
      && JSON.stringify(instance.occupiedCells) !== JSON.stringify(a.occupiedCells)) {
      errors.push('occupied_cells_mismatch');
    }
    if (errors.length) return fail(errors, { instance: null });
    return rebuilt;
  }, { instance: null });
}

// ---------------------------------------------------------------------------
// 레이아웃 검증: 인스턴스 집합의 중복 id / 셀 겹침 / 게이트 소켓 중복.
// 입력은 createModuleInstance spec 배열 또는 정규화 인스턴스 배열 모두 받는다
// (spec 으로 재구성해 검증하므로 위조된 정규화 필드는 무시된다).
// ---------------------------------------------------------------------------
export function validateKitLayout(specs) {
  return guarded(() => {
    if (!Array.isArray(specs) || specs.length === 0) {
      return fail(['layout_not_nonempty_array'], { instances: null });
    }
    const errors = [];
    const instances = [];
    const ids = new Set();
    const socketIds = new Set();
    const cellOwner = new Map();
    specs.forEach((spec, i) => {
      const checked = isPlainObject(spec) && Array.isArray(spec.parts)
        ? validateModuleInstance(spec)
        : createModuleInstance(spec);
      if (!checked.ok) {
        errors.push(...checked.errors.map((e) => `layout_${i}:${e}`));
        return;
      }
      const inst = checked.instance;
      if (ids.has(inst.id)) errors.push(`layout_duplicate_id:${inst.id}`);
      ids.add(inst.id);
      if (inst.gateSocket) {
        if (socketIds.has(inst.gateSocket.socketId)) {
          errors.push(`gate_socket_duplicate:${inst.gateSocket.socketId}`);
        }
        socketIds.add(inst.gateSocket.socketId);
      }
      const cellX = inst.position.x / GRID_SIZE_M;
      const cellZ = inst.position.z / GRID_SIZE_M;
      for (let dz = 0; dz < inst.footprintCells.depth; dz++) {
        for (let dx = 0; dx < inst.footprintCells.width; dx++) {
          const key = `${cellX + dx},${cellZ + dz}`;
          if (cellOwner.has(key)) {
            errors.push(`layout_cell_overlap:${key}:${cellOwner.get(key)}:${inst.id}`);
          } else {
            cellOwner.set(key, inst.id);
          }
        }
      }
      instances.push(inst);
    });
    if (errors.length) return fail(errors, { instances: null });
    return frozenCopy({ ok: true, errors: [], instances });
  }, { instances: null });
}

// ---------------------------------------------------------------------------
// 게이트 소켓 연결 "계획" — 준비 완료가 아니다.
// 단일 소켓이든 짝 소켓이든 결과는 항상 preview_plan / seamless:false /
// ready:false. 실제 seamless 여부는 EE1 planChunkStreaming 이 preload
// 상태로 판정하며, 이 계획만으로 로딩 화면 생략을 결정하면 안 된다.
// ---------------------------------------------------------------------------
function gatePlan(sockets, extra) {
  return frozenCopy({
    ok: true,
    errors: [],
    plan: {
      status: GATE_SOCKET_STATUS,
      seamless: false,
      ready: false,
      loadState: 'not_loaded',
      bridgeRef: EE1_BRIDGE_REF,
      planFunctionRef: EE1_PLAN_FUNCTION_REF,
      sockets,
      nextSteps: [
        'register_gate_in_ee1_world_spec',
        'run_ee1_plan_chunk_streaming_with_live_preload_state',
        'preview_plan_alone_is_not_load_complete_do_not_transition',
        'obtain_actual_render_ready_and_actual_collision_ready_confirmations',
        'evaluate_gate_transition_and_transition_only_if_allowed',
      ],
      ...(extra || {}),
    },
  });
}

export function buildGateSocketPlan(instanceOrSocket) {
  return guarded(() => {
    let socket = null;
    if (isPlainObject(instanceOrSocket) && instanceOrSocket.gateSocket !== undefined) {
      const checked = validateModuleInstance(instanceOrSocket);
      if (!checked.ok) return fail(checked.errors, { plan: null });
      socket = checked.instance.gateSocket;
      if (!socket) return fail(['gate_socket_missing'], { plan: null });
    } else {
      const checked = validateGateSocket(instanceOrSocket);
      if (!checked.ok) return fail(checked.errors, { plan: null });
      socket = checked.gateSocket;
    }
    return gatePlan([socket]);
  }, { plan: null });
}

// 두 성문 소켓이 서로 마주 보는 짝인지 검증해 연결 계획을 만든다.
// 방향이 반대이고 from/to 청크가 교차 일치해야 하며, socketId 는 달라야 한다.
export function planGateSocketConnection(socketA, socketB) {
  return guarded(() => {
    const a = validateGateSocket(socketA);
    const b = validateGateSocket(socketB);
    const errors = [];
    if (!a.ok) errors.push(...a.errors.map((e) => `a:${e}`));
    if (!b.ok) errors.push(...b.errors.map((e) => `b:${e}`));
    if (errors.length) return fail(errors, { plan: null });
    const sa = a.gateSocket;
    const sb = b.gateSocket;
    if (sa.socketId === sb.socketId) errors.push(`gate_socket_duplicate:${sa.socketId}`);
    if (OPPOSITE_DIRECTION[sa.direction] !== sb.direction) {
      errors.push(`gate_socket_direction_mismatch:${sa.direction}->${sb.direction}`);
    }
    if (sa.fromChunkId !== sb.toChunkId || sa.toChunkId !== sb.fromChunkId) {
      errors.push('gate_socket_chunk_pair_mismatch');
    }
    if (errors.length) return fail(errors, { plan: null });
    return gatePlan([sa, sb], { paired: true });
  }, { plan: null });
}

// ---------------------------------------------------------------------------
// 게이트 전환 판정 — preview_plan 은 로딩 완료가 아니다.
// 입력: { plan, renderReadyConfirmation, collisionReadyConfirmation }
//   plan: buildGateSocketPlan / planGateSocketConnection 결과의 plan.
//         status preview_plan / seamless false / ready false /
//         loadState not_loaded 가 아니면(완료 위조 포함) 거부한다.
//   각 확인: { kind, socketIds, confirmed:true, evidenceRef }
//         kind 는 렌더 'actual_render_ready', 충돌
//         'actual_collision_ready' 로 고정. socketIds 는 계획의 모든
//         소켓 id 집합과 정확히 같아야 한다(짝 계획에서 한쪽만 확인하면
//         차단). confirmed 는 불리언 true 만 인정한다('true'/1/ready:true
//         같은 우회 표기는 차단). evidenceRef 는 호출자가 실제 확인 뒤에
//         남기는 근거 참조 id 이며, 이 모듈은 그 진위를 검증하지 못한다.
// 출력: 입력 자체가 위조/오염이면 ok:false, 그 외에는 ok:true 이고
//   transition.allowed 가 전환 가부다. 확인 누락/미확인/불일치는
//   transition.allowed:false + reasons 로 fail-closed 차단한다.
//   allowed:true 여도 plan 자체는 여전히 preview_plan 이며 로딩 완료로
//   바뀌지 않는다(previewPlanIsLoadComplete:false 고정).
// ---------------------------------------------------------------------------
function validateTransitionPlan(plan, errors) {
  if (!isPlainObject(plan)) {
    errors.push('transition_plan_not_object');
    return null;
  }
  unknownKeys(plan, [
    'status', 'seamless', 'ready', 'loadState', 'bridgeRef',
    'planFunctionRef', 'sockets', 'nextSteps', 'paired',
  ], 'transition_plan', errors);
  if (plan.status !== GATE_SOCKET_STATUS) {
    errors.push('transition_plan_status_not_preview_plan');
  }
  if (plan.seamless !== false) errors.push('transition_plan_seamless_claim_rejected');
  if (plan.ready !== false) errors.push('transition_plan_ready_claim_rejected');
  if (plan.loadState !== 'not_loaded') {
    errors.push('transition_plan_load_state_claim_rejected');
  }
  if (plan.bridgeRef !== EE1_BRIDGE_REF) errors.push('transition_plan_bad_bridge_ref');
  if (plan.planFunctionRef !== EE1_PLAN_FUNCTION_REF) {
    errors.push('transition_plan_bad_plan_function_ref');
  }
  if (plan.nextSteps !== undefined
    && (!Array.isArray(plan.nextSteps)
      || plan.nextSteps.some((v) => typeof v !== 'string'))) {
    errors.push('transition_plan_bad_next_steps');
  }
  if (!Array.isArray(plan.sockets)
    || plan.sockets.length < 1 || plan.sockets.length > 2) {
    errors.push('transition_plan_bad_sockets');
    return null;
  }
  const sockets = [];
  plan.sockets.forEach((socket, i) => {
    const checked = validateGateSocket(socket);
    if (!checked.ok) {
      errors.push(...checked.errors.map((e) => `transition_plan_socket_${i}:${e}`));
    } else {
      sockets.push(checked.gateSocket);
    }
  });
  if (sockets.length !== plan.sockets.length) return null;
  if (sockets.length === 2) {
    const [sa, sb] = sockets;
    if (sa.socketId === sb.socketId) {
      errors.push(`gate_socket_duplicate:${sa.socketId}`);
    }
    if (OPPOSITE_DIRECTION[sa.direction] !== sb.direction) {
      errors.push(`gate_socket_direction_mismatch:${sa.direction}->${sb.direction}`);
    }
    if (sa.fromChunkId !== sb.toChunkId || sa.toChunkId !== sb.fromChunkId) {
      errors.push('gate_socket_chunk_pair_mismatch');
    }
    if (plan.paired !== true) errors.push('transition_plan_paired_flag_mismatch');
  } else if (plan.paired !== undefined && plan.paired !== false) {
    errors.push('transition_plan_paired_flag_mismatch');
  }
  return errors.length ? null : sockets;
}

// 확인 하나를 검사한다. 반환: 'confirmed' | 'blocked' (reasons 에 사유 추가).
// 위조성 표기(잘못된 kind, truthy 우회, 알 수 없는 키)는 errors 로 거부한다.
function checkReadyConfirmation(confirmation, expectedKind, label, socketIds, errors, reasons) {
  if (confirmation === undefined || confirmation === null) {
    reasons.push(`${label}_confirmation_missing`);
    return 'blocked';
  }
  if (!isPlainObject(confirmation)) {
    errors.push(`${label}_confirmation_not_object`);
    return 'blocked';
  }
  unknownKeys(confirmation, ['kind', 'socketIds', 'confirmed', 'evidenceRef'],
    `${label}_confirmation`, errors);
  if (confirmation.kind !== expectedKind) {
    // preview_plan/ready 같은 계획 표기를 확인으로 재사용하는 우회 차단.
    errors.push(`${label}_confirmation_bad_kind`);
  }
  if (confirmation.confirmed !== true) {
    if (confirmation.confirmed === false || confirmation.confirmed === undefined) {
      reasons.push(`${label}_not_confirmed`);
    } else {
      errors.push(`${label}_confirmation_confirmed_not_boolean_true`);
    }
  }
  if (!validId(confirmation.evidenceRef)) {
    errors.push(`${label}_confirmation_bad_evidence_ref`);
  }
  if (!Array.isArray(confirmation.socketIds)
    || confirmation.socketIds.some((v) => !validId(v))) {
    errors.push(`${label}_confirmation_bad_socket_ids`);
  } else {
    const got = [...confirmation.socketIds].sort();
    const want = [...socketIds].sort();
    if (new Set(got).size !== got.length) {
      errors.push(`${label}_confirmation_duplicate_socket_ids`);
    } else if (JSON.stringify(got) !== JSON.stringify(want)) {
      reasons.push(`${label}_confirmation_socket_mismatch`);
    }
  }
  return errors.length || reasons.length ? 'blocked' : 'confirmed';
}

export function evaluateGateTransition(input) {
  const blocked = (errors, reasons) => frozenCopy({
    ok: errors.length === 0,
    errors,
    transition: {
      allowed: false,
      status: 'transition_blocked',
      planStatus: GATE_SOCKET_STATUS,
      previewPlanIsLoadComplete: false,
      reasons,
    },
  });
  return guarded(() => {
    if (!isPlainObject(input)) {
      return blocked(['transition_input_not_object'], ['transition_input_invalid']);
    }
    const errors = [];
    unknownKeys(input, ['plan', 'renderReadyConfirmation', 'collisionReadyConfirmation'],
      'transition_input', errors);
    const sockets = validateTransitionPlan(input.plan, errors);
    if (errors.length || !sockets) {
      return blocked(errors.length ? errors : ['transition_plan_invalid'],
        ['transition_plan_invalid']);
    }
    const socketIds = sockets.map((s) => s.socketId);
    const reasons = [];
    const renderErrors = [];
    const renderReasons = [];
    checkReadyConfirmation(input.renderReadyConfirmation,
      RENDER_READY_CONFIRMATION_KIND, 'render_ready', socketIds,
      renderErrors, renderReasons);
    const collisionErrors = [];
    const collisionReasons = [];
    checkReadyConfirmation(input.collisionReadyConfirmation,
      COLLISION_READY_CONFIRMATION_KIND, 'collision_ready', socketIds,
      collisionErrors, collisionReasons);
    errors.push(...renderErrors, ...collisionErrors);
    reasons.push(...renderReasons, ...collisionReasons);
    if (errors.length || reasons.length) return blocked(errors, reasons);
    return frozenCopy({
      ok: true,
      errors: [],
      transition: {
        allowed: true,
        status: 'transition_allowed_after_actual_confirmations',
        planStatus: GATE_SOCKET_STATUS,
        previewPlanIsLoadComplete: false,
        socketIds,
        basis: [RENDER_READY_CONFIRMATION_KIND, COLLISION_READY_CONFIRMATION_KIND],
        reasons: [],
      },
    });
  }, {
    transition: {
      allowed: false,
      status: 'transition_blocked',
      planStatus: GATE_SOCKET_STATUS,
      previewPlanIsLoadComplete: false,
      reasons: ['polluted_input'],
    },
  });
}
