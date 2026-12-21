// DDD7: 1막 컴팩트 HUD · 좌상단 시설 거리(m) 마커 · 월드맵 한글 라벨 매핑 데이터
// 배정: PR #1 댓글 7901383545 DDD7 (act1_hud_compact_data_v48.js).
// 신규 파일 전용, 기존 파일 수정 0, DOM/Math.random 없음. 숫자는 테스트 가설이며
// 본편 통합·실기기 표시는 미검증. 오염 입력은 descriptor 스냅샷으로
// fail-closed 처리한다(getter 미실행, sparse·미등록 키 거부).

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'unverified',
  device: 'unverified',
});

// ---- 등록 목록 (이 목록 밖의 값은 전부 거부) ----
export const ZONE_IDS = Object.freeze([
  'arden_castle', 'byron_plain', 'blood_wasteland', 'cursed_forest',
  'catacombs', 'blood_corridor', 'abyss_altar',
]);
const ZONE_SET = new Set(ZONE_IDS);

// 시설 마커는 아르덴 성 마을에서만 좌상단에 표시한다.
export const FACILITY_TOWN_ZONE_ID = 'arden_castle';
export const FACILITY_IDS = Object.freeze([
  'merchant', 'warehouse', 'blacksmith', 'goddess_shrine',
  'inn', 'guild', 'alchemist', 'stable',
]);
const FACILITY_SET = new Set(FACILITY_IDS);

export const HUD_ELEMENT_IDS = Object.freeze([
  'hp_bar', 'boss_bar', 'mp_bar', 'skill_slots', 'potion_slot', 'minimap',
  'facility_markers', 'quest_tracker', 'level_badge', 'xp_bar',
  'silver_counter', 'menu_button',
]);
const HUD_SET = new Set(HUD_ELEMENT_IDS);

export const ICON_KEYS = Object.freeze([
  'heart', 'boss', 'mana', 'skill', 'potion', 'map', 'pin', 'quest',
  'level', 'xp', 'silver', 'menu',
  'shop', 'chest', 'anvil', 'shrine', 'bed', 'banner', 'flask', 'horse',
  'castle', 'plain', 'wasteland', 'forest', 'crypt', 'corridor', 'altar',
  'gate',
]);
const ICON_SET = new Set(ICON_KEYS);

const ANCHORS = Object.freeze([
  'top_left', 'top_center', 'top_right',
  'bottom_left', 'bottom_center', 'bottom_right',
]);
const ANCHOR_SET = new Set(ANCHORS);
const SHOW_WHEN = Object.freeze(['always', 'town', 'explore', 'combat', 'boss']);
const SHOW_WHEN_SET = new Set(SHOW_WHEN);
export const HUD_CONTEXTS = Object.freeze(['town', 'explore', 'combat', 'boss']);
const CONTEXT_SET = new Set(HUD_CONTEXTS);
const LABEL_KINDS = Object.freeze(['zone', 'facility', 'gate']);
const LABEL_KIND_SET = new Set(LABEL_KINDS);

export const MIN_TOUCH_PX = 44;
export const COMPACT_WIDTH_PX = 480; // 이보다 좁으면 저우선 요소 접힘
export const COMPACT_HIDE_PRIORITY = 70; // priority가 이보다 크면 컴팩트에서 접힘
export const ARRIVAL_RADIUS_M = 3;
export const MAX_MARKERS = 8;
const MAX_VIEWPORT_PX = 10000;
const MAX_COORD_M = 500;
const MAX_DISTANCE_M = 100000;
const MIN_FACILITY_GAP_M = 8;
const MIN_LABEL_GAP = 12; // 월드맵 u/v(0~1000) 최소 간격

const HANGUL_RE = /^[가-힣][가-힣0-9 ·]*$/;
function isKoreanLabel(v, maxChars) {
  return typeof v === 'string' && v.length >= 1 && v.length <= maxChars
    && HANGUL_RE.test(v) && /[가-힣]/.test(v);
}
function isFiniteIn(v, lo, hi) {
  return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
}
function isIntIn(v, lo, hi) {
  return Number.isInteger(v) && v >= lo && v <= hi;
}

