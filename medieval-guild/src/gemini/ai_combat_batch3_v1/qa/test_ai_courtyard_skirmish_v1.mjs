import assert from 'node:assert/strict';
import {
  TOTAL_WAVES,
  ENCIRCLE_SLOTS,
  createCourtyardSkirmishState,
  stepCourtyardSkirmish,
} from '../modules/ai_courtyard_skirmish_v1.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

const SESSION = 'session-host-1';
const ROSTER = [
  ['w1a', 'w1b', 'w1c', 'w1d', 'w1e', 'w1f'],
  ['w2a', 'w2b', 'w2c', 'w2d', 'w2e', 'w2f', 'w2g', 'w2h'],
  ['w3a', 'w3b', 'w3c', 'w3d', 'w3e', 'w3f', 'w3g', 'w3h', 'w3i', 'w3j'],
];
const hostOpts = () => ({ sessionId: SESSION, waves: ROSTER.map((enemyUids) => ({ enemyUids })) });
let receiptSeq = 0;
const receipt = (wave, enemyUid, extra = {}) => ({
  receiptId: `rc-${++receiptSeq}`,
  sessionId: SESSION,
  wave,
  enemyUid,
  hostConfirmed: true,
  ...extra,
});
const receiptsFor = (wave) => ROSTER[wave - 1].map((uid) => receipt(wave, uid));

test('Verified host roster: structured receipts progress 6/8/10 to cleared', () => {
  const created = createCourtyardSkirmishState(5201, hostOpts());
  assert.equal(created.ok, true);
  assert.equal(created.verified, true);
  assert.equal(created.applied, true);
  assert.equal(created.state.hostAuthority, 'verified');
  assert.equal(created.state.sessionId, SESSION);
  assert.deepEqual(created.state.waveEnemyUids, ROSTER);
  let s = created.state;
  const r1 = stepCourtyardSkirmish(s, { enemiesDefeatedThisTick: 0, anchorX: 10, anchorZ: -4 });
  assert.equal(r1.ok, true);
  assert.equal(r1.state.encircleAssignments.length, ENCIRCLE_SLOTS);
  assert.deepEqual(r1.state.encircleAssignments.map((a) => a.enemyUid), ROSTER[0]);
  s = r1.state;
  const w2 = stepCourtyardSkirmish(s, { defeatReceiptIds: receiptsFor(1) });
  assert.ok(w2.events.includes('WAVE_START:2'));
  assert.equal(w2.state.encircleAssignments.length, 8);
  const w3 = stepCourtyardSkirmish(w2.state, { defeatReceiptIds: receiptsFor(2) });
  assert.ok(w3.events.includes('WAVE_START:3'));
  assert.equal(w3.state.waveIndex, TOTAL_WAVES - 1);
  assert.equal(w3.state.encircleAssignments.length, 10);
  const done = stepCourtyardSkirmish(w3.state, { defeatReceiptIds: receiptsFor(3) });
  assert.equal(done.state.status, 'cleared');
  assert.ok(done.events.includes('COURTYARD_CLEARED'));
  assert.equal(done.state.defeatedEnemyUids.length, 24);
  assert.equal(done.state.processedReceiptIds.length, 24);
});

test('Unverified (no host roster): wiring held, fake strings/structured receipts cannot clear', () => {
  const created = createCourtyardSkirmishState(7);
  assert.equal(created.ok, true);
  assert.equal(created.verified, false);
  assert.equal(created.applied, false);
  assert.equal(created.state.hostAuthority, 'unverified');
  assert.equal(created.state.wiringHeld, true);
  assert.equal(created.state.sessionId, null);
  const s = created.state;
  // Arbitrary fake strings 6 / 8 / 10, the original exploit shape.
  for (const count of [6, 8, 10]) {
    const fake = Array.from({ length: count }, (_, i) => `fake-${i}`);
    const r = stepCourtyardSkirmish(s, { defeatReceiptIds: fake });
    assert.equal(r.ok, false, `fake ${count} must be rejected`);
  }
  // Even well-formed structured receipts have no host to confirm against.
  const structured = ROSTER[0].map((uid) => receipt(1, uid));
  const r2 = stepCourtyardSkirmish(s, { defeatReceiptIds: structured });
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'HOST_AUTHORITY_UNVERIFIED');
  assert.equal(r2.verified, false);
  assert.equal(r2.applied, false);
  // Count-only still rejected; plain tick works but never progresses.
  assert.equal(stepCourtyardSkirmish(s, { enemiesDefeatedThisTick: 10 }).ok, false);
  const tick = stepCourtyardSkirmish(s, { anchorX: 0, anchorZ: 0 });
  assert.equal(tick.ok, true);
  assert.equal(tick.state.remainingEnemies, 6);
  assert.equal(tick.state.status, 'in_progress');
});

