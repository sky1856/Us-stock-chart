// town_field_gates.js — Act I~IV 마을·필드·관문·미니보스/신단 스폰 (MUSE, N 모듈)
// 순수 로직 전용: DOM·전역 난수 없음, 외부 import 없음.
//
// 핵심 규칙 (CHOCO 배정 N + DOT 경계 반영):
// - 단일 진입 판정: 마을 관문(gate)으로 들어가든 지도 핀(pin)을 눌러
//   들어가든 canEnter()의 같은 판정을 거친다. 잠긴 액트는 gate/pin을
//   번갈아 시도해도, basisId 문자열을 붙여도 진입할 수 없다.
//   basisId는 근거 기록 id를 원장에 남길 뿐 잠금을 풀지 않는다.
// - 이동 비용 분리 (DOT 7843697049): 성문(gate) 이동은 무료(0)다.
//   entryCost는 지도 핀(pin) 직행 비용만 뜻한다. 은화가 없어도 성문
//   이동은 가능하고, 핀 직행만 잔액 검사를 받는다. 원장 cost도 via에
//   따라 gate=0 / pin=entryCost로 교차 검증한다.
// - 진입 멱등성: entryId/moveId 중 어느 쪽으로 재전송해도(재접속·JSON
//   재로드 포함) 같은 진입은 무차감 중복이다. 거부된 시도는 ID를
//   소모하지 않으므로 해금 후 같은 ID로 처음 진입하면 그때 1회 차감된다.
// - 미니보스/신단 스폰: 시드 RNG(함수 또는 {next()})로 결정론적으로
//   굴리고 결과를 원장에 기록한다. spawnId는 호출자가 정하지 않는다 —
//   필드+쿨다운 창(격파한 액트 보스 수)에 고정된 시스템 ID
//   (`miniboss:<fieldId>:w<창>` / `shrine:<fieldId>:w<창>`)만 허용하고,
//   임의 spawnId는 spawn_id_mismatch로 거부한다(RNG 미소모). 같은 창에서
//   나가서 다시 들어와도 같은 ID의 기록 결과를 돌려줄 뿐 다시 굴리지
//   않는다(쿨다운). 창은 액트 보스 격파로만 넘어간다. 스폰 원장에는
//   그 방문의 enter seq(visitEntrySeq)도 고정 기록한다. RNG가 NaN·범위
//   밖·예외면 invalid_rng로 거부하고 스폰을 소모하지 않으며 지급도 없다.
// - 미니보스 보상: 스폰만으로는 지급하지 않는다. 전투 시스템이
//   recordMinibossDefeat(state, spawnId, { combatId })로 실제 처치를
//   원장에 먼저 기록해야 claimMinibossReward가 1회 지급한다. 처치 기록
//   없는 청구는 miniboss_not_defeated로 거부하고 rewardId도 소모하지
//   않는다. 보상 원장도 처치 기록 없이는 위조로 거부한다.
// - 신단: N은 스폰 메타데이터만 만든다. 신단 효과 정의는 O 모듈 소관이라
//   sc_* id 참조만 남기고 효과 수치는 만들지 않는다. 보상 은화는
//   spawn당 1회만 지급한다(중복 청구·재로드 후 청구 모두 무지급).
// - 은화 소수는 그대로 보존한다. 거부 시 입력 state는 변경하지 않고,
//   오염된 state는 예외 없이 거부한다.

// v2 (DOT 7843697049): gate 무료/pin 유료 cost 규칙, 시스템 고정 spawnId,
// 처치 기록 없는 미니보스 보상 금지. v1 원장은 신뢰하지 않고 거부한다.
export const TOWN_FIELD_STATE_VERSION = 2;
export const GATE_TRAVEL_COST = 0;

export const ACT_BOSSES = Object.freeze([
  Object.freeze({ id: 'boss_andariel', act: 1, name: '안다리엘' }),
  Object.freeze({ id: 'boss_duriel', act: 2, name: '두리엘' }),
  Object.freeze({ id: 'boss_mephisto', act: 3, name: '메피스토' }),
  Object.freeze({ id: 'boss_diablo', act: 4, name: '디아블로' }),
]);

export const ACTS = Object.freeze([
  Object.freeze({ act: 1, name: '1막', bossId: 'boss_andariel', requiredBossId: null }),
  Object.freeze({ act: 2, name: '2막', bossId: 'boss_duriel', requiredBossId: 'boss_andariel' }),
  Object.freeze({ act: 3, name: '3막', bossId: 'boss_mephisto', requiredBossId: 'boss_duriel' }),
  Object.freeze({ act: 4, name: '4막', bossId: 'boss_diablo', requiredBossId: 'boss_mephisto' }),
]);

// 신단 참조 id (효과 정의는 O 모듈 소관 — N은 참조만 한다)
export const SHRINE_REFERENCE_IDS = Object.freeze([
  'sc_wisdom', 'sc_vigor', 'sc_ward', 'sc_swift',
  'sc_mana', 'sc_life', 'sc_stone', 'sc_gem',
]);

const freezeCoords = (x, y) => Object.freeze({ x, y });

// 마을: 액트당 1곳, 좌표 + 마을 관문 id. 마을 진입 비용은 0.
export const TOWNS = Object.freeze([
  Object.freeze({
    id: 'town_act1_rogue_encampment', kind: 'town', act: 1, name: '로그 야영지',
    coords: freezeCoords(120, 640), gateId: 'gate_act1_town', entryCost: 0,
  }),
  Object.freeze({
    id: 'town_act2_lut_gholein', kind: 'town', act: 2, name: '루트 골레인',
    coords: freezeCoords(360, 520), gateId: 'gate_act2_town', entryCost: 0,
  }),
  Object.freeze({
    id: 'town_act3_kurast_docks', kind: 'town', act: 3, name: '쿠라스트 부두',
    coords: freezeCoords(620, 430), gateId: 'gate_act3_town', entryCost: 0,
  }),
  Object.freeze({
    id: 'town_act4_pandemonium_fortress', kind: 'town', act: 4, name: '혼돈의 요새',
    coords: freezeCoords(860, 300), gateId: 'gate_act4_town', entryCost: 0,
  }),
]);