// ---- descriptor 스냅샷 (getter 미실행) ----
function snapObject(value, allowedKeys, requiredKeys = allowedKeys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return null;
  const allowed = new Set(allowedKeys);
  const out = {};
  for (const [key, desc] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
    if (!allowed.has(key)) return null;
    if (!('value' in desc)) return null; // accessor: 호출하지 않고 거부
    out[key] = desc.value;
  }
  for (const key of requiredKeys) {
    if (!Object.prototype.hasOwnProperty.call(out, key)) return null;
  }
  return out;
}
function snapArray(value, maxLen) {
  if (!Array.isArray(value)) return null;
  const lenDesc = Object.getOwnPropertyDescriptor(value, 'length');
  if (!lenDesc || !('value' in lenDesc)) return null;
  const len = lenDesc.value;
  if (!Number.isInteger(len) || len < 0 || len > maxLen) return null;
  const out = new Array(len);
  for (const [key, desc] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
    if (key === 'length') continue;
    const idx = Number(key);
    if (!Number.isInteger(idx) || String(idx) !== key || idx < 0 || idx >= len) return null;
    if (!('value' in desc)) return null;
    out[idx] = desc.value;
  }
  for (let i = 0; i < len; i++) {
    if (!Object.prototype.hasOwnProperty.call(out, i)) return null; // sparse 거부
  }
  return out;
}
function snapIdArray(value, allowedSet, maxLen) {
  const arr = snapArray(value, maxLen);
  if (arr === null) return null;
  const seen = new Set();
  for (const id of arr) {
    if (typeof id !== 'string' || !allowedSet.has(id) || seen.has(id)) return null;
    seen.add(id);
  }
  return arr;
}

// ---- 카탈로그 데이터 ----
// offsetX: 좌/우 앵커는 해당 가장자리로부터, 중앙 앵커는 0 고정.
// offsetY: 상단 앵커는 위에서, 하단 앵커는 아래 가장자리로부터의 거리.
const HUD_KEYS = ['id', 'label', 'anchor', 'width', 'height', 'offsetX', 'offsetY',
  'priority', 'interactive', 'showWhen', 'iconKey'];
export const HUD_ELEMENTS = Object.freeze([
  { id: 'hp_bar', label: '체력', anchor: 'top_left', width: 160, height: 18, offsetX: 8, offsetY: 8, priority: 10, interactive: false, showWhen: 'always', iconKey: 'heart' },
  { id: 'boss_bar', label: '보스 체력', anchor: 'top_center', width: 260, height: 22, offsetX: 0, offsetY: 156, priority: 12, interactive: false, showWhen: 'boss', iconKey: 'boss' },
  { id: 'mp_bar', label: '마나', anchor: 'top_left', width: 160, height: 14, offsetX: 8, offsetY: 30, priority: 18, interactive: false, showWhen: 'always', iconKey: 'mana' },
  { id: 'skill_slots', label: '스킬', anchor: 'bottom_center', width: 320, height: 56, offsetX: 0, offsetY: 8, priority: 24, interactive: true, showWhen: 'always', iconKey: 'skill' },
  { id: 'potion_slot', label: '물약', anchor: 'bottom_right', width: 52, height: 52, offsetX: 8, offsetY: 72, priority: 30, interactive: true, showWhen: 'always', iconKey: 'potion' },
  { id: 'minimap', label: '미니맵', anchor: 'top_right', width: 104, height: 104, offsetX: 8, offsetY: 8, priority: 36, interactive: true, showWhen: 'always', iconKey: 'map' },
  { id: 'facility_markers', label: '시설 안내', anchor: 'top_left', width: 168, height: 64, offsetX: 8, offsetY: 48, priority: 42, interactive: false, showWhen: 'town', iconKey: 'pin' },
  { id: 'quest_tracker', label: '퀘스트', anchor: 'top_right', width: 160, height: 36, offsetX: 8, offsetY: 116, priority: 52, interactive: false, showWhen: 'always', iconKey: 'quest' },
  { id: 'level_badge', label: '레벨', anchor: 'top_left', width: 56, height: 20, offsetX: 172, offsetY: 8, priority: 58, interactive: false, showWhen: 'always', iconKey: 'level' },
  { id: 'xp_bar', label: '경험치', anchor: 'bottom_center', width: 240, height: 10, offsetX: 0, offsetY: 68, priority: 64, interactive: false, showWhen: 'always', iconKey: 'xp' },
  { id: 'silver_counter', label: '은화', anchor: 'top_right', width: 96, height: 24, offsetX: 8, offsetY: 156, priority: 78, interactive: false, showWhen: 'always', iconKey: 'silver' },
  { id: 'menu_button', label: '메뉴', anchor: 'bottom_left', width: 44, height: 44, offsetX: 8, offsetY: 72, priority: 88, interactive: true, showWhen: 'always', iconKey: 'menu' },
].map((e) => Object.freeze(e)));

