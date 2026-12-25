// class_advancement.js — 직업 전직/각성 규칙 (MUSE, 디아블로 블록 A)
// warrior/mage/rogue/ranger: Lv.5 1차 전직(2분기 중 1개 선택, 재선택 불가),
// Lv.10 최종 각성(분기별 고유 패시브 강화 + 궁극기 해금).
//
// 순수 결정론 함수만: 브라우저 전역 접근 없음, 난수 자체를 쓰지 않음(RNG 불필요),
// 상태 저장 없음. 입력 state는 절대 변경하지 않는다(성공 시 새 객체, 실패 시 원본 그대로 반환).
// 오염 입력(NaN/Infinity/음수/소수 레벨/잘못된 직업·분기/위조된 각성 등)은 예외 없이
// { ok:false, reason } 으로 거부하고 상태를 바꾸지 않는다(원자성).
// state 형태: { classId, level, branchId?, awakened?, ...기타 필드는 그대로 보존 }
//   - branchId: null/undefined = 미전직. 전직 후에는 해당 직업의 분기 id.
//   - awakened: boolean. true이면 branchId와 level>=10 이 반드시 함께여야 한다.
//   - 기타 필드(예: 소수 은화 잔액)는 반올림/내림/0 취급 없이 값 그대로 보존한다.
//
// 공개판(레거시) 저장 호환 (닷 보완, PR #1 댓글 7838774545):
//   - 공개판 직업 ID ash_knight/flame_mage/shadow_assassin 는
//     LEGACY_CLASS_ID_MAP 으로 warrior/mage/rogue 에 명시 매핑된다.
//     기존 저장을 그대로 넘겨도 전직/각성/상태 조회가 열리며(내부 정규화),
//     전직·각성 결과 state의 classId는 정규 ID로 기록되고 원래 ID는
//     legacyClassId 에 보존된다. skills/skillIds/cooldowns 등 기존 필드는
//     삭제·변환 없이 그대로 보존된다(기존 스킬 유지).
//   - ranger(궁수)는 공개판에 없던 신규 직업이라 기존 저장에는 해금 정보가
//     없다. 해금 경로는 RANGER_UNLOCK 참조: 본편이 해금 조건 달성 시
//     unlockRanger(state) 로 rangerUnlocked 플래그를 저장해야 선택 가능하고,
//     플래그가 없는 기존 저장은 잠금 상태다. 이미 ranger 인 캐릭터는
//     보유 자체가 해금 증거이므로 그대로 전직 가능하다(소급 잠금 없음).
//   - hp 보너스는 maxHp 에 누적 가산하지 않는다. computeMaxHp/recomputeMaxHp
//     가 보너스 적용 전 baseMaxHp 에서 매번 1회만 계산하므로 장비 교체·
//     재로드(JSON 왕복) 후에도 중복 적용되지 않는다.

export const ADVANCEMENT_LEVEL = 5;
export const AWAKENING_LEVEL = 10;

export const ADVANCEMENT_REASONS = Object.freeze({
  INVALID_STATE: 'invalid_state',
  UNKNOWN_CLASS: 'unknown_class',
  INVALID_LEVEL: 'invalid_level',
  LEVEL_TOO_LOW: 'level_too_low',
  UNKNOWN_BRANCH: 'unknown_branch',
  BRANCH_CLASS_MISMATCH: 'branch_class_mismatch',
  ALREADY_ADVANCED: 'already_advanced',
  NOT_ADVANCED: 'not_advanced',
  ALREADY_AWAKENED: 'already_awakened',
  INCONSISTENT_STATE: 'inconsistent_state',
  INVALID_STATS: 'invalid_stats',
  CLASS_LOCKED: 'class_locked',
});

// 공개판(레거시) 직업 ID -> 정규 직업 ID 명시 매핑. 이 표에 없는 ID는
// 정규 ID가 아닌 한 unknown_class 로 거부한다(추측 매핑 없음).
export const LEGACY_CLASS_ID_MAP = Object.freeze({
  ash_knight: 'warrior',
  flame_mage: 'mage',
  shadow_assassin: 'rogue',
});

// 공개판 직업의 기존 스킬 ID(hero_classes 공개판 기준). 매핑 후에도 기존
// 스킬은 이 ID 그대로 유효하며, 변환 과정에서 삭제·교체하지 않는다.
export const LEGACY_CLASS_SKILLS = Object.freeze({
  ash_knight: Object.freeze(['knight_slash', 'knight_shield', 'knight_charge', 'knight_judgement']),
  flame_mage: Object.freeze(['mage_firebolt', 'mage_nova', 'mage_wall', 'mage_meteor']),
  shadow_assassin: Object.freeze(['shadow_stab', 'shadow_step', 'shadow_fan', 'shadow_execute']),
});

