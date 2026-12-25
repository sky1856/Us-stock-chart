// dungeon_layout_v90.js — 《다크 솔트》 v9.0 「멀티룸 던전 구조(3층)」 독립 순수 설계 모듈
// ════════════════════════════════════════════════════════════════════════════
// 통네모 방 하나 대신 **층별 복합 멀티룸 던전**을 단일 기준 데이터(single source of truth)로 설계한다.
// 벽(colliders) · 바닥(walkable union) · 충돌(isWalkable / resolveCircleCollision) · 스폰(spawnZones) ·
// 아치/문틀(arches) · 기둥(pillars) · 미니맵(minimap) 이 **전부 같은 좌표계(XZ 미터, +z = 남쪽)** 와
// 같은 기하 원본(rooms + corridors + arena polygon)에서 파생된다.
//
//  ■ 3층 구성
//    1층 catacomb      「카타콤 미궁」      입구 안전방 → 꺾인 좁은 복도(문틀/아치) → 갈래길 회랑 →
//                                          서쪽 납골당 / 동쪽 제단방(기둥 엄폐) → 북쪽 계단실(출구/정예)
//    2층 cloister      「순환 회랑」        입구 전실 → 중앙 안뜰(기둥실) + 좌·우 우회 회랑(몰이·카이트 루프) +
//                                          숨겨진 성물 보관소(보물/정예) → 북쪽 심층 통로 → 출구 전실
//    3층 cathedral_boss「잿불 대성당」      입구 성소 전실 → 넓은 중앙 신랑(좌우 기둥열 + 대칭 곁복도) →
//                                          아치 관문 → 팔각 보스 제단 아레나(아즈고라스 전신 시야·회피 동선)
//
//  ■ API (모두 순수 함수 · DOM/전역 난수 없음 · Object.freeze)
//    · FLOOR_IDS / getFloorLayout(1|2|3|id) → 컴파일된 층 레이아웃(캐시 동일 객체)
//    · isWalkable(floor, x, z, radius = PLAYER_RADIUS) → boolean
//    · resolveCircleCollision(floor, x, z, radius = PLAYER_RADIUS) → { x, z, hit, iterations, inside, valid }
//    · checkConnectivity(floor, opts) → BFS(입구 → 전 구역) 결과
//    · validateLayout(layout) / validateAllLayouts() → { ok, errors }
//    · toMinimap(floor, x, z) / fromMinimap(floor, u, v) / getMinimap(floor)
//    · pointInRoom(floor, roomId, x, z) · isInEntrySafeZone(floor, x, z, pad) · getSpawnPoints(floor)
//    · measureArchClearance(layout, arch) → 문 개구부 실측 폭
//    · describeLayoutStats() → 3층 요약 수치
//    · getOccludingWalls(camPos, playerPos, floor, opts?) — 쿼터뷰 카메라→플레이어(+ opts.actors 활성 몹) 시선을
//      가리는 벽/기둥을 occluding:true 로 검출 + 권장 컷어웨이(opacity/heightScale) 반환
//    · getOccludedActors(camPos, playerPos, actors, floor, opts?) — 플레이어 + 활성 몹별 가림 판정 →
//      occluded·silhouette(X-ray 외곽선) 대상 + 가림 벽/기둥(cutawayWalls/cutawayPillars) 집계
//    · 벽 세그먼트 메타: facing(8방위) · facingAngleDeg · cutawayRole('low_south'|'side'|'tall_back') · cutaway
//    · CUTAWAY_GUIDE / OCCLUSION_CUTAWAY_GUIDE / PILLAR_CUTAWAY_GUIDE / SILHOUETTE_GUIDE
//
//  ■ 파생 방식
//    ① rooms(직사각형) + corridors(축 정렬 폴리라인 × 폭) → rect 합집합 → 좌표 압축 격자 경계 추출 →
//       벽 세그먼트(colliders, 안쪽 법선 nx,nz 포함). 문 개구부는 복도가 방 벽을 뚫은 실제 빈 구간으로 자동 생성.
//    ② 보스 아레나(정8각형)는 대각 변을 정확히 보존하기 위해 폴리곤 원본에서 직접 경계를 뽑고,
//       방/복도 rect 와 겹치는 구간(아치 관문 개구부)은 교차 파라미터로 잘라낸다(스터디 없음).
//    ③ 스폰·미니맵·아치 폭·연결성·기둥 간격은 모두 위 기하에서 파생·검증된다.
//
//  · 본편(index.html / dungeon3d.js / dungeon_ui.js) 무수정 독립 모듈 — 배선은 ?v=89/?v=90 통합 단계에서.
//  · 검증: qa/test_dungeon_layout_v90.js · 평면도: downloads/dungeon-layout-v90-blueprints.png
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'dungeon_layout_v90';
export const MODULE_VERSION = '90.0.0';

/* ════════════════════════════════════════════════════════════════════════
   0. 공통 계약 상수
   ════════════════════════════════════════════════════════════════════════ */
export const PLAYER_RADIUS = 0.5;          // m — 주인공 몸 반경(physics3d 기본 0.45~0.5 대역)
export const ALLY_RADIUS = 0.5;            // m — 동료 몸 반경(dungeon3d 아군 충돌 원형 0.5)
export const MIN_PASSAGE_WIDTH = 2.4;      // m — 플레이어+동료 통과 최소 폭(0.5*4 + 여유 0.4)
export const MIN_ARCH_WIDTH = 2.8;         // m — 아치/문틀 개구부 최소 폭
export const SPAWN_SAFE_MARGIN = 1.0;      // m — 입구 안전 구역 경계에서 스폰 포인트까지 최소 여유
export const SPAWN_PILLAR_CLEARANCE = 0.4; // m — 스폰 몸체와 기둥 표면 사이 최소 여유
export const SPAWN_ARCH_CLEARANCE = 1.0;   // m — 스폰 포인트와 아치 중심 사이 최소 거리(문길 막힘 방지)
export const MIN_PILLAR_GAP = MIN_PASSAGE_WIDTH; // m — 기둥-기둥 사이 통과 폭
export const MIN_PILLAR_WALL_CLEARANCE = 1.0;    // m — 기둥 표면과 벽 사이 최소 여유
export const MINIMAP_MARGIN = 0.02;        // 미니맵 정규화 [0,1] 가장자리 여백
export const WALL_PROBE = 0.3;             // 벽 법선 검증 프로브 거리
const EPS = 1e-6;
const TAU = Math.PI * 2;

// 적 타입별 몸 반경 — src/dungeon/rules.js ENEMIES[type].radius 와 동일 값(독립 모듈이라 사본 유지).
export const ENEMY_RADIUS = Object.freeze({
  skeleton_warrior: 0.55,
  skeleton_archer: 0.5,
  skeleton_champion: 0.8,
  corrupted_demon: 0.65,
  azgorath: 1.9,
});
export const ENEMY_TYPES = Object.freeze(Object.keys(ENEMY_RADIUS));
export const BOSS_TYPE = 'azgorath';

// 스폰 구역 등급 — safe(안전 0마리) · threshold(초입 소규모) · mid(중반 분대) · deep(심층 정예) · boss(보스방)
export const SPAWN_TIERS = Object.freeze(['safe', 'threshold', 'mid', 'deep', 'boss']);
export const TIER_QUOTA = Object.freeze({
  safe: Object.freeze({ min: 0, max: 0 }),
  threshold: Object.freeze({ min: 1, max: 4 }),
  mid: Object.freeze({ min: 3, max: 6 }),
  deep: Object.freeze({ min: 1, max: 5 }),
  boss: Object.freeze({ min: 2, max: 12 }),
});

// 보스 아레나 최소 기준(3층) — 원형/팔각 회피 동선·벽 끼임 방지 여유.
export const BOSS_ARENA_RULES = Object.freeze({
  sides: 8,
  minInradius: 10.0,        // 내접원 반경 ≥ 10 m
  minBossWallMargin: 6.0,   // 내접원 반경 - 보스 반경 ≥ 6 m (벽 끼임 여유)
  dodgeRingRadius: 8.0,     // 아레나 중심 반경 8 m 원 전체가 주인공 보행 가능(회피 동선)
  dodgeRingSamples: 72,
  maxPillarsInside: 0,      // 아레나 내부 기둥 0(전신 시야)
  bossSpawnMinWallGap: 2.0, // 보스 스폰 위치에서 벽까지 최소 여유(보스 반경 외 추가)
  gateMinWidth: 6.0,        // 아치 관문 개구부 최소 폭
});

export const FLOOR_IDS = Object.freeze(['catacomb', 'cloister', 'cathedral_boss']);

/* ── 쿼터뷰 시야 컷어웨이(박지훈 님 추가 지시: "벽이있어도 앞에 시야를 안가리게", "벽뒤에 몹이랑 싸우는데 안보여") ──
   기본 쿼터뷰 카메라는 남쪽(+z) 위에서 북쪽(-z)을 내려본다.
   · 벽 세그먼트 메타: facing(벽면이 향하는 8방위 = 보행 가능한 안쪽 법선 방향) ·
     facingAngleDeg · cutawayRole(전경/배경 컷어웨이 역할).
   · cutawayRole:
       'low_south' — 안쪽 법선이 북(-z) 성분: 방의 남쪽 경계 = 화면 전경 벽. 카메라→플레이어/몹 시야를 가릴 수
                     있으므로 낮은 높이 + 반투명으로 컷어웨이(권장 opacity 0.22 · heightScale 0.35).
       'side'      — 동/서 측벽(법선 ±x): 가려질 때만 부분 컷어웨이(0.45 · 0.6).
       'tall_back' — 안쪽 법선이 남(+z) 성분: 방의 북쪽 경계 = 화면 배경 벽. 기본 카메라(남쪽)에서는 시선이 닿지 않아
                     높게 유지(1.0 · 1.0). 비정상 각도(방 안쪽에서 북을 보는 카메라 등)에서 실제로 시선을 가릴 때만
                     OCCLUSION_CUTAWAY_GUIDE.tall_back(0.35 · 0.5) 적용.
       'pillar'    — 기둥(원형) — 가려질 때 낮춤/반투명(0.25 · 0.4).
   · getOccludingWalls(camPos, playerPos, floorRef, opts) : 카메라→플레이어(+ opts.actors 활성 몹) 선분(XZ 투영)과
     교차하는 벽/기둥을 occluding:true 로 돌려주며, 각 항목에 권장 opacity/heightScale 가이드를 싣는다.
   · getOccludedActors(camPos, playerPos, actors, floorRef, opts) : 플레이어 + 활성 몹마다 가림 여부를 판정해
     가려진 몹을 실루엣(X-ray outline) 대상으로, 그 시선을 가리는 벽/기둥을 cutaway 대상으로 집계한다. */
