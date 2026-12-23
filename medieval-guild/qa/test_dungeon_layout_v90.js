// test_dungeon_layout_v90.js — 《다크 솔트》 v9.0 「멀티룸 던전 구조(3층)」 계약 테스트
// 실행: node --experimental-default-type=module medieval-guild/qa/test_dungeon_layout_v90.js
//
// 검증 항목(플랜 완료 기준):
//  ① 3층 전부: 입구 안전 구역 내 몹 스폰 0 + 안전 구역 경계 여유(SPAWN_SAFE_MARGIN)
//  ② BFS 100% — 입구 → 모든 방·출구 도달 가능(checkConnectivity)
//  ③ 복도/아치 폭 ≥ 플레이어+동료 통과 최소 폭(실측 개구부 포함)
//  ④ 기둥과 스폰 포인트 비겹침 · 기둥-벽/기둥-기둥 간격
//  ⑤ 보스 아레나 원형 회피 여유(내접원·회피 링·보스 벽 여유·기둥 0)
//  ⑥ 미니맵 [0,1] 정규화 경계 + 왕복 변환
//  ⑦ 벽 충돌 해석 정상(isWalkable / resolveCircleCollision)
//  ⑧ 3층 설계 의도(방/복도/숨겨진 방/대칭 기둥열/아치 관문) 구조 확인
//  ⑨ 쿼터뷰 시야 컷어웨이 — 벽 facing/cutawayRole 메타 · getOccludingWalls(cam, player, layout [, {actors}])
//     · getOccludedActors(cam, player, actors, layout) — "벽이있어도 앞에 시야를 안가리게" · "벽뒤에 몹이랑 싸우는데 안보여"
//     (남쪽 벽 뒤 플레이어 → 그 남쪽 벽이 occluding 검출 / 북쪽 벽 뒤 → 미검출 / 벽 뒤 활성 몹 → 실루엣 + 벽 컷어웨이)
import {
  MODULE_ID, MODULE_VERSION, FLOOR_IDS, FLOOR_LAYOUTS, FLOOR_SOURCES_FROZEN,
  PLAYER_RADIUS, ALLY_RADIUS, MIN_PASSAGE_WIDTH, MIN_ARCH_WIDTH, SPAWN_SAFE_MARGIN,
  SPAWN_PILLAR_CLEARANCE, SPAWN_ARCH_CLEARANCE, MIN_PILLAR_GAP, MIN_PILLAR_WALL_CLEARANCE,
  MINIMAP_MARGIN, ENEMY_RADIUS, ENEMY_TYPES, SPAWN_TIERS, TIER_QUOTA, BOSS_ARENA_RULES, BOSS_TYPE,
  getFloorLayout, isWalkable, isInsideFloor, resolveCircleCollision, checkConnectivity,
  validateLayout, validateAllLayouts, measureArchClearance, toMinimap, fromMinimap, getMinimap,
  pointInRoom, isInEntrySafeZone, getSpawnPoints, describeLayoutStats, minimapCoordValues,
  getOccludingWalls, getOccludedActors, CUTAWAY_ROLES, CUTAWAY_GUIDE, OCCLUSION_CUTAWAY_GUIDE,
  PILLAR_CUTAWAY_GUIDE, SILHOUETTE_GUIDE, OCCLUSION_RAY_RADIUS, FACING_DIRS,
} from '../src/dungeon/dungeon_layout_v90.js';

let pass = 0, fail = 0;
const failures = [];
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; if (failures.length < 60) failures.push(name); }
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
function distPointSeg(x, z, x1, z1, x2, z2) {
  const dx = x2 - x1, dz = z2 - z1;
  const len2 = dx * dx + dz * dz;
  let t = len2 > 0 ? ((x - x1) * dx + (z - z1) * dz) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x - (x1 + dx * t), z - (z1 + dz * t));
}
function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
function roomContains(room, x, z) {
  if (room.shape === 'rect') return x >= room.x1 - 1e-9 && x <= room.x2 + 1e-9 && z >= room.z1 - 1e-9 && z <= room.z2 + 1e-9;
  let inside = false;
  const poly = room.polygon;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if (((zi > z) !== (zj > z)) && (x < ((xj - xi) * (z - zi)) / (zj - zi) + xi)) inside = !inside;
  }
  return inside;
}
function polygonDistEdge(poly, x, z) {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    best = Math.min(best, distPointSeg(x, z, a[0], a[1], b[0], b[1]));
  }
  return best;
}

/* ════════════════════════════════════════════════════════════════════════
   A. 모듈 표면 · 캐시 · 불변성
   ════════════════════════════════════════════════════════════════════════ */
check('module id', MODULE_ID === 'dungeon_layout_v90');
check('module version 90.x', /^90\.\d+\.\d+$/.test(MODULE_VERSION));
check('floor ids', JSON.stringify(FLOOR_IDS) === JSON.stringify(['catacomb', 'cloister', 'cathedral_boss']));
check('floor layouts length 3', FLOOR_LAYOUTS.length === 3);
check('floor sources frozen length 3', FLOOR_SOURCES_FROZEN.length === 3 && Object.isFrozen(FLOOR_SOURCES_FROZEN));
check('getFloorLayout(1) identity', getFloorLayout(1) === FLOOR_LAYOUTS[0]);
check('getFloorLayout("catacomb") identity', getFloorLayout('catacomb') === FLOOR_LAYOUTS[0]);
check('getFloorLayout("2") identity', getFloorLayout('2') === FLOOR_LAYOUTS[1]);
check('getFloorLayout("cloister") identity', getFloorLayout('cloister') === FLOOR_LAYOUTS[1]);
check('getFloorLayout(3) identity', getFloorLayout(3) === FLOOR_LAYOUTS[2]);
check('getFloorLayout("cathedral_boss") identity', getFloorLayout('cathedral_boss') === FLOOR_LAYOUTS[2]);
check('getFloorLayout cache stable', getFloorLayout(2) === getFloorLayout(2));
for (const bad of [0, 4, -1, 1.5, NaN, '', 'nope', 'constructor', null, undefined, {}, [], true]) {
  check(`getFloorLayout invalid -> null (${String(bad)})`, getFloorLayout(bad) === null);
}
for (const L of FLOOR_LAYOUTS) {
  check(`floor ${L.floor} frozen`, Object.isFrozen(L));
  check(`floor ${L.floor} colliders frozen`, Object.isFrozen(L.colliders));
  check(`floor ${L.floor} spawnZones frozen`, Object.isFrozen(L.spawnZones));
  check(`floor ${L.floor} minimap frozen`, Object.isFrozen(L.minimap));
  for (const key of ['rooms', 'corridors', 'colliders', 'arches', 'pillars', 'entrySafeZone', 'exit', 'spawnZones', 'spawnPoints', 'minimap', 'stats', 'bounds', 'playerStart']) {
    check(`floor ${L.floor} has ${key}`, L[key] !== undefined);
  }
  check(`floor ${L.floor} bossArena key present`, 'bossArena' in L);
}
const valAll = validateAllLayouts();
check('validateAllLayouts ok', valAll.ok === true);
for (const r of valAll.results) check(`validateLayout floor ${r.floor} ok (${r.errors.slice(0, 2).join('; ')})`, r.ok === true);

/* ════════════════════════════════════════════════════════════════════════
   B. 3층 공통 계약 — 플랜 완료 기준 전부
   ════════════════════════════════════════════════════════════════════════ */
