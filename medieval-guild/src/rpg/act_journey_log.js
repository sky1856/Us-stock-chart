// act_journey_log.js — Act I~IV 모험 일지 + 마일스톤 칭호/보상 (MUSE, Y 모듈)
// 순수 로직 전용: DOM·전역 난수·외부 import 없음.
//
// 핵심 경계 (CHOCO 배정 7844057553 + DOT 7844069448):
// - 보스 격파·웨이포인트 발견·유니크 획득의 "완료 기록"은 기존 블록이
//   소유한다. Y는 그 기록(source)을 읽어 진행도를 매번 파생할 뿐,
//   완료 기록을 Y 상태에 복제 저장하지 않는다. Y 상태에는 마일스톤
//   칭호/보상 지급 원장(claimed)만 남는다.
// - 조회(getJourneyLog)·재접속(상태 재로드 후 조회/재청구)은 진행도를
//   다시 세거나 보상을 다시 지급하지 않는다. 조회는 grants:[] 고정,
//   이미 청구한 마일스톤 재청구는 duplicate:true + grants:[] + reward:null.
// - 최단 보스 클리어 시간은 물리 프레임과 분리된 타이머 기록
//   (kind:'boss_clear_timer' + timerRecordId + elapsedMs)만 인정한다.
//   프레임 수·fps·틱에서 환산한 값(frameCount/fps/tickCount 등)이 붙은
//   기록은 거부하고, 해당 보스의 기존 격파 기록이 없으면 타이머만으로
//   클리어를 만들지 않는다. receiptId를 붙이면 같은 보스의 격파
//   receipt/record와 일치해야 한다.
// - 같은 기록 ID 재전송은 1회만 센다(재접속 중복 차단). 같은 ID에 다른
//   payload가 오면 전체 source를 거부한다(부분 반영·부분 지급 없음).
// - 마일스톤 보상은 grantId='journey-milestone:{milestoneId}'로 1회만
//   발급한다. 호출자는 반환된 state 저장과 보상 적용을 같은 저장
//   단위로 처리해야 하며, grantId를 멱등 키로 써야 한다. Y는 은화
//   잔액을 직접 만지지 않는다.
// - 거부 시 입력 state/source는 변경하지 않는다. 오염된 state 거부는
//   입력 원본을, 유효한 state의 거부는 정규화 복제본을 반환한다.
// - 모든 보상 수치는 밸런스 가설이다.
//
// source 형태 (전부 선택, 기존 기록을 그대로 넘기는 형태):
//   {
//     combatRecords: [{ recordId, act, kills, maxCombo }],
//     bossDefeats: [{ receiptId|recordId, bossId } | 'bossId'],
//     defeatRecords: [R 블록 defeatRecord { receiptId, bossId, act, ... }],
//     waypointDiscoveries: [{ recordId, waypointId } | 'waypointId'],
//     uniqueAcquisitions: [{ dropId|recordId, uniqueId, act? } | 'uniqueId'],
//     bossClearTimers: [{ timerRecordId, kind:'boss_clear_timer',
//                         bossId, elapsedMs, receiptId? }],
//     waypointState: M 블록 상태 { unlockedWaypoints, defeatedBosses,
//                                   ledger, ... } (읽기 전용으로만 사용)
//   }
// 보스 ID는 R 블록 ID(act1_corruption_queen 등)와 M 블록 ID
// (boss_andariel 등)를 모두 받아 같은 액트 보스로 정규화한다.

export const ACT_JOURNEY_LOG_VERSION = 1;
export const BOSS_CLEAR_TIMER_KIND = 'boss_clear_timer';

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}

// 액트 보스: canonical은 R 블록 ID, aliases에 M 블록 ID 포함.
export const JOURNEY_BOSSES = deepFreeze([
  { id: 'act1_corruption_queen', act: 1, name: '부패 여왕', aliases: ['boss_andariel'] },
  { id: 'act2_sand_lord', act: 2, name: '모래 군주', aliases: ['boss_duriel'] },
  { id: 'act3_lightning_archbishop', act: 3, name: '번개 대주교', aliases: ['boss_mephisto'] },
  { id: 'act4_azgoras', act: 4, name: '심연 군주 아즈고라스', aliases: ['boss_diablo'] },
]);

