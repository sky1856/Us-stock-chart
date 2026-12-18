// RPG Treasure Class(TC) 드롭 테이블 & 매직 찬스(MF) 판정 모듈
// (MUSE, 블록 W — 배정 7844057553 / DOT 7844069448) — 순수 함수만.
// DOM 접근 금지, 전역 난수 직접 호출 금지, 상대경로 import 없음(독립 모듈).
// 모든 수치는 밸런스 가설이다(디아블로2 구조를 본뜬 가설값).
//
// ── MF 적용 범위 명시 (DOT 7844069448) ──────────────────────────────
// MF는 **장비 등급 가중치(등급 확률)만** 바꾼다. 전체 지급량은 늘리지 않는다.
//   MF가 바꾸는 것 : normal/magic/rare/set/unique 등급 확률
//   MF가 바꾸지 않는 것 : TC 픽 수, nodrop 확률, 장비 종류 가중치,
//     룬·보석·부적·물약 독립 드롭 확률, 드롭 개수
// 따라서 같은 시드에서 MF 0과 MF X를 비교하면 드롭 개수·종류·독립 드롭은
// 완전히 동일하고 등급만 같거나 상향된다(compareMagicFindSameSeed 로 증명).
// MF 입력 범위: 0~1000(%)로 명시하고 범위 밖은 경계로 클램프해 보고한다.
//
// ── 멱등 규칙 (DOT 7844069448) ─────────────────────────────────────
// - 드롭은 실제 처치 ID(killId)당 정확히 1회만 생성된다. 같은 killId 재호출
//   (재접속·재시도·다른 MF로 재굴림 시도)은 난수 미소비로 기존 결과를 돌려준다.
//   드롭이 0개였던 처치도 생성 기록에 남아 재굴림할 수 없다.
// - 수동 획득(manual_pickup)·자동 분해(auto_dismantle)·펫 루팅(pet_loot)은
//   전부 같은 드롭 ID(dropId)를 소비한다. 먼저 소비한 경로만 아이템을 받고,
//   나머지 경로는 already_consumed 로 아이템 없이 돌려받는다.
// - 생성/소비는 제거·기록을 하나의 새 state 로 반환한다. 본체는 그 state 를
//   한 번에 저장해야 하며, 일부만 저장하면 중복 지급/소실이 생길 수 있다.
// - 시뮬레이션(compareMagicFindSameSeed)은 집계만 반환하고 dropId 를 만들지
//   않으므로 미리보기로 지급할 수 없다.

export const MONSTER_RANKS = Object.freeze(['normal', 'champion', 'unique', 'act_boss']);

const RANK_ALIASES = Object.freeze({
  normal: 'normal', '일반': 'normal',
  champion: 'champion', '챔피언': 'champion',
  unique: 'unique', '유니크': 'unique', elite: 'unique',
  act_boss: 'act_boss', boss: 'act_boss', '액트보스': 'act_boss', '보스': 'act_boss',
});

export function normalizeRank(rank) {
  if (typeof rank !== 'string') return null;
  return RANK_ALIASES[rank.trim().toLowerCase()] || null;
}

// 등급: 디아2식 normal(흰)/magic(파랑)/rare(노랑)/set(초록)/unique(금).
export const DROP_GRADES = Object.freeze(['normal', 'magic', 'rare', 'set', 'unique']);
export const GRADE_RANK = Object.freeze({ normal: 0, magic: 1, rare: 2, set: 3, unique: 4 });

// ── MF 범위·점감 수식 ────────────────────────────────────────────────
// 입력 MF 범위 0~1000%. 점감은 디아2식: unique MF*250/(MF+250),
// set MF*500/(MF+500), rare MF*600/(MF+600), magic 은 점감 없음(전량 적용).
export const MF_MIN = 0;
export const MF_MAX = 1000;
export const MF_SCOPE = Object.freeze({
  affects: Object.freeze(['equipment_grade_chance']),
  doesNotAffect: Object.freeze([
    'pick_count', 'nodrop_chance', 'equipment_kind_weights',
    'rune_chance', 'gem_chance', 'charm_chance', 'potion_chance', 'drop_count',
  ]),
  summary: 'grade_weights_only',
});

