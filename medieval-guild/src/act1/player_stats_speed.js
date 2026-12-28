// player_stats_speed.js — 《다크 솔트: 꺼져가는 등불의 순례》 1막 기본기 코어: #1 레벨업 자유 스탯 · #2 이동 속도 · #3 공격 속도
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 확정 규칙(2026-12-25~26, notes/darksalt-lantern-pilgrimage-plan.md):
//   ① 레벨업 자유 스탯 분배 — 힘(str) · 민첩(dex) · 지능(int) · 체력(vit), 레벨당 +3점
//      (가방/캐릭터 창의 '+' 버튼이 그대로 호출하는 순수 API. 잘못된 입력은 상태를 바꾸지 않는다)
//   ② 이동 속도 밸런스 정본 — 2026-12-26 20:35 확정 · mount_system.js 의 computeMoveSpeed 와 1:1 동일 공식
//      · 기본 도보 3.40 m/s (100% · 야외 마을·필드) · 실내(오두막·촌장집·여관·던전·수로) ×0.60 = 2.04 m/s
//        (2026-12-27 실플레이 피드백 "캐릭 움직일때 너무빠른거 아니가 · 스케이트보드탄줄" — 4.20 → 3.40 · 실내 2.04)
//      · 도보 최종 상한 135% (야외 4.59 m/s · 실내 2.754 m/s)
//      · 신발 8등급: 일반 +4% · 고급 +7% · 희귀 +10% · 영웅 +13% · 세트 +15% · 전설 +16% · 유니크 +18% · 신화 +20%
//      · 벌꿀 빵 +10% (walkBuffPct) · 도보 상한 135% 적용
//      · 군마 탑승 ×1.75 (5.95 m/s) — 탑승 시 신발 옵션 50%만 반영 · 질주 ×1.20 → 탑승·질주 최종 상한 210% (7.14 m/s)
//   ③ 공격 속도 밸런스 정본 — 2026-12-26 20:40 확정
//      · 무기별 기본 쿨타임: 단검/쌍검 0.42s · 한손검 0.58s · 활 0.65s · 완드/지팡이 0.68s · 양손 대검/워해머 0.95s
//      · 장갑 8등급: 일반 +0% · 고급 +4% · 희귀 +8% · 영웅 +12% · 세트 +14% · 전설 +16% · 유니크 +18% · 신화 +22%
//      · 최종 공속 상한 180% · effectiveCd = Math.max(0.24, baseCd / Math.min(1.80, atkSpeedMult))
// ─────────────────────────────────────────────────────────────────────────────
// · 공개 API (본편 가방/캐릭터 창에서 이대로 호출):
//     import { createPlayerStats, computeMoveSpeed, computeAttackSpeed, formatMoveSpeed, formatAttackSpeed } from './src/act1/player_stats_speed.js';
//     const stats = createPlayerStats({ level: 1 });
//     stats.levelUp();                      // 레벨 +1 → 미분배 포인트 +3
//     stats.allocateStat('str', 1);         // '+' 버튼 1회 = 1점
//     stats.allocateStats({ dex: 1, vit: 1 }); // 묶음 분배(원자적 — 하나라도 실패하면 0점 소모)
//     stats.resetStats();                   // 분배 초기화(전액 환급)
//     stats.getDerivedStats();              // { maxHp, maxMp, physicalAttack, magicAttack, defense, critChancePct, dodgeChancePct }
//     computeMoveSpeed({ shoeGrade: '신화', walkBuffPct: 0.10 });         // → 130% 4.42 m/s (야외) · indoor:true → 2.652 m/s (실내)
//     computeAttackSpeed({ weaponType: '쌍검', gloveGrade: '유니크' });   // → effectiveCd
//   헤드리스(Node)에서 전부 동작(결정적 · 난수 0 · 시계 0).
// ─────────────────────────────────────────────────────────────────────────────
// · 제약: 의존성 0(정적 import 0) · THREE 0 · DOM 0 · Math.random 0 · localStorage 0.
//   UI 표시 문구는 100% 한글(오류 사유는 영문 코드). 모르는 키·NaN·음수·초과 분배는 상태를 바꾸지 않고 { ok:false, reason } 만 반환한다.
// ─────────────────────────────────────────────────────────────────────────────
export const MODULE_ID = 'act1_player_stats_speed';
export const MODULE_VERSION = '1.0.0';

/* ═══════════════════════════════════════════════════════════════════════════
   안전 헬퍼
   ═══════════════════════════════════════════════════════════════════════════ */
