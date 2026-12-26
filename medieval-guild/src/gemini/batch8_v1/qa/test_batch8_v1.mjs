import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  MODULE_VERSION as RARITY_MODULE_VERSION,
  RARITY_TIERS,
  VALID_EQUIP_SLOTS,
  POTION_SLOTS,
  SHARED_EQUIP_SPEC,
  CANONICAL_SET_PIECE_REGISTRY,
  ACCESSORY_SLOT_POLICY,
  ARDEN_GUARDIAN_SET,
  getRarityTier,
  getGlassToken,
  isAccessory3dAttached,
  evaluateEquippedSets,
} from '../ai_rarity_8tier_set_v1.js';

import {
  MODULE_VERSION as QUICKSLOT_MODULE_VERSION,
  AUTO_DEFAULT,
  createQuickslotState,
  toggleAutoEat,
  toggleAutoChannel,
  setPotionThreshold,
  triggerQuickslotAutoEat,
  evaluateAutoPotion,
  evaluateAutoMpPotion,
  serializeQuickslotState,
  deserializeQuickslotState,
} from '../ai_quickslot_auto_eat_v1.js';

import {
  MODULE_VERSION as STORY_MODULE_VERSION,
  ACT1_STEPS,
  HOST_EVENT_KINDS,
  RECEIPT_NAMESPACES,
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
    ['epic', '#A855F7'],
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
  assert.equal(RARITY_MODULE_VERSION, '1.2.0');
  // v1.1.0: `epic` is canonical; `heroic` is a lookup-only alias.
  const alias = getRarityTier('heroic');
  assert.equal(alias.ok, true);
  assert.equal(alias.canonicalId, 'epic');
  assert.equal(alias.aliasUsed, 'heroic');
  assert.equal(getGlassToken('heroic').rarityId, 'epic');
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
  // v1.1.0 slot contract: main-game 12 equipment + 2 potion slots.
  assert.deepEqual([...VALID_EQUIP_SLOTS], [
    'helm', 'cape', 'armor', 'pants', 'gloves', 'boots',
    'weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2',
  ]);
  assert.deepEqual([...POTION_SLOTS], ['potion_hp', 'potion_mp']);
  assert.equal(SHARED_EQUIP_SPEC.equipmentCount, 12);
  assert.equal(SHARED_EQUIP_SPEC.potionCount, 2);
  assert.equal(isAccessory3dAttached('armor').attach3dVisual, true);
  assert.equal(isAccessory3dAttached('cape').attach3dVisual, true);
  for (const slotId of POTION_SLOTS) {
    const res = isAccessory3dAttached(slotId);
    assert.equal(res.ok, true);
    assert.equal(res.isPotionSlot, true);
    assert.equal(res.attach3dVisual, false);
  }
  // Legacy slot ids are rejected, not aliased (fail-closed).
  for (const slotId of ['head', 'chest', 'hands', 'mainhand', 'shoulders', 'cloak', 'bogus']) {
    const res = isAccessory3dAttached(slotId);
    assert.equal(res.ok, false, slotId);
    assert.equal(res.attach3dVisual, false, slotId);
  }
});

// v1.1.0: set pieces must be canonical registry items and every equipped
// item must match a caller-supplied owned-instance snapshot (owned).
const canonicalPiece = (slot, uid) => {
  const def = Object.values(CANONICAL_SET_PIECE_REGISTRY).find((piece) => piece.slot === slot);
  return {
    uid, itemId: def.itemId, slot, rarityId: 'set',
    setId: def.setId, setPieceId: def.setPieceId,
  };
};
const ownedOf = (...items) => items.map(({
  uid, itemId, slot, rarityId, setId, setPieceId,
}) => ({ uid, itemId, slot, rarityId, setId, setPieceId }));

