// charm_bag_torches.js — 부적 가방(40칸) + 엔드게임 전용 부적 + 우버 트라이얼 횃불 (MUSE, K 모듈)
// 순수 로직 전용: DOM·전역 난수·외부 import 없음.
// RNG는 함수형 () => v 와 엔진형 { next: () => v } 양쪽을 받는다.
//
// 핵심 규칙 (CHOCO 배정 K + DOT 경계):
// - 부적 크기 소형 1칸·대형 2칸·거대 3칸, 가방 최대 40칸.
//   같은 instanceId 중복 배치(겹침)와 같은 charmId 중복 배치는 거부한다.
//   제거하면 점유 칸이 반환되고 합산 스탯이 원복된다.
// - 합산은 charm 전용 필드명(charmAllSkills 등)만 쓰는 독립 스키마라
//   기존 gear/items 스탯과 이중 가산되지 않는다. 합산 캡을 명시한다.
//   중복 instanceId/charmId 입력은 최고 1개만 적용한다.
// - 전용 부적 횃불·애니히러스·기드의 영혼은 각 1개만 보유할 수 있다.
// - 횃불은 일반 경로(addCharm/grantUniqueCharm)로 얻을 수 없다. 오직
//   같은 trialId의 3보스 완료 정산(recordUberTrialBossKill)만 지급하며,
//   원장에 charm_acquired로 들어온 횃불 저장본은 무효다. 일반 경로로
//   들어온 레거시 횃불은 3보스 완료 증거가 있을 때만 별도 검증
//   마이그레이션(migrateLegacyTorchGrant)으로 정산 기록으로 바꾼다.
// - #129 보스별 참(charm_salt_warden 등)은 #129 패시브로 이미 적용되므로
//   이 가방에 장착할 수 없다(같은 참 이중 가산 차단). 횃불과는 별개다.
// - 횃불은 보스별 최초 처치 참(#129)과 보상 ID가 분리되어 있다.
//   개별 보스 처치가 아니라 같은 trialId의 3보스 완료 기록에 한 번만
//   지급되며, 같은 trialId/처치 ID 재전송은 JSON 저장·재로드 후에도
//   멱등하다. 이미 횃불을 보유 중이면 지급을 거부(원장에 거부 기록)한다.
// - 거부 시 입력 state는 변경하지 않는다. 유효한 state의 거부는 정규화된
//   복제본을, 오염된 state의 거부는 입력 원본(무변경)을 반환한다.
// - 소수 은화(silver)는 어떤 연산에서도 반올림·변경하지 않고 그대로 보존한다.

export const CHARM_BAG_STATE_VERSION = 1;
export const CHARM_BAG_CAPACITY_CELLS = 40;

export const CHARM_SIZE_CELLS = Object.freeze({
  small: 1, // 소형
  large: 2, // 대형
  grand: 3, // 거대
});

// 우버 3보스 (#129 보스별 참과 동일 보스 id를 쓰되 보상 ID는 분리)
export const UBER_TRIAL_BOSS_IDS = Object.freeze([
  'uber_salt_warden',
  'uber_moon_butcher',
  'uber_abyss_herdsman',
]);

// #129 보스별 최초 처치 참 id (패시브 전용, 가방 장착 금지)
export const BOSS_CHARM_IDS = Object.freeze([
  'charm_salt_warden',
  'charm_moon_butcher',
  'charm_abyss_herdsman',
]);

export function isBossCharmId(charmId) {
  return typeof charmId === 'string' && BOSS_CHARM_IDS.includes(charmId);
}

// 보상 ID 분리: 보스별 최초 처치 참 vs 3보스 완료 횃불
export const BOSS_CHARM_REWARD_ID_PREFIX = 'reward:boss-charm:';
export const TORCH_REWARD_ID_PREFIX = 'reward:trial-torch:';

export function getBossCharmRewardId(bossId) {
  return UBER_TRIAL_BOSS_IDS.includes(bossId)
    ? `${BOSS_CHARM_REWARD_ID_PREFIX}${bossId}` : null;
}

export function getTorchRewardId(trialId) {
  return isValidId(trialId) ? `${TORCH_REWARD_ID_PREFIX}${trialId}` : null;
}

// 합산 캡 (저항 상한 포함, 전부 명시)
export const CHARM_BONUS_CAPS = Object.freeze({
  charmAllSkills: 7,
  charmStrength: 60,
  charmDexterity: 60,
  charmVitality: 60,
  charmEnergy: 60,
  charmAllResist: 75,
  charmLife: 300,
  charmMana: 200,
  charmExperienceBonusPct: 25,
  charmMagicFindPct: 300,
  charmGoldFindPct: 300,
});

const STAT_FIELDS = Object.freeze(Object.keys(CHARM_BONUS_CAPS));

// 일반 부적 크기별 스탯 범위 [min, max]
const GENERIC_RANGES = Object.freeze({
  small: Object.freeze({
    charmAllSkills: [0, 0], charmStrength: [0, 2], charmDexterity: [0, 2],
    charmVitality: [0, 2], charmEnergy: [0, 2], charmAllResist: [0, 5],
    charmLife: [0, 20], charmMana: [0, 17], charmExperienceBonusPct: [0, 0],
    charmMagicFindPct: [0, 7], charmGoldFindPct: [0, 10],
  }),
  large: Object.freeze({
    charmAllSkills: [0, 0], charmStrength: [0, 5], charmDexterity: [0, 5],
    charmVitality: [0, 5], charmEnergy: [0, 5], charmAllResist: [0, 8],
    charmLife: [0, 35], charmMana: [0, 34], charmExperienceBonusPct: [0, 0],
    charmMagicFindPct: [0, 12], charmGoldFindPct: [0, 20],
  }),
  grand: Object.freeze({
    charmAllSkills: [0, 1], charmStrength: [0, 7], charmDexterity: [0, 7],
    charmVitality: [0, 7], charmEnergy: [0, 7], charmAllResist: [0, 15],
    charmLife: [0, 45], charmMana: [0, 59], charmExperienceBonusPct: [0, 0],
    charmMagicFindPct: [0, 15], charmGoldFindPct: [0, 40],
  }),
});