// ranger 해금 경로 확정: 신규 직업이라 기존 저장에는 해금 플래그가 없으므로
// 기본값은 잠금. 본편이 해금 조건(예: 궁수 해금 퀘스트/업적 완료)을 달성한
// 시점에 unlockRanger(state) 를 호출해 아래 플래그를 저장에 남기는 것이
// 유일한 해금 경로다. unlockedClasses 배열에 'ranger' 가 있어도 해금으로 본다.
export const RANGER_UNLOCK = Object.freeze({
  classId: 'ranger',
  flag: 'rangerUnlocked',
  unlockedClassesField: 'unlockedClasses',
  defaultUnlocked: false,
  condition: 'save.rangerUnlocked === true || save.unlockedClasses includes "ranger"',
});

const freezeDeep = (value) => {
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) freezeDeep(value[key]);
    Object.freeze(value);
  }
  return value;
};

// 분기 정의: passive(전직 패시브), statBonuses(전직 보너스),
// awakening(각성 명칭/강화 패시브/추가 보너스), ultimate(각성 시 해금되는 궁극기).
const branch = (id, name, passive, statBonuses, awakening, ultimate) => ({
  id, name, passive, statBonuses, awakening, ultimate,
});
const passive = (id, name, description, effects) => ({ id, name, description, effects });
const ultimate = (id, name, mana, cooldown, coef, range, kind, description) => ({
  id, name, mana, cooldown, coef, range, kind, description,
});