test('rarity: Arden Guardian 2/4/6 set lights up & deactivates accurately (canonical pieces + owned snapshot)', () => {
  const helm = canonicalPiece('helm', 'u1');
  const armor = canonicalPiece('armor', 'u2');
  const ring = { uid: 'r1', itemId: 'iron_ring', slot: 'ring1', rarityId: 'rare', accessoryKind: 'ring' };
  const twoPieces = { helm, armor, ring1: ring };

  // No owned snapshot -> no bonuses, even for canonical pieces.
  const noOwned = evaluateEquippedSets(twoPieces);
  assert.equal(noOwned.ok, false);
  assert.equal(noOwned.reason, 'OWNED_INSTANCE_REGISTRY_REQUIRED');
  assert.deepEqual(noOwned.activeTierIds, []);
  assert.equal(noOwned.bonuses.defBonus, 0);

  const r2 = evaluateEquippedSets(twoPieces, { ownedInstances: ownedOf(helm, armor, ring) });
  assert.equal(r2.ok, true);
  assert.deepEqual(r2.activeTierIds, ['arden_2pc']);
  assert.deepEqual(r2.newlyLit, ['arden_2pc']);
  assert.equal(r2.accessoryFlags.length, 1);
  assert.equal(r2.accessoryFlags[0].attach3dVisual, false);
  // Caller-supplied snapshot is unverified until the host ledger is wired.
  assert.equal(r2.verified, false);
  assert.equal(r2.hostVerified, false);
  assert.equal(r2.ownershipSource, 'caller_supplied_snapshot_unverified');

  const rest = ['pants', 'gloves', 'boots', 'cape'].map((slot, i) => canonicalPiece(slot, `u${i + 3}`));
  const sixPieces = {
    ...twoPieces,
    ...Object.fromEntries(rest.map((item) => [item.slot, item])),
  };
  const r6 = evaluateEquippedSets(sixPieces, {
    ownedInstances: ownedOf(helm, armor, ring, ...rest),
    previousActiveTierIds: r2.activeTierIds,
  });
  assert.equal(r6.ok, true);
  assert.deepEqual(r6.activeTierIds, ['arden_2pc', 'arden_4pc', 'arden_6pc']);
  assert.deepEqual(r6.newlyLit, ['arden_4pc', 'arden_6pc']);
  assert.equal(r6.bonuses.atkBonus, 35);

  const backTo1 = evaluateEquippedSets(
    { helm },
    { ownedInstances: ownedOf(helm), previousActiveTierIds: r6.activeTierIds },
  );
  assert.deepEqual(backTo1.activeTierIds, []);
  assert.deepEqual([...backTo1.newlyDeactivated].sort(), ['arden_2pc', 'arden_4pc', 'arden_6pc']);
});

