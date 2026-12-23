// GEMINI 4번 일감: 2막 퀘스트·NPC 분기 상태 머신 & 보상 중복 방지 순수 모듈.
// 순수 ES module: import 0, 외부 의존성 0, DOM 0, Math.random 0.
// 기존 act2_harbor_quests_xx4.js는 수정하지 않고, 해당 ID 체계와 호환되도록 독립 설계했다.
// 오염 입력(undefined/null/던지는 getter/접근자/sparse/순환/프로토타입 키/비유한 수치)은
// Object.getOwnPropertyDescriptor 값만 읽는 스냅샷으로 fail-closed 거부한다.

export const MODULE_ID = 'act2_quest_state_gemini';
export const MODULE_VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'pure',
  deps: Object.freeze([]),
});

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const QUEST_STATES = Object.freeze({
  LOCKED: 'locked',
  AVAILABLE: 'available',
  ACTIVE: 'active',
  COMPLETED: 'completed',
  FAILED: 'failed',
  ABANDONED: 'abandoned',
});

export const ACT2_ENTRY_REQUIREMENT = Object.freeze({
  bridgeId: 'act1_to_act2_departure',
  bridgeModuleId: 'act1_to_act2_bridge_v44',
  requiredBridgeStates: Object.freeze(['arrived', 'completed']),
  requiredRecord: 'boss_defeat:blood_lord',
  minLevel: 12,
});

export const ACT2_NPC_IDS = Object.freeze([
  'harbormaster_bren',
  'captain_sela',
  'lighthouse_keeper_mara',
  'salt_merchant_odo',
  'tide_priest_lune',
]);

export const VALID_TRANSITIONS = Object.freeze({
  [QUEST_STATES.LOCKED]: Object.freeze([QUEST_STATES.AVAILABLE]),
  [QUEST_STATES.AVAILABLE]: Object.freeze([QUEST_STATES.ACTIVE]),
  [QUEST_STATES.ACTIVE]: Object.freeze([
    QUEST_STATES.COMPLETED,
    QUEST_STATES.FAILED,
    QUEST_STATES.ABANDONED,
  ]),
  [QUEST_STATES.ABANDONED]: Object.freeze([QUEST_STATES.ACTIVE]),
  [QUEST_STATES.FAILED]: Object.freeze([QUEST_STATES.ACTIVE]),
  [QUEST_STATES.COMPLETED]: Object.freeze([]),
});

function makeQuestDef({
  id,
  order,
  kind = 'main',
  giverNpcId,
  minLevel,
  prerequisites = [],
  branches = null,
  reward,
}) {
  const frozenBranches = branches
    ? Object.freeze(
        branches.map((b) =>
          Object.freeze({
            branchId: b.branchId,
            npcId: b.npcId,
            excludes: Object.freeze([...(b.excludes || [])]),
            bonusReward: Object.freeze({
              silver: b.bonusReward?.silver ?? 0,
              xp: b.bonusReward?.xp ?? 0,
              itemId: b.bonusReward?.itemId ?? null,
            }),
          })
        )
      )
    : null;

  return Object.freeze({
    id,
    order,
    kind,
    giverNpcId,
    minLevel,
    prerequisites: Object.freeze([...prerequisites]),
    branches: frozenBranches,
    reward: Object.freeze({
      silver: reward.silver,
      xp: reward.xp,
      itemId: reward.itemId ?? null,
    }),
  });
}

