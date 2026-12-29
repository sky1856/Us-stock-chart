import assert from 'node:assert/strict';
import {
  planStashTransfer, planNewCharacterPreservingStash, planShopPurchase,
  replayDecision, classifyPersistOutcome, bagViewSignature, bagNeedsRender, validateCandidate,
  buildDurableReceiptRecord, validateDurableReceipt,
} from '../modules/dark_salt_economy_tx_guard_v1.js';

let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const authority = { stashCapacity: 48, bagCapacity: 24, maxCharacters: 4, configRevision: 9, expectedConfigRevision: 9 };
const base = {
  accountId: 'acc1', characterId: 'char1', requestId: 'req1', direction: 'deposit',
  uids: ['g:1'], characterUids: ['g:1', 'g:2'], stashUids: ['s:1'],
  expected: { characterRevision: 3, stashRevision: 5 }, current: { characterRevision: 3, stashRevision: 5 },
  authority,
};
const shop = {
  accountId: 'acc1', characterId: 'char1', requestId: 'req3',
  offer: { offerId: 'offer1', itemId: 'gear_uncommon', price: 100, day: 10, stock: 2 },
  selected: { itemId: 'gear_uncommon', price: 100, day: 10 },
  gold: 250, inventoryUids: ['g:1'], newUid: 'g:9', expectedRevision: 1, currentRevision: 1, authority,
};
const clone = (v) => JSON.parse(JSON.stringify(v));
const receiptOf = (c, attemptId = 'att1', epoch = 1) => buildDurableReceiptRecord({ candidate: c, attemptId, epoch });

