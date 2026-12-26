/**
 * ai_act1_story_unlock_v1.js
 * Dark Salt Batch 8 — Act 1 3-step story <-> skill unlock FSM
 * and Goddess Lantern (여신의 등불) 3-stage monotonic evolution.
 *
 * Pure ES module: 0 imports, 0 external deps, 0 external URLs, 0 Math.random.
 */

export const MODULE_VERSION = '1.0.0';
export const SPEC_ID = 'dark_salt_act1_story_unlock_v1';

const FORBIDDEN_KEYS = Object.freeze(new Set(['__proto__', 'constructor', 'prototype']));

const isPlainObject = (value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const safeOwn = (obj, key) => {
  if (!isPlainObject(obj) || typeof key !== 'string' || FORBIDDEN_KEYS.has(key)) return undefined;
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (!desc || 'get' in desc || 'set' in desc) return undefined;
  return desc.value;
};

const freezeDeep = (value) => {
  if (value === null || typeof value !== 'object') return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) freezeDeep(value[key]);
  return value;
};

export const ACT1_STEPS = freezeDeep([
  { step: 1, id: 'cabin_heirloom_weapon', labelKo: '오두막 유품 무기', unlocksSkill: 'basic_attack', slot: 'left_click' },
  { step: 2, id: 'chief_father_skillbook', labelKo: '촌장집 아버지 기본 스킬책', unlocksSkill: 'primary_9oclock', slot: 'slot_9oclock' },
  { step: 3, id: 'plaza_shrine_lantern', labelKo: '광장 성소 초코여신 《여신의 등불》 하사', unlocksSkill: 'ultimate_12oclock', slot: 'slot_12oclock' },
]);

export const LANTERN_STAGES = freezeDeep([
  { stage: 0, id: 'none', labelKo: '미수령' },
  { stage: 1, id: 'dying_ember', labelKo: '꺼져가는 불씨' },
  { stage: 2, id: 'sacred_flame_lantern', labelKo: '성화의 등불' },
  { stage: 3, id: 'goddess_heart', labelKo: '여신의 심장' },
]);

export function createAct1StoryState() {
  return freezeDeep({
    specId: SPEC_ID,
    moduleVersion: MODULE_VERSION,
    completedStep: 0,
    unlockedSkills: [],
    lanternStage: 0,
    lanternStageId: 'none',
    lanternStageLabelKo: '미수령',
    consumedReceiptIds: [],
    absorbedEmberIds: [],
  });
}

function makeReceiptCheck(state, receipt, expectedKind) {
  if (!isPlainObject(receipt)) return { ok: false, reason: 'INVALID_RECEIPT' };
  const receiptId = safeOwn(receipt, 'receiptId');
  const kind = safeOwn(receipt, 'kind');
  const verified = safeOwn(receipt, 'verified');
  if (typeof receiptId !== 'string' || receiptId.trim() === '' || FORBIDDEN_KEYS.has(receiptId)) {
    return { ok: false, reason: 'INVALID_RECEIPT_ID' };
  }
  if (kind !== expectedKind) {
    return { ok: false, reason: 'RECEIPT_KIND_MISMATCH', expectedKind, receivedKind: kind };
  }
  if (verified !== undefined && typeof verified !== 'boolean') {
    return { ok: false, reason: 'INVALID_VERIFIED_FLAG' };
  }
  const alreadyConsumed = state.consumedReceiptIds.includes(receiptId);
  return { ok: true, receiptId, alreadyConsumed, verified: verified === true };
}

/**
 * Advances Act 1 story steps strictly in order (1 -> 2 -> 3).
 * Re-submitting the same step/receipt is idempotent (no duplicate unlock, no regression).
 */
