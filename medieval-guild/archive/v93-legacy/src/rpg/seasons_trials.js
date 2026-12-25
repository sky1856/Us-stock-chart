// 《잿빛 길드: 심연의 상인》 — 시즌 시련 순수 모듈 (MUSE, 블록11)
// 규칙: DOM 접근 없음, 난수 없음, 상태 저장 없음(입력 -> 반환, 입력 불변).
// 본체 조립 시 호출측이 run 기록과 보상 상태를 연결한다.
//
// 시련 판정 원칙 (fail-closed):
// - 모든 시련은 run.cleared === true 를 기본 조건으로 요구한다.
// - 조건에 필요한 run 필드가 없거나 형식이 잘못되면 통과가 아니라 실패다.
//   (예: hitsTaken 누락 = 노히트 증명 불가 -> 실패)
// - 시간 제한은 경계 포함: elapsedSec === limitSec 이면 통과 (180초 정확히 통과).
//
// 시련 추가 방법:
// - createTrialRegistry([새 시련...]) 로 검증된 레지스트리를 만들어
//   evaluateTrial / claimTrialReward 에 넘긴다. id 중복·알 수 없는 조건 종류는
//   레지스트리 전체를 거부한다(부분 적용 없음).
// - 조건 종류: boss_defeated, no_hit, time_limit{limitSec}, no_potion,
//   max_stat{field,max}, min_stat{field,min}, flag_true{field}.
//
// 보상 중복지급 차단:
// - 완료 기록(seasonId+trialId)이 이미 있으면 재지급하지 않는다.
// - 칭호/유물은 id 기준 전역 1회만 지급한다. 다른 시련·시즌에서 이미 받은
//   보상은 duplicateRewards 로 분리하고, 완료 기록 자체는 남긴다.
// - 상태 형식이 깨져 있으면 지급하지 않는다(초기화해서 다시 주는 사고 방지).

export const TIME_ATTACK_LIMIT_SEC = 180;

export const TRIAL_CONDITION_KINDS = Object.freeze([
  'boss_defeated',
  'no_hit',
  'time_limit',
  'no_potion',
  'max_stat',
  'min_stat',
  'flag_true',
]);

export const REWARD_KINDS = Object.freeze(['title', 'relic']);

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

export const SEASONS = deepFreeze([
  { id: 'season_1', name: '잿빛 시즌' },
]);

export const TRIALS = deepFreeze([
  {
    id: 'trial_no_hit_boss',
    seasonId: 'season_1',
    name: '무피의 보스전',
    description: '보스를 한 대도 맞지 않고 처치한다.',
    conditions: [{ kind: 'boss_defeated' }, { kind: 'no_hit' }],
    rewards: [
      { kind: 'title', id: 'title_untouched_blade', name: '스치지 않은 검' },
      { kind: 'relic', id: 'relic_glass_heart', name: '유리 심장' },
    ],
  },
  {
    id: 'trial_time_attack_180',
    seasonId: 'season_1',
    name: '180초 타임어택',
    description: '180초 이내에 클리어한다. 정확히 180초도 통과한다.',
    conditions: [{ kind: 'time_limit', limitSec: TIME_ATTACK_LIMIT_SEC }],
    rewards: [
      { kind: 'title', id: 'title_swift_ledger', name: '빠른 장부' },
      { kind: 'relic', id: 'relic_ash_hourglass', name: '잿빛 모래시계' },
    ],
  },
  {
    id: 'trial_no_potion',
    seasonId: 'season_1',
    name: '마른 목의 시련',
    description: '물약을 한 병도 쓰지 않고 클리어한다.',
    conditions: [{ kind: 'no_potion' }],
    rewards: [
      { kind: 'title', id: 'title_dry_throat', name: '마른 목' },
      { kind: 'relic', id: 'relic_empty_flask', name: '빈 플라스크' },
    ],
  },
]);

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function isNonNegativeInteger(v) {
  return Number.isInteger(v) && v >= 0;
}

