// enchant_runewords.js — 잿빛 길드 인챈트·룬·룬워드 순수 모듈 (MUSE, 블록15)
//
// 설계 원칙
// - 순수 함수만: DOM 접근 없음, 전역 난수 없음. 난수는 호출자가 주입한다.
// - RNG는 함수형 `() => [0,1)` 과 엔진형 `{ next: () => [0,1) }` 양쪽 호환.
// - 입력 객체/배열은 절대 변형하지 않는다. 실패 시 원본을 그대로 돌려준다.
// - 룬 15종(티어 1~15), 룬워드 8종(2~4소켓, 정확한 순서일 때만 발동),
//   룬 합성 3개 → 다음 티어 1개.
//
// 닷 ACK 반영 (소켓 상한 게이트)
// - 현재 장비(#77 items_legendary)의 소켓은 최대 2개다. 그래서 3~4룬
//   룬워드는 데이터에는 존재하되 기본 상태에서는 해금/표시되지 않는다:
//   각 룬워드의 `available`/`displayable` 플래그가 false이고,
//   listRunewords()/listDisplayableRunewords() 기본값이 이를 숨긴다.
// - 3~4소켓 장비가 생기면 호출자가 maxSockets 옵션을 올려주면 그때부터
//   available/displayable이 true로 계산된다. 데이터 수정은 필요 없다.

/** 현재 장비가 가질 수 있는 최대 소켓 수 (#77 기준). */
export const CURRENT_MAX_SOCKETS = 2;

/** 룬 합성에 필요한 같은 룬 개수. */
export const SYNTHESIS_INPUT_COUNT = 3;

/** 인챈트 최대 레벨. */
export const MAX_ENCHANT_LEVEL = 10;

/** 합산 스탯 상한 (룬+룬워드 보너스 합산 후 적용). */
export const STAT_CAPS = Object.freeze({
  critChance: 75,
  cooldownReduction: 40,
  lifeSteal: 25,
  moveSpeed: 30,
});

function freezeDeep(value) {
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) freezeDeep(value[key]);
    Object.freeze(value);
  }
  return value;
}

// ---------------------------------------------------------------------------
// 룬 15종 — 티어 오름차순. 합성은 티어 n 룬 3개 → 티어 n+1 룬 1개.
// bonuses: 소켓에 박았을 때 장비에 더해지는 스탯.
// ---------------------------------------------------------------------------
export const RUNES = freezeDeep([
  { id: 'ember',   name: '잿불 룬',   tier: 1,  requiredLevel: 1,  value: 10,    bonuses: { atk: 2 } },
  { id: 'salt',    name: '소금 룬',   tier: 2,  requiredLevel: 3,  value: 30,    bonuses: { def: 2 } },
  { id: 'wind',    name: '바람 룬',   tier: 3,  requiredLevel: 5,  value: 90,    bonuses: { moveSpeed: 3 } },
  { id: 'stone',   name: '돌 룬',     tier: 4,  requiredLevel: 8,  value: 270,   bonuses: { hp: 25 } },
  { id: 'tide',    name: '물결 룬',   tier: 5,  requiredLevel: 11, value: 810,   bonuses: { mp: 15 } },
  { id: 'grove',   name: '숲 룬',     tier: 6,  requiredLevel: 14, value: 2400,  bonuses: { hpRegen: 2 } },
  { id: 'iron',    name: '철 룬',     tier: 7,  requiredLevel: 17, value: 7200,  bonuses: { atk: 6, def: 3 } },
  { id: 'silver',  name: '은 룬',     tier: 8,  requiredLevel: 20, value: 21000, bonuses: { critChance: 4 } },
  { id: 'gold',    name: '금 룬',     tier: 9,  requiredLevel: 23, value: 63000, bonuses: { goldFind: 8 } },
  { id: 'moon',    name: '달 룬',     tier: 10, requiredLevel: 26, value: 180000, bonuses: { mp: 40, cooldownReduction: 5 } },
  { id: 'star',    name: '별 룬',     tier: 11, requiredLevel: 29, value: 540000, bonuses: { critChance: 7, atk: 8 } },
  { id: 'abyss',   name: '심연 룬',   tier: 12, requiredLevel: 32, value: 1600000, bonuses: { lifeSteal: 5, atk: 10 } },
  { id: 'dawn',    name: '여명 룬',   tier: 13, requiredLevel: 35, value: 4800000, bonuses: { hp: 120, hpRegen: 5 } },
  { id: 'fate',    name: '운명 룬',   tier: 14, requiredLevel: 38, value: 14000000, bonuses: { critChance: 10, goldFind: 12 } },
  { id: 'crown',   name: '왕관 룬',   tier: 15, requiredLevel: 40, value: 42000000, bonuses: { atk: 25, def: 15, hp: 200 } },
]);

