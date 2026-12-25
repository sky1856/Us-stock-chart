// monster_elites_minions.js — 챔피언/유니크 정예 팩 구성·스폰 모듈 (블록 U)
//
// 담당 범위 (DOT 7843989788 분리 원칙)
//   - U(이 모듈): 챔피언 팩(파랑 3~4체)·유니크 보스+미니언(노랑) 팩의
//     구성, 스폰, 개체 스탯 배율, 사망 정산 원장(1회 보장)만 담당한다.
//   - #124 elite_affixes: 수식어(신속·흡혈·화염강화 등) 추첨/효과 계산과
//     사망 효과(시체 폭발·감전 방출·빙결 장판·분열 소환 등) 실행 담당.
//     이 모듈은 어픽스 효과를 계산하지 않고, 개체마다 #124가 소비할
//     affixDescriptor(등급·층·난이도·시드·선택적 affixIds)만 붙인다.
//     affixIds의 유효성(카탈로그 존재 여부)도 #124가 판정한다.
//
// 사망 1회 보장
//   recordMonsterDeath()가 상태 전이와 함께 세 가지를 한 번만 발행한다.
//     1) deathEffectIntent — #124 resolveDeathTriggersOnce(deathId)로
//        실행할 폭발/장판/분열 의도. U는 피해량을 계산하지 않는다.
//     2) minionIntent — 유니크 리더 사망 시 살아 있는 미니언 명단
//        (release_minions)을 한 번만 발행한다.
//     3) reward / clearReward — 개체 보상과 팩 전멸 보너스.
//   같은 사망의 재전달(같은 deathId, 또는 이미 죽은 개체에 새 deathId)과
//   JSON 저장/재로드 후 재전달은 duplicate:true로 차단되며, 의도는 null,
//   보상은 0이다. 다른 개체가 이미 쓴 deathId 재사용은 충돌로 거부한다.
//   본편은 반환된 state를 저장본에 반영해야 재로드 후에도 차단이 유지된다.
//
// 스폰 멱등성
//   같은 packId로 같은 요청을 재전송하면 RNG를 소모하지 않고 기존 팩을
//   duplicate:true로 돌려준다. 같은 packId에 다른 구성(종류·층·난이도·
//   기본 몬스터·명시 개수 등)을 보내면 pack_id_conflict로 거부한다.
//
// 순수 ES 모듈: 화면 객체·비결정 난수를 쓰지 않고 입력 객체를 변경하지
// 않으며, 오염된 입력에도 예외 없이 { ok:false, error }를 반환한다.
// 상태는 JSON 직렬화 가능한 plain object({ version, packs, deaths })다.

export const STATE_VERSION = 1;
export const PACK_KINDS = Object.freeze(['champion', 'unique']);
export const DIFFICULTIES = Object.freeze(['normal', 'nightmare', 'hell']);
export const NAMEPLATE_COLORS = Object.freeze({
  champion: 'blue',
  unique: 'yellow',
  minion: 'yellow',
});
export const CHAMPION_COUNT = Object.freeze({ min: 3, max: 4 });
export const MINION_COUNT = Object.freeze({ min: 4, max: 7 });
export const MAX_FLOOR = 999;
export const AFFIX_DESCRIPTOR_OWNER = 'elite_affixes';
export const AFFIX_SOURCE_PR = 124;

const KIND_ALIASES = Object.freeze({
  champion: 'champion', '챔피언': 'champion',
  unique: 'unique', '유니크': 'unique',
});
const DIFFICULTY_ALIASES = Object.freeze({
  normal: 'normal', '보통': 'normal',
  nightmare: 'nightmare', '악몽': 'nightmare',
  hell: 'hell', '지옥': 'hell',
});
const DIFFICULTY_MULT = Object.freeze({ normal: 1, nightmare: 1.25, hell: 1.5 });
// 역할별 배율(기본 몬스터 대비). 어픽스 효과 배율은 #124가 따로 곱한다.
const ROLE_MULT = Object.freeze({
  champion: Object.freeze({ hp: 3, damage: 1.5, xp: 3, silver: 3 }),
  unique: Object.freeze({ hp: 6, damage: 2, xp: 8, silver: 8 }),
  minion: Object.freeze({ hp: 1.5, damage: 1.1, xp: 1.5, silver: 1.5 }),
});
const CLEAR_BONUS_MULT = Object.freeze({ champion: 2, unique: 5 });

