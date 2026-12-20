// AAA2 자체 QA — 데이터 정의 수준만 검증한다. 로드/렌더/판정 검증 아님.
import {
  VERIFICATION_LEVELS, MODULE_VERIFICATION, TOWN_BOUNDS, PROP_CATEGORIES,
  PLACEMENT_ZONES, STD_CODES, SMOOTH_TAGS, BUDGET_CAPS, LAYOUT_BUDGET_CAPS,
  CLEARANCE_MARGIN_M, BANNER_MIN_CLEARANCE_M,
  TOWN_V48_PROPS, TOWN_V48_PROP_IDS, TOWN_V48_PLACEMENTS,
  listProps, getProp, validateProp, validateCatalog,
  listPlacements, planLayout, budgetSummary, sampleMotion,
} from '../src/dungeon/town_v48_props_v47.js';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass++;
  else { fail++; console.error(`FAIL ${name}`); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// 검증 수준 구분
check('level_data', VERIFICATION_LEVELS.DATA_DEFINITION === 'data_definition');
check('module_level', MODULE_VERIFICATION.level === 'data_definition');
check('load_unverified', MODULE_VERIFICATION.loadVerified === false);
check('render_unverified', MODULE_VERIFICATION.renderVerified === false);
check('judgment_unverified', MODULE_VERIFICATION.judgmentVerified === false);
check('hypotheses', MODULE_VERIFICATION.numbersAreTestHypotheses === true);

// 카탈로그 구성
check('catalog_ok', validateCatalog().ok === true);
check('prop_count', TOWN_V48_PROPS.length === 10);
check('ids_match', JSON.stringify(TOWN_V48_PROP_IDS) === JSON.stringify(TOWN_V48_PROPS.map((p) => p.id)));
check('unique_ids', new Set(TOWN_V48_PROP_IDS).size === TOWN_V48_PROPS.length);
check('frozen_catalog', Object.isFrozen(TOWN_V48_PROPS) && TOWN_V48_PROPS.every((p) => Object.isFrozen(p) && Object.isFrozen(p.parts) && Object.isFrozen(p.budget)));
for (const c of PROP_CATEGORIES) check(`category_${c}`, listProps(c).length >= 1);
check('fountain_one_type', listProps('fountain').length === 1);
check('list_all_same', listProps() === TOWN_V48_PROPS);
check('list_unknown_category', listProps('castle').length === 0);
check('list_prototype_category', listProps('constructor').length === 0);
check('list_number_category', listProps(1).length === 0);
check('get_fountain', getProp('central_fountain')?.category === 'fountain');
check('get_unknown', getProp('castle') === null);
check('get_prototype', getProp('constructor') === null && getProp('__proto__') === null);
check('get_null', getProp(null) === null && getProp(1) === null && getProp({}) === null);

// 소품별 불변식
for (const p of TOWN_V48_PROPS) {
  check(`${p.id}_valid`, validateProp(p).ok === true);
  check(`${p.id}_origin`, p.originY === 0);
  check(`${p.id}_collision_le_half`, p.collisionRadiusM <= p.footprintM / 2);
  check(`${p.id}_mobile_le_desktop`,
    p.budget.mobileTris <= p.budget.desktopTris && p.budget.mobileMeshes <= p.budget.desktopMeshes);
  check(`${p.id}_mobile_caps`,
    p.budget.mobileTris <= BUDGET_CAPS.mobileTris && p.budget.mobileMeshes <= BUDGET_CAPS.mobileMeshes);
  check(`${p.id}_std_subset`, p.stdCodes.every((c) => STD_CODES.includes(c)));
  check(`${p.id}_tags_subset`, p.smoothTags.every((t) => SMOOTH_TAGS.includes(t)));
  check(`${p.id}_parts_sum`,
    p.parts.reduce((s, x) => s + x.tris, 0) <= p.budget.desktopTris);
  if (p.category === 'banner_string') {
    check(`${p.id}_overhead`, p.collisionRadiusM === 0 && p.clearanceHeightM >= BANNER_MIN_CLEARANCE_M);
  } else {
    check(`${p.id}_ground`, p.collisionRadiusM > 0 && p.clearanceHeightM === 0);
  }
}

// 배치/레이아웃
const layout = planLayout();
check('layout_ok', layout.ok === true);
check('layout_count', layout.placementCount === TOWN_V48_PLACEMENTS.length);
check('placements_frozen', Object.isFrozen(TOWN_V48_PLACEMENTS));
check('fountain_at_center', TOWN_V48_PLACEMENTS.some(
  (p) => p.propId === 'central_fountain' && p.x === 0 && p.z === 0 && p.zone === 'plaza_center'));
check('tavern_placed', TOWN_V48_PLACEMENTS.filter((p) => getProp(p.propId).category === 'tavern').length === 1);
check('houses_placed', TOWN_V48_PLACEMENTS.filter((p) => getProp(p.propId).category === 'house').length >= 6);
check('trees_placed', TOWN_V48_PLACEMENTS.filter((p) => getProp(p.propId).category === 'street_tree').length >= 10);
check('banners_placed', TOWN_V48_PLACEMENTS.filter((p) => getProp(p.propId).category === 'banner_string').length >= 4);
for (const z of PLACEMENT_ZONES) check(`zone_list_${z}`, Array.isArray(listPlacements(z)));
check('zone_unknown', listPlacements('dungeon').length === 0);
check('zone_prototype', listPlacements('constructor').length === 0);
const budget = budgetSummary();
check('budget_mobile_le', budget.mobileTris <= budget.desktopTris && budget.mobileMeshes <= budget.desktopMeshes);
check('budget_caps', budget.desktopTris <= LAYOUT_BUDGET_CAPS.desktopTris
  && budget.mobileMeshes <= LAYOUT_BUDGET_CAPS.mobileMeshes);
check('clearance_margin_positive', CLEARANCE_MARGIN_M > 0);
check('bounds_symmetric', TOWN_BOUNDS.minX === -TOWN_BOUNDS.maxX && TOWN_BOUNDS.minZ === -TOWN_BOUNDS.maxZ);

// 모션 샘플 결정론·경계
const m1 = sampleMotion('central_fountain', 1.5);
check('motion_fountain', m1?.kind === 'water_jet' && m1.jetHeightM > 1.5 && m1.jetHeightM < 3.5);
check('motion_deterministic', JSON.stringify(sampleMotion('central_fountain', 1.5)) === JSON.stringify(m1));
check('motion_banner', sampleMotion('banner_string_long', 0)?.kind === 'cloth_wave');
check('motion_tree', sampleMotion('street_tree_round', 0)?.kind === 'leaf_canopy');
check('motion_static_house', sampleMotion('house_cottage', 0)?.kind === 'static');
check('motion_unknown', sampleMotion('castle', 0) === null);
check('motion_negative_t', sampleMotion('central_fountain', -1) === null);
check('motion_huge_t', sampleMotion('central_fountain', 1e250) === null);
check('motion_nan_t', sampleMotion('central_fountain', Number.NaN) === null);
check('motion_bad_phase', sampleMotion('central_fountain', 0, Math.PI * 2) === null);

// 반례: 규격 오염/위반
function mutatedProp(fn) {
  const p = clone(getProp('house_cottage'));
  fn(p);
  return validateProp(p).ok === false;
}
check('reject_huge_footprint', mutatedProp((p) => { p.footprintM = 1e250; }));
check('reject_max_value_height', mutatedProp((p) => { p.heightM = Number.MAX_VALUE; }));
check('reject_collision_over_half', mutatedProp((p) => { p.collisionRadiusM = p.footprintM; }));
check('reject_numeric_name', mutatedProp((p) => { p.nameKo = 123; }));
check('reject_english_only_name', mutatedProp((p) => { p.nameKo = 'Cottage'; }));
check('reject_unknown_category', mutatedProp((p) => { p.category = 'castle'; }));
check('reject_prototype_category', mutatedProp((p) => { p.category = 'constructor'; }));
check('reject_unknown_std', mutatedProp((p) => { p.stdCodes = ['UNOBTAINIUM']; }));
check('reject_dup_std', mutatedProp((p) => { p.stdCodes = ['PINE_WOOD', 'PINE_WOOD']; }));
check('reject_unknown_tag', mutatedProp((p) => { p.smoothTags = ['sparkly']; }));
check('reject_mobile_mesh_500', mutatedProp((p) => { p.budget.mobileMeshes = 500; }));
check('reject_mobile_over_desktop', mutatedProp((p) => { p.budget.mobileTris = p.budget.desktopTris + 1; }));
check('reject_parts_over_budget', mutatedProp((p) => { p.parts[0].tris = p.budget.desktopTris; }));
check('reject_dup_part', mutatedProp((p) => { p.parts[1].name = p.parts[0].name; }));
check('reject_extra_key', mutatedProp((p) => { p.hack = 1; }));
check('reject_missing_key', mutatedProp((p) => { delete p.heightM; }));
check('reject_origin', mutatedProp((p) => { p.originY = 1; }));
check('reject_ground_clearance', mutatedProp((p) => { p.clearanceHeightM = 3; }));
check('reject_banner_low', (() => {
  const p = clone(getProp('banner_string_short'));
  p.clearanceHeightM = 2.0;
  return validateProp(p).ok === false;
})());
check('reject_null_prop', validateProp(null).ok === false);
check('reject_array_prop', validateProp([]).ok === false);

// 던지는 getter 미실행 (descriptor 스냅샷)
let getterCalls = 0;
const evil = clone(getProp('house_cottage'));
Object.defineProperty(evil, 'footprintM', {
  enumerable: true,
  get() { getterCalls++; throw new Error('boom'); },
});
check('getter_rejected', validateProp(evil).ok === false);
check('getter_not_called', getterCalls === 0);
const evilNested = clone(getProp('house_cottage'));
Object.defineProperty(evilNested.budget, 'mobileTris', {
  enumerable: false,
  get() { getterCalls++; throw new Error('boom'); },
});
check('nested_getter_rejected', validateProp(evilNested).ok === false);
check('nested_getter_not_called', getterCalls === 0);

// sparse 배열 거부
const sparseStd = clone(getProp('house_cottage'));
sparseStd.stdCodes = ['PINE_WOOD', , 'TERRACOTTA'];
check('reject_sparse_std', validateProp(sparseStd).ok === false);
const sparseCatalog = clone(TOWN_V48_PROPS);
delete sparseCatalog[3];
check('reject_sparse_catalog', validateCatalog(sparseCatalog).ok === false);

// 카탈로그 반례
check('reject_dup_catalog_id', (() => {
  const c = clone(TOWN_V48_PROPS);
  c[1].id = c[0].id;
  return validateCatalog(c).ok === false;
})());
check('reject_two_fountains', (() => {
  const c = clone(TOWN_V48_PROPS);
  const extra = clone(getProp('central_fountain'));
  extra.id = 'second_fountain';
  c.push(extra);
  return validateCatalog(c).ok === false;
})());
check('reject_missing_tavern', validateCatalog(
  clone(TOWN_V48_PROPS).filter((p) => p.category !== 'tavern')).ok === false);

// 배치 반례
function mutatedLayout(fn) {
  const list = clone(TOWN_V48_PLACEMENTS);
  fn(list);
  return planLayout(list).ok === false;
}
check('reject_dup_placement', mutatedLayout((l) => { l[1].placementId = l[0].placementId; }));
check('reject_unknown_prop_placement', mutatedLayout((l) => { l[1].propId = 'castle'; }));
check('reject_prototype_prop_placement', mutatedLayout((l) => { l[1].propId = 'constructor'; }));
check('reject_out_of_bounds', mutatedLayout((l) => { l[1].x = 999; }));
check('reject_huge_coord', mutatedLayout((l) => { l[1].z = 1e250; }));
check('reject_rotation_360', mutatedLayout((l) => { l[1].rotationYDeg = 360; }));
check('reject_negative_rotation', mutatedLayout((l) => { l[1].rotationYDeg = -10; }));
check('reject_scale_huge', mutatedLayout((l) => { l[1].scale = 3; }));
check('reject_unknown_zone', mutatedLayout((l) => { l[1].zone = 'dungeon'; }));
check('reject_fountain_off_center', mutatedLayout((l) => { l[0].x = 5; }));
check('reject_no_fountain', mutatedLayout((l) => { l.splice(0, 1); }));
check('reject_two_fountain_placements', mutatedLayout((l) => {
  const extra = clone(l[0]);
  extra.placementId = 'fountain_second';
  l.push(extra);
}));
check('reject_overlap_house_on_fountain', mutatedLayout((l) => {
  const house = l.find((p) => p.placementId === 'house_north_1');
  house.x = 6; house.z = 0; house.zone = 'plaza_ring';
}));
check('reject_plaza_intrusion', mutatedLayout((l) => {
  const house = l.find((p) => p.placementId === 'house_north_1');
  house.x = 0; house.z = -16;
}));
check('reject_extra_placement_key', mutatedLayout((l) => { l[1].hack = true; }));
check('reject_empty_layout', planLayout([]).ok === false);
check('reject_null_layout', planLayout(null).ok === false);
const sparseLayout = clone(TOWN_V48_PLACEMENTS);
delete sparseLayout[2];
check('reject_sparse_layout', planLayout(sparseLayout).ok === false);
let layoutGetterCalls = 0;
const evilLayout = clone(TOWN_V48_PLACEMENTS);
Object.defineProperty(evilLayout[1], 'x', {
  enumerable: true,
  get() { layoutGetterCalls++; throw new Error('boom'); },
});
check('layout_getter_rejected', planLayout(evilLayout).ok === false);
check('layout_getter_not_called', layoutGetterCalls === 0);

console.log(`AAA2 town_v48_props_v47 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