const hasOwn = (obj, key) => obj != null && Object.prototype.hasOwnProperty.call(obj, key);

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    const keys = Object.keys(value);
    for (let i = 0; i < keys.length; i++) deepFreeze(value[keys[i]]);
  }
  return value;
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function round3(v) { return Math.round(v * 1000) / 1000; }
function round2(v) { return Math.round(v * 100) / 100; }
function round1(v) { return Math.round(v * 10) / 10; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function isPlainObject(v) { return v != null && typeof v === 'object' && !Array.isArray(v); }

function formatNum(v) {
  const r = Math.round(v * 100) / 100;
  return String(r);
}
function formatNum3(v) {
  const r = Math.round(v * 1000) / 1000;
  return String(r);
}

/* ═══════════════════════════════════════════════════════════════════════════
   ① 레벨업 자유 스탯 분배 — 힘 · 민첩 · 지능 · 체력, 레벨당 +3점
   ═══════════════════════════════════════════════════════════════════════════ */
export const MAX_LEVEL = 50;                 // 1막~5막 최종 각성 Lv 45 포함 Lv 1→50
export const POINTS_PER_LEVEL = 3;           // 박지훈 님 확정: 레벨당 +3점
export const STAT_KEYS = deepFreeze(['str', 'dex', 'int', 'vit']);
export const DEFAULT_STAT_CAP = 99;          // 단일 스탯 최대(기본 5 + 분배 94)

/* 2026-12-28 #74 — 단일 전투 공식 정본(notes/darksalt-world-blueprint.md) 으로 매핑 통일 (act1_combat_formula.js 와 1:1)
 *   힘 +1 → 근접·물리 공격력 +2 · 민첩 +1 → 치명타 +0.5% · 공속 +1% · 회피 +0.4% (궁수·도적 공격력 +2)
 *   체력 +1 → 생명력 +12 · 방어력 +1 · 지능 +1 → 마나 +8 · 마법 스킬 증폭 +1% (마법사 공격력 +2) */
export const STAT_INFO = deepFreeze({
  str: { key: 'str', nameKo: '힘', shortKo: '힘', descKo: '근접·물리 공격력 +2 / 1점' },
  dex: { key: 'dex', nameKo: '민첩', shortKo: '민', descKo: '치명타 +0.5% · 공속 +1% · 회피 +0.4% / 1점' },
  int: { key: 'int', nameKo: '지능', shortKo: '지', descKo: '마나 +8 · 마법 스킬 증폭 +1% / 1점' },
  vit: { key: 'vit', nameKo: '체력', shortKo: '체', descKo: '생명력 +12 · 방어력 +1 / 1점' }
});
export const STAT_KEY_ORDER = STAT_KEYS;

export const BASE_STATS = deepFreeze({ str: 5, dex: 5, int: 5, vit: 5 });

/** 파생 전투 스탯 단일 기준표 — 2026-12-28 #74 단일 전투 공식(act1_combat_formula.js)과 1:1 동일.
 *  기본 스탯 5(BASE_STATS)를 넘는 분배분에만 +1 매핑을 적용한다 → Lv.1 기본은 치명타 8% / 150% · 회피 0% · 공속 100%. */
export const DERIVED_RULES = deepFreeze({
  maxHpBase: 100, maxHpPerVit: 12, maxHpPerLevel: 5,
  maxMpBase: 60, maxMpPerInt: 8, maxMpPerLevel: 2,
  physicalAttackBase: 12, physicalAttackPerStr: 2.0,
  magicAttackBase: 12, magicAttackPerInt: 2.0,
  defenseBase: 4, defensePerVit: 1.0,
  critBasePct: 8, critPerDexPct: 0.5, critCapPct: 60,
  critDamageBasePct: 150, critDamageGrowthRatio: 2,
  dodgeBasePct: 0, dodgePerDexPct: 0.4, dodgeCapPct: 35,
  attackSpeedPerDexPct: 1, attackSpeedCapPct: 180
});

/** 스탯 4종 + 레벨 → 파생 전투 스탯(순수 함수). */
export function computeDerivedStats(stats, level = 1) {
  const s = stats && typeof stats === 'object' ? stats : {};
  const strT = Math.max(0, finiteOr(Number(s.str), 0));
  const dexT = Math.max(0, finiteOr(Number(s.dex), 0));
  const intT = Math.max(0, finiteOr(Number(s.int), 0));
  const vitT = Math.max(0, finiteOr(Number(s.vit), 0));
  /* 기본 5 초과 분배분에만 +1 매핑 (act1_combat_formula.js 와 동일) */
  const str = Math.max(0, strT - BASE_STATS.str);
  const dex = Math.max(0, dexT - BASE_STATS.dex);
  const int = Math.max(0, intT - BASE_STATS.int);
  const vit = Math.max(0, vitT - BASE_STATS.vit);
  const lv = Math.max(1, Math.floor(finiteOr(Number(level), 1)));
  const R = DERIVED_RULES;

  const maxHp = Math.round(R.maxHpBase + vit * R.maxHpPerVit + (lv - 1) * R.maxHpPerLevel);
  const maxMp = Math.round(R.maxMpBase + int * R.maxMpPerInt + (lv - 1) * R.maxMpPerLevel);
  const physicalAttack = round1(R.physicalAttackBase + str * R.physicalAttackPerStr);
  const magicAttack = round1(R.magicAttackBase + int * R.magicAttackPerInt);
  const defense = round1(R.defenseBase + vit * R.defensePerVit);
  const critChancePct = Math.min(R.critCapPct, round2(R.critBasePct + dex * R.critPerDexPct));
  const critDamagePct = round2(R.critDamageBasePct + (critChancePct - R.critBasePct) * R.critDamageGrowthRatio);
  const dodgeChancePct = Math.min(R.dodgeCapPct, round2(R.dodgeBasePct + dex * R.dodgePerDexPct));
  const attackSpeedPct = Math.min(R.attackSpeedCapPct, round2(100 + dex * R.attackSpeedPerDexPct));

  return { maxHp, maxMp, physicalAttack, magicAttack, defense, critChancePct, critDamagePct, dodgeChancePct, attackSpeedPct };
}

function normalizeBase(optBase) {
  const out = {};
  for (let i = 0; i < STAT_KEYS.length; i++) {
    const k = STAT_KEYS[i];
    let v = BASE_STATS[k];
    if (optBase && typeof optBase === 'object' && hasOwn(optBase, k)) {
      const n = Number(optBase[k]);
      if (Number.isFinite(n) && n >= 0) v = Math.floor(n);
    }
    out[k] = v;
  }
  return out;
}

/**
 * 레벨업 자유 스탯 분배 컨트롤러.
 * @param {object} [options] { level?, maxLevel?, baseStats?, allocated?, statCap?, onLevelUp?, onStatAllocate?, onReset? }
 */
export function createPlayerStats(options = {}) {
  const opt = isPlainObject(options) ? options : {};
  const maxLevel = Number.isInteger(opt.maxLevel) && opt.maxLevel >= 1 ? opt.maxLevel : MAX_LEVEL;
  const statCap = Number.isInteger(opt.statCap) && opt.statCap >= 1 ? opt.statCap : DEFAULT_STAT_CAP;
  const base = normalizeBase(opt.baseStats);

  let level = Math.floor(clamp(finiteOr(Number(opt.level), 1), 1, maxLevel));
  const allocated = { str: 0, dex: 0, int: 0, vit: 0 };

  // 저장 상태 복원 — earned(레벨로 받은 총점) 안에서만 배분을 받아들인다(모자라면 STAT_KEYS 순서로 잘라낸다).
  if (isPlainObject(opt.allocated)) {
    let budget = POINTS_PER_LEVEL * (level - 1);
    for (let i = 0; i < STAT_KEYS.length; i++) {
      const k = STAT_KEYS[i];
      const raw = opt.allocated[k];
      const n = Number.isInteger(raw) && raw > 0 ? raw : 0;
      const roomByCap = Math.max(0, statCap - base[k]);
      const take = Math.min(n, budget, roomByCap);
      allocated[k] = take;
      budget -= take;
    }
  }

  const earnedPoints = () => POINTS_PER_LEVEL * (level - 1);
  const spentPoints = () => allocated.str + allocated.dex + allocated.int + allocated.vit;
  const unspent = () => Math.max(0, earnedPoints() - spentPoints());

  function emit(name, payload) {
    const fn = opt['on' + name];
    if (typeof fn === 'function') { try { fn(payload); } catch (e) { /* 사용자 훅 오류는 분배 결과를 되돌리지 않는다 */ } }
  }

  function getStats() {
    return { str: base.str + allocated.str, dex: base.dex + allocated.dex, int: base.int + allocated.int, vit: base.vit + allocated.vit };
  }

  function getDerivedStats() { return computeDerivedStats(getStats(), level); }

  /** 레벨업 — 레벨 +1 당 미분배 포인트 +3 (최대 레벨 50 에서 멈춤). */
  function levelUp(times = 1) {
    const amt = times === undefined ? 1 : times;
    if (!Number.isInteger(amt) || amt < 1) return { ok: false, reason: 'invalid_times', times: amt, level, unspentPoints: unspent() };
    if (level >= maxLevel) return { ok: false, reason: 'max_level', level, maxLevel, unspentPoints: unspent() };
    const gainedLevels = Math.min(amt, maxLevel - level);
    level += gainedLevels;
    const gainedPoints = gainedLevels * POINTS_PER_LEVEL;
    const result = {
      ok: true, levelsGained: gainedLevels, level, maxLevel, gainedPoints, unspentPoints: unspent(),
      capped: amt > gainedLevels, derived: getDerivedStats()
    };
    emit('LevelUp', result);
    return result;
  }

  /** '+' 버튼 1회 = 1점. 잘못된 키·0·음수·소수·포인트 부족·스탯 상한이면 상태 변화 0. */
  function allocateStat(key, amount = 1) {
    if (typeof key !== 'string' || !hasOwn(STAT_INFO, key)) {
      return { ok: false, reason: 'unknown_stat', key: key == null ? null : String(key), unspentPoints: unspent() };
    }
    const amt = amount === undefined ? 1 : amount;
    if (!Number.isInteger(amt) || amt < 1) return { ok: false, reason: 'invalid_amount', key, amount: amt, unspentPoints: unspent() };
    if (amt > unspent()) {
      return { ok: false, reason: 'not_enough_points', key, requested: amt, unspentPoints: unspent() };
    }
    const current = base[key] + allocated[key];
    if (current + amt > statCap) {
      return { ok: false, reason: 'stat_cap', key, current, maxStat: statCap, requested: amt, unspentPoints: unspent() };
    }
    allocated[key] += amt;
    const result = {
      ok: true, key, nameKo: STAT_INFO[key].nameKo, amount: amt,
      statValue: base[key] + allocated[key], allocated: allocated[key],
      unspentPoints: unspent(), derived: getDerivedStats()
    };
    emit('StatAllocate', result);
    return result;
  }

  /** 여러 스탯 묶음 분배 — 전부 가능할 때만 한 번에 적용(원자적). */
  function allocateStats(map) {
    if (!isPlainObject(map)) return { ok: false, reason: 'invalid_map', unspentPoints: unspent() };
    const keys = Object.keys(map);
    if (keys.length === 0) return { ok: false, reason: 'empty_map', unspentPoints: unspent() };
    const pending = { str: 0, dex: 0, int: 0, vit: 0 };
    let total = 0;
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (!hasOwn(STAT_INFO, k)) return { ok: false, reason: 'unknown_stat', key: k, unspentPoints: unspent() };
      const amt = map[k];
      if (!Number.isInteger(amt) || amt < 1) return { ok: false, reason: 'invalid_amount', key: k, amount: amt, unspentPoints: unspent() };
      pending[k] += amt;
      total += amt;
    }
    if (total > unspent()) return { ok: false, reason: 'not_enough_points', requested: total, unspentPoints: unspent() };
    for (let i = 0; i < STAT_KEYS.length; i++) {
      const k = STAT_KEYS[i];
      if (pending[k] > 0 && base[k] + allocated[k] + pending[k] > statCap) {
        return { ok: false, reason: 'stat_cap', key: k, maxStat: statCap, requested: pending[k], unspentPoints: unspent() };
      }
    }
    for (let i = 0; i < STAT_KEYS.length; i++) {
      const k = STAT_KEYS[i];
      allocated[k] += pending[k];
    }
    const result = { ok: true, allocated: { str: allocated.str, dex: allocated.dex, int: allocated.int, vit: allocated.vit }, spent: total, unspentPoints: unspent(), derived: getDerivedStats() };
    emit('StatAllocate', result);
    return result;
  }

  /** 분배 초기화 — 배분한 점수를 전액 환급(레벨·기본 스탯은 유지). */
  function resetStats() {
    const refunded = spentPoints();
    allocated.str = 0; allocated.dex = 0; allocated.int = 0; allocated.vit = 0;
    const result = { ok: true, refunded, unspentPoints: unspent(), derived: getDerivedStats() };
    emit('Reset', result);
    return result;
  }

  /** 무결성 검증 — 화면/저장 복원 직후 호출. */
  function validate() {
    const problems = [];
    if (level < 1 || level > maxLevel) problems.push('level_out_of_range');
    if (unspent() !== earnedPoints() - spentPoints()) problems.push('points_balance_mismatch');
    if (unspent() < 0) problems.push('negative_unspent');
    for (let i = 0; i < STAT_KEYS.length; i++) {
      const k = STAT_KEYS[i];
      if (!Number.isInteger(allocated[k]) || allocated[k] < 0) problems.push('bad_allocated_' + k);
      if (base[k] + allocated[k] > statCap) problems.push('stat_over_cap_' + k);
    }
    if (spentPoints() > earnedPoints()) problems.push('spent_exceeds_earned');
    return { ok: problems.length === 0, problems, level, earned: earnedPoints(), spent: spentPoints(), unspent: unspent() };
  }

  function serialize() {
    return { level, allocated: { str: allocated.str, dex: allocated.dex, int: allocated.int, vit: allocated.vit } };
  }

  function getState() {
    return {
      module: MODULE_ID, version: MODULE_VERSION,
      level, maxLevel, pointsPerLevel: POINTS_PER_LEVEL, statCap,
      base: { str: base.str, dex: base.dex, int: base.int, vit: base.vit },
      allocated: { str: allocated.str, dex: allocated.dex, int: allocated.int, vit: allocated.vit },
      stats: getStats(),
      earnedPoints: earnedPoints(), spentPoints: spentPoints(), unspentPoints: unspent(),
      derived: getDerivedStats()
    };
  }

  return {
    get level() { return level; },
    get maxLevel() { return maxLevel; },
    get unspentPoints() { return unspent(); },
    getStats,
    getAllocated: () => ({ str: allocated.str, dex: allocated.dex, int: allocated.int, vit: allocated.vit }),
    getUnspentPoints: unspent,
    getEarnedPoints: earnedPoints,
    getSpentPoints: spentPoints,
    getDerivedStats,
    levelUp,
    allocateStat,
    allocateStats,
    resetStats,
    validate,
    serialize,
    getState,
    getMoveSpeed: (equip) => computeMoveSpeed(equip),
    getAttackSpeed: (equip) => computeAttackSpeed(equip)
  };
}

