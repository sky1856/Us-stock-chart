// act1_rank_titles.js — 《다크 솔트: 꺼져가는 등불의 순례》 직위(작위) 승급 · 수집형 칭호 · 병력/공성 해금 & 2.5초 앤틱골드 명조 서임 배너 모듈
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 확정 규칙(2026-12-25, notes/darksalt-lantern-pilgrimage-plan.md 「👑 직위(작위) 승급 & 병력 모집 해금」):
//   1) 5단계 직위(작위) — 단일 기준표 RANKS / RANK_ORDER:
//        Lv.1  youth           고향의 청년 (평민)            솔로+강아지 · 표시 없음 · 병력/방어/공성 전부 잠김
//        Lv.2  pilgrim_knight  수습 순례 기사                정찰대장 격파+첫 군마 · 은빛 방패 문장 · 동료 3인+여관 용병 소규모
//        Lv.3  baron           남작                          목책 주둔지 성주 · 앤틱골드 문장+망토·성문 가문 깃발 · canRecruitTroops ✓ · wallDefense ✓
//        Lv.4  count_lord      백작 · 대성주                 석조 요새 완성 · 금장 테두리+「영주님!」+군마 황금 마갑 · 중기병대 · siegeOffense ✓
//        Lv.5  hero_duke       왕국의 영웅 → 공작(부마)      왕 구출+혼인 · 성광 리본+왕실 망토 버클+종소리·환호 · 대형 트레뷰셋 지원
//   2) 수집형 칭호 TITLE_CATALOG 8종 — 장착 1슬롯(equipTitle) + 미세 패시브(passive)
//   3) 서임 배너: 풀스크린 앤틱골드 명조(Noto Serif KR) 2.5초(CEREMONY_DURATION_MS = 2500) HTML/CSS 헬퍼
//        createCeremonyBanner({ document, durationMs }) → { show(rankId,{hold}), hide(), isActive(), destroy() }
//      0원 웹오디오 북/나팔 팡파르 옵션: createRankFanfare({ enabled }) → { play(rankId), stop(), setEnabled(bool) }
//   4) 공개 API (본편 act1.html 에 다음 PR에서 1줄로 붙인다):
//        const rt = createRankTitleState({ rankId: 'youth', unlockedTitles: [], equippedTitleId: null });
//        rt.getRank() · rt.promoteTo('baron') · rt.canRecruitTroops() · rt.canBuildWallDefense() · rt.canBuildSiegeOffense()
//        rt.unlockTitle('dog_hunter') · rt.equipTitle('dog_hunter') · rt.getHudBadge() · rt.triggerCeremony('baron')
//   5) 미리보기: medieval-guild/rank-preview.html · QA: medieval-guild/qa/test_rank_titles.js
// ─────────────────────────────────────────────────────────────────────────────
// · 금지/부작용 없음: 의존성 0(정적 import 0) · 무작위 난수 0(결정적) · DOM/WebAudio 는 있을 때만 사용,
//   Node 헤드리스에서도 전부 동작. 승급은 앞으로만(역행 방지) — 잘못된 ID/NaN 는 상태를 바꾸지 않는다.
// ─────────────────────────────────────────────────────────────────────────────
export const MODULE_ID = 'act1_rank_titles';
export const MODULE_VERSION = '1.0.0';
export const MAX_RANK_LEVEL = 5;
export const MAX_EQUIPPED_TITLES = 1;
export const CEREMONY_DURATION_MS = 2500;
export const CEREMONY_STYLE_ID = 'rc-banner-styles';
export const CEREMONY_FONT_LINK_ID = 'rc-banner-font';
export const CEREMONY_HOST_ID = 'rcBannerHost';
export const CEREMONY_FONT_FAMILY = "'Noto Serif KR', 'Nanum Myeongjo', 'Apple SD Gothic Neo', serif";
export const CEREMONY_FONT_HREF = 'https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@600;700;800;900&display=swap';
export const DEFAULT_RANK_ID = 'youth';

/* ═══════════════════════════════════════════════════════════════════════════
   안전 헬퍼 — 프로토타입 오염 키(constructor·__proto__ 등) 차단 · 깊은 동결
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

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* ═══════════════════════════════════════════════════════════════════════════
   단일 기준표 ① — 5단계 직위(작위) & 해금 게이트
   ═══════════════════════════════════════════════════════════════════════════ */
export const RANK_ORDER = deepFreeze(['youth', 'pilgrim_knight', 'baron', 'count_lord', 'hero_duke']);