export const CUTAWAY_ROLES = Object.freeze(['low_south', 'side', 'tall_back']);
export const CUTAWAY_GUIDE = Object.freeze({
  low_south: Object.freeze({ opacity: 0.22, heightScale: 0.35, fade: true }),
  side: Object.freeze({ opacity: 0.45, heightScale: 0.6, fade: true }),
  tall_back: Object.freeze({ opacity: 1.0, heightScale: 1.0, fade: false }),
});
export const PILLAR_CUTAWAY_GUIDE = Object.freeze({ opacity: 0.25, heightScale: 0.4, fade: true });
// 실제로 시선을 가릴 때 적용하는 권장값(기본 카메라에서 low_south/side 는 상시 가이드와 동일, tall_back 은 예외 각도 한정)
export const OCCLUSION_CUTAWAY_GUIDE = Object.freeze({
  low_south: CUTAWAY_GUIDE.low_south,
  side: CUTAWAY_GUIDE.side,
  tall_back: Object.freeze({ opacity: 0.35, heightScale: 0.5, fade: true }),
  pillar: PILLAR_CUTAWAY_GUIDE,
});
// 가려진 몹 실루엣(X-ray outline) 권장 스타일 — depthTest:false 로 벽 뒤에서도 외곽선만 보이게
export const SILHOUETTE_GUIDE = Object.freeze({
  xray: true, depthTest: false, depthWrite: false, outline: true,
  outlineColor: 0xff7a3c, outlineWidth: 2.2, fillOpacity: 0.5, renderOrder: 40,
});
export const OCCLUSION_RAY_RADIUS = 0.35; // m — 카메라→대상 선분 캡슐 반경(몸 폭 여유, 플레이어-벽 최소 간격 0.5 미만)
const FACING_SECTORS = Object.freeze(['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast']);
export const FACING_DIRS = FACING_SECTORS;
function facingOfNormal(nx, nz) {
  let deg = (Math.atan2(nz, nx) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  return { facing: FACING_SECTORS[Math.round(deg / 45) % 8], facingAngleDeg: round4(deg) };
}
function cutawayRoleOfNormal(nz) {
  if (nz <= -0.5) return 'low_south';
  if (nz >= 0.5) return 'tall_back';
  return 'side';
}
function isActiveActor(a, activeOnly) {
  if (!a || typeof a !== 'object') return false;
  if (activeOnly === false) return true;
  if (a.active === false || a.alive === false || a.dead === true) return false;
  if (typeof a.hp === 'number' && Number.isFinite(a.hp) && a.hp <= 0) return false;
  return true;
}

/* ════════════════════════════════════════════════════════════════════════
   1. 단일 기준 원본 데이터 — 3층 (좌표: XZ 미터, +x = 동, +z = 남 / 북 = -z)
   ════════════════════════════════════════════════════════════════════════ */
const FLOOR_SOURCES = Object.freeze([
  /* ───────────────────────── 1층 · 카타콤 미궁 ───────────────────────── */
  Object.freeze({
    floor: 1, id: 'catacomb', name: '카타콤 미궁', en: 'CATACOMB LABYRINTH', sub: '잊힌 성자의 갈래 묘역', theme: 'catacomb',
    playerStart: Object.freeze({ x: 0, z: 18.5 }),
    entrySafeZone: Object.freeze({ roomId: 'entry_hall' }),
    rooms: Object.freeze([
      Object.freeze({ id: 'entry_hall', name: '입구 안전방', kind: 'entry', x: 0, z: 17, w: 10, d: 8 }),      // x[-5,5] z[13,21]
      Object.freeze({ id: 'crossroads', name: '갈래길 회랑', kind: 'hub', x: 8, z: 3, w: 8, d: 6 }),            // x[4,12] z[0,6]
      Object.freeze({ id: 'ossuary', name: '서쪽 납골당', kind: 'room', x: -6, z: 3, w: 12, d: 9 }),           // x[-12,0] z[-1.5,7.5]
      Object.freeze({ id: 'altar_chamber', name: '동쪽 제단방', kind: 'room', x: 20, z: 3, w: 10, d: 10 }),    // x[15,25] z[-2,8]
      Object.freeze({ id: 'stairwell', name: '계단실', kind: 'exit', x: 8, z: -7, w: 10, d: 8 }),              // x[3,13] z[-11,-3]
    ]),
    corridors: Object.freeze([
      // 꺾인 좁은 복도: 남(입구) → 북 → 동 → 북(갈래길)
      Object.freeze({ id: 'c_bend', name: '꺾인 복도', width: 3.0, points: Object.freeze([[0, 13], [0, 8.5], [8, 8.5], [8, 6]]) }),
      Object.freeze({ id: 'c_west', name: '납골당 통로', width: 3.0, points: Object.freeze([[4, 3], [0, 3]]) }),
      Object.freeze({ id: 'c_east', name: '제단방 통로', width: 3.0, points: Object.freeze([[12, 3], [15, 3]]) }),
      Object.freeze({ id: 'c_north', name: '계단실 통로', width: 3.0, points: Object.freeze([[8, 0], [8, -3]]) }),
    ]),
    arches: Object.freeze([
      Object.freeze({ id: 'arch_entry_north', x: 0, z: 13, width: 3.6, orientation: 'x', mount: 'wall', corridorId: 'c_bend', rooms: Object.freeze(['entry_hall']), label: '안전방 북문' }),
      Object.freeze({ id: 'arch_bend_frame', x: 4, z: 8.5, width: 3.6, orientation: 'z', mount: 'corridor', corridorId: 'c_bend', rooms: Object.freeze([]), label: '꺾인 복도 문틀' }),
      Object.freeze({ id: 'arch_bend_crossroads', x: 8, z: 6, width: 3.6, orientation: 'x', mount: 'wall', corridorId: 'c_bend', rooms: Object.freeze(['crossroads']), label: '갈래길 남문' }),
      Object.freeze({ id: 'arch_crossroads_west', x: 4, z: 3, width: 3.6, orientation: 'z', mount: 'wall', corridorId: 'c_west', rooms: Object.freeze(['crossroads']), label: '서쪽 납골당 입구' }),
      Object.freeze({ id: 'arch_ossuary', x: 0, z: 3, width: 3.6, orientation: 'z', mount: 'wall', corridorId: 'c_west', rooms: Object.freeze(['ossuary']), label: '납골당 아치' }),
      Object.freeze({ id: 'arch_crossroads_east', x: 12, z: 3, width: 3.6, orientation: 'z', mount: 'wall', corridorId: 'c_east', rooms: Object.freeze(['crossroads']), label: '동쪽 제단방 입구' }),
      Object.freeze({ id: 'arch_altar', x: 15, z: 3, width: 3.6, orientation: 'z', mount: 'wall', corridorId: 'c_east', rooms: Object.freeze(['altar_chamber']), label: '제단방 아치' }),
      Object.freeze({ id: 'arch_crossroads_north', x: 8, z: 0, width: 3.6, orientation: 'x', mount: 'wall', corridorId: 'c_north', rooms: Object.freeze(['crossroads']), label: '계단실 방향 북문' }),
      Object.freeze({ id: 'arch_stairwell', x: 8, z: -3, width: 3.6, orientation: 'x', mount: 'wall', corridorId: 'c_north', rooms: Object.freeze(['stairwell']), label: '계단실 아치' }),
    ]),
    pillars: Object.freeze([
      Object.freeze({ id: 'p_ossuary_1', x: -8.5, z: 0.5, r: 0.8, roomId: 'ossuary' }),
      Object.freeze({ id: 'p_ossuary_2', x: -3.5, z: 0.5, r: 0.8, roomId: 'ossuary' }),
      Object.freeze({ id: 'p_ossuary_3', x: -8.5, z: 5.5, r: 0.8, roomId: 'ossuary' }),
      Object.freeze({ id: 'p_ossuary_4', x: -3.5, z: 5.5, r: 0.8, roomId: 'ossuary' }),
      Object.freeze({ id: 'p_altar_1', x: 17.5, z: 0.6, r: 0.75, roomId: 'altar_chamber' }),
      Object.freeze({ id: 'p_altar_2', x: 22.5, z: 0.6, r: 0.75, roomId: 'altar_chamber' }),
      Object.freeze({ id: 'p_altar_3', x: 17.5, z: 5.4, r: 0.75, roomId: 'altar_chamber' }),
      Object.freeze({ id: 'p_altar_4', x: 22.5, z: 5.4, r: 0.75, roomId: 'altar_chamber' }),
    ]),
    arena: null,
    exit: Object.freeze({ x: 8, z: -8.6, roomId: 'stairwell', kind: 'stairs', radius: 1.4, label: '계단 출구' }),
    props: Object.freeze([
      Object.freeze({ id: 'altar_chamber_altar', kind: 'altar', x: 20, z: 3, r: 1.4, roomId: 'altar_chamber' }),
      Object.freeze({ id: 'stairwell_stairs', kind: 'stairs', x: 8, z: -8.6, r: 1.4, roomId: 'stairwell' }),
    ]),
    spawnZones: Object.freeze([
      Object.freeze({ id: 'entry_safe', name: '입구 안전방', tier: 'safe', roomId: 'entry_hall', points: Object.freeze([]) }),
      Object.freeze({
        id: 'corridor_threshold', name: '꺾인 복도 초입', tier: 'threshold', corridorId: 'c_bend',
        points: Object.freeze([
          Object.freeze([0, 10.6, 'skeleton_warrior']),
          Object.freeze([5.6, 8.5, 'skeleton_warrior']),
          Object.freeze([8, 7.1, 'skeleton_archer']),
        ]),
      }),
      Object.freeze({
        id: 'crossroads_mid', name: '갈래길 회랑 분대', tier: 'mid', roomId: 'crossroads',
        points: Object.freeze([
          Object.freeze([6.0, 4.4, 'skeleton_warrior']),
          Object.freeze([10.0, 4.4, 'skeleton_warrior']),
          Object.freeze([8.0, 1.4, 'skeleton_warrior']),
          Object.freeze([10.6, 1.6, 'skeleton_archer']),
        ]),
      }),
      Object.freeze({
        id: 'ossuary_mid', name: '서쪽 납골당 분대', tier: 'mid', roomId: 'ossuary',
        points: Object.freeze([
          Object.freeze([-10.2, 3.0, 'skeleton_warrior']),
          Object.freeze([-6.0, 3.0, 'skeleton_warrior']),
          Object.freeze([-1.6, 6.4, 'skeleton_warrior']),
          Object.freeze([-1.6, -0.2, 'skeleton_archer']),
        ]),
      }),
      Object.freeze({
        id: 'altar_mid', name: '동쪽 제단방 분대', tier: 'mid', roomId: 'altar_chamber',
        points: Object.freeze([
          Object.freeze([20.0, 6.7, 'skeleton_warrior']),
          Object.freeze([20.0, -0.7, 'skeleton_warrior']),
          Object.freeze([23.7, 3.0, 'skeleton_archer']),
          Object.freeze([16.6, 3.0, 'skeleton_champion']),
        ]),
      }),
      Object.freeze({
        id: 'stairwell_deep', name: '계단실 정예', tier: 'deep', roomId: 'stairwell',
        points: Object.freeze([
          Object.freeze([8.0, -5.2, 'skeleton_champion']),
          Object.freeze([5.2, -8.2, 'skeleton_warrior']),
          Object.freeze([10.8, -8.2, 'skeleton_warrior']),
        ]),
      }),
    ]),
  }),

  /* ───────────────────────── 2층 · 순환 회랑 ───────────────────────── */
  Object.freeze({
    floor: 2, id: 'cloister', name: '순환 회랑', en: 'CIRCULAR CLOISTER', sub: '안뜰을 감싸는 우회의 고리', theme: 'cloister',
    playerStart: Object.freeze({ x: 0, z: 15.5 }),
    entrySafeZone: Object.freeze({ roomId: 'entry_vestibule' }),
    rooms: Object.freeze([
      Object.freeze({ id: 'entry_vestibule', name: '입구 전실', kind: 'entry', x: 0, z: 14, w: 10, d: 8 }),   // x[-5,5] z[10,18]
      Object.freeze({ id: 'garth', name: '중앙 안뜰 · 기둥실', kind: 'hub', x: 0, z: -1.75, w: 11, d: 12.5 }), // x[-5.5,5.5] z[-8,4.5]
      Object.freeze({ id: 'reliquary_vault', name: '숨겨진 성물 보관소', kind: 'treasure', x: 18.5, z: -2.5, w: 8, d: 8 }), // x[14.5,22.5] z[-6.5,1.5]
      Object.freeze({ id: 'descent_hall', name: '북쪽 출구 전실', kind: 'exit', x: 0, z: -19, w: 10, d: 8 }), // x[-5,5] z[-23,-15]
    ]),
    corridors: Object.freeze([
      Object.freeze({ id: 'c_entry_link', name: '전실 연결로', width: 3.2, points: Object.freeze([[0, 10], [0, 7.6]]) }),
      Object.freeze({ id: 'south_ambulatory', name: '남쪽 회랑', width: 3.2, points: Object.freeze([[-11, 7.6], [11, 7.6]]) }),
      Object.freeze({ id: 'cloister_west', name: '서쪽 우회 회랑', width: 3.2, points: Object.freeze([[-11, 7.6], [-11, -11.0]]) }),
      Object.freeze({ id: 'cloister_east', name: '동쪽 우회 회랑', width: 3.2, points: Object.freeze([[11, 7.6], [11, -11.0]]) }),
      Object.freeze({ id: 'north_ambulatory', name: '북쪽 회랑', width: 3.2, points: Object.freeze([[-11, -11.0], [11, -11.0]]) }),
      Object.freeze({ id: 'c_garth_south', name: '안뜰 남쪽 통로', width: 3.2, points: Object.freeze([[0, 7.6], [0, 4.5]]) }),
      Object.freeze({ id: 'link_west', name: '안뜰 서쪽 통로', width: 3.0, points: Object.freeze([[-11, -2.0], [-5.5, -2.0]]) }),
      Object.freeze({ id: 'link_east', name: '안뜰 동쪽 통로', width: 3.0, points: Object.freeze([[11, -2.0], [5.5, -2.0]]) }),
      Object.freeze({ id: 'link_north', name: '안뜰 북쪽 통로', width: 3.2, points: Object.freeze([[0, -11.0], [0, -8.0]]) }),
      Object.freeze({ id: 'c_deep', name: '북쪽 심층 통로', width: 3.2, points: Object.freeze([[0, -11.0], [0, -15.0]]) }),
      Object.freeze({ id: 'c_secret', name: '숨겨진 성물 통로', width: 2.8, points: Object.freeze([[11, -2.5], [14.5, -2.5]]) }),
    ]),
    arches: Object.freeze([
      Object.freeze({ id: 'arch_vestibule', x: 0, z: 10, width: 3.8, orientation: 'x', mount: 'wall', corridorId: 'c_entry_link', rooms: Object.freeze(['entry_vestibule']), label: '입구 전실 북문' }),
      Object.freeze({ id: 'arch_garth_south', x: 0, z: 4.5, width: 3.8, orientation: 'x', mount: 'wall', corridorId: 'c_garth_south', rooms: Object.freeze(['garth']), label: '안뜰 남문' }),
      Object.freeze({ id: 'arch_garth_west', x: -5.5, z: -2.0, width: 3.6, orientation: 'z', mount: 'wall', corridorId: 'link_west', rooms: Object.freeze(['garth']), label: '안뜰 서문' }),
      Object.freeze({ id: 'arch_garth_east', x: 5.5, z: -2.0, width: 3.6, orientation: 'z', mount: 'wall', corridorId: 'link_east', rooms: Object.freeze(['garth']), label: '안뜰 동문' }),
      Object.freeze({ id: 'arch_garth_north', x: 0, z: -8.0, width: 3.8, orientation: 'x', mount: 'wall', corridorId: 'link_north', rooms: Object.freeze(['garth']), label: '안뜰 북문' }),
      Object.freeze({ id: 'arch_north_gate', x: 0, z: -12.6, width: 3.8, orientation: 'x', mount: 'wall', corridorId: 'c_deep', rooms: Object.freeze([]), label: '심층 통로 북문' }),
      Object.freeze({ id: 'arch_descent', x: 0, z: -15, width: 3.8, orientation: 'x', mount: 'wall', corridorId: 'c_deep', rooms: Object.freeze(['descent_hall']), label: '출구 전실 아치' }),
      Object.freeze({ id: 'arch_vault', x: 14.5, z: -2.5, width: 3.4, orientation: 'z', mount: 'wall', corridorId: 'c_secret', rooms: Object.freeze(['reliquary_vault']), hidden: true, label: '숨겨진 성물 보관소 문' }),
    ]),
    pillars: Object.freeze([
      Object.freeze({ id: 'p_garth_1', x: -3.0, z: -4.4, r: 0.75, roomId: 'garth' }),
      Object.freeze({ id: 'p_garth_2', x: 3.0, z: -4.4, r: 0.75, roomId: 'garth' }),
      Object.freeze({ id: 'p_garth_3', x: -3.0, z: 1.2, r: 0.75, roomId: 'garth' }),
      Object.freeze({ id: 'p_garth_4', x: 3.0, z: 1.2, r: 0.75, roomId: 'garth' }),
    ]),
    arena: null,
    exit: Object.freeze({ x: 0, z: -21.4, roomId: 'descent_hall', kind: 'stairs', radius: 1.5, label: '심층 계단 출구' }),
    props: Object.freeze([
      Object.freeze({ id: 'vault_chest', kind: 'chest', x: 21.2, z: -5.3, r: 0.9, roomId: 'reliquary_vault' }),
      Object.freeze({ id: 'descent_stairs', kind: 'stairs', x: 0, z: -21.4, r: 1.5, roomId: 'descent_hall' }),
    ]),
    spawnZones: Object.freeze([
      Object.freeze({ id: 'entry_safe', name: '입구 전실', tier: 'safe', roomId: 'entry_vestibule', points: Object.freeze([]) }),
      Object.freeze({
        id: 'south_threshold', name: '남쪽 회랑 초입', tier: 'threshold', corridorId: 'south_ambulatory',
        points: Object.freeze([
          Object.freeze([-6.4, 7.6, 'skeleton_warrior']),
          Object.freeze([6.4, 7.6, 'skeleton_warrior']),
          Object.freeze([3.2, 7.6, 'skeleton_archer']),
        ]),
      }),
      Object.freeze({
        id: 'west_cloister_mid', name: '서쪽 우회 회랑 분대', tier: 'mid', corridorId: 'cloister_west',
        points: Object.freeze([
          Object.freeze([-11, 6.0, 'skeleton_warrior']),
          Object.freeze([-11, 2.6, 'skeleton_archer']),
          Object.freeze([-11, -1.4, 'corrupted_demon']),
          Object.freeze([-11, -7.4, 'skeleton_warrior']),
        ]),
      }),
      Object.freeze({
        id: 'east_cloister_mid', name: '동쪽 우회 회랑 분대', tier: 'mid', corridorId: 'cloister_east',
        points: Object.freeze([
          Object.freeze([11, 6.0, 'skeleton_warrior']),
          Object.freeze([11, 2.6, 'skeleton_archer']),
          Object.freeze([11, -1.4, 'corrupted_demon']),
          Object.freeze([11, -7.4, 'skeleton_warrior']),
        ]),
      }),
      Object.freeze({
        id: 'garth_mid', name: '중앙 안뜰 분대', tier: 'mid', roomId: 'garth',
        points: Object.freeze([
          Object.freeze([0, 3.0, 'skeleton_warrior']),
          Object.freeze([-1.8, -1.8, 'corrupted_demon']),
          Object.freeze([1.8, -1.8, 'corrupted_demon']),
          Object.freeze([0, -6.2, 'corrupted_demon']),
        ]),
      }),
      Object.freeze({
        id: 'north_ambulatory_mid', name: '북쪽 회랑 분대', tier: 'mid', corridorId: 'north_ambulatory',
        points: Object.freeze([
          Object.freeze([-6.2, -11.0, 'skeleton_warrior']),
          Object.freeze([6.2, -11.0, 'skeleton_archer']),
          Object.freeze([9.6, -11.0, 'corrupted_demon']),
        ]),
      }),
      Object.freeze({
        id: 'descent_deep', name: '출구 전실 정예', tier: 'deep', roomId: 'descent_hall',
        points: Object.freeze([
          Object.freeze([0, -18.0, 'skeleton_champion']),
          Object.freeze([-3.0, -20.4, 'skeleton_warrior']),
          Object.freeze([3.0, -20.4, 'skeleton_archer']),
        ]),
      }),
      Object.freeze({
        id: 'vault_elite', name: '성물 보관소 정예', tier: 'deep', roomId: 'reliquary_vault',
        points: Object.freeze([
          Object.freeze([19.4, -3.8, 'skeleton_champion']),
          Object.freeze([16.8, -4.6, 'corrupted_demon']),
          Object.freeze([17.6, -0.6, 'corrupted_demon']),
        ]),
      }),
    ]),
  }),

  /* ───────────────────────── 3층 · 잿불 대성당 ───────────────────────── */
  Object.freeze({
    floor: 3, id: 'cathedral_boss', name: '잿불 대성당', en: 'CATHEDRAL OF EMBERS', sub: '아즈고라스의 심연 제단', theme: 'cathedral',
    playerStart: Object.freeze({ x: 0, z: 12.6 }),
    entrySafeZone: Object.freeze({ roomId: 'sanctum_vestibule' }),
    rooms: Object.freeze([
      Object.freeze({ id: 'sanctum_vestibule', name: '입구 성소 전실', kind: 'entry', x: 0, z: 11, w: 10, d: 8 }), // x[-5,5] z[7,15]
      Object.freeze({ id: 'nave', name: '중앙 신랑', kind: 'hub', x: 0, z: -3.5, w: 28, d: 17 }),               // x[-14,14] z[-12,5]
      Object.freeze({ id: 'boss_arena', name: '보스 제단 아레나', kind: 'boss', arena: true }),                 // 팔각형 — arena 정의에서 파생
    ]),
    corridors: Object.freeze([
      Object.freeze({ id: 'c_nave_entry', name: '성소 신랑 입구', width: 5.0, points: Object.freeze([[0, 7], [0, 5]]) }),
      Object.freeze({ id: 'c_gate', name: '아치 관문', width: 8.0, points: Object.freeze([[0, -12], [0, -16.5]]) }),
    ]),
    arches: Object.freeze([
      Object.freeze({ id: 'arch_nave_south', x: 0, z: 5, width: 5.6, orientation: 'x', mount: 'wall', corridorId: 'c_nave_entry', rooms: Object.freeze(['nave']), label: '신랑 남문' }),
      Object.freeze({ id: 'arch_rood_screen', x: 0, z: -12, width: 8.8, orientation: 'x', mount: 'wall', corridorId: 'c_gate', rooms: Object.freeze(['nave']), label: '아치 관문 (신랑쪽)' }),
      Object.freeze({ id: 'arch_arena_gate', x: 0, z: -15.99, width: 8.8, orientation: 'x', mount: 'wall', corridorId: 'c_gate', rooms: Object.freeze(['boss_arena']), label: '아치 관문 (제단쪽)' }),
    ]),
    pillars: Object.freeze([
      Object.freeze({ id: 'p_nave_w1', x: -5.0, z: -8.5, r: 0.8, roomId: 'nave' }),
      Object.freeze({ id: 'p_nave_w2', x: -5.0, z: -4.0, r: 0.8, roomId: 'nave' }),
      Object.freeze({ id: 'p_nave_w3', x: -5.0, z: 0.5, r: 0.8, roomId: 'nave' }),
      Object.freeze({ id: 'p_nave_e1', x: 5.0, z: -8.5, r: 0.8, roomId: 'nave' }),
      Object.freeze({ id: 'p_nave_e2', x: 5.0, z: -4.0, r: 0.8, roomId: 'nave' }),
      Object.freeze({ id: 'p_nave_e3', x: 5.0, z: 0.5, r: 0.8, roomId: 'nave' }),
    ]),
    arena: Object.freeze({
      roomId: 'boss_arena', center: Object.freeze({ x: 0, z: -28 }), sides: 8, circumradius: 13.0, rotationDeg: 22.5,
      bossType: BOSS_TYPE, bossSpawn: Object.freeze({ x: 0, z: -34.0 }),
      altar: Object.freeze({ x: 0, z: -38.2, r: 2.4 }),
      thresholds: BOSS_ARENA_RULES,
    }),
    exit: Object.freeze({ x: 0, z: -38.2, roomId: 'boss_arena', kind: 'boss_altar', radius: 1.6, label: '보스 제단 (격파 후 귀환)' }),
    props: Object.freeze([
      Object.freeze({ id: 'boss_altar', kind: 'altar', x: 0, z: -38.2, r: 2.4, roomId: 'boss_arena' }),
    ]),
    spawnZones: Object.freeze([
      Object.freeze({ id: 'entry_safe', name: '입구 성소 전실', tier: 'safe', roomId: 'sanctum_vestibule', points: Object.freeze([]) }),
      Object.freeze({
        id: 'nave_threshold', name: '신랑 초입', tier: 'threshold', roomId: 'nave',
        points: Object.freeze([
          Object.freeze([-2.6, 2.9, 'skeleton_warrior']),
          Object.freeze([2.6, 2.9, 'skeleton_warrior']),
          Object.freeze([0, 1.2, 'skeleton_archer']),
        ]),
      }),
      Object.freeze({
        id: 'nave_mid', name: '중앙 신랑 분대', tier: 'mid', roomId: 'nave',
        points: Object.freeze([
          Object.freeze([-2.4, -2.6, 'skeleton_warrior']),
          Object.freeze([2.4, -2.6, 'skeleton_warrior']),
          Object.freeze([0, -6.8, 'corrupted_demon']),
          Object.freeze([-2.8, -9.8, 'skeleton_archer']),
        ]),
      }),
      Object.freeze({
        id: 'aisles_mid', name: '좌우 곁복도 분대', tier: 'mid', roomId: 'nave',
        points: Object.freeze([
          Object.freeze([-11.2, -1.2, 'skeleton_warrior']),
          Object.freeze([-11.2, -8.6, 'skeleton_archer']),
          Object.freeze([11.2, -1.2, 'skeleton_warrior']),
          Object.freeze([11.2, -8.6, 'skeleton_archer']),
        ]),
      }),
      Object.freeze({
        id: 'gate_deep', name: '아치 관문 정예', tier: 'deep', roomId: 'nave',
        points: Object.freeze([
          Object.freeze([3.4, -10.4, 'skeleton_champion']),
          Object.freeze([-3.4, -10.4, 'corrupted_demon']),
        ]),
      }),
      Object.freeze({
        id: 'boss_arena_boss', name: '보스 제단 아레나', tier: 'boss', roomId: 'boss_arena',
        points: Object.freeze([
          Object.freeze([0, -34.0, 'azgorath']),
          Object.freeze([-4.2, -29.0, 'skeleton_champion']),
          Object.freeze([-6.8, -32.0, 'corrupted_demon']),
          Object.freeze([6.8, -32.0, 'corrupted_demon']),
          Object.freeze([-7.8, -25.0, 'skeleton_archer']),
          Object.freeze([7.8, -25.0, 'skeleton_archer']),
          Object.freeze([-3.0, -21.0, 'skeleton_warrior']),
          Object.freeze([3.0, -21.0, 'skeleton_warrior']),
          Object.freeze([0, -19.5, 'skeleton_warrior']),
        ]),
      }),
    ]),
  }),
]);

export const FLOOR_SOURCES_FROZEN = FLOOR_SOURCES;

/* ════════════════════════════════════════════════════════════════════════
   2. 기하 유틸 (순수 함수)
   ════════════════════════════════════════════════════════════════════════ */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const round4 = (v) => Math.round(v * 1e4) / 1e4;

function rectFromCenter(x, z, w, d) {
  return { x1: x - w / 2, z1: z - d / 2, x2: x + w / 2, z2: z + d / 2 };
}
function pointInRectInclusive(r, x, z, eps = EPS) {
  return x >= r.x1 - eps && x <= r.x2 + eps && z >= r.z1 - eps && z <= r.z2 + eps;
}
function pointInPolygon(poly, x, z) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if (((zi > z) !== (zj > z)) && (x < ((xj - xi) * (z - zi)) / (zj - zi) + xi)) inside = !inside;
  }
  return inside;
}
function distPointToSegment(x, z, x1, z1, x2, z2) {
  const dx = x2 - x1, dz = z2 - z1;
  const len2 = dx * dx + dz * dz;
  let t = len2 > 0 ? ((x - x1) * dx + (z - z1) * dz) / len2 : 0;
  t = clamp(t, 0, 1);
  const qx = x1 + dx * t, qz = z1 + dz * t;
  return { dist: Math.hypot(x - qx, z - qz), t, qx, qz };
}
function pointInPolygonInclusive(poly, x, z, eps = EPS) {
  if (pointInPolygon(poly, x, z)) return true;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    if (distPointToSegment(x, z, a[0], a[1], b[0], b[1]).dist <= eps) return true;
  }
  return false;
}
/** 정다각형 꼭짓점 — rotationDeg 오프셋(8각형 22.5° → N/S/E/W 면이 축에 평행). */
function regularPolygon(cx, cz, sides, circumradius, rotationDeg) {
  const rot = (rotationDeg * Math.PI) / 180;
  const pts = [];
  for (let k = 0; k < sides; k++) {
    const a = rot + (k * TAU) / sides;
    pts.push([cx + Math.cos(a) * circumradius, cz + Math.sin(a) * circumradius]);
  }
  return pts;
}
function polygonCentroid(poly) {
  let sx = 0, sz = 0;
  for (const p of poly) { sx += p[0]; sz += p[1]; }
  return { x: sx / poly.length, z: sz / poly.length };
}
function polygonArea(poly) {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  return Math.abs(a) / 2;
}

