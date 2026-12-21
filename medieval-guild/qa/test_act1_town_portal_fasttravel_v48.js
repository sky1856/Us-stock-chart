import assert from 'node:assert/strict';
import {
  FACILITIES, WAYPOINTS, validateCatalog, validateFacility, validateWaypoint,
  distanceLabel, planFacilityMarkers, planTapMove, portalCost, portalReceiptId,
  planPortalTravel, planReturnScroll, planUnlockWaypoint,
} from '../src/rpg/act1_town_portal_fasttravel_v48.js';

let pass = 0;
const t = (name, fn) => { fn(); pass += 1; };
const allFacilities = FACILITIES.map((f) => f.id);
const allWaypoints = WAYPOINTS.map((w) => w.id);

t('catalog ok', () => assert.equal(validateCatalog().ok, true));
t('facility count 8', () => assert.equal(FACILITIES.length, 8));
t('waypoint count 6', () => assert.equal(WAYPOINTS.length, 6));
t('distance labels', () => {
  assert.equal(distanceLabel(2), '도착');
  assert.equal(distanceLabel(25), '25m');
  assert.equal(distanceLabel(1500), '1.5km');
  assert.equal(distanceLabel(-1), null);
  assert.equal(distanceLabel(1e250), null);
  assert.equal(distanceLabel(Number.MAX_VALUE), null);
});
t('markers sorted town only', () => {
  const r = planFacilityMarkers({ position: { x: -28, z: 18 }, context: 'town', discoveredFacilityIds: allFacilities });
  assert.equal(r.ok, true);
  assert.equal(r.markers[0].facilityId, 'merchant');
  assert.equal(r.markers[0].label, '도착');
  assert.equal(r.markers.length, 8);
  const field = planFacilityMarkers({ position: { x: 0, z: 0 }, context: 'field', discoveredFacilityIds: allFacilities });
  assert.deepEqual(field.markers, []);
});
t('markers undiscovered hidden', () => {
  const r = planFacilityMarkers({ position: { x: 0, z: 0 }, context: 'town', discoveredFacilityIds: ['inn'] });
  assert.equal(r.markers.length, 1);
  assert.equal(planFacilityMarkers({ position: { x: 0, z: 0 }, context: 'town', discoveredFacilityIds: ['constructor'] }).ok, false);
  assert.equal(planFacilityMarkers({ position: { x: 0, z: 0 }, context: 'town', discoveredFacilityIds: ['inn', 'inn'] }).ok, false);
});
t('tap move eta', () => {
  const r = planTapMove({ facilityId: 'smithy', position: { x: 34, z: -8 }, context: 'town', discoveredFacilityIds: allFacilities });
  assert.equal(r.ok, true);
  assert.equal(r.distanceM, 30);
  assert.equal(r.label, '30m');
  assert.equal(r.etaSec, 5);
});
t('tap move blocks', () => {
  const base = { facilityId: 'inn', position: { x: 0, z: 0 }, context: 'town', discoveredFacilityIds: allFacilities };
  assert.equal(planTapMove({ ...base, inCombat: true }).ok, false);
  assert.equal(planTapMove({ ...base, context: 'dungeon' }).ok, false);
  assert.equal(planTapMove({ ...base, discoveredFacilityIds: [] }).ok, false);
  assert.equal(planTapMove({ ...base, facilityId: 'constructor' }).ok, false);
});
t('portal cost bounds', () => {
  const c = portalCost('arden_gate', 'catacombs_entrance');
  assert.ok(c > 20 && c <= 200);
  assert.equal(portalCost('arden_gate', 'arden_gate'), null);
  assert.equal(portalCost('nope', 'arden_gate'), null);
});
t('portal travel ok + duplicate 0', () => {
  const input = {
    fromWaypointId: 'arden_gate', toWaypointId: 'wasteland_camp', eventId: 'evt-001',
    silver: 1000, level: 10, unlockedWaypointIds: allWaypoints, claimedReceiptIds: [],
  };
  const r = planPortalTravel(input);
  assert.equal(r.ok, true);
  assert.equal(r.silverAfter, 1000 - r.cost);
  const dup = planPortalTravel({ ...input, claimedReceiptIds: [r.receiptId] });
  assert.equal(dup.duplicate, true);
  assert.equal(dup.cost, 0);
});
t('portal blocks', () => {
  const base = {
    fromWaypointId: 'arden_gate', toWaypointId: 'catacombs_entrance', eventId: 'evt-002',
    silver: 1000, level: 10, unlockedWaypointIds: allWaypoints, claimedReceiptIds: [],
  };
  assert.equal(planPortalTravel({ ...base, unlockedWaypointIds: ['arden_gate'] }).ok, false);
  assert.equal(planPortalTravel({ ...base, level: 5 }).ok, false);
  assert.equal(planPortalTravel({ ...base, silver: 1 }).ok, false);
  assert.equal(planPortalTravel({ ...base, toWaypointId: 'arden_gate' }).ok, false);
  assert.equal(planPortalTravel({ ...base, receiptId: 'forged' }).ok, false);
  assert.equal(planPortalTravel({ ...base, silver: 1e250 }).ok, false);
  assert.equal(planPortalTravel({ ...base, claimedReceiptIds: Array.from({ length: 1000 }, (_, i) => `x${i}`) }).ok, false);
});
t('return scroll ok + duplicate', () => {
  const input = { currentZoneId: 'catacombs', context: 'dungeon', eventId: 'evt-003', scrollCount: 2, claimedReceiptIds: [] };
  const r = planReturnScroll(input);
  assert.equal(r.ok, true);
  assert.equal(r.scrollCountAfter, 1);
  assert.equal(r.destinationId, 'arden_gate');
  const dup = planReturnScroll({ ...input, scrollCount: 1, claimedReceiptIds: [r.receiptId] });
  assert.equal(dup.duplicate, true);
  assert.equal(dup.scrollsConsumed, 0);
});
t('return scroll blocks', () => {
  const base = { currentZoneId: 'blood_wasteland', context: 'field', eventId: 'evt-004', scrollCount: 1, claimedReceiptIds: [] };
  assert.equal(planReturnScroll({ ...base, inCombat: true }).ok, false);
  assert.equal(planReturnScroll({ ...base, context: 'boss' }).ok, false);
  assert.equal(planReturnScroll({ ...base, scrollCount: 0 }).ok, false);
  assert.equal(planReturnScroll({ ...base, currentZoneId: 'arden_town', context: 'town' }).ok, false);
  assert.equal(planReturnScroll({ ...base, receiptId: 'x' }).ok, false);
});
t('unlock waypoint', () => {
  const r = planUnlockWaypoint({ waypointId: 'wasteland_camp', level: 3, unlockedWaypointIds: ['arden_gate'] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.unlockedAfter, ['arden_gate', 'wasteland_camp']);
  assert.equal(planUnlockWaypoint({ waypointId: 'wasteland_camp', level: 2, unlockedWaypointIds: [] }).ok, false);
  assert.equal(planUnlockWaypoint({ waypointId: 'arden_gate', level: 1, unlockedWaypointIds: ['arden_gate'] }).duplicate, true);
});
t('getter not executed', () => {
  let calls = 0;
  const evil = { facilityId: 'inn', context: 'town', discoveredFacilityIds: allFacilities };
  Object.defineProperty(evil, 'position', { enumerable: true, get() { calls += 1; throw new Error('boom'); } });
  assert.equal(planTapMove(evil).ok, false);
  assert.equal(calls, 0);
  const evil2 = {};
  Object.defineProperty(evil2, 'silver', { enumerable: false, get() { calls += 1; throw new Error('boom'); } });
  assert.equal(planPortalTravel(evil2).ok, false);
  assert.equal(calls, 0);
});
t('sparse and prototype rejected', () => {
  const sparse = ['inn', , 'guild'];
  assert.equal(planFacilityMarkers({ position: { x: 0, z: 0 }, context: 'town', discoveredFacilityIds: sparse }).ok, false);
  assert.equal(validateFacility({ id: 'constructor', nameKo: '상인', icon: 'coin', x: 0, z: 0 }).ok, false);
  assert.equal(validateWaypoint({ id: 'x1', nameKo: '성문', zoneId: 'constructor', worldX: 0, worldZ: 0, unlockLevel: 1 }).ok, false);
});
t('catalog tamper rejected', () => {
  const dup = FACILITIES.map((f) => ({ ...f }));
  dup[1] = { ...dup[0] };
  assert.equal(validateCatalog(dup, WAYPOINTS).ok, false);
  const huge = FACILITIES.map((f) => ({ ...f }));
  huge[0].x = 1e250;
  assert.equal(validateCatalog(huge, WAYPOINTS).ok, false);
  const english = FACILITIES.map((f) => ({ ...f }));
  english[0].nameKo = 'Merchant';
  assert.equal(validateCatalog(english, WAYPOINTS).ok, false);
});
t('receipt helper', () => {
  assert.equal(portalReceiptId('evt-9', 'arden_gate', 'market_square'), 'portal:evt-9:arden_gate:market_square');
  assert.equal(portalReceiptId('bad id!', 'arden_gate', 'market_square'), null);
});

console.log(`QA ${pass} pass, 0 fail`);
