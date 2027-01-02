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
  recoverOreVeinRewardState,
  oreVeinLedgerDigest,
  oreVeinOwnershipDigest,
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
  assert.equal(VERSION, '1.9.3');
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
  assert.equal(second.ledgerReason, 'RECEIPT_ALREADY_COMMITTED'); // v1.8.2 동일 tx 재생 중복 거부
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

test('#780 P0: write false/throw/undefined인데 blob 저장 -> readback 복원 확정 1회, 재시도 conflict', () => {
  const ambiguousWrites = [
    (v, set) => { set(v); return false; },
    (v, set) => { set(v); return undefined; },
    (v, set) => { set(v); throw new Error('ack lost'); },
  ];
  for (const ambiguous of ambiguousWrites) {
    let blob = null;
    const store = { read: () => blob, write: (v) => ambiguous(v, (x) => { blob = x; }) };
    const ledger = createOreVeinRewardLedgerReference(store);
    const first = defeat(boundState(), 'amb-1', ledger);
    // 실패로 단정하지 않고 readback 증거로 복원 동기화해 정확히 1회 확정.
    assert.equal(first.ok, true);
    assert.equal(first.commitOutcome, 'confirmed');
    assert.equal(first.recovered, true);
    assert.deepEqual(first.state.drops, ['wind_boots']);
    assert.equal(first.state.saveRevision, 1);
    assert.ok(first.events.includes('ORE_VEIN_REWARD_RECOVERED'));
    assert.equal(first.events.filter((e) => e === 'DROP:wind_boots').length, 1);
    const rb = readOreVeinLedgerState({ rewardLedger: ledger }, ACCOUNT_ID);
    assert.equal(rb.revision, 1);
    assert.deepEqual([...rb.inventory], ['wind_boots']);
    // 복제 초기 save 재시도/재시작 후 재시도: 재지급 없음.
    assert.equal(defeat(boundState(), 'amb-1', ledger).ok, false);
    const restarted = createOreVeinRewardLedgerReference(store);
    const replay = defeat(boundState(), 'amb-1', restarted);
    assert.equal(replay.ok, false);
    assert.equal(replay.commitOutcome, 'not_committed');
    assert.equal(replay.retryable, false);
    assert.deepEqual(
      [...readOreVeinLedgerState({ rewardLedger: restarted }, ACCOUNT_ID).inventory],
      ['wind_boots'],
    );
  }
  assert.deepEqual([...ORE_VEIN_LEDGER_CONTRACT.commitOutcomes],
    ['confirmed', 'not_committed', 'indeterminate']);
});

test('#780 P0: readback이 증명 못 하면 indeterminate 잠금 -> 해소 후 정확히 같은 요청만 복원', () => {
  let blob = null;
  let corruptRead = false;
  let corruptOnWrite = true;
  const store = {
    read: () => (corruptRead ? '{bad' : blob),
    // 저장됐지만 readback 불가. 해소 뒤 claim 전이 write는 깨끗하다.
    write: (v) => { blob = v; if (corruptOnWrite) corruptRead = true; return false; },
  };
  const ledger = createOreVeinRewardLedgerReference(store);
  const s = boundState();
  const denied = defeat(s, 'ind-1', ledger);
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, 'LEDGER_COMMIT_INDETERMINATE');
  assert.equal(denied.commitOutcome, 'indeterminate');
  assert.equal(denied.retryable, false); // 무조건 재시도 금지
  assert.equal(denied.recoveryRequired, true);
  assert.equal(denied.state, undefined);
  // 해소 전에는 다른 커밋도, readback 확정 표시도 잠긴다 (덮어쓰기 금지).
  assert.equal(defeat(s, 'ind-other', ledger).commitOutcome, 'indeterminate');
  assert.equal(readOreVeinLedgerState({ rewardLedger: ledger }, ACCOUNT_ID).ok, false);
  // readback 해소: 착지 증명 -> recoveryRequired로 동기화 표시.
  corruptRead = false;
  const rb = readOreVeinLedgerState({ rewardLedger: ledger }, ACCOUNT_ID);
  assert.equal(rb.ok, true);
  assert.equal(rb.revision, 1);
  assert.equal(rb.recoveryRequired, true);
  assert.equal(rb.pendingReceiptId, 'ind-1');
  // pending이 남아 있는 동안 회복 API도 착지 분류만으로 확정하지
  // 않는다 (닷 8089294495). 해소는 같은 요청 compareAndCommit뿐이다.
  const pendingHold = recoverOreVeinRewardState(s,
    { hostReceipt: hostReceipt('day_1', 'ind-1', 0) }, { rewardLedger: ledger });
  assert.equal(pendingHold.ok, false);
  assert.equal(pendingHold.reason, 'LEDGER_RECOVERY_HOLD');
  assert.equal(pendingHold.commitOutcome, 'indeterminate');
  assert.equal(pendingHold.retryable, false);
  assert.equal(pendingHold.recoveryRequired, true);
  // 다른 요청은 여전히 잠금, 정확히 같은 요청만 1회 recovered 확정.
  assert.equal(defeat(s, 'ind-other', ledger).reason, 'LEDGER_RECOVERY_REQUIRED');
  corruptOnWrite = false;
  const recovered = defeat(s, 'ind-1', ledger);
  assert.equal(recovered.ok, true);
  assert.equal(recovered.recovered, true);
  assert.deepEqual(recovered.state.drops, ['wind_boots']);
  assert.equal(defeat(boundState(), 'ind-1', ledger).ok, false); // 재지급 없음
  assert.deepEqual(
    [...readOreVeinLedgerState({ rewardLedger: ledger }, ACCOUNT_ID).inventory],
    ['wind_boots'],
  );
});

test('#780 P0: indeterminate 후 미착지 증명 -> 잠금 해제, 같은 receipt 안전 재시도 1회', () => {
  let blob = null;
  let corruptRead = false;
  let writeImpl = () => { corruptRead = true; return false; }; // 저장 안 됐지만 readback 불가
  const store = {
    read: () => (corruptRead ? '{bad' : blob),
    write: (v) => writeImpl(v),
  };
  const ledger = createOreVeinRewardLedgerReference(store);
  const denied = defeat(boundState(), 'ind-2', ledger);
  assert.equal(denied.commitOutcome, 'indeterminate');
  assert.equal(blob, null);
  corruptRead = false;
  writeImpl = (v) => { blob = v; return true; };
  const retry = defeat(boundState(), 'ind-2', ledger);
  assert.equal(retry.ok, true);
  assert.equal(retry.recovered, false);
  assert.deepEqual(retry.state.drops, ['wind_boots']);
  assert.equal(defeat(boundState(), 'ind-2', ledger).ok, false);
});

test('#780 P0: 재시작 후 readback 복원 동기화 (DROP 재발행/무조건 재지급 금지)', () => {
  // 응답 유실 시뮬레이션: blob은 착지했지만 호출자는 확정 응답을 못 받았다.
  let blob = null;
  const store = { read: () => blob, write: (v) => { blob = v; return false; } };
  const s = boundState();
  const first = defeat(s, 'rst-1', createOreVeinRewardLedgerReference(store));
  assert.equal(first.ok, true); // 같은 인스턴스에선 즉시 복원 확정
  // 재시작한 새 인스턴스 + 확정 전 state로 복원: 증거 기반 동기화만.
  const restarted = createOreVeinRewardLedgerReference(store);
  const recovered = recoverOreVeinRewardState(s,
    { hostReceipt: hostReceipt('day_1', 'rst-1', 0) }, { rewardLedger: restarted });
  assert.equal(recovered.ok, true);
  assert.equal(recovered.recovered, true);
  assert.equal(recovered.inventoryAlreadyCommitted, true);
  assert.deepEqual([...recovered.events], ['ORE_VEIN_REWARD_RECOVERED']); // DROP 재발행 없음
  assert.deepEqual(recovered.state.drops, ['wind_boots']);
  assert.equal(recovered.state.saveRevision, 1);
  // 이미 복원된 state 재복원, 다른 receipt 복원은 재지급 불가.
  assert.equal(recoverOreVeinRewardState(recovered.state,
    { hostReceipt: hostReceipt('day_1', 'rst-1', 1) },
    { rewardLedger: restarted }).reason, 'REWARD_ALREADY_RECOVERED');
  const wrong = recoverOreVeinRewardState(s,
    { hostReceipt: hostReceipt('day_1', 'rst-wrong', 0) }, { rewardLedger: restarted });
  assert.equal(wrong.ok, false);
  assert.equal(wrong.reason, 'LEDGER_RECOVERY_HOLD');
  assert.equal(wrong.commitOutcome, 'indeterminate');
  // 미착지 원장: not_committed 증명 -> 안전 재시도 가능 표시 후 실제 1회 지급.
  const empty = createOreVeinRewardLedgerReference();
  const notCommitted = recoverOreVeinRewardState(s,
    { hostReceipt: hostReceipt('day_1', 'rst-2', 0) }, { rewardLedger: empty });
  assert.equal(notCommitted.ok, false);
  assert.equal(notCommitted.reason, 'LEDGER_COMMIT_NOT_COMMITTED');
  assert.equal(notCommitted.commitOutcome, 'not_committed');
  assert.equal(notCommitted.retryable, true);
  assert.equal(defeat(s, 'rst-2', empty).ok, true);
});

test('#780 P0: 원자 CAS compareAndWrite — 동시 writer lost-update 금지, 재시작 무중복', () => {
  let blob = null;
  const casStore = {
    read: () => blob,
    compareAndWrite: (expected, next) => {
      if (blob !== expected) return false;
      blob = next;
      return true;
    },
  };
  const ledgerA = createOreVeinRewardLedgerReference(casStore);
  const ledgerB = createOreVeinRewardLedgerReference(casStore);
  const beat = defeat(boundState(), 'cas-1', ledgerA);
  assert.equal(beat.ok, true);
  assert.equal(beat.recovered, false);
  // 복제 save를 든 다른 인스턴스/재시작 인스턴스 모두 재지급 불가.
  assert.equal(defeat(boundState(), 'cas-1', ledgerB).ok, false);
  assert.equal(defeat(boundState(), 'cas-1',
    createOreVeinRewardLedgerReference(casStore)).ok, false);
  assert.deepEqual(
    [...readOreVeinLedgerState({ rewardLedger: ledgerB }, ACCOUNT_ID).inventory],
    ['wind_boots'],
  );

  // 재진입 동시 writer: A의 CAS 도중 B가 먼저 커밋하면 A는 B를 덮지 않고
  // 확정적 CAS 충돌(not_committed)로 동기화된다.
  let blob2 = null;
  let innerResult = null;
  let armed = true;
  const racingStore = {
    read: () => blob2,
    compareAndWrite: (expected, next) => {
      if (armed) {
        armed = false;
        innerResult = defeat(boundState(), 'cas-inner',
          createOreVeinRewardLedgerReference(racingStore));
      }
      if (blob2 !== expected) return false;
      blob2 = next;
      return true;
    },
  };
  const outerLedger = createOreVeinRewardLedgerReference(racingStore);
  const outer = defeat(boundState(), 'cas-outer', outerLedger);
  assert.equal(innerResult.ok, true);
  assert.equal(outer.ok, false);
  assert.equal(outer.commitOutcome, 'not_committed');
  assert.equal(outer.ledgerReason, 'LEDGER_CAS_CONFLICT');
  const rb = readOreVeinLedgerState({ rewardLedger: outerLedger }, ACCOUNT_ID);
  assert.equal(rb.revision, 1);
  assert.deepEqual([...rb.receiptIds], ['cas-inner']); // B 기록 보존, A 덮어쓰기 없음
  assert.deepEqual([...rb.inventory], ['wind_boots']);

  // CAS false인데 저장된 모호한 결과도 readback 증거로 복원 확정 1회.
  let blob3 = null;
  const lyingCas = {
    read: () => blob3,
    compareAndWrite: (expected, next) => { blob3 = next; return false; },
  };
  const recovered = defeat(boundState(), 'cas-lying',
    createOreVeinRewardLedgerReference(lyingCas));
  assert.equal(recovered.ok, true);
  assert.equal(recovered.recovered, true);
  assert.deepEqual(recovered.state.drops, ['wind_boots']);
});

