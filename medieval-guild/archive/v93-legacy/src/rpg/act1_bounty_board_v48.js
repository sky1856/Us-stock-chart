// FFF7 — Act I bounty board (10 bounties), pure logic, no DOM / Math.random.
// Numbers are test hypotheses until main-game integration and balance QA.
// A claim never mints a defeat record: the canonical record must already
// exist (boss bounty requires boss_defeat:blood_lord, alias azgorath rejected).
// Reward + fixed receipt must be saved atomically by the caller.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'unverified',
  realDevice: 'unverified',
});

export const BOUNTY_LEDGER_CAP = 1000;
export const BOUNTY_ACTIVE_CAP = 3;
export const BOUNTY_COUNT = 10;

const TIERS = new Set(['common', 'rare', 'legendary']);
const TIER_SILVER_CAP = { common: 300, rare: 900, legendary: 1500 };
const TIER_XP_CAP = { common: 220, rare: 650, legendary: 1000 };
const ZONES = new Set(['blood_wastes', 'cursed_forest', 'catacombs', 'blood_corridor', 'abyss_altar']);
const ID_RE = /^[a-z][a-z0-9_]{2,47}$/;
const KOREAN_RE = /^[가-힣][가-힣 ]*[가-힣]$|^[가-힣]$/;

function freezeCatalog(rows) {
  return Object.freeze(rows.map((r) => Object.freeze({ ...r })));
}

export const ACT1_BOUNTIES = freezeCatalog([
  { id: 'bounty_bandit_chief', nameKo: '산적 두목 칼날', targetId: 'bandit_chief', zoneId: 'blood_wastes', tier: 'common', levelReq: 3, silver: 80, xp: 60, defeatRecord: 'bounty_defeat:bounty_bandit_chief', descriptionKo: '성문 밖 상단을 습격하는 산적 두목을 처치하라' },
  { id: 'bounty_wolf_alpha', nameKo: '잿빛 늑대 우두머리', targetId: 'ash_wolf_alpha', zoneId: 'cursed_forest', tier: 'common', levelReq: 5, silver: 120, xp: 90, defeatRecord: 'bounty_defeat:bounty_wolf_alpha', descriptionKo: '숲길 여행자를 노리는 늑대 우두머리를 처치하라' },
  { id: 'bounty_grave_robber', nameKo: '무덤 도굴꾼', targetId: 'grave_robber', zoneId: 'catacombs', tier: 'common', levelReq: 7, silver: 180, xp: 130, defeatRecord: 'bounty_defeat:bounty_grave_robber', descriptionKo: '카타콤의 유물을 훔치는 도굴꾼을 처치하라' },
  { id: 'bounty_blood_brute', nameKo: '피투성이 거한', targetId: 'blood_brute', zoneId: 'blood_wastes', tier: 'rare', levelReq: 9, silver: 260, xp: 190, defeatRecord: 'bounty_defeat:bounty_blood_brute', descriptionKo: '황무지를 공포에 빠뜨린 거한을 처치하라' },
  { id: 'bounty_fallen_guard', nameKo: '타락한 수호병 대장', targetId: 'fallen_guard_captain', zoneId: 'catacombs', tier: 'rare', levelReq: 11, silver: 340, xp: 250, defeatRecord: 'bounty_defeat:bounty_fallen_guard', descriptionKo: '카타콤을 지키던 타락한 대장을 처치하라' },
  { id: 'bounty_ash_priest', nameKo: '잿빛 신도 제사장', targetId: 'ash_cult_priest', zoneId: 'blood_corridor', tier: 'rare', levelReq: 12, silver: 420, xp: 310, defeatRecord: 'bounty_defeat:bounty_ash_priest', descriptionKo: '피의 회랑에서 의식을 여는 제사장을 처치하라' },
  { id: 'bounty_fallen_knight', nameKo: '타락기사', targetId: 'fallen_knight', zoneId: 'blood_corridor', tier: 'rare', levelReq: 13, silver: 520, xp: 380, defeatRecord: 'bounty_defeat:bounty_fallen_knight', descriptionKo: '심연에 맹세한 타락기사를 처치하라' },
  { id: 'bounty_abyss_assassin', nameKo: '심연 암살자', targetId: 'abyss_assassin', zoneId: 'abyss_altar', tier: 'rare', levelReq: 14, silver: 650, xp: 470, defeatRecord: 'bounty_defeat:bounty_abyss_assassin', descriptionKo: '제단의 그림자에 숨은 암살자를 처치하라' },
  { id: 'bounty_blood_witch', nameKo: '피의 마녀', targetId: 'blood_witch', zoneId: 'abyss_altar', tier: 'rare', levelReq: 15, silver: 800, xp: 580, defeatRecord: 'bounty_defeat:bounty_blood_witch', descriptionKo: '피의 의식을 이끄는 마녀를 처치하라' },
  { id: 'bounty_blood_lord', nameKo: '아즈고라스', targetId: 'blood_lord', zoneId: 'abyss_altar', tier: 'legendary', levelReq: 16, silver: 1200, xp: 900, defeatRecord: 'boss_defeat:blood_lord', descriptionKo: '심연의 군주 아즈고라스를 처치하라' },
]);

