// difficulty_modes.js — 난이도 모드 (디아블로 블록 D)
// normal → nightmare → hell 해금 조건, 몬스터 HP/ATK/원소저항/드랍률
// 스케일링, 난이도별 전용 드랍 테이블 계수.
//
// 규칙 명시:
// - 해금: 보통(normal) 최종 보스 처치로 클리어하면 악몽(nightmare) 해금,
//   악몽 클리어하면 지옥(hell) 해금. 건너뛰기(보통 미클리어 상태로 지옥
//   해금/클리어 시도)는 차단한다. 중복 해금/중복 클리어는 멱등이다.
// - 진행도(progress) 정규형:
//     { unlocked: ['normal', ...],          // DIFFICULTIES의 접두사여야 함
//       cleared: ['normal', ...],           // DIFFICULTIES의 접두사여야 함
//       bossDefeated: { normal: bool, nightmare: bool, hell: bool } }
//   cleared에 있는 난이도는 bossDefeated가 true여야 하고, 그 역도 성립해야
//   한다. 악몽이 해금돼 있으면 보통 클리어가, 지옥이 해금돼 있으면 악몽
//   클리어가 선행돼 있어야 한다. 이를 어긴 오염 진행도는 예외 없이
//   { ok:false, reason:'invalid_progress' } 로 거부하고 입력은 바꾸지 않는다.
// - 스케일링: HP/ATK는 배율 적용 후 Math.round(양수 반올림, .5는 올림)하고
//   최소 1을 보장한다. 원소저항은 퍼센트포인트 가산 후 상한 95%로 캡한다
//   (100% 면역 방지; 기초 저항 100도 95로 캡). 드랍률은 배율 적용 후
//   상한 95%로 캡한다. 저항/드랍률 결과는 소수 둘째 자리로 반올림한다.
//   (은화 소수 보존 규칙과는 별개 — 여기는 스탯 스케일 반올림 규칙이다.)
// - 오염 스탯 거부: hp/atk는 유한한 양수여야 한다(NaN/음수/0/무한 거부).
//   원소저항/드랍률은 유한하고 0..100 범위여야 한다(음수/100 초과 거부).
//   거부 시 예외를 던지지 않고 { ok:false, reason:'invalid_stats' } 반환.
// - RNG: 함수형 rng() 또는 { next() } 양쪽을 받는다. 반환값이 유한하고
//   0 <= v < 1 이 아니면 { ok:false, reason:'invalid_rng' } 로 거부한다.
// - 본편 연결(닷 보완): 해금은 recordFinalBossClear 어댑터로만 연결한다.
//   최종 보스 정산 코드가 createFinalBossResult로 발급한 결과 객체만
//   받으며, 일반 보스 결과·다른 난이도 최종 보스 결과·플래그만 흉내 낸
//   위조 객체({ bossDefeated:true } 등)는 해금으로 이어지지 않는다.
//   recordDifficultyClear의 플래그 evidence는 하위호환용으로만 남긴다.
// - 순수 함수: DOM 접근 없음, 내장 난수 없음, 입력 객체/배열을 변경하지 않는다.

export const DIFFICULTIES = Object.freeze(['normal', 'nightmare', 'hell']);

export const RESIST_CAP = 95; // % — 100% 면역 방지 상한
export const DROP_RATE_CAP = 95; // % — 확정 드랍 방지 상한

function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    for (const v of Object.values(obj)) deepFreeze(v);
    Object.freeze(obj);
  }
  return obj;
}

// 난이도별 계수. 단조성: normal < nightmare < hell (배율/가산/전용 계수).
export const DIFFICULTY_PROFILES = deepFreeze({
  normal: {
    id: 'normal',
    label: '보통',
    hpMultiplier: 1,
    atkMultiplier: 1,
    resistBonus: 0, // 원소저항 가산 (퍼센트포인트)
    resistCap: RESIST_CAP,
    dropRateMultiplier: 1,
    dropRateCap: DROP_RATE_CAP,
    exclusiveDropCoefficient: 0, // 보통에는 전용 드랍 없음
  },
  nightmare: {
    id: 'nightmare',
    label: '악몽',
    hpMultiplier: 3.5,
    atkMultiplier: 2.2,
    resistBonus: 20,
    resistCap: RESIST_CAP,
    dropRateMultiplier: 1.5,
    dropRateCap: DROP_RATE_CAP,
    exclusiveDropCoefficient: 1,
  },
  hell: {
    id: 'hell',
    label: '지옥',
    hpMultiplier: 9,
    atkMultiplier: 4.5,
    resistBonus: 40,
    resistCap: RESIST_CAP,
    dropRateMultiplier: 2.5,
    dropRateCap: DROP_RATE_CAP,
    exclusiveDropCoefficient: 2.5,
  },
});

