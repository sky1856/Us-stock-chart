// AAA5: 길드 창설·길드 레벨·길드 버프 10종 순수 로직 팩.
// 숫자(비용/경험치/상한/버프 수치)는 전부 테스트 가설이며 본편 밸런스가 아니다.
// 순수 입력→반환 함수만 둔다. DOM/Math.random 없음. 오염 입력은 fail-closed.
// 입력 객체/배열은 descriptor 스냅샷으로만 읽는다: accessor(getter)는 호출하지 않고 거부한다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa',
  mainIntegration: 'unverified',
  realDevice: 'unverified',
});

export const GUILD_CREATE_COST_SILVER = 5000;
export const GUILD_CREATE_MIN_LEVEL = 10;
export const GUILD_JOIN_MIN_LEVEL = 5;
export const GUILD_MAX_LEVEL = 10;

const ID_PATTERN = /^[a-z][a-z0-9_]{2,31}$/;
const RECEIPT_PATTERN = /^[a-z][a-z0-9_:-]{2,63}$/;

// 버프가 건드릴 수 있는 등록 스탯과 총합 상한(%). 미등록 스탯은 거부한다.
export const GUILD_BUFF_STAT_CAPS = Object.freeze({
  attack: 6,
  defense: 7,
  max_hp: 9,
  crit_chance: 2.5,
  exp_gain: 12,
  silver_gain: 12,
  drop_rate: 6,
  move_speed: 5,
  gather_speed: 12,
  crafting_success: 3.5,
});

export const GUILD_BUFF_CATEGORIES = Object.freeze([
  'combat', 'defense', 'growth', 'economy', 'utility',
]);

// 길드 레벨표: 누적 경험치 단조 증가, 정원/버프 슬롯/금고 상한.
export const GUILD_LEVELS = Object.freeze([
  { level: 1, requiredXp: 0, memberCap: 10, buffSlots: 1, treasuryCapSilver: 50000, titleKo: '신생 길드' },
  { level: 2, requiredXp: 1000, memberCap: 15, buffSlots: 2, treasuryCapSilver: 100000, titleKo: '마을 길드' },
  { level: 3, requiredXp: 3000, memberCap: 20, buffSlots: 2, treasuryCapSilver: 200000, titleKo: '항구 길드' },
  { level: 4, requiredXp: 7000, memberCap: 25, buffSlots: 3, treasuryCapSilver: 350000, titleKo: '기사단 길드' },
  { level: 5, requiredXp: 14000, memberCap: 32, buffSlots: 3, treasuryCapSilver: 550000, titleKo: '명문 길드' },
  { level: 6, requiredXp: 25000, memberCap: 40, buffSlots: 4, treasuryCapSilver: 800000, titleKo: '영지 길드' },
  { level: 7, requiredXp: 42000, memberCap: 50, buffSlots: 4, treasuryCapSilver: 1200000, titleKo: '왕국 길드' },
  { level: 8, requiredXp: 68000, memberCap: 60, buffSlots: 5, treasuryCapSilver: 1800000, titleKo: '전설 길드' },
  { level: 9, requiredXp: 105000, memberCap: 75, buffSlots: 5, treasuryCapSilver: 2600000, titleKo: '심연 길드' },
  { level: 10, requiredXp: 160000, memberCap: 90, buffSlots: 6, treasuryCapSilver: 4000000, titleKo: '다크 솔트 길드' },
].map((row) => Object.freeze(row)));

export const GUILD_MAX_XP = GUILD_LEVELS[GUILD_LEVELS.length - 1].requiredXp;

