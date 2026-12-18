// RPG 전리품 필터·자동 분해 모듈 (MUSE, 블록 14) — 순수 함수만.
// DOM 접근 금지, 전역 난수 직접 호출 금지, 상태 저장 없음(입력 → 반환).
// 난수는 함수형 rng() 와 { next() } 객체 양쪽 호환. 상대경로 import 없음(독립 모듈).
//
// 안전 가드(초코 배정 + 닷 ACK):
// - 자동 분해 기본값은 꺼짐(autoDismantle: false). 명시적으로 true 를 넘길 때만 분해한다.
// - 전설·세트·보석·유물·퀘스트품·장착품·잠금품·미지 등급은 어떤 프리셋/커스텀
//   필터에서도 절대 자동 분해되지 않는다(보존). 커스텀 필터가 분해 대상으로
//   지정해도 가드가 우선한다.
// - 수치는 테스트 가설이다. 본체 통합 시 아이템 제거와 은화/강화석 지급은
//   고유 드롭 ID 기준으로 한 번에 저장해야 한다(중복 지급 방지는 본체 몫,
//   이 모듈은 같은 uid 중복 입력을 배치에서 1회만 분해로 계산한다).

export const LOOT_GRADES = Object.freeze([
  'common', 'fine', 'rare', 'epic', 'legendary', 'relic',
]);

export const GRADE_RANK = Object.freeze({
  common: 0, fine: 1, rare: 2, epic: 3, legendary: 4, relic: 5,
});

const GRADE_ALIASES = Object.freeze({
  common: 'common', '일반': 'common', normal: 'common',
  fine: 'fine', '고급': 'fine', uncommon: 'fine', magic: 'fine',
  rare: 'rare', '희귀': 'rare',
  epic: 'epic', '영웅': 'epic',
  legendary: 'legendary', '전설': 'legendary', legend: 'legendary',
  relic: 'relic', '유물': 'relic',
});

// 등급 정규화: 알 수 없는 등급은 null (분해하지 않고 보존하는 근거가 된다).
export function normalizeGrade(grade) {
  if (typeof grade !== 'string') return null;
  return GRADE_ALIASES[grade.trim().toLowerCase()] || null;
}

export function gradeRank(grade) {
  const g = normalizeGrade(grade);
  return g === null ? null : GRADE_RANK[g];
}

// 프리셋 3종. dismantle* 는 "후보" 기준일 뿐이며, 실제 분해는
// autoDismantle === true 일 때만 일어난다(기본 끔).
export const LOOT_PRESETS = Object.freeze([
  Object.freeze({
    id: 'early_collection', name: '초반 수집',
    pickupMinRank: 0, pickupMinStat: 0,
    dismantleMaxRank: 0, dismantleBelowStat: 5,
    description: '알려진 등급은 일단 줍고, 자동 분해를 켜면 스탯 낮은 일반만 전환',
  }),
  Object.freeze({
    id: 'legendary_hunt', name: '전설 사냥',
    pickupMinRank: 2, pickupMinStat: 40,
    dismantleMaxRank: 1, dismantleBelowStat: 40,
    description: '희귀 이상 또는 스탯 40 이상만 줍고, 그 아래 일반/고급은 분해 후보',
  }),
  Object.freeze({
    id: 'speed_run', name: '스피드 런',
    pickupMinRank: 1, pickupMinStat: 25,
    dismantleMaxRank: 0, dismantleBelowStat: 25,
    description: '고급 이상 또는 스탯 25 이상만 줍고, 일반은 분해 후보로 빠르게 정리',
  }),
]);

const PRESET_BY_ID = new Map(LOOT_PRESETS.map((p) => [p.id, p]));
const PRESET_BY_NAME = new Map(LOOT_PRESETS.map((p) => [p.name, p]));

export function getPreset(idOrName) {
  if (typeof idOrName !== 'string') return null;
  return PRESET_BY_ID.get(idOrName) || PRESET_BY_NAME.get(idOrName) || null;
}

export function listPresets() {
  return LOOT_PRESETS.map((p) => ({ ...p }));
}

export const DEFAULT_LOOT_SETTINGS = Object.freeze({
  preset: 'early_collection',
  autoDismantle: false, // 닷 ACK: 자동 분해 기본 끔
});

const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// rng: () => [0,1) 함수 또는 { next() } 객체. 잘못된 rng 는 null 을 반환해
// 호출 측이 난수를 소비하지 않은 것으로 처리할 수 있게 한다.
export function rngValue(rng) {
  const v = typeof rng === 'function'
    ? rng()
    : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  return typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, 0.999999) : null;
}

