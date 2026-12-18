// elite_affixes.js — 챔피언/유니크 엘리트 수식어 모듈 (디아블로 블록 H)
//
// 순수 함수 모듈: 화면 객체를 쓰지 않고, 비결정 난수를 쓰지 않으며,
// 입력 객체를 절대 변경하지 않는다. 오염된 입력(타입 오류·NaN·범위 밖·
// 던지는 getter/Proxy 등)에도 예외를 던지지 않고 { ok:false, error }를
// 반환한다.
//
// 수식어 15종
//   신속·화염강화·냉기강화·번개방출·돌피부·마법저항·저주·흡혈·순간이동·
//   분열·강력·마나연소·독강화·오라강화·스펙트럴히트
//   일부는 최소 층(minFloor)이 있어 층이 깊어질수록 조합 풀이 넓어진다.
//
// 조합 규칙
//   - 난이도별 개수: 보통(normal) 1개 · 악몽(nightmare) 2개 · 지옥(hell) 3개
//   - 챔피언(champion)과 유니크(unique) 모두 같은 개수를 받는다.
//     유니크는 개수 대신 효과 배율이 1.25배다.
//   - 중복 없음: 부분 Fisher-Yates로 풀에서 비복원 추출한다.
//   - 시드 결정론: seed(숫자/문자열)+층+난이도+등급을 섞어 내부 RNG를
//     만들므로 같은 입력은 항상 같은 조합을 낸다.
//   - 외부 RNG 주입도 가능: 함수형 (() => number) 또는 { next() } 객체.
//     rng가 주어지면 seed보다 우선한다. 추첨 횟수는 수식어 개수와 같고,
//     각 추첨값은 유한한 [0, 1) 숫자여야 한다. NaN/Infinity/범위 밖/
//     예외를 던지는 RNG는 클램프 없이 invalid_rng로 전체를 거부하며
//     부분 조합을 반환하지 않는다(무변경 거부).
//
// 효과 산출 (computeAffixEffects)
//   - 저항(fire/cold/lightning/poison/physical/magic)·공격속도 배율·
//     이동속도 배율·피해 배율·원소 추가피해·흡혈·저주·순간이동·분열·
//     마나연소·오라·방어무시를 합산하고 CAPS로 캡을 적용한다.
//   - 사망 폭발(화염)·사망 노바(냉기)·번개 방출·독 구름·분열 소환 등
//     트리거 목록을 함께 산출한다. 실제 피해량은
//     calculateTriggerDamage로 최대 체력 기준 산출하며 캡이 적용된다.
//   - 층 스케일: 1층 1.0배에서 층당 +2%, 51층 이상 2.0배로 캡.
//     난이도 배율: 보통 1 · 악몽 1.25 · 지옥 1.5. 저항은 스케일하지
//     않는다(캡 75가 곧 상한이라 층으로 부풀리지 않는다).
//
// 저항 합산 규칙 (단위: 전부 퍼센트포인트 %p, 40 = 40%)
//   최종 저항 = clamp(기본 저항 + 난이도 저항 + 수식어 저항, -100, 75)
//   세 성분 모두 같은 %p 단위이며 어느 성분도 다른 성분을 덮어쓰지
//   않는다. 예: 기본 화염 40 + 난이도 0 + 수식어 10 = 50.
//   - effects.resistances: 수식어분만 캡 75로 자른 값(기존 호환용).
//     최종 저항이 아니므로 몬스터 기본 저항에 그대로 대입하면 안 된다.
//   - effects.affixResistances: 캡 전 수식어 합산 원값(델타).
//     기본이 음수(취약)일 때 캡 전 합산해야 정확하므로 최종 계산은
//     이 원값을 쓴다. 예: 기본 -20 + 수식어 원값 80 = 60 (75로 먼저
//     자르면 55가 되는 오류 방지).
//   - effects.finalResistances: 위 식으로 합산·캡 적용한 최종값.
//   applyAffixesToMonster도 같은 식으로 monster.resistances(기본)를
//   보존해 합산한다. 난이도 저항은 options.difficultyResistances >
//   monster.difficultyResistances > effects.difficultyResistances 순으로
//   한 출처만 쓴다(같은 값을 두 곳에 넣어도 이중 합산하지 않음).
//
// 사망 효과 멱등성
//   deathTriggers는 순수 피해 계산만 한다(호출할 때마다 같은 결과).
//   본편은 resolveDeathTriggersOnce(effects, { maxHp, deathId }, ledger)를
//   써야 하며, 같은 deathId는 원장(ledger)에 기록된 뒤 재호출·저장/
//   재로드 후에도 다시 발동하지 않는다. 원장은 JSON 직렬화 가능한
//   plain object이며, 반환된 새 원장을 저장본에 반영해야 한다.

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

// 던지는 getter/Proxy에도 예외 없이 undefined를 돌려준다.
function safeGet(obj, key) {
  try {
    return obj[key];
  } catch {
    return undefined;
  }
}

function round4(n) {
  return Math.round(n * 10000) / 10000;
}

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

// ---- 상수 -------------------------------------------------------------------

