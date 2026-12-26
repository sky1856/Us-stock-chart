// combat_counter.mjs — DOT P0 counterexamples for ai_combat_hitfeel_config_v1 v1.1.0
// Run: node qa/combat_counter.mjs   (from ~/workspace/batch8-829)
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MODULE_VERSION,
  SPEC_ID,
  HITFEEL_CONFIG,
  HITFEEL_LIMITS,
  createSeededRng,
  computeHitstopMs,
  sampleDirectionalShake,
  sampleCritBounceScale,
  createCombatFeelState,
  applyHitEvent,
  disposeCombatFeelChain,
} from '../ai_combat_hitfeel_config_v1.js';

const ult = (nowMs = 0, extra = {}) => ({ attackType: 'ultimate', nowMs, baseDamage: 300, ...extra });
const hit = (nowMs, extra = {}) => ({ attackType: 'normal', nowMs, baseDamage: 20, ...extra });

// No ok:true result may ever carry NaN/Infinity anywhere (the original P0).
const assertAllFinite = (value, path = 'result') => {
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${path} must be finite, got ${value}`);
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) assertAllFinite(v, `${path}.${k}`);
  }
};

test('version is 1.2.0', () => {
  assert.equal(MODULE_VERSION, '1.2.0');
});

test('P0-1: applyHitEvent({}, ultimate) is rejected, no NaN', () => {
  const r = applyHitEvent({}, ult());
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'INVALID_STATE');
  assertAllFinite(r);
  for (const bad of [null, undefined, [], 'x', 42, { ultimateGauge: 100 }]) {
    assert.equal(applyHitEvent(bad, ult()).ok, false, JSON.stringify(bad));
  }
});

test('P0-1b: forged plausible state is UNISSUED, tampered issued state is STATE_TAMPERED', () => {
  const forged = {
    specId: SPEC_ID,
    moduleVersion: MODULE_VERSION,
    chainId: 'combat-chain-999999',
    revision: 0,
    stateReceiptId: 'combat-chain-999999:state:0',
    ultimateGauge: 100,
    whiteFlashUntilMs: 0,
    stunUntilMs: 0,
    stunWindowStartMs: 0,
    hitstopUntilMs: 0,
    hitstopWindowStartMs: 0,
    lastEventMs: null,
  };
  assert.equal(applyHitEvent(forged, ult()).reason, 'UNISSUED_STATE');

  const init = createCombatFeelState(0);
  const tampered = { ...init.state, ultimateGauge: 100 };
  assert.equal(applyHitEvent(tampered, ult()).reason, 'STATE_TAMPERED');
  // Tamper attempt must not consume the genuine state.
  assert.equal(applyHitEvent(init.state, hit(0)).ok, true);
});

test('P0-2: MAX_VALUE crit is rejected, never Infinity; damage domain boundary exact', () => {
  const init = createCombatFeelState(0);
  for (const baseDamage of [Number.MAX_VALUE, Infinity, NaN, -1, HITFEEL_LIMITS.maxBaseDamage + 1, '10']) {
    const r = applyHitEvent(init.state, hit(0, { baseDamage, isCrit: true }));
    assert.equal(r.ok, false, String(baseDamage));
    assert.equal(r.reason, 'INVALID_DAMAGE');
    assertAllFinite(r);
  }
  // Failures did not consume the state; boundary damage crits finitely.
  const edge = applyHitEvent(
    init.state,
    hit(0, { baseDamage: HITFEEL_LIMITS.maxBaseDamage, isCrit: true }),
  );
  assert.equal(edge.ok, true);
  assert.equal(edge.damage, 1_750_000_000);
  assertAllFinite(edge);
});

test('P0-3: same 100-gauge snapshot cannot ultimate twice (object, spread, JSON clone)', () => {
  const init = createCombatFeelState(100);
  const snapshot = init.state;
  const spreadClone = { ...snapshot };
  const jsonClone = JSON.parse(JSON.stringify(snapshot));

  const first = applyHitEvent(snapshot, ult(0, { eventId: 'ult-1' }));
  assert.equal(first.ok, true);
  assert.equal(first.ultimateGauge, 0);
  assert.equal(first.receipt.previousRevision, 0);
  assert.equal(first.receipt.revision, 1);

  for (const reuse of [snapshot, spreadClone, jsonClone]) {
    const second = applyHitEvent(reuse, ult(1000, { eventId: 'ult-2' }));
    assert.equal(second.ok, false);
    assert.equal(second.reason, 'STALE_STATE_SNAPSHOT');
  }
  // Successor state (gauge 0) also cannot ultimate.
  assert.equal(
    applyHitEvent(first.state, ult(1000, { eventId: 'ult-3' })).reason,
    'INSUFFICIENT_ULTIMATE_GAUGE',
  );

  // Clone-first ordering: whichever copy is spent first wins, the other is stale.
  const init2 = createCombatFeelState(100);
  const clone2 = JSON.parse(JSON.stringify(init2.state));
  assert.equal(applyHitEvent(clone2, ult(0)).ok, true);
  assert.equal(applyHitEvent(init2.state, ult(0)).reason, 'STALE_STATE_SNAPSHOT');
});

test('gauge domain 0..100 enforced at creation and in state', () => {
  for (const g of [-1, 100.0001, 101, NaN, Infinity, '100']) {
    assert.equal(createCombatFeelState(g).ok, false, String(g));
  }
  assert.equal(createCombatFeelState(0).ok, true);
  assert.equal(createCombatFeelState(100).ok, true);
  // Charge clamps at 100, ultimate spends exactly 100.
  const init = createCombatFeelState(95);
  const charged = applyHitEvent(init.state, { attackType: 'heavy', nowMs: 0, baseDamage: 10, isCrit: true });
  assert.equal(charged.ultimateGauge, 100);
  const spent = applyHitEvent(charged.state, ult(500));
  assert.equal(spent.ultimateGauge, 0);
});

test('failed ultimate consumes neither state nor eventId (retry after charging)', () => {
  const init = createCombatFeelState(90);
  const fail = applyHitEvent(init.state, ult(0, { eventId: 'ult-retry' }));
  assert.equal(fail.reason, 'INSUFFICIENT_ULTIMATE_GAUGE');
  const charged = applyHitEvent(init.state, { attackType: 'heavy', nowMs: 100, baseDamage: 50 });
  assert.equal(charged.ok, true);
  assert.equal(charged.ultimateGauge, 100);
  const retry = applyHitEvent(charged.state, ult(300, { eventId: 'ult-retry' }));
  assert.equal(retry.ok, true);
  assert.equal(retry.ultimateGauge, 0);
});

test('duplicate eventId blocked on successor state; distinct ids may be simultaneous', () => {
  const init = createCombatFeelState(0);
  const a = applyHitEvent(init.state, hit(100, { eventId: 'hit-a' }));
  assert.equal(a.ok, true);
  const dup = applyHitEvent(a.state, hit(200, { eventId: 'hit-a', baseDamage: 999 }));
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, 'DUPLICATE_HIT_EVENT');
  // Same timestamp + same params but a distinct eventId is a real second hit.
  const b = applyHitEvent(a.state, hit(100, { eventId: 'hit-b' }));
  assert.equal(b.ok, true);
  // Invalid eventIds rejected.
  for (const eventId of ['', '  ', ' padded', 42, 'x'.repeat(129), 'a\nb']) {
    assert.equal(applyHitEvent(b.state, hit(300, { eventId })).reason, 'INVALID_EVENT_ID');
  }
});

test('no-eventId exact repeat is a duplicate; different hit at same ms is allowed', () => {
  const init = createCombatFeelState(0);
  const a = applyHitEvent(init.state, hit(100));
  assert.equal(a.ok, true);
  assert.match(a.eventId, /^evt:combat-chain-\d+:1$/);
  const repeat = applyHitEvent(a.state, hit(100));
  assert.equal(repeat.reason, 'DUPLICATE_HIT_EVENT');
  // Inflating requestedStunMs past the cap cannot evade the fingerprint.
  const a2init = createCombatFeelState(0);
  const s1 = applyHitEvent(a2init.state, hit(0, { requestedStunMs: 500 }));
  assert.equal(applyHitEvent(s1.state, hit(0, { requestedStunMs: 999_999 })).reason, 'DUPLICATE_HIT_EVENT');
  // A genuinely different hit at the same ms still lands.
  assert.equal(applyHitEvent(a.state, hit(100, { baseDamage: 21 })).ok, true);
});

test('time monotonic per chain and bounded above; timers finite at the boundary', () => {
  const init = createCombatFeelState(0);
  const a = applyHitEvent(init.state, hit(1000, { eventId: 't1' }));
  assert.equal(a.ok, true);
  const back = applyHitEvent(a.state, hit(999, { eventId: 't2' }));
  assert.equal(back.reason, 'TIME_REGRESSION');
  assert.equal(back.lastEventMs, 1000);
  // Regression attempt did not consume state/eventId.
  assert.equal(applyHitEvent(a.state, hit(1000, { eventId: 't2' })).ok, true);

  for (const nowMs of [-1, NaN, Infinity, HITFEEL_LIMITS.maxNowMs + 1, '0']) {
    const s = createCombatFeelState(0);
    assert.equal(applyHitEvent(s.state, hit(nowMs)).reason, 'INVALID_NOW_MS', String(nowMs));
  }
  const edgeInit = createCombatFeelState(100);
  const edge = applyHitEvent(edgeInit.state, ult(HITFEEL_LIMITS.maxNowMs, { requestedStunMs: Number.MAX_VALUE }));
  assert.equal(edge.ok, true);
  assertAllFinite(edge);
  assert.equal(edge.appliedStunMs, HITFEEL_CONFIG.overlapStunCapMs);
  assert.equal(edge.stunCapped, true);
});

test('requestedStunMs domain: negative/NaN/Infinity rejected, huge finite capped', () => {
  const init = createCombatFeelState(0);
  for (const requestedStunMs of [-1, NaN, Infinity, '10']) {
    assert.equal(applyHitEvent(init.state, hit(0, { requestedStunMs })).reason, 'INVALID_STUN_MS');
  }
  const huge = applyHitEvent(init.state, hit(0, { requestedStunMs: Number.MAX_VALUE }));
  assert.equal(huge.ok, true);
  assert.equal(huge.appliedStunMs, 180);
  assert.equal(huge.stunUntilMs, 180);
  assertAllFinite(huge);
});

test('stun residual vs newly applied are distinguished', () => {
  const init = createCombatFeelState(0);
  const a = applyHitEvent(init.state, hit(100, { requestedStunMs: 120, eventId: 's1' }));
  assert.equal(a.stunResidualMs, 0);
  assert.equal(a.appliedStunMs, 120);
  assert.equal(a.totalStunRemainingMs, 120);
  assert.equal(a.stunUntilMs, 220);

  // Hit during stun requesting 0: nothing new applied, residual reported,
  // stun end unchanged (previously appliedStunMs wrongly reported residual).
  const b = applyHitEvent(a.state, hit(160, { requestedStunMs: 0, eventId: 's2' }));
  assert.equal(b.stunResidualMs, 60);
  assert.equal(b.appliedStunMs, 0);
  assert.equal(b.totalStunRemainingMs, 60);
  assert.equal(b.stunUntilMs, 220);
  assert.equal(b.stunCapped, false);

  // Overlapping request caps at windowStart+180=280: residual 60 + new 60.
  const c = applyHitEvent(b.state, hit(160, { requestedStunMs: 150, eventId: 's3' }));
  assert.equal(c.stunResidualMs, 60);
  assert.equal(c.appliedStunMs, 60);
  assert.equal(c.totalStunRemainingMs, 120);
  assert.equal(c.stunUntilMs, 280);
  assert.equal(c.stunCapped, true);

  // At exact expiry a fresh window starts.
  const d = applyHitEvent(c.state, hit(280, { requestedStunMs: 120, eventId: 's4' }));
  assert.equal(d.stunResidualMs, 0);
  assert.equal(d.appliedStunMs, 120);
  assert.equal(d.stunWindowStartMs, 280);
  assert.equal(d.stunUntilMs, 400);
});

test('rapid-hit hitstop chain extension is capped, then a new window opens', () => {
  let state = createCombatFeelState(0).state;
  let sawCapped = false;
  // Normal hitstop is 25-35ms, so hits every 20ms keep the chain active.
  for (let t = 0; t < 180; t += 20) {
    const r = applyHitEvent(state, hit(t, { eventId: `chain-${t}`, seed: 7 }));
    assert.equal(r.ok, true, `t=${t}`);
    assert.ok(r.hitstopUntilMs <= 180, `t=${t} until=${r.hitstopUntilMs} exceeds chain cap`);
    assert.equal(r.hitstopWindowStartMs, 0);
    if (r.hitstopCapped) sawCapped = true;
    state = r.state;
  }
  // One more hit inside the capped window: residual remains, extension is 0.
  const inside = applyHitEvent(state, hit(170, { eventId: 'chain-170', seed: 7 }));
  assert.equal(inside.ok, true);
  assert.equal(inside.hitstopUntilMs, 180);
  assert.equal(inside.hitstopExtensionMs, 0);
  assert.equal(inside.hitstopResidualMs, 10);
  assert.equal(inside.hitstopCapped, true);
  state = inside.state;
  assert.equal(sawCapped, true);
  // After the capped chain expires, hitstop can extend again in a new window.
  const after = applyHitEvent(state, hit(180, { eventId: 'chain-after', seed: 7 }));
  assert.equal(after.ok, true);
  assert.equal(after.hitstopWindowStartMs, 180);
  assert.ok(after.hitstopUntilMs > 180 && after.hitstopUntilMs <= 215);
  assert.ok(after.hitstopExtensionMs >= 25);
});

test('single ultimate hitstop is uncapped (110 < chain cap) with residual split', () => {
  const init = createCombatFeelState(100);
  const r = applyHitEvent(init.state, ult(1000));
  assert.equal(r.hitstopMs, 110);
  assert.equal(r.hitstopExtensionMs, 110);
  assert.equal(r.hitstopResidualMs, 0);
  assert.equal(r.hitstopCapped, false);
  assert.equal(r.hitstopUntilMs, 1110);
});

test('getters and throwing proxies fail closed without being invoked', () => {
  let getterCalls = 0;
  const evilEvent = { attackType: 'normal', nowMs: 0 };
  Object.defineProperty(evilEvent, 'baseDamage', {
    enumerable: true,
    get() {
      getterCalls += 1;
      return 100;
    },
  });
  const init = createCombatFeelState(0);
  assert.equal(applyHitEvent(init.state, evilEvent).ok, false);
  assert.equal(getterCalls, 0);

  const evilState = { ...init.state };
  Object.defineProperty(evilState, 'ultimateGauge', {
    enumerable: true,
    get() {
      getterCalls += 1;
      return 100;
    },
  });
  assert.equal(applyHitEvent(evilState, ult()).ok, false);
  assert.equal(getterCalls, 0);

  const proxy = new Proxy({}, {
    getPrototypeOf() {
      throw new Error('trap');
    },
  });
  assert.equal(applyHitEvent(proxy, ult()).ok, false);
  assert.equal(applyHitEvent(init.state, proxy).ok, false);
  // Genuine state still usable after all rejected attempts.
  assert.equal(applyHitEvent(init.state, hit(0)).ok, true);
});

test('unknown fields rejected; seed domain enforced', () => {
  const init = createCombatFeelState(0);
  assert.equal(applyHitEvent(init.state, hit(0, { bonusDamage: 5 })).ok, false);
  assert.equal(applyHitEvent({ ...init.state, extra: 1 }, hit(0)).ok, false);
  for (const seed of [NaN, Infinity, '1', {}, null]) {
    assert.equal(applyHitEvent(init.state, hit(0, { seed })).reason, 'INVALID_SEED', String(seed));
    assert.equal(computeHitstopMs('normal', seed).reason, 'INVALID_SEED');
  }
  assert.throws(() => createSeededRng(NaN), TypeError);
  assert.throws(() => createSeededRng(Infinity), TypeError);
  assert.equal(applyHitEvent(init.state, hit(0, { seed: -12345 })).ok, true);
});

test('shake/bounce finite domains: huge direction normalizes, elapsed bounded', () => {
  const huge = sampleDirectionalShake({
    attackType: 'crit',
    dirX: Number.MAX_VALUE,
    dirY: Number.MAX_VALUE,
    elapsedMs: 0,
  });
  assert.equal(huge.ok, true);
  assertAllFinite(huge);
  assert.ok(Math.abs(huge.offsetX - huge.offsetY) < 0.0001);
  assert.ok(huge.amplitude > 0);

  for (const elapsedMs of [-1, NaN, Infinity, HITFEEL_LIMITS.maxElapsedMs + 1]) {
    assert.equal(sampleDirectionalShake({ attackType: 'normal', elapsedMs }).ok, false);
    assert.equal(sampleCritBounceScale(elapsedMs).ok, false);
  }
  assert.equal(sampleCritBounceScale(HITFEEL_LIMITS.maxElapsedMs).scale, 1.0);
  assert.equal(sampleDirectionalShake(null).ok, false);
});

test('receipts chain revisions, states/results frozen, inputs not mutated', () => {
  const init = createCombatFeelState(10);
  const event = Object.freeze(hit(50, { eventId: 'r1', requestedStunMs: 30 }));
  const a = applyHitEvent(init.state, event);
  assert.equal(a.ok, true);
  assert.equal(a.receipt.chainId, init.state.chainId);
  assert.equal(a.receipt.previousStateReceiptId, init.state.stateReceiptId);
  assert.equal(a.receipt.receiptId, a.state.stateReceiptId);
  assert.equal(a.state.revision, 1);
  assert.equal(a.state.lastEventMs, 50);
  assert.ok(Object.isFrozen(a));
  assert.ok(Object.isFrozen(a.state));
  assert.ok(Object.isFrozen(a.receipt));
  assert.equal(init.state.ultimateGauge, 10);
  assert.equal(init.state.revision, 0);
});

test('legacy v1.0.0-shaped state (no receipt) is rejected, not trusted', () => {
  const legacy = {
    specId: SPEC_ID,
    moduleVersion: '1.0.0',
    ultimateGauge: 100,
    whiteFlashUntilMs: 0,
    stunUntilMs: 0,
    stunWindowStartMs: 0,
    hitstopUntilMs: 0,
  };
  const r = applyHitEvent(legacy, ult());
  assert.equal(r.ok, false);
  assertAllFinite(r);
});


// --- DOT 8090573428: Proxy-trap reentrancy ----------------------------------
test('DOT: Proxy ownKeys trap nested ultimate cannot double-spend gauge', () => {
  const s = createCombatFeelState(100).state;
  const ultimateEvent = { attackType: 'ultimate', nowMs: 1000, baseDamage: 300, eventId: 'outer' };
  let nested = null;
  const proxied = new Proxy(ultimateEvent, {
    ownKeys(target) {
      if (nested === null) {
        nested = applyHitEvent(s, { ...ultimateEvent, eventId: 'inner' });
      }
      return Reflect.ownKeys(target);
    },
  });
  const outer = applyHitEvent(s, proxied);
  assert.equal(nested.ok, false);
  assert.equal(nested.reason, 'REENTRANT_CALL');
  assert.equal(outer.ok, true);
  assert.equal(outer.verified, false);
  assert.equal(outer.applied, false);
  assert.equal(outer.state.ultimateGauge, 0);
  assert.equal(outer.state.revision, 1);
  assert.equal(outer.receiptId, `${s.chainId}:state:1`);
  // Exactly one ultimate was issued from the snapshot.
  assert.equal(applyHitEvent(s, ult(2000, { eventId: 'third' })).reason, 'STALE_STATE_SNAPSHOT');
  assert.equal(applyHitEvent(outer.state, ult(2000, { eventId: 'inner' })).reason, 'INSUFFICIENT_ULTIMATE_GAUGE');
});

test('DOT: disposeCombatFeelChain removes registry entry', () => {
  const s = createCombatFeelState(100).state;
  assert.equal(disposeCombatFeelChain(s).ok, true);
  const r = applyHitEvent(s, ult(0, { eventId: 'after-dispose' }));
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'UNISSUED_STATE');
});