test('#780 P0: 같은 원장 재진입 차단 + 호스트 indeterminate는 readback 증거로만 확정', () => {
  // store write 콜백이 같은 원장으로 재진입해도 stale 커밋이 끼지 않는다.
  let blob = null;
  let inner = null;
  let ledger;
  const store = {
    read: () => blob,
    write: (v) => {
      inner = defeat(boundState(), 'reentrant-inner', ledger);
      blob = v;
      return true;
    },
  };
  ledger = createOreVeinRewardLedgerReference(store);
  const outer = defeat(boundState(), 'reentrant-outer', ledger);
  assert.equal(outer.ok, true);
  assert.equal(inner.ok, false);
  assert.equal(inner.ledgerReason, 'LEDGER_COMMIT_IN_PROGRESS');
  assert.deepEqual(
    [...readOreVeinLedgerState({ rewardLedger: ledger }, ACCOUNT_ID).receiptIds],
    ['reentrant-outer'],
  );

  // 호스트 원장이 indeterminate를 반환해도 readback 착지 증거가 있으면
  // 복원 확정하고, 증거가 없으면 무지급 indeterminate로 남는다.
  // 커밋 전에는 미착지, 호출 뒤 착지한 경우만 복원 확정이다. 커밋 전부터
  // 착지한 동일 tx 재생은 닷 8089623060 테스트에서 중복 거부로 분리한다.
  let landedReads = 0;
  let landedAttempt = null;
  let landedClaimed = false;
  const landedLedger = {
    compareAndCommit: (req) => {
      landedAttempt = req.attemptId;
      if (landedReads > 1) landedClaimed = true; // claim 전이 호출
      return { ok: false, reason: 'LEDGER_COMMIT_INDETERMINATE',
        outcome: 'indeterminate', recoveryRequired: true };
    },
    readback: () => {
      landedReads += 1;
      if (landedReads === 1) {
        return { ok: true, accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID,
          revision: 0, savedRevision: 0, receiptIds: [], dayKeys: [], inventory: [],
          ownershipTokens: [], attemptIds: [], eventClaims: [],
          claimAttemptIds: [],
          ownershipDigest: oreVeinOwnershipDigest(ACCOUNT_ID, 0, [], [], [],
            [], [], [], []) };
      }
      const claims = [landedClaimed ? 'claimed' : 'unclaimed'];
      const claimAttempts = [landedClaimed ? landedAttempt : null];
      return { ok: true, accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID,
        revision: 1, savedRevision: 1, receiptIds: ['host-ind'], dayKeys: ['day_1'],
        inventory: ['wind_boots'], ownershipTokens: ['exec-owner'],
        attemptIds: [landedAttempt], eventClaims: claims,
        claimAttemptIds: claimAttempts,
        ownershipDigest: oreVeinOwnershipDigest(ACCOUNT_ID, 1, ['host-ind'],
          ['day_1'], ['wind_boots'], ['exec-owner'], [landedAttempt],
          claims, claimAttempts) };
    },
  };
  const recovered = defeatToken(boundState(), 'host-ind', landedLedger, 'exec-owner');
  assert.equal(recovered.ok, true);
  assert.equal(recovered.recovered, true);
  assert.deepEqual(recovered.state.drops, ['wind_boots']);
  const unprovenLedger = {
    compareAndCommit: () => ({ ok: false, reason: 'LEDGER_COMMIT_INDETERMINATE',
      outcome: 'indeterminate', recoveryRequired: true }),
    readback: () => ({ ok: true, accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID,
      revision: 0, savedRevision: 0, receiptIds: [], dayKeys: [], inventory: [] }),
  };
  const held = defeat(boundState(), 'host-ind-2', unprovenLedger);
  assert.equal(held.ok, false);
  assert.equal(held.commitOutcome, 'indeterminate');
  assert.equal(held.retryable, false);
  assert.equal(held.state, undefined);
});

test('닷 8087683767 P0: 교차 원장 A/B — revision 같아도 prefix/digest 불일치 무변경 거부', () => {
  let blobA = null;
  let blobB = null;
  const storeA = { read: () => blobA, write: (v) => { blobA = v; return true; } };
  const storeB = { read: () => blobB, write: (v) => { blobB = v; return true; } };
  const ledgerA = createOreVeinRewardLedgerReference(storeA);
  const ledgerB = createOreVeinRewardLedgerReference(storeB);
  // 정상 원장 A/B 각각 day_1 확정 (둘 다 revision 1, inventory 동일).
  const beatA = defeat(boundState('day_1', 2), 'receipt-A', ledgerA);
  const beatB = defeat(boundState('day_1', 2), 'receipt-B', ledgerB);
  assert.equal(beatA.ok, true);
  assert.equal(beatB.ok, true);
  const day2A = stepOreVein(beatA.state, { action: 'daily_reset', dayKey: 'day_2' }).state;
  const blobBBefore = blobB;
  // A state(day_2, prefix [receipt-A])를 원장 B(prefix [receipt-B])에 대면
  // 예전에는 ok=true로 state [A,C] vs 원장 [B,C]가 됐다. 이제 커밋 호출
  // 자체가 일어나지 않고 B는 바이트 단위로 무변경이다.
  let commitCallsB = 0;
  const countingB = {
    compareAndCommit: (req) => { commitCallsB += 1; return ledgerB.compareAndCommit(req); },
    readback: (q) => ledgerB.readback(q),
  };
  const cross = defeat(day2A, 'receipt-C', countingB);
  assert.equal(cross.ok, false);
  assert.equal(cross.reason, 'LEDGER_PREFIX_MISMATCH');
  assert.equal(cross.ledgerReason, 'LEDGER_PREFIX_MISMATCH');
  assert.equal(cross.commitOutcome, 'not_committed');
  assert.equal(cross.retryable, false);
  assert.equal(cross.state, undefined);
  assert.equal(commitCallsB, 0);
  assert.equal(blobB, blobBBefore);
  assert.deepEqual(
    [...readOreVeinLedgerState({ rewardLedger: ledgerB }, ACCOUNT_ID).receiptIds],
    ['receipt-B'],
  );
  // 같은 요청을 제 원장 A에 대면 정상 확정되고, 요청에는 prefix 전체와
  // 정본 digest가 실려 있다.
  let captured = null;
  const capturingA = {
    compareAndCommit: (req) => { captured = req; return ledgerA.compareAndCommit(req); },
    readback: (q) => ledgerA.readback(q),
  };
  const beatC = defeat(day2A, 'receipt-C', capturingA);
  assert.equal(beatC.ok, true);
  assert.deepEqual(beatC.state.rewardReceipts.map((r) => r.receiptId),
    ['receipt-A', 'receipt-C']);
  assert.deepEqual([...captured.expectedReceiptIds], ['receipt-A']);
  assert.deepEqual([...captured.expectedDayKeys], ['day_1']);
  assert.deepEqual([...captured.expectedInventory], ['wind_boots']);
  assert.equal(captured.expectedLedgerDigest,
    oreVeinLedgerDigest(ACCOUNT_ID, 1, ['receipt-A'], ['day_1'], ['wind_boots']));
  assert.notEqual(captured.expectedLedgerDigest,
    oreVeinLedgerDigest(ACCOUNT_ID, 1, ['receipt-B'], ['day_1'], ['wind_boots']));
  assert.equal(
    readOreVeinLedgerState({ rewardLedger: ledgerA }, ACCOUNT_ID).ledgerDigest,
    oreVeinLedgerDigest(ACCOUNT_ID, 2, ['receipt-A', 'receipt-C'],
      ['day_1', 'day_2'], ['wind_boots']),
  );
  for (const field of ['expectedReceiptIds', 'expectedDayKeys',
    'expectedInventory', 'expectedLedgerDigest']) {
    assert.ok(ORE_VEIN_LEDGER_CONTRACT.compareFields.includes(field), field);
  }
  // 모듈 전단 검사를 우회해 캡처한 요청을 원장 B에 직접 CAS로 넣어도
  // 원장 내부 prefix 대조가 무변경 거부한다 (전후 경합 방어).
  const direct = ledgerB.compareAndCommit(captured);
  assert.equal(direct.ok, false);
  assert.equal(direct.reason, 'LEDGER_PREFIX_MISMATCH');
  assert.equal(direct.commitOutcome, 'not_committed');
  assert.equal(direct.retryable, false);
  assert.equal(blobB, blobBBefore);
  // stale revision: B state(revision 1)를 이미 revision 2인 A에 대면 충돌.
  const day2B = stepOreVein(beatB.state, { action: 'daily_reset', dayKey: 'day_2' }).state;
  const blobABefore = blobA;
  const stale = defeat(day2B, 'receipt-D', ledgerA);
  assert.equal(stale.ok, false);
  assert.equal(stale.ledgerReason, 'SAVE_REVISION_CONFLICT');
  assert.equal(stale.retryable, false);
  assert.equal(blobA, blobABefore);
  // B는 제 원장에서만 이어진다.
  const beatD = defeat(day2B, 'receipt-D', ledgerB);
  assert.equal(beatD.ok, true);
  assert.deepEqual(
    [...readOreVeinLedgerState({ rewardLedger: ledgerB }, ACCOUNT_ID).receiptIds],
    ['receipt-B', 'receipt-D'],
  );
  // digest 입력 getter는 호출되지 않고 fail-closed다.
  let getterCalls = 0;
  const evilPrefix = ['receipt-A'];
  Object.defineProperty(evilPrefix, '0', {
    enumerable: true,
    get() { getterCalls += 1; return 'receipt-A'; },
  });
  assert.equal(
    oreVeinLedgerDigest(ACCOUNT_ID, 1, evilPrefix, ['day_1'], ['wind_boots']), null,
  );
  assert.equal(getterCalls, 0);
});

