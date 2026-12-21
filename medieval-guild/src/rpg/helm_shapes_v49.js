// helm_shapes_v49.js — QQQ1 투구 3D 모양 6종 (순수 데이터 + 검증/계획)
// 배정: PR#1 7915276194. 로컬 제작 전용 모듈.
// 순수 ES module: DOM 없음, 난수 없음, 외부 의존성 없음.
// 모든 입력은 descriptor 스냅샷으로 fail-closed 검증한다:
//   - accessor(getter/setter) 디스크립터는 실행하지 않고 거부
//   - sparse 배열, 심볼 키, 비열거 키, 프로토타입 키, 순환 참조 거부
//   - 거대/비유한 수치, 중복 id, 총합 불일치 등 변조 거부

export const VERIFICATION_LEVELS = deepFreeze([
  { id: 'descriptor_snapshot', labelKo: '디스크립터 스냅샷(게터 미실행)' },
  { id: 'schema', labelKo: '스키마·어휘 검증' },
  { id: 'geometry_budget', labelKo: '파츠 삼각형 총합 검증' },
  { id: 'mobile_budget', labelKo: '모바일 예산(데스크톱 이하) 검증' },
  { id: 'catalog_integrity', labelKo: '카탈로그 무결성(6종·순서·변조) 검증' },
]);

export const NUMERIC_HYPOTHESIS_STATUS = 'unverified-hypothesis';
export const NUMERIC_HYPOTHESIS_LABEL_KO = '숫자 테스트 가설(미검증 — 실측 전 확정 수치 아님)';

export const HELM_SOCKET_V49 = 'head';

export const HELM_GRADES_V49 = deepFreeze([
  { id: 'common', labelKo: '일반', rank: 1 },
  { id: 'uncommon', labelKo: '고급', rank: 2 },
  { id: 'rare', labelKo: '희귀', rank: 3 },
  { id: 'epic', labelKo: '영웅', rank: 4 },
  { id: 'legendary', labelKo: '전설', rank: 5 },
]);

export const HELM_JOBS_V49 = deepFreeze([
  { id: 'warrior', labelKo: '전사' },
  { id: 'paladin', labelKo: '성기사' },
  { id: 'barbarian', labelKo: '야만전사' },
  { id: 'rogue', labelKo: '도적' },
  { id: 'ranger', labelKo: '레인저' },
  { id: 'mage', labelKo: '마법사' },
  { id: 'cleric', labelKo: '성직자' },
]);

export const HELM_MATERIALS_V49 = deepFreeze([
  { id: 'leather', labelKo: '가죽', roughness: 0.82, metalness: 0.0, baseColorHex: '#7A4A2B' },
  { id: 'cloth', labelKo: '천 안감', roughness: 0.95, metalness: 0.0, baseColorHex: '#5B5148' },
  { id: 'iron', labelKo: '철', roughness: 0.55, metalness: 0.85, baseColorHex: '#6E7278' },
  { id: 'steel', labelKo: '강철', roughness: 0.38, metalness: 0.92, baseColorHex: '#9AA3AD' },
  { id: 'bronze', labelKo: '청동', roughness: 0.45, metalness: 0.88, baseColorHex: '#A9743F' },
  { id: 'horn', labelKo: '뿔', roughness: 0.7, metalness: 0.0, baseColorHex: '#D8C7A3' },
  { id: 'fur', labelKo: '모피', roughness: 1.0, metalness: 0.0, baseColorHex: '#4A3826' },
  { id: 'silver', labelKo: '은', roughness: 0.28, metalness: 0.95, baseColorHex: '#C9CDD3' },
  { id: 'gold', labelKo: '금', roughness: 0.3, metalness: 0.95, baseColorHex: '#D4AF37' },
  { id: 'rune_stone', labelKo: '룬석', roughness: 0.6, metalness: 0.1, baseColorHex: '#3E6B7A' },
  { id: 'gem_ruby', labelKo: '루비', roughness: 0.15, metalness: 0.0, baseColorHex: '#B3122E' },
  { id: 'gem_sapphire', labelKo: '사파이어', roughness: 0.15, metalness: 0.0, baseColorHex: '#1D4FA3' },
]);

export const HELM_PART_ROLES_V49 = deepFreeze([
  'shell', 'lining', 'strap', 'band', 'brim', 'nose_guard', 'horn',
  'visor', 'crest', 'cheek_guard', 'neck_guard', 'rune_inlay', 'gem',
  'crown_point',
]);

export const HELM_GEOMETRIES_V49 = deepFreeze([
  'curved_plate', 'cylinder', 'sphere_half', 'disc', 'cone', 'box',
  'torus', 'spike', 'faceted_gem',
]);

export const HELM_SILHOUETTES_V49 = deepFreeze([
  'hood', 'pot', 'horned', 'visored', 'circlet', 'crown',
]);

