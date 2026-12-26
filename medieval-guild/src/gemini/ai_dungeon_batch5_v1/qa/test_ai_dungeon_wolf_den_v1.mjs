import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOSS_ID, VERSION, createWolfDenState, stepWolfDen } from '../modules/ai_dungeon_wolf_den_v1.js';

function toBossHall(bossMaxHp = 1000) {
  let s = createWolfDenState(bossMaxHp).state;
  s = stepWolfDen(s, { action: 'enter_fork' }).state;
  s = stepWolfDen(s, { action: 'clear_fork' }).state;
  s = stepWolfDen(s, { action: 'enter_boss' }).state;
  return s;
}

function toCleared() {
  const s = toBossHall(1000);
  return stepWolfDen(s, {
    action: 'boss_damage',
    damage: 1200,
    combatReceiptId: 'combat-kill',
    clearReceiptId: 'clear-1',
  }).state;
}

test('canonical boss id and version', () => {
  assert.equal(BOSS_ID, 'boss_ashfang');
  assert.equal(VERSION, '1.1.0');
  const created = createWolfDenState();
  assert.equal(created.version, '1.1.0');
  assert.equal(created.state.bossId, 'boss_ashfang');
  assert.deepEqual(created.state.combatReceiptIds, []);
  assert.equal(created.state.clearReceiptId, null);
  assert.equal(created.state.chestReceiptId, null);
});

test('Progresses through 3 non-linear zones, defeats boss_ashfang, claims chest once, opens portal', () => {
  let s = createWolfDenState(1000).state;
  s = stepWolfDen(s, { action: 'enter_fork' }).state;
  assert.equal(s.zone, 'curved_stream_fork');
  assert.equal(stepWolfDen(s, { action: 'enter_boss' }).ok, false);
  s = stepWolfDen(s, { action: 'clear_fork' }).state;
  s = stepWolfDen(s, { action: 'enter_boss' }).state;
  assert.equal(s.zone, 'boss_hall');
  const tel = stepWolfDen(s, { action: 'boss_telegraph' });
  assert.ok(tel.events.includes('ASH_FANG_RED_TELEGRAPH'));
  const kill = stepWolfDen(tel.state, {
    action: 'boss_damage',
    damage: 1200,
    combatReceiptId: 'combat-kill',
    clearReceiptId: 'clear-1',
  });
  assert.equal(kill.ok, true);
  assert.equal(kill.state.cleared, true);
  assert.equal(kill.state.bossHp, 0);
  assert.equal(kill.state.returnPortalOpen, true);
  assert.deepEqual(kill.state.combatReceiptIds, ['combat-kill']);
  assert.equal(kill.state.clearReceiptId, 'clear-1');
  const chest = stepWolfDen(kill.state, { action: 'claim_chest', chestReceiptId: 'chest-1' });
  assert.equal(chest.state.chestClaimed, true);
  assert.equal(chest.state.chestReceiptId, 'chest-1');
  assert.equal(
    stepWolfDen(chest.state, { action: 'claim_chest', chestReceiptId: 'chest-2' }).reason,
    'CHEST_ALREADY_CLAIMED',
  );
});

test('duplicate clear_fork is blocked with no second FORK_CLEARED event', () => {
  let s = createWolfDenState().state;
  s = stepWolfDen(s, { action: 'enter_fork' }).state;
  const first = stepWolfDen(s, { action: 'clear_fork' });
  assert.deepEqual(first.events, ['FORK_CLEARED']);
  const second = stepWolfDen(first.state, { action: 'clear_fork' });
  assert.equal(second.ok, false);
  assert.equal(second.reason, 'FORK_ALREADY_CLEARED');
  assert.equal(second.events, undefined);
});

test('forged cleared=true with boss HP 1200 cannot claim the chest', () => {
  const boss = toBossHall(1200);
  const forged = {
    ...boss,
    cleared: true,
    returnPortalOpen: true,
    clearReceiptId: 'clear-forged',
  };
  assert.equal(forged.bossHp, 1200);
  const res = stepWolfDen(forged, { action: 'claim_chest', chestReceiptId: 'chest-1' });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'INVALID_STATE');
});

test('inconsistent states fail closed before any transition', () => {
  const boss = toBossHall(1200);
  const cleared = toCleared();
  const cases = [
    { ...boss, bossHp: 0 }, // HP 0 but not cleared
    { ...boss, returnPortalOpen: true }, // portal without clear
    { ...boss, chestClaimed: true, chestReceiptId: 'chest-x' }, // chest without clear
    { ...boss, forkCleared: false }, // boss hall without fork clear
    { ...boss, zone: 'curved_stream_fork' }, // zone/zoneIndex mismatch
    { ...boss, bossId: 'ash_fang' }, // non-canonical boss id
    { ...boss, bossHp: 600 }, // HP loss with no combat receipt
    { ...boss, combatReceiptIds: ['dup', 'dup'] }, // duplicate combat receipts
    { ...cleared, clearReceiptId: null }, // cleared with no clear receipt
    { ...cleared, clearReceiptId: 'combat-kill' }, // clear reuses combat receipt
    { ...cleared, chestClaimed: true, chestReceiptId: null }, // claimed, no chest receipt
    { ...cleared, chestClaimed: true, chestReceiptId: 'clear-1' }, // chest reuses clear receipt
    { ...createWolfDenState().state, forkCleared: true }, // fork cleared at entrance
  ];
  for (const bad of cases) {
    const res = stepWolfDen(bad, { action: 'claim_chest', chestReceiptId: 'chest-new' });
    assert.equal(res.ok, false, JSON.stringify(bad));
    assert.equal(res.reason, 'INVALID_STATE', JSON.stringify(bad));
  }
});

