// tutorial_quest_flow.js — 초코 여신 튜토리얼 1~3단계 → Act I 본편 전이 헬퍼 (CC2)
//
// 순수 ES module: DOM 접근 없음, Math.random 없음, 입력 상태를 절대 변경하지 않는다.
// 호출자는 반환된 새 state를 보관했다가 다음 호출에 다시 넘긴다.
//
// 경계(descriptor 방식): act_story_quests.js(PR #122 모듈)를 직접 import하지 않는다.
//   이 모듈은 Act I 첫 퀘스트를 descriptor(ACT1_FIRST_QUEST_DESCRIPTOR)로만 가리키며,
//   실제 수락/완료/목표 판정은 본편이 act_story_quests API로 수행한다. 상대경로
//   import를 피하므로 dungeon/ ↔ rpg/ 모듈 간 결합·순환 참조가 생기지 않고,
//   본편 퀘스트 id가 바뀌면 descriptor 한 곳(또는 호출자 주입 descriptor)만 고치면 된다.
//
// b6.tutorial 저장 구조(main batch6_blocks.js 기준)를 그대로 품는다:
//   { step:1~3(0=종료), skipped, completed, talked,
//     blessDay, blessBuff:'atk10'|'xp15'|null, relayDay, relayKills, relayClaimed,
//     noviceGranted }
//   여신 축복/릴레이/초보 장비 필드는 전이 중 보존만 하고 여기서 판정하지 않는다.
//
// 핵심 규칙:
//   - 단계 순서 강제: 현재 단계만 완료할 수 있다. 건너뛰기(미래 단계 완료)는
//     무변경 거부, 이미 완료한 단계 재전송은 duplicate:true 재생(무지급).
//   - 보상 멱등성: 보상 지급(silver/inventory)과 원장(claimedStepIds + ledger)은
//     같은 새 state 안에서 원자적으로 함께 일어난다. JSON 재로드 후 재전송해도
//     duplicate로만 재생되어 두 번 지급되지 않는다.
//   - 3단계 완료 시 Act I 첫 퀘스트 해금 전이는 정확히 1회(unlockedQuestIds 원장).
//   - 튜토리얼 미완료(미건너뜀) 상태에서는 스토리 퀘스트 접근/완료를 차단한다
//     (checkStoryQuestAccess). 명시적 건너뛰기(skipTutorial)는 보상 없이 해금만
//     1회 수행하는 별도 경로다.
//   - 구세이브(튜토리얼 기록 없음)는 migrateLegacySave로 1단계부터 시작하고,
//     이미 지나온 단계는 소급 보상 없이 claimed로만 기록한다.
//   - 오염 입력은 예외 없이 거부(null 또는 ok:false, 상태 무변경).
//   - 소수 은화는 내림·절삭 없이 십진 덧셈으로 보존한다(예: 287.2089609 + 10.5).
//   - 보상 수치는 연결 전 테스트 가설이며 밸런스 확정값이 아니다.

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

export const TUTORIAL_STEPS = deepFreeze([
  { step: 1, id: 'tutorial_step_1_goddess_talk', title: '초코 여신과 대화', reward: { silver: 10.5, items: {} } },
  { step: 2, id: 'tutorial_step_2_first_hunt', title: '첫 사냥', reward: { silver: 20.25, items: { healing_potion: 1 } } },
  { step: 3, id: 'tutorial_step_3_guild_oath', title: '길드 서약', reward: { silver: 30.75, items: { town_portal_scroll: 1 } } },
]);

// act_story_quests.js의 첫 퀘스트를 가리키는 연결점 descriptor (import 아님).
export const ACT1_FIRST_QUEST_DESCRIPTOR = deepFreeze({
  questId: 'act1_q1_monastery_bell',
  act: 1,
  order: 1,
  zone: 'arden_monastery',
});

const STEP_BY_ID = new Map(TUTORIAL_STEPS.map((s) => [s.id, s]));