// 시련 정의 1건 검증. 오류 문자열 배열 반환(빈 배열 = 정상).
export function validateTrial(trial) {
  const errors = [];
  if (!trial || typeof trial !== 'object' || Array.isArray(trial)) {
    return ['trial_not_object'];
  }
  if (!isNonEmptyString(trial.id)) errors.push('trial_id_missing');
  if (trial.seasonId !== undefined && trial.seasonId !== null
    && !isNonEmptyString(trial.seasonId)) {
    errors.push('season_id_invalid');
  }
  if (!Array.isArray(trial.conditions) || trial.conditions.length === 0) {
    errors.push('conditions_missing');
  } else {
    for (const cond of trial.conditions) {
      if (!cond || typeof cond !== 'object' || !TRIAL_CONDITION_KINDS.includes(cond.kind)) {
        errors.push(`unknown_condition:${cond && cond.kind}`);
        continue;
      }
      if (cond.kind === 'time_limit'
        && !(isFiniteNumber(cond.limitSec) && cond.limitSec > 0)) {
        errors.push('time_limit_invalid');
      }
      if ((cond.kind === 'max_stat' || cond.kind === 'min_stat' || cond.kind === 'flag_true')
        && !isNonEmptyString(cond.field)) {
        errors.push(`${cond.kind}_field_missing`);
      }
      if (cond.kind === 'max_stat' && !isFiniteNumber(cond.max)) {
        errors.push('max_stat_max_invalid');
      }
      if (cond.kind === 'min_stat' && !isFiniteNumber(cond.min)) {
        errors.push('min_stat_min_invalid');
      }
    }
  }
  if (!Array.isArray(trial.rewards) || trial.rewards.length === 0) {
    errors.push('rewards_missing');
  } else {
    const seen = new Set();
    for (const reward of trial.rewards) {
      if (!reward || typeof reward !== 'object'
        || !REWARD_KINDS.includes(reward.kind) || !isNonEmptyString(reward.id)) {
        errors.push('reward_invalid');
        continue;
      }
      const key = `${reward.kind}:${reward.id}`;
      if (seen.has(key)) errors.push(`reward_duplicated_in_trial:${key}`);
      seen.add(key);
    }
  }
  return errors;
}

// 시련 목록 전체 검증(id 중복 포함).
export function validateTrialData(trials = TRIALS) {
  if (!Array.isArray(trials)) return ['trials_not_array'];
  const errors = [];
  const seen = new Set();
  for (const trial of trials) {
    errors.push(...validateTrial(trial));
    if (trial && isNonEmptyString(trial.id)) {
      if (seen.has(trial.id)) errors.push(`trial_id_duplicated:${trial.id}`);
      seen.add(trial.id);
    }
  }
  return errors;
}

function cloneTrial(trial) {
  return deepFreeze(JSON.parse(JSON.stringify(trial)));
}

// 기본 시련 + 추가 시련 레지스트리. 추가분이 하나라도 잘못되면
// 부분 적용 없이 기본 레지스트리만 돌려주고 errors 를 채운다.
export function createTrialRegistry(extraTrials = []) {
  const base = TRIALS.map(cloneTrial);
  if (!Array.isArray(extraTrials)) {
    return { ok: false, trials: deepFreeze(base), errors: ['extra_trials_not_array'] };
  }
  const merged = [...base, ...extraTrials];
  const errors = validateTrialData(merged);
  if (errors.length > 0) {
    return { ok: false, trials: deepFreeze(base), errors };
  }
  return { ok: true, trials: deepFreeze(merged.map(cloneTrial)), errors: [] };
}

function registryTrials(registry) {
  if (Array.isArray(registry)) return registry;
  if (registry && Array.isArray(registry.trials)) return registry.trials;
  return TRIALS;
}

