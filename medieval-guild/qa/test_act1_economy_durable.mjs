import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createAct1EconomyStorage, createAct1SaveSystem, ECONOMY_KEYS as K,
} from '../src/act1/act1_economy_storage.js';
import { createSaveSystem } from '../src/act1/save_and_respawn.js';

function fixture() {
  const data = new Map();
  const faults = { full: false, unreadable: null };
  const raw = {
    getItem(key) {
      if (key === faults.unreadable) throw Error('read denied');
      return data.get(key) ?? null;
    },
    setItem(key, value) {
      if (faults.full) throw Error('quota exceeded');
      data.set(key, value);
    },
    removeItem(key) { data.delete(key); },
  };
  const open = () => createAct1EconomyStorage(() => raw);
  const seed = createAct1SaveSystem(open());
  assert.ok(seed.save({ v: 1, gold: 75 }).ok);
  assert.ok(seed.save({ v: 1, gold: 123 }).ok);
  return { open, raw, data, faults };
}

test('full storage at boot keeps the current save readable and retries without a reload', () => {
  const { open, faults, data } = fixture();
  const before = new Map(data);
  faults.full = true;
  const save = createAct1SaveSystem(open());
  assert.equal(save.resume().payload.gold, 123);
  const blocked = save.autosave('quest', { v: 1, gold: 0 });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.volatile, false);
  assert.equal(save.autoSaveCount, 0);
  assert.deepEqual(data, before);
  faults.full = false;
  assert.equal(save.autosave('quest', { v: 1, gold: 124 }).ok, true);
  assert.equal(save.autoSaveCount, 1);
  assert.equal(createAct1SaveSystem(open()).resume().payload.gold, 124);
  assert.equal(data.get(K.backup), before.get(K.character));
});

for (const key of [K.character, K.backup]) {
  test('a read failure never authorizes a reset or stale backup repair: ' + key, () => {
    const { open, data, faults } = fixture();
    if (key === K.backup) data.set(K.character, 'invalid');
    const before = new Map(data);
    const store = open();
    const save = createAct1SaveSystem(store);
    faults.unreadable = key;
    const result = save.resume();
    assert.equal(result.reason, 'read_failed');
    assert.equal(result.canResume, false);
    assert.equal(result.freshStart, false);
    assert.equal(result.shouldReset, false);
    assert.equal(save.loadOrReset().shouldReset, false);
    faults.unreadable = null;
    assert.equal(store.recover(), false);
    assert.equal(save.save({ v: 1, gold: 0 }).ok, false);
    assert.deepEqual(data, before);
    assert.equal(createAct1SaveSystem(open()).resume().payload.gold, key === K.backup ? 75 : 123);
  });
}

test('an unreadable stash cannot be replaced with a freshly initialized empty one', () => {
  const { open, faults, data } = fixture();
  data.set(K.stash, 'axe');
  const store = open();
  faults.unreadable = K.stash;
  assert.throws(() => store.getItem(K.stash), /denied/);
  faults.unreadable = null;
  assert.throws(() => store.setItem(K.stash, 'empty'), /reload required/);
  assert.equal(data.get(K.stash), 'axe');
});

test('standalone guest saves still support explicit session-only play', () => {
  const { raw, faults, data } = fixture();
  const before = new Map(data);
  faults.full = true;
  const guest = createSaveSystem({ storage: raw, memoryFallback: true });
  assert.ok(guest.save({ v: 1, gold: 999 }).volatile);
  assert.equal(guest.resume().payload.gold, 999);
  assert.deepEqual(data, before);
});
