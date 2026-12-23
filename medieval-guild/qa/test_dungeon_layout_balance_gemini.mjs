import assert from 'node:assert/strict';
import * as LAYOUT from '../src/dungeon/dungeon_layout_v90.js';
import * as BAL from '../src/dungeon/dungeon_layout_balance_gemini.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
}

const round2 = (v) => Math.round(v * 100) / 100;
const round3 = (v) => Math.round(v * 1000) / 1000;

test('metadata contract', () => {
  assert.equal(BAL.MODULE_ID, 'dungeon_layout_balance_gemini');
  assert.equal(BAL.BLOCK_META.kind, 'pure');
  assert.deepEqual(BAL.BLOCK_META.deps, []);
  assert.equal(Object.isFrozen(BAL.BLOCK_META), true);
  assert.equal(Object.isFrozen(BAL.ENEMY_REWARD_TABLE), true);
  assert.equal(Object.isFrozen(BAL.LEGACY_FLOOR3_SPAWN_COUNTS), true);
  assert.equal(BAL.MAX_SPAWNS, 500);
});

test('seeded RNG determinism', () => {
  const a = BAL.createSeededRng(42);
  const b = BAL.createSeededRng(42);
  for (let i = 0; i < 20; i++) {
    assert.equal(a(), b());
  }
});

test('floor 1/2/3 real layout simulation', () => {
  const all = BAL.simulateAllFloors(LAYOUT.getFloorLayout);
  assert.equal(all.floors.length, 3);
  const [f1, f2, f3] = all.floors;

  assert.equal(f1.totalSpawns, 18);
  assert.equal(f2.totalSpawns, 24);
  assert.equal(f3.totalSpawns, 22);
  assert.equal(f3.nonBossMobCount, 21);
  assert.equal(f3.bossMobCount, 1);
  assert.equal(f3.bossXp, 680);
  assert.equal(f3.hasBossArena, true);
  assert.equal(f3.expectedXp, 2067);
  assert.equal(f3.aggroMetric, 'connected_component_upper_bound');

  for (const f of all.floors) {
    assert.ok(f.expectedXp > 0);
    assert.ok(f.expectedSilverAvg > 0);
    assert.ok(f.expectedDrops > 0);
    assert.ok(f.aggroClusters >= 1);
    assert.ok(f.maxSimultaneousAggro >= 1);
    assert.ok(f.estimatedClearSec > 0);
    assert.ok(Number.isFinite(f.remainingPotionsBeforeBoss));
    assert.equal(Object.isFrozen(f), true);
  }
});

test('legacy floor 3 baseline matches v89 actual composition (11 spawns)', () => {
  const legacy = BAL.computeLegacyFloor3Baseline();
  assert.equal(legacy.totalSpawns, 11);
  assert.equal(legacy.nonBossMobCount, 10);
  assert.equal(legacy.nonBossXp, 671);
  assert.equal(legacy.nonBossSilverAvg, 273);
  assert.equal(legacy.nonBossDrops, 3.92);
  assert.equal(legacy.bossXp, 680);
  assert.equal(legacy.bossSilverAvg, 340);
  assert.equal(legacy.bossDrops, 1);
  assert.equal(legacy.totalXp, 1351);
  assert.equal(legacy.totalSilverAvg, 613);
  assert.equal(legacy.totalDrops, 4.92);
});

