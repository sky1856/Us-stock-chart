import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOSS_ID,
  CRYPT_LOOT_TABLE,
  DUNGEON_ID,
  VERSION,
  createCryptState,
  stepCrypt,
} from '../modules/ai_dungeon_crypt_v1.js';

const SESSION = 'crypt-session-1';
const leverReceipt = (overrides = {}) => ({
  receiptId: 'rcpt-lever-1',
  sessionId: SESSION,
  kind: 'lever_pulled',
  dungeonId: 'forgotten_crypt',
  hostConfirmed: true,
  ...overrides,
});
const defeatReceipt = (overrides = {}) => ({
  receiptId: 'rcpt-boss-1',
  sessionId: SESSION,
  kind: 'boss_defeated',
  dungeonId: 'forgotten_crypt',
  bossId: 'boss_cryptguard',
  hostConfirmed: true,
  ...overrides,
});
const verifiedState = (seed = 7301) => createCryptState(seed, { sessionId: SESSION }).state;
const openedState = () => stepCrypt(verifiedState(), { action: 'pull_lever', receipt: leverReceipt() }).state;

test('Canonical IDs and version are aligned with main', () => {
  assert.equal(VERSION, '1.1.0');
  assert.equal(DUNGEON_ID, 'forgotten_crypt');
  assert.equal(BOSS_ID, 'boss_cryptguard');
  assert.deepEqual([...CRYPT_LOOT_TABLE], ['castle_blueprint', 'dawn_hearth_sword', 'frostmoon_starstaff']);
  const s = verifiedState();
  assert.equal(s.dungeonId, 'forgotten_crypt');
  assert.equal(s.bossId, 'boss_cryptguard');
  assert.equal(s.hostAuthority, 'verified');
  assert.equal(s.wiringHeld, false);
});

test('Real lever and defeat host receipts open the gate and drop deterministic loot', () => {
  let s = verifiedState();
  assert.equal(stepCrypt(s, { action: 'defeat_boss', receipt: defeatReceipt() }).reason, 'GATE_CLOSED');
  assert.equal(stepCrypt(s, { action: 'boss_shield_sweep' }).reason, 'GATE_CLOSED');
  const opened = stepCrypt(s, { action: 'pull_lever', receipt: leverReceipt() });
  assert.equal(opened.ok, true);
  assert.deepEqual([...opened.events], ['IRON_GATE_OPENED']);
  s = opened.state;
  assert.equal(s.leverPulled, true);
  assert.equal(s.ironGateOpen, true);
  assert.equal(stepCrypt(s, { action: 'pull_lever', receipt: leverReceipt({ receiptId: 'rcpt-lever-2' }) }).reason, 'LEVER_ALREADY_PULLED');
  const sweep = stepCrypt(s, { action: 'boss_shield_sweep' });
  assert.equal(sweep.ok, true);
  assert.equal(sweep.state.bossPattern, 'shield_sweep_telegraph');
  const win = stepCrypt(sweep.state, { action: 'defeat_boss', receipt: defeatReceipt() });
  assert.equal(win.ok, true);
  assert.equal(win.state.cleared, true);
  // Seed 7301 deterministically picks the canonical dawn_hearth_sword.
  assert.deepEqual([...win.state.drops], ['dawn_hearth_sword']);
  assert.deepEqual([...win.events], ['CRYPT_CLEARED', 'DROP:dawn_hearth_sword']);
  assert.equal(stepCrypt(win.state, { action: 'defeat_boss', receipt: defeatReceipt({ receiptId: 'rcpt-boss-2' }) }).reason, 'ALREADY_CLEARED');
  assert.equal(stepCrypt(win.state, { action: 'boss_shield_sweep' }).reason, 'ALREADY_CLEARED');
});

