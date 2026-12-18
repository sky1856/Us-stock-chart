// 《잿빛 길드: 심연의 상인》 — 엔드게임 심연 균열 순수 모듈 (MUSE)
// 규칙: DOM 접근 없음, 전역 난수 금지, 난수는 인자 rng만 사용, 입력 불변.
// 해금 조건: 3막 보스 아즈고라스(azgoras) 처치 전에는 전 단계 잠금.
// 수치는 테스트 가설이며 닷 밸런스 기준표 확정 시 이 파일 안에서만 조정한다.

export const ABYSS_MIN_STAGE = 1;
export const ABYSS_MAX_STAGE = 20;
export const ABYSS_UNLOCK_BOSS = 'azgoras';

// 정예 변이 어픽스: 배율은 곱연산으로 누적, minStage 미만 단계에선 등장하지 않는다.
export const ELITE_AFFIXES = Object.freeze([
  Object.freeze({ id: 'abyss_swollen', name: '심연 팽창', minStage: 1, hpMul: 1.35, atkMul: 1.0, defBonus: 0, rewardMul: 1.2 }),
  Object.freeze({ id: 'abyss_frenzy', name: '심연 광란', minStage: 1, hpMul: 0.9, atkMul: 1.3, defBonus: 0, rewardMul: 1.2 }),
  Object.freeze({ id: 'abyss_carapace', name: '심연 갑각', minStage: 3, hpMul: 1.15, atkMul: 1.0, defBonus: 6, rewardMul: 1.25 }),
  Object.freeze({ id: 'abyss_siphon', name: '심연 흡수', minStage: 5, hpMul: 1.1, atkMul: 1.15, defBonus: 0, rewardMul: 1.35, lifesteal: 0.15 }),
  Object.freeze({ id: 'abyss_mirror', name: '심연 거울', minStage: 8, hpMul: 1.2, atkMul: 1.1, defBonus: 4, rewardMul: 1.45, reflect: 0.2 }),
  Object.freeze({ id: 'abyss_overlord', name: '심연 군주', minStage: 12, hpMul: 1.5, atkMul: 1.35, defBonus: 8, rewardMul: 1.8 }),
]);

// 단계 마일스톤 최초 클리어 보상 아이템 (반복 클리어 시 중복 지급 없음).
export const ABYSS_MILESTONES = Object.freeze([
  Object.freeze({ stage: 5, itemId: 'abyss_shard_pouch', name: '심연 파편 주머니' }),
  Object.freeze({ stage: 10, itemId: 'abyss_rift_key', name: '균열 열쇠' }),
  Object.freeze({ stage: 15, itemId: 'abyss_merchant_seal', name: '심연 상인의 인장' }),
  Object.freeze({ stage: 20, itemId: 'abyss_ledger_page', name: '장부의 마지막 장' }),
]);

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const round2 = (v) => Math.round(v * 100) / 100;

// RNG 양쪽 호환: 함수형 rng() 와 엔진형 {next()} 모두 지원. 무효 rng는 0으로 폴백.
export function drawRng(rng) {
  const v = typeof rng === 'function' ? rng()
    : (rng && typeof rng.next === 'function' ? rng.next() : NaN);
  return Number.isFinite(v) ? clamp(v, 0, 0.999999) : 0;
}

// 단계 유효성: 1..20 정수만 유효. 경계 밖(0, 21, 비정수, NaN)은 null — 클램프하지 않는다.
export function validStage(stage) {
  return Number.isInteger(stage) && stage >= ABYSS_MIN_STAGE && stage <= ABYSS_MAX_STAGE
    ? stage : null;
}

// 3막 보스 처치 여부: chronicle.js 상태 형태(bossDefeated.azgoras)와 플래그 형태 모두 인정.
export function isAbyssUnlocked(state) {
  if (!state || typeof state !== 'object') return false;
  if (state.bossDefeated && state.bossDefeated[ABYSS_UNLOCK_BOSS]) return true;
  const flags = state.flags || {};
  return !!(flags.act3_boss_defeated || flags.azgoras_defeated);
}

