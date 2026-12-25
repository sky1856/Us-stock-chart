import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION,
  VERIFIED,
  APPLIED,
  MAX_COMPLETED_NIGHT_IDS,
  MAX_PROCESSED_RECEIPT_IDS,
  isNightWindow,
  canonicalNightIdFor,
  createNightHeraldState,
  stepNightHerald,
} from '../modules/ai_night_herald_event_v1.js';

// 조각 1개 = 고유 fragmentUid + receiptId (+ sessionId, nightId 일치) 필수.
function delivery(nightId, n, overrides = {}) {
  return {
    fragmentUid: `frag_${nightId}_${n}`,
    sessionId: 'session_1',
    receiptId: `receipt_${nightId}_${n}`,
    nightId,
    ...overrides,
  };
}

function deliver(state, hour, nightId, n, overrides) {
  return stepNightHerald(state, {
    hour,
    nightId,
    deliverFragment: delivery(nightId, n, overrides),
  });
}

function completeNight(state, nightId, startHour = 20.0) {
  let s = state;
  let r;
  for (let n = 1; n <= 3; n += 1) {
    r = deliver(s, startHour + n - 1, nightId, n);
    assert.equal(r.ok, true, `delivery ${n} of ${nightId}: ${r.reason}`);
    s = r.state;
  }
  return r;
}

test('Version 1.1.0 and verified/applied are explicitly false everywhere', () => {
  assert.equal(VERSION, '1.1.0');
  assert.equal(VERIFIED, false);
  assert.equal(APPLIED, false);
  const created = createNightHeraldState(6101);
  assert.equal(created.version, '1.1.0');
  assert.equal(created.verified, false);
  assert.equal(created.applied, false);
  const stepped = stepNightHerald(created.state, { hour: 20.0, nightId: 'n1' });
  assert.equal(stepped.verified, false);
  assert.equal(stepped.applied, false);
  const failed = stepNightHerald(created.state, { hour: 99, nightId: 'n1' });
  assert.equal(failed.ok, false);
  assert.equal(failed.verified, false);
  assert.equal(failed.applied, false);
});

test('Night window covers 19:30~06:00 and excludes daytime', () => {
  assert.equal(isNightWindow(19.5), true);
  assert.equal(isNightWindow(23.9), true);
  assert.equal(isNightWindow(5.99), true);
  assert.equal(isNightWindow(6.0), false);
  assert.equal(isNightWindow(12.0), false);
});

test('Delivers 3 distinct decree fragments once per night and vanishes at dawn', () => {
  const s = createNightHeraldState(6101).state;
  const r1 = stepNightHerald(s, {
    hour: 20.0,
    nightId: 'n1',
    preferredSpotId: 'watchtower_alcove',
    deliverFragment: delivery('n1', 1),
  });
  assert.equal(r1.ok, true);
  assert.equal(r1.state.fsm, 'WaitingFragment');
  assert.equal(r1.state.activeSpotId, 'watchtower_alcove');
  assert.equal(r1.state.decreeStage, 1);
  assert.equal(r1.state.currentNightId, 'n1');
  const r2 = deliver(r1.state, 21.0, 'n1', 2);
  assert.equal(r2.state.decreeStage, 2);
  const r3 = deliver(r2.state, 22.0, 'n1', 3);
  assert.equal(r3.state.fsm, 'Completed');
  assert.ok(r3.events.includes('HERALD_DECREE_COMPLETE:n1'));
  assert.deepEqual(r3.state.completedNightIds, ['n1']);
  assert.equal(r3.state.processedReceiptIds.length, 3);
  assert.equal(r3.state.deliveredFragmentUids.length, 3);
  // 입력 state는 변형되지 않는다 (snapshot 복사).
  assert.equal(s.decreeStage, 0);
  assert.equal(r1.state.processedReceiptIds.length, 1);

  const dawn = stepNightHerald(r3.state, { hour: 6.5, nightId: 'n1' });
  assert.equal(dawn.ok, true);
  assert.equal(dawn.state.fsm, 'Hidden');
  assert.equal(dawn.state.decreeStage, 0);
  assert.equal(dawn.state.currentNightId, null);
  assert.deepEqual(dawn.state.completedNightIds, ['n1']);
});

