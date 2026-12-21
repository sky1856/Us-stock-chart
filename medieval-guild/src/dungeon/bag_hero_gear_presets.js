// bag_hero_gear_presets.js — 《다크 솔트》 가방 3D 영웅 장비 외형 프리셋 (순수 모듈 · THREE/DOM 없음)
//
// 가방 UI(고딕 8부위 슬롯)와 3D 영웅 외형 오버레이(bag_hero_gear_3d.js)가 함께 쓰는 기준표.
//  · 등급(common/rare/legendary) → 3D 재질·발광 팔레트
//  · 장비 이름·id → 실제 3D 파츠 종류(무기: sword/greatsword/axe/daggers/bow/staff ·
//      투구: cap/horned/crown/hood/visor · 갑옷: leather/mail/plate/robe)
//  · 방패(시안 8부위 중 비조작 표시 칸) → 3D 영웅이 자동으로 드는 방패 외형(등급 연동)
//  · 장착 상태 서명(bagGearSignature) — 같은 장비면 3D 오버레이를 다시 만들지 않는다.
//
// 결정론: Math.random · Date · DOM 없음. 입력은 변경하지 않는다.

export const BAG_HERO_GEAR_PRESETS_SOURCE = 'bag_hero_gear_presets';
export const BAG_HERO_GEAR_PRESETS_VERSION = '1.0.0';

/** 본편 schema.js DUNGEON_SLOTS 와 같은 순서(6부위). */
export const BAG_HERO_GEAR_SLOTS = Object.freeze(['weapon', 'helmet', 'armor', 'gloves', 'ring', 'boots']);

/** 시안(concept)의 8부위 배치 순서 — 앞 6부위는 실제 장착 슬롯, shield/amulet 은 표시 전용. */
export const BAG_RING_SLOTS_8 = Object.freeze(['weapon', 'gloves', 'ring', 'shield', 'helmet', 'armor', 'boots', 'amulet']);

export const GEAR_GRADE_TIER = Object.freeze({ common: 0, rare: 1, legendary: 2 });
export const GEAR_GRADE_ORDER = Object.freeze(['common', 'rare', 'legendary']);

/** 등급별 3D 재질·발광 팔레트 — 일반=회강철, 희귀=푸른 강철 + 푸른 발광, 전설=황금 + 주황 발광. */
export const GEAR_GRADE_STYLE = Object.freeze({
  common: Object.freeze({ key: 'common', label: '일반', metal: 0x9aa2ac, accent: 0x6b4a2a, leather: 0x3a2a1c, emissive: 0x24303f, emissiveIntensity: 0.0, gem: 0x8fa4c4, glow: 0x9fb6d8 }),
  rare: Object.freeze({ key: 'rare', label: '희귀', metal: 0x7fb6ff, accent: 0x2f5ea8, leather: 0x1d2a44, emissive: 0x2a6bff, emissiveIntensity: 0.6, gem: 0x6fe0ff, glow: 0x4d93e6 }),
  legendary: Object.freeze({ key: 'legendary', label: '전설', metal: 0xffc86e, accent: 0x8a3a12, leather: 0x4a2410, emissive: 0xff7a1a, emissiveIntensity: 0.95, gem: 0xffe08a, glow: 0xf0a23c }),
});

const SAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const get = (o, k) => (o && typeof o === 'object' && !SAFE_KEYS.has(k) && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
const str = (v) => (typeof v === 'string' ? v : (typeof v === 'number' ? String(v) : ''));
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

export function normalizeGrade(grade) {
  const g = str(grade).trim().toLowerCase();
  if (g === 'legendary' || g === 'legend' || g === '전설') return 'legendary';
  if (g === 'rare' || g === 'epic' || g === 'magic' || g === '희귀' || g === '영웅' || g === '마법') return 'rare';
  return 'common';
}

export function gradeTier(grade) { return GEAR_GRADE_TIER[normalizeGrade(grade)]; }

export function gradeStyleOf(grade) { return GEAR_GRADE_STYLE[normalizeGrade(grade)]; }

/** 장착 gear 맵에서 가장 높은 등급(방패·오라 연동용). */
export function maxEquippedGrade(gear) {
  let best = 'common'; let any = false;
  for (const slot of BAG_HERO_GEAR_SLOTS) {
    const g = get(gear, slot);
    if (!g) continue;
    any = true;
    if (gradeTier(g.grade) > gradeTier(best)) best = normalizeGrade(g.grade);
  }
  return any ? best : null;
}

/** 장비 1점을 오버레이가 쓰는 최소 형태로 정규화한다(없으면 null). */
export function normalizeGearEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const id = str(get(entry, 'id')) || str(get(entry, 'itemId'));
  const name = str(get(entry, 'name')) || str(get(entry, 'en')) || id;
  if (!id && !name) return null;
  const out = { id, name, en: str(get(entry, 'en')), grade: normalizeGrade(get(entry, 'grade')), lv: Math.max(0, Math.min(10, Math.floor(num(get(entry, 'lv'))))) };
  return Object.freeze(out);
}

export function normalizeBagGear(gear) {
  const out = {};
  for (const slot of BAG_HERO_GEAR_SLOTS) out[slot] = normalizeGearEntry(get(gear, slot));
  return Object.freeze(out);
}

function textOf(gear) {
  return [str(gear && gear.id), str(gear && gear.name), str(gear && gear.en)].join(' ').toLowerCase();
}

/** 무기 이름·id → 실제 3D 무기 종류. */
export function weaponKindOf(gear) {
  const t = textOf(gear);
  if (!t.trim()) return 'sword';
  if (/대검|greatsword|hellfire|파괴자|재낙하|ashfall|참수|executioner/.test(t)) return 'greatsword';
  if (/도끼|axe|할버드|halberd/.test(t)) return 'axe';
  if (/단검|dagger|쌍검|twin/.test(t)) return 'daggers';
  if (/지팡이|스태프|마법봉|완드|staff|wand|rune_staff|스태프/.test(t)) return 'staff';
  if (/활|장궁|crossbow|석궁|\bbow\b|archer|ranger/.test(t)) return 'bow';
  return 'sword';
}

/** 투구 이름·id → 3D 투구 형태. */
export function helmetKindOf(gear) {
  const t = textOf(gear);
  if (/왕관|crown/.test(t)) return 'crown';
  if (/뿔|horned|수호 투구|dg_r_helm/.test(t)) return 'horned';
  if (/후드|두건|hood|cowl|coif/.test(t)) return 'hood';
  if (/바이저|visor|기사|기사단|knight|dawnlord|dawnwall/.test(t)) return 'visor';
  return 'cap';
}

/** 갑옷 이름·id → 3D 갑옷 재질 형태. */
export function armorKindOf(gear) {
  const t = textOf(gear);
  if (/로브|robe|천/.test(t)) return 'robe';
  if (/사슬|chain|mail/.test(t)) return 'mail';
  if (/가죽|leather|vest/.test(t)) return 'leather';
  return 'plate';
}

/** 시안의 '방패' 칸 — 본편 스키마에는 방패 장착 슬롯이 없으므로, 3D 영웅이 자동으로 드는 방패를 등급에 맞춰 표시한다. */
export const SHIELD_STYLES = Object.freeze({
  common: Object.freeze({ grade: 'common', kind: 'wood', name: '낡은 목판 방패', en: 'WORN BOARD SHIELD' }),
  rare: Object.freeze({ grade: 'rare', kind: 'steel', name: '강철 카이트 실드', en: 'STEEL KITE SHIELD' }),
  legendary: Object.freeze({ grade: 'legendary', kind: 'gold', name: '황금 카이트 실드', en: 'GOLDEN KITE SHIELD' }),
});

