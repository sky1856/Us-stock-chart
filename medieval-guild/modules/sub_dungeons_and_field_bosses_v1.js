// sub_dungeons_and_field_bosses_v1 — 서브 던전 2종(일일 리셋) + 필드 보스 4종 (순수 모듈)
// 로컬 전용 신규 모듈. 기존 파일 무수정. DOM/Math.random/네트워크 없음. 오염 입력 fail-closed.
// 숫자는 테스트 가설이며 본편 통합·밸런스·실기기 검증 전이다.
// 시간은 호출자가 nowMs(epoch ms)로 주입한다. 모듈은 시계를 읽지 않는다.
// 보상 정책(닷 보완): 실제 완료 영수증(completion receipt)과 그 owner와 일치하는
// claimant ownerId가 없으면 보상을 거부한다. 영수증은 호스트가 실제 완료 시점에만
// 발급하는 정본 보상 이벤트이며, claimId가 그 이벤트 ID다. 순수 모듈은 평문 객체의
// 발급 진위를 암호학적으로 검증할 수 없으므로, 통합 시 클라이언트가 만든 영수증을
// 그대로 신뢰해서는 안 되고 호스트/서버가 발급·보관해야 한다.
// 일일 리셋은 이용 횟수(entries/clears/fieldBossClaims/pendingSessions)만 초기화한다.
// ownerId는 state 생성 시 고정되며 리셋·체크포인트로 바뀌지 않는다.
// 원장 정책(요리 모듈과 통일): 정본은 호스트 원장(host ledger)이고 모듈의
// claimLedger는 최근 소비 윈도우(최대 512건)일 뿐이다. 영수증/claim 기록은
// 삭제하지 않는다 — 호스트가 자기 원장에 보관 완료를 확인한 체크포인트
// (applyLedgerCheckpoint, throughSeq 워터마크)를 제시할 때만 워터마크 이하의
// 로컬 윈도우 항목을 정리한다. 워터마크 이하 seq의 영수증 재제시는 영원히
// 거부되므로 정리 후에도 재지급이 불가능하고, 호스트가 새 seq를 발급하는
// 신규 보상은 캡에 막히지 않는다. 호스트는 같은 claimId/receiptId를 새 seq로
// 재발급해서는 안 되며, 체크포인트는 그 이하 seq가 전부 소비·보관된 뒤에만
// 전진시킨다. receiptId와 claimId는 같은 apply에서 동시 소비된다.
// 세션: 던전 입장이 sessionId를 pendingSessions에 고정하고 클리어 영수증의
// sessionId가 그 세션과 일치해야 하며, 필드보스는 영수증 sessionId와 청구
// sessionId가 일치해야 한다.

export const MODULE_ID = 'sub_dungeons_and_field_bosses_v1';
export const VERSION = '3.0.0'; // owner 고정·세션·호스트 원장 체크포인트 계약(호출 규격 변경)

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'unverified',
  render: 'unverified',
  device: 'unverified',
});

// 일일 리셋 기준: KST(UTC+9) 매일 05:00. opts로 덮을 수 있으나 범위 검증한다.
export const DAILY_RESET = Object.freeze({ tzOffsetMinutes: 540, resetHour: 5 });

export const LIMITS = Object.freeze({
  maxHp: 500000, maxAtk: 20000, maxDef: 10000,
  maxSilver: 5000, maxXp: 20000, minLevel: 1, maxLevel: 60,
  maxDailyEntryLimit: 5, maxPartySize: 6, maxStagesPerDungeon: 6,
  maxEnemyCountPerStage: 40, maxRespawnMinutes: 1440, maxEnrageSeconds: 3600,
  maxClaimedIds: 512, // 로컬 소비 윈도우 캡(정본은 호스트 원장, 체크포인트로 정리)
  maxNowMs: 4102444800000, // 2100-01-01T00:00:00Z
});

// 요리 모듈과 통일한 원장 정책: 정본=호스트 원장, 로컬은 윈도우, 삭제 금지.
export const LEDGER_POLICY = Object.freeze({
  canonicalStore: 'host-ledger',
  localWindowCap: LIMITS.maxClaimedIds,
  pruneOnlyAfterHostCheckpoint: true,
  receiptDeletionForbidden: true,
  watermarkRejectsReplay: true,
  hostMustNotReissueConsumedIds: true,
});

// 확정 명단(닷 보완): 순서 포함 정확히 일치해야 카탈로그가 유효하다.
export const CONFIRMED_ROSTER = Object.freeze({
  dungeonIds: Object.freeze(['hidden_vein_cave', 'forgotten_underground_cemetery']),
  dungeonNamesKo: Object.freeze(['숨겨진 광맥 굴', '잊혀진 지하 묘지']),
  fieldBossIds: Object.freeze(['ash_fang', 'red_pickaxe_giant', 'swamp_black_knight', 'ash_commander']),
  fieldBossNamesKo: Object.freeze(['잿빛 송곳니', '녹슨 곡괭이 거인', '늪의 흑기사', '잿빛 사령관']),
});

const ID_RE = /^[a-z][a-z0-9_]{2,63}$/;
const CLAIM_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/;
const NAME_KO_RE = /^[가-힣0-9][가-힣0-9 ·]*$/;
const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

