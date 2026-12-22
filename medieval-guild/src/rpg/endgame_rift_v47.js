// AAA1 엔드게임 심연 균열 1~100단계 & 주간 레이드 보스 스케일링 (순수 데이터/계획, 본편 미연결)
// 숫자는 테스트 가설. DOM/Math.random 없음. 오염 입력 fail-closed(descriptor 스냅샷).
export const VERIFICATION_LEVELS = Object.freeze({ MODULE: 'module', INTEGRATION: 'integration', DEVICE: 'device' });
export const MAX_TIER = 100;
export const RIFT_AFFIXES = Object.freeze([
  { id: 'fortified', nameKo: '요새화', hpPct: 25, dmgPct: 0 },
  { id: 'raging', nameKo: '격노', hpPct: 0, dmgPct: 25 },
  { id: 'swift', nameKo: '신속', hpPct: 0, dmgPct: 10 },
  { id: 'vampiric', nameKo: '흡혈', hpPct: 10, dmgPct: 10 },
  { id: 'explosive', nameKo: '폭발', hpPct: 0, dmgPct: 15 },
  { id: 'shielded', nameKo: '보호막', hpPct: 20, dmgPct: 0 },
  { id: 'cursed', nameKo: '저주', hpPct: 5, dmgPct: 20 },
  { id: 'abyssal', nameKo: '심연', hpPct: 30, dmgPct: 30 },
].map(Object.freeze));
const AFFIX_IDS = new Set(RIFT_AFFIXES.map(a => a.id));
export const WEEKLY_RAID_BOSSES = Object.freeze([
  { id: 'abyss_avatar', nameKo: '심연의 화신', baseHp: 1200000, baseDmg: 4200 },
  { id: 'rift_leviathan', nameKo: '균열 리바이어던', baseHp: 1050000, baseDmg: 3800 },
  { id: 'void_matriarch', nameKo: '공허의 모체', baseHp: 980000, baseDmg: 3600 },
  { id: 'star_eater', nameKo: '별을 먹는 자', baseHp: 1350000, baseDmg: 4600 },
].map(Object.freeze));
const BOSS_IDS = new Set(WEEKLY_RAID_BOSSES.map(b => b.id));

function snap(obj, keys) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const out = {};
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(obj, k);
    if (d && !('value' in d)) return null; // getter 미실행
    out[k] = d ? d.value : undefined;
  }
  return out;
}
function snapArray(arr, max = 10000) {
  if (!Array.isArray(arr) || arr.length > max) return null;
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const d = Object.getOwnPropertyDescriptor(arr, String(i));
    if (!d || !('value' in d)) return null; // sparse/accessor 거부
    out.push(d.value);
  }
  return out;
}
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const round2 = v => Math.round(v * 100) / 100;

export function tierSpec(tier) {
  if (!isInt(tier, 1, MAX_TIER)) return null;
  const affixCount = tier < 10 ? 0 : tier < 30 ? 1 : tier < 60 ? 2 : tier < 90 ? 3 : 4;
  const affixes = [];
  for (let i = 0; i < affixCount; i++) affixes.push(RIFT_AFFIXES[(tier + i * 3) % RIFT_AFFIXES.length].id);
  if (new Set(affixes).size !== affixes.length) return null;
  return Object.freeze({
    tier,
    nameKo: `심연 균열 ${tier}단계`,
    recommendedLevel: 30 + Math.floor((tier - 1) / 2),
    recommendedPower: Math.round(5000 * Math.pow(1.055, tier - 1)),
    hpMul: round2(Math.pow(1.09, tier - 1)),
    dmgMul: round2(Math.pow(1.06, tier - 1)),
    rewardSilver: Math.round(200 * Math.pow(1.045, tier - 1)),
    firstClearSilver: Math.round(500 * Math.pow(1.045, tier - 1)),
    timeLimitSec: 600 - Math.min(300, Math.floor(tier / 10) * 30),
    affixes: Object.freeze(affixes),
    isBossTier: tier % 10 === 0,
    bossId: tier % 10 === 0 ? WEEKLY_RAID_BOSSES[(tier / 10 - 1) % WEEKLY_RAID_BOSSES.length].id : null,
  });
}
export const RIFT_TIERS = Object.freeze(Array.from({ length: MAX_TIER }, (_, i) => tierSpec(i + 1)));

