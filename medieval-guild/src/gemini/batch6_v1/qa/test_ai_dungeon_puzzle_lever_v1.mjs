import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION,
  createDungeonPuzzleState,
  stepDungeonPuzzle,
} from '../modules/ai_dungeon_puzzle_lever_v1.js';

const prox = (id, leverId, dungeonId = 'wolf_den', distanceM = 1.2) => ({
  id,
  leverId,
  dungeonId,
  distanceM,
});
const host = (id, purpose, dungeonId = 'wolf_den') => ({ id, dungeonId, purpose });

// 위조 state 조립용: 기본값은 유효한 초기 state.
const forged = (overrides = {}) => ({
  dungeonId: 'wolf_den',
  forkVisited: false,
  hiddenRoomUnlocked: false,
  gateLeverPulled: false,
  ironGateOpen: false,
  shortcutLeverPulled: false,
  shortcutOpen: false,
  brazierLit: false,
  consumedReceiptIds: [],
  ...overrides,
});

test('v1.2.0: only canonical #781 dungeons are accepted', () => {
  assert.equal(VERSION, '1.2.0');
  for (const id of ['wolf_den', 'ore_vein', 'forgotten_crypt']) {
    const r = createDungeonPuzzleState(id);
    assert.equal(r.ok, true, id);
    assert.equal(r.state.dungeonId, id);
  }
  assert.equal(createDungeonPuzzleState().state.dungeonId, 'wolf_den');
  // 닷 반례: fake dungeon ID 허용 금지
  for (const bad of ['fake_dungeon', 'wolf-den', '', 'WOLF_DEN', null, 123, {}]) {
    const r = createDungeonPuzzleState(bad);
    assert.equal(r.ok, false, String(bad));
    assert.equal(r.reason, 'INVALID_DUNGEON_ID');
  }
  // step에서도 가짜 던전 state 거부
  const r = stepDungeonPuzzle(forged({ dungeonId: 'fake_dungeon' }), {
    action: 'visit_fork',
  });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'INVALID_DUNGEON_ID');
});

test('happy path: fork + hostReceipt, both levers, shortcut, brazier', () => {
  let s = createDungeonPuzzleState('forgotten_crypt').state;

  // fork 전 hidden room 불가 (유효한 hostReceipt가 있어도), 영수증은 소모 안 됨
  const unlockReceipt = host('h-unlock-1', 'unlock_hidden_room', 'forgotten_crypt');
  assert.equal(
    stepDungeonPuzzle(s, { action: 'unlock_hidden_room', hostReceipt: unlockReceipt })
      .reason,
    'FORK_NOT_VISITED',
  );
  s = stepDungeonPuzzle(s, { action: 'visit_fork' }).state;
  // 실패했던 영수증을 그대로 재사용해 성공할 수 있다 (소모되지 않았으므로)
  s = stepDungeonPuzzle(s, {
    action: 'unlock_hidden_room',
    hostReceipt: unlockReceipt,
  }).state;
  assert.equal(s.hiddenRoomUnlocked, true);

  // gate 레버: 경계 거리 2.5m 허용
  s = stepDungeonPuzzle(s, {
    action: 'pull_lever',
    leverId: 'gateLever',
    proximityReceipt: prox('p-gate-1', 'gateLever', 'forgotten_crypt', 2.5),
  }).state;
  assert.equal(s.gateLeverPulled, true);
  assert.equal(s.ironGateOpen, true);
  assert.equal(s.shortcutOpen, false);

  // shortcut 레버: 거리 0 허용, 당기는 순간 shortcut 문 개방
  s = stepDungeonPuzzle(s, {
    action: 'pull_lever',
    leverId: 'shortcutLever',
    proximityReceipt: prox('p-short-1', 'shortcutLever', 'forgotten_crypt', 0),
  }).state;
  assert.equal(s.shortcutLeverPulled, true);
  assert.equal(s.shortcutOpen, true);

  // open_shortcut은 개방 상태 확인 전용 no-op: 이벤트 0, 상태 불변.
  // SHORTCUT_DOOR_OPENED는 shortcut 레버를 당긴 순간 1회만 발행됐다.
  const opened = stepDungeonPuzzle(s, { action: 'open_shortcut' });
  assert.equal(opened.ok, true);
  assert.equal(opened.state.shortcutOpen, true);
  assert.deepEqual(opened.events, []);
  assert.deepEqual(opened.state, s);
  const reopened = stepDungeonPuzzle(opened.state, { action: 'open_shortcut' });
  assert.equal(reopened.ok, true);
  assert.deepEqual(reopened.events, []);
  assert.deepEqual(reopened.state, s);
  s = opened.state;

  s = stepDungeonPuzzle(s, {
    action: 'light_brazier',
    hostReceipt: host('h-brazier-1', 'light_brazier', 'forgotten_crypt'),
  }).state;
  assert.equal(s.brazierLit, true);
  assert.deepEqual([...s.consumedReceiptIds].sort(), [
    'h-brazier-1',
    'h-unlock-1',
    'p-gate-1',
    'p-short-1',
  ]);
  assert.equal(Object.isFrozen(s), true);
  assert.equal(Object.isFrozen(s.consumedReceiptIds), true);
});