t('deposit exact uid candidate deep-frozen', () => {
  const r = planStashTransfer(base);
  assert.equal(r.ok, true); assert.equal(r.successAllowed, false);
  assert.deepEqual(r.payload.after.characterUids, ['g:2']);
  assert.deepEqual(r.payload.after.stashUids, ['g:1', 's:1']);
  assert.ok(Object.isFrozen(r.payload) && Object.isFrozen(r.payload.after)
    && Object.isFrozen(r.payload.after.stashUids) && Object.isFrozen(r.payload.moves)
    && Object.isFrozen(r.payload.moves[0]) && Object.isFrozen(r.payload.storeBindings[0]));
  assert.throws(() => { r.payload.after.stashUids.push('g:2'); }, TypeError);
  assert.throws(() => { r.payload.uids.push('g:2'); }, TypeError);
  assert.throws(() => { r.payload.moves.pop(); }, TypeError);
  assert.ok(validateCandidate(r));
});
t('mutated payload copy is not exact replay (dot 1)', () => {
  const c = planStashTransfer(base);
  for (const mutate of [
    (x) => { x.payload.after.stashUids.push('g:2'); },
    (x) => { x.payload.uids.push('g:2'); },
    (x) => { x.payload.moves.pop(); },
    (x) => { x.payload.accountId = 'acc2'; },
    (x) => { x.payload.nextRevisions.stashRevision = 99; },
    (x) => { x.payload.authority.bagCapacity = 99; },
  ]) {
    const forged = clone(c); mutate(forged);
    assert.equal(validateCandidate(forged), null);
    assert.equal(replayDecision({ candidate: forged, processed: [receiptOf(c)] }).ok, false);
  }
  const nc = planNewCharacterPreservingStash({
    accountId: 'acc1', requestId: 'req2', newCharacterId: 'char2',
    existingCharacterIds: ['char1'], stashUids: ['s:1'], stashRevision: 7, rosterRevision: 2, authority,
  });
  const wiped = clone(nc); wiped.payload.stashUids.length = 0;
  assert.equal(validateCandidate(wiped), null);
});
t('same uid twice / not in source / duplicated / stale', () => {
  assert.equal(planStashTransfer({ ...base, uids: ['g:1', 'g:1'] }).reason, 'INVALID_UIDS');
  assert.equal(planStashTransfer({ ...base, uids: ['x:9'] }).reason, 'UID_NOT_IN_SOURCE');
  assert.equal(planStashTransfer({ ...base, stashUids: ['g:1'] }).reason, 'DUPLICATED_UID_STATE');
  assert.equal(planStashTransfer({ ...base, current: { characterRevision: 4, stashRevision: 5 } }).reason, 'STALE_REVISION');
  const w = planStashTransfer({ ...base, direction: 'withdraw', uids: ['s:1'] });
  assert.equal(w.ok, true); assert.deepEqual(w.payload.after.stashUids, []);
});
t('capacity authority: stash 48 full rejects 49th (dot 3)', () => {
  const full = Array.from({ length: 48 }, (_, i) => `s:${i}`);
  assert.equal(planStashTransfer({ ...base, stashUids: full }).reason, 'STORE_CAP');
  assert.equal(planStashTransfer({ ...base, stashUids: [...full, 's:99'] }).reason, 'STORE_CAP');
  assert.equal(planStashTransfer({ ...base, authority: { ...authority, stashCapacity: 512 } }).reason, 'INVALID_AUTHORITY');
  assert.equal(planStashTransfer({ ...base, authority: { ...authority, expectedConfigRevision: 8 } }).reason, 'INVALID_AUTHORITY');
  const bagFull = Array.from({ length: 24 }, (_, i) => `b:${i}`);
  assert.equal(planShopPurchase({ ...shop, inventoryUids: bagFull }).reason, 'STORE_CAP');
  assert.equal(planNewCharacterPreservingStash({
    accountId: 'acc1', requestId: 'req2', newCharacterId: 'char9',
    existingCharacterIds: ['c1', 'c2', 'c3', 'c4'], stashUids: [], stashRevision: 1, rosterRevision: 2, authority,
  }).reason, 'CHARACTER_CAP');
});
t('new character preserves shared stash', () => {
  const r = planNewCharacterPreservingStash({
    accountId: 'acc1', requestId: 'req2', newCharacterId: 'char2',
    existingCharacterIds: ['char1'], stashUids: ['s:1', 's:2'], stashRevision: 7, rosterRevision: 2, authority,
  });
  assert.equal(r.ok, true); assert.equal(r.payload.stashAction, 'preserve');
  assert.deepEqual(r.payload.stashUids, ['s:1', 's:2']); assert.ok(validateCandidate(r));
});
t('shop purchase + midnight offer change + guards', () => {
  const r = planShopPurchase(shop);
  assert.equal(r.ok, true); assert.equal(r.payload.goldAfter, 150); assert.ok(validateCandidate(r));
  assert.equal(planShopPurchase({ ...shop, offer: { ...shop.offer, itemId: 'gear_rare', price: 300, day: 11 } }).reason, 'OFFER_CHANGED');
  assert.equal(planShopPurchase({ ...shop, gold: 50 }).reason, 'INSUFFICIENT_GOLD');
  assert.equal(planShopPurchase({ ...shop, newUid: 'g:1' }).reason, 'UID_EXISTS');
});
t('replay: durable receipt ledger only (dot 8168686505-3)', () => {
  const c = planStashTransfer(base);
  const conflict = planStashTransfer({ ...base, uids: ['g:2'] });
  const rc = receiptOf(c); const rconf = receiptOf(conflict);
  assert.ok(validateDurableReceipt(rc));
  // 미적용 plan 후보 자체는 원장에 넣어도 exact replay 아님
  assert.equal(replayDecision({ candidate: c, processed: [c] }).reason, 'INVALID_PROCESSED');
  assert.equal(replayDecision({ candidate: c, processed: [rc] }).outcome, 'exact_replay_no_side_effect');
  assert.equal(replayDecision({ candidate: c, processed: [] }).outcome, 'new');
  assert.equal(replayDecision({ candidate: c, processed: [rc, rconf] }).reason, 'INVALID_PROCESSED');
  assert.equal(replayDecision({ candidate: c, processed: [rconf, rc] }).reason, 'INVALID_PROCESSED');
  assert.equal(replayDecision({ candidate: c, processed: [rc, null] }).reason, 'INVALID_PROCESSED');
  assert.equal(replayDecision({ candidate: c, processed: [rc, rc] }).reason, 'INVALID_PROCESSED');
  assert.equal(replayDecision({ candidate: c, processed: [{ ...clone(rc), durable: false }] }).reason, 'INVALID_PROCESSED');
  assert.equal(replayDecision({ candidate: c, processed: [{ ...clone(rc), accountId: 'acc2' }] }).reason, 'INVALID_PROCESSED');
  assert.equal(replayDecision({ candidate: { ...clone(c), txId: '', digest: '' }, processed: [] }).ok, false);
  assert.equal(replayDecision({ candidate: conflict, processed: [rc] }).reason, 'REQUEST_CONFLICT');
});
function evidenceFor(c, mode) {
  const stores = c.payload.storeBindings.map((b) => mode === 'after'
    ? { store: b.store, state: 'ok', revision: b.nextRevision, digest: b.afterDigest }
    : { store: b.store, state: 'failed', revision: b.expectedRevision, digest: b.beforeDigest });
  return {
    accountId: c.payload.accountId, characterId: c.payload.characterId, stores,
    readback: {
      placement: mode, source: 'host_durable_readback', attemptId: 'att1', epoch: 1, candidateDigest: c.digest,
      receipt: mode === 'after'
        ? { txId: c.txId, digest: c.digest, accountId: c.payload.accountId, characterId: c.payload.characterId, durable: true, attemptId: 'att1', epoch: 1 }
        : null,
    },
  };
}
t('persist: evidence-bound committed only (dot 5)', () => {
  const c = planStashTransfer(base);
  assert.equal(classifyPersistOutcome({ candidate: c, evidence: evidenceFor(c, 'after'), expectedAttempt: { attemptId: 'att1', epoch: 1 } }).outcome, 'committed');
  assert.equal(classifyPersistOutcome({ candidate: c, evidence: evidenceFor(c, 'before'), expectedAttempt: { attemptId: 'att1', epoch: 1 } }).outcome, 'failed_clean');
  // caller strings alone / arbitrary txId
  assert.equal(classifyPersistOutcome({ txId: 'tx:arbitrary', stores: {}, readback: {} }).ok, false);
  const ev = evidenceFor(c, 'after'); ev.stores[0].digest = '0000000000000000';
  const ind = classifyPersistOutcome({ candidate: c, evidence: ev, expectedAttempt: { attemptId: 'att1', epoch: 1 } });
  assert.equal(ind.outcome, 'indeterminate'); assert.equal(ind.quarantine, true); assert.equal(ind.freeze, true);
  assert.equal(ind.successAllowed, false);
  const ev2 = evidenceFor(c, 'after'); ev2.readback.receipt.durable = false;
  assert.equal(classifyPersistOutcome({ candidate: c, evidence: ev2, expectedAttempt: { attemptId: 'att1', epoch: 1 } }).successAllowed, false);
  const ev3 = evidenceFor(c, 'after'); ev3.accountId = 'acc2';
  assert.equal(classifyPersistOutcome({ candidate: c, evidence: ev3, expectedAttempt: { attemptId: 'att1', epoch: 1 } }).ok, false);
  const ev4 = evidenceFor(c, 'after'); ev4.readback.source = 'caller_claim';
  assert.equal(classifyPersistOutcome({ candidate: c, evidence: ev4, expectedAttempt: { attemptId: 'att1', epoch: 1 } }).ok, false);
  const ev5 = evidenceFor(c, 'after'); ev5.stores[1].state = 'unknown';
  assert.equal(classifyPersistOutcome({ candidate: c, evidence: ev5, expectedAttempt: { attemptId: 'att1', epoch: 1 } }).outcome, 'indeterminate');
});
t('bag signature: order + view + fields (dot 4)', () => {
  const view = { viewRevision: 1, folderId: 'all', selectedUid: null, capacity: 24, sortMode: 'display_order' };
  const a = [
    { uid: 'g1', catalogId: 'sword', qty: 1, eq: false, stage: 1, rarity: 'common', atk: 5, name: '검', revision: 1 },
    { uid: 'g2', catalogId: 'shield', qty: 1, eq: true, stage: 0, rarity: 'rare', atk: 0, name: '방패', revision: 3 },
  ];
  const sig = bagViewSignature(a, view).signature;
  assert.equal(bagNeedsRender(sig, a, view).needsRender, false);
  assert.equal(bagNeedsRender(sig, [a[1], a[0]], view).needsRender, true); // 순서 변경
  assert.equal(bagNeedsRender(sig, a, { ...view, viewRevision: 2 }).needsRender, true);
  assert.equal(bagNeedsRender(sig, a, { ...view, folderId: 'weapon' }).needsRender, true);
  assert.equal(bagNeedsRender(sig, a, { ...view, selectedUid: 'g1' }).needsRender, true);
  assert.equal(bagNeedsRender(sig, a, { ...view, capacity: 48 }).needsRender, true);
  for (const changed of [[{ ...a[0], uid: 'g9' }, a[1]], [{ ...a[0], rarity: 'rare' }, a[1]],
    [{ ...a[0], atk: 999 }, a[1]], [{ ...a[0], name: '다른검' }, a[1]], [{ ...a[0], revision: 2 }, a[1]]]) {
    assert.equal(bagNeedsRender(sig, changed, view).needsRender, true);
  }
  const { revision, ...noRev } = a[0];
  assert.equal(bagViewSignature([noRev, a[1]], view).ok, false); // 누락 필드 거부
});
t('hostile inputs fail closed', () => {
  const evil = { ...base }; Object.defineProperty(evil, 'uids', { get() { throw new Error('x'); } });
  assert.equal(planStashTransfer(evil).ok, false);
  assert.equal(planStashTransfer({ ...base, uids: ['__proto__'] }).ok, false);
  assert.equal(planShopPurchase({ ...shop, gold: Number.MAX_VALUE }).ok, false);
  const sparse = []; sparse[1] = 'g:1';
  assert.equal(planStashTransfer({ ...base, uids: sparse }).ok, false);
  const c = planStashTransfer(base);
  const proxy = new Proxy(clone(c), { ownKeys() { throw new Error('x'); } });
  assert.equal(validateCandidate(proxy), null);
});

