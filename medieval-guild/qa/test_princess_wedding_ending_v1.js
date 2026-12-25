'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../modules/princess_wedding_ending_v1.js');

const ZERO = { gold: 0, essence: 0, reputation: 0 };
function fresh() { const r = M.createState({}); assert.equal(r.ok, true); return r.state; }
function hostileState(state) {
  let calls = 0;
  const withGetter = JSON.parse(JSON.stringify(state));
  Object.defineProperty(withGetter, 'receipts', {
    enumerable: true, get() { calls += 1; return []; },
  });
  return { withGetter, calls: () => calls };
}
function commonTests(previewOp, previewProjected) {
  test('createState: frozen, exact schema, bad input fail-closed', () => {
    const s = fresh();
    assert.equal(s.schema, M.MODULE_ID);
    assert.equal(Object.isFrozen(s), true);
    assert.equal(Object.isFrozen(s.receipts), true);
    assert.equal(M.validateState(s), true);
    assert.equal(M.createState({ extra: 1 }).ok, false);
    assert.equal(M.createState(null).ok, false);
    assert.equal(M.createState([]).ok, false);
    assert.equal(M.getSummary(s).ok, true);
    assert.equal(M.getSummary({}).ok, false);
  });
  test('purity: no DOM/random/clock/io tokens in module source', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'modules', M.MODULE_ID + '.js'), 'utf8');
    for (const bad of [/Math\.random/, /\bDate\b/, /\bdocument\b/, /\bwindow\b/,
      /\bfetch\s*\(/, /localStorage/, /setTimeout/, /\beval\s*\(/, /\brequire\s*\(/,
      /\bprocess\b/, /^\s*import\s/m]) {
      assert.equal(bad.test(src), false, String(bad));
    }
  });
  test('getter input rejected without invoking getter', () => {
    const s = fresh();
    const h = hostileState(s);
    assert.equal(M.validateState(h.withGetter), false);
    const r = M.apply(h.withGetter, previewOp);
    assert.equal(r.ok, false); assert.equal(r.reason, 'invalid-state'); assert.equal(r.state, null);
    assert.equal(h.calls(), 0);
    let opCalls = 0;
    const op = { kind: previewOp.kind };
    Object.defineProperty(op, 'receiptId', { enumerable: true, get() { opCalls += 1; return 'x'; } });
    assert.equal(M.apply(s, op).ok, false);
    assert.equal(opCalls, 0);
  });
  test('inconsistent/throwing proxy and sparse array fail closed', () => {
    const s = fresh();
    let flip = false;
    const lying = new Proxy(JSON.parse(JSON.stringify(s)), {
      getOwnPropertyDescriptor(t, k) {
        const d = Object.getOwnPropertyDescriptor(t, k);
        if (k === 'version' && d) { flip = !flip; return { ...d, value: flip ? '9.9.9' : d.value }; }
        return d;
      },
    });
    assert.equal(M.validateState(lying), false);
    const throwing = new Proxy({}, { ownKeys() { throw new Error('trap'); } });
    assert.equal(M.validateState(throwing), false);
    assert.equal(M.apply(throwing, previewOp).ok, false);
    const sparse = JSON.parse(JSON.stringify(s));
    sparse.receipts = []; sparse.receipts.length = 1; // hole
    assert.equal(M.validateState(sparse), false);
    const sym = JSON.parse(JSON.stringify(s)); sym[Symbol('x')] = 1;
    assert.equal(M.validateState(sym), false);
    const extra = JSON.parse(JSON.stringify(s)); extra.hack = 1;
    assert.equal(M.validateState(extra), false);
  });
  test('preview pays 0, does not consume receipt, then apply pays projected', () => {
    const s = fresh();
    const before = JSON.stringify(s);
    const p = M.preview(s, previewOp);
    assert.equal(p.ok, true); assert.equal(p.preview, true);
    assert.deepEqual(p.payout, ZERO);
    assert.deepEqual(p.projectedPayout, previewProjected);
    assert.equal(JSON.stringify(p.state), before);
    const a = M.apply(s, previewOp); // same receipt still usable
    assert.equal(a.ok, true);
    assert.deepEqual(a.payout, previewProjected);
    assert.equal(JSON.stringify(s), before); // input unmutated
  });
  test('receipt replay idempotent (no double pay), conflict rejected', () => {
    const s = fresh();
    const a = M.apply(s, previewOp);
    assert.equal(a.ok, true);
    const replay = M.apply(a.state, previewOp);
    assert.equal(replay.ok, true); assert.equal(replay.idempotent, true);
    assert.equal(replay.changed, false); assert.deepEqual(replay.payout, ZERO);
    assert.equal(JSON.stringify(replay.state), JSON.stringify(a.state));
    const conflict = M.apply(a.state, { ...previewOp, kind: 'no_such_kind' });
    assert.equal(conflict.ok, false); assert.equal(conflict.reason, 'receipt-conflict');
    assert.deepEqual(conflict.payout, ZERO);
  });
  test('snapshot/restore roundtrip, tamper rejected, unknown op rejected', () => {
    const a = M.apply(fresh(), previewOp);
    const snap = M.snapshotState(a.state);
    assert.equal(snap.ok, true);
    const restored = M.restoreState(snap.snapshot);
    assert.equal(restored.ok, true);
    assert.equal(JSON.stringify(restored.state), JSON.stringify(a.state));
    const tampered = JSON.parse(JSON.stringify(snap.snapshot)); tampered.version = '9.9.9';
    assert.equal(M.restoreState(tampered).ok, false);
    const bad = M.apply(a.state, { kind: 'nope', receiptId: 'r-bad' });
    assert.equal(bad.ok, false); assert.deepEqual(bad.payout, ZERO);
    assert.equal(M.apply(a.state, { kind: 'nope' }).ok, false); // missing receipt
  });
}

