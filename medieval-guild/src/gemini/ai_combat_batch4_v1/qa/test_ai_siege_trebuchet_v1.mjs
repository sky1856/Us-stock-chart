import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PROCESSED_SHOT_IDS,
  VERSION,
  WALL_DAMAGE_PER_HIT,
  createTrebuchetState,
  stepTrebuchet,
} from '../modules/ai_siege_trebuchet_v1.js';

function fire(state, shotReceiptId, targetX = 12, targetZ = -8) {
  return stepTrebuchet(state, { dt: 0.1, fire: true, targetX, targetZ, shotReceiptId });
}

// Advance until the trebuchet is Ready again (impact + full cooldown).
function advanceToReady(state) {
  let s = state;
  let events = [];
  for (let i = 0; i < 40 && s.fsm !== 'Ready'; i += 1) {
    const step = stepTrebuchet(s, { dt: 0.5 });
    assert.equal(step.ok, true);
    s = step.state;
    events = events.concat(step.events);
  }
  assert.equal(s.fsm, 'Ready');
  return { state: s, events };
}

test('Fires parabolic shot, emits impact warning, damages wall, and reloads', () => {
  const created = createTrebuchetState(600);
  assert.equal(VERSION, '1.1.0');
  assert.equal(created.version, '1.1.0');
  assert.equal(created.state.wallBreached, false);
  assert.deepEqual(created.state.processedShotIds, []);
  let s = created.state;

  const fired = fire(s, 'shot-1');
  assert.equal(fired.ok, true);
  assert.equal(fired.state.fsm, 'InFlight');
  assert.ok(fired.events.includes('TREBUCHET_FIRED'));
  assert.equal(fired.shotReceiptId, 'shot-1');
  assert.equal(fired.state.shotsFired, 1);
  assert.deepEqual(fired.state.processedShotIds, ['shot-1']);
  s = fired.state;

  let events = [];
  for (let i = 0; i < 15; i += 1) {
    const step = stepTrebuchet(s, { dt: 0.25 });
    assert.equal(step.ok, true);
    s = step.state;
    events = events.concat(step.events);
  }
  assert.ok(events.includes('IMPACT_WARNING_ON'));
  assert.ok(events.includes('TREBUCHET_IMPACT'));
  assert.equal(s.wallHp, 600 - WALL_DAMAGE_PER_HIT);
  assert.equal(s.wallBreached, false);
  assert.equal(s.fsm, 'Reloading');
});

test('fire requires a shotReceiptId; a rejected attempt consumes nothing', () => {
  const s = createTrebuchetState(600).state;
  for (const input of [
    { dt: 0.1, fire: true, targetX: 1, targetZ: 2 },
    { dt: 0.1, fire: true, targetX: 1, targetZ: 2, shotReceiptId: undefined },
    { dt: 0.1, fire: true, targetX: 1, targetZ: 2, shotReceiptId: '' },
    { dt: 0.1, fire: true, targetX: 1, targetZ: 2, shotReceiptId: 'has space' },
    { dt: 0.1, fire: true, targetX: 1, targetZ: 2, shotReceiptId: 7 },
    { dt: 0.1, fire: true, targetX: 1, targetZ: 2, shotReceiptId: 'x'.repeat(129) },
  ]) {
    const rejected = stepTrebuchet(s, input);
    assert.equal(rejected.ok, false);
    assert.ok(!rejected.events?.includes('TREBUCHET_FIRED'));
  }
  assert.equal(stepTrebuchet(s, { dt: 0.1, fire: true, targetX: 1, targetZ: 2 }).reason,
    'SHOT_RECEIPT_REQUIRED');
  // Same untouched state still fires exactly once with a valid receipt.
  const fired = fire(s, 'shot-first');
  assert.equal(fired.ok, true);
  assert.equal(fired.state.shotsFired, 1);
  assert.deepEqual(fired.state.processedShotIds, ['shot-first']);
});