const MF_DIMINISHING = Object.freeze({ unique: 250, set: 500, rare: 600, magic: null });

// MF 정규화: 유한한 숫자만 인정(NaN/문자열/음수 아님 주의 — 음수는 0으로
// 클램프, 1000 초과는 1000으로 클램프). 잘못된 타입은 null(호출 거부 근거).
export function normalizeMagicFind(mf) {
  if (mf === undefined || mf === null) {
    return { input: 0, applied: 0, clamped: false };
  }
  if (typeof mf !== 'number' || !Number.isFinite(mf)) return null;
  const applied = Math.min(MF_MAX, Math.max(MF_MIN, mf));
  return { input: mf, applied, clamped: applied !== mf };
}

// 등급별 유효 MF(%). mf 는 이미 정규화된 applied 값 또는 원본 숫자.
export function effectiveMagicFind(mf) {
  const norm = normalizeMagicFind(mf);
  if (!norm) return null;
  const m = norm.applied;
  const out = {};
  for (const grade of ['magic', 'rare', 'set', 'unique']) {
    const k = MF_DIMINISHING[grade];
    out[grade] = k === null ? m : (m * k) / (m + k);
  }
  return Object.freeze(out);
}

// 등급 기본 확률(몬스터 등급별, MF 0 기준 가설값). 합 < 1, 나머지는 normal.
export const BASE_GRADE_CHANCES = Object.freeze({
  normal: Object.freeze({ magic: 0.12, rare: 0.01, set: 0.002, unique: 0.001 }),
  champion: Object.freeze({ magic: 0.30, rare: 0.04, set: 0.008, unique: 0.004 }),
  unique: Object.freeze({ magic: 0.45, rare: 0.10, set: 0.02, unique: 0.01 }),
  act_boss: Object.freeze({ magic: 0.55, rare: 0.18, set: 0.05, unique: 0.03 }),
});

// 누적 상한(위 등급부터): 어떤 MF에서도 등급 확률이 폭주하지 않게 막는다.
const GRADE_CUMULATIVE_CAPS = Object.freeze({ unique: 0.25, set: 0.40, rare: 0.70, magic: 0.98 });

// MF 적용 등급 확률. 위 등급(unique)부터 누적 임계값을 쌓으므로 MF가 커질수록
// 모든 임계값이 단조 증가한다 → 같은 난수에서는 등급이 같거나 상향만 된다.
export function gradeChances(rank, mf) {
  const r = normalizeRank(rank);
  const norm = normalizeMagicFind(mf);
  if (!r || !norm) return null;
  const eff = effectiveMagicFind(norm.applied);
  const base = BASE_GRADE_CHANCES[r];
  const cumulative = {};
  let acc = 0;
  for (const grade of ['unique', 'set', 'rare', 'magic']) {
    const boosted = base[grade] * (1 + eff[grade] / 100);
    acc = Math.min(GRADE_CUMULATIVE_CAPS[grade], acc + boosted);
    cumulative[grade] = acc;
  }
  return Object.freeze({
    unique: cumulative.unique,
    set: cumulative.set - cumulative.unique,
    rare: cumulative.rare - cumulative.set,
    magic: cumulative.magic - cumulative.rare,
    normal: 1 - cumulative.magic,
  });
}

// 단일 난수 u∈[0,1) → 등급. 임계값은 위 등급부터 누적.
export function gradeForRoll(rank, mf, u) {
  const chances = gradeChances(rank, mf);
  if (!chances || typeof u !== 'number' || !Number.isFinite(u)) return null;
  const x = Math.min(0.999999, Math.max(0, u));
  let acc = 0;
  for (const grade of ['unique', 'set', 'rare', 'magic']) {
    acc += chances[grade];
    if (x < acc) return grade;
  }
  return 'normal';
}

// ── Treasure Class 테이블 ────────────────────────────────────────────
// TC: Act/지역 단위 드롭 풀. entries 는 장비 종류 가중치, nodropWeight 는
// "아무것도 안 나옴" 가중치, independent 는 룬/보석/부적/물약 독립 확률(기본).
// independent 확률은 몬스터 등급 배율만 받고 MF 영향을 받지 않는다.
const EQUIPMENT_KINDS = Object.freeze([
  'weapon', 'armor', 'shield', 'helm', 'gloves', 'boots', 'belt', 'amulet', 'ring',
]);