/* ── v83 다종 장비 모양 선택표 (QQQ1~4 모양 + GG2 무기팩2) ────────────────────
 *  · id/이름으로 실제 QQQ 모양을 고르고, 새 카탈로그 id 는 접두(dg_v83_*)로 즉시 찾는다.
 *  · 3D 블록 ID 는 `v83_<slot>_<shape>` — gear_variety_v83.js 가 같은 규칙으로 등록한다. */
export const V83_SHAPES = Object.freeze({
  helm: Object.freeze(['leather_hood', 'iron_pot_helm', 'viking_horn_helm', 'sanctuary_visor_helm', 'rune_circlet', 'legendary_crown']),
  armor: Object.freeze(['traveler_cloth', 'leather_vest', 'chainmail', 'arden_plate', 'rune_light', 'sanctuary_gold']),
  shield: Object.freeze(['round_wooden', 'iron_rim_buckler', 'infantry_tower', 'sanctuary_kite', 'spiked_rune', 'immortal_aegis']),
  gloves: Object.freeze(['gloves_cloth', 'gloves_leather', 'gloves_steel_gauntlet', 'gloves_rune_gauntlet']),
  boots: Object.freeze(['boots_cloth', 'boots_leather', 'boots_steel_greaves', 'boots_rune_greaves']),
  weapon: Object.freeze(['hellfire_axe', 'frost_scythe', 'holy_light_mace', 'dark_crossbow', 'lightning_staff', 'blood_pact_twin_swords']),
});

/** 방패 6종 (QQQ3 shield_shapes_v49) — 등급·구성 연동 자동 방패. stats 는 표시용 능력치. */
export const SHIELD_STYLE_V83 = Object.freeze({
  round_wooden: Object.freeze({ shapeId: 'round_wooden', grade: 'common', tier: 'common', kind: 'wood', name: '원형 나무방패', en: 'ROUND WOODEN SHIELD', stats: Object.freeze({ def: 2 }) }),
  iron_rim_buckler: Object.freeze({ shapeId: 'iron_rim_buckler', grade: 'rare', tier: 'rare', kind: 'steel', name: '철테 버클러', en: 'IRON-RIM BUCKLER', stats: Object.freeze({ def: 4, crit: 0.02 }) }),
  infantry_tower: Object.freeze({ shapeId: 'infantry_tower', grade: 'rare', tier: 'rare', kind: 'steel', name: '보병 타워실드', en: 'INFANTRY TOWER SHIELD', stats: Object.freeze({ def: 6, hp: 15 }) }),
  sanctuary_kite: Object.freeze({ shapeId: 'sanctuary_kite', grade: 'rare', tier: 'epic', kind: 'steel', name: '성소 카이트 실드', en: 'SANCTUARY KITE SHIELD', stats: Object.freeze({ def: 7, hp: 20, mp: 5 }) }),
  spiked_rune: Object.freeze({ shapeId: 'spiked_rune', grade: 'rare', tier: 'epic', kind: 'steel', name: '가시 룬 방패', en: 'SPIKED RUNE SHIELD', stats: Object.freeze({ def: 6, atk: 2, crit: 0.03 }) }),
  immortal_aegis: Object.freeze({ shapeId: 'immortal_aegis', grade: 'legendary', tier: 'legendary', kind: 'gold', name: '불멸의 아이기스', en: 'IMMORTAL AEGIS', stats: Object.freeze({ def: 10, hp: 40, mp: 15, crit: 0.03 }) }),
});

function shapeText(gear) { return textOf(gear); }
function idAfter(gear, prefix) {
  const id = str(gear && gear.id);
  return id.startsWith(prefix) ? id.slice(prefix.length) : '';
}