t('concurrent new character: shared roster CAS (dot 8168686505-1)', () => {
  const mk = (id, req) => planNewCharacterPreservingStash({
    accountId: 'acc1', requestId: req, newCharacterId: id,
    existingCharacterIds: ['c1', 'c2', 'c3'], stashUids: ['s:1'],
    stashRevision: 7, rosterRevision: 4, authority,
  });
  const c4 = mk('c4', 'reqA'); const c5 = mk('c5', 'reqB');
  assert.equal(c4.ok, true); assert.equal(c5.ok, true);
  const rb = (c) => c.payload.storeBindings.find((b) => b.store === 'account_roster');
  // 둘 다 같은 roster expectedRevision·beforeDigest -> host CAS 하나만 통과
  assert.equal(rb(c4).expectedRevision, 4); assert.equal(rb(c5).expectedRevision, 4);
  assert.equal(rb(c4).beforeDigest, rb(c5).beforeDigest);
  assert.notEqual(rb(c4).afterDigest, rb(c5).afterDigest);
  assert.deepEqual(c4.payload.rosterAfter, ['c1', 'c2', 'c3', 'c4']);
  // roster 변조/누락 거부
  const forged = clone(c4); forged.payload.rosterAfter.push('c5');
  assert.equal(validateCandidate(forged), null);
  assert.equal(planNewCharacterPreservingStash({
    accountId: 'acc1', requestId: 'reqC', newCharacterId: 'c4',
    existingCharacterIds: ['c1'], stashUids: [], stashRevision: 7, authority,
  }).ok, false); // rosterRevision 누락
});
t('stale attempt evidence rejected (dot 8168686505-2)', () => {
  const c = planStashTransfer(base);
  const exp = { attemptId: 'att2', epoch: 2 };
  // 옛 attempt after 증거를 현재 실행에 재사용
  const oldAfter = classifyPersistOutcome({ candidate: c, evidence: evidenceFor(c, 'after'), expectedAttempt: exp });
  assert.equal(oldAfter.ok, false); assert.equal(oldAfter.reason, 'STALE_ATTEMPT_EVIDENCE');
  assert.equal(oldAfter.successAllowed, false); assert.equal(oldAfter.quarantine, true);
  // 다른 attempt before 증거로 retry 허용 금지
  const oldBefore = classifyPersistOutcome({ candidate: c, evidence: evidenceFor(c, 'before'), expectedAttempt: exp });
  assert.equal(oldBefore.ok, false); assert.equal(oldBefore.retryAllowed, false);
  // readback은 현재 attempt인데 receipt만 옛 attempt
  const ev = evidenceFor(c, 'after'); ev.readback.attemptId = 'att2'; ev.readback.epoch = 2;
  const mixed = classifyPersistOutcome({ candidate: c, evidence: ev, expectedAttempt: exp });
  assert.equal(mixed.successAllowed, false); assert.equal(mixed.outcome, 'indeterminate');
  // expectedAttempt 누락
  assert.equal(classifyPersistOutcome({ candidate: c, evidence: evidenceFor(c, 'after') }).ok, false);
});
console.log(`PASS ${n}/${n}`);
