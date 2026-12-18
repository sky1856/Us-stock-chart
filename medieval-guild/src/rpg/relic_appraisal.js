// 《잿빛 길드: 심연의 상인》 — 미확인 유물 감정 순수 모듈 (MUSE, 블록18)
// 규칙: DOM 접근 없음, 난수는 인자 rng만 사용(함수형 rng() / 엔진형 { next() }
// 양쪽), 입력 state를 절대 변형하지 않는다(입력 -> 새 state 반환).
// 본체 조립 시 초코가 state 연결을 맡는다. 수치는 테스트 가설이며
// 닷 밸런스 기준표 확정 시 이 파일 안에서만 조정한다.
//
// 원자 정산(닷 ACK): settleAppraisal 한 번의 반환 state 안에
//   ① 비용 차감(감정 스크롤 우선, 없으면 은화)
//   ② 감정 결과(등급 + 축복 옵션 또는 양날 저주, 서로 배타)
//   ③ 처리ID 원장 기록(appraisals[processingId] = {비용, 결과})
// 가 동시에 들어간다. 호출자는 반환 state를 한 번의 쓰기로 저장해야 하며,
// 중간 상태(차감만 되고 결과 없음 등)는 이 모듈이 만들지 않는다.
// 같은 processingId 재시도는 원장을 그대로 돌려주는 멱등 처리로,
// 재차감·재추첨이 없다. 실패(부족/이중감정/충돌 등)는 state 무변경이며
// processingId를 소모하지 않으므로, 조건을 채운 뒤 같은 ID로 재시도할 수 있다.
//
// state 형태(호출자 소유):
//   {
//     silver: number,            // 은화 잔액
//     appraisalScrolls: number,  // 감정 스크롤 보유 수
//     relics: [{ id, identified, ... }],   // 미확인 유물은 identified=false
//     appraisals: { [processingId]: record }, // 정산 원장(없으면 {}로 취급)
//   }
// 그 외 필드는 그대로 보존된다.

export const APPRAISAL_SILVER_COST = 100;
export const APPRAISAL_SCROLL_COST = 1;
export const CURSE_CHANCE = 0.2;

// 등급표: weight 합 100. tier는 옵션 수치 단계(1..4).
export const RELIC_GRADES = Object.freeze([
  Object.freeze({ id: 'common', name: '일반', tier: 1, weight: 55 }),
  Object.freeze({ id: 'rare', name: '희귀', tier: 2, weight: 30 }),
  Object.freeze({ id: 'epic', name: '영웅', tier: 3, weight: 12 }),
  Object.freeze({ id: 'legendary', name: '전설', tier: 4, weight: 3 }),
]);

// 축복 옵션: 공격/드롭/쿨감 중 정확히 1개. values는 tier 1..4 순서(%).
export const BLESSING_OPTIONS = Object.freeze([
  Object.freeze({ stat: 'attack', name: '공격력', values: Object.freeze([3, 6, 10, 15]) }),
  Object.freeze({ stat: 'drop', name: '드롭률', values: Object.freeze([2, 4, 7, 10]) }),
  Object.freeze({ stat: 'cooldown', name: '쿨타임 감소', values: Object.freeze([2, 3, 5, 8]) }),
]);

// 양날 저주: 이득(upside)과 대가(downside)가 함께 붙고, 축복과는 배타다
// (저주가 붙으면 blessing=null, 축복이 붙으면 curse=null — 동시 보유 불가).
export const CURSE_OPTIONS = Object.freeze([
  Object.freeze({
    id: 'blood_oath', name: '피의 맹세',
    upside: Object.freeze({ stat: 'attack', name: '공격력', values: Object.freeze([5, 9, 14, 20]) }),
    downside: Object.freeze({ stat: 'defense', name: '방어력', values: Object.freeze([3, 5, 8, 12]) }),
  }),
  Object.freeze({
    id: 'greedy_eye', name: '탐욕의 눈',
    upside: Object.freeze({ stat: 'drop', name: '드롭률', values: Object.freeze([4, 7, 11, 16]) }),
    downside: Object.freeze({ stat: 'max_hp', name: '최대 체력', values: Object.freeze([4, 6, 9, 14]) }),
  }),
  Object.freeze({
    id: 'hasty_hourglass', name: '성급한 모래시계',
    upside: Object.freeze({ stat: 'cooldown', name: '쿨타임 감소', values: Object.freeze([4, 6, 9, 13]) }),
    downside: Object.freeze({ stat: 'attack', name: '공격력', values: Object.freeze([3, 5, 8, 11]) }),
  }),
]);

