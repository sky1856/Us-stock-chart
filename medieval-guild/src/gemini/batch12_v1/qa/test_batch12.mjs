import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PROMOTION_BRANCHES,
  listBranchesForClass,
  createCharacterClassState,
  promoteCharacter,
  advanceFinalPromotion,
  changePromotionWithScroll,
} from '../job_promotion_tree_v1.mjs';
import {
  TOTAL_SKILL_COUNT,
  ALL_SKILL_IDS,
  getSkillById,
  listSkillsByBranch,
  listSharedAuras,
} from '../skill_catalog_65_v1.mjs';
import {
  canUseSkillBook,
  applySkillBook,
  booksRequiredForNextLevel,
  computeSkillPowerMultiplier,
} from '../skill_book_rules_v1.mjs';
import {
  purchaseFromShop,
  rollDropBook,
  sellBookToNpc,
  MAX_GOLD,
} from '../skill_shop_drop_ledger_v1.mjs';
import {
  createSharedStashState,
  depositToSharedStash,
  withdrawFromSharedStash,
  serializeSharedStash,
  restoreSharedStash,
} from '../shared_stash_ledger_v1.mjs';

test('job_promotion_tree: 4 classes -> 10 branches, locked promotion, final tier, scroll change reset policy', () => {
  assert.equal(Object.keys(PROMOTION_BRANCHES).length, 10);
  assert.equal(listBranchesForClass('warrior').branches.length, 3);
  assert.equal(listBranchesForClass('archer').branches.length, 2);
  assert.equal(listBranchesForClass('mage').branches.length, 2);
  assert.equal(listBranchesForClass('rogue').branches.length, 3);

  const init = createCharacterClassState({ characterId: 'char-1', baseClass: 'rogue' });
  assert.equal(init.ok, true);
  assert.equal(init.applied, false);

  // Wrong class branch rejected
  assert.equal(promoteCharacter(init.state, { branchId: 'shield_knight', txId: 't0' }).error, 'BRANCH_CLASS_MISMATCH');

  const p1 = promoteCharacter(init.state, { branchId: 'blademaster', txId: 't1' });
  assert.equal(p1.ok, true);
  assert.equal(p1.state.locked, true);
  assert.equal(p1.weaponLine, 'twinblade');

  // Cannot re-promote directly without scroll
  assert.equal(promoteCharacter(p1.state, { branchId: 'assassin', txId: 't2' }).error, 'ALREADY_PROMOTED_USE_CHANGE_SCROLL');

  // Final promotion requires quest evidence
  assert.equal(advanceFinalPromotion(p1.state, { txId: 't3', meetsQuestRequirement: false }).error, 'QUEST_REQUIREMENT_NOT_MET');
  const p2 = advanceFinalPromotion(p1.state, { txId: 't4', meetsQuestRequirement: true });
  assert.equal(p2.ok, true);
  assert.equal(p2.state.promotionTier, 2);

  // Change promotion requires scroll + village NPC
  assert.equal(changePromotionWithScroll(p2.state, { targetBranchId: 'assassin', txId: 't5', hasChangeScroll: false, atVillageNpc: true }).error, 'CHANGE_SCROLL_REQUIRED');
  assert.equal(changePromotionWithScroll(p2.state, { targetBranchId: 'assassin', txId: 't6', hasChangeScroll: true, atVillageNpc: false }).error, 'VILLAGE_NPC_REQUIRED');
  const ch = changePromotionWithScroll(p2.state, { targetBranchId: 'assassin', txId: 't7', hasChangeScroll: true, atVillageNpc: true });
  assert.equal(ch.ok, true);
  assert.equal(ch.state.branchId, 'assassin');
  assert.equal(ch.resetPolicy.resetBranchSkills, true);
  assert.equal(ch.resetPolicy.preserveSharedAuras, true);

  // Revoked Proxy MUST NOT throw
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  const rRev = createCharacterClassState(proxy);
  assert.equal(rRev.ok, false);
  assert.equal(rRev.error, 'INVALID_INPUT');
});

test('skill_catalog_65: exact 65 skills (10x6 + 5 shared auras), separate FX layer', () => {
  assert.equal(TOTAL_SKILL_COUNT, 65);
  assert.equal(ALL_SKILL_IDS.length, 65);

  for (const branchId of Object.keys(PROMOTION_BRANCHES)) {
    const res = listSkillsByBranch(branchId);
    assert.equal(res.ok, true);
    assert.equal(res.skills.length, 6);
    assert.equal(res.skills.filter((s) => s.source === 'shop').length, 3);
    assert.equal(res.skills.filter((s) => s.source === 'drop').length, 3);
  }

  const auras = listSharedAuras().auras;
  assert.equal(auras.length, 5);
  for (const a of auras) {
    assert.equal(a.sharedAllClasses, true);
    assert.equal(a.fxLayer, 'character_body_feet_only');
    assert.equal(a.separateFromWeaponFx, true);
  }

  assert.equal(getSkillById('unknown').error, 'UNKNOWN_SKILL_ID');
});

