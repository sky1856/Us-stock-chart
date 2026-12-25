// act1_subquest_pack_v1 — Act 1 subquest pack (4 quests), pure logic only.
//
// Contract:
// - Deterministic: same inputs always produce deep-equal outputs.
//   No randomness, no clock reads, no browser globals, no I/O.
// - Fail-closed: any invalid input returns { ok:false, error:{code,message} }
//   and, when a valid state was supplied, that exact state reference unchanged.
// - Immutable: inputs are never mutated; every returned state/reward is
//   deeply frozen. Transitions return a brand-new state object.
// - Overflow progress on a step is discarded (never carried into the next
//   step), so event ordering alone decides advancement.

export const VERSION = 1;

const ID_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;
const STATUSES = Object.freeze(['available', 'active', 'ready', 'completed', 'failed']);

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasExactKeys(value, keys) {
  const actual = Object.keys(value);
  if (actual.length !== keys.length) return false;
  return keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}

function isIntIn(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function fail(code, message, state) {
  const result = { ok: false, error: { code, message } };
  if (state !== undefined) result.state = state;
  return deepFreeze(result);
}

function succeed(fields) {
  return deepFreeze({ ok: true, ...fields });
}

// ---------------------------------------------------------------------------
// Quest definitions (static catalog, deeply frozen)
// ---------------------------------------------------------------------------

export const QUESTS = deepFreeze([
  {
    id: 'lost_ledger',
    title: '사라진 길드 장부',
    giver: 'guild_clerk',
    zone: 'village',
    minLevel: 1,
    requiredFlag: null,
    prereqQuestId: null,
    steps: [
      { id: 'ask_clerk', kind: 'talk', targetId: 'guild_clerk', count: 1, label: '서기에게 장부 행방 묻기' },
      { id: 'search_crates', kind: 'inspect', targetId: 'market_crate', count: 3, label: '시장 상자 수색' },
      { id: 'return_ledger', kind: 'deliver', targetId: 'guild_clerk', count: 1, label: '장부 돌려주기' },
    ],
    choices: [
      { id: 'report_thief', label: '도둑을 신고한다', goldDelta: 0, reputationDelta: 3 },
      { id: 'take_hush_money', label: '입막음 돈을 받는다', goldDelta: 40, reputationDelta: -2 },
    ],
    reward: { gold: 80, xp: 60, reputation: 2, items: [{ itemId: 'guild_token', count: 1 }] },
  },
  {
    id: 'smithy_charcoal',
    title: '대장간 숯 배달',
    giver: 'blacksmith',
    zone: 'smithy',
    minLevel: 1,
    requiredFlag: 'met_smith',
    prereqQuestId: null,
    steps: [
      { id: 'take_order', kind: 'talk', targetId: 'blacksmith', count: 1, label: '대장장이 주문 받기' },
      { id: 'gather_charcoal', kind: 'collect', targetId: 'charcoal_sack', count: 5, label: '숯 포대 모으기' },
      { id: 'deliver_charcoal', kind: 'deliver', targetId: 'blacksmith', count: 1, label: '숯 배달하기' },
    ],
    choices: [
      { id: 'fair_price', label: '정가로 받는다', goldDelta: 0, reputationDelta: 2 },
      { id: 'haggle', label: '값을 올려 부른다', goldDelta: 25, reputationDelta: -1 },
    ],
    reward: { gold: 60, xp: 50, reputation: 1, items: [{ itemId: 'iron_ingot', count: 2 }] },
  },
  {
    id: 'well_fever',
    title: '우물가의 열병',
    giver: 'healer',
    zone: 'village_well',
    minLevel: 2,
    requiredFlag: 'met_healer',
    prereqQuestId: null,
    steps: [
      { id: 'hear_healer', kind: 'talk', targetId: 'healer', count: 1, label: '치료사에게 증상 듣기' },
      { id: 'purify_well', kind: 'inspect', targetId: 'well_water', count: 2, label: '우물물 정화 확인' },
      { id: 'drive_rats', kind: 'defeat', targetId: 'well_rat', count: 4, label: '우물 쥐 몰아내기' },
      { id: 'report_healer', kind: 'deliver', targetId: 'healer', count: 1, label: '치료사에게 보고' },
    ],
    choices: [
      { id: 'donate_reward', label: '보상을 마을에 기부한다', goldDelta: -50, reputationDelta: 5 },
      { id: 'keep_reward', label: '보상을 챙긴다', goldDelta: 0, reputationDelta: 0 },
    ],
    reward: { gold: 120, xp: 110, reputation: 3, items: [{ itemId: 'herb_bundle', count: 3 }] },
  },
  {
    id: 'lantern_pilgrim',
    title: '등불 순례자 호위',
    giver: 'pilgrim',
    zone: 'old_road',
    minLevel: 3,
    requiredFlag: null,
    prereqQuestId: 'lost_ledger',
    steps: [
      { id: 'meet_pilgrim', kind: 'talk', targetId: 'pilgrim', count: 1, label: '순례자와 만나기' },
      { id: 'escort_road', kind: 'escort', targetId: 'road_shrine', count: 3, label: '사당까지 호위' },
      { id: 'light_lantern', kind: 'inspect', targetId: 'shrine_lantern', count: 1, label: '사당 등불 켜기' },
    ],
    choices: [
      { id: 'pray_together', label: '함께 기도한다', goldDelta: 0, reputationDelta: 4 },
      { id: 'ask_payment', label: '호위료를 요구한다', goldDelta: 60, reputationDelta: -2 },
    ],
    reward: { gold: 100, xp: 140, reputation: 2, items: [{ itemId: 'pilgrim_lantern', count: 1 }] },
  },
]);

const QUEST_BY_ID = new Map(QUESTS.map((quest) => [quest.id, quest]));

export function listQuests() {
  return QUESTS;
}

export function getQuest(questId) {
  if (typeof questId !== 'string') return null;
  return QUEST_BY_ID.get(questId) ?? null;
}

// ---------------------------------------------------------------------------
// State creation and validation
// ---------------------------------------------------------------------------

function freshEntry() {
  return { status: 'available', stepIndex: 0, progress: 0, attempts: 0, choiceId: null };
}

export function createState() {
  const quests = {};
  for (const quest of QUESTS) quests[quest.id] = freshEntry();
  return deepFreeze({ version: VERSION, quests });
}

function entryError(quest, entry) {
  if (!isPlainObject(entry)) return 'entry must be a plain object';
  if (!hasExactKeys(entry, ['status', 'stepIndex', 'progress', 'attempts', 'choiceId'])) {
    return 'entry has missing or unknown fields';
  }
  if (!STATUSES.includes(entry.status)) return 'unknown status';
  if (!isIntIn(entry.attempts, 0, 999)) return 'attempts out of range';
  const stepCount = quest.steps.length;
  if (!isIntIn(entry.stepIndex, 0, stepCount)) return 'stepIndex out of range';
  if (!isIntIn(entry.progress, 0, 999)) return 'progress out of range';

  const choiceValid =
    entry.choiceId === null ||
    (typeof entry.choiceId === 'string' && quest.choices.some((c) => c.id === entry.choiceId));
  if (!choiceValid) return 'unknown choiceId';

  switch (entry.status) {
    case 'available':
      if (entry.stepIndex !== 0 || entry.progress !== 0 || entry.choiceId !== null) {
        return 'available entry must be pristine';
      }
      break;
    case 'active':
    case 'failed': {
      if (entry.stepIndex >= stepCount) return 'active/failed entry past last step';
      if (entry.progress >= quest.steps[entry.stepIndex].count) {
        return 'progress must be below current step count';
      }
      if (entry.choiceId !== null) return 'choice only after completion';
      break;
    }
    case 'ready':
      if (entry.stepIndex !== stepCount || entry.progress !== 0 || entry.choiceId !== null) {
        return 'ready entry must sit past last step with no choice';
      }
      break;
    case 'completed':
      if (entry.stepIndex !== stepCount || entry.progress !== 0 || entry.choiceId === null) {
        return 'completed entry must record a choice';
      }
      break;
    default:
      return 'unknown status';
  }
  return null;
}

export function validateState(state) {
  if (!isPlainObject(state)) return fail('INVALID_STATE', 'state must be a plain object');
  if (!hasExactKeys(state, ['version', 'quests'])) {
    return fail('INVALID_STATE', 'state has missing or unknown fields');
  }
  if (state.version !== VERSION) return fail('INVALID_STATE', 'unsupported state version');
  if (!isPlainObject(state.quests)) return fail('INVALID_STATE', 'quests must be a plain object');
  const ids = Object.keys(state.quests);
  if (ids.length !== QUESTS.length) return fail('INVALID_STATE', 'quests must contain exactly the pack quests');
  for (const quest of QUESTS) {
    if (!Object.prototype.hasOwnProperty.call(state.quests, quest.id)) {
      return fail('INVALID_STATE', `missing quest entry: ${quest.id}`);
    }
    const problem = entryError(quest, state.quests[quest.id]);
    if (problem) return fail('INVALID_STATE', `${quest.id}: ${problem}`);
  }
  return succeed({});
}

function validateContext(context) {
  if (!isPlainObject(context)) return 'context must be a plain object';
  if (!hasExactKeys(context, ['act', 'level', 'flags'])) return 'context has missing or unknown fields';
  if (!isIntIn(context.act, 1, 99)) return 'act out of range';
  if (!isIntIn(context.level, 1, 99)) return 'level out of range';
  if (!Array.isArray(context.flags) || context.flags.length > 128) return 'flags must be an array of at most 128';
  const seen = new Set();
  for (const flag of context.flags) {
    if (typeof flag !== 'string' || !ID_PATTERN.test(flag)) return 'invalid flag';
    if (seen.has(flag)) return 'duplicate flag';
    seen.add(flag);
  }
  return null;
}

function cloneState(state) {
  const quests = {};
  for (const quest of QUESTS) quests[quest.id] = { ...state.quests[quest.id] };
  return { version: VERSION, quests };
}

function withEntry(state, questId, entry) {
  const next = cloneState(state);
  next.quests[questId] = entry;
  return deepFreeze(next);
}

// Returns null when acceptable, otherwise an error code string.
function acceptanceBlocker(state, quest, context) {
  if (context.act !== 1) return 'WRONG_ACT';
  if (context.level < quest.minLevel) return 'LEVEL_TOO_LOW';
  if (quest.requiredFlag !== null && !context.flags.includes(quest.requiredFlag)) return 'MISSING_FLAG';
  if (quest.prereqQuestId !== null && state.quests[quest.prereqQuestId].status !== 'completed') {
    return 'PREREQ_INCOMPLETE';
  }
  return null;
}

// ---------------------------------------------------------------------------
// Transitions (all fail-closed, all immutable)
// ---------------------------------------------------------------------------

export function getAvailable(state, context) {
  const stateCheck = validateState(state);
  if (!stateCheck.ok) return stateCheck;
  const contextProblem = validateContext(context);
  if (contextProblem) return fail('INVALID_CONTEXT', contextProblem, state);
  const questIds = QUESTS.filter(
    (quest) => state.quests[quest.id].status === 'available' && acceptanceBlocker(state, quest, context) === null,
  ).map((quest) => quest.id);
  return succeed({ questIds, state });
}

export function acceptQuest(state, questId, context) {
  const stateCheck = validateState(state);
  if (!stateCheck.ok) return stateCheck;
  const quest = getQuest(questId);
  if (!quest) return fail('UNKNOWN_QUEST', `unknown quest: ${String(questId)}`, state);
  const contextProblem = validateContext(context);
  if (contextProblem) return fail('INVALID_CONTEXT', contextProblem, state);
  const entry = state.quests[questId];
  if (entry.status !== 'available') return fail('NOT_AVAILABLE', `quest is ${entry.status}`, state);
  const blocker = acceptanceBlocker(state, quest, context);
  if (blocker) return fail(blocker, `cannot accept ${questId}: ${blocker}`, state);
  const next = withEntry(state, questId, { ...entry, status: 'active' });
  return succeed({ state: next, questId });
}

export function recordProgress(state, questId, event) {
  const stateCheck = validateState(state);
  if (!stateCheck.ok) return stateCheck;
  const quest = getQuest(questId);
  if (!quest) return fail('UNKNOWN_QUEST', `unknown quest: ${String(questId)}`, state);
  if (!isPlainObject(event) || !hasExactKeys(event, ['kind', 'targetId', 'amount'])) {
    return fail('INVALID_EVENT', 'event must have exactly kind, targetId, amount', state);
  }
  if (typeof event.kind !== 'string' || !ID_PATTERN.test(event.kind)) {
    return fail('INVALID_EVENT', 'invalid event kind', state);
  }
  if (typeof event.targetId !== 'string' || !ID_PATTERN.test(event.targetId)) {
    return fail('INVALID_EVENT', 'invalid event targetId', state);
  }
  if (!isIntIn(event.amount, 1, 999)) return fail('INVALID_EVENT', 'amount must be an integer 1..999', state);

  const entry = state.quests[questId];
  if (entry.status !== 'active') return fail('NOT_ACTIVE', `quest is ${entry.status}`, state);
  const step = quest.steps[entry.stepIndex];
  if (event.kind !== step.kind || event.targetId !== step.targetId) {
    return fail('OBJECTIVE_MISMATCH', `current step expects ${step.kind}:${step.targetId}`, state);
  }

  const progress = entry.progress + event.amount;
  let nextEntry;
  if (progress >= step.count) {
    const stepIndex = entry.stepIndex + 1;
    nextEntry =
      stepIndex >= quest.steps.length
        ? { ...entry, status: 'ready', stepIndex, progress: 0 }
        : { ...entry, status: 'active', stepIndex, progress: 0 };
  } else {
    nextEntry = { ...entry, progress };
  }
  return succeed({ state: withEntry(state, questId, nextEntry), questId, status: nextEntry.status });
}

export function turnInQuest(state, questId, choiceId) {
  const stateCheck = validateState(state);
  if (!stateCheck.ok) return stateCheck;
  const quest = getQuest(questId);
  if (!quest) return fail('UNKNOWN_QUEST', `unknown quest: ${String(questId)}`, state);
  const entry = state.quests[questId];
  if (entry.status !== 'ready') return fail('NOT_READY', `quest is ${entry.status}`, state);
  const choice = quest.choices.find((c) => c.id === choiceId);
  if (!choice) return fail('UNKNOWN_CHOICE', `unknown choice: ${String(choiceId)}`, state);

  const reward = deepFreeze({
    gold: Math.max(0, quest.reward.gold + choice.goldDelta),
    xp: quest.reward.xp,
    reputation: quest.reward.reputation + choice.reputationDelta,
    items: quest.reward.items.map((item) => ({ itemId: item.itemId, count: item.count })),
  });
  const next = withEntry(state, questId, { ...entry, status: 'completed', choiceId });
  return succeed({ state: next, questId, choiceId, reward });
}

export function failQuest(state, questId) {
  const stateCheck = validateState(state);
  if (!stateCheck.ok) return stateCheck;
  const quest = getQuest(questId);
  if (!quest) return fail('UNKNOWN_QUEST', `unknown quest: ${String(questId)}`, state);
  const entry = state.quests[questId];
  if (entry.status !== 'active') return fail('NOT_ACTIVE', `quest is ${entry.status}`, state);
  const next = withEntry(state, questId, { ...entry, status: 'failed' });
  return succeed({ state: next, questId });
}

export function retryQuest(state, questId) {
  const stateCheck = validateState(state);
  if (!stateCheck.ok) return stateCheck;
  const quest = getQuest(questId);
  if (!quest) return fail('UNKNOWN_QUEST', `unknown quest: ${String(questId)}`, state);
  const entry = state.quests[questId];
  if (entry.status !== 'failed') return fail('NOT_FAILED', `quest is ${entry.status}`, state);
  if (entry.attempts >= 999) return fail('ATTEMPTS_EXHAUSTED', 'attempt counter exhausted', state);
  const next = withEntry(state, questId, { ...freshEntry(), attempts: entry.attempts + 1 });
  return succeed({ state: next, questId, attempts: entry.attempts + 1 });
}

export function abandonQuest(state, questId) {
  const stateCheck = validateState(state);
  if (!stateCheck.ok) return stateCheck;
  const quest = getQuest(questId);
  if (!quest) return fail('UNKNOWN_QUEST', `unknown quest: ${String(questId)}`, state);
  const entry = state.quests[questId];
  if (entry.status !== 'active' && entry.status !== 'ready') {
    return fail('NOT_ACTIVE', `quest is ${entry.status}`, state);
  }
  const next = withEntry(state, questId, { ...freshEntry(), attempts: entry.attempts });
  return succeed({ state: next, questId });
}

export function summarize(state) {
  const stateCheck = validateState(state);
  if (!stateCheck.ok) return stateCheck;
  const counts = { available: 0, active: 0, ready: 0, completed: 0, failed: 0 };
  for (const quest of QUESTS) counts[state.quests[quest.id].status] += 1;
  return succeed({ counts, total: QUESTS.length, state });
}
