// act_waypoints_relics.js — Act I~IV 웨이포인트·액트 보스·핵심 유물 조합 (MUSE, M 모듈)
// 순수 로직 전용: DOM·전역 난수 없음, 외부 import 없음.
//
// 핵심 규칙 (CHOCO 배정 M + DOT 경계 반영):
// - 단일 진입 판정: 액트 지도 핀 클릭(#126 '핀 클릭 즉시 출정')과 실제
//   이동(travelToWaypoint)은 모두 canEnter()의 같은 판정을 거친다.
//   미해금 웨이포인트·잠긴 액트·잔액 부족·이미 있는 곳은 진입 거부.
// - 해금: 플래그 + 원장 기록을 같은 반환 state에 원자적으로 반영하고,
//   해금 비용은 1회만 차감한다. 재해금은 무차감 거부한다.
//   해금 근거(basisId)는 필수다(DOT 7842751264): 퀘스트·전투 기록은
//   recordUnlockBasis()로 해당 웨이포인트에 연결해 먼저 원장에 등록해야
//   하고, 액트 마을(해금비 0)은 직전 액트 보스 격파 recordId가 근거다.
//   생략(missing_basis)·무관한 기록(unrelated_basis)은 무차감 거부하고,
//   원장 재생에서도 같은 연결을 검증하므로 위조 저장본도 통과하지 못한다.
//   지도 핀의 해금 가능 표시(canUnlockWaypoint)와 실제 해금
//   (unlockWaypoint)은 judgeUnlock() 단일 판정을 공유한다.
// - 이동 멱등성: moveId가 원장에 이미 있으면 같은 목적지 재전송은
//   무차감 중복으로 처리한다(재접속·잠긴 핀 반복 클릭 포함).
//   잠긴 핀 클릭은 moveId를 소모하지 않으므로, 해금 후 같은 moveId로
//   처음 이동하면 그때 1회만 차감된다.
// - 은화: 잔액 소수는 그대로 보존하고, 해금비·이동비 차감은 #125/#128과
//   같은 십진(BigInt) 차감이라 20.1-20=0.1이 정확하다(부동소수 잡음·
//   round6·센트 반올림을 실제 잔액에 적용하지 않는다).
//   화면 표기는 정수 은화 표기 헬퍼 formatSilverDisplay()만 제공한다.
// - 유물 조합: 부품 차감 + 조합 완료 플래그 + 원장이 원자적이다.
//   부품 부족·중복 부품·이미 조합 완료는 무차감 거부하고, 같은
//   assemblyId 재전송은 저장·재로드 후에도 부품을 다시 차감하지 않는다.
// - 지옥불 횃불 등 지옥불 유물은 K 모듈 담당이라 M에서는 조합 대상에서
//   제외하고 지급을 거부한다(EXCLUDED_RELIC_IDS, reason 'excluded_relic').
// - 액트 보스 격파: 보스별 1회만 기록하고 중복 격파는 무영향이다.
//   격파 플래그·유물 조합 완료·웨이포인트 해금은 모두 같은 state
//   저장 단위(JSON 직렬화 + 원장 교차 검증)로 처리한다.
// - 거부 시 입력 state는 변경하지 않는다. 유효한 state의 거부는
//   정규화된 복제본을, 오염된 state의 거부는 입력 원본(무변경)을 반환한다.

export const ACT_WAYPOINT_STATE_VERSION = 1;

// 액트 보스 (격파 플래그가 다음 액트 진입 근거)
export const ACT_BOSSES = Object.freeze([
  Object.freeze({ id: 'boss_andariel', act: 1, name: '안다리엘' }),
  Object.freeze({ id: 'boss_duriel', act: 2, name: '두리엘' }),
  Object.freeze({ id: 'boss_mephisto', act: 3, name: '메피스토' }),
  Object.freeze({ id: 'boss_diablo', act: 4, name: '디아블로' }),
]);

export const ACTS = Object.freeze([
  Object.freeze({
    act: 1, name: '1막', bossId: 'boss_andariel', requiredBossId: null,
  }),
  Object.freeze({
    act: 2, name: '2막', bossId: 'boss_duriel', requiredBossId: 'boss_andariel',
  }),
  Object.freeze({
    act: 3, name: '3막', bossId: 'boss_mephisto', requiredBossId: 'boss_duriel',
  }),
  Object.freeze({
    act: 4, name: '4막', bossId: 'boss_diablo', requiredBossId: 'boss_mephisto',
  }),
]);