const BY_ID = new Map(ACT1_BOUNTIES.map((b) => [b.id, b]));

// --- descriptor snapshots: accessors are rejected, never executed ---
function snapshotRecord(input, allowed) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) return null;
  const descs = Object.getOwnPropertyDescriptors(input);
  const out = {};
  for (const key of Reflect.ownKeys(descs)) {
    if (typeof key !== 'string' || !allowed.has(key)) return null;
    const d = descs[key];
    if (!('value' in d) || d.enumerable !== true) return null;
    out[key] = d.value;
  }
  return out;
}

function snapshotArray(input, max) {
  if (!Array.isArray(input)) return null;
  const descs = Object.getOwnPropertyDescriptors(input);
  const lenDesc = descs.length;
  if (!lenDesc || !('value' in lenDesc)) return null;
  const len = lenDesc.value;
  if (!Number.isSafeInteger(len) || len < 0 || len > max) return null;
  const out = new Array(len);
  for (const key of Reflect.ownKeys(descs)) {
    if (key === 'length') continue;
    if (typeof key !== 'string' || !/^(0|[1-9][0-9]*)$/.test(key)) return null;
    const idx = Number(key);
    if (idx >= len) return null;
    const d = descs[key];
    if (!('value' in d) || d.enumerable !== true) return null;
    out[idx] = d.value;
  }
  for (let i = 0; i < len; i += 1) if (!(i in out)) return null; // sparse
  return out;
}

function snapshotStrings(input, max) {
  const arr = snapshotArray(input, max);
  if (!arr) return null;
  for (const v of arr) {
    if (typeof v !== 'string' || v.length === 0 || v.length > 128) return null;
  }
  return arr;
}

const BOUNTY_FIELDS = new Set(['id', 'nameKo', 'targetId', 'zoneId', 'tier', 'levelReq', 'silver', 'xp', 'defeatRecord', 'descriptionKo']);

export function expectedDefeatRecord(bounty) {
  if (!bounty || typeof bounty !== 'object') return null;
  if (bounty.targetId === 'blood_lord') return 'boss_defeat:blood_lord';
  if (typeof bounty.id !== 'string') return null;
  return `bounty_defeat:${bounty.id}`;
}

export function receiptIdFor(bountyId) {
  return BY_ID.has(bountyId) ? `bounty:${bountyId}` : null;
}

