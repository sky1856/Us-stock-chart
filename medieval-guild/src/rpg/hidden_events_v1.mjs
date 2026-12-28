// hidden_events_v1.mjs — 순수 로직 히든 이벤트 (렌더/저장/네트워크 없음)
// 계약:
// - fail-closed: 어떤 입력에도 throw 하지 않고 { ok:false, triggered:false } 로 닫힌다.
// - 원본 변형 0: input/state/clues/items 를 절대 수정하지 않고 새 state 를 반환한다.
// - 결정론: 무작위 API 미사용. 변형 선택은 triggerId+eventId 해시(FNV-1a)로만 정한다.
// - 멱등: 같은 triggerId 재호출은 duplicate:true, 보상 재지급 없음, 카운트 불변.
// - 해금키 계약: forge 의 recipeUnlockedByEvent 값과 정확히 같은 문자열을 쓴다.
//   형식은 "event:<event_id>" 고정. 번역/접두사 변형 금지.
//   예) event:rusted_royal_crest, event:smithy_quench_secret,
//       event:market_shadow_dealer, event:bridge_toll_ghost
// - tick 은 호출자가 주는 단조 정수(게임 내 시간 단위). 쿨다운은 tick 차이로만 판정.
// - 원장 계약 (v1.1.0, state version 2; DOT HOLD 보완): 저장 state 는
//   version/triggered/seenTriggerIds/receipts 가 정확히 일치해야 한다.
//   손상·버전 오류·미지 레코드·count/lastTick 불일치·receipt 위조는 항목을
//   버리지 않고 전체를 invalid_state 로 fail-closed 한다 (보상 재지급 방지).
//   state version 1 저장본은 거부한다: 호스트가 명시적으로 migration 해야 한다.
//   undefined/null state 만 신규 상태로 취급한다.
// - 보상은 명세(spec)일 뿐 실제 지급이 아니다. 호스트는 반환 state(receipt 포함)
//   저장과 보상 적용을 한 트랜잭션으로 묶어야 하며, 저장 실패 시 같은
//   triggerId 로 재시도한다. duplicate 응답은 rewards 가 비어 있고 receipt 만
//   대조용으로 돌려준다.
// - requiredItems 정책: 소유 확인만(check_only_not_consumed), 소비하지 않는다.
//   소비가 필요하면 호스트 원장에서 별도로 차감한다.
// - tick 은 safe integer 이고 MAX_TICK 이하이며, 기록된 최대 tick 보다
//   작으면 tick_regressed 로 닫힌다 (전역 단조성).

const ID_RE = /^[a-z][a-z0-9_]{0,63}$/;
const TRIGGER_RE = /^[A-Za-z0-9][A-Za-z0-9_:\-]{0,79}$/;
const DANGEROUS = new Set(['__proto__', 'constructor', 'prototype']);

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

export const TIME_SLOTS = deepFreeze(['dawn', 'day', 'sunset', 'night']);
export const ZONES = deepFreeze([
  'plaza', 'smithy', 'inn', 'market', 'gate', 'ruins', 'bridge', 'camp', 'river',
]);