export const RANKS = deepFreeze({
  youth: {
    id: 'youth', level: 1,
    nameKo: '고향의 청년', shortNameKo: '고향의 청년', tierKo: '평민',
    aliases: ['고향의 청년', '청년', '평민'],
    chapterKo: '1막', chapterLabelKo: '1막 · 오두막과 고향 마을',
    requirementKo: '오두막에서 홀로 출발',
    heraldryKo: '표시 없음 — 담백한 출발',
    visualKo: '표시 없음',
    companionsKo: '솔로 + 강아지',
    troopsKo: '병력 모집 불가 (솔로 + 강아지)',
    wallDefenseKo: '성벽 방어 무기 잠김',
    siegeOffenseKo: '공격 공성병기 잠김',
    badge: { show: false, kind: 'none', glyph: '', labelKo: '표시 없음' },
    showFamilyFlag: false, showCape: false, goldTrim: false, saluteKo: null, royalBuckle: false, bellCheer: false,
    canRecruitTroops: false, wallDefense: false, siegeOffense: false,
    accent: '#b9c2cc', accentDeep: '#5a6472',
    ceremony: {
      kickerKo: '여정의 시작 · 제1막',
      lineKo: '고향의 오두막에서 홀로 첫 발을 내딛다',
      unlockKo: '솔로 + 강아지 — 병력 모집은 아직 잠겨 있다',
      sublineKo: '표시 없음 · 담백한 출발',
      glyph: '🏕️', fanfare: 'horn_single'
    }
  },
  pilgrim_knight: {
    id: 'pilgrim_knight', level: 2,
    nameKo: '수습 순례 기사', shortNameKo: '수습 순례 기사', tierKo: '수습 기사',
    aliases: ['수습 순례 기사', '순례 기사'],
    chapterKo: '2막', chapterLabelKo: '2막 · 안개 수도원과 첫 군마',
    requirementKo: '정찰대장 격파 + 첫 군마',
    heraldryKo: '은빛 방패 문장',
    visualKo: '이름 옆 작은 은빛 방패 문장',
    companionsKo: '동료 3인 + 여관 용병 소규모',
    troopsKo: '동료 3인 + 여관 용병 소규모 (병력 모집 잠김)',
    wallDefenseKo: '성벽 방어 무기 잠김',
    siegeOffenseKo: '공격 공성병기 잠김',
    badge: { show: true, kind: 'silver_shield', glyph: '🛡️', labelKo: '은빛 방패 문장' },
    showFamilyFlag: false, showCape: false, goldTrim: false, saluteKo: null, royalBuckle: false, bellCheer: false,
    canRecruitTroops: false, wallDefense: false, siegeOffense: false,
    accent: '#cfd9e6', accentDeep: '#5d6b7d',
    ceremony: {
      kickerKo: '서임 · 제2막',
      lineKo: '정찰대장을 꺾고 첫 군마에 올랐다',
      unlockKo: '동료 3인 · 여관 용병 소규모 합류',
      sublineKo: '작은 은빛 방패 문장 · 첫 군마',
      glyph: '🛡️', fanfare: 'trumpet_two'
    }
  },
  baron: {
    id: 'baron', level: 3,
    nameKo: '남작', shortNameKo: '남작', tierKo: '성주',
    aliases: ['남작', '성주'],
    chapterKo: '3막', chapterLabelKo: '3막 · 목책 주둔지 성주',
    requirementKo: '목책 주둔지 성주',
    heraldryKo: '앤틱골드 문장 + 망토 · 성문 가문 깃발',
    visualKo: '앤틱골드 문장 + 망토 · 성문 가문 깃발 게양',
    companionsKo: '창병 · 궁수 수비대 모집',
    troopsKo: '창병 · 궁수 수비대 모집 해금',
    wallDefenseKo: '화살 발사대 · 수성 발리스타 · 끓는 기름 슬롯 해금',
    siegeOffenseKo: '공격 공성병기 잠김 (백작 · 대성주 해금)',
    badge: { show: true, kind: 'antique_gold', glyph: '⚜️', labelKo: '앤틱골드 문장' },
    showFamilyFlag: true, showCape: true, goldTrim: false, saluteKo: null, royalBuckle: false, bellCheer: false,
    canRecruitTroops: true, wallDefense: true, siegeOffense: false,
    accent: '#d9b05f', accentDeep: '#7a5520',
    ceremony: {
      kickerKo: '서임 · 제3막',
      lineKo: '목책 주둔지의 성주가 되다',
      unlockKo: '병력 모집 해금 · 성벽 방어 무기 해금',
      sublineKo: '앤틱골드 문장 + 망토 · 성문 가문 깃발',
      glyph: '⚜️', fanfare: 'drum_trumpet'
    }
  },
  count_lord: {
    id: 'count_lord', level: 4,
    nameKo: '백작 · 대성주', shortNameKo: '백작', tierKo: '대성주',
    aliases: ['백작 · 대성주', '백작', '대성주'],
    chapterKo: '4막', chapterLabelKo: '4막 · 석조 요새 완성',
    requirementKo: '석조 요새 완성',
    heraldryKo: '금장 테두리 + 주민 경례 "영주님!" + 군마 황금 마갑',
    visualKo: '금장 테두리 · 주민 경례 "영주님!" · 군마 황금 마갑',
    companionsKo: '정예 방패병 · 장궁병 + 중기병대 창설',
    troopsKo: '정예 방패병 · 장궁병 + 중기병대 창설',
    wallDefenseKo: '성벽 방어 무기 슬롯 유지',
    siegeOffenseKo: '충차 · 발리스타 · 투석기 제작 · 편성 해금',
    badge: { show: true, kind: 'gold_frame', glyph: '👑', labelKo: '금장 테두리' },
    showFamilyFlag: true, showCape: true, goldTrim: true, saluteKo: '영주님!', royalBuckle: false, bellCheer: false,
    canRecruitTroops: true, wallDefense: true, siegeOffense: true,
    accent: '#f2c96b', accentDeep: '#8a5f1c',
    ceremony: {
      kickerKo: '서임 · 제4막',
      lineKo: '석조 요새를 완성한 대성주',
      unlockKo: '공격 공성병기 해금 · 중기병대 창설',
      sublineKo: '금장 테두리 · 「영주님!」 경례 · 군마 황금 마갑',
      glyph: '👑', fanfare: 'drum_trumpet_long'
    }
  },
  hero_duke: {
    id: 'hero_duke', level: 5,
    nameKo: '왕국의 영웅 → 공작(부마)', shortNameKo: '공작(부마)', tierKo: '부마 · 공작',
    aliases: ['왕국의 영웅 → 공작(부마)', '왕국의 영웅', '공작(부마)', '공작', '부마'],
    chapterKo: '5막', chapterLabelKo: '5막 ~ 엔딩 · 아르덴 성채와 왕실 혼인',
    requirementKo: '왕 구출 + 혼인',
    heraldryKo: '성광 리본 칭호 + 왕실 망토 버클 + 종소리 · 관중 환호',
    visualKo: '성광 리본 칭호 · 왕실 망토 버클 · 종소리와 환호',
    companionsKo: '아르덴 근위기사단 + 대형 트레뷰셋 지원',
    troopsKo: '아르덴 근위기사단 지원 · 중기병대 유지',
    wallDefenseKo: '성벽 방어 무기 슬롯 유지',
    siegeOffenseKo: '왕국 지원 대형 트레뷰셋 합류',
    badge: { show: true, kind: 'starlight_ribbon', glyph: '🌟', labelKo: '성광 리본 칭호' },
    showFamilyFlag: true, showCape: true, goldTrim: true, saluteKo: '영주님!', royalBuckle: true, bellCheer: true,
    canRecruitTroops: true, wallDefense: true, siegeOffense: true,
    accent: '#ffe9a8', accentDeep: '#a67a2a',
    ceremony: {
      kickerKo: '서임 · 제5막 ~ 엔딩',
      lineKo: '왕을 구하고 공주와 혼인하다',
      unlockKo: '대형 트레뷰셋 · 아르덴 근위기사단 지원',
      sublineKo: '성광 리본 칭호 · 왕실 망토 버클 · 종소리와 환호',
      glyph: '🌟', fanfare: 'bell_fanfare'
    }
  }
});

/** 해금 게이트 단일 기준표 — 병력 모집·성벽 방어는 남작(3), 공성 공격은 백작 · 대성주(4), 대형 트레뷰셋은 영웅(5). */
export const UNLOCK_GATES = deepFreeze({
  canRecruitTroops: {
    key: 'canRecruitTroops', icon: '⚔️', labelKo: '병력 모집',
    fromRankId: 'baron', fromLevel: 3, fromRankKo: '남작', fromShortKo: '남작',
    controlKo: '병력 모집 버튼',
    descriptionKo: '창병 · 궁수 수비대 모집 버튼 해금'
  },
  wallDefense: {
    key: 'wallDefense', icon: '🏹', labelKo: '성벽 방어 무기',
    fromRankId: 'baron', fromLevel: 3, fromRankKo: '남작', fromShortKo: '남작',
    controlKo: '성벽 방어 무기 슬롯',
    descriptionKo: '화살 발사대 · 수성 발리스타 · 끓는 기름 슬롯 해금'
  },
  siegeOffense: {
    key: 'siegeOffense', icon: '🪨', labelKo: '공격 공성병기',
    fromRankId: 'count_lord', fromLevel: 4, fromRankKo: '백작 · 대성주', fromShortKo: '백작 · 대성주',
    controlKo: '공성병기 제작 · 편성',
    descriptionKo: '충차 · 발리스타 · 투석기 제작 · 편성 해금'
  },
  royalTrebuchet: {
    key: 'royalTrebuchet', icon: '🏰', labelKo: '왕국 지원 대형 트레뷰셋',
    fromRankId: 'hero_duke', fromLevel: 5, fromRankKo: '왕국의 영웅 → 공작(부마)', fromShortKo: '영웅 → 공작',
    controlKo: '대형 트레뷰셋 지원',
    descriptionKo: '왕국 지원 대형 트레뷰셋 합류'
  }
});

export const GATE_ORDER = deepFreeze(['canRecruitTroops', 'wallDefense', 'siegeOffense', 'royalTrebuchet']);

/* ═══════════════════════════════════════════════════════════════════════════
   단일 기준표 ② — 수집형 칭호 TITLE_CATALOG (장착 1슬롯 + 미세 패시브)
   ═══════════════════════════════════════════════════════════════════════════ */
