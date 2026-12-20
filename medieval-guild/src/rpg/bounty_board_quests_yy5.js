// bounty_board_quests_yy5.js — YY5: 마을 길드 게시판 일일/반복 현상수배 의뢰 15종
// 일일 9종(한국 시간 자정 초기화, 하루 게시판 6종 노출) + 반복 6종(상시).
// 순수 데이터 + 검증/계획 함수. DOM/Math.random 없음. 오염 입력 fail-closed.
// 숫자(보상·수량·레벨)는 테스트 가설이며 본편 통합·밸런스·실기기 미검증.
// 적/아이템/NPC/구역 ID는 본편 대조가 필요한 등록 목록이다.

export const VERIFICATION_LEVELS = Object.freeze({
  DATA: 'data-module-only',
  INTEGRATION: 'main-game-integration-unverified',
  DEVICE: 'real-device-unverified',
});

export const BOUNTY_RESET = Object.freeze({ timezone: 'Asia/Seoul', at: '00:00' });
export const MAX_ACTIVE_BOUNTIES = 3;
export const DAILY_BOARD_SIZE = 6;

export const BOUNTY_ZONE_IDS = Object.freeze([
  'arden_outskirts', 'blood_wasteland', 'cursed_forest', 'catacombs_upper',
  'catacombs_deep', 'hell_wasteland', 'forgotten_sanctuary',
  'harbor_fortress', 'coastal_cave',
]);
export const BOUNTY_NPC_IDS = Object.freeze(['guild_clerk', 'bran', 'harbormaster_bren']);
export const BOUNTY_ENEMY_IDS = Object.freeze([
  'salt_bandit', 'hell_hound', 'cursed_wolf', 'catacomb_acolyte', 'salt_wraith',
  'coast_raider', 'catacomb_warden', 'raider_chief', 'sanctuary_guardian',
]);
export const BOUNTY_ITEM_IDS = Object.freeze([
  'marsh_herb', 'harbor_crate', 'salt_sack', 'bone_fragment', 'harbor_fish', 'hell_ember',
]);

const ZONE_SET = new Set(BOUNTY_ZONE_IDS);
const NPC_SET = new Set(BOUNTY_NPC_IDS);
const ENEMY_SET = new Set(BOUNTY_ENEMY_IDS);
const ITEM_SET = new Set(BOUNTY_ITEM_IDS);
const CADENCE_SET = new Set(['daily', 'repeatable']);
const TIER_SET = new Set(['normal', 'elite', 'wanted']);
// 목표 유형별 대상 등록 목록과 수량 상한.
const OBJECTIVE_RULES = Object.freeze({
  defeat: Object.freeze({ targets: ENEMY_SET, min: 1, max: 30 }),
  collect: Object.freeze({ targets: ITEM_SET, min: 3, max: 20 }),
  deliver: Object.freeze({ targets: ITEM_SET, min: 1, max: 10 }),
});
// 등급별 최소 레벨과 보상 밴드(등급이 오르면 보상도 오른다).
const TIER_RULES = Object.freeze({
  normal: Object.freeze({ minLevel: 1, silver: Object.freeze([20, 80]), xp: Object.freeze([50, 300]) }),
  elite: Object.freeze({ minLevel: 8, silver: Object.freeze([81, 180]), xp: Object.freeze([301, 800]) }),
  wanted: Object.freeze({ minLevel: 15, silver: Object.freeze([181, 300]), xp: Object.freeze([801, 1500]) }),
});

function quest(id, nameKo, descKo, cadence, tier, zoneId, type, targetId, count, requiredLevel, silver, xp, boardNpcId) {
  return Object.freeze({
    id, nameKo, descKo, cadence, tier, zoneId,
    objective: Object.freeze({ type, targetId, count }),
    requiredLevel,
    reward: Object.freeze({ silver, xp }),
    boardNpcId,
  });
}