test('skill_book_rules: wrong_class blocked, shared aura allowed, duplicates level up', () => {
  const wrong = canUseSkillBook({
    characterClass: 'warrior',
    characterBranch: 'lancer',
    bookBaseClass: 'mage',
    bookBranchId: 'archmage',
    isSharedAura: false,
  });
  assert.equal(wrong.ok, false);
  assert.equal(wrong.reason, 'wrong_class');

  const aura = canUseSkillBook({
    characterClass: 'warrior',
    characterBranch: 'lancer',
    bookBaseClass: null,
    bookBranchId: null,
    isSharedAura: true,
  });
  assert.equal(aura.ok, true);
  assert.equal(aura.reason, 'shared_aura_allowed');

  // Learn Lv1 then upgrade with duplicates
  const learn = applySkillBook({
    characterClass: 'rogue',
    characterBranch: 'blademaster',
    bookBaseClass: 'rogue',
    bookBranchId: 'blademaster',
    isSharedAura: false,
    currentLevel: 0,
    booksQty: 4, // 1 learns Lv1, 1 upgrades Lv1->Lv2, 2 upgrades Lv2->Lv3
    maxLevel: 10,
    revision: 0,
  });
  assert.equal(learn.ok, true);
  assert.equal(learn.newLevel, 3);
  assert.equal(learn.leveledUp, 2);
  assert.equal(learn.storedDuplicates, 0);
  assert.equal(booksRequiredForNextLevel(3).requiredBooks, 3);
  assert.equal(computeSkillPowerMultiplier(3).multiplier, 1.24);
});

test('skill_shop_drop_ledger: shop vs drop separation, gold overflow, deterministic drop', () => {
  const buy = purchaseFromShop({
    itemId: 'promotion_change_scroll',
    qty: 1,
    currentGold: 2000,
    txId: 'shop-1',
    revision: 0,
    consumedTxIds: [],
  });
  assert.equal(buy.ok, true);
  assert.equal(buy.remainingGold, 500);

  assert.equal(purchaseFromShop({
    itemId: 'legendary_book',
    qty: 1,
    currentGold: 99999,
    txId: 'shop-2',
    revision: 0,
  }).error, 'NOT_SOLD_IN_SHOP');

  assert.equal(purchaseFromShop({
    itemId: 'book_common',
    qty: 0,
    currentGold: 1000,
    txId: 'shop-3',
  }).error, 'INVALID_QTY');

  assert.equal(sellBookToNpc({ rarity: 'mythic', qty: 1, currentGold: MAX_GOLD }).error, 'GOLD_OVERFLOW');

  const drop = rollDropBook({
    source: 'boss',
    seed: 12345,
    salt: 0,
    bookBaseClass: 'mage',
    auraElement: null,
    txId: 'drop-1',
  });
  assert.equal(drop.ok, true);
  assert.equal(drop.crossClassAllowed, true);
  assert.equal(drop.transferableToSharedStash, true);
});

test('shared_stash_ledger: deposit, duplicate/tx guard, withdraw, serialize/restore, revoked Proxy', () => {
  const init = createSharedStashState({ accountId: 'acc-1', maxSlots: 2 });
  assert.equal(init.ok, true);

  const d1 = depositToSharedStash(init.state, {
    txId: 'st-1',
    item: { itemUid: 'uid-book-1', itemId: 'sk_archmage_solar_cataclysm', kind: 'skill_book', qty: 1, targetClass: 'mage', depositedBy: 'char-warrior' },
  });
  assert.equal(d1.ok, true);

  // Duplicate UID / duplicate tx blocked
  assert.equal(depositToSharedStash(d1.state, {
    txId: 'st-2',
    item: { itemUid: 'uid-book-1', itemId: 'sk_archmage_solar_cataclysm', kind: 'skill_book', qty: 1, targetClass: 'mage', depositedBy: 'char-warrior' },
  }).error, 'DUPLICATE_ITEM_UID');
  assert.equal(depositToSharedStash(d1.state, {
    txId: 'st-1',
    item: { itemUid: 'uid-book-2', itemId: 'aura_flame', kind: 'aura_book', qty: 1, targetClass: null, depositedBy: 'char-warrior' },
  }).error, 'DUPLICATE_TX_ID');

  const d2 = depositToSharedStash(d1.state, {
    txId: 'st-3',
    item: { itemUid: 'uid-book-2', itemId: 'aura_flame', kind: 'aura_book', qty: 1, targetClass: null, depositedBy: 'char-warrior' },
  });
  assert.equal(d2.ok, true);

  // Slot cap enforced
  assert.equal(depositToSharedStash(d2.state, {
    txId: 'st-4',
    item: { itemUid: 'uid-book-3', itemId: 'aura_frost', kind: 'aura_book', qty: 1, targetClass: null, depositedBy: 'char-warrior' },
  }).error, 'STASH_FULL');

  // Serialize & restore round-trip
  const ser = serializeSharedStash(d2.state);
  assert.equal(ser.ok, true);
  const rest = restoreSharedStash(ser.json);
  assert.equal(rest.ok, true);
  assert.equal(rest.state.items.length, 2);

  // Withdraw by alt character
  const wd = withdrawFromSharedStash(rest.state, { txId: 'st-5', itemUid: 'uid-book-1', withdrawnBy: 'char-mage' });
  assert.equal(wd.ok, true);
  assert.equal(wd.state.items.length, 1);

  // Revoked Proxy safety
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.equal(depositToSharedStash(proxy, { txId: 'x', item: {} }).ok, false);
});