// 보상 명세: materials[{id,qty}] / blueprints[{id,unlockKey}] / clues[id] / rumors[id]
// unlockKey 는 도면 해금 이벤트에만 존재하며 forge recipeUnlockedByEvent 와 1:1 일치.
export const EVENT_DEFS = deepFreeze([
  {
    id: 'night_messenger', title: '밤의 전령',
    times: ['night'], zones: ['gate'],
    requiredClues: [], requiredItems: [],
    once: true, cooldownTicks: 0, minVisit: 1, maxVisit: 0,
    text: '성문 그림자에서 전령이 봉인된 쪽지를 건넨다.',
    rewards: {
      materials: [],
      blueprints: [],
      clues: ['night_messenger_mark'],
      rumors: ['messenger_route_north'],
    },
  },
  {
    id: 'fountain_wish', title: '분수대 소원',
    times: ['dawn', 'sunset'], zones: ['plaza'],
    requiredClues: [], requiredItems: [{ id: 'lucky_coin', qty: 1 }],
    once: false, cooldownTicks: 24, minVisit: 1, maxVisit: 0,
    text: '동전을 던지자 분수 바닥에서 희미한 빛이 번진다.',
    rewards: {
      materials: [{ id: 'moon_shard', qty: 1 }],
      blueprints: [],
      clues: ['fountain_glimmer'],
      rumors: [],
    },
  },
  {
    id: 'rusted_royal_crest', title: '녹슨 왕실 문장',
    times: ['sunset', 'night'], zones: ['ruins'],
    requiredClues: ['crest_fragment'], requiredItems: [{ id: 'rusted_crest', qty: 1 }],
    once: true, cooldownTicks: 0, minVisit: 1, maxVisit: 0,
    text: '문장의 뒷면에서 전설 도면의 각인이 드러난다.',
    rewards: {
      materials: [{ id: 'royal_steel', qty: 2 }],
      blueprints: [{ id: 'royal_crest_blade', unlockKey: 'event:rusted_royal_crest', recipeId: 'bell_tower_rally_shield' }],
      clues: ['royal_crest_lineage'],
      rumors: [],
    },
  },
  {
    id: 'campfire_rumor', title: '모닥불 뒷소문',
    times: ['night'], zones: ['camp'],
    requiredClues: ['boss_track'], requiredItems: [],
    once: true, cooldownTicks: 0, minVisit: 1, maxVisit: 0,
    text: '모닥불가 뒷소문에서 보스의 약점이 새어 나온다.',
    rewards: {
      materials: [],
      blueprints: [],
      clues: ['boss_weakness_fire'],
      rumors: ['boss_fears_open_flame'],
    },
  },
  {
    id: 'smithy_quench_secret', title: '대장간 담금질 비법',
    times: ['day'], zones: ['smithy'],
    requiredClues: [], requiredItems: [{ id: 'quench_oil', qty: 1 }],
    once: false, cooldownTicks: 48, minVisit: 2, maxVisit: 0,
    text: '재방문한 대장장이가 담금질 비법을 슬쩍 보여준다.',
    rewards: {
      materials: [{ id: 'tempered_iron', qty: 1 }],
      blueprints: [{ id: 'quenched_edge', unlockKey: 'event:smithy_quench_secret', recipeId: 'mist_monastery_fire_rune_staff' }],
      clues: ['quench_timing'],
      rumors: [],
    },
  },
  {
    id: 'inn_bard_verse', title: '여관 음유시인의 절',
    times: ['sunset', 'night'], zones: ['inn'],
    requiredClues: [], requiredItems: [],
    once: false, cooldownTicks: 36, minVisit: 2, maxVisit: 0,
    text: '다시 찾은 여관에서 음유시인이 숨은 절을 부른다.',
    rewards: {
      materials: [],
      blueprints: [],
      clues: ['bard_hidden_verse'],
      rumors: ['old_king_still_listens'],
    },
  },
  {
    id: 'market_shadow_dealer', title: '시장 그림자 상인',
    times: ['night'], zones: ['market'],
    requiredClues: ['shadow_mark'], requiredItems: [{ id: 'shadow_token', qty: 1 }],
    once: true, cooldownTicks: 0, minVisit: 1, maxVisit: 0,
    text: '그림자 상인이 토큰을 보고 금지된 도면을 꺼낸다.',
    rewards: {
      materials: [{ id: 'void_silk', qty: 1 }],
      blueprints: [{ id: 'shadow_weave_cloak', unlockKey: 'event:market_shadow_dealer', recipeId: 'ash_inn_assassin_dagger' }],
      clues: [],
      rumors: ['shadow_market_moves'],
    },
  },
  {
    id: 'bridge_toll_ghost', title: '다리 통행료 유령',
    times: ['dawn', 'night'], zones: ['bridge'],
    requiredClues: [], requiredItems: [],
    once: true, cooldownTicks: 0, minVisit: 2, maxVisit: 0,
    text: '두 번째로 건너는 다리에서 유령이 옛 맹세를 묻는다.',
    rewards: {
      materials: [{ id: 'ghost_coin', qty: 1 }],
      blueprints: [{ id: 'oathbound_guard', unlockKey: 'event:bridge_toll_ghost', recipeId: null }],
      clues: ['bridge_oath'],
      rumors: [],
    },
  },
  {
    id: 'river_moon_mirror', title: '강물 달거울',
    times: ['night'], zones: ['river'],
    requiredClues: [], requiredItems: [{ id: 'empty_vial', qty: 1 }],
    once: false, cooldownTicks: 24, minVisit: 1, maxVisit: 0,
    text: '달이 강물에 정확히 겹칠 때 병에 달빛이 담긴다.',
    rewards: {
      materials: [{ id: 'moonwater', qty: 1 }],
      blueprints: [],
      clues: ['moon_mirror_sign'],
      rumors: [],
    },
  },
  {
    id: 'gate_dawn_patrol', title: '새벽 순찰대',
    times: ['dawn'], zones: ['gate'],
    requiredClues: [], requiredItems: [],
    once: false, cooldownTicks: 24, minVisit: 1, maxVisit: 1,
    text: '첫 새벽 방문에만 순찰대가 지름길을 알려준다.',
    rewards: {
      materials: [{ id: 'trail_ration', qty: 1 }],
      blueprints: [],
      clues: ['patrol_shortcut'],
      rumors: ['patrol_route_changes'],
    },
  },
]);

