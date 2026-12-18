// codex_synergies.js — 장착 태그 조합 시너지 (꿀잼 2)
//
// 전설 세트·룬워드·보석 등에서 모인 "태그 문자열" 조합으로 발동하는
// 특수 시너지 25종과, 활성 시너지/보너스 스탯 계산 순수 함수를 제공한다.
//
// 설계 원칙 (조립 무충돌):
// - 다른 모듈을 import 하지 않는다. 입력은 태그 문자열(또는 태그를 가진
//   아이템 객체)뿐이라 items_legendary 등 기존 모듈과 독립적으로 동작한다.
// - 순수 함수: DOM 접근 없음, 난수 없음, 상태 저장 없음.
//   같은 입력 → 항상 같은 출력(결정론). 입력은 절대 변경하지 않는다.
// - 반례 방어:
//   * 같은 태그 중복 입력 → 중복 제거 후 1회만 발동 (중복 발동 금지)
//   * 미지 태그 → 일관되게 무시하고 ignoredTags 로 보고
//   * 보너스 스탯 합산 → STAT_CAPS 상한 적용 (쿨감/흡혈/드롭률 등
//     무한 중첩 방지). 캡에 걸린 스탯은 cappedStats 로 보고
//   * 오염 입력(비배열/문자열/숫자/null 등) → TypeError 없이 빈 결과
//   * 장착 슬롯만 반영: equipped 가 있으면 그 목록의 태그만 센다.
//     함께 넘어온 items(가방/미장착 장비)·tags·tag 는 합산하지 않는다.
//     items 단독 입력도 가방으로 보고 반영하지 않는다.
//
// 입력 형태 (computeSynergies / getActiveSynergies 공통):
//   ['fire', 'lifesteal']                          태그 문자열 배열
//   [{ tags: ['fire'] }, { tags: ['lifesteal'] }]  장착 아이템 배열
//   { tags: ['fire', 'lifesteal'] }                태그 보유 객체
//   { equipped: [ { tags: [...] }, ... ] }         장착 목록 객체
//   { equipped: [...], items: [...] }              캐릭터 객체 — equipped 만 반영,
//                                                  items(가방)는 미반영
// 그 외 형태(문자열 단독, 숫자, null 등)는 오염 입력으로 보고 빈 결과를 낸다.

// ---------------------------------------------------------------------------
// 태그 어휘 — 시너지가 요구할 수 있는 태그의 전체 목록.
// 이 목록에 없는 태그는 미지 태그로 무시된다.
// ---------------------------------------------------------------------------
export const KNOWN_TAGS = Object.freeze([
  // 원소
  'fire', 'frost', 'lightning', 'poison', 'shadow', 'holy', 'arcane', 'nature',
  // 메커닉
  'crit', 'lifesteal', 'cooldown', 'drop', 'speed', 'thorns', 'shield',
  'regen', 'execute', 'summon', 'aoe', 'pierce', 'stun', 'bleed', 'blood',
  // 출처 (전설 세트 / 룬워드 / 보석)
  'legendary_set', 'runeword', 'gem',
  // 원형
  'knight', 'rogue', 'merchant', 'undead', 'dragon', 'beast', 'royal',
]);

const KNOWN_TAG_SET = new Set(KNOWN_TAGS);

// ---------------------------------------------------------------------------
// 보너스 스탯 상한(캡). 모든 보너스 값은 퍼센트 포인트(%p) 단위다.
// 합산 결과가 캡을 넘으면 캡으로 잘라 무한 중첩을 막는다.
// ---------------------------------------------------------------------------
export const STAT_CAPS = Object.freeze({
  attackPct: 60,
  critChancePct: 25,
  critDamagePct: 80,
  lifestealPct: 12,
  cooldownReductionPct: 30,
  dropRatePct: 50,
  moveSpeedPct: 30,
  maxHpPct: 50,
  defensePct: 40,
  goldFindPct: 60,
  expPct: 40,
  elementalDamagePct: 60,
  thornsPct: 40,
  regenPct: 20,
  summonDamagePct: 60,
});

const STAT_KEYS = Object.freeze(Object.keys(STAT_CAPS));

// ---------------------------------------------------------------------------
// 시너지 25종. requires 의 태그를 전부 보유하면 발동한다.
// ---------------------------------------------------------------------------
function synergy(id, name, requires, bonus, desc) {
  return Object.freeze({
    id,
    name,
    requires: Object.freeze(requires.slice()),
    bonus: Object.freeze({ ...bonus }),
    desc,
    tier: requires.length >= 3 ? 3 : 2,
  });
}