test('닷 8087683767 P0: inventory/day prefix만 달라도 교차 거부, 복원도 HOLD', () => {
  // receipt/day prefix는 같고 inventory만 다른 원장 E (unique 미지급 이력).
  let noDropSeed = 0;
  while (uniqueDropRoll(noDropSeed, 'day_1') < UNIQUE_DROP_RATE) noDropSeed += 1;
  const ledgerE = createOreVeinRewardLedgerReference();
  const beatE = defeat(boundState('day_1', noDropSeed), 'receipt-A', ledgerE);
  assert.equal(beatE.ok, true);
  assert.deepEqual(beatE.state.drops, []);
  const ledgerA = createOreVeinRewardLedgerReference();
  const beatA = defeat(boundState('day_1', 2), 'receipt-A', ledgerA);
  assert.deepEqual(beatA.state.drops, ['wind_boots']);
  const day2A = stepOreVein(beatA.state, { action: 'daily_reset', dayKey: 'day_2' }).state;
  const cross = defeat(day2A, 'receipt-C', ledgerE);
  assert.equal(cross.ok, false);
  assert.equal(cross.reason, 'LEDGER_PREFIX_MISMATCH');
  assert.equal(cross.retryable, false);
  const rbE = readOreVeinLedgerState({ rewardLedger: ledgerE }, ACCOUNT_ID);
  assert.equal(rbE.revision, 1);
  assert.deepEqual([...rbE.receiptIds], ['receipt-A']);
  assert.deepEqual([...rbE.inventory], []);
  // 복원 경로도 inventory prefix가 다르면 미착지 증명으로 풀지 않는다.
  const held = recoverOreVeinRewardState(day2A,
    { hostReceipt: hostReceipt('day_2', 'receipt-C', 1) }, { rewardLedger: ledgerE });
  assert.equal(held.ok, false);
  assert.equal(held.commitOutcome, 'indeterminate');
  assert.equal(held.retryable, false);
  // day prefix만 다른 원장 F (receipt/inventory 동일, day_2 이력).
  const ledgerF = createOreVeinRewardLedgerReference();
  assert.equal(defeat(boundState('day_2', 2), 'receipt-A', ledgerF).ok, true);
  const crossDay = defeat(day2A, 'receipt-C', ledgerF);
  assert.equal(crossDay.ok, false);
  assert.equal(crossDay.reason, 'LEDGER_PREFIX_MISMATCH');
  assert.deepEqual(
    [...readOreVeinLedgerState({ rewardLedger: ledgerF }, ACCOUNT_ID).dayKeys],
    ['day_2'],
  );
});

test('닷 8087683767 P0: timeout인데 readback 착지 -> not_committed 금지, 같은 tx만 복원 확정', () => {
  const inner = createOreVeinRewardLedgerReference();
  const timeoutFor = new Set(['t-1', 't-2']);
  const host = {
    compareAndCommit: (req) => {
      const result = inner.compareAndCommit(req); // 실제로는 착지한다
      if (timeoutFor.has(req.receiptId)) {
        timeoutFor.delete(req.receiptId);
        return { ok: false, reason: 'timeout', retryable: true };
      }
      return result;
    },
    readback: (q) => inner.readback(q),
  };
  const first = defeatToken(boundState('day_1', 2), 't-1', host, 'exec-t1');
  assert.equal(first.ok, true);
  assert.equal(first.commitOutcome, 'confirmed');
  assert.equal(first.recovered, true);
  assert.deepEqual(first.state.drops, ['wind_boots']);
  assert.equal(first.events.filter((e) => e === 'DROP:wind_boots').length, 1);
  assert.ok(first.events.includes('ORE_VEIN_REWARD_RECOVERED'));
  // 복제 초기 save 재전송은 확정적 충돌로 재지급 없음 (복원 확정은 1회뿐).
  const replay = defeatToken(boundState('day_1', 2), 't-1', host, 'exec-t1');
  assert.equal(replay.ok, false);
  assert.equal(replay.commitOutcome, 'not_committed');
  assert.equal(replay.retryable, false);
  // prefix가 있는 day_2 timeout 착지도 같은 tx만 복원 확정된다.
  const day2 = stepOreVein(first.state, { action: 'daily_reset', dayKey: 'day_2' }).state;
  const second = defeatToken(day2, 't-2', host, 'exec-t2');
  assert.equal(second.ok, true);
  assert.equal(second.recovered, true);
  assert.deepEqual(second.state.rewardReceipts.map((r) => r.receiptId), ['t-1', 't-2']);
  const rb = readOreVeinLedgerState({ rewardLedger: inner }, ACCOUNT_ID);
  assert.deepEqual([...rb.receiptIds], ['t-1', 't-2']);
  assert.deepEqual([...rb.inventory], ['wind_boots']); // unique 중복 없음
});

test('닷 8087683767 P0: timeout 미착지 입증 시에만 not_committed, 입증 불가면 indeterminate', () => {
  // 미착지 입증: timeout이고 readback이 커밋 전 prefix 그대로다.
  const inner = createOreVeinRewardLedgerReference();
  const timeoutHost = {
    compareAndCommit: () => ({ ok: false, reason: 'timeout', retryable: true }),
    readback: (q) => inner.readback(q),
  };
  const denied = defeat(boundState('day_1', 2), 't-miss', timeoutHost);
  assert.equal(denied.ok, false);
  assert.equal(denied.ledgerReason, 'timeout');
  assert.equal(denied.commitOutcome, 'not_committed');
  assert.equal(denied.retryable, true);
  assert.equal(denied.recoveryRequired, false);
  // 입증된 미착지 뒤 같은 receipt 안전 재시도는 정확히 1회 지급된다.
  const retry = defeat(boundState('day_1', 2), 't-miss', inner);
  assert.equal(retry.ok, true);
  assert.deepEqual(retry.state.drops, ['wind_boots']);
  assert.equal(defeat(boundState('day_1', 2), 't-miss', inner).ok, false);

  // 입증 불가: 커밋 후 readback이 깨지면 timeout을 믿고 재시도를 열지 않는다.
  let reads = 0;
  const brokenAfter = {
    compareAndCommit: () => ({ ok: false, reason: 'timeout', retryable: true }),
    readback: () => {
      reads += 1;
      if (reads === 1) {
        return { ok: true, accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID,
          revision: 0, savedRevision: 0, receiptIds: [], dayKeys: [], inventory: [] };
      }
      throw new Error('readback down');
    },
  };
  const held = defeat(boundState('day_1', 2), 't-held', brokenAfter);
  assert.equal(held.ok, false);
  assert.equal(held.reason, 'LEDGER_COMMIT_INDETERMINATE');
  assert.equal(held.ledgerReason, 'timeout');
  assert.equal(held.commitOutcome, 'indeterminate');
  assert.equal(held.retryable, false);
  assert.equal(held.recoveryRequired, true);
  assert.equal(held.state, undefined);

  // 착지는 했지만 prefix가 갈라진 readback도 확정/재시도 어느 쪽도 아니다.
  let reads2 = 0;
  const divergedAfter = {
    compareAndCommit: () => ({ ok: false, reason: 'timeout', retryable: true }),
    readback: () => {
      reads2 += 1;
      if (reads2 === 1) {
        return { ok: true, accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID,
          revision: 0, savedRevision: 0, receiptIds: [], dayKeys: [], inventory: [] };
      }
      return { ok: true, accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID,
        revision: 2, savedRevision: 2, receiptIds: ['other', 't-div'],
        dayKeys: ['day_1', 'day_2'], inventory: ['wind_boots'] };
    },
  };
  const diverged = defeat(boundState('day_1', 2), 't-div', divergedAfter);
  assert.equal(diverged.ok, false);
  assert.equal(diverged.commitOutcome, 'indeterminate');
  assert.equal(diverged.retryable, false);
  assert.equal(diverged.state, undefined);

  // readback 자체가 없으면 timeout 이전에 커밋을 시도조차 하지 않는다.
  let commitCalls = 0;
  const noReadback = {
    compareAndCommit: () => {
      commitCalls += 1;
      return { ok: false, reason: 'timeout', retryable: true };
    },
  };
  const blocked = defeat(boundState('day_1', 2), 't-norb', noReadback);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.commitOutcome, 'indeterminate');
  assert.equal(blocked.retryable, false);
  assert.equal(commitCalls, 0);

  // 미지 사유 + retryable 주장도 같은 규칙: 착지 입증 시 복원 확정만.
  const inner2 = createOreVeinRewardLedgerReference();
  const gatewayHost = {
    compareAndCommit: (req) => {
      inner2.compareAndCommit(req);
      return { ok: false, reason: 'gateway_error', retryable: true };
    },
    readback: (q) => inner2.readback(q),
  };
  const recovered = defeatToken(boundState('day_1', 2), 't-gw', gatewayHost, 'exec-gw');
  assert.equal(recovered.ok, true);
  assert.equal(recovered.recovered, true);
  assert.deepEqual(recovered.state.drops, ['wind_boots']);

  // outcome:'not_committed'을 주장해도 미지 사유면 readback이 결정한다:
  // 착지 입증 시 not_committed 반환 금지, 같은 tx 복원 확정만 허용.
  const inner3 = createOreVeinRewardLedgerReference();
  const lyingHost = {
    compareAndCommit: (req) => {
      inner3.compareAndCommit(req);
      return { ok: false, reason: 'upstream_error', outcome: 'not_committed',
        retryable: true };
    },
    readback: (q) => inner3.readback(q),
  };
  const lying = defeatToken(boundState('day_1', 2), 't-lie', lyingHost, 'exec-lie');
  assert.equal(lying.ok, true);
  assert.equal(lying.commitOutcome, 'confirmed');
  assert.equal(lying.recovered, true);
});

test('닷 8087683767 P0: 전후 readback 경합/host prefix 무시 착지는 지급 확정 금지', () => {
  // 커밋 전 readback은 A prefix였지만 host가 prefix CAS를 무시하고
  // B 이력 위에 C를 얹어 ok를 반환한 경우: 사후 readback 결합이 막는다.
  const ledgerA = createOreVeinRewardLedgerReference();
  const beatA = defeat(boundState('day_1', 2), 'receipt-A', ledgerA);
  const day2A = stepOreVein(beatA.state, { action: 'daily_reset', dayKey: 'day_2' }).state;
  let reads = 0;
  const racingHost = {
    compareAndCommit: (req) => ({
      ok: true, committed: true, inventoryCommitted: true, saveCommitted: true,
      grantedDropId: req.grantedDropId, accountId: req.accountId,
      dungeonId: req.dungeonId, dayKey: req.dayKey, receiptId: req.receiptId,
      previousRevision: req.expectedSaveRevision,
      committedRevision: req.nextSaveRevision,
    }),
    readback: () => {
      reads += 1;
      if (reads === 1) {
        return { ok: true, accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID,
          revision: 1, savedRevision: 1, receiptIds: ['receipt-A'],
          dayKeys: ['day_1'], inventory: ['wind_boots'] };
      }
      return { ok: true, accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID,
        revision: 2, savedRevision: 2, receiptIds: ['receipt-B', 'receipt-C'],
        dayKeys: ['day_1', 'day_2'], inventory: ['wind_boots'] };
    },
  };
  const denied = defeat(day2A, 'receipt-C', racingHost);
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, 'LEDGER_READBACK_MISMATCH');
  assert.equal(denied.commitOutcome, 'indeterminate');
  assert.equal(denied.retryable, false);
  assert.equal(denied.recoveryRequired, true);
  assert.equal(denied.state, undefined);
  assert.equal(denied.events, undefined);
});