/** 저장된 분배 스냅샷({ level, allocated })으로 복원. */
export function restorePlayerStats(snapshot, options = {}) {
  const snap = isPlainObject(snapshot) ? snapshot : {};
  return createPlayerStats(Object.assign({}, isPlainObject(options) ? options : {}, { level: snap.level, allocated: snap.allocated }));
}

/* ═══════════════════════════════════════════════════════════════════════════
   ② 이동 속도 밸런스 정본 (2026-12-27 개정 · mount_system.js 와 1:1)
   · 2026-12-26 20:35 확정: 기본 도보 4.20 m/s · 상한 135% · 군마 175% · 질주 210% · 신발 +4~20% · 벌꿀 빵 +10%
   · 2026-12-27 개정(박지훈 님 "스케이트보드탄줄" · "이속있는 신발도 안신었는데"): 맨발 기본 속도가 Mixamo 보폭의 3배(4.20/1.40)라
     발이 땅을 박지 못하고 미끄러졌다 → 야외 기본 4.20 → 3.40 m/s · 실내 ×0.60 = 2.04 m/s 로 낮추고 상대 배율(신발·요리·상한 135%·군마 175%/210%)은 그대로 유지.
   ═══════════════════════════════════════════════════════════════════════════ */
export const BASE_WALK_SPEED = 3.4;          // 기본 도보 100% — 야외(마을·필드) 맨발 기준 (m/s)
export const INDOOR_SPEED_MULT = 0.6;        // 실내(오두막·촌장집·여관·던전·수로) 도보 배율
export const INDOOR_WALK_SPEED = 2.04;       // 3.4 × 0.6 — 차분한 걷기~빠른 걸음
export const WALK_SPEED_CAP_MULT = 1.35;     // 도보 최종 상한 135%
export const WALK_SPEED_CAP = 4.59;          // 3.4 × 1.35 (야외)
export const INDOOR_WALK_SPEED_CAP = 2.754;  // 2.04 × 1.35 (실내)
export const MOUNT_SPEED_MULT = 1.75;        // 군마 탑승 기본 ×1.75
export const MOUNT_BASE_SPEED = 5.95;        // 3.4 × 1.75
export const MOUNT_SHOE_REFLECT = 0.5;       // 탑승 시 신발 옵션은 50%만 반영
export const MOUNT_CHARGE_BOOST = 1.2;       // 질주 돌진 = 탑승 속도 × 1.20 (1.75 × 1.2 = 2.10)
export const MOUNT_SPEED_CAP_MULT = 2.1;     // 탑승·질주 최종 상한 210%
export const MOUNT_SPEED_CAP = 7.14;         // 3.4 × 2.10
export const HONEY_BREAD_BUFF = 0.10;        // 벌꿀 빵 +10% (박지훈 님 확정 수치)

