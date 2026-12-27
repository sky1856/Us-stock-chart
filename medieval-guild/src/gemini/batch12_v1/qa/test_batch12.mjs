import test from 'node:test';
import assert from 'node:assert/strict';
import { PROMOTION_BRANCHES, listBranchesForClass, createCharacterClassState, promoteCharacter, advanceFinalPromotion, changePromotionWithScroll } from '../job_promotion_tree_v1.mjs';
import { TOTAL_SKILL_COUNT, ALL_SKILL_IDS, SKILL_CATALOG, SKILL_RARITIES, getSkillById, listSkillsByBranch, listSharedAuras, listDropPool } from '../skill_catalog_65_v1.mjs';
import { canUseSkillBook, applySkillBook, booksRequiredForNextLevel, computeSkillPowerMultiplier } from '../skill_book_rules_v1.mjs';
import { purchaseFromShop, rollDropBook, sellBookToNpc, DROP_RARITIES } from '../skill_shop_drop_ledger_v1.mjs';
import { createSharedStashState, depositToSharedStash, withdrawFromSharedStash, serializeSharedStash, restoreSharedStash } from '../shared_stash_ledger_v1.mjs';
const hc = (r, t, x = {}) => ({ accountId: 'a1', characterId: 'c1', expectedRevision: r, txId: t, ...x });
test('promotion: hostContext-bound candidate flow, forged tier state rejected', () => {
  assert.equal(Object.keys(PROMOTION_BRANCHES).length, 10);
  assert.equal(listBranchesForClass('warrior').branches.length, 3);
  const init = createCharacterClassState({ accountId: 'a1', characterId: 'c1', baseClass: 'rogue' });
  assert.equal(init.ok, true); assert.equal(init.applied, false);
  const forged = { ...init.state, branchId: 'blademaster', promotionTier: 1, locked: true };
  assert.equal(advanceFinalPromotion(forged, { hostContext: hc(0, 'fx', { questReceiptId: 'q1', questId: 'final' }) }).ok, false);
  const p1 = promoteCharacter(init.state, { branchId: 'blademaster', hostContext: hc(0, 't1') });
  assert.equal(p1.ok, true); assert.equal(p1.hostCasCandidate.txId, 't1');
  assert.equal(advanceFinalPromotion(p1.state, { hostContext: hc(1, 't2') }).ok, false);
  const p2 = advanceFinalPromotion(p1.state, { hostContext: hc(1, 't2', { questReceiptId: 'q1', questId: 'final_blademaster' }) });
  assert.equal(p2.ok, true); assert.equal(p2.state.promotionTier, 2);
  const ch = changePromotionWithScroll(p2.state, { targetBranchId: 'assassin', hostContext: hc(2, 't3', { scrollItemUid: 'scroll-1', npcId: 'npc-1', distanceM: 2 }) });
  assert.equal(ch.ok, true); assert.equal(ch.resetPolicy.preserveSharedAuras, true);
  const { proxy, revoke } = Proxy.revocable({}, {}); revoke();
  assert.equal(createCharacterClassState(proxy).ok, false);
});
test('catalog: 65 skills, no mythic canon, drop pool actual ids', () => {
  assert.equal(TOTAL_SKILL_COUNT, 65); assert.equal(ALL_SKILL_IDS.length, 65);
  assert.equal(SKILL_RARITIES.includes('mythic'), false);
  for (const b of Object.keys(PROMOTION_BRANCHES)) assert.equal(listSkillsByBranch(b).skills.length, 6);
  assert.equal(listSharedAuras().auras.length, 5);
  assert.equal(listDropPool({ rarity: 'mythic' }).ok, false);
  assert.deepEqual(listDropPool({ branchId: 'sage', rarity: 'legendary' }).skillIds, ['sk_sage_grand_sigil']);
  assert.equal(getSkillById({ toString: () => 'aura_flame' }).ok, false);
});
test('skill book: catalog-derived, forged aura claim and duplicates cap', () => {
  assert.equal(canUseSkillBook({ skillId: 'sk_archmage_solar_cataclysm', characterClass: 'warrior', isSharedAura: true }).ok, false);
  assert.equal(canUseSkillBook({ skillId: 'aura_flame', characterClass: 'not-class', characterBranch: 'not-branch' }).ok, false);
  assert.equal(canUseSkillBook({ skillId: 'aura_flame', characterClass: 'warrior' }).ok, true);
  const a = applySkillBook({ skillId: 'aura_flame', characterClass: 'warrior', currentLevel: 4, storedDuplicates: 1000, booksQty: 100, itemUid: 'u1', txId: 'bt1', expectedRevision: 0, accountId: 'a1', characterId: 'c1' });
  assert.equal(a.ok, true); assert.ok(a.storedDuplicates <= 1000); assert.ok(a.overflowBooks > 0);
  assert.equal(a.applied, false); assert.equal(a.hostCasCandidate.itemUid, 'u1');
  assert.equal(booksRequiredForNextLevel(0).requiredBooks, 1);
  assert.ok(computeSkillPowerMultiplier(10).multiplier > 1);
});
test('shop/drop: no mythic, drop skillId rarity match, sell evidence bound', () => {
  assert.equal(DROP_RARITIES.includes('mythic'), false);
  const buy = purchaseFromShop({ itemId: 'book_common', qty: 1, currentGold: 1000, txId: 'st1', expectedRevision: 0, accountId: 'a1', characterId: 'c1' });
  assert.equal(buy.ok, true); assert.equal(buy.applied, false);
  for (let seed = 0; seed < 300; seed++) {
    const d = rollDropBook({ source: 'boss', seed, txId: 'dt' + seed, expectedRevision: 0, accountId: 'a1', characterId: 'c1' });
    assert.equal(d.ok, true);
    assert.equal(SKILL_CATALOG[d.skillId].rarity, d.rarity);
    assert.notEqual(d.rarity, 'mythic');
  }
  assert.equal(sellBookToNpc({ rarity: 'mythic', qty: 999, currentGold: 0 }).ok, false);
  const sell = sellBookToNpc({ skillId: 'sk_sage_grand_sigil', qty: 1, itemUid: 'u9', currentGold: 0, txId: 'st2', expectedRevision: 1, accountId: 'a1', characterId: 'c1' });
  assert.equal(sell.ok, true); assert.equal(sell.goldGained, 1500);
});
test('stash: account/character bound, whitelist, restore expected values', () => {
  const st = createSharedStashState({ accountId: 'a1', characterIds: ['c1', 'c2'] });
  assert.equal(st.ok, true);
  assert.equal(depositToSharedStash(st.state, { accountId: 'a1', characterId: 'outsider', item: { itemUid: 'i1', itemId: 'book_common', qty: 1 }, txId: 'tt1', expectedRevision: 0 }).ok, false);
  assert.equal(depositToSharedStash(st.state, { accountId: 'a1', characterId: 'c1', item: { itemUid: 'i1', itemId: 'unregistered', qty: 1 }, txId: 'tt1', expectedRevision: 0 }).ok, false);
  const d = depositToSharedStash(st.state, { accountId: 'a1', characterId: 'c1', item: { itemUid: 'i1', itemId: 'book_common', qty: 1 }, txId: 'tt1', expectedRevision: 0 });
  assert.equal(d.ok, true);
  const w = withdrawFromSharedStash(d.state, { accountId: 'a1', characterId: 'c2', itemUid: 'i1', txId: 'tt2', expectedRevision: 1 });
  assert.equal(w.ok, true);
  assert.equal(withdrawFromSharedStash(w.state, { accountId: 'a1', characterId: 'c1', itemUid: 'i1', txId: 'tt3', expectedRevision: 2 }).ok, false);
  const ser = serializeSharedStash(w.state);
  assert.equal(ser.ok, true);
  const json = ser.json ?? ser.serialized ?? ser.snapshot;
  assert.equal(restoreSharedStash(json, { expectedAccountId: 'a2', expectedRevision: 2 }).ok, false);
  assert.equal(restoreSharedStash(json, { expectedAccountId: 'a1', expectedRevision: 2 }).ok, true);
  const { proxy, revoke } = Proxy.revocable({}, {}); revoke();
  assert.equal(createSharedStashState(proxy).ok, false);
});
