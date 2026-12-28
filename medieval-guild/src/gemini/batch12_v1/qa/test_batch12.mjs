import test from 'node:test';
import assert from 'node:assert/strict';
import { PROMOTION_BRANCHES, PROMOTION_NPC_IDS, HOST_PROMOTION_NPC_IDS, HOST_BASE_CLASSES, HOST_CLASS_TO_MODULE_CLASS, MODULE_CLASS_TO_HOST_CLASS, toModuleClassId, toHostClassId, listBranchesForClass, createCharacterClassState, promoteCharacter, advanceFinalPromotion, changePromotionWithScroll } from '../job_promotion_tree_v1.mjs';
import { TOTAL_SKILL_COUNT, ALL_SKILL_IDS, SKILL_CATALOG, SKILL_RARITIES, SKILL_ITEMS, HOST_BRANCH_BASE_CLASS, getSkillById, listSkillsByBranch, listSharedAuras, listDropPool } from '../skill_catalog_65_v1.mjs';
import { canUseSkillBook, applySkillBook, redeemSkillBookChoice, booksRequiredForNextLevel, computeSkillPowerMultiplier } from '../skill_book_rules_v1.mjs';
import { purchaseFromShop, rollDropBook, sellBookToNpc, DROP_RARITIES } from '../skill_shop_drop_ledger_v1.mjs';
import { createSharedStashState, depositToSharedStash, withdrawFromSharedStash, serializeSharedStash, restoreSharedStash } from '../shared_stash_ledger_v1.mjs';

// host inventory evidence builder: host ledger owned/unconsumed UIDs for one item
const invEv = (skillId, itemId, itemUids, rev = 0, accountId = 'a1', characterId = 'c1') => ({ accountId, characterId, skillId, itemId, itemUids, ownedQty: itemUids.length, observedRevision: rev });
const applyOk = (over) => applySkillBook({ accountId: 'a1', characterId: 'c1', expectedRevision: 0, txId: 'tx-apply', ...over });
// authoritative inventory snapshot builder for sellBookToNpc (v1.4.0)
const sellEv = (over = {}) => ({ accountId: 'a1', characterId: 'c1', itemId: 'skill_book_choice:common', skillId: null, kind: 'skill_book_choice', itemUid: 'x', itemUids: ['x'], ownedQty: 1, observedRevision: 0, consumed: false, previousItemId: null, transitionReceiptId: null, location: 'inventory', ...over });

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
  const chCtx = { accountId: 'a1', characterId: 'c1', expectedRevision: 2, txId: 't3', hostRevision: 2, hostBranchId: 'lancer', hostPromotionTier: 2, hostHistory: p2.state.history, scrollItemUid: 'scroll-1', hostScrollLedgerRevision: 10, scrollEvidence: { scrollItemUid: 'scroll-1', itemId: 'promotion_change_scroll', accountId: 'a1', characterId: 'c1', baseClass: 'warrior', fromBranchId: 'lancer', targetBranchId: 'berserker', fromTier: 2, toTier: 1, observedRevision: 2, consumed: false, ownedQty: 1, consumedQty: 1, remainingQty: 0, externalTransitions: [], externalLedgerRevision: 10 }, npcId: PROMOTION_NPC_IDS.warrior, distanceM: 2, npcEvidence: npcEv(p2.state, 'lancer', 'berserker', 2, 1) };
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
  const a = applySkillBook({ skillId: 'aura_flame', characterClass: 'warrior', currentLevel: 4, storedDuplicates: 3, booksQty: 1, itemUid: 'u1', txId: 'bt1', expectedRevision: 0, accountId: 'a1', characterId: 'c1', inventoryEvidence: invEv('aura_flame', 'aura_book:aura_flame', ['u1']) });
  assert.equal(a.ok, true, JSON.stringify(a)); assert.equal(a.applied, false);
  assert.equal(a.newLevel, 5); assert.equal(a.storedDuplicates, 0); assert.equal(a.booksReturned, 0);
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
      got = sellBookToNpc({ skillId: item.skillId, qty: 1, itemUid: uid, currentGold: 0, txId: `sell-${item.skillId}`, expectedRevision: 0, accountId: 'a1', characterId: 'c1', inventoryEvidence: sellEv({ itemId: item.itemId, skillId: item.skillId, kind: item.kind, itemUid: uid, itemUids: [uid] }) });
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