// ---- 공통 유틸 --------------------------------------------------------------

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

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

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function isIdString(value, max = 128) {
  return typeof value === 'string' && value.length > 0 && value.length <= max
    && value.trim().length > 0;
}

function isFiniteNonNegative(value, cap = 1e12) {
  return typeof value === 'number' && Number.isFinite(value)
    && value >= 0 && value <= cap;
}

function isValidFloor(floor) {
  return Number.isSafeInteger(floor) && floor >= 1 && floor <= MAX_FLOOR;
}

function floorScale(floor) {
  // #124와 같은 층 스케일(층당 +2%, 51층부터 2.0배 캡).
  return Math.min(2, 1 + (floor - 1) * 0.02);
}

// ---- 결정론 RNG (FNV-1a + mulberry32, #124와 같은 방식) ---------------------

function hashSeedString(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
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

function isUsableRng(rng) {
  return typeof rng === 'function'
    || (rng !== null && typeof rng === 'object'
      && typeof safeGet(rng, 'next') === 'function');
}

function drawOnce(rng) {
  let value;
  try {
    value = typeof rng === 'function' ? rng() : rng.next();
  } catch {
    return null;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)
    || value < 0 || value >= 1) return null;
  return value;
}

// ---- 어픽스 descriptor (#124 분리) ------------------------------------------

// buildAffixDescriptor({ rank, floor, difficulty, seed, affixIds? })
// 효과 수치는 담지 않는다. #124 rollEliteAffixes/computeAffixEffects가
// 이 descriptor의 rank·floor·difficulty·seed(또는 affixIds)로 계산한다.
export function buildAffixDescriptor(input) {
  try {
    if (!isPlainObject(input)) return null;
    const rank = safeGet(input, 'rank');
    const floor = safeGet(input, 'floor');
    const difficulty = DIFFICULTY_ALIASES[safeGet(input, 'difficulty')];
    const seed = safeGet(input, 'seed');
    const affixIds = normalizeAffixIds(safeGet(input, 'affixIds'));
    if (rank !== 'champion' && rank !== 'unique') return null;
    if (!isValidFloor(floor) || !difficulty) return null;
    if (!isIdString(seed, 256) || affixIds === undefined) return null;
    return {
      ownerModule: AFFIX_DESCRIPTOR_OWNER,
      sourcePr: AFFIX_SOURCE_PR,
      mode: 'descriptor_only',
      rank,
      floor,
      difficulty,
      seed,
      affixIds,
    };
  } catch {
    return null;
  }
}

// undefined -> null(미지정), 유효 배열 -> 복사본, 오염 -> undefined(거부 신호)
function normalizeAffixIds(value) {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value) || value.length < 1 || value.length > 5) return undefined;
  const out = [];
  for (const id of value) {
    if (!isIdString(id, 64) || out.includes(id)) return undefined;
    out.push(id);
  }
  return out;
}

// ---- 상태 생성/검증 ----------------------------------------------------------

export function createElitePackState() {
  return { version: STATE_VERSION, packs: [], deaths: [] };
}

function validateDescriptor(desc, pack, role) {
  if (!isPlainObject(desc)) return false;
  const expectedRank = role === 'champion' ? 'champion' : 'unique';
  return desc.ownerModule === AFFIX_DESCRIPTOR_OWNER
    && desc.sourcePr === AFFIX_SOURCE_PR
    && desc.mode === 'descriptor_only'
    && desc.rank === expectedRank
    && desc.floor === pack.floor
    && desc.difficulty === pack.difficulty
    && isIdString(desc.seed, 256)
    && normalizeAffixIds(desc.affixIds) !== undefined
    && JSON.stringify(normalizeAffixIds(desc.affixIds))
      === JSON.stringify(desc.affixIds ?? null);
}