export const ACT2_QUEST_CATALOG = Object.freeze([
  makeQuestDef({
    id: 'h1_arrival_seal',
    order: 1,
    giverNpcId: 'harbormaster_bren',
    minLevel: 12,
    prerequisites: [],
    reward: { silver: 120, xp: 400, itemId: null },
  }),
  makeQuestDef({
    id: 'h2_tide_chart',
    order: 2,
    giverNpcId: 'captain_sela',
    minLevel: 13,
    prerequisites: ['h1_arrival_seal'],
    reward: { silver: 180, xp: 650, itemId: 'tide_chart' },
  }),
  makeQuestDef({
    id: 'h3_salt_warehouse',
    order: 3,
    giverNpcId: 'salt_merchant_odo',
    minLevel: 14,
    prerequisites: ['h2_tide_chart'],
    reward: { silver: 240, xp: 900, itemId: null },
  }),
  makeQuestDef({
    id: 'h4_lighthouse_oil',
    order: 4,
    giverNpcId: 'lighthouse_keeper_mara',
    minLevel: 15,
    prerequisites: ['h3_salt_warehouse'],
    branches: [
      {
        branchId: 'mara_flare',
        npcId: 'lighthouse_keeper_mara',
        excludes: ['odo_salt_barrier'],
        bonusReward: { silver: 40, xp: 150, itemId: null },
      },
      {
        branchId: 'odo_salt_barrier',
        npcId: 'salt_merchant_odo',
        excludes: ['mara_flare'],
        bonusReward: { silver: 80, xp: 100, itemId: null },
      },
    ],
    reward: { silver: 300, xp: 1150, itemId: 'lamp_oil' },
  }),
  makeQuestDef({
    id: 'h5_coastal_cave_bell',
    order: 5,
    giverNpcId: 'tide_priest_lune',
    minLevel: 16,
    prerequisites: ['h4_lighthouse_oil'],
    reward: { silver: 380, xp: 1500, itemId: 'drowned_bell_clapper' },
  }),
  makeQuestDef({
    id: 'h6_fortress_key',
    order: 6,
    giverNpcId: 'harbormaster_bren',
    minLevel: 17,
    prerequisites: ['h5_coastal_cave_bell'],
    reward: { silver: 460, xp: 1900, itemId: 'fortress_key' },
  }),
  makeQuestDef({
    id: 'h7_fortress_gate',
    order: 7,
    giverNpcId: 'tide_priest_lune',
    minLevel: 18,
    prerequisites: ['h6_fortress_key'],
    branches: [
      {
        branchId: 'sela_assault',
        npcId: 'captain_sela',
        excludes: ['lune_ritual'],
        bonusReward: { silver: 60, xp: 200, itemId: null },
      },
      {
        branchId: 'lune_ritual',
        npcId: 'tide_priest_lune',
        excludes: ['sela_assault'],
        bonusReward: { silver: 40, xp: 260, itemId: null },
      },
    ],
    reward: { silver: 560, xp: 2400, itemId: 'chapel_candle' },
  }),
  makeQuestDef({
    id: 'h8_fallen_archbishop',
    order: 8,
    giverNpcId: 'captain_sela',
    minLevel: 19,
    prerequisites: ['h7_fortress_gate'],
    reward: { silver: 900, xp: 4000, itemId: 'archbishop_relic' },
  }),
  makeQuestDef({
    id: 's1_sela_tide_oath',
    order: 9,
    kind: 'side',
    giverNpcId: 'captain_sela',
    minLevel: 15,
    prerequisites: ['h2_tide_chart'],
    reward: { silver: 150, xp: 520, itemId: null },
  }),
  makeQuestDef({
    id: 's2_lune_silent_bell',
    order: 10,
    kind: 'side',
    giverNpcId: 'tide_priest_lune',
    minLevel: 17,
    prerequisites: ['h5_coastal_cave_bell'],
    reward: { silver: 210, xp: 760, itemId: null },
  }),
]);