function tc(id, act, name, areaLevel, nodropWeight, kindWeights, independent) {
  return Object.freeze({
    id, act, name, areaLevel, nodropWeight,
    entries: Object.freeze(EQUIPMENT_KINDS.map((kind, i) => Object.freeze({
      kind, weight: kindWeights[i],
    }))),
    independent: Object.freeze({ ...independent }),
  });
}

export const TREASURE_CLASSES = Object.freeze([
  tc('tc_act1_field', 1, 'Act I 들판', 4, 60,
    [22, 18, 10, 10, 10, 10, 8, 4, 4],
    { rune: 0.004, gem: 0.01, charm: 0.006, potion: 0.18 }),
  tc('tc_act1_dungeon', 1, 'Act I 지하묘지', 9, 52,
    [22, 18, 11, 11, 10, 10, 8, 5, 5],
    { rune: 0.007, gem: 0.016, charm: 0.009, potion: 0.16 }),
  tc('tc_act2_desert', 2, 'Act II 사막', 16, 50,
    [23, 18, 11, 11, 10, 10, 8, 5, 5],
    { rune: 0.01, gem: 0.02, charm: 0.011, potion: 0.15 }),
  tc('tc_act2_tomb', 2, 'Act II 무덤', 21, 44,
    [23, 18, 12, 11, 10, 10, 8, 6, 6],
    { rune: 0.014, gem: 0.026, charm: 0.014, potion: 0.14 }),
  tc('tc_act3_jungle', 3, 'Act III 정글', 27, 42,
    [24, 18, 12, 11, 10, 10, 8, 6, 6],
    { rune: 0.018, gem: 0.032, charm: 0.017, potion: 0.13 }),
  tc('tc_act3_temple', 3, 'Act III 사원', 32, 38,
    [24, 18, 12, 12, 10, 10, 8, 7, 7],
    { rune: 0.023, gem: 0.04, charm: 0.02, potion: 0.12 }),
  tc('tc_act4_hell', 4, 'Act IV 지옥문', 38, 34,
    [25, 18, 12, 12, 10, 10, 8, 7, 7],
    { rune: 0.03, gem: 0.05, charm: 0.025, potion: 0.11 }),
  tc('tc_act4_throne', 4, 'Act IV 왕좌', 44, 28,
    [25, 18, 13, 12, 10, 10, 8, 8, 8],
    { rune: 0.04, gem: 0.065, charm: 0.032, potion: 0.10 }),
]);

const TC_BY_ID = new Map(TREASURE_CLASSES.map((t) => [t.id, t]));

export function getTreasureClass(id) {
  return typeof id === 'string' ? TC_BY_ID.get(id) || null : null;
}

export function listTreasureClasses() {
  return TREASURE_CLASSES.map((t) => t.id);
}

// 몬스터 등급별 TC 픽 수와 nodrop 배율(챔피언 이상은 nodrop 감소, 보스는
// 픽 5회·nodrop 없음에 가깝게). MF와 무관하다.
export const RANK_DROP_PROFILE = Object.freeze({
  normal: Object.freeze({ picks: 1, nodropMultiplier: 1, independentMultiplier: 1 }),
  champion: Object.freeze({ picks: 2, nodropMultiplier: 0.5, independentMultiplier: 2 }),
  unique: Object.freeze({ picks: 3, nodropMultiplier: 0.25, independentMultiplier: 3 }),
  act_boss: Object.freeze({ picks: 5, nodropMultiplier: 0, independentMultiplier: 5 }),
});

export function nodropChance(tcId, rank) {
  const table = getTreasureClass(tcId);
  const r = normalizeRank(rank);
  if (!table || !r) return null;
  const totalWeight = table.entries.reduce((s, e) => s + e.weight, 0);
  const nodrop = table.nodropWeight * RANK_DROP_PROFILE[r].nodropMultiplier;
  return nodrop / (nodrop + totalWeight);
}

