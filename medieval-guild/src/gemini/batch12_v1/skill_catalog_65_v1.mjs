/**
 * Dark Salt — Batch 12
 * skill_catalog_65_v1.mjs
 *
 * 스킬 65종 정규 카탈로그 (10갈래 × 6종 = 60 + 공통 보조 오라 5종 = 65)
 * - 각 갈래: 기본/상점 3종(common 2 + uncommon 1) + 드랍 3종(rare + epic + legendary)
 * - 공통 보조 오라 5종: flame · frost · lightning · holy · venom (캐릭터 몸/발밑 전용, 무기 FX와 별도)
 *   오라 5종 모두 source='drop' (상점 판매 아님)
 * - 등급 정본은 common/uncommon/rare/epic/legendary 5종뿐이다.
 *   mythic 등급은 정본에 없다 (SKILL_RARITIES에 mythic 없음 — 다른 모듈이
 *   mythic 풀을 조회하면 빈 풀/미지 등급으로 fail-closed 된다).
 * - CT-03/CT-04 관련 명칭(nameKo)은 초안이며 아직 확정 정본이 아니다.
 *   각 스킬의 nameStatus='draft_unconfirmed' / nameCanon=false 로 명시한다.
 *   id와 종수(65)는 그대로 유지한다.
 * - 순수 ESM · 외부 의존성 0 · Object.freeze. 직업 매핑 정본은
 *   job_promotion_tree_v1.mjs 에서 import 한다 (v1.3.0, 아래 참조).
 * - 호스트 경계 직업 매핑 (v1.3.0, 닷 8124306156 P1-1): 호스트 정본
 *   직업 id 는 warrior/ranger/mage/rogue, 모듈 내부 id 는
 *   warrior/archer/mage/rogue 다. ranger↔archer 단일 매핑 정본은
 *   job_promotion_tree_v1.mjs(HOST_CLASS_TO_MODULE_CLASS 등) 하나뿐이며
 *   여기서 재노출한다. 카탈로그 항목은 baseClass(모듈형 archer)와
 *   hostBaseClass/hostClassId(호스트형 ranger)를 함께 실어, 구매/드랍/
 *   매도/창고/학습 어느 경계에서도 호스트가 변환표 없이 왕복한다.
 *   갈래 id 'ranger' 와 스킬 id sk_ranger_* 는 그대로다.
 * - 단일 canonical item 계약 (v1.2.0): 65종 전부에 카탈로그가 정본
 *   itemId/kind/skillId/baseClass(=classId)/branchId/rarity를 제공한다.
 *   갈래 스킬책 kind='skill_book', itemId='skill_book:<skillId>';
 *   공통 오라책 kind='aura_book', itemId='aura_book:<skillId>'.
 *   상점 구매·드랍·매도·창고는 이 itemId/kind만 사용해야 하며,
 *   등급만 있는 일반책(book_common/book_uncommon)은 스킬이 정해지지
 *   않은 선택권(kind='skill_book_choice')으로 별도 구분한다.
 *   정본 export: SKILL_ITEM_CATALOG(skillId→item), SKILL_ITEMS,
 *   SKILL_ITEM_BY_ITEM_ID(itemId→item), ALL_SKILL_ITEM_IDS,
 *   SKILL_BOOK_CHOICE_CATALOG, SKILL_BOOK_CHOICE_BY_LEGACY_ITEM_ID,
 *   getSkillItem(skillId), getSkillItemByItemId(itemId),
 *   getSkillBookChoiceItem(itemId).
 */

import {
  HOST_BASE_CLASSES,
  HOST_CLASS_TO_MODULE_CLASS,
  MODULE_CLASS_TO_HOST_CLASS,
  CLASS_ID_MAPPING,
  normalizeModuleClassId,
  normalizeHostClassId,
  toModuleClassId,
  toHostClassId,
} from './job_promotion_tree_v1.mjs';

