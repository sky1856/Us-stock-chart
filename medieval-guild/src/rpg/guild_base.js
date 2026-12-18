// 길드 거점 모듈 (뮤즈) — 순수 함수만. DOM·Math.random 금지.
// 거점 5시설(대장간/연금술소/선술집/길드창고/거래소) 0(미건설)~5단계.
// 업그레이드 해금조건: 길드 레벨 + 선행 시설 단계 + 은화 비용.
// 닷 반례 규칙: 최대 단계 초과·은화/선행/레벨 미달·잘못된 입력이면
// 입력 base를 그대로(같은 참조) 반환하고 은화도 차감하지 않는다.
// 성공 시에만 새 base 객체를 만든다. 입력은 절대 변형하지 않는다.
// RNG 양쪽 호환: 함수 rng() 또는 엔진 객체 {next()} 모두 받는다(타 블록과 동일).
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export function drawRng(rng) {
  const v = typeof rng === 'function' ? rng()
    : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  return Number.isFinite(v) ? clamp(v, 0, 0.999999) : 0;
}

export const MAX_FACILITY_LEVEL = 5;
// 출전 파티 상한은 거점과 무관하게 고정 5인이다. 선술집 mercenarySlots 는
// 고용·보관(roster) 슬롯만 늘리며 출전 인원 제한을 바꾸지 않는다.
export const MAX_PARTY_SIZE = 5;
export const PARTY_MAX = MAX_PARTY_SIZE;

// tiers[i] = (i+1)단계로 올릴 때의 조건. cost=은화, guildLevel=필요 길드 레벨,
// requires=선행 시설 {id, level} 또는 null. 선행 그래프는 순환 없음(낮은 단계만 요구).
const tier = (cost, guildLevel, requires = null) =>
  Object.freeze({ cost, guildLevel, requires: requires ? Object.freeze(requires) : null });

export const FACILITIES = Object.freeze([
  Object.freeze({
    id: 'smithy', name: '대장간', buffKey: 'craftDiscountPct', buffPerLevel: 0.04,
    tiers: Object.freeze([
      tier(200, 1), tier(500, 3), tier(1000, 5, { id: 'warehouse', level: 1 }),
      tier(1800, 8, { id: 'warehouse', level: 2 }), tier(3000, 12, { id: 'exchange', level: 2 }),
    ]),
  }),
  Object.freeze({
    id: 'alchemy', name: '연금술소', buffKey: 'potionPotencyPct', buffPerLevel: 0.06,
    tiers: Object.freeze([
      tier(250, 2, { id: 'smithy', level: 1 }), tier(600, 4), tier(1200, 6, { id: 'smithy', level: 3 }),
      tier(2000, 9), tier(3200, 13, { id: 'smithy', level: 5 }),
    ]),
  }),
  Object.freeze({
    id: 'tavern', name: '선술집', buffKey: 'mercenarySlots', buffPerLevel: 1,
    tiers: Object.freeze([
      tier(150, 1), tier(400, 3, { id: 'exchange', level: 1 }), tier(900, 6),
      tier(1600, 9, { id: 'exchange', level: 3 }), tier(2800, 12),
    ]),
  }),
  Object.freeze({
    id: 'warehouse', name: '길드창고', buffKey: 'storageSlots', buffPerLevel: 10,
    tiers: Object.freeze([
      tier(180, 1), tier(450, 3), tier(950, 5, { id: 'smithy', level: 2 }),
      tier(1700, 8), tier(2900, 12, { id: 'tavern', level: 3 }),
    ]),
  }),
  Object.freeze({
    id: 'exchange', name: '거래소', buffKey: 'dropBonusPct', buffPerLevel: 0.03,
    tiers: Object.freeze([
      tier(300, 2, { id: 'tavern', level: 1 }), tier(700, 4), tier(1400, 7, { id: 'warehouse', level: 2 }),
      tier(2300, 10), tier(3600, 14, { id: 'tavern', level: 4 }),
    ]),
  }),
]);

const BY_ID = new Map(FACILITIES.map(f => [f.id, f]));
export const getFacility = id => BY_ID.get(id) || null;

const isPlainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

// 시설 단계 정규화: 숫자 아니면 0, 소수는 내림, 0~5로 캡.
export function facilityLevel(base, id) {
  if (!isPlainObject(base) || !BY_ID.has(id)) return 0;
  return clamp(Math.floor(num(base[id])), 0, MAX_FACILITY_LEVEL);
}

export function createGuildBase() {
  return Object.fromEntries(FACILITIES.map(f => [f.id, 0]));
}

