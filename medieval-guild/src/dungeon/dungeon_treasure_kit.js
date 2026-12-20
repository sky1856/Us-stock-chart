// dungeon_treasure_kit.js — MM3 던전 보물 키트 순수 데이터 모듈 (MUSE).
//
// 던전 보물 프롭(보물상자 등급별, 성물함, 드롭 빛기둥, 유물 제단,
// 금화 더미, 보석 군락)을 다크초코 3D 엔진 v4.3 규격(STD 재질 코드 8종,
// 선택적 곡면 스무딩 태그, 금속 이방성 반사)에 맞춰 결정론적 순수
// 데이터로 정의한다.
//
// - 순수 ES module: DOM 없음, Math.random 없음, 입력 -> 반환만 한다.
// - 재질 코드/스무딩 태그는 이름 문자열 참조이며 파일 간 import 의존이 없다.
// - 오염 입력(null/sparse/비배열/비유한/프로토타입 키 등)은 예외 없이
//   fail-closed(null 또는 오류 목록)로 처리한다.
// - 반환 객체는 깊은 복사 + 동결되어 레지스트리를 오염시킬 수 없다.
// - 모든 숫자는 테스트 가설이다. 데이터 정의만 검증하며 로드/렌더/판정은
//   미검증이다(VERIFICATION_LEVELS 참조).
// - 발광은 프롭 자체 파라미터만 정의한다. 블룸은 엔진 담당이다.
// - 보상 지급/확률/정산은 이 모듈 범위 밖이다(외형 데이터만).

export const VERIFICATION_LEVELS = Object.freeze([
  Object.freeze({ id: 'data-definition', nameKo: '데이터 정의', verifiedByThisModule: true,
    note: '이 모듈 QA 범위: 코드/태그 참조, 예산, 상태 전이 표의 정합성.' }),
  Object.freeze({ id: 'load', nameKo: '로드', verifiedByThisModule: false,
    note: '엔진이 이 데이터를 읽어 지오메트리를 만드는지는 미검증.' }),
  Object.freeze({ id: 'render', nameKo: '렌더', verifiedByThisModule: false,
    note: '실제 3D 렌더, 빛기둥/발광 화면 결과는 미검증.' }),
  Object.freeze({ id: 'judgment', nameKo: '판정', verifiedByThisModule: false,
    note: '충돌/상호작용 반경이 본편 판정과 일치하는지는 미검증.' }),
]);

export const STD_MATERIAL_CODES = Object.freeze([
  'STEEL_BLADE', 'DARK_IRON', 'GOLD_TRIM', 'WET_COBBLE',
  'ANCIENT_STONE', 'PINE_WOOD', 'RUNE_GLOW', 'MOSS',
]);

export const ANISOTROPIC_PROFILES = Object.freeze({
  STEEL_BLADE: Object.freeze({ aniso: 1.25, pow: 46, rim: 0.75 }),
  DARK_IRON: Object.freeze({ aniso: 0.78, pow: 36, rim: 0.50 }),
  GOLD_TRIM: Object.freeze({ aniso: 1.00, pow: 42, rim: 0.60 }),
});
export const ANISOTROPIC_METAL_CODES = Object.freeze(Object.keys(ANISOTROPIC_PROFILES));

export const SMOOTHING_TAGS = Object.freeze([
  'face', 'faceF', 'helmetDome', 'hood', 'pauldron',
  'robe', 'kitRock', 'kitMoss', 'kitPine',
]);

export const RARITIES = Object.freeze(['common', 'rare', 'epic', 'legendary']);
export const CHEST_STATES = Object.freeze(['closed', 'opening', 'open', 'looted']);

export const TREASURE_LIMITS = Object.freeze({
  heightM: Object.freeze([0.05, 6]),
  footprintM: Object.freeze([0.05, 6]),
  collisionRadiusM: Object.freeze([0, 3]),
  interactRadiusM: Object.freeze([0, 4]),
  tris: Object.freeze([20, 30000]),
  mobileTrisRatioMax: 0.65,
  emissiveIntensity: Object.freeze([0, 3]),
  particleRatePerSec: Object.freeze([0, 240]),
  beamHeightM: Object.freeze([0, 8]),
  lidAngleDeg: Object.freeze([0, 120]),
  verts: Object.freeze([1, 30000]),
  meshes: Object.freeze([1, 64]),
  parts: Object.freeze([1, 64]),
});

