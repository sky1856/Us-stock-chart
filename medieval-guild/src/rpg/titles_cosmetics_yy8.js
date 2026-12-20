// YY8 — 플레이어 칭호 20종 · 망토/오라 외형 도감 데이터
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 검증을 대체하지 않는다.
// 외형(망토/오라)은 전투 수치 없음(cosmeticOnly). 칭호 보너스는 등급별 상한 내 소폭만 허용한다.
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});
export const GRADES = Object.freeze(['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic']);
export const TITLE_CATEGORIES = Object.freeze(['combat', 'exploration', 'social', 'wealth', 'legend']);
export const COSMETIC_KINDS = Object.freeze(['cape', 'aura']);
export const ELEMENTS = Object.freeze(['none', 'flame', 'frost', 'arcane', 'shadow', 'holy', 'nature', 'storm']);
// 칭호 획득 조건 유형 → 허용 대상 등록 목록 (미등록 유형/대상 거부)
export const CONDITION_TARGETS = Object.freeze({
  boss_defeat: Object.freeze(['blood_lord', 'fallen_archbishop', 'abyss_avatar']),
  zone_visit: Object.freeze(['arden_town', 'blood_wasteland', 'cursed_forest', 'catacombs', 'harbor_fortress', 'snow_highlands']),
  quest_complete: Object.freeze(['act1_finale', 'act2_finale', 'act3_finale', 'guild_board_weekly']),
  level_reach: Object.freeze(['hero']),
  monster_kill: Object.freeze(['any', 'elite', 'boss']),
  gold_earn: Object.freeze(['silver_total']),
  item_collect: Object.freeze(['legendary_any', 'relic_any', 'material_any']),
  companion_affinity: Object.freeze(['any_companion']),
});
export const CONDITION_TYPES = Object.freeze(Object.keys(CONDITION_TARGETS));
export const CAPS = Object.freeze({
  threshold: 1000000, level: 60,
  titleBonusPctByGrade: Object.freeze({ common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 5, mythic: 5 }),
  particlesDesktop: 240, particlesMobile: 90, emissive: 2,
  capeTrisDesktop: 6000, capeTrisMobile: 2400,
});
const GRADE_SET = new Set(GRADES), CAT_SET = new Set(TITLE_CATEGORIES),
  KIND_SET = new Set(COSMETIC_KINDS), ELEM_SET = new Set(ELEMENTS);

const T = (id, nameKo, category, grade, type, targetId, threshold, bonusPct) => Object.freeze({
  id, nameKo, category, grade, bonusPct,
  condition: Object.freeze({ type, targetId, threshold }),
});
export const TITLES = Object.freeze([
  T('title_novice', '새내기 모험가', 'exploration', 'common', 'level_reach', 'hero', 1, 0),
  T('title_salt_peddler', '소금 행상', 'wealth', 'common', 'gold_earn', 'silver_total', 1000, 0),
  T('title_town_helper', '마을의 조력자', 'social', 'common', 'quest_complete', 'guild_board_weekly', 1, 0),
  T('title_wasteland_walker', '황야의 방랑자', 'exploration', 'uncommon', 'zone_visit', 'blood_wasteland', 1, 1),
  T('title_monster_hunter', '몬스터 사냥꾼', 'combat', 'uncommon', 'monster_kill', 'any', 500, 1),
  T('title_forest_guide', '저주받은 숲의 길잡이', 'exploration', 'uncommon', 'zone_visit', 'cursed_forest', 1, 1),
  T('title_companion_friend', '동료의 벗', 'social', 'uncommon', 'companion_affinity', 'any_companion', 50, 1),
  T('title_catacomb_delver', '카타콤 탐사자', 'exploration', 'rare', 'zone_visit', 'catacombs', 1, 2),
  T('title_elite_slayer', '정예 처단자', 'combat', 'rare', 'monster_kill', 'elite', 100, 2),
  T('title_relic_collector', '유물 수집가', 'wealth', 'rare', 'item_collect', 'relic_any', 10, 2),
  T('title_blood_lord_slayer', '피의 군주를 쓰러뜨린 자', 'combat', 'epic', 'boss_defeat', 'blood_lord', 1, 3),
  T('title_harbor_champion', '항구의 챔피언', 'combat', 'epic', 'zone_visit', 'harbor_fortress', 1, 3),
  T('title_gold_tycoon', '소금 거상', 'wealth', 'epic', 'gold_earn', 'silver_total', 100000, 3),
  T('title_beloved_leader', '사랑받는 대장', 'social', 'epic', 'companion_affinity', 'any_companion', 100, 3),
  T('title_archbishop_slayer', '타락한 대주교의 심판자', 'combat', 'legendary', 'boss_defeat', 'fallen_archbishop', 1, 5),
  T('title_snow_conqueror', '설산 정복자', 'exploration', 'legendary', 'zone_visit', 'snow_highlands', 1, 5),
  T('title_legendary_collector', '전설 수집가', 'wealth', 'legendary', 'item_collect', 'legendary_any', 20, 5),
  T('title_act3_hero', '3막의 영웅', 'legend', 'legendary', 'quest_complete', 'act3_finale', 1, 5),
  T('title_abyss_slayer', '심연을 베어낸 자', 'legend', 'mythic', 'boss_defeat', 'abyss_avatar', 1, 5),
  T('title_dark_salt_legend', '다크 솔트의 전설', 'legend', 'mythic', 'level_reach', 'hero', 60, 5),
]);
export const TITLE_IDS = Object.freeze(TITLES.map(t => t.id));

