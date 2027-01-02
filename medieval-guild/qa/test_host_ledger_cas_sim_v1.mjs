// QA for host_ledger_cas_sim_v1.js — simulated contract only.
// Run: node medieval-guild/qa/test_host_ledger_cas_sim_v1.mjs
import assert from 'node:assert/strict';
import {
  BLOCK_META,
  createSimulatedHostLedgerCas,
  restoreSimulatedHostLedgerCas,
  simulatedSnapshotDigest,
} from '../src/muse/host_ledger_cas_sim_v1.js';

// Simulates the authority readback channel: revision + digest +
// complete records as the real host would publish them, separate
// from the candidate snapshot being restored.
function authorityExpectation(snapshot) {
  return {
    expectedLedgerRevision: snapshot.ledgerRevision,
    expectedSnapshotDigest: simulatedSnapshotDigest(snapshot),
    expectedNextTokenSeq: snapshot.nextTokenSeq,
    expectedEntries: snapshot.entries,
    expectedItems: snapshot.items,
    expectedTransitionProofs: snapshot.transitionProofs,
  };
}

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log('ok ' + passed + ' - ' + name);
}

const DIGEST_A = 'a'.repeat(64);
const DIGEST_B = 'b'.repeat(64);
const claimA = {
  receiptId: 'rcpt-boss-1', payloadDigest: DIGEST_A,
  accountId: 'acct-1', encounterId: 'enc-boss-1', amount: 500,
};
const scopeA = {
  receiptId: 'rcpt-boss-1', payloadDigest: DIGEST_A,
  accountId: 'acct-1', encounterId: 'enc-boss-1',
};

check('BLOCK_META marks simulation, verified/applied false', () => {
  assert.equal(BLOCK_META.simulated, true);
  assert.equal(BLOCK_META.isRealHost, false);
  assert.equal(BLOCK_META.verified, false);
  assert.equal(BLOCK_META.applied, false);
});

const host = createSimulatedHostLedgerCas();

check('readback before claim is UNCONFIRMED_RETRYABLE', () => {
  const r = host.simulatedClassifyReadbackAfterAckLoss({ ...scopeA, amount: 500 });
  assert.equal(r.status, 'UNCONFIRMED_RETRYABLE');
  assert.equal(r.simulated, true);
  assert.equal(r.verified, false);
  assert.equal(r.applied, false);
});

check('insert-if-absent claim lands CLAIMED_UNPAID at entryRevision 1', () => {
  const r = host.simulatedClaim({ ...claimA, expectedLedgerRevision: 0 });
  assert.equal(r.ok, true);
  assert.equal(r.status, 'CLAIMED_UNPAID');
  assert.equal(r.entry.entryRevision, 1);
  assert.equal(r.ledgerRevision, 1);
});

check('duplicate identical claim is idempotent, no revision change', () => {
  const r = host.simulatedClaim({ ...claimA });
  assert.equal(r.status, 'ALREADY_CLAIMED_UNPAID');
  assert.equal(r.ledgerRevision, 1);
});

check('same receiptId with different digest is MISMATCH_HOLD, no mutation', () => {
  const r = host.simulatedClaim({ ...claimA, payloadDigest: DIGEST_B });
  assert.equal(r.ok, false);
  assert.equal(r.status, 'MISMATCH_HOLD');
  assert.equal(r.ledgerRevision, 1);
});

check('same receiptId under another account/encounter cannot mint a second entry', () => {
  const r = host.simulatedClaim({ ...claimA, accountId: 'acct-2', encounterId: 'enc-other' });
  assert.equal(r.status, 'MISMATCH_HOLD');
  assert.equal(host.simulatedReadLedgerRevision().ledgerRevision, 1);
});

check('forged authority fields HOLD (verified/status/token smuggling)', () => {
  for (const extra of [{ verified: true }, { status: 'PAID' }, { tokenConsumed: false }, { applied: true }]) {
    const r = host.simulatedClaim({ ...claimA, receiptId: 'rcpt-forged', ...extra });
    assert.equal(r.ok, false);
    assert.equal(r.status, 'HOLD');
  }
  assert.equal(host.simulatedGetEntry({ receiptId: 'rcpt-forged' }).status, 'NOT_FOUND');
});

check('omitted fields HOLD', () => {
  const { amount, ...noAmount } = claimA;
  assert.equal(host.simulatedClaim({ ...noAmount, receiptId: 'rcpt-omit' }).status, 'HOLD');
  assert.equal(host.simulatedClaim(null).status, 'HOLD');
  assert.equal(host.simulatedClaim('rcpt').status, 'HOLD');
  assert.equal(host.simulatedClaim([claimA]).status, 'HOLD');
});

