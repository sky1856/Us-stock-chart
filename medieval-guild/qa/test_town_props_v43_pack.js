// KK1 자체 QA — 데이터 정의 수준만 검증한다. 로드/렌더/판정 검증 아님.
import {
  VERIFICATION_LEVELS, MODULE_VERIFICATION, STD_CODES,
  EXISTING_SMOOTH_TAGS, NEW_SMOOTH_TAGS, TOWN_PROPS, TOWN_PROP_IDS,
  listTownProps, getTownProp, validateTownProps, budgetSummary,
  checkPlacementClearance, sampleMotion, planDispose,
} from '../src/dungeon/town_props_v43_pack.js';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass++;
  else { fail++; console.error(`FAIL ${name}`); }
}
const clone = () => JSON.parse(JSON.stringify(TOWN_PROPS));

// 검증 수준 구분
check('level_data', VERIFICATION_LEVELS.DATA_DEFINITION === 'data_definition');
check('level_load', VERIFICATION_LEVELS.LOAD === 'load');
check('level_render', VERIFICATION_LEVELS.RENDER === 'render');
check('level_judgment', VERIFICATION_LEVELS.JUDGMENT === 'judgment');
check('module_level', MODULE_VERIFICATION.level === 'data_definition');
check('load_unverified', MODULE_VERIFICATION.loadVerified === false);
check('render_unverified', MODULE_VERIFICATION.renderVerified === false);
check('judgment_unverified', MODULE_VERIFICATION.judgmentVerified === false);
check('hypotheses', MODULE_VERIFICATION.numbersAreTestHypotheses === true);

// 기본 구성
check('count_8', TOWN_PROPS.length === 8);
check('ids_match', JSON.stringify(TOWN_PROP_IDS) === JSON.stringify(TOWN_PROPS.map((x) => x.id)));
check('unique_ids', new Set(TOWN_PROP_IDS).size === 8);
check('list_same', listTownProps() === TOWN_PROPS);
check('frozen_props', Object.isFrozen(TOWN_PROPS));
check('std_exact', JSON.stringify(STD_CODES) === JSON.stringify(['PINE_WOOD', 'DARK_IRON', 'ANCIENT_STONE', 'GOLD_TRIM']));
check('existing_tags', EXISTING_SMOOTH_TAGS.length === 5);
check('new_tags', NEW_SMOOTH_TAGS.length === 6);
for (const id of ['market_cart', 'iron_street_lamp', 'canopy_stall', 'weapon_armor_rack',
  'well_bucket', 'barrel_crate_cluster', 'signpost', 'tavern_table_bench']) {
  check(`get_${id}`, getTownProp(id)?.id === id);
}
check('get_unknown', getTownProp('castle') === null);
check('get_null', getTownProp(null) === null);
check('get_number', getTownProp(1) === null);
check('get_object', getTownProp({}) === null);

// 항목별 데이터 불변식
for (const x of TOWN_PROPS) {
  check(`${x.id}_frozen`, Object.isFrozen(x) && Object.isFrozen(x.parts) && Object.isFrozen(x.budget));
  check(`${x.id}_names`, !!x.nameKo && !!x.nameEn && !!x.description);
  check(`${x.id}_origin`, x.originY === 0);
  check(`${x.id}_size`, x.footprintM > 0 && x.heightM > 0);
  check(`${x.id}_parts`, x.parts.length >= 3);
  check(`${x.id}_part_ids_unique`, new Set(x.parts.map((p) => p.id)).size === x.parts.length);
  check(`${x.id}_std_allowed`, x.parts.every((p) => p.stdCodes.every((c) => STD_CODES.includes(c))));
  check(`${x.id}_tags_known`, x.parts.every((p) => [...p.smoothTags, ...p.newSmoothTags]
    .every((t) => [...EXISTING_SMOOTH_TAGS, ...NEW_SMOOTH_TAGS].includes(t))));
  check(`${x.id}_mobile_lod`, x.budget.mobile.tris < x.budget.desktop.tris
    && x.budget.mobile.verts < x.budget.desktop.verts
    && x.budget.mobile.meshes <= x.budget.desktop.meshes);
  check(`${x.id}_collision_inside`, x.collision.radiusM * 2 <= x.footprintM
    && x.collision.heightM <= x.heightM && x.collision.blocksMovement === true);
  check(`${x.id}_placement`, x.placement.surface === 'ground' && x.placement.rotatable === true);
  check(`${x.id}_dispose`, x.dispose.sharedCache === 'preserve'
    && x.dispose.instanceOwned === 'dispose_exactly_once'
    && x.dispose.unknownOwnership === 'fail_closed_preserve');
  check(`${x.id}_verification`, x.verification.level === 'data_definition'
    && x.verification.renderVerified === false);
}
const usedStd = new Set(TOWN_PROPS.flatMap((x) => x.parts.flatMap((p) => p.stdCodes)));
check('all_std_used', STD_CODES.every((c) => usedStd.has(c)));
check('lamp_light', getTownProp('iron_street_lamp').light.radiusM > 0
  && getTownProp('iron_street_lamp').light.flickerAmp < 1);

