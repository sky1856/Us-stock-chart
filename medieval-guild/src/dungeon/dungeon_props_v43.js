// dungeon_props_v43.js — JJ3 던전 환경 프롭 키트 v4.3 순수 데이터 모듈 (MUSE).
//
// rules.js FLOORS 테마 3종(crypt 고딕 지하묘지 / corridor 피의 회랑 /
// abyss 불타는 심연 제단)별 환경 프롭을 다크초코 3D 엔진 v4.3 규격
// (STD 재질 코드 8종, 선택적 곡면 스무딩 태그, 금속 이방성 반사)에 맞춰
// 결정론적 순수 데이터로 정의한다.
//
// - 순수 ES module: DOM 없음, Math.random 없음, 입력 -> 반환만 한다.
// - 기준 소스 medieval-guild/tools/darkchoco-v4/ 는 대조만 했고 수정하지 않았다.
//   재질 코드·스무딩 태그는 이름 문자열 참조이며 파일 간 import 의존이 없다.
// - 알 수 없는 id/오염 입력은 fail-closed(null 또는 오류 목록)로 처리한다.
// - 반환 객체는 깊은 복사 + 동결(freeze)되어 레지스트리를 오염시킬 수 없다.
// - 모든 숫자는 테스트 가설이다. 이 모듈이 검증하는 것은 데이터 정의뿐이며
//   로드/렌더/충돌 판정은 검증되지 않았다(VERIFICATION_LEVELS 참조).
// - 프롭 자체 발광(emissive/파티클 힌트)만 정의한다. 블룸 후처리는
//   엔진 VFX.Bloom 담당이며 이 모듈은 블룸을 켜지 않는다.

// 데이터 정의 통과와 로드/렌더/판정 검증을 구분한다.
export const VERIFICATION_LEVELS = Object.freeze([
  Object.freeze({
    id: 'data-definition', nameKo: '데이터 정의',
    verifiedByThisModule: true,
    note: '이 모듈의 QA가 검사하는 범위: 코드/태그 참조, 예산, 충돌 제안값의 정합성.',
  }),
  Object.freeze({
    id: 'load', nameKo: '로드',
    verifiedByThisModule: false,
    note: '엔진이 이 데이터를 실제로 읽어 지오메트리를 만드는지는 미검증.',
  }),
  Object.freeze({
    id: 'render', nameKo: '렌더',
    verifiedByThisModule: false,
    note: '실제 3D 렌더, 스무딩/이방성 반사/발광의 화면 결과는 미검증.',
  }),
  Object.freeze({
    id: 'judgment', nameKo: '판정',
    verifiedByThisModule: false,
    note: '충돌 반경/히트박스가 본편 이동·타격 판정과 일치하는지는 미검증.',
  }),
]);

// v4.3 STD 재질 코드 8종 (10_textures.js STD.CODE_ORDER 대조).
export const STD_MATERIAL_CODES = Object.freeze([
  'STEEL_BLADE', 'DARK_IRON', 'GOLD_TRIM', 'WET_COBBLE',
  'ANCIENT_STONE', 'PINE_WOOD', 'RUNE_GLOW', 'MOSS',
]);

// 금속 이방성 반사 대상 코드와 프로파일 가설값 (v4.3 공유 수치 대조).
// 이 코드가 붙은 파트는 anisotropic=true 로 명시해야 한다.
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

export const PROP_LIMITS = Object.freeze({
  minPropsPerTheme: 4,
  heightM: Object.freeze([0.1, 6]),
  footprintM: Object.freeze([0.1, 6]),
  collisionRadiusM: Object.freeze([0, 3]),
  tris: Object.freeze([50, 30000]),
  mobileTrisRatioMax: 0.65,
  emissiveIntensity: Object.freeze([0, 3]),
  particleRatePerSec: Object.freeze([0, 240]),
  mountHeightM: Object.freeze([0, 5]),
});

const ID_RE = /^[a-z][a-z0-9_]*$/;
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const POLLUTED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ANCHORS = Object.freeze(['floor', 'wall', 'ceiling']);
const HITBOX_SHAPES = Object.freeze(['cylinder', 'box', 'none']);

// rules.js FLOORS 대조: floor/id/name/en/sub 를 그대로 맞춘다.
const THEMES = [
  {
    id: 'crypt', floor: 1, nameKo: '고딕 지하묘지', nameEn: 'GOTHIC CRYPT',
    sub: '잊힌 성자의 묘역', isBoss: false,
  },
  {
    id: 'corridor', floor: 2, nameKo: '피의 회랑', nameEn: 'HALL OF BLOOD',
    sub: '붉은 성찬의 복도', isBoss: false,
  },
  {
    id: 'abyss', floor: 3, nameKo: '불타는 심연 제단',
    nameEn: 'ALTAR OF THE BURNING ABYSS',
    sub: '아즈고라스의 옥좌', isBoss: true,
  },
];