test('rarity: rejects duplicate UID, unknown/legacy/potion slot, accessory mismatch, self-claimed set, heroic record, unowned item', () => {
  const dupHelm = canonicalPiece('helm', 'dup');
  const dupArmor = canonicalPiece('armor', 'dup');
  assert.equal(
    evaluateEquippedSets({ helm: dupHelm, armor: dupArmor }, { ownedInstances: ownedOf(dupHelm) }).reason,
    'DUPLICATE_ITEM_UID',
  );
  // Legacy ids (head/chest/...) and unknown slots fail closed; cape is a valid slot now.
  assert.equal(evaluateEquippedSets({ head: { uid: 'u1', itemId: 'cloth_cap', rarityId: 'common' } }).reason, 'UNKNOWN_SLOT');
  assert.equal(evaluateEquippedSets({ bogus: { uid: 'u1', itemId: 'x', rarityId: 'common' } }).reason, 'UNKNOWN_SLOT');
  assert.equal(evaluateEquippedSets({ potion_hp: null }).reason, 'POTION_SLOT_NOT_EQUIPMENT');
  assert.equal(evaluateEquippedSets({ potion_mp: { uid: 'p1', itemId: 'mp_potion', rarityId: 'common' } }).reason, 'POTION_SLOT_NOT_EQUIPMENT');
  assert.equal(
    evaluateEquippedSets({ ring1: { uid: 'r1', itemId: 'x', slot: 'ring1', rarityId: 'rare', accessoryKind: 'amulet' } }).reason,
    'ACCESSORY_SLOT_MISMATCH',
  );
  // Self-claimed setId on a non-canonical item (incl. ring slot) never lights a set.
  assert.equal(
    evaluateEquippedSets({ ring1: { uid: 'r1', itemId: 'x', slot: 'ring1', rarityId: 'set', setId: 'arden_guardian', setPieceId: 'p', accessoryKind: 'ring' } }).reason,
    'ARBITRARY_SET_PIECE_BLOCKED',
  );
  assert.equal(
    evaluateEquippedSets({
      helm: { uid: 'u1', itemId: 'cloth_cap', slot: 'helm', rarityId: 'common', setId: 'arden_guardian', setPieceId: 'arden_guardian_helm_piece' },
      armor: { uid: 'u2', itemId: 'cloth_tunic', slot: 'armor', rarityId: 'common', setId: 'arden_guardian', setPieceId: 'arden_guardian_armor_piece' },
    }).reason,
    'ARBITRARY_SET_PIECE_BLOCKED',
  );
  // Records must carry canonical `epic`; the `heroic` alias is lookup-only.
  assert.equal(
    evaluateEquippedSets({ weapon: { uid: 'u1', itemId: 'x', slot: 'weapon', rarityId: 'heroic' } }).reason,
    'UNKNOWN_RARITY_ID',
  );
  // Equipped item missing from / mismatching the owned snapshot is rejected.
  const helm = canonicalPiece('helm', 'u1');
  assert.equal(evaluateEquippedSets({ helm }, { ownedInstances: [] }).reason, 'OWNED_INSTANCE_NOT_FOUND');
  const mismatched = ownedOf(helm);
  mismatched[0].rarityId = 'common';
  assert.equal(evaluateEquippedSets({ helm }, { ownedInstances: mismatched }).ok, false);
  assert.equal(ARDEN_GUARDIAN_SET.maxPieces, 6);
  assert.deepEqual([...ARDEN_GUARDIAN_SET.eligibleSlots], ['helm', 'armor', 'pants', 'gloves', 'boots', 'cape']);
});

// ---------------------------------------------------------------------------
// 2. ai_quickslot_auto_eat_v1.js
// ---------------------------------------------------------------------------
test('quickslot: defaults OFF for cook/elixir/explore, ON for hp/mp; enabled group auto-eat respects cooldown and empty qty', () => {
  assert.equal(QUICKSLOT_MODULE_VERSION, '1.2.0');
  assert.deepEqual({ ...AUTO_DEFAULT }, { cook: false, elixir: false, explore: false, hp: true, mp: true });
  const init = createQuickslotState({
    groups: {
      cook: [{ id: 'bread', qty: 1, durationMs: 60000 }],
      elixir: [{ id: 'haste', qty: 2, durationMs: 30000 }],
      explore: [{ id: 'torch_oil', qty: 1, durationMs: 45000 }],
    },
    potionSlots: {
      hp: { id: 'hp_potion_s', qty: 2, healAmount: 120 },
      mp: { id: 'mp_potion_s', qty: 2, restoreAmount: 80 },
    },
  });
  assert.equal(init.ok, true);
  assert.deepEqual(init.state.autoEnabled, { cook: false, elixir: false, explore: false, hp: true, mp: true });

  // Default OFF: stocked groups do not auto-eat until explicitly enabled.
  for (const groupId of ['cook', 'elixir', 'explore']) {
    const blocked = triggerQuickslotAutoEat(init.state, groupId, 1000);
    assert.equal(blocked.consumed, false, groupId);
    assert.equal(blocked.reason, 'AUTO_EAT_DISABLED', groupId);
  }
  // Legacy 'cooking' alias resolves to canonical 'cook' (still OFF by default).
  assert.equal(triggerQuickslotAutoEat(init.state, 'cooking', 1000).reason, 'AUTO_EAT_DISABLED');

  const enabled = toggleAutoChannel(init.state, 'cook', true);
  assert.equal(enabled.ok, true);
  assert.equal(enabled.state.autoEnabled.cook, true);
  assert.equal(enabled.state.autoEnabled.elixir, false);

  const r1 = triggerQuickslotAutoEat(enabled.state, 'cook', 1000);
  assert.equal(r1.consumed, true);
  assert.equal(r1.remainingQty, 0);

  const rCd = triggerQuickslotAutoEat(r1.state, 'cook', 2000);
  assert.equal(rCd.consumed, false);
  assert.equal(rCd.reason, 'COOLDOWN_ACTIVE');

  const rEmpty = triggerQuickslotAutoEat(r1.state, 'cook', 6000);
  assert.equal(rEmpty.consumed, false);
  assert.equal(rEmpty.reason, 'EMPTY_QUANTITY');
});