// 필드: 액트당 3곳, 좌표·레벨 구간·진입 비용·미니보스·신단 풀.
// miniboss.spawnChance / shrineChance는 [0,1) 굴림과 비교하는 확률이다.
export const FIELDS = Object.freeze([
  // Act I
  Object.freeze({
    id: 'field_act1_cold_plains', kind: 'field', act: 1, name: '차가운 평원',
    coords: freezeCoords(200, 560), gateId: 'gate_act1_cold_plains',
    levelMin: 2, levelMax: 6, entryCost: 5,
    miniboss: Object.freeze({
      id: 'mb_bishibosh', name: '비시보시', spawnChance: 0.6, rewardSilver: 40,
    }),
    shrineChance: 0.5, shrineRewardSilver: 15,
    shrinePool: Object.freeze(['sc_wisdom', 'sc_life', 'sc_swift']),
  }),
  Object.freeze({
    id: 'field_act1_dark_wood', kind: 'field', act: 1, name: '어둠의 숲',
    coords: freezeCoords(260, 470), gateId: 'gate_act1_dark_wood',
    levelMin: 6, levelMax: 10, entryCost: 8,
    miniboss: Object.freeze({
      id: 'mb_treehead', name: '나무머리', spawnChance: 0.55, rewardSilver: 70,
    }),
    shrineChance: 0.45, shrineRewardSilver: 20,
    shrinePool: Object.freeze(['sc_vigor', 'sc_mana', 'sc_stone']),
  }),
  Object.freeze({
    id: 'field_act1_monastery', kind: 'field', act: 1, name: '수도원 외곽',
    coords: freezeCoords(320, 390), gateId: 'gate_act1_monastery',
    levelMin: 10, levelMax: 14, entryCost: 12,
    miniboss: Object.freeze({
      id: 'mb_bone_ash', name: '뼈 재', spawnChance: 0.5, rewardSilver: 110,
    }),
    shrineChance: 0.4, shrineRewardSilver: 30,
    shrinePool: Object.freeze(['sc_ward', 'sc_gem', 'sc_wisdom']),
  }),
  // Act II
  Object.freeze({
    id: 'field_act2_dry_hills', kind: 'field', act: 2, name: '메마른 언덕',
    coords: freezeCoords(440, 450), gateId: 'gate_act2_dry_hills',
    levelMin: 16, levelMax: 20, entryCost: 15,
    miniboss: Object.freeze({
      id: 'mb_beetleburst', name: '딱정벌레 폭발', spawnChance: 0.55, rewardSilver: 160,
    }),
    shrineChance: 0.45, shrineRewardSilver: 40,
    shrinePool: Object.freeze(['sc_swift', 'sc_stone', 'sc_life']),
  }),
  Object.freeze({
    id: 'field_act2_far_oasis', kind: 'field', act: 2, name: '먼 오아시스',
    coords: freezeCoords(500, 380), gateId: 'gate_act2_far_oasis',
    levelMin: 20, levelMax: 24, entryCost: 20,
    miniboss: Object.freeze({
      id: 'mb_ancient_kaa', name: '고대 카아', spawnChance: 0.5, rewardSilver: 230,
    }),
    shrineChance: 0.4, shrineRewardSilver: 55,
    shrinePool: Object.freeze(['sc_mana', 'sc_vigor', 'sc_gem']),
  }),
  Object.freeze({
    id: 'field_act2_canyon', kind: 'field', act: 2, name: '마법사의 협곡',
    coords: freezeCoords(560, 320), gateId: 'gate_act2_canyon',
    levelMin: 24, levelMax: 28, entryCost: 30,
    miniboss: Object.freeze({
      id: 'mb_coldworm', name: '차가운 벌레', spawnChance: 0.45, rewardSilver: 320,
    }),
    shrineChance: 0.35, shrineRewardSilver: 75,
    shrinePool: Object.freeze(['sc_ward', 'sc_wisdom', 'sc_vigor']),
  }),
  // Act III
  Object.freeze({
    id: 'field_act3_spider_forest', kind: 'field', act: 3, name: '거미 숲',
    coords: freezeCoords(690, 370), gateId: 'gate_act3_spider_forest',
    levelMin: 28, levelMax: 32, entryCost: 30,
    miniboss: Object.freeze({
      id: 'mb_ssark', name: '사르크', spawnChance: 0.5, rewardSilver: 420,
    }),
    shrineChance: 0.4, shrineRewardSilver: 90,
    shrinePool: Object.freeze(['sc_life', 'sc_ward', 'sc_swift']),
  }),
  Object.freeze({
    id: 'field_act3_flayer_jungle', kind: 'field', act: 3, name: '박피자 정글',
    coords: freezeCoords(740, 300), gateId: 'gate_act3_flayer_jungle',
    levelMin: 32, levelMax: 36, entryCost: 40,
    miniboss: Object.freeze({
      id: 'mb_witch_doctor', name: '주술사 엔두구', spawnChance: 0.45, rewardSilver: 560,
    }),
    shrineChance: 0.35, shrineRewardSilver: 120,
    shrinePool: Object.freeze(['sc_mana', 'sc_gem', 'sc_vigor']),
  }),
  Object.freeze({
    id: 'field_act3_travincal', kind: 'field', act: 3, name: '트라빈칼',
    coords: freezeCoords(800, 240), gateId: 'gate_act3_travincal',
    levelMin: 36, levelMax: 40, entryCost: 60,
    miniboss: Object.freeze({
      id: 'mb_ismail', name: '이스마일', spawnChance: 0.4, rewardSilver: 750,
    }),
    shrineChance: 0.3, shrineRewardSilver: 160,
    shrinePool: Object.freeze(['sc_wisdom', 'sc_stone', 'sc_ward']),
  }),
  // Act IV
  Object.freeze({
    id: 'field_act4_city_of_damned', kind: 'field', act: 4, name: '저주받은 도시',
    coords: freezeCoords(900, 220), gateId: 'gate_act4_city_of_damned',
    levelMin: 40, levelMax: 44, entryCost: 70,
    miniboss: Object.freeze({
      id: 'mb_hephasto', name: '헤파스토', spawnChance: 0.45, rewardSilver: 950,
    }),
    shrineChance: 0.35, shrineRewardSilver: 200,
    shrinePool: Object.freeze(['sc_vigor', 'sc_life', 'sc_stone']),
  }),
  Object.freeze({
    id: 'field_act4_river_of_flame', kind: 'field', act: 4, name: '불길의 강',
    coords: freezeCoords(940, 150), gateId: 'gate_act4_river_of_flame',
    levelMin: 44, levelMax: 48, entryCost: 100,
    miniboss: Object.freeze({
      id: 'mb_infector', name: '감염자', spawnChance: 0.4, rewardSilver: 1250,
    }),
    shrineChance: 0.3, shrineRewardSilver: 260,
    shrinePool: Object.freeze(['sc_ward', 'sc_gem', 'sc_wisdom']),
  }),
  Object.freeze({
    id: 'field_act4_chaos_sanctuary', kind: 'field', act: 4, name: '혼돈의 성역',
    coords: freezeCoords(970, 80), gateId: 'gate_act4_chaos_sanctuary',
    levelMin: 48, levelMax: 52, entryCost: 140,
    miniboss: Object.freeze({
      id: 'mb_lord_de_seis', name: '로드 드 세이스', spawnChance: 0.35, rewardSilver: 1600,
    }),
    shrineChance: 0.25, shrineRewardSilver: 340,
    shrinePool: Object.freeze(['sc_vigor', 'sc_wisdom', 'sc_gem']),
  }),
]);

export const LOCATIONS = Object.freeze([...TOWNS, ...FIELDS]);
export const INITIAL_LOCATION_ID = 'town_act1_rogue_encampment';

// 관문: 마을 관문 + 필드 관문. 좌표는 마을↔목적지 사이 지점이다.
export const GATES = Object.freeze(LOCATIONS.map((loc) => {
  const town = TOWNS.find((t) => t.act === loc.act);
  return Object.freeze({
    id: loc.gateId,
    act: loc.act,
    kind: loc.kind === 'town' ? 'town_gate' : 'field_gate',
    fromTownId: town.id,
    toLocationId: loc.id,
    travelCost: GATE_TRAVEL_COST,
    coords: freezeCoords(
      Math.round((town.coords.x + loc.coords.x) / 2),
      Math.round((town.coords.y + loc.coords.y) / 2),
    ),
  });
}));