/* ════════════════════════════════════════════════════════════════════════
   3. 컴파일러 — rooms + corridors (+ arena polygon) → 벽 세그먼트 · 미니맵 · 스폰
   ════════════════════════════════════════════════════════════════════════ */

/** corridor(폴리라인 × 폭) → 축 정렬 rect 목록. 각 변은 양 끝을 폭/2 만큼 연장해 L자 모서리와 방 접속을 채운다. */
function corridorRects(points, width) {
  const hw = width / 2;
  const rects = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i], [bx, bz] = points[i + 1];
    if (Math.abs(az - bz) <= EPS && Math.abs(ax - bx) > EPS) {
      const x1 = Math.min(ax, bx) - hw, x2 = Math.max(ax, bx) + hw;
      rects.push({ x1, x2, z1: az - hw, z2: az + hw });
    } else if (Math.abs(ax - bx) <= EPS && Math.abs(az - bz) > EPS) {
      const z1 = Math.min(az, bz) - hw, z2 = Math.max(az, bz) + hw;
      rects.push({ x1: ax - hw, x2: ax + hw, z1, z2 });
    } else {
      throw new Error(`corridor 직선 구간만 허용됩니다: (${ax},${az})→(${bx},${bz})`);
    }
  }
  return rects;
}

/**
 * rect 합집합(+ 선택적 폴리곤)의 경계에서 벽 세그먼트를 정확히 파생한다.
 *  · rect 경계: 전체 rect 모서리 좌표(+ 폴리곤 대각 변과의 교차 좌표)로 좌표 압축 격자를 만들고,
 *    셀 경계 중 한쪽만 walkable 인 조각을 모아 병합 → 문 개구부가 실제 빈 구간으로 자동 생성.
 *  · 폴리곤 경계: rect 모서리와의 교차 파라미터로 잘라 rect 내부에 들어간(관문 개구부) 조각을 버린다.
 *  · 모든 세그먼트에 안쪽(보행 가능한 쪽) 단위 법선 nx,nz 를 부여한다.
 */