test('Create rejects half host binding and malformed rosters', () => {
  assert.equal(createCourtyardSkirmishState(1, { sessionId: SESSION }).ok, false);
  assert.equal(createCourtyardSkirmishState(1, { waves: hostOpts().waves }).ok, false);
  const short = hostOpts(); short.waves[1] = { enemyUids: ROSTER[1].slice(0, 7) };
  assert.equal(createCourtyardSkirmishState(1, short).ok, false);
  const dupAcross = hostOpts(); dupAcross.waves[2] = { enemyUids: ['w1a', ...ROSTER[2].slice(1)] };
  assert.equal(createCourtyardSkirmishState(1, dupAcross).ok, false);
  const dupWithin = hostOpts(); dupWithin.waves[0] = { enemyUids: ['x', 'x', 'c', 'd', 'e', 'f'] };
  assert.equal(createCourtyardSkirmishState(1, dupWithin).ok, false);
});

test('Receipt validation: session/wave/UID/duplicate/excess/hostConfirmed', () => {
  const s = createCourtyardSkirmishState(11, hostOpts()).state;
  const bad = (input, reason) => {
    const r = stepCourtyardSkirmish(s, input);
    assert.equal(r.ok, false, JSON.stringify(input));
    if (reason) assert.equal(r.reason, reason);
  };
  bad({ defeatReceiptIds: ['w1a'] }, 'STRING_RECEIPT_FORBIDDEN');
  bad({ defeatReceiptIds: [receipt(1, 'w1a', { sessionId: 'other-session' })] }, 'RECEIPT_SESSION_MISMATCH');
  bad({ defeatReceiptIds: [receipt(2, 'w2a')] }, 'RECEIPT_WAVE_MISMATCH'); // next wave
  bad({ defeatReceiptIds: [receipt(1, 'not-registered')] }, 'RECEIPT_ENEMY_NOT_IN_WAVE');
  bad({ defeatReceiptIds: [receipt(1, 'w2a')] }, 'RECEIPT_ENEMY_NOT_IN_WAVE'); // other wave UID
  bad({ defeatReceiptIds: [receipt(1, 'w1a', { hostConfirmed: false })] }, 'INVALID_DEFEAT_RECEIPT');
  const noHost = receipt(1, 'w1a'); delete noHost.hostConfirmed;
  bad({ defeatReceiptIds: [noHost] }, 'INVALID_DEFEAT_RECEIPT');
  const dupReceipt = receipt(1, 'w1a');
  bad({ defeatReceiptIds: [dupReceipt, { ...dupReceipt, enemyUid: 'w1b' }] }, 'DUPLICATE_DEFEAT_RECEIPT');
  bad({ defeatReceiptIds: [receipt(1, 'w1a'), receipt(1, 'w1a')] }, 'DUPLICATE_ENEMY_UID');
  // Excess: 7 fresh receipts against 6 remaining.
  bad({ defeatReceiptIds: [...receiptsFor(1), receipt(1, 'w1a')] }, 'DEFEAT_RECEIPTS_EXCEED_REMAINING');
  bad({ defeatReceiptIds: [receipt(1, 'w1a')], enemiesDefeatedThisTick: 2 }, 'DEFEATED_COUNT_RECEIPT_MISMATCH');

  // Previous-wave receipt + replayed receipt + already-defeated after advancing.
  const w2 = stepCourtyardSkirmish(s, { defeatReceiptIds: receiptsFor(1) });
  assert.equal(w2.ok, true);
  const prev = stepCourtyardSkirmish(w2.state, { defeatReceiptIds: [receipt(1, 'w1a')] });
  assert.equal(prev.ok, false);
  assert.equal(prev.reason, 'RECEIPT_WAVE_MISMATCH');
  const killOne = stepCourtyardSkirmish(w2.state, { defeatReceiptIds: [receipt(2, 'w2a')] });
  assert.equal(killOne.ok, true);
  const again = stepCourtyardSkirmish(killOne.state, { defeatReceiptIds: [receipt(2, 'w2a')] });
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'ENEMY_ALREADY_DEFEATED');
  const replayId = killOne.state.processedReceiptIds.at(-1);
  const replay = stepCourtyardSkirmish(killOne.state, {
    defeatReceiptIds: [receipt(2, 'w2b', { receiptId: replayId })],
  });
  assert.equal(replay.ok, false);
  assert.equal(replay.reason, 'DUPLICATE_DEFEAT_RECEIPT');
});

