// equipment_3d_v43_catalog.js — KK3 전설·희귀 장비 3D 소켓 외형 카탈로그 v4.3 (MUSE).
//
// 다크초코 3D 엔진 v4.3 규격(공용 5소켓, STD 금속 이방성 반사 코드
// STEEL_BLADE/DARK_IRON/GOLD_TRIM, 속성 발광 RUNE_GLOW)에 맞춰 무기·방패·
// 투구·견갑 외형을 결정론적 순수 데이터로 정의한다.
//
// - 순수 ES module: DOM 없음, Math.random 없음, 입력 -> 반환만 한다.
// - 기준 소스 medieval-guild/tools/darkchoco-v4/ 는 대조만 했고 수정하지 않았다.
//   재질 코드·소켓·스무딩 태그는 이름 문자열 참조이며 파일 간 import 의존이 없다.
// - 알 수 없는 id/오염 입력은 fail-closed(null 또는 오류 목록)로 처리한다.
// - 반환 객체는 깊은 복사 + 동결(freeze)되어 레지스트리를 오염시킬 수 없다.
// - 모든 숫자는 테스트 가설이다. 이 모듈이 검증하는 것은 데이터 정의뿐이며
//   로드/렌더/장착 판정은 검증되지 않았다(VERIFICATION_LEVELS 참조).
// - 발광은 장비 자체 emissive 파라미터만 정의한다. 블룸 후처리는 엔진
//   VFX.Bloom 담당이며 이 모듈은 블룸을 켜지 않는다.

export const VERIFICATION_LEVELS = Object.freeze([
  Object.freeze({
    id: 'data-definition', nameKo: '데이터 정의',
    verifiedByThisModule: true,
    note: '이 모듈의 QA가 검사하는 범위: 소켓/재질 코드 참조, LOD 예산, 정합성.',
  }),
  Object.freeze({
    id: 'load', nameKo: '로드',
    verifiedByThisModule: false,
    note: '엔진이 이 데이터를 실제로 읽어 지오메트리를 만드는지는 미검증.',
  }),
  Object.freeze({
    id: 'render', nameKo: '렌더',
    verifiedByThisModule: false,
    note: '실제 3D 렌더, 이방성 반사/발광/스무딩의 화면 결과는 미검증.',
  }),
  Object.freeze({
    id: 'equip-judgment', nameKo: '장착 판정',
    verifiedByThisModule: false,
    note: '소켓 부착 위치/방향이 본편 장착·교체·재접속 화면과 일치하는지는 미검증.',
  }),
]);

// v4.3 공용 5소켓 (32_warrior.js 등 캐릭터 빌더 대조).
export const EQUIPMENT_SOCKETS = Object.freeze([
  'HelmetSocket', 'L_PauldronSocket', 'R_PauldronSocket',
  'R_SwordSocket', 'L_ShieldSocket',
]);

export const EQUIPMENT_CATEGORIES = Object.freeze([
  'weapon', 'shield', 'helm', 'pauldron',
]);

export const EQUIPMENT_RARITIES = Object.freeze(['legendary', 'rare']);

// 카테고리 -> 허용 소켓 집합. 견갑은 좌우 쌍을 함께 차지한다(미러).
export const CATEGORY_SOCKETS = Object.freeze({
  weapon: Object.freeze(['R_SwordSocket']),
  shield: Object.freeze(['L_ShieldSocket']),
  helm: Object.freeze(['HelmetSocket']),
  pauldron: Object.freeze(['L_PauldronSocket', 'R_PauldronSocket']),
});

// 이 카탈로그가 쓰는 STD 재질 코드: 금속 이방성 3종 + 속성 발광 1종.
export const STD_MATERIAL_CODES = Object.freeze([
  'STEEL_BLADE', 'DARK_IRON', 'GOLD_TRIM', 'RUNE_GLOW',
]);

// 금속 이방성 반사 프로파일 가설값 (v4.3 공유 수치 대조).
export const ANISOTROPIC_PROFILES = Object.freeze({
  STEEL_BLADE: Object.freeze({ aniso: 1.25, pow: 46, rim: 0.75 }),
  DARK_IRON: Object.freeze({ aniso: 0.78, pow: 36, rim: 0.50 }),
  GOLD_TRIM: Object.freeze({ aniso: 1.00, pow: 42, rim: 0.60 }),
});
export const ANISOTROPIC_METAL_CODES = Object.freeze(
  Object.keys(ANISOTROPIC_PROFILES));

