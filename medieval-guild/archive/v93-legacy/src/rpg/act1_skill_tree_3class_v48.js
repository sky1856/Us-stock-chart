// FFF5: 1막 3직업(전사·궁수·마법사) 스킬 15종 — 마나·쿨타임·계수·강화 데이터와 순수 로직.
// 신규 파일 전용 모듈. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·밸런스·실기기는 미검증.
// 궁수 정본 id는 ranger (archer 거부). rogue/paladin은 이 3직업 트리 범위 밖이라 거부한다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const SKILL_CLASSES = Object.freeze(['warrior', 'ranger', 'mage']);
export const CLASS_LABELS_KO = Object.freeze({ warrior: '전사', ranger: '궁수', mage: '마법사' });
export const MAX_RANK = 5;
export const SKILL_COUNT = 15;
export const SKILLS_PER_CLASS = 5;

const CAPS = Object.freeze({
  manaCost: 60,
  cooldownSec: 30,
  minCooldownSec: 1,
  castTimeSec: 3,
  rangeM: 30,
  radiusM: 8,
  coefficient: 4,
  unlockLevel: 16,
  pointCost: 3,
});

// 직업별 사거리 밴드(m): 전사 근접, 궁수 최장, 마법사 중거리.
const RANGE_BANDS = Object.freeze({
  warrior: Object.freeze([1, 6]),
  ranger: Object.freeze([10, 26]),
  mage: Object.freeze([8, 20]),
});

const ELEMENTS = Object.freeze(['physical', 'fire', 'frost', 'lightning', 'arcane']);
const STATUSES = Object.freeze(['none', 'stun', 'root', 'freeze', 'burn', 'shield', 'buff']);
const TYPES = Object.freeze(['damage', 'buff']);

// tier 1~5, 해금 레벨 1/4/7/10/13, 선행은 같은 직업 이전 tier (tier1은 없음).
// enhance: 랭크당 계수 증가 / 마나 증가 / 쿨타임 감소(초). 최대 랭크에서도 상한·하한을 지킨다.
function skill(id, classId, nameKo, tier, unlockLevel, manaCost, cooldownSec, castTimeSec,
  rangeM, radiusM, coefficient, element, status, type, pointCost, enhance) {
  return Object.freeze({
    id, classId, nameKo, tier, unlockLevel, manaCost, cooldownSec, castTimeSec,
    rangeM, radiusM, coefficient, element, status, type, pointCost,
    maxRank: MAX_RANK,
    enhance: Object.freeze(enhance),
  });
}

