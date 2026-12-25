import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION, SPECIES, listSpecies, getSpecies, levelForXp,
  createStable, validateState, derivedStats, getMountView,
  buyMount, sellMount, setActiveMount, clearActiveMount, renameMount,
  buyFeed, feedMount, restMount, restAll, trainMount, travel,
  upgradeCapacity, payUpkeep, summarize,
  grantScoutWarhorse, unlockStable, WARHORSE_SPECIES_ID, SCOUT_CAPTAIN_ID,
  SCOUT_GRANT_RECEIPT_KIND, STABLE_UNLOCK_RECEIPT_KIND,
} from '../modules/mount_stable_v1.js';

const OWNER = 'hero_1';
function grantReceipt(over = {}) {
  return {
    receiptId: 'grant_receipt_1', kind: SCOUT_GRANT_RECEIPT_KIND,
    ownerId: OWNER, act: 1, giverId: SCOUT_CAPTAIN_ID, instanceId: 'warhorse_1', ...over,
  };
}
function unlockReceipt(over = {}) {
  return {
    receiptId: 'unlock_receipt_1', kind: STABLE_UNLOCK_RECEIPT_KIND,
    ownerId: OWNER, act: 2, ...over,
  };
}
function unlock(state, over = {}) {
  return unlockStable(state, { act: 2, ledgerReceipt: unlockReceipt(), ...over });
}

function unlockedStable(over = {}) {
  const created = createStable({ ownerId: OWNER, capacity: 3, gold: 2000, feed: 10, ...over });
  assert.equal(created.ok, true);
  const unlocked = unlock(created.state);
  assert.equal(unlocked.ok, true);
  return unlocked.state;
}

function stableWithMount(over = {}) {
  const bought = buyMount(unlockedStable(over), 'road_courser', 'courser_1', '바람');
  assert.equal(bought.ok, true);
  return bought.state;
}