export function validateBounty(input) {
  const b = snapshotRecord(input, BOUNTY_FIELDS);
  if (!b || Object.keys(b).length !== BOUNTY_FIELDS.size) return { ok: false, reason: 'bounty-shape' };
  if (typeof b.id !== 'string' || !ID_RE.test(b.id) || !b.id.startsWith('bounty_')) return { ok: false, reason: 'bounty-id' };
  if (typeof b.targetId !== 'string' || !ID_RE.test(b.targetId)) return { ok: false, reason: 'target-id' };
  if (typeof b.nameKo !== 'string' || !KOREAN_RE.test(b.nameKo)) return { ok: false, reason: 'name-ko' };
  if (typeof b.descriptionKo !== 'string' || !KOREAN_RE.test(b.descriptionKo)) return { ok: false, reason: 'description-ko' };
  if (!ZONES.has(b.zoneId)) return { ok: false, reason: 'zone' };
  if (!TIERS.has(b.tier)) return { ok: false, reason: 'tier' };
  if (!Number.isSafeInteger(b.levelReq) || b.levelReq < 1 || b.levelReq > 20) return { ok: false, reason: 'level-req' };
  if (!Number.isSafeInteger(b.silver) || b.silver <= 0 || b.silver > TIER_SILVER_CAP[b.tier]) return { ok: false, reason: 'silver-cap' };
  if (!Number.isSafeInteger(b.xp) || b.xp <= 0 || b.xp > TIER_XP_CAP[b.tier]) return { ok: false, reason: 'xp-cap' };
  if (b.defeatRecord !== expectedDefeatRecord(b)) return { ok: false, reason: 'defeat-record' };
  if (b.tier === 'legendary' && b.targetId !== 'blood_lord') return { ok: false, reason: 'legendary-target' };
  return { ok: true, bounty: { ...b } };
}

export function validateCatalog(input = ACT1_BOUNTIES) {
  const rows = snapshotArray(input, BOUNTY_COUNT);
  if (!rows || rows.length !== BOUNTY_COUNT) return { ok: false, reason: 'catalog-count' };
  const ids = new Set(); const targets = new Set(); let legendary = 0;
  let prev = null;
  for (const row of rows) {
    const v = validateBounty(row);
    if (!v.ok) return v;
    const b = v.bounty;
    if (ids.has(b.id) || targets.has(b.targetId)) return { ok: false, reason: 'catalog-duplicate' };
    ids.add(b.id); targets.add(b.targetId);
    if (b.tier === 'legendary') legendary += 1;
    if (prev && (b.levelReq < prev.levelReq || b.silver <= prev.silver || b.xp <= prev.xp)) {
      return { ok: false, reason: 'catalog-monotonic' };
    }
    prev = b;
  }
  if (legendary !== 1 || rows[rows.length - 1].targetId !== 'blood_lord') return { ok: false, reason: 'catalog-finale' };
  return { ok: true, count: rows.length };
}

export function getBounty(bountyId) {
  const b = BY_ID.get(bountyId);
  return b ? { ...b } : null;
}

export function listBounties(filter) {
  if (filter === undefined) return ACT1_BOUNTIES.map((b) => ({ ...b }));
  const f = snapshotRecord(filter, new Set(['tier', 'zoneId', 'maxLevel']));
  if (!f) return null;
  if (f.tier !== undefined && !TIERS.has(f.tier)) return null;
  if (f.zoneId !== undefined && !ZONES.has(f.zoneId)) return null;
  if (f.maxLevel !== undefined && (!Number.isSafeInteger(f.maxLevel) || f.maxLevel < 1 || f.maxLevel > 60)) return null;
  return ACT1_BOUNTIES
    .filter((b) => (f.tier === undefined || b.tier === f.tier)
      && (f.zoneId === undefined || b.zoneId === f.zoneId)
      && (f.maxLevel === undefined || b.levelReq <= f.maxLevel))
    .map((b) => ({ ...b }));
}

// --- shared state validation ---
function parseLevel(v) {
  return Number.isSafeInteger(v) && v >= 1 && v <= 60 ? v : null;
}

function parseAccepted(input) {
  const arr = snapshotStrings(input, BOUNTY_ACTIVE_CAP);
  if (!arr) return null;
  const seen = new Set();
  for (const id of arr) {
    if (!BY_ID.has(id) || seen.has(id)) return null;
    seen.add(id);
  }
  return arr;
}