const EVENT_BY_ID = new Map(EVENT_DEFS.map((d) => [d.id, d]));

// forge recipeUnlockedByEvent 계약표: eventId -> unlockKey (도면 해금 이벤트만)
export const UNLOCK_KEYS = deepFreeze(Object.fromEntries(
  EVENT_DEFS
    .filter((d) => d.rewards.blueprints.length > 0)
    .map((d) => [d.id, d.rewards.blueprints[0].unlockKey]),
));
export const RECIPE_UNLOCK_KEYS = deepFreeze(Object.values(UNLOCK_KEYS));

// blueprint id -> forge recipeId (cross-module contract; the same table for
// the three forge blueprints is pinned in forge_system_v1, cross-import test
// after both Drafts land on main). oathbound_guard has no forge recipe.
export const BLUEPRINT_TO_RECIPE_ID = deepFreeze(Object.fromEntries(
  EVENT_DEFS.flatMap((d) => d.rewards.blueprints.map((b) => [b.id, b.recipeId])),
));
export const HIDDEN_STATE_VERSION = 2;
export const REQUIRED_ITEMS_POLICY = 'check_only_not_consumed';
// Largest tick whose cooldown arithmetic can never overflow a safe integer.
export const MAX_TICK = Number.MAX_SAFE_INTEGER
  - Math.max(...EVENT_DEFS.map((d) => d.cooldownTicks));

export const BLOCK_META = deepFreeze({
  id: 'hidden_events_v1',
  version: '1.1.0',
  kind: 'pure-logic',
  deterministic: true,
  failClosed: true,
  mutatesInput: false,
  times: [...TIME_SLOTS],
  zones: [...ZONES],
  eventCount: EVENT_DEFS.length,
  unlockKeyPrefix: 'event:',
  unlockKeys: [...RECIPE_UNLOCK_KEYS],
  stateVersion: HIDDEN_STATE_VERSION,
  requiredItemsPolicy: REQUIRED_ITEMS_POLICY,
  maxTick: MAX_TICK,
  blueprintToRecipeId: { ...BLUEPRINT_TO_RECIPE_ID },
});

export function unlockKeyForEvent(eventId) {
  try {
    if (typeof eventId !== 'string' || DANGEROUS.has(eventId)) return null;
    return Object.prototype.hasOwnProperty.call(UNLOCK_KEYS, eventId)
      ? UNLOCK_KEYS[eventId] : null;
  } catch { return null; }
}

export function isRecipeUnlockKey(key) {
  try {
    return typeof key === 'string' && RECIPE_UNLOCK_KEYS.includes(key);
  } catch { return false; }
}

