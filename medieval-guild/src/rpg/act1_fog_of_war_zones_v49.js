// act1_fog_of_war_zones_v49.js — III5
// 1막 던전/카타콤 6개 구역 포그-오브-워 시야 반경·초기 공개 구역 데이터 테이블 + 순수 계획 함수.
//
// 범위: 데이터 테이블과 순수 함수만 제공한다. 렌더링·DOM·난수 없음.
// 초코 v4.9 4탄 포그 모듈(PR #368, darkchoco_fogofwar_decals_rvo_v49.js)과 규격 충돌을 피하기 위해:
//   - 월드 영역은 같은 60x60, 중심 [0,0] (x/z ∈ [-30, 30])을 쓴다.
//   - 밝기 규약은 같다: 미탐험 0 · 탐험 반음영 exploredShade(기본 0.5 부근) · 현재 시야 1.
//   - 미니맵 상태색은 PR #368 FOG_MINIMAP_COLORS와 동일 값을 상수로 재선언한다(상호 import 없음).
//   - 이 모듈은 DataTexture/오버레이를 만들지 않는다. 통합 시 구역별 visionRadius/exploredShade를
//     포그 모듈의 setVisionRadius/setExploredShade 등에 주입하는 데이터 공급원 역할만 한다.
//
// 숫자(시야 반경·반음영 밝기·구역 경계)는 전부 테스트 가설이다. VERIFICATION_LEVELS 참조.

export const VERIFICATION_LEVELS = Object.freeze({
  hypothesis: '가설', // 숫자 테스트 가설 — 실플레이/실기기 검증 전
  contract: '계약', // 이 모듈 내부 불변식(단조 증가 등) — QA로 검증됨
  unverified: '미검증', // 본편 통합·실제 포그 렌더·실기기 — 미검증
});

export const FOG_ZONE_LIMITS = Object.freeze({
  zoneCount: 6,
  worldMin: -30,
  worldMax: 30,
  visionRadiusMin: 4,
  visionRadiusMax: 12,
  exploredShadeMin: 0.3,
  exploredShadeMax: 0.65,
  maxRevision: 1000000,
});

// PR #368 FOG_MINIMAP_COLORS와 동일 값 (미탐험/탐험/현재 시야).
export const FOG_STATE_MINIMAP_COLORS = Object.freeze({
  unexplored: Object.freeze([4, 6, 12]),
  explored: Object.freeze([70, 88, 118]),
  visible: Object.freeze([238, 224, 178]),
});

export const FOG_ZONE_STATES = Object.freeze(['visible', 'explored', 'unexplored']);

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

// 6구역이 월드 [-30,30]x[-30,30]을 3열 x 2행으로 빈틈없이 나눈다.
// 경계 규칙: min 포함, max 제외. 단 월드 최대 경계(30)는 포함한다(zoneAtPosition 참조).
// minimapColor는 구역 식별용 강조색 규격이며, 상태색(FOG_STATE_MINIMAP_COLORS)과 별개다.
export const ACT1_FOG_ZONES = deepFreeze([
  {
    id: 'entrance_hall',
    nameKo: '입구 회랑',
    center: { x: -20, z: -15 },
    bounds: { minX: -30, maxX: -10, minZ: -30, maxZ: 0 },
    visionRadius: 9,
    exploredShade: 0.55,
    initiallyRevealed: true,
    minimapColor: [196, 178, 128],
  },
  {
    id: 'flooded_crypt',
    nameKo: '침수 묘실',
    center: { x: 0, z: -15 },
    bounds: { minX: -10, maxX: 10, minZ: -30, maxZ: 0 },
    visionRadius: 7.5,
    exploredShade: 0.45,
    initiallyRevealed: false,
    minimapColor: [84, 128, 160],
  },
  {
    id: 'bone_chapel',
    nameKo: '뼈 예배당',
    center: { x: 20, z: -15 },
    bounds: { minX: 10, maxX: 30, minZ: -30, maxZ: 0 },
    visionRadius: 8,
    exploredShade: 0.5,
    initiallyRevealed: false,
    minimapColor: [206, 198, 176],
  },
  {
    id: 'salt_vault',
    nameKo: '소금 저장고',
    center: { x: -20, z: 15 },
    bounds: { minX: -30, maxX: -10, minZ: 0, maxZ: 30 },
    visionRadius: 7,
    exploredShade: 0.48,
    initiallyRevealed: false,
    minimapColor: [188, 196, 198],
  },
  {
    id: 'abyss_antechamber',
    nameKo: '심연 전실',
    center: { x: 0, z: 15 },
    bounds: { minX: -10, maxX: 10, minZ: 0, maxZ: 30 },
    visionRadius: 6.5,
    exploredShade: 0.42,
    initiallyRevealed: false,
    minimapColor: [104, 92, 140],
  },
  {
    id: 'blood_lord_chamber',
    nameKo: '피의 군주 방',
    center: { x: 20, z: 15 },
    bounds: { minX: 10, maxX: 30, minZ: 0, maxZ: 30 },
    visionRadius: 10,
    exploredShade: 0.5,
    initiallyRevealed: false,
    minimapColor: [168, 64, 64],
  },
]);