// 서브 던전 2종: 일일 입장 제한 + 첫 클리어 보너스. 리셋 시각이 지나면 카운트 초기화.
export const DUNGEONS = Object.freeze([
  {
    id: 'hidden_vein_cave', nameKo: '숨겨진 광맥 굴', theme: 'hidden_vein_cave',
    recommendedLevel: 18, dailyEntryLimit: 2, partySizeMax: 4,
    stages: [
      { id: 'vein_cave_1_entrance', nameKo: '무너진 입구', order: 1, enemyCount: 12, eliteId: null },
      { id: 'vein_cave_2_gallery', nameKo: '광맥 갱도', order: 2, enemyCount: 16, eliteId: 'vein_brute' },
      { id: 'vein_cave_3_deep_mine', nameKo: '깊은 채굴장', order: 3, enemyCount: 10, eliteId: null },
    ],
    boss: { id: 'vein_guardian_golem', nameKo: '광맥 수호 골렘', hp: 38000, atk: 920, def: 410, phasePcts: [70, 40, 15] },
    clearReward: { silver: 650, xp: 2600 },
    firstClearBonus: { silver: 300, xp: 1200 },
  },
  {
    id: 'forgotten_underground_cemetery', nameKo: '잊혀진 지하 묘지', theme: 'underground_cemetery',
    recommendedLevel: 26, dailyEntryLimit: 1, partySizeMax: 4,
    stages: [
      { id: 'cemetery_1_burial_chamber', nameKo: '잊혀진 묘실', order: 1, enemyCount: 14, eliteId: null },
      { id: 'cemetery_2_ossuary', nameKo: '지하 납골당', order: 2, enemyCount: 18, eliteId: 'grave_acolyte' },
      { id: 'cemetery_3_sealed_graveyard', nameKo: '봉인된 묘역', order: 3, enemyCount: 12, eliteId: 'grave_acolyte' },
      { id: 'cemetery_4_abyss_gate', nameKo: '심연의 묘문', order: 4, enemyCount: 8, eliteId: null },
    ],
    boss: { id: 'cemetery_warden', nameKo: '묘지 파수장', hp: 72000, atk: 1340, def: 520, phasePcts: [70, 40, 15] },
    clearReward: { silver: 1100, xp: 4600 },
    firstClearBonus: { silver: 500, xp: 2000 },
  },
].map((d) => Object.freeze({
  ...d,
  stages: Object.freeze(d.stages.map((s) => Object.freeze({ ...s }))),
  boss: Object.freeze({ ...d.boss, phasePcts: Object.freeze([...d.boss.phasePcts]) }),
  clearReward: Object.freeze({ ...d.clearReward }),
  firstClearBonus: Object.freeze({ ...d.firstClearBonus }),
})));

// 필드 보스 4종(확정 명단): 처치 후 respawnMinutes 뒤 재등장. 기여도 구간별 보상, 보스별 일일 보상 1회.
export const FIELD_BOSSES = Object.freeze([
  {
    id: 'ash_fang', nameKo: '잿빛 송곳니', zone: 'ash_wasteland', level: 20,
    hp: 54000, atk: 1010, def: 380, respawnMinutes: 120, enrageSeconds: 600,
    phasePcts: [70, 40, 15], dailyRewardCap: 1,
    rewardTiers: [
      { minContributionPct: 30, silver: 900, xp: 3600 },
      { minContributionPct: 15, silver: 600, xp: 2400 },
      { minContributionPct: 5, silver: 350, xp: 1400 },
      { minContributionPct: 1, silver: 150, xp: 600 },
    ],
  },
  {
    id: 'red_pickaxe_giant', nameKo: '녹슨 곡괭이 거인', zone: 'swamp', level: 28,
    hp: 96000, atk: 1420, def: 500, respawnMinutes: 180, enrageSeconds: 600,
    phasePcts: [70, 40, 15], dailyRewardCap: 1,
    rewardTiers: [
      { minContributionPct: 30, silver: 1300, xp: 5400 },
      { minContributionPct: 15, silver: 900, xp: 3700 },
      { minContributionPct: 5, silver: 520, xp: 2100 },
      { minContributionPct: 1, silver: 220, xp: 900 },
    ],
  },
  {
    id: 'swamp_black_knight', nameKo: '늪의 흑기사', zone: 'swamp', level: 36,
    hp: 158000, atk: 1880, def: 640, respawnMinutes: 240, enrageSeconds: 540,
    phasePcts: [70, 40, 15], dailyRewardCap: 1,
    rewardTiers: [
      { minContributionPct: 30, silver: 1800, xp: 7600 },
      { minContributionPct: 15, silver: 1250, xp: 5200 },
      { minContributionPct: 5, silver: 720, xp: 3000 },
      { minContributionPct: 1, silver: 300, xp: 1250 },
    ],
  },
  {
    id: 'ash_commander', nameKo: '잿빛 사령관', zone: 'ash_marsh', level: 44,
    hp: 246000, atk: 2410, def: 810, respawnMinutes: 360, enrageSeconds: 480,
    phasePcts: [70, 40, 15], dailyRewardCap: 1,
    rewardTiers: [
      { minContributionPct: 30, silver: 2500, xp: 10800 },
      { minContributionPct: 15, silver: 1750, xp: 7500 },
      { minContributionPct: 5, silver: 1000, xp: 4300 },
      { minContributionPct: 1, silver: 420, xp: 1800 },
    ],
  },
].map((b) => Object.freeze({
  ...b,
  phasePcts: Object.freeze([...b.phasePcts]),
  rewardTiers: Object.freeze(b.rewardTiers.map((t) => Object.freeze({ ...t }))),
})));

export const CATALOG = Object.freeze({ dungeons: DUNGEONS, fieldBosses: FIELD_BOSSES });

// --- descriptor 스냅샷: getter를 실행하지 않고 값만 읽는다 (오염 입력 fail-closed) ---
function snapshot(value, depth = 0) {
  if (value === null || typeof value !== 'object') return value;
  if (depth > 8) throw new Error('too-deep');
  if (Array.isArray(value)) {
    const out = new Array(value.length);
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, i);
      if (!d) throw new Error('sparse');
      if (!('value' in d)) throw new Error('accessor');
      out[i] = snapshot(d.value, depth + 1);
    }
    return out;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) throw new Error('not-plain');
  const out = {};
  for (const key of Object.keys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) throw new Error('accessor');
    out[key] = snapshot(d.value, depth + 1);
  }
  return out;
}

