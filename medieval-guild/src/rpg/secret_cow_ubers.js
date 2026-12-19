// secret_cow_ubers.js — 비밀 심연 목장(히든 던전) + 우버 3보스 트라이얼 + 전용 참 (MUSE, J 모듈)
// 순수 로직 전용: DOM·전역 난수 없음, 외부 import 없음.
// RNG는 함수형 () => v 와 엔진형 { next: () => v } 양쪽을 받는다.
//
// 핵심 규칙 (닷 ACK 반영):
// - 해금: 열쇠/성물 3종을 각 1개씩 차감하고 해금 플래그 + 원장 기록을
//   같은 반환 state에 원자적으로 반영한다. 부분 차감은 없다.
// - 참 보상: 보스별 최초 처치 1회만 지급한다. 처치 기록(kill)과 수령
//   원장(charm_reward)을 state에 함께 남기므로, JSON 저장·재로드 후
//   같은 처치를 다시 기록해도 참은 두 번 지급되지 않는다.
// - 같은 killId 재전송은 멱등(idempotent)하게 무변경으로 처리한다.
// - 거부 시 입력 state는 변경하지 않는다. 유효한 state의 거부는 정규화된
//   복제본을, 오염된 state의 거부는 입력 원본(무변경)을 반환한다.
// - 참 패시브: 동일 charmId 중복은 최고 1개만 적용, 서로 다른 보스 참은
//   합산하되 총합 캡(스킬 +5, 모든 저항 +30)을 넘지 않는다.

export const SECRET_COW_STATE_VERSION = 1;

// 비밀 심연 목장 해금 성물 3종 (각 1개 차감)
export const SECRET_RELIC_IDS = Object.freeze([
  'relic_salt_bell', // 소금 종
  'relic_moon_horn', // 달빛 뿔
  'relic_abyss_hoof', // 심연 발굽
]);

// 우버 트라이얼 해금 열쇠 3종 (각 1개 차감)
export const UBER_KEY_IDS = Object.freeze([
  'key_of_dread', // 공포의 열쇠
  'key_of_hate', // 증오의 열쇠
  'key_of_ruin', // 파멸의 열쇠
]);

export const UBER_BOSSES = Object.freeze([
  Object.freeze({
    id: 'uber_salt_warden', name: '우버 소금 파수꾼',
    charmId: 'charm_salt_warden', charmName: '소금 파수꾼의 참',
  }),
  Object.freeze({
    id: 'uber_moon_butcher', name: '우버 달빛 도살자',
    charmId: 'charm_moon_butcher', charmName: '달빛 도살자의 참',
  }),
  Object.freeze({
    id: 'uber_abyss_herdsman', name: '우버 심연 목동',
    charmId: 'charm_abyss_herdsman', charmName: '심연 목동의 참',
  }),
]);

// 참 1개 스펙: 직업 전체 스킬 +2~3, 모든 저항 +10~20 (결정론 RNG 굴림)
export const CHARM_SKILL_MIN = 2;
export const CHARM_SKILL_MAX = 3;
export const CHARM_RESIST_MIN = 10;
export const CHARM_RESIST_MAX = 20;
// 패시브 총합 캡 (중복·합산 이중 적용 차단)
export const CHARM_SKILL_CAP = 5;
export const CHARM_RESIST_CAP = 30;

const BOSS_BY_ID = new Map(UBER_BOSSES.map((b) => [b.id, b]));
const BOSS_BY_CHARM = new Map(UBER_BOSSES.map((b) => [b.charmId, b]));
const POLLUTED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,63}$/;
const LEDGER_TYPES = new Set([
  'unlock_secret_cow', 'unlock_uber_trial', 'kill', 'charm_reward',
]);

