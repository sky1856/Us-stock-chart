export const MODULE_ID = 'ai_resident_npc_daily_v1';
// v1.2.0: revoked Proxy 등 외부 입력 예외를 try 경계에서 fail-closed
// { ok:false }로 변환 (Array.isArray 자체가 던지는 경우 포함). 시간대
// 경계(morning/day/sunset/night)와 정착 전이 규칙은 v1.1.0 그대로 유지.
export const VERSION = '1.2.0';

// Canonical settler household (정본). No other householdId is accepted.
export const SETTLER_HOUSEHOLD_ID = 'settler_family_1';

// Canonical time bands (#768): morning[06,10) day[10,16.5)
// sunset[16.5,19.5) night[19.5,06).
export const TIME_BANDS = Object.freeze([
  Object.freeze({ id: 'morning', startHour: 6, endHour: 10 }),
  Object.freeze({ id: 'day', startHour: 10, endHour: 16.5 }),
  Object.freeze({ id: 'sunset', startHour: 16.5, endHour: 19.5 }),
  Object.freeze({ id: 'night', startHour: 19.5, endHour: 6 }),
]);

// morning reuses the day activity/place for every resident.
export const RESIDENT_SCHEDULES = Object.freeze([
  Object.freeze({ id: 'bran', labelKo: '브란', morning: 'forge_anvil', day: 'forge_anvil', sunset: 'forge_cooling', night: 'inn_hearth' }),
  Object.freeze({ id: 'innkeeper', labelKo: '여관주인', morning: 'inn_counter', day: 'inn_counter', sunset: 'inn_serving', night: 'inn_upstairs' }),
  Object.freeze({ id: 'grocer', labelKo: '잡화상', morning: 'market_stall', day: 'market_stall', sunset: 'store_closing', night: 'store_home' }),
  Object.freeze({ id: 'farmer', labelKo: '농부', morning: 'east_field', day: 'east_field', sunset: 'village_well', night: 'farm_cabin' }),
  Object.freeze({ id: 'child', labelKo: '아이', morning: 'village_square', day: 'village_square', sunset: 'campfire_story', night: 'home_sleep' }),
]);

const STAGES = new Set(['arrived', 'housed', 'settled']);

// Descriptor-only snapshot read: never invokes getters, and a throwing
// Proxy trap fails closed instead of leaking a partially read value.
// Array.isArray throws on a revoked Proxy; never call it unguarded on
// external input.
function safeIsArray(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function readOwnValue(obj, key) {
  if (obj === null || typeof obj !== 'object' || safeIsArray(obj)) {
    return { ok: false, reason: 'INVALID_OBJECT' };
  }
  let desc;
  try {
    desc = Object.getOwnPropertyDescriptor(obj, key);
  } catch {
    return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  }
  if (!desc) return { ok: true, exists: false, value: undefined };
  if (typeof desc.get === 'function' || typeof desc.set === 'function') {
    return { ok: false, reason: 'ACCESSOR_FORBIDDEN' };
  }
  return { ok: true, exists: true, value: desc.value };
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

function fail(reason) {
  return deepFreeze({ ok: false, moduleId: MODULE_ID, version: VERSION, reason });
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0 && value === value.trim();
}

// Snapshot a receipt's named fields via descriptors only.
// Returns { ok:false } on getter/Proxy, otherwise
// { ok:true, present, valid, value } where value is a fresh copy (or null).
// `valid` additionally requires the canonical householdId and, for a house
// receipt, a houseId; ids must be non-empty strings.
function snapshotReceipt(raw, { requireHouseId }) {
  if (raw === null || raw === undefined) {
    return { ok: true, present: false, valid: false, value: null };
  }
  if (typeof raw !== 'object' || safeIsArray(raw)) {
    return { ok: true, present: true, valid: false, value: null };
  }
  const fields = requireHouseId ? ['id', 'householdId', 'houseId'] : ['id', 'householdId'];
  const value = {};
  for (const field of fields) {
    const r = readOwnValue(raw, field);
    if (!r.ok) return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    value[field] = r.value;
  }
  const valid = isNonEmptyString(value.id)
    && value.householdId === SETTLER_HOUSEHOLD_ID
    && (!requireHouseId || isNonEmptyString(value.houseId));
  return { ok: true, present: true, valid, value: valid ? value : null };
}

// Snapshot + validate a settler state. Fail-closed on getter/Proxy anywhere
// in state or its receipts, on a non-canonical householdId, and on any
// stage/receipt inconsistency:
//   arrived: neither receipt present
//   housed:  valid houseReceipt, no settlementReceipt
//   settled: valid houseReceipt + valid settlementReceipt, distinct ids
// A forged { stage:'housed' } without a houseReceipt is therefore rejected
// instead of being allowed to settle.
function snapshotState(state) {
  if (!state || typeof state !== 'object' || safeIsArray(state)) {
    return { ok: false, reason: 'INVALID_INPUT' };
  }
  const snapshot = {};
  for (const field of ['householdId', 'stage', 'houseReceipt', 'settlementReceipt']) {
    const r = readOwnValue(state, field);
    if (!r.ok) return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    snapshot[field] = r.value;
  }
  if (snapshot.householdId !== SETTLER_HOUSEHOLD_ID) {
    return { ok: false, reason: 'INVALID_HOUSEHOLD' };
  }
  if (!STAGES.has(snapshot.stage)) {
    return { ok: false, reason: 'INCONSISTENT_STATE' };
  }
  const house = snapshotReceipt(snapshot.houseReceipt, { requireHouseId: true });
  if (!house.ok) return house;
  const settlement = snapshotReceipt(snapshot.settlementReceipt, { requireHouseId: false });
  if (!settlement.ok) return settlement;

  const consistent = (snapshot.stage === 'arrived' && !house.present && !settlement.present)
    || (snapshot.stage === 'housed' && house.valid && !settlement.present)
    || (snapshot.stage === 'settled' && house.valid && settlement.valid
      && house.value.id !== settlement.value.id);
  if (!consistent) return { ok: false, reason: 'INCONSISTENT_STATE' };

  return {
    ok: true,
    householdId: snapshot.householdId,
    stage: snapshot.stage,
    houseReceipt: house.value,
    settlementReceipt: settlement.value,
  };
}

function resolveTimeBandImpl(hour) {
  if (typeof hour !== 'number' || !Number.isFinite(hour) || hour < 0 || hour >= 24) {
    return null;
  }
  if (hour >= 6 && hour < 10) return 'morning';
  if (hour >= 10 && hour < 16.5) return 'day';
  if (hour >= 16.5 && hour < 19.5) return 'sunset';
  return 'night';
}

function createSettlerStateImpl() {
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      householdId: SETTLER_HOUSEHOLD_ID,
      stage: 'arrived', // arrived -> housed -> settled
      houseReceipt: null,
      settlementReceipt: null,
    },
  });
}

