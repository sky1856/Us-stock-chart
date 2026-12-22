// ZZ2 미니맵 시설 거리/자동이동 안내 데이터 — 순수 ES module, DOM/Math.random 없음.
// 마을/거점별 상인·창고·대장간·여신 성소 좌표와 거리 라벨 규격. 숫자는 테스트 가설이며
// 본편 맵 좌표계·실제 길찾기(A*)·실기기 표시와 대조되기 전에는 확정값이 아니다.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-data-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const FACILITY_TYPES = Object.freeze(['merchant', 'warehouse', 'blacksmith', 'shrine']);

export const FACILITY_META = Object.freeze({
  merchant: Object.freeze({ labelKo: '상인', iconKey: 'icon_facility_merchant', colorHex: '#f2c14e' }),
  warehouse: Object.freeze({ labelKo: '창고', iconKey: 'icon_facility_warehouse', colorHex: '#8ecae6' }),
  blacksmith: Object.freeze({ labelKo: '대장간', iconKey: 'icon_facility_blacksmith', colorHex: '#ef8354' }),
  shrine: Object.freeze({ labelKo: '여신 성소', iconKey: 'icon_facility_shrine', colorHex: '#cdb4db' }),
});

// 거점 경계: 좌표는 거점 중심(0,0) 기준 미터, |x|<=halfWidthM, |z|<=halfDepthM.
export const HUBS = Object.freeze([
  Object.freeze({ id: 'arden_castle', act: 1, labelKo: '아르덴 성', halfWidthM: 120, halfDepthM: 120 }),
  Object.freeze({ id: 'byron_plain', act: 1, labelKo: '바이런 평원', halfWidthM: 200, halfDepthM: 160 }),
  Object.freeze({ id: 'harbor_fortress', act: 2, labelKo: '항구 요새', halfWidthM: 140, halfDepthM: 110 }),
  Object.freeze({ id: 'snow_highland', act: 3, labelKo: '설산 고지대', halfWidthM: 130, halfDepthM: 130 }),
]);

const HUB_BY_ID = new Map(HUBS.map((h) => [h.id, h]));

// u/v: 미니맵 정규화 좌표(0..1), x/z와 경계로부터 유도값과 일치해야 한다(반올림 3자리).
function fac(id, hubId, type, nameKo, x, z) {
  const hub = HUB_BY_ID.get(hubId);
  const u = Math.round(((x + hub.halfWidthM) / (2 * hub.halfWidthM)) * 1000) / 1000;
  const v = Math.round(((z + hub.halfDepthM) / (2 * hub.halfDepthM)) * 1000) / 1000;
  return Object.freeze({ id, hubId, type, nameKo, x, z, u, v });
}

export const FACILITIES = Object.freeze([
  fac('arden_merchant', 'arden_castle', 'merchant', '아르덴 잡화상', -38, 24),
  fac('arden_warehouse', 'arden_castle', 'warehouse', '아르덴 창고', -52, -18),
  fac('arden_blacksmith', 'arden_castle', 'blacksmith', '아르덴 대장간', 44, 30),
  fac('arden_shrine', 'arden_castle', 'shrine', '아르덴 여신 성소', 12, -64),
  fac('byron_merchant', 'byron_plain', 'merchant', '평원 행상', -90, 40),
  fac('byron_warehouse', 'byron_plain', 'warehouse', '평원 보급 창고', -110, -30),
  fac('byron_blacksmith', 'byron_plain', 'blacksmith', '평원 대장간', 70, 55),
  fac('byron_shrine', 'byron_plain', 'shrine', '평원 여신 성소', 30, -95),
  fac('harbor_merchant', 'harbor_fortress', 'merchant', '항구 무역상', -55, 35),
  fac('harbor_warehouse', 'harbor_fortress', 'warehouse', '항구 보세 창고', -80, -25),
  fac('harbor_blacksmith', 'harbor_fortress', 'blacksmith', '항구 대장간', 60, 28),
  fac('harbor_shrine', 'harbor_fortress', 'shrine', '항구 여신 성소', 18, -70),
  fac('snow_merchant', 'snow_highland', 'merchant', '설산 보급상', -42, 30),
  fac('snow_warehouse', 'snow_highland', 'warehouse', '설산 창고', -60, -22),
  fac('snow_blacksmith', 'snow_highland', 'blacksmith', '설산 대장간', 48, 36),
  fac('snow_shrine', 'snow_highland', 'shrine', '설산 여신 성소', 8, -78),
]);