function deriveWallSegments(rects, polygon) {
  const xsSet = new Set(), zsSet = new Set();
  for (const r of rects) { xsSet.add(r.x1); xsSet.add(r.x2); zsSet.add(r.z1); zsSet.add(r.z2); }
  const polyEdges = [];
  if (polygon) {
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i], b = polygon[(i + 1) % polygon.length];
      polyEdges.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1] });
      xsSet.add(a[0]); zsSet.add(a[1]);
    }
    const baseX = [...xsSet].sort((p, q) => p - q);
    const baseZ = [...zsSet].sort((p, q) => p - q);
    for (const e of polyEdges) {
      if (Math.abs(e.ax - e.bx) > EPS) {
        const lo = Math.min(e.ax, e.bx), hi = Math.max(e.ax, e.bx);
        for (const c of baseX) if (c > lo + EPS && c < hi - EPS) {
          const t = (c - e.ax) / (e.bx - e.ax);
          zsSet.add(e.az + t * (e.bz - e.az));
        }
      }
      if (Math.abs(e.az - e.bz) > EPS) {
        const lo = Math.min(e.az, e.bz), hi = Math.max(e.az, e.bz);
        for (const c of baseZ) if (c > lo + EPS && c < hi - EPS) {
          const t = (c - e.az) / (e.bz - e.az);
          xsSet.add(e.ax + t * (e.bx - e.ax));
        }
      }
    }
  }
  const xs = [...xsSet].sort((p, q) => p - q);
  const zs = [...zsSet].sort((p, q) => p - q);
  const nx = xs.length - 1, nz = zs.length - 1;
  const walk = new Uint8Array(nx * nz);
  const cellInRect = (cx, cz) => {
    for (const r of rects) if (cx > r.x1 - EPS && cx < r.x2 + EPS && cz > r.z1 - EPS && cz < r.z2 + EPS) return true;
    return false;
  };
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
      walk[j * nx + i] = cellInRect(cx, cz) ? 1 : 0;
    }
  }
  const isPoly = (x, z) => (polygon ? pointInPolygonInclusive(polygon, x, z, 1e-7) : false);
  const hPieces = new Map(); // z → [{a,b,nx,nz}]
  const vPieces = new Map(); // x → [{a,b,nx,nz}]
  const pushPiece = (map, key, a, b, nxv, nzv) => {
    if (b - a <= EPS) return;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push({ a, b, nx: nxv, nz: nzv });
  };
  const isWalk = (i, j) => i >= 0 && j >= 0 && i < nx && j < nz && walk[j * nx + i] === 1;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      if (walk[j * nx + i] !== 1) continue;
      const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
      // 북쪽 변 (z = zs[j]) → 법선 +z
      if (!isWalk(i, j - 1) && !isPoly(cx, zs[j])) pushPiece(hPieces, zs[j], xs[i], xs[i + 1], 0, 1);
      // 남쪽 변 (z = zs[j+1]) → 법선 -z
      if (!isWalk(i, j + 1) && !isPoly(cx, zs[j + 1])) pushPiece(hPieces, zs[j + 1], xs[i], xs[i + 1], 0, -1);
      // 서쪽 변 (x = xs[i]) → 법선 +x
      if (!isWalk(i - 1, j) && !isPoly(xs[i], cz)) pushPiece(vPieces, xs[i], zs[j], zs[j + 1], 1, 0);
      // 동쪽 변 (x = xs[i+1]) → 법선 -x
      if (!isWalk(i + 1, j) && !isPoly(xs[i + 1], cz)) pushPiece(vPieces, xs[i + 1], zs[j], zs[j + 1], -1, 0);
    }
  }
  const segs = [];
  const pushMerged = (map, horizontal) => {
    for (const [coord, list] of map) {
      list.sort((p, q) => p.a - q.a);
      let cur = null;
      const flush = () => {
        if (!cur) return;
        if (horizontal) segs.push({ x1: cur.a, z1: coord, x2: cur.b, z2: coord, nx: 0, nz: cur.nz });
        else segs.push({ x1: coord, z1: cur.a, x2: coord, z2: cur.b, nx: cur.nx, nz: 0 });
      };
      for (const p of list) {
        if (cur && p.a <= cur.b + 1e-6) { if (p.b > cur.b) cur.b = p.b; }
        else { flush(); cur = { a: p.a, b: p.b, nx: p.nx, nz: p.nz }; }
      }
      flush();
    }
  };
  pushMerged(hPieces, true);
  pushMerged(vPieces, false);
  if (polygon) {
    const cen = polygonCentroid(polygon);
    for (const e of polyEdges) {
      const ts = [0, 1];
      if (Math.abs(e.ax - e.bx) > EPS) {
        for (const r of rects) for (const c of [r.x1, r.x2]) {
          const t = (c - e.ax) / (e.bx - e.ax);
          if (t > EPS && t < 1 - EPS) ts.push(t);
        }
      }
      if (Math.abs(e.az - e.bz) > EPS) {
        for (const r of rects) for (const c of [r.z1, r.z2]) {
          const t = (c - e.az) / (e.bz - e.az);
          if (t > EPS && t < 1 - EPS) ts.push(t);
        }
      }
      ts.sort((p, q) => p - q);
      const uniq = [];
      for (const t of ts) if (!uniq.length || t - uniq[uniq.length - 1] > 1e-7) uniq.push(t);
      const mx = (e.ax + e.bx) / 2, mz = (e.az + e.bz) / 2;
      const ex = e.bx - e.ax, ez = e.bz - e.az;
      // 정다각형 변의 수직 법선 = 중심 → 변 중점 방향(안쪽). 정규화 후 변 방향과 직교 확인.
      let nxv = cen.x - mx, nzv = cen.z - mz;
      const nlen = Math.hypot(nxv, nzv) || 1;
      nxv /= nlen; nzv /= nlen; if (Math.abs(nxv * ex + nzv * ez) > 1e-3) {
        // 비정규 폴리곤 대비: 변 수직 성분만 취해 안쪽으로 부호 고정
        const el = Math.hypot(ex, ez) || 1;
        const pxn = -ez / el, pzn = ex / el;
        const sgn = (pxn * (cen.x - mx) + pzn * (cen.z - mz)) >= 0 ? 1 : -1;
        nxv = pxn * sgn; nzv = pzn * sgn;
      }
      let cur = null;
      const flush = () => {
        if (!cur) return;
        segs.push({
          x1: e.ax + ex * cur.t0, z1: e.az + ez * cur.t0,
          x2: e.ax + ex * cur.t1, z2: e.az + ez * cur.t1,
          nx: nxv, nz: nzv, polygonEdge: true,
        });
      };
      for (let k = 0; k < uniq.length - 1; k++) {
        const t0 = uniq[k], t1 = uniq[k + 1];
        const smx = e.ax + ex * ((t0 + t1) / 2), smz = e.az + ez * ((t0 + t1) / 2);
        let covered = false;
        for (const r of rects) if (pointInRectInclusive(r, smx, smz, 1e-7)) { covered = true; break; }
        if (covered) { flush(); cur = null; continue; }
        if (cur && Math.abs(cur.t1 - t0) <= 1e-9) cur.t1 = t1;
        else { flush(); cur = { t0, t1 }; }
      }
      flush();
    }
  }
  // 정규화 + 선분 길이 + 컷어웨이 메타(facing / cutawayRole / 권장 가이드)
  const colliders = [];
  let seq = 0;
  for (const s of segs) {
    const len = Math.hypot(s.x2 - s.x1, s.z2 - s.z1);
    if (len <= 0.05) continue;
    const nl = Math.hypot(s.nx, s.nz) || 1;
    const nx = round4(s.nx / nl), nz = round4(s.nz / nl);
    const { facing, facingAngleDeg } = facingOfNormal(nx, nz);
    const cutawayRole = cutawayRoleOfNormal(nz);
    colliders.push({
      id: 'w' + String(++seq).padStart(3, '0'),
      x1: round4(s.x1), z1: round4(s.z1), x2: round4(s.x2), z2: round4(s.z2),
      nx, nz,
      len: round4(len),
      facing, facingAngleDeg, cutawayRole,
      cutaway: CUTAWAY_GUIDE[cutawayRole],
      ...(s.polygonEdge ? { polygonEdge: true } : {}),
    });
  }
  return colliders;
}

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
}

/** 컴파일 결과 정리: 방·복도·기둥·아치·벽·안전구역·스폰·미니맵·통계 */
function compileFloor(src) {
  // ── rooms
  const rooms = [];
  for (const rsrc of src.rooms) {
    if (rsrc.arena) {
      const ar = src.arena;
      const poly = regularPolygon(ar.center.x, ar.center.z, ar.sides, ar.circumradius, ar.rotationDeg);
      const inradius = ar.circumradius * Math.cos(Math.PI / ar.sides);
      rooms.push({
        id: rsrc.id, name: rsrc.name, kind: rsrc.kind, shape: 'polygon',
        x: ar.center.x, z: ar.center.z, polygon: poly.map((p) => [round4(p[0]), round4(p[1])]),
        sides: ar.sides, circumradius: ar.circumradius, inradius: round4(inradius), rotationDeg: ar.rotationDeg,
        bounds: {
          minX: round4(Math.min(...poly.map((p) => p[0]))), maxX: round4(Math.max(...poly.map((p) => p[0]))),
          minZ: round4(Math.min(...poly.map((p) => p[1]))), maxZ: round4(Math.max(...poly.map((p) => p[1]))),
        },
      });
    } else {
      const rc = rectFromCenter(rsrc.x, rsrc.z, rsrc.w, rsrc.d);
      rooms.push({
        id: rsrc.id, name: rsrc.name, kind: rsrc.kind, shape: 'rect',
        x: rsrc.x, z: rsrc.z, w: rsrc.w, d: rsrc.d,
        x1: round4(rc.x1), z1: round4(rc.z1), x2: round4(rc.x2), z2: round4(rc.z2),
      });
    }
  }
  const roomById = new Map(rooms.map((r) => [r.id, r]));

  // ── corridors
  const corridors = [];
  for (const csrc of src.corridors) {
    const pts = csrc.points.map((p) => [p[0], p[1]]);
    const rects = corridorRects(pts, csrc.width).map((r) => ({ x1: round4(r.x1), z1: round4(r.z1), x2: round4(r.x2), z2: round4(r.z2) }));
    let length = 0;
    for (let i = 0; i < pts.length - 1; i++) length += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    corridors.push({
      id: csrc.id, name: csrc.name, width: csrc.width, points: pts.map((p) => [round4(p[0]), round4(p[1])]),
      rects, length: round4(length),
      axisAligned: true,
    });
  }
  const corridorById = new Map(corridors.map((c) => [c.id, c]));

  // ── pillars / arches / props
  const pillars = src.pillars.map((p) => ({
    ...p, cutawayRole: 'pillar', cutaway: PILLAR_CUTAWAY_GUIDE,
  }));
  const arches = src.arches.map((a) => ({
    ...a, rooms: [...(a.rooms || [])], hidden: !!a.hidden,
  }));
  const props = (src.props || []).map((p) => ({ ...p }));

  // ── walkable rects & polygon (단일 기하 원본)
  const walkRects = [];
  for (const r of rooms) if (r.shape === 'rect') walkRects.push({ x1: r.x1, z1: r.z1, x2: r.x2, z2: r.z2 });
  for (const c of corridors) for (const rc of c.rects) walkRects.push(rc);
  const arenaRoom = rooms.find((r) => r.shape === 'polygon') || null;
  const polygon = arenaRoom ? arenaRoom.polygon : null;

  // ── 벽 세그먼트
  const colliders = deriveWallSegments(walkRects, polygon);

  // ── bounds (외곽 벽 기준)
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const r of walkRects) {
    if (r.x1 < minX) minX = r.x1; if (r.x2 > maxX) maxX = r.x2;
    if (r.z1 < minZ) minZ = r.z1; if (r.z2 > maxZ) maxZ = r.z2;
  }
  if (polygon) for (const p of polygon) {
    if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
    if (p[1] < minZ) minZ = p[1]; if (p[1] > maxZ) maxZ = p[1];
  }
  const bounds = { minX: round4(minX), maxX: round4(maxX), minZ: round4(minZ), maxZ: round4(maxZ), width: round4(maxX - minX), depth: round4(maxZ - minZ) };

  // ── 입구 안전 구역(방 rect) + 출구
  const safeRoom = roomById.get(src.entrySafeZone.roomId);
  const entrySafeZone = {
    roomId: safeRoom.id, x1: safeRoom.x1, z1: safeRoom.z1, x2: safeRoom.x2, z2: safeRoom.z2,
    x: safeRoom.x, z: safeRoom.z, w: safeRoom.w, d: safeRoom.d,
  };
  const exit = src.exit ? { ...src.exit } : null;

  // ── 보스 아레나(3층)
  let bossArena = null;
  if (src.arena) {
    const ar = src.arena;
    const r = roomById.get(ar.roomId);
    const cen = polygonCentroid(r.polygon);
    const inradius = r.inradius;
    bossArena = {
      roomId: ar.roomId, center: { x: ar.center.x, z: ar.center.z },
      sides: ar.sides, circumradius: ar.circumradius, inradius,
      vertices: r.polygon, bossType: ar.bossType, bossSpawn: { ...ar.bossSpawn },
      altar: { ...ar.altar },
      thresholds: { ...ar.thresholds },
      bossWallMargin: round4(inradius - ENEMY_RADIUS[ar.bossType]),
      dodgeRingRadius: ar.thresholds.dodgeRingRadius,
      centroid: { x: round4(cen.x), z: round4(cen.z) },
    };
  }

  // ── 스폰 구역 컴파일
  const spawnZones = [];
  const spawnPoints = [];
  for (const zsrc of src.spawnZones) {
    const pts = zsrc.points.map((p, i) => {
      const rec = {
        id: `${zsrc.id}#${i}`, zoneId: zsrc.id, tier: zsrc.tier, type: p[2],
        radius: ENEMY_RADIUS[p[2]], x: p[0], z: p[1],
      };
      return rec;
    });
    const zone = {
      id: zsrc.id, name: zsrc.name, tier: zsrc.tier,
      roomId: zsrc.roomId || null, corridorId: zsrc.corridorId || null,
      count: pts.length, points: pts,
    };
    spawnZones.push(zone);
    for (const p of pts) spawnPoints.push(p);
  }

  const layout = {
    floor: src.floor, id: src.id, name: src.name, en: src.en, sub: src.sub, theme: src.theme,
    playerStart: { ...src.playerStart },
    rooms, corridors, pillars, arches, props,
    colliders, walkRects, polygon,
    bounds, entrySafeZone, exit, bossArena, spawnZones, spawnPoints,
    totalSpawns: spawnPoints.length,
    // 내부 조회용 맵(동결 전 임시) — 최종 반환에서 제거하지 않고 읽기 전용으로 남긴다.
    _roomById: roomById, _corridorById: corridorById,
  };

  // 파생 미니맵
  layout.minimap = compileMinimap(layout);
  // 파생 통계 (면적은 0.5m 샘플링)
  layout.stats = compileStats(layout);
  deepFreeze(layout);
  return layout;
}