// triangles 는 quantity 를 포함한 파츠 전체 총합이다.
export const HELM_SHAPES_V49 = deepFreeze([
  {
    id: 'leather_hood', labelKo: '가죽 두건', grade: 'common',
    socket: 'head', silhouette: 'hood',
    anchorMm: { x: 0, y: 18, z: -4 }, scale: { x: 1, y: 1, z: 1 },
    coveragePercent: { head: 85, face: 20, neck: 40 },
    numericHypothesis: {
      defenseScore: 12, weightGrams: 420, mobilityPenaltyPercent: 2,
      status: NUMERIC_HYPOTHESIS_STATUS, labelKo: NUMERIC_HYPOTHESIS_LABEL_KO,
    },
    jobAffinity: [
      { job: 'rogue', score: 90 }, { job: 'ranger', score: 85 },
      { job: 'mage', score: 60 }, { job: 'warrior', score: 55 },
    ],
    materialIds: ['leather', 'cloth'],
    parts: [
      { id: 'hood_shell', labelKo: '두건 본체', role: 'shell', geometry: 'curved_plate', material: 'leather', quantity: 1, triangles: { desktop: 320, mobile: 180 }, sizeMm: { x: 210, y: 240, z: 230 }, offsetMm: { x: 0, y: 10, z: -6 }, rotationDeg: { x: 4, y: 0, z: 0 } },
      { id: 'hood_lining', labelKo: '천 안감', role: 'lining', geometry: 'curved_plate', material: 'cloth', quantity: 1, triangles: { desktop: 120, mobile: 64 }, sizeMm: { x: 196, y: 226, z: 216 }, offsetMm: { x: 0, y: 8, z: -4 }, rotationDeg: { x: 4, y: 0, z: 0 } },
      { id: 'chin_strap', labelKo: '턱끈', role: 'strap', geometry: 'box', material: 'leather', quantity: 1, triangles: { desktop: 48, mobile: 24 }, sizeMm: { x: 150, y: 18, z: 12 }, offsetMm: { x: 0, y: -92, z: 58 }, rotationDeg: { x: 18, y: 0, z: 0 } },
      { id: 'brow_band', labelKo: '이마 띠', role: 'band', geometry: 'torus', material: 'leather', quantity: 1, triangles: { desktop: 64, mobile: 32 }, sizeMm: { x: 204, y: 26, z: 222 }, offsetMm: { x: 0, y: 52, z: 0 }, rotationDeg: { x: 90, y: 0, z: 0 } },
    ],
    lod: {
      desktop: { triangleBudget: 552, maxParts: 4 },
      mobile: { triangleBudget: 300, maxParts: 4 },
    },
  },
  {
    id: 'iron_pot_helm', labelKo: '철제 냄비투구', grade: 'uncommon',
    socket: 'head', silhouette: 'pot',
    anchorMm: { x: 0, y: 22, z: 0 }, scale: { x: 1, y: 1, z: 1 },
    coveragePercent: { head: 95, face: 55, neck: 30 },
    numericHypothesis: {
      defenseScore: 28, weightGrams: 2400, mobilityPenaltyPercent: 6,
      status: NUMERIC_HYPOTHESIS_STATUS, labelKo: NUMERIC_HYPOTHESIS_LABEL_KO,
    },
    jobAffinity: [
      { job: 'warrior', score: 85 }, { job: 'paladin', score: 70 },
      { job: 'barbarian', score: 65 },
    ],
    materialIds: ['iron', 'steel'],
    parts: [
      { id: 'pot_shell', labelKo: '냄비 본체', role: 'shell', geometry: 'cylinder', material: 'iron', quantity: 1, triangles: { desktop: 480, mobile: 240 }, sizeMm: { x: 226, y: 210, z: 238 }, offsetMm: { x: 0, y: 26, z: 0 }, rotationDeg: { x: 0, y: 0, z: 0 } },
      { id: 'pot_brim', labelKo: '챙', role: 'brim', geometry: 'disc', material: 'iron', quantity: 1, triangles: { desktop: 160, mobile: 80 }, sizeMm: { x: 300, y: 10, z: 312 }, offsetMm: { x: 0, y: -64, z: 0 }, rotationDeg: { x: 0, y: 0, z: 0 } },
      { id: 'nose_guard', labelKo: '코 가리개', role: 'nose_guard', geometry: 'box', material: 'iron', quantity: 1, triangles: { desktop: 72, mobile: 36 }, sizeMm: { x: 34, y: 96, z: 8 }, offsetMm: { x: 0, y: -58, z: 118 }, rotationDeg: { x: 6, y: 0, z: 0 } },
      { id: 'rivet_band', labelKo: '리벳 띠', role: 'band', geometry: 'torus', material: 'steel', quantity: 1, triangles: { desktop: 96, mobile: 48 }, sizeMm: { x: 232, y: 22, z: 244 }, offsetMm: { x: 0, y: -44, z: 0 }, rotationDeg: { x: 90, y: 0, z: 0 } },
    ],
    lod: {
      desktop: { triangleBudget: 808, maxParts: 4 },
      mobile: { triangleBudget: 404, maxParts: 4 },
    },
  },
  {
    id: 'viking_horn_helm', labelKo: '바이킹 뿔투구', grade: 'rare',
    socket: 'head', silhouette: 'horned',
    anchorMm: { x: 0, y: 20, z: 0 }, scale: { x: 1, y: 1, z: 1 },
    coveragePercent: { head: 90, face: 35, neck: 25 },
    numericHypothesis: {
      defenseScore: 34, weightGrams: 3100, mobilityPenaltyPercent: 7,
      status: NUMERIC_HYPOTHESIS_STATUS, labelKo: NUMERIC_HYPOTHESIS_LABEL_KO,
    },
    jobAffinity: [
      { job: 'barbarian', score: 95 }, { job: 'warrior', score: 80 },
      { job: 'ranger', score: 60 },
    ],
    materialIds: ['iron', 'horn', 'fur', 'steel'],
    parts: [
      { id: 'cap_shell', labelKo: '캡 본체', role: 'shell', geometry: 'sphere_half', material: 'iron', quantity: 1, triangles: { desktop: 520, mobile: 260 }, sizeMm: { x: 224, y: 180, z: 236 }, offsetMm: { x: 0, y: 34, z: 0 }, rotationDeg: { x: 0, y: 0, z: 0 } },
      { id: 'left_horn', labelKo: '왼 뿔', role: 'horn', geometry: 'cone', material: 'horn', quantity: 1, triangles: { desktop: 180, mobile: 90 }, sizeMm: { x: 64, y: 210, z: 64 }, offsetMm: { x: -148, y: 78, z: 0 }, rotationDeg: { x: 0, y: 0, z: 38 } },
      { id: 'right_horn', labelKo: '오른 뿔', role: 'horn', geometry: 'cone', material: 'horn', quantity: 1, triangles: { desktop: 180, mobile: 90 }, sizeMm: { x: 64, y: 210, z: 64 }, offsetMm: { x: 148, y: 78, z: 0 }, rotationDeg: { x: 0, y: 0, z: -38 } },
      { id: 'fur_trim', labelKo: '모피 테두리', role: 'band', geometry: 'torus', material: 'fur', quantity: 1, triangles: { desktop: 128, mobile: 64 }, sizeMm: { x: 232, y: 34, z: 244 }, offsetMm: { x: 0, y: -38, z: 0 }, rotationDeg: { x: 90, y: 0, z: 0 } },
      { id: 'nasal_guard', labelKo: '코 가리개', role: 'nose_guard', geometry: 'box', material: 'steel', quantity: 1, triangles: { desktop: 80, mobile: 40 }, sizeMm: { x: 36, y: 104, z: 8 }, offsetMm: { x: 0, y: -52, z: 116 }, rotationDeg: { x: 5, y: 0, z: 0 } },
    ],
    lod: {
      desktop: { triangleBudget: 1088, maxParts: 5 },
      mobile: { triangleBudget: 544, maxParts: 5 },
    },
  },
  {
    id: 'sanctuary_visor_helm', labelKo: '성소 바이저 헬름', grade: 'epic',
    socket: 'head', silhouette: 'visored',
    anchorMm: { x: 0, y: 24, z: 2 }, scale: { x: 1, y: 1, z: 1 },
    coveragePercent: { head: 100, face: 90, neck: 70 },
    numericHypothesis: {
      defenseScore: 52, weightGrams: 5200, mobilityPenaltyPercent: 14,
      status: NUMERIC_HYPOTHESIS_STATUS, labelKo: NUMERIC_HYPOTHESIS_LABEL_KO,
    },
    jobAffinity: [
      { job: 'paladin', score: 95 }, { job: 'warrior', score: 85 },
      { job: 'cleric', score: 75 },
    ],
    materialIds: ['steel', 'bronze'],
    parts: [
      { id: 'great_shell', labelKo: '본체', role: 'shell', geometry: 'cylinder', material: 'steel', quantity: 1, triangles: { desktop: 720, mobile: 360 }, sizeMm: { x: 232, y: 280, z: 248 }, offsetMm: { x: 0, y: 8, z: 0 }, rotationDeg: { x: 0, y: 0, z: 0 } },
      { id: 'visor', labelKo: '바이저', role: 'visor', geometry: 'curved_plate', material: 'steel', quantity: 1, triangles: { desktop: 320, mobile: 160 }, sizeMm: { x: 190, y: 130, z: 60 }, offsetMm: { x: 0, y: -6, z: 112 }, rotationDeg: { x: 8, y: 0, z: 0 } },
      { id: 'cross_crest', labelKo: '십자 장식', role: 'crest', geometry: 'box', material: 'bronze', quantity: 1, triangles: { desktop: 144, mobile: 72 }, sizeMm: { x: 26, y: 150, z: 120 }, offsetMm: { x: 0, y: 168, z: 0 }, rotationDeg: { x: 0, y: 0, z: 0 } },
      { id: 'cheek_left', labelKo: '왼 볼 가리개', role: 'cheek_guard', geometry: 'curved_plate', material: 'steel', quantity: 1, triangles: { desktop: 128, mobile: 64 }, sizeMm: { x: 24, y: 140, z: 150 }, offsetMm: { x: -112, y: -58, z: 18 }, rotationDeg: { x: 0, y: -10, z: 0 } },
      { id: 'cheek_right', labelKo: '오른 볼 가리개', role: 'cheek_guard', geometry: 'curved_plate', material: 'steel', quantity: 1, triangles: { desktop: 128, mobile: 64 }, sizeMm: { x: 24, y: 140, z: 150 }, offsetMm: { x: 112, y: -58, z: 18 }, rotationDeg: { x: 0, y: 10, z: 0 } },
      { id: 'neck_guard', labelKo: '목 가리개', role: 'neck_guard', geometry: 'curved_plate', material: 'steel', quantity: 1, triangles: { desktop: 160, mobile: 80 }, sizeMm: { x: 220, y: 110, z: 60 }, offsetMm: { x: 0, y: -128, z: -86 }, rotationDeg: { x: -14, y: 0, z: 0 } },
    ],
    lod: {
      desktop: { triangleBudget: 1600, maxParts: 6 },
      mobile: { triangleBudget: 800, maxParts: 6 },
    },
  },
  {
    id: 'rune_circlet', labelKo: '룬 서클릿', grade: 'rare',
    socket: 'head', silhouette: 'circlet',
    anchorMm: { x: 0, y: 62, z: 4 }, scale: { x: 1, y: 1, z: 1 },
    coveragePercent: { head: 30, face: 0, neck: 0 },
    numericHypothesis: {
      defenseScore: 18, weightGrams: 280, mobilityPenaltyPercent: 0,
      status: NUMERIC_HYPOTHESIS_STATUS, labelKo: NUMERIC_HYPOTHESIS_LABEL_KO,
    },
    jobAffinity: [
      { job: 'mage', score: 95 }, { job: 'cleric', score: 80 },
      { job: 'rogue', score: 65 },
    ],
    materialIds: ['silver', 'rune_stone', 'gem_sapphire'],
    parts: [
      { id: 'circlet_band', labelKo: '서클릿 띠', role: 'band', geometry: 'torus', material: 'silver', quantity: 1, triangles: { desktop: 256, mobile: 128 }, sizeMm: { x: 206, y: 22, z: 222 }, offsetMm: { x: 0, y: 0, z: 0 }, rotationDeg: { x: 90, y: 0, z: 0 } },
      { id: 'rune_inlays', labelKo: '룬 상감', role: 'rune_inlay', geometry: 'box', material: 'rune_stone', quantity: 6, triangles: { desktop: 96, mobile: 48 }, sizeMm: { x: 18, y: 14, z: 6 }, offsetMm: { x: 0, y: 0, z: 110 }, rotationDeg: { x: 0, y: 0, z: 0 } },
      { id: 'center_gem', labelKo: '중심 보석', role: 'gem', geometry: 'faceted_gem', material: 'gem_sapphire', quantity: 1, triangles: { desktop: 80, mobile: 40 }, sizeMm: { x: 30, y: 40, z: 16 }, offsetMm: { x: 0, y: -8, z: 114 }, rotationDeg: { x: 0, y: 0, z: 0 } },
      { id: 'side_chains', labelKo: '옆 사슬', role: 'strap', geometry: 'torus', material: 'silver', quantity: 2, triangles: { desktop: 64, mobile: 32 }, sizeMm: { x: 12, y: 86, z: 12 }, offsetMm: { x: -102, y: -46, z: 10 }, rotationDeg: { x: 0, y: 0, z: 6 } },
    ],
    lod: {
      desktop: { triangleBudget: 496, maxParts: 4 },
      mobile: { triangleBudget: 248, maxParts: 4 },
    },
  },
  {
    id: 'legendary_crown', labelKo: '전설 왕관', grade: 'legendary',
    socket: 'head', silhouette: 'crown',
    anchorMm: { x: 0, y: 66, z: 0 }, scale: { x: 1, y: 1, z: 1 },
    coveragePercent: { head: 45, face: 0, neck: 0 },
    numericHypothesis: {
      defenseScore: 40, weightGrams: 1800, mobilityPenaltyPercent: 3,
      status: NUMERIC_HYPOTHESIS_STATUS, labelKo: NUMERIC_HYPOTHESIS_LABEL_KO,
    },
    jobAffinity: [
      { job: 'paladin', score: 90 }, { job: 'mage', score: 85 },
      { job: 'warrior', score: 80 }, { job: 'cleric', score: 70 },
    ],
    materialIds: ['gold', 'gem_ruby', 'gem_sapphire', 'cloth'],
    parts: [
      { id: 'crown_band', labelKo: '왕관 띠', role: 'band', geometry: 'cylinder', material: 'gold', quantity: 1, triangles: { desktop: 384, mobile: 192 }, sizeMm: { x: 214, y: 74, z: 230 }, offsetMm: { x: 0, y: 0, z: 0 }, rotationDeg: { x: 0, y: 0, z: 0 } },
      { id: 'crown_points', labelKo: '왕관 첨탑', role: 'crown_point', geometry: 'spike', material: 'gold', quantity: 5, triangles: { desktop: 300, mobile: 150 }, sizeMm: { x: 42, y: 118, z: 20 }, offsetMm: { x: 0, y: 88, z: 104 }, rotationDeg: { x: 0, y: 0, z: 0 } },
      { id: 'ruby_gems', labelKo: '루비', role: 'gem', geometry: 'faceted_gem', material: 'gem_ruby', quantity: 3, triangles: { desktop: 160, mobile: 80 }, sizeMm: { x: 28, y: 36, z: 14 }, offsetMm: { x: 0, y: 2, z: 116 }, rotationDeg: { x: 0, y: 0, z: 0 } },
      { id: 'sapphire_gems', labelKo: '사파이어', role: 'gem', geometry: 'faceted_gem', material: 'gem_sapphire', quantity: 4, triangles: { desktop: 128, mobile: 64 }, sizeMm: { x: 22, y: 28, z: 12 }, offsetMm: { x: 64, y: 2, z: 98 }, rotationDeg: { x: 0, y: 32, z: 0 } },
      { id: 'inner_lining', labelKo: '안감', role: 'lining', geometry: 'cylinder', material: 'cloth', quantity: 1, triangles: { desktop: 96, mobile: 48 }, sizeMm: { x: 200, y: 62, z: 216 }, offsetMm: { x: 0, y: -4, z: 0 }, rotationDeg: { x: 0, y: 0, z: 0 } },
    ],
    lod: {
      desktop: { triangleBudget: 1068, maxParts: 5 },
      mobile: { triangleBudget: 534, maxParts: 5 },
    },
  },
]);