export const ARRIVAL_RADIUS_M = 3;
export const AUTO_MOVE_SPEED_MPS = 6;
export const MIN_FACILITY_SEPARATION_M = 12;
export const MAX_MARKERS_CAP = 16;

const ID_RE = /^[a-z][a-z0-9_]{2,47}$/;
const KO_RE = /^[가-힣][가-힣 ]*$/;
const DIRECTIONS = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];

// descriptor 전용 스냅샷: getter를 실행하지 않고, 접근자/비열거 포함 오염 입력은 거부한다.
function snapshot(input, keys) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return null;
  const out = {};
  for (const key of keys) {
    const desc = Object.getOwnPropertyDescriptor(input, key);
    if (!desc) continue;
    if (!('value' in desc)) return null;
    out[key] = desc.value;
  }
  // 허용 키 밖의 접근자도 오염으로 본다.
  for (const key of Object.getOwnPropertyNames(input)) {
    if (keys.includes(key)) continue;
    const desc = Object.getOwnPropertyDescriptor(input, key);
    if (desc && !('value' in desc)) return null;
  }
  return out;
}

function snapshotArray(input) {
  if (!Array.isArray(input)) return null;
  const out = [];
  for (let i = 0; i < input.length; i += 1) {
    const desc = Object.getOwnPropertyDescriptor(input, String(i));
    if (!desc || !('value' in desc)) return null; // sparse/accessor 거부
    out.push(desc.value);
  }
  return out;
}

function isFiniteNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function fail(reason) {
  return Object.freeze({ ok: false, reason });
}

export function validateFacility(raw) {
  const f = snapshot(raw, ['id', 'hubId', 'type', 'nameKo', 'x', 'z', 'u', 'v']);
  if (!f) return fail('facility_not_plain');
  if (typeof f.id !== 'string' || !ID_RE.test(f.id)) return fail('facility_id');
  const hub = typeof f.hubId === 'string' ? HUB_BY_ID.get(f.hubId) : undefined;
  if (!hub) return fail('facility_hub');
  if (!FACILITY_TYPES.includes(f.type)) return fail('facility_type');
  if (typeof f.nameKo !== 'string' || !KO_RE.test(f.nameKo) || f.nameKo.length > 20) return fail('facility_name');
  if (!isFiniteNum(f.x) || !isFiniteNum(f.z)) return fail('facility_coord');
  if (Math.abs(f.x) > hub.halfWidthM || Math.abs(f.z) > hub.halfDepthM) return fail('facility_out_of_hub');
  if (!isFiniteNum(f.u) || !isFiniteNum(f.v) || f.u < 0 || f.u > 1 || f.v < 0 || f.v > 1) return fail('facility_uv');
  const eu = (f.x + hub.halfWidthM) / (2 * hub.halfWidthM);
  const ev = (f.z + hub.halfDepthM) / (2 * hub.halfDepthM);
  if (Math.abs(f.u - eu) > 0.001 || Math.abs(f.v - ev) > 0.001) return fail('facility_uv_mismatch');
  return Object.freeze({ ok: true, facility: Object.freeze({ ...f }) });
}