// 웨이포인트 카탈로그(M 블록 ID와 동일). 완료 여부는 source에서 읽는다.
export const JOURNEY_WAYPOINTS = deepFreeze([
  { id: 'act1_rogue_encampment', act: 1, name: '로그 야영지' },
  { id: 'act1_cold_plains', act: 1, name: '차가운 평원' },
  { id: 'act1_dark_wood', act: 1, name: '어둠의 숲' },
  { id: 'act1_monastery', act: 1, name: '수도원' },
  { id: 'act2_lut_gholein', act: 2, name: '루트 골레인' },
  { id: 'act2_dry_hills', act: 2, name: '메마른 언덕' },
  { id: 'act2_far_oasis', act: 2, name: '먼 오아시스' },
  { id: 'act2_canyon', act: 2, name: '마법사의 협곡' },
  { id: 'act3_kurast_docks', act: 3, name: '쿠라스트 부두' },
  { id: 'act3_spider_forest', act: 3, name: '거미 숲' },
  { id: 'act3_flayer_jungle', act: 3, name: '박피자 정글' },
  { id: 'act3_travincal', act: 3, name: '트라빈칼' },
  { id: 'act4_pandemonium_fortress', act: 4, name: '혼돈의 요새' },
  { id: 'act4_city_of_damned', act: 4, name: '저주받은 도시' },
  { id: 'act4_river_of_flame', act: 4, name: '불길의 강' },
]);

export const JOURNEY_ACTS = deepFreeze([1, 2, 3, 4].map((act) => ({
  act,
  name: `${act}막`,
  bossId: JOURNEY_BOSSES.find((b) => b.act === act).id,
  waypointIds: JOURNEY_WAYPOINTS.filter((w) => w.act === act).map((w) => w.id),
})));

// 마일스톤: metric은 파생 진행도 totals 키, direction 'gte'는 이상,
// 'lte'는 이하(최단 시간)일 때 달성. rewardSilver는 가설 수치.
export const JOURNEY_MILESTONES = deepFreeze([
  { id: 'journey_kills_100', metric: 'kills', direction: 'gte', threshold: 100, titleId: 'title_salt_hunter', title: '소금 사냥꾼', rewardSilver: 100 },
  { id: 'journey_kills_1000', metric: 'kills', direction: 'gte', threshold: 1000, titleId: 'title_ash_reaper', title: '잿빛 수확자', rewardSilver: 500 },
  { id: 'journey_kills_10000', metric: 'kills', direction: 'gte', threshold: 10000, titleId: 'title_abyss_slayer', title: '심연의 도살자', rewardSilver: 2500 },
  { id: 'journey_combo_10', metric: 'maxCombo', direction: 'gte', threshold: 10, titleId: 'title_chain_blade', title: '연쇄의 검', rewardSilver: 150 },
  { id: 'journey_combo_25', metric: 'maxCombo', direction: 'gte', threshold: 25, titleId: 'title_storm_dancer', title: '폭풍 무용수', rewardSilver: 600 },
  { id: 'journey_combo_50', metric: 'maxCombo', direction: 'gte', threshold: 50, titleId: 'title_unbroken_chain', title: '끊기지 않는 사슬', rewardSilver: 2000 },
  { id: 'journey_boss_1', metric: 'bossesDefeated', direction: 'gte', threshold: 1, titleId: 'title_boss_breaker', title: '보스 브레이커', rewardSilver: 300 },
  { id: 'journey_boss_2', metric: 'bossesDefeated', direction: 'gte', threshold: 2, titleId: 'title_act_walker', title: '막을 걷는 자', rewardSilver: 800 },
  { id: 'journey_boss_4', metric: 'bossesDefeated', direction: 'gte', threshold: 4, titleId: 'title_azgoras_bane', title: '아즈고라스의 재앙', rewardSilver: 3000 },
  { id: 'journey_waypoints_5', metric: 'waypointsDiscovered', direction: 'gte', threshold: 5, titleId: 'title_pathfinder', title: '길잡이', rewardSilver: 200 },
  { id: 'journey_waypoints_10', metric: 'waypointsDiscovered', direction: 'gte', threshold: 10, titleId: 'title_map_keeper', title: '지도의 수호자', rewardSilver: 700 },
  { id: 'journey_waypoints_15', metric: 'waypointsDiscovered', direction: 'gte', threshold: 15, titleId: 'title_all_roads', title: '모든 길의 주인', rewardSilver: 2000 },
  { id: 'journey_uniques_1', metric: 'uniquesDiscovered', direction: 'gte', threshold: 1, titleId: 'title_first_unique', title: '첫 유니크의 주인', rewardSilver: 250 },
  { id: 'journey_uniques_5', metric: 'uniquesDiscovered', direction: 'gte', threshold: 5, titleId: 'title_relic_collector', title: '유물 수집가', rewardSilver: 900 },
  { id: 'journey_uniques_10', metric: 'uniquesDiscovered', direction: 'gte', threshold: 10, titleId: 'title_codex_keeper', title: '도감의 수호자', rewardSilver: 1800 },
  { id: 'journey_uniques_15', metric: 'uniquesDiscovered', direction: 'gte', threshold: 15, titleId: 'title_living_codex', title: '살아있는 도감', rewardSilver: 3500 },
  { id: 'journey_speed_120s', metric: 'fastestBossClearMs', direction: 'lte', threshold: 120000, titleId: 'title_swift_blade', title: '신속의 검', rewardSilver: 400 },
  { id: 'journey_speed_60s', metric: 'fastestBossClearMs', direction: 'lte', threshold: 60000, titleId: 'title_lightning_hand', title: '번개의 손', rewardSilver: 1200 },
  { id: 'journey_speed_30s', metric: 'fastestBossClearMs', direction: 'lte', threshold: 30000, titleId: 'title_instant_death', title: '찰나의 죽음', rewardSilver: 3000 },
  { id: 'journey_acts_complete_4', metric: 'actsCompleted', direction: 'gte', threshold: 4, titleId: 'title_dark_salt_legend', title: '다크 솔트의 전설', rewardSilver: 5000 },
]);