const RUNE_BY_ID = new Map(RUNES.map((r) => [r.id, r]));

// ---------------------------------------------------------------------------
// 룬워드 8종 — 2소켓 3종 / 3소켓 3종 / 4소켓 2종.
// sequence의 정확한 순서로, 빈 소켓 없이 전부 채웠을 때만 발동한다.
// available/displayable: CURRENT_MAX_SOCKETS(2) 기준 현재 해금/표시 여부.
// ---------------------------------------------------------------------------
function runeword(id, name, sequence, bonuses, description) {
  const socketCount = sequence.length;
  const unlocked = socketCount <= CURRENT_MAX_SOCKETS;
  return {
    id,
    name,
    sequence: [...sequence],
    socketCount,
    bonuses,
    description,
    available: unlocked,
    displayable: unlocked,
    lockedReason: unlocked ? null : `requires_${socketCount}_socket_equipment`,
  };
}

export const RUNEWORDS = freezeDeep([
  // 2소켓 — 현재 장비로 해금/표시 가능
  runeword('ashen_edge', '잿빛 날', ['ember', 'iron'],
    { atk: 12, critChance: 5 }, '재와 철이 만나 날이 선다.'),
  runeword('salt_ward', '소금 수호', ['salt', 'stone'],
    { def: 10, hp: 60 }, '소금과 돌의 방벽.'),
  runeword('swift_tide', '빠른 물결', ['wind', 'tide'],
    { moveSpeed: 8, cooldownReduction: 8 }, '바람을 탄 물결처럼 빠르게.'),
  // 3소켓 — 3소켓 장비가 생기기 전에는 잠금 (표시 제한)
  runeword('grove_moon', '숲의 달', ['grove', 'moon', 'silver'],
    { hpRegen: 6, mp: 60, critChance: 6 }, '숲 위에 뜬 달빛.'),
  runeword('golden_dawn', '황금 여명', ['gold', 'dawn', 'star'],
    { goldFind: 25, hp: 150, atk: 15 }, '여명의 빛이 금으로 번진다.'),
  runeword('abyss_pact', '심연의 계약', ['abyss', 'ember', 'fate'],
    { lifeSteal: 10, atk: 30 }, '심연과 맺은 피의 계약.'),
  // 4소켓 — 4소켓 장비가 생기기 전에는 잠금 (표시 제한)
  runeword('crown_of_ash', '잿빛 왕관', ['ember', 'iron', 'star', 'crown'],
    { atk: 60, def: 30, hp: 300, critChance: 12 }, '재에서 태어난 왕의 힘.'),
  runeword('salt_and_rumor', '소금과 소문', ['salt', 'wind', 'gold', 'fate'],
    { goldFind: 40, moveSpeed: 12, def: 20 }, '소금값과 소문은 바람을 탄다.'),
]);

const RUNEWORD_BY_ID = new Map(RUNEWORDS.map((w) => [w.id, w]));