export const SPEED_BALANCE = deepFreeze({
  baseWalkSpeed: BASE_WALK_SPEED, indoorSpeedMult: INDOOR_SPEED_MULT, indoorWalkSpeed: INDOOR_WALK_SPEED,
  walkCapMult: WALK_SPEED_CAP_MULT, walkCapSpeed: WALK_SPEED_CAP, indoorWalkCapSpeed: INDOOR_WALK_SPEED_CAP,
  mountMult: MOUNT_SPEED_MULT, mountBaseSpeed: MOUNT_BASE_SPEED, mountShoeReflect: MOUNT_SHOE_REFLECT,
  mountChargeBoost: MOUNT_CHARGE_BOOST, mountCapMult: MOUNT_SPEED_CAP_MULT, mountCapSpeed: MOUNT_SPEED_CAP,
  honeyBreadBuff: HONEY_BREAD_BUFF
});

export const SHOE_GRADES = deepFreeze({
  common: { key: 'common', nameKo: '일반', bonus: 0.04 },
  advanced: { key: 'advanced', nameKo: '고급', bonus: 0.07 },
  rare: { key: 'rare', nameKo: '희귀', bonus: 0.10 },
  epic: { key: 'epic', nameKo: '영웅', bonus: 0.13 },
  set: { key: 'set', nameKo: '세트', bonus: 0.15 },
  legendary: { key: 'legendary', nameKo: '전설', bonus: 0.16 },
  unique: { key: 'unique', nameKo: '유니크', bonus: 0.18 },
  mythic: { key: 'mythic', nameKo: '신화', bonus: 0.20 }
});
export const SHOE_GRADE_ORDER = deepFreeze(['common', 'advanced', 'rare', 'epic', 'set', 'legendary', 'unique', 'mythic']);