// Other systems' receipts in a shared ledger are ignored; malformed
// own-namespace (bounty:) receipts fail closed.
function parseReceipts(input) {
  const arr = snapshotStrings(input, BOUNTY_LEDGER_CAP);
  if (!arr) return null;
  const own = new Set();
  for (const r of arr) {
    if (!r.startsWith('bounty:')) continue;
    const id = r.slice('bounty:'.length);
    if (!BY_ID.has(id) || own.has(r)) return null;
    own.add(r);
  }
  return { all: arr, own };
}

function parseRecords(input) {
  const arr = snapshotStrings(input, BOUNTY_LEDGER_CAP);
  if (!arr) return null;
  const set = new Set();
  for (const r of arr) {
    if (set.has(r)) return null;
    set.add(r);
    if (r === 'boss_defeat:azgorath') return null; // alias is not canonical
    if (r.startsWith('bounty_defeat:')) {
      const id = r.slice('bounty_defeat:'.length);
      const b = BY_ID.get(id);
      if (!b || b.targetId === 'blood_lord') return null;
    }
  }
  return set;
}

function fail(reason, extra = {}) {
  return { ok: false, reason, silver: 0, xp: 0, ...extra };
}

const ACCEPT_FIELDS = new Set(['bountyId', 'level', 'acceptedIds', 'receipts']);
export function planAccept(input) {
  const s = snapshotRecord(input, ACCEPT_FIELDS);
  if (!s) return fail('input-shape');
  const bounty = BY_ID.get(s.bountyId);
  if (!bounty) return fail('unknown-bounty');
  const level = parseLevel(s.level);
  const accepted = parseAccepted(s.acceptedIds);
  const receipts = parseReceipts(s.receipts);
  if (level === null || !accepted || !receipts) return fail('state-shape');
  if (receipts.own.has(receiptIdFor(bounty.id))) return fail('already-claimed');
  if (accepted.includes(bounty.id)) return { ok: true, duplicate: true, bountyId: bounty.id, nextAcceptedIds: [...accepted] };
  if (level < bounty.levelReq) return fail('level-gate', { levelReq: bounty.levelReq });
  if (accepted.length >= BOUNTY_ACTIVE_CAP) return fail('active-cap', { cap: BOUNTY_ACTIVE_CAP });
  return { ok: true, duplicate: false, bountyId: bounty.id, nextAcceptedIds: [...accepted, bounty.id] };
}

const ABANDON_FIELDS = new Set(['bountyId', 'acceptedIds', 'receipts']);
export function planAbandon(input) {
  const s = snapshotRecord(input, ABANDON_FIELDS);
  if (!s) return fail('input-shape');
  const bounty = BY_ID.get(s.bountyId);
  if (!bounty) return fail('unknown-bounty');
  const accepted = parseAccepted(s.acceptedIds);
  const receipts = parseReceipts(s.receipts);
  if (!accepted || !receipts) return fail('state-shape');
  if (receipts.own.has(receiptIdFor(bounty.id))) return fail('already-claimed');
  if (!accepted.includes(bounty.id)) return fail('not-accepted');
  return { ok: true, bountyId: bounty.id, nextAcceptedIds: accepted.filter((id) => id !== bounty.id) };
}

