import assert from 'node:assert/strict';
import * as LAYOUT from '../src/dungeon/dungeon_layout_v90.js';
import * as BAL from '../src/dungeon/dungeon_layout_balance_gemini.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
}

test('metadata contract', () => {
  assert.equal(BAL.MODULE_ID, 'dungeon_layout_balance_gemini');
  assert.equal(BAL.BLOCK_META.kind, 'pure');
  assert.deepEqual(BAL.BLOCK_META.deps, []);
  assert.equal(Object.isFrozen(BAL.BLOCK_META), true);
  assert.equal(Object.isFrozen(BAL.ENEMY_REWARD_TABLE), true);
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
  assert.equal(f3.hasBossArena, true);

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

test('floor 3 11->22 rebalance factors keep rewards and potions bounded', () => {
  const f3 = LAYOUT.getFloorLayout(3);
  const reb = BAL.computeFloor3RebalanceFactors(f3);
  assert.equal(reb.legacyMobCount, 11);
  assert.equal(reb.actualMobCount, 22);
  assert.equal(reb.expansionRatio, 2);
  assert.ok(reb.recommended.xpMul < 1.0 && reb.recommended.xpMul >= 0.35);
  assert.ok(reb.recommended.silverMul < 1.0 && reb.recommended.silverMul >= 0.35);
  assert.ok(reb.recommended.dropChanceMul < 1.0 && reb.recommended.dropChanceMul >= 0.35);
  assert.ok(reb.recommended.mobHpMul <= 1.0 && reb.recommended.mobHpMul >= 0.6);
  assert.ok(reb.recommended.mobDamageMul <= 1.0 && reb.recommended.mobDamageMul >= 0.45);
  assert.ok(reb.after.expectedXp < reb.before.expectedXp);
  assert.ok(reb.after.expectedSilverAvg < reb.before.expectedSilverAvg);
  assert.ok(reb.after.expectedDrops < reb.before.expectedDrops);
  assert.equal(reb.meetsPotionGate, true);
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

console.log(`ALL PASS: ${passed}/${passed} tests (${BAL.MODULE_ID} v${BAL.MODULE_VERSION})`);