test('P1-1 host class mapping: ranger<->archer single mapping, all modules roundtrip', () => {
  assert.deepEqual([...HOST_BASE_CLASSES], ['warrior', 'ranger', 'mage', 'rogue']);
  assert.equal(HOST_CLASS_TO_MODULE_CLASS.ranger, 'archer');
  assert.equal(MODULE_CLASS_TO_HOST_CLASS.archer, 'ranger');
  for (const c of ['warrior', 'mage', 'rogue']) {
    assert.equal(HOST_CLASS_TO_MODULE_CLASS[c], c);
    assert.equal(MODULE_CLASS_TO_HOST_CLASS[c], c);
    assert.equal(toModuleClassId(c).moduleClassId, c);
    assert.equal(toHostClassId(c).hostClassId, c);
  }
  assert.equal(toModuleClassId('ranger').moduleClassId, 'archer');
  assert.equal(toHostClassId('archer').hostClassId, 'ranger');
  assert.equal(toModuleClassId('paladin').ok, false);
  assert.equal(HOST_BRANCH_BASE_CLASS.ranger, 'ranger');
  assert.equal(HOST_BRANCH_BASE_CLASS.marksman, 'ranger');
  assert.equal(HOST_PROMOTION_NPC_IDS.ranger, PROMOTION_NPC_IDS.archer);
  for (const item of SKILL_ITEMS) {
    if (item.branchId === 'ranger' || item.branchId === 'marksman') {
      assert.equal(item.baseClass, 'archer'); assert.equal(item.hostBaseClass, 'ranger');
    } else if (item.baseClass !== null) {
      assert.equal(item.hostBaseClass, item.baseClass);
    }
  }
  // DOT counterexample: canon ranger + correct branch must be allowed
  const can = canUseSkillBook({ skillId: 'sk_ranger_snap_shot', characterClass: 'ranger', characterBranch: 'ranger' });
  assert.equal(can.ok, true, JSON.stringify(can));
  assert.equal(can.characterClass, 'archer'); assert.equal(can.hostCharacterClass, 'ranger');
  assert.equal(can.bookBaseClass, 'archer'); assert.equal(can.hostBookBaseClass, 'ranger');
  assert.equal(canUseSkillBook({ skillId: 'sk_ranger_snap_shot', characterClass: 'ranger', characterBranch: 'marksman' }).ok, false);
  assert.equal(canUseSkillBook({ skillId: 'sk_ranger_snap_shot', characterClass: 'warrior', characterBranch: 'ranger' }).ok, false);
  // promotion: create as ranger, promote to ranger branch with host-form evidence
  assert.deepEqual(listBranchesForClass('ranger').branches.map((b) => b.id), ['ranger', 'marksman']);
  assert.equal(listBranchesForClass('ranger').hostBaseClass, 'ranger');
  const init = createCharacterClassState({ accountId: 'a1', characterId: 'c1', baseClass: 'ranger' });
  assert.equal(init.ok, true, JSON.stringify(init));
  assert.equal(init.state.baseClass, 'archer'); assert.equal(init.hostBaseClass, 'ranger');
  const hostState = { ...init.state, baseClass: 'ranger' };
  const ctx = questCtx(init.state, 'rt1', 'ranger', 0, 1, 'promotion_ranger', 'rr1');
  ctx.questReceipt = { ...ctx.questReceipt, baseClass: 'ranger' };
  ctx.npcEvidence = { ...ctx.npcEvidence, baseClass: 'ranger' };
  const promoted = promoteCharacter(init.state, { branchId: 'ranger', hostContext: ctx });
  assert.equal(promoted.ok, true, JSON.stringify(promoted));
  assert.equal(promoted.hostBaseClass, 'ranger'); assert.equal(promoted.state.branchId, 'ranger');
  // purchase / drop / sell / stash / learn roundtrip in host form
  const buy = purchaseFromShop({ skillId: 'sk_ranger_snap_shot', qty: 1, currentGold: 1000, txId: 'buy-ranger', expectedRevision: 0, accountId: 'a1', characterId: 'c1' });
  assert.equal(buy.ok, true); assert.equal(buy.baseClass, 'archer'); assert.equal(buy.hostBaseClass, 'ranger');
  assert.equal(buy.uidContract, 'one_uid_one_book'); assert.equal(buy.requiredItemUidCount, 1);
  for (const cls of ['ranger', 'archer']) {
    const drop = rollDropBook({ source: 'field', seed: 7, baseClass: cls, branchId: 'ranger', txId: 'drop-' + cls, expectedRevision: 0, accountId: 'a1', characterId: 'c1' });
    assert.equal(drop.ok, true, JSON.stringify(drop));
    assert.equal(drop.branchId, 'ranger'); assert.equal(drop.hostBaseClass, 'ranger');
  }
  assert.equal(listDropPool({ baseClass: 'ranger' }).ok, true);
  assert.ok(listDropPool({ baseClass: 'ranger' }).skillIds.every((id) => SKILL_CATALOG[id].baseClass === 'archer'));
  const st = createSharedStashState({ accountId: 'a1', characterIds: ['c1', 'c2'] }).state;
  const dep = depositToSharedStash(st, { accountId: 'a1', characterId: 'c1', item: { itemUid: 'uid-ranger-book', itemId: buy.itemId, qty: 1, targetClass: 'ranger' }, txId: 'dep-ranger', expectedRevision: 0 });
  assert.equal(dep.ok, true, JSON.stringify(dep));
  assert.equal(dep.targetClass, 'archer'); assert.equal(dep.hostTargetClass, 'ranger');
  const wd = withdrawFromSharedStash(dep.state, { accountId: 'a1', characterId: 'c2', itemUid: 'uid-ranger-book', txId: 'wd-ranger', expectedRevision: 1 });
  assert.equal(wd.ok, true); assert.equal(wd.hostTargetClass, 'ranger');
  const learn = applyOk({ skillId: 'sk_ranger_snap_shot', characterClass: 'ranger', characterBranch: 'ranger', currentLevel: 0, storedDuplicates: 0, booksQty: 1, itemUid: 'uid-ranger-book', inventoryEvidence: invEv('sk_ranger_snap_shot', buy.itemId, ['uid-ranger-book']) });
  assert.equal(learn.ok, true, JSON.stringify(learn)); assert.equal(learn.hostCharacterClass, 'ranger');
  const sell = sellBookToNpc({ skillId: 'sk_ranger_snap_shot', qty: 1, itemUid: 'uid-ranger-2', currentGold: 0, txId: 'sell-ranger', expectedRevision: 0, accountId: 'a1', characterId: 'c1', inventoryEvidence: sellEv({ itemId: buy.itemId, skillId: 'sk_ranger_snap_shot', kind: 'skill_book', itemUid: 'uid-ranger-2', itemUids: ['uid-ranger-2'] }) });
  assert.equal(sell.ok, true); assert.equal(sell.hostBaseClass, 'ranger');
});

test('P1-2 choice redemption: 1 UID 1 book 1 time, grade/skill canon, receipt CAS candidate', () => {
  const buy = purchaseFromShop({ itemId: 'book_common', qty: 1, currentGold: 1000, txId: 'buy-choice', expectedRevision: 0, accountId: 'a1', characterId: 'c1' });
  assert.equal(buy.ok, true); assert.equal(buy.itemId, 'skill_book_choice:common');
  assert.equal(buy.requiredItemUidCount, 1);
  // stash: choice is one_uid_one_book now (stack qty 2 rejected)
  const st = createSharedStashState({ accountId: 'a1', characterIds: ['c1'] }).state;
  assert.equal(depositToSharedStash(st, { accountId: 'a1', characterId: 'c1', item: { itemUid: 'uid-choice-stack', itemId: buy.itemId, qty: 2 }, txId: 'dep-stack', expectedRevision: 0 }).ok, false);
  const dep = depositToSharedStash(st, { accountId: 'a1', characterId: 'c1', item: { itemUid: 'uid-choice-1', itemId: buy.itemId, qty: 1 }, txId: 'dep-choice-1', expectedRevision: 0 });
  assert.equal(dep.ok, true, JSON.stringify(dep));
  const wd = withdrawFromSharedStash(dep.state, { accountId: 'a1', characterId: 'c1', itemUid: 'uid-choice-1', txId: 'wd-choice-1', expectedRevision: 1 });
  assert.equal(wd.ok, true);
  const redeemInput = {
    itemUid: 'uid-choice-1', txId: 'redeem-tx-1', receiptId: 'redeem-receipt-1',
    accountId: 'a1', characterId: 'c1', expectedRevision: 2,
    choiceItemId: 'book_common', selectedSkillId: 'sk_ranger_snap_shot',
    characterClass: 'ranger', characterBranch: 'ranger',
    inventoryEvidence: { accountId: 'a1', characterId: 'c1', itemId: 'skill_book_choice:common', itemUid: 'uid-choice-1', qty: 1, ownedQty: 1, observedRevision: 2, consumed: false },
  };
  const redeemed = redeemSkillBookChoice(redeemInput);
  assert.equal(redeemed.ok, true, JSON.stringify(redeemed));
  assert.equal(redeemed.applied, false); assert.equal(redeemed.verified, false);
  assert.equal(redeemed.itemId, 'skill_book:sk_ranger_snap_shot');
  assert.equal(redeemed.hostBaseClass, 'ranger');
  assert.equal(redeemed.receipt.consumedQty, 1); assert.equal(redeemed.receipt.producedQty, 1);
  assert.equal(redeemed.hostCasCandidate.consumes.itemId, 'skill_book_choice:common');
  assert.equal(redeemed.hostCasCandidate.produces.itemUid, 'uid-choice-1');
  assert.equal(redeemed.hostCasCandidate.exactlyOnce, true);
  // redeemed book can be learned / stashed / sold under the same UID
  const learn = applyOk({ skillId: 'sk_ranger_snap_shot', characterClass: 'ranger', characterBranch: 'ranger', itemUid: 'uid-choice-1', inventoryEvidence: invEv('sk_ranger_snap_shot', redeemed.itemId, ['uid-choice-1']) });
  assert.equal(learn.ok, true, JSON.stringify(learn));
  // counterexamples: wrong grade, aura, qty/stack, missing/forged evidence, reuse
  assert.equal(redeemSkillBookChoice({ ...redeemInput, txId: 'r2', receiptId: 'rc2', selectedSkillId: 'sk_ranger_twin_nock' }).ok, false); // uncommon skill, common choice
  assert.equal(redeemSkillBookChoice({ ...redeemInput, txId: 'r3', receiptId: 'rc3', selectedSkillId: 'aura_flame' }).ok, false);
  assert.equal(redeemSkillBookChoice({ ...redeemInput, txId: 'r4', receiptId: 'rc4', qty: 2 }).ok, false);
  assert.equal(redeemSkillBookChoice({ ...redeemInput, txId: 'r5', receiptId: 'rc5', stackQty: 99 }).ok, false);
  const { inventoryEvidence, ...noEvidence } = redeemInput;
  assert.equal(redeemSkillBookChoice({ ...noEvidence, txId: 'r6', receiptId: 'rc6' }).error, 'missing_inventory_evidence');
  assert.equal(redeemSkillBookChoice({ ...redeemInput, txId: 'r7', receiptId: 'rc7', inventoryEvidence: { ...redeemInput.inventoryEvidence, consumed: true } }).ok, false);
  assert.equal(redeemSkillBookChoice({ ...redeemInput, txId: 'r8', receiptId: 'rc8', inventoryEvidence: { ...redeemInput.inventoryEvidence, itemUid: 'other-uid' } }).ok, false);
  assert.equal(redeemSkillBookChoice({ ...redeemInput, consumedChoiceItemUids: ['uid-choice-1'] }).ok, false);
  assert.equal(redeemSkillBookChoice({ ...redeemInput, consumedReceiptIds: ['redeem-receipt-1'] }).ok, false);
  assert.equal(redeemSkillBookChoice({ ...redeemInput, consumedTxIds: ['redeem-tx-1'] }).ok, false);
  assert.equal(redeemSkillBookChoice({ ...redeemInput, choiceItemId: 'skill_book_choice:uncommon' }).ok, false);
  // uncommon choice -> uncommon skill works
  const uncommon = redeemSkillBookChoice({
    ...redeemInput, itemUid: 'uid-choice-u', txId: 'redeem-tx-u', receiptId: 'redeem-receipt-u',
    choiceItemId: 'skill_book_choice:uncommon', selectedSkillId: 'sk_ranger_twin_nock',
    inventoryEvidence: { ...redeemInput.inventoryEvidence, itemId: 'book_uncommon', itemUid: 'uid-choice-u' },
  });
  assert.equal(uncommon.ok, true, JSON.stringify(uncommon));
});