const isInt = (v) => Number.isInteger(v);
const inRange = (v, lo, hi) => isInt(v) && v >= lo && v <= hi;
const exactKeys = (obj, keys) => {
  const ks = Object.keys(obj);
  return ks.length === keys.length && keys.every((k) => Object.hasOwn(obj, k));
};
const validNameKo = (v) => typeof v === 'string' && v.length >= 2 && v.length <= 40 && NAME_KO_RE.test(v);
const validReward = (r) => r !== null && typeof r === 'object' && !Array.isArray(r)
  && exactKeys(r, ['silver', 'xp'])
  && inRange(r.silver, 0, LIMITS.maxSilver) && inRange(r.xp, 0, LIMITS.maxXp)
  && (r.silver > 0 || r.xp > 0);
const validPhasePcts = (p) => Array.isArray(p) && p.length >= 2 && p.length <= 4
  && p.every((v, i) => inRange(v, 1, 99) && (i === 0 || v < p[i - 1]));
const validCombat = (c) => inRange(c.hp, 1, LIMITS.maxHp)
  && inRange(c.atk, 1, LIMITS.maxAtk) && inRange(c.def, 0, LIMITS.maxDef);

// --- 카탈로그 검증 ---
export function validateCatalog(catalog = CATALOG) {
  const errors = [];
  let c;
  try { c = snapshot(catalog); } catch { return { ok: false, errors: ['snapshot-failed'] }; }
  if (c === null || typeof c !== 'object' || Array.isArray(c) || !exactKeys(c, ['dungeons', 'fieldBosses'])) {
    return { ok: false, errors: ['catalog-shape'] };
  }
  if (!Array.isArray(c.dungeons) || c.dungeons.length !== 2) errors.push('dungeon-count');
  if (!Array.isArray(c.fieldBosses) || c.fieldBosses.length !== 4) errors.push('field-boss-count');
  if (errors.length) return { ok: false, errors };

  // 확정 명단: id·이름·순서가 정확히 일치하지 않으면 거부 (임의 개명/교체 방지)
  const rosterEq = (list, key, expected) => list.every((item, i) =>
    item !== null && typeof item === 'object' && !Array.isArray(item) && item[key] === expected[i]);
  if (!rosterEq(c.dungeons, 'id', CONFIRMED_ROSTER.dungeonIds)
    || !rosterEq(c.dungeons, 'nameKo', CONFIRMED_ROSTER.dungeonNamesKo)) {
    errors.push('confirmed-roster-dungeons');
  }
  if (!rosterEq(c.fieldBosses, 'id', CONFIRMED_ROSTER.fieldBossIds)
    || !rosterEq(c.fieldBosses, 'nameKo', CONFIRMED_ROSTER.fieldBossNamesKo)) {
    errors.push('confirmed-roster-field-bosses');
  }

  const seenIds = new Set();
  const claimId = (id, label) => {
    if (typeof id !== 'string' || !ID_RE.test(id)) { errors.push(`${label}-id`); return; }
    if (seenIds.has(id)) errors.push(`${label}-id-duplicate`);
    seenIds.add(id);
  };

  for (const d of c.dungeons) {
    if (d === null || typeof d !== 'object' || Array.isArray(d)
      || !exactKeys(d, ['id', 'nameKo', 'theme', 'recommendedLevel', 'dailyEntryLimit',
        'partySizeMax', 'stages', 'boss', 'clearReward', 'firstClearBonus'])) {
      errors.push('dungeon-shape'); continue;
    }
    claimId(d.id, 'dungeon');
    if (!validNameKo(d.nameKo)) errors.push('dungeon-name');
    if (typeof d.theme !== 'string' || !ID_RE.test(d.theme)) errors.push('dungeon-theme');
    if (!inRange(d.recommendedLevel, LIMITS.minLevel, LIMITS.maxLevel)) errors.push('dungeon-level');
    if (!inRange(d.dailyEntryLimit, 1, LIMITS.maxDailyEntryLimit)) errors.push('dungeon-entry-limit');
    if (!inRange(d.partySizeMax, 1, LIMITS.maxPartySize)) errors.push('dungeon-party-size');
    if (!Array.isArray(d.stages) || d.stages.length < 1 || d.stages.length > LIMITS.maxStagesPerDungeon) {
      errors.push('dungeon-stages');
    } else {
      d.stages.forEach((s, i) => {
        if (s === null || typeof s !== 'object' || Array.isArray(s)
          || !exactKeys(s, ['id', 'nameKo', 'order', 'enemyCount', 'eliteId'])) {
          errors.push('stage-shape'); return;
        }
        claimId(s.id, 'stage');
        if (!validNameKo(s.nameKo)) errors.push('stage-name');
        if (s.order !== i + 1) errors.push('stage-order');
        if (!inRange(s.enemyCount, 1, LIMITS.maxEnemyCountPerStage)) errors.push('stage-enemy-count');
        if (s.eliteId !== null && (typeof s.eliteId !== 'string' || !ID_RE.test(s.eliteId))) {
          errors.push('stage-elite-id');
        }
      });
    }
    const b = d.boss;
    if (b === null || typeof b !== 'object' || Array.isArray(b)
      || !exactKeys(b, ['id', 'nameKo', 'hp', 'atk', 'def', 'phasePcts'])) {
      errors.push('dungeon-boss-shape');
    } else {
      claimId(b.id, 'dungeon-boss');
      if (!validNameKo(b.nameKo)) errors.push('dungeon-boss-name');
      if (!validCombat(b)) errors.push('dungeon-boss-combat');
      if (!validPhasePcts(b.phasePcts)) errors.push('dungeon-boss-phases');
    }
    if (!validReward(d.clearReward)) errors.push('dungeon-clear-reward');
    if (!validReward(d.firstClearBonus)) errors.push('dungeon-first-clear-bonus');
    if (validReward(d.clearReward) && validReward(d.firstClearBonus)
      && (d.firstClearBonus.silver > d.clearReward.silver || d.firstClearBonus.xp > d.clearReward.xp)) {
      errors.push('first-clear-bonus-exceeds-clear');
    }
  }

  let prevLevel = 0; let prevHp = 0;
  for (const b of c.fieldBosses) {
    if (b === null || typeof b !== 'object' || Array.isArray(b)
      || !exactKeys(b, ['id', 'nameKo', 'zone', 'level', 'hp', 'atk', 'def',
        'respawnMinutes', 'enrageSeconds', 'phasePcts', 'dailyRewardCap', 'rewardTiers'])) {
      errors.push('field-boss-shape'); continue;
    }
    claimId(b.id, 'field-boss');
    if (!validNameKo(b.nameKo)) errors.push('field-boss-name');
    if (typeof b.zone !== 'string' || !ID_RE.test(b.zone)) errors.push('field-boss-zone');
    if (!inRange(b.level, LIMITS.minLevel, LIMITS.maxLevel)) errors.push('field-boss-level');
    if (!validCombat(b)) errors.push('field-boss-combat');
    if (!inRange(b.respawnMinutes, 1, LIMITS.maxRespawnMinutes)) errors.push('field-boss-respawn');
    if (!inRange(b.enrageSeconds, 30, LIMITS.maxEnrageSeconds)) errors.push('field-boss-enrage');
    if (!validPhasePcts(b.phasePcts)) errors.push('field-boss-phases');
    if (!inRange(b.dailyRewardCap, 1, LIMITS.maxDailyEntryLimit)) errors.push('field-boss-daily-cap');
    // 레벨 오름차순 정렬 + HP 단조 증가 (난이도 순서 보장)
    if (isInt(b.level) && b.level <= prevLevel) errors.push('field-boss-level-order');
    if (isInt(b.hp) && b.hp <= prevHp) errors.push('field-boss-hp-order');
    if (isInt(b.level)) prevLevel = b.level;
    if (isInt(b.hp)) prevHp = b.hp;
    if (!Array.isArray(b.rewardTiers) || b.rewardTiers.length < 1 || b.rewardTiers.length > 6) {
      errors.push('reward-tiers');
    } else {
      b.rewardTiers.forEach((t, i) => {
        if (t === null || typeof t !== 'object' || Array.isArray(t)
          || !exactKeys(t, ['minContributionPct', 'silver', 'xp'])) {
          errors.push('reward-tier-shape'); return;
        }
        if (!inRange(t.minContributionPct, 1, 100)) errors.push('reward-tier-pct');
        if (!validReward({ silver: t.silver, xp: t.xp })) errors.push('reward-tier-reward');
        const prev = b.rewardTiers[i - 1];
        if (i > 0 && prev && typeof prev === 'object') {
          if (!(t.minContributionPct < prev.minContributionPct)) errors.push('reward-tier-pct-order');
          if (!(t.silver <= prev.silver && t.xp <= prev.xp)) errors.push('reward-tier-reward-order');
        }
      });
    }
  }
  return { ok: errors.length === 0, errors };
}