export function listTrials(seasonId, registry) {
  const trials = registryTrials(registry);
  if (!seasonId) return [...trials];
  return trials.filter((t) => t.seasonId === seasonId);
}

export function getTrial(trialId, registry) {
  return registryTrials(registry).find((t) => t.id === trialId) || null;
}

function resolveTrial(trialOrId, registry) {
  if (typeof trialOrId === 'string') return getTrial(trialOrId, registry);
  if (trialOrId && typeof trialOrId === 'object') return trialOrId;
  return null;
}

// 조건 1건 판정. {ok, code} — code 는 실패 사유(통과 시 'ok').
function checkCondition(cond, run) {
  switch (cond.kind) {
    case 'boss_defeated':
      return run.bossDefeated === true
        ? { ok: true, code: 'ok' }
        : { ok: false, code: 'boss_not_defeated' };
    case 'no_hit':
      if (!isNonNegativeInteger(run.hitsTaken)) {
        return { ok: false, code: 'hits_taken_invalid' };
      }
      return run.hitsTaken === 0
        ? { ok: true, code: 'ok' }
        : { ok: false, code: 'hit_taken', hitsTaken: run.hitsTaken };
    case 'time_limit':
      // 검증된 양수 전투 타이머만 인정한다(0 이하는 기록 없음/비정상으로 실패 처리).
      if (!isFiniteNumber(run.elapsedSec) || run.elapsedSec <= 0) {
        return { ok: false, code: 'elapsed_invalid' };
      }
      // 경계 포함: 정확히 limitSec(180초) 통과, 초과만 실패.
      return run.elapsedSec <= cond.limitSec
        ? { ok: true, code: 'ok' }
        : {
          ok: false, code: 'time_exceeded',
          elapsedSec: run.elapsedSec, limitSec: cond.limitSec,
        };
    case 'no_potion':
      if (!isNonNegativeInteger(run.potionsUsed)) {
        return { ok: false, code: 'potions_used_invalid' };
      }
      return run.potionsUsed === 0
        ? { ok: true, code: 'ok' }
        : { ok: false, code: 'potion_used', potionsUsed: run.potionsUsed };
    case 'max_stat': {
      const value = run[cond.field];
      if (!isFiniteNumber(value)) return { ok: false, code: 'stat_invalid', field: cond.field };
      return value <= cond.max
        ? { ok: true, code: 'ok' }
        : { ok: false, code: 'condition_unmet', field: cond.field, value, max: cond.max };
    }
    case 'min_stat': {
      const value = run[cond.field];
      if (!isFiniteNumber(value)) return { ok: false, code: 'stat_invalid', field: cond.field };
      return value >= cond.min
        ? { ok: true, code: 'ok' }
        : { ok: false, code: 'condition_unmet', field: cond.field, value, min: cond.min };
    }
    case 'flag_true': {
      const value = run[cond.field] !== undefined
        ? run[cond.field]
        : (run.flags && typeof run.flags === 'object' ? run.flags[cond.field] : undefined);
      return value === true
        ? { ok: true, code: 'ok' }
        : { ok: false, code: 'condition_unmet', field: cond.field };
    }
    default:
      return { ok: false, code: 'unknown_condition' };
  }
}

// 시련 판정. run: {cleared, bossDefeated, hitsTaken, elapsedSec, potionsUsed,
// seasonId?, ...추가 스탯}. 반환 failures 에 실패 사유를 모두 모은다.
export function evaluateTrial(trialOrId, run, registry) {
  const trial = resolveTrial(trialOrId, registry);
  if (!trial) {
    return {
      passed: false, trialId: typeof trialOrId === 'string' ? trialOrId : null,
      failures: [{ code: 'unknown_trial' }],
    };
  }
  const trialErrors = validateTrial(trial);
  if (trialErrors.length > 0) {
    return {
      passed: false, trialId: trial.id || null,
      failures: trialErrors.map((code) => ({ code: 'invalid_trial', detail: code })),
    };
  }
  if (!run || typeof run !== 'object' || Array.isArray(run)) {
    return { passed: false, trialId: trial.id, failures: [{ code: 'invalid_run' }] };
  }
  const failures = [];
  if (trial.seasonId && run.seasonId !== undefined && run.seasonId !== trial.seasonId) {
    failures.push({ code: 'season_mismatch', seasonId: run.seasonId, trialSeasonId: trial.seasonId });
  }
  if (run.cleared !== true) failures.push({ code: 'not_cleared' });
  for (const cond of trial.conditions) {
    const { ok, ...failure } = checkCondition(cond, run);
    if (!ok) failures.push({ conditionKind: cond.kind, ...failure });
  }
  return { passed: failures.length === 0, trialId: trial.id, failures };
}

