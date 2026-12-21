// armor_shapes_v49.js — QQQ2 갑옷 3D 모양 6종 (MUSE).
//
// 여행자 천옷·가죽 조끼·사슬 갑옷·아르덴 판금·룬 경갑·성소 황금 흉갑
// 6종을 흉갑(torso) + 견갑(shoulders) + 망토(back) 조합 메타로 정의한다.
// 각 파츠는 부착 소켓, 실루엣/프리미티브/치수/재질/색상, 데스크톱·모바일
// 예산을 가진다. 서로 다른 갑옷의 파츠를 섞는 조합 검증 함수도 제공한다.
//
// - 순수 ES module: DOM 없음, Math.random 없음, 입력 -> 반환만 한다.
// - 기존 본편 파일과 import 의존이 없다. 소켓/재질 이름은 문자열 참조다.
// - 오염 입력 fail-closed: null/배열/빈 슬롯(sparse)/접근자(getter)/
//   비유한·거대 수치/오염 키(__proto__ 등)/허용 외 키/중복/변조
//   (파츠 합·총예산·소켓·세트 내부 정합 불일치)는 예외 없이 거부한다.
//   검증은 descriptor 기반 스냅샷만 읽어 getter 를 호출하지 않는다.
// - 모바일 예산은 데스크톱을 넘을 수 없고 공통 상한도 있다.
// - 반환 객체는 깊은 복사 + 동결(freeze)되어 레지스트리를 오염시킬 수 없다.
// - 모든 숫자는 테스트 가설이다. 검증 범위는 데이터 정의뿐이며 로드/렌더/
//   장착 판정/실기기 성능은 미검증이다(VERIFICATION_LEVELS).

export const VERIFICATION_LEVELS = Object.freeze([
  Object.freeze({
    id: 'data-definition', nameKo: '데이터 정의', verifiedByThisModule: true,
    note: '이 모듈 QA 범위: 6종 구성, 소켓/파츠/예산 정합, 조합 검증.',
  }),
  Object.freeze({
    id: 'load', nameKo: '로드', verifiedByThisModule: false,
    note: '본편/엔진이 이 데이터를 실제로 읽는지는 미검증.',
  }),
  Object.freeze({
    id: 'render', nameKo: '렌더', verifiedByThisModule: false,
    note: '소켓 부착 위치/방향과 실제 3D 화면 결과는 미검증.',
  }),
  Object.freeze({
    id: 'equip-judgment', nameKo: '장착 판정', verifiedByThisModule: false,
    note: '본편 장착/교체/재접속 실연동과 실기기 성능은 미검증.',
  }),
]);

// 부착 소켓 3종. 조합은 이 세 소켓을 정확히 하나씩 채워야 한다.
export const ARMOR_SOCKETS = Object.freeze({
  torso: Object.freeze({ socket: 'torso', componentKind: 'chestplate', nameKo: '흉갑' }),
  shoulders: Object.freeze({ socket: 'shoulders', componentKind: 'pauldrons', nameKo: '견갑' }),
  back: Object.freeze({ socket: 'back', componentKind: 'cape', nameKo: '망토' }),
});
export const SOCKET_ORDER = Object.freeze(['torso', 'shoulders', 'back']);

export const RARITIES = Object.freeze(['common', 'uncommon', 'rare', 'epic', 'legendary']);
export const RARITY_LABELS_KO = Object.freeze({
  common: '일반', uncommon: '고급', rare: '희귀', epic: '영웅', legendary: '전설',
});
export const WEIGHT_CLASSES = Object.freeze(['light', 'medium', 'heavy']);
export const WEIGHT_CLASS_LABELS_KO = Object.freeze({
  light: '경량', medium: '중량', heavy: '중갑',
});
export const MATERIALS = Object.freeze([
  'linen', 'wool', 'leather', 'iron-chain', 'steel-plate',
  'rune-alloy', 'gilded-steel', 'brass', 'gemstone',
]);
export const MATERIAL_LABELS_KO = Object.freeze({
  linen: '리넨', wool: '양모', leather: '가죽', 'iron-chain': '철 사슬',
  'steel-plate': '강철 판금', 'rune-alloy': '룬 합금',
  'gilded-steel': '금박 강철', brass: '황동', gemstone: '보석',
});
export const PRIMITIVES = Object.freeze([
  'tapered-shell', 'rounded-box', 'segmented-shell', 'dome-shell',
  'cloth-plane', 'torus-trim', 'cone-spike', 'gem-inlay',
]);
export const SILHOUETTES = Object.freeze([
  'slim', 'fitted', 'layered', 'bulky', 'angular', 'ceremonial',
]);
export const SILHOUETTE_LABELS_KO = Object.freeze({
  slim: '날렵한', fitted: '몸에 붙는', layered: '겹친', bulky: '육중한',
  angular: '각진', ceremonial: '의전용',
});

// 공통 상한(테스트 가설). 모바일은 데스크톱 이하 + 이 상한 이하.
export const ARMOR_SHAPE_LIMITS = Object.freeze({
  tierMax: 6,
  componentDesktopTris: 4500, componentDesktopVerts: 3000, componentDesktopMeshes: 6,
  componentMobileTris: 2250, componentMobileVerts: 1600, componentMobileMeshes: 3,
  totalDesktopTris: 9000, totalDesktopVerts: 6000, totalDesktopMeshes: 12,
  totalMobileTris: 4500, totalMobileVerts: 3200, totalMobileMeshes: 8,
  dimensionMaxM: 2, weightKgMax: 20, bulkMax: 10, clearanceMax: 10,
  defMax: 60, mobilityPctMin: -20, mobilityPctMax: 20, emissiveMax: 1,
  combinationTierGapMax: 2, combinationWeightClassGapMax: 1,
});