// 독립 드롭 확률(룬/보석/부적/물약). MF 인자를 받지 않는다 — 범위 명시의 구현.
export function independentChances(tcId, rank) {
  const table = getTreasureClass(tcId);
  const r = normalizeRank(rank);
  if (!table || !r) return null;
  const mult = RANK_DROP_PROFILE[r].independentMultiplier;
  const out = {};
  for (const kind of ['rune', 'gem', 'charm', 'potion']) {
    out[kind] = Math.min(0.6, table.independent[kind] * mult);
  }
  return Object.freeze(out);
}

// ── 결정론적 RNG ─────────────────────────────────────────────────────
// 시드(문자열/숫자) → FNV-1a 해시 → mulberry32. 같은 시드는 같은 수열.
export function createSeededRng(seed) {
  const text = String(seed);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  let a = h >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class InvalidRngError extends Error {}

// rng: () => [0,1) 함수 또는 { next() } 객체. 잘못된 값은 예외로 전체 굴림을
// 중단시켜 부분 드롭이 생기지 않게 한다(호출 측이 state 무변경으로 거부).
function roll(rng) {
  const v = typeof rng === 'function'
    ? rng()
    : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new InvalidRngError('invalid_rng');
  return Math.min(0.999999, Math.max(0, v));
}

const RUNE_TIERS_BY_ACT = Object.freeze({
  1: Object.freeze(['el', 'eld', 'tir', 'nef']),
  2: Object.freeze(['eth', 'ith', 'tal', 'ral', 'ort']),
  3: Object.freeze(['thul', 'amn', 'sol', 'shael']),
  4: Object.freeze(['dol', 'hel', 'io', 'lum', 'ko']),
});
const GEM_KINDS = Object.freeze(['ruby', 'sapphire', 'emerald', 'topaz', 'amethyst', 'diamond', 'skull']);
const CHARM_SIZES = Object.freeze(['small', 'large', 'grand']);

// 내부 굴림 1회(처치 1건). 반환 아이템에는 dropId 가 없다 — dropId 부여와
// 멱등 기록은 generateDropForKill 만 한다. 굴림 순서와 횟수는 MF와 무관하므로
// 같은 시드에서는 개수·종류·독립 드롭이 동일하고 등급만 달라질 수 있다.
function rollKill(table, rank, mfApplied, rng) {
  const profile = RANK_DROP_PROFILE[rank];
  const totalWeight = table.entries.reduce((s, e) => s + e.weight, 0);
  const nodropWeight = table.nodropWeight * profile.nodropMultiplier;
  const items = [];
  for (let pick = 0; pick < profile.picks; pick += 1) {
    const pickRoll = roll(rng) * (nodropWeight + totalWeight);
    if (pickRoll < nodropWeight) continue; // nodrop
    let cursor = pickRoll - nodropWeight;
    let kind = table.entries[table.entries.length - 1].kind;
    for (const entry of table.entries) {
      if (cursor < entry.weight) { kind = entry.kind; break; }
      cursor -= entry.weight;
    }
    const grade = gradeForRoll(rank, mfApplied, roll(rng));
    items.push(Object.freeze({
      kind, grade, itemLevel: table.areaLevel, source: 'treasure_class',
    }));
  }
  // 독립 굴림: 룬·보석·부적·물약 각각 별도 확률, MF 무관.
  const chances = independentChances(table.id, rank);
  for (const kind of ['rune', 'gem', 'charm', 'potion']) {
    if (roll(rng) >= chances[kind]) continue;
    const detailRoll = roll(rng);
    let detail = null;
    if (kind === 'rune') {
      const tiers = RUNE_TIERS_BY_ACT[table.act];
      detail = tiers[Math.floor(detailRoll * tiers.length)];
    } else if (kind === 'gem') {
      detail = GEM_KINDS[Math.floor(detailRoll * GEM_KINDS.length)];
    } else if (kind === 'charm') {
      detail = CHARM_SIZES[Math.floor(detailRoll * CHARM_SIZES.length)];
    } else {
      detail = detailRoll < 0.5 ? 'health' : 'mana';
    }
    items.push(Object.freeze({
      kind, grade: null, detail, itemLevel: table.areaLevel, source: 'independent',
    }));
  }
  return items;
}

// ── 상태와 멱등 생성/소비 ────────────────────────────────────────────
export const CONSUME_METHODS = Object.freeze(['manual_pickup', 'auto_dismantle', 'pet_loot']);

const METHOD_ALIASES = Object.freeze({
  manual_pickup: 'manual_pickup', pickup: 'manual_pickup', '수동획득': 'manual_pickup',
  auto_dismantle: 'auto_dismantle', dismantle: 'auto_dismantle', '자동분해': 'auto_dismantle',
  pet_loot: 'pet_loot', pet: 'pet_loot', '펫루팅': 'pet_loot',
});

export function normalizeConsumeMethod(method) {
  if (typeof method !== 'string') return null;
  return METHOD_ALIASES[method.trim().toLowerCase()] || null;
}

export function createLootState() {
  return Object.freeze({
    drops: Object.freeze([]),
    generatedKillIds: Object.freeze([]),
    consumedDropIds: Object.freeze([]),
  });
}

const validId = (v) => (typeof v === 'string' && v.trim() !== '' ? v : null);

// 손상 state 검사: 중복 ID, 소비 원장과 드롭 상태 불일치 등은 전체 거부 근거.
function validateState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return 'invalid_state';
  if (!Array.isArray(state.drops)) return 'invalid_drops';
  if (!Array.isArray(state.generatedKillIds)) return 'invalid_generated_kill_ids';
  if (!Array.isArray(state.consumedDropIds)) return 'invalid_consumed_drop_ids';
  const killIds = new Set();
  for (const id of state.generatedKillIds) {
    if (validId(id) === null || killIds.has(id)) return 'invalid_generated_kill_ids';
    killIds.add(id);
  }
  const dropIds = new Set();
  const consumed = new Set();
  for (const drop of state.drops) {
    if (!drop || typeof drop !== 'object') return 'invalid_drops';
    if (validId(drop.dropId) === null || dropIds.has(drop.dropId)) return 'invalid_drops';
    if (validId(drop.killId) === null || !killIds.has(drop.killId)) return 'invalid_drops';
    if (drop.status !== 'available' && drop.status !== 'consumed') return 'invalid_drops';
    dropIds.add(drop.dropId);
    if (drop.status === 'consumed') {
      if (!normalizeConsumeMethod(drop.consumedBy)) return 'invalid_drops';
      consumed.add(drop.dropId);
    }
  }
  if (state.consumedDropIds.length !== consumed.size) return 'invalid_consumed_drop_ids';
  for (const id of state.consumedDropIds) {
    if (validId(id) === null || !consumed.has(id)) return 'invalid_consumed_drop_ids';
  }
  return null;
}