export const CLASS_ADVANCEMENTS = freezeDeep([
  {
    id: 'warrior',
    name: '전사',
    role: 'melee_tank',
    passive: passive('warrior_resolve', '전사의 결의',
      '체력이 낮을수록 받는 피해가 줄어든다.', { damageTakenPct: -0.08 }),
    advancement: { minLevel: ADVANCEMENT_LEVEL, branchCount: 2, reselectable: false },
    awakening: { minLevel: AWAKENING_LEVEL, requiresBranch: true },
    branches: [
      branch('berserker', '광전사',
        passive('blood_frenzy', '피의 광란',
          '잃은 체력에 비례해 공격력이 오른다(최대 +25%).', { atkPctPerMissingHp: 0.25 }),
        { hp: 40, atk: 6, def: 0, speed: 1, crit: 0.03 },
        {
          id: 'berserker_awakening', title: '피의 군주',
          passive: passive('undying_frenzy', '불멸의 광란',
            '치명상을 입어도 1회 체력 1로 버티고 공격력이 크게 오른다.',
            { atkPctPerMissingHp: 0.4, surviveFatalOnce: 1 }),
          statBonuses: { hp: 80, atk: 10, def: 2, speed: 1, crit: 0.05 },
        },
        ultimate('crimson_cyclone', '진홍 회오리', 45, 26, 3.6, 3, 'melee',
          '주변 모든 적을 베어 넘기고 입힌 피해의 일부를 흡수한다.')),
      branch('guardian', '수호자',
        passive('aegis_stance', '방벽 태세',
          '방패를 든 동안 받는 피해가 줄고 아군 대신 맞을 확률이 생긴다.',
          { damageTakenPct: -0.15, guardAllyChance: 0.25 }),
        { hp: 70, atk: 2, def: 7, speed: 0, crit: 0 },
        {
          id: 'guardian_awakening', title: '불멸의 성벽',
          passive: passive('living_fortress', '살아있는 요새',
            '받는 피해가 크게 줄고, 체력이 낮을 때 방어력이 두 배가 된다.',
            { damageTakenPct: -0.25, lowHpDefMultiplier: 2 }),
          statBonuses: { hp: 120, atk: 4, def: 12, speed: 0, crit: 0.02 },
        },
        ultimate('judgement_wall', '심판의 벽', 50, 30, 2.8, 4, 'melee',
          '거대한 방벽을 세워 전방을 쓸어버리고 아군 전체에 보호막을 씌운다.')),
    ],
  },
  {
    id: 'mage',
    name: '마법사',
    role: 'ranged_magic',
    passive: passive('arcane_flow', '비전 흐름',
      '마나 재생이 빨라지고 주문 시전 속도가 오른다.', { mpRegenPct: 0.2, castSpeedPct: 0.1 }),
    advancement: { minLevel: ADVANCEMENT_LEVEL, branchCount: 2, reselectable: false },
    awakening: { minLevel: AWAKENING_LEVEL, requiresBranch: true },
    branches: [
      branch('pyromancer', '화염술사',
        passive('ember_heart', '잔불 심장',
          '화염 피해가 오르고 화상 지속시간이 길어진다.', { fireDamagePct: 0.2, burnDurationPct: 0.5 }),
        { hp: 10, atk: 8, def: 0, speed: 0, crit: 0.04 },
        {
          id: 'pyromancer_awakening', title: '심연의 태양',
          passive: passive('solar_core', '태양 핵',
            '화염 주문이 폭발을 일으켜 주변 적에게도 피해를 준다.',
            { fireDamagePct: 0.35, fireSplashPct: 0.4 }),
          statBonuses: { hp: 30, atk: 14, def: 2, speed: 1, crit: 0.06 },
        },
        ultimate('abyss_meteor', '심연 유성', 65, 30, 4.4, 9, 'magic',
          '심연의 불덩이를 떨어뜨려 넓은 범위를 불태운다.')),
      branch('frostweaver', '서리술사',
        passive('frost_veil', '서리 장막',
          '냉기 피해가 오르고 적의 이동 속도를 늦춘다.', { frostDamagePct: 0.18, slowPct: 0.25 }),
        { hp: 25, atk: 6, def: 3, speed: 0, crit: 0.02 },
        {
          id: 'frostweaver_awakening', title: '영원의 겨울',
          passive: passive('absolute_zero', '절대영도',
            '냉기 주문이 적을 얼릴 확률이 생기고 얼어붙은 적은 추가 피해를 받는다.',
            { frostDamagePct: 0.3, freezeChance: 0.2, frozenBonusDamagePct: 0.3 }),
          statBonuses: { hp: 50, atk: 11, def: 5, speed: 1, crit: 0.04 },
        },
        ultimate('eternal_winter', '영원한 겨울', 60, 30, 3.9, 8, 'magic',
          '전장을 얼려 모든 적을 둔화시키고 큰 냉기 피해를 준다.')),
    ],
  },
  {
    id: 'rogue',
    name: '도적',
    role: 'melee_burst',
    passive: passive('shadow_step_passive', '그림자 발걸음',
      '이동 속도와 회피율이 오른다.', { speedPct: 0.1, evasionPct: 0.08 }),
    advancement: { minLevel: ADVANCEMENT_LEVEL, branchCount: 2, reselectable: false },
    awakening: { minLevel: AWAKENING_LEVEL, requiresBranch: true },
    branches: [
      branch('assassin', '암살자',
        passive('vital_point', '급소 간파',
          '치명타 확률과 치명타 피해가 오른다.', { critChance: 0.08, critDamagePct: 0.35 }),
        { hp: 15, atk: 7, def: 0, speed: 2, crit: 0.08 },
        {
          id: 'assassin_awakening', title: '무음의 사신',
          passive: passive('death_sentence', '사형 선고',
            '체력이 낮은 적에게 주는 피해가 크게 오르고 처치 시 은신이 발동한다.',
            { executeDamagePct: 0.5, stealthOnKill: 1 }),
          statBonuses: { hp: 35, atk: 12, def: 2, speed: 3, crit: 0.1 },
        },
        ultimate('thousand_cuts', '천 번의 칼날', 50, 28, 4.1, 2, 'melee',
          '눈에 보이지 않는 속도로 단일 대상을 난도질한다.')),
      branch('trickster', '기만자',
        passive('venom_trick', '독과 속임수',
          '공격에 독이 묻고 적의 명중률이 떨어진다.', { poisonDamagePct: 0.15, enemyAccuracyPct: -0.12 }),
        { hp: 30, atk: 5, def: 2, speed: 2, crit: 0.04 },
        {
          id: 'trickster_awakening', title: '환영의 지배자',
          passive: passive('mirror_legion', '거울 군단',
            '환영 분신이 함께 공격하고 본체는 피해를 나눠 받는다.',
            { cloneDamagePct: 0.4, damageSharedPct: 0.3 }),
          statBonuses: { hp: 55, atk: 9, def: 4, speed: 3, crit: 0.06 },
        },
        ultimate('phantom_feast', '환영의 연회', 55, 30, 3.7, 5, 'melee',
          '분신들이 일제히 덤벼들어 범위 내 적을 독과 칼날로 덮는다.')),
    ],
  },
  {
    id: 'ranger',
    name: '레인저',
    role: 'ranged_physical',
    passive: passive('keen_eye', '예리한 눈',
      '사거리와 명중률이 오른다.', { rangePct: 0.15, accuracyPct: 0.1 }),
    advancement: { minLevel: ADVANCEMENT_LEVEL, branchCount: 2, reselectable: false },
    awakening: { minLevel: AWAKENING_LEVEL, requiresBranch: true },
    branches: [
      branch('sharpshooter', '명사수',
        passive('deadeye', '명중의 눈',
          '거리가 멀수록 피해와 치명타 확률이 오른다.', { damagePerRangePct: 0.04, critChance: 0.05 }),
        { hp: 15, atk: 7, def: 0, speed: 1, crit: 0.06 },
        {
          id: 'sharpshooter_awakening', title: '하늘의 심판자',
          passive: passive('piercing_sky', '하늘을 꿰뚫는 화살',
            '화살이 적을 관통하고 치명타 시 폭발한다.', { pierce: 1, critExplosionPct: 0.5 }),
          statBonuses: { hp: 35, atk: 13, def: 2, speed: 2, crit: 0.08 },
        },
        ultimate('starfall_arrow', '별똥별 화살', 50, 28, 4.2, 12, 'ranged',
          '하늘에서 떨어지는 한 발로 가장 먼 적까지 꿰뚫는다.')),
      branch('beastmaster', '야수조련사',
        passive('wild_bond', '야생의 유대',
          '동반 야수의 공격력과 체력이 오르고 함께 표적을 노린다.',
          { companionAtkPct: 0.25, companionHpPct: 0.25 }),
        { hp: 40, atk: 5, def: 3, speed: 1, crit: 0.03 },
        {
          id: 'beastmaster_awakening', title: '야생의 군주',
          passive: passive('alpha_howl', '우두머리의 포효',
            '야수가 각성해 광역 공격을 하고 본체와 피해를 나눈다.',
            { companionAtkPct: 0.45, companionSplashPct: 0.35, damageSharedPct: 0.2 }),
          statBonuses: { hp: 75, atk: 9, def: 5, speed: 2, crit: 0.05 },
        },
        ultimate('stampede', '대이동', 55, 30, 3.8, 7, 'ranged',
          '야수 무리를 불러 전방을 짓밟으며 지나간다.')),
    ],
  },
]);