export const DIFFICULTIES = Object.freeze(['normal', 'nightmare', 'hell']);
export const RANKS = Object.freeze(['champion', 'unique']);

export const AFFIX_COUNT_BY_DIFFICULTY = Object.freeze({
  normal: 1,
  nightmare: 2,
  hell: 3,
});

const DIFFICULTY_ALIASES = Object.freeze({
  normal: 'normal', '보통': 'normal',
  nightmare: 'nightmare', '악몽': 'nightmare',
  hell: 'hell', '지옥': 'hell',
});

const RANK_ALIASES = Object.freeze({
  champion: 'champion', '챔피언': 'champion',
  unique: 'unique', '유니크': 'unique',
});

const DIFFICULTY_MULT = Object.freeze({ normal: 1, nightmare: 1.25, hell: 1.5 });
const RANK_MULT = Object.freeze({ champion: 1, unique: 1.25 });

export const MAX_FLOOR = 999;
export const FLOOR_SCALE_CAP = 2;

export const CAPS = Object.freeze({
  resistance: 75,          // 원소/물리/마법 저항 각각 (%)
  attackSpeedMult: 2,      // 공격속도 배율
  moveSpeedMult: 1.75,     // 이동속도 배율
  damageMult: 3,           // 피해 배율
  elementalDamage: 1.5,    // 원소별 추가피해 (기본 피해 대비 비율)
  lifeStealPct: 25,        // 흡혈 (%)
  curseChancePct: 50,      // 저주 발동 확률 (%)
  curseDamageTakenMult: 2, // 저주 시 받는 피해 배율
  teleportChancePct: 40,   // 피격 시 순간이동 확률 (%)
  splitSpawnCount: 6,      // 분열 소환 수
  manaBurnPct: 50,         // 타격당 마나 연소 (최대 마나 대비 %)
  armorIgnorePct: 75,      // 방어 무시 (%)
  auraRadius: 6,           // 오라 반경
  triggerDamageMult: 1,    // 트리거 피해 (몬스터 최대 체력 대비 비율) 상한
  resistanceMin: -100,     // 최종 저항 하한 (%p, 취약 표현 허용)
});

export const RESISTANCE_ELEMENTS = Object.freeze(
  ['fire', 'cold', 'lightning', 'poison', 'physical', 'magic']);
export const RESISTANCE_UNIT = 'percentage_points'; // %p
export const RESISTANCE_CAP = CAPS.resistance;
export const RESISTANCE_MIN = CAPS.resistanceMin;

const ELEMENTAL_DAMAGE_ELEMENTS = Object.freeze(
  ['fire', 'cold', 'lightning', 'poison', 'magic']);

// 저항 객체를 6원소 전부 있는 정규형으로. undefined면 0으로 채운다.
// 미지 원소·비유한·|값|>100(%p 성분 범위 밖)이면 null(오염).
function normalizeResistances(value) {
  const out = { fire: 0, cold: 0, lightning: 0, poison: 0, physical: 0, magic: 0 };
  if (value === undefined) return out;
  if (!isPlainObject(value)) return null;
  for (const key of Object.keys(value)) {
    if (!RESISTANCE_ELEMENTS.includes(key)) return null;
    const v = safeGet(value, key);
    if (typeof v !== 'number' || !Number.isFinite(v) || v < -100 || v > 100) return null;
    out[key] = v;
  }
  return out;
}

function sumResistances(base, difficulty, affixRaw) {
  const out = {};
  for (const el of RESISTANCE_ELEMENTS) {
    out[el] = round4(clamp(base[el] + difficulty[el] + affixRaw[el],
      RESISTANCE_MIN, RESISTANCE_CAP));
  }
  return out;
}

