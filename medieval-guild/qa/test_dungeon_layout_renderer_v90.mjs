// test_dungeon_layout_renderer_v90.mjs — Node 실행: node qa/test_dungeon_layout_renderer_v90.mjs
// 원본 레이아웃은 로컬 배치(../../../dungeon_layout_v90.js) 기준. 통합 시 경로만 조정.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as layoutApi from '../src/dungeon/dungeon_layout_v90.js';
import {
  BLOCK_META, buildRenderPlan, planCutaway, filterSilhouetteCandidates,
  planSilhouettes, moveWithSweptCollision, createDungeonLayoutRenderer,
} from '../src/dungeon/dungeon_layout_renderer_v90.js';

let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; console.log(`  ok ${n} - ${msg}`); };
const eq = (a, b, msg) => { assert.equal(a, b, `${msg} (${a} !== ${b})`); n++; console.log(`  ok ${n} - ${msg}`); };

// ── import 0 / BLOCK_META
const src = readFileSync(new URL('../src/dungeon/dungeon_layout_renderer_v90.js', import.meta.url), 'utf8');
ok(!/^\s*import\s/m.test(src), '렌더러 정적 import 0 (THREE 주입)');
eq(BLOCK_META.id, 'dungeon_layout_renderer_v90', 'BLOCK_META.id');
ok(BLOCK_META.pureExports.includes('moveWithSweptCollision'), 'BLOCK_META 순수 함수 목록');

// ── 계획: 3층 전부 카운트 일치 + cutawayRole 반투명
for (const f of [1, 2, 3]) {
  const L = layoutApi.getFloorLayout(f);
  const plan = buildRenderPlan(L);
  eq(plan.walls.length, L.colliders.length, `${f}층 벽 = colliders (${L.colliders.length})`);
  eq(plan.pillars.length, L.pillars.length, `${f}층 기둥 수`);
  eq(plan.arches.length, L.arches.length, `${f}층 아치 수`);
  ok(plan.arches.every((a) => a.parts.length === 4), `${f}층 아치 = 기둥2+인방+키스톤`);
  const rectRooms = L.rooms.filter((r) => r.shape === 'rect').length;
  const corrRects = L.corridors.reduce((s, c) => s + c.rects.length, 0);
  eq(plan.floors.length, rectRooms + corrRects, `${f}층 바닥 = 방 rect + 복도 rect`);
  const low = plan.walls.filter((w) => w.cutawayRole === 'low_south');
  const tall = plan.walls.filter((w) => w.cutawayRole === 'tall_back');
  ok(low.length > 0 && low.every((w) => w.opacity === 0.22 && w.heightScale === 0.35 && w.material.transparent && !w.material.depthWrite),
    `${f}층 low_south 반투명·저높이 (${low.length}개)`);
  ok(tall.every((w) => w.opacity === 1 && w.heightScale === 1), `${f}층 tall_back 온전 (${tall.length}개)`);
  ok(plan.walls.every((w) => Math.abs(w.length - Math.hypot(w.segment.x2 - w.segment.x1, w.segment.z2 - w.segment.z1)) < 1e-3),
    `${f}층 벽 길이 = 세그먼트 길이`);
  eq(plan.arena.length, f === 3 ? 10 : 0, `${f}층 아레나 항목 수`);
}

// ── 3층 팔각 아레나 지오메트리
{
  const L = layoutApi.getFloorLayout(3);
  const plan = buildRenderPlan(L);
  const floor = plan.arena.find((a) => a.kind === 'arenaFloor');
  eq(floor.geometry.radialSegments, 8, '아레나 바닥 8분할 원기둥');
  eq(floor.geometry.radiusTop, L.bossArena.circumradius, '아레나 반경 = circumradius');
  eq(floor.vertices.length, 8, '아레나 꼭짓점 8');
  ok(Math.abs(floor.rotationY - 22.5 * Math.PI / 180) < 1e-3, '아레나 rotationY = rotationDeg(꼭짓점 정렬)');
  eq(plan.arena.filter((a) => a.kind === 'arenaRim').length, 8, '아레나 림 8세그먼트');
  ok(plan.arena.some((a) => a.kind === 'arenaMedallion'), '아레나 중앙 메달리온');
  ok(plan.walls.some((w) => w.polygonEdge), '아레나 대각 벽(polygonEdge) 포함');
}

// ── 아치 방향: orientation x → 인방이 X로 길다
{
  const plan = buildRenderPlan(layoutApi.getFloorLayout(1));
  const ax = plan.arches.find((a) => a.orientation === 'x');
  const lintel = ax.parts.find((p) => p.kind === 'archLintel');
  ok(lintel.geometry.width > lintel.geometry.depth, '아치(x) 인방 X방향');
  ok(ax.clearHeight >= 2.4, '아치 통과 높이 확보');
}