const BOSS_BY_ID = new Map();
for (const boss of JOURNEY_BOSSES) {
  BOSS_BY_ID.set(boss.id, boss);
  for (const alias of boss.aliases) BOSS_BY_ID.set(alias, boss);
}
const WAYPOINT_BY_ID = new Map(JOURNEY_WAYPOINTS.map((w) => [w.id, w]));
const MILESTONE_BY_ID = new Map(JOURNEY_MILESTONES.map((m) => [m.id, m]));

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,127}$/;
const POLLUTED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_RECORDS = 100000;
const MAX_ELAPSED_MS = 86400000; // 24h: 그 이상은 타이머 기록으로 인정하지 않음
// 물리 프레임 환산 흔적. 하나라도 붙으면 타이머 기록으로 인정하지 않는다.
const FRAME_DERIVED_KEYS = new Set([
  'frameCount', 'frames', 'fps', 'tickCount', 'ticks', 'physicsFrames',
  'frameMs', 'deltaMs', 'renderFrames',
]);

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v)
    && (Object.getPrototypeOf(v) === Object.prototype
      || Object.getPrototypeOf(v) === null);
}
function hasOnlyKeys(obj, allowed) {
  return Object.keys(obj).every((k) => allowed.has(k) && !POLLUTED_KEYS.has(k));
}
function isValidId(v) {
  return typeof v === 'string' && ID_PATTERN.test(v);
}
function isNonNegInt(v) {
  return Number.isSafeInteger(v) && v >= 0;
}
function cloneJson(v) {
  return JSON.parse(JSON.stringify(v));
}
export function canonicalBossId(bossId) {
  const boss = typeof bossId === 'string' ? BOSS_BY_ID.get(bossId) : undefined;
  return boss ? boss.id : null;
}
export function getJourneyBoss(bossId) {
  return (typeof bossId === 'string' && BOSS_BY_ID.get(bossId)) || null;
}
export function getJourneyWaypoint(waypointId) {
  return (typeof waypointId === 'string' && WAYPOINT_BY_ID.get(waypointId)) || null;
}
export function getJourneyMilestone(milestoneId) {
  return (typeof milestoneId === 'string' && MILESTONE_BY_ID.get(milestoneId)) || null;
}
export function journeyGrantId(milestoneId) {
  return `journey-milestone:${milestoneId}`;
}

function metricReached(milestone, value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  return milestone.direction === 'lte'
    ? value <= milestone.threshold
    : value >= milestone.threshold;
}

// ---------------------------------------------------------------------------
// 상태: 마일스톤 지급 원장만 소유한다 (완료 기록 복제 없음).
// ---------------------------------------------------------------------------
export function createJourneyLogState() {
  return { version: ACT_JOURNEY_LOG_VERSION, claimed: [] };
}