// ---------------------------------------------------------------------------
// RNG — 함수형 / {next()} 양쪽. 잘못된 RNG는 0으로 폴백(추첨 실패로 취급).
// ---------------------------------------------------------------------------
function drawRandom(rng) {
  let value = null;
  if (typeof rng === 'function') value = rng();
  else if (rng && typeof rng.next === 'function') value = rng.next();
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value >= 1) return 1 - Number.EPSILON;
  return value;
}

/** 시드 기반 결정론 RNG. 반환값은 함수이면서 .next()도 가진다. */
export function createRng(seed) {
  let state = (Number.isFinite(seed) ? Math.floor(seed) : 0) >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.next = next;
  return next;
}

// ---------------------------------------------------------------------------
// 룬 조회
// ---------------------------------------------------------------------------
export function getRune(runeId) {
  return RUNE_BY_ID.get(runeId) || null;
}

export function listRunes() {
  return [...RUNES];
}

/** 합성 결과 룬 (최고 티어면 null). */
export function getNextRune(runeId) {
  const rune = getRune(runeId);
  if (!rune || rune.tier >= RUNES.length) return null;
  return RUNES[rune.tier]; // tier는 1부터, 배열 인덱스는 tier가 다음 룬
}

/** 합성 레시피. 합성 불가(최고 티어/미지 룬)면 null. */
export function synthesisRecipe(runeId) {
  const next = getNextRune(runeId);
  if (!next) return null;
  return {
    input: { runeId, count: SYNTHESIS_INPUT_COUNT },
    output: { runeId: next.id, count: 1 },
  };
}

// ---------------------------------------------------------------------------
// 룬 합성 3 → 1
// ---------------------------------------------------------------------------

/**
 * 룬 id 배열 3개를 합성한다. 정확히 같은 룬 3개일 때만 성공.
 * @returns {{ok:true, runeId:string, consumed:string[]} |
 *           {ok:false, reason:string}}
 */
export function combineRunes(runeIds) {
  if (!Array.isArray(runeIds) || runeIds.length !== SYNTHESIS_INPUT_COUNT) {
    return { ok: false, reason: 'needs_exactly_3_runes' };
  }
  const [first, second, third] = runeIds;
  if (!getRune(first)) return { ok: false, reason: 'unknown_rune' };
  if (first !== second || first !== third) {
    return { ok: false, reason: 'runes_must_match' };
  }
  const next = getNextRune(first);
  if (!next) return { ok: false, reason: 'max_tier' };
  return { ok: true, runeId: next.id, consumed: [...runeIds] };
}

/**
 * 인벤토리({runeId: count})에서 같은 룬 3개를 합성한다. 원본 불변.
 * 실패 시 inventory는 원본 참조 그대로 반환한다.
 */
export function synthesizeFromInventory(inventory, runeId) {
  const inv = inventory && typeof inventory === 'object' ? inventory : {};
  if (!getRune(runeId)) return { ok: false, reason: 'unknown_rune', inventory };
  const next = getNextRune(runeId);
  if (!next) return { ok: false, reason: 'max_tier', inventory };
  const count = Number.isFinite(inv[runeId]) ? Math.floor(inv[runeId]) : 0;
  if (count < SYNTHESIS_INPUT_COUNT) {
    return { ok: false, reason: 'not_enough_runes', inventory };
  }
  const nextInventory = { ...inv };
  const remaining = count - SYNTHESIS_INPUT_COUNT;
  if (remaining > 0) nextInventory[runeId] = remaining;
  else delete nextInventory[runeId];
  const owned = Number.isFinite(nextInventory[next.id])
    ? Math.floor(nextInventory[next.id]) : 0;
  nextInventory[next.id] = owned + 1;
  return { ok: true, runeId: next.id, inventory: nextInventory };
}

/**
 * 합성 가능한 룬을 낮은 티어부터 끝까지 자동 합성한다. 원본 불변.
 * 총 가치(3^(tier-1) 합)는 보존된다.
 */