/** 호스트 경계 직업 매핑 정본 재노출 (정의는 job_promotion_tree_v1). */
export {
  HOST_BASE_CLASSES,
  HOST_CLASS_TO_MODULE_CLASS,
  MODULE_CLASS_TO_HOST_CLASS,
  CLASS_ID_MAPPING,
  normalizeModuleClassId,
  normalizeHostClassId,
  toModuleClassId,
  toHostClassId,
};

export const MODULE_ID = 'skill_catalog_65_v1';
export const MODULE_VERSION = '1.3.0';
export const TOTAL_SKILL_COUNT = 65;

const BRANCH_SKILL_SPECS = Object.freeze([
  ['shield_knight', 'warrior', [
    ['shield_bash', '방패 강타', 'common', 'shop'],
    ['iron_guard', '철벽 태세', 'common', 'shop'],
    ['taunting_slash', '도발 베기', 'uncommon', 'shop'],
    ['bastion_charge', '성벽 돌진', 'rare', 'drop'],
    ['aegis_reflect', '아이기스 반사', 'epic', 'drop'],
    ['citadel_judgment', '성채의 심판', 'legendary', 'drop'],
  ]],
  ['berserker', 'warrior', [
    ['heavy_cleave', '묵직한 내려베기', 'common', 'shop'],
    ['war_cry', '전장의 함성', 'common', 'shop'],
    ['whirlwind_arc', '선풍 회전베기', 'uncommon', 'shop'],
    ['blood_frenzy', '혈기 폭주', 'rare', 'drop'],
    ['earth_breaker', '대지 파쇄', 'epic', 'drop'],
    ['crimson_execution', '진홍의 처형', 'legendary', 'drop'],
  ]],
  ['lancer', 'warrior', [
    ['quick_thrust', '신속 찌르기', 'common', 'shop'],
    ['sweep_lance', '창끝 휩쓸기', 'common', 'shop'],
    ['vault_strike', '도약 관통', 'uncommon', 'shop'],
    ['impaling_charge', '관통 돌격', 'rare', 'drop'],
    ['dragon_spiral', '용린 나선창', 'epic', 'drop'],
    ['sky_piercer', '창천 꿰뚫기', 'legendary', 'drop'],
  ]],
  ['ranger', 'archer', [
    ['snap_shot', '속사', 'common', 'shop'],
    ['backstep_arrow', '후퇴 사격', 'common', 'shop'],
    ['twin_nock', '이중 시위', 'uncommon', 'shop'],
    ['hunter_mark', '사냥꾼의 표식', 'rare', 'drop'],
    ['gale_volley', '질풍 일제사격', 'epic', 'drop'],
    ['forest_tempest', '숲의 폭풍시', 'legendary', 'drop'],
  ]],
  ['marksman', 'archer', [
    ['aimed_shot', '조준 사격', 'common', 'shop'],
    ['armor_bolt', '철갑 화살', 'common', 'shop'],
    ['steady_breath', '호흡 가다듬기', 'uncommon', 'shop'],
    ['piercing_line', '관통 직선사', 'rare', 'drop'],
    ['siege_arrow', '공성 강시', 'epic', 'drop'],
    ['rail_snipe', '천벌 저격', 'legendary', 'drop'],
  ]],
  ['sage', 'mage', [
    ['arcane_dart', '비전 탄환', 'common', 'shop'],
    ['mana_ward', '마나 보호막', 'common', 'shop'],
    ['rune_pulse', '룬 파동', 'uncommon', 'shop'],
    ['tome_barrage', '마도서 연사', 'rare', 'drop'],
    ['seal_collapse', '봉인 붕괴', 'epic', 'drop'],
    ['grand_sigil', '대비전 인장', 'legendary', 'drop'],
  ]],
  ['archmage', 'mage', [
    ['star_bolt', '별빛 화살', 'common', 'shop'],
    ['orb_pulse', '보주 공명', 'common', 'shop'],
    ['astral_nova', '성계 파열', 'uncommon', 'shop'],
    ['ember_comet', '잿불 혜성', 'rare', 'drop'],
    ['void_vortex', '공허 소용돌이', 'epic', 'drop'],
    ['solar_cataclysm', '태양의 대재앙', 'legendary', 'drop'],
  ]],
  ['assassin', 'rogue', [
    ['quick_stab', '급소 찌르기', 'common', 'shop'],
    ['shadow_step', '그림자 보법', 'common', 'shop'],
    ['cross_fang', '교차 단검', 'uncommon', 'shop'],
    ['venom_edge', '맹독 날', 'rare', 'drop'],
    ['silent_flurry', '무음 난무', 'epic', 'drop'],
    ['night_reaper', '밤의 수확자', 'legendary', 'drop'],
  ]],
  ['blood_claw', 'rogue', [
    ['rend_claw', '찢는 발톱', 'common', 'shop'],
    ['feral_leap', '야성 도약', 'common', 'shop'],
    ['bleed_rake', '출혈 할퀴기', 'uncommon', 'shop'],
    ['scarlet_feast', '진홍의 포식', 'rare', 'drop'],
    ['savage_rip', '야수의 난도', 'epic', 'drop'],
    ['blood_eclipse', '혈월 광란', 'legendary', 'drop'],
  ]],
  ['blademaster', 'rogue', [
    ['twin_arc', '쌍인 호선', 'common', 'shop'],
    ['parry_spin', '회전 흘리기', 'common', 'shop'],
    ['crescent_rush', '초승달 쇄도', 'uncommon', 'shop'],
    ['blade_cyclone', '칼날 회오리', 'rare', 'drop'],
    ['phantom_dance', '환영 검무', 'epic', 'drop'],
    ['eclipse_waltz', '식월의 춤', 'legendary', 'drop'],
  ]],
]);

