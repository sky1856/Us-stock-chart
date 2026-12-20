// LL3 자체 QA — 데이터 정의 수준만 검증한다. 로드/렌더/판정 검증 아님.
import {
  VERIFICATION_LEVELS, MODULE_VERIFICATION, AURA_STD_CODES,
  INTERACTION_PHASES, NPC_EMOTES, NPC_IDS,
  listNpcEmotes, getNpcEmote, getMotion, phaseForDistance,
  validateNpcEmotes, sampleMotion, planAura, planDispose,
} from '../src/dungeon/npc_emote_3d_v43.js';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass++;
  else { fail++; console.error(`FAIL ${name}`); }
}
const clone = () => JSON.parse(JSON.stringify(NPC_EMOTES));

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
check('count_4', NPC_EMOTES.length === 4);
check('ids', JSON.stringify(NPC_IDS) === JSON.stringify(
  ['blacksmith', 'merchant', 'innkeeper', 'choco_goddess']));
check('list_same', listNpcEmotes() === NPC_EMOTES);
check('frozen', Object.isFrozen(NPC_EMOTES));
check('aura_codes', JSON.stringify(AURA_STD_CODES) === JSON.stringify(['RUNE_GLOW', 'GOLD_TRIM']));
check('phases', INTERACTION_PHASES.length === 6);
for (const id of NPC_IDS) check(`get_${id}`, getNpcEmote(id)?.id === id);
check('get_unknown', getNpcEmote('king') === null);
check('get_null', getNpcEmote(null) === null);
check('get_undefined', getNpcEmote(undefined) === null);
check('get_number', getNpcEmote(1) === null);
check('get_object', getNpcEmote({}) === null);
check('get_array', getNpcEmote([]) === null);

// 항목별 불변식
for (const n of NPC_EMOTES) {
  check(`${n.id}_frozen`, Object.isFrozen(n) && Object.isFrozen(n.motions)
    && Object.isFrozen(n.headTurn));
  check(`${n.id}_names`, !!n.nameKo && !!n.nameEn && !!n.description);
  check(`${n.id}_origin`, n.originY === 0);
  check(`${n.id}_radius_order`, n.talkRadiusM < n.greetRadiusM
    && n.greetRadiusM < n.approachRadiusM);
  check(`${n.id}_motions`, n.motions.length >= 5);
  check(`${n.id}_motion_ids_unique`,
    new Set(n.motions.map((m) => m.id)).size === n.motions.length);
  for (const p of ['idle', 'approach', 'greet', 'talk', 'farewell']) {
    check(`${n.id}_phase_${p}`, n.motions.some((m) => m.phase === p));
  }
  for (const m of n.motions) {
    check(`${n.id}_${m.id}_timing`, m.startSec <= m.peakSec && m.peakSec <= m.endSec);
    check(`${n.id}_${m.id}_yaw`, Math.abs(m.headYawDeg) <= n.headTurn.maxYawDeg);
    check(`${n.id}_${m.id}_pitch`, Math.abs(m.headPitchDeg) <= n.headTurn.maxPitchDeg);
    check(`${n.id}_${m.id}_amp`, m.gestureAmp >= 0 && m.gestureAmp <= 1
      && m.auraIntensity >= 0 && m.auraIntensity <= 1);
    check(`${n.id}_${m.id}_deterministic`, m.deterministic === true);
  }
  if (n.aura) {
    check(`${n.id}_aura_code`, AURA_STD_CODES.includes(n.aura.stdCode));
    check(`${n.id}_aura_mobile`, n.aura.budget.mobile.particles
      <= n.aura.budget.desktop.particles);
    check(`${n.id}_aura_mobile_meshes`, n.aura.budget.mobile.meshes
      <= n.aura.budget.desktop.meshes);
    check(`${n.id}_bless_motion`, n.motions.some((m) => m.phase === 'bless'));
  }
}
check('merchant_no_aura', getNpcEmote('merchant').aura === null);

// 전체 검증 통과
const okResult = validateNpcEmotes(NPC_EMOTES);
check('validate_ok', okResult.ok === true && okResult.errors.length === 0);
check('validate_clone_ok', validateNpcEmotes(clone()).ok === true);

