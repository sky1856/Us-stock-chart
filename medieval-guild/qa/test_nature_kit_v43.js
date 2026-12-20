// JJ2 QA — nature_kit_v43 데이터 정의 검증 (로드/렌더/판정 미검증)
import {
  NATURE_KIT, NATURE_KIT_IDS, STD_CODES, EXISTING_SMOOTH_TAGS, NEW_SMOOTH_TAGS,
  VERIFICATION_LEVELS, MODULE_VERIFICATION,
  listNatureKit, getNatureKitItem, validateNatureKit,
  sampleGradient, sampleMotion, poolFresnel, planDispose,
} from '../src/dungeon/nature_kit_v43.js';

let pass = 0; let fail = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.error('FAIL', m, a, b); } };
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('FAIL', m); } };

eq(NATURE_KIT_IDS, ['oak', 'boulder', 'pool', 'reeds', 'fungi', 'trail'], 'ids order');
eq(listNatureKit().length, 6, 'count');
ok(validateNatureKit().ok, 'validate ok');
eq(validateNatureKit().errors, [], 'no errors');
ok(MODULE_VERIFICATION.level === VERIFICATION_LEVELS.DATA_DEFINITION, 'level data only');
ok(!MODULE_VERIFICATION.loadVerified && !MODULE_VERIFICATION.renderVerified
  && !MODULE_VERIFICATION.judgmentVerified, 'load/render/judgment unverified');
ok(MODULE_VERIFICATION.numbersAreTestHypotheses, 'hypotheses');

for (const x of NATURE_KIT) {
  ok(x.nameKo && x.nameEn && x.description, `names ${x.id}`);
  eq(x.originY, 0, `origin ${x.id}`);
  ok(x.budget.mobile.tris <= x.budget.desktop.tris, `mobile budget ${x.id}`);
  ok(x.budget.desktop.tris > 0 && x.budget.mobile.meshes > 0, `budget pos ${x.id}`);
  ok(x.stdCodes.every((c) => STD_CODES.includes(c)), `std subset ${x.id}`);
  ok(x.smoothTags.every((t) => EXISTING_SMOOTH_TAGS.includes(t)), `existing tags ${x.id}`);
  ok(x.newSmoothTags.every((t) => NEW_SMOOTH_TAGS.includes(t)), `new tags ${x.id}`);
  eq([x.gradient.yMin, x.gradient.yMax], [0, 0.9], `gradient ${x.id}`);
  eq(x.dispose.sharedCache, 'preserve', `dispose shared ${x.id}`);
  eq(x.dispose.instanceOwned, 'dispose_exactly_once', `dispose instance ${x.id}`);
  ok(Object.isFrozen(x), `frozen ${x.id}`);
}

const pool = getNatureKitItem('pool');
eq(pool.water.planeY, 0.02, 'pool planeY');
eq(pool.water.linkedStdCode, 'WET_COBBLE', 'pool wet cobble');
ok(pool.water.reflectStrength > 0 && pool.water.reflectStrength <= 1, 'reflect range');
ok(pool.water.rippleAmp > 0 && pool.water.rippleSpeed > 0, 'ripple params');
eq(pool.water.fresnel.model, 'schlick', 'fresnel model');
eq(getNatureKitItem('trail').tile.sizeM, 4, 'trail 4m');
ok(getNatureKitItem('reeds').instancing.enabled, 'reeds instancing');
eq(getNatureKitItem('nope'), null, 'unknown id null');
eq(getNatureKitItem(42), null, 'non-string id null');
eq(getNatureKitItem(null), null, 'null id');

// gradient
eq(sampleGradient('oak', 0).moss, 1, 'gradient bottom');
eq(sampleGradient('oak', 0.9).moss, 0, 'gradient top');
eq(sampleGradient('oak', 0.45).moss, 0.5, 'gradient mid');
eq(sampleGradient('oak', -5).moss, 1, 'gradient clamp low');
eq(sampleGradient('oak', 99).moss, 0, 'gradient clamp high');
eq(sampleGradient('oak', NaN), null, 'gradient NaN fail-closed');
eq(sampleGradient('nope', 0), null, 'gradient unknown');

// motion deterministic
eq(sampleMotion('reeds', 1.25), sampleMotion('reeds', 1.25), 'motion deterministic');
eq(sampleMotion('boulder', 3).offsetM, 0, 'boulder static');
ok(sampleMotion('fungi', 0).glow >= 0 && sampleMotion('fungi', 0).glow <= 1, 'glow range');
eq(sampleMotion('pool', -1), null, 'negative t fail-closed');
eq(sampleMotion('pool', Infinity), null, 'inf t fail-closed');
eq(sampleMotion('pool', 'x'), null, 'string t fail-closed');

// fresnel
ok(poolFresnel(1) < poolFresnel(0), 'fresnel grazing stronger');
ok(poolFresnel(0) <= pool.water.reflectStrength + 1e-9, 'fresnel capped');
eq(poolFresnel(-0.1), null, 'fresnel low fail-closed');
eq(poolFresnel(1.1), null, 'fresnel high fail-closed');
eq(poolFresnel(NaN), null, 'fresnel NaN');

// dispose plan
eq(planDispose([
  { id: 'a', ownership: 'instance' }, { id: 'b', ownership: 'shared' },
  { id: 'a', ownership: 'instance' }, { id: 'c', ownership: 'unknown' },
  { id: 'd' },
]), { dispose: ['a'], preserve: ['b', 'c', 'd'] }, 'dispose once + preserve shared/unknown');
eq(planDispose('x'), null, 'dispose non-array');
eq(planDispose([{ ownership: 'instance' }]), null, 'dispose missing id');
eq(planDispose([]), { dispose: [], preserve: [] }, 'dispose empty');

// contaminated validation fail-closed
const clone = () => JSON.parse(JSON.stringify(NATURE_KIT));
let bad = clone(); bad[2].water.planeY = 0.5;
ok(!validateNatureKit(bad).ok, 'bad pool planeY rejected');
bad = clone(); bad[0].stdCodes = ['NOPE'];
ok(!validateNatureKit(bad).ok, 'bad std rejected');
bad = clone(); bad[1].budget.mobile.tris = 999999;
ok(!validateNatureKit(bad).ok, 'mobile>desktop rejected');
bad = clone(); bad.pop();
ok(!validateNatureKit(bad).ok, 'missing item rejected');
ok(!validateNatureKit(null).ok, 'null rejected');
ok(!validateNatureKit('x').ok, 'string rejected');
bad = clone(); bad[3].originY = 1;
ok(!validateNatureKit(bad).ok, 'originY rejected');

console.log(`JJ2 nature_kit_v43 QA: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
