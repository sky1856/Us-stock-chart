// ai_dungeon_puzzle_lever_v1 — v1.2.0
//
// v1.2.0 (닷 반례 보완):
// - open_shortcut은 개방 상태 확인 전용 no-op: 반복 호출해도 이벤트 0,
//   상태 불변. SHORTCUT_DOOR_OPENED는 shortcut 레버를 당기는 순간 1회만.
// - revoked Proxy 등 모든 외부 입력 예외를 try 경계에서 fail-closed
//   { ok:false }로 변환한다 (Array.isArray 자체가 던지는 경우 포함).
//
// v1.1.0 (닷 반례 보완):
// - 정본(#781) 던전 3종만 허용: wolf_den / ore_vein / forgotten_crypt.
//   가짜 dungeon ID는 생성·step 양쪽에서 거부한다.
// - 레버 분리: gateLever -> ironGate, shortcutLever -> shortcutDoor.
//   pull_lever는 leverId + proximityReceipt{id, leverId, dungeonId, distanceM<=2.5} 필수.
// - open_shortcut은 shortcutLeverPulled 필수 (ironGate 개방만으로는 불가).
//   불변식 shortcutOpen===shortcutLeverPulled 이므로 shortcut 레버를 당기는
//   순간 문이 열리고, open_shortcut은 개방 확인(멱등) 액션이다.
// - unlock_hidden_room은 fork 방문 + hostReceipt{id, dungeonId, purpose} 필수,
//   light_brazier는 hostReceipt 필수. purpose는 액션 이름과 일치해야 한다.
// - 영수증 id는 state.consumedReceiptIds에 기록되어 재사용(중복)이 거부된다.
//   실패한 액션은 영수증을 소모하지 않는다.
// - state/input/receipt는 descriptor snapshot으로만 읽는다. getter/setter,
//   던지는 Proxy, 여분/누락 필드, 비plain 객체는 fail-closed로 거부한다.
// - 일관성 불변식 위반(위조 state) 거부:
//     ironGateOpen === gateLeverPulled
//     shortcutOpen === shortcutLeverPulled
//     hiddenRoomUnlocked => forkVisited
//     consumedReceiptIds.length ===
//       gateLeverPulled + shortcutLeverPulled + hiddenRoomUnlocked + brazierLit
//       (영수증 게이트 달성마다 정확히 1개씩 소모되므로)
//     consumedReceiptIds 중복 없음

export const MODULE_ID = 'ai_dungeon_puzzle_lever_v1';
export const VERSION = '1.2.0';

export const CANONICAL_DUNGEON_IDS = Object.freeze([
  'wolf_den',
  'ore_vein',
  'forgotten_crypt',
]);

export const LEVER_IDS = Object.freeze(['gateLever', 'shortcutLever']);

export const MAX_LEVER_DISTANCE_M = 2.5;

const DUNGEON_SET = new Set(CANONICAL_DUNGEON_IDS);
const LEVER_SET = new Set(LEVER_IDS);

const STATE_KEYS = [
  'dungeonId',
  'forkVisited',
  'hiddenRoomUnlocked',
  'gateLeverPulled',
  'ironGateOpen',
  'shortcutLeverPulled',
  'shortcutOpen',
  'brazierLit',
  'consumedReceiptIds',
];

const BOOLEAN_STATE_KEYS = [
  'forkVisited',
  'hiddenRoomUnlocked',
  'gateLeverPulled',
  'ironGateOpen',
  'shortcutLeverPulled',
  'shortcutOpen',
  'brazierLit',
];

// 액션별 허용 input 필드 (정확히 이 집합이어야 한다).
const ACTION_INPUT_KEYS = {
  visit_fork: ['action'],
  pull_lever: ['action', 'leverId', 'proximityReceipt'],
  unlock_hidden_room: ['action', 'hostReceipt'],
  open_shortcut: ['action'],
  light_brazier: ['action', 'hostReceipt'],
};