// 웨이포인트: unlockCost는 해금 1회 비용, travelCost는 이동 1회 기본 비용.
// 각 액트 마을 웨이포인트는 해금 비용 0(도착·근거 기록으로 해금).
export const WAYPOINTS = Object.freeze([
  // Act I
  Object.freeze({
    id: 'act1_rogue_encampment', act: 1, name: '로그 야영지', unlockCost: 0, travelCost: 0,
  }),
  Object.freeze({
    id: 'act1_cold_plains', act: 1, name: '차가운 평원', unlockCost: 20, travelCost: 5,
  }),
  Object.freeze({
    id: 'act1_dark_wood', act: 1, name: '어둠의 숲', unlockCost: 40, travelCost: 8,
  }),
  Object.freeze({
    id: 'act1_monastery', act: 1, name: '수도원', unlockCost: 80, travelCost: 12,
  }),
  // Act II
  Object.freeze({
    id: 'act2_lut_gholein', act: 2, name: '루트 골레인', unlockCost: 0, travelCost: 10,
  }),
  Object.freeze({
    id: 'act2_dry_hills', act: 2, name: '메마른 언덕', unlockCost: 120, travelCost: 15,
  }),
  Object.freeze({
    id: 'act2_far_oasis', act: 2, name: '먼 오아시스', unlockCost: 180, travelCost: 20,
  }),
  Object.freeze({
    id: 'act2_canyon', act: 2, name: '마법사의 협곡', unlockCost: 300, travelCost: 30,
  }),
  // Act III
  Object.freeze({
    id: 'act3_kurast_docks', act: 3, name: '쿠라스트 부두', unlockCost: 0, travelCost: 20,
  }),
  Object.freeze({
    id: 'act3_spider_forest', act: 3, name: '거미 숲', unlockCost: 400, travelCost: 30,
  }),
  Object.freeze({
    id: 'act3_flayer_jungle', act: 3, name: '박피자 정글', unlockCost: 600, travelCost: 40,
  }),
  Object.freeze({
    id: 'act3_travincal', act: 3, name: '트라빈칼', unlockCost: 900, travelCost: 60,
  }),
  // Act IV
  Object.freeze({
    id: 'act4_pandemonium_fortress', act: 4, name: '혼돈의 요새', unlockCost: 0, travelCost: 40,
  }),
  Object.freeze({
    id: 'act4_city_of_damned', act: 4, name: '저주받은 도시', unlockCost: 1200, travelCost: 70,
  }),
  Object.freeze({
    id: 'act4_river_of_flame', act: 4, name: '불길의 강', unlockCost: 1800, travelCost: 100,
  }),
]);

export const INITIAL_WAYPOINT_ID = 'act1_rogue_encampment';

// 액트 핵심 유물 조합 레시피 (부품 각 1개 차감)
export const RELIC_RECIPES = Object.freeze([
  Object.freeze({
    id: 'horadric_staff',
    act: 2,
    name: '호라드릭 지팡이',
    parts: Object.freeze([
      'amulet_of_the_viper', // 뱀의 아뮬렛
      'staff_of_kings', // 왕의 지팡이
    ]),
  }),
  Object.freeze({
    id: 'khalims_flail',
    act: 3,
    name: '칼림의 도리깨',
    parts: Object.freeze([
      'khalims_flail_part', // 칼림의 도리깨(몸체)
      'khalims_eye', // 칼림의 눈
      'khalims_brain', // 칼림의 뇌
      'khalims_heart', // 칼림의 심장
    ]),
  }),
]);

// K 모듈 담당이라 M에서는 지급·조합하지 않는 유물 (DOT 조건)
export const EXCLUDED_RELIC_IDS = Object.freeze([
  'hellfire_torch', // 지옥불 횃불
  'hellfire_relic', // 지옥불 유물
]);

const WAYPOINT_BY_ID = new Map(WAYPOINTS.map((w) => [w.id, w]));
const BOSS_BY_ID = new Map(ACT_BOSSES.map((b) => [b.id, b]));
const ACT_BY_NUMBER = new Map(ACTS.map((a) => [a.act, a]));
const RECIPE_BY_ID = new Map(RELIC_RECIPES.map((r) => [r.id, r]));
const EXCLUDED_RELIC_SET = new Set(EXCLUDED_RELIC_IDS);
const POLLUTED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,63}$/;
const LEDGER_TYPES = new Set([
  'unlock_waypoint', 'unlock_basis', 'travel', 'assemble_relic', 'boss_defeat',
]);

// 퀘스트·전투가 발급하는 해금 근거 기록의 종류. 보스 근거는
// boss_defeat 원장의 recordId를 그대로 쓰므로 여기 포함하지 않는다.
export const UNLOCK_BASIS_KINDS = Object.freeze(['quest', 'battle']);
const UNLOCK_BASIS_KIND_SET = new Set(UNLOCK_BASIS_KINDS);

export function getWaypoint(waypointId) {
  return (typeof waypointId === 'string' && WAYPOINT_BY_ID.get(waypointId)) || null;
}

export function getActBoss(bossId) {
  return (typeof bossId === 'string' && BOSS_BY_ID.get(bossId)) || null;
}

export function getRelicRecipe(relicId) {
  return (typeof relicId === 'string' && RECIPE_BY_ID.get(relicId)) || null;
}

