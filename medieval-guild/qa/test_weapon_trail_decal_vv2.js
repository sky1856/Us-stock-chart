// VV2 QA — 무기 궤적/데칼/카메라 강도 테이블 검증
import {
  VERIFICATION_LEVELS, CLASS_IDS, DECAL_KINDS, SHAKE_TIERS,
  WEAPON_TRAILS, GROUND_DECALS,
  validateTrail, validateCamera, validateDecal, validateDecalCatalog,
  validateSkill, validateCatalog,
  getClass, getSkill, getDecal, listSkillsByDecal,
  planSkillFx, sampleTrailOpacity, sampleDecalOpacity,
} from '../src/rpg/weapon_trail_decal_vv2.js';

let pass = 0; let fail = 0;
function ok(cond, label) {
  if (cond) { pass++; } else { fail++; console.log(`FAIL: ${label}`); }
}
function clone(v) { return JSON.parse(JSON.stringify(v)); }

// 기본 카탈로그
ok(validateCatalog().ok, 'catalog ok');
ok(validateCatalog().classCount === 4, 'classCount 4');
ok(validateCatalog().skillCount === 12, 'skillCount 12');
ok(validateCatalog().decalCount === 6, 'decalCount 6');
ok(validateDecalCatalog().ok, 'decal catalog ok');
ok(CLASS_IDS.length === 4 && DECAL_KINDS.length === 6, 'registered counts');
ok(typeof VERIFICATION_LEVELS.data === 'string', 'verification levels');
for (const c of WEAPON_TRAILS) {
  ok(getClass(c.classId) === c, `getClass ${c.classId}`);
  for (const s of c.skills) {
    ok(validateSkill(s, c.classId).ok, `skill ok ${s.id}`);
    ok(getSkill(c.classId, s.id) === s, `getSkill ${s.id}`);
    ok(SHAKE_TIERS.includes(s.camera.shakeTier), `tier ${s.id}`);
  }
}
for (const d of GROUND_DECALS) {
  ok(validateDecal(d).ok, `decal ok ${d.kind}`);
  ok(getDecal(d.kind) === d, `getDecal ${d.kind}`);
  ok(listSkillsByDecal(d.kind).length >= 1, `decal used ${d.kind}`);
}

// 별칭/향후 직업 거부
ok(getClass('archer') === null, 'archer rejected');
ok(getClass('paladin') === null, 'paladin rejected');
ok(getClass('constructor') === null, 'constructor rejected');
ok(getSkill('warrior', 'mage_meteor') === null, 'cross-class skill rejected');
ok(getDecal('lava') === null, 'unregistered decal rejected');
ok(listSkillsByDecal('lava') === null, 'list unregistered decal null');
ok(!planSkillFx('archer', 'ranger_quick_shot').ok, 'plan archer rejected');
ok(!planSkillFx('warrior', 'warrior_unknown').ok, 'plan unknown skill rejected');

// 궤적 반례
const baseTrail = clone(getSkill('warrior', 'warrior_slash_basic').trail);
ok(validateTrail(baseTrail).ok, 'trail base ok');
for (const [label, mut] of [
  ['bad color', (t) => { t.colorHex = 'red'; }],
  ['uppercase color', (t) => { t.colorHex = '#D9E6FF'; }],
  ['zero length', (t) => { t.lengthM = 0; }],
  ['huge length', (t) => { t.lengthM = 1e250; }],
  ['NaN width', (t) => { t.widthM = NaN; }],
  ['Infinity lifetime', (t) => { t.lifetimeSec = Infinity; }],
  ['opacity over', (t) => { t.opacity = 1.5; }],
  ['unregistered fade', (t) => { t.fadeCurve = 'bounce'; }],
  ['mobile exceeds desktop', (t) => { t.segmentsMobile = t.segmentsDesktop + 1; }],
  ['mobile 500', (t) => { t.segmentsMobile = 500; }],
  ['fractional segments', (t) => { t.segmentsDesktop = 12.5; }],
  ['extra key', (t) => { t.glow = true; }],
  ['missing key', (t) => { delete t.widthM; }],
  ['numeric color', (t) => { t.colorHex = 123; }],
]) {
  const t = clone(baseTrail); mut(t);
  ok(!validateTrail(t).ok, `trail counterexample: ${label}`);
}