export const SKILLS = Object.freeze([
  // 전사
  skill('warrior_heavy_strike', 'warrior', '강타', 1, 1, 8, 4, 0, 2, 0, 1.4, 'physical', 'none', 'damage', 1,
    { coefficientPerRank: 0.12, manaPerRank: 1, cooldownPerRankSec: -0.2 }),
  skill('warrior_whirlwind', 'warrior', '회전베기', 2, 4, 16, 8, 0, 2, 3, 1.1, 'physical', 'none', 'damage', 1,
    { coefficientPerRank: 0.1, manaPerRank: 2, cooldownPerRankSec: -0.4 }),
  skill('warrior_shield_charge', 'warrior', '방패돌진', 3, 7, 14, 10, 0, 6, 0, 1.2, 'physical', 'stun', 'damage', 2,
    { coefficientPerRank: 0.1, manaPerRank: 1, cooldownPerRankSec: -0.5 }),
  skill('warrior_blood_roar', 'warrior', '피의 함성', 4, 10, 20, 20, 0.5, 1, 5, 0.6, 'physical', 'buff', 'buff', 2,
    { coefficientPerRank: 0.06, manaPerRank: 2, cooldownPerRankSec: -1 }),
  skill('warrior_executioner', 'warrior', '처형', 5, 13, 24, 14, 0.5, 2, 0, 2.6, 'physical', 'none', 'damage', 3,
    { coefficientPerRank: 0.2, manaPerRank: 2, cooldownPerRankSec: -0.6 }),
  // 궁수 (ranger)
  skill('ranger_quick_shot', 'ranger', '속사', 1, 1, 6, 3, 0, 18, 0, 1.2, 'physical', 'none', 'damage', 1,
    { coefficientPerRank: 0.1, manaPerRank: 1, cooldownPerRankSec: -0.2 }),
  skill('ranger_piercing_arrow', 'ranger', '관통화살', 2, 4, 12, 7, 0.5, 20, 0, 1.6, 'physical', 'none', 'damage', 1,
    { coefficientPerRank: 0.14, manaPerRank: 1, cooldownPerRankSec: -0.3 }),
  skill('ranger_trap_shot', 'ranger', '덫사격', 3, 7, 14, 12, 0.5, 16, 2, 1.0, 'physical', 'root', 'damage', 2,
    { coefficientPerRank: 0.08, manaPerRank: 1, cooldownPerRankSec: -0.6 }),
  skill('ranger_rain_of_arrows', 'ranger', '화살비', 4, 10, 22, 16, 1, 18, 6, 0.9, 'physical', 'none', 'damage', 2,
    { coefficientPerRank: 0.08, manaPerRank: 2, cooldownPerRankSec: -0.8 }),
  skill('ranger_sniper_shot', 'ranger', '저격', 5, 13, 26, 15, 1.5, 24, 0, 2.8, 'physical', 'none', 'damage', 3,
    { coefficientPerRank: 0.22, manaPerRank: 2, cooldownPerRankSec: -0.6 }),
  // 마법사
  skill('mage_fireball', 'mage', '화염구', 1, 1, 10, 4, 0.5, 16, 2, 1.5, 'fire', 'burn', 'damage', 1,
    { coefficientPerRank: 0.14, manaPerRank: 1, cooldownPerRankSec: -0.2 }),
  skill('mage_frost_nova', 'mage', '서리폭발', 2, 4, 16, 9, 0, 10, 4, 1.1, 'frost', 'freeze', 'damage', 1,
    { coefficientPerRank: 0.1, manaPerRank: 2, cooldownPerRankSec: -0.4 }),
  skill('mage_lightning_chain', 'mage', '연쇄번개', 3, 7, 18, 8, 0.5, 15, 3, 1.3, 'lightning', 'none', 'damage', 2,
    { coefficientPerRank: 0.12, manaPerRank: 2, cooldownPerRankSec: -0.4 }),
  skill('mage_arcane_shield', 'mage', '비전보호막', 4, 10, 20, 18, 0.5, 8, 0, 0, 'arcane', 'shield', 'buff', 2,
    { coefficientPerRank: 0.05, manaPerRank: 2, cooldownPerRankSec: -0.8 }),
  skill('mage_meteor', 'mage', '메테오', 5, 13, 32, 20, 2, 18, 7, 3.0, 'fire', 'burn', 'damage', 3,
    { coefficientPerRank: 0.24, manaPerRank: 3, cooldownPerRankSec: -1 }),
]);

const BY_ID = new Map(SKILLS.map((s) => [s.id, s]));

// 선행 스킬: 같은 직업 tier-1. tier1은 null.
export function prerequisiteOf(skillId) {
  const s = BY_ID.get(skillId);
  if (!s || s.tier === 1) return null;
  const prev = SKILLS.find((x) => x.classId === s.classId && x.tier === s.tier - 1);
  return prev ? prev.id : null;
}

// --- 오염 입력 fail-closed: descriptor 스냅샷 (getter 미실행) ---
const BAD = Symbol('bad');
function snapshot(value, depth = 0) {
  if (depth > 6) return BAD;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : BAD;
  if (typeof value !== 'object') return BAD;
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i += 1) {
      const d = Object.getOwnPropertyDescriptor(value, i);
      if (!d || !('value' in d)) return BAD; // sparse/accessor 거부
      const v = snapshot(d.value, depth + 1);
      if (v === BAD) return BAD;
      out.push(v);
    }
    return out;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return BAD;
  const out = {};
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string') return BAD;
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) return BAD; // getter(비열거 포함) 미실행 거부
    const v = snapshot(d.value, depth + 1);
    if (v === BAD) return BAD;
    out[key] = v;
  }
  return out;
}