const FACILITY_KEYS = ['id', 'label', 'service', 'zoneId', 'x', 'z', 'iconKey'];
// 좌표는 아르덴 성 마을 로컬 미터. 북쪽은 -z.
export const FACILITIES = Object.freeze([
  { id: 'merchant', label: '상인', service: '거래', zoneId: 'arden_castle', x: 18, z: -6, iconKey: 'shop' },
  { id: 'warehouse', label: '창고', service: '보관', zoneId: 'arden_castle', x: -22, z: 10, iconKey: 'chest' },
  { id: 'blacksmith', label: '대장간', service: '제작 강화', zoneId: 'arden_castle', x: 30, z: 16, iconKey: 'anvil' },
  { id: 'goddess_shrine', label: '여신 성소', service: '축복 기도', zoneId: 'arden_castle', x: 0, z: -38, iconKey: 'shrine' },
  { id: 'inn', label: '여관', service: '휴식', zoneId: 'arden_castle', x: -30, z: -14, iconKey: 'bed' },
  { id: 'guild', label: '길드', service: '의뢰', zoneId: 'arden_castle', x: 12, z: 28, iconKey: 'banner' },
  { id: 'alchemist', label: '연금술사', service: '물약 제작', zoneId: 'arden_castle', x: -12, z: 30, iconKey: 'flask' },
  { id: 'stable', label: '마구간', service: '탈것', zoneId: 'arden_castle', x: 42, z: -24, iconKey: 'horse' },
].map((e) => Object.freeze(e)));