// 엔드게임 전용 부적 (각 1개 한정). 굴림 범위는 시드 결정론 RNG 변량.
export const UNIQUE_CHARMS = Object.freeze([
  Object.freeze({
    charmId: 'charm_hellfire_torch', name: '지옥불 횃불', size: 'grand',
    // 올스킬 +3 고정, 능력치(전부 동일 굴림)·모든 저항·경험치 변량
    ranges: Object.freeze({
      charmAllSkills: [3, 3], charmStrength: [10, 20], charmDexterity: [10, 20],
      charmVitality: [10, 20], charmEnergy: [10, 20], charmAllResist: [10, 20],
      charmLife: [0, 0], charmMana: [0, 0], charmExperienceBonusPct: [5, 10],
      charmMagicFindPct: [0, 0], charmGoldFindPct: [0, 0],
    }),
  }),
  Object.freeze({
    charmId: 'charm_annihilus', name: '애니히러스', size: 'small',
    // 올스킬 +1 고정, 경험치 변량
    ranges: Object.freeze({
      charmAllSkills: [1, 1], charmStrength: [0, 0], charmDexterity: [0, 0],
      charmVitality: [0, 0], charmEnergy: [0, 0], charmAllResist: [0, 0],
      charmLife: [0, 0], charmMana: [0, 0], charmExperienceBonusPct: [5, 10],
      charmMagicFindPct: [0, 0], charmGoldFindPct: [0, 0],
    }),
  }),
  Object.freeze({
    charmId: 'charm_gheeds_fortune', name: '기드의 영혼', size: 'grand',
    // 매찬·금화 변량
    ranges: Object.freeze({
      charmAllSkills: [0, 0], charmStrength: [0, 0], charmDexterity: [0, 0],
      charmVitality: [0, 0], charmEnergy: [0, 0], charmAllResist: [0, 0],
      charmLife: [0, 0], charmMana: [0, 0], charmExperienceBonusPct: [0, 0],
      charmMagicFindPct: [20, 40], charmGoldFindPct: [80, 160],
    }),
  }),
]);

export const TORCH_CHARM_ID = 'charm_hellfire_torch';
const UNIQUE_BY_ID = new Map(UNIQUE_CHARMS.map((u) => [u.charmId, u]));
const POLLUTED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,95}$/;

export function getUniqueCharm(charmId) {
  return (typeof charmId === 'string' && UNIQUE_BY_ID.get(charmId)) || null;
}

export function isUniqueCharmId(charmId) {
  return typeof charmId === 'string' && UNIQUE_BY_ID.has(charmId);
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

function keysExactly(obj, allowed) {
  const keys = Object.keys(obj);
  return keys.length === allowed.size && hasOnlyKeys(obj, allowed);
}

function isValidId(v) {
  return typeof v === 'string' && ID_PATTERN.test(v);
}

// RNG 1회 추첨. 함수형/{next()} 양쪽 호환.
// 비정상(NaN·무한·범위 밖·비숫자·예외·없음)이면 null — 호출자는 무변경 거부한다.
export function drawRng(rng) {
  let v;
  try {
    if (typeof rng === 'function') v = rng();
    else if (rng && typeof rng.next === 'function') v = rng.next();
    else return null;
  } catch {
    return null;
  }
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v >= 1) return null;
  return v;
}

function rollInt(rng, min, max) {
  const v = drawRng(rng);
  if (v === null) return null;
  return min + Math.floor(v * (max - min + 1));
}

// ---------- 부적 인스턴스 검증·생성 ----------

const INSTANCE_KEYS = new Set([
  'instanceId', 'charmId', 'size', 'cells', 'charmUnique', ...STAT_FIELDS,
]);

export function normalizeCharmInstance(raw) {
  if (!isPlainObject(raw) || !keysExactly(raw, INSTANCE_KEYS)) return null;
  if (!isValidId(raw.instanceId) || !isValidId(raw.charmId)) return null;
  // #129 보스 참은 패시브 스키마 전용이라 가방 인스턴스가 될 수 없다.
  if (isBossCharmId(raw.charmId)) return null;
  if (!Object.hasOwn(CHARM_SIZE_CELLS, raw.size)) return null;
  if (raw.cells !== CHARM_SIZE_CELLS[raw.size]) return null;
  const unique = UNIQUE_BY_ID.get(raw.charmId) ?? null;
  if (raw.charmUnique !== !!unique) return null;
  if (unique && raw.size !== unique.size) return null;
  const ranges = unique ? unique.ranges : GENERIC_RANGES[raw.size];
  const out = {
    instanceId: raw.instanceId, charmId: raw.charmId,
    size: raw.size, cells: raw.cells, charmUnique: !!unique,
  };
  for (const field of STAT_FIELDS) {
    const [min, max] = ranges[field];
    if (!Number.isSafeInteger(raw[field]) || raw[field] < min || raw[field] > max) {
      return null;
    }
    out[field] = raw[field];
  }
  // 횃불 능력치는 전부 같은 굴림값이어야 한다.
  if (raw.charmId === TORCH_CHARM_ID
    && !(raw.charmStrength === raw.charmDexterity
      && raw.charmStrength === raw.charmVitality
      && raw.charmStrength === raw.charmEnergy)) return null;
  return out;
}

// 일반 부적 인스턴스 생성: 생략한 스탯은 0. 전용 부적 id와 #129 보스 참
// id는 여기서 만들 수 없다.
export function makeCharmInstance(spec) {
  if (!isPlainObject(spec)) return null;
  const allowed = new Set(['instanceId', 'charmId', 'size', ...STAT_FIELDS]);
  if (!hasOnlyKeys(spec, allowed)) return null;
  if (isUniqueCharmId(spec.charmId) || isBossCharmId(spec.charmId)) return null;
  if (!Object.hasOwn(CHARM_SIZE_CELLS, spec.size)) return null;
  const raw = {
    instanceId: spec.instanceId, charmId: spec.charmId, size: spec.size,
    cells: CHARM_SIZE_CELLS[spec.size], charmUnique: false,
  };
  for (const field of STAT_FIELDS) raw[field] = spec[field] ?? 0;
  return normalizeCharmInstance(raw);
}