test('Forged ironGateOpen with leverPulled=false can never drop', () => {
  const base = verifiedState();
  const forged = { ...base, ironGateOpen: true, leverPulled: false };
  const attempt = stepCrypt(forged, { action: 'defeat_boss', receipt: defeatReceipt() });
  assert.equal(attempt.ok, false);
  assert.equal(attempt.state, undefined);
  assert.equal(stepCrypt(forged, { action: 'boss_shield_sweep' }).ok, false);
  // Reverse inconsistency and forged clear/drop are also rejected.
  assert.equal(stepCrypt({ ...base, leverPulled: true, ironGateOpen: false }, { action: 'defeat_boss', receipt: defeatReceipt() }).ok, false);
  const forgedClear = {
    ...openedState(), cleared: true, bossPattern: 'defeated', drops: ['dawn_hearth_sword'],
  };
  assert.equal(stepCrypt(forgedClear, { action: 'boss_shield_sweep' }).ok, false);
});

test('Self-declared verified/progressed state grants nothing (not module-issued)', () => {
  const base = verifiedState();
  // Fully consistent-looking forgery: lever+gate flipped, receipt
  // ledger padded, valid-looking defeat receipt supplied.
  const forged = {
    ...base,
    leverPulled: true,
    ironGateOpen: true,
    processedReceiptIds: ['rcpt-lever-1'],
  };
  const attempt = stepCrypt(forged, { action: 'defeat_boss', receipt: defeatReceipt() });
  assert.equal(attempt.ok, false);
  assert.equal(attempt.reason, 'RESTORED_STATE_REQUIRES_HOST_LEDGER');
  // JSON round-trip of a real opened state loses the brand too.
  const restored = JSON.parse(JSON.stringify(openedState()));
  assert.equal(stepCrypt(restored, { action: 'defeat_boss', receipt: defeatReceipt() }).reason, 'RESTORED_STATE_REQUIRES_HOST_LEDGER');
  // Even the initial verified state must be the issued object.
  const restoredInitial = JSON.parse(JSON.stringify(base));
  assert.equal(stepCrypt(restoredInitial, { action: 'pull_lever', receipt: leverReceipt() }).reason, 'RESTORED_STATE_REQUIRES_HOST_LEDGER');
});

test('Lever/defeat without a real host receipt are blocked', () => {
  const s = verifiedState();
  assert.equal(stepCrypt(s, { action: 'pull_lever' }).reason, 'HOST_RECEIPT_REQUIRED');
  assert.equal(stepCrypt(s, { action: 'pull_lever', receipt: null }).reason, 'HOST_RECEIPT_REQUIRED');
  assert.equal(stepCrypt(s, { action: 'pull_lever', receipt: 'rcpt-lever-1' }).reason, 'STRING_RECEIPT_FORBIDDEN');
  assert.equal(stepCrypt(s, { action: 'pull_lever', receipt: leverReceipt({ hostConfirmed: false }) }).reason, 'INVALID_HOST_RECEIPT');
  assert.equal(stepCrypt(s, { action: 'pull_lever', receipt: leverReceipt({ sessionId: 'other-session' }) }).reason, 'RECEIPT_SESSION_MISMATCH');
  assert.equal(stepCrypt(s, { action: 'pull_lever', receipt: defeatReceipt() }).reason, 'RECEIPT_KIND_MISMATCH');
  assert.equal(stepCrypt(s, { action: 'pull_lever', receipt: leverReceipt({ dungeonId: 'wolf_den' }) }).reason, 'INVALID_HOST_RECEIPT');
  assert.equal(stepCrypt(s, { action: 'pull_lever', receipt: leverReceipt({ receiptId: '' }) }).reason, 'INVALID_HOST_RECEIPT');

  const opened = openedState();
  assert.equal(stepCrypt(opened, { action: 'defeat_boss' }).reason, 'HOST_RECEIPT_REQUIRED');
  assert.equal(stepCrypt(opened, { action: 'defeat_boss', receipt: leverReceipt({ receiptId: 'rcpt-lever-9' }) }).reason, 'RECEIPT_KIND_MISMATCH');
  // Wrong/missing bossId on a defeat receipt is not the canonical boss.
  assert.equal(stepCrypt(opened, { action: 'defeat_boss', receipt: defeatReceipt({ bossId: 'crypt_guardian_knight' }) }).reason, 'INVALID_HOST_RECEIPT');
  const noBoss = defeatReceipt();
  delete noBoss.bossId;
  assert.equal(stepCrypt(opened, { action: 'defeat_boss', receipt: noBoss }).reason, 'INVALID_HOST_RECEIPT');
  // Reusing the lever receiptId for the defeat is a replay.
  assert.equal(stepCrypt(opened, { action: 'defeat_boss', receipt: defeatReceipt({ receiptId: 'rcpt-lever-1' }) }).reason, 'RECEIPT_REPLAYED');
});