test('Fixed slots: survivors do not move when neighbours die (8 and 10 enemy waves)', () => {
  let s = createCourtyardSkirmishState(99, hostOpts()).state;
  s = stepCourtyardSkirmish(s, { defeatReceiptIds: receiptsFor(1), anchorX: 3, anchorZ: 5 }).state;
  assert.equal(s.encircleAssignments.length, 8);
  s.encircleAssignments.forEach((a, i) => {
    assert.equal(a.enemyUid, ROSTER[1][i]);
    assert.equal(a.slotIndex, i % ENCIRCLE_SLOTS);
    assert.equal(a.role, a.slotIndex % 2 === 0 ? 'PIN_FRONT' : 'FLANK_REAR');
  });
  const before = new Map(s.encircleAssignments.map((a) => [a.enemyUid, a]));
  // Kill roster index 0 and 1; everyone else keeps slot/coords/role.
  const after = stepCourtyardSkirmish(s, {
    defeatReceiptIds: [receipt(2, 'w2a'), receipt(2, 'w2b')], anchorX: 3, anchorZ: 5,
  });
  assert.equal(after.ok, true);
  assert.equal(after.state.encircleAssignments.length, 6);
  for (const a of after.state.encircleAssignments) {
    const b = before.get(a.enemyUid);
    assert.equal(a.slotIndex, b.slotIndex, a.enemyUid);
    assert.equal(a.targetX, b.targetX, a.enemyUid);
    assert.equal(a.targetZ, b.targetZ, a.enemyUid);
    assert.equal(a.role, b.role, a.enemyUid);
  }
  // Angle depends on slot only: roster 0 and 6 share slot 0 coords.
  assert.equal(before.get('w2a').targetX, before.get('w2g').targetX);
  assert.equal(before.get('w2a').targetZ, before.get('w2g').targetZ);
  // Wave 3 (10 enemies): same invariant.
  let s3 = stepCourtyardSkirmish(after.state, {
    defeatReceiptIds: ROSTER[1].slice(2).map((uid) => receipt(2, uid)), anchorX: 3, anchorZ: 5,
  }).state;
  assert.equal(s3.encircleAssignments.length, 10);
  const before3 = new Map(s3.encircleAssignments.map((a) => [a.enemyUid, a]));
  const after3 = stepCourtyardSkirmish(s3, {
    defeatReceiptIds: [receipt(3, 'w3a'), receipt(3, 'w3g')], anchorX: 3, anchorZ: 5,
  });
  assert.equal(after3.ok, true);
  for (const a of after3.state.encircleAssignments) {
    const b = before3.get(a.enemyUid);
    assert.deepEqual(
      { slot: a.slotIndex, x: a.targetX, z: a.targetZ, role: a.role },
      { slot: b.slotIndex, x: b.targetX, z: b.targetZ, role: b.role },
      a.enemyUid,
    );
  }
});