function tagsOf(item) {
  const tags = Array.isArray(item.tags) ? item.tags : [];
  return new Set(tags.filter((t) => typeof t === 'string').map((t) => t.trim().toLowerCase()));
}

function hasTag(tags, ...names) {
  return names.some((n) => tags.has(n));
}

// 절대 자동 분해 금지 사유. 없으면 null.
// 검사 순서: 미지 등급 → 유물 → 퀘스트 → 장착 → 잠금 → 전설 → 세트 → 보석.
export function protectionReason(item) {
  if (!item || typeof item !== 'object') return 'invalid_item';
  const grade = normalizeGrade(item.grade ?? item.rarity);
  if (grade === null) return 'unknown_grade';
  const tags = tagsOf(item);
  const kind = typeof (item.kind ?? item.type ?? item.category ?? item.slot) === 'string'
    ? String(item.kind ?? item.type ?? item.category ?? item.slot).trim().toLowerCase()
    : '';
  if (grade === 'relic' || item.isRelic === true || item.relic === true
    || kind === 'relic' || kind === '유물' || hasTag(tags, 'relic', '유물', 'first_relic')) {
    return 'relic';
  }
  if (item.isQuest === true || item.questItem === true || item.quest === true
    || kind === 'quest' || kind === '퀘스트' || hasTag(tags, 'quest', '퀘스트', 'quest_item')) {
    return 'quest_item';
  }
  if (item.equipped === true || item.isEquipped === true || hasTag(tags, 'equipped', '장착')) {
    return 'equipped';
  }
  if (item.locked === true || item.isLocked === true || hasTag(tags, 'locked', '잠금')) {
    return 'locked';
  }
  if (grade === 'legendary') return 'legendary';
  if (item.isSet === true || (typeof item.setId === 'string' && item.setId !== '')
    || (typeof item.set === 'string' && item.set !== '')
    || kind === 'set' || kind === '세트' || hasTag(tags, 'set', '세트', 'set_item')) {
    return 'set_item';
  }
  if (item.isGem === true || kind === 'gem' || kind === '보석'
    || hasTag(tags, 'gem', '보석')
    || (Array.isArray(item.socketedGems) && item.socketedGems.some((g) => g != null))
    || (Array.isArray(item.sockets) && item.sockets.some((g) => g != null))) {
    return 'gem';
  }
  return null;
}

export function isProtected(item) {
  return protectionReason(item) !== null;
}

// 스탯 총점: 명시 점수(statScore/power/score)가 있으면 그것을, 없으면
// stats/effects 수치 합(음수 스탯은 차감). 결과는 0 이상.
export function statScore(item) {
  if (!item || typeof item !== 'object') return 0;
  for (const key of ['statScore', 'power', 'score']) {
    if (typeof item[key] === 'number' && Number.isFinite(item[key])) {
      return Math.max(0, item[key]);
    }
  }
  let sum = 0;
  for (const bag of [item.stats, item.effects]) {
    if (bag && typeof bag === 'object' && !Array.isArray(bag)) {
      for (const v of Object.values(bag)) {
        if (typeof v === 'number' && Number.isFinite(v)) sum += v;
      }
    }
  }
  return Math.max(0, sum);
}

const PROTECTED_DISMANTLE_GRADES = Object.freeze(['legendary', 'relic']);

// 커스텀 필터 검증: 보호 등급을 분해 대상으로 넣은 잘못된 입력, 미지 등급/
// 프리셋, 잘못된 임계값을 오류 목록으로 반환한다(빈 배열 = 유효).
// 검증에 걸려도 evaluateLoot 의 가드는 그대로 동작한다.
export function validateFilter(filter) {
  const errors = [];
  if (filter == null) return errors;
  if (typeof filter !== 'object' || Array.isArray(filter)) return ['filter_not_object'];
  if (filter.preset !== undefined && !getPreset(filter.preset)) {
    errors.push(`unknown_preset:${String(filter.preset)}`);
  }
  for (const key of ['dismantleGrades', 'pickupGrades']) {
    if (filter[key] === undefined) continue;
    if (!Array.isArray(filter[key])) { errors.push(`${key}_not_array`); continue; }
    for (const g of filter[key]) {
      const norm = normalizeGrade(g);
      if (norm === null) errors.push(`unknown_grade:${String(g)}`);
      else if (key === 'dismantleGrades' && PROTECTED_DISMANTLE_GRADES.includes(norm)) {
        errors.push(`protected_grade_dismantle:${norm}`);
      }
    }
  }
  if (filter.dismantleProtected === true) errors.push('protected_dismantle_requested');
  for (const key of ['pickupMinStat', 'dismantleBelowStat', 'minStatScore']) {
    if (filter[key] !== undefined
      && !(typeof filter[key] === 'number' && Number.isFinite(filter[key]) && filter[key] >= 0)) {
      errors.push(`invalid_threshold:${key}`);
    }
  }
  for (const key of ['pickupMinRank', 'dismantleMaxRank']) {
    if (filter[key] !== undefined
      && !(Number.isInteger(filter[key]) && filter[key] >= 0 && filter[key] <= 5)) {
      errors.push(`invalid_rank:${key}`);
    }
  }
  return errors;
}