// 길드 버프 10종: 랭크당 수치(%), 최대 랭크, 해금 길드 레벨.
export const GUILD_BUFFS = Object.freeze([
  { id: 'guild_attack', nameKo: '전선의 맹세', category: 'combat', stat: 'attack', valuePerRankPct: 1, maxRank: 5, unlockGuildLevel: 1 },
  { id: 'guild_defense', nameKo: '성벽의 수호', category: 'defense', stat: 'defense', valuePerRankPct: 1.2, maxRank: 5, unlockGuildLevel: 1 },
  { id: 'guild_vitality', nameKo: '소금창고의 활력', category: 'defense', stat: 'max_hp', valuePerRankPct: 1.5, maxRank: 5, unlockGuildLevel: 2 },
  { id: 'guild_crit', nameKo: '매의 눈', category: 'combat', stat: 'crit_chance', valuePerRankPct: 0.4, maxRank: 5, unlockGuildLevel: 3 },
  { id: 'guild_exp', nameKo: '원정의 기록', category: 'growth', stat: 'exp_gain', valuePerRankPct: 2, maxRank: 5, unlockGuildLevel: 2 },
  { id: 'guild_silver', nameKo: '상단의 신용', category: 'economy', stat: 'silver_gain', valuePerRankPct: 2, maxRank: 5, unlockGuildLevel: 3 },
  { id: 'guild_drop', nameKo: '전리품 감별', category: 'economy', stat: 'drop_rate', valuePerRankPct: 1, maxRank: 5, unlockGuildLevel: 4 },
  { id: 'guild_move', nameKo: '순례자의 발걸음', category: 'utility', stat: 'move_speed', valuePerRankPct: 0.8, maxRank: 5, unlockGuildLevel: 4 },
  { id: 'guild_gather', nameKo: '채집대의 솜씨', category: 'utility', stat: 'gather_speed', valuePerRankPct: 2, maxRank: 5, unlockGuildLevel: 5 },
  { id: 'guild_crafting', nameKo: '장인의 인장', category: 'utility', stat: 'crafting_success', valuePerRankPct: 0.6, maxRank: 5, unlockGuildLevel: 6 },
].map((row) => Object.freeze(row)));

// 길드 경험치 출처와 1회 획득 상한. 미등록 출처는 거부한다.
export const GUILD_XP_SOURCE_CAPS = Object.freeze({
  daily_quest: 300,
  guild_quest: 800,
  raid_clear: 2000,
  donation: 500,
});

const RESERVED_GUILD_NAMES = Object.freeze(['관리자', '운영자', '시스템', '다크솔트', 'admin', 'system']);

// --- descriptor 전용 스냅샷 (getter 미실행, sparse/접근자 거부) ---

function snapshotObject(input, allowedKeys) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return null;
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const out = {};
  for (const key of Object.keys(descriptors)) {
    if (!allowedKeys.includes(key)) return null;
    const desc = descriptors[key];
    if (!('value' in desc)) return null; // accessor: 호출 없이 거부
    out[key] = desc.value;
  }
  return out;
}

function snapshotArray(input) {
  if (!Array.isArray(input)) return null;
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const lengthDesc = descriptors.length;
  if (!lengthDesc || !('value' in lengthDesc)) return null;
  const length = lengthDesc.value;
  if (!Number.isSafeInteger(length) || length < 0 || length > 10000) return null;
  const out = [];
  for (let i = 0; i < length; i += 1) {
    const desc = descriptors[String(i)];
    if (!desc || !('value' in desc)) return null; // sparse 구멍/accessor 거부
    out.push(desc.value);
  }
  for (const key of Object.keys(descriptors)) {
    if (key !== 'length' && !/^(0|[1-9][0-9]*)$/.test(key)) return null;
  }
  return out;
}

function isIntIn(value, min, max) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

function snapshotReceipts(input) {
  const arr = snapshotArray(input);
  if (arr === null) return null;
  const seen = new Set();
  for (const id of arr) {
    if (typeof id !== 'string' || !RECEIPT_PATTERN.test(id) || seen.has(id)) return null;
    seen.add(id);
  }
  return seen;
}

function fail(reasons) {
  return Object.freeze({ ok: false, reasons: Object.freeze(reasons) });
}

// --- 길드 이름 ---