test('catalog: frozen species incl. grant-only warhorse, level thresholds', () => {
  assert.equal(VERSION, 1);
  assert.deepEqual(SPECIES.map((s) => s.id),
    ['pack_mule', 'lantern_pony', 'road_courser', 'destrier', 'warhorse']);
  assert.equal(getSpecies('warhorse').name, '군마');
  assert.equal(getSpecies('warhorse').purchasable, false);
  assert.ok(SPECIES.filter((sp) => sp.id !== 'warhorse').every((sp) => sp.purchasable === true));
  assert.ok(Object.isFrozen(SPECIES) && SPECIES.every((s) => Object.isFrozen(s)));
  assert.equal(listSpecies(), SPECIES);
  assert.equal(getSpecies('dragon'), null);
  assert.deepEqual([0, 99, 100, 249, 250, 449, 450, 699, 700, 5000].map(levelForXp),
    [1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  assert.equal(levelForXp(-1), null);
  assert.equal(levelForXp(1.5), null);
});

test('createStable validates options fail-closed', () => {
  assert.equal(createStable({ ownerId: OWNER, capacity: 2, gold: 100, feed: 5 }).ok, true);
  for (const bad of [
    null, {}, { capacity: 2, gold: 0, feed: 0 },
    { ownerId: 'Bad Owner!', capacity: 2, gold: 0, feed: 0 },
    { ownerId: OWNER, capacity: 0, gold: 0, feed: 0 }, { ownerId: OWNER, capacity: 13, gold: 0, feed: 0 },
    { ownerId: OWNER, capacity: 2, gold: -1, feed: 0 }, { ownerId: OWNER, capacity: 2, gold: 0, feed: 1000 },
    { ownerId: OWNER, capacity: 2, gold: 0, feed: 0, bonus: 1 }, { ownerId: OWNER, capacity: 2.5, gold: 0, feed: 0 },
  ]) {
    assert.equal(createStable(bad).ok, false, JSON.stringify(bad));
  }
  const s = createStable({ ownerId: OWNER, capacity: 2, gold: 100, feed: 5 }).state;
  assert.ok(Object.isFrozen(s) && Object.isFrozen(s.mounts));
  assert.equal(validateState(s).ok, true);
  assert.deepEqual(
    { act: s.act, stableUnlocked: s.stableUnlocked, scoutGrantClaimed: s.scoutGrantClaimed },
    { act: 1, stableUnlocked: false, scoutGrantClaimed: false },
    'fresh stable starts Act 1, locked, grant unclaimed',
  );
});

test('buyMount: charges price, rejects duplicates/full/unaffordable/bad ids', () => {
  const s0 = unlockedStable({ capacity: 1, gold: 500, feed: 0 });
  const bought = buyMount(s0, 'pack_mule', 'mule_1', '  짐꾼  ');
  assert.equal(bought.ok, true);
  assert.equal(bought.price, 120);
  assert.equal(bought.state.gold, 380);
  assert.equal(bought.state.mounts[0].name, '짐꾼', 'name trimmed');
  assert.equal(s0.mounts.length, 0, 'input untouched');

  assert.equal(buyMount(bought.state, 'pack_mule', 'mule_2', 'x').error.code, 'STABLE_FULL');
  const roomy = unlockedStable({ capacity: 3, gold: 500, feed: 0 });
  const one = buyMount(roomy, 'pack_mule', 'mule_1', '짐꾼').state;
  assert.equal(buyMount(one, 'pack_mule', 'mule_1', '다른').error.code, 'DUPLICATE_INSTANCE_ID');
  assert.equal(buyMount(one, 'destrier', 'war_1', '전투').error.code, 'INSUFFICIENT_GOLD');
  assert.equal(buyMount(one, 'dragon', 'd_1', '용').error.code, 'UNKNOWN_SPECIES');
  assert.equal(buyMount(one, 'pack_mule', 'Bad Id!', 'x').error.code, 'INVALID_INSTANCE_ID');
  assert.equal(buyMount(one, 'pack_mule', 'mule_2', '   ').error.code, 'INVALID_NAME');
  assert.equal(buyMount(one, 'pack_mule', 'mule_2', '가'.repeat(25)).error.code, 'INVALID_NAME');
  const failed = buyMount(one, 'destrier', 'war_1', '전투');
  assert.equal(failed.state, one, 'failure returns identical state reference');
  assert.deepEqual(failed.error.details, { required: 900, gold: 380 });
});

test('derived stats and sell price are deterministic', () => {
  const s = stableWithMount();
  const view = getMountView(s, 'courser_1');
  assert.equal(view.ok, true);
  // road_courser: carry 60 + bond10 -> +0 ; speed 11 ; sell floor(450*160/200)=360
  assert.deepEqual(view.derived, {
    effectiveCarryKg: 60, effectiveSpeedKmh: 11, upkeepPerDay: 4, sellPrice: 360,
  });
  assert.equal(derivedStats({ ...view.mount, health: 30 }).effectiveSpeedKmh, 9);
  assert.equal(derivedStats({ ...view.mount, health: 60 }).effectiveSpeedKmh, 10);
  assert.equal(derivedStats({ ...view.mount, bond: 100 }).effectiveCarryKg, 68);
  assert.equal(derivedStats(null), null);
  assert.equal(getMountView(s, 'ghost').error.code, 'UNKNOWN_MOUNT');
});

test('sellMount: active mount protected, proceeds credited', () => {
  let s = stableWithMount();
  s = setActiveMount(s, 'courser_1').state;
  assert.equal(sellMount(s, 'courser_1').error.code, 'MOUNT_ACTIVE');
  s = clearActiveMount(s).state;
  assert.equal(clearActiveMount(s).error.code, 'NO_ACTIVE_MOUNT');
  const goldBefore = s.gold;
  const sold = sellMount(s, 'courser_1');
  assert.equal(sold.price, 360);
  assert.equal(sold.state.gold, goldBefore + 360);
  assert.equal(sold.state.mounts.length, 0);
  assert.equal(sellMount(sold.state, 'courser_1').error.code, 'UNKNOWN_MOUNT');
});

test('travel: exact stamina/minutes math, load and stamina gates', () => {
  let s = stableWithMount();
  assert.equal(travel(s, 10, 0).error.code, 'NO_ACTIVE_MOUNT');
  s = setActiveMount(s, 'courser_1').state;
  assert.equal(travel(s, 10, 61).error.code, 'OVERLOADED');
  assert.equal(travel(s, 0, 0).error.code, 'INVALID_DISTANCE');
  assert.equal(travel(s, 10, -1).error.code, 'INVALID_LOAD');

  // 20 km, 30 kg on 60 kg carry, staminaPer10Km 12:
  // cost = ceil(20*12*90 / 600) = 36 ; minutes = ceil(20*60/11) = 110
  const trip = travel(s, 20, 30);
  assert.equal(trip.ok, true);
  assert.equal(trip.staminaCost, 36);
  assert.equal(trip.minutes, 110);
  assert.equal(trip.xpGained, 4);
  assert.equal(trip.state.mounts[0].stamina, 64);
  assert.equal(trip.state.mounts[0].bond, 11, 'bond +1 for >=10 km');
  assert.equal(s.mounts[0].stamina, 100, 'input untouched');

  const far = travel(trip.state, 500, 0);
  assert.equal(far.error.code, 'INSUFFICIENT_STAMINA');
  assert.equal(far.state, trip.state);
});

test('feed/rest/train cycle with caps and stock accounting', () => {
  let s = stableWithMount();
  assert.equal(feedMount(s, 'courser_1', 1).error.code, 'ALREADY_FULL');
  assert.equal(restMount(s, 'courser_1').error.code, 'ALREADY_RESTED');
  assert.equal(restAll(s).error.code, 'ALREADY_RESTED');

  s = setActiveMount(s, 'courser_1').state;
  s = travel(s, 20, 30).state; // stamina 64
  const fed = feedMount(s, 'courser_1', 2);
  assert.equal(fed.state.mounts[0].stamina, 100, '64 + 36 capped at 100');
  assert.equal(fed.state.feed, 8);
  assert.equal(feedMount(fed.state, 'courser_1', 6).error.code, 'INVALID_UNITS');

  const trained = trainMount(fed.state, 'courser_1');
  assert.equal(trained.xpGained, 30);
  assert.equal(trained.state.mounts[0].stamina, 85);
  assert.equal(trained.levelUp, false);

  const rested = restMount(trained.state, 'courser_1');
  assert.equal(rested.state.mounts[0].stamina, 100);

  const poor = { ...rested.state, feed: 0 };
  // hand-built state is still schema-valid; feeding must fail on stock
  const tired = trainMount(poor, 'courser_1').state;
  assert.equal(feedMount(tired, 'courser_1', 1).error.code, 'INSUFFICIENT_FEED');
});

test('training to level up raises derived carry', () => {
  let s = stableWithMount();
  // 4 trainings * 30 xp = 120 xp -> level 2, resting between sessions
  for (let i = 0; i < 4; i += 1) {
    const t = trainMount(s, 'courser_1');
    assert.equal(t.ok, true);
    s = t.state;
    if (i < 3) s = restMount(s, 'courser_1').state;
  }
  assert.equal(s.mounts[0].xp, 120);
  assert.equal(s.mounts[0].level, 2);
  assert.equal(getMountView(s, 'courser_1').derived.effectiveCarryKg, 65);
});

test('buyFeed, upgradeCapacity, payUpkeep are atomic on insufficient gold', () => {
  let s = stableWithMount(); // gold 1550, capacity 3, feed 10
  const fed = buyFeed(s, 10);
  assert.equal(fed.cost, 30);
  assert.equal(fed.state.feed, 20);
  assert.equal(buyFeed(fed.state, 980).error.code, 'FEED_OVERFLOW');

  const upgraded = upgradeCapacity(fed.state);
  assert.equal(upgraded.cost, 450);
  assert.equal(upgraded.state.capacity, 4);

  const upkeep = payUpkeep(upgraded.state, 7);
  assert.equal(upkeep.perDay, 4);
  assert.equal(upkeep.totalCost, 28);
  assert.equal(upkeep.state.gold, upgraded.state.gold - 28);
  assert.equal(payUpkeep(upkeep.state, 31).error.code, 'INVALID_DAYS');

  const broke = unlockedStable({ capacity: 2, gold: 10, feed: 0 });
  const withMule = { ...broke, mounts: [{ instanceId: 'm1', speciesId: 'pack_mule', name: '짐꾼', bond: 10, stamina: 100, health: 100, xp: 0, level: 1 }] };
  const failedUpkeep = payUpkeep(withMule, 30); // needs 60, has 10
  assert.equal(failedUpkeep.error.code, 'INSUFFICIENT_GOLD');
  assert.equal(failedUpkeep.state, withMule, 'no partial charge');
  assert.equal(upgradeCapacity(broke).error.code, 'INSUFFICIENT_GOLD');
  assert.equal(buyFeed(broke, 100).error.code, 'INSUFFICIENT_GOLD');
});

test('renameMount trims and validates', () => {
  const s = stableWithMount();
  const renamed = renameMount(s, 'courser_1', '  질풍  ');
  assert.equal(renamed.state.mounts[0].name, '질풍');
  assert.equal(renameMount(s, 'courser_1', 'bad\nname').error.code, 'INVALID_NAME');
  assert.equal(renameMount(s, 'ghost', 'x').error.code, 'UNKNOWN_MOUNT');
});

test('invalid states rejected wholesale (schema, dup ids, dangling active, level/xp)', () => {
  const s = stableWithMount();
  const mount = s.mounts[0];
  const badStates = [
    null, [], { ...s, version: 2 }, { ...s, gold: -5 }, { ...s, extra: 1 },
    { ...s, capacity: 0 }, { ...s, activeMountId: 'ghost' },
    { ...s, mounts: [mount, mount] },
    { ...s, mounts: [{ ...mount, level: 5 }] },
    { ...s, mounts: [{ ...mount, speciesId: 'dragon' }] },
    { ...s, mounts: [{ ...mount, stamina: 101 }] },
    { ...s, mounts: [{ ...mount, name: ' padded ' }] },
    { ...s, act: 1 }, // Act 1 but stableUnlocked (and holding a purchased mount)
    { ...s, stableUnlocked: false }, // Act 2 but locked flag
    { ...s, act: 0, stableUnlocked: false },
    { ...s, scoutGrantClaimed: 'yes' },
    // Warhorse without the claim, and two warhorses, are impossible states.
    { ...s, mounts: [{ ...mount, speciesId: 'warhorse' }] },
    { ...s, scoutGrantClaimed: true, mounts: [
      { ...mount, speciesId: 'warhorse' },
      { ...mount, instanceId: 'war_2', speciesId: 'warhorse' },
    ] },
  ];
  for (const bad of badStates) {
    assert.equal(validateState(bad).ok, false, JSON.stringify(bad));
    assert.equal(buyFeed(bad, 1).error.code, 'INVALID_STATE');
  }
});

test('summarize and determinism', () => {
  const run = () => {
    let s = stableWithMount();
    s = setActiveMount(s, 'courser_1').state;
    return travel(s, 33, 12);
  };
  assert.deepEqual(run(), run());
  const summary = summarize(run().state);
  assert.deepEqual(
    { occupied: summary.occupied, freeStalls: summary.freeStalls, upkeepPerDay: summary.upkeepPerDay },
    { occupied: 1, freeStalls: 2, upkeepPerDay: 4 },
  );
  assert.deepEqual(
    { act: summary.act, stableUnlocked: summary.stableUnlocked, scoutGrantClaimed: summary.scoutGrantClaimed },
    { act: 2, stableUnlocked: true, scoutGrantClaimed: false },
  );
  assert.ok(Object.isFrozen(run().state.mounts[0]));
});

test('Act 1: scout captain grants one warhorse once; stable locked until Act 2', () => {
  const s0 = createStable({ ownerId: OWNER, capacity: 3, gold: 1000, feed: 10 }).state;
  const grant = (state, over = {}) => grantScoutWarhorse(state, {
    act: 1, giverId: SCOUT_CAPTAIN_ID, instanceId: 'warhorse_1', name: '철기',
    ledgerReceipt: grantReceipt({ instanceId: over.instanceId ?? 'warhorse_1' }), ...over,
  });

  // Stable services are locked in Act 1, before and after the grant.
  assert.equal(buyMount(s0, 'pack_mule', 'mule_1', '짐꾼').error.code, 'STABLE_LOCKED');
  assert.equal(buyFeed(s0, 1).error.code, 'STABLE_LOCKED');
  assert.equal(upgradeCapacity(s0).error.code, 'STABLE_LOCKED');
  assert.equal(payUpkeep(s0, 1).error.code, 'STABLE_LOCKED');

  // Only the scout captain, only in Act 1, only well-formed options.
  assert.equal(grant(s0, { giverId: 'innkeeper' }).error.code, 'WRONG_GIVER');
  assert.equal(grant(s0, { act: 2 }).error.code, 'WRONG_ACT');
  assert.equal(grantScoutWarhorse(s0, { act: 1, giverId: SCOUT_CAPTAIN_ID }).error.code, 'INVALID_OPTIONS');
  assert.equal(grant(s0, { instanceId: 'Bad Id!' }).error.code, 'INVALID_INSTANCE_ID');
  assert.equal(grant(s0, { name: '  ' }).error.code, 'INVALID_NAME');
  assert.equal(s0.mounts.length, 0, 'failed grants add nothing');

  const granted = grant(s0);
  assert.equal(granted.ok, true);
  assert.equal(granted.price, 0, 'grant is free');
  assert.equal(granted.state.gold, 1000, 'gold untouched');
  assert.equal(granted.state.scoutGrantClaimed, true);
  assert.equal(granted.state.scoutGrantReceiptId, granted.ledgerReceiptId);
  assert.equal(granted.state.activeMountId, 'warhorse_1');
  assert.equal(granted.state.mounts[0].speciesId, WARHORSE_SPECIES_ID);
  assert.equal(granted.state.mounts[0].bond, 20);
  assert.equal(validateState(granted.state).ok, true);

  // Exactly once.
  const again = grant(granted.state, { instanceId: 'warhorse_2', name: '둘째' });
  assert.equal(again.error.code, 'GRANT_ALREADY_CLAIMED');
  assert.equal(again.state, granted.state);

  // The granted horse can be ridden in Act 1: 20 km, 30 kg, carry 90,
  // staminaPer10Km 12 -> ceil(20*12*120/900)=32, minutes ceil(1200/11)=110.
  const trip = travel(granted.state, 20, 30);
  assert.equal(trip.ok, true);
  assert.equal(trip.staminaCost, 32);
  assert.equal(trip.minutes, 110);
  // ...but stable care/commerce stays locked even for the tired warhorse.
  for (const result of [
    sellMount(trip.state, 'warhorse_1'),
    feedMount(trip.state, 'warhorse_1', 1),
    restMount(trip.state, 'warhorse_1'),
    restAll(trip.state),
    trainMount(trip.state, 'warhorse_1'),
    buyMount(trip.state, 'warhorse', 'warhorse_2', '둘째'),
  ]) {
    assert.equal(result.error.code, 'STABLE_LOCKED');
    assert.equal(result.state, trip.state);
  }

  // Act 2 unlock: one-way, act must be 2.
  assert.equal(unlockStable(trip.state, { act: 1, ledgerReceipt: unlockReceipt() }).error.code, 'WRONG_ACT');
  assert.equal(unlockStable(trip.state, { act: 2 }).error.code, 'INVALID_OPTIONS', 'no receipt, no unlock');
  assert.equal(unlockStable(trip.state, {}).error.code, 'INVALID_OPTIONS');
  const unlocked = unlock(trip.state);
  assert.equal(unlocked.ok, true);
  assert.deepEqual(
    { act: unlocked.state.act, stableUnlocked: unlocked.state.stableUnlocked },
    { act: 2, stableUnlocked: true },
  );
  assert.equal(unlock(unlocked.state).error.code, 'ALREADY_UNLOCKED');

  // After unlock: services open, but the warhorse is still not purchasable
  // and the grant never comes back, even after selling the granted horse.
  assert.equal(buyMount(unlocked.state, 'warhorse', 'warhorse_2', '둘째').error.code, 'NOT_PURCHASABLE');
  assert.equal(grant(unlocked.state, { instanceId: 'warhorse_2', name: '둘째' }).error.code, 'WRONG_ACT');
  assert.equal(feedMount(unlocked.state, 'warhorse_1', 1).ok, true);
  let cur = clearActiveMount(unlocked.state).state;
  const sold = sellMount(cur, 'warhorse_1');
  assert.equal(sold.ok, true);
  assert.equal(sold.state.scoutGrantClaimed, true, 'claim survives the sale');
  assert.equal(grant(sold.state, { instanceId: 'warhorse_2', name: '둘째' }).error.code, 'WRONG_ACT');
  assert.equal(buyMount(sold.state, 'pack_mule', 'mule_1', '짐꾼').ok, true, 'normal purchases open in Act 2');
});

test('missed Act 1 grant stays missed; forged Act 1 mounts are invalid', () => {
  const s0 = createStable({ ownerId: OWNER, capacity: 2, gold: 500, feed: 0 }).state;
  const unlocked = unlock(s0).state;
  assert.equal(grantScoutWarhorse(unlocked, {
    act: 1, giverId: SCOUT_CAPTAIN_ID, instanceId: 'warhorse_1', name: '철기',
    ledgerReceipt: grantReceipt(),
  }).error.code, 'WRONG_ACT');

  const mule = { instanceId: 'm1', speciesId: 'pack_mule', name: '짐꾼', bond: 10, stamina: 100, health: 100, xp: 0, level: 1 };
  const war = { ...mule, instanceId: 'w1', speciesId: 'warhorse' };
  for (const forged of [
    { ...s0, mounts: [mule] }, // purchased species before unlock
    { ...s0, mounts: [war] }, // warhorse without claim
    { ...s0, scoutGrantClaimed: true }, // claimed but horse missing in Act 1
    { ...s0, scoutGrantClaimed: true, mounts: [war, { ...war, instanceId: 'w2' }] },
  ]) {
    assert.equal(validateState(forged).ok, false, JSON.stringify(forged.mounts));
    assert.equal(travel(forged, 10, 0).error.code, 'INVALID_STATE');
  }
});

test('ledger binding: gates need owner-bound receipts, replay/forgery refused', () => {
  const s0 = createStable({ ownerId: OWNER, capacity: 3, gold: 1000, feed: 10 }).state;
  const base = {
    act: 1, giverId: SCOUT_CAPTAIN_ID, instanceId: 'warhorse_1', name: '철기',
  };
  // No receipt at all, and every binding mismatch, fail closed.
  assert.equal(grantScoutWarhorse(s0, base).error.code, 'INVALID_OPTIONS');
  for (const receipt of [
    grantReceipt({ ownerId: 'other_hero' }),
    grantReceipt({ kind: STABLE_UNLOCK_RECEIPT_KIND }),
    grantReceipt({ act: 2 }),
    grantReceipt({ giverId: 'innkeeper' }),
    grantReceipt({ instanceId: 'warhorse_2' }),
    grantReceipt({ receiptId: 'Bad Receipt!' }),
    { ...grantReceipt(), extra: 1 },
    null, 'grant_receipt_1',
  ]) {
    const result = grantScoutWarhorse(s0, { ...base, ledgerReceipt: receipt });
    assert.equal(result.ok, false, JSON.stringify(receipt));
    assert.equal(result.state, s0);
  }
  assert.equal(
    grantScoutWarhorse(s0, { ...base, ledgerReceipt: grantReceipt({ ownerId: 'other_hero' }) })
      .error.code, 'LEDGER_RECEIPT_MISMATCH');

  const granted = grantScoutWarhorse(s0, { ...base, ledgerReceipt: grantReceipt() });
  assert.equal(granted.ok, true);
  assert.equal(granted.state.scoutGrantReceiptId, 'grant_receipt_1');

  // The consumed grant receipt cannot be replayed as the unlock receipt,
  // even relabelled with the unlock kind.
  assert.equal(unlockStable(granted.state, {
    act: 2, ledgerReceipt: unlockReceipt({ receiptId: 'grant_receipt_1' }),
  }).error.code, 'LEDGER_RECEIPT_REPLAYED');
  // Unlock receipt bound to another owner / wrong kind / wrong act refused.
  for (const receipt of [
    unlockReceipt({ ownerId: 'other_hero' }),
    unlockReceipt({ kind: SCOUT_GRANT_RECEIPT_KIND }),
    unlockReceipt({ act: 1 }),
  ]) {
    assert.equal(unlockStable(granted.state, { act: 2, ledgerReceipt: receipt }).ok, false);
  }
  const unlocked = unlock(granted.state);
  assert.equal(unlocked.ok, true);
  assert.equal(unlocked.state.stableUnlockReceiptId, 'unlock_receipt_1');
  assert.equal(validateState(unlocked.state).ok, true);

  // Forged states: flag without receipt, receipt without flag, one
  // receipt opening both gates, or a swapped owner all invalid.
  for (const forged of [
    { ...s0, scoutGrantClaimed: true },
    { ...s0, scoutGrantReceiptId: 'grant_receipt_1' },
    { ...unlocked.state, stableUnlockReceiptId: null },
    { ...unlocked.state, stableUnlockReceiptId: 'grant_receipt_1' },
    { ...unlocked.state, ownerId: 'Bad Owner!' },
    { ...s0, act: 2, stableUnlocked: true },
  ]) {
    assert.equal(validateState(forged).ok, false);
    assert.equal(buyMount(forged, 'pack_mule', 'm1', '짐꾼').error.code, 'INVALID_STATE');
  }
});