export function isExcludedRelic(relicId) {
  return typeof relicId === 'string' && EXCLUDED_RELIC_SET.has(relicId);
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

function isCount(v) {
  return Number.isSafeInteger(v) && v >= 0;
}

function isValidId(v) {
  return typeof v === 'string' && ID_PATTERN.test(v);
}

function isValidSilver(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

// 화면 표기 전용: 정수 은화 문자열. 실제 잔액에는 적용하지 않는다.
// 잔액보다 많이 보이지 않도록 내림(floor) 표기, 비정상 입력은 null.
export function formatSilverDisplay(silver) {
  if (!isValidSilver(silver)) return null;
  return String(Math.floor(silver));
}

// 소수 정확 차감 (#125/#128과 동일): 20.1 - 20 = 0.1.
// 두 수의 십진 표기를 BigInt로 맞춰 빼므로 부동소수 잡음이 남지 않고
// 잔액의 소수 자릿수가 그대로 보존된다(센트 반올림 없음).
function parseDecimal(v) {
  const m = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(v));
  if (!m) return null;
  let digits = (m[2] + (m[3] || '')).replace(/^0+(?=\d)/, '');
  let scale = (m[3] || '').length - (m[4] ? Number(m[4]) : 0);
  if (scale < 0) { digits += '0'.repeat(-scale); scale = 0; }
  const n = BigInt(digits);
  return { value: m[1] === '-' ? -n : n, scale };
}

function subtractSilver(balance, cost) {
  const a = parseDecimal(balance); const b = parseDecimal(cost);
  if (!a || !b) return balance - cost;
  const scale = Math.max(a.scale, b.scale);
  const diff = a.value * 10n ** BigInt(scale - a.scale)
    - b.value * 10n ** BigInt(scale - b.scale);
  const neg = diff < 0n;
  let digits = (neg ? -diff : diff).toString().padStart(scale + 1, '0');
  if (scale > 0) digits = `${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
  return Number(`${neg ? '-' : ''}${digits}`);
}

// ---------- state 검증·정규화 ----------
// 유효하면 알려진 필드만으로 재구성한 복제본, 오염/불일치면 null.
// 원장 교차 검증: 해금 플래그·현재 위치·조합 완료·보스 격파는 원장과
// 반드시 일치해야 하므로, 원장만 지운 저장본으로는 재해금 비용 회피나
// 부품·이동 비용 중복 차감/중복 지급을 만들 수 없다. 원장은 시간 순으로
// 재생(replay)하며 각 시점의 액트 잠금·해금 상태까지 검사한다.

const STATE_KEYS = new Set([
  'version', 'silver', 'inventory', 'currentWaypointId',
  'unlockedWaypoints', 'assembledRelics', 'defeatedBosses', 'ledger',
]);
const LEDGER_KEYS = new Set([
  'seq', 'type', 'waypointId', 'basisId', 'basisKind', 'moveId', 'cost',
  'relicId', 'assemblyId', 'bossId', 'recordId',
]);

function actEnterableWith(act, defeatedSet) {
  const def = ACT_BY_NUMBER.get(act);
  if (!def) return false;
  return def.requiredBossId === null || defeatedSet.has(def.requiredBossId);
}

function normalizeIdList(value, knownMap, maxLength) {
  if (!Array.isArray(value) || value.length > maxLength) return null;
  const seen = new Set();
  for (const id of value) {
    if (typeof id !== 'string' || !knownMap.has(id) || seen.has(id)) return null;
    seen.add(id);
  }
  return seen;
}

// 해금 근거 연결 판정: basisId가 이 웨이포인트와 실제로 관련 있는가.
// - 퀘스트·전투 근거: unlock_basis 원장에 같은 웨이포인트로 등록된 기록
// - 보스 근거: 해금비 0인 액트 마을에 한해, 직전 액트 보스의 격파 기록
// basisById: basisId -> waypointId, bossRecordById: recordId -> bossId
function isRelatedBasis(wp, basisId, basisById, bossRecordById) {
  if (basisById.get(basisId) === wp.id) return true;
  if (wp.unlockCost !== 0) return false;
  const requiredBossId = ACT_BY_NUMBER.get(wp.act)?.requiredBossId;
  return requiredBossId !== null && requiredBossId !== undefined
    && bossRecordById.get(basisId) === requiredBossId;
}

export function normalizeActWaypointState(state) {
  if (!isPlainObject(state) || !hasOnlyKeys(state, STATE_KEYS)) return null;
  if (state.version !== ACT_WAYPOINT_STATE_VERSION) return null;
  // 소수 은화 보존: 유한한 0 이상 숫자만, 값은 그대로 복사한다.
  if (!isValidSilver(state.silver)) return null;

  if (!isPlainObject(state.inventory)) return null;
  const inventory = {};
  for (const [id, count] of Object.entries(state.inventory)) {
    if (!isValidId(id) || !isCount(count)) return null;
    inventory[id] = count;
  }

  if (!WAYPOINT_BY_ID.has(state.currentWaypointId)) return null;
  const unlockedSet = normalizeIdList(
    state.unlockedWaypoints, WAYPOINT_BY_ID, WAYPOINTS.length,
  );
  const assembledSet = normalizeIdList(
    state.assembledRelics, RECIPE_BY_ID, RELIC_RECIPES.length,
  );
  const defeatedSet = normalizeIdList(
    state.defeatedBosses, BOSS_BY_ID, ACT_BOSSES.length,
  );
  if (!unlockedSet || !assembledSet || !defeatedSet) return null;
  // 시작 웨이포인트는 항상 해금 상태이고, 현재 위치는 해금된 곳이어야 한다.
  if (!unlockedSet.has(INITIAL_WAYPOINT_ID)) return null;
  if (!unlockedSet.has(state.currentWaypointId)) return null;
  // 조합 완료 유물은 인벤토리에 정확히 1개, 미조합 유물은 0개여야 한다.
  // (지옥불 유물은 K 모듈 소관이라 여기서 검사하지 않는다.)
  for (const recipe of RELIC_RECIPES) {
    const expected = assembledSet.has(recipe.id) ? 1 : 0;
    if ((inventory[recipe.id] ?? 0) !== expected) return null;
  }

  if (!Array.isArray(state.ledger) || state.ledger.length > 100000) return null;
  const ledger = [];
  const replayUnlocked = new Set();
  const replayAssembled = new Set();
  const replayDefeated = new Set();
  const moveIds = new Set();
  const assemblyIds = new Set();
  const recordIds = new Set();
  const basisById = new Map(); // basisId -> waypointId (unlock_basis 원장)
  const bossRecordById = new Map(); // recordId -> bossId (boss_defeat 원장)
  let replayCurrent = INITIAL_WAYPOINT_ID;
  for (let i = 0; i < state.ledger.length; i += 1) {
    const e = state.ledger[i];
    if (!isPlainObject(e) || !hasOnlyKeys(e, LEDGER_KEYS)) return null;
    if (e.seq !== i + 1 || !LEDGER_TYPES.has(e.type)) return null;
    const entry = { seq: e.seq, type: e.type };

    if (e.type === 'unlock_waypoint') {
      const wp = WAYPOINT_BY_ID.get(e.waypointId);
      if (!wp || replayUnlocked.has(wp.id)) return null;
      // 해금 비용은 데이터 정의값과 정확히 일치해야 한다(위조 거부).
      if (e.cost !== wp.unlockCost) return null;
      if (e.moveId !== undefined || e.relicId !== undefined
        || e.assemblyId !== undefined || e.bossId !== undefined
        || e.recordId !== undefined || e.basisKind !== undefined) return null;
      // 해금 시점에 해당 액트가 잠겨 있었으면 위조로 본다.
      // (시작 웨이포인트는 1막이라 항상 통과한다.)
      if (!actEnterableWith(wp.act, replayDefeated)) return null;
      // 해금 근거 필수: 시작 웨이포인트는 'start', 그 외는 해금 시점
      // 이전에 등록된 관련 퀘스트·전투 기록 또는 직전 보스 격파 기록만
      // 인정한다. 생략·무관한 basisId가 적힌 저장본은 위조로 거부한다.
      if (wp.id === INITIAL_WAYPOINT_ID) {
        if (e.basisId !== 'start') return null;
      } else if (!isValidId(e.basisId)
        || !isRelatedBasis(wp, e.basisId, basisById, bossRecordById)) {
        return null;
      }
      entry.waypointId = wp.id;
      entry.basisId = e.basisId;
      entry.cost = e.cost;
      replayUnlocked.add(wp.id);
    } else if (e.type === 'unlock_basis') {
      const wp = WAYPOINT_BY_ID.get(e.waypointId);
      if (!wp || wp.id === INITIAL_WAYPOINT_ID) return null;
      if (!isValidId(e.basisId) || basisById.has(e.basisId)
        || bossRecordById.has(e.basisId)) return null;
      if (!UNLOCK_BASIS_KIND_SET.has(e.basisKind)) return null;
      if (e.moveId !== undefined || e.cost !== undefined
        || e.relicId !== undefined || e.assemblyId !== undefined
        || e.bossId !== undefined || e.recordId !== undefined) return null;
      // 등록 시점에 액트가 열려 있고 아직 미해금이었어야 한다.
      if (!actEnterableWith(wp.act, replayDefeated)) return null;
      if (replayUnlocked.has(wp.id)) return null;
      entry.waypointId = wp.id;
      entry.basisId = e.basisId;
      entry.basisKind = e.basisKind;
      basisById.set(e.basisId, wp.id);
    } else if (e.type === 'travel') {
      const wp = WAYPOINT_BY_ID.get(e.waypointId);
      if (!wp || !isValidId(e.moveId) || moveIds.has(e.moveId)) return null;
      // 이동 비용은 기본 비용 이상인 유한한 0 이상 숫자만 허용한다.
      if (!isValidSilver(e.cost) || e.cost < wp.travelCost) return null;
      if (e.basisId !== undefined || e.basisKind !== undefined
        || e.relicId !== undefined || e.assemblyId !== undefined
        || e.bossId !== undefined || e.recordId !== undefined) return null;
      // 이동 시점에 해금돼 있고 액트가 열려 있었어야 한다.
      if (!replayUnlocked.has(wp.id)) return null;
      if (!actEnterableWith(wp.act, replayDefeated)) return null;
      entry.waypointId = wp.id;
      entry.moveId = e.moveId;
      entry.cost = e.cost;
      moveIds.add(e.moveId);
      replayCurrent = wp.id;
    } else if (e.type === 'assemble_relic') {
      const recipe = RECIPE_BY_ID.get(e.relicId);
      if (!recipe || replayAssembled.has(recipe.id)) return null;
      if (!isValidId(e.assemblyId) || assemblyIds.has(e.assemblyId)) return null;
      if (e.waypointId !== undefined || e.basisId !== undefined
        || e.basisKind !== undefined || e.moveId !== undefined
        || e.cost !== undefined || e.bossId !== undefined
        || e.recordId !== undefined) return null;
      entry.relicId = recipe.id;
      entry.assemblyId = e.assemblyId;
      assemblyIds.add(e.assemblyId);
      replayAssembled.add(recipe.id);
    } else { // boss_defeat
      const boss = BOSS_BY_ID.get(e.bossId);
      if (!boss || replayDefeated.has(boss.id)) return null;
      if (!isValidId(e.recordId) || recordIds.has(e.recordId)
        || basisById.has(e.recordId)) return null;
      if (e.waypointId !== undefined || e.basisId !== undefined
        || e.basisKind !== undefined || e.moveId !== undefined
        || e.cost !== undefined || e.relicId !== undefined
        || e.assemblyId !== undefined) return null;
      // 격파 시점에 해당 액트에 진입 가능했어야 한다.
      if (!actEnterableWith(boss.act, replayDefeated)) return null;
      entry.bossId = boss.id;
      entry.recordId = e.recordId;
      recordIds.add(e.recordId);
      bossRecordById.set(e.recordId, boss.id);
      replayDefeated.add(boss.id);
    }
    ledger.push(entry);
  }

  // 교차 검증: 플래그/현재 위치 ↔ 원장 재생 결과
  const sameSet = (a, b) => a.size === b.size && [...a].every((id) => b.has(id));
  if (!sameSet(unlockedSet, replayUnlocked)) return null;
  if (!sameSet(assembledSet, replayAssembled)) return null;
  if (!sameSet(defeatedSet, replayDefeated)) return null;
  if (state.currentWaypointId !== replayCurrent) return null;

  // 목록 순서는 원장 기록 순으로 정규화한다(저장·재로드 동등성).
  const inLedgerOrder = (type, key) => ledger
    .filter((e) => e.type === type).map((e) => e[key]);
  return {
    version: ACT_WAYPOINT_STATE_VERSION,
    silver: state.silver,
    inventory,
    currentWaypointId: state.currentWaypointId,
    unlockedWaypoints: inLedgerOrder('unlock_waypoint', 'waypointId'),
    assembledRelics: inLedgerOrder('assemble_relic', 'relicId'),
    defeatedBosses: inLedgerOrder('boss_defeat', 'bossId'),
    ledger,
  };
}

export function createActWaypointState(init) {
  const base = {
    version: ACT_WAYPOINT_STATE_VERSION,
    silver: 0,
    inventory: {},
    currentWaypointId: INITIAL_WAYPOINT_ID,
    unlockedWaypoints: [INITIAL_WAYPOINT_ID],
    assembledRelics: [],
    defeatedBosses: [],
    ledger: [{
      seq: 1,
      type: 'unlock_waypoint',
      waypointId: INITIAL_WAYPOINT_ID,
      basisId: 'start',
      cost: 0,
    }],
  };
  if (init === undefined) return base;
  if (!isPlainObject(init) || !hasOnlyKeys(init, new Set(['silver', 'inventory']))) return null;
  if (init.silver !== undefined) base.silver = init.silver;
  if (init.inventory !== undefined) base.inventory = init.inventory;
  return normalizeActWaypointState(base);
}

// JSON 저장·재로드: 재로드 시 전체 교차 검증을 다시 통과해야 한다.
export function serializeActWaypointState(state) {
  const clean = normalizeActWaypointState(state);
  return clean ? JSON.stringify(clean) : null;
}

export function deserializeActWaypointState(json) {
  if (typeof json !== 'string') return null;
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  return normalizeActWaypointState(parsed);
}

// ---------- 조회 헬퍼 (순수 함수, 오염 입력은 false/null) ----------

export function isActUnlocked(state, act) {
  const clean = normalizeActWaypointState(state);
  if (!clean || !ACT_BY_NUMBER.has(act)) return null;
  return actEnterableWith(act, new Set(clean.defeatedBosses));
}

export function isWaypointUnlocked(state, waypointId) {
  const clean = normalizeActWaypointState(state);
  return !!clean && clean.unlockedWaypoints.includes(waypointId);
}

export function isBossDefeated(state, bossId) {
  const clean = normalizeActWaypointState(state);
  return !!clean && clean.defeatedBosses.includes(bossId);
}

export function isRelicAssembled(state, relicId) {
  const clean = normalizeActWaypointState(state);
  return !!clean && clean.assembledRelics.includes(relicId);
}

// 액트별 진행 요약 (지도 UI용). 오염 입력이면 null.
export function getActProgress(state) {
  const clean = normalizeActWaypointState(state);
  if (!clean) return null;
  const defeated = new Set(clean.defeatedBosses);
  return ACTS.map((def) => ({
    act: def.act,
    name: def.name,
    unlocked: actEnterableWith(def.act, defeated),
    bossId: def.bossId,
    bossDefeated: defeated.has(def.bossId),
    waypoints: WAYPOINTS.filter((w) => w.act === def.act).map((w) => ({
      waypointId: w.id,
      name: w.name,
      unlocked: clean.unlockedWaypoints.includes(w.id),
      current: clean.currentWaypointId === w.id,
      unlockCost: w.unlockCost,
      travelCost: w.travelCost,
    })),
  }));
}

// ---------- 단일 진입 판정 (핀 클릭 #126 과 이동 공용) ----------

// options.cost: 동적 이동 비용. 기본 비용 이상인 유한한 0 이상 숫자만
// 허용하고, NaN·음수·기본 비용 미만은 invalid_cost로 거부한다.
// 반환: { ok, reason, waypointId, act, cost } — cost는 판정에 쓴 실제
// 이동 비용(거부 시에도 표시용으로 돌려주되 차감은 일어나지 않는다).
export function canEnter(state, waypointId, options) {
  const clean = normalizeActWaypointState(state);
  if (!clean) {
    return {
      ok: false, reason: 'invalid_state', waypointId: waypointId ?? null, act: null, cost: null,
    };
  }
  return judgeEntry(clean, waypointId, options);
}

function judgeEntry(clean, waypointId, options) {
  const wp = getWaypoint(waypointId);
  if (!wp) {
    return {
      ok: false, reason: 'unknown_waypoint', waypointId: waypointId ?? null, act: null, cost: null,
    };
  }
  if (options !== undefined
    && (!isPlainObject(options) || !hasOnlyKeys(options, new Set(['moveId', 'cost'])))) {
    return {
      ok: false, reason: 'invalid_options', waypointId: wp.id, act: wp.act, cost: null,
    };
  }
  if (options?.moveId !== undefined && !isValidId(options.moveId)) {
    return {
      ok: false, reason: 'invalid_move_id', waypointId: wp.id, act: wp.act, cost: null,
    };
  }
  const cost = options?.cost === undefined ? wp.travelCost : options.cost;
  if (!isValidSilver(cost) || cost < wp.travelCost) {
    return {
      ok: false, reason: 'invalid_cost', waypointId: wp.id, act: wp.act, cost: null,
    };
  }
  const base = { waypointId: wp.id, act: wp.act, cost };
  if (!actEnterableWith(wp.act, new Set(clean.defeatedBosses))) {
    return { ok: false, reason: 'act_locked', ...base };
  }
  if (!clean.unlockedWaypoints.includes(wp.id)) {
    return { ok: false, reason: 'waypoint_locked', ...base };
  }
  if (clean.currentWaypointId === wp.id) {
    return { ok: false, reason: 'already_there', ...base };
  }
  if (clean.silver < cost) {
    return { ok: false, reason: 'insufficient_silver', ...base };
  }
  return { ok: true, reason: null, ...base };
}

// ---------- 해금 근거 등록 (퀘스트·전투 기록) ----------

// 퀘스트·전투가 발급한 기록을 특정 웨이포인트의 해금 근거로 원장에
// 등록한다. 등록되지 않은 basisId 문자열만으로는 해금할 수 없으므로,
// 무관한 퀘스트 id를 지어내거나 생략하는 우회가 막힌다. 보스 근거는
// recordBossDefeat()의 recordId를 그대로 쓰며 여기서 등록하지 않는다.
// 같은 기록 재전송은 무영향 중복, 다른 웨이포인트·종류로 재사용하면
// basis_id_conflict로 거부한다. 잠긴 액트·이미 해금된 곳의 근거 등록도
// 거부한다(원장 재생 규칙과 동일).
export function recordUnlockBasis(state, waypointId, options) {
  const clean = normalizeActWaypointState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', state };
  const wp = getWaypoint(waypointId);
  if (!wp) return { ok: false, reason: 'unknown_waypoint', state: clean };
  if (options !== undefined
    && (!isPlainObject(options)
      || !hasOnlyKeys(options, new Set(['basisId', 'kind'])))) {
    return { ok: false, reason: 'invalid_options', state: clean };
  }
  const basisId = options?.basisId;
  if (basisId === undefined) return { ok: false, reason: 'missing_basis', state: clean };
  if (!isValidId(basisId)) return { ok: false, reason: 'invalid_basis_id', state: clean };
  const kind = options?.kind;
  if (!UNLOCK_BASIS_KIND_SET.has(kind)) {
    return { ok: false, reason: 'invalid_basis_kind', state: clean };
  }
  const prior = clean.ledger.find(
    (e) => e.type === 'unlock_basis' && e.basisId === basisId,
  );
  if (prior) {
    if (prior.waypointId !== wp.id || prior.basisKind !== kind) {
      return { ok: false, reason: 'basis_id_conflict', state: clean };
    }
    return {
      ok: true, reason: null, duplicate: true,
      waypointId: wp.id, basisId, kind, state: clean,
    };
  }
  if (clean.ledger.some(
    (e) => e.type === 'boss_defeat' && e.recordId === basisId,
  )) {
    return { ok: false, reason: 'basis_id_conflict', state: clean };
  }
  if (wp.id === INITIAL_WAYPOINT_ID
    || clean.unlockedWaypoints.includes(wp.id)) {
    return { ok: false, reason: 'already_unlocked', state: clean };
  }
  if (!actEnterableWith(wp.act, new Set(clean.defeatedBosses))) {
    return { ok: false, reason: 'act_locked', state: clean };
  }
  clean.ledger.push({
    seq: clean.ledger.length + 1,
    type: 'unlock_basis',
    waypointId: wp.id,
    basisId,
    basisKind: kind,
  });
  const verified = normalizeActWaypointState(clean);
  if (!verified) {
    return { ok: false, reason: 'invalid_state', state: normalizeActWaypointState(state) };
  }
  return {
    ok: true, reason: null, duplicate: false,
    waypointId: wp.id, basisId, kind, state: verified,
  };
}

// ---------- 단일 해금 판정 (핀 표시와 실제 해금 공용) ----------

// 지도 핀의 해금 가능 표시(canUnlockWaypoint)와 실제 해금
// (unlockWaypoint)이 이 판정 하나를 공유하므로, 핀에서는 가능하다고
// 보이는데 해금은 거부되는(또는 그 반대) 어긋남이 없다. 근거(basisId)
// 검사도 여기 포함된다: 생략은 missing_basis, 형식 오류는
// invalid_basis_id, 등록되지 않았거나 다른 웨이포인트·다른 보스의
// 기록은 unrelated_basis로 거부한다.
function judgeUnlock(clean, waypointId, options) {
  const wp = getWaypoint(waypointId);
  if (!wp) {
    return {
      ok: false, reason: 'unknown_waypoint', waypointId: waypointId ?? null, act: null, cost: null,
    };
  }
  if (options !== undefined
    && (!isPlainObject(options) || !hasOnlyKeys(options, new Set(['basisId'])))) {
    return {
      ok: false, reason: 'invalid_options', waypointId: wp.id, act: wp.act, cost: null,
    };
  }
  const base = { waypointId: wp.id, act: wp.act, cost: wp.unlockCost };
  if (clean.unlockedWaypoints.includes(wp.id)) {
    return { ok: false, reason: 'already_unlocked', ...base };
  }
  if (!actEnterableWith(wp.act, new Set(clean.defeatedBosses))) {
    return { ok: false, reason: 'act_locked', ...base };
  }
  if (clean.silver < wp.unlockCost) {
    return { ok: false, reason: 'insufficient_silver', ...base };
  }
  const basisId = options?.basisId;
  if (basisId === undefined) return { ok: false, reason: 'missing_basis', ...base };
  if (!isValidId(basisId)) return { ok: false, reason: 'invalid_basis_id', ...base };
  const basisById = new Map(clean.ledger
    .filter((e) => e.type === 'unlock_basis')
    .map((e) => [e.basisId, e.waypointId]));
  const bossRecordById = new Map(clean.ledger
    .filter((e) => e.type === 'boss_defeat')
    .map((e) => [e.recordId, e.bossId]));
  if (!isRelatedBasis(wp, basisId, basisById, bossRecordById)) {
    return { ok: false, reason: 'unrelated_basis', ...base };
  }
  return { ok: true, reason: null, ...base, basisId };
}

// 해금 가능 판정 (지도 핀 표시용). options.basisId까지 실제 해금과
// 같은 judgeUnlock() 판정을 거친다.
export function canUnlockWaypoint(state, waypointId, options) {
  const clean = normalizeActWaypointState(state);
  if (!clean) {
    return {
      ok: false, reason: 'invalid_state', waypointId: waypointId ?? null, act: null, cost: null,
    };
  }
  return judgeUnlock(clean, waypointId, options);
}

// ---------- 웨이포인트 해금 (비용 차감+플래그+원장 원자적) ----------

// options.basisId: 필수 해금 근거. 퀘스트·전투 기록은
// recordUnlockBasis()로 이 웨이포인트에 등록된 기록, 액트 마을은 직전
// 액트 보스 격파 recordId여야 한다. 생략·무관한 근거는 무차감 거부하고
// 근거를 소모하지 않으므로, 올바른 근거로 다시 시도하면 1회만 차감된다.
// 재해금은 already_unlocked로 무차감 거부한다(비용 중복 차감 없음).
export function unlockWaypoint(state, waypointId, options) {
  const clean = normalizeActWaypointState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', state };
  const verdict = judgeUnlock(clean, waypointId, options);
  if (!verdict.ok) return { ok: false, reason: verdict.reason, state: clean };
  const wp = getWaypoint(waypointId);

  // 여기서부터 한 번에: 비용 십진 차감(20.1-20=0.1) + 플래그 + 원장.
  clean.silver = subtractSilver(clean.silver, wp.unlockCost);
  clean.unlockedWaypoints.push(wp.id);
  clean.ledger.push({
    seq: clean.ledger.length + 1,
    type: 'unlock_waypoint',
    waypointId: wp.id,
    basisId: verdict.basisId,
    cost: wp.unlockCost,
  });
  const verified = normalizeActWaypointState(clean);
  if (!verified) return { ok: false, reason: 'invalid_state', state: normalizeActWaypointState(state) };
  return {
    ok: true, reason: null, waypointId: wp.id, charged: wp.unlockCost, state: verified,
  };
}

// ---------- 웨이포인트 이동 (canEnter 판정 + 차감 + 원장 원자적) ----------

// options.moveId: 이동 이벤트 고유 id. 같은 moveId 재전송(재접속 포함)은
// 무차감 중복으로 처리하고, 다른 목적지에 재사용하면 거부한다.
// 거부(잠긴 핀 등)는 moveId를 소모하지 않는다. 생략하면 기존 원장 ID와
// 충돌하지 않는 결정론 자동 ID를 생성한다.
// options.cost: canEnter와 같은 규칙(기본 비용 이상만 허용).
export function travelToWaypoint(state, waypointId, options) {
  const clean = normalizeActWaypointState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', state };
  const wp = getWaypoint(waypointId);
  if (!wp) return { ok: false, reason: 'unknown_waypoint', state: clean };
  if (options !== undefined
    && (!isPlainObject(options) || !hasOnlyKeys(options, new Set(['moveId', 'cost'])))) {
    return { ok: false, reason: 'invalid_options', state: clean };
  }
  const givenMoveId = options?.moveId;
  if (givenMoveId !== undefined && !isValidId(givenMoveId)) {
    return { ok: false, reason: 'invalid_move_id', state: clean };
  }

  // 멱등성 먼저: 이미 기록된 이동의 재전송은 현재 잔액·위치와 무관하게
  // 무차감으로 답한다(같은 목적지·같은 비용일 때만).
  if (givenMoveId !== undefined) {
    const prior = clean.ledger.find((e) => e.type === 'travel' && e.moveId === givenMoveId);
    if (prior) {
      if (prior.waypointId !== wp.id
        || (options.cost !== undefined && options.cost !== prior.cost)) {
        return { ok: false, reason: 'move_id_conflict', state: clean };
      }
      return {
        ok: true, reason: null, duplicate: true, charged: 0,
        moveId: givenMoveId, waypointId: wp.id, state: clean,
      };
    }
  }

  // 핀 클릭과 같은 단일 진입 판정을 거친다. 거부 시 차감 0, moveId 미소모.
  const verdict = judgeEntry(clean, wp.id, options);
  if (!verdict.ok) return { ok: false, reason: verdict.reason, state: clean };

  const moveId = givenMoveId ?? nextAutoId(clean, 'travel', 'moveId', 'move');
  // 여기서부터 한 번에: 비용 십진 차감(20.1-20=0.1) + 위치 + 원장.
  clean.silver = subtractSilver(clean.silver, verdict.cost);
  clean.currentWaypointId = wp.id;
  clean.ledger.push({
    seq: clean.ledger.length + 1,
    type: 'travel',
    waypointId: wp.id,
    moveId,
    cost: verdict.cost,
  });
  const verified = normalizeActWaypointState(clean);
  if (!verified) return { ok: false, reason: 'move_id_conflict', state: normalizeActWaypointState(state) };
  return {
    ok: true, reason: null, duplicate: false, charged: verdict.cost,
    moveId, waypointId: wp.id, state: verified,
  };
}

// 자동 ID: 원장 건수+1에서 시작하되, 명시 ID가 점유한 후보는 건너뛴다.
function nextAutoId(clean, type, key, prefix) {
  const used = new Set(
    clean.ledger.filter((e) => e.type === type).map((e) => e[key]),
  );
  let n = used.size + 1;
  let candidate = `${prefix}:${n}`;
  while (used.has(candidate)) {
    n += 1;
    candidate = `${prefix}:${n}`;
  }
  return candidate;
}

// ---------- 액트 핵심 유물 부품 수집·조합 ----------

function validateParts(parts, requiredIds) {
  if (parts === undefined) return [...requiredIds];
  if (!Array.isArray(parts) || parts.length !== requiredIds.length) return null;
  const seen = new Set();
  for (const id of parts) {
    // 중복 부품·중복 id·미지 id·비문자열은 무차감 거부
    if (typeof id !== 'string' || seen.has(id) || !requiredIds.includes(id)) return null;
    seen.add(id);
  }
  return [...parts];
}

// options.parts: 제출 부품 id 목록(순서 무관, 생략 시 레시피 전체).
// options.assemblyId: 조합 이벤트 고유 id. 같은 assemblyId 재전송은
// 저장·재로드 후에도 부품 무차감 중복으로 처리한다. 다른 assemblyId로
// 이미 조합 완료된 유물을 다시 조합하면 무차감 거부한다.
// 지옥불 횃불/유물은 K 모듈 담당이라 여기서 지급하지 않는다.
export function assembleRelic(state, relicId, options) {
  const clean = normalizeActWaypointState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', state };
  if (isExcludedRelic(relicId)) {
    return { ok: false, reason: 'excluded_relic', state: clean };
  }
  const recipe = getRelicRecipe(relicId);
  if (!recipe) return { ok: false, reason: 'unknown_relic', state: clean };
  if (options !== undefined
    && (!isPlainObject(options)
      || !hasOnlyKeys(options, new Set(['parts', 'assemblyId'])))) {
    return { ok: false, reason: 'invalid_options', state: clean };
  }
  const givenAssemblyId = options?.assemblyId;
  if (givenAssemblyId !== undefined && !isValidId(givenAssemblyId)) {
    return { ok: false, reason: 'invalid_assembly_id', state: clean };
  }

  if (givenAssemblyId !== undefined) {
    const prior = clean.ledger.find(
      (e) => e.type === 'assemble_relic' && e.assemblyId === givenAssemblyId,
    );
    if (prior) {
      if (prior.relicId !== recipe.id) {
        return { ok: false, reason: 'assembly_id_conflict', state: clean };
      }
      return {
        ok: true, reason: null, duplicate: true, consumed: [],
        relicId: recipe.id, assemblyId: givenAssemblyId, state: clean,
      };
    }
  }
  if (clean.assembledRelics.includes(recipe.id)) {
    return { ok: false, reason: 'already_assembled', state: clean };
  }
  const parts = validateParts(options?.parts, recipe.parts);
  if (!parts) return { ok: false, reason: 'invalid_parts', state: clean };
  const missing = parts.filter((id) => (clean.inventory[id] ?? 0) < 1);
  if (missing.length > 0) {
    return {
      ok: false, reason: 'missing_parts', missing, state: clean,
    };
  }

  const assemblyId = givenAssemblyId ?? `assemble:${recipe.id}`;
  if (clean.ledger.some(
    (e) => e.type === 'assemble_relic' && e.assemblyId === assemblyId,
  )) {
    return { ok: false, reason: 'assembly_id_conflict', state: clean };
  }
  // 여기서부터 한 번에: 부품 각 1개 차감 + 완성품 지급 + 플래그 + 원장.
  for (const id of parts) clean.inventory[id] -= 1;
  clean.inventory[recipe.id] = 1;
  clean.assembledRelics.push(recipe.id);
  clean.ledger.push({
    seq: clean.ledger.length + 1,
    type: 'assemble_relic',
    relicId: recipe.id,
    assemblyId,
  });
  const verified = normalizeActWaypointState(clean);
  if (!verified) return { ok: false, reason: 'assembly_id_conflict', state: normalizeActWaypointState(state) };
  return {
    ok: true, reason: null, duplicate: false, consumed: parts,
    relicId: recipe.id, assemblyId, state: verified,
  };
}

export function canAssembleRelic(state, relicId) {
  const clean = normalizeActWaypointState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', relicId: relicId ?? null };
  if (isExcludedRelic(relicId)) return { ok: false, reason: 'excluded_relic', relicId };
  const recipe = getRelicRecipe(relicId);
  if (!recipe) return { ok: false, reason: 'unknown_relic', relicId: relicId ?? null };
  if (clean.assembledRelics.includes(recipe.id)) {
    return { ok: false, reason: 'already_assembled', relicId: recipe.id };
  }
  const missing = recipe.parts.filter((id) => (clean.inventory[id] ?? 0) < 1);
  if (missing.length > 0) {
    return {
      ok: false, reason: 'missing_parts', missing, relicId: recipe.id,
    };
  }
  return { ok: true, reason: null, relicId: recipe.id };
}

// ---------- 액트 보스 격파 플래그 ----------

// options.recordId: #122 보스 기록 id. 해금 근거(basisId)로 연결할 수
// 있도록 원장에 기록한다. 보스별 1회만 기록하고, 중복 격파(같은/다른
// recordId 모두)는 무영향 중복으로 답한다. 다른 보스에 같은 recordId를
// 재사용하면 거부한다. 잠긴 액트의 보스는 격파 기록을 거부한다.
export function recordBossDefeat(state, bossId, options) {
  const clean = normalizeActWaypointState(state);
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
    return {
      ok: true, reason: null, duplicate: true, bossId: boss.id, state: clean,
    };
  }
  if (!actEnterableWith(boss.act, new Set(clean.defeatedBosses))) {
    return { ok: false, reason: 'act_locked', state: clean };
  }

  const recordId = givenRecordId ?? `boss:${boss.id}`;
  if (clean.ledger.some(
    (e) => e.type === 'boss_defeat' && e.recordId === recordId,
  )) {
    return { ok: false, reason: 'record_id_conflict', state: clean };
  }
  // 여기서부터 한 번에: 격파 플래그 + 원장 (같은 저장 단위).
  clean.defeatedBosses.push(boss.id);
  clean.ledger.push({
    seq: clean.ledger.length + 1,
    type: 'boss_defeat',
    bossId: boss.id,
    recordId,
  });
  const verified = normalizeActWaypointState(clean);
  if (!verified) return { ok: false, reason: 'record_id_conflict', state: normalizeActWaypointState(state) };
  return {
    ok: true, reason: null, duplicate: false, bossId: boss.id, recordId, state: verified,
  };
}
