// ai_night_herald_event_v1 — 밤의 전령 칙령 이벤트 (순수 로직, 본편 미배선)
//
// 정책 (v1.1.0, DOT 반례 반영):
// - 칙령은 밤별 3조각이다. 새 밤이 시작되거나 새벽이 오면 decreeStage는 0으로 리셋된다.
// - 이미 완료한 밤(completedNightIds)은 다시 완료할 수 없다.
// - 조각 전달(deliverFragment)은 boolean이 아니라
//   { fragmentUid, sessionId, receiptId, nightId } 객체여야 하며,
//   nightId는 입력 nightId와 일치해야 한다. receiptId/fragmentUid 중복은 거부한다.
// - processedReceiptIds / deliveredFragmentUids / completedNightIds는 bounded(가득 차면 삭제 없이 fail-closed, 호스트 체크포인트 필요).
// - state/input 전체를 descriptor snapshot으로 검증한다. getter/Proxy throw는 fail-closed.
// - dayIndex가 제공되면 해질녘 기준 canonical nightId(`night_<dayIndex>`,
//   hour < 6이면 전날 `night_<dayIndex-1>`)와 일치해야 한다.
//
// verified/applied=false: 이 모듈은 본편 통합·실기기 검증을 거치지 않았고
// 게임 본편에 적용(applied)되지 않았다.

export const MODULE_ID = 'ai_night_herald_event_v1';
export const VERSION = '1.1.0';
export const VERIFIED = false;
export const APPLIED = false;

export const NIGHT_START_HOUR = 19.5; // 19:30
export const NIGHT_END_HOUR = 6.0;    // 06:00
export const TOTAL_DECREE_STAGES = 3;

export const MAX_COMPLETED_NIGHT_IDS = 1024;
export const MAX_PROCESSED_RECEIPT_IDS = 1024;
export const MAX_DELIVERED_FRAGMENT_UIDS = 1024;
export const MAX_ID_LENGTH = 128;
export const MAX_DAY_INDEX = 999999;

export const HERALD_FSM_STATES = Object.freeze([
  'Hidden',
  'Appeared',
  'WaitingFragment',
  'Completed',
]);

export const SPAWN_SPOTS = Object.freeze({
  west_gate_shadow: Object.freeze({ id: 'west_gate_shadow', labelKo: '서문 성벽 뒤 그늘' }),
  watchtower_alcove: Object.freeze({ id: 'watchtower_alcove', labelKo: '망루 뒤 돌틈' }),
});

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const STATE_KEYS = Object.freeze([
  'npcId',
  'fsm',
  'activeSpotId',
  'decreeStage',
  'currentNightId',
  'lastSessionId',
  'completedNightIds',
  'processedReceiptIds',
  'deliveredFragmentUids',
  'seed',
  'tickCount',
]);
const INPUT_KEYS = Object.freeze([
  'hour',
  'nightId',
  'dayIndex',
  'deliverFragment',
  'preferredSpotId',
]);
const DELIVERY_KEYS = Object.freeze([
  'fragmentUid',
  'sessionId',
  'receiptId',
  'nightId',
]);

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

function fail(reason) {
  return deepFreeze({
    ok: false,
    moduleId: MODULE_ID,
    version: VERSION,
    verified: VERIFIED,
    applied: APPLIED,
    reason,
  });
}

function isValidId(value) {
  return typeof value === 'string'
    && value.length >= 1
    && value.length <= MAX_ID_LENGTH
    && ID_PATTERN.test(value);
}

