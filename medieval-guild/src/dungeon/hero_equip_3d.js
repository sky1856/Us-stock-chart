// hero_equip_3d.js — 《다크 솔트》 가방 3D 영웅 장비 리졸버 v2
//
// PR #222 v1(나무토막 마네킹용 원시 파츠·십자 막대기 오라)을 v2에서 전면 교체했다.
//  · 이 모듈은 순수 데이터·리졸버만 담는다 (THREE · DOM · Math.random · 타이머 없음 · 결정론).
//  · 실제 렌더는 equip_viewer_3d.js 가 맡는다:
//      - 몸체: 실제 3D 영웅 (hero3d_v43.js createHero3D · 23관절 스켈레톤 · 5소켓 프리셋)
//      - 무기 엣지 화염·오라: darkchoco_vfx_v46.js 자체 셰이더 (createFlameCore · createAuraEffect)
//  · 이 모듈이 하는 일:
//      1) 가방 장비(무기·투구·갑옷·장갑·반지·장화) → hero3d setEquip 입력(weaponKind·armorGrade·helmKind·legendary)
//      2) 속성(flame/frost/arcane/shadow/holy) → v4.6 화염 프리셋(inferno/soul/cursed/holy) · 오라 element 매핑
//      3) 전설/속성 트리거 강도·에셋 소켓(무기 화염 부착 소켓·스케일) 계산
//
// 좌표계: 영웅 정면 +Z · 발바닥 y=0 (hero3d_v43 · darkchoco_vfx_v46 동일 규약).

export const HERO_EQUIP_3D_SOURCE = 'hero_equip_3d';
export const HERO_EQUIP_3D_VERSION = '2.0.0';

/* ════════════════════════════════════════════════════════════════════
 *  1. 소켓 / 스타일 정의 (기존 세이브·QA 호환)
 * ════════════════════════════════════════════════════════════════════ */

export const SOCKET_IDS = Object.freeze(['head', 'shoulderL', 'shoulderR', 'torso', 'back', 'handR', 'handL']);

export const SOCKET_LABEL_KO = Object.freeze({
  head: '머리', shoulderL: '왼어깨', shoulderR: '오른어깨', torso: '몸통', back: '등', handR: '오른손', handL: '왼손',
});

// hero3d_v43.js 23관절 리그의 관절 이름 / 5소켓 이름과 1:1 대응.
export const SOCKET_ATTACH = Object.freeze({
  head: Object.freeze({ joint: 'Head', socket: 'HelmetSocket' }),
  shoulderL: Object.freeze({ joint: 'L_Shoulder', socket: 'L_PauldronSocket' }),
  shoulderR: Object.freeze({ joint: 'R_Shoulder', socket: 'R_PauldronSocket' }),
  torso: Object.freeze({ joint: 'Chest', socket: null }),
  back: Object.freeze({ joint: 'Chest', socket: null }),
  handR: Object.freeze({ joint: 'R_Hand', socket: 'R_SwordSocket' }),
  handL: Object.freeze({ joint: 'L_Hand', socket: 'L_ShieldSocket' }),
});

export const HEAD_STYLES = Object.freeze([
  Object.freeze({ id: 'cap', nameKo: '기본 캡', nameEn: 'IRON CAP' }),
  Object.freeze({ id: 'horned', nameKo: '뿔 투구', nameEn: 'HORNED HELM' }),
  Object.freeze({ id: 'feathered', nameKo: '깃털 투구', nameEn: 'FEATHERED HAT' }),
  Object.freeze({ id: 'crown', nameKo: '왕관 투구', nameEn: 'CROWN HELM' }),
  Object.freeze({ id: 'visor', nameKo: '풀페이스 바이저', nameEn: 'FULL VISOR' }),
]);

export const SHOULDER_STYLES = Object.freeze([
  Object.freeze({ id: 'none', nameKo: '없음', nameEn: 'NONE' }),
  Object.freeze({ id: 'leather_pad', nameKo: '가죽 패드', nameEn: 'LEATHER PAD' }),
  Object.freeze({ id: 'spiked', nameKo: '스파이크 견갑', nameEn: 'SPIKED PAULDRON' }),
  Object.freeze({ id: 'winged', nameKo: '날개 견갑', nameEn: 'WINGED PAULDRON' }),
  Object.freeze({ id: 'foldron', nameKo: '중갑 폴드론', nameEn: 'HEAVY FOLDRON' }),
]);

export const TORSO_STYLES = Object.freeze([
  Object.freeze({ id: 'robe', nameKo: '천 로브', nameEn: 'CLOTH ROBE' }),
  Object.freeze({ id: 'leather_vest', nameKo: '가죽 조끼', nameEn: 'LEATHER VEST' }),
  Object.freeze({ id: 'chainmail', nameKo: '체인 메일', nameEn: 'CHAINMAIL' }),
  Object.freeze({ id: 'plate', nameKo: '판금 흉갑', nameEn: 'PLATE CUIRASS' }),
  Object.freeze({ id: 'paladin', nameKo: '성기사 흉갑', nameEn: 'PALADIN CUIRASS' }),
]);

export const BACK_STYLES = Object.freeze([
  Object.freeze({ id: 'none', nameKo: '없음', nameEn: 'NONE' }),
  Object.freeze({ id: 'short_cloak', nameKo: '짧은 망토', nameEn: 'SHORT CLOAK' }),
  Object.freeze({ id: 'lord_cloak', nameKo: '긴 군주 망토', nameEn: 'LORD CLOAK' }),
  Object.freeze({ id: 'feather_shawl', nameKo: '깃털 숄 망토', nameEn: 'FEATHER SHAWL' }),
]);