// 전용 부적 결정론 굴림. 굴림 순서:
// 횃불: 능력치 → 모든 저항 → 경험치 / 애니히러스: 경험치 / 기드: 매찬 → 금화.
// 비정상 RNG면 null (부분 굴림 결과는 버린다).
export function rollUniqueCharm(charmId, instanceId, rng) {
  const def = getUniqueCharm(charmId);
  if (!def || !isValidId(instanceId)) return null;
  const raw = {
    instanceId, charmId, size: def.size,
    cells: CHARM_SIZE_CELLS[def.size], charmUnique: true,
  };
  for (const field of STAT_FIELDS) raw[field] = def.ranges[field][0];
  if (charmId === TORCH_CHARM_ID) {
    const attr = rollInt(rng, 10, 20);
    if (attr === null) return null;
    raw.charmStrength = attr; raw.charmDexterity = attr;
    raw.charmVitality = attr; raw.charmEnergy = attr;
    raw.charmAllResist = rollInt(rng, 10, 20);
    if (raw.charmAllResist === null) return null;
    raw.charmExperienceBonusPct = rollInt(rng, 5, 10);
    if (raw.charmExperienceBonusPct === null) return null;
  } else if (charmId === 'charm_annihilus') {
    raw.charmExperienceBonusPct = rollInt(rng, 5, 10);
    if (raw.charmExperienceBonusPct === null) return null;
  } else { // 기드의 영혼
    raw.charmMagicFindPct = rollInt(rng, 20, 40);
    if (raw.charmMagicFindPct === null) return null;
    raw.charmGoldFindPct = rollInt(rng, 80, 160);
    if (raw.charmGoldFindPct === null) return null;
  }
  return normalizeCharmInstance(raw);
}

// ---------- state 검증·정규화 ----------
// 유효하면 알려진 필드만으로 재구성한 복제본, 오염/불일치면 null.
// 원장 교차 검증: 보유·배치·트라이얼 상태는 원장 재생 결과와 반드시
// 일치해야 하므로, 원장만 지운 저장본으로는 중복 보유/중복 횃불을 받을 수 없다.

const STATE_KEYS = new Set([
  'version', 'silver', 'owned', 'placedInstanceIds', 'trials', 'ledger',
]);
const TRIAL_KEYS = new Set([
  'trialId', 'bossKills', 'completed', 'torchRewardId', 'torchOutcome',
]);
const LEDGER_ENTRY_KEYS = {
  charm_acquired: new Set(['seq', 'type', 'instanceId', 'charmId', 'cells']),
  charm_placed: new Set(['seq', 'type', 'instanceId', 'charmId', 'cells']),
  charm_removed: new Set(['seq', 'type', 'instanceId', 'charmId', 'cells']),
  charm_discarded: new Set(['seq', 'type', 'instanceId', 'charmId', 'cells']),
  trial_boss_kill: new Set(['seq', 'type', 'trialId', 'bossId', 'killId']),
  trial_completed: new Set(['seq', 'type', 'trialId', 'rewardId']),
  torch_reward: new Set(['seq', 'type', 'trialId', 'rewardId', 'instanceId', 'charmId', 'cells']),
  torch_reward_denied: new Set(['seq', 'type', 'trialId', 'rewardId', 'charmId', 'reason']),
};

function normalizeTrialsShape(trials) {
  if (!isPlainObject(trials)) return null;
  const out = {};
  for (const [trialId, t] of Object.entries(trials)) {
    if (!isValidId(trialId) || !isPlainObject(t) || !keysExactly(t, TRIAL_KEYS)) return null;
    if (t.trialId !== trialId || typeof t.completed !== 'boolean') return null;
    if (!isPlainObject(t.bossKills)) return null;
    const bossKills = {};
    for (const [bossId, killId] of Object.entries(t.bossKills)) {
      if (!UBER_TRIAL_BOSS_IDS.includes(bossId) || !isValidId(killId)) return null;
      bossKills[bossId] = killId;
    }
    if (t.torchRewardId !== null && !isValidId(t.torchRewardId)) return null;
    if (![null, 'granted', 'denied_already_owned'].includes(t.torchOutcome)) return null;
    out[trialId] = {
      trialId, bossKills, completed: t.completed,
      torchRewardId: t.torchRewardId, torchOutcome: t.torchOutcome,
    };
  }
  return out;
}

