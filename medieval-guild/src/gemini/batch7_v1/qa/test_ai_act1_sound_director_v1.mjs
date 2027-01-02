import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AUDIO_ASSETS_VERIFIED, FIELD_BGM_MAP, SFX_COOLDOWN_MS, SFX_IDS, VERSION,
  createSoundDirectorState, stepSoundDirector, validateSoundDirectorState,
} from '../modules/ai_act1_sound_director_v1.js';

let serial = 0;
function receipt(action, overrides = {}) {
  serial += 1;
  return {
    id: `receipt-${serial}`, kind: 'audio_director_host', serial, action,
    ...overrides,
  };
}
function enterField(state, fieldId, nowMs) {
  return stepSoundDirector(state, {
    action: 'enter_field', fieldId, nowMs, hostReceipt: receipt('enter_field'),
  });
}
function playSfx(state, sfxId, nowMs) {
  return stepSoundDirector(state, {
    action: 'play_sfx', sfxId, nowMs, hostReceipt: receipt('play_sfx'),
  });
}
function setMute(state, muted, nowMs) {
  return stepSoundDirector(state, {
    action: 'set_mute', muted, nowMs, hostReceipt: receipt('set_mute'),
  });
}

test('v1.1.0 crossfades across 7 fields, SFX cooldown and mute', () => {
  assert.equal(VERSION, '1.1.0');
  assert.equal(AUDIO_ASSETS_VERIFIED, false);
  assert.equal(Object.keys(FIELD_BGM_MAP).length, 7);
  assert.equal(SFX_IDS.length, 14);
  assert.equal(SFX_COOLDOWN_MS, 120);
  serial = 0;
  let s = createSoundDirectorState().state;
  const f1 = enterField(s, 'boss_arena', 0);
  assert.equal(f1.state.activeBgm, 'bgm_boss_battle');
  assert.equal(f1.state.crossfadeMs, 1200);
  assert.ok(f1.events.includes('BGM_CROSSFADE:bgm_village_day->bgm_boss_battle'));
  assert.equal(f1.audioAssetsVerified, false);

  const p1 = playSfx(f1.state, 'hit', 1000);
  assert.ok(p1.events.includes('SFX_PLAY:hit'));
  const p2 = playSfx(p1.state, 'hit', 1100);
  assert.ok(p2.events.includes('SFX_COOLDOWN:hit'));
  const p3 = playSfx(p2.state, 'hit', 1120);
  assert.ok(p3.events.includes('SFX_PLAY:hit'));

  const m = setMute(p3.state, true, 2000);
  assert.ok(m.events.includes('AUDIO_MUTED'));
  const p4 = playSfx(m.state, 'hit', 3000);
  assert.ok(p4.events.includes('SFX_SUPPRESSED_MUTED:hit'));
  s = p4.state;
  assert.equal(s.muted, true);
});

test('DOT: __proto__/prototype SFX keys cannot bypass cooldown', () => {
  serial = 100;
  const s = createSoundDirectorState().state;
  for (const badId of ['__proto__', 'constructor', 'prototype', 'sword_hit', '', 42]) {
    for (let i = 0; i < 3; i += 1) {
      const result = playSfx(s, badId, 1000 + i);
      assert.equal(result.ok, false, `sfxId=${String(badId)}`);
      assert.equal(result.reason, 'UNKNOWN_SFX_ID');
    }
  }
  // 쿨다운은 호스트가 낮출 수 없다(여분 필드 자체가 거부).
  assert.equal(stepSoundDirector(s, {
    action: 'play_sfx', sfxId: 'hit', nowMs: 0, cooldownMs: 0,
    hostReceipt: receipt('play_sfx'),
  }).ok, false);
});

test('DOT: muted enter_field emits no BGM_CROSSFADE and keeps mute', () => {
  serial = 200;
  let s = createSoundDirectorState().state;
  s = setMute(s, true, 0).state;
  const entered = enterField(s, 'hunting_field', 100);
  assert.equal(entered.ok, true);
  assert.equal(entered.state.muted, true);
  assert.equal(entered.state.activeField, 'hunting_field');
  assert.equal(entered.state.crossfadeMs, 0);
  assert.ok(!entered.events.some((e) => e.startsWith('BGM_CROSSFADE')));
  assert.ok(entered.events.includes('BGM_SUPPRESSED_MUTED:bgm_hunting_field'));

  const unmuted = setMute(entered.state, false, 200);
  assert.ok(unmuted.events.includes('AUDIO_UNMUTED'));
  assert.ok(unmuted.events.includes('BGM_RESUME:bgm_hunting_field'));
});

test('DOT: non-monotonic time and non-director receipt rejected', () => {
  serial = 300;
  let s = createSoundDirectorState().state;
  s = playSfx(s, 'hit', 1000).state;
  assert.equal(playSfx(s, 'hit', 999).reason, 'NON_MONOTONIC_TIME');
  assert.equal(enterField(s, 'boss_arena', 0).reason, 'NON_MONOTONIC_TIME');
  assert.equal(stepSoundDirector(s, {
    action: 'play_sfx', sfxId: 'hit', nowMs: 2000,
  }).ok, false);
  assert.equal(stepSoundDirector(s, {
    action: 'play_sfx', sfxId: 'hit', nowMs: 2000,
    hostReceipt: receipt('enter_field'),
  }).reason, 'HOST_RECEIPT_MISMATCH');
  assert.equal(stepSoundDirector(s, {
    action: 'play_sfx', sfxId: 'hit', nowMs: 2000,
    hostReceipt: receipt('play_sfx', { serial: 1 }),
  }).reason, 'STALE_HOST_SERIAL');
  assert.equal(enterField(s, '__proto__', 2000).reason, 'UNKNOWN_FIELD_ID');
});

test('DOT: forged sound state fails closed', () => {
  const s = createSoundDirectorState().state;
  assert.equal(validateSoundDirectorState({ ...s, activeBgm: 'bgm_fake' }).ok, false);
  assert.equal(validateSoundDirectorState({
    ...s, sfxLastPlayedMs: Object.fromEntries([['__proto__', 0]]),
  }).ok, false);
  assert.equal(validateSoundDirectorState({
    ...s, sfxLastPlayedMs: { hit: 10 },
  }).ok, false);
  assert.equal(validateSoundDirectorState({ ...s, muted: 'true' }).ok, false);
  assert.equal(validateSoundDirectorState(s).ok, true);
});

test('fails closed on getter, throwing Proxy and revoked Proxy (state and input)', () => {
  const s = createSoundDirectorState().state;
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(stepSoundDirector(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepSoundDirector(s, proxy).ok, false);
  assert.equal(stepSoundDirector(proxy, { action: 'set_mute' }).ok, false);
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.equal(stepSoundDirector(revoked.proxy, { action: 'set_mute' }).ok, false);
  assert.equal(stepSoundDirector(s, revoked.proxy).ok, false);
  assert.equal(validateSoundDirectorState(revoked.proxy).ok, false);
  const getterState = { ...s };
  Object.defineProperty(getterState, 'activeBgm', { get() { throw new Error('boom'); } });
  assert.equal(stepSoundDirector(getterState, { action: 'set_mute' }).ok, false);
});