test('P1-3 apply: UID count = booksQty, host ledger evidence required, max excess returned', () => {
  const uids100 = Array.from({ length: 100 }, (_, i) => 'aura-uid-' + i);
  // DOT counterexample: one UID + booksQty 100 must not mint a candidate
  const oneUid = applyOk({ skillId: 'aura_flame', characterClass: 'warrior', currentLevel: 0, storedDuplicates: 0, booksQty: 100, itemUid: 'only-one', inventoryEvidence: invEv('aura_flame', 'aura_book:aura_flame', uids100) });
  assert.equal(oneUid.ok, false); assert.equal(oneUid.error, 'item_uid_count_mismatch');
  // missing evidence / not owned / insufficient owned / duplicate UID / consumed reuse
  assert.equal(applyOk({ skillId: 'aura_flame', characterClass: 'warrior', itemUid: 'x1' }).error, 'missing_inventory_evidence');
  assert.equal(applyOk({ skillId: 'aura_flame', characterClass: 'warrior', booksQty: 2, itemUids: ['owned-1', 'not-owned'], inventoryEvidence: invEv('aura_flame', 'aura_book:aura_flame', ['owned-1', 'owned-2']) }).error, 'item_not_owned');
  assert.equal(applyOk({ skillId: 'aura_flame', characterClass: 'warrior', booksQty: 2, itemUids: ['owned-1', 'owned-2'], inventoryEvidence: invEv('aura_flame', 'aura_book:aura_flame', ['owned-1']) }).ok, false);
  assert.equal(applyOk({ skillId: 'aura_flame', characterClass: 'warrior', booksQty: 2, itemUids: ['dup', 'dup'], inventoryEvidence: invEv('aura_flame', 'aura_book:aura_flame', ['dup', 'other']) }).ok, false);
  assert.equal(applyOk({ skillId: 'aura_flame', characterClass: 'warrior', itemUid: 'spent', consumedItemUids: ['spent'], inventoryEvidence: invEv('aura_flame', 'aura_book:aura_flame', ['spent']) }).error, 'item_already_consumed');
  assert.equal(applyOk({ skillId: 'aura_flame', characterClass: 'warrior', itemUid: 'stk', stackQty: 100, inventoryEvidence: invEv('aura_flame', 'aura_book:aura_flame', ['stk']) }).error, 'book_stack_not_allowed');
  // 100 real UIDs: Lv0 -> Lv5 consumes 11, returns 89 unconsumed, dup closes at 0
  const bulk = applyOk({ skillId: 'aura_flame', characterClass: 'warrior', currentLevel: 0, storedDuplicates: 0, booksQty: 100, itemUids: uids100, inventoryEvidence: invEv('aura_flame', 'aura_book:aura_flame', uids100) });
  assert.equal(bulk.ok, true, JSON.stringify(bulk));
  assert.equal(bulk.newLevel, 5); assert.equal(bulk.storedDuplicates, 0);
  assert.equal(bulk.booksConsumed, 11); assert.equal(bulk.booksReturned, 89);
  assert.equal(bulk.returnReason, 'max_level_excess');
  assert.equal(bulk.consumedItemUids.length, 11); assert.equal(bulk.returnedItemUids.length, 89);
  assert.deepEqual([...bulk.consumedItemUids, ...bulk.returnedItemUids], uids100);
  assert.equal(bulk.hostCasCandidate.booksReturned, 89);
  assert.equal(bulk.applied, false); assert.equal(bulk.verified, false);
  // already max re-input stays rejected (even with valid evidence)
  const remax = applyOk({ skillId: 'aura_flame', characterClass: 'warrior', currentLevel: 5, storedDuplicates: 0, booksQty: 1, itemUid: 'aura-uid-50', inventoryEvidence: invEv('aura_flame', 'aura_book:aura_flame', ['aura-uid-50']) });
  assert.equal(remax.ok, false); assert.equal(remax.error, 'already_max_level');
  // non-aura max excess + stored-duplicate path still work
  const warriorUids = ['wb-1', 'wb-2'];
  const nearMax = applyOk({ skillId: 'sk_shield_knight_shield_bash', characterClass: 'warrior', characterBranch: 'shield_knight', currentLevel: 9, storedDuplicates: 8, booksQty: 2, itemUids: warriorUids, inventoryEvidence: invEv('sk_shield_knight_shield_bash', 'skill_book:sk_shield_knight_shield_bash', warriorUids) });
  assert.equal(nearMax.ok, true, JSON.stringify(nearMax));
  assert.equal(nearMax.newLevel, 10); assert.equal(nearMax.booksConsumed, 1); assert.equal(nearMax.booksReturned, 1);
  const stored = applyOk({ skillId: 'aura_flame', characterClass: 'mage', currentLevel: 2, storedDuplicates: 0, booksQty: 1, itemUid: 'store-1', inventoryEvidence: invEv('aura_flame', 'aura_book:aura_flame', ['store-1']) });
  assert.equal(stored.ok, true); assert.equal(stored.newLevel, 2); assert.equal(stored.storedDuplicates, 1); assert.equal(stored.booksReturned, 0);
  // purchase qty>1 declares distinct UID minting; sell qty must match UID count
  const buy3 = purchaseFromShop({ itemId: 'book_common', qty: 3, currentGold: 1000, txId: 'buy-3', expectedRevision: 0, accountId: 'a1', characterId: 'c1' });
  assert.equal(buy3.ok, true); assert.equal(buy3.requiredItemUidCount, 3); assert.equal(buy3.stackAllowed, false);
  assert.equal(sellBookToNpc({ itemId: 'book_common', qty: 3, itemUid: 'only-one', currentGold: 0, txId: 'sell-3', expectedRevision: 0, accountId: 'a1', characterId: 'c1' }).ok, false);
  assert.equal(sellBookToNpc({ itemId: 'book_common', qty: 3, itemUids: ['s1', 's2', 's3'], currentGold: 0, txId: 'sell-3b', expectedRevision: 0, accountId: 'a1', characterId: 'c1', inventoryEvidence: sellEv({ itemUid: 's1', itemUids: ['s1', 's2', 's3'], ownedQty: 3 }) }).ok, true);
});