const LABEL_KEYS = ['id', 'label', 'shortLabel', 'kind', 'zoneId', 'u', 'v', 'iconKey', 'minZoom', 'priority'];
// u/v는 월드맵 0~1000 정규화 좌표. 시설 라벨은 시설 id·한글명을 그대로 공유한다.
export const WORLD_LABELS = Object.freeze([
  { id: 'arden_castle', label: '아르덴 성', shortLabel: '아르덴', kind: 'zone', zoneId: 'arden_castle', u: 300, v: 360, iconKey: 'castle', minZoom: 0, priority: 10 },
  { id: 'byron_plain', label: '바이런 평원', shortLabel: '바이런', kind: 'zone', zoneId: 'byron_plain', u: 520, v: 300, iconKey: 'plain', minZoom: 0, priority: 20 },
  { id: 'blood_wasteland', label: '피의 황무지', shortLabel: '황무지', kind: 'zone', zoneId: 'blood_wasteland', u: 720, v: 430, iconKey: 'wasteland', minZoom: 0, priority: 30 },
  { id: 'cursed_forest', label: '저주받은 숲', shortLabel: '저주숲', kind: 'zone', zoneId: 'cursed_forest', u: 180, v: 620, iconKey: 'forest', minZoom: 0, priority: 40 },
  { id: 'catacombs', label: '카타콤', shortLabel: '카타콤', kind: 'zone', zoneId: 'catacombs', u: 470, v: 610, iconKey: 'crypt', minZoom: 1, priority: 50 },
  { id: 'blood_corridor', label: '피의 회랑', shortLabel: '회랑', kind: 'zone', zoneId: 'blood_corridor', u: 640, v: 720, iconKey: 'corridor', minZoom: 1, priority: 60 },
  { id: 'abyss_altar', label: '심연 제단', shortLabel: '제단', kind: 'zone', zoneId: 'abyss_altar', u: 830, v: 820, iconKey: 'altar', minZoom: 1, priority: 70 },
  { id: 'ash_gate', label: '잿빛 성문', shortLabel: '성문', kind: 'gate', zoneId: 'arden_castle', u: 395, v: 455, iconKey: 'gate', minZoom: 1, priority: 15 },
  { id: 'merchant', label: '상인', shortLabel: '상인', kind: 'facility', zoneId: 'arden_castle', u: 330, v: 335, iconKey: 'shop', minZoom: 2, priority: 21 },
  { id: 'warehouse', label: '창고', shortLabel: '창고', kind: 'facility', zoneId: 'arden_castle', u: 262, v: 392, iconKey: 'chest', minZoom: 2, priority: 22 },
  { id: 'blacksmith', label: '대장간', shortLabel: '대장간', kind: 'facility', zoneId: 'arden_castle', u: 352, v: 402, iconKey: 'anvil', minZoom: 2, priority: 23 },
  { id: 'goddess_shrine', label: '여신 성소', shortLabel: '성소', kind: 'facility', zoneId: 'arden_castle', u: 300, v: 268, iconKey: 'shrine', minZoom: 2, priority: 24 },
  { id: 'inn', label: '여관', shortLabel: '여관', kind: 'facility', zoneId: 'arden_castle', u: 238, v: 318, iconKey: 'bed', minZoom: 2, priority: 25 },
  { id: 'guild', label: '길드', shortLabel: '길드', kind: 'facility', zoneId: 'arden_castle', u: 322, v: 452, iconKey: 'banner', minZoom: 2, priority: 26 },
  { id: 'alchemist', label: '연금술사', shortLabel: '연금', kind: 'facility', zoneId: 'arden_castle', u: 272, v: 462, iconKey: 'flask', minZoom: 2, priority: 27 },
  { id: 'stable', label: '마구간', shortLabel: '마구간', kind: 'facility', zoneId: 'arden_castle', u: 392, v: 292, iconKey: 'horse', minZoom: 2, priority: 28 },
].map((e) => Object.freeze(e)));

// ---- 항목 검증 ----
export function validateHudElement(entry) {
  const e = snapObject(entry, HUD_KEYS);
  if (!e) return { ok: false, reason: 'shape' };
  if (!HUD_SET.has(e.id)) return { ok: false, reason: 'id' };
  if (!isKoreanLabel(e.label, 12)) return { ok: false, reason: 'label' };
  if (!ANCHOR_SET.has(e.anchor)) return { ok: false, reason: 'anchor' };
  if (!isIntIn(e.width, 8, 400) || !isIntIn(e.height, 8, 160)) return { ok: false, reason: 'size' };
  if (typeof e.interactive !== 'boolean') return { ok: false, reason: 'interactive' };
  if (e.interactive && (e.width < MIN_TOUCH_PX || e.height < MIN_TOUCH_PX)) {
    return { ok: false, reason: 'touch' };
  }
  if (!isIntIn(e.offsetX, 0, 400) || !isIntIn(e.offsetY, 0, 400)) return { ok: false, reason: 'offset' };
  if (e.anchor.endsWith('_center') && e.offsetX !== 0) return { ok: false, reason: 'center-offset' };
  if (!isIntIn(e.priority, 1, 100)) return { ok: false, reason: 'priority' };
  if (!SHOW_WHEN_SET.has(e.showWhen)) return { ok: false, reason: 'showWhen' };
  if (!ICON_SET.has(e.iconKey)) return { ok: false, reason: 'icon' };
  // 좌상단 시설 마커는 앵커가 고정이다. 다른 앵커로 옮기면 거부한다.
  if (e.id === 'facility_markers' && e.anchor !== 'top_left') return { ok: false, reason: 'marker-anchor' };
  if (e.id === 'facility_markers' && e.showWhen !== 'town') return { ok: false, reason: 'marker-show' };
  if (e.id === 'boss_bar' && e.showWhen !== 'boss') return { ok: false, reason: 'boss-show' };
  return { ok: true };
}

