// LL1 QA — projectile_3d_v43_pack 데이터 정의 검증 (로드/렌더/판정 미검증)
import {
  PROJECTILES, PROJECTILE_IDS, STD_CODES, ELEMENTS, OWNER_CLASSES,
  EXISTING_SMOOTH_TAGS, NEW_SMOOTH_TAGS, POOL_POLICY,
  VERIFICATION_LEVELS, MODULE_VERIFICATION,
  listProjectiles, getProjectile, validateProjectilePack,
  sampleFlight, planPool, planDispose,
} from '../src/dungeon/projectile_3d_v43_pack.js';

let pass = 0; let fail = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.error('FAIL', m, a, b); } };
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('FAIL', m); } };
const clone = () => JSON.parse(JSON.stringify(PROJECTILES));

eq(PROJECTILE_IDS, ['archer_arrow', 'arcane_bolt', 'boss_fireball', 'boss_poison_spit',
  'skeleton_bone_shard', 'frost_shard', 'shadow_dagger'], 'ids order');
eq(listProjectiles().length, 7, 'count >= 6 kinds');
ok(validateProjectilePack().ok, 'validate ok');
eq(validateProjectilePack().errors, [], 'no errors');
ok(MODULE_VERIFICATION.level === VERIFICATION_LEVELS.DATA_DEFINITION, 'level data only');
ok(!MODULE_VERIFICATION.loadVerified && !MODULE_VERIFICATION.renderVerified
  && !MODULE_VERIFICATION.judgmentVerified, 'load/render/judgment unverified');
ok(MODULE_VERIFICATION.numbersAreTestHypotheses, 'hypotheses');

let mobilePool = 0; let desktopPool = 0;
for (const x of PROJECTILES) {
  ok(x.nameKo && x.nameEn && x.description, `names ${x.id}`);
  ok(OWNER_CLASSES.includes(x.ownerClass), `owner ${x.id}`);
  ok(ELEMENTS.includes(x.element), `element ${x.id}`);
  ok(x.parts.length > 0 && x.parts.every((p) => p && STD_CODES.includes(p.stdCode)), `parts std ${x.id}`);
  eq(x.parts.reduce((s, p) => s + p.tris, 0), x.budget.desktop.tris, `parts tris sum ${x.id}`);
  ok(x.budget.mobile.tris <= x.budget.desktop.tris, `mobile tris ${x.id}`);
  ok(x.budget.mobile.verts <= x.budget.desktop.verts, `mobile verts ${x.id}`);
  ok(x.budget.mobile.meshes <= x.budget.desktop.meshes, `mobile meshes ${x.id}`);
  ok(x.budget.mobile.trailPoints <= x.budget.desktop.trailPoints, `mobile trail ${x.id}`);
  ok(x.budget.mobile.particles <= x.budget.desktop.particles, `mobile particles ${x.id}`);
  ok(x.stdCodes.every((c) => STD_CODES.includes(c)), `std subset ${x.id}`);
  ok(x.smoothTags.every((t) => EXISTING_SMOOTH_TAGS.includes(t)), `existing tags ${x.id}`);
  ok(x.newSmoothTags.every((t) => NEW_SMOOTH_TAGS.includes(t)), `new tags ${x.id}`);
  ok(x.trail.lengthM >= 0 && x.trail.fadePow > 0, `trail ${x.id}`);
  ok(x.impact.radiusM > 0 && x.impact.durationSec > 0, `impact ${x.id}`);
  ok(x.flight.speedMps > 0 && x.flight.lifetimeSec > 0 && x.flight.hitRadiusM > 0, `flight ${x.id}`);
  ok(x.pool.mobile <= x.pool.desktop, `pool mobile<=desktop ${x.id}`);
  eq(x.dispose.sharedCache, 'preserve', `dispose shared ${x.id}`);
  eq(x.dispose.instanceOwned, 'dispose_exactly_once', `dispose instance ${x.id}`);
  ok(Object.isFrozen(x) && Object.isFrozen(x.parts) && Object.isFrozen(x.budget), `frozen ${x.id}`);
  mobilePool += x.pool.mobile; desktopPool += x.pool.desktop;
}
ok(mobilePool <= POOL_POLICY.mobileTotalCap, 'mobile pool total within cap');
ok(desktopPool <= POOL_POLICY.desktopTotalCap, 'desktop pool total within cap');
eq(getProjectile('boss_fireball').element, 'fire', 'fireball element');
eq(getProjectile('boss_poison_spit').impact.type, 'splash', 'poison splash');
eq(getProjectile('nope'), null, 'unknown id null');
eq(getProjectile(42), null, 'non-string id null');
eq(getProjectile(null), null, 'null id');
eq(getProjectile(undefined), null, 'undefined id');

