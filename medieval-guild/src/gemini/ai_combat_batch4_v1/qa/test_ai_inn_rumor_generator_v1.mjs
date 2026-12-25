import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION,
  generateInnMorningBrief,
} from '../modules/ai_inn_rumor_generator_v1.js';

const validReceipt = { receiptId: 'rest-2026-0001', day: 4, innId: 'inn_ashboar' };

test('morning:true alone is preview only, never a rest settlement', () => {
  const a = generateInnMorningBrief({ morning: true, act: 3, day: 4, seed: 6201 });
  const b = generateInnMorningBrief({ morning: true, act: 3, day: 4, seed: 6201 });
  assert.equal(VERSION, '1.1.0');
  assert.equal(a.version, '1.1.0');
  assert.equal(a.ok, true);
  assert.equal(a.rumor.id, b.rumor.id);
  assert.equal(a.innId, 'inn_ashboar');
  assert.ok(a.rumor.act <= 3);
  assert.ok(a.wanderingMerchant.labelKo.length > 0);
  // Arbitrary morning call: rumor preview, but no settlement recognition.
  assert.equal(a.previewOnly, true);
  assert.equal(a.settlementEligible, false);
  assert.equal(a.receiptStructureValid, false);
  assert.equal(a.verified, false);
  assert.equal(a.applied, false);
  assert.equal(a.hostLedgerRequired, true);
  assert.equal(a.verificationStatus, 'UNVERIFIED_PREVIEW');
  assert.equal(a.restReceipt, null);
  assert.equal(a.settlement.status, 'PREVIEW_ONLY');
  assert.equal(a.settlement.eligible, false);
  assert.equal(a.settlement.receiptId, null);

  for (const restReceipt of [undefined, null]) {
    const preview = generateInnMorningBrief({ morning: true, act: 3, day: 4, restReceipt });
    assert.equal(preview.ok, true);
    assert.equal(preview.previewOnly, true);
    assert.equal(preview.settlementEligible, false);
    assert.equal(preview.verified, false);
    assert.equal(preview.applied, false);
  }
});

test('matching restReceipt is structurally eligible but not verified/applied', () => {
  const receipt = { ...validReceipt };
  const a = generateInnMorningBrief({
    morning: true, act: 3, day: 4, seed: 6201, restReceipt: receipt,
  });
  assert.equal(a.ok, true);
  assert.equal(a.previewOnly, false);
  assert.equal(a.settlementEligible, true);
  assert.equal(a.receiptStructureValid, true);
  // Structure only: host ledger must still verify existence/single-use.
  assert.equal(a.verified, false);
  assert.equal(a.applied, false);
  assert.equal(a.hostLedgerRequired, true);
  assert.equal(a.verificationStatus, 'PENDING_HOST_LEDGER');
  assert.equal(a.settlement.status, 'PENDING_HOST_LEDGER');
  assert.equal(a.settlement.eligible, true);
  assert.equal(a.settlement.verified, false);
  assert.equal(a.settlement.applied, false);
  assert.equal(a.settlement.receiptId, 'rest-2026-0001');
  assert.deepEqual(a.restReceipt, validReceipt);
  assert.ok(Object.isFrozen(a.restReceipt));
  // Snapshot copy: mutating the caller's receipt afterwards changes nothing.
  receipt.day = 99;
  receipt.receiptId = 'forged-after-the-fact';
  assert.equal(a.restReceipt.day, 4);
  assert.equal(a.restReceipt.receiptId, 'rest-2026-0001');
});

