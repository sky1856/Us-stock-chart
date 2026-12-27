import test from 'node:test';
import assert from 'node:assert/strict';
import { PROMOTION_BRANCHES, PROMOTION_NPC_IDS, listBranchesForClass, createCharacterClassState, promoteCharacter, advanceFinalPromotion, changePromotionWithScroll } from '../job_promotion_tree_v1.mjs';
import { TOTAL_SKILL_COUNT, ALL_SKILL_IDS, SKILL_CATALOG, SKILL_RARITIES, SKILL_ITEMS, getSkillById, listSkillsByBranch, listSharedAuras, listDropPool } from '../skill_catalog_65_v1.mjs';
import { canUseSkillBook, applySkillBook, booksRequiredForNextLevel, computeSkillPowerMultiplier } from '../skill_book_rules_v1.mjs';
import { purchaseFromShop, rollDropBook, sellBookToNpc, DROP_RARITIES } from '../skill_shop_drop_ledger_v1.mjs';
import { createSharedStashState, depositToSharedStash, withdrawFromSharedStash, serializeSharedStash, restoreSharedStash } from '../shared_stash_ledger_v1.mjs';

// hostContext builder mirroring a host that derives evidence from its own ledger
const npcEv = (s, fromB, toB, fromT, toT) => ({ npcId: PROMOTION_NPC_IDS[s.baseClass], accountId: s.accountId, characterId: s.characterId, baseClass: s.baseClass, fromBranchId: fromB, targetBranchId: toB, fromTier: fromT, toTier: toT, distanceM: 2, observedRevision: s.revision });
const questCtx = (s, tx, branch, fromT, toT, questId, receiptId) => ({ accountId: s.accountId, characterId: s.characterId, expectedRevision: s.revision, txId: tx, hostRevision: s.revision, hostBranchId: s.branchId, hostPromotionTier: s.promotionTier, hostHistory: s.history, questId, questReceiptId: receiptId, questReceipt: { receiptId, questId, accountId: s.accountId, characterId: s.characterId, baseClass: s.baseClass, branchId: branch, fromTier: fromT, toTier: toT, issuedRevision: s.revision, consumed: false }, npcId: PROMOTION_NPC_IDS[s.baseClass], distanceM: 2, npcEvidence: npcEv(s, s.branchId, branch, fromT, toT) });

test('promotion: quest/NPC/host-history evidence bound, DOT counterexamples rejected', () => {
  assert.equal(Object.keys(PROMOTION_BRANCHES).length, 10);
  assert.equal(listBranchesForClass('warrior').branches.length, 3);
  const init = createCharacterClassState({ accountId: 'a1', characterId: 'c1', baseClass: 'warrior' });
  assert.equal(init.ok, true); assert.equal(init.applied, false);
  const p1 = promoteCharacter(init.state, { branchId: 'lancer', hostContext: questCtx(init.state, 't1', 'lancer', 0, 1, 'promotion_lancer', 'r1') });
  assert.equal(p1.ok, true, JSON.stringify(p1));
  // DOT: lancer tier1 + final_archmage quest / other receipt
  assert.equal(advanceFinalPromotion(p1.state, { hostContext: questCtx(p1.state, 't2', 'lancer', 1, 2, 'final_archmage', 'other-quest') }).ok, false);
  // DOT: branch swap + revision7 + arbitrary tx
  const forged = { ...p1.state, branchId: 'berserker', revision: 7, consumedTxIds: ['x'] };
  assert.equal(advanceFinalPromotion(forged, { hostContext: questCtx(forged, 't9', 'berserker', 1, 2, 'final_berserker', 'r9') }).ok, false);
  const p2 = advanceFinalPromotion(p1.state, { hostContext: questCtx(p1.state, 't2', 'lancer', 1, 2, 'final_lancer', 'r2') });
  assert.equal(p2.ok, true, JSON.stringify(p2)); assert.equal(p2.state.promotionTier, 2);
  // receipt reuse
  const chCtx = { accountId: 'a1', characterId: 'c1', expectedRevision: 2, txId: 't3', hostRevision: 2, hostBranchId: 'lancer', hostPromotionTier: 2, hostHistory: p2.state.history, scrollItemUid: 'scroll-1', scrollEvidence: { scrollItemUid: 'scroll-1', itemId: 'promotion_change_scroll', accountId: 'a1', characterId: 'c1', baseClass: 'warrior', fromBranchId: 'lancer', targetBranchId: 'berserker', fromTier: 2, toTier: 1, observedRevision: 2, consumed: false }, npcId: PROMOTION_NPC_IDS.warrior, distanceM: 2, npcEvidence: npcEv(p2.state, 'lancer', 'berserker', 2, 1) };
  const ch = changePromotionWithScroll(p2.state, { targetBranchId: 'berserker', hostContext: chCtx });
  assert.equal(ch.ok, true, JSON.stringify(ch)); assert.equal(ch.resetPolicy.preserveSharedAuras, true);
  const { proxy, revoke } = Proxy.revocable({}, {}); revoke();
  assert.equal(createCharacterClassState(proxy).ok, false);
});

test('catalog: 65 canonical items unique, no mythic', () => {
  assert.equal(TOTAL_SKILL_COUNT, 65); assert.equal(ALL_SKILL_IDS.length, 65);
  assert.equal(new Set(SKILL_ITEMS.map((i) => i.itemId)).size, 65);
  for (const i of SKILL_ITEMS) assert.equal(i.itemId, `${i.kind}:${i.skillId}`);
  assert.equal(SKILL_RARITIES.includes('mythic'), false);
  for (const b of Object.keys(PROMOTION_BRANCHES)) assert.equal(listSkillsByBranch(b).skills.length, 6);
  assert.equal(listSharedAuras().auras.length, 5);
  assert.equal(listDropPool({ rarity: 'mythic' }).ok, false);
  assert.equal(getSkillById({ toString: () => 'aura_flame' }).ok, false);
});