/** 투구 → QQQ1 모양 id (6종). */
export function helmShapeOf(gear) {
  const pre = idAfter(gear, 'dg_v83_helm_'); if (pre && V83_SHAPES.helm.includes(pre)) return pre;
  const t = shapeText(gear);
  if (/legendary_crown|왕관|crown/.test(t)) return 'legendary_crown';
  if (/rune_circlet|서클릿|circlet/.test(t)) return 'rune_circlet';
  if (/sanctuary_visor|바이저|visor|기사단|dawnlord/.test(t)) return 'sanctuary_visor_helm';
  if (/viking_horn|뿔|horned|수호 투구/.test(t)) return 'viking_horn_helm';
  if (/iron_pot|냄비|pot_helm/.test(t)) return 'iron_pot_helm';
  if (/leather_hood|두건|후드|hood|cowl|coif/.test(t)) return 'leather_hood';
  const g = normalizeGrade(gear && gear.grade);
  return g === 'legendary' ? 'legendary_crown' : g === 'rare' ? 'sanctuary_visor_helm' : 'iron_pot_helm';
}

/** 갑옷 → QQQ2 모양 id (6종). */
export function armorShapeOf(gear) {
  const pre = idAfter(gear, 'dg_v83_armor_'); if (pre && V83_SHAPES.armor.includes(pre)) return pre;
  const t = shapeText(gear);
  if (/sanctuary_gold|성소 황금|gilded|황금 흉갑/.test(t)) return 'sanctuary_gold';
  if (/rune_light|룬 경갑|rune.alloy/.test(t)) return 'rune_light';
  const g0 = normalizeGrade(gear && gear.grade);
  if (g0 === 'legendary') return 'sanctuary_gold';
  if (/arden_plate|아르덴 판금|판금 흉갑|그림자판|\.plate|plate/.test(t)) return 'arden_plate';
  if (/chainmail|사슬|chain|비늘갑옷/.test(t)) return 'chainmail';
  if (/leather|가죽|vest|jerkin/.test(t)) return 'leather_vest';
  if (/cloth|천옷|tunic|robe|로브|linen|silk|비단/.test(t)) return 'traveler_cloth';
  const g = normalizeGrade(gear && gear.grade);
  return g === 'rare' ? 'arden_plate' : 'leather_vest';
}

/** 장갑 → QQQ4 모양 id (4종). */
export function glovesShapeOf(gear) {
  const pre = idAfter(gear, 'dg_v83_'); if (pre && V83_SHAPES.gloves.includes(pre)) return pre;
  const t = shapeText(gear);
  if (/gloves_rune|룬 건틀릿|rune_gauntlet|손아귀|grip/.test(t)) return 'gloves_rune_gauntlet';
  if (/gloves_steel|강철 건틀릿|steel_gauntlet|건틀릿|gauntlet|pauldron|그림자판/.test(t)) return 'gloves_steel_gauntlet';
  if (/gloves_cloth|천 장갑|cloth/.test(t)) return 'gloves_cloth';
  if (/gloves_leather|가죽|leather/.test(t)) return 'gloves_leather';
  const g = normalizeGrade(gear && gear.grade);
  return g === 'legendary' ? 'gloves_rune_gauntlet' : g === 'rare' ? 'gloves_steel_gauntlet' : 'gloves_leather';
}

/** 장화 → QQQ4 모양 id (4종). */
export function bootsShapeOf(gear) {
  const pre = idAfter(gear, 'dg_v83_'); if (pre && V83_SHAPES.boots.includes(pre)) return pre;
  const t = shapeText(gear);
  if (/boots_rune|룬 그리브|rune_greaves|군화|war_boots/.test(t)) return 'boots_rune_greaves';
  if (/boots_steel|강철 그리브|steel_greaves|그리브|greaves|striders|발걸음/.test(t)) return 'boots_steel_greaves';
  if (/boots_cloth|천 장화|cloth/.test(t)) return 'boots_cloth';
  if (/boots_leather|가죽|leather|장화|boots/.test(t)) return 'boots_leather';
  const g = normalizeGrade(gear && gear.grade);
  return g === 'legendary' ? 'boots_rune_greaves' : g === 'rare' ? 'boots_steel_greaves' : 'boots_leather';
}

