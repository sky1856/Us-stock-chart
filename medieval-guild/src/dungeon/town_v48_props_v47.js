// AAA2 — 《탬빨》풍 마을 2차 리모델링 소품 좌표·규격 데이터 (town_v48_props_v47)
// 중앙 분수대 · 만국기 · 중세 주점/민가 · 가로수의 규격과 배치 좌표만 정의한다.
// 순수 데이터/계획 함수 모듈: DOM 없음, Math.random 없음, 기존 파일 수정 없음.
// 숫자는 테스트 가설이며 본편 통합·실제 렌더·충돌 판정·실기기 성능은 미검증이다.

export const VERIFICATION_LEVELS = Object.freeze({
  DATA_DEFINITION: 'data_definition',
  LOAD: 'load',
  RENDER: 'render',
  JUDGMENT: 'judgment',
});

export const MODULE_VERIFICATION = Object.freeze({
  level: VERIFICATION_LEVELS.DATA_DEFINITION,
  loadVerified: false,
  renderVerified: false,
  judgmentVerified: false,
  numbersAreTestHypotheses: true,
});

// 마을 평면 규격: 원점 = 중앙 광장 중심, 단위 m. x 동쪽+, z 남쪽+.
export const TOWN_BOUNDS = Object.freeze({
  minX: -60, maxX: 60, minZ: -60, maxZ: 60,
  plazaRadiusM: 14,
  groundY: 0,
});

export const PROP_CATEGORIES = Object.freeze([
  'fountain', 'banner_string', 'tavern', 'house', 'street_tree',
]);

export const PLACEMENT_ZONES = Object.freeze([
  'plaza_center', 'plaza_ring', 'avenue_east', 'avenue_west',
  'avenue_north', 'avenue_south', 'market_row', 'residential_row',
]);

export const STD_CODES = Object.freeze([
  'PINE_WOOD', 'DARK_IRON', 'ANCIENT_STONE', 'GOLD_TRIM',
  'TERRACOTTA', 'PLASTER_WHITE', 'SLATE_ROOF', 'LEAF_GREEN',
]);

export const SMOOTH_TAGS = Object.freeze([
  'stone_smooth', 'wood_beam', 'cloth_wave', 'water_ripple',
  'leaf_canopy', 'roof_shingle', 'iron_forged',
]);

// 모바일 예산 상한 (소품 1개 기준). 모바일은 모든 축에서 데스크톱 이하여야 한다.
export const BUDGET_CAPS = Object.freeze({
  desktopTris: 12000, desktopMeshes: 24,
  mobileTris: 6000, mobileMeshes: 12,
});

// 배치 전체 예산 상한 (가설).
export const LAYOUT_BUDGET_CAPS = Object.freeze({
  desktopTris: 220000, desktopMeshes: 420,
  mobileTris: 110000, mobileMeshes: 240,
});

export const CLEARANCE_MARGIN_M = 0.4;
export const BANNER_MIN_CLEARANCE_M = 3.0; // 만국기 하단 통과 높이 하한

const CATEGORY_SET = new Set(PROP_CATEGORIES);
const ZONE_SET = new Set(PLACEMENT_ZONES);
const STD_SET = new Set(STD_CODES);
const TAG_SET = new Set(SMOOTH_TAGS);
const ID_RE = /^[a-z][a-z0-9_]{2,47}$/;
const HANGUL_RE = /[가-힣]/;

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