const isInt = (v) => typeof v === 'number' && Number.isSafeInteger(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const KOREAN = /^[가-힣][가-힣 ]*$/;

function fail(reason) { return { ok: false, reason }; }

// 구조 검증 + 정본 대조: 등록 id면 전 필드가 카탈로그와 일치해야 한다(변조 거부).
export function validateSkill(input) {
  const s = snapshot(input);
  if (s === BAD || typeof s !== 'object' || s === null || Array.isArray(s)) return fail('skill-shape');
  if (typeof s.id !== 'string' || !BY_ID.has(s.id)) return fail('skill-unknown');
  if (!SKILL_CLASSES.includes(s.classId)) return fail('skill-class');
  if (typeof s.nameKo !== 'string' || !KOREAN.test(s.nameKo)) return fail('skill-name');
  if (!isInt(s.tier) || s.tier < 1 || s.tier > SKILLS_PER_CLASS) return fail('skill-tier');
  if (!isInt(s.unlockLevel) || s.unlockLevel < 1 || s.unlockLevel > CAPS.unlockLevel) return fail('skill-unlock');
  if (!isInt(s.manaCost) || s.manaCost < 0 || s.manaCost > CAPS.manaCost) return fail('skill-mana');
  if (!isNum(s.cooldownSec) || s.cooldownSec < CAPS.minCooldownSec || s.cooldownSec > CAPS.cooldownSec) return fail('skill-cooldown');
  if (!isNum(s.castTimeSec) || s.castTimeSec < 0 || s.castTimeSec > CAPS.castTimeSec) return fail('skill-cast');
  const band = RANGE_BANDS[s.classId];
  if (!isNum(s.rangeM) || s.rangeM < band[0] || s.rangeM > band[1] || s.rangeM > CAPS.rangeM) return fail('skill-range');
  if (!isNum(s.radiusM) || s.radiusM < 0 || s.radiusM > CAPS.radiusM) return fail('skill-radius');
  if (!isNum(s.coefficient) || s.coefficient < 0 || s.coefficient > CAPS.coefficient) return fail('skill-coefficient');
  if (s.type === 'damage' && s.coefficient <= 0) return fail('skill-coefficient');
  if (!ELEMENTS.includes(s.element)) return fail('skill-element');
  if (!STATUSES.includes(s.status)) return fail('skill-status');
  if (!TYPES.includes(s.type)) return fail('skill-type');
  if (!isInt(s.pointCost) || s.pointCost < 1 || s.pointCost > CAPS.pointCost) return fail('skill-points');
  if (s.maxRank !== MAX_RANK) return fail('skill-max-rank');
  const e = s.enhance;
  if (!e || typeof e !== 'object' || Array.isArray(e)) return fail('skill-enhance');
  if (!isNum(e.coefficientPerRank) || e.coefficientPerRank <= 0 || e.coefficientPerRank > 0.5) return fail('skill-enhance');
  if (!isInt(e.manaPerRank) || e.manaPerRank < 0 || e.manaPerRank > 5) return fail('skill-enhance');
  if (!isNum(e.cooldownPerRankSec) || e.cooldownPerRankSec > 0 || e.cooldownPerRankSec < -2) return fail('skill-enhance');
  // 최대 랭크에서도 상한·하한 유지
  const maxStats = effectiveStats(s.id, MAX_RANK);
  if (!maxStats.ok) return fail('skill-enhance-cap');
  // 정본 대조
  const canon = BY_ID.get(s.id);
  const fields = ['classId', 'nameKo', 'tier', 'unlockLevel', 'manaCost', 'cooldownSec', 'castTimeSec',
    'rangeM', 'radiusM', 'coefficient', 'element', 'status', 'type', 'pointCost', 'maxRank'];
  for (const f of fields) if (s[f] !== canon[f]) return fail('skill-tampered');
  if (e.coefficientPerRank !== canon.enhance.coefficientPerRank
    || e.manaPerRank !== canon.enhance.manaPerRank
    || e.cooldownPerRankSec !== canon.enhance.cooldownPerRankSec) return fail('skill-tampered');
  return { ok: true, skill: canon };
}

export function validateCatalog(input = SKILLS) {
  const list = snapshot(input);
  if (list === BAD || !Array.isArray(list)) return fail('catalog-shape');
  if (list.length !== SKILL_COUNT) return fail('catalog-count');
  const seen = new Set();
  const perClass = { warrior: 0, ranger: 0, mage: 0 };
  for (const item of list) {
    const v = validateSkill(item);
    if (!v.ok) return v;
    if (seen.has(v.skill.id)) return fail('catalog-duplicate');
    seen.add(v.skill.id);
    perClass[v.skill.classId] += 1;
  }
  for (const c of SKILL_CLASSES) if (perClass[c] !== SKILLS_PER_CLASS) return fail('catalog-class-count');
  // 직업별 tier 1~5 완비 + 해금 레벨 단조 + 계수/마나 상한 단조 경향(최종 tier가 최대 계수)
  for (const c of SKILL_CLASSES) {
    const rows = SKILLS.filter((s) => s.classId === c).sort((a, b) => a.tier - b.tier);
    for (let i = 0; i < rows.length; i += 1) {
      if (rows[i].tier !== i + 1) return fail('catalog-tier');
      if (i > 0 && rows[i].unlockLevel <= rows[i - 1].unlockLevel) return fail('catalog-unlock-order');
    }
    const maxCoeff = Math.max(...rows.map((s) => s.coefficient));
    if (rows[rows.length - 1].coefficient !== maxCoeff) return fail('catalog-final-coefficient');
  }
  return { ok: true, count: SKILL_COUNT, perClass };
}

export function getSkill(skillId) {
  if (typeof skillId !== 'string' || !BY_ID.has(skillId)) return fail('skill-unknown');
  return { ok: true, skill: BY_ID.get(skillId), prerequisite: prerequisiteOf(skillId) };
}

export function listSkills(classId) {
  if (classId === undefined) return { ok: true, skills: [...SKILLS] };
  if (!SKILL_CLASSES.includes(classId)) return fail('skill-class');
  return { ok: true, skills: SKILLS.filter((s) => s.classId === classId) };
}

// 랭크 반영 실효 수치. rank 1~5.
export function effectiveStats(skillId, rank) {
  if (typeof skillId !== 'string' || !BY_ID.has(skillId)) return fail('skill-unknown');
  if (!isInt(rank) || rank < 1 || rank > MAX_RANK) return fail('rank-range');
  const s = BY_ID.get(skillId);
  const steps = rank - 1;
  const coefficient = round3(s.coefficient + s.enhance.coefficientPerRank * steps);
  const manaCost = s.manaCost + s.enhance.manaPerRank * steps;
  const cooldownSec = round3(s.cooldownSec + s.enhance.cooldownPerRankSec * steps);
  if (coefficient > CAPS.coefficient || manaCost > CAPS.manaCost || cooldownSec < CAPS.minCooldownSec) {
    return fail('enhance-cap');
  }
  return {
    ok: true, skillId, rank, coefficient, manaCost, cooldownSec,
    castTimeSec: s.castTimeSec, rangeM: s.rangeM, radiusM: s.radiusM,
  };
}

function round3(v) { return Math.round(v * 1000) / 1000; }

// learned: { [skillId]: rank } 스냅샷 검증. 타 직업/미등록/범위 밖 랭크 거부.
function snapshotLearned(input, classId) {
  const learned = snapshot(input === undefined ? {} : input);
  if (learned === BAD || typeof learned !== 'object' || learned === null || Array.isArray(learned)) return null;
  for (const [id, rank] of Object.entries(learned)) {
    const s = BY_ID.get(id);
    if (!s || s.classId !== classId) return null;
    if (!isInt(rank) || rank < 1 || rank > MAX_RANK) return null;
    // 선행 폐쇄: 배운 스킬의 선행도 배워져 있어야 한다
    const pre = prerequisiteOf(id);
    if (pre && !(pre in learned)) return null;
  }
  return learned;
}

// 스킬 습득/강화 계획. 포인트 차감과 learned 갱신은 원자 저장 규격으로 반환한다.
export function planLearn(input) {
  const req = snapshot(input);
  if (req === BAD || typeof req !== 'object' || req === null || Array.isArray(req)) return fail('learn-shape');
  if (!SKILL_CLASSES.includes(req.classId)) return fail('skill-class');
  if (!isInt(req.level) || req.level < 1 || req.level > 99) return fail('learn-level');
  if (!isInt(req.skillPoints) || req.skillPoints < 0 || req.skillPoints > 999) return fail('learn-points');
  if (typeof req.skillId !== 'string' || !BY_ID.has(req.skillId)) return fail('skill-unknown');
  const s = BY_ID.get(req.skillId);
  if (s.classId !== req.classId) return fail('learn-other-class');
  const learned = snapshotLearned(req.learned, req.classId);
  if (!learned) return fail('learned-invalid');
  const currentRank = learned[req.skillId] || 0;
  if (currentRank >= MAX_RANK) return fail('learn-max-rank');
  if (req.level < s.unlockLevel) return fail('learn-level-gate');
  const pre = prerequisiteOf(req.skillId);
  if (pre && !(learned[pre] >= 1)) return fail('learn-prerequisite');
  const cost = currentRank === 0 ? s.pointCost : 1;
  if (req.skillPoints < cost) return fail('learn-points-insufficient');
  const nextRank = currentRank + 1;
  const stats = effectiveStats(req.skillId, nextRank);
  if (!stats.ok) return stats;
  return {
    ok: true,
    skillId: req.skillId,
    fromRank: currentRank,
    toRank: nextRank,
    cost,
    skillPointsAfter: req.skillPoints - cost,
    nextLearned: { ...learned, [req.skillId]: nextRank },
    stats,
    atomicSave: 'skillPoints+learned를 같은 저장본에 함께 기록',
  };
}

// 시전 계획: 마나·쿨타임 검사와 결정론 피해 계산. 실제 판정/지급은 본편 몫.
export function planCast(input) {
  const req = snapshot(input);
  if (req === BAD || typeof req !== 'object' || req === null || Array.isArray(req)) return fail('cast-shape');
  if (typeof req.skillId !== 'string' || !BY_ID.has(req.skillId)) return fail('skill-unknown');
  const stats = effectiveStats(req.skillId, req.rank);
  if (!stats.ok) return stats;
  if (!isInt(req.mana) || req.mana < 0 || req.mana > 99999) return fail('cast-mana');
  if (!isNum(req.cooldownRemainingSec) || req.cooldownRemainingSec < 0 || req.cooldownRemainingSec > CAPS.cooldownSec) {
    return fail('cast-cooldown');
  }
  if (!isNum(req.attack) || req.attack < 0 || req.attack > 1e7) return fail('cast-attack');
  if (req.cooldownRemainingSec > 0) return { ok: false, reason: 'cast-on-cooldown', retryAfterSec: req.cooldownRemainingSec };
  if (req.mana < stats.manaCost) return { ok: false, reason: 'cast-mana-insufficient', manaCost: stats.manaCost };
  const s = BY_ID.get(req.skillId);
  return {
    ok: true,
    skillId: req.skillId,
    rank: req.rank,
    manaCost: stats.manaCost,
    manaAfter: req.mana - stats.manaCost,
    cooldownSec: stats.cooldownSec,
    castTimeSec: stats.castTimeSec,
    rangeM: stats.rangeM,
    radiusM: stats.radiusM,
    coefficient: stats.coefficient,
    damage: Math.floor(req.attack * stats.coefficient),
    element: s.element,
    status: s.status,
    type: s.type,
  };
}

// 전체 초기화(리스펙) 계획: 배운 랭크 합산 포인트 반환. eventId 영수증 멱등.
export function planRespec(input) {
  const req = snapshot(input);
  if (req === BAD || typeof req !== 'object' || req === null || Array.isArray(req)) return fail('respec-shape');
  if (!SKILL_CLASSES.includes(req.classId)) return fail('skill-class');
  if (typeof req.eventId !== 'string' || !/^[A-Za-z0-9:_-]{4,64}$/.test(req.eventId)) return fail('respec-event');
  if ('receiptId' in req) return fail('respec-receipt-injected');
  const learned = snapshotLearned(req.learned, req.classId);
  if (!learned) return fail('learned-invalid');
  const receipts = snapshot(req.receipts === undefined ? [] : req.receipts);
  if (receipts === BAD || !Array.isArray(receipts) || receipts.length > 1000
    || receipts.some((r) => typeof r !== 'string')) return fail('respec-receipts');
  const receiptId = `skill_respec:${req.eventId}`;
  if (receipts.includes(receiptId)) {
    return { ok: true, duplicate: true, refundPoints: 0, receiptId, nextLearned: learned };
  }
  let refund = 0;
  for (const [id, rank] of Object.entries(learned)) {
    refund += BY_ID.get(id).pointCost + (rank - 1); // 첫 랭크 pointCost + 강화 랭크당 1
  }
  if (receipts.length >= 1000) return fail('save-capacity');
  return {
    ok: true,
    duplicate: false,
    refundPoints: refund,
    receiptId,
    nextLearned: {},
    atomicSave: '포인트 반환+learned 초기화+영수증을 같은 저장본에 함께 기록',
  };
}
