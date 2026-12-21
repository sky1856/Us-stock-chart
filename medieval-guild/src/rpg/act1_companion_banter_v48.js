// HHH5 — Act I companion banter (pure logic/data, no DOM, no Math.random).
// 3 companions x 3 contexts (field/combat/shrine) x 4 triggers = 36 lines.
// Duplicate protection: a caller-supplied eventId is processed at most once,
// each line has its own cooldown, and a companion cannot speak again inside
// the global gap. Selection is deterministic rotation (least-recently shown
// first), so the same line does not repeat while alternatives are eligible.
// Numbers are test hypotheses until main-game integration / device checks.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'main-game-integration-unverified',
  device: 'real-device-unverified',
});

export const COMPANIONS = Object.freeze([
  Object.freeze({ id: 'korvan', name: '코르반', classId: 'warrior' }),
  Object.freeze({ id: 'ria', name: '리아', classId: 'ranger' }),
  Object.freeze({ id: 'asel', name: '아셀', classId: 'mage' }),
]);

export const CONTEXTS = Object.freeze(['field', 'combat', 'shrine']);

export const TRIGGERS_BY_CONTEXT = Object.freeze({
  field: Object.freeze(['depart', 'discovery', 'rest', 'danger']),
  combat: Object.freeze(['engage', 'low_hp', 'victory', 'boss']),
  shrine: Object.freeze(['pray', 'blessing', 'doubt', 'gratitude']),
});

export const GLOBAL_GAP_MS = 15000;
// 대사 이벤트 장부는 보상 영수증 장부와 분리된 전용 롤링 윈도우다.
// 가득 차도 대사를 멈추지 않고 가장 오래된 이벤트부터 안전하게 정리한다(닷 검수).
export const BANTER_LEDGER_KIND = 'banter-only-not-reward-ledger';
export const MAX_PROCESSED_EVENTS = 128;

// 오래된 대사 이벤트를 정리해 최근 MAX_PROCESSED_EVENTS건만 남긴다.
// 보상/영수증 장부에는 절대 적용하지 않는다(그쪽은 fail-closed 유지).
export function pruneProcessedEventIds(ids) {
  if (!Array.isArray(ids)) return null;
  const seen = new Set();
  for (const id of ids) {
    if (typeof id !== 'string' || !EVENT_ID.test(id) || seen.has(id)) return null;
    seen.add(id);
  }
  return ids.slice(-MAX_PROCESSED_EVENTS);
}
export const MAX_RECENT_IDS = 12;
const MAX_TEXT_CHARS = 48;
const MIN_COOLDOWN_MS = 30000;
const MAX_COOLDOWN_MS = 600000;

const companionById = new Map(COMPANIONS.map((c) => [c.id, c]));