export const BOUNTY_QUESTS = Object.freeze([
  // 일일 — 일반 4
  quest('bounty_salt_bandits', '소금 도적 소탕', '아르덴 외곽 길목을 노리는 소금 도적을 처치하시오.', 'daily', 'normal', 'arden_outskirts', 'defeat', 'salt_bandit', 8, 3, 45, 120, 'guild_clerk'),
  quest('bounty_marsh_herbs', '늪 약초 수집', '저주받은 숲 늪지에서 약초를 모아 오시오.', 'daily', 'normal', 'cursed_forest', 'collect', 'marsh_herb', 6, 5, 40, 110, 'guild_clerk'),
  quest('bounty_wasteland_hounds', '황야 사냥개 퇴치', '피의 황야를 배회하는 지옥 사냥개를 처치하시오.', 'daily', 'normal', 'blood_wasteland', 'defeat', 'hell_hound', 6, 7, 60, 180, 'bran'),
  quest('bounty_harbor_crates', '항구 상자 회수', '항구 요새 부두에 흩어진 화물 상자를 회수하시오.', 'daily', 'normal', 'harbor_fortress', 'collect', 'harbor_crate', 5, 12, 70, 240, 'harbormaster_bren'),
  // 일일 — 정예 3
  quest('bounty_catacomb_acolytes', '카타콤 사제단 격파', '카타콤 상층의 사제단을 격파하시오.', 'daily', 'elite', 'catacombs_upper', 'defeat', 'catacomb_acolyte', 5, 14, 120, 520, 'guild_clerk'),
  quest('bounty_salt_wraiths', '소금 망령 정화', '카타콤 심층의 소금 망령을 정화하시오.', 'daily', 'elite', 'catacombs_deep', 'defeat', 'salt_wraith', 4, 16, 140, 620, 'guild_clerk'),
  quest('bounty_coast_raiders', '해안 약탈자 소탕', '해안 동굴에 숨은 약탈자를 소탕하시오.', 'daily', 'elite', 'coastal_cave', 'defeat', 'coast_raider', 6, 13, 110, 480, 'harbormaster_bren'),
  // 일일 — 현상범 2 (단일 대상)
  quest('bounty_wanted_warden', '현상수배: 카타콤 파수꾼', '카타콤 심층의 파수꾼에게 현상금이 걸렸소.', 'daily', 'wanted', 'catacombs_deep', 'defeat', 'catacomb_warden', 1, 18, 260, 1300, 'guild_clerk'),
  quest('bounty_wanted_raider_chief', '현상수배: 약탈자 두목', '항구를 위협하는 약탈자 두목에게 현상금이 걸렸소.', 'daily', 'wanted', 'harbor_fortress', 'defeat', 'raider_chief', 1, 16, 220, 1100, 'harbormaster_bren'),
  // 반복 — 일반 4
  quest('bounty_salt_delivery', '소금 자루 배달', '길드 창고로 소금 자루를 배달하시오.', 'repeatable', 'normal', 'arden_outskirts', 'deliver', 'salt_sack', 4, 2, 25, 70, 'bran'),
  quest('bounty_bone_fragments', '뼈 조각 수집', '카타콤 상층에서 뼈 조각을 모아 오시오.', 'repeatable', 'normal', 'catacombs_upper', 'collect', 'bone_fragment', 10, 10, 55, 200, 'guild_clerk'),
  quest('bounty_forest_wolves', '저주받은 늑대 사냥', '저주받은 숲의 늑대를 사냥하시오.', 'repeatable', 'normal', 'cursed_forest', 'defeat', 'cursed_wolf', 8, 6, 50, 150, 'guild_clerk'),
  quest('bounty_harbor_fish', '항구 생선 납품', '항구 요새 주방에 생선을 납품하시오.', 'repeatable', 'normal', 'harbor_fortress', 'deliver', 'harbor_fish', 6, 11, 65, 220, 'harbormaster_bren'),
  // 반복 — 정예 2
  quest('bounty_sanctuary_guardians', '성소 수호자 시험', '잊힌 성소의 수호자를 꺾고 실력을 증명하시오.', 'repeatable', 'elite', 'forgotten_sanctuary', 'defeat', 'sanctuary_guardian', 3, 17, 160, 720, 'guild_clerk'),
  quest('bounty_hell_embers', '지옥 불씨 수집', '지옥 황무지에서 꺼지지 않는 불씨를 모아 오시오.', 'repeatable', 'elite', 'hell_wasteland', 'collect', 'hell_ember', 5, 15, 130, 560, 'bran'),
]);