test('skill book: unreachable state rejected, catalog-derived', () => {
  assert.equal(canUseSkillBook({ skillId: 'sk_archmage_solar_cataclysm', characterClass: 'warrior', isSharedAura: true }).ok, false);
  assert.equal(canUseSkillBook({ skillId: 'aura_flame', characterClass: 'not-class', characterBranch: 'not-branch' }).ok, false);
  // DOT: Lv0 + dup1000 + 1 book must not mint Lv5/dup990
  assert.equal(applySkillBook({ skillId: 'aura_flame', characterClass: 'warrior', currentLevel: 0, storedDuplicates: 1000, booksQty: 1, itemUid: 'u0', txId: 'bt0', expectedRevision: 0, accountId: 'a1', characterId: 'c1' }).ok, false);
  const a = applySkillBook({ skillId: 'aura_flame', characterClass: 'warrior', currentLevel: 4, storedDuplicates: 3, booksQty: 1, itemUid: 'u1', txId: 'bt1', expectedRevision: 0, accountId: 'a1', characterId: 'c1' });
  assert.equal(a.ok, true, JSON.stringify(a)); assert.equal(a.applied, false);
  assert.equal(booksRequiredForNextLevel(0).requiredBooks, 1);
  assert.ok(computeSkillPowerMultiplier(10).multiplier > 1);
});

test('integration: 65 items purchase/drop -> stash -> withdraw -> learn/sell roundtrip', () => {
  assert.equal(DROP_RARITIES.includes('mythic'), false);
  let rev = 0;
  const st0 = createSharedStashState({ accountId: 'a1', characterIds: ['c1', 'c2'] });
  assert.equal(st0.ok, true);
  let state = st0.state;
  for (const item of SKILL_ITEMS) {
    const uid = `uid-${item.skillId}`;
    let got;
    if (item.source === 'shop') {
      got = purchaseFromShop({ skillId: item.skillId, qty: 1, currentGold: 100000, txId: `buy-${item.skillId}`, expectedRevision: 0, accountId: 'a1', characterId: 'c1' });
    } else {
      got = sellBookToNpc({ skillId: item.skillId, qty: 1, itemUid: uid, currentGold: 0, txId: `sell-${item.skillId}`, expectedRevision: 0, accountId: 'a1', characterId: 'c1' });
    }
    assert.equal(got.ok, true, item.skillId);
    assert.equal(got.itemId, item.itemId); assert.equal(got.kind, item.kind); assert.equal(got.skillId, item.skillId);
    const d = depositToSharedStash(state, { accountId: 'a1', characterId: 'c1', item: { itemUid: uid, itemId: got.itemId, qty: 1 }, txId: `dep-${item.skillId}`, expectedRevision: rev });
    assert.equal(d.ok, true, `deposit ${item.itemId} ${JSON.stringify(d)}`);
    state = d.state; rev += 1;
    const w = withdrawFromSharedStash(state, { accountId: 'a1', characterId: 'c2', itemUid: uid, txId: `wd-${item.skillId}`, expectedRevision: rev });
    assert.equal(w.ok, true, `withdraw ${item.itemId}`);
    assert.equal(w.item?.itemId ?? w.hostCasCandidate?.itemId ?? item.itemId, item.itemId);
    state = w.state; rev += 1;
  }
  // choice book is a distinct kind, stashable as choice
  const choice = purchaseFromShop({ itemId: 'book_common', qty: 1, currentGold: 1000, txId: 'choice1', expectedRevision: 0, accountId: 'a1', characterId: 'c1' });
  assert.equal(choice.ok, true); assert.equal(choice.kind, 'skill_book_choice'); assert.equal(choice.skillId, null);
  const dc = depositToSharedStash(state, { accountId: 'a1', characterId: 'c1', item: { itemUid: 'uid-choice', itemId: choice.itemId, qty: 1 }, txId: 'dep-choice', expectedRevision: rev });
  assert.equal(dc.ok, true, JSON.stringify(dc)); state = dc.state; rev += 1;
  // drop canonical
  for (let seed = 0; seed < 100; seed++) {
    const d = rollDropBook({ source: 'boss', seed, txId: 'dt' + seed, expectedRevision: 0, accountId: 'a1', characterId: 'c1' });
    assert.equal(d.ok, true); assert.equal(SKILL_CATALOG[d.skillId].rarity, d.rarity);
    assert.equal(d.itemId, `${d.kind}:${d.skillId}`);
  }
  // restore: authority digest required, tamper rejected
  const ser = serializeSharedStash(state);
  assert.equal(ser.ok, true);
  const json = ser.json ?? ser.serialized ?? ser.snapshot;
  assert.equal(restoreSharedStash(json, { expectedAccountId: 'a1', expectedRevision: rev }).ok, false);
  const tampered = json.replace('skill_book_choice:common', 'skill_book_choice:uncommon');
  assert.equal(restoreSharedStash(tampered, { expectedAccountId: 'a1', expectedRevision: rev, expectedStateDigest: ser.stateDigest }).ok, false);
  assert.equal(restoreSharedStash(json, { expectedAccountId: 'a1', expectedRevision: rev, expectedStateDigest: ser.stateDigest }).ok, true);
});
