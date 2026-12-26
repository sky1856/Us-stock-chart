import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOSS_ID,
  DUNGEON_ID,
  MAX_BLUE_ORE_NODES,
  UNIQUE_DROP_ID,
  UNIQUE_DROP_RATE,
  VERSION,
  ORE_VEIN_LEDGER_CONTRACT,
  canonicalDayOf,
  createOreVeinRewardLedgerReference,
  createOreVeinState,
  stepOreVein,
  uniqueDropRoll,
  readOreVeinLedgerState,
} from '../modules/ai_dungeon_ore_vein_v1.js';

const ACCOUNT_ID = 'acct-1';

function hostReceipt(dayKey, receiptId = `host-${dayKey}`, expectedSaveRevision = 0) {
  return {
    receiptId, accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID, bossId: BOSS_ID,
    dayKey, expectedSaveRevision,
  };
}

function boundState(dayKey = 'day_1', seed = 2) {
  return createOreVeinState(dayKey, seed, { accountId: ACCOUNT_ID }).state;
}

// 보상 지급은 호스트 영속 원장 CAS 성공 후에만 일어난다. 테스트에서는
// 참조 원장 하나를 시나리오 내내 공유한다 (복제 save도 같은 원장을 본다).
function defeat(state, receiptId, ledger) {
  return stepOreVein(state, {
    action: 'defeat_boss',
    hostReceipt: hostReceipt(state.dayKey, receiptId, state.saveRevision),
  }, { rewardLedger: ledger });
}

test('Canonical IDs, version, and 35% rate', () => {
  assert.equal(VERSION, '1.5.0');
  assert.equal(DUNGEON_ID, 'ore_vein');
  assert.equal(BOSS_ID, 'boss_rustpick');
  assert.equal(UNIQUE_DROP_ID, 'wind_boots');
  assert.equal(UNIQUE_DROP_RATE, 0.35);
  const created = createOreVeinState('day_1', 2);
  assert.equal(created.state.dungeonId, 'ore_vein');
  assert.equal(created.state.bossId, 'boss_rustpick');
  assert.equal(created.state.canonicalDay, 1);
  assert.equal(created.state.highestCanonicalDay, 1);
  assert.deepEqual(created.state.rewardReceipts, []);
  assert.equal(created.state.uniqueDropGranted, false);
  assert.equal(created.state.accountId, null); // 계정 미바인딩: 보상 불가
  assert.equal(created.state.saveRevision, 0);
  assert.equal(created.verified, false);
  assert.equal(created.applied, false);
  assert.equal(boundState().accountId, ACCOUNT_ID);
  assert.equal(createOreVeinState('day_1', 2, { accountId: '' }).reason, 'INVALID_ACCOUNT_ID');
  // Non-canonical day keys (aliases / other formats) fail closed.
  for (const bad of ['day_0', 'day_01', 'Day_1', '2026-12-26', '', 1, null]) {
    assert.equal(canonicalDayOf(bad), null, String(bad));
    assert.equal(createOreVeinState(bad, 2).reason, 'INVALID_DAY_KEY', String(bad));
  }
});

