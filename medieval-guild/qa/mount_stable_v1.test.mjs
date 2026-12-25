import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION, SPECIES, listSpecies, getSpecies, levelForXp,
  createStable, validateState, derivedStats, getMountView,
  buyMount, sellMount, setActiveMount, clearActiveMount, renameMount,
  buyFeed, feedMount, restMount, restAll, trainMount, travel,
  upgradeCapacity, payUpkeep, summarize,
  grantScoutWarhorse, unlockStable, WARHORSE_SPECIES_ID, SCOUT_CAPTAIN_ID,
  LEDGER_KIND_SCOUT_GRANT, LEDGER_KIND_STABLE_UNLOCK,
} from '../modules/mount_stable_v1.js';

function unlockedStable(over = {}) {
  const created = createStable({ capacity: 3, gold: 2000, feed: 10, ...over });
  assert.equal(created.ok, true);
  const unlocked = unlockStable(created.state, { act: 2 });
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
  assert.equal(createStable({ capacity: 2, gold: 100, feed: 5 }).ok, true);
  for (const bad of [
    null, {}, { capacity: 0, gold: 0, feed: 0 }, { capacity: 13, gold: 0, feed: 0 },
    { capacity: 2, gold: -1, feed: 0 }, { capacity: 2, gold: 0, feed: 1000 },
    { capacity: 2, gold: 0, feed: 0, bonus: 1 }, { capacity: 2.5, gold: 0, feed: 0 },
  ]) {
    assert.equal(createStable(bad).ok, false, JSON.stringify(bad));
  }
  const s = createStable({ capacity: 2, gold: 100, feed: 5 }).state;
  assert.ok(Object.isFrozen(s) && Object.isFrozen(s.mounts));
  assert.equal(validateState(s).ok, true);
  assert.deepEqual(
    { act: s.act, stableUnlocked: s.stableUnlocked, scoutGrantClaimed: s.scoutGrantClaimed },
    { act: 1, stableUnlocked: false, scoutGrantClaimed: false },
    'fresh stable starts Act 1, locked, grant unclaimed',
  );
  assert.deepEqual(s.ledger, [], 'fresh stable starts with an empty gate ledger');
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
  const s0 = createStable({ capacity: 3, gold: 1000, feed: 10 }).state;
  const grant = (state, over = {}) => grantScoutWarhorse(state, {
    act: 1, giverId: SCOUT_CAPTAIN_ID, instanceId: 'warhorse_1', name: '철기', ...over,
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
  assert.equal(unlockStable(trip.state, { act: 1 }).error.code, 'WRONG_ACT');
  assert.equal(unlockStable(trip.state, {}).error.code, 'INVALID_OPTIONS');
  const unlocked = unlockStable(trip.state, { act: 2 });
  assert.equal(unlocked.ok, true);
  assert.deepEqual(
    { act: unlocked.state.act, stableUnlocked: unlocked.state.stableUnlocked },
    { act: 2, stableUnlocked: true },
  );
  assert.equal(unlockStable(unlocked.state, { act: 2 }).error.code, 'ALREADY_UNLOCKED');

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
  const s0 = createStable({ capacity: 2, gold: 500, feed: 0 }).state;
  const unlocked = unlockStable(s0, { act: 2 }).state;
  assert.equal(grantScoutWarhorse(unlocked, {
    act: 1, giverId: SCOUT_CAPTAIN_ID, instanceId: 'warhorse_1', name: '철기',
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

test('ledger binding: grant/unlock recorded once, flags alone cannot open gates', () => {
  const s0 = createStable({ capacity: 3, gold: 1000, feed: 10 }).state;
  const grant = (state, over = {}) => grantScoutWarhorse(state, {
    act: 1, giverId: SCOUT_CAPTAIN_ID, instanceId: 'warhorse_1', name: '철기', ...over,
  });

  // Grant appends exactly one ledger entry bound to the granted instance.
  const granted = grant(s0);
  assert.equal(granted.ok, true);
  assert.deepEqual(granted.ledgerEntry, {
    seq: 1, kind: LEDGER_KIND_SCOUT_GRANT, act: 1,
    giverId: SCOUT_CAPTAIN_ID, speciesId: WARHORSE_SPECIES_ID, instanceId: 'warhorse_1',
  });
  assert.deepEqual(granted.state.ledger, [granted.ledgerEntry]);
  assert.ok(Object.isFrozen(granted.state.ledger) && Object.isFrozen(granted.state.ledger[0]));
  assert.deepEqual(s0.ledger, [], 'input ledger untouched');

  // Unlock appends the second entry; order grant -> unlock, seq contiguous.
  const unlocked = unlockStable(granted.state, { act: 2 });
  assert.equal(unlocked.ok, true);
  assert.deepEqual(unlocked.ledgerEntry, { seq: 2, kind: LEDGER_KIND_STABLE_UNLOCK, act: 2 });
  assert.deepEqual(unlocked.state.ledger.map((e) => [e.seq, e.kind]),
    [[1, LEDGER_KIND_SCOUT_GRANT], [2, LEDGER_KIND_STABLE_UNLOCK]]);
  assert.deepEqual(summarize(unlocked.state).ledger, unlocked.state.ledger);

  // Unlock without a grant is seq 1 and stays valid (missed grant).
  const missed = unlockStable(s0, { act: 2 });
  assert.deepEqual(missed.state.ledger, [{ seq: 1, kind: LEDGER_KIND_STABLE_UNLOCK, act: 2 }]);
  assert.equal(validateState(missed.state).ok, true);

  // Other transitions carry the ledger through unchanged.
  const bought = buyMount(unlocked.state, 'pack_mule', 'mule_1', '짐꾼');
  assert.equal(bought.ok, true);
  assert.deepEqual(bought.state.ledger, unlocked.state.ledger);
  const travelled = travel(unlocked.state, 10, 0);
  assert.equal(travelled.ok, true);
  assert.deepEqual(travelled.state.ledger, unlocked.state.ledger);

  // Selling the warhorse keeps the grant entry: no re-grant, no substitute.
  const sold = sellMount(clearActiveMount(unlocked.state).state, 'warhorse_1');
  assert.equal(sold.ok, true);
  assert.deepEqual(sold.state.ledger, unlocked.state.ledger, 'grant entry survives the sale');
  assert.equal(validateState(sold.state).ok, true);
  const substitute = {
    ...sold.state,
    mounts: [{ instanceId: 'warhorse_9', speciesId: 'warhorse', name: '대체', bond: 20, stamina: 100, health: 100, xp: 0, level: 1 }],
  };
  assert.equal(validateState(substitute).ok, false, 'different warhorse instance than ledger grant');

  // Flag flips / entry tampering make the whole state invalid.
  const g = granted.state;
  const u = unlocked.state;
  const [grantEntry, unlockEntry] = u.ledger;
  const tampered = [
    { ...g, scoutGrantClaimed: false }, // re-farm attempt: flag off, entry present
    { ...g, ledger: [] }, // claimed, entry deleted
    { ...s0, scoutGrantClaimed: true }, // claimed, no entry (and no horse)
    { ...s0, act: 2, stableUnlocked: true }, // Act 2 unlock by flags alone
    { ...u, stableUnlocked: false, act: 1 }, // unlock entry present, flags rewound
    { ...u, ledger: [grantEntry] }, // unlock entry deleted, flags still open
    { ...u, ledger: [unlockEntry, grantEntry] }, // reordered (seq also breaks)
    { ...u, ledger: [{ ...unlockEntry, seq: 1 }, { ...grantEntry, seq: 2 }] }, // grant after unlock
    { ...u, ledger: [grantEntry, { ...grantEntry, seq: 2 }] }, // duplicate grant
    { ...u, ledger: [grantEntry, unlockEntry, { ...unlockEntry, seq: 3 }] }, // duplicate unlock / too long
    { ...u, ledger: [{ ...grantEntry, seq: 2 }, { ...unlockEntry, seq: 3 }] }, // seq gap
    { ...u, ledger: [{ ...grantEntry, instanceId: 'warhorse_9' }, unlockEntry] }, // entry/horse mismatch
    { ...u, ledger: [{ ...grantEntry, giverId: 'innkeeper' }, unlockEntry] },
    { ...u, ledger: [{ ...grantEntry, act: 2 }, unlockEntry] },
    { ...u, ledger: [grantEntry, { ...unlockEntry, act: 1 }] },
    { ...u, ledger: [grantEntry, { ...unlockEntry, extra: 1 }] },
    { ...u, ledger: [{ seq: 1, kind: 'admin_grant', act: 1 }, unlockEntry] },
    { ...u, ledger: 'not-an-array' },
    (() => { const copy = { ...u }; delete copy.ledger; return copy; })(),
  ];
  for (const bad of tampered) {
    assert.equal(validateState(bad).ok, false, JSON.stringify(bad.ledger));
    assert.equal(buyFeed(bad, 1).error.code, 'INVALID_STATE');
    assert.equal(grant(bad, { instanceId: 'warhorse_2', name: '둘째' }).error.code, 'INVALID_STATE');
    assert.equal(unlockStable(bad, { act: 2 }).error.code, 'INVALID_STATE');
  }
});