// 수식어 정의. resist/배율은 기본값이며 층·난이도·등급 스케일이
// computeAffixEffects에서 적용된다(저항 제외).
export const AFFIXES = Object.freeze([
  Object.freeze({ id: 'swift', nameKo: '신속', nameEn: 'Extra Fast', minFloor: 1,
    attackSpeedMult: 1.5, moveSpeedMult: 1.4 }),
  Object.freeze({ id: 'fire_enchanted', nameKo: '화염강화', nameEn: 'Fire Enchanted', minFloor: 1,
    damageMult: 1.25, elementalDamage: Object.freeze({ fire: 0.5 }),
    resistances: Object.freeze({ fire: 50 }),
    trigger: Object.freeze({ type: 'death_explosion', element: 'fire', damageMult: 0.5, radius: 3 }) }),
  Object.freeze({ id: 'cold_enchanted', nameKo: '냉기강화', nameEn: 'Cold Enchanted', minFloor: 1,
    damageMult: 1.25, elementalDamage: Object.freeze({ cold: 0.5 }),
    resistances: Object.freeze({ cold: 50 }),
    trigger: Object.freeze({ type: 'death_nova', element: 'cold', damageMult: 0.4, radius: 4 }) }),
  Object.freeze({ id: 'lightning_enchanted', nameKo: '번개방출', nameEn: 'Lightning Enchanted', minFloor: 3,
    damageMult: 1.2, elementalDamage: Object.freeze({ lightning: 0.5 }),
    resistances: Object.freeze({ lightning: 50 }),
    trigger: Object.freeze({ type: 'charged_bolts', element: 'lightning', damageMult: 0.25, radius: 5, on: 'hit' }) }),
  Object.freeze({ id: 'stone_skin', nameKo: '돌피부', nameEn: 'Stone Skin', minFloor: 1,
    resistances: Object.freeze({ physical: 50 }) }),
  Object.freeze({ id: 'magic_resistant', nameKo: '마법저항', nameEn: 'Magic Resistant', minFloor: 5,
    resistances: Object.freeze({ magic: 60, fire: 30, cold: 30, lightning: 30 }) }),
  Object.freeze({ id: 'cursed', nameKo: '저주', nameEn: 'Cursed', minFloor: 3,
    curse: Object.freeze({ chancePct: 30, durationSec: 8, damageTakenMult: 1.5 }) }),
  Object.freeze({ id: 'vampiric', nameKo: '흡혈', nameEn: 'Vampiric', minFloor: 5,
    lifeStealPct: 15 }),
  Object.freeze({ id: 'teleport', nameKo: '순간이동', nameEn: 'Teleport', minFloor: 8,
    teleport: Object.freeze({ chancePct: 25, cooldownSec: 5 }) }),
  Object.freeze({ id: 'splitting', nameKo: '분열', nameEn: 'Splitting', minFloor: 6,
    splitSpawnCount: 3,
    trigger: Object.freeze({ type: 'split_spawn', element: null, damageMult: 0, radius: 2 }) }),
  Object.freeze({ id: 'extra_strong', nameKo: '강력', nameEn: 'Extra Strong', minFloor: 1,
    damageMult: 1.75, attackSpeedMult: 1.1 }),
  Object.freeze({ id: 'mana_burn', nameKo: '마나연소', nameEn: 'Mana Burn', minFloor: 4,
    manaBurnPct: 25, elementalDamage: Object.freeze({ magic: 0.3 }) }),
  Object.freeze({ id: 'poison_enchanted', nameKo: '독강화', nameEn: 'Poison Enchanted', minFloor: 2,
    damageMult: 1.2, elementalDamage: Object.freeze({ poison: 0.5 }),
    resistances: Object.freeze({ poison: 50 }),
    trigger: Object.freeze({ type: 'poison_cloud', element: 'poison', damageMult: 0.3, radius: 3 }) }),
  Object.freeze({ id: 'aura_enchanted', nameKo: '오라강화', nameEn: 'Aura Enchanted', minFloor: 10,
    damageMult: 1.3, attackSpeedMult: 1.2,
    aura: Object.freeze({ radius: 4, damageMult: 1.3 }) }),
  Object.freeze({ id: 'spectral_hit', nameKo: '스펙트럴히트', nameEn: 'Spectral Hit', minFloor: 7,
    damageMult: 1.3, armorIgnorePct: 50,
    elementalDamage: Object.freeze({ fire: 0.2, cold: 0.2, lightning: 0.2 }) }),
]);

export const AFFIX_IDS = Object.freeze(AFFIXES.map((a) => a.id));

const AFFIX_BY_ID = new Map(AFFIXES.map((a) => [a.id, a]));

export function getAffix(id) {
  if (typeof id !== 'string') return null;
  return AFFIX_BY_ID.get(id) ?? null;
}

// 해당 층에서 등장 가능한 수식어 풀 (정의 순서 유지, 새 배열 반환)
export function affixPoolForFloor(floor) {
  if (!isValidFloor(floor)) return null;
  return AFFIXES.filter((a) => a.minFloor <= floor);
}

function isValidFloor(floor) {
  return Number.isSafeInteger(floor) && floor >= 1 && floor <= MAX_FLOOR;
}

function normalizeDifficulty(value) {
  if (typeof value !== 'string') return null;
  return DIFFICULTY_ALIASES[value] ?? null;
}

function normalizeRank(value) {
  if (value === undefined) return 'champion';
  if (typeof value !== 'string') return null;
  return RANK_ALIASES[value] ?? null;
}

// ---- 시드 RNG ---------------------------------------------------------------
// FNV-1a 해시 + mulberry32. 같은 시드는 항상 같은 수열을 낸다.

function hashSeedString(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  // avalanche
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  return h >>> 0;
}

function isValidSeed(seed) {
  if (typeof seed === 'number') return Number.isFinite(seed);
  if (typeof seed === 'string') return seed.length > 0 && seed.length <= 256;
  return false;
}

// 시드 -> 결정론 RNG. 함수형으로 호출해도 되고 { next() }로도 쓸 수 있다.
// 잘못된 시드면 예외 없이 null.
export function createSeededRng(seed) {
  if (!isValidSeed(seed)) return null;
  let state = hashSeedString(String(seed)) || 0x9e3779b9;
  const rng = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rng.next = rng;
  return rng;
}

// 외부 RNG(함수형/{next()})에서 한 번 추첨. 비정상이면 null.
function drawOnce(rng) {
  let value;
  try {
    if (typeof rng === 'function') value = rng();
    else if (rng !== null && typeof rng === 'object' && typeof safeGet(rng, 'next') === 'function') {
      value = rng.next();
    } else return null;
  } catch {
    return null;
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= 1) return null;
  return value;
}

