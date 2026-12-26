import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSoundDirectorState, stepSoundDirector, FIELD_BGM_MAP } from '../modules/ai_act1_sound_director_v1.js';

test('Crossfades across 7 fields and enforces SFX cooldown and mute', () => {
  assert.equal(Object.keys(FIELD_BGM_MAP).length, 7);
  let s = createSoundDirectorState().state;
  const f1 = stepSoundDirector(s, { action: 'enter_field', fieldId: 'boss_arena' });
  assert.equal(f1.state.activeBgm, 'bgm_boss_battle');
  assert.ok(f1.state.crossfadeMs > 0);
  const p1 = stepSoundDirector(f1.state, { action: 'play_sfx', sfxId: 'sword_hit', nowMs: 1000, cooldownMs: 150 });
  assert.ok(p1.events.includes('SFX_PLAY:sword_hit'));
  const p2 = stepSoundDirector(p1.state, { action: 'play_sfx', sfxId: 'sword_hit', nowMs: 1100, cooldownMs: 150 });
  assert.ok(p2.events.includes('SFX_COOLDOWN:sword_hit'));
  const m = stepSoundDirector(p2.state, { action: 'set_mute', muted: true });
  const p3 = stepSoundDirector(m.state, { action: 'play_sfx', sfxId: 'sword_hit', nowMs: 2000, cooldownMs: 150 });
  assert.ok(p3.events.includes('SFX_SUPPRESSED_MUTED:sword_hit'));
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createSoundDirectorState().state;
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(stepSoundDirector(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepSoundDirector(s, proxy).ok, false);
});