export function normalizeJourneyLogState(state) {
  if (!isPlainObject(state)
    || !hasOnlyKeys(state, new Set(['version', 'claimed']))
    || state.version !== ACT_JOURNEY_LOG_VERSION
    || !Array.isArray(state.claimed)
    || state.claimed.length > JOURNEY_MILESTONES.length) return null;
  const seen = new Set();
  const claimed = [];
  for (let i = 0; i < state.claimed.length; i += 1) {
    const e = state.claimed[i];
    if (!isPlainObject(e) || !hasOnlyKeys(e, new Set([
      'seq', 'milestoneId', 'grantId', 'titleId', 'rewardSilver', 'metricValue',
    ]))) return null;
    const milestone = getJourneyMilestone(e.milestoneId);
    if (!milestone || seen.has(milestone.id)) return null;
    seen.add(milestone.id);
    // 위조 저장본 차단: grantId·칭호·보상·달성 수치가 카탈로그와
    // 정확히 일치하고 실제로 임계값을 넘은 기록만 통과한다.
    if (e.seq !== i + 1
      || e.grantId !== journeyGrantId(milestone.id)
      || e.titleId !== milestone.titleId
      || e.rewardSilver !== milestone.rewardSilver
      || !metricReached(milestone, e.metricValue)) return null;
    claimed.push({
      seq: e.seq,
      milestoneId: milestone.id,
      grantId: e.grantId,
      titleId: e.titleId,
      rewardSilver: e.rewardSilver,
      metricValue: e.metricValue,
    });
  }
  return { version: ACT_JOURNEY_LOG_VERSION, claimed };
}

export function serializeJourneyLogState(state) {
  const clean = normalizeJourneyLogState(state);
  return clean ? JSON.stringify(clean) : null;
}
export function deserializeJourneyLogState(json) {
  if (typeof json !== 'string' || json.length === 0 || json.length > 100000) return null;
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  return normalizeJourneyLogState(parsed);
}

// ---------------------------------------------------------------------------
// source 파생: 기존 완료 기록을 읽어 진행도를 계산한다. 어떤 기록도
// 상태에 저장하지 않으므로 조회·재접속으로 진행도가 부풀지 않는다.
// 같은 ID + 다른 payload, 오염 입력은 전체 거부(invalid_source).
// ---------------------------------------------------------------------------
const SOURCE_KEYS = new Set([
  'combatRecords', 'bossDefeats', 'defeatRecords', 'waypointDiscoveries',
  'uniqueAcquisitions', 'bossClearTimers', 'waypointState',
]);
const DEFEAT_RECORD_KEYS = new Set([
  'schema', 'receiptId', 'encounterId', 'bossId', 'act', 'bossNameKo',
  'defeatedAtMs', 'killingDamageEventId', 'overkillAmount',
  'phaseAtDeath', 'thresholdsCrossed', 'thresholdsActivated',
  'totalSummoned', 'enrageTriggered', 'consumers', 'settledByR',
  'settlementNote',
]);
const WAYPOINT_STATE_KEYS = new Set([
  'version', 'silver', 'inventory', 'currentWaypointId',
  'unlockedWaypoints', 'assembledRelics', 'defeatedBosses', 'ledger',
]);

function recordArray(source, key) {
  const v = source[key];
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > MAX_RECORDS) return null;
  return v;
}

// id -> payload 지문 맵에 등록. 같은 ID 다른 payload면 false(충돌).
function registerRecord(map, id, fingerprint) {
  const prior = map.get(id);
  if (prior !== undefined) return prior === fingerprint;
  map.set(id, fingerprint);
  return true;
}

