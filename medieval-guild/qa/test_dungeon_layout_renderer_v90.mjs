// test_dungeon_layout_renderer_v90.mjs — v9.0 던전 레이아웃 렌더러 계약 테스트
// 실행: node medieval-guild/qa/test_dungeon_layout_renderer_v90.mjs
// 검증: 플랜 결정론/예산 · THREE 주입 생성(import 0) · 컷어웨이/X-ray 제한·복원 ·
//       swept CCD 터널링 방지/bounded substeps/복원 · dispose 멱등 · fail-closed
import { readFileSync } from 'node:fs';
import {
  getFloorLayout, FLOOR_LAYOUTS, isWalkable, resolveCircleCollision, getOccludedActors,
} from '../src/dungeon/dungeon_layout_v90.js';
import {
  MODULE_ID, MODULE_VERSION, HARD_LIMITS, CUTAWAY_CLAMP, XRAY_CLAMP, SILHOUETTE_LIMITS,
  validateLayoutForRender, planDungeonGeometry, sweptMoveCircle, createDungeonRenderer,
  silhouetteEligibility, filterSilhouetteCandidates, planSilhouettesFromReport,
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
  // 같은 메시 객체를 두 id 가 소유할 수는 없다(공유 재질 자체는 owned clone 으로 허용 — J 절)
  r.clearSilhouettes();
  res = r.applySilhouettes([sil('s1'), sil('s2')], actors);
  check('same mesh second actor rejected', res.applied.includes('s1')
    && res.rejected.some((x) => x.id === 's2' && x.reason === 'shared-mesh'));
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
  const crossOriginalMat = actorMeshes.m_cross.material;
  const res = r.update({ x: 0, z: 19.9 }, { x: 0, z: 14.6 },
    [{ id: 'm_cross', type: 'skeleton_warrior', x: 10, z: 4.4, hp: 50, engaged: true, active: true, visible: true }],
    actorMeshes);
  check('update ok via injected occlusion', res.ok && res.report.occludedActors.includes('m_cross'));
  check('update applied cutaway walls', res.cutaway.applied.length >= 1);
  check('update applied xray to hidden monster', res.silhouettes.applied.includes('m_cross')
    && actorMeshes.m_cross.material.depthTest === false
    && actorMeshes.m_cross.material !== crossOriginalMat
    && crossOriginalMat.depthTest === true);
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

/* ═══ J. owned clone 실루엣 — 공유 재질/교체/배열·스킨/스타일 격리/정리 ═══ */
{
  const L1 = getFloorLayout(1);
  class HostMat {
    constructor(color = 0x111111) {
      this.color = color; this.transparent = false; this.opacity = 1;
      this.depthTest = true; this.depthWrite = true; this.disposed = 0;
    }
    clone() { const c = new HostMat(); Object.assign(c, this); c.disposed = 0; return c; }
    dispose() { this.disposed += 1; }
  }
  const mkMesh = (material) => ({ material, renderOrder: 0, children: [] });
  const sil = (id, fillOpacity = 0.5) => ({ id, style: { fillOpacity, renderOrder: 40 } });
  const r = createDungeonRenderer({ layout: L1, deps });

  // 닷 반례: A/B 가 같은 재질 공유, A 만 선택 → B 와 원본 재질 무변경
  const sharedMat = new HostMat();
  const meshA = mkMesh(sharedMat);
  const meshB = mkMesh(sharedMat);
  let res = r.applySilhouettes([sil('a')], { a: meshA, b: meshB });
  check('shared material: selected gets owned clone', res.applied.includes('a')
    && meshA.material !== sharedMat && meshA.material.depthTest === false && meshA.material.opacity === 0.5);
  check('shared material: nonselected B untouched', meshB.material === sharedMat
    && sharedMat.opacity === 1 && sharedMat.depthTest === true && sharedMat.disposed === 0);
  const cloneA = meshA.material;
  r.clearSilhouettes();
  check('clear restores exact original material identity', meshA.material === sharedMat && meshA.renderOrder === 0);
  check('owned clone disposed once, host never', cloneA.disposed === 1 && sharedMat.disposed === 0);

  // 둘 다 선택 + 스타일 격리: 각자 clone, 한쪽 스타일 변경이 다른 쪽에 전파되지 않음
  res = r.applySilhouettes([sil('a', 0.3), sil('b', 0.6)], { a: meshA, b: meshB });
  check('shared material: both selected with separate clones', res.applied.length === 2
    && meshA.material !== meshB.material && meshA.material.opacity === 0.3 && meshB.material.opacity === 0.6);
  r.applySilhouettes([sil('a', 0.2), sil('b', 0.6)], { a: meshA, b: meshB });
  check('style update isolated per actor token', meshA.material.opacity === 0.2 && meshB.material.opacity === 0.6
    && sharedMat.opacity === 1);
  r.clearSilhouettes();

  // 닷 반례: 같은 id 루트 교체 A→C — 이전 복원 후 새 루트에 재바인딩, clear 시 C 복원
  const matA = new HostMat(0x222222);
  const matC = new HostMat(0x333333);
  const rootA = mkMesh(matA);
  const rootC = mkMesh(matC);
  r.applySilhouettes([sil('x')], { x: rootA });
  const cloneOld = rootA.material;
  res = r.applySilhouettes([sil('x')], { x: rootC });
  check('same-id root replacement restores old root', rootA.material === matA && cloneOld.disposed === 1);
  check('same-id root replacement binds new root clone', res.applied.includes('x')
    && rootC.material !== matC && rootC.material.depthTest === false && matC.depthTest === true);
  r.clearSilhouettes();
  check('clear after replacement restores new root', rootC.material === matC && matC.disposed === 0);

  // 적용 중 호스트가 재질을 교체하면 clear 가 호스트 재질을 덮어쓰지 않음
  const matD = new HostMat();
  const rootD = mkMesh(matD);
  r.applySilhouettes([sil('d')], { d: rootD });
  const cloneD = rootD.material;
  const hostNewMat = new HostMat(0x444444);
  rootD.material = hostNewMat;
  r.clearSilhouettes();
  check('host-swapped material not overwritten on clear', rootD.material === hostNewMat && cloneD.disposed === 1);

  // 재질 배열 + 그룹 + 스킨 메시: 원소별 clone, 그룹/스켈레톤 무변경, 배열 identity 복원
  const arrMat1 = new HostMat(0x555555);
  const arrMat2 = new HostMat(0x666666);
  const originalArray = [arrMat1, arrMat2];
  const skeleton = { bones: [{ name: 'root' }] };
  const geometry = { groups: [{ start: 0, count: 3, materialIndex: 0 }, { start: 3, count: 3, materialIndex: 1 }] };
  const skinned = {
    isMesh: true, isSkinnedMesh: true, skeleton, geometry,
    material: originalArray, renderOrder: 0, children: [],
  };
  const childMat = new HostMat(0x777777);
  const child = mkMesh(childMat);
  const groupRoot = { children: [skinned, child] };
  res = r.applySilhouettes([sil('skin')], { skin: groupRoot });
  check('material array cloned per element', res.applied.includes('skin')
    && Array.isArray(skinned.material) && skinned.material !== originalArray
    && skinned.material[0] !== arrMat1 && skinned.material[1] !== arrMat2
    && skinned.material.every((m) => m.depthTest === false)
    && arrMat1.depthTest === true && arrMat2.depthTest === true);
  check('skin/group untouched by silhouette', skinned.skeleton === skeleton
    && geometry.groups[1].materialIndex === 1 && child.material !== childMat);
  const arrayClones = [...skinned.material];
  r.clearSilhouettes();
  check('material array identity restored', skinned.material === originalArray && child.material === childMat
    && arrayClones.every((m) => m.disposed === 1) && arrMat1.disposed === 0);

  // 순환 그래프 + 메시 상한
  const cycleMat = new HostMat();
  const cycle = mkMesh(cycleMat);
  cycle.children.push(cycle);
  res = r.applySilhouettes([sil('cycle')], { cycle });
  check('cyclic actor graph bounded and applied once', res.applied.includes('cycle') && cycle.material !== cycleMat);
  r.clearSilhouettes();
  const manyChildren = Array.from({ length: SILHOUETTE_LIMITS.maxMeshesPerActor + 1 },
    () => mkMesh(new HostMat()));
  res = r.applySilhouettes([sil('many')], { many: { children: manyChildren } });
  check('too many meshes rejected without partial apply',
    res.rejected.some((x) => x.id === 'many' && x.reason === 'too-many-meshes')
    && manyChildren.every((m) => m.material.depthTest === true));

  // 같은 메시 소유 이전: 이전 id 가 목록에서 빠지면 같은 호출에서 새 id 가 바인딩
  const transferMat = new HostMat();
  const transferMesh = mkMesh(transferMat);
  r.applySilhouettes([sil('owner1')], { owner1: transferMesh });
  res = r.applySilhouettes([sil('owner2')], { owner2: transferMesh });
  check('mesh ownership transfers within same call', res.applied.includes('owner2')
    && res.restored === 1 && transferMesh.material !== transferMat
    && transferMesh.material.depthTest === false);
  r.clearSilhouettes();
  check('transfer clear restores original', transferMesh.material === transferMat);

  // 무효 입력 / actorObjects 부재 시 기존 실루엣 정리
  const matE = new HostMat();
  const rootE = mkMesh(matE);
  r.applySilhouettes([sil('e')], { e: rootE });
  res = r.applySilhouettes(null, { e: rootE });
  check('invalid silhouettes input clears existing', res.ok === false && rootE.material === matE && r.silhouetteCount() === 0);
  r.applySilhouettes([sil('e')], { e: rootE });
  res = r.applySilhouettes([sil('e')], undefined);
  check('no actorObjects clears existing', res.ok === false && rootE.material === matE && r.silhouetteCount() === 0);
  r.dispose();
}

/* ═══ K. allowlist — 자격/거리/LOS, 임의 리포트, activeOnly 우회, 정리 ═══ */
{
  const cam = { x: 0, z: 32 };
  const player = { x: 0, z: 17 };
  check('alive unspecified + aggro false is not eligible',
    silhouetteEligibility({ id: 'u', x: 0, z: 15, aggro: false }).eligible === false);
  check('active alone is not eligible',
    silhouetteEligibility({ id: 'u', x: 0, z: 15, active: true }).eligible === false);
  check('active+visible is eligible',
    silhouetteEligibility({ id: 'u', x: 0, z: 15, active: true, visible: true }).eligible === true);
  check('engaged dormant is not eligible',
    silhouetteEligibility({ id: 'u', x: 0, z: 15, engaged: true, dormant: true }).reason === 'dormant');
  check('engaged vault/hidden is not eligible',
    silhouetteEligibility({ id: 'u', x: 0, z: 15, engaged: true, inVault: true }).reason === 'hidden');
  const filtered = filterSilhouetteCandidates([
    { id: 'near', x: 0, z: 15, engaged: true },
    { id: 'far', x: 0, z: -10, engaged: true },
    { id: 'dormant', x: 1, z: 15, engaged: true, dormant: true },
    { id: 'side', x: -14, z: 20, engaged: true },
  ], cam, player, { fovDeg: 40 });
  check('filter keeps only near engaged in view', filtered.candidateIds.join(',') === 'near');
  check('filter reasons far/dormant/view-angle',
    filtered.excluded.some((e) => e.id === 'far' && e.reason === 'far_from_player')
    && filtered.excluded.some((e) => e.id === 'dormant' && e.reason === 'dormant')
    && filtered.excluded.some((e) => e.id === 'side' && e.reason === 'out_of_view_angle'));
  check('distance caps cannot be widened by opts',
    filterSilhouetteCandidates([{ id: 'far', x: 0, z: -10, engaged: true }], cam, player,
      { maxPlayerDistance: 9999 }).candidates.length === 0);

  // 임의 리포트: allowlist 밖 실루엣/occluder 거부, 플레이어 가림 분리
  const L1 = getFloorLayout(1);
  const tall = L1.colliders.find((w) => w.cutawayRole === 'tall_back');
  const side = L1.colliders.find((w) => w.cutawayRole === 'low_south' && w.z1 === 21 && w.z2 === 21);
  const actors = [
    { id: 'near', x: 0, z: 15, engaged: true },
    { id: 'dormant', x: 1, z: 15, engaged: true, dormant: true },
    { id: 'far', x: 0, z: -10, engaged: true },
  ];
  const seenByDep = {};
  const fakeDeps = {
    ...deps,
    getOccludedActors: (c, p, list, layout, opts) => {
      seenByDep.ids = list.map((a) => a.id);
      seenByDep.opts = opts;
      return {
        playerOccluded: true,
        occludedActors: ['near', 'dormant', 'far', 'ghost'],
        silhouettes: ['near', 'dormant', 'far', 'ghost'].map((id) => ({ id, style: { fillOpacity: 0.5 } })),
        occluders: [
          { kind: 'wall', id: tall.id, occluding: true, opacity: 0.35, heightScale: 0.5, blocks: ['dormant'] },
          { kind: 'wall', id: tall.id, occluding: true, opacity: 0.35, heightScale: 0.5, blocks: ['near'] },
          { kind: 'wall', id: side.id, occluding: true, opacity: 0.45, heightScale: 0.6, blocks: ['player'] },
        ],
        cutaway: { [tall.id]: { opacity: 0.35, heightScale: 0.5 } },
      };
    },
  };
  const { THREE } = makeMockTHREE();
  const r = createDungeonRenderer({ THREE, layout: L1, deps: fakeDeps });
  const mkObj = () => ({ material: { transparent: false, opacity: 1, depthTest: true, depthWrite: true }, renderOrder: 0, children: [] });
  const objects = { near: mkObj(), dormant: mkObj(), far: mkObj(), ghost: mkObj() };
  const nearOriginal = objects.near.material;
  let res = r.update(cam, player, actors, objects, { activeOnly: false });
  check('dep receives only allowlisted candidates', seenByDep.ids.join(',') === 'near');
  check('activeOnly:false override is stripped', seenByDep.opts.activeOnly === true);
  check('arbitrary report silhouettes filtered to allowlist', res.silhouettes.applied.join(',') === 'near'
    && objects.dormant.material.depthTest === true && objects.far.material.depthTest === true
    && objects.ghost.material.depthTest === true);
  check('rejected silhouettes reported', res.rejectedSilhouettes.length === 3);
  const tallMesh = r.group.children.find((m) => m.userData.id === tall.id);
  const sideMesh = r.group.children.find((m) => m.userData.id === side.id);
  check('occluder blocking only ineligible actor rejected (tall_back stays)',
    tallMesh.material.opacity === 1 && res.rejectedOccluders.some((o) => o.id === tall.id));
  check('fake occluder geometry claim rejected',
    res.rejectedOccluders.some((o) => o.id === tall.id && o.reason === 'occluder-geometry-mismatch'));
  check('player occlusion cutaway separate from actor silhouettes',
    res.playerOccluded === true && sideMesh.material.opacity === 0.45);
  // actorObjects 없이 update → 기존 실루엣 정리
  res = r.update(cam, player, actors, undefined, {});
  check('update without actorObjects clears silhouettes',
    objects.near.material === nearOriginal && r.silhouetteCount() === 0
    && res.silhouettes.rejected.some((x) => x.reason === 'no-actor-objects'));
  r.dispose();

  // 무효 리포트 → 실루엣+컷어웨이 정리
  let call = 0;
  const flakyDeps = {
    ...deps,
    getOccludedActors: () => {
      call += 1;
      if (call === 1) {
        return {
          playerOccluded: false, occludedActors: ['near'],
          silhouettes: [{ id: 'near', style: { fillOpacity: 0.5 } }],
          occluders: [{ kind: 'wall', id: side.id, occluding: true, opacity: 0.45, heightScale: 0.6, blocks: ['near'] }],
        };
      }
      return null;
    },
  };
  const m2 = makeMockTHREE();
  const r2 = createDungeonRenderer({ THREE: m2.THREE, layout: L1, deps: flakyDeps });
  const obj2 = { near: mkObj() };
  const original2 = obj2.near.material;
  r2.update(cam, player, actors, obj2, {});
  check('precondition silhouette applied before invalid report', obj2.near.material !== original2);
  res = r2.update(cam, player, actors, obj2, {});
  const sideMesh2 = r2.group.children.find((m) => m.userData.id === side.id);
  check('invalid report clears silhouettes and standing',
    res.ok === false && obj2.near.material === original2 && sideMesh2.material.opacity === 0.22);
  r2.dispose();

  // planSilhouettesFromReport: 가림 증거 없는 실루엣 거부
  const plan = planSilhouettesFromReport(
    { silhouettes: [{ id: 'near' }], occludedActors: [], playerOccluded: true },
    actors, cam, player, {});
  check('no occlusion evidence means no silhouette (player occlusion separate)',
    plan.show.length === 0 && plan.playerOccluded === true
    && plan.rejected.some((x) => x.reason === 'no-occlusion-evidence'));
}

/* ═══ L. CCD 반례 — 주입 장벽/ resolve 점프/maxStep 클램프/반올림 ═══ */
{
  const L1 = getFloorLayout(1);
  const inBarrier = (z) => z > 17.9 && z < 18.1;
  const barrierWalkable = (layout, x, z, radius) => isWalkable(layout, x, z, radius) && !inBarrier(z);
  // maxStep 오버라이드 2 로 얇은 장벽(z 17.9~18.1) 건너 착지 시도 → 장벽 앞에서 정지
  let mv = sweptMoveCircle(L1, { x: 0, z: 18.5 }, { x: 0, z: -2 }, 0.5,
    { maxStep: 2, maxSubsteps: 128 }, { isWalkable: barrierWalkable });
  check('maxStep override clamped to radius/2', mv.maxStep === 0.25);
  check('injected thin barrier not crossed', mv.ok && mv.blocked === true && mv.z >= 18.1 - 1e-9 && mv.z < 18.5 && !inBarrier(mv.z)
    && barrierWalkable(L1, mv.x, mv.z, 0.5) && mv.lastValid.z === mv.z);
  // resolve 점프가 장벽을 건너면 거부하고 마지막 유효 지점 유지
  mv = sweptMoveCircle(L1, { x: 0, z: 18.5 }, { x: 0, z: -0.5 }, 0.5, {},
    { isWalkable: barrierWalkable, resolveCircleCollision: () => ({ x: 0, z: 16.5 }) });
  check('resolve jump across barrier rejected', mv.ok && mv.blocked === true && mv.recovered === false
    && mv.z >= 18.09 && barrierWalkable(L1, mv.x, mv.z, 0.5));
  // resolve 후보가 정확 좌표로는 장벽 안(반올림하면 경계) → 거부
  mv = sweptMoveCircle(L1, { x: 0, z: 18.5 }, { x: 0, z: -0.5 }, 0.5, {},
    { isWalkable: barrierWalkable, resolveCircleCollision: () => ({ x: 0, z: 18.09996 }) });
  check('resolve candidate validated unrounded (inside barrier rejected)',
    mv.recovered === false && mv.z >= 18.09);
  // resolve 후보가 정확 좌표로 유효하면 반올림 없이 그대로 채택
  mv = sweptMoveCircle(L1, { x: 0, z: 18.5 }, { x: 0, z: -0.5 }, 0.5, {},
    { isWalkable: barrierWalkable, resolveCircleCollision: () => ({ x: 0, z: 18.10004 }) });
  check('resolve candidate accepted exact, not rounded', mv.recovered === true && mv.z === 18.10004);
  // 거대 델타 오버플로 없이 절단
  mv = sweptMoveCircle(L1, { x: 0, z: 18.5 }, { x: 1e308, z: 1e308 }, 0.5, {}, deps);
  check('huge delta truncated without overflow', mv.ok && mv.truncated === true
    && Number.isFinite(mv.x) && Number.isFinite(mv.z) && isWalkable(L1, mv.x, mv.z, 0.5));
}

/* ═══ M. 플랜 하드 상한 선검증 · 호스트 자원 보호 ═══ */
{
  const L1 = getFloorLayout(1);
  const L3 = getFloorLayout(3);
  check('polygon points over hard limit rejected before plan',
    planDungeonGeometry({ ...L3, polygon: Array.from({ length: HARD_LIMITS.maxPolygonPoints + 1 }, (_, i) => [i, i]) }).ok === false);
  check('spawnPoints over hard limit rejected',
    planDungeonGeometry({ ...L1, spawnPoints: Array.from({ length: HARD_LIMITS.maxSpawnPoints + 1 }, () => ({ x: 0, z: 18 })) }).ok === false);
  check('props over hard limit rejected',
    planDungeonGeometry({ ...L1, props: Array.from({ length: HARD_LIMITS.maxProps + 1 }, (_, i) => ({ id: `p${i}`, x: 0, z: 18 })) }).ok === false);
  check('walls over hard limit rejected even if limits widened',
    validateLayoutForRender(
      { ...L1, colliders: Array.from({ length: HARD_LIMITS.maxWalls + 1 }, (_, i) => ({ ...L1.colliders[0], id: `w${i}` })) },
      { maxWalls: 9999 }).ok === false);
  check('huge coordinate rejected',
    planDungeonGeometry({ ...L1, colliders: L1.colliders.map((w, i) => (i === 0 ? { ...w, x1: 1e9 } : w)) }).ok === false);
  const baseTotal = planDungeonGeometry(L1).plan.totalMeshes;
  check('spawn markers counted in mesh budget before allocation',
    planDungeonGeometry(L1, { includeSpawnMarkers: true, limits: { maxMeshes: baseTotal + 2 } }).ok === false);

  // hidden 아치 메시 visible=false (투명 렌더링으로 노출하지 않음)
  const mHidden = makeMockTHREE();
  const rHidden = createDungeonRenderer({ THREE: mHidden.THREE, layout: getFloorLayout(2), deps });
  const hiddenMeshes = rHidden.group.children.filter((m) => m.userData.id.startsWith('arch_vault'));
  check('hidden arch meshes not visible', hiddenMeshes.length === 3 && hiddenMeshes.every((m) => m.visible === false));
  rHidden.dispose();

  // dispose: 그룹에 호스트가 넣은 자식은 해제/제거하지 않음
  const { THREE } = makeMockTHREE();
  const r = createDungeonRenderer({ THREE, layout: L1, deps });
  const hostChild = {
    geometry: { disposed: 0, dispose() { this.disposed += 1; } },
    material: { disposed: 0, dispose() { this.disposed += 1; } },
    children: [], parent: null,
  };
  const groupRef = r.group;
  groupRef.add(hostChild);
  r.dispose();
  check('dispose does not dispose host child resources',
    hostChild.geometry.disposed === 0 && hostChild.material.disposed === 0
    && groupRef.children.includes(hostChild));

  // 컷어웨이 재질 identity: 호스트가 교체한 공유 재질은 변형하지 않고 거부
  const m3 = makeMockTHREE();
  const r3 = createDungeonRenderer({ THREE: m3.THREE, layout: L1, deps });
  const side = L1.colliders.find((w) => w.cutawayRole === 'side');
  const sideMesh = r3.group.children.find((m) => m.userData.id === side.id);
  const hostSharedMat = { transparent: false, opacity: 1, depthWrite: true };
  sideMesh.material = hostSharedMat;
  const res = r3.applyOcclusion({ occluders: [{ kind: 'wall', id: side.id, occluding: true, opacity: 0.45, heightScale: 0.6 }] });
  check('cutaway material identity mismatch rejected, host material untouched',
    res.rejected.some((x) => x.id === side.id && x.reason === 'material-identity-mismatch')
    && hostSharedMat.opacity === 1 && hostSharedMat.transparent === false);
  r3.dispose();

  // 재질 생성 도중 실패 시 owned 자원 정리
  const boom = makeMockTHREE();
  let matCount = 0;
  const OriginalMat = boom.THREE.MeshStandardMaterial;
  boom.THREE.MeshStandardMaterial = class extends OriginalMat {
    constructor(spec) {
      matCount += 1;
      if (matCount === 4) throw new Error('material boom');
      super(spec);
    }
  };
  const failed = createDungeonRenderer({ THREE: boom.THREE, layout: L1, deps });
  check('material creation failure cleans owned resources',
    failed.ok === false && failed.group === null && failed.disposedOnFailure > 0);
}


console.log(`── v90 dungeon layout renderer QA: ${pass} pass, ${failCount} fail ──`);
if (failCount > 0) {
  for (const f of failures) console.log('FAIL:', f);
  console.log('FAILED');
  process.exit(1);
}
console.log('ALL PASS');