test('quickslot: HP/MP auto-potions are independent, trigger at <=35%, respect 1500ms cooldown & custom threshold', () => {
  const init = createQuickslotState({
    potionSlots: {
      hp: { id: 'hp_potion_s', qty: 2, healAmount: 100 },
      mp: { id: 'mp_potion_s', qty: 2, restoreAmount: 80 },
    },
  });
  assert.equal(init.ok, true);
  assert.equal(init.state.thresholds.hp, 0.35);
  assert.equal(init.state.thresholds.mp, 0.35);

  const above = evaluateAutoPotion(init.state, { currentHp: 36, maxHp: 100, nowMs: 1000 });
  assert.equal(above.consumed, false);
  assert.equal(above.reason, 'HP_ABOVE_THRESHOLD');

  const at35 = evaluateAutoPotion(init.state, { currentHp: 35, maxHp: 100, nowMs: 1000 });
  assert.equal(at35.consumed, true);
  assert.equal(at35.remainingQty, 1);
  assert.equal(at35.cooldownUntilMs, 2500); // canonical hp cooldown 1500ms
  // HP consumption does not touch the MP slot/cooldown.
  assert.equal(at35.state.potionSlots.mp.qty, 2);
  assert.equal(at35.state.cooldownUntilMs.mp, 0);

  const dup = evaluateAutoPotion(at35.state, { currentHp: 20, maxHp: 100, nowMs: 1500 });
  assert.equal(dup.consumed, false);
  assert.equal(dup.reason, 'COOLDOWN_ACTIVE');

  // MP channel works while HP is on cooldown, with its own slot/threshold.
  const mp = evaluateAutoMpPotion(at35.state, { currentMp: 35, maxMp: 100, currentHp: 90, maxHp: 100, nowMs: 1500 });
  assert.equal(mp.consumed, true);
  assert.equal(mp.remainingQty, 1);
  assert.equal(mp.state.potionSlots.hp.qty, 1);

  // Custom HP threshold (percent input) does not change the MP threshold.
  const custom = setPotionThreshold(mp.state, 50); // v1.2.0: transition from lineage head
  assert.equal(custom.state.thresholds.hp, 0.5);
  assert.equal(custom.state.thresholds.mp, 0.35);
  const at45 = evaluateAutoPotion(custom.state, { currentHp: 45, maxHp: 100, nowMs: 5000 });
  assert.equal(at45.consumed, true);
});

test('quickslot: serialize/deserialize preserves per-channel toggles and rejects corrupt JSON', () => {
  const init = createQuickslotState({
    autoEnabled: { cook: true, hp: false },
    potionThresholdPct: 40,
    potionSlots: {
      hp: { id: 'hp_potion_s', qty: 1, healAmount: 100 },
      mp: { id: 'mp_potion_s', qty: 1, restoreAmount: 80 },
    },
  });
  assert.equal(init.ok, true);
  const ser = serializeQuickslotState(init.state);
  assert.equal(ser.ok, true);
  const des = deserializeQuickslotState(ser.payload);
  assert.equal(des.ok, true);
  assert.deepEqual(des.state.autoEnabled, { cook: true, elixir: false, explore: false, hp: false, mp: true });
  assert.equal(des.state.potionThresholdPct, 40);
  assert.equal(des.state.potionSlots.hp.id, 'hp_potion_s');
  assert.equal(des.state.potionSlots.mp.id, 'mp_potion_s');

  const toggled = toggleAutoEat(des.state, true);
  assert.equal(toggled.state.autoEnabled.cook, true);
  assert.equal(toggled.state.autoEnabled.elixir, true);
  assert.equal(toggled.state.autoEnabled.explore, true);
  assert.equal(deserializeQuickslotState('{broken').reason, 'CORRUPT_JSON');
  assert.equal(deserializeQuickslotState(JSON.stringify({ specId: 'wrong' })).reason, 'SPEC_ID_MISMATCH');
});