const SHARED_AURA_SPECS = Object.freeze([
  ['aura_flame', '화염 보조 오라', 'rare', 'flame', '#FF6D1A'],
  ['aura_frost', '서리 보조 오라', 'rare', 'frost', '#38BDF8'],
  ['aura_lightning', '뇌전 보조 오라', 'epic', 'lightning', '#FACC15'],
  ['aura_holy', '신성 보조 오라', 'epic', 'holy', '#F5C542'],
  ['aura_venom', '독기 보조 오라', 'legendary', 'venom', '#22C55E'],
]);

/**
 * 다른 모듈이 참조할 정본 목록.
 * - BASE_CLASSES: 기본 직업 4종
 * - BRANCH_IDS: 갈래 10종 (카탈로그 등장 순서)
 * - BRANCH_BASE_CLASS: 갈래 -> 기본 직업
 * - BASE_CLASS_BRANCHES: 기본 직업 -> 갈래 목록
 * - SKILL_RARITIES: 등급 정본 5종. mythic은 정본에 없으므로 포함하지 않는다.
 * - SKILL_SOURCES: 획득 경로 정본 (shop/drop). 오라는 drop이다.
 */
export const BASE_CLASSES = Object.freeze(
  [...new Set(BRANCH_SKILL_SPECS.map(([, baseClass]) => baseClass))],
);
export const BRANCH_IDS = Object.freeze(BRANCH_SKILL_SPECS.map(([branchId]) => branchId));
export const BRANCH_BASE_CLASS = Object.freeze(
  Object.fromEntries(BRANCH_SKILL_SPECS.map(([branchId, baseClass]) => [branchId, baseClass])),
);
export const BASE_CLASS_BRANCHES = Object.freeze(
  Object.fromEntries(
    BASE_CLASSES.map((baseClass) => [
      baseClass,
      Object.freeze(
        BRANCH_SKILL_SPECS.filter(([, bc]) => bc === baseClass).map(([branchId]) => branchId),
      ),
    ]),
  ),
);
/** 갈래 -> 호스트형 직업 id (ranger/marksman 갈래는 'ranger'). */
export const HOST_BRANCH_BASE_CLASS = Object.freeze(
  Object.fromEntries(
    BRANCH_SKILL_SPECS.map(([branchId, baseClass]) => [
      branchId,
      MODULE_CLASS_TO_HOST_CLASS[baseClass],
    ]),
  ),
);
/** 호스트형 직업 id -> 갈래 목록 (ranger -> [ranger, marksman]). */
export const HOST_BASE_CLASS_BRANCHES = Object.freeze(
  Object.fromEntries(
    HOST_BASE_CLASSES.map((hostClass) => [
      hostClass,
      BASE_CLASS_BRANCHES[HOST_CLASS_TO_MODULE_CLASS[hostClass]],
    ]),
  ),
);
export const SKILL_RARITIES = Object.freeze(['common', 'uncommon', 'rare', 'epic', 'legendary']);
export const SKILL_SOURCES = Object.freeze(['shop', 'drop']);
export const SKILL_CATEGORIES = Object.freeze(['branch', 'shared_aura']);