const QUEST_MAP = new Map(ACT2_QUEST_CATALOG.map((q) => [q.id, q]));
const NPC_SET = new Set(ACT2_NPC_IDS);
const VALID_STATE_SET = new Set(Object.values(QUEST_STATES));
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// --- Fail-closed descriptor-only snapshot ---------------------------------
function safeSnapshot(value, path, errors, seen) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      errors.push(`${path}:non-finite`);
      return undefined;
    }
    return value;
  }
  if (typeof value !== 'object') {
    errors.push(`${path}:unsupported-type`);
    return undefined;
  }
  if (seen.has(value)) {
    errors.push(`${path}:cycle`);
    return undefined;
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const ownKeys = Object.keys(value);
      if (ownKeys.length !== value.length) {
        errors.push(`${path}:sparse-or-extra`);
        return undefined;
      }
      const out = [];
      for (let i = 0; i < value.length; i += 1) {
        const desc = Object.getOwnPropertyDescriptor(value, String(i));
        if (!desc || !('value' in desc)) {
          errors.push(`${path}[${i}]:accessor`);
          return undefined;
        }
        const item = safeSnapshot(desc.value, `${path}[${i}]`, errors, seen);
        if (item === undefined && errors.length > 0) return undefined;
        out.push(item);
      }
      return out;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      errors.push(`${path}:not-plain-object`);
      return undefined;
    }
    const out = Object.create(null);
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) {
        errors.push(`${path}.${key}:forbidden-key`);
        return undefined;
      }
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc || !('value' in desc)) {
        errors.push(`${path}.${key}:accessor`);
        return undefined;
      }
      const item = safeSnapshot(desc.value, `${path}.${key}`, errors, seen);
      if (item === undefined && errors.length > 0) return undefined;
      out[key] = item;
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function readCleanObject(raw, label) {
  if (raw === undefined || raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: `${label}:must-be-plain-object` };
  }
  const errors = [];
  const data = safeSnapshot(raw, label, errors, new WeakSet());
  if (errors.length > 0) {
    return { ok: false, error: errors[0] };
  }
  return { ok: true, data };
}

function freezeState(state) {
  const quests = {};
  for (const key of Object.keys(state.quests)) {
    quests[key] = state.quests[key];
  }
  const branches = {};
  for (const key of Object.keys(state.branches)) {
    branches[key] = state.branches[key];
  }
  const claimedRewards = {};
  for (const key of Object.keys(state.claimedRewards)) {
    claimedRewards[key] = Object.freeze({ ...state.claimedRewards[key] });
  }
  const items = Object.freeze([...state.totals.items]);
  const history = Object.freeze(state.history.map((h) => Object.freeze({ ...h })));
  return Object.freeze({
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    playerLevel: state.playerLevel,
    entryUnlocked: state.entryUnlocked,
    quests: Object.freeze(quests),
    branches: Object.freeze(branches),
    claimedRewards: Object.freeze(claimedRewards),
    totals: Object.freeze({
      silver: state.totals.silver,
      xp: state.totals.xp,
      items,
    }),
    history,
  });
}

function isPlainRecordObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function prerequisitesMet(quests, def) {
  for (const preId of def.prerequisites) {
    if (quests[preId] !== QUEST_STATES.COMPLETED) return false;
  }
  return true;
}

function unlockEligibleQuests(quests, playerLevel, entryUnlocked) {
  if (!entryUnlocked) return;
  for (const def of ACT2_QUEST_CATALOG) {
    if (quests[def.id] !== QUEST_STATES.LOCKED) continue;
    if (playerLevel < def.minLevel) continue;
    if (prerequisitesMet(quests, def)) {
      quests[def.id] = QUEST_STATES.AVAILABLE;
    }
  }
}

export function createInitialQuestState(rawOptions = {}) {
  const snap = readCleanObject(rawOptions, 'options');
  if (!snap.ok) {
    return { ok: false, error: snap.error };
  }
  const opts = snap.data;
  // 기본값은 fail-closed(미해금): 명시적 증거(level >= 12, bridgeState arrived/completed,
  // records에 boss_defeat:blood_lord)를 모두 넘겼을 때만 entryUnlocked=true가 된다.
  const playerLevel = opts.playerLevel === undefined ? 1 : opts.playerLevel;
  if (!Number.isInteger(playerLevel) || playerLevel < 1 || playerLevel > 100) {
    return { ok: false, error: 'options.playerLevel:invalid' };
  }
  const bridgeState = opts.bridgeState === undefined ? 'not_started' : opts.bridgeState;
  if (typeof bridgeState !== 'string') {
    return { ok: false, error: 'options.bridgeState:invalid' };
  }
  const records = opts.records === undefined ? [] : opts.records;
  if (!Array.isArray(records) || !records.every((r) => typeof r === 'string')) {
    return { ok: false, error: 'options.records:invalid' };
  }

  const entryUnlocked =
    playerLevel >= ACT2_ENTRY_REQUIREMENT.minLevel &&
    ACT2_ENTRY_REQUIREMENT.requiredBridgeStates.includes(bridgeState) &&
    records.includes(ACT2_ENTRY_REQUIREMENT.requiredRecord);

  const quests = {};
  for (const def of ACT2_QUEST_CATALOG) {
    quests[def.id] = QUEST_STATES.LOCKED;
  }
  unlockEligibleQuests(quests, playerLevel, entryUnlocked);

  return {
    ok: true,
    state: freezeState({
      playerLevel,
      entryUnlocked,
      quests,
      branches: {},
      claimedRewards: {},
      totals: { silver: 0, xp: 0, items: [] },
      history: [],
    }),
  };
}

