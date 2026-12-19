// test_castle_wall_kit.js — FF2 QA. 실행: node medieval-guild/qa/test_castle_wall_kit.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  GRID_SIZE_M, MODULE_KINDS, MATERIAL_CODE_REFS, BOTTOM_AO_RANGES, UNVERIFIED,
  listModuleKinds, getModuleDefinition, listModuleDefinitions, isMaterialCodeRef,
  snapValueToGrid, snapPointToGrid, isOnGridValue,
  validateBottomAo, validateGateSocket,
  createModuleInstance, validateModuleInstance, validateKitLayout,
  buildGateSocketPlan, planGateSocketConnection, evaluateGateTransition,
  PREVIEW_PLAN_IS_LOAD_COMPLETE,
  RENDER_READY_CONFIRMATION_KIND, COLLISION_READY_CONFIRMATION_KIND,
} from '../src/castle_wall_kit.js';

let pass = 0; let fail = 0;
function t(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`); }
}

const gateSocket = (over) => ({
  socketId: 'castle_gate_socket_1',
  fromChunkId: 'field1',
  toChunkId: 'castle1',
  direction: 'north',
  ...(over || {}),
});
const gateSpec = (over) => ({
  id: 'gate1', kind: 'castle_gate', position: { x: 0, z: 0 },
  gateSocket: gateSocket(), ...(over || {}),
});
const wallSpec = (over) => ({
  id: 'wall1', kind: 'castle_wall', position: { x: 8, z: 0 }, ...(over || {}),
});

// --- 카탈로그 ---
t('catalog has 5 standard kinds', () => {
  assert.deepEqual(listModuleKinds().kinds, [
    'castle_wall', 'gothic_arch', 'castle_gate', 'tile_roof', 'wall_torch_brazier',
  ]);
  assert.equal(listModuleDefinitions().definitions.length, 5);
  assert.equal(GRID_SIZE_M, 4);
});
t('every definition floor origin y=0 and footprint on 4m cells', () => {
  for (const def of listModuleDefinitions().definitions) {
    assert.equal(def.origin.y, 0, def.kind);
    assert.ok(Number.isInteger(def.footprintCells.width) && def.footprintCells.width >= 1);
    assert.ok(Number.isInteger(def.footprintCells.depth) && def.footprintCells.depth >= 1);
    assert.ok(def.sizeM.height > 0);
    assert.ok(def.parts.length >= 3, def.kind);
  }
});
t('gothic arch and gate have pointed-arch openings', () => {
  assert.equal(getModuleDefinition('gothic_arch').definition.opening.shape, 'pointed_arch');
  assert.equal(getModuleDefinition('castle_gate').definition.opening.shape, 'pointed_arch');
  assert.equal(getModuleDefinition('castle_wall').definition.opening, null);
});
t('unknown kind rejected', () => {
  assert.equal(getModuleDefinition('dungeon').ok, false);
  assert.equal(getModuleDefinition(null).ok, false);
  assert.equal(getModuleDefinition('__proto__').ok, false);
  assert.equal(getModuleDefinition('constructor').ok, false);
});
t('all 8 EE2 material codes referenced, only as strings', () => {
  const used = new Set();
  for (const def of listModuleDefinitions().definitions) {
    for (const part of def.parts) {
      assert.equal(typeof part.materialCode, 'string');
      assert.ok(isMaterialCodeRef(part.materialCode), part.materialCode);
      assert.deepEqual(Object.keys(part).sort(), ['materialCode', 'partId']);
      used.add(part.materialCode);
    }
  }
  assert.deepEqual([...used].sort(), [...MATERIAL_CODE_REFS].sort());
  assert.equal(MATERIAL_CODE_REFS.length, 8);
});
t('unregistered material code is not a ref', () => {
  assert.equal(isMaterialCodeRef('MARBLE'), false);
  assert.equal(isMaterialCodeRef('ancient_stone'), false);
  assert.equal(isMaterialCodeRef(''), false);
  assert.equal(isMaterialCodeRef(null), false);
});

// --- 4m 격자 스냅 ---
t('snap basic', () => {
  assert.equal(snapValueToGrid(0).value, 0);
  assert.equal(snapValueToGrid(4).value, 4);
  assert.equal(snapValueToGrid(5).value, 4);
  assert.equal(snapValueToGrid(7).value, 8);
  assert.equal(snapValueToGrid(4).wasOnGrid, true);
  assert.equal(snapValueToGrid(5).wasOnGrid, false);
  assert.equal(snapValueToGrid(5).offsetM, 1);
  assert.equal(snapValueToGrid(8).cellIndex, 2);
});
t('snap tie boundary goes toward +infinity (documented)', () => {
  assert.equal(snapValueToGrid(2).value, 4);
  assert.equal(snapValueToGrid(6).value, 8);
  assert.equal(snapValueToGrid(-2).value, 0);
  assert.equal(snapValueToGrid(-6).value, -4);
});
t('snap negative coordinates', () => {
  assert.equal(snapValueToGrid(-1.9).value, 0);
  assert.equal(snapValueToGrid(-2.1).value, -4);
  assert.equal(snapValueToGrid(-4).value, -4);
  assert.equal(snapValueToGrid(-5).value, -4);
  assert.equal(snapValueToGrid(-7).value, -8);
  assert.equal(snapValueToGrid(-8).cellIndex, -2);
  assert.ok(!Object.is(snapValueToGrid(-1).value, -0));
});
t('snap rejects non-finite and out of bounds', () => {
  for (const v of [NaN, Infinity, -Infinity, '4', null, undefined, {}]) {
    assert.equal(snapValueToGrid(v).ok, false, String(v));
  }
  assert.equal(snapValueToGrid(4 * 250).ok, true);
  assert.equal(snapValueToGrid(4 * 251).ok, false);
  assert.equal(snapValueToGrid(-4 * 250).ok, true);
  assert.equal(snapValueToGrid(-4 * 251).ok, false);
});
t('snap point', () => {
  const r = snapPointToGrid({ x: -6, z: 10 });
  assert.equal(r.ok, true);
  assert.deepEqual(r.point, { x: -4, y: 0, z: 12 });
  assert.deepEqual(r.cell, { x: -1, z: 3 });
  assert.equal(r.wasOnGrid, false);
  assert.equal(snapPointToGrid({ x: 0, z: 0 }).wasOnGrid, true);
  assert.equal(snapPointToGrid({ x: 0 }).ok, false);
  assert.equal(snapPointToGrid({ x: 0, z: 0, y: 4 }).ok, false);
  assert.equal(snapPointToGrid(null).ok, false);
});
t('isOnGridValue', () => {
  assert.equal(isOnGridValue(-8), true);
  assert.equal(isOnGridValue(2), false);
  assert.equal(isOnGridValue(NaN), false);
  assert.equal(isOnGridValue(4 * 999), false);
});

// --- 배치 ---
t('create wall instance defaults', () => {
  const r = createModuleInstance(wallSpec());
  assert.equal(r.ok, true);
  assert.equal(r.instance.originY, 0);
  assert.equal(r.instance.position.y, 0);
  assert.equal(r.instance.facing, 'north');
  assert.deepEqual(r.instance.occupiedCells, [{ x: 2, z: 0 }]);
  assert.equal(r.instance.gateSocket, null);
  assert.ok(r.instance.bottomAo.moss >= 0);
});
t('off-grid placement explicitly rejected (no silent snap)', () => {
  for (const pos of [{ x: 2, z: 0 }, { x: 0, z: -2 }, { x: 1.5, z: 4 }, { x: -6, z: 0 }]) {
    const r = createModuleInstance(wallSpec({ position: pos }));
    assert.equal(r.ok, false, JSON.stringify(pos));
    assert.ok(r.errors.some((e) => e.includes('off_grid')), r.errors.join(','));
    assert.equal(r.instance, null);
  }
});
t('negative on-grid placement accepted', () => {
  const r = createModuleInstance(wallSpec({ position: { x: -8, z: -12 } }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.instance.occupiedCells, [{ x: -2, z: -3 }]);
});
t('placement y must be 0, bounds enforced', () => {
  assert.equal(createModuleInstance(wallSpec({ position: { x: 0, y: 4, z: 0 } })).ok, false);
  assert.equal(createModuleInstance(wallSpec({ position: { x: 4 * 251, z: 0 } })).ok, false);
  // 성문은 폭 2셀이라 마지막 셀에서 시작하면 풋프린트가 범위 밖
  assert.equal(createModuleInstance(gateSpec({ position: { x: 4 * 250, z: 0 } })).ok, false);
  assert.equal(createModuleInstance(gateSpec({ position: { x: 4 * 249, z: 0 } })).ok, true);
});
t('rotation must be quarter turn, footprint swaps', () => {
  assert.equal(createModuleInstance(wallSpec({ rotationDeg: 45 })).ok, false);
  assert.equal(createModuleInstance(wallSpec({ rotationDeg: -90 })).ok, false);
  const r = createModuleInstance(gateSpec({
    rotationDeg: 90,
    gateSocket: gateSocket({ direction: 'east' }),
  }));
  assert.equal(r.ok, true);
  assert.equal(r.instance.facing, 'east');
  assert.deepEqual(r.instance.footprintCells, { width: 1, depth: 2 });
  assert.deepEqual(r.instance.occupiedCells, [{ x: 0, z: 0 }, { x: 0, z: 1 }]);
});
t('unknown keys / bad id / bad kind fail-closed', () => {
  assert.equal(createModuleInstance(wallSpec({ extra: 1 })).ok, false);
  assert.equal(createModuleInstance(wallSpec({ id: 'bad id!' })).ok, false);
  assert.equal(createModuleInstance(wallSpec({ kind: 'tower' })).ok, false);
  assert.equal(createModuleInstance(null).ok, false);
  assert.equal(createModuleInstance([]).ok, false);
  assert.equal(createModuleInstance('wall').ok, false);
});

// --- 재질 오버라이드 ---
t('material override with registered code', () => {
  const r = createModuleInstance(wallSpec({ materials: { wall_trim: 'RUNE_GLOW' } }));
  assert.equal(r.ok, true);
  assert.equal(r.instance.parts.find((p) => p.partId === 'wall_trim').materialCode, 'RUNE_GLOW');
});
t('unregistered material override rejected', () => {
  for (const code of ['MARBLE', 'ancient_stone', '', 42, null]) {
    const r = createModuleInstance(wallSpec({ materials: { wall_body: code } }));
    assert.equal(r.ok, false, String(code));
    assert.ok(r.errors.some((e) => e.includes('unregistered')), r.errors.join(','));
  }
  assert.equal(createModuleInstance(wallSpec({ materials: { ghost_part: 'DARK_IRON' } })).ok, false);
  assert.equal(createModuleInstance(wallSpec({ materials: 'DARK_IRON' })).ok, false);
});

// --- 하단 AO ---
t('bottom AO defaults and partial override', () => {
  const r = createModuleInstance(wallSpec({ bottomAo: { moss: 0.9 } }));
  assert.equal(r.ok, true);
  assert.equal(r.instance.bottomAo.moss, 0.9);
  assert.equal(r.instance.bottomAo.soot, 0.15);
  assert.equal(validateBottomAo({ moss: 0, soot: 1, bandHeightM: 2.5 }).ok, true);
  assert.equal(BOTTOM_AO_RANGES.moss.max, 1);
});
t('bottom AO out of range rejected', () => {
  for (const ao of [
    { moss: -0.1 }, { moss: 1.1 }, { soot: -1 }, { soot: 2 },
    { bandHeightM: -0.5 }, { bandHeightM: 2.6 },
    { moss: NaN }, { soot: Infinity }, { moss: '0.5' }, { glow: 0.5 },
  ]) {
    assert.equal(createModuleInstance(wallSpec({ bottomAo: ao })).ok, false, JSON.stringify(ao));
  }
  assert.equal(validateBottomAo({ moss: 0.5, soot: 0.5 }).ok, false); // bandHeightM 누락
  assert.equal(validateBottomAo(null).ok, false);
});
t('AO band cannot exceed module height', () => {
  // 횃불 화로 높이 2.2m < 밴드 2.5m (범위 안이어도 거부)
  const r = createModuleInstance({
    id: 'torch1', kind: 'wall_torch_brazier', position: { x: 0, z: 0 },
    bottomAo: { bandHeightM: 2.5 },
  });
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes('exceeds_module_height')));
});

// --- 게이트 소켓 ---
t('castle gate requires socket, others forbid it', () => {
  const noSocket = gateSpec(); delete noSocket.gateSocket;
  assert.equal(createModuleInstance(noSocket).ok, false);
  assert.equal(createModuleInstance(wallSpec({ gateSocket: gateSocket() })).ok, false);
});
t('gate socket normalized to preview/plan, never ready', () => {
  const r = createModuleInstance(gateSpec());
  assert.equal(r.ok, true);
  const s = r.instance.gateSocket;
  assert.equal(s.bridgeRef, 'chunk_seamless_bridge');
  assert.equal(s.gateKind, 'gate');
  assert.equal(s.status, 'preview_plan');
  assert.equal(s.seamless, false);
  assert.equal(s.ready, false);
  assert.equal(s.loadState, 'not_loaded');
});
t('gate socket ready/seamless claims rejected (plan != ready)', () => {
  for (const over of [
    { seamless: true }, { ready: true }, { loadState: 'loaded' },
    { status: 'ready' }, { status: 'seamless' }, { bridgeRef: 'other_bridge' },
    { gateKind: 'bridge' },
  ]) {
    assert.equal(createModuleInstance(gateSpec({ gateSocket: gateSocket(over) })).ok, false,
      JSON.stringify(over));
  }
  // preview/plan 표기는 허용하되 출력은 preview_plan 으로 고정
  const r = createModuleInstance(gateSpec({ gateSocket: gateSocket({ status: 'preview' }) }));
  assert.equal(r.ok, true);
  assert.equal(r.instance.gateSocket.status, 'preview_plan');
  assert.equal(r.instance.gateSocket.ready, false);
});
t('gate socket direction must match gate facing', () => {
  const r = createModuleInstance(gateSpec({ gateSocket: gateSocket({ direction: 'south' }) }));
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes('direction_mismatch')));
  // 회전하면 그 방향 소켓이 맞는다
  assert.equal(createModuleInstance(gateSpec({
    rotationDeg: 180, gateSocket: gateSocket({ direction: 'south' }),
  })).ok, true);
  assert.equal(createModuleInstance(gateSpec({
    gateSocket: gateSocket({ direction: 'up' }),
  })).ok, false);
});
t('gate socket same chunk / bad ids rejected', () => {
  assert.equal(validateGateSocket(gateSocket({ toChunkId: 'field1' })).ok, false);
  assert.equal(validateGateSocket(gateSocket({ socketId: '' })).ok, false);
  assert.equal(validateGateSocket(gateSocket({ fromChunkId: 'bad id' })).ok, false);
  assert.equal(validateGateSocket(null).ok, false);
});
t('buildGateSocketPlan stays preview_plan not ready', () => {
  const inst = createModuleInstance(gateSpec()).instance;
  const r = buildGateSocketPlan(inst);
  assert.equal(r.ok, true);
  assert.equal(r.plan.status, 'preview_plan');
  assert.equal(r.plan.seamless, false);
  assert.equal(r.plan.ready, false);
  assert.equal(r.plan.loadState, 'not_loaded');
  assert.equal(r.plan.bridgeRef, 'chunk_seamless_bridge');
  assert.equal(r.plan.planFunctionRef, 'planChunkStreaming');
  assert.equal(buildGateSocketPlan(gateSocket()).ok, true);
  assert.equal(buildGateSocketPlan(wallSpec()).ok, false);
  assert.equal(buildGateSocketPlan(null).ok, false);
});
t('paired gate sockets opposite direction + crossed chunks = plan only', () => {
  const a = gateSocket();
  const b = gateSocket({
    socketId: 'castle_gate_socket_2', fromChunkId: 'castle1', toChunkId: 'field1',
    direction: 'south',
  });
  const r = planGateSocketConnection(a, b);
  assert.equal(r.ok, true);
  assert.equal(r.plan.paired, true);
  assert.equal(r.plan.seamless, false);
  assert.equal(r.plan.ready, false);
});
t('paired gate socket direction mismatch rejected', () => {
  const a = gateSocket();
  const sameDir = gateSocket({
    socketId: 's2', fromChunkId: 'castle1', toChunkId: 'field1', direction: 'north',
  });
  const r = planGateSocketConnection(a, sameDir);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes('direction_mismatch')));
  const wrongChunks = gateSocket({
    socketId: 's3', fromChunkId: 'castle1', toChunkId: 'village1', direction: 'south',
  });
  assert.equal(planGateSocketConnection(a, wrongChunks).ok, false);
});
t('paired gate socket duplicate id rejected', () => {
  const a = gateSocket();
  const b = gateSocket({ fromChunkId: 'castle1', toChunkId: 'field1', direction: 'south' });
  const r = planGateSocketConnection(a, b);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes('duplicate')));
});

// --- 전환 판정: preview_plan 은 로딩 완료가 아니다 (DOT 7860921181) ---
const singlePlan = () => buildGateSocketPlan(gateSocket()).plan;
const pairedPlan = () => planGateSocketConnection(
  gateSocket(),
  gateSocket({
    socketId: 'castle_gate_socket_2', fromChunkId: 'castle1',
    toChunkId: 'field1', direction: 'south',
  }),
).plan;
const renderConf = (over) => ({
  kind: RENDER_READY_CONFIRMATION_KIND,
  socketIds: ['castle_gate_socket_1'],
  confirmed: true,
  evidenceRef: 'render_check_1',
  ...(over || {}),
});
const collisionConf = (over) => ({
  kind: COLLISION_READY_CONFIRMATION_KIND,
  socketIds: ['castle_gate_socket_1'],
  confirmed: true,
  evidenceRef: 'collision_check_1',
  ...(over || {}),
});
const bothConf = (plan) => ({
  plan,
  renderReadyConfirmation: renderConf(),
  collisionReadyConfirmation: collisionConf(),
});

t('preview_plan alone is NOT load complete and cannot transition', () => {
  assert.equal(PREVIEW_PLAN_IS_LOAD_COMPLETE, false);
  const plan = singlePlan();
  assert.equal(plan.status, 'preview_plan');
  for (const input of [
    { plan },
    { plan, renderReadyConfirmation: null, collisionReadyConfirmation: null },
    { plan, renderReadyConfirmation: undefined, collisionReadyConfirmation: undefined },
  ]) {
    const r = evaluateGateTransition(input);
    assert.equal(r.transition.allowed, false);
    assert.equal(r.transition.previewPlanIsLoadComplete, false);
    assert.ok(r.transition.reasons.includes('render_ready_confirmation_missing'));
    assert.ok(r.transition.reasons.includes('collision_ready_confirmation_missing'));
  }
});
t('only one of render/collision confirmation blocks transition', () => {
  const plan = singlePlan();
  const onlyRender = evaluateGateTransition({ plan, renderReadyConfirmation: renderConf() });
  assert.equal(onlyRender.transition.allowed, false);
  assert.ok(onlyRender.transition.reasons.includes('collision_ready_confirmation_missing'));
  const onlyCollision = evaluateGateTransition({
    plan, collisionReadyConfirmation: collisionConf(),
  });
  assert.equal(onlyCollision.transition.allowed, false);
  assert.ok(onlyCollision.transition.reasons.includes('render_ready_confirmation_missing'));
});
t('both explicit actual confirmations allow transition, plan stays preview_plan', () => {
  const r = evaluateGateTransition(bothConf(singlePlan()));
  assert.equal(r.ok, true);
  assert.equal(r.transition.allowed, true);
  assert.equal(r.transition.planStatus, 'preview_plan');
  assert.equal(r.transition.previewPlanIsLoadComplete, false);
  assert.deepEqual(r.transition.basis, ['actual_render_ready', 'actual_collision_ready']);
  assert.ok(Object.isFrozen(r.transition));
});
t('unconfirmed (confirmed:false / missing) blocks transition', () => {
  const plan = singlePlan();
  for (const over of [{ confirmed: false }, { confirmed: undefined }]) {
    const r = evaluateGateTransition({
      plan,
      renderReadyConfirmation: renderConf(over),
      collisionReadyConfirmation: collisionConf(),
    });
    assert.equal(r.transition.allowed, false, JSON.stringify(over));
    assert.ok(r.transition.reasons.includes('render_ready_not_confirmed'));
  }
  const r2 = evaluateGateTransition({
    plan,
    renderReadyConfirmation: renderConf(),
    collisionReadyConfirmation: collisionConf({ confirmed: false }),
  });
  assert.equal(r2.transition.allowed, false);
  assert.ok(r2.transition.reasons.includes('collision_ready_not_confirmed'));
});
t('truthy bypasses and plan-as-confirmation are rejected', () => {
  const plan = singlePlan();
  for (const bad of [
    renderConf({ confirmed: 'true' }),
    renderConf({ confirmed: 1 }),
    renderConf({ kind: 'preview_plan' }),
    renderConf({ kind: 'ready' }),
    renderConf({ kind: COLLISION_READY_CONFIRMATION_KIND }),
    { status: 'preview_plan', ready: true },
    { ready: true },
    true,
    'actual_render_ready',
  ]) {
    const r = evaluateGateTransition({
      plan, renderReadyConfirmation: bad, collisionReadyConfirmation: collisionConf(),
    });
    assert.equal(r.transition.allowed, false, JSON.stringify(bad));
    assert.equal(r.ok, false, JSON.stringify(bad));
  }
  // 렌더 확인을 충돌 확인 자리에 재사용해도 차단
  const swapped = evaluateGateTransition({
    plan,
    renderReadyConfirmation: collisionConf(),
    collisionReadyConfirmation: renderConf(),
  });
  assert.equal(swapped.transition.allowed, false);
});
t('confirmation for wrong/other socket blocks transition', () => {
  const plan = singlePlan();
  for (const socketIds of [['other_socket'], [], ['castle_gate_socket_1', 'extra_socket']]) {
    const r = evaluateGateTransition({
      plan,
      renderReadyConfirmation: renderConf({ socketIds }),
      collisionReadyConfirmation: collisionConf(),
    });
    assert.equal(r.transition.allowed, false, JSON.stringify(socketIds));
    assert.ok(r.transition.reasons.includes('render_ready_confirmation_socket_mismatch'));
  }
  const dup = evaluateGateTransition({
    plan,
    renderReadyConfirmation: renderConf({
      socketIds: ['castle_gate_socket_1', 'castle_gate_socket_1'],
    }),
    collisionReadyConfirmation: collisionConf(),
  });
  assert.equal(dup.transition.allowed, false);
  assert.equal(dup.ok, false);
});
t('paired plan needs confirmations covering BOTH sockets', () => {
  const plan = pairedPlan();
  // 한쪽 소켓만 확인하면 차단 (반례)
  const partial = evaluateGateTransition(bothConf(plan));
  assert.equal(partial.transition.allowed, false);
  assert.ok(partial.transition.reasons.includes('render_ready_confirmation_socket_mismatch'));
  assert.ok(partial.transition.reasons.includes('collision_ready_confirmation_socket_mismatch'));
  const both = ['castle_gate_socket_1', 'castle_gate_socket_2'];
  const full = evaluateGateTransition({
    plan,
    renderReadyConfirmation: renderConf({ socketIds: [...both].reverse() }),
    collisionReadyConfirmation: collisionConf({ socketIds: both }),
  });
  assert.equal(full.transition.allowed, true);
});
t('forged plan claiming load complete is rejected even with confirmations', () => {
  for (const over of [
    { status: 'ready' }, { status: 'loaded' }, { seamless: true },
    { ready: true }, { loadState: 'loaded' }, { loadState: 'complete' },
    { bridgeRef: 'other_bridge' }, { sockets: [] }, { paired: true },
    { loadComplete: true }, { transitionAllowed: true },
  ]) {
    const plan = { ...JSON.parse(JSON.stringify(singlePlan())), ...over };
    const r = evaluateGateTransition(bothConf(plan));
    assert.equal(r.transition.allowed, false, JSON.stringify(over));
    assert.equal(r.ok, false, JSON.stringify(over));
    assert.equal(r.transition.previewPlanIsLoadComplete, false);
  }
  // 소켓 내부 완료 주장도 거부
  const plan = JSON.parse(JSON.stringify(singlePlan()));
  plan.sockets[0].ready = true;
  assert.equal(evaluateGateTransition(bothConf(plan)).transition.allowed, false);
  plan.sockets[0].ready = false;
  plan.sockets[0].loadState = 'loaded';
  assert.equal(evaluateGateTransition(bothConf(plan)).transition.allowed, false);
});
t('confirmation without evidenceRef / with unknown keys is rejected', () => {
  const plan = singlePlan();
  for (const bad of [
    renderConf({ evidenceRef: '' }),
    renderConf({ evidenceRef: undefined }),
    renderConf({ evidenceRef: 'bad ref!' }),
    renderConf({ verifiedBy: 'someone' }),
    renderConf({ socketIds: 'castle_gate_socket_1' }),
  ]) {
    const r = evaluateGateTransition({
      plan, renderReadyConfirmation: bad, collisionReadyConfirmation: collisionConf(),
    });
    assert.equal(r.transition.allowed, false, JSON.stringify(bad));
    assert.equal(r.ok, false, JSON.stringify(bad));
  }
});
t('transition input pollution fail-closed without throw', () => {
  const plan = singlePlan();
  for (const input of [null, undefined, 'plan', [], { plan: null }, {}]) {
    const r = evaluateGateTransition(input);
    assert.equal(r.transition.allowed, false, String(input));
    assert.equal(r.ok, false, String(input));
  }
  const evil = bothConf(plan);
  Object.defineProperty(evil, 'renderReadyConfirmation', {
    get() { throw new Error('boom'); },
  });
  const r = evaluateGateTransition(evil);
  assert.equal(r.transition.allowed, false);
  assert.equal(r.ok, false);
  const circ = bothConf(plan);
  circ.self = circ;
  assert.equal(evaluateGateTransition(circ).transition.allowed, false);
  // 입력 무변경
  const input = bothConf(singlePlan());
  const before = JSON.stringify(input);
  evaluateGateTransition(input);
  assert.equal(JSON.stringify(input), before);
});
t('plan nextSteps say preview_plan alone must not transition', () => {
  const plan = singlePlan();
  assert.ok(plan.nextSteps.includes('preview_plan_alone_is_not_load_complete_do_not_transition'));
  assert.ok(UNVERIFIED.includes('preview_plan_is_not_load_complete'));
});

// --- 레이아웃 ---
t('layout of gate + wall + arch + roof + torch', () => {
  const r = validateKitLayout([
    gateSpec(),
    wallSpec(),
    { id: 'arch1', kind: 'gothic_arch', position: { x: 12, z: 0 } },
    { id: 'roof1', kind: 'tile_roof', position: { x: 16, z: 0 } },
    { id: 'torch1', kind: 'wall_torch_brazier', position: { x: 20, z: 0 } },
  ]);
  assert.equal(r.ok, true);
  assert.equal(r.instances.length, 5);
});
t('layout duplicate instance id rejected', () => {
  const r = validateKitLayout([wallSpec(), wallSpec({ position: { x: 12, z: 0 } })]);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes('duplicate_id')));
});
t('layout duplicate gate socket rejected', () => {
  const r = validateKitLayout([
    gateSpec(),
    gateSpec({ id: 'gate2', position: { x: 16, z: 0 } }),
  ]);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes('gate_socket_duplicate')));
});
t('layout cell overlap rejected (incl. gate 2-cell footprint)', () => {
  const r = validateKitLayout([gateSpec(), wallSpec({ position: { x: 4, z: 0 } })]);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes('cell_overlap')));
  assert.equal(validateKitLayout([]).ok, false);
  assert.equal(validateKitLayout(null).ok, false);
  assert.equal(validateKitLayout([wallSpec({ position: { x: 2, z: 0 } })]).ok, false);
});
t('layout accepts normalized instances and revalidates them', () => {
  const inst = createModuleInstance(gateSpec()).instance;
  assert.equal(validateKitLayout([inst, wallSpec()]).ok, true);
  const forged = JSON.parse(JSON.stringify(inst));
  forged.gateSocket.seamless = true;
  assert.equal(validateKitLayout([forged]).ok, false);
  assert.equal(validateModuleInstance(forged).ok, false);
});
t('validateModuleInstance round-trip and facing forgery', () => {
  const inst = createModuleInstance(wallSpec()).instance;
  assert.equal(validateModuleInstance(inst).ok, true);
  const forged = JSON.parse(JSON.stringify(inst));
  forged.facing = 'south';
  assert.equal(validateModuleInstance(forged).ok, false);
  const forgedY = JSON.parse(JSON.stringify(inst));
  forgedY.originY = 3;
  assert.equal(validateModuleInstance(forgedY).ok, false);
});

// --- 불변성/오염 입력 ---
t('returns are deep-frozen copies, input unmutated', () => {
  const spec = gateSpec({ bottomAo: { moss: 0.5 } });
  const before = JSON.stringify(spec);
  const r = createModuleInstance(spec);
  assert.equal(JSON.stringify(spec), before);
  assert.ok(Object.isFrozen(r));
  assert.ok(Object.isFrozen(r.instance));
  assert.ok(Object.isFrozen(r.instance.parts));
  assert.ok(Object.isFrozen(r.instance.parts[0]));
  assert.ok(Object.isFrozen(r.instance.gateSocket));
  assert.ok(Object.isFrozen(r.instance.bottomAo));
  const def = getModuleDefinition('castle_wall');
  assert.ok(Object.isFrozen(def.definition.parts[0]));
  assert.notEqual(def.definition, getModuleDefinition('castle_wall').definition);
});
t('circular / polluted input fail-closed without throw', () => {
  const circ = wallSpec(); circ.self = circ;
  assert.equal(createModuleInstance(circ).ok, false);
  const circPos = wallSpec(); circPos.position.self = circPos.position;
  assert.equal(createModuleInstance(circPos).ok, false);
  const evil = wallSpec();
  Object.defineProperty(evil, 'kind', { get() { throw new Error('boom'); } });
  assert.equal(createModuleInstance(evil).ok, false);
  assert.equal(validateKitLayout([circ]).ok, false);
  assert.equal(snapPointToGrid(circPos.position).ok, false);
});
t('deterministic: same input same output', () => {
  assert.deepEqual(
    createModuleInstance(gateSpec()),
    createModuleInstance(gateSpec()),
  );
  assert.deepEqual(snapPointToGrid({ x: -6, z: 6 }), snapPointToGrid({ x: -6, z: 6 }));
});
t('unverified limitations are explicit', () => {
  assert.ok(UNVERIFIED.includes('actual_render_unverified'));
  assert.ok(UNVERIFIED.includes('actual_chunk_loading_unverified'));
  assert.ok(UNVERIFIED.includes('gate_socket_is_preview_plan_not_ready'));
  assert.ok(MODULE_KINDS.includes('wall_torch_brazier'));
});

// --- 소스 가드 ---
t('source guard: pure module, no import/PBR/DOM/random/clock/IO', () => {
  const src = readFileSync(new URL('../src/castle_wall_kit.js', import.meta.url), 'utf8');
  for (const banned of [
    'Math.random', 'document.', 'window.', 'localStorage', 'Date.now', 'new Date',
    'fetch(', 'import ', 'import(', 'require(',
    // EE2 PBR 수치 복제 금지
    'roughness', 'metalness', 'wetMask', 'aoStrength', 'rimPower',
  ]) {
    assert.ok(!src.includes(banned), banned);
  }
  // EE1/EE2 는 문자열 참조로만 등장
  assert.ok(src.includes("'chunk_seamless_bridge'"));
  assert.ok(src.includes("'ANCIENT_STONE'"));
});

console.log(`castle_wall_kit: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