function normalizeCharmBagStateInternal(state, allowLegacyTorchAcquired) {
  if (!isPlainObject(state) || !hasOnlyKeys(state, STATE_KEYS)) return null;
  if (state.version !== CHARM_BAG_STATE_VERSION) return null;
  // 소수 은화 보존: 유한한 0 이상 숫자만, 값은 그대로 복사한다 (반올림 금지).
  if (typeof state.silver !== 'number'
    || !Number.isFinite(state.silver) || state.silver < 0) return null;

  if (!Array.isArray(state.owned) || state.owned.length > 10000) return null;
  const owned = [];
  const ownedByInstance = new Map();
  const ownedUniqueCharmIds = new Set();
  for (const raw of state.owned) {
    const inst = normalizeCharmInstance(raw);
    if (!inst || ownedByInstance.has(inst.instanceId)) return null;
    if (inst.charmUnique) {
      if (ownedUniqueCharmIds.has(inst.charmId)) return null;
      ownedUniqueCharmIds.add(inst.charmId);
    }
    ownedByInstance.set(inst.instanceId, inst);
    owned.push(inst);
  }

  if (!Array.isArray(state.placedInstanceIds)
    || state.placedInstanceIds.length > CHARM_BAG_CAPACITY_CELLS) return null;
  const placedInstanceIds = [];
  const placedCharmIds = new Set();
  let usedCells = 0;
  for (const id of state.placedInstanceIds) {
    const inst = typeof id === 'string' ? ownedByInstance.get(id) : null;
    if (!inst || placedInstanceIds.includes(id)) return null;
    if (placedCharmIds.has(inst.charmId)) return null;
    placedCharmIds.add(inst.charmId);
    usedCells += inst.cells;
    if (usedCells > CHARM_BAG_CAPACITY_CELLS) return null;
    placedInstanceIds.push(id);
  }

  const trials = normalizeTrialsShape(state.trials);
  if (!trials) return null;

  if (!Array.isArray(state.ledger) || state.ledger.length > 100000) return null;
  const ledger = [];
  // 원장 재생으로 보유·배치·트라이얼을 재구성해 교차 검증한다.
  const replayOwned = new Map(); // instanceId -> {charmId, cells}
  const replayPlaced = new Set();
  const replayPlacedCharmIds = new Set();
  let replayUsedCells = 0;
  const replayTrials = new Map();
  const killOwner = new Map(); // killId -> {trialId, bossId}
  const rewardIds = new Set();

  for (let i = 0; i < state.ledger.length; i += 1) {
    const e = state.ledger[i];
    if (!isPlainObject(e) || typeof e.type !== 'string'
      || !Object.hasOwn(LEDGER_ENTRY_KEYS, e.type)) return null;
    if (!keysExactly(e, LEDGER_ENTRY_KEYS[e.type]) || e.seq !== i + 1) return null;
    const entry = { seq: e.seq, type: e.type };

    if (e.type.startsWith('charm_')) {
      if (!isValidId(e.instanceId) || !isValidId(e.charmId)
        || ![1, 2, 3].includes(e.cells)) return null;
      entry.instanceId = e.instanceId; entry.charmId = e.charmId; entry.cells = e.cells;
      const held = replayOwned.get(e.instanceId);
      if (e.type === 'charm_acquired') {
        if (held) return null;
        // 횃불은 3보스 완료 정산(torch_reward)으로만 들어올 수 있다.
        // 일반 획득 기록의 횃불은 (레거시 마이그레이션 검증 내부 제외) 무효.
        if (e.charmId === TORCH_CHARM_ID && !allowLegacyTorchAcquired) return null;
        if (isBossCharmId(e.charmId)) return null;
        if (isUniqueCharmId(e.charmId)) {
          if (e.cells !== CHARM_SIZE_CELLS[UNIQUE_BY_ID.get(e.charmId).size]) return null;
          for (const v of replayOwned.values()) if (v.charmId === e.charmId) return null;
        }
        replayOwned.set(e.instanceId, { charmId: e.charmId, cells: e.cells });
      } else {
        if (!held || held.charmId !== e.charmId || held.cells !== e.cells) return null;
        if (e.type === 'charm_placed') {
          if (replayPlaced.has(e.instanceId) || replayPlacedCharmIds.has(e.charmId)) return null;
          replayUsedCells += e.cells;
          if (replayUsedCells > CHARM_BAG_CAPACITY_CELLS) return null;
          replayPlaced.add(e.instanceId);
          replayPlacedCharmIds.add(e.charmId);
        } else if (e.type === 'charm_removed') {
          if (!replayPlaced.has(e.instanceId)) return null;
          replayPlaced.delete(e.instanceId);
          replayPlacedCharmIds.delete(e.charmId);
          replayUsedCells -= e.cells;
        } else { // charm_discarded
          if (replayPlaced.has(e.instanceId)) {
            replayPlaced.delete(e.instanceId);
            replayPlacedCharmIds.delete(e.charmId);
            replayUsedCells -= e.cells;
          }
          replayOwned.delete(e.instanceId);
        }
      }
    } else if (e.type === 'trial_boss_kill') {
      if (!isValidId(e.trialId) || !UBER_TRIAL_BOSS_IDS.includes(e.bossId)
        || !isValidId(e.killId) || killOwner.has(e.killId)) return null;
      entry.trialId = e.trialId; entry.bossId = e.bossId; entry.killId = e.killId;
      let trial = replayTrials.get(e.trialId);
      if (!trial) {
        trial = {
          trialId: e.trialId, bossKills: {}, completed: false,
          torchRewardId: null, torchOutcome: null,
        };
        replayTrials.set(e.trialId, trial);
      }
      if (trial.completed || trial.bossKills[e.bossId] !== undefined) return null;
      trial.bossKills[e.bossId] = e.killId;
      killOwner.set(e.killId, { trialId: e.trialId, bossId: e.bossId });
    } else if (e.type === 'trial_completed') {
      if (!isValidId(e.trialId) || e.rewardId !== getTorchRewardId(e.trialId)
        || rewardIds.has(e.rewardId)) return null;
      entry.trialId = e.trialId; entry.rewardId = e.rewardId;
      const trial = replayTrials.get(e.trialId);
      if (!trial || trial.completed
        || Object.keys(trial.bossKills).length !== UBER_TRIAL_BOSS_IDS.length) return null;
      trial.completed = true;
      trial.torchRewardId = e.rewardId;
      rewardIds.add(e.rewardId);
    } else { // torch_reward / torch_reward_denied
      if (!isValidId(e.trialId) || e.rewardId !== getTorchRewardId(e.trialId)
        || e.charmId !== TORCH_CHARM_ID) return null;
      entry.trialId = e.trialId; entry.rewardId = e.rewardId; entry.charmId = e.charmId;
      const trial = replayTrials.get(e.trialId);
      if (!trial || !trial.completed || trial.torchOutcome !== null) return null;
      const ownsTorch = [...replayOwned.values()].some((v) => v.charmId === TORCH_CHARM_ID);
      if (e.type === 'torch_reward') {
        if (!isValidId(e.instanceId) || e.cells !== CHARM_SIZE_CELLS.grand) return null;
        entry.instanceId = e.instanceId; entry.cells = e.cells;
        if (ownsTorch || replayOwned.has(e.instanceId)) return null;
        replayOwned.set(e.instanceId, { charmId: TORCH_CHARM_ID, cells: e.cells });
        trial.torchOutcome = 'granted';
      } else {
        if (e.reason !== 'already_owns_unique' || !ownsTorch) return null;
        entry.reason = e.reason;
        trial.torchOutcome = 'denied_already_owned';
      }
    }
    ledger.push(entry);
  }

  // 교차 검증: 재생 결과 ↔ state 보유·배치·트라이얼
  if (replayOwned.size !== owned.length) return null;
  for (const inst of owned) {
    const held = replayOwned.get(inst.instanceId);
    if (!held || held.charmId !== inst.charmId || held.cells !== inst.cells) return null;
  }
  if (replayPlaced.size !== placedInstanceIds.length
    || !placedInstanceIds.every((id) => replayPlaced.has(id))) return null;
  if (replayTrials.size !== Object.keys(trials).length) return null;
  for (const [trialId, replay] of replayTrials) {
    const t = trials[trialId];
    if (!t || t.completed !== replay.completed
      || t.torchRewardId !== replay.torchRewardId
      || t.torchOutcome !== replay.torchOutcome) return null;
    // 완료된 트라이얼은 횃불 결과(지급/거부)가 반드시 기록되어 있어야 한다.
    if (replay.completed && replay.torchOutcome === null) return null;
    const replayBosses = Object.keys(replay.bossKills);
    if (replayBosses.length !== Object.keys(t.bossKills).length
      || !replayBosses.every((b) => t.bossKills[b] === replay.bossKills[b])) return null;
  }

  return {
    version: CHARM_BAG_STATE_VERSION,
    silver: state.silver,
    owned,
    placedInstanceIds,
    trials,
    ledger,
  };
}