/** canonical item kind 정본: 갈래 스킬책 / 공통 오라책. */
export const SKILL_ITEM_KINDS = Object.freeze(['skill_book', 'aura_book']);
export const SKILL_BOOK_KIND = 'skill_book';
export const AURA_BOOK_KIND = 'aura_book';
/** 스킬 미지정 등급 선택권 kind (65종 canonical item이 아니다). */
export const SKILL_BOOK_CHOICE_KIND = 'skill_book_choice';

/** mythic 등급 정본 없음 명시 (조회 시 미지 등급/빈 풀로 fail-closed). */
export const MYTHIC_RARITY_CANON = Object.freeze({
  rarity: 'mythic',
  inCanon: false,
  status: 'no_canon',
});

/** CT-03/CT-04 명칭은 초안 미확정. id/종수는 유지하고 명칭만 미확정으로 표시한다. */
export const SKILL_NAME_STATUS = 'draft_unconfirmed';
export const SKILL_NAME_CANON = Object.freeze({
  nameStatus: SKILL_NAME_STATUS,
  nameCanon: false,
  reference: 'CT-03/CT-04',
  note: 'nameKo values are draft and not yet confirmed canon; ids and count are unchanged',
});

function buildCatalog() {
  const map = {};
  for (const [branchId, baseClass, skills] of BRANCH_SKILL_SPECS) {
    for (const [suffix, nameKo, rarity, source] of skills) {
      const id = `sk_${branchId}_${suffix}`;
      map[id] = Object.freeze({
        id,
        skillId: id,
        itemId: `${SKILL_BOOK_KIND}:${id}`,
        kind: SKILL_BOOK_KIND,
        nameKo,
        nameStatus: SKILL_NAME_STATUS,
        nameCanon: false,
        category: 'branch',
        baseClass,
        moduleBaseClass: baseClass,
        hostBaseClass: MODULE_CLASS_TO_HOST_CLASS[baseClass],
        hostClassId: MODULE_CLASS_TO_HOST_CLASS[baseClass],
        branchId,
        rarity,
        source,
        sharedAllClasses: false,
        fxLayer: 'weapon_and_cast',
        maxLevel: rarity === 'legendary' ? 5 : 10,
      });
    }
  }
  for (const [id, nameKo, rarity, element, colorHex] of SHARED_AURA_SPECS) {
    map[id] = Object.freeze({
      id,
      skillId: id,
      itemId: `${AURA_BOOK_KIND}:${id}`,
      kind: AURA_BOOK_KIND,
      nameKo,
      nameStatus: SKILL_NAME_STATUS,
      nameCanon: false,
      category: 'shared_aura',
      baseClass: null,
      moduleBaseClass: null,
      hostBaseClass: null,
      hostClassId: null,
      branchId: null,
      rarity,
      // 오라 획득 경로는 drop으로 명시한다 (shop 아님).
      source: 'drop',
      element,
      colorHex,
      sharedAllClasses: true,
      fxLayer: 'character_body_feet_only',
      separateFromWeaponFx: true,
      maxLevel: 5,
    });
  }
  return Object.freeze(map);
}

