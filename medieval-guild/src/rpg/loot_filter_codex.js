// RPG 전리품 필터·자동 분해 모듈 (MUSE, 블록 14) — 순수 함수만.
// DOM 접근 금지, 전역 난수 직접 호출 금지, 상태 저장 없음(입력 → 반환).
// 난수는 함수형 rng() 와 { next() } 객체 양쪽 호환. 상대경로 import 없음(독립 모듈).
//
// 안전 가드(초코 배정 + 닷 ACK):
// - 자동 분해 기본값은 꺼짐(autoDismantle: false). 명시적으로 true 를 넘길 때만 분해한다.
// - 전설·세트·보석·유물·퀘스트품·장착품·잠금품·미지 등급은 어떤 프리셋/커스텀
//   필터에서도 절대 자동 분해되지 않는다(보존). 커스텀 필터가 분해 대상으로
//   지정해도 가드가 우선한다.
// - 수치는 테스트 가설이다.
// - 지급(pickup)·분해에는 유효한 고유 드롭 ID(uid/dropId, 비어 있지 않은
//   문자열)가 필수다(닷 #91 리뷰 7833563065, #77과 동일 기준). ID 없는
//   아이템은 미리보기 전용이라 보존·보상 0·난수 미소비이며, 같은 객체를
//   배열에 두 번 넣어도 분해 보상이 중복 계산되지 않는다. 템플릿 id 는
//   개별 드롭 식별자가 아니므로 드롭 ID로 인정하지 않는다.
// - 실제 정산은 settleLootDismantles 가 전리품 제거·보상·처리 ID 기록을
//   하나의 새 state 로 반환하므로, 본체는 그 state 를 한 번에 저장해야 한다.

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

