// HHH7 — 1막 거점 6곳 발견·미니맵 핑·첫 발견 보상 순수 로직 (v4.8)
// 순수 ES module: DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 미검증.
// 보상+영수증+발견 목록은 호출자가 한 번의 저장으로 원자 반영해야 한다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const LEDGER_CAP = 1000;
export const RECEIPT_PREFIX = 'waypoint_discovery:';
export const ATOMIC_SAVE_SPEC =
  'nextDiscoveredIds+receiptId+silver+xp를 한 번의 저장으로 원자 반영하고, 저장 성공 전에는 지급 확정으로 표시하지 않는다.';

const ZONES = Object.freeze(['arden', 'wasteland', 'forest', 'catacombs']);

// EEE2 포탈 웨이포인트 6종(성문·성소·시장·황무지·숲·카타콤)과 같은 거점 축.
export const WAYPOINTS = Object.freeze([
  Object.freeze({ id: 'arden_gate', labelKo: '잿빛 성문', zoneId: 'arden', x: 0, z: 120, discoverRadiusM: 18, hintRadiusM: 160, minLevel: 1, xp: 20, silver: 0, pingIcon: 'gate', pingColor: '#e8dcc0' }),
  Object.freeze({ id: 'goddess_shrine', labelKo: '여신 성소', zoneId: 'arden', x: -64, z: 40, discoverRadiusM: 16, hintRadiusM: 140, minLevel: 1, xp: 30, silver: 10, pingIcon: 'shrine', pingColor: '#ffe9a8' }),
  Object.freeze({ id: 'arden_market', labelKo: '아르덴 시장', zoneId: 'arden', x: 52, z: 24, discoverRadiusM: 18, hintRadiusM: 140, minLevel: 1, xp: 30, silver: 15, pingIcon: 'market', pingColor: '#ffd28a' }),
  Object.freeze({ id: 'blood_wasteland', labelKo: '피의 황무지', zoneId: 'wasteland', x: 180, z: -140, discoverRadiusM: 22, hintRadiusM: 220, minLevel: 4, xp: 80, silver: 30, pingIcon: 'wasteland', pingColor: '#e08a7a' }),
  Object.freeze({ id: 'cursed_forest', labelKo: '저주받은 숲', zoneId: 'forest', x: -210, z: -190, discoverRadiusM: 22, hintRadiusM: 220, minLevel: 7, xp: 120, silver: 45, pingIcon: 'forest', pingColor: '#9fd0a0' }),
  Object.freeze({ id: 'catacombs_entrance', labelKo: '카타콤 입구', zoneId: 'catacombs', x: 40, z: -320, discoverRadiusM: 20, hintRadiusM: 240, minLevel: 10, xp: 180, silver: 70, pingIcon: 'catacombs', pingColor: '#b8a8e8' }),
]);

const BY_ID = new Map(WAYPOINTS.map((w) => [w.id, w]));
const FIELDS = ['id', 'labelKo', 'zoneId', 'x', 'z', 'discoverRadiusM', 'hintRadiusM', 'minLevel', 'xp', 'silver', 'pingIcon', 'pingColor'];