const QUEST_BY_ID = new Map(BOUNTY_QUESTS.map((q) => [q.id, q]));

// --- 오염 입력 fail-closed 스냅샷 (getter 실행 없이 descriptor 값만 읽는다) ---
function snapObject(value, requiredKeys, optionalKeys = []) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return null;
  const allowed = new Set([...requiredKeys, ...optionalKeys]);
  const out = {};
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || !allowed.has(key)) return null;
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc || !('value' in desc) || !desc.enumerable) return null;
    out[key] = desc.value;
  }
  for (const key of requiredKeys) if (!(key in out)) return null;
  return out;
}

function snapArray(value, maxLength) {
  if (!Array.isArray(value) || value.length > maxLength) return null;
  const out = [];
  for (let i = 0; i < value.length; i += 1) {
    const desc = Object.getOwnPropertyDescriptor(value, String(i));
    if (!desc || !('value' in desc)) return null; // sparse/접근자 거부
    out.push(desc.value);
  }
  return out;
}

function isIntIn(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}
function isKoreanText(value, maxLength) {
  return typeof value === 'string' && value.length >= 2 && value.length <= maxLength
    && /[가-힣]/.test(value) && !/[A-Za-z0-9]/.test(value);
}
function isDayKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (y < 2020 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}
function snapIdList(value) {
  const list = snapArray(value, 32);
  if (!list) return null;
  const seen = new Set();
  for (const id of list) {
    if (typeof id !== 'string' || id.length === 0 || id.length > 64 || seen.has(id)) return null;
    seen.add(id);
  }
  return list;
}

const QUEST_KEYS = ['id', 'nameKo', 'descKo', 'cadence', 'tier', 'zoneId', 'objective', 'requiredLevel', 'reward', 'boardNpcId'];

export function validateQuest(raw) {
  const errors = [];
  const q = snapObject(raw, QUEST_KEYS);
  if (!q) return { ok: false, errors: ['quest:shape'] };
  if (typeof q.id !== 'string' || !/^bounty_[a-z0-9_]+$/.test(q.id)) errors.push('id:format');
  if (!isKoreanText(q.nameKo, 30)) errors.push('nameKo:korean');
  if (!isKoreanText(q.descKo, 80)) errors.push('descKo:korean');
  if (!CADENCE_SET.has(q.cadence)) errors.push('cadence:unregistered');
  if (!TIER_SET.has(q.tier)) errors.push('tier:unregistered');
  if (!ZONE_SET.has(q.zoneId)) errors.push('zoneId:unregistered');
  if (!NPC_SET.has(q.boardNpcId)) errors.push('boardNpcId:unregistered');
  // 현상범은 일일 전용, 반복 의뢰는 현상범 불가.
  if (q.tier === 'wanted' && q.cadence !== 'daily') errors.push('wanted:daily-only');

  const objective = snapObject(q.objective, ['type', 'targetId', 'count']);
  if (!objective) {
    errors.push('objective:shape');
  } else {
    const rule = Object.prototype.hasOwnProperty.call(OBJECTIVE_RULES, objective.type)
      ? OBJECTIVE_RULES[objective.type] : null;
    if (!rule) {
      errors.push('objective.type:unregistered');
    } else {
      if (!rule.targets.has(objective.targetId)) errors.push('objective.targetId:mismatch');
      if (!isIntIn(objective.count, rule.min, rule.max)) errors.push('objective.count:range');
      if (q.tier === 'wanted' && (objective.type !== 'defeat' || objective.count !== 1)) {
        errors.push('wanted:single-defeat');
      }
    }
  }

  const tierRule = TIER_SET.has(q.tier) ? TIER_RULES[q.tier] : null;
  if (!isIntIn(q.requiredLevel, 1, 30)) errors.push('requiredLevel:range');
  else if (tierRule && q.requiredLevel < tierRule.minLevel) errors.push('requiredLevel:tier-min');

  const reward = snapObject(q.reward, ['silver', 'xp']);
  if (!reward) {
    errors.push('reward:shape');
  } else if (tierRule) {
    if (!isIntIn(reward.silver, tierRule.silver[0], tierRule.silver[1])) errors.push('reward.silver:band');
    if (!isIntIn(reward.xp, tierRule.xp[0], tierRule.xp[1])) errors.push('reward.xp:band');
  }
  return { ok: errors.length === 0, errors };
}

