// PP1 QA — 항구 소품 키트 v4.4 데이터 정의 검증 (node 실행)
import {
  HARBOR_PROPS, HARBOR_PROP_IDS, HARBOR_LIMITS, STD_CODES,
  EXISTING_SMOOTH_TAGS, NEW_SMOOTH_TAGS, MODULE_VERIFICATION,
  getHarborProp, validateHarborProps, selectBudget, sampleMotion, planDispose,
} from '../src/dungeon/harbor_props_v44.js';

let pass = 0; let fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const clone = () => JSON.parse(JSON.stringify(HARBOR_PROPS));
const bad = (mutate, name) => {
  const items = clone(); mutate(items);
  let r; let threw = false;
  try { r = validateHarborProps(items); } catch { threw = true; }
  ok(!threw && r && r.ok === false && r.errors.length > 0, name);
};

// 기본 카탈로그
ok(HARBOR_PROPS.length === 10, 'count_10');
ok(new Set(HARBOR_PROP_IDS).size === 10, 'ids_unique');
for (const id of ['wooden_pier_deck', 'mooring_bollard', 'salt_barrel', 'crate_stack',
  'rope_coil', 'gangplank', 'harbor_lantern_post', 'beacon_brazier',
  'fishing_net_rack', 'ship_anchor']) ok(!!getHarborProp(id), `has_${id}`);
ok(validateHarborProps().ok === true, 'catalog_valid');
ok(MODULE_VERIFICATION.level === 'data_definition'
  && !MODULE_VERIFICATION.loadVerified && !MODULE_VERIFICATION.renderVerified
  && !MODULE_VERIFICATION.judgmentVerified, 'verification_levels');
ok(Object.isFrozen(HARBOR_PROPS) && HARBOR_PROPS.every((p) => Object.isFrozen(p)), 'frozen');

// 모바일 예산: 소품별 상한 명시 + mobile <= desktop (축별)
for (const p of HARBOR_PROPS) {
  for (const axis of ['tris', 'verts', 'meshes']) {
    ok(Number.isInteger(p.budget.mobile[axis]) && p.budget.mobile[axis] > 0, `mobile_pos_${p.id}_${axis}`);
    ok(p.budget.mobile[axis] <= p.budget.desktop[axis], `mobile_le_desktop_${p.id}_${axis}`);
  }
  ok(p.budget.mobile.tris <= HARBOR_LIMITS.mobileTris, `mobile_cap_tris_${p.id}`);
  ok(p.budget.mobile.verts <= HARBOR_LIMITS.mobileVerts, `mobile_cap_verts_${p.id}`);
  ok(p.budget.mobile.meshes <= HARBOR_LIMITS.mobileMeshes, `mobile_cap_meshes_${p.id}`);
  ok(p.originY === 0, `originY_${p.id}`);
  ok(p.stdCodes.every((c) => STD_CODES.includes(c)), `std_${p.id}`);
  ok(p.smoothTags.every((t) => EXISTING_SMOOTH_TAGS.includes(t)), `smooth_${p.id}`);
  ok(p.newSmoothTags.every((t) => NEW_SMOOTH_TAGS.includes(t)), `new_smooth_${p.id}`);
}

// selectBudget
ok(selectBudget('salt_barrel', true) === getHarborProp('salt_barrel').budget.mobile, 'select_mobile');
ok(selectBudget('salt_barrel', false) === getHarborProp('salt_barrel').budget.desktop, 'select_desktop');
ok(selectBudget('salt_barrel') === getHarborProp('salt_barrel').budget.desktop, 'select_default');
ok(selectBudget('nope', true) === null, 'select_unknown');
ok(selectBudget('salt_barrel', 'yes') === null, 'select_bad_flag');
ok(selectBudget(42, true) === null, 'select_bad_id');