function isUsableRng(rng) {
  return typeof rng === 'function'
    || (rng !== null && typeof rng === 'object' && typeof safeGet(rng, 'next') === 'function');
}

// ---- 조합 추첨 --------------------------------------------------------------
// rollEliteAffixes({ seed, floor, difficulty, rank?, rng? })
// 성공: { ok:true, affixes:[정의...], affixIds, count, floor, difficulty,
//         rank, draws, effects }
// 실패: { ok:false, error, affixes:[], affixIds:[], draws }
//   error: invalid_input | invalid_floor | invalid_difficulty |
//          invalid_rank | invalid_seed | invalid_rng | invalid_resistances
export function rollEliteAffixes(input) {
  const fail = (error, draws = 0) => ({
    ok: false, error, affixes: [], affixIds: [], count: 0, draws,
  });
  try {
    if (!isPlainObject(input)) return fail('invalid_input');
    const floor = safeGet(input, 'floor');
    const difficulty = normalizeDifficulty(safeGet(input, 'difficulty'));
    const rank = normalizeRank(safeGet(input, 'rank'));
    if (!isValidFloor(floor)) return fail('invalid_floor');
    if (!difficulty) return fail('invalid_difficulty');
    if (!rank) return fail('invalid_rank');
    const baseResistances = normalizeResistances(safeGet(input, 'baseResistances'));
    const difficultyResistances = normalizeResistances(safeGet(input, 'difficultyResistances'));
    if (baseResistances === null || difficultyResistances === null) {
      return fail('invalid_resistances');
    }

    const externalRng = safeGet(input, 'rng');
    let rng;
    if (externalRng !== undefined) {
      if (!isUsableRng(externalRng)) return fail('invalid_rng');
      rng = externalRng;
    } else {
      const seed = safeGet(input, 'seed');
      if (!isValidSeed(seed)) return fail('invalid_seed');
      // 층/난이도/등급을 섞어 같은 시드라도 층·난이도별 조합이 갈린다.
      rng = createSeededRng(`${String(seed)}|${floor}|${difficulty}|${rank}`);
    }

    const count = AFFIX_COUNT_BY_DIFFICULTY[difficulty];
    const pool = affixPoolForFloor(floor).slice();
    if (pool.length < count) return fail('invalid_floor'); // 현재 정의에선 도달 불가

    // 부분 Fisher-Yates: 정확히 count회 추첨, 비복원이라 중복 없음.
    const picked = [];
    for (let i = 0; i < count; i += 1) {
      const roll = drawOnce(rng);
      if (roll === null) return fail('invalid_rng', i);
      const j = i + Math.floor(roll * (pool.length - i));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
      picked.push(pool[i]);
    }

    const effects = computeAffixEffects(picked.map((a) => a.id),
      { floor, difficulty, rank, baseResistances, difficultyResistances });
    return {
      ok: true,
      affixes: picked,
      affixIds: picked.map((a) => a.id),
      count,
      floor,
      difficulty,
      rank,
      draws: count,
      effects: effects.ok ? effects.effects : null,
    };
  } catch {
    return fail('invalid_input');
  }
}