test('v1.4.0 P1: scroll stack partial consumption + authoritative sell evidence', () => {
  // DOT counterexample: no evidence -> no candidate, evidenceComplete never minted
  const fake = sellBookToNpc({ itemId: 'book_common', qty: 1, itemUid: 'nonexistent', currentGold: 0, txId: 'sale', expectedRevision: 2, accountId: 'a', characterId: 'c' });
  assert.equal(fake.ok, false); assert.equal(fake.error, 'MISSING_INVENTORY_EVIDENCE');
  const baseSell = { itemId: 'book_common', qty: 1, itemUid: 'uid-1', currentGold: 0, txId: 'sale-1', expectedRevision: 2, accountId: 'a1', characterId: 'c1' };
  const goodEv = sellEv({ itemUid: 'uid-1', itemUids: ['uid-1', 'uid-2'], ownedQty: 2, observedRevision: 2 });
  const sold = sellBookToNpc({ ...baseSell, inventoryEvidence: goodEv });
  assert.equal(sold.ok, true, JSON.stringify(sold));
  assert.equal(sold.goldGained, 40); assert.equal(sold.evidenceComplete, true);
  assert.equal(sold.ownedQty, 2); assert.equal(sold.remainingQty, 1);
  assert.equal(sold.hostCasCandidate.consumes.qty, 1);
  assert.equal(sold.hostCasCandidate.expectedCurrentGold, 0);
  assert.equal(sold.applied, false); assert.equal(sold.verified, false);
  // forged / mismatched evidence family
  assert.equal(sellBookToNpc({ ...baseSell, txId: 'sale-2', inventoryEvidence: { ...goodEv, itemUids: ['other'], ownedQty: 1 } }).error, 'INVENTORY_EVIDENCE_ITEM_UID_MISMATCH');
  assert.equal(sellBookToNpc({ ...baseSell, txId: 'sale-3', inventoryEvidence: { ...goodEv, accountId: 'a2' } }).ok, false);
  assert.equal(sellBookToNpc({ ...baseSell, txId: 'sale-4', inventoryEvidence: { ...goodEv, characterId: 'c2' } }).ok, false);
  assert.equal(sellBookToNpc({ ...baseSell, txId: 'sale-5', inventoryEvidence: { ...goodEv, itemId: 'book_common' } }).ok, false);
  assert.equal(sellBookToNpc({ ...baseSell, txId: 'sale-6', inventoryEvidence: { ...goodEv, kind: 'skill_book' } }).ok, false);
  assert.equal(sellBookToNpc({ ...baseSell, txId: 'sale-7', inventoryEvidence: { ...goodEv, observedRevision: 1 } }).ok, false);
  assert.equal(sellBookToNpc({ ...baseSell, txId: 'sale-8', inventoryEvidence: { ...goodEv, consumed: true } }).error, 'ITEM_ALREADY_CONSUMED');
  assert.equal(sellBookToNpc({ ...baseSell, txId: 'sale-9', inventoryEvidence: { ...goodEv, location: 'stash' } }).ok, false);
  assert.equal(sellBookToNpc({ ...baseSell, txId: 'sale-10', inventoryEvidence: { ...goodEv, ownedQty: 1 } }).ok, false);
  assert.equal(sellBookToNpc({ ...baseSell, txId: 'sale-11', inventoryEvidence: { ...goodEv, extra: 1 } }).ok, false);
  const { location, ...missingLoc } = goodEv;
  assert.equal(sellBookToNpc({ ...baseSell, txId: 'sale-12', inventoryEvidence: missingLoc }).ok, false);
  assert.equal(sellBookToNpc({ ...baseSell, txId: 'uid-1', inventoryEvidence: goodEv }).error, 'TX_ID_COLLISION');
  assert.equal(sellBookToNpc({ ...baseSell, txId: 'sale-13', consumedItemUids: ['uid-1'], inventoryEvidence: goodEv }).error, 'ITEM_ALREADY_CONSUMED');
  let getterCalled = false;
  const evilEv = { ...goodEv };
  Object.defineProperty(evilEv, 'ownedQty', { enumerable: true, get() { getterCalled = true; return 2; } });
  assert.equal(sellBookToNpc({ ...baseSell, txId: 'sale-14', inventoryEvidence: evilEv }).ok, false);
  assert.equal(getterCalled, false);

  // scroll stack: buy 2 as one stack, stash, partial withdraw, sell, withdraw rest
  const buyScroll = purchaseFromShop({ itemId: 'promotion_change_scroll', qty: 2, currentGold: 10000, txId: 'buy-scroll-2', expectedRevision: 0, accountId: 'a1', characterId: 'c1' });
  assert.equal(buyScroll.ok, true); assert.equal(buyScroll.stackAllowed, true);
  assert.equal(buyScroll.requiredItemUidCount, 1); assert.deepEqual([...buyScroll.stackQtys], [2]);
  const buy166 = purchaseFromShop({ itemId: 'promotion_change_scroll', qty: 166, currentGold: 999999, txId: 'buy-scroll-166', expectedRevision: 0, accountId: 'a1', characterId: 'c1' });
  assert.equal(buy166.ok, true); assert.deepEqual([...buy166.stackQtys], [99, 67]);
  assert.equal(buy166.requiredItemUidCount, 2);
  let st = createSharedStashState({ accountId: 'a1', characterIds: ['c1', 'c2'] }).state;
  const dep = depositToSharedStash(st, { accountId: 'a1', characterId: 'c1', item: { itemUid: 'scroll-stack', itemId: 'promotion_change_scroll', qty: 2 }, txId: 'dep-scroll', expectedRevision: 0 });
  assert.equal(dep.ok, true, JSON.stringify(dep)); st = dep.state;
  // partial withdraw needs a fresh host-issued UID for the withdrawn part
  assert.equal(withdrawFromSharedStash(st, { accountId: 'a1', characterId: 'c1', itemUid: 'scroll-stack', qty: 1, txId: 'wd-x', expectedRevision: 1 }).error, 'MISSING_WITHDRAWN_ITEM_UID');
  assert.equal(withdrawFromSharedStash(st, { accountId: 'a1', characterId: 'c1', itemUid: 'scroll-stack', qty: 1, withdrawnItemUid: 'scroll-stack', txId: 'wd-y', expectedRevision: 1 }).ok, false);
  assert.equal(withdrawFromSharedStash(st, { accountId: 'a1', characterId: 'c1', itemUid: 'scroll-stack', qty: 3, withdrawnItemUid: 'out-3', txId: 'wd-z', expectedRevision: 1 }).ok, false);
  const wd1 = withdrawFromSharedStash(st, { accountId: 'a1', characterId: 'c1', itemUid: 'scroll-stack', qty: 1, withdrawnItemUid: 'scroll-out-1', txId: 'wd-scroll-1', expectedRevision: 1 });
  assert.equal(wd1.ok, true, JSON.stringify(wd1));
  assert.equal(wd1.item.qty, 1); assert.equal(wd1.remainingQty, 1); assert.equal(wd1.partial, true);
  assert.equal(wd1.state.items[0].qty, 1); assert.equal(wd1.state.items[0].itemUid, 'scroll-stack');
  st = wd1.state;
  // sell the withdrawn single scroll with authoritative evidence
  const scrollEv = (uid, owned, rev) => sellEv({ itemId: 'promotion_change_scroll', skillId: null, kind: 'consumable', itemUid: uid, itemUids: [uid], ownedQty: owned, observedRevision: rev });
  const sellOut = sellBookToNpc({ itemId: 'promotion_change_scroll', qty: 1, itemUid: 'scroll-out-1', currentGold: 0, txId: 'sell-scroll-out', expectedRevision: 2, accountId: 'a1', characterId: 'c1', inventoryEvidence: scrollEv('scroll-out-1', 1, 2) });
  assert.equal(sellOut.ok, true, JSON.stringify(sellOut)); assert.equal(sellOut.goldGained, 260);
  // withdraw the remaining 1 (full, keeps UID), merge-deposit back, partial sell
  const wd2 = withdrawFromSharedStash(st, { accountId: 'a1', characterId: 'c2', itemUid: 'scroll-stack', qty: 1, txId: 'wd-scroll-2', expectedRevision: 2 });
  assert.equal(wd2.ok, true); assert.equal(wd2.partial, false); st = wd2.state;
  const depBack = depositToSharedStash(st, { accountId: 'a1', characterId: 'c1', item: { itemUid: 'scroll-stack', itemId: 'promotion_change_scroll', qty: 1 }, txId: 'dep-scroll-back', expectedRevision: 3 });
  assert.equal(depBack.ok, true); st = depBack.state;
  const depMerge = depositToSharedStash(st, { accountId: 'a1', characterId: 'c1', item: { itemUid: 'scroll-stack', itemId: 'promotion_change_scroll', qty: 1 }, txId: 'dep-scroll-merge', expectedRevision: 4 });
  assert.equal(depMerge.ok, true, JSON.stringify(depMerge));
  assert.equal(depMerge.merged, true); assert.equal(depMerge.state.items[0].qty, 2);
  assert.equal(depositToSharedStash(depMerge.state, { accountId: 'a1', characterId: 'c1', item: { itemUid: 'scroll-stack', itemId: 'promotion_change_scroll', qty: 98 }, txId: 'dep-scroll-over', expectedRevision: 5 }).error, 'STACK_QTY_EXCEEDED');
  // direct stack partial sell: qty 1 of owned 2, then qty 2 of owned 2
  const sellPartial = sellBookToNpc({ itemId: 'promotion_change_scroll', qty: 1, itemUid: 'scroll-stack', currentGold: 0, txId: 'sell-scroll-p', expectedRevision: 5, accountId: 'a1', characterId: 'c1', inventoryEvidence: scrollEv('scroll-stack', 2, 5) });
  assert.equal(sellPartial.ok, true); assert.equal(sellPartial.remainingQty, 1);
  assert.equal(sellPartial.partialConsumption, true);
  const sellBoth = sellBookToNpc({ itemId: 'promotion_change_scroll', qty: 2, itemUid: 'scroll-stack', currentGold: 0, txId: 'sell-scroll-2', expectedRevision: 5, accountId: 'a1', characterId: 'c1', inventoryEvidence: scrollEv('scroll-stack', 2, 5) });
  assert.equal(sellBoth.ok, true, JSON.stringify(sellBoth)); assert.equal(sellBoth.goldGained, 520);
  assert.equal(sellBookToNpc({ itemId: 'promotion_change_scroll', qty: 3, itemUid: 'scroll-stack', currentGold: 0, txId: 'sell-scroll-3', expectedRevision: 5, accountId: 'a1', characterId: 'c1', inventoryEvidence: scrollEv('scroll-stack', 2, 5) }).error, 'INSUFFICIENT_INVENTORY');
  assert.equal(sellBookToNpc({ itemId: 'promotion_change_scroll', qty: 1, itemUids: ['s-a', 's-b'], currentGold: 0, txId: 'sell-scroll-m', expectedRevision: 5, accountId: 'a1', characterId: 'c1', inventoryEvidence: scrollEv('s-a', 2, 5) }).error, 'STACK_SELL_SINGLE_UID_REQUIRED');
  // books still cannot stack-sell
  assert.equal(sellBookToNpc({ itemId: 'book_common', qty: 2, itemUid: 'book-stack', currentGold: 0, txId: 'sell-book-stack', expectedRevision: 0, accountId: 'a1', characterId: 'c1', inventoryEvidence: sellEv({ itemUid: 'book-stack', itemUids: ['book-stack'], ownedQty: 2 }) }).error, 'ITEM_UID_COUNT_MISMATCH');

  // choice -> book same UID: sell as book needs transition receipt, then works
  const redeemedSellEv = sellEv({ itemId: 'skill_book:sk_ranger_snap_shot', skillId: 'sk_ranger_snap_shot', kind: 'skill_book', itemUid: 'uid-choice-1', itemUids: ['uid-choice-1'], observedRevision: 3, previousItemId: 'skill_book_choice:common', transitionReceiptId: 'redeem-receipt-1' });
  const sellRedeemed = sellBookToNpc({ skillId: 'sk_ranger_snap_shot', qty: 1, itemUid: 'uid-choice-1', currentGold: 0, txId: 'sell-redeemed', expectedRevision: 3, accountId: 'a1', characterId: 'c1', inventoryEvidence: redeemedSellEv });
  assert.equal(sellRedeemed.ok, true, JSON.stringify(sellRedeemed));
  assert.equal(sellRedeemed.hostCasCandidate.transitionReceiptId, 'redeem-receipt-1');
  assert.equal(sellBookToNpc({ skillId: 'sk_ranger_snap_shot', qty: 1, itemUid: 'uid-choice-1', currentGold: 0, txId: 'sell-redeemed-2', expectedRevision: 3, accountId: 'a1', characterId: 'c1', inventoryEvidence: { ...redeemedSellEv, transitionReceiptId: null } }).error, 'MISSING_TRANSITION_RECEIPT');
  // after transition the UID is no longer a choice
  assert.equal(sellBookToNpc({ itemId: 'book_common', qty: 1, itemUid: 'uid-choice-1', currentGold: 0, txId: 'sell-redeemed-3', expectedRevision: 3, accountId: 'a1', characterId: 'c1', inventoryEvidence: redeemedSellEv }).ok, false);
  // redeem with 2 choices owned is allowed (ownedQty >= 1)
  const redeem2 = redeemSkillBookChoice({
    itemUid: 'uid-choice-a', txId: 'redeem-tx-a', receiptId: 'redeem-receipt-a',
    accountId: 'a1', characterId: 'c1', expectedRevision: 0,
    choiceItemId: 'book_common', selectedSkillId: 'sk_ranger_snap_shot',
    inventoryEvidence: { accountId: 'a1', characterId: 'c1', itemId: 'skill_book_choice:common', itemUid: 'uid-choice-a', qty: 1, ownedQty: 2, observedRevision: 0, consumed: false },
  });
  assert.equal(redeem2.ok, true, JSON.stringify(redeem2));

  // promotion scroll stack: owned 2 -> change -> owned 1 -> change back -> exhausted
  const init = createCharacterClassState({ accountId: 'a1', characterId: 'c1', baseClass: 'warrior' });
  const p1 = promoteCharacter(init.state, { branchId: 'lancer', hostContext: questCtx(init.state, 'pt1', 'lancer', 0, 1, 'promotion_lancer', 'pr1') });
  assert.equal(p1.ok, true);
  const changeCtx = (s, tx, fromB, toB, owned) => ({ accountId: 'a1', characterId: 'c1', expectedRevision: s.revision, txId: tx, hostRevision: s.revision, hostBranchId: s.branchId, hostPromotionTier: s.promotionTier, hostHistory: s.history, scrollItemUid: 'scroll-stack-2', hostScrollLedgerRevision: 20, scrollEvidence: { scrollItemUid: 'scroll-stack-2', itemId: 'promotion_change_scroll', accountId: 'a1', characterId: 'c1', baseClass: 'warrior', fromBranchId: fromB, targetBranchId: toB, fromTier: s.promotionTier, toTier: 1, observedRevision: s.revision, consumed: false, ownedQty: owned, consumedQty: 1, remainingQty: owned - 1, externalTransitions: [], externalLedgerRevision: 20 }, npcId: PROMOTION_NPC_IDS.warrior, distanceM: 2, npcEvidence: npcEv(s, fromB, toB, s.promotionTier, 1) });
  const ch1 = changePromotionWithScroll(p1.state, { targetBranchId: 'berserker', hostContext: changeCtx(p1.state, 'pt2', 'lancer', 'berserker', 2) });
  assert.equal(ch1.ok, true, JSON.stringify(ch1));
  assert.equal(ch1.hostCasCandidate.scrollRemainingQty, 1);
  assert.deepEqual([...ch1.state.consumedScrollItemUids], []);
  const ch2 = changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: changeCtx(ch1.state, 'pt3', 'berserker', 'lancer', 1) });
  assert.equal(ch2.ok, true, JSON.stringify(ch2));
  assert.deepEqual([...ch2.state.consumedScrollItemUids], ['scroll-stack-2']);
  const ch3 = changePromotionWithScroll(ch2.state, { targetBranchId: 'berserker', hostContext: changeCtx(ch2.state, 'pt4', 'lancer', 'berserker', 1) });
  assert.equal(ch3.ok, false); assert.equal(ch3.error, 'SCROLL_ALREADY_CONSUMED');
  // forged owned qty skipping lineage (owned 2 again after remaining 1)
  const chForged = changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: changeCtx(ch1.state, 'pt5', 'berserker', 'lancer', 2) });
  assert.equal(chForged.ok, false);
  // legacy v1.3.0 state/history still validates and upgrades
  const legacyState = { ...p1.state, version: '1.3.0', history: p1.state.history.map(({ scrollOwnedQty, scrollRemainingQty, scrollExternalTransitions, scrollExternalLedgerRevision, ...rest }) => rest) };
  const p2legacy = advanceFinalPromotion(legacyState, { hostContext: questCtx(legacyState, 'pt6', 'lancer', 1, 2, 'final_lancer', 'pr6') });
  assert.equal(p2legacy.ok, true, JSON.stringify(p2legacy));
});