const BRANCH_POST_ACCEPT_STATES = new Set([
  QUEST_STATES.ACTIVE,
  QUEST_STATES.COMPLETED,
  QUEST_STATES.FAILED,
  QUEST_STATES.ABANDONED,
]);

export function validateQuestState(rawState) {
  const snap = readCleanObject(rawState, 'state');
  if (!snap.ok) return { ok: false, errors: [snap.error] };
  const s = snap.data;
  const errors = [];

  const levelValid = Number.isInteger(s.playerLevel) && s.playerLevel >= 1 && s.playerLevel <= 100;
  if (!levelValid) {
    errors.push('state.playerLevel:invalid');
  }
  if (typeof s.entryUnlocked !== 'boolean') {
    errors.push('state.entryUnlocked:invalid');
  }
  if (s.entryUnlocked === true && levelValid && s.playerLevel < ACT2_ENTRY_REQUIREMENT.minLevel) {
    errors.push('state.entryUnlocked:below-min-level');
  }
  if (!isPlainRecordObject(s.quests)) {
    errors.push('state.quests:invalid');
  } else {
    for (const key of Object.keys(s.quests)) {
      if (!QUEST_MAP.has(key)) errors.push(`state.quests.${key}:unknown-quest`);
      if (!VALID_STATE_SET.has(s.quests[key])) errors.push(`state.quests.${key}:invalid-state`);
    }
    for (const def of ACT2_QUEST_CATALOG) {
      if (!(def.id in s.quests)) {
        errors.push(`state.quests.${def.id}:missing-quest`);
        continue;
      }
      const st = s.quests[def.id];
      if (!VALID_STATE_SET.has(st)) continue;
      if (st === QUEST_STATES.LOCKED) continue;
      if (!s.entryUnlocked) {
        errors.push(`state.quests.${def.id}:unlocked-before-entry`);
      }
      // 레벨·선행 조건 일관성: 잠금 해제된 모든 상태(available/active/completed/failed/abandoned)에 강제
      if (levelValid && s.playerLevel < def.minLevel) {
        errors.push(`state.quests.${def.id}:player-level-below-min-level`);
      }
      if (!prerequisitesMet(s.quests, def)) {
        errors.push(`state.quests.${def.id}:prerequisite-not-met`);
      }
      // 분기 퀘스트는 완료 시 반드시 유효한 분기가 선택돼 있어야 한다.
      if (st === QUEST_STATES.COMPLETED && def.branches) {
        const chosen = isPlainRecordObject(s.branches) ? s.branches[def.id] : undefined;
        if (!chosen || !def.branches.some((b) => b.branchId === chosen)) {
          errors.push(`state.quests.${def.id}:branch-choice-missing`);
        }
      }
    }
  }

  if (!isPlainRecordObject(s.branches)) {
    errors.push('state.branches:invalid');
  } else {
    for (const questId of Object.keys(s.branches)) {
      const def = QUEST_MAP.get(questId);
      if (!def || !def.branches) {
        errors.push(`state.branches.${questId}:invalid-branch-quest`);
        continue;
      }
      const chosen = s.branches[questId];
      if (!def.branches.some((b) => b.branchId === chosen)) {
        errors.push(`state.branches.${questId}:unknown-branch:${String(chosen)}`);
        continue;
      }
      if (isPlainRecordObject(s.quests)) {
        const st = s.quests[questId];
        if (!BRANCH_POST_ACCEPT_STATES.has(st)) {
          errors.push(`state.branches.${questId}:branch-before-active`);
        }
      }
    }
  }

  const claimEntries = [];
  if (!isPlainRecordObject(s.claimedRewards)) {
    errors.push('state.claimedRewards:invalid');
  } else {
    for (const questId of Object.keys(s.claimedRewards)) {
      if (!QUEST_MAP.has(questId)) {
        errors.push(`state.claimedRewards.${questId}:unknown-quest`);
        continue;
      }
      const def = QUEST_MAP.get(questId);
      const claim = s.claimedRewards[questId];
      if (!isPlainRecordObject(claim)) {
        errors.push(`state.claimedRewards.${questId}:invalid-claim`);
        continue;
      }
      if (!Number.isFinite(claim.silver) || claim.silver < 0) {
        errors.push(`state.claimedRewards.${questId}:invalid-silver`);
      }
      if (!Number.isFinite(claim.xp) || claim.xp < 0) {
        errors.push(`state.claimedRewards.${questId}:invalid-xp`);
      }
      if (!isPlainRecordObject(s.quests) || s.quests[questId] !== QUEST_STATES.COMPLETED) {
        errors.push(`state.claimedRewards.${questId}:claimed-before-completed`);
        continue;
      }
      const branchId = isPlainRecordObject(s.branches) && typeof s.branches[questId] === 'string'
        ? s.branches[questId]
        : null;
      if (def.branches && branchId === null) {
        errors.push(`state.claimedRewards.${questId}:branch-choice-missing`);
        continue;
      }
      const expected = computeRewardPayload(def, branchId);
      if (
        claim.silver !== expected.silver ||
        claim.xp !== expected.xp ||
        claim.itemCount !== expected.items.length ||
        claim.branchId !== branchId
      ) {
        errors.push(`state.claimedRewards.${questId}:reward-mismatch`);
      }
      claimEntries.push({ expected });
    }
  }

  if (!isPlainRecordObject(s.totals)) {
    errors.push('state.totals:invalid');
  } else {
    if (!Number.isFinite(s.totals.silver) || s.totals.silver < 0) {
      errors.push('state.totals.silver:invalid');
    }
    if (!Number.isFinite(s.totals.xp) || s.totals.xp < 0) {
      errors.push('state.totals.xp:invalid');
    }
    if (!Array.isArray(s.totals.items) || !s.totals.items.every((i) => typeof i === 'string')) {
      errors.push('state.totals.items:invalid');
    }
    if (isPlainRecordObject(s.claimedRewards)) {
      let sumSilver = 0;
      let sumXp = 0;
      const expectedItems = [];
      for (const entry of claimEntries) {
        sumSilver += entry.expected.silver;
        sumXp += entry.expected.xp;
        for (const itemId of entry.expected.items) expectedItems.push(itemId);
      }
      if (Number.isFinite(s.totals.silver) && s.totals.silver !== sumSilver) {
        errors.push('state.totals.silver:mismatch-with-claims');
      }
      if (Number.isFinite(s.totals.xp) && s.totals.xp !== sumXp) {
        errors.push('state.totals.xp:mismatch-with-claims');
      }
      if (Array.isArray(s.totals.items) && s.totals.items.every((i) => typeof i === 'string')) {
        const actualItems = [...s.totals.items].sort();
        expectedItems.sort();
        if (
          actualItems.length !== expectedItems.length ||
          actualItems.some((v, i) => v !== expectedItems[i])
        ) {
          errors.push('state.totals.items:mismatch-with-claims');
        }
      }
    }
  }

  if (!Array.isArray(s.history)) {
    errors.push('state.history:invalid');
  }

  return { ok: errors.length === 0, errors };
}