function evaluateResidentDayImpl(input) {
  if (!input || typeof input !== 'object' || safeIsArray(input)) {
    return fail('INVALID_INPUT');
  }
  const rHour = readOwnValue(input, 'hour');
  if (!rHour.ok) return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  const band = resolveTimeBand(rHour.value);
  if (!band) return fail('INVALID_HOUR');
  // Schedule values are place ids; expose the same id as both the activity
  // and the placeId so the host can place the NPC without a second lookup.
  const assignments = RESIDENT_SCHEDULES.map((npc) => ({
    id: npc.id,
    labelKo: npc.labelKo,
    activity: npc[band],
    placeId: npc[band],
  }));
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    timeBand: band,
    assignments,
  });
}

function advanceSettlerImpl(state, input) {
  if (!input || typeof input !== 'object' || safeIsArray(input)) {
    return fail('INVALID_INPUT');
  }
  const current = snapshotState(state);
  if (!current.ok) return fail(current.reason);

  const rAction = readOwnValue(input, 'action');
  if (!rAction.ok) return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  const action = rAction.value;

  if (action === 'assign_house' && current.stage === 'arrived') {
    const rReceipt = readOwnValue(input, 'houseReceipt');
    if (!rReceipt.ok) return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
    const house = snapshotReceipt(rReceipt.value, { requireHouseId: true });
    if (!house.ok) return fail(house.reason);
    if (!house.valid) return fail('INVALID_HOUSE_RECEIPT');
    return deepFreeze({
      ok: true,
      moduleId: MODULE_ID,
      version: VERSION,
      state: {
        householdId: SETTLER_HOUSEHOLD_ID,
        stage: 'housed',
        houseReceipt: house.value,
        settlementReceipt: null,
      },
    });
  }

  if (action === 'complete_settlement' && current.stage === 'housed') {
    const rReceipt = readOwnValue(input, 'settlementReceipt');
    if (!rReceipt.ok) return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
    const settlement = snapshotReceipt(rReceipt.value, { requireHouseId: false });
    if (!settlement.ok) return fail(settlement.reason);
    if (!settlement.valid) return fail('INVALID_SETTLEMENT_RECEIPT');
    if (settlement.value.id === current.houseReceipt.id) {
      return fail('RECEIPT_ID_CONFLICT');
    }
    return deepFreeze({
      ok: true,
      moduleId: MODULE_ID,
      version: VERSION,
      state: {
        householdId: SETTLER_HOUSEHOLD_ID,
        stage: 'settled',
        houseReceipt: current.houseReceipt,
        settlementReceipt: settlement.value,
      },
    });
  }

  return fail('INVALID_TRANSITION');
}

// Try boundary: hostile input (revoked Proxy, throwing traps) fails
// closed instead of propagating an exception to the host.
export function resolveTimeBand(hour) {
  try {
    return resolveTimeBandImpl(hour);
  } catch {
    return null;
  }
}

export function createSettlerState() {
  try {
    return createSettlerStateImpl();
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}

export function evaluateResidentDay(input) {
  try {
    return evaluateResidentDayImpl(input);
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}

export function advanceSettler(state, input) {
  try {
    return advanceSettlerImpl(state, input);
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}