export const HAND_STYLES = Object.freeze([
  Object.freeze({ id: 'sword', nameKo: '검', nameEn: 'SWORD', kind: 'weapon', weaponKind: 'sword' }),
  Object.freeze({ id: 'axe', nameKo: '도끼', nameEn: 'AXE', kind: 'weapon', weaponKind: 'axe' }),
  Object.freeze({ id: 'greatsword', nameKo: '대검', nameEn: 'GREATSWORD', kind: 'weapon', weaponKind: 'greatsword' }),
  Object.freeze({ id: 'dagger', nameKo: '단검', nameEn: 'DAGGER', kind: 'weapon', weaponKind: 'daggers' }),
  Object.freeze({ id: 'bow', nameKo: '활', nameEn: 'BOW', kind: 'weapon', weaponKind: 'bow' }),
  Object.freeze({ id: 'staff', nameKo: '지팡이', nameEn: 'STAFF', kind: 'weapon', weaponKind: 'staff' }),
  Object.freeze({ id: 'wand', nameKo: '완드', nameEn: 'WAND', kind: 'weapon', weaponKind: 'staff' }),
  Object.freeze({ id: 'shield', nameKo: '방패', nameEn: 'SHIELD', kind: 'shield', weaponKind: null }),
]);

const ALLOWED_STYLES = Object.freeze({
  head: Object.freeze(HEAD_STYLES.map((s) => s.id)),
  shoulderL: Object.freeze(SHOULDER_STYLES.map((s) => s.id)),
  shoulderR: Object.freeze(SHOULDER_STYLES.map((s) => s.id)),
  torso: Object.freeze(TORSO_STYLES.map((s) => s.id)),
  back: Object.freeze(BACK_STYLES.map((s) => s.id)),
  handR: Object.freeze(HAND_STYLES.map((s) => s.id)),
  handL: Object.freeze(HAND_STYLES.map((s) => s.id)),
});
export const ALLOWED_STYLES_FOR_TEST = ALLOWED_STYLES;

const STYLE_META = {
  head: Object.fromEntries(HEAD_STYLES.map((s) => [s.id, s])),
  shoulder: Object.fromEntries(SHOULDER_STYLES.map((s) => [s.id, s])),
  torso: Object.fromEntries(TORSO_STYLES.map((s) => [s.id, s])),
  back: Object.fromEntries(BACK_STYLES.map((s) => [s.id, s])),
  hand: Object.fromEntries(HAND_STYLES.map((s) => [s.id, s])),
};

/* ════════════════════════════════════════════════════════════════════
 *  2. 등급 5단계 · 속성 5종 → v4.6 화염·오라 매핑
 * ════════════════════════════════════════════════════════════════════ */

export const RARITY_IDS = Object.freeze(['common', 'uncommon', 'rare', 'epic', 'legendary']);
export const RARITY_LABEL_KO = Object.freeze({
  common: '일반', uncommon: '고급', rare: '희귀', epic: '영웅', legendary: '전설',
});
export const RARITY_TIER = Object.freeze({ common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 });

const RARITY_ALIASES = Object.freeze({
  common: 'common', normal: 'common', 일반: 'common',
  uncommon: 'uncommon', magic: 'uncommon', fine: 'uncommon', 고급: 'uncommon',
  rare: 'rare', 희귀: 'rare',
  epic: 'epic', hero: 'epic', heroic: 'epic', 영웅: 'epic',
  legendary: 'legendary', legend: 'legendary', relic: 'legendary', set: 'legendary', 전설: 'legendary',
});

// 속성 5종 — v4.6 오라 AURA_ELEMENTS 5종과 1:1.
export const ELEMENT_IDS = Object.freeze(['flame', 'frost', 'arcane', 'shadow', 'holy']);
export const ELEMENT_LABEL_KO = Object.freeze({
  flame: '화염', frost: '냉기', arcane: '번개', shadow: '암흑', holy: '신성',
});

const ELEMENT_ALIASES = Object.freeze({
  flame: 'flame', fire: 'flame', inferno: 'flame', 화염: 'flame', 불: 'flame',
  frost: 'frost', ice: 'frost', cold: 'frost', soul: 'frost', 냉기: 'frost', 서리: 'frost',
  arcane: 'arcane', lightning: 'arcane', storm: 'arcane', thunder: 'arcane', cursed: 'arcane', 번개: 'arcane', 비전: 'arcane',
  shadow: 'shadow', dark: 'shadow', void: 'shadow', 암흑: 'shadow', 그림자: 'shadow',
  holy: 'holy', light: 'holy', divine: 'holy', 신성: 'holy', 성스러움: 'holy',
});

// 속성 → v4.6 자체 화염 색 프리셋(FLAME_COLOR_PRESETS 4종) · 오라 element(5종).
export const ELEMENT_VFX = Object.freeze({
  flame: Object.freeze({ flamePreset: 'inferno', auraElement: 'flame' }),
  frost: Object.freeze({ flamePreset: 'soul', auraElement: 'frost' }),
  arcane: Object.freeze({ flamePreset: 'cursed', auraElement: 'arcane' }),
  shadow: Object.freeze({ flamePreset: 'cursed', auraElement: 'shadow' }),
  holy: Object.freeze({ flamePreset: 'holy', auraElement: 'holy' }),
});
// 전설이지만 속성이 없을 때: 무기 화염은 지옥불, 오라는 성스러움(황금) 기본값.
export const LEGENDARY_DEFAULT_FLAME_PRESET = 'inferno';
export const LEGENDARY_DEFAULT_AURA_ELEMENT = 'holy';

/* ════════════════════════════════════════════════════════════════════
 *  3. 기존 장비 팩 → 속성/등급/스타일 매핑 (v1 데이터 그대로)
 * ════════════════════════════════════════════════════════════════════ */

const packItem = (id, nameKo, source, rarity, element, pieces) => Object.freeze({
  id, nameKo, source, rarity, element: element || null,
  pieces: Object.freeze(pieces.map(([socket, style]) => Object.freeze({ socket, style }))),
});