// descriptor 스냅샷: 접근자(getter)는 실행하지 않고 거부, sparse/순환/과대 깊이 거부.
function snapshot(value, depth = 0, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'object' || depth > 6 || seen.has(value)) return undefined;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (Object.getPrototypeOf(value) !== Array.prototype) return undefined;
      const out = [];
      for (let i = 0; i < value.length; i += 1) {
        const d = Object.getOwnPropertyDescriptor(value, String(i));
        if (!d || !('value' in d)) return undefined; // hole 또는 접근자
        const v = snapshot(d.value, depth + 1, seen);
        if (v === undefined && d.value !== undefined) return undefined;
        out.push(v);
      }
      // 인덱스 외 열거 키(오염) 거부
      for (const k of Object.keys(value)) {
        if (!/^(0|[1-9]\d*)$/.test(k) || Number(k) >= value.length) return undefined;
      }
      return out;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return undefined;
    const out = {};
    for (const k of Object.getOwnPropertyNames(value)) {
      const d = Object.getOwnPropertyDescriptor(value, k);
      if (!d || !('value' in d)) return undefined; // 접근자는 실행 없이 거부
      const v = snapshot(d.value, depth + 1, seen);
      if (v === undefined && d.value !== undefined) return undefined;
      Object.defineProperty(out, k, { value: v, enumerable: true, writable: true, configurable: true });
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

const isInt = (n, lo, hi) => Number.isSafeInteger(n) && n >= lo && n <= hi;

// 공통 은화 처리(닷 검수): 기존 소수점 잔액을 wallet-shape로 거부하지 않는다.
// 저장은 센트 정수 연산으로 정밀도를 보존하고 화면 표시는 정수(내림)만 쓴다.
export function silverToCents(silver) {
  if (typeof silver !== 'number' || !Number.isFinite(silver) || silver < 0) return null;
  const cents = Math.round(silver * 100);
  if (!Number.isSafeInteger(cents) || Math.abs(silver * 100 - cents) > 1e-6) return null;
  return cents;
}
export const centsToSilver = (cents) => cents / 100;
export function silverDisplay(silver) {
  const cents = silverToCents(silver);
  return cents === null ? null : Math.floor(cents / 100);
}
const isCoord = (n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 100000;

export function receiptIdFor(waypointId) {
  return BY_ID.has(waypointId) ? RECEIPT_PREFIX + waypointId : null;
}

export function validateWaypoint(input) {
  const w = snapshot(input);
  if (!w || typeof w !== 'object' || Array.isArray(w)) return { ok: false, reason: 'shape' };
  const keys = Object.keys(w);
  if (keys.length !== FIELDS.length || !FIELDS.every((f) => keys.includes(f))) return { ok: false, reason: 'fields' };
  const canon = BY_ID.get(w.id);
  if (!canon) return { ok: false, reason: 'unknown-waypoint' };
  for (const f of FIELDS) if (w[f] !== canon[f]) return { ok: false, reason: 'spec-mismatch', field: f };
  if (!ZONES.includes(w.zoneId) || !isCoord(w.x) || !isCoord(w.z)) return { ok: false, reason: 'spec-mismatch' };
  return { ok: true, waypoint: canon };
}

export function validateCatalog(input) {
  const list = snapshot(input);
  if (!Array.isArray(list) || list.length !== WAYPOINTS.length) return { ok: false, reason: 'catalog-size' };
  const seen = new Set();
  for (const item of list) {
    const r = validateWaypoint(item);
    if (!r.ok) return r;
    if (seen.has(r.waypoint.id)) return { ok: false, reason: 'duplicate', id: r.waypoint.id };
    seen.add(r.waypoint.id);
  }
  // 보상·레벨 단조(진행 순서)
  for (let i = 1; i < WAYPOINTS.length; i += 1) {
    if (WAYPOINTS[i].xp < WAYPOINTS[i - 1].xp || WAYPOINTS[i].minLevel < WAYPOINTS[i - 1].minLevel) {
      return { ok: false, reason: 'not-monotonic' };
    }
  }
  return { ok: true, count: seen.size };
}

export function getWaypoint(id) {
  return typeof id === 'string' && BY_ID.has(id) ? BY_ID.get(id) : null;
}

export function listWaypoints() {
  return WAYPOINTS.slice();
}

function parseDiscovered(raw) {
  if (!Array.isArray(raw) || raw.length > WAYPOINTS.length) return null;
  const set = new Set();
  for (const id of raw) {
    if (typeof id !== 'string' || !BY_ID.has(id) || set.has(id)) return null;
    set.add(id);
  }
  return set;
}

function parseReceipts(raw) {
  if (!Array.isArray(raw) || raw.length > LEDGER_CAP) return null;
  const own = new Set();
  for (const r of raw) {
    if (typeof r !== 'string' || r.length === 0 || r.length > 200) return null;
    if (r.startsWith(RECEIPT_PREFIX)) {
      const id = r.slice(RECEIPT_PREFIX.length);
      if (!BY_ID.has(id)) return null; // 자체 네임스페이스 위조는 fail-closed
      own.add(r);
    }
    // 타 시스템 영수증은 무시(공통 장부)
  }
  return own;
}

function parsePlayer(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!isCoord(raw.x) || !isCoord(raw.z)) return null;
  if (raw.zoneId !== undefined && !ZONES.includes(raw.zoneId)) return null;
  return raw;
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function planDiscovery(input) {
  const fail = (reason, extra = {}) => ({ ok: false, reason, xp: 0, silver: 0, receiptId: null, ...extra });
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('shape');
  if ('receiptId' in s) return fail('external-receipt-id'); // 영수증 키는 내부 고정
  const wp = getWaypoint(s.waypointId);
  if (!wp) return fail('unknown-waypoint');
  const player = parsePlayer(s.player);
  if (!player) return fail('player-shape');
  if (!isInt(s.level, 1, 999)) return fail('level-shape');
  const silverCents = silverToCents(s.silver);
  if (silverCents === null) {
    const huge = typeof s.silver === 'number' && Number.isFinite(s.silver)
      && s.silver > Number.MAX_SAFE_INTEGER / 100;
    return fail(huge ? 'save-capacity' : 'wallet-shape');
  }
  if (!isInt(s.xp, 0, Number.MAX_SAFE_INTEGER)) return fail('wallet-shape');
  const discovered = parseDiscovered(s.discoveredIds);
  if (!discovered) return fail('discovered-shape');
  const receipts = parseReceipts(s.receipts);
  if (!receipts) return fail('receipts-shape');
  if (s.receipts.length > LEDGER_CAP) return fail('save-capacity');

  // 실제 지역 ID 필수(닷 검수): 좌표만으로 다른 지역 거점을 발견 처리하지 않는다.
  if (player.zoneId === undefined) return fail('zone-required', { requiredZoneId: wp.zoneId });
  if (player.zoneId !== wp.zoneId) return fail('wrong-zone');
  const receiptId = receiptIdFor(wp.id);
  const already = discovered.has(wp.id);
  const receipted = receipts.has(receiptId);
  if (already || receipted) {
    // 부분 상태(목록만/영수증만)도 재지급 0. 목록 누락분은 정합화해 반환.
    const next = new Set(discovered); next.add(wp.id);
    return fail('duplicate', { duplicate: true, nextDiscoveredIds: [...next], receiptId,
      nextSilver: centsToSilver(silverCents), silverDisplay: silverDisplay(s.silver), nextXp: s.xp });
  }
  if (s.level < wp.minLevel) return fail('level-gate', { minLevel: wp.minLevel });
  const dist = distance(player, wp);
  if (dist > wp.discoverRadiusM) return fail('too-far', { distanceM: Math.round(dist), discoverRadiusM: wp.discoverRadiusM });
  // 저장 용량·안전 정수 선검사: 성공 반환 후 저장 불가 상태 금지
  if (s.receipts.length >= LEDGER_CAP) return fail('save-capacity');
  if (silverCents > Number.MAX_SAFE_INTEGER - wp.silver * 100 || s.xp > Number.MAX_SAFE_INTEGER - wp.xp) return fail('save-capacity');

  const next = new Set(discovered); next.add(wp.id);
  return {
    ok: true,
    waypointId: wp.id,
    labelKo: wp.labelKo,
    xp: wp.xp,
    silver: wp.silver,
    receiptId,
    nextDiscoveredIds: WAYPOINTS.filter((w) => next.has(w.id)).map((w) => w.id),
    nextSilver: centsToSilver(silverCents + wp.silver * 100),
    silverDisplay: Math.floor((silverCents + wp.silver * 100) / 100),
    nextXp: s.xp + wp.xp,
    fastTravelUnlocked: true,
    atomicSaveSpec: ATOMIC_SAVE_SPEC,
  };
}

const DIRS = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];
function directionKo(dx, dz) {
  if (dx === 0 && dz === 0) return '도착';
  // 화면 좌표: -z가 북. 각도를 8방위로 양자화.
  const ang = Math.atan2(dx, -dz); // 북=0, 동=+90도
  const idx = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8;
  return DIRS[idx];
}
function distanceLabel(m) {
  if (m < 1) return '도착';
  if (m < 1000) return `${Math.round(m)}m`;
  return `${(m / 1000).toFixed(1)}km`;
}

export function planMinimapPings(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return { ok: false, reason: 'shape', pings: [] };
  const player = parsePlayer(s.player);
  if (!player) return { ok: false, reason: 'player-shape', pings: [] };
  const discovered = parseDiscovered(s.discoveredIds);
  if (!discovered) return { ok: false, reason: 'discovered-shape', pings: [] };
  const maxPings = s.maxPings === undefined ? WAYPOINTS.length : s.maxPings;
  if (!isInt(maxPings, 1, WAYPOINTS.length)) return { ok: false, reason: 'max-pings-shape', pings: [] };

  const pings = [];
  for (const wp of WAYPOINTS) {
    const dist = distance(player, wp);
    const found = discovered.has(wp.id);
    if (!found && dist > wp.hintRadiusM) continue; // 먼 미발견 거점은 핑 없음
    pings.push({
      waypointId: found ? wp.id : null, // 미발견은 정체 마스킹
      labelKo: found ? wp.labelKo : '미발견 거점',
      discovered: found,
      icon: found ? wp.pingIcon : 'unknown',
      color: found ? wp.pingColor : '#9a948a',
      distanceM: Math.round(dist),
      distanceLabel: distanceLabel(dist),
      directionKo: directionKo(wp.x - player.x, wp.z - player.z),
      withinDiscoverRadius: dist <= wp.discoverRadiusM,
    });
  }
  pings.sort((a, b) => a.distanceM - b.distanceM);
  return { ok: true, pings: pings.slice(0, maxPings) };
}

export function planDiscoverySummary(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return { ok: false, reason: 'shape' };
  const discovered = parseDiscovered(s.discoveredIds);
  if (!discovered) return { ok: false, reason: 'discovered-shape' };
  const remaining = WAYPOINTS.filter((w) => !discovered.has(w.id));
  return {
    ok: true,
    discoveredCount: discovered.size,
    totalCount: WAYPOINTS.length,
    complete: remaining.length === 0,
    remainingXp: remaining.reduce((a, w) => a + w.xp, 0),
    remainingSilver: remaining.reduce((a, w) => a + w.silver, 0),
    nextWaypointId: remaining.length ? remaining[0].id : null,
  };
}