export function validateTier(raw) {
  const t = snap(raw, ['tier','nameKo','recommendedLevel','recommendedPower','hpMul','dmgMul','rewardSilver','firstClearSilver','timeLimitSec','affixes','isBossTier','bossId']);
  if (!t || !isInt(t.tier, 1, MAX_TIER)) return { ok: false, errors: ['tier'] };
  const spec = tierSpec(t.tier);
  const aff = snapArray(t.affixes, 8);
  const errors = [];
  if (typeof t.nameKo !== 'string' || !/[가-힣]/.test(t.nameKo)) errors.push('nameKo');
  for (const k of ['recommendedLevel','recommendedPower','hpMul','dmgMul','rewardSilver','firstClearSilver','timeLimitSec'])
    if (t[k] !== spec[k]) errors.push(k); // 정본 공식과 불일치(위조/거대수치) 거부
  if (!aff || aff.length !== spec.affixes.length || aff.some((a, i) => a !== spec.affixes[i] || !AFFIX_IDS.has(a))) errors.push('affixes');
  if (t.isBossTier !== spec.isBossTier || t.bossId !== spec.bossId) errors.push('boss');
  if (t.bossId !== null && !BOSS_IDS.has(t.bossId)) errors.push('bossId');
  return { ok: errors.length === 0, errors };
}
export function validateCatalog(raw) {
  const arr = snapArray(raw, 200);
  if (!arr || arr.length !== MAX_TIER) return { ok: false, errors: ['length'] };
  for (let i = 0; i < MAX_TIER; i++) {
    const v = validateTier(arr[i]);
    if (!v.ok) return { ok: false, errors: [`tier${i + 1}:${v.errors.join(',')}`] };
    const s = snap(arr[i], ['tier']);
    if (!s || s.tier !== i + 1) return { ok: false, errors: ['order'] };
    if (i > 0 && !(RIFT_TIERS[i].hpMul > RIFT_TIERS[i-1].hpMul && RIFT_TIERS[i].rewardSilver >= RIFT_TIERS[i-1].rewardSilver))
      return { ok: false, errors: ['monotonic'] };
  }
  return { ok: true, errors: [] };
}
export const getTier = tier => tierSpec(tier);
export const listTiers = () => RIFT_TIERS.slice();

export function planRiftEntry(raw) {
  const s = snap(raw, ['tier','highestCleared','level']);
  if (!s || !isInt(s.tier, 1, MAX_TIER) || !isInt(s.highestCleared, 0, MAX_TIER) || !isInt(s.level, 1, 999))
    return { ok: false, reason: 'invalid' };
  if (s.tier > s.highestCleared + 1) return { ok: false, reason: 'locked', highestCleared: s.highestCleared };
  const spec = tierSpec(s.tier);
  return { ok: true, tier: s.tier, spec, levelWarning: s.level < spec.recommendedLevel };
}

export function planRiftClear(raw) {
  const s = snap(raw, ['tier','runId','highestCleared','firstClearTiers','claimedReceiptIds','elapsedSec']);
  if (!s || !isInt(s.tier, 1, MAX_TIER) || typeof s.runId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(s.runId)
    || !isInt(s.highestCleared, 0, MAX_TIER) || !isNum(s.elapsedSec, 0, 86400))
    return { ok: false, silver: 0, reason: 'invalid' };
  const first = snapArray(s.firstClearTiers, 200);
  const claimed = snapArray(s.claimedReceiptIds, 10000);
  if (!first || !claimed || first.some(v => !isInt(v, 1, MAX_TIER)) || claimed.some(v => typeof v !== 'string'))
    return { ok: false, silver: 0, reason: 'invalid' };
  if (new Set(first).size !== first.length || new Set(claimed).size !== claimed.length)
    return { ok: false, silver: 0, reason: 'duplicate-records' };
  if (s.tier > s.highestCleared + 1) return { ok: false, silver: 0, reason: 'locked' };
  const spec = tierSpec(s.tier);
  if (s.elapsedSec > spec.timeLimitSec) return { ok: false, silver: 0, reason: 'timeout' };
  // 정본 정산 키는 내부 생성: 같은 run 재전송/재접속은 0, 새 runId로 최초보상 우회 불가(firstClearTiers 대조)
  const receiptId = `rift:${s.tier}:${s.runId}`;
  if (claimed.includes(receiptId)) return { ok: true, silver: 0, receiptId, duplicate: true };
  const isFirst = !first.includes(s.tier);
  return {
    ok: true, duplicate: false, receiptId, isFirstClear: isFirst,
    silver: spec.rewardSilver + (isFirst ? spec.firstClearSilver : 0),
    newHighestCleared: Math.max(s.highestCleared, s.tier),
    atomicSave: ['highestCleared','firstClearTiers','claimedReceiptIds','silver'],
  };
}

