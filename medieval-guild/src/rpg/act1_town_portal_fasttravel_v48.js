// EEE2: 아르덴 성 시설 거리 마커·탭 이동·포탈·귀환 스크롤 웨이포인트 데이터
// 순수 로직 팩. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 미검증.
export const VERIFICATION_LEVELS = Object.freeze({
  module: 'pure-logic-tested',
  integration: 'unverified',
  device: 'unverified',
});

export const FACILITY_IDS = Object.freeze([
  'merchant', 'warehouse', 'smithy', 'goddess_shrine',
  'inn', 'guild', 'alchemist', 'stable',
]);
export const ZONE_IDS = Object.freeze([
  'arden_town', 'blood_wasteland', 'cursed_forest', 'catacombs', 'blood_corridor', 'abyss_altar',
]);
export const CONTEXTS = Object.freeze(['town', 'field', 'dungeon', 'boss']);

export const FACILITIES = Object.freeze([
  { id: 'merchant', nameKo: '상인', icon: 'coin', x: -28, z: 18 },
  { id: 'warehouse', nameKo: '창고', icon: 'chest', x: -44, z: -6 },
  { id: 'smithy', nameKo: '대장간', icon: 'anvil', x: 34, z: 22 },
  { id: 'goddess_shrine', nameKo: '여신 성소', icon: 'goddess', x: 0, z: -52 },
  { id: 'inn', nameKo: '여관', icon: 'bed', x: 42, z: -24 },
  { id: 'guild', nameKo: '길드', icon: 'banner', x: -18, z: -34 },
  { id: 'alchemist', nameKo: '연금술사', icon: 'flask', x: 18, z: 44 },
  { id: 'stable', nameKo: '마구간', icon: 'horse', x: -52, z: 42 },
].map((f) => Object.freeze(f)));

export const WAYPOINTS = Object.freeze([
  { id: 'arden_gate', nameKo: '잿빛 성문', zoneId: 'arden_town', worldX: 0, worldZ: 0, unlockLevel: 1 },
  { id: 'goddess_shrine', nameKo: '여신 성소', zoneId: 'arden_town', worldX: 0, worldZ: -60, unlockLevel: 1 },
  { id: 'market_square', nameKo: '시장 광장', zoneId: 'arden_town', worldX: -20, worldZ: 20, unlockLevel: 1 },
  { id: 'wasteland_camp', nameKo: '황무지 야영지', zoneId: 'blood_wasteland', worldX: 420, worldZ: 260, unlockLevel: 3 },
  { id: 'cursed_forest_edge', nameKo: '저주받은 숲 입구', zoneId: 'cursed_forest', worldX: 780, worldZ: -180, unlockLevel: 6 },
  { id: 'catacombs_entrance', nameKo: '카타콤 입구', zoneId: 'catacombs', worldX: 1150, worldZ: 420, unlockLevel: 9 },
].map((w) => Object.freeze(w)));

export const ARRIVAL_RADIUS_M = 3;
export const WALK_SPEED_MPS = 6;
export const PORTAL_BASE_COST = 20;
export const PORTAL_MAX_COST = 200;
export const RETURN_DESTINATION_ID = 'arden_gate';
const MAX_LEDGER = 1000;
const ID_RE = /^[a-z][a-z0-9_]{1,47}$/;
const EVENT_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/;
const KO_RE = /^[가-힣][가-힣 ]*$/;

// descriptor 전용 스냅샷: getter를 실행하지 않고 accessor·sparse·순환을 거부한다.
function snap(value, depth = 0, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return { ok: true, value };
  if (typeof value === 'number') return Number.isFinite(value) ? { ok: true, value } : { ok: false };
  if (typeof value !== 'object' || depth > 8 || seen.has(value)) return { ok: false };
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (Object.getOwnPropertyNames(value).length !== value.length + 1) return { ok: false };
      const out = [];
      for (let i = 0; i < value.length; i += 1) {
        const d = Object.getOwnPropertyDescriptor(value, String(i));
        if (!d || !('value' in d)) return { ok: false };
        const s = snap(d.value, depth + 1, seen);
        if (!s.ok) return { ok: false };
        out.push(s.value);
      }
      return { ok: true, value: out };
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return { ok: false };
    const out = {};
    for (const key of Object.getOwnPropertyNames(value)) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) return { ok: false };
      const s = snap(d.value, depth + 1, seen);
      if (!s.ok) return { ok: false };
      out[key] = s.value;
    }
    if (Object.getOwnPropertySymbols(value).length) return { ok: false };
    return { ok: true, value: out };
  } finally {
    seen.delete(value);
  }
}

