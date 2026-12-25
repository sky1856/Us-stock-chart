// lantern_world_resonance_v1.js
// 등불 안전지대 + 유품 공명(5초) + 동료 3인 반응 순수 로직.
// DOM/I/O/난수/시계 읽기 없음. 시간(atMs)과 위치는 호출자가 주입한다.
//
// 계약:
// - 안전지대: 등불이 켜져 있고 거리 <= SAFE_ZONE_RADIUS_METERS(12m)일 때만
//   inside=true. <= CORE_RADIUS_METERS(4m)는 tier='core', 그 밖 안전권은
//   'safe', 반경 밖 'outside', 꺼진 등불은 거리와 무관하게 'unlit'.
//   inside일 때만 적 진입/스폰 차단(hostileEntryBlocked/spawnBlocked)과
//   공명 시작이 허용된다. 경계값(정확히 12m/4m)은 안쪽으로 포함한다.
// - 유품 공명: start_resonance는 등불 점등 + 안전지대 안일 때만 수락되고
//   정확히 RESONANCE_DURATION_MS(5000ms) 뒤 endsAtMs에 완료된다.
//   advanceResonance() 틱이 중간 지점(2500ms) 반응을 1회, 완료 반응/효과를
//   1회만 방출한다(반복 틱·중복 완료 없음). 틱 시점에 안전지대 밖이거나
//   등불이 꺼졌으면 interrupted로 전이하고 완료 효과는 방출되지 않는다.
//   interrupted 후에는 새 eventId로 재시작할 수 있고, completed는 종단이다.
// - 동료 3인: 상태 생성 시 서로 다른 companionId 정확히 3개를 확정한다.
//   반응은 슬롯 순서(0/1/2)별 고정 템플릿으로, 시작/중간/완료/중단
//   트리거마다 3인 전원의 반응이 한 번씩 방출된다. 동료 정체성/이름은
//   본편 확정 전이라 발명하지 않고 id만 운반한다.
// - 공통 eventId: 모든 이벤트는 eventId 필수. 수락된 eventId 재전송은
//   duplicate로 중복 제거되고, 거부된 이벤트는 eventId를 소비하지 않는다.
// - 시간 역행 금지: atMs는 마지막 수락 시각(lastAtMs)보다 작을 수 없다.
// - fail-closed: 공개 함수는 throw하지 않는다. 잘못된 입력은
//   { ok:false, code, state } 로 반환하고, 상태 자체가 무효면 state:null.
//   입력은 mutate하지 않으며 accessor(getter)·비열거/심볼/미지 키는
//   getter를 호출하지 않고 거부한다. 반환 상태는 deep-frozen 복사본이다.
// - 본편 배선·실기기 검증은 이 모듈 범위 밖(module-qa-only).
// - 미인증 계약(순수 검사와 분리): 영구 안전지대 변신과 주민 이주
//   데이터/저장 연결은 이 모듈이 구현·인증하지 않는다(not-verified,
//   certified:false, 본편 데이터/저장 미연결). 상태·효과·직렬화에 해당
//   필드가 없으며, 공명 완료가 영구 변신이나 주민 이주를 뜻하지 않는다.
//   본편이 별도 데이터·저장 계약과 검증을 갖추기 전까지 완료로 취급 금지.