export function normalizeCharmBagState(state) {
  return normalizeCharmBagStateInternal(state, false);
}

// 레거시 횃불 마이그레이션 (별도 검증 경로, 일반 획득 경로와 분리).
// 과거 일반 경로(charm_acquired)로 들어온 횃불 저장본은 그대로는 무효다.
// 단, 같은 저장본 안에 3보스 완료 증거(trial_completed +
// torch_reward_denied: 보유 중이라 지급이 거부된 기록)가 있으면, 그
// 완료 정산을 torch_reward로 바꿔 횃불 스탯·배치·은화를 그대로 보존한다.
// 완료 증거가 없으면 횃불을 인정하지 않고 무변경 거부한다. RNG 미사용.
export function migrateLegacyTorchGrant(state) {
  const strict = normalizeCharmBagState(state);
  if (strict) return { ok: true, reason: null, migrated: false, state: strict };
  const legacy = normalizeCharmBagStateInternal(state, true);
  if (!legacy) return { ok: false, reason: 'invalid_state', migrated: false, state };
  const acquired = legacy.ledger.filter(
    (e) => e.type === 'charm_acquired' && e.charmId === TORCH_CHARM_ID,
  );
  const torch = legacy.owned.find((c) => c.charmId === TORCH_CHARM_ID) ?? null;
  const denied = legacy.ledger.find((e) => e.type === 'torch_reward_denied') ?? null;
  if (acquired.length !== 1 || !torch || acquired[0].instanceId !== torch.instanceId
    || !denied) {
    return { ok: false, reason: 'legacy_torch_unverified', migrated: false, state: legacy };
  }
  // 원장 재작성: 일반 획득 기록 제거, 최초 거부 기록을 완료 정산으로 교체.
  // 정산보다 앞에 있던 횃불 배치/제거/폐기 기록은 정산 뒤로 옮겨
  // 재생 순서(보유 후 배치)를 맞추되 최종 보유·배치 상태는 그대로 둔다.
  const reward = {
    type: 'torch_reward', trialId: denied.trialId, rewardId: denied.rewardId,
    instanceId: torch.instanceId, charmId: TORCH_CHARM_ID, cells: torch.cells,
  };
  const before = [];
  const deferred = [];
  const after = [];
  let seenDenied = false;
  for (const e of legacy.ledger) {
    if (e === acquired[0]) continue;
    if (e === denied) { seenDenied = true; continue; }
    const { seq, ...entry } = e;
    if (!seenDenied && entry.instanceId === torch.instanceId
      && entry.type.startsWith('charm_')) deferred.push(entry);
    else if (seenDenied) after.push(entry);
    else before.push(entry);
  }
  const migratedState = {
    ...legacy,
    trials: {
      ...legacy.trials,
      [denied.trialId]: { ...legacy.trials[denied.trialId], torchOutcome: 'granted' },
    },
    ledger: [...before, reward, ...deferred, ...after]
      .map((entry, i) => ({ seq: i + 1, ...entry })),
  };
  const verified = normalizeCharmBagState(migratedState);
  if (!verified) {
    return { ok: false, reason: 'legacy_torch_unverified', migrated: false, state: legacy };
  }
  return { ok: true, reason: null, migrated: true, state: verified };
}

export function createCharmBagState(init) {
  const base = {
    version: CHARM_BAG_STATE_VERSION, silver: 0,
    owned: [], placedInstanceIds: [], trials: {}, ledger: [],
  };
  if (init === undefined) return base;
  if (!isPlainObject(init) || !hasOnlyKeys(init, new Set(['silver']))) return null;
  if (init.silver !== undefined) base.silver = init.silver;
  return normalizeCharmBagState(base);
}

// JSON 저장·재로드: 재로드 시 전체 교차 검증을 다시 통과해야 한다.
export function serializeCharmBagState(state) {
  const clean = normalizeCharmBagState(state);
  return clean ? JSON.stringify(clean) : null;
}

export function deserializeCharmBagState(json) {
  if (typeof json !== 'string') return null;
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  return normalizeCharmBagState(parsed);
}

// ---------- 보유·배치·제거 (원자적, 입력 무변경) ----------

function pushLedger(clean, entry) {
  clean.ledger.push({ seq: clean.ledger.length + 1, ...entry });
}