function fail(reason) {
  return Object.freeze({ ok: false, reason });
}

// Array.isArray throws on a revoked Proxy; never call it unguarded on
// external input.
function safeIsArray(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isValidReceiptId(id) {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= 128 &&
    !/\s/.test(id)
  );
}

// plain object를 descriptor snapshot으로 복사한다.
// getter/setter, 던지는 Proxy, symbol 키, 비열거 필드, plain이 아닌
// 프로토타입은 모두 거부한다. expectedKeys가 있으면 정확한 키 집합을 요구한다.
function snapshotPlainObject(obj, expectedKeys) {
  if (obj === null || typeof obj !== 'object' || safeIsArray(obj)) {
    return { ok: false, reason: 'INVALID_OBJECT' };
  }
  let proto;
  let keys;
  try {
    proto = Object.getPrototypeOf(obj);
    keys = Reflect.ownKeys(obj);
  } catch {
    return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
  }
  if (proto !== Object.prototype && proto !== null) {
    return { ok: false, reason: 'INVALID_OBJECT' };
  }
  if (keys.length > 32) return { ok: false, reason: 'INVALID_OBJECT' };
  const values = Object.create(null);
  for (const key of keys) {
    if (typeof key !== 'string') return { ok: false, reason: 'INVALID_OBJECT' };
    let desc;
    try {
      desc = Object.getOwnPropertyDescriptor(obj, key);
    } catch {
      return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    }
    if (!desc) return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    if (typeof desc.get === 'function' || typeof desc.set === 'function') {
      return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    }
    if (!desc.enumerable) return { ok: false, reason: 'INVALID_OBJECT' };
    values[key] = desc.value;
  }
  if (expectedKeys) {
    if (keys.length !== expectedKeys.length) {
      return { ok: false, reason: 'INVALID_OBJECT' };
    }
    for (const key of expectedKeys) {
      if (!Object.prototype.hasOwnProperty.call(values, key)) {
        return { ok: false, reason: 'INVALID_OBJECT' };
      }
    }
  }
  return { ok: true, values };
}

// consumedReceiptIds 배열을 descriptor snapshot으로 복사·검증한다.
function snapshotReceiptIdArray(arr) {
  if (!safeIsArray(arr)) return { ok: false, reason: 'INVALID_STATE' };
  let proto;
  let lengthDesc;
  try {
    proto = Object.getPrototypeOf(arr);
    lengthDesc = Object.getOwnPropertyDescriptor(arr, 'length');
  } catch {
    return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
  }
  if (proto !== Array.prototype) return { ok: false, reason: 'INVALID_STATE' };
  if (
    !lengthDesc ||
    typeof lengthDesc.get === 'function' ||
    typeof lengthDesc.set === 'function' ||
    !Number.isInteger(lengthDesc.value) ||
    lengthDesc.value < 0 ||
    lengthDesc.value > 64
  ) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  const length = lengthDesc.value;
  let keys;
  try {
    keys = Reflect.ownKeys(arr);
  } catch {
    return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
  }
  // 'length' + 인덱스 0..length-1 만 있어야 한다 (sparse/여분 필드 거부).
  if (keys.length !== length + 1) return { ok: false, reason: 'INVALID_STATE' };
  const ids = [];
  const seen = new Set();
  for (let i = 0; i < length; i += 1) {
    let desc;
    try {
      desc = Object.getOwnPropertyDescriptor(arr, String(i));
    } catch {
      return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    }
    if (!desc) return { ok: false, reason: 'INVALID_STATE' };
    if (typeof desc.get === 'function' || typeof desc.set === 'function') {
      return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    }
    if (!desc.enumerable || !isValidReceiptId(desc.value)) {
      return { ok: false, reason: 'INVALID_STATE' };
    }
    if (seen.has(desc.value)) return { ok: false, reason: 'INCONSISTENT_STATE' };
    seen.add(desc.value);
    ids.push(desc.value);
  }
  return { ok: true, ids };
}