function deepFreeze(value) {
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

// 미인증 계약: 순수 로직 검사의 통과 범위가 아니다. 본편 데이터/저장
// 연결이 생기기 전까지 status/certified를 올리지 않는다.
export const UNVERIFIED_CONTRACTS = deepFreeze([
  {
    id: 'permanent_safe_zone_transformation',
    labelKo: '영구 안전지대 변신',
    status: 'not-verified',
    certified: false,
    implementedInModule: false,
    hostDataSaveIntegration: 'not-connected',
  },
  {
    id: 'resident_migration_data_save',
    labelKo: '주민 이주 데이터/저장 연결',
    status: 'not-verified',
    certified: false,
    implementedInModule: false,
    hostDataSaveIntegration: 'not-connected',
  },
]);

export const BLOCK_META = deepFreeze({
  id: 'lantern_world_resonance_v1',
  version: '1.0.0',
  name: '등불 안전지대·유품 공명·동료 반응',
  deterministic: true,
  safeZoneRadiusMeters: 12,
  coreRadiusMeters: 4,
  resonanceDurationMs: 5000,
  companionCount: 3,
  verification: { module: 'module-qa-only', integration: 'not-verified', device: 'not-verified' },
  unverifiedContracts: UNVERIFIED_CONTRACTS,
});

export const SAFE_ZONE_RADIUS_METERS = 12;
export const CORE_RADIUS_METERS = 4;
export const RESONANCE_DURATION_MS = 5000;
export const RESONANCE_MIDPOINT_MS = 2500;
export const COMPANION_COUNT = 3;
export const EVENT_KEY_MAX_LENGTH = 80;
const MAX_PROCESSED_EVENT_IDS = 64;
const POSITION_LIMIT = 10000;

const EVENT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_:\-]{0,79}$/;
const ID_PATTERN = /^[a-z][a-z0-9_]{1,47}$/;
export function isValidEventKey(value) {
  return typeof value === 'string' && EVENT_ID_PATTERN.test(value)
    && value !== '__proto__' && value !== 'constructor' && value !== 'prototype';
}
export function isValidId(value) {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

// 동료 슬롯별 반응 템플릿. 트리거마다 3슬롯 전원이 각자 다르게 반응한다.
export const COMPANION_REACTIONS = deepFreeze({
  started: [
    { slot: 0, stance: 'guard', lineKo: '등불 곁에 서서 사방을 경계한다.' },
    { slot: 1, stance: 'watch', lineKo: '유품에서 번지는 빛의 결을 살핀다.' },
    { slot: 2, stance: 'steady', lineKo: '숨을 고르며 공명이 흔들리지 않게 받친다.' },
  ],
  midpoint: [
    { slot: 0, stance: 'guard', lineKo: '안전지대 경계 너머의 기척을 향해 무기를 낮추지 않는다.' },
    { slot: 1, stance: 'watch', lineKo: '빛이 절반쯤 차오른 것을 확인하고 짧게 알린다.' },
    { slot: 2, stance: 'steady', lineKo: '등불 심지가 흔들리자 손으로 바람을 막는다.' },
  ],
  completed: [
    { slot: 0, stance: 'relief', lineKo: '경계를 풀고 등불 쪽으로 한 걸음 물러선다.' },
    { slot: 1, stance: 'awe', lineKo: '공명이 남긴 잔향을 오래 바라본다.' },
    { slot: 2, stance: 'relief', lineKo: '유품을 향해 고개를 숙이고 숨을 내쉰다.' },
  ],
  interrupted: [
    { slot: 0, stance: 'alert', lineKo: '끊긴 공명에 즉시 경계 태세로 돌아간다.' },
    { slot: 1, stance: 'alert', lineKo: '빛이 흩어진 방향을 가리키며 물러서자고 한다.' },
    { slot: 2, stance: 'steady', lineKo: '등불부터 다시 살피자고 차분히 말한다.' },
  ],
});
export const REACTION_TRIGGERS = deepFreeze(Object.keys(COMPANION_REACTIONS));

// --- 입력 스냅샷: own data descriptor만 읽고 getter는 호출하지 않는다 ---
function snapshot(value, depth = 0) {
  if (value === null || typeof value !== 'object') return { ok: true, value };
  if (depth > 6) return { ok: false };
  if (Array.isArray(value)) {
    const out = [];
    const descriptors = Object.getOwnPropertyDescriptors(value);
    for (const key of Reflect.ownKeys(descriptors)) {
      if (key === 'length') continue;
      if (typeof key !== 'string' || !/^(0|[1-9][0-9]*)$/.test(key)) return { ok: false };
      const d = descriptors[key];
      if (!('value' in d) || !d.enumerable) return { ok: false };
    }
    if (Object.keys(descriptors).length !== value.length + 1) return { ok: false };
    for (let i = 0; i < value.length; i += 1) {
      const item = snapshot(descriptors[String(i)].value, depth + 1);
      if (!item.ok) return { ok: false };
      out.push(item.value);
    }
    return { ok: true, value: out };
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { ok: false };
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const out = {};
  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key !== 'string') return { ok: false };
    const d = descriptors[key];
    if (!('value' in d) || !d.enumerable) return { ok: false };
    const item = snapshot(d.value, depth + 1);
    if (!item.ok) return { ok: false };
    out[key] = item.value;
  }
  return { ok: true, value: out };
}
function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
function exactKeys(obj, allowed) {
  const keys = Object.keys(obj);
  return keys.length === allowed.length && keys.every((k) => allowed.includes(k));
}
function isValidPosition(p) {
  return isPlainObject(p) && exactKeys(p, ['x', 'z'])
    && Number.isFinite(p.x) && Number.isFinite(p.z)
    && Math.abs(p.x) <= POSITION_LIMIT && Math.abs(p.z) <= POSITION_LIMIT;
}
function isValidAtMs(v) {
  return Number.isSafeInteger(v) && v >= 0;
}