const TOWN_BY_ID = new Map(TOWNS.map((t) => [t.id, t]));
const FIELD_BY_ID = new Map(FIELDS.map((f) => [f.id, f]));
const LOCATION_BY_ID = new Map(LOCATIONS.map((l) => [l.id, l]));
const GATE_BY_ID = new Map(GATES.map((g) => [g.id, g]));
const BOSS_BY_ID = new Map(ACT_BOSSES.map((b) => [b.id, b]));
const ACT_BY_NUMBER = new Map(ACTS.map((a) => [a.act, a]));
const SHRINE_REF_SET = new Set(SHRINE_REFERENCE_IDS);
const POLLUTED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,63}$/;
const LEDGER_TYPES = new Set([
  'enter', 'boss_defeat',
  'miniboss_spawn', 'miniboss_defeat', 'miniboss_reward',
  'shrine_spawn', 'shrine_reward',
]);

// 쿨다운 창 = 격파한 액트 보스 수. 성문 왕복·재입장으로는 넘어가지 않는다.
export function spawnCooldownWindow(defeatedBossCount) {
  return Number.isInteger(defeatedBossCount) && defeatedBossCount >= 0
    && defeatedBossCount <= ACT_BOSSES.length ? defeatedBossCount : null;
}
export function canonicalSpawnId(kind, fieldId, defeatedBossCount) {
  const w = spawnCooldownWindow(defeatedBossCount);
  if ((kind !== 'miniboss' && kind !== 'shrine') || !FIELD_BY_ID.has(fieldId) || w === null) {
    return null;
  }
  return `${kind}:${fieldId}:w${w}`;
}
// 현재 state 기준 그 필드의 고정 spawnId (호출자는 이 ID만 쓸 수 있다).
export function getCanonicalSpawnId(state, fieldId, kind = 'miniboss') {
  const clean = normalizeTownFieldState(state);
  if (!clean) return null;
  return canonicalSpawnId(kind, fieldId, clean.defeatedBosses.length);
}

export function getTown(townId) {
  return (typeof townId === 'string' && TOWN_BY_ID.get(townId)) || null;
}
export function getField(fieldId) {
  return (typeof fieldId === 'string' && FIELD_BY_ID.get(fieldId)) || null;
}
export function getLocation(locationId) {
  return (typeof locationId === 'string' && LOCATION_BY_ID.get(locationId)) || null;
}
export function getGate(gateId) {
  return (typeof gateId === 'string' && GATE_BY_ID.get(gateId)) || null;
}
export function getActBoss(bossId) {
  return (typeof bossId === 'string' && BOSS_BY_ID.get(bossId)) || null;
}
export function isShrineReferenceId(shrineId) {
  return typeof shrineId === 'string' && SHRINE_REF_SET.has(shrineId);
}

// ---------- 입력 검증 헬퍼 (예외 없이 거부) ----------

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
function hasOnlyKeys(obj, allowed) {
  return Object.keys(obj).every((k) => allowed.has(k) && !POLLUTED_KEYS.has(k));
}
function isValidId(v) {
  return typeof v === 'string' && ID_PATTERN.test(v);
}
function isValidSilver(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}
function isValidRoll(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1;
}

export function formatSilverDisplay(silver) {
  if (!isValidSilver(silver)) return null;
  return String(Math.floor(silver));
}

// ---------- 결정론 시드 RNG ----------
// seed: 유한한 숫자 또는 비어 있지 않은 문자열. 같은 seed는 항상 같은
// 수열을 만든다. 반환값은 함수이면서 .next()도 같은 함수라 양쪽 규약을
// 모두 만족한다. 잘못된 seed는 null.
export function createSeededRng(seed) {
  let text;
  if (typeof seed === 'number' && Number.isFinite(seed)) text = `n:${seed}`;
  else if (typeof seed === 'string' && seed.length > 0 && seed.length <= 128) text = `s:${seed}`;
  else return null;
  // FNV-1a 해시 → mulberry32
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  let a = h >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.next = next;
  return next;
}

// options.rng(함수/{next()}) 또는 options.seed 중 하나만 허용한다.
// 둘 다 없으면 spawnId+fieldId에서 결정론 seed를 파생한다.
// 반환: 굴림 함수 또는 null(잘못된 규약).
function resolveRng(options, deriveText) {
  const hasRng = options.rng !== undefined;
  const hasSeed = options.seed !== undefined;
  if (hasRng && hasSeed) return null;
  if (hasSeed) return createSeededRng(options.seed);
  if (!hasRng) return createSeededRng(deriveText);
  const rng = options.rng;
  if (typeof rng === 'function') return () => rng();
  if (rng !== null && typeof rng === 'object' && typeof rng.next === 'function') {
    return () => rng.next();
  }
  return null;
}

// 굴림 1회: NaN·범위 밖·비숫자·예외는 전부 무효(null).
function drawRoll(draw) {
  let v;
  try {
    v = draw();
  } catch {
    return null;
  }
  return isValidRoll(v) ? v : null;
}

// ---------- state 검증·정규화 (원장 재생 교차 검증) ----------

const STATE_KEYS = new Set([
  'version', 'silver', 'currentLocationId', 'visitedLocationIds',
  'defeatedBosses', 'ledger',
]);
const LEDGER_KEYS = new Set([
  'seq', 'type', 'locationId', 'entryId', 'moveId', 'via', 'gateId',
  'basisId', 'cost', 'bossId', 'recordId', 'spawnId', 'fieldId',
  'minibossId', 'shrineId', 'roll', 'pickRoll', 'spawned',
  'rewardId', 'amount', 'visitEntrySeq', 'combatId',
]);

function actEnterableWith(act, defeatedSet) {
  const def = ACT_BY_NUMBER.get(act);
  if (!def) return false;
  return def.requiredBossId === null || defeatedSet.has(def.requiredBossId);
}