// 주차 키: 'YYYY-Www'. 존재하지 않는 ISO 주차(예: 2025-W53)는 거부. 보스는 주차로 결정론 로테이션.
export function isoWeeksInYear(year) {
  if (!isInt(year, 2020, 2100)) return null;
  const jan1 = new Date(Date.UTC(year, 0, 1)).getUTCDay(); // 0=일
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return jan1 === 4 || (leap && jan1 === 3) ? 53 : 52;
}
export function bossForWeek(weekKey) {
  if (typeof weekKey !== 'string') return null;
  const m = /^(\d{4})-W(\d{2})$/.exec(weekKey);
  if (!m) return null;
  const year = +m[1], week = +m[2];
  if (!isInt(week, 1, isoWeeksInYear(year) || 0)) return null;
  return WEEKLY_RAID_BOSSES[(year * 53 + week) % WEEKLY_RAID_BOSSES.length];
}
const raidReceiptId = (weekKey, bossId) => `raid:${weekKey}:${bossId}`;
export const raidDefeatKey = (weekKey, bossId) => `raid_defeat:${weekKey}:${bossId}`;
const raidRewardSilver = partySize => 3000 + (partySize - 1) * 500;

// 조회 전용: 스케일/예상 보상만 반환하고 절대 지급하지 않는다(silver 항상 0).
// 지급은 planWeeklyRaidReward를 정본 보스 처치 기록이 있는 경로에서만 호출한다.
export function planWeeklyRaid(raw) {
  const s = snap(raw, ['weekKey','bossId','partySize','avgPower','claimedWeekKeys']);
  if (!s || !isInt(s.partySize, 1, 4) || !isNum(s.avgPower, 0, 1e12)) return { ok: false, silver: 0, reason: 'invalid' };
  const boss = bossForWeek(s.weekKey);
  if (!boss) return { ok: false, silver: 0, reason: 'weekKey' };
  if (s.bossId !== undefined && s.bossId !== boss.id) return { ok: false, silver: 0, reason: 'boss-mismatch', expectedBossId: boss.id };
  const claimed = s.claimedWeekKeys === undefined ? [] : snapArray(s.claimedWeekKeys, 10000);
  if (!claimed || claimed.some(v => typeof v !== 'string') || new Set(claimed).size !== claimed.length)
    return { ok: false, silver: 0, reason: 'invalid' };
  const hpMul = 1 + (s.partySize - 1) * 0.85;
  const dmgMul = 1 + (s.partySize - 1) * 0.25;
  const receiptId = raidReceiptId(s.weekKey, boss.id);
  const duplicate = claimed.includes(receiptId);
  return {
    ok: true, queryOnly: true, payout: false, bossId: boss.id, nameKo: boss.nameKo, receiptId, duplicate,
    hp: Math.round(boss.baseHp * hpMul), dmg: Math.round(boss.baseDmg * dmgMul),
    hpMul: round2(hpMul), dmgMul: round2(dmgMul),
    recommendedPower: Math.round(20000 * hpMul),
    powerWarning: s.avgPower < 20000 * hpMul,
    silver: 0, previewSilver: duplicate ? 0 : raidRewardSilver(s.partySize),
    requiresDefeatRecord: raidDefeatKey(s.weekKey, boss.id),
  };
}

// 지급 전용: 본편 정본 처치 기록(defeatRecord)이 주차·보스와 정확히 일치할 때만 지급 계획.
// 기록이 없거나 위조(키/주차/보스 불일치)면 0. 인원 보너스는 호출자 입력이 아닌 기록의 partySize 기준.
export function planWeeklyRaidReward(raw) {
  const s = snap(raw, ['weekKey','bossId','defeatRecord','claimedWeekKeys']);
  if (!s) return { ok: false, silver: 0, reason: 'invalid' };
  const boss = bossForWeek(s.weekKey);
  if (!boss) return { ok: false, silver: 0, reason: 'weekKey' };
  if (s.bossId !== undefined && s.bossId !== boss.id) return { ok: false, silver: 0, reason: 'boss-mismatch', expectedBossId: boss.id };
  const claimed = snapArray(s.claimedWeekKeys, 10000);
  if (!claimed || claimed.some(v => typeof v !== 'string') || new Set(claimed).size !== claimed.length)
    return { ok: false, silver: 0, reason: 'invalid' };
  const rec = snap(s.defeatRecord, ['key','weekKey','bossId','partySize','runId']);
  if (!rec || rec.key !== raidDefeatKey(s.weekKey, boss.id) || rec.weekKey !== s.weekKey || rec.bossId !== boss.id
    || !isInt(rec.partySize, 1, 4) || typeof rec.runId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(rec.runId))
    return { ok: false, silver: 0, reason: 'no-defeat-record', requiresDefeatRecord: raidDefeatKey(s.weekKey, boss.id) };
  const receiptId = raidReceiptId(s.weekKey, boss.id);
  if (claimed.includes(receiptId)) return { ok: true, silver: 0, receiptId, duplicate: true };
  return {
    ok: true, duplicate: false, bossId: boss.id, receiptId,
    silver: raidRewardSilver(rec.partySize),
    atomicSave: ['defeatRecord','claimedWeekKeys','silver'],
  };
}