// 카메라 반례
const baseCam = clone(getSkill('warrior', 'warrior_slash_basic').camera);
ok(validateCamera(baseCam).ok, 'camera base ok');
for (const [label, mut] of [
  ['unregistered tier', (c) => { c.shakeTier = 'extreme'; }],
  ['amp exceeds tier cap', (c) => { c.shakeAmpM = 0.11; }],
  ['vignette exceeds tier cap', (c) => { c.vignetteIntensity = 0.55; }],
  ['zero amp', (c) => { c.shakeAmpM = 0; }],
  ['huge freq', (c) => { c.shakeFreqHz = 1e250; }],
  ['negative duration', (c) => { c.shakeDurSec = -0.1; }],
  ['bad vignette color', (c) => { c.vignetteColorHex = '#fff'; }],
]) {
  const c = clone(baseCam); mut(c);
  ok(!validateCamera(c).ok, `camera counterexample: ${label}`);
}

// 데칼 반례
const baseDecal = clone(getDecal('burn'));
for (const [label, mut] of [
  ['unregistered kind', (d) => { d.kind = 'lava'; }],
  ['prototype kind', (d) => { d.kind = 'constructor'; }],
  ['huge radius', (d) => { d.radiusM = 1e250; }],
  ['zero lifetime', (d) => { d.lifetimeSec = 0; }],
  ['opacity over', (d) => { d.opacity = 1; }],
  ['numeric name', (d) => { d.nameKo = 42; }],
  ['fractional concurrent', (d) => { d.maxConcurrent = 8.5; }],
]) {
  const d = clone(baseDecal); mut(d);
  ok(!validateDecal(d).ok, `decal counterexample: ${label}`);
}
ok(!validateDecalCatalog([]).ok, 'empty decal catalog rejected');
ok(!validateDecalCatalog(GROUND_DECALS.slice(0, 5)).ok, 'missing decal kind rejected');
const dupDecals = clone(GROUND_DECALS); dupDecals.push(clone(GROUND_DECALS[0]));
ok(!validateDecalCatalog(dupDecals).ok, 'duplicate decal rejected');

// 카탈로그 반례
ok(!validateCatalog([]).ok, 'empty catalog rejected');
ok(!validateCatalog(null).ok, 'null catalog rejected');
ok(!validateCatalog('warrior').ok, 'string catalog rejected');
const missingClass = clone(WEAPON_TRAILS).slice(0, 3);
ok(!validateCatalog(missingClass).ok, 'missing class rejected');
const swappedSkill = clone(WEAPON_TRAILS);
swappedSkill[0].skills[0].id = 'warrior_unknown';
ok(!validateCatalog(swappedSkill).ok, 'swapped skill rejected');
const badDecalLink = clone(WEAPON_TRAILS);
badDecalLink[2].skills[2].decalKind = 'lava';
ok(!validateCatalog(badDecalLink).ok, 'bad decal link rejected');
const aliasClass = clone(WEAPON_TRAILS);
aliasClass[1].classId = 'archer';
ok(!validateCatalog(aliasClass).ok, 'alias class rejected');

// 오염 입력: 던지는 getter / sparse / 순환 / 클래스 인스턴스
let getterRan = false;
const evil = {};
Object.defineProperty(evil, 'colorHex', {
  enumerable: true,
  get() { getterRan = true; throw new Error('boom'); },
});
ok(!validateTrail(evil).ok && !getterRan, 'throwing getter rejected without running');
const sparse = clone(WEAPON_TRAILS);
sparse[0].skills = new Array(3);
sparse[0].skills[0] = clone(WEAPON_TRAILS[0].skills[0]);
ok(!validateCatalog(sparse).ok, 'sparse skills rejected');
const cyclic = clone(baseTrail); cyclic.self = cyclic;
ok(!validateTrail(cyclic).ok, 'cyclic rejected');
class Fake { constructor() { Object.assign(this, clone(baseTrail)); } }
ok(!validateTrail(new Fake()).ok, 'class instance rejected');

