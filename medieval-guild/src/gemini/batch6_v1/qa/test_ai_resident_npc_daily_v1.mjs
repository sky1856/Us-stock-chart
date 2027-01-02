import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION,
  RESIDENT_SCHEDULES,
  resolveTimeBand,
  evaluateResidentDay,
  createSettlerState,
  advanceSettler,
} from '../modules/ai_resident_npc_daily_v1.js';

const HOUSE_RECEIPT = { id: 'house_receipt_1', householdId: 'settler_family_1', houseId: 'house_1' };
const SETTLEMENT_RECEIPT = { id: 'settlement_receipt_1', householdId: 'settler_family_1' };

function housedState() {
  const r = advanceSettler(createSettlerState().state, {
    action: 'assign_house',
    houseReceipt: { ...HOUSE_RECEIPT },
  });
  assert.equal(r.ok, true);
  return r.state;
}

test('v1.2.0: canonical #768 four time bands, incl. 17:00 = sunset (닷 반례)', () => {
  assert.equal(VERSION, '1.2.0');
  // morning[06,10) day[10,16.5) sunset[16.5,19.5) night[19.5,06)
  assert.equal(resolveTimeBand(0), 'night');
  assert.equal(resolveTimeBand(5.999), 'night');
  assert.equal(resolveTimeBand(6), 'morning');
  assert.equal(resolveTimeBand(9.999), 'morning');
  assert.equal(resolveTimeBand(10), 'day');
  assert.equal(resolveTimeBand(16.499), 'day');
  assert.equal(resolveTimeBand(16.5), 'sunset');
  assert.equal(resolveTimeBand(17), 'sunset');
  assert.equal(resolveTimeBand(19.499), 'sunset');
  assert.equal(resolveTimeBand(19.5), 'night');
  assert.equal(resolveTimeBand(23.999), 'night');
  for (const bad of [24, -1, Number.NaN, Number.POSITIVE_INFINITY, '10', null, undefined]) {
    assert.equal(resolveTimeBand(bad), null);
    assert.equal(evaluateResidentDay({ hour: bad }).ok, false);
  }
});

test('Assigns all 5 residents in every band with placeId; morning reuses day', () => {
  for (const npc of RESIDENT_SCHEDULES) assert.equal(npc.morning, npc.day);

  const morning = evaluateResidentDay({ hour: 8 });
  assert.equal(morning.timeBand, 'morning');
  assert.equal(morning.assignments.length, 5);
  const day = evaluateResidentDay({ hour: 10 });
  assert.equal(day.timeBand, 'day');
  assert.deepEqual(
    morning.assignments.map((a) => [a.id, a.activity, a.placeId]),
    day.assignments.map((a) => [a.id, a.activity, a.placeId]),
  );

  const sunset = evaluateResidentDay({ hour: 17 });
  assert.equal(sunset.timeBand, 'sunset');
  assert.equal(sunset.assignments.find((n) => n.id === 'bran').activity, 'forge_cooling');

  const night = evaluateResidentDay({ hour: 22 });
  assert.equal(night.timeBand, 'night');
  assert.equal(night.assignments.find((n) => n.id === 'bran').activity, 'inn_hearth');

  for (const result of [morning, day, sunset, night]) {
    for (const a of result.assignments) {
      assert.equal(typeof a.placeId, 'string');
      assert.ok(a.placeId.length > 0);
      assert.equal(a.placeId, a.activity);
    }
  }
});

test('Settles the canonical household only with both receipts, distinct ids', () => {
  let s = createSettlerState().state;
  assert.deepEqual(s, {
    householdId: 'settler_family_1',
    stage: 'arrived',
    houseReceipt: null,
    settlementReceipt: null,
  });
  assert.equal(
    advanceSettler(s, { action: 'complete_settlement', settlementReceipt: { ...SETTLEMENT_RECEIPT } }).reason,
    'INVALID_TRANSITION',
  );

  const houseReceipt = { ...HOUSE_RECEIPT };
  const housed = advanceSettler(s, { action: 'assign_house', houseReceipt });
  assert.equal(housed.ok, true);
  s = housed.state;
  assert.equal(s.stage, 'housed');
  assert.deepEqual(s.houseReceipt, HOUSE_RECEIPT);
  assert.equal(s.settlementReceipt, null);
  // Receipt is copied, not aliased/frozen in the caller's hands.
  houseReceipt.id = 'mutated';
  assert.equal(s.houseReceipt.id, HOUSE_RECEIPT.id);
  assert.equal(Object.isFrozen(s), true);
  assert.equal(Object.isFrozen(s.houseReceipt), true);

  const settled = advanceSettler(s, {
    action: 'complete_settlement',
    settlementReceipt: { ...SETTLEMENT_RECEIPT },
  });
  assert.equal(settled.ok, true);
  assert.equal(settled.state.stage, 'settled');
  assert.deepEqual(settled.state.houseReceipt, HOUSE_RECEIPT);
  assert.deepEqual(settled.state.settlementReceipt, SETTLEMENT_RECEIPT);
  // Terminal: no further transition.
  assert.equal(advanceSettler(settled.state, { action: 'assign_house', houseReceipt: { ...HOUSE_RECEIPT } }).ok, false);
});