export const TITLE_CATALOG = deepFreeze([
  {
    id: 'dog_hunter', nameKo: '들개 사냥꾼', icon: '🐺',
    conditionKo: '1막 초보 사냥터에서 들개 10마리 처치',
    condition: { counter: 'dogs_defeated', target: 10 },
    passiveKo: '야수형 적에게 주는 피해 +5%',
    passive: { stat: 'damage_vs_beasts', value: 0.05, unit: 'pct' }
  },
  {
    id: 'lantern_lighter', nameKo: '등불을 밝힌 자', icon: '🏮',
    conditionKo: '꺼진 등불 · 성화 3곳 점화',
    condition: { counter: 'lanterns_lit', target: 3 },
    passiveKo: '등불 시야 +10%',
    passive: { stat: 'lantern_vision', value: 0.10, unit: 'pct' }
  },
  {
    id: 'ash_inn_regular', nameKo: '잿빛 여관의 단골', icon: '🍺',
    conditionKo: '제1장 잿빛 여관 5회 방문',
    condition: { counter: 'ash_inn_visits', target: 5 },
    passiveKo: '여관 휴식 · 소문 비용 -10%',
    passive: { stat: 'inn_cost', value: -0.10, unit: 'pct' }
  },
  {
    id: 'in_fathers_name', nameKo: '아버지의 이름으로', icon: '⚔️',
    conditionKo: '아버지의 유품을 Lv 12 「연마된 가문의 검」으로 강화',
    condition: { counter: 'heirloom_level', target: 12 },
    passiveKo: '가문 무기(아버지의 유품) 공격력 +3%',
    passive: { stat: 'heirloom_attack', value: 0.03, unit: 'pct' }
  },
  {
    id: 'wall_guardian', nameKo: '성벽의 수호자', icon: '🛡️',
    conditionKo: '성 방어전 3회 승리',
    condition: { counter: 'siege_defense_wins', target: 3 },
    passiveKo: '성벽 내구도 +5%',
    passive: { stat: 'wall_durability', value: 0.05, unit: 'pct' }
  },
  {
    id: 'dawn_knight', nameKo: '여명의 기사', icon: '🌅',
    conditionKo: '「여명의 유품」(Lv 45) 각성',
    condition: { counter: 'heirloom_level', target: 45 },
    passiveKo: '신성 피해 +5%',
    passive: { stat: 'holy_damage', value: 0.05, unit: 'pct' }
  },
  {
    id: 'campfire_friend', nameKo: '모닥불의 벗', icon: '🐕',
    conditionKo: '모닥불 강아지 쓰다듬기 10회',
    condition: { counter: 'dog_pets', target: 10 },
    passiveKo: '강아지 보물 탐지 범위 +15%',
    passive: { stat: 'dog_treasure_range', value: 0.15, unit: 'pct' }
  },
  {
    id: 'chain_breaker', nameKo: '사슬을 끊은 자', icon: '✨',
    conditionKo: '아버지의 영혼을 구원하고 대성채 결전 승리',
    condition: { flag: 'father_soul_freed' },
    passiveKo: '모든 피해 +2%',
    passive: { stat: 'all_damage', value: 0.02, unit: 'pct' }
  }
]);

export const TITLE_ORDER = deepFreeze(TITLE_CATALOG.map((t) => t.id));
const TITLES_BY_ID = deepFreeze(TITLE_CATALOG.reduce((acc, t) => { acc[t.id] = t; return acc; }, Object.create(null)));

/* ═══════════════════════════════════════════════════════════════════════════
   ID 해석 · 순수 게이트 함수 (잘못된 ID/NaN/프로토타입 키 → null/false)
   ═══════════════════════════════════════════════════════════════════════════ */
export function resolveRankKey(rankId) {
  if (typeof rankId === 'number') {
    if (!Number.isInteger(rankId) || rankId < 1 || rankId > RANK_ORDER.length) return null;
    return RANK_ORDER[rankId - 1];
  }
  if (typeof rankId !== 'string') return null;
  const raw = rankId.trim();
  if (!raw) return null;
  if (hasOwn(RANKS, raw)) return raw;
  const lower = raw.toLowerCase();
  if (hasOwn(RANKS, lower)) return lower;
  if (/^\d+$/.test(raw)) {
    const n = Number(raw);
    return Number.isInteger(n) && n >= 1 && n <= RANK_ORDER.length ? RANK_ORDER[n - 1] : null;
  }
  for (let i = 0; i < RANK_ORDER.length; i++) {
    const r = RANKS[RANK_ORDER[i]];
    if (r.nameKo === raw || r.shortNameKo === raw || r.tierKo === raw) return r.id;
    if (Array.isArray(r.aliases) && r.aliases.indexOf(raw) !== -1) return r.id;
  }
  return null;
}

export function getRankDefinition(rankId) {
  const key = resolveRankKey(rankId);
  return key ? RANKS[key] : null;
}

export function resolveTitleKey(titleId) {
  if (typeof titleId !== 'string') return null;
  const raw = titleId.trim();
  if (!raw) return null;
  if (hasOwn(TITLES_BY_ID, raw)) return raw;
  const lower = raw.toLowerCase();
  if (hasOwn(TITLES_BY_ID, lower)) return lower;
  for (let i = 0; i < TITLE_CATALOG.length; i++) {
    if (TITLE_CATALOG[i].nameKo === raw) return TITLE_CATALOG[i].id;
  }
  return null;
}

export function getTitleDefinition(titleId) {
  const key = resolveTitleKey(titleId);
  return key ? TITLES_BY_ID[key] : null;
}

/** 직위 하나의 해금 3종 스냅샷 (잘못된 ID → 전부 false). */
export function gatesForRank(rankId) {
  const r = getRankDefinition(rankId);
  if (!r) return { canRecruitTroops: false, wallDefense: false, siegeOffense: false };
  return { canRecruitTroops: r.canRecruitTroops === true, wallDefense: r.wallDefense === true, siegeOffense: r.siegeOffense === true };
}

export function canRecruitTroopsAt(rankId) { return gatesForRank(rankId).canRecruitTroops; }
export function canBuildWallDefenseAt(rankId) { return gatesForRank(rankId).wallDefense; }
export function canBuildSiegeOffenseAt(rankId) { return gatesForRank(rankId).siegeOffense; }

/** 게이트 키(4종) + 직위 → 해금 여부. royalTrebuchet 은 레벨 기준. */
export function isGateUnlocked(gateKey, rankId) {
  if (typeof gateKey !== 'string' || !hasOwn(UNLOCK_GATES, gateKey)) return false;
  const r = getRankDefinition(rankId);
  if (!r) return false;
  const gate = UNLOCK_GATES[gateKey];
  if (hasOwn(r, gateKey) && typeof r[gateKey] === 'boolean') return r[gateKey];
  return r.level >= gate.fromLevel;
}

/* ═══════════════════════════════════════════════════════════════════════════
   카탈로그 무결성 검증 (QA·부팅 자가 점검용)
   ═══════════════════════════════════════════════════════════════════════════ */
export function validateRankCatalog() {
  const errors = [];
  const keys = Object.keys(RANKS);
  if (keys.length !== MAX_RANK_LEVEL) errors.push('rank_count:' + keys.length);
  if (RANK_ORDER.length !== MAX_RANK_LEVEL) errors.push('order_count:' + RANK_ORDER.length);
  const names = new Set();
  let prev = null;
  for (let i = 0; i < RANK_ORDER.length; i++) {
    const k = RANK_ORDER[i];
    if (!hasOwn(RANKS, k)) { errors.push('order_missing:' + k); continue; }
    const r = RANKS[k];
    if (r.id !== k) errors.push('id_mismatch:' + k);
    if (r.level !== i + 1) errors.push('level_order:' + k);
    if (typeof r.nameKo !== 'string' || !r.nameKo.trim()) errors.push('name:' + k);
    if (names.has(r.nameKo)) errors.push('name_dup:' + k);
    names.add(r.nameKo);
    for (const g of ['canRecruitTroops', 'wallDefense', 'siegeOffense']) {
      if (typeof r[g] !== 'boolean') { errors.push('gate_type:' + k + ':' + g); continue; }
      if (prev) {
        if (r[g] && !prev[g] && r.level !== UNLOCK_GATES[g].fromLevel) errors.push('gate_threshold:' + k + ':' + g);
        if (prev[g] && !r[g]) errors.push('gate_regression:' + k + ':' + g);
      }
      if (r[g] !== (r.level >= UNLOCK_GATES[g].fromLevel)) errors.push('gate_level_rule:' + k + ':' + g);
    }
    if (!r.badge || typeof r.badge.show !== 'boolean' || typeof r.badge.kind !== 'string') errors.push('badge:' + k);
    if (!r.ceremony || typeof r.ceremony.lineKo !== 'string' || !r.ceremony.lineKo.trim()) errors.push('ceremony_line:' + k);
    if (!r.ceremony || typeof r.ceremony.unlockKo !== 'string' || !r.ceremony.unlockKo.trim()) errors.push('ceremony_unlock:' + k);
    if (typeof r.accent !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(r.accent)) errors.push('accent:' + k);
    prev = r;
  }
  if (RANKS.youth.badge.show !== false) errors.push('youth_badge_should_hide');
  if (RANKS.pilgrim_knight.badge.kind !== 'silver_shield') errors.push('knight_badge');
  if (RANKS.baron.badge.kind !== 'antique_gold') errors.push('baron_badge');
  if (RANKS.count_lord.badge.kind !== 'gold_frame') errors.push('count_badge');
  if (RANKS.hero_duke.badge.kind !== 'starlight_ribbon') errors.push('duke_badge');
  if (RANKS.baron.canRecruitTroops !== true || RANKS.baron.wallDefense !== true || RANKS.baron.siegeOffense !== false) errors.push('baron_gates');
  if (RANKS.count_lord.siegeOffense !== true) errors.push('count_siege_gate');
  if (RANKS.count_lord.saluteKo !== '영주님!') errors.push('count_salute');
  if (RANKS.hero_duke.royalBuckle !== true || RANKS.hero_duke.bellCheer !== true) errors.push('duke_royal');
  return { ok: errors.length === 0, errors, count: keys.length };
}