// 계획: 기본/배율/모션감소/표면
const plan = planSkillFx('mage', 'mage_meteor');
ok(plan.ok && plan.decal.kind === 'burn', 'plan meteor burn decal');
ok(plan.camera.shakeTier === 'ultimate', 'plan meteor ultimate tier');
const scaled = planSkillFx('mage', 'mage_meteor', { intensityScale: 1.5 });
ok(scaled.ok && scaled.camera.shakeAmpM <= 0.12, 'scaled shake clamped to cap');
ok(scaled.ok && scaled.trail.opacity <= 1, 'scaled opacity clamped');
ok(scaled.ok && scaled.decal.opacity <= 0.95, 'scaled decal opacity clamped');
const reduced = planSkillFx('mage', 'mage_meteor', { reducedMotion: true });
ok(reduced.ok && reduced.camera.shakeAmpM === 0 && reduced.camera.vignetteIntensity === 0,
  'reduced motion zeroes camera');
const soil = planSkillFx('mage', 'mage_meteor', { surface: 'soil' });
const stone = planSkillFx('mage', 'mage_meteor', { surface: 'stone' });
ok(soil.ok && stone.ok && soil.decal.opacity < stone.decal.opacity, 'soil decal dimmer');
for (const [label, opts] of [
  ['scale too big', { intensityScale: 2 }],
  ['scale NaN', { intensityScale: NaN }],
  ['scale string', { intensityScale: '1.2' }],
  ['reducedMotion string', { reducedMotion: 'yes' }],
  ['unregistered surface', { surface: 'lava' }],
  ['unknown option', { glow: true }],
]) {
  ok(!planSkillFx('mage', 'mage_meteor', opts).ok, `plan counterexample: ${label}`);
}
ok(!planSkillFx('mage', 'mage_meteor', null).ok, 'plan null options rejected');
ok(!planSkillFx('mage', 'mage_meteor', []).ok, 'plan array options rejected');

// 샘플링: 시작/중간/종료/거부
const t0 = sampleTrailOpacity('warrior', 'warrior_slash_basic', 0);
ok(t0.ok && t0.alive && t0.opacity > 0, 'trail opacity at 0');
const tMid = sampleTrailOpacity('warrior', 'warrior_slash_basic', 0.11);
ok(tMid.ok && tMid.opacity < t0.opacity, 'trail fades');
const tEnd = sampleTrailOpacity('warrior', 'warrior_slash_basic', 99);
ok(tEnd.ok && !tEnd.alive && tEnd.opacity === 0, 'trail dead after lifetime');
ok(!sampleTrailOpacity('warrior', 'warrior_slash_basic', -1).ok, 'trail negative elapsed rejected');
ok(!sampleTrailOpacity('warrior', 'warrior_slash_basic', NaN).ok, 'trail NaN elapsed rejected');
ok(!sampleTrailOpacity('warrior', 'nope', 0).ok, 'trail unknown skill rejected');

const d0 = sampleDecalOpacity('frost', 0, 'snow');
ok(d0.ok && d0.alive && d0.opacity > 0, 'decal opacity at 0');
const dEnd = sampleDecalOpacity('frost', 99);
ok(dEnd.ok && !dEnd.alive && dEnd.opacity === 0, 'decal dead after lifetime');
ok(!sampleDecalOpacity('lava', 0).ok, 'decal unknown kind rejected');
ok(!sampleDecalOpacity('frost', 0, 'lava').ok, 'decal unknown surface rejected');
ok(!sampleDecalOpacity('frost', Infinity).ok, 'decal Infinity elapsed rejected');
// 단조 감소 확인 (전 데칼)
for (const d of GROUND_DECALS) {
  const a = sampleDecalOpacity(d.kind, 0).opacity;
  const b = sampleDecalOpacity(d.kind, d.lifetimeSec / 2).opacity;
  const c = sampleDecalOpacity(d.kind, d.lifetimeSec).opacity;
  ok(a > b && b > c && c === 0, `decal monotonic fade ${d.kind}`);
}

console.log(`${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