export function validateGuildName(name) {
  const reasons = [];
  if (typeof name !== 'string') return fail(['name_not_string']);
  if (name !== name.trim()) reasons.push('name_edge_space');
  if (name.includes('  ')) reasons.push('name_double_space');
  const chars = [...name];
  if (chars.length < 2 || chars.length > 12) reasons.push('name_length');
  if (!/^[가-힣a-zA-Z0-9 ]+$/.test(name)) reasons.push('name_charset');
  if (/^[0-9 ]+$/.test(name)) reasons.push('name_numeric_only');
  if (RESERVED_GUILD_NAMES.includes(name.toLowerCase())) reasons.push('name_reserved');
  if (reasons.length > 0) return fail(reasons);
  return Object.freeze({ ok: true, name });
}

// --- 길드 창설 계획 ---
// 영수증(receiptId)은 비용 차감·길드 생성과 원자 저장해야 하며, 같은 영수증 재실행은 거부한다.

export function planCreateGuild(input) {
  const snap = snapshotObject(input, [
    'founderId', 'founderLevel', 'silver', 'name', 'existingGuildId', 'receiptId', 'claimedReceiptIds',
  ]);
  if (snap === null) return fail(['invalid_input']);
  const reasons = [];
  if (typeof snap.founderId !== 'string' || !ID_PATTERN.test(snap.founderId)) reasons.push('invalid_founder_id');
  if (!isIntIn(snap.founderLevel, 1, 999)) reasons.push('invalid_founder_level');
  else if (snap.founderLevel < GUILD_CREATE_MIN_LEVEL) reasons.push('founder_level_too_low');
  if (!isIntIn(snap.silver, 0, Number.MAX_SAFE_INTEGER)) reasons.push('invalid_silver');
  else if (snap.silver < GUILD_CREATE_COST_SILVER) reasons.push('insufficient_silver');
  const nameCheck = validateGuildName(snap.name);
  if (!nameCheck.ok) reasons.push(...nameCheck.reasons);
  if (snap.existingGuildId !== null) reasons.push('already_in_guild');
  if (typeof snap.receiptId !== 'string' || !RECEIPT_PATTERN.test(snap.receiptId)) reasons.push('invalid_receipt_id');
  const claimed = snapshotReceipts(snap.claimedReceiptIds);
  if (claimed === null) reasons.push('invalid_claimed_receipts');
  else if (claimed.has(snap.receiptId)) reasons.push('duplicate_receipt');
  if (reasons.length > 0) return fail(reasons);
  return Object.freeze({
    ok: true,
    costSilver: GUILD_CREATE_COST_SILVER,
    silverAfter: snap.silver - GUILD_CREATE_COST_SILVER,
    guild: Object.freeze({
      name: snap.name,
      level: 1,
      xp: 0,
      leaderId: snap.founderId,
      memberIds: Object.freeze([snap.founderId]),
    }),
    receiptId: snap.receiptId,
    atomicSave: Object.freeze(['silver', 'guild', 'receiptId']),
  });
}

// --- 길드 레벨 ---

export function guildLevelForXp(xp) {
  if (!isIntIn(xp, 0, GUILD_MAX_XP)) return fail(['invalid_xp']);
  let current = GUILD_LEVELS[0];
  for (const row of GUILD_LEVELS) {
    if (xp >= row.requiredXp) current = row;
  }
  const next = GUILD_LEVELS[current.level] || null; // level은 1-based, 다음 행 인덱스 = level
  return Object.freeze({
    ok: true,
    level: current.level,
    titleKo: current.titleKo,
    memberCap: current.memberCap,
    buffSlots: current.buffSlots,
    treasuryCapSilver: current.treasuryCapSilver,
    xpIntoLevel: xp - current.requiredXp,
    xpToNextLevel: next === null ? 0 : next.requiredXp - xp,
    isMaxLevel: next === null,
  });
}