test('v1.5.0 HOLD: scroll stack external lineage 3->2->1->0 mixed path', () => {
  const init = createCharacterClassState({ accountId: 'a1', characterId: 'c1', baseClass: 'warrior' });
  const p1 = promoteCharacter(init.state, { branchId: 'lancer', hostContext: questCtx(init.state, 'lt1', 'lancer', 0, 1, 'promotion_lancer', 'lr1') });
  assert.equal(p1.ok, true, JSON.stringify(p1));
  const lineage = (receiptId, kind, qtyBefore, qtyAfter, ledgerRevisionBefore = 100, ledgerRevisionAfter = 101) => ({ receiptId, kind, accountId: 'a1', characterId: 'c1', itemUid: 'scroll-mixed', itemId: 'promotion_change_scroll', qtyBefore, qtyAfter, deltaQty: qtyAfter - qtyBefore, ledgerRevisionBefore, ledgerRevisionAfter });
  const ctx = (s, tx, fromB, toB, owned, externalTransitions = [], ledgerRevision = 100) => ({ accountId: 'a1', characterId: 'c1', expectedRevision: s.revision, txId: tx, hostRevision: s.revision, hostBranchId: s.branchId, hostPromotionTier: s.promotionTier, hostHistory: s.history, scrollItemUid: 'scroll-mixed', hostScrollLedgerRevision: ledgerRevision, scrollEvidence: { scrollItemUid: 'scroll-mixed', itemId: 'promotion_change_scroll', accountId: 'a1', characterId: 'c1', baseClass: 'warrior', fromBranchId: fromB, targetBranchId: toB, fromTier: s.promotionTier, toTier: 1, observedRevision: s.revision, consumed: false, ownedQty: owned, consumedQty: 1, remainingQty: owned - 1, externalTransitions, externalLedgerRevision: ledgerRevision }, npcId: PROMOTION_NPC_IDS.warrior, distanceM: 2, npcEvidence: npcEv(s, fromB, toB, s.promotionTier, 1) });
  // 3 -> promotion consume 1 -> remaining 2
  const ch1 = changePromotionWithScroll(p1.state, { targetBranchId: 'berserker', hostContext: ctx(p1.state, 'lt2', 'lancer', 'berserker', 3) });
  assert.equal(ch1.ok, true, JSON.stringify(ch1)); assert.equal(ch1.hostCasCandidate.scrollRemainingQty, 2);
  // forged increase / unexplained decrease without lineage receipts: rejected
  assert.equal(changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'ltX1', 'berserker', 'lancer', 3) }).error, 'SCROLL_QTY_LINEAGE_REQUIRED');
  assert.equal(changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'ltX2', 'berserker', 'lancer', 1) }).error, 'SCROLL_QTY_LINEAGE_REQUIRED');
  // chain gap / sign mismatch / net-zero cycle: rejected
  assert.equal(changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'ltX3', 'berserker', 'lancer', 1, [lineage('gap-1', 'npc_sale', 3, 1)]) }).ok, false);
  assert.equal(changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'ltX4', 'berserker', 'lancer', 1, [lineage('sign-1', 'shop_purchase', 2, 1)]) }).ok, false);
  const nz = changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'ltX5', 'berserker', 'lancer', 2, [lineage('nz-1', 'npc_sale', 2, 1, 100, 101), lineage('nz-2', 'shop_purchase', 1, 2, 101, 102)], 102) });
  assert.equal(nz.ok, true, JSON.stringify(nz)); assert.equal(nz.hostCasCandidate.scrollExternalLedgerRevision, 102);
  // NPC sale of 1 from remaining 2 (actual sell module), then promotion with last 1
  const sell = sellBookToNpc({ itemId: 'promotion_change_scroll', qty: 1, itemUid: 'scroll-mixed', currentGold: 0, txId: 'sell-mixed-1', expectedRevision: 5, accountId: 'a1', characterId: 'c1', inventoryEvidence: sellEv({ itemId: 'promotion_change_scroll', kind: 'consumable', itemUid: 'scroll-mixed', itemUids: ['scroll-mixed'], ownedQty: 2, observedRevision: 5 }) });
  assert.equal(sell.ok, true, JSON.stringify(sell)); assert.equal(sell.remainingQty, 1);
  const saleLineage = [lineage(sell.hostCasCandidate.txId, 'npc_sale', 2, sell.remainingQty)];
  const ch2 = changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'lt3', 'berserker', 'lancer', 1, saleLineage, 101) });
  assert.equal(ch2.ok, true, JSON.stringify(ch2));
  assert.equal(ch2.hostCasCandidate.scrollRemainingQty, 0);
  assert.deepEqual([...ch2.hostCasCandidate.scrollExternalTransitionReceiptIds], ['sell-mixed-1']);
  assert.deepEqual([...ch2.state.consumedScrollItemUids], ['scroll-mixed']);
  // exhausted UID stays terminal even with a purchase lineage claim
  assert.equal(changePromotionWithScroll(ch2.state, { targetBranchId: 'berserker', hostContext: ctx(ch2.state, 'lt4', 'lancer', 'berserker', 1, [lineage('buy-back', 'shop_purchase', 0, 1, 101, 102)], 102) }).error, 'SCROLL_ALREADY_CONSUMED');
  // state reloads: history carries the lineage and re-derives
  const reloaded = JSON.parse(JSON.stringify(ch2.state));
  assert.equal(advanceFinalPromotion(reloaded, { hostContext: questCtx(reloaded, 'lt5', 'lancer', 1, 2, 'final_lancer', 'lr5') }).ok, true);
  // tampered lineage in history (sale becomes increase) breaks re-derivation
  const tampered = JSON.parse(JSON.stringify(ch2.state));
  tampered.history[2].scrollExternalTransitions[0].qtyAfter = 3;
  tampered.history[2].scrollExternalTransitions[0].deltaQty = 1;
  assert.equal(advanceFinalPromotion(tampered, { hostContext: questCtx(tampered, 'lt6', 'lancer', 1, 2, 'final_lancer', 'lr6') }).ok, false);
  // legitimate increase via purchase lineage: remaining 2 -> buy 1 -> owned 3 -> consume
  const chBuy = changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'lt7', 'berserker', 'lancer', 3, [lineage('buy-mixed-1', 'shop_purchase', 2, 3, 100, 101)], 101) });
  assert.equal(chBuy.ok, true, JSON.stringify(chBuy)); assert.equal(chBuy.hostCasCandidate.scrollRemainingQty, 2);
  // lineage receipt reuse across two changes: rejected
  const chReuse = changePromotionWithScroll(chBuy.state, { targetBranchId: 'berserker', hostContext: ctx(chBuy.state, 'lt8', 'lancer', 'berserker', 1, [lineage('buy-mixed-1', 'npc_sale', 2, 1, 101, 102)], 102) });
  assert.equal(chReuse.ok, false);
  // multi-step external chain: deposit 2->0 is terminal for character use until withdraw back
  const chChain = changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'lt9', 'berserker', 'lancer', 1, [lineage('dep-mixed', 'stash_deposit', 2, 0, 100, 101), lineage('wd-mixed', 'stash_withdraw', 0, 1, 101, 102)], 102) });
  assert.equal(chChain.ok, true, JSON.stringify(chChain));
});