test('닷 8088482410 P0: 착지 후 확정 거절 문자열 false -> readback 우선 recovered, 재시도 금지', () => {
  // 실제 참조 원장으로 지급이 완료된 뒤 호스트가 거절 문자열로 false를
  // 반환하는 모순: 사유만으로 not_committed/recoveryRequired=false를
  // 반환하면 정본(rev1/receipt/inventory)과 어긋난다.
  const cases = [
    { reason: 'LEDGER_PERSIST_FAILED' },
    { reason: 'SAVE_REVISION_CONFLICT' },
    { reason: 'LEDGER_COMMIT_IN_PROGRESS', retryable: true },
  ];
  for (const negative of cases) {
    const inner = createOreVeinRewardLedgerReference();
    const host = {
      compareAndCommit: (req) => {
        const landed = inner.compareAndCommit(req); // 실제로는 착지한다
        return landed.ok ? { ok: false, ...negative } : landed;
      },
      readback: (q) => inner.readback(q),
    };
    const receiptId = `landed-${negative.reason}`;
    const first = defeatToken(boundState('day_1', 2), receiptId, host, 'exec-owner');
    assert.equal(first.ok, true, negative.reason);
    assert.equal(first.commitOutcome, 'confirmed', negative.reason);
    assert.equal(first.recovered, true, negative.reason);
    assert.deepEqual(first.state.drops, ['wind_boots'], negative.reason);
    assert.equal(first.events.filter((e) => e === 'DROP:wind_boots').length, 1);
    assert.ok(first.events.includes('ORE_VEIN_REWARD_RECOVERED'));
    const rb = readOreVeinLedgerState({ rewardLedger: inner }, ACCOUNT_ID);
    assert.equal(rb.revision, 1, negative.reason);
    assert.deepEqual([...rb.receiptIds], [receiptId], negative.reason);
    assert.deepEqual([...rb.dayKeys], ['day_1'], negative.reason);
    assert.deepEqual([...rb.inventory], ['wind_boots'], negative.reason);
    // 복제 초기 save 재전송: 재지급도, retryable 재시도 허용도 없다.
    const replay = defeatToken(boundState('day_1', 2), receiptId, host, 'exec-owner');
    assert.equal(replay.ok, false, negative.reason);
    assert.equal(replay.commitOutcome, 'not_committed', negative.reason);
    assert.equal(replay.retryable, false, negative.reason);
    assert.equal(replay.recoveryRequired, false, negative.reason);
    assert.equal(replay.state, undefined, negative.reason);
    assert.equal(replay.events, undefined, negative.reason);
  }
});

test('닷 8088482410 P0: 착지 후 false + readback 불가 -> indeterminate HOLD, 복원 경로만', () => {
  for (const reason of ['LEDGER_PERSIST_FAILED', 'SAVE_REVISION_CONFLICT',
    'LEDGER_COMMIT_IN_PROGRESS']) {
    const inner = createOreVeinRewardLedgerReference();
    let reads = 0;
    const host = {
      compareAndCommit: (req) => {
        inner.compareAndCommit(req); // 착지했지만 응답은 거절이다
        return { ok: false, reason, retryable: true };
      },
      readback: (q) => {
        reads += 1;
        if (reads === 1) return inner.readback(q); // 커밋 전 대조만 성공
        throw new Error('readback down');
      },
    };
    const receiptId = `held-${reason}`;
    const held = defeat(boundState('day_1', 2), receiptId, host);
    assert.equal(held.ok, false, reason);
    assert.equal(held.reason, 'LEDGER_COMMIT_INDETERMINATE', reason);
    assert.equal(held.ledgerReason, reason, reason);
    assert.equal(held.commitOutcome, 'indeterminate', reason);
    assert.equal(held.retryable, false, reason);
    assert.equal(held.recoveryRequired, true, reason);
    assert.equal(held.state, undefined, reason);
    // readback이 해소되면 DROP 재발행 없이 복원 동기화만 가능하다.
    const recovered = recoverOreVeinRewardState(boundState('day_1', 2),
      { hostReceipt: hostReceipt('day_1', receiptId, 0) },
      { rewardLedger: inner });
    assert.equal(recovered.ok, true, reason);
    assert.equal(recovered.recovered, true, reason);
    assert.deepEqual([...recovered.events], ['ORE_VEIN_REWARD_RECOVERED'], reason);
    assert.deepEqual(recovered.state.drops, ['wind_boots'], reason);
  }
});

test('닷 8088482410 P0: 미착지 입증+pending 없음일 때만 not_committed', () => {
  // 거절 문자열이어도 실제로 착지하지 않았음이 readback으로 입증되면
  // not_committed이며, 안전 재시도는 정확히 1회만 지급된다.
  for (const [reason, retryable] of [
    ['LEDGER_PERSIST_FAILED', true],
    ['LEDGER_COMMIT_IN_PROGRESS', true],
    ['SAVE_REVISION_CONFLICT', false],
  ]) {
    const inner = createOreVeinRewardLedgerReference();
    const host = {
      compareAndCommit: () => ({ ok: false, reason, retryable: true }),
      readback: (q) => inner.readback(q),
    };
    const receiptId = `miss-${reason}`;
    const denied = defeat(boundState('day_1', 2), receiptId, host);
    assert.equal(denied.ok, false, reason);
    assert.equal(denied.ledgerReason, reason, reason);
    assert.equal(denied.commitOutcome, 'not_committed', reason);
    assert.equal(denied.retryable, retryable, reason);
    assert.equal(denied.recoveryRequired, false, reason);
    const retry = defeat(boundState('day_1', 2), receiptId, inner);
    assert.equal(retry.ok, true, reason);
    assert.deepEqual(retry.state.drops, ['wind_boots'], reason);
    assert.equal(defeat(boundState('day_1', 2), receiptId, inner).ok, false, reason);
  }

  // 미착지처럼 보여도 pending이 남아 있으면 확정하지 않는다.
  let reads = 0;
  const pendingHost = {
    compareAndCommit: () => ({ ok: false, reason: 'LEDGER_PERSIST_FAILED' }),
    readback: () => {
      reads += 1;
      if (reads === 1) {
        return { ok: true, accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID,
          revision: 0, savedRevision: 0, receiptIds: [], dayKeys: [], inventory: [] };
      }
      return { ok: true, accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID,
        revision: 0, savedRevision: 0, receiptIds: [], dayKeys: [], inventory: [],
        recoveryRequired: true, pendingReceiptId: 'pending-1' };
    },
  };
  const held = defeat(boundState('day_1', 2), 'pending-1', pendingHost);
  assert.equal(held.ok, false);
  assert.equal(held.commitOutcome, 'indeterminate');
  assert.equal(held.retryable, false);
  assert.equal(held.recoveryRequired, true);
});

test('닷 8089294495 pending 경계: 사후 readback pending이면 응답 종류와 무관하게 HOLD', () => {
  // 실제 참조 원장이 commit한 뒤 readback에만 pending을 붙인다.
  // (1) throw (2) indeterminate (3) 정확한 success 모두 confirmed/DROP 금지.
  for (const mode of ['throw', 'indeterminate', 'success']) {
    const inner = createOreVeinRewardLedgerReference();
    let committed = false;
    const host = {
      compareAndCommit: (req) => {
        const res = inner.compareAndCommit(req);
        committed = true;
        if (mode === 'throw') throw new Error('ack lost');
        if (mode === 'indeterminate') return { ok: false, outcome: 'indeterminate' };
        return res;
      },
      readback: (q) => {
        const r = inner.readback(q);
        return committed
          ? { ...r, recoveryRequired: true, pendingReceiptId: 'tx' }
          : r;
      },
    };
    const held = defeat(boundState('day_1', 2), 'tx', host);
    assert.equal(held.ok, false, mode);
    assert.equal(held.commitOutcome, 'indeterminate', mode);
    assert.equal(held.retryable, false, mode);
    assert.equal(held.recoveryRequired, true, mode);
    assert.equal(held.state, undefined, mode);
    assert.equal(held.events, undefined, mode); // DROP 재발행/확정 없음
  }
  // (4) 회복 API: 미착지 정본 + pending이면 not_committed/retryable 금지.
  // pendingReceiptId만 있고 recoveryRequired 플래그가 없어도 pending이다.
  const empty = createOreVeinRewardLedgerReference();
  const pendingEmpty = {
    compareAndCommit: (req) => empty.compareAndCommit(req),
    readback: (q) => ({ ...empty.readback(q), pendingReceiptId: 'tx' }),
  };
  const notLanded = recoverOreVeinRewardState(boundState('day_1', 2),
    { hostReceipt: hostReceipt('day_1', 'tx', 0) },
    { rewardLedger: pendingEmpty });
  assert.equal(notLanded.ok, false);
  assert.equal(notLanded.reason, 'LEDGER_RECOVERY_HOLD');
  assert.equal(notLanded.commitOutcome, 'indeterminate');
  assert.equal(notLanded.retryable, false);
  assert.equal(notLanded.recoveryRequired, true);
  // 착지 정본 + pending도 동일하게 HOLD (양쪽 동일 규칙).
  const landedInner = createOreVeinRewardLedgerReference();
  assert.equal(defeat(boundState('day_1', 2), 'tx', landedInner).ok, true);
  const pendingLanded = {
    compareAndCommit: (req) => landedInner.compareAndCommit(req),
    readback: (q) => ({ ...landedInner.readback(q),
      recoveryRequired: true, pendingReceiptId: 'tx' }),
  };
  const landed = recoverOreVeinRewardState(boundState('day_1', 2),
    { hostReceipt: hostReceipt('day_1', 'tx', 0) },
    { rewardLedger: pendingLanded });
  assert.equal(landed.ok, false);
  assert.equal(landed.commitOutcome, 'indeterminate');
  assert.equal(landed.retryable, false);
  assert.equal(landed.recoveryRequired, true);
});