export const INITIAL_REVEALED_ZONE_IDS = Object.freeze(
  ACT1_FOG_ZONES.filter((z) => z.initiallyRevealed).map((z) => z.id),
);

// ---------- descriptor 스냅샷 (fail-closed) ----------
// 입력 객체를 직접 읽지 않는다. getOwnPropertyDescriptors로 데이터 디스크립터만 복사하므로
// 던지는 getter/setter는 실행되지 않고, 접근자 프로퍼티가 있으면 거부한다.

function snapshotPlainObject(input, allowedKeys) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return null;
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) return null;
  let descriptors;
  try {
    descriptors = Object.getOwnPropertyDescriptors(input);
  } catch {
    return null;
  }
  const keys = Object.keys(descriptors);
  if (keys.length !== allowedKeys.length) return null;
  const out = {};
  for (const key of allowedKeys) {
    const desc = descriptors[key];
    if (!desc || !('value' in desc) || desc.enumerable !== true) return null;
    out[key] = desc.value;
  }
  // 심볼 키가 숨어 있으면 거부한다.
  if (Object.getOwnPropertySymbols(input).length !== 0) return null;
  return out;
}

function snapshotArray(input, maxLength) {
  if (!Array.isArray(input)) return null;
  if (Object.getPrototypeOf(input) !== Array.prototype) return null;
  let descriptors;
  try {
    descriptors = Object.getOwnPropertyDescriptors(input);
  } catch {
    return null;
  }
  const lengthDesc = descriptors.length;
  if (!lengthDesc || !('value' in lengthDesc)) return null;
  const length = lengthDesc.value;
  if (!Number.isInteger(length) || length < 0 || length > maxLength) return null;
  // length 외 키가 정확히 0..length-1 이어야 한다 (sparse/추가 프로퍼티 거부).
  const keys = Object.keys(descriptors);
  if (keys.length !== length + 1) return null;
  if (Object.getOwnPropertySymbols(input).length !== 0) return null;
  const out = new Array(length);
  for (let i = 0; i < length; i += 1) {
    const desc = descriptors[String(i)];
    if (!desc || !('value' in desc) || desc.enumerable !== true) return null;
    out[i] = desc.value;
  }
  return out;
}