// 파트: slot/stdCode/smoothingTag(null=하드 엣지 유지)/anisotropic.
// 금속 코드(STEEL_BLADE/DARK_IRON/GOLD_TRIM) 파트는 anisotropic=true 필수,
// 비금속 코드는 false 필수다(검증기가 강제).
// glow: 프롭 자체 발광 파라미터. bloomOwner는 항상 엔진 VFX.Bloom.
// collision: 제안값일 뿐 본편 판정과 미연동. originY는 항상 0(발밑 원점).
// budget: tris/verts/meshes + 모바일 LOD 예산(가설).
// dispose: 인스턴스 소유분만 1회 해제, 공유 PBR 캐시 보존(II2 규약 참조).
const DISPOSE = Object.freeze({
  ownership: 'instance',
  releaseInstanceOwnedOnce: true,
  preserveSharedPbrCache: true,
  releaseGeometry: true,
  releaseMaterial: true,
  releaseTextures: true,
});

function prop(p) { return { ...p, originY: 0, dispose: { ...DISPOSE } }; }

const PROPS = [
  // ---- crypt: 고딕 지하묘지 ----
  prop({
    id: 'crypt_sarcophagus', theme: 'crypt',
    nameKo: '석관', nameEn: 'Stone Sarcophagus',
    description: '뚜껑이 비스듬히 열린 고딕 석관. 금속 경첩·자물쇠 장식.',
    anchor: 'floor', mountHeightM: 0,
    footprintM: { x: 2.2, z: 1.0 }, heightM: 0.95,
    parts: [
      { slot: 'body', stdCode: 'ANCIENT_STONE', smoothingTag: 'kitRock', anisotropic: false },
      { slot: 'lid', stdCode: 'ANCIENT_STONE', smoothingTag: 'kitRock', anisotropic: false },
      { slot: 'hinge', stdCode: 'DARK_IRON', smoothingTag: null, anisotropic: true },
      { slot: 'trim', stdCode: 'GOLD_TRIM', smoothingTag: null, anisotropic: true },
      { slot: 'moss', stdCode: 'MOSS', smoothingTag: 'kitMoss', anisotropic: false },
    ],
    glow: { emissiveIntensity: 0, colorHex: '#000000', particle: null, bloomOwner: 'engine-vfx-bloom' },
    collision: { radiusM: 1.15, heightM: 0.95, blocksMovement: true, hitbox: { shape: 'box', sizeM: { x: 2.2, y: 0.95, z: 1.0 } } },
    budget: { tris: 4200, verts: 2600, meshes: 5, mobileTris: 2100 },
  }),
  prop({
    id: 'crypt_tombstone', theme: 'crypt',
    nameKo: '묘비', nameEn: 'Tombstone',
    description: '기울어진 묘비. 이끼 낀 윗면만 스무딩.',
    anchor: 'floor', mountHeightM: 0,
    footprintM: { x: 0.8, z: 0.25 }, heightM: 1.25,
    parts: [
      { slot: 'slab', stdCode: 'ANCIENT_STONE', smoothingTag: 'kitRock', anisotropic: false },
      { slot: 'moss', stdCode: 'MOSS', smoothingTag: 'kitMoss', anisotropic: false },
    ],
    glow: { emissiveIntensity: 0, colorHex: '#000000', particle: null, bloomOwner: 'engine-vfx-bloom' },
    collision: { radiusM: 0.42, heightM: 1.25, blocksMovement: true, hitbox: { shape: 'box', sizeM: { x: 0.8, y: 1.25, z: 0.25 } } },
    budget: { tris: 900, verts: 600, meshes: 2, mobileTris: 450 },
  }),
  prop({
    id: 'crypt_bone_pile', theme: 'crypt',
    nameKo: '뼈 무더기', nameEn: 'Bone Pile',
    description: '해골·갈비뼈 무더기. 이동을 막지 않는 장식.',
    anchor: 'floor', mountHeightM: 0,
    footprintM: { x: 1.1, z: 1.1 }, heightM: 0.4,
    parts: [
      { slot: 'bones', stdCode: 'ANCIENT_STONE', smoothingTag: 'face', anisotropic: false },
      { slot: 'skull', stdCode: 'ANCIENT_STONE', smoothingTag: 'faceF', anisotropic: false },
    ],
    glow: { emissiveIntensity: 0, colorHex: '#000000', particle: null, bloomOwner: 'engine-vfx-bloom' },
    collision: { radiusM: 0, heightM: 0.4, blocksMovement: false, hitbox: { shape: 'none', sizeM: { x: 0, y: 0, z: 0 } } },
    budget: { tris: 1600, verts: 1100, meshes: 3, mobileTris: 800 },
  }),
  prop({
    id: 'crypt_broken_pillar', theme: 'crypt',
    nameKo: '부러진 기둥', nameEn: 'Broken Pillar',
    description: '중간이 부러져 파편이 흩어진 기둥. rules.js 장애물 반경과 맞출 후보.',
    anchor: 'floor', mountHeightM: 0,
    footprintM: { x: 1.4, z: 1.4 }, heightM: 2.6,
    parts: [
      { slot: 'shaft', stdCode: 'ANCIENT_STONE', smoothingTag: 'kitRock', anisotropic: false },
      { slot: 'capital', stdCode: 'ANCIENT_STONE', smoothingTag: 'kitRock', anisotropic: false },
      { slot: 'band', stdCode: 'DARK_IRON', smoothingTag: null, anisotropic: true },
      { slot: 'moss', stdCode: 'MOSS', smoothingTag: 'kitMoss', anisotropic: false },
    ],
    glow: { emissiveIntensity: 0, colorHex: '#000000', particle: null, bloomOwner: 'engine-vfx-bloom' },
    collision: { radiusM: 0.95, heightM: 2.6, blocksMovement: true, hitbox: { shape: 'cylinder', sizeM: { x: 1.9, y: 2.6, z: 1.9 } } },
    budget: { tris: 3600, verts: 2300, meshes: 4, mobileTris: 1800 },
  }),
  prop({
    id: 'crypt_wall_torch', theme: 'crypt',
    nameKo: '벽 횃불', nameEn: 'Wall Torch',
    description: '벽걸이 횃불. 원점은 바닥(y=0) 기준, 실제 부착 높이는 mountHeightM.',
    anchor: 'wall', mountHeightM: 2.2,
    footprintM: { x: 0.35, z: 0.5 }, heightM: 0.9,
    parts: [
      { slot: 'bracket', stdCode: 'DARK_IRON', smoothingTag: null, anisotropic: true },
      { slot: 'handle', stdCode: 'PINE_WOOD', smoothingTag: 'kitPine', anisotropic: false },
      { slot: 'flame', stdCode: 'RUNE_GLOW', smoothingTag: null, anisotropic: false },
    ],
    glow: {
      emissiveIntensity: 1.8, colorHex: '#FF9A3C', bloomOwner: 'engine-vfx-bloom',
      particle: { kind: 'ember', ratePerSec: 18, lifeSec: 0.9, sizeM: 0.03, riseMps: 0.55 },
    },
    collision: { radiusM: 0, heightM: 0.9, blocksMovement: false, hitbox: { shape: 'none', sizeM: { x: 0, y: 0, z: 0 } } },
    budget: { tris: 700, verts: 480, meshes: 3, mobileTris: 350 },
  }),
  // ---- corridor: 피의 회랑 ----
  prop({
    id: 'corridor_blood_arch', theme: 'corridor',
    nameKo: '핏빛 아치', nameEn: 'Blood Arch',
    description: '회랑을 가로지르는 고딕 아치. 양쪽 기둥만 충돌, 중앙 통행 가능.',
    anchor: 'floor', mountHeightM: 0,
    footprintM: { x: 4.4, z: 0.8 }, heightM: 4.2,
    parts: [
      { slot: 'arch', stdCode: 'ANCIENT_STONE', smoothingTag: 'kitRock', anisotropic: false },
      { slot: 'stain', stdCode: 'WET_COBBLE', smoothingTag: null, anisotropic: false },
      { slot: 'spike', stdCode: 'STEEL_BLADE', smoothingTag: null, anisotropic: true },
      { slot: 'trim', stdCode: 'GOLD_TRIM', smoothingTag: null, anisotropic: true },
    ],
    glow: { emissiveIntensity: 0, colorHex: '#000000', particle: null, bloomOwner: 'engine-vfx-bloom' },
    collision: { radiusM: 0.85, heightM: 4.2, blocksMovement: true, hitbox: { shape: 'box', sizeM: { x: 0.9, y: 4.2, z: 0.8 } } },
    budget: { tris: 6800, verts: 4200, meshes: 4, mobileTris: 3400 },
  }),
  prop({
    id: 'corridor_chains', theme: 'corridor',
    nameKo: '사슬', nameEn: 'Hanging Chains',
    description: '천장에서 늘어진 사슬 다발. 원점 y=0, 부착 높이는 mountHeightM.',
    anchor: 'ceiling', mountHeightM: 4.0,
    footprintM: { x: 0.6, z: 0.6 }, heightM: 2.4,
    parts: [
      { slot: 'links', stdCode: 'DARK_IRON', smoothingTag: null, anisotropic: true },
      { slot: 'hook', stdCode: 'STEEL_BLADE', smoothingTag: null, anisotropic: true },
    ],
    glow: { emissiveIntensity: 0, colorHex: '#000000', particle: null, bloomOwner: 'engine-vfx-bloom' },
    collision: { radiusM: 0, heightM: 2.4, blocksMovement: false, hitbox: { shape: 'none', sizeM: { x: 0, y: 0, z: 0 } } },
    budget: { tris: 2400, verts: 1500, meshes: 2, mobileTris: 1200 },
  }),
  prop({
    id: 'corridor_candelabrum', theme: 'corridor',
    nameKo: '촛대', nameEn: 'Candelabrum',
    description: '다섯 갈래 금촛대. 촛불 발광은 프롭 자체 파라미터.',
    anchor: 'floor', mountHeightM: 0,
    footprintM: { x: 0.7, z: 0.7 }, heightM: 1.7,
    parts: [
      { slot: 'stand', stdCode: 'GOLD_TRIM', smoothingTag: null, anisotropic: true },
      { slot: 'cup', stdCode: 'DARK_IRON', smoothingTag: null, anisotropic: true },
      { slot: 'flame', stdCode: 'RUNE_GLOW', smoothingTag: null, anisotropic: false },
    ],
    glow: {
      emissiveIntensity: 1.4, colorHex: '#FFC46B', bloomOwner: 'engine-vfx-bloom',
      particle: { kind: 'ember', ratePerSec: 8, lifeSec: 0.7, sizeM: 0.02, riseMps: 0.35 },
    },
    collision: { radiusM: 0.38, heightM: 1.7, blocksMovement: true, hitbox: { shape: 'cylinder', sizeM: { x: 0.76, y: 1.7, z: 0.76 } } },
    budget: { tris: 1900, verts: 1200, meshes: 3, mobileTris: 950 },
  }),
  prop({
    id: 'corridor_blood_basin', theme: 'corridor',
    nameKo: '피의 제단 분지', nameEn: 'Blood Basin',
    description: '피가 고인 석조 분지. 수면은 젖은 반사 + 약한 붉은 발광.',
    anchor: 'floor', mountHeightM: 0,
    footprintM: { x: 1.8, z: 1.8 }, heightM: 0.85,
    parts: [
      { slot: 'basin', stdCode: 'ANCIENT_STONE', smoothingTag: 'kitRock', anisotropic: false },
      { slot: 'rim', stdCode: 'DARK_IRON', smoothingTag: null, anisotropic: true },
      { slot: 'liquid', stdCode: 'WET_COBBLE', smoothingTag: null, anisotropic: false },
      { slot: 'glow', stdCode: 'RUNE_GLOW', smoothingTag: null, anisotropic: false },
    ],
    glow: {
      emissiveIntensity: 0.55, colorHex: '#B3122E', bloomOwner: 'engine-vfx-bloom',
      particle: { kind: 'mist', ratePerSec: 6, lifeSec: 2.4, sizeM: 0.12, riseMps: 0.12 },
    },
    collision: { radiusM: 0.95, heightM: 0.85, blocksMovement: true, hitbox: { shape: 'cylinder', sizeM: { x: 1.9, y: 0.85, z: 1.9 } } },
    budget: { tris: 2800, verts: 1750, meshes: 4, mobileTris: 1400 },
  }),
  // ---- abyss: 불타는 심연 제단 ----
  prop({
    id: 'abyss_altar', theme: 'abyss',
    nameKo: '심연 제단', nameEn: 'Abyss Altar',
    description: '흑요석 제단. 룬 발광 홈과 금테 장식.',
    anchor: 'floor', mountHeightM: 0,
    footprintM: { x: 2.6, z: 1.6 }, heightM: 1.3,
    parts: [
      { slot: 'body', stdCode: 'ANCIENT_STONE', smoothingTag: 'kitRock', anisotropic: false },
      { slot: 'trim', stdCode: 'GOLD_TRIM', smoothingTag: null, anisotropic: true },
      { slot: 'rune', stdCode: 'RUNE_GLOW', smoothingTag: null, anisotropic: false },
      { slot: 'bracket', stdCode: 'DARK_IRON', smoothingTag: null, anisotropic: true },
    ],
    glow: {
      emissiveIntensity: 1.6, colorHex: '#FF5A2A', bloomOwner: 'engine-vfx-bloom',
      particle: { kind: 'ember', ratePerSec: 26, lifeSec: 1.3, sizeM: 0.04, riseMps: 0.8 },
    },
    collision: { radiusM: 1.35, heightM: 1.3, blocksMovement: true, hitbox: { shape: 'box', sizeM: { x: 2.6, y: 1.3, z: 1.6 } } },
    budget: { tris: 5200, verts: 3200, meshes: 4, mobileTris: 2600 },
  }),
  prop({
    id: 'abyss_rune_crack', theme: 'abyss',
    nameKo: '균열 발광', nameEn: 'Glowing Rune Crack',
    description: '바닥 균열에서 새는 룬 발광. 평면 데칼형, 이동 비차단.',
    anchor: 'floor', mountHeightM: 0,
    footprintM: { x: 2.4, z: 0.7 }, heightM: 0.1,
    parts: [
      { slot: 'crack', stdCode: 'RUNE_GLOW', smoothingTag: null, anisotropic: false },
      { slot: 'edge', stdCode: 'ANCIENT_STONE', smoothingTag: 'kitRock', anisotropic: false },
    ],
    glow: {
      emissiveIntensity: 2.2, colorHex: '#FF7A1A', bloomOwner: 'engine-vfx-bloom',
      particle: { kind: 'ember', ratePerSec: 14, lifeSec: 1.0, sizeM: 0.03, riseMps: 0.6 },
    },
    collision: { radiusM: 0, heightM: 0.1, blocksMovement: false, hitbox: { shape: 'none', sizeM: { x: 0, y: 0, z: 0 } } },
    budget: { tris: 600, verts: 420, meshes: 2, mobileTris: 300 },
  }),
  prop({
    id: 'abyss_lava_vent', theme: 'abyss',
    nameKo: '용암 분출구', nameEn: 'Lava Vent',
    description: '용암이 솟는 분출구. 분출 파티클은 힌트일 뿐 실제 판정 없음.',
    anchor: 'floor', mountHeightM: 0,
    footprintM: { x: 1.5, z: 1.5 }, heightM: 0.7,
    parts: [
      { slot: 'rim', stdCode: 'ANCIENT_STONE', smoothingTag: 'kitRock', anisotropic: false },
      { slot: 'lava', stdCode: 'RUNE_GLOW', smoothingTag: null, anisotropic: false },
      { slot: 'grate', stdCode: 'DARK_IRON', smoothingTag: null, anisotropic: true },
    ],
    glow: {
      emissiveIntensity: 2.6, colorHex: '#FF4D00', bloomOwner: 'engine-vfx-bloom',
      particle: { kind: 'lava', ratePerSec: 60, lifeSec: 1.1, sizeM: 0.06, riseMps: 1.9 },
    },
    collision: { radiusM: 0.8, heightM: 0.7, blocksMovement: true, hitbox: { shape: 'cylinder', sizeM: { x: 1.6, y: 0.7, z: 1.6 } } },
    budget: { tris: 2100, verts: 1350, meshes: 3, mobileTris: 1050 },
  }),
  prop({
    id: 'abyss_obsidian_spire', theme: 'abyss',
    nameKo: '흑요석 첨탑', nameEn: 'Obsidian Spire',
    description: '날카로운 흑요석 첨탑. 하드 엣지 유지(스무딩 없음)가 핵심.',
    anchor: 'floor', mountHeightM: 0,
    footprintM: { x: 1.2, z: 1.2 }, heightM: 3.4,
    parts: [
      { slot: 'spire', stdCode: 'ANCIENT_STONE', smoothingTag: null, anisotropic: false },
      { slot: 'vein', stdCode: 'RUNE_GLOW', smoothingTag: null, anisotropic: false },
      { slot: 'base', stdCode: 'WET_COBBLE', smoothingTag: 'kitRock', anisotropic: false },
    ],
    glow: {
      emissiveIntensity: 1.1, colorHex: '#FF6A2A', bloomOwner: 'engine-vfx-bloom',
      particle: null,
    },
    collision: { radiusM: 0.65, heightM: 3.4, blocksMovement: true, hitbox: { shape: 'cylinder', sizeM: { x: 1.3, y: 3.4, z: 1.3 } } },
    budget: { tris: 1500, verts: 950, meshes: 3, mobileTris: 750 },
  }),
  prop({
    id: 'abyss_azgorath_throne', theme: 'abyss',
    nameKo: '아즈고라스 옥좌', nameEn: "Azgorath's Throne",
    description: '보스 옥좌. 등받이 곡면 스무딩 + 금테·강철 뿔 장식.',
    anchor: 'floor', mountHeightM: 0,
    footprintM: { x: 2.4, z: 1.8 }, heightM: 3.8,
    parts: [
      { slot: 'seat', stdCode: 'ANCIENT_STONE', smoothingTag: 'kitRock', anisotropic: false },
      { slot: 'backrest', stdCode: 'ANCIENT_STONE', smoothingTag: 'robe', anisotropic: false },
      { slot: 'trim', stdCode: 'GOLD_TRIM', smoothingTag: null, anisotropic: true },
      { slot: 'horn', stdCode: 'STEEL_BLADE', smoothingTag: null, anisotropic: true },
      { slot: 'rune', stdCode: 'RUNE_GLOW', smoothingTag: null, anisotropic: false },
    ],
    glow: {
      emissiveIntensity: 1.9, colorHex: '#FF3D00', bloomOwner: 'engine-vfx-bloom',
      particle: { kind: 'ember', ratePerSec: 20, lifeSec: 1.6, sizeM: 0.04, riseMps: 0.7 },
    },
    collision: { radiusM: 1.25, heightM: 3.8, blocksMovement: true, hitbox: { shape: 'box', sizeM: { x: 2.4, y: 3.8, z: 1.8 } } },
    budget: { tris: 7400, verts: 4600, meshes: 5, mobileTris: 3700 },
  }),
];

