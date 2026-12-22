// HHH4 — 아즈고라스 1~3페이즈 부위파괴/조건부 보너스 드롭 테이블.
// 순수 ES module: DOM 없음, Math.random 없음. 숫자는 본편 통합 전 테스트 가설이다.
// 정본 보스 ID는 blood_lord이며 azgorath는 표시/별칭 매핑에만 쓴다.
// 이 모듈은 격파/부위파괴 기록을 만들지 않는다(grantsRecord: null).
// 부위 보상은 본편이 발급한 boss_part_break:<runId>:<partId> 기록이,
// 조건부 보너스는 전역 격파 플래그가 아니라 해당 회차의 정본 격파 기록
// boss_defeat:blood_lord:<runId>가 있을 때만 계획한다(닷 검수).
// 영수증 키는 내부에서 고정 생성하며 외부 receiptId 주입은 받지 않는다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-tested',
  integration: 'not-integrated',
  device: 'unverified',
});

export const BOSS_ID = 'blood_lord';
export const BOSS_ALIAS = 'azgorath';
export const BOSS_NAME_KO = '아즈고라스';
export const DEFEAT_RECORD = 'boss_defeat:blood_lord';
// GGG5 페이즈 규격과 동일: 1페이즈 100→60%, 2페이즈 60→25%, 3페이즈 25→0%.
export const PHASE_ENTRY_HP_PCT = Object.freeze([100, 60, 25]);
export const LEDGER_MAX = 1000;

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

// 페이즈별 부위 2종. breakDamage는 해당 부위에 누적돼야 하는 피해 가설값이다.
// drops chancePct 합은 부위마다 100이며, roll 한 번으로 한 항목만 고른다.
export const PART_REWARDS = deepFreeze([
  {
    partId: 'crimson_horn', nameKo: '진홍 뿔', phaseId: 'phase_1', phaseIndex: 1,
    breakDamage: 900, silver: 120, xp: 90,
    drops: [
      { itemId: 'crimson_horn_fragment', nameKo: '진홍 뿔 조각', grade: 'common', quantity: 2, chancePct: 60 },
      { itemId: 'blood_crystal', nameKo: '피의 결정', grade: 'rare', quantity: 1, chancePct: 32 },
      { itemId: 'crimson_horn_core', nameKo: '진홍 뿔 핵', grade: 'legendary', quantity: 1, chancePct: 8 },
    ],
  },
  {
    partId: 'blood_claw', nameKo: '피의 갈퀴', phaseId: 'phase_1', phaseIndex: 1,
    breakDamage: 1100, silver: 140, xp: 105,
    drops: [
      { itemId: 'blood_claw_shard', nameKo: '피의 갈퀴 파편', grade: 'common', quantity: 2, chancePct: 60 },
      { itemId: 'blood_crystal', nameKo: '피의 결정', grade: 'rare', quantity: 1, chancePct: 32 },
      { itemId: 'blood_claw_core', nameKo: '피의 갈퀴 핵', grade: 'legendary', quantity: 1, chancePct: 8 },
    ],
  },
  {
    partId: 'ruptured_vein_core', nameKo: '파열된 혈관 핵', phaseId: 'phase_2', phaseIndex: 2,
    breakDamage: 1500, silver: 220, xp: 170,
    drops: [
      { itemId: 'vein_crystal', nameKo: '혈관 결정', grade: 'common', quantity: 2, chancePct: 55 },
      { itemId: 'blood_crystal', nameKo: '피의 결정', grade: 'rare', quantity: 2, chancePct: 35 },
      { itemId: 'ruptured_vein_heart', nameKo: '파열된 혈관 심장', grade: 'legendary', quantity: 1, chancePct: 10 },
    ],
  },
  {
    partId: 'crimson_wing', nameKo: '진홍 날개', phaseId: 'phase_2', phaseIndex: 2,
    breakDamage: 1700, silver: 260, xp: 195,
    drops: [
      { itemId: 'crimson_feather', nameKo: '진홍 깃털', grade: 'common', quantity: 3, chancePct: 55 },
      { itemId: 'blood_crystal', nameKo: '피의 결정', grade: 'rare', quantity: 2, chancePct: 35 },
      { itemId: 'crimson_wing_membrane', nameKo: '진홍 날개막', grade: 'legendary', quantity: 1, chancePct: 10 },
    ],
  },
  {
    partId: 'abyss_heart', nameKo: '심연 심장', phaseId: 'phase_3', phaseIndex: 3,
    breakDamage: 2200, silver: 420, xp: 330,
    drops: [
      { itemId: 'abyss_heart_shard', nameKo: '심연 심장 파편', grade: 'rare', quantity: 2, chancePct: 55 },
      { itemId: 'blood_crystal', nameKo: '피의 결정', grade: 'rare', quantity: 3, chancePct: 33 },
      { itemId: 'abyss_heart_core', nameKo: '심연 심장 핵', grade: 'legendary', quantity: 1, chancePct: 12 },
    ],
  },
  {
    partId: 'blood_crown', nameKo: '피의 왕관', phaseId: 'phase_3', phaseIndex: 3,
    breakDamage: 2600, silver: 520, xp: 410,
    drops: [
      { itemId: 'blood_crown_shard', nameKo: '피의 왕관 파편', grade: 'rare', quantity: 2, chancePct: 55 },
      { itemId: 'blood_crystal', nameKo: '피의 결정', grade: 'rare', quantity: 3, chancePct: 33 },
      { itemId: 'blood_crown_gem', nameKo: '피의 왕관 보석', grade: 'legendary', quantity: 1, chancePct: 12 },
    ],
  },
]);