// 저장본 검증 + 정규화 복사본 반환. 오염/위조면 null.
// 팩 구성 규칙과 사망 원장의 1:1 대응까지 교차 검증해, 죽은 개체만
// 되살리거나 보상 발행 표시만 지운 위조 저장본을 거부한다.
function normalizeState(state) {
  try {
    if (!isPlainObject(state)) return null;
    const copy = cloneJson(state);
    if (copy.version !== STATE_VERSION) return null;
    if (!Array.isArray(copy.packs) || !Array.isArray(copy.deaths)) return null;

    const packIds = new Set();
    const monsterById = new Map();
    for (const pack of copy.packs) {
      if (!isPlainObject(pack) || !isIdString(pack.packId)) return null;
      if (packIds.has(pack.packId)) return null;
      packIds.add(pack.packId);
      if (!PACK_KINDS.includes(pack.kind)) return null;
      if (!isValidFloor(pack.floor)) return null;
      if (!DIFFICULTIES.includes(pack.difficulty)) return null;
      if (!(pack.zoneId === null || isIdString(pack.zoneId))) return null;
      if (!isPlainObject(pack.baseMonster)
        || !isIdString(pack.baseMonster.typeId)
        || !isFiniteNonNegative(pack.baseMonster.maxHp)
        || pack.baseMonster.maxHp <= 0
        || !isFiniteNonNegative(pack.baseMonster.damage)
        || !isFiniteNonNegative(pack.baseMonster.xp)
        || !isFiniteNonNegative(pack.baseMonster.silver)) return null;
      if (!Array.isArray(pack.monsters)) return null;
      if (!isPlainObject(pack.position)
        || !Number.isFinite(pack.position.x)
        || !Number.isFinite(pack.position.y)) return null;
      const req = pack.spawnRequest;
      const countRange = pack.kind === 'champion' ? CHAMPION_COUNT : MINION_COUNT;
      if (!isPlainObject(req)
        || req.kind !== pack.kind || req.floor !== pack.floor
        || req.difficulty !== pack.difficulty || req.zoneId !== pack.zoneId
        || JSON.stringify(req.baseMonster) !== JSON.stringify(pack.baseMonster)
        || JSON.stringify(req.position) !== JSON.stringify(pack.position)
        || !(req.requestedCount === null
          || (Number.isSafeInteger(req.requestedCount)
            && req.requestedCount >= countRange.min
            && req.requestedCount <= countRange.max))
        || !(req.seed === null || isIdString(req.seed, 256))
        || !isIdString(req.affixSeed, 256)
        || typeof req.affixSeedExplicit !== 'boolean'
        || normalizeAffixIds(req.affixIds) === undefined
        || JSON.stringify(normalizeAffixIds(req.affixIds))
          !== JSON.stringify(req.affixIds ?? null)
        || !(req.uniqueName === null || isIdString(req.uniqueName, 64))) return null;

      const roles = pack.monsters.map((m) => (isPlainObject(m) ? m.role : null));
      if (pack.kind === 'champion') {
        if (roles.length < CHAMPION_COUNT.min || roles.length > CHAMPION_COUNT.max) return null;
        if (!roles.every((r) => r === 'champion')) return null;
      } else {
        if (roles.length < 1 + MINION_COUNT.min
          || roles.length > 1 + MINION_COUNT.max) return null;
        if (roles[0] !== 'unique' || !roles.slice(1).every((r) => r === 'minion')) return null;
      }
      if (pack.leaderId !== pack.monsters[0].id) return null;

      for (let i = 0; i < pack.monsters.length; i += 1) {
        const m = pack.monsters[i];
        if (!isPlainObject(m)) return null;
        if (m.id !== `${pack.packId}:${i}`) return null;
        if (monsterById.has(m.id)) return null;
        monsterById.set(m.id, { pack, monster: m });
        if (m.packId !== pack.packId) return null;
        if (m.typeId !== pack.baseMonster.typeId) return null;
        if (m.nameplateColor !== NAMEPLATE_COLORS[m.role]) return null;
        if (!isFiniteNonNegative(m.maxHp) || m.maxHp <= 0) return null;
        if (!isFiniteNonNegative(m.hp) || m.hp > m.maxHp) return null;
        if (!isFiniteNonNegative(m.damage)) return null;
        if (!isPlainObject(m.position)
          || !Number.isFinite(m.position.x) || !Number.isFinite(m.position.y)) return null;
        if (!isPlainObject(m.reward)
          || m.reward.id !== `${m.id}:reward`
          || !isFiniteNonNegative(m.reward.xp)
          || !isFiniteNonNegative(m.reward.silver)) return null;
        if (!validateDescriptor(m.affixDescriptor, pack, m.role)) return null;
        if (m.affixDescriptor.seed !== req.affixSeed
          || JSON.stringify(m.affixDescriptor.affixIds)
            !== JSON.stringify(req.affixIds ?? null)) return null;
        // 스탯/보상은 기본값·층·난이도에서 결정되므로 저장본 변조를 거부한다.
        const mult = ROLE_MULT[m.role];
        const scale = floorScale(pack.floor) * DIFFICULTY_MULT[pack.difficulty];
        if (!isIdString(m.nameKo, 128)) return null;
        if (m.maxHp !== Math.ceil(pack.baseMonster.maxHp * mult.hp * scale)) return null;
        if (m.damage !== round4(pack.baseMonster.damage * mult.damage * scale)) return null;
        if (m.reward.xp !== Math.floor(pack.baseMonster.xp * mult.xp
            * DIFFICULTY_MULT[pack.difficulty])) return null;
        if (m.reward.silver !== pack.baseMonster.silver * mult.silver
            * DIFFICULTY_MULT[pack.difficulty]) return null;
        // 전투로 깎인 hp는 본편이 저장할 수 있다(살아 있으면 0 초과).
        if (m.alive && m.hp <= 0) return null;
        if (!m.alive && m.hp !== 0) return null;
        if (typeof m.alive !== 'boolean') return null;
        if (m.alive && m.deathId !== null) return null;
        if (!m.alive && !isIdString(m.deathId, 256)) return null;
      }

      const allDead = pack.monsters.every((m) => !m.alive);
      if (!isPlainObject(pack.clearReward)
        || pack.clearReward.id !== `${pack.packId}:clear`
        || !isFiniteNonNegative(pack.clearReward.xp)
        || !isFiniteNonNegative(pack.clearReward.silver)
        || pack.clearReward.issued !== allDead) return null;
      if (pack.clearReward.xp !== Math.floor(pack.baseMonster.xp
          * CLEAR_BONUS_MULT[pack.kind] * DIFFICULTY_MULT[pack.difficulty])) return null;
      if (pack.clearReward.silver !== pack.baseMonster.silver
          * CLEAR_BONUS_MULT[pack.kind] * DIFFICULTY_MULT[pack.difficulty]) return null;
      if (allDead && !isIdString(pack.clearReward.issuedByDeathId, 256)) return null;
      if (!allDead && pack.clearReward.issuedByDeathId !== null) return null;
    }

    const deathIds = new Set();
    const deadMonsterIds = new Set();
    for (const death of copy.deaths) {
      if (!isPlainObject(death)) return null;
      if (!isIdString(death.deathId, 256) || deathIds.has(death.deathId)) return null;
      deathIds.add(death.deathId);
      const found = monsterById.get(death.monsterId);
      if (!found || deadMonsterIds.has(death.monsterId)) return null;
      deadMonsterIds.add(death.monsterId);
      if (death.packId !== found.pack.packId) return null;
      if (!(death.killerId === null || isIdString(death.killerId))) return null;
      if (!(death.tick === null
        || (Number.isSafeInteger(death.tick) && death.tick >= 0))) return null;
      if (found.monster.alive || found.monster.deathId !== death.deathId) return null;
      if (death.rewardId !== `${death.monsterId}:reward`) return null;
      if (death.deathEffectId !== `${death.deathId}:affix-death`) return null;
      const expectedMinion = found.monster.role === 'unique'
        ? `${death.deathId}:minion-release` : null;
      if (death.minionIntentId !== expectedMinion) return null;
      const expectedClear = found.pack.clearReward.issuedByDeathId === death.deathId
        ? found.pack.clearReward.id : null;
      if (death.clearRewardId !== expectedClear) return null;
    }
    // 죽은 개체는 사망 원장에 빠짐없이 있어야 한다(되살리기/원장 삭제 위조 차단).
    for (const { monster } of monsterById.values()) {
      if (!monster.alive && !deadMonsterIds.has(monster.id)) return null;
    }
    return copy;
  } catch {
    return null;
  }
}