test('닷 반례: ironGate만 열려서는 shortcut 개방 불가', () => {
  let s = createDungeonPuzzleState('wolf_den').state;
  // 아무 레버도 안 당긴 상태
  assert.equal(
    stepDungeonPuzzle(s, { action: 'open_shortcut' }).reason,
    'SHORTCUT_LEVER_NOT_PULLED',
  );
  // gate 레버만 당겨 ironGate 개방 -> 그래도 shortcut 불가
  s = stepDungeonPuzzle(s, {
    action: 'pull_lever',
    leverId: 'gateLever',
    proximityReceipt: prox('p-gate-1', 'gateLever'),
  }).state;
  assert.equal(s.ironGateOpen, true);
  const r = stepDungeonPuzzle(s, { action: 'open_shortcut' });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'SHORTCUT_LEVER_NOT_PULLED');
});

test('닷 반례: 위조 state (불변식 위반) 거부', () => {
  // ironGateOpen:true / gateLeverPulled:false 로 shortcut 개방 시도
  let r = stepDungeonPuzzle(
    forged({ ironGateOpen: true, gateLeverPulled: false }),
    { action: 'open_shortcut' },
  );
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'INCONSISTENT_STATE');

  // shortcutOpen:true / shortcutLeverPulled:false
  r = stepDungeonPuzzle(forged({ shortcutOpen: true }), { action: 'open_shortcut' });
  assert.equal(r.reason, 'INCONSISTENT_STATE');

  // 레버 당겼는데 문 닫힘도 불일치
  r = stepDungeonPuzzle(
    forged({ gateLeverPulled: true, consumedReceiptIds: ['p-1'] }),
    { action: 'visit_fork' },
  );
  assert.equal(r.reason, 'INCONSISTENT_STATE');

  // fork 없이 hidden room 해제
  r = stepDungeonPuzzle(
    forged({ hiddenRoomUnlocked: true, consumedReceiptIds: ['h-1'] }),
    { action: 'visit_fork' },
  );
  assert.equal(r.reason, 'INCONSISTENT_STATE');

  // 영수증 게이트 달성과 소모 영수증 수 불일치 (영수증 없이 달성 위조)
  r = stepDungeonPuzzle(
    forged({ gateLeverPulled: true, ironGateOpen: true, consumedReceiptIds: [] }),
    { action: 'visit_fork' },
  );
  assert.equal(r.reason, 'INCONSISTENT_STATE');
  // 달성 없이 영수증만 소모된 위조
  r = stepDungeonPuzzle(forged({ consumedReceiptIds: ['p-1'] }), {
    action: 'visit_fork',
  });
  assert.equal(r.reason, 'INCONSISTENT_STATE');
  // 소모 영수증 id 중복
  r = stepDungeonPuzzle(
    forged({
      gateLeverPulled: true,
      ironGateOpen: true,
      shortcutLeverPulled: true,
      shortcutOpen: true,
      consumedReceiptIds: ['p-1', 'p-1'],
    }),
    { action: 'open_shortcut' },
  );
  assert.equal(r.reason, 'INCONSISTENT_STATE');

  // 여분/누락 필드, 비boolean, 구 v1.0 스키마(leverPulled) 거부
  r = stepDungeonPuzzle(forged({ leverPulled: false }), { action: 'visit_fork' });
  assert.equal(r.ok, false);
  const missing = forged();
  delete missing.brazierLit;
  assert.equal(stepDungeonPuzzle(missing, { action: 'visit_fork' }).ok, false);
  r = stepDungeonPuzzle(forged({ forkVisited: 'yes' }), { action: 'visit_fork' });
  assert.equal(r.ok, false);
  r = stepDungeonPuzzle(forged({ consumedReceiptIds: 'p-1' }), {
    action: 'visit_fork',
  });
  assert.equal(r.ok, false);
});