// 프리셋 + 커스텀 덮어쓰기로 유효 규칙을 만든다. 미지 프리셋이면 null.
// autoDismantle 은 opts/filter 에 명시적으로 true 일 때만 켜진다.
export function resolveFilter(opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const filter = o.filter && typeof o.filter === 'object' ? o.filter : {};
  const presetId = o.preset ?? filter.preset ?? DEFAULT_LOOT_SETTINGS.preset;
  const preset = getPreset(presetId);
  if (!preset) return null;
  const pickNum = (key, fallback) => {
    const v = o[key] ?? filter[key];
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback;
  };
  const pickRank = (key, fallback) => {
    const v = o[key] ?? filter[key];
    return Number.isInteger(v) && v >= 0 && v <= 5 ? v : fallback;
  };
  const gradeSet = (key) => {
    const raw = o[key] ?? filter[key];
    if (!Array.isArray(raw)) return null;
    return new Set(raw.map(normalizeGrade).filter((g) => g !== null));
  };
  return {
    preset: preset.id,
    presetName: preset.name,
    autoDismantle: o.autoDismantle === true || filter.autoDismantle === true,
    pickupMinRank: pickRank('pickupMinRank', preset.pickupMinRank),
    pickupMinStat: pickNum('pickupMinStat', pickNum('minStatScore', preset.pickupMinStat)),
    dismantleMaxRank: pickRank('dismantleMaxRank', preset.dismantleMaxRank),
    dismantleBelowStat: pickNum('dismantleBelowStat', preset.dismantleBelowStat),
    pickupGrades: gradeSet('pickupGrades'),
    dismantleGrades: gradeSet('dismantleGrades'),
  };
}

const SILVER_BASE = Object.freeze({ common: 3, fine: 8, rare: 20, epic: 45, legendary: 0, relic: 0 });
const STONE_BASE = Object.freeze({ common: 0, fine: 0, rare: 1, epic: 2, legendary: 0, relic: 0 });

// 자동 분해 전환값: 은화 + 강화석. 보호 아이템/미지 등급은 항상 0 이며
// rng 도 소비하지 않는다. rng 를 주면 강화석 보너스 굴림(20% +1)을 하고,
// rng 가 없으면 결정적 기본값만 반환한다. 은화는 되팔기 상한(가격의 40%)을
// 넘지 않아 분해로 무한 생성이 불가능하다.
export function dismantleYield(item, rng) {
  const zero = { silver: 0, stones: 0, bonusStone: false };
  if (protectionReason(item) !== null) return zero;
  const grade = normalizeGrade(item.grade ?? item.rarity);
  const score = statScore(item);
  let silver = SILVER_BASE[grade] + Math.floor(score / 2);
  const price = num(item.price ?? item.value, 0);
  if (price > 0) silver = Math.min(silver, Math.max(1, Math.floor(price * 0.4)));
  let stones = STONE_BASE[grade];
  let bonusStone = false;
  if (rng !== undefined && rng !== null) {
    const roll = rngValue(rng);
    if (roll !== null && roll < 0.2) { stones += 1; bonusStone = true; }
  }
  return { silver, stones, bonusStone };
}

function decision(item, action, reason, extra = {}) {
  return {
    ok: action !== 'preserve' || reason !== 'invalid_item',
    action, // 'pickup' | 'dismantle' | 'preserve' | 'leave'
    reason,
    itemId: item && typeof item === 'object' ? (item.uid ?? item.id ?? null) : null,
    grade: item && typeof item === 'object' ? normalizeGrade(item.grade ?? item.rarity) : null,
    statScore: statScore(item),
    yield: { silver: 0, stones: 0, bonusStone: false },
    ...extra,
  };
}

