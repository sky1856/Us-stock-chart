// boss_loot_cinematic.js — 보스 전리품 연출/클리어 랭크 모듈 (MUSE, 블록 Z1)
// 배정: PR #1 댓글 7845266938 (CHOCO Z1·Z2·Z3), DOT 경계 7845289673.
//
// 핵심 원칙 (DOT):
//  1. R(act_boss_mechanics)의 격파 ID(receiptId)와 W(loot_drop_table)의
//     전리품 ID(dropId)를 그대로 쓴다. 이 모듈은 새 격파/드롭 ID를 만들지
//     않으며, 드롭을 생성·소비하지도 않는다. 연출은 기존 ID를 참조만 한다.
//  2. 랭크 보너스와 첫 처치 보너스는 기존 정산(baseSilver)에 한 번만
//     합쳐진다. 정산 원장(state)은 receiptId당 정확히 1건만 기록하고,
//     같은 receiptId 재호출(재접속·재시도·연출 재생)은 원래 정산을
//     그대로 돌려준다. 통합 측은 bonusSilver만 더하거나 totalSilver로
//     교체하거나 둘 중 하나만 해야 하며, 둘 다 하면 이중 지급이다
//     (settlement.mergeInstruction 참조).
//  3. 연출을 건너뛰거나(skip) 다시 재생해도(replay) 지급은 달라지지
//     않는다. buildCinematicPlan은 순수 표시 계획이며 payoutDeltaSilver는
//     항상 0, dropIds/총액은 정산 원본과 동일하다.
//  4. 시간 기록이 없으면 0초나 S랭크로 처리하지 않는다. 경과 시간을
//     알 수 없으면 rank=null, 랭크 보너스 0으로 정산하되 첫 처치
//     보너스와 기본 정산은 유지한다. elapsedMs=0도 기록 없음으로 본다
//     (보스 처치에 0ms는 있을 수 없고, 플레이스홀더 0이 S를 만들면 안 됨).
//
// 랭크 산출 (S/A/B/C, 실경과 시간·사망·물약 소비):
//  - 점수 100점 = 시간 50 + 생존 30 + 물약 20. 기준 시간(par)은 액트/
//    균열 티어별 가설값이며 닷 밸런스 확정 시 조정한다.
//  - 하드 캡: 사망 1회 이상이면 최대 A, 사망 3회 이상이면 최대 B,
//    물약 11개 이상이면 최대 B, par의 1.5배 초과면 최대 B,
//    2.5배 초과면 C. 캡 적용은 breakdown.capsApplied에 명시한다.
//  - 사망/물약 수가 입력에 없으면 0으로 가정하되(assumedZero 표시)
//    증명되지 않은 무사망으로 S를 주지 않도록 최대 A로 캡한다.
//    음수/NaN/소수 개수는 정산 자체를 거부하고 receiptId를 소모하지
//    않으므로 올바른 값으로 재시도할 수 있다.
//
// 전리품 분수/빛기둥:
//  - 은화 분수는 totalSilver를 결정론적 파티클로 나눈 표시 계획이다.
//    파티클 가치 합은 totalSilver와 같고(마지막 파티클이 잔차 흡수),
//    소수 은화는 센트 단위로 반올림하지 않는다(표시 반올림은 화면 몫).
//  - 빛기둥: unique(전설 별칭 포함)=금, set=초록, rare=노랑(낮게),
//    rune=주황, gem=청록. normal/magic/물약/부적은 빛기둥 없이
//    plainDropIds로만 참조한다. 이미 소비된(status:'consumed') 드롭과
//    중복 dropId는 연출에서 제외하고 skippedDropIds/warnings에 남긴다.
//
// 순수 ES 모듈: DOM·Math.random·외부 상태 접근 없음. 분수 기하는
// receiptId 해시 기반 결정론 RNG로 만들므로 재생해도 같은 그림이다.
// 오염 입력(null/NaN/Infinity/__proto__ 키/던지는 getter 등)은 예외 없이
// 거부하거나 경고와 함께 제외하며, 입력 객체는 절대 변경하지 않는다.

export const BOSS_LOOT_CINEMATIC_VERSION = 1;
export const BOSS_LOOT_STATE_SCHEMA = 'boss_loot_cinematic_state_v1';
export const BOSS_LOOT_SETTLEMENT_SCHEMA = 'boss_loot_settlement_v1';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
// 던지는 getter/Proxy 등에서도 예외가 새지 않게 안전하게 읽는다.
function safeGet(obj, key) {
  try { return isObj(obj) || Array.isArray(obj) ? obj[key] : undefined; } catch { return undefined; }
}
function safeKeys(obj) {
  try { return isObj(obj) ? Object.keys(obj) : []; } catch { return []; }
}
const POLLUTED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function hasPollutedKey(value, depth = 0, seen = new Set()) {
  if (!value || typeof value !== 'object') return false;
  if (depth > 16 || seen.has(value)) return true;
  seen.add(value);
  try {
    for (const key of Object.keys(value)) {
      if (POLLUTED_KEYS.has(key)) return true;
      if (hasPollutedKey(value[key], depth + 1, seen)) return true;
    }
  } catch { return true; }
  seen.delete(value);
  return false;
}
function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}
const cloneJson = (value) => JSON.parse(JSON.stringify(value));
// receiptId/dropId는 콜론을 포함한다(R/W 형식). 공백·제어문자만 금지.
const validId = (v) => (typeof v === 'string' && v.length > 0 && v.length <= 256
  && !/[\s\u0000-\u001f\u007f]/.test(v) ? v : null);
const finiteNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/* ── 보스 종류/기준 시간 ──────────────────────────────────────────────── */
export const BOSS_KINDS = Object.freeze(['act_boss', 'rift_boss']);
const BOSS_KIND_ALIASES = Object.freeze({
  act_boss: 'act_boss', boss: 'act_boss', '액트보스': 'act_boss',
  rift_boss: 'rift_boss', rift: 'rift_boss', '균열보스': 'rift_boss',
});
export function normalizeBossKind(kind) {
  if (typeof kind !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(BOSS_KIND_ALIASES, kind.trim().toLowerCase())
    ? BOSS_KIND_ALIASES[kind.trim().toLowerCase()] : null;
}

// 기준 시간(par) 가설값. R 보스 격노 시간(180~240초)보다 짧게 잡아
// S는 격노 전에 끝내는 속도를 요구한다.
export const PAR_TIME_MS = Object.freeze({
  act1: 120000, act2: 150000, act3: 180000, act4: 210000, riftBase: 180000,
});
export const RIFT_PAR_PER_TIER_MS = 15000;

export function parTimeMs(bossKind, act, riftTier) {
  const kind = normalizeBossKind(bossKind);
  if (kind === 'rift_boss') {
    const tier = Number.isInteger(riftTier) ? clamp(riftTier, 1, 99) : 1;
    return PAR_TIME_MS.riftBase + (tier - 1) * RIFT_PAR_PER_TIER_MS;
  }
  if (kind === 'act_boss' && Number.isInteger(act) && act >= 1 && act <= 4) {
    return PAR_TIME_MS[`act${act}`];
  }
  return null;
}

// R canonicalDefeatReceiptId와 같은 형식. Z1은 검증에만 쓰고
// 새 격파 ID를 발급하지 않는다.
export function canonicalActBossReceiptId(encounterId, bossId) {
  if (!validId(encounterId) || !validId(bossId)) return null;
  if (encounterId.includes(':') || bossId.includes(':')) return null;
  return `act-boss-defeat:${encounterId}:${bossId}`;
}

/* ── 랭크 ─────────────────────────────────────────────────────────────── */
export const CLEAR_RANKS = Object.freeze(['S', 'A', 'B', 'C']);
const RANK_INDEX = Object.freeze({ S: 0, A: 1, B: 2, C: 3 });
// 랭크 보너스: 기존 정산 은화에 대한 비율. rank=null이면 0.
export const RANK_BONUS_PCT = Object.freeze({ S: 0.25, A: 0.15, B: 0.08, C: 0.03 });
// 첫 처치 보너스(은화, 가설값). 균열은 티어당 가산.
export const FIRST_KILL_BONUS_SILVER = Object.freeze({
  act1: 500, act2: 1000, act3: 2000, act4: 4000, riftBase: 1500,
});
export const RIFT_FIRST_KILL_PER_TIER_SILVER = 250;

export function firstKillBonusSilver(bossKind, act, riftTier) {
  const kind = normalizeBossKind(bossKind);
  if (kind === 'rift_boss') {
    const tier = Number.isInteger(riftTier) ? clamp(riftTier, 1, 99) : 1;
    return FIRST_KILL_BONUS_SILVER.riftBase + (tier - 1) * RIFT_FIRST_KILL_PER_TIER_SILVER;
  }
  if (kind === 'act_boss' && Number.isInteger(act) && act >= 1 && act <= 4) {
    return FIRST_KILL_BONUS_SILVER[`act${act}`];
  }
  return null;
}

function timeScore(elapsedMs, parMs) {
  const ratio = elapsedMs / parMs;
  if (ratio <= 0.5) return 50;
  if (ratio <= 0.75) return 42;
  if (ratio <= 1) return 34;
  if (ratio <= 1.5) return 24;
  if (ratio <= 2.5) return 14;
  return 6;
}
function survivalScore(deaths) {
  if (deaths === 0) return 30;
  if (deaths === 1) return 18;
  if (deaths === 2) return 8;
  return 0;
}
function potionScore(potionsUsed) {
  if (potionsUsed === 0) return 20;
  if (potionsUsed <= 2) return 16;
  if (potionsUsed <= 5) return 11;
  if (potionsUsed <= 10) return 6;
  return 2;
}
function rankForScore(score) {
  if (score >= 85) return 'S';
  if (score >= 65) return 'A';
  if (score >= 45) return 'B';
  return 'C';
}
function capRank(rank, cap, capsApplied, reason) {
  if (RANK_INDEX[rank] < RANK_INDEX[cap]) {
    capsApplied.push(reason);
    return cap;
  }
  return rank;
}

// 경과 시간 해석: elapsedMs 직접값이 우선, 없으면 startedAtMs→defeatedAtMs.
// 반환 { elapsedMs|null, source, invalid:boolean }
// - 기록 없음(null/undefined/0): elapsedMs=null (0초·S 처리 금지)
// - 음수/NaN/Infinity/문자열/시작>종료: invalid (정산 거부 근거)
function resolveElapsed(input, defeat) {
  const direct = safeGet(input, 'elapsedMs') ?? safeGet(defeat, 'elapsedMs');
  if (direct !== undefined && direct !== null) {
    const v = finiteNum(direct);
    if (v === null || v < 0) return { elapsedMs: null, source: null, invalid: true };
    if (v === 0) return { elapsedMs: null, source: null, invalid: false };
    return { elapsedMs: v, source: 'elapsed_ms', invalid: false };
  }
  const started = safeGet(input, 'startedAtMs') ?? safeGet(defeat, 'startedAtMs');
  const defeated = safeGet(input, 'defeatedAtMs') ?? safeGet(defeat, 'defeatedAtMs');
  if (started === undefined || started === null
    || defeated === undefined || defeated === null) {
    return { elapsedMs: null, source: null, invalid: false };
  }
  const s = finiteNum(started);
  const d = finiteNum(defeated);
  if (s === null || d === null || s < 0 || d < 0 || d < s) {
    return { elapsedMs: null, source: null, invalid: true };
  }
  if (d === s) return { elapsedMs: null, source: null, invalid: false };
  return { elapsedMs: d - s, source: 'timestamps', invalid: false };
}

// 개수 필드(사망/물약): undefined/null이면 가정 0 + assumed 표시,
// 음수·소수·NaN 등은 invalid.
function resolveCount(input, key) {
  const v = safeGet(input, key);
  if (v === undefined || v === null) return { value: 0, assumed: true, invalid: false };
  if (!Number.isInteger(v) || v < 0 || v > 100000) {
    return { value: null, assumed: false, invalid: true };
  }
  return { value: v, assumed: false, invalid: false };
}

// 랭크 평가(순수, 상태 없음). input: { bossKind, act?, riftTier?,
// elapsedMs? | startedAtMs+defeatedAtMs, deaths?, potionsUsed?, defeat? }
export function evaluateClearRank(input) {
  const reject = (reason) => ({
    ok: false, reason, rank: null, score: null, parMs: null,
    elapsedMs: null, elapsedSource: null, deaths: null, potionsUsed: null,
    breakdown: null, capsApplied: [], warnings: [],
  });
  if (!isObj(input) || hasPollutedKey(input)) return reject('invalid_input');
  const defeat = isObj(safeGet(input, 'defeat')) ? safeGet(input, 'defeat') : {};
  const bossKind = normalizeBossKind(safeGet(input, 'bossKind') ?? safeGet(defeat, 'bossKind'))
    || 'act_boss';
  const act = safeGet(input, 'act') ?? safeGet(defeat, 'act');
  const riftTier = safeGet(input, 'riftTier') ?? safeGet(defeat, 'riftTier');
  if (bossKind === 'act_boss' && act !== undefined && act !== null
    && !(Number.isInteger(act) && act >= 1 && act <= 4)) return reject('invalid_act');
  if (bossKind === 'rift_boss' && riftTier !== undefined && riftTier !== null
    && !(Number.isInteger(riftTier) && riftTier >= 1 && riftTier <= 99)) {
    return reject('invalid_rift_tier');
  }
  const deaths = resolveCount(input, 'deaths');
  const potions = resolveCount(input, 'potionsUsed');
  if (deaths.invalid) return reject('invalid_deaths');
  if (potions.invalid) return reject('invalid_potions_used');
  const elapsed = resolveElapsed(input, defeat);
  if (elapsed.invalid) return reject('invalid_elapsed_time');

  const parMs = parTimeMs(bossKind, act, riftTier);
  const warnings = [];
  if (deaths.assumed) warnings.push('deaths_assumed_zero');
  if (potions.assumed) warnings.push('potions_assumed_zero');
  const partial = {
    survival: survivalScore(deaths.value),
    potion: potionScore(potions.value),
  };

  // 시간 기록 없음: 랭크 없음. 0초로도, S로도 처리하지 않는다.
  if (elapsed.elapsedMs === null) {
    return {
      ok: true, reason: 'missing_elapsed_time', rank: null, score: null,
      parMs, elapsedMs: null, elapsedSource: null,
      deaths: deaths.value, potionsUsed: potions.value,
      breakdown: { time: null, ...partial }, capsApplied: [],
      warnings: [...warnings, 'missing_elapsed_time'],
    };
  }
  if (parMs === null) return reject('unknown_par_time');

  const breakdown = { time: timeScore(elapsed.elapsedMs, parMs), ...partial };
  const score = breakdown.time + breakdown.survival + breakdown.potion;
  const capsApplied = [];
  let rank = rankForScore(score);
  const ratio = elapsed.elapsedMs / parMs;
  if (ratio > 2.5) rank = capRank(rank, 'C', capsApplied, 'elapsed_over_2_5x_par');
  else if (ratio > 1.5) rank = capRank(rank, 'B', capsApplied, 'elapsed_over_1_5x_par');
  if (deaths.value >= 3) rank = capRank(rank, 'B', capsApplied, 'deaths_3_or_more');
  else if (deaths.value >= 1) rank = capRank(rank, 'A', capsApplied, 'death_occurred');
  if (potions.value >= 11) rank = capRank(rank, 'B', capsApplied, 'potions_11_or_more');
  if (deaths.assumed || potions.assumed) {
    rank = capRank(rank, 'A', capsApplied, 'unverified_deaths_or_potions');
  }
  return {
    ok: true, reason: null, rank, score, parMs,
    elapsedMs: elapsed.elapsedMs, elapsedSource: elapsed.source,
    deaths: deaths.value, potionsUsed: potions.value,
    breakdown, capsApplied, warnings,
  };
}

/* ── 전리품 분수/빛기둥 (표시 계획, 지급 아님) ────────────────────────── */
// W 등급(normal/magic/rare/set/unique) + 독립 드롭(rune/gem) 기준.
// 'legendary'는 unique 빛기둥의 별칭으로만 받는다(등급 체계는 W 그대로).
export const BEAM_STYLES = Object.freeze({
  unique: Object.freeze({ beamTier: 'unique', color: 'gold', height: 3, labelKo: '유니크' }),
  set: Object.freeze({ beamTier: 'set', color: 'green', height: 2.6, labelKo: '세트' }),
  rare: Object.freeze({ beamTier: 'rare', color: 'yellow', height: 1.6, labelKo: '레어' }),
  rune: Object.freeze({ beamTier: 'rune', color: 'orange', height: 2.2, labelKo: '룬' }),
  gem: Object.freeze({ beamTier: 'gem', color: 'cyan', height: 2, labelKo: '보석' }),
});
const BEAM_ORDER = Object.freeze({ rare: 0, gem: 1, rune: 2, set: 3, unique: 4 });

export function classifyDropBeam(drop) {
  if (!isObj(drop)) return null;
  const kind = safeGet(drop, 'kind');
  if (kind === 'rune') return BEAM_STYLES.rune;
  if (kind === 'gem') return BEAM_STYLES.gem;
  const grade = safeGet(drop, 'grade');
  if (grade === 'unique' || grade === 'legendary') return BEAM_STYLES.unique;
  if (grade === 'set') return BEAM_STYLES.set;
  if (grade === 'rare') return BEAM_STYLES.rare;
  return null;
}

// receiptId 해시(FNV-1a) → mulberry32. 같은 정산은 재생해도 같은 분수.
function seededRng(seedText) {
  let h = 0x811c9dc5;
  for (let i = 0; i < seedText.length; i += 1) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  let a = h >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const MAX_FOUNTAIN_PARTICLES = 60;
export const MAX_FOUNTAIN_DROPS = 256;

function silverParticleCount(silver, reducedMotion) {
  if (!(silver > 0)) return 0;
  const count = clamp(Math.round(12 + Math.log10(silver + 1) * 10), 12, MAX_FOUNTAIN_PARTICLES);
  return reducedMotion ? Math.min(count, 12) : count;
}

// 분수 계획 생성(순수). input: { receiptId, silver, drops?, reducedMotion? }
// drops는 W 드롭 그대로({dropId, kind, grade, detail?, status?}).
// 반환 계획은 지급 지시가 아니다(grantsLoot:false). dropId는 참조만 한다.
export function buildLootFountain(input) {
  const reject = (reason) => ({
    ok: false, reason, receiptId: null, silver: 0, particles: [], beams: [],
    dropIds: [], plainDropIds: [], skippedDropIds: [], warnings: [],
    grantsLoot: false,
  });
  if (!isObj(input) || hasPollutedKey(input)) return reject('invalid_input');
  const receiptId = validId(safeGet(input, 'receiptId'));
  if (!receiptId) return reject('missing_receipt_id');
  const silverRaw = safeGet(input, 'silver');
  const silver = silverRaw === undefined || silverRaw === null ? 0 : finiteNum(silverRaw);
  if (silver === null || silver < 0) return reject('invalid_silver');
  const dropsRaw = safeGet(input, 'drops');
  if (dropsRaw !== undefined && dropsRaw !== null && !Array.isArray(dropsRaw)) {
    return reject('invalid_drops');
  }
  const reducedMotion = safeGet(input, 'reducedMotion') === true;
  const warnings = [];
  const dropIds = [];
  const plainDropIds = [];
  const skippedDropIds = [];
  const beams = [];
  const seenDropIds = new Set();
  const drops = Array.isArray(dropsRaw) ? dropsRaw.slice(0, MAX_FOUNTAIN_DROPS) : [];
  if (Array.isArray(dropsRaw) && dropsRaw.length > MAX_FOUNTAIN_DROPS) {
    warnings.push('drops_truncated');
  }
  for (const drop of drops) {
    const dropId = isObj(drop) ? validId(safeGet(drop, 'dropId')) : null;
    if (!dropId) { warnings.push('drop_without_id_skipped'); continue; }
    if (seenDropIds.has(dropId)) {
      // 같은 W dropId가 두 번 와도 빛기둥/개수를 두 번 세지 않는다.
      warnings.push(`duplicate_drop_id:${dropId}`);
      skippedDropIds.push(dropId);
      continue;
    }
    seenDropIds.add(dropId);
    if (safeGet(drop, 'status') === 'consumed') {
      skippedDropIds.push(dropId);
      continue;
    }
    dropIds.push(dropId);
    const style = classifyDropBeam(drop);
    if (!style) { plainDropIds.push(dropId); continue; }
    beams.push({
      dropId,
      kind: typeof safeGet(drop, 'kind') === 'string' ? safeGet(drop, 'kind') : null,
      grade: typeof safeGet(drop, 'grade') === 'string' ? safeGet(drop, 'grade') : null,
      detail: typeof safeGet(drop, 'detail') === 'string' ? safeGet(drop, 'detail') : null,
      beamTier: style.beamTier, color: style.color, height: style.height,
      labelKo: style.labelKo, delayMs: 0,
    });
  }
  // 귀한 빛기둥이 마지막에 솟도록 오름차순 + 순차 지연(결정론).
  beams.sort((a, b) => BEAM_ORDER[a.beamTier] - BEAM_ORDER[b.beamTier]
    || (a.dropId < b.dropId ? -1 : a.dropId > b.dropId ? 1 : 0));
  beams.forEach((beam, i) => { beam.delayMs = 350 + i * 180; });

  const rng = seededRng(receiptId);
  const count = silverParticleCount(silver, reducedMotion);
  const particles = [];
  if (count > 0) {
    const share = silver / count;
    let assigned = 0;
    for (let i = 0; i < count; i += 1) {
      // 마지막 파티클이 잔차를 흡수해 합이 silver와 정확히 맞는다.
      // 소수 은화는 여기서 반올림하지 않는다.
      const value = i === count - 1 ? silver - assigned : share;
      assigned += value;
      particles.push({
        index: i,
        value,
        delayMs: Math.round(rng() * 500),
        angleDeg: Math.round(rng() * 3600) / 10,
        distance: Math.round((0.6 + rng() * 2.2) * 100) / 100,
        height: Math.round((1.2 + rng() * 2.4) * 100) / 100,
      });
    }
  }
  return {
    ok: true, reason: null, receiptId, silver,
    particles, beams, dropIds, plainDropIds, skippedDropIds, warnings,
    grantsLoot: false,
  };
}

/* ── 연출 타임라인 (스킵/재생해도 지급 불변) ──────────────────────────── */
export const CINEMATIC_MODES = Object.freeze(['play', 'skip', 'replay']);

// 정산(settleBossLoot 결과) → 표시 타임라인. 어떤 모드에서도
// payoutDeltaSilver=0이고 dropIds/totalSilver는 정산 원본 그대로다.
export function buildCinematicPlan(settlement, opts = {}) {
  const reject = (reason) => ({
    ok: false, reason, mode: null, receiptId: null, rank: null,
    durationMs: 0, events: [], dropIds: [], totalSilver: 0,
    payoutDeltaSilver: 0, grantsLoot: false,
  });
  if (!isObj(settlement) || hasPollutedKey(settlement)) return reject('invalid_settlement');
  const o = isObj(opts) ? opts : {};
  const mode = safeGet(o, 'mode') === undefined ? 'play' : safeGet(o, 'mode');
  if (!CINEMATIC_MODES.includes(mode)) return reject('unknown_mode');
  const receiptId = validId(safeGet(settlement, 'receiptId'));
  if (!receiptId) return reject('missing_receipt_id');
  const totalSilver = finiteNum(safeGet(settlement, 'totalSilver'));
  if (totalSilver === null || totalSilver < 0) return reject('invalid_total_silver');
  const rank = CLEAR_RANKS.includes(safeGet(settlement, 'rank'))
    ? safeGet(settlement, 'rank') : null;
  const fountain = isObj(safeGet(settlement, 'fountain'))
    ? safeGet(settlement, 'fountain')
    : buildLootFountain({
      receiptId, silver: totalSilver,
      drops: safeGet(settlement, 'drops'),
      reducedMotion: safeGet(o, 'reducedMotion') === true,
    });
  if (!fountain.ok) return reject(fountain.reason || 'invalid_fountain');
  const dropIds = Array.isArray(fountain.dropIds) ? [...fountain.dropIds] : [];

  if (mode === 'skip') {
    return {
      ok: true, reason: null, mode, receiptId, rank, durationMs: 0,
      events: [{ type: 'summary', atMs: 0, rank, totalSilver, dropIds }],
      dropIds, totalSilver, payoutDeltaSilver: 0, grantsLoot: false,
    };
  }
  const events = [{ type: 'boss_down_banner', atMs: 0, receiptId }];
  if (rank) events.push({ type: 'rank_reveal', atMs: 600, rank });
  else events.push({ type: 'rank_unrecorded', atMs: 600, rank: null });
  if (fountain.particles.length > 0) {
    events.push({
      type: 'silver_fountain', atMs: 900,
      particleCount: fountain.particles.length, silver: totalSilver,
    });
  }
  for (const beam of fountain.beams) {
    events.push({
      type: 'loot_beam', atMs: 900 + beam.delayMs, dropId: beam.dropId,
      beamTier: beam.beamTier, color: beam.color, height: beam.height,
    });
  }
  const lastBeamMs = fountain.beams.length
    ? 900 + fountain.beams[fountain.beams.length - 1].delayMs : 900;
  const durationMs = Math.max(1800, lastBeamMs + 900);
  events.push({ type: 'summary', atMs: durationMs, rank, totalSilver, dropIds });
  events.sort((a, b) => a.atMs - b.atMs);
  return {
    ok: true, reason: null, mode, receiptId, rank, durationMs, events,
    dropIds, totalSilver, payoutDeltaSilver: 0, grantsLoot: false,
  };
}

/* ── 멱등 정산 원장 ───────────────────────────────────────────────────── */
// state: { schema, version, settledReceiptIds:[], firstKillBossKeys:[],
//          entries:{ [receiptId]: settlement } } — JSON 저장 가능.
// 본체는 settleBossLoot가 돌려준 state를 한 번에 저장해야 한다.
// 일부만 저장하면 재접속 시 첫 처치/랭크 보너스가 다시 지급될 수 있다.
export function createBossLootState() {
  return deepFreeze({
    schema: BOSS_LOOT_STATE_SCHEMA,
    version: BOSS_LOOT_CINEMATIC_VERSION,
    settledReceiptIds: [],
    firstKillBossKeys: [],
    entries: {},
  });
}

function validateState(state) {
  if (!isObj(state) || hasPollutedKey(state)) return 'invalid_state';
  if (safeGet(state, 'schema') !== BOSS_LOOT_STATE_SCHEMA) return 'invalid_state_schema';
  if (safeGet(state, 'version') !== BOSS_LOOT_CINEMATIC_VERSION) return 'invalid_state_version';
  const settled = safeGet(state, 'settledReceiptIds');
  const firstKills = safeGet(state, 'firstKillBossKeys');
  const entries = safeGet(state, 'entries');
  if (!Array.isArray(settled) || !Array.isArray(firstKills) || !isObj(entries)) {
    return 'invalid_state';
  }
  const settledSet = new Set();
  for (const id of settled) {
    if (!validId(id) || settledSet.has(id)) return 'invalid_settled_receipt_ids';
    settledSet.add(id);
  }
  const firstKillSet = new Set();
  for (const key of firstKills) {
    if (!validId(key) || firstKillSet.has(key)) return 'invalid_first_kill_keys';
    firstKillSet.add(key);
  }
  const entryKeys = safeKeys(entries);
  if (entryKeys.length !== settledSet.size) return 'state_entry_mismatch';
  const firstKillEntryKeys = new Set();
  for (const key of entryKeys) {
    if (!settledSet.has(key)) return 'state_entry_mismatch';
    const entry = safeGet(entries, key);
    if (!isObj(entry) || safeGet(entry, 'receiptId') !== key) return 'invalid_entry';
    if (!validId(safeGet(entry, 'bossId')) || !normalizeBossKind(safeGet(entry, 'bossKind'))) {
      return 'invalid_entry';
    }
    const base = finiteNum(safeGet(entry, 'baseSilver'));
    const rankBonus = finiteNum(safeGet(entry, 'rankBonusSilver'));
    const firstBonus = finiteNum(safeGet(entry, 'firstKillBonusSilver'));
    const total = finiteNum(safeGet(entry, 'totalSilver'));
    if (base === null || rankBonus === null || firstBonus === null || total === null
      || base < 0 || rankBonus < 0 || firstBonus < 0 || total < 0) return 'invalid_entry_silver';
    if (Math.abs(total - (base + rankBonus + firstBonus)) > 1e-6 + Math.abs(total) * 1e-9) {
      return 'entry_total_mismatch';
    }
    const bossKey = safeGet(entry, 'bossKey');
    if (!validId(bossKey)) return 'invalid_entry';
    if (safeGet(entry, 'isFirstKill') === true) {
      if (firstKillEntryKeys.has(bossKey)) return 'duplicate_first_kill_entry';
      firstKillEntryKeys.add(bossKey);
      if (!firstKillSet.has(bossKey)) return 'first_kill_key_missing';
    } else if (firstBonus !== 0) {
      return 'first_kill_bonus_without_first_kill';
    }
  }
  if (firstKillEntryKeys.size !== firstKillSet.size) return 'first_kill_key_mismatch';
  return null;
}

export function serializeBossLootState(state) {
  if (validateState(state)) return null;
  try { return JSON.stringify(state); } catch { return null; }
}

export function deserializeBossLootState(json) {
  if (typeof json !== 'string') return { ok: false, reason: 'invalid_json', state: null };
  let parsed;
  try { parsed = JSON.parse(json); } catch { return { ok: false, reason: 'invalid_json', state: null }; }
  const error = validateState(parsed);
  if (error) return { ok: false, reason: error, state: null };
  return { ok: true, reason: null, state: deepFreeze(cloneJson(parsed)) };
}

// 보스 정산 1건(멱등). input:
// { defeat?: R 격파 기록, receiptId?, bossId?, encounterId?, bossKind?,
//   act?, riftTier?, difficulty?, elapsedMs? | startedAtMs+defeatedAtMs,
//   deaths?, potionsUsed?, baseSilver?, drops?: W 드롭 배열,
//   reducedMotion? }
// - baseSilver: 기존 정산이 이미 확정한 은화. 랭크/첫 처치 보너스를
//   여기에 한 번만 합친 totalSilver와, 더할 몫인 bonusSilver를 함께 준다.
// - 같은 receiptId 재호출: duplicate=true, 원래 정산 그대로, state 동일 참조.
//   경과 시간/드롭/baseSilver를 바꿔 재호출해도 재계산·재지급하지 않는다.
// - 같은 receiptId인데 bossId/bossKind가 다르면 conflict로 거부한다.
// - 잘못된 입력/손상 state: ok=false, state 동일 참조, receiptId 미소모.
export function settleBossLoot(state, input) {
  const reject = (reason) => ({
    ok: false, reason, duplicate: false, state, settlement: null,
  });
  const stateError = validateState(state);
  if (stateError) return reject(stateError);
  if (!isObj(input) || hasPollutedKey(input)) return reject('invalid_input');
  const defeat = isObj(safeGet(input, 'defeat')) ? safeGet(input, 'defeat') : {};
  const receiptId = validId(safeGet(input, 'receiptId') ?? safeGet(defeat, 'receiptId'));
  if (!receiptId) return reject('missing_receipt_id');
  const bossId = validId(safeGet(input, 'bossId') ?? safeGet(defeat, 'bossId'));
  if (!bossId) return reject('missing_boss_id');
  const bossKind = normalizeBossKind(safeGet(input, 'bossKind') ?? safeGet(defeat, 'bossKind'))
    || 'act_boss';
  const existing = safeGet(safeGet(state, 'entries'), receiptId);
  if (existing) {
    if (safeGet(existing, 'bossId') !== bossId
      || safeGet(existing, 'bossKind') !== bossKind) {
      return reject('receipt_conflict');
    }
    return { ok: true, reason: 'already_settled', duplicate: true, state, settlement: existing };
  }

  const encounterId = safeGet(input, 'encounterId') ?? safeGet(defeat, 'encounterId');
  if (bossKind === 'act_boss' && encounterId !== undefined && encounterId !== null) {
    // R 격파 ID 형식이 어긋나면 다른 격파의 영수증으로 보지 않는다.
    if (canonicalActBossReceiptId(encounterId, bossId) !== receiptId) {
      return reject('receipt_mismatch');
    }
  }
  if (bossKind === 'act_boss' && receiptId.startsWith('act-boss-defeat:')
    && !receiptId.endsWith(`:${bossId}`)) return reject('receipt_mismatch');

  const act = safeGet(input, 'act') ?? safeGet(defeat, 'act');
  const riftTier = safeGet(input, 'riftTier') ?? safeGet(defeat, 'riftTier');
  const difficultyRaw = safeGet(input, 'difficulty');
  const difficulty = difficultyRaw === undefined || difficultyRaw === null
    ? null : validId(difficultyRaw);
  if (difficultyRaw !== undefined && difficultyRaw !== null && !difficulty) {
    return reject('invalid_difficulty');
  }
  const baseRaw = safeGet(input, 'baseSilver');
  const baseSilver = baseRaw === undefined || baseRaw === null ? 0 : finiteNum(baseRaw);
  if (baseSilver === null || baseSilver < 0) return reject('invalid_base_silver');
  const drops = safeGet(input, 'drops');
  if (drops !== undefined && drops !== null && !Array.isArray(drops)) {
    return reject('invalid_drops');
  }

  const rankEval = evaluateClearRank({
    bossKind, act, riftTier, defeat,
    elapsedMs: safeGet(input, 'elapsedMs'),
    startedAtMs: safeGet(input, 'startedAtMs'),
    defeatedAtMs: safeGet(input, 'defeatedAtMs'),
    deaths: safeGet(input, 'deaths'),
    potionsUsed: safeGet(input, 'potionsUsed'),
  });
  if (!rankEval.ok) return reject(rankEval.reason);
  const firstBonusTable = firstKillBonusSilver(bossKind, act, riftTier);
  if (firstBonusTable === null) return reject('unknown_first_kill_bonus');

  const bossKey = difficulty ? `${bossKind}:${bossId}:${difficulty}` : `${bossKind}:${bossId}`;
  const isFirstKill = !safeGet(state, 'firstKillBossKeys').includes(bossKey);
  const rankBonusSilver = rankEval.rank ? baseSilver * RANK_BONUS_PCT[rankEval.rank] : 0;
  const firstKillBonus = isFirstKill ? firstBonusTable : 0;
  const bonusSilver = rankBonusSilver + firstKillBonus;
  const totalSilver = baseSilver + bonusSilver;

  const fountain = buildLootFountain({
    receiptId, silver: totalSilver, drops,
    reducedMotion: safeGet(input, 'reducedMotion') === true,
  });
  if (!fountain.ok) return reject(fountain.reason);

  const settlement = deepFreeze({
    schema: BOSS_LOOT_SETTLEMENT_SCHEMA,
    receiptId,
    encounterId: validId(encounterId),
    bossId,
    bossKind,
    bossKey,
    act: Number.isInteger(act) ? act : null,
    riftTier: Number.isInteger(riftTier) ? riftTier : null,
    difficulty,
    rank: rankEval.rank,
    rankReason: rankEval.reason,
    score: rankEval.score,
    parMs: rankEval.parMs,
    elapsedMs: rankEval.elapsedMs,
    elapsedSource: rankEval.elapsedSource,
    deaths: rankEval.deaths,
    potionsUsed: rankEval.potionsUsed,
    breakdown: rankEval.breakdown,
    capsApplied: rankEval.capsApplied,
    isFirstKill,
    baseSilver,
    rankBonusSilver,
    firstKillBonusSilver: firstKillBonus,
    bonusSilver,
    totalSilver,
    // 통합 계약: bonusSilver만 기존 정산에 더하거나, baseSilver를
    // totalSilver로 교체하거나 둘 중 하나만 한다. 둘 다 하면 이중 지급.
    mergeInstruction: 'add_bonus_only_or_replace_total_not_both',
    dropIds: fountain.dropIds,
    plainDropIds: fountain.plainDropIds,
    skippedDropIds: fountain.skippedDropIds,
    fountain,
    warnings: [...rankEval.warnings, ...fountain.warnings],
  });
  const nextState = deepFreeze({
    schema: BOSS_LOOT_STATE_SCHEMA,
    version: BOSS_LOOT_CINEMATIC_VERSION,
    settledReceiptIds: [...safeGet(state, 'settledReceiptIds'), receiptId],
    firstKillBossKeys: isFirstKill
      ? [...safeGet(state, 'firstKillBossKeys'), bossKey]
      : [...safeGet(state, 'firstKillBossKeys')],
    entries: { ...safeGet(state, 'entries'), [receiptId]: settlement },
  });
  return { ok: true, reason: null, duplicate: false, state: nextState, settlement };
}

/* ── 데이터 자가 점검 ─────────────────────────────────────────────────── */
export function validateBossLootData() {
  const errors = [];
  const pars = [PAR_TIME_MS.act1, PAR_TIME_MS.act2, PAR_TIME_MS.act3, PAR_TIME_MS.act4];
  for (let i = 1; i < pars.length; i += 1) {
    if (!(pars[i] > pars[i - 1])) errors.push('par_time_not_increasing');
  }
  const bonuses = [RANK_BONUS_PCT.S, RANK_BONUS_PCT.A, RANK_BONUS_PCT.B, RANK_BONUS_PCT.C];
  for (let i = 1; i < bonuses.length; i += 1) {
    if (!(bonuses[i] < bonuses[i - 1])) errors.push('rank_bonus_not_decreasing');
  }
  const firsts = [
    FIRST_KILL_BONUS_SILVER.act1, FIRST_KILL_BONUS_SILVER.act2,
    FIRST_KILL_BONUS_SILVER.act3, FIRST_KILL_BONUS_SILVER.act4,
  ];
  for (let i = 1; i < firsts.length; i += 1) {
    if (!(firsts[i] > firsts[i - 1])) errors.push('first_kill_bonus_not_increasing');
  }
  for (const tier of ['unique', 'set', 'rare', 'rune', 'gem']) {
    if (!BEAM_STYLES[tier]) errors.push(`missing_beam:${tier}`);
  }
  if (!(BEAM_STYLES.unique.height > BEAM_STYLES.set.height
    && BEAM_STYLES.set.height > BEAM_STYLES.rare.height)) {
    errors.push('beam_height_order');
  }
  // 랭크 경계 자가 점검: 완벽한 기록은 S, 시간 없음은 랭크 없음.
  const perfect = evaluateClearRank({
    bossKind: 'act_boss', act: 1, elapsedMs: 60000, deaths: 0, potionsUsed: 0,
  });
  if (perfect.rank !== 'S' || perfect.score !== 100) errors.push('perfect_run_not_s');
  const noTime = evaluateClearRank({ bossKind: 'act_boss', act: 1, deaths: 0, potionsUsed: 0 });
  if (noTime.rank !== null) errors.push('missing_time_ranked');
  return errors;
}
