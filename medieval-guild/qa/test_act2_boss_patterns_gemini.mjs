import assert from 'node:assert/strict';
import * as AI from '../src/rpg/act2_monster_ai_fsm_gemini.js';
import * as DMG from '../src/rpg/act2_combat_damage_gemini.js';
import * as BP from '../src/rpg/act2_boss_patterns_gemini.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
}

test('metadata contract', () => {
  assert.equal(BP.MODULE_ID, 'act2_boss_patterns_gemini');
  assert.equal(BP.BLOCK_META.kind, 'pure');
  assert.deepEqual(BP.BLOCK_META.deps, []);
  assert.equal(Object.isFrozen(BP.BOSS_PATTERN_CATALOG), true);
});

test('full compatibility with act2_monster_ai_fsm_gemini archetypes & pattern IDs', () => {
  for (const id of Object.keys(BP.BOSS_PATTERN_CATALOG)) {
    const bp = BP.getBossPatternCatalog(id);
    const ai = AI.ACT2_ARCHETYPES[id];
    assert.ok(ai, `Missing AI archetype ${id}`);
    assert.deepEqual(bp.phaseThresholds, ai.phaseThresholds);
    assert.equal(bp.enrageDamageMul, ai.enrageDamageMul);
    const aiPatternIds = new Set(ai.patterns.map((p) => p.id));
    for (const pt of bp.patterns) {
      assert.equal(aiPatternIds.has(pt.id), true, `Pattern ${pt.id} missing in AI ${id}`);
    }
  }
});

test('all boss patterns satisfy telegraph/dodge timing contract', () => {
  for (const id of Object.keys(BP.BOSS_PATTERN_CATALOG)) {
    const bp = BP.getBossPatternCatalog(id);
    for (const pt of bp.patterns) {
      const check = BP.validatePatternTimingContract(pt);
      assert.equal(check.ok, true, `${id}.${pt.id} failed timing contract: ${check.errors.join(', ')}`);
    }
  }
});

test('phase resolution matches thresholds', () => {
  assert.equal(BP.resolveBossPhase('deep_tide_mother', 1.0), 1);
  assert.equal(BP.resolveBossPhase('deep_tide_mother', 0.7), 2);
  assert.equal(BP.resolveBossPhase('deep_tide_mother', 0.35), 3);
  assert.equal(BP.resolveBossPhase('fallen_archbishop', 0.9), 1);
  assert.equal(BP.resolveBossPhase('fallen_archbishop', 0.65), 2);
  assert.equal(BP.resolveBossPhase('fallen_archbishop', 0.3), 3);
});

test('deterministic seeded pattern pick respects phase, range, and cooldown', () => {
  const r1 = BP.pickNextBossPattern({
    archetypeId: 'fallen_archbishop',
    hpRatio: 0.25,
    distance: 4.0,
    cooldowns: { ashen_censer: 1.5, salt_condemn: 2.0 },
    seed: 99,
  });
  const r2 = BP.pickNextBossPattern({
    archetypeId: 'fallen_archbishop',
    hpRatio: 0.25,
    distance: 4.0,
    cooldowns: { ashen_censer: 1.5, salt_condemn: 2.0 },
    seed: 99,
  });
  assert.equal(r1.ok, true);
  assert.equal(r1.phase, 3);
  assert.equal(r1.pattern.id, 'drowned_requiem');
  assert.deepEqual(r1, r2);

  const phase1Blocked = BP.pickNextBossPattern({
    archetypeId: 'fallen_archbishop',
    hpRatio: 0.95,
    distance: 10.0,
    cooldowns: {},
    seed: 1,
  });
  assert.equal(phase1Blocked.ok, false);
  assert.equal(phase1Blocked.reason, 'no_ready_pattern');
});

test('dodge outcome evaluation', () => {
  const pt = BP.getBossPatternCatalog('deep_tide_mother').patterns[0]; // windup 0.85, win [0.4, 0.85]
  assert.equal(BP.evaluateDodgeOutcome({ pattern: pt, dodgeStartOffsetSec: 0.78, iFrameDurationSec: 0.25 }).outcome, 'PERFECT_DODGE');
  assert.equal(BP.evaluateDodgeOutcome({ pattern: pt, dodgeStartOffsetSec: 0.45, iFrameDurationSec: 0.25 }).outcome, 'EVADED');
  assert.equal(BP.evaluateDodgeOutcome({ pattern: pt, dodgeStartOffsetSec: 0.1, iFrameDurationSec: 0.2 }).outcome, 'EARLY');
  assert.equal(BP.evaluateDodgeOutcome({ pattern: pt, dodgeStartOffsetSec: 1.1, iFrameDurationSec: 0.2 }).outcome, 'LATE');
});

test('computePatternDamageInput integrates directly with act2_combat_damage_gemini', () => {
  const payload = BP.computePatternDamageInput({
    archetypeId: 'deep_tide_mother',
    patternId: 'abyssal_surge',
    hpRatio: 0.5,
  });
  assert.equal(payload.isEnraged, true);
  assert.ok(payload.baseDamage > 84);
  const dmg = DMG.calculateDamage({
    baseDamage: payload.baseDamage,
    damageType: payload.damageType,
    armor: 50,
    resistance: 15,
    armorPenPct: payload.armorPenPct,
    isCrit: false,
    seed: 7,
  });
  assert.ok(typeof dmg === 'object' && dmg !== null);
});

test('reject invalid / null / getter / out-of-range inputs', () => {
  assert.throws(() => BP.getBossPatternCatalog('unknown_boss'), RangeError);
  assert.throws(() => BP.resolveBossPhase('deep_tide_mother', 1.5), RangeError);
  assert.throws(() => BP.resolveBossPhase('deep_tide_mother', NaN), RangeError);
  assert.throws(() => BP.pickNextBossPattern(null), RangeError);
  assert.throws(() => BP.evaluateDodgeOutcome({ pattern: null, dodgeStartOffsetSec: 0.5, iFrameDurationSec: 0.2 }), RangeError);

  let getterCalls = 0;
  const trap = {
    get archetypeId() {
      getterCalls++;
      return 'deep_tide_mother';
    },
    hpRatio: 0.5,
    distance: 3,
  };
  assert.throws(() => BP.pickNextBossPattern(trap), RangeError);
  assert.equal(getterCalls, 0);

  const badTiming = BP.validatePatternTimingContract({
    windupSec: 0.2,
    activeSec: 0.2,
    recoverSec: 0.1,
    cooldownSec: 0,
    dodgeWindowStartSec: 0.1,
    dodgeWindowEndSec: 0.15,
    playerIFrameMinSec: 0.1,
  });
  assert.equal(badTiming.ok, false);
  assert.ok(badTiming.errors.length >= 4);
});

console.log(`ALL PASS: ${passed}/${passed} tests (${BP.MODULE_ID} v${BP.MODULE_VERSION})`);