check('hostile getter is never invoked and fails closed', () => {
  let invoked = false;
  const evil = { ...claimA, receiptId: 'rcpt-evil' };
  Object.defineProperty(evil, 'amount', {
    enumerable: true,
    get() { invoked = true; return 500; },
  });
  const r = host.simulatedClaim(evil);
  assert.equal(r.status, 'HOLD');
  assert.equal(invoked, false);
  assert.equal(host.simulatedGetEntry({ receiptId: 'rcpt-evil' }).status, 'NOT_FOUND');
});

check('throwing Proxy trap fails closed without throwing', () => {
  const evil = new Proxy({ ...claimA, receiptId: 'rcpt-proxy' }, {
    getPrototypeOf() { throw new Error('trap'); },
  });
  const r = host.simulatedClaim(evil);
  assert.equal(r.ok, false);
  assert.equal(r.status, 'HOLD');
});

check('reentrant call from a Proxy trap holds both inner and outer, no mutation', () => {
  const before = host.simulatedReadLedgerRevision().ledgerRevision;
  let inner = null;
  const target = { ...claimA, receiptId: 'rcpt-reentrant' };
  const evil = new Proxy(target, {
    getOwnPropertyDescriptor(t, prop) {
      if (inner === null) inner = host.simulatedClaim({ ...claimA, receiptId: 'rcpt-inner' });
      return Object.getOwnPropertyDescriptor(t, prop);
    },
  });
  const outer = host.simulatedClaim(evil);
  assert.equal(inner.status, 'REENTRANT_HOLD');
  assert.equal(outer.ok, false);
  assert.equal(host.simulatedReadLedgerRevision().ledgerRevision, before);
  assert.equal(host.simulatedGetEntry({ receiptId: 'rcpt-reentrant' }).status, 'NOT_FOUND');
  assert.equal(host.simulatedGetEntry({ receiptId: 'rcpt-inner' }).status, 'NOT_FOUND');
});

check('revision CAS conflict on a fresh claim inserts nothing', () => {
  const r = host.simulatedClaim({
    receiptId: 'rcpt-cas', payloadDigest: DIGEST_A, accountId: 'acct-1',
    encounterId: 'enc-2', amount: 10, expectedLedgerRevision: 999,
  });
  assert.equal(r.status, 'REVISION_CONFLICT');
  assert.equal(host.simulatedGetEntry({ receiptId: 'rcpt-cas' }).status, 'NOT_FOUND');
});

check('readback of claimed entry is CLAIMED_UNPAID; wrong amount is MISMATCH_HOLD', () => {
  assert.equal(host.simulatedClassifyReadbackAfterAckLoss({ ...scopeA, amount: 500 }).status, 'CLAIMED_UNPAID');
  assert.equal(host.simulatedClassifyReadbackAfterAckLoss({ ...scopeA, amount: 501 }).status, 'MISMATCH_HOLD');
});

check('pay without an issued token is TOKEN_HOLD and stays unpaid', () => {
  const r = host.simulatedPayCas({ ...claimA, claimToken: 'simtok_forged', expectedEntryRevision: 1 });
  assert.equal(r.status, 'TOKEN_HOLD');
  assert.equal(host.simulatedGetEntry({ receiptId: 'rcpt-boss-1' }).entry.status, 'CLAIMED_UNPAID');
});

let tokenA;
check('claim token issued exactly once; second issue held', () => {
  const r = host.simulatedIssueClaimToken({ ...scopeA, expectedEntryRevision: 1 });
  assert.equal(r.status, 'TOKEN_ISSUED');
  assert.equal(typeof r.claimToken, 'string');
  tokenA = r.claimToken;
  const again = host.simulatedIssueClaimToken({ ...scopeA, expectedEntryRevision: 1 });
  assert.equal(again.ok, false);
  assert.equal(again.status, 'TOKEN_ALREADY_ISSUED_HOLD');
});

check('pay CAS with stale expectedEntryRevision conflicts, token not consumed', () => {
  const r = host.simulatedPayCas({ ...claimA, claimToken: tokenA, expectedEntryRevision: 7 });
  assert.equal(r.status, 'REVISION_CONFLICT');
  assert.equal(host.simulatedGetEntry({ receiptId: 'rcpt-boss-1' }).entry.tokenConsumed, false);
});

check('single CLAIMED_UNPAID -> PAID CAS succeeds and consumes the token', () => {
  const r = host.simulatedPayCas({ ...claimA, claimToken: tokenA, expectedEntryRevision: 1 });
  assert.equal(r.ok, true);
  assert.equal(r.status, 'PAID');
  assert.equal(r.entry.entryRevision, 2);
  assert.equal(r.entry.tokenConsumed, true);
});