export function validateCatalog(rawList) {
  const list = snapshotArray(rawList === undefined ? FACILITIES : rawList);
  if (!list || list.length === 0) return fail('catalog_empty');
  const ids = new Set();
  const perHubType = new Set();
  const validated = [];
  for (const raw of list) {
    const r = validateFacility(raw);
    if (!r.ok) return r;
    if (ids.has(r.facility.id)) return fail('catalog_duplicate_id');
    ids.add(r.facility.id);
    const key = `${r.facility.hubId}:${r.facility.type}`;
    if (perHubType.has(key)) return fail('catalog_duplicate_hub_type');
    perHubType.add(key);
    validated.push(r.facility);
  }
  for (const hub of HUBS) {
    for (const type of FACILITY_TYPES) {
      if (!perHubType.has(`${hub.id}:${type}`)) return fail('catalog_missing_facility');
    }
  }
  for (let i = 0; i < validated.length; i += 1) {
    for (let j = i + 1; j < validated.length; j += 1) {
      const a = validated[i];
      const b = validated[j];
      if (a.hubId !== b.hubId) continue;
      if (Math.hypot(a.x - b.x, a.z - b.z) < MIN_FACILITY_SEPARATION_M) return fail('catalog_too_close');
    }
  }
  return Object.freeze({ ok: true, count: validated.length });
}

export function getFacility(id) {
  if (typeof id !== 'string') return null;
  return FACILITIES.find((f) => f.id === id) || null;
}

export function listFacilities(hubId, type) {
  if (hubId !== undefined && !HUB_BY_ID.has(hubId)) return Object.freeze([]);
  if (type !== undefined && !FACILITY_TYPES.includes(type)) return Object.freeze([]);
  return Object.freeze(FACILITIES.filter(
    (f) => (hubId === undefined || f.hubId === hubId) && (type === undefined || f.type === type),
  ));
}

// 거리 라벨 규격: 도착 반경 이내 '도착', 1000m 미만 정수 m, 이상 소수 1자리 km.
export function distanceLabel(meters) {
  if (!isFiniteNum(meters) || meters < 0 || meters > 100000) return null;
  if (meters <= ARRIVAL_RADIUS_M) return '도착';
  if (meters < 1000) return `${Math.round(meters)}m`;
  return `${(Math.round(meters / 100) / 10).toFixed(1)}km`;
}

function readPlayer(raw, hub) {
  const p = snapshot(raw, ['x', 'z']);
  if (!p || !isFiniteNum(p.x) || !isFiniteNum(p.z)) return null;
  if (Math.abs(p.x) > hub.halfWidthM * 2 || Math.abs(p.z) > hub.halfDepthM * 2) return null;
  return p;
}

function bearingOf(dx, dz) {
  // 북 = -z, 동 = +x. 0=북, 시계 방향.
  const deg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
  return Math.round(deg * 10) / 10;
}