// 6종. components 는 torso -> shoulders -> back 순서 고정.
// clearance: 견갑이 망토에 내주는 여유, requiredClearance: 망토가 요구하는
// 여유(테스트 가설). 세트 내부에서는 clearance >= requiredClearance 여야 한다.
const ARMOR_DEFS = [
  {
    id: 'traveler_cloth', nameKo: '여행자 천옷', nameEn: 'Traveler Cloth',
    tier: 1, rarity: 'common', weightClass: 'light',
    stats: { def: 6, mobilityPct: 8 }, emissive: 0,
    components: [
      {
        socket: 'torso', kind: 'chestplate', nameKo: '여행자 천 튜닉',
        silhouette: 'slim', material: 'linen', colorHex: '#8a7a5c', trimColorHex: '#5c4f38',
        dimensionsM: { width: 0.42, height: 0.58, depth: 0.26 }, curvature: 0.35,
        segments: { desktop: 24, mobile: 12 }, weightKg: 1.2, bulk: 2,
        clearance: 0, requiredClearance: 0,
        parts: [
          { partId: 'tunic_body', primitive: 'tapered-shell', material: 'linen', tris: 700 },
          { partId: 'belt_strap', primitive: 'torus-trim', material: 'leather', tris: 200 },
        ],
        budget: { desktop: { tris: 900, verts: 600, meshes: 2 }, mobile: { tris: 450, verts: 320, meshes: 1 } },
      },
      {
        socket: 'shoulders', kind: 'pauldrons', nameKo: '천 어깨 덧댐',
        silhouette: 'slim', material: 'wool', colorHex: '#77694f', trimColorHex: '#5c4f38',
        dimensionsM: { width: 0.56, height: 0.18, depth: 0.3 }, curvature: 0.4,
        segments: { desktop: 20, mobile: 10 }, weightKg: 0.4, bulk: 1,
        clearance: 1, requiredClearance: 0,
        parts: [
          { partId: 'left_pad', primitive: 'dome-shell', material: 'wool', tris: 300 },
          { partId: 'right_pad', primitive: 'dome-shell', material: 'wool', tris: 300 },
        ],
        budget: { desktop: { tris: 600, verts: 400, meshes: 2 }, mobile: { tris: 300, verts: 220, meshes: 1 } },
      },
      {
        socket: 'back', kind: 'cape', nameKo: '짧은 여행 망토',
        silhouette: 'slim', material: 'wool', colorHex: '#6b5d45', trimColorHex: '#8a7a5c',
        dimensionsM: { width: 0.46, height: 0.78, depth: 0.06 }, curvature: 0.25,
        segments: { desktop: 18, mobile: 9 }, weightKg: 0.6, bulk: 1,
        clearance: 0, requiredClearance: 1,
        parts: [
          { partId: 'cape_cloth', primitive: 'cloth-plane', material: 'wool', tris: 800 },
          { partId: 'cape_clasp', primitive: 'rounded-box', material: 'brass', tris: 100 },
        ],
        budget: { desktop: { tris: 900, verts: 550, meshes: 2 }, mobile: { tris: 450, verts: 300, meshes: 1 } },
      },
    ],
    budget: { desktop: { tris: 2400, verts: 1550, meshes: 6 }, mobile: { tris: 1200, verts: 840, meshes: 3 } },
  },
  {
    id: 'leather_vest', nameKo: '가죽 조끼', nameEn: 'Leather Vest',
    tier: 2, rarity: 'uncommon', weightClass: 'light',
    stats: { def: 10, mobilityPct: 6 }, emissive: 0,
    components: [
      {
        socket: 'torso', kind: 'chestplate', nameKo: '경화 가죽 흉갑',
        silhouette: 'fitted', material: 'leather', colorHex: '#7a5230', trimColorHex: '#4e341e',
        dimensionsM: { width: 0.44, height: 0.56, depth: 0.28 }, curvature: 0.45,
        segments: { desktop: 28, mobile: 14 }, weightKg: 2, bulk: 3,
        clearance: 0, requiredClearance: 0,
        parts: [
          { partId: 'vest_body', primitive: 'tapered-shell', material: 'leather', tris: 1100 },
          { partId: 'chest_straps', primitive: 'torus-trim', material: 'leather', tris: 300 },
        ],
        budget: { desktop: { tris: 1400, verts: 900, meshes: 3 }, mobile: { tris: 700, verts: 480, meshes: 2 } },
      },
      {
        socket: 'shoulders', kind: 'pauldrons', nameKo: '가죽 견갑',
        silhouette: 'fitted', material: 'leather', colorHex: '#6e4a2b', trimColorHex: '#4e341e',
        dimensionsM: { width: 0.58, height: 0.2, depth: 0.32 }, curvature: 0.5,
        segments: { desktop: 22, mobile: 11 }, weightKg: 0.8, bulk: 2,
        clearance: 2, requiredClearance: 0,
        parts: [
          { partId: 'left_pauldron', primitive: 'dome-shell', material: 'leather', tris: 450 },
          { partId: 'right_pauldron', primitive: 'dome-shell', material: 'leather', tris: 450 },
        ],
        budget: { desktop: { tris: 900, verts: 580, meshes: 2 }, mobile: { tris: 450, verts: 320, meshes: 1 } },
      },
      {
        socket: 'back', kind: 'cape', nameKo: '사냥꾼 망토',
        silhouette: 'fitted', material: 'wool', colorHex: '#55603c', trimColorHex: '#7a5230',
        dimensionsM: { width: 0.48, height: 0.86, depth: 0.06 }, curvature: 0.3,
        segments: { desktop: 20, mobile: 10 }, weightKg: 0.7, bulk: 1,
        clearance: 0, requiredClearance: 1,
        parts: [
          { partId: 'cape_cloth', primitive: 'cloth-plane', material: 'wool', tris: 900 },
          { partId: 'cape_clasp', primitive: 'rounded-box', material: 'brass', tris: 150 },
        ],
        budget: { desktop: { tris: 1050, verts: 650, meshes: 2 }, mobile: { tris: 550, verts: 360, meshes: 1 } },
      },
    ],
    budget: { desktop: { tris: 3350, verts: 2130, meshes: 7 }, mobile: { tris: 1700, verts: 1160, meshes: 4 } },
  },
  {
    id: 'chainmail', nameKo: '사슬 갑옷', nameEn: 'Chainmail',
    tier: 3, rarity: 'rare', weightClass: 'medium',
    stats: { def: 16, mobilityPct: 2 }, emissive: 0.05,
    components: [
      {
        socket: 'torso', kind: 'chestplate', nameKo: '사슬 흉갑',
        silhouette: 'layered', material: 'iron-chain', colorHex: '#8d9299', trimColorHex: '#5a5f66',
        dimensionsM: { width: 0.46, height: 0.6, depth: 0.3 }, curvature: 0.5,
        segments: { desktop: 32, mobile: 16 }, weightKg: 5.5, bulk: 4,
        clearance: 0, requiredClearance: 0,
        parts: [
          { partId: 'chain_body', primitive: 'segmented-shell', material: 'iron-chain', tris: 1600 },
          { partId: 'chain_skirt', primitive: 'segmented-shell', material: 'iron-chain', tris: 500 },
        ],
        budget: { desktop: { tris: 2100, verts: 1350, meshes: 3 }, mobile: { tris: 1050, verts: 720, meshes: 2 } },
      },
      {
        socket: 'shoulders', kind: 'pauldrons', nameKo: '사슬 견갑',
        silhouette: 'layered', material: 'iron-chain', colorHex: '#7e848c', trimColorHex: '#5a5f66',
        dimensionsM: { width: 0.6, height: 0.22, depth: 0.34 }, curvature: 0.55,
        segments: { desktop: 26, mobile: 13 }, weightKg: 1.6, bulk: 3,
        clearance: 3, requiredClearance: 0,
        parts: [
          { partId: 'left_pauldron', primitive: 'segmented-shell', material: 'iron-chain', tris: 600 },
          { partId: 'right_pauldron', primitive: 'segmented-shell', material: 'iron-chain', tris: 600 },
        ],
        budget: { desktop: { tris: 1200, verts: 760, meshes: 2 }, mobile: { tris: 600, verts: 420, meshes: 1 } },
      },
      {
        socket: 'back', kind: 'cape', nameKo: '기사단 망토',
        silhouette: 'layered', material: 'wool', colorHex: '#4a5568', trimColorHex: '#8d9299',
        dimensionsM: { width: 0.5, height: 0.92, depth: 0.07 }, curvature: 0.3,
        segments: { desktop: 22, mobile: 11 }, weightKg: 0.9, bulk: 2,
        clearance: 0, requiredClearance: 3,
        parts: [
          { partId: 'cape_cloth', primitive: 'cloth-plane', material: 'wool', tris: 1000 },
          { partId: 'cape_clasp', primitive: 'rounded-box', material: 'steel-plate', tris: 200 },
        ],
        budget: { desktop: { tris: 1200, verts: 720, meshes: 2 }, mobile: { tris: 600, verts: 400, meshes: 1 } },
      },
    ],
    budget: { desktop: { tris: 4500, verts: 2830, meshes: 7 }, mobile: { tris: 2250, verts: 1540, meshes: 4 } },
  },
  {
    id: 'arden_plate', nameKo: '아르덴 판금', nameEn: 'Arden Plate',
    tier: 4, rarity: 'epic', weightClass: 'heavy',
    stats: { def: 24, mobilityPct: -4 }, emissive: 0.1,
    components: [
      {
        socket: 'torso', kind: 'chestplate', nameKo: '아르덴 판금 흉갑',
        silhouette: 'bulky', material: 'steel-plate', colorHex: '#b9c0c9', trimColorHex: '#7c8794',
        dimensionsM: { width: 0.5, height: 0.62, depth: 0.34 }, curvature: 0.6,
        segments: { desktop: 36, mobile: 18 }, weightKg: 9, bulk: 6,
        clearance: 0, requiredClearance: 0,
        parts: [
          { partId: 'plate_body', primitive: 'rounded-box', material: 'steel-plate', tris: 2200 },
          { partId: 'plate_ridge', primitive: 'segmented-shell', material: 'steel-plate', tris: 700 },
          { partId: 'crest_emblem', primitive: 'torus-trim', material: 'brass', tris: 400 },
        ],
        budget: { desktop: { tris: 3300, verts: 2100, meshes: 4 }, mobile: { tris: 1650, verts: 1150, meshes: 2 } },
      },
      {
        socket: 'shoulders', kind: 'pauldrons', nameKo: '아르덴 판금 견갑',
        silhouette: 'bulky', material: 'steel-plate', colorHex: '#aab3be', trimColorHex: '#7c8794',
        dimensionsM: { width: 0.68, height: 0.26, depth: 0.38 }, curvature: 0.65,
        segments: { desktop: 30, mobile: 15 }, weightKg: 3.2, bulk: 5,
        clearance: 5, requiredClearance: 0,
        parts: [
          { partId: 'left_pauldron', primitive: 'dome-shell', material: 'steel-plate', tris: 900 },
          { partId: 'right_pauldron', primitive: 'dome-shell', material: 'steel-plate', tris: 900 },
          { partId: 'pauldron_trim', primitive: 'torus-trim', material: 'brass', tris: 200 },
        ],
        budget: { desktop: { tris: 2000, verts: 1280, meshes: 3 }, mobile: { tris: 1000, verts: 700, meshes: 2 } },
      },
      {
        socket: 'back', kind: 'cape', nameKo: '아르덴 군기 망토',
        silhouette: 'bulky', material: 'wool', colorHex: '#5b2f3a', trimColorHex: '#b9c0c9',
        dimensionsM: { width: 0.54, height: 0.98, depth: 0.08 }, curvature: 0.35,
        segments: { desktop: 24, mobile: 12 }, weightKg: 1.2, bulk: 2,
        clearance: 0, requiredClearance: 4,
        parts: [
          { partId: 'cape_cloth', primitive: 'cloth-plane', material: 'wool', tris: 1200 },
          { partId: 'cape_clasp', primitive: 'rounded-box', material: 'brass', tris: 250 },
        ],
        budget: { desktop: { tris: 1450, verts: 880, meshes: 2 }, mobile: { tris: 750, verts: 500, meshes: 1 } },
      },
    ],
    budget: { desktop: { tris: 6750, verts: 4260, meshes: 9 }, mobile: { tris: 3400, verts: 2350, meshes: 5 } },
  },
  {
    id: 'rune_light', nameKo: '룬 경갑', nameEn: 'Rune Light Armor',
    tier: 5, rarity: 'epic', weightClass: 'medium',
    stats: { def: 21, mobilityPct: 5 }, emissive: 0.55,
    components: [
      {
        socket: 'torso', kind: 'chestplate', nameKo: '룬 경갑 흉갑',
        silhouette: 'angular', material: 'rune-alloy', colorHex: '#3d4a5c', trimColorHex: '#6fd3e7',
        dimensionsM: { width: 0.45, height: 0.59, depth: 0.29 }, curvature: 0.55,
        segments: { desktop: 34, mobile: 17 }, weightKg: 4.2, bulk: 4,
        clearance: 0, requiredClearance: 0,
        parts: [
          { partId: 'rune_body', primitive: 'segmented-shell', material: 'rune-alloy', tris: 1900 },
          { partId: 'rune_inlay', primitive: 'torus-trim', material: 'gemstone', tris: 600 },
        ],
        budget: { desktop: { tris: 2500, verts: 1600, meshes: 4 }, mobile: { tris: 1250, verts: 880, meshes: 2 } },
      },
      {
        socket: 'shoulders', kind: 'pauldrons', nameKo: '룬 경갑 견갑',
        silhouette: 'angular', material: 'rune-alloy', colorHex: '#354254', trimColorHex: '#6fd3e7',
        dimensionsM: { width: 0.62, height: 0.23, depth: 0.35 }, curvature: 0.6,
        segments: { desktop: 28, mobile: 14 }, weightKg: 1.8, bulk: 4,
        clearance: 4, requiredClearance: 0,
        parts: [
          { partId: 'left_pauldron', primitive: 'dome-shell', material: 'rune-alloy', tris: 750 },
          { partId: 'right_pauldron', primitive: 'dome-shell', material: 'rune-alloy', tris: 750 },
          { partId: 'rune_spike', primitive: 'cone-spike', material: 'gemstone', tris: 150 },
        ],
        budget: { desktop: { tris: 1650, verts: 1050, meshes: 3 }, mobile: { tris: 850, verts: 580, meshes: 2 } },
      },
      {
        socket: 'back', kind: 'cape', nameKo: '룬 문양 망토',
        silhouette: 'angular', material: 'wool', colorHex: '#2c3547', trimColorHex: '#6fd3e7',
        dimensionsM: { width: 0.52, height: 0.95, depth: 0.07 }, curvature: 0.4,
        segments: { desktop: 26, mobile: 13 }, weightKg: 0.8, bulk: 2,
        clearance: 0, requiredClearance: 4,
        parts: [
          { partId: 'cape_cloth', primitive: 'cloth-plane', material: 'wool', tris: 1300 },
          { partId: 'rune_hem', primitive: 'torus-trim', material: 'gemstone', tris: 300 },
        ],
        budget: { desktop: { tris: 1600, verts: 980, meshes: 3 }, mobile: { tris: 800, verts: 540, meshes: 2 } },
      },
    ],
    budget: { desktop: { tris: 5750, verts: 3630, meshes: 10 }, mobile: { tris: 2900, verts: 2000, meshes: 6 } },
  },
  {
    id: 'sanctuary_gold', nameKo: '성소 황금 흉갑', nameEn: 'Sanctuary Golden Cuirass',
    tier: 6, rarity: 'legendary', weightClass: 'heavy',
    stats: { def: 30, mobilityPct: -2 }, emissive: 0.7,
    components: [
      {
        socket: 'torso', kind: 'chestplate', nameKo: '성소 황금 흉갑 본체',
        silhouette: 'ceremonial', material: 'gilded-steel', colorHex: '#d9a93b', trimColorHex: '#fff3c4',
        dimensionsM: { width: 0.52, height: 0.64, depth: 0.36 }, curvature: 0.7,
        segments: { desktop: 40, mobile: 20 }, weightKg: 8.5, bulk: 6,
        clearance: 0, requiredClearance: 0,
        parts: [
          { partId: 'gold_body', primitive: 'rounded-box', material: 'gilded-steel', tris: 2600 },
          { partId: 'gold_ridge', primitive: 'segmented-shell', material: 'gilded-steel', tris: 800 },
          { partId: 'sanctum_gem', primitive: 'gem-inlay', material: 'gemstone', tris: 500 },
        ],
        budget: { desktop: { tris: 3900, verts: 2480, meshes: 5 }, mobile: { tris: 1950, verts: 1350, meshes: 3 } },
      },
      {
        socket: 'shoulders', kind: 'pauldrons', nameKo: '성소 황금 견갑',
        silhouette: 'ceremonial', material: 'gilded-steel', colorHex: '#c99a33', trimColorHex: '#fff3c4',
        dimensionsM: { width: 0.72, height: 0.28, depth: 0.4 }, curvature: 0.7,
        segments: { desktop: 34, mobile: 17 }, weightKg: 3, bulk: 6,
        clearance: 6, requiredClearance: 0,
        parts: [
          { partId: 'left_pauldron', primitive: 'dome-shell', material: 'gilded-steel', tris: 1050 },
          { partId: 'right_pauldron', primitive: 'dome-shell', material: 'gilded-steel', tris: 1050 },
          { partId: 'gold_trim', primitive: 'torus-trim', material: 'brass', tris: 250 },
        ],
        budget: { desktop: { tris: 2350, verts: 1500, meshes: 3 }, mobile: { tris: 1200, verts: 830, meshes: 2 } },
      },
      {
        socket: 'back', kind: 'cape', nameKo: '성소 의전 망토',
        silhouette: 'ceremonial', material: 'wool', colorHex: '#f2e7c9', trimColorHex: '#d9a93b',
        dimensionsM: { width: 0.56, height: 1.05, depth: 0.09 }, curvature: 0.45,
        segments: { desktop: 28, mobile: 14 }, weightKg: 1.4, bulk: 3,
        clearance: 0, requiredClearance: 5,
        parts: [
          { partId: 'cape_cloth', primitive: 'cloth-plane', material: 'wool', tris: 1500 },
          { partId: 'cape_clasp', primitive: 'gem-inlay', material: 'gemstone', tris: 350 },
        ],
        budget: { desktop: { tris: 1850, verts: 1120, meshes: 3 }, mobile: { tris: 950, verts: 620, meshes: 2 } },
      },
    ],
    budget: { desktop: { tris: 8100, verts: 5100, meshes: 11 }, mobile: { tris: 4100, verts: 2800, meshes: 7 } },
  },
];