check('duplicate pay with same consumed token is ALREADY_PAID, no second payout/revision', () => {
  const before = host.simulatedReadLedgerRevision().ledgerRevision;
  const r = host.simulatedPayCas({ ...claimA, claimToken: tokenA, expectedEntryRevision: 1 });
  assert.equal(r.status, 'ALREADY_PAID');
  assert.equal(r.ledgerRevision, before);
  assert.equal(host.simulatedClaim({ ...claimA }).status, 'ALREADY_PAID');
  assert.equal(host.simulatedClassifyReadbackAfterAckLoss({ ...claimA }).status, 'ALREADY_PAID');
});

check('consumed token reused against another entry is TOKEN_REUSED_HOLD', () => {
  const claimB = {
    receiptId: 'rcpt-boss-2', payloadDigest: DIGEST_B,
    accountId: 'acct-1', encounterId: 'enc-boss-2', amount: 700,
  };
  assert.equal(host.simulatedClaim(claimB).status, 'CLAIMED_UNPAID');
  const r = host.simulatedPayCas({ ...claimB, claimToken: tokenA, expectedEntryRevision: 1 });
  assert.equal(r.status, 'TOKEN_REUSED_HOLD');
  assert.equal(host.simulatedGetEntry({ receiptId: 'rcpt-boss-2' }).entry.status, 'CLAIMED_UNPAID');
});

// ---- reconnect: serialize / restore exactly-once ----
let tokenB;
check('serialize/restore preserves exactly-once (paid stays paid, token stays single-use)', () => {
  const issued = host.simulatedIssueClaimToken({
    receiptId: 'rcpt-boss-2', payloadDigest: DIGEST_B,
    accountId: 'acct-1', encounterId: 'enc-boss-2', expectedEntryRevision: 1,
  });
  assert.equal(issued.status, 'TOKEN_ISSUED');
  tokenB = issued.claimToken;

  const snap = host.simulatedSerialize();
  assert.equal(snap.status, 'SERIALIZED');
  assert.equal(snap.snapshot.simulated, true);
  assert.equal(snap.snapshot.verified, false);
  assert.equal(snap.snapshot.applied, false);
  // Raw tokens never appear in the snapshot.
  assert.equal(JSON.stringify(snap.snapshot).includes(tokenA), false);
  assert.equal(JSON.stringify(snap.snapshot).includes(tokenB), false);

  const snapJson = JSON.parse(JSON.stringify(snap.snapshot));
  const restored = restoreSimulatedHostLedgerCas(snapJson, authorityExpectation(snapJson));
  assert.equal(restored.ok, true);
  assert.equal(restored.status, 'RESTORED');
  const h2 = restored.ledger;

  // Duplicate claim/pay after reconnect: no second payout.
  assert.equal(h2.simulatedClaim({ ...claimA }).status, 'ALREADY_PAID');
  const dupPay = h2.simulatedPayCas({ ...claimA, claimToken: tokenA, expectedEntryRevision: 1 });
  assert.equal(dupPay.status, 'ALREADY_PAID');
  assert.equal(dupPay.ledgerRevision, restored.ledgerRevision);

  // Token issued before disconnect still pays exactly once after it.
  const claimB = {
    receiptId: 'rcpt-boss-2', payloadDigest: DIGEST_B,
    accountId: 'acct-1', encounterId: 'enc-boss-2', amount: 700,
  };
  assert.equal(h2.simulatedPayCas({ ...claimB, claimToken: tokenB, expectedEntryRevision: 1 }).status, 'PAID');
  assert.equal(h2.simulatedPayCas({ ...claimB, claimToken: tokenB, expectedEntryRevision: 1 }).status, 'ALREADY_PAID');
});

check('forged snapshot (PAID without consumed token) restores nothing', () => {
  const snap = host.simulatedSerialize().snapshot;
  const forged = JSON.parse(JSON.stringify(snap));
  forged.entries[0].tokenConsumed = false;
  const r = restoreSimulatedHostLedgerCas(forged);
  assert.equal(r.ok, false);
  assert.equal(r.status, 'HOLD');
  assert.equal(r.ledger, undefined);
});

check('forged snapshot (extra field / duplicate receipt / rewound revision) HOLDs', () => {
  const snap = host.simulatedSerialize().snapshot;
  const extra = JSON.parse(JSON.stringify(snap));
  extra.verified = true;
  assert.equal(restoreSimulatedHostLedgerCas(extra).status, 'HOLD');
  const dup = JSON.parse(JSON.stringify(snap));
  dup.entries.push({ ...dup.entries[0] });
  assert.equal(restoreSimulatedHostLedgerCas(dup).status, 'HOLD');
  const rewound = JSON.parse(JSON.stringify(snap));
  rewound.ledgerRevision = 0;
  assert.equal(restoreSimulatedHostLedgerCas(rewound).status, 'HOLD');
});