// rng 이중 형식 지원: 함수형 rng()와 엔진 형식 { next() } 모두 [0,1) 추첨 1회.
// 그 외 형식/비유한 값은 0, 범위 밖 값은 [0,1)로 클램프(결정론 유지).
function drawRng(rng) {
  let value;
  if (typeof rng === 'function') value = rng();
  else if (rng && typeof rng.next === 'function') value = rng.next();
  else return 0;
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1 - Number.EPSILON;
  return value;
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.length > 0;
}

// 잔액/개수 정규화: 유한하지 않으면 null(무효), 음수는 0으로 본다.
// 스크롤은 정수 개수로만 센다(0.9장은 없는 것으로 취급).
function silverOf(state) {
  return Number.isFinite(state.silver) ? Math.max(0, state.silver) : null;
}
function scrollsOf(state) {
  return Number.isFinite(state.appraisalScrolls)
    ? Math.max(0, Math.floor(state.appraisalScrolls))
    : null;
}
function ledgerOf(state) {
  return state.appraisals && typeof state.appraisals === 'object' && !Array.isArray(state.appraisals)
    ? state.appraisals
    : null;
}

function copyResult(result) {
  return {
    grade: result.grade,
    gradeName: result.gradeName,
    tier: result.tier,
    blessing: result.blessing ? { ...result.blessing } : null,
    curse: result.curse
      ? {
        id: result.curse.id,
        name: result.curse.name,
        upside: { ...result.curse.upside },
        downside: { ...result.curse.downside },
      }
      : null,
  };
}
function copyCost(cost) {
  return { type: cost.type, scrolls: cost.scrolls, silver: cost.silver };
}

const ZERO_COST = Object.freeze({ type: null, scrolls: 0, silver: 0 });

function fail(state, reason, processingId, relicId) {
  // 실패는 무변경: 입력 state를 그대로(같은 참조) 돌려주고 비용은 0이다.
  return {
    ok: false,
    duplicate: false,
    reason,
    processingId: processingId ?? null,
    relicId: relicId ?? null,
    cost: { ...ZERO_COST },
    result: null,
    state,
  };
}

// 감정 비용 견적(무변경·무추첨): 스크롤 우선, 없으면 은화.
// 반환: { ok, reason?, cost } — ok=false여도 cost는 차감 예정액이 아닌 0이다.
export function quoteAppraisal(state, relicId) {
  if (!state || typeof state !== 'object') return { ok: false, reason: 'invalid_state', cost: { ...ZERO_COST } };
  const relics = Array.isArray(state.relics) ? state.relics : null;
  if (!relics) return { ok: false, reason: 'invalid_state', cost: { ...ZERO_COST } };
  const matches = relics.filter((r) => r && r.id === relicId);
  if (matches.length === 0) return { ok: false, reason: 'relic_not_found', cost: { ...ZERO_COST } };
  if (matches.length > 1) return { ok: false, reason: 'duplicate_relic_id', cost: { ...ZERO_COST } };
  if (matches[0].identified) return { ok: false, reason: 'already_appraised', cost: { ...ZERO_COST } };
  const scrolls = scrollsOf(state);
  const silver = silverOf(state);
  if (scrolls === null || silver === null) return { ok: false, reason: 'invalid_state', cost: { ...ZERO_COST } };
  if (scrolls >= APPRAISAL_SCROLL_COST) {
    return { ok: true, cost: { type: 'scroll', scrolls: APPRAISAL_SCROLL_COST, silver: 0 } };
  }
  if (silver >= APPRAISAL_SILVER_COST) {
    return { ok: true, cost: { type: 'silver', scrolls: 0, silver: APPRAISAL_SILVER_COST } };
  }
  return { ok: false, reason: 'insufficient_funds', cost: { ...ZERO_COST } };
}