export function autoSynthesize(inventory) {
  const inv = inventory && typeof inventory === 'object' ? inventory : {};
  const result = {};
  for (const rune of RUNES) {
    const count = Number.isFinite(inv[rune.id]) ? Math.floor(inv[rune.id]) : 0;
    if (count > 0) result[rune.id] = count;
  }
  for (let i = 0; i < RUNES.length - 1; i += 1) {
    const rune = RUNES[i];
    const count = result[rune.id] || 0;
    const made = Math.floor(count / SYNTHESIS_INPUT_COUNT);
    if (made <= 0) continue;
    const remaining = count - made * SYNTHESIS_INPUT_COUNT;
    if (remaining > 0) result[rune.id] = remaining;
    else delete result[rune.id];
    const nextId = RUNES[i + 1].id;
    result[nextId] = (result[nextId] || 0) + made;
  }
  return result;
}

// ---------------------------------------------------------------------------
// 룬워드 조회 / 해금 게이트
// ---------------------------------------------------------------------------
export function getRuneword(runewordId) {
  return RUNEWORD_BY_ID.get(runewordId) || null;
}

function resolveRuneword(runewordOrId) {
  if (typeof runewordOrId === 'string') return getRuneword(runewordOrId);
  if (runewordOrId && typeof runewordOrId === 'object') {
    return getRuneword(runewordOrId.id) || null;
  }
  return null;
}

function normalizeMaxSockets(maxSockets) {
  if (!Number.isFinite(maxSockets)) return CURRENT_MAX_SOCKETS;
  return Math.max(0, Math.floor(maxSockets));
}

/**
 * 해당 소켓 상한에서 룬워드가 해금됐는지.
 * 기본값은 현재 상한(2)이라 3~4룬워드는 false.
 */
export function isRunewordAvailable(runewordOrId, maxSockets = CURRENT_MAX_SOCKETS) {
  const word = resolveRuneword(runewordOrId);
  if (!word) return false;
  return word.socketCount <= normalizeMaxSockets(maxSockets);
}

/** 표시 가능 여부 — 해금 전 룬워드는 UI에 노출하지 않는다. */
export function isRunewordDisplayable(runewordOrId, maxSockets = CURRENT_MAX_SOCKETS) {
  return isRunewordAvailable(runewordOrId, maxSockets);
}

/**
 * 룬워드 목록. 기본값은 현재 상한에서 표시 가능한 것만 돌려준다.
 * includeLocked:true면 잠긴 룬워드까지 전부 (데이터 검수용).
 */
export function listRunewords(options = {}) {
  const maxSockets = normalizeMaxSockets(options.maxSockets);
  if (options.includeLocked) return [...RUNEWORDS];
  return RUNEWORDS.filter((w) => w.socketCount <= maxSockets);
}

export function listDisplayableRunewords(maxSockets = CURRENT_MAX_SOCKETS) {
  return listRunewords({ maxSockets });
}

export function listAvailableRunewords(maxSockets = CURRENT_MAX_SOCKETS) {
  return listRunewords({ maxSockets });
}

// ---------------------------------------------------------------------------
// 룬워드 매칭 — 정확한 순서 + 정확한 길이일 때만.
// ---------------------------------------------------------------------------

/**
 * 순서 인식만 한다 (해금 여부와 무관). 데이터 검수/미리보기용.
 * UI 노출·발동에는 matchRuneword를 쓸 것.
 */
export function findRunewordBySequence(runeIds) {
  if (!Array.isArray(runeIds) || runeIds.length === 0) return null;
  for (const word of RUNEWORDS) {
    if (word.sequence.length !== runeIds.length) continue;
    if (word.sequence.every((id, i) => id === runeIds[i])) return word;
  }
  return null;
}

/**
 * 발동 가능한 룬워드 매칭. 순서가 정확하고, 현재 소켓 상한에서
 * 해금된 룬워드일 때만 반환한다. 3~4룬 조합은 기본 상한(2)에서
 * 순서가 맞아도 null이다 (해당 장비가 생긴 뒤 maxSockets를 올려 호출).
 */