const PACK_ROWS = [
  // ── items_3d_weapons_pack3.js (MM1) ──
  packItem('abyss_greatsword', '심연 대검', 'weapons_pack3', 'legendary', 'flame', [['handR', 'greatsword']]),
  packItem('warden_halberd', '수호자 할버드', 'weapons_pack3', 'rare', null, [['handR', 'axe']]),
  packItem('gale_longbow', '질풍 장궁', 'weapons_pack3', 'legendary', null, [['handR', 'bow']]),
  packItem('siege_crossbow', '공성 석궁', 'weapons_pack3', 'rare', null, [['handR', 'bow']]),
  packItem('rune_staff_azgorath', '아즈고라스 룬 스태프', 'weapons_pack3', 'legendary', 'arcane', [['handR', 'staff']]),
  packItem('twin_daggers_umbra', '그림자 쌍단검', 'weapons_pack3', 'legendary', 'shadow', [['handR', 'dagger'], ['handL', 'dagger']]),
  packItem('oath_warhammer', '맹세의 전투망치', 'weapons_pack3', 'rare', null, [['handR', 'axe']]),
  packItem('starfall_wand', '별똥 마법봉', 'weapons_pack3', 'rare', 'arcane', [['handR', 'wand']]),

  // ── items_3d_armor_pack3.js (MM2) ──
  packItem('mm2_azgorath_plate_chest', '아즈고라스 판금 흉갑', 'armor_pack3', 'legendary', 'flame', [['torso', 'paladin']]),
  packItem('mm2_abyss_knight_helm', '심연 기사 투구', 'armor_pack3', 'epic', 'shadow', [['head', 'visor']]),
  packItem('mm2_silver_chainmail', '은사슬 갑옷', 'armor_pack3', 'rare', null, [['torso', 'chainmail']]),
  packItem('mm2_chain_coif', '사슬 두건', 'armor_pack3', 'rare', null, [['head', 'cap']]),
  packItem('mm2_shadow_leather_armor', '그림자 가죽 갑옷', 'armor_pack3', 'epic', 'shadow', [['torso', 'leather_vest']]),
  packItem('mm2_night_raven_cloak', '밤까마귀 망토', 'armor_pack3', 'epic', 'shadow', [['back', 'feather_shawl']]),
  packItem('mm2_arcane_robe', '비술 로브', 'armor_pack3', 'legendary', 'arcane', [['torso', 'robe']]),
  packItem('mm2_rune_cloak', '룬 망토', 'armor_pack3', 'legendary', 'arcane', [['back', 'lord_cloak']]),

  // ── offhand_pack4_v43.js (NN2) ──
  packItem('nn2_azgorath_war_shield', '아즈고라스 전쟁 방패', 'offhand_pack4', 'legendary', 'flame', [['handL', 'shield']]),
  packItem('nn2_bulwark_of_abyss', '심연의 방벽', 'offhand_pack4', 'epic', 'shadow', [['handL', 'shield']]),
  packItem('nn2_dawn_paladin_shield', '새벽 성기사 방패', 'offhand_pack4', 'legendary', null, [['handL', 'shield']]),
  packItem('nn2_salt_oath_shield', '소금 맹세 방패', 'offhand_pack4', 'epic', null, [['handL', 'shield']]),
  packItem('nn2_frost_arrow_quiver', '서리 화살통', 'offhand_pack4', 'epic', 'frost', [['back', 'feather_shawl']]),
  packItem('nn2_thornwood_quiver', '가시나무 화살통', 'offhand_pack4', 'rare', null, [['back', 'short_cloak']]),
  packItem('nn2_arcane_orb', '아케인 오브', 'offhand_pack4', 'legendary', 'arcane', [['handL', 'wand']]),
  packItem('nn2_grimoire_of_salt', '소금의 마도서', 'offhand_pack4', 'epic', null, [['handL', 'wand']]),

  // ── equipment_3d_v43_catalog.js (KK3) ──
  packItem('azgorath_flamebrand', '아즈고라스 화염검', 'equipment_catalog', 'legendary', 'flame', [['handR', 'sword']]),
  packItem('oathkeeper_longsword', '맹세수호자 장검', 'equipment_catalog', 'legendary', null, [['handR', 'sword']]),
  packItem('abyss_knight_greatblade', '심연기사 대검', 'equipment_catalog', 'legendary', 'shadow', [['handR', 'greatsword']]),
  packItem('frostbite_rapier', '서리물림 레이피어', 'equipment_catalog', 'rare', 'frost', [['handR', 'sword']]),
  packItem('gilded_war_axe', '금장 전투도끼', 'equipment_catalog', 'rare', null, [['handR', 'axe']]),
  packItem('rune_carved_mace', '룬새김 철퇴', 'equipment_catalog', 'rare', null, [['handR', 'axe']]),
  packItem('dawnwall_tower_shield', '새벽벽 타워방패', 'equipment_catalog', 'legendary', null, [['handL', 'shield']]),
  packItem('abyss_mirror_shield', '심연거울 방패', 'equipment_catalog', 'legendary', 'shadow', [['handL', 'shield']]),
  packItem('knight_heater_shield', '기사 히터방패', 'equipment_catalog', 'rare', null, [['handL', 'shield']]),
  packItem('gilded_round_shield', '금장 원형방패', 'equipment_catalog', 'rare', null, [['handL', 'shield']]),
  packItem('crown_of_the_abyss', '심연의 왕관투구', 'equipment_catalog', 'legendary', 'shadow', [['head', 'crown']]),
  packItem('dawnlord_great_helm', '새벽군주 그레이트헬름', 'equipment_catalog', 'legendary', null, [['head', 'visor']]),
  packItem('horned_war_helm', '뿔 전투투구', 'equipment_catalog', 'rare', null, [['head', 'horned']]),
  packItem('hooded_shadow_cowl', '그림자 후드투구', 'equipment_catalog', 'rare', 'holy', [['head', 'cap']]),
  packItem('azgorath_flame_pauldrons', '아즈고라스 화염견갑', 'equipment_catalog', 'legendary', 'flame', [['shoulderL', 'spiked'], ['shoulderR', 'spiked']]),
  packItem('dawnlord_sun_pauldrons', '새벽군주 태양견갑', 'equipment_catalog', 'legendary', 'holy', [['shoulderL', 'winged'], ['shoulderR', 'winged']]),
  packItem('knight_plate_pauldrons', '기사 판금견갑', 'equipment_catalog', 'rare', null, [['shoulderL', 'foldron'], ['shoulderR', 'foldron']]),
  packItem('spiked_dark_pauldrons', '가시 암흑견갑', 'equipment_catalog', 'rare', null, [['shoulderL', 'spiked'], ['shoulderR', 'spiked']]),

  // ── rules.js DUNGEON_GEAR (본편 장착 슬롯: weapon / helmet / armor) ──
  packItem('dg_c_sword', '녹슨 철검', 'dungeon_gear', 'common', null, [['handR', 'sword']]),
  packItem('dg_r_ember', '잿불 장검', 'dungeon_gear', 'rare', 'flame', [['handR', 'sword']]),
  packItem('dg_r_axe', '핏빛 도끼', 'dungeon_gear', 'rare', null, [['handR', 'axe']]),
  packItem('dg_l_hellfire', '지옥불 파괴자', 'dungeon_gear', 'legendary', 'flame', [['handR', 'greatsword']]),
  packItem('dg_l_doom', '파멸의 절단자', 'dungeon_gear', 'legendary', 'shadow', [['handR', 'sword']]),
  packItem('dg_c_helm', '묘지 순찰 투구', 'dungeon_gear', 'common', null, [['head', 'cap']]),
  packItem('dg_r_helm', '지하묘지 수호 투구', 'dungeon_gear', 'rare', null, [['head', 'horned']]),
  packItem('dg_l_crown', '심연의 왕관 투구', 'dungeon_gear', 'legendary', 'shadow', [['head', 'crown']]),
  packItem('dg_c_mail', '낡은 사슬 갑옷', 'dungeon_gear', 'common', null, [['torso', 'chainmail']]),
  packItem('dg_r_plate', '그림자판 흉갑', 'dungeon_gear', 'rare', null, [['torso', 'plate']]),
  packItem('dg_l_cuirass', '불타는 심장 판금', 'dungeon_gear', 'legendary', 'flame', [['torso', 'paladin']]),
];