function finish(clean, extra) {
  // 최종 방어: 반환 state는 반드시 정규화(저장·재로드 검증)를 통과한다.
  const verified = normalizeCharmBagState(clean);
  if (!verified) return null;
  return { ok: true, reason: null, ...extra, state: verified };
}

export function ownsCharm(state, charmId) {
  const clean = normalizeCharmBagState(state);
  return !!clean && clean.owned.some((c) => c.charmId === charmId);
}

export function charmBagUsedCells(state) {
  const clean = normalizeCharmBagState(state);
  if (!clean) return null;
  const byId = new Map(clean.owned.map((c) => [c.instanceId, c]));
  return clean.placedInstanceIds.reduce((sum, id) => sum + byId.get(id).cells, 0);
}

// 부적 획득(보유 추가). 전용 부적 중복 보유·instanceId 중복은 거부한다.
// 횃불은 일반 경로로 획득할 수 없다(3보스 완료 정산 전용). #129 보스
// 참도 가방에 넣을 수 없다(패시브와 이중 가산 방지).
export function addCharm(state, instance) {
  const clean = normalizeCharmBagState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', state };
  if (isPlainObject(instance) && instance.charmId === TORCH_CHARM_ID) {
    return { ok: false, reason: 'torch_trial_only', state: clean };
  }
  if (isPlainObject(instance) && isBossCharmId(instance.charmId)) {
    return { ok: false, reason: 'boss_charm_passive_only', state: clean };
  }
  const inst = normalizeCharmInstance(instance);
  if (!inst) return { ok: false, reason: 'invalid_charm', state: clean };
  if (clean.owned.some((c) => c.instanceId === inst.instanceId)) {
    return { ok: false, reason: 'duplicate_instance', state: clean };
  }
  if (inst.charmUnique && clean.owned.some((c) => c.charmId === inst.charmId)) {
    return { ok: false, reason: 'already_owns_unique', state: clean };
  }
  clean.owned.push(inst);
  pushLedger(clean, {
    type: 'charm_acquired', instanceId: inst.instanceId,
    charmId: inst.charmId, cells: inst.cells,
  });
  return finish(clean, { charm: inst })
    ?? { ok: false, reason: 'invalid_state', state: normalizeCharmBagState(state) };
}

// 전용 부적 굴림+획득 원자적. 이미 보유 중이면 RNG를 소비하지 않고 거부한다.
// 횃불은 여기서 지급하지 않는다: 3보스 완료 정산 전용이라 RNG를
// 소비하지 않고 torch_trial_only로 거부한다.
export function grantUniqueCharm(state, charmId, instanceId, rng) {
  const clean = normalizeCharmBagState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', state };
  if (!getUniqueCharm(charmId)) return { ok: false, reason: 'unknown_unique', state: clean };
  if (charmId === TORCH_CHARM_ID) {
    return { ok: false, reason: 'torch_trial_only', state: clean };
  }
  if (!isValidId(instanceId)) return { ok: false, reason: 'invalid_instance_id', state: clean };
  if (clean.owned.some((c) => c.charmId === charmId)) {
    return { ok: false, reason: 'already_owns_unique', state: clean };
  }
  if (clean.owned.some((c) => c.instanceId === instanceId)) {
    return { ok: false, reason: 'duplicate_instance', state: clean };
  }
  const inst = rollUniqueCharm(charmId, instanceId, rng);
  if (!inst) return { ok: false, reason: 'invalid_rng', state: clean };
  return addCharm(clean, inst);
}

export function canPlaceCharm(state, instanceId) {
  const clean = normalizeCharmBagState(state);
  if (!clean || !isValidId(instanceId)) return false;
  const inst = clean.owned.find((c) => c.instanceId === instanceId);
  if (!inst || clean.placedInstanceIds.includes(instanceId)) return false;
  const byId = new Map(clean.owned.map((c) => [c.instanceId, c]));
  if (clean.placedInstanceIds.some((id) => byId.get(id).charmId === inst.charmId)) return false;
  return charmBagUsedCells(clean) + inst.cells <= CHARM_BAG_CAPACITY_CELLS;
}

// 가방 배치: 40칸 허용, 41칸째 거부. 겹침(같은 instance)·같은 charmId 중복 거부.
export function placeCharmInBag(state, instanceId) {
  const clean = normalizeCharmBagState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', state };
  if (!isValidId(instanceId)) return { ok: false, reason: 'invalid_instance_id', state: clean };
  const inst = clean.owned.find((c) => c.instanceId === instanceId);
  if (!inst) return { ok: false, reason: 'unknown_instance', state: clean };
  if (clean.placedInstanceIds.includes(instanceId)) {
    return { ok: false, reason: 'already_placed', state: clean };
  }
  const byId = new Map(clean.owned.map((c) => [c.instanceId, c]));
  if (clean.placedInstanceIds.some((id) => byId.get(id).charmId === inst.charmId)) {
    return { ok: false, reason: 'duplicate_charm_placed', state: clean };
  }
  if (charmBagUsedCells(clean) + inst.cells > CHARM_BAG_CAPACITY_CELLS) {
    return { ok: false, reason: 'bag_full', state: clean };
  }
  clean.placedInstanceIds.push(instanceId);
  pushLedger(clean, {
    type: 'charm_placed', instanceId, charmId: inst.charmId, cells: inst.cells,
  });
  return finish(clean, { charm: inst, usedCells: charmBagUsedCells(clean) })
    ?? { ok: false, reason: 'invalid_state', state: normalizeCharmBagState(state) };
}

// 가방에서 제거: 점유 칸 반환 + 합산 스탯 원복 (보유는 유지).
export function removeCharmFromBag(state, instanceId) {
  const clean = normalizeCharmBagState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', state };
  if (!isValidId(instanceId)) return { ok: false, reason: 'invalid_instance_id', state: clean };
  const inst = clean.owned.find((c) => c.instanceId === instanceId);
  if (!inst) return { ok: false, reason: 'unknown_instance', state: clean };
  if (!clean.placedInstanceIds.includes(instanceId)) {
    return { ok: false, reason: 'not_placed', state: clean };
  }
  clean.placedInstanceIds = clean.placedInstanceIds.filter((id) => id !== instanceId);
  pushLedger(clean, {
    type: 'charm_removed', instanceId, charmId: inst.charmId, cells: inst.cells,
  });
  return finish(clean, { charm: inst, usedCells: charmBagUsedCells(clean) })
    ?? { ok: false, reason: 'invalid_state', state: normalizeCharmBagState(state) };
}