function resolveTable(kill) {
  if (kill.treasureClassId !== undefined && kill.treasureClassId !== null) {
    return getTreasureClass(kill.treasureClassId);
  }
  if (Number.isInteger(kill.act) && kill.act >= 1 && kill.act <= 4) {
    // act 만 주면 해당 Act의 첫 TC(들판/사막/정글/지옥문)를 쓴다.
    return TREASURE_CLASSES.find((t) => t.act === kill.act) || null;
  }
  return null;
}

// 처치 1건의 드롭 생성(멱등).
// kill: { killId, rank, treasureClassId | act, magicFind? }
// opts: { seed } 또는 { rng } 중 하나 필수(결정론 보장, 전역 난수 금지).
// 반환: { ok, reason, duplicate, state, drops, magicFind: {input, applied, clamped} }
// - 같은 killId 재호출: duplicate=true, 기존 drops 반환, state 참조 동일, 난수 미소비.
//   (MF/등급/TC를 바꿔 재호출해도 재굴림되지 않는다.)
// - 잘못된 입력/손상 state/잘못된 rng: ok=false, state 참조 동일, 부분 드롭 없음.
// - 성공: drops(available 상태, dropId 부여)와 생성 기록을 담은 새 state 반환.
//   드롭 0개여도 생성 기록은 남는다.
export function generateDropForKill(state, kill, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const reject = (reason) => ({
    ok: false, reason, duplicate: false, state, drops: [], magicFind: null,
  });
  const stateError = validateState(state);
  if (stateError) return reject(stateError);
  if (!kill || typeof kill !== 'object' || Array.isArray(kill)) return reject('invalid_kill');
  const killId = validId(kill.killId);
  if (killId === null) return reject('missing_kill_id');

  if (state.generatedKillIds.includes(killId)) {
    return {
      ok: true, reason: 'already_generated', duplicate: true, state,
      drops: state.drops.filter((d) => d.killId === killId),
      magicFind: null,
    };
  }

  const rank = normalizeRank(kill.rank);
  if (!rank) return reject('unknown_rank');
  const table = resolveTable(kill);
  if (!table) return reject('unknown_treasure_class');
  const mf = normalizeMagicFind(kill.magicFind);
  if (!mf) return reject('invalid_magic_find');

  let rng = null;
  if (o.rng !== undefined && o.rng !== null) rng = o.rng;
  else if (o.seed !== undefined && o.seed !== null
    && (typeof o.seed === 'string' || typeof o.seed === 'number')) {
    rng = createSeededRng(o.seed);
  }
  if (!rng) return reject('missing_rng');

  let items;
  try {
    items = rollKill(table, rank, mf.applied, rng);
  } catch (err) {
    if (err instanceof InvalidRngError) return reject('invalid_rng');
    throw err;
  }

  const drops = items.map((item, i) => Object.freeze({
    ...item,
    dropId: `drop:${encodeURIComponent(killId)}:${i}`,
    killId,
    treasureClassId: table.id,
    monsterRank: rank,
    magicFindApplied: mf.applied,
    status: 'available',
    consumedBy: null,
  }));
  const nextState = Object.freeze({
    ...state,
    drops: Object.freeze([...state.drops, ...drops]),
    generatedKillIds: Object.freeze([...state.generatedKillIds, killId]),
    consumedDropIds: state.consumedDropIds,
  });
  return {
    ok: true, reason: null, duplicate: false, state: nextState, drops, magicFind: mf,
  };
}