export function validateElitePackState(state) {
  return normalizeState(state) === null
    ? { ok: false, error: 'invalid_state' }
    : { ok: true, error: null };
}

export function serializeElitePackState(state) {
  const normalized = normalizeState(state);
  return normalized === null ? null : JSON.stringify(normalized);
}

export function restoreElitePackState(saved) {
  try {
    const parsed = typeof saved === 'string' ? JSON.parse(saved) : saved;
    return normalizeState(parsed);
  } catch {
    return null;
  }
}

// ---- 스폰 --------------------------------------------------------------------

function normalizeBaseMonster(value) {
  if (!isPlainObject(value)) return null;
  const typeId = safeGet(value, 'typeId');
  const nameKo = safeGet(value, 'nameKo');
  const maxHp = safeGet(value, 'maxHp');
  const damage = safeGet(value, 'damage');
  const xp = safeGet(value, 'xp');
  const silver = safeGet(value, 'silver');
  if (!isIdString(typeId)) return null;
  if (nameKo !== undefined && !isIdString(nameKo, 64)) return null;
  if (!isFiniteNonNegative(maxHp) || maxHp <= 0) return null;
  if (!isFiniteNonNegative(damage)) return null;
  if (!isFiniteNonNegative(xp) || !isFiniteNonNegative(silver)) return null;
  return { typeId, nameKo: nameKo ?? typeId, maxHp, damage, xp, silver };
}