export const SYNERGIES = Object.freeze([
  synergy('ember_vampire', '잿불 흡혈귀', ['fire', 'lifesteal'],
    { lifestealPct: 4, elementalDamagePct: 10 },
    '화염 피해의 일부가 생명력으로 돌아온다.'),
  synergy('storm_executioner', '폭풍 처형자', ['lightning', 'crit'],
    { critChancePct: 6, critDamagePct: 20 },
    '번개가 치명타에 실려 적을 꿰뚫는다.'),
  synergy('frozen_shield', '얼어붙은 방패', ['frost', 'shield'],
    { defensePct: 12, maxHpPct: 8 },
    '서리 방패가 타격을 얼려 부순다.'),
  synergy('venom_thorns', '맹독 가시', ['poison', 'thorns'],
    { thornsPct: 15, elementalDamagePct: 8 },
    '때린 자가 독 가시에 찔려 되갚음당한다.'),
  synergy('shadow_assassin', '그림자 암살자', ['shadow', 'rogue'],
    { critChancePct: 5, moveSpeedPct: 8, attackPct: 8 },
    '그림자 속 도적의 일격은 빠르고 치명적이다.'),
  synergy('holy_knight', '성스러운 기사', ['holy', 'knight'],
    { defensePct: 10, maxHpPct: 12, regenPct: 3 },
    '신성한 맹세가 기사와 동료를 지킨다.'),
  synergy('arcane_overclock', '비전 과부하', ['arcane', 'cooldown'],
    { cooldownReductionPct: 10, elementalDamagePct: 10 },
    '비전 회로를 과부하해 주문이 더 자주 돈다.'),
  synergy('blood_pact', '피의 계약', ['blood', 'lifesteal'],
    { lifestealPct: 5, attackPct: 10 },
    '피를 대가로 더 큰 힘을 빌린다.'),
  synergy('dragon_hoard', '용의 보물창고', ['dragon', 'gem'],
    { goldFindPct: 20, dropRatePct: 18 },
    '용의 보석이 더 많은 보물을 끌어당긴다.'),
  synergy('merchant_luck', '상인의 행운', ['merchant', 'drop'],
    { dropRatePct: 20, goldFindPct: 15 },
    '상인의 눈썰미가 숨은 전리품을 찾아낸다.'),
  synergy('undead_legion', '망자의 군단', ['undead', 'summon'],
    { summonDamagePct: 20, maxHpPct: 8 },
    '망자 소환수가 군단처럼 밀려온다.'),
  synergy('nature_regen', '자연의 재생', ['nature', 'regen'],
    { regenPct: 6, maxHpPct: 10 },
    '숲의 기운이 상처를 천천히 아물게 한다.'),
  synergy('runeword_master', '룬워드 장인', ['runeword', 'legendary_set'],
    { attackPct: 12, elementalDamagePct: 12 },
    '전설 세트에 새긴 룬워드가 서로 공명한다.'),
  synergy('gem_prism', '보석 프리즘', ['gem', 'arcane'],
    { elementalDamagePct: 14, critDamagePct: 15, cooldownReductionPct: 5 },
    '보석이 비전 빛을 굴절시켜 증폭한다.'),
  synergy('lightning_speed', '번개 같은 발놀림', ['lightning', 'speed'],
    { moveSpeedPct: 12, cooldownReductionPct: 6 },
    '번개처럼 빠르게 움직이고 빠르게 다시 친다.'),
  synergy('fire_aoe', '화염 폭발', ['fire', 'aoe'],
    { elementalDamagePct: 12, attackPct: 8 },
    '화염이 넓게 번져 무리를 태운다.'),
  synergy('frost_execute', '서리 처형', ['frost', 'execute'],
    { critDamagePct: 25, attackPct: 6 },
    '얼어붙은 약점을 노린 처형 일격.'),
  synergy('poison_bleed', '독과 출혈', ['poison', 'bleed'],
    { attackPct: 10, lifestealPct: 2 },
    '독이 상처를 벌려 피가 멈추지 않는다.'),
  synergy('shadow_lifesteal', '그림자 흡혈', ['shadow', 'lifesteal'],
    { lifestealPct: 4, moveSpeedPct: 6 },
    '그림자 속에서 생명력을 빨아들인다.'),
  synergy('holy_regen', '신성한 치유', ['holy', 'regen'],
    { regenPct: 5, defensePct: 8 },
    '신성한 빛이 지속적으로 상처를 감싼다.'),
  synergy('crit_pierce', '꿰뚫는 치명타', ['crit', 'pierce'],
    { critChancePct: 4, critDamagePct: 20, attackPct: 6 },
    '치명타가 갑옷을 꿰뚫고 들어간다.'),
  synergy('stun_thunder', '천둥 기절', ['stun', 'lightning'],
    { cooldownReductionPct: 6, attackPct: 8 },
    '천둥 같은 타격이 적을 멍하게 만든다.'),
  synergy('beast_summon', '야수 소환', ['beast', 'summon'],
    { summonDamagePct: 15, moveSpeedPct: 6 },
    '야수 소환수가 사냥감을 몰아붙인다.'),
  synergy('royal_treasury', '왕실 금고', ['royal', 'merchant'],
    { goldFindPct: 25, dropRatePct: 15 },
    '왕실 상인의 거래망이 금을 끌어모은다.'),
  synergy('elemental_trinity', '원소 삼위일체', ['fire', 'frost', 'lightning'],
    { elementalDamagePct: 20, cooldownReductionPct: 8, critChancePct: 4 },
    '화염·서리·번개가 한 몸으로 공명한다.'),
]);