export function createTrialState() {
  return { completedTrials: [], titles: [], relics: [], processedReceiptIds: [] };
}
export const COMBAT_RECEIPT_SOURCE = 'combat_direct';

// 상태 형식 검증. 깨진 상태에서는 지급을 막기 위해 오류를 돌려준다.
// completedTrials 항목은 {trialId, seasonId} 객체 또는 trialId 문자열을 허용한다.
function validateState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    return ['state_not_object'];
  }
  const errors = [];
  for (const key of ['completedTrials', 'titles', 'relics']) {
    if (!Array.isArray(state[key])) errors.push(`${key}_not_array`);
  }
  if (state.processedReceiptIds !== undefined && !Array.isArray(state.processedReceiptIds)) {
    errors.push('processedReceiptIds_not_array');
  }
  if (errors.length > 0) return errors;
  for (const entry of state.completedTrials) {
    const valid = isNonEmptyString(entry)
      || (entry && typeof entry === 'object' && isNonEmptyString(entry.trialId));
    if (!valid) errors.push('completed_entry_invalid');
  }
  for (const key of ['titles', 'relics']) {
    for (const id of state[key]) {
      if (!isNonEmptyString(id)) errors.push(`${key}_entry_invalid`);
    }
  }
  for (const id of state.processedReceiptIds || []) {
    if (!isNonEmptyString(id)) errors.push('processedReceiptIds_entry_invalid');
  }
  return errors;
}

function completedKey(entry) {
  if (typeof entry === 'string') return `:${entry}`;
  return `${entry.seasonId || ''}:${entry.trialId}`;
}

function normalizeState(state) {
  const seenCompleted = new Set();
  const completedTrials = [];
  for (const entry of state.completedTrials) {
    const normalized = typeof entry === 'string'
      ? { trialId: entry, seasonId: null }
      : { trialId: entry.trialId, seasonId: entry.seasonId || null };
    const key = completedKey(normalized);
    if (!seenCompleted.has(key)) {
      seenCompleted.add(key);
      completedTrials.push(normalized);
    }
  }
  return {
    completedTrials,
    titles: [...new Set(state.titles)],
    relics: [...new Set(state.relics)],
    processedReceiptIds: [...new Set(state.processedReceiptIds || [])],
  };
}

