// test_chunk_seamless_bridge.js — EE1 QA. 실행: node medieval-guild/qa/test_chunk_seamless_bridge.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  validateChunkWorld, createInitialState, planChunkStreaming, applyGateTransition,
  MAX_ACTIVE_CHUNKS,
} from '../src/chunk_seamless_bridge.js';

let pass = 0; let fail = 0;
function t(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`); }
}

// 마을(x -100..0) - 필드(0..200) - 성(200..320), 경계 겹침 구간 포함.
function worldSpec() {
  return {
    chunks: [
      { id: 'village1', kind: 'village', act: 1, zoneId: 'zone_village',
        bounds: { minX: -100, maxX: 10, minZ: -50, maxZ: 50 }, neighbors: ['field1'] },
      { id: 'field1', kind: 'field', act: 1, zoneId: 'zone_field',
        bounds: { minX: 0, maxX: 210, minZ: -80, maxZ: 80 }, neighbors: ['village1', 'castle1'] },
      { id: 'castle1', kind: 'castle', act: 2, zoneId: 'zone_castle',
        bounds: { minX: 200, maxX: 320, minZ: -50, maxZ: 50 }, neighbors: ['field1', 'field2'] },
      { id: 'field2', kind: 'field', act: 2, zoneId: 'zone_field2',
        bounds: { minX: 310, maxX: 500, minZ: -80, maxZ: 80 }, neighbors: ['castle1'] },
    ],
    gates: [
      { id: 'village_gate', kind: 'gate', fromChunkId: 'village1', toChunkId: 'field1',
        bounds: { minX: -5, maxX: 15, minZ: -6, maxZ: 6 } },
      { id: 'castle_bridge', kind: 'bridge', fromChunkId: 'field1', toChunkId: 'castle1',
        bounds: { minX: 195, maxX: 215, minZ: -4, maxZ: 4 } },
      // castle1 <-> field2 는 게이트 없는 열린 경계
    ],
  };
}
const W = () => validateChunkWorld(worldSpec()).world;

// --- 월드 검증 ---
t('valid world', () => { assert.equal(validateChunkWorld(worldSpec()).ok, true); });
t('duplicate chunk id rejected', () => {
  const s = worldSpec(); s.chunks.push({ ...s.chunks[0] });
  assert.equal(validateChunkWorld(s).ok, false);
});
t('asymmetric neighbors rejected', () => {
  const s = worldSpec(); s.chunks[1].neighbors = ['castle1'];
  assert.equal(validateChunkWorld(s).ok, false);
});
t('unknown neighbor rejected', () => {
  const s = worldSpec(); s.chunks[0].neighbors = ['ghost'];
  assert.equal(validateChunkWorld(s).ok, false);
});
t('bad kind/act/bounds rejected', () => {
  for (const mut of [
    (s) => { s.chunks[0].kind = 'dungeon'; },
    (s) => { s.chunks[0].act = 0; },
    (s) => { s.chunks[0].act = 1.5; },
    (s) => { s.chunks[0].bounds.minX = 999; },
    (s) => { s.chunks[0].bounds.maxX = NaN; },
  ]) { const s = worldSpec(); mut(s); assert.equal(validateChunkWorld(s).ok, false); }
});
t('gate detached / non-neighbor rejected', () => {
  const s = worldSpec(); s.gates[0].bounds = { minX: 900, maxX: 910, minZ: 0, maxZ: 5 };
  assert.equal(validateChunkWorld(s).ok, false);
  const s2 = worldSpec(); s2.gates[0].toChunkId = 'castle1';
  assert.equal(validateChunkWorld(s2).ok, false);
});
t('polluted world inputs no throw', () => {
  for (const v of [null, 42, 'x', [], { chunks: 'x' }, { chunks: [null] }, { chunks: [] }]) {
    assert.equal(validateChunkWorld(v).ok, false);
  }
});

// --- 스폰 / preload 캡 ---
t('spawn in village preloads field only, total <=3', () => {
  const p = createInitialState(W(), { x: -50, z: 0 });
  assert.equal(p.ok, true);
  assert.equal(p.activeChunkId, 'village1');
  assert.deepEqual(p.preloadChunkIds, ['field1']);
  assert.ok(p.loadedChunkIds.length <= MAX_ACTIVE_CHUNKS);
  assert.equal(p.act, 1); assert.equal(p.zoneId, 'zone_village');
});
t('spawn in field preloads both neighbors (total 3)', () => {
  const p = createInitialState(W(), { x: 100, z: 0 });
  assert.equal(p.activeChunkId, 'field1');
  assert.equal(p.loadedChunkIds.length, 3);
  assert.deepEqual(new Set(p.preloadChunkIds), new Set(['village1', 'castle1']));
});
t('heading prefers forward preload when cap=2', () => {
  const p = planChunkStreaming(W(), null, { x: 100, z: 0 },
    { heading: { dx: 1, dz: 0 }, maxActiveChunks: 2 });
  assert.deepEqual(p.preloadChunkIds, ['castle1']);
  const back = planChunkStreaming(W(), null, { x: 100, z: 0 },
    { heading: { dx: -1, dz: 0 }, maxActiveChunks: 2 });
  assert.deepEqual(back.preloadChunkIds, ['village1']);
});
t('maxActiveChunks >3 clamped to 3, invalid rejected', () => {
  const p = planChunkStreaming(W(), null, { x: 100, z: 0 }, { maxActiveChunks: 99 });
  assert.ok(p.loadedChunkIds.length <= 3);
  assert.equal(planChunkStreaming(W(), null, { x: 100, z: 0 }, { maxActiveChunks: 0 }).ok, false);
  assert.equal(planChunkStreaming(W(), null, { x: 100, z: 0 }, { maxActiveChunks: '3' }).ok, false);
});
t('outside world fail-closed', () => {
  const p = createInitialState(W(), { x: 9999, z: 0 });
  assert.equal(p.ok, false); assert.deepEqual(p.loadChunkIds, []); assert.deepEqual(p.unloadChunkIds, []);
});

// --- 게이트 전이 ---
function atVillageGate() {
  const s0 = createInitialState(W(), { x: -50, z: 0 }).state;
  return planChunkStreaming(W(), s0, { x: -2, z: 0 }); // 게이트 안, 중심(5) 전
}
t('inside gate before center: no transition yet', () => {
  const p = atVillageGate();
  assert.equal(p.activeChunkId, 'village1'); assert.equal(p.transition, null);
});
t('gate crossing village->field seamless (was preloaded)', () => {
  const p = planChunkStreaming(W(), atVillageGate().state, { x: 8, z: 0 });
  assert.equal(p.activeChunkId, 'field1');
  assert.equal(p.transition.gateId, 'village_gate');
  assert.equal(p.transition.seamless, true);
  assert.equal(p.loadingScreen, false);
  assert.equal(p.transition.direction, 'forward');
  assert.equal(p.zoneId, 'zone_field');
  assert.ok(p.loadedChunkIds.length <= 3);
});
t('bridge crossing field->castle syncs act 1->2', () => {
  let s = createInitialState(W(), { x: 100, z: 0 }).state;
  s = planChunkStreaming(W(), s, { x: 198, z: 0 }).state;
  const p = planChunkStreaming(W(), s, { x: 208, z: 0 });
  assert.equal(p.activeChunkId, 'castle1');
  assert.equal(p.act, 2); assert.equal(p.zoneId, 'zone_castle');
  assert.equal(p.transition.actChanged, true);
  assert.equal(p.transition.gateKind, 'bridge');
  // 지나온 마을은 이미 언로드됐고, 필드는 뒤쪽 preload 로 남거나 언로드 지시 대상
  assert.ok(!p.loadedChunkIds.includes('village1'));
});
t('behind chunk unloaded after advancing', () => {
  let s = createInitialState(W(), { x: 100, z: 0 }).state; // village+field+castle loaded
  assert.ok(s.loadedChunkIds.includes('village1'));
  s = planChunkStreaming(W(), s, { x: 198, z: 0 }).state;
  const p = planChunkStreaming(W(), s, { x: 208, z: 0 },
    { heading: { dx: 1, dz: 0 }, maxActiveChunks: 2 });
  assert.equal(p.activeChunkId, 'castle1');
  assert.deepEqual(p.loadedChunkIds, ['castle1', 'field2']);
  assert.ok(p.unloadChunkIds.includes('field1'));
  assert.equal(p.unload.find((u) => u.chunkId === 'field1').reason, 'behind');
});
t('wall bypass outside gate blocked, active held', () => {
  const s = createInitialState(W(), { x: -50, z: 0 }).state;
  const p = planChunkStreaming(W(), s, { x: 50, z: 40 }); // 성문 밖으로 필드 진입
  assert.equal(p.ok, true);
  assert.equal(p.activeChunkId, 'village1');
  assert.equal(p.blocked.reason, 'gate_required');
  assert.equal(p.blocked.attemptedChunkId, 'field1');
  assert.equal(p.transition, null);
  // 반복 호출 멱등: 계속 차단, 전이 없음
  const p2 = planChunkStreaming(W(), p.state, { x: 60, z: 40 });
  assert.equal(p2.activeChunkId, 'village1'); assert.equal(p2.transition, null);
});
t('fast movement tunneling through gate still transitions', () => {
  const s = createInitialState(W(), { x: -20, z: 0 }).state;
  const p = planChunkStreaming(W(), s, { x: 40, z: 0 }); // 게이트 영역을 한 번에 건넘
  assert.equal(p.activeChunkId, 'field1');
  assert.equal(p.transition.gateId, 'village_gate');
});
t('teleport to non-adjacent chunk fail-closed, state unchanged', () => {
  const s = createInitialState(W(), { x: -50, z: 0 }).state;
  const p = planChunkStreaming(W(), s, { x: 260, z: 0 });
  assert.equal(p.ok, false); assert.equal(p.reason, 'not_adjacent');
  assert.deepEqual(p.state, s);
  assert.deepEqual(p.unloadChunkIds, []);
});
t('open border (no gate) castle->field2 transitions', () => {
  const s = createInitialState(W(), { x: 260, z: 0 }).state;
  const p = planChunkStreaming(W(), s, { x: 320, z: 0 });
  assert.equal(p.activeChunkId, 'field2');
  assert.equal(p.transition.gateId, null);
});
t('backward gate crossing field->village', () => {
  let s = createInitialState(W(), { x: 50, z: 0 }).state;
  s = planChunkStreaming(W(), s, { x: 8, z: 0 }).state;
  const p = planChunkStreaming(W(), s, { x: -2, z: 0 });
  assert.equal(p.activeChunkId, 'village1');
  assert.equal(p.transition.direction, 'backward');
  assert.equal(p.zoneId, 'zone_village');
});
t('one-way gate blocks reverse', () => {
  const spec = worldSpec(); spec.gates[0].bidirectional = false;
  const w = validateChunkWorld(spec).world;
  const s = createInitialState(w, { x: 50, z: 0 }).state;
  const p = planChunkStreaming(w, s, { x: -20, z: 0 });
  assert.equal(p.activeChunkId, 'field1');
  assert.equal(p.blocked.reason, 'gate_required');
});
t('not preloaded gate arrival is honest loadingRequired', () => {
  // cap=1 로 마을만 로드된 상태(필드 preload 없음)에서 게이트 통과
  const s = planChunkStreaming(W(), null, { x: -20, z: 0 }, { maxActiveChunks: 1 }).state;
  assert.deepEqual(s.loadedChunkIds, ['village1']);
  const p = planChunkStreaming(W(), s, { x: 8, z: 0 });
  assert.equal(p.activeChunkId, 'field1');
  assert.equal(p.transition.seamless, false);
  assert.equal(p.loadingScreen, true);
  assert.ok(p.loadChunkIds.includes('field1'));
});

// --- 멱등 / 재전송 ---
t('steady plan idempotent: no load/unload/transition on repeat', () => {
  const s = createInitialState(W(), { x: 100, z: 0 }).state;
  const p1 = planChunkStreaming(W(), s, { x: 100, z: 0 });
  assert.deepEqual(p1.loadChunkIds, []); assert.deepEqual(p1.unloadChunkIds, []);
  assert.equal(p1.transition, null);
  const p2 = planChunkStreaming(W(), p1.state, { x: 100, z: 0 });
  assert.deepEqual(p2.state, p1.state);
});
t('same transition retransmitted via applyGateTransition is duplicate no-op', () => {
  const before = atVillageGate().state;
  const p = planChunkStreaming(W(), before, { x: 8, z: 0 });
  const dup = applyGateTransition(W(), p.state, p.transition);
  assert.equal(dup.ok, true); assert.equal(dup.duplicate, true);
  assert.equal(dup.state.activeChunkId, 'field1');
  assert.equal(dup.state.transitionSeq, p.state.transitionSeq);
  assert.deepEqual(dup.loadChunkIds, []);
});
t('applyGateTransition fresh / stale / seq-gap', () => {
  const before = atVillageGate().state;
  const p = planChunkStreaming(W(), before, { x: 8, z: 0 });
  const applied = applyGateTransition(W(), before, p.transition);
  assert.equal(applied.ok, true); assert.equal(applied.state.activeChunkId, 'field1');
  assert.equal(applyGateTransition(W(), before, { ...p.transition, seq: 99 }).ok, false);
  assert.equal(applyGateTransition(W(), before, { ...p.transition, fromChunkId: 'castle1' }).ok, false);
  assert.equal(applyGateTransition(W(), before, null).ok, false);
  assert.equal(applyGateTransition(W(), before, { transitionId: 1 }).ok, false);
});
t('deterministic: identical inputs identical outputs', () => {
  const s = createInitialState(W(), { x: 100, z: 0 }).state;
  const a = planChunkStreaming(W(), s, { x: 150, z: 10 }, { heading: { dx: 1, dz: 1 } });
  const b = planChunkStreaming(W(), s, { x: 150, z: 10 }, { heading: { dx: 1, dz: 1 } });
  assert.deepEqual(a, b);
});

// --- 오염 입력 fail-closed / 무예외 ---
t('polluted player/state/options rejected without throw, state preserved', () => {
  const s = createInitialState(W(), { x: -50, z: 0 }).state;
  for (const player of [null, {}, { x: NaN, z: 0 }, { x: Infinity, z: 0 }, { x: '0', z: 0 }]) {
    const p = planChunkStreaming(W(), s, player);
    assert.equal(p.ok, false); assert.deepEqual(p.state, s); assert.deepEqual(p.unloadChunkIds, []);
  }
  for (const badState of [
    { activeChunkId: 'ghost', loadedChunkIds: [] },
    { activeChunkId: 'village1', loadedChunkIds: ['village1', 'village1'] },
    { activeChunkId: 'village1', loadedChunkIds: ['field1'] },
    { activeChunkId: 'village1', loadedChunkIds: ['village1', 'field1', 'castle1', 'field2'] },
    { activeChunkId: 'village1', loadedChunkIds: 'village1' },
    { version: 99, activeChunkId: 'village1', loadedChunkIds: ['village1'] },
    'state', 42, [],
  ]) {
    assert.equal(planChunkStreaming(W(), badState, { x: -50, z: 0 }).ok, false);
  }
  assert.equal(planChunkStreaming(W(), s, { x: -50, z: 0 }, { heading: { dx: NaN, dz: 0 } }).ok, false);
  assert.equal(planChunkStreaming(null, s, { x: 0, z: 0 }).ok, false);
});
t('act/zone mismatch in state resynced from active chunk', () => {
  const s = createInitialState(W(), { x: -50, z: 0 }).state;
  const polluted = { ...s, act: 99, zoneId: 'zone_castle' };
  const p = planChunkStreaming(W(), polluted, { x: -50, z: 0 });
  assert.equal(p.ok, true); assert.equal(p.state.act, 1); assert.equal(p.state.zoneId, 'zone_village');
});
t('frozen inputs not mutated', () => {
  const spec = worldSpec();
  const freeze = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
  const w = validateChunkWorld(freeze(spec)).world;
  const s = freeze(createInitialState(w, { x: -50, z: 0 }).state);
  const p = planChunkStreaming(w, s, freeze({ x: 8, z: 0 }));
  assert.equal(p.ok, true);
});
t('returned state mutation does not leak into next plan', () => {
  const p1 = createInitialState(W(), { x: 100, z: 0 });
  p1.state.loadedChunkIds.push('ghost');
  assert.equal(planChunkStreaming(W(), p1.state, { x: 100, z: 0 }).ok, false);
});

// --- 소수 은화 보존 ---
t('fractional silver preserved exactly through transitions', () => {
  const s = createInitialState(W(), { x: -20, z: 0 }, { silver: '12.340' }).state;
  assert.equal(s.silver, '12.340');
  const p = planChunkStreaming(W(), s, { x: 8, z: 0 });
  assert.equal(p.state.silver, '12.340');
  const dup = applyGateTransition(W(), p.state, p.transition);
  assert.equal(dup.state.silver, '12.340');
});
t('silver mismatch / polluted silver rejected', () => {
  const s = createInitialState(W(), { x: -20, z: 0 }, { silver: '0.1' }).state;
  assert.equal(planChunkStreaming(W(), s, { x: -20, z: 0 }, { silver: '0.2' }).ok, false);
  assert.equal(createInitialState(W(), { x: -20, z: 0 }, { silver: '-1' }).ok, false);
  assert.equal(createInitialState(W(), { x: -20, z: 0 }, { silver: '1e3' }).ok, false);
  assert.equal(createInitialState(W(), { x: -20, z: 0 }, { silver: NaN }).ok, false);
});

t('forged transition gate/id rejected', () => {
  const before = atVillageGate().state;
  const p = planChunkStreaming(W(), before, { x: 8, z: 0 });
  assert.equal(applyGateTransition(W(), before, { ...p.transition, gateId: 'castle_bridge' }).ok, false);
  assert.equal(applyGateTransition(W(), before, { ...p.transition, gateId: null }).ok, false);
  assert.equal(applyGateTransition(W(), before, { ...p.transition, transitionId: 'forged' }).ok, false);
});
t('circular polluted input no throw', () => {
  const s = createInitialState(W(), { x: -50, z: 0 }).state;
  const circ = { ...s }; circ.self = circ;
  const p = planChunkStreaming(W(), circ, { x: NaN, z: 0 });
  assert.equal(p.ok, false);
  const circPlayer = { x: 0, z: 0 }; circPlayer.self = circPlayer;
  assert.equal(planChunkStreaming(W(), s, circPlayer).ok, true);
});

// --- 소스 가드 ---
t('source guard: no DOM/random/clock/storage', () => {
  const src = readFileSync(new URL('../src/chunk_seamless_bridge.js', import.meta.url), 'utf8');
  for (const banned of ['Math.random', 'document.', 'window.', 'localStorage', 'Date.now', 'new Date', 'fetch(']) {
    assert.ok(!src.includes(banned), banned);
  }
});

console.log(`chunk_seamless_bridge: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