test('DOT counterexample: boss (azgorath 680 XP) and guaranteed rewards are preserved; non-boss only scaled', () => {
  const f3 = LAYOUT.getFloorLayout(3);
  const reb = BAL.computeFloor3RebalanceFactors(f3);

  assert.equal(reb.legacyMobCount, 11);
  assert.equal(reb.actualMobCount, 22);
  assert.equal(reb.expansionRatio, 2);
  assert.equal(reb.recommended.appliesTo, 'non_boss_only');
  assert.ok(reb.recommended.xpMul < 1.0 && reb.recommended.xpMul >= 0.35);
  assert.ok(reb.recommended.silverMul < 1.0 && reb.recommended.silverMul >= 0.35);
  assert.ok(reb.recommended.dropChanceMul < 1.0 && reb.recommended.dropChanceMul >= 0.35);

  // before: 총 XP 2067 = non-boss 1387 + boss 680
  assert.equal(reb.before.bossXp, 680);
  assert.equal(reb.before.nonBossXp, 1387);
  assert.equal(reb.before.expectedXp, 2067);

  // after: 보스 680 은 배율 미적용 보존, non-boss 에만 xpMul 적용
  assert.equal(reb.after.bossXp, 680);
  assert.equal(reb.after.expectedXp, round2(680 + round2(1387 * reb.recommended.xpMul)));
  assert.equal(reb.after.expectedXp, round2(680 + reb.after.nonBossXp));
  // 보스까지 배율에 넣은 옛 계산(1188.53)과 달라야 한다.
  assert.notEqual(reb.after.expectedXp, round2(reb.before.expectedXp * reb.recommended.xpMul));
  assert.ok(reb.after.expectedXp > 1400);

  // silver/drop 도 보스 몫(340 실버, 확정 드롭 1.0)은 그대로
  assert.equal(reb.after.bossSilverAvg, 340);
  assert.equal(reb.after.expectedSilverAvg, round2(340 + reb.after.nonBossSilverAvg));
  assert.equal(reb.after.bossDrops, 1);
  assert.equal(reb.after.expectedDrops, round3(1 + reb.after.nonBossDrops));
  assert.ok(reb.after.expectedDrops >= 1);

  // legacy 실제 구성 대비 non-boss 수치는 목표 배율(1.15 / 1.15 / 1.12) 근처로 맞춰진다.
  assert.equal(reb.legacyComparison.legacyNonBossXp, 671);
  assert.equal(reb.legacyComparison.legacyNonBossSilverAvg, 273);
  assert.equal(reb.legacyComparison.legacyNonBossDrops, 3.92);
  assert.ok(Math.abs(reb.legacyComparison.nonBossXpRatioVsLegacy - 1.15) < 0.01);
  assert.ok(Math.abs(reb.legacyComparison.nonBossSilverRatioVsLegacy - 1.15) < 0.01);
  assert.ok(Math.abs(reb.legacyComparison.nonBossDropRatioVsLegacy - 1.12) < 0.01);
  assert.equal(reb.legacyComparison.bossRewardsPreserved, true);
  assert.equal(reb.legacyComparison.guaranteedDropsPreserved, true);

  assert.ok(reb.after.expectedXp < reb.before.expectedXp);
  assert.ok(reb.after.expectedSilverAvg < reb.before.expectedSilverAvg);
  assert.ok(reb.after.expectedDrops < reb.before.expectedDrops);
  assert.ok(reb.recommended.mobHpMul <= 1.0 && reb.recommended.mobHpMul >= 0.6);
  assert.ok(reb.recommended.mobDamageMul <= 1.0 && reb.recommended.mobDamageMul >= 0.45);
  assert.equal(reb.meetsPotionGate, true);
});

test('DOT counterexample: mobHpMul is reflected in estimated damage / potion consumption', () => {
  const f3 = LAYOUT.getFloorLayout(3);
  const reb = BAL.computeFloor3RebalanceFactors(f3);
  const hpm = reb.recommended.mobHpMul;
  const dmgm = reb.recommended.mobDamageMul;
  assert.equal(hpm, 0.675);

  const expectedDamage = round2(reb.before.estimatedPreBossDamage * hpm * dmgm);
  assert.equal(reb.after.estimatedPreBossDamage, expectedDamage);
  // mobHpMul 미반영 값(=dmgm 만 반영)과 달라야 한다.
  assert.notEqual(reb.after.estimatedPreBossDamage, round2(reb.before.estimatedPreBossDamage * dmgm));

  const cfg = BAL.DEFAULT_SIM_CONFIG;
  const expectedUsed = Math.ceil(Math.max(0, expectedDamage - cfg.playerMaxHp * 0.35) / cfg.potionHealAmount);
  assert.equal(reb.after.potionsUsedPreBoss, expectedUsed);
  assert.equal(reb.after.remainingPotionsBeforeBoss, Math.max(0, cfg.startingPotions - expectedUsed));

  // 제안값/가설 표기 명시
  assert.equal(reb.proposalStatus.isProposal, true);
  assert.equal(reb.proposalStatus.hypothesis, true);
  assert.equal(reb.proposalStatus.appliedToRuntime, false);
  assert.equal(reb.proposalStatus.validatedInRuntime, false);
  assert.ok(reb.proposalStatus.note.includes('가설'));
});

