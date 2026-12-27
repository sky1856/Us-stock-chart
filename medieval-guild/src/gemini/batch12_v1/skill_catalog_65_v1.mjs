/**
 * Dark Salt — Batch 12
 * skill_catalog_65_v1.mjs
 *
 * 스킬 65종 정규 카탈로그 (10갈래 × 6종 = 60 + 공통 보조 오라 5종 = 65)
 * - 각 갈래: 기본/상점 3종(common 2 + uncommon 1) + 드랍 3종(rare + epic + legendary)
 * - 공통 보조 오라 5종: flame · frost · lightning · holy · venom (캐릭터 몸/발밑 전용, 무기 FX와 별도)
 * - 순수 ESM · 의존성 0 · import 0 · Object.freeze
 */

export const MODULE_VERSION = '1.0.0';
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

function buildCatalog() {
  const map = {};
  for (const [branchId, baseClass, skills] of BRANCH_SKILL_SPECS) {
    for (const [suffix, nameKo, rarity, source] of skills) {
      const id = `sk_${branchId}_${suffix}`;
      map[id] = Object.freeze({
        id,
        nameKo,
        category: 'branch',
        baseClass,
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
      nameKo,
      category: 'shared_aura',
      baseClass: null,
      branchId: null,
      rarity,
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

const FAIL = (error, detail = null) => Object.freeze({ ok: false, error, detail });

function isStrictString(v, maxLen = 96) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen && v.trim() === v;
}

export function getSkillById(skillId) {
  if (!isStrictString(skillId)) return FAIL('INVALID_SKILL_ID');
  if (!Object.prototype.hasOwnProperty.call(SKILL_CATALOG, skillId)) return FAIL('UNKNOWN_SKILL_ID', skillId);
  return Object.freeze({ ok: true, skill: Object.freeze({ ...SKILL_CATALOG[skillId] }) });
}

export function listSkillsByBranch(branchId) {
  if (!isStrictString(branchId)) return FAIL('INVALID_BRANCH_ID');
  const skills = ALL_SKILL_IDS
    .map((id) => SKILL_CATALOG[id])
    .filter((s) => s.category === 'branch' && s.branchId === branchId)
    .map((s) => Object.freeze({ ...s }));
  if (skills.length === 0) return FAIL('UNKNOWN_BRANCH_ID', branchId);
  return Object.freeze({ ok: true, branchId, skills: Object.freeze(skills) });
}

export function listSharedAuras() {
  const auras = ALL_SKILL_IDS
    .map((id) => SKILL_CATALOG[id])
    .filter((s) => s.category === 'shared_aura')
    .map((s) => Object.freeze({ ...s }));
  return Object.freeze({ ok: true, auras: Object.freeze(auras) });
}