function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function hasPollutedKey(v) {
  if (!isPlainObject(v)) return false;
  return Object.keys(v).some((k) => POLLUTED_KEYS.has(k));
}
function isFiniteNumber(v) { return typeof v === 'number' && Number.isFinite(v); }
function inRange(v, range) { return isFiniteNumber(v) && v >= range[0] && v <= range[1]; }
function deepFreeze(v) {
  if (isPlainObject(v) || Array.isArray(v)) {
    for (const x of Object.values(v)) deepFreeze(x);
    Object.freeze(v);
  }
  return v;
}
function clone(v) { return JSON.parse(JSON.stringify(v)); }

export function listThemeIds() { return THEMES.map((t) => t.id); }

export function getTheme(themeId) {
  if (typeof themeId !== 'string') return null;
  const t = THEMES.find((x) => x.id === themeId);
  return t ? deepFreeze(clone(t)) : null;
}

export function listPropIds(themeId) {
  if (themeId === undefined) return PROPS.map((p) => p.id);
  if (typeof themeId !== 'string' || !THEMES.some((t) => t.id === themeId)) return null;
  return PROPS.filter((p) => p.theme === themeId).map((p) => p.id);
}

export function getProp(propId) {
  if (typeof propId !== 'string') return null;
  const p = PROPS.find((x) => x.id === propId);
  return p ? deepFreeze(clone(p)) : null;
}