const CLAIM_FIELDS = new Set(['bountyId', 'level', 'acceptedIds', 'records', 'receipts', 'silver', 'xp']);
export function planClaim(input) {
  const s = snapshotRecord(input, CLAIM_FIELDS);
  if (!s) return fail('input-shape');
  const bounty = BY_ID.get(s.bountyId);
  if (!bounty) return fail('unknown-bounty');
  const level = parseLevel(s.level);
  const accepted = parseAccepted(s.acceptedIds);
  const records = parseRecords(s.records);
  const receipts = parseReceipts(s.receipts);
  if (level === null || !accepted || !records || !receipts) return fail('state-shape');
  if (!Number.isSafeInteger(s.silver) || s.silver < 0 || !Number.isSafeInteger(s.xp) || s.xp < 0) return fail('balance-shape');
  const receiptId = receiptIdFor(bounty.id);
  // Already paid (e.g. reconnect retransmission): duplicate, payout 0,
  // even though the bounty is no longer in acceptedIds.
  if (receipts.own.has(receiptId)) {
    return { ok: true, duplicate: true, bountyId: bounty.id, receiptId, silver: 0, xp: 0, nextAcceptedIds: [...accepted], nextReceipts: [...receipts.all], nextSilver: s.silver, nextXp: s.xp };
  }
  if (!accepted.includes(bounty.id)) return fail('not-accepted');
  if (level < bounty.levelReq) return fail('level-gate', { levelReq: bounty.levelReq });
  if (!records.has(bounty.defeatRecord)) return fail('defeat-record-missing', { requiresRecord: bounty.defeatRecord, grantsRecord: null });
  if (receipts.all.length >= BOUNTY_LEDGER_CAP) return fail('save-capacity');
  const nextSilver = s.silver + bounty.silver;
  const nextXp = s.xp + bounty.xp;
  if (!Number.isSafeInteger(nextSilver) || !Number.isSafeInteger(nextXp)) return fail('save-capacity');
  return {
    ok: true,
    duplicate: false,
    bountyId: bounty.id,
    receiptId,
    silver: bounty.silver,
    xp: bounty.xp,
    grantsRecord: null,
    nextAcceptedIds: accepted.filter((id) => id !== bounty.id),
    nextReceipts: [...receipts.all, receiptId],
    nextSilver,
    nextXp,
    atomicSave: { receiptId, silverDelta: bounty.silver, xpDelta: bounty.xp, mustSaveTogether: true },
  };
}

const CLAIM_ALL_FIELDS = new Set(['bountyIds', 'level', 'acceptedIds', 'records', 'receipts', 'silver', 'xp']);
export function planClaimAll(input) {
  const s = snapshotRecord(input, CLAIM_ALL_FIELDS);
  if (!s) return fail('input-shape');
  const ids = snapshotStrings(s.bountyIds, BOUNTY_ACTIVE_CAP);
  if (!ids || ids.length === 0 || new Set(ids).size !== ids.length) return fail('bounty-ids');
  let state = { level: s.level, acceptedIds: s.acceptedIds, records: s.records, receipts: s.receipts, silver: s.silver, xp: s.xp };
  let silver = 0; let xp = 0; const claimed = [];
  for (const bountyId of ids) {
    const r = planClaim({ bountyId, ...state });
    if (!r.ok || r.duplicate) return fail(r.ok ? 'duplicate' : r.reason, { bountyId });
    silver += r.silver; xp += r.xp; claimed.push(bountyId);
    state = { ...state, acceptedIds: r.nextAcceptedIds, receipts: r.nextReceipts, silver: r.nextSilver, xp: r.nextXp };
  }
  return {
    ok: true, claimed, silver, xp,
    nextAcceptedIds: state.acceptedIds, nextReceipts: state.receipts,
    nextSilver: state.silver, nextXp: state.xp,
    atomicSave: { receiptIds: claimed.map(receiptIdFor), silverDelta: silver, xpDelta: xp, mustSaveTogether: true },
  };
}

const BOARD_FIELDS = new Set(['level', 'acceptedIds', 'records', 'receipts']);
export function planBoard(input) {
  const s = snapshotRecord(input, BOARD_FIELDS);
  if (!s) return fail('input-shape');
  const level = parseLevel(s.level);
  const accepted = parseAccepted(s.acceptedIds);
  const records = parseRecords(s.records);
  const receipts = parseReceipts(s.receipts);
  if (level === null || !accepted || !records || !receipts) return fail('state-shape');
  const entries = ACT1_BOUNTIES.map((b) => {
    let status;
    if (receipts.own.has(receiptIdFor(b.id))) status = 'claimed';
    else if (accepted.includes(b.id)) status = records.has(b.defeatRecord) ? 'claimable' : 'accepted';
    else if (level < b.levelReq) status = 'locked';
    else status = 'available';
    return { bountyId: b.id, nameKo: b.nameKo, tier: b.tier, levelReq: b.levelReq, silver: b.silver, xp: b.xp, status };
  });
  return { ok: true, entries, activeCount: accepted.length, activeCap: BOUNTY_ACTIVE_CAP };
}