export function validateFacility(entry) {
  const e = snapObject(entry, FACILITY_KEYS);
  if (!e) return { ok: false, reason: 'shape' };
  if (!FACILITY_SET.has(e.id)) return { ok: false, reason: 'id' };
  if (!isKoreanLabel(e.label, 12) || !isKoreanLabel(e.service, 12)) return { ok: false, reason: 'label' };
  if (e.zoneId !== FACILITY_TOWN_ZONE_ID) return { ok: false, reason: 'zone' };
  if (!isFiniteIn(e.x, -MAX_COORD_M, MAX_COORD_M)
    || !isFiniteIn(e.z, -MAX_COORD_M, MAX_COORD_M)) return { ok: false, reason: 'coord' };
  if (!ICON_SET.has(e.iconKey)) return { ok: false, reason: 'icon' };
  return { ok: true };
}

export function validateWorldLabel(entry) {
  const e = snapObject(entry, LABEL_KEYS);
  if (!e) return { ok: false, reason: 'shape' };
  if (typeof e.id !== 'string' || e.id.length === 0) return { ok: false, reason: 'id' };
  if (!LABEL_KIND_SET.has(e.kind)) return { ok: false, reason: 'kind' };
  if (e.kind === 'zone' && !ZONE_SET.has(e.id)) return { ok: false, reason: 'zone-id' };
  if (e.kind === 'facility' && !FACILITY_SET.has(e.id)) return { ok: false, reason: 'facility-id' };
  if (e.kind === 'gate' && e.id !== 'ash_gate') return { ok: false, reason: 'gate-id' };
  if (!ZONE_SET.has(e.zoneId)) return { ok: false, reason: 'zone' };
  if (e.kind === 'zone' && e.zoneId !== e.id) return { ok: false, reason: 'zone-match' };
  if (e.kind !== 'zone' && e.zoneId !== FACILITY_TOWN_ZONE_ID) return { ok: false, reason: 'town-match' };
  if (!isKoreanLabel(e.label, 12) || !isKoreanLabel(e.shortLabel, 6)) return { ok: false, reason: 'label' };
  if (!isIntIn(e.u, 0, 1000) || !isIntIn(e.v, 0, 1000)) return { ok: false, reason: 'uv' };
  if (!ICON_SET.has(e.iconKey)) return { ok: false, reason: 'icon' };
  if (!isIntIn(e.minZoom, 0, 3)) return { ok: false, reason: 'zoom' };
  if (e.kind === 'facility' && e.minZoom < 2) return { ok: false, reason: 'facility-zoom' };
  if (!isIntIn(e.priority, 1, 100)) return { ok: false, reason: 'priority' };
  return { ok: true };
}