export function validateTitleCatalog() {
  const errors = [];
  if (!Array.isArray(TITLE_CATALOG) || TITLE_CATALOG.length < 6 || TITLE_CATALOG.length > 8) {
    errors.push('count:' + (TITLE_CATALOG && TITLE_CATALOG.length));
  }
  const ids = new Set();
  const names = new Set();
  for (let i = 0; i < TITLE_CATALOG.length; i++) {
    const t = TITLE_CATALOG[i];
    if (!t || typeof t !== 'object') { errors.push('entry_type:' + i); continue; }
    if (typeof t.id !== 'string' || !/^[a-z][a-z0-9_]*$/.test(t.id)) errors.push('id:' + t.id);
    if (ids.has(t.id)) errors.push('id_dup:' + t.id);
    ids.add(t.id);
    if (typeof t.nameKo !== 'string' || !t.nameKo.trim()) errors.push('name:' + t.id);
    if (names.has(t.nameKo)) errors.push('name_dup:' + t.id);
    names.add(t.nameKo);
    if (typeof t.icon !== 'string' || !t.icon.trim()) errors.push('icon:' + t.id);
    if (typeof t.conditionKo !== 'string' || !t.conditionKo.trim()) errors.push('conditionKo:' + t.id);
    if (!t.condition || typeof t.condition !== 'object') errors.push('condition_obj:' + t.id);
    if (typeof t.passiveKo !== 'string' || !t.passiveKo.trim()) errors.push('passiveKo:' + t.id);
    if (!t.passive || typeof t.passive.stat !== 'string' || !Number.isFinite(t.passive.value) || Math.abs(t.passive.value) > 0.5) errors.push('passive:' + t.id);
  }
  const required = ['들개 사냥꾼', '등불을 밝힌 자', '잿빛 여관의 단골', '아버지의 이름으로', '성벽의 수호자', '여명의 기사'];
  for (const n of required) if (!names.has(n)) errors.push('missing_required:' + n);
  return { ok: errors.length === 0, errors, count: TITLE_CATALOG.length };
}

/* ═══════════════════════════════════════════════════════════════════════════
   서임 배너 — 2.5초 풀스크린 앤틱골드 명조 (Noto Serif KR) HTML/CSS 헬퍼
   ═══════════════════════════════════════════════════════════════════════════ */
export function buildCeremonyDescriptor(rankId) {
  const key = resolveRankKey(rankId);
  if (!key) return null;
  const r = RANKS[key];
  const c = r.ceremony;
  return {
    kind: 'rank_ceremony', module: MODULE_ID,
    rankId: key, level: r.level, nameKo: r.nameKo, shortNameKo: r.shortNameKo, tierKo: r.tierKo,
    chapterKo: r.chapterKo, chapterLabelKo: r.chapterLabelKo,
    kickerKo: c.kickerKo, titleKo: r.nameKo, lineKo: c.lineKo, unlockKo: c.unlockKo, sublineKo: c.sublineKo,
    glyph: c.glyph, fanfare: c.fanfare,
    durationMs: CEREMONY_DURATION_MS,
    fontFamily: CEREMONY_FONT_FAMILY,
    colors: { gold: r.accent, goldHi: '#fff0c4', goldLo: r.accentDeep, ink: '#f7ead0' },
    ribbons: r.level >= 5, bellCheer: r.bellCheer === true,
    ariaLabel: '서임 배너: ' + r.nameKo + ' — ' + c.lineKo
  };
}

export function buildCeremonyMarkup(rankOrDescriptor, options = {}) {
  const desc = rankOrDescriptor && typeof rankOrDescriptor === 'object' && rankOrDescriptor.kind === 'rank_ceremony'
    ? rankOrDescriptor : buildCeremonyDescriptor(rankOrDescriptor);
  if (!desc) return '';
  const hold = !!(options && options.hold);
  const cls = 'rc-banner' + (hold ? ' is-active is-hold' : '') + (desc.ribbons ? ' rc-banner--starlight' : '');
  const title = escapeHtml(desc.titleKo);
  const titleCls = 'rc-banner__title' + (desc.titleKo.length > 10 ? ' rc-banner__title--long' : '');
  return (
    '<div class="' + cls + '" id="rcBanner" data-rank="' + escapeHtml(desc.rankId) + '" data-level="' + desc.level + '"' +
    ' role="status" aria-live="assertive" aria-label="' + escapeHtml(desc.ariaLabel) + '"' +
    ' style="--rc-gold:' + escapeHtml(desc.colors.gold) + ';--rc-gold-lo:' + escapeHtml(desc.colors.goldLo) + ';--rc-duration:' + desc.durationMs + 'ms">' +
      '<div class="rc-banner__veil" aria-hidden="true"></div>' +
      '<div class="rc-banner__rays" aria-hidden="true"></div>' +
      '<div class="rc-banner__panel">' +
        '<span class="rc-banner__corner rc-banner__corner--tl" aria-hidden="true"></span>' +
        '<span class="rc-banner__corner rc-banner__corner--tr" aria-hidden="true"></span>' +
        '<span class="rc-banner__corner rc-banner__corner--bl" aria-hidden="true"></span>' +
        '<span class="rc-banner__corner rc-banner__corner--br" aria-hidden="true"></span>' +
        '<div class="rc-banner__crest" aria-hidden="true"><span class="rc-banner__crest-ring"></span><span class="rc-banner__crest-glyph">' + escapeHtml(desc.glyph) + '</span></div>' +
        '<div class="rc-banner__rule" aria-hidden="true"><i></i><b>서 임</b><i></i></div>' +
        '<div class="rc-banner__kicker">' + escapeHtml(desc.kickerKo) + '</div>' +
        '<h1 class="' + titleCls + '">' + title + '</h1>' +
        '<div class="rc-banner__ribbon"><span>' + escapeHtml(desc.lineKo) + '</span></div>' +
        '<p class="rc-banner__line">' + escapeHtml(desc.unlockKo) + '</p>' +
        '<p class="rc-banner__sub">' + escapeHtml(desc.sublineKo) + '</p>' +
        '<div class="rc-banner__meter" aria-hidden="true"><i></i></div>' +
      '</div>' +
      '<div class="rc-banner__foot">2.5초 · Noto Serif KR · 앤틱골드 서임 배너</div>' +
    '</div>'
  );
}