const DUNGEON_BY_ID = new Map(DUNGEONS.map((d) => [d.id, d]));
const FIELD_BOSS_BY_ID = new Map(FIELD_BOSSES.map((b) => [b.id, b]));

export function getDungeon(id) {
  return typeof id === 'string' ? (DUNGEON_BY_ID.get(id) ?? null) : null;
}
export function getFieldBoss(id) {
  return typeof id === 'string' ? (FIELD_BOSS_BY_ID.get(id) ?? null) : null;
}
export function listDungeons() { return DUNGEONS; }
export function listFieldBosses() { return FIELD_BOSSES; }

// --- 일일 리셋 시간 계산 (순수: nowMs 주입) ---
function resolveResetOpts(opts) {
  if (opts === undefined) return { ...DAILY_RESET, ownerId: undefined, sessionId: undefined };
  let o;
  try { o = snapshot(opts); } catch { return null; }
  if (o === null || typeof o !== 'object' || Array.isArray(o)) return null;
  if (!Object.keys(o).every((k) => ['tzOffsetMinutes', 'resetHour', 'ownerId', 'sessionId'].includes(k))) return null;
  if (o.ownerId !== undefined && (typeof o.ownerId !== 'string' || !CLAIM_ID_RE.test(o.ownerId))) return null;
  if (o.sessionId !== undefined && (typeof o.sessionId !== 'string' || !CLAIM_ID_RE.test(o.sessionId))) return null;
  const tzOffsetMinutes = o.tzOffsetMinutes ?? DAILY_RESET.tzOffsetMinutes;
  const resetHour = o.resetHour ?? DAILY_RESET.resetHour;
  if (!inRange(tzOffsetMinutes, -720, 840)) return null;
  if (!inRange(resetHour, 0, 23)) return null;
  return { tzOffsetMinutes, resetHour, ownerId: o.ownerId, sessionId: o.sessionId };
}

const validNowMs = (v) => isInt(v) && v >= 0 && v <= LIMITS.maxNowMs;
const DAY_MS = 86400000;

