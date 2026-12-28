// act1_combat_formula.js — 《다크 솔트: 꺼져가는 등불의 순례》 단일 전투 공식 (단일 기준표)
// ─────────────────────────────────────────────────────────────────────────────
// · 정본: notes/darksalt-world-blueprint.md 「기본 스탯 ↔ 전투 능력치 & 데미지 단일 공식 (Lv.1~200)」
//   ① 최종 피해  : (기본공 + 무기공) × 스킬계수 × 주스탯 배율 × (1 + 합산[+]%) × 등급/속성/취약 곱셈[x] × 치명타
//   ② 방어력 경감: 방어 / (방어 + 100 + 공격자레벨×10)  · 상한 75%
//   ③ 치명타     : 전 직업 기본 확률 8% · 기본 피해 150%(×1.5)  · 1:2 황금비 성장(확률 +1%p → 피해 +2%p)
//   ④ 스탯 매핑  :
//        힘(str)   +1 → 근접·물리 공격력 +2
//        민첩(dex) +1 → 치명타 +0.5%(상한 60%) · 공격 속도 +1%(상한 180%) · 회피 +0.4%(상한 35%)
//                       (궁수·도적은 공격력 +2 함께)
//        체력(vit) +1 → 생명력 +12 · 방어력 +1  (전 직업 공통)
//        지능(int) +1 → 마나 +8 · 마법 스킬 증폭 +1%  (마법사는 공격력 +2 함께)
// · 스탯 4종은 기본값 5에서 시작한다(BASE_STAT_VALUE). +1/-1 매핑은 기본값 5를 넘는 분배분에만 적용한다.
//   → Lv.1 기본 캐릭터는 치명타 8% / 150% · 회피 0% · 공격 속도 100% 에서 출발하고,
//     [ + ] 로 1점 넣을 때마다 위 매핑이 정확히 1:1 로 반영된다.
// · 순수 모듈: 의존성 0(정적 import 0) · THREE 0 · DOM 0 · Math.random 0 · 시계 0 · localStorage 0.
//   Node 헤드리스에서 그대로 import 해 단위 테스트한다 (qa/test_act1_combat_formula.mjs).
// · 이 모듈이 화면(캐릭터 창 v3 · 가방 스탯 · HUD)과 실제 전투 피해(act1_combat.js hitMob / hurtPlayer)의
//   유일한 계산원이다 — 화면마다 공식을 다시 쓰지 않는다.
// ─────────────────────────────────────────────────────────────────────────────
export const MODULE_ID = 'act1_combat_formula';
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

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function round1(v) { return Math.round(v * 10) / 10; }
function round2(v) { return Math.round(v * 100) / 100; }
function round3(v) { return Math.round(v * 1000) / 1000; }

/* ═══════════════════════════════════════════════════════════════════════════
   단일 기준표 — 상수
   ═══════════════════════════════════════════════════════════════════════════ */
export const BASE_STAT_VALUE = 5;             // 기본 스탯 5/5/5/5 (player_stats_speed.js BASE_STATS 와 동일)

export const STAT_KEYS = deepFreeze(['str', 'dex', 'int', 'vit']);

/** 직업별 주스탯 — 주스탯 배율과 공격력 +2 매핑에 쓴다. */
export const CLASS_MAIN_STAT = deepFreeze({
  warrior: 'str',
  mage: 'int',
  rogue: 'dex',
  ranger: 'dex'
});

export const CLASS_MAIN_STAT_KO = deepFreeze({
  warrior: '힘',
  mage: '지능',
  rogue: '민첩',
  ranger: '민첩'
});

/** 직업별 추천 스탯 (캐릭터 창 「추천 (전사): 힘 · 체력」 배지) */
export const CLASS_RECOMMENDED_STATS = deepFreeze({
  warrior: ['str', 'vit'],
  mage: ['int', 'vit'],
  rogue: ['dex', 'str'],
  ranger: ['dex', 'vit']
});

/** 스탯 1점당 매핑 — 정본 수치 그대로. */
export const STAT_MAPPING = deepFreeze({
  str: { nameKo: '힘', atkPerPoint: 2, descKo: '근접·물리 공격력 +2' },
  dex: { nameKo: '민첩', critChancePctPerPoint: 0.5, attackSpeedPctPerPoint: 1, dodgePctPerPoint: 0.4, atkPerPointFor: ['rogue', 'ranger'], descKo: '치명타 확률 +0.5% · 공격 속도 +1% · 회피 +0.4% (궁수·도적 공격력 +2)' },
  int: { nameKo: '지능', mpPerPoint: 8, magicAmpPctPerPoint: 1, atkPerPointFor: ['mage'], descKo: '마나 +8 · 마법 스킬 증폭 +1% (마법사 공격력 +2)' },
  vit: { nameKo: '체력', hpPerPoint: 12, defensePerPoint: 1, descKo: '생명력 +12 · 방어력 +1' }
});