test('duplicate shotReceiptId is rejected in flight, reloading and ready', () => {
  let s = fire(createTrebuchetState(5000).state, 'shot-dup').state;
  // Replay while the original shot is still in flight.
  const inFlightReplay = fire(s, 'shot-dup');
  assert.equal(inFlightReplay.ok, false);
  assert.equal(inFlightReplay.reason, 'DUPLICATE_SHOT_RECEIPT_ID');

  // A fresh receipt requested too early is not queued and not consumed.
  const tooEarly = fire(s, 'shot-next');
  assert.equal(tooEarly.ok, true);
  assert.ok(!tooEarly.events.includes('TREBUCHET_FIRED'));
  assert.equal(tooEarly.state.shotsFired, 1);
  assert.deepEqual(tooEarly.state.processedShotIds, ['shot-dup']);

  s = advanceToReady(s).state;
  const readyReplay = fire(s, 'shot-dup');
  assert.equal(readyReplay.ok, false);
  assert.equal(readyReplay.reason, 'DUPLICATE_SHOT_RECEIPT_ID');

  // The unconsumed receipt still works once Ready, exactly once.
  const second = fire(s, 'shot-next');
  assert.equal(second.ok, true);
  assert.equal(second.state.shotsFired, 2);
  assert.deepEqual(second.state.processedShotIds, ['shot-dup', 'shot-next']);
});

test('WALL_BREACHED fires exactly once; breach is terminal and blocks fire', () => {
  let s = fire(createTrebuchetState(WALL_DAMAGE_PER_HIT).state, 'shot-breach').state;
  let events = [];
  for (let i = 0; i < 12; i += 1) {
    const step = stepTrebuchet(s, { dt: 0.25 });
    assert.equal(step.ok, true);
    s = step.state;
    events = events.concat(step.events);
  }
  assert.equal(events.filter((e) => e === 'WALL_BREACHED').length, 1);
  assert.equal(s.wallHp, 0);
  assert.equal(s.wallBreached, true);
  assert.equal(s.fsm, 'Breached');

  // Further ticks never re-emit the breach (or anything else).
  for (let i = 0; i < 5; i += 1) {
    const step = stepTrebuchet(s, { dt: 1 });
    assert.equal(step.ok, true);
    assert.deepEqual(step.events, []);
    assert.equal(step.state.wallBreached, true);
    assert.equal(step.state.fsm, 'Breached');
    s = step.state;
  }
  // Fire after breach is refused, with a fresh or a replayed receipt alike.
  const fresh = fire(s, 'shot-after-breach');
  assert.equal(fresh.ok, false);
  assert.equal(fresh.reason, 'WALL_ALREADY_BREACHED');
  const replay = fire(s, 'shot-breach');
  assert.equal(replay.ok, false);
  assert.equal(replay.reason, 'WALL_ALREADY_BREACHED');
  assert.equal(s.shotsFired, 1);
});

test('processedShotIds is bounded and full means fail closed, not eviction', () => {
  const ids = Array.from({ length: MAX_PROCESSED_SHOT_IDS }, (_, i) => `shot-${i}`);
  const full = {
    fsm: 'Ready',
    cooldownRemaining: 0,
    flightTimer: 0,
    targetX: 0,
    targetZ: 0,
    wallHp: 5000,
    wallMaxHp: 5000,
    shotsFired: MAX_PROCESSED_SHOT_IDS,
    wallBreached: false,
    processedShotIds: ids,
  };
  const rejected = fire(full, 'shot-one-too-many');
  assert.equal(rejected.ok, false);
  assert.equal(rejected.reason, 'PROCESSED_SHOT_IDS_FULL');
  // Oldest id was not evicted: replaying it is still a duplicate.
  assert.equal(fire(full, 'shot-0').reason, 'DUPLICATE_SHOT_RECEIPT_ID');
  // Non-fire ticks on a full state remain valid.
  assert.equal(stepTrebuchet(full, { dt: 0.1 }).ok, true);
});