test('DOT counterexample: prototype-pollution spawn type (constructor etc.) is rejected', () => {
  for (const badType of ['constructor', '__proto__', 'prototype', 'toString', 'hasOwnProperty', 'not_a_real_enemy', '']) {
    assert.throws(
      () => BAL.simulateFloorBalance({ floor: 3, spawns: [{ type: badType, x: 0, z: 0 }] }),
      RangeError,
      `type=${badType} must be rejected`,
    );
  }
  // 정상 own 타입은 통과
  const ok = BAL.simulateFloorBalance({ floor: 3, spawns: [{ type: 'skeleton_warrior', x: 0, z: 0 }] });
  assert.equal(ok.expectedXp, 45);
  assert.equal(ok.spawnByType.skeleton_warrior, 1);
});

test('DOT counterexample: config requires positive finite lower bounds and integer counts', () => {
  const f1 = LAYOUT.getFloorLayout(1);
  assert.throws(() => BAL.simulateFloorBalance(f1, { aggroRadius: 0 }), RangeError);
  assert.throws(() => BAL.simulateFloorBalance(f1, { aggroRadius: NaN }), RangeError);
  assert.throws(() => BAL.simulateFloorBalance(f1, { aggroRadius: Infinity }), RangeError);
  assert.throws(() => BAL.simulateFloorBalance(f1, { playerDps: -5 }), RangeError);
  assert.throws(() => BAL.simulateFloorBalance(f1, { playerMaxHp: 0 }), RangeError);
  assert.throws(() => BAL.simulateFloorBalance(f1, { potionHealAmount: 0 }), RangeError);
  assert.throws(() => BAL.simulateFloorBalance(f1, { walkSpeedMps: 0 }), RangeError);
  assert.throws(() => BAL.simulateFloorBalance(f1, { targetFloor3XpRatio: 0 }), RangeError);
  // 정수 카운트
  assert.throws(() => BAL.simulateFloorBalance(f1, { startingPotions: 3.5 }), RangeError);
  assert.throws(() => BAL.simulateFloorBalance(f1, { startingPotions: -1 }), RangeError);
  assert.throws(() => BAL.simulateFloorBalance(f1, { startingPotions: 51 }), RangeError);
  assert.throws(() => BAL.simulateFloorBalance(f1, { maxSafeSimultaneousAggro: 0 }), RangeError);
  assert.throws(() => BAL.simulateFloorBalance(f1, { maxSafeSimultaneousAggro: 2.5 }), RangeError);
  assert.throws(() => BAL.simulateFloorBalance(f1, { targetFloor3MinPotionsBeforeBoss: 1.2 }), RangeError);
  // 정수값은 통과
  const ok = BAL.simulateFloorBalance(f1, { startingPotions: 3, maxSafeSimultaneousAggro: 4 });
  assert.equal(ok.totalSpawns, 18);
});

test('spawn count is bounded and floor 3 rebalance is floor-3 only', () => {
  const huge = new Array(BAL.MAX_SPAWNS + 1).fill(null).map(() => ({ type: 'skeleton_warrior', x: 0, z: 0 }));
  assert.throws(() => BAL.simulateFloorBalance({ floor: 3, spawns: huge }), RangeError);
  assert.throws(() => BAL.computeFloor3RebalanceFactors(LAYOUT.getFloorLayout(1)), RangeError);
  assert.throws(() => BAL.computeFloor3RebalanceFactors(LAYOUT.getFloorLayout(2)), RangeError);
});