// 반례: 예산
bad((it) => { it[0].budget.mobile.tris = it[0].budget.desktop.tris + 1; }, 'mobile_tris_gt_desktop');
bad((it) => { it[0].budget.mobile.verts = it[0].budget.desktop.verts + 1; }, 'mobile_verts_gt_desktop');
bad((it) => { it[0].budget.mobile.meshes = it[0].budget.desktop.meshes + 1; }, 'mobile_meshes_gt_desktop');
bad((it) => { it[0].budget.mobile.meshes = 500; }, 'mobile_meshes_500');
bad((it) => { it[0].budget.mobile.tris = HARBOR_LIMITS.mobileTris + 1; it[0].budget.desktop.tris = HARBOR_LIMITS.desktopTris; }, 'mobile_tris_over_cap');
bad((it) => { it[0].budget.desktop.verts = 1e9; }, 'desktop_verts_huge');
bad((it) => { it[0].budget.mobile.tris = 0; }, 'mobile_tris_zero');
bad((it) => { it[0].budget.mobile.tris = 1.5; }, 'mobile_tris_fraction');
bad((it) => { it[0].budget = null; }, 'budget_null');
bad((it) => { delete it[0].budget.mobile; }, 'budget_no_mobile');

// 반례: 구조/오염
bad((it) => { it[1].id = it[0].id; }, 'duplicate_id');
bad((it) => { it.pop(); }, 'missing_item');
bad((it) => { it[0].category = 'light'; }, 'category_swapped');
bad((it) => { it[0].nameKo = 23; }, 'name_number');
bad((it) => { it[0].nameEn = '  '; }, 'name_blank');
bad((it) => { it[0].stdCodes = Array(1); }, 'std_sparse');
bad((it) => { it[0].stdCodes = ['NOPE']; }, 'std_unknown');
bad((it) => { it[0].smoothTags = ['kitWoodPlank']; }, 'new_tag_in_existing');
bad((it) => { it[0].newSmoothTags = ['kitRock']; }, 'existing_tag_in_new');
bad((it) => { it[0].parts = [null]; }, 'parts_null');
bad((it) => { it[0].parts = []; }, 'parts_empty');
bad((it) => { it[0].footprintM = Number.MAX_VALUE; }, 'footprint_max');
bad((it) => { it[0].heightM = NaN; }, 'height_nan');
bad((it) => { it[0].collisionRadiusM = -1; }, 'collision_negative');
// footprintM=전체 폭: 반경은 절반을 넘을 수 없다 (닷 반례: 폭 0.7m 말뚝 반경 0.7m)
bad((it) => { it[1].collisionRadiusM = 0.7; }, 'collision_radius_equals_full_width');
bad((it) => { it[1].collisionRadiusM = 0.350001; }, 'collision_radius_over_half');
bad((it) => { it[1].collisionRadiusM = Number.MAX_VALUE; }, 'collision_radius_max');
for (const p of HARBOR_PROPS) {
  ok(p.collisionRadiusM <= p.footprintM / 2, `collision_le_half_${p.id}`);
  ok(p.collisionMarginException === undefined, `collision_no_unmarked_margin_${p.id}`);
}
{
  const items = clone(); items[1].collisionRadiusM = 0.35; // 경계값 = 절반은 허용
  ok(validateHarborProps(items).ok === true, 'collision_radius_half_boundary_ok');
}
// 명시 예외: 사유 코드 + 상한 이내 여유만 허용
{
  const items = clone();
  items[1].collisionRadiusM = 0.5;
  items[1].collisionMarginException = { marginM: 0.15, reasonCode: 'gameplay_clearance' };
  ok(validateHarborProps(items).ok === true, 'collision_margin_marked_ok');
}
bad((it) => {
  it[1].collisionRadiusM = 0.5;
  it[1].collisionMarginException = { marginM: 0.15 };
}, 'collision_margin_no_reason');
bad((it) => {
  it[1].collisionRadiusM = 0.5;
  it[1].collisionMarginException = { marginM: 0.15, reasonCode: 'because' };
}, 'collision_margin_bad_reason');
bad((it) => {
  it[1].collisionRadiusM = 0.7;
  it[1].collisionMarginException = { marginM: 0.15, reasonCode: 'gameplay_clearance' };
}, 'collision_margin_radius_beyond_margin');
bad((it) => {
  it[1].collisionRadiusM = 0.7;
  it[1].collisionMarginException = { marginM: 0.36, reasonCode: 'gameplay_clearance' };
}, 'collision_margin_over_half_footprint');
bad((it) => {
  it[1].collisionMarginException = { marginM: 0.15, reasonCode: 'gameplay_clearance' };
}, 'collision_margin_unnecessary');
bad((it) => {
  it[1].collisionRadiusM = 0.5;
  it[1].collisionMarginException = { marginM: NaN, reasonCode: 'gameplay_clearance' };
}, 'collision_margin_nan');
bad((it) => {
  it[1].collisionRadiusM = 0.5;
  it[1].collisionMarginException = null;
}, 'collision_margin_null');
bad((it) => { it[0].originY = 0.5; }, 'originY_nonzero');
bad((it) => { it[6].light.intensity = Infinity; }, 'light_infinity');
bad((it) => { it[0].motion.deterministic = false; }, 'motion_nondet');
ok(validateHarborProps(null).ok === false, 'not_array_null');
ok(validateHarborProps('x').ok === false, 'not_array_str');
ok(validateHarborProps(new Array(3)).ok === false, 'sparse_catalog');
ok(validateHarborProps([null, ...clone()]).ok === false, 'null_entry');
// 던지는 getter: 예외 전파 없이 fail-closed
{
  const items = clone();
  Object.defineProperty(items[0], 'id', { enumerable: true, get() { throw new Error('boom'); } });
  let r; let threw = false;
  try { r = validateHarborProps(items); } catch { threw = true; }
  ok(!threw && r.ok === false, 'throwing_id_getter');
}