function normalizePosition(value) {
  if (value === undefined) return { x: 0, y: 0 };
  if (!isPlainObject(value)) return null;
  const x = safeGet(value, 'x');
  const y = safeGet(value, 'y');
  if (!Number.isFinite(x) || !Number.isFinite(y)
    || Math.abs(x) > 1e6 || Math.abs(y) > 1e6) return null;
  return { x, y };
}

// 같은 packId 재전송이 원래 요청과 같은 구성인지 비교한다.
// 개수 미지정(null) 요청은 확정된 개수와 호환되고, 시드 미지정 재전송도
// 기존 팩을 그대로 돌려준다(RNG 재소모 없음). 명시 값이 다르면 충돌이다.
function spawnRequestMatches(pack, req) {
  const saved = pack.spawnRequest;
  if (!isPlainObject(saved)) return false;
  const countCompatible = req.requestedCount === null
    || saved.requestedCount === null
    || req.requestedCount === saved.requestedCount;
  const resolvedCount = pack.kind === 'champion'
    ? pack.monsters.length : pack.monsters.length - 1;
  const countMatchesResolved = req.requestedCount === null
    || req.requestedCount === resolvedCount;
  const seedCompatible = req.seed === null || saved.seed === null
    || req.seed === saved.seed;
  return countCompatible && countMatchesResolved && seedCompatible
    && pack.kind === req.kind
    && pack.floor === req.floor
    && pack.difficulty === req.difficulty
    && pack.zoneId === req.zoneId
    && JSON.stringify(pack.baseMonster) === JSON.stringify(req.baseMonster)
    && JSON.stringify(pack.position) === JSON.stringify(req.position)
    && JSON.stringify(saved.affixIds) === JSON.stringify(req.affixIds)
    && (!req.affixSeedExplicit || saved.affixSeed === req.affixSeed)
    && saved.uniqueName === req.uniqueName;
}