// rules.js 에 있으나 3D 외형 소켓이 없는 슬롯(gloves / ring / boots) — 명시적 제외.
export const KNOWN_NO_3D_SOCKET_GEAR = Object.freeze([
  'dg_c_gloves', 'dg_c_ring', 'dg_c_boots',
  'dg_r_pauldrons', 'dg_r_signet', 'dg_r_striders',
  'dg_l_grip', 'dg_l_signet', 'dg_l_treads',
]);

export const PACK_ITEM_LIST = Object.freeze(PACK_ROWS);
export const PACK_ITEM_MAP = Object.freeze(Object.fromEntries(PACK_ROWS.map((r) => [r.id, r])));

/* ════════════════════════════════════════════════════════════════════
 *  4. 정규화 · 매핑 API (순수)
 * ════════════════════════════════════════════════════════════════════ */

const POLLUTED = new Set(['__proto__', 'constructor', 'prototype']);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => isObj(o) && Object.prototype.hasOwnProperty.call(o, k) && !POLLUTED.has(String(k));
const get = (o, k) => (own(o, k) ? o[k] : undefined);
const str = (v) => (typeof v === 'string' ? v.trim() : '');
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export function normalizeRarity(input) {
  const s = str(input);
  if (!s) return null;
  const low = s.toLowerCase();
  if (hasOwn(RARITY_ALIASES, low)) return RARITY_ALIASES[low];
  if (hasOwn(RARITY_ALIASES, s)) return RARITY_ALIASES[s];
  return null;
}

export function normalizeElement(input) {
  if (input === null || input === undefined) return null;
  const s = str(input);
  if (!s) return null;
  const low = s.toLowerCase();
  if (hasOwn(ELEMENT_ALIASES, low)) return ELEMENT_ALIASES[low];
  if (hasOwn(ELEMENT_ALIASES, s)) return ELEMENT_ALIASES[s];
  // 'holy' 계열 아이콘 접두(예: 'holy_holy') 허용
  for (const k of ELEMENT_IDS) if (low === k || low.endsWith('_' + k) || low.startsWith(k + '_')) return k;
  return null;
}

export function mapPackItem(id) {
  const s = str(id);
  if (!s || !hasOwn(PACK_ITEM_MAP, s)) return null;
  return PACK_ITEM_MAP[s];
}

export function isKnownNo3dSocketGear(id) {
  return KNOWN_NO_3D_SOCKET_GEAR.includes(str(id));
}

// 게임 직업(ranger→archer, rogue→assassin) → 엔진 4직업.
const CLASS_ALIASES = Object.freeze({
  warrior: 'warrior', knight: 'warrior', ash_knight: 'warrior', 전사: 'warrior',
  archer: 'archer', ranger: 'archer', hunter: 'archer', 궁수: 'archer',
  mage: 'mage', wizard: 'mage', 마법사: 'mage',
  assassin: 'assassin', rogue: 'assassin', shadow_assassin: 'assassin', 암살자: 'assassin',
});
export function normalizeClassId(input) {
  const s = str(input).toLowerCase();
  return s && hasOwn(CLASS_ALIASES, s) ? CLASS_ALIASES[s] : null;
}

export function rarityTier(rarity) {
  const r = normalizeRarity(rarity) || 'common';
  return RARITY_TIER[r];
}

