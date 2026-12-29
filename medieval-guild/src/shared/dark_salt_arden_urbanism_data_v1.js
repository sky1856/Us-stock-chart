/**
 * dark_salt_arden_urbanism_data_v1.js
 *
 * 2막 아덴성 외곽 대도시(카르카손·로텐부르크 중세 도시학 기준)
 * 배치 데이터 및 보행 경로 그래프 순수 모듈 (Batch 13).
 *
 * 격리 및 품질 원칙:
 * - import 0 / 외부 의존성 0 / Math.random 0 (결정론적 상수 데이터 + Mulberry32)
 * - 모든 좌표는 미터(m) 단위 XZ 평면, 중심 [0, 0] (+z = 남쪽 정문/바비칸, -z = 북쪽 내성 절벽)
 * - 모든 export 객체·배열 deepFreeze 불변 처리
 * - 본편 파일 미수정 (CHOCO 배선 전 초안 데이터·경로 모듈)
 */

export const MODULE_ID = 'dark_salt_arden_urbanism_data_v1';
export const MODULE_VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'pure_data_and_path_graph',
  deps: Object.freeze([]),
  deterministic: true,
  imports: 0,
  externalDeps: 0,
  applied: false,
  verified: false,
});

const FORBIDDEN_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty',
]);

function deepFreeze(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) {
    deepFreeze(value[key]);
  }
  return value;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function round4(n) {
  return Math.round(n * 10000) / 10000;
}