// [companionId, context, trigger, cooldownMs, priority, text]
const RAW_LINES = [
  // 코르반 — 전사, 무뚝뚝하지만 든든함
  ['korvan', 'field', 'depart', 90000, 5, '검은 챙겼다. 앞장은 내가 서지.'],
  ['korvan', 'field', 'discovery', 90000, 6, '발자국이 새것이다. 방심하지 마라.'],
  ['korvan', 'field', 'rest', 120000, 4, '잠깐 쉬자. 무릎이 먼저 늙는군.'],
  ['korvan', 'field', 'danger', 60000, 8, '냄새가 달라졌다. 무기 들어라.'],
  ['korvan', 'combat', 'engage', 45000, 7, '내 뒤에 붙어라. 뚫어주겠다.'],
  ['korvan', 'combat', 'low_hp', 45000, 9, '아직 안 쓰러진다. 조금만 버텨라.'],
  ['korvan', 'combat', 'victory', 60000, 6, '끝났다. 다친 데부터 확인해라.'],
  ['korvan', 'combat', 'boss', 120000, 10, '아즈고라스… 빚을 갚을 시간이다.'],
  ['korvan', 'shrine', 'pray', 120000, 5, '여신이여, 검을 드는 손을 지켜주소서.'],
  ['korvan', 'shrine', 'blessing', 120000, 6, '몸이 가볍군. 축복은 확실하다.'],
  ['korvan', 'shrine', 'doubt', 180000, 4, '기도만으로 성벽은 안 지켜지지.'],
  ['korvan', 'shrine', 'gratitude', 120000, 5, '살아 돌아오면 술 한잔 바치겠다.'],
  // 리아 — 궁수(ranger), 재빠르고 솔직함
  ['ria', 'field', 'depart', 90000, 5, '바람이 좋아. 오늘은 잘 맞겠어.'],
  ['ria', 'field', 'discovery', 90000, 6, '저기, 반짝이는 거 봤어?'],
  ['ria', 'field', 'rest', 120000, 4, '다리 좀 풀자. 화살도 세어보고.'],
  ['ria', 'field', 'danger', 60000, 8, '쉿. 수풀 너머에 뭔가 있어.'],
  ['ria', 'combat', 'engage', 45000, 7, '먼저 쏠게. 빈틈을 노려줘.'],
  ['ria', 'combat', 'low_hp', 45000, 9, '괜찮아, 아직 활은 들 수 있어.'],
  ['ria', 'combat', 'victory', 60000, 6, '봤지? 마지막 화살이 결정적이었어.'],
  ['ria', 'combat', 'boss', 120000, 10, '저 갑옷 틈새, 내가 노릴게.'],
  ['ria', 'shrine', 'pray', 120000, 5, '여신님, 오늘도 눈썰미를 부탁해요.'],
  ['ria', 'shrine', 'blessing', 120000, 6, '손끝이 따뜻해. 명중률이 오르겠어.'],
  ['ria', 'shrine', 'doubt', 180000, 4, '축복보다 연습이 먼저긴 하지.'],
  ['ria', 'shrine', 'gratitude', 120000, 5, '고마워요. 빚은 안 지고 살게요.'],
  // 아셀 — 마법사, 차분하고 신중함
  ['asel', 'field', 'depart', 90000, 5, '마력의 흐름이 안정적이네요.'],
  ['asel', 'field', 'discovery', 90000, 6, '이 흔적, 오래된 룬 문자예요.'],
  ['asel', 'field', 'rest', 120000, 4, '잠시 명상하면 마력이 돌아와요.'],
  ['asel', 'field', 'danger', 60000, 8, '공기가 무거워요. 결계를 칠게요.'],
  ['asel', 'combat', 'engage', 45000, 7, '거리를 벌려주세요. 시전합니다.'],
  ['asel', 'combat', 'low_hp', 45000, 9, '집중이 흐트러져요… 조금만요.'],
  ['asel', 'combat', 'victory', 60000, 6, '마력이 가라앉네요. 수고했어요.'],
  ['asel', 'combat', 'boss', 120000, 10, '심연의 마력이에요. 조심하세요.'],
  ['asel', 'shrine', 'pray', 120000, 5, '여신이여, 지혜의 빛을 내려주소서.'],
  ['asel', 'shrine', 'blessing', 120000, 6, '마력이 맑아졌어요. 감사합니다.'],
  ['asel', 'shrine', 'doubt', 180000, 4, '믿음과 검증은 함께 가야 해요.'],
  ['asel', 'shrine', 'gratitude', 120000, 5, '이 은혜, 기록으로 남겨둘게요.'],
];

export const BANTER_LINES = Object.freeze(RAW_LINES.map(
  ([companionId, context, trigger, cooldownMs, priority, text]) => Object.freeze({
    id: `banter:${companionId}:${context}:${trigger}`,
    companionId,
    companionName: companionById.get(companionId).name,
    classId: companionById.get(companionId).classId,
    context,
    trigger,
    text,
    cooldownMs,
    priority,
  }),
));

const lineById = new Map(BANTER_LINES.map((l) => [l.id, l]));
const LINE_KEYS = ['id', 'companionId', 'companionName', 'classId', 'context', 'trigger', 'text', 'cooldownMs', 'priority'];
const HANGUL = /[가-힣]/;
const EVENT_ID = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,79}$/;