/** 서임 배너 CSS (앤틱골드 + 명조 · 2.5초 타임라인 · reduced-motion 대응). 주입은 createCeremonyBanner 가 한다. */
export const CEREMONY_CSS = `
.rc-banner{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:calc(12px + env(safe-area-inset-top,0px)) calc(12px + env(safe-area-inset-right,0px)) calc(12px + env(safe-area-inset-bottom,0px)) calc(12px + env(safe-area-inset-left,0px));box-sizing:border-box;font-family:"Noto Serif KR","Nanum Myeongjo","Apple SD Gothic Neo",serif;color:#f7ead0;--rc-gold:#e8c06a;--rc-gold-lo:#9a6c2a;--rc-duration:2500ms;text-align:center;opacity:0;visibility:hidden;pointer-events:none;overflow:hidden}
.rc-banner *{box-sizing:border-box}
.rc-banner.is-active{visibility:visible;pointer-events:auto;animation:rc-shell var(--rc-duration) cubic-bezier(.25,.6,.25,1) both}
.rc-banner.is-hold{visibility:visible;opacity:1;pointer-events:auto;animation:none}
.rc-banner.is-hold,.rc-banner.is-hold *{animation:none !important}
.rc-banner__veil{position:absolute;inset:0;background:radial-gradient(ellipse 72% 58% at 50% 48%,rgba(126,84,32,.34) 0%,rgba(40,25,11,.86) 40%,rgba(12,8,4,.96) 76%,rgba(4,3,2,.99) 100%)}
.rc-banner.is-active:not(.is-hold) .rc-banner__veil{animation:rc-veil var(--rc-duration) ease-out both}
.rc-banner__rays{position:absolute;left:50%;top:50%;width:140vmax;height:140vmax;margin:-70vmax 0 0 -70vmax;pointer-events:none;opacity:.5;background:repeating-conic-gradient(from 0deg at 50% 50%,rgba(255,224,150,.10) 0deg 3deg,rgba(255,224,150,0) 3deg 12deg);-webkit-mask-image:radial-gradient(circle at 50% 50%,rgba(0,0,0,.9) 0%,rgba(0,0,0,.5) 26%,rgba(0,0,0,0) 58%);mask-image:radial-gradient(circle at 50% 50%,rgba(0,0,0,.9) 0%,rgba(0,0,0,.5) 26%,rgba(0,0,0,0) 58%)}
.rc-banner.is-active:not(.is-hold) .rc-banner__rays{animation:rc-rays var(--rc-duration) linear both}
.rc-banner__panel{position:relative;width:min(860px,92vw);padding:clamp(22px,4vh,42px) clamp(22px,5vw,64px) clamp(20px,3.4vh,34px);border:1px solid rgba(232,192,106,.55);background:linear-gradient(180deg,rgba(33,21,10,.95),rgba(11,7,4,.96));backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);box-shadow:0 0 0 1px rgba(0,0,0,.7),inset 0 0 0 1px rgba(255,236,190,.08),inset 0 0 60px rgba(232,192,106,.08),0 24px 80px rgba(0,0,0,.65)}
.rc-banner__panel::before{content:"";position:absolute;inset:7px;border:1px solid rgba(232,192,106,.24);pointer-events:none}
.rc-banner__corner{position:absolute;width:26px;height:26px;border:2px solid var(--rc-gold);filter:drop-shadow(0 0 6px rgba(232,192,106,.55));pointer-events:none}
.rc-banner__corner--tl{left:-2px;top:-2px;border-right:0;border-bottom:0}
.rc-banner__corner--tr{right:-2px;top:-2px;border-left:0;border-bottom:0}
.rc-banner__corner--bl{left:-2px;bottom:-2px;border-right:0;border-top:0}
.rc-banner__corner--br{right:-2px;bottom:-2px;border-left:0;border-top:0}
.rc-banner__crest{position:relative;width:clamp(58px,8vh,76px);height:clamp(58px,8vh,76px);margin:0 auto clamp(8px,1.4vh,14px);display:flex;align-items:center;justify-content:center;border-radius:50%;background:radial-gradient(circle at 35% 28%,rgba(255,236,190,.28),rgba(28,18,8,.92) 70%);border:1px solid var(--rc-gold);box-shadow:inset 0 0 0 2px rgba(0,0,0,.55),0 0 26px rgba(232,192,106,.35)}
.rc-banner__crest-ring{position:absolute;inset:-7px;border-radius:50%;border:1px solid rgba(232,192,106,.38)}
.rc-banner__crest-ring::before{content:"";position:absolute;inset:-5px;border-radius:50%;border:1px dashed rgba(232,192,106,.26)}
.rc-banner__crest-glyph{font-size:clamp(28px,4.2vh,38px);line-height:1;filter:drop-shadow(0 2px 8px rgba(232,192,106,.6))}
.rc-banner.is-active:not(.is-hold) .rc-banner__crest{animation:rc-crest var(--rc-duration) cubic-bezier(.2,.8,.25,1) both}
.rc-banner.is-active:not(.is-hold) .rc-banner__crest-ring{animation:rc-ring var(--rc-duration) ease-out both}
.rc-banner__rule{display:flex;align-items:center;justify-content:center;gap:12px;margin:0 auto clamp(6px,1vh,10px);width:min(420px,80%);color:var(--rc-gold);font-size:12px;font-weight:700;letter-spacing:.5em;text-indent:.5em}
.rc-banner__rule i{flex:1;height:1px;background:linear-gradient(90deg,rgba(232,192,106,0),rgba(232,192,106,.85),rgba(232,192,106,0))}
.rc-banner__rule b{font-weight:700;white-space:nowrap;text-shadow:0 0 10px rgba(232,192,106,.6)}
.rc-banner.is-active:not(.is-hold) .rc-banner__rule{animation:rc-rule var(--rc-duration) cubic-bezier(.2,.7,.2,1) both}
.rc-banner__kicker{font-size:clamp(11px,1.7vh,13px);font-weight:600;letter-spacing:.42em;text-indent:.42em;color:rgba(247,234,208,.78);margin-bottom:clamp(4px,1vh,10px)}
.rc-banner.is-active:not(.is-hold) .rc-banner__kicker{animation:rc-kicker var(--rc-duration) ease-out both}
.rc-banner__title{margin:0 0 clamp(10px,1.8vh,16px);font-size:clamp(34px,6.6vh,62px);font-weight:900;line-height:1.12;letter-spacing:.06em;word-break:keep-all;background:linear-gradient(100deg,#f4dda6 0%,#fff6dc 16%,var(--rc-gold) 38%,#fff0c4 52%,#d9a84e 70%,#fff0c4 84%,var(--rc-gold) 100%);background-size:220% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 2px 2px rgba(0,0,0,.75)) drop-shadow(0 0 22px rgba(232,192,106,.35))}
.rc-banner__title--long{font-size:clamp(24px,4.6vh,44px);letter-spacing:.04em;line-height:1.2}
.rc-banner.is-active:not(.is-hold) .rc-banner__title{animation:rc-title var(--rc-duration) cubic-bezier(.2,.75,.25,1) both,rc-shimmer var(--rc-duration) linear both}
.rc-banner__ribbon{display:inline-block;margin:0 auto clamp(10px,1.6vh,14px);padding:7px 30px;position:relative;background:linear-gradient(180deg,#f6dc9a 0%,#dcae55 55%,#a87830 100%);color:#2a1a08;font-size:clamp(13px,2vh,16px);font-weight:800;letter-spacing:.06em;box-shadow:0 4px 14px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.45),inset 0 -1px 0 rgba(0,0,0,.35);clip-path:polygon(14px 0,calc(100% - 14px) 0,100% 50%,calc(100% - 14px) 100%,14px 100%,0 50%)}
.rc-banner.is-active:not(.is-hold) .rc-banner__ribbon{animation:rc-ribbon var(--rc-duration) cubic-bezier(.2,.8,.25,1) both}
.rc-banner__line{margin:0 auto clamp(6px,1vh,8px);font-size:clamp(12.5px,1.9vh,15px);font-weight:700;color:#f7ead0;letter-spacing:.03em}
.rc-banner.is-active:not(.is-hold) .rc-banner__line{animation:rc-line var(--rc-duration) ease-out both}
.rc-banner__sub{margin:0 auto;font-size:clamp(11px,1.6vh,12.5px);font-weight:600;color:rgba(247,234,208,.72);letter-spacing:.04em}
.rc-banner.is-active:not(.is-hold) .rc-banner__sub{animation:rc-sub var(--rc-duration) ease-out both}
.rc-banner__meter{width:min(300px,60%);height:2px;margin:clamp(12px,2vh,18px) auto 0;background:rgba(232,192,106,.16);overflow:hidden}
.rc-banner__meter i{display:block;height:100%;width:100%;transform-origin:left center;background:linear-gradient(90deg,var(--rc-gold-lo),var(--rc-gold),#fff0c4);box-shadow:0 0 8px rgba(232,192,106,.7)}
.rc-banner.is-active:not(.is-hold) .rc-banner__meter i{animation:rc-meter var(--rc-duration) linear both}
.rc-banner__foot{position:relative;margin-top:clamp(10px,1.8vh,16px);font-size:10.5px;letter-spacing:.22em;color:rgba(247,234,208,.5);font-weight:600}
.rc-banner--starlight .rc-banner__panel::after{content:"";position:absolute;inset:-1px;pointer-events:none;background:radial-gradient(circle at 10% 18%,rgba(255,240,196,.9) 0 1px,transparent 2px),radial-gradient(circle at 88% 22%,rgba(255,240,196,.85) 0 1.5px,transparent 2.5px),radial-gradient(circle at 22% 84%,rgba(255,240,196,.8) 0 1.5px,transparent 2.5px),radial-gradient(circle at 82% 78%,rgba(255,240,196,.9) 0 1px,transparent 2px),radial-gradient(circle at 52% 8%,rgba(255,240,196,.7) 0 1px,transparent 2px);opacity:.9}
.rc-banner--starlight .rc-banner__ribbon{box-shadow:0 4px 14px rgba(0,0,0,.5),0 0 22px rgba(255,236,180,.75),inset 0 1px 0 rgba(255,255,255,.55)}
@keyframes rc-shell{0%{opacity:0}9%{opacity:1}87%{opacity:1}100%{opacity:0}}
@keyframes rc-veil{0%{opacity:0}10%{opacity:1}100%{opacity:1}}
@keyframes rc-rays{0%{transform:rotate(-8deg) scale(.94);opacity:0}14%{opacity:.5}100%{transform:rotate(10deg) scale(1.05);opacity:.55}}
@keyframes rc-crest{0%{opacity:0;transform:translateY(16px) scale(.45)}24%{opacity:1;transform:translateY(0) scale(1.1)}32%{transform:translateY(0) scale(1)}100%{opacity:1;transform:translateY(0) scale(1)}}
@keyframes rc-ring{0%{opacity:0;transform:scale(.5) rotate(0deg)}26%{opacity:1;transform:scale(1) rotate(30deg)}100%{opacity:.9;transform:scale(1) rotate(70deg)}}
@keyframes rc-rule{0%{opacity:0;transform:scaleX(.15)}26%{opacity:1;transform:scaleX(1)}100%{opacity:1;transform:scaleX(1)}}
@keyframes rc-kicker{0%,10%{opacity:0;transform:translateY(10px)}28%{opacity:1;transform:translateY(0)}100%{opacity:1;transform:translateY(0)}}
@keyframes rc-title{0%,16%{opacity:0;transform:translateY(20px) scale(.92);letter-spacing:.22em}40%{opacity:1;transform:translateY(0) scale(1);letter-spacing:.06em}100%{opacity:1;transform:translateY(0) scale(1);letter-spacing:.06em}}
@keyframes rc-shimmer{0%{background-position:140% 50%}100%{background-position:-40% 50%}}
@keyframes rc-ribbon{0%,30%{opacity:0;transform:scaleX(.55)}46%{opacity:1;transform:scaleX(1)}100%{opacity:1;transform:scaleX(1)}}
@keyframes rc-line{0%,36%{opacity:0;transform:translateY(10px)}52%{opacity:1;transform:translateY(0)}100%{opacity:1;transform:translateY(0)}}
@keyframes rc-sub{0%,44%{opacity:0;transform:translateY(8px)}60%{opacity:1;transform:translateY(0)}100%{opacity:1;transform:translateY(0)}}
@keyframes rc-meter{0%{transform:scaleX(0)}100%{transform:scaleX(1)}}
@media (prefers-reduced-motion: reduce){
  .rc-banner.is-active:not(.is-hold){animation:rc-shell-reduced var(--rc-duration) linear both}
  .rc-banner.is-active:not(.is-hold) *{animation:none !important}
  .rc-banner.is-active:not(.is-hold) .rc-banner__meter i{animation:rc-meter var(--rc-duration) linear both !important}
}
@keyframes rc-shell-reduced{0%{opacity:0}8%{opacity:1}90%{opacity:1}100%{opacity:0}}
`;