// 난이도 전용 드랍 테이블. baseWeight에 난이도 exclusiveDropCoefficient를
// 곱한 값이 실효 가중치다. minDifficulty 미만 난이도에서는 자격이 없다.
export const EXCLUSIVE_DROP_TABLE = deepFreeze([
  { id: 'nightmare_sigil', label: '악몽의 인장', minDifficulty: 'nightmare', baseWeight: 10 },
  { id: 'hellfire_core', label: '지옥불 핵', minDifficulty: 'hell', baseWeight: 4 },
  { id: 'abyssal_relic', label: '심연의 유물', minDifficulty: 'hell', baseWeight: 1 },
]);

export function isDifficultyId(value) {
  return typeof value === 'string' && DIFFICULTIES.includes(value);
}

export function difficultyIndex(id) {
  return isDifficultyId(id) ? DIFFICULTIES.indexOf(id) : -1;
}

export function nextDifficulty(id) {
  const i = difficultyIndex(id);
  return i >= 0 && i < DIFFICULTIES.length - 1 ? DIFFICULTIES[i + 1] : null;
}

export function getDifficultyProfile(id) {
  if (!isDifficultyId(id)) return { ok: false, reason: 'invalid_difficulty' };
  return { ok: true, profile: { ...DIFFICULTY_PROFILES[id] } };
}

// ---------------------------------------------------------------- 진행도