// 오염 입력 fail-closed: descriptor만 읽어 getter를 실행하지 않고,
// sparse 배열·접근자·심볼 키·비평면 객체·순환 참조를 거부한다.
function snapshot(value, depth = 0, seen = new Set()) {
  if (value === null || typeof value === 'number' || typeof value === 'string'
      || typeof value === 'boolean') return { ok: true, value };
  if (typeof value !== 'object' || depth > 8 || seen.has(value)) return { ok: false };
  seen.add(value);
  try {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const keys = Reflect.ownKeys(descriptors);
    if (keys.some((k) => typeof k === 'symbol')) return { ok: false };
    if (Array.isArray(value)) {
      const expected = new Set(['length']);
      for (let i = 0; i < value.length; i++) expected.add(String(i));
      if (keys.length !== expected.size || keys.some((k) => !expected.has(k))) return { ok: false };
      const out = [];
      for (let i = 0; i < value.length; i++) {
        const d = descriptors[String(i)];
        if (!d || !('value' in d)) return { ok: false };
        const s = snapshot(d.value, depth + 1, seen);
        if (!s.ok) return { ok: false };
        out.push(s.value);
      }
      return { ok: true, value: out };
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return { ok: false };
    const out = {};
    for (const key of keys) {
      const d = descriptors[key];
      if (!('value' in d)) return { ok: false };
      const s = snapshot(d.value, depth + 1, seen);
      if (!s.ok) return { ok: false };
      out[key] = s.value;
    }
    return { ok: true, value: out };
  } finally {
    seen.delete(value);
  }
}

const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isIntIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

function exactKeys(obj, keys) {
  const own = Object.keys(obj);
  return own.length === keys.length && keys.every((k) => Object.hasOwn(obj, k));
}

function validStringList(list, allowed, maxLen) {
  if (!Array.isArray(list) || list.length < 1 || list.length > maxLen) return false;
  if (new Set(list).size !== list.length) return false;
  return list.every((v) => typeof v === 'string' && allowed.has(v));
}

// 소품 규격 1종. footprintM = 지면 점유 지름(만국기는 줄 길이),
// collisionRadiusM <= footprintM/2 를 강제한다(머리 위 소품은 0).
const PROP_KEYS = ['id', 'nameKo', 'nameEn', 'category', 'footprintM', 'heightM',
  'collisionRadiusM', 'clearanceHeightM', 'originY', 'stdCodes', 'smoothTags',
  'parts', 'budget'];
const PART_KEYS = ['name', 'tris'];
const BUDGET_KEYS = ['desktopTris', 'desktopMeshes', 'mobileTris', 'mobileMeshes'];

function validatePropData(p) {
  const errors = [];
  if (!p || typeof p !== 'object' || Array.isArray(p)) return ['not_object'];
  if (!exactKeys(p, PROP_KEYS)) errors.push('keys');
  if (typeof p.id !== 'string' || !ID_RE.test(p.id)) errors.push('id');
  if (typeof p.nameKo !== 'string' || p.nameKo.length < 2 || p.nameKo.length > 24
      || !HANGUL_RE.test(p.nameKo)) errors.push('nameKo');
  if (typeof p.nameEn !== 'string' || !/^[A-Za-z][A-Za-z ]{1,39}$/.test(p.nameEn)) errors.push('nameEn');
  if (!CATEGORY_SET.has(p.category)) errors.push('category');
  if (!isFiniteNum(p.footprintM) || p.footprintM < 0.5 || p.footprintM > 20) errors.push('footprintM');
  if (!isFiniteNum(p.heightM) || p.heightM < 0.5 || p.heightM > 16) errors.push('heightM');
  if (!isFiniteNum(p.collisionRadiusM) || p.collisionRadiusM < 0
      || (isFiniteNum(p.footprintM) && p.collisionRadiusM > p.footprintM / 2)) {
    errors.push('collisionRadiusM');
  }
  if (!isFiniteNum(p.clearanceHeightM) || p.clearanceHeightM < 0 || p.clearanceHeightM > 12) {
    errors.push('clearanceHeightM');
  }
  // 머리 위 소품(충돌 0)은 통과 높이를 보장해야 하고, 지면 소품은 0이어야 한다.
  if (isFiniteNum(p.collisionRadiusM) && isFiniteNum(p.clearanceHeightM)) {
    if (p.collisionRadiusM === 0 && p.clearanceHeightM < BANNER_MIN_CLEARANCE_M) {
      errors.push('overhead_clearance');
    }
    if (p.collisionRadiusM > 0 && p.clearanceHeightM !== 0) errors.push('ground_clearance');
  }
  if (p.originY !== 0) errors.push('originY');
  if (!validStringList(p.stdCodes, STD_SET, STD_CODES.length)) errors.push('stdCodes');
  if (!validStringList(p.smoothTags, TAG_SET, SMOOTH_TAGS.length)) errors.push('smoothTags');

  if (!Array.isArray(p.parts) || p.parts.length < 1 || p.parts.length > 24) {
    errors.push('parts');
  } else {
    const names = new Set();
    let trisSum = 0;
    for (const part of p.parts) {
      if (!part || typeof part !== 'object' || Array.isArray(part) || !exactKeys(part, PART_KEYS)
          || typeof part.name !== 'string' || !/^[a-z][a-z0-9_]{1,31}$/.test(part.name)
          || names.has(part.name) || !isIntIn(part.tris, 1, BUDGET_CAPS.desktopTris)) {
        errors.push('part');
        break;
      }
      names.add(part.name);
      trisSum += part.tris;
    }
    if (p.budget && isIntIn(p.budget.desktopTris, 1, BUDGET_CAPS.desktopTris)
        && trisSum > p.budget.desktopTris) errors.push('parts_tris_over_budget');
  }

  const b = p.budget;
  if (!b || typeof b !== 'object' || Array.isArray(b) || !exactKeys(b, BUDGET_KEYS)
      || !isIntIn(b.desktopTris, 1, BUDGET_CAPS.desktopTris)
      || !isIntIn(b.desktopMeshes, 1, BUDGET_CAPS.desktopMeshes)
      || !isIntIn(b.mobileTris, 1, BUDGET_CAPS.mobileTris)
      || !isIntIn(b.mobileMeshes, 1, BUDGET_CAPS.mobileMeshes)
      || b.mobileTris > b.desktopTris || b.mobileMeshes > b.desktopMeshes) {
    errors.push('budget');
  }
  return errors;
}

export function validateProp(input) {
  const s = snapshot(input);
  if (!s.ok) return Object.freeze({ ok: false, errors: Object.freeze(['polluted_input']) });
  const errors = validatePropData(s.value);
  return Object.freeze({ ok: errors.length === 0, errors: Object.freeze(errors) });
}

function prop(id, nameKo, nameEn, category, footprintM, heightM, collisionRadiusM,
  clearanceHeightM, stdCodes, smoothTags, parts, budget) {
  return {
    id, nameKo, nameEn, category, footprintM, heightM, collisionRadiusM,
    clearanceHeightM, originY: 0, stdCodes, smoothTags,
    parts: parts.map(([name, tris]) => ({ name, tris })), budget,
  };
}

export const TOWN_V48_PROPS = deepFreeze([
  prop('central_fountain', '중앙 분수대', 'Central Fountain', 'fountain',
    9, 4.6, 4.2, 0,
    ['ANCIENT_STONE', 'GOLD_TRIM'], ['stone_smooth', 'water_ripple'],
    [['basin_ring', 1400], ['center_pillar', 700], ['upper_bowl', 600],
     ['water_disc', 300], ['spout_statues', 1200], ['rim_lanterns', 400]],
    { desktopTris: 5200, desktopMeshes: 14, mobileTris: 2600, mobileMeshes: 8 }),
  prop('banner_string_long', '만국기 긴줄', 'Banner String Long', 'banner_string',
    16, 6.5, 0, 4.2,
    ['PINE_WOOD', 'GOLD_TRIM'], ['cloth_wave'],
    [['rope_span', 120], ['flags_row', 720], ['end_poles', 240]],
    { desktopTris: 1200, desktopMeshes: 6, mobileTris: 600, mobileMeshes: 4 }),
  prop('banner_string_short', '만국기 짧은줄', 'Banner String Short', 'banner_string',
    10, 5.8, 0, 3.8,
    ['PINE_WOOD'], ['cloth_wave'],
    [['rope_span', 90], ['flags_row', 450], ['end_poles', 240]],
    { desktopTris: 900, desktopMeshes: 5, mobileTris: 450, mobileMeshes: 3 }),
  prop('tavern_grand', '중세 대형 주점', 'Grand Tavern', 'tavern',
    14, 9.5, 6.4, 0,
    ['PINE_WOOD', 'PLASTER_WHITE', 'TERRACOTTA', 'DARK_IRON'],
    ['wood_beam', 'roof_shingle'],
    [['stone_base', 900], ['timber_walls', 1600], ['roof_main', 1100],
     ['chimney', 300], ['sign_board', 200], ['porch_deck', 700], ['windows_glow', 400]],
    { desktopTris: 5800, desktopMeshes: 16, mobileTris: 2900, mobileMeshes: 9 }),
  prop('house_two_story', '2층 민가', 'Two Story House', 'house',
    9, 7.8, 4.2, 0,
    ['PINE_WOOD', 'PLASTER_WHITE', 'SLATE_ROOF'], ['wood_beam', 'roof_shingle'],
    [['walls', 1200], ['roof', 800], ['chimney', 220], ['door_steps', 260], ['windows', 360]],
    { desktopTris: 3200, desktopMeshes: 11, mobileTris: 1600, mobileMeshes: 6 }),
  prop('house_cottage', '오두막 민가', 'Cottage House', 'house',
    7, 5.4, 3.3, 0,
    ['PINE_WOOD', 'TERRACOTTA'], ['wood_beam', 'roof_shingle'],
    [['walls', 900], ['roof', 650], ['chimney', 180], ['fence_bits', 300]],
    { desktopTris: 2300, desktopMeshes: 9, mobileTris: 1150, mobileMeshes: 5 }),
  prop('house_shopfront', '상점 민가', 'Shopfront House', 'house',
    10, 8.4, 4.6, 0,
    ['PINE_WOOD', 'PLASTER_WHITE', 'TERRACOTTA', 'GOLD_TRIM'],
    ['wood_beam', 'roof_shingle'],
    [['walls', 1300], ['roof', 850], ['awning', 350], ['display_windows', 500], ['sign_board', 180]],
    { desktopTris: 3600, desktopMeshes: 12, mobileTris: 1800, mobileMeshes: 7 }),
  prop('street_tree_round', '둥근 가로수', 'Round Street Tree', 'street_tree',
    3.4, 6.2, 0.55, 0,
    ['PINE_WOOD', 'LEAF_GREEN', 'ANCIENT_STONE'], ['leaf_canopy'],
    [['trunk', 260], ['canopy_blobs', 900], ['stone_ring', 240]],
    { desktopTris: 1600, desktopMeshes: 6, mobileTris: 800, mobileMeshes: 4 }),
  prop('street_tree_pine', '소나무 가로수', 'Pine Street Tree', 'street_tree',
    3.0, 7.6, 0.5, 0,
    ['PINE_WOOD', 'LEAF_GREEN'], ['leaf_canopy'],
    [['trunk', 240], ['pine_layers', 800], ['stone_ring', 200]],
    { desktopTris: 1400, desktopMeshes: 5, mobileTris: 700, mobileMeshes: 3 }),
  prop('street_tree_blossom', '꽃 가로수', 'Blossom Street Tree', 'street_tree',
    3.6, 5.6, 0.55, 0,
    ['PINE_WOOD', 'LEAF_GREEN', 'GOLD_TRIM'], ['leaf_canopy'],
    [['trunk', 260], ['blossom_canopy', 950], ['petal_disc', 180], ['stone_ring', 240]],
    { desktopTris: 1800, desktopMeshes: 7, mobileTris: 900, mobileMeshes: 4 }),
]);

export const TOWN_V48_PROP_IDS = Object.freeze(TOWN_V48_PROPS.map((p) => p.id));
const PROP_BY_ID = new Map(TOWN_V48_PROPS.map((p) => [p.id, p]));

export function listProps(category) {
  if (category === undefined) return TOWN_V48_PROPS;
  if (typeof category !== 'string' || !CATEGORY_SET.has(category)) return Object.freeze([]);
  return Object.freeze(TOWN_V48_PROPS.filter((p) => p.category === category));
}

export function getProp(id) {
  if (typeof id !== 'string') return null;
  return PROP_BY_ID.get(id) ?? null;
}

export function validateCatalog(input) {
  const s = snapshot(input === undefined ? TOWN_V48_PROPS : input);
  if (!s.ok) return Object.freeze({ ok: false, errors: Object.freeze(['polluted_input']) });
  const list = s.value;
  const errors = [];
  if (!Array.isArray(list) || list.length < 1 || list.length > 64) errors.push('catalog_size');
  const ids = new Set();
  const byCategory = new Map();
  if (Array.isArray(list)) {
    for (const p of list) {
      if (validatePropData(p).length) { errors.push('invalid_prop'); continue; }
      if (ids.has(p.id)) errors.push('duplicate_id');
      ids.add(p.id);
      byCategory.set(p.category, (byCategory.get(p.category) ?? 0) + 1);
    }
  }
  // 리모델링 필수 구성: 분수대 1종, 만국기·주점·민가·가로수 각 1종 이상.
  if (byCategory.get('fountain') !== 1) errors.push('fountain_count');
  for (const c of ['banner_string', 'tavern', 'house', 'street_tree']) {
    if (!byCategory.get(c)) errors.push(`missing_${c}`);
  }
  return Object.freeze({ ok: errors.length === 0, errors: Object.freeze(errors) });
}

// 배치 좌표: rotationYDeg 0 = 남쪽(+z) 정면, 시계 방향. scale 0.8~1.25.
const PLACEMENT_KEYS = ['placementId', 'propId', 'zone', 'x', 'z', 'rotationYDeg', 'scale'];

function placement(placementId, propId, zone, x, z, rotationYDeg, scale = 1) {
  return { placementId, propId, zone, x, z, rotationYDeg, scale };
}

export const TOWN_V48_PLACEMENTS = deepFreeze([
  placement('fountain_center', 'central_fountain', 'plaza_center', 0, 0, 0),
  // 만국기: 광장 위를 가로지르는 머리 위 줄 (지면 충돌 없음)
  placement('banner_plaza_ns', 'banner_string_long', 'plaza_ring', 0, -11, 90),
  placement('banner_plaza_ew', 'banner_string_long', 'plaza_ring', 0, 11, 0),
  placement('banner_market', 'banner_string_short', 'market_row', 20, 8, 0),
  placement('banner_tavern_front', 'banner_string_short', 'market_row', -20, 8, 0),
  // 주점: 광장 서남쪽, 정면이 광장 중심을 향함
  placement('tavern_main', 'tavern_grand', 'market_row', -24, 18, 135),
  // 민가·상점가: 광장 둘레와 주거열
  placement('shop_east_1', 'house_shopfront', 'market_row', 24, 18, 225),
  placement('shop_east_2', 'house_shopfront', 'market_row', 26, -6, 270),
  placement('house_north_1', 'house_two_story', 'residential_row', -14, -26, 30),
  placement('house_north_2', 'house_two_story', 'residential_row', 2, -28, 0),
  placement('house_north_3', 'house_cottage', 'residential_row', 16, -25, 330),
  placement('house_west_1', 'house_cottage', 'residential_row', -27, -8, 90),
  placement('house_south_1', 'house_two_story', 'residential_row', -12, 30, 160),
  placement('house_south_2', 'house_cottage', 'residential_row', 8, 31, 190),
  placement('house_south_3', 'house_cottage', 'residential_row', 22, 29, 210),
  // 가로수: 네 방향 대로 양옆
  placement('tree_east_1', 'street_tree_round', 'avenue_east', 18, -3.5, 0),
  placement('tree_east_2', 'street_tree_round', 'avenue_east', 18, 3.5, 40),
  placement('tree_east_3', 'street_tree_blossom', 'avenue_east', 34, -3.5, 0),
  placement('tree_east_4', 'street_tree_blossom', 'avenue_east', 34, 3.5, 70),
  placement('tree_west_1', 'street_tree_round', 'avenue_west', -18, -3.5, 20),
  placement('tree_west_2', 'street_tree_pine', 'avenue_west', -34, 3.5, 0),
  placement('tree_north_1', 'street_tree_pine', 'avenue_north', -3.5, -18, 0),
  placement('tree_north_2', 'street_tree_round', 'avenue_north', 3.5, -18, 55),
  placement('tree_south_1', 'street_tree_blossom', 'avenue_south', -3.5, 18, 0),
  placement('tree_south_2', 'street_tree_round', 'avenue_south', 3.5, 18, 25),
  placement('tree_plaza_ne', 'street_tree_blossom', 'plaza_ring', 11, -11, 0, 1.1),
  placement('tree_plaza_sw', 'street_tree_round', 'plaza_ring', -11, 11, 0, 1.1),
]);

export function listPlacements(zone) {
  if (zone === undefined) return TOWN_V48_PLACEMENTS;
  if (typeof zone !== 'string' || !ZONE_SET.has(zone)) return Object.freeze([]);
  return Object.freeze(TOWN_V48_PLACEMENTS.filter((p) => p.zone === zone));
}

function validatePlacementData(pl, catalogById) {
  const errors = [];
  if (!pl || typeof pl !== 'object' || Array.isArray(pl)) return ['not_object'];
  if (!exactKeys(pl, PLACEMENT_KEYS)) errors.push('keys');
  if (typeof pl.placementId !== 'string' || !ID_RE.test(pl.placementId)) errors.push('placementId');
  const propDef = typeof pl.propId === 'string' ? catalogById.get(pl.propId) : undefined;
  if (!propDef) errors.push('propId');
  if (!ZONE_SET.has(pl.zone)) errors.push('zone');
  if (!isFiniteNum(pl.x) || pl.x < TOWN_BOUNDS.minX || pl.x > TOWN_BOUNDS.maxX) errors.push('x');
  if (!isFiniteNum(pl.z) || pl.z < TOWN_BOUNDS.minZ || pl.z > TOWN_BOUNDS.maxZ) errors.push('z');
  if (!isFiniteNum(pl.rotationYDeg) || pl.rotationYDeg < 0 || pl.rotationYDeg >= 360) {
    errors.push('rotationYDeg');
  }
  if (!isFiniteNum(pl.scale) || pl.scale < 0.8 || pl.scale > 1.25) errors.push('scale');
  // 분수대는 광장 중심 고정, 그 외 지면 소품은 광장 안쪽 침범 금지.
  if (propDef && isFiniteNum(pl.x) && isFiniteNum(pl.z)) {
    const distCenter = Math.hypot(pl.x, pl.z);
    if (propDef.category === 'fountain' && (pl.x !== 0 || pl.z !== 0)) errors.push('fountain_center');
    if (propDef.collisionRadiusM > 0 && propDef.category !== 'fountain'
        && distCenter - propDef.collisionRadiusM < TOWN_BOUNDS.plazaRadiusM
        && pl.zone !== 'plaza_ring') errors.push('plaza_intrusion');
  }
  return errors;
}

// 배치 전체 계획: 유효성 + 지면 충돌 간격 + 예산 합계를 한 번에 판정한다.
// 머리 위 소품(만국기)은 지면 간격 검사에서 제외하되 통과 높이는 규격에서 강제한다.
export function planLayout(input) {
  const s = snapshot(input === undefined ? TOWN_V48_PLACEMENTS : input);
  if (!s.ok) {
    return Object.freeze({ ok: false, errors: Object.freeze(['polluted_input']), budget: null });
  }
  const list = s.value;
  const errors = [];
  if (!Array.isArray(list) || list.length < 1 || list.length > 256) errors.push('layout_size');
  const seen = new Set();
  const ground = [];
  const budget = { desktopTris: 0, desktopMeshes: 0, mobileTris: 0, mobileMeshes: 0 };
  let fountainCount = 0;
  if (Array.isArray(list)) {
    for (const pl of list) {
      const errs = validatePlacementData(pl, PROP_BY_ID);
      if (errs.length) { errors.push(...errs); continue; }
      if (seen.has(pl.placementId)) errors.push('duplicate_placement');
      seen.add(pl.placementId);
      const def = PROP_BY_ID.get(pl.propId);
      if (def.category === 'fountain') fountainCount++;
      budget.desktopTris += def.budget.desktopTris;
      budget.desktopMeshes += def.budget.desktopMeshes;
      budget.mobileTris += def.budget.mobileTris;
      budget.mobileMeshes += def.budget.mobileMeshes;
      if (def.collisionRadiusM > 0) {
        ground.push({ id: pl.placementId, x: pl.x, z: pl.z, r: def.collisionRadiusM * pl.scale });
      }
    }
  }
  if (fountainCount !== 1) errors.push('fountain_placement_count');
  for (let i = 0; i < ground.length; i++) {
    for (let j = i + 1; j < ground.length; j++) {
      const a = ground[i];
      const b = ground[j];
      const need = a.r + b.r + CLEARANCE_MARGIN_M;
      if (Math.hypot(a.x - b.x, a.z - b.z) < need) errors.push(`clearance:${a.id}:${b.id}`);
    }
  }
  if (budget.desktopTris > LAYOUT_BUDGET_CAPS.desktopTris
      || budget.desktopMeshes > LAYOUT_BUDGET_CAPS.desktopMeshes
      || budget.mobileTris > LAYOUT_BUDGET_CAPS.mobileTris
      || budget.mobileMeshes > LAYOUT_BUDGET_CAPS.mobileMeshes
      || budget.mobileTris > budget.desktopTris
      || budget.mobileMeshes > budget.desktopMeshes) errors.push('layout_budget');
  return Object.freeze({
    ok: errors.length === 0,
    errors: Object.freeze(errors),
    budget: Object.freeze(budget),
    placementCount: Array.isArray(list) ? list.length : 0,
  });
}

export function budgetSummary() {
  return planLayout().budget;
}

// 결정론 모션 샘플: 분수 물줄기 높이 / 만국기 흔들림 / 가로수 잎 흔들림.
// tSec는 유한·0 이상만 허용하고, 위상 오프셋으로 배치별 차이를 만든다.
export function sampleMotion(propId, tSec, phase = 0) {
  const def = getProp(propId);
  if (!def || !isFiniteNum(tSec) || tSec < 0 || tSec > 86400
      || !isFiniteNum(phase) || phase < 0 || phase >= Math.PI * 2) return null;
  const t = tSec + phase;
  if (def.category === 'fountain') {
    return Object.freeze({
      kind: 'water_jet',
      jetHeightM: 2.4 + 0.35 * Math.sin(t * 2.1),
      rippleRadiusM: 3.6 + 0.25 * Math.sin(t * 1.3 + 1.0),
    });
  }
  if (def.category === 'banner_string') {
    return Object.freeze({
      kind: 'cloth_wave',
      swayDeg: 6 * Math.sin(t * 1.7),
      liftM: 0.18 * (1 + Math.sin(t * 2.3)) / 2,
    });
  }
  if (def.category === 'street_tree') {
    return Object.freeze({
      kind: 'leaf_canopy',
      swayDeg: 1.6 * Math.sin(t * 0.9),
      rustle: 0.5 + 0.5 * Math.sin(t * 3.1),
    });
  }
  return Object.freeze({ kind: 'static', swayDeg: 0 });
}
