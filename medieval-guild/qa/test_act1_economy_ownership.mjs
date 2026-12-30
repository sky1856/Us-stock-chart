import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createAct1EconomyStorage as open, ECONOMY_KEYS, ECONOMY_JOURNAL_KEY as marker,
} from '../src/act1/act1_economy_storage.js';
// An independent module has its own synchronous guard. This forces the
// journal protocol to work even when the two adapters share no JS state.
import { createAct1EconomyStorage as independent } from '../src/act1/act1_economy_storage.js?peer';

const keys = Object.values(ECONOMY_KEYS);
const entries = keys.map((key, i) => ({ key, before: 'old-' + i, after: 'new-' + i }));
const snapshot = side => new Map(entries.map(e => [e.key, e[side]]));
const legacy = JSON.stringify({ version: 1, entries });

function fixture() {
  const data = snapshot('before');
  const raw = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  };
  return { data, raw };
}
function trade(store) {
  return store.transact(keys, () => {
    for (const { key, after } of entries) store.setItem(key, after);
    return { ok: true };
  });
}

// Return the value already read, even if recovery changed storage in the
// meantime. Previously, a takeover here left 1 old + 4 new with no marker.
for (const [index, target] of entries.entries()) {
  for (const peer of [open, independent]) {
    const same = peer === open;
    test('participant ' + (index + 1) + (same ? ' blocks reentry' : ' stops after takeover'), () => {
      for (let run = 0; run < 100; run++) {
        const { raw, data } = fixture();
        let recovered;
        const wrapped = { ...raw, getItem(key) {
          const value = raw.getItem(key);
          if (recovered === undefined && key === target.key && value === target.after && data.has(marker)) {
            recovered = peer(() => raw).recover();
          }
          return value;
        } };
        const writer = open(() => wrapped);
        const result = trade(writer);
        assert.equal(recovered, !same);
        assert.equal(result.ok, same);
        if (!same) {
          assert.equal(result.reason, 'recovery_required');
          assert.throws(() => writer.removeItem(target.key), /reload required/);
        }
        assert.equal(open(() => raw).recover(), true);
        assert.deepEqual(data, snapshot(same ? 'after' : 'before'));
      }
    });
  }
}

test('a replacement with identical data has a distinct owner and survives stale rollback', () => {
  const { raw, data } = fixture();
  let original, replacement;
  const wrapped = { ...raw, getItem(key) {
    const value = raw.getItem(key);
    if (!original && value === entries[0].after) {
      original = data.get(marker);
      replacement = JSON.stringify({ ...JSON.parse(original), attempt: 'other' });
      data.set(marker, replacement);
    }
    return value;
  } };
  const writer = open(() => wrapped);
  assert.equal(trade(writer).reason, 'recovery_required');
  assert.ok(JSON.parse(original).attempt);
  assert.equal(data.get(marker), replacement);
  assert.equal(data.get(keys[1]), entries[1].before);
  assert.equal(writer.recover(), false);
  assert.equal(open(() => raw).recover(), true);
  assert.deepEqual(data, snapshot('before'));
});

test('same payload retry uses a fresh fixed-size owner id', () => {
  const { raw, data } = fixture();
  const attempts = [];
  const wrapped = { ...raw, setItem(key, value) {
    if (key === marker) attempts.push(JSON.parse(value).attempt);
    if (key === keys[1]) throw Error('retry');
    raw.setItem(key, value);
  } };
  const store = open(() => wrapped);
  for (let i = 0; i < 2; i++) assert.equal(trade(store).reason, 'write_failed');
  assert.equal(attempts.length, 2);
  assert.notEqual(attempts[0], attempts[1]);
  assert.equal(attempts[0].length, attempts[1].length);
  assert.deepEqual(data, snapshot('before'));
});

for (const side of ['before', 'after']) {
  test('missing marker alone cannot confirm ' + side + ' snapshot', () => {
    const { raw, data } = fixture();
    if (side === 'before') {
      for (const entry of entries) data.set(entry.key, entry.after);
      data.set(marker, legacy);
    }
    let cleared = false;
    const wrapped = { ...raw,
      removeItem(key) {
        raw.removeItem(key);
        if (key === marker) cleared = true;
      },
      getItem(key) {
        if (cleared && key === keys.at(-1)) throw Error('unavailable after marker removal');
        return raw.getItem(key);
      },
    };
    const store = open(() => wrapped);
    if (side === 'before') assert.equal(store.recover(), false);
    else assert.equal(trade(store).reason, 'recovery_required');
    assert.ok(cleared);
    assert.equal(store.recover(), false);
    assert.throws(() => store.setItem(keys[0], 'stale'), /reload required/);
    assert.equal(open(() => raw).recover(), true);
    assert.deepEqual(data, snapshot(side));
  });
}

test('recovery that loses ownership cannot clear a replacement journal', () => {
  const { raw, data } = fixture();
  for (const e of entries) data.set(e.key, e.after);
  data.set(marker, legacy);
  let claim;
  const wrapped = { ...raw, setItem(key, value) {
    raw.setItem(key, value);
    if (key === keys[0]) {
      claim = data.get(marker);
      data.set(marker, legacy);
    }
  } };
  const store = open(() => wrapped);
  assert.equal(store.recover(), false);
  assert.ok(JSON.parse(claim).attempt);
  assert.equal(data.get(marker), legacy);
  assert.equal(data.get(keys[1]), entries[1].after);
  assert.equal(store.recover(), false);
  assert.equal(open(() => raw).recover(), true);
  assert.deepEqual(data, snapshot('before'));
});

test('ordinary writes cannot remove or forge a marker during a live transaction', () => {
  const { raw, data } = fixture();
  const peer = open(() => raw);
  let result, errors;
  const wrapped = { ...raw, setItem(key, value) {
    raw.setItem(key, value);
    if (key === marker) {
      result = trade(peer);
      errors = [
        () => peer.setItem(keys[1], 'stale'),
        () => peer.removeItem(marker),
        () => peer.setItem(marker, legacy),
      ].map(call => {
        try { call(); return null; } catch (e) { return e.message; }
      });
    }
  } };
  assert.equal(trade(open(() => wrapped)).ok, true);
  assert.equal(result.reason, 'recovery_required');
  assert.match(errors[0], /busy/);
  assert.match(errors[1], /reserved/);
  assert.match(errors[2], /reserved/);
  assert.deepEqual(data, snapshot('after'));
});