const SHOE_ALIASES = deepFreeze({
  normal: 'common', common: 'common', '일반': 'common',
  uncommon: 'advanced', advanced: 'advanced', '고급': 'advanced',
  rare: 'rare', '희귀': 'rare',
  epic: 'epic', hero: 'epic', '영웅': 'epic',
  set: 'set', '세트': 'set',
  legendary: 'legendary', legend: 'legendary', '전설': 'legendary',
  unique: 'unique', '유니크': 'unique',
  mythic: 'mythic', myth: 'mythic', '신화': 'mythic'
});

/** 신발 등급(영문 키 또는 한글 이름) → 정규 등급 키. 모르면 null. */
export function resolveShoeGrade(grade) {
  if (typeof grade !== 'string') return null;
  const raw = grade.trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (hasOwn(SHOE_ALIASES, raw)) return SHOE_ALIASES[raw];
  if (hasOwn(SHOE_ALIASES, lower)) return SHOE_ALIASES[lower];
  return null;
}

export function resolveShoeBonus(gradeOrBonus) {
  if (typeof gradeOrBonus === 'number') return Number.isFinite(gradeOrBonus) ? clamp(gradeOrBonus, 0, 1) : 0;
  const key = resolveShoeGrade(gradeOrBonus);
  return key ? SHOE_GRADES[key].bonus : 0;
}