// Descriptor-only snapshot: never executes getters, rejects sparse arrays,
// accessor properties, class instances, and oversized structures.
function snapshot(value, depth = 0, budget = { nodes: 0 }) {
  budget.nodes += 1;
  if (budget.nodes > 2000 || depth > 8) return { ok: false };
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return { ok: true, value };
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? { ok: true, value } : { ok: false };
  }
  if (Array.isArray(value)) {
    if (value.length > 512) return { ok: false };
    const out = [];
    for (let i = 0; i < value.length; i += 1) {
      const desc = Object.getOwnPropertyDescriptor(value, String(i));
      if (!desc || !('value' in desc)) return { ok: false }; // hole or accessor
      const child = snapshot(desc.value, depth + 1, budget);
      if (!child.ok) return { ok: false };
      out.push(child.value);
    }
    // Reject extra own properties beyond indices/length.
    for (const key of Object.keys(value)) {
      const n = Number(key);
      if (!Number.isInteger(n) || n < 0 || n >= value.length || String(n) !== key) return { ok: false };
    }
    return { ok: true, value: out };
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return { ok: false };
    const out = {};
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== 'string') return { ok: false };
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc || !('value' in desc)) return { ok: false }; // accessor: do not run it
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') return { ok: false };
      const child = snapshot(desc.value, depth + 1, budget);
      if (!child.ok) return { ok: false };
      out[key] = child.value;
    }
    return { ok: true, value: out };
  }
  return { ok: false };
}

