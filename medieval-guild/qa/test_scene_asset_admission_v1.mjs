import { evaluateSceneAssetAdmission } from '../modules/scene_asset_admission_v1.js';

let pass = 0, fail = 0;
function check(name, cond) { if (cond) pass++; else { fail++; console.log('FAIL', name); } }
const CAT = 'a1b2c3d4';
function base() {
  return {
    sceneId: 'arden-village', generation: 3, catalogDigest: CAT,
    caution: { digest: '11111111', catalogDigest: CAT, generation: 3,
      placeIds: ['oak-table', 'iron-lantern', 'mossy-log'],
      quarantinedIds: ['caution-statue'], blockedIds: ['broken-mesh'] },
    placement: { digest: '22222222', catalogDigest: CAT, generation: 3,
      placedIds: ['oak-table', 'iron-lantern'], violationCount: 0 },
    load: { digest: '33333333', catalogDigest: CAT, generation: 3,
      requiredIds: ['oak-table'], optionalIds: ['iron-lantern'] },
  };
}
const mut = (fn) => { const b = base(); fn(b); return evaluateSceneAssetAdmission(b); };

// happy path + determinism + order independence
const r = evaluateSceneAssetAdmission(base());
check('admits', r.ok && r.admit && r.verified === false && r.applied === false);
check('admitted sorted', JSON.stringify(r.admittedIds) === '["iron-lantern","oak-table"]');
check('summary', r.summary.placed === 2 && r.summary.quarantined === 1 && r.summary.gateApprovedNotPlaced === 1);
const shuffled = base(); shuffled.placement.placedIds.reverse(); shuffled.caution.placeIds.reverse();
check('digest order-independent', evaluateSceneAssetAdmission(shuffled).digest === r.digest);
check('digest binds generation', mut(b => { b.generation = 4; b.caution.generation = 4; b.placement.generation = 4; b.load.generation = 4; }).digest !== r.digest);

// stale / mismatched stages
check('caution catalog mismatch', !mut(b => b.caution.catalogDigest = 'ffffffff').admit);
check('placement catalog mismatch', !mut(b => b.placement.catalogDigest = 'ffffffff').admit);
check('load catalog mismatch', !mut(b => b.load.catalogDigest = 'ffffffff').admit);
check('caution generation stale', !mut(b => b.caution.generation = 2).admit);
check('placement generation stale', !mut(b => b.placement.generation = 2).admit);
check('load generation stale', !mut(b => b.load.generation = 2).admit);
check('stage digest malformed', !mut(b => b.caution.digest = 'XYZ').admit);
check('catalog digest malformed', !mut(b => b.catalogDigest = 'nope!').admit);

// quarantine cannot slip through placement or load
check('quarantined placed', !mut(b => { b.placement.placedIds.push('caution-statue'); b.load.optionalIds.push('caution-statue'); }).admit);
check('blocked placed', !mut(b => { b.placement.placedIds.push('broken-mesh'); b.load.optionalIds.push('broken-mesh'); }).admit);
check('placed not gate approved', !mut(b => { b.placement.placedIds.push('unknown-prop'); b.load.optionalIds.push('unknown-prop'); }).admit);
check('verdict overlap place/quarantine', !mut(b => b.caution.quarantinedIds.push('oak-table')).admit);
check('verdict overlap quarantine/blocked', !mut(b => b.caution.blockedIds.push('caution-statue')).admit);
check('placement violations', !mut(b => b.placement.violationCount = 1).admit);
check('violationCount NaN', !mut(b => b.placement.violationCount = NaN).admit);

// load plan must account for exactly the placed set
check('required not placed', !mut(b => b.load.requiredIds.push('mossy-log')).admit);
check('optional not placed', !mut(b => b.load.optionalIds.push('mossy-log')).admit);
check('placed not in load plan', !mut(b => b.load.optionalIds = []).admit);
check('required/optional overlap', !mut(b => b.load.optionalIds.push('oak-table')).admit);
check('empty required', !mut(b => { b.load.requiredIds = []; b.load.optionalIds = ['oak-table', 'iron-lantern']; }).admit);
check('empty placed', !mut(b => { b.placement.placedIds = []; }).admit);
check('empty placeIds', !mut(b => b.caution.placeIds = []).admit);

// hostile input shapes
check('duplicate placed id', !mut(b => b.placement.placedIds.push('oak-table')).admit);
check('duplicate place id', !mut(b => b.caution.placeIds.push('oak-table')).admit);
check('bad id chars', !mut(b => b.placement.placedIds.push('../etc')).admit);
check('unknown top field', !mut(b => b.verified = true).admit);
check('unknown stage field', !mut(b => b.load.applied = true).admit);
check('missing stage', !mut(b => delete b.load).admit);
check('null input', !evaluateSceneAssetAdmission(null).admit);
check('array input', !evaluateSceneAssetAdmission([]).admit);
check('generation zero', !mut(b => b.generation = 0).admit);
check('generation unsafe', !mut(b => b.generation = 2 ** 60).admit);
let getterCalled = false;
const hostile = base();
Object.defineProperty(hostile, 'caution', { enumerable: true, get() { getterCalled = true; return base().caution; } });
check('getter rejected, not invoked', !evaluateSceneAssetAdmission(hostile).admit && !getterCalled);
const proto = Object.create({ sceneId: 'x' }); Object.assign(proto, base());
check('inherited prototype rejected', !evaluateSceneAssetAdmission(proto).admit);
check('over cap ids', !mut(b => b.caution.placeIds = Array.from({ length: 1025 }, (_, i) => 'a' + i)).admit);

console.log(`QA ${pass}/${pass + fail}`);
if (fail) process.exit(1);