// spawnElitePack(state, {
//   packId, kind:'champion'|'unique', floor, difficulty,
//   baseMonster:{ typeId, nameKo?, maxHp, damage, xp, silver },
//   zoneId?, position?{x,y}, count?(챔피언 3~4) / minionCount?(미니언 4~7),
//   seed? | rng?, affixIds?, affixSeed?, uniqueName?,
// })
// 개수 미지정 시 seed/rng로 1회 추첨한다. 성공: { ok, duplicate, state,
// pack, monsters, draws }. 실패 시 state는 무변경, packId는 소모되지 않는다.
export function spawnElitePack(state, input) {
  const normalized = normalizeState(state);
  const fail = (error, draws = 0) => ({
    ok: false, error, duplicate: false, draws,
    state: normalized, pack: null, monsters: [],
  });
  try {
    if (normalized === null) return fail('invalid_state');
    if (!isPlainObject(input)) return fail('invalid_input');
    const packId = safeGet(input, 'packId');
    const kind = KIND_ALIASES[safeGet(input, 'kind')];
    const floor = safeGet(input, 'floor');
    const difficulty = DIFFICULTY_ALIASES[safeGet(input, 'difficulty')];
    const zoneRaw = safeGet(input, 'zoneId');
    const baseMonster = normalizeBaseMonster(safeGet(input, 'baseMonster'));
    const position = normalizePosition(safeGet(input, 'position'));
    const affixIds = normalizeAffixIds(safeGet(input, 'affixIds'));
    const uniqueNameRaw = safeGet(input, 'uniqueName');
    if (!isIdString(packId)) return fail('invalid_pack_id');
    if (!kind) return fail('invalid_kind');
    if (!isValidFloor(floor)) return fail('invalid_floor');
    if (!difficulty) return fail('invalid_difficulty');
    if (zoneRaw !== undefined && zoneRaw !== null && !isIdString(zoneRaw)) {
      return fail('invalid_zone');
    }
    if (baseMonster === null) return fail('invalid_base_monster');
    if (position === null) return fail('invalid_position');
    if (affixIds === undefined) return fail('invalid_affix_ids');
    if (uniqueNameRaw !== undefined && !isIdString(uniqueNameRaw, 64)) {
      return fail('invalid_unique_name');
    }

    const range = kind === 'champion' ? CHAMPION_COUNT : MINION_COUNT;
    const countRaw = kind === 'champion'
      ? safeGet(input, 'count') : safeGet(input, 'minionCount');
    let requestedCount = null;
    if (countRaw !== undefined) {
      if (!Number.isSafeInteger(countRaw)
        || countRaw < range.min || countRaw > range.max) {
        return fail('invalid_count');
      }
      requestedCount = countRaw;
    }

    const seedRaw = safeGet(input, 'seed');
    const rngRaw = safeGet(input, 'rng');
    if (seedRaw !== undefined && !isValidSeed(seedRaw)) return fail('invalid_seed');
    if (rngRaw !== undefined && !isUsableRng(rngRaw)) return fail('invalid_rng');
    const seed = seedRaw === undefined ? null : String(seedRaw);
    const affixSeedRaw = safeGet(input, 'affixSeed');
    if (affixSeedRaw !== undefined && !isIdString(affixSeedRaw, 256)) {
      return fail('invalid_affix_seed');
    }
    const affixSeed = affixSeedRaw
      ?? (seed !== null ? `${packId}|${seed}` : packId);
    const req = {
      kind, floor, difficulty,
      zoneId: zoneRaw ?? null,
      baseMonster, position, requestedCount, seed,
      affixIds, affixSeed, affixSeedExplicit: affixSeedRaw !== undefined,
      uniqueName: uniqueNameRaw ?? null,
    };

    const existing = normalized.packs.find((p) => p.packId === packId);
    if (existing) {
      if (!spawnRequestMatches(existing, req)) return fail('pack_id_conflict');
      return {
        ok: true, error: null, duplicate: true, draws: 0,
        state: normalized, pack: cloneJson(existing),
        monsters: cloneJson(existing.monsters),
      };
    }

    let count = requestedCount;
    let draws = 0;
    if (count === null) {
      let rng;
      if (rngRaw !== undefined) rng = rngRaw;
      else if (seed !== null) {
        rng = createSeededRng(`${seed}|${packId}|${kind}|${floor}|${difficulty}`);
      } else return fail('invalid_seed');
      const roll = drawOnce(rng);
      draws = 1;
      if (roll === null) return fail('invalid_rng', draws);
      count = range.min + Math.floor(roll * (range.max - range.min + 1));
    }

    const scale = floorScale(floor) * DIFFICULTY_MULT[difficulty];
    const roles = kind === 'champion'
      ? Array.from({ length: count }, () => 'champion')
      : ['unique', ...Array.from({ length: count }, () => 'minion')];
    const descriptor = buildAffixDescriptor({
      rank: kind, floor, difficulty, seed: affixSeed, affixIds,
    });
    const ringRadius = kind === 'champion' ? 1.6 : 2.2;
    const ringCount = kind === 'champion' ? roles.length : count;
    const monsters = roles.map((role, i) => {
      const mult = ROLE_MULT[role];
      const maxHp = Math.ceil(baseMonster.maxHp * mult.hp * scale);
      const ringIndex = kind === 'champion' ? i : i - 1;
      const angle = ringCount > 0 ? (ringIndex * 2 * Math.PI) / ringCount : 0;
      const pos = role === 'unique'
        ? { ...position }
        : {
          x: round4(position.x + Math.cos(angle) * ringRadius),
          y: round4(position.y + Math.sin(angle) * ringRadius),
        };
      const nameKo = role === 'unique'
        ? (req.uniqueName ?? `${baseMonster.nameKo} 유니크`)
        : role === 'champion'
          ? `${baseMonster.nameKo} 챔피언`
          : `${baseMonster.nameKo} 미니언`;
      return {
        id: `${packId}:${i}`,
        packId,
        role,
        typeId: baseMonster.typeId,
        nameKo,
        nameplateColor: NAMEPLATE_COLORS[role],
        hp: maxHp,
        maxHp,
        damage: round4(baseMonster.damage * mult.damage * scale),
        position: pos,
        reward: {
          id: `${packId}:${i}:reward`,
          xp: Math.floor(baseMonster.xp * mult.xp * DIFFICULTY_MULT[difficulty]),
          silver: baseMonster.silver * mult.silver * DIFFICULTY_MULT[difficulty],
        },
        // 팩 전체가 같은 descriptor를 공유한다(챔피언 동일 수식어,
        // 미니언은 리더 수식어 상속). 효과 계산은 #124 담당이다.
        affixDescriptor: cloneJson(descriptor),
        alive: true,
        deathId: null,
      };
    });

    const pack = {
      packId,
      kind,
      floor,
      difficulty,
      zoneId: req.zoneId,
      position,
      baseMonster,
      leaderId: monsters[0].id,
      monsters,
      clearReward: {
        id: `${packId}:clear`,
        xp: Math.floor(baseMonster.xp * CLEAR_BONUS_MULT[kind]
          * DIFFICULTY_MULT[difficulty]),
        silver: baseMonster.silver * CLEAR_BONUS_MULT[kind]
          * DIFFICULTY_MULT[difficulty],
        issued: false,
        issuedByDeathId: null,
      },
      spawnRequest: req,
    };
    const nextState = { ...normalized, packs: [...normalized.packs, pack] };
    return {
      ok: true, error: null, duplicate: false, draws,
      state: nextState, pack: cloneJson(pack), monsters: cloneJson(monsters),
    };
  } catch {
    return fail('invalid_input');
  }
}