function canonicalSlotKey(key) {
  const k = str(key).toLowerCase();
  if (['head', 'helmet', 'helm'].includes(k)) return 'head';
  if (['shoulderl', 'leftshoulder', 'pauldronl'].includes(k)) return 'shoulderL';
  if (['shoulderr', 'rightshoulder', 'pauldronr'].includes(k)) return 'shoulderR';
  if (['shoulders', 'shoulder', 'pauldrons', 'pauldron'].includes(k)) return 'shoulders';
  if (['torso', 'chest', 'armor', 'body'].includes(k)) return 'torso';
  if (['back', 'cloak', 'cape'].includes(k)) return 'back';
  if (['handr', 'weapon', 'mainhand', 'rightHand'.toLowerCase()].includes(k)) return 'handR';
  if (['handl', 'offhand', 'shield', 'leftHand'.toLowerCase()].includes(k)) return 'handL';
  return null;
}

function isAllowedStyle(socketId, style) {
  const list = ALLOWED_STYLES[socketId];
  return !!list && list.includes(style);
}

function styleCategory(socketId) {
  if (socketId === 'head') return 'head';
  if (socketId === 'shoulderL' || socketId === 'shoulderR') return 'shoulder';
  if (socketId === 'torso') return 'torso';
  if (socketId === 'back') return 'back';
  return 'hand';
}

function resolveSlotEntry(socketId, raw) {
  if (raw === null || raw === undefined || raw === '') return { slot: null };
  if (typeof raw === 'string') {
    const style = raw.trim().toLowerCase();
    if (!isAllowedStyle(socketId, style)) return { error: 'unknown_style:' + socketId + ':' + str(raw).slice(0, 24) };
    return { slot: Object.freeze({ style, rarity: 'common', element: null, auraTrigger: false, nameKo: (STYLE_META[styleCategory(socketId)][style] || {}).nameKo || style, source: 'style', sourceId: null }) };
  }
  if (!isObj(raw)) return { error: 'bad_slot_entry' };
  const styleRaw = str(get(raw, 'style') ?? get(raw, 'id') ?? '').toLowerCase();
  // 스타일이 없으면 qa 전용 명시 등급/속성만으로 허용(예: { rarity:'legendary', element:'flame' } → 기본 스타일)
  const defaultStyle = { head: 'cap', shoulderL: 'leather_pad', shoulderR: 'leather_pad', torso: 'chainmail', back: 'short_cloak', handR: 'sword', handL: 'shield' }[socketId];
  const style = styleRaw || defaultStyle;
  if (!isAllowedStyle(socketId, style)) return { error: 'unknown_style:' + socketId + ':' + styleRaw.slice(0, 24) };
  const rarityIn = get(raw, 'rarity') ?? get(raw, 'grade');
  let rarity = normalizeRarity(rarityIn);
  if (rarityIn !== undefined && rarityIn !== null && rarityIn !== '' && rarity === null) return { error: 'unknown_rarity:' + str(rarityIn).slice(0, 24) };
  if (rarity === null) rarity = 'common';
  const elementIn = get(raw, 'element') ?? get(raw, 'attr');
  let element = normalizeElement(elementIn);
  if (elementIn !== undefined && elementIn !== null && elementIn !== '' && element === null) return { error: 'unknown_element:' + str(elementIn).slice(0, 24) };
  const auraTriggerIn = get(raw, 'auraTrigger');
  const meta = STYLE_META[styleCategory(socketId)][style];
  return {
    slot: Object.freeze({
      style, rarity, element,
      auraTrigger: auraTriggerIn === undefined ? true : !!auraTriggerIn,
      nameKo: str(get(raw, 'nameKo')) || (meta ? meta.nameKo : style),
      source: str(get(raw, 'source')) || 'slot', sourceId: get(raw, 'sourceId') || null,
    }),
  };
}

// 가방 6슬롯 장비 id → 스타일 추측 (팩 매핑에 없을 때만).
export function weaponStyleOf(item, classId) {
  const cls = normalizeClassId(classId) || 'warrior';
  const key = String(((item && (item.id || item.name || item.en)) || '') + ' ' + ((item && item.name) || '') + ' ' + ((item && item.en) || '')).toLowerCase();
  if (/대검|greatsword|greatblade|breaker|colossus|titan|파괴자|절단자/.test(key)) return 'greatsword';
  if (/활|장궁|평궁|단궁|bow|ranger/.test(key)) return 'bow';
  if (/지팡이|마법|화염|staff|wand|orb|mage/.test(key)) return 'staff';
  if (/단검|dagger|rogue|암살/.test(key)) return 'dagger';
  if (/도끼|axe/.test(key)) return 'axe';
  if (item && item.id) return 'sword';
  // 무기 미착용: 직업 기본 무기 외형
  return { warrior: 'sword', archer: 'bow', mage: 'staff', assassin: 'dagger' }[cls];
}

function classDefaultWeaponStyle(cls) {
  return { warrior: 'sword', archer: 'bow', mage: 'staff', assassin: 'dagger' }[cls] || 'sword';
}

/* ════════════════════════════════════════════════════════════════════
 *  5. resolveHeroEquip(spec) — 슬롯/아이템 → 계획 (순수)
 *     spec: { classId?, items?:[팩 id], head/shoulderL/..., slots?:{...}, gear?:{...} }
 * ════════════════════════════════════════════════════════════════════ */

