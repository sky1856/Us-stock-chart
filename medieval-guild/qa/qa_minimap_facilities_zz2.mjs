// ZZ2 QA — node medieval-guild/qa/qa_minimap_facilities_zz2.mjs
import assert from 'node:assert/strict';
import {
  FACILITIES, FACILITY_TYPES, HUBS, validateFacility, validateCatalog,
  getFacility, listFacilities, distanceLabel, planMinimapMarkers, planAutoMove,
} from '../src/rpg/minimap_facilities_zz2.js';

let pass = 0;
function check(name, fn) {
  try { fn(); pass += 1; } catch (e) { console.error(`FAIL ${name}: ${e.message}`); process.exitCode = 1; }
}

check('catalog valid 16', () => {
  const r = validateCatalog();
  assert.equal(r.ok, true); assert.equal(r.count, 16);
});
check('each hub 4 types', () => {
  for (const h of HUBS) assert.equal(listFacilities(h.id).length, 4);
  for (const t of FACILITY_TYPES) assert.equal(listFacilities(undefined, t).length, 4);
  assert.equal(listFacilities('constructor').length, 0);
  assert.equal(listFacilities(undefined, 'inn').length, 0);
});
check('getFacility', () => {
  assert.equal(getFacility('arden_shrine').type, 'shrine');
  assert.equal(getFacility('nope'), null);
  assert.equal(getFacility(42), null);
});
check('distance labels', () => {
  assert.equal(distanceLabel(0), '도착');
  assert.equal(distanceLabel(3), '도착');
  assert.equal(distanceLabel(3.4), '3m');
  assert.equal(distanceLabel(42.6), '43m');
  assert.equal(distanceLabel(999), '999m');
  assert.equal(distanceLabel(1000), '1.0km');
  assert.equal(distanceLabel(1234), '1.2km');
  assert.equal(distanceLabel(-1), null);
  assert.equal(distanceLabel(Number.MAX_VALUE), null);
  assert.equal(distanceLabel(Number.NaN), null);
  assert.equal(distanceLabel('10'), null);
});
check('validate counterexamples', () => {
  const base = { ...FACILITIES[0] };
  assert.equal(validateFacility({ ...base, x: 9999 }).ok, false);
  assert.equal(validateFacility({ ...base, x: 1e250 }).ok, false);
  assert.equal(validateFacility({ ...base, type: 'constructor' }).ok, false);
  assert.equal(validateFacility({ ...base, hubId: '__proto__' }).ok, false);
  assert.equal(validateFacility({ ...base, nameKo: 'Merchant' }).ok, false);
  assert.equal(validateFacility({ ...base, nameKo: 7 }).ok, false);
  assert.equal(validateFacility({ ...base, u: 0.9 }).ok, false); // uv mismatch
  assert.equal(validateFacility(null).ok, false);
});
check('getter not executed', () => {
  let calls = 0;
  const evil = { ...FACILITIES[0] };
  Object.defineProperty(evil, 'x', { enumerable: true, get() { calls += 1; throw new Error('boom'); } });
  assert.equal(validateFacility(evil).ok, false);
  assert.equal(calls, 0);
  const evilInput = { hubId: 'arden_castle', player: { x: 0, z: 0 } };
  Object.defineProperty(evilInput, 'discoveredIds', { enumerable: true, get() { calls += 1; return []; } });
  assert.equal(planMinimapMarkers(evilInput).ok, false);
  assert.equal(calls, 0);
});
check('catalog duplicate/sparse/missing', () => {
  assert.equal(validateCatalog([...FACILITIES, FACILITIES[0]]).ok, false);
  const sparse = [...FACILITIES]; delete sparse[3];
  assert.equal(validateCatalog(sparse).ok, false);
  assert.equal(validateCatalog(FACILITIES.slice(1)).ok, false);
  assert.equal(validateCatalog([]).ok, false);
});
check('markers discovered only, sorted, clamped', () => {
  const ids = listFacilities('arden_castle').map((f) => f.id);
  const r = planMinimapMarkers({ hubId: 'arden_castle', player: { x: 0, z: 0 }, discoveredIds: ids, minimapRadiusM: 30 });
  assert.equal(r.ok, true); assert.equal(r.markers.length, 4);
  for (let i = 1; i < r.markers.length; i += 1) assert.ok(r.markers[i].distanceM >= r.markers[i - 1].distanceM);
  const far = r.markers[r.markers.length - 1];
  assert.equal(far.edgeClamped, true);
  assert.ok(Math.hypot(far.offsetX, far.offsetZ) <= 30.1);
  const none = planMinimapMarkers({ hubId: 'arden_castle', player: { x: 0, z: 0 }, discoveredIds: [] });
  assert.equal(none.markers.length, 0);
  const capped = planMinimapMarkers({ hubId: 'arden_castle', player: { x: 0, z: 0 }, discoveredIds: ids, maxMarkers: 2 });
  assert.equal(capped.markers.length, 2);
});
check('marker bearing/direction', () => {
  // 성소는 (12,-64): 플레이어 (12,0) 기준 정북
  const r = planMinimapMarkers({ hubId: 'arden_castle', player: { x: 12, z: 0 }, discoveredIds: ['arden_shrine'] });
  assert.equal(r.markers[0].directionKo, '북');
  assert.equal(r.markers[0].distanceLabel, '64m');
  const at = planMinimapMarkers({ hubId: 'arden_castle', player: { x: 12, z: -63 }, discoveredIds: ['arden_shrine'] });
  assert.equal(at.markers[0].arrived, true);
  assert.equal(at.markers[0].distanceLabel, '도착');
});
check('markers invalid inputs', () => {
  assert.equal(planMinimapMarkers({ hubId: 'nope', player: { x: 0, z: 0 }, discoveredIds: [] }).ok, false);
  assert.equal(planMinimapMarkers({ hubId: 'arden_castle', player: { x: 1e250, z: 0 }, discoveredIds: [] }).ok, false);
  assert.equal(planMinimapMarkers({ hubId: 'arden_castle', player: { x: 0, z: 0 }, discoveredIds: [1] }).ok, false);
  const sparse = []; sparse[1] = 'arden_shrine';
  assert.equal(planMinimapMarkers({ hubId: 'arden_castle', player: { x: 0, z: 0 }, discoveredIds: sparse }).ok, false);
  assert.equal(planMinimapMarkers({ hubId: 'arden_castle', player: { x: 0, z: 0 }, discoveredIds: [], maxMarkers: 99 }).ok, false);
});
check('automove ok + eta', () => {
  const r = planAutoMove({ facilityId: 'arden_shrine', player: { x: 12, z: 0 }, discoveredIds: ['arden_shrine'] });
  assert.equal(r.ok, true);
  assert.equal(r.distanceM, 64);
  assert.equal(r.etaSec, 10.2); // (64-3)/6
  assert.equal(r.arrivalRadiusM, 3);
  assert.equal(r.pathMode, 'straight_guide_only');
});
check('automove blocked', () => {
  const base = { facilityId: 'arden_shrine', player: { x: 0, z: 0 }, discoveredIds: ['arden_shrine'] };
  assert.equal(planAutoMove({ ...base, inCombat: true }).reason, 'blocked_combat');
  assert.equal(planAutoMove({ ...base, inDungeon: true }).reason, 'blocked_dungeon');
  assert.equal(planAutoMove({ ...base, discoveredIds: [] }).reason, 'blocked_undiscovered');
  assert.equal(planAutoMove({ ...base, facilityId: 'constructor' }).ok, false);
  assert.equal(planAutoMove({ ...base, speedMps: 0 }).ok, false);
  assert.equal(planAutoMove({ ...base, speedMps: Number.MAX_VALUE }).ok, false);
  assert.equal(planAutoMove({ ...base, inCombat: 'yes' }).ok, false);
});

console.log(`ZZ2 QA ${pass} pass${process.exitCode ? ' (with failures)' : ''}`);