export function validateCatalog(rawCatalog = BOUNTY_QUESTS) {
  const errors = [];
  const list = snapArray(rawCatalog, 64);
  if (!list) return { ok: false, errors: ['catalog:shape'] };
  if (list.length !== 15) errors.push('catalog:count-15');
  const ids = new Set();
  const cadence = { daily: 0, repeatable: 0 };
  const tier = { normal: 0, elite: 0, wanted: 0 };
  const zones = new Set();
  const types = new Set();
  for (const raw of list) {
    const result = validateQuest(raw);
    if (!result.ok) errors.push(...result.errors);
    const q = snapObject(raw, QUEST_KEYS);
    if (!q) continue;
    if (ids.has(q.id)) errors.push('catalog:duplicate-id');
    ids.add(q.id);
    if (CADENCE_SET.has(q.cadence)) cadence[q.cadence] += 1;
    if (TIER_SET.has(q.tier)) tier[q.tier] += 1;
    if (ZONE_SET.has(q.zoneId)) zones.add(q.zoneId);
    const objective = snapObject(q.objective, ['type', 'targetId', 'count']);
    if (objective && typeof objective.type === 'string') types.add(objective.type);
  }
  if (cadence.daily !== 9 || cadence.repeatable !== 6) errors.push('catalog:cadence-mix');
  if (tier.normal !== 8 || tier.elite !== 5 || tier.wanted !== 2) errors.push('catalog:tier-mix');
  if (zones.size < 5) errors.push('catalog:zone-spread');
  for (const type of Object.keys(OBJECTIVE_RULES)) {
    if (!types.has(type)) errors.push(`catalog:missing-type:${type}`);
  }
  return { ok: errors.length === 0, errors };
}

export function getQuest(questId) {
  if (typeof questId !== 'string') return null;
  const q = QUEST_BY_ID.get(questId);
  return q ? { ...q, objective: { ...q.objective }, reward: { ...q.reward } } : null;
}

export function listQuests(rawFilter = {}) {
  const filter = snapObject(rawFilter, [], ['cadence', 'tier', 'zoneId']);
  if (!filter) return { ok: false, errors: ['filter:shape'], quests: [] };
  if ('cadence' in filter && !CADENCE_SET.has(filter.cadence)) return { ok: false, errors: ['filter.cadence'], quests: [] };
  if ('tier' in filter && !TIER_SET.has(filter.tier)) return { ok: false, errors: ['filter.tier'], quests: [] };
  if ('zoneId' in filter && !ZONE_SET.has(filter.zoneId)) return { ok: false, errors: ['filter.zoneId'], quests: [] };
  const quests = BOUNTY_QUESTS
    .filter((q) => (!('cadence' in filter) || q.cadence === filter.cadence)
      && (!('tier' in filter) || q.tier === filter.tier)
      && (!('zoneId' in filter) || q.zoneId === filter.zoneId))
    .map((q) => getQuest(q.id));
  return { ok: true, errors: [], quests };
}