function compileMinimap(L) {
  const { minX, maxX, minZ, maxZ } = L.bounds;
  const pad = MINIMAP_MARGIN;
  const spanX = maxX - minX, spanZ = maxZ - minZ;
  const su = (1 - 2 * pad) / spanX, sv = (1 - 2 * pad) / spanZ;
  const u = (x) => pad + (x - minX) * su;
  const v = (z) => pad + (z - minZ) * sv;
  const r4 = round4;
  const polyNorm = (pts) => pts.map((p) => [r4(u(p[0])), r4(v(p[1]))]);
  const roomPolys = L.rooms.map((r) => ({
    id: r.id, name: r.name, kind: r.kind, shape: r.shape,
    polygon: r.shape === 'rect'
      ? polyNorm([[r.x1, r.z1], [r.x2, r.z1], [r.x2, r.z2], [r.x1, r.z2]])
      : polyNorm(r.polygon),
  }));
  const corridorLines = L.corridors.map((c) => ({
    id: c.id, name: c.name, widthU: r4(c.width * su), widthV: r4(c.width * sv),
    polyline: c.points.map((p) => [r4(u(p[0])), r4(v(p[1]))]),
  }));
  const walls = L.colliders.map((w) => ({ x1: r4(u(w.x1)), y1: r4(v(w.z1)), x2: r4(u(w.x2)), y2: r4(v(w.z2)), facing: w.facing, cutawayRole: w.cutawayRole, polygonEdge: !!w.polygonEdge }));
  const pillars = L.pillars.map((p) => ({ id: p.id, u: r4(u(p.x)), v: r4(v(p.z)), ru: r4(p.r * su), rv: r4(p.r * sv), roomId: p.roomId, cutawayRole: p.cutawayRole }));
  const arches = L.arches.map((a) => ({
    id: a.id, u: r4(u(a.x)), v: r4(v(a.z)), orientation: a.orientation, mount: a.mount, hidden: !!a.hidden,
    widthU: r4(a.width * su), widthV: r4(a.width * sv),
  }));
  const spawns = L.spawnPoints.map((s) => ({
    id: s.id, zoneId: s.zoneId, tier: s.tier, type: s.type,
    u: r4(u(s.x)), v: r4(v(s.z)), radiusU: r4(s.radius * su), radiusV: r4(s.radius * sv),
  }));
  const zone = (z) => ({ x1: r4(u(z.x1)), y1: r4(v(z.z1)), x2: r4(u(z.x2)), y2: r4(v(z.z2)) });
  return {
    margin: pad, aspect: r4(spanX / spanZ), bounds: { ...L.bounds },
    rooms: roomPolys, corridors: corridorLines, walls, pillars, arches, spawns,
    entrySafeZone: zone(L.entrySafeZone),
    playerStart: { u: r4(u(L.playerStart.x)), v: r4(v(L.playerStart.z)) },
    exit: L.exit ? { u: r4(u(L.exit.x)), v: r4(v(L.exit.z)), kind: L.exit.kind } : null,
    bossArena: L.bossArena ? {
      center: { u: r4(u(L.bossArena.center.x)), v: r4(v(L.bossArena.center.z)) },
      polygon: polyNorm(L.bossArena.vertices),
      altar: { u: r4(u(L.bossArena.altar.x)), v: r4(v(L.bossArena.altar.z)), ru: r4(L.bossArena.altar.r * su), rv: r4(L.bossArena.altar.r * sv) },
      bossSpawn: { u: r4(u(L.bossArena.bossSpawn.x)), v: r4(v(L.bossArena.bossSpawn.z)) },
    } : null,
  };
}

function compileStats(L) {
  const byTier = {}, byType = {}, zonesByTier = {};
  for (const t of SPAWN_TIERS) { byTier[t] = 0; zonesByTier[t] = 0; }
  for (const z of L.spawnZones) { byTier[z.tier] = (byTier[z.tier] || 0) + z.count; zonesByTier[z.tier] = (zonesByTier[z.tier] || 0) + 1; }
  for (const p of L.spawnPoints) byType[p.type] = (byType[p.type] || 0) + 1;
  // 보행 가능 면적(0.5m 샘플, 기둥 제외)
  const step = 0.5;
  let cells = 0;
  for (let z = L.bounds.minZ + step / 2; z < L.bounds.maxZ; z += step) {
    for (let x = L.bounds.minX + step / 2; x < L.bounds.maxX; x += step) {
      if (insideUnion(L, x, z) && !pillarAt(L, x, z, 0)) cells += 1;
    }
  }
  return {
    roomCount: L.rooms.length, corridorCount: L.corridors.length,
    pillarCount: L.pillars.length, archCount: L.arches.length,
    wallCount: L.colliders.length, spawnCount: L.spawnPoints.length,
    spawnByTier: byTier, spawnZonesByTier: zonesByTier, spawnByType: byType,
    width: L.bounds.width, depth: L.bounds.depth,
    walkableArea: round4(cells * step * step),
  };
}

/* ════════════════════════════════════════════════════════════════════════
   4. 레이아웃 조회 · 기본 판정
   ════════════════════════════════════════════════════════════════════════ */
const COMPILED = new Map();
function compiledAt(idx) {
  if (!COMPILED.has(idx)) COMPILED.set(idx, compileFloor(FLOOR_SOURCES[idx]));
  return COMPILED.get(idx);
}
/** floor 참조(1|2|3|id|layout) → 컴파일된 레이아웃 또는 null */
export function getFloorLayout(ref) {
  if (ref && typeof ref === 'object' && Array.isArray(ref.rooms) && Array.isArray(ref.colliders)) return ref;
  if (typeof ref === 'number' && Number.isInteger(ref) && ref >= 1 && ref <= FLOOR_SOURCES.length) return compiledAt(ref - 1);
  if (typeof ref === 'string') {
    const i = FLOOR_IDS.indexOf(ref);
    if (i >= 0) return compiledAt(i);
    if (/^[1-3]$/.test(ref)) return compiledAt(Number(ref) - 1);
  }
  return null;
}
export const FLOOR_LAYOUTS = Object.freeze(FLOOR_IDS.map((_, i) => compiledAt(i)));

function insideUnion(L, x, z, eps = 1e-6) {
  for (const r of L.walkRects) if (x >= r.x1 - eps && x <= r.x2 + eps && z >= r.z1 - eps && z <= r.z2 + eps) return true;
  if (L.polygon && pointInPolygonInclusive(L.polygon, x, z, eps)) return true;
  return false;
}
function pillarAt(L, x, z, radius) {
  for (const p of L.pillars) {
    const dx = x - p.x, dz = z - p.z;
    if (dx * dx + dz * dz < (radius + p.r) ** 2) return p;
  }
  return null;
}

/** 점(원 중심)이 보행 가능 영역(방·복도·아레나 합집합) 안인지 — 벽/기둥 반경 무시. */
export function isInsideFloor(floorRef, x, z) {
  const L = getFloorLayout(floorRef);
  if (!L || !isNum(x) || !isNum(z)) return false;
  return insideUnion(L, x, z);
}

/** 반경 radius 원이 통행 가능한지: 중심이 합집합 내부 + 모든 벽 세그먼트·기둥과 비겹침. */
export function isWalkable(floorRef, x, z, radius = PLAYER_RADIUS) {
  const L = getFloorLayout(floorRef);
  if (!L || !isNum(x) || !isNum(z)) return false;
  if (!insideUnion(L, x, z)) return false;
  const r = isNum(radius) && radius > 0 ? radius : 0;
  if (r > 0) {
    for (const w of L.colliders) {
      if (distPointToSegment(x, z, w.x1, w.z1, w.x2, w.z2).dist < r - 1e-7) return false;
    }
  }
  for (const p of L.pillars) {
    const dx = x - p.x, dz = z - p.z;
    if (dx * dx + dz * dz < (r + p.r - 1e-7) ** 2) return false;
  }
  return true;
}

function pushOutWall(w, px, pz, r) {
  const dx = w.x2 - w.x1, dz = w.z2 - w.z1;
  const len2 = dx * dx + dz * dz;
  let t = len2 > 0 ? ((px - w.x1) * dx + (pz - w.z1) * dz) / len2 : 0;
  t = clamp(t, 0, 1);
  const qx = w.x1 + dx * t, qz = w.z1 + dz * t;
  const vx = px - qx, vz = pz - qz;
  const dist = Math.hypot(vx, vz);
  if (dist >= r - 1e-9) return null;
  const sd = vx * w.nx + vz * w.nz; // 안쪽 법선 기준 부호 있는 거리
  if (sd < 0) {
    // 원 중심이 벽 바깥(보이드)쪽 → 안쪽 법선으로 밀어 넣는다
    const push = r + 1e-6 - sd;
    return { x: px + w.nx * push, z: pz + w.nz * push };
  }
  if (dist > 1e-9) {
    const push = r + 1e-6 - dist;
    return { x: px + (vx / dist) * push, z: pz + (vz / dist) * push };
  }
  return { x: px + w.nx * (r + 1e-6), z: pz + w.nz * (r + 1e-6) };
}

/**
 * 원형 몸체(플레이어/몬스터/동료)의 벽·기둥 충돌 해석.
 * 반복 투영(최대 6회): ① 벽 세그먼트 밀어내기(안쪽 법선) ② 기둥 원형 밀어내기 ③ 중심이 보이드면 가장 가까운 벽 안쪽으로 복귀.
 * 입력은 변경하지 않으며 새 객체를 반환한다: { x, z, hit, iterations, inside, valid }
 */
export function resolveCircleCollision(floorRef, x, z, radius = PLAYER_RADIUS, opts = {}) {
  const L = getFloorLayout(floorRef);
  if (!L) return null;
  if (!isNum(x) || !isNum(z)) {
    return { x: L.playerStart.x, z: L.playerStart.z, hit: true, iterations: 0, inside: true, valid: false };
  }
  let r = isNum(radius) ? clamp(radius, 0, 5) : PLAYER_RADIUS;
  const maxIter = isNum(opts.maxIterations) ? clamp(Math.floor(opts.maxIterations), 1, 24) : 6;
  let px = x, pz = z, hit = false, iter = 0;
  for (iter = 0; iter < maxIter; iter++) {
    let moved = false;
    for (const w of L.colliders) {
      const res = pushOutWall(w, px, pz, r);
      if (res) { px = res.x; pz = res.z; moved = true; hit = true; }
    }
    for (const p of L.pillars) {
      const dx = px - p.x, dz = pz - p.z;
      const d = Math.hypot(dx, dz), min = r + p.r;
      if (d < min - 1e-9) {
        const ux = d > 1e-9 ? dx / d : 1, uz = d > 1e-9 ? dz / d : 0;
        px = p.x + ux * (min + 1e-6); pz = p.z + uz * (min + 1e-6);
        moved = true; hit = true;
      }
    }
    if (!insideUnion(L, px, pz)) {
      let best = null;
      for (const w of L.colliders) {
        const d = distPointToSegment(px, pz, w.x1, w.z1, w.x2, w.z2);
        if (!best || d.dist < best.dist) best = { dist: d.dist, qx: d.qx, qz: d.qz, w };
      }
      if (best) {
        px = best.qx + best.w.nx * (r + 0.05);
        pz = best.qz + best.w.nz * (r + 0.05);
        moved = true; hit = true;
      }
    }
    if (!moved) break;
  }
  const inside = isWalkable(L, px, pz, r);
  return { x: px, z: pz, hit, iterations: iter, inside, valid: true };
}