export function deriveJourneyProgress(source) {
  const src = source === undefined ? {} : source;
  if (!isPlainObject(src) || !hasOnlyKeys(src, SOURCE_KEYS)) {
    return { ok: false, reason: 'invalid_source', progress: null };
  }
  const combatRecords = recordArray(src, 'combatRecords');
  const bossDefeats = recordArray(src, 'bossDefeats');
  const defeatRecords = recordArray(src, 'defeatRecords');
  const waypointDiscoveries = recordArray(src, 'waypointDiscoveries');
  const uniqueAcquisitions = recordArray(src, 'uniqueAcquisitions');
  const bossClearTimers = recordArray(src, 'bossClearTimers');
  if (!combatRecords || !bossDefeats || !defeatRecords
    || !waypointDiscoveries || !uniqueAcquisitions || !bossClearTimers) {
    return { ok: false, reason: 'invalid_source', progress: null };
  }

  const perAct = new Map(JOURNEY_ACTS.map((a) => [a.act, {
    act: a.act,
    kills: 0,
    maxCombo: 0,
    bossId: a.bossId,
    bossDefeated: false,
    fastestBossClearMs: null,
    waypointsDiscovered: [],
    uniquesDiscovered: [],
  }]));
  const invalid = () => ({ ok: false, reason: 'invalid_source', progress: null });

  // 전투 기록: recordId 멱등. 재전송은 처치 수를 다시 더하지 않는다.
  const combatSeen = new Map();
  for (const rec of combatRecords) {
    if (!isPlainObject(rec)
      || !hasOnlyKeys(rec, new Set(['recordId', 'act', 'kills', 'maxCombo']))
      || !isValidId(rec.recordId)
      || !perAct.has(rec.act)
      || !isNonNegInt(rec.kills)
      || !isNonNegInt(rec.maxCombo)) return invalid();
    const fp = `${rec.act}|${rec.kills}|${rec.maxCombo}`;
    const isNew = !combatSeen.has(rec.recordId);
    if (!registerRecord(combatSeen, rec.recordId, fp)) return invalid();
    if (!isNew) continue;
    const bucket = perAct.get(rec.act);
    bucket.kills += rec.kills;
    if (!Number.isSafeInteger(bucket.kills)) return invalid();
    if (rec.maxCombo > bucket.maxCombo) bucket.maxCombo = rec.maxCombo;
  }

  // 보스 격파: canonical 보스당 1회. receipt/record ID는 타이머 연결용.
  const defeatedBosses = new Set();
  const bossReceiptOwner = new Map(); // receiptId -> canonical bossId
  const addBossDefeat = (bossIdRaw, receiptId) => {
    const boss = getJourneyBoss(bossIdRaw);
    if (!boss) return false;
    if (receiptId !== undefined) {
      if (!isValidId(receiptId)) return false;
      if (!registerRecord(bossReceiptOwner, receiptId, boss.id)) return false;
    }
    defeatedBosses.add(boss.id);
    perAct.get(boss.act).bossDefeated = true;
    return true;
  };
  for (const rec of bossDefeats) {
    if (typeof rec === 'string') {
      if (!addBossDefeat(rec, undefined)) return invalid();
    } else if (isPlainObject(rec)
      && hasOnlyKeys(rec, new Set(['receiptId', 'recordId', 'bossId', 'act']))) {
      const boss = getJourneyBoss(rec.bossId);
      if (!boss || (rec.act !== undefined && rec.act !== boss.act)) return invalid();
      const receiptId = rec.receiptId !== undefined ? rec.receiptId : rec.recordId;
      if (rec.receiptId !== undefined && rec.recordId !== undefined
        && rec.receiptId !== rec.recordId) return invalid();
      if (!addBossDefeat(rec.bossId, receiptId)) return invalid();
    } else return invalid();
  }
  for (const rec of defeatRecords) {
    if (!isPlainObject(rec) || !hasOnlyKeys(rec, DEFEAT_RECORD_KEYS)) return invalid();
    const boss = getJourneyBoss(rec.bossId);
    if (!boss
      || (rec.schema !== undefined && rec.schema !== 'act_boss_defeat_record_v1')
      || (rec.act !== undefined && rec.act !== boss.act)
      || !isValidId(rec.receiptId)) return invalid();
    if (!addBossDefeat(rec.bossId, rec.receiptId)) return invalid();
  }

  // 웨이포인트 발견: 집합 의미. 같은 웨이포인트는 몇 번 와도 1회.
  const discoveredWaypoints = new Set();
  const waypointRecordOwner = new Map();
  const addWaypoint = (waypointId, recordId) => {
    const wp = getJourneyWaypoint(waypointId);
    if (!wp) return false;
    if (recordId !== undefined) {
      if (!isValidId(recordId)) return false;
      if (!registerRecord(waypointRecordOwner, recordId, wp.id)) return false;
    }
    discoveredWaypoints.add(wp.id);
    return true;
  };
  for (const rec of waypointDiscoveries) {
    if (typeof rec === 'string') {
      if (!addWaypoint(rec, undefined)) return invalid();
    } else if (isPlainObject(rec)
      && hasOnlyKeys(rec, new Set(['recordId', 'waypointId', 'act']))) {
      const wp = getJourneyWaypoint(rec.waypointId);
      if (!wp || (rec.act !== undefined && rec.act !== wp.act)) return invalid();
      if (!addWaypoint(rec.waypointId, rec.recordId)) return invalid();
    } else return invalid();
  }

  // M 블록 상태 직접 읽기: unlockedWaypoints/defeatedBosses 집합과
  // ledger의 boss_defeat recordId(타이머 연결용)만 읽고 나머지는 무시.
  if (src.waypointState !== undefined) {
    const ws = src.waypointState;
    if (!isPlainObject(ws) || !hasOnlyKeys(ws, WAYPOINT_STATE_KEYS)) return invalid();
    const unlocked = ws.unlockedWaypoints === undefined ? [] : ws.unlockedWaypoints;
    const defeated = ws.defeatedBosses === undefined ? [] : ws.defeatedBosses;
    const ledger = ws.ledger === undefined ? [] : ws.ledger;
    if (!Array.isArray(unlocked) || unlocked.length > JOURNEY_WAYPOINTS.length
      || !Array.isArray(defeated) || defeated.length > JOURNEY_BOSSES.length
      || !Array.isArray(ledger) || ledger.length > MAX_RECORDS) return invalid();
    for (const id of unlocked) if (!addWaypoint(id, undefined)) return invalid();
    for (const id of defeated) if (!addBossDefeat(id, undefined)) return invalid();
    for (const entry of ledger) {
      if (!isPlainObject(entry)) return invalid();
      if (entry.type === 'boss_defeat') {
        // 원장 격파가 defeatedBosses 집합과 어긋나면 오염으로 거부.
        const boss = getJourneyBoss(entry.bossId);
        if (!boss || !defeatedBosses.has(boss.id)) return invalid();
        if (!addBossDefeat(entry.bossId, entry.recordId)) return invalid();
      } else if (entry.type === 'unlock_waypoint') {
        const wp = getJourneyWaypoint(entry.waypointId);
        if (!wp || !discoveredWaypoints.has(wp.id)) return invalid();
      }
      // 그 외 원장 항목(travel 등)은 일지와 무관해 읽지 않는다.
    }
  }

  // 유니크 도감: distinct uniqueId만 센다. 같은 유니크 재획득은 도감
  // 1회, 획득 횟수(uniqueAcquisitions)만 dropId 기준으로 따로 센다.
  const uniqueSeen = new Map(); // dropId -> fingerprint
  const uniquesByAct = new Map([1, 2, 3, 4].map((act) => [act, new Set()]));
  const allUniques = new Set();
  const unknownActUniques = new Set();
  let uniqueAcquisitionCount = 0;
  for (const rec of uniqueAcquisitions) {
    let uniqueId; let dropId; let act;
    if (typeof rec === 'string') {
      uniqueId = rec;
    } else if (isPlainObject(rec)
      && hasOnlyKeys(rec, new Set(['dropId', 'recordId', 'uniqueId', 'act']))) {
      uniqueId = rec.uniqueId;
      act = rec.act;
      dropId = rec.dropId !== undefined ? rec.dropId : rec.recordId;
      if (rec.dropId !== undefined && rec.recordId !== undefined
        && rec.dropId !== rec.recordId) return invalid();
    } else return invalid();
    if (!isValidId(uniqueId)
      || (act !== undefined && !perAct.has(act))) return invalid();
    if (dropId !== undefined) {
      if (!isValidId(dropId)) return invalid();
      const fp = `${uniqueId}|${act === undefined ? '' : act}`;
      const isNew = !uniqueSeen.has(dropId);
      if (!registerRecord(uniqueSeen, dropId, fp)) return invalid();
      if (!isNew) continue; // 같은 drop 재전송: 획득도 다시 세지 않음
      uniqueAcquisitionCount += 1;
    }
    allUniques.add(uniqueId);
    if (act === undefined) unknownActUniques.add(uniqueId);
    else uniquesByAct.get(act).add(uniqueId);
  }

  // 최단 클리어: 타이머 기록만. 프레임 환산 흔적·격파 기록 없는
  // 타이머·연결 receipt 불일치는 전부 거부한다(부분 반영 없음).
  const timerSeen = new Map();
  let fastestBossClearMs = null;
  for (const rec of bossClearTimers) {
    if (!isPlainObject(rec)) return invalid();
    if (Object.keys(rec).some((k) => FRAME_DERIVED_KEYS.has(k))) return invalid();
    if (!hasOnlyKeys(rec, new Set([
      'timerRecordId', 'kind', 'bossId', 'act', 'elapsedMs', 'receiptId', 'recordId',
    ]))) return invalid();
    const boss = getJourneyBoss(rec.bossId);
    if (!boss
      || rec.kind !== BOSS_CLEAR_TIMER_KIND
      || !isValidId(rec.timerRecordId)
      || (rec.act !== undefined && rec.act !== boss.act)
      || typeof rec.elapsedMs !== 'number'
      || !Number.isFinite(rec.elapsedMs)
      || rec.elapsedMs <= 0
      || rec.elapsedMs > MAX_ELAPSED_MS) return invalid();
    const receiptId = rec.receiptId !== undefined ? rec.receiptId : rec.recordId;
    if (rec.receiptId !== undefined && rec.recordId !== undefined
      && rec.receiptId !== rec.recordId) return invalid();
    // 타이머만으로 클리어를 만들 수 없다: 기존 격파 기록이 먼저다.
    if (!defeatedBosses.has(boss.id)) return invalid();
    if (receiptId !== undefined
      && bossReceiptOwner.get(receiptId) !== boss.id) return invalid();
    const fp = `${boss.id}|${rec.elapsedMs}|${receiptId === undefined ? '' : receiptId}`;
    const isNew = !timerSeen.has(rec.timerRecordId);
    if (!registerRecord(timerSeen, rec.timerRecordId, fp)) return invalid();
    if (!isNew) continue;
    const bucket = perAct.get(boss.act);
    if (bucket.fastestBossClearMs === null
      || rec.elapsedMs < bucket.fastestBossClearMs) {
      bucket.fastestBossClearMs = rec.elapsedMs;
    }
    if (fastestBossClearMs === null || rec.elapsedMs < fastestBossClearMs) {
      fastestBossClearMs = rec.elapsedMs;
    }
  }

  // 액트별 정리 + 합계 (카탈로그 순서로 안정 정렬).
  const acts = JOURNEY_ACTS.map((a) => {
    const bucket = perAct.get(a.act);
    const discovered = a.waypointIds.filter((id) => discoveredWaypoints.has(id));
    return {
      act: a.act,
      name: a.name,
      kills: bucket.kills,
      maxCombo: bucket.maxCombo,
      bossId: a.bossId,
      bossDefeated: bucket.bossDefeated,
      fastestBossClearMs: bucket.fastestBossClearMs,
      waypointsDiscovered: discovered,
      waypointsTotal: a.waypointIds.length,
      uniquesDiscovered: [...uniquesByAct.get(a.act)].sort(),
      actComplete: bucket.bossDefeated
        && discovered.length === a.waypointIds.length,
    };
  });
  const totals = {
    kills: acts.reduce((sum, a) => sum + a.kills, 0),
    maxCombo: Math.max(...acts.map((a) => a.maxCombo)),
    bossesDefeated: defeatedBosses.size,
    waypointsDiscovered: discoveredWaypoints.size,
    waypointsTotal: JOURNEY_WAYPOINTS.length,
    uniquesDiscovered: allUniques.size,
    uniqueAcquisitions: uniqueAcquisitionCount,
    unknownActUniques: [...unknownActUniques].sort(),
    fastestBossClearMs,
    actsCompleted: acts.filter((a) => a.actComplete).length,
  };
  if (!Number.isSafeInteger(totals.kills)) return invalid();
  return { ok: true, reason: null, progress: { acts, totals } };
}