export const SKILL_CATALOG = buildCatalog();
export const ALL_SKILL_IDS = Object.freeze(Object.keys(SKILL_CATALOG));
export const BRANCH_SKILL_IDS = Object.freeze(
  ALL_SKILL_IDS.filter((id) => SKILL_CATALOG[id].category === 'branch'),
);
export const SHARED_AURA_SKILL_IDS = Object.freeze(
  ALL_SKILL_IDS.filter((id) => SKILL_CATALOG[id].category === 'shared_aura'),
);

/**
 * 단일 canonical item 계약의 정본.
 * item = { itemId, kind, skillId, baseClass, classId(=baseClass),
 *          branchId, rarity, category, source, nameKo, sharedAllClasses }
 * - 갈래 60종: kind='skill_book', itemId='skill_book:<skillId>'
 * - 오라 5종:  kind='aura_book',  itemId='aura_book:<skillId>',
 *   baseClass/classId/branchId=null, sharedAllClasses=true
 * itemId는 65종 전부 유일하며 skillId·직업·갈래·등급을 잃지 않는다.
 * 상점/드랍/매도/창고는 자체 itemId를 만들지 말고 이 정본을 쓴다.
 */
function buildSkillItem(skill) {
  return Object.freeze({
    itemId: skill.itemId,
    kind: skill.kind,
    skillId: skill.id,
    baseClass: skill.baseClass,
    classId: skill.baseClass,
    moduleBaseClass: skill.baseClass,
    hostBaseClass: skill.hostBaseClass,
    hostClassId: skill.hostClassId,
    branchId: skill.branchId,
    rarity: skill.rarity,
    category: skill.category,
    source: skill.source,
    nameKo: skill.nameKo,
    sharedAllClasses: skill.sharedAllClasses,
  });
}

/** skillId → canonical item (65종). */
export const SKILL_ITEM_CATALOG = Object.freeze(
  Object.fromEntries(ALL_SKILL_IDS.map((id) => [id, buildSkillItem(SKILL_CATALOG[id])])),
);
/** canonical item 65종 배열 (카탈로그 순서). */
export const SKILL_ITEMS = Object.freeze(ALL_SKILL_IDS.map((id) => SKILL_ITEM_CATALOG[id]));
/** itemId → canonical item (65종). 창고 등록 정본으로 쓴다. */
export const SKILL_ITEM_BY_ITEM_ID = Object.freeze(
  Object.fromEntries(SKILL_ITEMS.map((item) => [item.itemId, item])),
);
export const ALL_SKILL_ITEM_IDS = Object.freeze(SKILL_ITEMS.map((item) => item.itemId));

/**
 * 등급만 있는 일반책 = 스킬 미지정 선택권. 65종 canonical item이 아니며
 * kind='skill_book_choice'로 명시 구분한다. skillId/baseClass/branchId는
 * null이고 requiresSkillSelection=true다. 선택이 확정되면 해당 스킬의
 * canonical item(skill_book:<skillId>)으로 교체되어야 한다.
 * legacyItemId(book_common/book_uncommon)는 입력 호환용 별칭일 뿐이다.
 */
function buildChoiceItem(rarity, legacyItemId) {
  return Object.freeze({
    itemId: `${SKILL_BOOK_CHOICE_KIND}:${rarity}`,
    kind: SKILL_BOOK_CHOICE_KIND,
    skillId: null,
    baseClass: null,
    classId: null,
    moduleBaseClass: null,
    hostBaseClass: null,
    hostClassId: null,
    branchId: null,
    rarity,
    category: SKILL_BOOK_CHOICE_KIND,
    source: 'shop',
    legacyItemId,
    requiresSkillSelection: true,
    sharedAllClasses: false,
  });
}