test('seed 2: day_1 defeat -> day_2 -> day_1 rollback cannot re-grant', () => {
  const ledger = createOreVeinRewardLedgerReference();
  const s0 = boundState('day_1', 2);
  const beat = defeat(s0, 'host-day1', ledger);
  assert.equal(beat.ok, true);
  assert.deepEqual(beat.state.drops, ['wind_boots']);
  assert.equal(beat.receipt.dayKey, 'day_1');
  assert.equal(beat.receipt.grantedDropId, 'wind_boots');
  assert.equal(beat.state.rewardReceipts.length, 1);
  assert.equal(beat.state.uniqueDropGranted, true);
  assert.equal(beat.state.saveRevision, 1);
  assert.equal(beat.receipt.accountId, ACCOUNT_ID);
  assert.equal(beat.receipt.saveRevision, 1);
  assert.equal(beat.verified, false);
  assert.equal(beat.applied, false);
  assert.equal(defeat(beat.state, 'host-again', ledger).reason, 'DAILY_LIMIT_REACHED');

  const reset = stepOreVein(beat.state, { action: 'daily_reset', dayKey: 'day_2' });
  assert.equal(reset.ok, true);
  assert.equal(reset.state.dailyCompleted, false);
  assert.deepEqual(reset.state.drops, []);
  // Reward receipt persists across the reset.
  assert.equal(reset.state.rewardReceipts.length, 1);
  assert.equal(reset.state.rewardReceipts[0].receiptId, 'host-day1');
  assert.equal(reset.state.uniqueDropGranted, true);

  // Rolling the day backwards (or to an alias of a past day) is blocked,
  // so the day_1 reward can never be farmed again.
  assert.equal(
    stepOreVein(reset.state, { action: 'daily_reset', dayKey: 'day_1' }).reason,
    'DAY_REGRESSION_BLOCKED',
  );
  assert.equal(
    stepOreVein(reset.state, { action: 'daily_reset', dayKey: 'day_01' }).reason,
    'INVALID_DAY_KEY',
  );
  assert.equal(
    stepOreVein(reset.state, { action: 'daily_reset', dayKey: 'day_2' }).reason,
    'ALREADY_RESET_TODAY',
  );
});

test('Unique drop is granted at most once across days', () => {
  // seed 2 rolls the unique on both day_1 and day_2.
  assert.ok(uniqueDropRoll(2, 'day_1') < UNIQUE_DROP_RATE);
  assert.ok(uniqueDropRoll(2, 'day_2') < UNIQUE_DROP_RATE);
  const ledger = createOreVeinRewardLedgerReference();
  let s = boundState('day_1', 2);
  s = defeat(s, 'host-day1', ledger).state;
  s = stepOreVein(s, { action: 'daily_reset', dayKey: 'day_2' }).state;
  const beat2 = defeat(s, 'host-day2', ledger);
  assert.equal(beat2.ok, true);
  assert.deepEqual(beat2.state.drops, []);
  assert.ok(beat2.events.includes('UNIQUE_DROP_ALREADY_GRANTED:wind_boots'));
  assert.equal(beat2.receipt.grantedDropId, null);
  assert.equal(beat2.state.rewardReceipts.length, 2);
  const grants = beat2.state.rewardReceipts.filter((r) => r.grantedDropId === 'wind_boots');
  assert.equal(grants.length, 1);
});

test('Defeat requires a host receipt matching the current dayKey', () => {
  const ledger = createOreVeinRewardLedgerReference();
  const s = boundState('day_1', 2);
  assert.equal(stepOreVein(s, { action: 'defeat_boss' }).reason, 'HOST_RECEIPT_REQUIRED');
  assert.equal(
    stepOreVein(s, { action: 'defeat_boss', hostReceipt: hostReceipt('day_2') }).reason,
    'HOST_RECEIPT_DAY_MISMATCH',
  );
  assert.equal(
    stepOreVein(s, {
      action: 'defeat_boss',
      hostReceipt: { ...hostReceipt('day_1'), dungeonId: 'hidden_ore_vein' },
    }).reason,
    'HOST_RECEIPT_DUNGEON_MISMATCH',
  );
  assert.equal(
    stepOreVein(s, {
      action: 'defeat_boss',
      hostReceipt: { ...hostReceipt('day_1'), bossId: 'rusty_pickaxe_giant' },
    }).reason,
    'HOST_RECEIPT_BOSS_MISMATCH',
  );
  // A host receipt id already recorded in the persistent receipts cannot
  // be replayed on a later day.
  let s2 = defeat(s, 'host-day1', ledger).state;
  s2 = stepOreVein(s2, { action: 'daily_reset', dayKey: 'day_2' }).state;
  assert.equal(defeat(s2, 'host-day1', ledger).reason, 'HOST_RECEIPT_REPLAYED');
  // Caller-owned host receipt is neither mutated nor frozen.
  const receipt = hostReceipt('day_2', 'host-day2', 1);
  assert.equal(
    stepOreVein(s2, { action: 'defeat_boss', hostReceipt: receipt }, { rewardLedger: ledger }).ok,
    true,
  );
  assert.equal(Object.isFrozen(receipt), false);
});