test('DOT counterexample: same deliverFragment repeated 3 ticks cannot complete', () => {
  const s = createNightHeraldState(6101).state;
  const same = delivery('n1', 1);
  const r1 = stepNightHerald(s, { hour: 20.0, nightId: 'n1', deliverFragment: same });
  assert.equal(r1.ok, true);
  assert.equal(r1.state.decreeStage, 1);
  const r2 = stepNightHerald(r1.state, { hour: 21.0, nightId: 'n1', deliverFragment: same });
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'DUPLICATE_RECEIPT_ID');
  const r3 = stepNightHerald(r1.state, { hour: 22.0, nightId: 'n1', deliverFragment: same });
  assert.equal(r3.ok, false);
  // 같은 fragmentUid + 새 receiptId, 같은 receiptId + 새 fragmentUid도 각각 거부.
  assert.equal(
    deliver(r1.state, 21.0, 'n1', 2, { fragmentUid: same.fragmentUid }).reason,
    'DUPLICATE_FRAGMENT_UID',
  );
  assert.equal(
    deliver(r1.state, 21.0, 'n1', 2, { receiptId: same.receiptId }).reason,
    'DUPLICATE_RECEIPT_ID',
  );
  // boolean 전달(구 계약)은 더 이상 통하지 않는다.
  const bool = stepNightHerald(s, { hour: 20.0, nightId: 'n1', deliverFragment: true });
  assert.equal(bool.ok, false);
});

test('Delivery requires fragmentUid+sessionId+receiptId and matching nightId', () => {
  const s = createNightHeraldState(1).state;
  for (const key of ['fragmentUid', 'sessionId', 'receiptId', 'nightId']) {
    const d = delivery('n1', 1);
    delete d[key];
    const r = stepNightHerald(s, { hour: 20.0, nightId: 'n1', deliverFragment: d });
    assert.equal(r.ok, false, `missing ${key}`);
  }
  for (const key of ['fragmentUid', 'sessionId', 'receiptId']) {
    const r = deliver(s, 20.0, 'n1', 1, { [key]: '' });
    assert.equal(r.ok, false, `empty ${key}`);
  }
  const mismatch = stepNightHerald(s, {
    hour: 20.0,
    nightId: 'n1',
    deliverFragment: delivery('n2', 1),
  });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.reason, 'DELIVERY_NIGHT_ID_MISMATCH');
  // 낮 전달, 잘못된 spot도 fail-closed.
  assert.equal(deliver(s, 12.0, 'n1', 1).reason, 'DELIVERY_OUTSIDE_NIGHT_WINDOW');
  assert.equal(
    stepNightHerald(s, { hour: 20.0, nightId: 'n1', preferredSpotId: 'roof' }).ok,
    false,
  );
});

test('DOT counterexample: after dawn, one fragment on n2 is stage 1, not re-completion', () => {
  const done = completeNight(createNightHeraldState(6101).state, 'n1');
  assert.equal(done.state.decreeStage, 3);
  const dawn = stepNightHerald(done.state, { hour: 6.5, nightId: 'n1' });
  assert.equal(dawn.state.decreeStage, 0);
  const n2first = deliver(dawn.state, 20.0, 'n2', 1);
  assert.equal(n2first.ok, true);
  assert.equal(n2first.state.decreeStage, 1);
  assert.equal(n2first.state.fsm, 'WaitingFragment');
  assert.ok(!n2first.events.some((e) => e.startsWith('HERALD_DECREE_COMPLETE')));
  // n2도 새 조각 3개가 다 모여야 완료된다.
  const n2second = deliver(n2first.state, 21.0, 'n2', 2);
  assert.equal(n2second.state.decreeStage, 2);
  const n2third = deliver(n2second.state, 22.0, 'n2', 3);
  assert.equal(n2third.state.fsm, 'Completed');
  assert.deepEqual(n2third.state.completedNightIds, ['n1', 'n2']);
});