/** canonical 선택권 itemId → 선택권 item (common/uncommon). */
export const SKILL_BOOK_CHOICE_CATALOG = Object.freeze(
  Object.fromEntries(
    [['common', 'book_common'], ['uncommon', 'book_uncommon']]
      .map(([rarity, legacyItemId]) => {
        const item = buildChoiceItem(rarity, legacyItemId);
        return [item.itemId, item];
      }),
  ),
);
/** legacy itemId(book_common/book_uncommon) → 선택권 item. 입력 호환용. */
export const SKILL_BOOK_CHOICE_BY_LEGACY_ITEM_ID = Object.freeze(
  Object.fromEntries(
    Object.values(SKILL_BOOK_CHOICE_CATALOG).map((item) => [item.legacyItemId, item]),
  ),
);

const FAIL = (error, detail = null) => Object.freeze({ ok: false, error, detail });

/**
 * Hostile 입력 방어: 문자열 강제 변환(toString/valueOf/Symbol.toPrimitive)을
 * 절대 호출하지 않는다. 진짜 primitive string만 통과하므로 toString 객체,
 * String 객체, Proxy, Symbol, BigInt 등은 모두 fail-closed 된다.
 */
function isStrictString(v, maxLen = 96) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen && v.trim() === v;
}

export function getSkillById(skillId) {
  try {
    if (!isStrictString(skillId)) return FAIL('INVALID_SKILL_ID');
    if (!Object.prototype.hasOwnProperty.call(SKILL_CATALOG, skillId)) {
      return FAIL('UNKNOWN_SKILL_ID', skillId);
    }
    return Object.freeze({ ok: true, skill: Object.freeze({ ...SKILL_CATALOG[skillId] }) });
  } catch {
    return FAIL('INVALID_SKILL_ID');
  }
}

/** skillId → canonical item. hostile/미지 입력은 fail-closed. */
export function getSkillItem(skillId) {
  try {
    if (!isStrictString(skillId)) return FAIL('INVALID_SKILL_ID');
    if (!Object.prototype.hasOwnProperty.call(SKILL_ITEM_CATALOG, skillId)) {
      return FAIL('UNKNOWN_SKILL_ID', skillId);
    }
    return Object.freeze({ ok: true, item: Object.freeze({ ...SKILL_ITEM_CATALOG[skillId] }) });
  } catch {
    return FAIL('INVALID_SKILL_ID');
  }
}

/** canonical itemId → canonical item. skillId를 넣으면 미지 itemId로 거부한다. */
export function getSkillItemByItemId(itemId) {
  try {
    if (!isStrictString(itemId)) return FAIL('INVALID_ITEM_ID');
    if (!Object.prototype.hasOwnProperty.call(SKILL_ITEM_BY_ITEM_ID, itemId)) {
      return FAIL('UNKNOWN_ITEM_ID', itemId);
    }
    return Object.freeze({ ok: true, item: Object.freeze({ ...SKILL_ITEM_BY_ITEM_ID[itemId] }) });
  } catch {
    return FAIL('INVALID_ITEM_ID');
  }
}

/** 선택권 조회: canonical(skill_book_choice:<rarity>)과 legacy(book_*) 모두 허용. */
export function getSkillBookChoiceItem(itemId) {
  try {
    if (!isStrictString(itemId)) return FAIL('INVALID_ITEM_ID');
    const item = Object.prototype.hasOwnProperty.call(SKILL_BOOK_CHOICE_CATALOG, itemId)
      ? SKILL_BOOK_CHOICE_CATALOG[itemId]
      : Object.prototype.hasOwnProperty.call(SKILL_BOOK_CHOICE_BY_LEGACY_ITEM_ID, itemId)
        ? SKILL_BOOK_CHOICE_BY_LEGACY_ITEM_ID[itemId]
        : null;
    if (!item) return FAIL('UNKNOWN_ITEM_ID', itemId);
    return Object.freeze({ ok: true, item: Object.freeze({ ...item }) });
  } catch {
    return FAIL('INVALID_ITEM_ID');
  }
}