test('Drop roll is content-based (not dayKey length) and stays at 35%', () => {
  // Same length, different content: independent rolls, deterministic.
  assert.notEqual(uniqueDropRoll(2, 'day_1'), uniqueDropRoll(2, 'day_2'));
  assert.equal(uniqueDropRoll(2, 'day_1'), uniqueDropRoll(2, 'day_1'));
  assert.equal(uniqueDropRoll(2, 'day_01'), null);
  let drops = 0;
  for (let seed = 0; seed < 10000; seed += 1) {
    if (uniqueDropRoll(seed, 'day_1') < UNIQUE_DROP_RATE) drops += 1;
  }
  assert.ok(drops > 3300 && drops < 3700, `drops=${drops}`);
});

test('Mines blue ore nodes up to the cap and resets on a later day', () => {
  let s = createOreVeinState('day_1', 7201).state;
  for (let i = 0; i < MAX_BLUE_ORE_NODES; i += 1) {
    s = stepOreVein(s, { action: 'mine_blue_ore' }).state;
  }
  assert.equal(stepOreVein(s, { action: 'mine_blue_ore' }).reason, 'ORE_NODES_DEPLETED');
  const reset = stepOreVein(s, { action: 'daily_reset', dayKey: 'day_3' });
  assert.equal(reset.ok, true);
  assert.equal(reset.state.blueOreMined, 0);
  assert.equal(reset.state.canonicalDay, 3);
  assert.equal(reset.state.highestCanonicalDay, 3);
});

test('State is taken as one consistent descriptor snapshot (Proxy-safe)', () => {
  const s = createOreVeinState('day_1', 2).state;

  // A get trap is never invoked: fields come from own descriptors only.
  let gets = 0;
  const getProxy = new Proxy(s, {
    get() { gets += 1; throw new Error('get trap'); },
  });
  const mined = stepOreVein(getProxy, { action: 'mine_blue_ore' });
  assert.equal(mined.ok, true);
  assert.equal(mined.state.blueOreMined, 1);
  assert.equal(gets, 0);

  // Inconsistent snapshot (dayKey day_2 but canonicalDay 1) fails closed.
  const inconsistent = new Proxy(s, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'dayKey') {
        return { value: 'day_2', writable: true, enumerable: true, configurable: true };
      }
      return Object.getOwnPropertyDescriptor(target, key);
    },
  });
  assert.equal(stepOreVein(inconsistent, { action: 'mine_blue_ore' }).reason, 'INVALID_STATE');

  // Throwing / revoked Proxy state and accessor fields fail closed,
  // without invoking the getter.
  const throwing = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepOreVein(throwing, { action: 'mine_blue_ore' }).reason, 'INVALID_STATE');
  const { proxy: revoked, revoke } = Proxy.revocable(s, {});
  revoke();
  assert.equal(stepOreVein(revoked, { action: 'mine_blue_ore' }).reason, 'INVALID_STATE');
  let getterCalls = 0;
  const withGetter = { ...s };
  Object.defineProperty(withGetter, 'seed', {
    enumerable: true,
    get() { getterCalls += 1; return 2; },
  });
  assert.equal(stepOreVein(withGetter, { action: 'mine_blue_ore' }).reason, 'INVALID_STATE');
  assert.equal(getterCalls, 0);
});