const GRADE_IDS = new Set(HELM_GRADES_V49.map((g) => g.id));
const JOB_IDS = new Set(HELM_JOBS_V49.map((j) => j.id));
const MATERIAL_BY_ID = new Map(HELM_MATERIALS_V49.map((m) => [m.id, m]));
const ROLE_IDS = new Set(HELM_PART_ROLES_V49);
const GEOMETRY_IDS = new Set(HELM_GEOMETRIES_V49);
const SILHOUETTE_IDS = new Set(HELM_SILHOUETTES_V49);
const HELM_BY_ID = new Map(HELM_SHAPES_V49.map((h) => [h.id, h]));
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ID_RE = /^[a-z][a-z0-9_]{1,63}$/;
const HANGUL_RE = /[가-힣]/;
const MAX_ABS_NUMBER = 1000000;
const MAX_DEPTH = 10;
const MAX_ARRAY = 64;
const MAX_STRING = 160;

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function fail(path, message) {
  throw new TypeError(`helm_shapes_v49: ${path} ${message}`);
}

// Descriptor 스냅샷: getter 를 실행하지 않고 값 디스크립터만 복사한다.
function snapshot(value, path, depth, seen) {
  if (depth > MAX_DEPTH) fail(path, '중첩이 너무 깊음');
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    if (value.length > MAX_STRING) fail(path, '문자열이 너무 김');
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Math.abs(value) > MAX_ABS_NUMBER) {
      fail(path, '유한하고 bounded 한 숫자가 아님(거대수치 거부)');
    }
    return value;
  }
  if (typeof value !== 'object') fail(path, `허용되지 않는 타입 ${typeof value}`);
  if (seen.has(value)) fail(path, '순환 참조 거부');
  seen.add(value);
  try {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const keys = Reflect.ownKeys(descriptors);
    for (const key of keys) {
      if (typeof key === 'symbol') fail(path, '심볼 키 거부');
      if (FORBIDDEN_KEYS.has(key)) fail(path, `프로토타입 키 거부: ${key}`);
      const d = descriptors[key];
      if (!('value' in d)) fail(`${path}.${key}`, 'accessor 디스크립터 거부(게터 미실행)');
      if (key !== 'length' && !d.enumerable) fail(`${path}.${key}`, '비열거 키 거부');
    }
    if (Array.isArray(value)) {
      const lenDesc = descriptors.length;
      if (!lenDesc || !('value' in lenDesc)) fail(path, '배열 length 디스크립터 없음');
      const len = lenDesc.value;
      if (!Number.isInteger(len) || len < 0 || len > MAX_ARRAY) fail(path, '배열 길이 범위 초과');
      const out = new Array(len);
      for (const key of keys) {
        if (key === 'length') continue;
        if (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= len) {
          fail(path, `배열 외 키 거부: ${key}`);
        }
      }
      for (let i = 0; i < len; i += 1) {
        if (!Object.prototype.hasOwnProperty.call(descriptors, String(i))) {
          fail(`${path}[${i}]`, 'sparse 배열 거부');
        }
        out[i] = snapshot(descriptors[String(i)].value, `${path}[${i}]`, depth + 1, seen);
      }
      return out;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) fail(path, 'plain object 가 아님');
    const out = {};
    for (const key of keys) {
      out[key] = snapshot(descriptors[key].value, `${path}.${key}`, depth + 1, seen);
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function snapInput(value, path) {
  return snapshot(value, path, 0, new Set());
}

function exactKeys(obj, allowed, path) {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) fail(path, '객체가 아님');
  const keys = Object.keys(obj);
  if (keys.length !== allowed.length) fail(path, `키 집합 불일치: [${keys}] != [${allowed}]`);
  for (const key of allowed) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) fail(path, `키 누락: ${key}`);
  }
}