export function normalizeTownFieldState(state) {
  if (!isPlainObject(state) || !hasOnlyKeys(state, STATE_KEYS)) return null;
  if (state.version !== TOWN_FIELD_STATE_VERSION) return null;
  if (!isValidSilver(state.silver)) return null;
  if (!LOCATION_BY_ID.has(state.currentLocationId)) return null;
  if (!Array.isArray(state.visitedLocationIds)
    || state.visitedLocationIds.length > LOCATIONS.length) return null;
  const visitedSet = new Set();
  for (const id of state.visitedLocationIds) {
    if (!LOCATION_BY_ID.has(id) || visitedSet.has(id)) return null;
    visitedSet.add(id);
  }
  if (!Array.isArray(state.defeatedBosses)
    || state.defeatedBosses.length > ACT_BOSSES.length) return null;
  const defeatedSet = new Set();
  for (const id of state.defeatedBosses) {
    if (!BOSS_BY_ID.has(id) || defeatedSet.has(id)) return null;
    defeatedSet.add(id);
  }
  if (!Array.isArray(state.ledger) || state.ledger.length > 100000) return null;

  const ledger = [];
  const replayDefeated = new Set();
  const replayVisited = [INITIAL_LOCATION_ID];
  const replayVisitedSet = new Set(replayVisited);
  let replayCurrent = INITIAL_LOCATION_ID;
  const entryIds = new Set(); // entryId·moveId 공용 네임스페이스
  const recordIds = new Set();
  const minibossSpawns = new Map(); // spawnId -> entry
  const shrineSpawns = new Map();
  const rewardedSpawns = new Set(); // `${type}:${spawnId}`
  const rewardIds = new Set(); // 미니보스·신단 공용 (교대 청구 차단)
  const defeatedMinibossSpawns = new Set(); // 처치 기록된 spawnId
  const combatIds = new Set();
  let replayLastEnterSeq = 0; // 현재 방문을 만든 enter seq

  for (let i = 0; i < state.ledger.length; i += 1) {
    const e = state.ledger[i];
    if (!isPlainObject(e) || !hasOnlyKeys(e, LEDGER_KEYS)) return null;
    if (e.seq !== i + 1 || !LEDGER_TYPES.has(e.type)) return null;
    const entry = { seq: e.seq, type: e.type };
    const noKeys = (keys) => keys.every((k) => e[k] === undefined);

    if (e.type === 'enter') {
      const loc = LOCATION_BY_ID.get(e.locationId);
      if (!loc || !isValidId(e.entryId) || !isValidId(e.moveId)) return null;
      if (entryIds.has(e.entryId) || entryIds.has(e.moveId)) return null;
      if (e.via !== 'gate' && e.via !== 'pin') return null;
      if (e.via === 'gate' && e.gateId !== loc.gateId) return null;
      if (e.via === 'pin' && e.gateId !== undefined) return null;
      if (e.basisId !== undefined && !isValidId(e.basisId)) return null;
      // 성문 이동 무료 / 핀 직행만 entryCost (DOT 7843697049)
      if (e.cost !== (e.via === 'gate' ? GATE_TRAVEL_COST : loc.entryCost)) return null;
      if (!noKeys(['bossId', 'recordId', 'spawnId', 'fieldId', 'minibossId',
        'shrineId', 'roll', 'pickRoll', 'spawned', 'rewardId', 'amount',
        'visitEntrySeq', 'combatId'])) return null;
      // 진입 시점에 액트가 잠겨 있었거나 이미 그곳이었으면 위조다.
      if (!actEnterableWith(loc.act, replayDefeated)) return null;
      if (replayCurrent === loc.id) return null;
      entry.locationId = loc.id;
      entry.entryId = e.entryId;
      entry.moveId = e.moveId;
      entry.via = e.via;
      if (e.gateId !== undefined) entry.gateId = e.gateId;
      if (e.basisId !== undefined) entry.basisId = e.basisId;
      entry.cost = e.cost;
      entryIds.add(e.entryId);
      entryIds.add(e.moveId);
      replayCurrent = loc.id;
      replayLastEnterSeq = e.seq;
      if (!replayVisitedSet.has(loc.id)) {
        replayVisitedSet.add(loc.id);
        replayVisited.push(loc.id);
      }
    } else if (e.type === 'boss_defeat') {
      const boss = BOSS_BY_ID.get(e.bossId);
      if (!boss || replayDefeated.has(boss.id)) return null;
      if (!isValidId(e.recordId) || recordIds.has(e.recordId)) return null;
      if (!noKeys(['locationId', 'entryId', 'moveId', 'via', 'gateId', 'basisId',
        'cost', 'spawnId', 'fieldId', 'minibossId', 'shrineId', 'roll',
        'pickRoll', 'spawned', 'rewardId', 'amount',
        'visitEntrySeq', 'combatId'])) return null;
      if (!actEnterableWith(boss.act, replayDefeated)) return null;
      entry.bossId = boss.id;
      entry.recordId = e.recordId;
      recordIds.add(e.recordId);
      replayDefeated.add(boss.id);
    } else if (e.type === 'miniboss_spawn' || e.type === 'shrine_spawn') {
      const field = FIELD_BY_ID.get(e.fieldId);
      if (!field || !isValidId(e.spawnId)) return null;
      const spawns = e.type === 'miniboss_spawn' ? minibossSpawns : shrineSpawns;
      if (spawns.has(e.spawnId)) return null;
      if (!isValidRoll(e.roll) || typeof e.spawned !== 'boolean') return null;
      if (!noKeys(['locationId', 'entryId', 'moveId', 'via', 'gateId', 'basisId',
        'cost', 'bossId', 'recordId', 'rewardId', 'amount', 'combatId'])) return null;
      // 스폰 시점에 그 필드에 있었어야 한다(잠긴 액트 스폰 위조 차단).
      if (replayCurrent !== field.id) return null;
      // spawnId는 필드+쿨다운 창 고정 ID만, 방문 enter seq와 묶여야 한다.
      const kind = e.type === 'miniboss_spawn' ? 'miniboss' : 'shrine';
      if (e.spawnId !== canonicalSpawnId(kind, field.id, replayDefeated.size)) return null;
      if (e.visitEntrySeq !== replayLastEnterSeq) return null;
      entry.spawnId = e.spawnId;
      entry.fieldId = field.id;
      entry.visitEntrySeq = e.visitEntrySeq;
      if (e.type === 'miniboss_spawn') {
        if (e.minibossId !== field.miniboss.id) return null;
        if (e.shrineId !== undefined || e.pickRoll !== undefined) return null;
        if (e.spawned !== (e.roll < field.miniboss.spawnChance)) return null;
        entry.minibossId = e.minibossId;
      } else {
        if (e.minibossId !== undefined) return null;
        if (!isValidRoll(e.pickRoll)) return null;
        if (e.spawned !== (e.roll < field.shrineChance)) return null;
        const expected = e.spawned
          ? field.shrinePool[Math.floor(e.pickRoll * field.shrinePool.length)]
          : null;
        if (e.shrineId !== expected) return null;
        entry.shrineId = e.shrineId;
        entry.pickRoll = e.pickRoll;
      }
      entry.roll = e.roll;
      entry.spawned = e.spawned;
      spawns.set(e.spawnId, entry);
    } else if (e.type === 'miniboss_defeat') {
      const field = FIELD_BY_ID.get(e.fieldId);
      if (!field || !isValidId(e.spawnId) || !isValidId(e.combatId)) return null;
      if (combatIds.has(e.combatId) || defeatedMinibossSpawns.has(e.spawnId)) return null;
      const spawn = minibossSpawns.get(e.spawnId);
      if (!spawn || !spawn.spawned || spawn.fieldId !== field.id) return null;
      if (e.minibossId !== field.miniboss.id) return null;
      if (!noKeys(['locationId', 'entryId', 'moveId', 'via', 'gateId', 'basisId',
        'cost', 'bossId', 'recordId', 'shrineId', 'roll', 'pickRoll', 'spawned',
        'rewardId', 'amount'])) return null;
      // 처치 확인 시점에도 그 필드 안, 그 방문에 묶인다.
      if (replayCurrent !== field.id || e.visitEntrySeq !== replayLastEnterSeq) return null;
      entry.spawnId = e.spawnId;
      entry.fieldId = field.id;
      entry.minibossId = e.minibossId;
      entry.combatId = e.combatId;
      entry.visitEntrySeq = e.visitEntrySeq;
      combatIds.add(e.combatId);
      defeatedMinibossSpawns.add(e.spawnId);
    } else { // miniboss_reward / shrine_reward
      const isMiniboss = e.type === 'miniboss_reward';
      const field = FIELD_BY_ID.get(e.fieldId);
      if (!field || !isValidId(e.spawnId) || !isValidId(e.rewardId)) return null;
      if (rewardIds.has(e.rewardId)) return null;
      const spawn = (isMiniboss ? minibossSpawns : shrineSpawns).get(e.spawnId);
      if (!spawn || !spawn.spawned || spawn.fieldId !== field.id) return null;
      const rewardKey = `${e.type}:${e.spawnId}`;
      if (rewardedSpawns.has(rewardKey)) return null;
      if (!noKeys(['locationId', 'entryId', 'moveId', 'via', 'gateId', 'basisId',
        'cost', 'bossId', 'recordId', 'roll', 'pickRoll', 'spawned',
        'visitEntrySeq', 'combatId'])) return null;
      if (replayCurrent !== field.id) return null;
      // 미니보스 보상은 실제 처치 기록 뒤에만 존재할 수 있다.
      if (isMiniboss && !defeatedMinibossSpawns.has(e.spawnId)) return null;
      entry.spawnId = e.spawnId;
      entry.fieldId = field.id;
      if (isMiniboss) {
        if (e.minibossId !== field.miniboss.id || e.shrineId !== undefined) return null;
        if (e.amount !== field.miniboss.rewardSilver) return null;
        entry.minibossId = e.minibossId;
      } else {
        if (e.shrineId !== spawn.shrineId || e.minibossId !== undefined) return null;
        if (e.amount !== field.shrineRewardSilver) return null;
        entry.shrineId = e.shrineId;
      }
      entry.rewardId = e.rewardId;
      entry.amount = e.amount;
      rewardIds.add(e.rewardId);
      rewardedSpawns.add(rewardKey);
    }
    ledger.push(entry);
  }

  const sameSet = (a, b) => a.size === b.size && [...a].every((id) => b.has(id));
  if (!sameSet(defeatedSet, replayDefeated)) return null;
  if (state.currentLocationId !== replayCurrent) return null;
  if (state.visitedLocationIds.length !== replayVisited.length
    || state.visitedLocationIds.some((id, idx) => id !== replayVisited[idx])) return null;

  return {
    version: TOWN_FIELD_STATE_VERSION,
    silver: state.silver,
    currentLocationId: state.currentLocationId,
    visitedLocationIds: [...replayVisited],
    defeatedBosses: ledger.filter((e) => e.type === 'boss_defeat').map((e) => e.bossId),
    ledger,
  };
}

