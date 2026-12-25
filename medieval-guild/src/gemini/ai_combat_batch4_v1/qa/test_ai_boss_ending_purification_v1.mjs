import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createEndingPurificationState,
  advanceEndingPurification,
} from '../modules/ai_boss_ending_purification_v1.js';

test('Completes 3-step Lv45 purification, shatters black salt crystal, and triggers epilogue', () => {
  let s = createEndingPurificationState().state;
  const r1 = advanceEndingPurification(s, { weaponId: 'dawn_greatbow', weaponLevel: 45, flameAuraActive: true, purifyWindowOpen: true });
  assert.equal(r1.state.purifyHits, 1);
  const r2 = advanceEndingPurification(r1.state, { weaponId: 'dawn_greatstaff', weaponLevel: 45, flameAuraActive: true, purifyWindowOpen: true });
  assert.equal(r2.state.purifyHits, 2);
  const r3 = advanceEndingPurification(r2.state, { weaponId: 'dawn_greatsword', weaponLevel: 45, flameAuraActive: true, purifyWindowOpen: true });
  assert.equal(r3.state.blackSaltCrystalBroken, true);
  assert.equal(r3.state.kingRescued, true);
  assert.equal(r3.state.epilogueTriggered, true);
  assert.ok(r3.events.includes('EPILOGUE_TRIGGERED'));
});

test('Rejects low level, missing aura, closed window, and prototype keys', () => {
  const s = createEndingPurificationState().state;
  assert.equal(advanceEndingPurification(s, { weaponId: 'constructor', weaponLevel: 45, flameAuraActive: true, purifyWindowOpen: true }).reason, 'INVALID_DAWN_WEAPON');
  assert.equal(advanceEndingPurification(s, { weaponId: 'dawn_twinblades', weaponLevel: 44, flameAuraActive: true, purifyWindowOpen: true }).reason, 'WEAPON_LEVEL_TOO_LOW');
  assert.equal(advanceEndingPurification(s, { weaponId: 'dawn_twinblades', weaponLevel: 45, flameAuraActive: false, purifyWindowOpen: true }).reason, 'FLAME_AURA_REQUIRED');
  assert.equal(advanceEndingPurification(s, { weaponId: 'dawn_twinblades', weaponLevel: 45, flameAuraActive: true, purifyWindowOpen: false }).reason, 'PURIFY_WINDOW_CLOSED');
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createEndingPurificationState().state;
  const bad = {};
  Object.defineProperty(bad, 'weaponId', { get() { throw new Error('boom'); } });
  assert.equal(advanceEndingPurification(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(advanceEndingPurification(s, proxy).ok, false);
});