// ---------- 안전한 입력 정규화 (getter/프로토타입 방어) ----------

function isPlainish(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function safeGet(obj, key) {
  // getter 가 던지면 호출자 try/catch 가 fail-closed 로 닫는다. 한 번만 읽는다.
  return obj[key];
}

function normalizeClues(raw) {
  const set = new Set();
  if (raw === undefined || raw === null) return set;
  if (!Array.isArray(raw)) return null;
  for (const v of raw) {
    if (typeof v !== 'string' || !ID_RE.test(v) || DANGEROUS.has(v)) return null;
    set.add(v);
  }
  return set;
}

function normalizeItems(raw) {
  const map = Object.create(null);
  if (raw === undefined || raw === null) return map;
  if (Array.isArray(raw)) {
    for (const v of raw) {
      if (typeof v === 'string') {
        if (!ID_RE.test(v) || DANGEROUS.has(v)) return null;
        map[v] = (map[v] || 0) + 1;
      } else if (isPlainish(v)) {
        const id = safeGet(v, 'id');
        const qty = safeGet(v, 'qty');
        if (typeof id !== 'string' || !ID_RE.test(id) || DANGEROUS.has(id)) return null;
        if (!Number.isSafeInteger(qty) || qty < 0) return null;
        if (!Number.isSafeInteger((map[id] || 0) + qty)) return null;
        map[id] = (map[id] || 0) + qty;
      } else return null;
    }
    return map;
  }
  if (isPlainish(raw)) {
    for (const key of Object.keys(raw)) {
      if (!ID_RE.test(key) || DANGEROUS.has(key)) return null;
      const qty = safeGet(raw, key);
      if (!Number.isSafeInteger(qty) || qty < 0) return null;
      map[key] = qty;
    }
    return map;
  }
  return null;
}

function emptyRewards() {
  return { materials: [], blueprints: [], clues: [], rumors: [], unlockKeys: [] };
}

function cloneRewards(r) {
  return {
    materials: r.materials.map((m) => ({ id: m.id, qty: m.qty })),
    blueprints: r.blueprints.map((b) => ({ id: b.id, unlockKey: b.unlockKey, recipeId: b.recipeId })),
    clues: [...r.clues],
    rumors: [...r.rumors],
    unlockKeys: r.blueprints.map((b) => b.unlockKey),
  };
}

function freshState() {
  return { version: HIDDEN_STATE_VERSION, triggered: {}, seenTriggerIds: {}, receipts: {} };
}

function deepEqualPlain(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length
      && a.every((value, index) => deepEqualPlain(value, b[index]));
  }
  if (isPlainish(a) && isPlainish(b)) {
    const keysA = Object.keys(a);
    return keysA.length === Object.keys(b).length
      && keysA.every((key) => Object.prototype.hasOwnProperty.call(b, key)
        && deepEqualPlain(a[key], b[key]));
  }
  return false;
}

function hasExactKeys(obj, allowed) {
  const keys = Object.keys(obj);
  return keys.length === allowed.length
    && keys.every((key) => allowed.includes(key));
}

function isValidTick(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= MAX_TICK;
}

function cloneReceipt(receipt) {
  return {
    triggerId: receipt.triggerId,
    eventId: receipt.eventId,
    tick: receipt.tick,
    rewards: {
      materials: receipt.rewards.materials.map((m) => ({ id: m.id, qty: m.qty })),
      blueprints: receipt.rewards.blueprints.map((b) => ({
        id: b.id, unlockKey: b.unlockKey, recipeId: b.recipeId,
      })),
      clues: [...receipt.rewards.clues],
      rumors: [...receipt.rewards.rumors],
      unlockKeys: [...receipt.rewards.unlockKeys],
    },
    grantStatus: receipt.grantStatus,
  };
}