function hashText(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

// 하루 게시판: 일일 9종 중 결정론으로 6종 노출(현상범 최소 1종 보장), 반복 6종 상시.
export function planDailyBoard(dayKey) {
  if (!isDayKey(dayKey)) return { ok: false, errors: ['dayKey:format'] };
  const daily = BOUNTY_QUESTS.filter((q) => q.cadence === 'daily')
    .map((q) => ({ id: q.id, tier: q.tier, rank: hashText(`${dayKey}:${q.id}`) }))
    .sort((a, b) => a.rank - b.rank || (a.id < b.id ? -1 : 1));
  let board = daily.slice(0, DAILY_BOARD_SIZE);
  if (!board.some((entry) => entry.tier === 'wanted')) {
    const wanted = daily.find((entry) => entry.tier === 'wanted');
    board = [...board.slice(0, DAILY_BOARD_SIZE - 1), wanted];
  }
  const dailyQuestIds = board.map((entry) => entry.id);
  const repeatableQuestIds = BOUNTY_QUESTS.filter((q) => q.cadence === 'repeatable').map((q) => q.id);
  return {
    ok: true,
    errors: [],
    dayKey,
    reset: { ...BOUNTY_RESET },
    dailyQuestIds,
    repeatableQuestIds,
    questIds: [...dailyQuestIds, ...repeatableQuestIds],
  };
}

export function planAccept(rawInput) {
  const input = snapObject(rawInput, ['questId', 'playerLevel', 'activeQuestIds', 'completedDailyIds', 'dayKey']);
  if (!input) return { ok: false, errors: ['input:shape'] };
  const quest = typeof input.questId === 'string' ? QUEST_BY_ID.get(input.questId) : undefined;
  if (!quest) return { ok: false, errors: ['questId:unregistered'] };
  if (!isIntIn(input.playerLevel, 1, 99)) return { ok: false, errors: ['playerLevel:range'] };
  const active = snapIdList(input.activeQuestIds);
  const completedDaily = snapIdList(input.completedDailyIds);
  if (!active || !completedDaily) return { ok: false, errors: ['id-list:shape'] };
  if (!isDayKey(input.dayKey)) return { ok: false, errors: ['dayKey:format'] };
  if (input.playerLevel < quest.requiredLevel) return { ok: false, errors: ['level:too-low'] };
  if (active.includes(quest.id)) return { ok: false, errors: ['already-active'] };
  if (active.length >= MAX_ACTIVE_BOUNTIES) return { ok: false, errors: ['active:full'] };
  if (quest.cadence === 'daily') {
    if (completedDaily.includes(quest.id)) return { ok: false, errors: ['already-completed-today'] };
    const board = planDailyBoard(input.dayKey);
    if (!board.dailyQuestIds.includes(quest.id)) return { ok: false, errors: ['not-on-board'] };
  }
  return {
    ok: true,
    errors: [],
    questId: quest.id,
    cadence: quest.cadence,
    expiresDayKey: quest.cadence === 'daily' ? input.dayKey : null,
    maxActive: MAX_ACTIVE_BOUNTIES,
  };
}

// 보상 1회 지급 계획. 일일 영수증은 날짜, 반복 영수증은 실행 ID로 멱등 키를 만든다.
export function planComplete(rawInput) {
  const input = snapObject(rawInput, ['questId', 'progress', 'claimedReceiptIds', 'dayKey', 'runId']);
  if (!input) return { ok: false, errors: ['input:shape'], reward: null };
  const quest = typeof input.questId === 'string' ? QUEST_BY_ID.get(input.questId) : undefined;
  if (!quest) return { ok: false, errors: ['questId:unregistered'], reward: null };
  if (!isDayKey(input.dayKey)) return { ok: false, errors: ['dayKey:format'], reward: null };
  const claimed = snapIdList(input.claimedReceiptIds);
  if (!claimed) return { ok: false, errors: ['claimedReceiptIds:shape'], reward: null };
  if (!isIntIn(input.progress, 0, 999)) return { ok: false, errors: ['progress:range'], reward: null };
  if (input.progress < quest.objective.count) return { ok: false, errors: ['progress:incomplete'], reward: null };

  let receiptId;
  if (quest.cadence === 'daily') {
    if (input.runId !== null) return { ok: false, errors: ['runId:daily-must-be-null'], reward: null };
    const board = planDailyBoard(input.dayKey);
    if (!board.dailyQuestIds.includes(quest.id)) return { ok: false, errors: ['not-on-board'], reward: null };
    receiptId = `bounty:${quest.id}:${input.dayKey}`;
  } else {
    if (typeof input.runId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(input.runId)) {
      return { ok: false, errors: ['runId:format'], reward: null };
    }
    receiptId = `bounty:${quest.id}:${input.runId}`;
  }
  if (claimed.includes(receiptId)) {
    return { ok: false, errors: ['already-claimed'], reward: { silver: 0, xp: 0, receiptId } };
  }
  return {
    ok: true,
    errors: [],
    questId: quest.id,
    reward: { silver: quest.reward.silver, xp: quest.reward.xp, receiptId },
    idempotencyKey: receiptId,
    atomicSaveWith: ['claimedReceiptIds', 'completedDailyIds', 'silver', 'xp'],
  };
}