test('Tampered state / receipts fail closed', () => {
  const ledger = createOreVeinRewardLedgerReference();
  const beat = defeat(boundState('day_1', 2), 'host-day1', ledger).state;
  const day2 = stepOreVein(beat, { action: 'daily_reset', dayKey: 'day_2' }).state;
  const cases = [
    // Legacy non-canonical IDs.
    { ...beat, dungeonId: 'hidden_ore_vein' },
    { ...beat, bossId: 'rusty_pickaxe_giant' },
    { ...beat, drops: ['wind_ripper_boots'] },
    // Watermark disagrees with the current day.
    { ...day2, highestCanonicalDay: 1 },
    // Receipt roll edited.
    {
      ...beat,
      rewardReceipts: [{ ...beat.rewardReceipts[0], roll: 0.99, grantedDropId: null }],
      drops: [],
      uniqueDropGranted: false,
    },
    // Duplicate unique in drops.
    { ...beat, drops: ['wind_boots', 'wind_boots'] },
    // Defeated today but no receipt for today.
    { ...beat, rewardReceipts: [] },
    // saveRevision / account binding tampering.
    { ...beat, saveRevision: 0 },
    { ...beat, saveRevision: 2 },
    { ...beat, accountId: 'acct-2' },
    { ...beat, accountId: null },
    { ...beat, rewardReceipts: [{ ...beat.rewardReceipts[0], saveRevision: 7 }] },
    { ...beat, rewardReceipts: [{ ...beat.rewardReceipts[0], accountId: 'acct-2' }] },
  ];
  for (const bad of cases) {
    assert.equal(stepOreVein(bad, { action: 'mine_blue_ore' }).reason, 'INVALID_STATE');
  }
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createOreVeinState().state;
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(stepOreVein(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepOreVein(s, proxy).ok, false);
  const badReceipt = { action: 'defeat_boss' };
  Object.defineProperty(badReceipt, 'hostReceipt', { get() { throw new Error('boom'); } });
  assert.equal(stepOreVein(s, badReceipt).ok, false);
});

test('닷 HOLD 8070749446: 초기 save 복제 두 개 + 같은 receiptId DROP 두 번 차단', () => {
  const ledger = createOreVeinRewardLedgerReference();
  const initial = boundState('day_1', 2); // seed 2 day_1은 DROP 롤
  const cloneA = JSON.parse(JSON.stringify(initial));
  const cloneB = JSON.parse(JSON.stringify(initial));
  const first = defeat(cloneA, 'host-shared', ledger);
  assert.equal(first.ok, true);
  assert.deepEqual(first.state.drops, ['wind_boots']);
  assert.ok(first.events.includes('DROP:wind_boots'));
  // 복제본 B는 같은 receiptId·같은 revision으로 다시 지급받을 수 없다.
  const second = defeat(cloneB, 'host-shared', ledger);
  assert.equal(second.ok, false);
  assert.equal(second.reason, 'LEDGER_COMMIT_REJECTED');
  assert.equal(second.ledgerReason, 'SAVE_REVISION_CONFLICT');
  assert.equal(second.state, undefined);
  assert.equal(second.events, undefined);
  // receiptId만 바꿔도 stale revision + 같은 day 커밋이라 차단된다.
  const third = defeat(cloneB, 'host-other', ledger);
  assert.equal(third.ok, false);
  assert.equal(third.ledgerReason, 'SAVE_REVISION_CONFLICT');
  // 원장 계약 명시: 키/비교 필드와 무지급 정책, verified/applied=false.
  assert.deepEqual([...ORE_VEIN_LEDGER_CONTRACT.keyFields],
    ['accountId', 'dungeonId', 'dayKey', 'receiptId']);
  assert.ok(ORE_VEIN_LEDGER_CONTRACT.compareFields.includes('expectedSaveRevision'));
  assert.equal(ORE_VEIN_LEDGER_CONTRACT.verified, false);
  assert.equal(ORE_VEIN_LEDGER_CONTRACT.applied, false);
});

test('닷 HOLD 8070749446: 원장 없음/계정·revision 불일치/실패·롤백 시 무지급', () => {
  const s = boundState('day_1', 2);
  const before = JSON.stringify(s);
  const input = { action: 'defeat_boss', hostReceipt: hostReceipt('day_1', 'host-x', 0) };
  // 원장 포트 없이 순수 step만으로 DROP 불가
  assert.equal(stepOreVein(s, input).reason, 'REWARD_LEDGER_REQUIRED');
  assert.equal(stepOreVein(s, input, {}).reason, 'REWARD_LEDGER_REQUIRED');
  assert.equal(stepOreVein(s, input, { rewardLedger: {} }).reason, 'REWARD_LEDGER_REQUIRED');
  // 계정 미바인딩 state / 다른 계정 receipt / stale expected revision
  const unbound = createOreVeinState('day_1', 2).state;
  const ledger = createOreVeinRewardLedgerReference();
  assert.equal(
    stepOreVein(unbound, input, { rewardLedger: ledger }).reason,
    'HOST_RECEIPT_ACCOUNT_MISMATCH',
  );
  assert.equal(
    stepOreVein(s, {
      action: 'defeat_boss',
      hostReceipt: { ...hostReceipt('day_1', 'host-x', 0), accountId: 'acct-2' },
    }, { rewardLedger: ledger }).reason,
    'HOST_RECEIPT_ACCOUNT_MISMATCH',
  );
  assert.equal(
    stepOreVein(s, {
      action: 'defeat_boss', hostReceipt: hostReceipt('day_1', 'host-x', 5),
    }, { rewardLedger: ledger }).reason,
    'SAVE_REVISION_CONFLICT',
  );
  // 원장 실패/롤백/예외/비동기/결과 불일치: 전부 무지급, state 무변경
  const failingLedgers = [
    { compareAndCommit: () => ({ ok: false, reason: 'ROLLBACK' }) },
    { compareAndCommit: () => { throw new Error('db down'); } },
    { compareAndCommit: () => Promise.resolve({ ok: true, committed: true }) },
    {
      compareAndCommit: (req) => ({
        ok: true, committed: true, accountId: req.accountId,
        dungeonId: req.dungeonId, dayKey: req.dayKey, receiptId: req.receiptId,
        previousRevision: req.expectedSaveRevision, committedRevision: 99,
      }),
    },
    { compareAndCommit: () => ({ ok: true, committed: false }) },
    { compareAndCommit: () => null },
  ];
  for (const rewardLedger of failingLedgers) {
    const out = stepOreVein(s, input, { rewardLedger });
    assert.equal(out.ok, false);
    assert.equal(out.state, undefined);
    assert.equal(out.events, undefined);
    assert.equal(out.verified, false);
    assert.equal(out.applied, false);
  }
  assert.equal(JSON.stringify(s), before);
  // 실패 뒤 같은 receipt로 정상 원장에 재시도하면 지급된다 (실패는 소모 아님)
  const retry = stepOreVein(s, input, { rewardLedger: createOreVeinRewardLedgerReference() });
  assert.equal(retry.ok, true);
  assert.deepEqual(retry.state.drops, ['wind_boots']);
});

test('닷 교차 QA: CAS+inventory/save 단일 트랜잭션, 중단 후 재전송 무중복', () => {
  const ledger = createOreVeinRewardLedgerReference();
  const ports = { rewardLedger: ledger };
  let state = null;
  for (let seed = 0; seed < 200 && !state; seed += 1) {
    const c = createOreVeinState('day_1', seed, { accountId: ACCOUNT_ID });
    if (uniqueDropRoll(seed, 'day_1') < UNIQUE_DROP_RATE) state = c.state;
  }
  const beat = stepOreVein(state, { action: 'defeat_boss', hostReceipt: hostReceipt('day_1', 'tx-1', 0) }, ports);
  assert.equal(beat.ok, true);
  assert.deepEqual(beat.events.includes(`DROP:${UNIQUE_DROP_ID}`), true);
  // 새로고침 시뮬레이션: 커밋된 state JSON 복원 후 같은 receipt 재전송
  const restored = JSON.parse(JSON.stringify(beat.state));
  const replay = stepOreVein(restored, { action: 'defeat_boss', hostReceipt: hostReceipt('day_1', 'tx-1', 1) }, ports);
  assert.equal(replay.ok, false);
  // inventory/save 미커밋 응답은 무지급
  const partial = { compareAndCommit: (req) => ({ ok: true, committed: true, inventoryCommitted: false, saveCommitted: true, grantedDropId: req.grantedDropId, accountId: req.accountId, dungeonId: req.dungeonId, dayKey: req.dayKey, receiptId: req.receiptId, previousRevision: req.expectedSaveRevision, committedRevision: req.nextSaveRevision }) };
  const c2 = createOreVeinState('day_1', state.seed, { accountId: ACCOUNT_ID }).state;
  const denied = stepOreVein(c2, { action: 'defeat_boss', hostReceipt: hostReceipt('day_1', 'tx-2', 0) }, { rewardLedger: partial });
  assert.equal(denied.ok, false);
});

test('DOT 8072253654: then-getter ledger isolated, readback + durable restart no loss/dup', () => {
  const evil = { compareAndCommit() { const o = {}; Object.defineProperty(o, 'then', { get() { throw new Error('x'); } }); return o; } };
  const denied = defeat(boundState(), 'evil-1', evil);
  assert.equal(denied.ok, false);
  // 영속 store 공유: 커밋 후 새 인스턴스(재시작)가 readback으로 정본 복원
  let blob = null;
  const store = { read: () => blob, write: (v) => { blob = v; return true; } };
  const ledger1 = createOreVeinRewardLedgerReference(store);
  const beat = defeat(boundState(), 'durable-1', ledger1);
  assert.equal(beat.ok, true);
  const ledger2 = createOreVeinRewardLedgerReference(store);
  const rb = readOreVeinLedgerState({ rewardLedger: ledger2 }, ACCOUNT_ID);
  assert.equal(rb.ok, true);
  assert.equal(rb.revision, 1);
  assert.deepEqual([...rb.receiptIds], ['durable-1']);
  // 재시작 후 복제 초기 save 재전송: 중복 지급 없음
  const replay = defeat(boundState(), 'durable-1', ledger2);
  assert.equal(replay.ok, false);
  // readback 없는 원장/then-getter readback은 HOLD
  assert.equal(readOreVeinLedgerState({ rewardLedger: {} }, ACCOUNT_ID).ok, false);
  const evilRb = { readback() { const o = {}; Object.defineProperty(o, 'then', { get() { throw new Error('x'); } }); return o; } };
  assert.equal(readOreVeinLedgerState({ rewardLedger: evilRb }, ACCOUNT_ID).ok, false);
});

test('DOT 8080695972: write() false/undefined/Promise/throw -> commit fails, no drop, retry once', () => {
  for (const badWrite of [() => false, () => undefined, () => Promise.resolve(true),
    () => { throw new Error('disk'); },
    () => { const o = {}; Object.defineProperty(o, 'then', { get() { throw new Error('x'); } }); return o; }]) {
    let blob = null;
    let writeImpl = badWrite;
    const store = { read: () => blob, write: (v) => writeImpl(v) };
    const ledger = createOreVeinRewardLedgerReference(store);
    const denied = defeat(boundState(), 'w-1', ledger);
    assert.equal(denied.ok, false);
    assert.equal(denied.ledgerReason, 'LEDGER_PERSIST_FAILED');
    assert.equal(denied.state, undefined);
    assert.equal(blob, null);
    // 새 인스턴스 readback revision 0이지만 첫 커밋이 실패했으므로
    // 같은 receipt 재시도는 정확히 1회만 성공한다.
    const fresh = createOreVeinRewardLedgerReference(store);
    assert.equal(readOreVeinLedgerState({ rewardLedger: fresh }, ACCOUNT_ID).revision, 0);
    writeImpl = (v) => { blob = v; return true; };
    const retry = defeat(boundState(), 'w-1', fresh);
    assert.equal(retry.ok, true);
    assert.deepEqual(retry.state.drops, ['wind_boots']);
    assert.equal(defeat(boundState(), 'w-1', createOreVeinRewardLedgerReference(store)).ok, false);
  }
});

test('DOT 8080695972: write true but readback stale/mismatch -> rollback, existing inventory intact', () => {
  let blob = null;
  let mode = 'ok';
  const store = {
    read: () => blob,
    write: (v) => { if (mode === 'ok') blob = v; return true; }, // stale: true인데 기록 안 됨
  };
  const ledger = createOreVeinRewardLedgerReference(store);
  const beat = defeat(boundState(), 's-1', ledger);
  assert.equal(beat.ok, true);
  const day2 = stepOreVein(beat.state, { action: 'daily_reset', dayKey: 'day_2' }).state;
  mode = 'stale';
  const denied = defeat(day2, 's-2', ledger);
  assert.equal(denied.ok, false);
  assert.equal(denied.ledgerReason, 'LEDGER_PERSIST_FAILED');
  // 영속 기록 이전 실패: 기존 inventory/revision 그대로 (스냅샷 복구).
  const rb = readOreVeinLedgerState({ rewardLedger: ledger }, ACCOUNT_ID);
  assert.equal(rb.ok, true);
  assert.equal(rb.revision, 1);
  assert.deepEqual([...rb.inventory], ['wind_boots']);
  assert.deepEqual([...rb.receiptIds], ['s-1']);
  mode = 'ok';
  const retry = defeat(day2, 's-2', ledger);
  assert.equal(retry.ok, true);
  const rb2 = readOreVeinLedgerState({ rewardLedger: ledger }, ACCOUNT_ID);
  assert.equal(rb2.revision, 2);
  assert.deepEqual([...rb2.inventory], ['wind_boots']); // unique 중복 없음
});

test('DOT 8080695972: corrupt read() fail-closed (readback/commit), blob untouched', () => {
  for (const bad of ['{bad', '', '[]x', '{"a":1}', '[["acct-1|ore_vein",{"revision":2,"savedRevision":2,"receiptIds":[],"dayKeys":[],"inventory":[]}]]']) {
    let blob = bad;
    const store = { read: () => blob, write: (v) => { blob = v; return true; } };
    const ledger = createOreVeinRewardLedgerReference(store);
    const rb = readOreVeinLedgerState({ rewardLedger: ledger }, ACCOUNT_ID);
    assert.equal(rb.ok, false, JSON.stringify(bad)); // revision 0 위장 금지
    const denied = defeat(boundState(), 'c-1', ledger);
    assert.equal(denied.ok, false);
    assert.equal(denied.ledgerReason, 'LEDGER_STORE_CORRUPT');
    assert.equal(blob, bad); // 손상 위에 덮어쓰지 않음
  }
  // 정상 커밋 뒤 외부 손상: readback/다음 커밋 모두 HOLD, 무지급.
  let blob = null;
  const store = { read: () => blob, write: (v) => { blob = v; return true; } };
  const ledger = createOreVeinRewardLedgerReference(store);
  const beat = defeat(boundState(), 'c-2', ledger);
  assert.equal(beat.ok, true);
  blob = '{bad';
  assert.equal(readOreVeinLedgerState({ rewardLedger: ledger }, ACCOUNT_ID).ok, false);
  const day2 = stepOreVein(beat.state, { action: 'daily_reset', dayKey: 'day_2' }).state;
  assert.equal(defeat(day2, 'c-3', ledger).ok, false);
  assert.equal(blob, '{bad');
});

test('DOT 8080695972: commit ok but readback mismatch/missing -> no grant; unverified explicit', () => {
  const commitOk = (req) => ({
    ok: true, committed: true, inventoryCommitted: true, saveCommitted: true,
    grantedDropId: req.grantedDropId, accountId: req.accountId,
    dungeonId: req.dungeonId, dayKey: req.dayKey, receiptId: req.receiptId,
    previousRevision: req.expectedSaveRevision, committedRevision: req.nextSaveRevision,
  });
  const noReadback = { compareAndCommit: commitOk };
  assert.equal(defeat(boundState(), 'r-1', noReadback).reason, 'LEDGER_READBACK_MISMATCH');
  const staleReadback = {
    compareAndCommit: commitOk,
    readback: () => ({ ok: true, accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID,
      revision: 0, savedRevision: 0, receiptIds: [], dayKeys: [], inventory: [] }),
  };
  const denied = defeat(boundState(), 'r-2', staleReadback);
  assert.equal(denied.ok, false);
  assert.equal(denied.state, undefined);
  // 실제 host CAS·오두막 원자 연동은 미검증으로 명시 (가짜 PASS 금지).
  assert.ok(ORE_VEIN_LEDGER_CONTRACT.unverified.some((x) => x.includes('host CAS')));
  assert.ok(ORE_VEIN_LEDGER_CONTRACT.unverified.some((x) => x.includes('cabin')));
  assert.equal(ORE_VEIN_LEDGER_CONTRACT.verified, false);
  assert.equal(ORE_VEIN_LEDGER_CONTRACT.applied, false);
});