export function listProps(themeId) {
  const ids = listPropIds(themeId);
  if (ids === null) return null;
  return ids.map((id) => getProp(id));
}

// 단일 프롭 정의 검증. 오류 문자열 목록 반환(빈 배열 = 통과).
export function validateProp(p) {
  const errors = [];
  if (!isPlainObject(p) || hasPollutedKey(p)) return ['prop:not-plain-object'];
  if (typeof p.id !== 'string' || !ID_RE.test(p.id)) errors.push('id:invalid');
  if (!THEMES.some((t) => t.id === p.theme)) errors.push('theme:unknown');
  if (typeof p.nameKo !== 'string' || p.nameKo.length === 0) errors.push('nameKo:empty');
  if (typeof p.nameEn !== 'string' || p.nameEn.length === 0) errors.push('nameEn:empty');
  if (!ANCHORS.includes(p.anchor)) errors.push('anchor:unknown');
  if (!inRange(p.mountHeightM, PROP_LIMITS.mountHeightM)) errors.push('mountHeightM:range');
  if (p.anchor === 'floor' && p.mountHeightM !== 0) errors.push('mountHeightM:floor-must-be-0');
  if (p.originY !== 0) errors.push('originY:must-be-0');
  if (!inRange(p.heightM, PROP_LIMITS.heightM)) errors.push('heightM:range');
  if (!isPlainObject(p.footprintM) || hasPollutedKey(p.footprintM)
    || !inRange(p.footprintM.x, PROP_LIMITS.footprintM)
    || !inRange(p.footprintM.z, PROP_LIMITS.footprintM)) errors.push('footprintM:range');

  if (!Array.isArray(p.parts) || p.parts.length === 0) {
    errors.push('parts:empty');
  } else {
    const slots = new Set();
    for (const part of p.parts) {
      if (!isPlainObject(part) || hasPollutedKey(part)) { errors.push('part:not-plain-object'); continue; }
      if (typeof part.slot !== 'string' || !ID_RE.test(part.slot)) errors.push('part.slot:invalid');
      if (slots.has(part.slot)) errors.push(`part.slot:duplicate:${part.slot}`);
      slots.add(part.slot);
      if (!STD_MATERIAL_CODES.includes(part.stdCode)) errors.push(`part.stdCode:unknown:${part.stdCode}`);
      if (part.smoothingTag !== null && !SMOOTHING_TAGS.includes(part.smoothingTag)) {
        errors.push(`part.smoothingTag:unknown:${part.smoothingTag}`);
      }
      const metal = ANISOTROPIC_METAL_CODES.includes(part.stdCode);
      if (metal && part.anisotropic !== true) errors.push(`part.anisotropic:metal-must-be-true:${part.slot}`);
      if (!metal && part.anisotropic !== false) errors.push(`part.anisotropic:nonmetal-must-be-false:${part.slot}`);
    }
  }

  const g = p.glow;
  if (!isPlainObject(g) || hasPollutedKey(g)) {
    errors.push('glow:not-plain-object');
  } else {
    if (!inRange(g.emissiveIntensity, PROP_LIMITS.emissiveIntensity)) errors.push('glow.emissiveIntensity:range');
    if (typeof g.colorHex !== 'string' || !HEX_RE.test(g.colorHex)) errors.push('glow.colorHex:invalid');
    if (g.bloomOwner !== 'engine-vfx-bloom') errors.push('glow.bloomOwner:must-be-engine');
    const hasGlowPart = Array.isArray(p.parts)
      && p.parts.some((x) => isPlainObject(x) && x.stdCode === 'RUNE_GLOW');
    if (hasGlowPart && !(g.emissiveIntensity > 0)) errors.push('glow:rune-part-needs-emissive');
    if (!hasGlowPart && g.emissiveIntensity !== 0) errors.push('glow:emissive-without-rune-part');
    if (g.particle !== null) {
      const pt = g.particle;
      if (!isPlainObject(pt) || hasPollutedKey(pt)) errors.push('glow.particle:not-plain-object');
      else {
        if (typeof pt.kind !== 'string' || !ID_RE.test(pt.kind)) errors.push('glow.particle.kind:invalid');
        if (!inRange(pt.ratePerSec, PROP_LIMITS.particleRatePerSec)) errors.push('glow.particle.ratePerSec:range');
        if (!isFiniteNumber(pt.lifeSec) || pt.lifeSec <= 0) errors.push('glow.particle.lifeSec:range');
        if (!isFiniteNumber(pt.sizeM) || pt.sizeM <= 0) errors.push('glow.particle.sizeM:range');
        if (!isFiniteNumber(pt.riseMps) || pt.riseMps < 0) errors.push('glow.particle.riseMps:range');
      }
    }
  }

  const c = p.collision;
  if (!isPlainObject(c) || hasPollutedKey(c)) {
    errors.push('collision:not-plain-object');
  } else {
    if (!inRange(c.radiusM, PROP_LIMITS.collisionRadiusM)) errors.push('collision.radiusM:range');
    if (!inRange(c.heightM, PROP_LIMITS.heightM)) errors.push('collision.heightM:range');
    if (typeof c.blocksMovement !== 'boolean') errors.push('collision.blocksMovement:not-boolean');
    if (c.blocksMovement && !(c.radiusM > 0)) errors.push('collision:blocking-needs-radius');
    if (!c.blocksMovement && c.radiusM !== 0) errors.push('collision:nonblocking-radius-must-be-0');
    const hb = c.hitbox;
    if (!isPlainObject(hb) || hasPollutedKey(hb) || !HITBOX_SHAPES.includes(hb.shape)) {
      errors.push('collision.hitbox:invalid');
    } else if (c.blocksMovement && hb.shape === 'none') {
      errors.push('collision.hitbox:blocking-needs-shape');
    } else if (!c.blocksMovement && hb.shape !== 'none') {
      errors.push('collision.hitbox:nonblocking-must-be-none');
    }
  }

  const b = p.budget;
  if (!isPlainObject(b) || hasPollutedKey(b)) {
    errors.push('budget:not-plain-object');
  } else {
    if (!inRange(b.tris, PROP_LIMITS.tris)) errors.push('budget.tris:range');
    if (!isFiniteNumber(b.verts) || b.verts <= 0) errors.push('budget.verts:range');
    if (!Number.isInteger(b.meshes) || b.meshes <= 0) errors.push('budget.meshes:range');
    if (Array.isArray(p.parts) && b.meshes < p.parts.length) errors.push('budget.meshes:less-than-parts');
    if (!isFiniteNumber(b.mobileTris) || b.mobileTris <= 0 || b.mobileTris > b.tris) {
      errors.push('budget.mobileTris:range');
    } else if (b.mobileTris > b.tris * PROP_LIMITS.mobileTrisRatioMax) {
      errors.push('budget.mobileTris:ratio');
    }
  }

  const d = p.dispose;
  if (!isPlainObject(d) || hasPollutedKey(d)) {
    errors.push('dispose:not-plain-object');
  } else {
    if (d.ownership !== 'instance') errors.push('dispose.ownership:must-be-instance');
    if (d.releaseInstanceOwnedOnce !== true) errors.push('dispose.releaseInstanceOwnedOnce:must-be-true');
    if (d.preserveSharedPbrCache !== true) errors.push('dispose.preserveSharedPbrCache:must-be-true');
  }
  return errors;
}