// state를 snapshot하고 타입·정본·일관성 불변식을 검증한다. 위조 state 거부.
function snapshotState(state) {
  const snap = snapshotPlainObject(state, STATE_KEYS);
  if (!snap.ok) {
    return {
      ok: false,
      reason:
        snap.reason === 'ACCESSOR_OR_PROXY_FORBIDDEN'
          ? snap.reason
          : 'INVALID_STATE',
    };
  }
  const v = snap.values;
  if (typeof v.dungeonId !== 'string' || !DUNGEON_SET.has(v.dungeonId)) {
    return { ok: false, reason: 'INVALID_DUNGEON_ID' };
  }
  for (const key of BOOLEAN_STATE_KEYS) {
    if (typeof v[key] !== 'boolean') return { ok: false, reason: 'INVALID_STATE' };
  }
  const receipts = snapshotReceiptIdArray(v.consumedReceiptIds);
  if (!receipts.ok) return receipts;

  if (v.ironGateOpen !== v.gateLeverPulled) {
    return { ok: false, reason: 'INCONSISTENT_STATE' };
  }
  if (v.shortcutOpen !== v.shortcutLeverPulled) {
    return { ok: false, reason: 'INCONSISTENT_STATE' };
  }
  if (v.hiddenRoomUnlocked && !v.forkVisited) {
    return { ok: false, reason: 'INCONSISTENT_STATE' };
  }
  const receiptGatedCount =
    (v.gateLeverPulled ? 1 : 0) +
    (v.shortcutLeverPulled ? 1 : 0) +
    (v.hiddenRoomUnlocked ? 1 : 0) +
    (v.brazierLit ? 1 : 0);
  if (receipts.ids.length !== receiptGatedCount) {
    return { ok: false, reason: 'INCONSISTENT_STATE' };
  }

  return {
    ok: true,
    state: {
      dungeonId: v.dungeonId,
      forkVisited: v.forkVisited,
      hiddenRoomUnlocked: v.hiddenRoomUnlocked,
      gateLeverPulled: v.gateLeverPulled,
      ironGateOpen: v.ironGateOpen,
      shortcutLeverPulled: v.shortcutLeverPulled,
      shortcutOpen: v.shortcutOpen,
      brazierLit: v.brazierLit,
      consumedReceiptIds: receipts.ids,
    },
  };
}

function freezeState(state) {
  Object.freeze(state.consumedReceiptIds);
  return Object.freeze(state);
}

function okResult(state, events) {
  return Object.freeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events: Object.freeze(events),
    state: freezeState(state),
  });
}

// proximityReceipt{id, leverId, dungeonId, distanceM} 검증.
// state/lever 바인딩과 거리(0..2.5m)를 확인한다.
function validateProximityReceipt(receipt, leverId, dungeonId) {
  if (receipt === undefined || receipt === null) {
    return { ok: false, reason: 'PROXIMITY_RECEIPT_REQUIRED' };
  }
  const snap = snapshotPlainObject(receipt, [
    'id',
    'leverId',
    'dungeonId',
    'distanceM',
  ]);
  if (!snap.ok) {
    return {
      ok: false,
      reason:
        snap.reason === 'ACCESSOR_OR_PROXY_FORBIDDEN'
          ? snap.reason
          : 'INVALID_PROXIMITY_RECEIPT',
    };
  }
  const v = snap.values;
  if (!isValidReceiptId(v.id)) {
    return { ok: false, reason: 'INVALID_PROXIMITY_RECEIPT' };
  }
  if (v.leverId !== leverId) {
    return { ok: false, reason: 'RECEIPT_LEVER_MISMATCH' };
  }
  if (v.dungeonId !== dungeonId) {
    return { ok: false, reason: 'RECEIPT_DUNGEON_MISMATCH' };
  }
  if (
    typeof v.distanceM !== 'number' ||
    !Number.isFinite(v.distanceM) ||
    v.distanceM < 0
  ) {
    return { ok: false, reason: 'INVALID_PROXIMITY_RECEIPT' };
  }
  if (v.distanceM > MAX_LEVER_DISTANCE_M) {
    return { ok: false, reason: 'TOO_FAR_FROM_LEVER' };
  }
  return { ok: true, id: v.id };
}