// --- validate counterexamples (fail-closed, no throw) ---
const bad = (mutate, m) => {
  const items = clone();
  try { mutate(items); } catch (e) { fail++; console.error('FAIL setup', m, e); return; }
  let r;
  try { r = validateProjectilePack(items); } catch (e) { fail++; console.error('FAIL throw', m, e); return; }
  ok(r && r.ok === false && Array.isArray(r.errors) && r.errors.length > 0, `reject ${m}`);
};
bad((a) => { a[0].parts = [null]; }, 'parts=[null]');
bad((a) => { a[0].parts = [undefined]; }, 'parts=[undefined]');
bad((a) => { a[0].parts = [42]; }, 'parts=[42]');
bad((a) => { a[0].parts = ['x']; }, 'parts=[string]');
bad((a) => { a[1].parts[1] = null; }, 'parts middle null');
bad((a) => { a[0].parts = 'nope'; }, 'parts non-array');
bad((a) => { a[0].parts = []; }, 'parts empty');
bad((a) => { delete a[2]; }, 'sparse item slot');
bad((a) => { a[2] = null; }, 'null item');
bad((a) => { a[0] = undefined; }, 'undefined item');
bad((a) => { a[0].stdCodes = [null]; }, 'stdCodes [null]');
bad((a) => { a[0].stdCodes = 1; }, 'stdCodes non-array');
bad((a) => { a[0].smoothTags = 1; }, 'smoothTags non-array');
bad((a) => { a[0].smoothTags = [null]; }, 'smoothTags [null]');
bad((a) => { a[0].newSmoothTags = 'x'; }, 'newSmoothTags non-array');
bad((a) => { a[0].budget.mobile.tris = a[0].budget.desktop.tris + 1; }, 'mobile tris gt');
bad((a) => { a[0].budget.mobile.verts = a[0].budget.desktop.verts + 1; }, 'mobile verts gt desktop');
bad((a) => { a[0].budget.mobile.meshes = a[0].budget.desktop.meshes + 1; }, 'mobile meshes gt desktop');
bad((a) => { a[0].nameKo = 23; }, 'nameKo numeric');
bad((a) => { a[0].nameEn = 23; }, 'nameEn numeric');
bad((a) => { a[0].description = 23; }, 'description numeric');
bad((a) => { a[0].nameKo = ''; }, 'nameKo empty');
bad((a) => { a[0].description = null; }, 'description null');
bad((a) => { a[0].budget = null; }, 'budget null');
bad((a) => { a[0].budget.mobile = null; }, 'budget.mobile null');
bad((a) => { a[0].flight.speedMps = NaN; }, 'speed NaN');
bad((a) => { a[0].flight.speedMps = Infinity; }, 'speed Infinity');
bad((a) => { a[0].trail = null; }, 'trail null');
bad((a) => { a[0].impact.radiusM = -1; }, 'impact radius negative');
bad((a) => { a[0].pool.mobile = a[0].pool.desktop + 1; }, 'pool mobile gt');
bad((a) => { a[0].pool = null; }, 'pool null');
bad((a) => { a[0].parts[0].tris += 1; }, 'parts tris sum mismatch');
bad((a) => { a.pop(); }, 'count short');
eq(validateProjectilePack(null).ok, false, 'validate null');
eq(validateProjectilePack(undefined).ok, true, 'validate default arg');
eq(validateProjectilePack('x').ok, false, 'validate string');
eq(validateProjectilePack([null, null]).ok, false, 'validate nulls no throw');
{
  const sparse = clone(); delete sparse[0].parts[0];
  eq(validateProjectilePack(sparse).ok, false, 'sparse part slot rejected');
}