check('restoring an older snapshot into a live instance is STALE_RESTORE_HOLD', () => {
  const snap = host.simulatedSerialize().snapshot;
  const snapJson = JSON.parse(JSON.stringify(snap));
  const r = host.simulatedRestoreFromSnapshot(snapJson, authorityExpectation(snapJson));
  assert.equal(r.ok, false);
  assert.equal(r.status, 'STALE_RESTORE_HOLD');
});

// ---- item UID lifecycle ----
const itemHost = createSimulatedHostLedgerCas();

check('item UID registers once; identical duplicate is idempotent', () => {
  const r = itemHost.simulatedRegisterItemUid({ itemUid: 'scroll-uid-1', accountId: 'acct-1', quantity: 3 });
  assert.equal(r.status, 'REGISTERED');
  const dup = itemHost.simulatedRegisterItemUid({ itemUid: 'scroll-uid-1', accountId: 'acct-1', quantity: 3 });
  assert.equal(dup.status, 'ALREADY_REGISTERED');
  assert.equal(dup.ledgerRevision, r.ledgerRevision);
  const mismatch = itemHost.simulatedRegisterItemUid({ itemUid: 'scroll-uid-1', accountId: 'acct-9', quantity: 3 });
  assert.equal(mismatch.status, 'MISMATCH_HOLD');
});

let consumedProof1;
check('stash then return with host transition proof bound to the exact transition succeeds (not a revival)', () => {
  const stashed = itemHost.simulatedStashItemUid({
    itemUid: 'scroll-uid-1', accountId: 'acct-1', expectedItemRevision: 1,
  });
  assert.equal(stashed.status, 'STASHED');
  const issued = itemHost.simulatedIssueTransitionProof({
    op: 'RETURN_FROM_STASH', itemUid: 'scroll-uid-1', accountId: 'acct-1',
    quantity: 3, expectedItemRevision: 2,
  });
  assert.equal(issued.status, 'TRANSITION_PROOF_ISSUED');
  assert.equal(issued.proof.fromStatus, 'STASHED');
  assert.equal(issued.proof.toStatus, 'ACTIVE');
  consumedProof1 = issued;
  const returned = itemHost.simulatedReturnItemUidFromStash({
    itemUid: 'scroll-uid-1', accountId: 'acct-1', quantity: 3,
    proofId: issued.proof.proofId, transitionProof: issued.transitionProof,
    expectedItemRevision: 2,
  });
  assert.equal(returned.ok, true);
  assert.equal(returned.status, 'RETURNED_FROM_STASH');
  assert.equal(returned.item.status, 'ACTIVE');
  assert.equal(returned.item.quantity, 3);
  assert.deepEqual([...returned.item.returnHistory], [issued.proof.proofId]);
});

check('stash return with wrong quantity, boss receipt, or consumed proof HOLDs', () => {
  itemHost.simulatedRegisterItemUid({ itemUid: 'scroll-uid-2', accountId: 'acct-1', quantity: 2 });
  itemHost.simulatedStashItemUid({ itemUid: 'scroll-uid-2', accountId: 'acct-1', expectedItemRevision: 1 });
  // An unrelated boss-reward receipt authorizes no item transition.
  itemHost.simulatedClaim({
    receiptId: 'rcpt-boss-unrelated', payloadDigest: DIGEST_A,
    accountId: 'acct-1', encounterId: 'enc-boss-unrelated', amount: 1,
  });
  const bossReceipt = itemHost.simulatedReturnItemUidFromStash({
    itemUid: 'scroll-uid-2', accountId: 'acct-1', quantity: 2,
    receiptId: 'rcpt-boss-unrelated', payloadDigest: DIGEST_A, expectedItemRevision: 2,
  });
  assert.equal(bossReceipt.ok, false);
  const wrongQty = itemHost.simulatedIssueTransitionProof({
    op: 'RETURN_FROM_STASH', itemUid: 'scroll-uid-2', accountId: 'acct-1',
    quantity: 5, expectedItemRevision: 2,
  });
  assert.equal(wrongQty.status, 'MISMATCH_HOLD');
  const noProof = itemHost.simulatedReturnItemUidFromStash({
    itemUid: 'scroll-uid-2', accountId: 'acct-1', quantity: 2,
    proofId: 'proof-missing', transitionProof: 'simproof_forged', expectedItemRevision: 2,
  });
  assert.equal(noProof.status, 'PROOF_BINDING_HOLD');
  // The already-consumed return proof cannot bind a second return.
  const reused = itemHost.simulatedReturnItemUidFromStash({
    itemUid: 'scroll-uid-2', accountId: 'acct-1', quantity: 2,
    proofId: consumedProof1.proof.proofId,
    transitionProof: consumedProof1.transitionProof, expectedItemRevision: 2,
  });
  assert.equal(reused.status, 'RECEIPT_CONSUMED_HOLD');
  assert.equal(itemHost.simulatedGetItemUid({ itemUid: 'scroll-uid-2' }).item.status, 'STASHED');
});