// ---------------------------------------------------------------------------
// 조회: 순수 읽기. grants는 항상 비어 있고 상태도 바뀌지 않는다.
// ---------------------------------------------------------------------------
export function getJourneyLog(state, source) {
  const clean = normalizeJourneyLogState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', view: null, grants: [] };
  const derived = deriveJourneyProgress(source);
  if (!derived.ok) return { ok: false, reason: derived.reason, view: null, grants: [] };
  const { progress } = derived;
  const claimedById = new Map(clean.claimed.map((e) => [e.milestoneId, e]));
  const milestones = JOURNEY_MILESTONES.map((m) => {
    const metricValue = progress.totals[m.metric] ?? null;
    const claimed = claimedById.get(m.id);
    return {
      milestoneId: m.id,
      metric: m.metric,
      direction: m.direction,
      threshold: m.threshold,
      metricValue,
      titleId: m.titleId,
      title: m.title,
      rewardSilver: m.rewardSilver,
      status: claimed
        ? 'claimed'
        : (metricReached(m, metricValue) ? 'eligible' : 'locked'),
      claimedSeq: claimed ? claimed.seq : null,
    };
  });
  return {
    ok: true,
    reason: null,
    grants: [],
    view: {
      acts: progress.acts,
      totals: progress.totals,
      milestones,
      // 칭호는 청구 완료분만 보유로 표시한다. 달성만으로는 지급 없음.
      titles: clean.claimed.map((e) => {
        const m = getJourneyMilestone(e.milestoneId);
        return { titleId: m.titleId, title: m.title, milestoneId: m.id };
      }),
      claimedMilestoneIds: clean.claimed.map((e) => e.milestoneId),
      eligibleMilestoneIds: milestones
        .filter((m) => m.status === 'eligible')
        .map((m) => m.milestoneId),
    },
  };
}