// 정상 검증과 예산
check('validate_default', validateTownProps().ok === true);
check('validate_clone', validateTownProps(clone()).ok === true);
check('validate_errors_empty', validateTownProps().errors.length === 0);
const desktop = budgetSummary('desktop');
const mobile = budgetSummary('mobile');
check('budget_desktop_positive', desktop.tris > 0 && desktop.verts > 0 && desktop.meshes > 0);
check('budget_mobile_smaller', mobile.tris < desktop.tris && mobile.verts < desktop.verts);
check('budget_bad_tier', budgetSummary('tablet') === null);
check('budget_null_tier', budgetSummary(null) === null);

// 배치 간격 경계
for (const x of TOWN_PROPS) {
  check(`${x.id}_clearance_exact`, checkPlacementClearance(x.id, x.placement.minClearanceM).ok === true);
  check(`${x.id}_clearance_below`, checkPlacementClearance(x.id, x.placement.minClearanceM - 0.001).ok === false);
}
check('clearance_unknown', checkPlacementClearance('nope', 1) === null);
check('clearance_nan', checkPlacementClearance('market_cart', NaN) === null);
check('clearance_negative', checkPlacementClearance('market_cart', -1) === null);
check('clearance_string', checkPlacementClearance('market_cart', '1') === null);

// 결정론 모션
for (const x of TOWN_PROPS) {
  const a = sampleMotion(x.id, 1.25, 0.3);
  const b = sampleMotion(x.id, 1.25, 0.3);
  check(`${x.id}_motion_deterministic`, JSON.stringify(a) === JSON.stringify(b));
  check(`${x.id}_motion_finite`, Number.isFinite(a.offsetM) && Number.isFinite(a.lightScale));
  if (x.motion.type === 'none') check(`${x.id}_motion_none`, a.offsetM === 0 && a.lightScale === 1);
}
check('lamp_flicker_range', (() => {
  const v = sampleMotion('iron_street_lamp', 0.25).lightScale;
  return v >= 0.92 && v <= 1.08;
})());
check('motion_unknown', sampleMotion('nope', 0) === null);
check('motion_negative_t', sampleMotion('canopy_stall', -1) === null);
check('motion_nan_t', sampleMotion('canopy_stall', NaN) === null);
check('motion_inf_phase', sampleMotion('canopy_stall', 0, Infinity) === null);
check('motion_overflow', sampleMotion('canopy_stall', Number.MAX_VALUE) === null);
check('motion_string_t', sampleMotion('canopy_stall', '1') === null);

// dispose 소유권
check('dispose_instance', JSON.stringify(planDispose([{ id: 'a', ownership: 'instance' }]))
  === JSON.stringify({ dispose: ['a'], preserve: [] }));
check('dispose_shared', JSON.stringify(planDispose([{ id: 'a', ownership: 'shared' }]))
  === JSON.stringify({ dispose: [], preserve: ['a'] }));
check('dispose_unknown', JSON.stringify(planDispose([{ id: 'a', ownership: 'unknown' }]))
  === JSON.stringify({ dispose: [], preserve: ['a'] }));
check('dispose_mixed_order1', planDispose([
  { id: 'a', ownership: 'instance' }, { id: 'a', ownership: 'shared' },
]).preserve.includes('a'));
check('dispose_mixed_order2', planDispose([
  { id: 'a', ownership: 'shared' }, { id: 'a', ownership: 'instance' },
]).preserve.includes('a'));
check('dispose_duplicate_instance_once', planDispose([
  { id: 'a', ownership: 'instance' }, { id: 'a', ownership: 'instance' },
]).dispose.length === 1);
check('dispose_empty', JSON.stringify(planDispose([])) === JSON.stringify({ dispose: [], preserve: [] }));
check('dispose_not_array', planDispose(null) === null);
check('dispose_sparse', planDispose([,]) === null);
check('dispose_bad_id', planDispose([{ id: '', ownership: 'instance' }]) === null);
check('dispose_bad_item', planDispose(['a']) === null);