export function validateCatalog(catalog) {
  const c = snapObject(catalog, ['hudElements', 'facilities', 'worldLabels']);
  if (!c) return { ok: false, reason: 'shape' };
  const hud = snapArray(c.hudElements, 64);
  const fac = snapArray(c.facilities, 64);
  const lab = snapArray(c.worldLabels, 64);
  if (!hud || !fac || !lab) return { ok: false, reason: 'arrays' };

  const hudIds = new Set(); const hudPri = new Set();
  for (const raw of hud) {
    const r = validateHudElement(raw);
    if (!r.ok) return { ok: false, reason: `hud:${r.reason}` };
    const e = snapObject(raw, HUD_KEYS);
    if (hudIds.has(e.id) || hudPri.has(e.priority)) return { ok: false, reason: 'hud-duplicate' };
    hudIds.add(e.id); hudPri.add(e.priority);
  }
  if (hudIds.size !== HUD_ELEMENT_IDS.length) return { ok: false, reason: 'hud-incomplete' };

  const facIds = new Set(); const facLabels = new Map();
  const facSnapped = [];
  for (const raw of fac) {
    const r = validateFacility(raw);
    if (!r.ok) return { ok: false, reason: `facility:${r.reason}` };
    const e = snapObject(raw, FACILITY_KEYS);
    if (facIds.has(e.id)) return { ok: false, reason: 'facility-duplicate' };
    facIds.add(e.id); facLabels.set(e.id, e.label); facSnapped.push(e);
  }
  if (facIds.size !== FACILITY_IDS.length) return { ok: false, reason: 'facility-incomplete' };
  for (let i = 0; i < facSnapped.length; i++) {
    for (let j = i + 1; j < facSnapped.length; j++) {
      const dx = facSnapped[i].x - facSnapped[j].x;
      const dz = facSnapped[i].z - facSnapped[j].z;
      if (Math.hypot(dx, dz) < MIN_FACILITY_GAP_M) return { ok: false, reason: 'facility-gap' };
    }
  }

  const labIds = new Set(); const labPri = new Set(); const labSnapped = [];
  for (const raw of lab) {
    const r = validateWorldLabel(raw);
    if (!r.ok) return { ok: false, reason: `label:${r.reason}` };
    const e = snapObject(raw, LABEL_KEYS);
    if (labIds.has(e.id) || labPri.has(e.priority)) return { ok: false, reason: 'label-duplicate' };
    labIds.add(e.id); labPri.add(e.priority); labSnapped.push(e);
    // 시설 라벨은 시설 한글명과 정확히 같아야 한다(매핑 단일화).
    if (e.kind === 'facility' && facLabels.get(e.id) !== e.label) {
      return { ok: false, reason: 'label-facility-mismatch' };
    }
  }
  for (const zoneId of ZONE_IDS) {
    if (!labIds.has(zoneId)) return { ok: false, reason: 'label-zone-incomplete' };
  }
  for (const facId of FACILITY_IDS) {
    if (!labIds.has(facId)) return { ok: false, reason: 'label-facility-incomplete' };
  }
  if (!labIds.has('ash_gate')) return { ok: false, reason: 'label-gate-incomplete' };
  for (let i = 0; i < labSnapped.length; i++) {
    for (let j = i + 1; j < labSnapped.length; j++) {
      const du = labSnapped[i].u - labSnapped[j].u;
      const dv = labSnapped[i].v - labSnapped[j].v;
      if (Math.hypot(du, dv) < MIN_LABEL_GAP) return { ok: false, reason: 'label-gap' };
    }
  }
  return { ok: true };
}

// ---- 조회 ----
export function getHudElement(id) {
  if (typeof id !== 'string' || !HUD_SET.has(id)) return null;
  return HUD_ELEMENTS.find((e) => e.id === id) || null;
}
export function getFacility(id) {
  if (typeof id !== 'string' || !FACILITY_SET.has(id)) return null;
  return FACILITIES.find((e) => e.id === id) || null;
}
export function getWorldLabel(id) {
  if (typeof id !== 'string') return null;
  return WORLD_LABELS.find((e) => e.id === id) || null;
}
export function listHudElements() {
  return [...HUD_ELEMENTS].sort((a, b) => a.priority - b.priority);
}
export function listFacilities() { return [...FACILITIES]; }
export function listWorldLabels() {
  return [...WORLD_LABELS].sort((a, b) => a.priority - b.priority);
}
// id → 한글 라벨 매핑. 미등록·프로토타입 키는 null.
export function koreanLabelFor(id) {
  const label = getWorldLabel(id);
  if (label) return label.label;
  const hud = getHudElement(id);
  return hud ? hud.label : null;
}