// 단일 아이템 판정.
// opts: { preset, autoDismantle, filter, rng, pickupMinRank, pickupMinStat,
//         dismantleMaxRank, dismantleBelowStat, pickupGrades, dismantleGrades }
// 경계: 스탯이 임계값과 같으면 줍기(>=), 분해는 임계값 미만(<)만.
export function evaluateLoot(item, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return { ...decision(item, 'preserve', 'invalid_item'), ok: false };
  }
  const guard = protectionReason(item);
  if (guard !== null) return decision(item, 'preserve', guard);

  const rule = resolveFilter(o);
  if (!rule) return { ...decision(item, 'preserve', 'unknown_preset'), ok: false };

  const grade = normalizeGrade(item.grade ?? item.rarity);
  const rank = GRADE_RANK[grade];
  const score = statScore(item);

  const pickupByGrade = rule.pickupGrades ? rule.pickupGrades.has(grade) : rank >= rule.pickupMinRank;
  const pickup = pickupByGrade || score >= rule.pickupMinStat;
  const dismantleCandidate = rule.dismantleGrades !== null
    ? rule.dismantleGrades.has(grade) && score < rule.dismantleBelowStat
    : rank <= rule.dismantleMaxRank && score < rule.dismantleBelowStat;
  if (dismantleCandidate && rule.autoDismantle) {
    return decision(item, 'dismantle', 'below_threshold', {
      yield: dismantleYield(item, o.rng),
    });
  }
  if (pickup) {
    return decision(item, 'pickup', pickupByGrade ? 'grade_threshold' : 'stat_threshold');
  }
  if (dismantleCandidate) return decision(item, 'leave', 'auto_dismantle_off');
  return decision(item, 'leave', 'below_pickup_threshold');
}

// 배치 판정: 입력 배열/아이템을 변경하지 않는다. 같은 uid/id 가 중복되면
// 첫 번째만 판정하고 나머지는 보존(duplicate_item)으로 돌려 분해 보상이
// 중복 계산되지 않는다. uid/id 없는 아이템은 서로 다른 드롭으로 취급한다.
export function evaluateLootBatch(items, opts = {}) {
  const list = Array.isArray(items) ? items : [];
  const seen = new Set();
  const decisions = [];
  const totals = { pickup: 0, dismantle: 0, preserve: 0, leave: 0, silver: 0, stones: 0 };
  for (const item of list) {
    const id = item && typeof item === 'object' ? (item.uid ?? item.id ?? null) : null;
    if (id !== null && id !== undefined && seen.has(id)) {
      const d = decision(item, 'preserve', 'duplicate_item');
      decisions.push(d);
      totals.preserve += 1;
      continue;
    }
    if (id !== null && id !== undefined) seen.add(id);
    const d = evaluateLoot(item, opts);
    decisions.push(d);
    totals[d.action] += 1;
    totals.silver += d.yield.silver;
    totals.stones += d.yield.stones;
  }
  return { decisions, totals };
}

// 도감(코드x) 데이터: 등급·프리셋·가드 설명. UI 표시는 본체 몫.
export const LOOT_CODEX = Object.freeze({
  grades: LOOT_GRADES,
  presets: LOOT_PRESETS.map((p) => p.id),
  protectedReasons: Object.freeze([
    'unknown_grade', 'relic', 'quest_item', 'equipped', 'locked',
    'legendary', 'set_item', 'gem',
  ]),
  defaultAutoDismantle: false,
});

export function validateLootFilterData() {
  const errors = [];
  if (LOOT_PRESETS.length !== 3) errors.push('preset_count');
  for (const name of ['초반 수집', '전설 사냥', '스피드 런']) {
    if (!getPreset(name)) errors.push(`missing_preset:${name}`);
  }
  if (DEFAULT_LOOT_SETTINGS.autoDismantle !== false) errors.push('auto_dismantle_default_on');
  for (const p of LOOT_PRESETS) {
    if (p.dismantleMaxRank >= GRADE_RANK.legendary) errors.push(`preset_dismantles_legendary:${p.id}`);
    if (!(p.pickupMinStat >= 0) || !(p.dismantleBelowStat >= 0)) errors.push(`preset_threshold:${p.id}`);
  }
  return errors;
}