// ---- 효과 산출 --------------------------------------------------------------
// computeAffixEffects(affixIds, { floor, difficulty, rank? })
// 중복 id는 duplicate_affix, 미지 id는 unknown_affix로 거부한다
// (조용히 이중 합산하지 않는다).
export function computeAffixEffects(affixIds, context) {
  const fail = (error) => ({ ok: false, error, effects: null });
  try {
    if (!Array.isArray(affixIds) || affixIds.length === 0 || affixIds.length > AFFIXES.length) {
      return fail('invalid_input');
    }
    if (!isPlainObject(context)) return fail('invalid_input');
    const floor = safeGet(context, 'floor');
    const difficulty = normalizeDifficulty(safeGet(context, 'difficulty'));
    const rank = normalizeRank(safeGet(context, 'rank'));
    if (!isValidFloor(floor)) return fail('invalid_floor');
    if (!difficulty) return fail('invalid_difficulty');
    if (!rank) return fail('invalid_rank');
    const baseResistances = normalizeResistances(safeGet(context, 'baseResistances'));
    const difficultyResistances = normalizeResistances(safeGet(context, 'difficultyResistances'));
    if (baseResistances === null || difficultyResistances === null) {
      return fail('invalid_resistances');
    }

    const seen = new Set();
    const defs = [];
    for (const id of affixIds) {
      if (typeof id !== 'string' || !AFFIX_BY_ID.has(id)) return fail('unknown_affix');
      if (seen.has(id)) return fail('duplicate_affix');
      seen.add(id);
      defs.push(AFFIX_BY_ID.get(id));
    }

    const floorScale = Math.min(FLOOR_SCALE_CAP, 1 + (floor - 1) * 0.02);
    const scale = floorScale * DIFFICULTY_MULT[difficulty] * RANK_MULT[rank];
    // 배율형 보너스는 (배율-1)에 스케일을 곱해 합산한다.
    const scaledBonus = (mult) => (mult - 1) * scale;

    const resistances = { fire: 0, cold: 0, lightning: 0, poison: 0, physical: 0, magic: 0 };
    const elementalDamage = { fire: 0, cold: 0, lightning: 0, poison: 0, magic: 0 };
    let attackSpeedBonus = 0;
    let moveSpeedBonus = 0;
    let damageBonus = 0;
    let lifeStealPct = 0;
    let manaBurnPct = 0;
    let armorIgnorePct = 0;
    let splitSpawnCount = 0;
    let curse = null;
    let teleport = null;
    let aura = null;
    const triggers = [];

    for (const def of defs) {
      if (def.resistances) {
        for (const [el, v] of Object.entries(def.resistances)) resistances[el] += v;
      }
      if (def.elementalDamage) {
        for (const [el, v] of Object.entries(def.elementalDamage)) {
          elementalDamage[el] += v * scale;
        }
      }
      if (def.attackSpeedMult) attackSpeedBonus += scaledBonus(def.attackSpeedMult);
      if (def.moveSpeedMult) moveSpeedBonus += scaledBonus(def.moveSpeedMult);
      if (def.damageMult) damageBonus += scaledBonus(def.damageMult);
      if (def.lifeStealPct) lifeStealPct += def.lifeStealPct * scale;
      if (def.manaBurnPct) manaBurnPct += def.manaBurnPct * scale;
      if (def.armorIgnorePct) armorIgnorePct += def.armorIgnorePct * scale;
      if (def.splitSpawnCount) splitSpawnCount += def.splitSpawnCount;
      if (def.curse) {
        curse = {
          chancePct: round4(clamp(def.curse.chancePct * scale, 0, CAPS.curseChancePct)),
          durationSec: def.curse.durationSec,
          damageTakenMult: round4(clamp(
            1 + scaledBonus(def.curse.damageTakenMult), 1, CAPS.curseDamageTakenMult)),
        };
      }
      if (def.teleport) {
        teleport = {
          chancePct: round4(clamp(def.teleport.chancePct * scale, 0, CAPS.teleportChancePct)),
          cooldownSec: def.teleport.cooldownSec,
        };
      }
      if (def.aura) {
        aura = {
          radius: Math.min(CAPS.auraRadius, def.aura.radius),
          damageMult: round4(1 + scaledBonus(def.aura.damageMult)),
        };
      }
      if (def.trigger) {
        triggers.push({
          affixId: def.id,
          type: def.trigger.type,
          element: def.trigger.element,
          on: def.trigger.on ?? 'death',
          damageMult: round4(clamp(def.trigger.damageMult * scale, 0, CAPS.triggerDamageMult)),
          radius: def.trigger.radius,
          ...(def.id === 'splitting'
            ? { spawnCount: Math.min(CAPS.splitSpawnCount, splitSpawnCount) }
            : {}),
        });
      }
    }

    // affixResistances는 캡 전 원값 델타, resistances는 기존 호환용 캡값.
    const affixResistances = { ...resistances };
    for (const el of Object.keys(resistances)) {
      resistances[el] = clamp(resistances[el], 0, CAPS.resistance);
    }
    const finalResistances = sumResistances(
      baseResistances, difficultyResistances, affixResistances);
    for (const el of Object.keys(elementalDamage)) {
      elementalDamage[el] = round4(clamp(elementalDamage[el], 0, CAPS.elementalDamage));
    }

    return {
      ok: true,
      effects: {
        affixIds: defs.map((d) => d.id),
        floor,
        difficulty,
        rank,
        scale: round4(scale),
        resistanceUnit: RESISTANCE_UNIT,
        resistanceCap: RESISTANCE_CAP,
        resistanceMin: RESISTANCE_MIN,
        baseResistances,
        difficultyResistances,
        affixResistances,
        resistances,
        finalResistances,
        elementalDamage,
        attackSpeedMult: round4(clamp(1 + attackSpeedBonus, 1, CAPS.attackSpeedMult)),
        moveSpeedMult: round4(clamp(1 + moveSpeedBonus, 1, CAPS.moveSpeedMult)),
        damageMult: round4(clamp(1 + damageBonus, 1, CAPS.damageMult)),
        lifeStealPct: round4(clamp(lifeStealPct, 0, CAPS.lifeStealPct)),
        manaBurnPct: round4(clamp(manaBurnPct, 0, CAPS.manaBurnPct)),
        armorIgnorePct: round4(clamp(armorIgnorePct, 0, CAPS.armorIgnorePct)),
        splitSpawnCount: Math.min(CAPS.splitSpawnCount, splitSpawnCount),
        curse,
        teleport,
        aura,
        triggers,
      },
    };
  } catch {
    return fail('invalid_input');
  }
}