// ---- 사망 정산 (1회) ----------------------------------------------------------

// recordMonsterDeath(state, { packId, monsterId, deathId, killerId?, tick? })
// 첫 사망: 의도/보상 발행 + 원장 기록을 같은 상태 전이로 반환한다.
// 재전달: duplicate:true, deathEffectIntent/minionIntent/clearReward는
// null, reward는 0. 다른 개체의 deathId 재사용: death_id_conflict.
export function recordMonsterDeath(state, input) {
  const normalized = normalizeState(state);
  const fail = (error) => ({
    ok: false, error, duplicate: false, state: normalized,
    pack: null, monster: null, deathEffectIntent: null,
    minionIntent: null, reward: null, clearReward: null,
    packCleared: false, remainingAlive: null,
  });
  try {
    if (normalized === null) return fail('invalid_state');
    if (!isPlainObject(input)) return fail('invalid_input');
    const packId = safeGet(input, 'packId');
    const monsterId = safeGet(input, 'monsterId');
    const deathId = safeGet(input, 'deathId');
    const killerId = safeGet(input, 'killerId');
    const tick = safeGet(input, 'tick');
    if (!isIdString(packId)) return fail('invalid_pack_id');
    if (!isIdString(monsterId)) return fail('invalid_monster_id');
    if (!isIdString(deathId, 256)) return fail('invalid_death_id');
    if (killerId !== undefined && killerId !== null && !isIdString(killerId)) {
      return fail('invalid_killer');
    }
    if (tick !== undefined && tick !== null
      && !(Number.isSafeInteger(tick) && tick >= 0)) return fail('invalid_tick');

    const pack = normalized.packs.find((p) => p.packId === packId);
    if (!pack) return fail('pack_not_found');
    const monster = pack.monsters.find((m) => m.id === monsterId);
    if (!monster) return fail('monster_not_found');

    const priorDeath = normalized.deaths.find((d) => d.deathId === deathId);
    if (priorDeath && priorDeath.monsterId !== monsterId) {
      return fail('death_id_conflict');
    }
    if (!monster.alive) {
      // 재전달: 폭발·미니언·보상 어느 것도 다시 발행하지 않는다.
      return {
        ok: true, error: null, duplicate: true,
        state: normalized,
        pack: cloneJson(pack), monster: cloneJson(monster),
        recordedDeathId: monster.deathId,
        deathEffectIntent: null,
        minionIntent: null,
        reward: { id: monster.reward.id, xp: 0, silver: 0 },
        clearReward: null,
        packCleared: pack.monsters.every((m) => !m.alive),
        remainingAlive: pack.monsters.filter((m) => m.alive).length,
      };
    }

    const nextPack = cloneJson(pack);
    const nextMonster = nextPack.monsters.find((m) => m.id === monsterId);
    nextMonster.alive = false;
    nextMonster.hp = 0;
    nextMonster.deathId = deathId;
    const remainingAlive = nextPack.monsters.filter((m) => m.alive).length;
    const packCleared = remainingAlive === 0;
    let clearReward = null;
    if (packCleared) {
      nextPack.clearReward.issued = true;
      nextPack.clearReward.issuedByDeathId = deathId;
      clearReward = {
        id: nextPack.clearReward.id,
        xp: nextPack.clearReward.xp,
        silver: nextPack.clearReward.silver,
      };
    }
    const minionIntent = nextMonster.role === 'unique'
      ? {
        id: `${deathId}:minion-release`,
        type: 'release_minions',
        packId,
        leaderId: monsterId,
        minionIds: nextPack.monsters
          .filter((m) => m.role === 'minion' && m.alive).map((m) => m.id),
        alreadyDeadMinionIds: nextPack.monsters
          .filter((m) => m.role === 'minion' && !m.alive).map((m) => m.id),
      }
      : null;
    const deathRecord = {
      deathId,
      packId,
      monsterId,
      killerId: killerId ?? null,
      tick: tick ?? null,
      rewardId: nextMonster.reward.id,
      deathEffectId: `${deathId}:affix-death`,
      minionIntentId: minionIntent ? minionIntent.id : null,
      clearRewardId: clearReward ? clearReward.id : null,
    };
    const nextState = {
      ...normalized,
      packs: normalized.packs.map((p) => (p.packId === packId ? nextPack : p)),
      deaths: [...normalized.deaths, deathRecord],
    };
    return {
      ok: true, error: null, duplicate: false,
      state: nextState,
      pack: cloneJson(nextPack), monster: cloneJson(nextMonster),
      recordedDeathId: deathId,
      // 폭발/장판/분열 실행은 #124 resolveDeathTriggersOnce(deathId) 담당.
      // U는 descriptor와 maxHp만 넘기고 피해량을 계산하지 않는다.
      deathEffectIntent: {
        id: deathRecord.deathEffectId,
        ownerModule: AFFIX_DESCRIPTOR_OWNER,
        sourcePr: AFFIX_SOURCE_PR,
        executeVia: 'resolveDeathTriggersOnce',
        deathId,
        packId,
        monsterId,
        maxHp: nextMonster.maxHp,
        affixDescriptor: cloneJson(nextMonster.affixDescriptor),
      },
      minionIntent,
      reward: {
        id: nextMonster.reward.id,
        xp: nextMonster.reward.xp,
        silver: nextMonster.reward.silver,
      },
      clearReward,
      packCleared,
      remainingAlive,
    };
  } catch {
    return fail('invalid_input');
  }
}