// v4.3 선택적 곡면 스무딩 태그 (20_geom.js SMOOTH 대조). 신규 태그는 만들지 않는다.
export const SMOOTHING_TAGS = Object.freeze([
  'face', 'faceF', 'helmetDome', 'hood', 'pauldron',
  'robe', 'kitRock', 'kitMoss', 'kitPine',
]);

export const EQUIPMENT_LIMITS = Object.freeze({
  minCatalogSize: 16,
  minParts: 2,
  maxParts: 8,
  dimensionM: Object.freeze([0.02, 2.5]),
  attachOffsetM: Object.freeze([-0.5, 0.5]),
  tris: Object.freeze([50, 20000]),
  mobileTrisRatioMax: 0.65,
  mobileVertsRatioMax: 0.65,
  mobileMeshesRatioMax: 0.65,
  glowIntensity: Object.freeze([0, 3]),
  glowPulseHz: Object.freeze([0, 4]),
});

const ID_RE = /^[a-z][a-z0-9_]*$/;
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const POLLUTED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ENTRY_KEYS = new Set([
  'id', 'nameKo', 'nameEn', 'category', 'rarity', 'sockets', 'mirrored',
  'parts', 'glow', 'dimensionsM', 'attachOffsetM', 'lod', 'dispose',
]);
const PART_KEYS = new Set(['slot', 'stdCode', 'smoothingTag', 'anisotropic']);
const LOD_KEYS = new Set(['lod0', 'lod1', 'mobile']);
const BUDGET_KEYS = new Set(['tris', 'verts', 'meshes']);
const GLOW_KEYS = new Set(['color', 'intensity', 'pulseHz', 'bloomOwner']);
const DIM_KEYS = new Set(['w', 'h', 'd']);
const DISPOSE_KEYS = new Set([
  'ownership', 'releaseInstanceOwnedOnce', 'preserveSharedPbrCache',
  'releaseGeometry', 'releaseMaterial', 'releaseTextures',
]);

// dispose: 인스턴스 소유분만 1회 해제, 공유 PBR 캐시 보존(II2 규약 참조).
const DISPOSE = Object.freeze({
  ownership: 'instance',
  releaseInstanceOwnedOnce: true,
  preserveSharedPbrCache: true,
  releaseGeometry: true,
  releaseMaterial: true,
  releaseTextures: true,
});

function part(slot, stdCode, smoothingTag = null) {
  return {
    slot, stdCode, smoothingTag,
    anisotropic: ANISOTROPIC_METAL_CODES.includes(stdCode),
  };
}
function budget(tris, meshes) {
  return { tris, verts: Math.round(tris * 0.55), meshes };
}
function lod(lod0Tris, lod0Meshes, lod1Ratio, mobileRatio) {
  return {
    lod0: budget(lod0Tris, lod0Meshes),
    lod1: budget(Math.round(lod0Tris * lod1Ratio), Math.max(1, lod0Meshes - 1)),
    mobile: budget(Math.round(lod0Tris * mobileRatio), Math.max(1, lod0Meshes - 2)),
  };
}
function glow(color, intensity, pulseHz) {
  return { color, intensity, pulseHz, bloomOwner: 'engine-vfx-bloom' };
}
function item(e) { return { ...e, dispose: { ...DISPOSE } }; }