const CLASS_BY_ID = new Map(CLASS_ADVANCEMENTS.map((c) => [c.id, c]));
const BRANCH_OWNER = new Map();
for (const c of CLASS_ADVANCEMENTS) {
  for (const b of c.branches) BRANCH_OWNER.set(b.id, c.id);
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const hasPollutedKey = (obj) => ['__proto__', 'constructor', 'prototype']
  .some((k) => Object.prototype.hasOwnProperty.call(obj, k));
const isValidLevel = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 1;

export function listClassIds() {
  return CLASS_ADVANCEMENTS.map((c) => c.id);
}

export function getClassAdvancement(classId) {
  const canonical = normalizeClassId(classId);
  return (canonical && CLASS_BY_ID.get(canonical)) || null;
}

export function getBranch(classId, branchId) {
  const cls = getClassAdvancement(classId);
  if (!cls || typeof branchId !== 'string') return null;
  return cls.branches.find((b) => b.id === branchId) || null;
}

export function listBranches(classId) {
  const cls = getClassAdvancement(classId);
  return cls ? cls.branches.slice() : [];
}

// 직업 ID 정규화: 정규 ID는 그대로, 레거시 ID는 매핑표대로, 그 외는 null.
export function normalizeClassId(classId) {
  if (typeof classId !== 'string') return null;
  if (CLASS_BY_ID.has(classId)) return classId;
  return Object.prototype.hasOwnProperty.call(LEGACY_CLASS_ID_MAP, classId)
    ? LEGACY_CLASS_ID_MAP[classId] : null;
}

export function isLegacyClassId(classId) {
  return typeof classId === 'string'
    && Object.prototype.hasOwnProperty.call(LEGACY_CLASS_ID_MAP, classId);
}

// 레거시/정규 어느 쪽 ID를 줘도 그 직업의 기존(공개판) 스킬 ID 목록 반환.
// ranger 처럼 레거시 대응이 없으면 빈 배열. 반환값은 복사본이라 오염 불가.
export function legacySkillIdsFor(classId) {
  const canonical = normalizeClassId(classId);
  if (!canonical) return [];
  const legacyId = Object.keys(LEGACY_CLASS_ID_MAP)
    .find((k) => LEGACY_CLASS_ID_MAP[k] === canonical);
  return legacyId ? LEGACY_CLASS_SKILLS[legacyId].slice() : [];
}

// 기존 저장 마이그레이션: classId만 정규 ID로 바꾸고 legacyClassId 에 원본을
// 남긴다. skills/skillIds/cooldowns/은화 등 나머지 필드는 값·참조 그대로 보존.
// 이미 정규 ID면 입력 그대로(migrated:false), 알 수 없는 ID면 거부+무변경.
// 멱등: 마이그레이션 결과를 다시 넣어도 같은 상태가 된다.
export function migrateLegacyClassState(state) {
  if (!isPlainObject(state) || hasPollutedKey(state)) {
    return { ok: false, reason: ADVANCEMENT_REASONS.INVALID_STATE, state };
  }
  const canonical = normalizeClassId(state.classId);
  if (!canonical) {
    return { ok: false, reason: ADVANCEMENT_REASONS.UNKNOWN_CLASS, state };
  }
  if (canonical === state.classId) {
    return { ok: true, migrated: false, fromClassId: state.classId, toClassId: canonical, state };
  }
  const next = {
    ...state,
    classId: canonical,
    legacyClassId: typeof state.legacyClassId === 'string' ? state.legacyClassId : state.classId,
  };
  return { ok: true, migrated: true, fromClassId: state.classId, toClassId: canonical, state: next };
}

// 직업 선택 가능 여부. warrior/mage/rogue(레거시 포함)는 항상 해금,
// ranger 는 RANGER_UNLOCK 플래그가 저장에 있을 때만 해금(기존 저장=잠금).
// save가 없거나 오염됐으면 ranger 잠금으로 본다(안전 기본값).
export function isClassUnlocked(save, classId) {
  const canonical = normalizeClassId(classId);
  if (!canonical) return false;
  if (canonical !== RANGER_UNLOCK.classId) return true;
  if (!isPlainObject(save) || hasPollutedKey(save)) return false;
  if (save[RANGER_UNLOCK.flag] === true) return true;
  const list = save[RANGER_UNLOCK.unlockedClassesField];
  return Array.isArray(list) && list.includes(RANGER_UNLOCK.classId);
}

export function listUnlockedClassIds(save) {
  return listClassIds().filter((id) => isClassUnlocked(save, id));
}

// 신규 캐릭터 직업 선택 검증. 잠긴 ranger 선택은 class_locked 로 거부.
export function validateClassSelection(save, classId) {
  const canonical = normalizeClassId(classId);
  if (!canonical) return { ok: false, reason: ADVANCEMENT_REASONS.UNKNOWN_CLASS };
  if (!isClassUnlocked(save, canonical)) {
    return { ok: false, reason: ADVANCEMENT_REASONS.CLASS_LOCKED, classId: canonical, unlock: RANGER_UNLOCK };
  }
  return { ok: true, classId: canonical };
}

// ranger 해금 플래그를 저장에 남기는 유일한 경로(순수 함수, 입력 무변경).
// 이미 해금 상태면 입력 그대로 반환(멱등). 해금 조건 달성 판정 자체는 본편 몫.
export function unlockRanger(state) {
  if (!isPlainObject(state) || hasPollutedKey(state)) {
    return { ok: false, reason: ADVANCEMENT_REASONS.INVALID_STATE, state };
  }
  if (isClassUnlocked(state, RANGER_UNLOCK.classId)) {
    return { ok: true, unlocked: false, alreadyUnlocked: true, state };
  }
  const prev = Array.isArray(state[RANGER_UNLOCK.unlockedClassesField])
    ? state[RANGER_UNLOCK.unlockedClassesField] : [];
  const next = {
    ...state,
    [RANGER_UNLOCK.flag]: true,
    [RANGER_UNLOCK.unlockedClassesField]: [...prev, RANGER_UNLOCK.classId],
  };
  return { ok: true, unlocked: true, alreadyUnlocked: false, state: next };
}

// state 구조 검증. 통과 시 { ok:true, cls, branch|null, awakened } 반환.
// 레거시 classId도 정규화해서 통과시킨다(기존 저장 그대로 전직 가능).
function inspectState(state) {
  if (!isPlainObject(state) || hasPollutedKey(state)) {
    return { ok: false, reason: ADVANCEMENT_REASONS.INVALID_STATE };
  }
  const canonicalClassId = normalizeClassId(state.classId);
  if (!canonicalClassId) {
    return { ok: false, reason: ADVANCEMENT_REASONS.UNKNOWN_CLASS };
  }
  if (!isValidLevel(state.level)) {
    return { ok: false, reason: ADVANCEMENT_REASONS.INVALID_LEVEL };
  }
  const cls = CLASS_BY_ID.get(canonicalClassId);

  let branchDef = null;
  if (state.branchId !== undefined && state.branchId !== null) {
    if (typeof state.branchId !== 'string' || !BRANCH_OWNER.has(state.branchId)) {
      return { ok: false, reason: ADVANCEMENT_REASONS.UNKNOWN_BRANCH };
    }
    if (BRANCH_OWNER.get(state.branchId) !== canonicalClassId) {
      return { ok: false, reason: ADVANCEMENT_REASONS.BRANCH_CLASS_MISMATCH };
    }
    branchDef = cls.branches.find((b) => b.id === state.branchId);
    // 전직 상태인데 레벨이 전직 레벨 미만이면 위조/오염 상태로 거부.
    if (state.level < ADVANCEMENT_LEVEL) {
      return { ok: false, reason: ADVANCEMENT_REASONS.INCONSISTENT_STATE };
    }
  }

  let awakened = false;
  if (state.awakened !== undefined) {
    if (typeof state.awakened !== 'boolean') {
      return { ok: false, reason: ADVANCEMENT_REASONS.INVALID_STATE };
    }
    awakened = state.awakened;
  }
  if (awakened && (!branchDef || state.level < AWAKENING_LEVEL)) {
    return { ok: false, reason: ADVANCEMENT_REASONS.INCONSISTENT_STATE };
  }
  // 선택 필드 awakeningId가 있으면 실제 분기 각성과 일치해야 한다.
  if (state.awakeningId !== undefined && state.awakeningId !== null) {
    if (!awakened || !branchDef || state.awakeningId !== branchDef.awakening.id) {
      return { ok: false, reason: ADVANCEMENT_REASONS.INCONSISTENT_STATE };
    }
  }
  const legacyClassId = isLegacyClassId(state.classId) ? state.classId
    : (typeof state.legacyClassId === 'string' && isLegacyClassId(state.legacyClassId)
      ? state.legacyClassId : null);
  return { ok: true, cls, branch: branchDef, awakened, classId: canonicalClassId, legacyClassId };
}

// 전직 가능 여부만 검증(상태 변경 없음).
export function validateAdvancement(state, branchId) {
  const info = inspectState(state);
  if (!info.ok) return { ok: false, reason: info.reason };
  if (info.branch) return { ok: false, reason: ADVANCEMENT_REASONS.ALREADY_ADVANCED };
  if (state.level < ADVANCEMENT_LEVEL) {
    return { ok: false, reason: ADVANCEMENT_REASONS.LEVEL_TOO_LOW, requiredLevel: ADVANCEMENT_LEVEL };
  }
  if (typeof branchId !== 'string' || !BRANCH_OWNER.has(branchId)) {
    return { ok: false, reason: ADVANCEMENT_REASONS.UNKNOWN_BRANCH };
  }
  if (BRANCH_OWNER.get(branchId) !== info.classId) {
    return { ok: false, reason: ADVANCEMENT_REASONS.BRANCH_CLASS_MISMATCH };
  }
  return { ok: true, branch: getBranch(info.classId, branchId), classId: info.classId, legacyClassId: info.legacyClassId };
}

// 1차 전직. 성공: { ok:true, state:새 객체, branch, passive }.
// 실패: { ok:false, reason, state:원본 그대로 } — 중복 호출/분기 재선택도 여기서 차단.
export function advanceClass(state, branchId) {
  const check = validateAdvancement(state, branchId);
  if (!check.ok) return { ...check, state };
  const next = { ...state, classId: check.classId, branchId: check.branch.id, awakened: false };
  if (check.legacyClassId) next.legacyClassId = check.legacyClassId;
  delete next.awakeningId;
  return { ok: true, state: next, branch: check.branch, passive: check.branch.passive };
}

// 각성 가능 여부만 검증(상태 변경 없음).
export function validateAwakening(state) {
  const info = inspectState(state);
  if (!info.ok) return { ok: false, reason: info.reason };
  if (!info.branch) return { ok: false, reason: ADVANCEMENT_REASONS.NOT_ADVANCED };
  if (info.awakened) return { ok: false, reason: ADVANCEMENT_REASONS.ALREADY_AWAKENED };
  if (state.level < AWAKENING_LEVEL) {
    return { ok: false, reason: ADVANCEMENT_REASONS.LEVEL_TOO_LOW, requiredLevel: AWAKENING_LEVEL };
  }
  return { ok: true, branch: info.branch, awakening: info.branch.awakening, classId: info.classId, legacyClassId: info.legacyClassId };
}

// 최종 각성. 성공 시 궁극기 해금 정보를 함께 반환. 실패 시 원본 무변경.
export function awakenClass(state) {
  const check = validateAwakening(state);
  if (!check.ok) return { ...check, state };
  const next = { ...state, classId: check.classId, awakened: true, awakeningId: check.awakening.id };
  if (check.legacyClassId) next.legacyClassId = check.legacyClassId;
  return {
    ok: true,
    state: next,
    branch: check.branch,
    awakening: check.awakening,
    passive: check.awakening.passive,
    ultimate: check.branch.ultimate,
  };
}

// 현재 단계/가능 행동 요약. 오염 상태면 { ok:false, reason, stage:'invalid' }.
export function getAdvancementStatus(state) {
  const info = inspectState(state);
  if (!info.ok) return { ok: false, reason: info.reason, stage: 'invalid' };
  const stage = info.awakened ? 'awakened' : info.branch ? 'advanced' : 'base';
  return {
    ok: true,
    stage,
    classId: info.classId,
    legacyClassId: info.legacyClassId,
    level: state.level,
    branchId: info.branch ? info.branch.id : null,
    awakened: info.awakened,
    canAdvance: !info.branch && state.level >= ADVANCEMENT_LEVEL,
    canAwaken: !!info.branch && !info.awakened && state.level >= AWAKENING_LEVEL,
    availableBranches: !info.branch && state.level >= ADVANCEMENT_LEVEL
      ? info.cls.branches.map((b) => b.id) : [],
    levelsToAdvancement: info.branch ? 0 : Math.max(0, ADVANCEMENT_LEVEL - state.level),
    levelsToAwakening: info.awakened ? 0 : Math.max(0, AWAKENING_LEVEL - state.level),
    passive: passiveFor(state),
    ultimate: ultimateFor(state),
  };
}

// 현재 유효 패시브: 각성 > 분기 > 기본 직업 순. 오염 상태면 null.
export function passiveFor(state) {
  const info = inspectState(state);
  if (!info.ok) return null;
  if (info.awakened) return info.branch.awakening.passive;
  if (info.branch) return info.branch.passive;
  return info.cls.passive;
}

// 궁극기는 각성 후에만 해금. 그 전/오염 상태면 null.
export function ultimateFor(state) {
  const info = inspectState(state);
  if (!info.ok || !info.awakened) return null;
  return info.branch.ultimate;
}

const BONUS_KEYS = ['hp', 'atk', 'def', 'speed', 'crit'];

// 전직+각성 누적 스탯 보너스(새 객체 반환). 오염 상태면 null.
export function statBonusesFor(state) {
  const info = inspectState(state);
  if (!info.ok) return null;
  const out = { hp: 0, atk: 0, def: 0, speed: 0, crit: 0 };
  if (info.branch) {
    for (const k of BONUS_KEYS) out[k] += info.branch.statBonuses[k];
    if (info.awakened) {
      for (const k of BONUS_KEYS) out[k] += info.branch.awakening.statBonuses[k];
    }
  }
  return out;
}

// 기본 스탯에 보너스를 더한 새 객체. 입력 stats/state 무변경.
// stats 값이 NaN/Infinity/음수/비숫자면 { ok:false, reason:'invalid_stats' }로 거부(클램프 없음).
export function applyStatBonuses(stats, state) {
  if (!isPlainObject(stats) || hasPollutedKey(stats)) {
    return { ok: false, reason: ADVANCEMENT_REASONS.INVALID_STATS };
  }
  for (const k of BONUS_KEYS) {
    const v = stats[k];
    if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v) || v < 0)) {
      return { ok: false, reason: ADVANCEMENT_REASONS.INVALID_STATS };
    }
  }
  const bonuses = statBonusesFor(state);
  if (!bonuses) {
    const info = inspectState(state);
    return { ok: false, reason: info.ok ? ADVANCEMENT_REASONS.INVALID_STATE : info.reason };
  }
  const next = { ...stats };
  for (const k of BONUS_KEYS) {
    next[k] = Math.round(((stats[k] || 0) + bonuses[k]) * 10000) / 10000;
  }
  return { ok: true, stats: next, bonuses };
}