// --- 안전지대 판정 (상태 없음) ---
export function evaluateLanternSafeZone(input) {
  const snap = snapshot(input);
  if (!snap.ok || !isPlainObject(snap.value)
    || !exactKeys(snap.value, ['lanternLit', 'lanternPosition', 'actorPosition'])
    || typeof snap.value.lanternLit !== 'boolean'
    || !isValidPosition(snap.value.lanternPosition)
    || !isValidPosition(snap.value.actorPosition)) {
    return deepFreeze({ ok: false, code: 'invalid_input' });
  }
  const { lanternLit, lanternPosition, actorPosition } = snap.value;
  const dx = actorPosition.x - lanternPosition.x;
  const dz = actorPosition.z - lanternPosition.z;
  const distanceMeters = Math.sqrt(dx * dx + dz * dz);
  let tier;
  if (!lanternLit) tier = 'unlit';
  else if (distanceMeters <= CORE_RADIUS_METERS) tier = 'core';
  else if (distanceMeters <= SAFE_ZONE_RADIUS_METERS) tier = 'safe';
  else tier = 'outside';
  const inside = tier === 'core' || tier === 'safe';
  return deepFreeze({
    ok: true,
    inside,
    tier,
    distanceMeters,
    safeZoneRadiusMeters: SAFE_ZONE_RADIUS_METERS,
    hostileEntryBlocked: inside,
    spawnBlocked: inside,
    resonanceAllowed: inside,
  });
}

// --- 상태 ---
const STATE_KEYS = [
  'version', 'lanternId', 'relicId', 'companionIds', 'lanternLit', 'phase',
  'startedAtMs', 'endsAtMs', 'midpointEmitted', 'completedAtMs',
  'interruptCount', 'lastAtMs', 'processedEventIds',
];
const PHASES = ['idle', 'resonating', 'completed', 'interrupted'];

export function createLanternResonanceState(config) {
  const snap = snapshot(config);
  if (!snap.ok || !isPlainObject(snap.value)
    || !exactKeys(snap.value, ['lanternId', 'relicId', 'companionIds'])
    || !isValidId(snap.value.lanternId) || !isValidId(snap.value.relicId)
    || !Array.isArray(snap.value.companionIds)
    || snap.value.companionIds.length !== COMPANION_COUNT
    || !snap.value.companionIds.every(isValidId)
    || new Set(snap.value.companionIds).size !== COMPANION_COUNT) {
    return null;
  }
  return deepFreeze({
    version: 1,
    lanternId: snap.value.lanternId,
    relicId: snap.value.relicId,
    companionIds: [...snap.value.companionIds],
    lanternLit: false,
    phase: 'idle',
    startedAtMs: null,
    endsAtMs: null,
    midpointEmitted: false,
    completedAtMs: null,
    interruptCount: 0,
    lastAtMs: null,
    processedEventIds: [],
  });
}