// --- sampleFlight ---
const f0 = sampleFlight('archer_arrow', 0);
eq(f0.position, [0, 0, 0], 'flight t0 origin');
eq(f0.state, 'flying', 'flight state');
const f1 = sampleFlight('archer_arrow', 1, [0, 10, 0], [1, 0, 0]);
ok(Math.abs(f1.position[0] - 28) < 1e-9, 'flight x = speed*t');
ok(f1.position[1] < 10, 'flight gravity drop');
eq(sampleFlight('arcane_bolt', 1, [0, 5, 0], [0, 0, 2]).position[1], 5, 'arcane no gravity');
eq(sampleFlight('archer_arrow', 99).state, 'expired', 'flight expired');
eq(sampleFlight('archer_arrow', -1), null, 'flight negative t');
eq(sampleFlight('archer_arrow', NaN), null, 'flight NaN t');
eq(sampleFlight('archer_arrow', Infinity), null, 'flight Infinity t');
eq(sampleFlight('archer_arrow', Number.MAX_VALUE).state, 'expired', 'flight huge t expired not NaN');
eq(sampleFlight('nope', 1), null, 'flight unknown id');
eq(sampleFlight(null, 1), null, 'flight null id');
eq(sampleFlight('archer_arrow', 1, null), null, 'flight null origin');
eq(sampleFlight('archer_arrow', 1, [0, null, 0]), null, 'flight origin null elem');
eq(sampleFlight('archer_arrow', 1, [0, 0]), null, 'flight origin short');
eq(sampleFlight('archer_arrow', 1, 'x'), null, 'flight origin non-array');
eq(sampleFlight('archer_arrow', 1, [0, 0, 0], [0, 0, 0]), null, 'flight zero direction');
eq(sampleFlight('archer_arrow', 1, [0, 0, 0], [NaN, 0, 0]), null, 'flight NaN direction');
{
  const sparseOrigin = [0, , 0];
  eq(sampleFlight('archer_arrow', 1, sparseOrigin), null, 'flight sparse origin');
}
eq(sampleFlight('boss_fireball', 0.5), sampleFlight('boss_fireball', 0.5), 'flight deterministic');

// --- planPool ---
eq(planPool('archer_arrow', 'mobile', 10).active, 10, 'pool under cap');
eq(planPool('archer_arrow', 'mobile', 100).active, 24, 'pool capped mobile');
eq(planPool('archer_arrow', 'mobile', 100).recycled, 76, 'pool recycled count');
eq(planPool('boss_fireball', 'desktop', 12).recycled, 0, 'pool exact cap');
eq(planPool('archer_arrow', 'mobile', 0).active, 0, 'pool zero request');
eq(planPool('archer_arrow', 'mobile', -1), null, 'pool negative');
eq(planPool('archer_arrow', 'mobile', 1.5), null, 'pool non-integer');
eq(planPool('archer_arrow', 'mobile', NaN), null, 'pool NaN');
eq(planPool('archer_arrow', 'mobile', Infinity), null, 'pool Infinity');
eq(planPool('archer_arrow', 'tablet', 1), null, 'pool unknown platform');
eq(planPool('nope', 'mobile', 1), null, 'pool unknown id');
eq(planPool(null, 'mobile', 1), null, 'pool null id');
eq(planPool('archer_arrow', null, 1), null, 'pool null platform');

// --- planDispose ---
eq(planDispose([{ id: 'a', ownership: 'instance' }]), { dispose: ['a'], preserve: [] }, 'dispose instance');
eq(planDispose([{ id: 'a', ownership: 'shared' }]), { dispose: [], preserve: ['a'] }, 'preserve shared');
eq(planDispose([{ id: 'a', ownership: 'instance' }, { id: 'a', ownership: 'shared' }]).preserve, ['a'], 'mixed preserve');
eq(planDispose([{ id: 'a', ownership: 'shared' }, { id: 'a', ownership: 'instance' }]).preserve, ['a'], 'mixed preserve reversed');
eq(planDispose([{ id: 'a' }]).preserve, ['a'], 'unknown ownership preserve');
eq(planDispose([]), { dispose: [], preserve: [] }, 'dispose empty');
eq(planDispose(null), null, 'dispose null');
eq(planDispose('x'), null, 'dispose non-array');
eq(planDispose([null]), null, 'dispose [null]');
eq(planDispose([undefined]), null, 'dispose [undefined]');
{
  const sparse = [{ id: 'a', ownership: 'instance' }, , { id: 'b', ownership: 'instance' }];
  eq(planDispose(sparse), null, 'dispose sparse rejected');
}

console.log(`LL1 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