export const settleMonsterDeath = recordMonsterDeath;

// ---- 조회 --------------------------------------------------------------------

export function getElitePack(state, packId) {
  const normalized = normalizeState(state);
  if (normalized === null || !isIdString(packId)) return null;
  const pack = normalized.packs.find((p) => p.packId === packId);
  return pack ? cloneJson(pack) : null;
}

export function summarizeElitePackState(state) {
  const normalized = normalizeState(state);
  if (normalized === null) return null;
  let alive = 0;
  let dead = 0;
  let clearedPacks = 0;
  for (const pack of normalized.packs) {
    for (const m of pack.monsters) {
      if (m.alive) alive += 1;
      else dead += 1;
    }
    if (pack.clearReward.issued) clearedPacks += 1;
  }
  return {
    packs: normalized.packs.length,
    championPacks: normalized.packs.filter((p) => p.kind === 'champion').length,
    uniquePacks: normalized.packs.filter((p) => p.kind === 'unique').length,
    monstersAlive: alive,
    monstersDead: dead,
    clearedPacks,
    deathsRecorded: normalized.deaths.length,
  };
}

export default {
  STATE_VERSION,
  PACK_KINDS,
  DIFFICULTIES,
  NAMEPLATE_COLORS,
  CHAMPION_COUNT,
  MINION_COUNT,
  MAX_FLOOR,
  AFFIX_DESCRIPTOR_OWNER,
  AFFIX_SOURCE_PR,
  createSeededRng,
  buildAffixDescriptor,
  createElitePackState,
  validateElitePackState,
  serializeElitePackState,
  restoreElitePackState,
  spawnElitePack,
  recordMonsterDeath,
  settleMonsterDeath,
  getElitePack,
  summarizeElitePackState,
};
