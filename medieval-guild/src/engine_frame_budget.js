// engine_frame_budget.js — II5 프레임 예산 정책 (참고 모듈, 로컬 제작)
//
// 통합 가이드
// -----------
// 1) 게임 루프는 일정 구간(예: 1초 또는 고정 프레임 수)의 프레임 시간(ms)을
//    모아 { batchId, frameTimesMs } 묶음으로 제출한다. batchId는 묶음마다
//    유일해야 하며, 같은 묶음을 재전송하면 batchId로 중복을 감지해
//    이중 카운트하지 않는다(멱등).
// 2) evaluateFrameBatch(state, batch, policy?)는 새 상태와 판정을 반환한다.
//    호출자는 반환된 state를 다음 호출에 그대로 넘긴다(상태는 불변 값).
// 3) 판정의 quality / lod는 "시각 품질" 조절에만 쓴다: LOD 거리 배율,
//    파티클 배율 등 렌더링 비용 항목만 바꾼다.
// 4) 핵심 불변식: 품질 판정은 타격 판정·게임 로직 입력에 영향을 주지
//    않는다. 모든 판정 출력은 affectsGameplay:false를 명시하며,
//    verifyGameplayIsolation()으로 판정 입력 객체가 무변경 통과함을
//    검증할 수 있다. 품질 단계가 달라도 같은 입력이면 같은 게임 결과여야
//    한다(결정론·공정성).
//
// 수치에 대하여
// -------------
// 아래 기본 수치(예산 16.7ms, EMA alpha, 연속 횟수, 쿨다운, LOD 배율 등)는
// 전부 "테스트 가설"이다. 실기기 성능은 미검증이며, 실제 기기(특히 저사양
// 모바일) 측정 없이 이 수치를 실서비스 기준으로 확정하면 안 된다.
// 정책은 policy 인자로 교체 가능하게 분리해 두었다.
//
// 규칙
// ----
// - 순수 ES module. DOM/Math.random/시간/네트워크 없음. 결정론적.
// - 입력 무변경. 반환은 깊은 복사 + 동결(frozen).
// - 오염 입력(NaN/음수/0 샘플, __proto__ 등 오염 키, 알 수 없는 키,
//   순환 참조, 비순수 객체)은 fail-closed: 품질을 바꾸지 않고 거부한다.

export const QUALITY_LEVELS = Object.freeze(['low', 'medium', 'high']);

// 품질 단계 → 모바일 LOD 연동 제안(데이터). 전부 테스트 가설 수치이며
// 실기기 미검증. lodDistanceScale: LOD 전환 거리 배율(작을수록 일찍
// 저해상 모델로 전환), particleScale: 파티클 수 배율.
export const QUALITY_LOD_MAP = Object.freeze({
  high: Object.freeze({
    quality: 'high',
    lodDistanceScale: 1.0,
    particleScale: 1.0,
    shadowScale: 1.0,
    affectsGameplay: false,
  }),
  medium: Object.freeze({
    quality: 'medium',
    lodDistanceScale: 0.75,
    particleScale: 0.6,
    shadowScale: 0.5,
    affectsGameplay: false,
  }),
  low: Object.freeze({
    quality: 'low',
    lodDistanceScale: 0.5,
    particleScale: 0.3,
    shadowScale: 0.25,
    affectsGameplay: false,
  }),
});

// 기본 정책 — 전부 테스트 가설. 실기기 성능 미검증.
export const DEFAULT_POLICY = Object.freeze({
  budgetMs: 16.7, // p95 프레임 시간 예산(60fps 가설)
  headroomRatio: 0.75, // p95 <= budget*0.75 이면 "여유"로 판정(히스테리시스 구간)
  emaAlpha: 0.2, // EMA 평활 계수
  minSamples: 20, // 이보다 적으면 판정 거부(보수 판정: 품질 무변경)
  downgradeStreakThreshold: 3, // 예산 초과가 연속 N회면 한 단계 하향
  upgradeStreakThreshold: 5, // 여유가 연속 M회면 한 단계 상향(M>N: 상향은 더 신중)
  cooldownBatches: 3, // 단계 변경 후 이 묶음 수 동안 추가 변경 금지
  maxSampleMs: 5000, // 이보다 큰 샘플은 탭 중단 등 오염으로 보고 거부
  maxSeenBatchIds: 128, // 멱등 검사용으로 기억하는 최근 batchId 수
});