// ---- 입력 검증 ---------------------------------------------------------------

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isNonNegFinite(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

function isStringArray(v) {
  return Array.isArray(v) && v.every((x) => typeof x === 'string' && x.length > 0);
}

function validInventory(inv) {
  return isPlainObject(inv)
    && Object.entries(inv).every(([k, n]) => k.length > 0 && Number.isInteger(n) && n > 0);
}

function validTutorial(t) {
  if (!isPlainObject(t)) return false;
  if (!Number.isInteger(t.step) || t.step < 0 || t.step > 3) return false;
  for (const k of ['skipped', 'completed', 'talked', 'relayClaimed', 'noviceGranted']) {
    if (typeof t[k] !== 'boolean') return false;
  }
  if (!(t.blessDay === null || (typeof t.blessDay === 'string' && t.blessDay.length > 0))) return false;
  if (!(t.blessBuff === null || t.blessBuff === 'atk10' || t.blessBuff === 'xp15')) return false;
  if (!(t.relayDay === null || (typeof t.relayDay === 'string' && t.relayDay.length > 0))) return false;
  if (!Number.isInteger(t.relayKills) || t.relayKills < 0 || t.relayKills > 9999) return false;
  return true;
}

function freshTutorial() {
  return {
    step: 1, skipped: false, completed: false, talked: false,
    blessDay: null, blessBuff: null, relayDay: null, relayKills: 0,
    relayClaimed: false, noviceGranted: false,
  };
}

// 상태 무결성:
//   - completedSteps는 1부터의 접두사(prefix), claimedStepIds/ledger와 1:1 일치
//   - tutorial.step/completed/skipped가 completedSteps와 모순 없음
//   - act1Unlocked ⇔ (튜토리얼 완료 또는 건너뜀), unlockedQuestIds 원장과 일치
export function isValidTutorialQuestFlowState(state) {
  if (!isPlainObject(state)) return false;
  if (state.version !== 1) return false;
  if (!isNonNegFinite(state.silver)) return false;
  if (!validInventory(state.inventory)) return false;
  if (!validTutorial(state.tutorial)) return false;
  if (!Array.isArray(state.completedSteps)) return false;
  if (!isStringArray(state.claimedStepIds)) return false;
  if (!Array.isArray(state.ledger)) return false;
  if (typeof state.act1Unlocked !== 'boolean') return false;
  if (!isStringArray(state.unlockedQuestIds)) return false;

  const done = state.completedSteps;
  if (done.length > 3) return false;
  for (let i = 0; i < done.length; i += 1) {
    if (done[i] !== i + 1) return false; // 순서 건너뛴 완료/중복
  }
  if (state.claimedStepIds.length !== done.length) return false;
  if (state.ledger.length !== done.length) return false;
  for (let i = 0; i < done.length; i += 1) {
    const def = TUTORIAL_STEPS[i];
    if (state.claimedStepIds[i] !== def.id) return false; // 지급-원장 불일치
    const entry = state.ledger[i];
    if (!isPlainObject(entry)) return false;
    if (entry.id !== def.id || entry.step !== def.step) return false;
    if (!isNonNegFinite(entry.silver)) return false;
    if (!validInventory(entry.items)) return false;
    if (typeof entry.migrated !== 'boolean') return false;
  }

  const t = state.tutorial;
  const allDone = done.length === 3;
  if (t.completed !== allDone) return false;
  if (t.skipped && allDone) return false;
  if (allDone || t.skipped) {
    if (t.step !== 0) return false;
  } else if (t.step !== done.length + 1) {
    return false;
  }

  const shouldUnlock = allDone || t.skipped;
  if (state.act1Unlocked !== shouldUnlock) return false;
  if (shouldUnlock) {
    if (state.unlockedQuestIds.length !== 1) return false;
    if (state.unlockedQuestIds[0] !== ACT1_FIRST_QUEST_DESCRIPTOR.questId) return false;
  } else if (state.unlockedQuestIds.length !== 0) {
    return false;
  }
  return true;
}

function cloneState(state) {
  return {
    version: 1,
    silver: state.silver,
    inventory: { ...state.inventory },
    tutorial: { ...state.tutorial },
    completedSteps: [...state.completedSteps],
    claimedStepIds: [...state.claimedStepIds],
    ledger: state.ledger.map((e) => ({ ...e, items: { ...e.items } })),
    act1Unlocked: state.act1Unlocked,
    unlockedQuestIds: [...state.unlockedQuestIds],
  };
}

// 십진 덧셈: 부동소수 오차로 소수 은화가 깎이지 않게 문자열 십진으로 더한다.
function addDecimal(a, b) {
  const parse = (v) => {
    const s = String(v);
    if (/[eE]/.test(s)) return null;
    const [whole, frac = ''] = s.split('.');
    return { whole, frac };
  };
  const pa = parse(a);
  const pb = parse(b);
  if (!pa || !pb) return a + b;
  const scale = Math.max(pa.frac.length, pb.frac.length);
  const toInt = (p) => BigInt(p.whole + p.frac.padEnd(scale, '0'));
  const sum = (toInt(pa) + toInt(pb)).toString().padStart(scale + 1, '0');
  if (scale === 0) return Number(sum);
  return Number(`${sum.slice(0, -scale)}.${sum.slice(-scale)}`);
}

// ---- 생성 / 저장 / 재로드 -----------------------------------------------------

// 신규 게임 전용. 오염 입력은 예외 없이 null.
export function createTutorialQuestFlow(init) {
  const input = init === undefined ? {} : init;
  if (!isPlainObject(input)) return null;
  const silver = input.silver === undefined ? 0 : input.silver;
  const inventory = input.inventory === undefined ? {} : input.inventory;
  if (!isNonNegFinite(silver)) return null;
  if (!validInventory(inventory)) return null;
  return {
    version: 1,
    silver,
    inventory: { ...inventory },
    tutorial: freshTutorial(),
    completedSteps: [],
    claimedStepIds: [],
    ledger: [],
    act1Unlocked: false,
    unlockedQuestIds: [],
  };
}

export function serializeTutorialQuestFlow(state) {
  if (!isValidTutorialQuestFlowState(state)) return null;
  return JSON.stringify(cloneState(state));
}

// JSON 문자열 또는 파싱된 객체. 오염·불일치 저장본은 null.
// 재로드는 반드시 이 경로를 쓴다(create로 다시 만들면 원장이 사라져 재지급된다).
export function restoreTutorialQuestFlow(saved) {
  let parsed = saved;
  if (typeof saved === 'string') {
    try {
      parsed = JSON.parse(saved);
    } catch {
      return null;
    }
  }
  if (!isValidTutorialQuestFlowState(parsed)) return null;
  return cloneState(parsed);
}

// ---- 구세이브 마이그레이션 ------------------------------------------------------

// 입력 형태(모두 허용):
//   - null/undefined/{}                 : 튜토리얼 기록 없는 구세이브 → 1단계부터
//   - { b6: { tutorial?, ... }, silver?, inventory? } : 본편 guild 저장 형태
//   - { tutorial: {...}, silver?, inventory? }
//   - 이미 이 모듈의 state              : 그대로 검증해 반환(migrated:false)
// 이미 지나온 단계는 소급 보상 없이 claimed/ledger(migrated:true)로만 기록한다.
// 오염된 tutorial(step 범위 밖·타입 오류 등)은 무예외 거부(ok:false).
export function migrateLegacySave(saved) {
  const reject = (error) => ({
    ok: false, error, state: null, migrated: false, source: null, reward: null,
  });
  if (saved === null || saved === undefined) {
    return {
      ok: true, error: null, state: createTutorialQuestFlow(),
      migrated: true, source: 'legacy_no_tutorial', reward: null,
    };
  }
  if (!isPlainObject(saved)) return reject('invalid_save');
  if (saved.version === 1 && 'completedSteps' in saved) {
    if (!isValidTutorialQuestFlowState(saved)) return reject('invalid_state');
    return {
      ok: true, error: null, state: cloneState(saved),
      migrated: false, source: 'current', reward: null,
    };
  }

  const silver = saved.silver === undefined ? 0 : saved.silver;
  const inventory = saved.inventory === undefined ? {} : saved.inventory;
  if (!isNonNegFinite(silver)) return reject('invalid_save');
  if (!validInventory(inventory)) return reject('invalid_save');

  let rawTutorial;
  if (isPlainObject(saved.b6)) rawTutorial = saved.b6.tutorial;
  else if ('tutorial' in saved) rawTutorial = saved.tutorial;
  else rawTutorial = undefined;

  if (rawTutorial === undefined || rawTutorial === null) {
    const state = createTutorialQuestFlow({ silver, inventory });
    return {
      ok: true, error: null, state,
      migrated: true, source: 'legacy_no_tutorial', reward: null,
    };
  }
  if (!isPlainObject(rawTutorial)) return reject('invalid_tutorial');

  // 누락 필드는 b6 기본값으로 채우되, 있는 필드의 타입/범위 오류는 거부한다.
  const t = { ...freshTutorial(), ...rawTutorial };
  if (!validTutorial(t)) return reject('invalid_tutorial');
  if (t.completed && t.skipped) return reject('invalid_tutorial');
  // b6 정규화와 동일하게 step 0 + 미완료·미건너뜀은 1단계로 복구한다.
  if (t.step === 0 && !t.completed && !t.skipped) t.step = 1;

  let doneCount;
  if (t.completed) doneCount = 3;
  else if (t.skipped) doneCount = Math.max(0, Math.min(2, (rawTutorial.step || 1) - 1));
  else doneCount = t.step - 1;

  const state = createTutorialQuestFlow({ silver, inventory });
  state.tutorial = {
    ...t,
    step: (t.completed || t.skipped) ? 0 : doneCount + 1,
    completed: doneCount === 3,
  };
  for (let i = 0; i < doneCount; i += 1) {
    const def = TUTORIAL_STEPS[i];
    state.completedSteps.push(def.step);
    state.claimedStepIds.push(def.id);
    state.ledger.push({ id: def.id, step: def.step, silver: 0, items: {}, migrated: true });
  }
  if (doneCount === 3 || t.skipped) {
    state.act1Unlocked = true;
    state.unlockedQuestIds = [ACT1_FIRST_QUEST_DESCRIPTOR.questId];
  }
  if (!isValidTutorialQuestFlowState(state)) return reject('invalid_tutorial');
  return {
    ok: true, error: null, state,
    migrated: true, source: 'legacy_tutorial', reward: null,
  };
}

// ---- 조회 ---------------------------------------------------------------------

export function getFlowStatus(state) {
  if (!isValidTutorialQuestFlowState(state)) return null;
  const t = state.tutorial;
  const phase = t.completed
    ? 'act1_unlocked'
    : t.skipped
      ? 'skipped_act1_unlocked'
      : 'tutorial';
  return {
    phase,
    currentStep: phase === 'tutorial' ? t.step : 0,
    completedSteps: [...state.completedSteps],
    tutorialCompleted: t.completed,
    tutorialSkipped: t.skipped,
    act1Unlocked: state.act1Unlocked,
    nextQuest: state.act1Unlocked ? { ...ACT1_FIRST_QUEST_DESCRIPTOR } : null,
  };
}

function resolveStep(stepOrId) {
  if (Number.isInteger(stepOrId)) {
    return TUTORIAL_STEPS.find((s) => s.step === stepOrId) || null;
  }
  if (typeof stepOrId === 'string') return STEP_BY_ID.get(stepOrId) || null;
  return null;
}

function rejectTransition(state, error) {
  return {
    ok: false, error, state, duplicate: false,
    reward: null, ledgerEntry: null, unlockedQuest: null,
  };
}

// ---- 전이 ---------------------------------------------------------------------

// 현재 단계 완료. 보상+원장+ (3단계면) Act I 해금이 한 state에서 원자 적용된다.
// 이미 완료한 단계 재전송은 duplicate:true, 무지급, 입력 state 그대로 반환.
export function completeTutorialStep(state, stepOrId) {
  if (!isValidTutorialQuestFlowState(state)) return rejectTransition(state, 'invalid_state');
  const def = resolveStep(stepOrId);
  if (!def) return rejectTransition(state, 'unknown_step');
  if (state.completedSteps.includes(def.step)) {
    return {
      ok: true, error: null, state, duplicate: true,
      reward: null, ledgerEntry: null,
      unlockedQuest: state.act1Unlocked ? { ...ACT1_FIRST_QUEST_DESCRIPTOR } : null,
    };
  }
  if (state.tutorial.skipped) return rejectTransition(state, 'tutorial_skipped');
  if (def.step !== state.tutorial.step) {
    return rejectTransition(state, 'prerequisite_incomplete');
  }

  const next = cloneState(state);
  next.silver = addDecimal(next.silver, def.reward.silver);
  for (const [itemId, n] of Object.entries(def.reward.items)) {
    next.inventory[itemId] = (next.inventory[itemId] ?? 0) + n;
  }
  next.completedSteps.push(def.step);
  next.claimedStepIds.push(def.id);
  const ledgerEntry = {
    id: def.id, step: def.step,
    silver: def.reward.silver, items: { ...def.reward.items }, migrated: false,
  };
  next.ledger.push({ ...ledgerEntry, items: { ...ledgerEntry.items } });
  if (def.step === 1) next.tutorial.talked = true;

  let unlockedQuest = null;
  if (def.step === 3) {
    next.tutorial.step = 0;
    next.tutorial.completed = true;
    next.act1Unlocked = true;
    next.unlockedQuestIds = [ACT1_FIRST_QUEST_DESCRIPTOR.questId];
    unlockedQuest = { ...ACT1_FIRST_QUEST_DESCRIPTOR };
  } else {
    next.tutorial.step = def.step + 1;
  }
  return {
    ok: true, error: null, state: next, duplicate: false,
    reward: { silver: def.reward.silver, items: { ...def.reward.items } },
    ledgerEntry,
    unlockedQuest,
  };
}

// 명시적 건너뛰기: 단계 보상 없이 Act I 해금만 1회. 완료 후/재호출은 duplicate.
export function skipTutorial(state) {
  if (!isValidTutorialQuestFlowState(state)) return rejectTransition(state, 'invalid_state');
  if (state.act1Unlocked) {
    return {
      ok: true, error: null, state, duplicate: true,
      reward: null, ledgerEntry: null,
      unlockedQuest: { ...ACT1_FIRST_QUEST_DESCRIPTOR },
    };
  }
  const next = cloneState(state);
  next.tutorial.skipped = true;
  next.tutorial.step = 0;
  next.act1Unlocked = true;
  next.unlockedQuestIds = [ACT1_FIRST_QUEST_DESCRIPTOR.questId];
  return {
    ok: true, error: null, state: next, duplicate: false,
    reward: null, ledgerEntry: null,
    unlockedQuest: { ...ACT1_FIRST_QUEST_DESCRIPTOR },
  };
}

// Act I 전이 확정(호출자 확인용): 해금 상태면 descriptor를 duplicate로 재생하고,
// 미완료면 거부한다. 해금 자체는 completeTutorialStep(3)/skipTutorial에서 1회만 일어난다.
export function transitionToAct1(state) {
  if (!isValidTutorialQuestFlowState(state)) return rejectTransition(state, 'invalid_state');
  if (!state.act1Unlocked) return rejectTransition(state, 'tutorial_incomplete');
  return {
    ok: true, error: null, state, duplicate: true,
    reward: null, ledgerEntry: null,
    unlockedQuest: { ...ACT1_FIRST_QUEST_DESCRIPTOR },
  };
}

// ---- 스토리 퀘스트 게이트 -------------------------------------------------------

function validQuestDescriptor(descriptor) {
  if (typeof descriptor === 'string') return descriptor.length > 0;
  if (!isPlainObject(descriptor)) return false;
  const questId = descriptor.questId ?? descriptor.id;
  if (typeof questId !== 'string' || questId.length === 0) return false;
  if (descriptor.act !== undefined
    && (!Number.isInteger(descriptor.act) || descriptor.act < 1 || descriptor.act > 4)) return false;
  if (descriptor.order !== undefined
    && (!Number.isInteger(descriptor.order) || descriptor.order < 1)) return false;
  return true;
}

// 튜토리얼 미완료(미건너뜀)에서는 본편 스토리 퀘스트 선행 수락/완료를 차단한다.
// 해금 후에는 허용하되, 퀘스트 간 순서는 act_story_quests가 계속 강제한다.
export function checkStoryQuestAccess(state, descriptor) {
  if (!isValidTutorialQuestFlowState(state)) {
    return { ok: false, allowed: false, error: 'invalid_state', state };
  }
  if (!validQuestDescriptor(descriptor)) {
    return { ok: false, allowed: false, error: 'invalid_descriptor', state };
  }
  if (!state.act1Unlocked) {
    return { ok: false, allowed: false, error: 'tutorial_incomplete', state };
  }
  return { ok: true, allowed: true, error: null, state };
}

export default {
  TUTORIAL_STEPS,
  ACT1_FIRST_QUEST_DESCRIPTOR,
  isValidTutorialQuestFlowState,
  createTutorialQuestFlow,
  serializeTutorialQuestFlow,
  restoreTutorialQuestFlow,
  migrateLegacySave,
  getFlowStatus,
  completeTutorialStep,
  skipTutorial,
  transitionToAct1,
  checkStoryQuestAccess,
};
