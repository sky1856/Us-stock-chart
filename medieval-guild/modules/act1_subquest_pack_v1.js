// act1_subquest_pack_v1 — Act 1 subquest pack (4 quests), pure logic only.
//
// Confirmed quest titles (확정본):
//   브란의 화덕 불씨 / 들개 가죽 납품 / 여관 강아지 찾기 / 낡은 망루 보수
//
// Contract:
// - Deterministic: same inputs always produce deep-equal outputs.
//   No randomness, no clock reads, no browser globals, no I/O.
// - Fail-closed: any invalid input returns { ok:false, error:{code,message} }
//   and, when a valid state was supplied, that exact state reference unchanged.
// - Immutable: inputs are never mutated; every returned state/reward is
//   deeply frozen. Transitions return a brand-new state object.
// - One event counts exactly one physical object: recordProgress events are
//   { kind, targetId, instanceId } with no amount field. The instanceId
//   identifies the concrete object (this dog, this hide, this search spot);
//   the same instanceId can never count twice toward the same step
//   (DUPLICATE_INSTANCE), so repeating progress on one object cannot fill a
//   multi-count objective. Reusing an id in a later step is a different
//   interaction (talk to an NPC, later deliver to the same NPC) and is allowed.
// - Prerequisite bypass is blocked structurally: validateState rejects any
//   internally inconsistent state, so every transition (not just accept)
//   enforces the gates. A non-available quest must carry an acceptance
//   snapshot proving act/level/flag gates were met, its seenInstanceIds must
//   match its progress, and a quest with a prerequisite may only leave
//   "available" while that prerequisite is completed. Note a pure module
//   cannot authenticate a wholly forged-but-consistent state, nor detect
//   replay of a superseded state object; the host must persist only the
//   newest returned state (save-envelope minRevision guards rollbacks).
//   instanceId must match [a-z][a-z0-9_]{0,63}.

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
    id: 'bran_hearth_ember',
    title: '브란의 화덕 불씨',
    giver: 'bran',
    zone: 'smithy',
    minLevel: 1,
    requiredFlag: null,
    prereqQuestId: null,
    steps: [
      { id: 'hear_bran', kind: 'talk', targetId: 'bran', count: 1, label: '브란에게 화덕 사정 듣기' },
      { id: 'gather_embers', kind: 'collect', targetId: 'hearth_ember', count: 3, label: '꺼지지 않은 불씨 모으기' },
      { id: 'stoke_hearth', kind: 'inspect', targetId: 'bran_hearth', count: 1, label: '화덕에 불씨 살리기' },
      { id: 'report_bran', kind: 'deliver', targetId: 'bran', count: 1, label: '브란에게 보고하기' },
    ],
    choices: [
      { id: 'help_stoke', label: '불씨 살리는 일을 거든다', goldDelta: 0, reputationDelta: 3 },
      { id: 'demand_payment', label: '수고비를 요구한다', goldDelta: 40, reputationDelta: -2 },
    ],
    reward: { gold: 80, xp: 60, reputation: 2, items: [{ itemId: 'iron_ingot', count: 2 }] },
  },
  {
    id: 'wild_dog_hide_delivery',
    title: '들개 가죽 납품',
    giver: 'tanner',
    zone: 'village_outskirts',
    minLevel: 2,
    requiredFlag: 'met_tanner',
    prereqQuestId: null,
    steps: [
      { id: 'take_order', kind: 'talk', targetId: 'tanner', count: 1, label: '무두장이 주문 받기' },
      { id: 'gather_hides', kind: 'collect', targetId: 'wild_dog_hide', count: 5, label: '들개 가죽 모으기' },
      { id: 'deliver_hides', kind: 'deliver', targetId: 'tanner', count: 1, label: '가죽 납품하기' },
    ],
    choices: [
      { id: 'fair_price', label: '정가로 받는다', goldDelta: 0, reputationDelta: 2 },
      { id: 'haggle', label: '값을 올려 부른다', goldDelta: 25, reputationDelta: -1 },
    ],
    reward: { gold: 60, xp: 50, reputation: 1, items: [{ itemId: 'leather_strap', count: 2 }] },
  },
  {
    id: 'inn_puppy_search',
    title: '여관 강아지 찾기',
    giver: 'innkeeper',
    zone: 'inn',
    minLevel: 1,
    requiredFlag: 'met_innkeeper',
    prereqQuestId: null,
    steps: [
      { id: 'hear_innkeeper', kind: 'talk', targetId: 'innkeeper', count: 1, label: '여관 주인에게 강아지 이야기 듣기' },
      { id: 'search_spots', kind: 'inspect', targetId: 'inn_search_spot', count: 3, label: '여관 구석구석 살펴보기' },
      { id: 'find_puppy', kind: 'inspect', targetId: 'inn_puppy', count: 1, label: '강아지 찾기' },
      { id: 'return_puppy', kind: 'deliver', targetId: 'innkeeper', count: 1, label: '강아지 돌려주기' },
    ],
    choices: [
      { id: 'return_quietly', label: '조용히 돌려준다', goldDelta: 0, reputationDelta: 4 },
      { id: 'ask_reward', label: '사례를 요구한다', goldDelta: 30, reputationDelta: -1 },
    ],
    reward: { gold: 50, xp: 70, reputation: 2, items: [{ itemId: 'inn_meal_ticket', count: 1 }] },
  },
  {
    id: 'old_watchtower_repair',
    title: '낡은 망루 보수',
    giver: 'scout_captain',
    zone: 'old_watchtower',
    minLevel: 3,
    requiredFlag: null,
    prereqQuestId: 'bran_hearth_ember',
    steps: [
      { id: 'hear_captain', kind: 'talk', targetId: 'scout_captain', count: 1, label: '정찰대장에게 보수 지시 받기' },
      { id: 'gather_planks', kind: 'collect', targetId: 'repair_plank', count: 4, label: '보수용 널빤지 모으기' },
      { id: 'repair_points', kind: 'inspect', targetId: 'watchtower_repair_point', count: 3, label: '망루 보수 지점 손보기' },
      { id: 'report_captain', kind: 'deliver', targetId: 'scout_captain', count: 1, label: '정찰대장에게 보고하기' },
    ],
    choices: [
      { id: 'reinforce_extra', label: '사비로 더 단단히 보강한다', goldDelta: -50, reputationDelta: 5 },
      { id: 'minimal_repair', label: '지시만큼만 보수한다', goldDelta: 0, reputationDelta: 0 },
    ],
    reward: { gold: 120, xp: 140, reputation: 3, items: [{ itemId: 'scout_token', count: 1 }] },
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
  return {
    status: 'available', stepIndex: 0, progress: 0, attempts: 0, choiceId: null,
    seenInstanceIds: [], acceptance: null,
  };
}