export function advanceAct1StoryStep(state, targetStep, receipt) {
  if (!isPlainObject(state)) return { ok: false, reason: 'INVALID_STATE' };
  if (!Number.isInteger(targetStep) || targetStep < 1 || targetStep > 3) {
    return { ok: false, reason: 'INVALID_TARGET_STEP' };
  }
  const stepDef = ACT1_STEPS[targetStep - 1];
  const rc = makeReceiptCheck(state, receipt, stepDef.id);
  if (!rc.ok) return rc;

  if (rc.alreadyConsumed || targetStep <= state.completedStep) {
    return freezeDeep({
      ok: true,
      idempotent: true,
      changed: false,
      reason: rc.alreadyConsumed ? 'DUPLICATE_RECEIPT' : 'STEP_ALREADY_COMPLETED',
      unverified: !rc.verified,
      state,
    });
  }

  if (targetStep > state.completedStep + 1) {
    return {
      ok: false,
      reason: 'STEP_ORDER_VIOLATION',
      currentStep: state.completedStep,
      requiredStep: state.completedStep + 1,
    };
  }

  const nextSkills = state.unlockedSkills.includes(stepDef.unlocksSkill)
    ? [...state.unlockedSkills]
    : [...state.unlockedSkills, stepDef.unlocksSkill];

  const nextLanternStage = targetStep === 3 ? Math.max(state.lanternStage, 1) : state.lanternStage;
  const lanternMeta = LANTERN_STAGES[nextLanternStage];

  const nextState = freezeDeep({
    specId: SPEC_ID,
    moduleVersion: MODULE_VERSION,
    completedStep: targetStep,
    unlockedSkills: nextSkills,
    lanternStage: nextLanternStage,
    lanternStageId: lanternMeta.id,
    lanternStageLabelKo: lanternMeta.labelKo,
    consumedReceiptIds: [...state.consumedReceiptIds, rc.receiptId],
    absorbedEmberIds: [...state.absorbedEmberIds],
  });

  return freezeDeep({
    ok: true,
    idempotent: false,
    changed: true,
    unlockedSkill: stepDef.unlocksSkill,
    slot: stepDef.slot,
    unverified: !rc.verified,
    state: nextState,
  });
}

/**
 * Evolves 《여신의 등불》 strictly forward (1 -> 2 -> 3) upon boss ember absorption.
 * Blocks regression, blocks skipping directly past current+1, and keeps re-claims idempotent.
 */
export function evolveGoddessLantern(state, targetStage, emberReceipt) {
  if (!isPlainObject(state)) return { ok: false, reason: 'INVALID_STATE' };
  if (state.completedStep < 3 || state.lanternStage < 1) {
    return { ok: false, reason: 'LANTERN_NOT_GRANTED' };
  }
  if (!Number.isInteger(targetStage) || targetStage < 1 || targetStage > 3) {
    return { ok: false, reason: 'INVALID_LANTERN_STAGE' };
  }
  if (!isPlainObject(emberReceipt)) return { ok: false, reason: 'INVALID_EMBER_RECEIPT' };

  const emberId = safeOwn(emberReceipt, 'emberId');
  const receiptId = safeOwn(emberReceipt, 'receiptId');
  if (typeof emberId !== 'string' || emberId.trim() === '' || FORBIDDEN_KEYS.has(emberId)) {
    return { ok: false, reason: 'INVALID_EMBER_ID' };
  }
  if (typeof receiptId !== 'string' || receiptId.trim() === '' || FORBIDDEN_KEYS.has(receiptId)) {
    return { ok: false, reason: 'INVALID_RECEIPT_ID' };
  }

  if (state.absorbedEmberIds.includes(emberId) || state.consumedReceiptIds.includes(receiptId)) {
    return freezeDeep({
      ok: true,
      idempotent: true,
      changed: false,
      reason: 'EMBER_ALREADY_ABSORBED',
      state,
    });
  }

  if (targetStage < state.lanternStage) {
    return { ok: false, reason: 'LANTERN_REGRESSION_BLOCKED', currentStage: state.lanternStage, targetStage };
  }
  if (targetStage === state.lanternStage) {
    return freezeDeep({ ok: true, idempotent: true, changed: false, reason: 'STAGE_ALREADY_REACHED', state });
  }
  if (targetStage > state.lanternStage + 1) {
    return { ok: false, reason: 'LANTERN_SKIP_BLOCKED', currentStage: state.lanternStage, requiredStage: state.lanternStage + 1 };
  }

  const meta = LANTERN_STAGES[targetStage];
  const nextState = freezeDeep({
    specId: SPEC_ID,
    moduleVersion: MODULE_VERSION,
    completedStep: state.completedStep,
    unlockedSkills: [...state.unlockedSkills],
    lanternStage: targetStage,
    lanternStageId: meta.id,
    lanternStageLabelKo: meta.labelKo,
    consumedReceiptIds: [...state.consumedReceiptIds, receiptId],
    absorbedEmberIds: [...state.absorbedEmberIds, emberId],
  });

  return freezeDeep({
    ok: true,
    idempotent: false,
    changed: true,
    lanternStage: targetStage,
    lanternStageId: meta.id,
    lanternStageLabelKo: meta.labelKo,
    state: nextState,
  });
}