/* ════════════════════════════════════════════════════════════════════════
   4-2. 쿼터뷰 시야 컷어웨이 — 카메라→플레이어/활성 몹 시선을 가리는 벽·기둥 판별
   ════════════════════════════════════════════════════════════════════════ */
function toXZPoint(p) {
  if (Array.isArray(p) && p.length >= 2) return { x: Number(p[0]), z: Number(p[1]) };
  if (p && typeof p === 'object') return { x: Number(p.x), z: Number(p.z) };
  return null;
}
/** 두 2D 선분의 최근접 거리와 선분 AB 위 매개변수 t (0..1). 교차하면 dist 0. */
function closestBetweenSegments(ax, az, bx, bz, cx, cz, dx, dz) {
  const rx = bx - ax, rz = bz - az, sx = dx - cx, sz = dz - cz;
  const rLen2 = rx * rx + rz * rz, sLen2 = sx * sx + sz * sz;
  if (rLen2 < 1e-12) return { dist: Math.hypot(cx - ax, cz - az), t: 0 };
  const qpx = cx - ax, qpz = cz - az;
  const denom = rx * sz - rz * sx;
  if (Math.abs(denom) > 1e-12) {
    const t = (qpx * sz - qpz * sx) / denom;
    const s = (qpx * rz - qpz * rx) / denom;
    if (t >= 0 && t <= 1 && s >= 0 && s <= 1) return { dist: 0, t };
  }
  let best = null;
  const consider = (d, t) => { if (!best || d < best.dist) best = { dist: d, t }; };
  if (sLen2 > 1e-12) {
    let sA = ((ax - cx) * sx + (az - cz) * sz) / sLen2; sA = clamp(sA, 0, 1);
    let px = cx + sx * sA, pz = cz + sz * sA;
    consider(Math.hypot(ax - px, az - pz), 0);
    let sB = ((bx - cx) * sx + (bz - cz) * sz) / sLen2; sB = clamp(sB, 0, 1);
    px = cx + sx * sB; pz = cz + sz * sB;
    consider(Math.hypot(bx - px, bz - pz), 1);
  } else {
    consider(Math.hypot(ax - cx, az - cz), 0);
    consider(Math.hypot(bx - cx, bz - cz), 1);
  }
  let tC = ((cx - ax) * rx + (cz - az) * rz) / rLen2; tC = clamp(tC, 0, 1);
  let qx = ax + rx * tC, qz = az + rz * tC;
  consider(Math.hypot(cx - qx, cz - qz), tC);
  let tD = ((dx - ax) * rx + (dz - az) * rz) / rLen2; tD = clamp(tD, 0, 1);
  qx = ax + rx * tD; qz = az + rz * tD;
  consider(Math.hypot(dx - qx, dz - qz), tD);
  return best;
}
/** 카메라→대상 한 선분을 가리는 벽/기둥 원시 히트 목록(t 작은 순). */
function collectRayOccluders(L, camX, camZ, tgtX, tgtZ, rayR, opts) {
  const out = [];
  const dx = tgtX - camX, dz = tgtZ - camZ;
  const len = Math.hypot(dx, dz);
  if (len <= 1e-9) return out;
  if (opts.walls !== false) {
    for (const w of L.colliders) {
      const res = closestBetweenSegments(camX, camZ, tgtX, tgtZ, w.x1, w.z1, w.x2, w.z2);
      if (res && res.dist <= rayR + 1e-9 && res.t > 0.005 && res.t <= 1) {
        out.push({ kind: 'wall', ref: w, t: res.t, distance: res.dist });
      }
    }
  }
  if (opts.pillars !== false) {
    for (const p of L.pillars) {
      const rawT = ((p.x - camX) * dx + (p.z - camZ) * dz) / (len * len);
      if (rawT <= 0) continue;
      const tCl = clamp(rawT, 0, 1);
      const qx = camX + dx * tCl, qz = camZ + dz * tCl;
      const gap = Math.hypot(p.x - qx, p.z - qz) - p.r;
      if (gap <= rayR + 1e-9 && tCl > 0.005) {
        out.push({ kind: 'pillar', ref: p, t: tCl, distance: Math.max(0, gap) });
      }
    }
  }
  out.sort((a, b) => a.t - b.t || a.distance - b.distance);
  return out;
}
function wallOccluderRecord(w, t, distance) {
  const g = OCCLUSION_CUTAWAY_GUIDE[w.cutawayRole] || w.cutaway;
  return {
    kind: 'wall', id: w.id, occluding: true,
    cutawayRole: w.cutawayRole, facing: w.facing, facingAngleDeg: w.facingAngleDeg,
    nx: w.nx, nz: w.nz, x1: w.x1, z1: w.z1, x2: w.x2, z2: w.z2,
    t: round4(t), distance: round4(distance),
    opacity: g.opacity, heightScale: g.heightScale, guide: g, standingGuide: w.cutaway,
  };
}
function pillarOccluderRecord(p, t, distance) {
  const g = p.cutaway;
  return {
    kind: 'pillar', id: p.id, occluding: true, cutawayRole: p.cutawayRole,
    roomId: p.roomId, x: p.x, z: p.z, r: p.r,
    t: round4(t), distance: round4(distance),
    opacity: g.opacity, heightScale: g.heightScale, guide: g, standingGuide: g,
  };
}

/**
 * getOccludingWalls(camPos, playerPos, floorRef, opts) — 쿼터뷰 카메라→플레이어 시선(XZ 투영)을 가리는
 * 벽 세그먼트와 기둥을 판별하는 순수 헬퍼.
 *   · camPos / playerPos : {x,z} 또는 {x,y,z} 또는 [x,z] (Y 높이는 무시 — 쿼터뷰 수직 장애물 투영)
 *   · opts.rayRadius : 시선 캡슐 반경(기본 OCCLUSION_RAY_RADIUS=0.35 — 플레이어 몸 폭 여유)
 *   · opts.actors : 활성 몹 배열([{id,type,x,z,alive?,active?,hp?}]) — 주면 플레이어 시선과 함께
 *                   몹 시선까지 합산해 가리는 벽/기둥을 'blocks' 대상 목록과 함께 돌려준다.
 *   · opts.walls / opts.pillars : false 로 해당 종류 제외 / opts.activeOnly:false → 비활성 몹도 포함
 * 반환: { floor, id, cam, target, rayLength, rayRadius, occluding, count, occluders[], wallIds[], pillarIds[], cutaway{}, guide, playerBlockedBy[] }
 *   각 occluder = { kind:'wall'|'pillar', id, occluding:true, cutawayRole, facing?, t, distance, opacity, heightScale, guide, blocks[], ... }
 *   — 가까운(카메라 쪽, t 작은) 순으로 정렬. tall_back(북쪽 배경 벽)은 카메라가 남쪽에 있는 기본 자세에서는
 *     선분이 닿지 않아 검출되지 않는다.
 */
export function getOccludingWalls(camPos, playerPos, floorRef, opts = {}) {
  const L = getFloorLayout(floorRef);
  if (!L) return null;
  const cam = toXZPoint(camPos), tgt = toXZPoint(playerPos);
  if (!cam || !tgt || !isNum(cam.x) || !isNum(cam.z) || !isNum(tgt.x) || !isNum(tgt.z)) return null;
  const rayR = isNum(opts.rayRadius) ? Math.max(0, opts.rayRadius) : OCCLUSION_RAY_RADIUS;
  const dx = tgt.x - cam.x, dz = tgt.z - cam.z;
  const len = Math.hypot(dx, dz);
  const map = new Map();
  const addRay = (tx, tz, targetId) => {
    const hits = collectRayOccluders(L, cam.x, cam.z, tx, tz, rayR, opts);
    for (const h of hits) {
      const key = h.kind + ':' + h.ref.id;
      let rec = map.get(key);
      if (!rec) {
        rec = h.kind === 'wall' ? wallOccluderRecord(h.ref, h.t, h.distance) : pillarOccluderRecord(h.ref, h.t, h.distance);
        rec.blocks = [];
        map.set(key, rec);
      }
      if (!rec.blocks.includes(targetId)) rec.blocks.push(targetId);
      if (h.t < rec.t) rec.t = round4(h.t);
      if (h.distance < rec.distance) rec.distance = round4(h.distance);
    }
    return hits.map((h) => h.ref.id);
  };
  const playerBlockedBy = addRay(tgt.x, tgt.z, 'player');
  if (Array.isArray(opts.actors)) {
    const activeOnly = opts.activeOnly !== false;
    for (let i = 0; i < opts.actors.length; i++) {
      const a = opts.actors[i];
      if (!isActiveActor(a, activeOnly)) continue;
      const ax = Number(a.x), az = Number(a.z);
      if (!isNum(ax) || !isNum(az)) continue;
      addRay(ax, az, String(a.id ?? ('actor' + i)));
    }
  }
  const occluders = [...map.values()].sort((a, b) => a.t - b.t || a.distance - b.distance);
  const cutaway = {};
  for (const o of occluders) cutaway[o.id] = { opacity: o.opacity, heightScale: o.heightScale };
  return {
    floor: L.floor, id: L.id,
    cam: { x: round4(cam.x), z: round4(cam.z) }, target: { x: round4(tgt.x), z: round4(tgt.z) },
    rayLength: round4(len), rayRadius: rayR,
    occluding: occluders.length > 0, count: occluders.length, occluders,
    wallIds: occluders.filter((o) => o.kind === 'wall').map((o) => o.id),
    pillarIds: occluders.filter((o) => o.kind === 'pillar').map((o) => o.id),
    playerBlockedBy, cutaway, guide: CUTAWAY_GUIDE,
  };
}

/**
 * getOccludedActors(camPos, playerPos, actors, floorRef, opts) — 플레이어 + 활성 몹마다 카메라→대상 시선의 가림 여부를
 * 판정해, 가려진 몹을 실루엣(X-ray outline) 표시 대상으로, 시선을 가리는 벽/기둥을 컷어웨이 대상으로 집계한다.
 *   · actors : 활성 몬스터 목록([{ id, type?, kind?, x, z, alive?, active?, dead?, hp? }]) — 기본은 활성만 검사
 *   · opts.activeOnly:false → alive:false/active:false 등도 검사 / opts.walls,opts.pillars,opts.rayRadius 공통
 * 반환: { floor, id, cam, player, rayRadius, occluding, playerOccluded, player(OcclusionReport),
 *         actors[OcclusionReport], occludedActors[id], silhouettes[{id,kind,type,x,z,style}],
 *         occluders[], count, cutawayWalls[], cutawayPillars[], cutaway{id:{opacity,heightScale}},
 *         guide, silhouetteGuide }
 */