// hostReceipt{id, dungeonId, purpose} 검증. purpose는 액션 이름과 일치해야 한다.
function validateHostReceipt(receipt, purpose, dungeonId) {
  if (receipt === undefined || receipt === null) {
    return { ok: false, reason: 'HOST_RECEIPT_REQUIRED' };
  }
  const snap = snapshotPlainObject(receipt, ['id', 'dungeonId', 'purpose']);
  if (!snap.ok) {
    return {
      ok: false,
      reason:
        snap.reason === 'ACCESSOR_OR_PROXY_FORBIDDEN'
          ? snap.reason
          : 'INVALID_HOST_RECEIPT',
    };
  }
  const v = snap.values;
  if (!isValidReceiptId(v.id)) {
    return { ok: false, reason: 'INVALID_HOST_RECEIPT' };
  }
  if (v.dungeonId !== dungeonId) {
    return { ok: false, reason: 'RECEIPT_DUNGEON_MISMATCH' };
  }
  if (v.purpose !== purpose) {
    return { ok: false, reason: 'RECEIPT_PURPOSE_MISMATCH' };
  }
  return { ok: true, id: v.id };
}

function createDungeonPuzzleStateImpl(dungeonId = 'wolf_den') {
  if (typeof dungeonId !== 'string' || !DUNGEON_SET.has(dungeonId)) {
    return fail('INVALID_DUNGEON_ID');
  }
  return Object.freeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: freezeState({
      dungeonId,
      forkVisited: false,
      hiddenRoomUnlocked: false,
      gateLeverPulled: false,
      ironGateOpen: false,
      shortcutLeverPulled: false,
      shortcutOpen: false,
      brazierLit: false,
      consumedReceiptIds: [],
    }),
  });
}