function highestClearedOf(progress) {
  if (!progress || typeof progress !== 'object') return 0;
  const fromField = Math.floor(num(progress.highestCleared, 0));
  const fromList = Array.isArray(progress.clearedStages)
    ? progress.clearedStages.reduce((m, s) => (validStage(s) ? Math.max(m, s) : m), 0)
    : 0;
  return clamp(Math.max(fromField, fromList), 0, ABYSS_MAX_STAGE);
}

// 입장 판정. 순서: 무효 단계 → 보스 미처치 잠금 → 순차 해금(최고 클리어+1까지).
// 이미 클리어한 단계 재입장(파밍)은 허용한다.
export function canEnterAbyss(state, stage, progress) {
  const s = validStage(stage);
  if (s === null) return { ok: false, reason: 'invalid_stage' };
  if (!isAbyssUnlocked(state)) return { ok: false, reason: 'act3_boss_not_defeated' };
  const highest = highestClearedOf(progress);
  if (s > highest + 1) return { ok: false, reason: 'stage_locked', highestCleared: highest };
  return { ok: true, stage: s, highestCleared: highest, replay: s <= highest };
}

// 단계 스케일링: HP/ATK/보상 단조 증가. 1단계=기준(×1), 20단계가 상한.
export function stageScaling(stage) {
  const s = validStage(stage);
  if (s === null) return null;
  const t = s - 1;
  return {
    stage: s,
    hpMul: round2(1 + 0.18 * t + 0.012 * t * t),
    atkMul: round2(1 + 0.12 * t + 0.008 * t * t),
    defBonus: Math.floor(t * 1.5),
    rewardMul: round2(1 + 0.22 * t + 0.01 * t * t),
    eliteChance: round2(clamp(0.1 + 0.03 * t, 0, 0.65)),
    affixCount: s < 5 ? 1 : (s < 12 ? 2 : 3),
  };
}

export function affixesForStage(stage) {
  const s = validStage(stage);
  if (s === null) return [];
  return ELITE_AFFIXES.filter((a) => s >= a.minStage);
}

// 단계 적 생성: 기준 스탯에 스케일링 적용, 정예 판정 1회 추첨 후
// 정예면 어픽스를 중복 없이 affixCount개 추첨해 배율 누적. 입력 base 불변.
export function abyssEnemy(stage, base, rng) {
  const scaling = stageScaling(stage);
  if (!scaling || !base || typeof base !== 'object') return null;
  const roll = drawRng(rng);
  const elite = roll < scaling.eliteChance;
  const affixes = [];
  if (elite) {
    const pool = [...affixesForStage(scaling.stage)];
    const count = Math.min(scaling.affixCount, pool.length);
    for (let i = 0; i < count; i += 1) {
      const idx = Math.floor(drawRng(rng) * pool.length);
      affixes.push(pool.splice(idx, 1)[0]);
    }
  }
  let hpMul = scaling.hpMul; let atkMul = scaling.atkMul;
  let defBonus = scaling.defBonus; let rewardMul = scaling.rewardMul;
  for (const a of affixes) {
    hpMul *= a.hpMul; atkMul *= a.atkMul;
    defBonus += a.defBonus; rewardMul *= a.rewardMul;
  }
  return {
    stage: scaling.stage,
    elite,
    affixes: affixes.map((a) => a.id),
    hp: Math.max(1, Math.round(num(base.hp, 1) * hpMul)),
    atk: Math.max(1, Math.round(num(base.atk, 1) * atkMul)),
    def: Math.max(0, Math.round(num(base.def, 0) + defBonus)),
    rewardMul: round2(rewardMul),
  };
}

