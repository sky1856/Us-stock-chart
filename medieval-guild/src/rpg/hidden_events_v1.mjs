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
      blueprints: [{ id: 'royal_crest_blade', unlockKey: 'event:rusted_royal_crest' }],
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
      blueprints: [{ id: 'quenched_edge', unlockKey: 'event:smithy_quench_secret' }],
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
      blueprints: [{ id: 'shadow_weave_cloak', unlockKey: 'event:market_shadow_dealer' }],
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
      blueprints: [{ id: 'oathbound_guard', unlockKey: 'event:bridge_toll_ghost' }],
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

export const BLOCK_META = deepFreeze({
  id: 'hidden_events_v1',
  version: '1.0.0',
  kind: 'pure-logic',
  deterministic: true,
  failClosed: true,
  mutatesInput: false,
  times: [...TIME_SLOTS],
  zones: [...ZONES],
  eventCount: EVENT_DEFS.length,
  unlockKeyPrefix: 'event:',
  unlockKeys: [...RECIPE_UNLOCK_KEYS],
  stateVersion: 1,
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
        if (!Number.isInteger(qty) || qty < 0) return null;
        map[id] = (map[id] || 0) + qty;
      } else return null;
    }
    return map;
  }
  if (isPlainish(raw)) {
    for (const key of Object.keys(raw)) {
      if (!ID_RE.test(key) || DANGEROUS.has(key)) return null;
      const qty = safeGet(raw, key);
      if (!Number.isInteger(qty) || qty < 0) return null;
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
    blueprints: r.blueprints.map((b) => ({ id: b.id, unlockKey: b.unlockKey })),
    clues: [...r.clues],
    rumors: [...r.rumors],
    unlockKeys: r.blueprints.map((b) => b.unlockKey),
  };
}

function freshState() {
  return { version: 1, triggered: {}, seenTriggerIds: {} };
}

// 외부 state 를 검증해 새 객체로 복사한다. 오염/이상 항목은 버린다(fail-closed).
function sanitizeState(raw) {
  const state = freshState();
  if (raw === undefined || raw === null) return state;
  if (!isPlainish(raw)) return null;
  const triggered = safeGet(raw, 'triggered');
  const seen = safeGet(raw, 'seenTriggerIds');
  if (triggered !== undefined && triggered !== null) {
    if (!isPlainish(triggered)) return null;
    for (const key of Object.keys(triggered)) {
      if (DANGEROUS.has(key) || !EVENT_BY_ID.has(key)) continue;
      const rec = safeGet(triggered, key);
      if (!isPlainish(rec)) continue;
      const count = safeGet(rec, 'count');
      const lastTick = safeGet(rec, 'lastTick');
      if (!Number.isInteger(count) || count < 0) continue;
      if (!Number.isInteger(lastTick) || lastTick < 0) continue;
      state.triggered[key] = { count, lastTick };
    }
  }
  if (seen !== undefined && seen !== null) {
    if (!isPlainish(seen)) return null;
    for (const key of Object.keys(seen)) {
      if (DANGEROUS.has(key) || !TRIGGER_RE.test(key)) continue;
      const rec = safeGet(seen, key);
      if (!isPlainish(rec)) continue;
      const eventId = safeGet(rec, 'eventId');
      const tick = safeGet(rec, 'tick');
      if (typeof eventId !== 'string' || !EVENT_BY_ID.has(eventId)) continue;
      if (!Number.isInteger(tick) || tick < 0) continue;
      state.seenTriggerIds[key] = { eventId, tick };
    }
  }
  return state;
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
  if (!Number.isInteger(tick) || tick < 0) return null;
  const visitCount = visitRaw === undefined || visitRaw === null ? 1 : visitRaw;
  if (!Number.isInteger(visitCount) || visitCount < 1) return null;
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
    if (def.cooldownTicks > 0 && input.tick < rec.lastTick + def.cooldownTicks) {
      return 'cooldown';
    }
    if (input.tick < rec.lastTick) return 'tick_regressed';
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
export function listEligible(input, state) {
  try {
    const norm = normalizeInput(input, { needTriggerId: false });
    const clean = sanitizeState(state);
    if (!norm || !clean) {
      return { ok: false, eligible: [], blocked: [], state: clean ?? freshState(), reason: 'invalid_input' };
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
    return { ok: false, eligible: [], blocked: [], state: freshState(), reason: 'invalid_input' };
  }
}

// 이벤트 발동 시도. eventId 미지정 시 정의 순서상 첫 번째 발동 가능 이벤트.
// 반환 state 를 호출자가 저장해야 1회한정/쿨다운/멱등이 유지된다.
export function triggerHiddenEvent(input, state) {
  try {
    const norm = normalizeInput(input, { needTriggerId: true });
    const clean = sanitizeState(state);
    if (!norm || !clean) {
      return {
        ok: false, triggered: false, duplicate: false, event: null,
        rewards: emptyRewards(), unlockKeys: [],
        state: clean ?? freshState(), reason: 'invalid_input',
      };
    }

    const seen = clean.seenTriggerIds[norm.triggerId];
    if (seen) {
      return {
        ok: true, triggered: false, duplicate: true,
        event: { id: seen.eventId, title: EVENT_BY_ID.get(seen.eventId).title },
        rewards: emptyRewards(), unlockKeys: [],
        state: clean, reason: 'duplicate_trigger',
      };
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
        rewards: emptyRewards(), unlockKeys: [],
        state: clean, reason: firstReason,
      };
    }

    const prev = clean.triggered[chosen.id] || { count: 0, lastTick: 0 };
    clean.triggered[chosen.id] = { count: prev.count + 1, lastTick: norm.tick };
    clean.seenTriggerIds[norm.triggerId] = { eventId: chosen.id, tick: norm.tick };
    const rewards = cloneRewards(chosen.rewards);
    return {
      ok: true, triggered: true, duplicate: false,
      event: {
        id: chosen.id, title: chosen.title, text: chosen.text,
        variant: hashVariant(norm.triggerId, chosen.id),
        once: chosen.once, cooldownTicks: chosen.cooldownTicks,
      },
      rewards,
      unlockKeys: [...rewards.unlockKeys],
      state: clean, reason: null,
    };
  } catch {
    return {
      ok: false, triggered: false, duplicate: false, event: null,
      rewards: emptyRewards(), unlockKeys: [],
      state: freshState(), reason: 'invalid_input',
    };
  }
}
