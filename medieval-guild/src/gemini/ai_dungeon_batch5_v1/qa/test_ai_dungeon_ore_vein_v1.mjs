import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOSS_ID,
  DUNGEON_ID,
  MAX_BLUE_ORE_NODES,
  UNIQUE_DROP_ID,
  UNIQUE_DROP_RATE,
  VERSION,
  canonicalDayOf,
  createOreVeinState,
  stepOreVein,
  uniqueDropRoll,
} from '../modules/ai_dungeon_ore_vein_v1.js';

function hostReceipt(dayKey, receiptId = `host-${dayKey}`) {
  return { receiptId, dungeonId: DUNGEON_ID, bossId: BOSS_ID, dayKey };
}

function defeat(state, receiptId) {
  return stepOreVein(state, {
    action: 'defeat_boss',
    hostReceipt: hostReceipt(state.dayKey, receiptId),
  });
}

test('Canonical IDs, version, and 35% rate', () => {
  assert.equal(VERSION, '1.1.0');
  assert.equal(DUNGEON_ID, 'ore_vein');
  assert.equal(BOSS_ID, 'boss_rustpick');
  assert.equal(UNIQUE_DROP_ID, 'wind_boots');
  assert.equal(UNIQUE_DROP_RATE, 0.35);
  const created = createOreVeinState('day_1', 2);
  assert.equal(created.state.dungeonId, 'ore_vein');
  assert.equal(created.state.bossId, 'boss_rustpick');
  assert.equal(created.state.canonicalDay, 1);
  assert.equal(created.state.highestCanonicalDay, 1);
  assert.deepEqual(created.state.rewardReceipts, []);
  assert.equal(created.state.uniqueDropGranted, false);
  // Non-canonical day keys (aliases / other formats) fail closed.
  for (const bad of ['day_0', 'day_01', 'Day_1', '2026-12-26', '', 1, null]) {
    assert.equal(canonicalDayOf(bad), null, String(bad));
    assert.equal(createOreVeinState(bad, 2).reason, 'INVALID_DAY_KEY', String(bad));
  }
});

test('seed 2: day_1 defeat -> day_2 -> day_1 rollback cannot re-grant', () => {
  const s0 = createOreVeinState('day_1', 2).state;
  const beat = defeat(s0, 'host-day1');
  assert.equal(beat.ok, true);
  assert.deepEqual(beat.state.drops, ['wind_boots']);
  assert.equal(beat.receipt.dayKey, 'day_1');
  assert.equal(beat.receipt.grantedDropId, 'wind_boots');
  assert.equal(beat.state.rewardReceipts.length, 1);
  assert.equal(beat.state.uniqueDropGranted, true);
  assert.equal(defeat(beat.state, 'host-again').reason, 'DAILY_LIMIT_REACHED');

  const reset = stepOreVein(beat.state, { action: 'daily_reset', dayKey: 'day_2' });
  assert.equal(reset.ok, true);
  assert.equal(reset.state.dailyCompleted, false);
  assert.deepEqual(reset.state.drops, []);
  // Reward receipt persists across the reset.
  assert.equal(reset.state.rewardReceipts.length, 1);
  assert.equal(reset.state.rewardReceipts[0].receiptId, 'host-day1');
  assert.equal(reset.state.uniqueDropGranted, true);

  // Rolling the day backwards (or to an alias of a past day) is blocked,
  // so the day_1 reward can never be farmed again.
  assert.equal(
    stepOreVein(reset.state, { action: 'daily_reset', dayKey: 'day_1' }).reason,
    'DAY_REGRESSION_BLOCKED',
  );
  assert.equal(
    stepOreVein(reset.state, { action: 'daily_reset', dayKey: 'day_01' }).reason,
    'INVALID_DAY_KEY',
  );
  assert.equal(
    stepOreVein(reset.state, { action: 'daily_reset', dayKey: 'day_2' }).reason,
    'ALREADY_RESET_TODAY',
  );
});

test('Unique drop is granted at most once across days', () => {
  // seed 2 rolls the unique on both day_1 and day_2.
  assert.ok(uniqueDropRoll(2, 'day_1') < UNIQUE_DROP_RATE);
  assert.ok(uniqueDropRoll(2, 'day_2') < UNIQUE_DROP_RATE);
  let s = createOreVeinState('day_1', 2).state;
  s = defeat(s, 'host-day1').state;
  s = stepOreVein(s, { action: 'daily_reset', dayKey: 'day_2' }).state;
  const beat2 = defeat(s, 'host-day2');
  assert.equal(beat2.ok, true);
  assert.deepEqual(beat2.state.drops, []);
  assert.ok(beat2.events.includes('UNIQUE_DROP_ALREADY_GRANTED:wind_boots'));
  assert.equal(beat2.receipt.grantedDropId, null);
  assert.equal(beat2.state.rewardReceipts.length, 2);
  const grants = beat2.state.rewardReceipts.filter((r) => r.grantedDropId === 'wind_boots');
  assert.equal(grants.length, 1);
});

