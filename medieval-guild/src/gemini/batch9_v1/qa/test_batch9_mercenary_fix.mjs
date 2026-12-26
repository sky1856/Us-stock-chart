// Regression QA for DOT HOLD 8090861929 fixes in ai_mercenary_squad_v1.js (v1.1.0).
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MODULE_VERSION,
  MODULE_META,
  MAX_HIRED_MERCENARIES,
  MAX_UPKEEP_CYCLES,
  MERCENARY_ASSET_SLUGS,
  MERCENARY_ASSET_FILES,
  MERCENARY_ROSTER,
  createMercenarySquadState,
  hireMercenary,
  deployMercenary,
  dismissMercenary,
  evaluatePartySynergies,
  computeCycleUpkeep,
  chargeUpkeepCycle,
} from '../ai_mercenary_squad_v1.js';

function hiredState(gold = 10000) {
  let s = createMercenarySquadState({ gold });
  s = hireMercenary(s, { id: 'm1', typeId: 'shield_warrior', txId: 'tx_h1' }).state;
  s = hireMercenary(s, { id: 'm2', typeId: 'healing_priest', txId: 'tx_h2' }).state;
  s = hireMercenary(s, { id: 'm3', typeId: 'longbow_archer', txId: 'tx_h3' }).state;
  return s;
}

function deployedState(gold = 10000) {
  let s = hiredState(gold);
  s = deployMercenary(s, 'm1').state;
  s = deployMercenary(s, 'm2').state;
  s = deployMercenary(s, 'm3').state;
  return s;
}

const clone = (s) => JSON.parse(JSON.stringify(s));

test('version v1.1.0 and meta verified/applied=false everywhere', () => {
  assert.equal(MODULE_VERSION, '1.1.0');
  assert.equal(MODULE_META.verified, false);
  assert.equal(MODULE_META.applied, false);
  const s = createMercenarySquadState({ gold: 1000 });
  assert.equal(s.version, '1.1.0');
  assert.equal(s.meta.verified, false);
  assert.equal(s.meta.applied, false);
  const h = hireMercenary(s, { id: 'm1', typeId: 'shield_warrior', txId: 'tx1' });
  assert.equal(h.meta.verified, false);
  assert.equal(h.meta.applied, false);
  assert.equal(h.state.meta.verified, false);
  const c = chargeUpkeepCycle(deployMercenary(h.state, 'm1').state, 'tx_up');
  assert.equal(c.ok, true);
  assert.equal(c.meta.verified, false);
  assert.equal(c.meta.applied, false);
  assert.equal(c.cas.expectedUpkeepCyclesPaid, 0);
  assert.equal(c.cas.nextUpkeepCyclesPaid, 1);
});

test('hire cap: 4th hire rejected, gold/tx untouched, dismissal frees a slot', () => {
  const s = hiredState();
  assert.equal(s.hired.length, MAX_HIRED_MERCENARIES);
  const goldBefore = s.gold;
  const fourth = hireMercenary(s, { id: 'm4', typeId: 'fire_mage', txId: 'tx_h4' });
  assert.equal(fourth.ok, false);
  assert.equal(fourth.reason, 'HIRED_CAPACITY_FULL');
  assert.equal(fourth.state.hired.length, 3);
  assert.equal(fourth.state.gold, goldBefore);
  assert.equal(fourth.state.consumedTxIds.includes('tx_h4'), false);
  // tx not consumed: after dismissing, the same txId can hire the 3rd slot.
  const freed = dismissMercenary(s, 'm3').state;
  const retry = hireMercenary(freed, { id: 'm4', typeId: 'fire_mage', txId: 'tx_h4' });
  assert.equal(retry.ok, true);
  assert.equal(retry.state.hired.length, 3);
  // Stored state with 4 hired entries is corruption, not a valid squad.
  const corrupt = clone(s);
  corrupt.hired.push({ id: 'm4', typeId: 'fire_mage', faceCovered: true });
  assert.equal(computeCycleUpkeep(corrupt).ok, false);
  assert.equal(computeCycleUpkeep(corrupt).reason, 'HIRED_OVER_CAPACITY');
});