export function getOccludedActors(camPos, playerPos, actors, floorRef, opts = {}) {
  const L = getFloorLayout(floorRef);
  if (!L) return null;
  const cam = toXZPoint(camPos), pl = toXZPoint(playerPos);
  if (!cam || !pl || !isNum(cam.x) || !isNum(cam.z) || !isNum(pl.x) || !isNum(pl.z)) return null;
  const rayR = isNum(opts.rayRadius) ? Math.max(0, opts.rayRadius) : OCCLUSION_RAY_RADIUS;
  const activeOnly = opts.activeOnly !== false;
  const targets = [{ id: 'player', kind: 'player', type: null, x: pl.x, z: pl.z }];
  const list = Array.isArray(actors) ? actors : [];
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!a || typeof a !== 'object') continue;
    if (!isActiveActor(a, activeOnly)) continue;
    const ax = Number(a.x), az = Number(a.z);
    if (!isNum(ax) || !isNum(az)) continue;
    let kind = typeof a.kind === 'string' ? a.kind : 'monster';
    if (!a.kind && a.type === BOSS_TYPE) kind = 'boss';
    targets.push({ id: String(a.id ?? ('actor' + i)), kind, type: a.type ? String(a.type) : null, x: ax, z: az });
  }
  const map = new Map();
  const reports = [];
  for (const t of targets) {
    const hits = collectRayOccluders(L, cam.x, cam.z, t.x, t.z, rayR, opts);
    for (const h of hits) {
      const key = h.kind + ':' + h.ref.id;
      let rec = map.get(key);
      if (!rec) {
        rec = h.kind === 'wall' ? wallOccluderRecord(h.ref, h.t, h.distance) : pillarOccluderRecord(h.ref, h.t, h.distance);
        rec.blocks = [];
        map.set(key, rec);
      }
      if (!rec.blocks.includes(t.id)) rec.blocks.push(t.id);
      if (h.t < rec.t) rec.t = round4(h.t);
      if (h.distance < rec.distance) rec.distance = round4(h.distance);
    }
    const occluded = hits.length > 0;
    const isPlayer = t.kind === 'player';
    const rep = {
      id: t.id, kind: t.kind, type: t.type || null, x: round4(t.x), z: round4(t.z),
      occluded, silhouette: occluded,
      occluderIds: hits.map((h) => h.ref.id),
      occluders: hits.map((h) => ({
        kind: h.kind, id: h.ref.id, t: round4(h.t), distance: round4(h.distance), cutawayRole: h.ref.cutawayRole,
      })),
    };
    if (occluded && !isPlayer) rep.silhouetteStyle = SILHOUETTE_GUIDE;
    reports.push(rep);
  }
  const occluders = [...map.values()].sort((a, b) => a.t - b.t || a.distance - b.distance);
  const cutaway = {};
  for (const o of occluders) cutaway[o.id] = { opacity: o.opacity, heightScale: o.heightScale };
  const playerReport = reports[0];
  const actorReports = reports.slice(1);
  const occludedMonsters = actorReports.filter((r) => r.occluded);
  const silhouettes = occludedMonsters.map((r) => ({
    id: r.id, kind: r.kind, type: r.type, x: r.x, z: r.z, style: SILHOUETTE_GUIDE,
  }));
  return {
    floor: L.floor, id: L.id,
    cam: { x: round4(cam.x), z: round4(cam.z) }, playerPos: { x: round4(pl.x), z: round4(pl.z) },
    rayRadius: rayR,
    occluding: occluders.length > 0,
    player: playerReport, playerOccluded: playerReport.occluded,
    actors: actorReports,
    occludedActors: occludedMonsters.map((r) => r.id),
    silhouettes,
    occluders, count: occluders.length,
    cutawayWalls: occluders.filter((o) => o.kind === 'wall').map((o) => o.id),
    cutawayPillars: occluders.filter((o) => o.kind === 'pillar').map((o) => o.id),
    cutaway, guide: CUTAWAY_GUIDE, silhouetteGuide: SILHOUETTE_GUIDE,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   5. 연결성(BFS) · 개구부 실측 · 미니맵 변환 · 구역 질의
   ════════════════════════════════════════════════════════════════════════ */
/** BFS 그리드 샘플링 — 입구에서 출발해 반경 radius 원이 통행 가능한 모든 샘플에 도달 가능한지. */
export function checkConnectivity(floorRef, opts = {}) {
  const L = getFloorLayout(floorRef);
  if (!L) return { ok: false, error: 'unknown floor' };
  const step = isNum(opts.step) && opts.step >= 0.2 ? opts.step : 0.5;
  const radius = isNum(opts.radius) && opts.radius >= 0 ? opts.radius : PLAYER_RADIUS;
  const { minX, maxX, minZ, maxZ } = L.bounds;
  const nx = Math.floor((maxX - minX) / step) + 1;
  const nz = Math.floor((maxZ - minZ) / step) + 1;
  const sx = (i) => minX + (i + 0.5) * step;
  const sz = (j) => minZ + (j + 0.5) * step;
  const pass = new Uint8Array(nx * nz);
  let totalPassable = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (isWalkable(L, sx(i), sz(j), radius)) { pass[j * nx + i] = 1; totalPassable += 1; }
  }
  // 입구 시작 샘플: playerStart 최근접 통행 샘플
  const nearestPassable = (x, z) => {
    let best = null;
    const ci = Math.round((x - minX) / step - 0.5), cj = Math.round((z - minZ) / step - 0.5);
    const R = Math.ceil(2.5 / step);
    for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
      const i = ci + di, j = cj + dj;
      if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
      if (!pass[j * nx + i]) continue;
      const d = Math.hypot(sx(i) - x, sz(j) - z);
      if (!best || d < best.d) best = { i, j, idx: j * nx + i, d };
    }
    return best;
  };
  const start = nearestPassable(L.playerStart.x, L.playerStart.z);
  const seen = new Uint8Array(nx * nz);
  let reachableCount = 0;
  if (start) {
    const q = new Int32Array(nx * nz);
    let qh = 0, qt = 0;
    q[qt++] = start.idx; seen[start.idx] = 1; reachableCount = 1;
    while (qh < qt) {
      const cur = q[qh++];
      const ci = cur % nx, cj = (cur - ci) / nx;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = ci + di, nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
        const nidx = nj * nx + ni;
        if (!pass[nidx] || seen[nidx]) continue;
        seen[nidx] = 1; reachableCount += 1; q[qt++] = nidx;
      }
    }
  }
  const inRoom = (r, x, z) => (r.shape === 'rect'
    ? pointInRectInclusive(r, x, z, 1e-9)
    : pointInPolygonInclusive(r.polygon, x, z, 1e-9));
  const roomReports = L.rooms.map((r) => {
    let passable = 0, reachable = 0;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const idx = j * nx + i;
      if (!pass[idx]) continue;
      if (inRoom(r, sx(i), sz(j))) { passable += 1; if (seen[idx]) reachable += 1; }
    }
    const c = nearestPassable(r.x, r.z);
    return {
      id: r.id, name: r.name, passableSamples: passable, reachableSamples: reachable,
      reachable: reachable > 0, centerReachable: !!(c && seen[c.idx]),
    };
  });
  const exitSample = L.exit ? nearestPassable(L.exit.x, L.exit.z) : null;
  const exitReachable = L.exit
    ? !!(exitSample && seen[exitSample.idx] && Math.hypot(sx(exitSample.i) - L.exit.x, sz(exitSample.j) - L.exit.z) <= step * 1.5)
    : true;
  const unreachableRooms = roomReports.filter((r) => !r.reachable).map((r) => r.id);
  const centerUnreachable = roomReports.filter((r) => !r.centerReachable).map((r) => r.id);
  return {
    ok: unreachableRooms.length === 0 && centerUnreachable.length === 0 && exitReachable && totalPassable > 0 && reachableCount === totalPassable,
    step, radius, totalPassable, reachableCount, unreachableSamples: totalPassable - reachableCount,
    startFound: !!start, rooms: roomReports, unreachableRooms, centerUnreachable,
    exit: L.exit ? { id: L.exit.roomId, reachable: exitReachable } : { id: null, reachable: true },
  };
}

/**
 * 아치/문틀의 실제 벽 개구부 폭 실측.
 *  · mount 'wall'   : 아치 선(壁線) 위에서 중심 좌우로 가장 가까운 벽 세그먼트 끝 사이의 빈 구간 폭.
 *  · mount 'corridor': 자유 문틀 — 해당 복도 폭 그대로.
 */
export function measureArchClearance(layoutOrRef, archOrId) {
  const L = getFloorLayout(layoutOrRef);
  if (!L) return null;
  const arch = typeof archOrId === 'string' ? L.arches.find((a) => a.id === archOrId) : archOrId;
  if (!arch) return null;
  const cor = L.corridors.find((c) => c.id === arch.corridorId);
  if (arch.mount === 'corridor') return { archId: arch.id, mount: 'corridor', gap: cor ? cor.width : 0, corridorWidth: cor ? cor.width : 0 };
  const horizontal = arch.orientation === 'x'; // 벽선 z = arch.z, 개구부는 x 축
  let left = -Infinity, right = Infinity;
  for (const w of L.colliders) {
    const wallHorizontal = Math.abs(w.z2 - w.z1) <= EPS;
    if (horizontal !== wallHorizontal) continue;
    const lineCoord = horizontal ? w.z1 : w.x1;
    const archLine = horizontal ? arch.z : arch.x;
    if (Math.abs(lineCoord - archLine) > 0.6) continue;
    const a = horizontal ? Math.min(w.x1, w.x2) : Math.min(w.z1, w.z2);
    const b = horizontal ? Math.max(w.x1, w.x2) : Math.max(w.z1, w.z2);
    const c = horizontal ? arch.x : arch.z;
    if (b <= c + 1e-6) left = Math.max(left, b);
    else if (a >= c - 1e-6) right = Math.min(right, a);
    else return { archId: arch.id, mount: 'wall', gap: 0, blocked: true, corridorWidth: cor ? cor.width : null };
  }
  const gap = right - left;
  return {
    archId: arch.id, mount: 'wall', orientation: arch.orientation,
    gap: round4(Number.isFinite(gap) ? gap : 0), left: round4(left), right: round4(right),
    corridorWidth: cor ? cor.width : null,
    archWidth: arch.width,
  };
}

export function toMinimap(floorRef, x, z) {
  const L = getFloorLayout(floorRef);
  if (!L || !isNum(x) || !isNum(z)) return null;
  const { minX, maxX, minZ, maxZ } = L.bounds;
  const pad = MINIMAP_MARGIN;
  return {
    u: round4(pad + ((x - minX) / (maxX - minX)) * (1 - 2 * pad)),
    v: round4(pad + ((z - minZ) / (maxZ - minZ)) * (1 - 2 * pad)),
  };
}
export function fromMinimap(floorRef, u, v) {
  const L = getFloorLayout(floorRef);
  if (!L || !isNum(u) || !isNum(v)) return null;
  const { minX, maxX, minZ, maxZ } = L.bounds;
  const pad = MINIMAP_MARGIN;
  return {
    x: minX + ((u - pad) / (1 - 2 * pad)) * (maxX - minX),
    z: minZ + ((v - pad) / (1 - 2 * pad)) * (maxZ - minZ),
  };
}
export function getMinimap(floorRef) {
  const L = getFloorLayout(floorRef);
  return L ? L.minimap : null;
}
export function pointInRoom(floorRef, roomId, x, z) {
  const L = getFloorLayout(floorRef);
  if (!L || !isNum(x) || !isNum(z)) return false;
  const r = L._roomById.get(roomId);
  if (!r) return false;
  return r.shape === 'rect' ? pointInRectInclusive(r, x, z, 1e-9) : pointInPolygonInclusive(r.polygon, x, z, 1e-9);
}
export function isInEntrySafeZone(floorRef, x, z, pad = 0) {
  const L = getFloorLayout(floorRef);
  if (!L || !isNum(x) || !isNum(z)) return false;
  const s = L.entrySafeZone;
  const p = isNum(pad) ? pad : 0;
  return x >= s.x1 - p && x <= s.x2 + p && z >= s.z1 - p && z <= s.z2 + p;
}
export function getSpawnPoints(floorRef) {
  const L = getFloorLayout(floorRef);
  return L ? L.spawnPoints : [];
}

/* ════════════════════════════════════════════════════════════════════════
   6. 검증(validateLayout) · 요약 통계
   ════════════════════════════════════════════════════════════════════════ */
