// AAA7 — 일일/주간 출석 & 시즌 패스 30단계 보상 순수 로직 (season_pass_v47)
// 신규 파일 전용. DOM/Math.random 없음. 입력 -> 계획 반환만 하며 실제 지급·저장은 본편이 한다.
// 숫자는 테스트 가설이며 밸런스 확정값이 아니다. 보상과 영수증 키는 원자 저장해야 한다.
// 영수증 키는 외부 receiptId를 받지 않고 날짜/주차/시즌+단계+트랙으로 내부 생성한다(우회 차단).

export const VERIFICATION_LEVELS = Object.freeze({
  MODULE: 'module-tested',
  INTEGRATION: 'main-integration-unverified',
  DEVICE: 'real-device-unverified',
});

export const SEASON_ID = 'S1';
export const MAX_SEASON_XP = 1000000;
export const TIER_COUNT = 30;
export const DAILY_CYCLE_DAYS = 7;
export const WEEKLY_CYCLE_WEEKS = 4;

const REWARD_TYPES = new Set(['silver', 'potion', 'material', 'ticket', 'cosmetic', 'title']);
const REWARD_CAPS = Object.freeze({ silver: 5000, potion: 10, material: 50, ticket: 5, cosmetic: 1, title: 1 });
const TRACKS = new Set(['free', 'premium']);
const ID_RE = /^[a-z][a-z0-9_]{1,40}$/;
const KO_RE = /^[가-힣][가-힣0-9 ·\-]{0,29}$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const WEEK_RE = /^(\d{4})-W(\d{2})$/;
const DAILY_KEY_RE = /^daily:\d{4}-\d{2}-\d{2}$/;
const WEEKLY_KEY_RE = /^weekly:\d{4}-W\d{2}$/;
const TIER_KEY_RE = /^season:S\d+:tier:(0[1-9]|[12]\d|30):(free|premium)$/;

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}

// descriptor 전용 스냅샷: accessor(getter)는 호출하지 않고 거부한다. 비열거 접근자도 거부.
function snapObject(v, allowedKeys, requiredKeys) {
  if (!isPlainObject(v)) return null;
  const allowed = new Set(allowedKeys);
  const out = {};
  for (const key of Reflect.ownKeys(v)) {
    if (typeof key !== 'string' || !allowed.has(key)) return null;
    const d = Object.getOwnPropertyDescriptor(v, key);
    if (!d || !('value' in d) || !d.enumerable) return null;
    out[key] = d.value;
  }
  for (const k of requiredKeys) if (!(k in out)) return null;
  return out;
}

function snapArray(v, maxLen) {
  if (!Array.isArray(v)) return null;
  const lenDesc = Object.getOwnPropertyDescriptor(v, 'length');
  if (!lenDesc || !('value' in lenDesc)) return null;
  const len = lenDesc.value;
  if (!Number.isSafeInteger(len) || len < 0 || len > maxLen) return null;
  for (const key of Reflect.ownKeys(v)) {
    if (key === 'length') continue;
    if (typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= len) return null;
    const d = Object.getOwnPropertyDescriptor(v, key);
    if (!d || !('value' in d) || !d.enumerable) return null;
  }
  const out = new Array(len);
  for (let i = 0; i < len; i++) {
    const d = Object.getOwnPropertyDescriptor(v, String(i));
    if (!d || !('value' in d)) return null; // sparse hole 거부
    out[i] = d.value;
  }
  return out;
}

function isIntIn(v, lo, hi) { return Number.isSafeInteger(v) && v >= lo && v <= hi; }

function validDateKey(s) {
  if (typeof s !== 'string') return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (y < 2020 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

// ISO 주차 실존 검증(공통): 53주는 1월1일이 목요일이거나 윤년+수요일인 해에만 존재한다.
export function isoWeeksInYear(y) {
  if (!isIntIn(y, 2020, 2100)) return null;
  const jan1 = new Date(Date.UTC(y, 0, 1)).getUTCDay(); // 0=일
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  return jan1 === 4 || (leap && jan1 === 3) ? 53 : 52;
}
export function isValidIsoWeekKey(s) {
  if (typeof s !== 'string') return false;
  const m = WEEK_RE.exec(s);
  if (!m) return false;
  const y = Number(m[1]), w = Number(m[2]);
  const max = isoWeeksInYear(y);
  return max !== null && w >= 1 && w <= max;
}
function validWeekKey(s) { return isValidIsoWeekKey(s); }
// 서버 기준 KST(UTC+9) ISO 주차 생성기: 본편은 클라이언트 주차 문자열이 아니라 서버 시각으로 currentWeekKey를 만든다.
export function kstIsoWeekKey(serverEpochMs) {
  if (!Number.isSafeInteger(serverEpochMs)) return null;
  const kst = new Date(serverEpochMs + 9 * 3600 * 1000);
  if (Number.isNaN(kst.getTime())) return null;
  const d = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()));
  const day = d.getUTCDay() || 7; // 월=1..일=7
  d.setUTCDate(d.getUTCDate() + 4 - day); // 해당 주의 목요일
  const isoYear = d.getUTCFullYear();
  if (isoYear < 2020 || isoYear > 2100) return null;
  const yearStart = Date.UTC(isoYear, 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / 86400000 + 1) / 7);
  const key = `${isoYear}-W${String(week).padStart(2, '0')}`;
  return isValidIsoWeekKey(key) ? key : null;
}