// ---------------------------------------------------------------------------
// 3. ai_act1_story_unlock_v1.js
// ---------------------------------------------------------------------------
// v1.1.0: a receipt is only a claim. Every transition also needs a
// hostContext built by trusted host code (its own save head + event record
// bound to account/save/revision/state digest/from-to). These helpers
// simulate that trusted host issuing events from its own ledger; the
// receipt is the client-visible claim and hostContext is not copied from it.
const issueStoryClaim = (state, targetStep, receiptId, hostEventId) => {
  const payload = {
    namespace: RECEIPT_NAMESPACES.story,
    receiptId,
    hostEventId,
    kind: ACT1_STEPS[targetStep - 1].id,
    accountId: state.accountId,
    saveId: state.saveId,
    expectedSaveRevision: state.saveRevision,
    expectedStateDigest: state.stateDigest,
    fromStep: targetStep - 1,
    toStep: targetStep,
    fromStage: 0,
    toStage: targetStep === 3 ? 1 : 0,
    bossId: null,
    emberId: null,
  };
  return {
    payload,
    receipt: { ...payload, verified: true },
    hostContext: {
      accountId: state.accountId,
      saveId: state.saveId,
      saveRevision: state.saveRevision,
      stateDigest: state.stateDigest,
      event: { ...payload },
    },
  };
};
const issueLanternClaim = (state, targetStage, receiptId, hostEventId, bossId, emberId) => {
  const payload = {
    namespace: RECEIPT_NAMESPACES.lantern,
    receiptId,
    hostEventId,
    kind: HOST_EVENT_KINDS.bossEmberAbsorbed,
    accountId: state.accountId,
    saveId: state.saveId,
    expectedSaveRevision: state.saveRevision,
    expectedStateDigest: state.stateDigest,
    fromStep: 3,
    toStep: 3,
    fromStage: targetStage - 1,
    toStage: targetStage,
    bossId,
    emberId,
  };
  return {
    payload,
    receipt: { ...payload, verified: true },
    hostContext: {
      accountId: state.accountId,
      saveId: state.saveId,
      saveRevision: state.saveRevision,
      stateDigest: state.stateDigest,
      event: { ...payload },
    },
  };
};
// Exact replay is presented against the current host save head.
const replayHostContext = (state, payload) => ({
  accountId: state.accountId,
  saveId: state.saveId,
  saveRevision: state.saveRevision,
  stateDigest: state.stateDigest,
  event: { ...payload },
});