const ID_RE = /^[a-z][a-z0-9_]*$/;
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const POLLUTED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const KINDS = Object.freeze(['chest', 'coffer', 'beam', 'altar', 'pile', 'cluster']);
const HITBOX_SHAPES = Object.freeze(['cylinder', 'box', 'none']);

const DISPOSE = Object.freeze({
  ownership: 'instance',
  releaseInstanceOwnedOnce: true,
  preserveSharedPbrCache: true,
  releaseGeometry: true,
  releaseMaterial: true,
  releaseTextures: true,
});

function item(p) { return { ...p, originY: 0, dispose: { ...DISPOSE } }; }
function part(slot, stdCode, smoothingTag, tris) {
  return { slot, stdCode, smoothingTag,
    anisotropic: ANISOTROPIC_METAL_CODES.includes(stdCode), tris };
}

// budget.desktopTris는 parts tris 합과 같아야 하고, mobileTris는
// desktopTris 이하여야 한다(검증기 강제). beam은 충돌 없음(none/0).
const ITEMS = [
  item({ id: 'chest_common', kind: 'chest', rarity: 'common',
    nameKo: '낡은 보물상자', nameEn: 'WORN TREASURE CHEST',
    heightM: 0.62, footprintM: 0.9,
    parts: [part('body', 'PINE_WOOD', null, 420), part('lid', 'PINE_WOOD', null, 360),
      part('bands', 'DARK_IRON', null, 240), part('lock', 'DARK_IRON', null, 120),
      part('inner_glow', 'RUNE_GLOW', null, 60)],
    glow: { color: '#FFD98A', emissiveIntensity: 0.35, particleRatePerSec: 6, bloomOwner: 'engine' },
    beam: { color: '#CFCFCF', heightM: 1.6, radiusM: 0.22, opacity: 0.28 },
    lid: { closedDeg: 0, openDeg: 102, hinge: 'rear' },
    collision: { shape: 'box', radiusM: 0.48, interactRadiusM: 1.4 },
    budget: { desktopTris: 1200, mobileTris: 720, verts: 980, meshes: 5 } }),
  item({ id: 'chest_rare', kind: 'chest', rarity: 'rare',
    nameKo: '강철 보물상자', nameEn: 'IRONBOUND TREASURE CHEST',
    heightM: 0.68, footprintM: 0.95,
    parts: [part('body', 'PINE_WOOD', null, 520), part('lid', 'PINE_WOOD', null, 440),
      part('bands', 'STEEL_BLADE', null, 380), part('lock', 'STEEL_BLADE', null, 180),
      part('gems', 'RUNE_GLOW', 'helmetDome', 240), part('inner_glow', 'RUNE_GLOW', null, 60)],
    glow: { color: '#7AB8FF', emissiveIntensity: 0.8, particleRatePerSec: 18, bloomOwner: 'engine' },
    beam: { color: '#4A9DFF', heightM: 2.4, radiusM: 0.26, opacity: 0.4 },
    lid: { closedDeg: 0, openDeg: 105, hinge: 'rear' },
    collision: { shape: 'box', radiusM: 0.5, interactRadiusM: 1.4 },
    budget: { desktopTris: 1820, mobileTris: 1090, verts: 1460, meshes: 6 } }),
  item({ id: 'chest_epic', kind: 'chest', rarity: 'epic',
    nameKo: '룬 새긴 보물상자', nameEn: 'RUNE-CARVED TREASURE CHEST',
    heightM: 0.74, footprintM: 1.0,
    parts: [part('body', 'ANCIENT_STONE', 'kitRock', 760), part('lid', 'ANCIENT_STONE', 'kitRock', 620),
      part('trim', 'GOLD_TRIM', null, 420), part('lock', 'GOLD_TRIM', null, 200),
      part('runes', 'RUNE_GLOW', null, 360), part('inner_glow', 'RUNE_GLOW', null, 80)],
    glow: { color: '#C07AFF', emissiveIntensity: 1.4, particleRatePerSec: 36, bloomOwner: 'engine' },
    beam: { color: '#A64DFF', heightM: 3.2, radiusM: 0.3, opacity: 0.52 },
    lid: { closedDeg: 0, openDeg: 108, hinge: 'rear' },
    collision: { shape: 'box', radiusM: 0.53, interactRadiusM: 1.5 },
    budget: { desktopTris: 2440, mobileTris: 1460, verts: 1920, meshes: 6 } }),
  item({ id: 'chest_legendary', kind: 'chest', rarity: 'legendary',
    nameKo: '전설의 보물상자', nameEn: 'LEGENDARY TREASURE CHEST',
    heightM: 0.82, footprintM: 1.1,
    parts: [part('body', 'DARK_IRON', null, 880), part('lid', 'DARK_IRON', null, 720),
      part('trim', 'GOLD_TRIM', null, 640), part('lock', 'GOLD_TRIM', 'helmetDome', 280),
      part('crown_gem', 'RUNE_GLOW', 'helmetDome', 320), part('runes', 'RUNE_GLOW', null, 420),
      part('inner_glow', 'RUNE_GLOW', null, 100)],
    glow: { color: '#FFB347', emissiveIntensity: 2.2, particleRatePerSec: 64, bloomOwner: 'engine' },
    beam: { color: '#FF9D2E', heightM: 4.2, radiusM: 0.36, opacity: 0.65 },
    lid: { closedDeg: 0, openDeg: 112, hinge: 'rear' },
    collision: { shape: 'box', radiusM: 0.58, interactRadiusM: 1.6 },
    budget: { desktopTris: 3360, mobileTris: 2010, verts: 2620, meshes: 7 } }),
  item({ id: 'relic_coffer', kind: 'coffer', rarity: 'epic',
    nameKo: '고대 성물함', nameEn: 'ANCIENT RELIC COFFER',
    heightM: 0.55, footprintM: 0.8,
    parts: [part('body', 'ANCIENT_STONE', 'kitRock', 640), part('lid', 'ANCIENT_STONE', 'kitRock', 480),
      part('trim', 'GOLD_TRIM', null, 360), part('seal', 'RUNE_GLOW', 'helmetDome', 220),
      part('moss', 'MOSS', 'kitMoss', 180)],
    glow: { color: '#FFE9A8', emissiveIntensity: 1.0, particleRatePerSec: 14, bloomOwner: 'engine' },
    beam: { color: '#FFD76A', heightM: 2.8, radiusM: 0.28, opacity: 0.48 },
    lid: { closedDeg: 0, openDeg: 96, hinge: 'rear' },
    collision: { shape: 'box', radiusM: 0.44, interactRadiusM: 1.4 },
    budget: { desktopTris: 1880, mobileTris: 1120, verts: 1490, meshes: 5 } }),
  item({ id: 'loot_beam', kind: 'beam', rarity: 'legendary',
    nameKo: '전설 드롭 빛기둥', nameEn: 'LEGENDARY LOOT BEAM',
    heightM: 4.2, footprintM: 0.72,
    parts: [part('column', 'RUNE_GLOW', null, 240), part('core', 'RUNE_GLOW', null, 160),
      part('base_ring', 'GOLD_TRIM', null, 180), part('motes', 'RUNE_GLOW', null, 120)],
    glow: { color: '#FFB347', emissiveIntensity: 2.6, particleRatePerSec: 90, bloomOwner: 'engine' },
    beam: { color: '#FF9D2E', heightM: 4.2, radiusM: 0.36, opacity: 0.65 },
    lid: null,
    collision: { shape: 'none', radiusM: 0, interactRadiusM: 1.2 },
    budget: { desktopTris: 700, mobileTris: 420, verts: 560, meshes: 4 } }),
  item({ id: 'relic_altar', kind: 'altar', rarity: 'rare',
    nameKo: '유물 제단', nameEn: 'RELIC ALTAR STAND',
    heightM: 1.15, footprintM: 1.3,
    parts: [part('pedestal', 'ANCIENT_STONE', 'kitRock', 820), part('top_slab', 'ANCIENT_STONE', null, 420),
      part('trim', 'GOLD_TRIM', null, 300), part('runes', 'RUNE_GLOW', null, 280),
      part('moss', 'MOSS', 'kitMoss', 200)],
    glow: { color: '#9FE8FF', emissiveIntensity: 0.9, particleRatePerSec: 20, bloomOwner: 'engine' },
    beam: { color: '#7AD8FF', heightM: 2.0, radiusM: 0.3, opacity: 0.36 },
    lid: null,
    collision: { shape: 'cylinder', radiusM: 0.68, interactRadiusM: 1.7 },
    budget: { desktopTris: 2020, mobileTris: 1210, verts: 1600, meshes: 5 } }),
  item({ id: 'coin_pile', kind: 'pile', rarity: 'common',
    nameKo: '금화 더미', nameEn: 'COIN PILE',
    heightM: 0.32, footprintM: 1.2,
    parts: [part('mound', 'GOLD_TRIM', 'kitRock', 520), part('coins', 'GOLD_TRIM', null, 640),
      part('goblet', 'GOLD_TRIM', 'helmetDome', 180), part('gems', 'RUNE_GLOW', 'helmetDome', 160)],
    glow: { color: '#FFD98A', emissiveIntensity: 0.5, particleRatePerSec: 10, bloomOwner: 'engine' },
    beam: { color: '#FFE1A0', heightM: 1.2, radiusM: 0.4, opacity: 0.24 },
    lid: null,
    collision: { shape: 'cylinder', radiusM: 0.62, interactRadiusM: 1.5 },
    budget: { desktopTris: 1500, mobileTris: 900, verts: 1180, meshes: 4 } }),
  item({ id: 'gem_cluster', kind: 'cluster', rarity: 'rare',
    nameKo: '보석 군락', nameEn: 'GEM CLUSTER',
    heightM: 0.7, footprintM: 0.9,
    parts: [part('base_rock', 'ANCIENT_STONE', 'kitRock', 460), part('crystals', 'RUNE_GLOW', null, 720),
      part('moss', 'MOSS', 'kitMoss', 140)],
    glow: { color: '#8AFFD8', emissiveIntensity: 1.6, particleRatePerSec: 28, bloomOwner: 'engine' },
    beam: { color: '#5CFFC4', heightM: 1.8, radiusM: 0.3, opacity: 0.42 },
    lid: null,
    collision: { shape: 'cylinder', radiusM: 0.48, interactRadiusM: 1.4 },
    budget: { desktopTris: 1320, mobileTris: 790, verts: 1040, meshes: 3 } }),
];