export function matchRuneword(runeIds, options = {}) {
  const word = findRunewordBySequence(runeIds);
  if (!word) return null;
  const maxSockets = normalizeMaxSockets(options.maxSockets);
  if (word.socketCount > maxSockets) return null;
  return word;
}

// ---------------------------------------------------------------------------
// 스탯 합산 / 소켓 장착
// ---------------------------------------------------------------------------

/** 룬 개별 보너스 + (발동 시) 룬워드 보너스 합산, 상한 적용. */
export function runeBonuses(runeIds, options = {}) {
  const totals = {};
  const ids = Array.isArray(runeIds) ? runeIds : [];
  for (const id of ids) {
    const rune = getRune(id);
    if (!rune) continue;
    for (const [stat, amount] of Object.entries(rune.bonuses)) {
      totals[stat] = (totals[stat] || 0) + amount;
    }
  }
  const word = matchRuneword(ids, options);
  if (word) {
    for (const [stat, amount] of Object.entries(word.bonuses)) {
      totals[stat] = (totals[stat] || 0) + amount;
    }
  }
  for (const [stat, cap] of Object.entries(STAT_CAPS)) {
    if (totals[stat] > cap) totals[stat] = cap;
  }
  return totals;
}

/**
 * 장비에 룬을 순서대로 박는다. 원본 장비 불변.
 * item: { socketCount:number, runes?:string[], ... }
 * 실패 시 item은 원본 참조 그대로 반환한다.
 * 3~4룬워드 순서를 박으려면 options.maxSockets를 그만큼 올려야 한다
 * (해당 소켓 장비가 실제로 생긴 뒤에만 호출자가 올린다).
 */
export function socketRunes(item, runeIds, options = {}) {
  if (!item || typeof item !== 'object') {
    return { ok: false, reason: 'invalid_item', item };
  }
  const socketCount = Number.isFinite(item.socketCount)
    ? Math.floor(item.socketCount) : 0;
  const ids = Array.isArray(runeIds) ? runeIds : null;
  if (!ids) return { ok: false, reason: 'invalid_runes', item };
  if (ids.length > socketCount) {
    return { ok: false, reason: 'not_enough_sockets', item };
  }
  if (ids.some((id) => !getRune(id))) {
    return { ok: false, reason: 'unknown_rune', item };
  }
  const recognized = findRunewordBySequence(ids);
  const maxSockets = normalizeMaxSockets(options.maxSockets);
  if (recognized && recognized.socketCount > maxSockets) {
    return { ok: false, reason: 'runeword_not_available_yet', item };
  }
  const word = matchRuneword(ids, options);
  const nextItem = {
    ...item,
    runes: [...ids],
    runewordId: word ? word.id : null,
    runeBonuses: runeBonuses(ids, options),
  };
  return { ok: true, item: nextItem, runeword: word };
}

// ---------------------------------------------------------------------------
// 인챈트 — 레벨업 성공 판정 (난수 주입)
// ---------------------------------------------------------------------------

/** 현재 레벨에서 다음 레벨 인챈트 성공률 (0~1). 최대 레벨이면 0. */
export function enchantSuccessRate(level) {
  const lv = Number.isFinite(level) ? Math.floor(level) : 0;
  if (lv < 0) return enchantSuccessRate(0);
  if (lv >= MAX_ENCHANT_LEVEL) return 0;
  // Lv0 100%에서 레벨당 9%p씩 하락, 최소 10%.
  return Math.max(0.1, 1 - lv * 0.09);
}

/**
 * 인챈트 시도. 추첨은 정확히 1회. 원본 불변, 실패해도 레벨 유지
 * (파괴/하락 없음 — 상인 게임 톤에 맞춘 규칙).
 * item: { enchantLevel?:number, ... }
 */