// 객체 전체를 descriptor snapshot으로 읽는다. 프로퍼티를 직접 접근하지 않으므로
// getter가 실행되지 않으며, accessor/Proxy trap throw/심볼 키/비열거 키는 거부한다.
// requiredKeys가 있으면 정확히 그 키 집합이어야 하고, 없으면 allowedKeys 부분집합이어야 한다.
function snapshotObject(obj, allowedKeys, requiredKeys) {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, reason: 'INVALID_OBJECT' };
  }
  let proto;
  let descriptors;
  try {
    proto = Object.getPrototypeOf(obj);
    descriptors = Object.getOwnPropertyDescriptors(obj);
  } catch {
    return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  }
  if (proto !== Object.prototype && proto !== null) {
    return { ok: false, reason: 'INVALID_PROTOTYPE' };
  }
  const keys = Reflect.ownKeys(descriptors);
  const values = {};
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (typeof key !== 'string' || allowedKeys.indexOf(key) === -1) {
      return { ok: false, reason: 'UNEXPECTED_KEY' };
    }
    const desc = descriptors[key];
    if (typeof desc.get === 'function' || typeof desc.set === 'function') {
      return { ok: false, reason: 'ACCESSOR_FORBIDDEN' };
    }
    if (!desc.enumerable) {
      return { ok: false, reason: 'NON_ENUMERABLE_KEY' };
    }
    values[key] = desc.value;
  }
  if (requiredKeys) {
    for (let i = 0; i < requiredKeys.length; i += 1) {
      if (!Object.prototype.hasOwnProperty.call(values, requiredKeys[i])) {
        return { ok: false, reason: 'MISSING_KEY' };
      }
    }
  }
  return { ok: true, values };
}