/** 상한 — 정본 수치. */
export const STAT_CAPS = deepFreeze({
  critChancePct: 60,        // 치명타 확률 상한 60%
  attackSpeedPct: 180,      // 공격 속도 상한 180%
  dodgePct: 35,             // 회피 상한 35%
  defenseReductionPct: 75   // 방어력 경감 상한 75%
});

/** 치명타 — 전 직업 기본 확률 8% · 기본 피해 150% · 1:2 황금비 성장. */
export const CRIT = deepFreeze({
  baseChancePct: 8,
  baseDamagePct: 150,
  growthRatio: 2            // 치명타 피해% = 150 + (확률% − 8) × 2
});

/** 방어력 경감(원신식): 방어 / (방어 + 100 + 공격자레벨×10), 상한 75%. */
export const DEFENSE_FORMULA = deepFreeze({
  base: 100,
  perAttackerLevel: 10,
  capPct: 75
});

/** 주스탯 배율 = 1 + 주스탯 × 1% (Lv.1 기본 5 → ×1.05). */
export const MAIN_STAT_MULT_PCT_PER_POINT = 1;

/** 캐릭터 창 7대 전투 능력치 표시 순서 (2열: 공격력·방어력 / 생명력·마나 / 치명타·공격 속도 / 회피). */
export const DERIVED_SHEET_ORDER = deepFreeze(['atk', 'def', 'hp', 'mp', 'crit', 'aspd', 'dodge']);

/* ═══════════════════════════════════════════════════════════════════════════
   기본 정규화
   ═══════════════════════════════════════════════════════════════════════════ */
export function resolveClassId(classId) {
  const raw = String(classId == null ? '' : classId).trim().toLowerCase();
  return hasOwn(CLASS_MAIN_STAT, raw) ? raw : 'warrior';
}

/** 스탯 4종을 유한한 0 이상 수로 정규화(누락 키는 기본값 5). */
export function normalizeStats(stats) {
  const s = (stats && typeof stats === 'object') ? stats : {};
  const out = {};
  for (let i = 0; i < STAT_KEYS.length; i++) {
    const k = STAT_KEYS[i];
    const v = hasOwn(s, k) ? Number(s[k]) : BASE_STAT_VALUE;
    out[k] = Number.isFinite(v) ? Math.max(0, v) : BASE_STAT_VALUE;
  }
  return out;
}

/** 기본값 5를 넘는 분배분(매핑이 적용되는 +1 단위). */
export function bonusStat(stats, key) {
  const s = normalizeStats(stats);
  return hasOwn(s, key) ? Math.max(0, s[key] - BASE_STAT_VALUE) : 0;
}

/* ═══════════════════════════════════════════════════════════════════════════
   ② 방어력 경감 (원신식) — 방어 / (방어 + 100 + 공격자레벨×10) · 상한 75%
   ═══════════════════════════════════════════════════════════════════════════ */
export function computeDefenseReduction(defense, attackerLevel = 1) {
  const def = Math.max(0, num(defense, 0));
  const lv = Math.max(1, Math.floor(num(attackerLevel, 1)));
  const levelTerm = DEFENSE_FORMULA.base + lv * DEFENSE_FORMULA.perAttackerLevel;
  const raw = (def + levelTerm) > 0 ? def / (def + levelTerm) : 0;
  const cap = DEFENSE_FORMULA.capPct / 100;
  const rate = Math.min(cap, raw);
  const capped = raw > cap + 1e-12;
  return {
    defense: def, attackerLevel: lv, levelTerm,
    raw: round4(raw), rate: round4(rate), pct: round2(rate * 100), cap, capPct: DEFENSE_FORMULA.capPct, capped,
    multiplier: round4(1 - rate)
  };
}
function round4(v) { return Math.round(v * 10000) / 10000; }

/** 방어력 적용 후 피해 — 최소 1 (0 아님). */
export function applyDefense(damage, defense, attackerLevel = 1) {
  const dmg = Math.max(0, num(damage, 0));
  const red = computeDefenseReduction(defense, attackerLevel);
  return { damage: Math.max(1, Math.round(dmg * (1 - red.rate))), reduction: red, before: dmg };
}