// ---- 트리거 피해 ------------------------------------------------------------
// calculateTriggerDamage(trigger, { maxHp }) — 사망 폭발/방출 등의
// 실제 피해. maxHp 대비 비율에 CAPS.triggerDamageMult 캡을 적용한다.
// 오염 입력이면 예외 없이 null.
export function calculateTriggerDamage(trigger, context) {
  try {
    if (!isPlainObject(trigger) || !isPlainObject(context)) return null;
    const damageMult = safeGet(trigger, 'damageMult');
    const maxHp = safeGet(context, 'maxHp');
    if (typeof damageMult !== 'number' || !Number.isFinite(damageMult) || damageMult < 0) return null;
    if (typeof maxHp !== 'number' || !Number.isFinite(maxHp) || maxHp <= 0) return null;
    const capped = clamp(damageMult, 0, CAPS.triggerDamageMult);
    return {
      type: typeof safeGet(trigger, 'type') === 'string' ? trigger.type : null,
      element: typeof safeGet(trigger, 'element') === 'string' ? trigger.element : null,
      damage: round4(maxHp * capped),
      radius: typeof safeGet(trigger, 'radius') === 'number' && Number.isFinite(trigger.radius)
        ? Math.max(0, trigger.radius) : 0,
    };
  } catch {
    return null;
  }
}

// 사망 시 발동하는 트리거만 골라 피해까지 산출한다(순수 계산, 멱등 보장
// 없음). 본편 발동은 resolveDeathTriggersOnce를 써야 같은 사망 ID당
// 1회로 제한된다. effects는 computeAffixEffects/rollEliteAffixes의 객체.
export function deathTriggers(effects, context) {
  try {
    if (!isPlainObject(effects) || !Array.isArray(safeGet(effects, 'triggers'))) return null;
    const out = [];
    for (const trigger of effects.triggers) {
      if (!isPlainObject(trigger) || safeGet(trigger, 'on') !== 'death') continue;
      const calc = calculateTriggerDamage(trigger, context);
      if (calc === null) return null;
      out.push({ affixId: safeGet(trigger, 'affixId') ?? null, ...calc,
        ...(safeGet(trigger, 'spawnCount') !== undefined
          ? { spawnCount: trigger.spawnCount } : {}) });
    }
    return out;
  } catch {
    return null;
  }
}

// ---- 사망 효과 멱등 원장 ----------------------------------------------------
// 같은 사망 ID당 1회만 발동한다. 원장은 { processedDeathIds: string[] }
// plain object라 JSON으로 저장/재로드해도 중복 차단이 유지된다.
// deathId는 비어 있지 않은 문자열 또는 유한 숫자를 받으며 문자열로
// 정규화한다(숫자 7과 문자열 '7'은 같은 사망으로 본다).