test('host combat receipt is required and single-use', () => {
  const boss = toBossHall(1000);
  assert.equal(
    stepWolfDen(boss, { action: 'boss_damage', damage: 100 }).reason,
    'COMBAT_RECEIPT_REQUIRED',
  );
  assert.equal(
    stepWolfDen(boss, { action: 'boss_damage', damage: 100, combatReceiptId: '' }).reason,
    'INVALID_RECEIPT',
  );
  const hit = stepWolfDen(boss, { action: 'boss_damage', damage: 100, combatReceiptId: 'combat-1' });
  assert.equal(hit.ok, true);
  assert.equal(hit.state.bossHp, 900);
  const replay = stepWolfDen(hit.state, {
    action: 'boss_damage',
    damage: 100,
    combatReceiptId: 'combat-1',
  });
  assert.equal(replay.ok, false);
  assert.equal(replay.reason, 'DUPLICATE_RECEIPT');
});

test('killing blow requires a distinct single-use clear receipt, atomically', () => {
  const boss = toBossHall(1000);
  const noClear = stepWolfDen(boss, {
    action: 'boss_damage',
    damage: 1200,
    combatReceiptId: 'combat-kill',
  });
  assert.equal(noClear.ok, false);
  assert.equal(noClear.reason, 'CLEAR_RECEIPT_REQUIRED');
  // Atomic: the combat receipt was not consumed by the failed step.
  const retry = stepWolfDen(boss, {
    action: 'boss_damage',
    damage: 1200,
    combatReceiptId: 'combat-kill',
    clearReceiptId: 'combat-kill',
  });
  assert.equal(retry.reason, 'DUPLICATE_RECEIPT');
  const kill = stepWolfDen(boss, {
    action: 'boss_damage',
    damage: 1200,
    combatReceiptId: 'combat-kill',
    clearReceiptId: 'clear-1',
  });
  assert.equal(kill.ok, true);
  // Replaying the killing blow after clear is blocked.
  assert.equal(
    stepWolfDen(kill.state, {
      action: 'boss_damage',
      damage: 1,
      combatReceiptId: 'combat-kill',
      clearReceiptId: 'clear-1',
    }).ok,
    false,
  );
});

test('host chest receipt is required and cannot reuse combat/clear receipts', () => {
  const cleared = toCleared();
  assert.equal(stepWolfDen(cleared, { action: 'claim_chest' }).reason, 'CHEST_RECEIPT_REQUIRED');
  assert.equal(
    stepWolfDen(cleared, { action: 'claim_chest', chestReceiptId: 'combat-kill' }).reason,
    'DUPLICATE_RECEIPT',
  );
  assert.equal(
    stepWolfDen(cleared, { action: 'claim_chest', chestReceiptId: 'clear-1' }).reason,
    'DUPLICATE_RECEIPT',
  );
  const chest = stepWolfDen(cleared, { action: 'claim_chest', chestReceiptId: 'chest-1' });
  assert.equal(chest.ok, true);
  assert.equal(
    stepWolfDen(chest.state, { action: 'claim_chest', chestReceiptId: 'chest-1' }).ok,
    false,
  );
});

test('state snapshot never invokes getters and fails closed on accessor/throwing Proxy state', () => {
  const s = createWolfDenState().state;

  // Throwing getter on state: rejected, getter never runs the transition.
  const getterState = { ...s };
  Object.defineProperty(getterState, 'bossHp', {
    enumerable: true,
    get() { throw new Error('boom'); },
  });
  const g = stepWolfDen(getterState, { action: 'enter_fork' });
  assert.equal(g.ok, false);
  assert.equal(g.reason, 'STATE_ACCESSOR_OR_PROXY_FORBIDDEN');

  // Proxy whose descriptor trap throws.
  const trapProxy = new Proxy({ ...s }, {
    getOwnPropertyDescriptor() { throw new Error('trap'); },
  });
  assert.equal(stepWolfDen(trapProxy, { action: 'enter_fork' }).ok, false);

  // Proxy whose ownKeys trap throws.
  const keysProxy = new Proxy({ ...s }, {
    ownKeys() { throw new Error('trap'); },
  });
  assert.equal(stepWolfDen(keysProxy, { action: 'enter_fork' }).ok, false);

  // Proxy with a throwing [[Get]] but honest descriptors: the descriptor
  // snapshot succeeds without ever invoking the get trap.
  const getProxy = new Proxy({ ...s }, {
    get() { throw new Error('get must not be called'); },
  });
  const ok = stepWolfDen(getProxy, { action: 'enter_fork' });
  assert.equal(ok.ok, true);
  assert.equal(ok.state.zone, 'curved_stream_fork');

  // Receipt list behind a getter / throwing proxy also fails closed.
  const boss = toBossHall(1000);
  const badReceipts = { ...boss, combatReceiptIds: new Proxy([], {
    getOwnPropertyDescriptor() { throw new Error('trap'); },
  }) };
  assert.equal(stepWolfDen(badReceipts, { action: 'boss_telegraph' }).ok, false);
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createWolfDenState().state;
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(stepWolfDen(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepWolfDen(s, proxy).ok, false);
  // Getter receipt id on input is rejected without invoking it.
  const boss = toBossHall(1000);
  const badReceipt = { action: 'boss_damage', damage: 10 };
  Object.defineProperty(badReceipt, 'combatReceiptId', {
    get() { throw new Error('boom'); },
  });
  assert.equal(stepWolfDen(boss, badReceipt).ok, false);
});