// 오염 입력 fail-closed (예외 없이 ok:false)
for (const [name, input] of [
  ['null', null], ['undefined', undefined], ['number', 42], ['string', 'x'],
  ['object', {}], ['empty', []], ['null_item', [null]],
  ['undefined_item', [undefined]], ['number_item', [42]], ['array_item', [[]]],
]) {
  let r;
  let threw = false;
  try { r = validateNpcEmotes(input); } catch { threw = true; }
  check(`validate_bad_${name}`, !threw && r.ok === false && r.errors.length > 0);
}
// sparse 배열
{
  const sparse = clone();
  delete sparse[1];
  const r = validateNpcEmotes(sparse);
  check('validate_sparse_list', r.ok === false && r.errors.includes('list:sparse-slot'));
  const sparseMotions = clone();
  delete sparseMotions[0].motions[1];
  const r2 = validateNpcEmotes(sparseMotions);
  check('validate_sparse_motions', r2.ok === false
    && r2.errors.includes('motion:sparse-slot'));
  const nullMotion = clone();
  nullMotion[0].motions[0] = null;
  check('validate_null_motion', validateNpcEmotes(nullMotion).ok === false);
  const nonArrayMotions = clone();
  nonArrayMotions[0].motions = 1;
  check('validate_nonarray_motions', validateNpcEmotes(nonArrayMotions).ok === false);
  const nullMotions = clone();
  nullMotions[0].motions = null;
  check('validate_null_motions', validateNpcEmotes(nullMotions).ok === false);
}
// 비유한/오염 값
for (const [name, mutate] of [
  ['nan_radius', (c) => { c[0].approachRadiusM = NaN; }],
  ['inf_radius', (c) => { c[0].greetRadiusM = Infinity; }],
  ['neg_radius', (c) => { c[0].talkRadiusM = -1; }],
  ['radius_order', (c) => { c[0].talkRadiusM = 99; }],
  ['nan_timing', (c) => { c[0].motions[0].peakSec = NaN; }],
  ['inf_yaw', (c) => { c[0].motions[0].headYawDeg = Infinity; }],
  ['timing_order', (c) => { c[0].motions[0].peakSec = 99; }],
  ['yaw_over', (c) => { c[0].motions[0].headYawDeg = 89; }],
  ['gesture_over', (c) => { c[0].motions[0].gestureAmp = 2; }],
  ['aura_over', (c) => { c[0].motions[0].auraIntensity = -0.5; }],
  ['bad_phase', (c) => { c[0].motions[0].phase = 'dance'; }],
  ['dup_npc', (c) => { c[1].id = c[0].id; }],
  ['dup_motion', (c) => { c[0].motions[1].id = c[0].motions[0].id; }],
  ['bad_aura_code', (c) => { c[0].aura.stdCode = 'STEEL_BLADE'; }],
  ['aura_mobile_over', (c) => { c[0].aura.budget.mobile.particles = 99999; }],
  ['aura_mobile_meshes_over', (c) => {
    c[0].aura.budget.mobile.meshes = c[0].aura.budget.desktop.meshes + 1;
  }],
  ['merchant_aura_motion', (c) => {
    c[1].motions[0].auraIntensity = 0.5;
  }],
  ['missing_phase', (c) => {
    c[0].motions = c[0].motions.filter((m) => m.phase !== 'farewell');
  }],
  ['loop_no_period', (c) => { c[0].motions[0].periodSec = 0; }],
  ['oneshot_period', (c) => { c[0].motions[1].periodSec = 1; }],
]) {
  const c = clone();
  mutate(c);
  let r;
  let threw = false;
  try { r = validateNpcEmotes(c); } catch { threw = true; }
  check(`validate_bad_${name}`, !threw && r.ok === false);
}

// 회귀: 모바일 메시가 데스크톱 상한을 넘으면 거부, 동일값은 허용
{
  const over = clone();
  over[0].aura.budget.mobile.meshes = over[0].aura.budget.desktop.meshes + 1;
  const rOver = validateNpcEmotes(over);
  check('aura_mobile_meshes_over_error', rOver.ok === false
    && rOver.errors.includes('aura:mobile-over-desktop:meshes'));
  const equal = clone();
  equal[0].aura.budget.mobile.meshes = equal[0].aura.budget.desktop.meshes;
  check('aura_mobile_meshes_equal_ok', validateNpcEmotes(equal).ok === true);
}

// 거리 → 단계
check('phase_talk', phaseForDistance('blacksmith', 1.0) === 'talk');
check('phase_greet', phaseForDistance('blacksmith', 2.0) === 'greet');
check('phase_approach', phaseForDistance('blacksmith', 4.0) === 'approach');
check('phase_idle', phaseForDistance('blacksmith', 10) === 'idle');
check('phase_boundary_talk', phaseForDistance('blacksmith', 1.6) === 'talk');
for (const [name, args] of [
  ['null_npc', [null, 1]], ['unknown', ['king', 1]], ['nan', ['merchant', NaN]],
  ['inf', ['merchant', Infinity]], ['neg', ['merchant', -1]],
  ['string', ['merchant', '1']], ['null_dist', ['merchant', null]],
  ['undefined_dist', ['merchant', undefined]], ['array_dist', ['merchant', []]],
]) {
  check(`phase_bad_${name}`, phaseForDistance(...args) === null);
}