// 리셋 경계를 반영한 "게임 날짜" 키. 리셋 시각 전이면 전날로 친다.
export function dailyKey(nowMs, opts) {
  const o = resolveResetOpts(opts);
  if (!o || !validNowMs(nowMs)) return null;
  const shifted = new Date(nowMs + o.tzOffsetMinutes * 60000 - o.resetHour * 3600000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function nextDailyResetMs(nowMs, opts) {
  const o = resolveResetOpts(opts);
  if (!o || !validNowMs(nowMs)) return null;
  const shiftedMs = nowMs + o.tzOffsetMinutes * 60000;
  const shifted = new Date(shiftedMs);
  let candidate = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(),
    shifted.getUTCDate(), o.resetHour, 0, 0, 0);
  if (candidate <= shiftedMs) candidate += DAY_MS;
  return candidate - o.tzOffsetMinutes * 60000;
}

export function msUntilDailyReset(nowMs, opts) {
  const next = nextDailyResetMs(nowMs, opts);
  return next === null ? null : next - nowMs;
}

// --- 일일 상태 ---
// state = { dayKey, ownerId, entries, clears, fieldBossClaims,
//           pendingSessions:{dungeonId:[sessionId]},
//           claimLedger:[{claimId, receiptId, seq}],
//           ledgerCheckpoint:{throughSeq, checkpointId}|null }
// ownerId는 생성 시 고정된다. claimLedger는 호스트 원장의 로컬 소비 윈도우이며
// 일일 리셋 후에도 보존된다. 체크포인트 워터마크 이하 항목만 로컬에서 정리할
// 수 있고(호스트 원장 보관 확인 후), 그 이하 seq 재제시는 워터마크가 막는다.
export function createDailyState(dayKey, ownerId) {
  if (typeof dayKey !== 'string' || !DAY_KEY_RE.test(dayKey)) return null;
  if (typeof ownerId !== 'string' || !CLAIM_ID_RE.test(ownerId)) return null;
  return {
    dayKey, ownerId, entries: {}, clears: {}, fieldBossClaims: {},
    pendingSessions: {}, claimLedger: [], ledgerCheckpoint: null,
  };
}

const validCheckpoint = (c) => c === null || (c !== null && typeof c === 'object' && !Array.isArray(c)
  && exactKeys(c, ['throughSeq', 'checkpointId'])
  && isInt(c.throughSeq) && c.throughSeq >= 0
  && typeof c.checkpointId === 'string' && CLAIM_ID_RE.test(c.checkpointId));

function validateStateShape(s) {
  if (s === null || typeof s !== 'object' || Array.isArray(s)
    || !exactKeys(s, ['dayKey', 'ownerId', 'entries', 'clears', 'fieldBossClaims',
      'pendingSessions', 'claimLedger', 'ledgerCheckpoint'])) return false;
  if (typeof s.dayKey !== 'string' || !DAY_KEY_RE.test(s.dayKey)) return false;
  if (typeof s.ownerId !== 'string' || !CLAIM_ID_RE.test(s.ownerId)) return false;
  const [y, m, d] = s.dayKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return false;
  for (const field of ['entries', 'clears', 'fieldBossClaims', 'pendingSessions']) {
    const v = s[field];
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  }
  for (const [id, n] of Object.entries(s.entries)) {
    const dg = DUNGEON_BY_ID.get(id);
    if (!dg || !inRange(n, 0, dg.dailyEntryLimit)) return false;
  }
  for (const [id, n] of Object.entries(s.clears)) {
    const dg = DUNGEON_BY_ID.get(id);
    if (!dg || !inRange(n, 0, dg.dailyEntryLimit)) return false;
    if (n > (s.entries[id] ?? 0)) return false; // 클리어는 입장이 선행
  }
  for (const [id, n] of Object.entries(s.fieldBossClaims)) {
    const fb = FIELD_BOSS_BY_ID.get(id);
    if (!fb || !inRange(n, 0, fb.dailyRewardCap)) return false;
  }
  // pending 세션 수 = 입장-클리어 (세션은 입장에서 고정, 클리어에서 소비)
  for (const dg of DUNGEONS) {
    const pending = s.pendingSessions[dg.id];
    const expected = (s.entries[dg.id] ?? 0) - (s.clears[dg.id] ?? 0);
    if (pending === undefined) { if (expected !== 0) return false; continue; }
    if (!Array.isArray(pending) || pending.length !== expected) return false;
    if (!pending.every((x) => typeof x === 'string' && CLAIM_ID_RE.test(x))) return false;
    // 같은 호스트 세션으로 복수 입장 가능(항목 수=미소비 입장 수)
  }
  if (!Object.keys(s.pendingSessions).every((id) => DUNGEON_BY_ID.has(id))) return false;
  if (!validCheckpoint(s.ledgerCheckpoint)) return false;
  const watermark = s.ledgerCheckpoint?.throughSeq ?? 0;
  if (!Array.isArray(s.claimLedger) || s.claimLedger.length > LIMITS.maxClaimedIds) return false;
  const seenClaim = new Set(); const seenReceipt = new Set(); const seenSeq = new Set();
  for (const e of s.claimLedger) {
    if (e === null || typeof e !== 'object' || Array.isArray(e)
      || !exactKeys(e, ['claimId', 'receiptId', 'seq'])) return false;
    if (typeof e.claimId !== 'string' || !CLAIM_ID_RE.test(e.claimId)
      || typeof e.receiptId !== 'string' || !CLAIM_ID_RE.test(e.receiptId)
      || !isInt(e.seq) || e.seq <= watermark) return false;
    if (seenClaim.has(e.claimId) || seenReceipt.has(e.receiptId) || seenSeq.has(e.seq)) return false;
    seenClaim.add(e.claimId); seenReceipt.add(e.receiptId); seenSeq.add(e.seq);
  }
  return true;
}

// 유효한 상태를 오늘 기준으로 정규화. 지난 날짜면 리셋된 새 상태, 미래 날짜면 null(fail-closed).
// state가 없으면 opts.ownerId로 owner를 고정해 새로 만든다(owner 없으면 null).
function normalizeState(state, nowMs, opts) {
  const today = dailyKey(nowMs, opts);
  const o = resolveResetOpts(opts);
  if (today === null || !o) return null;
  if (state === null || state === undefined) {
    const created = createDailyState(today, o.ownerId);
    return created ? { state: created, dayKey: today, wasReset: true } : null;
  }
  let s;
  try { s = snapshot(state); } catch { return null; }
  if (!validateStateShape(s)) return null;
  if (s.dayKey > today) return null;
  if (s.dayKey < today) {
    // 리셋은 이용 횟수만: owner·소비 윈도우·체크포인트는 그대로 이월한다.
    const next = createDailyState(today, s.ownerId);
    next.claimLedger = s.claimLedger.map((e) => ({ ...e }));
    next.ledgerCheckpoint = s.ledgerCheckpoint ? { ...s.ledgerCheckpoint } : null;
    return { state: next, dayKey: today, wasReset: true };
  }
  return { state: s, dayKey: today, wasReset: false };
}

// owner/세션 바인딩 검사: opts.ownerId는 고정 owner와, opts.sessionId는 필수.
function checkBinding(norm, opts) {
  const o = resolveResetOpts(opts);
  if (!o || o.ownerId === undefined) return 'missing-owner';
  if (o.ownerId !== norm.state.ownerId) return 'owner-mismatch';
  if (o.sessionId === undefined) return 'missing-session';
  return null;
}

const fail = (reason, extra = {}) => ({ ok: false, reason, ...extra });

// --- 서브 던전 입장/클리어 ---
export function planDungeonEntry(state, dungeonId, nowMs, opts) {
  const dg = getDungeon(dungeonId);
  if (!dg) return fail('unknown-dungeon');
  const norm = normalizeState(state, nowMs, opts);
  if (!norm) return fail('invalid-state-or-time');
  const bind = checkBinding(norm, opts);
  if (bind) return fail(bind, { dungeonId, dayKey: norm.dayKey });
  const o = resolveResetOpts(opts);
  const usedToday = norm.state.entries[dungeonId] ?? 0;
  const remainingToday = dg.dailyEntryLimit - usedToday;
  const base = {
    dungeonId, dayKey: norm.dayKey, wasReset: norm.wasReset,
    ownerId: norm.state.ownerId, sessionId: o.sessionId,
    usedToday, remainingToday, dailyEntryLimit: dg.dailyEntryLimit,
    resetsAtMs: nextDailyResetMs(nowMs, opts),
  };
  if (remainingToday <= 0) return fail('daily-entry-limit', base);
  return { ok: true, reason: 'ok', ...base };
}

export function applyDungeonEntry(state, dungeonId, nowMs, opts) {
  const plan = planDungeonEntry(state, dungeonId, nowMs, opts);
  if (!plan.ok) return { ...plan, state: null };
  const norm = normalizeState(state, nowMs, opts);
  const next = norm.state;
  next.entries[dungeonId] = (next.entries[dungeonId] ?? 0) + 1;
  next.pendingSessions[dungeonId] = [...(next.pendingSessions[dungeonId] ?? []), plan.sessionId];
  return {
    ...plan, state: next,
    usedToday: next.entries[dungeonId],
    remainingToday: plan.dailyEntryLimit - next.entries[dungeonId],
  };
}

// --- 완료 영수증 검증 ---
// receipt = { receiptId, claimId, ownerId, sessionId, ledgerSeq, kind, targetId, completedAtMs }
// ledgerSeq는 호스트 원장이 owner별로 단조 발급하는 순번이다.
// 필드 보스 영수증은 contributionPct를 추가로 포함한다(기여도는 호출자 신고가 아니라
// 영수증에 기록된 값을 쓴다). kind: 'dungeon_clear' | 'field_boss_defeat'.
// ownerId(청구자)는 영수증 ownerId와 정확히 일치해야 한다.
function validateReceipt(receipt, { kind, targetId, claimId, ownerId, nowMs }) {
  if (typeof ownerId !== 'string' || !CLAIM_ID_RE.test(ownerId)) {
    return { ok: false, reason: 'missing-owner' };
  }
  if (receipt === null || receipt === undefined) {
    return { ok: false, reason: 'missing-completion-receipt' };
  }
  let r;
  try { r = snapshot(receipt); } catch { return { ok: false, reason: 'invalid-completion-receipt' }; }
  if (r === null || typeof r !== 'object' || Array.isArray(r)) {
    return { ok: false, reason: 'invalid-completion-receipt' };
  }
  if (!Object.hasOwn(r, 'ownerId') || r.ownerId === null || r.ownerId === undefined || r.ownerId === '') {
    return { ok: false, reason: 'missing-owner' };
  }
  const keys = kind === 'field_boss_defeat'
    ? ['receiptId', 'claimId', 'ownerId', 'sessionId', 'ledgerSeq', 'kind', 'targetId', 'completedAtMs', 'contributionPct']
    : ['receiptId', 'claimId', 'ownerId', 'sessionId', 'ledgerSeq', 'kind', 'targetId', 'completedAtMs'];
  if (!exactKeys(r, keys)) return { ok: false, reason: 'invalid-completion-receipt' };
  if (typeof r.receiptId !== 'string' || !CLAIM_ID_RE.test(r.receiptId)
    || typeof r.claimId !== 'string' || !CLAIM_ID_RE.test(r.claimId)
    || typeof r.sessionId !== 'string' || !CLAIM_ID_RE.test(r.sessionId)
    || !isInt(r.ledgerSeq) || r.ledgerSeq < 1
    || typeof r.ownerId !== 'string' || !CLAIM_ID_RE.test(r.ownerId)) {
    return { ok: false, reason: 'invalid-completion-receipt' };
  }
  if (r.kind !== kind || r.targetId !== targetId || r.claimId !== claimId) {
    return { ok: false, reason: 'receipt-mismatch' };
  }
  if (r.ownerId !== ownerId) return { ok: false, reason: 'receipt-owner-mismatch' };
  if (!validNowMs(r.completedAtMs) || r.completedAtMs > nowMs) {
    return { ok: false, reason: 'invalid-completion-receipt' };
  }
  if (kind === 'field_boss_defeat'
    && (typeof r.contributionPct !== 'number' || !Number.isFinite(r.contributionPct)
      || r.contributionPct < 0 || r.contributionPct > 100)) {
    return { ok: false, reason: 'invalid-contribution' };
  }
  return { ok: true, receipt: r };
}

const NO_REWARD = Object.freeze({ silver: 0, xp: 0 });

// receipt+claim 동시소비 사전검사: 어느 한쪽이라도 이미 소비됐거나
// 체크포인트 워터마크 이하 seq면 거부한다(정리 후 재제시 포함).
function checkLedgerConsumption(state, receipt) {
  if (state.claimLedger.some((e) => e.claimId === receipt.claimId)) return 'duplicate-claim';
  if (state.claimLedger.some((e) => e.receiptId === receipt.receiptId)) return 'duplicate-receipt';
  if (receipt.ledgerSeq <= (state.ledgerCheckpoint?.throughSeq ?? 0)) return 'already-checkpointed';
  if (state.claimLedger.some((e) => e.seq === receipt.ledgerSeq)) return 'duplicate-ledger-seq';
  return null;
}
const ledgerFull = (state) => state.claimLedger.length >= LIMITS.maxClaimedIds;
const consumeLedger = (state, receipt) => {
  state.claimLedger.push({ claimId: receipt.claimId, receiptId: receipt.receiptId, seq: receipt.ledgerSeq });
};

// 호스트 체크포인트: 호스트 원장이 throughSeq 이하를 보관 완료했음을 확인한
// 경우에만 로컬 윈도우를 정리한다. 영수증 자체는 삭제하지 않으며(호스트 보관),
// 워터마크 이하 재제시는 checkLedgerConsumption이 영원히 거부한다.
export function applyLedgerCheckpoint(state, checkpoint, nowMs, opts) {
  const norm = normalizeState(state, nowMs, opts);
  if (!norm) return fail('invalid-state-or-time', { state: null });
  let c;
  try { c = snapshot(checkpoint); } catch { return fail('invalid-checkpoint', { state: null }); }
  if (c === null || typeof c !== 'object' || Array.isArray(c)
    || !exactKeys(c, ['checkpointId', 'ownerId', 'throughSeq'])
    || typeof c.checkpointId !== 'string' || !CLAIM_ID_RE.test(c.checkpointId)
    || !isInt(c.throughSeq) || c.throughSeq < 0) {
    return fail('invalid-checkpoint', { state: null });
  }
  if (c.ownerId !== norm.state.ownerId) return fail('owner-mismatch', { state: null });
  const watermark = norm.state.ledgerCheckpoint?.throughSeq ?? 0;
  if (c.throughSeq < watermark) return fail('checkpoint-regression', { state: null });
  const maxSeq = norm.state.claimLedger.reduce((m, e) => Math.max(m, e.seq), watermark);
  // Empty window: maxSeq === watermark, so any advance is beyond the
  // ledger (DOT counterexample: empty ledger + throughSeq=999999 must
  // not poison the watermark and reject the next legitimate seq).
  if (c.throughSeq > maxSeq) {
    return fail('checkpoint-beyond-ledger', { state: null });
  }
  // No arbitrary gap advance: the watermark may only move to a seq
  // actually present in the local window (or stay). Advancing over a
  // gap would silently mark unseen seqs as host-archived.
  if (c.throughSeq > watermark
    && !norm.state.claimLedger.some((e) => e.seq === c.throughSeq)) {
    return fail('checkpoint-gap', { state: null });
  }
  const next = norm.state;
  const before = next.claimLedger.length;
  next.claimLedger = next.claimLedger.filter((e) => e.seq > c.throughSeq);
  next.ledgerCheckpoint = { throughSeq: c.throughSeq, checkpointId: c.checkpointId };
  return {
    ok: true, reason: 'ok', state: next, ownerId: next.ownerId,
    ledgerCheckpoint: { ...next.ledgerCheckpoint },
    prunedCount: before - next.claimLedger.length,
    remainingCount: next.claimLedger.length,
  };
}

export function planDungeonClear(state, dungeonId, claimId, receipt, ownerId, nowMs, opts) {
  const dg = getDungeon(dungeonId);
  if (!dg) return fail('unknown-dungeon');
  if (typeof claimId !== 'string' || !CLAIM_ID_RE.test(claimId)) return fail('invalid-claim-id');
  const norm = normalizeState(state, nowMs, opts);
  if (!norm) return fail('invalid-state-or-time');
  const base = {
    dungeonId, claimId,
    ownerId: (typeof ownerId === 'string' && CLAIM_ID_RE.test(ownerId)) ? ownerId : null,
    dayKey: norm.dayKey, wasReset: norm.wasReset,
  };
  const bind = checkBinding(norm, opts);
  if (bind) return fail(bind, { ...base, reward: { ...NO_REWARD } });
  const v = validateReceipt(receipt, {
    kind: 'dungeon_clear', targetId: dungeonId, claimId, ownerId, nowMs,
  });
  if (!v.ok) return fail(v.reason, { ...base, reward: { ...NO_REWARD } });
  const o = resolveResetOpts(opts);
  const withReceipt = {
    ...base, receiptId: v.receipt.receiptId, sessionId: v.receipt.sessionId, ledgerSeq: v.receipt.ledgerSeq,
  };
  if (ownerId !== norm.state.ownerId) {
    return fail('owner-mismatch', { ...withReceipt, reward: { ...NO_REWARD } });
  }
  const consumed = checkLedgerConsumption(norm.state, v.receipt);
  if (consumed) return fail(consumed, { ...withReceipt, reward: { ...NO_REWARD } });
  const entries = norm.state.entries[dungeonId] ?? 0;
  const clears = norm.state.clears[dungeonId] ?? 0;
  if (entries <= clears) return fail('no-pending-entry', withReceipt);
  // 세션 고정: 입장 세션과 영수증/청구 세션이 모두 일치해야 한다.
  if (v.receipt.sessionId !== o.sessionId
    || !(norm.state.pendingSessions[dungeonId] ?? []).includes(v.receipt.sessionId)) {
    return fail('session-mismatch', { ...withReceipt, reward: { ...NO_REWARD } });
  }
  // 미소비 영수증이라도 지난 게임 날짜의 완료를 오늘 이용 횟수에 얹어 청구할 수 없다
  if (dailyKey(v.receipt.completedAtMs, opts) !== norm.dayKey) {
    return fail('receipt-not-current-day', { ...withReceipt, reward: { ...NO_REWARD } });
  }
  if (ledgerFull(norm.state)) {
    return fail('claim-ledger-full', {
      ...withReceipt, reward: { ...NO_REWARD }, requiresCheckpoint: true, localWindowCap: LIMITS.maxClaimedIds,
    });
  }
  const firstClearToday = clears === 0;
  const reward = {
    silver: dg.clearReward.silver + (firstClearToday ? dg.firstClearBonus.silver : 0),
    xp: dg.clearReward.xp + (firstClearToday ? dg.firstClearBonus.xp : 0),
  };
  return { ok: true, reason: 'ok', ...withReceipt, firstClearToday, reward };
}

export function applyDungeonClear(state, dungeonId, claimId, receipt, ownerId, nowMs, opts) {
  const plan = planDungeonClear(state, dungeonId, claimId, receipt, ownerId, nowMs, opts);
  if (!plan.ok) return { ...plan, state: null };
  const norm = normalizeState(state, nowMs, opts);
  const next = norm.state;
  next.clears[dungeonId] = (next.clears[dungeonId] ?? 0) + 1;
  const pending = [...(next.pendingSessions[dungeonId] ?? [])];
  pending.splice(pending.indexOf(plan.sessionId), 1);
  next.pendingSessions[dungeonId] = pending;
  if (next.pendingSessions[dungeonId].length === 0) delete next.pendingSessions[dungeonId];
  consumeLedger(next, { claimId, receiptId: plan.receiptId, ledgerSeq: plan.ledgerSeq });
  return { ...plan, state: next };
}

// --- 필드 보스 등장/보상 ---
export function planFieldBossStatus(bossId, lastDefeatedMs, nowMs) {
  const fb = getFieldBoss(bossId);
  if (!fb) return fail('unknown-field-boss');
  if (!validNowMs(nowMs)) return fail('invalid-time');
  if (lastDefeatedMs === null || lastDefeatedMs === undefined) {
    return { ok: true, reason: 'ok', bossId, alive: true, nextSpawnMs: null, msUntilSpawn: 0 };
  }
  if (!validNowMs(lastDefeatedMs) || lastDefeatedMs > nowMs) return fail('invalid-last-defeated');
  const nextSpawnMs = lastDefeatedMs + fb.respawnMinutes * 60000;
  const alive = nowMs >= nextSpawnMs;
  return {
    ok: true, reason: 'ok', bossId, alive,
    nextSpawnMs: alive ? null : nextSpawnMs,
    msUntilSpawn: alive ? 0 : nextSpawnMs - nowMs,
  };
}

export function planFieldBossReward(state, bossId, claimId, receipt, ownerId, nowMs, opts) {
  const fb = getFieldBoss(bossId);
  if (!fb) return fail('unknown-field-boss');
  if (typeof claimId !== 'string' || !CLAIM_ID_RE.test(claimId)) return fail('invalid-claim-id');
  const norm = normalizeState(state, nowMs, opts);
  if (!norm) return fail('invalid-state-or-time');
  const base = {
    bossId, claimId,
    ownerId: (typeof ownerId === 'string' && CLAIM_ID_RE.test(ownerId)) ? ownerId : null,
    dayKey: norm.dayKey, wasReset: norm.wasReset,
  };
  const bind = checkBinding(norm, opts);
  if (bind) return fail(bind, { ...base, reward: { ...NO_REWARD } });
  const v = validateReceipt(receipt, {
    kind: 'field_boss_defeat', targetId: bossId, claimId, ownerId, nowMs,
  });
  if (!v.ok) return fail(v.reason, { ...base, reward: { ...NO_REWARD } });
  const o = resolveResetOpts(opts);
  const withReceipt = {
    ...base, receiptId: v.receipt.receiptId, sessionId: v.receipt.sessionId, ledgerSeq: v.receipt.ledgerSeq,
  };
  if (ownerId !== norm.state.ownerId) {
    return fail('owner-mismatch', { ...withReceipt, reward: { ...NO_REWARD } });
  }
  const consumed = checkLedgerConsumption(norm.state, v.receipt);
  if (consumed) return fail(consumed, { ...withReceipt, reward: { ...NO_REWARD } });
  if (v.receipt.sessionId !== o.sessionId) {
    return fail('session-mismatch', { ...withReceipt, reward: { ...NO_REWARD } });
  }
  if (dailyKey(v.receipt.completedAtMs, opts) !== norm.dayKey) {
    return fail('receipt-not-current-day', { ...withReceipt, reward: { ...NO_REWARD } });
  }
  const claimedToday = norm.state.fieldBossClaims[bossId] ?? 0;
  if (claimedToday >= fb.dailyRewardCap) {
    return fail('daily-reward-cap', { ...withReceipt, claimedToday, dailyRewardCap: fb.dailyRewardCap });
  }
  const contributionPct = v.receipt.contributionPct;
  const tier = fb.rewardTiers.find((t) => contributionPct >= t.minContributionPct) ?? null;
  if (!tier) return fail('contribution-too-low', { ...withReceipt, reward: { ...NO_REWARD } });
  if (ledgerFull(norm.state)) {
    return fail('claim-ledger-full', {
      ...withReceipt, reward: { ...NO_REWARD }, requiresCheckpoint: true, localWindowCap: LIMITS.maxClaimedIds,
    });
  }
  return {
    ok: true, reason: 'ok', ...withReceipt,
    contributionPct,
    tierMinContributionPct: tier.minContributionPct,
    reward: { silver: tier.silver, xp: tier.xp },
    claimedToday, dailyRewardCap: fb.dailyRewardCap,
  };
}

export function applyFieldBossClaim(state, bossId, claimId, receipt, ownerId, nowMs, opts) {
  const plan = planFieldBossReward(state, bossId, claimId, receipt, ownerId, nowMs, opts);
  if (!plan.ok) return { ...plan, state: null };
  const norm = normalizeState(state, nowMs, opts);
  const next = norm.state;
  next.fieldBossClaims[bossId] = (next.fieldBossClaims[bossId] ?? 0) + 1;
  consumeLedger(next, { claimId, receiptId: plan.receiptId, ledgerSeq: plan.ledgerSeq });
  return { ...plan, state: next, claimedToday: next.fieldBossClaims[bossId] };
}
