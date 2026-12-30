import assert from 'node:assert/strict';
import { test } from 'node:test';

const data = new Map();
const localStorage = {
  getItem: key => data.get(key) ?? null,
  setItem: (key, value) => data.set(key, String(value)),
  removeItem: key => data.delete(key),
};

async function tab(id, locks) {
  const page = new EventTarget();
  page.localStorage = localStorage;
  page.navigator = { locks };
  globalThis.window = page;
  const mod = await import('../src/act1/act1_economy_storage.js?tab=' + id);
  return { ...mod, page, notify(key, storageArea = localStorage) {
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

// Use Node 24's real Web Locks implementation without delivering any storage events.
test('only one open tab writes, then a fresh session can take over', async () => {
  data.clear();
  const locks = globalThis.navigator.locks;
  assert.ok(locks);
  const tabs = [await tab('left', locks), await tab('right', locks)];
  const writers = tabs.filter(t => t.act1Storage.recover());
  assert.equal(writers.length, 1);
  const [owner] = writers;
  const other = tabs.find(t => t !== owner);
  const k = owner.ECONOMY_KEYS;
  owner.act1Storage.setItem(k.character, 'axe');
  const deposit = t => t.act1Storage.transact([k.character, k.stash], () => {
    t.act1Storage.setItem(k.character, 'empty');
    t.act1Storage.setItem(k.stash, 'axe');
    return { ok: true };
  });
  assert.equal(deposit(owner).ok, true);
  assert.equal(deposit(other).reason, 'recovery_required');
  assert.throws(() => other.act1Storage.setItem(k.character, 'axe'), /reload required/);
  assert.equal(other.resetAct1Journey().ok, false);
  assert.deepEqual([...data.values()], ['empty', 'axe']);
  owner.page.dispatchEvent(new Event('pagehide'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(owner.act1Storage.recover(), false);
  assert.equal(other.act1Storage.recover(), false);
  const fresh = await tab('afterClose', locks);
  assert.equal(fresh.act1Storage.recover(), true);
  assert.equal(fresh.act1Storage.getItem(k.stash), 'axe');
  fresh.page.dispatchEvent(new Event('pagehide'));
});

test('lock request failure does not enable a competing writer', async () => {
  const denied = await tab('denied', { request: async () => { throw Error('denied'); } });
  assert.equal(denied.resetAct1Journey().ok, false);
});

test('two isolated workers contend for the same save before any storage event', { timeout: 5000 }, async t => {
  const { Worker } = await import('node:worker_threads');
  const { once } = await import('node:events');
  const url = new URL('../src/act1/act1_economy_storage.js', import.meta.url).href;
  const workers = Array.from({ length: 2 }, () => new Worker(`
    const { parentPort, workerData } = require('node:worker_threads');
    globalThis.window = Object.assign(new EventTarget(), {
      navigator: globalThis.navigator,
      localStorage: { getItem: () => null },
    });
    parentPort.on('message', async () => {
      const { act1Storage } = await import(workerData);
      parentPort.postMessage(act1Storage.recover());
    });
    parentPort.postMessage('ready');
  `, { eval: true, workerData: url }));
  t.after(() => Promise.all(workers.map(worker => worker.terminate())));
  await Promise.all(workers.map(worker => once(worker, 'message')));
  const results = workers.map(worker => once(worker, 'message'));
  for (const worker of workers) worker.postMessage('start');
  assert.deepEqual((await Promise.all(results)).flat().sort(), [false, true]);
});

test('page hidden during acquisition cannot resume as a writer', async () => {
  let announce;
  const pending = new Promise(resolve => { announce = resolve; });
  const opening = tab('closing', { request: (key, options, grant) => {
    announce(grant);
    return Promise.resolve();
  } });
  const grant = await pending;
  globalThis.window.dispatchEvent(new Event('pagehide'));
  grant({});
  const closed = await opening;
  assert.equal(closed.act1Storage.recover(), false);
  assert.equal(closed.resetAct1Journey().ok, false);
});

// No locks and no storage event. The second tab must not adopt newer bytes
// as the baseline for its old in-memory inventory, even after another read.
for (const action of ['autosave', 'trade', 'reset', 'clear', 'pending']) {
  test('fallback detects silent change before ' + action, async () => {
    data.clear();
    const first = await tab('initial-' + action);
    const k = first.ECONOMY_KEYS;
    const journal = first.ECONOMY_JOURNAL_KEY;
    first.act1Storage.setItem(k.character, 'axe');
    const old = await tab('stale-' + action);
    const store = old.act1Storage;
    assert.equal(store.getItem(k.character), 'axe');
    if (action === 'clear') data.clear();
    else if (action === 'pending') {
      data.set(journal, JSON.stringify({ version: 1, entries: [
        { key: k.stash, before: null, after: 'axe' },
      ] }));
      data.set(k.stash, 'axe');
    } else {
      assert.ok(first.act1Storage.transact([k.character, k.stash], () => {
        first.act1Storage.setItem(k.character, 'empty');
        first.act1Storage.setItem(k.stash, 'axe');
        return { ok: true };
      }).ok);
    }
    const before = new Map(data);
    store.getItem(k.character);
    if (action === 'autosave') assert.throws(() => store.setItem(k.character, 'axe'), /reload required/);
    else if (action === 'trade') {
      let staged = false;
      assert.equal(store.transact([k.shop], () => {
        staged = true;
        store.setItem(k.shop, 'sold');
        return { ok: true };
      }).reason, 'recovery_required');
      assert.equal(staged, false);
    } else if (action === 'pending') assert.equal(store.recover(), false);
    else assert.equal(old.resetAct1Journey().reason, 'recovery_required');
    assert.deepEqual(data, before);
    assert.equal(store.recover(), false);
  });
}

test('fallback can recover on open and repeat its own writes', async () => {
  data.clear();
  const { ECONOMY_KEYS: k, ECONOMY_JOURNAL_KEY: journal } = await tab('seed');
  data.set(journal, JSON.stringify({ version: 1, entries: [
    { key: k.character, before: 'axe', after: 'empty' },
  ] }));
  data.set(k.character, 'empty');
  const fresh = await tab('resume');
  const store = fresh.act1Storage;
  assert.equal(store.recover(), true);
  assert.equal(store.getItem(k.character), 'axe');
  data.set('settings', 'sound');
  store.setItem(k.job, 'knight');
  store.removeItem(k.job);
  assert.ok(fresh.resetAct1Journey().ok);
  store.setItem(k.character, 'new');
  assert.deepEqual([...data], [['settings', 'sound'], [k.character, 'new']]);
});

test('fallback detects a different participant changing while staging', async () => {
  data.clear();
  const { act1Storage: store, ECONOMY_KEYS: k } = await tab('during-stage');
  const result = store.transact([k.character], () => {
    store.setItem(k.character, 'old');
    data.set(k.shop, 'sold elsewhere');
    return { ok: true };
  });
  assert.equal(result.reason, 'recovery_required');
  assert.deepEqual([...data], [[k.shop, 'sold elsewhere']]);
});

test('fallback rolls back a failed trade and can retry', async () => {
  data.clear();
  const { act1Storage: store, ECONOMY_KEYS: k } = await tab('retry');
  store.setItem(k.character, 'axe');
  const deposit = () => store.transact([k.character, k.stash], () => {
    store.setItem(k.character, 'empty');
    store.setItem(k.stash, 'axe');
    return { ok: true };
  });
  const write = localStorage.setItem;
  try {
    localStorage.setItem = (key, value) => {
      if (key === k.stash) throw Error('quota');
      write(key, value);
    };
    assert.equal(deposit().reason, 'write_failed');
    assert.deepEqual([...data], [[k.character, 'axe']]);
  } finally {
    localStorage.setItem = write;
  }
  assert.ok(deposit().ok);
  assert.deepEqual([...data], [[k.character, 'empty'], [k.stash, 'axe']]);
});
