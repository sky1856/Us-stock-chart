import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION,
  createEndingPurificationState,
  advanceEndingPurification,
} from '../modules/ai_boss_ending_purification_v1.js';

const hit = (over) => Object.assign({
  weaponId: 'dawn_greatsword',
  weaponLevel: 45,
  flameAuraActive: true,
  purifyWindowOpen: true,
  receiptId: 'receipt-1',
  battleSessionId: 'session-1',
  weaponUid: 'weapon-1',
  ownerId: 'owner-1',
}, over || {});

test('VERSION is 1.1.0; 3 distinct receipts complete purification once', () => {
  assert.equal(VERSION, '1.1.0');
  let s = createEndingPurificationState().state;
  assert.deepEqual(s.processedReceiptIds, []);
  const r1 = advanceEndingPurification(s, hit({ receiptId: 'r1' }));
  assert.equal(r1.ok, true);
  assert.equal(r1.state.purifyHits, 1);
  const r2 = advanceEndingPurification(r1.state, hit({ receiptId: 'r2', weaponLevel: 50 }));
  assert.equal(r2.state.purifyHits, 2);
  assert.deepEqual(r2.events, ['PURIFY_PULSE:2']);
  const r3 = advanceEndingPurification(r2.state, hit({ receiptId: 'r3' }));
  assert.equal(r3.state.purifyHits, 3);
  assert.equal(r3.state.blackSaltCrystalBroken, true);
  assert.equal(r3.state.kingRescued, true);
  assert.equal(r3.state.epilogueTriggered, true);
  assert.deepEqual(r3.state.processedReceiptIds, ['r1', 'r2', 'r3']);
  assert.equal(r3.events.filter((e) => e === 'EPILOGUE_TRIGGERED').length, 1);
  // Completion events never fire again: replayed final receipt and a fresh
  // receipt after completion are both rejected with no events.
  for (const receiptId of ['r3', 'r4']) {
    const again = advanceEndingPurification(r3.state, hit({ receiptId }));
    assert.equal(again.ok, false);
    assert.equal(again.reason, 'ALREADY_COMPLETED');
    assert.equal(again.events, undefined);
  }
});

test('DOT: same input resent 3x advances only once (duplicate receipt)', () => {
  let s = createEndingPurificationState().state;
  const input = hit();
  const r1 = advanceEndingPurification(s, input);
  assert.equal(r1.ok, true);
  assert.equal(r1.state.purifyHits, 1);
  s = r1.state;
  for (let i = 0; i < 2; i += 1) {
    const replay = advanceEndingPurification(s, input);
    assert.equal(replay.ok, false);
    assert.equal(replay.reason, 'DUPLICATE_RECEIPT');
  }
  // Still at 1 hit: resending never completed the ending.
  const r2 = advanceEndingPurification(s, hit({ receiptId: 'receipt-2' }));
  assert.equal(r2.state.purifyHits, 2);
  assert.equal(r2.state.epilogueTriggered, false);
});

test('DOT: forged purifyHits=2 without matching receipts cannot finish in 1 hit', () => {
  const base = createEndingPurificationState().state;
  const forgedVariants = [
    Object.assign({}, base, { stage: 'Purifying', purifyHits: 2, usedWeaponId: 'dawn_greatsword', weaponUid: 'weapon-1', ownerId: 'owner-1', battleSessionId: 'session-1', processedReceiptIds: [] }),
    Object.assign({}, base, { stage: 'Purifying', purifyHits: 2, usedWeaponId: 'dawn_greatsword', weaponUid: 'weapon-1', ownerId: 'owner-1', battleSessionId: 'session-1', processedReceiptIds: ['only-one'] }),
    Object.assign({}, base, { stage: 'Purifying', purifyHits: 1, usedWeaponId: 'dawn_greatsword', weaponUid: 'weapon-1', ownerId: 'owner-1', battleSessionId: 'session-1', processedReceiptIds: ['a', 'b'] }),
    Object.assign({}, base, { stage: 'Purifying', purifyHits: 2, usedWeaponId: 'dawn_greatsword', weaponUid: 'weapon-1', ownerId: 'owner-1', battleSessionId: 'session-1', processedReceiptIds: ['dup', 'dup'] }),
    // Old v1.0.0 state shape (no receipts/bindings) is not accepted.
    { stage: 'Purifying', purifyHits: 2, blackSaltCrystalBroken: false, kingRescued: false, epilogueTriggered: false, usedWeaponId: 'dawn_greatsword' },
    // Inconsistent stage/flags for the hit count.
    Object.assign({}, base, { purifyHits: 0, epilogueTriggered: true }),
    Object.assign({}, base, { stage: 'Epilogue' }),
  ];
  for (const forged of forgedVariants) {
    const r = advanceEndingPurification(forged, hit({ receiptId: 'fresh' }));
    assert.equal(r.ok, false);
    assert.equal(r.events, undefined);
  }
});