test('pull_lever requires leverId + bound proximityReceipt within 2.5m', () => {
  const s = createDungeonPuzzleState('ore_vein').state;
  // leverId 누락/무효
  assert.equal(
    stepDungeonPuzzle(s, {
      action: 'pull_lever',
      proximityReceipt: prox('p-1', 'gateLever', 'ore_vein'),
    }).ok,
    false,
  );
  assert.equal(
    stepDungeonPuzzle(s, {
      action: 'pull_lever',
      leverId: 'lever',
      proximityReceipt: prox('p-1', 'lever', 'ore_vein'),
    }).reason,
    'INVALID_LEVER_ID',
  );
  // 영수증 누락
  assert.equal(
    stepDungeonPuzzle(s, { action: 'pull_lever', leverId: 'gateLever' }).reason,
    'PROXIMITY_RECEIPT_REQUIRED',
  );
  assert.equal(
    stepDungeonPuzzle(s, {
      action: 'pull_lever',
      leverId: 'gateLever',
      proximityReceipt: null,
    }).reason,
    'PROXIMITY_RECEIPT_REQUIRED',
  );
  // 레버 바인딩 불일치 (gate 영수증으로 shortcut 레버)
  assert.equal(
    stepDungeonPuzzle(s, {
      action: 'pull_lever',
      leverId: 'shortcutLever',
      proximityReceipt: prox('p-1', 'gateLever', 'ore_vein'),
    }).reason,
    'RECEIPT_LEVER_MISMATCH',
  );
  // 던전 바인딩 불일치
  assert.equal(
    stepDungeonPuzzle(s, {
      action: 'pull_lever',
      leverId: 'gateLever',
      proximityReceipt: prox('p-1', 'gateLever', 'wolf_den'),
    }).reason,
    'RECEIPT_DUNGEON_MISMATCH',
  );
  // 거리 초과/무효
  for (const [distanceM, reason] of [
    [2.51, 'TOO_FAR_FROM_LEVER'],
    [100, 'TOO_FAR_FROM_LEVER'],
    [-0.1, 'INVALID_PROXIMITY_RECEIPT'],
    [NaN, 'INVALID_PROXIMITY_RECEIPT'],
    [Infinity, 'INVALID_PROXIMITY_RECEIPT'],
    ['1.0', 'INVALID_PROXIMITY_RECEIPT'],
  ]) {
    assert.equal(
      stepDungeonPuzzle(s, {
        action: 'pull_lever',
        leverId: 'gateLever',
        proximityReceipt: prox('p-1', 'gateLever', 'ore_vein', distanceM),
      }).reason,
      reason,
      String(distanceM),
    );
  }
  // 영수증 여분 필드/id 무효
  assert.equal(
    stepDungeonPuzzle(s, {
      action: 'pull_lever',
      leverId: 'gateLever',
      proximityReceipt: { ...prox('p-1', 'gateLever', 'ore_vein'), extra: 1 },
    }).reason,
    'INVALID_PROXIMITY_RECEIPT',
  );
  assert.equal(
    stepDungeonPuzzle(s, {
      action: 'pull_lever',
      leverId: 'gateLever',
      proximityReceipt: prox('', 'gateLever', 'ore_vein'),
    }).reason,
    'INVALID_PROXIMITY_RECEIPT',
  );
  // 이미 당긴 레버 재시도 (새 영수증이어도 거부, 영수증 미소모)
  const s2 = stepDungeonPuzzle(s, {
    action: 'pull_lever',
    leverId: 'gateLever',
    proximityReceipt: prox('p-1', 'gateLever', 'ore_vein'),
  }).state;
  assert.equal(
    stepDungeonPuzzle(s2, {
      action: 'pull_lever',
      leverId: 'gateLever',
      proximityReceipt: prox('p-2', 'gateLever', 'ore_vein'),
    }).reason,
    'LEVER_ALREADY_PULLED',
  );
});