for (const L of FLOOR_LAYOUTS) {
  const F = `F${L.floor}`;
  const roomIds = new Set(L.rooms.map((r) => r.id));
  const corIds = new Set(L.corridors.map((c) => c.id));

  /* ── ① 입구 안전 구역 · 스폰 ── */
  const safeZones = L.spawnZones.filter((z) => z.tier === 'safe');
  check(`${F} exactly one safe spawn zone`, safeZones.length === 1);
  check(`${F} safe spawn zone count 0`, safeZones[0].count === 0 && safeZones[0].points.length === 0);
  check(`${F} safe zone == entrySafeZone room`, safeZones[0].roomId === L.entrySafeZone.roomId);
  check(`${F} entrySafeZone room rect matches room`, (() => {
    const r = L.rooms.find((x) => x.id === L.entrySafeZone.roomId);
    return r && r.shape === 'rect' && r.x1 === L.entrySafeZone.x1 && r.x2 === L.entrySafeZone.x2 && r.z1 === L.entrySafeZone.z1 && r.z2 === L.entrySafeZone.z2;
  })());
  check(`${F} playerStart inside entrySafeZone`, isInEntrySafeZone(L, L.playerStart.x, L.playerStart.z, 0));
  check(`${F} playerStart walkable`, isWalkable(L, L.playerStart.x, L.playerStart.z, PLAYER_RADIUS));
  check(`${F} entrySafeZone center walkable`, isWalkable(L, L.entrySafeZone.x, L.entrySafeZone.z, PLAYER_RADIUS));
  check(`${F} entry safe zone has 0 spawn points inside`, L.spawnPoints.every((p) => !isInEntrySafeZone(L, p.x, p.z, 0)));
  check(`${F} entry safe zone has 0 spawns even with pad 0.4`, L.spawnPoints.every((p) => !isInEntrySafeZone(L, p.x, p.z, 0.4)));
  let minSafeGap = Infinity;
  for (const p of L.spawnPoints) {
    const s = L.entrySafeZone;
    const ex = Math.max(s.x1 - p.x, 0, p.x - s.x2);
    const ez = Math.max(s.z1 - p.z, 0, p.z - s.z2);
    const gap = Math.hypot(ex, ez);
    minSafeGap = Math.min(minSafeGap, gap);
    check(`${F} spawn ${p.id} safe-zone margin >= ${SPAWN_SAFE_MARGIN}`, gap >= SPAWN_SAFE_MARGIN - 1e-6);
  }
  check(`${F} min safe-zone margin measured`, minSafeGap >= SPAWN_SAFE_MARGIN - 1e-6);

  // 티어별 구역(안전 0 · 초입 소규모 · 중반 분대 · 심층 정예 · 보스방)
  for (const tier of ['safe', 'threshold', 'mid', 'deep']) {
    check(`${F} has ${tier} tier zone`, L.spawnZones.some((z) => z.tier === tier));
  }
  for (const z of L.spawnZones) {
    check(`${F} zone ${z.id} valid tier`, SPAWN_TIERS.includes(z.tier));
    check(`${F} zone ${z.id} count matches points`, z.count === z.points.length);
    const q = TIER_QUOTA[z.tier];
    check(`${F} zone ${z.id} count ${z.count} in quota [${q.min},${q.max}]`, z.count >= q.min && z.count <= q.max);
    check(`${F} zone ${z.id} anchored to room/corridor`, (z.roomId && roomIds.has(z.roomId)) || (z.corridorId && corIds.has(z.corridorId)));
    if (z.roomId) check(`${F} zone ${z.id} room exists`, roomIds.has(z.roomId));
    if (z.corridorId) check(`${F} zone ${z.id} corridor exists`, corIds.has(z.corridorId));
    for (const p of z.points) {
      check(`${F} spawn ${p.id} known type`, ENEMY_TYPES.includes(p.type));
      check(`${F} spawn ${p.id} radius matches type`, p.radius === ENEMY_RADIUS[p.type]);
      check(`${F} spawn ${p.id} touchable walkable`, isWalkable(L, p.x, p.z, p.radius + 0.05));
      check(`${F} spawn ${p.id} walkable (own radius)`, isWalkable(L, p.x, p.z, p.radius));
      if (z.roomId) check(`${F} spawn ${p.id} inside zone room`, pointInRoom(L, z.roomId, p.x, p.z));
      if (z.corridorId) {
        const cor = L.corridors.find((c) => c.id === z.corridorId);
        check(`${F} spawn ${p.id} inside zone corridor`, cor.rects.some((rc) => p.x >= rc.x1 - 1e-9 && p.x <= rc.x2 + 1e-9 && p.z >= rc.z1 - 1e-9 && p.z <= rc.z2 + 1e-9));
      }
      // ④ 기둥과 스폰 포인트 비겹침
      for (const pil of L.pillars) {
        const gap = dist(p.x, p.z, pil.x, pil.z) - pil.r - p.radius;
        check(`${F} spawn ${p.id} clears pillar ${pil.id} (+${SPAWN_PILLAR_CLEARANCE})`, gap >= SPAWN_PILLAR_CLEARANCE - 1e-6);
      }
      for (const a of L.arches) {
        check(`${F} spawn ${p.id} clears arch ${a.id} (>=${SPAWN_ARCH_CLEARANCE})`, dist(p.x, p.z, a.x, a.z) >= SPAWN_ARCH_CLEARANCE - 1e-6);
      }
    }
  }
  const sumZone = L.spawnZones.reduce((s, z) => s + z.count, 0);
  check(`${F} totalSpawns == sum(zone counts) == spawnPoints.length`, sumZone === L.totalSpawns && L.spawnPoints.length === L.totalSpawns);
  check(`${F} getSpawnPoints mirrors spawnPoints`, getSpawnPoints(L) === L.spawnPoints);
  check(`${F} stats.spawnCount matches`, L.stats.spawnCount === L.totalSpawns);
  const bossSpawns = L.spawnPoints.filter((p) => p.type === BOSS_TYPE);
  if (L.floor === 3) {
    check(`${F} boss floor has 1 azgorath`, bossSpawns.length === 1);
    check(`${F} has boss tier zone`, L.spawnZones.some((z) => z.tier === 'boss'));
    const bz = L.spawnZones.find((z) => z.tier === 'boss');
    check(`${F} boss tier zone count >= 2 (boss + guards)`, bz.count >= 2);
    check(`${F} boss spawns inside boss zone`, bz.points.some((p) => p.type === BOSS_TYPE));
  } else {
    check(`${F} non-boss floor has no azgorath`, bossSpawns.length === 0);
    check(`${F} non-boss floor has no boss tier zone`, !L.spawnZones.some((z) => z.tier === 'boss'));
  }

  /* ── ② BFS 연결성 100% ── */
  const conn = checkConnectivity(L);
  check(`${F} connectivity ok`, conn.ok === true);
  check(`${F} BFS start sample found`, conn.startFound === true);
  check(`${F} BFS 100% passable reachable (${conn.reachableCount}/${conn.totalPassable})`, conn.reachableCount === conn.totalPassable && conn.unreachableSamples === 0);
  check(`${F} BFS rooms covered == layout rooms`, conn.rooms.length === L.rooms.length);
  check(`${F} BFS unreachableRooms empty`, conn.unreachableRooms.length === 0);
  check(`${F} BFS centerUnreachable empty`, conn.centerUnreachable.length === 0);
  for (const rr of conn.rooms) {
    check(`${F} room ${rr.id} reachable`, rr.reachable === true);
    check(`${F} room ${rr.id} center reachable`, rr.centerReachable === true);
    check(`${F} room ${rr.id} all passable samples reached (${rr.reachableSamples}/${rr.passableSamples})`, rr.reachableSamples === rr.passableSamples && rr.passableSamples > 0);
  }
  check(`${F} exit reachable`, conn.exit.reachable === true);
  check(`${F} exit walkable`, isWalkable(L, L.exit.x, L.exit.z, 0.45));
  check(`${F} exit inside a room`, L.rooms.some((r) => roomContains(r, L.exit.x, L.exit.z)));
  // 방 중심 전부 보행 가능(기둥·장식과 비겹침)
  for (const r of L.rooms) check(`${F} room ${r.id} center walkable`, isWalkable(L, r.x, r.z, PLAYER_RADIUS));

  /* ── ③ 복도/아치 폭 ── */
  const minPartyWidth = PLAYER_RADIUS * 2 + ALLY_RADIUS * 2 + 0.4;
  check(`${F} MIN_PASSAGE_WIDTH == player+ally min ${minPartyWidth}`, near(MIN_PASSAGE_WIDTH, minPartyWidth, 1e-9));
  for (const c of L.corridors) {
    check(`${F} corridor ${c.id} width ${c.width} >= MIN_PASSAGE_WIDTH`, c.width >= MIN_PASSAGE_WIDTH - 1e-9);
    check(`${F} corridor ${c.id} axis-aligned`, c.axisAligned === true);
    // 중심선 표본: 플레이어+동료 반경 합(1.0m) 원이 지나갈 수 있어야 함
    let clear = true;
    for (let i = 0; i < c.points.length - 1; i++) {
      const [ax, az] = c.points[i], [bx, bz] = c.points[i + 1];
      const segLen = dist(ax, az, bx, bz);
      const steps = Math.max(1, Math.ceil(segLen / 0.4));
      for (let k = 0; k <= steps; k++) {
        const x = ax + ((bx - ax) * k) / steps, z = az + ((bz - az) * k) / steps;
        if (!isWalkable(L, x, z, PLAYER_RADIUS + ALLY_RADIUS)) { clear = false; break; }
      }
      if (!clear) break;
    }
    check(`${F} corridor ${c.id} centerline passes player+ally (r=${PLAYER_RADIUS + ALLY_RADIUS})`, clear);
  }
  for (const a of L.arches) {
    check(`${F} arch ${a.id} width >= MIN_ARCH_WIDTH`, a.width >= MIN_ARCH_WIDTH - 1e-9);
    const m = measureArchClearance(L, a);
    check(`${F} arch ${a.id} measured clearance exists`, !!m && !m.blocked);
    check(`${F} arch ${a.id} clearance ${m.gap} >= MIN_ARCH_WIDTH (${MIN_ARCH_WIDTH})`, m.gap >= MIN_ARCH_WIDTH - 1e-6);
    check(`${F} arch ${a.id} clearance <= arch width`, m.gap <= a.width + 1e-6);
    const cor = L.corridors.find((c) => c.id === a.corridorId);
    check(`${F} arch ${a.id} corridor exists`, !!cor);
    if (a.mount === 'wall') check(`${F} arch ${a.id} clearance == corridor width (${cor && cor.width})`, cor && Math.abs(m.gap - cor.width) <= 0.2);
    check(`${F} arch ${a.id} frame overlap <= 1.2`, a.width - m.gap <= 1.2 + 1e-6);
    check(`${F} arch ${a.id} center passable for player+ally`, isWalkable(L, a.x, a.z, PLAYER_RADIUS + ALLY_RADIUS));
    check(`${F} arch ${a.id} valid mount`, a.mount === 'wall' || a.mount === 'corridor');
    check(`${F} arch ${a.id} valid orientation`, a.orientation === 'x' || a.orientation === 'z');
    for (const rid of a.rooms) check(`${F} arch ${a.id} room ${rid} exists`, roomIds.has(rid));
  }
  check(`${F} has at least 3 arches`, L.arches.length >= 3);

  /* ── ④ 기둥 정합 ── */
  for (const p of L.pillars) {
    const r = L.rooms.find((x) => x.id === p.roomId);
    check(`${F} pillar ${p.id} room exists`, !!r);
    if (r) check(`${F} pillar ${p.id} inside room ${r.id}`, roomContains(r, p.x, p.z));
    let minWall = Infinity;
    for (const w of L.colliders) minWall = Math.min(minWall, distPointSeg(p.x, p.z, w.x1, w.z1, w.x2, w.z2));
    check(`${F} pillar ${p.id} wall clearance ${(minWall - p.r).toFixed(2)} >= ${MIN_PILLAR_WALL_CLEARANCE}`, minWall - p.r >= MIN_PILLAR_WALL_CLEARANCE - 1e-6);
    check(`${F} pillar ${p.id} blocks movement at center`, !isWalkable(L, p.x, p.z, PLAYER_RADIUS));
  }
  for (let i = 0; i < L.pillars.length; i++) for (let j = i + 1; j < L.pillars.length; j++) {
    const a = L.pillars[i], b = L.pillars[j];
    const gap = dist(a.x, a.z, b.x, b.z) - a.r - b.r;
    check(`${F} pillar pair ${a.id}/${b.id} no overlap and gap >= MIN_PILLAR_GAP`, gap >= MIN_PILLAR_GAP - 1e-6);
  }

  /* ── ⑤ 보스 아레나 ── */
  if (L.floor !== 3) {
    check(`${F} no boss arena`, L.bossArena === null);
  } else {
    const ba = L.bossArena;
    check(`${F} boss arena exists`, !!ba);
    check(`${F} arena 8 sides`, ba.sides === BOSS_ARENA_RULES.sides && ba.vertices.length === 8);
    check(`${F} arena center`, near(ba.center.x, 0, 1e-9) && near(ba.center.z, -28, 1e-9));
    const inr = ba.circumradius * Math.cos(Math.PI / 8);
    check(`${F} arena inradius ${ba.inradius} ~ R·cos(π/8)`, near(ba.inradius, inr, 1e-3));
    check(`${F} arena inradius >= ${BOSS_ARENA_RULES.minInradius}`, ba.inradius >= BOSS_ARENA_RULES.minInradius);
    check(`${F} arena inradius in room`, near(ba.inradius, L.rooms.find((r) => r.id === 'boss_arena').inradius, 1e-6));
    check(`${F} boss wall margin ${ba.bossWallMargin} >= ${BOSS_ARENA_RULES.minBossWallMargin}`, ba.bossWallMargin >= BOSS_ARENA_RULES.minBossWallMargin - 1e-6);
    check(`${F} boss wall margin == inradius - boss radius`, near(ba.bossWallMargin, ba.inradius - ENEMY_RADIUS[ba.bossType], 1e-3));
    // 정8각형 균일 변 길이
    const edgeLens = ba.vertices.map((v, i) => { const w = ba.vertices[(i + 1) % ba.vertices.length]; return dist(v[0], v[1], w[0], w[1]); });
    check(`${F} arena regular octagon (equal edges)`, edgeLens.every((l) => Math.abs(l - edgeLens[0]) < 1e-3));
    // 모든 꼭짓점 거리 = circumradius
    check(`${F} arena vertices on circumcircle`, ba.vertices.every((v) => near(dist(v[0], v[1], ba.center.x, ba.center.z), ba.circumradius, 1e-3)));
    // 회피 링(반경 8m 원 전체) 보행 가능
    let ringBlocked = 0;
    for (let k = 0; k < BOSS_ARENA_RULES.dodgeRingSamples; k++) {
      const ang = (k / BOSS_ARENA_RULES.dodgeRingSamples) * Math.PI * 2;
      const x = ba.center.x + Math.cos(ang) * BOSS_ARENA_RULES.dodgeRingRadius;
      const z = ba.center.z + Math.sin(ang) * BOSS_ARENA_RULES.dodgeRingRadius;
      if (!isWalkable(L, x, z, PLAYER_RADIUS)) ringBlocked += 1;
    }
    check(`${F} arena dodge ring r=8 fully walkable (${BOSS_ARENA_RULES.dodgeRingSamples} samples)`, ringBlocked === 0);
    check(`${F} arena center walkable`, isWalkable(L, ba.center.x, ba.center.z, PLAYER_RADIUS));
    // 아레나 내부 기둥 0 (전신 시야)
    const pillarsInside = L.pillars.filter((p) => roomContains(L.rooms.find((r) => r.id === 'boss_arena'), p.x, p.z));
    check(`${F} arena has 0 pillars inside`, pillarsInside.length === BOSS_ARENA_RULES.maxPillarsInside);
    // 보스 스폰: 보스 반경으로 보행 가능 + 벽 여유
    check(`${F} boss spawn walkable at boss radius`, isWalkable(L, ba.bossSpawn.x, ba.bossSpawn.z, ENEMY_RADIUS[ba.bossType]));
    const bossR = ENEMY_RADIUS[ba.bossType];
    let bossMinWall = Infinity;
    for (const w of L.colliders) bossMinWall = Math.min(bossMinWall, distPointSeg(ba.bossSpawn.x, ba.bossSpawn.z, w.x1, w.z1, w.x2, w.z2));
    check(`${F} boss spawn wall gap ${bossMinWall.toFixed(2)} >= boss radius + ${BOSS_ARENA_RULES.bossSpawnMinWallGap}`, bossMinWall >= bossR + BOSS_ARENA_RULES.bossSpawnMinWallGap - 1e-6);
    check(`${F} boss spawn inside arena polygon`, roomContains(L.rooms.find((r) => r.id === 'boss_arena'), ba.bossSpawn.x, ba.bossSpawn.z));
    check(`${F} boss spawn matches azgorath spawn point`, bossSpawns.length === 1 && near(bossSpawns[0].x, ba.bossSpawn.x, 1e-9) && near(bossSpawns[0].z, ba.bossSpawn.z, 1e-9));
    check(`${F} exit is the boss altar`, L.exit.kind === 'boss_altar' && pointInRoom(L, 'boss_arena', L.exit.x, L.exit.z));
    // 아치 관문(아레나 진입) 폭 ≥ 6m
    const arenaGate = L.arches.find((a) => a.id === 'arch_arena_gate');
    check(`${F} arena gate arch exists`, !!arenaGate);
    if (arenaGate) {
      const m = measureArchClearance(L, arenaGate);
      check(`${F} arena gate clearance ${m.gap} >= ${BOSS_ARENA_RULES.gateMinWidth}`, m.gap >= BOSS_ARENA_RULES.gateMinWidth);
    }
    // 보스→플레이어 동선: 아레나 남쪽 관문에서 보스까지 직선 보행 가능(전신 시야)
    let laneClear = true;
    for (let z = -16.2; z >= -33.5; z -= 0.5) if (!isWalkable(L, 0, z, PLAYER_RADIUS)) { laneClear = false; break; }
    check(`${F} arena center lane gate->boss walkable`, laneClear);
  }

  /* ── ⑥ 미니맵 [0,1] 정규화 ── */
  const mm = getMinimap(L);
  check(`${F} minimap exists`, !!mm && mm === L.minimap);
  const allVals = minimapCoordValues(mm);
  check(`${F} minimap coord values collected (${allVals.length})`, allVals.length > 100);
  check(`${F} minimap all coords within [0,1] (min ${Math.min(...allVals).toFixed(4)}, max ${Math.max(...allVals).toFixed(4)})`, allVals.every((v) => v >= 0 && v <= 1));
  const pos = [];
  for (const r of mm.rooms) for (const p of r.polygon) pos.push(p[0], p[1]);
  for (const c of mm.corridors) for (const p of c.polyline) pos.push(p[0], p[1]);
  for (const w of mm.walls) pos.push(w.x1, w.y1, w.x2, w.y2);
  for (const p of mm.pillars) pos.push(p.u, p.v);
  for (const a of mm.arches) pos.push(a.u, a.v);
  for (const s of mm.spawns) pos.push(s.u, s.v);
  pos.push(mm.playerStart.u, mm.playerStart.v, mm.exit.u, mm.exit.v);
  pos.push(mm.entrySafeZone.x1, mm.entrySafeZone.y1, mm.entrySafeZone.x2, mm.entrySafeZone.y2);
  check(`${F} minimap positions inside margin [${MINIMAP_MARGIN}, ${1 - MINIMAP_MARGIN}]`,
    pos.every((v) => v >= MINIMAP_MARGIN - 1e-3 && v <= 1 - MINIMAP_MARGIN + 1e-3));
  const rad = [];
  for (const p of mm.pillars) rad.push(p.ru, p.rv);
  for (const s of mm.spawns) rad.push(s.radiusU, s.radiusV);
  for (const c of mm.corridors) rad.push(c.widthU, c.widthV);
  check(`${F} minimap radii/widths > 0 and <= 0.3`, rad.every((v) => v > 0 && v <= 0.3));
  check(`${F} minimap aspect == bounds ratio`, near(mm.aspect, L.bounds.width / L.bounds.depth, 1e-3));
  check(`${F} minimap rooms count`, mm.rooms.length === L.rooms.length);
  check(`${F} minimap corridors count`, mm.corridors.length === L.corridors.length);
  check(`${F} minimap walls count`, mm.walls.length === L.colliders.length);
  check(`${F} minimap walls keep facing/cutawayRole`, mm.walls.every((w, i) => w.facing === L.colliders[i].facing && w.cutawayRole === L.colliders[i].cutawayRole));
  check(`${F} minimap pillars keep cutawayRole`, mm.pillars.every((p, i) => p.cutawayRole === L.pillars[i].cutawayRole));
  check(`${F} minimap pillars count`, mm.pillars.length === L.pillars.length);
  check(`${F} minimap arches count`, mm.arches.length === L.arches.length);
  check(`${F} minimap spawns count`, mm.spawns.length === L.spawnPoints.length);
  check(`${F} minimap playerStart matches toMinimap`, (() => { const t = toMinimap(L, L.playerStart.x, L.playerStart.z); return t && near(t.u, mm.playerStart.u, 1e-3) && near(t.v, mm.playerStart.v, 1e-3); })());
  check(`${F} minimap exit matches toMinimap`, (() => { const t = toMinimap(L, L.exit.x, L.exit.z); return t && near(t.u, mm.exit.u, 1e-3) && near(t.v, mm.exit.v, 1e-3); })());
  // 왕복 변환 — 방 중심·스폰·플레이어 시작
  let rtMax = 0;
  for (const pt of [[L.playerStart.x, L.playerStart.z], [L.exit.x, L.exit.z], ...L.rooms.map((r) => [r.x, r.z]), ...L.spawnPoints.map((p) => [p.x, p.z])]) {
    const t = toMinimap(L, pt[0], pt[1]);
    const b = fromMinimap(L, t.u, t.v);
    rtMax = Math.max(rtMax, dist(pt[0], pt[1], b.x, b.z));
  }
  check(`${F} minimap roundtrip max error ${rtMax.toFixed(4)}m <= 0.02m`, rtMax <= 0.02);
  check(`${F} toMinimap invalid -> null`, toMinimap(L, NaN, 0) === null && toMinimap('nope', 0, 0) === null);
  check(`${F} fromMinimap invalid -> null`, fromMinimap(L, NaN, 0) === null && fromMinimap('nope', 0, 0) === null);
  check(`${F} minimap wall segments non-zero length`, mm.walls.every((w) => Math.hypot(w.x2 - w.x1, w.y2 - w.y1) > 1e-4));
  if (L.floor === 3) {
    check(`${F} minimap has bossArena`, !!mm.bossArena && mm.bossArena.polygon.length === 8);
    check(`${F} minimap bossArena coords within [0,1]`, mm.bossArena.polygon.every((p) => p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1));
  } else {
    check(`${F} minimap bossArena null`, mm.bossArena === null);
  }

  /* ── ⑦ 벽 충돌 해석 ── */
  check(`${F} colliders non-empty`, L.colliders.length >= 15);
  check(`${F} colliders unique ids`, new Set(L.colliders.map((w) => w.id)).size === L.colliders.length);
  for (const w of L.colliders) {
    check(`${F} wall ${w.id} length > 0.05`, w.len > 0.05 && near(w.len, dist(w.x1, w.z1, w.x2, w.z2), 2e-3));
    check(`${F} wall ${w.id} unit normal`, near(Math.hypot(w.nx, w.nz), 1, 1e-3));
    // 컷어웨이 메타(facing / cutawayRole / 권장 가이드)
    check(`${F} wall ${w.id} facing valid (${w.facing})`, FACING_DIRS.includes(w.facing));
    check(`${F} wall ${w.id} facingAngleDeg in [0,360]`, w.facingAngleDeg >= 0 && w.facingAngleDeg <= 360);
    check(`${F} wall ${w.id} cutawayRole valid (${w.cutawayRole})`, CUTAWAY_ROLES.includes(w.cutawayRole));
    const expRole = w.nz <= -0.5 ? 'low_south' : (w.nz >= 0.5 ? 'tall_back' : 'side');
    check(`${F} wall ${w.id} cutawayRole matches inward normal (nz=${w.nz})`, w.cutawayRole === expRole);
    check(`${F} wall ${w.id} cutaway guide identity`, w.cutaway === CUTAWAY_GUIDE[w.cutawayRole]);
    const mx = (w.x1 + w.x2) / 2, mz = (w.z1 + w.z2) / 2;
    check(`${F} wall ${w.id} inward probe walkable`, isInsideFloor(L, mx + w.nx * 0.5, mz + w.nz * 0.5));
    check(`${F} wall ${w.id} outward probe void`, !isInsideFloor(L, mx - w.nx * 0.5, mz - w.nz * 0.5));
    check(`${F} wall ${w.id} not walkable on line`, !isWalkable(L, mx, mz, PLAYER_RADIUS));
  }
  // 역할별 분포 · 방 남쪽 경계 low_south 벽 보장 · 기둥 컷어웨이 메타
  const roleCounts = { low_south: 0, side: 0, tall_back: 0 };
  for (const w of L.colliders) roleCounts[w.cutawayRole] += 1;
  for (const role of CUTAWAY_ROLES) check(`${F} has ${role} walls (${roleCounts[role]})`, roleCounts[role] > 0);
  check(`${F} low_south guide opacity 0.22 / heightScale 0.35`, CUTAWAY_GUIDE.low_south.opacity === 0.22 && CUTAWAY_GUIDE.low_south.heightScale === 0.35 && CUTAWAY_GUIDE.low_south.fade === true);
  check(`${F} tall_back guide stays opaque 1.0 / 1.0`, CUTAWAY_GUIDE.tall_back.opacity === 1 && CUTAWAY_GUIDE.tall_back.heightScale === 1 && CUTAWAY_GUIDE.tall_back.fade === false);
  check(`${F} side guide between low_south and tall_back`, CUTAWAY_GUIDE.side.opacity > 0.22 && CUTAWAY_GUIDE.side.opacity < 1 && CUTAWAY_GUIDE.side.heightScale > 0.35 && CUTAWAY_GUIDE.side.heightScale < 1);
  check(`${F} every rect room has a south-boundary low_south wall`, L.rooms.every((r) => r.shape !== 'rect' || L.colliders.some((w) => w.nz === -1 && Math.abs(w.z1 - r.z2) < 0.01 && w.x2 > r.x1 && w.x1 < r.x2)));
  for (const p of L.pillars) check(`${F} pillar ${p.id} cutawayRole pillar + guide`, p.cutawayRole === 'pillar' && p.cutaway === PILLAR_CUTAWAY_GUIDE);

  // isWalkable — 기본 반경 = PLAYER_RADIUS
  check(`${F} isWalkable default radius == PLAYER_RADIUS`, isWalkable(L, L.playerStart.x, L.playerStart.z) === isWalkable(L, L.playerStart.x, L.playerStart.z, PLAYER_RADIUS));
  check(`${F} isWalkable invalid inputs -> false`, isWalkable(L, NaN, 0) === false && isWalkable(L, 0, Infinity) === false && isWalkable(L, '0', 0) === false && isWalkable('nope', 0, 0) === false);
  check(`${F} outside bounds not walkable`, !isWalkable(L, L.bounds.minX - 3, L.bounds.minZ - 3, PLAYER_RADIUS) && !isWalkable(L, L.bounds.maxX + 3, L.bounds.maxZ + 3, PLAYER_RADIUS));
  check(`${F} cor: radius monotonicity (0.5 walkable => 0.2 walkable)`, isWalkable(L, L.playerStart.x, L.playerStart.z, 0.2) === true);
  // isInsideFloor
  check(`${F} isInsideFloor playerStart`, isInsideFloor(L, L.playerStart.x, L.playerStart.z) === true);
  check(`${F} isInsideFloor invalid -> false`, isInsideFloor(L, NaN, 1) === false && isInsideFloor('nope', 0, 0) === false);

  // resolveCircleCollision
  check(`${F} resolve invalid ref -> null`, resolveCircleCollision('nope', 0, 0, 0.5) === null);
  const bad = resolveCircleCollision(L, NaN, 0, 0.5);
  check(`${F} resolve NaN -> fallback valid:false at playerStart`, bad && bad.valid === false && near(bad.x, L.playerStart.x, 1e-9) && near(bad.z, L.playerStart.z, 1e-9));
  // 자유 공간은 그대로
  const free = resolveCircleCollision(L, L.playerStart.x, L.playerStart.z, PLAYER_RADIUS);
  check(`${F} resolve free point unchanged & hit=false`, free && free.hit === false && near(free.x, L.playerStart.x, 1e-9) && near(free.z, L.playerStart.z, 1e-9) && free.inside === true);
  // 기둥 중심 → 밀려남
  for (const p of L.pillars) {
    const res = resolveCircleCollision(L, p.x, p.z, PLAYER_RADIUS);
    check(`${F} resolve from pillar ${p.id} center -> inside & clear`, res && res.hit === true && res.inside === true && dist(res.x, res.z, p.x, p.z) >= p.r + PLAYER_RADIUS - 1e-3 && isWalkable(L, res.x, res.z, PLAYER_RADIUS));
  }
  // 벽 바깥 0.25m / 안쪽 0.25m / 벽 위
  for (const w of L.colliders) {
    const mx = (w.x1 + w.x2) / 2, mz = (w.z1 + w.z2) / 2;
    const outRes = resolveCircleCollision(L, mx - w.nx * 0.25, mz - w.nz * 0.25, PLAYER_RADIUS);
    check(`${F} resolve wall ${w.id} from outside -> walkable`, outRes && outRes.hit === true && outRes.inside === true && isWalkable(L, outRes.x, outRes.z, PLAYER_RADIUS));
    const inRes = resolveCircleCollision(L, mx + w.nx * 0.25, mz + w.nz * 0.25, PLAYER_RADIUS);
    check(`${F} resolve wall ${w.id} from inside -> walkable`, inRes && inRes.hit === true && inRes.inside === true && isWalkable(L, inRes.x, inRes.z, PLAYER_RADIUS));
    const onRes = resolveCircleCollision(L, mx, mz, PLAYER_RADIUS);
    check(`${F} resolve wall ${w.id} on line -> pushed inward`, onRes && onRes.hit === true && onRes.inside === true && isWalkable(L, onRes.x, onRes.z, PLAYER_RADIUS));
  }
  // 경계·대각 표본(법선 오프셋 0.4m, 세그먼트 5등분)
  let sweepFail = 0, sweepTot = 0;
  for (const w of L.colliders) {
    for (let k = 1; k <= 4; k++) {
      const t = k / 5;
      const px = w.x1 + (w.x2 - w.x1) * t - w.nx * 0.4;
      const pz = w.z1 + (w.z2 - w.z1) * t - w.nz * 0.4;
      sweepTot += 1;
      const res = resolveCircleCollision(L, px, pz, PLAYER_RADIUS);
      if (!res || res.inside !== true || !isWalkable(L, res.x, res.z, PLAYER_RADIUS)) sweepFail += 1;
    }
  }
  check(`${F} wall sweep resolve (${sweepTot} pts) all inside`, sweepFail === 0);
  // 씨드 랜덤 전역 스윕 300점
  const rnd = lcg(20261223 + L.floor);
  let rndFail = 0;
  for (let i = 0; i < 300; i++) {
    const x = L.bounds.minX - 2 + rnd() * (L.bounds.width + 4);
    const z = L.bounds.minZ - 2 + rnd() * (L.bounds.depth + 4);
    const res = resolveCircleCollision(L, x, z, PLAYER_RADIUS);
    if (!res || res.inside !== true || !isWalkable(L, res.x, res.z, PLAYER_RADIUS)) rndFail += 1;
  }
  check(`${F} random sweep resolve 300 pts all inside`, rndFail === 0);
  // 결정론
  const r1 = resolveCircleCollision(L, L.bounds.minX - 1, L.bounds.minZ - 1, PLAYER_RADIUS);
  const r2 = resolveCircleCollision(L, L.bounds.minX - 1, L.bounds.minZ - 1, PLAYER_RADIUS);
  check(`${F} resolve deterministic`, r1.x === r2.x && r1.z === r2.z && r1.iterations === r2.iterations);
  // 큰 반경(동료 0.5) 벽 옆 해석
  const allyRes = resolveCircleCollision(L, L.bounds.minX - 0.2, L.playerStart.z, ALLY_RADIUS);
  check(`${F} resolve ally radius from outside -> inside`, allyRes && allyRes.inside === true);
  // 무효 입력 radius → 기본값 처리(예외 없음)
  check(`${F} resolve non-finite radius does not throw`, (() => { const r = resolveCircleCollision(L, L.playerStart.x, L.playerStart.z, NaN); return r && r.valid === true && r.inside === true; })());
}