const C = (id, nameKo, kind, grade, element, colorHex, particlesDesktop, particlesMobile, emissive, trisDesktop, trisMobile) => Object.freeze({
  id, nameKo, kind, grade, element, colorHex, cosmeticOnly: true,
  render: Object.freeze({ particlesDesktop, particlesMobile, emissive, trisDesktop, trisMobile }),
});
export const CAPES = Object.freeze([
  C('cape_traveler', '여행자의 망토', 'cape', 'common', 'none', '#6b5a44', 0, 0, 0, 1200, 600),
  C('cape_salt_trader', '소금 상인의 망토', 'cape', 'uncommon', 'none', '#c9b896', 10, 4, 0.1, 1800, 900),
  C('cape_forest_ranger', '숲 파수꾼의 망토', 'cape', 'rare', 'nature', '#2e5d3a', 40, 16, 0.3, 2600, 1200),
  C('cape_ember', '잿불 망토', 'cape', 'rare', 'flame', '#8a2f1b', 60, 24, 0.8, 2800, 1300),
  C('cape_frostweave', '서리실 망토', 'cape', 'epic', 'frost', '#7fb6c9', 80, 32, 0.9, 3400, 1600),
  C('cape_shadow', '그림자 망토', 'cape', 'epic', 'shadow', '#1c1a26', 70, 28, 0.6, 3200, 1500),
  C('cape_arcane', '비전 망토', 'cape', 'epic', 'arcane', '#5a3d99', 90, 36, 1.1, 3600, 1700),
  C('cape_holy', '성광 망토', 'cape', 'legendary', 'holy', '#e8d9a0', 120, 48, 1.4, 4400, 2000),
  C('cape_stormlord', '폭풍군주의 망토', 'cape', 'legendary', 'storm', '#33506e', 130, 52, 1.2, 4600, 2100),
  C('cape_abyss', '심연의 망토', 'cape', 'mythic', 'shadow', '#0d0a18', 160, 64, 1.8, 5600, 2300),
]);
export const AURAS = Object.freeze([
  C('aura_faint', '희미한 기운', 'aura', 'common', 'none', '#aaaaaa', 20, 8, 0.2, 0, 0),
  C('aura_salt_glint', '소금 반짝임', 'aura', 'uncommon', 'none', '#e6ddc4', 30, 12, 0.4, 0, 0),
  C('aura_leaf', '잎사귀 오라', 'aura', 'rare', 'nature', '#4d8a52', 60, 24, 0.6, 0, 0),
  C('aura_ember', '잿불 오라', 'aura', 'rare', 'flame', '#d96a2b', 70, 28, 0.9, 0, 0),
  C('aura_frost', '서리 오라', 'aura', 'epic', 'frost', '#9fd4e8', 90, 36, 1.0, 0, 0),
  C('aura_arcane', '비전 오라', 'aura', 'epic', 'arcane', '#8a5fd6', 100, 40, 1.2, 0, 0),
  C('aura_shadow', '그림자 오라', 'aura', 'epic', 'shadow', '#3a3350', 90, 36, 0.8, 0, 0),
  C('aura_holy', '성광 오라', 'aura', 'legendary', 'holy', '#f2e2a8', 140, 56, 1.5, 0, 0),
  C('aura_storm', '폭풍 오라', 'aura', 'legendary', 'storm', '#5d84a8', 150, 60, 1.3, 0, 0),
  C('aura_abyss', '심연 오라', 'aura', 'mythic', 'shadow', '#241a3d', 180, 72, 1.9, 0, 0),
]);
export const COSMETICS = Object.freeze([...CAPES, ...AURAS]);
export const CAPE_IDS = Object.freeze(CAPES.map(c => c.id));
export const AURA_IDS = Object.freeze(AURAS.map(c => c.id));
const TITLE_SET = new Set(TITLE_IDS), CAPE_SET = new Set(CAPE_IDS), AURA_SET = new Set(AURA_IDS);