export function isAppraised(state, relicId) {
  if (!state || !Array.isArray(state.relics)) return false;
  const relic = state.relics.find((r) => r && r.id === relicId);
  return Boolean(relic && relic.identified);
}

// 등급/옵션 추첨: 성공 경로에서만 정확히 3회, 순서 고정.
//   1) 등급  2) 저주 여부(< CURSE_CHANCE면 저주)  3) 옵션 선택
function rollResult(rng) {
  const gradeRoll = drawRng(rng) * 100;
  let acc = 0;
  let grade = RELIC_GRADES[RELIC_GRADES.length - 1];
  for (const g of RELIC_GRADES) {
    acc += g.weight;
    if (gradeRoll < acc) { grade = g; break; }
  }
  const cursed = drawRng(rng) < CURSE_CHANCE;
  const pick = drawRng(rng);
  const tierIdx = grade.tier - 1;
  if (cursed) {
    const curse = CURSE_OPTIONS[Math.floor(pick * CURSE_OPTIONS.length)];
    return {
      grade: grade.id,
      gradeName: grade.name,
      tier: grade.tier,
      blessing: null,
      curse: {
        id: curse.id,
        name: curse.name,
        upside: { stat: curse.upside.stat, name: curse.upside.name, value: curse.upside.values[tierIdx], unit: 'percent' },
        downside: { stat: curse.downside.stat, name: curse.downside.name, value: -curse.downside.values[tierIdx], unit: 'percent' },
      },
    };
  }
  const blessing = BLESSING_OPTIONS[Math.floor(pick * BLESSING_OPTIONS.length)];
  return {
    grade: grade.id,
    gradeName: grade.name,
    tier: grade.tier,
    blessing: { stat: blessing.stat, name: blessing.name, value: blessing.values[tierIdx], unit: 'percent' },
    curse: null,
  };
}

// 원자 정산 본체.
// request: { processingId, relicId } — processingId는 호출자가 발급하는
// 멱등 키(재시도 시 같은 값 재사용). rng: 함수 또는 { next() }.
export function settleAppraisal(state, request, rng) {
  const processingId = request && request.processingId;
  const relicId = request && request.relicId;
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    return fail(state, 'invalid_state', processingId, relicId);
  }
  if (!isNonEmptyString(processingId) || !isNonEmptyString(relicId)) {
    return fail(state, 'invalid_request', processingId, relicId);
  }
  if (!Array.isArray(state.relics)) return fail(state, 'invalid_state', processingId, relicId);
  const ledger = ledgerOf(state);
  if (state.appraisals !== undefined && ledger === null) {
    return fail(state, 'invalid_state', processingId, relicId);
  }

  // 멱등 재시도: 원장에 같은 처리ID가 있으면 재차감·재추첨 없이 기록을 반환.
  const prior = ledger ? ledger[processingId] : undefined;
  if (prior !== undefined) {
    if (!prior || prior.relicId !== relicId || !prior.result || !prior.cost) {
      return fail(state, 'processing_id_conflict', processingId, relicId);
    }
    const matches = state.relics.filter((r) => r && r.id === relicId);
    const relic = matches.length === 1 ? matches[0] : null;
    const result = copyResult(prior.result);
    // 부분 저장 복구: 원장(비용·결과·처리ID)은 있는데 유물 반영만 빠진
    // 상태면, 추가 차감 없이 원장 결과로 유물을 완성해 돌려준다.
    if (relic && (!relic.identified || relic.appraisalId !== processingId)) {
      const healed = {
        ...state,
        relics: state.relics.map((r) => (r === relic
          ? { ...r, identified: true, grade: result.grade, blessing: result.blessing, curse: result.curse, appraisalId: processingId }
          : r)),
      };
      return {
        ok: true, duplicate: true, reason: 'duplicate', processingId, relicId,
        cost: copyCost(prior.cost), result, state: healed,
      };
    }
    return {
      ok: true, duplicate: true, reason: 'duplicate', processingId, relicId,
      cost: copyCost(prior.cost), result, state,
    };
  }

  const matches = state.relics.filter((r) => r && r.id === relicId);
  if (matches.length === 0) return fail(state, 'relic_not_found', processingId, relicId);
  if (matches.length > 1) return fail(state, 'duplicate_relic_id', processingId, relicId);
  const relic = matches[0];
  // 동일 유물 이중감정 차단: 비용 무차감, 추첨 없음.
  if (relic.identified) return fail(state, 'already_appraised', processingId, relicId);

  const scrolls = scrollsOf(state);
  const silver = silverOf(state);
  if (scrolls === null || silver === null) return fail(state, 'invalid_state', processingId, relicId);

  // 비용 결정: 감정 스크롤 우선, 없을 때만 은화. 부족하면 무변경 실패.
  let cost;
  if (scrolls >= APPRAISAL_SCROLL_COST) {
    cost = { type: 'scroll', scrolls: APPRAISAL_SCROLL_COST, silver: 0 };
  } else if (silver >= APPRAISAL_SILVER_COST) {
    cost = { type: 'silver', scrolls: 0, silver: APPRAISAL_SILVER_COST };
  } else {
    return fail(state, 'insufficient_funds', processingId, relicId);
  }

  // 여기부터는 실패 지점이 없다: 추첨 -> 차감+결과+원장을 한 state로 조립.
  const result = rollResult(rng);
  const record = { processingId, relicId, cost: copyCost(cost), result: copyResult(result) };
  const nextState = {
    ...state,
    // 잔액은 정확히 비용만큼만 변한다(정규화로 인한 증감 없음).
    silver: state.silver - cost.silver,
    appraisalScrolls: state.appraisalScrolls - cost.scrolls,
    relics: state.relics.map((r) => (r === relic
      ? { ...r, identified: true, grade: result.grade, blessing: copyResult(result).blessing, curse: copyResult(result).curse, appraisalId: processingId }
      : r)),
    appraisals: { ...(ledger || {}), [processingId]: record },
  };
  return {
    ok: true, duplicate: false, reason: 'appraised', processingId, relicId,
    cost: copyCost(cost), result: copyResult(result), state: nextState,
  };
}