commonTests({ kind: 'complete_step', receiptId: 'r-preview', stepId: 'royal_consent' }, { gold: 0, essence: 0, reputation: 2 });

function walkToFeast() {
  let s = fresh();
  const ops = [
    { kind: 'complete_step', receiptId: 'a1', stepId: 'royal_consent' },
    { kind: 'complete_step', receiptId: 'a2', stepId: 'ring_forged' },
    { kind: 'complete_step', receiptId: 'a3', stepId: 'chapel_prepared' },
    { kind: 'choose_vow', receiptId: 'a4', vowId: 'lantern_vow' },
    { kind: 'complete_step', receiptId: 'a5', stepId: 'vows_exchanged' },
    { kind: 'complete_step', receiptId: 'a6', stepId: 'feast_held' },
  ];
  for (const op of ops) { const r = M.apply(s, op); assert.equal(r.ok, true, op.receiptId); s = r.state; }
  return s;
}
test('wedding flow: finalize pays dowry once, blessing from vow', () => {
  const s = walkToFeast();
  const p = M.preview(s, { kind: 'finalize_ending', receiptId: 'f1' });
  assert.deepEqual(p.payout, ZERO);
  assert.deepEqual(p.projectedPayout, { gold: 1000, essence: 0, reputation: 20 });
  const r = M.apply(s, { kind: 'finalize_ending', receiptId: 'f1' });
  assert.deepEqual(r.payout, { gold: 1000, essence: 0, reputation: 20 });
  const sum = M.getSummary(r.state);
  assert.equal(sum.married, true); assert.equal(sum.blessing, 30);
  assert.equal(sum.dowryClaimed, true); assert.equal(sum.progressBp, 10000);
  const again = M.apply(r.state, { kind: 'finalize_ending', receiptId: 'f2' });
  assert.equal(again.ok, true); assert.equal(again.changed, false);
  assert.deepEqual(again.payout, ZERO); // dowry never twice
});
test('order, vow requirement and vow lock enforced', () => {
  let s = fresh();
  const skip = M.apply(s, { kind: 'complete_step', receiptId: 'b1', stepId: 'ring_forged' });
  assert.equal(skip.reason, 'out-of-order');
  assert.equal(skip.info.expectedStepId, 'royal_consent');
  assert.equal(M.apply(s, { kind: 'finalize_ending', receiptId: 'b2' }).reason, 'steps-incomplete');
  for (const [id, step] of [['b3', 'royal_consent'], ['b4', 'ring_forged'], ['b5', 'chapel_prepared']]) {
    s = M.apply(s, { kind: 'complete_step', receiptId: id, stepId: step }).state;
  }
  assert.equal(M.apply(s, { kind: 'complete_step', receiptId: 'b6', stepId: 'vows_exchanged' }).reason, 'vow-required');
  s = M.apply(s, { kind: 'choose_vow', receiptId: 'b7', vowId: 'sword_vow' }).state;
  s = M.apply(s, { kind: 'choose_vow', receiptId: 'b8', vowId: 'dawn_vow' }).state; // change before exchange ok
  s = M.apply(s, { kind: 'complete_step', receiptId: 'b9', stepId: 'vows_exchanged' }).state;
  assert.equal(M.apply(s, { kind: 'choose_vow', receiptId: 'b10', vowId: 'sword_vow' }).reason, 'vow-locked');
  const dup = M.apply(s, { kind: 'complete_step', receiptId: 'b11', stepId: 'royal_consent' });
  assert.equal(dup.changed, false); assert.deepEqual(dup.payout, ZERO);
});
test('forged ending states rejected', () => {
  const s = fresh();
  const forged = JSON.parse(JSON.stringify(s));
  forged.endingId = 'arden_wedding'; forged.dowryClaimed = true; forged.blessing = 30;
  assert.equal(M.validateState(forged), false);
  const forged2 = JSON.parse(JSON.stringify(s));
  forged2.completedSteps = ['royal_consent', 'chapel_prepared'];
  assert.equal(M.validateState(forged2), false);
});