/**
 * 이동 속도 단일 공식 — 가방 스탯 창과 인게임 player.speed 가 항상 같은 값을 쓴다.
 * mount_system.js 의 computeMoveSpeed 와 입력·반올림까지 1:1 동일(회귀 테스트로 전 등급 대조).
 * @param {object} input { mounted?, charging?, shoeGrade?, shoeBonus?, walkBuffPct?, buffPct?, indoor? }
 *   · indoor:true → 실내 도보(기본 2.04 m/s · 상한 2.754 m/s). 군마는 야외 전용이라 실외 기준(3.4)을 그대로 쓴다.
 */
export function computeMoveSpeed(input = {}) {
  const o = isPlainObject(input) ? input : {};
  let shoe = 0;
  if (Number.isFinite(o.shoeBonus)) {
    shoe = clamp(o.shoeBonus, 0, 1);
  } else if (o.shoeGrade != null) {
    shoe = resolveShoeBonus(o.shoeGrade);
  }
  const buff = clamp(finiteOr(o.walkBuffPct, finiteOr(o.buffPct, 0)), 0, 1);
  const bonus = clamp(shoe + buff, 0, 1);
  const indoor = o.indoor === true;
  const baseSpeed = indoor ? INDOOR_WALK_SPEED : BASE_WALK_SPEED;

  // ① 도보: (실내 배율 0.60) × (100% + 신발/버프) → 상한 135% (야외 4.59 m/s · 실내 2.754 m/s)
  const walkMultRaw = 1 + bonus;
  const walkMult = Math.min(walkMultRaw, WALK_SPEED_CAP_MULT);
  const walkSpeed = round3(baseSpeed * walkMult);

  // ② 군마 탑승 (야외 전용): ×1.75 × (1 + 보너스 × 50%) → 상한 210% (7.14 m/s)
  const mountMultRaw = MOUNT_SPEED_MULT * (1 + bonus * MOUNT_SHOE_REFLECT);
  const mountMult = Math.min(mountMultRaw, MOUNT_SPEED_CAP_MULT);
  const mountSpeed = round3(BASE_WALK_SPEED * mountMult);

  // ③ 질주 돌진: 탑승 속도 × 1.20 → 상한 210% (7.14 m/s)
  const chargeMultRaw = mountMult * MOUNT_CHARGE_BOOST;
  const chargeMult = Math.min(chargeMultRaw, MOUNT_SPEED_CAP_MULT);
  const chargeSpeed = round3(BASE_WALK_SPEED * chargeMult);

  const mounted = o.mounted === true;
  const charging = mounted && o.charging === true;
  const multiplier = charging ? chargeMult : mounted ? mountMult : walkMult;
  const speed = charging ? chargeSpeed : mounted ? mountSpeed : walkSpeed;

  return {
    mounted, charging, indoor,
    shoeBonus: shoe, buffBonus: buff, totalBonus: bonus,
    base: BASE_WALK_SPEED, baseSpeed, indoorMult: indoor ? INDOOR_SPEED_MULT : 1,
    walkMult: round3(walkMult), walkSpeed, walkCapped: walkMultRaw > WALK_SPEED_CAP_MULT + 1e-9,
    mountMult: round3(mountMult), mountSpeed, mountCapped: mountMultRaw > MOUNT_SPEED_CAP_MULT + 1e-9,
    chargeMult: round3(chargeMult), chargeSpeed, chargeCapped: chargeMultRaw > MOUNT_SPEED_CAP_MULT + 1e-9,
    multiplier: round3(multiplier), percent: round2(multiplier * 100), speed
  };
}