function cloneMutableState(s) {
  const quests = {};
  for (const key of Object.keys(s.quests)) quests[key] = s.quests[key];
  const branches = {};
  for (const key of Object.keys(s.branches)) branches[key] = s.branches[key];
  const claimedRewards = {};
  for (const key of Object.keys(s.claimedRewards)) {
    claimedRewards[key] = { ...s.claimedRewards[key] };
  }
  return {
    playerLevel: s.playerLevel,
    entryUnlocked: s.entryUnlocked,
    quests,
    branches,
    claimedRewards,
    totals: {
      silver: s.totals.silver,
      xp: s.totals.xp,
      items: [...s.totals.items],
    },
    history: [...s.history],
  };
}

function computeRewardPayload(def, branchId) {
  let silver = def.reward.silver;
  let xp = def.reward.xp;
  const items = def.reward.itemId ? [def.reward.itemId] : [];
  if (def.branches && branchId) {
    const branch = def.branches.find((b) => b.branchId === branchId);
    if (branch) {
      silver += branch.bonusReward.silver;
      xp += branch.bonusReward.xp;
      if (branch.bonusReward.itemId) items.push(branch.bonusReward.itemId);
    }
  }
  return { silver, xp, items };
}

function assertValidTransition(current, target) {
  const allowed = VALID_TRANSITIONS[current] || [];
  return allowed.includes(target);
}