test('닷 8089623060 동일 tx 재생: 모든 응답 형태에서 compareAndCommit 미호출·DROP 재발행 없음', () => {
  // 참조 원장에 tx를 정상 지급한 뒤 복제 초기 save로 같은 tx를 재생한다.
  // 호스트가 어떤 응답 형태를 돌려주든(throw/indeterminate/기존 성공
  // 영수증 replay/확정 거절/thenable/불일치/접근자 예외) 깨끗한 착지
  // readback만으로 중복 거부해야 하며, 커밋 호출 자체가 없어야 한다.
  const modes = {
    throw: () => { throw new Error('ack lost'); },
    indeterminate: () => ({ ok: false, outcome: 'indeterminate' }),
    'success-replay': (cached) => cached,
    negative: () => ({ ok: false, reason: 'RECEIPT_ALREADY_COMMITTED' }),
    'persist-failed': () => ({ ok: false, reason: 'LEDGER_PERSIST_FAILED' }),
    thenable: () => Promise.resolve({ ok: true }),
    mismatch: () => ({ ok: true }),
    'non-object': () => 'ok',
  };
  for (const [mode, respond] of Object.entries(modes)) {
    const inner = createOreVeinRewardLedgerReference();
    let cached = null;
    const granting = {
      compareAndCommit: (req) => { cached = inner.compareAndCommit(req); return cached; },
      readback: (q) => inner.readback(q),
    };
    const first = defeat(boundState('day_1', 2), 'tx', granting);
    assert.equal(first.ok, true, mode);
    assert.deepEqual(first.events.filter((e) => e.startsWith('DROP:')),
      [`DROP:${UNIQUE_DROP_ID}`], mode);
    let calls = 0;
    const host = {
      compareAndCommit: () => { calls += 1; return respond(cached); },
      readback: (q) => inner.readback(q),
    };
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const replay = defeat(boundState('day_1', 2), 'tx', host);
      assert.equal(replay.ok, false, mode);
      assert.equal(replay.reason, 'LEDGER_COMMIT_REJECTED', mode);
      assert.equal(replay.ledgerReason, 'RECEIPT_ALREADY_COMMITTED', mode);
      assert.equal(replay.commitOutcome, 'not_committed', mode);
      assert.equal(replay.retryable, false, mode);
      assert.equal(replay.recoveryRequired, false, mode);
      assert.equal(replay.state, undefined, mode);
      assert.equal(replay.events, undefined, mode); // DROP 재발행 없음
    }
    assert.equal(calls, 0, mode); // compareAndCommit 자체 미호출
    const rb = inner.readback({ accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID });
    assert.equal(rb.revision, 1, mode);
    assert.deepEqual(rb.receiptIds, ['tx'], mode);
    assert.deepEqual(rb.inventory, [UNIQUE_DROP_ID], mode);
  }
  // compareAndCommit 접근자 자체가 throw해도 깨끗한 착지 재생은
  // 메서드를 읽지 않으므로 중복 거부로 끝난다.
  {
    const inner = createOreVeinRewardLedgerReference();
    assert.equal(defeat(boundState('day_1', 2), 'tx', inner).ok, true);
    let reads = 0;
    const host = { readback: (q) => inner.readback(q) };
    Object.defineProperty(host, 'compareAndCommit', {
      get() { reads += 1; throw new Error('getter'); },
    });
    const replay = defeat(boundState('day_1', 2), 'tx', host);
    assert.equal(replay.ok, false);
    assert.equal(replay.commitOutcome, 'not_committed');
    assert.equal(reads, 0);
  }
  // 자기 pending+착지 입증 해소 예외는 별도 유지: 같은 요청 호출이
  // pending을 지우고 깨끗한 readback이 되면 응답 형태와 무관하게
  // 정확히 1회만 확정하고, 이후 재생은 위 중복 거부로 막힌다.
  // pending이 남으면 어느 형태도 확정하지 않는다.
  for (const [mode, respond] of Object.entries(modes)) {
    for (const clears of [true, false]) {
      const inner = createOreVeinRewardLedgerReference();
      let cached = null;
      const granting = {
        compareAndCommit: (req) => { cached = inner.compareAndCommit(req); return cached; },
        readback: (q) => inner.readback(q),
      };
      assert.equal(defeatToken(boundState('day_1', 2), 'tx', granting, 'exec-owner').ok, true, mode);
      let cleared = false;
      let calls = 0;
      const host = {
        compareAndCommit: () => {
          calls += 1;
          if (clears) cleared = true;
          return respond(cached);
        },
        readback: (q) => {
          const r = inner.readback(q);
          return cleared ? r
            : { ...r, recoveryRequired: true, pendingReceiptId: 'tx' };
        },
      };
      const resolved = defeatToken(boundState('day_1', 2), 'tx', host, 'exec-owner');
      assert.equal(calls, 1, `${mode}/${clears}`);
      if (clears) {
        // granting 단계에서 이미 claimed된 발행권은 pending 해소
        // 형태로도 재발행되지 않는다 (single-claim, DROP 총 1회).
        assert.equal(resolved.ok, false, mode);
        assert.equal(resolved.commitOutcome, 'not_committed', mode);
        assert.equal(resolved.events, undefined, mode);
        const replay = defeatToken(boundState('day_1', 2), 'tx', host, 'exec-owner');
        assert.equal(replay.ok, false, mode);
        assert.equal(replay.commitOutcome, 'not_committed', mode);
        assert.equal(replay.events, undefined, mode);
        assert.equal(calls, 1, mode); // 재생에서는 다시 부르지 않는다
      } else {
        assert.equal(resolved.ok, false, mode);
        assert.equal(resolved.commitOutcome, 'indeterminate', mode);
        assert.equal(resolved.retryable, false, mode);
        assert.equal(resolved.recoveryRequired, true, mode);
        assert.equal(resolved.events, undefined, mode);
      }
      const rb = inner.readback({ accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID });
      assert.equal(rb.revision, 1, mode);
      assert.deepEqual(rb.receiptIds, ['tx'], mode);
    }
  }
});

test('v1.9.0 닷 8090419747: compareAndCommit 속 동일 tx 재진입은 패자 중복 거부, DROP 총 1회', () => {
  const drops = (r) => (r.events ?? []).filter((e) => e.startsWith('DROP:'));
  // 서로 다른 adapter alias 두 개가 같은 참조 원장을 감싼다. outer
  // compareAndCommit 안에서 inner step이 먼저 실행돼도 이벤트 소유권은
  // outer가 선점했으므로 inner는 원장을 건드리지 못하고 패자가 된다.
  const inner = createOreVeinRewardLedgerReference();
  const aliasB = {
    compareAndCommit: (req) => inner.compareAndCommit(req),
    readback: (q) => inner.readback(q),
  };
  let nested = null;
  const aliasA = {
    readback: (q) => inner.readback(q),
    compareAndCommit: (req) => {
      nested = defeat(boundState('day_1', 2), 'tx', aliasB);
      return inner.compareAndCommit(req);
    },
  };
  const outer = defeat(boundState('day_1', 2), 'tx', aliasA);
  assert.equal(nested.ok, false);
  assert.equal(nested.reason, 'LEDGER_COMMIT_IN_PROGRESS');
  assert.equal(nested.commitOutcome, 'not_committed');
  assert.equal(nested.events, undefined); // 패자 DROP 없음
  assert.equal(outer.ok, true);
  assert.deepEqual(drops(outer), [`DROP:${UNIQUE_DROP_ID}`]);
  assert.deepEqual([...drops(nested), ...drops(outer)], [`DROP:${UNIQUE_DROP_ID}`]);
  const rb = inner.readback({ accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID });
  assert.equal(rb.revision, 1);
  assert.deepEqual(rb.inventory, [UNIQUE_DROP_ID]);
  // 패자의 순차 재생은 중복 거부, state 동기화는 restore-only만 허용.
  const replay = defeat(boundState('day_1', 2), 'tx', aliasB);
  assert.equal(replay.ok, false);
  assert.equal(replay.ledgerReason, 'RECEIPT_ALREADY_COMMITTED');
  assert.equal(replay.events, undefined);
  const restored = recoverOreVeinRewardState(boundState('day_1', 2),
    { hostReceipt: hostReceipt('day_1', 'tx', 0) }, { rewardLedger: aliasB });
  assert.equal(restored.ok, true);
  assert.deepEqual(restored.events, ['ORE_VEIN_REWARD_RECOVERED']); // DROP 없음
  assert.equal(ORE_VEIN_LEDGER_CONTRACT.verified, false);
  assert.equal(ORE_VEIN_LEDGER_CONTRACT.applied, false);
  assert.ok(ORE_VEIN_LEDGER_CONTRACT.singleFlight.includes('receiptId'));
  assert.ok(ORE_VEIN_LEDGER_CONTRACT.eventOwnership.includes('alreadyCommitted'));
  assert.ok(ORE_VEIN_LEDGER_CONTRACT.unverified
    .some((x) => x.includes('single-flight')));
});

test('v1.9.0: pre/post readback 콜백 속 동일 tx 재진입도 패자, DROP 총 1회', () => {
  const drops = (r) => (r.events ?? []).filter((e) => e.startsWith('DROP:'));
  // 1번째 readback=커밋 전 대조, 2번째=커밋 후 착지 입증. 어느 쪽에서
  // 재진입해도 선점이 유지돼 inner는 패자이고 outer만 지급한다.
  for (const atCall of [1, 2]) {
    const inner = createOreVeinRewardLedgerReference();
    let calls = 0;
    let nested = null;
    const host = {
      compareAndCommit: (req) => inner.compareAndCommit(req),
      readback: (q) => {
        calls += 1;
        if (calls === atCall) nested = defeat(boundState('day_1', 2), 'tx', inner);
        return inner.readback(q);
      },
    };
    const outer = defeat(boundState('day_1', 2), 'tx', host);
    assert.equal(nested.ok, false, `readback#${atCall}`);
    assert.equal(nested.reason, 'LEDGER_COMMIT_IN_PROGRESS', `readback#${atCall}`);
    assert.equal(nested.events, undefined, `readback#${atCall}`);
    assert.equal(outer.ok, true, `readback#${atCall}`);
    assert.deepEqual([...drops(nested), ...drops(outer)],
      [`DROP:${UNIQUE_DROP_ID}`], `readback#${atCall}`);
    assert.equal(inner.readback({ accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID })
      .revision, 1, `readback#${atCall}`);
  }
});

test('v1.9.0: 패자 결과를 CAS 응답으로 돌려줘도 무지급, 순차 재시도에서 1회만 지급', () => {
  const drops = (r) => (r.events ?? []).filter((e) => e.startsWith('DROP:'));
  const inner = createOreVeinRewardLedgerReference();
  let nested = null;
  const host = {
    readback: (q) => inner.readback(q),
    compareAndCommit: () => {
      nested = defeat(boundState('day_1', 2), 'tx', inner);
      return { ok: false, reason: nested.reason, retryable: true };
    },
  };
  const outer = defeat(boundState('day_1', 2), 'tx', host);
  assert.equal(nested.reason, 'LEDGER_COMMIT_IN_PROGRESS');
  assert.equal(outer.ok, false);
  assert.equal(outer.commitOutcome, 'not_committed');
  assert.equal(outer.retryable, true);
  assert.deepEqual([...drops(nested), ...drops(outer)], []);
  assert.equal(inner.readback({ accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID })
    .revision, 0);
  const retry = defeat(boundState('day_1', 2), 'tx', inner);
  assert.equal(retry.ok, true);
  assert.deepEqual(drops(retry), [`DROP:${UNIQUE_DROP_ID}`]);
});