function computeTrigger(slots, rejected) {
  const triggers = [];
  for (const socket of SOCKET_IDS) {
    const s = slots[socket];
    if (!s || s.auraTrigger === false) continue;
    const legendary = s.rarity === 'legendary';
    if (s.element || legendary) triggers.push({ socket, element: s.element || null, rarity: s.rarity, legendary });
  }
  const base = (tuple) => ({
    active: tuple.length > 0,
    sources: tuple.map((t) => t.socket),
    element: null, auraElement: null, flamePreset: null,
    hasLegendary: tuple.some((t) => t.legendary),
    hasElement: tuple.some((t) => !!t.element),
    intensity: 0, maxTier: -1, source: tuple.length ? 'legendary' : 'none',
  });
  if (!triggers.length) {
    return Object.freeze({ trigger: Object.freeze(base([])), flame: Object.freeze({ active: false, preset: null, socket: null, scale: 1, intensity: 0, element: null, legendary: false }) });
  }
  // 1) 속성: 등급이 가장 높은 속성 트리거를 채택 — 동급이면 무기(오른손→완손) > 몸통 > 머리 순.
  //    (전설 무기 속성이 전설 투구/갑옷의 다른 속성보다 오라 대표 속성으로 우선한다)
  let element = null;
  const withEl = triggers.filter((t) => t.element);
  if (withEl.length) {
    const PRI = { handR: 5, handL: 4, torso: 3, head: 2 };
    let best = withEl[0]; let bestScore = -1;
    for (const t of withEl) {
      const score = RARITY_TIER[t.rarity] * 10 + (PRI[t.socket] || 1);
      if (score > bestScore) { bestScore = score; best = t; }
    }
    element = best.element;
  }
  const hasLegendary = triggers.some((t) => t.legendary);
  const hasElement = element !== null;
  const maxTier = Math.max(...triggers.map((t) => RARITY_TIER[t.rarity]));
  let intensity = 0.55 + 0.10 * maxTier + (hasElement ? 0.15 : 0);
  intensity = Math.max(0.25, Math.min(2.0, Math.round(intensity * 1000) / 1000));
  const auraElement = element ? ELEMENT_VFX[element].auraElement : LEGENDARY_DEFAULT_AURA_ELEMENT;
  const source = hasLegendary && hasElement ? 'legendary+element' : (hasLegendary ? 'legendary' : 'element');

  // 2) 무기 화염: 손 슬롯에 붙은 속성/전설만
  const handR = slots.handR; const handL = slots.handL;
  let weaponSocket = null; let weaponEl = null; let weaponLegend = false;
  if (handR && (handR.element || handR.rarity === 'legendary')) { weaponSocket = 'R_SwordSocket'; weaponEl = handR.element || null; weaponLegend = handR.rarity === 'legendary'; }
  if (!weaponSocket && handL && (handL.element || handL.rarity === 'legendary')) { weaponSocket = 'L_ShieldSocket'; weaponEl = handL.element || null; weaponLegend = handL.rarity === 'legendary'; }
  const flamePreset = weaponSocket ? (weaponEl ? ELEMENT_VFX[weaponEl].flamePreset : LEGENDARY_DEFAULT_FLAME_PRESET) : null;
  const flameActive = !!weaponSocket;
  const flameIntensity = flameActive ? Math.max(0.5, Math.min(1.6, Math.round((0.65 + 0.12 * maxTier + (weaponEl ? 0.15 : 0)) * 1000) / 1000)) : 0;

  const trig = Object.freeze(Object.assign(base(triggers), {
    element, auraElement, flamePreset, hasLegendary, hasElement, intensity, maxTier, source,
  }));
  const flame = Object.freeze({
    active: flameActive, preset: flamePreset, socket: weaponSocket,
    scale: 1, intensity: flameIntensity, element: weaponEl, legendary: weaponLegend,
  });
  return Object.freeze({ trigger: trig, flame });
}