export function validateLayout(floorRef) {
  const L = getFloorLayout(floorRef);
  const errors = [];
  if (!L) return { ok: false, errors: ['unknown floor layout'] };
  const push = (m) => { if (errors.length < 200) errors.push(m); };
  const roomById = L._roomById, corById = L._corridorById;

  // 방·복도 기본
  if (L.rooms.length < 3) push('rooms < 3');
  for (const r of L.rooms) {
    if (r.shape === 'rect') {
      if (!(r.w > 0 && r.d > 0)) push(`room ${r.id}: invalid rect`);
    } else if (!(r.polygon && r.polygon.length >= 3)) push(`room ${r.id}: invalid polygon`);
  }
  for (const c of L.corridors) {
    if (!(c.width >= MIN_PASSAGE_WIDTH)) push(`corridor ${c.id}: width ${c.width} < ${MIN_PASSAGE_WIDTH}`);
    if (!(c.points.length >= 2)) push(`corridor ${c.id}: <2 points`);
    for (let i = 0; i < c.points.length - 1; i++) {
      const [ax, az] = c.points[i], [bx, bz] = c.points[i + 1];
      if (!(Math.abs(ax - bx) <= EPS || Math.abs(az - bz) <= EPS)) push(`corridor ${c.id}: non-axis segment`);
      if (Math.hypot(bx - ax, bz - az) <= EPS) push(`corridor ${c.id}: zero-length segment`);
    }
    if (!c.rects.length) push(`corridor ${c.id}: no rects`);
  }

  // 복도 끝단이 방 또는 다른 복도에 접속(매달린 끝 금지)
  const anchoredAt = (x, z, selfId) => {
    for (const r of L.rooms) {
      if (r.shape === 'rect' ? pointInRectInclusive(r, x, z, 0.02) : pointInPolygonInclusive(r.polygon, x, z, 0.02)) return true;
    }
    for (const c of L.corridors) {
      if (c.id === selfId) continue;
      for (const rc of c.rects) if (pointInRectInclusive(rc, x, z, 0.02)) return true;
    }
    return false;
  };
  for (const c of L.corridors) {
    const a = c.points[0], b = c.points[c.points.length - 1];
    if (!anchoredAt(a[0], a[1], c.id)) push(`corridor ${c.id}: start (${a[0]},${a[1]}) dangling`);
    if (!anchoredAt(b[0], b[1], c.id)) push(`corridor ${c.id}: end (${b[0]},${b[1]}) dangling`);
  }

  // 아치 / 문틀
  const archIds = new Set();
  for (const a of L.arches) {
    if (archIds.has(a.id)) push(`arch ${a.id}: duplicate`);
    archIds.add(a.id);
    if (!(a.width >= MIN_ARCH_WIDTH)) push(`arch ${a.id}: width ${a.width} < ${MIN_ARCH_WIDTH}`);
    if (a.orientation !== 'x' && a.orientation !== 'z') push(`arch ${a.id}: bad orientation`);
    const cor = corById.get(a.corridorId);
    if (!cor) push(`arch ${a.id}: unknown corridor ${a.corridorId}`);
    for (const rid of a.rooms) if (!roomById.has(rid)) push(`arch ${a.id}: unknown room ${rid}`);
    const m = measureArchClearance(L, a);
    if (!m || m.gap < MIN_ARCH_WIDTH - 1e-6) push(`arch ${a.id}: clearance ${m && m.gap} < ${MIN_ARCH_WIDTH}`);
    if (m && cor) {
      if (a.mount === 'wall' && Math.abs(m.gap - cor.width) > 0.2) push(`arch ${a.id}: gap ${m.gap} != corridor width ${cor.width}`);
      if (m.gap > a.width + 1e-6) push(`arch ${a.id}: gap ${m.gap} > arch width ${a.width}`);
      if (a.width - m.gap > 1.3) push(`arch ${a.id}: frame overlap ${round4(a.width - m.gap)} too large`);
    }
  }

  // 기둥
  for (const p of L.pillars) {
    const r = roomById.get(p.roomId);
    if (!r) { push(`pillar ${p.id}: unknown room ${p.roomId}`); continue; }
    if (r.shape === 'rect') {
      if (p.x - p.r < r.x1 || p.x + p.r > r.x2 || p.z - p.r < r.z1 || p.z + p.r > r.z2) push(`pillar ${p.id}: outside room ${r.id}`);
    } else if (!pointInPolygonInclusive(r.polygon, p.x, p.z, 0)) push(`pillar ${p.id}: outside polygon room ${r.id}`);
    // 벽 여유
    let minWall = Infinity;
    for (const w of L.colliders) minWall = Math.min(minWall, distPointToSegment(p.x, p.z, w.x1, w.z1, w.x2, w.z2).dist);
    if (minWall - p.r < MIN_PILLAR_WALL_CLEARANCE - 1e-6) push(`pillar ${p.id}: wall clearance ${round4(minWall - p.r)} < ${MIN_PILLAR_WALL_CLEARANCE}`);
  }
  for (let i = 0; i < L.pillars.length; i++) for (let j = i + 1; j < L.pillars.length; j++) {
    const a = L.pillars[i], b = L.pillars[j];
    const gap = Math.hypot(a.x - b.x, a.z - b.z) - a.r - b.r;
    if (gap < -EPS) push(`pillars ${a.id}/${b.id}: overlap`);
    else if (gap < MIN_PILLAR_GAP - 1e-6) push(`pillars ${a.id}/${b.id}: gap ${round4(gap)} < ${MIN_PILLAR_GAP}`);
  }

  // 안전 구역 · 출구 · 시작점
  const sz = L.entrySafeZone;
  if (!sz || !roomById.has(sz.roomId)) push('entrySafeZone: missing room');
  if (!isWalkable(L, L.playerStart.x, L.playerStart.z, PLAYER_RADIUS)) push('playerStart not walkable');
  if (!isInEntrySafeZone(L, L.playerStart.x, L.playerStart.z, 0)) push('playerStart outside entrySafeZone');
  if (L.exit && !isWalkable(L, L.exit.x, L.exit.z, PLAYER_RADIUS)) push('exit not walkable');
  if (L.exit && !L.rooms.some((r) => (r.shape === 'rect' ? pointInRectInclusive(r, L.exit.x, L.exit.z, 0.01) : pointInPolygonInclusive(r.polygon, L.exit.x, L.exit.z, 0.01)))) push('exit outside rooms');

  // 스폰 구역
  const zoneIds = new Set();
  const tierZones = {};
  for (const z of L.spawnZones) {
    if (zoneIds.has(z.id)) push(`spawn zone ${z.id}: duplicate`);
    zoneIds.add(z.id);
    if (!SPAWN_TIERS.includes(z.tier)) push(`spawn zone ${z.id}: bad tier ${z.tier}`);
    tierZones[z.tier] = (tierZones[z.tier] || 0) + 1;
    const q = TIER_QUOTA[z.tier];
    if (q && (z.count < q.min || z.count > q.max)) push(`spawn zone ${z.id}: count ${z.count} out of quota [${q.min},${q.max}]`);
    if (z.count !== z.points.length) push(`spawn zone ${z.id}: count mismatch`);
    const areaRoom = z.roomId ? roomById.get(z.roomId) : null;
    const areaCor = z.corridorId ? corById.get(z.corridorId) : null;
    if (!areaRoom && !areaCor) push(`spawn zone ${z.id}: no room/corridor anchor`);
    for (const pt of z.points) {
      if (!(pt.type in ENEMY_RADIUS)) push(`spawn ${pt.id}: unknown enemy type ${pt.type}`);
      if (!isWalkable(L, pt.x, pt.z, pt.radius + 0.05)) push(`spawn ${pt.id}: not walkable for radius ${pt.radius}`);
      if (isInEntrySafeZone(L, pt.x, pt.z, 0)) push(`spawn ${pt.id}: inside entry safe zone`);
      // 안전 구역 경계 여유
      const ex = Math.max(sz.x1 - pt.x, 0, pt.x - sz.x2), ez = Math.max(sz.z1 - pt.z, 0, pt.z - sz.z2);
      const dSafe = Math.hypot(ex, ez);
      if (dSafe < SPAWN_SAFE_MARGIN - 1e-6) push(`spawn ${pt.id}: ${round4(dSafe)} from safe zone < ${SPAWN_SAFE_MARGIN}`);
      for (const p of L.pillars) {
        const gap = Math.hypot(pt.x - p.x, pt.z - p.z) - p.r - pt.radius;
        if (gap < SPAWN_PILLAR_CLEARANCE - 1e-6) push(`spawn ${pt.id}: pillar ${p.id} clearance ${round4(gap)} < ${SPAWN_PILLAR_CLEARANCE}`);
      }
      for (const a of L.arches) {
        if (Math.hypot(pt.x - a.x, pt.z - a.z) < SPAWN_ARCH_CLEARANCE - 1e-6) push(`spawn ${pt.id}: too close to arch ${a.id}`);
      }
      if (areaRoom) {
        const inside = areaRoom.shape === 'rect' ? pointInRectInclusive(areaRoom, pt.x, pt.z, 1e-9) : pointInPolygonInclusive(areaRoom.polygon, pt.x, pt.z, 1e-9);
        if (!inside) push(`spawn ${pt.id}: outside zone room ${areaRoom.id}`);
      }
      if (areaCor) {
        const inside = areaCor.rects.some((rc) => pointInRectInclusive(rc, pt.x, pt.z, 1e-9));
        if (!inside) push(`spawn ${pt.id}: outside zone corridor ${areaCor.id}`);
      }
      if (z.tier === 'boss' && pt.type === BOSS_TYPE) {
        if (L.bossArena && Math.hypot(pt.x - L.bossArena.bossSpawn.x, pt.z - L.bossArena.bossSpawn.z) > 0.01) push(`spawn ${pt.id}: boss spawn mismatch`);
      }
    }
  }
  if (!tierZones.safe) push('missing safe tier zone');
  if ((tierZones.safe || 0) > 1) push('more than one safe zone');
  for (const z of L.spawnZones) if (z.tier === 'safe' && z.count !== 0) push(`safe zone ${z.id}: count ${z.count} != 0`);
  if (!tierZones.threshold) push('missing threshold tier');
  if (!tierZones.mid) push('missing mid tier');
  if (!tierZones.deep) push('missing deep tier');
  // 기둥 컷어웨이 메타
  for (const p of L.pillars) {
    if (p.cutawayRole !== 'pillar') push(`pillar ${p.id}: cutawayRole != pillar`);
    if (p.cutaway !== PILLAR_CUTAWAY_GUIDE) push(`pillar ${p.id}: cutaway guide mismatch`);
  }
  const bossFloor = !!L.bossArena;
  if (bossFloor) {
    if (!tierZones.boss) push('boss floor missing boss tier zone');
    const bosses = L.spawnPoints.filter((p) => p.type === BOSS_TYPE);
    if (bosses.length !== 1) push(`boss floor: ${bosses.length} bosses (expect 1)`);
  } else {
    if (tierZones.boss) push('non-boss floor has boss tier zone');
    if (L.spawnPoints.some((p) => p.type === BOSS_TYPE)) push('non-boss floor has boss spawn');
  }

  // 벽 세그먼트 법선 검증 — +법선 0.3m 는 보행 영역, -법선 0.3m 는 비보행(void)
  for (const w of L.colliders) {
    if (!(w.len > 0.05)) push(`wall ${w.id}: too short ${w.len}`);
    const nl = Math.hypot(w.nx, w.nz);
    if (Math.abs(nl - 1) > 1e-3) push(`wall ${w.id}: normal not unit ${nl}`);
    // 컷어웨이 메타(facing / cutawayRole / 가이드) 정합
    if (!FACING_DIRS.includes(w.facing)) push(`wall ${w.id}: bad facing ${w.facing}`);
    else if (w.facing !== facingOfNormal(w.nx, w.nz).facing) push(`wall ${w.id}: facing ${w.facing} != normal`);
    if (!(w.facingAngleDeg >= 0 && w.facingAngleDeg <= 360)) push(`wall ${w.id}: facingAngleDeg invalid`);
    const expRole = cutawayRoleOfNormal(w.nz);
    if (w.cutawayRole !== expRole) push(`wall ${w.id}: cutawayRole ${w.cutawayRole} != ${expRole}`);
    if (!w.cutaway || w.cutaway !== CUTAWAY_GUIDE[expRole]) push(`wall ${w.id}: cutaway guide mismatch`);
    if (!(w.cutaway.opacity > 0 && w.cutaway.opacity <= 1) || !(w.cutaway.heightScale > 0 && w.cutaway.heightScale <= 1)) push(`wall ${w.id}: cutaway guide out of range`);
    if (w.cutawayRole === 'tall_back' && w.cutaway.opacity !== 1) push(`wall ${w.id}: tall_back must stay opaque`);
    if (w.cutawayRole === 'low_south' && !(w.cutaway.opacity <= 0.3 && w.cutaway.heightScale <= 0.5)) push(`wall ${w.id}: low_south guide too high`);
    const mx = (w.x1 + w.x2) / 2, mz = (w.z1 + w.z2) / 2;
    if (!insideUnion(L, mx + w.nx * WALL_PROBE, mz + w.nz * WALL_PROBE)) push(`wall ${w.id}: inward probe not walkable`);
    if (insideUnion(L, mx - w.nx * WALL_PROBE, mz - w.nz * WALL_PROBE)) push(`wall ${w.id}: outward probe still walkable`);
  }

  // 보스 아레나 기준
  if (L.bossArena) {
    const ba = L.bossArena, R = BOSS_ARENA_RULES;
    if (ba.sides !== R.sides) push('bossArena: sides');
    if (ba.inradius < R.minInradius - 1e-6) push(`bossArena: inradius ${ba.inradius} < ${R.minInradius}`);
    if (ba.bossWallMargin < R.minBossWallMargin - 1e-6) push(`bossArena: bossWallMargin ${ba.bossWallMargin} < ${R.minBossWallMargin}`);
    const bossR = ENEMY_RADIUS[ba.bossType];
    let minWall = Infinity;
    for (const w of L.colliders) minWall = Math.min(minWall, distPointToSegment(ba.bossSpawn.x, ba.bossSpawn.z, w.x1, w.z1, w.x2, w.z2).dist);
    if (minWall < bossR + R.bossSpawnMinWallGap - 1e-6) push(`bossArena: boss spawn wall gap ${round4(minWall)} < ${bossR + R.bossSpawnMinWallGap}`);
    const pillarInside = L.pillars.filter((p) => pointInPolygonInclusive(ba.vertices, p.x, p.z, 0));
    if (pillarInside.length > R.maxPillarsInside) push('bossArena: pillars inside arena');
    for (let k = 0; k < R.dodgeRingSamples; k++) {
      const a = (k / R.dodgeRingSamples) * TAU;
      const x = ba.center.x + Math.cos(a) * R.dodgeRingRadius, z = ba.center.z + Math.sin(a) * R.dodgeRingRadius;
      if (!isWalkable(L, x, z, PLAYER_RADIUS)) { push(`bossArena: dodge ring blocked at ${round4(x)},${round4(z)}`); break; }
    }
  }

  // 미니맵 [0,1] 정규화
  for (const num of minimapCoordValues(L.minimap)) {
    if (!(num >= 0 && num <= 1)) { push(`minimap: out of [0,1]: ${num}`); break; }
  }
  return { ok: errors.length === 0, floor: L.floor, id: L.id, errors };
}

export function validateAllLayouts() {
  const results = FLOOR_LAYOUTS.map((L) => validateLayout(L));
  return { ok: results.every((r) => r.ok), results };
}

/** 미니맵 객체의 모든 좌표성 숫자(u,v,ru,rv,x1,y1,x2,y2,widthU,widthV,radiusU,radiusV)열거 */
export function minimapCoordValues(mm) {
  const out = [];
  if (!mm) return out;
  const walk = (o, key) => {
    if (typeof o === 'number') { if (key && /^(u|v|ru|rv|x1|y1|x2|y2|widthU|widthV|radiusU|radiusV)$/.test(key)) out.push(o); return; }
    if (Array.isArray(o)) { for (const v of o) walk(v, key); return; }
    if (o && typeof o === 'object') for (const k of Object.keys(o)) walk(o[k], k);
  };
  walk(mm, null);
  return out;
}

export function describeLayoutStats() {
  return FLOOR_LAYOUTS.map((L) => ({
    floor: L.floor, id: L.id, name: L.name,
    width: L.bounds.width, depth: L.bounds.depth,
    rooms: L.rooms.length, corridors: L.corridors.length, pillars: L.pillars.length,
    arches: L.arches.length, walls: L.colliders.length,
    spawnZones: L.spawnZones.length, spawns: L.totalSpawns,
    spawnByTier: { ...L.stats.spawnByTier }, spawnByType: { ...L.stats.spawnByType },
    walkableArea: L.stats.walkableArea,
    bossArena: L.bossArena ? {
      center: { ...L.bossArena.center }, circumradius: L.bossArena.circumradius, inradius: L.bossArena.inradius,
      bossWallMargin: L.bossArena.bossWallMargin, dodgeRingRadius: L.bossArena.dodgeRingRadius,
    } : null,
  }));
}

export default {
  MODULE_ID, MODULE_VERSION, FLOOR_IDS, FLOOR_LAYOUTS, getFloorLayout,
  isWalkable, resolveCircleCollision, checkConnectivity, validateLayout, validateAllLayouts,
  measureArchClearance, toMinimap, fromMinimap, getMinimap, pointInRoom, isInEntrySafeZone,
  getSpawnPoints, describeLayoutStats, getOccludingWalls, getOccludedActors,
  CUTAWAY_ROLES, CUTAWAY_GUIDE, OCCLUSION_CUTAWAY_GUIDE, PILLAR_CUTAWAY_GUIDE, SILHOUETTE_GUIDE, OCCLUSION_RAY_RADIUS,
};