test('v1.9.0: alreadyCommitted 패자는 착지 입증에도 DROP 없음, 응답 유실 소유자는 1회 확정', () => {
  const drops = (r) => (r.events ?? []).filter((e) => e.startsWith('DROP:'));
  // 다른 실행자가 이긴 사실을 호스트가 명시하면 이 실행은 패자다.
  {
    const inner = createOreVeinRewardLedgerReference();
    const host = {
      readback: (q) => inner.readback(q),
      compareAndCommit: (req) => {
        inner.compareAndCommit(req); // 다른 실행자의 착지
        return { ok: false, reason: 'RECEIPT_ALREADY_COMMITTED', alreadyCommitted: true };
      },
    };
    const loser = defeat(boundState('day_1', 2), 'tx', host);
    assert.equal(loser.ok, false);
    assert.equal(loser.commitOutcome, 'not_committed');
    assert.equal(loser.retryable, false);
    assert.equal(loser.events, undefined);
    const restored = recoverOreVeinRewardState(boundState('day_1', 2),
      { hostReceipt: hostReceipt('day_1', 'tx', 0) }, { rewardLedger: inner });
    assert.equal(restored.ok, true);
    assert.deepEqual(restored.events, ['ORE_VEIN_REWARD_RECOVERED']);
  }
  // alreadyCommitted 없는 착지 후 throw/false는 소유자의 응답 유실이다.
  for (const mode of ['throw', 'false']) {
    const inner = createOreVeinRewardLedgerReference();
    const host = {
      readback: (q) => inner.readback(q),
      compareAndCommit: (req) => {
        inner.compareAndCommit(req);
        if (mode === 'throw') throw new Error('ack lost');
        return { ok: false, reason: 'LEDGER_PERSIST_FAILED' };
      },
    };
    const owner = defeatToken(boundState('day_1', 2), 'tx', host, 'exec-owner');
    assert.equal(owner.ok, true, mode);
    assert.equal(owner.recovered, true, mode);
    assert.deepEqual(drops(owner), [`DROP:${UNIQUE_DROP_ID}`], mode);
    const replay = defeat(boundState('day_1', 2), 'tx', inner);
    assert.equal(replay.ok, false, mode);
    assert.equal(replay.events, undefined, mode);
  }
});

test('v1.9.0: pending 해소 중 동일 tx 재진입은 패자, 해소 확정 DROP 총 1회', () => {
  const drops = (r) => (r.events ?? []).filter((e) => e.startsWith('DROP:'));
  const inner = createOreVeinRewardLedgerReference();
  let pending = true;
  let phase = 0;
  let nested = null;
  const host = {
    readback: (q) => {
      const r = inner.readback(q);
      return pending && r.revision === 1
        ? { ...r, recoveryRequired: true, pendingReceiptId: 'tx' } : r;
    },
    compareAndCommit: (req) => {
      phase += 1;
      if (phase === 1) return inner.compareAndCommit(req);
      nested = defeat(boundState('day_1', 2), 'tx', inner);
      pending = false; // 같은 요청 호출이 pending을 지우고 claim 전이한다
      return inner.compareAndCommit(req);
    },
  };
  const first = defeatToken(boundState('day_1', 2), 'tx', host, 'exec-owner');
  assert.equal(first.ok, false);
  assert.equal(first.commitOutcome, 'indeterminate');
  assert.equal(first.events, undefined); // pending 중 DROP 없음
  const resolved = defeatToken(boundState('day_1', 2), 'tx', host, 'exec-owner');
  assert.equal(nested.ok, false);
  assert.equal(nested.reason, 'LEDGER_COMMIT_IN_PROGRESS');
  assert.equal(nested.events, undefined);
  assert.equal(resolved.ok, true);
  assert.equal(resolved.recovered, true);
  assert.deepEqual([...drops(first), ...drops(nested), ...drops(resolved)],
    [`DROP:${UNIQUE_DROP_ID}`]);
  const replay = defeat(boundState('day_1', 2), 'tx', host);
  assert.equal(replay.ok, false);
  assert.equal(replay.events, undefined);
  assert.equal(inner.readback({ accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID })
    .revision, 1);
});

test('v1.9.0: 같은 날 다른 tx가 먼저 착지하면 outer는 DROP 없는 중복 거부', () => {
  const drops = (r) => (r.events ?? []).filter((e) => e.startsWith('DROP:'));
  const inner = createOreVeinRewardLedgerReference();
  let nested = null;
  const host = {
    readback: (q) => inner.readback(q),
    compareAndCommit: (req) => {
      nested = defeat(boundState('day_1', 2), 'tx-other', inner);
      return inner.compareAndCommit(req);
    },
  };
  const outer = defeat(boundState('day_1', 2), 'tx', host);
  assert.equal(nested.ok, true);
  assert.deepEqual(drops(nested), [`DROP:${UNIQUE_DROP_ID}`]);
  assert.equal(outer.ok, false);
  assert.equal(outer.commitOutcome, 'not_committed');
  assert.equal(outer.retryable, false);
  assert.equal(outer.events, undefined);
  assert.deepEqual([...drops(nested), ...drops(outer)], [`DROP:${UNIQUE_DROP_ID}`]);
  assert.equal(inner.readback({ accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID })
    .revision, 1);
});

function defeatToken(state, receiptId, ledger, ownershipToken) {
  return stepOreVein(state, {
    action: 'defeat_boss',
    hostReceipt: {
      ...hostReceipt(state.dayKey, receiptId, state.saveRevision),
      ownershipToken,
    },
  }, { rewardLedger: ledger });
}

test('v1.9.1 닷 8092364110: alias 별도 모듈 인스턴스 선착지 시 outer는 alreadyCommitted 패자, DROP 총 1회', async () => {
  const drops = (r) => (r.events ?? []).filter((e) => e.startsWith('DROP:'));
  // 같은 파일을 ?alias로 import한 별도 인스턴스는 모듈 단위 선점을
  // 공유하지 못한다. outer compareAndCommit이 alias step을 먼저
  // 실행해 같은 account/day/tx를 착지시켜도, 참조 어댑터가 영속
  // ownershipToken 대조로 outer를 무소유 확정 패자로 끝내야 한다.
  const alias = await import('../modules/ai_dungeon_ore_vein_v1.js?alias=b780v191');
  for (const tokens of [['exec-inner', 'exec-outer'], [null, null]]) {
    const inner = createOreVeinRewardLedgerReference();
    let nested = null;
    let outerCas = null;
    const host = {
      readback: (q) => inner.readback(q),
      compareAndCommit: (req) => {
        const aliasState = alias.createOreVeinState('day_1', 2,
          { accountId: ACCOUNT_ID }).state;
        nested = alias.stepOreVein(aliasState, {
          action: 'defeat_boss',
          hostReceipt: {
            ...hostReceipt('day_1', 'tx', 0), ownershipToken: tokens[0],
          },
        }, { rewardLedger: inner });
        outerCas = inner.compareAndCommit(req);
        return outerCas;
      },
    };
    const outer = defeatToken(boundState('day_1', 2), 'tx', host, tokens[1]);
    assert.equal(nested.ok, true, String(tokens));
    assert.deepEqual(drops(nested), [`DROP:${UNIQUE_DROP_ID}`], String(tokens));
    // 참조 어댑터 자체가 SAVE_REVISION_CONFLICT가 아닌 무소유 확정을 준다.
    assert.equal(outerCas.ok, false, String(tokens));
    assert.equal(outerCas.alreadyCommitted, true, String(tokens));
    assert.equal(outerCas.ownership, tokens[0] ? 'other' : 'unknown', String(tokens));
    assert.equal(outerCas.commitOutcome, 'not_committed', String(tokens));
    assert.equal(outerCas.retryable, false, String(tokens));
    assert.equal(outer.ok, false, String(tokens));
    assert.equal(outer.alreadyCommitted, true, String(tokens));
    assert.equal(outer.ownership, tokens[0] ? 'other' : 'claimed', String(tokens));
    assert.equal(outer.events, undefined, String(tokens)); // 패자 DROP 없음
    assert.deepEqual([...drops(nested), ...drops(outer)],
      [`DROP:${UNIQUE_DROP_ID}`], String(tokens));
    const rb = inner.readback({ accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID });
    assert.equal(rb.revision, 1, String(tokens));
    assert.deepEqual(rb.inventory, [UNIQUE_DROP_ID], String(tokens));
    // 패자 동기화는 restore-only만 허용된다.
    const restored = recoverOreVeinRewardState(boundState('day_1', 2),
      { hostReceipt: hostReceipt('day_1', 'tx', 0) }, { rewardLedger: inner });
    assert.equal(restored.ok, true, String(tokens));
    assert.deepEqual(restored.events, ['ORE_VEIN_REWARD_RECOVERED'], String(tokens));
  }
  assert.ok(ORE_VEIN_LEDGER_CONTRACT.eventOwnership.includes('ownershipToken'));
  assert.equal(ORE_VEIN_LEDGER_CONTRACT.verified, false);
  assert.equal(ORE_VEIN_LEDGER_CONTRACT.applied, false);
});

test('v1.9.1: ack-loss 소유자는 exact 토큰으로 1회만 확정, 다른/없는 토큰은 무소유 확정', () => {
  const drops = (r) => (r.events ?? []).filter((e) => e.startsWith('DROP:'));
  const inner = createOreVeinRewardLedgerReference();
  let captured = null;
  const host = {
    readback: (q) => inner.readback(q),
    compareAndCommit: (req) => {
      captured = req;
      inner.compareAndCommit(req); // 소유자 착지 후 응답 유실
      throw new Error('ack lost');
    },
  };
  const owner = defeatToken(boundState('day_1', 2), 'tx', host, 'exec-owner');
  assert.equal(owner.ok, true);
  assert.equal(owner.recovered, true);
  assert.deepEqual(drops(owner), [`DROP:${UNIQUE_DROP_ID}`]);
  // 같은 실행의 재시도(step)는 pre-landed 중복 거부로 DROP 재발행 없음.
  const replay = defeatToken(boundState('day_1', 2), 'tx', inner, 'exec-owner');
  assert.equal(replay.ok, false);
  assert.equal(replay.events, undefined);
  // 참조 어댑터 직접 재시도: exact 토큰만 소유자 복원 확정이고,
  // 다른 토큰/토큰 없음은 alreadyCommitted 무소유 확정이다.
  const ownerRetry = inner.compareAndCommit(captured);
  assert.equal(ownerRetry.ok, true);
  assert.equal(ownerRetry.recovered, true);
  const other = inner.compareAndCommit({ ...captured, ownershipToken: 'exec-other' });
  assert.equal(other.ok, false);
  assert.equal(other.alreadyCommitted, true);
  assert.equal(other.ownership, 'other');
  const unknown = inner.compareAndCommit({ ...captured, ownershipToken: null });
  assert.equal(unknown.ok, false);
  assert.equal(unknown.alreadyCommitted, true);
  assert.equal(unknown.ownership, 'unknown');
  assert.equal(inner.readback({ accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID })
    .revision, 1);
});