/* ═══════════════════════════════════════════════════════════════════════════
   ③ 치명타 · 회피 · 공격 속도 (민첩 매핑)
   ═══════════════════════════════════════════════════════════════════════════ */
/** 치명타 프로필 — 기본 8% · 150%, 확률 +1%p 마다 피해 +2%p (1:2 황금비). */
export function computeCritProfile(input = {}) {
  const o = (input && typeof input === 'object') ? input : {};
  const dexBonus = (hasOwn(o, 'dex') ? Math.max(0, num(o.dex, 0) - BASE_STAT_VALUE) : 0);
  const bonusPct = num(o.critBonusPct, 0);
  const rawChance = CRIT.baseChancePct + dexBonus * STAT_MAPPING.dex.critChancePctPerPoint + bonusPct;
  const chancePct = Math.min(STAT_CAPS.critChancePct, round2(Math.max(CRIT.baseChancePct, rawChance)));
  const damagePct = round2(CRIT.baseDamagePct + (chancePct - CRIT.baseChancePct) * CRIT.growthRatio);
  return {
    chancePct, damagePct, chanceFraction: round4(chancePct / 100), damageMult: round4(damagePct / 100),
    baseChancePct: CRIT.baseChancePct, baseDamagePct: CRIT.baseDamagePct,
    capped: rawChance > STAT_CAPS.critChancePct + 1e-9
  };
}

export function computeDodgePct(input = {}) {
  const o = (input && typeof input === 'object') ? input : {};
  const dexBonus = (hasOwn(o, 'dex') ? Math.max(0, num(o.dex, 0) - BASE_STAT_VALUE) : 0);
  const raw = dexBonus * STAT_MAPPING.dex.dodgePctPerPoint;
  const pct = round2(Math.min(STAT_CAPS.dodgePct, Math.max(0, raw)));
  return { pct, fraction: round4(pct / 100), capped: raw > STAT_CAPS.dodgePct + 1e-9, capPct: STAT_CAPS.dodgePct };
}

export function computeAttackSpeedPct(input = {}) {
  const o = (input && typeof input === 'object') ? input : {};
  const dexBonus = (hasOwn(o, 'dex') ? Math.max(0, num(o.dex, 0) - BASE_STAT_VALUE) : 0);
  const equipBonus = num(o.gloveBonusPct, 0) + num(o.extraPct, 0);
  const raw = 100 + dexBonus * STAT_MAPPING.dex.attackSpeedPctPerPoint + equipBonus;
  const pct = round2(clamp(raw, 100, STAT_CAPS.attackSpeedPct));
  return { pct, mult: round4(pct / 100), capped: raw > STAT_CAPS.attackSpeedPct + 1e-9, capPct: STAT_CAPS.attackSpeedPct };
}

/* ═══════════════════════════════════════════════════════════════════════════
   ④ 스탯 매핑 → 공격력 · 생명력 · 마나 · 방어력
   ═══════════════════════════════════════════════════════════════════════════ */