export function listSkillsByBranch(branchId) {
  try {
    if (!isStrictString(branchId)) return FAIL('INVALID_BRANCH_ID');
    if (!BRANCH_IDS.includes(branchId)) return FAIL('UNKNOWN_BRANCH_ID', branchId);
    const skills = ALL_SKILL_IDS
      .map((id) => SKILL_CATALOG[id])
      .filter((s) => s.category === 'branch' && s.branchId === branchId)
      .map((s) => Object.freeze({ ...s }));
    if (skills.length === 0) return FAIL('UNKNOWN_BRANCH_ID', branchId);
    return Object.freeze({ ok: true, branchId, skills: Object.freeze(skills) });
  } catch {
    return FAIL('INVALID_BRANCH_ID');
  }
}

export function listSharedAuras() {
  const auras = ALL_SKILL_IDS
    .map((id) => SKILL_CATALOG[id])
    .filter((s) => s.category === 'shared_aura')
    .map((s) => Object.freeze({ ...s }));
  return Object.freeze({ ok: true, auras: Object.freeze(auras) });
}

const EMPTY_IDS = Object.freeze([]);
const POOL_QUERY_KEYS = Object.freeze(['source', 'branchId', 'baseClass', 'rarity', 'category']);

function poolFail(error, detail = null, query = null) {
  return Object.freeze({
    ok: false,
    error,
    detail,
    query,
    skillIds: EMPTY_IDS,
    pool: EMPTY_IDS,
    skills: EMPTY_IDS,
    count: 0,
  });
}

/**
 * 실제 skillId 풀 조회.
 *
 * listDropPool({ source, branchId, rarity, category })
 * - source: 생략 시 'drop'. 'shop'/'drop'만 허용 (SKILL_SOURCES 정본).
 * - branchId: 생략 시 전체(갈래+오라), 갈래 id면 해당 갈래만,
 *   null이면 공통 오라만 (오라는 branchId=null, source='drop').
 * - rarity: 생략 시 전체 등급. SKILL_RARITIES 정본만 허용하므로
 *   mythic은 UNKNOWN_RARITY + 빈 풀로 fail-closed 된다 (정본 없음).
 * - category: 생략 시 전체, 'branch'/'shared_aura'만 허용.
 * - baseClass: 생략 시 전체. 호스트형 'ranger' 와 모듈형 'archer' 를
 *   모두 받아 단일 매핑으로 정규화한다 (오라는 baseClass=null 이라
 *   직업 필터 시 제외된다).
 * - 빈 풀(조건 조합에 맞는 스킬 없음)은 ok:false + EMPTY_POOL +
 *   skillIds/pool/skills 빈 배열 + count 0 으로 명시한다.
 * - hostile 입력(toString 객체, Proxy, getter, Symbol 키, 알 수 없는 키,
 *   비-plain 객체 등)은 강제 변환 없이 fail-closed 된다.
 *
 * 성공 시 { ok:true, query, skillIds, pool(=skillIds), skills, count }.
 */