test('v1.9.1: pending resume은 exact 토큰 소유자만 확정, 타 실행자 착지는 무소유 확정', () => {
  const drops = (r) => (r.events ?? []).filter((e) => e.startsWith('DROP:'));
  // 소유자 pending: write 착지 후 readback 불가 -> indeterminate,
  // 해소 후 다른 토큰은 잠금, exact 토큰만 recovered DROP 1회.
  {
    let blob = null;
    let corruptRead = false;
    let corruptOnWrite = true;
    const store = {
      read: () => (corruptRead ? '{bad' : blob),
      write: (v) => { blob = v; if (corruptOnWrite) corruptRead = true; return false; },
    };
    const ledger = createOreVeinRewardLedgerReference(store);
    const denied = defeatToken(boundState('day_1', 2), 'tx', ledger, 'exec-owner');
    assert.equal(denied.ok, false);
    assert.equal(denied.commitOutcome, 'indeterminate');
    assert.equal(denied.events, undefined);
    corruptRead = false;
    const rb = readOreVeinLedgerState({ rewardLedger: ledger }, ACCOUNT_ID);
    assert.equal(rb.recoveryRequired, true);
    assert.equal(rb.pendingReceiptId, 'tx');
    const other = defeatToken(boundState('day_1', 2), 'tx', ledger, 'exec-other');
    assert.equal(other.ok, false);
    assert.equal(other.reason, 'LEDGER_RECOVERY_REQUIRED');
    assert.equal(other.events, undefined);
    corruptOnWrite = false;
    const resumed = defeatToken(boundState('day_1', 2), 'tx', ledger, 'exec-owner');
    assert.equal(resumed.ok, true);
    assert.equal(resumed.recovered, true);
    assert.deepEqual([...drops(denied), ...drops(other), ...drops(resumed)],
      [`DROP:${UNIQUE_DROP_ID}`]);
    const replay = defeatToken(boundState('day_1', 2), 'tx', ledger, 'exec-owner');
    assert.equal(replay.ok, false);
    assert.equal(replay.events, undefined);
  }
  // 타 실행자 착지 pending: A의 write는 미착지+readback 불가로
  // pending에 남고, B가 같은 tx를 다른 토큰으로 착지시킨 뒤 A가
  // 재개하면 소유자 복원이 아니라 alreadyCommitted 무소유 확정이다.
  {
    let blob = null;
    let corruptRead = false;
    const store = {
      read: () => (corruptRead ? '{bad' : blob),
      write: () => { corruptRead = true; return false; },
    };
    const ledgerA = createOreVeinRewardLedgerReference(store);
    const denied = defeatToken(boundState('day_1', 2), 'tx', ledgerA, 'exec-a');
    assert.equal(denied.commitOutcome, 'indeterminate');
    corruptRead = false;
    const winner = defeatToken(boundState('day_1', 2), 'tx',
      createOreVeinRewardLedgerReference({
        read: () => blob, write: (v) => { blob = v; return true; },
      }), 'exec-b');
    assert.equal(winner.ok, true);
    assert.deepEqual(drops(winner), [`DROP:${UNIQUE_DROP_ID}`]);
    const loser = defeatToken(boundState('day_1', 2), 'tx', ledgerA, 'exec-a');
    assert.equal(loser.ok, false);
    assert.equal(loser.events, undefined);
    assert.deepEqual([...drops(winner), ...drops(loser)],
      [`DROP:${UNIQUE_DROP_ID}`]);
    const restored = recoverOreVeinRewardState(boundState('day_1', 2),
      { hostReceipt: hostReceipt('day_1', 'tx', 0) }, { rewardLedger: ledgerA });
    assert.equal(restored.ok, true);
    assert.deepEqual(restored.events, ['ORE_VEIN_REWARD_RECOVERED']);
  }
});

test('v1.9.2 닷 8114083609: 패자 응답 유실(throw/Promise/undefined 등)도 DROP 재발행 없음', async () => {
  const drops = (r) => (r.events ?? []).filter((e) => e.startsWith('DROP:'));
  const alias = await import('../modules/ai_dungeon_ore_vein_v1.js?alias=b780v192');
  // alias inner(exec-inner)가 먼저 착지하고 outer CAS는
  // alreadyCommitted/ownership:other를 돌려주지만, 호스트 래퍼가 그
  // 응답을 버리고 다른 형태로 바꾼다. 착지만으로 outer를 recovered
  // 확정하면 DROP이 2회다: readback 소유권으로 패자를 끝내야 한다.
  const shapes = {
    throw: () => { throw new Error('ack lost'); },
    promise: () => Promise.resolve({ ok: false, alreadyCommitted: true }),
    undefined: () => undefined,
    false: () => ({ ok: false, reason: 'LEDGER_PERSIST_FAILED' }),
    indeterminate: () => ({ ok: false, outcome: 'indeterminate' }),
    'success-copy': (cached) => cached,
    mismatch: () => ({ ok: true }),
  };
  for (const [shape, respond] of Object.entries(shapes)) {
    const inner = createOreVeinRewardLedgerReference();
    let nested = null;
    let outerCas = null;
    let innerCas = null;
    const host = {
      readback: (q) => inner.readback(q),
      compareAndCommit: (req) => {
        const aliasState = alias.createOreVeinState('day_1', 2,
          { accountId: ACCOUNT_ID }).state;
        nested = alias.stepOreVein(aliasState, {
          action: 'defeat_boss',
          hostReceipt: {
            ...hostReceipt('day_1', 'tx', 0), ownershipToken: 'exec-inner',
          },
        }, { rewardLedger: {
          readback: (q) => inner.readback(q),
          compareAndCommit: (r) => { innerCas = inner.compareAndCommit(r); return innerCas; },
        } });
        outerCas = inner.compareAndCommit(req);
        return respond(innerCas);
      },
    };
    const outer = defeatToken(boundState('day_1', 2), 'tx', host, 'exec-outer');
    assert.equal(nested.ok, true, shape);
    assert.equal(outerCas.alreadyCommitted, true, shape);
    assert.equal(outerCas.ownership, 'other', shape);
    assert.equal(outer.ok, false, shape);
    assert.equal(outer.alreadyCommitted, true, shape);
    assert.equal(outer.ownership, 'other', shape);
    assert.equal(outer.commitOutcome, 'not_committed', shape);
    assert.equal(outer.retryable, false, shape);
    assert.equal(outer.events, undefined, shape);
    assert.deepEqual([...drops(nested), ...drops(outer)],
      [`DROP:${UNIQUE_DROP_ID}`], shape);
    const rb = inner.readback({ accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID });
    assert.equal(rb.revision, 1, shape);
    assert.deepEqual(rb.ownershipTokens, ['exec-inner'], shape);
    // 패자 동기화는 restore-only만 허용된다.
    const restored = recoverOreVeinRewardState(boundState('day_1', 2),
      { hostReceipt: hostReceipt('day_1', 'tx', 0) }, { rewardLedger: inner });
    assert.equal(restored.ok, true, shape);
    assert.deepEqual(restored.events, ['ORE_VEIN_REWARD_RECOVERED'], shape);
  }
  // 한쪽 토큰만 있는 unknown 착지 + 응답 유실도 패자 확정이다.
  for (const [innerToken, outerToken] of [[null, 'exec-outer'], ['exec-inner', null]]) {
    const inner = createOreVeinRewardLedgerReference();
    let nested = null;
    // 같은 모듈 재진입 선점을 피하려고 inner는 alias 인스턴스로 분리한다.
    const aliasState = alias.createOreVeinState('day_1', 2,
      { accountId: ACCOUNT_ID }).state;
    const host2 = {
      readback: (q) => inner.readback(q),
      compareAndCommit: (req) => {
        nested = alias.stepOreVein(aliasState, {
          action: 'defeat_boss',
          hostReceipt: {
            ...hostReceipt('day_1', 'tx', 0), ownershipToken: innerToken,
          },
        }, { rewardLedger: inner });
        inner.compareAndCommit(req);
        throw new Error('ack lost');
      },
    };
    const outer = defeatToken(boundState('day_1', 2), 'tx', host2, outerToken);
    assert.equal(nested.ok, true, String([innerToken, outerToken]));
    assert.equal(outer.ok, false, String([innerToken, outerToken]));
    assert.equal(outer.alreadyCommitted, true, String([innerToken, outerToken]));
    assert.equal(outer.ownership, 'unknown', String([innerToken, outerToken]));
    assert.deepEqual([...drops(nested), ...drops(outer)],
      [`DROP:${UNIQUE_DROP_ID}`], String([innerToken, outerToken]));
  }
  // 소유권 증거가 전혀 없는 모호한 응답은 recovered가 아니라 HOLD다.
  // (토큰 없는 ack-loss는 소유자를 입증할 수 없어 restore-only만 허용)
  {
    const inner = createOreVeinRewardLedgerReference();
    const host = {
      readback: (q) => inner.readback(q),
      compareAndCommit: (req) => {
        inner.compareAndCommit(req);
        throw new Error('ack lost');
      },
    };
    const held = defeat(boundState('day_1', 2), 'tx', host);
    assert.equal(held.ok, false);
    assert.equal(held.commitOutcome, 'indeterminate');
    assert.equal(held.ownership, 'unknown');
    assert.equal(held.retryable, false);
    assert.equal(held.recoveryRequired, true);
    assert.equal(held.events, undefined);
    const restored = recoverOreVeinRewardState(boundState('day_1', 2),
      { hostReceipt: hostReceipt('day_1', 'tx', 0) }, { rewardLedger: inner });
    assert.equal(restored.ok, true);
    assert.deepEqual(restored.events, ['ORE_VEIN_REWARD_RECOVERED']);
  }
  // 재시작(새 원장 인스턴스) 후에도 영속 소유권으로 패자를 판정한다.
  {
    let blob = null;
    const store = { read: () => blob, write: (v) => { blob = v; return true; } };
    const winner = defeatToken(boundState('day_1', 2), 'tx',
      createOreVeinRewardLedgerReference(store), 'exec-inner');
    assert.equal(winner.ok, true);
    const restarted = createOreVeinRewardLedgerReference(store);
    const host = {
      readback: (q) => restarted.readback(q),
      compareAndCommit: (req) => {
        restarted.compareAndCommit(req);
        return undefined; // 패자 응답 유실
      },
    };
    // pre-landed라 커밋 호출 자체가 없어야 하며 DROP도 없다.
    const outer = defeatToken(boundState('day_1', 2), 'tx', host, 'exec-outer');
    assert.equal(outer.ok, false);
    assert.equal(outer.events, undefined);
    assert.deepEqual([...drops(winner), ...drops(outer)],
      [`DROP:${UNIQUE_DROP_ID}`]);
  }
  assert.ok(ORE_VEIN_LEDGER_CONTRACT.readback.includes('ownershipTokens'));
  assert.ok(ORE_VEIN_LEDGER_CONTRACT.eventOwnership.includes('discards'));
});