/** 결정론적 시드 기반 PRNG (Mulberry32). Math.random 대체. */
export function createSeededRng(seed = 20261229) {
  let state = (Number(seed) >>> 0) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function polar(radius, angleDeg) {
  const rad = (angleDeg * Math.PI) / 180;
  return [round2(Math.cos(rad) * radius), round2(Math.sin(rad) * radius)];
}

function dist2D(a, b) {
  const dx = a[0] - b[0];
  const dz = a[1] - b[1];
  return Math.hypot(dx, dz);
}

// ---------------------------------------------------------------------------
// 1. 구역 조닝 & 이중 성벽 좌표계
// ---------------------------------------------------------------------------

const OUTER_WALL_RADIUS = 68.0;
const INNER_WALL_RADIUS = 50.0;
const MOAT_INNER_RADIUS = 74.0;
const MOAT_OUTER_RADIUS = 84.0;

function buildTowers(count, radius, startDeg, towerType, towerRadiusM, heightM, prefix) {
  const list = [];
  const stepDeg = 360 / count;
  for (let i = 0; i < count; i++) {
    const angleDeg = (startDeg + i * stepDeg) % 360;
    const [x, z] = polar(radius, angleDeg);
    list.push({
      id: `${prefix}_${i + 1}`,
      type: towerType,
      angleDeg: round2(angleDeg),
      pos: [x, z],
      radiusM: towerRadiusM,
      heightM,
    });
  }
  return list;
}

const outerWall = {
  id: 'outer_wall',
  radiusM: OUTER_WALL_RADIUS,
  thicknessM: 2.8,
  heightM: 9.8,
  towerCount: 8,
  towerSpacingArcM: round2((2 * Math.PI * OUTER_WALL_RADIUS) / 8), // ~53.41m (게임 스케일 축소)
  glacis: {
    baseOffsetM: 4.2,
    heightM: 3.6,
    slopeDeg: 38.0,
    materialTag: 'ashlar_battered_limestone',
  },
  gates: [
    { id: 'outer_gate_south', pos: [0, OUTER_WALL_RADIUS], widthM: 6.0, azimuthRad: 0 },
    { id: 'outer_gate_east', pos: [OUTER_WALL_RADIUS, 0], widthM: 5.0, azimuthRad: round4(Math.PI / 2) },
  ],
  towers: buildTowers(8, OUTER_WALL_RADIUS, 22.5, 'round_bastion', 4.2, 13.5, 'outer_tower'),
};

const innerWall = {
  id: 'inner_wall',
  radiusM: INNER_WALL_RADIUS,
  thicknessM: 3.2,
  heightM: 14.5,
  towerCount: 12,
  towerSpacingArcM: round2((2 * Math.PI * INNER_WALL_RADIUS) / 12), // ~26.18m (외성벽보다 조밀)
  gates: [
    { id: 'inner_gate_south', pos: [0, INNER_WALL_RADIUS], widthM: 6.0, azimuthRad: 0 },
    { id: 'inner_gate_east', pos: [INNER_WALL_RADIUS, 0], widthM: 5.0, azimuthRad: round4(Math.PI / 2) },
  ],
  towers: buildTowers(12, INNER_WALL_RADIUS, 15.0, 'horseshoe_tower', 3.6, 18.2, 'inner_tower'),
};

const zwinger = {
  id: 'zwinger_ring',
  innerRadiusM: round2(INNER_WALL_RADIUS + innerWall.thicknessM / 2), // 51.6m
  outerRadiusM: round2(OUTER_WALL_RADIUS - outerWall.thicknessM / 2), // 66.6m
  widthM: round2((OUTER_WALL_RADIUS - outerWall.thicknessM / 2) - (INNER_WALL_RADIUS + innerWall.thicknessM / 2)), // 15.0m
  centerRadiusM: 59.1,
  elevationM: 0.4,
  role: 'killing_ground_buffer_corridor',
};

const moat = {
  id: 'wet_moat',
  innerRadiusM: MOAT_INNER_RADIUS,
  outerRadiusM: MOAT_OUTER_RADIUS,
  widthM: round2(MOAT_OUTER_RADIUS - MOAT_INNER_RADIUS),
  waterDepthM: 2.8,
  waterSurfaceY: -1.1,
  drawbridges: [
    {
      id: 'drawbridge_south',
      label: '남쪽 정문 도개교',
      pos: [0, 79.0],
      innerAnchor: [0, MOAT_INNER_RADIUS],
      outerAnchor: [0, MOAT_OUTER_RADIUS],
      widthM: 6.0,
      lengthM: 10.0,
      azimuthRad: 0,
    },
    {
      id: 'drawbridge_east',
      label: '동쪽 강변 도개교',
      pos: [79.0, 0],
      innerAnchor: [MOAT_INNER_RADIUS, 0],
      outerAnchor: [MOAT_OUTER_RADIUS, 0],
      widthM: 5.0,
      lengthM: 10.0,
      azimuthRad: round4(Math.PI / 2),
    },
  ],
  barbican: {
    id: 'barbican_main',
    pos: [0, 89.5],
    gatePassageWidthM: 5.4,
    forecourtPos: [0, 96.0],
    twinTowers: [
      { id: 'barbican_tower_west', pos: [-6.5, 89.5], radiusM: 3.4, heightM: 14.0 },
      { id: 'barbican_tower_east', pos: [6.5, 89.5], radiusM: 3.4, heightM: 14.0 },
    ],
  },
};

const citadel = {
  id: 'citadel_inner_keep',
  center: [0, -34.0],
  elevationM: 8.5,
  wallRadiusM: 15.0,
  wallHeightM: 16.0,
  wallThicknessM: 2.6,
  gatePos: [0, -19.0],
  keepPos: [0, -37.0],
  keepFootprintM: [12.0, 10.0],
  watchtowers: [
    { id: 'citadel_tower_nw', pos: [-11.5, -42.5], radiusM: 2.8, heightM: 22.0 },
    { id: 'citadel_tower_ne', pos: [11.5, -42.5], radiusM: 2.8, heightM: 22.0 },
    { id: 'citadel_tower_sw', pos: [-10.0, -23.0], radiusM: 2.6, heightM: 19.5 },
    { id: 'citadel_tower_se', pos: [10.0, -23.0], radiusM: 2.6, heightM: 19.5 },
  ],
};

const marketSquare = {
  id: 'market_square',
  center: [0, 8.0],
  widthM: 24.0,
  depthM: 20.0,
  fountain: { id: 'arden_town_fountain', pos: [0, 8.0], radiusM: 2.4, tiers: 2 },
  cathedral: { id: 'arden_cathedral', pos: [-17.5, 6.0], widthM: 9.0, depthM: 14.0, facing: 'east' },
  guildhall: { id: 'arden_guildhall', pos: [17.5, 6.0], widthM: 9.0, depthM: 12.0, facing: 'west' },
  stallSlots: [
    { id: 'stall_slot_nw', pos: [-6.5, 2.5], widthM: 3.4, depthM: 2.2, rotationRad: 0, propRef: 'b27-arden-market-stall-cloth' },
    { id: 'stall_slot_ne', pos: [6.5, 2.5], widthM: 3.4, depthM: 2.2, rotationRad: 0, propRef: 'b27-arden-market-stall-armorer' },
    { id: 'stall_slot_sw', pos: [-6.5, 13.5], widthM: 3.4, depthM: 2.2, rotationRad: round4(Math.PI), propRef: 'b27-arden-market-stall-cloth' },
    { id: 'stall_slot_se', pos: [6.5, 13.5], widthM: 3.4, depthM: 2.2, rotationRad: round4(Math.PI), propRef: 'b27-arden-market-stall-armorer' },
  ],
  wellPos: [-10.0, 15.5],
};

// ---------------------------------------------------------------------------
// 2. 부르가주 필지 24개 (도로에 직각으로 길게 뻗은 필지, 상호 OBB 중첩 0 보장)
//    v3.3.1: 내성 둔턱(성채 중심 0,-34 · 기슭 반경 22.6~27.1m) 좌우에 파묻혀 있던
//    NW·NE 북쪽 두 구역의 끝자리 2채씩(구 burgage_21/22 · 23/24)을 걷어내고,
//    남은 집들을 둔턱 기슭 밖 안전 호(arc 194°~219.5° · 320.5°~346°, 8.5° 간격)로 재배치했다.
//    → 모든 집 지붕 처마까지 둔턱 기슭 밖 여유 ≥ 2.19m (v3.3.0 기준선: 4채 파묻힘 · 최소 -6.13m)
// ---------------------------------------------------------------------------

function buildBurgageLots() {
  const rng = createSeededRng(13001);
  const lots = [];
  // 4개 구역 (SE, SW 각 8개 · NW, NE는 북쪽 citadel 둔턱 회피 각 4개 → 총 24개)
  const sectors = [
    { ward: 'ward_se', courtyardId: 'courtyard_se', radiusM: 36.5, startDeg: 14, endDeg: 76, count: 8, widthM: 3.8, depthM: 9.6 },
    { ward: 'ward_sw', courtyardId: 'courtyard_sw', radiusM: 36.5, startDeg: 104, endDeg: 166, count: 8, widthM: 3.8, depthM: 9.6 },
    { ward: 'ward_nw', courtyardId: 'courtyard_nw', radiusM: 38.0, startDeg: 194, endDeg: 219.5, count: 4, widthM: 3.8, depthM: 9.2 },
    { ward: 'ward_ne', courtyardId: 'courtyard_ne', radiusM: 38.0, startDeg: 320.5, endDeg: 346, count: 4, widthM: 3.8, depthM: 9.2 },
  ];

  let idx = 1;
  for (const s of sectors) {
    const step = s.count > 1 ? (s.endDeg - s.startDeg) / (s.count - 1) : 0;
    for (let i = 0; i < s.count; i++) {
      const angleDeg = s.startDeg + i * step;
      const rad = (angleDeg * Math.PI) / 180;
      const [x, z] = polar(s.radiusM, angleDeg);
      // depth축(로컬 +X)이 방사형으로 도로에 직각이 되도록 회전각 설정
      const overhang = rng() >= 0.35;
      const stories = overhang ? 2 + Math.floor(rng() * 2) : 2;
      lots.push({
        id: `burgage_${String(idx).padStart(2, '0')}`,
        ward: s.ward,
        zone: 'inner_city',
        pos: [x, z],
        widthM: s.widthM,
        depthM: s.depthM,
        rotationRad: round4(rad),
        angleDeg: round2(angleDeg),
        stories,
        overhangUpperFloor: overhang,
        innerCourtyardId: s.courtyardId,
      });
      idx += 1;
    }
  }
  return lots;
}

const burgageLots = buildBurgageLots();

const innerCourtyards = [
  { id: 'courtyard_se', ward: 'ward_se', pos: [20.5, 20.5], radiusM: 3.5 },
  { id: 'courtyard_sw', ward: 'ward_sw', pos: [-20.5, 20.5], radiusM: 3.5 },
  { id: 'courtyard_nw', ward: 'ward_nw', pos: [-25.0, -14.0], radiusM: 3.2 },
  { id: 'courtyard_ne', ward: 'ward_ne', pos: [25.0, -14.0], radiusM: 3.2 },
];

// ---------------------------------------------------------------------------
// 3. 포부르(성밖 외곽 지구) — 해자(84m) 바깥 전용
// ---------------------------------------------------------------------------

const faubourg = {
  id: 'faubourg_outer',
  zone: 'outer_faubourg',
  dock: {
    id: 'faubourg_dock',
    pos: [102.0, 0.0],
    widthM: 8.0,
    depthM: 18.0,
    riverAxis: 'north_south',
  },
  jettyCrane: {
    id: 'faubourg_jetty_crane',
    pos: [106.0, 7.5],
    radiusM: 2.5,
    propRef: 'b27-arden-wooden-jetty-crane',
  },
  warehouse: {
    id: 'faubourg_warehouse',
    pos: [98.0, -14.0],
    widthM: 10.0,
    depthM: 7.0,
  },
  stable: {
    id: 'faubourg_stable',
    pos: [96.0, 18.0],
    widthM: 10.0,
    depthM: 6.5,
  },
  windmills: [
    { id: 'faubourg_windmill_1', pos: [-92.0, 62.0], radiusM: 4.5, propRef: 'b27-arden-windmill-sail' },
    { id: 'faubourg_windmill_2', pos: [-106.0, 48.0], radiusM: 4.5, propRef: 'b27-arden-windmill-sail' },
  ],
  wheatFields: [
    { id: 'wheat_field_1', pos: [-98.0, 22.0], widthM: 14.0, depthM: 10.0 },
    { id: 'wheat_field_2', pos: [-108.0, 0.0], widthM: 14.0, depthM: 10.0 },
    { id: 'wheat_field_3', pos: [-96.0, -24.0], widthM: 14.0, depthM: 10.0 },
  ],
  cottages: [
    { id: 'faubourg_cottage_1', pos: [26.0, 96.0], widthM: 5.0, depthM: 4.2 },
    { id: 'faubourg_cottage_2', pos: [35.0, 98.0], widthM: 5.0, depthM: 4.2 },
    { id: 'faubourg_cottage_3', pos: [44.0, 95.0], widthM: 4.8, depthM: 4.0 },
    { id: 'faubourg_cottage_4', pos: [-26.0, 96.0], widthM: 5.2, depthM: 4.2 },
    { id: 'faubourg_cottage_5', pos: [-36.0, 99.0], widthM: 5.0, depthM: 4.2 },
  ],
};

// ---------------------------------------------------------------------------
// 4. 전술적 유기적 가로망 & 보행 경로 그래프
// ---------------------------------------------------------------------------

const RAW_NODES = [
  // 바비칸 · 남쪽 대가로(High Street)
  { id: 'barbicanForecourt', pos: [0, 96.0], zone: 'outer_faubourg', roadClass: 'approach' },
  { id: 'barbicanMain', pos: [0, 89.5], zone: 'outer_faubourg', roadClass: 'gate' },
  { id: 'drawbridgeSouthOuter', pos: [0, 84.0], zone: 'bridge', roadClass: 'bridge' },
  { id: 'drawbridgeSouthInner', pos: [0, 74.0], zone: 'bridge', roadClass: 'bridge' },
  { id: 'outerGateSouth', pos: [0, 68.0], zone: 'zwinger', roadClass: 'high_street' },
  { id: 'zwingerSouth', pos: [0, 59.1], zone: 'zwinger', roadClass: 'zwinger_ring' },
  { id: 'innerGateSouth', pos: [0, 50.0], zone: 'inner_city', roadClass: 'high_street' },
  { id: 'highStreetMid', pos: [0, 29.0], zone: 'inner_city', roadClass: 'high_street' },

  // 중앙 시장 광장 · 내성
  { id: 'marketSquare', pos: [0, 8.0], zone: 'inner_city', roadClass: 'plaza' },
  { id: 'marketNorth', pos: [0, -2.0], zone: 'inner_city', roadClass: 'high_street' },
  { id: 'cathedralFront', pos: [-11.5, 6.0], zone: 'inner_city', roadClass: 'plaza' },
  { id: 'guildhallFront', pos: [11.5, 6.0], zone: 'inner_city', roadClass: 'plaza' },
  { id: 'citadelApproach', pos: [0, -11.0], zone: 'inner_city', roadClass: 'high_street' },
  { id: 'citadelGate', pos: [0, -19.0], zone: 'citadel', roadClass: 'gate' },
  { id: 'citadelKeep', pos: [0, -34.0], zone: 'citadel', roadClass: 'citadel' },

  // 좁고 굽은 내부 골목 링 (내부 중정 연결)
  { id: 'alleySE', pos: [20.5, 20.5], zone: 'inner_city', roadClass: 'narrow_alley' },
  { id: 'alleySW', pos: [-20.5, 20.5], zone: 'inner_city', roadClass: 'narrow_alley' },
  { id: 'alleyNW', pos: [-25.0, -14.0], zone: 'inner_city', roadClass: 'narrow_alley' },
  { id: 'alleyNE', pos: [25.0, -14.0], zone: 'inner_city', roadClass: 'narrow_alley' },
  { id: 'innerGateEast', pos: [50.0, 0.0], zone: 'inner_city', roadClass: 'east_street' },
  { id: 'innerRingEast', pos: [29.0, 0.0], zone: 'inner_city', roadClass: 'east_street' },
  { id: 'innerRingWest', pos: [-29.0, 0.0], zone: 'inner_city', roadClass: 'west_lane' },

  // 츠빙거(완충 회랑) & 동쪽 도개교
  { id: 'zwingerEast', pos: [59.1, 0.0], zone: 'zwinger', roadClass: 'zwinger_ring' },
  { id: 'zwingerSE', pos: [41.8, 41.8], zone: 'zwinger', roadClass: 'zwinger_ring' },
  { id: 'outerGateEast', pos: [68.0, 0.0], zone: 'zwinger', roadClass: 'east_street' },
  { id: 'drawbridgeEastInner', pos: [74.0, 0.0], zone: 'bridge', roadClass: 'bridge' },
  { id: 'drawbridgeEastOuter', pos: [84.0, 0.0], zone: 'bridge', roadClass: 'bridge' },

  // 포부르(성밖 외곽 지구)
  { id: 'faubourgEastRoad', pos: [92.0, 0.0], zone: 'outer_faubourg', roadClass: 'faubourg_road' },
  { id: 'faubourgDock', pos: [102.0, 0.0], zone: 'outer_faubourg', roadClass: 'dock' },
  { id: 'faubourgWarehouse', pos: [98.0, -14.0], zone: 'outer_faubourg', roadClass: 'faubourg_road' },
  { id: 'faubourgStable', pos: [96.0, 18.0], zone: 'outer_faubourg', roadClass: 'faubourg_road' },
  { id: 'faubourgSouthEast', pos: [35.0, 95.0], zone: 'outer_faubourg', roadClass: 'faubourg_road' },
  { id: 'faubourgSouthWest', pos: [-35.0, 95.0], zone: 'outer_faubourg', roadClass: 'faubourg_road' },
  { id: 'faubourgMillRoad', pos: [-78.0, 82.0], zone: 'outer_faubourg', roadClass: 'country_road' },
  { id: 'faubourgWindmill', pos: [-92.0, 62.0], zone: 'outer_faubourg', roadClass: 'mill_hill' },
  { id: 'faubourgWindmill2', pos: [-106.0, 48.0], zone: 'outer_faubourg', roadClass: 'mill_hill' },
  { id: 'faubourgFields', pos: [-98.0, 22.0], zone: 'outer_faubourg', roadClass: 'field_track' },
];

const NODE_BY_ID = new Map(RAW_NODES.map((n) => [n.id, n]));

const EDGE_PAIRS = [
  // 남쪽 바비칸 → 광장 → 성채
  ['barbicanForecourt', 'barbicanMain', 'approach'],
  ['barbicanMain', 'drawbridgeSouthOuter', 'gate'],
  ['drawbridgeSouthOuter', 'drawbridgeSouthInner', 'bridge'],
  ['drawbridgeSouthInner', 'outerGateSouth', 'bridge'],
  ['outerGateSouth', 'zwingerSouth', 'high_street'],
  ['zwingerSouth', 'innerGateSouth', 'high_street'],
  ['innerGateSouth', 'highStreetMid', 'high_street'],
  ['highStreetMid', 'marketSquare', 'high_street'],
  ['marketSquare', 'marketNorth', 'plaza'],
  ['marketSquare', 'cathedralFront', 'plaza'],
  ['marketSquare', 'guildhallFront', 'plaza'],
  ['marketNorth', 'citadelApproach', 'high_street'],
  ['citadelApproach', 'citadelGate', 'high_street'],
  ['citadelGate', 'citadelKeep', 'citadel'],

  // 내부 골목 & 동/서 가로망
  ['highStreetMid', 'alleySE', 'narrow_alley'],
  ['highStreetMid', 'alleySW', 'narrow_alley'],
  ['guildhallFront', 'alleySE', 'narrow_alley'],
  ['cathedralFront', 'alleySW', 'narrow_alley'],
  ['guildhallFront', 'innerRingEast', 'east_street'],
  ['cathedralFront', 'innerRingWest', 'west_lane'],
  ['innerRingEast', 'alleyNE', 'narrow_alley'],
  ['innerRingWest', 'alleyNW', 'narrow_alley'],
  ['alleyNE', 'marketNorth', 'narrow_alley'],
  ['alleyNW', 'marketNorth', 'narrow_alley'],
  ['innerRingEast', 'innerGateEast', 'east_street'],

  // 츠빙거 & 동쪽 도개교
  ['zwingerSouth', 'zwingerSE', 'zwinger_ring'],
  ['zwingerSE', 'zwingerEast', 'zwinger_ring'],
  ['innerGateEast', 'zwingerEast', 'east_street'],
  ['zwingerEast', 'outerGateEast', 'east_street'],
  ['outerGateEast', 'drawbridgeEastInner', 'east_street'],
  ['drawbridgeEastInner', 'drawbridgeEastOuter', 'bridge'],

  // 포부르 강변 부두 & 창고/마구간
  ['drawbridgeEastOuter', 'faubourgEastRoad', 'faubourg_road'],
  ['faubourgEastRoad', 'faubourgDock', 'dock'],
  ['faubourgEastRoad', 'faubourgWarehouse', 'faubourg_road'],
  ['faubourgEastRoad', 'faubourgStable', 'faubourg_road'],

  // 포부르 남쪽 민가 클러스터 & 서쪽 풍차/밀밭
  ['barbicanForecourt', 'faubourgSouthEast', 'faubourg_road'],
  ['faubourgSouthEast', 'faubourgStable', 'faubourg_road'],
  ['barbicanForecourt', 'faubourgSouthWest', 'faubourg_road'],
  ['faubourgSouthWest', 'faubourgMillRoad', 'country_road'],
  ['faubourgMillRoad', 'faubourgWindmill', 'country_road'],
  ['faubourgWindmill', 'faubourgWindmill2', 'mill_hill'],
  ['faubourgWindmill2', 'faubourgFields', 'field_track'],
];

const RAW_EDGES = EDGE_PAIRS.map(([from, to, roadClass], i) => {
  const a = NODE_BY_ID.get(from);
  const b = NODE_BY_ID.get(to);
  if (!a || !b) throw new Error(`Invalid edge endpoint: ${from} -> ${to}`);
  return {
    id: `edge_${String(i + 1).padStart(2, '0')}`,
    from,
    to,
    roadClass,
    distanceM: round2(dist2D(a.pos, b.pos)),
    bidirectional: true,
  };
});

const ADJACENCY = new Map();
for (const n of RAW_NODES) ADJACENCY.set(n.id, []);
for (const e of RAW_EDGES) {
  ADJACENCY.get(e.from).push({ to: e.to, weight: e.distanceM, edgeId: e.id });
  if (e.bidirectional) {
    ADJACENCY.get(e.to).push({ to: e.from, weight: e.distanceM, edgeId: e.id });
  }
}
for (const list of ADJACENCY.values()) {
  list.sort((a, b) => a.to.localeCompare(b.to));
}

export const KEY_LANDMARKS = Object.freeze([
  'barbicanMain',
  'marketSquare',
  'citadelGate',
  'faubourgDock',
  'faubourgWindmill',
]);

/**
 * 결정론적 다익스트라 최단 경로 탐색 헬퍼.
 * - 잘못된/프로토타입 오염 ID 입력 시 fail-closed ({ ok: false, error }) 반환
 * - 동일 거리 시 사전순 nodeId로 tie-break하여 실행 간 결과 100% 일치
 */
export function findPath(fromId, toId) {
  if (typeof fromId !== 'string' || !fromId || FORBIDDEN_KEYS.has(fromId)) {
    return Object.freeze({ ok: false, error: 'INVALID_FROM_ID', path: Object.freeze([]), totalDistanceM: 0 });
  }
  if (typeof toId !== 'string' || !toId || FORBIDDEN_KEYS.has(toId)) {
    return Object.freeze({ ok: false, error: 'INVALID_TO_ID', path: Object.freeze([]), totalDistanceM: 0 });
  }
  if (!NODE_BY_ID.has(fromId)) {
    return Object.freeze({ ok: false, error: 'UNKNOWN_FROM_NODE', path: Object.freeze([]), totalDistanceM: 0 });
  }
  if (!NODE_BY_ID.has(toId)) {
    return Object.freeze({ ok: false, error: 'UNKNOWN_TO_NODE', path: Object.freeze([]), totalDistanceM: 0 });
  }
  if (fromId === toId) {
    return Object.freeze({ ok: true, path: Object.freeze([fromId]), totalDistanceM: 0, edgeIds: Object.freeze([]) });
  }

  const dist = new Map();
  const prev = new Map();
  const prevEdge = new Map();
  const visited = new Set();
  for (const n of RAW_NODES) dist.set(n.id, Infinity);
  dist.set(fromId, 0);

  while (visited.size < RAW_NODES.length) {
    let curr = null;
    let best = Infinity;
    for (const n of RAW_NODES) {
      if (visited.has(n.id)) continue;
      const d = dist.get(n.id);
      if (d < best || (d === best && d < Infinity && (curr === null || n.id < curr))) {
        best = d;
        curr = n.id;
      }
    }
    if (curr === null || best === Infinity) break;
    if (curr === toId) break;
    visited.add(curr);
    for (const adj of ADJACENCY.get(curr)) {
      if (visited.has(adj.to)) continue;
      const alt = best + adj.weight;
      if (alt < dist.get(adj.to)) {
        dist.set(adj.to, alt);
        prev.set(adj.to, curr);
        prevEdge.set(adj.to, adj.edgeId);
      }
    }
  }

  if (!prev.has(toId)) {
    return Object.freeze({ ok: false, error: 'UNREACHABLE', path: Object.freeze([]), totalDistanceM: 0 });
  }

  const path = [];
  const edgeIds = [];
  let step = toId;
  while (step !== undefined) {
    path.push(step);
    if (prevEdge.has(step)) edgeIds.push(prevEdge.get(step));
    step = prev.get(step);
  }
  path.reverse();
  edgeIds.reverse();
  return Object.freeze({
    ok: true,
    path: Object.freeze(path),
    edgeIds: Object.freeze(edgeIds),
    totalDistanceM: round2(dist.get(toId)),
  });
}

/** 회전된 직사각형(OBB) 4꼭짓점 반환 — SAT 중첩 검증 및 배선 렌더 공용. */
export function getLotCorners(lot) {
  const [cx, cz] = lot.pos;
  const hw = lot.depthM / 2; // 로컬 X = 방사형 깊이
  const hh = lot.widthM / 2; // 로컬 Z = 도로 폭 방향
  const c = Math.cos(lot.rotationRad);
  const s = Math.sin(lot.rotationRad);
  const locals = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ];
  return locals.map(([lx, lz]) => [round4(cx + lx * c - lz * s), round4(cz + lx * s + lz * c)]);
}

export const ARDEN_URBANISM_DATA = deepFreeze({
  meta: {
    moduleId: MODULE_ID,
    version: MODULE_VERSION,
    coordinateSystem: 'XZ_meters_center_0_0_south_plus_z',
    referenceCities: ['Carcassonne', 'Rothenburg_ob_der_Tauber'],
  },
  outerWall,
  zwinger,
  innerWall,
  moat,
  citadel,
  marketSquare,
  burgageLots,
  innerCourtyards,
  faubourg,
  streetGraph: {
    nodes: RAW_NODES,
    edges: RAW_EDGES,
    keyLandmarks: KEY_LANDMARKS,
  },
});

export default ARDEN_URBANISM_DATA;
