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

export function shieldStyleOf(gear, cls) {
  const base = String(cls || '').trim().toLowerCase();
  const best = maxEquippedGrade(gear) || 'common';
  const style = SHIELD_STYLES[best] || SHIELD_STYLES.common;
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
};