// 단계 보상: 최초 클리어 보너스 ×1.5 + 마일스톤 아이템, 반복은 기본 보상만.
export function stageReward(stage, opts = {}) {
  const scaling = stageScaling(stage);
  if (!scaling) return null;
  const firstClear = !!opts.firstClear;
  const elite = !!opts.elite;
  const mul = scaling.rewardMul * (firstClear ? 1.5 : 1) * (elite ? 1.3 : 1);
  const milestone = firstClear
    ? ABYSS_MILESTONES.find((m) => m.stage === scaling.stage) || null
    : null;
  return {
    stage: scaling.stage,
    gold: Math.round(120 * mul),
    xp: Math.round(80 * mul),
    abyssShards: Math.max(1, Math.round(2 * scaling.rewardMul * (elite ? 1.5 : 1))),
    firstClear,
    milestoneItem: milestone ? milestone.itemId : null,
  };
}

export function emptyAbyssProgress() {
  return { highestCleared: 0, clearedStages: [], clearCounts: {}, totalClears: 0, claimedMilestones: [], processedCompletionIds: [] };
}

function processedIdsOf(progress) {
  return Array.isArray(progress && progress.processedCompletionIds)
    ? progress.processedCompletionIds.filter((id) => typeof id === 'string' && id.length > 0)
    : [];
}
function completionIdOf(opts) {
  const id = opts && (opts.completionId ?? opts.receiptId);
  return typeof id === 'string' && id.trim().length > 0 ? id : null;
}

// 클리어 기록: 잠금/순차 규칙을 canEnterAbyss로 재검증하고 새 progress를 반환(입력 불변).
// 차단 시 progress는 입력 그대로 반환한다.
export function recordClear(state, progress, stage, opts = {}) {
  const prog = progress && typeof progress === 'object' ? progress : emptyAbyssProgress();
  const completionId = completionIdOf(opts);
  // 같은 전투 완료 영수증 재처리(저장·재접속 후 재도착 포함)는 보상 0, 무변경.
  // 새 completionId 의 반복 클리어(파밍)는 아래에서 정상 보상한다.
  if (completionId && processedIdsOf(prog).includes(completionId)) {
    return { ok: true, alreadyProcessed: true, completionId, stage: validStage(stage), firstClear: false, progress: prog, reward: null };
  }
  const entry = canEnterAbyss(state, stage, prog);
  if (!entry.ok) return { ok: false, reason: entry.reason, progress: prog, reward: null };
  const s = entry.stage;
  const cleared = Array.isArray(prog.clearedStages) ? prog.clearedStages.filter((x) => validStage(x)) : [];
  const firstClear = !cleared.includes(s);
  const reward = stageReward(s, { firstClear, elite: !!opts.elite });
  const claimed = Array.isArray(prog.claimedMilestones) ? [...prog.claimedMilestones] : [];
  if (reward.milestoneItem && !claimed.includes(reward.milestoneItem)) {
    claimed.push(reward.milestoneItem);
  } else if (reward.milestoneItem) {
    reward.milestoneItem = null; // 이미 수령한 마일스톤 중복 지급 방지
  }
  const clearCounts = { ...(prog.clearCounts || {}) };
  clearCounts[s] = Math.floor(num(clearCounts[s], 0)) + 1;
  const nextCleared = firstClear ? [...cleared, s].sort((a, b) => a - b) : [...cleared];
  return {
    ok: true,
    stage: s,
    firstClear,
    reward,
    progress: {
      ...prog,
      highestCleared: Math.max(highestClearedOf(prog), s),
      clearedStages: nextCleared,
      clearCounts,
      totalClears: Math.floor(num(prog.totalClears, 0)) + 1,
      claimedMilestones: claimed,
      processedCompletionIds: completionId
        ? [...new Set([...processedIdsOf(prog), completionId])]
        : processedIdsOf(prog),
    },
    alreadyProcessed: false,
    completionId,
  };
}

export function abyssProgressSummary(progress) {
  const highest = highestClearedOf(progress);
  return {
    highestCleared: highest,
    nextStage: highest >= ABYSS_MAX_STAGE ? null : highest + 1,
    completed: highest >= ABYSS_MAX_STAGE,
    totalClears: progress ? Math.floor(num(progress.totalClears, 0)) : 0,
  };
}