// Strict ledger validation: a present state must be exactly a version-2
// ledger whose triggered / seenTriggerIds / receipts agree 1:1. Anything
// damaged, unknown, or inconsistent returns null (fail-closed) instead of
// dropping the bad record and re-arming a once-only reward.
function validateState(raw) {
  if (raw === undefined || raw === null) return freshState();
  if (!isPlainish(raw)) return null;
  if (!hasExactKeys(raw, ['version', 'triggered', 'seenTriggerIds', 'receipts'])) return null;
  if (safeGet(raw, 'version') !== HIDDEN_STATE_VERSION) return null;
  const triggered = safeGet(raw, 'triggered');
  const seen = safeGet(raw, 'seenTriggerIds');
  const receipts = safeGet(raw, 'receipts');
  if (!isPlainish(triggered) || !isPlainish(seen) || !isPlainish(receipts)) return null;

  const state = freshState();
  for (const key of Object.keys(triggered)) {
    if (DANGEROUS.has(key) || !EVENT_BY_ID.has(key)) return null;
    const rec = safeGet(triggered, key);
    if (!isPlainish(rec) || !hasExactKeys(rec, ['count', 'lastTick'])) return null;
    const count = safeGet(rec, 'count');
    const lastTick = safeGet(rec, 'lastTick');
    if (!Number.isSafeInteger(count) || count < 1) return null;
    if (EVENT_BY_ID.get(key).once && count > 1) return null;
    if (!isValidTick(lastTick)) return null;
    state.triggered[key] = { count, lastTick };
  }
  for (const key of Object.keys(seen)) {
    if (DANGEROUS.has(key) || !TRIGGER_RE.test(key)) return null;
    const rec = safeGet(seen, key);
    if (!isPlainish(rec) || !hasExactKeys(rec, ['eventId', 'tick'])) return null;
    const eventId = safeGet(rec, 'eventId');
    const tick = safeGet(rec, 'tick');
    if (typeof eventId !== 'string' || !EVENT_BY_ID.has(eventId)) return null;
    if (!isValidTick(tick)) return null;
    state.seenTriggerIds[key] = { eventId, tick };
  }
  if (Object.keys(receipts).length !== Object.keys(state.seenTriggerIds).length) return null;
  for (const key of Object.keys(receipts)) {
    if (DANGEROUS.has(key) || !TRIGGER_RE.test(key)) return null;
    const seenRec = state.seenTriggerIds[key];
    if (!seenRec) return null;
    const rec = safeGet(receipts, key);
    if (!isPlainish(rec)
      || !hasExactKeys(rec, ['triggerId', 'eventId', 'tick', 'rewards', 'grantStatus'])) return null;
    if (safeGet(rec, 'triggerId') !== key
      || safeGet(rec, 'eventId') !== seenRec.eventId
      || safeGet(rec, 'tick') !== seenRec.tick
      || safeGet(rec, 'grantStatus') !== 'spec_issued_not_applied') return null;
    const rewards = safeGet(rec, 'rewards');
    if (!deepEqualPlain(rewards, cloneRewards(EVENT_BY_ID.get(seenRec.eventId).rewards))) return null;
    state.receipts[key] = {
      triggerId: key,
      eventId: seenRec.eventId,
      tick: seenRec.tick,
      rewards: cloneRewards(EVENT_BY_ID.get(seenRec.eventId).rewards),
      grantStatus: 'spec_issued_not_applied',
    };
  }
  // triggered must be exactly the per-event aggregate of seenTriggerIds.
  const aggregate = {};
  for (const rec of Object.values(state.seenTriggerIds)) {
    const agg = aggregate[rec.eventId] || { count: 0, lastTick: 0 };
    agg.count += 1;
    if (rec.tick > agg.lastTick) agg.lastTick = rec.tick;
    aggregate[rec.eventId] = agg;
  }
  if (!deepEqualPlain(state.triggered, aggregate)) return null;
  return state;
}

function maxRecordedTick(state) {
  let max = -1;
  for (const rec of Object.values(state.triggered)) {
    if (rec.lastTick > max) max = rec.lastTick;
  }
  return max;
}