// ---------- 내부 유틸 (descriptor 스냅샷: getter 호출 없음) ----------

const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const HEX_RE = /^#[0-9a-f]{6}$/i;

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

// 접근자 속성은 읽지 않고 undefined 로, 데이터 속성만 복사한다.
// 순환 참조·커스텀 프로토타입·심볼/비열거 키는 null 로 끊어 거부한다.
// 배열 빈 슬롯(sparse)은 undefined 로 남겨 검증에서 거부한다.
function dataSnapshot(v, seen = new WeakMap()) {
  if (v === null || typeof v !== 'object') return v;
  if (seen.has(v)) return null;
  let proto; let symbols;
  try {
    proto = Object.getPrototypeOf(v);
    symbols = Object.getOwnPropertySymbols(v);
  } catch { return null; }
  if (symbols.length > 0) return null;
  if (Array.isArray(v)) {
    if (proto !== Array.prototype) return null;
    const out = new Array(v.length);
    seen.set(v, out);
    for (let i = 0; i < v.length; i++) {
      let d;
      try { d = Object.getOwnPropertyDescriptor(v, i); } catch { return null; }
      out[i] = d && 'value' in d ? dataSnapshot(d.value, seen) : undefined;
    }
    return out;
  }
  if (proto !== Object.prototype && proto !== null) return null;
  let keys; let names;
  try { keys = Object.keys(v); names = Object.getOwnPropertyNames(v); } catch { return null; }
  if (names.length !== keys.length) return null; // 숨은(비열거) 키 변조 거부
  const out = {};
  seen.set(v, out);
  for (const k of keys) {
    let d;
    try { d = Object.getOwnPropertyDescriptor(v, k); } catch { return null; }
    Object.defineProperty(out, k, {
      value: d && 'value' in d ? dataSnapshot(d.value, seen) : undefined,
      enumerable: true, writable: true, configurable: true,
    });
  }
  return out;
}