export function createState() {
  const quests = {};
  for (const quest of QUESTS) quests[quest.id] = freshEntry();
  return deepFreeze({ version: VERSION, quests });
}

function flagsProblem(flags) {
  if (!Array.isArray(flags) || flags.length > 128) return 'flags must be an array of at most 128';
  const seen = new Set();
  for (const flag of flags) {
    if (typeof flag !== 'string' || !ID_PATTERN.test(flag)) return 'invalid flag';
    if (seen.has(flag)) return 'duplicate flag';
    seen.add(flag);
  }
  return null;
}

// The acceptance snapshot records the context the quest was accepted under.
// A quest that has left "available" must prove its gates were met; without
// this, a hand-built active/ready entry would bypass level/flag checks that
// acceptQuest performs.
function acceptanceProblem(quest, acceptance) {
  if (!isPlainObject(acceptance)) return 'acceptance must be a plain object';
  if (!hasExactKeys(acceptance, ['act', 'level', 'flags'])) {
    return 'acceptance has missing or unknown fields';
  }
  if (acceptance.act !== 1) return 'acceptance act must be 1';
  if (!isIntIn(acceptance.level, 1, 99)) return 'acceptance level out of range';
  if (acceptance.level < quest.minLevel) return 'acceptance level below quest minimum';
  const problem = flagsProblem(acceptance.flags);
  if (problem) return problem;
  if (quest.requiredFlag !== null && !acceptance.flags.includes(quest.requiredFlag)) {
    return 'acceptance missing required flag';
  }
  return null;
}