test('v1.6.0 P1 (DOT 8134072611): complete sale terminal, stash zero return, roundtrip ledger binding', () => {
  const init = createCharacterClassState({ accountId: 'a1', characterId: 'c1', baseClass: 'warrior' });
  const p1 = promoteCharacter(init.state, { branchId: 'lancer', hostContext: questCtx(init.state, 'mt1', 'lancer', 0, 1, 'promotion_lancer', 'mr1') });
  assert.equal(p1.ok, true, JSON.stringify(p1));
  const lineage = (uid, receiptId, kind, qtyBefore, qtyAfter, ledgerRevisionBefore, ledgerRevisionAfter) => ({ receiptId, kind, accountId: 'a1', characterId: 'c1', itemUid: uid, itemId: 'promotion_change_scroll', qtyBefore, qtyAfter, deltaQty: qtyAfter - qtyBefore, ledgerRevisionBefore, ledgerRevisionAfter });
  const ctx = (s, tx, fromB, toB, owned, externalTransitions = [], ledgerRevision = 100, uid = 'scroll-p1') => ({ accountId: 'a1', characterId: 'c1', expectedRevision: s.revision, txId: tx, hostRevision: s.revision, hostBranchId: s.branchId, hostPromotionTier: s.promotionTier, hostHistory: s.history, scrollItemUid: uid, hostScrollLedgerRevision: ledgerRevision, scrollEvidence: { scrollItemUid: uid, itemId: 'promotion_change_scroll', accountId: 'a1', characterId: 'c1', baseClass: 'warrior', fromBranchId: fromB, targetBranchId: toB, fromTier: s.promotionTier, toTier: 1, observedRevision: s.revision, consumed: false, ownedQty: owned, consumedQty: 1, remainingQty: owned - 1, externalTransitions, externalLedgerRevision: ledgerRevision }, npcId: PROMOTION_NPC_IDS.warrior, distanceM: 2, npcEvidence: npcEv(s, fromB, toB, s.promotionTier, 1) });
  const L = (id, kind, qb, qa, lb, la) => lineage('scroll-p1', id, kind, qb, qa, lb, la);
  // 3 -> promotion consume 1 -> remaining 2, ledger baseline 100 recorded
  const ch1 = changePromotionWithScroll(p1.state, { targetBranchId: 'berserker', hostContext: ctx(p1.state, 'mt2', 'lancer', 'berserker', 3) });
  assert.equal(ch1.ok, true, JSON.stringify(ch1));
  assert.equal(ch1.hostCasCandidate.scrollRemainingQty, 2);
  assert.equal(ch1.hostCasCandidate.scrollPriorExternalLedgerRevision, null);
  assert.equal(ch1.hostCasCandidate.scrollExternalLedgerRevision, 100);

  // P1-1: complete sale 2->0 then same-UID increase is terminal, any kind
  for (const [id, kind] of [['buy-back-p1', 'shop_purchase'], ['wd-back-p1', 'stash_withdraw'], ['drop-back-p1', 'drop_grant']]) {
    const r = changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'mt-' + id, 'berserker', 'lancer', 1, [L('sale-all-p1', 'npc_sale', 2, 0, 100, 101), L(id, kind, 0, 1, 101, 102)], 102) });
    assert.equal(r.ok, false, kind); assert.equal(r.error, 'SCROLL_UID_TERMINALLY_SOLD', kind);
  }
  // a genuinely new UID (new purchase) is the only way back
  const chNew = changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'mt-new', 'berserker', 'lancer', 1, [], 102, 'scroll-new-uid') });
  assert.equal(chNew.ok, true, JSON.stringify(chNew));

  // P1-2: stash deposit 2->0 -> withdraw returns (warehouse receipt required)
  const chStash = changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'mt-stash', 'berserker', 'lancer', 1, [L('dep-p1', 'stash_deposit', 2, 0, 100, 101), L('wd-p1', 'stash_withdraw', 0, 1, 101, 102)], 102) });
  assert.equal(chStash.ok, true, JSON.stringify(chStash));
  assert.equal(chStash.hostCasCandidate.scrollRemainingQty, 0);
  // deposit 2->0 -> withdraw 0->2 (full return, net zero) also allowed
  const chStashFull = changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'mt-stash-full', 'berserker', 'lancer', 2, [L('dep-f', 'stash_deposit', 2, 0, 100, 101), L('wd-f', 'stash_withdraw', 0, 2, 101, 102)], 102) });
  assert.equal(chStashFull.ok, true, JSON.stringify(chStashFull));
  // without the warehouse receipt: unexplained decrease / omission rejected
  assert.equal(changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'mt-stash-noreceipt', 'berserker', 'lancer', 1, [], 101) }).error, 'SCROLL_QTY_LINEAGE_REQUIRED');
  assert.equal(changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'mt-stash-omit', 'berserker', 'lancer', 2, [], 102) }).error, 'SCROLL_LEDGER_REVISION_MISMATCH');
  // deposit 2->0 then purchase/drop across zero is resurrection, not return
  for (const [id, kind] of [['buy-zero', 'shop_purchase'], ['drop-zero', 'drop_grant']]) {
    const r = changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'mt-' + id, 'berserker', 'lancer', 1, [L('dep-z', 'stash_deposit', 2, 0, 100, 101), L(id, kind, 0, 1, 101, 102)], 102) });
    assert.equal(r.ok, false, kind); assert.equal(r.error, 'SCROLL_UID_ZERO_RESURRECTION_FORBIDDEN', kind);
  }

  // P1-3: same-qty roundtrip 2->1->2 allowed only with receipts + revision bridge
  const chRound = changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'mt-round', 'berserker', 'lancer', 2, [L('sale-r', 'npc_sale', 2, 1, 100, 101), L('buy-r', 'shop_purchase', 1, 2, 101, 102)], 102) });
  assert.equal(chRound.ok, true, JSON.stringify(chRound));
  assert.equal(chRound.hostCasCandidate.scrollPriorExternalLedgerRevision, 100);
  assert.equal(chRound.hostCasCandidate.scrollExternalLedgerRevision, 102);
  assert.equal(chRound.hostCasCandidate.scrollExternalTransitionCount, 2);
  assert.deepEqual([...chRound.hostCasCandidate.scrollExternalTransitionReceiptIds], ['sale-r', 'buy-r']);
  assert.equal(chRound.applied, false); assert.equal(chRound.verified, false);
  // omitting the roundtrip receipts while host latest revision advanced: rejected
  assert.equal(changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'mt-omit', 'berserker', 'lancer', 2, [], 102) }).error, 'SCROLL_LEDGER_REVISION_MISMATCH');
  // genuinely no transition: empty chain + unchanged latest revision still works
  assert.equal(changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'mt-none', 'berserker', 'lancer', 2, [], 100) }).ok, true);
  // revision gap / stale prior / end mismatch / non-increasing interval: rejected
  assert.equal(changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'mt-gap', 'berserker', 'lancer', 2, [L('sale-g', 'npc_sale', 2, 1, 100, 101), L('buy-g', 'shop_purchase', 1, 2, 103, 104)], 104) }).error, 'SCROLL_LEDGER_REVISION_GAP');
  assert.equal(changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'mt-stale', 'berserker', 'lancer', 2, [L('sale-s', 'npc_sale', 2, 1, 99, 101), L('buy-s', 'shop_purchase', 1, 2, 101, 102)], 102) }).error, 'SCROLL_LEDGER_REVISION_GAP');
  assert.equal(changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'mt-end', 'berserker', 'lancer', 2, [L('sale-e', 'npc_sale', 2, 1, 100, 101), L('buy-e', 'shop_purchase', 1, 2, 101, 102)], 103) }).error, 'SCROLL_LEDGER_REVISION_MISMATCH');
  assert.equal(changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'mt-flat', 'berserker', 'lancer', 1, [L('sale-flat', 'npc_sale', 2, 1, 100, 100)], 100) }).error, 'SCROLL_TRANSITION_LEDGER_REVISION_MISMATCH');
  // evidence/host latest revision disagreement and old evidence shape: rejected
  const disagree = ctx(ch1.state, 'mt-disagree', 'berserker', 'lancer', 2, [], 100);
  disagree.hostScrollLedgerRevision = 102;
  assert.equal(changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: disagree }).error, 'SCROLL_LEDGER_REVISION_MISMATCH');
  const oldShape = ctx(ch1.state, 'mt-old', 'berserker', 'lancer', 2, [], 100);
  delete oldShape.hostScrollLedgerRevision;
  delete oldShape.scrollEvidence.externalLedgerRevision;
  assert.equal(changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: oldShape }).ok, false);
  // forged increase/decrease and receipt reuse regressions stay rejected
  assert.equal(changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'mt-forge-up', 'berserker', 'lancer', 3, [], 100) }).error, 'SCROLL_QTY_LINEAGE_REQUIRED');
  assert.equal(changePromotionWithScroll(ch1.state, { targetBranchId: 'lancer', hostContext: ctx(ch1.state, 'mt-forge-down', 'berserker', 'lancer', 1, [], 100) }).error, 'SCROLL_QTY_LINEAGE_REQUIRED');
  assert.equal(changePromotionWithScroll(chRound.state, { targetBranchId: 'berserker', hostContext: ctx(chRound.state, 'mt-reuse', 'lancer', 'berserker', 1, [], 102) }).ok, true);
  const reuse = changePromotionWithScroll(chRound.state, { targetBranchId: 'berserker', hostContext: ctx(chRound.state, 'mt-reuse2', 'lancer', 'berserker', 2, [L('sale-r', 'npc_sale', 1, 0, 102, 103), L('buy-r2', 'shop_purchase', 0, 2, 103, 104)], 104) });
  assert.equal(reuse.ok, false);

  // reload: roundtrip history re-derives; tampered ledger/terminal chain breaks it
  const reloaded = JSON.parse(JSON.stringify(chRound.state));
  assert.equal(advanceFinalPromotion(reloaded, { hostContext: questCtx(reloaded, 'mt-fin', 'lancer', 1, 2, 'final_lancer', 'mr-fin') }).ok, true);
  const tamperRev = JSON.parse(JSON.stringify(chRound.state));
  tamperRev.history[2].scrollExternalLedgerRevision = 103;
  assert.equal(advanceFinalPromotion(tamperRev, { hostContext: questCtx(tamperRev, 'mt-fin2', 'lancer', 1, 2, 'final_lancer', 'mr-fin2') }).ok, false);
  const tamperTerminal = JSON.parse(JSON.stringify(chRound.state));
  tamperTerminal.history[2].scrollExternalTransitions = [
    lineage('scroll-p1', 'sale-t', 'npc_sale', 2, 0, 100, 101),
    lineage('scroll-p1', 'buy-t', 'shop_purchase', 0, 2, 101, 102),
  ];
  assert.equal(advanceFinalPromotion(tamperTerminal, { hostContext: questCtx(tamperTerminal, 'mt-fin3', 'lancer', 1, 2, 'final_lancer', 'mr-fin3') }).ok, false);
  // v1.5.0 state (no ledger field in history) still validates and upgrades
  const v15State = JSON.parse(JSON.stringify(ch1.state));
  v15State.version = '1.5.0';
  for (const record of v15State.history) delete record.scrollExternalLedgerRevision;
  const upgraded = changePromotionWithScroll(v15State, { targetBranchId: 'lancer', hostContext: ctx(v15State, 'mt-upgrade', 'berserker', 'lancer', 2, [], 100) });
  assert.equal(upgraded.ok, true, JSON.stringify(upgraded));
  assert.equal(upgraded.state.version, '1.6.0');
});