/** 스탯 4종(+직업)이 공격력·생명력·마나·방어력에 주는 가산분만 계산. */
export function computeStatContributions(stats, classId) {
  const cls = resolveClassId(classId);
  const s = normalizeStats(stats);
  const b = { str: Math.max(0, s.str - BASE_STAT_VALUE), dex: Math.max(0, s.dex - BASE_STAT_VALUE), int: Math.max(0, s.int - BASE_STAT_VALUE), vit: Math.max(0, s.vit - BASE_STAT_VALUE) };
  const M = STAT_MAPPING;
  const strAtk = b.str * M.str.atkPerPoint;
  const dexAtk = (M.dex.atkPerPointFor.indexOf(cls) !== -1) ? b.dex * 2 : 0;
  const intAtk = (M.int.atkPerPointFor.indexOf(cls) !== -1) ? b.int * 2 : 0;
  return {
    bonusStats: b,
    attack: round1(strAtk + dexAtk + intAtk),
    attackFromStr: strAtk, attackFromDex: dexAtk, attackFromInt: intAtk,
    maxHp: b.vit * M.vit.hpPerPoint,
    defense: round1(b.vit * M.vit.defensePerPoint),
    maxMp: b.int * M.int.mpPerPoint,
    magicAmpPct: round2(b.int * M.int.magicAmpPctPerPoint)
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   ① 최종 피해 — (기본공 + 무기공) × 스킬계수 × 주스탯 배율 × (1 + 합산[+]%) × 등급/속성/취약[x] × 치명타
        → 방어력 경감(원신식) 적용 → 최소 1
   ═══════════════════════════════════════════════════════════════════════════ */
export function computeFinalDamage(input = {}) {
  const o = (input && typeof input === 'object') ? input : {};
  const baseAtk = Math.max(0, num(o.baseAtk, 0));
  const weaponAtk = Math.max(0, num(o.weaponAtk, 0));
  const skillCoef = num(o.skillCoef, 1);
  const mainStatMult = num(o.mainStatMult, 1);
  const bonusPctSum = num(o.bonusPctSum, 0);          // 합산[+]% (0.15 = +15%)
  const gradeMult = num(o.gradeMult, 1);              // 등급 곱셈[x]
  const elementMult = num(o.elementMult, 1);          // 속성 곱셈[x]
  const weaknessMult = num(o.weaknessMult, 1);        // 취약 곱셈[x]
  const crit = o.crit === true;
  const critDamagePct = Math.max(100, num(o.critDamagePct, CRIT.baseDamagePct));
  const critMult = crit ? (critDamagePct / 100) : 1;
  const preCrit = (baseAtk + weaponAtk) * skillCoef * mainStatMult * (1 + bonusPctSum) * gradeMult * elementMult * weaknessMult;
  const raw = preCrit * critMult;
  const reduction = computeDefenseReduction(o.defense, o.attackerLevel);
  const afterDefense = raw * (1 - reduction.rate);
  const minDamage = o.minDamage == null ? 1 : Math.max(0, num(o.minDamage, 1));
  const damage = Math.max(minDamage, Math.round(afterDefense));
  return {
    damage, raw: round2(raw), preCrit: round2(preCrit),
    crit, critMult, critDamagePct,
    components: { baseAtk, weaponAtk, skillCoef, mainStatMult, bonusPctSum, gradeMult, elementMult, weaknessMult },
    reduction, afterDefense: round2(afterDefense), minDamage
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   ⑤ 캐릭터 시트 — 화면(캐릭터 창 v3) · 전투(act1_combat.js recalcStats) 공용 단일 계산
   ═══════════════════════════════════════════════════════════════════════════
   input = {
     classId, level,
     stats: { str, dex, int, vit },                 // 현재 스탯(기본 5 + 분배)
     classBase: { hp, mp, atk, def },               // 직업 기본값 (act1_config.js CLASSES[id].base)
     growth: { hp, mp, atk, def },                  // 레벨당 성장 (CLASSES[id].growth)
     equip: { atk, def, hp, mp, critPct, weaponAtk, gloveBonusPct, atkSpeedBonusPct }
        · atk = 장착 장비 공격력 합(무기 포함) · weaponAtk = 그중 무기 몫(기본공 분리 표시용)
        · critPct = 장착 장비 치명타 확률 합(%p) · gloveBonusPct = 장갑 등급 공속(%)
   }
   → 캐릭터 창 하단 7대 전투 능력치 + 공격력 분해 + 주스탯 배율 + 각 상한 */
export function computeCharacterSheet(input = {}) {
  const o = (input && typeof input === 'object') ? input : {};
  const classId = resolveClassId(o.classId);
  const level = Math.max(1, Math.floor(num(o.level, 1)));
  const stats = normalizeStats(o.stats);
  const base = (o.classBase && typeof o.classBase === 'object') ? o.classBase : {};
  const growth = (o.growth && typeof o.growth === 'object') ? o.growth : {};
  const eq = (o.equip && typeof o.equip === 'object') ? o.equip : {};

  const contrib = computeStatContributions(stats, classId);
  const lvBonus = level - 1;
  const equipAtk = Math.max(0, num(eq.atk, 0));
  const weaponAtk = clamp(Math.max(0, num(eq.weaponAtk, 0)), 0, equipAtk);
  const classAtk = Math.max(0, num(base.atk, 0)) + Math.max(0, num(growth.atk, 0)) * lvBonus;
  const attackPower = round1(classAtk + equipAtk + contrib.attack);
  const baseAtk = round1(attackPower - weaponAtk);

  const defense = round1(Math.max(0, num(base.def, 0)) + Math.max(0, num(eq.def, 0)) + contrib.defense);
  const maxHp = Math.round(Math.max(0, num(base.hp, 0)) + Math.max(0, num(growth.hp, 0)) * lvBonus + Math.max(0, num(eq.hp, 0)) + contrib.maxHp);
  const maxMp = Math.round(Math.max(0, num(base.mp, 0)) + Math.max(0, num(growth.mp, 0)) * lvBonus + Math.max(0, num(eq.mp, 0)) + contrib.maxMp);

  const crit = computeCritProfile({ dex: stats.dex, critBonusPct: num(eq.critPct, 0) });
  const dodge = computeDodgePct({ dex: stats.dex });
  const aspd = computeAttackSpeedPct({ dex: stats.dex, gloveBonusPct: num(eq.gloveBonusPct, 0), extraPct: num(eq.atkSpeedBonusPct, 0) });

  const mainStat = CLASS_MAIN_STAT[classId] || 'str';
  const mainStatValue = stats[mainStat];
  const mainStatMult = round3(1 + Math.max(0, mainStatValue - 0) * MAIN_STAT_MULT_PCT_PER_POINT / 100);

  return {
    module: MODULE_ID, version: MODULE_VERSION,
    classId, level, stats,
    mainStat, mainStatValue, mainStatKo: CLASS_MAIN_STAT_KO[classId] || '힘', mainStatMult,
    attackPower, baseAtk, weaponAtk, equipAtk, statAtk: contrib.attack,
    defense, maxHp, maxMp,
    critChancePct: crit.chancePct, critDamagePct: crit.damagePct, critChanceFraction: crit.chanceFraction, critDamageMult: crit.damageMult,
    critCapped: crit.capped,
    dodgePct: dodge.pct, dodgeFraction: dodge.fraction, dodgeCapped: dodge.capped,
    attackSpeedPct: aspd.pct, attackSpeedMult: aspd.mult, attackSpeedCapped: aspd.capped,
    magicAmpPct: contrib.magicAmpPct,
    contributions: contrib,
    caps: STAT_CAPS
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   표시 문구 (100% 한글)
   ═══════════════════════════════════════════════════════════════════════════ */
export function formatSheetSummary(sheet) {
  if (!sheet) return '';
  return '공격력 ' + sheet.attackPower + ' · 방어력 ' + sheet.defense + ' · 생명력 ' + sheet.maxHp + ' · 마나 ' + sheet.maxMp +
    ' · 치명타 ' + sheet.critChancePct + '%/' + sheet.critDamagePct + '% · 회피 ' + sheet.dodgePct + '% · 공격 속도 ' + sheet.attackSpeedPct + '%';
}

export function describeStat(key) {
  return hasOwn(STAT_MAPPING, key) ? STAT_MAPPING[key].descKo : '';
}

/** 기준표 자체 검증 — 단위 테스트와 런타임 QA 가 함께 쓴다. */
export function validateCombatFormula() {
  const problems = [];
  if (CRIT.baseChancePct !== 8 || CRIT.baseDamagePct !== 150) problems.push('crit_base_mismatch');
  if (STAT_CAPS.critChancePct !== 60 || STAT_CAPS.attackSpeedPct !== 180 || STAT_CAPS.dodgePct !== 35 || STAT_CAPS.defenseReductionPct !== 75) problems.push('caps_mismatch');
  if (STAT_MAPPING.str.atkPerPoint !== 2 || STAT_MAPPING.dex.critChancePctPerPoint !== 0.5 || STAT_MAPPING.dex.attackSpeedPctPerPoint !== 1 || STAT_MAPPING.dex.dodgePctPerPoint !== 0.4 || STAT_MAPPING.vit.hpPerPoint !== 12 || STAT_MAPPING.vit.defensePerPoint !== 1 || STAT_MAPPING.int.mpPerPoint !== 8) problems.push('stat_mapping_mismatch');
  if (DEFENSE_FORMULA.base !== 100 || DEFENSE_FORMULA.perAttackerLevel !== 10 || DEFENSE_FORMULA.capPct !== 75) problems.push('defense_formula_mismatch');
  if (computeDefenseReduction(1e9, 1).pct !== 75 || computeDefenseReduction(1e9, 1).capped !== true) problems.push('defense_cap_not_enforced');
  const base = computeCritProfile({ dex: 5 });
  if (base.chancePct !== 8 || base.damagePct !== 150) problems.push('base_crit_not_8_150');
  return { ok: problems.length === 0, problems, module: MODULE_ID, version: MODULE_VERSION };
}

export default computeCharacterSheet;