export function createTownFieldState(init) {
  const base = {
    version: TOWN_FIELD_STATE_VERSION,
    silver: 0,
    currentLocationId: INITIAL_LOCATION_ID,
    visitedLocationIds: [INITIAL_LOCATION_ID],
    defeatedBosses: [],
    ledger: [],
  };
  if (init === undefined) return base;
  if (!isPlainObject(init) || !hasOnlyKeys(init, new Set(['silver']))) return null;
  if (init.silver !== undefined) base.silver = init.silver;
  return normalizeTownFieldState(base);
}

export function serializeTownFieldState(state) {
  const clean = normalizeTownFieldState(state);
  return clean ? JSON.stringify(clean) : null;
}
export function deserializeTownFieldState(json) {
  if (typeof json !== 'string') return null;
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  return normalizeTownFieldState(parsed);
}

// ---------- 조회 헬퍼 ----------

export function isActUnlocked(state, act) {
  const clean = normalizeTownFieldState(state);
  if (!clean || !ACT_BY_NUMBER.has(act)) return null;
  return actEnterableWith(act, new Set(clean.defeatedBosses));
}
export function isBossDefeated(state, bossId) {
  const clean = normalizeTownFieldState(state);
  return !!clean && clean.defeatedBosses.includes(bossId);
}

// 지도 핀 목록: 좌표 + 잠금 + canEnter(pin) 판정을 한 번에 제공한다.
export function getMapPins(state) {
  const clean = normalizeTownFieldState(state);
  if (!clean) return null;
  const defeated = new Set(clean.defeatedBosses);
  return LOCATIONS.map((loc) => ({
    locationId: loc.id,
    kind: loc.kind,
    act: loc.act,
    name: loc.name,
    coords: { ...loc.coords },
    gateId: loc.gateId,
    entryCost: loc.entryCost, // 핀 직행 비용
    pinCost: loc.entryCost,
    gateCost: GATE_TRAVEL_COST, // 성문 이동 무료
    actUnlocked: actEnterableWith(loc.act, defeated),
    visited: clean.visitedLocationIds.includes(loc.id),
    current: clean.currentLocationId === loc.id,
    canEnter: judgeEntry(clean, loc.id, { via: 'pin' }).ok,
    canEnterViaGate: judgeEntry(clean, loc.id, { via: 'gate' }).ok,
  }));
}

export function getActProgress(state) {
  const clean = normalizeTownFieldState(state);
  if (!clean) return null;
  const defeated = new Set(clean.defeatedBosses);
  return ACTS.map((def) => ({
    act: def.act,
    name: def.name,
    unlocked: actEnterableWith(def.act, defeated),
    bossId: def.bossId,
    bossDefeated: defeated.has(def.bossId),
    townId: TOWNS.find((t) => t.act === def.act).id,
    fieldIds: FIELDS.filter((f) => f.act === def.act).map((f) => f.id),
  }));
}

// ---------- 단일 진입 판정 (gate·pin 공용) ----------
// options: { via:'gate'|'pin', gateId, basisId, entryId, moveId }
// via 생략 시 gateId가 있으면 gate, 없으면 pin으로 본다.
// basisId는 문자열 ID일 때만 허용하고 원장 기록용일 뿐 잠금을 풀지 않는다.
const ENTER_OPTION_KEYS = new Set(['via', 'gateId', 'basisId', 'entryId', 'moveId']);

export function canEnter(state, locationId, options) {
  const clean = normalizeTownFieldState(state);
  if (!clean) {
    return {
      ok: false, reason: 'invalid_state',
      locationId: locationId ?? null, act: null, kind: null, via: null, cost: null, gateId: null,
    };
  }
  return judgeEntry(clean, locationId, options);
}

function judgeEntry(clean, locationId, options) {
  const loc = getLocation(locationId);
  if (!loc) {
    return {
      ok: false, reason: 'unknown_location',
      locationId: locationId ?? null, act: null, kind: null, via: null, cost: null, gateId: null,
    };
  }
  const base = {
    locationId: loc.id, act: loc.act, kind: loc.kind, cost: loc.entryCost,
    pinCost: loc.entryCost, gateCost: GATE_TRAVEL_COST, gateId: loc.gateId,
  };
  if (options !== undefined
    && (!isPlainObject(options) || !hasOnlyKeys(options, ENTER_OPTION_KEYS))) {
    return { ok: false, reason: 'invalid_options', ...base, via: null };
  }
  const opts = options ?? {};
  const via = opts.via ?? (opts.gateId !== undefined ? 'gate' : 'pin');
  if (via !== 'gate' && via !== 'pin') {
    return { ok: false, reason: 'invalid_via', ...base, via: null };
  }
  if (via === 'pin' && opts.gateId !== undefined) {
    return { ok: false, reason: 'invalid_route', ...base, via };
  }
  if (via === 'gate' && opts.gateId !== undefined && opts.gateId !== loc.gateId) {
    return { ok: false, reason: 'gate_mismatch', ...base, via };
  }
  if (opts.basisId !== undefined && !isValidId(opts.basisId)) {
    return { ok: false, reason: 'invalid_basis_id', ...base, via };
  }
  if (opts.entryId !== undefined && !isValidId(opts.entryId)) {
    return { ok: false, reason: 'invalid_entry_id', ...base, via };
  }
  if (opts.moveId !== undefined && !isValidId(opts.moveId)) {
    return { ok: false, reason: 'invalid_move_id', ...base, via };
  }
  // 성문 이동은 무료, 핀 직행만 entryCost를 낸다.
  const cost = via === 'gate' ? GATE_TRAVEL_COST : loc.entryCost;
  if (!actEnterableWith(loc.act, new Set(clean.defeatedBosses))) {
    return { ok: false, reason: 'act_locked', ...base, cost, via };
  }
  if (clean.currentLocationId === loc.id) {
    return { ok: false, reason: 'already_there', ...base, cost, via };
  }
  if (clean.silver < cost) {
    return { ok: false, reason: 'insufficient_silver', ...base, cost, via };
  }
  return { ok: true, reason: null, ...base, cost, via };
}