function isFiniteInRange(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

const ZONE_ID_PATTERN = /^[a-z][a-z0-9_]{2,31}$/;
const KOREAN_NAME_PATTERN = /^[가-힣]+( [가-힣]+)*$/; // 숫자·영어 이름 거부

function snapshotZone(input) {
  const zone = snapshotPlainObject(input, [
    'id', 'nameKo', 'center', 'bounds', 'visionRadius', 'exploredShade', 'initiallyRevealed', 'minimapColor',
  ]);
  if (!zone) return null;
  if (typeof zone.id !== 'string' || !ZONE_ID_PATTERN.test(zone.id)) return null;
  if (typeof zone.nameKo !== 'string' || zone.nameKo.length < 2 || zone.nameKo.length > 16) return null;
  if (!KOREAN_NAME_PATTERN.test(zone.nameKo)) return null;

  const center = snapshotPlainObject(zone.center, ['x', 'z']);
  if (!center) return null;
  if (!isFiniteInRange(center.x, FOG_ZONE_LIMITS.worldMin, FOG_ZONE_LIMITS.worldMax)) return null;
  if (!isFiniteInRange(center.z, FOG_ZONE_LIMITS.worldMin, FOG_ZONE_LIMITS.worldMax)) return null;

  const bounds = snapshotPlainObject(zone.bounds, ['minX', 'maxX', 'minZ', 'maxZ']);
  if (!bounds) return null;
  for (const key of ['minX', 'maxX', 'minZ', 'maxZ']) {
    if (!isFiniteInRange(bounds[key], FOG_ZONE_LIMITS.worldMin, FOG_ZONE_LIMITS.worldMax)) return null;
  }
  if (!(bounds.minX < bounds.maxX) || !(bounds.minZ < bounds.maxZ)) return null;
  // 중심은 경계 중점이어야 한다(위조 방지, 허용 오차 1e-9).
  if (Math.abs(center.x - (bounds.minX + bounds.maxX) / 2) > 1e-9) return null;
  if (Math.abs(center.z - (bounds.minZ + bounds.maxZ) / 2) > 1e-9) return null;

  if (!isFiniteInRange(zone.visionRadius, FOG_ZONE_LIMITS.visionRadiusMin, FOG_ZONE_LIMITS.visionRadiusMax)) return null;
  if (!isFiniteInRange(zone.exploredShade, FOG_ZONE_LIMITS.exploredShadeMin, FOG_ZONE_LIMITS.exploredShadeMax)) return null;
  if (typeof zone.initiallyRevealed !== 'boolean') return null;

  const color = snapshotArray(zone.minimapColor, 3);
  if (!color || color.length !== 3) return null;
  for (const channel of color) {
    if (!Number.isInteger(channel) || channel < 0 || channel > 255) return null;
  }

  return deepFreeze({
    id: zone.id,
    nameKo: zone.nameKo,
    center: { x: center.x, z: center.z },
    bounds: { minX: bounds.minX, maxX: bounds.maxX, minZ: bounds.minZ, maxZ: bounds.maxZ },
    visionRadius: zone.visionRadius,
    exploredShade: zone.exploredShade,
    initiallyRevealed: zone.initiallyRevealed,
    minimapColor: color,
  });
}

// 구역 테이블 검증. 성공 시 동결된 스냅샷 배열, 실패 시 null (fail-closed).
export function validateFogZones(input = ACT1_FOG_ZONES) {
  const list = snapshotArray(input, FOG_ZONE_LIMITS.zoneCount);
  if (!list || list.length !== FOG_ZONE_LIMITS.zoneCount) return null;
  const zones = [];
  const seenIds = new Set();
  const seenNames = new Set();
  let initialCount = 0;
  for (const raw of list) {
    const zone = snapshotZone(raw);
    if (!zone) return null;
    if (seenIds.has(zone.id) || seenNames.has(zone.nameKo)) return null;
    seenIds.add(zone.id);
    seenNames.add(zone.nameKo);
    if (zone.initiallyRevealed) initialCount += 1;
    zones.push(zone);
  }
  // 시작 시 공개되는 구역은 정확히 하나여야 한다.
  if (initialCount !== 1) return null;
  return Object.freeze(zones);
}

const VALIDATED_ZONES = validateFogZones(ACT1_FOG_ZONES);
const ZONE_BY_ID = new Map(VALIDATED_ZONES.map((z) => [z.id, z]));

export function listFogZones() {
  return VALIDATED_ZONES;
}

export function getFogZone(id) {
  if (typeof id !== 'string') return null;
  return ZONE_BY_ID.get(id) ?? null; // 프로토타입 키('__proto__' 등)는 Map 조회라 안전
}

function snapshotPosition(input) {
  const pos = snapshotPlainObject(input, ['x', 'z']);
  if (!pos) return null;
  if (!isFiniteInRange(pos.x, FOG_ZONE_LIMITS.worldMin, FOG_ZONE_LIMITS.worldMax)) return null;
  if (!isFiniteInRange(pos.z, FOG_ZONE_LIMITS.worldMin, FOG_ZONE_LIMITS.worldMax)) return null;
  return pos;
}

// 위치 → 구역. 경계: min 포함/max 제외, 월드 최대 경계(30)만 포함.
export function zoneAtPosition(position) {
  const pos = snapshotPosition(position);
  if (!pos) return null;
  for (const zone of VALIDATED_ZONES) {
    const { minX, maxX, minZ, maxZ } = zone.bounds;
    const inX = pos.x >= minX && (pos.x < maxX || (maxX === FOG_ZONE_LIMITS.worldMax && pos.x === maxX));
    const inZ = pos.z >= minZ && (pos.z < maxZ || (maxZ === FOG_ZONE_LIMITS.worldMax && pos.z === maxZ));
    if (inX && inZ) return zone;
  }
  return null;
}

function distanceToBounds(pos, bounds) {
  const dx = pos.x < bounds.minX ? bounds.minX - pos.x : pos.x > bounds.maxX ? pos.x - bounds.maxX : 0;
  const dz = pos.z < bounds.minZ ? bounds.minZ - pos.z : pos.z > bounds.maxZ ? pos.z - bounds.maxZ : 0;
  return Math.hypot(dx, dz);
}

// 탐험 상태 검증: { exploredZoneIds, revision }. 초기 공개 구역 누락·중복·미지 id·위조 revision 거부.
export function validateExplorationState(input) {
  const state = snapshotPlainObject(input, ['exploredZoneIds', 'revision']);
  if (!state) return null;
  if (!Number.isInteger(state.revision) || state.revision < 0 || state.revision > FOG_ZONE_LIMITS.maxRevision) return null;
  const ids = snapshotArray(state.exploredZoneIds, FOG_ZONE_LIMITS.zoneCount);
  if (!ids) return null;
  const seen = new Set();
  for (const id of ids) {
    if (typeof id !== 'string' || !ZONE_BY_ID.has(id) || seen.has(id)) return null;
    seen.add(id);
  }
  for (const initialId of INITIAL_REVEALED_ZONE_IDS) {
    if (!seen.has(initialId)) return null; // 초기 공개 구역은 항상 공개 상태
  }
  // 구역 테이블 순서로 정규화한다.
  const ordered = VALIDATED_ZONES.filter((z) => seen.has(z.id)).map((z) => z.id);
  return deepFreeze({ exploredZoneIds: ordered, revision: state.revision });
}

export function createInitialExplorationState() {
  return deepFreeze({ exploredZoneIds: [...INITIAL_REVEALED_ZONE_IDS], revision: 0 });
}

// 탐험 단조성 검사: next가 prev의 부분집합이거나 revision이 역행하면 거부(false).
export function isExplorationMonotone(prevInput, nextInput) {
  const prev = validateExplorationState(prevInput);
  const next = validateExplorationState(nextInput);
  if (!prev || !next) return false;
  if (next.revision < prev.revision) return false;
  const nextSet = new Set(next.exploredZoneIds);
  return prev.exploredZoneIds.every((id) => nextSet.has(id));
}

// 위치 기준 가시성 계획.
// 입력: { x, z, exploredZoneIds } — exploredZoneIds는 검증된 탐험 구역 목록.
// 출력: 현재 구역 시야 반경 안에 닿는 구역은 visible(밝기 1),
//       시야 밖 탐험 구역은 explored(구역별 반음영), 미탐험은 unexplored(밝기 0, 마스킹).
export function planVisibility(input) {
  const raw = snapshotPlainObject(input, ['x', 'z', 'exploredZoneIds']);
  if (!raw) return null;
  const pos = snapshotPosition({ x: raw.x, z: raw.z });
  if (!pos) return null;
  const state = validateExplorationState({ exploredZoneIds: raw.exploredZoneIds, revision: 0 });
  if (!state) return null;
  const currentZone = zoneAtPosition(pos);
  if (!currentZone) return null;
  const exploredSet = new Set(state.exploredZoneIds);

  const zones = VALIDATED_ZONES.map((zone) => {
    const inVision = distanceToBounds(pos, zone.bounds) <= currentZone.visionRadius;
    const explored = exploredSet.has(zone.id);
    const stateName = inVision ? 'visible' : explored ? 'explored' : 'unexplored';
    const brightness = stateName === 'visible' ? 1 : stateName === 'explored' ? zone.exploredShade : 0;
    return deepFreeze({
      zoneId: zone.id,
      state: stateName,
      brightness,
      masked: stateName === 'unexplored',
      minimapColor: [...FOG_STATE_MINIMAP_COLORS[stateName]],
      zoneMinimapColor: [...zone.minimapColor],
    });
  });

  return deepFreeze({
    currentZoneId: currentZone.id,
    visionRadius: currentZone.visionRadius,
    exploredShade: currentZone.exploredShade,
    zones,
    visibleZoneIds: zones.filter((z) => z.state === 'visible').map((z) => z.zoneId),
    verificationLevel: VERIFICATION_LEVELS.hypothesis,
  });
}

// 탐험 누적 계획: explored는 단조 증가만 한다.
// observation은 { x, z } (위치에서 보이는 구역 추가) 또는 { visibleZoneIds } 중 정확히 하나.
// 역행 시도(이전 탐험 구역을 빼려는 입력)는 이 API로 표현할 수 없고,
// validate/isExplorationMonotone가 위조 상태를 거부한다.
export function planExplorationUpdate(prevInput, observationInput) {
  const prev = validateExplorationState(prevInput);
  if (!prev) return null;

  let newlyVisibleIds = null;
  const byPosition = snapshotPlainObject(observationInput, ['x', 'z']);
  if (byPosition) {
    const plan = planVisibility({ x: byPosition.x, z: byPosition.z, exploredZoneIds: prev.exploredZoneIds });
    if (!plan) return null;
    newlyVisibleIds = plan.visibleZoneIds;
  } else {
    const byIds = snapshotPlainObject(observationInput, ['visibleZoneIds']);
    if (!byIds) return null;
    const ids = snapshotArray(byIds.visibleZoneIds, FOG_ZONE_LIMITS.zoneCount);
    if (!ids) return null;
    const seen = new Set();
    for (const id of ids) {
      if (typeof id !== 'string' || !ZONE_BY_ID.has(id) || seen.has(id)) return null;
      seen.add(id);
    }
    newlyVisibleIds = ids;
  }

  const exploredSet = new Set(prev.exploredZoneIds);
  const addedZoneIds = [];
  for (const zone of VALIDATED_ZONES) {
    if (newlyVisibleIds.includes(zone.id) && !exploredSet.has(zone.id)) {
      exploredSet.add(zone.id);
      addedZoneIds.push(zone.id);
    }
  }
  const next = deepFreeze({
    exploredZoneIds: VALIDATED_ZONES.filter((z) => exploredSet.has(z.id)).map((z) => z.id),
    revision: prev.revision + (addedZoneIds.length > 0 ? 1 : 0),
  });
  if (!isExplorationMonotone(prev, next)) return null; // 내부 불변식 재확인
  return deepFreeze({ state: next, addedZoneIds, monotone: true });
}