// 오염 입력 fail-closed
function mutated(name, fn) {
  const items = clone();
  fn(items);
  check(name, validateTownProps(items).ok === false);
}
check('validate_not_array', validateTownProps(null).ok === false);
check('validate_object', validateTownProps({}).ok === false);
mutated('mut_count', (a) => a.pop());
mutated('mut_extra', (a) => a.push(a[0]));
mutated('mut_sparse', (a) => { delete a[2]; });
mutated('mut_order', (a) => { [a[0], a[1]] = [a[1], a[0]]; });
mutated('mut_name', (a) => { a[0].nameKo = ''; });
mutated('mut_origin', (a) => { a[0].originY = 0.1; });
mutated('mut_footprint_nan', (a) => { a[0].footprintM = NaN; });
mutated('mut_height_zero', (a) => { a[0].heightM = 0; });
mutated('mut_parts_empty', (a) => { a[0].parts = []; });
mutated('mut_part_duplicate', (a) => { a[0].parts[1].id = a[0].parts[0].id; });
mutated('mut_std_unknown', (a) => { a[0].parts[0].stdCodes = ['STEEL_BLADE']; });
mutated('mut_std_duplicate', (a) => { a[0].parts[0].stdCodes = ['PINE_WOOD', 'PINE_WOOD']; });
mutated('mut_tag_unknown', (a) => { a[0].parts[0].smoothTags = ['unknownTag']; });
mutated('mut_tag_duplicate', (a) => { a[1].parts[0].smoothTags = ['kitRock', 'kitRock']; });
mutated('mut_budget_float', (a) => { a[0].budget.mobile.tris = 1.5; });
mutated('mut_budget_zero', (a) => { a[0].budget.desktop.meshes = 0; });
mutated('mut_mobile_gt', (a) => { a[0].budget.mobile.tris = a[0].budget.desktop.tris + 1; });
mutated('mut_collision_shape', (a) => { a[0].collision.shape = 'sphere'; });
mutated('mut_collision_wide', (a) => { a[0].collision.radiusM = 99; });
mutated('mut_collision_tall', (a) => { a[0].collision.heightM = 99; });
mutated('mut_collision_pass_through', (a) => { a[0].collision.blocksMovement = false; });
mutated('mut_placement_surface', (a) => { a[0].placement.surface = 'wall'; });
mutated('mut_placement_clearance', (a) => { a[0].placement.minClearanceM = -1; });
mutated('mut_motion_random_type', (a) => { a[0].motion.type = 'random'; });
mutated('mut_motion_not_deterministic', (a) => { a[2].motion.deterministic = false; });
mutated('mut_motion_none_amp', (a) => { a[0].motion.ampM = 1; });
mutated('mut_dispose_shared', (a) => { a[0].dispose.sharedCache = 'dispose'; });
mutated('mut_dispose_unknown', (a) => { a[0].dispose.unknownOwnership = 'dispose'; });
mutated('mut_verification_render', (a) => { a[0].verification.renderVerified = true; });
mutated('mut_lamp_light_missing', (a) => { delete a[1].light; });
mutated('mut_lamp_flicker', (a) => { a[1].light.flickerAmp = 1; });
mutated('mut_std_coverage', (a) => {
  for (const x of a) for (const p of x.parts) {
    p.stdCodes = p.stdCodes.map((c) => (c === 'GOLD_TRIM' ? 'DARK_IRON' : c));
    p.stdCodes = [...new Set(p.stdCodes)];
  }
});

// DOT 반례 회귀 (PR #1 7879952278)
mutated('dot_mobile_meshes_500', (a) => { a[0].budget.mobile.meshes = 500; });
mutated('dot_mobile_verts_gt', (a) => { a[0].budget.mobile.verts = a[0].budget.desktop.verts + 1; });
mutated('dot_mobile_meshes_gt_by_one', (a) => { a[0].budget.mobile.meshes = a[0].budget.desktop.meshes + 1; });
mutated('dot_std_sparse', (a) => { a[0].parts[0].stdCodes = Array(1); });
mutated('dot_std_sparse_mixed', (a) => { a[0].parts[0].stdCodes = ['PINE_WOOD', ,]; });
mutated('dot_new_tag_in_smooth', (a) => { a[0].parts[1].smoothTags = ['townCartWheel']; a[0].parts[1].newSmoothTags = []; });
mutated('dot_existing_tag_in_new', (a) => { a[1].parts[0].smoothTags = []; a[1].parts[0].newSmoothTags = ['kitRock']; });
mutated('dot_smooth_sparse', (a) => { a[1].parts[0].smoothTags = Array(1); });
mutated('dot_new_tag_sparse', (a) => { a[0].parts[1].newSmoothTags = Array(1); });

console.log(`KK1 town_props_v43_pack QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