// 부적 버리기: 보유·배치 모두 제거 (전용 부적 재획득 가능해진다).
export function discardCharm(state, instanceId) {
  const clean = normalizeCharmBagState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', state };
  if (!isValidId(instanceId)) return { ok: false, reason: 'invalid_instance_id', state: clean };
  const inst = clean.owned.find((c) => c.instanceId === instanceId);
  if (!inst) return { ok: false, reason: 'unknown_instance', state: clean };
  clean.owned = clean.owned.filter((c) => c.instanceId !== instanceId);
  clean.placedInstanceIds = clean.placedInstanceIds.filter((id) => id !== instanceId);
  pushLedger(clean, {
    type: 'charm_discarded', instanceId, charmId: inst.charmId, cells: inst.cells,
  });
  return finish(clean, { charm: inst })
    ?? { ok: false, reason: 'invalid_state', state: normalizeCharmBagState(state) };
}

// ---------- 우버 트라이얼 3보스 완료 → 횃불 (보상 ID 분리) ----------

// event: { trialId, bossId, killId } — killId는 처치 이벤트 고유 id.
// - 같은 killId 재전송(같은 trial/보스)은 멱등 무변경, 다른 trial/보스 재사용은 거부.
// - 같은 trial에서 같은 보스 재처치(새 killId)는 거부한다.
// - 3번째 보스 완료 시에만 횃불을 굴려 지급한다. 굴림 실패 시 처치 기록까지
//   포함해 무변경 거부(원자적)하므로 같은 killId로 재시도할 수 있다.
// - 이미 횃불 보유 중이면 지급만 거부하고 완료·거부를 원장에 남긴다
//   (RNG 미소비, 재전송해도 두 번 지급되지 않는다).
export function recordUberTrialBossKill(state, event, rng) {
  const clean = normalizeCharmBagState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', state };
  if (!isPlainObject(event)
    || !keysExactly(event, new Set(['trialId', 'bossId', 'killId']))
    || !isValidId(event.trialId) || !isValidId(event.killId)) {
    return { ok: false, reason: 'invalid_event', state: clean };
  }
  if (!UBER_TRIAL_BOSS_IDS.includes(event.bossId)) {
    return { ok: false, reason: 'unknown_boss', state: clean };
  }
  const { trialId, bossId, killId } = event;

  const priorKill = clean.ledger.find(
    (e) => e.type === 'trial_boss_kill' && e.killId === killId,
  );
  if (priorKill) {
    if (priorKill.trialId !== trialId || priorKill.bossId !== bossId) {
      return { ok: false, reason: 'kill_id_conflict', state: clean };
    }
    const trial = clean.trials[trialId];
    return {
      ok: true, reason: null, duplicate: true,
      completed: trial.completed, torchGranted: false,
      torchDeniedReason: null, rewardId: trial.torchRewardId,
      torchInstance: null, state: clean,
    };
  }

  const existing = clean.trials[trialId];
  if (existing && existing.bossKills[bossId] !== undefined) {
    return { ok: false, reason: 'duplicate_boss_in_trial', state: clean };
  }
  const killsAfter = (existing ? Object.keys(existing.bossKills).length : 0) + 1;
  const completes = killsAfter === UBER_TRIAL_BOSS_IDS.length;
  const rewardId = completes ? getTorchRewardId(trialId) : null;
  const ownsTorch = clean.owned.some((c) => c.charmId === TORCH_CHARM_ID);

  let torchInstance = null;
  if (completes && !ownsTorch) {
    const instanceId = `torch:${trialId}`;
    if (clean.owned.some((c) => c.instanceId === instanceId)) {
      return { ok: false, reason: 'instance_id_conflict', state: clean };
    }
    torchInstance = rollUniqueCharm(TORCH_CHARM_ID, instanceId, rng);
    if (!torchInstance) return { ok: false, reason: 'invalid_rng', state: clean };
  }

  if (!existing) {
    clean.trials[trialId] = {
      trialId, bossKills: {}, completed: false,
      torchRewardId: null, torchOutcome: null,
    };
  }
  const trial = clean.trials[trialId];
  trial.bossKills[bossId] = killId;
  pushLedger(clean, { type: 'trial_boss_kill', trialId, bossId, killId });

  let torchDeniedReason = null;
  if (completes) {
    trial.completed = true;
    trial.torchRewardId = rewardId;
    pushLedger(clean, { type: 'trial_completed', trialId, rewardId });
    if (torchInstance) {
      trial.torchOutcome = 'granted';
      clean.owned.push(torchInstance);
      pushLedger(clean, {
        type: 'torch_reward', trialId, rewardId,
        instanceId: torchInstance.instanceId, charmId: TORCH_CHARM_ID,
        cells: torchInstance.cells,
      });
    } else {
      trial.torchOutcome = 'denied_already_owned';
      torchDeniedReason = 'already_owns_unique';
      pushLedger(clean, {
        type: 'torch_reward_denied', trialId, rewardId,
        charmId: TORCH_CHARM_ID, reason: torchDeniedReason,
      });
    }
  }

  return finish(clean, {
    duplicate: false, completed: completes,
    torchGranted: !!torchInstance, torchDeniedReason,
    rewardId, torchInstance,
  }) ?? { ok: false, reason: 'invalid_state', state: normalizeCharmBagState(state) };
}

// ---------- 합산 (순수 함수, charm 전용 스키마) ----------

function charmScore(inst) {
  // 중복 중 최고 1개 선택 기준 (결정론 튜플 비교)
  return [
    inst.charmAllSkills,
    inst.charmStrength + inst.charmDexterity + inst.charmVitality + inst.charmEnergy,
    inst.charmAllResist, inst.charmExperienceBonusPct,
    inst.charmMagicFindPct, inst.charmGoldFindPct, inst.charmLife, inst.charmMana,
  ];
}