export function getUberBoss(bossId) {
  return (typeof bossId === 'string' && BOSS_BY_ID.get(bossId)) || null;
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

// ---------- state 검증·정규화 ----------
// 유효하면 알려진 필드만으로 재구성한 복제본, 오염/불일치면 null.
// 원장 교차 검증: 해금 플래그·참 보유·처치 수는 원장과 반드시 일치해야
// 하므로, 원장만 지운 저장본으로는 중복 해금/중복 보상을 받을 수 없다.

const STATE_KEYS = new Set([
  'version', 'silver', 'inventory', 'unlocked', 'charms', 'kills', 'ledger',
]);
const CHARM_KEYS = new Set(['charmId', 'bossId', 'skillBonus', 'allResist']);
const LEDGER_KEYS = new Set(['seq', 'type', 'bossId', 'killId', 'charmId']);

function normalizeCharm(c) {
  if (!isPlainObject(c) || !hasOnlyKeys(c, CHARM_KEYS)) return null;
  const boss = typeof c.charmId === 'string' ? BOSS_BY_CHARM.get(c.charmId) : null;
  if (!boss || c.bossId !== boss.id) return null;
  if (!Number.isSafeInteger(c.skillBonus)
    || c.skillBonus < CHARM_SKILL_MIN || c.skillBonus > CHARM_SKILL_MAX) return null;
  if (!Number.isSafeInteger(c.allResist)
    || c.allResist < CHARM_RESIST_MIN || c.allResist > CHARM_RESIST_MAX) return null;
  return {
    charmId: c.charmId, bossId: c.bossId,
    skillBonus: c.skillBonus, allResist: c.allResist,
  };
}

export function normalizeSecretCowState(state) {
  if (!isPlainObject(state) || !hasOnlyKeys(state, STATE_KEYS)) return null;
  if (state.version !== SECRET_COW_STATE_VERSION) return null;
  // 소수 은화 보존: 유한한 0 이상 숫자만, 값은 그대로 복사한다.
  if (typeof state.silver !== 'number'
    || !Number.isFinite(state.silver) || state.silver < 0) return null;

  if (!isPlainObject(state.inventory)) return null;
  const inventory = {};
  for (const [id, count] of Object.entries(state.inventory)) {
    if (!isValidId(id) || !isCount(count)) return null;
    inventory[id] = count;
  }

  if (!isPlainObject(state.unlocked)
    || !hasOnlyKeys(state.unlocked, new Set(['secretCow', 'uberTrial']))
    || typeof state.unlocked.secretCow !== 'boolean'
    || typeof state.unlocked.uberTrial !== 'boolean') return null;

  if (!Array.isArray(state.charms) || state.charms.length > UBER_BOSSES.length) return null;
  const charms = [];
  const charmBosses = new Set();
  for (const raw of state.charms) {
    const charm = normalizeCharm(raw);
    if (!charm || charmBosses.has(charm.bossId)) return null;
    charmBosses.add(charm.bossId);
    // 참은 인벤토리에도 1개로 표시되며, 그 이상/이하는 불일치로 거부한다.
    if (inventory[charm.charmId] !== 1) return null;
    charms.push(charm);
  }
  for (const boss of UBER_BOSSES) {
    if (!charmBosses.has(boss.id) && (inventory[boss.charmId] ?? 0) !== 0) return null;
  }

  if (!isPlainObject(state.kills)) return null;
  const kills = {};
  for (const [bossId, count] of Object.entries(state.kills)) {
    if (!BOSS_BY_ID.has(bossId) || !isCount(count)) return null;
    kills[bossId] = count;
  }

  if (!Array.isArray(state.ledger) || state.ledger.length > 100000) return null;
  const ledger = [];
  const killIds = new Set();
  const killCountByBoss = new Map();
  const rewardByBoss = new Map();
  let unlockSecret = 0;
  let unlockUber = 0;
  for (let i = 0; i < state.ledger.length; i += 1) {
    const e = state.ledger[i];
    if (!isPlainObject(e) || !hasOnlyKeys(e, LEDGER_KEYS)) return null;
    if (e.seq !== i + 1 || !LEDGER_TYPES.has(e.type)) return null;
    const entry = { seq: e.seq, type: e.type };
    if (e.type === 'unlock_secret_cow' || e.type === 'unlock_uber_trial') {
      if (e.bossId !== undefined || e.killId !== undefined || e.charmId !== undefined) return null;
      if (e.type === 'unlock_secret_cow') unlockSecret += 1;
      else unlockUber += 1;
    } else {
      if (!BOSS_BY_ID.has(e.bossId) || !isValidId(e.killId)) return null;
      entry.bossId = e.bossId;
      entry.killId = e.killId;
      if (e.type === 'kill') {
        if (e.charmId !== undefined || killIds.has(e.killId)) return null;
        killIds.add(e.killId);
        killCountByBoss.set(e.bossId, (killCountByBoss.get(e.bossId) ?? 0) + 1);
      } else { // charm_reward
        const boss = BOSS_BY_ID.get(e.bossId);
        if (e.charmId !== boss.charmId || rewardByBoss.has(e.bossId)) return null;
        entry.charmId = e.charmId;
        rewardByBoss.set(e.bossId, e.killId);
      }
    }
    ledger.push(entry);
  }

  // 교차 검증: 플래그/참/처치 수 ↔ 원장
  if (unlockSecret !== (state.unlocked.secretCow ? 1 : 0)) return null;
  if (unlockUber !== (state.unlocked.uberTrial ? 1 : 0)) return null;
  if (rewardByBoss.size !== charms.length) return null;
  for (const charm of charms) {
    if (!rewardByBoss.has(charm.bossId)) return null;
  }
  // 보상 원장의 killId는 같은 보스의 실제 처치 기록이어야 한다.
  const killBossById = new Map(
    ledger.filter((e) => e.type === 'kill').map((e) => [e.killId, e.bossId]),
  );
  for (const [bossId, killId] of rewardByBoss) {
    if (killBossById.get(killId) !== bossId) return null;
  }
  for (const boss of UBER_BOSSES) {
    if ((kills[boss.id] ?? 0) !== (killCountByBoss.get(boss.id) ?? 0)) return null;
  }

  return {
    version: SECRET_COW_STATE_VERSION,
    silver: state.silver,
    inventory,
    unlocked: {
      secretCow: state.unlocked.secretCow,
      uberTrial: state.unlocked.uberTrial,
    },
    charms,
    kills,
    ledger,
  };
}

export function createSecretCowState(init) {
  const base = {
    version: SECRET_COW_STATE_VERSION,
    silver: 0,
    inventory: {},
    unlocked: { secretCow: false, uberTrial: false },
    charms: [],
    kills: {},
    ledger: [],
  };
  if (init === undefined) return base;
  if (!isPlainObject(init) || !hasOnlyKeys(init, new Set(['silver', 'inventory']))) return null;
  if (init.silver !== undefined) base.silver = init.silver;
  if (init.inventory !== undefined) base.inventory = init.inventory;
  return normalizeSecretCowState(base);
}

// JSON 저장·재로드: 재로드 시 전체 교차 검증을 다시 통과해야 한다.
export function serializeSecretCowState(state) {
  const clean = normalizeSecretCowState(state);
  return clean ? JSON.stringify(clean) : null;
}

export function deserializeSecretCowState(json) {
  if (typeof json !== 'string') return null;
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  return normalizeSecretCowState(parsed);
}

// ---------- 해금 (차감+해금+원장 원자적) ----------

function validateCombo(combo, requiredIds) {
  if (combo === undefined) return [...requiredIds];
  if (!Array.isArray(combo) || combo.length !== requiredIds.length) return null;
  const seen = new Set();
  for (const id of combo) {
    // 중복 조합·중복 id·미지 id·비문자열은 무차감 거부
    if (typeof id !== 'string' || seen.has(id) || !requiredIds.includes(id)) return null;
    seen.add(id);
  }
  return [...combo];
}

function unlock(state, combo, requiredIds, flag, ledgerType) {
  const clean = normalizeSecretCowState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', state };
  if (clean.unlocked[flag]) {
    return { ok: false, reason: 'already_unlocked', state: clean };
  }
  const ids = validateCombo(combo, requiredIds);
  if (!ids) return { ok: false, reason: 'invalid_combo', state: clean };
  const missing = ids.filter((id) => (clean.inventory[id] ?? 0) < 1);
  if (missing.length > 0) {
    return { ok: false, reason: 'missing_items', missing, state: clean };
  }
  // 여기서부터 한 번에: 3종 차감 + 해금 + 원장 기록 (부분 반영 없음)
  for (const id of ids) clean.inventory[id] -= 1;
  clean.unlocked[flag] = true;
  clean.ledger.push({ seq: clean.ledger.length + 1, type: ledgerType });
  return { ok: true, reason: null, consumed: ids, state: clean };
}

// 비밀 심연 목장 해금: 성물 3종 조합
export function unlockSecretCow(state, combo) {
  return unlock(state, combo, SECRET_RELIC_IDS, 'secretCow', 'unlock_secret_cow');
}

// 우버 3보스 트라이얼 해금: 열쇠 3종 조합
export function unlockUberTrial(state, combo) {
  return unlock(state, combo, UBER_KEY_IDS, 'uberTrial', 'unlock_uber_trial');
}

export function canUnlockSecretCow(state) {
  const clean = normalizeSecretCowState(state);
  return !!clean && !clean.unlocked.secretCow
    && SECRET_RELIC_IDS.every((id) => (clean.inventory[id] ?? 0) >= 1);
}

export function canUnlockUberTrial(state) {
  const clean = normalizeSecretCowState(state);
  return !!clean && !clean.unlocked.uberTrial
    && UBER_KEY_IDS.every((id) => (clean.inventory[id] ?? 0) >= 1);
}

// ---------- 참 굴림·처치 보상 ----------

// 결정론 참 굴림: rng 2회 (스킬 +2~3, 모든 저항 +10~20).
// 비정상 RNG면 null — 호출자는 처치 기록까지 포함해 무변경 거부한다.
export function rollCharm(bossId, rng) {
  const boss = getUberBoss(bossId);
  if (!boss) return null;
  const a = drawRng(rng);
  if (a === null) return null;
  const b = drawRng(rng);
  if (b === null) return null;
  return {
    charmId: boss.charmId,
    bossId: boss.id,
    skillBonus: CHARM_SKILL_MIN + Math.floor(a * (CHARM_SKILL_MAX - CHARM_SKILL_MIN + 1)),
    allResist: CHARM_RESIST_MIN + Math.floor(b * (CHARM_RESIST_MAX - CHARM_RESIST_MIN + 1)),
  };
}

// 자동 killId: 처치 수+1에서 시작하되, 명시 ID가 이미 점유한 후보는
// 건너뛴다. 명시 ID와 자동 ID가 섞여도 최종 ID는 원장에 없는 값만 쓴다.
function nextAutoKillId(clean, boss) {
  const used = new Set(
    clean.ledger.filter((e) => e.type === 'kill').map((e) => e.killId),
  );
  let n = (clean.kills[boss.id] ?? 0) + 1;
  let candidate = `kill:${boss.id}:${n}`;
  while (used.has(candidate)) {
    n += 1;
    candidate = `kill:${boss.id}:${n}`;
  }
  return candidate;
}

// 우버 보스 처치 기록 + 최초 처치 시 참 지급 (원자적).
// options.killId: 처치 이벤트 고유 id. 같은 killId 재전송은 멱등 무변경,
// 다른 보스에 재사용하면 거부. 생략하면 기존 원장 ID와 충돌하지 않는
// 결정론 자동 ID를 생성한다 (명시 ID가 자동 후보를 점유했으면 건너뜀).
// 이미 보상받은 보스의 재처치는 처치 수만 오르고 참은 다시 지급되지 않으며
// RNG도 소비하지 않는다.
export function recordUberKill(state, bossId, rng, options) {
  const clean = normalizeSecretCowState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', state };
  const boss = getUberBoss(bossId);
  if (!boss) return { ok: false, reason: 'unknown_boss', state: clean };
  if (options !== undefined
    && (!isPlainObject(options) || !hasOnlyKeys(options, new Set(['killId'])))) {
    return { ok: false, reason: 'invalid_options', state: clean };
  }
  const givenKillId = options?.killId;
  if (givenKillId !== undefined && !isValidId(givenKillId)) {
    return { ok: false, reason: 'invalid_kill_id', state: clean };
  }
  if (!clean.unlocked.uberTrial) {
    return { ok: false, reason: 'trial_locked', state: clean };
  }

  if (givenKillId !== undefined) {
    const prior = clean.ledger.find((e) => e.type === 'kill' && e.killId === givenKillId);
    if (prior) {
      if (prior.bossId !== boss.id) {
        return { ok: false, reason: 'kill_id_conflict', state: clean };
      }
      // 저장·재로드 후 같은 처치 재전송: 보상·처치 수 모두 그대로
      const charm = clean.charms.find((c) => c.bossId === boss.id) ?? null;
      return {
        ok: true, reason: null, duplicate: true, rewarded: false,
        killId: givenKillId, charm, state: clean,
      };
    }
  }

  const alreadyRewarded = clean.ledger.some(
    (e) => e.type === 'charm_reward' && e.bossId === boss.id,
  );

  // 기록 전에 최종 ID를 확정하고 충돌을 검사한다: 자동 ID는 점유된
  // 후보를 건너뛰므로, ok:true인데 저장본이 무효가 되는 경우가 없다.
  const killId = givenKillId ?? nextAutoKillId(clean, boss);
  if (clean.ledger.some((e) => e.type === 'kill' && e.killId === killId)) {
    return { ok: false, reason: 'kill_id_conflict', state: clean };
  }

  // 최초 처치는 참 굴림이 성공해야만 처치까지 기록한다 (원자적).
  let charm = null;
  if (!alreadyRewarded) {
    charm = rollCharm(boss.id, rng);
    if (!charm) return { ok: false, reason: 'invalid_rng', state: clean };
  }

  clean.kills[boss.id] = (clean.kills[boss.id] ?? 0) + 1;
  clean.ledger.push({
    seq: clean.ledger.length + 1, type: 'kill', bossId: boss.id, killId,
  });
  if (charm) {
    clean.charms.push(charm);
    clean.inventory[charm.charmId] = 1;
    clean.ledger.push({
      seq: clean.ledger.length + 1, type: 'charm_reward',
      bossId: boss.id, killId, charmId: charm.charmId,
    });
  }
  // 최종 방어: 반환 state는 반드시 정규화(저장·재로드 검증)를 통과한다.
  const verified = normalizeSecretCowState(clean);
  if (!verified) {
    return { ok: false, reason: 'kill_id_conflict', state: normalizeSecretCowState(state) };
  }
  return {
    ok: true, reason: null, duplicate: false, rewarded: !!charm,
    killId, charm, state: verified,
  };
}

// ---------- 참 패시브 (순수 함수) ----------

// state 또는 참 배열에서 패시브 총합을 계산한다.
// 동일 charmId 중복: 최고 1개(스킬 우선, 동률이면 저항)만 적용.
// 서로 다른 보스 참: 합산하되 캡 적용. 오염 입력이면 null.
export function charmPassiveBonus(stateOrCharms) {
  let charms;
  if (Array.isArray(stateOrCharms)) {
    charms = [];
    for (const raw of stateOrCharms) {
      const charm = normalizeCharm(raw);
      if (!charm) return null;
      charms.push(charm);
    }
  } else {
    const clean = normalizeSecretCowState(stateOrCharms);
    if (!clean) return null;
    charms = clean.charms;
  }
  const bestByCharm = new Map();
  const ignoredCharmIds = [];
  for (const charm of charms) {
    const prev = bestByCharm.get(charm.charmId);
    if (!prev) {
      bestByCharm.set(charm.charmId, charm);
    } else {
      ignoredCharmIds.push(charm.charmId);
      if (charm.skillBonus > prev.skillBonus
        || (charm.skillBonus === prev.skillBonus && charm.allResist > prev.allResist)) {
        bestByCharm.set(charm.charmId, charm);
      }
    }
  }
  let skill = 0;
  let resist = 0;
  for (const charm of bestByCharm.values()) {
    skill += charm.skillBonus;
    resist += charm.allResist;
  }
  return {
    skillBonus: Math.min(skill, CHARM_SKILL_CAP),
    allResist: Math.min(resist, CHARM_RESIST_CAP),
    appliedCharmIds: [...bestByCharm.keys()],
    ignoredCharmIds,
  };
}

// 기본 스탯에 참 패시브 반영: { skills:{이름:레벨}, resistances:{속성:값} }
// 입력 무변경, 새 객체 반환. NaN/오염 입력이면 null.
export function applyCharmPassives(baseStats, stateOrCharms) {
  if (!isPlainObject(baseStats)
    || !hasOnlyKeys(baseStats, new Set(['skills', 'resistances']))) return null;
  const bonus = charmPassiveBonus(stateOrCharms);
  if (!bonus) return null;
  const skills = {};
  if (baseStats.skills !== undefined) {
    if (!isPlainObject(baseStats.skills)) return null;
    for (const [name, level] of Object.entries(baseStats.skills)) {
      if (POLLUTED_KEYS.has(name) || typeof level !== 'number'
        || !Number.isFinite(level) || level < 0) return null;
      skills[name] = level + bonus.skillBonus;
    }
  }
  const resistances = {};
  if (baseStats.resistances !== undefined) {
    if (!isPlainObject(baseStats.resistances)) return null;
    for (const [name, value] of Object.entries(baseStats.resistances)) {
      if (POLLUTED_KEYS.has(name) || typeof value !== 'number'
        || !Number.isFinite(value)) return null;
      resistances[name] = value + bonus.allResist;
    }
  }
  return { skills, resistances, bonus };
}