/** 무기 → GG2 무기팩2 모양 id (6종). 해당 없으면 null(기존 v48/GD2 무기 블록 유지). */
export function weaponShapeOf(gear) {
  const pre = idAfter(gear, 'dg_v83_w_'); if (pre && V83_SHAPES.weapon.includes(pre)) return pre;
  const t = shapeText(gear);
  if (/hellfire_axe|지옥불 도끼/.test(t)) return 'hellfire_axe';
  if (/frost_scythe|서리 낫/.test(t)) return 'frost_scythe';
  if (/holy_light_mace|성광 철퇴/.test(t)) return 'holy_light_mace';
  if (/dark_crossbow|암흑 석궁/.test(t)) return 'dark_crossbow';
  if (/lightning_staff|번개 지팡이/.test(t)) return 'lightning_staff';
  if (/blood_pact_twin_swords|혈맹 쌍검/.test(t)) return 'blood_pact_twin_swords';
  return null;
}

/** 무기 2손/방패 억제 여부 (무기팩2 정책). */
export function weaponSuppressesShield(gear) {
  const sh = weaponShapeOf(gear);
  return sh === 'hellfire_axe' || sh === 'frost_scythe' || sh === 'dark_crossbow' || sh === 'blood_pact_twin_swords';
}

/** 등급·구성 연동 자동 방패 → QQQ3 방패 모양 id. */
export function autoShieldShapeOf(gear, cls) {
  const base = String(cls || '').trim().toLowerCase();
  const best = maxEquippedGrade(gear) || 'common';
  if (best === 'legendary') return 'immortal_aegis';
  if (best === 'rare') {
    const armorId = str(gear && gear.armor && gear.armor.id);
    const weaponId = str(gear && gear.weapon && gear.weapon.id);
    const helmId = str(gear && gear.helmet && gear.helmet.id);
    if (/rune/.test(armorId) || /staff|dagger|twin/.test(weaponId)) return 'spiked_rune';
    if (/arden|plate|chain/.test(armorId)) return 'infantry_tower';
    if (/sanctuary|visor|crown/.test(helmId)) return 'sanctuary_kite';
    return 'iron_rim_buckler';
  }
  if (base === 'knight') return 'iron_rim_buckler';
  return 'round_wooden';
}

export function shieldStyleOf(gear, cls) {
  const base = String(cls || '').trim().toLowerCase();
  const shapeId = autoShieldShapeOf(gear, cls);
  const style = SHIELD_STYLE_V83[shapeId] || SHIELD_STYLE_V83.round_wooden;
  return Object.freeze({ ...style, baseClass: base, auto: true, active: base === 'warrior' || base === 'knight' });
}

/** 3D 오버레이 재생성 판단용 서명. */
export function bagGearSignature(cls, gender, gear) {
  const g = normalizeBagGear(gear);
  const parts = BAG_HERO_GEAR_SLOTS.map((slot) => {
    const it = g[slot];
    return slot + ':' + (it ? [it.id, it.grade, it.lv, it.name].join('~') : '-');
  });
  return [String(cls || ''), String(gender || ''), parts.join('|')].join('#');
}

export default {
  BAG_HERO_GEAR_PRESETS_SOURCE, BAG_HERO_GEAR_PRESETS_VERSION,
  BAG_HERO_GEAR_SLOTS, BAG_RING_SLOTS_8, GEAR_GRADE_TIER, GEAR_GRADE_ORDER, GEAR_GRADE_STYLE, SHIELD_STYLES,
  normalizeGrade, gradeTier, gradeStyleOf, maxEquippedGrade, normalizeGearEntry, normalizeBagGear,
  weaponKindOf, helmetKindOf, armorKindOf, shieldStyleOf, bagGearSignature,
  V83_SHAPES, SHIELD_STYLE_V83, helmShapeOf, armorShapeOf, glovesShapeOf, bootsShapeOf, weaponShapeOf, weaponSuppressesShield, autoShieldShapeOf,
};