check('partial sale is not terminal; UID stays alive with reduced quantity', () => {
  const r = itemHost.simulatedSellItemUid({
    itemUid: 'scroll-uid-1', accountId: 'acct-1', sellQuantity: 1, expectedItemRevision: 3,
  });
  assert.equal(r.status, 'PARTIALLY_SOLD');
  assert.equal(r.item.quantity, 2);
  assert.equal(r.item.status, 'ACTIVE');
});

check('full sale is terminal; repurchase/re-register of the UID is blocked for any account', () => {
  const sold = itemHost.simulatedSellItemUid({
    itemUid: 'scroll-uid-1', accountId: 'acct-1', sellQuantity: 2, expectedItemRevision: 4,
  });
  assert.equal(sold.status, 'FULLY_SOLD_TERMINAL');
  assert.equal(sold.item.quantity, 0);
  const repurchase = itemHost.simulatedRegisterItemUid({
    itemUid: 'scroll-uid-1', accountId: 'acct-1', quantity: 3,
  });
  assert.equal(repurchase.ok, false);
  assert.equal(repurchase.status, 'TERMINAL_UID_REVIVAL_BLOCKED');
  const otherAccount = itemHost.simulatedRegisterItemUid({
    itemUid: 'scroll-uid-1', accountId: 'acct-2', quantity: 1,
  });
  assert.equal(otherAccount.status, 'TERMINAL_UID_REVIVAL_BLOCKED');
});

check('terminal UID cannot come back via stash return or re-sale', () => {
  const ret = itemHost.simulatedReturnItemUidFromStash({
    itemUid: 'scroll-uid-1', accountId: 'acct-1', quantity: 3,
    proofId: consumedProof1.proof.proofId,
    transitionProof: consumedProof1.transitionProof, expectedItemRevision: 5,
  });
  assert.equal(ret.status, 'TERMINAL_UID_REVIVAL_BLOCKED');
  const resale = itemHost.simulatedSellItemUid({
    itemUid: 'scroll-uid-1', accountId: 'acct-1', sellQuantity: 1, expectedItemRevision: 5,
  });
  assert.equal(resale.status, 'TERMINAL_UID_REVIVAL_BLOCKED');
  const stash = itemHost.simulatedStashItemUid({
    itemUid: 'scroll-uid-1', accountId: 'acct-1', expectedItemRevision: 5,
  });
  assert.equal(stash.status, 'TERMINAL_UID_REVIVAL_BLOCKED');
});

check('terminal UID state survives serialize/restore (still blocked after reconnect)', () => {
  const snap = itemHost.simulatedSerialize().snapshot;
  const snapJson = JSON.parse(JSON.stringify(snap));
  const restored = restoreSimulatedHostLedgerCas(snapJson, authorityExpectation(snapJson));
  assert.equal(restored.ok, true);
  const r = restored.ledger.simulatedRegisterItemUid({
    itemUid: 'scroll-uid-1', accountId: 'acct-1', quantity: 3,
  });
  assert.equal(r.status, 'TERMINAL_UID_REVIVAL_BLOCKED');
  // The merely-stashed UID is distinguishable and still stashed.
  assert.equal(restored.ledger.simulatedGetItemUid({ itemUid: 'scroll-uid-2' }).item.status, 'STASHED');
});

check('invalid numeric shapes HOLD (NaN, Infinity, unsafe, zero, fractional)', () => {
  for (const amount of [NaN, Infinity, Number.MAX_SAFE_INTEGER, 0, -5, 1.5, '500']) {
    const r = host.simulatedClaim({ ...claimA, receiptId: 'rcpt-num', amount });
    assert.equal(r.status, 'HOLD', 'amount=' + String(amount));
  }
});

// ---- DOT 8151561668 counterexample regressions (#925) ----