test('faceCovered:false rejected on hire input and in stored state', () => {
  const s = createMercenarySquadState({ gold: 1000 });
  const bad = hireMercenary(s, { id: 'm1', typeId: 'shield_warrior', txId: 'tx1', faceCovered: false });
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'FACE_COVER_REQUIRED');
  assert.equal(bad.state.consumedTxIds.includes('tx1'), false);
  assert.equal(hireMercenary(s, { id: 'm1', typeId: 'shield_warrior', txId: 'tx1', faceCovered: 'yes' }).ok, false);
  const good = hireMercenary(s, { id: 'm1', typeId: 'shield_warrior', txId: 'tx1', faceCovered: true });
  assert.equal(good.ok, true);
  assert.equal(good.faceCovered, true);
  assert.equal(good.state.hired[0].faceCovered, true);
  const stored = clone(good.state);
  stored.hired[0].faceCovered = false;
  assert.equal(computeCycleUpkeep(stored).reason, 'FACE_COVER_REQUIRED');
  const missing = clone(good.state);
  delete missing.hired[0].faceCovered;
  assert.equal(computeCycleUpkeep(missing).ok, false);
});

test('upkeep cap: charge at 999999999 rejected pre-success, next compute still valid', () => {
  const s = clone(deployedState());
  s.upkeepCyclesPaid = MAX_UPKEEP_CYCLES; // 999999999
  const before = computeCycleUpkeep(s);
  assert.equal(before.ok, true);
  assert.equal(before.nextCycleId, null);
  assert.equal(before.chargeable, false);
  const goldBefore = s.gold;
  const res = chargeUpkeepCycle(s, 'tx_cap');
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'UPKEEP_CYCLE_CAP_REACHED');
  assert.equal(res.state.upkeepCyclesPaid, MAX_UPKEEP_CYCLES);
  assert.equal(res.state.gold, goldBefore);
  assert.equal(res.state.consumedTxIds.includes('tx_cap'), false);
  // The returned state must remain computable (no INVALID_CYCLE_COUNT trap).
  assert.equal(computeCycleUpkeep(res.state).ok, true);
  // Object form bound to cycleId 1000000000 is likewise refused.
  assert.equal(chargeUpkeepCycle(s, { txId: 'tx_cap2', cycleId: 1000000000 }).ok, false);
  // One below the cap succeeds exactly onto the cap and stays valid.
  const near = clone(deployedState());
  near.upkeepCyclesPaid = MAX_UPKEEP_CYCLES - 1;
  const okRes = chargeUpkeepCycle(near, { txId: 'tx_last', cycleId: MAX_UPKEEP_CYCLES });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.state.upkeepCyclesPaid, MAX_UPKEEP_CYCLES);
  assert.equal(computeCycleUpkeep(okRes.state).ok, true);
});

test('MC-04: empty squad charge rejected without consuming txId', () => {
  let s = createMercenarySquadState({ gold: 1000 });
  const empty = chargeUpkeepCycle(s, 'tx_up1');
  assert.equal(empty.ok, false);
  assert.equal(empty.reason, 'EMPTY_SQUAD_NO_UPKEEP');
  assert.equal(empty.txConsumed, false);
  assert.equal(empty.state.upkeepCyclesPaid, 0);
  assert.equal(empty.state.consumedTxIds.includes('tx_up1'), false);
  // Hired but undeployed is also an empty deployed squad.
  s = hireMercenary(s, { id: 'm1', typeId: 'shield_warrior', txId: 'tx_h1' }).state;
  assert.equal(chargeUpkeepCycle(s, 'tx_up1').reason, 'EMPTY_SQUAD_NO_UPKEEP');
  // Same txId works once deployed.
  s = deployMercenary(s, 'm1').state;
  const paid = chargeUpkeepCycle(s, 'tx_up1');
  assert.equal(paid.ok, true);
  assert.equal(paid.chargedGold, 18);
});