test('state descriptor snapshot rejects tampered enum/range/shots/breach', () => {
  const good = createTrebuchetState(600).state;
  const tampered = [
    { ...good, fsm: 'Exploded' },
    { ...good, fsm: 'ready' },
    { ...good, cooldownRemaining: -1 },
    { ...good, cooldownRemaining: 99 },
    { ...good, cooldownRemaining: Number.NaN },
    { ...good, flightTimer: 2.7 },
    { ...good, flightTimer: 0.5 }, // non-zero outside InFlight
    { ...good, targetX: Number.POSITIVE_INFINITY },
    { ...good, targetZ: 100001 },
    { ...good, wallHp: -1 },
    { ...good, wallHp: 601 },
    { ...good, wallMaxHp: 0 },
    { ...good, shotsFired: -1 },
    { ...good, shotsFired: 0.5 },
    { ...good, shotsFired: 1 }, // no matching processed id
    { ...good, processedShotIds: ['shot-x'] }, // shotsFired still 0
    { ...good, shotsFired: 2, processedShotIds: ['shot-x', 'shot-x'] },
    { ...good, shotsFired: 1, processedShotIds: ['bad id'] },
    { ...good, shotsFired: 1, processedShotIds: 'shot-x' },
    {
      ...good,
      shotsFired: MAX_PROCESSED_SHOT_IDS + 1,
      processedShotIds: Array.from(
        { length: MAX_PROCESSED_SHOT_IDS + 1 }, (_, i) => `shot-${i}`,
      ),
    },
    { ...good, wallHp: 0 }, // hp 0 without breach flag/fsm
    { ...good, wallBreached: true }, // flag with hp remaining
    { ...good, wallHp: 0, wallBreached: true }, // flag+hp but fsm Ready
    { ...good, fsm: 'Breached' }, // terminal fsm without flag/hp 0
    { ...good, wallBreached: 'yes' },
    { ...good, extraField: true },
  ];
  const missing = { ...good };
  delete missing.processedShotIds;
  tampered.push(missing);
  const holey = { ...good, shotsFired: 1, processedShotIds: new Array(1) };
  tampered.push(holey);

  for (const state of tampered) {
    const step = stepTrebuchet(state, { dt: 0.1 });
    assert.equal(step.ok, false, JSON.stringify(state));
    assert.equal(step.reason, 'INVALID_STATE');
  }
  assert.equal(stepTrebuchet(null, { dt: 0.1 }).ok, false);
  assert.equal(stepTrebuchet([], { dt: 0.1 }).ok, false);
  // The untouched state is still accepted.
  assert.equal(stepTrebuchet(good, { dt: 0.1 }).ok, true);
});

test('Fails closed on getter and throwing Proxy state/input/shot id', () => {
  const s = createTrebuchetState(500).state;

  const badInput = {};
  Object.defineProperty(badInput, 'dt', { get() { throw new Error('boom'); } });
  assert.equal(stepTrebuchet(s, badInput).ok, false);

  const getterShot = { dt: 0.1, fire: true, targetX: 1, targetZ: 2 };
  Object.defineProperty(getterShot, 'shotReceiptId', {
    enumerable: true,
    get() { return 'shot-getter'; },
  });
  assert.equal(stepTrebuchet(s, getterShot).ok, false);

  const proxyInput = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepTrebuchet(s, proxyInput).ok, false);

  const getterState = { ...s };
  Object.defineProperty(getterState, 'wallHp', {
    enumerable: true,
    get() { return 0; },
  });
  const getterStep = stepTrebuchet(getterState, { dt: 0.1 });
  assert.equal(getterStep.ok, false);
  assert.equal(getterStep.reason, 'INVALID_STATE');

  const proxyState = new Proxy({ ...s }, {
    getOwnPropertyDescriptor() { throw new Error('trap'); },
  });
  assert.equal(stepTrebuchet(proxyState, { dt: 0.1 }).ok, false);

  const ownKeysProxyState = new Proxy({ ...s }, {
    ownKeys() { throw new Error('trap'); },
  });
  assert.equal(stepTrebuchet(ownKeysProxyState, { dt: 0.1 }).ok, false);

  // Getter element inside processedShotIds.
  const ids = [];
  Object.defineProperty(ids, '0', { enumerable: true, get() { return 'shot-x'; } });
  ids.length = 1;
  const getterIds = { ...s, shotsFired: 1, processedShotIds: ids };
  assert.equal(stepTrebuchet(getterIds, { dt: 0.1 }).ok, false);
});

test('invalid dt/fire/target are rejected without consuming the receipt', () => {
  const s = createTrebuchetState(600).state;
  assert.equal(stepTrebuchet(s, { dt: -1 }).reason, 'INVALID_DT');
  assert.equal(stepTrebuchet(s, { dt: 6 }).reason, 'INVALID_DT');
  assert.equal(stepTrebuchet(s, {}).reason, 'INVALID_DT');
  assert.equal(stepTrebuchet(s, { dt: 0.1, fire: 'yes' }).reason, 'INVALID_FIRE');
  const badTarget = fire(s, 'shot-target', Number.NaN, 0);
  assert.equal(badTarget.ok, false);
  assert.equal(badTarget.reason, 'INVALID_TARGET_COORDS');
  const fired = fire(s, 'shot-target');
  assert.equal(fired.ok, true);
  assert.equal(fired.state.shotsFired, 1);
});