export function planGuildXp(input) {
  const snap = snapshotObject(input, ['currentXp', 'gainXp', 'source', 'receiptId', 'claimedReceiptIds']);
  if (snap === null) return fail(['invalid_input']);
  const reasons = [];
  if (!isIntIn(snap.currentXp, 0, GUILD_MAX_XP)) reasons.push('invalid_current_xp');
  if (!isIntIn(snap.gainXp, 1, GUILD_MAX_XP)) reasons.push('invalid_gain_xp');
  const sourceCap = typeof snap.source === 'string'
    && Object.prototype.hasOwnProperty.call(GUILD_XP_SOURCE_CAPS, snap.source)
    ? GUILD_XP_SOURCE_CAPS[snap.source]
    : null;
  if (sourceCap === null) reasons.push('unregistered_source');
  else if (isIntIn(snap.gainXp, 1, GUILD_MAX_XP) && snap.gainXp > sourceCap) reasons.push('gain_over_source_cap');
  if (typeof snap.receiptId !== 'string' || !RECEIPT_PATTERN.test(snap.receiptId)) reasons.push('invalid_receipt_id');
  const claimed = snapshotReceipts(snap.claimedReceiptIds);
  if (claimed === null) reasons.push('invalid_claimed_receipts');
  else if (claimed.has(snap.receiptId)) reasons.push('duplicate_receipt');
  if (reasons.length > 0) return fail(reasons);
  const before = guildLevelForXp(snap.currentXp);
  const xpAfter = Math.min(GUILD_MAX_XP, snap.currentXp + snap.gainXp);
  const after = guildLevelForXp(xpAfter);
  return Object.freeze({
    ok: true,
    xpBefore: snap.currentXp,
    xpAfter,
    xpApplied: xpAfter - snap.currentXp,
    xpDiscardedAtCap: snap.currentXp + snap.gainXp - xpAfter,
    levelBefore: before.level,
    levelAfter: after.level,
    leveledUp: after.level > before.level,
    receiptId: snap.receiptId,
    atomicSave: Object.freeze(['guildXp', 'receiptId']),
  });
}

// --- 길드 버프 카탈로그 ---

const BUFF_KEYS = ['id', 'nameKo', 'category', 'stat', 'valuePerRankPct', 'maxRank', 'unlockGuildLevel'];

export function validateBuff(buff) {
  const snap = snapshotObject(buff, BUFF_KEYS);
  if (snap === null) return fail(['invalid_buff']);
  const reasons = [];
  if (typeof snap.id !== 'string' || !ID_PATTERN.test(snap.id)) reasons.push('invalid_buff_id');
  if (typeof snap.nameKo !== 'string' || !/^[가-힣 ]{2,16}$/.test(snap.nameKo)) reasons.push('invalid_buff_name');
  if (!GUILD_BUFF_CATEGORIES.includes(snap.category)) reasons.push('unregistered_category');
  const statCap = typeof snap.stat === 'string'
    && Object.prototype.hasOwnProperty.call(GUILD_BUFF_STAT_CAPS, snap.stat)
    ? GUILD_BUFF_STAT_CAPS[snap.stat]
    : null;
  if (statCap === null) reasons.push('unregistered_stat');
  if (typeof snap.valuePerRankPct !== 'number' || !Number.isFinite(snap.valuePerRankPct)
    || snap.valuePerRankPct <= 0 || snap.valuePerRankPct > 5) reasons.push('invalid_value_per_rank');
  if (!isIntIn(snap.maxRank, 1, 5)) reasons.push('invalid_max_rank');
  if (!isIntIn(snap.unlockGuildLevel, 1, GUILD_MAX_LEVEL)) reasons.push('invalid_unlock_level');
  if (statCap !== null && reasons.length === 0
    && snap.valuePerRankPct * snap.maxRank > statCap) reasons.push('buff_over_stat_cap');
  if (reasons.length > 0) return fail(reasons);
  return Object.freeze({ ok: true, buff: Object.freeze({ ...snap }) });
}