function nextAutoEntryId(clean) {
  const used = new Set();
  for (const e of clean.ledger) {
    if (e.type === 'enter') { used.add(e.entryId); used.add(e.moveId); }
  }
  let n = used.size + 1;
  while (used.has(`entry:${n}`)) n += 1;
  return `entry:${n}`;
}

// 진입 실행: canEnter와 같은 judgeEntry 판정 + 차감 + 원장을 원자적으로.
// entryId/moveId 재전송은 무차감 중복, 다른 목적지 재사용은 거부,
// 거부된 시도는 ID를 소모하지 않는다.
export function enterLocation(state, locationId, options) {
  const clean = normalizeTownFieldState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', state };
  const loc = getLocation(locationId);
  if (!loc) return { ok: false, reason: 'unknown_location', state: clean };
  if (options !== undefined
    && (!isPlainObject(options) || !hasOnlyKeys(options, ENTER_OPTION_KEYS))) {
    return { ok: false, reason: 'invalid_options', state: clean };
  }
  const opts = options ?? {};
  for (const [key, reason] of [['entryId', 'invalid_entry_id'], ['moveId', 'invalid_move_id']]) {
    if (opts[key] !== undefined && !isValidId(opts[key])) {
      return { ok: false, reason, state: clean };
    }
  }
  // 멱등성 먼저: 기록된 진입의 재전송은 현재 위치·잔액과 무관하게 답한다.
  const givenIds = [opts.entryId, opts.moveId].filter((v) => v !== undefined);
  if (givenIds.length > 0) {
    const priors = clean.ledger.filter((e) => e.type === 'enter'
      && (givenIds.includes(e.entryId) || givenIds.includes(e.moveId)));
    if (priors.length > 0) {
      const prior = priors[0];
      const sameEntry = priors.every((p) => p === prior)
        && prior.locationId === loc.id
        && (opts.entryId === undefined || opts.entryId === prior.entryId
          || opts.entryId === prior.moveId)
        && (opts.moveId === undefined || opts.moveId === prior.entryId
          || opts.moveId === prior.moveId);
      if (!sameEntry) return { ok: false, reason: 'entry_id_conflict', state: clean };
      return {
        ok: true, reason: null, duplicate: true, charged: 0,
        locationId: loc.id, entryId: prior.entryId, moveId: prior.moveId,
        via: prior.via, state: clean,
      };
    }
  }
  const verdict = judgeEntry(clean, loc.id, opts);
  if (!verdict.ok) return { ok: false, reason: verdict.reason, state: clean };

  const entryId = opts.entryId ?? opts.moveId ?? nextAutoEntryId(clean);
  const moveId = opts.moveId ?? opts.entryId ?? entryId;
  clean.silver -= verdict.cost;
  clean.currentLocationId = loc.id;
  if (!clean.visitedLocationIds.includes(loc.id)) clean.visitedLocationIds.push(loc.id);
  const entry = {
    seq: clean.ledger.length + 1,
    type: 'enter',
    locationId: loc.id,
    entryId,
    moveId,
    via: verdict.via,
  };
  if (verdict.via === 'gate') entry.gateId = loc.gateId;
  if (opts.basisId !== undefined) entry.basisId = opts.basisId;
  entry.cost = verdict.cost;
  clean.ledger.push(entry);
  const verified = normalizeTownFieldState(clean);
  if (!verified) {
    return { ok: false, reason: 'entry_id_conflict', state: normalizeTownFieldState(state) };
  }
  return {
    ok: true, reason: null, duplicate: false, charged: verdict.cost,
    locationId: loc.id, entryId, moveId, via: verdict.via, state: verified,
  };
}

export function enterField(state, fieldId, options) {
  if (!getField(fieldId)) {
    const clean = normalizeTownFieldState(state);
    if (!clean) return { ok: false, reason: 'invalid_state', state };
    return { ok: false, reason: 'unknown_field', state: clean };
  }
  return enterLocation(state, fieldId, options);
}
export function enterTown(state, townId, options) {
  if (!getTown(townId)) {
    const clean = normalizeTownFieldState(state);
    if (!clean) return { ok: false, reason: 'invalid_state', state };
    return { ok: false, reason: 'unknown_town', state: clean };
  }
  return enterLocation(state, townId, options);
}
// gate/pin 전용 진입점 — 둘 다 enterLocation→judgeEntry 단일 판정이다.
export function enterViaGate(state, locationId, options) {
  const opts = isPlainObject(options) ? { ...options, via: 'gate' } : options;
  return enterLocation(state, locationId, opts);
}
export function enterViaPin(state, locationId, options) {
  const opts = isPlainObject(options) ? { ...options, via: 'pin' } : options;
  return enterLocation(state, locationId, opts);
}

// ---------- 액트 보스 격파 (다음 액트 해금 근거) ----------

export function recordBossDefeat(state, bossId, options) {
  const clean = normalizeTownFieldState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', state };
  const boss = getActBoss(bossId);
  if (!boss) return { ok: false, reason: 'unknown_boss', state: clean };
  if (options !== undefined
    && (!isPlainObject(options) || !hasOnlyKeys(options, new Set(['recordId'])))) {
    return { ok: false, reason: 'invalid_options', state: clean };
  }
  const givenRecordId = options?.recordId;
  if (givenRecordId !== undefined && !isValidId(givenRecordId)) {
    return { ok: false, reason: 'invalid_record_id', state: clean };
  }
  if (givenRecordId !== undefined) {
    const prior = clean.ledger.find(
      (e) => e.type === 'boss_defeat' && e.recordId === givenRecordId,
    );
    if (prior && prior.bossId !== boss.id) {
      return { ok: false, reason: 'record_id_conflict', state: clean };
    }
  }
  if (clean.defeatedBosses.includes(boss.id)) {
    return { ok: true, reason: null, duplicate: true, bossId: boss.id, state: clean };
  }
  if (!actEnterableWith(boss.act, new Set(clean.defeatedBosses))) {
    return { ok: false, reason: 'act_locked', state: clean };
  }
  const recordId = givenRecordId ?? `boss:${boss.id}`;
  if (clean.ledger.some((e) => e.type === 'boss_defeat' && e.recordId === recordId)) {
    return { ok: false, reason: 'record_id_conflict', state: clean };
  }
  clean.defeatedBosses.push(boss.id);
  clean.ledger.push({
    seq: clean.ledger.length + 1, type: 'boss_defeat', bossId: boss.id, recordId,
  });
  const verified = normalizeTownFieldState(clean);
  if (!verified) {
    return { ok: false, reason: 'record_id_conflict', state: normalizeTownFieldState(state) };
  }
  return {
    ok: true, reason: null, duplicate: false, bossId: boss.id, recordId, state: verified,
  };
}

// ---------- 미니보스 / 신단 스폰 (결정론 시드 RNG) ----------

const SPAWN_OPTION_KEYS = new Set(['spawnId', 'rng', 'seed']);

