import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MODULE_VERSION,
  MAX_EMBER_BUDGET_LOW,
  MAX_EMBER_BUDGET_HIGH,
  RARITY_IDS,
  BOWSTRING_FX_POLICY,
  getBowstringPolicy,
  evaluateBowstringDraw,
  setDraw,
} from '../bowstring_fx_policy_v1.js';

// BW-01 정본 팔레트 (act1_combat.js RARITY / bowstring-preview.html expectedPalette)
const CANON_PALETTE = Object.freeze({
  common: '#6B6B6B',
  uncommon: '#C29B61',
  rare: '#3B82F6',
  epic: '#A855F7',
  set: '#10D97E',
  legendary: '#F5C542',
  unique: '#FF6D1A',
  mythic: '#E53935',
});

function revoked(target = {}) {
  const r = Proxy.revocable(target, {});
  r.revoke();
  return r.proxy;
}

function assertFailClosed(name, fn, expectedError) {
  let result;
  assert.doesNotThrow(() => { result = fn(); }, `${name}: must not throw`);
  assert.equal(result.ok, false, `${name}: must fail closed`);
  assert.equal(typeof result.error, 'string', `${name}: typed error`);
  if (expectedError) assert.equal(result.error, expectedError, name);
}

test('bow counter: version 1.1.0 + BW-01 canonical palette on every surface', () => {
  assert.equal(MODULE_VERSION, '1.1.0');
  assert.deepEqual([...RARITY_IDS], Object.keys(CANON_PALETTE));
  for (const [rarityId, colorHex] of Object.entries(CANON_PALETTE)) {
    assert.equal(BOWSTRING_FX_POLICY[rarityId].colorHex, colorHex, rarityId);
    assert.equal(getBowstringPolicy(rarityId).policy.colorHex, colorHex, rarityId);
    assert.equal(evaluateBowstringDraw({ rarityId, draw: 1 }).colorHex, colorHex, rarityId);
    assert.equal(setDraw(rarityId, 1).colorHex, colorHex, rarityId);
    assert.equal(setDraw(rarityId, 0, { qualityTier: 'low' }).colorHex, colorHex, rarityId);
  }
});

test('bow counter: revoked Proxy at every entry boundary fails closed, never throws', () => {
  // Top-level containers (object / array / function targets)
  for (const target of [{}, [], () => {}]) {
    assertFailClosed('evaluate revoked input', () => evaluateBowstringDraw(revoked(target)), 'INVALID_INPUT');
    assertFailClosed('setDraw revoked opts', () => setDraw('mythic', 1, revoked(target)), 'INVALID_OPTIONS');
  }
  // Scalar arguments
  for (const target of [{}, [], () => {}]) {
    assertFailClosed('getBowstringPolicy revoked rarityId', () => getBowstringPolicy(revoked(target)), 'INVALID_RARITY_ID');
    assertFailClosed('setDraw revoked rarityId', () => setDraw(revoked(target), 1), 'INVALID_RARITY_ID');
    assertFailClosed('setDraw revoked draw', () => setDraw('mythic', revoked(target)), 'INVALID_DRAW_RATIO');
  }
  // Field values inside a plain input / opts object
  assertFailClosed('input.rarityId revoked', () => evaluateBowstringDraw({ rarityId: revoked(), draw: 1 }), 'INVALID_RARITY_ID');
  assertFailClosed('input.draw revoked', () => evaluateBowstringDraw({ rarityId: 'mythic', draw: revoked() }), 'INVALID_DRAW_RATIO');
  assertFailClosed('input.qualityTier revoked', () => evaluateBowstringDraw({ rarityId: 'mythic', draw: 1, qualityTier: revoked() }), 'INVALID_QUALITY_TIER');
  assertFailClosed('input.elapsedSec revoked', () => evaluateBowstringDraw({ rarityId: 'mythic', draw: 1, elapsedSec: revoked() }), 'INVALID_ELAPSED_SEC');
  assertFailClosed('opts.qualityTier revoked', () => setDraw('mythic', 1, { qualityTier: revoked() }), 'INVALID_QUALITY_TIER');
  assertFailClosed('opts.elapsedSec revoked', () => setDraw('mythic', 1, { elapsedSec: revoked() }), 'INVALID_ELAPSED_SEC');
  // Revoked only after the plain-object check has passed (self-revoking traps)
  const selfRevokingInput = (() => {
    const r = Proxy.revocable({ rarityId: 'mythic', draw: 1 }, {
      getPrototypeOf(t) { r.revoke(); return Object.getPrototypeOf(t); },
    });
    return r.proxy;
  })();
  assertFailClosed('input revoked mid-check', () => evaluateBowstringDraw(selfRevokingInput), 'PROXY_OR_TRAP_ERROR');
  const selfRevokingOpts = (() => {
    const r = Proxy.revocable({ qualityTier: 'low' }, {
      getPrototypeOf(t) { r.revoke(); return Object.getPrototypeOf(t); },
    });
    return r.proxy;
  })();
  assertFailClosed('opts revoked mid-check', () => setDraw('mythic', 1, selfRevokingOpts), 'PROXY_OR_TRAP_ERROR');
  // Throwing traps on the same boundaries
  const trapThrow = () => new Proxy({}, { getPrototypeOf() { throw new Error('boom'); } });
  assertFailClosed('evaluate trap-throw input', () => evaluateBowstringDraw(trapThrow()), 'INVALID_INPUT');
  assertFailClosed('setDraw trap-throw opts', () => setDraw('mythic', 1, trapThrow()), 'INVALID_OPTIONS');
  const descThrow = () => new Proxy({ rarityId: 'mythic', draw: 1 }, {
    getOwnPropertyDescriptor() { throw new Error('boom'); },
  });
  assertFailClosed('evaluate descriptor-throw input', () => evaluateBowstringDraw(descThrow()), 'PROXY_OR_TRAP_ERROR');
});