// 파트 slot 이름은 외형 부위 식별자일 뿐 본편 장비 슬롯이 아니다.
// dimensionsM/attachOffsetM/lod 숫자는 전부 테스트 가설이다.
const CATALOG = [
  // ---- weapon: R_SwordSocket ----
  item({
    id: 'azgorath_flamebrand', nameKo: '아즈고라스 화염검', nameEn: 'AZGORATH FLAMEBRAND',
    category: 'weapon', rarity: 'legendary', sockets: ['R_SwordSocket'], mirrored: false,
    parts: [
      part('blade', 'STEEL_BLADE'), part('fuller_rune', 'RUNE_GLOW'),
      part('guard', 'GOLD_TRIM'), part('grip', 'DARK_IRON'), part('pommel', 'GOLD_TRIM'),
    ],
    glow: glow('#FF6A2A', 1.8, 1.2),
    dimensionsM: { w: 0.14, h: 1.25, d: 0.05 }, attachOffsetM: { w: 0, h: 0.02, d: 0 },
    lod: lod(4200, 5, 0.6, 0.4),
  }),
  item({
    id: 'oathkeeper_longsword', nameKo: '맹세수호자 장검', nameEn: 'OATHKEEPER LONGSWORD',
    category: 'weapon', rarity: 'legendary', sockets: ['R_SwordSocket'], mirrored: false,
    parts: [
      part('blade', 'STEEL_BLADE'), part('guard', 'GOLD_TRIM'),
      part('grip', 'DARK_IRON'), part('pommel_rune', 'RUNE_GLOW'),
    ],
    glow: glow('#FFD98A', 1.1, 0.6),
    dimensionsM: { w: 0.12, h: 1.18, d: 0.045 }, attachOffsetM: { w: 0, h: 0.02, d: 0 },
    lod: lod(3600, 4, 0.6, 0.42),
  }),
  item({
    id: 'abyss_knight_greatblade', nameKo: '심연기사 대검', nameEn: 'ABYSS KNIGHT GREATBLADE',
    category: 'weapon', rarity: 'legendary', sockets: ['R_SwordSocket'], mirrored: false,
    parts: [
      part('blade', 'DARK_IRON'), part('edge', 'STEEL_BLADE'),
      part('guard', 'DARK_IRON'), part('grip', 'DARK_IRON'), part('core_rune', 'RUNE_GLOW'),
    ],
    glow: glow('#7A4DFF', 1.5, 0.9),
    dimensionsM: { w: 0.2, h: 1.55, d: 0.06 }, attachOffsetM: { w: 0, h: 0.03, d: 0 },
    lod: lod(5200, 5, 0.62, 0.45),
  }),
  item({
    id: 'frostbite_rapier', nameKo: '서리물림 레이피어', nameEn: 'FROSTBITE RAPIER',
    category: 'weapon', rarity: 'rare', sockets: ['R_SwordSocket'], mirrored: false,
    parts: [
      part('blade', 'STEEL_BLADE'), part('basket_guard', 'STEEL_BLADE', 'pauldron'),
      part('grip', 'DARK_IRON'),
    ],
    glow: null,
    dimensionsM: { w: 0.1, h: 1.05, d: 0.04 }, attachOffsetM: { w: 0, h: 0.01, d: 0 },
    lod: lod(2800, 3, 0.6, 0.4),
  }),
  item({
    id: 'gilded_war_axe', nameKo: '금장 전투도끼', nameEn: 'GILDED WAR AXE',
    category: 'weapon', rarity: 'rare', sockets: ['R_SwordSocket'], mirrored: false,
    parts: [
      part('head', 'STEEL_BLADE'), part('trim', 'GOLD_TRIM'),
      part('haft', 'DARK_IRON'), part('spike', 'STEEL_BLADE'),
    ],
    glow: null,
    dimensionsM: { w: 0.32, h: 0.85, d: 0.05 }, attachOffsetM: { w: 0, h: 0.02, d: 0 },
    lod: lod(3100, 4, 0.6, 0.42),
  }),
  item({
    id: 'rune_carved_mace', nameKo: '룬새김 철퇴', nameEn: 'RUNE-CARVED MACE',
    category: 'weapon', rarity: 'rare', sockets: ['R_SwordSocket'], mirrored: false,
    parts: [
      part('head', 'DARK_IRON', 'helmetDome'), part('rune_band', 'RUNE_GLOW'),
      part('haft', 'DARK_IRON'), part('pommel', 'GOLD_TRIM'),
    ],
    glow: glow('#3FD9C0', 0.9, 0.5),
    dimensionsM: { w: 0.16, h: 0.72, d: 0.16 }, attachOffsetM: { w: 0, h: 0.01, d: 0 },
    lod: lod(2600, 4, 0.6, 0.4),
  }),
  // ---- shield: L_ShieldSocket ----
  item({
    id: 'dawnwall_tower_shield', nameKo: '새벽벽 타워방패', nameEn: 'DAWNWALL TOWER SHIELD',
    category: 'shield', rarity: 'legendary', sockets: ['L_ShieldSocket'], mirrored: false,
    parts: [
      part('face', 'STEEL_BLADE', 'pauldron'), part('rim', 'GOLD_TRIM'),
      part('boss', 'GOLD_TRIM', 'helmetDome'), part('sun_rune', 'RUNE_GLOW'),
      part('grip', 'DARK_IRON'),
    ],
    glow: glow('#FFE9A8', 1.2, 0.4),
    dimensionsM: { w: 0.62, h: 1.15, d: 0.09 }, attachOffsetM: { w: -0.04, h: 0, d: 0.03 },
    lod: lod(4600, 5, 0.6, 0.42),
  }),
  item({
    id: 'abyss_mirror_shield', nameKo: '심연거울 방패', nameEn: 'ABYSS MIRROR SHIELD',
    category: 'shield', rarity: 'legendary', sockets: ['L_ShieldSocket'], mirrored: false,
    parts: [
      part('face', 'DARK_IRON', 'pauldron'), part('mirror_edge', 'STEEL_BLADE'),
      part('eye_rune', 'RUNE_GLOW'), part('grip', 'DARK_IRON'),
    ],
    glow: glow('#8A5CFF', 1.4, 0.8),
    dimensionsM: { w: 0.55, h: 0.85, d: 0.08 }, attachOffsetM: { w: -0.04, h: 0, d: 0.03 },
    lod: lod(3900, 4, 0.6, 0.4),
  }),
  item({
    id: 'knight_heater_shield', nameKo: '기사 히터방패', nameEn: 'KNIGHT HEATER SHIELD',
    category: 'shield', rarity: 'rare', sockets: ['L_ShieldSocket'], mirrored: false,
    parts: [
      part('face', 'STEEL_BLADE', 'pauldron'), part('rim', 'DARK_IRON'),
      part('boss', 'STEEL_BLADE', 'helmetDome'), part('grip', 'DARK_IRON'),
    ],
    glow: null,
    dimensionsM: { w: 0.52, h: 0.78, d: 0.07 }, attachOffsetM: { w: -0.03, h: 0, d: 0.02 },
    lod: lod(3000, 4, 0.6, 0.42),
  }),
  item({
    id: 'gilded_round_shield', nameKo: '금장 원형방패', nameEn: 'GILDED ROUND SHIELD',
    category: 'shield', rarity: 'rare', sockets: ['L_ShieldSocket'], mirrored: false,
    parts: [
      part('face', 'STEEL_BLADE', 'helmetDome'), part('rim', 'GOLD_TRIM', 'pauldron'),
      part('boss', 'GOLD_TRIM', 'helmetDome'), part('grip', 'DARK_IRON'),
    ],
    glow: null,
    dimensionsM: { w: 0.58, h: 0.58, d: 0.07 }, attachOffsetM: { w: -0.03, h: 0, d: 0.02 },
    lod: lod(2700, 4, 0.6, 0.4),
  }),
  // ---- helm: HelmetSocket ----
  item({
    id: 'crown_of_the_abyss', nameKo: '심연의 왕관투구', nameEn: 'CROWN OF THE ABYSS',
    category: 'helm', rarity: 'legendary', sockets: ['HelmetSocket'], mirrored: false,
    parts: [
      part('dome', 'DARK_IRON', 'helmetDome'), part('crown_spikes', 'DARK_IRON'),
      part('gem_rune', 'RUNE_GLOW'), part('trim', 'GOLD_TRIM'),
    ],
    glow: glow('#B04DFF', 1.6, 1.0),
    dimensionsM: { w: 0.3, h: 0.42, d: 0.32 }, attachOffsetM: { w: 0, h: 0.05, d: 0 },
    lod: lod(3800, 4, 0.6, 0.42),
  }),
  item({
    id: 'dawnlord_great_helm', nameKo: '새벽군주 그레이트헬름', nameEn: 'DAWNLORD GREAT HELM',
    category: 'helm', rarity: 'legendary', sockets: ['HelmetSocket'], mirrored: false,
    parts: [
      part('dome', 'STEEL_BLADE', 'helmetDome'), part('visor', 'DARK_IRON'),
      part('crest', 'GOLD_TRIM'), part('brow_rune', 'RUNE_GLOW'),
    ],
    glow: glow('#FFD98A', 1.0, 0.5),
    dimensionsM: { w: 0.28, h: 0.36, d: 0.3 }, attachOffsetM: { w: 0, h: 0.04, d: 0 },
    lod: lod(3400, 4, 0.6, 0.4),
  }),
  item({
    id: 'horned_war_helm', nameKo: '뿔 전투투구', nameEn: 'HORNED WAR HELM',
    category: 'helm', rarity: 'rare', sockets: ['HelmetSocket'], mirrored: false,
    parts: [
      part('dome', 'STEEL_BLADE', 'helmetDome'), part('horns', 'DARK_IRON', 'pauldron'),
      part('nasal', 'STEEL_BLADE'), part('rim', 'DARK_IRON'),
    ],
    glow: null,
    dimensionsM: { w: 0.44, h: 0.34, d: 0.3 }, attachOffsetM: { w: 0, h: 0.04, d: 0 },
    lod: lod(2900, 4, 0.6, 0.42),
  }),
  item({
    id: 'hooded_shadow_cowl', nameKo: '그림자 후드투구', nameEn: 'HOODED SHADOW COWL',
    category: 'helm', rarity: 'rare', sockets: ['HelmetSocket'], mirrored: false,
    parts: [
      part('hood', 'DARK_IRON', 'hood'), part('mask', 'DARK_IRON', 'face'),
      part('eye_rune', 'RUNE_GLOW'),
    ],
    glow: glow('#4DE3FF', 0.8, 0.7),
    dimensionsM: { w: 0.27, h: 0.34, d: 0.29 }, attachOffsetM: { w: 0, h: 0.03, d: 0 },
    lod: lod(2400, 3, 0.6, 0.4),
  }),
  // ---- pauldron: L_/R_PauldronSocket (좌우 미러 쌍) ----
  item({
    id: 'azgorath_flame_pauldrons', nameKo: '아즈고라스 화염견갑', nameEn: 'AZGORATH FLAME PAULDRONS',
    category: 'pauldron', rarity: 'legendary',
    sockets: ['L_PauldronSocket', 'R_PauldronSocket'], mirrored: true,
    parts: [
      part('shell', 'DARK_IRON', 'pauldron'), part('flame_spikes', 'DARK_IRON'),
      part('trim', 'GOLD_TRIM', 'pauldron'), part('core_rune', 'RUNE_GLOW'),
    ],
    glow: glow('#FF6A2A', 1.7, 1.1),
    dimensionsM: { w: 0.34, h: 0.3, d: 0.34 }, attachOffsetM: { w: 0.02, h: 0.02, d: 0 },
    lod: lod(4400, 4, 0.6, 0.42),
  }),
  item({
    id: 'dawnlord_sun_pauldrons', nameKo: '새벽군주 태양견갑', nameEn: 'DAWNLORD SUN PAULDRONS',
    category: 'pauldron', rarity: 'legendary',
    sockets: ['L_PauldronSocket', 'R_PauldronSocket'], mirrored: true,
    parts: [
      part('shell', 'STEEL_BLADE', 'pauldron'), part('sun_disc', 'GOLD_TRIM', 'helmetDome'),
      part('trim', 'GOLD_TRIM', 'pauldron'), part('ray_rune', 'RUNE_GLOW'),
    ],
    glow: glow('#FFE9A8', 1.2, 0.5),
    dimensionsM: { w: 0.32, h: 0.3, d: 0.32 }, attachOffsetM: { w: 0.02, h: 0.02, d: 0 },
    lod: lod(4000, 4, 0.6, 0.4),
  }),
  item({
    id: 'knight_plate_pauldrons', nameKo: '기사 판금견갑', nameEn: 'KNIGHT PLATE PAULDRONS',
    category: 'pauldron', rarity: 'rare',
    sockets: ['L_PauldronSocket', 'R_PauldronSocket'], mirrored: true,
    parts: [
      part('shell', 'STEEL_BLADE', 'pauldron'), part('lames', 'STEEL_BLADE', 'pauldron'),
      part('rim', 'DARK_IRON', 'pauldron'),
    ],
    glow: null,
    dimensionsM: { w: 0.3, h: 0.26, d: 0.3 }, attachOffsetM: { w: 0.01, h: 0.01, d: 0 },
    lod: lod(3000, 3, 0.6, 0.42),
  }),
  item({
    id: 'spiked_dark_pauldrons', nameKo: '가시 암흑견갑', nameEn: 'SPIKED DARK PAULDRONS',
    category: 'pauldron', rarity: 'rare',
    sockets: ['L_PauldronSocket', 'R_PauldronSocket'], mirrored: true,
    parts: [
      part('shell', 'DARK_IRON', 'pauldron'), part('spikes', 'STEEL_BLADE'),
      part('trim', 'DARK_IRON', 'pauldron'),
    ],
    glow: null,
    dimensionsM: { w: 0.33, h: 0.32, d: 0.33 }, attachOffsetM: { w: 0.02, h: 0.02, d: 0 },
    lod: lod(3200, 3, 0.6, 0.4),
  }),
];

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
function hasPollutedKey(obj) {
  return Object.keys(obj).some((k) => POLLUTED_KEYS.has(k));
}
function isFiniteNumber(v) { return typeof v === 'number' && Number.isFinite(v); }
function inRange(v, [lo, hi]) { return isFiniteNumber(v) && v >= lo && v <= hi; }
function deepFreeze(v) {
  if (v !== null && typeof v === 'object') {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}
function cloneFrozen(v) {
  return deepFreeze(JSON.parse(JSON.stringify(v)));
}

// 단일 장비 항목 검증. 오류 문자열 배열 반환(빈 배열 = 통과). 오염 입력 fail-closed.
export function validateEquipment(entry) {
  const errors = [];
  if (!isPlainObject(entry)) return ['entry-not-plain-object'];
  if (hasPollutedKey(entry)) errors.push('polluted-key');
  for (const k of Object.keys(entry)) {
    if (!ENTRY_KEYS.has(k)) errors.push(`unknown-key:${k}`);
  }
  for (const k of ENTRY_KEYS) {
    if (!(k in entry)) errors.push(`missing-key:${k}`);
  }
  if (errors.length > 0) return errors;

  if (typeof entry.id !== 'string' || !ID_RE.test(entry.id)) errors.push('bad-id');
  if (typeof entry.nameKo !== 'string' || entry.nameKo.length === 0) errors.push('bad-nameKo');
  if (typeof entry.nameEn !== 'string' || entry.nameEn.length === 0) errors.push('bad-nameEn');
  if (!EQUIPMENT_CATEGORIES.includes(entry.category)) errors.push('bad-category');
  if (!EQUIPMENT_RARITIES.includes(entry.rarity)) errors.push('bad-rarity');
  if (typeof entry.mirrored !== 'boolean') errors.push('bad-mirrored');

  // 소켓: 카테고리 허용 집합과 정확히 일치해야 한다.
  if (!Array.isArray(entry.sockets) || entry.sockets.length === 0) {
    errors.push('bad-sockets');
  } else {
    if (new Set(entry.sockets).size !== entry.sockets.length) errors.push('duplicate-socket');
    for (const s of entry.sockets) {
      if (!EQUIPMENT_SOCKETS.includes(s)) errors.push(`unknown-socket:${String(s)}`);
    }
    // 허용된 분류일 때만 소켓 매핑을 조회한다. 'constructor' 같은
    // 프로토타입 키가 매핑 객체를 통해 새어 들어오면 안 된다.
    const allowed = EQUIPMENT_CATEGORIES.includes(entry.category)
      ? CATEGORY_SOCKETS[entry.category] : null;
    if (allowed) {
      const same = entry.sockets.length === allowed.length
        && allowed.every((s) => entry.sockets.includes(s));
      if (!same) errors.push('socket-category-mismatch');
      if (entry.mirrored !== (entry.category === 'pauldron')) {
        errors.push('mirrored-category-mismatch');
      }
    }
  }

  // 파트: 재질 코드/이방성/스무딩 태그 정합성.
  let hasRuneGlow = false;
  if (!Array.isArray(entry.parts)
      || entry.parts.length < EQUIPMENT_LIMITS.minParts
      || entry.parts.length > EQUIPMENT_LIMITS.maxParts) {
    errors.push('bad-parts');
  } else {
    const slots = new Set();
    for (const p of entry.parts) {
      if (!isPlainObject(p) || hasPollutedKey(p)) { errors.push('bad-part'); continue; }
      for (const k of Object.keys(p)) {
        if (!PART_KEYS.has(k)) errors.push(`unknown-part-key:${k}`);
      }
      if (typeof p.slot !== 'string' || !ID_RE.test(p.slot)) errors.push('bad-part-slot');
      else if (slots.has(p.slot)) errors.push(`duplicate-part-slot:${p.slot}`);
      else slots.add(p.slot);
      if (!STD_MATERIAL_CODES.includes(p.stdCode)) {
        errors.push(`unknown-std-code:${String(p.stdCode)}`);
      } else {
        if (p.stdCode === 'RUNE_GLOW') hasRuneGlow = true;
        const metal = ANISOTROPIC_METAL_CODES.includes(p.stdCode);
        if (p.anisotropic !== metal) errors.push(`anisotropic-mismatch:${p.slot}`);
      }
      if (p.smoothingTag !== null && !SMOOTHING_TAGS.includes(p.smoothingTag)) {
        errors.push(`unknown-smoothing-tag:${String(p.smoothingTag)}`);
      }
    }
  }

  // 발광: RUNE_GLOW 파트가 있을 때만 glow 파라미터가 있어야 한다.
  if (hasRuneGlow && entry.glow === null) errors.push('rune-glow-part-without-glow');
  if (!hasRuneGlow && entry.glow !== null) errors.push('glow-without-rune-glow-part');
  if (entry.glow !== null) {
    if (!isPlainObject(entry.glow) || hasPollutedKey(entry.glow)) {
      errors.push('bad-glow');
    } else {
      for (const k of Object.keys(entry.glow)) {
        if (!GLOW_KEYS.has(k)) errors.push(`unknown-glow-key:${k}`);
      }
      if (typeof entry.glow.color !== 'string' || !HEX_RE.test(entry.glow.color)) {
        errors.push('bad-glow-color');
      }
      if (!inRange(entry.glow.intensity, EQUIPMENT_LIMITS.glowIntensity)
          || entry.glow.intensity <= 0) errors.push('bad-glow-intensity');
      if (!inRange(entry.glow.pulseHz, EQUIPMENT_LIMITS.glowPulseHz)) {
        errors.push('bad-glow-pulseHz');
      }
      if (entry.glow.bloomOwner !== 'engine-vfx-bloom') errors.push('bad-bloom-owner');
    }
  }

  for (const [field, range] of [
    ['dimensionsM', EQUIPMENT_LIMITS.dimensionM],
    ['attachOffsetM', EQUIPMENT_LIMITS.attachOffsetM],
  ]) {
    const v = entry[field];
    if (!isPlainObject(v) || hasPollutedKey(v)) { errors.push(`bad-${field}`); continue; }
    for (const k of Object.keys(v)) {
      if (!DIM_KEYS.has(k)) errors.push(`unknown-${field}-key:${k}`);
    }
    for (const k of DIM_KEYS) {
      if (!inRange(v[k], range)) errors.push(`bad-${field}.${k}`);
    }
  }

  // LOD 예산: lod0 > lod1 > mobile 단조 감소, 모바일 비율 상한.
  if (!isPlainObject(entry.lod) || hasPollutedKey(entry.lod)) {
    errors.push('bad-lod');
  } else {
    for (const k of Object.keys(entry.lod)) {
      if (!LOD_KEYS.has(k)) errors.push(`unknown-lod-key:${k}`);
    }
    let prevTris = Infinity;
    let prevVerts = Infinity;
    let prevMeshes = Infinity;
    for (const level of ['lod0', 'lod1', 'mobile']) {
      const b = entry.lod[level];
      if (!isPlainObject(b) || hasPollutedKey(b)) { errors.push(`bad-lod.${level}`); continue; }
      for (const k of Object.keys(b)) {
        if (!BUDGET_KEYS.has(k)) errors.push(`unknown-budget-key:${k}`);
      }
      if (!Number.isInteger(b.tris) || !inRange(b.tris, EQUIPMENT_LIMITS.tris)) {
        errors.push(`bad-lod.${level}.tris`);
      } else {
        if (b.tris >= prevTris) errors.push(`lod-not-decreasing:${level}`);
        prevTris = b.tris;
      }
      if (!Number.isInteger(b.verts) || b.verts <= 0 || b.verts > b.tris * 2) {
        errors.push(`bad-lod.${level}.verts`);
      } else {
        if (b.verts > prevVerts) errors.push(`lod-verts-not-decreasing:${level}`);
        prevVerts = b.verts;
      }
      if (!Number.isInteger(b.meshes) || b.meshes <= 0 || b.meshes > 16) {
        errors.push(`bad-lod.${level}.meshes`);
      } else {
        if (b.meshes > prevMeshes) errors.push(`lod-meshes-not-decreasing:${level}`);
        prevMeshes = b.meshes;
      }
    }
    const lod0 = entry.lod.lod0;
    const mobile = entry.lod.mobile;
    if (isPlainObject(lod0) && isPlainObject(mobile)) {
      for (const [field, cap] of [
        ['tris', EQUIPMENT_LIMITS.mobileTrisRatioMax],
        ['verts', EQUIPMENT_LIMITS.mobileVertsRatioMax],
        ['meshes', EQUIPMENT_LIMITS.mobileMeshesRatioMax],
      ]) {
        if (isFiniteNumber(lod0[field]) && isFiniteNumber(mobile[field])
            && lod0[field] > 0 && mobile[field] / lod0[field] > cap) {
          errors.push(`mobile-${field}-ratio-too-high`);
        }
      }
    }
  }

  if (!isPlainObject(entry.dispose) || hasPollutedKey(entry.dispose)) {
    errors.push('bad-dispose');
  } else {
    for (const k of Object.keys(entry.dispose)) {
      if (!DISPOSE_KEYS.has(k)) errors.push(`unknown-dispose-key:${k}`);
    }
    if (entry.dispose.ownership !== 'instance') errors.push('bad-dispose-ownership');
    if (entry.dispose.releaseInstanceOwnedOnce !== true) errors.push('bad-dispose-release-once');
    if (entry.dispose.preserveSharedPbrCache !== true) errors.push('bad-dispose-preserve-cache');
    for (const k of ['releaseGeometry', 'releaseMaterial', 'releaseTextures']) {
      if (entry.dispose[k] !== true) errors.push(`bad-dispose-${k}`);
    }
  }
  return errors;
}

// 카탈로그 전체 검증: 개별 항목 + 중복 id + 최소 수량 + 소켓/카테고리 커버리지.
export function validateCatalog(catalog = CATALOG) {
  const errors = [];
  if (!Array.isArray(catalog)) return ['catalog-not-array'];
  if (catalog.length < EQUIPMENT_LIMITS.minCatalogSize) errors.push('catalog-too-small');
  const ids = new Set();
  const socketsSeen = new Set();
  const categoriesSeen = new Set();
  for (const entry of catalog) {
    for (const e of validateEquipment(entry)) {
      errors.push(`${isPlainObject(entry) && typeof entry.id === 'string' ? entry.id : '?'}:${e}`);
    }
    if (isPlainObject(entry)) {
      if (typeof entry.id === 'string') {
        if (ids.has(entry.id)) errors.push(`duplicate-id:${entry.id}`);
        ids.add(entry.id);
      }
      if (Array.isArray(entry.sockets)) {
        for (const s of entry.sockets) socketsSeen.add(s);
      }
      if (typeof entry.category === 'string') categoriesSeen.add(entry.category);
    }
  }
  for (const s of EQUIPMENT_SOCKETS) {
    if (!socketsSeen.has(s)) errors.push(`socket-not-covered:${s}`);
  }
  for (const c of EQUIPMENT_CATEGORIES) {
    if (!categoriesSeen.has(c)) errors.push(`category-not-covered:${c}`);
  }
  return errors;
}

const BY_ID = new Map(CATALOG.map((e) => [e.id, e]));

// id 조회. 알 수 없는/오염 id는 null(fail-closed).
export function getEquipment(id) {
  if (typeof id !== 'string' || !ID_RE.test(id)) return null;
  const entry = BY_ID.get(id);
  return entry ? cloneFrozen(entry) : null;
}

const FILTER_KEYS = new Set(['category', 'rarity', 'socket', 'maxMobileTris']);

// 필터 목록 조회. 오염 필터는 null(fail-closed), 빈 결과는 빈 배열.
export function listEquipment(filter = {}) {
  if (!isPlainObject(filter) || hasPollutedKey(filter)) return null;
  for (const k of Object.keys(filter)) {
    if (!FILTER_KEYS.has(k)) return null;
  }
  if ('category' in filter && !EQUIPMENT_CATEGORIES.includes(filter.category)) return null;
  if ('rarity' in filter && !EQUIPMENT_RARITIES.includes(filter.rarity)) return null;
  if ('socket' in filter && !EQUIPMENT_SOCKETS.includes(filter.socket)) return null;
  if ('maxMobileTris' in filter
      && (!Number.isInteger(filter.maxMobileTris) || filter.maxMobileTris < 0)) return null;
  const out = CATALOG.filter((e) => {
    if ('category' in filter && e.category !== filter.category) return false;
    if ('rarity' in filter && e.rarity !== filter.rarity) return false;
    if ('socket' in filter && !e.sockets.includes(filter.socket)) return false;
    if ('maxMobileTris' in filter && e.lod.mobile.tris > filter.maxMobileTris) return false;
    return true;
  });
  return cloneFrozen(out);
}

// 예산 요약(가설 수치 집계). 카테고리/소켓별 개수와 LOD 삼각형 합계.
export function summarizeBudgets() {
  const byCategory = {};
  const bySocket = {};
  let lod0Tris = 0;
  let mobileTris = 0;
  for (const e of CATALOG) {
    byCategory[e.category] = (byCategory[e.category] || 0) + 1;
    for (const s of e.sockets) bySocket[s] = (bySocket[s] || 0) + 1;
    lod0Tris += e.lod.lod0.tris;
    mobileTris += e.lod.mobile.tris;
  }
  return cloneFrozen({
    total: CATALOG.length,
    byCategory, bySocket, lod0Tris, mobileTris,
    numbersAreTestHypotheses: true,
  });
}

export const EQUIPMENT_CATALOG = cloneFrozen(CATALOG);
