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
  assert.deepEqual(BP.HIT_MODES, ['single', 'sustained', 'multi_hit']);
});

test('full compatibility with act2_monster_ai_fsm_gemini archetypes & pattern fields (not ID-only)', () => {
  for (const id of Object.keys(BP.BOSS_PATTERN_CATALOG)) {
    const bp = BP.getBossPatternCatalog(id);
    const ai = AI.ACT2_ARCHETYPES[id];
    assert.ok(ai, `Missing AI archetype ${id}`);
    assert.equal(bp.archetypeId, ai.id);
    assert.equal(bp.tier, ai.tier);
    assert.deepEqual(bp.phaseThresholds, ai.phaseThresholds);
    assert.equal(bp.enrageSpeedMul, ai.enrageSpeedMul);
    assert.equal(bp.enrageDamageMul, ai.enrageDamageMul);

    const aiPatternsById = new Map(ai.patterns.map((p) => [p.id, p]));
    for (const pt of bp.patterns) {
      const ap = aiPatternsById.get(pt.id);
      assert.ok(ap, `Pattern ${pt.id} missing in AI ${id}`);
      assert.equal(pt.baseDamage, ap.damage, `${id}.${pt.id}.baseDamage/damage`);
      assert.equal(pt.range, ap.range, `${id}.${pt.id}.range`);
      assert.equal(pt.weight, ap.weight, `${id}.${pt.id}.weight`);
      assert.equal(pt.minPhase, ap.minPhase ?? 1, `${id}.${pt.id}.minPhase`);
      assert.equal(pt.telegraphShape, ap.telegraph, `${id}.${pt.id}.telegraphShape/telegraph`);
    }

    // FSM은 아키타입 단위 timing(spec.windupSec/attackSec/recoverSec/cooldownSec)을 쓴다.
    // 대표(첫) 패턴은 FSM 기본 windup/recover/cooldown과 정확히 맞물리고, activeSec은 FSM attackSec 이하이며,
    // 모든 패턴은 FSM windup/cooldown 이상으로만 길어진다(per-pattern 세부 변주).
    const primary = bp.patterns[0];
    assert.equal(primary.windupSec, ai.windupSec, `${id} primary windup vs FSM`);
    assert.equal(primary.recoverSec, ai.recoverSec, `${id} primary recover vs FSM`);
    assert.equal(primary.cooldownSec, ai.cooldownSec, `${id} primary cooldown vs FSM`);
    assert.ok(primary.activeSec <= ai.attackSec, `${id} primary activeSec exceeds FSM attackSec`);
    for (const pt of bp.patterns) {
      assert.ok(pt.windupSec >= ai.windupSec, `${id}.${pt.id} windup below FSM base`);
      assert.ok(pt.cooldownSec >= ai.cooldownSec, `${id}.${pt.id} cooldown below FSM base`);
      assert.ok(pt.activeSec > 0 && pt.activeSec <= 0.6, `${id}.${pt.id} activeSec out of band`);
    }
  }
});

test('all boss patterns satisfy telegraph/dodge timing & hit-mode iFrame contract', () => {
  for (const id of Object.keys(BP.BOSS_PATTERN_CATALOG)) {
    const bp = BP.getBossPatternCatalog(id);
    for (const pt of bp.patterns) {
      const check = BP.validatePatternTimingContract(pt);
      assert.equal(check.ok, true, `${id}.${pt.id} failed timing contract: ${check.errors.join(', ')}`);
      assert.ok(BP.HIT_MODES.includes(pt.hitMode));
      const schedule = BP.getPatternHitSchedule(pt);
      if (pt.hitMode === 'single') {
        assert.equal(schedule.hits.length, 1);
        assert.equal(schedule.hits[0], pt.windupSec);
      } else if (pt.hitMode === 'sustained') {
        assert.equal(schedule.hits, null);
        assert.equal(schedule.activeIntervalEndSec, Math.round((pt.windupSec + pt.activeSec) * 1e6) / 1e6);
        assert.ok(pt.playerIFrameMinSec >= pt.activeSec);
      } else {
        assert.ok(Number.isSafeInteger(pt.hitCount) && pt.hitCount >= 2);
        assert.equal(schedule.hits.length, pt.hitCount);
        assert.equal(schedule.hits[0], pt.windupSec);
        assert.equal(schedule.hits[schedule.hits.length - 1], Math.round((pt.windupSec + pt.activeSec) * 1e6) / 1e6);
        assert.ok(pt.playerIFrameMinSec >= pt.activeSec);
      }
    }
  }
});