test('bow counter: accessor getters on every field are never invoked', () => {
  let hits = 0;
  const evil = (fields) => {
    const obj = { ...fields };
    for (const key of Object.keys(fields)) {
      const value = fields[key];
      Object.defineProperty(obj, key, { enumerable: true, get() { hits++; return value; } });
    }
    return obj;
  };
  assertFailClosed('input getters', () => evaluateBowstringDraw(evil({ rarityId: 'mythic', draw: 1 })), 'ACCESSOR_PROPERTY_FORBIDDEN');
  assertFailClosed('input quality/elapsed getters', () => evaluateBowstringDraw(evil({ qualityTier: 'low', elapsedSec: 0 })), 'ACCESSOR_PROPERTY_FORBIDDEN');
  assertFailClosed('opts getters', () => setDraw('mythic', 1, evil({ qualityTier: 'low', elapsedSec: 0 })), 'ACCESSOR_PROPERTY_FORBIDDEN');
  assert.equal(hits, 0);
});

test('bow counter: glowIntensity clamped to policy max (peak flicker, full sweep)', () => {
  for (const rarityId of RARITY_IDS) {
    const policy = BOWSTRING_FX_POLICY[rarityId];
    // Peak positive flicker: sin(elapsed * Hz * 2PI) = 1 at elapsed = 1 / (4 * Hz)
    if (policy.glowEnabled) {
      const peak = setDraw(rarityId, 1, { elapsedSec: 1 / (4 * policy.flameFrequencyHz) });
      assert.equal(peak.flameFlicker, 0.08, rarityId);
      assert.equal(peak.glowIntensity, policy.maxGlowIntensity, `${rarityId} peak must clamp to max`);
      const peakLow = setDraw(rarityId, 1, { qualityTier: 'low', elapsedSec: 1 / (4 * policy.flameFrequencyHz) });
      assert.equal(peakLow.glowIntensity, policy.maxGlowIntensity, `${rarityId} low peak must clamp to max`);
    }
    for (let draw = 0; draw <= 1.0001; draw += 0.01) {
      for (const elapsedSec of [0, 0.013, 0.0333, 0.1, 0.37, 1, 12.5]) {
        for (const qualityTier of ['low', 'high']) {
          const r = setDraw(rarityId, Math.min(1, draw), { qualityTier, elapsedSec });
          assert.equal(r.ok, true);
          assert.ok(r.glowIntensity >= 0, `${rarityId} glow >= 0`);
          assert.ok(
            r.glowIntensity <= policy.maxGlowIntensity,
            `${rarityId} draw=${draw} t=${elapsedSec} ${qualityTier}: ${r.glowIntensity} <= ${policy.maxGlowIntensity}`,
          );
        }
      }
    }
  }
});

test('bow counter: low perf guard caps embers at every rarity/draw; high budget intact', () => {
  assert.equal(MAX_EMBER_BUDGET_LOW, 6);
  assert.equal(MAX_EMBER_BUDGET_HIGH, 24);
  for (const rarityId of RARITY_IDS) {
    const policy = BOWSTRING_FX_POLICY[rarityId];
    for (let draw = 0; draw <= 1.0001; draw += 0.01) {
      const d = Math.min(1, draw);
      const target = policy.glowEnabled ? Math.round(policy.emberCount * (0.35 + 0.65 * d)) : 0;
      const low = setDraw(rarityId, d, { qualityTier: 'low' });
      assert.ok(low.activeEmbers <= MAX_EMBER_BUDGET_LOW, `${rarityId} low draw=${d}`);
      assert.equal(low.activeEmbers, Math.min(MAX_EMBER_BUDGET_LOW, target), `${rarityId} low draw=${d}`);
      assert.equal(low.perfGuardApplied, target > MAX_EMBER_BUDGET_LOW, `${rarityId} low draw=${d}`);
      const high = setDraw(rarityId, d, { qualityTier: 'high' });
      assert.ok(high.activeEmbers <= MAX_EMBER_BUDGET_HIGH, `${rarityId} high draw=${d}`);
      assert.equal(high.activeEmbers, Math.min(MAX_EMBER_BUDGET_HIGH, target), `${rarityId} high draw=${d}`);
      assert.equal(high.perfGuardApplied, target > MAX_EMBER_BUDGET_HIGH, `${rarityId} high draw=${d}`);
    }
  }
  // Pinned spot checks, incl. BW-03: mythic low is guarded even at draw 0
  assert.deepEqual(
    (({ activeEmbers, perfGuardApplied }) => ({ activeEmbers, perfGuardApplied }))(setDraw('mythic', 0, { qualityTier: 'low' })),
    { activeEmbers: 6, perfGuardApplied: true },
  );
  assert.equal(setDraw('mythic', 1, { qualityTier: 'low' }).activeEmbers, 6);
  assert.equal(setDraw('legendary', 1, { qualityTier: 'low' }).perfGuardApplied, true);
  assert.equal(setDraw('unique', 1, { qualityTier: 'low' }).perfGuardApplied, true);
  assert.equal(setDraw('set', 1, { qualityTier: 'low' }).perfGuardApplied, false);
  assert.equal(setDraw('mythic', 1, { qualityTier: 'high' }).activeEmbers, 20);
  assert.equal(setDraw('mythic', 1, { qualityTier: 'high' }).perfGuardApplied, false);
});