export function attemptEnchant(item, rng) {
  if (!item || typeof item !== 'object') {
    return { ok: false, reason: 'invalid_item', item };
  }
  const level = Number.isFinite(item.enchantLevel)
    ? Math.floor(item.enchantLevel) : 0;
  if (level >= MAX_ENCHANT_LEVEL) {
    return { ok: false, reason: 'max_level', item, level, successRate: 0 };
  }
  const successRate = enchantSuccessRate(level);
  const roll = drawRandom(rng);
  const success = roll < successRate;
  const nextLevel = success ? level + 1 : level;
  return {
    ok: true,
    success,
    level: nextLevel,
    previousLevel: level,
    successRate,
    roll,
    item: success ? { ...item, enchantLevel: nextLevel } : item,
  };
}

// ---------------------------------------------------------------------------
// 룬 드랍 추첨 (난수 주입, 추첨 1회)
// ---------------------------------------------------------------------------

/**
 * 룬 드랍 1회 추첨. 높은 티어일수록 희귀하고, luck(0~)이 높을수록
 * 고티어 가중치가 오른다. maxTier로 드랍 상한을 제한할 수 있다.
 */
export function rollRuneDrop(rng, options = {}) {
  const maxTier = Number.isFinite(options.maxTier)
    ? Math.min(RUNES.length, Math.max(1, Math.floor(options.maxTier)))
    : RUNES.length;
  const luck = Number.isFinite(options.luck) ? Math.max(0, options.luck) : 0;
  const pool = RUNES.slice(0, maxTier);
  const weights = pool.map((rune) => {
    const base = Math.pow(0.55, rune.tier - 1);
    return base * (1 + luck * (rune.tier - 1) * 0.1);
  });
  const total = weights.reduce((sum, w) => sum + w, 0);
  let cursor = drawRandom(rng) * total;
  for (let i = 0; i < pool.length; i += 1) {
    cursor -= weights[i];
    if (cursor < 0) return pool[i];
  }
  return pool[pool.length - 1];
}

// ---------------------------------------------------------------------------
// 데이터 무결성 검수
// ---------------------------------------------------------------------------
export function validateEnchantRunewordData() {
  const errors = [];
  if (RUNES.length !== 15) errors.push(`runes:${RUNES.length}!=15`);
  const runeIds = new Set();
  RUNES.forEach((rune, i) => {
    if (runeIds.has(rune.id)) errors.push(`duplicate_rune:${rune.id}`);
    runeIds.add(rune.id);
    if (rune.tier !== i + 1) errors.push(`rune_tier_order:${rune.id}`);
    if (!(rune.value > 0)) errors.push(`rune_value:${rune.id}`);
    if (i > 0 && rune.value <= RUNES[i - 1].value) {
      errors.push(`rune_value_not_increasing:${rune.id}`);
    }
  });
  if (RUNEWORDS.length !== 8) errors.push(`runewords:${RUNEWORDS.length}!=8`);
  const wordIds = new Set();
  const sequences = new Set();
  for (const word of RUNEWORDS) {
    if (wordIds.has(word.id)) errors.push(`duplicate_runeword:${word.id}`);
    wordIds.add(word.id);
    const key = word.sequence.join('>');
    if (sequences.has(key)) errors.push(`duplicate_sequence:${key}`);
    sequences.add(key);
    if (word.socketCount !== word.sequence.length) {
      errors.push(`socket_count_mismatch:${word.id}`);
    }
    if (word.socketCount < 2 || word.socketCount > 4) {
      errors.push(`socket_count_range:${word.id}`);
    }
    for (const id of word.sequence) {
      if (!runeIds.has(id)) errors.push(`unknown_rune_in_runeword:${word.id}:${id}`);
    }
    const unlocked = word.socketCount <= CURRENT_MAX_SOCKETS;
    if (word.available !== unlocked) errors.push(`available_flag:${word.id}`);
    if (word.displayable !== unlocked) errors.push(`displayable_flag:${word.id}`);
    if (unlocked && word.lockedReason !== null) {
      errors.push(`locked_reason:${word.id}`);
    }
    if (!unlocked && !word.lockedReason) {
      errors.push(`locked_reason_missing:${word.id}`);
    }
  }
  return errors;
}