function validateStateValue(s) {
  if (!isPlainObject(s) || !exactKeys(s, STATE_KEYS) || s.version !== 1) return false;
  if (!isValidId(s.lanternId) || !isValidId(s.relicId)) return false;
  if (!Array.isArray(s.companionIds) || s.companionIds.length !== COMPANION_COUNT
    || !s.companionIds.every(isValidId)
    || new Set(s.companionIds).size !== COMPANION_COUNT) return false;
  if (typeof s.lanternLit !== 'boolean' || !PHASES.includes(s.phase)) return false;
  if (typeof s.midpointEmitted !== 'boolean') return false;
  if (!Number.isSafeInteger(s.interruptCount) || s.interruptCount < 0) return false;
  if (!(s.lastAtMs === null || isValidAtMs(s.lastAtMs))) return false;
  if (!Array.isArray(s.processedEventIds)
    || s.processedEventIds.length > MAX_PROCESSED_EVENT_IDS
    || !s.processedEventIds.every(isValidEventKey)
    || new Set(s.processedEventIds).size !== s.processedEventIds.length) return false;
  const hasWindow = isValidAtMs(s.startedAtMs) && isValidAtMs(s.endsAtMs)
    && s.endsAtMs - s.startedAtMs === RESONANCE_DURATION_MS;
  if (s.phase === 'idle') {
    return s.startedAtMs === null && s.endsAtMs === null
      && s.completedAtMs === null && !s.midpointEmitted && s.interruptCount === 0;
  }
  if (s.phase === 'resonating') {
    return hasWindow && s.lanternLit && s.completedAtMs === null
      && s.lastAtMs !== null && s.lastAtMs >= s.startedAtMs && s.lastAtMs < s.endsAtMs;
  }
  if (s.phase === 'interrupted') {
    return hasWindow && s.completedAtMs === null && s.interruptCount >= 1
      && s.lastAtMs !== null && s.lastAtMs >= s.startedAtMs;
  }
  // completed: 종단, 완료 시각은 종료 시각 이상이며 lastAtMs와 일치한다.
  return hasWindow && s.midpointEmitted && isValidAtMs(s.completedAtMs)
    && s.completedAtMs >= s.endsAtMs && s.lastAtMs === s.completedAtMs;
}

export function isValidLanternResonanceState(state) {
  const snap = snapshot(state);
  return snap.ok && validateStateValue(snap.value);
}

function cloneState(s) {
  return deepFreeze({
    ...s,
    companionIds: [...s.companionIds],
    processedEventIds: [...s.processedEventIds],
  });
}
function result(state, fields) {
  return deepFreeze({ state, effects: [], ...fields });
}
function reactionsFor(state, trigger) {
  return COMPANION_REACTIONS[trigger].map((r, i) => ({
    type: 'companion_reaction',
    trigger,
    companionId: state.companionIds[i],
    slot: r.slot,
    stance: r.stance,
    lineKo: r.lineKo,
  }));
}

const EVENT_SPECS = {
  light_lantern: ['type', 'eventId', 'atMs'],
  extinguish_lantern: ['type', 'eventId', 'atMs'],
  start_resonance: ['type', 'eventId', 'atMs', 'lanternPosition', 'actorPosition'],
  interrupt_resonance: ['type', 'eventId', 'atMs', 'reason'],
};
const INTERRUPT_REASONS = ['player_cancel', 'damage', 'scripted'];