// ---------------------------------------------------------------------------
// 청구: 칭호/보상 1회 지급. 원장 기록과 grant 발급이 같은 반환 단위다.
// ---------------------------------------------------------------------------
function claimMilestones(clean, progress, milestoneIds) {
  const next = cloneJson(clean);
  const grants = [];
  for (const milestoneId of milestoneIds) {
    const m = getJourneyMilestone(milestoneId);
    const metricValue = progress.totals[m.metric] ?? null;
    const entry = {
      seq: next.claimed.length + 1,
      milestoneId: m.id,
      grantId: journeyGrantId(m.id),
      titleId: m.titleId,
      rewardSilver: m.rewardSilver,
      metricValue,
    };
    next.claimed.push(entry);
    grants.push({
      grantId: entry.grantId,
      milestoneId: m.id,
      titleId: m.titleId,
      title: m.title,
      reward: { silver: m.rewardSilver },
      metricValue,
    });
  }
  const verified = normalizeJourneyLogState(next);
  return verified ? { state: verified, grants } : null;
}

export function claimJourneyMilestone(state, source, milestoneId) {
  const clean = normalizeJourneyLogState(state);
  if (!clean) {
    return { ok: false, reason: 'invalid_state', duplicate: false, grants: [], reward: null, state };
  }
  const milestone = getJourneyMilestone(milestoneId);
  if (!milestone) {
    return { ok: false, reason: 'unknown_milestone', duplicate: false, grants: [], reward: null, state: clean };
  }
  if (clean.claimed.some((e) => e.milestoneId === milestone.id)) {
    // 재접속·재청구: 칭호는 이미 보유, 보상은 다시 발급하지 않는다.
    return {
      ok: true, reason: null, duplicate: true, grants: [], reward: null,
      milestoneId: milestone.id, titleId: milestone.titleId, state: clean,
    };
  }
  const derived = deriveJourneyProgress(source);
  if (!derived.ok) {
    return { ok: false, reason: derived.reason, duplicate: false, grants: [], reward: null, state: clean };
  }
  const metricValue = derived.progress.totals[milestone.metric] ?? null;
  if (!metricReached(milestone, metricValue)) {
    return {
      ok: false, reason: 'milestone_not_reached', duplicate: false,
      grants: [], reward: null, milestoneId: milestone.id, metricValue, state: clean,
    };
  }
  const claimed = claimMilestones(clean, derived.progress, [milestone.id]);
  if (!claimed) {
    return { ok: false, reason: 'invalid_state', duplicate: false, grants: [], reward: null, state: clean };
  }
  return {
    ok: true, reason: null, duplicate: false,
    grants: claimed.grants, reward: claimed.grants[0].reward,
    milestoneId: milestone.id, titleId: milestone.titleId, state: claimed.state,
  };
}