/** 가방/캐릭터 창 표시용 한글 문구 — 예: "이동 속도 135% (4.59 m/s · 도보·상한)" · 실내 "이동 속도 100% (2.04 m/s · 도보·실내)" */
export function formatMoveSpeed(input = {}) {
  const r = computeMoveSpeed(input);
  const modeKo = r.charging ? '질주' : r.mounted ? '군마 탑승' : (r.indoor ? '도보·실내' : '도보');
  const capped = r.charging ? r.chargeCapped : r.mounted ? r.mountCapped : r.walkCapped;
  return '이동 속도 ' + formatNum(r.percent) + '% (' + formatNum(r.speed) + ' m/s · ' + modeKo + (capped ? '·상한' : '') + ')';
}

/* ═══════════════════════════════════════════════════════════════════════════
   ③ 공격 속도 밸런스 정본 (2026-12-26 20:40 확정)
   ═══════════════════════════════════════════════════════════════════════════ */
export const ATK_SPEED_CAP_MULT = 1.80;     // 최종 공속 상한 180% (2026-12-28 #74 단일 전투 공식 정본 — 민첩 +1 → 공속 +1%, 상한 180%)
export const MIN_EFFECTIVE_CD = 0.24;       // 히트스톱 30ms 와 충돌 방지 최소 쿨타임(초)

export const ATTACK_SPEED_BALANCE = deepFreeze({ capMult: ATK_SPEED_CAP_MULT, minEffectiveCd: MIN_EFFECTIVE_CD });

export const WEAPON_TYPES = deepFreeze({
  dagger: { key: 'dagger', nameKo: '단검', baseCd: 0.42 },
  twin_dagger: { key: 'twin_dagger', nameKo: '쌍검', baseCd: 0.42 },
  one_hand_sword: { key: 'one_hand_sword', nameKo: '한손검', baseCd: 0.58 },
  bow: { key: 'bow', nameKo: '활', baseCd: 0.65 },
  wand: { key: 'wand', nameKo: '완드', baseCd: 0.68 },
  staff: { key: 'staff', nameKo: '지팡이', baseCd: 0.68 },
  greatsword: { key: 'greatsword', nameKo: '양손 대검', baseCd: 0.95 },
  warhammer: { key: 'warhammer', nameKo: '워해머', baseCd: 0.95 }
});
export const WEAPON_ORDER = deepFreeze(['dagger', 'twin_dagger', 'one_hand_sword', 'bow', 'wand', 'staff', 'greatsword', 'warhammer']);

const WEAPON_ALIASES = deepFreeze({
  dagger: 'dagger', '단검': 'dagger',
  twin_dagger: 'twin_dagger', twin: 'twin_dagger', dual_dagger: 'twin_dagger', '쌍검': 'twin_dagger', '쌍단검': 'twin_dagger',
  one_hand_sword: 'one_hand_sword', sword: 'one_hand_sword', longsword: 'one_hand_sword', '한손검': 'one_hand_sword',
  bow: 'bow', '활': 'bow', longbow: 'bow', '장궁': 'bow',
  wand: 'wand', '완드': 'wand',
  staff: 'staff', '지팡이': 'staff', '대지팡이': 'staff',
  greatsword: 'greatsword', two_hand_sword: 'greatsword', '양손 대검': 'greatsword', '양손대검': 'greatsword', '대검': 'greatsword',
  warhammer: 'warhammer', hammer: 'warhammer', '워해머': 'warhammer', '양손 워해머': 'warhammer', '망치': 'warhammer'
});

/** 무기 종류(정규 키·한글 이름·{ weaponType } 객체) → 정규 키. 모르면 null. */
export function resolveWeaponType(weapon) {
  let raw = weapon;
  if (isPlainObject(weapon)) raw = hasOwn(weapon, 'weaponType') ? weapon.weaponType : (hasOwn(weapon, 'type') ? weapon.type : weapon.kind);
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;
  const lower = s.toLowerCase();
  if (hasOwn(WEAPON_ALIASES, s)) return WEAPON_ALIASES[s];
  if (hasOwn(WEAPON_ALIASES, lower)) return WEAPON_ALIASES[lower];
  return null;
}

export const GLOVE_GRADES = deepFreeze({
  common: { key: 'common', nameKo: '일반', bonus: 0.00 },
  advanced: { key: 'advanced', nameKo: '고급', bonus: 0.04 },
  rare: { key: 'rare', nameKo: '희귀', bonus: 0.08 },
  epic: { key: 'epic', nameKo: '영웅', bonus: 0.12 },
  set: { key: 'set', nameKo: '세트', bonus: 0.14 },
  legendary: { key: 'legendary', nameKo: '전설', bonus: 0.16 },
  unique: { key: 'unique', nameKo: '유니크', bonus: 0.18 },
  mythic: { key: 'mythic', nameKo: '신화', bonus: 0.22 }
});
export const GLOVE_GRADE_ORDER = deepFreeze(['common', 'advanced', 'rare', 'epic', 'set', 'legendary', 'unique', 'mythic']);

