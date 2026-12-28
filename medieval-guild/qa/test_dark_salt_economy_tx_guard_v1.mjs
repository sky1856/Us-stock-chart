import assert from 'node:assert/strict';
import {
  planStashTransfer, planNewCharacterPreservingStash, planShopPurchase,
  replayDecision, classifyPersistOutcome, bagViewSignature, bagNeedsRender,
} from '../modules/dark_salt_economy_tx_guard_v1.js';

let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const base = {
  accountId: 'acc1', characterId: 'char1', requestId: 'req1', direction: 'deposit',
  uids: ['g:1'], characterUids: ['g:1', 'g:2'], stashUids: ['s:1'],
  expected: { characterRevision: 3, stashRevision: 5 }, current: { characterRevision: 3, stashRevision: 5 },
};

t('deposit exact uid candidate', () => {
  const r = planStashTransfer(base);
  assert.equal(r.ok, true); assert.equal(r.successAllowed, false);
  assert.deepEqual(r.payload.after.characterUids, ['g:2']);
  assert.deepEqual(r.payload.after.stashUids, ['g:1', 's:1']);
  assert.equal(r.verified, false); assert.equal(r.applied, false);
});
t('same uid selected twice rejected (dot counterexample)', () => {
  assert.equal(planStashTransfer({ ...base, uids: ['g:1', 'g:1'] }).reason, 'INVALID_UIDS');
});
t('withdraw exact uid', () => {
  const r = planStashTransfer({ ...base, direction: 'withdraw', uids: ['s:1'] });
  assert.equal(r.ok, true); assert.deepEqual(r.payload.after.stashUids, []);
});
t('uid not in source / duplicated state / stale revision', () => {
  assert.equal(planStashTransfer({ ...base, uids: ['x:9'] }).reason, 'UID_NOT_IN_SOURCE');
  assert.equal(planStashTransfer({ ...base, stashUids: ['g:1'] }).reason, 'DUPLICATED_UID_STATE');
  assert.equal(planStashTransfer({ ...base, current: { characterRevision: 4, stashRevision: 5 } }).reason, 'STALE_REVISION');
});
t('batch moves each uid once', () => {
  const r = planStashTransfer({ ...base, uids: ['g:2', 'g:1'] });
  assert.equal(r.ok, true); assert.deepEqual(r.payload.uids, ['g:1', 'g:2']);
});
t('new character preserves shared stash', () => {
  const r = planNewCharacterPreservingStash({
    accountId: 'acc1', requestId: 'req2', newCharacterId: 'char2',
    existingCharacterIds: ['char1'], stashUids: ['s:1', 's:2'], stashRevision: 7,
  });
  assert.equal(r.ok, true); assert.equal(r.payload.stashAction, 'preserve');
  assert.deepEqual(r.payload.stashUids, ['s:1', 's:2']);
  assert.equal(planNewCharacterPreservingStash({
    accountId: 'acc1', requestId: 'req2', newCharacterId: 'char1',
    existingCharacterIds: ['char1'], stashUids: [], stashRevision: 7,
  }).reason, 'CHARACTER_EXISTS');
});
const shop = {
  accountId: 'acc1', characterId: 'char1', requestId: 'req3',
  offer: { offerId: 'offer1', itemId: 'gear_uncommon', price: 100, day: 10, stock: 2 },
  selected: { itemId: 'gear_uncommon', price: 100, day: 10 },
  gold: 250, inventoryUids: ['g:1'], newUid: 'g:9', expectedRevision: 1, currentRevision: 1,
};
t('shop purchase candidate', () => {
  const r = planShopPurchase(shop);
  assert.equal(r.ok, true); assert.equal(r.payload.goldAfter, 150); assert.equal(r.payload.stockAfter, 1);
});
t('midnight generic offer change rejected', () => {
  assert.equal(planShopPurchase({ ...shop, offer: { ...shop.offer, itemId: 'gear_rare', price: 300, day: 11 } }).reason, 'OFFER_CHANGED');
  assert.equal(planShopPurchase({ ...shop, selected: { ...shop.selected, price: 90 } }).reason, 'OFFER_CHANGED');
});
t('shop gold/stock/uid guards', () => {
  assert.equal(planShopPurchase({ ...shop, gold: 50 }).reason, 'INSUFFICIENT_GOLD');
  assert.equal(planShopPurchase({ ...shop, offer: { ...shop.offer, stock: 0 } }).reason, 'OUT_OF_STOCK');
  assert.equal(planShopPurchase({ ...shop, newUid: 'g:1' }).reason, 'UID_EXISTS');
});
t('replay exact vs conflict', () => {
  const c = planStashTransfer(base);
  const processed = [{ requestId: c.requestId, txId: c.txId, digest: c.digest }];
  assert.equal(replayDecision({ candidate: c, processed }).outcome, 'exact_replay_no_side_effect');
  assert.equal(replayDecision({ candidate: { ...c, digest: 'x' }, processed }).reason, 'REQUEST_CONFLICT');
  assert.equal(replayDecision({ candidate: c, processed: [] }).outcome, 'new');
});
t('persist classification: partial never success', () => {
  const txId = 'tx:req1:abc';
  assert.equal(classifyPersistOutcome({ txId, stores: { character: 'ok', stash: 'ok', receipt: 'ok' }, readback: { placement: 'after', receiptTxId: txId } }).outcome, 'committed');
  const partial = classifyPersistOutcome({ txId, stores: { character: 'ok', stash: 'failed', receipt: 'failed' }, readback: { placement: 'mixed', receiptTxId: null } });
  assert.equal(partial.outcome, 'indeterminate'); assert.equal(partial.successAllowed, false); assert.equal(partial.recoveryRequired, true);
  const unknown = classifyPersistOutcome({ txId, stores: { character: 'unknown', stash: 'ok', receipt: 'ok' }, readback: { placement: 'after', receiptTxId: txId } });
  assert.equal(unknown.successAllowed, false);
  const clean = classifyPersistOutcome({ txId, stores: { character: 'failed', stash: 'failed', receipt: 'failed' }, readback: { placement: 'before', receiptTxId: null } });
  assert.equal(clean.outcome, 'failed_clean'); assert.equal(clean.retryAllowed, true);
  const lost = classifyPersistOutcome({ txId, stores: { character: 'ok', stash: 'ok', receipt: 'ok' }, readback: { placement: 'before', receiptTxId: null } });
  assert.equal(lost.outcome, 'indeterminate');
});
t('bag signature covers uid/rarity/atk/name (dot counterexample)', () => {
  const a = [{ uid: 'g1', catalogId: 'sword', qty: 1, eq: false, stage: 1, rarity: 'common', atk: 5, name: '검' }];
  const sig = bagViewSignature(a).signature;
  for (const changed of [
    [{ ...a[0], uid: 'g2' }], [{ ...a[0], rarity: 'rare' }],
    [{ ...a[0], atk: 999 }], [{ ...a[0], name: '다른검' }],
  ]) assert.equal(bagNeedsRender(sig, changed).needsRender, true);
  assert.equal(bagNeedsRender(sig, a).needsRender, false);
});
t('hostile inputs fail closed', () => {
  const evil = { ...base }; Object.defineProperty(evil, 'uids', { get() { throw new Error('x'); } });
  assert.equal(planStashTransfer(evil).ok, false);
  assert.equal(planStashTransfer({ ...base, uids: ['__proto__'] }).ok, false);
  assert.equal(planShopPurchase({ ...shop, gold: Number.MAX_VALUE }).ok, false);
  assert.equal(bagViewSignature([{ uid: 'g1', catalogId: 'sword', qty: 1, extra: 1 }]).ok, false);
  const sparse = []; sparse[1] = 'g:1';
  assert.equal(planStashTransfer({ ...base, uids: sparse }).ok, false);
});
console.log(`PASS ${n}/${n}`);