/* ════════════════════════════════════════════════════════════════════════
   C. 3층 설계 의도 구조 확인
   ════════════════════════════════════════════════════════════════════════ */
{
  // ── 1층 catacomb: 안전방 → 꺾인 복도 → 갈래길 → 서쪽 납골당/동쪽 제단방 → 계단실
  const L1 = getFloorLayout(1);
  check('F1 rooms', ['entry_hall', 'crossroads', 'ossuary', 'altar_chamber', 'stairwell'].every((id) => L1.rooms.some((r) => r.id === id)));
  check('F1 entry hall kind entry', L1.rooms.find((r) => r.id === 'entry_hall').kind === 'entry');
  check('F1 stairwell kind exit', L1.rooms.find((r) => r.id === 'stairwell').kind === 'exit');
  const bend = L1.corridors.find((c) => c.id === 'c_bend');
  check('F1 bend corridor is dog-leg (>=3 segments, >=2 turns)', bend && bend.points.length === 4 && bend.points.length - 1 >= 3);
  check('F1 bend corridor is narrow (<= 3.2m)', bend.width <= 3.2);
  check('F1 bend corridor has arch frames', L1.arches.some((a) => a.corridorId === 'c_bend') && L1.arches.some((a) => a.mount === 'corridor'));
  check('F1 west ossuary pillars 4', L1.pillars.filter((p) => p.roomId === 'ossuary').length === 4);
  check('F1 east altar chamber pillars 4', L1.pillars.filter((p) => p.roomId === 'altar_chamber').length === 4);
  check('F1 crossroads connects 4 ways (arches >= 4 rooms ref)', L1.arches.filter((a) => a.rooms.includes('crossroads')).length >= 4);
  check('F1 exit at north (z < 0)', L1.exit.z < 0 && L1.exit.roomId === 'stairwell');

  // ── 2층 cloister: 입구 전실 → 중앙 안뜰(기둥실) + 좌우 우회 회랑 + 숨겨진 보물/정예 방 → 북쪽 심층 통로
  const L2 = getFloorLayout(2);
  check('F2 rooms', ['entry_vestibule', 'garth', 'reliquary_vault', 'descent_hall'].every((id) => L2.rooms.some((r) => r.id === id)));
  check('F2 garth vault kind treasure', L2.rooms.find((r) => r.id === 'reliquary_vault').kind === 'treasure');
  check('F2 ring corridors exist', ['south_ambulatory', 'cloister_west', 'cloister_east', 'north_ambulatory'].every((id) => L2.corridors.some((c) => c.id === id)));
  check('F2 garth pillars 4', L2.pillars.filter((p) => p.roomId === 'garth').length === 4);
  check('F2 garth has 4 gates', L2.arches.filter((a) => a.rooms.includes('garth')).length === 4);
  check('F2 hidden vault arch flagged hidden', L2.arches.some((a) => a.id === 'arch_vault' && a.hidden === true));
  check('F2 vault service corridor is the narrowest passage (2.8)', Math.min(...L2.corridors.map((c) => c.width)) === 2.8 && L2.corridors.find((c) => c.id === 'c_secret').width === 2.8);
  check('F2 deep passage north of ring', L2.corridors.find((c) => c.id === 'c_deep').points[0][1] > L2.corridors.find((c) => c.id === 'c_deep').points[1][1]);
  // 루프 검증: 남쪽 회랑 ↔ 북쪽 회랑이 서쪽·동쪽 두 갈래로 각각 연결(우회 두 길)
  const westOk = (() => { for (let z = 7.6; z >= -11.0; z -= 0.5) if (!isWalkable(L2, -11, z, PLAYER_RADIUS + ALLY_RADIUS)) return false; return true; })();
  const eastOk = (() => { for (let z = 7.6; z >= -11.0; z -= 0.5) if (!isWalkable(L2, 11, z, PLAYER_RADIUS + ALLY_RADIUS)) return false; return true; })();
  check('F2 west cloister full bypass lane walkable', westOk);
  check('F2 east cloister full bypass lane walkable', eastOk);
  check('F2 vault reachable only via east corridor side (vault east of east cloister)', L2.rooms.find((r) => r.id === 'reliquary_vault').x > L2.rooms.find((r) => r.id === 'garth').x2);

  // ── 3층 cathedral_boss: 입구 성소 전실 → 중앙 신랑(좌우 기둥열+대칭 곁복도) → 아치 관문 → 팔각 보스 아레나
  const L3 = getFloorLayout(3);
  check('F3 rooms', ['sanctum_vestibule', 'nave', 'boss_arena'].every((id) => L3.rooms.some((r) => r.id === id)));
  check('F3 boss arena room kind boss + polygon', (() => { const r = L3.rooms.find((x) => x.id === 'boss_arena'); return r.kind === 'boss' && r.shape === 'polygon' && r.polygon.length === 8; })());
  const nave = L3.rooms.find((r) => r.id === 'nave');
  check('F3 nave wide hall (>= 20m x 15m)', nave.w >= 20 && nave.d >= 15);
  const navePillars = L3.pillars.filter((p) => p.roomId === 'nave');
  check('F3 nave pillar rows 3 pairs', navePillars.length === 6 && navePillars.filter((p) => p.x < 0).length === 3 && navePillars.filter((p) => p.x > 0).length === 3);
  check('F3 nave pillar rows symmetric in x', (() => {
    const l = navePillars.filter((p) => p.x < 0).map((p) => [p.x, p.z]).sort((a, b) => a[1] - b[1]);
    const r = navePillars.filter((p) => p.x > 0).map((p) => [-p.x, p.z]).sort((a, b) => a[1] - b[1]);
    return l.length === 3 && l.every((p, i) => near(p[0], r[i][0], 1e-9) && near(p[1], r[i][1], 1e-9));
  })());
  check('F3 side aisles symmetric and walkable', isWalkable(L3, -11, -3.5, PLAYER_RADIUS + ALLY_RADIUS) && isWalkable(L3, 11, -3.5, PLAYER_RADIUS + ALLY_RADIUS));
  check('F3 central nave lane between pillar rows walkable', (() => { for (let z = 4.5; z >= -11.5; z -= 0.5) if (!isWalkable(L3, 0, z, PLAYER_RADIUS + ALLY_RADIUS)) return false; return true; })());
  check('F3 arch gate corridor >= 6m wide', L3.corridors.find((c) => c.id === 'c_gate').width >= 6);
  check('F3 rood screen arch >= 6m', (() => { const a = L3.arches.find((x) => x.id === 'arch_rood_screen'); return a && measureArchClearance(L3, a).gap >= 6; })());
  check('F3 nave south arch exists', L3.arches.some((a) => a.id === 'arch_nave_south'));
}