test('Unverified state (no host session) holds all receipt wiring', () => {
  const s = createCryptState(7301).state;
  assert.equal(s.hostAuthority, 'unverified');
  assert.equal(s.verified, false);
  assert.equal(s.wiringHeld, true);
  assert.equal(stepCrypt(s, { action: 'pull_lever', receipt: leverReceipt() }).reason, 'HOST_AUTHORITY_UNVERIFIED');
  assert.equal(stepCrypt(s, { action: 'defeat_boss', receipt: defeatReceipt() }).reason, 'GATE_CLOSED');
  assert.equal(createCryptState(7301, { sessionId: '' }).reason, 'INVALID_SESSION_ID');
  assert.equal(createCryptState(7301, { sessionId: 42 }).reason, 'INVALID_SESSION_ID');
  assert.equal(createCryptState(-1, { sessionId: SESSION }).reason, 'INVALID_SEED');
});

test('State is snapshotted by descriptor: getter/Proxy state fails closed, getter never runs', () => {
  const opened = openedState();
  let getterCalls = 0;
  const getterState = { ...opened };
  Object.defineProperty(getterState, 'ironGateOpen', {
    enumerable: true,
    get() { getterCalls += 1; return true; },
  });
  const attempt = stepCrypt(getterState, { action: 'defeat_boss', receipt: defeatReceipt() });
  assert.equal(attempt.ok, false);
  assert.equal(attempt.reason, 'ACCESSOR_OR_PROXY_FORBIDDEN');
  assert.equal(getterCalls, 0);

  const throwingProxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepCrypt(throwingProxy, { action: 'pull_lever', receipt: leverReceipt() }).ok, false);

  // A Proxy wrapping the real issued state loses the identity brand.
  const wrapped = new Proxy(opened, {});
  assert.equal(stepCrypt(wrapped, { action: 'defeat_boss', receipt: defeatReceipt() }).reason, 'RESTORED_STATE_REQUIRES_HOST_LEDGER');

  // Tampered drops array (accessor element) fails closed.
  const tamperedDrops = [];
  Object.defineProperty(tamperedDrops, '0', { enumerable: true, get() { getterCalls += 1; return 'dawn_hearth_sword'; } });
  tamperedDrops.length = 1;
  assert.equal(stepCrypt({ ...opened, drops: tamperedDrops }, { action: 'defeat_boss', receipt: defeatReceipt() }).ok, false);
  assert.equal(getterCalls, 0);
});

test('Fails closed on getter and throwing Proxy inputs and receipts', () => {
  const s = verifiedState();
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(stepCrypt(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepCrypt(s, proxy).ok, false);

  let receiptGetterCalls = 0;
  const badReceipt = leverReceipt();
  Object.defineProperty(badReceipt, 'hostConfirmed', {
    enumerable: true,
    get() { receiptGetterCalls += 1; return true; },
  });
  assert.equal(stepCrypt(s, { action: 'pull_lever', receipt: badReceipt }).reason, 'ACCESSOR_OR_PROXY_FORBIDDEN');
  assert.equal(receiptGetterCalls, 0);
  assert.equal(stepCrypt(s, { action: 'pull_lever', receipt: proxy }).ok, false);
});