test('act1: strict 1->2->3 story unlock & Goddess Lantern 3-stage monotonic evolution (hostContext-bound)', () => {
  assert.equal(STORY_MODULE_VERSION, '1.2.0');
  // v1.1.0: state creation requires an explicit account/save/revision binding.
  assert.equal(createAct1StoryState().ok, false);
  const created = createAct1StoryState({ accountId: 'account-1', saveId: 'save-1', saveRevision: 41 });
  assert.equal(created.ok, true);
  const s0 = created.state;

  const skip = issueStoryClaim(s0, 2, 'r2', 'e2');
  assert.equal(advanceAct1StoryStep(s0, 2, skip.receipt, skip.hostContext).reason, 'STEP_ORDER_VIOLATION');

  // verified:true alone is not evidence: no host event -> no unlock.
  const claim1 = issueStoryClaim(s0, 1, 'r1', 'e1');
  const noHost = advanceAct1StoryStep(s0, 1, claim1.receipt, undefined);
  assert.equal(noHost.ok, false);
  assert.equal(noHost.reason, 'HOST_EVENT_REQUIRED');
  assert.strictEqual(noHost.state, s0);
  assert.equal(
    advanceAct1StoryStep(s0, 1, { ...claim1.receipt, verified: false }, claim1.hostContext).reason,
    'RECEIPT_NOT_VERIFIED',
  );

  const s1 = advanceAct1StoryStep(s0, 1, claim1.receipt, claim1.hostContext);
  assert.equal(s1.ok, true);
  assert.deepEqual(s1.state.unlockedSkills, ['basic_attack']);
  assert.equal(s1.state.saveRevision, 42);

  // Exact replay of step 1 against the current host head is idempotent.
  const s1Dup = advanceAct1StoryStep(s1.state, 1, claim1.receipt, replayHostContext(s1.state, claim1.payload));
  assert.equal(s1Dup.ok, true);
  assert.equal(s1Dup.idempotent, true);
  assert.equal(s1Dup.changed, false);
  assert.equal(s1Dup.reward, null);

  const claim2 = issueStoryClaim(s1.state, 2, 'r2', 'e2');
  const s2 = advanceAct1StoryStep(s1.state, 2, claim2.receipt, claim2.hostContext);
  assert.equal(s2.ok, true);
  assert.deepEqual(s2.state.unlockedSkills, ['basic_attack', 'primary_9oclock']);

  // Cannot evolve lantern before the shrine grant (step 3).
  const early = issueLanternClaim(s2.state, 2, 'er0', 'ee0', 'boss0', 'ember0');
  assert.equal(evolveGoddessLantern(s2.state, 2, early.receipt, early.hostContext).reason, 'LANTERN_NOT_GRANTED');

  const claim3 = issueStoryClaim(s2.state, 3, 'r3', 'e3');
  const s3 = advanceAct1StoryStep(s2.state, 3, claim3.receipt, claim3.hostContext);
  assert.equal(s3.ok, true);
  assert.deepEqual(s3.state.unlockedSkills, ['basic_attack', 'primary_9oclock', 'ultimate_12oclock']);
  assert.equal(s3.state.lanternStage, 1);
  assert.equal(s3.state.lanternStageLabelKo, '꺼져가는 불씨');

  // Cannot skip stage 1 -> 3.
  const skipLantern = issueLanternClaim(s3.state, 3, 'er2', 'ee2', 'boss2', 'ember2');
  assert.equal(evolveGoddessLantern(s3.state, 3, skipLantern.receipt, skipLantern.hostContext).reason, 'LANTERN_SKIP_BLOCKED');

  const claimE2 = issueLanternClaim(s3.state, 2, 'er1', 'ee1', 'boss1', 'ember_boss1');
  // Fabricated ember claim without a host boss event cannot evolve.
  assert.equal(evolveGoddessLantern(s3.state, 2, claimE2.receipt, undefined).reason, 'HOST_EVENT_REQUIRED');
  const e2 = evolveGoddessLantern(s3.state, 2, claimE2.receipt, claimE2.hostContext);
  assert.equal(e2.ok, true);
  assert.equal(e2.state.lanternStageLabelKo, '성화의 등불');

  // Cannot regress 2 -> 1.
  const regress = issueLanternClaim(e2.state, 1, 'er_bad', 'ee_bad', 'boss_bad', 'ember_bad');
  assert.equal(evolveGoddessLantern(e2.state, 1, regress.receipt, regress.hostContext).reason, 'LANTERN_REGRESSION_BLOCKED');

  // Exact replay of the stage-2 ember claim is idempotent (no second reward).
  const e2Dup = evolveGoddessLantern(e2.state, 2, claimE2.receipt, replayHostContext(e2.state, claimE2.payload));
  assert.equal(e2Dup.ok, true);
  assert.equal(e2Dup.idempotent, true);
  assert.equal(e2Dup.changed, false);
  assert.equal(e2Dup.reward, null);

  const claimE3 = issueLanternClaim(e2.state, 3, 'er2', 'ee2', 'boss2', 'ember_boss2');
  const e3 = evolveGoddessLantern(e2.state, 3, claimE3.receipt, claimE3.hostContext);
  assert.equal(e3.ok, true);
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