// 알 수 없는 키 제거 + 단계 정규화한 새 객체. 잘못된 입력이면 빈 거점.
export function normalizeBase(base) {
  return Object.fromEntries(FACILITIES.map(f => [f.id, facilityLevel(base, f.id)]));
}

// ctx 검증: {guildLevel, silver} 둘 다 유한한 0 이상 숫자여야 한다.
function validCtx(ctx) {
  return isPlainObject(ctx)
    && typeof ctx.guildLevel === 'number' && Number.isFinite(ctx.guildLevel) && ctx.guildLevel >= 0
    && typeof ctx.silver === 'number' && Number.isFinite(ctx.silver) && ctx.silver >= 0;
}

// 다음 단계 견적/해금 판정. 실패 사유를 구분해 돌려준다(상태 변경 없음).
export function upgradeQuote(base, id, ctx) {
  const facility = getFacility(id);
  if (!facility) return { ok: false, reason: 'unknown_facility', facilityId: id ?? null };
  if (!isPlainObject(base) || !validCtx(ctx)) {
    return { ok: false, reason: 'invalid_input', facilityId: id };
  }
  const fromLevel = facilityLevel(base, id);
  if (fromLevel >= MAX_FACILITY_LEVEL) {
    return { ok: false, reason: 'max_level', facilityId: id, fromLevel, toLevel: fromLevel };
  }
  const t = facility.tiers[fromLevel];
  const quote = {
    facilityId: id, fromLevel, toLevel: fromLevel + 1,
    cost: t.cost, requiredGuildLevel: t.guildLevel, requires: t.requires,
  };
  if (Math.floor(ctx.guildLevel) < t.guildLevel) {
    return { ok: false, reason: 'guild_level_too_low', ...quote };
  }
  if (t.requires && facilityLevel(base, t.requires.id) < t.requires.level) {
    return { ok: false, reason: 'prerequisite_not_met', ...quote };
  }
  if (ctx.silver < t.cost) {
    return { ok: false, reason: 'not_enough_silver', missingSilver: t.cost - ctx.silver, ...quote };
  }
  return { ok: true, ...quote };
}

export const canUpgrade = (base, id, ctx) => upgradeQuote(base, id, ctx).ok;

// 업그레이드 실행: 실패하면 입력 base 같은 참조 + 은화 그대로(무변경).
// 성공하면 단계 +1된 새 base와 차감된 은화를 돌려준다.
export function upgradeFacility(base, id, ctx) {
  const quote = upgradeQuote(base, id, ctx);
  const silver = isPlainObject(ctx) ? num(ctx.silver) : 0;
  if (!quote.ok) return { ok: false, reason: quote.reason, quote, base, silver };
  const next = normalizeBase(base);
  next[id] = quote.toLevel;
  return { ok: true, quote, base: next, silver: silver - quote.cost };
}

export function mercenaryRosterSlots(base) {
  return facilityLevel(base, 'tavern');
}
export function partyLimit() { return MAX_PARTY_SIZE; }
// 출전 선택 검증: 중복 제거 후 최대 5인, 고용 슬롯이 커도 상한 불변.
export function validatePartySelection(memberIds, base) {
  void base;
  if (!Array.isArray(memberIds)) return { ok: false, reason: 'invalid_party', limit: MAX_PARTY_SIZE, selected: [] };
  const selected = [...new Set(memberIds.filter(id => typeof id === 'string' && id.length > 0))];
  if (selected.length !== memberIds.length) {
    return { ok: false, reason: 'duplicate_or_invalid_member', limit: MAX_PARTY_SIZE, selected };
  }
  if (selected.length > MAX_PARTY_SIZE) {
    return { ok: false, reason: 'party_full', limit: MAX_PARTY_SIZE, selected };
  }
  return { ok: true, limit: MAX_PARTY_SIZE, selected };
}

// 영구버프 합산: 시설 단계 × 단계당 버프. 비율 버프는 소수 4자리로 정리.
// mercenarySlots 는 고용·보관 슬롯이며 partyMax(출전 상한 5)와 별개다.
export function guildBuffs(base) {
  const buffs = {
    craftDiscountPct: 0, potionPotencyPct: 0, mercenarySlots: 0,
    storageSlots: 0, dropBonusPct: 0,
  };
  for (const f of FACILITIES) {
    buffs[f.buffKey] += facilityLevel(base, f.id) * f.buffPerLevel;
  }
  for (const k of ['craftDiscountPct', 'potionPotencyPct', 'dropBonusPct']) {
    buffs[k] = Math.round(buffs[k] * 10000) / 10000;
  }
  buffs.mercenaryRosterSlots = buffs.mercenarySlots;
  buffs.partyMax = MAX_PARTY_SIZE;
  return buffs;
}