const isInt = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;
const fail = (reason) => ({ ok: false, reason });
const facilityById = (id) => FACILITIES.find((f) => f.id === id) || null;
const waypointById = (id) => WAYPOINTS.find((w) => w.id === id) || null;

export function validateFacility(candidate) {
  const s = snap(candidate);
  if (!s.ok) return fail('shape');
  const f = s.value;
  if (!FACILITY_IDS.includes(f.id)) return fail('facility-id');
  if (typeof f.nameKo !== 'string' || !KO_RE.test(f.nameKo) || f.nameKo.length > 12) return fail('name');
  if (!ID_RE.test(f.icon || '')) return fail('icon');
  if (!isInt(f.x, -120, 120) || !isInt(f.z, -120, 120)) return fail('coords');
  return { ok: true };
}

export function validateWaypoint(candidate) {
  const s = snap(candidate);
  if (!s.ok) return fail('shape');
  const w = s.value;
  if (!ID_RE.test(w.id || '') || w.id === 'constructor') return fail('waypoint-id');
  if (typeof w.nameKo !== 'string' || !KO_RE.test(w.nameKo) || w.nameKo.length > 16) return fail('name');
  if (!ZONE_IDS.includes(w.zoneId)) return fail('zone');
  if (!isInt(w.worldX, -5000, 5000) || !isInt(w.worldZ, -5000, 5000)) return fail('coords');
  if (!isInt(w.unlockLevel, 1, 30)) return fail('unlock-level');
  return { ok: true };
}

export function validateCatalog(facilities = FACILITIES, waypoints = WAYPOINTS) {
  const sf = snap(facilities);
  const sw = snap(waypoints);
  if (!sf.ok || !sw.ok || !Array.isArray(sf.value) || !Array.isArray(sw.value)) return fail('shape');
  if (sf.value.length !== FACILITY_IDS.length) return fail('facility-count');
  const fids = new Set();
  for (const f of sf.value) {
    if (!validateFacility(f).ok || fids.has(f.id)) return fail('facility');
    fids.add(f.id);
  }
  for (let i = 0; i < sf.value.length; i += 1) {
    for (let j = i + 1; j < sf.value.length; j += 1) {
      const a = sf.value[i]; const b = sf.value[j];
      if (Math.hypot(a.x - b.x, a.z - b.z) < 12) return fail('facility-spacing');
    }
  }
  if (sw.value.length < 6) return fail('waypoint-count');
  const wids = new Set();
  for (const w of sw.value) {
    if (!validateWaypoint(w).ok || wids.has(w.id)) return fail('waypoint');
    wids.add(w.id);
  }
  if (!wids.has(RETURN_DESTINATION_ID)) return fail('return-destination');
  return { ok: true, facilities: sf.value.length, waypoints: sw.value.length };
}

export function getFacility(id) { return facilityById(id); }
export function listFacilities() { return FACILITIES.slice(); }
export function getWaypoint(id) { return waypointById(id); }
export function listWaypoints() { return WAYPOINTS.slice(); }

export function distanceLabel(meters) {
  if (typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0 || meters > 100000) return null;
  if (meters <= ARRIVAL_RADIUS_M) return '도착';
  if (meters < 1000) return `${Math.round(meters)}m`;
  return `${(meters / 1000).toFixed(1)}km`;
}