test('DOT: state.epilogueTriggered throwing getter fails closed, never throws', () => {
  const s = Object.assign({}, createEndingPurificationState().state);
  Object.defineProperty(s, 'epilogueTriggered', { enumerable: true, get() { throw new Error('boom'); } });
  let r;
  assert.doesNotThrow(() => { r = advanceEndingPurification(s, hit()); });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'ACCESSOR_OR_PROXY_FORBIDDEN');
  // Accessor inside processedReceiptIds / throwing Proxy state likewise.
  const s2 = Object.assign({}, createEndingPurificationState().state);
  const receipts = [];
  Object.defineProperty(receipts, '0', { enumerable: true, get() { throw new Error('boom'); } });
  Object.defineProperty(receipts, 'length', { value: 1 });
  s2.processedReceiptIds = receipts;
  s2.purifyHits = 1;
  assert.equal(advanceEndingPurification(s2, hit()).ok, false);
  const proxyState = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(advanceEndingPurification(proxyState, hit()).ok, false);
});

test('Requires receiptId/battleSessionId/weaponUid/ownerId; level 45..50', () => {
  const s = createEndingPurificationState().state;
  for (const key of ['receiptId', 'battleSessionId', 'weaponUid', 'ownerId']) {
    const missing = hit();
    delete missing[key];
    assert.equal(advanceEndingPurification(s, missing).ok, false, key);
    assert.equal(advanceEndingPurification(s, hit({ [key]: '' })).ok, false, key);
    assert.equal(advanceEndingPurification(s, hit({ [key]: 7 })).ok, false, key);
  }
  assert.equal(advanceEndingPurification(s, hit({ weaponLevel: 44 })).reason, 'WEAPON_LEVEL_TOO_LOW');
  assert.equal(advanceEndingPurification(s, hit({ weaponLevel: 51 })).reason, 'WEAPON_LEVEL_TOO_HIGH');
  assert.equal(advanceEndingPurification(s, hit({ weaponLevel: 45.5 })).ok, false);
  assert.equal(advanceEndingPurification(s, hit({ weaponLevel: 50 })).ok, true);
});

test('Weapon/owner/session are bound after the first hit (no swapping)', () => {
  const s = createEndingPurificationState().state;
  const r1 = advanceEndingPurification(s, hit({ receiptId: 'r1' }));
  assert.equal(r1.ok, true);
  assert.equal(advanceEndingPurification(r1.state, hit({ receiptId: 'r2', weaponId: 'dawn_greatbow' })).reason,
    'WEAPON_CHANGE_FORBIDDEN');
  assert.equal(advanceEndingPurification(r1.state, hit({ receiptId: 'r2', weaponUid: 'weapon-2' })).reason,
    'WEAPON_CHANGE_FORBIDDEN');
  assert.equal(advanceEndingPurification(r1.state, hit({ receiptId: 'r2', ownerId: 'owner-2' })).reason,
    'OWNER_MISMATCH');
  assert.equal(advanceEndingPurification(r1.state, hit({ receiptId: 'r2', battleSessionId: 'session-2' })).reason,
    'BATTLE_SESSION_MISMATCH');
  // The bound combination still advances.
  assert.equal(advanceEndingPurification(r1.state, hit({ receiptId: 'r2' })).ok, true);
});

test('Rejects low level, missing aura, closed window, and prototype keys', () => {
  const s = createEndingPurificationState().state;
  assert.equal(advanceEndingPurification(s, hit({ weaponId: 'constructor' })).reason, 'INVALID_DAWN_WEAPON');
  assert.equal(advanceEndingPurification(s, hit({ flameAuraActive: false })).reason, 'FLAME_AURA_REQUIRED');
  assert.equal(advanceEndingPurification(s, hit({ flameAuraActive: 'true' })).ok, false);
  assert.equal(advanceEndingPurification(s, hit({ purifyWindowOpen: false })).reason, 'PURIFY_WINDOW_CLOSED');
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createEndingPurificationState().state;
  const bad = hit();
  Object.defineProperty(bad, 'receiptId', { get() { throw new Error('boom'); } });
  assert.equal(advanceEndingPurification(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(advanceEndingPurification(s, proxy).ok, false);
});