function reward(type, itemId, amount, labelKo) {
  return Object.freeze({ type, itemId, amount, labelKo });
}

export function validateReward(v) {
  const r = snapObject(v, ['type', 'itemId', 'amount', 'labelKo'], ['type', 'itemId', 'amount', 'labelKo']);
  if (!r) return { ok: false, errors: ['reward-shape'] };
  const errors = [];
  if (typeof r.type !== 'string' || !REWARD_TYPES.has(r.type)) errors.push('reward-type');
  if (typeof r.itemId !== 'string' || !ID_RE.test(r.itemId)) errors.push('reward-item');
  if (errors.length === 0 && !isIntIn(r.amount, 1, REWARD_CAPS[r.type])) errors.push('reward-amount');
  if (typeof r.labelKo !== 'string' || !KO_RE.test(r.labelKo)) errors.push('reward-label');
  return errors.length ? { ok: false, errors } : { ok: true, errors: [] };
}

// 일일 출석 7일 순환 (한국 시간 자정 기준 날짜 키는 본편이 공급)
export const DAILY_ATTENDANCE = Object.freeze([
  reward('silver', 'silver', 100, '은화'),
  reward('potion', 'potion_heal', 2, '회복 물약'),
  reward('material', 'iron_ore', 5, '철광석'),
  reward('silver', 'silver', 200, '은화'),
  reward('ticket', 'dungeon_ticket', 1, '던전 입장권'),
  reward('material', 'salt_crystal', 3, '소금 결정'),
  reward('silver', 'silver', 500, '은화'),
]);

// 주간 출석 4주 순환
export const WEEKLY_ATTENDANCE = Object.freeze([
  reward('silver', 'silver', 300, '은화'),
  reward('ticket', 'raid_ticket', 1, '레이드 입장권'),
  reward('material', 'mithril_shard', 2, '미스릴 파편'),
  reward('cosmetic', 'cloak_salt_banner', 1, '소금 깃발 망토'),
]);

function tierReward(tier, track) {
  const milestone = tier % 10 === 0;
  if (track === 'premium') {
    if (tier === 30) return reward('title', 'title_salt_sovereign', 1, '소금의 군주 칭호');
    if (milestone) return reward('cosmetic', `aura_season_${tier}`, 1, '시즌 오라');
    if (tier % 5 === 0) return reward('ticket', 'raid_ticket', 2, '레이드 입장권');
    return reward('silver', 'silver', 100 + tier * 20, '은화');
  }
  if (milestone) return reward('ticket', 'dungeon_ticket', 3, '던전 입장권');
  if (tier % 5 === 0) return reward('material', 'mithril_shard', 1, '미스릴 파편');
  if (tier % 2 === 0) return reward('potion', 'potion_heal', 2, '회복 물약');
  return reward('silver', 'silver', 50 + tier * 10, '은화');
}

// 시즌 패스 30단계: 필요 경험치는 단조 증가(단계당 100, 누적)
export const SEASON_TIERS = Object.freeze(Array.from({ length: TIER_COUNT }, (_, i) => {
  const tier = i + 1;
  return Object.freeze({
    tier,
    xpRequired: tier * 100,
    free: tierReward(tier, 'free'),
    premium: tierReward(tier, 'premium'),
  });
}));

export function validateTier(v) {
  const t = snapObject(v, ['tier', 'xpRequired', 'free', 'premium'], ['tier', 'xpRequired', 'free', 'premium']);
  if (!t) return { ok: false, errors: ['tier-shape'] };
  const errors = [];
  if (!isIntIn(t.tier, 1, TIER_COUNT)) errors.push('tier-range');
  if (!isIntIn(t.xpRequired, 100, TIER_COUNT * 100)) errors.push('tier-xp');
  if (errors.length === 0 && t.xpRequired !== t.tier * 100) errors.push('tier-xp-mismatch');
  if (!validateReward(t.free).ok) errors.push('tier-free');
  if (!validateReward(t.premium).ok) errors.push('tier-premium');
  return errors.length ? { ok: false, errors } : { ok: true, errors: [] };
}