check('925a: receiptId swap r1->r2 cannot claim/token/pay twice (canonical receipt)', () => {
  const h = createSimulatedHostLedgerCas();
  const base = { payloadDigest: DIGEST_A, accountId: 'acct-1', encounterId: 'enc-boss', amount: 500 };
  assert.equal(h.simulatedClaim({ ...base, receiptId: 'r1' }).status, 'CLAIMED_UNPAID');
  const issued = h.simulatedIssueClaimToken({
    receiptId: 'r1', payloadDigest: DIGEST_A, accountId: 'acct-1',
    encounterId: 'enc-boss', expectedEntryRevision: 1,
  });
  assert.equal(h.simulatedPayCas({ ...base, receiptId: 'r1', claimToken: issued.claimToken, expectedEntryRevision: 1 }).status, 'PAID');
  const before = h.simulatedReadLedgerRevision().ledgerRevision;
  // Identical scope, new receiptId: converges on the canonical entry.
  const alias = h.simulatedClaim({ ...base, receiptId: 'r2' });
  assert.equal(alias.status, 'ALREADY_PAID');
  assert.equal(alias.canonicalReceiptId, 'r1');
  assert.equal(alias.entry.receiptId, 'r1');
  // No second token, no second pay, readback names the canonical receipt.
  assert.equal(h.simulatedIssueClaimToken({
    receiptId: 'r2', payloadDigest: DIGEST_A, accountId: 'acct-1',
    encounterId: 'enc-boss', expectedEntryRevision: 1,
  }).status, 'CANONICAL_RECEIPT_HOLD');
  assert.equal(h.simulatedPayCas({
    ...base, receiptId: 'r2', claimToken: issued.claimToken, expectedEntryRevision: 1,
  }).status, 'CANONICAL_RECEIPT_HOLD');
  assert.equal(h.simulatedClassifyReadbackAfterAckLoss({ ...base, receiptId: 'r2' }).status, 'CANONICAL_RECEIPT_HOLD');
  assert.equal(h.simulatedGetEntry({ receiptId: 'r2' }).status, 'NOT_FOUND');
  assert.equal(h.simulatedReadLedgerRevision().ledgerRevision, before);
  // Differing amount/digest under the same canonical key holds too.
  assert.equal(h.simulatedClaim({ ...base, receiptId: 'r3', amount: 501 }).status, 'CANONICAL_RECEIPT_HOLD');
  assert.equal(h.simulatedClaim({ ...base, receiptId: 'r3', payloadDigest: DIGEST_B }).status, 'CANONICAL_RECEIPT_HOLD');
  // A distinct rewardKind in the same encounter is a distinct reward;
  // the same kind for a different account is that account's reward.
  assert.equal(h.simulatedClaim({ ...base, receiptId: 'r4', rewardKind: 'bonus' }).status, 'CLAIMED_UNPAID');
  assert.equal(h.simulatedClaim({ ...base, receiptId: 'r5', accountId: 'acct-2' }).status, 'CLAIMED_UNPAID');
  // But the bonus kind is canonical too once claimed.
  assert.equal(h.simulatedClaim({ ...base, receiptId: 'r6', rewardKind: 'bonus' }).status, 'ALREADY_CLAIMED_UNPAID');
});