// ---- 거리 라벨 ----
// 도착 반경 안이면 '도착', 1km 미만은 정수 m, 이상은 소수 1자리 km.
export function distanceLabel(distanceM) {
  if (!isFiniteIn(distanceM, 0, MAX_DISTANCE_M)) return null;
  if (distanceM <= ARRIVAL_RADIUS_M) return '도착';
  if (distanceM < 1000) return `${Math.round(distanceM)}m`;
  return `${(distanceM / 1000).toFixed(1)}km`;
}

const BEARINGS = Object.freeze(['북', '북동', '동', '남동', '남', '남서', '서', '북서']);
export function bearingLabel(dx, dz) {
  if (!isFiniteIn(dx, -MAX_DISTANCE_M, MAX_DISTANCE_M)
    || !isFiniteIn(dz, -MAX_DISTANCE_M, MAX_DISTANCE_M)) return null;
  if (dx === 0 && dz === 0) return '도착';
  // 북쪽은 -z. 북을 0도로 시계 방향 각도를 8방위로 나눈다.
  const deg = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360;
  return BEARINGS[Math.round(deg / 45) % 8];
}

// ---- 좌상단 시설 거리 마커 계획 ----
// 마을에서만, 발견한 시설만, 가까운 순으로 최대 maxMarkers개.
export function planFacilityMarkers(input) {
  const inp = snapObject(input,
    ['zoneId', 'playerX', 'playerZ', 'discoveredIds', 'maxMarkers'],
    ['zoneId', 'playerX', 'playerZ', 'discoveredIds']);
  if (!inp) return { ok: false, reason: 'shape', markers: [] };
  if (!ZONE_SET.has(inp.zoneId)) return { ok: false, reason: 'zone', markers: [] };
  if (!isFiniteIn(inp.playerX, -MAX_COORD_M, MAX_COORD_M)
    || !isFiniteIn(inp.playerZ, -MAX_COORD_M, MAX_COORD_M)) {
    return { ok: false, reason: 'player-coord', markers: [] };
  }
  const discovered = snapIdArray(inp.discoveredIds, FACILITY_SET, FACILITY_IDS.length);
  if (!discovered) return { ok: false, reason: 'discovered', markers: [] };
  const maxMarkers = inp.maxMarkers === undefined ? 3 : inp.maxMarkers;
  if (!isIntIn(maxMarkers, 1, MAX_MARKERS)) return { ok: false, reason: 'maxMarkers', markers: [] };
  if (inp.zoneId !== FACILITY_TOWN_ZONE_ID) {
    return { ok: true, visible: false, reason: 'not-town', markers: [] };
  }
  const discoveredSet = new Set(discovered);
  const markers = FACILITIES
    .filter((f) => discoveredSet.has(f.id))
    .map((f) => {
      const dx = f.x - inp.playerX;
      const dz = f.z - inp.playerZ;
      const distanceM = Math.hypot(dx, dz);
      const arrived = distanceM <= ARRIVAL_RADIUS_M;
      return {
        id: f.id,
        label: f.label,
        service: f.service,
        iconKey: f.iconKey,
        distanceM: Math.round(distanceM * 10) / 10,
        distanceLabel: distanceLabel(distanceM),
        bearing: arrived ? '도착' : bearingLabel(dx, dz),
        arrived,
        text: arrived ? `${f.label} 도착` : `${f.label} ${distanceLabel(distanceM)}`,
      };
    })
    .sort((a, b) => (a.distanceM - b.distanceM) || (a.id < b.id ? -1 : 1))
    .slice(0, maxMarkers);
  return { ok: true, visible: true, anchor: 'top_left', markers };
}