test('MC-01: duplicate consumedTxIds in stored state rejected', () => {
  const s = clone(deployedState());
  s.consumedTxIds.push(s.consumedTxIds[0]);
  const res = computeCycleUpkeep(s);
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'DUPLICATE_CONSUMED_TX_ID');
  assert.equal(chargeUpkeepCycle(s, 'tx_new').ok, false);
  assert.equal(hireMercenary(s, { id: 'm9', typeId: 'fire_mage', txId: 'tx_new' }).ok, false);
});

test('array snapshot: index getter runs 0 times, holes/custom iterator/Proxy fail closed', () => {
  const base = deployedState();

  let getterCalls = 0;
  const withGetter = clone(base);
  const txArr = [...withGetter.consumedTxIds];
  Object.defineProperty(txArr, '0', {
    get() { getterCalls += 1; return 'tx_h1'; },
    enumerable: true,
    configurable: true,
  });
  withGetter.consumedTxIds = txArr;
  assert.equal(computeCycleUpkeep(withGetter).ok, false);
  assert.equal(computeCycleUpkeep(withGetter).reason, 'ACCESSOR_PROPERTY_FORBIDDEN');
  assert.equal(getterCalls, 0);

  let hiredGetterCalls = 0;
  const hiredGetter = clone(base);
  const hiredArr = [...hiredGetter.hired];
  Object.defineProperty(hiredArr, '0', {
    get() { hiredGetterCalls += 1; return hiredArr[1]; },
    enumerable: true,
    configurable: true,
  });
  hiredGetter.hired = hiredArr;
  assert.equal(evaluatePartySynergies(hiredGetter).ok, false);
  assert.equal(hiredGetterCalls, 0);

  const holey = clone(base);
  const holeArr = ['tx_a', 'tx_b'];
  delete holeArr[0];
  holey.consumedTxIds = holeArr;
  assert.equal(computeCycleUpkeep(holey).reason, 'ARRAY_HOLE_FORBIDDEN');

  let iteratorCalls = 0;
  const customIter = clone(base);
  const iterArr = [...customIter.consumedTxIds];
  iterArr[Symbol.iterator] = function* gen() { iteratorCalls += 1; yield 'tx_evil'; };
  customIter.consumedTxIds = iterArr;
  assert.equal(computeCycleUpkeep(customIter).ok, false);
  assert.equal(computeCycleUpkeep(customIter).reason, 'CUSTOM_ITERATOR_FORBIDDEN');
  assert.equal(iteratorCalls, 0);

  const extraProp = clone(base);
  const extraArr = [...extraProp.deployedIds];
  extraArr.extra = 'x';
  extraProp.deployedIds = extraArr;
  assert.equal(computeCycleUpkeep(extraProp).ok, false);

  const proxyArr = clone(base);
  proxyArr.consumedTxIds = new Proxy([...base.consumedTxIds], {
    getOwnPropertyDescriptor() { throw new Error('trap'); },
  });
  assert.equal(computeCycleUpkeep(proxyArr).ok, false);
});

test('Proxy inputs never throw: state, request, options, charge request', () => {
  const boom = new Proxy({}, {
    getPrototypeOf() { throw new Error('trap'); },
    ownKeys() { throw new Error('trap'); },
    getOwnPropertyDescriptor() { throw new Error('trap'); },
  });
  const s = deployedState();
  assert.equal(computeCycleUpkeep(boom).ok, false);
  assert.equal(evaluatePartySynergies(boom).ok, false);
  assert.equal(hireMercenary(boom, { id: 'm9', typeId: 'fire_mage', txId: 'tx9' }).ok, false);
  assert.equal(hireMercenary(s, boom).ok, false);
  assert.equal(chargeUpkeepCycle(s, boom).ok, false);
  assert.equal(chargeUpkeepCycle(boom, 'tx1').ok, false);
  assert.equal(deployMercenary(boom, 'm1').ok, false);
  assert.equal(dismissMercenary(boom, 'm1').ok, false);
  assert.equal(createMercenarySquadState(boom).ok, false);
});