// 드롭 1개 소비(멱등). 수동 획득/자동 분해/펫 루팅이 같은 dropId 를 소비한다.
// 반환: { ok, reason, duplicate, state, item, consumedBy }
// - 첫 소비만 item 을 받고, 이후 어떤 경로든 already_consumed + item=null.
// - 알 수 없는 dropId/경로, 손상 state 는 거부하고 state 참조를 그대로 돌려준다.
export function consumeDrop(state, request) {
  const reject = (reason) => ({
    ok: false, reason, duplicate: false, state, item: null, consumedBy: null,
  });
  const stateError = validateState(state);
  if (stateError) return reject(stateError);
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    return reject('invalid_request');
  }
  const method = normalizeConsumeMethod(request.method);
  if (!method) return reject('unknown_method');
  const dropId = validId(request.dropId);
  if (dropId === null) return reject('missing_drop_id');
  const drop = state.drops.find((d) => d.dropId === dropId);
  if (!drop) return reject('unknown_drop_id');
  if (drop.status === 'consumed') {
    return {
      ok: true, reason: 'already_consumed', duplicate: true, state,
      item: null, consumedBy: drop.consumedBy,
    };
  }
  const consumedDrop = Object.freeze({ ...drop, status: 'consumed', consumedBy: method });
  const nextState = Object.freeze({
    ...state,
    drops: Object.freeze(state.drops.map((d) => (d.dropId === dropId ? consumedDrop : d))),
    generatedKillIds: state.generatedKillIds,
    consumedDropIds: Object.freeze([...state.consumedDropIds, dropId]),
  });
  return {
    ok: true, reason: null, duplicate: false, state: nextState,
    item: consumedDrop, consumedBy: method,
  };
}