const POLICY_KEYS = Object.keys(DEFAULT_POLICY);
const STATE_KEYS = [
  'quality',
  'downgradeStreak',
  'upgradeStreak',
  'cooldownRemaining',
  'seenBatchIds',
  'batchCount',
  'lastEmaMs',
  'lastP95Ms',
];
const BATCH_KEYS = ['batchId', 'frameTimesMs'];
const POLLUTED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// ---------- 내부 유틸 ----------

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// 순수 데이터(문자열/유한수/불리언/null/배열/순수객체)만 허용.
// 오염 키, 심볼 키, 순환, 함수, Date 등 비순수 객체는 거부.
function isCleanData(value, seen = new Set()) {
  if (value === null) return true;
  const t = typeof value;
  if (t === 'string' || t === 'boolean') return true;
  if (t === 'number') return Number.isFinite(value);
  if (t !== 'object') return false;
  if (seen.has(value)) return false;
  if (Object.getOwnPropertySymbols(value).length > 0) return false;
  seen.add(value);
  let ok;
  if (Array.isArray(value)) {
    ok = value.every((item) => isCleanData(item, seen));
  } else if (isPlainObject(value)) {
    ok = Object.keys(value).every(
      (key) => !POLLUTED_KEYS.has(key) && isCleanData(value[key], seen),
    );
  } else {
    ok = false;
  }
  seen.delete(value);
  return ok;
}

function deepCopyFreeze(value) {
  if (Array.isArray(value)) {
    return Object.freeze(value.map((item) => deepCopyFreeze(item)));
  }
  if (isPlainObject(value)) {
    const out = {};
    for (const key of Object.keys(value)) out[key] = deepCopyFreeze(value[key]);
    return Object.freeze(out);
  }
  return value;
}

function hasExactKeys(obj, keys) {
  const own = Object.keys(obj);
  return own.length === keys.length && keys.every((k) => Object.hasOwn(obj, k));
}

function isNonNegativeInt(v) {
  return Number.isInteger(v) && v >= 0;
}