/** 배너 DOM 컨트롤러 — document 가 없으면(헤드리스) 안전한 no-op. */
export function createCeremonyBanner(options = {}) {
  const opt = options && typeof options === 'object' ? options : {};
  const doc = opt.document || (typeof document !== 'undefined' ? document : null);
  const durationMs = Number.isFinite(opt.durationMs) && opt.durationMs > 0 ? opt.durationMs : CEREMONY_DURATION_MS;
  const hostId = typeof opt.hostId === 'string' && opt.hostId ? opt.hostId : CEREMONY_HOST_ID;
  const classPrefix = 'rc-banner';

  if (!doc || typeof doc.createElement !== 'function') {
    let lastDesc = null;
    return {
      available: false,
      show(rankOrDescriptor) {
        const d = rankOrDescriptor && typeof rankOrDescriptor === 'object' && rankOrDescriptor.kind === 'rank_ceremony'
          ? rankOrDescriptor : buildCeremonyDescriptor(rankOrDescriptor);
        if (!d) return null;
        lastDesc = d;
        return { descriptor: d, shown: false, hold: false, durationMs, element: null };
      },
      hide() {},
      isActive() { return false; },
      getDescriptor() { return lastDesc; },
      destroy() { lastDesc = null; }
    };
  }

  let host = null;
  let el = null;
  let timer = 0;
  let active = false;
  let current = null;

  function ensureStyle() {
    try {
      if (doc.getElementById(CEREMONY_STYLE_ID)) return;
      const st = doc.createElement('style');
      st.id = CEREMONY_STYLE_ID;
      st.textContent = CEREMONY_CSS;
      (doc.head || doc.documentElement || doc.body).appendChild(st);
    } catch (e) { /* 스타일 주입 실패는 배너 기능 자체를 막지 않는다 */ }
  }
  function ensureFont() {
    try {
      if (opt.injectFont === false) return;
      if (doc.getElementById(CEREMONY_FONT_LINK_ID)) return;
      const link = doc.createElement('link');
      link.id = CEREMONY_FONT_LINK_ID;
      link.setAttribute('rel', 'stylesheet');
      link.setAttribute('href', CEREMONY_FONT_HREF);
      (doc.head || doc.documentElement || doc.body).appendChild(link);
    } catch (e) { /* 폰트 링크 실패 시 시스템 명조 폴백 */ }
  }
  function ensureHost() {
    try {
      if (host && host.parentNode) return host;
      let h = doc.getElementById(hostId);
      if (!h) {
        h = doc.createElement('div');
        h.id = hostId;
        h.setAttribute('data-rc-host', '1');
        (doc.body || doc.documentElement).appendChild(h);
      }
      host = h;
      return host;
    } catch (e) { return null; }
  }
  function clearTimer() { if (timer) { clearTimeout(timer); timer = 0; } }

  function hide() {
    clearTimer();
    active = false;
    if (el) {
      try { el.classList.remove('is-active'); el.classList.remove('is-hold'); } catch (e) {}
    }
    if (host) {
      try { host.innerHTML = ''; } catch (e) {}
    }
    el = null;
  }

  function show(rankOrDescriptor, showOpts = {}) {
    const desc = rankOrDescriptor && typeof rankOrDescriptor === 'object' && rankOrDescriptor.kind === 'rank_ceremony'
      ? rankOrDescriptor : buildCeremonyDescriptor(rankOrDescriptor);
    if (!desc) return null;
    ensureStyle();
    ensureFont();
    const h = ensureHost();
    if (!h) return null;
    clearTimer();
    const hold = !!(showOpts && showOpts.hold);
    const dur = Number.isFinite(showOpts && showOpts.durationMs) && showOpts.durationMs > 0 ? showOpts.durationMs : durationMs;
    h.innerHTML = buildCeremonyMarkup(desc, { hold });
    el = h.firstElementChild || null;
    if (el && !hold) { try { el.classList.add('is-active'); } catch (e) {} }
    active = true;
    current = desc;
    if (!hold && el) {
      timer = setTimeout(() => {
        timer = 0;
        hide();
        if (typeof opt.onEnd === 'function') { try { opt.onEnd(desc); } catch (e) {} }
      }, dur);
    }
    if (typeof opt.onShow === 'function') { try { opt.onShow(desc); } catch (e) {} }
    return { descriptor: desc, shown: true, hold, durationMs: dur, element: el };
  }

  return {
    available: true,
    show,
    hide,
    isActive() { return active; },
    getDescriptor() { return current; },
    destroy() {
      hide();
      current = null;
      try { if (host && host.parentNode && typeof host.remove === 'function') host.remove(); } catch (e) {}
      host = null;
    }
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   0원 웹오디오 북/나팔 팡파르 — AudioContext 없으면 조용히 false
   ═══════════════════════════════════════════════════════════════════════════ */
export const FANFARE_PATTERNS = deepFreeze({
  horn_single: { drums: 0, bell: false, notes: [[0.05, 293.66, 0.8, 'triangle', 0.12], [0.5, 440.0, 0.9, 'triangle', 0.10]] },
  trumpet_two: { drums: 1, bell: false, notes: [[0.05, 329.63, 0.28, 'sawtooth', 0.09], [0.36, 440.0, 0.28, 'sawtooth', 0.09], [0.66, 554.37, 0.7, 'sawtooth', 0.11]] },
  drum_trumpet: { drums: 3, bell: false, notes: [[0.06, 220.0, 0.3, 'triangle', 0.12], [0.4, 293.66, 0.3, 'triangle', 0.12], [0.74, 369.99, 0.32, 'triangle', 0.13], [1.08, 440.0, 0.85, 'triangle', 0.15]] },
  drum_trumpet_long: { drums: 4, bell: false, notes: [[0.06, 293.66, 0.3, 'sawtooth', 0.09], [0.4, 369.99, 0.3, 'sawtooth', 0.09], [0.74, 440.0, 0.32, 'sawtooth', 0.10], [1.08, 587.33, 0.4, 'sawtooth', 0.11], [1.5, 739.99, 0.85, 'sawtooth', 0.12]] },
  bell_fanfare: { drums: 4, bell: true, notes: [[0.05, 293.66, 0.45, 'triangle', 0.13], [0.5, 440.0, 0.45, 'triangle', 0.13], [0.95, 587.33, 0.45, 'triangle', 0.14], [1.4, 739.99, 0.45, 'triangle', 0.14], [1.85, 880.0, 0.7, 'triangle', 0.15]] }
});

export function createRankFanfare(options = {}) {
  const opt = options && typeof options === 'object' ? options : {};
  let enabled = opt.enabled !== false;
  const Ctor = opt.AudioContext
    || (typeof globalThis !== 'undefined' ? (globalThis.AudioContext || globalThis.webkitAudioContext) : null)
    || null;
  let ctx = null;
  let master = null;
  let noiseBuf = null;

  function getCtx() {
    if (!Ctor || typeof Ctor !== 'function') return null;
    try {
      if (!ctx) {
        ctx = new Ctor();
        if (typeof ctx.createGain === 'function') {
          master = ctx.createGain();
          master.gain.value = 0.5;
          master.connect(ctx.destination);
        }
      }
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') ctx.resume();
      return ctx;
    } catch (e) { ctx = null; master = null; return null; }
  }

  function noiseBuffer(c) {
    if (noiseBuf) return noiseBuf;
    const rate = Number.isFinite(c.sampleRate) && c.sampleRate > 0 ? c.sampleRate : 22050;
    const len = Math.max(1, Math.floor(rate * 0.3));
    const buf = c.createBuffer(1, len, rate);
    const data = buf.getChannelData(0);
    let s = 0x1234567;
    for (let i = 0; i < len; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      data[i] = (s / 4294967296) * 2 - 1;
    }
    noiseBuf = buf;
    return buf;
  }

  function tone(c, out, when, freq, dur, type, peak) {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freq, when);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak || 0.12), when + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(g);
    g.connect(out);
    osc.start(when);
    osc.stop(when + dur + 0.03);
  }

  function drumHit(c, out, when, gain, pitch) {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch, when);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.42, when + 0.16);
    g.gain.setValueAtTime(gain, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.22);
    osc.connect(g);
    g.connect(out);
    osc.start(when);
    osc.stop(when + 0.25);
    try {
      const src = c.createBufferSource();
      src.buffer = noiseBuffer(c);
      const ng = c.createGain();
      ng.gain.setValueAtTime(gain * 0.35, when);
      ng.gain.exponentialRampToValueAtTime(0.0001, when + 0.09);
      src.connect(ng);
      ng.connect(out);
      src.start(when);
      src.stop(when + 0.1);
    } catch (e) { /* 노이즈 레이어 실패는 북 소리만 남기고 계속 */ }
  }

  function play(rankId) {
    if (!enabled) return false;
    const key = resolveRankKey(rankId);
    if (!key) return false;
    const c = getCtx();
    if (!c) return false;
    const pattern = FANFARE_PATTERNS[RANKS[key].ceremony.fanfare];
    if (!pattern) return false;
    try {
      const out = master || c.destination;
      const t0 = (Number.isFinite(c.currentTime) ? c.currentTime : 0) + 0.02;
      for (let i = 0; i < pattern.drums; i++) {
        drumHit(c, out, t0 + i * 0.085, 0.5 - i * 0.04, 112 - i * 4);
      }
      for (let i = 0; i < pattern.notes.length; i++) {
        const n = pattern.notes[i];
        tone(c, out, t0 + n[0], n[1], n[2], n[3], n[4]);
      }
      if (pattern.bell) {
        tone(c, out, t0 + 0.02, 1174.66, 1.6, 'sine', 0.08);
        tone(c, out, t0 + 0.02, 1760.0, 1.4, 'sine', 0.05);
      }
      return true;
    } catch (e) { return false; }
  }

  function stop() {
    try { if (ctx && typeof ctx.close === 'function') ctx.close(); } catch (e) {}
    ctx = null;
    master = null;
    noiseBuf = null;
  }

  return {
    play,
    stop,
    dispose: stop,
    setEnabled(value) { enabled = !!value; return enabled; },
    isEnabled() { return enabled; },
    getAvailable() { return !!(Ctor && typeof Ctor === 'function'); }
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   직위·칭호 상태 머신 — createRankTitleState(initial)
   ═══════════════════════════════════════════════════════════════════════════ */
function normalizeInitialState(initial) {
  let rankKey = DEFAULT_RANK_ID;
  const unlocked = [];
  let equippedKey = null;

  if (typeof initial === 'number' || typeof initial === 'string') {
    const k = resolveRankKey(initial);
    if (k) rankKey = k;
  } else if (initial && typeof initial === 'object') {
    const rawRank = hasOwn(initial, 'rankId') ? initial.rankId
      : hasOwn(initial, 'rank') ? initial.rank
        : hasOwn(initial, 'level') ? initial.level : undefined;
    const k = resolveRankKey(rawRank);
    if (k) rankKey = k;
    if (Array.isArray(initial.unlockedTitles)) {
      for (let i = 0; i < initial.unlockedTitles.length; i++) {
        const tk = resolveTitleKey(initial.unlockedTitles[i]);
        if (tk && unlocked.indexOf(tk) === -1) unlocked.push(tk);
      }
    }
    const eq = resolveTitleKey(initial.equippedTitleId);
    if (eq && unlocked.indexOf(eq) !== -1) equippedKey = eq;
  }
  return { rankKey, unlocked, equippedKey };
}

export function createRankTitleState(initial) {
  const norm = normalizeInitialState(initial);
  let rankKey = norm.rankKey;
  let unlocked = norm.unlocked.slice();
  let equippedKey = norm.equippedKey;
  let ceremonySeq = 0;
  const changeListeners = [];
  const ceremonyListeners = [];

  function emitChange(action, detail) {
    const state = getState();
    for (let i = 0; i < changeListeners.length; i++) {
      try { changeListeners[i]({ action, detail: detail || null, state }); } catch (e) {}
    }
  }
  function emitCeremony(desc) {
    ceremonySeq += 1;
    for (let i = 0; i < ceremonyListeners.length; i++) {
      try { ceremonyListeners[i](desc, ceremonySeq); } catch (e) {}
    }
  }

  function getRankId() { return rankKey; }
  function getRankLevel() { return RANKS[rankKey].level; }
  function getRank() { return RANKS[rankKey]; }
  function getNextRank() {
    const i = RANK_ORDER.indexOf(rankKey);
    return i >= 0 && i < RANK_ORDER.length - 1 ? RANKS[RANK_ORDER[i + 1]] : null;
  }

  function promoteTo(rankId) {
    const nextKey = resolveRankKey(rankId);
    if (!nextKey) {
      return { ok: false, promoted: false, reason: 'invalid_rank', rankId: rankKey, rank: RANKS[rankKey] };
    }
    const cur = RANKS[rankKey];
    const next = RANKS[nextKey];
    if (next.level === cur.level) {
      return { ok: false, promoted: false, reason: 'already_at_rank', rankId: rankKey, rank: cur };
    }
    if (next.level < cur.level) {
      return { ok: false, promoted: false, reason: 'regression_blocked', rankId: rankKey, rank: cur, attemptedRankId: nextKey };
    }
    const prevKey = rankKey;
    rankKey = nextKey;
    const newlyUnlocked = {
      canRecruitTroops: !cur.canRecruitTroops && next.canRecruitTroops,
      wallDefense: !cur.wallDefense && next.wallDefense,
      siegeOffense: !cur.siegeOffense && next.siegeOffense,
      royalTrebuchet: cur.level < UNLOCK_GATES.royalTrebuchet.fromLevel && next.level >= UNLOCK_GATES.royalTrebuchet.fromLevel
    };
    const ceremony = buildCeremonyDescriptor(nextKey);
    const result = {
      ok: true, promoted: true,
      previousRankId: prevKey, rankId: nextKey, rank: next,
      levelDelta: next.level - cur.level,
      skippedLevels: Math.max(0, next.level - cur.level - 1),
      gates: { canRecruitTroops: next.canRecruitTroops, wallDefense: next.wallDefense, siegeOffense: next.siegeOffense },
      newlyUnlocked,
      ceremony
    };
    emitChange('promote', { from: prevKey, to: nextKey, newlyUnlocked });
    emitCeremony(ceremony);
    return result;
  }

  function canRecruitTroops() { return RANKS[rankKey].canRecruitTroops === true; }
  function canBuildWallDefense() { return RANKS[rankKey].wallDefense === true; }
  function canBuildSiegeOffense() { return RANKS[rankKey].siegeOffense === true; }

  function getGates() {
    const r = RANKS[rankKey];
    return {
      canRecruitTroops: r.canRecruitTroops === true,
      wallDefense: r.wallDefense === true,
      siegeOffense: r.siegeOffense === true,
      royalTrebuchet: r.level >= UNLOCK_GATES.royalTrebuchet.fromLevel
    };
  }

  function unlockTitle(titleId) {
    const key = resolveTitleKey(titleId);
    if (!key) {
      return { ok: false, reason: 'unknown_title', newlyUnlocked: false, unlockedTitles: unlocked.slice() };
    }
    const title = TITLES_BY_ID[key];
    if (unlocked.indexOf(key) !== -1) {
      return { ok: true, newlyUnlocked: false, title, unlockedTitles: unlocked.slice(), equippedTitleId: equippedKey };
    }
    unlocked.push(key);
    emitChange('unlock_title', { titleId: key });
    return { ok: true, newlyUnlocked: true, title, unlockedTitles: unlocked.slice(), equippedTitleId: equippedKey };
  }

  function equipTitle(titleId) {
    if (titleId === null || titleId === undefined || titleId === '') {
      const prev = equippedKey;
      equippedKey = null;
      if (prev !== null) emitChange('unequip_title', { titleId: prev });
      return { ok: true, equippedTitleId: null, title: null, previousTitleId: prev };
    }
    const key = resolveTitleKey(titleId);
    if (!key) {
      return { ok: false, reason: 'unknown_title', equippedTitleId: equippedKey };
    }
    if (unlocked.indexOf(key) === -1) {
      return { ok: false, reason: 'locked', titleId: key, equippedTitleId: equippedKey };
    }
    const prev = equippedKey;
    equippedKey = key;
    if (prev !== key) emitChange('equip_title', { titleId: key, previousTitleId: prev });
    return { ok: true, equippedTitleId: key, title: TITLES_BY_ID[key], previousTitleId: prev, alreadyEquipped: prev === key };
  }

  function isTitleUnlocked(titleId) {
    const key = resolveTitleKey(titleId);
    return !!key && unlocked.indexOf(key) !== -1;
  }
  function getEquippedTitle() { return equippedKey ? TITLES_BY_ID[equippedKey] : null; }

  function getTitles() {
    const out = [];
    for (let i = 0; i < TITLE_CATALOG.length; i++) {
      const t = TITLE_CATALOG[i];
      out.push({
        id: t.id, nameKo: t.nameKo, icon: t.icon,
        conditionKo: t.conditionKo, condition: t.condition,
        passiveKo: t.passiveKo, passive: t.passive,
        unlocked: unlocked.indexOf(t.id) !== -1,
        equipped: equippedKey === t.id
      });
    }
    return out;
  }

  function getHudBadge() {
    const r = RANKS[rankKey];
    const t = getEquippedTitle();
    const b = r.badge;
    const salute = r.saluteKo || null;
    return {
      module: MODULE_ID,
      visible: true,
      rankId: r.id, rankLevel: r.level, rankNameKo: r.nameKo, shortNameKo: r.shortNameKo, tierKo: r.tierKo, chapterKo: r.chapterKo,
      emblem: {
        show: b.show === true,
        kind: b.kind,
        glyph: b.show ? b.glyph : '',
        labelKo: b.labelKo,
        color: r.accent,
        cssClass: 'hud-emblem hud-emblem--' + b.kind
      },
      rankCssClass: 'hud-rank hud-rank--lvl' + r.level + ' hud-rank--' + r.id,
      showFamilyFlag: r.showFamilyFlag === true,
      showCape: r.showCape === true,
      goldTrim: r.goldTrim === true,
      saluteKo: salute,
      royalBuckle: r.royalBuckle === true,
      bellCheer: r.bellCheer === true,
      equippedTitle: t ? { id: t.id, nameKo: t.nameKo, icon: t.icon, passiveKo: t.passiveKo, passive: { stat: t.passive.stat, value: t.passive.value, unit: t.passive.unit } } : null,
      equippedTitleId: t ? t.id : null,
      displayTitleKo: t ? r.nameKo + ' · ' + t.nameKo : r.nameKo,
      ariaLabel: (t ? r.nameKo + ' · 칭호 ' + t.nameKo : r.nameKo) + (salute ? ' — ' + salute : ''),
      colors: { accent: r.accent, accentDeep: r.accentDeep }
    };
  }

  function triggerCeremony(rankId) {
    const key = rankId === undefined || rankId === null ? rankKey : resolveRankKey(rankId);
    if (!key) return null;
    const ceremony = buildCeremonyDescriptor(key);
    emitCeremony(ceremony);
    return ceremony;
  }

  function getState() {
    const r = RANKS[rankKey];
    return {
      module: MODULE_ID, version: MODULE_VERSION,
      rankId: rankKey, rankLevel: r.level, rankNameKo: r.nameKo, tierKo: r.tierKo,
      gates: getGates(),
      unlockedTitles: unlocked.slice(),
      equippedTitleId: equippedKey,
      badge: getHudBadge(),
      ceremonyCount: ceremonySeq
    };
  }

  function onChange(listener) {
    if (typeof listener !== 'function') return () => {};
    changeListeners.push(listener);
    return () => { const i = changeListeners.indexOf(listener); if (i !== -1) changeListeners.splice(i, 1); };
  }
  function onCeremony(listener) {
    if (typeof listener !== 'function') return () => {};
    ceremonyListeners.push(listener);
    return () => { const i = ceremonyListeners.indexOf(listener); if (i !== -1) ceremonyListeners.splice(i, 1); };
  }

  return {
    module: MODULE_ID, version: MODULE_VERSION,
    getRank, getRankId, getRankLevel, getNextRank,
    promoteTo,
    canRecruitTroops, canBuildWallDefense, canBuildSiegeOffense,
    getGates, isGateUnlocked: (gateKey) => isGateUnlocked(gateKey, rankKey),
    unlockTitle, equipTitle, getTitles, getTitle: getTitleDefinition, getEquippedTitle, isTitleUnlocked,
    getHudBadge, triggerCeremony,
    getState, onChange, onCeremony
  };
}

export default createRankTitleState;