test('deterministic repeated run', () => {
  const r1 = BAL.simulateAllFloors(LAYOUT.getFloorLayout);
  const r2 = BAL.simulateAllFloors(LAYOUT.getFloorLayout);
  assert.deepEqual(r1, r2);
});

test('reject invalid / null / getter / sparse inputs', () => {
  assert.throws(() => BAL.simulateFloorBalance(null), RangeError);
  assert.throws(() => BAL.simulateFloorBalance({ floor: NaN, spawns: [] }), RangeError);
  assert.throws(() => BAL.simulateFloorBalance({ floor: 1, spawns: 'bad' }), RangeError);
  assert.throws(() => BAL.simulateFloorBalance({ floor: 1, spawns: [{ type: 'skeleton_warrior', x: Infinity, z: 0 }] }), RangeError);

  const sparse = [];
  sparse.length = 1;
  assert.throws(() => BAL.simulateFloorBalance({ floor: 1, spawns: sparse }), RangeError);

  let getterCalled = 0;
  const getterObj = {
    get floor() {
      getterCalled++;
      return 1;
    },
    spawns: [],
  };
  assert.throws(() => BAL.simulateFloorBalance(getterObj), RangeError);
  assert.equal(getterCalled, 0);

  assert.throws(() => BAL.simulateFloorBalance(LAYOUT.getFloorLayout(1), { aggroRadius: 0 }), RangeError);
  assert.throws(() => BAL.simulateFloorBalance(LAYOUT.getFloorLayout(1), { playerDps: -5 }), RangeError);
  assert.throws(() => BAL.simulateAllFloors(null), TypeError);
});

test('config override adjusts clear time and aggro clusters', () => {
  const f1 = LAYOUT.getFloorLayout(1);
  const tight = BAL.simulateFloorBalance(f1, { aggroRadius: 2.0, playerDps: 80 });
  const wide = BAL.simulateFloorBalance(f1, { aggroRadius: 20.0, playerDps: 20 });
  assert.ok(tight.aggroClusters >= wide.aggroClusters);
  assert.ok(tight.estimatedClearSec < wide.estimatedClearSec);
});

test('DOT counterexample: spawns array is snapshotted via own data descriptors only (getter 0 calls, length 1 read, 500 cap)', () => {
  // 1) own getter index 0 → 거부, getter 호출 0회
  let getterCalls = 0;
  const getterArr = [{ type: 'skeleton_warrior', x: 0, z: 0 }];
  Object.defineProperty(getterArr, '0', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls++;
      return { type: 'skeleton_warrior', x: 0, z: 0 };
    },
  });
  assert.throws(() => BAL.simulateFloorBalance({ floor: 3, spawns: getterArr }), RangeError);
  assert.equal(getterCalls, 0);

  // 2) 구멍(sparse) 인덱스는 프로토타입 getter 도 부르지 않고 거부한다
  let protoGetterCalls = 0;
  Object.defineProperty(Array.prototype, '0', {
    configurable: true,
    get() {
      protoGetterCalls++;
      return { type: 'skeleton_warrior', x: 0, z: 0 };
    },
  });
  try {
    const holey = new Array(1);
    assert.throws(() => BAL.simulateFloorBalance({ floor: 3, spawns: holey }), RangeError);
    assert.equal(protoGetterCalls, 0);
  } finally {
    delete Array.prototype['0'];
  }

  // 3) 500 초과(501) Proxy → length own descriptor 를 1회만 읽고 거부
  let reads501 = 0;
  const big = new Array(BAL.MAX_SPAWNS + 1).fill(null).map(() => ({ type: 'skeleton_warrior', x: 0, z: 0 }));
  const proxy501 = new Proxy(big, {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === 'length') {
        reads501++;
        return { value: BAL.MAX_SPAWNS + 1, writable: true, enumerable: false, configurable: false };
      }
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  assert.throws(() => BAL.simulateFloorBalance({ floor: 3, spawns: proxy501 }), RangeError);
  assert.equal(reads501, 1);

  // 4) 첫 length 스냅샷이 0 이면 이후 501 을 보고해도 재읽기 없이 그 스냅샷(0)만 사용한다
  let readsFlip = 0;
  const flipProxy = new Proxy([{ type: 'skeleton_warrior', x: 0, z: 0 }], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === 'length') {
        readsFlip++;
        return { value: readsFlip === 1 ? 0 : BAL.MAX_SPAWNS + 1, writable: true, enumerable: false, configurable: false };
      }
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  const zeroSnap = BAL.simulateFloorBalance({ floor: 3, spawns: flipProxy });
  assert.equal(zeroSnap.totalSpawns, 0);
  assert.equal(readsFlip, 1);

  // 5) length accessor(Proxy) → 값 스냅샷 불가로 거부
  const lengthGetterProxy = new Proxy([{ type: 'skeleton_warrior', x: 0, z: 0 }], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === 'length') {
        return { get() { return 1; }, enumerable: false, configurable: true };
      }
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  // 프록시 불변식상 비configurable length 를 accessor 로 보고할 수 없어 TypeError/RangeError 로 거부된다.
  assert.throws(() => BAL.simulateFloorBalance({ floor: 3, spawns: lengthGetterProxy }), (err) => err instanceof RangeError || err instanceof TypeError);

  // 6) 일반 배열은 그대로 통과
  const normal = BAL.simulateFloorBalance({ floor: 3, spawns: [{ type: 'skeleton_warrior', x: 0, z: 0 }] });
  assert.equal(normal.totalSpawns, 1);
});