export function applyLanternEvent(state, event) {
  const stateSnap = snapshot(state);
  if (!stateSnap.ok || !validateStateValue(stateSnap.value)) {
    return result(null, { ok: false, code: 'invalid_state', changed: false, duplicate: false });
  }
  const s = stateSnap.value;
  const unchanged = cloneState(s);
  const reject = (code) => result(unchanged, { ok: false, code, changed: false, duplicate: false });

  const eventSnap = snapshot(event);
  if (!eventSnap.ok || !isPlainObject(eventSnap.value)
    || typeof eventSnap.value.type !== 'string'
    || !(eventSnap.value.type in EVENT_SPECS)
    || !exactKeys(eventSnap.value, EVENT_SPECS[eventSnap.value.type])
    || !isValidEventKey(eventSnap.value.eventId)
    || !isValidAtMs(eventSnap.value.atMs)) {
    return reject('invalid_event');
  }
  const e = eventSnap.value;
  if (s.processedEventIds.includes(e.eventId)) {
    return result(unchanged, { ok: true, code: 'duplicate', changed: false, duplicate: true });
  }
  if (s.processedEventIds.length >= MAX_PROCESSED_EVENT_IDS) return reject('event_capacity_exceeded');
  if (s.lastAtMs !== null && e.atMs < s.lastAtMs) return reject('time_regression');

  const accept = (patch, effects) => result(
    cloneState({
      ...s, ...patch, lastAtMs: e.atMs,
      processedEventIds: [...s.processedEventIds, e.eventId],
    }),
    { ok: true, code: 'accepted', changed: true, duplicate: false, effects },
  );

  switch (e.type) {
    case 'light_lantern': {
      if (s.lanternLit) return reject('already_lit');
      return accept({ lanternLit: true }, [{ type: 'lantern_lit', lanternId: s.lanternId }]);
    }
    case 'extinguish_lantern': {
      if (!s.lanternLit) return reject('already_unlit');
      if (s.phase === 'resonating') {
        return accept(
          { lanternLit: false, phase: 'interrupted', interruptCount: s.interruptCount + 1 },
          [
            { type: 'lantern_extinguished', lanternId: s.lanternId },
            { type: 'resonance_interrupted', relicId: s.relicId, reason: 'lantern_extinguished', atMs: e.atMs },
            ...reactionsFor(s, 'interrupted'),
          ],
        );
      }
      return accept({ lanternLit: false }, [{ type: 'lantern_extinguished', lanternId: s.lanternId }]);
    }
    case 'start_resonance': {
      if (!isValidPosition(e.lanternPosition) || !isValidPosition(e.actorPosition)) {
        return reject('invalid_event');
      }
      if (s.phase === 'completed') return reject('already_completed');
      if (s.phase === 'resonating') return reject('already_resonating');
      const zone = evaluateLanternSafeZone({
        lanternLit: s.lanternLit,
        lanternPosition: e.lanternPosition,
        actorPosition: e.actorPosition,
      });
      if (!zone.inside) return reject(zone.tier === 'unlit' ? 'lantern_unlit' : 'outside_safe_zone');
      return accept(
        {
          phase: 'resonating', startedAtMs: e.atMs,
          endsAtMs: e.atMs + RESONANCE_DURATION_MS, midpointEmitted: false,
        },
        [
          {
            type: 'resonance_started', relicId: s.relicId,
            startedAtMs: e.atMs, endsAtMs: e.atMs + RESONANCE_DURATION_MS,
            durationMs: RESONANCE_DURATION_MS, tier: zone.tier,
          },
          ...reactionsFor(s, 'started'),
        ],
      );
    }
    case 'interrupt_resonance': {
      if (!INTERRUPT_REASONS.includes(e.reason)) return reject('invalid_event');
      if (s.phase !== 'resonating') return reject('not_resonating');
      return accept(
        { phase: 'interrupted', interruptCount: s.interruptCount + 1 },
        [
          { type: 'resonance_interrupted', relicId: s.relicId, reason: e.reason, atMs: e.atMs },
          ...reactionsFor(s, 'interrupted'),
        ],
      );
    }
    default:
      return reject('invalid_event');
  }
}