function stepDungeonPuzzleImpl(state, input) {
  const stateSnap = snapshotState(state);
  if (!stateSnap.ok) return fail(stateSnap.reason);
  const cur = stateSnap.state;

  const inputSnap = snapshotPlainObject(input);
  if (!inputSnap.ok) {
    return fail(
      inputSnap.reason === 'ACCESSOR_OR_PROXY_FORBIDDEN'
        ? inputSnap.reason
        : 'INVALID_INPUT',
    );
  }
  const inp = inputSnap.values;
  const action = inp.action;
  if (
    typeof action !== 'string' ||
    !Object.prototype.hasOwnProperty.call(ACTION_INPUT_KEYS, action)
  ) {
    return fail('INVALID_ACTION');
  }
  const expectedKeys = ACTION_INPUT_KEYS[action];
  const inputKeys = Object.keys(inp);
  if (
    inputKeys.length !== expectedKeys.length ||
    !expectedKeys.every((key) =>
      Object.prototype.hasOwnProperty.call(inp, key),
    )
  ) {
    // 필수 필드(leverId/receipt 등) 누락·여분 필드는 거부한다.
    if (action === 'pull_lever' && !('proximityReceipt' in inp)) {
      return fail('PROXIMITY_RECEIPT_REQUIRED');
    }
    if (
      (action === 'unlock_hidden_room' || action === 'light_brazier') &&
      !('hostReceipt' in inp)
    ) {
      return fail('HOST_RECEIPT_REQUIRED');
    }
    return fail('INVALID_INPUT');
  }

  const next = { ...cur, consumedReceiptIds: [...cur.consumedReceiptIds] };
  const events = [];

  // 영수증 중복(재사용) 검사는 전제조건보다 먼저 한다.
  // 단, 실패한 액션은 영수증을 소모하지 않는다 (성공 시에만 기록).
  const checkReceiptFresh = (id) =>
    cur.consumedReceiptIds.includes(id) ? 'DUPLICATE_RECEIPT_ID' : null;

  if (action === 'visit_fork') {
    if (cur.forkVisited) return fail('ALREADY_VISITED');
    next.forkVisited = true;
    events.push('FORK_VISITED');
  } else if (action === 'pull_lever') {
    const leverId = inp.leverId;
    if (typeof leverId !== 'string' || !LEVER_SET.has(leverId)) {
      return fail('INVALID_LEVER_ID');
    }
    const receipt = validateProximityReceipt(
      inp.proximityReceipt,
      leverId,
      cur.dungeonId,
    );
    if (!receipt.ok) return fail(receipt.reason);
    const dup = checkReceiptFresh(receipt.id);
    if (dup) return fail(dup);
    if (leverId === 'gateLever') {
      if (cur.gateLeverPulled) return fail('LEVER_ALREADY_PULLED');
      next.gateLeverPulled = true;
      next.ironGateOpen = true;
      events.push('GATE_LEVER_PULLED', 'IRON_GATE_OPENED');
    } else {
      if (cur.shortcutLeverPulled) return fail('LEVER_ALREADY_PULLED');
      next.shortcutLeverPulled = true;
      next.shortcutOpen = true;
      events.push('SHORTCUT_LEVER_PULLED', 'SHORTCUT_DOOR_OPENED');
    }
    next.consumedReceiptIds.push(receipt.id);
  } else if (action === 'unlock_hidden_room') {
    const receipt = validateHostReceipt(
      inp.hostReceipt,
      'unlock_hidden_room',
      cur.dungeonId,
    );
    if (!receipt.ok) return fail(receipt.reason);
    const dup = checkReceiptFresh(receipt.id);
    if (dup) return fail(dup);
    if (!cur.forkVisited) return fail('FORK_NOT_VISITED');
    if (cur.hiddenRoomUnlocked) return fail('ALREADY_UNLOCKED');
    next.hiddenRoomUnlocked = true;
    next.consumedReceiptIds.push(receipt.id);
    events.push('HIDDEN_TREASURE_ROOM_UNLOCKED');
  } else if (action === 'open_shortcut') {
    // ironGate 개방만으로는 불가: shortcut 레버를 당겼어야 한다.
    // shortcutOpen===shortcutLeverPulled 불변식상 문은 이미 열려 있으며,
    // 이 액션은 개방 확인(멱등)이다.
    if (!cur.shortcutLeverPulled) return fail('SHORTCUT_LEVER_NOT_PULLED');
    // Status check only: the door opened when the shortcut lever was
    // pulled (SHORTCUT_DOOR_OPENED fired then, exactly once). Repeating
    // open_shortcut is a no-op with zero events and an unchanged state.
  } else if (action === 'light_brazier') {
    const receipt = validateHostReceipt(
      inp.hostReceipt,
      'light_brazier',
      cur.dungeonId,
    );
    if (!receipt.ok) return fail(receipt.reason);
    const dup = checkReceiptFresh(receipt.id);
    if (dup) return fail(dup);
    if (cur.brazierLit) return fail('BRAZIER_ALREADY_LIT');
    next.brazierLit = true;
    next.consumedReceiptIds.push(receipt.id);
    events.push('REST_BRAZIER_LIT');
  }

  return okResult(next, events);
}

// Try boundary: any unexpected throw from hostile input (revoked Proxy,
// throwing traps that slip past a snapshot, ...) fails closed instead of
// propagating to the host.
export function createDungeonPuzzleState(dungeonId = 'wolf_den') {
  try {
    return createDungeonPuzzleStateImpl(dungeonId);
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}

export function stepDungeonPuzzle(state, input) {
  try {
    return stepDungeonPuzzleImpl(state, input);
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}