function spawnCommon(state, fieldId, options, kind) {
  const clean = normalizeTownFieldState(state);
  if (!clean) return { error: { ok: false, reason: 'invalid_state', state, spawned: false, payout: 0 } };
  const field = getField(fieldId);
  if (!field) {
    return { error: { ok: false, reason: 'unknown_field', state: clean, spawned: false, payout: 0 } };
  }
  if (options !== undefined
    && (!isPlainObject(options) || !hasOnlyKeys(options, SPAWN_OPTION_KEYS))) {
    return { error: { ok: false, reason: 'invalid_options', state: clean, spawned: false, payout: 0 } };
  }
  const opts = options ?? {};
  if (opts.spawnId !== undefined && !isValidId(opts.spawnId)) {
    return { error: { ok: false, reason: 'invalid_spawn_id', state: clean, spawned: false, payout: 0 } };
  }
  const type = kind === 'miniboss' ? 'miniboss_spawn' : 'shrine_spawn';
  // spawnId는 필드+쿨다운 창 고정 ID만 허용한다. 임의 ID 3개를 번갈아
  // 넣어도 새 스폰이 생기지 않는다 (DOT 7843697049).
  const spawnId = canonicalSpawnId(kind, field.id, clean.defeatedBosses.length);
  if (opts.spawnId !== undefined && opts.spawnId !== spawnId) {
    const old = clean.ledger.find((e) => e.type === type && e.spawnId === opts.spawnId);
    if (old && old.fieldId === field.id) {
      // 지난 쿨다운 창의 기록 조회 재전송은 그 결과를 돌려준다.
      return { clean, field, opts, spawnId: old.spawnId, prior: old };
    }
    return {
      error: {
        ok: false, reason: 'spawn_id_mismatch', expectedSpawnId: spawnId,
        state: clean, spawned: false, payout: 0,
      },
    };
  }
  const prior = clean.ledger.find((e) => e.type === type && e.spawnId === spawnId);
  if (prior) {
    // 같은 쿨다운 창 재전송·재입장: 다시 굴리지 않고 기록 결과를 돌려준다.
    return { clean, field, opts, spawnId, prior };
  }
  // 그 필드에 있을 때만 굴린다. 거부 시 spawnId·RNG 모두 소모하지 않는다.
  if (clean.currentLocationId !== field.id) {
    const reason = actEnterableWith(field.act, new Set(clean.defeatedBosses))
      ? 'not_in_field' : 'act_locked';
    return { error: { ok: false, reason, state: clean, spawned: false, payout: 0 } };
  }
  const draw = resolveRng(opts, `${kind}:${field.id}:${spawnId}`);
  if (!draw) {
    return { error: { ok: false, reason: 'invalid_rng', state: clean, spawned: false, payout: 0 } };
  }
  const visit = [...clean.ledger].reverse().find(
    (e) => e.type === 'enter' && e.locationId === field.id,
  );
  if (!visit) {
    return { error: { ok: false, reason: 'not_in_field', state: clean, spawned: false, payout: 0 } };
  }
  return { clean, field, opts, spawnId, draw, visitEntrySeq: visit.seq };
}

export function rollMinibossSpawn(state, fieldId, options) {
  const ctx = spawnCommon(state, fieldId, options, 'miniboss');
  if (ctx.error) return ctx.error;
  const { clean, field, spawnId } = ctx;
  const meta = (entry, duplicate, st) => ({
    ok: true, reason: null, duplicate,
    spawned: entry.spawned, spawnId: entry.spawnId, fieldId: field.id,
    visitEntrySeq: entry.visitEntrySeq,
    cooldownWindow: st.defeatedBosses.length,
    minibossId: field.miniboss.id, minibossName: field.miniboss.name,
    level: field.levelMax, coords: { ...field.coords },
    roll: entry.roll, spawnChance: field.miniboss.spawnChance,
    rewardSilver: entry.spawned ? field.miniboss.rewardSilver : 0,
    payout: 0, state: st,
  });
  if (ctx.prior) return meta(ctx.prior, true, clean);
  const roll = drawRoll(ctx.draw);
  if (roll === null) {
    return { ok: false, reason: 'invalid_rng', state: clean, spawned: false, payout: 0 };
  }
  const entry = {
    seq: clean.ledger.length + 1,
    type: 'miniboss_spawn',
    spawnId,
    fieldId: field.id,
    visitEntrySeq: ctx.visitEntrySeq,
    minibossId: field.miniboss.id,
    roll,
    spawned: roll < field.miniboss.spawnChance,
  };
  clean.ledger.push(entry);
  const verified = normalizeTownFieldState(clean);
  if (!verified) {
    return { ok: false, reason: 'invalid_state', state: normalizeTownFieldState(state), spawned: false, payout: 0 };
  }
  return meta(entry, false, verified);
}

export function rollShrineSpawn(state, fieldId, options) {
  const ctx = spawnCommon(state, fieldId, options, 'shrine');
  if (ctx.error) return ctx.error;
  const { clean, field, spawnId } = ctx;
  // 메타데이터만: 효과 수치는 O 모듈 소관이라 만들지 않고 sc_* 참조만 남긴다.
  const meta = (entry, duplicate, st) => ({
    ok: true, reason: null, duplicate,
    spawned: entry.spawned, spawnId: entry.spawnId, fieldId: field.id,
    visitEntrySeq: entry.visitEntrySeq,
    cooldownWindow: st.defeatedBosses.length,
    shrineId: entry.shrineId, metadataOnly: true, effectOwner: 'O',
    coords: { ...field.coords },
    roll: entry.roll, pickRoll: entry.pickRoll, shrineChance: field.shrineChance,
    rewardSilver: entry.spawned ? field.shrineRewardSilver : 0,
    payout: 0, state: st,
  });
  if (ctx.prior) return meta(ctx.prior, true, clean);
  const roll = drawRoll(ctx.draw);
  const pickRoll = roll === null ? null : drawRoll(ctx.draw);
  if (roll === null || pickRoll === null) {
    return { ok: false, reason: 'invalid_rng', state: clean, spawned: false, payout: 0 };
  }
  const spawned = roll < field.shrineChance;
  const entry = {
    seq: clean.ledger.length + 1,
    type: 'shrine_spawn',
    spawnId,
    fieldId: field.id,
    visitEntrySeq: ctx.visitEntrySeq,
    shrineId: spawned
      ? field.shrinePool[Math.floor(pickRoll * field.shrinePool.length)]
      : null,
    pickRoll,
    roll,
    spawned,
  };
  clean.ledger.push(entry);
  const verified = normalizeTownFieldState(clean);
  if (!verified) {
    return { ok: false, reason: 'invalid_state', state: normalizeTownFieldState(state), spawned: false, payout: 0 };
  }
  return meta(entry, false, verified);
}

export const spawnMiniboss = rollMinibossSpawn;
export const spawnShrine = rollShrineSpawn;