// 틱: eventId를 소비하지 않는다. 중간/완료 효과는 상태 플래그·종단 전이로
// 정확히 1회만 방출되므로 같은 틱을 반복해도 중복 방출되지 않는다.
export function advanceResonance(state, tick) {
  const stateSnap = snapshot(state);
  if (!stateSnap.ok || !validateStateValue(stateSnap.value)) {
    return result(null, { ok: false, code: 'invalid_state', changed: false, duplicate: false, progress: null });
  }
  const s = stateSnap.value;
  const unchanged = cloneState(s);
  const tickSnap = snapshot(tick);
  if (!tickSnap.ok || !isPlainObject(tickSnap.value)
    || !exactKeys(tickSnap.value, ['atMs', 'lanternPosition', 'actorPosition'])
    || !isValidAtMs(tickSnap.value.atMs)
    || !isValidPosition(tickSnap.value.lanternPosition)
    || !isValidPosition(tickSnap.value.actorPosition)) {
    return result(unchanged, { ok: false, code: 'invalid_tick', changed: false, duplicate: false, progress: null });
  }
  const t = tickSnap.value;
  if (s.phase !== 'resonating') {
    return result(unchanged, {
      ok: true, code: 'not_resonating', changed: false, duplicate: false,
      progress: s.phase === 'completed' ? 1 : 0,
    });
  }
  if (t.atMs < s.lastAtMs) {
    return result(unchanged, { ok: false, code: 'time_regression', changed: false, duplicate: false, progress: null });
  }
  const elapsedMs = t.atMs - s.startedAtMs;
  const progress = Math.min(1, elapsedMs / RESONANCE_DURATION_MS);
  const zone = evaluateLanternSafeZone({
    lanternLit: s.lanternLit,
    lanternPosition: t.lanternPosition,
    actorPosition: t.actorPosition,
  });
  if (!zone.inside) {
    const next = cloneState({
      ...s, phase: 'interrupted', interruptCount: s.interruptCount + 1, lastAtMs: t.atMs,
    });
    return result(next, {
      ok: true, code: 'interrupted', changed: true, duplicate: false, progress,
      effects: [
        {
          type: 'resonance_interrupted', relicId: s.relicId,
          reason: zone.tier === 'unlit' ? 'lantern_extinguished' : 'left_safe_zone', atMs: t.atMs,
        },
        ...reactionsFor(s, 'interrupted'),
      ],
    });
  }
  if (t.atMs >= s.endsAtMs) {
    const effects = [];
    if (!s.midpointEmitted) effects.push(...reactionsFor(s, 'midpoint'));
    effects.push(
      { type: 'resonance_completed', relicId: s.relicId, completedAtMs: t.atMs, durationMs: RESONANCE_DURATION_MS },
      ...reactionsFor(s, 'completed'),
    );
    const next = cloneState({
      ...s, phase: 'completed', midpointEmitted: true,
      completedAtMs: t.atMs, lastAtMs: t.atMs,
    });
    return result(next, { ok: true, code: 'completed', changed: true, duplicate: false, progress: 1, effects });
  }
  if (!s.midpointEmitted && elapsedMs >= RESONANCE_MIDPOINT_MS) {
    const next = cloneState({ ...s, midpointEmitted: true, lastAtMs: t.atMs });
    return result(next, {
      ok: true, code: 'midpoint', changed: true, duplicate: false, progress,
      effects: reactionsFor(s, 'midpoint'),
    });
  }
  // 변화 없는 틱도 lastAtMs를 전진시켜 시간 역행을 막는다.
  const next = cloneState({ ...s, lastAtMs: t.atMs });
  return result(next, { ok: true, code: 'resonating', changed: t.atMs !== s.lastAtMs, duplicate: false, progress });
}

export function getResonanceProgress(state, atMs) {
  const snap = snapshot(state);
  if (!snap.ok || !validateStateValue(snap.value) || !isValidAtMs(atMs)) return null;
  const s = snap.value;
  if (s.phase === 'completed') return 1;
  if (s.phase !== 'resonating') return 0;
  if (atMs < s.startedAtMs) return null;
  return Math.min(1, (atMs - s.startedAtMs) / RESONANCE_DURATION_MS);
}

export function serializeState(state) {
  const snap = snapshot(state);
  if (!snap.ok || !validateStateValue(snap.value)) return null;
  return JSON.stringify(cloneState(snap.value));
}
export function deserializeState(json) {
  if (typeof json !== 'string' || json.length > 16384) return null;
  let parsed;
  try { parsed = JSON.parse(json); } catch { return null; }
  const snap = snapshot(parsed);
  if (!snap.ok || !validateStateValue(snap.value)) return null;
  return cloneState(snap.value);
}