// ---- fail-closed descriptor snapshot (getter 미실행) ----
function isPlain(o) { if (!o || typeof o !== 'object' || Array.isArray(o)) return false; const p = Object.getPrototypeOf(o); return p === Object.prototype || p === null; }
function snap(v, seen = new Set()) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return { ok: true, value: v };
  if (typeof v === 'number') return Number.isFinite(v) ? { ok: true, value: v } : { ok: false };
  if (Array.isArray(v)) {
    if (seen.has(v)) return { ok: false }; seen.add(v);
    if (Object.keys(v).length !== v.length) return { ok: false };
    const out = [];
    for (let i = 0; i < v.length; i++) { const d = Object.getOwnPropertyDescriptor(v, i); if (!d || !('value' in d)) return { ok: false }; const s = snap(d.value, seen); if (!s.ok) return { ok: false }; out.push(s.value); }
    seen.delete(v); return { ok: true, value: out };
  }
  if (isPlain(v)) {
    if (seen.has(v)) return { ok: false }; seen.add(v);
    const out = {};
    for (const k of Object.keys(v)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return { ok: false };
      const d = Object.getOwnPropertyDescriptor(v, k); if (!d || !('value' in d)) return { ok: false };
      const s = snap(d.value, seen); if (!s.ok) return { ok: false }; out[k] = s.value;
    }
    seen.delete(v); return { ok: true, value: out };
  }
  return { ok: false };
}
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const hasKorean = s => typeof s === 'string' && /[가-힣]/.test(s) && s.length <= 40 && !/[A-Za-z]/.test(s);
const ID_RE = /^[a-z][a-z0-9_]{2,48}$/;

export function validateTitle(input) {
  const s = snap(input); if (!s.ok) return { ok: false, errors: ['polluted-input'] };
  const t = s.value, e = [];
  if (!isPlain(t)) return { ok: false, errors: ['not-object'] };
  if (typeof t.id !== 'string' || !ID_RE.test(t.id)) e.push('id');
  if (!hasKorean(t.nameKo)) e.push('nameKo');
  if (!CAT_SET.has(t.category)) e.push('category');
  if (!GRADE_SET.has(t.grade)) e.push('grade');
  else if (!isInt(t.bonusPct, 0, CAPS.titleBonusPctByGrade[t.grade])) e.push('bonusPct-over-grade-cap');
  const c = t.condition;
  if (!isPlain(c) || !Object.prototype.hasOwnProperty.call(CONDITION_TARGETS, c.type)) e.push('condition-type');
  else {
    if (!CONDITION_TARGETS[c.type].includes(c.targetId)) e.push('condition-target');
    const hi = c.type === 'level_reach' ? CAPS.level : CAPS.threshold;
    if (!isInt(c.threshold, 1, hi)) e.push('condition-threshold');
  }
  return { ok: e.length === 0, errors: e };
}