check('925b/c: stash return x3 needs a fresh bound proof each time; history and consumed receipts are permanent', () => {
  const h = createSimulatedHostLedgerCas();
  h.simulatedRegisterItemUid({
    itemUid: 'uid-x', itemId: 'scroll-fire', accountId: 'acct-1', characterId: 'char-1', quantity: 3,
  });
  // Unrelated unpaid boss receipts A/B authorize nothing.
  for (const rid of ['bossA', 'bossB']) {
    h.simulatedClaim({
      receiptId: rid, payloadDigest: DIGEST_A, accountId: 'acct-1',
      encounterId: 'enc-' + rid, amount: 1,
    });
  }
  let rev = 1;
  const proofs = [];
  for (let cycle = 0; cycle < 3; cycle += 1) {
    h.simulatedStashItemUid({
      itemUid: 'uid-x', itemId: 'scroll-fire', accountId: 'acct-1',
      characterId: 'char-1', expectedItemRevision: rev,
    });
    rev += 1;
    const bossAttempt = h.simulatedReturnItemUidFromStash({
      itemUid: 'uid-x', itemId: 'scroll-fire', accountId: 'acct-1', characterId: 'char-1',
      quantity: 3, receiptId: cycle % 2 ? 'bossB' : 'bossA',
      payloadDigest: DIGEST_A, expectedItemRevision: rev,
    });
    assert.equal(bossAttempt.ok, false, 'boss receipt must not return the item');
    assert.equal(h.simulatedGetItemUid({ itemUid: 'uid-x' }).item.status, 'STASHED');
    // Proof issuance binds owner/character/item/quantity/revision.
    assert.equal(h.simulatedIssueTransitionProof({
      op: 'RETURN_FROM_STASH', itemUid: 'uid-x', itemId: 'scroll-fire',
      accountId: 'acct-1', characterId: 'char-2', quantity: 3, expectedItemRevision: rev,
    }).status, 'MISMATCH_HOLD');
    const issued = h.simulatedIssueTransitionProof({
      op: 'RETURN_FROM_STASH', itemUid: 'uid-x', itemId: 'scroll-fire',
      accountId: 'acct-1', characterId: 'char-1', quantity: 3, expectedItemRevision: rev,
    });
    assert.equal(issued.status, 'TRANSITION_PROOF_ISSUED');
    // Only one unconsumed proof per item.
    assert.equal(h.simulatedIssueTransitionProof({
      op: 'RETURN_FROM_STASH', itemUid: 'uid-x', itemId: 'scroll-fire',
      accountId: 'acct-1', characterId: 'char-1', quantity: 3, expectedItemRevision: rev,
    }).status, 'PROOF_ALREADY_ISSUED_HOLD');
    // A previous cycle's consumed proof stays consumed forever.
    if (proofs.length) {
      assert.equal(h.simulatedReturnItemUidFromStash({
        itemUid: 'uid-x', itemId: 'scroll-fire', accountId: 'acct-1', characterId: 'char-1',
        quantity: 3, proofId: proofs[0].proof.proofId,
        transitionProof: proofs[0].transitionProof, expectedItemRevision: rev,
      }).status, 'RECEIPT_CONSUMED_HOLD');
    }
    const returned = h.simulatedReturnItemUidFromStash({
      itemUid: 'uid-x', itemId: 'scroll-fire', accountId: 'acct-1', characterId: 'char-1',
      quantity: 3, proofId: issued.proof.proofId,
      transitionProof: issued.transitionProof, expectedItemRevision: rev,
    });
    assert.equal(returned.status, 'RETURNED_FROM_STASH');
    rev += 1;
    proofs.push(issued);
    // History grows append-only; earlier receipts are never overwritten.
    assert.equal(returned.item.returnHistory.length, cycle + 1);
    assert.equal(returned.item.returnHistory[0], proofs[0].proof.proofId);
  }
  const consumed = h.simulatedListConsumedReturnReceipts();
  assert.equal(consumed.consumedReturnReceipts.length, 3);
  assert.deepEqual(
    consumed.consumedReturnReceipts.map((p) => p.proofId),
    proofs.map((p) => p.proof.proofId),
  );
  for (const p of consumed.consumedReturnReceipts) {
    assert.equal(p.op, 'RETURN_FROM_STASH');
    assert.equal(p.itemId, 'scroll-fire');
    assert.equal(p.characterId, 'char-1');
    assert.equal(p.quantity, 3);
    assert.equal(p.consumed, true);
  }
  // A proof token is not a claim token and vice versa.
  const claim = h.simulatedClaim({
    receiptId: 'rcpt-after', payloadDigest: DIGEST_B, accountId: 'acct-1',
    encounterId: 'enc-after', amount: 10,
  });
  assert.equal(claim.status, 'CLAIMED_UNPAID');
  assert.equal(h.simulatedPayCas({
    receiptId: 'rcpt-after', payloadDigest: DIGEST_B, accountId: 'acct-1',
    encounterId: 'enc-after', amount: 10,
    claimToken: proofs[2].transitionProof, expectedEntryRevision: 1,
  }).status, 'TOKEN_REUSED_HOLD');
});