export function validateRelicAppraisalData() {
  const errors = [];
  const weightSum = RELIC_GRADES.reduce((sum, g) => sum + g.weight, 0);
  if (weightSum !== 100) errors.push(`grade weights must sum 100, got ${weightSum}`);
  const gradeIds = new Set();
  RELIC_GRADES.forEach((g, i) => {
    if (gradeIds.has(g.id)) errors.push(`duplicate grade id: ${g.id}`);
    gradeIds.add(g.id);
    if (g.tier !== i + 1) errors.push(`${g.id} tier must be ${i + 1}`);
    if (!(g.weight > 0)) errors.push(`${g.id} weight must be > 0`);
  });
  const blessingStats = BLESSING_OPTIONS.map((b) => b.stat);
  for (const stat of ['attack', 'drop', 'cooldown']) {
    if (!blessingStats.includes(stat)) errors.push(`blessing stat missing: ${stat}`);
  }
  if (new Set(blessingStats).size !== blessingStats.length) errors.push('blessing stats must be unique');
  for (const b of BLESSING_OPTIONS) {
    if (b.values.length !== RELIC_GRADES.length || b.values.some((v) => !(v > 0))) {
      errors.push(`blessing ${b.stat} values invalid`);
    }
  }
  const curseIds = new Set();
  for (const c of CURSE_OPTIONS) {
    if (curseIds.has(c.id)) errors.push(`duplicate curse id: ${c.id}`);
    curseIds.add(c.id);
    if (c.upside.stat === c.downside.stat) errors.push(`curse ${c.id} upside/downside must differ`);
    for (const side of [c.upside, c.downside]) {
      if (side.values.length !== RELIC_GRADES.length || side.values.some((v) => !(v > 0))) {
        errors.push(`curse ${c.id} ${side.stat} values invalid`);
      }
    }
  }
  if (!(CURSE_CHANCE > 0 && CURSE_CHANCE < 1)) errors.push('curse chance must be in (0,1)');
  if (!(APPRAISAL_SILVER_COST > 0) || !(APPRAISAL_SCROLL_COST > 0)) errors.push('appraisal cost must be > 0');
  return errors;
}