export function validateCosmetic(input) {
  const s = snap(input); if (!s.ok) return { ok: false, errors: ['polluted-input'] };
  const c = s.value, e = [];
  if (!isPlain(c)) return { ok: false, errors: ['not-object'] };
  if (typeof c.id !== 'string' || !ID_RE.test(c.id)) e.push('id');
  if (!hasKorean(c.nameKo)) e.push('nameKo');
  if (!KIND_SET.has(c.kind)) e.push('kind');
  if (!GRADE_SET.has(c.grade)) e.push('grade');
  if (!ELEM_SET.has(c.element)) e.push('element');
  if (typeof c.colorHex !== 'string' || !/^#[0-9a-f]{6}$/.test(c.colorHex)) e.push('colorHex');
  if (c.cosmeticOnly !== true) e.push('cosmeticOnly');
  const r = c.render;
  if (!isPlain(r)) e.push('render');
  else {
    if (!isInt(r.particlesDesktop, 0, CAPS.particlesDesktop)) e.push('particlesDesktop');
    if (!isInt(r.particlesMobile, 0, CAPS.particlesMobile)) e.push('particlesMobile');
    if (isInt(r.particlesDesktop, 0, CAPS.particlesDesktop) && isInt(r.particlesMobile, 0, CAPS.particlesMobile) && r.particlesMobile > r.particlesDesktop) e.push('particles-mobile-over-desktop');
    if (!isNum(r.emissive, 0, CAPS.emissive)) e.push('emissive');
    if (!isInt(r.trisDesktop, 0, CAPS.capeTrisDesktop)) e.push('trisDesktop');
    if (!isInt(r.trisMobile, 0, CAPS.capeTrisMobile)) e.push('trisMobile');
    if (isInt(r.trisDesktop, 0, CAPS.capeTrisDesktop) && isInt(r.trisMobile, 0, CAPS.capeTrisMobile) && r.trisMobile > r.trisDesktop) e.push('tris-mobile-over-desktop');
    if (c.kind === 'aura' && (r.trisDesktop !== 0 || r.trisMobile !== 0)) e.push('aura-tris-must-be-0');
    if (c.kind === 'cape' && r.trisDesktop < 1) e.push('cape-tris-required');
  }
  return { ok: e.length === 0, errors: e };
}

export function validateCatalog(titles = TITLES, capes = CAPES, auras = AURAS) {
  const st = snap(titles), sc = snap(capes), sa = snap(auras);
  if (!st.ok || !sc.ok || !sa.ok) return { ok: false, errors: ['polluted-input'] };
  const e = [];
  if (!Array.isArray(st.value) || st.value.length !== 20) e.push('titles-count-20');
  if (!Array.isArray(sc.value) || sc.value.length !== 10) e.push('capes-count-10');
  if (!Array.isArray(sa.value) || sa.value.length !== 10) e.push('auras-count-10');
  if (e.length) return { ok: false, errors: e };
  const ids = new Set(), names = new Set();
  for (const t of st.value) { const v = validateTitle(t); if (!v.ok) e.push(`title:${t && t.id}`); if (ids.has(t.id)) e.push('title-duplicate-id'); ids.add(t.id); if (names.has(t.nameKo)) e.push('title-duplicate-name'); names.add(t.nameKo); }
  for (const c of sc.value) { if (c.kind !== 'cape') e.push('cape-kind'); const v = validateCosmetic(c); if (!v.ok) e.push(`cape:${c && c.id}`); if (ids.has(c.id)) e.push('cosmetic-duplicate-id'); ids.add(c.id); }
  for (const c of sa.value) { if (c.kind !== 'aura') e.push('aura-kind'); const v = validateCosmetic(c); if (!v.ok) e.push(`aura:${c && c.id}`); if (ids.has(c.id)) e.push('cosmetic-duplicate-id'); ids.add(c.id); }
  // 등급 분포: 칭호는 전 등급 최소 1종, 신화 칭호는 legend 카테고리만
  for (const g of GRADES) if (!st.value.some(t => t.grade === g)) e.push(`title-grade-missing:${g}`);
  for (const t of st.value) if (t.grade === 'mythic' && t.category !== 'legend') e.push('mythic-title-not-legend');
  return { ok: e.length === 0, errors: e };
}

export function getTitle(id) { return typeof id === 'string' && TITLE_SET.has(id) ? TITLES.find(t => t.id === id) : null; }
export function getCosmetic(id) {
  if (typeof id !== 'string') return null;
  if (CAPE_SET.has(id)) return CAPES.find(c => c.id === id);
  if (AURA_SET.has(id)) return AURAS.find(c => c.id === id);
  return null;
}
export function listTitles(filter) {
  if (filter === undefined) return [...TITLES];
  const s = snap(filter); if (!s.ok || !isPlain(s.value)) return null;
  const f = s.value;
  if (f.category !== undefined && !CAT_SET.has(f.category)) return null;
  if (f.grade !== undefined && !GRADE_SET.has(f.grade)) return null;
  return TITLES.filter(t => (f.category === undefined || t.category === f.category) && (f.grade === undefined || t.grade === f.grade));
}
export function listCosmetics(filter) {
  if (filter === undefined) return [...COSMETICS];
  const s = snap(filter); if (!s.ok || !isPlain(s.value)) return null;
  const f = s.value;
  if (f.kind !== undefined && !KIND_SET.has(f.kind)) return null;
  if (f.grade !== undefined && !GRADE_SET.has(f.grade)) return null;
  if (f.element !== undefined && !ELEM_SET.has(f.element)) return null;
  return COSMETICS.filter(c => (f.kind === undefined || c.kind === f.kind) && (f.grade === undefined || c.grade === f.grade) && (f.element === undefined || c.element === f.element));
}

// 칭호 획득 진행도: progress = { [conditionType]: { [targetId]: value } } 형태만 허용
export function planTitleProgress(input) {
  const s = snap(input); if (!s.ok || !isPlain(s.value)) return { ok: false, errors: ['polluted-input'] };
  const { titleId, progress } = s.value;
  const title = getTitle(titleId);
  if (!title) return { ok: false, errors: ['unregistered-title'] };
  if (!isPlain(progress)) return { ok: false, errors: ['progress-not-object'] };
  for (const [type, byTarget] of Object.entries(progress)) {
    if (!Object.prototype.hasOwnProperty.call(CONDITION_TARGETS, type) || !isPlain(byTarget)) return { ok: false, errors: ['progress-type'] };
    for (const [targetId, value] of Object.entries(byTarget)) {
      if (!CONDITION_TARGETS[type].includes(targetId) || !isInt(value, 0, CAPS.threshold)) return { ok: false, errors: ['progress-value'] };
    }
  }
  const current = (progress[title.condition.type] && progress[title.condition.type][title.condition.targetId]) || 0;
  const threshold = title.condition.threshold;
  return {
    ok: true, titleId, current: Math.min(current, threshold), threshold,
    unlocked: current >= threshold,
    remaining: Math.max(0, threshold - current),
    ratioPct: Math.floor(Math.min(current, threshold) * 100 / threshold),
  };
}

// 칭호/망토/오라 장착 계획: 보유 목록 대조, 슬롯당 1개, 외형 수치 없음 명시
export function planEquipCosmetics(input) {
  const s = snap(input); if (!s.ok || !isPlain(s.value)) return { ok: false, errors: ['polluted-input'], equipNothing: true };
  const { ownedTitleIds, ownedCapeIds, ownedAuraIds, titleId, capeId, auraId } = s.value;
  const checkOwned = (list, set) => Array.isArray(list) && list.length <= 100 && list.every(id => typeof id === 'string' && set.has(id)) && new Set(list).size === list.length;
  if (!checkOwned(ownedTitleIds, TITLE_SET) || !checkOwned(ownedCapeIds, CAPE_SET) || !checkOwned(ownedAuraIds, AURA_SET)) {
    return { ok: false, errors: ['owned-list-invalid'], equipNothing: true };
  }
  const pick = (id, set, owned) => id === null || id === undefined ? null : (typeof id === 'string' && set.has(id) && owned.includes(id) ? id : undefined);
  const title = pick(titleId, TITLE_SET, ownedTitleIds);
  const cape = pick(capeId, CAPE_SET, ownedCapeIds);
  const aura = pick(auraId, AURA_SET, ownedAuraIds);
  if (title === undefined || cape === undefined || aura === undefined) return { ok: false, errors: ['not-owned-or-unregistered'], equipNothing: true };
  const capeObj = cape ? getCosmetic(cape) : null, auraObj = aura ? getCosmetic(aura) : null;
  return {
    ok: true,
    equipped: { titleId: title, capeId: cape, auraId: aura },
    titleBonusPct: title ? getTitle(title).bonusPct : 0,
    cosmeticOnly: true,
    particles: {
      desktop: (capeObj ? capeObj.render.particlesDesktop : 0) + (auraObj ? auraObj.render.particlesDesktop : 0),
      mobile: (capeObj ? capeObj.render.particlesMobile : 0) + (auraObj ? auraObj.render.particlesMobile : 0),
    },
    saveShape: 'equippedTitleId+equippedCapeId+equippedAuraId (제안 슬롯, 현행 세이브 마이그레이션 별도 검증)',
  };
}