export function resolveHeroEquip(spec) {
  const rejected = [];
  const slots = { head: null, shoulderL: null, shoulderR: null, torso: null, back: null, handR: null, handL: null };
  const raw = isObj(spec) ? spec : {};

  const applyItems = (items) => {
    if (!Array.isArray(items)) return;
    for (const id of items) {
      const mapped = typeof id === 'string' ? mapPackItem(id) : null;
      if (!mapped) { rejected.push(Object.freeze({ slot: null, reason: isKnownNo3dSocketGear(id) ? 'no_3d_socket' : 'unknown_pack_item', id: typeof id === 'string' ? id : null })); continue; }
      for (const piece of mapped.pieces) {
        const r = resolveSlotEntry(piece.socket, { style: piece.style, rarity: mapped.rarity, element: mapped.element, nameKo: mapped.nameKo, source: mapped.source, sourceId: mapped.id });
        if (r.slot) slots[piece.socket] = Object.freeze({ ...r.slot });
      }
    }
  };
  applyItems(get(raw, 'items'));

  // 가방 장비 객체(gear) → 슬롯 장착 (resolveBagLoadout 의 핵심 경로)
  const gear = isObj(get(raw, 'gear')) ? get(raw, 'gear') : null;
  if (gear) {
    const cls = normalizeClassId(get(raw, 'classId') ?? get(raw, 'class') ?? get(raw, 'cls')) || 'warrior';
    const slotGear = (key, socketId) => {
      const g = get(gear, key);
      if (!isObj(g)) return null;
      const mapped = mapPackItem(g.id);
      const gradeIn = g.grade ?? g.rarity;
      let rarity = normalizeRarity(gradeIn);
      if (rarity === null) {
        if (gradeIn !== undefined && gradeIn !== null && gradeIn !== '') rejected.push(Object.freeze({ slot: socketId, reason: 'unknown_rarity', id: str(g.id) || null }));
        rarity = mapped ? mapped.rarity : 'common';
      }
      const elementIn = g.element ?? (mapped ? mapped.element : null);
      let element = normalizeElement(elementIn);
      if (elementIn !== undefined && elementIn !== null && elementIn !== '' && element === null) element = mapped ? mapped.element : null;
      return { mapped, rarity, element, name: str(g.name) || (mapped ? mapped.nameKo : '') };
    };
    const w = slotGear('weapon', 'handR');
    if (w) {
      const style = w.mapped ? (w.mapped.pieces.find((p) => p.socket === 'handR') || {}).style : null;
      const st = (style && isAllowedStyle('handR', style)) ? style : weaponStyleOf(get(gear, 'weapon'), cls);
      slots.handR = Object.freeze({ style: st, rarity: w.rarity, element: w.element, auraTrigger: true, nameKo: w.name, source: w.mapped ? w.mapped.source : 'bag', sourceId: str(get(gear, 'weapon') && get(gear, 'weapon').id) || null });
      if (w.mapped && w.mapped.pieces.some((p) => p.socket === 'handL')) {
        slots.handL = Object.freeze({ style: w.mapped.pieces.find((p) => p.socket === 'handL').style, rarity: w.rarity, element: w.element, auraTrigger: true, nameKo: w.name, source: w.mapped.source, sourceId: w.mapped.id });
      } else if (cls === 'assassin') {
        slots.handL = Object.freeze({ style: 'dagger', rarity: w.rarity, element: w.element, auraTrigger: true, nameKo: w.name, source: 'class', sourceId: null });
      } else if (cls === 'warrior') {
        slots.handL = Object.freeze({ style: 'shield', rarity: w.rarity === 'legendary' ? 'legendary' : 'common', element: null, auraTrigger: false, nameKo: '방패', source: 'class', sourceId: null });
      }
    } else if (cls === 'warrior') {
      slots.handR = Object.freeze({ style: classDefaultWeaponStyle(cls), rarity: 'common', element: null, auraTrigger: true, nameKo: '기본 무기', source: 'class', sourceId: null });
    }
    const h = slotGear('helmet', 'head');
    if (h) {
      const style = h.mapped ? (h.mapped.pieces.find((p) => p.socket === 'head') || {}).style : 'cap';
      slots.head = Object.freeze({ style: isAllowedStyle('head', style) ? style : 'cap', rarity: h.rarity, element: h.element, auraTrigger: true, nameKo: h.name, source: h.mapped ? h.mapped.source : 'bag', sourceId: str(get(gear, 'helmet') && get(gear, 'helmet').id) || null });
    }
    const a = slotGear('armor', 'torso');
    if (a) {
      const style = a.mapped ? (a.mapped.pieces.find((p) => p.socket === 'torso') || {}).style : 'chainmail';
      slots.torso = Object.freeze({ style: isAllowedStyle('torso', style) ? style : 'chainmail', rarity: a.rarity, element: a.element, auraTrigger: true, nameKo: a.name, source: a.mapped ? a.mapped.source : 'bag', sourceId: str(get(gear, 'armor') && get(gear, 'armor').id) || null });
    }
    const gl = slotGear('gloves', 'handL');
    const rg = slotGear('ring', 'handL');
    const bt = slotGear('boots', 'handL');
    // 장갑·반지·장화는 3D 소켓이 없으므로 화염/오라 트리거에만 등급·속성을 반영한다(별도 슬롯 없음).
    const extra = [gl, rg, bt].filter(Boolean);
    if (extra.length) {
      const top = extra.reduce((best, cur) => (RARITY_TIER[cur.rarity] > RARITY_TIER[best.rarity] ? cur : best), extra[0]);
      const el = extra.map((x) => x.element).find(Boolean) || null;
      if (top.rarity === 'legendary' || el) {
        // 몸통 트리거에 합류(스타일은 유지, 등급·속성만 상향).
        const cur = slots.torso || slots.head;
        const target = cur && cur.rarity !== 'legendary' ? (slots.torso ? 'torso' : 'head') : null;
        if (target) slots[target] = Object.freeze({ ...slots[target], rarity: RARITY_TIER[top.rarity] > RARITY_TIER[slots[target].rarity] ? top.rarity : slots[target].rarity, element: slots[target].element || el });
      }
    }
  }

  // slots 객체 / 최상위 슬롯 키 (명시 슬롯이 items·gear 보다 우선)
  const srcSlots = isObj(get(raw, 'slots')) ? get(raw, 'slots') : raw;
  for (const key of Object.keys(srcSlots)) {
    if (['items', 'slots', 'gear', 'classId', 'class', 'cls', 'gender', 'name', 'rarity', 'element', 'equipped'].includes(key)) continue;
    const canon = canonicalSlotKey(key);
    if (!canon) { rejected.push(Object.freeze({ slot: key, reason: 'unknown_slot' })); continue; }
    let value = get(srcSlots, key);
    // 최상위 rarity/element 는 spec 전역 기본값으로 하위 슬롯에 전달된다.
    if (isObj(value) && (value.rarity === undefined || value.element === undefined)) {
      const gRarity = get(raw, 'rarity'); const gElement = get(raw, 'element');
      value = Object.assign({}, value);
      if (value.rarity === undefined && gRarity !== undefined) value.rarity = gRarity;
      if (value.element === undefined && gElement !== undefined) value.element = gElement;
    } else if (typeof value === 'string' && (get(raw, 'rarity') !== undefined || get(raw, 'element') !== undefined)) {
      value = { style: value, rarity: get(raw, 'rarity'), element: get(raw, 'element') };
    }
    if (canon === 'shoulders') {
      for (const socketId of ['shoulderL', 'shoulderR']) {
        const r = resolveSlotEntry(socketId, value);
        if (r.error) rejected.push(Object.freeze({ slot: socketId, reason: r.error }));
        else slots[socketId] = r.slot;
      }
      continue;
    }
    const r = resolveSlotEntry(canon, value);
    if (r.error) rejected.push(Object.freeze({ slot: canon, reason: r.error }));
    else slots[canon] = r.slot;
  }

  const classId = normalizeClassId(get(raw, 'classId') ?? get(raw, 'class') ?? get(raw, 'cls'));
  const genderRaw = str(get(raw, 'gender')).toUpperCase();
  const gender = genderRaw === 'F' ? 'F' : (genderRaw === 'M' ? 'M' : null);
  const { trigger, flame } = computeTrigger(slots, rejected);

  // hero3d createHero3D.setEquip 입력
  const weaponStyle = slots.handR ? slots.handR.style : (slots.handL ? slots.handL.style : 'sword');
  const weaponKind = (STYLE_META.hand[weaponStyle] || {}).weaponKind || (classId ? { warrior: 'sword', archer: 'bow', mage: 'staff', assassin: 'daggers' }[classId] : 'sword');
  const armorRarities = ['head', 'torso'].map((k) => (slots[k] ? slots[k].rarity : null)).filter(Boolean);
  const maxArmorTier = armorRarities.length ? Math.max(...armorRarities.map((r) => RARITY_TIER[r])) : 0;
  const armorGrade = maxArmorTier >= 4 ? 'legendary' : (maxArmorTier >= 2 ? 'rare' : 'common');
  const headRarity = slots.head ? slots.head.rarity : 'common';
  const helmKind = classId && classId !== 'warrior' ? 'hood' : (headRarity === 'legendary' ? 'horn' : (headRarity === 'rare' || headRarity === 'epic' ? 'iron' : 'leather'));
  const legendary = trigger.hasLegendary;
  const heroEquip = Object.freeze({ weaponKind, armorGrade, helmKind, legendary, weaponStyle, maxArmorTier });

  return Object.freeze({
    source: HERO_EQUIP_3D_SOURCE,
    version: HERO_EQUIP_3D_VERSION,
    ok: rejected.length === 0,
    classId,
    gender,
    slots: Object.freeze(slots),
    trigger,
    flame,
    heroEquip,
    rejected: Object.freeze(rejected),
  });
}