function checkId(value, path) {
  if (typeof value !== 'string' || !ID_RE.test(value) || FORBIDDEN_KEYS.has(value)) {
    fail(path, `id 형식 오류: ${String(value)}`);
  }
  return value;
}

function checkLabelKo(value, path) {
  if (typeof value !== 'string' || value.length < 1 || value.length > 40 || !HANGUL_RE.test(value)) {
    fail(path, '한국어 라벨이 아님');
  }
  return value;
}

function checkVocab(value, set, path) {
  if (typeof value !== 'string' || !set.has(value)) fail(path, `어휘 밖 값: ${String(value)}`);
  return value;
}

function checkInt(value, min, max, path) {
  if (!Number.isInteger(value) || value < min || value > max) {
    fail(path, `정수 범위 ${min}..${max} 위반: ${String(value)}`);
  }
  return value;
}

function checkNumber(value, min, max, path) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    fail(path, `수치 범위 ${min}..${max} 위반: ${String(value)}`);
  }
  return value;
}

function checkVec3(value, min, max, path, integer) {
  exactKeys(value, ['x', 'y', 'z'], path);
  for (const axis of ['x', 'y', 'z']) {
    if (integer) checkInt(value[axis], min, max, `${path}.${axis}`);
    else checkNumber(value[axis], min, max, `${path}.${axis}`);
  }
}