// ---- 내부 유틸 (오염 입력에도 예외 없음) ----
function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  let proto;
  try { proto = Object.getPrototypeOf(v); } catch { return false; }
  return proto === Object.prototype || proto === null;
}
function isFiniteNumber(v) { return typeof v === 'number' && Number.isFinite(v); }
function inRange(v, range) { return isFiniteNumber(v) && v >= range[0] && v <= range[1]; }
// 접근자 속성은 읽지 않고 descriptor만 검사한다(getter 호출 금지).
// Proxy 등 descriptor 조회 자체가 던지는 입력도 안전하지 않은 것으로 본다.
function inspectDataSafety(obj, depth) {
  // 반환: 'ok' | 'polluted' | 'accessor' | 'unsafe'
  if (!isPlainObject(obj) && !Array.isArray(obj)) return 'ok';
  if (depth > 8) return 'unsafe';
  let descriptors;
  try { descriptors = Object.getOwnPropertyDescriptors(obj); } catch { return 'unsafe'; }
  for (const k of Reflect.ownKeys(descriptors)) {
    if (typeof k === 'string' && POLLUTED_KEYS.has(k)) return 'polluted';
    const d = descriptors[k];
    if (!('value' in d)) return 'accessor';
    const v = d.value;
    if (isPlainObject(v) || Array.isArray(v)) {
      const r = inspectDataSafety(v, depth + 1);
      if (r !== 'ok') return r;
    }
  }
  return 'ok';
}
function hasPollutedKey(obj, depth) {
  return inspectDataSafety(obj, depth) === 'polluted';
}
function deepFreeze(v) {
  if (v !== null && typeof v === 'object') {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}
function clone(v) { return JSON.parse(JSON.stringify(v)); }

const BY_ID = new Map(ITEMS.map((i) => [i.id, i]));

export function listTreasureIds() { return ITEMS.map((i) => i.id); }

export function getTreasure(id) {
  if (typeof id !== 'string' || !BY_ID.has(id)) return null;
  return deepFreeze(clone(BY_ID.get(id)));
}

export function listTreasures(filter) {
  if (filter === undefined) return deepFreeze(clone(ITEMS));
  if (!isPlainObject(filter) || inspectDataSafety(filter, 0) !== 'ok') return null;
  const { kind, rarity } = filter;
  if (kind !== undefined && !KINDS.includes(kind)) return null;
  if (rarity !== undefined && !RARITIES.includes(rarity)) return null;
  return deepFreeze(clone(ITEMS.filter((i) =>
    (kind === undefined || i.kind === kind)
    && (rarity === undefined || i.rarity === rarity))));
}

// 단일 아이템 데이터 검증. 오류 문자열 배열 반환(빈 배열=통과). 예외 없음.
export function validateTreasure(input) {
  const errors = [];
  if (!isPlainObject(input)) return ['not-plain-object'];
  const safety = inspectDataSafety(input, 0);
  if (safety === 'accessor') return ['accessor-property'];
  if (safety === 'unsafe') return ['unsafe-input'];
  if (safety === 'polluted') errors.push('polluted-key');
  if (typeof input.id !== 'string' || !ID_RE.test(input.id)) errors.push('bad-id');
  if (!KINDS.includes(input.kind)) errors.push('bad-kind');
  if (!RARITIES.includes(input.rarity)) errors.push('bad-rarity');
  if (typeof input.nameKo !== 'string' || input.nameKo.length === 0) errors.push('bad-name-ko');
  if (typeof input.nameEn !== 'string' || input.nameEn.length === 0) errors.push('bad-name-en');
  if (!inRange(input.heightM, TREASURE_LIMITS.heightM)) errors.push('bad-height');
  if (!inRange(input.footprintM, TREASURE_LIMITS.footprintM)) errors.push('bad-footprint');
  if (input.originY !== 0) errors.push('bad-origin-y');

  let partsTris = 0;
  if (!Array.isArray(input.parts) || !inRange(input.parts.length, TREASURE_LIMITS.parts)) {
    errors.push('bad-parts');
  } else {
    const slots = new Set();
    for (let idx = 0; idx < input.parts.length; idx += 1) {
      if (!Object.prototype.hasOwnProperty.call(input.parts, idx)) {
        errors.push('sparse-parts'); continue;
      }
      const p = input.parts[idx];
      if (!isPlainObject(p)) { errors.push('part:not-plain-object'); continue; }
      if (typeof p.slot !== 'string' || !ID_RE.test(p.slot)) errors.push('part:bad-slot');
      else if (slots.has(p.slot)) errors.push('part:duplicate-slot');
      else slots.add(p.slot);
      if (!STD_MATERIAL_CODES.includes(p.stdCode)) errors.push('part:bad-std-code');
      if (p.smoothingTag !== null && !SMOOTHING_TAGS.includes(p.smoothingTag)) {
        errors.push('part:bad-smoothing-tag');
      }
      const metal = ANISOTROPIC_METAL_CODES.includes(p.stdCode);
      if (p.anisotropic !== metal) errors.push('part:anisotropic-mismatch');
      if (!inRange(p.tris, TREASURE_LIMITS.tris) || !Number.isInteger(p.tris)) {
        errors.push('part:bad-tris');
      } else partsTris += p.tris;
    }
  }

  if (!isPlainObject(input.glow)) errors.push('bad-glow');
  else {
    if (typeof input.glow.color !== 'string' || !HEX_RE.test(input.glow.color)) errors.push('glow:bad-color');
    if (!inRange(input.glow.emissiveIntensity, TREASURE_LIMITS.emissiveIntensity)) errors.push('glow:bad-intensity');
    if (!inRange(input.glow.particleRatePerSec, TREASURE_LIMITS.particleRatePerSec)) errors.push('glow:bad-particle-rate');
    if (input.glow.bloomOwner !== 'engine') errors.push('glow:bad-bloom-owner');
  }

  if (!isPlainObject(input.beam)) errors.push('bad-beam');
  else {
    if (typeof input.beam.color !== 'string' || !HEX_RE.test(input.beam.color)) errors.push('beam:bad-color');
    if (!inRange(input.beam.heightM, TREASURE_LIMITS.beamHeightM)) errors.push('beam:bad-height');
    if (!isFiniteNumber(input.beam.radiusM) || input.beam.radiusM < 0 || input.beam.radiusM > 2) errors.push('beam:bad-radius');
    if (!isFiniteNumber(input.beam.opacity) || input.beam.opacity < 0 || input.beam.opacity > 1) errors.push('beam:bad-opacity');
  }

  if (input.lid !== null) {
    if (!isPlainObject(input.lid)) errors.push('bad-lid');
    else {
      if (!inRange(input.lid.closedDeg, TREASURE_LIMITS.lidAngleDeg)) errors.push('lid:bad-closed');
      if (!inRange(input.lid.openDeg, TREASURE_LIMITS.lidAngleDeg)) errors.push('lid:bad-open');
      if (isFiniteNumber(input.lid.closedDeg) && isFiniteNumber(input.lid.openDeg)
        && input.lid.openDeg <= input.lid.closedDeg) errors.push('lid:open-not-greater');
      if (input.lid.hinge !== 'rear') errors.push('lid:bad-hinge');
    }
  }
  if ((input.kind === 'chest' || input.kind === 'coffer') && input.lid === null) {
    errors.push('lid:required-for-chest');
  }

  if (!isPlainObject(input.collision)) errors.push('bad-collision');
  else {
    if (!HITBOX_SHAPES.includes(input.collision.shape)) errors.push('collision:bad-shape');
    if (!inRange(input.collision.radiusM, TREASURE_LIMITS.collisionRadiusM)) errors.push('collision:bad-radius');
    if (!inRange(input.collision.interactRadiusM, TREASURE_LIMITS.interactRadiusM)) errors.push('collision:bad-interact');
    if (input.collision.shape === 'none' && input.collision.radiusM !== 0) errors.push('collision:none-must-zero');
    if (input.collision.shape !== 'none' && isFiniteNumber(input.collision.radiusM)
      && input.collision.radiusM <= 0) errors.push('collision:must-positive');
  }

  if (!isPlainObject(input.budget)) errors.push('bad-budget');
  else {
    const b = input.budget;
    if (!inRange(b.desktopTris, TREASURE_LIMITS.tris) || !Number.isInteger(b.desktopTris)) errors.push('budget:bad-desktop');
    if (!inRange(b.mobileTris, TREASURE_LIMITS.tris) || !Number.isInteger(b.mobileTris)) errors.push('budget:bad-mobile');
    if (isFiniteNumber(b.desktopTris) && isFiniteNumber(b.mobileTris)) {
      if (b.mobileTris > b.desktopTris) errors.push('budget:mobile-exceeds-desktop');
      else if (b.desktopTris > 0
        && b.mobileTris / b.desktopTris > TREASURE_LIMITS.mobileTrisRatioMax) {
        errors.push('budget:mobile-ratio');
      }
    }
    if (partsTris > 0 && isFiniteNumber(b.desktopTris) && partsTris !== b.desktopTris) {
      errors.push('budget:parts-sum-mismatch');
    }
    if (!inRange(b.verts, TREASURE_LIMITS.verts) || !Number.isInteger(b.verts)) errors.push('budget:bad-verts');
    if (!inRange(b.meshes, TREASURE_LIMITS.meshes) || !Number.isInteger(b.meshes)) errors.push('budget:bad-meshes');
    if (Array.isArray(input.parts) && Number.isInteger(b.meshes)
      && b.meshes !== input.parts.length) errors.push('budget:meshes-mismatch');
  }

  if (!isPlainObject(input.dispose)) errors.push('bad-dispose');
  else {
    if (input.dispose.ownership !== 'instance') errors.push('dispose:bad-ownership');
    if (input.dispose.releaseInstanceOwnedOnce !== true) errors.push('dispose:must-release-once');
    if (input.dispose.preserveSharedPbrCache !== true) errors.push('dispose:must-preserve-cache');
  }
  return errors;
}

export function validateRegistry() {
  const errors = [];
  const ids = new Set();
  for (const it of ITEMS) {
    if (ids.has(it.id)) errors.push(`duplicate-id:${it.id}`);
    ids.add(it.id);
    for (const e of validateTreasure(it)) errors.push(`${it.id}:${e}`);
  }
  for (const r of RARITIES) {
    if (!ITEMS.some((i) => i.kind === 'chest' && i.rarity === r)) {
      errors.push(`missing-chest-rarity:${r}`);
    }
  }
  return errors;
}

// 상태별 외형 표: 뚜껑 각도/빛기둥/발광 배율. 보상과 무관한 연출 데이터.
export function chestStateSpec(id, state) {
  const it = typeof id === 'string' ? BY_ID.get(id) : undefined;
  if (!it || !CHEST_STATES.includes(state)) return null;
  const open = it.lid ? it.lid.openDeg : 0;
  const closed = it.lid ? it.lid.closedDeg : 0;
  const table = {
    closed: { lidDeg: closed, beamScale: 1, glowScale: 1, interactable: true },
    opening: { lidDeg: (closed + open) / 2, beamScale: 1.25, glowScale: 1.6, interactable: false },
    open: { lidDeg: open, beamScale: 0.6, glowScale: 1.2, interactable: false },
    looted: { lidDeg: open, beamScale: 0, glowScale: 0.15, interactable: false },
  };
  return deepFreeze({ id: it.id, state, ...table[state] });
}

// 결정론 빛기둥 맥동 샘플. t(초) 비유한/음수면 null.
export function sampleBeam(id, t) {
  const it = typeof id === 'string' ? BY_ID.get(id) : undefined;
  if (!it || !isFiniteNumber(t) || t < 0) return null;
  const phase = (t * 0.9) % (Math.PI * 2);
  const pulse = 0.85 + 0.15 * Math.sin(phase);
  const result = {
    id: it.id,
    heightM: it.beam.heightM * pulse,
    opacity: Math.min(1, it.beam.opacity * pulse),
    particleRatePerSec: it.glow.particleRatePerSec * pulse,
  };
  if (!Object.values(result).every((v) => typeof v !== 'number' || Number.isFinite(v))) return null;
  return deepFreeze(result);
}

// 등급별 빛기둥 색/높이 조회. 알 수 없는 등급은 null.
export function beamForRarity(rarity) {
  if (!RARITIES.includes(rarity)) return null;
  const chest = ITEMS.find((i) => i.kind === 'chest' && i.rarity === rarity);
  if (!chest) return null;
  return deepFreeze({ rarity, ...clone(chest.beam) });
}

export function summarizeBudget() {
  let desktopTris = 0; let mobileTris = 0;
  for (const it of ITEMS) {
    desktopTris += it.budget.desktopTris;
    mobileTris += it.budget.mobileTris;
  }
  return deepFreeze({ count: ITEMS.length, desktopTris, mobileTris,
    mobileRatio: desktopTris > 0 ? mobileTris / desktopTris : 0 });
}

// 엔진 전달용 스펙 빌드. 오염 옵션이면 null.
export function buildTreasureSpec(id, options) {
  const it = getTreasure(id);
  if (!it) return null;
  if (options === undefined) {
    return deepFreeze({ item: it, tier: 'desktop', tris: it.budget.desktopTris });
  }
  if (!isPlainObject(options) || inspectDataSafety(options, 0) !== 'ok') return null;
  const tier = options.tier === undefined ? 'desktop' : options.tier;
  if (tier !== 'desktop' && tier !== 'mobile') return null;
  return deepFreeze({ item: it, tier,
    tris: tier === 'mobile' ? it.budget.mobileTris : it.budget.desktopTris });
}