// 레지스트리 전체 검증: 테마별 최소 개수, id 유일성, 개별 검증.
export function validateRegistry() {
  const errors = [];
  const ids = new Set();
  for (const p of PROPS) {
    if (ids.has(p.id)) errors.push(`registry:duplicate-id:${p.id}`);
    ids.add(p.id);
    for (const e of validateProp(p)) errors.push(`${p.id}:${e}`);
  }
  for (const t of THEMES) {
    const n = PROPS.filter((p) => p.theme === t.id).length;
    if (n < PROP_LIMITS.minPropsPerTheme) errors.push(`registry:theme-too-few:${t.id}:${n}`);
  }
  return errors;
}

// 테마별 예산 합계(가설). 알 수 없는 테마는 null.
export function summarizeThemeBudget(themeId) {
  const props = listProps(themeId);
  if (props === null) return null;
  const sum = (key) => props.reduce((acc, p) => acc + p.budget[key], 0);
  return deepFreeze({
    theme: themeId,
    propCount: props.length,
    tris: sum('tris'),
    mobileTris: sum('mobileTris'),
    meshes: sum('meshes'),
    blockingCount: props.filter((p) => p.collision.blocksMovement).length,
    glowCount: props.filter((p) => p.glow.emissiveIntensity > 0).length,
    verification: 'data-definition-only',
  });
}