test('Defeat requires a host receipt matching the current dayKey', () => {
  const s = createOreVeinState('day_1', 2).state;
  assert.equal(stepOreVein(s, { action: 'defeat_boss' }).reason, 'HOST_RECEIPT_REQUIRED');
  assert.equal(
    stepOreVein(s, { action: 'defeat_boss', hostReceipt: hostReceipt('day_2') }).reason,
    'HOST_RECEIPT_DAY_MISMATCH',
  );
  assert.equal(
    stepOreVein(s, {
      action: 'defeat_boss',
      hostReceipt: { ...hostReceipt('day_1'), dungeonId: 'hidden_ore_vein' },
    }).reason,
    'HOST_RECEIPT_DUNGEON_MISMATCH',
  );
  assert.equal(
    stepOreVein(s, {
      action: 'defeat_boss',
      hostReceipt: { ...hostReceipt('day_1'), bossId: 'rusty_pickaxe_giant' },
    }).reason,
    'HOST_RECEIPT_BOSS_MISMATCH',
  );
  // A host receipt id already recorded in the persistent receipts cannot
  // be replayed on a later day.
  let s2 = defeat(s, 'host-day1').state;
  s2 = stepOreVein(s2, { action: 'daily_reset', dayKey: 'day_2' }).state;
  assert.equal(defeat(s2, 'host-day1').reason, 'HOST_RECEIPT_REPLAYED');
  // Caller-owned host receipt is neither mutated nor frozen.
  const receipt = hostReceipt('day_2', 'host-day2');
  assert.equal(stepOreVein(s2, { action: 'defeat_boss', hostReceipt: receipt }).ok, true);
  assert.equal(Object.isFrozen(receipt), false);
});

test('Drop roll is content-based (not dayKey length) and stays at 35%', () => {
  // Same length, different content: independent rolls, deterministic.
  assert.notEqual(uniqueDropRoll(2, 'day_1'), uniqueDropRoll(2, 'day_2'));
  assert.equal(uniqueDropRoll(2, 'day_1'), uniqueDropRoll(2, 'day_1'));
  assert.equal(uniqueDropRoll(2, 'day_01'), null);
  let drops = 0;
  for (let seed = 0; seed < 10000; seed += 1) {
    if (uniqueDropRoll(seed, 'day_1') < UNIQUE_DROP_RATE) drops += 1;
  }
  assert.ok(drops > 3300 && drops < 3700, `drops=${drops}`);
});

test('Mines blue ore nodes up to the cap and resets on a later day', () => {
  let s = createOreVeinState('day_1', 7201).state;
  for (let i = 0; i < MAX_BLUE_ORE_NODES; i += 1) {
    s = stepOreVein(s, { action: 'mine_blue_ore' }).state;
  }
  assert.equal(stepOreVein(s, { action: 'mine_blue_ore' }).reason, 'ORE_NODES_DEPLETED');
  const reset = stepOreVein(s, { action: 'daily_reset', dayKey: 'day_3' });
  assert.equal(reset.ok, true);
  assert.equal(reset.state.blueOreMined, 0);
  assert.equal(reset.state.canonicalDay, 3);
  assert.equal(reset.state.highestCanonicalDay, 3);
});

test('State is taken as one consistent descriptor snapshot (Proxy-safe)', () => {
  const s = createOreVeinState('day_1', 2).state;

  // A get trap is never invoked: fields come from own descriptors only.
  let gets = 0;
  const getProxy = new Proxy(s, {
    get() { gets += 1; throw new Error('get trap'); },
  });
  const mined = stepOreVein(getProxy, { action: 'mine_blue_ore' });
  assert.equal(mined.ok, true);
  assert.equal(mined.state.blueOreMined, 1);
  assert.equal(gets, 0);

  // Inconsistent snapshot (dayKey day_2 but canonicalDay 1) fails closed.
  const inconsistent = new Proxy(s, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'dayKey') {
        return { value: 'day_2', writable: true, enumerable: true, configurable: true };
      }
      return Object.getOwnPropertyDescriptor(target, key);
    },
  });
  assert.equal(stepOreVein(inconsistent, { action: 'mine_blue_ore' }).reason, 'INVALID_STATE');

  // Throwing / revoked Proxy state and accessor fields fail closed,
  // without invoking the getter.
  const throwing = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepOreVein(throwing, { action: 'mine_blue_ore' }).reason, 'INVALID_STATE');
  const { proxy: revoked, revoke } = Proxy.revocable(s, {});
  revoke();
  assert.equal(stepOreVein(revoked, { action: 'mine_blue_ore' }).reason, 'INVALID_STATE');
  let getterCalls = 0;
  const withGetter = { ...s };
  Object.defineProperty(withGetter, 'seed', {
    enumerable: true,
    get() { getterCalls += 1; return 2; },
  });
  assert.equal(stepOreVein(withGetter, { action: 'mine_blue_ore' }).reason, 'INVALID_STATE');
  assert.equal(getterCalls, 0);
});

test('Tampered state / receipts fail closed', () => {
  const beat = defeat(createOreVeinState('day_1', 2).state, 'host-day1').state;
  const day2 = stepOreVein(beat, { action: 'daily_reset', dayKey: 'day_2' }).state;
  const cases = [
    // Legacy non-canonical IDs.
    { ...beat, dungeonId: 'hidden_ore_vein' },
    { ...beat, bossId: 'rusty_pickaxe_giant' },
    { ...beat, drops: ['wind_ripper_boots'] },
    // Watermark disagrees with the current day.
    { ...day2, highestCanonicalDay: 1 },
    // Receipt roll edited.
    {
      ...beat,
      rewardReceipts: [{ ...beat.rewardReceipts[0], roll: 0.99, grantedDropId: null }],
      drops: [],
      uniqueDropGranted: false,
    },
    // Duplicate unique in drops.
    { ...beat, drops: ['wind_boots', 'wind_boots'] },
    // Defeated today but no receipt for today.
    { ...beat, rewardReceipts: [] },
  ];
  for (const bad of cases) {
    assert.equal(stepOreVein(bad, { action: 'mine_blue_ore' }).reason, 'INVALID_STATE');
  }
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createOreVeinState().state;
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(stepOreVein(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepOreVein(s, proxy).ok, false);
  const badReceipt = { action: 'defeat_boss' };
  Object.defineProperty(badReceipt, 'hostReceipt', { get() { throw new Error('boom'); } });
  assert.equal(stepOreVein(s, badReceipt).ok, false);
});