function deepFreeze(v) {
  if (v !== null && typeof v === 'object') {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}

function cloneFrozen(v) {
  return deepFreeze(dataSnapshot(v));
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function isFiniteIn(v, min, max) {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

function isIntIn(v, min, max) {
  return Number.isInteger(v) && v >= min && v <= max;
}

function checkKeys(obj, allowed, prefix, errors) {
  for (const k of Object.keys(obj)) {
    if (BAD_KEYS.has(k)) errors.push(`${prefix}:bad-key:${k}`);
    else if (!allowed.includes(k)) errors.push(`${prefix}:unknown-key:${k}`);
  }
  for (const k of allowed) {
    if (!Object.hasOwn(obj, k)) errors.push(`${prefix}:missing-key:${k}`);
  }
}

const L = ARMOR_SHAPE_LIMITS;

// 예산 1묶음 검증. cap 은 {desktop:{...}, mobile:{...}} 상한.
function validateBudget(b, cap, prefix, errors) {
  if (!isPlainObject(b) || !isPlainObject(b.desktop) || !isPlainObject(b.mobile)) {
    errors.push(`${prefix}:invalid`);
    return;
  }
  checkKeys(b, ['desktop', 'mobile'], prefix, errors);
  for (const tierName of ['desktop', 'mobile']) {
    checkKeys(b[tierName], ['tris', 'verts', 'meshes'], `${prefix}.${tierName}`, errors);
    for (const k of ['tris', 'verts', 'meshes']) {
      if (!isIntIn(b[tierName][k], 1, cap[tierName][k])) {
        errors.push(`${prefix}.${tierName}.${k}:over-cap-or-invalid`);
      }
    }
  }
  for (const k of ['tris', 'verts', 'meshes']) {
    if (Number.isInteger(b.desktop[k]) && Number.isInteger(b.mobile[k])
      && b.mobile[k] > b.desktop[k]) errors.push(`${prefix}:mobile-over-desktop:${k}`);
  }
}

const COMPONENT_CAPS = Object.freeze({
  desktop: { tris: L.componentDesktopTris, verts: L.componentDesktopVerts, meshes: L.componentDesktopMeshes },
  mobile: { tris: L.componentMobileTris, verts: L.componentMobileVerts, meshes: L.componentMobileMeshes },
});
const TOTAL_CAPS = Object.freeze({
  desktop: { tris: L.totalDesktopTris, verts: L.totalDesktopVerts, meshes: L.totalDesktopMeshes },
  mobile: { tris: L.totalMobileTris, verts: L.totalMobileVerts, meshes: L.totalMobileMeshes },
});

const ARMOR_KEYS = [
  'id', 'nameKo', 'nameEn', 'tier', 'rarity', 'weightClass',
  'stats', 'emissive', 'components', 'budget',
];
const COMPONENT_KEYS = [
  'socket', 'kind', 'nameKo', 'silhouette', 'material', 'colorHex',
  'trimColorHex', 'dimensionsM', 'curvature', 'segments', 'weightKg',
  'bulk', 'clearance', 'requiredClearance', 'parts', 'budget',
];

// 갑옷 1종 검증. 입력은 스냅샷으로만 읽는다. 반환 {ok, errors}.
export function validateArmorShape(raw) {
  const errors = [];
  const armor = dataSnapshot(raw);
  if (!isPlainObject(armor)) return { ok: false, errors: ['armor:not-plain-object'] };
  checkKeys(armor, ARMOR_KEYS, 'armor', errors);

  if (!isNonEmptyString(armor.id)) errors.push('id:invalid');
  if (!isNonEmptyString(armor.nameKo)) errors.push('nameKo:invalid');
  if (!isNonEmptyString(armor.nameEn)) errors.push('nameEn:invalid');
  if (!isIntIn(armor.tier, 1, L.tierMax)) errors.push('tier:invalid');
  if (!RARITIES.includes(armor.rarity)) errors.push('rarity:unknown');
  if (!WEIGHT_CLASSES.includes(armor.weightClass)) errors.push('weightClass:unknown');
  if (!isFiniteIn(armor.emissive, 0, L.emissiveMax)) errors.push('emissive:invalid');

  if (!isPlainObject(armor.stats)) {
    errors.push('stats:invalid');
  } else {
    checkKeys(armor.stats, ['def', 'mobilityPct'], 'stats', errors);
    if (!isFiniteIn(armor.stats.def, 0, L.defMax)) errors.push('stats.def:invalid');
    if (!isFiniteIn(armor.stats.mobilityPct, L.mobilityPctMin, L.mobilityPctMax)) {
      errors.push('stats.mobilityPct:invalid');
    }
  }

  // 파츠(컴포넌트) 3종: 소켓 순서 고정, partId 는 갑옷 전체에서 유일.
  const compSums = {
    desktop: { tris: 0, verts: 0, meshes: 0 },
    mobile: { tris: 0, verts: 0, meshes: 0 },
  };
  let sumsComplete = true;
  if (!Array.isArray(armor.components) || armor.components.length !== 3) {
    errors.push('components:not-3');
    sumsComplete = false;
  } else {
    const seenPartIds = new Set();
    for (let i = 0; i < 3; i++) {
      const c = armor.components[i];
      const wantSocket = SOCKET_ORDER[i];
      if (!isPlainObject(c)) { errors.push(`components:bad-entry-${i}`); sumsComplete = false; continue; }
      checkKeys(c, COMPONENT_KEYS, `components[${i}]`, errors);
      if (c.socket !== wantSocket) errors.push(`components[${i}]:socket-mismatch:${wantSocket}`);
      if (c.kind !== ARMOR_SOCKETS[wantSocket].componentKind) {
        errors.push(`components[${i}]:kind-mismatch-for-socket`);
      }
      if (!isNonEmptyString(c.nameKo)) errors.push(`components[${i}]:nameKo-invalid`);
      if (!SILHOUETTES.includes(c.silhouette)) errors.push(`components[${i}]:silhouette-unknown`);
      if (!MATERIALS.includes(c.material)) errors.push(`components[${i}]:material-unknown`);
      if (typeof c.colorHex !== 'string' || !HEX_RE.test(c.colorHex)) {
        errors.push(`components[${i}]:colorHex-invalid`);
      }
      if (typeof c.trimColorHex !== 'string' || !HEX_RE.test(c.trimColorHex)) {
        errors.push(`components[${i}]:trimColorHex-invalid`);
      }
      if (!isPlainObject(c.dimensionsM)) {
        errors.push(`components[${i}].dimensionsM:invalid`);
      } else {
        checkKeys(c.dimensionsM, ['width', 'height', 'depth'], `components[${i}].dimensionsM`, errors);
        for (const k of ['width', 'height', 'depth']) {
          if (!isFiniteIn(c.dimensionsM[k], 0.01, L.dimensionMaxM)) {
            errors.push(`components[${i}].dimensionsM.${k}:invalid`);
          }
        }
      }
      if (!isFiniteIn(c.curvature, 0, 1)) errors.push(`components[${i}]:curvature-invalid`);
      if (!isPlainObject(c.segments)) {
        errors.push(`components[${i}].segments:invalid`);
      } else {
        checkKeys(c.segments, ['desktop', 'mobile'], `components[${i}].segments`, errors);
        if (!isIntIn(c.segments.desktop, 3, 128)) errors.push(`components[${i}].segments.desktop:invalid`);
        if (!isIntIn(c.segments.mobile, 3, 128)) errors.push(`components[${i}].segments.mobile:invalid`);
        if (Number.isInteger(c.segments.desktop) && Number.isInteger(c.segments.mobile)
          && c.segments.mobile > c.segments.desktop) {
          errors.push(`components[${i}].segments:mobile-over-desktop`);
        }
      }
      if (!isFiniteIn(c.weightKg, 0.01, L.weightKgMax)) errors.push(`components[${i}]:weightKg-invalid`);
      if (!isIntIn(c.bulk, 0, L.bulkMax)) errors.push(`components[${i}]:bulk-invalid`);
      if (!isIntIn(c.clearance, 0, L.clearanceMax)) errors.push(`components[${i}]:clearance-invalid`);
      if (!isIntIn(c.requiredClearance, 0, L.clearanceMax)) {
        errors.push(`components[${i}]:requiredClearance-invalid`);
      }
      // 여유 필드는 소켓 역할대로만: 견갑=clearance, 망토=requiredClearance.
      if (wantSocket !== 'shoulders' && c.clearance !== 0) {
        errors.push(`components[${i}]:clearance-only-on-shoulders`);
      }
      if (wantSocket !== 'back' && c.requiredClearance !== 0) {
        errors.push(`components[${i}]:requiredClearance-only-on-back`);
      }

      // 세부 파츠: 밀집 배열, 중복 금지, tris 합 = 컴포넌트 desktop tris.
      let partsTris = 0;
      if (!Array.isArray(c.parts) || c.parts.length === 0 || c.parts.length > 8) {
        errors.push(`components[${i}].parts:invalid`);
        sumsComplete = false;
      } else {
        for (let j = 0; j < c.parts.length; j++) {
          const p = c.parts[j];
          if (!isPlainObject(p)) { errors.push(`components[${i}].parts:bad-entry-${j}`); continue; }
          checkKeys(p, ['partId', 'primitive', 'material', 'tris'], `components[${i}].parts[${j}]`, errors);
          if (!isNonEmptyString(p.partId)) errors.push(`components[${i}].parts[${j}]:partId-invalid`);
          else if (seenPartIds.has(p.partId)) errors.push(`parts:duplicate:${p.partId}`);
          else seenPartIds.add(p.partId);
          if (!PRIMITIVES.includes(p.primitive)) errors.push(`components[${i}].parts[${j}]:primitive-unknown`);
          if (!MATERIALS.includes(p.material)) errors.push(`components[${i}].parts[${j}]:material-unknown`);
          if (!isIntIn(p.tris, 1, L.componentDesktopTris)) errors.push(`components[${i}].parts[${j}]:tris-invalid`);
          else partsTris += p.tris;
        }
      }

      validateBudget(c.budget, COMPONENT_CAPS, `components[${i}].budget`, errors);
      if (isPlainObject(c.budget) && isPlainObject(c.budget.desktop)
        && Number.isInteger(c.budget.desktop.tris) && partsTris > 0
        && partsTris !== c.budget.desktop.tris) {
        errors.push(`components[${i}]:parts-tris-mismatch`);
      }
      for (const tierName of ['desktop', 'mobile']) {
        for (const k of ['tris', 'verts', 'meshes']) {
          const v = isPlainObject(c.budget) && isPlainObject(c.budget[tierName])
            ? c.budget[tierName][k] : undefined;
          if (Number.isInteger(v)) compSums[tierName][k] += v;
          else sumsComplete = false;
        }
      }
    }
    // 세트 내부 정합: 견갑 여유 >= 망토 요구 여유.
    const shoulders = armor.components[1];
    const back = armor.components[2];
    if (isPlainObject(shoulders) && isPlainObject(back)
      && Number.isInteger(shoulders.clearance) && Number.isInteger(back.requiredClearance)
      && shoulders.clearance < back.requiredClearance) {
      errors.push('components:cape-clearance-insufficient-in-set');
    }
  }

  // 총예산: 상한 + 모바일<=데스크톱 + 컴포넌트 합과 정확히 일치(변조 거부).
  validateBudget(armor.budget, TOTAL_CAPS, 'budget', errors);
  if (sumsComplete && isPlainObject(armor.budget)) {
    for (const tierName of ['desktop', 'mobile']) {
      for (const k of ['tris', 'verts', 'meshes']) {
        if (isPlainObject(armor.budget[tierName])
          && armor.budget[tierName][k] !== compSums[tierName][k]) {
          errors.push(`budget:total-mismatch:${tierName}.${k}`);
        }
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

// 카탈로그 검증: 정확히 6종, 중복 id/이름, tier 1..6 각 1종.
export function validateCatalog(raw) {
  const errors = [];
  const list = dataSnapshot(raw);
  if (!Array.isArray(list)) return { ok: false, errors: ['catalog:not-array'] };
  const ids = new Set();
  const namesKo = new Set();
  const tiers = new Set();
  for (let i = 0; i < list.length; i++) {
    const armor = list[i];
    if (!isPlainObject(armor)) { errors.push(`catalog:bad-entry-${i}`); continue; }
    const r = validateArmorShape(armor);
    for (const e of r.errors) errors.push(`catalog[${i}]:${e}`);
    if (isNonEmptyString(armor.id)) {
      if (ids.has(armor.id)) errors.push(`catalog:duplicate-id:${armor.id}`);
      ids.add(armor.id);
    }
    if (isNonEmptyString(armor.nameKo)) {
      if (namesKo.has(armor.nameKo)) errors.push(`catalog:duplicate-nameKo:${armor.nameKo}`);
      namesKo.add(armor.nameKo);
    }
    if (Number.isInteger(armor.tier)) {
      if (tiers.has(armor.tier)) errors.push(`catalog:duplicate-tier:${armor.tier}`);
      tiers.add(armor.tier);
    }
  }
  if (list.length !== 6) errors.push(`catalog:count-not-6:${list.length}`);
  for (let t = 1; t <= 6; t++) if (!tiers.has(t)) errors.push(`catalog:tier-missing:${t}`);
  return { ok: errors.length === 0, errors };
}

const BY_ID = new Map(ARMOR_DEFS.map((d) => [d.id, d]));

export function listArmorShapes() {
  return cloneFrozen(ARMOR_DEFS);
}

export function getArmorShape(id) {
  if (!isNonEmptyString(id) || !BY_ID.has(id)) return null;
  return cloneFrozen(BY_ID.get(id));
}

export function getComponent(armorId, socket) {
  if (!isNonEmptyString(armorId) || !BY_ID.has(armorId)) return null;
  if (!SOCKET_ORDER.includes(socket)) return null;
  const def = BY_ID.get(armorId);
  return cloneFrozen(def.components[SOCKET_ORDER.indexOf(socket)]);
}

// 흉갑+견갑+망토 조합 검증. 입력 {torso, shoulders, back} 각 값은 갑옷 id
// (서로 다른 갑옷 파츠 혼합 허용). 규칙(테스트 가설):
// - 세 소켓 정확히 하나씩, 미지 id/오염 키/접근자 거부
// - tier 격차 <= combinationTierGapMax
// - 흉갑/견갑 무게 등급 격차 <= combinationWeightClassGapMax
// - 견갑 clearance >= 망토 requiredClearance (망토 걸림 방지)
export function validateArmorCombination(raw) {
  const errors = [];
  const combo = dataSnapshot(raw);
  if (!isPlainObject(combo)) return { ok: false, errors: ['combination:not-plain-object'] };
  checkKeys(combo, [...SOCKET_ORDER], 'combination', errors);

  const picked = {};
  for (const socket of SOCKET_ORDER) {
    const id = combo[socket];
    if (!isNonEmptyString(id)) { errors.push(`combination.${socket}:invalid-id`); continue; }
    const def = BY_ID.get(id);
    if (!def) { errors.push(`combination.${socket}:unknown-armor:${id}`); continue; }
    picked[socket] = def;
  }
  if (Object.keys(picked).length !== 3) return { ok: false, errors };

  const tiers = SOCKET_ORDER.map((s) => picked[s].tier);
  if (Math.max(...tiers) - Math.min(...tiers) > L.combinationTierGapMax) {
    errors.push('combination:tier-gap-too-large');
  }
  const classRank = (def) => WEIGHT_CLASSES.indexOf(def.weightClass);
  if (Math.abs(classRank(picked.torso) - classRank(picked.shoulders))
    > L.combinationWeightClassGapMax) {
    errors.push('combination:weight-class-gap-too-large');
  }
  const shouldersComp = picked.shoulders.components[1];
  const backComp = picked.back.components[2];
  if (shouldersComp.clearance < backComp.requiredClearance) {
    errors.push('combination:cape-clearance-insufficient');
  }

  const setComplete = combo.torso === combo.shoulders && combo.shoulders === combo.back;
  return { ok: errors.length === 0, errors, setComplete };
}

// 조합 계획: 검증 통과 시 소켓별 파츠와 합산 예산/무게, 아니면 null.
export function planArmorCombination(raw) {
  const v = validateArmorCombination(raw);
  if (!v.ok) return null;
  const combo = dataSnapshot(raw);
  const totals = {
    desktop: { tris: 0, verts: 0, meshes: 0 },
    mobile: { tris: 0, verts: 0, meshes: 0 },
  };
  let totalWeightKg = 0;
  const plan = SOCKET_ORDER.map((socket, i) => {
    const def = BY_ID.get(combo[socket]);
    const comp = def.components[i];
    for (const tierName of ['desktop', 'mobile']) {
      for (const k of ['tris', 'verts', 'meshes']) totals[tierName][k] += comp.budget[tierName][k];
    }
    totalWeightKg += comp.weightKg;
    return {
      socket, socketNameKo: ARMOR_SOCKETS[socket].nameKo,
      armorId: def.id, armorNameKo: def.nameKo,
      component: dataSnapshot(comp),
    };
  });
  return cloneFrozen({
    combination: { torso: combo.torso, shoulders: combo.shoulders, back: combo.back },
    setComplete: v.setComplete,
    plan,
    totals,
    totalWeightKg: Math.round(totalWeightKg * 10) / 10,
  });
}