// 조건부 보너스: 격파 기록이 있을 때만, 조건을 실제로 만족한 것만 지급한다.
export const CONDITIONAL_BONUSES = deepFreeze([
  { bonusId: 'swift_clear', nameKo: '신속한 격파', conditionKo: '300초 안에 격파', silver: 300, xp: 220 },
  { bonusId: 'flawless', nameKo: '무결점 격파', conditionKo: '사망 없이 격파', silver: 250, xp: 180 },
  { bonusId: 'no_potion', nameKo: '물약 없는 격파', conditionKo: '물약을 쓰지 않고 격파', silver: 150, xp: 110 },
  { bonusId: 'all_parts_broken', nameKo: '전 부위 파괴', conditionKo: '여섯 부위를 모두 파괴하고 격파', silver: 450, xp: 340 },
  { bonusId: 'enrage_skip', nameKo: '격노 없는 격파', conditionKo: '격노를 보지 않고 격파', silver: 200, xp: 150 },
]);

export const SWIFT_CLEAR_MAX_SEC = 300;

const PHASE_IDS = ['phase_1', 'phase_2', 'phase_3'];
const GRADES = new Set(['common', 'rare', 'legendary']);
const HANGUL = /[가-힣]/;
const ID_PATTERN = /^[a-z][a-z0-9_]*$/;
const RUN_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const PART_RECEIPT_PATTERN = /^act1_boss_part:([A-Za-z0-9][A-Za-z0-9_-]{0,63}):([a-z][a-z0-9_]*)$/;
const BONUS_RECEIPT_PATTERN = /^act1_boss_bonus:([A-Za-z0-9][A-Za-z0-9_-]{0,63}):([a-z][a-z0-9_]*)$/;
const PART_RECORD_PATTERN = /^boss_part_break:([A-Za-z0-9][A-Za-z0-9_-]{0,63}):([a-z][a-z0-9_]*)$/;

// --- descriptor 스냅샷: getter를 실행하지 않고 오염 입력을 fail-closed로 거른다 ---
function snapshotObject(value, allowedKeys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return null;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const out = {};
  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key !== 'string') return null;
    if (allowedKeys && !allowedKeys.includes(key)) return null;
    const desc = descriptors[key];
    if (!('value' in desc)) return null;
    out[key] = desc.value;
  }
  return out;
}