// 미니맵 마커 계획: 발견한 시설만, 거리순, 미니맵 반경 밖은 가장자리로 클램프.
export function planMinimapMarkers(rawInput) {
  const input = snapshot(rawInput, ['hubId', 'player', 'discoveredIds', 'minimapRadiusM', 'maxMarkers']);
  if (!input) return fail('input_not_plain');
  const hub = typeof input.hubId === 'string' ? HUB_BY_ID.get(input.hubId) : undefined;
  if (!hub) return fail('hub_unknown');
  const player = readPlayer(input.player, hub);
  if (!player) return fail('player_invalid');
  const discovered = snapshotArray(input.discoveredIds);
  if (!discovered || discovered.some((d) => typeof d !== 'string')) return fail('discovered_invalid');
  const discoveredSet = new Set(discovered);
  const radius = input.minimapRadiusM === undefined ? 80 : input.minimapRadiusM;
  if (!isFiniteNum(radius) || radius <= 0 || radius > 1000) return fail('radius_invalid');
  const maxMarkers = input.maxMarkers === undefined ? MAX_MARKERS_CAP : input.maxMarkers;
  if (!Number.isInteger(maxMarkers) || maxMarkers < 1 || maxMarkers > MAX_MARKERS_CAP) return fail('max_markers_invalid');

  const markers = FACILITIES
    .filter((f) => f.hubId === hub.id && discoveredSet.has(f.id))
    .map((f) => {
      const dx = f.x - player.x;
      const dz = f.z - player.z;
      const dist = Math.hypot(dx, dz);
      const scale = dist > radius ? radius / dist : 1;
      const bearingDeg = bearingOf(dx, dz);
      return Object.freeze({
        facilityId: f.id,
        type: f.type,
        nameKo: f.nameKo,
        iconKey: FACILITY_META[f.type].iconKey,
        colorHex: FACILITY_META[f.type].colorHex,
        u: f.u,
        v: f.v,
        distanceM: Math.round(dist * 10) / 10,
        distanceLabel: distanceLabel(dist),
        bearingDeg,
        directionKo: DIRECTIONS[Math.round(bearingDeg / 45) % 8],
        offsetX: Math.round(dx * scale * 10) / 10,
        offsetZ: Math.round(dz * scale * 10) / 10,
        edgeClamped: dist > radius,
        arrived: dist <= ARRIVAL_RADIUS_M,
      });
    })
    .sort((a, b) => a.distanceM - b.distanceM || (a.facilityId < b.facilityId ? -1 : 1))
    .slice(0, maxMarkers);
  return Object.freeze({ ok: true, hubId: hub.id, markers: Object.freeze(markers) });
}

// 자동이동 안내 계획: 실제 길찾기/충돌은 본편 몫. 여기서는 차단 조건과 직선 안내 규격만 확정한다.
export function planAutoMove(rawInput) {
  const input = snapshot(rawInput, [
    'facilityId', 'player', 'discoveredIds', 'inCombat', 'inDungeon', 'speedMps',
  ]);
  if (!input) return fail('input_not_plain');
  const facility = getFacility(input.facilityId);
  if (!facility) return fail('facility_unknown');
  const hub = HUB_BY_ID.get(facility.hubId);
  const player = readPlayer(input.player, hub);
  if (!player) return fail('player_invalid');
  const discovered = snapshotArray(input.discoveredIds);
  if (!discovered || discovered.some((d) => typeof d !== 'string')) return fail('discovered_invalid');
  if (input.inCombat !== undefined && typeof input.inCombat !== 'boolean') return fail('combat_flag_invalid');
  if (input.inDungeon !== undefined && typeof input.inDungeon !== 'boolean') return fail('dungeon_flag_invalid');
  const speed = input.speedMps === undefined ? AUTO_MOVE_SPEED_MPS : input.speedMps;
  if (!isFiniteNum(speed) || speed <= 0 || speed > 30) return fail('speed_invalid');
  if (input.inCombat) return fail('blocked_combat');
  if (input.inDungeon) return fail('blocked_dungeon');
  if (!discovered.includes(facility.id)) return fail('blocked_undiscovered');

  const dx = facility.x - player.x;
  const dz = facility.z - player.z;
  const dist = Math.hypot(dx, dz);
  const bearingDeg = bearingOf(dx, dz);
  return Object.freeze({
    ok: true,
    facilityId: facility.id,
    hubId: facility.hubId,
    target: Object.freeze({ x: facility.x, z: facility.z }),
    arrivalRadiusM: ARRIVAL_RADIUS_M,
    distanceM: Math.round(dist * 10) / 10,
    distanceLabel: distanceLabel(dist),
    bearingDeg,
    directionKo: DIRECTIONS[Math.round(bearingDeg / 45) % 8],
    etaSec: Math.round((Math.max(0, dist - ARRIVAL_RADIUS_M) / speed) * 10) / 10,
    arrived: dist <= ARRIVAL_RADIUS_M,
    pathMode: 'straight_guide_only', // 본편 A* 연결 전 직선 안내 규격
  });
}
