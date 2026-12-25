'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../modules/royal_castle_arden_v1.js');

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

commonTests({ kind: 'grant_funds', receiptId: 'r-preview', gold: 70 }, { gold: 70, essence: 0, reputation: 0 });

test('castle flow: zone chain, restore, audience exact numbers', () => {
  let s = fresh();
  const skip = M.apply(s, { kind: 'unlock_zone', receiptId: 'z1', zoneId: 'great_hall' });
  assert.equal(skip.ok, false); assert.equal(skip.reason, 'zone-locked');
  assert.equal(skip.info.expectedZoneId, 'courtyard');
  s = M.apply(s, { kind: 'unlock_zone', receiptId: 'z2', zoneId: 'courtyard' }).state;
  assert.equal(M.getSummary(s).treasuryGold, 150);
  s = M.apply(s, { kind: 'unlock_zone', receiptId: 'z3', zoneId: 'great_hall' }).state;
  assert.equal(M.getSummary(s).treasuryGold, 30);
  assert.equal(M.apply(s, { kind: 'restore_room', receiptId: 'z4', roomId: 'throne_room' }).reason, 'insufficient-gold');
  assert.equal(M.apply(s, { kind: 'hold_audience', receiptId: 'z5', topicId: 'merchants' }).reason, 'throne-room-required');
  s = M.apply(s, { kind: 'grant_funds', receiptId: 'z6', gold: 500 }).state;
  const rr = M.apply(s, { kind: 'restore_room', receiptId: 'z7', roomId: 'throne_room' });
  assert.deepEqual(rr.payout, { gold: 0, essence: 0, reputation: 10 });
  s = rr.state;
  const aud = M.apply(s, { kind: 'hold_audience', receiptId: 'z8', topicId: 'merchants' });
  assert.deepEqual(aud.payout, { gold: 60, essence: 0, reputation: 1 });
  s = aud.state;
  const aud2 = M.apply(s, { kind: 'hold_audience', receiptId: 'z9', topicId: 'merchants' });
  assert.equal(aud2.payout.gold, 58); // diminishing
  const dup = M.apply(s, { kind: 'restore_room', receiptId: 'z10', roomId: 'throne_room' });
  assert.equal(dup.changed, false); assert.deepEqual(dup.payout, ZERO);
});
test('room in locked zone rejected; forged prefix state rejected', () => {
  const s = fresh();
  assert.equal(M.apply(s, { kind: 'restore_room', receiptId: 'w1', roomId: 'wedding_chapel' }).reason, 'zone-locked');
  const forged = JSON.parse(JSON.stringify(s));
  forged.unlockedZones = ['outer_gate', 'great_hall']; // skipped courtyard
  assert.equal(M.validateState(forged), false);
  const forged2 = JSON.parse(JSON.stringify(s));
  forged2.restoredRooms = ['throne_room']; // zone not unlocked
  assert.equal(M.validateState(forged2), false);
  const again = M.apply(s, { kind: 'unlock_zone', receiptId: 'w2', zoneId: 'outer_gate' });
  assert.equal(again.ok, true); assert.equal(again.changed, false);
});