// sampleMotion 결정론 + 비유한 fail-closed
const m1 = sampleMotion('harbor_lantern_post', 1.25);
const m2 = sampleMotion('harbor_lantern_post', 1.25);
ok(m1 && m2 && m1.offsetM === m2.offsetM && m1.flicker === m2.flicker, 'motion_deterministic');
ok(Math.abs(m1.offsetM) <= 0.02, 'motion_amp_bound');
ok(sampleMotion('salt_barrel', 3).offsetM === 0, 'motion_none_zero');
ok(sampleMotion('harbor_lantern_post', Number.MAX_VALUE) === null, 'motion_max_value');
ok(sampleMotion('harbor_lantern_post', NaN) === null, 'motion_nan');
ok(sampleMotion('harbor_lantern_post', 1, Infinity) === null, 'motion_phase_inf');
ok(sampleMotion('nope', 1) === null, 'motion_unknown');

// planDispose 소유권
ok(JSON.stringify(planDispose([
  { id: 'a', ownership: 'instance' }, { id: 'b', ownership: 'shared' },
])) === JSON.stringify({ dispose: ['a'], preserve: ['b'] }), 'dispose_basic');
ok(planDispose([{ id: 'a', ownership: 'instance' }, { id: 'a', ownership: 'shared' }])
  .preserve.includes('a'), 'dispose_conflict_preserve');
ok(planDispose([{ id: 'a', ownership: 'shared' }, { id: 'a', ownership: 'instance' }])
  .preserve.includes('a'), 'dispose_conflict_order_independent');
ok(planDispose([{ id: 'a', ownership: 'unknown' }]).preserve.includes('a'), 'dispose_unknown_preserve');
ok(planDispose([{ id: 'a', ownership: 'instance' }, { id: 'a', ownership: 'instance' }])
  .dispose.length === 1, 'dispose_exactly_once');
ok(planDispose(null) === null, 'dispose_not_array');
ok(planDispose([null]) === null, 'dispose_null_entry');
ok(planDispose([{ id: 7, ownership: 'instance' }]) === null, 'dispose_bad_id');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