// --- maxHp 1회 반영 헬퍼 (닷 보완) ---
// 핵심 규칙: 전직/각성 hp 보너스는 저장된 maxHp 에 누적 가산하지 않고,
// 보너스 적용 전 baseMaxHp 에서 매번 새로 계산한다. 따라서 장비 교체나
// 재로드(JSON 저장/복원) 후 다시 계산해도 보너스가 중복 적용되지 않는다.
// 본편 통합 시에는 baseMaxHp(직업 기본+성장, 전직·장비 보너스 제외)를
// 저장에 따로 보관하고, 화면/전투용 maxHp 는 이 헬퍼 결과만 사용한다.
const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);

// computeMaxHp(baseMaxHp, state, equipmentHpBonus=0)
//   -> { ok:true, maxHp, baseMaxHp, advancementHpBonus, equipmentHpBonus }
// baseMaxHp 는 반드시 전직/장비 보너스 적용 전 값이어야 한다.
// 오염 입력(NaN/Infinity/음수 base/비숫자 장비 보너스/오염 state)은 거부.
export function computeMaxHp(baseMaxHp, state, equipmentHpBonus = 0) {
  if (!isFiniteNumber(baseMaxHp) || baseMaxHp <= 0
    || !isFiniteNumber(equipmentHpBonus)) {
    return { ok: false, reason: ADVANCEMENT_REASONS.INVALID_STATS };
  }
  const bonuses = statBonusesFor(state);
  if (!bonuses) {
    const info = inspectState(state);
    return { ok: false, reason: info.ok ? ADVANCEMENT_REASONS.INVALID_STATE : info.reason };
  }
  const maxHp = baseMaxHp + bonuses.hp + equipmentHpBonus;
  if (!Number.isFinite(maxHp) || maxHp <= 0) {
    return { ok: false, reason: ADVANCEMENT_REASONS.INVALID_STATS };
  }
  return {
    ok: true,
    maxHp,
    baseMaxHp,
    advancementHpBonus: bonuses.hp,
    equipmentHpBonus,
  };
}