// 모션 샘플
{
  const peak = sampleMotion('blacksmith', 'enhance_aura', 1.1);
  check('sample_peak', peak !== null && Math.abs(peak.weight - 1) < 1e-9
    && peak.auraIntensity === 1);
  const start = sampleMotion('blacksmith', 'enhance_aura', 0);
  check('sample_start', start !== null && start.weight === 0);
  const after = sampleMotion('blacksmith', 'enhance_aura', 99);
  check('sample_clamp_end', after !== null && after.progress === 1);
  const loop1 = sampleMotion('merchant', 'talk_gesture', 0.6);
  const loop2 = sampleMotion('merchant', 'talk_gesture', 0.6 + 1.2 * 10);
  check('sample_loop_periodic', loop1 !== null && loop2 !== null
    && Math.abs(loop1.weight - loop2.weight) < 1e-9);
  const goddess = sampleMotion('choco_goddess', 'divine_blessing', 1.8);
  check('sample_goddess_peak', goddess !== null && goddess.auraIntensity === 1
    && goddess.headPitchDeg === -12);
}
for (const [name, args] of [
  ['null_npc', [null, 'idle_hammer', 0]],
  ['unknown_motion', ['blacksmith', 'dance', 0]],
  ['null_motion', ['blacksmith', null, 0]],
  ['nan_t', ['blacksmith', 'idle_hammer', NaN]],
  ['inf_t', ['blacksmith', 'idle_hammer', Infinity]],
  ['max_t_loop', ['merchant', 'talk_gesture', Number.MAX_VALUE]],
  ['neg_t', ['blacksmith', 'idle_hammer', -1]],
  ['string_t', ['blacksmith', 'idle_hammer', '1']],
  ['null_t', ['blacksmith', 'idle_hammer', null]],
  ['undefined_t', ['blacksmith', 'idle_hammer', undefined]],
]) {
  let r;
  let threw = false;
  try { r = sampleMotion(...args); } catch { threw = true; }
  check(`sample_bad_${name}`, !threw && (r === null
    || Object.values(r).every((v) => typeof v !== 'number' || Number.isFinite(v))));
}
check('sample_max_loop_null_or_finite',
  sampleMotion('merchant', 'talk_gesture', Number.MAX_VALUE) === null
  || Number.isFinite(sampleMotion('merchant', 'talk_gesture', Number.MAX_VALUE).weight));

// 오라 계획
{
  const d = planAura('choco_goddess', 'desktop');
  const m = planAura('choco_goddess', 'mobile');
  check('aura_desktop', d !== null && d.particles === 240 && d.ringCount === 3);
  check('aura_mobile_less', m !== null && m.particles < d.particles);
  check('aura_merchant_null', planAura('merchant', 'desktop') === null);
  check('aura_bad_tier', planAura('blacksmith', 'tablet') === null);
  check('aura_null_tier', planAura('blacksmith', null) === null);
  check('aura_null_npc', planAura(null, 'desktop') === null);
}

// dispose 계획: 순서 무관 보존
{
  const a = planDispose([
    { id: 'ring', ownership: 'instance' },
    { id: 'ring', ownership: 'shared' },
  ]);
  const b = planDispose([
    { id: 'ring', ownership: 'shared' },
    { id: 'ring', ownership: 'instance' },
  ]);
  check('dispose_conflict_preserve', a.preserve.includes('ring')
    && b.preserve.includes('ring') && a.dispose.length === 0 && b.dispose.length === 0);
  const c = planDispose([
    { id: 'sparks', ownership: 'instance' },
    { id: 'cache', ownership: 'shared' },
    { id: 'mystery', ownership: 'unknown' },
  ]);
  check('dispose_basic', JSON.stringify(c.dispose) === JSON.stringify(['sparks'])
    && c.preserve.length === 2);
  check('dispose_empty', JSON.stringify(planDispose([]))
    === JSON.stringify({ dispose: [], preserve: [] }));
  for (const [name, input] of [
    ['null', null], ['undefined', undefined], ['object', {}],
    ['null_item', [null]], ['bad_ownership', [{ id: 'x', ownership: 'mine' }]],
    ['bad_id', [{ id: 1, ownership: 'instance' }]],
  ]) {
    check(`dispose_bad_${name}`, planDispose(input) === null);
  }
  const sparse = [{ id: 'x', ownership: 'instance' }];
  sparse.length = 3;
  check('dispose_sparse', planDispose(sparse) === null);
}

console.log(`LL3 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