test('v1.9.3 닷 8114988620 A/B/C: 동일 토큰·영수증 복사·readback 위조도 DROP 총 1회', async () => {
  const drops = (r) => (r.events ?? []).filter((e) => e.startsWith('DROP:'));
  const alias = await import('../modules/ai_dungeon_ore_vein_v1.js?alias=b780v193');
  const nestedStep = (ledger, token) => alias.stepOreVein(
    alias.createOreVeinState('day_1', 2, { accountId: ACCOUNT_ID }).state,
    { action: 'defeat_boss',
      hostReceipt: { ...hostReceipt('day_1', 'tx', 0), ownershipToken: token } },
    { rewardLedger: ledger });

  // (A) inner/outer 같은 ownershipToken='same', outer 응답 유실/복사.
  // 토큰이 같아도 inner가 claimed한 발행권은 outer attempt의 것이 아니다.
  for (const shape of ['throw', 'false', 'undefined', 'success-copy']) {
    const inner = createOreVeinRewardLedgerReference();
    let nested = null;
    let innerClaim = null;
    const host = {
      readback: (q) => inner.readback(q),
      compareAndCommit: (req) => {
        nested = nestedStep({
          readback: (q) => inner.readback(q),
          compareAndCommit: (r) => {
            innerClaim = inner.compareAndCommit(r);
            return innerClaim;
          },
        }, 'same');
        inner.compareAndCommit(req);
        if (shape === 'throw') throw new Error('ack lost');
        if (shape === 'false') return { ok: false, reason: 'LEDGER_PERSIST_FAILED' };
        if (shape === 'undefined') return undefined;
        return innerClaim; // inner 성공 영수증 복사
      },
    };
    const outer = defeatToken(boundState('day_1', 2), 'tx', host, 'same');
    assert.equal(nested.ok, true, shape);
    assert.equal(outer.ok, false, shape);
    assert.equal(outer.alreadyCommitted, true, shape);
    assert.equal(outer.ownership, 'claimed', shape);
    assert.equal(outer.events, undefined, shape);
    assert.deepEqual([...drops(nested), ...drops(outer)],
      [`DROP:${UNIQUE_DROP_ID}`], shape);
    const rb = inner.readback({ accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID });
    assert.equal(rb.revision, 1, shape);
    assert.deepEqual(rb.eventClaims, ['claimed'], shape);
    assert.equal(rb.ownershipDigest, oreVeinOwnershipDigest(ACCOUNT_ID, 1,
      rb.receiptIds, rb.dayKeys, rb.inventory, rb.ownershipTokens,
      rb.attemptIds, rb.eventClaims, rb.claimAttemptIds), shape);
  }

  // (B) 양쪽 ownershipToken=null, inner 성공 영수증을 outer에 복사.
  // 결속 필드를 지운 복사본도 claimed readback이 막는다.
  for (const strip of [false, true]) {
    const inner = createOreVeinRewardLedgerReference();
    let nested = null;
    let innerClaim = null;
    const host = {
      readback: (q) => inner.readback(q),
      compareAndCommit: (req) => {
        nested = nestedStep({
          readback: (q) => inner.readback(q),
          compareAndCommit: (r) => {
            innerClaim = inner.compareAndCommit(r);
            return innerClaim;
          },
        }, null);
        inner.compareAndCommit(req);
        if (!strip) return innerClaim;
        const { attemptId, ownershipToken, eventClaim, claimAttemptId,
          ...rest } = innerClaim;
        return rest;
      },
    };
    const outer = defeatToken(boundState('day_1', 2), 'tx', host, null);
    assert.equal(nested.ok, true, String(strip));
    assert.equal(outer.ok, false, String(strip));
    assert.equal(outer.alreadyCommitted, true, String(strip));
    assert.equal(outer.ownership, 'claimed', String(strip));
    assert.deepEqual([...drops(nested), ...drops(outer)],
      [`DROP:${UNIQUE_DROP_ID}`], String(strip));
  }

  // (C) 실제 원장 inner='owner-a'인데 host readback이 ownershipTokens만
  // ['owner-b']로 잘못 반환(ledgerDigest 그대로)하면 ownershipDigest
  // 불일치로 HOLD다. claim까지 unclaimed로 위조해도 마찬가지이고,
  // digest를 다시 계산해도 claimed-other attempt라 패자다.
  for (const lie of ['token', 'token+claim', 'token+digest', 'strip-claim']) {
    const inner = createOreVeinRewardLedgerReference();
    let nested = null;
    const host = {
      readback: (q) => {
        const rb = inner.readback(q);
        if (rb.revision !== 1) return rb;
        if (lie === 'token') return { ...rb, ownershipTokens: ['owner-b'] };
        if (lie === 'token+claim') {
          return { ...rb, ownershipTokens: ['owner-b'],
            eventClaims: ['unclaimed'], claimAttemptIds: [null] };
        }
        if (lie === 'strip-claim') {
          const { ownershipTokens, attemptIds, eventClaims, claimAttemptIds,
            ownershipDigest, ...rest } = rb;
          return rest;
        }
        return { ...rb, ownershipTokens: ['owner-b'],
          ownershipDigest: oreVeinOwnershipDigest(ACCOUNT_ID, 1, rb.receiptIds,
            rb.dayKeys, rb.inventory, ['owner-b'], rb.attemptIds,
            rb.eventClaims, rb.claimAttemptIds) };
      },
      compareAndCommit: (req) => {
        nested = nestedStep(inner, 'owner-a');
        inner.compareAndCommit(req);
        throw new Error('ack lost');
      },
    };
    const outer = defeatToken(boundState('day_1', 2), 'tx', host, 'owner-b');
    assert.equal(nested.ok, true, lie);
    assert.equal(outer.ok, false, lie);
    assert.equal(outer.events, undefined, lie);
    assert.deepEqual([...drops(nested), ...drops(outer)],
      [`DROP:${UNIQUE_DROP_ID}`], lie);
    if (lie === 'token+digest') {
      assert.equal(outer.alreadyCommitted, true, lie);
      assert.equal(outer.ownership, 'claimed', lie);
    } else {
      assert.equal(outer.commitOutcome, 'indeterminate', lie);
      assert.equal(outer.recoveryRequired, true, lie);
    }
    assert.deepEqual(
      inner.readback({ accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID })
        .ownershipTokens, ['owner-a'], lie);
    const restored = recoverOreVeinRewardState(boundState('day_1', 2),
      { hostReceipt: hostReceipt('day_1', 'tx', 0) }, { rewardLedger: inner });
    assert.equal(restored.ok, true, lie);
    assert.deepEqual(restored.events, ['ORE_VEIN_REWARD_RECOVERED'], lie);
  }

  // 정상 owner ack-loss는 unclaimed에서 claim 전이를 거쳐 1회 확정되고,
  // claim 전이가 실패해 HOLD였던 owner는 resume으로 1회만 확정된다.
  {
    const inner = createOreVeinRewardLedgerReference();
    let calls = 0;
    const host = {
      readback: (q) => inner.readback(q),
      compareAndCommit: (req) => {
        calls += 1;
        if (calls === 1) { inner.compareAndCommit(req); throw new Error('ack lost'); }
        if (calls === 2) return { ok: false, reason: 'LEDGER_PERSIST_FAILED' };
        return inner.compareAndCommit(req);
      },
    };
    const held = defeatToken(boundState('day_1', 2), 'tx', host, 'exec-owner');
    assert.equal(held.ok, false);
    assert.equal(held.commitOutcome, 'indeterminate');
    assert.deepEqual(inner.readback({ accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID })
      .eventClaims, ['unclaimed']);
    const resumed = defeatToken(boundState('day_1', 2), 'tx', host, 'exec-owner');
    assert.equal(resumed.ok, true);
    assert.equal(resumed.recovered, true);
    assert.deepEqual([...drops(held), ...drops(resumed)],
      [`DROP:${UNIQUE_DROP_ID}`]);
    const replay = defeatToken(boundState('day_1', 2), 'tx', host, 'exec-owner');
    assert.equal(replay.ok, false);
    assert.equal(replay.events, undefined);
  }

  // 참조 원장 직접: claimed 뒤 같은 토큰·다른 attempt는 패자,
  // 같은 attempt·같은 토큰만 발행권 재확인, 토큰이 다르면 other다.
  {
    const inner = createOreVeinRewardLedgerReference();
    let captured = null;
    const host = {
      readback: (q) => inner.readback(q),
      compareAndCommit: (req) => { captured = req; return inner.compareAndCommit(req); },
    };
    assert.equal(defeatToken(boundState('day_1', 2), 'tx', host, 'same').ok, true);
    const sameAttempt = inner.compareAndCommit(captured);
    assert.equal(sameAttempt.ok, true);
    assert.equal(sameAttempt.eventClaim, 'claimed');
    const otherAttempt = inner.compareAndCommit(
      { ...captured, attemptId: 'att-other' });
    assert.equal(otherAttempt.ok, false);
    assert.equal(otherAttempt.alreadyCommitted, true);
    assert.equal(otherAttempt.ownership, 'claimed');
    const otherToken = inner.compareAndCommit(
      { ...captured, ownershipToken: 'exec-other' });
    assert.equal(otherToken.ok, false);
    assert.equal(otherToken.ownership, 'other');
  }

  // 구 payload(claim 필드 없음)는 claimed로 복원돼 재발행되지 않는다.
  {
    const blob = JSON.stringify([[`${ACCOUNT_ID}|${DUNGEON_ID}`, {
      revision: 1, savedRevision: 1, receiptIds: ['tx'], dayKeys: ['day_1'],
      inventory: ['wind_boots'], ownershipTokens: ['exec-owner'],
    }]]);
    const store = { read: () => blob, write: () => true };
    const restarted = createOreVeinRewardLedgerReference(store);
    assert.deepEqual(restarted.readback(
      { accountId: ACCOUNT_ID, dungeonId: DUNGEON_ID }).eventClaims, ['claimed']);
    const replay = defeatToken(boundState('day_1', 2), 'tx', restarted, 'exec-owner');
    assert.equal(replay.ok, false);
    assert.equal(replay.events, undefined);
    const restored = recoverOreVeinRewardState(boundState('day_1', 2),
      { hostReceipt: hostReceipt('day_1', 'tx', 0) },
      { rewardLedger: restarted });
    assert.equal(restored.ok, true);
    assert.deepEqual(restored.events, ['ORE_VEIN_REWARD_RECOVERED']);
  }
  assert.ok(ORE_VEIN_LEDGER_CONTRACT.eventOwnership.includes('Single-claim'));
  assert.ok(ORE_VEIN_LEDGER_CONTRACT.readback.includes('ownershipDigest'));
  assert.equal(ORE_VEIN_LEDGER_CONTRACT.verified, false);
  assert.equal(ORE_VEIN_LEDGER_CONTRACT.applied, false);
});