function snapshotArray(value) {
  if (!Array.isArray(value)) return null;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const lengthDesc = descriptors.length;
  if (!lengthDesc || !('value' in lengthDesc)) return null;
  const length = lengthDesc.value;
  if (!Number.isSafeInteger(length) || length < 0 || length > LEDGER_MAX) return null;
  const out = new Array(length);
  for (const key of Reflect.ownKeys(descriptors)) {
    if (key === 'length') continue;
    if (typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key)) return null;
    const idx = Number(key);
    if (idx >= length) return null;
    const desc = descriptors[key];
    if (!('value' in desc)) return null;
    out[idx] = desc.value;
  }
  for (let i = 0; i < length; i += 1) {
    if (!(i in out)) return null; // sparse 배열 거부
  }
  return out;
}

function isBoundedNumber(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isKoreanLabel(value) {
  return typeof value === 'string' && value.length >= 2 && value.length <= 60 && HANGUL.test(value);
}

function copy(value) {
  return JSON.parse(JSON.stringify(value));
}

export function resolveBossId(id) {
  if (id === BOSS_ID || id === BOSS_ALIAS) return BOSS_ID;
  return null;
}

export function partReceiptId(runId, partId) {
  if (typeof runId !== 'string' || !RUN_ID_PATTERN.test(runId)) return null;
  if (!PART_REWARDS.some((p) => p.partId === partId)) return null;
  return `act1_boss_part:${runId}:${partId}`;
}

export function bonusReceiptId(runId, bonusId) {
  if (typeof runId !== 'string' || !RUN_ID_PATTERN.test(runId)) return null;
  if (!CONDITIONAL_BONUSES.some((b) => b.bonusId === bonusId)) return null;
  return `act1_boss_bonus:${runId}:${bonusId}`;
}

// 회차별 정본 격파 기록. 전역 DEFEAT_RECORD(해금용)만으로는 보너스가 열리지 않는다.
export function defeatRecordForRun(runId) {
  if (typeof runId !== 'string' || !RUN_ID_PATTERN.test(runId)) return null;
  return `${DEFEAT_RECORD}:${runId}`;
}

export function partBreakRecord(runId, partId) {
  if (typeof runId !== 'string' || !RUN_ID_PATTERN.test(runId)) return null;
  if (!PART_REWARDS.some((p) => p.partId === partId)) return null;
  return `boss_part_break:${runId}:${partId}`;
}

function validateDrop(raw) {
  const d = snapshotObject(raw, ['itemId', 'nameKo', 'grade', 'quantity', 'chancePct']);
  if (!d) return false;
  if (typeof d.itemId !== 'string' || !ID_PATTERN.test(d.itemId)) return false;
  if (!isKoreanLabel(d.nameKo)) return false;
  if (!GRADES.has(d.grade)) return false;
  if (!Number.isSafeInteger(d.quantity) || d.quantity < 1 || d.quantity > 99) return false;
  if (!isBoundedNumber(d.chancePct, 0, 100) || d.chancePct <= 0) return false;
  return true;
}

export function validatePartReward(raw) {
  const p = snapshotObject(raw, ['partId', 'nameKo', 'phaseId', 'phaseIndex', 'breakDamage', 'silver', 'xp', 'drops']);
  if (!p) return false;
  const canonical = PART_REWARDS.find((x) => x.partId === p.partId);
  if (!canonical) return false;
  if (!isKoreanLabel(p.nameKo)) return false;
  if (p.phaseId !== canonical.phaseId || p.phaseIndex !== canonical.phaseIndex) return false;
  if (PHASE_IDS[p.phaseIndex - 1] !== p.phaseId) return false;
  if (!isBoundedNumber(p.breakDamage, 1, 1e9)) return false;
  if (!Number.isSafeInteger(p.silver) || p.silver < 0 || p.silver > 100000) return false;
  if (!Number.isSafeInteger(p.xp) || p.xp < 0 || p.xp > 100000) return false;
  const drops = snapshotArray(p.drops);
  if (!drops || drops.length < 1 || drops.length > 8) return false;
  let chanceSum = 0;
  const itemIds = new Set();
  for (const drop of drops) {
    if (!validateDrop(drop)) return false;
    if (itemIds.has(drop.itemId)) return false;
    itemIds.add(drop.itemId);
    chanceSum += drop.chancePct;
  }
  if (Math.abs(chanceSum - 100) > 1e-9) return false;
  return true;
}

export function validateBonus(raw) {
  const b = snapshotObject(raw, ['bonusId', 'nameKo', 'conditionKo', 'silver', 'xp']);
  if (!b) return false;
  if (!CONDITIONAL_BONUSES.some((x) => x.bonusId === b.bonusId)) return false;
  if (!isKoreanLabel(b.nameKo) || !isKoreanLabel(b.conditionKo)) return false;
  if (!Number.isSafeInteger(b.silver) || b.silver < 0 || b.silver > 100000) return false;
  if (!Number.isSafeInteger(b.xp) || b.xp < 0 || b.xp > 100000) return false;
  return true;
}

export function validateCatalog(rawParts, rawBonuses) {
  const parts = rawParts === undefined ? PART_REWARDS : snapshotArray(rawParts);
  const bonuses = rawBonuses === undefined ? CONDITIONAL_BONUSES : snapshotArray(rawBonuses);
  if (!parts || parts.length !== PART_REWARDS.length) return false;
  if (!bonuses || bonuses.length !== CONDITIONAL_BONUSES.length) return false;
  const partIds = new Set();
  let prevPhaseSilver = -1;
  for (let i = 0; i < parts.length; i += 1) {
    if (!validatePartReward(parts[i])) return false;
    if (parts[i].partId !== PART_REWARDS[i].partId) return false; // 정본 순서/구성 고정
    if (partIds.has(parts[i].partId)) return false;
    partIds.add(parts[i].partId);
    // 페이즈가 오를수록 부위 보상이 줄지 않는다.
    if (i > 0 && parts[i].phaseIndex > parts[i - 1].phaseIndex) {
      if (parts[i].silver < prevPhaseSilver) return false;
    }
    prevPhaseSilver = Math.max(prevPhaseSilver, parts[i].silver);
  }
  const bonusIds = new Set();
  for (let i = 0; i < bonuses.length; i += 1) {
    if (!validateBonus(bonuses[i])) return false;
    if (bonuses[i].bonusId !== CONDITIONAL_BONUSES[i].bonusId) return false;
    if (bonusIds.has(bonuses[i].bonusId)) return false;
    bonusIds.add(bonuses[i].bonusId);
  }
  return true;
}

export function getPartReward(partId) {
  const part = PART_REWARDS.find((p) => p.partId === partId);
  return part ? copy(part) : null;
}

export function listPartRewards(phaseId) {
  if (phaseId === undefined) return copy(PART_REWARDS);
  if (!PHASE_IDS.includes(phaseId)) return null;
  return copy(PART_REWARDS.filter((p) => p.phaseId === phaseId));
}

export function listBonuses() {
  return copy(CONDITIONAL_BONUSES);
}

// 조회 전용 미리보기: 지급하지 않는다(payout 0).
export function previewPartReward(partId) {
  const part = getPartReward(partId);
  if (!part) return { ok: false, reason: 'unknown-part', silver: 0, xp: 0, drops: [] };
  return { ok: true, queryOnly: true, silver: 0, xp: 0, part };
}

// 공통 장부 검증: 타 시스템 영수증은 무시하고, 자기 네임스페이스의
// 위조/미등록 영수증만 fail-closed로 거부한다.
function parseReceipts(raw) {
  if (raw === undefined) return [];
  const receipts = snapshotArray(raw);
  if (!receipts) return null;
  const seen = new Set();
  for (const receipt of receipts) {
    if (typeof receipt !== 'string' || receipt.length === 0 || receipt.length > 160) return null;
    if (seen.has(receipt)) return null;
    seen.add(receipt);
    if (receipt.startsWith('act1_boss_part:')) {
      const m = PART_RECEIPT_PATTERN.exec(receipt);
      if (!m || !PART_REWARDS.some((p) => p.partId === m[2])) return null;
    } else if (receipt.startsWith('act1_boss_bonus:')) {
      const m = BONUS_RECEIPT_PATTERN.exec(receipt);
      if (!m || !CONDITIONAL_BONUSES.some((b) => b.bonusId === m[2])) return null;
    }
  }
  return receipts;
}

function parseRecords(raw) {
  if (raw === undefined) return [];
  const records = snapshotArray(raw);
  if (!records) return null;
  for (const record of records) {
    if (typeof record !== 'string' || record.length === 0 || record.length > 160) return null;
    if (record.startsWith('boss_part_break:')) {
      const m = PART_RECORD_PATTERN.exec(record);
      if (!m || !PART_REWARDS.some((p) => p.partId === m[2])) return null;
    }
    if (record.startsWith('boss_defeat:') && record !== DEFEAT_RECORD
      && !/^boss_defeat:blood_lord:[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(record)) return null;
  }
  return records;
}

function rollOnce(rng) {
  let value;
  try {
    if (typeof rng === 'function') value = rng();
    else {
      const obj = snapshotObject(rng, ['next']);
      if (!obj || typeof obj.next !== 'function') return null;
      value = obj.next();
    }
  } catch {
    return null;
  }
  if (!isBoundedNumber(value, 0, 1) || value >= 1) return null;
  return value;
}

// 부위파괴 보상 계획. 같은 회차 같은 부위는 영수증으로 한 번만 지급하고,
// 재접속으로 다시 요청해도 중복은 0이며 rng를 소비하지 않는다.
export function planPartBreakReward(rawInput) {
  const fail = (reason, extra = {}) => ({
    ok: false, reason, silver: 0, xp: 0, drops: [], receiptId: null, grantsRecord: null, ...extra,
  });
  const input = snapshotObject(rawInput, ['runId', 'partId', 'bossHpPct', 'partDamage', 'records', 'receipts', 'rng']);
  if (!input) return fail('invalid-input');
  const part = PART_REWARDS.find((p) => p.partId === input.partId);
  if (!part) return fail('unknown-part');
  const receiptId = partReceiptId(input.runId, input.partId);
  if (!receiptId) return fail('invalid-run-id');
  if (!isBoundedNumber(input.bossHpPct, 0, 100)) return fail('invalid-hp-pct');
  // 아직 도달하지 않은 페이즈의 부위는 파괴될 수 없다. 페이즈가 지난 뒤의
  // 늦은 청구(재접속)는 기록이 있으면 허용한다.
  if (input.bossHpPct > PHASE_ENTRY_HP_PCT[part.phaseIndex - 1]) return fail('phase-not-reached');
  if (!isBoundedNumber(input.partDamage, 0, 1e12)) return fail('invalid-part-damage');
  if (input.partDamage < part.breakDamage) {
    return fail('part-not-broken', { remainingDamage: part.breakDamage - input.partDamage });
  }
  const records = parseRecords(input.records);
  if (!records) return fail('invalid-records');
  const requiredRecord = partBreakRecord(input.runId, input.partId);
  if (!records.includes(requiredRecord)) {
    return fail('break-record-missing', { requiresRecord: requiredRecord });
  }
  const receipts = parseReceipts(input.receipts);
  if (!receipts) return fail('invalid-receipts');
  if (receipts.includes(receiptId)) {
    return {
      ok: true, duplicate: true, silver: 0, xp: 0, drops: [],
      receiptId, partId: part.partId, grantsRecord: null,
    };
  }
  if (receipts.length + 1 > LEDGER_MAX) return fail('save-capacity');
  const roll = rollOnce(input.rng);
  if (roll === null) return fail('invalid-rng');
  let cumulative = 0;
  let chosen = part.drops[part.drops.length - 1];
  for (const drop of part.drops) {
    cumulative += drop.chancePct / 100;
    if (roll < cumulative) { chosen = drop; break; }
  }
  return {
    ok: true,
    duplicate: false,
    bossId: BOSS_ID,
    partId: part.partId,
    phaseId: part.phaseId,
    silver: part.silver,
    xp: part.xp,
    drops: [copy(chosen)],
    receiptId,
    nextReceipts: [...receipts, receiptId],
    atomicSave: ['silver', 'xp', 'drops', 'receipts'],
    grantsRecord: null,
  };
}

function bonusEligibility(input) {
  const broken = new Set(input.brokenPartIds);
  return {
    swift_clear: input.clearTimeSec <= SWIFT_CLEAR_MAX_SEC,
    flawless: input.deaths === 0,
    no_potion: input.potionsUsed === 0,
    all_parts_broken: PART_REWARDS.every((p) => broken.has(p.partId)),
    enrage_skip: input.enrageSeen === false,
  };
}

// 조건부 보너스 계획. 격파 기록 없이는 어떤 보너스도 열리지 않고,
// 이미 받은 보너스는 중복 0으로 제외한 나머지만 지급한다.
export function planConditionalBonuses(rawInput) {
  const fail = (reason, extra = {}) => ({
    ok: false, reason, silver: 0, xp: 0, bonuses: [], receiptIds: [], grantsRecord: null, ...extra,
  });
  const input = snapshotObject(rawInput, [
    'runId', 'records', 'receipts', 'clearTimeSec', 'deaths', 'potionsUsed', 'brokenPartIds', 'enrageSeen',
  ]);
  if (!input) return fail('invalid-input');
  if (typeof input.runId !== 'string' || !RUN_ID_PATTERN.test(input.runId)) return fail('invalid-run-id');
  if (!isBoundedNumber(input.clearTimeSec, 0, 86400) || input.clearTimeSec <= 0) return fail('invalid-clear-time');
  if (!Number.isSafeInteger(input.deaths) || input.deaths < 0 || input.deaths > 10000) return fail('invalid-deaths');
  if (!Number.isSafeInteger(input.potionsUsed) || input.potionsUsed < 0 || input.potionsUsed > 10000) return fail('invalid-potions');
  if (typeof input.enrageSeen !== 'boolean') return fail('invalid-enrage-seen');
  const brokenPartIds = snapshotArray(input.brokenPartIds);
  if (!brokenPartIds) return fail('invalid-broken-parts');
  const brokenSeen = new Set();
  for (const partId of brokenPartIds) {
    if (!PART_REWARDS.some((p) => p.partId === partId) || brokenSeen.has(partId)) {
      return fail('invalid-broken-parts');
    }
    brokenSeen.add(partId);
  }
  const records = parseRecords(input.records);
  if (!records) return fail('invalid-records');
  const requiredDefeatRecord = defeatRecordForRun(input.runId);
  if (!records.includes(requiredDefeatRecord)) {
    return fail('defeat-record-missing', { requiresRecord: requiredDefeatRecord });
  }
  // 전 부위 파괴 보너스는 주장만으로 열리지 않는다: 회차별 파괴 기록 대조.
  const eligibility = bonusEligibility({ ...input, brokenPartIds });
  if (eligibility.all_parts_broken) {
    const hasAllRecords = PART_REWARDS.every(
      (p) => records.includes(partBreakRecord(input.runId, p.partId)),
    );
    if (!hasAllRecords) eligibility.all_parts_broken = false;
  }
  const receipts = parseReceipts(input.receipts);
  if (!receipts) return fail('invalid-receipts');

  const granted = [];
  const duplicates = [];
  for (const bonus of CONDITIONAL_BONUSES) {
    if (!eligibility[bonus.bonusId]) continue;
    const receiptId = bonusReceiptId(input.runId, bonus.bonusId);
    if (receipts.includes(receiptId)) duplicates.push(bonus.bonusId);
    else granted.push({ ...copy(bonus), receiptId });
  }
  if (receipts.length + granted.length > LEDGER_MAX) return fail('save-capacity');
  const silver = granted.reduce((sum, b) => sum + b.silver, 0);
  const xp = granted.reduce((sum, b) => sum + b.xp, 0);
  if (!Number.isSafeInteger(silver) || !Number.isSafeInteger(xp)) return fail('save-capacity');
  return {
    ok: true,
    duplicate: granted.length === 0 && duplicates.length > 0,
    bossId: BOSS_ID,
    silver,
    xp,
    bonuses: granted,
    duplicateBonusIds: duplicates,
    receiptIds: granted.map((b) => b.receiptId),
    nextReceipts: [...receipts, ...granted.map((b) => b.receiptId)],
    atomicSave: ['silver', 'xp', 'receipts'],
    grantsRecord: null,
  };
}
