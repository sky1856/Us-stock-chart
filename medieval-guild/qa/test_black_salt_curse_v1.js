'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../modules/black_salt_curse_v1.js');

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

commonTests({ kind: 'seal', receiptId: 'r-preview' }, { gold: 0, essence: 0, reputation: 1 });

test('curse flow: inflict/purify exact numbers and stages', () => {
  let s = fresh();
  let r = M.apply(s, { kind: 'inflict', receiptId: 'c1', amount: 40, sourceId: 'demon_breath' });
  assert.equal(r.ok, true); s = r.state;
  assert.equal(M.getSummary(s).curse, 40);
  assert.equal(M.getSummary(s).stage, 'stain');
  r = M.apply(s, { kind: 'purify', receiptId: 'c2', amount: 10, methodId: 'holy_salt' });
  assert.equal(r.info.reduction, 20);
  assert.deepEqual(r.payout, { gold: 0, essence: 4, reputation: 0 });
  s = r.state;
  assert.equal(M.getSummary(s).curse, 20);
  assert.equal(M.getSummary(s).stage, 'whisper');
  assert.equal(M.getSummary(s).essenceTotal, 4);
});
test('sealed blocks inflict, unseal reopens, cap at 100', () => {
  let s = M.apply(fresh(), { kind: 'seal', receiptId: 's1' }).state;
  const blocked = M.apply(s, { kind: 'inflict', receiptId: 's2', amount: 10, sourceId: 'abyss_well' });
  assert.equal(blocked.ok, false); assert.equal(blocked.reason, 'curse-sealed');
  assert.equal(M.apply(s, { kind: 'seal', receiptId: 's3' }).changed, false);
  s = M.apply(s, { kind: 'unseal', receiptId: 's4' }).state;
  assert.equal(M.apply(s, { kind: 'unseal', receiptId: 's5' }).reason, 'not-sealed');
  s = M.apply(s, { kind: 'inflict', receiptId: 's6', amount: 50, sourceId: 'cursed_relic' }).state;
  s = M.apply(s, { kind: 'inflict', receiptId: 's7', amount: 50, sourceId: 'cursed_relic' }).state;
  const over = M.apply(s, { kind: 'inflict', receiptId: 's8', amount: 50, sourceId: 'cursed_relic' });
  assert.equal(M.getSummary(over.state).curse, 100);
  assert.equal(M.getSummary(over.state).consumed, true);
  assert.equal(over.changed, false);
});
test('invalid amounts/sources/methods rejected, purify at 0 is noop', () => {
  const s = fresh();
  for (const op of [
    { kind: 'inflict', receiptId: 'i1', amount: 0, sourceId: 'demon_breath' },
    { kind: 'inflict', receiptId: 'i2', amount: 51, sourceId: 'demon_breath' },
    { kind: 'inflict', receiptId: 'i3', amount: 1.5, sourceId: 'demon_breath' },
    { kind: 'inflict', receiptId: 'i4', amount: 10, sourceId: 'nope' },
    { kind: 'purify', receiptId: 'i5', amount: 10, methodId: 'nope' },
  ]) assert.equal(M.apply(s, op).ok, false, op.receiptId);
  const noop = M.apply(s, { kind: 'purify', receiptId: 'i6', amount: 10, methodId: 'lantern_light' });
  assert.equal(noop.ok, true); assert.equal(noop.changed, false);
  assert.deepEqual(noop.payout, ZERO);
});

