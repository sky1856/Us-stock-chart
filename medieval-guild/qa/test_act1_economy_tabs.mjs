import assert from 'node:assert/strict';
import { test } from 'node:test';

const data = new Map();
const localStorage = {
  getItem: key => data.get(key) ?? null,
  setItem: (key, value) => data.set(key, String(value)),
  removeItem: key => data.delete(key),
};

async function tab(id) {
  const page = new EventTarget();
  page.localStorage = localStorage;
  globalThis.window = page;
  const mod = await import('../src/act1/act1_economy_storage.js?tab=' + id);
  return { ...mod, notify(key, storageArea = localStorage) {
    page.dispatchEvent(Object.assign(new Event('storage'), { key, storageArea }));
  } };
}

for (const change of ['character', 'backup', 'job', 'shop', 'stash', 'journal', 'clear']) {
  test('stale tab cannot overwrite ' + change, async () => {
    data.clear();
    const first = await tab(change + 'A');
    const old = await tab(change + 'B');
    const k = first.ECONOMY_KEYS;
    const store = old.act1Storage;
    store.getItem(k.character);
    old.notify('settings');
    old.notify(k.character, {});
    assert.equal(store.recover(), true);
    first.act1Storage.setItem(k.character, 'new');
    old.notify(change === 'clear' ? null : change === 'journal' ? first.ECONOMY_JOURNAL_KEY : k[change]);
    assert.equal(old.resetAct1Journey().reason, 'recovery_required');
    assert.throws(() => store.setItem(k.character, 'old'), /reload required/);
    assert.throws(() => store.removeItem(k.stash), /reload required/);
    assert.equal(store.recover(), false);
    assert.equal(data.get(k.character), 'new');
    store.setItem('settings', 'allowed');
    assert.equal(data.get('settings'), 'allowed');
    const fresh = await tab(change + 'C');
    assert.equal(fresh.resetAct1Journey().ok, true);
  });
}
