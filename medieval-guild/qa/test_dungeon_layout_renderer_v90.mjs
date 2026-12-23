// test_dungeon_layout_renderer_v90.mjs — v9.0 던전 레이아웃 렌더러 계약 테스트
// 실행: node medieval-guild/qa/test_dungeon_layout_renderer_v90.mjs
// 검증: 플랜 결정론/예산 · THREE 주입 생성(import 0) · 컷어웨이/X-ray 제한·복원 ·
//       swept CCD 터널링 방지/bounded substeps/복원 · dispose 멱등 · fail-closed
import { readFileSync } from 'node:fs';
import {
  getFloorLayout, FLOOR_LAYOUTS, isWalkable, resolveCircleCollision, getOccludedActors,
} from '../src/dungeon/dungeon_layout_v90.js';
import {
  MODULE_ID, MODULE_VERSION, HARD_LIMITS, CUTAWAY_CLAMP, XRAY_CLAMP,
  validateLayoutForRender, planDungeonGeometry, sweptMoveCircle, createDungeonRenderer,
} from '../src/dungeon/dungeon_layout_renderer_v90.js';

let pass = 0, failCount = 0;
const failures = [];
function check(name, cond) {
  if (cond) pass += 1;
  else { failCount += 1; if (failures.length < 80) failures.push(name); }
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

/* ── Mock THREE ── */
function makeMockTHREE(opts = {}) {
  const stats = { geometries: 0, materials: 0, meshes: 0, disposed: 0, meshSeq: 0 };
  class Vec { constructor() { this.x = 0; this.y = 0; this.z = 0; } set(x, y, z) { this.x = x; this.y = y; this.z = z; } }
  class Group {
    constructor() { this.children = []; this.userData = {}; this.parent = null; }
    add(c) { c.parent = this; this.children.push(c); }
    remove(c) { this.children = this.children.filter((x) => x !== c); c.parent = null; }
  }
  class Mesh {
    constructor(geometry, material) {
      stats.meshes += 1; stats.meshSeq += 1;
      if (opts.failAtMesh && stats.meshSeq === opts.failAtMesh) throw new Error('mock mesh boom');
      this.geometry = geometry; this.material = material;
      this.position = new Vec(); this.scale = new Vec(); this.rotation = { x: 0, y: 0, z: 0 };
      this.visible = true; this.userData = {}; this.renderOrder = 0; this.children = []; this.parent = null;
    }
  }
  class BoxGeometry { constructor() { stats.geometries += 1; this.disposed = 0; } dispose() { this.disposed += 1; stats.disposed += 1; } }
  class CylinderGeometry { constructor() { stats.geometries += 1; this.disposed = 0; } dispose() { this.disposed += 1; stats.disposed += 1; } }
  class Shape { constructor() { this.pts = []; } moveTo(x, y) { this.pts.push([x, y]); } lineTo(x, y) { this.pts.push([x, y]); } closePath() { this.closed = true; } }
  class ShapeGeometry {
    constructor(shape) { stats.geometries += 1; this.shape = shape; this.disposed = 0; this.rotX = null; }
    rotateX(a) { this.rotX = a; }
    dispose() { this.disposed += 1; stats.disposed += 1; }
  }
  class MeshStandardMaterial {
    constructor(spec) {
      stats.materials += 1; this.disposed = 0;
      Object.assign(this, spec);
      this.opacity = 1; this.transparent = false; this.depthTest = true; this.depthWrite = true;
    }
    dispose() { this.disposed += 1; stats.disposed += 1; }
  }
  return { THREE: { Group, Mesh, BoxGeometry, CylinderGeometry, Shape, ShapeGeometry, MeshStandardMaterial }, stats };
}
const deps = { isWalkable, resolveCircleCollision, getOccludedActors };

/* ═══ A. 모듈 표면 · import 0 ═══ */
check('module id', MODULE_ID === 'dungeon_layout_renderer_v90');
check('module version 90.x', /^90\.\d+\.\d+$/.test(MODULE_VERSION));
{
  const src = readFileSync(new URL('../src/dungeon/dungeon_layout_renderer_v90.js', import.meta.url), 'utf8');
  check('renderer has zero imports', !/^\s*import\s/m.test(src) && !/\brequire\s*\(/.test(src));
  check('renderer does not reference forbidden host files', !/dungeon3d|dungeon_ui|index\.html|darkchoco/.test(src.replace(/\/\/[^\n]*/g, '')));
  check('hard limits frozen', Object.isFrozen(HARD_LIMITS) && HARD_LIMITS.maxSubsteps === 128);
}

/* ═══ B. 플랜 — 3층 결정론·개수·동결·기본 비표시 ═══ */
for (const L of FLOOR_LAYOUTS) {
  const F = `F${L.floor}`;
  const a = planDungeonGeometry(L);
  const b = planDungeonGeometry(L);
  check(`${F} plan ok`, a.ok && a.plan);
  check(`${F} plan deterministic`, JSON.stringify(a.plan.entries) === JSON.stringify(b.plan.entries));
  check(`${F} plan frozen`, Object.isFrozen(a.plan) && Object.isFrozen(a.plan.entries) && Object.isFrozen(a.plan.entries[0]));
  check(`${F} walls == colliders`, a.plan.counts.wall === L.colliders.length);
  check(`${F} pillars == layout pillars`, a.plan.counts.pillar === L.pillars.length);
  check(`${F} arch parts == arches*3`, (a.plan.counts.arch_post || 0) + (a.plan.counts.arch_lintel || 0) === L.arches.length * 3);
  check(`${F} floor rects == walkRects`, a.plan.entries.filter((e) => e.id.startsWith('floor_rect_')).length === L.walkRects.length);
  check(`${F} polygon floor iff arena`, a.plan.entries.some((e) => e.shape === 'polygon') === !!L.polygon);
  check(`${F} totalMeshes == entries`, a.plan.totalMeshes === a.plan.entries.length && a.plan.totalMeshes <= HARD_LIMITS.maxMeshes);
  check(`${F} spawn markers hidden by default`, !a.plan.entries.some((e) => e.kind === 'spawn'));
  check(`${F} cutawayIds == walls+pillars`, a.plan.cutawayIds.length === L.colliders.length + L.pillars.length);
  // 벽: 안쪽 면이 콜라이더에 닿음(중심 - 법선*두께/2 오프셋) + low_south 상시 컷어웨이
  for (const e of a.plan.entries.filter((x) => x.kind === 'wall')) {
    const w = L.colliders.find((c) => c.id === e.id);
    const mx = (w.x1 + w.x2) / 2, mz = (w.z1 + w.z2) / 2;
    const innerX = e.position.x + w.nx * (e.scale.z / 2);
    const innerZ = e.position.z + w.nz * (e.scale.z / 2);
    check(`${F} wall ${e.id} inner face on collider`, near(innerX, mx, 1e-3) && near(innerZ, mz, 1e-3));
    check(`${F} wall ${e.id} length matches`, near(e.scale.x, Math.hypot(w.x2 - w.x1, w.z2 - w.z1), 1e-3));
    if (e.cutawayRole === 'low_south') {
      check(`${F} wall ${e.id} standing cutaway 0.22/0.35`, e.standing.opacity === 0.22 && e.standing.heightScale === 0.35);
    } else {
      check(`${F} wall ${e.id} standing opaque`, e.standing.opacity === 1 && e.standing.heightScale === 1);
    }
  }
  // 레이아웃 원본 무수정
  check(`${F} layout still frozen/untouched`, Object.isFrozen(L) && L.colliders.length === a.plan.counts.wall);
}
{
  const L2 = getFloorLayout(2);
  const plan = planDungeonGeometry(L2).plan;
  const hidden = plan.entries.filter((e) => e.archId === 'arch_vault');
  check('hidden arch planned but invisible by default', hidden.length === 3 && hidden.every((e) => e.visible === false));
  const revealed = planDungeonGeometry(L2, { revealHidden: true }).plan;
  check('revealHidden shows hidden arch', revealed.entries.filter((e) => e.archId === 'arch_vault').every((e) => e.visible === true));
  const spawns = planDungeonGeometry(L2, { includeSpawnMarkers: true }).plan;
  check('spawn markers only on explicit opt-in', spawns.counts.spawn === L2.spawnPoints.length);
  check('options clamped (wallHeight 99 -> 8)', planDungeonGeometry(L2, { wallHeight: 99 }).plan.options.wallHeight === 8);
  check('limits cannot exceed hard cap', planDungeonGeometry(L2, { limits: { maxCutaway: 9999 } }).plan.limits.maxCutaway === HARD_LIMITS.maxCutaway);
}

/* ═══ C. fail-closed 플랜/검증 ═══ */
for (const bad of [null, undefined, 42, 'x', [], {}]) {
  const r = planDungeonGeometry(bad);
  check(`plan invalid layout fail-closed (${String(bad)})`, r.ok === false && r.plan === null && r.errors.length > 0);
}
{
  const L1 = getFloorLayout(1);
  const broken = { ...L1, colliders: L1.colliders.map((w, i) => (i === 0 ? { ...w, nx: 5, nz: 5 } : w)) };
  check('non-unit normal rejected', planDungeonGeometry(broken).ok === false);
  const dup = { ...L1, pillars: [...L1.pillars, L1.pillars[0]] };
  check('duplicate pillar id rejected', planDungeonGeometry(dup).ok === false);
  const nanWall = { ...L1, colliders: L1.colliders.map((w, i) => (i === 0 ? { ...w, x1: NaN } : w)) };
  check('NaN wall rejected', planDungeonGeometry(nanWall).ok === false);
  check('over-limit walls rejected', planDungeonGeometry(L1, { limits: { maxWalls: 3 } }).ok === false);
  check('over-limit meshes rejected', planDungeonGeometry(L1, { limits: { maxMeshes: 5 } }).ok === false);
  check('non-numeric option rejected', planDungeonGeometry(L1, { wallHeight: 'tall' }).ok === false);
  check('validateLayoutForRender ok on real layout', validateLayoutForRender(L1).ok === true);
  check('create with invalid input fail-closed', createDungeonRenderer(null).ok === false);
  check('create with invalid layout fail-closed', createDungeonRenderer({ layout: {} }).ok === false);
}

/* ═══ D. THREE 주입 생성 · 플랜 전용 · 불완전 THREE ═══ */
{
  const L1 = getFloorLayout(1);
  const planOnly = createDungeonRenderer({ layout: L1, deps });
  check('plan-only mode ok, group null', planOnly.ok && planOnly.group === null && planOnly.plan.totalMeshes > 0);
  check('plan-only dispose idempotent', planOnly.dispose().alreadyDisposed === false && planOnly.dispose().alreadyDisposed === true);

  const partial = createDungeonRenderer({ THREE: { Group: class {} }, layout: L1, deps });
  check('partial THREE fail-closed, no group', partial.ok === false && partial.group === null && partial.plan !== null);

  const { THREE, stats } = makeMockTHREE();
  const r = createDungeonRenderer({ THREE, layout: L1, deps });
  check('THREE creation ok', r.ok && r.group && r.group.children.length === r.plan.totalMeshes);
  check('registry == walls+pillars', r.registrySize() === L1.colliders.length + L1.pillars.length);
  check('shared unit geometries (2 for box+cylinder floors)', stats.geometries === 2);
  // low_south 벽은 생성 시점부터 상시 컷어웨이, tall_back 은 불투명
  const south = r.group.children.find((m) => m.userData.cutawayRole === 'low_south');
  const back = r.group.children.find((m) => m.userData.cutawayRole === 'tall_back');
  check('low_south mesh standing opacity 0.22 transparent', south.material.opacity === 0.22 && south.material.transparent === true);
  check('low_south mesh height scaled 0.35', near(south.scale.y, 3.2 * 0.35, 1e-6) && near(south.position.y, south.scale.y / 2, 1e-6));
  check('tall_back mesh opaque full height', back.material.opacity === 1 && back.material.transparent === false && near(back.scale.y, 3.2, 1e-6));
  // 컷어웨이 재질은 벽마다 개별(공유 오염 방지)
  const wallMats = r.group.children.filter((m) => m.userData.kind === 'wall').map((m) => m.material);
  check('wall materials unique per wall', new Set(wallMats).size === wallMats.length);

  // 생성 도중 실패 → 만든 리소스 전부 해제, 부분 그룹 없음
  const boom = makeMockTHREE({ failAtMesh: 5 });
  const failed = createDungeonRenderer({ THREE: boom.THREE, layout: L1, deps });
  check('mid-creation failure fail-closed', failed.ok === false && failed.group === null);
  check('mid-creation failure disposed created resources', boom.stats.disposed > 0 && failed.disposedOnFailure > 0);

  // 3층 폴리곤 바닥
  const m3 = makeMockTHREE();
  const r3 = createDungeonRenderer({ THREE: m3.THREE, layout: getFloorLayout(3), deps });
  const poly = r3.group.children.find((m) => m.userData.id === 'floor_polygon');
  check('F3 polygon floor created + rotated flat', !!poly && near(poly.geometry.rotX, -Math.PI / 2, 1e-9) && poly.geometry.shape.pts.length === 8);
  r3.dispose();
  r.dispose();
}

/* ═══ E. 컷어웨이 제한·복원 ═══ */
{
  const L1 = getFloorLayout(1);
  const { THREE } = makeMockTHREE();
  const r = createDungeonRenderer({ THREE, layout: L1, options: { limits: { maxCutaway: 2 } }, deps });
  const meshOf = (id) => r.group.children.find((m) => m.userData.id === id);
  const side = L1.colliders.find((w) => w.cutawayRole === 'side');
  const back = L1.colliders.find((w) => w.cutawayRole === 'tall_back');
  const pillar = L1.pillars[0];

  // tall_back 은 맵 단독 지정 거부, occluder 증거 있으면 허용 + 값 클램프
  let res = r.applyOcclusion({ cutaway: { [back.id]: { opacity: 0.35, heightScale: 0.5 } } });
  check('tall_back map-only rejected', res.ok && res.applied.length === 0
    && res.rejected.some((x) => x.id === back.id && x.reason === 'tall-back-needs-occluder-evidence'));
  check('tall_back still opaque after rejection', meshOf(back.id).material.opacity === 1);
  res = r.applyOcclusion({ occluders: [{ kind: 'wall', id: back.id, occluding: true, opacity: 0.01, heightScale: 0.01 }] });
  check('tall_back with evidence applied + clamped', res.applied.includes(back.id)
    && meshOf(back.id).material.opacity === CUTAWAY_CLAMP.minOpacity
    && near(meshOf(back.id).scale.y, 3.2 * CUTAWAY_CLAMP.minHeightScale, 1e-6));
  // 빈 리포트 → standing 복원
  res = r.applyOcclusion({ occluders: [], cutaway: {} });
  check('empty report restores standing', meshOf(back.id).material.opacity === 1 && near(meshOf(back.id).scale.y, 3.2, 1e-6) && res.restored > 0);
  // 알 수 없는 id 거부 + 상한
  res = r.applyOcclusion({
    occluders: [
      { kind: 'wall', id: 'w999', occluding: true, opacity: 0.2, heightScale: 0.3 },
      { kind: 'wall', id: side.id, occluding: true, opacity: 0.45, heightScale: 0.6 },
      { kind: 'pillar', id: pillar.id, occluding: true, opacity: 0.25, heightScale: 0.4 },
      { kind: 'wall', id: back.id, occluding: true, opacity: 0.35, heightScale: 0.5 },
    ],
  });
  check('unknown id rejected', res.rejected.some((x) => x.id === 'w999' && x.reason === 'unknown-id'));
  check('cutaway limit enforced (2)', res.applied.length === 2 && res.rejected.some((x) => x.reason === 'cutaway-limit'));
  check('pillar cutaway applied', meshOf(pillar.id).material.opacity === 0.25);
  check('applyOcclusion invalid report fail-closed', r.applyOcclusion(null).ok === false);
  r.dispose();
  check('applyOcclusion after dispose fail-closed', r.applyOcclusion({ occluders: [] }).ok === false);
}

/* ═══ F. X-ray 제한·복원·공유 재질 보호 ═══ */
{
  const L1 = getFloorLayout(1);
  const { THREE } = makeMockTHREE();
  const r = createDungeonRenderer({ THREE, layout: L1, options: { limits: { maxSilhouettes: 2 } }, deps });
  const mkActor = () => ({
    material: { transparent: false, opacity: 1, depthTest: true, depthWrite: true },
    renderOrder: 0,
  });
  const actors = { m1: mkActor(), m2: mkActor(), m3: mkActor() };
  const shared = mkActor();
  actors.s1 = shared; actors.s2 = shared;
  const sil = (id) => ({ id, style: { fillOpacity: 0.5, renderOrder: 40 } });
  let res = r.applySilhouettes([sil('m1'), sil('m2'), sil('m3'), sil('ghost'), sil('m1')], actors);
  check('xray applied up to limit', res.applied.length === 2 && res.applied.includes('m1'));
  check('xray limit/unknown/duplicate rejected',
    res.rejected.some((x) => x.reason === 'silhouette-limit')
    && res.rejected.some((x) => x.id === 'ghost')
    && res.rejected.some((x) => x.reason === 'duplicate'));
  check('xray material state set', actors.m1.material.depthTest === false && actors.m1.material.opacity === 0.5 && actors.m1.renderOrder === 40);
  // 목록에서 빠지면 복원
  res = r.applySilhouettes([sil('m2')], actors);
  check('xray restore when unlisted', actors.m1.material.depthTest === true && actors.m1.material.opacity === 1 && actors.m1.renderOrder === 0 && res.restored === 1);
  // 공유 재질: 첫 액터만 허용, 두 번째 거부
  r.clearSilhouettes();
  res = r.applySilhouettes([sil('s1'), sil('s2')], actors);
  check('shared material second actor rejected', res.applied.includes('s1')
    && res.rejected.some((x) => x.id === 's2' && x.reason === 'shared-material'));
  // dispose 가 호스트 재질을 복원(해제 아님)
  r.dispose();
  check('dispose restores host xray material', shared.material.depthTest === true && shared.material.opacity === 1);
  check('applySilhouettes after dispose fail-closed', r.applySilhouettes([sil('m1')], actors).ok === false);
}

/* ═══ G. update — 주입된 getOccludedActors 연동 + 실패 시 복원 ═══ */
{
  const L1 = getFloorLayout(1);
  const { THREE } = makeMockTHREE();
  const r = createDungeonRenderer({ THREE, layout: L1, deps });
  const actorMeshes = {
    m_cross: { material: { transparent: false, opacity: 1, depthTest: true, depthWrite: true }, renderOrder: 0 },
  };
  const res = r.update({ x: 0, z: 19.9 }, { x: 0, z: 14.6 },
    [{ id: 'm_cross', type: 'skeleton_warrior', x: 10, z: 4.4, hp: 50 }], actorMeshes);
  check('update ok via injected occlusion', res.ok && res.report.occludedActors.includes('m_cross'));
  check('update applied cutaway walls', res.cutaway.applied.length >= 1);
  check('update applied xray to hidden monster', res.silhouettes.applied.includes('m_cross')
    && actorMeshes.m_cross.material.depthTest === false);
  r.dispose();
  check('dispose after update restores xray', actorMeshes.m_cross.material.depthTest === true);

  // getOccludedActors 가 던지면 standing 복원 + 실패
  const m2 = makeMockTHREE();
  const bad = createDungeonRenderer({
    THREE: m2.THREE, layout: L1,
    deps: { ...deps, getOccludedActors: () => { throw new Error('occlusion boom'); } },
  });
  const side = L1.colliders.find((w) => w.cutawayRole === 'side');
  bad.applyOcclusion({ occluders: [{ kind: 'wall', id: side.id, occluding: true, opacity: 0.45, heightScale: 0.6 }] });
  const sideMesh = bad.group.children.find((m) => m.userData.id === side.id);
  check('precondition side cutaway applied', sideMesh.material.opacity === 0.45);
  const badRes = bad.update({ x: 0, z: 19.9 }, { x: 0, z: 14.6 }, [], {});
  check('update failure fail-closed', badRes.ok === false);
  check('update failure restores standing', sideMesh.material.opacity === 1);
  bad.dispose();

  const noDeps = createDungeonRenderer({ THREE: makeMockTHREE().THREE, layout: L1 });
  check('update without injected dep fail-closed', noDeps.update({ x: 0, z: 0 }, { x: 0, z: 0 }, [], {}).ok === false);
  noDeps.dispose();
}

/* ═══ H. swept CCD — 터널링/슬라이드/기둥/bounded/복원 ═══ */
{
  const L1 = getFloorLayout(1);
  const start = { x: L1.playerStart.x, z: L1.playerStart.z }; // (0, 18.5) 안전방
  // 자유 이동
  let mv = sweptMoveCircle(L1, start, { x: 1, z: 0 }, 0.5, {}, deps);
  check('free move ok exact', mv.ok && near(mv.x, 1, 1e-6) && near(mv.z, 18.5, 1e-6) && mv.hit === false);
  // 거대 델타로 남쪽 벽(z=21) 관통 시도 → 벽 앞( z <= 20.5 )에서 정지, 터널링 없음
  mv = sweptMoveCircle(L1, start, { x: 0, z: 100 }, 0.5, { maxSubsteps: 128 }, deps);
  check('huge delta does not tunnel south wall', mv.ok && mv.z <= 20.5 + 1e-6 && mv.z > 20.4 && mv.hit === true);
  check('huge delta final walkable', isWalkable(L1, mv.x, mv.z, 0.5));
  // 벽을 향해 대각 이동 → 접선 슬라이드로 x 이동은 살아남음
  mv = sweptMoveCircle(L1, { x: 0, z: 20 }, { x: 2, z: 2 }, 0.5, {}, deps);
  check('diagonal into wall slides along it', mv.ok && mv.x > 1.5 && mv.z <= 20.5 + 1e-6 && mv.slides >= 1);
  // 기둥 충돌: 납골당 기둥(-3.5,5.5) 정면 돌진
  mv = sweptMoveCircle(L1, { x: -3.5, z: 3.2 }, { x: 0, z: 6 }, 0.5, {}, deps);
  check('pillar blocks swept move', mv.ok && mv.hit && mv.hits.some((h) => h.kind === 'pillar')
    && Math.hypot(mv.x + 3.5, mv.z - 5.5) >= 1.3 - 1e-3 && isWalkable(L1, mv.x, mv.z, 0.5));
  // bounded substeps: 상한 초과 시 잘라내고 truncated 표시(관통 없음)
  mv = sweptMoveCircle(L1, start, { x: 0, z: -20 }, 0.5, { maxSubsteps: 4, maxStep: 0.25 }, deps);
  check('substep bound truncates move', mv.ok && mv.truncated === true && mv.substeps === 4
    && Math.hypot(mv.x - start.x, mv.z - start.z) <= 1.0 + 1e-6);
  // requireComplete + 상한 초과 → 복원 실패
  mv = sweptMoveCircle(L1, start, { x: 0, z: -20 }, 0.5, { maxSubsteps: 4, requireComplete: true }, deps);
  check('requireComplete over bound restores start', mv.ok === false && mv.restored === true && mv.x === start.x && mv.z === start.z);
  // 무효 시작 위치(벽 밖) → 복원
  mv = sweptMoveCircle(L1, { x: 0, z: 30 }, { x: 0, z: -5 }, 0.5, {}, deps);
  check('invalid start restores (no move)', mv.ok === false && mv.restored === true && mv.x === 0 && mv.z === 30);
  // 무효 입력들
  for (const [from, delta, radius] of [
    [{ x: NaN, z: 0 }, { x: 1, z: 0 }, 0.5],
    [start, { x: Infinity, z: 0 }, 0.5],
    [start, { x: 1, z: 0 }, 0],
    [start, { x: 1, z: 0 }, NaN],
    [null, { x: 1, z: 0 }, 0.5],
  ]) {
    const r = sweptMoveCircle(L1, from, delta, radius, {}, deps);
    check('invalid move input fail-closed', r.ok === false && r.restored === true);
  }
  check('zero delta ok in place', (() => { const r = sweptMoveCircle(L1, start, { x: 0, z: 0 }, 0.5, {}, deps); return r.ok && r.x === start.x && r.substeps === 0; })());
  // 문 개구부 통과: 안전방 → 북문(x=0,z=13) 너머 복도로
  mv = sweptMoveCircle(L1, { x: 0, z: 14.5 }, { x: 0, z: -4 }, 0.5, {}, deps);
  check('passes through arch opening', mv.ok && mv.z < 11 && isWalkable(L1, mv.x, mv.z, 0.5));
  // 결정론
  const d1 = sweptMoveCircle(L1, start, { x: 3, z: 3 }, 0.5, {}, deps);
  const d2 = sweptMoveCircle(L1, start, { x: 3, z: 3 }, 0.5, {}, deps);
  check('swept move deterministic', d1.x === d2.x && d1.z === d2.z && d1.hits.length === d2.hits.length);
  // 3층 아레나 대각 벽 터널링 시도
  const L3 = getFloorLayout(3);
  mv = sweptMoveCircle(L3, { x: 0, z: -28 }, { x: 60, z: -60 }, 0.5, { maxSubsteps: 128 }, deps);
  check('F3 arena diagonal wall no tunnel', mv.ok && isWalkable(L3, mv.x, mv.z, 0.5) && mv.hit === true);
  // 렌더러 핸들 경유 + dispose 후 복원 실패
  const { THREE } = makeMockTHREE();
  const r = createDungeonRenderer({ THREE, layout: L1, deps });
  check('handle moveCircle ok', r.moveCircle(start, { x: 1, z: 0 }, 0.5).ok === true);
  r.dispose();
  const after = r.moveCircle(start, { x: 1, z: 0 }, 0.5);
  check('moveCircle after dispose restores', after.ok === false && after.restored === true && after.x === start.x);
}

/* ═══ I. dispose 멱등 · 중복 해제 방지 ═══ */
{
  const L1 = getFloorLayout(1);
  const { THREE, stats } = makeMockTHREE();
  const r = createDungeonRenderer({ THREE, layout: L1, deps });
  const parent = { children: [r.group], remove(c) { this.children = this.children.filter((x) => x !== c); } };
  r.group.parent = parent;
  const first = r.dispose();
  check('dispose ok + removes from parent', first.ok && first.alreadyDisposed === false && parent.children.length === 0 && r.group === null);
  check('dispose released resources', first.resourcesDisposed > 0 && stats.disposed === first.resourcesDisposed);
  const disposedAfterFirst = stats.disposed;
  const second = r.dispose();
  const third = r.dispose();
  check('dispose idempotent (no double dispose)', second.alreadyDisposed === true && third.alreadyDisposed === true
    && stats.disposed === disposedAfterFirst && second.resourcesDisposed === 0);
  check('disposed flag', r.disposed === true);
  // 공유 지오메트리/재질은 1회만 해제: 해제 총수 = 고유 리소스 수
  check('unique resources disposed once', stats.disposed <= stats.geometries + stats.materials);
}

console.log(`── v90 dungeon layout renderer QA: ${pass} pass, ${failCount} fail ──`);
if (failCount > 0) {
  for (const f of failures) console.log('FAIL:', f);
  console.log('FAILED');
  process.exit(1);
}
console.log('ALL PASS');