function validatePart(part, path) {
  exactKeys(part, ['id', 'labelKo', 'role', 'geometry', 'material', 'quantity',
    'triangles', 'sizeMm', 'offsetMm', 'rotationDeg'], path);
  checkId(part.id, `${path}.id`);
  checkLabelKo(part.labelKo, `${path}.labelKo`);
  checkVocab(part.role, ROLE_IDS, `${path}.role`);
  checkVocab(part.geometry, GEOMETRY_IDS, `${path}.geometry`);
  if (typeof part.material !== 'string' || !MATERIAL_BY_ID.has(part.material)) {
    fail(`${path}.material`, `알 수 없는 재질: ${String(part.material)}`);
  }
  checkInt(part.quantity, 1, 12, `${path}.quantity`);
  exactKeys(part.triangles, ['desktop', 'mobile'], `${path}.triangles`);
  checkInt(part.triangles.desktop, 1, 20000, `${path}.triangles.desktop`);
  checkInt(part.triangles.mobile, 1, 20000, `${path}.triangles.mobile`);
  if (part.triangles.mobile > part.triangles.desktop) {
    fail(`${path}.triangles`, 'mobile > desktop 거부');
  }
  checkVec3(part.sizeMm, 1, 600, `${path}.sizeMm`, true);
  checkVec3(part.offsetMm, -400, 400, `${path}.offsetMm`, true);
  checkVec3(part.rotationDeg, -360, 360, `${path}.rotationDeg`, true);
}