// 배열을 descriptor snapshot으로 복사·검증한다. iterator/요소 직접 접근을 쓰지 않으므로
// 요소 getter나 Proxy trap이 실행되지 않는다. 구멍(hole)/추가 키/중복/상한 초과는 거부한다.
function snapshotIdArray(value, maxLength) {
  if (!Array.isArray(value)) return { ok: false, reason: 'INVALID_ARRAY' };
  let proto;
  let descriptors;
  try {
    proto = Object.getPrototypeOf(value);
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch {
    return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  }
  if (proto !== Array.prototype) return { ok: false, reason: 'INVALID_PROTOTYPE' };
  const lengthDesc = descriptors.length;
  if (!lengthDesc
    || typeof lengthDesc.get === 'function'
    || typeof lengthDesc.set === 'function'
    || !Number.isInteger(lengthDesc.value)
    || lengthDesc.value < 0) {
    return { ok: false, reason: 'INVALID_ARRAY_LENGTH' };
  }
  const length = lengthDesc.value;
  if (length > maxLength) return { ok: false, reason: 'ARRAY_TOO_LONG' };
  const keys = Reflect.ownKeys(descriptors);
  if (keys.length !== length + 1) return { ok: false, reason: 'UNEXPECTED_ARRAY_KEY' };
  const copy = [];
  const seen = new Set();
  for (let i = 0; i < length; i += 1) {
    const desc = descriptors[String(i)];
    if (!desc) return { ok: false, reason: 'ARRAY_HOLE' };
    if (typeof desc.get === 'function' || typeof desc.set === 'function') {
      return { ok: false, reason: 'ACCESSOR_FORBIDDEN' };
    }
    if (!desc.enumerable) return { ok: false, reason: 'NON_ENUMERABLE_KEY' };
    if (!isValidId(desc.value)) return { ok: false, reason: 'INVALID_ID_IN_ARRAY' };
    if (seen.has(desc.value)) return { ok: false, reason: 'DUPLICATE_ID_IN_ARRAY' };
    seen.add(desc.value);
    copy.push(desc.value);
  }
  return { ok: true, values: copy };
}

// state 전체 검증: fsm enum, stage 0..3, bounded 배열 snapshot, tick/seed,
// 그리고 fsm/stage/currentNightId/completed 사이의 일관성까지 확인한다.
function snapshotState(state) {
  const snap = snapshotObject(state, STATE_KEYS, STATE_KEYS);
  if (!snap.ok) return snap;
  const v = snap.values;

  if (v.npcId !== 'night_herald') return { ok: false, reason: 'INVALID_NPC_ID' };
  if (HERALD_FSM_STATES.indexOf(v.fsm) === -1) return { ok: false, reason: 'INVALID_FSM' };
  if (v.activeSpotId !== null
    && v.activeSpotId !== 'west_gate_shadow'
    && v.activeSpotId !== 'watchtower_alcove') {
    return { ok: false, reason: 'INVALID_ACTIVE_SPOT' };
  }
  if (!Number.isInteger(v.decreeStage)
    || v.decreeStage < 0
    || v.decreeStage > TOTAL_DECREE_STAGES) {
    return { ok: false, reason: 'INVALID_DECREE_STAGE' };
  }
  if (v.currentNightId !== null && !isValidId(v.currentNightId)) {
    return { ok: false, reason: 'INVALID_CURRENT_NIGHT_ID' };
  }
  if (v.lastSessionId !== null && !isValidId(v.lastSessionId)) {
    return { ok: false, reason: 'INVALID_LAST_SESSION_ID' };
  }
  if (!Number.isInteger(v.seed) || v.seed < 0 || v.seed > 0xffffffff) {
    return { ok: false, reason: 'INVALID_SEED' };
  }
  if (!Number.isInteger(v.tickCount)
    || v.tickCount < 0
    || v.tickCount >= Number.MAX_SAFE_INTEGER) {
    return { ok: false, reason: 'INVALID_TICK_COUNT' };
  }

  const completed = snapshotIdArray(v.completedNightIds, MAX_COMPLETED_NIGHT_IDS);
  if (!completed.ok) return { ok: false, reason: `INVALID_COMPLETED_NIGHT_IDS:${completed.reason}` };
  const receipts = snapshotIdArray(v.processedReceiptIds, MAX_PROCESSED_RECEIPT_IDS);
  if (!receipts.ok) return { ok: false, reason: `INVALID_PROCESSED_RECEIPT_IDS:${receipts.reason}` };
  const fragments = snapshotIdArray(v.deliveredFragmentUids, MAX_DELIVERED_FRAGMENT_UIDS);
  if (!fragments.ok) return { ok: false, reason: `INVALID_DELIVERED_FRAGMENT_UIDS:${fragments.reason}` };
  // 전달 1회마다 receipt/fragment가 쌍으로 쌓이므로 길이가 같아야 한다.
  if (receipts.values.length !== fragments.values.length) {
    return { ok: false, reason: 'RECEIPT_FRAGMENT_LENGTH_MISMATCH' };
  }

  const currentCompleted = v.currentNightId !== null
    && completed.values.indexOf(v.currentNightId) !== -1;
  if (v.fsm === 'Hidden') {
    if (v.activeSpotId !== null || v.decreeStage !== 0
      || v.currentNightId !== null || v.lastSessionId !== null) {
      return { ok: false, reason: 'INCONSISTENT_HIDDEN_STATE' };
    }
  } else if (v.fsm === 'Appeared') {
    if (v.activeSpotId === null || v.decreeStage !== 0
      || v.currentNightId === null || v.lastSessionId !== null || currentCompleted) {
      return { ok: false, reason: 'INCONSISTENT_APPEARED_STATE' };
    }
  } else if (v.fsm === 'WaitingFragment') {
    if (v.activeSpotId === null || v.decreeStage < 1
      || v.decreeStage >= TOTAL_DECREE_STAGES
      || v.currentNightId === null || v.lastSessionId === null || currentCompleted) {
      return { ok: false, reason: 'INCONSISTENT_WAITING_STATE' };
    }
  } else { // Completed
    if (v.decreeStage !== TOTAL_DECREE_STAGES
      || v.currentNightId === null || !currentCompleted) {
      return { ok: false, reason: 'INCONSISTENT_COMPLETED_STATE' };
    }
  }

  return {
    ok: true,
    values: {
      npcId: v.npcId,
      fsm: v.fsm,
      activeSpotId: v.activeSpotId,
      decreeStage: v.decreeStage,
      currentNightId: v.currentNightId,
      lastSessionId: v.lastSessionId,
      completedNightIds: completed.values,
      processedReceiptIds: receipts.values,
      deliveredFragmentUids: fragments.values,
      seed: v.seed,
      tickCount: v.tickCount,
    },
  };
}

function appendBounded(list, value, maxLength) {
  // 삭제(eviction)하면 오래된 receipt/fragment/완료 밤이 재사용될 수 있어 금지.
  if (list.length >= maxLength) return null;
  return list.concat([value]);
}

export function isNightWindow(hour) {
  if (typeof hour !== 'number' || !Number.isFinite(hour) || hour < 0 || hour >= 24) {
    return false;
  }
  return hour >= NIGHT_START_HOUR || hour < NIGHT_END_HOUR;
}

// 해질녘 기준 canonical nightId. 자정 이후 새벽(hour < 6)은 전날 밤에 속한다.
// 그 외 시간대(낮 포함)는 그날 해질녘에 시작하는 밤으로 본다.
export function canonicalNightIdFor(dayIndex, hour) {
  if (!Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex > MAX_DAY_INDEX) return null;
  if (typeof hour !== 'number' || !Number.isFinite(hour) || hour < 0 || hour >= 24) return null;
  const nightDay = hour < NIGHT_END_HOUR ? dayIndex - 1 : dayIndex;
  if (nightDay < 0) return null;
  return `night_${nightDay}`;
}

export function createNightHeraldState(seed = 6101) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return fail('INVALID_SEED');
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    verified: VERIFIED,
    applied: APPLIED,
    state: {
      npcId: 'night_herald',
      fsm: 'Hidden',
      activeSpotId: null,
      decreeStage: 0,
      currentNightId: null,
      lastSessionId: null,
      completedNightIds: [],
      processedReceiptIds: [],
      deliveredFragmentUids: [],
      seed,
      tickCount: 0,
    },
  });
}