function normalizeInput(raw, { needTriggerId }) {
  if (!isPlainish(raw)) return null;
  const time = safeGet(raw, 'time');
  const zone = safeGet(raw, 'zone');
  const tick = safeGet(raw, 'tick');
  const visitRaw = safeGet(raw, 'visitCount');
  const eventIdRaw = safeGet(raw, 'eventId');
  const triggerId = safeGet(raw, 'triggerId');
  if (!TIME_SLOTS.includes(time)) return null;
  if (!ZONES.includes(zone)) return null;
  if (!isValidTick(tick)) return null;
  const visitCount = visitRaw === undefined || visitRaw === null ? 1 : visitRaw;
  if (!Number.isSafeInteger(visitCount) || visitCount < 1) return null;
  let eventId = null;
  if (eventIdRaw !== undefined && eventIdRaw !== null) {
    if (typeof eventIdRaw !== 'string' || !EVENT_BY_ID.has(eventIdRaw)) return null;
    eventId = eventIdRaw;
  }
  if (needTriggerId) {
    if (typeof triggerId !== 'string' || !TRIGGER_RE.test(triggerId)
      || DANGEROUS.has(triggerId)) return null;
  }
  const clues = normalizeClues(safeGet(raw, 'clues'));
  if (clues === null) return null;
  const items = normalizeItems(safeGet(raw, 'items'));
  if (items === null) return null;
  return { time, zone, tick, visitCount, eventId, triggerId: triggerId ?? null, clues, items };
}

function blockReason(def, input, state) {
  if (!def.times.includes(input.time)) return 'time';
  if (!def.zones.includes(input.zone)) return 'zone';
  if (input.visitCount < def.minVisit) return 'revisit_required';
  if (def.maxVisit > 0 && input.visitCount > def.maxVisit) return 'first_visit_only';
  for (const clue of def.requiredClues) {
    if (!input.clues.has(clue)) return 'missing_clue:' + clue;
  }
  for (const req of def.requiredItems) {
    if ((input.items[req.id] || 0) < req.qty) return 'missing_item:' + req.id;
  }
  const rec = state.triggered[def.id];
  if (rec && rec.count > 0) {
    if (def.once) return 'once_done';
    if (def.cooldownTicks > 0 && input.tick - rec.lastTick < def.cooldownTicks) {
      return 'cooldown';
    }
  }
  return null;
}

function hashVariant(triggerId, eventId) {
  // FNV-1a 32bit — 결정론 변형 번호(0..2). 보상 수량/해금에는 영향 없음.
  let h = 0x811c9dc5;
  const s = triggerId + '|' + eventId;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % 3;
}

export function createHiddenEventState() {
  return freshState();
}

// 발동 가능 목록만 조회. 상태 변경 없음(반환 state 는 복사본).
// 손상된 state 는 invalid_state + state:null 로 닫힌다 (새 state 로 덮어쓰지 말 것).
export function listEligible(input, state) {
  try {
    const clean = validateState(state);
    if (!clean) {
      return { ok: false, eligible: [], blocked: [], state: null, reason: 'invalid_state' };
    }
    const norm = normalizeInput(input, { needTriggerId: false });
    if (!norm) {
      return { ok: false, eligible: [], blocked: [], state: clean, reason: 'invalid_input' };
    }
    if (norm.tick < maxRecordedTick(clean)) {
      const blocked = EVENT_DEFS
        .filter((def) => !norm.eventId || def.id === norm.eventId)
        .map((def) => ({ id: def.id, reason: 'tick_regressed' }));
      return { ok: false, eligible: [], blocked, state: clean, reason: 'tick_regressed' };
    }
    const eligible = [];
    const blocked = [];
    for (const def of EVENT_DEFS) {
      if (norm.eventId && def.id !== norm.eventId) continue;
      const reason = blockReason(def, norm, clean);
      if (reason === null) eligible.push(def.id);
      else blocked.push({ id: def.id, reason });
    }
    return { ok: true, eligible, blocked, state: clean, reason: null };
  } catch {
    return { ok: false, eligible: [], blocked: [], state: null, reason: 'invalid_input' };
  }
}