// ---------- 미니보스 실제 처치 확인 (보상 전제) ----------
// 전투 시스템이 처치를 확정했을 때만 호출한다. combatId는 전투 기록 id로
// 필수이며 spawn당 1회만 기록된다. 같은 combatId 재전송은 멱등 중복,
// 다른 spawn에 같은 combatId를 쓰면 충돌이다. 처치 기록 자체는 지급하지
// 않는다 — 지급은 claimMinibossReward가 처치 기록을 확인한 뒤 1회만 한다.
export function recordMinibossDefeat(state, spawnId, options) {
  const clean = normalizeTownFieldState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', state, payout: 0 };
  if (!isValidId(spawnId)) {
    return { ok: false, reason: 'invalid_spawn_id', state: clean, payout: 0 };
  }
  if (!isPlainObject(options)
    || !hasOnlyKeys(options, new Set(['combatId', 'minibossId']))) {
    return { ok: false, reason: 'invalid_options', state: clean, payout: 0 };
  }
  if (!isValidId(options.combatId)) {
    return { ok: false, reason: 'invalid_combat_id', state: clean, payout: 0 };
  }
  const spawn = clean.ledger.find(
    (e) => e.type === 'miniboss_spawn' && e.spawnId === spawnId,
  );
  if (!spawn) return { ok: false, reason: 'unknown_spawn', state: clean, payout: 0 };
  if (!spawn.spawned) return { ok: false, reason: 'not_spawned', state: clean, payout: 0 };
  const field = FIELD_BY_ID.get(spawn.fieldId);
  if (options.minibossId !== undefined && options.minibossId !== field.miniboss.id) {
    return { ok: false, reason: 'miniboss_mismatch', state: clean, payout: 0 };
  }
  const priorCombat = clean.ledger.find(
    (e) => e.type === 'miniboss_defeat' && e.combatId === options.combatId,
  );
  if (priorCombat && priorCombat.spawnId !== spawnId) {
    return { ok: false, reason: 'combat_id_conflict', state: clean, payout: 0 };
  }
  const prior = clean.ledger.find(
    (e) => e.type === 'miniboss_defeat' && e.spawnId === spawnId,
  );
  if (prior) {
    return {
      ok: true, reason: null, duplicate: true, payout: 0,
      spawnId, fieldId: field.id, minibossId: field.miniboss.id,
      combatId: prior.combatId, state: clean,
    };
  }
  if (clean.currentLocationId !== field.id) {
    return { ok: false, reason: 'not_in_field', state: clean, payout: 0 };
  }
  const visit = [...clean.ledger].reverse().find(
    (e) => e.type === 'enter' && e.locationId === field.id,
  );
  if (!visit) return { ok: false, reason: 'not_in_field', state: clean, payout: 0 };
  clean.ledger.push({
    seq: clean.ledger.length + 1,
    type: 'miniboss_defeat',
    spawnId,
    fieldId: field.id,
    visitEntrySeq: visit.seq,
    minibossId: field.miniboss.id,
    combatId: options.combatId,
  });
  const verified = normalizeTownFieldState(clean);
  if (!verified) {
    return { ok: false, reason: 'invalid_state', state: normalizeTownFieldState(state), payout: 0 };
  }
  return {
    ok: true, reason: null, duplicate: false, payout: 0,
    spawnId, fieldId: field.id, minibossId: field.miniboss.id,
    combatId: options.combatId, state: verified,
  };
}
export const defeatMiniboss = recordMinibossDefeat;
export function isMinibossDefeated(state, spawnId) {
  const clean = normalizeTownFieldState(state);
  return !!clean && clean.ledger.some(
    (e) => e.type === 'miniboss_defeat' && e.spawnId === spawnId,
  );
}

// ---------- 스폰 보상 1회 지급 ----------

function claimReward(state, spawnId, options, kind) {
  const clean = normalizeTownFieldState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', state, payout: 0 };
  if (!isValidId(spawnId)) {
    return { ok: false, reason: 'invalid_spawn_id', state: clean, payout: 0 };
  }
  if (options !== undefined
    && (!isPlainObject(options) || !hasOnlyKeys(options, new Set(['rewardId'])))) {
    return { ok: false, reason: 'invalid_options', state: clean, payout: 0 };
  }
  const givenRewardId = options?.rewardId;
  if (givenRewardId !== undefined && !isValidId(givenRewardId)) {
    return { ok: false, reason: 'invalid_reward_id', state: clean, payout: 0 };
  }
  const spawnType = kind === 'miniboss' ? 'miniboss_spawn' : 'shrine_spawn';
  const rewardType = kind === 'miniboss' ? 'miniboss_reward' : 'shrine_reward';
  const spawn = clean.ledger.find((e) => e.type === spawnType && e.spawnId === spawnId);
  if (!spawn) return { ok: false, reason: 'unknown_spawn', state: clean, payout: 0 };
  if (!spawn.spawned) return { ok: false, reason: 'not_spawned', state: clean, payout: 0 };
  const field = FIELD_BY_ID.get(spawn.fieldId);

  // 멱등성: 같은 rewardId 재전송은 무지급 중복, 다른 spawn 재사용은 거부.
  if (givenRewardId !== undefined) {
    const priorReward = clean.ledger.find(
      (e) => (e.type === 'miniboss_reward' || e.type === 'shrine_reward')
        && e.rewardId === givenRewardId,
    );
    if (priorReward) {
      if (priorReward.type === rewardType && priorReward.spawnId === spawnId) {
        return {
          ok: true, reason: null, duplicate: true, payout: 0,
          spawnId, fieldId: field.id, rewardId: givenRewardId, state: clean,
        };
      }
      return { ok: false, reason: 'reward_id_conflict', state: clean, payout: 0 };
    }
  }
  const already = clean.ledger.some(
    (e) => e.type === rewardType && e.spawnId === spawnId,
  );
  if (already) {
    return {
      ok: false, reason: 'already_rewarded', duplicate: true,
      payout: 0, spawnId, fieldId: field.id, state: clean,
    };
  }
  // 전투/처치 없이 청구만으로는 지급하지 않는다 (DOT 7843697049).
  // 거부 시 rewardId를 소모하지 않으므로 처치 뒤 같은 ID로 청구할 수 있다.
  if (kind === 'miniboss' && !clean.ledger.some(
    (e) => e.type === 'miniboss_defeat' && e.spawnId === spawnId,
  )) {
    return {
      ok: false, reason: 'miniboss_not_defeated',
      payout: 0, spawnId, fieldId: field.id, state: clean,
    };
  }
  if (clean.currentLocationId !== field.id) {
    return { ok: false, reason: 'not_in_field', state: clean, payout: 0 };
  }
  const rewardId = givenRewardId ?? `reward:${kind}:${spawnId}`;
  if (clean.ledger.some(
    (e) => (e.type === 'miniboss_reward' || e.type === 'shrine_reward')
      && e.rewardId === rewardId,
  )) {
    return { ok: false, reason: 'reward_id_conflict', state: clean, payout: 0 };
  }
  const amount = kind === 'miniboss' ? field.miniboss.rewardSilver : field.shrineRewardSilver;
  clean.silver += amount;
  const entry = {
    seq: clean.ledger.length + 1,
    type: rewardType,
    spawnId,
    fieldId: field.id,
  };
  if (kind === 'miniboss') entry.minibossId = field.miniboss.id;
  else entry.shrineId = spawn.shrineId;
  entry.rewardId = rewardId;
  entry.amount = amount;
  clean.ledger.push(entry);
  const verified = normalizeTownFieldState(clean);
  if (!verified) {
    return { ok: false, reason: 'invalid_state', state: normalizeTownFieldState(state), payout: 0 };
  }
  return {
    ok: true, reason: null, duplicate: false, payout: amount,
    spawnId, fieldId: field.id, rewardId,
    ...(kind === 'miniboss'
      ? { minibossId: field.miniboss.id }
      : { shrineId: spawn.shrineId, metadataOnly: true, effectOwner: 'O' }),
    state: verified,
  };
}

export function claimMinibossReward(state, spawnId, options) {
  return claimReward(state, spawnId, options, 'miniboss');
}
export function claimShrineReward(state, spawnId, options) {
  return claimReward(state, spawnId, options, 'shrine');
}
export const claimShrine = claimShrineReward;