test('unlock_hidden_room / light_brazier require bound hostReceipt', () => {
  let s = createDungeonPuzzleState('wolf_den').state;
  s = stepDungeonPuzzle(s, { action: 'visit_fork' }).state;

  // hostReceipt 누락
  assert.equal(
    stepDungeonPuzzle(s, { action: 'unlock_hidden_room' }).reason,
    'HOST_RECEIPT_REQUIRED',
  );
  assert.equal(
    stepDungeonPuzzle(s, { action: 'light_brazier' }).reason,
    'HOST_RECEIPT_REQUIRED',
  );
  assert.equal(
    stepDungeonPuzzle(s, { action: 'light_brazier', hostReceipt: null }).reason,
    'HOST_RECEIPT_REQUIRED',
  );
  // purpose 불일치 (brazier 영수증으로 hidden room, 그 반대)
  assert.equal(
    stepDungeonPuzzle(s, {
      action: 'unlock_hidden_room',
      hostReceipt: host('h-1', 'light_brazier'),
    }).reason,
    'RECEIPT_PURPOSE_MISMATCH',
  );
  assert.equal(
    stepDungeonPuzzle(s, {
      action: 'light_brazier',
      hostReceipt: host('h-1', 'unlock_hidden_room'),
    }).reason,
    'RECEIPT_PURPOSE_MISMATCH',
  );
  // 던전 불일치
  assert.equal(
    stepDungeonPuzzle(s, {
      action: 'light_brazier',
      hostReceipt: host('h-1', 'light_brazier', 'ore_vein'),
    }).reason,
    'RECEIPT_DUNGEON_MISMATCH',
  );
  // 정상 점화 후 재점화 거부
  s = stepDungeonPuzzle(s, {
    action: 'light_brazier',
    hostReceipt: host('h-1', 'light_brazier'),
  }).state;
  assert.equal(s.brazierLit, true);
  assert.equal(
    stepDungeonPuzzle(s, {
      action: 'light_brazier',
      hostReceipt: host('h-2', 'light_brazier'),
    }).reason,
    'BRAZIER_ALREADY_LIT',
  );
});

test('receipt id reuse is rejected across actions and levers', () => {
  let s = createDungeonPuzzleState('wolf_den').state;
  s = stepDungeonPuzzle(s, {
    action: 'pull_lever',
    leverId: 'gateLever',
    proximityReceipt: prox('shared-id', 'gateLever'),
  }).state;
  // 같은 id로 다른 레버
  assert.equal(
    stepDungeonPuzzle(s, {
      action: 'pull_lever',
      leverId: 'shortcutLever',
      proximityReceipt: prox('shared-id', 'shortcutLever'),
    }).reason,
    'DUPLICATE_RECEIPT_ID',
  );
  // 같은 id로 hostReceipt 액션
  assert.equal(
    stepDungeonPuzzle(s, {
      action: 'light_brazier',
      hostReceipt: host('shared-id', 'light_brazier'),
    }).reason,
    'DUPLICATE_RECEIPT_ID',
  );
  // 새 id면 정상 진행
  s = stepDungeonPuzzle(s, {
    action: 'pull_lever',
    leverId: 'shortcutLever',
    proximityReceipt: prox('p-short-1', 'shortcutLever'),
  }).state;
  assert.equal(s.shortcutOpen, true);
});