check('925d: fresh restore without authority expectation is only an unverified candidate', () => {
  // Self-consistent forged PAID snapshot (flags/revision/digest shaped).
  const forged = {
    kind: 'host-ledger-cas-sim-snapshot', version: 2, simulated: true,
    verified: false, applied: false, ledgerRevision: 3, nextTokenSeq: 2,
    entries: [{
      receiptId: 'forged-1', payloadDigest: DIGEST_A, accountId: 'acct-1',
      encounterId: 'enc-1', rewardKind: 'default', amount: 500, status: 'PAID',
      entryRevision: 2, tokenIssued: true, tokenConsumed: true,
      tokenDigest: '0123456789abcdef',
    }],
    items: [], transitionProofs: [],
  };
  const candidate = restoreSimulatedHostLedgerCas(forged);
  assert.equal(candidate.ok, false);
  assert.equal(candidate.status, 'RESTORE_UNVERIFIED_CANDIDATE');
  assert.equal(candidate.ledger, undefined);
  assert.equal(candidate.verified, false);
  assert.equal(candidate.applied, false);
  // Empty records with an inflated revision do not even parse.
  const empty = { ...forged, ledgerRevision: 999999, nextTokenSeq: 1, entries: [] };
  assert.equal(restoreSimulatedHostLedgerCas(empty).status, 'HOLD');
  assert.equal(restoreSimulatedHostLedgerCas(empty, authorityExpectation(empty)).status, 'HOLD');
  // A legit snapshot also needs the expectation; a wrong one holds.
  const snap = host.simulatedSerialize().snapshot;
  const snapJson = JSON.parse(JSON.stringify(snap));
  assert.equal(restoreSimulatedHostLedgerCas(snapJson).status, 'RESTORE_UNVERIFIED_CANDIDATE');
  const wrong = authorityExpectation(snapJson);
  wrong.expectedLedgerRevision += 1;
  assert.equal(restoreSimulatedHostLedgerCas(snapJson, wrong).status, 'RESTORE_AUTHORITY_MISMATCH_HOLD');
  const tampered = JSON.parse(JSON.stringify(snapJson));
  tampered.entries[0].amount += 1; // self-consistent, but not the authority record
  assert.equal(
    restoreSimulatedHostLedgerCas(tampered, authorityExpectation(snapJson)).status,
    'RESTORE_AUTHORITY_MISMATCH_HOLD',
  );
  const incomplete = authorityExpectation(snapJson);
  delete incomplete.expectedEntries;
  assert.equal(restoreSimulatedHostLedgerCas(snapJson, incomplete).status, 'HOLD');
  // Hostile getter in the expectation fails closed, never throws.
  const evil = authorityExpectation(snapJson);
  Object.defineProperty(evil, 'expectedSnapshotDigest', {
    enumerable: true, get() { throw new Error('boom'); },
  });
  assert.equal(restoreSimulatedHostLedgerCas(snapJson, evil).status, 'HOLD');
  // Matching authority expectation restores, still simulated/unverified.
  const restored = restoreSimulatedHostLedgerCas(snapJson, authorityExpectation(snapJson));
  assert.equal(restored.status, 'RESTORED');
  assert.equal(restored.verified, false);
  assert.equal(restored.applied, false);
});

check('925d sibling: snapshot with two receiptIds for one canonical key HOLDs', () => {
  const entry = (receiptId) => ({
    receiptId, payloadDigest: DIGEST_A, accountId: 'acct-1', encounterId: 'enc-1',
    rewardKind: 'default', amount: 500, status: 'CLAIMED_UNPAID', entryRevision: 1,
    tokenIssued: false, tokenConsumed: false, tokenDigest: null,
  });
  const snap = {
    kind: 'host-ledger-cas-sim-snapshot', version: 2, simulated: true,
    verified: false, applied: false, ledgerRevision: 2, nextTokenSeq: 1,
    entries: [entry('r1'), entry('r2')], items: [], transitionProofs: [],
  };
  assert.equal(restoreSimulatedHostLedgerCas(snap).status, 'HOLD');
  assert.equal(simulatedSnapshotDigest(snap), null);
});

check('925 sibling: pending proof survives authority-checked restore exactly once; erased history HOLDs', () => {
  const h = createSimulatedHostLedgerCas();
  h.simulatedRegisterItemUid({ itemUid: 'u1', itemId: 'sword', accountId: 'a1', characterId: 'c1', quantity: 1 });
  h.simulatedStashItemUid({ itemUid: 'u1', itemId: 'sword', accountId: 'a1', characterId: 'c1', expectedItemRevision: 1 });
  const issued = h.simulatedIssueTransitionProof({
    op: 'RETURN_FROM_STASH', itemUid: 'u1', itemId: 'sword',
    accountId: 'a1', characterId: 'c1', quantity: 1, expectedItemRevision: 2,
  });
  const snap = JSON.parse(JSON.stringify(h.simulatedSerialize().snapshot));
  const restored = restoreSimulatedHostLedgerCas(snap, authorityExpectation(snap));
  assert.equal(restored.status, 'RESTORED');
  const ret = restored.ledger.simulatedReturnItemUidFromStash({
    itemUid: 'u1', itemId: 'sword', accountId: 'a1', characterId: 'c1', quantity: 1,
    proofId: issued.proof.proofId, transitionProof: issued.transitionProof,
    expectedItemRevision: 2,
  });
  assert.equal(ret.status, 'RETURNED_FROM_STASH');
  // Erasing the consumed receipt from history breaks the snapshot.
  const erased = JSON.parse(JSON.stringify(restored.ledger.simulatedSerialize().snapshot));
  erased.items[0].returnHistory = [];
  erased.items[0].returnReceiptId = null;
  assert.equal(restoreSimulatedHostLedgerCas(erased, authorityExpectation(erased)).status, 'HOLD');
});

console.log('\nPASS ' + passed + '/' + passed + ' host_ledger_cas_sim_v1 (simulated, verified=false, applied=false)');