function isPositiveFinite(v) {
  return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

// ---------- 정책 ----------

// 부분 정책 오버라이드를 기본값과 합쳐 검증한다. 오염/범위 밖이면 null.
export function resolvePolicy(overrides) {
  if (overrides === undefined) return deepCopyFreeze({ ...DEFAULT_POLICY });
  if (!isPlainObject(overrides) || !isCleanData(overrides)) return null;
  if (!Object.keys(overrides).every((k) => POLICY_KEYS.includes(k))) return null;
  const p = { ...DEFAULT_POLICY, ...overrides };
  const valid =
    isPositiveFinite(p.budgetMs) &&
    typeof p.headroomRatio === 'number' &&
    p.headroomRatio > 0 &&
    p.headroomRatio < 1 &&
    typeof p.emaAlpha === 'number' &&
    p.emaAlpha > 0 &&
    p.emaAlpha <= 1 &&
    Number.isInteger(p.minSamples) &&
    p.minSamples >= 1 &&
    Number.isInteger(p.downgradeStreakThreshold) &&
    p.downgradeStreakThreshold >= 1 &&
    Number.isInteger(p.upgradeStreakThreshold) &&
    p.upgradeStreakThreshold >= 1 &&
    isNonNegativeInt(p.cooldownBatches) &&
    isPositiveFinite(p.maxSampleMs) &&
    p.maxSampleMs >= p.budgetMs &&
    Number.isInteger(p.maxSeenBatchIds) &&
    p.maxSeenBatchIds >= 1;
  return valid ? deepCopyFreeze(p) : null;
}

// ---------- 샘플 통계 ----------

function validSamples(samples, maxSampleMs) {
  return (
    Array.isArray(samples) &&
    samples.length >= 1 &&
    samples.length <= 100000 &&
    samples.every((s) => isPositiveFinite(s) && s <= maxSampleMs)
  );
}

// EMA. 샘플 순서가 의미를 가진다(시간 순 제출 전제). 오염 입력이면 null.
export function computeEma(samples, alpha = DEFAULT_POLICY.emaAlpha, previousEmaMs = null) {
  if (!validSamples(samples, Number.POSITIVE_INFINITY)) return null;
  if (typeof alpha !== 'number' || !(alpha > 0) || alpha > 1) return null;
  if (previousEmaMs !== null && !isPositiveFinite(previousEmaMs)) return null;
  let ema = previousEmaMs === null ? samples[0] : previousEmaMs;
  const start = previousEmaMs === null ? 1 : 0;
  for (let i = start; i < samples.length; i += 1) {
    ema = alpha * samples[i] + (1 - alpha) * ema;
  }
  return ema;
}

// p95. 결정론적 정렬 기반(nearest-rank). 입력 배열은 정렬하지 않는다(복사본 사용).
// 표본 순서와 무관하게 같은 값. 오염 입력이면 null.
export function computeP95(samples) {
  if (!validSamples(samples, Number.POSITIVE_INFINITY)) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  const rank = Math.ceil(0.95 * sorted.length);
  return sorted[Math.max(0, rank - 1)];
}

// 한 묶음 요약. 표본 부족이면 sufficient:false로 명시 거부(품질 변경 근거 불가).
export function summarizeFrameSamples(samples, policyOverrides) {
  const policy = resolvePolicy(policyOverrides);
  if (policy === null || !validSamples(samples, policy.maxSampleMs)) {
    return deepCopyFreeze({
      ok: false,
      sufficient: false,
      sampleCount: Array.isArray(samples) ? samples.length : 0,
      emaMs: null,
      p95Ms: null,
      verdict: 'invalid',
      affectsGameplay: false,
    });
  }
  const emaMs = computeEma(samples, policy.emaAlpha);
  const p95Ms = computeP95(samples);
  const sufficient = samples.length >= policy.minSamples;
  let verdict = 'insufficient';
  if (sufficient) {
    if (p95Ms > policy.budgetMs) verdict = 'over-budget';
    else if (p95Ms <= policy.budgetMs * policy.headroomRatio) verdict = 'headroom';
    else verdict = 'within-budget';
  }
  return deepCopyFreeze({
    ok: true,
    sufficient,
    sampleCount: samples.length,
    emaMs,
    p95Ms,
    verdict,
    affectsGameplay: false,
  });
}

// ---------- 상태 ----------

function validState(state) {
  if (!isPlainObject(state) || !isCleanData(state) || !hasExactKeys(state, STATE_KEYS)) {
    return false;
  }
  return (
    QUALITY_LEVELS.includes(state.quality) &&
    isNonNegativeInt(state.downgradeStreak) &&
    isNonNegativeInt(state.upgradeStreak) &&
    isNonNegativeInt(state.cooldownRemaining) &&
    Array.isArray(state.seenBatchIds) &&
    state.seenBatchIds.every((id) => typeof id === 'string' && id.length > 0) &&
    new Set(state.seenBatchIds).size === state.seenBatchIds.length &&
    isNonNegativeInt(state.batchCount) &&
    (state.lastEmaMs === null || isPositiveFinite(state.lastEmaMs)) &&
    (state.lastP95Ms === null || isPositiveFinite(state.lastP95Ms))
  );
}

// 초기 상태. 잘못된 옵션이면 TypeError(fail-closed: 조용히 기본값으로 진행 금지).
export function createFrameBudgetState(options) {
  let initialQuality = 'high';
  if (options !== undefined) {
    if (
      !isPlainObject(options) ||
      !isCleanData(options) ||
      !Object.keys(options).every((k) => k === 'initialQuality') ||
      (options.initialQuality !== undefined &&
        !QUALITY_LEVELS.includes(options.initialQuality))
    ) {
      throw new TypeError('invalid frame budget state options');
    }
    if (options.initialQuality !== undefined) initialQuality = options.initialQuality;
  }
  return deepCopyFreeze({
    quality: initialQuality,
    downgradeStreak: 0,
    upgradeStreak: 0,
    cooldownRemaining: 0,
    seenBatchIds: [],
    batchCount: 0,
    lastEmaMs: null,
    lastP95Ms: null,
  });
}

export function getLodMapping(quality) {
  if (!QUALITY_LEVELS.includes(quality)) return null;
  return deepCopyFreeze({ ...QUALITY_LOD_MAP[quality] });
}

function decision(state, fields) {
  return deepCopyFreeze({
    ok: fields.ok,
    accepted: fields.accepted,
    duplicate: fields.duplicate === true,
    reason: fields.reason,
    verdict: fields.verdict,
    previousQuality: fields.previousQuality,
    quality: state.quality,
    changed: fields.changed === true,
    direction: fields.direction ?? null,
    emaMs: fields.emaMs ?? null,
    p95Ms: fields.p95Ms ?? null,
    sampleCount: fields.sampleCount ?? 0,
    cooldownRemaining: state.cooldownRemaining,
    affectsGameplay: false,
    lod: { ...QUALITY_LOD_MAP[state.quality] },
    state: deepCopyFreeze(state),
  });
}

// ---------- 핵심 판정 ----------

// 프레임 묶음 1개를 평가해 (새 상태, 판정)을 반환한다.
// - 하향: p95 예산 초과가 연속 downgradeStreakThreshold회일 때만 한 단계.
// - 상향: p95 여유(<= budget*headroomRatio)가 연속 upgradeStreakThreshold회일 때만.
// - 그 사이 구간(within-budget)이나 반대 판정이 끼면 연속 카운터가 리셋되어
//   경계값 진동으로는 품질이 깜빡이지 않는다(히스테리시스).
// - 단계 변경 직후 cooldownBatches 묶음 동안은 추가 변경이 막힌다
//   (연속 카운터는 쌓이되 변경은 쿨다운 종료 후 첫 충족 묶음에서 발생).
// - 표본 부족: 명시 거부(verdict 'insufficient'), 품질·연속·쿨다운 무변경.
//   단, batchId는 소비해 같은 묶음 재전송을 중복으로 처리한다.
// - 중복 batchId: 이중 카운트 없이 현재 상태 그대로 반환(멱등).
// - 오염 입력: ok:false, 상태 무변경(fail-closed). batchId는 소비하지 않아
//   교정된 묶음을 같은 batchId로 다시 보낼 수 있다.
export function evaluateFrameBatch(state, batch, policyOverrides) {
  const policy = resolvePolicy(policyOverrides);
  if (!validState(state)) {
    // 상태 자체가 오염이면 신뢰할 품질이 없으므로 가장 보수적인 low로 고정 보고.
    const fallback = createFrameBudgetState({ initialQuality: 'low' });
    return decision(fallback, {
      ok: false,
      accepted: false,
      reason: 'invalid-state',
      verdict: 'invalid',
      previousQuality: 'low',
    });
  }
  const previousQuality = state.quality;
  const unchanged = deepCopyFreeze(state);

  if (policy === null) {
    return decision(unchanged, {
      ok: false, accepted: false, reason: 'invalid-policy',
      verdict: 'invalid', previousQuality,
    });
  }
  if (
    !isPlainObject(batch) ||
    !isCleanData(batch) ||
    !hasExactKeys(batch, BATCH_KEYS) ||
    typeof batch.batchId !== 'string' ||
    batch.batchId.trim().length === 0 ||
    batch.batchId.length > 128 ||
    !validSamples(batch.frameTimesMs, policy.maxSampleMs)
  ) {
    return decision(unchanged, {
      ok: false, accepted: false, reason: 'invalid-batch',
      verdict: 'invalid', previousQuality,
      sampleCount: isPlainObject(batch) && Array.isArray(batch.frameTimesMs)
        ? batch.frameTimesMs.length
        : 0,
    });
  }

  if (state.seenBatchIds.includes(batch.batchId)) {
    return decision(unchanged, {
      ok: true, accepted: false, duplicate: true, reason: 'duplicate-batch',
      verdict: 'duplicate', previousQuality,
      emaMs: state.lastEmaMs, p95Ms: state.lastP95Ms,
      sampleCount: batch.frameTimesMs.length,
    });
  }

  const samples = batch.frameTimesMs;
  const emaMs = computeEma(samples, policy.emaAlpha, state.lastEmaMs);
  const p95Ms = computeP95(samples);
  const seenBatchIds = [...state.seenBatchIds, batch.batchId].slice(-policy.maxSeenBatchIds);

  if (samples.length < policy.minSamples) {
    const next = {
      ...state,
      seenBatchIds,
      batchCount: state.batchCount + 1,
      lastEmaMs: emaMs,
      lastP95Ms: p95Ms,
    };
    return decision(next, {
      ok: true, accepted: true, reason: 'insufficient-samples',
      verdict: 'insufficient', previousQuality,
      emaMs, p95Ms, sampleCount: samples.length,
    });
  }

  let verdict;
  let downgradeStreak = 0;
  let upgradeStreak = 0;
  if (p95Ms > policy.budgetMs) {
    verdict = 'over-budget';
    downgradeStreak = state.downgradeStreak + 1;
  } else if (p95Ms <= policy.budgetMs * policy.headroomRatio) {
    verdict = 'headroom';
    upgradeStreak = state.upgradeStreak + 1;
  } else {
    verdict = 'within-budget';
  }

  const levelIndex = QUALITY_LEVELS.indexOf(state.quality);
  let quality = state.quality;
  let changed = false;
  let direction = null;
  let cooldownRemaining = state.cooldownRemaining;

  const wantsDowngrade = downgradeStreak >= policy.downgradeStreakThreshold;
  const wantsUpgrade = upgradeStreak >= policy.upgradeStreakThreshold;

  if (cooldownRemaining > 0) {
    cooldownRemaining -= 1;
    // 쿨다운 중에는 변경 금지. 연속 카운터는 유지되어 종료 후 평가된다.
  } else if (wantsDowngrade && levelIndex > 0) {
    quality = QUALITY_LEVELS[levelIndex - 1];
    changed = true;
    direction = 'down';
    downgradeStreak = 0;
    upgradeStreak = 0;
    cooldownRemaining = policy.cooldownBatches;
  } else if (wantsUpgrade && levelIndex < QUALITY_LEVELS.length - 1) {
    quality = QUALITY_LEVELS[levelIndex + 1];
    changed = true;
    direction = 'up';
    downgradeStreak = 0;
    upgradeStreak = 0;
    cooldownRemaining = policy.cooldownBatches;
  } else {
    // 바닥(low)에서 하향 요구 / 천장(high)에서 상향 요구는 포화로 보고 리셋.
    if (wantsDowngrade) downgradeStreak = 0;
    if (wantsUpgrade) upgradeStreak = 0;
  }

  const next = {
    quality,
    downgradeStreak,
    upgradeStreak,
    cooldownRemaining,
    seenBatchIds,
    batchCount: state.batchCount + 1,
    lastEmaMs: emaMs,
    lastP95Ms: p95Ms,
  };
  return decision(next, {
    ok: true, accepted: true,
    reason: changed ? `quality-${direction}` : verdict,
    verdict, previousQuality, changed, direction,
    emaMs, p95Ms, sampleCount: samples.length,
  });
}

// ---------- 게임 로직 격리 검증 ----------

// 핵심 불변식 검증: 품질 판정이 타격 판정·게임 로직 입력을 바꾸지 않는다.
// 판정이 affectsGameplay:false를 명시하지 않으면 거부하고, 게임 입력은
// 값 그대로(깊은 복사+동결) 통과시킨다. 원본 입력은 무변경.
export function verifyGameplayIsolation(frameDecision, gameplayInput) {
  const decisionOk =
    isPlainObject(frameDecision) &&
    isCleanData(frameDecision) &&
    frameDecision.affectsGameplay === false &&
    (frameDecision.quality === undefined ||
      QUALITY_LEVELS.includes(frameDecision.quality));
  if (!decisionOk || !isCleanData(gameplayInput) || gameplayInput === undefined) {
    return deepCopyFreeze({
      ok: false,
      affectsGameplay: false,
      reason: 'isolation-violation-or-invalid-input',
      gameplayInput: null,
    });
  }
  return deepCopyFreeze({
    ok: true,
    affectsGameplay: false,
    reason: 'visual-only',
    quality: frameDecision.quality ?? null,
    gameplayInput: deepCopyFreeze(gameplayInput),
  });
}
