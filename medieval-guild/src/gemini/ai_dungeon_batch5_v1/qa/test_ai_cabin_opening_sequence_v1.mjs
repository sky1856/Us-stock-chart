import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCabinOpeningState, advanceCabinOpening } from '../modules/ai_cabin_opening_sequence_v1.js';

test('Runs 5-step cabin opening sequence with skip guard and single heirloom claim', () => {
  let s = createCabinOpeningState().state;
  assert.equal(s.step, 'bed_wakeup_closeup');
  s = advanceCabinOpening(s, { action: 'next' }).state;
  assert.equal(s.step, 'look_at_chest');
  const cin = advanceCabinOpening(s, { action: 'next' });
  assert.equal(cin.state.step, 'chest_closeup_cinema');
  assert.equal(cin.state.cinemaAssetId, 'father-flashback.mp4');
  const skipped = advanceCabinOpening(cin.state, { action: 'skip_cinema' });
  assert.equal(skipped.state.cinemaSkipped, true);
  assert.equal(skipped.state.step, 'open_chest_heirloom');
  assert.equal(advanceCabinOpening(skipped.state, { action: 'next' }).reason, 'HEIRLOOM_NOT_CLAIMED');
  const claimed = advanceCabinOpening(skipped.state, { action: 'claim_heirloom' });
  assert.equal(claimed.state.heirloomGranted, true);
  assert.equal(advanceCabinOpening(claimed.state, { action: 'claim_heirloom' }).reason, 'HEIRLOOM_ALREADY_CLAIMED');
  const done = advanceCabinOpening(claimed.state, { action: 'next' });
  assert.equal(done.state.completed, true);
  assert.equal(done.state.step, 'exit_to_village');
  assert.equal(advanceCabinOpening(done.state, { action: 'next' }).reason, 'SEQUENCE_ALREADY_COMPLETED');
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createCabinOpeningState().state;
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(advanceCabinOpening(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(advanceCabinOpening(s, proxy).ok, false);
});