test('fails closed on getter / throwing Proxy in state, input, receipts', () => {
  const s = createDungeonPuzzleState('wolf_den').state;

  // input getter
  const badInput = {};
  Object.defineProperty(badInput, 'action', {
    enumerable: true,
    get() {
      throw new Error('boom');
    },
  });
  assert.equal(stepDungeonPuzzle(s, badInput).ok, false);
  // input Proxy
  const proxyInput = new Proxy(
    {},
    {
      getOwnPropertyDescriptor() {
        throw new Error('trap');
      },
    },
  );
  assert.equal(stepDungeonPuzzle(s, proxyInput).ok, false);

  // state getter
  const badState = forged();
  Object.defineProperty(badState, 'ironGateOpen', {
    enumerable: true,
    get() {
      return true;
    },
  });
  assert.equal(stepDungeonPuzzle(badState, { action: 'open_shortcut' }).ok, false);
  // state Proxy
  const proxyState = new Proxy(forged(), {
    ownKeys() {
      throw new Error('trap');
    },
  });
  assert.equal(stepDungeonPuzzle(proxyState, { action: 'visit_fork' }).ok, false);
  // consumedReceiptIds 원소 getter
  const badIds = [];
  Object.defineProperty(badIds, '0', {
    enumerable: true,
    get() {
      return 'p-1';
    },
  });
  badIds.length = 1;
  assert.equal(
    stepDungeonPuzzle(
      forged({
        gateLeverPulled: true,
        ironGateOpen: true,
        consumedReceiptIds: badIds,
      }),
      { action: 'visit_fork' },
    ).ok,
    false,
  );

  // receipt getter / Proxy
  const badReceipt = { leverId: 'gateLever', dungeonId: 'wolf_den', distanceM: 1 };
  Object.defineProperty(badReceipt, 'id', {
    enumerable: true,
    get() {
      return 'p-1';
    },
  });
  assert.equal(
    stepDungeonPuzzle(s, {
      action: 'pull_lever',
      leverId: 'gateLever',
      proximityReceipt: badReceipt,
    }).ok,
    false,
  );
  const proxyReceipt = new Proxy(host('h-1', 'light_brazier'), {
    getOwnPropertyDescriptor() {
      throw new Error('trap');
    },
  });
  assert.equal(
    stepDungeonPuzzle(s, { action: 'light_brazier', hostReceipt: proxyReceipt }).ok,
    false,
  );

  // 여분 input 필드 / 무효 액션
  assert.equal(
    stepDungeonPuzzle(s, { action: 'visit_fork', extra: true }).reason,
    'INVALID_INPUT',
  );
  assert.equal(stepDungeonPuzzle(s, { action: 'teleport' }).reason, 'INVALID_ACTION');
  assert.equal(stepDungeonPuzzle(s, null).ok, false);
  assert.equal(stepDungeonPuzzle(null, { action: 'visit_fork' }).ok, false);
});

test('step does not mutate the input state', () => {
  const s = createDungeonPuzzleState('wolf_den').state;
  const r = stepDungeonPuzzle(s, {
    action: 'pull_lever',
    leverId: 'gateLever',
    proximityReceipt: prox('p-1', 'gateLever'),
  });
  assert.equal(r.ok, true);
  assert.equal(s.gateLeverPulled, false);
  assert.deepEqual([...s.consumedReceiptIds], []);
  assert.notEqual(r.state, s);
  assert.notEqual(r.state.consumedReceiptIds, s.consumedReceiptIds);
});

test('닷 반례 v1.2.0: open_shortcut 반복은 SHORTCUT_DOOR_OPENED 재발행 없는 no-op', () => {
  let s = createDungeonPuzzleState('wolf_den').state;
  const pulled = stepDungeonPuzzle(s, {
    action: 'pull_lever',
    leverId: 'shortcutLever',
    proximityReceipt: prox('p-short-1', 'shortcutLever'),
  });
  assert.deepEqual(pulled.events, ['SHORTCUT_LEVER_PULLED', 'SHORTCUT_DOOR_OPENED']);
  s = pulled.state;
  for (let i = 0; i < 3; i += 1) {
    const r = stepDungeonPuzzle(s, { action: 'open_shortcut' });
    assert.equal(r.ok, true);
    assert.deepEqual(r.events, [], `repeat ${i} must emit nothing`);
    assert.deepEqual(r.state, s);
    s = r.state;
  }
});

test('닷 반례 v1.2.0: revoked Proxy 입력은 예외 전파 없이 fail-closed', () => {
  const revoked = () => {
    const p = Proxy.revocable({}, {});
    p.revoke();
    return p.proxy;
  };
  const revokedArray = () => {
    const p = Proxy.revocable([], {});
    p.revoke();
    return p.proxy;
  };
  const s = createDungeonPuzzleState('wolf_den').state;
  const cases = [
    () => stepDungeonPuzzle(revoked(), { action: 'visit_fork' }),
    () => stepDungeonPuzzle(s, revoked()),
    () => stepDungeonPuzzle(s, {
      action: 'pull_lever', leverId: 'gateLever', proximityReceipt: revoked(),
    }),
    () => stepDungeonPuzzle(s, { action: 'light_brazier', hostReceipt: revoked() }),
    () => stepDungeonPuzzle(
      forged({ consumedReceiptIds: revokedArray() }), { action: 'visit_fork' },
    ),
    () => createDungeonPuzzleState(revoked()),
  ];
  for (const run of cases) {
    let r;
    assert.doesNotThrow(() => { r = run(); });
    assert.equal(r.ok, false);
  }
});