export function validateCatalog(tiers = SEASON_TIERS) {
  const arr = snapArray(tiers, TIER_COUNT);
  if (!arr || arr.length !== TIER_COUNT) return { ok: false, errors: ['catalog-size'] };
  const seen = new Set();
  let prevXp = 0;
  for (let i = 0; i < arr.length; i++) {
    if (!validateTier(arr[i]).ok) return { ok: false, errors: [`tier-${i + 1}`] };
    const t = arr[i];
    if (t.tier !== i + 1 || seen.has(t.tier)) return { ok: false, errors: ['catalog-order'] };
    if (t.xpRequired <= prevXp) return { ok: false, errors: ['catalog-xp-monotonic'] };
    seen.add(t.tier);
    prevXp = t.xpRequired;
  }
  for (const r of [...DAILY_ATTENDANCE, ...WEEKLY_ATTENDANCE]) {
    if (!validateReward(r).ok) return { ok: false, errors: ['attendance-reward'] };
  }
  if (DAILY_ATTENDANCE.length !== DAILY_CYCLE_DAYS) return { ok: false, errors: ['daily-size'] };
  if (WEEKLY_ATTENDANCE.length !== WEEKLY_CYCLE_WEEKS) return { ok: false, errors: ['weekly-size'] };
  return { ok: true, errors: [] };
}

export function getTier(tier) {
  if (!isIntIn(tier, 1, TIER_COUNT)) return null;
  return SEASON_TIERS[tier - 1];
}

export function listTiers() { return SEASON_TIERS.slice(); }

function fail(reason) { return { ok: false, reason, reward: null, receiptKey: null, duplicate: false }; }

function claimedKeySet(v, re, maxLen) {
  const arr = snapArray(v, maxLen);
  if (!arr) return null;
  const set = new Set();
  for (const k of arr) {
    if (typeof k !== 'string' || !re.test(k) || set.has(k)) return null;
    set.add(k);
  }
  return set;
}

// 일일 출석: 오늘 날짜만 수령 가능(과거 소급·미래 선행 차단). 영수증 키는 날짜로 내부 생성.
export function planDailyCheckIn(input) {
  const s = snapObject(input, ['todayKey', 'dateKey', 'claimedKeys'], ['todayKey', 'dateKey', 'claimedKeys']);
  if (!s) return fail('input-shape');
  if (!validDateKey(s.todayKey) || !validDateKey(s.dateKey)) return fail('date-format');
  if (s.dateKey !== s.todayKey) return fail('not-today');
  const claimed = claimedKeySet(s.claimedKeys, DAILY_KEY_RE, 3660);
  if (!claimed) return fail('claimed-keys');
  for (const k of claimed) if (!validDateKey(k.slice(6))) return fail('claimed-keys');
  const receiptKey = `daily:${s.dateKey}`;
  if (claimed.has(receiptKey)) return { ok: true, reason: 'already-claimed', reward: null, receiptKey, duplicate: true };
  const cycleIndex = claimed.size % DAILY_CYCLE_DAYS;
  return {
    ok: true, reason: 'claimable', duplicate: false, receiptKey,
    cycleDay: cycleIndex + 1,
    reward: DAILY_ATTENDANCE[cycleIndex],
    atomicSave: ['reward', 'receiptKey'],
  };
}

// 주간 출석: 이번 주차만 수령 가능. 영수증 키는 주차로 내부 생성.
export function planWeeklyCheckIn(input) {
  const s = snapObject(input, ['currentWeekKey', 'weekKey', 'claimedKeys'], ['currentWeekKey', 'weekKey', 'claimedKeys']);
  if (!s) return fail('input-shape');
  if (!validWeekKey(s.currentWeekKey) || !validWeekKey(s.weekKey)) return fail('week-format');
  if (s.weekKey !== s.currentWeekKey) return fail('not-current-week');
  const claimed = claimedKeySet(s.claimedKeys, WEEKLY_KEY_RE, 520);
  if (!claimed) return fail('claimed-keys');
  for (const k of claimed) if (!validWeekKey(k.slice(7))) return fail('claimed-keys');
  const receiptKey = `weekly:${s.weekKey}`;
  if (claimed.has(receiptKey)) return { ok: true, reason: 'already-claimed', reward: null, receiptKey, duplicate: true };
  const cycleIndex = claimed.size % WEEKLY_CYCLE_WEEKS;
  return {
    ok: true, reason: 'claimable', duplicate: false, receiptKey,
    cycleWeek: cycleIndex + 1,
    reward: WEEKLY_ATTENDANCE[cycleIndex],
    atomicSave: ['reward', 'receiptKey'],
  };
}