test('DOT counterexample: bossRewardsPreserved is derived from actual spawns (empty/non-boss/two-boss → false)', () => {
  // 빈 3층 스폰: 보스 0, after boss XP 0 vs legacy 680 → true 가 아닌 false
  const empty = BAL.computeFloor3RebalanceFactors({ floor: 3, spawns: [] });
  assert.equal(empty.before.bossXp, 0);
  assert.equal(empty.after.bossXp, 0);
  assert.equal(empty.legacyComparison.legacyBossXp, 680);
  assert.equal(empty.legacyComparison.bossMobCount, 0);
  assert.equal(empty.legacyComparison.bossRewardsPreserved, false);
  assert.equal(empty.legacyComparison.guaranteedDropsPreserved, false);

  // 보스 없이 22마리 일반만 → false
  const noBossSpawns = new Array(22).fill(null).map(() => ({ type: 'skeleton_warrior', x: 0, z: 0 }));
  const noBoss = BAL.computeFloor3RebalanceFactors({ floor: 3, spawns: noBossSpawns });
  assert.equal(noBoss.legacyComparison.bossMobCount, 0);
  assert.equal(noBoss.legacyComparison.bossRewardsPreserved, false);
  assert.equal(noBoss.legacyComparison.guaranteedDropsPreserved, false);
  assert.equal(noBoss.after.bossXp, 0);

  // 보스 2마리(비정상 3층) → legacy 보스 보상(1마리)과 달라 false
  const twoBoss = BAL.computeFloor3RebalanceFactors({
    floor: 3,
    spawns: [
      { type: 'azgorath', x: 0, z: 0 },
      { type: 'azgorath', x: 1, z: 0 },
      { type: 'skeleton_warrior', x: 2, z: 0 },
    ],
  });
  assert.equal(twoBoss.legacyComparison.bossMobCount, 2);
  assert.equal(twoBoss.legacyComparison.bossRewardsPreserved, false);
  assert.equal(twoBoss.legacyComparison.guaranteedDropsPreserved, false);

  // 실제 22스폰 레이아웃(azgorath 정확히 1마리) → true
  const real = BAL.computeFloor3RebalanceFactors(LAYOUT.getFloorLayout(3));
  assert.equal(real.legacyComparison.bossMobCount, 1);
  assert.equal(real.legacyComparison.legacyBossMobCount, 1);
  assert.equal(real.legacyComparison.bossRewardsPreserved, true);
  assert.equal(real.legacyComparison.guaranteedDropsPreserved, true);
});

console.log(`ALL PASS: ${passed}/${passed} tests (${BAL.MODULE_ID} v${BAL.MODULE_VERSION})`);