/* ════════════════════════════════════════════════════════════════════
 *  6. 가방 장비 → resolveBagLoadout (본편 가방 6슬롯 전용)
 *     gear: { weapon, helmet, armor, gloves, ring, boots } 각각 { id, grade, name } | null
 * ════════════════════════════════════════════════════════════════════ */

export function resolveBagLoadout(loadout) {
  const raw = isObj(loadout) ? loadout : {};
  const gear = isObj(get(raw, 'gear')) ? get(raw, 'gear') : (isObj(get(raw, 'equipped')) ? get(raw, 'equipped') : {});
  return resolveHeroEquip({
    classId: get(raw, 'classId') ?? get(raw, 'cls') ?? get(raw, 'class'),
    gender: get(raw, 'gender'),
    gear,
  });
}

// 무기 화염을 붙일 소켓·배율(v4.6 weapon 리본은 bladeLength 1.0 기준 → 영웅 무기 실측 길이로 scale).
export const FLAME_SOCKET_FIT = Object.freeze({
  sword: Object.freeze({ socket: 'R_SwordSocket', scale: 1.02, guardY: -0.09, roll: Math.PI, offsetX: 0 }),
  greatsword: Object.freeze({ socket: 'R_SwordSocket', scale: 1.09, guardY: -0.11, roll: Math.PI, offsetX: 0 }),
  axe: Object.freeze({ socket: 'R_SwordSocket', scale: 1.0, guardY: -0.09, roll: Math.PI, offsetX: 0 }),
  daggers: Object.freeze({ socket: 'R_SwordSocket', scale: 0.47, guardY: -0.055, roll: Math.PI, offsetX: 0 }),
  bow: Object.freeze({ socket: 'R_SwordSocket', scale: 1.55, guardY: -0.78, roll: 0, offsetX: -0.070 * 1.55 }),
  staff: Object.freeze({ socket: 'R_SwordSocket', scale: 1.45, guardY: -0.78, roll: 0, offsetX: -0.070 * 1.45 }),
});

export function flameFitFor(weaponKind) {
  return FLAME_SOCKET_FIT[weaponKind] || FLAME_SOCKET_FIT.sword;
}

export function describePlan(plan) {
  if (!plan || !plan.slots) return '';
  const out = [];
  const nm = (arr, id) => (arr.find((x) => x.id === id) || { nameKo: id }).nameKo;
  if (plan.slots.head) out.push('투구 ' + (plan.slots.head.nameKo || nm(HEAD_STYLES, plan.slots.head.style)));
  if (plan.slots.torso) out.push('몸통 ' + (plan.slots.torso.nameKo || nm(TORSO_STYLES, plan.slots.torso.style)));
  if (plan.slots.back) out.push('망토 ' + nm(BACK_STYLES, plan.slots.back.style));
  if (plan.slots.handR) out.push('무기 ' + (plan.slots.handR.nameKo || nm(HAND_STYLES, plan.slots.handR.style)));
  if (plan.slots.handL) out.push('보조 ' + (plan.slots.handL.nameKo || nm(HAND_STYLES, plan.slots.handL.style)));
  return out.join(' · ');
}

export default {
  MODULE_SOURCE: HERO_EQUIP_3D_SOURCE,
  HERO_EQUIP_3D_SOURCE, HERO_EQUIP_3D_VERSION,
  SOCKET_IDS, SOCKET_LABEL_KO, SOCKET_ATTACH,
  HEAD_STYLES, SHOULDER_STYLES, TORSO_STYLES, BACK_STYLES, HAND_STYLES,
  RARITY_IDS, RARITY_LABEL_KO, RARITY_TIER, ELEMENT_IDS, ELEMENT_LABEL_KO, ELEMENT_VFX,
  PACK_ITEM_LIST, PACK_ITEM_MAP, KNOWN_NO_3D_SOCKET_GEAR, FLAME_SOCKET_FIT,
  normalizeRarity, normalizeElement, normalizeClassId, mapPackItem, isKnownNo3dSocketGear,
  weaponStyleOf, rarityTier, resolveHeroEquip, resolveBagLoadout, flameFitFor, describePlan,
};