export function claimEligibleJourneyMilestones(state, source) {
  const clean = normalizeJourneyLogState(state);
  if (!clean) {
    return { ok: false, reason: 'invalid_state', duplicate: false, grants: [], state };
  }
  const derived = deriveJourneyProgress(source);
  if (!derived.ok) {
    return { ok: false, reason: derived.reason, duplicate: false, grants: [], state: clean };
  }
  const already = new Set(clean.claimed.map((e) => e.milestoneId));
  const eligible = JOURNEY_MILESTONES
    .filter((m) => !already.has(m.id)
      && metricReached(m, derived.progress.totals[m.metric] ?? null))
    .map((m) => m.id);
  if (eligible.length === 0) {
    return { ok: true, reason: null, duplicate: true, grants: [], state: clean };
  }
  const claimed = claimMilestones(clean, derived.progress, eligible);
  if (!claimed) {
    return { ok: false, reason: 'invalid_state', duplicate: false, grants: [], state: clean };
  }
  return {
    ok: true, reason: null, duplicate: false,
    grants: claimed.grants, state: claimed.state,
  };
}

export function validateJourneyLogData() {
  const errors = [];
  if (JOURNEY_BOSSES.length !== 4) errors.push('boss_count');
  if (JOURNEY_WAYPOINTS.length !== 15) errors.push('waypoint_count');
  const ids = new Set();
  for (const item of [...JOURNEY_BOSSES, ...JOURNEY_WAYPOINTS, ...JOURNEY_MILESTONES]) {
    if (ids.has(item.id)) errors.push(`dup_id:${item.id}`);
    ids.add(item.id);
  }
  for (const boss of JOURNEY_BOSSES) {
    for (const alias of boss.aliases) {
      if (ids.has(alias)) errors.push(`dup_alias:${alias}`);
      ids.add(alias);
    }
  }
  const titleIds = new Set();
  for (const m of JOURNEY_MILESTONES) {
    if (titleIds.has(m.titleId)) errors.push(`dup_title:${m.titleId}`);
    titleIds.add(m.titleId);
    if (!Number.isSafeInteger(m.rewardSilver) || m.rewardSilver <= 0) {
      errors.push(`bad_reward:${m.id}`);
    }
    if (!(m.threshold > 0)) errors.push(`bad_threshold:${m.id}`);
  }
  for (const act of JOURNEY_ACTS) {
    if (!getJourneyBoss(act.bossId)) errors.push(`act_boss:${act.act}`);
    if (act.waypointIds.length === 0) errors.push(`act_waypoints:${act.act}`);
  }
  return { ok: errors.length === 0, errors };
}