/* ════════════════════════════════════════════════════════════════════════
   D. 요약 · 기타 계약
   ════════════════════════════════════════════════════════════════════════ */
{
  const stats = describeLayoutStats();
  check('describeLayoutStats length 3', stats.length === 3);
  check('stats floors 1..3', stats.map((s) => s.floor).join(',') === '1,2,3');
  check('stats ids match', stats.map((s) => s.id).join(',') === FLOOR_IDS.join(','));
  check('stats spawn counts', stats.map((s) => s.spawns).join(',') === FLOOR_LAYOUTS.map((L) => L.totalSpawns).join(','));
  check('floor 3 has bossArena stats', stats[2].bossArena && stats[2].bossArena.inradius > 10);
  check('floors 1-2 no bossArena stats', stats[0].bossArena === null && stats[1].bossArena === null);
  check('ENEMY_RADIUS covers all 5 types', ENEMY_TYPES.length === 5 && ENEMY_TYPES.every((t) => ENEMY_RADIUS[t] > 0));
  check('BOSS_TYPE azgorath', BOSS_TYPE === 'azgorath');
  check('entrySafeZone query invalid -> false', isInEntrySafeZone('nope', 0, 0) === false && isInEntrySafeZone(1, NaN, 0) === false);
  check('pointInRoom invalid -> false', pointInRoom(1, 'nope', 0, 0) === false && pointInRoom('nope', 'entry_hall', 0, 15) === false);
  check('getSpawnPoints invalid -> []', getSpawnPoints('nope').length === 0);
  check('getMinimap invalid -> null', getMinimap('nope') === null);
  check('minimapCoordValues null -> []', minimapCoordValues(null).length === 0);
  check('validateLayout invalid -> ok:false', validateLayout('nope').ok === false);
  check('measureArchClearance unknown arch -> null', measureArchClearance(1, 'nope') === null && measureArchClearance('nope', 'x') === null);
  // 스폰 총합·티어 합계 정합
  for (const L of FLOOR_LAYOUTS) {
    const tierSum = Object.values(L.stats.spawnByTier).reduce((a, b) => a + b, 0);
    check(`F${L.floor} stats tier sum == totalSpawns`, tierSum === L.totalSpawns);
    const typeSum = Object.values(L.stats.spawnByType).reduce((a, b) => a + b, 0);
    check(`F${L.floor} stats type sum == totalSpawns`, typeSum === L.totalSpawns);
    check(`F${L.floor} walkableArea > 300 m2`, L.stats.walkableArea > 300);
  }
}