// ---- 컴팩트 HUD 배치 계획 ----
// 축소하지 않는다. 들어가지 않거나 겹치면 ok:false.
function rectFor(e, width, height) {
  let x;
  if (e.anchor.endsWith('_left')) x = e.offsetX;
  else if (e.anchor.endsWith('_right')) x = width - e.offsetX - e.width;
  else x = Math.round((width - e.width) / 2);
  const y = e.anchor.startsWith('top_')
    ? e.offsetY
    : height - e.offsetY - e.height;
  return { id: e.id, label: e.label, iconKey: e.iconKey, x, y, width: e.width, height: e.height, priority: e.priority };
}
function overlaps(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width
    && a.y < b.y + b.height && b.y < a.y + a.height;
}
export function planCompactHud(input) {
  const inp = snapObject(input, ['width', 'height', 'context']);
  if (!inp) return { ok: false, reason: 'shape', elements: [], collapsed: [] };
  if (!isIntIn(inp.width, 1, MAX_VIEWPORT_PX) || !isIntIn(inp.height, 1, MAX_VIEWPORT_PX)) {
    return { ok: false, reason: 'viewport', elements: [], collapsed: [] };
  }
  if (!CONTEXT_SET.has(inp.context)) return { ok: false, reason: 'context', elements: [], collapsed: [] };
  const compact = inp.width < COMPACT_WIDTH_PX;
  const visible = [];
  const collapsed = [];
  for (const e of listHudElements()) {
    const contextMatch = e.showWhen === 'always'
      || e.showWhen === inp.context
      || (inp.context === 'boss' && e.showWhen === 'combat');
    if (!contextMatch) continue;
    if (compact && e.priority > COMPACT_HIDE_PRIORITY) {
      collapsed.push(e.id);
      continue;
    }
    visible.push(e);
  }
  const rects = visible.map((e) => rectFor(e, inp.width, inp.height));
  for (const r of rects) {
    if (r.x < 0 || r.y < 0 || r.x + r.width > inp.width || r.y + r.height > inp.height) {
      return { ok: false, reason: 'layout-overflow', compact, elements: [], collapsed };
    }
  }
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      if (overlaps(rects[i], rects[j])) {
        return { ok: false, reason: 'layout-overlap', compact, elements: [], collapsed };
      }
    }
  }
  return { ok: true, compact, context: inp.context, elements: rects, collapsed };
}

// ---- 월드맵 한글 라벨 계획 ----
// 줌 단계에 맞는 라벨만. 미발견 구역은 이름 대신 '미발견 지역'으로 가린다.
// 시설·성문은 소속 구역(아르덴 성)이 발견됐을 때만 이름을 보여준다.
export function planWorldMapLabels(input) {
  const inp = snapObject(input, ['zoom', 'discoveredZoneIds']);
  if (!inp) return { ok: false, reason: 'shape', labels: [] };
  if (!isIntIn(inp.zoom, 0, 3)) return { ok: false, reason: 'zoom', labels: [] };
  const discovered = snapIdArray(inp.discoveredZoneIds, ZONE_SET, ZONE_IDS.length);
  if (!discovered) return { ok: false, reason: 'discovered', labels: [] };
  const discoveredSet = new Set(discovered);
  const labels = listWorldLabels()
    .filter((e) => e.minZoom <= inp.zoom)
    .map((e) => {
      const known = discoveredSet.has(e.zoneId);
      return {
        id: e.id,
        kind: e.kind,
        zoneId: e.zoneId,
        u: e.u,
        v: e.v,
        iconKey: e.iconKey,
        known,
        label: known ? e.label : '미발견 지역',
        shortLabel: known ? e.shortLabel : '미발견',
      };
    });
  return { ok: true, zoom: inp.zoom, labels };
}