const BEARINGS = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];
function bearingKo(dx, dz) {
  // 화면 기준: -z가 북, +x가 동
  const angle = Math.atan2(dx, -dz);
  const idx = ((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8;
  return BEARINGS[idx];
}

function snapInput(input) {
  const s = snap(input);
  return s.ok && s.value && typeof s.value === 'object' && !Array.isArray(s.value) ? s.value : null;
}
function validPosition(p) {
  return p && typeof p === 'object' && Number.isFinite(p.x) && Number.isFinite(p.z)
    && Math.abs(p.x) <= 5000 && Math.abs(p.z) <= 5000;
}
function idList(list, known) {
  if (!Array.isArray(list) || list.length > MAX_LEDGER) return null;
  const set = new Set();
  for (const id of list) {
    if (typeof id !== 'string' || set.has(id)) return null;
    if (known && !known(id)) return null;
    set.add(id);
  }
  return set;
}
function ledgerSet(list) {
  if (list === undefined) return new Set();
  if (!Array.isArray(list) || list.length > MAX_LEDGER) return null;
  const set = new Set();
  for (const r of list) {
    if (typeof r !== 'string' || r.length === 0 || r.length > 160) return null;
    set.add(r);
  }
  return set;
}

// 시설 거리 마커: 마을에서만, 발견한 시설 가까운 순 최대 8개.
export function planFacilityMarkers(input) {
  const v = snapInput(input);
  if (!v || !validPosition(v.position) || !CONTEXTS.includes(v.context)) return fail('shape');
  const discovered = idList(v.discoveredFacilityIds, facilityById);
  if (!discovered) return fail('discovered');
  if (v.context !== 'town') return { ok: true, markers: [] };
  const markers = FACILITIES
    .filter((f) => discovered.has(f.id))
    .map((f) => {
      const dx = f.x - v.position.x; const dz = f.z - v.position.z;
      const dist = Math.hypot(dx, dz);
      return {
        facilityId: f.id, nameKo: f.nameKo, icon: f.icon,
        distanceM: Math.round(dist), label: distanceLabel(dist),
        bearingKo: bearingKo(dx, dz), arrived: dist <= ARRIVAL_RADIUS_M,
      };
    })
    .sort((a, b) => a.distanceM - b.distanceM || a.facilityId.localeCompare(b.facilityId))
    .slice(0, 8);
  return { ok: true, markers };
}

// 마커 탭 이동 계획: 전투/던전/미발견 차단, 직선 안내 규격(실제 길찾기는 통합 단계).
export function planTapMove(input) {
  const v = snapInput(input);
  if (!v || !validPosition(v.position) || !CONTEXTS.includes(v.context)) return fail('shape');
  const f = facilityById(v.facilityId);
  if (!f) return fail('facility');
  const discovered = idList(v.discoveredFacilityIds, facilityById);
  if (!discovered) return fail('discovered');
  if (!discovered.has(f.id)) return fail('undiscovered');
  if (v.context !== 'town') return fail('context');
  if (v.inCombat === true) return fail('combat');
  if (v.inCombat !== undefined && typeof v.inCombat !== 'boolean') return fail('shape');
  const dist = Math.hypot(f.x - v.position.x, f.z - v.position.z);
  const arrived = dist <= ARRIVAL_RADIUS_M;
  return {
    ok: true, facilityId: f.id, destination: { x: f.x, z: f.z },
    distanceM: Math.round(dist), label: distanceLabel(dist), arrived,
    etaSec: arrived ? 0 : Math.ceil((dist - ARRIVAL_RADIUS_M) / WALK_SPEED_MPS),
    arrivalRadiusM: ARRIVAL_RADIUS_M,
  };
}

export function portalCost(fromId, toId) {
  const a = waypointById(fromId); const b = waypointById(toId);
  if (!a || !b || a.id === b.id) return null;
  const dist = Math.hypot(a.worldX - b.worldX, a.worldZ - b.worldZ);
  return Math.min(PORTAL_MAX_COST, PORTAL_BASE_COST + Math.ceil(dist / 100) * 5);
}

export function portalReceiptId(eventId, fromId, toId) {
  if (!EVENT_RE.test(eventId || '') || !waypointById(fromId) || !waypointById(toId)) return null;
  return `portal:${eventId}:${fromId}:${toId}`;
}

// 포탈 이동: 해금된 웨이포인트끼리만, 비용 차감+영수증 원자 저장 규격, 재전송 중복 0.
export function planPortalTravel(input) {
  const v = snapInput(input);
  if (!v) return fail('shape');
  if ('receiptId' in v) return fail('external-receipt');
  const from = waypointById(v.fromWaypointId);
  const to = waypointById(v.toWaypointId);
  if (!from || !to) return fail('waypoint');
  if (from.id === to.id) return fail('same-waypoint');
  if (!EVENT_RE.test(v.eventId || '')) return fail('event');
  if (!isInt(v.silver, 0, Number.MAX_SAFE_INTEGER - PORTAL_MAX_COST)) return fail('silver');
  if (!isInt(v.level, 1, 99)) return fail('level');
  const unlocked = idList(v.unlockedWaypointIds, waypointById);
  if (!unlocked) return fail('unlocked');
  const ledger = ledgerSet(v.claimedReceiptIds);
  if (!ledger) return fail('ledger');
  const receiptId = portalReceiptId(v.eventId, from.id, to.id);
  if (ledger.has(receiptId)) {
    return { ok: true, duplicate: true, cost: 0, receiptId, destinationId: to.id };
  }
  if (!unlocked.has(from.id) || !unlocked.has(to.id)) return fail('locked');
  if (v.level < to.unlockLevel) return fail('level-gate');
  if (ledger.size >= MAX_LEDGER) return fail('save-capacity');
  const cost = portalCost(from.id, to.id);
  if (v.silver < cost) return fail('insufficient-silver');
  return {
    ok: true, duplicate: false, cost, receiptId,
    fromId: from.id, destinationId: to.id, destinationZoneId: to.zoneId,
    silverAfter: v.silver - cost,
    atomicSave: ['silver', 'claimedReceiptIds', 'currentWaypointId'],
  };
}

// 귀환 스크롤: 전투/보스전 사용 불가, 스크롤 1개 소비+영수증 원자 저장, 재전송 중복 소비 0.
export function planReturnScroll(input) {
  const v = snapInput(input);
  if (!v) return fail('shape');
  if ('receiptId' in v) return fail('external-receipt');
  if (!ZONE_IDS.includes(v.currentZoneId)) return fail('zone');
  if (!CONTEXTS.includes(v.context)) return fail('context');
  if (!EVENT_RE.test(v.eventId || '')) return fail('event');
  if (!isInt(v.scrollCount, 0, 999)) return fail('scroll-count');
  if (v.inCombat !== undefined && typeof v.inCombat !== 'boolean') return fail('shape');
  const ledger = ledgerSet(v.claimedReceiptIds);
  if (!ledger) return fail('ledger');
  const receiptId = `return_scroll:${v.eventId}`;
  if (ledger.has(receiptId)) {
    return { ok: true, duplicate: true, scrollsConsumed: 0, receiptId, destinationId: RETURN_DESTINATION_ID };
  }
  if (v.context === 'boss' || v.inCombat === true) return fail('combat');
  if (v.currentZoneId === 'arden_town' && v.context === 'town') return fail('already-town');
  if (v.scrollCount < 1) return fail('no-scroll');
  if (ledger.size >= MAX_LEDGER) return fail('save-capacity');
  return {
    ok: true, duplicate: false, scrollsConsumed: 1, receiptId,
    destinationId: RETURN_DESTINATION_ID, scrollCountAfter: v.scrollCount - 1,
    atomicSave: ['scrollCount', 'claimedReceiptIds', 'currentWaypointId'],
  };
}

// 웨이포인트 해금 기록 계획: 레벨 게이트, 이미 해금이면 중복 없음.
export function planUnlockWaypoint(input) {
  const v = snapInput(input);
  if (!v) return fail('shape');
  const w = waypointById(v.waypointId);
  if (!w) return fail('waypoint');
  if (!isInt(v.level, 1, 99)) return fail('level');
  const unlocked = idList(v.unlockedWaypointIds, waypointById);
  if (!unlocked) return fail('unlocked');
  if (unlocked.has(w.id)) return { ok: true, duplicate: true, waypointId: w.id };
  if (v.level < w.unlockLevel) return fail('level-gate');
  return {
    ok: true, duplicate: false, waypointId: w.id,
    unlockedAfter: [...unlocked, w.id],
    atomicSave: ['unlockedWaypointIds'],
  };
}