// ---------------------------------------------------------------------------
// 내부 헬퍼
// ---------------------------------------------------------------------------

function isPlainObjectLike(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// 입력에서 원시 태그 후보 문자열들을 수집한다. 오염 입력은 빈 배열.
// 입력 자체는 절대 변경하지 않는다.
//
// 장착 슬롯 우선 규칙 (닷 보완):
// - 객체에 equipped 키가 있으면 장착 목록(equipped 배열)만 반영한다.
//   같은 객체의 items(가방/미장착 장비)·tags·tag 는 합산하지 않으며,
//   equipped 형태가 오염(비배열)인 경우에도 그쪽으로 폴백하지 않는다.
// - items 는 equipped 유무와 무관하게 수집하지 않는다. 가방 장비의
//   태그로 시너지가 발동하면 안 되기 때문이다.
function collectRawTags(input, out, depth) {
  if (depth > 4) return; // 순환/과도한 중첩 방어
  if (Array.isArray(input)) {
    for (const item of input) {
      if (typeof item === 'string') out.push(item);
      else if (isPlainObjectLike(item)) collectRawTags(item, out, depth + 1);
      // 숫자/null/배열 등 그 외 항목은 조용히 무시
    }
    return;
  }
  if (isPlainObjectLike(input)) {
    if ('equipped' in input) {
      if (Array.isArray(input.equipped)) {
        collectRawTags(input.equipped, out, depth + 1);
      }
      return; // 장착 슬롯만 반영 — items/tags/tag 로 폴백·합산 금지
    }
    if (Array.isArray(input.tags)) collectRawTags(input.tags, out, depth + 1);
    if (typeof input.tag === 'string') out.push(input.tag);
    // input.items(가방/미장착)는 의도적으로 수집하지 않는다.
  }
  // 문자열 단독/숫자/불리언/null/undefined 등은 오염 입력 → 수집 없음
}

/**
 * 입력을 정규화한다: 소문자·공백 제거, 중복 제거, 미지 태그 분리.
 * @returns {{tags: string[], ignoredTags: string[]}}
 *   tags: 알려진 태그(중복 없음, 첫 등장 순서), ignoredTags: 미지 태그(중복 없음)
 */
export function normalizeTags(input) {
  const raw = [];
  collectRawTags(input, raw, 0);
  const tags = [];
  const ignoredTags = [];
  const seen = new Set();
  const seenIgnored = new Set();
  for (const candidate of raw) {
    const tag = candidate.trim().toLowerCase();
    if (!tag) continue;
    if (KNOWN_TAG_SET.has(tag)) {
      if (!seen.has(tag)) { seen.add(tag); tags.push(tag); }
    } else if (!seenIgnored.has(tag)) {
      seenIgnored.add(tag);
      ignoredTags.push(tag);
    }
  }
  return { tags, ignoredTags };
}

function copySynergy(s) {
  return {
    id: s.id,
    name: s.name,
    requires: s.requires.slice(),
    bonus: { ...s.bonus },
    desc: s.desc,
    tier: s.tier,
  };
}

/** 시너지 전체 목록의 복사본. 원본 데이터는 외부에서 바꿀 수 없다. */
export function listSynergies() {
  return SYNERGIES.map(copySynergy);
}

/** id 로 시너지 복사본 조회. 없거나 오염된 id 면 null. */
export function getSynergyById(id) {
  if (typeof id !== 'string') return null;
  const found = SYNERGIES.find((s) => s.id === id);
  return found ? copySynergy(found) : null;
}

/**
 * 입력 태그로 발동하는 시너지 목록(복사본, 정의 순서 = 결정론).
 * 같은 태그를 중복 입력해도 시너지는 한 번만 발동한다.
 */
export function getActiveSynergies(input) {
  const { tags } = normalizeTags(input);
  const owned = new Set(tags);
  return SYNERGIES
    .filter((s) => s.requires.every((t) => owned.has(t)))
    .map(copySynergy);
}

/** 특정 시너지가 발동하는지 여부. 미지 id 는 false. */
export function hasSynergy(input, id) {
  if (typeof id !== 'string') return false;
  const { tags } = normalizeTags(input);
  const owned = new Set(tags);
  const found = SYNERGIES.find((s) => s.id === id);
  return !!found && found.requires.every((t) => owned.has(t));
}

/**
 * 특정 시너지까지 부족한 태그.
 * @returns {{id: string|null, active: boolean, missing: string[]}}
 *   미지 id 면 {id: null, active: false, missing: []}
 */
export function missingTags(input, id) {
  if (typeof id !== 'string') return { id: null, active: false, missing: [] };
  const found = SYNERGIES.find((s) => s.id === id);
  if (!found) return { id: null, active: false, missing: [] };
  const { tags } = normalizeTags(input);
  const owned = new Set(tags);
  const missing = found.requires.filter((t) => !owned.has(t));
  return { id: found.id, active: missing.length === 0, missing };
}

function zeroStats() {
  const stats = {};
  for (const key of STAT_KEYS) stats[key] = 0;
  return stats;
}

/**
 * 활성 시너지 + 보너스 스탯 합산(캡 적용)을 한 번에 계산한다.
 * @returns {{
 *   tags: string[], ignoredTags: string[],
 *   active: string[], activeSynergies: object[],
 *   stats: object, rawStats: object, cappedStats: string[]
 * }}
 *   stats: 캡 적용 후 최종 보너스(모든 스탯 키 포함, 기본 0)
 *   rawStats: 캡 적용 전 합산, cappedStats: 캡에 걸린 스탯 키 목록
 */
export function computeSynergies(input) {
  const { tags, ignoredTags } = normalizeTags(input);
  const owned = new Set(tags);
  const activeSynergies = SYNERGIES
    .filter((s) => s.requires.every((t) => owned.has(t)))
    .map(copySynergy);

  const rawStats = zeroStats();
  for (const s of activeSynergies) {
    for (const [key, value] of Object.entries(s.bonus)) {
      if (Object.prototype.hasOwnProperty.call(STAT_CAPS, key)
        && typeof value === 'number' && Number.isFinite(value)) {
        rawStats[key] += value;
      }
    }
  }

  const stats = zeroStats();
  const cappedStats = [];
  for (const key of STAT_KEYS) {
    const cap = STAT_CAPS[key];
    const raw = rawStats[key];
    const clamped = Math.max(-cap, Math.min(cap, raw));
    stats[key] = clamped;
    if (clamped !== raw) cappedStats.push(key);
  }

  return {
    tags,
    ignoredTags,
    active: activeSynergies.map((s) => s.id),
    activeSynergies,
    stats,
    rawStats,
    cappedStats,
  };
}

/** 보너스 스탯만 필요할 때의 축약형. computeSynergies(input).stats 와 동일. */
export function computeBonusStats(input) {
  return computeSynergies(input).stats;
}

/**
 * 데이터 무결성 자체 점검: ID 중복, 요구 태그 실재, 보너스 키/값 유효성.
 * @returns {{ok: boolean, errors: string[], count: number}}
 */
export function validateSynergyData() {
  const errors = [];
  const ids = new Set();
  for (const s of SYNERGIES) {
    if (!s.id || ids.has(s.id)) errors.push(`duplicate-or-empty-id:${s.id}`);
    ids.add(s.id);
    if (!s.name || !s.desc) errors.push(`missing-text:${s.id}`);
    if (!Array.isArray(s.requires) || s.requires.length === 0) {
      errors.push(`empty-requires:${s.id}`);
    } else {
      const reqSeen = new Set();
      for (const t of s.requires) {
        if (reqSeen.has(t)) errors.push(`duplicate-require:${s.id}:${t}`);
        reqSeen.add(t);
        if (!KNOWN_TAG_SET.has(t)) errors.push(`unknown-require:${s.id}:${t}`);
      }
    }
    for (const [key, value] of Object.entries(s.bonus)) {
      if (!Object.prototype.hasOwnProperty.call(STAT_CAPS, key)) {
        errors.push(`unknown-stat:${s.id}:${key}`);
      } else if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        errors.push(`invalid-bonus:${s.id}:${key}`);
      } else if (value > STAT_CAPS[key]) {
        errors.push(`bonus-over-cap:${s.id}:${key}`);
      }
    }
  }
  return { ok: errors.length === 0, errors, count: SYNERGIES.length };
}

export default {
  KNOWN_TAGS,
  STAT_CAPS,
  SYNERGIES,
  normalizeTags,
  listSynergies,
  getSynergyById,
  getActiveSynergies,
  hasSynergy,
  missingTags,
  computeSynergies,
  computeBonusStats,
  validateSynergyData,
};