test('Proxy traps fail closed without throwing (receipts/state/input/restored arrays)', () => {
  const s = createCourtyardSkirmishState(5, hostOpts()).state;
  const throwingDesc = (target) => new Proxy(target, {
    getOwnPropertyDescriptor() { throw new Error('trap'); },
  });
  const noThrowFalse = (fn) => {
    let r;
    assert.doesNotThrow(() => { r = fn(); });
    assert.equal(r.ok, false);
  };
  // defeatReceiptIds array whose descriptor trap throws (incl. length).
  noThrowFalse(() => stepCourtyardSkirmish(s, { defeatReceiptIds: throwingDesc([receipt(1, 'w1a')]) }));
  // Element descriptor throws only for index 0.
  const elemTrap = new Proxy([receipt(1, 'w1a')], {
    getOwnPropertyDescriptor(t, p) {
      if (p === '0') throw new Error('trap');
      return Object.getOwnPropertyDescriptor(t, p);
    },
  });
  noThrowFalse(() => stepCourtyardSkirmish(s, { defeatReceiptIds: elemTrap }));
  // Receipt object itself is a throwing proxy.
  noThrowFalse(() => stepCourtyardSkirmish(s, { defeatReceiptIds: [throwingDesc(receipt(1, 'w1a'))] }));
  // Whole state / whole input proxies.
  noThrowFalse(() => stepCourtyardSkirmish(throwingDesc({ ...s }), {}));
  noThrowFalse(() => stepCourtyardSkirmish(s, throwingDesc({ anchorX: 0 })));
  // Restored state arrays are proxies.
  noThrowFalse(() => stepCourtyardSkirmish({ ...s, processedReceiptIds: throwingDesc([]) }, {}));
  noThrowFalse(() => stepCourtyardSkirmish({ ...s, encircleAssignments: throwingDesc([]) }, {}));
  noThrowFalse(() => stepCourtyardSkirmish({ ...s, defeatedEnemyUids: throwingDesc([]) }, {}));
  noThrowFalse(() => stepCourtyardSkirmish({ ...s, waveEnemyUids: throwingDesc(ROSTER) }, {}));
  // Oversized receipt array exceeds the bounded snapshot cap.
  const huge = Array.from({ length: 65 }, (_, i) => receipt(1, 'w1a', { receiptId: `h-${i}` }));
  noThrowFalse(() => stepCourtyardSkirmish(s, { defeatReceiptIds: huge }));
  // Throwing getter input (pre-existing behaviour).
  const bad = {};
  Object.defineProperty(bad, 'anchorX', { get() { throw new Error('boom'); } });
  noThrowFalse(() => stepCourtyardSkirmish(s, bad));
});

test('Restored state cannot forge progress without host receipts', () => {
  const s = createCourtyardSkirmishState(5, hostOpts()).state;
  const forgedDefeated = { ...s, defeatedEnemyUids: [...ROSTER[0]], remainingEnemies: 0, status: 'cleared', waveIndex: 2 };
  assert.equal(stepCourtyardSkirmish(forgedDefeated, {}).ok, false);
  const forgedRemaining = { ...s, remainingEnemies: 1 };
  assert.equal(stepCourtyardSkirmish(forgedRemaining, {}).ok, false);
  const forgedWave = { ...s, waveIndex: 2, remainingEnemies: 10 };
  assert.equal(stepCourtyardSkirmish(forgedWave, {}).ok, false);
  // Legacy pre-authority state: accepted only as unverified start.
  const legacy = {
    waveIndex: 0, remainingEnemies: 6, status: 'in_progress',
    encircleAssignments: [], processedReceiptIds: [], slotAngleOffset: null, seed: 5, tickCount: 0,
  };
  const r = stepCourtyardSkirmish(legacy, { anchorX: 0, anchorZ: 0 });
  assert.equal(r.ok, true);
  assert.equal(r.state.hostAuthority, 'unverified');
  assert.equal(stepCourtyardSkirmish(legacy, { defeatReceiptIds: ['a', 'b', 'c', 'd', 'e', 'f'] }).ok, false);
});

console.log(`AI_COURTYARD_SKIRMISH_V1_QA_TOTAL: ${passed}/${passed} PASS`);