export function planSeasonProgress(input) {
  const s = snapObject(input, ['xp'], ['xp']);
  if (!s || !isIntIn(s.xp, 0, MAX_SEASON_XP)) return { ok: false, reason: 'xp-range' };
  const currentTier = Math.min(TIER_COUNT, Math.floor(s.xp / 100));
  const nextTier = currentTier >= TIER_COUNT ? null : currentTier + 1;
  return {
    ok: true, xp: s.xp, currentTier, maxTier: TIER_COUNT,
    nextTier,
    xpToNext: nextTier === null ? 0 : nextTier * 100 - s.xp,
    complete: currentTier >= TIER_COUNT,
  };
}

// 시즌 패스 단계 보상 수령. 영수증 키는 시즌+단계+트랙으로 내부 생성(외부 receiptId 우회 차단).
export function planClaimTier(input) {
  const s = snapObject(input,
    ['seasonId', 'tier', 'track', 'xp', 'premiumOwned', 'claimedKeys'],
    ['seasonId', 'tier', 'track', 'xp', 'premiumOwned', 'claimedKeys']);
  if (!s) return fail('input-shape');
  if (s.seasonId !== SEASON_ID) return fail('season-mismatch');
  if (!isIntIn(s.tier, 1, TIER_COUNT)) return fail('tier-range');
  if (typeof s.track !== 'string' || !TRACKS.has(s.track)) return fail('track');
  if (!isIntIn(s.xp, 0, MAX_SEASON_XP)) return fail('xp-range');
  if (typeof s.premiumOwned !== 'boolean') return fail('premium-flag');
  const claimed = claimedKeySet(s.claimedKeys, TIER_KEY_RE, TIER_COUNT * 2);
  if (!claimed) return fail('claimed-keys');
  const receiptKey = `season:${s.seasonId}:tier:${String(s.tier).padStart(2, '0')}:${s.track}`;
  if (claimed.has(receiptKey)) return { ok: true, reason: 'already-claimed', reward: null, receiptKey, duplicate: true };
  const tierDef = SEASON_TIERS[s.tier - 1];
  if (s.xp < tierDef.xpRequired) return { ...fail('xp-insufficient'), receiptKey, xpRequired: tierDef.xpRequired };
  if (s.track === 'premium' && !s.premiumOwned) return { ...fail('premium-required'), receiptKey };
  return {
    ok: true, reason: 'claimable', duplicate: false, receiptKey,
    tier: s.tier, track: s.track,
    reward: tierDef[s.track],
    atomicSave: ['reward', 'receiptKey'],
  };
}

// 수령 가능한 단계 일괄 계획(지급은 본편이 영수증과 원자 저장)
export function planClaimableTiers(input) {
  const s = snapObject(input, ['seasonId', 'xp', 'premiumOwned', 'claimedKeys'],
    ['seasonId', 'xp', 'premiumOwned', 'claimedKeys']);
  if (!s) return { ok: false, reason: 'input-shape', claims: [] };
  if (s.seasonId !== SEASON_ID) return { ok: false, reason: 'season-mismatch', claims: [] };
  if (!isIntIn(s.xp, 0, MAX_SEASON_XP)) return { ok: false, reason: 'xp-range', claims: [] };
  if (typeof s.premiumOwned !== 'boolean') return { ok: false, reason: 'premium-flag', claims: [] };
  const claimed = claimedKeySet(s.claimedKeys, TIER_KEY_RE, TIER_COUNT * 2);
  if (!claimed) return { ok: false, reason: 'claimed-keys', claims: [] };
  const claims = [];
  for (const t of SEASON_TIERS) {
    if (s.xp < t.xpRequired) break;
    for (const track of ['free', 'premium']) {
      if (track === 'premium' && !s.premiumOwned) continue;
      const receiptKey = `season:${s.seasonId}:tier:${String(t.tier).padStart(2, '0')}:${track}`;
      if (claimed.has(receiptKey)) continue;
      claims.push({ tier: t.tier, track, receiptKey, reward: t[track] });
    }
  }
  return { ok: true, claims, atomicSave: ['rewards', 'receiptKeys'] };
}