test('New night resets stage even without a dawn tick; n2 needs its own 3 fragments', () => {
  const done = completeNight(createNightHeraldState(6101).state, 'n1');
  const first = deliver(done.state, 20.0, 'n2', 1);
  assert.equal(first.ok, true);
  assert.equal(first.state.decreeStage, 1);
  assert.ok(first.events.includes('HERALD_NEW_NIGHT:n2'));
  assert.ok(first.events.includes('DECREE_STAGE_RESET:NEW_NIGHT'));
  const second = deliver(first.state, 21.0, 'n2', 2);
  assert.equal(second.state.decreeStage, 2);
  const third = deliver(second.state, 22.0, 'n2', 3);
  assert.equal(third.state.fsm, 'Completed');
  assert.deepEqual(third.state.completedNightIds, ['n1', 'n2']);

  // 미완료 상태(stage 2)에서도 새 밤은 stage를 이어받지 않는다.
  let s = createNightHeraldState(7).state;
  s = deliver(s, 20.0, 'n1', 1).state;
  s = deliver(s, 21.0, 'n1', 2).state;
  assert.equal(s.decreeStage, 2);
  const fresh = deliver(s, 20.0, 'n2', 1);
  assert.equal(fresh.state.decreeStage, 1);
  assert.equal(fresh.state.fsm, 'WaitingFragment');
});

test('Completed night cannot be re-completed, even after dawn reset', () => {
  const done = completeNight(createNightHeraldState(6101).state, 'n1');
  // 같은 밤, 새 조각으로도 재완료 불가.
  assert.equal(deliver(done.state, 23.0, 'n1', 4).reason, 'ALREADY_COMPLETED_NIGHT');
  // 새벽 리셋 뒤 같은 nightId로 돌아와도 완료 상태 유지 + 전달 거부.
  const dawn = stepNightHerald(done.state, { hour: 6.5, nightId: 'n1' }).state;
  const revisit = stepNightHerald(dawn, { hour: 20.0, nightId: 'n1' });
  assert.equal(revisit.ok, true);
  assert.equal(revisit.state.fsm, 'Completed');
  assert.equal(revisit.state.decreeStage, 3);
  assert.equal(deliver(revisit.state, 21.0, 'n1', 4).reason, 'ALREADY_COMPLETED_NIGHT');
  assert.equal(deliver(dawn, 20.0, 'n1', 4).reason, 'ALREADY_COMPLETED_NIGHT');
});

test('dayIndex enforces sunset-basis canonical nightId (hour<6 is previous day)', () => {
  assert.equal(canonicalNightIdFor(10, 20.0), 'night_10');
  assert.equal(canonicalNightIdFor(11, 2.0), 'night_10');
  assert.equal(canonicalNightIdFor(10, 2.0), 'night_9');
  assert.equal(canonicalNightIdFor(0, 2.0), null);

  const s = createNightHeraldState(1).state;
  const evening = stepNightHerald(s, {
    hour: 20.0,
    dayIndex: 10,
    nightId: 'night_10',
    deliverFragment: delivery('night_10', 1),
  });
  assert.equal(evening.ok, true);
  // 자정을 넘긴 새벽 2시(dayIndex=11)도 같은 밤 night_10이다.
  const afterMidnight = stepNightHerald(evening.state, {
    hour: 2.0,
    dayIndex: 11,
    nightId: 'night_10',
    deliverFragment: delivery('night_10', 2),
  });
  assert.equal(afterMidnight.ok, true);
  assert.equal(afterMidnight.state.decreeStage, 2);
  // 전날/다음날 nightId를 잘못 붙이면 거부.
  assert.equal(
    stepNightHerald(s, { hour: 20.0, dayIndex: 10, nightId: 'night_9' }).reason,
    'CANONICAL_NIGHT_ID_MISMATCH',
  );
  assert.equal(
    stepNightHerald(s, { hour: 2.0, dayIndex: 11, nightId: 'night_11' }).reason,
    'CANONICAL_NIGHT_ID_MISMATCH',
  );
  assert.equal(
    stepNightHerald(s, { hour: 20.0, dayIndex: -1, nightId: 'night_10' }).reason,
    'INVALID_DAY_INDEX',
  );
  assert.equal(
    stepNightHerald(s, { hour: 20.0, dayIndex: 1.5, nightId: 'night_10' }).reason,
    'INVALID_DAY_INDEX',
  );
});