export function validateBuffCatalog(catalog = GUILD_BUFFS) {
  const arr = snapshotArray(catalog);
  if (arr === null) return fail(['invalid_catalog']);
  const reasons = [];
  const seen = new Set();
  for (const buff of arr) {
    const check = validateBuff(buff);
    if (!check.ok) {
      reasons.push(...check.reasons);
      continue;
    }
    if (seen.has(check.buff.id)) reasons.push('duplicate_buff_id');
    seen.add(check.buff.id);
  }
  if (reasons.length > 0) return fail(reasons);
  return Object.freeze({ ok: true, count: arr.length });
}

export function getBuff(buffId) {
  if (typeof buffId !== 'string') return null;
  return GUILD_BUFFS.find((buff) => buff.id === buffId) || null;
}

export function listBuffs(filter) {
  if (filter === undefined) return GUILD_BUFFS;
  const snap = snapshotObject(filter, ['category', 'maxUnlockGuildLevel']);
  if (snap === null) return null;
  if (snap.category !== undefined && !GUILD_BUFF_CATEGORIES.includes(snap.category)) return null;
  if (snap.maxUnlockGuildLevel !== undefined
    && !isIntIn(snap.maxUnlockGuildLevel, 1, GUILD_MAX_LEVEL)) return null;
  return Object.freeze(GUILD_BUFFS.filter((buff) => (
    (snap.category === undefined || buff.category === snap.category)
    && (snap.maxUnlockGuildLevel === undefined || buff.unlockGuildLevel <= snap.maxUnlockGuildLevel)
  )));
}

// 버프 활성화 계획: 슬롯 수(길드 레벨)·해금 레벨·랭크 상한·스탯 총합 상한을 모두 강제한다.
export function planActivateBuffs(input) {
  const snap = snapshotObject(input, ['guildLevel', 'buffRanks']);
  if (snap === null) return fail(['invalid_input']);
  const reasons = [];
  if (!isIntIn(snap.guildLevel, 1, GUILD_MAX_LEVEL)) reasons.push('invalid_guild_level');
  const ranks = snapshotArray(snap.buffRanks);
  if (ranks === null) reasons.push('invalid_buff_ranks');
  if (reasons.length > 0) return fail(reasons);
  const levelRow = GUILD_LEVELS[snap.guildLevel - 1];
  if (ranks.length > levelRow.buffSlots) reasons.push('over_buff_slots');
  const seen = new Set();
  const effects = {};
  const activated = [];
  for (const entry of ranks) {
    const entrySnap = snapshotObject(entry, ['buffId', 'rank']);
    if (entrySnap === null) {
      reasons.push('invalid_buff_rank_entry');
      continue;
    }
    const buff = getBuff(entrySnap.buffId);
    if (buff === null) {
      reasons.push('unregistered_buff');
      continue;
    }
    if (seen.has(buff.id)) reasons.push('duplicate_buff');
    seen.add(buff.id);
    if (buff.unlockGuildLevel > snap.guildLevel) reasons.push('buff_locked');
    if (!isIntIn(entrySnap.rank, 1, buff.maxRank)) {
      reasons.push('invalid_rank');
      continue;
    }
    const valuePct = Math.round(buff.valuePerRankPct * entrySnap.rank * 10) / 10;
    effects[buff.stat] = Math.round(((effects[buff.stat] || 0) + valuePct) * 10) / 10;
    if (effects[buff.stat] > GUILD_BUFF_STAT_CAPS[buff.stat]) reasons.push('effect_over_stat_cap');
    activated.push(Object.freeze({ buffId: buff.id, rank: entrySnap.rank, stat: buff.stat, valuePct }));
  }
  if (reasons.length > 0) return fail(reasons);
  return Object.freeze({
    ok: true,
    guildLevel: snap.guildLevel,
    buffSlots: levelRow.buffSlots,
    activated: Object.freeze(activated),
    effects: Object.freeze(effects),
  });
}