export function stepNightHerald(state, input) {
  const stateSnap = snapshotState(state);
  if (!stateSnap.ok) return fail(`INVALID_STATE:${stateSnap.reason}`);
  const s = stateSnap.values;

  const inputSnap = snapshotObject(input, INPUT_KEYS, ['hour', 'nightId']);
  if (!inputSnap.ok) return fail(`INVALID_INPUT:${inputSnap.reason}`);
  const inp = inputSnap.values;

  const hour = inp.hour;
  if (typeof hour !== 'number' || !Number.isFinite(hour) || hour < 0 || hour >= 24) {
    return fail('INVALID_HOUR');
  }
  const nightId = inp.nightId;
  if (!isValidId(nightId)) return fail('INVALID_NIGHT_ID');

  if (Object.prototype.hasOwnProperty.call(inp, 'dayIndex')) {
    if (!Number.isInteger(inp.dayIndex) || inp.dayIndex < 0 || inp.dayIndex > MAX_DAY_INDEX) {
      return fail('INVALID_DAY_INDEX');
    }
    if (canonicalNightIdFor(inp.dayIndex, hour) !== nightId) {
      return fail('CANONICAL_NIGHT_ID_MISMATCH');
    }
  }

  let preferredSpotId = null;
  if (Object.prototype.hasOwnProperty.call(inp, 'preferredSpotId')) {
    if (inp.preferredSpotId !== 'west_gate_shadow'
      && inp.preferredSpotId !== 'watchtower_alcove') {
      return fail('INVALID_PREFERRED_SPOT');
    }
    preferredSpotId = inp.preferredSpotId;
  }

  let delivery = null;
  if (Object.prototype.hasOwnProperty.call(inp, 'deliverFragment')) {
    const deliverySnap = snapshotObject(inp.deliverFragment, DELIVERY_KEYS, DELIVERY_KEYS);
    if (!deliverySnap.ok) return fail(`INVALID_DELIVERY:${deliverySnap.reason}`);
    delivery = deliverySnap.values;
    if (!isValidId(delivery.fragmentUid)) return fail('INVALID_FRAGMENT_UID');
    if (!isValidId(delivery.sessionId)) return fail('INVALID_SESSION_ID');
    if (!isValidId(delivery.receiptId)) return fail('INVALID_RECEIPT_ID');
    if (!isValidId(delivery.nightId)) return fail('INVALID_DELIVERY_NIGHT_ID');
    if (delivery.nightId !== nightId) return fail('DELIVERY_NIGHT_ID_MISMATCH');
    if (s.processedReceiptIds.indexOf(delivery.receiptId) !== -1) {
      return fail('DUPLICATE_RECEIPT_ID');
    }
    if (s.deliveredFragmentUids.indexOf(delivery.fragmentUid) !== -1) {
      return fail('DUPLICATE_FRAGMENT_UID');
    }
  }

  const events = [];
  let fsm = s.fsm;
  let activeSpotId = s.activeSpotId;
  let decreeStage = s.decreeStage;
  let currentNightId = s.currentNightId;
  let lastSessionId = s.lastSessionId;
  let completedNightIds = s.completedNightIds;
  let processedReceiptIds = s.processedReceiptIds;
  let deliveredFragmentUids = s.deliveredFragmentUids;

  if (!isNightWindow(hour)) {
    if (delivery) return fail('DELIVERY_OUTSIDE_NIGHT_WINDOW');
    // 새벽: 전령은 사라지고 그 밤의 stage는 리셋된다. 완료 기록은 유지된다.
    if (fsm !== 'Hidden' || decreeStage !== 0 || currentNightId !== null) {
      events.push('HERALD_VANISHED_DAWN');
      if (decreeStage !== 0) events.push('DECREE_STAGE_RESET:DAWN');
    }
    fsm = 'Hidden';
    activeSpotId = null;
    decreeStage = 0;
    currentNightId = null;
    lastSessionId = null;
  } else if (completedNightIds.indexOf(nightId) !== -1) {
    // 완료한 밤은 재완료할 수 없다. 새 조각 전달도 거부한다.
    if (delivery) return fail('ALREADY_COMPLETED_NIGHT');
    fsm = 'Completed';
    decreeStage = TOTAL_DECREE_STAGES;
    if (currentNightId !== nightId) {
      // 새벽 리셋 후 같은 밤으로 되돌아온 경우 등: 위치/세션은 복원하지 않는다.
      activeSpotId = null;
      lastSessionId = null;
    }
    currentNightId = nightId;
  } else {
    if (currentNightId !== null && currentNightId !== nightId) {
      // 새 밤: 이전 밤의 stage를 이어받지 않는다 (새벽 틱을 놓쳤어도 마찬가지).
      events.push(`HERALD_NEW_NIGHT:${nightId}`);
      if (decreeStage !== 0) events.push('DECREE_STAGE_RESET:NEW_NIGHT');
      fsm = 'Hidden';
      activeSpotId = null;
      decreeStage = 0;
      currentNightId = null;
      lastSessionId = null;
    }
    if (fsm === 'Hidden') {
      activeSpotId = preferredSpotId || 'west_gate_shadow';
      fsm = 'Appeared';
      currentNightId = nightId;
      events.push(`HERALD_APPEARED:${activeSpotId}`);
    }
    if (delivery) {
      if (processedReceiptIds.length >= MAX_PROCESSED_RECEIPT_IDS
        || deliveredFragmentUids.length >= MAX_DELIVERED_FRAGMENT_UIDS
        || (decreeStage + 1 >= TOTAL_DECREE_STAGES
          && completedNightIds.length >= MAX_COMPLETED_NIGHT_IDS)) {
        return fail('LEDGER_FULL_HOST_CHECKPOINT_REQUIRED');
      }
      decreeStage += 1;
      processedReceiptIds = appendBounded(
        processedReceiptIds, delivery.receiptId, MAX_PROCESSED_RECEIPT_IDS,
      );
      deliveredFragmentUids = appendBounded(
        deliveredFragmentUids, delivery.fragmentUid, MAX_DELIVERED_FRAGMENT_UIDS,
      );
      lastSessionId = delivery.sessionId;
      currentNightId = nightId;
      events.push(`DECREE_FRAGMENT_DELIVERED:${decreeStage}`);
      if (decreeStage >= TOTAL_DECREE_STAGES) {
        fsm = 'Completed';
        completedNightIds = appendBounded(
          completedNightIds, nightId, MAX_COMPLETED_NIGHT_IDS,
        );
        events.push(`HERALD_DECREE_COMPLETE:${nightId}`);
      } else {
        fsm = 'WaitingFragment';
      }
    }
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    verified: VERIFIED,
    applied: APPLIED,
    events,
    state: {
      npcId: s.npcId,
      fsm,
      activeSpotId,
      decreeStage,
      currentNightId,
      lastSessionId,
      completedNightIds,
      processedReceiptIds,
      deliveredFragmentUids,
      seed: s.seed,
      tickCount: s.tickCount + 1,
    },
  });
}