test('DOT counterexample: restored state with throwing fsm getter fails closed', () => {
  const restored = { ...createNightHeraldState(1).state };
  Object.defineProperty(restored, 'fsm', {
    enumerable: true,
    get() { throw new Error('boom'); },
  });
  let result;
  assert.doesNotThrow(() => {
    result = stepNightHerald(restored, { hour: 20.0, nightId: 'n1' });
  });
  assert.equal(result.ok, false);

  // 다른 필드 getter, 배열 요소 getter, throwing Proxy state도 마찬가지.
  for (const key of ['tickCount', 'seed', 'completedNightIds', 'processedReceiptIds']) {
    const bad = { ...createNightHeraldState(1).state };
    Object.defineProperty(bad, key, {
      enumerable: true,
      get() { throw new Error('boom'); },
    });
    assert.equal(stepNightHerald(bad, { hour: 20.0, nightId: 'n1' }).ok, false, key);
  }
  const badArrayState = {
    ...createNightHeraldState(1).state,
    completedNightIds: ['n0'],
  };
  Object.defineProperty(badArrayState.completedNightIds, '0', {
    enumerable: true,
    get() { throw new Error('boom'); },
  });
  assert.equal(stepNightHerald(badArrayState, { hour: 20.0, nightId: 'n1' }).ok, false);

  const proxyState = new Proxy(createNightHeraldState(1).state, {
    getOwnPropertyDescriptor() { throw new Error('trap'); },
  });
  assert.equal(stepNightHerald(proxyState, { hour: 20.0, nightId: 'n1' }).ok, false);
  const proxyProto = new Proxy(createNightHeraldState(1).state, {
    getPrototypeOf() { throw new Error('trap'); },
  });
  assert.equal(stepNightHerald(proxyProto, { hour: 20.0, nightId: 'n1' }).ok, false);
});