// --- 가입 / 기부 계획 ---

export function planJoinGuild(input) {
  const snap = snapshotObject(input, ['guildLevel', 'memberIds', 'applicantId', 'applicantLevel', 'existingGuildId']);
  if (snap === null) return fail(['invalid_input']);
  const reasons = [];
  if (!isIntIn(snap.guildLevel, 1, GUILD_MAX_LEVEL)) reasons.push('invalid_guild_level');
  const members = snapshotArray(snap.memberIds);
  if (members === null) reasons.push('invalid_member_ids');
  else {
    const seen = new Set();
    for (const id of members) {
      if (typeof id !== 'string' || !ID_PATTERN.test(id) || seen.has(id)) reasons.push('invalid_member_ids');
      seen.add(id);
    }
    if (isIntIn(snap.guildLevel, 1, GUILD_MAX_LEVEL)
      && members.length >= GUILD_LEVELS[snap.guildLevel - 1].memberCap) reasons.push('guild_full');
    if (typeof snap.applicantId === 'string' && seen.has(snap.applicantId)) reasons.push('already_member');
  }
  if (typeof snap.applicantId !== 'string' || !ID_PATTERN.test(snap.applicantId)) reasons.push('invalid_applicant_id');
  if (!isIntIn(snap.applicantLevel, 1, 999)) reasons.push('invalid_applicant_level');
  else if (snap.applicantLevel < GUILD_JOIN_MIN_LEVEL) reasons.push('applicant_level_too_low');
  if (snap.existingGuildId !== null) reasons.push('already_in_guild');
  if (reasons.length > 0) return fail(reasons);
  return Object.freeze({
    ok: true,
    memberIdsAfter: Object.freeze([...members, snap.applicantId]),
    memberCap: GUILD_LEVELS[snap.guildLevel - 1].memberCap,
    atomicSave: Object.freeze(['guildMembers', 'applicantGuildId']),
  });
}

// 기부: 은화 100당 길드 경험치 1, 1회 기부 경험치는 출처 상한(donation)을 따른다.
export function planDonate(input) {
  const snap = snapshotObject(input, ['silver', 'amountSilver', 'guildXp', 'receiptId', 'claimedReceiptIds']);
  if (snap === null) return fail(['invalid_input']);
  const reasons = [];
  if (!isIntIn(snap.silver, 0, Number.MAX_SAFE_INTEGER)) reasons.push('invalid_silver');
  if (!isIntIn(snap.amountSilver, 100, Number.MAX_SAFE_INTEGER)) reasons.push('invalid_amount');
  else if (isIntIn(snap.silver, 0, Number.MAX_SAFE_INTEGER) && snap.amountSilver > snap.silver) reasons.push('insufficient_silver');
  if (!isIntIn(snap.guildXp, 0, GUILD_MAX_XP)) reasons.push('invalid_guild_xp');
  if (typeof snap.receiptId !== 'string' || !RECEIPT_PATTERN.test(snap.receiptId)) reasons.push('invalid_receipt_id');
  const claimed = snapshotReceipts(snap.claimedReceiptIds);
  if (claimed === null) reasons.push('invalid_claimed_receipts');
  else if (claimed.has(snap.receiptId)) reasons.push('duplicate_receipt');
  if (reasons.length > 0) return fail(reasons);
  const xpGain = Math.min(Math.floor(snap.amountSilver / 100), GUILD_XP_SOURCE_CAPS.donation);
  const xpAfter = Math.min(GUILD_MAX_XP, snap.guildXp + xpGain);
  return Object.freeze({
    ok: true,
    silverAfter: snap.silver - snap.amountSilver,
    guildXpBefore: snap.guildXp,
    guildXpAfter: xpAfter,
    xpGainApplied: xpAfter - snap.guildXp,
    receiptId: snap.receiptId,
    atomicSave: Object.freeze(['silver', 'guildXp', 'receiptId']),
  });
}
