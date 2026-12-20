// NN3 QA — node medieval-guild/qa/test_field_nature_v44_pack.js
import {
  FIELD_NATURE, FIELD_NATURE_IDS, MODULE_VERIFICATION, MOBILE_MESH_CAP,
  getFieldNatureItem, validateFieldNature, selectLod, sampleMotion,
  sampleShadowAlpha, planDispose,
} from '../src/dungeon/field_nature_v44_pack.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const clone = () => JSON.parse(JSON.stringify(FIELD_NATURE));

ok(FIELD_NATURE.length === 8, 'count8');
ok(new Set(FIELD_NATURE_IDS).size === 8, 'unique ids');
ok(validateFieldNature().ok, 'validate default');
ok(MODULE_VERIFICATION.loadVerified === false && MODULE_VERIFICATION.renderVerified === false, 'unverified flags');
for (const x of FIELD_NATURE) {
  ok(x.originY === 0, `originY ${x.id}`);
  ok(x.budget.near.tris >= x.budget.mid.tris && x.budget.mid.tris >= x.budget.far.tris, `lod order ${x.id}`);
  ok(x.budget.mobile.tris <= x.budget.near.tris, `mobile ${x.id}`);
  ok(x.budget.mobile.verts <= x.budget.near.verts && x.budget.mobile.meshes <= x.budget.near.meshes, `mobile<=desktop verts/meshes ${x.id}`);
  ok(x.budget.mobile.meshes <= MOBILE_MESH_CAP, `mobile mesh cap ${x.id}`);
  ok(getFieldNatureItem(x.id) === x, `get ${x.id}`);
}
ok(getFieldNatureItem('nope') === null && getFieldNatureItem(null) === null && getFieldNatureItem(42) === null, 'get invalid');

// LOD 경계
ok(selectLod('field_rock', 0).tier === 'near', 'lod 0');
ok(selectLod('field_rock', 18).tier === 'near', 'lod 18');
ok(selectLod('field_rock', 18.01).tier === 'mid', 'lod mid');
ok(selectLod('field_rock', 42).tier === 'mid', 'lod 42');
ok(selectLod('field_rock', 42.01).tier === 'far', 'lod far');
ok(selectLod('field_rock', 5, true).tier === 'mobile', 'lod mobile');
ok(selectLod('field_rock', 100, true).tier === 'far', 'lod mobile far');
for (const bad of [-1, NaN, Infinity, '5', null, undefined]) ok(selectLod('field_rock', bad) === null, `lod bad ${bad}`);
ok(selectLod('nope', 5) === null && selectLod('field_rock', 5, 'yes') === null, 'lod bad id/mobile');

// 모션 결정론 + 반례
ok(sampleMotion('bush_cluster', 1.5).offsetM === sampleMotion('bush_cluster', 1.5).offsetM, 'motion deterministic');
ok(sampleMotion('field_rock', 10).offsetM === 0, 'motion none');
ok(sampleMotion('grass_edge_tuft', Number.MAX_VALUE) === null, 'motion MAX_VALUE');
for (const bad of [-1, NaN, Infinity, '1']) ok(sampleMotion('bush_cluster', bad) === null, `motion bad ${bad}`);
ok(sampleMotion('bush_cluster', 1, NaN) === null, 'motion phase NaN');

// 그림자 알파
ok(sampleShadowAlpha('forest_shadow_patch', 0) === 0.42, 'shadow center');
ok(sampleShadowAlpha('forest_shadow_patch', 3) === 0, 'shadow edge');
ok(sampleShadowAlpha('forest_shadow_patch', 99) === 0, 'shadow outside');
const midA = sampleShadowAlpha('forest_shadow_patch', 2.2);
ok(midA > 0 && midA < 0.42, 'shadow fade');
for (const bad of [-1, NaN, Infinity]) ok(sampleShadowAlpha('forest_shadow_patch', bad) === null, `shadow bad ${bad}`);
ok(sampleShadowAlpha('field_rock', 0) === null, 'shadow non-shadow item');

// dispose
ok(JSON.stringify(planDispose([{ id: 'a', ownership: 'instance' }])) === '{"dispose":["a"],"preserve":[]}', 'dispose instance');
ok(planDispose([{ id: 'a', ownership: 'shared' }]).preserve[0] === 'a', 'dispose shared');
ok(planDispose([{ id: 'a', ownership: 'instance' }, { id: 'a', ownership: 'shared' }]).preserve[0] === 'a', 'dispose conflict 1');
ok(planDispose([{ id: 'a', ownership: 'shared' }, { id: 'a', ownership: 'instance' }]).preserve[0] === 'a', 'dispose conflict 2');
ok(planDispose([{ id: 'a' }]).preserve[0] === 'a', 'dispose unknown');
ok(planDispose('x') === null && planDispose([null]) === null && planDispose([{}]) === null, 'dispose invalid');
const sparseRes = []; sparseRes[1] = { id: 'a', ownership: 'instance' };
ok(planDispose(sparseRes) === null, 'dispose sparse');