test('createMercenarySquadState: getter/invalid/unknown rejected, no silent default', () => {
  assert.equal(createMercenarySquadState().gold, 500);
  assert.equal(createMercenarySquadState({}).gold, 500);
  assert.equal(createMercenarySquadState({ gold: 0 }).gold, 0);
  for (const bad of [
    { gold: -1 }, { gold: 1.5 }, { gold: '500' }, { gold: 1000000000 },
    { gold: NaN }, { gold: undefined }, { bogus: 1 }, { ownerId: '' },
    null, 42, 'x', [],
  ]) {
    const res = createMercenarySquadState(bad);
    assert.equal(res.ok, false, JSON.stringify(bad));
    assert.equal(res.state, null);
  }
  let calls = 0;
  const opts = {};
  Object.defineProperty(opts, 'gold', {
    get() { calls += 1; return 999; },
    enumerable: true,
  });
  assert.equal(createMercenarySquadState(opts).ok, false);
  assert.equal(calls, 0);
});

test('asset slug mapping aligned to .glb asset names', () => {
  assert.deepEqual({ ...MERCENARY_ASSET_SLUGS }, {
    shield_warrior: 'merc-shield-warrior',
    longbow_archer: 'merc-longbow-archer',
    fire_mage: 'merc-flame-mage',
    healing_priest: 'merc-healer-priest',
  });
  for (const [typeId, slug] of Object.entries(MERCENARY_ASSET_SLUGS)) {
    assert.equal(MERCENARY_ASSET_FILES[typeId], `${slug}.glb`);
    assert.equal(MERCENARY_ROSTER[typeId].assetSlug, slug);
    assert.equal(MERCENARY_ROSTER[typeId].assetFile, `${slug}.glb`);
  }
  const s = createMercenarySquadState({ gold: 1000 });
  const h = hireMercenary(s, { id: 'm1', typeId: 'fire_mage', txId: 'tx1' });
  assert.equal(h.assetSlug, 'merc-flame-mage');
  assert.equal(h.assetFile, 'merc-flame-mage.glb');
});