export function validateAbyssData() {
  const errors = [];
  const ids = new Set();
  for (const a of ELITE_AFFIXES) {
    if (ids.has(a.id)) errors.push(`duplicate affix ${a.id}`);
    ids.add(a.id);
    if (!validStage(a.minStage)) errors.push(`affix ${a.id} minStage out of range`);
    if (!(a.hpMul > 0) || !(a.atkMul > 0) || !(a.rewardMul >= 1)) errors.push(`affix ${a.id} bad multiplier`);
  }
  for (const m of ABYSS_MILESTONES) {
    if (!validStage(m.stage)) errors.push(`milestone ${m.itemId} stage out of range`);
  }
  let prev = null;
  for (let s = ABYSS_MIN_STAGE; s <= ABYSS_MAX_STAGE; s += 1) {
    const sc = stageScaling(s);
    if (prev && !(sc.hpMul > prev.hpMul && sc.atkMul > prev.atkMul && sc.rewardMul > prev.rewardMul)) {
      errors.push(`scaling not monotonic at stage ${s}`);
    }
    if (affixesForStage(s).length < sc.affixCount) errors.push(`affix pool too small at stage ${s}`);
    prev = sc;
  }
  return errors;
}

/* ---- 통합 기준 API (#84 단일화, #78 합본 같은 경로 제외) ----
 * #78 호출 이름은 이 구현으로 연결한다. 반복 클리어는 새 completionId 일 때만
 * 보상하고, 같은 영수증 재처리는 recordClear 가 차단한다.
 */
export const RIFT_MIN = ABYSS_MIN_STAGE;
export const RIFT_MAX = ABYSS_MAX_STAGE;
export function riftUnlocked(progressOrState) {
  return isAbyssUnlocked(progressOrState)
    || !!(progressOrState && progressOrState.azgorasCleared);
}
export function clampRiftLevel(level) {
  return clamp(Math.floor(num(level, RIFT_MIN)), RIFT_MIN, RIFT_MAX);
}
export function riftScaling(level, progress) {
  const state = progress && progress.azgorasCleared
    ? { bossDefeated: { azgoras: true } } : progress;
  if (!isAbyssUnlocked(state)) return { locked: true, reason: 'azgoras_not_cleared' };
  const sc = stageScaling(clampRiftLevel(level));
  return { locked: false, level: sc.stage, hpMul: sc.hpMul, atkMul: sc.atkMul,
    rewardMul: sc.rewardMul, eliteAffixes: sc.affixCount,
    legendaryChance: Math.min(0.5, 0.03 + sc.stage * 0.015) };
}
export function rollEliteAffixes(level, rng) {
  const sc = stageScaling(clampRiftLevel(level));
  const pool = [...affixesForStage(sc.stage)];
  const out = [];
  for (let i = 0; i < Math.min(sc.affixCount, pool.length); i += 1) {
    out.push(pool.splice(Math.floor(drawRng(rng) * pool.length), 1)[0]);
  }
  return out;
}
export function riftReward(level, rng) {
  const lv = clampRiftLevel(level);
  const r = stageReward(lv);
  return { level: lv, silver: Math.round(r.gold * (0.9 + drawRng(rng) * 0.2)),
    legendary: drawRng(rng) < Math.min(0.5, 0.03 + lv * 0.015), essence: r.abyssShards };
}
export function nextRiftLevel(progress) {
  if (!riftUnlocked(progress)) return null;
  return clampRiftLevel(highestClearedOf(progress) + 1);
}
export function recordRiftClear(progress, level, rng, opts = {}) {
  const state = progress && progress.azgorasCleared
    ? { bossDefeated: { azgoras: true } } : progress;
  const completionId = completionIdOf(opts);
  const r = recordClear(state, progress, level, { ...opts, completionId });
  if (!r.ok) return { ...r, reward: null };
  if (r.alreadyProcessed) {
    return { ok: true, alreadyClaimed: true, alreadyProcessed: true, completionId,
      progress: r.progress, reward: { silver: 0, legendary: false, essence: 0 } };
  }
  return { ok: true, alreadyClaimed: false, alreadyProcessed: false, completionId,
    progress: r.progress,
    reward: { silver: r.reward.gold, legendary: !!r.reward.milestoneItem, essence: r.reward.abyssShards } };
}
