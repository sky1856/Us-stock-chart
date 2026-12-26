import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  RARITY_TIERS,
  ACCESSORY_SLOT_POLICY,
  ARDEN_GUARDIAN_SET,
  getRarityTier,
  getGlassToken,
  isAccessory3dAttached,
  evaluateEquippedSets,
} from '../ai_rarity_8tier_set_v1.js';

import {
  createQuickslotState,
  toggleAutoEat,
  setPotionThreshold,
  triggerQuickslotAutoEat,
  evaluateAutoPotion,
  serializeQuickslotState,
  deserializeQuickslotState,
} from '../ai_quickslot_auto_eat_v1.js';

import {
  createAct1StoryState,
  advanceAct1StoryStep,
  evolveGoddessLantern,
} from '../ai_act1_story_unlock_v1.js';

import {
  HITFEEL_CONFIG,
  createSeededRng,
  computeHitstopMs,
  sampleDirectionalShake,
  sampleCritBounceScale,
  createCombatFeelState,
  applyHitEvent,
} from '../ai_combat_hitfeel_config_v1.js';

import {
  VESSEL_SPECS,
  createCanalState,
  upgradeCanalStage,
  refundLastCanalUpgrade,
  calculateCargoDispatch,
} from '../ai_canal_trade_upgrade_v1.js';

const MODULE_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