function validateHelmData(helm, path) {
  exactKeys(helm, ['id', 'labelKo', 'grade', 'socket', 'silhouette', 'anchorMm',
    'scale', 'coveragePercent', 'numericHypothesis', 'jobAffinity',
    'materialIds', 'parts', 'lod'], path);
  checkId(helm.id, `${path}.id`);
  checkLabelKo(helm.labelKo, `${path}.labelKo`);
  checkVocab(helm.grade, GRADE_IDS, `${path}.grade`);
  if (helm.socket !== HELM_SOCKET_V49) fail(`${path}.socket`, "socket 은 'head' 여야 함");
  checkVocab(helm.silhouette, SILHOUETTE_IDS, `${path}.silhouette`);
  checkVec3(helm.anchorMm, -400, 400, `${path}.anchorMm`, true);
  checkVec3(helm.scale, 0.1, 3, `${path}.scale`, false);

  exactKeys(helm.coveragePercent, ['head', 'face', 'neck'], `${path}.coveragePercent`);
  for (const k of ['head', 'face', 'neck']) {
    checkInt(helm.coveragePercent[k], 0, 100, `${path}.coveragePercent.${k}`);
  }

  const hyp = helm.numericHypothesis;
  exactKeys(hyp, ['defenseScore', 'weightGrams', 'mobilityPenaltyPercent', 'status', 'labelKo'],
    `${path}.numericHypothesis`);
  checkInt(hyp.defenseScore, 0, 200, `${path}.numericHypothesis.defenseScore`);
  checkInt(hyp.weightGrams, 1, 20000, `${path}.numericHypothesis.weightGrams`);
  checkInt(hyp.mobilityPenaltyPercent, 0, 50, `${path}.numericHypothesis.mobilityPenaltyPercent`);
  if (hyp.status !== NUMERIC_HYPOTHESIS_STATUS) fail(`${path}.numericHypothesis.status`, '가설 상태 표기 변조 거부');
  if (hyp.labelKo !== NUMERIC_HYPOTHESIS_LABEL_KO) fail(`${path}.numericHypothesis.labelKo`, '가설 라벨 변조 거부');

  if (!Array.isArray(helm.jobAffinity) || helm.jobAffinity.length < 1 || helm.jobAffinity.length > 7) {
    fail(`${path}.jobAffinity`, '직업 적합도 배열 길이 오류');
  }
  const seenJobs = new Set();
  let prevScore = Infinity;
  helm.jobAffinity.forEach((entry, i) => {
    const p = `${path}.jobAffinity[${i}]`;
    exactKeys(entry, ['job', 'score'], p);
    checkVocab(entry.job, JOB_IDS, `${p}.job`);
    checkInt(entry.score, 0, 100, `${p}.score`);
    if (seenJobs.has(entry.job)) fail(p, `중복 직업 거부: ${entry.job}`);
    seenJobs.add(entry.job);
    if (entry.score > prevScore) fail(p, '직업 적합도는 내림차순이어야 함');
    prevScore = entry.score;
  });

  if (!Array.isArray(helm.parts) || helm.parts.length < 1 || helm.parts.length > 12) {
    fail(`${path}.parts`, '파츠 배열 길이 오류');
  }
  const seenParts = new Set();
  const partMaterials = [];
  let desktopTotal = 0;
  let mobileTotal = 0;
  helm.parts.forEach((part, i) => {
    const p = `${path}.parts[${i}]`;
    validatePart(part, p);
    if (seenParts.has(part.id)) fail(p, `중복 파츠 id 거부: ${part.id}`);
    seenParts.add(part.id);
    if (!partMaterials.includes(part.material)) partMaterials.push(part.material);
    desktopTotal += part.triangles.desktop;
    mobileTotal += part.triangles.mobile;
  });

  if (!Array.isArray(helm.materialIds) || helm.materialIds.length < 1) {
    fail(`${path}.materialIds`, '재질 목록 오류');
  }
  const seenMaterials = new Set();
  for (const m of helm.materialIds) {
    if (typeof m !== 'string' || !MATERIAL_BY_ID.has(m)) fail(`${path}.materialIds`, `알 수 없는 재질: ${String(m)}`);
    if (seenMaterials.has(m)) fail(`${path}.materialIds`, `중복 재질 거부: ${m}`);
    seenMaterials.add(m);
  }
  if (helm.materialIds.length !== partMaterials.length
      || helm.materialIds.some((m, i) => m !== partMaterials[i])) {
    fail(`${path}.materialIds`, '파츠 재질 순서/집합과 불일치(변조 거부)');
  }

  exactKeys(helm.lod, ['desktop', 'mobile'], `${path}.lod`);
  for (const platform of ['desktop', 'mobile']) {
    const lod = helm.lod[platform];
    exactKeys(lod, ['triangleBudget', 'maxParts'], `${path}.lod.${platform}`);
    checkInt(lod.triangleBudget, 1, 100000, `${path}.lod.${platform}.triangleBudget`);
    checkInt(lod.maxParts, 1, 12, `${path}.lod.${platform}.maxParts`);
    if (lod.maxParts < helm.parts.length) fail(`${path}.lod.${platform}.maxParts`, '파츠 수보다 작음');
  }
  if (helm.lod.desktop.triangleBudget !== desktopTotal) {
    fail(`${path}.lod.desktop.triangleBudget`, `파츠 합 ${desktopTotal} 과 불일치(변조 거부)`);
  }
  if (helm.lod.mobile.triangleBudget !== mobileTotal) {
    fail(`${path}.lod.mobile.triangleBudget`, `파츠 합 ${mobileTotal} 과 불일치(변조 거부)`);
  }
  if (mobileTotal > desktopTotal || helm.lod.mobile.triangleBudget > helm.lod.desktop.triangleBudget) {
    fail(`${path}.lod`, 'mobile 예산 > desktop 거부');
  }
  if (helm.lod.mobile.maxParts > helm.lod.desktop.maxParts) {
    fail(`${path}.lod`, 'mobile maxParts > desktop 거부');
  }
  return helm;
}