// ── 동적 컷어웨이 계획: 보고된 벽/기둥만 낮아짐
{
  const L = layoutApi.getFloorLayout(1);
  const plan = buildRenderPlan(L);
  const tall = plan.walls.find((w) => w.cutawayRole === 'tall_back');
  const other = plan.walls.find((w) => w.cutawayRole === 'tall_back' && w.sourceId !== tall.sourceId);
  const pillar = plan.pillars[0];
  const cp = planCutaway(plan, { cutaway: { [tall.sourceId]: { opacity: 0.35, heightScale: 0.5 }, [pillar.sourceId]: { opacity: 0.25, heightScale: 0.4 } } });
  eq(cp.wallStates.get(tall.sourceId).opacity, 0.35, '가린 tall_back 만 동적 반투명');
  eq(cp.wallStates.get(other.sourceId).opacity, 1, '안 가린 tall_back 유지');
  eq(cp.pillarStates.get(pillar.sourceId).heightScale, 0.4, '가린 기둥 낮춤');
  eq(cp.cutawayWalls.length, 1, 'cutawayWalls 집계');
}

// ── 실루엣: 근접·시야 내 활성 몹만 (getOccludedActors 연동)
{
  const L = layoutApi.getFloorLayout(1);
  const camPos = { x: 0, z: 32 }, playerPos = { x: 0, z: 17 }; // 남쪽 카메라 → 입구 남벽이 가림
  const actors = [
    { id: 'near_occluded', x: 0, z: 15, alive: true },
    { id: 'near_visible', x: 3, z: 25, alive: true },   // 벽 앞(카메라쪽) — 안 가려짐
    { id: 'dead', x: 0, z: 15, alive: false },
    { id: 'far', x: 8, z: -5, alive: true },            // 계단실 — 근접 밖
    { id: 'hp0', x: 1, z: 15, hp: 0 },
  ];
  const sp = planSilhouettes({ camPos, playerPos, actors, layout: L, layoutApi });
  eq(sp.showIds.join(','), 'near_occluded', '가려진 근접 활성 몹만 실루엣');
  ok(sp.hideIds.includes('near_visible'), '안 가려진 후보는 해제 대상');
  ok(sp.excluded.some((e) => e.id === 'dead' && e.reason === 'inactive'), '죽은 몹 제외');
  ok(sp.excluded.some((e) => e.id === 'far' && e.reason === 'far_from_player'), '먼 몹 제외');
  ok(sp.excluded.some((e) => e.id === 'hp0' && e.reason === 'inactive'), 'hp0 제외');
  eq(sp.show[0].style.depthTest, false, '실루엣 depthTest:false (X-ray)');
  ok(sp.cutawayWalls.length > 0, '가림 벽 컷어웨이 집계 연동');
  // 시야각 밖 제외
  const f = filterSilhouetteCandidates([{ id: 'side', x: -14, z: 20, alive: true }], camPos, playerPos, { fovDeg: 40 });
  eq(f.excluded[0]?.reason, 'out_of_view_angle', '시야각 밖 몹 제외');
  // 미주입 시 안전 실패
  const noApi = planSilhouettes({ camPos, playerPos, actors, layout: L });
  eq(noApi.show.length, 0, 'layoutApi 미주입 시 실루엣 없음(안전)');
}

// ── swept CCD: 벽 터널링 방지 / bounded / 마지막 유효 위치
{
  const L = layoutApi.getFloorLayout(1);
  const west = moveWithSweptCollision({ layout: L, layoutApi, from: { x: 0, z: 18.5 }, delta: { x: -20, z: 0 }, radius: 0.5 });
  ok(west.x >= -4.51 && west.hit, `서벽에서 정지 x=${west.x} (벽 x=-5, 반경 0.5)`);
  ok(layoutApi.isWalkable(L, west.lastValid.x, west.lastValid.z, 0.5), 'lastValid 보행 가능');
  ok(west.substeps <= 32, 'substeps bounded(≤32)');
  eq(west.truncated, true, '긴 이동은 스텝 확대 대신 거리 절단');
  // 얇은 벽 터널링 (가짜 walkable: x∈[0,0.2] 금지)
  const thin = moveWithSweptCollision({
    layout: null, isWalkable: (_l, x) => !(x >= 0 && x <= 0.2),
    from: { x: -1, z: 0 }, delta: { x: 6, z: 0 }, radius: 0.5,
  });
  ok(thin.x < 0 && thin.blocked, `얇은 벽 터널링 없음 x=${thin.x}`);
  // 정상 이동
  const free = moveWithSweptCollision({ layout: L, layoutApi, from: { x: 0, z: 18.5 }, delta: { x: 1, z: -1 }, radius: 0.5 });
  ok(Math.abs(free.x - 1) < 1e-3 && Math.abs(free.z - 17.5) < 1e-3 && !free.hit, '자유 이동 정확 도달');
  // 전부 무효 → 시작점 유지
  const stuck = moveWithSweptCollision({ layout: null, isWalkable: () => false, from: { x: 2, z: 3 }, delta: { x: 1, z: 0 } });
  ok(!stuck.valid && stuck.x === 2 && stuck.z === 3, '실패 시 마지막 위치(from) 유지');
  const nan = moveWithSweptCollision({ layout: L, layoutApi, from: { x: NaN, z: 0 }, delta: { x: 1, z: 0 } });
  ok(!nan.valid, 'NaN 시작점 안전 실패');
}