// 시련 통과 시 보상 지급. 입력 state 는 바꾸지 않고 새 state 를 반환한다.
// 반환: {passed, granted, duplicateRewards, alreadyCompleted, failures, state}
// - 판정 실패/상태 오류: granted=[], state 는 입력 그대로(정규화본 아님).
// - 이미 완료한 시련: granted=[], alreadyCompleted=true, state 정규화본.
// - 칭호/유물 기보유: 그 보상만 duplicateRewards 로 빼고 나머지는 지급,
//   완료 기록은 남긴다.
export function claimTrialReward(state, trialOrId, run, registry) {
  const stateErrors = validateState(state);
  if (stateErrors.length > 0) {
    return {
      passed: false, granted: [], duplicateRewards: [], alreadyCompleted: false,
      failures: stateErrors.map((code) => ({ code: 'invalid_state', detail: code })),
      state,
    };
  }
  const trial = resolveTrial(trialOrId, registry);
  const evaluation = evaluateTrial(trialOrId, run, registry);
  if (!evaluation.passed) {
    return {
      passed: false, granted: [], duplicateRewards: [], alreadyCompleted: false,
      failures: evaluation.failures, state,
    };
  }
  const next = normalizeState(state);
  const seasonId = trial.seasonId || (run && run.seasonId) || null;
  const alreadyCompleted = next.completedTrials.some(
    (entry) => entry.trialId === trial.id && (entry.seasonId || null) === seasonId,
  );
  if (alreadyCompleted) {
    return {
      passed: true, granted: [], duplicateRewards: [], alreadyCompleted: true,
      failures: [], state: next,
    };
  }
  const granted = [];
  const duplicateRewards = [];
  for (const reward of trial.rewards) {
    const ownedList = reward.kind === 'title' ? next.titles : next.relics;
    if (ownedList.includes(reward.id)) {
      duplicateRewards.push({ ...reward });
    } else {
      ownedList.push(reward.id);
      granted.push({ ...reward });
    }
  }
  next.completedTrials.push({ trialId: trial.id, seasonId });
  return {
    passed: true, granted, duplicateRewards, alreadyCompleted: false,
    failures: [], state: next,
  };
}

/* ---- 전투 직접 기록 영수증 + 원자 정산 (본체 통합 기준) ----
 * 지표는 UI 입력값이 아니라 전투가 직접 기록한 receipt 로만 받는다.
 * receipt: { receiptId, source:'combat_direct', trialId, cleared,
 *   bossDefeated, hitsTaken, elapsedSec, potionsUsed, seasonId, ... }
 * settleTrialReward 는 완료 기록·칭호·유물·처리한 receiptId 를 하나의
 * 새 state 로 함께 반환한다. 본체는 이 state 를 한 번에 저장해야 하며,
 * 같은 receipt 재도착(저장·재접속 후 포함)은 보상 없이 차단된다.
 */
export function createCombatReceipt(receiptId, trialId, run) {
  if (!isNonEmptyString(receiptId) || !isNonEmptyString(trialId)
    || !run || typeof run !== 'object' || Array.isArray(run)) return null;
  return Object.freeze({ ...run, receiptId, trialId, source: COMBAT_RECEIPT_SOURCE });
}
export function settleTrialReward(state, receipt, registry) {
  const stateErrors = validateState(state);
  if (stateErrors.length > 0) {
    return { passed: false, granted: [], duplicateRewards: [], alreadyCompleted: false,
      alreadyProcessed: false, failures: stateErrors.map((code) => ({ code: 'invalid_state', detail: code })), state };
  }
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)
    || !isNonEmptyString(receipt.receiptId) || !isNonEmptyString(receipt.trialId)
    || receipt.source !== COMBAT_RECEIPT_SOURCE) {
    return { passed: false, granted: [], duplicateRewards: [], alreadyCompleted: false,
      alreadyProcessed: false, failures: [{ code: 'invalid_receipt_source' }], state };
  }
  const normalized = normalizeState(state);
  if (normalized.processedReceiptIds.includes(receipt.receiptId)) {
    return { passed: true, granted: [], duplicateRewards: [], alreadyCompleted: true,
      alreadyProcessed: true, receiptId: receipt.receiptId, failures: [], state: normalized };
  }
  const result = claimTrialReward(normalized, receipt.trialId, receipt, registry);
  if (!result.passed) return { ...result, alreadyProcessed: false, receiptId: receipt.receiptId, state };
  // 통과한 영수증은 완료/중복 여부와 무관하게 소비해 다른 시련에 재사용 못 하게 한다.
  const next = normalizeState(result.state);
  next.processedReceiptIds = [...new Set([...next.processedReceiptIds, receipt.receiptId])];
  return { ...result, alreadyProcessed: false, receiptId: receipt.receiptId, state: next };
}