function isPlainRecord(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function exactKeys(obj, keys) {
  const own = Object.keys(obj);
  return own.length === keys.length && keys.every((k) => Object.hasOwn(obj, k));
}

function checkLine(line) {
  const errors = [];
  if (!isPlainRecord(line) || !exactKeys(line, LINE_KEYS)) return ['line-shape'];
  const companion = companionById.get(line.companionId);
  if (!companion) errors.push('companion-unknown');
  else {
    if (line.companionName !== companion.name) errors.push('companion-name-mismatch');
    if (line.classId !== companion.classId) errors.push('class-mismatch');
  }
  if (!CONTEXTS.includes(line.context)) errors.push('context-unknown');
  else if (!TRIGGERS_BY_CONTEXT[line.context].includes(line.trigger)) errors.push('trigger-mismatch');
  if (companion && CONTEXTS.includes(line.context)
    && line.id !== `banter:${line.companionId}:${line.context}:${line.trigger}`) {
    errors.push('id-mismatch');
  }
  if (typeof line.text !== 'string' || line.text.length === 0
    || line.text.length > MAX_TEXT_CHARS || !HANGUL.test(line.text)
    || line.text.trim() !== line.text) errors.push('text-invalid');
  if (!Number.isSafeInteger(line.cooldownMs)
    || line.cooldownMs < MIN_COOLDOWN_MS || line.cooldownMs > MAX_COOLDOWN_MS) {
    errors.push('cooldown-invalid');
  }
  if (!Number.isSafeInteger(line.priority) || line.priority < 1 || line.priority > 10) {
    errors.push('priority-invalid');
  }
  return errors;
}

export function validateLine(line) {
  const snap = snapshot(line);
  if (!snap.ok) return { ok: false, errors: ['input-shape'] };
  const errors = checkLine(snap.value);
  return { ok: errors.length === 0, errors };
}

export function validateCatalog(catalog = BANTER_LINES) {
  const snap = snapshot(catalog);
  if (!snap.ok || !Array.isArray(snap.value)) return { ok: false, errors: ['catalog-shape'] };
  const lines = snap.value;
  const errors = [];
  if (lines.length !== 36) errors.push('catalog-count');
  const ids = new Set();
  const texts = new Set();
  const perCell = new Map();
  for (const line of lines) {
    errors.push(...checkLine(line));
    if (isPlainRecord(line)) {
      if (ids.has(line.id)) errors.push('duplicate-id');
      ids.add(line.id);
      if (texts.has(line.text)) errors.push('duplicate-text');
      texts.add(line.text);
      const cell = `${line.companionId}:${line.context}`;
      perCell.set(cell, (perCell.get(cell) ?? 0) + 1);
    }
  }
  for (const companion of COMPANIONS) {
    for (const context of CONTEXTS) {
      if (perCell.get(`${companion.id}:${context}`) !== 4) errors.push('cell-count');
    }
  }
  const unique = [...new Set(errors)];
  return { ok: unique.length === 0, errors: unique };
}

export function getLine(id) {
  if (typeof id !== 'string') return null;
  return lineById.get(id) ?? null;
}

export function listLines(filter = {}) {
  const snap = snapshot(filter);
  if (!snap.ok || !isPlainRecord(snap.value)) return [];
  const allowed = ['companionId', 'context', 'trigger'];
  if (!Object.keys(snap.value).every((k) => allowed.includes(k))) return [];
  const { companionId, context, trigger } = snap.value;
  if (companionId !== undefined && !companionById.has(companionId)) return [];
  if (context !== undefined && !CONTEXTS.includes(context)) return [];
  if (trigger !== undefined
    && !Object.values(TRIGGERS_BY_CONTEXT).some((t) => t.includes(trigger))) return [];
  return BANTER_LINES.filter((l) => (companionId === undefined || l.companionId === companionId)
    && (context === undefined || l.context === context)
    && (trigger === undefined || l.trigger === trigger));
}

export function createBanterState() {
  return {
    version: 1,
    lastShownMsById: {},
    lastSpokenMsByCompanion: {},
    recentIds: [],
    processedEventIds: [],
  };
}

const STATE_KEYS = ['version', 'lastShownMsById', 'lastSpokenMsByCompanion', 'recentIds', 'processedEventIds'];

function checkState(state, nowMs) {
  const errors = [];
  if (!isPlainRecord(state) || !exactKeys(state, STATE_KEYS)) return ['state-shape'];
  if (state.version !== 1) errors.push('state-version');
  if (!isPlainRecord(state.lastShownMsById)) errors.push('last-shown-shape');
  else {
    for (const [id, at] of Object.entries(state.lastShownMsById)) {
      if (!lineById.has(id)) errors.push('last-shown-unknown-line');
      if (!Number.isSafeInteger(at) || at < 0 || (nowMs !== undefined && at > nowMs)) {
        errors.push('last-shown-time-invalid');
      }
    }
  }
  if (!isPlainRecord(state.lastSpokenMsByCompanion)) errors.push('last-spoken-shape');
  else {
    for (const [id, at] of Object.entries(state.lastSpokenMsByCompanion)) {
      if (!companionById.has(id)) errors.push('last-spoken-unknown-companion');
      if (!Number.isSafeInteger(at) || at < 0 || (nowMs !== undefined && at > nowMs)) {
        errors.push('last-spoken-time-invalid');
      }
    }
  }
  if (!Array.isArray(state.recentIds) || state.recentIds.length > MAX_RECENT_IDS
    || state.recentIds.some((id) => typeof id !== 'string' || !lineById.has(id))
    || new Set(state.recentIds).size !== state.recentIds.length) {
    errors.push('recent-invalid');
  }
  if (!Array.isArray(state.processedEventIds)
    || state.processedEventIds.length > MAX_PROCESSED_EVENTS
    || state.processedEventIds.some((id) => typeof id !== 'string' || !EVENT_ID.test(id))
    || new Set(state.processedEventIds).size !== state.processedEventIds.length) {
    errors.push('processed-events-invalid');
  }
  return [...new Set(errors)];
}

export function validateState(state, nowMs) {
  if (nowMs !== undefined && (!Number.isSafeInteger(nowMs) || nowMs < 0)) {
    return { ok: false, errors: ['now-invalid'] };
  }
  const snap = snapshot(state);
  if (!snap.ok) return { ok: false, errors: ['input-shape'] };
  const errors = checkState(snap.value, nowMs);
  return { ok: errors.length === 0, errors };
}

function cloneState(state) {
  return {
    version: 1,
    lastShownMsById: { ...state.lastShownMsById },
    lastSpokenMsByCompanion: { ...state.lastSpokenMsByCompanion },
    recentIds: [...state.recentIds],
    processedEventIds: [...state.processedEventIds],
  };
}

// Plan one banter line. Pure: input state is never mutated; the caller saves
// nextState atomically with displaying the line. A repeated eventId, a line
// still on cooldown, and the per-companion global gap all fail closed with
// line:null (no substitute line is invented for a blocked trigger).
export function planBanter(input) {
  const snap = snapshot(input);
  if (!snap.ok || !isPlainRecord(snap.value)) {
    return { ok: false, reason: 'input-shape', line: null, duplicate: false, retryAfterMs: null, nextState: null };
  }
  const req = snap.value;
  const allowed = ['companionId', 'context', 'trigger', 'nowMs', 'eventId', 'state'];
  if (!Object.keys(req).every((k) => allowed.includes(k))
    || !Object.hasOwn(req, 'companionId') || !Object.hasOwn(req, 'context')
    || !Object.hasOwn(req, 'nowMs') || !Object.hasOwn(req, 'state')) {
    return { ok: false, reason: 'input-shape', line: null, duplicate: false, retryAfterMs: null, nextState: null };
  }
  const { companionId, context, trigger, nowMs, eventId, state } = req;
  if (!companionById.has(companionId)) {
    return { ok: false, reason: 'companion-unknown', line: null, duplicate: false, retryAfterMs: null, nextState: null };
  }
  if (!CONTEXTS.includes(context)) {
    return { ok: false, reason: 'context-unknown', line: null, duplicate: false, retryAfterMs: null, nextState: null };
  }
  if (trigger !== undefined && !TRIGGERS_BY_CONTEXT[context].includes(trigger)) {
    return { ok: false, reason: 'trigger-mismatch', line: null, duplicate: false, retryAfterMs: null, nextState: null };
  }
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) {
    return { ok: false, reason: 'now-invalid', line: null, duplicate: false, retryAfterMs: null, nextState: null };
  }
  if (eventId !== undefined && (typeof eventId !== 'string' || !EVENT_ID.test(eventId))) {
    return { ok: false, reason: 'event-id-invalid', line: null, duplicate: false, retryAfterMs: null, nextState: null };
  }
  const stateErrors = checkState(state, nowMs);
  if (stateErrors.length > 0) {
    return { ok: false, reason: 'state-invalid', errors: stateErrors, line: null, duplicate: false, retryAfterMs: null, nextState: null };
  }

  const unchanged = cloneState(state);
  if (eventId !== undefined && state.processedEventIds.includes(eventId)) {
    return { ok: false, reason: 'duplicate-event', line: null, duplicate: true, retryAfterMs: null, nextState: unchanged };
  }

  const lastSpoken = state.lastSpokenMsByCompanion[companionId];
  if (lastSpoken !== undefined && nowMs - lastSpoken < GLOBAL_GAP_MS) {
    return {
      ok: false, reason: 'global-gap', line: null, duplicate: false,
      retryAfterMs: GLOBAL_GAP_MS - (nowMs - lastSpoken), nextState: unchanged,
    };
  }

  const candidates = BANTER_LINES.filter((l) => l.companionId === companionId
    && l.context === context && (trigger === undefined || l.trigger === trigger));
  const eligible = candidates.filter((l) => {
    const shownAt = state.lastShownMsById[l.id];
    return shownAt === undefined || nowMs - shownAt >= l.cooldownMs;
  });
  if (eligible.length === 0) {
    const retryAfterMs = Math.min(...candidates.map(
      (l) => l.cooldownMs - (nowMs - state.lastShownMsById[l.id]),
    ));
    return {
      ok: false, reason: 'cooldown', line: null, duplicate: false, retryAfterMs, nextState: unchanged,
    };
  }

  eligible.sort((a, b) => {
    const aShown = state.lastShownMsById[a.id] ?? -1;
    const bShown = state.lastShownMsById[b.id] ?? -1;
    if (aShown !== bShown) return aShown - bShown; // least-recently shown first
    if (a.priority !== b.priority) return b.priority - a.priority;
    return a.id < b.id ? -1 : 1;
  });
  const line = eligible[0];

  const nextState = cloneState(state);
  nextState.lastShownMsById[line.id] = nowMs;
  nextState.lastSpokenMsByCompanion[companionId] = nowMs;
  nextState.recentIds = [...state.recentIds.filter((id) => id !== line.id), line.id]
    .slice(-MAX_RECENT_IDS);
  let prunedEventCount = 0;
  if (eventId !== undefined) {
    const appended = [...state.processedEventIds, eventId];
    nextState.processedEventIds = pruneProcessedEventIds(appended);
    prunedEventCount = appended.length - nextState.processedEventIds.length;
  }

  return {
    ok: true, reason: null, line, duplicate: false, retryAfterMs: null, nextState,
    ledgerKind: BANTER_LEDGER_KIND, prunedEventCount,
  };
}