// 저장 객체에서 maxHp 를 재계산한다. save.maxHp(이미 보너스가 반영됐을 수
// 있는 값)는 의도적으로 읽지 않는다 — 재로드 후 그 값을 base 로 재사용하면
// 보너스가 중복 적용되기 때문이다. baseMaxHp 가 없으면 maxHp 로 대체하지
// 않고 거부한다(본편이 base 를 명시 저장하도록 강제).
// 장비 보너스는 save.equipmentHpBonus 또는 save.equipment.hpBonus 에서 읽는다.
export function recomputeMaxHp(save) {
  if (!isPlainObject(save) || hasPollutedKey(save)) {
    return { ok: false, reason: ADVANCEMENT_REASONS.INVALID_STATE };
  }
  let equipmentHpBonus = 0;
  if (save.equipmentHpBonus !== undefined) {
    equipmentHpBonus = save.equipmentHpBonus;
  } else if (isPlainObject(save.equipment) && save.equipment.hpBonus !== undefined) {
    equipmentHpBonus = save.equipment.hpBonus;
  }
  return computeMaxHp(save.baseMaxHp, save, equipmentHpBonus);
}

export default {
  LEGACY_CLASS_ID_MAP,
  LEGACY_CLASS_SKILLS,
  RANGER_UNLOCK,
  normalizeClassId,
  isLegacyClassId,
  legacySkillIdsFor,
  migrateLegacyClassState,
  isClassUnlocked,
  listUnlockedClassIds,
  validateClassSelection,
  unlockRanger,
  computeMaxHp,
  recomputeMaxHp,
  ADVANCEMENT_LEVEL,
  AWAKENING_LEVEL,
  ADVANCEMENT_REASONS,
  CLASS_ADVANCEMENTS,
  listClassIds,
  getClassAdvancement,
  getBranch,
  listBranches,
  validateAdvancement,
  advanceClass,
  validateAwakening,
  awakenClass,
  getAdvancementStatus,
  passiveFor,
  ultimateFor,
  statBonusesFor,
  applyStatBonuses,
};