test('validatePatternTimingContract rejects missing hitMode and iFrame below hit-mode span', () => {
  const base = {
    windupSec: 0.8,
    activeSec: 0.5,
    recoverSec: 0.8,
    cooldownSec: 3.0,
    dodgeWindowStartSec: 0.3,
    dodgeWindowEndSec: 0.8,
    playerIFrameMinSec: 0.5,
  };
  const noHitMode = BP.validatePatternTimingContract({ ...base });
  assert.equal(noHitMode.ok, false);
  assert.ok(noHitMode.errors.some((e) => e.includes('hitMode')));

  const shortIFrame = BP.validatePatternTimingContract({ ...base, hitMode: 'sustained', playerIFrameMinSec: 0.2 });
  assert.equal(shortIFrame.ok, false);
  assert.ok(shortIFrame.errors.some((e) => e.includes('protection span')));

  const badMulti = BP.validatePatternTimingContract({ ...base, hitMode: 'multi_hit', playerIFrameMinSec: 0.5 });
  assert.equal(badMulti.ok, false);
  assert.ok(badMulti.errors.some((e) => e.includes('hitCount')));

  const badSingleCount = BP.validatePatternTimingContract({ ...base, hitMode: 'single', playerIFrameMinSec: 0.22, hitCount: 3 });
  assert.equal(badSingleCount.ok, false);
  assert.ok(badSingleCount.errors.some((e) => e.includes('hitCount')));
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

test('DOT counterexample: iFrame <= 0 can never be PERFECT_DODGE/EVADED', () => {
  const pt = BP.getBossPatternCatalog('deep_tide_mother').patterns[0]; // tidal_sweep single, windup .85
  const zero = BP.evaluateDodgeOutcome({ pattern: pt, dodgeStartOffsetSec: 0.78, iFrameDurationSec: 0 });
  assert.equal(zero.evaded, false);
  assert.notEqual(zero.outcome, 'PERFECT_DODGE');
  assert.notEqual(zero.outcome, 'EVADED');
  assert.equal(zero.outcome, 'HIT');
  assert.equal(zero.iFrameMeetsMin, false);
  assert.equal(zero.reason, 'iFrame_below_minimum_contract');

  // 음수 iFrame 은 입력 자체를 거부한다.
  assert.throws(() => BP.evaluateDodgeOutcome({ pattern: pt, dodgeStartOffsetSec: 0.78, iFrameDurationSec: -0.1 }), RangeError);
});

test('DOT counterexample: iFrame must cover the actual hit instant (0.45 + 0.25 = 0.70 < windup 0.85)', () => {
  const pt = BP.getBossPatternCatalog('deep_tide_mother').patterns[0]; // tidal_sweep
  const miss = BP.evaluateDodgeOutcome({ pattern: pt, dodgeStartOffsetSec: 0.45, iFrameDurationSec: 0.25 });
  assert.equal(miss.outcome, 'HIT');
  assert.equal(miss.evaded, false);
  assert.equal(miss.iFrameMeetsMin, true);
  assert.equal(miss.iFrameCoversHits, false);
  assert.equal(miss.reason, 'iFrame_does_not_cover_hit_window');

  // 같은 .78 시작은 windup .85를 덮는다(.78..1.03) → 정상 회피.
  const cover = BP.evaluateDodgeOutcome({ pattern: pt, dodgeStartOffsetSec: 0.78, iFrameDurationSec: 0.25 });
  assert.equal(cover.outcome, 'PERFECT_DODGE');
  assert.equal(cover.evaded, true);
  assert.equal(cover.protectedBy, 'iframe');
  assert.equal(cover.iFrameCoversHits, true);

  // 최소 계약(playerIFrameMinSec .22) 미만 iFrame(.1)은 피격 순간을 덮어도 회피 불가.
  const belowMin = BP.evaluateDodgeOutcome({ pattern: pt, dodgeStartOffsetSec: 0.78, iFrameDurationSec: 0.1 });
  assert.equal(belowMin.outcome, 'HIT');
  assert.equal(belowMin.evaded, false);
  assert.equal(belowMin.reason, 'iFrame_below_minimum_contract');

  assert.equal(BP.evaluateDodgeOutcome({ pattern: pt, dodgeStartOffsetSec: 0.1, iFrameDurationSec: 0.2 }).outcome, 'EARLY');
  assert.equal(BP.evaluateDodgeOutcome({ pattern: pt, dodgeStartOffsetSec: 1.1, iFrameDurationSec: 0.2 }).outcome, 'LATE');
});

test('active interval contract: sustained & multi_hit patterns require full-span coverage', () => {
  // sustained: abyssal_surge windup 1.25, active .45 → [1.25, 1.70], iFrameMin .45
  const surge = BP.getBossPatternCatalog('deep_tide_mother').patterns[2];
  const partial = BP.evaluateDodgeOutcome({ pattern: surge, dodgeStartOffsetSec: 0.8, iFrameDurationSec: 0.45 });
  assert.equal(partial.outcome, 'HIT');
  assert.equal(partial.evaded, false);
  assert.equal(partial.iFrameCoversHits, false);
  const full = BP.evaluateDodgeOutcome({ pattern: surge, dodgeStartOffsetSec: 1.25, iFrameDurationSec: 0.45 });
  assert.equal(full.outcome, 'PERFECT_DODGE');
  assert.equal(full.evaded, true);
  assert.equal(full.iFrameCoversHits, true);

  // multi_hit: barnacle_volley hits [.95, 1.15, 1.35], iFrameMin .4
  const volley = BP.getBossPatternCatalog('deep_tide_mother').patterns[1];
  const sched = BP.getPatternHitSchedule(volley);
  assert.deepEqual(sched.hits, [0.95, 1.15, 1.35]);
  const missLast = BP.evaluateDodgeOutcome({ pattern: volley, dodgeStartOffsetSec: 0.9, iFrameDurationSec: 0.4 }); // .9..1.3 misses 1.35
  assert.equal(missLast.outcome, 'HIT');
  assert.equal(missLast.evaded, false);
  const allHits = BP.evaluateDodgeOutcome({ pattern: volley, dodgeStartOffsetSec: 0.95, iFrameDurationSec: 0.4 }); // .95..1.35
  assert.equal(allHits.outcome, 'PERFECT_DODGE');
  assert.equal(allHits.evaded, true);
  assert.equal(allHits.iFrameCoversHits, true);
});

test('positional evade is separated from iFrame protection', () => {
  const pt = BP.getBossPatternCatalog('deep_tide_mother').patterns[0];
  const pos = BP.evaluateDodgeOutcome({ pattern: pt, dodgeStartOffsetSec: 0.78, iFrameDurationSec: 0, positionSafe: true });
  assert.equal(pos.outcome, 'POSITION_EVADED');
  assert.equal(pos.evaded, true);
  assert.equal(pos.protectedBy, 'position');
  assert.equal(pos.iFrameProtected, false);
  assert.notEqual(pos.outcome, 'PERFECT_DODGE');
  assert.notEqual(pos.outcome, 'EVADED');
  assert.throws(() => BP.evaluateDodgeOutcome({ pattern: pt, dodgeStartOffsetSec: 0.5, iFrameDurationSec: 0.3, positionSafe: 'yes' }), RangeError);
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

test('DOT counterexample: computePatternDamageInput rejects higher-phase pattern in earlier phase', () => {
  // phase 1인데 phase 3 기술(drowned_requiem) 호출 → 명시적 거부
  assert.throws(
    () => BP.computePatternDamageInput({ archetypeId: 'fallen_archbishop', patternId: 'drowned_requiem', hpRatio: 1 }),
    RangeError,
  );
  assert.throws(
    () => BP.computePatternDamageInput({ archetypeId: 'fallen_archbishop', patternId: 'salt_condemn', hpRatio: 0.9 }),
    RangeError,
  );
  assert.throws(
    () => BP.computePatternDamageInput({ archetypeId: 'deep_tide_mother', patternId: 'abyssal_surge', hpRatio: 0.95 }),
    RangeError,
  );
  // 같은 기술도 phase 3에서는 허용
  const allowed = BP.computePatternDamageInput({ archetypeId: 'fallen_archbishop', patternId: 'drowned_requiem', hpRatio: 0.2 });
  assert.equal(allowed.phase, 3);
  assert.equal(allowed.isEnraged, true);
  assert.equal(allowed.baseDamage, Math.round(96 * 1.4 * 100) / 100);

  // 선택 입력(distance/cooldowns)이 함께 오면 사거리·쿨다운 계약도 거부
  assert.throws(
    () => BP.computePatternDamageInput({ archetypeId: 'fallen_archbishop', patternId: 'ashen_censer', hpRatio: 0.9, distance: 9.0 }),
    RangeError,
  );
  assert.throws(
    () => BP.computePatternDamageInput({ archetypeId: 'fallen_archbishop', patternId: 'ashen_censer', hpRatio: 0.9, cooldowns: { ashen_censer: 1.0 } }),
    RangeError,
  );
  const ready = BP.computePatternDamageInput({
    archetypeId: 'fallen_archbishop',
    patternId: 'ashen_censer',
    hpRatio: 0.9,
    distance: 3.0,
    cooldowns: { ashen_censer: 0 },
  });
  assert.equal(ready.patternId, 'ashen_censer');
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