test('State snapshot validation rejects malformed restored states', () => {
  const base = createNightHeraldState(1).state;
  const input = { hour: 20.0, nightId: 'n1' };
  const cases = [
    ['fsm enum', { ...base, fsm: 'Flying' }],
    ['stage above 3', { ...base, decreeStage: 4 }],
    ['stage negative', { ...base, decreeStage: -1 }],
    ['stage fractional', { ...base, decreeStage: 1.5 }],
    ['hidden with stage', { ...base, decreeStage: 2 }],
    ['waiting without session', {
      ...base, fsm: 'WaitingFragment', activeSpotId: 'west_gate_shadow',
      decreeStage: 1, currentNightId: 'n1',
    }],
    ['completed not in completedNightIds', {
      ...base, fsm: 'Completed', activeSpotId: 'west_gate_shadow',
      decreeStage: 3, currentNightId: 'n1', lastSessionId: 'session_1',
    }],
    ['completedNightIds not array', { ...base, completedNightIds: 'n1' }],
    ['completedNightIds duplicate', { ...base, completedNightIds: ['n1', 'n1'] }],
    ['completedNightIds oversized', {
      ...base,
      completedNightIds: Array.from(
        { length: MAX_COMPLETED_NIGHT_IDS + 1 }, (_, i) => `old_${i}`,
      ),
    }],
    ['processedReceiptIds oversized', {
      ...base,
      processedReceiptIds: Array.from(
        { length: MAX_PROCESSED_RECEIPT_IDS + 1 }, (_, i) => `r_${i}`,
      ),
      deliveredFragmentUids: Array.from(
        { length: MAX_PROCESSED_RECEIPT_IDS + 1 }, (_, i) => `f_${i}`,
      ),
    }],
    ['receipt/fragment length mismatch', { ...base, processedReceiptIds: ['r_1'] }],
    ['seed invalid', { ...base, seed: -1 }],
    ['tick invalid', { ...base, tickCount: -1 }],
    ['tick overflow', { ...base, tickCount: Number.MAX_SAFE_INTEGER }],
    ['npcId wrong', { ...base, npcId: 'someone_else' }],
    ['spot invalid', { ...base, activeSpotId: 'roof' }],
    ['extra key', { ...base, hacked: true }],
  ];
  for (const [name, badState] of cases) {
    assert.equal(stepNightHerald(badState, input).ok, false, name);
  }
  const missing = { ...base };
  delete missing.fsm;
  assert.equal(stepNightHerald(missing, input).ok, false, 'missing fsm');
  // 구버전(v1.0.0) state 형태도 거부된다.
  assert.equal(stepNightHerald({
    npcId: 'night_herald', fsm: 'Hidden', activeSpotId: null,
    decreeStage: 0, completedNightIds: [], seed: 1, tickCount: 0,
  }, input).ok, false, 'v1.0.0 state shape');
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createNightHeraldState(1).state;
  const bad = {};
  Object.defineProperty(bad, 'hour', { get() { throw new Error('boom'); } });
  assert.equal(stepNightHerald(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepNightHerald(s, proxy).ok, false);
  const badDelivery = delivery('n1', 1);
  Object.defineProperty(badDelivery, 'receiptId', {
    enumerable: true,
    get() { throw new Error('boom'); },
  });
  assert.equal(
    stepNightHerald(s, { hour: 20.0, nightId: 'n1', deliverFragment: badDelivery }).ok,
    false,
  );
  // nightId 생략(구 기본값 night_1)도 더 이상 허용되지 않는다.
  assert.equal(stepNightHerald(s, { hour: 20.0 }).ok, false);
});

test('full receipt/fragment ledgers fail closed without eviction', () => {
  const receipts = Array.from(
    { length: MAX_PROCESSED_RECEIPT_IDS }, (_, i) => `old_receipt_${i}`,
  );
  const fragments = Array.from(
    { length: MAX_PROCESSED_RECEIPT_IDS }, (_, i) => `old_frag_${i}`,
  );
  const restored = {
    ...createNightHeraldState(1).state,
    fsm: 'WaitingFragment',
    activeSpotId: 'west_gate_shadow',
    decreeStage: 1,
    currentNightId: 'n1',
    lastSessionId: 'session_1',
    processedReceiptIds: receipts,
    deliveredFragmentUids: fragments,
  };
  const r = deliver(restored, 21.0, 'n1', 2);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'LEDGER_FULL_HOST_CHECKPOINT_REQUIRED');
});

test('full completedNightIds fails closed without eviction', () => {
  const completed = Array.from(
    { length: MAX_COMPLETED_NIGHT_IDS }, (_, i) => `old_${i}`,
  );
  const restored = {
    ...createNightHeraldState(1).state,
    fsm: 'WaitingFragment',
    activeSpotId: 'west_gate_shadow',
    decreeStage: 2,
    currentNightId: 'n_new',
    lastSessionId: 'session_1',
    completedNightIds: completed,
    processedReceiptIds: ['receipt_n_new_1', 'receipt_n_new_2'],
    deliveredFragmentUids: ['frag_n_new_1', 'frag_n_new_2'],
  };
  const r = deliver(restored, 22.0, 'n_new', 3);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'LEDGER_FULL_HOST_CHECKPOINT_REQUIRED');
});