// validate 반례 선제
const cases = [
  ['not array', 'x'], ['null', null], ['empty', []],
  ['sparse', (() => { const a = clone(); delete a[2]; return a; })()],
  ['null item', (() => { const a = clone(); a[0] = null; return a; })()],
  ['dup id', (() => { const a = clone(); a[1].id = a[0].id; return a; })()],
  ['originY', (() => { const a = clone(); a[0].originY = 0.1; return a; })()],
  ['mobile>near', (() => { const a = clone(); a[4].budget.mobile.tris = 99999; return a; })()],
  ['lod order', (() => { const a = clone(); a[4].budget.far.tris = 99999; return a; })()],
  ['budget null', (() => { const a = clone(); a[4].budget = null; return a; })()],
  ['budget tris 0', (() => { const a = clone(); a[4].budget.near.tris = 0; return a; })()],
  ['std unknown', (() => { const a = clone(); a[4].stdCodes = ['NOPE']; return a; })()],
  ['std non-array', (() => { const a = clone(); a[4].stdCodes = 1; return a; })()],
  ['tags non-array', (() => { const a = clone(); a[3].smoothTags = 1; return a; })()],
  ['tags unknown', (() => { const a = clone(); a[3].smoothTags = ['nope']; return a; })()],
  ['shadow alpha 1', (() => { const a = clone(); a[6].shadow.alpha = 1; return a; })()],
  ['shadow collision', (() => { const a = clone(); a[6].collisionRadiusM = 1; return a; })()],
  ['shadow casts', (() => { const a = clone(); a[6].shadow.castsShadow = true; return a; })()],
  ['shadow std', (() => { const a = clone(); a[6].stdCodes = ['MOSS']; return a; })()],
  ['trail width mismatch', (() => { const a = clone(); a[1].trail.widthM = 3; return a; })()],
  ['trail wet >1', (() => { const a = clone(); a[0].trail.wetCenter = 2; a[1].trail.wetCenter = 2; return a; })()],
  ['collision > footprint', (() => { const a = clone(); a[4].collisionRadiusM = 99; return a; })()],
  ['motion NaN', (() => { const a = clone(); a[3].motion.ampM = NaN; return a; })()],
  ['dispose shared dispose', (() => { const a = clone(); a[4].dispose.sharedCache = 'dispose'; return a; })()],
  ['extra item', (() => { const a = clone(); a.push(clone()[0]); return a; })()],
  // 닷 NN3 보완 반례
  ['mobile meshes 500', (() => { const a = clone(); a[4].budget.mobile.meshes = 500; return a; })()],
  ['mobile meshes 501', (() => { const a = clone(); a[4].budget.mobile.meshes = 501; return a; })()],
  ['mobile meshes cap+1', (() => { const a = clone(); a[5].budget.mobile.meshes = MOBILE_MESH_CAP + 1; return a; })()],
  ['mobile meshes > near under cap', (() => { const a = clone(); a[4].budget.mobile.meshes = 2; return a; })()],
  ['mobile verts > near', (() => { const a = clone(); a[4].budget.mobile.verts = a[4].budget.near.verts + 1; return a; })()],
  ['mid meshes > near', (() => { const a = clone(); a[5].budget.mid.meshes = a[5].budget.near.meshes + 1; return a; })()],
  ['far verts > mid', (() => { const a = clone(); a[5].budget.far.verts = a[5].budget.mid.verts + 1; return a; })()],
  ['mobile meshes huge', (() => { const a = clone(); a[5].budget.mobile.meshes = 100000; return a; })()],
  ['stdCodes sparse hole', (() => { const a = clone(); a[4].stdCodes = ['ANCIENT_STONE', , 'MOSS']; return a; })()],
  ['stdCodes sparse only hole', (() => { const a = clone(); a[4].stdCodes = new Array(2); return a; })()],
  ['stdCodes trailing hole', (() => { const a = clone(); a[3].stdCodes = ['MOSS', 'PINE_WOOD']; a[3].stdCodes.length = 3; return a; })()],
  ['shadow category rock', (() => { const a = clone(); a[6].category = 'rock'; return a; })()],
  ['dapple category vegetation', (() => { const a = clone(); a[7].category = 'vegetation'; return a; })()],
  ['rock category shadow', (() => { const a = clone(); a[4].category = 'shadow'; return a; })()],
  ['trail category rock', (() => { const a = clone(); a[0].category = 'rock'; return a; })()],
  ['numeric nameKo', (() => { const a = clone(); a[4].nameKo = 123; return a; })()],
  ['numeric nameEn', (() => { const a = clone(); a[4].nameEn = 42; return a; })()],
  ['numeric description', (() => { const a = clone(); a[4].description = 1; return a; })()],
  ['numeric category', (() => { const a = clone(); a[4].category = 7; return a; })()],
  ['empty nameKo', (() => { const a = clone(); a[4].nameKo = ''; return a; })()],
  ['blank nameEn', (() => { const a = clone(); a[4].nameEn = '   '; return a; })()],
];
for (const [name, input] of cases) {
  let r; let threw = false;
  try { r = validateFieldNature(input); } catch { threw = true; }
  ok(!threw && r && r.ok === false && r.errors.length > 0, `counterexample ${name}`);
}

// 상한은 실제 규모: 카탈로그 모바일 메시 최대치와 일치하고, 경계값은 통과.
ok(MOBILE_MESH_CAP === Math.max(...FIELD_NATURE.map((x) => x.budget.mobile.meshes)), 'mobile mesh cap = catalog max');
ok(validateFieldNature((() => { const a = clone(); a[5].budget.mobile.meshes = MOBILE_MESH_CAP; return a; })()).ok, 'mobile meshes cap boundary ok');
console.log(`NN3 QA: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