test('닷 반례: arbitrary householdId cannot go housed -> settled (or anywhere)', () => {
  const forged = { householdId: 'someone_else', stage: 'housed' };
  const r = advanceSettler(forged, {
    action: 'complete_settlement',
    settlementReceipt: { id: 's1', householdId: 'someone_else' },
  });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'INVALID_HOUSEHOLD');

  // Even with canonical-looking receipts attached, a non-canonical state fails.
  assert.equal(advanceSettler(
    { householdId: 'settler_family_2', stage: 'housed', houseReceipt: { ...HOUSE_RECEIPT }, settlementReceipt: null },
    { action: 'complete_settlement', settlementReceipt: { ...SETTLEMENT_RECEIPT } },
  ).reason, 'INVALID_HOUSEHOLD');
  assert.equal(advanceSettler(
    { householdId: 'settler_family_2', stage: 'arrived' },
    { action: 'assign_house', houseReceipt: { id: 'h1', householdId: 'settler_family_2', houseId: 'house_1' } },
  ).reason, 'INVALID_HOUSEHOLD');
});

test('Receipts are mandatory and must match the canonical household', () => {
  const arrived = createSettlerState().state;
  for (const houseReceipt of [
    undefined,
    null,
    {},
    { id: 'h1', householdId: 'settler_family_1' }, // no houseId
    { id: '', householdId: 'settler_family_1', houseId: 'house_1' },
    { id: 'h1', householdId: 'settler_family_1', houseId: '' },
    { id: 'h1', householdId: 'someone_else', houseId: 'house_1' },
    { id: 1, householdId: 'settler_family_1', houseId: 'house_1' },
    'house_receipt_1',
  ]) {
    const r = advanceSettler(arrived, { action: 'assign_house', houseReceipt });
    assert.equal(r.ok, false, JSON.stringify(houseReceipt));
    assert.equal(r.reason, 'INVALID_HOUSE_RECEIPT');
  }

  const housed = housedState();
  for (const settlementReceipt of [
    undefined,
    null,
    {},
    { id: '', householdId: 'settler_family_1' },
    { id: 's1', householdId: 'someone_else' },
    { id: 1, householdId: 'settler_family_1' },
  ]) {
    const r = advanceSettler(housed, { action: 'complete_settlement', settlementReceipt });
    assert.equal(r.ok, false, JSON.stringify(settlementReceipt));
    assert.equal(r.reason, 'INVALID_SETTLEMENT_RECEIPT');
  }

  // Settlement receipt id must differ from the house receipt id.
  const conflict = advanceSettler(housed, {
    action: 'complete_settlement',
    settlementReceipt: { id: HOUSE_RECEIPT.id, householdId: 'settler_family_1' },
  });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.reason, 'RECEIPT_ID_CONFLICT');
});

test('Stage must be consistent with the receipts carried in state', () => {
  const settle = { action: 'complete_settlement', settlementReceipt: { ...SETTLEMENT_RECEIPT } };
  const inconsistent = [
    // Forged housed/settled without the receipts that prove the stage.
    { householdId: 'settler_family_1', stage: 'housed' },
    { householdId: 'settler_family_1', stage: 'housed', houseReceipt: null, settlementReceipt: null },
    { householdId: 'settler_family_1', stage: 'settled', houseReceipt: { ...HOUSE_RECEIPT }, settlementReceipt: null },
    // Receipts ahead of the stage.
    { householdId: 'settler_family_1', stage: 'arrived', houseReceipt: { ...HOUSE_RECEIPT }, settlementReceipt: null },
    { householdId: 'settler_family_1', stage: 'housed', houseReceipt: { ...HOUSE_RECEIPT }, settlementReceipt: { ...SETTLEMENT_RECEIPT } },
    // Receipt for another household / malformed receipt / same receipt id twice.
    { householdId: 'settler_family_1', stage: 'housed', houseReceipt: { id: 'h1', householdId: 'someone_else', houseId: 'house_1' }, settlementReceipt: null },
    { householdId: 'settler_family_1', stage: 'housed', houseReceipt: { id: 'h1', householdId: 'settler_family_1' }, settlementReceipt: null },
    { householdId: 'settler_family_1', stage: 'settled', houseReceipt: { ...HOUSE_RECEIPT }, settlementReceipt: { id: HOUSE_RECEIPT.id, householdId: 'settler_family_1' } },
    // Unknown stage.
    { householdId: 'settler_family_1', stage: 'gone', houseReceipt: null, settlementReceipt: null },
  ];
  for (const state of inconsistent) {
    const r = advanceSettler(state, settle);
    assert.equal(r.ok, false, JSON.stringify(state));
    assert.equal(r.reason, 'INCONSISTENT_STATE', JSON.stringify(state));
  }
});