function deepEqual(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
}

/** 단일 투구 descriptor 를 검증하고 동결된 스냅샷을 반환한다. 실패 시 throw. */
export function validateHelmShapeV49(input) {
  const helm = snapInput(input, 'helm');
  validateHelmData(helm, 'helm');
  return deepFreeze(helm);
}

/** 투구 배열을 검증한다(중복 id/라벨 거부). 동결 스냅샷 반환. */
export function validateHelmShapesV49(input) {
  const list = snapInput(input, 'helms');
  if (!Array.isArray(list) || list.length < 1 || list.length > 32) {
    fail('helms', '투구 배열 길이 오류');
  }
  const seenIds = new Set();
  const seenLabels = new Set();
  list.forEach((helm, i) => {
    validateHelmData(helm, `helms[${i}]`);
    if (seenIds.has(helm.id)) fail(`helms[${i}]`, `중복 투구 id 거부: ${helm.id}`);
    if (seenLabels.has(helm.labelKo)) fail(`helms[${i}]`, `중복 라벨 거부: ${helm.labelKo}`);
    seenIds.add(helm.id);
    seenLabels.add(helm.labelKo);
  });
  return deepFreeze(list);
}

/**
 * 카탈로그 무결성: 정확히 정본 6종, 정본 순서, 정본과 deep-equal 이어야 한다.
 * 인자 생략 시 정본 카탈로그를 검증한다. 어떤 변조든 거부.
 */
export function validateHelmCatalogV49(input = HELM_SHAPES_V49) {
  const list = validateHelmShapesV49(input);
  if (list.length !== HELM_SHAPES_V49.length) fail('catalog', '정본 6종이 아님');
  list.forEach((helm, i) => {
    if (helm.id !== HELM_SHAPES_V49[i].id) fail(`catalog[${i}]`, '정본 순서/id 불일치(변조 거부)');
    if (!deepEqual(helm, HELM_SHAPES_V49[i])) fail(`catalog[${i}]`, '정본과 다름(변조 거부)');
  });
  return list;
}