/** 장갑 등급(영문 키 또는 한글 이름) → 정규 등급 키. 모르면 null. */
export function resolveGloveGrade(grade) {
  if (typeof grade !== 'string') return null;
  const raw = grade.trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (hasOwn(GLOVE_GRADES, raw)) return raw;
  for (let i = 0; i < GLOVE_GRADE_ORDER.length; i++) {
    const k = GLOVE_GRADE_ORDER[i];
    if (GLOVE_GRADES[k].nameKo === raw) return k;
  }
  if (hasOwn(SHOE_ALIASES, raw)) { const k = SHOE_ALIASES[raw]; if (hasOwn(GLOVE_GRADES, k)) return k; }
  if (hasOwn(SHOE_ALIASES, lower)) { const k = SHOE_ALIASES[lower]; if (hasOwn(GLOVE_GRADES, k)) return k; }
  return null;
}

export function resolveGloveBonus(gradeOrBonus) {
  if (typeof gradeOrBonus === 'number') return Number.isFinite(gradeOrBonus) ? clamp(gradeOrBonus, 0, 1) : 0;
  const key = resolveGloveGrade(gradeOrBonus);
  return key ? GLOVE_GRADES[key].bonus : 0;
}

/** 상한·최소 쿨타임을 적용한 최종 공격 쿨타임(초). */
export function effectiveCooldown(baseCd, atkSpeedMult) {
  const cd = finiteOr(Number(baseCd), NaN);
  const mult = finiteOr(Number(atkSpeedMult), 1);
  if (!Number.isFinite(cd) || cd <= 0) return null;
  return Math.max(MIN_EFFECTIVE_CD, cd / Math.min(ATK_SPEED_CAP_MULT, mult > 0 ? mult : 1));
}

/**
 * 공격 속도 단일 공식 — effectiveCd = Math.max(0.24, baseCd / Math.min(1.65, atkSpeedMult))
 * @param {object} input { weaponType|weapon, gloveGrade|gloveBonus, atkSpeedBonus?(0~1 추가 보너스) }
 */
export function computeAttackSpeed(input = {}) {
  const o = isPlainObject(input) ? input : {};
  const weaponKey = resolveWeaponType(o.weaponType != null ? o.weaponType : (o.weapon != null ? o.weapon : o.weaponKey));
  if (!weaponKey) {
    return { ok: false, reason: 'unknown_weapon', weaponType: null, effectiveCd: null, atkSpeedMult: null, percent: null };
  }
  const weapon = WEAPON_TYPES[weaponKey];

  let gloveBonus = 0;
  let gloveKey = null;
  if (Number.isFinite(o.gloveBonus)) {
    gloveBonus = clamp(o.gloveBonus, 0, 1);
  } else if (o.gloveGrade != null) {
    gloveKey = resolveGloveGrade(o.gloveGrade);
    gloveBonus = gloveKey ? GLOVE_GRADES[gloveKey].bonus : 0;
  }
  const extra = Math.max(0, finiteOr(Number(o.atkSpeedBonus), 0));
  const totalBonus = Math.max(0, gloveBonus + extra);

  const multRaw = 1 + totalBonus;
  const mult = Math.min(ATK_SPEED_CAP_MULT, multRaw);
  const cdRaw = weapon.baseCd / mult;
  const cd = Math.max(MIN_EFFECTIVE_CD, cdRaw);

  return {
    ok: true, weaponType: weaponKey, weaponNameKo: weapon.nameKo,
    baseCd: weapon.baseCd,
    gloveGrade: gloveKey, gloveNameKo: gloveKey ? GLOVE_GRADES[gloveKey].nameKo : null,
    gloveBonus, extraBonus: extra, totalBonus,
    multRaw: round3(multRaw), atkSpeedMult: round3(mult), percent: round2(mult * 100),
    capped: multRaw > ATK_SPEED_CAP_MULT + 1e-9,
    minCdFloor: cdRaw < MIN_EFFECTIVE_CD - 1e-9,
    effectiveCd: round3(cd), attacksPerSecond: round3(1 / cd)
  };
}

/** 가방/캐릭터 창 표시용 한글 문구 — 예: "공격 속도 122% (0.344초 · 초당 2.91회 · 단검)" */
export function formatAttackSpeed(input = {}) {
  const r = computeAttackSpeed(input);
  if (!r.ok) return '공격 속도 — (무기 정보 없음)';
  return '공격 속도 ' + formatNum(r.percent) + '% (' + formatNum3(r.effectiveCd) + '초 · 초당 ' + formatNum(r.attacksPerSecond) + '회 · ' + r.weaponNameKo + (r.capped ? '·상한' : '') + ')';
}

/** 스탯 4종 한글 요약 — 예: "힘 8 · 민첩 6 · 지능 5 · 체력 8 (미분배 3점)" */
export function formatStatSummary(statsState) {
  const s = statsState && typeof statsState === 'object' ? (statsState.stats || statsState) : {};
  const un = statsState && Number.isFinite(statsState.unspentPoints) ? statsState.unspentPoints : 0;
  return STAT_KEYS.map((k) => STAT_INFO[k].nameKo + ' ' + finiteOr(Number(s[k]), 0)).join(' · ') + ' (미분배 ' + un + '점)';
}

export default createPlayerStats;