// 유효 드롭 ID: uid/dropId 의 비어 있지 않은 문자열만 인정한다(#77 validDropId
// 와 같은 기준 + 공백 문자열 거부). 숫자·템플릿 id·빈 값은 드롭 ID가 아니다.
export function validDropId(value) {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

export function dropIdOf(item) {
  if (!item || typeof item !== 'object') return null;
  return validDropId(item.uid) ?? validDropId(item.dropId);
}

export const DROP_ID_REQUIRED_ACTIONS = Object.freeze(['grant', 'equip', 'dismantle', 'persist']);
export const hasDropId = (item) => dropIdOf(item) !== null;
export const isPreviewItem = (item) => !!item && typeof item === 'object' && !hasDropId(item);

export function requireDropId(item, action = 'persist') {
  if (!DROP_ID_REQUIRED_ACTIONS.includes(action)) {
    return { ok: false, reason: 'unknown_action', action, item };
  }
  if (!hasDropId(item)) return { ok: false, reason: 'missing_drop_id', action, item };
  return { ok: true, reason: null, action, item };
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

// 자동 분해 전환값: 은화 + 강화석. 보호 아이템/미지 등급/ID 없는 미리보기는
// 항상 0 이며 rng 도 소비하지 않는다(분해 지급에는 유효 드롭 ID 필수).
// rng 를 주면 강화석 보너스 굴림(20% +1)을 하고,
// rng 가 없으면 결정적 기본값만 반환한다. 은화는 되팔기 상한(가격의 40%)을
// 넘지 않아 분해로 무한 생성이 불가능하다.
export function dismantleYield(item, rng) {
  const zero = { silver: 0, stones: 0, bonusStone: false };
  if (protectionReason(item) !== null) return zero;
  if (!hasDropId(item)) return zero;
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
    itemId: dropIdOf(item),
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
  // 지급·분해에는 유효 드롭 ID 필수. ID 없는 미리보기는 어떤 프리셋에서도
  // 보존·보상 0·난수 미소비다(닷 #91 반례: 같은 일반 장비 2회 분해 차단).
  if (!hasDropId(item)) return decision(item, 'preserve', 'missing_drop_id');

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

// 배치 판정: 입력 배열/아이템을 변경하지 않는다. 같은 유효 드롭 ID가
// 중복되면 첫 번째만 판정하고 나머지는 보존(duplicate_item)으로 돌려 분해
// 보상이 중복 계산되지 않는다. ID 없는 아이템은 미리보기라 전부
// 보존(missing_drop_id)·보상 0·난수 미소비다.
export function evaluateLootBatch(items, opts = {}) {
  const list = Array.isArray(items) ? items : [];
  const seen = new Set();
  const decisions = [];
  const totals = { pickup: 0, dismantle: 0, preserve: 0, leave: 0, silver: 0, stones: 0 };
  for (const item of list) {
    const id = dropIdOf(item);
    if (id !== null && seen.has(id)) {
      const d = decision(item, 'preserve', 'duplicate_item');
      decisions.push(d);
      totals.preserve += 1;
      continue;
    }
    if (id !== null) seen.add(id);
    const d = evaluateLoot(item, opts);
    decisions.push(d);
    totals[d.action] += 1;
    totals.silver += d.yield.silver;
    totals.stones += d.yield.stones;
  }
  return { decisions, totals };
}

// 실제 전리품 분해 정산(닷 #91: 제거·보상·처리 ID를 한 번에 저장).
// state: { loot: 아이템 배열, silver, stones, processedDropIds: 처리 완료 ID 배열 }
// opts 는 evaluateLoot 와 같다(preset/autoDismantle/filter/rng 등).
//
// - 분해 판정된 아이템만 loot 에서 제거하고, 은화/강화석 보상과 처리 ID를
//   같은 새 state 에 함께 담아 반환한다. 본체는 이 state 를 한 번에 저장해야
//   하며, 일부만 저장하면 중복 지급/아이템 소실이 생길 수 있다.
// - 이미 processedDropIds 에 있는 ID는 보상·제거·난수 소비 없이 보존한다
//   (같은 요청 재도착, 저장→재로딩 후 재시도, 옛 loot 재생 모두 멱등).
// - ID 없는 미리보기·보호품·줍기/남기기 판정은 loot 에 그대로 남는다.
//   줍기 지급 자체는 본체(#77 grantItem)가 같은 ID 기준으로 처리한다.
// - 손상된 state(음수/NaN 은화, 소수/음수 강화석, 잘못된 처리 ID 원장,
//   loot 비배열)나 미지 프리셋은 정산 전체를 거부하고 원본 state 참조를
//   그대로 반환한다(0으로 덮지 않음, 난수 미소비). 소수 은화 잔액은 보존한다.
// - 분해가 하나도 없으면 원본 state 참조를 그대로 반환한다(저장 불필요 신호).
export function settleLootDismantles(state, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const reject = (reason) => ({
    ok: false, reason, state, decisions: [], removedIds: [],
    reward: { silver: 0, stones: 0 },
  });
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    return reject('invalid_state');
  }
  if (!Array.isArray(state.loot)) return reject('invalid_loot');
  if (!(typeof state.silver === 'number' && Number.isFinite(state.silver) && state.silver >= 0)) {
    return reject('invalid_silver');
  }
  if (!(Number.isSafeInteger(state.stones) && state.stones >= 0)) {
    return reject('invalid_stones');
  }
  if (!Array.isArray(state.processedDropIds)) return reject('invalid_processed_ids');
  const processed = new Set();
  for (const id of state.processedDropIds) {
    if (validDropId(id) === null || processed.has(id)) return reject('invalid_processed_ids');
    processed.add(id);
  }
  if (!resolveFilter(o)) return reject('unknown_preset');

  const seen = new Set();
  const decisions = [];
  const removedIds = [];
  const remaining = [];
  const reward = { silver: 0, stones: 0 };
  for (const item of state.loot) {
    const id = dropIdOf(item);
    if (id !== null && processed.has(id)) {
      decisions.push(decision(item, 'preserve', 'already_processed'));
      remaining.push(item);
      continue;
    }
    if (id !== null && seen.has(id)) {
      decisions.push(decision(item, 'preserve', 'duplicate_item'));
      remaining.push(item);
      continue;
    }
    if (id !== null) seen.add(id);
    const d = evaluateLoot(item, o);
    decisions.push(d);
    if (d.action === 'dismantle') {
      // evaluateLoot 가 유효 ID를 보장하므로 id 는 null 이 아니다.
      removedIds.push(id);
      reward.silver += d.yield.silver;
      reward.stones += d.yield.stones;
    } else {
      remaining.push(item);
    }
  }
  if (removedIds.length === 0) {
    return { ok: true, reason: null, state, decisions, removedIds, reward };
  }
  const nextState = Object.freeze({
    ...state,
    loot: Object.freeze(remaining),
    silver: state.silver + reward.silver,
    stones: state.stones + reward.stones,
    processedDropIds: Object.freeze([...state.processedDropIds, ...removedIds]),
  });
  return { ok: true, reason: null, state: nextState, decisions, removedIds, reward };
}

// 도감(코드x) 데이터: 등급·프리셋·가드 설명. UI 표시는 본체 몫.
export const LOOT_CODEX = Object.freeze({
  grades: LOOT_GRADES,
  presets: LOOT_PRESETS.map((p) => p.id),
  protectedReasons: Object.freeze([
    'unknown_grade', 'relic', 'quest_item', 'equipped', 'locked',
    'legendary', 'set_item', 'gem',
  ]),
  dropIdRequiredActions: DROP_ID_REQUIRED_ACTIONS,
  previewReason: 'missing_drop_id',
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
