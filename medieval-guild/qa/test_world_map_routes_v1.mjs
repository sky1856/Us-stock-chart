import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const W = createRequire(import.meta.url)('../modules/world_map_routes_v1.js');
const results = [];
const test = (name, fn) => { try { fn(); results.push({ name, pass: true }); } catch (e) { results.push({ name, pass: false, error: String(e.message || e) }); } };

test('그래프: 노드10·간선13·비용 파생 정합·이웃 정렬', () => {
  assert.equal(W.listNodes().length, 10);
  assert.equal(W.listEdges().length, 13);
  for (const e of W.listEdges()) {
    assert.equal(e.cost, Math.floor((e.distance * W.TERRAIN_BP[e.terrain]) / 100) + e.danger * 10);
    assert.ok(e.danger >= 0 && e.danger <= 10);
  }
  assert.deepEqual(W.neighbors('hometown').map((n) => n.to), ['ash_village', 'ember_forest']);
  assert.equal(W.neighbors('nope'), null);
});
test('경로: hometown→fortress_gate 최단 74/거리14', () => {
  const r = W.findRoute({ from: 'hometown', to: 'fortress_gate' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.path, ['hometown', 'ash_village', 'pilgrim_shrine', 'fortress_gate']);
  assert.equal(r.totalCost, 74); assert.equal(r.totalDistance, 14);
  assert.equal(r.travelTicks, 28); assert.equal(r.suppliesEstimate, 5); assert.equal(r.maxLegDanger, 3);
});
test('경로: hometown→abyss_mouth 182, 구간 합=총합', () => {
  const r = W.findRoute({ from: 'hometown', to: 'abyss_mouth' });
  assert.equal(r.totalCost, 182);
  assert.equal(r.legs.reduce((s, l) => s + l.cost, 0), r.totalCost);
  assert.equal(r.legs.length, r.path.length - 1);
});
test('경로: 동일 노드 0비용, 미지 노드 거부', () => {
  const r = W.findRoute({ from: 'hometown', to: 'hometown' });
  assert.deepEqual([r.ok, r.totalCost, r.path], [true, 0, ['hometown']]);
  assert.equal(W.findRoute({ from: 'hometown', to: 'nope' }).reason, 'unknown-node');
});
test('경로 제약: maxDanger/avoidTerrains/미해금 중간노드', () => {
  assert.equal(W.findRoute({ from: 'hometown', to: 'abyss_mouth', maxDanger: 7 }).reason, 'no-route');
  const noRoad = W.findRoute({ from: 'hometown', to: 'fortress_gate', avoidTerrains: ['road'] });
  assert.equal(noRoad.ok, true);
  assert.ok(noRoad.legs.every((l) => l.terrain !== 'road'));
  const locked = W.findRoute({ from: 'hometown', to: 'fortress_gate', unlockedNodeIds: ['hometown', 'fortress_gate'] });
  assert.equal(locked.reason, 'no-route');
  assert.equal(W.findRoute({ from: 'hometown', to: 'fortress_gate', maxDanger: 99 }).reason, 'invalid-max-danger');
  assert.equal(W.findRoute({ from: 'hometown', to: 'fortress_gate', avoidTerrains: ['lava'] }).reason, 'invalid-avoid-terrains');
  assert.equal(W.findRoute({ from: 'hometown', to: 'fortress_gate', unlockedNodeIds: ['hometown', 'hometown'] }).reason, 'invalid-unlocked');
});
test('원장 키 거부(보급 차감 없음)', () => {
  assert.equal(W.findRoute({ from: 'hometown', to: 'ash_village', supplies: 3 }).reason, 'supply-ledger-forbidden');
  assert.equal(W.createState({ gold: 1 }).reason, 'supply-ledger-forbidden');
});
test('이동: 인접만, 첫 방문 기록, 재방문 중복 없음', () => {
  let s = W.createState().state;
  assert.equal(s.currentNodeId, 'hometown');
  assert.equal(W.moveTo(s, { to: 'fortress_gate' }).reason, 'not-adjacent');
  assert.equal(W.moveTo(s, { to: 'hometown' }).reason, 'already-there');
  const m1 = W.moveTo(s, { to: 'ash_village' });
  assert.equal(m1.info.firstVisit, true); s = m1.state;
  s = W.moveTo(s, { to: 'hometown' }).state;
  const m3 = W.moveTo(s, { to: 'ash_village' });
  assert.equal(m3.info.firstVisit, false);
  assert.deepEqual(m3.state.visitedNodeIds, ['ash_village', 'hometown']);
  assert.equal(m3.state.moveCount, 3);
});
test('이동: 잠긴 노드 거부, 경로 따라 장거리 이동', () => {
  const s = W.createState().state;
  assert.equal(W.moveTo(s, { to: 'ash_village', unlockedNodeIds: ['hometown'] }).reason, 'node-locked');
  const route = W.findRoute({ from: 'hometown', to: 'fortress_gate' });
  let cur = s;
  for (const next of route.path.slice(1)) cur = W.moveTo(cur, { to: next }).state;
  assert.equal(cur.currentNodeId, 'fortress_gate');
  assert.equal(cur.moveCount, 3);
});
test('요약: 탐험률 bp', () => {
  let s = W.createState().state;
  s = W.moveTo(s, { to: 'ash_village' }).state;
  const sum = W.getSummary(s);
  assert.equal(sum.visitedCount, 2); assert.equal(sum.explorationBasisPoints, 2000);
});
test('스냅샷 복원 + 위조 거부(현재노드 미방문/이동횟수 모순/정렬)', () => {
  let s = W.moveTo(W.createState().state, { to: 'ash_village' }).state;
  const snap = W.snapshotState(s).snapshot;
  assert.deepEqual(W.restoreState(JSON.parse(JSON.stringify(snap))).state, s);
  const f1 = JSON.parse(JSON.stringify(snap)); f1.currentNodeId = 'salt_mine';
  assert.equal(W.restoreState(f1).ok, false);
  const f2 = JSON.parse(JSON.stringify(snap)); f2.moveCount = 0;
  assert.equal(W.restoreState(f2).ok, false);
  const f3 = JSON.parse(JSON.stringify(snap)); f3.visitedNodeIds.reverse();
  assert.equal(W.restoreState(f3).ok, false);
  const f4 = JSON.parse(JSON.stringify(snap)); f4.visitedNodeIds = ['ash_village', 'ash_village', 'hometown'];
  assert.equal(W.restoreState(f4).ok, false);
});
test('fail-closed: 손상 state/getter, 입력 무변형·동결·결정론', () => {
  assert.equal(W.moveTo(null, { to: 'ash_village' }).state, null);
  const evil = {}; Object.defineProperty(evil, 'from', { enumerable: true, get() { throw new Error('x'); } });
  assert.equal(W.findRoute(evil).ok, false);
  const s = W.createState().state;
  const r = W.moveTo(s, { to: 'ash_village' });
  assert.equal(s.currentNodeId, 'hometown'); assert.equal(Object.isFrozen(r.state), true);
  assert.deepEqual(W.findRoute({ from: 'hometown', to: 'abyss_mouth' }), W.findRoute({ from: 'hometown', to: 'abyss_mouth' }));
});

test('mounted: 속도 x2로 틱 절반, 비용/위험/보급 불변, 잘못된 mode 거부', () => {
  const foot = W.findRoute({ from: 'hometown', to: 'fortress_gate' });
  const mounted = W.findRoute({ from: 'hometown', to: 'fortress_gate', mode: 'mounted' });
  assert.equal(foot.mode, 'foot'); assert.equal(foot.travelTicks, 28);
  assert.equal(mounted.mode, 'mounted'); assert.equal(mounted.speedMultiplier, 2);
  assert.equal(mounted.travelTicks, 14);
  assert.equal(mounted.totalCost, foot.totalCost);
  assert.equal(mounted.totalDanger, foot.totalDanger);
  assert.equal(mounted.suppliesEstimate, foot.suppliesEstimate);
  assert.deepEqual(mounted.path, foot.path);
  assert.equal(mounted.legs.reduce((sum, l) => sum + l.travelTicks, 0), 14);
  assert.equal(W.findRoute({ from: 'hometown', to: 'ash_village', mode: 'fly' }).reason, 'invalid-mode');
  assert.equal(W.neighbors('hometown', 'mounted')[0].travelTicks, 3); // 거리3
  assert.equal(W.neighbors('hometown', 'fly'), null);
  assert.equal(W.moveTo(W.createState().state, { to: 'ash_village', mode: 'fly' }).reason, 'invalid-mode');
});
test('미리보기/실행 분리: preview는 무변경, execute만 전진', () => {
  const s = W.createState().state;
  const pv = W.previewRoute(s, { to: 'fortress_gate', mode: 'mounted' });
  assert.equal(pv.ok, true); assert.equal(pv.state, s);
  assert.equal(pv.info.preview, true); assert.equal(pv.info.executed, false);
  assert.equal(pv.info.travelTicks, 14);
  assert.equal(s.currentNodeId, 'hometown'); assert.equal(s.moveCount, 0);
  const ex = W.executeRoute(s, { to: 'fortress_gate', mode: 'mounted', expectedPath: pv.info.path });
  assert.equal(ex.ok, true);
  assert.equal(ex.info.preview, false); assert.equal(ex.info.executed, true);
  assert.equal(ex.info.travelTicks, 14);
  assert.equal(ex.state.currentNodeId, 'fortress_gate');
  assert.equal(ex.state.moveCount, 3);
  assert.deepEqual(ex.state.visitedNodeIds, ['ash_village', 'fortress_gate', 'hometown', 'pilgrim_shrine']);
  assert.deepEqual(ex.info.newlyVisited, ['ash_village', 'pilgrim_shrine', 'fortress_gate']);
  assert.equal(s.currentNodeId, 'hometown'); // 입력 무변형
  const route = W.findRoute({ from: 'hometown', to: 'ash_village' });
  assert.equal(route.preview, true); assert.equal(route.executed, false);
});
test('실행 거부: stale 미리보기/잠긴 목적지/경로없음/이미 도착, 무변경', () => {
  const s = W.createState().state;
  const stale = W.executeRoute(s, { to: 'fortress_gate', expectedPath: ['hometown', 'ember_forest', 'pilgrim_shrine', 'fortress_gate'] });
  assert.equal(stale.reason, 'route-preview-stale'); assert.equal(stale.state, s);
  assert.equal(W.previewRoute(s, { to: 'ash_village', unlockedNodeIds: ['hometown'] }).reason, 'node-locked');
  assert.equal(W.executeRoute(s, { to: 'ash_village', unlockedNodeIds: ['hometown'] }).reason, 'node-locked');
  const noRoute = W.executeRoute(s, { to: 'abyss_mouth', maxDanger: 7 });
  assert.equal(noRoute.reason, 'no-route'); assert.equal(noRoute.state, s);
  assert.equal(W.executeRoute(s, { to: 'hometown' }).reason, 'already-there');
  assert.equal(W.previewRoute(s, { to: 'hometown' }).info.travelTicks, 0);
  assert.equal(s.moveCount, 0);
});
test('moveTo mounted: 1칸 실행 틱 절반 + executed 표시', () => {
  const s = W.createState().state;
  const foot = W.moveTo(s, { to: 'ash_village' });
  const mounted = W.moveTo(s, { to: 'ash_village', mode: 'mounted' });
  assert.equal(foot.info.travelTicks, 6); assert.equal(mounted.info.travelTicks, 3);
  assert.equal(mounted.info.executed, true); assert.equal(mounted.info.preview, false);
  assert.deepEqual(mounted.state, foot.state); // mode는 state에 저장되지 않음
});
const failed = results.filter((r) => !r.pass);
if (process.argv.includes('--json')) console.log(JSON.stringify({ module: W.MODULE_ID, results }));
else { for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.error ? ' :: ' + r.error : ''}`); console.log(`${results.length - failed.length}/${results.length} passed`); }
process.exit(failed.length ? 1 : 0);