export function transitionQuest(rawState, rawAction) {
  const stateSnap = readCleanObject(rawState, 'state');
  if (!stateSnap.ok) return { ok: false, error: stateSnap.error };
  const actionSnap = readCleanObject(rawAction, 'action');
  if (!actionSnap.ok) return { ok: false, error: actionSnap.error };

  const validation = validateQuestState(stateSnap.data);
  if (!validation.ok) {
    return { ok: false, error: `invalid-state:${validation.errors[0]}` };
  }

  const action = actionSnap.data;
  if (typeof action.type !== 'string') {
    return { ok: false, error: 'action.type:invalid' };
  }

  const next = cloneMutableState(stateSnap.data);

  if (action.type === 'set_level') {
    if (!Number.isInteger(action.level) || action.level < next.playerLevel || action.level > 100) {
      return { ok: false, error: 'action.level:invalid' };
    }
    next.playerLevel = action.level;
    unlockEligibleQuests(next.quests, next.playerLevel, next.entryUnlocked);
    next.history.push({ type: 'set_level', level: action.level });
    return { ok: true, state: freezeState(next) };
  }

  if (action.type === 'restore') {
    // 저장 복구 시 이미 수령한 보상(claimedRewards)과 분기 결정은 절대 초기화하지 않는다.
    return { ok: true, state: freezeState(next), restored: true };
  }

  if (typeof action.questId !== 'string' || !QUEST_MAP.has(action.questId)) {
    return { ok: false, error: 'action.questId:unknown-quest' };
  }
  const def = QUEST_MAP.get(action.questId);
  const current = next.quests[def.id];

  switch (action.type) {
    case 'accept':
    case 'reaccept': {
      if (!next.entryUnlocked) return { ok: false, error: 'entry-locked' };
      if (next.playerLevel < def.minLevel) return { ok: false, error: 'level-too-low' };
      if (!prerequisitesMet(next.quests, def)) return { ok: false, error: 'prerequisite-not-met' };
      if (!assertValidTransition(current, QUEST_STATES.ACTIVE)) {
        return { ok: false, error: `invalid-transition:${current}->active` };
      }
      if (action.type === 'reaccept' && current === QUEST_STATES.AVAILABLE) {
        return { ok: false, error: 'reaccept-only-from-abandoned-or-failed' };
      }
      next.quests[def.id] = QUEST_STATES.ACTIVE;
      next.history.push({ type: action.type, questId: def.id });
      return { ok: true, state: freezeState(next) };
    }

    case 'choose_branch': {
      if (current !== QUEST_STATES.ACTIVE) {
        return { ok: false, error: `branch-requires-active:${current}` };
      }
      if (!def.branches) {
        return { ok: false, error: 'quest-has-no-branches' };
      }
      if (typeof action.branchId !== 'string') {
        return { ok: false, error: 'action.branchId:invalid' };
      }
      const chosen = def.branches.find((b) => b.branchId === action.branchId);
      if (!chosen) {
        return { ok: false, error: `unknown-branch:${action.branchId}` };
      }
      const existing = next.branches[def.id];
      if (existing && existing !== action.branchId) {
        return { ok: false, error: `branch-already-locked:${existing}` };
      }
      next.branches[def.id] = action.branchId;
      next.history.push({ type: 'choose_branch', questId: def.id, branchId: action.branchId });
      return { ok: true, state: freezeState(next) };
    }

    case 'complete': {
      if (!assertValidTransition(current, QUEST_STATES.COMPLETED)) {
        return { ok: false, error: `invalid-transition:${current}->completed` };
      }
      if (def.branches && !next.branches[def.id]) {
        return { ok: false, error: 'branch-choice-required-before-complete' };
      }
      next.quests[def.id] = QUEST_STATES.COMPLETED;
      unlockEligibleQuests(next.quests, next.playerLevel, next.entryUnlocked);
      next.history.push({ type: 'complete', questId: def.id });
      return { ok: true, state: freezeState(next) };
    }

    case 'abandon': {
      if (!assertValidTransition(current, QUEST_STATES.ABANDONED)) {
        return { ok: false, error: `invalid-transition:${current}->abandoned` };
      }
      next.quests[def.id] = QUEST_STATES.ABANDONED;
      next.history.push({ type: 'abandon', questId: def.id });
      return { ok: true, state: freezeState(next) };
    }

    case 'fail': {
      if (!assertValidTransition(current, QUEST_STATES.FAILED)) {
        return { ok: false, error: `invalid-transition:${current}->failed` };
      }
      next.quests[def.id] = QUEST_STATES.FAILED;
      next.history.push({ type: 'fail', questId: def.id });
      return { ok: true, state: freezeState(next) };
    }

    case 'claim_reward': {
      if (current !== QUEST_STATES.COMPLETED) {
        return { ok: false, error: `claim-requires-completed:${current}` };
      }
      if (def.branches && !next.branches[def.id]) {
        return { ok: false, error: 'branch-choice-missing' };
      }
      if (next.playerLevel < def.minLevel) {
        return { ok: false, error: 'level-too-low' };
      }
      if (next.claimedRewards[def.id]) {
        // Idempotent: 중복 지급 0, 이미 수령 상태 그대로 반환.
        return {
          ok: true,
          state: freezeState(next),
          granted: false,
          alreadyClaimed: true,
          reward: { silver: 0, xp: 0, items: [] },
        };
      }
      const payload = computeRewardPayload(def, next.branches[def.id] || null);
      next.claimedRewards[def.id] = {
        silver: payload.silver,
        xp: payload.xp,
        itemCount: payload.items.length,
        branchId: next.branches[def.id] || null,
      };
      next.totals.silver += payload.silver;
      next.totals.xp += payload.xp;
      for (const itemId of payload.items) next.totals.items.push(itemId);
      next.history.push({ type: 'claim_reward', questId: def.id });
      return {
        ok: true,
        state: freezeState(next),
        granted: true,
        alreadyClaimed: false,
        reward: Object.freeze({
          silver: payload.silver,
          xp: payload.xp,
          items: Object.freeze(payload.items),
        }),
      };
    }

    default:
      return { ok: false, error: `unknown-action:${action.type}` };
  }
}

export function claimQuestReward(state, questId) {
  return transitionQuest(state, { type: 'claim_reward', questId });
}

export function getNpcDialogueKey(rawState, npcId) {
  if (typeof npcId !== 'string' || !NPC_SET.has(npcId)) {
    return { ok: false, error: `unknown-npc:${String(npcId)}` };
  }
  const snap = readCleanObject(rawState, 'state');
  if (!snap.ok) return { ok: false, error: snap.error };
  const s = snap.data;
  if (!isPlainRecordObject(s.quests)) {
    return { ok: false, error: 'state.quests:invalid' };
  }

  const owned = ACT2_QUEST_CATALOG.filter((q) => q.giverNpcId === npcId);
  if (owned.some((q) => s.quests[q.id] === QUEST_STATES.ACTIVE)) {
    return { ok: true, key: 'active' };
  }
  if (owned.some((q) => s.quests[q.id] === QUEST_STATES.AVAILABLE)) {
    return { ok: true, key: 'greeting' };
  }
  if (owned.length > 0 && owned.every((q) => s.quests[q.id] === QUEST_STATES.COMPLETED)) {
    return { ok: true, key: 'done' };
  }
  return { ok: true, key: 'greeting' };
}
