'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../modules/lord_estate_growth_v1.js');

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

commonTests({ kind: 'collect_tax', receiptId: 'r-preview', throughDay: 10 }, { gold: 80, essence: 0, reputation: 0 });

test('estate flow: build market, tax exact numbers, no double collect', () => {
  let s = fresh();
  let r = M.apply(s, { kind: 'build', receiptId: 'e1', buildingId: 'market' });
  assert.equal(r.ok, true); s = r.state;
  let sum = M.getSummary(s);
  assert.equal(sum.treasuryGold, 20); assert.equal(sum.population, 30);
  assert.equal(sum.dailyTax, 14); assert.equal(sum.xp, 20);
  r = M.apply(s, { kind: 'collect_tax', receiptId: 'e2', throughDay: 10 });
  assert.deepEqual(r.payout, { gold: 140, essence: 0, reputation: 0 });
  s = r.state;
  assert.equal(M.getSummary(s).treasuryGold, 160);
  const again = M.apply(s, { kind: 'collect_tax', receiptId: 'e3', throughDay: 10 });
  assert.equal(again.ok, false); assert.equal(again.reason, 'already-collected');
  const span = M.apply(s, { kind: 'collect_tax', receiptId: 'e4', throughDay: 41 });
  assert.equal(span.reason, 'span-too-large');
  const dup = M.apply(s, { kind: 'build', receiptId: 'e5', buildingId: 'market' });
  assert.equal(dup.ok, true); assert.equal(dup.changed, false);
});
test('invest levels up deterministically; gates and funds enforced', () => {
  let s = fresh();
  assert.equal(M.apply(s, { kind: 'build', receiptId: 'g1', buildingId: 'smithy' }).reason, 'level-required');
  assert.equal(M.apply(s, { kind: 'invest', receiptId: 'g2', gold: 1000 }).reason, 'insufficient-gold');
  s = M.apply(s, { kind: 'collect_tax', receiptId: 'g3', throughDay: 30 }).state; // +240
  const r = M.apply(s, { kind: 'invest', receiptId: 'g4', gold: 1000 });
  assert.equal(r.ok, false); // treasury 340
  const r2 = M.apply(s, { kind: 'invest', receiptId: 'g5', gold: 340 });
  assert.equal(r2.info.xpGain, 34);
  s = r2.state;
  // earn more and invest past 100xp threshold
  s = M.apply(s, { kind: 'collect_tax', receiptId: 'g6', throughDay: 60 }).state;
  s = M.apply(s, { kind: 'invest', receiptId: 'g7', gold: 240 }).state;
  s = M.apply(s, { kind: 'collect_tax', receiptId: 'g8', throughDay: 90 }).state;
  s = M.apply(s, { kind: 'invest', receiptId: 'g9', gold: 240 }).state; // xp 82
  assert.equal(M.getSummary(s).level, 1);
  s = M.apply(s, { kind: 'collect_tax', receiptId: 'g10', throughDay: 120 }).state;
  const up = M.apply(s, { kind: 'invest', receiptId: 'g11', gold: 240 }); // xp 106
  assert.equal(M.getSummary(up.state).level, 2);
});
test('settle respects capacity', () => {
  let s = fresh(); // pop20 cap50
  const r = M.apply(s, { kind: 'settle', receiptId: 'p1', households: 50 });
  assert.equal(r.info.added, 30);
  s = r.state;
  assert.equal(M.getSummary(s).population, 50);
  assert.equal(M.apply(s, { kind: 'settle', receiptId: 'p2', households: 1 }).reason, 'population-capacity');
  const sparse = JSON.parse(JSON.stringify(s));
  sparse.buildings = []; sparse.buildings.length = 2;
  assert.equal(M.validateState(sparse), false);
});