test('charge binding: cycleId/time/owner/CAS expectations enforced', () => {
  const s = deployedState();
  assert.equal(chargeUpkeepCycle(s, { txId: 'a', cycleId: 2 }).reason, 'CYCLE_ID_MISMATCH');
  assert.equal(chargeUpkeepCycle(s, { txId: 'a' }).ok, false); // cycleId required in object form
  assert.equal(chargeUpkeepCycle(s, { txId: 'a', cycleId: 1, issuedAt: 2000, expiresAt: 1000 }).reason, 'INVALID_TIME_WINDOW');
  assert.equal(chargeUpkeepCycle(s, { txId: 'a', cycleId: 1, issuedAt: 1000 }).reason, 'INVALID_TIME_WINDOW');
  assert.equal(chargeUpkeepCycle(s, { txId: 'a', cycleId: 1, expectedGold: s.gold + 1 }).reason, 'STALE_STATE_CAS_MISMATCH');
  assert.equal(chargeUpkeepCycle(s, { txId: 'a', cycleId: 1, expectedUpkeepCyclesPaid: 7 }).reason, 'STALE_STATE_CAS_MISMATCH');
  assert.equal(chargeUpkeepCycle(s, { txId: 'a', cycleId: 1, ownerId: 'someone' }).reason, 'OWNER_MISMATCH');
  const ok = chargeUpkeepCycle(s, {
    txId: 'a', cycleId: 1, issuedAt: 1000, expiresAt: 2000,
    expectedGold: s.gold, expectedUpkeepCyclesPaid: 0,
    expectedConsumedTxCount: s.consumedTxIds.length,
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.timeBound, true);
  assert.equal(ok.cas.issuedAt, 1000);
  assert.equal(ok.cas.expiresAt, 2000);
  assert.equal(ok.cas.txId, 'a');
  assert.equal(ok.cas.cycleId, 1);

  // Owned state: string form and wrong owner refused, correct owner accepted.
  let owned = createMercenarySquadState({ gold: 1000, ownerId: 'guild-1' });
  assert.equal(hireMercenary(owned, { id: 'm1', typeId: 'shield_warrior', txId: 'tx_h1' }).reason, 'OWNER_BINDING_REQUIRED');
  owned = hireMercenary(owned, { id: 'm1', typeId: 'shield_warrior', txId: 'tx_h1', ownerId: 'guild-1' }).state;
  owned = deployMercenary(owned, 'm1').state;
  assert.equal(chargeUpkeepCycle(owned, 'tx_up').reason, 'OWNER_BINDING_REQUIRED');
  assert.equal(chargeUpkeepCycle(owned, { txId: 'tx_up', cycleId: 1, ownerId: 'guild-2' }).reason, 'OWNER_MISMATCH');
  const paid = chargeUpkeepCycle(owned, { txId: 'tx_up', cycleId: 1, ownerId: 'guild-1' });
  assert.equal(paid.ok, true);
  assert.equal(paid.ownerBound, true);
  assert.equal(paid.cas.ownerId, 'guild-1');
});

test('version/unknown-field/range validation, no silent defaults', () => {
  const s = deployedState();
  const oldVersion = clone(s);
  oldVersion.version = '1.0.0';
  assert.equal(computeCycleUpkeep(oldVersion).reason, 'VERSION_MISMATCH');
  const noVersion = clone(s);
  delete noVersion.version;
  assert.equal(computeCycleUpkeep(noVersion).ok, false);
  const unknown = clone(s);
  unknown.surprise = 1;
  assert.equal(computeCycleUpkeep(unknown).reason, 'UNKNOWN_FIELD');
  const badGold = clone(s);
  badGold.gold = -5;
  assert.equal(computeCycleUpkeep(badGold).reason, 'INVALID_GOLD');
  const claimedMeta = clone(s);
  claimedMeta.meta.verified = true;
  assert.equal(computeCycleUpkeep(claimedMeta).reason, 'META_CLAIM_FORBIDDEN');
  assert.equal(hireMercenary(s, { id: 'm9', typeId: 'fire_mage', txId: 'tx9', extra: 1 }).reason, 'UNKNOWN_FIELD');
  assert.equal(chargeUpkeepCycle(s, { txId: 'tx9', cycleId: 1, extra: 1 }).reason, 'UNKNOWN_FIELD');
  let calls = 0;
  const req = { id: 'm9', typeId: 'fire_mage' };
  Object.defineProperty(req, 'txId', { get() { calls += 1; return 'tx9'; }, enumerable: true });
  assert.equal(hireMercenary(createMercenarySquadState({ gold: 1000 }), req).ok, false);
  assert.equal(calls, 0);
});

test('existing behavior preserved: synergy, discount, dedup, insufficient gold', () => {
  const s = deployedState(1000);
  const syn = evaluatePartySynergies(s);
  assert.equal(syn.ok, true);
  assert.equal(syn.synergies.some((x) => x.id === 'frontline_bastion'), true);
  assert.equal(syn.synergies.some((x) => x.id === 'balanced_trio'), true);
  const calc = computeCycleUpkeep(s);
  assert.equal(calc.rawUpkeep, 18 + 22 + 20);
  assert.equal(calc.discountPct, 10);
  assert.equal(calc.totalUpkeep, 54);
  const pay = chargeUpkeepCycle(s, 'tx_up1');
  assert.equal(pay.ok, true);
  assert.equal(pay.discountPct, 10);
  assert.equal(chargeUpkeepCycle(pay.state, 'tx_up1').reason, 'DUPLICATE_TX_ID');
  const poor = clone(s);
  poor.gold = 10;
  const broke = chargeUpkeepCycle(poor, 'tx_up2');
  assert.equal(broke.ok, false);
  assert.equal(broke.reason, 'INSUFFICIENT_GOLD_FOR_UPKEEP');
  assert.equal(broke.state.consumedTxIds.includes('tx_up2'), false);
  assert.equal(deployMercenary(s, 'm1').reason, 'ALREADY_DEPLOYED');
  const dis = dismissMercenary(pay.state, 'm3');
  assert.equal(dis.ok, true);
  assert.equal(dis.state.deployedIds.length, 2);
  // Input state is never mutated.
  const frozen = deployedState();
  const snapshot = JSON.stringify(frozen);
  chargeUpkeepCycle(frozen, 'tx_immut');
  hireMercenary(frozen, { id: 'm9', typeId: 'fire_mage', txId: 'tx_immut2' });
  assert.equal(JSON.stringify(frozen), snapshot);
});