// ── 같은 시드 MF 비교 (DOT: 두 경우 비교) ───────────────────────────
// 같은 시드로 MF 0과 MF X를 trials회 굴려 집계만 비교한다(dropId 없음, 지급 불가).
// MF 범위 명시대로 총 개수·종류·독립 드롭은 동일하고 등급 분포만 달라진다.
export function compareMagicFindSameSeed(opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const rank = normalizeRank(o.rank ?? 'normal');
  const table = resolveTable(o) || getTreasureClass('tc_act1_field');
  const mf = normalizeMagicFind(o.magicFind ?? 300);
  const trials = Number.isInteger(o.trials) && o.trials > 0 && o.trials <= 100000
    ? o.trials : null;
  if (!rank || !mf || trials === null
    || (typeof o.seed !== 'string' && typeof o.seed !== 'number')) {
    return { ok: false, reason: 'invalid_compare_options' };
  }
  const run = (mfApplied) => {
    const rng = createSeededRng(o.seed);
    const agg = {
      totalDrops: 0, equipment: 0,
      byKind: {}, byGrade: { normal: 0, magic: 0, rare: 0, set: 0, unique: 0 },
      independent: { rune: 0, gem: 0, charm: 0, potion: 0 },
    };
    for (let i = 0; i < trials; i += 1) {
      for (const item of rollKill(table, rank, mfApplied, rng)) {
        agg.totalDrops += 1;
        agg.byKind[item.kind] = (agg.byKind[item.kind] || 0) + 1;
        if (item.source === 'treasure_class') {
          agg.equipment += 1;
          agg.byGrade[item.grade] += 1;
        } else {
          agg.independent[item.kind] += 1;
        }
      }
    }
    return agg;
  };
  const baseline = run(0);
  const boosted = run(mf.applied);
  return {
    ok: true,
    reason: null,
    scope: MF_SCOPE.summary,
    mfRange: Object.freeze({ min: MF_MIN, max: MF_MAX }),
    magicFind: mf,
    rank,
    treasureClassId: table.id,
    trials,
    baseline,
    boosted,
    totalCountEqual: baseline.totalDrops === boosted.totalDrops,
    kindsEqual: JSON.stringify(baseline.byKind) === JSON.stringify(boosted.byKind),
    independentEqual: JSON.stringify(baseline.independent)
      === JSON.stringify(boosted.independent),
  };
}

// 데이터 자기검증: TC 가중치/확률, 등급 확률 합, MF 점감 단조성.
export function validateLootDropTableData() {
  const errors = [];
  if (TREASURE_CLASSES.length !== 8) errors.push('tc_count');
  const seen = new Set();
  for (const table of TREASURE_CLASSES) {
    if (seen.has(table.id)) errors.push(`duplicate_tc:${table.id}`);
    seen.add(table.id);
    if (!(table.nodropWeight >= 0)) errors.push(`nodrop_weight:${table.id}`);
    if (table.entries.length !== EQUIPMENT_KINDS.length) errors.push(`entries:${table.id}`);
    for (const entry of table.entries) {
      if (!(entry.weight > 0)) errors.push(`entry_weight:${table.id}:${entry.kind}`);
    }
    for (const kind of ['rune', 'gem', 'charm', 'potion']) {
      const p = table.independent[kind];
      if (!(p > 0 && p < 1)) errors.push(`independent:${table.id}:${kind}`);
    }
  }
  for (const rank of MONSTER_RANKS) {
    for (const mf of [0, 100, 300, 1000]) {
      const chances = gradeChances(rank, mf);
      const sum = DROP_GRADES.reduce((s, g) => s + chances[g], 0);
      if (Math.abs(sum - 1) > 1e-9) errors.push(`grade_sum:${rank}:${mf}`);
      for (const g of DROP_GRADES) {
        if (!(chances[g] >= 0 && chances[g] <= 1)) errors.push(`grade_range:${rank}:${mf}:${g}`);
      }
    }
    // MF가 커지면 normal 확률은 줄고 unique 확률은 는다(단조).
    if (!(gradeChances(rank, 1000).normal < gradeChances(rank, 0).normal)) {
      errors.push(`mf_normal_monotonic:${rank}`);
    }
    if (!(gradeChances(rank, 1000).unique > gradeChances(rank, 0).unique)) {
      errors.push(`mf_unique_monotonic:${rank}`);
    }
  }
  // 점감: 유효 MF는 입력보다 작고, 입력이 커질수록 증가폭이 준다.
  const eff100 = effectiveMagicFind(100);
  const eff1000 = effectiveMagicFind(1000);
  if (!(eff100.unique < 100 && eff1000.unique < 1000)) errors.push('mf_diminishing_below_input');
  if (!(eff1000.unique - eff100.unique < 900)) errors.push('mf_diminishing_slope');
  if (MF_SCOPE.summary !== 'grade_weights_only') errors.push('mf_scope');
  return errors;
}