function normalizeDeathId(value) {
  if (typeof value === 'string') {
    return (value.length > 0 && value.length <= 256 && value.trim().length > 0)
      ? value : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

// 원장 정규화: undefined면 빈 원장, 오염이면 null. 입력은 변경하지 않는다.
function normalizeLedger(ledger) {
  if (ledger === undefined) return { processedDeathIds: [] };
  if (!isPlainObject(ledger)) return null;
  const ids = safeGet(ledger, 'processedDeathIds');
  if (!Array.isArray(ids)) return null;
  const seen = new Set();
  const out = [];
  for (const raw of ids) {
    const id = normalizeDeathId(raw);
    if (id === null) return null;
    if (!seen.has(id)) { seen.add(id); out.push(id); }
  }
  return { processedDeathIds: out };
}

export function createDeathTriggerLedger(processedDeathIds) {
  try {
    if (processedDeathIds === undefined) return { processedDeathIds: [] };
    return normalizeLedger({ processedDeathIds });
  } catch {
    return null;
  }
}

export function serializeDeathTriggerLedger(ledger) {
  try {
    const normalized = normalizeLedger(ledger);
    return normalized === null ? null : JSON.stringify(normalized);
  } catch {
    return null;
  }
}

// 저장본(JSON 문자열 또는 이미 파싱된 객체)에서 원장 복원. 오염이면 null.
export function restoreDeathTriggerLedger(saved) {
  try {
    const parsed = typeof saved === 'string' ? JSON.parse(saved) : saved;
    return normalizeLedger(parsed);
  } catch {
    return null;
  }
}

export function isDeathProcessed(ledger, deathId) {
  try {
    const normalized = normalizeLedger(ledger);
    const id = normalizeDeathId(deathId);
    if (normalized === null || id === null) return null;
    return normalized.processedDeathIds.includes(id);
  } catch {
    return null;
  }
}

// resolveDeathTriggersOnce(effects, { maxHp, deathId }, ledger)
// - 처음 보는 deathId: { ok:true, duplicate:false, triggers, ledger:새 원장 }
//   본편은 반환된 ledger를 저장본에 반영해야 재로드 후에도 차단된다.
// - 이미 처리한 deathId: { ok:true, duplicate:true, triggers:[], ledger }
// - 오염 입력/피해 산출 실패: { ok:false, error, triggers:null, ledger }
//   실패 시에는 원장에 기록하지 않으므로 올바른 입력으로 재시도할 수 있다.
// 입력 ledger와 effects는 변경하지 않는다.
export function resolveDeathTriggersOnce(effects, context, ledger) {
  const normalizedLedger = (() => {
    try { return normalizeLedger(ledger); } catch { return null; }
  })();
  const fail = (error) => ({
    ok: false, error, duplicate: false, deathId: null,
    triggers: null, ledger: normalizedLedger,
  });
  try {
    if (normalizedLedger === null) return fail('invalid_ledger');
    if (!isPlainObject(context)) return fail('invalid_input');
    const deathId = normalizeDeathId(safeGet(context, 'deathId'));
    if (deathId === null) return fail('invalid_death_id');
    if (normalizedLedger.processedDeathIds.includes(deathId)) {
      return {
        ok: true, error: null, duplicate: true, deathId,
        triggers: [], ledger: normalizedLedger,
      };
    }
    const triggers = deathTriggers(effects, context);
    if (triggers === null) return fail('invalid_input');
    return {
      ok: true, error: null, duplicate: false, deathId, triggers,
      ledger: { processedDeathIds: [...normalizedLedger.processedDeathIds, deathId] },
    };
  } catch {
    return fail('invalid_input');
  }
}

// ---- 몬스터 적용 ------------------------------------------------------------
// applyAffixesToMonster(monster, effects, options?) — 새 객체를 반환하고
// 입력 몬스터는 변경하지 않는다. base 스탯이 오염됐으면 null.
// monster: { hp, maxHp, damage, attackSpeed, moveSpeed, resistances?,
//   difficultyResistances?, elementalDamage?, lifeStealPct?, ... }
// 저항은 기본+난이도+수식어 델타(%p) 합산 후 캡 75/하한 -100이며
// 기존 저항을 보존한다. 배율은 기존값에 곱하고, 가산 스탯(흡혈·
// 마나연소·방어무시·분열·원소피해)은 기존값에 더한 뒤 캡을 적용한다.
export function applyAffixesToMonster(monster, effects, options) {
  try {
    if (!isPlainObject(monster) || !isPlainObject(effects)) return null;
    if (options !== undefined && !isPlainObject(options)) return null;
    const num = (obj, key, fallback) => {
      const v = safeGet(obj, key);
      if (v === undefined) return fallback;
      return (typeof v === 'number' && Number.isFinite(v) && v >= 0) ? v : null;
    };
    const damage = num(monster, 'damage', 0);
    const attackSpeed = num(monster, 'attackSpeed', 1);
    const moveSpeed = num(monster, 'moveSpeed', 1);
    const damageMult = num(effects, 'damageMult', 1);
    const attackSpeedMult = num(effects, 'attackSpeedMult', 1);
    const moveSpeedMult = num(effects, 'moveSpeedMult', 1);
    if ([damage, attackSpeed, moveSpeed, damageMult, attackSpeedMult, moveSpeedMult]
      .some((v) => v === null)) return null;

    // 저항: 기본 + 난이도 + 수식어 델타를 %p로 합산, 최종 캡 75/하한 -100.
    // 기본은 monster.resistances가 있으면 그것, 없으면 effects의 기본값.
    // 난이도는 한 출처만 쓴다(이중 합산 방지). 수식어는 캡 전 델타
    // affixResistances 우선, 없으면 resistances를 델타로 본다.
    const baseRaw = safeGet(monster, 'resistances') !== undefined
      ? safeGet(monster, 'resistances') : safeGet(effects, 'baseResistances');
    const difficultyRaw = (options && safeGet(options, 'difficultyResistances') !== undefined)
      ? safeGet(options, 'difficultyResistances')
      : (safeGet(monster, 'difficultyResistances') !== undefined
        ? safeGet(monster, 'difficultyResistances')
        : safeGet(effects, 'difficultyResistances'));
    const affixRaw = safeGet(effects, 'affixResistances') !== undefined
      ? safeGet(effects, 'affixResistances') : safeGet(effects, 'resistances');
    const baseResistances = normalizeResistances(baseRaw);
    const difficultyResistances = normalizeResistances(difficultyRaw);
    const affixResistances = normalizeResistances(affixRaw);
    if (baseResistances === null || difficultyResistances === null
      || affixResistances === null) return null;
    const resistances = sumResistances(baseResistances, difficultyResistances, affixResistances);

    // 나머지 가산 스탯도 기존값을 덮지 않고 합산 후 캡을 적용한다.
    const additive = (key, cap) => {
      const base = num(monster, key, 0);
      const bonus = num(effects, key, 0);
      if (base === null || bonus === null) return null;
      return round4(clamp(base + bonus, 0, cap));
    };
    const lifeStealPct = additive('lifeStealPct', CAPS.lifeStealPct);
    const manaBurnPct = additive('manaBurnPct', CAPS.manaBurnPct);
    const armorIgnorePct = additive('armorIgnorePct', CAPS.armorIgnorePct);
    const splitBase = num(monster, 'splitSpawnCount', 0);
    const splitBonus = num(effects, 'splitSpawnCount', 0);
    if ([lifeStealPct, manaBurnPct, armorIgnorePct, splitBase, splitBonus]
      .some((v) => v === null)) return null;
    if (!Number.isSafeInteger(splitBase) || !Number.isSafeInteger(splitBonus)) return null;
    const splitSpawnCount = Math.min(CAPS.splitSpawnCount, splitBase + splitBonus);

    // 원소 추가피해: 원소별 합산 후 캡. 오염된 기존/효과값은 null.
    const normalizeElemental = (value) => {
      const out = { fire: 0, cold: 0, lightning: 0, poison: 0, magic: 0 };
      if (value === undefined) return out;
      if (!isPlainObject(value)) return null;
      for (const key of Object.keys(value)) {
        if (!ELEMENTAL_DAMAGE_ELEMENTS.includes(key)) return null;
        const v = safeGet(value, key);
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return null;
        out[key] = v;
      }
      return out;
    };
    const baseElemental = normalizeElemental(safeGet(monster, 'elementalDamage'));
    const affixElemental = normalizeElemental(safeGet(effects, 'elementalDamage'));
    if (baseElemental === null || affixElemental === null) return null;
    const elementalDamage = {};
    for (const el of ELEMENTAL_DAMAGE_ELEMENTS) {
      elementalDamage[el] = round4(clamp(
        baseElemental[el] + affixElemental[el], 0, CAPS.elementalDamage));
    }

    // 객체형 효과(저주/순간이동/오라): 수식어에 없으면 기존값 보존,
    // 양쪽에 있으면 발동 확률·반경이 큰 쪽을 유지한다(덮어쓰기 방지).
    const pickStronger = (key, metric) => {
      const base = safeGet(monster, key);
      const bonus = safeGet(effects, key);
      if (bonus === undefined || bonus === null) return base === undefined ? null : base;
      if (!isPlainObject(bonus)) return undefined; // 오염 표시
      if (base === undefined || base === null) return { ...bonus };
      if (!isPlainObject(base)) return undefined;
      const baseMetric = safeGet(base, metric);
      const bonusMetric = safeGet(bonus, metric);
      if (typeof baseMetric !== 'number' || !Number.isFinite(baseMetric)
        || typeof bonusMetric !== 'number' || !Number.isFinite(bonusMetric)) return undefined;
      return bonusMetric >= baseMetric ? { ...bonus } : { ...base };
    };
    const curse = pickStronger('curse', 'chancePct');
    const teleport = pickStronger('teleport', 'chancePct');
    const aura = pickStronger('aura', 'radius');
    if (curse === undefined || teleport === undefined || aura === undefined) return null;

    // 기존 수식어/트리거 목록에 이어 붙인다(기존 항목 삭제 없음).
    const baseAffixIds = safeGet(monster, 'eliteAffixes');
    const newAffixIds = safeGet(effects, 'affixIds');
    if ((baseAffixIds !== undefined && !Array.isArray(baseAffixIds))
      || (newAffixIds !== undefined && !Array.isArray(newAffixIds))) return null;
    const eliteAffixes = [...(baseAffixIds ?? [])];
    for (const id of (newAffixIds ?? [])) {
      if (typeof id !== 'string') return null;
      if (!eliteAffixes.includes(id)) eliteAffixes.push(id);
    }
    const baseTriggers = safeGet(monster, 'triggers');
    const newTriggers = safeGet(effects, 'triggers');
    if ((baseTriggers !== undefined && !Array.isArray(baseTriggers))
      || (newTriggers !== undefined && !Array.isArray(newTriggers))) return null;
    const triggers = [];
    for (const t of [...(baseTriggers ?? []), ...(newTriggers ?? [])]) {
      if (!isPlainObject(t)) return null;
      triggers.push({ ...t });
    }

    return {
      ...monster,
      damage: round4(damage * clamp(damageMult, 1, CAPS.damageMult)),
      attackSpeed: round4(attackSpeed * clamp(attackSpeedMult, 1, CAPS.attackSpeedMult)),
      moveSpeed: round4(moveSpeed * clamp(moveSpeedMult, 1, CAPS.moveSpeedMult)),
      eliteAffixes,
      resistanceUnit: RESISTANCE_UNIT,
      baseResistances,
      difficultyResistances,
      affixResistances,
      resistances,
      elementalDamage,
      lifeStealPct,
      manaBurnPct,
      armorIgnorePct,
      splitSpawnCount,
      curse: curse === null ? null : { ...curse },
      teleport: teleport === null ? null : { ...teleport },
      aura: aura === null ? null : { ...aura },
      triggers,
    };
  } catch {
    return null;
  }
}

export default {
  AFFIXES,
  AFFIX_IDS,
  AFFIX_COUNT_BY_DIFFICULTY,
  CAPS,
  DIFFICULTIES,
  RANKS,
  getAffix,
  affixPoolForFloor,
  createSeededRng,
  rollEliteAffixes,
  computeAffixEffects,
  calculateTriggerDamage,
  deathTriggers,
  createDeathTriggerLedger,
  serializeDeathTriggerLedger,
  restoreDeathTriggerLedger,
  isDeathProcessed,
  resolveDeathTriggersOnce,
  applyAffixesToMonster,
  RESISTANCE_ELEMENTS,
  RESISTANCE_UNIT,
  RESISTANCE_CAP,
  RESISTANCE_MIN,
};