function seenProblem(entry) {
  if (!Array.isArray(entry.seenInstanceIds)) return 'seenInstanceIds must be an array';
  const seen = new Set();
  for (const instanceId of entry.seenInstanceIds) {
    if (typeof instanceId !== 'string' || !ID_PATTERN.test(instanceId)) return 'invalid seen instanceId';
    if (seen.has(instanceId)) return 'duplicate seen instanceId';
    seen.add(instanceId);
  }
  // Exactly one distinct object per counted progress point of the current
  // step; no progress may exist without the objects that produced it.
  if (entry.seenInstanceIds.length !== entry.progress) {
    return 'seenInstanceIds must match current step progress';
  }
  return null;
}

function entryError(quest, entry) {
  if (!isPlainObject(entry)) return 'entry must be a plain object';
  if (!hasExactKeys(entry, ['status', 'stepIndex', 'progress', 'attempts', 'choiceId', 'seenInstanceIds', 'acceptance'])) {
    return 'entry has missing or unknown fields';
  }
  if (!STATUSES.includes(entry.status)) return 'unknown status';
  if (!isIntIn(entry.attempts, 0, 999)) return 'attempts out of range';
  const stepCount = quest.steps.length;
  if (!isIntIn(entry.stepIndex, 0, stepCount)) return 'stepIndex out of range';
  if (!isIntIn(entry.progress, 0, 999)) return 'progress out of range';
  const seenIssue = seenProblem(entry);
  if (seenIssue) return seenIssue;

  const choiceValid =
    entry.choiceId === null ||
    (typeof entry.choiceId === 'string' && quest.choices.some((c) => c.id === entry.choiceId));
  if (!choiceValid) return 'unknown choiceId';

  switch (entry.status) {
    case 'available':
      if (entry.stepIndex !== 0 || entry.progress !== 0 || entry.choiceId !== null || entry.acceptance !== null) {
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
      const problem = acceptanceProblem(quest, entry.acceptance);
      if (problem) return problem;
      break;
    }
    case 'ready':
      if (entry.stepIndex !== stepCount || entry.progress !== 0 || entry.choiceId !== null) {
        return 'ready entry must sit past last step with no choice';
      }
      { const problem = acceptanceProblem(quest, entry.acceptance); if (problem) return problem; }
      break;
    case 'completed':
      if (entry.stepIndex !== stepCount || entry.progress !== 0 || entry.choiceId === null) {
        return 'completed entry must record a choice';
      }
      { const problem = acceptanceProblem(quest, entry.acceptance); if (problem) return problem; }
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
  // Cross-quest prerequisite invariant: a quest may only have left
  // "available" (active/ready/completed/failed) while its prerequisite is
  // completed. Checking this in validateState makes recordProgress,
  // turnInQuest, etc. enforce it too, not just acceptQuest.
  for (const quest of QUESTS) {
    if (quest.prereqQuestId === null) continue;
    const entry = state.quests[quest.id];
    if (entry.status !== 'available' && state.quests[quest.prereqQuestId].status !== 'completed') {
      return fail(
        'INVALID_STATE',
        `${quest.id}: prerequisite ${quest.prereqQuestId} is not completed`,
      );
    }
  }
  return succeed({});
}

function validateContext(context) {
  if (!isPlainObject(context)) return 'context must be a plain object';
  if (!hasExactKeys(context, ['act', 'level', 'flags'])) return 'context has missing or unknown fields';
  if (!isIntIn(context.act, 1, 99)) return 'act out of range';
  if (!isIntIn(context.level, 1, 99)) return 'level out of range';
  return flagsProblem(context.flags);
}

function cloneEntry(entry) {
  return {
    ...entry,
    seenInstanceIds: [...entry.seenInstanceIds],
    acceptance: entry.acceptance === null
      ? null
      : { act: entry.acceptance.act, level: entry.acceptance.level, flags: [...entry.acceptance.flags] },
  };
}

function cloneState(state) {
  const quests = {};
  for (const quest of QUESTS) quests[quest.id] = cloneEntry(state.quests[quest.id]);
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
  const acceptance = { act: context.act, level: context.level, flags: [...context.flags] };
  const next = withEntry(state, questId, { ...cloneEntry(entry), status: 'active', acceptance });
  return succeed({ state: next, questId });
}

export function recordProgress(state, questId, event) {
  const stateCheck = validateState(state);
  if (!stateCheck.ok) return stateCheck;
  const quest = getQuest(questId);
  if (!quest) return fail('UNKNOWN_QUEST', `unknown quest: ${String(questId)}`, state);
  if (!isPlainObject(event) || !hasExactKeys(event, ['kind', 'targetId', 'instanceId'])) {
    return fail('INVALID_EVENT', 'event must have exactly kind, targetId, instanceId (one object per event, no amount)', state);
  }
  if (typeof event.kind !== 'string' || !ID_PATTERN.test(event.kind)) {
    return fail('INVALID_EVENT', 'invalid event kind', state);
  }
  if (typeof event.targetId !== 'string' || !ID_PATTERN.test(event.targetId)) {
    return fail('INVALID_EVENT', 'invalid event targetId', state);
  }
  if (typeof event.instanceId !== 'string' || !ID_PATTERN.test(event.instanceId)) {
    return fail('INVALID_EVENT', 'invalid event instanceId', state);
  }

  const entry = state.quests[questId];
  if (entry.status !== 'active') return fail('NOT_ACTIVE', `quest is ${entry.status}`, state);
  const step = quest.steps[entry.stepIndex];
  if (event.kind !== step.kind || event.targetId !== step.targetId) {
    return fail('OBJECTIVE_MISMATCH', `current step expects ${step.kind}:${step.targetId}`, state);
  }
  if (entry.seenInstanceIds.includes(event.instanceId)) {
    return fail('DUPLICATE_INSTANCE', `object already counted for this step: ${event.instanceId}`, state);
  }

  const progress = entry.progress + 1;
  let nextEntry;
  if (progress >= step.count) {
    const stepIndex = entry.stepIndex + 1;
    nextEntry = {
      ...cloneEntry(entry),
      status: stepIndex >= quest.steps.length ? 'ready' : 'active',
      stepIndex,
      progress: 0,
      seenInstanceIds: [],
    };
  } else {
    nextEntry = {
      ...cloneEntry(entry),
      progress,
      seenInstanceIds: [...entry.seenInstanceIds, event.instanceId],
    };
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
  const next = withEntry(state, questId, { ...cloneEntry(entry), status: 'completed', choiceId });
  return succeed({ state: next, questId, choiceId, reward });
}

export function failQuest(state, questId) {
  const stateCheck = validateState(state);
  if (!stateCheck.ok) return stateCheck;
  const quest = getQuest(questId);
  if (!quest) return fail('UNKNOWN_QUEST', `unknown quest: ${String(questId)}`, state);
  const entry = state.quests[questId];
  if (entry.status !== 'active') return fail('NOT_ACTIVE', `quest is ${entry.status}`, state);
  const next = withEntry(state, questId, { ...cloneEntry(entry), status: 'failed' });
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