/* ════════════════════════════════════════════════════════════════════════
   E. 쿼터뷰 시야 컷어웨이 — "벽이있어도 앞에 시야를 안가리게" · "벽뒤에 몹이랑 싸우는데 안보여"
   ════════════════════════════════════════════════════════════════════════ */
{
  const L1 = getFloorLayout(1);
  check('cutaway const low_south 0.22 / 0.35 fade', CUTAWAY_GUIDE.low_south.opacity === 0.22 && CUTAWAY_GUIDE.low_south.heightScale === 0.35 && CUTAWAY_GUIDE.low_south.fade === true);
  check('cutaway const tall_back opaque 1.0 / 1.0', CUTAWAY_GUIDE.tall_back.opacity === 1 && CUTAWAY_GUIDE.tall_back.heightScale === 1 && CUTAWAY_GUIDE.tall_back.fade === false);
  check('cutaway const side 0.45 / 0.6', CUTAWAY_GUIDE.side.opacity === 0.45 && CUTAWAY_GUIDE.side.heightScale === 0.6);
  check('occlusion cutaway tall_back override 0.35 / 0.5', OCCLUSION_CUTAWAY_GUIDE.tall_back.opacity === 0.35 && OCCLUSION_CUTAWAY_GUIDE.tall_back.heightScale === 0.5);
  check('occlusion cutaway low_south === standing guide', OCCLUSION_CUTAWAY_GUIDE.low_south === CUTAWAY_GUIDE.low_south && OCCLUSION_CUTAWAY_GUIDE.pillar === PILLAR_CUTAWAY_GUIDE);
  check('pillar cutaway guide 0.25 / 0.4', PILLAR_CUTAWAY_GUIDE.opacity === 0.25 && PILLAR_CUTAWAY_GUIDE.heightScale === 0.4);
  check('silhouette guide xray/outline', SILHOUETTE_GUIDE.xray === true && SILHOUETTE_GUIDE.depthTest === false && SILHOUETTE_GUIDE.outline === true && SILHOUETTE_GUIDE.outlineWidth > 0 && SILHOUETTE_GUIDE.outlineColor === 0xff7a3c);
  check('occlusion ray radius default 0.35', OCCLUSION_RAY_RADIUS === 0.35);

  // 무효 입력
  check('getOccludingWalls invalid floor -> null', getOccludingWalls({ x: 0, z: 0 }, { x: 0, z: 0 }, 'nope') === null);
  check('getOccludingWalls NaN/null -> null', getOccludingWalls({ x: NaN, z: 0 }, { x: 0, z: 0 }, L1) === null && getOccludingWalls({ x: 0, z: 0 }, null, L1) === null);
  check('getOccludedActors invalid -> null', getOccludedActors({ x: 0, z: 0 }, { x: 0, z: 0 }, [], 'nope') === null && getOccludedActors({ x: NaN, z: 0 }, { x: 0, z: 0 }, [], L1) === null);

  // 기준 벽: 입구 안전방 남쪽 벽(z=21, 안쪽 법선 북 = low_south) vs 북쪽 벽(z=13, 안쪽 법선 남 = tall_back)
  const southWall = L1.colliders.find((w) => Math.abs(w.z1 - 21) < 1e-9 && Math.abs(w.z2 - 21) < 1e-9 && w.x1 <= 0 && w.x2 >= 0);
  const northWall = L1.colliders.find((w) => Math.abs(w.z1 - 13) < 1e-9 && Math.abs(w.z2 - 13) < 1e-9 && w.x1 <= 3 && w.x2 >= 3);
  check('F1 entry hall south wall exists', !!southWall);
  check('F1 entry hall north wall (solid part) exists', !!northWall);
  check('F1 south wall facing north / low_south 0.22·0.35', southWall.facing === 'north' && southWall.nz === -1 && southWall.cutawayRole === 'low_south' && southWall.cutaway.opacity === 0.22 && southWall.cutaway.heightScale === 0.35);
  check('F1 north wall facing south / tall_back 1.0·1.0', northWall.facing === 'south' && northWall.nz === 1 && northWall.cutawayRole === 'tall_back' && northWall.cutaway.opacity === 1 && northWall.cutaway.heightScale === 1);

  // ① 남쪽 벽 뒤에 선 플레이어 → 그 남쪽 벽이 occluding 으로 정확히 검출
  const camSouth = { x: 0, y: 6, z: 26 };
  const playerBehindSouth = { x: 0, y: 1, z: 19.6 };
  const occ1 = getOccludingWalls(camSouth, playerBehindSouth, L1);
  check('S1 occluding true', occ1 && occ1.occluding === true && occ1.count >= 1);
  check('S1 south wall detected as occluding', occ1.wallIds.includes(southWall.id));
  check('S1 occluder flagged occluding + low_south + 0.22/0.35', (() => { const o = occ1.occluders.find((x) => x.id === southWall.id); return o && o.occluding === true && o.kind === 'wall' && o.cutawayRole === 'low_south' && o.opacity === 0.22 && o.heightScale === 0.35 && o.guide === CUTAWAY_GUIDE.low_south && o.t > 0 && o.t < 1; })());
  check('S1 cutaway map carries south wall guide', occ1.cutaway[southWall.id] && occ1.cutaway[southWall.id].opacity === 0.22 && occ1.cutaway[southWall.id].heightScale === 0.35);
  check('S1 no tall_back wall in occluders', occ1.occluders.every((o) => o.cutawayRole !== 'tall_back'));
  check('S1 2D/3D/array camera inputs identical', JSON.stringify(getOccludingWalls({ x: 0, z: 26 }, { x: 0, z: 19.6 }, L1).wallIds) === JSON.stringify(occ1.wallIds) && JSON.stringify(getOccludingWalls([0, 26], [0, 19.6], L1).wallIds) === JSON.stringify(occ1.wallIds));
  check('S1 rayRadius 0 still detects crossing', getOccludingWalls(camSouth, playerBehindSouth, L1, { rayRadius: 0 }).wallIds.includes(southWall.id));

  // ② 북쪽 벽 근처에 선 플레이어 → 북쪽 벽은 미검출(카메라 남쪽, 시선은 남쪽 벽만 지난다)
  const occ2 = getOccludingWalls({ x: 3, y: 6, z: 26 }, { x: 3, y: 1, z: 14.4 }, L1);
  check('S2 player in front of north wall: north wall NOT detected', !occ2.wallIds.includes(northWall.id) && !occ2.occluders.some((o) => o.cutawayRole === 'tall_back'));
  check('S2 south wall still detected', occ2.wallIds.includes(southWall.id));

  // ③ 아치/문 개구부로 보는 시선 → 미검출 (기본 캡슐 0.35 < 개구부 반폭 1.5)
  const occ3 = getOccludingWalls({ x: 0, z: 11.0 }, { x: 0, z: 14.5 }, L1);
  check('S3 sight through arch opening -> no occluders', occ3.count === 0 && occ3.occluding === false);
  const occ3big = getOccludingWalls({ x: 0, z: 11.0 }, { x: 0, z: 14.5 }, L1, { rayRadius: 1.6 });
  check('S3 oversized rayRadius catches doorway walls (param works)', occ3big.count >= 1 && occ3big.wallIds.includes(northWall.id));

  // ④ 카메라가 방 안(플레이어와 남쪽 벽 사이) → 미검출
  const occ4 = getOccludingWalls({ x: 0, z: 19.9 }, { x: 0, z: 19.0 }, L1);
  check('S4 camera inside room -> no occluders', occ4.count === 0 && occ4.occluding === false);

  // ⑤ 기둥 가림 — 납골당 기둥(-3.5, 5.5) 뒤 플레이어
  const pOss = L1.pillars.find((p) => p.x === -3.5 && p.z === 5.5);
  const occ5 = getOccludingWalls({ x: -3.5, y: 6, z: 12 }, { x: -3.5, y: 1, z: 3.2 }, L1);
  check('S5 pillar occluder detected', !!pOss && occ5.pillarIds.includes(pOss.id));
  check('S5 pillar occluder guide 0.25 / 0.4 + cutawayRole pillar', (() => { const o = occ5.occluders.find((x) => x.kind === 'pillar' && x.id === pOss.id); return o && o.occluding === true && o.opacity === 0.25 && o.heightScale === 0.4 && o.guide === PILLAR_CUTAWAY_GUIDE && o.cutawayRole === 'pillar'; })());
  check('S5 opts.pillars:false excludes pillar', !getOccludingWalls({ x: -3.5, z: 12 }, { x: -3.5, z: 3.2 }, L1, { pillars: false }).pillarIds.includes(pOss.id));
  check('S5 opts.walls:false excludes walls', getOccludingWalls({ x: -3.5, z: 12 }, { x: -3.5, z: 3.2 }, L1, { walls: false }).wallIds.length === 0);
  check('S5 occluders sorted by t from camera', occ5.occluders.every((o, i, arr) => i === 0 || arr[i - 1].t <= o.t));

  // ⑥ 활성 몹까지 시선 검사 — getOccludingWalls(…, { actors })
  const camIn = { x: 0, y: 6, z: 19.9 };        // 입구 안전방 안, 남쪽에서 북쪽을 봄
  const playerAtArch = { x: 0, y: 1, z: 14.6 }; // 플레이어는 보임(시선 가림 없음)
  const mobs = [
    { id: 'm_cross', type: 'skeleton_warrior', x: 10.0, z: 4.4, hp: 50 },     // 갈래길 몹 — 벽 뒤(가려짐)
    { id: 'm_door', type: 'skeleton_archer', x: 0, z: 10.6, hp: 30 },          // 아치 개구부 너머 복도 몹 — 보임
    { id: 'm_dead', type: 'skeleton_warrior', x: 10.0, z: 4.4, alive: false }, // 죽음 — 제외
    { id: 'm_off', type: 'skeleton_warrior', x: 10.0, z: 4.4, active: false }, // 비활성 — 제외
    { id: 'm_zero', type: 'skeleton_warrior', x: 10.0, z: 4.4, hp: 0 },       // hp 0 — 제외
  ];
  const occ6 = getOccludingWalls(camIn, playerAtArch, L1, { actors: mobs });
  check('S6 player sight clear (playerBlockedBy empty)', occ6.playerBlockedBy.length === 0);
  check('S6 actor-blocked walls returned with blocks=[m_cross]', occ6.occluders.length >= 1 && occ6.occluders.some((o) => o.blocks.includes('m_cross')));
  check('S6 dead/inactive actors excluded from blocks', occ6.occluders.every((o) => !o.blocks.includes('m_dead') && !o.blocks.includes('m_off') && !o.blocks.includes('m_zero')));
  check('S6 occluding true because monster is hidden', occ6.occluding === true);

  // ⑦ getOccludedActors — 벽 뒤 몹 = 실루엣(X-ray) 대상 + 가림 벽 = 컷어웨이 대상
  const oa = getOccludedActors(camIn, playerAtArch, mobs, L1);
  check('S7 player visible', oa.playerOccluded === false && oa.player.occluded === false && oa.player.silhouette === false);
  check('S7 hidden monster detected & silhouette target', oa.occludedActors.includes('m_cross') && oa.actors.find((a) => a.id === 'm_cross').silhouette === true);
  check('S7 monster behind arch opening visible (m_door not occluded)', !oa.occludedActors.includes('m_door') && oa.actors.find((a) => a.id === 'm_door').occluded === false);
  check('S7 dead/inactive monsters filtered out', oa.actors.length === 2 && !oa.actors.some((a) => ['m_dead', 'm_off', 'm_zero'].includes(a.id)));
  check('S7 activeOnly:false includes all 5 monsters', (() => { const r = getOccludedActors(camIn, playerAtArch, mobs, L1, { activeOnly: false }); return r.actors.length === 5; })());
  check('S7 silhouettes list has X-ray style for hidden monster', (() => { const s = oa.silhouettes.find((x) => x.id === 'm_cross'); return s && s.style === SILHOUETTE_GUIDE && s.kind === 'monster' && s.type === 'skeleton_warrior' && s.x === 10 && s.z === 4.4; })());
  check('S7 silhouetteStyle attached to occluded actor report', (() => { const a = oa.actors.find((x) => x.id === 'm_cross'); return a.silhouetteStyle === SILHOUETTE_GUIDE && a.occluderIds.length >= 1 && a.occluders.length === a.occluderIds.length; })());
  check('S7 cutawayWalls blocks hidden monster (not player)', oa.cutawayWalls.length >= 1 && oa.occluders.every((o) => o.blocks.includes('m_cross') && !o.blocks.includes('player')));
  check('S7 cutaway guide map for wall blocking monster', (() => { const o0 = oa.occluders[0]; const id = o0.id; return oa.cutaway[id] && oa.cutaway[id].opacity === o0.opacity && oa.cutaway[id].heightScale === o0.heightScale; })());
  check('S7 occluding flag true', oa.occluding === true && oa.count === oa.occluders.length);
  check('S7 tall_back override guide when backdrop wall actually occludes', (() => { const w = oa.occluders.find((o) => o.kind === 'wall' && o.cutawayRole === 'tall_back'); return !w || (w.opacity === 0.35 && w.heightScale === 0.5 && w.guide === OCCLUSION_CUTAWAY_GUIDE.tall_back); })());

  // ⑧ 전장 시나리오: 안전방에서 남쪽 카메라로 북쪽 전장을 볼 때 — 활성 몹(1층 스폰 18마리) 전부의 시선을 합산
  const allMobs = L1.spawnPoints.map((p) => ({ id: p.id, type: p.type, x: p.x, z: p.z, hp: 10 }));
  const oaAll = getOccludedActors({ x: 0, y: 6, z: 26 }, { x: 0, y: 1, z: 19.6 }, allMobs, L1);
  check('S8 player occluded by south wall', oaAll.playerOccluded === true && oaAll.player.occluderIds.includes(southWall.id));
  check('S8 hidden monsters counted (>=15) with silhouettes', oaAll.occludedActors.length >= 15 && oaAll.silhouettes.length === oaAll.occludedActors.length);
  check('S8 cutaway walls include south wall + >=5 walls', oaAll.cutawayWalls.includes(southWall.id) && oaAll.cutawayWalls.length >= 5);
  check('S8 cutaway pillars included', oaAll.cutawayPillars.length >= 1);
  check('S8 occluders blocks list carries actor ids', oaAll.occluders.some((o) => o.blocks.length >= 1));
  check('S8 cutaway map entries for every occluder', oaAll.occluders.every((o) => oaAll.cutaway[o.id] && oaAll.cutaway[o.id].opacity === o.opacity));

  // ⑨ 2·3층에서도 동작 — 안뜰/회랑 가림, 열린 보스 아레나(기둥 0) 시선 맑음
  const L2 = getFloorLayout(2);
  const oa2 = getOccludedActors({ x: 0, y: 6, z: 12.0 }, { x: 0, y: 1, z: 5.0 }, [{ id: 'west_mob', type: 'skeleton_warrior', x: -11, z: -1.4, hp: 20 }], L2);
  check('F2 west cloister monster hidden -> cutaway + silhouette', oa2.occludedActors.includes('west_mob') && oa2.cutawayWalls.length >= 1 && oa2.silhouettes.some((s) => s.id === 'west_mob' && s.style === SILHOUETTE_GUIDE));
  const L3 = getFloorLayout(3);
  const vestSouth = L3.colliders.find((w) => w.nz === -1 && Math.abs(w.z1 - 15) < 0.01 && w.x1 <= 0 && w.x2 >= 0);
  check('F3 vestibule south wall exists low_south', !!vestSouth && vestSouth.cutawayRole === 'low_south');
  const o3 = getOccludingWalls({ x: 0, y: 6, z: 19 }, { x: 0, y: 1, z: 13.5 }, L3);
  check('F3 player inside vestibule -> south wall occluding', !!vestSouth && o3.wallIds.includes(vestSouth.id));
  const o3b = getOccludingWalls({ x: 0, y: 6, z: -21.0 }, { x: 0, y: 1, z: -24.0 }, L3);
  check('F3 open arena interior sight clear (no pillars, no occluders)', o3b.count === 0 && o3b.pillarIds.length === 0);
}

console.log(`\n── v90 멀티룸 던전 구조 QA: ${pass} pass, ${fail} fail ──`);
if (fail > 0) {
  for (const f of failures) console.log('FAIL: ' + f);
  process.exit(1);
} else {
  console.log('ALL PASS');
}