function isBetter(a, b) {
  const sa = charmScore(a); const sb = charmScore(b);
  for (let i = 0; i < sa.length; i += 1) {
    if (sa[i] !== sb[i]) return sa[i] > sb[i];
  }
  return false;
}

// state(배치된 부적) 또는 인스턴스 배열에서 합산을 계산한다.
// 중복 instanceId·charmId는 최고 1개만 적용해 같은 부적을 두 번 가산하지 않는다.
// 캡 적용 후 charm 전용 필드로 반환한다. 오염 입력이면 null.
export function sumCharmBagBonuses(stateOrInstances) {
  let instances;
  if (Array.isArray(stateOrInstances)) {
    instances = [];
    for (const raw of stateOrInstances) {
      const inst = normalizeCharmInstance(raw);
      if (!inst) return null;
      instances.push(inst);
    }
  } else {
    const clean = normalizeCharmBagState(stateOrInstances);
    if (!clean) return null;
    const byId = new Map(clean.owned.map((c) => [c.instanceId, c]));
    instances = clean.placedInstanceIds.map((id) => byId.get(id));
  }

  const ignoredInstanceIds = [];
  const bestByInstance = new Map();
  for (const inst of instances) {
    const prev = bestByInstance.get(inst.instanceId);
    if (!prev) bestByInstance.set(inst.instanceId, inst);
    else {
      ignoredInstanceIds.push(inst.instanceId);
      if (isBetter(inst, prev)) bestByInstance.set(inst.instanceId, inst);
    }
  }
  const bestByCharm = new Map();
  for (const inst of bestByInstance.values()) {
    const prev = bestByCharm.get(inst.charmId);
    if (!prev) bestByCharm.set(inst.charmId, inst);
    else {
      ignoredInstanceIds.push(inst.instanceId);
      if (isBetter(inst, prev)) bestByCharm.set(inst.charmId, inst);
    }
  }

  const applied = [...bestByCharm.values()];
  const out = {};
  const capsApplied = [];
  for (const field of STAT_FIELDS) {
    const rawSum = applied.reduce((sum, c) => sum + c[field], 0);
    out[field] = Math.min(rawSum, CHARM_BONUS_CAPS[field]);
    if (rawSum > CHARM_BONUS_CAPS[field]) capsApplied.push(field);
  }
  out.charmUsedCells = applied.reduce((sum, c) => sum + c.cells, 0);
  out.charmCapacityCells = CHARM_BAG_CAPACITY_CELLS;
  out.charmRemainingCells = CHARM_BAG_CAPACITY_CELLS - out.charmUsedCells;
  out.appliedInstanceIds = applied.map((c) => c.instanceId);
  out.ignoredInstanceIds = ignoredInstanceIds;
  out.capsApplied = capsApplied;
  return out;
}

// 기본 스탯에 부적 합산 반영. 입력 무변경, 새 객체 반환.
// 저항은 속성별 상한 75를 넘기지 않는다 (이미 상한 이상이면 그대로 둔다).
export function applyCharmBagBonuses(baseStats, stateOrInstances) {
  const allowed = new Set([
    'skills', 'attributes', 'resistances',
    'life', 'mana', 'experienceBonusPct', 'magicFindPct', 'goldFindPct',
  ]);
  if (!isPlainObject(baseStats) || !hasOnlyKeys(baseStats, allowed)) return null;
  const bonus = sumCharmBagBonuses(stateOrInstances);
  if (!bonus) return null;

  const readMap = (value, { nonNegative }) => {
    if (value === undefined) return {};
    if (!isPlainObject(value)) return null;
    const out = {};
    for (const [name, v] of Object.entries(value)) {
      if (POLLUTED_KEYS.has(name) || typeof v !== 'number'
        || !Number.isFinite(v) || (nonNegative && v < 0)) return null;
      out[name] = v;
    }
    return out;
  };
  const readScalar = (value) => {
    if (value === undefined) return 0;
    return (typeof value === 'number' && Number.isFinite(value) && value >= 0)
      ? value : null;
  };

  const skillsIn = readMap(baseStats.skills, { nonNegative: true });
  const attrsIn = readMap(baseStats.attributes, { nonNegative: true });
  const resistsIn = readMap(baseStats.resistances, { nonNegative: false });
  const life = readScalar(baseStats.life);
  const mana = readScalar(baseStats.mana);
  const exp = readScalar(baseStats.experienceBonusPct);
  const mf = readScalar(baseStats.magicFindPct);
  const gold = readScalar(baseStats.goldFindPct);
  if (!skillsIn || !attrsIn || !resistsIn
    || life === null || mana === null || exp === null || mf === null || gold === null) {
    return null;
  }

  const skills = {};
  for (const [name, level] of Object.entries(skillsIn)) {
    skills[name] = level + bonus.charmAllSkills;
  }
  const attrBonus = {
    strength: bonus.charmStrength, dexterity: bonus.charmDexterity,
    vitality: bonus.charmVitality, energy: bonus.charmEnergy,
  };
  const attributes = { ...attrsIn };
  for (const [name, add] of Object.entries(attrBonus)) {
    attributes[name] = (attributes[name] ?? 0) + add;
  }
  const resistances = {};
  for (const [name, value] of Object.entries(resistsIn)) {
    resistances[name] = value >= CHARM_BONUS_CAPS.charmAllResist
      ? value
      : Math.min(CHARM_BONUS_CAPS.charmAllResist, value + bonus.charmAllResist);
  }
  return {
    skills, attributes, resistances,
    life: life + bonus.charmLife,
    mana: mana + bonus.charmMana,
    experienceBonusPct: exp + bonus.charmExperienceBonusPct,
    magicFindPct: mf + bonus.charmMagicFindPct,
    goldFindPct: gold + bonus.charmGoldFindPct,
    bonus,
  };
}