test('receipt must match the requested day and innId', () => {
  const base = { morning: true, act: 3, day: 4, seed: 6201 };
  const cases = [
    { ...validReceipt, day: 3 },
    { ...validReceipt, day: 5 },
    { ...validReceipt, innId: 'inn_other' },
  ];
  for (const restReceipt of cases) {
    const a = generateInnMorningBrief({ ...base, restReceipt });
    assert.equal(a.ok, false);
    assert.equal(a.reason, 'REST_RECEIPT_MISMATCH');
    assert.equal(a.previewOnly, true);
    assert.equal(a.settlementEligible, false);
    assert.equal(a.verified, false);
    assert.equal(a.applied, false);
  }
  // A non-default inn is fine when input and receipt agree on it.
  const custom = generateInnMorningBrief({
    ...base,
    innId: 'inn_riverside',
    restReceipt: { receiptId: 'rest-9', day: 4, innId: 'inn_riverside' },
  });
  assert.equal(custom.ok, true);
  assert.equal(custom.innId, 'inn_riverside');
  assert.equal(custom.settlementEligible, true);
  const customMismatch = generateInnMorningBrief({
    ...base, innId: 'inn_riverside', restReceipt: { ...validReceipt },
  });
  assert.equal(customMismatch.ok, false);
  assert.equal(customMismatch.reason, 'REST_RECEIPT_MISMATCH');
});

test('malformed receipts fail closed instead of settling', () => {
  const base = { morning: true, act: 3, day: 4, seed: 6201 };
  const badReceipts = [
    'rest-2026-0001',
    42,
    [],
    {},
    { day: 4, innId: 'inn_ashboar' },
    { receiptId: '', day: 4, innId: 'inn_ashboar' },
    { receiptId: 'has space', day: 4, innId: 'inn_ashboar' },
    { receiptId: 'x'.repeat(129), day: 4, innId: 'inn_ashboar' },
    { receiptId: 123, day: 4, innId: 'inn_ashboar' },
    { receiptId: 'rest-1', innId: 'inn_ashboar' },
    { receiptId: 'rest-1', day: '4', innId: 'inn_ashboar' },
    { receiptId: 'rest-1', day: 4.5, innId: 'inn_ashboar' },
    { receiptId: 'rest-1', day: 4 },
    { receiptId: 'rest-1', day: 4, innId: '' },
  ];
  for (const restReceipt of badReceipts) {
    const a = generateInnMorningBrief({ ...base, restReceipt });
    assert.equal(a.ok, false, JSON.stringify(restReceipt));
    assert.equal(a.settlementEligible, false);
    assert.equal(a.verified, false);
    assert.equal(a.applied, false);
  }
});

test('Rejects non-morning rest and invalid act/day/innId', () => {
  const notMorning = generateInnMorningBrief({
    morning: false, act: 1, day: 1, restReceipt: { receiptId: 'r1', day: 1, innId: 'inn_ashboar' },
  });
  assert.equal(notMorning.reason, 'NOT_MORNING_REST');
  assert.equal(notMorning.settlementEligible, false);
  assert.equal(generateInnMorningBrief({ morning: true, act: 9, day: 1 }).ok, false);
  assert.equal(generateInnMorningBrief({ morning: true, act: 1, day: 0 }).ok, false);
  assert.equal(generateInnMorningBrief({ morning: true, act: 1, day: 1, innId: 'bad inn' }).ok, false);
  assert.equal(generateInnMorningBrief(null).ok, false);
});

test('Fails closed on getter and throwing Proxy inputs and receipts', () => {
  const bad = {};
  Object.defineProperty(bad, 'morning', { get() { throw new Error('boom'); } });
  assert.equal(generateInnMorningBrief(bad).ok, false);

  const getterReceiptField = { day: 4, innId: 'inn_ashboar' };
  Object.defineProperty(getterReceiptField, 'receiptId', {
    enumerable: true,
    get() { return 'rest-2026-0001'; },
  });
  const a = generateInnMorningBrief({ morning: true, act: 3, day: 4, restReceipt: getterReceiptField });
  assert.equal(a.ok, false);
  assert.equal(a.settlementEligible, false);

  const getterReceipt = { morning: true, act: 3, day: 4 };
  Object.defineProperty(getterReceipt, 'restReceipt', {
    enumerable: true,
    get() { return { ...validReceipt }; },
  });
  assert.equal(generateInnMorningBrief(getterReceipt).ok, false);

  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(generateInnMorningBrief(proxy).ok, false);
  const proxyReceipt = generateInnMorningBrief({
    morning: true, act: 3, day: 4, restReceipt: proxy,
  });
  assert.equal(proxyReceipt.ok, false);
  assert.equal(proxyReceipt.settlementEligible, false);
  assert.equal(proxyReceipt.applied, false);
});