// ── THREE 빌더 (가짜 THREE 주입) + 멱등 dispose
{
  let geoDisposed = 0, matDisposed = 0;
  const vec = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } });
  class Group { constructor() { this.children = []; this.parent = null; this.userData = {}; }
    add(c) { c.parent = this; this.children.push(c); }
    remove(c) { this.children = this.children.filter((k) => k !== c); c.parent = null; } }
  class Mesh { constructor(geo, mat) { this.geometry = geo; this.material = mat; this.isMesh = true;
      this.scale = vec(); this.position = vec(); this.rotation = { y: 0 }; this.children = []; this.userData = {}; this.renderOrder = 0; } }
  class BoxGeometry { dispose() { geoDisposed++; } }
  class CylinderGeometry { constructor(rt, rb, h, seg) { this.radialSegments = seg; } dispose() { geoDisposed++; } }
  class MeshStandardMaterial { constructor(p) { Object.assign(this, p); } dispose() { matDisposed++; } }
  const THREE = { Group, Mesh, BoxGeometry, CylinderGeometry, MeshStandardMaterial };

  const L = layoutApi.getFloorLayout(3);
  const r = createDungeonLayoutRenderer({ THREE, layout: L, layoutApi });
  eq(r.group.children.length, r.counts.total, `메시 수 = 계획 total (${r.counts.total})`);
  const lowMesh = [...r.wallMeshes.values()].find((m) => m.userData.cutawayRole === 'low_south');
  eq(lowMesh.material.opacity, 0.22, 'low_south 메시 반투명 재질');
  ok(lowMesh.scale.y < 3.2, 'low_south 메시 저높이');

  // 동적 컷어웨이 적용/복원
  const tallId = r.plan.walls.find((w) => w.cutawayRole === 'tall_back').sourceId;
  r.applyCutaway({ cutaway: { [tallId]: { opacity: 0.35, heightScale: 0.5 } } });
  eq(r.wallMeshes.get(tallId).material.opacity, 0.35, '동적 컷어웨이 opacity 적용');
  ok(Math.abs(r.wallMeshes.get(tallId).position.y - r.wallMeshes.get(tallId).scale.y / 2) < 1e-9, '컷어웨이 바닥 고정');
  r.applyCutaway(null);
  eq(r.wallMeshes.get(tallId).material.opacity, 1, '컷어웨이 해제 시 상시 가이드 복원');

  // 실루엣 재질 교체/원복 (1층 시나리오를 3층 렌더러에 직접 계획 주입)
  const mobMat = new MeshStandardMaterial({ color: 0x111111 });
  const mob = new Mesh(new BoxGeometry(), mobMat);
  const sp = planSilhouettes({
    camPos: { x: 0, z: 32 }, playerPos: { x: 0, z: 17 },
    actors: [{ id: 'm1', x: 0, z: 15, alive: true }],
    layout: layoutApi.getFloorLayout(1), layoutApi,
  });
  const applied = r.applySilhouettes(sp, { m1: mob });
  eq(applied.shown.join(','), 'm1', '실루엣 적용');
  ok(mob.material !== mobMat && mob.material.depthTest === false && mob.renderOrder === 40, 'X-ray 재질·renderOrder');
  r.applySilhouettes({ show: [], showIds: [], hideIds: ['m1'] }, { m1: mob });
  ok(mob.material === mobMat && mob.renderOrder === 0, '실루엣 해제 시 원복');

  // 멱등 dispose
  const parent = new Group(); parent.add(r.group);
  eq(r.dispose(), true, 'dispose 1회차 true');
  eq(parent.children.length, 0, 'dispose 시 부모 분리');
  const g1 = geoDisposed, m1d = matDisposed;
  ok(g1 > 0 && g1 <= 4, `공유 지오메트리만 해제 (${g1}개, 메시 수와 무관)`);
  eq(r.dispose(), false, 'dispose 2회차 멱등 false');
  eq(geoDisposed, g1, '2회차 지오메트리 재해제 없음');
  eq(matDisposed, m1d, '2회차 재질 재해제 없음');
  // THREE 미주입 오류
  assert.throws(() => createDungeonLayoutRenderer({ layout: L }), TypeError); n++;
  console.log(`  ok ${n} - THREE 미주입 시 TypeError`);
}

console.log(`\nPASS ${n} assertions`);
