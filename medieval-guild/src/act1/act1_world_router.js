/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — 단일 월드 라우터 act1_world_router.js (v1.0.0)
 *   고향 마을(PR #803) · 여관 3D 실내(PR #769) · 촌장집 · 동쪽 사냥터 3구역(PR #804) ·
 *   비정형 던전 3종(PR #781/#787) · 우물 지하 비밀 수로(act1_well_secret_darkengine.js) 를
 *   act1.html 한 화면에서 seamless 하게 넘나들기 위한
 *   "장소 노드 그래프 + 전환 단일 파이프라인 + 세이브/복원 직렬화" 순수 모듈.
 *
 *   · 신규 파일 — 기존 act1.html · act1_hometown_darkengine.js · act1_east_field_darkengine.js ·
 *     act1_inn_interior_darkengine.js · act1_dungeons_darkengine.js · src/act2/* 0줄 수정.
 *   · ESM 모듈 — THREE 의존 0 · DOM 의존 0 (localStorage 는 try/catch + 주입 가능) · Math.random 0.
 *   · 전환 단일 파이프라인 transitionTo(zoneId, spawnTag):
 *       ① 페이드 아웃 훅 → ② BGM 8곡 자동 매칭(크로스페이드 키) → ③ 평화 구역 직립 대기 플래그 →
 *       ④ 안전지대(몬스터 진입/공격 차단) 플래그 → ⑤ 스폰 좌표/방향 정합성 → ⑥ 페이드 인 훅.
 *   · 전체 지도 v4 1:1 방위 계약(ACT1_MAP_V4 · verifyMapContract):
 *       v4 지도 남서 고향 마을 — 마을 동쪽 문(+X) → 동쪽 사냥터 서쪽 입구(+X 진입) →
 *       초원 → 소나무 숲 언덕 → 낡은 망루 폐허(−→+X 진행) → 아르덴 성.
 *       던전 3종 입구는 사냥터 북쪽(−Z). 절대 동서가 엇갈리지 않는다.
 *   · 마을 귀환 포탈(town_portal_return): 사냥터·던전 어디서든 마을 광장 복귀.
 *       떠나기 직전 위치를 기억 → 재진입 spawnTag 'portal_return' → 포탈 앞 복귀.
 *       (archive/v93-legacy/src/town_portal_return.js 상태기계의 onReturnToVillage payload 를 그대로 받는다)
 *   · 세이브/복원: serializeState() / hydrateState() — 깨진 데이터·알 수 없는 존 ID → village 폴백.
 *   · QA: qa/test_act1_world_router.mjs
 *
 *   값 출처(단일 기준표):
 *     · 고향 마을  — act1_hometown_darkengine.js : SPAWNS · VILLAGE_SAFE_ZONE · PALISADE · COLLISION · LAYOUT
 *     · 여관      — act1_inn_interior_darkengine.js : ANCHORS · REST_ZONE · DOOR_EXIT · ROOM
 *     · 촌장집    — act1_chief_house_darkengine.js : ANCHORS · ROOM / act1_config.js CHIEF_HOUSE.exit
 *     · 오두막    — act1_cabin_interior_darkengine.js : ANCHORS · ROOM / act1_config.js WORLD.cabin
 *     · 동쪽 사냥터 — act1_east_field_darkengine.js : SPAWNS · PORTAL · ZONES · TERRAIN · VILLAGE_SAFE_X
 *     · 던전 3종  — act1_dungeons_darkengine.js : SPAWNS · PORTAL · COLLISION.bounds · DUNGEON_META
 *     · BGM 8곡  — act1_audio.js : TRACKS(8곡) · CROSSFADE_SEC 1.4
 *     · 전체 지도 v4 — darksalt-full-world-map-v4.png (남서 고향 마을 · 동쪽 사냥터 · 북쪽 던전 · 아르덴 성)
 * ========================================================================== */

export const MODULE_ID = 'act1_world_router';
export const MODULE_VERSION = '1.0.0';
export const ROUTER_VERSION = 1;

/** localStorage 세이브 키 (hydrateWorldState 가 'unknown zone' → village 폴백) */
export const STORAGE_KEY = 'act1_world_router_state_v1';
/** 마을 귀환 포탈 상태기계 출처(무수정 재사용) */
export const TOWN_PORTAL_SOURCE = 'archive/v93-legacy/src/town_portal_return.js';
/** 마을 광장 복귀 스폰 태그 */
export const TOWN_PORTAL_ARRIVAL = 'town_portal_return';
/** 마을 귀환 포탈로 떠났던 장소에 포탈 앞으로 다시 들어갈 때의 스폰 태그 */
export const PORTAL_RETURN_TAG = 'portal_return';

/** 페이드 훅 길이(ms) — ①페이드 아웃 · ⑥페이드 인 */
export const FADE = Object.freeze({ outMs: 240, inMs: 320 });
/** BGM 크로스페이드(ms) — act1_audio.js CROSSFADE_SEC 1.4 와 동일 */
export const CROSSFADE_MS = 1400;
/** 좌표 정합 비교 여유 */
export const POS_EPS = 1e-6;

/* ═══════════════════════════════════════════════════════════════════════════
   1. BGM 8곡 — act1_audio.js TRACKS 와 1:1 (파일명·라벨·기본 볼륨 동일)
   ═══════════════════════════════════════════════════════════════════════════ */
export const BGM_TRACKS = Object.freeze(['village', 'village-night', 'inn', 'field', 'dungeon1', 'dungeon2', 'dungeon3', 'boss', 'sunset-road', 'gate-hill']);

export const BGM = Object.freeze({
  'village': Object.freeze({ id: 'village', file: 'bgm-act1-village.mp3', path: 'assets/audio/bgm-act1-village.mp3', label: '작은 고향 마을 · 낮', gain: 0.42 }),
  'village-night': Object.freeze({ id: 'village-night', file: 'bgm-act1-village-night.mp3', path: 'assets/audio/bgm-act1-village-night.mp3', label: '작은 고향 마을 · 밤', gain: 0.42 }),
  'inn': Object.freeze({ id: 'inn', file: 'bgm-act1-inn.mp3', path: 'assets/audio/bgm-act1-inn.mp3', label: '고향 여관 「잿빛 멧돼지」', gain: 0.42 }),
  'field': Object.freeze({ id: 'field', file: 'bgm-act1-field.mp3', path: 'assets/audio/bgm-act1-field.mp3', label: '초보 사냥터', gain: 0.40 }),
  'dungeon1': Object.freeze({ id: 'dungeon1', file: 'bgm-dungeon1-wolf-den.mp3', path: 'assets/audio/bgm-dungeon1-wolf-den.mp3', label: '버려진 늑대 굴', gain: 0.42 }),
  'dungeon2': Object.freeze({ id: 'dungeon2', file: 'bgm-dungeon2-ore-vein.mp3', path: 'assets/audio/bgm-dungeon2-ore-vein.mp3', label: '숨겨진 광맥 굴', gain: 0.42 }),
  'dungeon3': Object.freeze({ id: 'dungeon3', file: 'bgm-dungeon3-crypt.mp3', path: 'assets/audio/bgm-dungeon3-crypt.mp3', label: '잊혀진 지하 묘지', gain: 0.42 }),
  'boss': Object.freeze({ id: 'boss', file: 'bgm-boss-scout-captain.mp3', path: 'assets/audio/bgm-boss-scout-captain.mp3', label: '정찰대장 — 보스전', gain: 0.50 }),
  /* 2026-12-28 — 1→2막 연결 가도 전용 프로시저럴 BGM 2곡 (파일 0바이트 · act1_audio.js Web Audio 실시간 합성) */
  'sunset-road': Object.freeze({ id: 'sunset-road', file: null, path: null, procedural: true, label: '① 노을 가도 — 황혼의 여정', gain: 0.42 }),
  'gate-hill': Object.freeze({ id: 'gate-hill', file: null, path: null, procedural: true, label: '② 성문 언덕길 — 아덴으로 차오르는 웅장함', gain: 0.44 })
});

/* ═══════════════════════════════════════════════════════════════════════════
   2. 고향 마을 목책 안전지대 — act1_hometown_darkengine.js VILLAGE_SAFE_ZONE 1:1 복제
      (좌표·반경·굽이·문 4곳 통로가 모듈 값과 같아야 한다 — QA 가 격자 비교)
   ═══════════════════════════════════════════════════════════════════════════ */
export const VILLAGE_SAFE_AREA = Object.freeze({
  type: 'palisade',
  label: '고향 마을 목책 안전지대',
  cx: 0, cz: -0.5, rx: 19.5, rz: 18.5,
  bulge: Object.freeze({ phi: 0.58, half: 0.26, amount: 4.6 }),   // 남동 잡화점 채마밭 바깥 굽이
  gateDepth: 2.6,
  gates: Object.freeze({
    east: Object.freeze({ x: 19.2301686298415, z: 2.5669594240622247, dirX: 0.9875195605548709, dirZ: 0.1574964047891717, halfW: 2.15, style: 'main' }),
    cabin: Object.freeze({ x: -15.391443686520507, z: 10.859029010851373, dirX: -0.8046071056308495, dirZ: 0.5938075492685716, halfW: 1.45, style: 'cabin' }),
    north: Object.freeze({ x: 2.8958436144224833, z: -18.794866204563004, dirX: 0.15634079481370303, dirZ: -0.987703171948445, halfW: 1.55, style: 'minor' }),
    south: Object.freeze({ x: -1.6921671848991537, z: 17.93021228681755, dirX: -0.09143028210529104, dirZ: 0.9958114799067879, halfW: 1.55, style: 'minor' })
  })
});

/* ═══════════════════════════════════════════════════════════════════════════
   3. 전체 지도 v4 — 1:1 방위·동선 계약
      v4 지도 이미지: 남서 구석 = 아버지 오두막 → 고향 마을(밀밭·풍차) → 붉은 순례길이
      동쪽(+X)으로 이어져 동쪽 사냥터(초원 → 소나무 숲 언덕 → 낡은 망루 폐허)를 지나
      아르덴 성으로 향한다. 던전 3종(늑대 굴·광맥 굴·지하 묘지)은 사냥터 북쪽(−Z) 산자락.
      좌표계: 로컬 1유닛 = 1m · +X = 동쪽(지도 오른쪽) · −Z = 북쪽(지도 위) · 0 yaw = +Z(남쪽)
   ═══════════════════════════════════════════════════════════════════════════ */
export const ACT1_MAP_V4 = Object.freeze({
  version: 'v4',
  source: 'downloads/darksalt-full-world-map-v4.png',
  principle: '필드·스토리·전체지도 1:1 일치 절대 원칙',
  axes: Object.freeze({ east: '+X', west: '-X', north: '-Z', south: '+Z' }),
  storyOrder: Object.freeze(['cabin', 'village', 'east_field', 'arden_castle']),
  subZoneOrder: Object.freeze(['meadow', 'pinehill', 'watchtower']),
  /** 1→2막 연결 가도 2필드 — notes/darksalt-world-coords.md 좌표표 정합 (단일 월드 좌표 (X,Z,Y)) */
  roadOrder: Object.freeze(['east_field', 'sunset_road', 'gate_hill_road', 'arden_outer']),
  worldCoords: Object.freeze({
    sunset_road: Object.freeze({ X: 4, Z: 0, Y: 0 }),
    gate_hill_road: Object.freeze({ X: 5, Z: 0, Y: 0.5 }),
    arden_outer: Object.freeze({ X: 6, Z: 0, Y: 0 })
  }),
  placement: Object.freeze({
    cabin: Object.freeze({ side: 'southwest', note: '고향 마을 서쪽 외곽 — 아버지의 오두막 (v4 지도 남서 구석)' }),
    village: Object.freeze({ side: 'southwest', note: '고향 마을 — 밀밭·풍차와 함께 v4 지도 남서' }),
    well_secret: Object.freeze({ side: 'village-underground', note: '마을 광장 우물 아래 — 우물 사다리와 여관 지하창고 비밀 계단이 만나는 지하 비밀 수로 · 깊숙한 철문 → 지하 묘지 직통' }),
    inn: Object.freeze({ side: 'village-northwest', note: '마을 광장 북서쪽 — 여관 「잿빛 멧돼지」 실내' }),
    chief_house: Object.freeze({ side: 'village-north', note: '마을 광장 북쪽 — 촌장집 실내' }),
    east_field: Object.freeze({ side: 'east', note: '마을 동쪽 문 밖 +X — 초원 → 소나무 숲 언덕 → 낡은 망루 폐허, 아르덴 성으로 이어지는 순례길' }),
    sunset_road: Object.freeze({ side: 'east', note: '낡은 망루(+3,0,0) 동쪽 너머 (+4,0,0) — 부서진 교역 마차 · 전령의 흔적 · 개울이 강줄기로 합류' }),
    gate_hill_road: Object.freeze({ side: 'east', note: '노을 가도 동쪽 (+5,0,0→+0.5) — 완만한 돌길 언덕 · 남쪽 아래 강줄기 · 원경 아덴 내성/대성당 · 성문(경비병 통제 → 2막 act2_arden.html)' }),
    arden_outer: Object.freeze({ side: 'east', note: '아덴 외성 대도시 (+6,0,0) — 성문 너머 2막 페이지 act2_arden.html (경비병 대화 → 구경하기/들어가기)' }),
    dungeon_wolf: Object.freeze({ side: 'north', note: '사냥터 북쪽 — 소나무 숲 언덕 뒤편(늑대 굴 입구 62, −22)' }),
    dungeon_ore: Object.freeze({ side: 'north', note: '사냥터 북쪽 — 망루 폐허 서북 능선(광맥 굴 입구 98, −20)' }),
    dungeon_crypt: Object.freeze({ side: 'north', note: '사냥터 북쪽 — 망루 폐허 북동 능선(지하 묘지 입구 128, −18)' })
  }),
  village: Object.freeze({
    plaza: Object.freeze({ x: 0, z: 0.5 }),
    eastGate: Object.freeze({ x: 19.2301686298415, z: 2.5669594240622247, dirX: 0.9875195605548709, dirZ: 0.1574964047891717 }),
    cabinExterior: Object.freeze({ x: -24.4, z: 16.0 }),
    cabinDoor: Object.freeze({ x: -19.3, z: 16.0 }),
    inn: Object.freeze({ x: -8.6, z: -9.2 }),
    chiefHouse: Object.freeze({ x: 2.4, z: -14.2 })
  }),
  field: Object.freeze({
    westGate: Object.freeze({ x: 1.6, z: 1.4 }),
    zones: Object.freeze({
      meadow: Object.freeze({ xMin: 2, xMax: 46, centerX: 24 }),
      pinehill: Object.freeze({ xMin: 46, xMax: 92, centerX: 69 }),
      watchtower: Object.freeze({ xMin: 92, xMax: 134, centerX: 114 })
    }),
    tower: Object.freeze({ x: 122.4, z: -2.4 })
  }),
  caveEntrances: Object.freeze({
    dungeon_wolf: Object.freeze({ x: 62, z: -22 }),
    dungeon_ore: Object.freeze({ x: 98, z: -20 }),
    dungeon_crypt: Object.freeze({ x: 128, z: -18 })
  }),
  /** 1:1 방위 계약의 핵심 두 전환 — 마을 동쪽 문 → 사냥터 서쪽 입구(+X 진입) / 그 반대(−X 복귀) */
  transitions: Object.freeze({
    village_to_field: Object.freeze({ from: 'village', via: 'east_gate', to: 'east_field', spawnTag: 'fromVillage', axis: '+X', facing: Math.PI / 2 }),
    field_to_village: Object.freeze({ from: 'east_field', via: 'west_gate', to: 'village', spawnTag: 'fromField', axis: '-X', facing: -Math.PI / 2 })
  })
});

/* ═══════════════════════════════════════════════════════════════════════════
   4. 장소 노드 그래프 (ACT1_ZONES)
      필수 7노드: cabin · village · inn · east_field · dungeon_wolf · dungeon_ore · dungeon_crypt
      추가 1노드: chief_house — 기존 act1.html 촌장집 실내(PR #762/#777) seamless 편입
      각 노드: kind · sceneKey · module · bgm · peace(평화 구역 직립 대기) · safe(안전지대) ·
              bounds · spawns(태그→{x,y,z,yaw}) · links(양방향) · returnPortal(사냥터·던전만)
   ═══════════════════════════════════════════════════════════════════════════ */
export const ACT1_ZONES = {

  /* ── 아버지의 오두막 (실내 · 시작 장소) — act1_cabin_interior_darkengine.js ── */
  cabin: {
    id: 'cabin',
    name: '외진 오두막',
    sub: '아버지가 남긴 집 — 등불 하나가 켜져 있다',
    kind: 'interior',
    sceneKey: 'cabin',
    module: 'src/act1/act1_cabin_interior_darkengine.js',
    mapSide: 'southwest',
    bgm: 'village', bgmNight: 'village-night', dayNight: true, bossBgm: null,
    peace: true, safe: true,
    safeArea: { type: 'interior' },
    bounds: { minX: -3.06, maxX: 3.06, minZ: -2.57, maxZ: 2.57 },   // ROOM.inner
    spawns: {
      default: { x: -0.25, y: 0, z: 1.55, yaw: Math.PI, label: '오두막 실내 기본 — 상자(−Z) 쪽을 바라봄' },   // ANCHORS.spawn
      fromVillage: { x: -0.25, y: 0, z: 1.55, yaw: Math.PI, label: '마을에서 들어온 실내 자리' },               // ANCHORS.spawn
      wake: { x: 1.20, y: 0, z: 0.00, yaw: -1.94, label: '오프닝 침대 기상 클로즈업' },                        // act1_config WORLD.cabin.wake
      chestReturn: { x: -0.88, y: 0, z: -0.42, yaw: 2.476, label: '회상 후 상자 앞 복귀' }                         // act1_config WORLD.cabin.chestReturn
    },
    links: [
      { id: 'cabin_door', to: 'village', arrive: 'fromCabin', label: '오두막 문 → 마을 흙길', via: 'door', direction: 'east' }
    ],
    returnPortal: null
  },

  /* ── 작은 고향 마을 (야외 · 안전지대) — act1_hometown_darkengine.js ── */
  village: {
    id: 'village',
    name: '작은 고향 마을',
    sub: '목책 안쪽 광장 — 등불이 꺼지지 않는 안전지대',
    kind: 'village',
    sceneKey: 'hometown',
    module: 'src/act1/act1_hometown_darkengine.js',
    mapSide: 'southwest',
    bgm: 'village', bgmNight: 'village-night', dayNight: true, bossBgm: null,
    peace: true, safe: true,
    safeArea: VILLAGE_SAFE_AREA,
    bounds: { minX: -54, maxX: 46, minZ: -42, maxZ: 40 },            // COLLISION.bounds
    spawns: {
      default: { x: 0.0, y: 0.03, z: 4.2, yaw: Math.PI, label: '마을 광장 남쪽 입구 — 모닥불을 바라보며 북쪽' },   // SPAWNS.squareCenter
      fromCabin: { x: -19.3, y: 0, z: 16.0, yaw: Math.PI / 2, label: '오두막 문밖 — 동쪽(+X) 마을 길로' },        // SPAWNS.cabinDoor
      fromInn: { x: -4.85, y: 0, z: -4.97, yaw: 0.7254, label: '여관 문 앞 — 광장을 바라봄' },                 // 여관 충돌체 r4.9 밖 0.75m
      fromChief: { x: 1.86, y: 0, z: -10.19, yaw: -0.134, label: '촌장집 문밖' },                                // act1_config CHIEF_HOUSE.exit
      fromField: { x: 17.0, y: 0.12556959903880965, z: 2.3, yaw: -Math.PI / 2, label: '동쪽 문 안쪽 — 마을(−X)을 바라봄' },   // SPAWNS.fieldExit
      town_portal_return: { x: 0.0, y: 0.03, z: 4.2, yaw: Math.PI, label: '마을 광장 복귀 — 귀환 포탈 도착지' },
      forge: { x: 6.0, y: 0, z: -5.3, yaw: 2.34, label: '대장간 앞 빈터' },                                      // SPAWNS.forge
      /* 우물 지하 비밀 수로에서 사다리를 타고 올라온 자리 — 우물 충돌체(원) 밖 동쪽 2.2m */
      fromWell: { x: -3.3, y: 0, z: 0.8, yaw: -Math.PI / 2, label: '광장 우물 앞 — 우물 사다리에서 올라온 자리' },
      /* #65 (2026-12-28) — 거점 고정 이동 포탈(동쪽 사이드 9.4,-1.0) 앞 귀환 자리 · 개인 귀환 포탈(서쪽 사이드 -9.8,0.3) 앞 자리 */
      waypoint: { x: 7.42, y: 0.03, z: -0.68, yaw: 1.729, label: '이동 포탈 앞 — 동쪽 사이드 (고향 마을)' },
      personal_portal: { x: -7.80, y: 0.03, z: 0.34, yaw: -1.592, label: '개인 귀환 포탈 앞 — 광장 서쪽 빈자리' }
    },
    links: [
      { id: 'to_cabin', to: 'cabin', arrive: 'fromVillage', label: '아버지의 오두막', via: 'cabin_gate', direction: 'west' },
      { id: 'to_inn', to: 'inn', arrive: 'fromVillage', label: '여관 「잿빛 멧돼지」', via: 'inn_door', direction: 'northwest' },
      { id: 'to_chief_house', to: 'chief_house', arrive: 'fromVillage', label: '촌장집', via: 'chief_door', direction: 'north' },
      { id: 'to_east_field', to: 'east_field', arrive: 'fromVillage', label: '동쪽 사냥터 (동쪽 문)', via: 'east_gate', direction: 'east' },
      { id: 'well_ladder', to: 'well_secret', arrive: 'fromWellLadder', label: '광장 우물 사다리 → 우물 지하 비밀 수로', via: 'well_ladder', direction: 'down' }
    ],
    returnPortal: null
  },

  /* ── 여관 「잿빛 멧돼지」 3D 실내 · 2층 다락 — act1_inn_interior_darkengine.js ── */
  inn: {
    id: 'inn',
    name: '여관 「잿빛 멧돼지」',
    sub: '강돌 벽난로 · 긴 참나무 바 · 2층 다락 침대에서 푹 쉬기',
    kind: 'interior',
    sceneKey: 'inn',
    module: 'src/act1/act1_inn_interior_darkengine.js',
    mapSide: 'village-northwest',
    bgm: 'inn', bgmNight: null, dayNight: false, bossBgm: null,
    peace: true, safe: true,
    safeArea: { type: 'interior' },
    bounds: { minX: -5.05, maxX: 5.05, minZ: -4.05, maxZ: 4.05 },   // ROOM.inner
    spawns: {
      default: { x: 1.40, y: 0, z: 3.50, yaw: Math.PI, label: '여관 문 안쪽 — 홀을 바라봄' },                 // ANCHORS.spawn · SPAWN_POINT
      fromVillage: { x: 1.40, y: 0, z: 3.50, yaw: Math.PI, label: '마을에서 들어온 문 안쪽' },                // ANCHORS.spawn
      rest: { x: 1.95, y: 2.80, z: -1.55, yaw: Math.PI, label: '2층 다락 침대 앞 — 푹 쉬기' },               // REST_ZONE
      /* 지하창고 비밀 계단에서 올라온 자리 — 1층 남동쪽 지하창고 해치 앞 */
      fromBasement: { x: 2.55, y: 0, z: 2.95, yaw: Math.PI, label: '여관 1층 지하창고 해치 앞 — 홀을 바라봄' }
    },
    links: [
      { id: 'inn_door', to: 'village', arrive: 'fromInn', label: '여관 출입구 → 마을', via: 'door', direction: 'southeast' },
      { id: 'inn_secret_stairs', to: 'well_secret', arrive: 'fromInnStairs', label: '지하창고 비밀 계단 → 우물 지하 비밀 수로', via: 'secret_stairs', direction: 'down' }
    ],
    returnPortal: null
  },

  /* ── 촌장집 (촌장의 서재 · 실내) — act1_chief_house_darkengine.js ── */
  chief_house: {
    id: 'chief_house',
    name: '촌장집',
    sub: '촌장의 서재 — 아덴 지도와 봉랍 편지',
    kind: 'interior',
    sceneKey: 'chief_house',
    module: 'src/act1/act1_chief_house_darkengine.js',
    mapSide: 'village-north',
    bgm: 'village', bgmNight: 'village-night', dayNight: true, bossBgm: null,
    peace: true, safe: true,
    safeArea: { type: 'interior' },
    bounds: { minX: -3.80, maxX: 3.80, minZ: -3.20, maxZ: 3.20 },   // ROOM.inner
    spawns: {
      default: { x: 2.82, y: 0, z: 1.52, yaw: -2.59, label: '촌장집 문 안쪽 — 서재를 바라봄' },                 // ANCHORS.spawn
      fromVillage: { x: 2.82, y: 0, z: 1.52, yaw: -2.59, label: '마을에서 들어온 문 안쪽' }                     // ANCHORS.spawn
    },
    links: [
      { id: 'chief_door', to: 'village', arrive: 'fromChief', label: '촌장집 문 → 마을', via: 'door', direction: 'south' }
    ],
    returnPortal: null
  },

  /* ── 동쪽 초보 사냥터 1~3구역 (야외 필드) — act1_east_field_darkengine.js ── */
  east_field: {
    id: 'east_field',
    name: '동쪽 초보 사냥터',
    sub: '초원 입구 → 소나무 숲 언덕 → 낡은 망루 폐허',
    kind: 'field',
    sceneKey: 'east_field',
    module: 'src/act1/act1_east_field_darkengine.js',
    mapSide: 'east',
    bgm: 'field', bgmNight: null, dayNight: false, bossBgm: 'boss',
    peace: false, safe: false,
    safeArea: {
      type: 'field',
      safeLineX: 5.0,                        // VILLAGE_SAFE_X — 이 선 서쪽은 마을 안전구역
      camps: [
        { id: 'safe_camp', label: '모닥불 야영지 · 등불 안전지대', x: 68.6, z: -3.4, r: 7.4 }   // ZONES.pinehill.safeZone
      ]
    },
    subZones: [
      { id: 'meadow', index: 1, name: '초원 입구', lv: [1, 3], xMin: 2, xMax: 46, center: { x: 24, z: 2.5 } },
      { id: 'pinehill', index: 2, name: '소나무 숲 언덕', lv: [4, 7], xMin: 46, xMax: 92, center: { x: 69, z: 1.0 } },
      { id: 'watchtower', index: 3, name: '낡은 망루 폐허', lv: [8, 10], xMin: 92, xMax: 134, center: { x: 114, z: 1.0 }, boss: { id: 'scout_captain', name: '정찰대장', x: 109.8, z: 1.4 } }
    ],
    bounds: { minX: -9, maxX: 147, minZ: -62, maxZ: 62 },            // TERRAIN
    spawns: {
      default: { x: 4.2, y: 0.08003315218920812, z: 1.5, yaw: Math.PI / 2, label: '서쪽 입구 — 동쪽(+X) 사냥터 안쪽을 바라봄' },
      fromVillage: { x: 4.2, y: 0.08003315218920812, z: 1.5, yaw: Math.PI / 2, label: '마을 동쪽 문에서 들어온 서쪽 입구(+X)' },
      fromDungeon_wolf: { x: 62.0, y: 4.481372891009082, z: -20.2, yaw: 0, label: '버려진 늑대 굴 입구 앞 — 남쪽(+Z) 필드를 바라봄' },
      fromDungeon_ore: { x: 98.0, y: 6.975522788847617, z: -18.2, yaw: 0, label: '숨겨진 광맥 굴 입구 앞 — 남쪽(+Z) 필드를 바라봄' },
      fromDungeon_crypt: { x: 128.0, y: 8.356755640339731, z: -16.2, yaw: 0, label: '잊혀진 지하 묘지 입구 앞 — 남쪽(+Z) 필드를 바라봄' },
      /* 2026-12-28 — 노을 가도(+4,0,0) 서쪽 출구에서 망루 동쪽으로 들어선 자리 (+X 경계 133 · 망루 122.4 충돌체 밖) */
      fromSunsetRoad: { x: 129.2, y: 9.298, z: 1.5, yaw: -Math.PI / 2, label: '노을 가도에서 돌아온 망루 동쪽 길 — 서쪽(−X) 망루를 바라봄' },
      portal_return: { x: 9.4, y: 0.13221449574433985, z: 5.5, yaw: Math.PI, label: '마을 복귀 포탈 앞 — 재진입 시 포탈 복귀' },   // PORTAL.approach
      safeCampRespawn: { x: 68.6, y: 4.568823592965868, z: -1.4, yaw: 2.0707963267948966, label: '모닥불 야영지 안전지대 부활점' },  // SPAWNS.safeCampRespawn
      zone3Approach: { x: 96.0, y: 7.168583070775754, z: 1.0, yaw: Math.PI / 2, label: '3구역 망루 폐허 진입로 — 동쪽(+X)' },
      /* #65 — 동쪽 망루 거점 이동 포탈(망루 남동 사이드 124.5, 9.0) 앞 도착 자리 */
      waypoint: { x: 123.44, y: 9.849, z: 7.31, yaw: 0.559, label: '이동 포탈 앞 — 동쪽 망루 남동 사이드', portalX: 124.5, portalZ: 9.0 },
      boss: { x: 109.8, y: 9.448949243615223, z: 1.4, yaw: -1.4107963267948966, label: '정찰대장 결전장(보스 앵커 — 플레이어 스폰 아님)' }   // SPAWNS.boss
    },
    links: [
      { id: 'west_gate', to: 'village', arrive: 'fromField', label: '서쪽 문 → 마을', via: 'west_gate', direction: 'west' },
      { id: 'east_road', to: 'sunset_road', arrive: 'fromWatchtower', label: '동쪽 가도 → 노을 가도', via: 'east_road', direction: 'east' },
      { id: 'cave_wolf', to: 'dungeon_wolf', arrive: 'fromField', label: '버려진 늑대 굴 입구', via: 'cave', direction: 'north', entrance: { x: 62, z: -22 } },
      { id: 'cave_ore', to: 'dungeon_ore', arrive: 'fromField', label: '숨겨진 광맥 굴 입구', via: 'cave', direction: 'north', entrance: { x: 98, z: -20 } },
      { id: 'cave_crypt', to: 'dungeon_crypt', arrive: 'fromField', label: '잊혀진 지하 묘지 입구', via: 'cave', direction: 'north', entrance: { x: 128, z: -18 } }
    ],
    returnPortal: {
      id: 'east_field_town_portal', to: 'village', arrive: TOWN_PORTAL_ARRIVAL, source: TOWN_PORTAL_SOURCE,
      encounterId: 'east-field-return', portalId: null, x: 9.4, z: 3.5, entryRadius: 1.5, approach: 'portal_return', requiresBossDefeat: false
    }
  },

  /* ── 버려진 늑대 굴 — act1_dungeons_darkengine.js (dungeonId wolf_den) ── */
  dungeon_wolf: {
    id: 'dungeon_wolf',
    dungeonId: 'wolf_den',
    name: '버려진 늑대 굴',
    sub: '천장 채광 구멍 · 지하 개울 · 뿌리 아치 — 우두머리 들개 「잿빛 송곳니」',
    kind: 'dungeon',
    sceneKey: 'dungeons:wolf_den',
    module: 'src/act1/act1_dungeons_darkengine.js',
    mapSide: 'north',
    bgm: 'dungeon1', bgmNight: null, dayNight: false, bossBgm: 'boss',
    peace: false, safe: false,
    safeArea: null,
    bounds: { minX: -25.6, maxX: 9.2, minZ: -33.8, maxZ: 14.6 },     // COLLISION.wolf_den.bounds
    spawns: {
      default: { x: 0.2, y: -0.009431629496197677, z: 12.5, yaw: Math.PI, label: '굴 입구 — 북쪽(−Z) 동굴 안쪽을 바라봄' },   // SPAWNS.wolf_den.spawn
      fromField: { x: 0.2, y: -0.009431629496197677, z: 12.5, yaw: Math.PI, label: '사냥터에서 들어온 굴 입구' },
      portal_return: { x: -17.4, y: 0.023951967279570725, z: -29.8, yaw: 0.2629, label: '마을 복귀 포탈 앞 — 보스 홀 방향' },
      rest: { x: -4.6, y: -0.018750948088513825, z: -8.8, yaw: 0.2629, label: '휴식 화로' },                                  // SPAWNS.wolf_den.rest
      boss: { x: -16.0, y: -0.0033979929517682014, z: -24.6, yaw: 0, label: '잿빛 송곳니 보스 홀' }                            // SPAWNS.wolf_den.boss
    },
    links: [
      { id: 'dungeon_exit', to: 'east_field', arrive: 'fromDungeon_wolf', label: '동굴 입구 → 동쪽 사냥터', via: 'entrance', direction: 'south' }
    ],
    returnPortal: {
      id: 'wolfDenPortal', to: 'village', arrive: TOWN_PORTAL_ARRIVAL, source: TOWN_PORTAL_SOURCE,
      encounterId: 'dungeon-wolf-return', portalId: 'wolfDenPortal', x: -19.6, z: -29.8, entryRadius: 1.5, approach: PORTAL_RETURN_TAG, requiresBossDefeat: true
    }
  },

  /* ── 숨겨진 광맥 굴 — act1_dungeons_darkengine.js (dungeonId ore_vein) ── */
  dungeon_ore: {
    id: 'dungeon_ore',
    dungeonId: 'ore_vein',
    name: '숨겨진 광맥 굴',
    sub: '목재 지지대 · 곡선 광차 레일 · 푸른 마석 광맥 — 「녹슨 곡괭이 거인」',
    kind: 'dungeon',
    sceneKey: 'dungeons:ore_vein',
    module: 'src/act1/act1_dungeons_darkengine.js',
    mapSide: 'north',
    bgm: 'dungeon2', bgmNight: null, dayNight: false, bossBgm: 'boss',
    peace: false, safe: false,
    safeArea: null,
    bounds: { minX: -12, maxX: 22.4, minZ: -34.2, maxZ: 14.2 },     // COLLISION.ore_vein.bounds
    spawns: {
      default: { x: 0.4, y: -0.018027088674486245, z: 12.6, yaw: Math.PI, label: '갱도 입구 — 북쪽(−Z) 안쪽을 바라봄' },        // SPAWNS.ore_vein.spawn
      fromField: { x: 0.4, y: -0.018027088674486245, z: 12.6, yaw: Math.PI, label: '사냥터에서 들어온 갱도 입구' },
      portal_return: { x: 11.4, y: -2.172064948052293, z: -28.4, yaw: 0.7509, label: '마을 복귀 포탈 앞 — 보스 홀 방향' },
      rest: { x: 8.2, y: -2.164639199833038, z: -8.6, yaw: 0.7509, label: '휴식 화로' },                                    // SPAWNS.ore_vein.rest
      boss: { x: 14.2, y: -2.2159909518195957, z: -25.4, yaw: 0, label: '녹슨 곡괭이 거인 홀' }                               // SPAWNS.ore_vein.boss
    },
    links: [
      { id: 'dungeon_exit', to: 'east_field', arrive: 'fromDungeon_ore', label: '갱도 입구 → 동쪽 사냥터', via: 'entrance', direction: 'south' }
    ],
    returnPortal: {
      id: 'oreVeinPortal', to: 'village', arrive: TOWN_PORTAL_ARRIVAL, source: TOWN_PORTAL_SOURCE,
      encounterId: 'dungeon-ore-return', portalId: 'oreVeinPortal', x: 11.4, z: -30.6, entryRadius: 1.5, approach: PORTAL_RETURN_TAG, requiresBossDefeat: true
    }
  },

  /* ── 잊혀진 지하 묘지 — act1_dungeons_darkengine.js (dungeonId forgotten_crypt) ── */
  dungeon_crypt: {
    id: 'dungeon_crypt',
    dungeonId: 'forgotten_crypt',
    name: '잊혀진 지하 묘지',
    sub: '고딕 아치 열주 회랑 · 깨진 석관 · 푸른 달빛 제단 — 「묘지의 수호기사」',
    kind: 'dungeon',
    sceneKey: 'dungeons:forgotten_crypt',
    module: 'src/act1/act1_dungeons_darkengine.js',
    mapSide: 'north',
    bgm: 'dungeon3', bgmNight: null, dayNight: false, bossBgm: 'boss',
    peace: false, safe: false,
    safeArea: null,
    bounds: { minX: -17.2, maxX: 9.8, minZ: -43.6, maxZ: 13.2 },    // COLLISION.forgotten_crypt.bounds
    spawns: {
      default: { x: 0.2, y: 0, z: 12.2, yaw: Math.PI, label: '묘지 입구 — 북쪽(−Z) 열주 회랑을 바라봄' },                      // SPAWNS.forgotten_crypt.spawn
      fromField: { x: 0.2, y: 0, z: 12.2, yaw: Math.PI, label: '사냥터에서 들어온 묘지 입구' },
      portal_return: { x: 0.0, y: 0, z: -38.4, yaw: 0, label: '마을 복귀 포탈 앞 — 대성소 방향' },
      rest: { x: 0.0, y: 0, z: -11.4, yaw: 0, label: '제단 휴식 홀' },                                                       // SPAWNS.forgotten_crypt.apse
      boss: { x: 0.0, y: 0, z: -33.5, yaw: 0, label: '대성소 보스 홀' },                                                      // SPAWNS.forgotten_crypt.boss
      /* 우물 지하 비밀 수로의 깊숙한 철문으로 들어선 자리 — 제단 휴식 홀(apse) 에서 북쪽 대성소를 바라봄 */
      fromWellSecret: { x: 0.0, y: 0, z: -11.4, yaw: Math.PI, label: '지하 묘지 제단 휴식 홀 — 비밀 수로 철문에서 들어선 자리' }
    },
    links: [
      { id: 'dungeon_exit', to: 'east_field', arrive: 'fromDungeon_crypt', label: '묘지 입구 → 동쪽 사냥터', via: 'entrance', direction: 'south' },
      { id: 'crypt_iron_door', to: 'well_secret', arrive: 'fromCryptDoor', label: '제단 뒤 젖은 철문 → 우물 지하 비밀 수로', via: 'iron_door', direction: 'north' }
    ],
    returnPortal: {
      id: 'cryptPortal', to: 'village', arrive: TOWN_PORTAL_ARRIVAL, source: TOWN_PORTAL_SOURCE,
      encounterId: 'dungeon-crypt-return', portalId: 'cryptPortal', x: 0.0, z: -40.6, entryRadius: 1.5, approach: PORTAL_RETURN_TAG, requiresBossDefeat: true
    }
  },

  /* ── ① 노을 가도 (+4, 0, Y=0) — 1→2막 연결 필드 1 · act1_arden_road_darkengine.js ──
   *  서쪽 출구 → 동쪽 망루(east_field) · 동쪽 출구 → 성문 언덕길(gate_hill_road)
   *  사이드 이동 포탈(웨이포인트 #65) 자리 예약 — 고대 순례 표식 (36.0, −3.6) 쉼터 안 */
  sunset_road: {
    id: 'sunset_road',
    name: '① 노을 가도',
    sub: '망루 너머 황혼의 완만한 흙길 — 부서진 교역 마차 · 전령의 흔적 · 강줄기 합류',
    kind: 'field',
    sceneKey: 'road:sunset_road',
    module: 'src/act1/act1_arden_road_darkengine.js',
    mapSide: 'east',
    worldCoord: { X: 4, Z: 0, Y: 0 },
    bgm: 'sunset-road', bgmNight: null, dayNight: false, bossBgm: null,
    peace: false, safe: false,
    safeArea: {
      type: 'field', safeLineX: 7.5,
      camps: [{ id: 'sunset_camp', label: '고대 순례 표식 쉼터', x: 36.0, z: -3.596, r: 6.0 }]
    },
    bounds: { minX: 2.6, maxX: 173, minZ: -30, maxZ: 30 },
    waypoint: { id: 'sunset_road_waypoint', x: 36.0, z: -3.596, side: 'road-north-side', reserved: true, reservedFor: '#65 이동 포탈(웨이포인트) UI' },
    chest: { id: 'sunset_road_chest', x: 56.0, z: -5.827, grade: 2 },
    spawns: {
      default: { x: 5.2, y: 0.0898, z: 2.19, yaw: Math.PI / 2, label: '서쪽 진입로 — 동쪽(+X) 노을 가도를 바라봄' },
      fromWatchtower: { x: 5.2, y: 0.0898, z: 2.19, yaw: Math.PI / 2, label: '낡은 망루 동쪽 출구에서 들어선 자리 (+X)' },
      fromGateHill: { x: 169.4, y: 0.902, z: 4.59, yaw: -Math.PI / 2, label: '성문 언덕길에서 돌아온 동쪽 출구 — 서쪽(−X) 가도를 바라봄' },
      waypoint: { x: 36.0, y: 0.519, z: -3.596, yaw: Math.PI / 2, label: '고대 순례 표식 — 웨이포인트 예약 자리' }
    },
    links: [
      { id: 'west_gate', to: 'east_field', arrive: 'fromSunsetRoad', label: '서쪽 문 → 동쪽 망루 사냥터', via: 'west_gate', direction: 'west' },
      { id: 'east_road', to: 'gate_hill_road', arrive: 'fromSunsetRoad', label: '동쪽 길 → 성문 언덕길', via: 'east_road', direction: 'east' }
    ],
    returnPortal: null
  },

  /* ── ② 성문 언덕길 (+5, 0, Y=0→+0.5) — 1→2막 연결 필드 2 · act1_arden_road_darkengine.js ──
   *  서쪽 출구 → 노을 가도(sunset_road) · 동쪽 아덴 외성 성문(경비병 통제 · 2막 arden_outer 예약) */
  gate_hill_road: {
    id: 'gate_hill_road',
    name: '② 성문 언덕길',
    sub: '완만한 돌길 언덕 — 왕실 화로와 깃발 · 남쪽 아래 강줄기 · 원경 아덴 내성과 대성당',
    kind: 'field',
    sceneKey: 'road:gate_hill_road',
    module: 'src/act1/act1_arden_road_darkengine.js',
    mapSide: 'east',
    worldCoord: { X: 5, Z: 0, Y: 0.5 },
    bgm: 'gate-hill', bgmNight: null, dayNight: false, bossBgm: null,
    peace: false, safe: false,
    safeArea: {
      type: 'field', safeLineX: 7.5,
      camps: [
        { id: 'gate_camp', label: '성문 경비초소 쉼터', x: 148.0, z: -6.13, r: 6.4 },
        { id: 'gate_guard_post', label: '아덴 성문 경비초소', x: 157.0, z: 1.4, r: 8.0 }
      ]
    },
    bounds: { minX: 2.6, maxX: 163.6, minZ: -30, maxZ: 26 },
    waypoint: { id: 'gate_hill_road_waypoint', x: 148.0, z: -6.13, side: 'road-north-side', reserved: true, reservedFor: '#65 이동 포탈(웨이포인트) UI' },
    chest: { id: 'gate_hill_road_chest', x: 112.0, z: -8.317, grade: 3 },
    gate: { id: 'arden_outer_gate', to: 'arden_outer', x: 166.6, z: 1.2, locked: true, page: 'act2_arden.html', url: './act2_arden.html', guard: { x: 160.8, z: 1.2, radius: 4.8 }, note: '아덴 외성 성문 — 경비병 통제 · 대화 → [아덴 외성 구경하기 →] → 2막 act2_arden.html' },
    spawns: {
      default: { x: 5.2, y: 0.037, z: 2.71, yaw: Math.PI / 2, label: '서쪽 진입로 — 동쪽(+X) 성문 언덕길을 바라봄' },
      fromSunsetRoad: { x: 5.2, y: 0.037, z: 2.71, yaw: Math.PI / 2, label: '노을 가도에서 이어지는 성문 언덕길 서쪽 입구 (+X)' },
      fromArdenGate: { x: 158.5, y: 6.529, z: 0.66, yaw: -Math.PI / 2, label: '아덴 성문 앞에서 돌아선 자리 — 서쪽(−X) 언덕길을 바라봄' },
      waypoint: { x: 148.0, y: 6.311, z: -6.13, yaw: Math.PI / 2, label: '성문 경비초소 등불 표식 — 웨이포인트 예약 자리' }
    },
    links: [
      { id: 'west_gate', to: 'sunset_road', arrive: 'fromGateHill', label: '서쪽 길 → 노을 가도', via: 'west_gate', direction: 'west' }
    ],
    returnPortal: null
  },

  /* ── 우물 지하 비밀 수로 (지하 비밀 공간 · 2026-12-26 박지훈 님 확정 1막 지하 구조) ──
   *  act1_well_secret_darkengine.js — 젖은 돌벽 · 얕은 반사 수면 · 우물 사다리 · 여관 비밀 계단 ·
   *  낡은 보물상자 1 · 낡은 쪽지 · 깊숙한 철문(→ 잊혀진 지하 묘지 직통) */
  well_secret: {
    id: 'well_secret',
    name: '우물 지하 비밀 수로',
    sub: '젖은 돌벽과 얕은 물결 — 우물 사다리 · 여관 비밀 계단 · 깊숙한 철문',
    kind: 'interior',
    sceneKey: 'well_secret',
    module: 'src/act1/act1_well_secret_darkengine.js',
    mapSide: 'village-underground',
    bgm: 'dungeon2', bgmNight: null, dayNight: false, bossBgm: null,
    peace: true, safe: true,
    safeArea: { type: 'interior' },
    bounds: { minX: -8.35, maxX: 8.35, minZ: -5.85, maxZ: 5.85 },   // act1_well_secret_darkengine.BOUNDS
    spawns: {
      default: { x: 0.0, y: 0, z: -3.7, yaw: 0, label: '우물 사다리 밑 — 남쪽 수로 안을 바라봄' },
      fromWellLadder: { x: 0.0, y: 0, z: -3.7, yaw: 0, label: '마을 광장 우물에서 사다리로 내려온 자리' },
      fromInnStairs: { x: -4.7, y: 0, z: 3.6, yaw: Math.PI / 2, label: '여관 지하창고 비밀 계단 밑 — 동쪽 수로를 바라봄' },
      fromCryptDoor: { x: 6.1, y: 0, z: -2.4, yaw: -Math.PI / 2, label: '지하 묘지 철문 안쪽 — 서쪽 수로를 바라봄' }
    },
    links: [
      { id: 'well_ladder', to: 'village', arrive: 'fromWell', label: '우물 사다리 → 마을 광장 우물', via: 'well_ladder', direction: 'up' },
      { id: 'inn_secret_stairs', to: 'inn', arrive: 'fromBasement', label: '비밀 계단 → 여관 「잿빛 멧돼지」 지하창고', via: 'secret_stairs', direction: 'up' },
      { id: 'crypt_iron_door', to: 'dungeon_crypt', arrive: 'fromWellSecret', label: '깊숙한 철문 → 잊혀진 지하 묘지', via: 'iron_door', direction: 'north' }
    ],
    returnPortal: null
  }
};

/** 필수 7노드(브리프 고정) */
export const CORE_ZONE_IDS = Object.freeze(['cabin', 'village', 'inn', 'east_field', 'dungeon_wolf', 'dungeon_ore', 'dungeon_crypt']);
/* 1→2막 실제 연결(2026-12-28) — ② 성문 언덕길 성문 경비병 대화 → 2막 페이지
 *  · 단일 기준표는 act1_arden_road_darkengine.ARDEN_GATE_LINK 와 1:1 (좌표 · 경비병 자리 · 라벨 · URL).
 *  · 2막 페이지는 라우터 존이 아니어서 ACT1_ZONE_IDS(11개 계약)에는 넣지 않는다. */
export const ARDEN_OUTER_LINK = Object.freeze({
  from: 'gate_hill_road', gateId: 'arden_outer_gate', to: 'arden_outer', x: 166.6, z: 1.2,
  guard: Object.freeze({ x: 160.8, z: 1.2, radius: 4.8 }),
  page: 'act2_arden.html', url: './act2_arden.html', labels: Object.freeze({ locked: '아덴 외성 구경하기 →', open: '아덴 외성으로 들어가기 →' }),
  waypointId: 'arden_outer', openAfterQuestStep: 8
});
/** PR #901 예약 이동 포탈 좌표 — act1_waypoint_ui.ROAD_WAYPOINT_RESERVED · act1_arden_road_darkengine.WAYPOINTS_RESERVED 와 1:1 */
export const ROAD_WAYPOINT_RESERVED = Object.freeze({
  sunset_road: Object.freeze({ id: 'sunset_road_waypoint', x: 36.0, z: -3.596, side: 'road-north-side' }),
  gate_hill_road: Object.freeze({ id: 'gate_hill_road_waypoint', x: 148.0, z: -6.13, side: 'road-north-side' })
});
/** 전체 노드(필수 7 + 촌장집 + 우물 지하 비밀 수로 + 1→2막 연결 가도 2필드) */
export const ACT1_ZONE_IDS = Object.freeze(['cabin', 'village', 'inn', 'chief_house', 'east_field', 'dungeon_wolf', 'dungeon_ore', 'dungeon_crypt', 'well_secret', 'sunset_road', 'gate_hill_road']);
/** 모듈·구 모듈 이름 → 라우터 존 ID 별칭 */
export const ZONE_ALIASES = Object.freeze({
  hometown: 'village', village: 'village', home: 'village',
  chief: 'chief_house', chiefHouse: 'chief_house', chief_house: 'chief_house',
  cabin_interior: 'cabin', cabin: 'cabin',
  inn_interior: 'inn', inn: 'inn',
  east: 'east_field', field: 'east_field', east_field: 'east_field',
  sunset: 'sunset_road', sunsetroad: 'sunset_road', sunset_road: 'sunset_road', road1: 'sunset_road',
  gatehill: 'gate_hill_road', gate_hill: 'gate_hill_road', gate_hill_road: 'gate_hill_road', gatehill_road: 'gate_hill_road', road2: 'gate_hill_road',
  wolf_den: 'dungeon_wolf', dungeon1: 'dungeon_wolf', dungeon_wolf: 'dungeon_wolf',
  ore_vein: 'dungeon_ore', dungeon2: 'dungeon_ore', dungeon_ore: 'dungeon_ore',
  forgotten_crypt: 'dungeon_crypt', crypt: 'dungeon_crypt', dungeon3: 'dungeon_crypt', dungeon_crypt: 'dungeon_crypt',
  well: 'well_secret', wellSecret: 'well_secret', wellsecret: 'well_secret', well_secret: 'well_secret', secret: 'well_secret', waterway: 'well_secret', well_ladder: 'well_secret'
});

/* 깊은 동결 — 데이터 무결성(런타임 변경으로 존 계약이 흔들리지 않게) */
function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
}
deepFreeze(ACT1_ZONES);
deepFreeze(ACT1_MAP_V4);
deepFreeze(VILLAGE_SAFE_AREA);
deepFreeze(BGM);
deepFreeze(ZONE_ALIASES);
deepFreeze(FADE);
deepFreeze(ARDEN_OUTER_LINK);
deepFreeze(ROAD_WAYPOINT_RESERVED);

/* ═══════════════════════════════════════════════════════════════════════════
   5. 순수 도우미 — 수학 · 그래프 · 조회
   ═══════════════════════════════════════════════════════════════════════════ */
function isFiniteNum(v) { return typeof v === 'number' && Number.isFinite(v); }

/** yaw 정규화 — (−π, π] · 0 = +Z(남쪽) · +π/2 = +X(동쪽) · π = −Z(북쪽) · −π/2 = −X(서쪽) */
export function normalizeYaw(yaw) {
  if (!isFiniteNum(yaw)) return 0;
  let y = yaw % (Math.PI * 2);
  if (y > Math.PI) y -= Math.PI * 2;
  if (y <= -Math.PI) y += Math.PI * 2;
  return y === 0 ? 0 : y;   // −0 제거
}

/** yaw 가 가리키는 단위 방향 — act1_combat.js `(sin yaw, cos yaw)` 와 동일 규약 */
export function yawToDir(yaw) {
  const y = normalizeYaw(yaw);
  return { x: Math.sin(y), z: Math.cos(y) };
}

/** 좌표가 존 bounds 안인가 */
export function isInBounds(bounds, x, z) {
  if (!bounds || !isFiniteNum(x) || !isFiniteNum(z)) return false;
  return x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ;
}

/** 별칭 포함 존 ID 정규화 — 모르면 null */
export function resolveZoneId(zoneId) {
  if (typeof zoneId !== 'string' || !zoneId) return null;
  if (Object.prototype.hasOwnProperty.call(ACT1_ZONES, zoneId)) return zoneId;
  const alias = ZONE_ALIASES[zoneId];
  return alias && Object.prototype.hasOwnProperty.call(ACT1_ZONES, alias) ? alias : null;
}

/** 존 노드 조회 (정식 ID만) */
export function getZone(zoneId) {
  return (typeof zoneId === 'string' && Object.prototype.hasOwnProperty.call(ACT1_ZONES, zoneId)) ? ACT1_ZONES[zoneId] : null;
}

export function listZones() { return ACT1_ZONE_IDS.slice(); }

/** 이웃 존 ID 목록 */
export function neighbors(zoneId) {
  const z = getZone(zoneId);
  return z ? z.links.map((l) => l.to) : [];
}

/** 최단 경로(BFS) — 존 ID 배열 (같으면 [from], 불가면 null) */
export function findPath(fromZoneId, toZoneId) {
  const from = resolveZoneId(fromZoneId), to = resolveZoneId(toZoneId);
  if (!from || !to) return null;
  if (from === to) return [from];
  const prev = { [from]: null };
  const q = [from];
  while (q.length) {
    const cur = q.shift();
    for (const l of ACT1_ZONES[cur].links) {
      if (Object.prototype.hasOwnProperty.call(prev, l.to)) continue;
      prev[l.to] = cur;
      if (l.to === to) {
        const path = [to];
        let p = cur;
        while (p !== null) { path.unshift(p); p = prev[p]; }
        return path;
      }
      q.push(l.to);
    }
  }
  return null;
}

/** 그래프 분석 — 고립 노드 0 · 양방향 링크 · 마을에서 전 노드 도달 확인용 */
export function analyzeGraph() {
  const nodes = ACT1_ZONE_IDS.slice();
  const edges = [];
  const issues = [];
  const seen = new Set();
  for (const id of nodes) {
    const z = ACT1_ZONES[id];
    if (z.links.length === 0) issues.push('isolated:' + id);
    for (const l of z.links) {
      if (!getZone(l.to)) { issues.push('unknown_link_target:' + id + '->' + l.to); continue; }
      const target = ACT1_ZONES[l.to];
      if (!Object.prototype.hasOwnProperty.call(target.spawns, l.arrive)) issues.push('missing_arrive_spawn:' + id + '->' + l.to + ':' + l.arrive);
      const key = [id, l.to].sort().join('<->');
      if (!seen.has(key)) {
        seen.add(key);
        const back = target.links.some((b) => b.to === id);
        if (!back) issues.push('one_way:' + id + '->' + l.to);
        edges.push({ a: key.split('<->')[0], b: key.split('<->')[1], bidirectional: back });
      }
    }
  }
  const reachable = new Set();
  const q = ['village'];
  reachable.add('village');
  while (q.length) {
    const cur = q.shift();
    for (const l of ACT1_ZONES[cur].links) { if (!reachable.has(l.to)) { reachable.add(l.to); q.push(l.to); } }
  }
  const unreachable = nodes.filter((id) => !reachable.has(id));
  if (unreachable.length) issues.push('unreachable:' + unreachable.join(','));
  return { nodes, edges, isolated: nodes.filter((id) => ACT1_ZONES[id].links.length === 0), reachable: nodes.filter((id) => reachable.has(id)), unreachable, issues };
}

/* ═══════════════════════════════════════════════════════════════════════════
   6. 스폰 · BGM · 평화 구역 · 안전지대 조회
   ═══════════════════════════════════════════════════════════════════════════ */

/** spawnTag → 스폰 좌표/방향. 모르는 태그는 default 로 폴백(fallback:true). 모르는 존은 ok:false */
export function resolveSpawn(zoneId, spawnTag) {
  const zone = getZone(zoneId);
  if (!zone) return { ok: false, reason: 'unknown_zone', zoneId: String(zoneId), tag: null, requestedTag: spawnTag === undefined || spawnTag === null ? 'default' : String(spawnTag), x: NaN, y: NaN, z: NaN, yaw: 0, fallback: false };
  const raw = (spawnTag === undefined || spawnTag === null || spawnTag === '') ? 'default' : spawnTag;
  const requested = typeof raw === 'string' ? raw : String(raw);
  const has = typeof raw === 'string' && Object.prototype.hasOwnProperty.call(zone.spawns, raw);
  const tag = has ? raw : 'default';
  const sp = zone.spawns[tag];
  return {
    ok: true, zoneId: zone.id, tag, requestedTag: requested, fallback: !has,
    reason: has ? null : 'unknown_spawn_tag',
    x: sp.x, y: sp.y, z: sp.z, yaw: normalizeYaw(sp.yaw), label: sp.label || zone.name
  };
}

/** BGM 8곡 자동 매칭 키 — village · village-night · inn · field · dungeon1 · dungeon2 · dungeon3 · boss */
export function resolveBgm(zoneId, opts = {}) {
  const zone = getZone(zoneId);
  if (!zone) return null;
  const boss = opts && opts.boss === true;
  if (boss && zone.bossBgm) return zone.bossBgm;
  const tod = opts && opts.timeOfDay === 'night' ? 'night' : 'day';
  if (zone.dayNight) return tod === 'night' ? zone.bgmNight : zone.bgm;
  return zone.bgm;
}

/** BGM 키 → 파일·라벨·볼륨·크로스페이드 정보 */
export function bgmInfo(trackId) {
  const t = typeof trackId === 'string' && Object.prototype.hasOwnProperty.call(BGM, trackId) ? BGM[trackId] : null;
  if (!t) return null;
  return { id: t.id, file: t.file, path: t.path, label: t.label, gain: t.gain, procedural: !!t.procedural, crossfadeMs: CROSSFADE_MS };
}

/** 평화 구역 — cabin · village · inn · chief_house: 전투 웅크림 없이 자연스러운 직립 대기 */
export function isPeaceZone(zoneId) { const z = getZone(zoneId); return !!(z && z.peace === true); }

/** 안전지대 — 몬스터 진입·공격 차단 */
export function isSafeZone(zoneId) { const z = getZone(zoneId); return !!(z && z.safe === true); }

/** 대기 자세 — 평화 구역 = 'upright'(직립 대기) · 그 외 = 'combat' */
export function stanceFor(zoneId) { return isPeaceZone(zoneId) ? 'upright' : 'combat'; }

/** 목책 타원(굽이 포함) 반지름 — act1_hometown_darkengine.js palisadeRadius 와 동일 */
export function palisadeRadiusAt(safeArea, phi) {
  const r = 1 / Math.hypot(Math.cos(phi) / safeArea.rx, Math.sin(phi) / safeArea.rz);
  const B = safeArea.bulge;
  const t = (phi - B.phi) / B.half;
  return r + ((t > -1 && t < 1) ? B.amount * (0.5 + 0.5 * Math.cos(t * Math.PI)) : 0);
}

/** 위치 단위 안전 판정 — village 목책 타원+문 4곳 통로 · east_field 안전선/야영지 · 실내는 경계 안 */
export function isSafeAt(zoneId, x, z) {
  const zone = getZone(zoneId);
  if (!zone) return false;
  if (!isFiniteNum(x) || !isFiniteNum(z)) return false;
  const sa = zone.safeArea;
  if (!sa) return zone.safe === true;
  if (sa.type === 'interior') return isInBounds(zone.bounds, x, z);
  if (sa.type === 'palisade') {
    const dx = x - sa.cx, dz = z - sa.cz;
    if (Math.hypot(dx, dz) <= palisadeRadiusAt(sa, Math.atan2(dz, dx))) return true;
    for (const gid of Object.keys(sa.gates)) {
      const g = sa.gates[gid];
      const u = (x - g.x) * g.dirX + (z - g.z) * g.dirZ;
      const v = -(x - g.x) * g.dirZ + (z - g.z) * g.dirX;
      if (u >= -0.5 && u <= sa.gateDepth && Math.abs(v) <= g.halfW) return true;
    }
    return false;
  }
  if (sa.type === 'field') {
    if (x < sa.safeLineX) return true;   // VILLAGE_SAFE_X 서쪽 = 마을 안전구역
    for (const c of sa.camps) if (Math.hypot(x - c.x, z - c.z) <= c.r) return true;
    return false;
  }
  return false;
}

/* ═══════════════════════════════════════════════════════════════════════════
   7. 전체 지도 v4 1:1 방위 계약 검증
   ═══════════════════════════════════════════════════════════════════════════ */
export function verifyMapContract() {
  const checks = [];
  const add = (id, ok, detail) => { checks.push({ id, ok: !!ok, detail: detail === undefined ? null : detail }); };
  const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
  const V = ACT1_ZONES.village, F = ACT1_ZONES.east_field;
  const M = ACT1_MAP_V4;
  const eg = V.safeArea.gates.east;
  const fw = M.field.westGate;
  const fromV = F.spawns.fromVillage, fromF = V.spawns.fromField;

  add('village_east_gate_is_east', eg.x > V.spawns.default.x && eg.dirX > 0.9 && M.village.eastGate.x === eg.x, { gateX: eg.x, dirX: eg.dirX });
  add('field_west_gate_west_of_meadow', fw.x < M.field.zones.meadow.xMin && fw.x < M.field.zones.meadow.centerX, { westGateX: fw.x, meadowXMin: M.field.zones.meadow.xMin });
  add('field_zones_progress_east', M.field.zones.meadow.centerX < M.field.zones.pinehill.centerX && M.field.zones.pinehill.centerX < M.field.zones.watchtower.centerX && M.field.zones.meadow.xMax === M.field.zones.pinehill.xMin && M.field.zones.pinehill.xMax === M.field.zones.watchtower.xMin,
    M.field.zones);
  add('village_to_field_faces_east', fromV.x > fw.x && fromV.x < M.field.zones.meadow.centerX && Math.sin(fromV.yaw) > 0.99, { x: fromV.x, yaw: fromV.yaw });
  add('field_to_village_faces_west', fromF.x < eg.x && fromF.x > M.village.plaza.x && Math.sin(fromF.yaw) < -0.99, { x: fromF.x, yaw: fromF.yaw });
  add('village_east_gate_to_field_west_gate_order', M.village.eastGate.x > M.village.plaza.x && fw.x < fromV.x, { villageGateX: M.village.eastGate.x, fieldGateX: fw.x });
  add('cabin_west_of_plaza', V.spawns.fromCabin.x < M.village.plaza.x && M.village.cabinExterior.x < M.village.plaza.x && M.placement.cabin.side === 'southwest', { cabinDoorX: V.spawns.fromCabin.x });
  add('inn_northwest_of_plaza', M.village.inn.x < M.village.plaza.x && M.village.inn.z < M.village.plaza.z && M.placement.inn.side === 'village-northwest', M.village.inn);
  add('chief_house_north_of_plaza', V.spawns.fromChief.z < V.spawns.default.z && M.placement.chief_house.side === 'village-north', { fromChiefZ: V.spawns.fromChief.z });
  add('dungeons_north_of_field', ['dungeon_wolf', 'dungeon_ore', 'dungeon_crypt'].every((id) => M.caveEntrances[id].z < 0 && ACT1_ZONES[id].mapSide === 'north'));
  add('dungeon_caves_west_to_east', M.caveEntrances.dungeon_wolf.x < M.caveEntrances.dungeon_ore.x && M.caveEntrances.dungeon_ore.x < M.caveEntrances.dungeon_crypt.x, M.caveEntrances);
  add('field_progression_to_arden_castle', M.storyOrder.join('>') === 'cabin>village>east_field>arden_castle' && M.subZoneOrder.join('>') === 'meadow>pinehill>watchtower' && M.field.tower.x > M.field.zones.watchtower.centerX,
    { storyOrder: M.storyOrder, subZoneOrder: M.subZoneOrder });
  add('portal_returns_to_village', F.returnPortal.to === 'village' && F.returnPortal.arrive === TOWN_PORTAL_ARRIVAL && ['dungeon_wolf', 'dungeon_ore', 'dungeon_crypt'].every((id) => ACT1_ZONES[id].returnPortal.to === 'village' && ACT1_ZONES[id].returnPortal.arrive === TOWN_PORTAL_ARRIVAL));
  add('village_portal_spawn_in_plaza_safe', isSafeAt('village', V.spawns.town_portal_return.x, V.spawns.town_portal_return.z) && Math.hypot(V.spawns.town_portal_return.x - M.village.plaza.x, V.spawns.town_portal_return.z - M.village.plaza.z) <= 5.0 && V.spawns.town_portal_return.yaw === normalizeYaw(Math.PI), V.spawns.town_portal_return);
  /* 1→2막 연결 가도 2필드 — 마을 → 사냥터 → 노을 가도 → 성문 언덕길 → (성문) 아덴 외성 예약 */
  add('sunset_road_links_watchtower_and_gate_hill', !!ACT1_ZONES.sunset_road && !!ACT1_ZONES.gate_hill_road
    && ACT1_ZONES.east_field.links.some((l) => l.to === 'sunset_road' && l.arrive === 'fromWatchtower')
    && ACT1_ZONES.sunset_road.links.some((l) => l.to === 'east_field' && l.arrive === 'fromSunsetRoad')
    && ACT1_ZONES.sunset_road.links.some((l) => l.to === 'gate_hill_road' && l.arrive === 'fromSunsetRoad')
    && ACT1_ZONES.gate_hill_road.links.some((l) => l.to === 'sunset_road' && l.arrive === 'fromGateHill'),
    ACT1_ZONES.sunset_road ? ACT1_ZONES.sunset_road.links.map((l) => l.to).concat(ACT1_ZONES.gate_hill_road.links.map((l) => l.to)) : null);
  add('road_world_coords_single_table', M.worldCoords.sunset_road.X === 4 && M.worldCoords.sunset_road.Y === 0 && M.worldCoords.gate_hill_road.X === 5 && M.worldCoords.gate_hill_road.Y === 0.5 && M.worldCoords.arden_outer.X === 6
    && ACT1_ZONES.sunset_road.worldCoord.X === 4 && ACT1_ZONES.gate_hill_road.worldCoord.X === 5 && M.roadOrder.join('>') === 'east_field>sunset_road>gate_hill_road>arden_outer', M.worldCoords);
  add('road_spawns_in_bounds_and_waypoints_side_reserved', ['sunset_road', 'gate_hill_road'].every((id) => Object.keys(ACT1_ZONES[id].spawns).every((t) => isInBounds(ACT1_ZONES[id].bounds, ACT1_ZONES[id].spawns[t].x, ACT1_ZONES[id].spawns[t].z)) && !!ACT1_ZONES[id].waypoint && ACT1_ZONES[id].waypoint.reserved === true && isSafeAt(id, ACT1_ZONES[id].waypoint.x, ACT1_ZONES[id].waypoint.z)),
    ['sunset_road', 'gate_hill_road'].map((id) => ACT1_ZONES[id].waypoint));
  add('road_bgm_procedural_ready_when_world_coords_next', ACT1_ZONES.sunset_road.bgm === 'sunset-road' && ACT1_ZONES.gate_hill_road.bgm === 'gate-hill' && BGM['sunset-road'].procedural === true && BGM['gate-hill'].procedural === true);
  const g = analyzeGraph();
  add('every_link_bidirectional', g.issues.filter((i) => i.startsWith('one_way:')).length === 0, g.issues);
  add('all_zones_reachable_from_village', g.unreachable.length === 0 && g.isolated.length === 0, { unreachable: g.unreachable, isolated: g.isolated });
  /* 우물 지하 비밀 수로 — 마을 우물 · 여관 지하창고 비밀 계단 · 지하 묘지 철문 3방향 연결 */
  const WS = ACT1_ZONES.well_secret;
  add('well_secret_three_links', !!WS && WS.links.length === 3 && ['village', 'inn', 'dungeon_crypt'].every((id) => WS.links.some((l) => l.to === id) && ACT1_ZONES[id].links.some((l) => l.to === 'well_secret')), WS ? WS.links.map((l) => l.to) : null);
  add('well_secret_spawns_in_bounds', !!WS && Object.keys(WS.spawns).every((t) => isInBounds(WS.bounds, WS.spawns[t].x, WS.spawns[t].z)));
  const failures = checks.filter((c) => !c.ok).map((c) => c.id);
  return { ok: failures.length === 0, checks, failures };
}

/* ═══════════════════════════════════════════════════════════════════════════
   8. 전환 계획(무상태) — computeTransition(zoneId, spawnTag, opts)
   ═══════════════════════════════════════════════════════════════════════════ */
export function computeTransition(zoneId, spawnTag, opts = {}) {
  const id = resolveZoneId(zoneId);
  const zone = id ? getZone(id) : null;
  if (!zone) return { ok: false, reason: 'unknown_zone', zoneId: String(zoneId) };
  const sp = resolveSpawn(zone.id, spawnTag);
  const timeOfDay = opts.timeOfDay === 'night' ? 'night' : 'day';
  const boss = opts.boss === true && !!zone.bossBgm;
  const track = resolveBgm(zone.id, { timeOfDay, boss });
  const peace = zone.peace === true;
  const stance = stanceFor(zone.id);
  const safe = zone.safe === true;
  return {
    ok: true,
    zoneId: zone.id,
    spawn: { x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw, tag: sp.tag, requestedTag: sp.requestedTag, spawnFallback: sp.fallback, label: sp.label },
    bgm: Object.assign({ track, prevTrack: opts.prevTrack === undefined ? null : opts.prevTrack, changed: opts.prevTrack === undefined ? null : opts.prevTrack !== track, crossfadeMs: CROSSFADE_MS, timeOfDay, boss }, bgmInfo(track)),
    peace, stance, idlePose: stance, safe,
    monstersBlocked: safe, attackBlocked: safe,
    safeArea: zone.safeArea || null,
    fade: { outMs: FADE.outMs, inMs: FADE.inMs }
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   9. 세이브/복원 직렬화 — 깨진 데이터 · 알 수 없는 존 ID → village 폴백
   ═══════════════════════════════════════════════════════════════════════════ */
function defaultWorldState(fallbackZone) {
  const zone = getZone(fallbackZone) || ACT1_ZONES.village;
  const sp = zone.spawns.default;
  return {
    zoneId: zone.id, spawnTag: 'default',
    x: sp.x, y: sp.y, z: sp.z, yaw: normalizeYaw(sp.yaw),
    timeOfDay: 'day', bossMusic: false,
    visited: { [zone.id]: true },
    returnAnchors: {}, villageReturn: null,
    seq: 0, transitionCount: 0, lastTransition: null
  };
}

function cloneAnchors(anchors) {
  const out = {};
  for (const k of Object.keys(anchors || {})) {
    const a = anchors[k];
    if (!a || typeof a !== 'object') continue;
    out[k] = {
      zoneId: a.zoneId, x: a.x, y: a.y, z: a.z, yaw: a.yaw,
      portalId: a.portalId === undefined ? null : a.portalId,
      via: a.via === undefined ? null : a.via,
      source: a.source === undefined ? null : a.source,
      at: a.at === undefined ? null : a.at
    };
  }
  return out;
}

export function serializeWorldState(state) {
  const s = state || defaultWorldState('village');
  return {
    v: ROUTER_VERSION, module: MODULE_ID,
    zoneId: s.zoneId, spawnTag: s.spawnTag,
    x: s.x, y: s.y, z: s.z, yaw: s.yaw,
    timeOfDay: s.timeOfDay, bossMusic: !!s.bossMusic,
    visited: Object.assign({}, s.visited),
    returnAnchors: cloneAnchors(s.returnAnchors),
    villageReturn: s.villageReturn ? Object.assign({}, s.villageReturn) : null,
    seq: s.seq | 0, transitionCount: s.transitionCount | 0,
    lastTransition: s.lastTransition ? Object.assign({}, s.lastTransition) : null
  };
}

/** raw(문자열 또는 객체) → 정규화된 월드 상태. 어떤 손상 입력도 예외 없이 village 폴백으로 내려앉는다. */
export function hydrateWorldState(raw, options = {}) {
  const fallbackZone = getZone(options.fallbackZone) ? options.fallbackZone : 'village';
  const fallback = () => ({ ok: false, fallback: true, reason: null, warnings: [], state: defaultWorldState(fallbackZone) });
  const warnings = [];
  let obj = raw;
  if (typeof obj === 'string') {
    if (!obj || !obj.trim()) { const r = fallback(); r.reason = 'empty'; return r; }
    try { obj = JSON.parse(obj); } catch (e) { const r = fallback(); r.reason = 'invalid_json'; return r; }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) { const r = fallback(); r.reason = 'invalid_state'; return r; }
  if (obj.v !== ROUTER_VERSION) { const r = fallback(); r.reason = 'version_mismatch'; r.warnings.push('v:' + String(obj.v)); return r; }

  let zone = getZone(obj.zoneId);
  if (!zone) {
    const r = fallback();
    r.reason = 'unknown_zone';
    r.warnings.push('zoneId:' + String(obj.zoneId));
    return r;
  }

  let spawnTag = typeof obj.spawnTag === 'string' ? obj.spawnTag : 'default';
  let tagFallback = false;
  if (!Object.prototype.hasOwnProperty.call(zone.spawns, spawnTag)) { spawnTag = 'default'; tagFallback = true; warnings.push('unknown_spawn_tag:' + String(obj.spawnTag)); }

  const tableSpawn = zone.spawns[spawnTag];
  let posFallback = false;
  let x = obj.x, y = obj.y, z = obj.z, yaw = obj.yaw;
  if (!isFiniteNum(x) || !isFiniteNum(z) || !isInBounds(zone.bounds, x, z)) {
    posFallback = true; warnings.push('position_out_of_bounds');
    x = tableSpawn.x; z = tableSpawn.z; y = tableSpawn.y; yaw = tableSpawn.yaw;
  } else {
    if (!isFiniteNum(y)) { y = tableSpawn.y; warnings.push('y_fallback'); }
    if (!isFiniteNum(yaw)) { yaw = tableSpawn.yaw; warnings.push('yaw_fallback'); }
  }
  yaw = normalizeYaw(yaw);

  const visited = {};
  if (obj.visited && typeof obj.visited === 'object' && !Array.isArray(obj.visited)) {
    for (const k of Object.keys(obj.visited)) { if (getZone(k) && obj.visited[k] === true) visited[k] = true; }
  }
  visited[zone.id] = true;

  const returnAnchors = {};
  if (obj.returnAnchors && typeof obj.returnAnchors === 'object' && !Array.isArray(obj.returnAnchors)) {
    for (const k of Object.keys(obj.returnAnchors)) {
      const z = getZone(k); const a = obj.returnAnchors[k];
      if (!z || !a || typeof a !== 'object') continue;
      if (!isFiniteNum(a.x) || !isFiniteNum(a.z) || !isInBounds(z.bounds, a.x, a.z)) { warnings.push('anchor_dropped:' + k); continue; }
      const baseSp = z.spawns[PORTAL_RETURN_TAG] || z.spawns.default;
      returnAnchors[k] = {
        zoneId: k, x: a.x, y: isFiniteNum(a.y) ? a.y : baseSp.y, z: a.z,
        yaw: isFiniteNum(a.yaw) ? normalizeYaw(a.yaw) : normalizeYaw(baseSp.yaw),
        portalId: typeof a.portalId === 'string' ? a.portalId : null,
        via: typeof a.via === 'string' ? a.via : null,
        source: typeof a.source === 'string' ? a.source : null,
        at: isFiniteNum(a.at) ? a.at : null
      };
    }
  }

  let villageReturn = null;
  if (obj.villageReturn && typeof obj.villageReturn === 'object' && getZone(obj.villageReturn.fromZoneId)) {
    villageReturn = {
      fromZoneId: obj.villageReturn.fromZoneId,
      at: isFiniteNum(obj.villageReturn.at) ? obj.villageReturn.at : null,
      via: typeof obj.villageReturn.via === 'string' ? obj.villageReturn.via : null,
      portalId: typeof obj.villageReturn.portalId === 'string' ? obj.villageReturn.portalId : null
    };
  }

  let lastTransition = null;
  if (obj.lastTransition && typeof obj.lastTransition === 'object' && getZone(obj.lastTransition.from) && getZone(obj.lastTransition.to)) {
    lastTransition = {
      seq: isFiniteNum(obj.lastTransition.seq) ? obj.lastTransition.seq : 0,
      from: obj.lastTransition.from, to: obj.lastTransition.to,
      via: typeof obj.lastTransition.via === 'string' ? obj.lastTransition.via : null,
      source: typeof obj.lastTransition.source === 'string' ? obj.lastTransition.source : null
    };
  }

  const seq = isFiniteNum(obj.seq) && obj.seq >= 0 ? Math.floor(obj.seq) : 0;
  const transitionCount = isFiniteNum(obj.transitionCount) && obj.transitionCount >= 0 ? Math.floor(obj.transitionCount) : 0;
  const timeOfDay = obj.timeOfDay === 'night' ? 'night' : 'day';
  const bossMusic = obj.bossMusic === true && !!zone.bossBgm;

  const state = {
    zoneId: zone.id, spawnTag, x, y, z, yaw,
    timeOfDay, bossMusic, visited, returnAnchors, villageReturn, seq, transitionCount, lastTransition
  };
  const fellBack = tagFallback || posFallback;
  return {
    ok: !posFallback,
    fallback: fellBack,
    reason: posFallback ? 'position_out_of_bounds' : (tagFallback ? 'unknown_spawn_tag' : null),
    warnings, state
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   10. 월드 라우터 인스턴스 — createWorldRouter(options)
   ═══════════════════════════════════════════════════════════════════════════ */
const HOOK_NAMES = ['onFadeOut', 'onBgm', 'onStance', 'onSafeZone', 'onSpawn', 'onFadeIn', 'onReject'];

function normalizeHooks(src) {
  const out = {};
  if (!src || typeof src !== 'object') return out;
  for (const k of HOOK_NAMES) if (typeof src[k] === 'function') out[k] = src[k];
  return out;
}

function defaultStorageRef() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) return globalThis.localStorage;
  } catch (e) { /* 접근 불가(샌드박스) → 저장소 없음으로 취급 */ }
  return null;
}
function usableStorage(s) {
  return (s && typeof s.getItem === 'function' && typeof s.setItem === 'function') ? s : null;
}

export function createWorldRouter(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const baseHooks = normalizeHooks(opts.hooks);
  const storageKey = (typeof opts.storageKey === 'string' && opts.storageKey) ? opts.storageKey : STORAGE_KEY;
  const fixedStorage = usableStorage(opts.storage);

  let state = defaultWorldState(resolveZoneId(opts.initialZone) || 'village');
  let transitioning = false;
  let disposed = false;

  if (opts.timeOfDay === 'night') state.timeOfDay = 'night';
  if (opts.bossMusic === true) state.bossMusic = !!getZone(state.zoneId).bossBgm;
  if (opts.initialSpawn !== undefined) {
    const sp = resolveSpawn(state.zoneId, opts.initialSpawn);
    state.spawnTag = sp.tag; state.x = sp.x; state.y = sp.y; state.z = sp.z; state.yaw = sp.yaw;
  }

  function snapshotPos() {
    return { zoneId: state.zoneId, spawnTag: state.spawnTag, x: state.x, y: state.y, z: state.z, yaw: state.yaw };
  }

  function currentTrack(bossOverride) {
    return resolveBgm(state.zoneId, { timeOfDay: state.timeOfDay, boss: bossOverride === undefined ? state.bossMusic : !!bossOverride });
  }

  function callHook(hooks, name, step, payload, calls, steps, errors) {
    calls.push(name); steps.push(step);
    const fn = hooks[name];
    if (typeof fn !== 'function') return;
    try { fn(payload); } catch (e) { errors.push({ hook: name, message: String((e && e.message) || e) }); }
  }

  function reject(reason, extra, tOpts) {
    const res = Object.assign({ ok: false, reason, seq: state.seq }, extra || {});
    const hooks = Object.assign({}, baseHooks, normalizeHooks(tOpts && tOpts.hooks));
    if (typeof hooks.onReject === 'function') { try { hooks.onReject(res); } catch (e) { /* noop */ } }
    return res;
  }

  function transitionTo(zoneId, spawnTag, tOpts) {
    tOpts = (tOpts && typeof tOpts === 'object') ? tOpts : {};
    if (disposed) return reject('router_disposed', { zoneId: String(zoneId) }, tOpts);
    if (transitioning) return reject('transition_in_progress', { zoneId: String(zoneId) }, tOpts);
    const id = resolveZoneId(zoneId);
    const zone = id ? getZone(id) : null;
    if (!zone) return reject(zoneId === undefined || zoneId === null || zoneId === '' ? 'invalid_zone_id' : 'unknown_zone', { zoneId: String(zoneId) }, tOpts);

    /* ⑤ 스폰 좌표/방향 정합성 — 잘못된 spawnTag 는 default 로 폴백, portal_return 은 기억한 포탈 앵커 우선 */
    const rawTag = (spawnTag === undefined || spawnTag === null || spawnTag === '') ? 'default' : spawnTag;
    let sp = resolveSpawn(zone.id, typeof rawTag === 'string' ? rawTag : String(rawTag));
    let remembered = false;
    if (sp.tag === PORTAL_RETURN_TAG) {
      const a = state.returnAnchors[zone.id];
      if (a && isInBounds(zone.bounds, a.x, a.z) && isFiniteNum(a.yaw)) {
        sp = Object.assign({}, sp, { x: a.x, y: isFiniteNum(a.y) ? a.y : sp.y, z: a.z, yaw: normalizeYaw(a.yaw), remembered: true });
        remembered = true;
      }
    }
    sp.remembered = remembered;

    const hooks = Object.assign({}, baseHooks, normalizeHooks(tOpts.hooks));
    const calls = [];
    const steps = [];
    const errors = [];
    const nextSeq = state.seq + 1;
    const nextTimeOfDay = tOpts.timeOfDay === 'night' ? 'night' : (tOpts.timeOfDay === 'day' ? 'day' : state.timeOfDay);
    const nextBoss = tOpts.boss === true && !!zone.bossBgm;

    const prevTrack = currentTrack();
    const track = resolveBgm(zone.id, { timeOfDay: nextTimeOfDay, boss: nextBoss });
    const bgm = Object.assign({ track, prevTrack, changed: track !== prevTrack, timeOfDay: nextTimeOfDay, boss: nextBoss }, bgmInfo(track));
    const peace = zone.peace === true;
    const stance = stanceFor(zone.id);
    const safe = zone.safe === true;
    const flags = { peace, stance, idlePose: stance, safe, monstersBlocked: safe, attackBlocked: safe, safeArea: zone.safeArea || null };
    const from = snapshotPos();
    const to = { zoneId: zone.id, spawnTag: sp.tag, requestedSpawnTag: sp.requestedTag, x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw, spawnFallback: sp.fallback, remembered, label: sp.label };
    const via = typeof tOpts.via === 'string' && tOpts.via ? tOpts.via : 'link';
    const source = typeof tOpts.source === 'string' ? tOpts.source : null;

    transitioning = true;
    try {
      /* ① 페이드 아웃 */
      callHook(hooks, 'onFadeOut', 'fade_out', { phase: 'fade_out', seq: nextSeq, from, to: { zoneId: zone.id, spawnTag: sp.tag }, durationMs: FADE.outMs, via, source }, calls, steps, errors);
      /* ② BGM 8곡 자동 매칭 크로스페이드 키 */
      callHook(hooks, 'onBgm', 'bgm', Object.assign({ phase: 'bgm', seq: nextSeq, zoneId: zone.id }, bgm), calls, steps, errors);
      /* ③ 평화 구역 직립 대기 플래그 */
      callHook(hooks, 'onStance', 'stance', { phase: 'peace', seq: nextSeq, zoneId: zone.id, peace, stance, idlePose: stance, combatCrouch: !peace }, calls, steps, errors);
      /* ④ 안전지대(몬스터 진입/공격 차단) 플래그 */
      callHook(hooks, 'onSafeZone', 'safe', Object.assign({ phase: 'safe', seq: nextSeq, zoneId: zone.id }, flags), calls, steps, errors);
      /* ⑤ 스폰 좌표/방향 정합성 */
      callHook(hooks, 'onSpawn', 'spawn', { phase: 'spawn', seq: nextSeq, zoneId: zone.id, spawn: to, x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw, spawnTag: sp.tag, spawnFallback: sp.fallback, remembered }, calls, steps, errors);
      /* ⑥ 페이드 인 */
      callHook(hooks, 'onFadeIn', 'fade_in', {
        phase: 'fade_in', seq: nextSeq, zoneId: zone.id, zoneName: zone.name, zoneSub: zone.sub, name: zone.name, sub: zone.sub, kind: zone.kind, sceneKey: zone.sceneKey,
        spawn: to, bgmTrack: track, stance, safe, durationMs: FADE.inMs
      }, calls, steps, errors);
    } finally {
      transitioning = false;
    }

    /* 상태 확정 */
    state = {
      zoneId: zone.id, spawnTag: sp.tag, x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw,
      timeOfDay: nextTimeOfDay, bossMusic: nextBoss,
      visited: Object.assign({}, state.visited, { [zone.id]: true }),
      returnAnchors: state.returnAnchors,
      villageReturn: state.villageReturn,
      seq: nextSeq,
      transitionCount: state.transitionCount + 1,
      lastTransition: { seq: nextSeq, from: from.zoneId, to: zone.id, via, source }
    };

    return {
      ok: true, seq: nextSeq, from, to, zone: zone.id, zoneName: zone.name,
      bgm, peace, stance, idlePose: stance, safe, monstersBlocked: safe, attackBlocked: safe, safeArea: zone.safeArea || null,
      fade: { outMs: FADE.outMs, inMs: FADE.inMs },
      steps, hooks: calls, hookErrors: errors, via, source
    };
  }

  function setTimeOfDay(tod) {
    const next = tod === 'night' ? 'night' : 'day';
    const prevTrack = currentTrack();
    if (state.timeOfDay === next) return { ok: true, timeOfDay: next, track: prevTrack, prevTrack, changed: false };
    state = Object.assign({}, state, { timeOfDay: next });
    const track = currentTrack();
    const changed = track !== prevTrack;
    if (changed && typeof baseHooks.onBgm === 'function') {
      try { baseHooks.onBgm(Object.assign({ phase: 'bgm', seq: state.seq, zoneId: state.zoneId, reason: 'time_of_day' }, { track, prevTrack, changed, timeOfDay: next, boss: state.bossMusic }, bgmInfo(track))); } catch (e) { /* noop */ }
    }
    return { ok: true, timeOfDay: next, track, prevTrack, changed };
  }

  function setBossMusic(on) {
    const zone = getZone(state.zoneId);
    const next = !!on && !!zone.bossBgm;
    const prevTrack = currentTrack(false);
    state = Object.assign({}, state, { bossMusic: next });
    const track = currentTrack();
    const changed = track !== prevTrack;
    if (changed && typeof baseHooks.onBgm === 'function') {
      try { baseHooks.onBgm(Object.assign({ phase: 'bgm', seq: state.seq, zoneId: state.zoneId, reason: 'boss' }, { track, prevTrack, changed, timeOfDay: state.timeOfDay, boss: next }, bgmInfo(track))); } catch (e) { /* noop */ }
    }
    return { ok: true, bossMusic: next, track, prevTrack, changed, supported: !!zone.bossBgm };
  }

  /** 마을 귀환 포탈 — 사냥터·던전 어디서든 마을 광장 복귀 + 직전 위치 기억 */
  function returnToTown(payload) {
    payload = (payload && typeof payload === 'object') ? payload : {};
    const zone = getZone(state.zoneId);
    const rp = zone && zone.returnPortal;
    if (!rp) return reject(state.zoneId === 'village' ? 'already_in_town' : 'no_return_portal', { zoneId: state.zoneId }, payload);
    const fallbackSpawn = zone.spawns[PORTAL_RETURN_TAG] || zone.spawns.default;
    let anchor = { x: fallbackSpawn.x, y: fallbackSpawn.y, z: fallbackSpawn.z, yaw: normalizeYaw(fallbackSpawn.yaw) };
    const pos = payload.position;
    if (pos && isFiniteNum(pos.x) && isFiniteNum(pos.z) && isInBounds(zone.bounds, pos.x, pos.z)) {
      anchor = {
        x: pos.x, y: isFiniteNum(pos.y) ? pos.y : fallbackSpawn.y, z: pos.z,
        yaw: isFiniteNum(pos.yaw) ? normalizeYaw(pos.yaw) : normalizeYaw(fallbackSpawn.yaw)
      };
    }
    const via = typeof payload.via === 'string' && payload.via ? payload.via : 'portal';
    const source = typeof payload.source === 'string' && payload.source ? payload.source : TOWN_PORTAL_SOURCE;
    const portalId = typeof payload.portalId === 'string' ? payload.portalId : (rp.portalId || null);

    const res = transitionTo('village', TOWN_PORTAL_ARRIVAL, { via: 'town_portal_return', source, hooks: payload.hooks, timeOfDay: payload.timeOfDay });
    if (!res.ok) return res;

    const savedAnchor = { zoneId: zone.id, x: anchor.x, y: anchor.y, z: anchor.z, yaw: anchor.yaw, portalId, via, source, at: res.seq };
    state = Object.assign({}, state, {
      returnAnchors: Object.assign({}, state.returnAnchors, { [zone.id]: savedAnchor }),
      villageReturn: { fromZoneId: zone.id, at: res.seq, via, portalId }
    });
    return Object.assign({}, res, { returnedFrom: zone.id, rememberedAnchor: Object.assign({}, savedAnchor) });
  }

  /** 마을 귀환 포탈로 떠났던 마지막 장소의 포탈 앞으로 재진입 */
  function reenterLastZone(tOpts) {
    const vr = state.villageReturn;
    if (!vr || !getZone(vr.fromZoneId)) return reject('no_last_zone', {}, tOpts);
    const o = Object.assign({}, (tOpts && typeof tOpts === 'object') ? tOpts : {}, { via: 'portal_return', source: TOWN_PORTAL_SOURCE });
    return transitionTo(vr.fromZoneId, PORTAL_RETURN_TAG, o);
  }

  function serializeState() { return serializeWorldState(state); }

  function hydrateState(raw, hOpts) {
    const res = hydrateWorldState(raw, hOpts);
    state = res.state;
    transitioning = false;
    return { ok: res.ok, fallback: res.fallback, reason: res.reason, warnings: res.warnings.slice(), zoneId: state.zoneId, spawnTag: state.spawnTag };
  }

  function save(storage) {
    const st = usableStorage(storage) || fixedStorage || defaultStorageRef();
    if (!st) return { ok: false, reason: 'no_storage' };
    try {
      st.setItem(storageKey, JSON.stringify(serializeState()));
      return { ok: true, key: storageKey };
    } catch (e) {
      return { ok: false, reason: 'storage_write_failed', message: String((e && e.message) || e) };
    }
  }

  function load(storage, hOpts) {
    const st = usableStorage(storage) || fixedStorage || defaultStorageRef();
    if (!st) return { ok: false, reason: 'no_storage', fallback: false };
    let raw;
    try { raw = st.getItem(storageKey); } catch (e) { return { ok: false, reason: 'storage_read_failed', fallback: false, message: String((e && e.message) || e) }; }
    if (raw === null || raw === undefined || raw === '') return { ok: false, reason: 'empty', fallback: false };
    return hydrateState(raw, hOpts);
  }

  function reset(zoneId, spawnTag) {
    const z = resolveZoneId(zoneId) || 'village';
    state = defaultWorldState(z);
    if (spawnTag !== undefined) {
      const sp = resolveSpawn(z, spawnTag);
      state.spawnTag = sp.tag; state.x = sp.x; state.y = sp.y; state.z = sp.z; state.yaw = sp.yaw;
    }
    transitioning = false;
    disposed = false;
    return { ok: true, zoneId: state.zoneId, spawnTag: state.spawnTag };
  }

  function dispose() { disposed = true; transitioning = false; }

  return {
    MODULE_ID, MODULE_VERSION,
    /** 상태 스냅샷(직렬화 사본) */
    getState: serializeState,
    getZoneId: () => state.zoneId,
    getSpawnTag: () => state.spawnTag,
    getPosition: () => ({ x: state.x, y: state.y, z: state.z, yaw: state.yaw }),
    getZone: (zoneId) => getZone(zoneId === undefined ? state.zoneId : zoneId),
    getSpawn: () => ({ zoneId: state.zoneId, spawnTag: state.spawnTag, x: state.x, y: state.y, z: state.z, yaw: state.yaw }),
    getBgm: () => currentTrack(),
    getTimeOfDay: () => state.timeOfDay,
    getFlags: () => {
      const zone = getZone(state.zoneId);
      const peace = zone.peace === true, safe = zone.safe === true;
      return { zoneId: zone.id, peace, stance: stanceFor(zone.id), idlePose: stanceFor(zone.id), safe, monstersBlocked: safe, attackBlocked: safe, safeArea: zone.safeArea || null };
    },
    getReturnAnchor: (zoneId) => { const id = resolveZoneId(zoneId) || state.zoneId; return state.returnAnchors[id] ? Object.assign({}, state.returnAnchors[id]) : null; },
    getVillageReturn: () => (state.villageReturn ? Object.assign({}, state.villageReturn) : null),
    isSafeAt: (x, z, zoneId) => isSafeAt(zoneId === undefined ? state.zoneId : zoneId, x, z),
    transitionTo, setTimeOfDay, setBossMusic, returnToTown, reenterLastZone,
    serializeState, hydrateState, save, load, reset, dispose
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   11. 기본 내보내기 · 전역 노출(선택 — classic 스크립트에서도 접근 가능하게)
   ═══════════════════════════════════════════════════════════════════════════ */
const Act1WorldRouter = {
  MODULE_ID, MODULE_VERSION, ROUTER_VERSION, STORAGE_KEY, TOWN_PORTAL_SOURCE, TOWN_PORTAL_ARRIVAL, PORTAL_RETURN_TAG,
  FADE, CROSSFADE_MS, BGM_TRACKS, BGM, VILLAGE_SAFE_AREA, ACT1_MAP_V4, ACT1_ZONES, ACT1_ZONE_IDS, CORE_ZONE_IDS, ZONE_ALIASES,
  normalizeYaw, yawToDir, isInBounds, resolveZoneId, getZone, listZones, neighbors, findPath, analyzeGraph,
  resolveSpawn, resolveBgm, bgmInfo, isPeaceZone, isSafeZone, stanceFor, palisadeRadiusAt, isSafeAt,
  verifyMapContract, computeTransition, serializeWorldState, hydrateWorldState, createWorldRouter
};
export default Act1WorldRouter;

/* 브라우저 classic 스크립트 호환 — window 가 있으면 전역에도 등록(모듈 로드 자체는 ESM) */
try {
  if (typeof globalThis !== 'undefined' && globalThis.window === globalThis) globalThis.Act1WorldRouter = Act1WorldRouter;
} catch (e) { /* noop */ }