test('Fails closed on getter and throwing Proxy inputs, state, and receipts', () => {
  const badHour = {};
  Object.defineProperty(badHour, 'hour', { get() { throw new Error('boom'); } });
  assert.equal(evaluateResidentDay(badHour).ok, false);
  const proxyInput = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(evaluateResidentDay(proxyInput).ok, false);
  assert.equal(advanceSettler(createSettlerState().state, proxyInput).ok, false);

  // Getter / Proxy state: descriptor snapshot must not invoke or trust them.
  const getterState = { householdId: 'settler_family_1' };
  Object.defineProperty(getterState, 'stage', { get() { return 'housed'; } });
  assert.equal(advanceSettler(getterState, {
    action: 'complete_settlement',
    settlementReceipt: { ...SETTLEMENT_RECEIPT },
  }).reason, 'ACCESSOR_OR_PROXY_FORBIDDEN');

  const proxyState = new Proxy(
    { householdId: 'settler_family_1', stage: 'housed' },
    { getOwnPropertyDescriptor() { throw new Error('trap'); } },
  );
  assert.equal(advanceSettler(proxyState, {
    action: 'complete_settlement',
    settlementReceipt: { ...SETTLEMENT_RECEIPT },
  }).reason, 'ACCESSOR_OR_PROXY_FORBIDDEN');

  // Getter inside a receipt (input side and state side).
  const getterReceipt = { householdId: 'settler_family_1', houseId: 'house_1' };
  Object.defineProperty(getterReceipt, 'id', { get() { return 'h1'; } });
  assert.equal(advanceSettler(createSettlerState().state, {
    action: 'assign_house',
    houseReceipt: getterReceipt,
  }).reason, 'ACCESSOR_OR_PROXY_FORBIDDEN');

  const proxyReceipt = new Proxy({ ...HOUSE_RECEIPT }, {
    getOwnPropertyDescriptor() { throw new Error('trap'); },
  });
  assert.equal(advanceSettler(
    { householdId: 'settler_family_1', stage: 'housed', houseReceipt: proxyReceipt, settlementReceipt: null },
    { action: 'complete_settlement', settlementReceipt: { ...SETTLEMENT_RECEIPT } },
  ).reason, 'ACCESSOR_OR_PROXY_FORBIDDEN');

  // Getter for the receipt field itself on input.
  const getterInput = { action: 'assign_house' };
  Object.defineProperty(getterInput, 'houseReceipt', { get() { return { ...HOUSE_RECEIPT }; } });
  assert.equal(advanceSettler(createSettlerState().state, getterInput).reason, 'ACCESSOR_OR_PROXY_FORBIDDEN');
});

test('닷 반례 v1.2.0: revoked Proxy 입력은 예외 전파 없이 fail-closed', () => {
  const revoked = () => {
    const p = Proxy.revocable({}, {});
    p.revoke();
    return p.proxy;
  };
  const arrived = createSettlerState().state;
  const cases = [
    () => evaluateResidentDay(revoked()),
    () => advanceSettler(revoked(), { action: 'assign_house', houseReceipt: { ...HOUSE_RECEIPT } }),
    () => advanceSettler(arrived, revoked()),
    () => advanceSettler(arrived, { action: 'assign_house', houseReceipt: revoked() }),
    () => advanceSettler(
      {
        householdId: 'settler_family_1', stage: 'housed',
        houseReceipt: revoked(), settlementReceipt: null,
      },
      { action: 'complete_settlement', settlementReceipt: { ...SETTLEMENT_RECEIPT } },
    ),
  ];
  for (const run of cases) {
    let r;
    assert.doesNotThrow(() => { r = run(); });
    assert.equal(r.ok, false);
  }
  assert.equal(resolveTimeBand(revoked()), null);
  // 유지 확인: 시간대 경계는 그대로다.
  assert.equal(resolveTimeBand(6), 'morning');
  assert.equal(resolveTimeBand(16.5), 'sunset');
  assert.equal(resolveTimeBand(19.5), 'night');
});