export function createDifficultyProgress() {
  return {
    ok: true,
    progress: {
      unlocked: ['normal'],
      cleared: [],
      bossDefeated: { normal: false, nightmare: false, hell: false },
    },
  };
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

// 접두사(prefix) 검사: ['normal'] / ['normal','nightmare'] / 전체 / [] 만 허용.
// 중복·미지 id·순서 건너뜀은 전부 오염으로 본다.
function isDifficultyPrefix(list, allowEmpty) {
  if (!Array.isArray(list)) return false;
  if (list.length > DIFFICULTIES.length) return false;
  if (!allowEmpty && list.length === 0) return false;
  for (let i = 0; i < list.length; i += 1) {
    if (list[i] !== DIFFICULTIES[i]) return false;
  }
  return true;
}

export function validateDifficultyProgress(progress) {
  try {
    if (!isPlainObject(progress)) return { ok: false, reason: 'invalid_progress' };
    const { unlocked, cleared, bossDefeated } = progress;
    if (!isDifficultyPrefix(unlocked, false)) return { ok: false, reason: 'invalid_progress' };
    if (!isDifficultyPrefix(cleared, true)) return { ok: false, reason: 'invalid_progress' };
    if (!isPlainObject(bossDefeated)) return { ok: false, reason: 'invalid_progress' };
    for (const key of Object.keys(bossDefeated)) {
      if (!isDifficultyId(key)) return { ok: false, reason: 'invalid_progress' };
      if (typeof bossDefeated[key] !== 'boolean') return { ok: false, reason: 'invalid_progress' };
    }
    // cleared ⇔ bossDefeated 일치 (누락 키는 false로 취급)
    for (const id of DIFFICULTIES) {
      if (cleared.includes(id) !== (bossDefeated[id] === true)) {
        return { ok: false, reason: 'invalid_progress' };
      }
    }
    // 해금 선행 조건: 악몽 해금 ⇒ 보통 클리어, 지옥 해금 ⇒ 악몽 클리어.
    // (클리어했지만 아직 해금을 적용하지 않은 중간 상태는 허용한다.)
    for (let i = 1; i < unlocked.length; i += 1) {
      if (!cleared.includes(DIFFICULTIES[i - 1])) {
        return { ok: false, reason: 'invalid_progress' };
      }
    }
    // 클리어한 난이도는 해금돼 있어야 한다.
    for (const id of cleared) {
      if (!unlocked.includes(id)) return { ok: false, reason: 'invalid_progress' };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'invalid_progress' };
  }
}

function cloneProgress(progress) {
  return {
    ...progress,
    unlocked: [...progress.unlocked],
    cleared: [...progress.cleared],
    bossDefeated: {
      normal: progress.bossDefeated.normal === true,
      nightmare: progress.bossDefeated.nightmare === true,
      hell: progress.bossDefeated.hell === true,
    },
  };
}

export function canEnterDifficulty(progress, id) {
  if (!isDifficultyId(id)) return { ok: false, reason: 'invalid_difficulty', allowed: false };
  const v = validateDifficultyProgress(progress);
  if (!v.ok) return { ok: false, reason: v.reason, allowed: false };
  const allowed = progress.unlocked.includes(id);
  return allowed
    ? { ok: true, allowed: true }
    : { ok: true, allowed: false, reason: 'difficulty_locked' };
}

// 명시 해금 시도. 이미 해금됐으면 멱등 성공. 바로 다음 난이도가 아니거나
// (건너뛰기) 선행 클리어가 없으면 차단한다.
export function attemptUnlockDifficulty(progress, targetId) {
  if (!isDifficultyId(targetId)) return { ok: false, reason: 'invalid_difficulty' };
  const v = validateDifficultyProgress(progress);
  if (!v.ok) return { ok: false, reason: v.reason };
  const next = cloneProgress(progress);
  if (next.unlocked.includes(targetId)) {
    return { ok: true, alreadyUnlocked: true, newlyUnlocked: null, progress: next };
  }
  const targetIdx = difficultyIndex(targetId);
  if (targetIdx > next.unlocked.length) {
    return { ok: false, reason: 'difficulty_skip_blocked', progress: next };
  }
  const prerequisite = DIFFICULTIES[targetIdx - 1];
  if (!next.cleared.includes(prerequisite)) {
    return { ok: false, reason: 'prerequisite_not_cleared', progress: next };
  }
  next.unlocked.push(targetId);
  return { ok: true, alreadyUnlocked: false, newlyUnlocked: targetId, progress: next };
}

// 클리어 기록. evidence.bossDefeated === true (또는 finalBossDefeated)
// 가 명시 조건이다. 클리어와 다음 난이도 해금을 원자적으로 적용한다.
// 이미 클리어한 난이도를 다시 기록하면 멱등이며, 해금이 아직 적용되지
// 않은 중간 상태였다면 그 해금만 마저 적용한다.
export function recordDifficultyClear(progress, difficultyId, evidence) {
  if (!isDifficultyId(difficultyId)) return { ok: false, reason: 'invalid_difficulty' };
  const v = validateDifficultyProgress(progress);
  if (!v.ok) return { ok: false, reason: v.reason };
  const next = cloneProgress(progress);
  if (!next.unlocked.includes(difficultyId)) {
    // 잠긴 난이도 클리어 = 건너뛰기 시도
    return { ok: false, reason: 'difficulty_locked', progress: next };
  }
  const bossDown = isPlainObject(evidence)
    && (evidence.bossDefeated === true || evidence.finalBossDefeated === true);
  if (!bossDown) {
    return { ok: false, reason: 'clear_condition_not_met', progress: next };
  }
  const alreadyCleared = next.cleared.includes(difficultyId);
  if (!alreadyCleared) {
    next.cleared.push(difficultyId);
    next.bossDefeated[difficultyId] = true;
  }
  let newlyUnlocked = null;
  const upcoming = nextDifficulty(difficultyId);
  if (upcoming && !next.unlocked.includes(upcoming)) {
    next.unlocked.push(upcoming);
    newlyUnlocked = upcoming;
  }
  return { ok: true, alreadyCleared, newlyUnlocked, progress: next };
}

// ------------------------------------------------- 최종 보스 결과 어댑터
//
// 신뢰 경계 명시: 모듈은 게임플레이의 진실(실제로 최종 보스를 잡았는지)
// 자체를 검증할 수 없다. 대신 "최종 보스 정산 코드만 createFinalBossResult를
// 호출한다"를 유일한 발급 지점으로 좁히고, 발급되지 않은 객체는 형태가
// 아무리 그럴듯해도(플래그 위조·복사·직렬화 복원 포함) 거부한다.
// 발급 결과는 동결(freeze)되고 모듈 비공개 WeakSet에 등록되며, 스프레드/
// Object.assign/JSON 복원본은 등록이 없어 거부된다. 같은 모듈 인스턴스를
// import해야 하며(상대 import 단일 경로), 결과 객체는 저장/복원 대상이
// 아니다 — 영속화는 progress만 한다.

export const FINAL_BOSS_RESULT_KIND = 'final_boss_result';

const issuedFinalBossResults = new WeakSet();

// 최종 보스 처치 결과 발급. descriptor 정규형:
//   { bossKind:'final', isFinalBoss:true, difficulty:<id>,
//     bossId:<비어 있지 않은 문자열|유한 숫자>, defeated:true,
//     outcome?:'defeated' }
// 일반/엘리트/미니 보스(bossKind가 'final'이 아니거나 isFinalBoss!==true),
// 미처치(defeated!==true), 모순 플래그(finalBossDefeated:false 등),
// 난이도/보스 id 누락은 발급 자체를 거부한다. 필드는 한 번씩만 읽어
// getter가 검증 후 값을 바꾸는 경우를 차단한다.
export function createFinalBossResult(descriptor) {
  try {
    if (!isPlainObject(descriptor)) return { ok: false, reason: 'invalid_final_boss_result' };
    const bossKind = descriptor.bossKind;
    const isFinalBoss = descriptor.isFinalBoss;
    const difficulty = descriptor.difficulty;
    const bossId = descriptor.bossId;
    const defeated = descriptor.defeated;
    const outcome = descriptor.outcome;
    const bossDefeatedFlag = descriptor.bossDefeated;
    const finalBossDefeatedFlag = descriptor.finalBossDefeated;
    const clearedFlag = descriptor.cleared;
    if (bossKind !== 'final' || isFinalBoss !== true) {
      return { ok: false, reason: 'not_final_boss' };
    }
    if (!isDifficultyId(difficulty)) return { ok: false, reason: 'invalid_difficulty' };
    const bossIdOk = (typeof bossId === 'string' && bossId.trim().length > 0)
      || (typeof bossId === 'number' && Number.isFinite(bossId));
    if (!bossIdOk) return { ok: false, reason: 'invalid_final_boss_result' };
    if (defeated !== true || (outcome !== undefined && outcome !== 'defeated')) {
      return { ok: false, reason: 'final_boss_not_defeated' };
    }
    if (bossDefeatedFlag === false || finalBossDefeatedFlag === false || clearedFlag === false) {
      return { ok: false, reason: 'invalid_final_boss_result' };
    }
    const result = Object.freeze({
      kind: FINAL_BOSS_RESULT_KIND,
      bossKind: 'final',
      isFinalBoss: true,
      difficulty,
      bossId,
      defeated: true,
      outcome: 'defeated',
    });
    issuedFinalBossResults.add(result);
    return { ok: true, result };
  } catch {
    return { ok: false, reason: 'invalid_final_boss_result' };
  }
}

// 발급된 최종 보스 결과인지 검증한다. expectedDifficulty를 주면 그 난이도의
// 최종 보스 결과일 때만 통과한다(다른 난이도 보스로 해금 시도 차단).
export function validateFinalBossResult(result, expectedDifficulty) {
  try {
    if (expectedDifficulty !== undefined && !isDifficultyId(expectedDifficulty)) {
      return { ok: false, reason: 'invalid_difficulty' };
    }
    if (!isPlainObject(result) || !issuedFinalBossResults.has(result)) {
      // 플래그 위조({bossDefeated:true}/{finalBossDefeated:true}), 형태만
      // 흉내 낸 복사본, 일반 보스 결과 객체가 전부 여기서 거부된다.
      return { ok: false, reason: 'invalid_final_boss_result' };
    }
    const kind = result.kind;
    const bossKind = result.bossKind;
    const isFinalBoss = result.isFinalBoss;
    const difficulty = result.difficulty;
    const bossId = result.bossId;
    const defeated = result.defeated;
    if (kind !== FINAL_BOSS_RESULT_KIND || bossKind !== 'final' || isFinalBoss !== true
      || !isDifficultyId(difficulty) || defeated !== true) {
      return { ok: false, reason: 'invalid_final_boss_result' };
    }
    if (expectedDifficulty !== undefined && difficulty !== expectedDifficulty) {
      return { ok: false, reason: 'final_boss_difficulty_mismatch', difficulty };
    }
    return { ok: true, difficulty, bossId };
  } catch {
    return { ok: false, reason: 'invalid_final_boss_result' };
  }
}

// 본편 연결용 해금 어댑터. 난이도는 결과 객체에서만 도출하므로 호출부가
// 난이도와 보스 결과를 따로 조합해 어긋나게 전달할 수 없다.
//   recordFinalBossClear(progress, result)
//   recordFinalBossClear(progress, expectedDifficulty, result) — 기대 난이도 고정
// 잠긴 난이도의 최종 보스 결과(건너뛰기)는 기존 규칙대로 difficulty_locked로
// 차단되고, 중복 기록은 멱등이다. 거부 시 입력 progress는 바뀌지 않는다.
export function recordFinalBossClear(progress, expectedOrResult, maybeResult) {
  const hasExpected = typeof expectedOrResult === 'string';
  const expectedDifficulty = hasExpected ? expectedOrResult : undefined;
  const result = hasExpected ? maybeResult : expectedOrResult;
  const v = validateFinalBossResult(result, expectedDifficulty);
  if (!v.ok) {
    const out = { ok: false, reason: v.reason };
    if (validateDifficultyProgress(progress).ok) out.progress = cloneProgress(progress);
    return out;
  }
  const recorded = recordDifficultyClear(progress, v.difficulty, { finalBossDefeated: true });
  if (!recorded.ok) return recorded;
  return { ...recorded, difficulty: v.difficulty, bossId: v.bossId, source: FINAL_BOSS_RESULT_KIND };
}

// ---------------------------------------------------------------- 스케일링

function round2(v) {
  return Math.round(v * 100) / 100;
}

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

export function scaleElementalResist(baseResist, difficultyId) {
  if (!isDifficultyId(difficultyId)) return { ok: false, reason: 'invalid_difficulty' };
  if (!isFiniteNumber(baseResist) || baseResist < 0 || baseResist > 100) {
    return { ok: false, reason: 'invalid_stats' };
  }
  const p = DIFFICULTY_PROFILES[difficultyId];
  return { ok: true, resist: round2(Math.min(p.resistCap, baseResist + p.resistBonus)) };
}

export function scaleDropRate(baseRate, difficultyId) {
  if (!isDifficultyId(difficultyId)) return { ok: false, reason: 'invalid_difficulty' };
  if (!isFiniteNumber(baseRate) || baseRate < 0 || baseRate > 100) {
    return { ok: false, reason: 'invalid_stats' };
  }
  const p = DIFFICULTY_PROFILES[difficultyId];
  return { ok: true, dropRate: round2(Math.min(p.dropRateCap, baseRate * p.dropRateMultiplier)) };
}

// baseStats: { hp, atk, elementalResist?, resistances?: {원소: %}, dropRate?, ... }
// hp/atk 필수 양수. elementalResist 기본 0, dropRate 기본 0.
// 추가 필드는 그대로 복사해 보존한다(입력은 변경하지 않음).
export function scaleMonsterStats(baseStats, difficultyId) {
  if (!isDifficultyId(difficultyId)) return { ok: false, reason: 'invalid_difficulty' };
  try {
    if (!isPlainObject(baseStats)) return { ok: false, reason: 'invalid_stats' };
    const { hp, atk } = baseStats;
    if (!isFiniteNumber(hp) || hp <= 0) return { ok: false, reason: 'invalid_stats' };
    if (!isFiniteNumber(atk) || atk <= 0) return { ok: false, reason: 'invalid_stats' };

    const baseResist = baseStats.elementalResist === undefined ? 0 : baseStats.elementalResist;
    const resist = scaleElementalResist(baseResist, difficultyId);
    if (!resist.ok) return resist;

    const baseDrop = baseStats.dropRate === undefined ? 0 : baseStats.dropRate;
    const drop = scaleDropRate(baseDrop, difficultyId);
    if (!drop.ok) return drop;

    let resistances;
    if (baseStats.resistances !== undefined) {
      if (!isPlainObject(baseStats.resistances)) return { ok: false, reason: 'invalid_stats' };
      resistances = {};
      for (const [element, value] of Object.entries(baseStats.resistances)) {
        const scaled = scaleElementalResist(value, difficultyId);
        if (!scaled.ok) return scaled;
        resistances[element] = scaled.resist;
      }
    }

    const p = DIFFICULTY_PROFILES[difficultyId];
    const stats = {
      ...baseStats,
      difficulty: difficultyId,
      hp: Math.max(1, Math.round(hp * p.hpMultiplier)),
      atk: Math.max(1, Math.round(atk * p.atkMultiplier)),
      elementalResist: resist.resist,
      dropRate: drop.dropRate,
      exclusiveDropCoefficient: p.exclusiveDropCoefficient,
    };
    if (resistances !== undefined) stats.resistances = resistances;
    return { ok: true, stats };
  } catch {
    return { ok: false, reason: 'invalid_stats' };
  }
}

// ---------------------------------------------------------------- 전용 드랍

export function getExclusiveDropCoefficient(difficultyId) {
  if (!isDifficultyId(difficultyId)) return { ok: false, reason: 'invalid_difficulty' };
  return { ok: true, coefficient: DIFFICULTY_PROFILES[difficultyId].exclusiveDropCoefficient };
}

export function exclusiveDropWeights(difficultyId) {
  if (!isDifficultyId(difficultyId)) return { ok: false, reason: 'invalid_difficulty' };
  const idx = difficultyIndex(difficultyId);
  const coefficient = DIFFICULTY_PROFILES[difficultyId].exclusiveDropCoefficient;
  const entries = EXCLUSIVE_DROP_TABLE.map((entry) => {
    const eligible = idx >= difficultyIndex(entry.minDifficulty) && coefficient > 0;
    return {
      id: entry.id,
      label: entry.label,
      minDifficulty: entry.minDifficulty,
      baseWeight: entry.baseWeight,
      eligible,
      weight: eligible ? round2(entry.baseWeight * coefficient) : 0,
    };
  });
  return { ok: true, coefficient, entries };
}

// ---------------------------------------------------------------- RNG 판정

function drawRng(rng) {
  try {
    let value;
    if (typeof rng === 'function') value = rng();
    else if (rng && typeof rng === 'object' && typeof rng.next === 'function') value = rng.next();
    else return { ok: false, reason: 'invalid_rng' };
    if (!isFiniteNumber(value) || value < 0 || value >= 1) {
      return { ok: false, reason: 'invalid_rng' };
    }
    return { ok: true, value };
  } catch {
    return { ok: false, reason: 'invalid_rng' };
  }
}

// 일반 드랍 판정: 스케일된 드랍률(%)로 1회 굴린다.
export function rollDrop(baseRate, difficultyId, rng) {
  const scaled = scaleDropRate(baseRate, difficultyId);
  if (!scaled.ok) return scaled;
  const draw = drawRng(rng);
  if (!draw.ok) return draw;
  return {
    ok: true,
    dropped: draw.value * 100 < scaled.dropRate,
    dropRate: scaled.dropRate,
    roll: draw.value,
  };
}

// 전용 드랍 판정: 자격 있는 항목들의 실효 가중치로 가중 추첨한다.
// 보통 난이도는 전용 테이블이 없어 dropped:false (RNG는 그래도 검증한다).
export function rollExclusiveDrop(difficultyId, rng) {
  const weights = exclusiveDropWeights(difficultyId);
  if (!weights.ok) return weights;
  const draw = drawRng(rng);
  if (!draw.ok) return draw;
  const eligible = weights.entries.filter((e) => e.eligible && e.weight > 0);
  if (eligible.length === 0) {
    return { ok: true, dropped: false, item: null, reason: 'no_exclusive_table' };
  }
  const total = eligible.reduce((sum, e) => sum + e.weight, 0);
  let cursor = draw.value * total;
  for (const entry of eligible) {
    cursor -= entry.weight;
    if (cursor < 0) return { ok: true, dropped: true, item: entry.id, roll: draw.value };
  }
  // 부동소수 경계: 마지막 항목으로 확정
  return { ok: true, dropped: true, item: eligible[eligible.length - 1].id, roll: draw.value };
}

export default {
  DIFFICULTIES,
  DIFFICULTY_PROFILES,
  EXCLUSIVE_DROP_TABLE,
  RESIST_CAP,
  DROP_RATE_CAP,
  isDifficultyId,
  difficultyIndex,
  nextDifficulty,
  getDifficultyProfile,
  createDifficultyProgress,
  validateDifficultyProgress,
  canEnterDifficulty,
  attemptUnlockDifficulty,
  recordDifficultyClear,
  FINAL_BOSS_RESULT_KIND,
  createFinalBossResult,
  validateFinalBossResult,
  recordFinalBossClear,
  scaleElementalResist,
  scaleDropRate,
  scaleMonsterStats,
  getExclusiveDropCoefficient,
  exclusiveDropWeights,
  rollDrop,
  rollExclusiveDrop,
};