export function listDropPool(input = {}) {
  try {
    if (input === undefined) input = {};
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      return poolFail('INVALID_POOL_QUERY');
    }
    // plain 객체(또는 null-prototype)만 허용. Proxy trap이 던지면 catch로 fail-closed.
    const proto = Object.getPrototypeOf(input);
    if (proto !== Object.prototype && proto !== null) return poolFail('INVALID_POOL_QUERY');

    const keys = Reflect.ownKeys(input);
    const fields = {};
    for (const key of keys) {
      if (typeof key !== 'string' || !POOL_QUERY_KEYS.includes(key)) {
        return poolFail('INVALID_POOL_QUERY');
      }
      // getter를 호출하지 않는다: enumerable data descriptor의 value만 읽는다.
      const descriptor = Object.getOwnPropertyDescriptor(input, key);
      if (!descriptor || !('value' in descriptor) || descriptor.enumerable !== true) {
        return poolFail('INVALID_POOL_QUERY');
      }
      fields[key] = descriptor.value;
    }
    // Proxy 일관성 검사: 키 목록이 바뀌거나 get이 descriptor 값과 다르면
    // (또는 get trap이 던지면) fail-closed. 투명 Proxy는 plain 객체와
    // 구별 불가능하므로 그 경우에만 동일하게 취급된다.
    const keysAgain = Reflect.ownKeys(input);
    if (keysAgain.length !== keys.length || keysAgain.some((k, i) => k !== keys[i])) {
      return poolFail('INVALID_POOL_QUERY');
    }
    for (const key of keys) {
      if (input[key] !== fields[key] || input[key] !== fields[key]) {
        return poolFail('INVALID_POOL_QUERY');
      }
    }

    const source = fields.source === undefined ? 'drop' : fields.source;
    if (!isStrictString(source)) return poolFail('INVALID_SOURCE');
    if (!SKILL_SOURCES.includes(source)) return poolFail('UNKNOWN_SOURCE', source);

    const hasBranch = fields.branchId !== undefined;
    const branchId = hasBranch ? fields.branchId : null;
    if (hasBranch && branchId !== null) {
      if (!isStrictString(branchId)) return poolFail('INVALID_BRANCH_ID');
      if (!BRANCH_IDS.includes(branchId)) return poolFail('UNKNOWN_BRANCH_ID', branchId);
    }

    let baseClass = null;
    if (fields.baseClass !== undefined) {
      if (!isStrictString(fields.baseClass)) return poolFail('INVALID_BASE_CLASS');
      baseClass = normalizeModuleClassId(fields.baseClass);
      if (baseClass === null) return poolFail('UNKNOWN_BASE_CLASS', fields.baseClass);
    }

    const rarity = fields.rarity === undefined ? null : fields.rarity;
    if (rarity !== null) {
      if (!isStrictString(rarity)) return poolFail('INVALID_RARITY');
      if (!SKILL_RARITIES.includes(rarity)) return poolFail('UNKNOWN_RARITY', rarity);
    }

    const category = fields.category === undefined ? null : fields.category;
    if (category !== null) {
      if (!isStrictString(category)) return poolFail('INVALID_CATEGORY');
      if (!SKILL_CATEGORIES.includes(category)) return poolFail('UNKNOWN_CATEGORY', category);
    }

    const query = Object.freeze({
      source,
      branchId: hasBranch ? branchId : null,
      branchFilter: !hasBranch ? 'any' : branchId === null ? 'shared_aura' : 'branch',
      baseClass,
      moduleBaseClass: baseClass,
      hostBaseClass: baseClass === null ? null : MODULE_CLASS_TO_HOST_CLASS[baseClass],
      rarity,
      category,
    });

    const skills = ALL_SKILL_IDS
      .map((id) => SKILL_CATALOG[id])
      .filter((s) => s.source === source)
      .filter((s) => !hasBranch || s.branchId === branchId)
      .filter((s) => baseClass === null || s.baseClass === baseClass)
      .filter((s) => rarity === null || s.rarity === rarity)
      .filter((s) => category === null || s.category === category)
      .map((s) => Object.freeze({ ...s }));

    if (skills.length === 0) return poolFail('EMPTY_POOL', null, query);

    const skillIds = Object.freeze(skills.map((s) => s.id));
    return Object.freeze({
      ok: true,
      query,
      skillIds,
      pool: skillIds,
      skills: Object.freeze(skills),
      count: skillIds.length,
    });
  } catch {
    return poolFail('INVALID_POOL_QUERY');
  }
}