function triggerFailure(reason, state, extra = {}) {
  return {
    ok: false, triggered: false, duplicate: false, event: null,
    rewards: emptyRewards(), unlockKeys: [], receipt: null,
    requiredItemsPolicy: REQUIRED_ITEMS_POLICY,
    state, reason, ...extra,
  };
}

// 이벤트 발동 시도. eventId 미지정 시 정의 순서상 첫 번째 발동 가능 이벤트.
// 반환 state(receipt 포함)를 보상 적용과 원자적으로 저장해야 1회한정/쿨다운/
// 멱등이 유지된다. rewards 는 지급 명세이며 실제 지급 주장이 아니다.
export function triggerHiddenEvent(input, state) {
  try {
    const clean = validateState(state);
    if (!clean) return triggerFailure('invalid_state', null);
    const norm = normalizeInput(input, { needTriggerId: true });
    if (!norm) return triggerFailure('invalid_input', clean);

    const seen = clean.seenTriggerIds[norm.triggerId];
    if (seen) {
      const receipt = cloneReceipt(clean.receipts[norm.triggerId]);
      if (norm.eventId && norm.eventId !== seen.eventId) {
        return triggerFailure('trigger_id_conflict', clean, {
          event: { id: seen.eventId, title: EVENT_BY_ID.get(seen.eventId).title },
          receipt,
          conflict: {
            triggerId: norm.triggerId,
            existingEventId: seen.eventId,
            requestedEventId: norm.eventId,
          },
        });
      }
      return {
        ok: true, triggered: false, duplicate: true,
        event: { id: seen.eventId, title: EVENT_BY_ID.get(seen.eventId).title },
        rewards: emptyRewards(), unlockKeys: [], receipt,
        requiredItemsPolicy: REQUIRED_ITEMS_POLICY,
        state: clean, reason: 'duplicate_trigger',
      };
    }

    if (norm.tick < maxRecordedTick(clean)) {
      return triggerFailure('tick_regressed', clean);
    }

    const candidates = norm.eventId
      ? [EVENT_BY_ID.get(norm.eventId)]
      : EVENT_DEFS;
    let chosen = null;
    let firstReason = 'no_eligible_event';
    for (const def of candidates) {
      const reason = blockReason(def, norm, clean);
      if (reason === null) { chosen = def; break; }
      if (norm.eventId) firstReason = reason;
    }
    if (!chosen) {
      return {
        ok: true, triggered: false, duplicate: false, event: null,
        rewards: emptyRewards(), unlockKeys: [], receipt: null,
        requiredItemsPolicy: REQUIRED_ITEMS_POLICY,
        state: clean, reason: firstReason,
      };
    }

    const prev = clean.triggered[chosen.id] || { count: 0, lastTick: 0 };
    if (!Number.isSafeInteger(prev.count + 1)) {
      return triggerFailure('count_overflow', clean);
    }
    const rewards = cloneRewards(chosen.rewards);
    const receipt = {
      triggerId: norm.triggerId,
      eventId: chosen.id,
      tick: norm.tick,
      rewards: cloneRewards(chosen.rewards),
      grantStatus: 'spec_issued_not_applied',
    };
    clean.triggered[chosen.id] = { count: prev.count + 1, lastTick: norm.tick };
    clean.seenTriggerIds[norm.triggerId] = { eventId: chosen.id, tick: norm.tick };
    clean.receipts[norm.triggerId] = cloneReceipt(receipt);
    return {
      ok: true, triggered: true, duplicate: false,
      event: {
        id: chosen.id, title: chosen.title, text: chosen.text,
        variant: hashVariant(norm.triggerId, chosen.id),
        once: chosen.once, cooldownTicks: chosen.cooldownTicks,
      },
      rewards,
      unlockKeys: [...rewards.unlockKeys],
      receipt,
      requiredItemsPolicy: REQUIRED_ITEMS_POLICY,
      state: clean, reason: null,
    };
  } catch {
    return triggerFailure('invalid_input', null);
  }
}