/** id 로 정본 투구를 가져온다(동결 객체). 알 수 없는 id/프로토타입 키는 throw. */
export function getHelmShapeV49(id) {
  if (typeof id !== 'string' || FORBIDDEN_KEYS.has(id) || !HELM_BY_ID.has(id)) {
    fail('id', `알 수 없는 투구 id: ${String(id)}`);
  }
  return HELM_BY_ID.get(id);
}

function summary(helm) {
  return {
    id: helm.id, labelKo: helm.labelKo, grade: helm.grade, socket: helm.socket,
    silhouette: helm.silhouette,
    desktopTriangles: helm.lod.desktop.triangleBudget,
    mobileTriangles: helm.lod.mobile.triangleBudget,
    partCount: helm.parts.length,
    materialIds: [...helm.materialIds],
  };
}

/** 목록/필터. filter: {grade?, job?, material?} — 알 수 없는 키/값은 throw. */
export function listHelmShapesV49(filter) {
  let criteria = {};
  if (filter !== undefined) {
    criteria = snapInput(filter, 'filter');
    if (criteria === null || typeof criteria !== 'object' || Array.isArray(criteria)) {
      fail('filter', '객체가 아님');
    }
    for (const key of Object.keys(criteria)) {
      if (!['grade', 'job', 'material'].includes(key)) fail('filter', `알 수 없는 필터 키: ${key}`);
    }
    if ('grade' in criteria) checkVocab(criteria.grade, GRADE_IDS, 'filter.grade');
    if ('job' in criteria) checkVocab(criteria.job, JOB_IDS, 'filter.job');
    if ('material' in criteria && !MATERIAL_BY_ID.has(criteria.material)) {
      fail('filter.material', `알 수 없는 재질: ${String(criteria.material)}`);
    }
  }
  const out = HELM_SHAPES_V49.filter((helm) => {
    if (criteria.grade && helm.grade !== criteria.grade) return false;
    if (criteria.job && !helm.jobAffinity.some((e) => e.job === criteria.job)) return false;
    if (criteria.material && !helm.materialIds.includes(criteria.material)) return false;
    return true;
  }).map(summary);
  return deepFreeze(out);
}

/**
 * 렌더 계획: 정본 투구 + {platform?: 'desktop'|'mobile', job?}.
 * 선택 플랫폼 삼각형으로 파츠/재질/소켓 변환을 동결해 반환한다.
 */
export function planHelmShapeV49(id, options) {
  const helm = getHelmShapeV49(id);
  let opts = {};
  if (options !== undefined) {
    opts = snapInput(options, 'options');
    if (opts === null || typeof opts !== 'object' || Array.isArray(opts)) {
      fail('options', '객체가 아님');
    }
    for (const key of Object.keys(opts)) {
      if (!['platform', 'job'].includes(key)) fail('options', `알 수 없는 옵션 키: ${key}`);
    }
  }
  const platform = opts.platform === undefined ? 'desktop' : opts.platform;
  if (platform !== 'desktop' && platform !== 'mobile') {
    fail('options.platform', `알 수 없는 플랫폼: ${String(platform)}`);
  }
  let jobAffinityScore = null;
  if (opts.job !== undefined) {
    checkVocab(opts.job, JOB_IDS, 'options.job');
    const entry = helm.jobAffinity.find((e) => e.job === opts.job);
    jobAffinityScore = entry ? entry.score : 0;
  }
  const parts = helm.parts.map((part) => ({
    id: part.id, labelKo: part.labelKo, role: part.role, geometry: part.geometry,
    material: part.material, quantity: part.quantity,
    triangles: part.triangles[platform],
    desktopTriangles: part.triangles.desktop,
    mobileTriangles: part.triangles.mobile,
    sizeMm: { ...part.sizeMm }, offsetMm: { ...part.offsetMm },
    rotationDeg: { ...part.rotationDeg },
  }));
  const totalTriangles = parts.reduce((sum, p) => sum + p.triangles, 0);
  if (totalTriangles !== helm.lod[platform].triangleBudget) {
    fail('plan', '계획 총합이 예산과 불일치');
  }
  if (platform === 'mobile' && totalTriangles > helm.lod.desktop.triangleBudget) {
    fail('plan', 'mobile 계획이 desktop 예산 초과');
  }
  return deepFreeze({
    id: helm.id, labelKo: helm.labelKo, grade: helm.grade,
    socket: helm.socket, silhouette: helm.silhouette, platform,
    anchorMm: { ...helm.anchorMm }, scale: { ...helm.scale },
    coveragePercent: { ...helm.coveragePercent },
    numericHypothesis: { ...helm.numericHypothesis },
    job: opts.job === undefined ? null : opts.job,
    jobAffinityScore,
    totalTriangles,
    desktopTriangles: helm.lod.desktop.triangleBudget,
    mobileTriangles: helm.lod.mobile.triangleBudget,
    parts,
    materials: helm.materialIds.map((m) => ({ ...MATERIAL_BY_ID.get(m) })),
    verificationLevels: VERIFICATION_LEVELS.map((v) => v.id),
  });
}

// 모듈 로드 시 정본 자체 검증 (fail-closed).
validateHelmCatalogV49();