// 배치 스펙 생성. 오염 옵션/알 수 없는 id는 fail-closed(null).
// scale은 균일 스케일만 허용하고 충돌 반경·높이에 같은 비율로 반영한다(가설).
export function buildPropSpec(propId, options) {
  const base = getProp(propId);
  if (base === null) return null;
  const opts = options === undefined ? {} : options;
  if (!isPlainObject(opts) || hasPollutedKey(opts)) return null;
  const allowed = new Set(['scale', 'rotationYDeg']);
  if (Object.keys(opts).some((k) => !allowed.has(k))) return null;
  const scale = opts.scale === undefined ? 1 : opts.scale;
  const rotationYDeg = opts.rotationYDeg === undefined ? 0 : opts.rotationYDeg;
  if (!isFiniteNumber(scale) || scale < 0.5 || scale > 2) return null;
  if (!isFiniteNumber(rotationYDeg) || rotationYDeg < -180 || rotationYDeg > 180) return null;
  const spec = clone(base);
  spec.scale = scale;
  spec.rotationYDeg = rotationYDeg;
  spec.heightM = base.heightM * scale;
  spec.footprintM = { x: base.footprintM.x * scale, z: base.footprintM.z * scale };
  spec.collision = {
    ...clone(base.collision),
    radiusM: base.collision.radiusM * scale,
    heightM: base.collision.heightM * scale,
  };
  spec.verificationLevels = clone(VERIFICATION_LEVELS);
  if (validateProp(clone(base)).length > 0) return null;
  return deepFreeze(spec);
}