// ---------------------------------------------------------------------------
// 0. Static Purity Audit (0 imports, 0 external URLs, 0 Math.random)
// ---------------------------------------------------------------------------
test('purity: all 5 modules have 0 imports, 0 external URLs, 0 Math.random', () => {
  const files = fs.readdirSync(MODULE_DIR).filter((f) => f.endsWith('.js')).sort();
  assert.equal(files.length, 5);
  for (const file of files) {
    const src = fs.readFileSync(path.join(MODULE_DIR, file), 'utf8');
    assert.doesNotMatch(src, /\bimport\s+/, `${file} must have 0 imports`);
    assert.doesNotMatch(src, /Math\.random\s*\(/, `${file} must not use Math.random`);
    assert.doesNotMatch(src, /https?:\/\//, `${file} must not contain external URLs`);
    assert.doesNotMatch(src, /\brequire\s*\(/, `${file} must not use require()`);
  }
});

// ---------------------------------------------------------------------------
// 1. ai_rarity_8tier_set_v1.js
// ---------------------------------------------------------------------------
test('rarity: 8 tiers match exact hex palette and glass tokens', () => {
  const expected = [
    ['common', '#6B6B6B'],
    ['uncommon', '#C29B61'],
    ['rare', '#3B82F6'],
    ['heroic', '#A855F7'],
    ['set', '#10D97E'],
    ['legendary', '#F5C542'],
    ['unique', '#FF6D1A'],
    ['mythic', '#E53935'],
  ];
  assert.equal(RARITY_TIERS.length, 8);
  for (const [id, hex] of expected) {
    const res = getGlassToken(id);
    assert.equal(res.ok, true);
    assert.equal(res.hex, hex);
    assert.ok(res.glassToken.bgRgba.startsWith('rgba('));
  }
  assert.equal(getRarityTier('__proto__').ok, false);
  assert.equal(getRarityTier('mythic_fake').ok, false);
});

test('rarity: accessory slots carry explicit no-3D-attachment flags', () => {
  assert.deepEqual(Object.keys(ACCESSORY_SLOT_POLICY).sort(), ['amulet', 'belt', 'ring1', 'ring2']);
  for (const slotId of ['ring1', 'ring2', 'amulet', 'belt']) {
    const res = isAccessory3dAttached(slotId);
    assert.equal(res.ok, true);
    assert.equal(res.isAccessory, true);
    assert.equal(res.attach3dVisual, false);
  }
  assert.equal(isAccessory3dAttached('chest').attach3dVisual, true);
});

test('rarity: Arden Guardian 2/4/6 set lights up & deactivates accurately', () => {
  const twoPieces = {
    head: { uid: 'u1', rarityId: 'set', setId: 'arden_guardian' },
    chest: { uid: 'u2', rarityId: 'set', setId: 'arden_guardian' },
    ring1: { uid: 'r1', rarityId: 'rare', accessoryKind: 'ring' },
  };
  const r2 = evaluateEquippedSets(twoPieces);
  assert.equal(r2.ok, true);
  assert.deepEqual(r2.activeTierIds, ['arden_2pc']);
  assert.deepEqual(r2.newlyLit, ['arden_2pc']);
  assert.equal(r2.accessoryFlags.length, 1);
  assert.equal(r2.accessoryFlags[0].attach3dVisual, false);

  const sixPieces = {
    ...twoPieces,
    pants: { uid: 'u3', rarityId: 'set', setId: 'arden_guardian' },
    hands: { uid: 'u4', rarityId: 'set', setId: 'arden_guardian' },
    boots: { uid: 'u5', rarityId: 'set', setId: 'arden_guardian' },
    shoulders: { uid: 'u6', rarityId: 'set', setId: 'arden_guardian' },
  };
  const r6 = evaluateEquippedSets(sixPieces, { previousActiveTierIds: r2.activeTierIds });
  assert.deepEqual(r6.activeTierIds, ['arden_2pc', 'arden_4pc', 'arden_6pc']);
  assert.deepEqual(r6.newlyLit, ['arden_4pc', 'arden_6pc']);
  assert.equal(r6.bonuses.atkBonus, 35);

  const backTo1 = evaluateEquippedSets(
    { head: { uid: 'u1', rarityId: 'set', setId: 'arden_guardian' } },
    { previousActiveTierIds: r6.activeTierIds },
  );
  assert.deepEqual(backTo1.activeTierIds, []);
  assert.deepEqual([...backTo1.newlyDeactivated].sort(), ['arden_2pc', 'arden_4pc', 'arden_6pc']);
});

test('rarity: rejects duplicate UID, unknown slot, accessory mismatch, and invalid set slot', () => {
  assert.equal(evaluateEquippedSets({ head: { uid: 'dup' }, chest: { uid: 'dup' } }).reason, 'DUPLICATE_ITEM_UID');
  assert.equal(evaluateEquippedSets({ cape: { uid: 'c1' } }).reason, 'UNKNOWN_SLOT');
  assert.equal(evaluateEquippedSets({ ring1: { uid: 'r1', accessoryKind: 'amulet' } }).reason, 'ACCESSORY_SLOT_MISMATCH');
  assert.equal(evaluateEquippedSets({ ring1: { uid: 'r1', setId: 'arden_guardian' } }).reason, 'SET_SLOT_NOT_ELIGIBLE');
  assert.equal(ARDEN_GUARDIAN_SET.maxPieces, 6);
});

// ---------------------------------------------------------------------------
// 2. ai_quickslot_auto_eat_v1.js
// ---------------------------------------------------------------------------
test('quickslot: 3 groups down-arrow auto-eat respects cooldown and empty qty', () => {
  const init = createQuickslotState({
    groups: {
      cooking: [{ id: 'bread', qty: 1, durationMs: 60000 }],
      elixir: [{ id: 'haste', qty: 2, durationMs: 30000 }],
      explore: [{ id: 'torch_oil', qty: 1, durationMs: 45000 }],
    },
    potionSlot: { id: 'hp_potion_s', qty: 2, healAmount: 120 },
  });
  assert.equal(init.ok, true);

  const r1 = triggerQuickslotAutoEat(init.state, 'cooking', 1000);
  assert.equal(r1.consumed, true);
  assert.equal(r1.remainingQty, 0);

  const rCd = triggerQuickslotAutoEat(r1.state, 'cooking', 2000);
  assert.equal(rCd.consumed, false);
  assert.equal(rCd.reason, 'COOLDOWN_ACTIVE');

  const rEmpty = triggerQuickslotAutoEat(r1.state, 'cooking', 6000);
  assert.equal(rEmpty.consumed, false);
  assert.equal(rEmpty.reason, 'EMPTY_QUANTITY');
});

test('quickslot: auto-potion triggers at <=35% HP, respects cooldown & custom threshold', () => {
  const init = createQuickslotState({
    potionSlot: { id: 'hp_potion_s', qty: 2, healAmount: 100 },
  });
  const above = evaluateAutoPotion(init.state, { currentHp: 36, maxHp: 100, nowMs: 1000 });
  assert.equal(above.consumed, false);
  assert.equal(above.reason, 'HP_ABOVE_THRESHOLD');

  const at35 = evaluateAutoPotion(init.state, { currentHp: 35, maxHp: 100, nowMs: 1000 });
  assert.equal(at35.consumed, true);
  assert.equal(at35.remainingQty, 1);

  const dup = evaluateAutoPotion(at35.state, { currentHp: 20, maxHp: 100, nowMs: 1500 });
  assert.equal(dup.consumed, false);
  assert.equal(dup.reason, 'COOLDOWN_ACTIVE');

  const custom = setPotionThreshold(at35.state, 50);
  const at45 = evaluateAutoPotion(custom.state, { currentHp: 45, maxHp: 100, nowMs: 5000 });
  assert.equal(at45.consumed, true);
});

test('quickslot: serialize/deserialize preserves toggles and rejects corrupt JSON', () => {
  const init = createQuickslotState({ autoEatEnabled: false, potionThresholdPct: 40 });
  const ser = serializeQuickslotState(init.state);
  assert.equal(ser.ok, true);
  const des = deserializeQuickslotState(ser.payload);
  assert.equal(des.ok, true);
  assert.equal(des.state.autoEatEnabled, false);
  assert.equal(des.state.potionThresholdPct, 40);

  const toggled = toggleAutoEat(des.state, true);
  assert.equal(toggled.state.autoEatEnabled, true);
  assert.equal(deserializeQuickslotState('{broken').reason, 'CORRUPT_JSON');
  assert.equal(deserializeQuickslotState(JSON.stringify({ specId: 'wrong' })).reason, 'SPEC_ID_MISMATCH');
});

// ---------------------------------------------------------------------------
// 3. ai_act1_story_unlock_v1.js
// ---------------------------------------------------------------------------
test('act1: strict 1->2->3 story unlock & Goddess Lantern 3-stage monotonic evolution', () => {
  const s0 = createAct1StoryState();
  assert.equal(advanceAct1StoryStep(s0, 2, { receiptId: 'r2', kind: 'chief_father_skillbook' }).reason, 'STEP_ORDER_VIOLATION');

  const s1 = advanceAct1StoryStep(s0, 1, { receiptId: 'r1', kind: 'cabin_heirloom_weapon' });
  assert.equal(s1.ok, true);
  assert.deepEqual(s1.state.unlockedSkills, ['basic_attack']);

  // Idempotent re-claim of step 1
  const s1Dup = advanceAct1StoryStep(s1.state, 1, { receiptId: 'r1', kind: 'cabin_heirloom_weapon' });
  assert.equal(s1Dup.idempotent, true);
  assert.equal(s1Dup.changed, false);

  const s2 = advanceAct1StoryStep(s1.state, 2, { receiptId: 'r2', kind: 'chief_father_skillbook' });
  assert.deepEqual(s2.state.unlockedSkills, ['basic_attack', 'primary_9oclock']);

  // Cannot evolve lantern before shrine grant
  assert.equal(evolveGoddessLantern(s2.state, 2, { emberId: 'e1', receiptId: 'er1' }).reason, 'LANTERN_NOT_GRANTED');

  const s3 = advanceAct1StoryStep(s2.state, 3, { receiptId: 'r3', kind: 'plaza_shrine_lantern' });
  assert.deepEqual(s3.state.unlockedSkills, ['basic_attack', 'primary_9oclock', 'ultimate_12oclock']);
  assert.equal(s3.state.lanternStage, 1);
  assert.equal(s3.state.lanternStageLabelKo, '꺼져가는 불씨');

  // Cannot skip stage 1 -> 3
  assert.equal(evolveGoddessLantern(s3.state, 3, { emberId: 'e2', receiptId: 'er2' }).reason, 'LANTERN_SKIP_BLOCKED');

  const e2 = evolveGoddessLantern(s3.state, 2, { emberId: 'ember_boss1', receiptId: 'er1' });
  assert.equal(e2.state.lanternStageLabelKo, '성화의 등불');

  // Cannot regress 2 -> 1
  assert.equal(evolveGoddessLantern(e2.state, 1, { emberId: 'ember_bad', receiptId: 'er_bad' }).reason, 'LANTERN_REGRESSION_BLOCKED');

  // Re-claim same ember is idempotent
  const e2Dup = evolveGoddessLantern(e2.state, 2, { emberId: 'ember_boss1', receiptId: 'er1' });
  assert.equal(e2Dup.idempotent, true);

  const e3 = evolveGoddessLantern(e2.state, 3, { emberId: 'ember_boss2', receiptId: 'er2' });
  assert.equal(e3.state.lanternStage, 3);
  assert.equal(e3.state.lanternStageLabelKo, '여신의 심장');
});

// ---------------------------------------------------------------------------
// 4. ai_combat_hitfeel_config_v1.js
// ---------------------------------------------------------------------------
test('hitfeel: deterministic hitstop bands, shake decay, bounce curve, white flash 80ms', () => {
  const rngA = createSeededRng(42);
  const rngB = createSeededRng(42);
  assert.equal(rngA(), rngB());

  const normal = computeHitstopMs('normal', 123);
  assert.ok(normal.hitstopMs >= 25 && normal.hitstopMs <= 35);
  assert.equal(computeHitstopMs('heavy', 123).hitstopMs, 55);
  const crit = computeHitstopMs('crit', 123);
  assert.ok(crit.hitstopMs >= 80 && crit.hitstopMs <= 110);
  assert.equal(HITFEEL_CONFIG.whiteFlashMs, 80);

  const s0 = sampleDirectionalShake({ attackType: 'crit', dirX: 1, dirY: 0, elapsedMs: 0 });
  const sLater = sampleDirectionalShake({ attackType: 'crit', dirX: 1, dirY: 0, elapsedMs: 120 });
  assert.ok(sLater.amplitude < s0.amplitude);

  const bPeak = sampleCritBounceScale(70);
  const bEnd = sampleCritBounceScale(200);
  assert.ok(bPeak.scale > 1.0);
  assert.equal(bEnd.scale, 1.0);
});

test('hitfeel: ultimate gauge charge/spend & overlapping stun cap guard', () => {
  const init = createCombatFeelState(90);
  const failUlt = applyHitEvent(init.state, { attackType: 'ultimate', nowMs: 0, baseDamage: 200 });
  assert.equal(failUlt.reason, 'INSUFFICIENT_ULTIMATE_GAUGE');

  const hit1 = applyHitEvent(init.state, { attackType: 'heavy', nowMs: 100, baseDamage: 50, requestedStunMs: 120 });
  assert.equal(hit1.ultimateGauge, 100);
  assert.equal(hit1.appliedStunMs, 120);

  // Overlapping stun 60ms later asking for another 150ms must cap at 180ms total chain window (100+180=280)
  const hit2 = applyHitEvent(hit1.state, { attackType: 'normal', nowMs: 160, baseDamage: 20, requestedStunMs: 150 });
  assert.equal(hit2.stunCapped, true);
  assert.equal(hit2.state.stunUntilMs, 280);

  const ult = applyHitEvent(hit2.state, { attackType: 'ultimate', nowMs: 300, baseDamage: 300 });
  assert.equal(ult.ok, true);
  assert.equal(ult.ultimateGauge, 0);
});

// ---------------------------------------------------------------------------
// 5. ai_canal_trade_upgrade_v1.js
// ---------------------------------------------------------------------------
test('canal: 0->3 auto-upgrade prevents double deduction and supports single refund', () => {
  const init = createCanalState({ gold: 8000, materials: { timber: 250, stone: 200, iron: 100 } });
  assert.equal(init.ok, true);

  assert.equal(upgradeCanalStage(init.state, 2, 'tx2').reason, 'STAGE_ORDER_VIOLATION');

  const u1 = upgradeCanalStage(init.state, 1, 'tx1');
  assert.equal(u1.stage, 1);
  assert.equal(u1.unlockedVesselId, 'rowboat');

  // Re-submitting tx1 must not double-deduct
  const u1Dup = upgradeCanalStage(u1.state, 1, 'tx1');
  assert.equal(u1Dup.idempotent, true);
  assert.equal(u1Dup.state.gold, u1.state.gold);

  // Refund rolls back stage 1 exactly once
  const ref1 = refundLastCanalUpgrade(u1.state, 'rf1');
  assert.equal(ref1.state.stage, 0);
  assert.equal(ref1.state.gold, 8000);
  assert.equal(refundLastCanalUpgrade(ref1.state, 'rf2').reason, 'NO_UPGRADE_TO_REFUND');

  const u1b = upgradeCanalStage(ref1.state, 1, 'tx1b');
  const u2 = upgradeCanalStage(u1b.state, 2, 'tx2');
  const u3 = upgradeCanalStage(u2.state, 3, 'tx3');
  assert.equal(u3.stage, 3);
  assert.equal(u3.unlockedVesselId, 'carrack_22m');
  assert.equal(u3.state.gold, 8000 - 500 - 1800 - 5200);
});

test('canal: cargo dispatch validates stage lock, capacity, freight fee, and ETA', () => {
  assert.equal(VESSEL_SPECS.barge_9_2m.lengthM, 9.2);
  assert.equal(VESSEL_SPECS.carrack_22m.lengthM, 22.0);

  const locked = calculateCargoDispatch({ canalStage: 1, vesselId: 'barge_9_2m', cargo: { salt: 10 }, distanceM: 500 });
  assert.equal(locked.reason, 'VESSEL_LOCKED_BY_STAGE');

  const over = calculateCargoDispatch({ canalStage: 1, vesselId: 'rowboat', cargo: { ore: 10 }, distanceM: 500 });
  assert.equal(over.reason, 'CARGO_OVER_CAPACITY');

  const ok = calculateCargoDispatch({ canalStage: 3, vesselId: 'carrack_22m', cargo: { spice: 20, salt: 10 }, distanceM: 1040, departAtMs: 1000 });
  assert.equal(ok.ok, true);
  assert.equal(ok.totalUnits, 30);
  assert.equal(ok.cargoValueGold, 20 * 95 + 10 * 18);
  assert.equal(ok.travelTimeMs, 200000);
  assert.equal(ok.arrivalAtMs, 201000);
});
